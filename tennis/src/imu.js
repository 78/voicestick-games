import * as THREE from 'three';

// Matches MotionWire 36-byte sample frame from VoiceStickApp (BMI270 100 Hz)
export function decodeMotionWireSample(arrayBuffer) {
  if (arrayBuffer.byteLength !== 36) return null;
  const view = new DataView(arrayBuffer);
  if (view.getUint8(0) !== 1 || view.getUint8(1) !== 0x11) return null;
  const seq = view.getUint16(2, true);
  const timeMs = view.getUint32(4, true);
  const ax = view.getInt16(8, true) / 8192;
  const ay = view.getInt16(10, true) / 8192;
  const az = view.getInt16(12, true) / 8192;
  const gx = view.getInt16(14, true) / 16.384;
  const gy = view.getInt16(16, true) / 16.384;
  const gz = view.getInt16(18, true) / 16.384;

  // Decode 16-byte UUID at offset 20..35
  const hex = [];
  for (let i = 20; i < 36; i++) {
    hex.push(view.getUint8(i).toString(16).padStart(2, '0').toUpperCase());
  }
  const deviceId =
    `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-` +
    `${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;

  return {
    deviceId,
    seq,
    deviceMs: timeMs,
    hostMs: performance.now(),
    accel: [ax, ay, az],
    gyro: [gx, gy, gz],
  };
}

// StickS3 board axes -> Racket local axes (mirrors RacketPose.swift)
function boardToRacket(v) {
  return new THREE.Vector3(v[1], -v[0], v[2]);
}

export class RacketPoseTracker {
  constructor() {
    this.gyroBias = new THREE.Vector3();
    this.neutralGravity = null;
    this.calibrated = false;
    this.reset();
  }

  reset() {
    this.orientation = new THREE.Quaternion();
    this.prevTimeMs = null;
    // Always anchor to true physical world-up (+Y in racket frame when StickS3 stands upright).
    // Never capture a crooked hand angle as gravity reference!
    this.refGravity = new THREE.Vector3(0, 1, 0);
    this.gyroBias.set(0, 0, 0);
    this.quietTime = 0;
    this.liftVel = 0;
    this.liftOffset = 0;
  }

  /**
   * Pure recenter: snaps horizontal yaw back to facing forward and aligns pitch/roll cleanly to true gravity.
   */
  recenter() {
    this.calibrated = true;
    this.reset();
  }

  /**
   * Snaps only horizontal yaw drift back to facing the user (+Z) while preserving real gravity tilt.
   */
  recenterYaw() {
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(this.orientation);
    if (Math.hypot(front.x, front.z) > 0.2) {
      const yawErr = Math.atan2(front.x, front.z);
      const fix = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yawErr);
      this.orientation.premultiply(fix).normalize();
    }
    this.liftVel = 0;
    this.liftOffset = 0;
  }

  update(sample) {
    const accel = boardToRacket(sample.accel);
    const gyroRaw = boardToRacket(sample.gyro);

    const gLen = accel.length();
    const gSpeed = gyroRaw.length();
    // Estimate gyro bias whenever genuinely still (< 2.5 deg/s)
    const atRest = Math.abs(gLen - 1) < 0.06 && gSpeed < 2.5;

    let elapsed = null;
    if (this.prevTimeMs !== null) {
      elapsed = (sample.deviceMs - this.prevTimeMs) >>> 0;
      if (elapsed === 0 || elapsed >= 0x80000000) return this.orientation;
    }
    this.prevTimeMs = sample.deviceMs;

    if (elapsed === null || elapsed > 180) {
      this.quietTime = 0;
      return this.orientation;
    }

    const dt = elapsed / 1000;
    this.quietTime = atRest ? this.quietTime + dt : 0;
    if (this.quietTime > 0.35) {
      const alpha = Math.min(1, dt / 1.5);
      this.gyroBias.lerp(gyroRaw, alpha);
    }

    const omega = gyroRaw.clone().sub(this.gyroBias).multiplyScalar(Math.PI / 180);
    // Stronger complementary gravity fusion (locked to true world up (0,1,0)) so roll/pitch NEVER accumulate drift!
    if (Math.abs(gLen - 1) < 0.14 && gSpeed < 120) {
      const invQ = this.orientation.clone().invert();
      const expected = this.refGravity.clone().applyQuaternion(invQ);
      const measured = accel.clone().divideScalar(gLen);
      const gain = gSpeed < 25 ? 3.2 : 1.6;
      const corr = new THREE.Vector3().crossVectors(measured, expected).multiplyScalar(gain);
      omega.add(corr);
    }

    const speed = omega.length();
    if (speed > 0.0001) {
      const step = new THREE.Quaternion().setFromAxisAngle(omega.divideScalar(speed), speed * dt);
      this.orientation.multiply(step).normalize();
    }

    // 6-axis yaw-drift cure (no magnetometer on 6-axis IMU):
    // When held upright & steady/slow (< 45 deg/s), smoothly pull accumulated horizontal yaw drift
    // back to neutral facing so placing StickS3 upright on the desk always looks straight!
    if (gSpeed < 45 && Math.abs(gLen - 1) < 0.12) {
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.orientation);
      if (up.y > 0.55) {
        const front = new THREE.Vector3(0, 0, 1).applyQuaternion(this.orientation);
        if (Math.hypot(front.x, front.z) > 0.25) {
          const yawErr = Math.atan2(front.x, front.z);
          const yawGain = atRest ? 2.2 : 0.85;
          const pull = -yawErr * Math.min(1, dt * yawGain);
          const qFix = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pull);
          this.orientation.premultiply(qFix).normalize();
        }
      }
    }

    // Responsive vertical lift tracker from world-frame linear vertical acceleration:
    // Moving your hand UP gives a crisp upward impulse that holds briefly before gently relaxing,
    // and moving your hand DOWN brings it right back down.
    if (this.refGravity) {
      const worldAcc = accel.clone().applyQuaternion(this.orientation);
      const linY = (worldAcc.y - this.refGravity.y) * 9.81;
      const deadbandY = Math.abs(linY) < 0.35 ? 0 : linY;
      this.liftVel = (this.liftVel + deadbandY * dt) * Math.exp(-dt * 3.8);
      const relaxRate = this.liftOffset > 0.05 ? 0.55 : 1.1;
      this.liftOffset = (this.liftOffset + this.liftVel * dt * 2.4) * Math.exp(-dt * relaxRate);
      this.liftOffset = Math.max(-0.32, Math.min(0.75, this.liftOffset));
    }
    return this.orientation;
  }

  getCalibrationMetadata() {
    return {
      calibrated: this.calibrated,
      gripCalibQuat: [0, 0, 0, 1],
      neutralGravity: this.neutralGravity
        ? [this.neutralGravity.x, this.neutralGravity.y, this.neutralGravity.z]
        : null,
      gyroBias: [this.gyroBias.x, this.gyroBias.y, this.gyroBias.z],
    };
  }
}

// Quick gesture/swing trigger used for Step 2b calibration swing & Step 3 "Swing to Start"
export class QuickSwingDetector {
  constructor() {
    this.lastTriggerMs = 0;
    this.peak = 0;
  }

  push(sample) {
    const [gx, gy, gz] = sample.gyro;
    const speed = Math.hypot(gy, gz);
    const now = sample.hostMs;
    this.peak = Math.max(this.peak * 0.96, speed);
    if (speed > 210 && now - this.lastTriggerMs > 650) {
      this.lastTriggerMs = now;
      return {
        speed,
        side: gz >= 0 ? 'forehand' : 'backhand',
        gyro: [gx, gy, gz],
      };
    }
    return null;
  }
}

// WebSocket Bridge Client connecting to VoiceStickApp (ws://127.0.0.1:47892)
export class MotionBridgeClient {
  constructor({ wsUrl, onStatus, onRoster, onSample, onIdentify, onButton }) {
    this.wsUrl = wsUrl;
    this.onStatus = onStatus;
    this.onRoster = onRoster;
    this.onSample = onSample;
    this.onIdentify = onIdentify;
    this.onButton = onButton;
    this.ws = null;
    this.connected = false;
    this.authorized = false;
    this.superseded = false;
    this.authDenied = false;
    this.reconnectTimer = null;
    this.desiredRoles = ['racket'];
  }

  connect() {
    clearTimeout(this.reconnectTimer);
    this.superseded = false;
    this.authDenied = false;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.onStatus?.('connecting', '正在连接 VoiceStick…');
    try {
      const ws = new WebSocket(this.wsUrl);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      ws.addEventListener('open', () => {
        this.connected = true;
        this.onStatus?.('handshaking', '等待授权确认…');
      });

      ws.addEventListener('message', (ev) => {
        if (ev.data instanceof ArrayBuffer) {
          const sample = decodeMotionWireSample(ev.data);
          if (sample) this.onSample?.(sample);
          return;
        }
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'auth_required') {
            this.authorized = false;
            this.onStatus?.('auth_required', '请在电脑弹出的 VoiceStick 窗口中点击允许');
          } else if (msg.type === 'auth_denied') {
            this.authDenied = true;
            this.authorized = false;
            this.onStatus?.('auth_denied', '已拒绝此网站访问 VoiceStick');
          } else if (msg.type === 'welcome') {
            this.authorized = true;
            this.onStatus?.('connected', '已连接 VoiceStick');
            this.requestSwingToJoin(this.desiredRoles);
          } else if (msg.type === 'superseded') {
            this.superseded = true;
            this.connected = false;
            this.authorized = false;
            this.onStatus?.('superseded', '已在另一个标签页接管');
          } else if (msg.type === 'roster' && msg.roster) {
            this.onRoster?.(msg.roster);
          } else if (msg.type === 'identify' && msg.deviceId) {
            this.onIdentify?.(msg.deviceId);
          } else if (msg.type === 'button' && msg.deviceId && msg.button) {
            this.onButton?.(msg);
          }
        } catch {
          // ignore malformed control frame
        }
      });

      ws.addEventListener('close', () => {
        this.ws = null;
        this.connected = false;
        this.authorized = false;
        if (this.superseded || this.authDenied) return;
        this.onStatus?.('disconnected', '与本机 VoiceStick 断开，重连中…');
        this.scheduleReconnect();
      });

      ws.addEventListener('error', () => {
        this.connected = false;
      });
    } catch {
      this.scheduleReconnect();
    }
  }

  scheduleReconnect() {
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this.connect(), 2200);
  }

  sendJSON(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }

  requestSwingToJoin(roles = ['racket']) {
    this.desiredRoles = roles;
    this.sendJSON({ roles, swingToJoin: true });
  }

  assignDevice(deviceId, role = 'racket') {
    this.sendJSON({ roles: [role], assignments: { [role]: deviceId } });
  }

  releaseDevices() {
    this.sendJSON({ action: 'release' });
  }
}

// Built-in 100 Hz realistic synthetic IMU stream for hardware-free UI & pipeline verification
export class SimulatedIMU {
  constructor(onSample) {
    this.onSample = onSample;
    this.timer = null;
    this.seq = 0;
    this.startMs = 0;
    this.activePulse = null;
  }

  start() {
    if (this.timer) return;
    this.startMs = performance.now();
    this.timer = setInterval(() => this.tick(), 10);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  triggerSyntheticAction(drillId = 'fh_cross') {
    this.activePulse = { drillId, startedAt: performance.now(), duration: 680 };
  }

  tick() {
    const now = performance.now();
    const deviceMs = Math.floor(now - this.startMs);
    let ax = -0.98 + (Math.random() - 0.5) * 0.03;
    let ay = (Math.random() - 0.5) * 0.03;
    let az = 0.18 + (Math.random() - 0.5) * 0.03;
    let gx = (Math.random() - 0.5) * 3;
    let gy = (Math.random() - 0.5) * 3;
    let gz = (Math.random() - 0.5) * 3;

    if (this.activePulse) {
      const u = (now - this.activePulse.startedAt) / this.activePulse.duration;
      if (u >= 1) {
        this.activePulse = null;
      } else {
        const env = Math.sin(u * Math.PI);
        const isBH = this.activePulse.drillId.includes('bh');
        const isStep = this.activePulse.drillId.startsWith('step_');
        if (isStep) {
          const sign = this.activePulse.drillId.includes('left') ? -1 : 1;
          ay += sign * 0.45 * Math.sin(u * Math.PI * 2);
          az += 0.22 * env;
          gy += sign * 42 * env;
        } else {
          const sign = isBH ? -1 : 1;
          gz += sign * 580 * env;
          gy += sign * 240 * Math.sin(u * Math.PI * 1.4);
          gx += 160 * env;
          ax += -1.3 * env;
          az += sign * 1.1 * env;
        }
      }
    }

    this.onSample({
      deviceId: 'SIM-STICK-S3',
      seq: this.seq++,
      deviceMs,
      hostMs: now,
      accel: [ax, ay, az],
      gyro: [gx, gy, gz],
    });
  }
}
