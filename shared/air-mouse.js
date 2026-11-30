// VoiceStick Pro 6-Axis Gyro Air-Mouse (shared/air-mouse.js)
// Engineered like LG Magic Remote / Valve Steam Input / Nintendo Wii Pointer:
// 1. Hardware-clock `tracker.lastDt` integration (eliminates BLE multi-packet burst drops!)
// 2. True 1:1 Angular Mapping (deg-to-px: ~32 px/deg X, ~24 px/deg Y -> ~35° sweeps full screen!)
// 3. 1-Euro Adaptive Low-Pass Filter (rock-solid steady when hovering, <5ms lag when sweeping)
// 4. Zero-Lag Gyro-Fused Gravity World-Yaw & World-Pitch + Upright Wand-Tilt assist
// 5. 60 ms Click-Freeze Lookback Stabilization (thumb press on Primary button never nudges off target!)
// 6. requestAnimationFrame coalesced GPU transform rendering (silky 60/120fps, zero layout thrash)

const SETTINGS_KEY = 'voicestick_airmouse_cfg_v2';

export const AIR_MOUSE_PRESETS = {
  precise: { label: '精准稳控', pxPerDegX: 22, pxPerDegY: 17, accel: 0.35 },
  balanced: { label: '跟手 · 推荐', pxPerDegX: 34, pxPerDegY: 25, accel: 0.55 },
  agile: { label: '疾速灵敏', pxPerDegX: 48, pxPerDegY: 35, accel: 0.75 },
};

// Classic 1-Euro Filter (Casiez et al., CHI 2012):
// Heavily smooths micro-tremor at low speeds; opens cutoff wide at fast speeds for zero lag!
class OneEuroFilter {
  constructor(minCutoff = 2.2, beta = 0.045, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xPrev = null;
    this.dxPrev = 0;
  }
  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
  }
  _alpha(cutoff, dt) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / Math.max(0.001, dt));
  }
  filter(x, dt) {
    if (this.xPrev === null) {
      this.xPrev = x;
      this.dxPrev = 0;
      return x;
    }
    const dx = (x - this.xPrev) / Math.max(0.002, dt);
    const ad = this._alpha(this.dCutoff, dt);
    const edx = this.dxPrev + ad * (dx - this.dxPrev);
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    const a = this._alpha(cutoff, dt);
    const out = this.xPrev + a * (x - this.xPrev);
    this.xPrev = out;
    this.dxPrev = edx;
    return out;
  }
}

export class AirMouseController {
  constructor({
    onClick,
    onSecondary,
    autoScroll = true,
  } = {}) {
    this.onClick = onClick;
    this.onSecondary = onSecondary;
    this.autoScroll = autoScroll;

    const saved = this._loadConfig();
    this.pxPerDegX = saved.pxPerDegX ?? AIR_MOUSE_PRESETS.balanced.pxPerDegX;
    this.pxPerDegY = saved.pxPerDegY ?? AIR_MOUSE_PRESETS.balanced.pxPerDegY;
    this.accelStrength = saved.accel ?? AIR_MOUSE_PRESETS.balanced.accel;
    this.invertX = Boolean(saved.invertX);
    this.invertY = Boolean(saved.invertY);
    this.deadzoneDps = 1.15;

    this.enabled = false;
    this.x = window.innerWidth * 0.5;
    this.y = window.innerHeight * 0.5;
    this.hoveredEl = null;
    this.lastClickMs = 0;
    this.clickFreezeUntil = 0;

    // 1-Euro adaptive filters on world-projected angular velocities
    this.filterX = new OneEuroFilter(2.4, 0.06, 1.5);
    this.filterY = new OneEuroFilter(2.4, 0.06, 1.5);

    // 120 ms history ring buffer for click-stabilization lookback
    this.history = [];
    // Live telemetry for tuning UI
    this.telemetry = { rawHoriz: 0, rawVert: 0, dtMs: 10, gripAngleDeg: 0 };

    this._rafScheduled = false;
    this._mountCursor();

    window.addEventListener('resize', () => {
      this.x = Math.max(8, Math.min(window.innerWidth - 8, this.x));
      this.y = Math.max(8, Math.min(window.innerHeight - 8, this.y));
      this._scheduleRender();
    });
  }

  _loadConfig() {
    try {
      return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {};
    } catch {
      return {};
    }
  }

  _saveConfig() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({
        pxPerDegX: this.pxPerDegX,
        pxPerDegY: this.pxPerDegY,
        accel: this.accelStrength,
        invertX: this.invertX,
        invertY: this.invertY,
      }));
    } catch {}
  }

  applyPreset(name) {
    const p = AIR_MOUSE_PRESETS[name];
    if (!p) return;
    this.pxPerDegX = p.pxPerDegX;
    this.pxPerDegY = p.pxPerDegY;
    this.accelStrength = p.accel;
    this._saveConfig();
  }

  setConfig({ pxPerDegX, pxPerDegY, accel, invertX, invertY } = {}) {
    if (typeof pxPerDegX === 'number') this.pxPerDegX = Math.max(8, Math.min(80, pxPerDegX));
    if (typeof pxPerDegY === 'number') this.pxPerDegY = Math.max(8, Math.min(70, pxPerDegY));
    if (typeof accel === 'number') this.accelStrength = Math.max(0, Math.min(1.2, accel));
    if (typeof invertX === 'boolean') this.invertX = invertX;
    if (typeof invertY === 'boolean') this.invertY = invertY;
    this._saveConfig();
  }

  _mountCursor() {
    if (document.getElementById('vs-air-cursor')) {
      this.cursorEl = document.getElementById('vs-air-cursor');
      return;
    }
    const style = document.createElement('style');
    style.textContent = `
      .vs-air-cursor {
        position: fixed;
        left: 0;
        top: 0;
        z-index: 9999;
        width: 26px;
        height: 26px;
        margin: -13px 0 0 -13px;
        border-radius: 50%;
        border: 2.5px solid #38e8ff;
        background: radial-gradient(circle, rgba(56, 232, 255, 0.58), rgba(56, 232, 255, 0.08) 65%, transparent);
        box-shadow: 0 0 18px rgba(56, 232, 255, 0.8), inset 0 0 8px rgba(255, 255, 255, 0.65);
        pointer-events: none;
        will-change: transform;
      }
      .vs-air-cursor::after {
        content: "";
        position: absolute;
        left: 50%;
        top: 50%;
        width: 6px;
        height: 6px;
        margin: -3px 0 0 -3px;
        border-radius: 50%;
        background: #ffffff;
        box-shadow: 0 0 8px #ffffff;
      }
      .vs-air-cursor.hovering {
        border-color: #34f5a8;
        box-shadow: 0 0 24px rgba(52, 245, 168, 0.9);
      }
      .vs-air-cursor[hidden] {
        display: none !important;
      }
      .vs-air-hover {
        outline: 2.5px solid #34f5a8 !important;
        outline-offset: 2px !important;
        box-shadow: 0 0 22px rgba(52, 245, 168, 0.45) !important;
      }
      .vs-air-ripple {
        position: fixed;
        z-index: 9998;
        width: 14px;
        height: 14px;
        margin: -7px 0 0 -7px;
        border-radius: 50%;
        border: 2px solid #34f5a8;
        pointer-events: none;
        animation: vsAirRipple 0.4s ease-out forwards;
      }
      @keyframes vsAirRipple {
        from { transform: scale(1); opacity: 0.95; }
        to { transform: scale(4.2); opacity: 0; }
      }
    `;
    document.head.appendChild(style);

    const el = document.createElement('div');
    el.id = 'vs-air-cursor';
    el.className = 'vs-air-cursor';
    el.hidden = true;
    document.body.appendChild(el);
    this.cursorEl = el;
  }

  setEnabled(flag) {
    const next = Boolean(flag);
    if (this.enabled === next) return;
    this.enabled = next;
    this.filterX.reset();
    this.filterY.reset();
    this.history = [];
    if (this.cursorEl) this.cursorEl.hidden = !next;
    if (!next) {
      this._clearHover();
    } else {
      this.focusPrimaryOrCenter();
    }
  }

  focusPrimaryOrCenter() {
    const primaryBtn = this._findVisibleOverlayPrimaryBtn();
    if (primaryBtn) {
      const r = primaryBtn.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        this.x = Math.max(8, Math.min(window.innerWidth - 8, r.left + r.width * 0.5));
        this.y = Math.max(8, Math.min(window.innerHeight - 8, r.top + r.height * 0.5));
        this.filterX.reset();
        this.filterY.reset();
        this.history = [];
        this._scheduleRender();
        return;
      }
    }
    this.center();
  }

  center() {
    this.x = window.innerWidth * 0.5;
    this.y = window.innerHeight * 0.5;
    this.filterX.reset();
    this.filterY.reset();
    this.history = [];
    this._scheduleRender();
  }

  /**
   * Feed calibrated SixAxisTracker on every 100 Hz IMU sample.
   * Uses true hardware `tracker.lastDt` (never `performance.now()`), so BLE bursts
   * never drop angular displacement!
   */
  pushTracker(tracker, nowMs = performance.now()) {
    if (!this.enabled || !tracker) return;

    // Hardware clock dt (10 ms nominal at 100 Hz) — immune to BLE packet batching!
    const dt = tracker.lastDt || 0.01;
    const [gx, gy, gz] = tracker.gyro;
    const [gex, gey, gez] = tracker.gEst || [0, 1, 0];

    // 1) True World-Gravity Horizontal Yaw: dot(gyro, gEst)
    //    Zero cosine attenuation at ANY remote pitch angle (0° upright -> 90° flat laser pointer)!
    const yawWorld = gx * gex + gy * gey + gz * gez;

    // 2) Upright Wand-Tip Tilt Assist (for vertical wand grip: tilting stick tip left/right shares
    //    exact same sign as yawWorld, fading smoothly to 0 when held flat like a remote!)
    const uprightFactor = Math.max(0, Math.min(1, gey));
    const rawHoriz = yawWorld + 0.58 * uprightFactor * gz;

    // 3) True World-Horizontal Pitch Axis orthogonal to real-time gravity gEst:
    //    Even if your hand is rolled 25°, nodding up/down moves strictly vertically on screen!
    let rx = 1 - gex * gex;
    let ry = -gex * gey;
    let rz = -gex * gez;
    let rLen = Math.hypot(rx, ry, rz);
    if (rLen < 0.25) {
      // Fallback when held sideways 90° without calibration: cross(Z, gEst)
      rx = -gey; ry = gex; rz = 0;
      rLen = Math.hypot(rx, ry, rz) || 1;
    }
    const rawVert = (gx * rx + gy * ry + gz * rz) / rLen;

    this.telemetry.rawHoriz = rawHoriz;
    this.telemetry.rawVert = rawVert;
    this.telemetry.dtMs = Math.round(dt * 1000);
    this.telemetry.gripAngleDeg = Math.round(Math.acos(Math.max(-1, Math.min(1, gey))) * 180 / Math.PI);

    // Click-freeze stabilization: ignore micro-jerk for 90ms right after pressing Primary button
    if (nowMs < this.clickFreezeUntil) return;

    // 1-Euro Adaptive Filter: dead-still on hover, zero phase lag on sweep!
    const fHoriz = this.filterX.filter(rawHoriz, dt);
    const fVert = this.filterY.filter(rawVert, dt);

    // Tiny micro-tremor deadzone (1.15 dps)
    const dz = this.deadzoneDps;
    const wx = Math.abs(fHoriz) < dz ? 0 : (Math.abs(fHoriz) - dz) * Math.sign(fHoriz);
    const wy = Math.abs(fVert) < dz ? 0 : (Math.abs(fVert) - dz) * Math.sign(fVert);

    // True 1:1 Angular Displacement in degrees during this exact hardware sample interval
    const dDegX = wx * dt;
    const dDegY = wy * dt;

    // Smooth Valve-style precision + flick curve:
    // - Slow precision (< 18 dps): 0.72x -> 1.0x for effortless tiny button clicks
    // - Normal sweep (25..100 dps): ~1.0x -> 1.3x true 1:1 pointing
    // - Fast cross-screen flick (> 120 dps): up to 1.75x
    const angSpeed = Math.hypot(wx, wy);
    const precisionScale = angSpeed < 22 ? (0.72 + 0.28 * (angSpeed / 22)) : 1.0;
    const flickBoost = 1 + this.accelStrength * Math.min(1.4, Math.max(0, (angSpeed - 35) / 140));
    const curve = precisionScale * flickBoost;

    // Viewport-normalized 1:1 angular gain (default ~34 px/deg X on 1280px, ~25 px/deg Y on 800px)
    const vwScale = Math.max(0.85, window.innerWidth / 1280);
    const vhScale = Math.max(0.85, window.innerHeight / 800);
    const signX = this.invertX ? 1 : -1;
    const signY = this.invertY ? 1 : -1;

    const dx = signX * dDegX * this.pxPerDegX * vwScale * curve;
    const dy = signY * dDegY * this.pxPerDegY * vhScale * curve;

    this.x = Math.max(8, Math.min(window.innerWidth - 8, this.x + dx));
    this.y = Math.max(8, Math.min(window.innerHeight - 8, this.y + dy));

    // Record history for 60ms thumb-press click-stabilization lookback
    this.history.push({ t: nowMs, x: this.x, y: this.y, speed: angSpeed });
    while (this.history.length > 2 && nowMs - this.history[0].t > 120) {
      this.history.shift();
    }

    // Smooth edge auto-scroll on scrollable pages (like the Lobby!)
    if (this.autoScroll && document.documentElement.scrollHeight > window.innerHeight + 20) {
      const edgePx = Math.min(92, window.innerHeight * 0.12);
      if (this.y < edgePx) {
        const strength = (edgePx - this.y) / edgePx;
        window.scrollBy(0, -strength * 560 * dt);
      } else if (this.y > window.innerHeight - edgePx) {
        const strength = (this.y - (window.innerHeight - edgePx)) / edgePx;
        window.scrollBy(0, strength * 560 * dt);
      }
    }

    this._scheduleRender();
  }

  _scheduleRender() {
    if (this._rafScheduled) return;
    this._rafScheduled = true;
    requestAnimationFrame(() => {
      this._rafScheduled = false;
      this._updateHover();
      if (!this.cursorEl) return;
      const scale = this.hoveredEl ? 1.28 : 1.0;
      this.cursorEl.style.transform = `translate3d(${this.x.toFixed(1)}px, ${this.y.toFixed(1)}px, 0) scale(${scale})`;
      this.cursorEl.classList.toggle('hovering', Boolean(this.hoveredEl));
    });
  }

  _clearHover() {
    if (this.hoveredEl) {
      this.hoveredEl.classList.remove('vs-air-hover');
      this.hoveredEl = null;
    }
  }

  _findClickableAt(x, y) {
    const stack = document.elementsFromPoint(x, y);
    for (const el of stack) {
      if (el.id === 'vs-air-cursor' || el.classList?.contains('vs-air-ripple')) continue;
      const target = el.closest('a[href], button:not(:disabled), [role="button"], .game-card.playable a, input[type="range"], input[type="checkbox"]');
      if (target) return target;
    }
    return null;
  }

  _updateHover() {
    const hit = this._findClickableAt(this.x, this.y);
    if (hit !== this.hoveredEl) {
      this._clearHover();
      if (hit) {
        hit.classList.add('vs-air-hover');
        this.hoveredEl = hit;
      }
    }
  }

  _spawnRipple(x, y) {
    const r = document.createElement('div');
    r.className = 'vs-air-ripple';
    r.style.left = `${x}px`;
    r.style.top = `${y}px`;
    document.body.appendChild(r);
    setTimeout(() => r.remove(), 420);
  }

  // Pick the steadiest cursor point from 30..75ms ago if thumb button press caused a sudden jerk!
  _getStabilizedClickPoint(nowMs) {
    if (this.history.length < 3) return { x: this.x, y: this.y };
    let best = { x: this.x, y: this.y, speed: Infinity };
    for (let i = this.history.length - 1; i >= 0; i--) {
      const h = this.history[i];
      const age = nowMs - h.t;
      if (age >= 25 && age <= 80 && h.speed < best.speed) {
        best = h;
      }
    }
    // Only roll back if the user wasn't intentionally sweeping super fast
    if (best.speed < 40 && Math.hypot(best.x - this.x, best.y - this.y) < 95) {
      return { x: best.x, y: best.y };
    }
    return { x: this.x, y: this.y };
  }

  _findVisibleOverlayPrimaryBtn() {
    const selectors = [
      '.vs-quick-overlay:not([hidden]) .vs-primary-btn',
      '.vs-overlay:not([hidden]) .vs-primary-btn',
      '.vs-overlay:not([hidden]) button[id*="start"]',
      '.vs-overlay:not([hidden]) button[id*="replay"]',
      '.vs-overlay:not([hidden]) button[id*="continue"]',
      '.vs-overlay:not([hidden]) button[id*="close"]',
    ];
    for (const sel of selectors) {
      const list = document.querySelectorAll(sel);
      for (let i = list.length - 1; i >= 0; i--) {
        const btn = list[i];
        if (!btn.hidden && !btn.disabled && getComputedStyle(btn).display !== 'none') {
          const parentOverlay = btn.closest('.vs-overlay, .vs-quick-overlay');
          if (!parentOverlay || (!parentOverlay.hidden && getComputedStyle(parentOverlay).display !== 'none')) {
            return btn;
          }
        }
      }
    }
    return null;
  }

  pushButton({ button, action }) {
    if (!this.enabled || action !== 'down') return false;
    const now = performance.now();
    if (now - this.lastClickMs < 200) return true;
    this.lastClickMs = now;

    if (button === 'primary') {
      const pt = this._getStabilizedClickPoint(now);
      this.x = pt.x;
      this.y = pt.y;
      this.clickFreezeUntil = now + 90;
      this._scheduleRender();
      this._spawnRipple(pt.x, pt.y);
      const target = this._findClickableAt(pt.x, pt.y);
      if (target) {
        if (this.onClick?.(target) !== false) {
          target.click();
        }
        return true;
      }
      // If cursor wasn't aimed directly at a button while an overlay/menu is open,
      // auto-click the active overlay's primary CTA (Start / Replay / Continue) instead of swallowing the press!
      const fallbackBtn = this._findVisibleOverlayPrimaryBtn();
      if (fallbackBtn) {
        if (this.onClick?.(fallbackBtn) !== false) {
          fallbackBtn.click();
        }
        return true;
      }
      return false;
    }
    if (button === 'secondary') {
      if (this.onSecondary?.() !== false) {
        this.focusPrimaryOrCenter();
      }
      return true;
    }
    return false;
  }
}
