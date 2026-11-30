// Unified VoiceStick Game Shell (shared/game-shell.js):
// - Connects 1 or 2 StickS3 devices via ws://127.0.0.1:47892
// - FULL 3-DoF SO(3) Arbitrary-Grip TRIAD Calibration (hold in ANY orientation: upside down,
//   sideways, backwards, tilted 45° — Step 1 still measures Up axis; Step 2 nod forward toward
//   screen measures Forward/Right axes -> exact 3x3 rotation matrix saved to localStorage across ALL games!)
// - Living-Room Gyro Air-Mouse auto-enabled on menus/overlays & hidden automatically during gameplay
// - Procedural WebAudio SoundFX synthesizer

import { VoiceStickMotionClient, DEFAULT_WS_URL } from './motion-sdk.js';
import { boardToHandheld } from './walk-wave-classifier.js';
import { AirMouseController } from './air-mouse.js';

export { DEFAULT_WS_URL, boardToHandheld, AirMouseController };

export const GRIP_STORAGE_KEY = 'voicestick_so3_grip_v2';

function norm3(v) {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

// Apply 3x3 row-major orthonormal matrix R = [ux; uy; uz] to vector v
export function applyMat3(R, v) {
  return [
    R[0] * v[0] + R[1] * v[1] + R[2] * v[2],
    R[3] * v[0] + R[4] * v[1] + R[5] * v[2],
    R[6] * v[0] + R[7] * v[1] + R[8] * v[2],
  ];
}

// Compute 2-DoF fallback matrix aligning g0 -> +Y (keeps closest existing X/Z when user skips Step 2)
export function gravityOnlyMatrix(g0) {
  const uy = norm3(g0);
  // Pick a non-collinear reference for approximate forward/right
  const refZ = Math.abs(uy[2]) < 0.85 ? [0, 0, 1] : [1, 0, 0];
  const ux = norm3(cross3(uy, refZ));
  const uz = norm3(cross3(ux, uy));
  return [...ux, ...uy, ...uz];
}

/**
 * Full 3-DoF SO(3) TRIAD Arbitrary-Grip Matrix from:
 * - gStill: unit gravity vector in raw handheld frame while held still in ANY arbitrary grip
 * - gNodForward: unit gravity vector after tilting/nodding ~20-45° FORWARD toward the screen
 * - gyroSum (optional): integrated gyro vector during the forward nod for cross-check
 *
 * Returns 9-element row-major orthonormal matrix R = [ux; uy; uz] where:
 *   +X = Player Right, +Y = World Up, +Z = Toward Player (-Z = Forward toward screen)
 */
export function computeTriadGripMatrix(gStill, gNodForward, gyroSum = null) {
  const uy = norm3(gStill);
  const g1 = norm3(gNodForward);

  // When tilting forward toward screen (-Z), apparent World Up shifts toward +Z (Toward Player)
  const dg = [g1[0] - uy[0], g1[1] - uy[1], g1[2] - uy[2]];
  const projY = dot3(dg, uy);
  const zPerp = [dg[0] - projY * uy[0], dg[1] - projY * uy[1], dg[2] - projY * uy[2]];
  const zLen = Math.hypot(zPerp[0], zPerp[1], zPerp[2]);

  if (zLen >= 0.14) {
    const uz = [zPerp[0] / zLen, zPerp[1] / zLen, zPerp[2] / zLen];
    const ux = norm3(cross3(uy, uz));
    const uzClean = norm3(cross3(ux, uy));
    return [...ux, ...uy, ...uzClean];
  }

  // Fallback to integrated gyro forward-pitch axis (-X) if gravity tilt was brief/fast
  if (gyroSum) {
    const gpY = dot3(gyroSum, uy);
    const xPerp = [-(gyroSum[0] - gpY * uy[0]), -(gyroSum[1] - gpY * uy[1]), -(gyroSum[2] - gpY * uy[2])];
    const xLen = Math.hypot(xPerp[0], xPerp[1], xPerp[2]);
    if (xLen >= 10) {
      const ux = [xPerp[0] / xLen, xPerp[1] / xLen, xPerp[2] / xLen];
      const uz = norm3(cross3(ux, uy));
      return [...ux, ...uy, ...uz];
    }
  }
  return gravityOnlyMatrix(uy);
}

export function loadSavedGripMatrix() {
  try {
    const raw = localStorage.getItem(GRIP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.matrix) && parsed.matrix.length === 9) {
      return parsed.matrix;
    }
  } catch {}
  return null;
}

export function saveGripMatrix(matrix, mode = 'triad') {
  try {
    localStorage.setItem(GRIP_STORAGE_KEY, JSON.stringify({
      matrix,
      mode,
      savedAt: Date.now(),
    }));
  } catch {}
}

export function clearSavedGripMatrix() {
  try { localStorage.removeItem(GRIP_STORAGE_KEY); } catch {}
}

/**
 * Compact 6-axis pose & linear acceleration tracker supporting FULL 3-DoF SO(3) arbitrary-grip calibration!
 * Works identically whether StickS3 is held upside down, sideways, backwards, flat, or tilted 45°.
 */
export class SixAxisTracker {
  constructor() {
    this.reset();
    const saved = loadSavedGripMatrix();
    if (saved) {
      this.gripMatrix = saved;
      this.calibrated = true;
    }
  }

  reset() {
    this.roll = 0;
    this.pitch = 0;
    this.yaw = 0;
    this.worldYawRate = 0;
    this.upright = 1;
    this.quat = [1, 0, 0, 0]; // [w, x, y, z] body-to-world unit quaternion (Mahony AHRS)
    this._mahonyErrInt = [0, 0, 0];
    this.gyro = [0, 0, 0];
    this.accel = [0, 1, 0];
    this.linAccel = [0, 0, 0];
    this.gEst = [0, 1, 0];
    this.rawGEst = [0, 1, 0];
    this.rawGyroBias = [0, 0, 0];
    this.lastRawGyro = [0, 0, 0];
    this.gripMatrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    this.calibrated = false;
    this.gyroMag = 0;
    this.linMag = 0;
    this.prevMs = null;
    this.lastDt = 0.01;
    this.quietSec = 0;
    this._bootQuietSamples = 0;
    this.sampleCount = 0;
  }

  clearCalibration() {
    this.gripMatrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    this.calibrated = false;
    this.quat = [1, 0, 0, 0];
    this._mahonyErrInt = [0, 0, 0];
    this.yaw = 0;
    clearSavedGripMatrix();
  }

  setGripMatrix(matrix, persist = true) {
    if (!Array.isArray(matrix) || matrix.length !== 9) return;
    this.gripMatrix = [...matrix];
    this.calibrated = true;
    this.quat = [1, 0, 0, 0];
    this._mahonyErrInt = [0, 0, 0];
    this.gEst = [0, 1, 0];
    this.roll = 0;
    this.pitch = 0;
    this.yaw = 0;
    this.upright = 1;
    if (persist) saveGripMatrix(this.gripMatrix, 'triad');
  }

  /**
   * Quick 1-step calibration (uses current raw gravity + preserves closest horizontal axes, or resets yaw)
   */
  calibrate() {
    const R = gravityOnlyMatrix(this.rawGEst);
    if (Math.hypot(this.lastRawGyro[0], this.lastRawGyro[1], this.lastRawGyro[2]) < 15) {
      this.rawGyroBias = [...this.lastRawGyro];
    }
    this.setGripMatrix(R, true);
    return R;
  }

  recenter() {
    this.yaw = 0;
  }

  /** Build shortest-arc unit quaternion mapping body-frame unit vector `a` onto world +Y [0,1,0]. */
  _quatFromUpAccel(a) {
    // q rotates body vector `a` to world [0, 1, 0]
    const dot = Math.max(-1, Math.min(1, a[1]));
    if (dot > 0.99999) return [1, 0, 0, 0];
    if (dot < -0.99999) return [0, 1, 0, 0];
    // cross(a, [0,1,0]) = [-a[2], 0, a[0]]
    const w = 1 + dot;
    const x = -a[2];
    const y = 0;
    const z = a[0];
    const inv = 1 / (Math.hypot(w, x, y, z) || 1);
    return [w * inv, x * inv, y * inv, z * inv];
  }

  update(sample) {
    const rawAcc = boardToHandheld(sample.accel);
    const rawGyr = boardToHandheld(sample.gyro);
    const tMs = sample.deviceMs ?? performance.now();
    let dt = 0.01;
    if (this.prevMs !== null) {
      const el = (tMs - this.prevMs) >>> 0;
      if (el > 0 && el < 180) dt = el / 1000;
      else if (el === 0 || el >= 0x80000000) return this;
    }
    this.prevMs = tMs;
    this.lastDt = Math.max(0.002, Math.min(0.06, dt));

    const aMag = Math.hypot(rawAcc[0], rawAcc[1], rawAcc[2]) || 1;
    const rawGMag = Math.hypot(rawGyr[0], rawGyr[1], rawGyr[2]);
    this.lastRawGyro = rawGyr;

    // Stationary ZUPT gyro zero-bias adaptation (fast initial boot lock + smooth thermal-drift tracking)
    const atRest = Math.abs(aMag - 1) < 0.06 && rawGMag < 3.5;
    this.quietSec = atRest ? this.quietSec + dt : 0;
    if (atRest && this._bootQuietSamples < 25) {
      this._bootQuietSamples++;
      const aBoot = 0.25;
      for (let i = 0; i < 3; i++) this.rawGyroBias[i] += (rawGyr[i] - this.rawGyroBias[i]) * aBoot;
    } else if (this.quietSec > 0.20) {
      const a = Math.min(1, dt * 1.6);
      for (let i = 0; i < 3; i++) this.rawGyroBias[i] += (rawGyr[i] - this.rawGyroBias[i]) * a;
    }

    const unbiasedGyro = [
      rawGyr[0] - this.rawGyroBias[0],
      rawGyr[1] - this.rawGyroBias[1],
      rawGyr[2] - this.rawGyroBias[2],
    ];

    // Zero-lag gyro-integrated raw gravity estimate (used for SO(3) TRIAD calibration)
    if (this.sampleCount === 0) {
      this.rawGEst = [rawAcc[0] / aMag, rawAcc[1] / aMag, rawAcc[2] / aMag];
    } else {
      const rRad = Math.PI / 180;
      const rw = [unbiasedGyro[0] * rRad * dt, unbiasedGyro[1] * rRad * dt, unbiasedGyro[2] * rRad * dt];
      const rc = cross3(rw, this.rawGEst);
      let rx = this.rawGEst[0] - rc[0];
      let ry = this.rawGEst[1] - rc[1];
      let rz = this.rawGEst[2] - rc[2];
      if (Math.abs(aMag - 1) < 0.22) {
        const k = rawGMag < 30 ? 0.08 : 0.025;
        rx += ((rawAcc[0] / aMag) - rx) * k;
        ry += ((rawAcc[1] / aMag) - ry) * k;
        rz += ((rawAcc[2] / aMag) - rz) * k;
      }
      this.rawGEst = norm3([rx, ry, rz]);
    }

    // Rotate raw accel & gyro through full 3-DoF SO(3) player grip matrix!
    const acc = this.calibrated ? applyMat3(this.gripMatrix, rawAcc) : rawAcc;
    const gyr = this.calibrated ? applyMat3(this.gripMatrix, unbiasedGyro) : unbiasedGyro;

    const [gx, gy, gz] = gyr;
    this.gyro = [gx, gy, gz];
    this.gyroMag = Math.hypot(gx, gy, gz);
    this.accel = acc;

    // -----------------------------------------------------------------------
    // True 3D Quaternion Mahony AHRS with Dynamic Accel Trust Gating!
    // Eliminates roll/pitch-to-yaw crosstalk on tilted grips & impact distortion during hard swings.
    // -----------------------------------------------------------------------
    const aNorm = [acc[0] / aMag, acc[1] / aMag, acc[2] / aMag];
    const deg2rad = Math.PI / 180;
    if (this.sampleCount === 0) {
      this.quat = this._quatFromUpAccel(aNorm);
      this._mahonyErrInt = [0, 0, 0];
    } else {
      let [qw, qx, qy, qz] = this.quat;
      // Predicted world +Y gravity direction expressed in calibrated body frame: R(q)^T * [0, 1, 0]
      const gvx = 2 * (qx * qy + qw * qz);
      const gvy = qw * qw - qx * qx + qy * qy - qz * qz;
      const gvz = 2 * (qy * qz - qw * qx);

      let wx = gx * deg2rad;
      let wy = gy * deg2rad;
      let wz = gz * deg2rad;

      // Adaptive accelerometer trust gating: rock-solid gravity lock when calm, pure gyro during violent swings!
      const aErr = Math.abs(aMag - 1);
      if (aErr < 0.24 && this.gyroMag < 180) {
        const kp = (aErr < 0.08 && this.gyroMag < 38) ? 2.6 : 0.85;
        const ki = (aErr < 0.08 && this.gyroMag < 38) ? 0.08 : 0.015;
        // Error axis cross(aNorm, gEst) drives body-frame gravity prediction cleanly onto measured gravity
        const ex = aNorm[1] * gvz - aNorm[2] * gvy;
        const ey = aNorm[2] * gvx - aNorm[0] * gvz;
        const ez = aNorm[0] * gvy - aNorm[1] * gvx;
        this._mahonyErrInt[0] = Math.max(-0.25, Math.min(0.25, this._mahonyErrInt[0] + ex * ki * dt));
        this._mahonyErrInt[1] = Math.max(-0.25, Math.min(0.25, this._mahonyErrInt[1] + ey * ki * dt));
        this._mahonyErrInt[2] = Math.max(-0.25, Math.min(0.25, this._mahonyErrInt[2] + ez * ki * dt));
        wx += kp * ex + this._mahonyErrInt[0];
        wy += kp * ey + this._mahonyErrInt[1];
        wz += kp * ez + this._mahonyErrInt[2];
      }

      // Exact unit quaternion kinematic integration: dq/dt = 0.5 * q (x) [0, wx, wy, wz]
      const hdt = 0.5 * dt;
      const dw = (-qx * wx - qy * wy - qz * wz) * hdt;
      const dx = (qw * wx + qy * wz - qz * wy) * hdt;
      const dy = (qw * wy - qx * wz + qz * wx) * hdt;
      const dz = (qw * wz + qx * wy - qy * wx) * hdt;
      qw += dw; qx += dx; qy += dy; qz += dz;
      const qInv = 1 / (Math.hypot(qw, qx, qy, qz) || 1);
      this.quat = [qw * qInv, qx * qInv, qy * qInv, qz * qInv];
    }

    // Read updated body-frame gravity vector directly from unit quaternion
    const [qw, qx, qy, qz] = this.quat;
    this.gEst = [
      2 * (qx * qy + qw * qz),
      qw * qw - qx * qx + qy * qy - qz * qz,
      2 * (qy * qz - qw * qx),
    ];

    // Logical roll (-1..+1 right), pitch (-1..+1 forward toward screen), upright (+1 neutral)
    this.roll = Math.max(-1, Math.min(1, -this.gEst[0]));
    this.pitch = Math.max(-1, Math.min(1, this.gEst[2]));
    this.upright = this.gEst[1];

    this.linAccel = [acc[0] - this.gEst[0], acc[1] - this.gEst[1], acc[2] - this.gEst[2]];
    this.linMag = Math.hypot(this.linAccel[0], this.linAccel[1], this.linAccel[2]);

    // True World-Gravity Vertical-Axis Yaw projection!
    // Dot(bodyGyro, bodyGravity) measures exact horizontal room heading rate at ANY wrist roll/pitch tilt!
    const worldYawDps = gx * this.gEst[0] + gy * this.gEst[1] + gz * this.gEst[2];
    this.worldYawRate = worldYawDps;
    if (!atRest || Math.abs(worldYawDps) > 1.5) {
      this.yaw += (worldYawDps * deg2rad) * dt;
      this.yaw = Math.max(-Math.PI, Math.min(Math.PI, this.yaw));
    }

    this.sampleCount++;
    return this;
  }
}

/**
 * Interactive 2-Step SO(3) Arbitrary-Grip TRIAD Calibration Wizard Controller
 * Reusable in BOTH the Lobby and every Game!
 */
export class TriadCalibrationWizard {
  constructor({ onComplete, onClose, sfx } = {}) {
    this.onComplete = onComplete;
    this.onClose = onClose;
    this.sfx = sfx;

    this.open = false;
    this.step = 1; // 1 = hold still in ANY grip, 2 = tilt/nod forward toward screen (~25°)
    this.gStill = null;
    this.stillSamples = [];
    this.gyroSum = [0, 0, 0];
    this.tiltDeg = 0;
    this.prevMs = null;

    this._mount();
  }

  _mount() {
    if (document.getElementById('vs-calib-overlay')) {
      this.modal = document.getElementById('vs-calib-overlay');
      return;
    }
    const modal = document.createElement('div');
    modal.className = 'vs-calib-overlay';
    modal.id = 'vs-calib-overlay';
    modal.hidden = true;
    modal.innerHTML = `
      <div class="vs-calib-card">
        <div class="vs-calib-kicker">FULL 3-DoF SO(3) GRIP CALIBRATION · 随便怎么握都能用</div>
        <h2 id="vs-calib-title">第 1 步：随便怎么握都行，先稳住</h2>
        <p class="vs-calib-desc" id="vs-calib-desc">
          <strong>充电口朝上/朝下/朝左/朝右、屏幕朝外或斜握全部支持！</strong><br/>
          用你最舒服的手势拿好 VoiceStick 静止 0.3 秒，按 <strong>语音键</strong> 或点下方按钮锁定重力「上方」轴。
        </p>
        <div class="vs-calib-steps">
          <span class="vs-cstep active" id="vs-cstep-1">1. 任意姿势稳住（定上下）</span>
          <span class="vs-cstep" id="vs-cstep-2">2. 朝屏幕前倾点一下（定前后左右）</span>
        </div>
        <div class="vs-calib-scope">
          <div class="vs-bubble-ring">
            <div class="vs-bubble-cross-h"></div>
            <div class="vs-bubble-cross-v"></div>
            <div class="vs-bubble-dot" id="vs-calib-dot"></div>
          </div>
          <div class="vs-calib-readout">
            <div>Roll: <strong id="vs-cr-roll">0.00</strong></div>
            <div>Pitch: <strong id="vs-cr-pitch">0.00</strong></div>
            <div>前倾进度: <strong id="vs-cr-tilt">0° / 22°</strong></div>
            <div class="vs-calib-state" id="vs-cr-state">准备就绪 · 支持任意握姿</div>
          </div>
        </div>
        <div class="vs-calib-actions">
          <button class="vs-primary-btn" id="vs-calib-primary" type="button">下一步：锁定当前握姿 →</button>
          <button class="vs-btn" id="vs-calib-quick" type="button" title="仅快速归零当前水平面">一键快校</button>
          <button class="vs-btn" id="vs-calib-skip" type="button">跳过</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    this.modal = modal;
    this.titleEl = modal.querySelector('#vs-calib-title');
    this.descEl = modal.querySelector('#vs-calib-desc');
    this.step1El = modal.querySelector('#vs-cstep-1');
    this.step2El = modal.querySelector('#vs-cstep-2');
    this.dotEl = modal.querySelector('#vs-calib-dot');
    this.rollEl = modal.querySelector('#vs-cr-roll');
    this.pitchEl = modal.querySelector('#vs-cr-pitch');
    this.tiltEl = modal.querySelector('#vs-cr-tilt');
    this.stateEl = modal.querySelector('#vs-cr-state');
    this.primaryBtn = modal.querySelector('#vs-calib-primary');
    this.quickBtn = modal.querySelector('#vs-calib-quick');
    this.skipBtn = modal.querySelector('#vs-calib-skip');

    this.primaryBtn.addEventListener('click', () => this.advanceStep());
    this.quickBtn.addEventListener('click', () => this.finishQuickGravityOnly());
    this.skipBtn.addEventListener('click', () => this.hide());
  }

  show() {
    this.open = true;
    this.step = 1;
    this.gStill = null;
    this.stillSamples = [];
    this.gyroSum = [0, 0, 0];
    this.tiltDeg = 0;
    this.prevMs = null;
    this._renderStep();
    if (this.modal) this.modal.hidden = false;
  }

  hide() {
    this.open = false;
    if (this.modal) this.modal.hidden = true;
    this.onClose?.();
  }

  _renderStep() {
    if (!this.titleEl) return;
    this.step1El?.classList.toggle('active', this.step === 1);
    this.step1El?.classList.toggle('done', this.step > 1);
    this.step2El?.classList.toggle('active', this.step === 2);

    if (this.step === 1) {
      this.titleEl.textContent = '第 1 步：随便怎么握都行，先稳住';
      this.descEl.innerHTML =
        '<strong>充电口朝上/朝下/朝左/朝右、屏幕朝外或斜握全部支持！</strong><br/>' +
        '用你最舒服的手势拿好 VoiceStick 静止 0.3 秒，按 <strong>语音键</strong> 或点下方按钮锁定「上下」基准。';
      this.primaryBtn.textContent = '锁定握姿，进入第 2 步 →';
    } else {
      this.titleEl.textContent = '第 2 步：保持同一握姿，朝屏幕前倾点一下！';
      this.descEl.innerHTML =
        '<strong>不要换手势！</strong>把整个手腕自然<strong>朝电脑屏幕方向前倾约 25°~40°</strong>（像遥控器向前点一下头），<br/>' +
        '系统会自动用重力偏移 + 陀螺仪算出完整 3D 方向矩阵，全站 19 款游戏通用！';
      this.primaryBtn.textContent = '等待朝屏幕前倾（自动完成）…';
    }
  }

  advanceStep(latestTracker = null) {
    if (this.step === 1) {
      if (this.stillSamples.length > 0) {
        let sx = 0, sy = 0, sz = 0;
        for (const v of this.stillSamples) { sx += v[0]; sy += v[1]; sz += v[2]; }
        this.gStill = norm3([sx, sy, sz]);
      } else if (latestTracker) {
        this.gStill = norm3(latestTracker.rawGEst);
      } else {
        this.gStill = [0, 1, 0];
      }
      this.gyroSum = [0, 0, 0];
      this.tiltDeg = 0;
      this.step = 2;
      this.sfx?.chime(2);
      this._renderStep();
    } else if (this.step === 2) {
      // Manual confirm in step 2 if user tilted modestly
      const gNow = latestTracker ? norm3(latestTracker.rawGEst) : this.gStill;
      const R = computeTriadGripMatrix(this.gStill, gNow, this.gyroSum);
      this._complete(R, 'triad');
    }
  }

  finishQuickGravityOnly(latestTracker = null) {
    const g0 = this.stillSamples.length > 0
      ? norm3(this.stillSamples[this.stillSamples.length - 1])
      : latestTracker ? norm3(latestTracker.rawGEst) : [0, 1, 0];
    const R = gravityOnlyMatrix(g0);
    this._complete(R, 'gravity');
  }

  _complete(matrix, mode) {
    saveGripMatrix(matrix, mode);
    this.sfx?.fanfare?.();
    this.open = false;
    if (this.modal) this.modal.hidden = true;
    this.onComplete?.(matrix, mode);
  }

  pushTracker(tracker, nowMs = performance.now()) {
    if (!this.open || !tracker) return;
    let dt = 0.01;
    if (this.prevMs !== null) {
      const d = (nowMs - this.prevMs) / 1000;
      if (d > 0 && d < 0.15) dt = d;
    }
    this.prevMs = nowMs;

    const rawG = norm3(tracker.rawGEst);
    const dx = Math.max(-44, Math.min(44, tracker.roll * 44));
    const dy = Math.max(-44, Math.min(44, -tracker.pitch * 44));
    if (this.dotEl) this.dotEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    if (this.rollEl) this.rollEl.textContent = tracker.roll.toFixed(2);
    if (this.pitchEl) this.pitchEl.textContent = tracker.pitch.toFixed(2);

    if (this.step === 1) {
      this.stillSamples.push(rawG);
      if (this.stillSamples.length > 25) this.stillSamples.shift();
      const steady = tracker.gyroMag < 20;
      if (this.tiltEl) this.tiltEl.textContent = steady ? '已稳住 ✓' : '稍微稳住…';
      if (this.stateEl) {
        this.stateEl.textContent = steady ? '● 握姿已稳 · 按语音键进入第 2 步' : '○ 正在采样当前握姿…';
        this.stateEl.style.color = steady ? '#34f5a8' : '#fbbf24';
      }
    } else if (this.step === 2 && this.gStill) {
      // Accumulate raw unbiased gyro during forward nod
      for (let i = 0; i < 3; i++) {
        this.gyroSum[i] += (tracker.lastRawGyro[i] - tracker.rawGyroBias[i]) * dt;
      }
      const cosAng = Math.max(-1, Math.min(1, dot3(this.gStill, rawG)));
      const deg = (Math.acos(cosAng) * 180) / Math.PI;
      this.tiltDeg = Math.max(this.tiltDeg, deg);
      if (this.tiltEl) this.tiltEl.textContent = `${Math.round(deg)}° / 22°`;
      if (this.stateEl) {
        this.stateEl.textContent = deg >= 22
          ? '● 检测到前倾！正在锁定 3D 指向…'
          : '→ 保持同一手势，朝屏幕自然前倾 25°';
        this.stateEl.style.color = deg >= 22 ? '#34f5a8' : '#38e8ff';
      }
      // Auto-complete cleanly once user tilts >= 24° forward and slows slightly (or hits 28°)!
      if (deg >= 26 || (deg >= 21 && tracker.gyroMag < 65)) {
        const R = computeTriadGripMatrix(this.gStill, rawG, this.gyroSum);
        this._complete(R, 'triad');
      }
    }
  }
}

/**
 * Procedural WebAudio SFX synthesizer for juicy tactile feedback without audio files.
 */
export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone({ freq = 440, endFreq = null, duration = 0.14, type = 'sine', gain = 0.18, delay = 0 } = {}) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.015, duration * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  noise({ duration = 0.12, filterFreq = 1200, q = 1, gain = 0.2, delay = 0 } = {}) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t0);
    filter.Q.setValueAtTime(q, t0);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  whoosh(pitch = 1) {
    this.noise({ duration: 0.16, filterFreq: 850 * pitch, q: 1.6, gain: 0.22 });
    this.tone({ freq: 260 * pitch, endFreq: 95 * pitch, duration: 0.14, type: 'triangle', gain: 0.10 });
  }

  slash(combo = 1) {
    const p = 1 + Math.min(0.8, combo * 0.08);
    this.noise({ duration: 0.11, filterFreq: 1800 * p, q: 2.2, gain: 0.22 });
    this.tone({ freq: 520 * p, endFreq: 1180 * p, duration: 0.09, type: 'sawtooth', gain: 0.11 });
  }

  hit(power = 0.7) {
    this.tone({ freq: 180 + power * 140, endFreq: 55, duration: 0.12, type: 'triangle', gain: 0.28 * Math.max(0.4, power) });
    this.noise({ duration: 0.06, filterFreq: 1400, q: 1.2, gain: 0.16 * Math.max(0.4, power) });
  }

  clang() {
    this.tone({ freq: 980, endFreq: 720, duration: 0.22, type: 'square', gain: 0.12 });
    this.tone({ freq: 1480, endFreq: 1120, duration: 0.18, type: 'triangle', gain: 0.11 });
    this.noise({ duration: 0.07, filterFreq: 3200, q: 3, gain: 0.18 });
  }

  chime(step = 0) {
    const base = 523.25 * Math.pow(2, (step % 12) / 12);
    this.tone({ freq: base, duration: 0.18, type: 'sine', gain: 0.18 });
    this.tone({ freq: base * 1.5, duration: 0.22, type: 'triangle', gain: 0.09, delay: 0.03 });
  }

  boom() {
    this.tone({ freq: 120, endFreq: 28, duration: 0.45, type: 'sawtooth', gain: 0.3 });
    this.noise({ duration: 0.35, filterFreq: 320, q: 0.8, gain: 0.3 });
  }

  splash() {
    this.noise({ duration: 0.32, filterFreq: 1100, q: 0.7, gain: 0.24 });
    this.tone({ freq: 340, endFreq: 140, duration: 0.16, type: 'sine', gain: 0.12 });
  }

  fanfare() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone({ freq: f, duration: 0.26, type: 'triangle', gain: 0.16, delay: i * 0.09 });
    });
  }

  fail() {
    this.tone({ freq: 290, endFreq: 145, duration: 0.28, type: 'sawtooth', gain: 0.16 });
  }
}

/**
 * Unified VoiceStick GameShell:
 * - Connects 1 or 2 StickS3 devices via ws://127.0.0.1:47892
 * - Full 3-DoF SO(3) Arbitrary-Grip TRIAD Calibration (persisted across all games!)
 * - Auto-activated Living-Room Gyro Air-Mouse whenever a menu/overlay is open!
 */
export class VoiceStickGameShell {
  constructor({
    title = 'VoiceStick Game',
    subtitle = '',
    roles = ['racket'],
    accent = '#66c0f4',
    controlsHint = '',
    autoPromptCalibration = true,
    onSample,
    onButton,
    onRecenter,
    onCalibrated,
    onStatusChange,
  } = {}) {
    this.title = title;
    this.subtitle = subtitle;
    this.roles = roles;
    this.accent = accent;
    this.controlsHint = controlsHint;
    this.autoPromptCalibration = autoPromptCalibration;
    this.onSample = onSample;
    this.onButton = onButton;
    this.onRecenter = onRecenter;
    this.onCalibrated = onCalibrated;
    this.onStatusChange = onStatusChange;

    this.sfx = new SoundFX();
    this.trackers = {};
    this.roleToDevice = {};
    this.deviceToRole = {};
    this.devices = [];
    this.connected = false;
    this.wireRoles = null; // Actual protocol roles sent to VoiceStickApp (strictly 'racket' or ['leftHand','rightHand'])
    this.hasReceivedSample = false;
    this.hasAutoPromptedCalib = false;
    this.sampleCount = 0;
    this.hz = 0;
    this._hzAt = performance.now();
    this._btnPulseTimer = null;

    for (const r of roles) this.trackers[r] = new SixAxisTracker();

    this._mountTopBar();
    this.calibWizard = new TriadCalibrationWizard({
      sfx: this.sfx,
      onComplete: (matrix, mode) => {
        for (const r of Object.keys(this.trackers)) {
          this.trackers[r].setGripMatrix(matrix, true);
        }
        this.showToast(
          mode === 'triad'
            ? '🎯 3D 任意握姿校准完成（全站 19 款游戏通用！）'
            : '🎯 重力基准已快速归零'
        );
        this.onCalibrated?.(matrix);
        this.onRecenter?.();
      },
    });
    this.airMouse = new AirMouseController({
      autoScroll: false,
      onClick: () => { this.sfx.chime(6); return true; },
      onSecondary: () => {
        if (this.quickMenuOpen) {
          this.closeQuickMenu();
          return false;
        }
        this.airMouse.focusPrimaryOrCenter();
        return false;
      },
    });
    this.quickMenuOpen = false;
    this._secLastDownMs = 0;
    this._secHoldTimer = null;
    this._secIsDown = false;
    this._secDownAt = 0;
    this._mountQuickMenu();
    // Defer bridge connect to microtask so callers assigning `const shell = new VoiceStickGameShell(...)`
    // can safely reference `shell` inside `onStatusChange` without hitting TDZ ReferenceError!
    queueMicrotask(() => this._connectBridge());

    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'KeyR') {
        this.recenter();
      } else if (e.code === 'KeyM') {
        this.toggleMute();
      } else if (e.code === 'Escape') {
        if (this.calibWizard.open) this.calibWizard.hide();
        else if (this.quickMenuOpen) this.closeQuickMenu();
        else this.openQuickMenu();
      }
    });
    window.addEventListener('beforeunload', () => {
      try { this.client?.release(); } catch {}
    });
  }

  _hasVisibleMenuOverlay() {
    if (this.calibWizard?.open) return false; // calibration wizard uses primary button directly
    if (this.quickMenuOpen) return true;
    const overlays = document.querySelectorAll('.vs-overlay, .modal-overlay, .menu-overlay');
    for (const el of overlays) {
      if (!el.hidden && getComputedStyle(el).display !== 'none') return true;
    }
    return false;
  }

  _mountQuickMenu() {
    if (document.getElementById('vs-quick-menu')) return;
    const el = document.createElement('div');
    el.id = 'vs-quick-menu';
    el.className = 'vs-quick-overlay';
    el.hidden = true;
    el.innerHTML = `
      <div class="vs-quick-card">
        <div class="vs-calib-kicker">SIDE BUTTON QUICK MENU · 侧键快捷菜单</div>
        <h2>${this.title}</h2>
        <p class="vs-quick-sub">双击侧键 / 中长按侧键（0.65秒）随时呼出 · 用体感鼠标或键鼠选择</p>
        <div class="vs-quick-actions">
          <button class="vs-primary-btn" id="vs-qm-resume" type="button">▶ 继续游戏</button>
          <button class="vs-btn vs-qm-btn" id="vs-qm-recenter" type="button">◎ 立即回正准星 / 中心</button>
          <button class="vs-btn vs-qm-btn" id="vs-qm-calib" type="button">🎯 任意握姿 3D 校准</button>
          <button class="vs-btn vs-qm-btn" id="vs-qm-reload" type="button">↺ 重新加载本游戏</button>
          <a class="vs-btn vs-qm-btn vs-qm-lobby" id="vs-qm-lobby" href="../?remote=1">← 返回游戏大厅</a>
        </div>
      </div>
    `;
    document.body.appendChild(el);
    this.quickMenuEl = el;
    el.querySelector('#vs-qm-resume').addEventListener('click', () => this.closeQuickMenu());
    el.querySelector('#vs-qm-recenter').addEventListener('click', () => {
      this.recenter();
      this.closeQuickMenu();
    });
    el.querySelector('#vs-qm-calib').addEventListener('click', () => {
      this.closeQuickMenu();
      this.openCalibrationModal();
    });
    el.querySelector('#vs-qm-reload').addEventListener('click', () => {
      window.location.reload();
    });
    el.querySelector('#vs-qm-lobby').addEventListener('click', () => {
      try { this.client?.release(); } catch {}
    });
  }

  openQuickMenu() {
    this.quickMenuOpen = true;
    if (this.quickMenuEl) this.quickMenuEl.hidden = false;
    this.airMouse.setEnabled(true);
    this.airMouse.focusPrimaryOrCenter();
    this.sfx.tone({ freq: 520, duration: 0.08, gain: 0.1 });
  }

  closeQuickMenu() {
    this.quickMenuOpen = false;
    clearTimeout(this._secHoldTimer);
    this._secHoldTimer = null;
    if (this.quickMenuEl) this.quickMenuEl.hidden = true;
    this.airMouse.setEnabled(this._hasVisibleMenuOverlay());
    this.sfx.tone({ freq: 420, duration: 0.07, gain: 0.08 });
  }

  _mountTopBar() {
    if (document.querySelector('.vs-topbar')) return;
    const bar = document.createElement('header');
    bar.className = 'vs-topbar';
    bar.style.setProperty('--vs-accent', this.accent);
    bar.innerHTML = `
      <div class="vs-top-left">
        <a class="vs-btn vs-back-btn" href="../?remote=1" title="返回游戏大厅（自动保持客厅体感遥控）">← 大厅</a>
        <div class="vs-title-group">
          <strong class="vs-game-title">${this.title}</strong>
          ${this.subtitle ? `<span class="vs-game-sub">${this.subtitle}</span>` : ''}
        </div>
      </div>
      <div class="vs-top-right">
        <span class="vs-status-pill" id="vs-shell-status">
          <span class="vs-dot" id="vs-shell-dot"></span>
          <span id="vs-shell-label">键盘/鼠标可直玩 · 检测 VoiceStick…</span>
        </span>
        <button class="vs-btn" id="vs-shell-calib" type="button" title="3D 任意握姿校准（随便怎么握都能用）">🎯 握姿校准</button>
        <button class="vs-btn" id="vs-shell-mute" type="button" title="开关音效 (M)">🔊</button>
      </div>
    `;
    document.body.prepend(bar);

    this.dotEl = bar.querySelector('#vs-shell-dot');
    this.labelEl = bar.querySelector('#vs-shell-label');
    this.muteBtn = bar.querySelector('#vs-shell-mute');
    this.calibBtn = bar.querySelector('#vs-shell-calib');

    bar.querySelector('.vs-back-btn').addEventListener('click', () => {
      try { this.client?.release(); } catch {}
    });
    this.calibBtn.addEventListener('click', () => this.openCalibrationModal());
    this.muteBtn.addEventListener('click', () => this.toggleMute());

    if (this.controlsHint) {
      const hint = document.createElement('div');
      hint.className = 'vs-controls-hint';
      hint.textContent = this.controlsHint;
      document.body.appendChild(hint);
    }

    const toast = document.createElement('div');
    toast.className = 'vs-toast';
    toast.id = 'vs-shell-toast';
    toast.hidden = true;
    document.body.appendChild(toast);
    this.toastEl = toast;
  }

  get calibOpen() {
    return Boolean(this.calibWizard?.open);
  }

  openCalibrationModal() {
    this.calibWizard.show();
  }

  closeCalibrationModal() {
    this.calibWizard.hide();
  }

  showToast(text, durationMs = 1700) {
    if (!this.toastEl) return;
    this.toastEl.textContent = text;
    this.toastEl.hidden = false;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      if (this.toastEl) this.toastEl.hidden = true;
    }, durationMs);
  }

  calibrateAll() {
    for (const r of Object.keys(this.trackers)) this.trackers[r].calibrate();
    this.sfx.chime(4);
    this.showToast('🎯 已快速归零当前握姿与 Yaw');
    this.onCalibrated?.();
    this.onRecenter?.();
  }

  recenter() {
    for (const r of Object.keys(this.trackers)) this.trackers[r].recenter();
    this.sfx.tone({ freq: 660, duration: 0.08, gain: 0.1 });
    this.showToast('◎ 水平中心已回正');
    this.onRecenter?.();
  }

  _connectBridge() {
    const params = new URLSearchParams(window.location.search);
    const wsUrl = params.get('ws') || DEFAULT_WS_URL;
    // IMPORTANT: Keep `passive: true` during initial WS handshake so we NEVER send
    // invalid role names (e.g. 'player1'/'player2') or lock `MotionBindings` to 2 roles
    // when only 1 StickS3 is connected! VoiceStickApp immediately pushes `roster` after
    // `welcome`, and we bind exact valid protocol roles ('racket' or ['leftHand','rightHand']).
    this.client = new VoiceStickMotionClient({
      wsUrl,
      passive: true,
      roles: [],
      swingToJoin: false,
      onStatus: (state, label) => {
        this.connected = state === 'connected';
        if (state === 'disconnected' || state === 'auth_denied' || state === 'superseded') {
          this.wireRoles = null;
          this.roleToDevice = {};
          this.deviceToRole = {};
        }
        if (this.dotEl) {
          this.dotEl.className = 'vs-dot ' + (
            state === 'connected' ? 'live' :
            state === 'auth_required' ? 'warn' : ''
          );
        }
        if (this.labelEl) {
          this.labelEl.textContent = state === 'disconnected'
            ? '键盘/鼠标试玩模式（未连 VoiceStick）'
            : label;
        }
        this._emitStatus();
      },
      onRoster: (roster) => {
        this.devices = Array.isArray(roster.devices) ? roster.devices : [];
        const rawAssign = roster.assignments || {};

        // Map protocol wire roles ('racket' | 'leftHand' | 'rightHand') -> game logical roles (`this.roles`)
        const mapWireToLogical = (wireRole) => {
          if (this.roles.includes(wireRole)) return wireRole;
          if (wireRole === 'racket') return this.roles[0];
          if (wireRole === 'leftHand') return this.roles[0];
          if (wireRole === 'rightHand') return this.roles[1] || this.roles[0];
          return this.roles[0];
        };

        this.roleToDevice = {};
        this.deviceToRole = {};
        for (const [wireRole, devId] of Object.entries(rawAssign)) {
          if (!devId) continue;
          const logical = mapWireToLogical(wireRole);
          this.roleToDevice[logical] = devId;
          this.deviceToRole[String(devId).toUpperCase()] = logical;
        }

        // Auto-bind with 100% VoiceStickApp-compliant InputRequest!
        // Rules from MotionInput.swift:
        //  1) roles must ONLY contain 'racket' | 'leftHand' | 'rightHand'
        //  2) assignments keys MUST match roles set 1-to-1 (never partial 1-of-2!)
        //  3) once roles is set on a WS connection, it stays fixed for that connection
        if (this.devices.length > 0 && Object.keys(rawAssign).length === 0) {
          const wantTwo = this.roles.length >= 2 && this.devices.length >= 2;
          if (wantTwo && (!this.wireRoles || this.wireRoles.length === 2)) {
            // Preserve ordering if game asked for ['rightHand', 'leftHand'] vs ['leftHand', 'rightHand']
            const wRoles = (this.roles[0] === 'rightHand' && this.roles[1] === 'leftHand')
              ? ['rightHand', 'leftHand']
              : ['leftHand', 'rightHand'];
            this.wireRoles = wRoles;
            const assignMap = {
              [wRoles[0]]: this.devices[0].id,
              [wRoles[1]]: this.devices[1].id,
            };
            this.client.assignRoles(wRoles, assignMap);
            this.roleToDevice[this.roles[0]] = this.devices[0].id;
            this.roleToDevice[this.roles[1]] = this.devices[1].id;
            this.deviceToRole[String(this.devices[0].id).toUpperCase()] = this.roles[0];
            this.deviceToRole[String(this.devices[1].id).toUpperCase()] = this.roles[1];
          } else if (!this.wireRoles || this.wireRoles.length === 1) {
            this.wireRoles = ['racket'];
            const dev0 = this.devices[0];
            this.client.assignRoles(['racket'], { racket: dev0.id });
            this.roleToDevice[this.roles[0]] = dev0.id;
            this.deviceToRole[String(dev0.id).toUpperCase()] = this.roles[0];
          }
        }

        this._updateConnectedLabel();
        this._emitStatus();
      },
      onSample: (sample) => {
        this.sampleCount++;
        const now = performance.now();
        if (now - this._hzAt >= 1000) {
          this.hz = Math.round((this.sampleCount * 1000) / (now - this._hzAt));
          this.sampleCount = 0;
          this._hzAt = now;
          this._updateConnectedLabel();
        }
        const devKey = String(sample.deviceId || '').toUpperCase();
        let role = this.deviceToRole[devKey];
        if (!role) {
          role = this.roles[0];
          this.deviceToRole[devKey] = role;
          this.roleToDevice[role] = sample.deviceId;
        }
        const tracker = this.trackers[role] || (this.trackers[role] = new SixAxisTracker());
        tracker.update(sample);

        // Prompt full 3-DoF grip calibration on first real connection if not already calibrated
        if (!this.hasReceivedSample) {
          this.hasReceivedSample = true;
          if (this.autoPromptCalibration && !this.hasAutoPromptedCalib && !loadSavedGripMatrix()) {
            this.hasAutoPromptedCalib = true;
            this.openCalibrationModal();
          }
        }

        if (this.calibWizard.open) {
          if (role === this.roles[0]) this.calibWizard.pushTracker(tracker, now);
          return;
        }

        // Auto-activate Air-Mouse whenever a menu/start/gameover overlay is visible!
        const menuOpen = this._hasVisibleMenuOverlay();
        this.airMouse.setEnabled(menuOpen);
        if (menuOpen && role === this.roles[0]) {
          this.airMouse.pushTracker(tracker, now);
        }

        this.onSample?.(sample, role, tracker);
      },
      onButton: (msg) => {
        this.sfx.ensure();
        const devKey = String(msg.deviceId || '').toUpperCase();
        const role = this.deviceToRole[devKey] || this.roles[0];
        const primaryTracker = this.trackers[this.roles[0]];

        // Visual feedback pulse on status bar whenever a real StickS3 button edge arrives
        if (msg.action === 'down' && this.labelEl) {
          const btnName = msg.button === 'primary' ? '语音键' : '侧键';
          this.labelEl.textContent = `● 收到${btnName}信号`;
          clearTimeout(this._btnPulseTimer);
          this._btnPulseTimer = setTimeout(() => this._updateConnectedLabel(), 450);
        }

        if (this.calibWizard.open && msg.action === 'down') {
          if (msg.button === 'primary') {
            this.calibWizard.advanceStep(primaryTracker);
            return;
          }
          if (msg.button === 'secondary') {
            this.calibWizard.hide();
            return;
          }
        }

        // Always sync menuOpen right at button time (never rely on stale onSample state!)
        const menuOpen = this._hasVisibleMenuOverlay();
        this.airMouse.setEnabled(menuOpen);

        // Universal Side-Button (secondary) double-click (<360ms) or 0.65s medium-hold -> Quick Pause/Lobby Menu!
        // Safe vs StickS3 firmware 3.0s pairing hold.
        if (msg.button === 'secondary') {
          if (msg.action === 'down') {
            const now = performance.now();
            this._secIsDown = true;
            this._secDownAt = now;
            clearTimeout(this._secHoldTimer);
            if (now - this._secLastDownMs < 360) {
              this._secLastDownMs = 0;
              if (this.quickMenuOpen) this.closeQuickMenu();
              else this.openQuickMenu();
              return;
            }
            this._secLastDownMs = now;
            this._secHoldTimer = setTimeout(() => {
              this._secHoldTimer = null;
              if (!this._secIsDown || performance.now() - this._secDownAt < 580) return;
              if (!this.calibWizard.open) {
                if (this.quickMenuOpen) this.closeQuickMenu();
                else this.openQuickMenu();
              }
            }, 650);
          } else if (msg.action === 'up') {
            this._secIsDown = false;
            clearTimeout(this._secHoldTimer);
            this._secHoldTimer = null;
          }
        }

        // Only let Air-Mouse consume button DOWN when a menu overlay is actually open!
        // Never swallow button UP so hold-to-charge games never get stuck.
        if (menuOpen && msg.action === 'down' && this.airMouse.enabled && this.airMouse.pushButton(msg)) {
          return;
        }

        const handled = this.onButton?.({ ...msg, role });
        // Default helpful fallback if a game did not handle single-press `secondary`
        if (handled === false && msg.button === 'secondary' && msg.action === 'down') {
          this.recenter();
        }
      },
    });
    this.client.connect();
  }

  _updateConnectedLabel() {
    if (!this.labelEl || !this.connected) return;
    const boundCount = Object.keys(this.roleToDevice).length;
    if (boundCount > 0) {
      const hzTxt = this.hz > 0 ? ` · ${this.hz}Hz` : '';
      this.labelEl.textContent = `VoiceStick 已连接 (${boundCount}/${this.roles.length} 台${hzTxt})`;
    } else if (this.devices.length > 0) {
      this.labelEl.textContent = `检测到 ${this.devices.length} 台设备 · 挥动加入`;
    } else {
      this.labelEl.textContent = '已连桌面端 · 键盘可先试玩';
    }
  }

  _emitStatus() {
    this.onStatusChange?.({
      connected: this.connected,
      deviceCount: this.devices.length,
      rolesBound: Object.keys(this.roleToDevice).length,
    });
  }

  toggleMute() {
    const m = this.sfx.toggleMute();
    if (this.muteBtn) this.muteBtn.textContent = m ? '🔇' : '🔊';
  }
}
