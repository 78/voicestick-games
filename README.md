# VoiceStick Games

Open web games lobby for 6-axis VoiceStick devices (such as StickS3), powered by GitHub Pages and the open VoiceStick local WebSocket interface (`ws://127.0.0.1:47892`).

- **Live Lobby**: https://78.github.io/voicestick-games/
- **Main Repository & Open Protocol**: https://github.com/78/voicestick

## How It Works

1. Start the **VoiceStick** desktop app (`0.5.0+`) and connect one or two 6-axis devices (e.g. StickS3).
2. Open the lobby in **Google Chrome** or **Microsoft Edge** (or serve the repository root over any local static HTTP server for local testing).
3. On first visit, approve the website in the desktop VoiceStick authorization dialog (only 6-axis IMU & button events are shared; microphone audio and firmware settings are never exposed).
4. In the lobby, your devices remain available for voice dictation (with an optional toggleable Living-Room Gyro Air-Mouse). Once you enter a game, the game requests 1 or 2 valid protocol roles (`racket`, or `leftHand` + `rightHand`) and releases them when you return to the lobby.

## Included Playable Experiences (22)

- **Footwork & DSP Flagships**:
  - `tennis/` — Sunshine Coastal Tennis Open with **Footwork PRO** (single-device 100 Hz Walk-vs-Wave decoupling, tilt steering, split-step boost, live oscilloscope & synthetic IMU testbench).
  - `walk-lab/` — Interactive 100 Hz Walk-vs-Wave DSP Classifier Lab & automated benchmark.
- **3D PBR Full-Auto Light Gun**:
  - `light-gun/` — Three.js PBR 3D Tactical Shooting Range with hold-to-fire full-auto machine gun / machine pistol (infinite ammo), mathematically collinear barrel-to-crosshair aim, and 3 modes (Tactical Range, 3D Bird Hunt, Neon Crisis). Heavy 3D models/HDRIs stream directly from Poly Haven & jsDelivr HTTPS CDNs to keep this repo lightweight.
- **Sports, Action, Tilt, Rhythm & Dual-Device Games (19)**:
  - `fruit-slash/`, `table-tennis/`, `golf/`, `swordplay/`, `fishing/`, `curling/`, `darts/`, `basketball/`, `frisbee/`, `tilt-maze/`, `kart-racing/`, `glider/`, `microgames/`, `taiko/`, `conductor/`, `beat-saber/`, `quick-draw/`, `kayaking/`, `archery/`.
- **Shared Motion Core (`shared/`)**:
  - `game-shell.js` — Unified WebSocket lifecycle (strict `racket`/`leftHand`/`rightHand` role mapping), Full 3-DoF SO(3) Arbitrary-Grip TRIAD Calibration, and universal Side-Button (`secondary`) Quick Menu.
  - `air-mouse.js` — 1:1 angular Gyro Air-Mouse with hardware `deviceMs` integration, 1-Euro adaptive filtering, and 60 ms click-stabilization lookback.
  - `walk-wave-classifier.js` — Single-device 100 Hz Walk-vs-Wave separation (Mahony gravity decoupling, GVAR, 2:1 harmonic lock, heel-strike jerk).

## Adding New Games (Local or External OSS)

Add an entry to [`games.json`](./games.json). Large games with heavy 3D/audio assets can be hosted on external HTTPS storage (such as Poly Haven CDN / jsDelivr / Aliyun OSS) and referenced by URL, keeping this repository lightweight.

## Open-Source Asset Licenses

- 2D Sprites & Tiles: Kenney CC0 Game Assets & Microsoft FluentUI Emoji 3D (MIT) — see [`assets/sprites/LICENSES.md`](./assets/sprites/LICENSES.md).
- 3D Light Gun Models, PBR Textures & HDRIs (CDN-loaded): Poly Haven (CC0) & Three.js Official Examples (MIT) — see [`assets/3d/light-gun/LICENSES.md`](./assets/3d/light-gun/LICENSES.md).
