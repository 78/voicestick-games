// Unified 0.8 s Secondary-Button Home Hold Controller & Circular Progress HUD
// Zero external CSS dependencies and strictly zero emojis (clean geometric SVG only).

const STYLE_ID = 'vs-home-hold-styles';
const RING_RADIUS = 18;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const ICON_SVG = {
  home: `
    <svg class="vs-hh-glyph" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M4 11.2 12 4.5l8 6.7" />
      <path d="M6.8 10.5V19.2a.8.8 0 0 0 .8.8h8.8a.8.8 0 0 0 .8-.8v-8.7" />
    </svg>
  `,
  exit: `
    <svg class="vs-hh-glyph" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="9" y="3.5" width="6" height="10.5" rx="3" />
      <path d="M6 11.5a6 6 0 0 0 12 0" />
      <path d="M12 17.5V21" />
      <path d="M9 21h6" />
    </svg>
  `,
};

function ensureStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.vs-home-hold-hud {
  position: fixed;
  left: 50%;
  bottom: 44px;
  z-index: 10050;
  display: inline-flex;
  align-items: center;
  gap: 14px;
  padding: 12px 22px 12px 14px;
  border-radius: 999px;
  background: rgba(9, 14, 24, 0.92);
  border: 1px solid rgba(56, 232, 255, 0.34);
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.56), 0 0 0 1px rgba(255, 255, 255, 0.06) inset;
  backdrop-filter: blur(18px) saturate(140%);
  -webkit-backdrop-filter: blur(18px) saturate(140%);
  color: #f4f7fb;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Noto Sans SC", system-ui, sans-serif;
  pointer-events: none;
  opacity: 0;
  transform: translate(-50%, 10px) scale(0.95);
  transition: opacity 140ms cubic-bezier(0.2, 0.8, 0.2, 1),
              transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1),
              border-color 160ms ease;
}
.vs-home-hold-hud[hidden] {
  display: none !important;
}
.vs-home-hold-hud.is-visible {
  opacity: 1;
  transform: translate(-50%, 0) scale(1);
}
.vs-home-hold-hud.is-done {
  border-color: rgba(47, 209, 122, 0.72);
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.56), 0 0 24px rgba(47, 209, 122, 0.28);
}
.vs-hh-ring-wrap {
  position: relative;
  width: 44px;
  height: 44px;
  flex: none;
  display: grid;
  place-items: center;
  color: #38e8ff;
}
.vs-home-hold-hud.is-done .vs-hh-ring-wrap {
  color: #2fd17a;
}
.vs-hh-ring {
  width: 44px;
  height: 44px;
  transform: rotate(-90deg);
}
.vs-hh-track {
  fill: none;
  stroke: rgba(255, 255, 255, 0.16);
  stroke-width: 3.5;
}
.vs-hh-progress {
  fill: none;
  stroke: #38e8ff;
  stroke-width: 3.5;
  stroke-linecap: round;
  transition: stroke 140ms ease;
}
.vs-home-hold-hud.is-done .vs-hh-progress {
  stroke: #2fd17a;
}
.vs-hh-glyph {
  position: absolute;
  inset: 0;
  margin: auto;
}
.vs-hh-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  text-align: left;
  white-space: nowrap;
}
.vs-hh-title {
  font-size: 15px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.01em;
  color: #f4f7fb;
}
.vs-hh-sub {
  font-size: 12px;
  font-weight: 500;
  line-height: 1.25;
  color: #9ba8bd;
}
`;
  document.head.appendChild(style);
}

export class SecondaryButtonController {
  constructor({
    holdMs = 800,
    showDelayMs = 150,
    shortPressCooldownMs = 180,
    label = '继续按住返回游戏大厅',
    subLabel = '松开取消',
    doneLabel = '正在返回游戏大厅…',
    icon = 'home',
    onShortPress = null,
    onHoldComplete = null,
    onHoldStart = null,
  } = {}) {
    this.holdMs = holdMs;
    this.showDelayMs = showDelayMs;
    this.shortPressCooldownMs = shortPressCooldownMs;
    this.label = label;
    this.subLabel = subLabel;
    this.doneLabel = doneLabel;
    this.icon = icon;
    this.onShortPress = onShortPress;
    this.onHoldComplete = onHoldComplete;
    this.onHoldStart = onHoldStart;

    this._down = false;
    this._downAt = 0;
    this._consumed = false;
    this._shown = false;
    this._meta = null;
    this._raf = 0;
    this._holdTimer = null;
    this._hideTimer = null;
    this._lastShortAt = 0;

    this._hudEl = null;
    this._progressEl = null;
    this._titleEl = null;
    this._subEl = null;
    this._glyphWrapEl = null;
  }

  _ensureHud() {
    if (this._hudEl || typeof document === 'undefined') return;
    ensureStyles();
    const el = document.createElement('div');
    el.className = 'vs-home-hold-hud';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.hidden = true;
    el.innerHTML = `
      <div class="vs-hh-ring-wrap">
        <svg class="vs-hh-ring" viewBox="0 0 44 44" aria-hidden="true">
          <circle class="vs-hh-track" cx="22" cy="22" r="${RING_RADIUS}" />
          <circle class="vs-hh-progress" cx="22" cy="22" r="${RING_RADIUS}"
            stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}"
            stroke-dashoffset="${RING_CIRCUMFERENCE.toFixed(2)}" />
        </svg>
        <span class="vs-hh-glyph-slot">${ICON_SVG[this.icon] || ICON_SVG.home}</span>
      </div>
      <div class="vs-hh-text">
        <div class="vs-hh-title"></div>
        <div class="vs-hh-sub"></div>
      </div>
    `;
    document.body.appendChild(el);
    this._hudEl = el;
    this._progressEl = el.querySelector('.vs-hh-progress');
    this._titleEl = el.querySelector('.vs-hh-title');
    this._subEl = el.querySelector('.vs-hh-sub');
    this._glyphWrapEl = el.querySelector('.vs-hh-glyph-slot');
  }

  _setProgress(p) {
    if (!this._progressEl) return;
    const clamped = Math.max(0, Math.min(1, p));
    this._progressEl.style.strokeDashoffset = (RING_CIRCUMFERENCE * (1 - clamped)).toFixed(2);
  }

  _showHud() {
    this._ensureHud();
    if (!this._hudEl) return;
    clearTimeout(this._hideTimer);
    this._hideTimer = null;
    this._hudEl.classList.remove('is-done');
    if (this._titleEl) this._titleEl.textContent = this.label;
    if (this._subEl) this._subEl.textContent = this.subLabel;
    if (this._glyphWrapEl) this._glyphWrapEl.innerHTML = ICON_SVG[this.icon] || ICON_SVG.home;
    this._hudEl.hidden = false;
    void this._hudEl.offsetWidth;
    this._hudEl.classList.add('is-visible');
  }

  _hideHud(immediate = false) {
    clearTimeout(this._hideTimer);
    this._hideTimer = null;
    if (!this._hudEl) return;
    this._hudEl.classList.remove('is-visible');
    if (immediate) {
      this._hudEl.classList.remove('is-done');
      this._hudEl.hidden = true;
      this._setProgress(0);
    } else {
      this._hideTimer = setTimeout(() => {
        if (!this._hudEl || this._down) return;
        this._hudEl.classList.remove('is-done');
        this._hudEl.hidden = true;
        this._setProgress(0);
      }, 170);
    }
  }

  _stopLoop() {
    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
    clearTimeout(this._holdTimer);
    this._holdTimer = null;
  }

  _completeHold() {
    if (!this._down || this._consumed) return;
    this._consumed = true;
    this._stopLoop();
    this._showHud();
    this._setProgress(1);
    if (this._hudEl) this._hudEl.classList.add('is-done');
    if (this._titleEl) this._titleEl.textContent = this.doneLabel;
    if (this._subEl) this._subEl.textContent = '';

    const meta = this._meta;
    this.onHoldComplete?.(meta);

    clearTimeout(this._hideTimer);
    this._hideTimer = setTimeout(() => {
      this._hideHud(false);
    }, 520);
  }

  _tick = () => {
    this._raf = 0;
    if (!this._down || this._consumed) return;
    const elapsed = performance.now() - this._downAt;
    if (elapsed >= this.holdMs) {
      this._completeHold();
      return;
    }
    if (elapsed >= this.showDelayMs) {
      if (!this._shown) {
        this._shown = true;
        this._showHud();
        this.onHoldStart?.(this._meta);
      }
      const span = Math.max(1, this.holdMs - this.showDelayMs);
      this._setProgress((elapsed - this.showDelayMs) / span);
    }
    this._raf = requestAnimationFrame(this._tick);
  };

  handleButton(action, meta = null) {
    if (action === 'down') {
      if (this._down) return;
      this._down = true;
      this._downAt = performance.now();
      this._consumed = false;
      this._shown = false;
      this._meta = meta;
      this._stopLoop();
      this._setProgress(0);
      this._holdTimer = setTimeout(() => this._completeHold(), this.holdMs + 16);
      this._raf = requestAnimationFrame(this._tick);
      return;
    }

    if (action === 'up') {
      if (!this._down) return;
      const wasConsumed = this._consumed;
      const metaCopy = this._meta;
      this._down = false;
      this._shown = false;
      this._meta = null;
      this._stopLoop();

      if (!wasConsumed) {
        this._hideHud(false);
        const now = performance.now();
        if (now - this._lastShortAt >= this.shortPressCooldownMs) {
          this._lastShortAt = now;
          this.onShortPress?.(metaCopy);
        }
      }
    }
  }

  cancel() {
    this._down = false;
    this._consumed = false;
    this._shown = false;
    this._meta = null;
    this._stopLoop();
    this._hideHud(true);
  }
}
