// VoiceStick 6-Axis Gyro Air-Mouse (shared/air-mouse.js)
// Clean 1:1 Free-Moving Pointer (NO magnetic pull, NO cursor hiding, NO layout shift):
// 1. World-gravity orthogonal angular velocity projection + 1-Euro adaptive low-pass filter
// 2. Cursor stays 100% visible at all times (including on top of tiles & buttons)
// 3. Pure direct hit-box activation: entering a slot/button activates `.vs-air-hover` immediately;
//    leaving the slot deactivates immediately (zero proximity snap or sticky cage)
// 4. 80ms click-lookback stabilization so thumb press micro-jerk never misses the active slot

const SETTINGS_KEY = 'voicestick_airmouse_cfg_v2';

export const AIR_MOUSE_PRESETS = {
  precise: { label: '精准稳控', pxPerDegX: 22, pxPerDegY: 17, accel: 0.35 },
  balanced: { label: '标准跟手', pxPerDegX: 34, pxPerDegY: 25, accel: 0.55 },
  agile: { label: '疾速灵敏', pxPerDegX: 48, pxPerDegY: 35, accel: 0.75 },
};

const CLICKABLE_SELECTOR = [
  'a[href]',
  'button:not(:disabled)',
  '[role="button"]',
  '[data-vs-target]',
  '.cell__link',
  '.game-card.playable',
  'input[type="range"]',
  'input[type="checkbox"]',
].join(', ');

// Classic 1-Euro Filter (Casiez et al., CHI 2012)
class OneEuroFilter {
  constructor(minCutoff = 1.8, beta = 0.045, dCutoff = 1.0) {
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
    this.deadzoneDps = 1.1;

    this.enabled = false;
    this.x = window.innerWidth * 0.5;
    this.y = window.innerHeight * 0.5;
    this.visX = this.x;
    this.visY = this.y;
    this.cursorState = 'free'; // 'free' | 'active' | 'press'
    this.hoveredEl = null;

    this.lastClickMs = 0;
    this.clickFreezeUntil = 0;
    this._enabledAt = 0;
    this._pxSpeed = 0;

    // Dwell tracking for smart preloading (`vs:aim-dwell`)
    this._dwellTarget = null;
    this._dwellStartMs = 0;
    this._dwellDispatched = false;

    this.filterX = new OneEuroFilter(1.8, 0.045, 1.0);
    this.filterY = new OneEuroFilter(1.8, 0.045, 1.0);

    // 180 ms history ring buffer for click-press stabilization
    this.history = [];
    this.telemetry = { rawHoriz: 0, rawVert: 0, dtMs: 10, gripAngleDeg: 0 };

    this._rafScheduled = false;
    this._mountCursor();

    window.addEventListener('resize', () => {
      this.x = Math.max(8, Math.min(window.innerWidth - 8, this.x));
      this.y = Math.max(8, Math.min(window.innerHeight - 8, this.y));
      this.visX = this.x;
      this.visY = this.y;
      this._scheduleRender();
    });

    window.addEventListener('blur', () => this._resetTransient());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this._resetTransient();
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
    style.id = 'vs-air-cursor-style';
    style.textContent = `
      .vs-air-cursor {
        position: fixed;
        left: 0;
        top: 0;
        z-index: 9999;
        width: 34px;
        height: 34px;
        margin: -17px 0 0 -17px;
        border-radius: 50%;
        pointer-events: none;
        will-change: transform;
        opacity: 0.95;
      }
      .vs-air-cursor-ring {
        position: absolute;
        inset: 0;
        border-radius: 50%;
        border: 3px solid #F4F7FB;
        box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.65), 0 0 12px rgba(47, 140, 255, 0.32);
        transition: border-color 90ms ease, transform 90ms ease, box-shadow 90ms ease;
      }
      .vs-air-cursor-dot {
        position: absolute;
        left: 50%;
        top: 50%;
        width: 7px;
        height: 7px;
        margin: -3.5px 0 0 -3.5px;
        border-radius: 50%;
        background: #F4F7FB;
        box-shadow: 0 0 0 1.5px rgba(0, 0, 0, 0.65);
        transition: background-color 90ms ease, transform 90ms ease;
      }
      /* Keep cursor 100% visible on tiles/buttons; highlight ring to indicate slot ready */
      .vs-air-cursor[data-state="active"] .vs-air-cursor-ring {
        border-color: #38BDF8;
        box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.72), 0 0 16px rgba(56, 189, 248, 0.55);
      }
      .vs-air-cursor[data-state="active"] .vs-air-cursor-dot {
        background: #2FD17A;
      }
      .vs-air-cursor[data-state="press"] .vs-air-cursor-ring,
      .vs-air-cursor[data-state="press"] .vs-air-cursor-dot {
        transform: scale(0.84);
      }
      .vs-air-cursor[hidden] {
        display: none !important;
      }
      /* Zero-layout-shift default highlight (outline never changes box geometry or reflows!) */
      :where(.vs-air-hover):not(.cell__link) {
        outline: 2px solid #6BB0FF;
        outline-offset: 2px;
      }
      .vs-air-ripple {
        position: fixed;
        z-index: 9998;
        width: 16px;
        height: 16px;
        margin: -8px 0 0 -8px;
        border-radius: 50%;
        border: 2.5px solid #38BDF8;
        pointer-events: none;
        animation: vsAirRipple 0.30s ease-out forwards;
      }
      @keyframes vsAirRipple {
        from { transform: scale(1); opacity: 0.9; }
        to { transform: scale(3.0); opacity: 0; }
      }
    `;
    document.head.appendChild(style);

    const el = document.createElement('div');
    el.id = 'vs-air-cursor';
    el.className = 'vs-air-cursor';
    el.dataset.state = 'free';
    el.hidden = true;
    el.innerHTML = '<span class="vs-air-cursor-ring"></span><span class="vs-air-cursor-dot"></span>';
    document.body.appendChild(el);
    this.cursorEl = el;
  }

  _resetTransient() {
    this.filterX.reset();
    this.filterY.reset();
    this.history = [];
    this._pxSpeed = 0;
    this._clearHover();
  }

  setEnabled(flag) {
    const next = Boolean(flag);
    if (this.enabled === next) return;
    this.enabled = next;
    this._resetTransient();
    if (this.cursorEl) this.cursorEl.hidden = !next;
    if (next) {
      this._enabledAt = performance.now();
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
        this.visX = this.x;
        this.visY = this.y;
        this.filterX.reset();
        this.filterY.reset();
        this.history = [];
        this._setHovered(primaryBtn, performance.now());
        this._scheduleRender();
        return;
      }
    }
    this.center();
  }

  center() {
    this.x = window.innerWidth * 0.5;
    this.y = window.innerHeight * 0.5;
    this.visX = this.x;
    this.visY = this.y;
    this.filterX.reset();
    this.filterY.reset();
    this.history = [];
    this._scheduleRender();
  }

  pushTracker(tracker, nowMs = performance.now()) {
    if (!this.enabled || !tracker) return;

    const dt = Math.max(0.002, Math.min(0.05, tracker.lastDt || 0.01));
    const [gx, gy, gz] = tracker.gyro;
    const [gex, gey, gez] = tracker.gEst || [0, 1, 0];

    const yawWorld = gx * gex + gy * gey + gz * gez;
    const uprightFactor = Math.max(0, Math.min(1, gey));
    const rawHoriz = yawWorld + 0.58 * uprightFactor * gz;

    let rx = 1 - gex * gex;
    let ry = -gex * gey;
    let rz = -gex * gez;
    let rLen = Math.hypot(rx, ry, rz);
    if (rLen < 0.25) {
      rx = -gey; ry = gex; rz = 0;
      rLen = Math.hypot(rx, ry, rz) || 1;
    }
    const rawVert = (gx * rx + gy * ry + gz * rz) / rLen;

    this.telemetry.rawHoriz = rawHoriz;
    this.telemetry.rawVert = rawVert;
    this.telemetry.dtMs = Math.round(dt * 1000);
    this.telemetry.gripAngleDeg = Math.round(Math.acos(Math.max(-1, Math.min(1, gey))) * 180 / Math.PI);

    if (nowMs < this.clickFreezeUntil) return;

    const fHoriz = this.filterX.filter(rawHoriz, dt);
    const fVert = this.filterY.filter(rawVert, dt);

    const dz = this.deadzoneDps;
    const wx = Math.abs(fHoriz) < dz ? 0 : (Math.abs(fHoriz) - dz) * Math.sign(fHoriz);
    const wy = Math.abs(fVert) < dz ? 0 : (Math.abs(fVert) - dz) * Math.sign(fVert);

    const angSpeed = Math.hypot(wx, wy);
    const precisionScale = angSpeed < 20 ? (0.76 + 0.24 * (angSpeed / 20)) : 1.0;
    const flickBoost = 1 + this.accelStrength * Math.min(1.3, Math.max(0, (angSpeed - 35) / 140));
    const curve = precisionScale * flickBoost;

    const vwScale = Math.max(0.85, window.innerWidth / 1280);
    const vhScale = Math.max(0.85, window.innerHeight / 800);
    const signX = this.invertX ? 1 : -1;
    const signY = this.invertY ? 1 : -1;

    // Pure 1:1 free motion — NO hover deceleration drag, NO magnetic anchor lock!
    const dx = signX * wx * dt * this.pxPerDegX * vwScale * curve;
    const dy = signY * wy * dt * this.pxPerDegY * vhScale * curve;

    const nextX = Math.max(8, Math.min(window.innerWidth - 8, this.x + dx));
    const nextY = Math.max(8, Math.min(window.innerHeight - 8, this.y + dy));
    this._pxSpeed = Math.hypot(nextX - this.x, nextY - this.y) / dt;
    this.x = nextX;
    this.y = nextY;

    this.history.push({ t: nowMs, x: this.x, y: this.y });
    while (this.history.length > 2 && nowMs - this.history[0].t > 190) {
      this.history.shift();
    }

    // Smooth, responsive edge auto-scroll on scrollable pages (Lobby)
    if (this.autoScroll && document.documentElement.scrollHeight > window.innerHeight + 20) {
      const edgePx = Math.min(130, window.innerHeight * 0.15);
      if (this.y < edgePx) {
        const strength = Math.min(1, (edgePx - this.y) / edgePx);
        const speed = 320 + strength * strength * 1330; // 320 -> 1650 px/s
        window.scrollBy(0, -speed * dt);
      } else if (this.y > window.innerHeight - edgePx) {
        const strength = Math.min(1, (this.y - (window.innerHeight - edgePx)) / edgePx);
        const speed = 320 + strength * strength * 1330; // 320 -> 1650 px/s
        window.scrollBy(0, speed * dt);
      }
    }

    this._scheduleRender();
  }

  _scheduleRender() {
    if (this._rafScheduled) return;
    this._rafScheduled = true;
    requestAnimationFrame(() => {
      this._rafScheduled = false;
      const now = performance.now();
      this._updateHover(now);
      if (!this.cursorEl) return;

      // Exact 1:1 visual position — NO magnetic center pull!
      this.visX = this.x;
      this.visY = this.y;
      this.cursorEl.dataset.state = this.cursorState;
      this.cursorEl.style.transform = `translate3d(${this.visX.toFixed(1)}px, ${this.visY.toFixed(1)}px, 0)`;
    });
  }

  _clearHover() {
    if (this.hoveredEl) {
      this.hoveredEl.classList.remove('vs-air-hover');
      this.hoveredEl = null;
    }
    this._dwellTarget = null;
    this._dwellDispatched = false;
    if (this.cursorState !== 'press') this.cursorState = 'free';
  }

  _setHovered(el, nowMs = performance.now()) {
    if (this.hoveredEl === el) return;
    if (this.hoveredEl) this.hoveredEl.classList.remove('vs-air-hover');
    this.hoveredEl = el;
    if (el) {
      el.classList.add('vs-air-hover');
      this._dwellTarget = el;
      this._dwellStartMs = nowMs;
      this._dwellDispatched = false;
      if (this.cursorState !== 'press') this.cursorState = 'active';
    } else if (this.cursorState !== 'press') {
      this.cursorState = 'free';
    }
  }

  _findDirectClickableAt(x, y) {
    const stack = document.elementsFromPoint(x, y);
    for (const el of stack) {
      if (el.id === 'vs-air-cursor' || el.classList?.contains('vs-air-ripple')) continue;
      const target = el.closest(CLICKABLE_SELECTOR);
      if (target && !target.disabled && !target.hidden) {
        const s = getComputedStyle(target);
        if (s.display !== 'none' && s.visibility !== 'hidden' && s.pointerEvents !== 'none') {
          return target;
        }
      }
    }
    return null;
  }

  _updateHover(nowMs = performance.now()) {
    // Pure slot hit-test: over slot -> active; off slot -> free (zero magnetic snap!)
    const direct = this._findDirectClickableAt(this.x, this.y);
    if (direct) {
      this._setHovered(direct, nowMs);
      if (!this._dwellDispatched && this._dwellTarget === direct && nowMs - this._dwellStartMs >= 280) {
        this._dwellDispatched = true;
        direct.dispatchEvent(new CustomEvent('vs:aim-dwell', {
          bubbles: true,
          detail: { target: direct, x: this.x, y: this.y },
        }));
      }
    } else {
      this._clearHover();
    }
  }

  _spawnRipple(x, y) {
    const r = document.createElement('div');
    r.className = 'vs-air-ripple';
    r.style.left = `${x}px`;
    r.style.top = `${y}px`;
    document.body.appendChild(r);
    setTimeout(() => r.remove(), 320);
  }

  _getStabilizedClickPoint(nowMs) {
    if (this.history.length < 2) return { x: this.x, y: this.y };
    let best = null;
    let bestDiff = Infinity;
    for (let i = this.history.length - 1; i >= 0; i--) {
      const h = this.history[i];
      const age = nowMs - h.t;
      if (age >= 50 && age <= 120) {
        const diff = Math.abs(age - 80);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = h;
        }
      }
    }
    if (best && Math.hypot(best.x - this.x, best.y - this.y) < 90) {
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

    if (button === 'primary' && now - this._enabledAt < 320) return true;
    if (now - this.lastClickMs < 180) return true;
    this.lastClickMs = now;

    if (button === 'primary') {
      const pt = this._getStabilizedClickPoint(now);
      this.clickFreezeUntil = now + 75;
      this.cursorState = 'press';
      this._scheduleRender();
      setTimeout(() => {
        if (this.cursorState === 'press') {
          this.cursorState = this.hoveredEl ? 'active' : 'free';
          this._scheduleRender();
        }
      }, 80);

      this._spawnRipple(this.x, this.y);

      const target = this.hoveredEl || this._findDirectClickableAt(pt.x, pt.y);
      if (target) {
        if (this.onClick?.(target) !== false) {
          target.click();
        }
        return true;
      }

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
