// 3D 交响乐指挥家 (Maestro Conductor 3D PBR — Grand Golden Philharmonic Concert Hall)
// Open-source 3D assets streamed over HTTPS CDNs:
// - Concert Hall IBL & PBR Wood: Poly Haven CC0 music_hall_01_1k.hdr + wood_floor_deck & fine_grained_wood PBR maps
// - Orchestra Seating & Instruments: Poly Haven CC0 WoodenChair_01, Ukulele_01 + pmndrs/Kenney CC0 guitar & les-paul (local ../shared/draco/)
// - Preserves 100% of scores.js multi-voice dynamic-BPM engine, ConductingIMUDetector, and keyboard/mouse arc conducting.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { VoiceStickGameShell } from '../shared/game-shell.js';
import {
  SYMPHONY_PIECES,
  SymphonyEngine,
  expressionToDynamic,
  bpmToItalianTempo,
} from './scores.js';

const PH_CDN = 'https://dl.polyhaven.org/file/ph-assets';
const PH_BIN_RES = {
  dartboard: '8k', antique_katana_01: '8k', antique_estoc: '8k',
  Lantern_01: '4k', brass_diya_lantern: '8k', WoodenTable_01: '4k',
  WoodenChair_01: '4k', bar_chair_round_01: '4k', Barrel_01: '8k',
  Barrel_02: '8k', boulder_01: '8k', coast_rocks_01: '8k',
  coastal_cliff_01: '8k', namaqualand_cliff_01: '8k', service_pistol: '4k',
  wooden_military_crate: '4k', Ukulele_01: '4k', chinese_tea_table: '8k',
  chinese_armchair: '8k', CoffeeTable_01: '4k',
};
const PMNDRS_CDN = 'https://cdn.jsdelivr.net/gh/pmndrs/market-assets@main/files/models';

const MIN_BPM = 65;
const MAX_BPM = 165;

// ============================================================
// StickS3 6-Axis IMU Conducting Beat-Pivot Detector (Preserved 100%)
// ============================================================
class ConductingIMUDetector {
  constructor(onBeatPivot) {
    this.onBeatPivot = onBeatPivot;
    this.smoothVx = 0;
    this.smoothVy = 0;
    this.strokeActive = false;
    this.peakSpeed = 0;
    this.peakVx = 0;
    this.peakVy = 0;
    this.peakGyroMag = 0;
    this.peakTimeMs = 0;
    this.lastBeatMs = 0;
    this.rmsGyro = 180;
    this.cooldownMs = 265;
  }

  push(tracker, nowMs) {
    const [gx, gy, gz] = tracker.gyro;
    const rawVx = -gy + gz * 0.45;
    const rawVy = gx;
    this.smoothVx = this.smoothVx * 0.58 + rawVx * 0.42;
    this.smoothVy = this.smoothVy * 0.58 + rawVy * 0.42;

    const speed = Math.hypot(this.smoothVx, this.smoothVy);
    this.rmsGyro = this.rmsGyro * 0.94 + tracker.gyroMag * 0.06;

    if (nowMs - this.lastBeatMs < this.cooldownMs) return;

    if (!this.strokeActive) {
      if (speed > 85) {
        this.strokeActive = true;
        this.peakSpeed = speed;
        this.peakVx = this.smoothVx;
        this.peakVy = this.smoothVy;
        this.peakGyroMag = tracker.gyroMag;
        this.peakTimeMs = nowMs;
      }
      return;
    }

    if (speed > this.peakSpeed) {
      this.peakSpeed = speed;
      this.peakVx = this.smoothVx;
      this.peakVy = this.smoothVy;
      this.peakGyroMag = Math.max(this.peakGyroMag, tracker.gyroMag);
      this.peakTimeMs = nowMs;
      return;
    }

    const dot = (this.smoothVx * this.peakVx + this.smoothVy * this.peakVy) / (this.peakSpeed * Math.max(1, speed));
    const reversed = dot < 0.22;
    const sharpDecel = speed < this.peakSpeed * 0.48;
    const timedOut = nowMs - this.peakTimeMs > 120;

    if (reversed || sharpDecel || timedOut) {
      this.strokeActive = false;
      this.lastBeatMs = nowMs;
      const expr = Math.max(0.16, Math.min(1.0, (this.peakGyroMag - 85) / 365));
      this.onBeatPivot(nowMs, expr, 'imu');
    }
  }
}

// DOM Refs (all existing HUD IDs preserved!)
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('conductor-loading');

const playHud = document.getElementById('playHud');
const startOverlay = document.getElementById('startOverlay');
const resultOverlay = document.getElementById('resultOverlay');
const pieceListEl = document.getElementById('pieceList');

const hudPieceTitle = document.getElementById('hudPieceTitle');
const hudPhraseLabel = document.getElementById('hudPhraseLabel');
const hudTimeSig = document.getElementById('hudTimeSig');
const hudBpm = document.getElementById('hudBpm');
const hudTempoWord = document.getElementById('hudTempoWord');
const hudTargetBpm = document.getElementById('hudTargetBpm');
const hudRank = document.getElementById('hudRank');
const hudScore = document.getElementById('hudScore');
const hudSyncPct = document.getElementById('hudSyncPct');
const hudSyncFill = document.getElementById('hudSyncFill');
const hudTargetDyn = document.getElementById('hudTargetDyn');
const hudDynFill = document.getElementById('hudDynFill');
const hudDynTargetMark = document.getElementById('hudDynTargetMark');
const hudCurDyn = document.getElementById('hudCurDyn');
const hudMeasure = document.getElementById('hudMeasure');
const dynScaleEls = Array.from(document.querySelectorAll('.cond-dyn-scale span'));

const engine = new SymphonyEngine();

const state = {
  mode: 'menu', // 'menu' | 'playing' | 'result'
  selectedIdx: 0,
  piece: null,
  width: window.innerWidth,
  height: window.innerHeight,
  targetBpm: 116,
  targetExpr: 0.58,
  beatTimestamps: [],
  lastConductMs: 0,
  totalConductedBeats: 0,
  bpmSum: 0,
  bpmSamples: 0,
  syncSum: 0,
  syncSamples: 0,
  exprSum: 0,
  exprSamples: 0,
  streak: 0,
  maxStreak: 0,
  score: 0,
  batonX: 0,
  batonY: 0,
  hasMouseControl: false,
  shiftHeld: false,
  beatFlash: 0,
  beatBurstText: '',
  beatBurstAlpha: 0,
  mousePrevX: 0,
  mousePrevY: 0,
  mousePrevMs: 0,
  mouseVx: 0,
  mouseVy: 0,
  mousePeakSp: 0,
  mousePeakVx: 0,
  mousePeakVy: 0,
  mouseArcDist: 0,
  mouseActive: false,
  lastMousePivotMs: 0,
  totalTime: 0,
};

// ============================================================
// THREE.JS 0.187.0 PBR RENDERER & ASSET LOADERS
// ============================================================
const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(state.width, state.height, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x160a09);
scene.fog = new THREE.FogExp2(0x1a0c0a, 0.022);

const camera = new THREE.PerspectiveCamera(52, state.width / state.height, 0.12, 120);
camera.position.set(0, 3.08, 6.25);
camera.lookAt(0, 1.55, -2.6);
scene.add(camera);

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('../shared/draco/');
dracoLoader.preload();

const phManager = new THREE.LoadingManager();
phManager.setURLModifier((url) => {
  const texMatch = url.match(/\/Models\/gltf\/1k\/([^/]+)\/textures\/(.+)$/);
  if (texMatch) return `${PH_CDN}/Models/jpg/1k/${texMatch[1]}/${texMatch[2]}`;
  const binMatch = url.match(/\/Models\/gltf\/1k\/([^/]+)\/([^/]+\.bin)$/);
  if (binMatch && PH_BIN_RES[binMatch[1]]) {
    return `${PH_CDN}/Models/gltf/${PH_BIN_RES[binMatch[1]]}/${binMatch[1]}/${binMatch[2]}`;
  }
  return url;
});
const gltfLoader = new GLTFLoader(phManager);
gltfLoader.setCrossOrigin('anonymous');
gltfLoader.setDRACOLoader(dracoLoader);

const texLoader = new THREE.TextureLoader();
texLoader.setCrossOrigin('anonymous');

// Golden Philharmonic Lighting Rig
const hemiLight = new THREE.HemisphereLight(0xffe4b8, 0x241010, 0.78);
scene.add(hemiLight);

const hallKeyLight = new THREE.DirectionalLight(0xffe8c2, 1.15);
hallKeyLight.position.set(2, 14, 7);
hallKeyLight.castShadow = true;
hallKeyLight.shadow.mapSize.set(1024, 1024);
hallKeyLight.shadow.camera.near = 1;
hallKeyLight.shadow.camera.far = 36;
hallKeyLight.shadow.camera.left = -10;
hallKeyLight.shadow.camera.right = 10;
hallKeyLight.shadow.camera.top = 10;
hallKeyLight.shadow.camera.bottom = -12;
hallKeyLight.shadow.bias = -0.0005;
scene.add(hallKeyLight);

const standLampLight = new THREE.PointLight(0xffd27d, 4.2, 5.0, 1.8);
standLampLight.position.set(0, 1.88, 4.35);
scene.add(standLampLight);

const organGlowLight = new THREE.PointLight(0xf59e0b, 22, 26, 1.35);
organGlowLight.position.set(0, 5.4, -7.8);
scene.add(organGlowLight);

function fitModel(srcScene, targetSize, { groundBottom = true, rotY = 0, castShadow = false } = {}) {
  const wrap = new THREE.Group();
  const inner = srcScene.clone(true);
  inner.rotation.y = rotY;
  inner.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner);
  const size = new THREE.Vector3();
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  inner.scale.multiplyScalar(targetSize / maxDim);
  inner.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(inner);
  const c2 = new THREE.Vector3();
  box2.getCenter(c2);
  inner.position.x -= c2.x;
  inner.position.z -= c2.z;
  inner.position.y -= groundBottom ? box2.min.y : c2.y;
  inner.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = castShadow;
      o.receiveShadow = true;
    }
  });
  wrap.add(inner);
  return wrap;
}

// ============================================================
// PROCEDURAL CANVAS ILLUMINATED MUSICAL SCORE TEXTURE
// ============================================================
function makeSheetMusicTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const g = c.getContext('2d');

  // Warm parchment double-page spread
  const grad = g.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#f7ebd2');
  grad.addColorStop(0.48, '#fffaf0');
  grad.addColorStop(0.50, '#cdb892');
  grad.addColorStop(0.52, '#fffaf0');
  grad.addColorStop(1, '#f4e5c4');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 384);

  // Title header
  g.fillStyle = '#3b2010';
  g.font = 'italic 700 18px Georgia, serif';
  g.textAlign = 'center';
  g.fillText('SYMPHONIE IN D MAJOR', 128, 34);
  g.fillText('ALLEGRO CON BRIO', 384, 34);

  // Draw crisp 5-line musical staves & notes across both pages
  for (const pageX of [24, 276]) {
    for (let s = 0; s < 5; s++) {
      const sy = 64 + s * 62;
      g.strokeStyle = 'rgba(42, 24, 14, 0.72)';
      g.lineWidth = 1.2;
      for (let ln = 0; ln < 5; ln++) {
        g.beginPath();
        g.moveTo(pageX, sy + ln * 7);
        g.lineTo(pageX + 212, sy + ln * 7);
        g.stroke();
      }
      // Barlines
      for (const bx of [0, 72, 144, 212]) {
        g.beginPath();
        g.moveTo(pageX + bx, sy);
        g.lineTo(pageX + bx, sy + 28);
        g.stroke();
      }
      // Musical notes & stems
      g.fillStyle = '#24140a';
      for (let n = 0; n < 10; n++) {
        const nx = pageX + 16 + n * 19;
        const ny = sy + ((n * 7 + s * 3) % 5) * 6 + 2;
        g.beginPath();
        g.ellipse(nx, ny, 4.2, 3.0, -0.35, 0, Math.PI * 2);
        g.fill();
        g.fillRect(nx + 3.2, ny - 20, 1.4, 20);
      }
      // Dynamic marking
      g.fillStyle = '#9a3412';
      g.font = 'italic 800 13px Georgia, serif';
      g.textAlign = 'left';
      g.fillText(s === 0 ? 'p' : s === 2 ? 'mf' : s === 4 ? 'ff' : 'cresc.', pageX + 6, sy + 42);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// ============================================================
// 3D GRAND GOLDEN PHILHARMONIC CONCERT HALL & TIERED STAGE
// ============================================================
const stageWoodMat = new THREE.MeshStandardMaterial({
  color: 0x7c4b27,
  roughness: 0.42,
  metalness: 0.12,
});
const mahoganyMat = new THREE.MeshPhysicalMaterial({
  color: 0x451a10,
  roughness: 0.28,
  metalness: 0.14,
  clearcoat: 0.85,
  clearcoatRoughness: 0.14,
});
const goldBrassMat = new THREE.MeshStandardMaterial({
  color: 0xf5b942,
  emissive: 0x78350f,
  emissiveIntensity: 0.22,
  metalness: 0.92,
  roughness: 0.18,
});
const copperMat = new THREE.MeshStandardMaterial({
  color: 0xd97736,
  metalness: 0.88,
  roughness: 0.22,
});
const velvetMat = new THREE.MeshStandardMaterial({
  color: 0x6b1025,
  roughness: 0.88,
  metalness: 0.04,
});
const ebonyMat = new THREE.MeshStandardMaterial({
  color: 0x161218,
  roughness: 0.26,
  metalness: 0.22,
});
const silverMat = new THREE.MeshStandardMaterial({
  color: 0xe2e8f0,
  metalness: 0.94,
  roughness: 0.14,
});
const sheetMusicTex = makeSheetMusicTexture();
const scorePageMat = new THREE.MeshStandardMaterial({
  map: sheetMusicTex,
  emissive: 0xffd58a,
  emissiveMap: sheetMusicTex,
  emissiveIntensity: 0.34,
  roughness: 0.65,
});

// Main Hardwood Philharmonic Stage Deck (Semicircle)
const mainStage = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 11.8, 0.5, 48), stageWoodMat);
mainStage.position.set(0, -0.25, -1.5);
mainStage.receiveShadow = true;
scene.add(mainStage);

// Tier 2 Semicircular Riser (Woodwinds & Brass)
const tier2Geo = new THREE.CylinderGeometry(9.6, 9.75, 0.46, 40, 1, false, Math.PI * 0.62, Math.PI * 0.76);
const tier2 = new THREE.Mesh(tier2Geo, stageWoodMat);
tier2.position.set(0, 0.23, 2.2);
tier2.receiveShadow = true;
scene.add(tier2);

// Tier 3 Rear Timpani Riser
const tier3 = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.52, 2.8), stageWoodMat);
tier3.position.set(0, 0.70, -5.85);
tier3.receiveShadow = true;
scene.add(tier3);

// Brass rim trim along riser edges
const tier3Trim = new THREE.Mesh(new THREE.BoxGeometry(5.65, 0.06, 0.08), goldBrassMat);
tier3Trim.position.set(0, 0.96, -4.45);
scene.add(tier3Trim);

// Grand Gilded Concert Hall Pipe Organ Facade at Back of Hall
const organGroup = new THREE.Group();
organGroup.position.set(0, 0.95, -9.8);
const organCase = new THREE.Mesh(new THREE.BoxGeometry(11.6, 5.8, 0.95), mahoganyMat);
organCase.position.y = 2.9;
organGroup.add(organCase);

const organCrown = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.36, 1.2), goldBrassMat);
organCrown.position.y = 5.95;
organGroup.add(organCrown);

for (let i = 0; i < 25; i++) {
  const t = (i / 24) * 2 - 1; // -1..+1
  const archWave = 1 - Math.abs(Math.sin(t * Math.PI * 1.5)) * 0.38;
  const h = 2.6 + (1 - Math.abs(t) * 0.42) * 2.5 * archWave;
  const r = 0.095 + (1 - Math.abs(t)) * 0.045;
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.88, h, 14), goldBrassMat);
  pipe.position.set(t * 5.2, 1.15 + h * 0.5, 0.58);
  organGroup.add(pipe);
}
scene.add(organGroup);

// ============================================================
// ELEVATED MAESTRO PODIUM & ILLUMINATED SHEET-MUSIC STAND
// ============================================================
const podiumGroup = new THREE.Group();
podiumGroup.position.set(0, 0, 4.95);
const podiumBase = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.42, 2.2), mahoganyMat);
podiumBase.position.y = 0.21;
const podiumCarpet = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.05, 1.95), velvetMat);
podiumCarpet.position.y = 0.44;
podiumGroup.add(podiumBase, podiumCarpet);

// Ornate Maestro Brass & Mahogany Music Stand (framed neatly at bottom with illuminated score visible below Beat 1!)
const standGroup = new THREE.Group();
standGroup.position.set(0, 0.36, -0.55);
const standPost = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.048, 1.05, 14), goldBrassMat);
standPost.position.y = 0.52;
const standFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.08, 18), goldBrassMat);
standFoot.position.y = 0.04;

const deskPivot = new THREE.Group();
deskPivot.position.set(0, 1.12, 0);
deskPivot.rotation.x = -0.54; // tilted cleanly toward the Maestro camera!

const deskBack = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.78, 0.04), mahoganyMat);
const deskLedge = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.05, 0.14), goldBrassMat);
deskLedge.position.set(0, -0.37, 0.07);
const scoreMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.68), scorePageMat);
scoreMesh.position.set(0, 0.01, 0.026);
// Brass stand lamp shade at top of music desk
const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.46, 14), goldBrassMat);
lampShade.rotation.z = Math.PI / 2;
lampShade.position.set(0, 0.43, 0.11);
const lampBulb = new THREE.Mesh(
  new THREE.BoxGeometry(0.38, 0.03, 0.04),
  new THREE.MeshBasicMaterial({ color: 0xfff5cc })
);
lampBulb.position.set(0, 0.40, 0.11);
deskPivot.add(deskBack, deskLedge, scoreMesh, lampShade, lampBulb);
standGroup.add(standPost, standFoot, deskPivot);
podiumGroup.add(standGroup);
scene.add(podiumGroup);

// ============================================================
// 4 INTERACTIVE 3D ORCHESTRA SECTIONS (SEMICIRCLE WITH SPOTLIGHTS!)
// ============================================================
function createMusicStandMini() {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.88, 8), goldBrassMat);
  pole.position.y = 0.44;
  const desk = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.30, 0.025), mahoganyMat);
  desk.position.set(0, 0.90, 0);
  desk.rotation.x = -0.42;
  const rim = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.03, 0.04), goldBrassMat);
  rim.position.set(0, 0.77, 0.05);
  const page = new THREE.Mesh(new THREE.PlaneGeometry(0.40, 0.24), scorePageMat);
  page.position.set(0, 0.905, 0.016);
  page.rotation.x = -0.42;
  g.add(pole, desk, rim, page);
  return g;
}

function create3DBrassHorn() {
  const g = new THREE.Group();
  const coil = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.028, 10, 24), goldBrassMat);
  const bellPts = [
    new THREE.Vector2(0.03, 0),
    new THREE.Vector2(0.045, 0.16),
    new THREE.Vector2(0.09, 0.28),
    new THREE.Vector2(0.19, 0.38),
  ];
  const bell = new THREE.Mesh(new THREE.LatheGeometry(bellPts, 18), goldBrassMat);
  bell.position.set(0.14, -0.05, 0);
  bell.rotation.z = -1.2;
  g.add(coil, bell);
  return g;
}

function create3DWoodwindStand() {
  const g = new THREE.Group();
  // Gleaming horizontal silver concert flute + upright ebony-gold oboe clearly visible above stands!
  const flute = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.022, 0.82, 14), silverMat);
  flute.rotation.z = Math.PI * 0.43;
  flute.position.set(0.06, 0.56, 0);
  for (let k = -2; k <= 2; k++) {
    const key = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.016, 10), goldBrassMat);
    key.position.set(0.06 + k * 0.11, 0.56 + k * 0.025, 0.015);
    g.add(key);
  }
  const oboe = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.034, 0.66, 12), ebonyMat);
  oboe.position.set(-0.12, 0.34, 0.04);
  oboe.rotation.z = 0.22;
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.056, 0.12, 12), goldBrassMat);
  bell.position.set(-0.18, 0.06, 0.04);
  g.add(flute, oboe, bell);
  return g;
}

function create3DKettledrum(scale = 1) {
  const g = new THREE.Group();
  const pts = [
    new THREE.Vector2(0.05, 0.0),
    new THREE.Vector2(0.32, 0.14),
    new THREE.Vector2(0.48, 0.42),
    new THREE.Vector2(0.52, 0.68),
  ];
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), copperMat);
  const head = new THREE.Mesh(
    new THREE.CylinderGeometry(0.51, 0.51, 0.035, 28),
    new THREE.MeshStandardMaterial({ color: 0xf7ecd5, roughness: 0.5 })
  );
  head.position.y = 0.69;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.028, 10, 28), goldBrassMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.70;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.72, 8), ebonyMat);
    strut.position.set(Math.cos(a) * 0.52, 0.35, Math.sin(a) * 0.52);
    g.add(strut);
  }
  g.add(bowl, head, rim);
  g.scale.setScalar(scale);
  return g;
}

const sectionConfigs = {
  strings: {
    label: '🎻 弦乐组 STRINGS',
    center: new THREE.Vector3(-3.65, 0.0, 0.55),
    color: 0xfbbf24,
    css: '#fbbf24',
    seats: [
      { pos: [-2.35, 0, 1.35], rotY: 0.55 },
      { pos: [-3.55, 0, 0.75], rotY: 0.72 },
      { pos: [-4.75, 0, 0.05], rotY: 0.88 },
      { pos: [-3.25, 0, -0.75], rotY: 0.52 },
      { pos: [-4.55, 0, -1.45], rotY: 0.72 },
    ],
  },
  woodwinds: {
    label: '🪈 木管组 WOODWINDS',
    center: new THREE.Vector3(0.0, 0.46, -2.55),
    color: 0x34f5a8,
    css: '#34f5a8',
    seats: [
      { pos: [-1.65, 0.46, -2.35], rotY: 0.22 },
      { pos: [-0.55, 0.46, -2.65], rotY: 0.08 },
      { pos: [0.55, 0.46, -2.65], rotY: -0.08 },
      { pos: [1.65, 0.46, -2.35], rotY: -0.22 },
    ],
  },
  brass: {
    label: '🎺 铜管组 BRASS',
    center: new THREE.Vector3(3.65, 0.46, 0.15),
    color: 0xfb923c,
    css: '#fb923c',
    seats: [
      { pos: [2.45, 0, 1.25], rotY: -0.55 },
      { pos: [3.65, 0, 0.55], rotY: -0.75 },
      { pos: [4.85, 0, -0.15], rotY: -0.92 },
      { pos: [3.45, 0.46, -1.15], rotY: -0.55 },
      { pos: [4.65, 0.46, -1.75], rotY: -0.75 },
    ],
  },
  timpani: {
    label: '🥁 定音鼓 TIMPANI',
    center: new THREE.Vector3(0.0, 0.96, -5.65),
    color: 0xf87171,
    css: '#f87171',
    seats: [],
  },
};

const orchestraSections = {};
const animatedInstruments = { strings: [], woodwinds: [], brass: [], timpani: [] };

for (const [key, cfg] of Object.entries(sectionConfigs)) {
  const grp = new THREE.Group();
  scene.add(grp);

  // Dedicated dynamic stage spotlight + volumetric golden light cone!
  const spot = new THREE.SpotLight(cfg.color, 12, 18, Math.PI * 0.24, 0.65, 1.2);
  spot.position.set(cfg.center.x * 0.85, 7.6, cfg.center.z + 1.2);
  spot.target.position.copy(cfg.center);
  scene.add(spot, spot.target);

  const coneMat = new THREE.MeshBasicMaterial({
    color: cfg.color,
    transparent: true,
    opacity: 0.04,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(2.35, 7.2, 24, 1, true), coneMat);
  cone.position.set(cfg.center.x, cfg.center.y + 3.6, cfg.center.z);
  scene.add(cone);

  // Floor glowing halo ring around section
  const haloMat = new THREE.MeshBasicMaterial({
    color: cfg.color,
    transparent: true,
    opacity: 0.18,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(new THREE.RingGeometry(1.45, 2.05, 36), haloMat);
  halo.rotation.x = -Math.PI / 2;
  halo.position.set(cfg.center.x, cfg.center.y + 0.03, cfg.center.z);
  scene.add(halo);

  // Build music stands & section-specific sculpted instruments
  const chairSlot = new THREE.Group();
  const instrumentSlot = new THREE.Group();
  grp.add(chairSlot, instrumentSlot);

  for (const seat of cfg.seats) {
    const stand = createMusicStandMini();
    const forward = new THREE.Vector3(Math.sin(seat.rotY), 0, Math.cos(seat.rotY));
    stand.position.set(seat.pos[0] + forward.x * 0.62, seat.pos[1], seat.pos[2] + forward.z * 0.62);
    stand.rotation.y = seat.rotY + Math.PI;
    grp.add(stand);

    if (key === 'woodwinds') {
      const ww = create3DWoodwindStand();
      ww.position.set(seat.pos[0] + forward.x * 0.16, seat.pos[1] + 0.62, seat.pos[2] + forward.z * 0.16);
      ww.rotation.y = seat.rotY;
      ww.rotation.x = 0.25;
      grp.add(ww);
      animatedInstruments.woodwinds.push({ obj: ww, baseY: ww.position.y, baseRotX: 0.25, phase: seat.pos[0] });
    } else if (key === 'brass') {
      const horn = create3DBrassHorn();
      horn.position.set(seat.pos[0] + forward.x * 0.18, seat.pos[1] + 0.85, seat.pos[2] + forward.z * 0.18);
      horn.rotation.y = seat.rotY;
      grp.add(horn);
      animatedInstruments.brass.push({ obj: horn, baseY: horn.position.y, baseRotZ: 0, phase: seat.pos[0] });
    }
  }

  if (key === 'timpani') {
    const offsets = [[-1.35, 0.96, -5.55, 1.05], [0, 0.96, -5.95, 1.18], [1.35, 0.96, -5.55, 0.96]];
    offsets.forEach(([tx, ty, tz, sc], idx) => {
      const drum = create3DKettledrum(sc);
      drum.position.set(tx, ty, tz);
      grp.add(drum);
      animatedInstruments.timpani.push({ obj: drum, baseY: ty, baseScale: sc, phase: idx * 1.3 });
    });
  }

  orchestraSections[key] = { cfg, grp, chairSlot, instrumentSlot, spot, coneMat, halo, haloMat };
}

// ============================================================
// OPEN-SOURCE 3D MODEL BANK (POLY HAVEN + PMNDRS DRACO STAGED)
// ============================================================
const modelBank = {
  chair: null,
  ukulele: null,
  guitar: null,
  lesPaul: null,
};

function populateOrchestraModels() {
  // 1) Mount real Poly Haven WoodenChair_01 across Strings, Woodwinds & Brass!
  if (modelBank.chair) {
    for (const key of ['strings', 'woodwinds', 'brass']) {
      const sec = orchestraSections[key];
      while (sec.chairSlot.children.length > 0) sec.chairSlot.remove(sec.chairSlot.children[0]);
      for (const seat of sec.cfg.seats) {
        const ch = fitModel(modelBank.chair, 1.02, { groundBottom: true, rotY: seat.rotY, castShadow: false });
        ch.position.set(seat.pos[0], seat.pos[1], seat.pos[2]);
        sec.chairSlot.add(ch);
      }
    }
  }

  // 2) Mount real 3D String Instruments (Poly Haven Ukulele_01 + pmndrs guitar & les-paul) in Strings arc!
  const stringSec = orchestraSections.strings;
  while (stringSec.instrumentSlot.children.length > 0) {
    stringSec.instrumentSlot.remove(stringSec.instrumentSlot.children[0]);
  }
  animatedInstruments.strings = [];

  const srcs = [modelBank.ukulele, modelBank.guitar, modelBank.lesPaul].filter(Boolean);
  if (srcs.length > 0) {
    stringSec.cfg.seats.forEach((seat, idx) => {
      const src = srcs[idx % srcs.length];
      const isGuitar = src === modelBank.guitar || src === modelBank.lesPaul;
      const inst = fitModel(src, isGuitar ? 1.15 : 0.92, { groundBottom: false, rotY: seat.rotY + 0.35, castShadow: false });
      const forward = new THREE.Vector3(Math.sin(seat.rotY), 0, Math.cos(seat.rotY));
      inst.position.set(seat.pos[0] + forward.x * 0.16, seat.pos[1] + 0.92, seat.pos[2] + forward.z * 0.16);
      inst.rotation.z = -0.22;
      stringSec.instrumentSlot.add(inst);
      animatedInstruments.strings.push({ obj: inst, baseY: inst.position.y, baseRotZ: -0.22, phase: idx * 0.9 });
    });
  }
}

async function loadOpenSourceAssets() {
  const loadGltf = (url) => gltfLoader.loadAsync(url).then((g) => g.scene).catch((e) => {
    console.warn('3D model load fail:', url, e);
    return null;
  });
  const loadTex = (url, repX, repY, srgb) => texLoader.loadAsync(url).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }).catch(() => null);

  // Stage 1: Fast Hero String Instruments (local Draco!) + Philharmonic HDRI -> hides loading pill cleanly!
  await Promise.all([
    loadGltf(`${PMNDRS_CDN}/guitar/model.gltf`).then((s) => { modelBank.guitar = s; populateOrchestraModels(); }),
    loadGltf(`${PMNDRS_CDN}/les-paul/model.gltf`).then((s) => { modelBank.lesPaul = s; populateOrchestraModels(); }),
    new HDRLoader()
      .setCrossOrigin('anonymous')
      .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/music_hall_01_1k.hdr`)
      .then((hdrTex) => {
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        scene.environment = pmrem.fromEquirectangular(hdrTex).texture;
        scene.environmentIntensity = 1.05;
        scene.background = hdrTex;
        scene.backgroundBlurriness = 0.05;
        scene.backgroundIntensity = 0.52;
      })
      .catch(() => {}),
  ]);

  if (loadingPill) loadingPill.hidden = true;

  // Stage 2A (priority orchestra seating + hardwood floor!): Poly Haven WoodenChair_01 + wood_floor_deck PBR!
  await Promise.all([
    loadGltf(`${PH_CDN}/Models/gltf/1k/WoodenChair_01/WoodenChair_01_1k.gltf`).then((s) => { modelBank.chair = s; populateOrchestraModels(); }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_floor_deck/wood_floor_deck_diff_1k.jpg`, 5, 5, true).then((t) => {
      if (t) { stageWoodMat.map = t; stageWoodMat.color.setHex(0xd4b089); stageWoodMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_floor_deck/wood_floor_deck_nor_gl_1k.jpg`, 5, 5, false).then((t) => {
      if (t) { stageWoodMat.normalMap = t; stageWoodMat.needsUpdate = true; }
    }),
  ]);

  // Stage 2B (extra string detail + mahogany podium grain): Poly Haven Ukulele_01 + wood_table_001 PBR!
  Promise.all([
    loadGltf(`${PH_CDN}/Models/gltf/1k/Ukulele_01/Ukulele_01_1k.gltf`).then((s) => { modelBank.ukulele = s; populateOrchestraModels(); }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_table_001/wood_table_001_diff_1k.jpg`, 2, 2, true).then((t) => {
      if (t) { mahoganyMat.map = t; mahoganyMat.color.setHex(0x9a5d3e); mahoganyMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_table_001/wood_table_001_nor_gl_1k.jpg`, 2, 2, false).then((t) => {
      if (t) { mahoganyMat.normalMap = t; mahoganyMat.needsUpdate = true; }
    }),
  ]);
}
loadOpenSourceAssets();

// ============================================================
// REAL-TIME 3D GLOWING CONDUCTOR BATON, TRAIL RIBBON & MUSICAL ARCS
// ============================================================
const batonRoot = new THREE.Group();
const batonShaft = new THREE.Mesh(
  new THREE.CylinderGeometry(0.008, 0.016, 1.38, 12),
  new THREE.MeshPhysicalMaterial({ color: 0xfffbeb, emissive: 0xfde68a, emissiveIntensity: 0.4, roughness: 0.18, clearcoat: 1.0 })
);
batonShaft.position.y = 0.69;
const batonGrip = new THREE.Mesh(
  new THREE.CylinderGeometry(0.026, 0.022, 0.22, 12),
  new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.68 })
);
batonGrip.position.y = 0.04;
const batonTipOrb = new THREE.Mesh(
  new THREE.SphereGeometry(0.032, 14, 12),
  new THREE.MeshBasicMaterial({ color: 0xfffbeb })
);
batonTipOrb.position.y = 1.39;
const batonTipHalo = new THREE.Mesh(
  new THREE.SphereGeometry(0.072, 14, 12),
  new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
);
batonTipHalo.position.y = 1.39;
const batonTipLight = new THREE.PointLight(0xfde047, 5.5, 6.5, 1.7);
batonTipLight.position.y = 1.39;
const batonTipAnchor = new THREE.Object3D();
batonTipAnchor.position.y = 1.39;

batonRoot.add(batonShaft, batonGrip, batonTipOrb, batonTipHalo, batonTipLight, batonTipAnchor);
scene.add(batonRoot);

// Real-time 3D Golden Glowing Baton Trail Ribbon
const BATON_TRAIL_PTS = 30;
const batonTrailHistory = [];
const bTrailPos = new Float32Array(BATON_TRAIL_PTS * 2 * 3);
const bTrailCol = new Float32Array(BATON_TRAIL_PTS * 2 * 3);
const bTrailIdx = [];
for (let i = 0; i < BATON_TRAIL_PTS - 1; i++) {
  const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
  bTrailIdx.push(a, b, c, b, d, c);
}
const batonTrailGeo = new THREE.BufferGeometry();
batonTrailGeo.setAttribute('position', new THREE.BufferAttribute(bTrailPos, 3));
batonTrailGeo.setAttribute('color', new THREE.BufferAttribute(bTrailCol, 3));
batonTrailGeo.setIndex(bTrailIdx);
const batonTrailMat = new THREE.MeshBasicMaterial({
  vertexColors: true,
  transparent: true,
  opacity: 0.88,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const batonTrailMesh = new THREE.Mesh(batonTrailGeo, batonTrailMat);
batonTrailMesh.frustumCulled = false;
scene.add(batonTrailMesh);

function updateBatonTrail3D(tipWorldPos, expr) {
  batonTrailHistory.push({ pos: tipWorldPos.clone(), expr });
  if (batonTrailHistory.length > BATON_TRAIL_PTS) batonTrailHistory.shift();
  const n = batonTrailHistory.length;
  if (n < 2) return;

  const gold = new THREE.Color(0xfbbf24);
  const cream = new THREE.Color(0xfffbeb);
  const tmpCol = new THREE.Color();
  const dir = new THREE.Vector3();
  const perp = new THREE.Vector3();

  for (let i = 0; i < BATON_TRAIL_PTS; i++) {
    const idx = Math.min(i, n - 1);
    const prevIdx = Math.max(0, idx - 1);
    const cur = batonTrailHistory[idx];
    const prev = batonTrailHistory[prevIdx];
    dir.subVectors(cur.pos, prev.pos);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    dir.normalize();
    // Ribbon width orthogonal to travel direction facing camera (+Z)
    perp.set(-dir.y, dir.x, 0).normalize();

    const frac = i / (BATON_TRAIL_PTS - 1);
    const halfW = (0.032 + cur.expr * 0.088) * Math.sin(frac * Math.PI * 0.85 + 0.15);
    const fade = Math.pow(frac, 1.3) * (0.65 + cur.expr * 0.7);

    const pIdx = i * 6;
    bTrailPos[pIdx] = cur.pos.x - perp.x * halfW;
    bTrailPos[pIdx + 1] = cur.pos.y - perp.y * halfW;
    bTrailPos[pIdx + 2] = cur.pos.z;
    bTrailPos[pIdx + 3] = cur.pos.x + perp.x * halfW;
    bTrailPos[pIdx + 4] = cur.pos.y + perp.y * halfW;
    bTrailPos[pIdx + 5] = cur.pos.z;

    tmpCol.copy(gold).lerp(cream, frac * 0.7).multiplyScalar(fade);
    bTrailCol[pIdx] = tmpCol.r;
    bTrailCol[pIdx + 1] = tmpCol.g;
    bTrailCol[pIdx + 2] = tmpCol.b;
    bTrailCol[pIdx + 3] = tmpCol.r;
    bTrailCol[pIdx + 4] = tmpCol.g;
    bTrailCol[pIdx + 5] = tmpCol.b;
  }
  batonTrailGeo.attributes.position.needsUpdate = true;
  batonTrailGeo.attributes.color.needsUpdate = true;
}

// Rising 3D Musical Particle Arcs (from orchestra sections & baton beat bursts!)
const fxGroup = new THREE.Group();
scene.add(fxGroup);
const musicalParticles3D = [];
const noteParticleGeo = new THREE.OctahedronGeometry(0.028, 0);

function spawnMusicalParticle3D(pos, vel, colorHex, scale = 1, life = 1.15, swirl = 0) {
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const m = new THREE.Mesh(noteParticleGeo, mat);
  m.position.copy(pos);
  m.scale.setScalar(scale);
  fxGroup.add(m);
  musicalParticles3D.push({
    mesh: m,
    mat,
    vx: vel.x,
    vy: vel.y,
    vz: vel.z,
    swirl,
    angle: Math.random() * Math.PI * 2,
    life,
    maxLife: life,
  });
  while (musicalParticles3D.length > 140) {
    const old = musicalParticles3D.shift();
    fxGroup.remove(old.mesh);
    old.mat.dispose();
  }
}

// ============================================================
// PIECE LIST, RESIZE & PATTERN GEOMETRY (Preserved 100%)
// ============================================================
function renderPieceList() {
  pieceListEl.innerHTML = '';
  SYMPHONY_PIECES.forEach((p, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'piece-card' + (idx === state.selectedIdx ? ' active' : '');
    const sigStr = p.timeSig === 3 ? '3/4 三角轨' : '4/4 十字轨';
    btn.innerHTML = `
      <div>
        <div class="piece-title">🎼 ${p.title}</div>
        <div class="piece-sub">${p.subtitle}</div>
      </div>
      <div class="piece-meta">
        <div class="piece-sig">${sigStr}</div>
        <div class="piece-bpm">参考 ${p.targetBpm} BPM · ${p.totalBeats} 拍</div>
      </div>
    `;
    btn.addEventListener('click', () => {
      state.selectedIdx = idx;
      shell.sfx.chime(idx * 3 + 1);
      renderPieceList();
    });
    pieceListEl.appendChild(btn);
  });
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  state.width = window.innerWidth;
  state.height = window.innerHeight;
  renderer.setPixelRatio(dpr);
  renderer.setSize(state.width, state.height, false);
  camera.aspect = state.width / state.height;
  camera.updateProjectionMatrix();

  hudCanvas.width = Math.round(state.width * dpr);
  hudCanvas.height = Math.round(state.height * dpr);
  hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

const tmpProj = new THREE.Vector3();
function projectWorldToHud(worldVec) {
  tmpProj.copy(worldVec).project(camera);
  return {
    x: (tmpProj.x * 0.5 + 0.5) * state.width,
    y: (-tmpProj.y * 0.5 + 0.5) * state.height,
  };
}

// ============================================================
// VoiceStick GameShell & IMU Integration (Preserved 100%)
// ============================================================
const imuDetector = new ConductingIMUDetector((nowMs, expr) => {
  if (shell.calibOpen || state.mode !== 'playing') return;
  registerConductBeat(nowMs, expr, 'imu');
});

const shell = new VoiceStickGameShell({
  title: '3D 交响乐指挥家',
  subtitle: 'MAESTRO CONDUCTOR 3D PBR',
  roles: ['racket'],
  accent: '#f59e0b',
  controlsHint: 'StickS3：按 3/4 或 4/4 光轨挥拍定速，幅度控强弱 ｜ 鼠标画弧 / 空格 Space 打拍 · Shift 强音 ff',
  onSample: (_sample, _role, tracker) => {
    if (shell.calibOpen) return;
    state.hasMouseControl = false;
    const tx = Math.max(-1, Math.min(1, -tracker.yaw * 1.15 + tracker.roll * 0.85));
    const ty = Math.max(-1, Math.min(1, tracker.pitch * 1.35));
    state.batonX = state.batonX * 0.65 + tx * 0.35;
    state.batonY = state.batonY * 0.65 + ty * 0.35;

    if (state.mode === 'playing') {
      imuDetector.push(tracker, performance.now());
      const liveExpr = Math.max(0.16, Math.min(1.0, (imuDetector.rmsGyro - 55) / 310));
      state.targetExpr = state.targetExpr * 0.92 + liveExpr * 0.08;
    }
  },
  onButton: ({ button, action }) => {
    if (action !== 'down' || shell.calibOpen) return;
    if (state.mode === 'playing' && button === 'primary') {
      registerConductBeat(performance.now(), state.targetExpr, 'button');
    } else if (button === 'secondary') {
      shell.recenter();
      if (state.mode === 'playing') {
        state.targetExpr = Math.min(1.0, state.targetExpr + 0.3);
      }
    }
  },
});

function syncMute() {
  engine.setMuted(shell.sfx.muted);
}

// ============================================================
// CONDUCTING BEAT & EXPRESSION EVALUATION (Preserved 100%)
// ============================================================
function getCurrentPhrase(beatPos) {
  if (!state.piece) return null;
  for (const ph of state.piece.phrases) {
    if (beatPos >= ph.startBeat && beatPos < ph.endBeat) return ph;
  }
  return state.piece.phrases[state.piece.phrases.length - 1];
}

function getPatternLayout() {
  const w = state.width;
  const h = state.height;
  const cx = w * 0.5;
  const cy = h * 0.57;
  const rx = Math.min(190, w * 0.195);
  const ry = Math.min(92, h * 0.12);
  return { cx, cy, rx, ry };
}

function getPatternNodes(timeSig) {
  if (timeSig === 3) {
    return [
      { beatNum: 1, x: 0.0, y: 0.88, label: '1 落拍' },
      { beatNum: 2, x: 0.88, y: 0.18, label: '2 外展' },
      { beatNum: 3, x: 0.0, y: -0.88, label: '3 上扬' },
    ];
  }
  return [
    { beatNum: 1, x: 0.0, y: 0.88, label: '1 落拍' },
    { beatNum: 2, x: -0.85, y: 0.12, label: '2 向左' },
    { beatNum: 3, x: 0.90, y: 0.05, label: '3 向右' },
    { beatNum: 4, x: 0.0, y: -0.88, label: '4 上扬' },
  ];
}

function samplePatternCurve(timeSig, beatFloat) {
  const nodes = getPatternNodes(timeSig);
  const n = nodes.length;
  const wrapped = ((beatFloat % n) + n) % n;
  const idx = Math.floor(wrapped);
  const frac = wrapped - idx;
  const p0 = nodes[(idx + n - 1) % n];
  const p1 = nodes[idx];
  const mx = (p0.x + p1.x) * 0.5;
  const my = (p0.y + p1.y) * 0.5 - 0.28;
  const u = 1 - frac;
  return {
    x: u * u * p0.x + 2 * u * frac * mx + frac * frac * p1.x,
    y: u * u * p0.y + 2 * u * frac * my + frac * frac * p1.y,
    activeIdx: idx,
  };
}

function registerConductBeat(nowMs, exprOverride = null, _source = 'key') {
  if (state.mode !== 'playing' || !state.piece) return;

  state.lastConductMs = nowMs;
  state.totalConductedBeats++;
  state.beatTimestamps.push(nowMs);
  if (state.beatTimestamps.length > 5) state.beatTimestamps.shift();

  if (state.beatTimestamps.length >= 2) {
    const intervals = [];
    for (let i = 1; i < state.beatTimestamps.length; i++) {
      const dt = (state.beatTimestamps[i] - state.beatTimestamps[i - 1]) / 1000;
      if (dt >= 0.26 && dt <= 1.45) intervals.push(dt);
    }
    if (intervals.length > 0) {
      let wSum = 0;
      let valSum = 0;
      intervals.forEach((iv, i) => {
        const w = i + 1;
        wSum += w;
        valSum += iv * w;
      });
      const avgDt = valSum / wSum;
      state.targetBpm = Math.max(MIN_BPM, Math.min(MAX_BPM, 60 / avgDt));
    }
  }

  if (exprOverride !== null) {
    state.targetExpr = Math.max(0.15, Math.min(1.0, state.targetExpr * 0.45 + exprOverride * 0.55));
  }

  const beatFrac = ((engine.beatPos % 1) + 1) % 1;
  const phaseDist = Math.min(beatFrac, 1 - beatFrac);
  const syncScore = Math.max(0, 1 - phaseDist * 2.1);

  const phrase = getCurrentPhrase(Math.max(0, engine.beatPos));
  const exprDiff = phrase ? Math.abs(engine.expression - phrase.targetLevel) : 0;
  const exprMatch = Math.max(0, 1 - exprDiff * 1.45);

  state.syncSum += syncScore;
  state.syncSamples++;
  state.exprSum += exprMatch;
  state.exprSamples++;
  state.bpmSum += engine.currentBpm;
  state.bpmSamples++;

  if (syncScore >= 0.48) {
    state.streak++;
    if (state.streak > state.maxStreak) state.maxStreak = state.streak;
    const pts = Math.round(550 * syncScore + 450 * exprMatch + Math.min(300, state.streak * 10));
    state.score += pts;
    state.beatBurstText = syncScore > 0.78 ? '✨ BRILLIANT! ✨' : '♪ IN SYNC';
  } else {
    state.streak = Math.max(0, Math.floor(state.streak * 0.5));
    state.score += Math.round(200 * exprMatch);
    state.beatBurstText = 'RUBATO ~';
  }
  state.beatFlash = 1.0;
  state.beatBurstAlpha = 1.0;

  // Burst 3D golden stardust particles at baton tip!
  const tipWorld = new THREE.Vector3();
  batonTipAnchor.getWorldPosition(tipWorld);
  const count = Math.round(12 + engine.expression * 18);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 0.9 + Math.random() * (1.8 + engine.expression * 1.8);
    spawnMusicalParticle3D(
      tipWorld,
      new THREE.Vector3(Math.cos(a) * sp, Math.sin(a) * sp + 0.75, (Math.random() - 0.5) * 1.2),
      engine.expression > 0.76 ? 0xfef08a : 0xf59e0b,
      0.7 + Math.random() * 0.7,
      0.7 + Math.random() * 0.45,
      2.2
    );
  }
}

function getLiveRank() {
  const avgSync = state.syncSamples ? state.syncSum / state.syncSamples : 0.82;
  const avgExpr = state.exprSamples ? state.exprSum / state.exprSamples : 0.78;
  const combined = avgSync * 0.58 + avgExpr * 0.42;
  if (combined >= 0.84) return 'S';
  if (combined >= 0.70) return 'A';
  if (combined >= 0.54) return 'B';
  return 'C';
}

function startPiece(idx = state.selectedIdx) {
  state.selectedIdx = idx;
  const piece = SYMPHONY_PIECES[idx];
  state.piece = piece;
  state.targetBpm = piece.targetBpm;
  state.targetExpr = piece.phrases[0]?.targetLevel ?? 0.55;
  state.beatTimestamps = [];
  state.lastConductMs = performance.now();
  state.totalConductedBeats = 0;
  state.bpmSum = 0;
  state.bpmSamples = 0;
  state.syncSum = 0;
  state.syncSamples = 0;
  state.exprSum = 0;
  state.exprSamples = 0;
  state.streak = 0;
  state.maxStreak = 0;
  state.score = 0;
  batonTrailHistory.length = 0;
  state.mode = 'playing';

  hudPieceTitle.textContent = piece.title;
  hudTimeSig.textContent = piece.timeSig === 3 ? '3/4' : '4/4';
  hudTargetBpm.textContent = `参考 ${piece.targetBpm} BPM`;

  startOverlay.hidden = true;
  resultOverlay.hidden = true;
  playHud.hidden = false;

  syncMute();
  engine.start(piece);
}

function finishPiece() {
  engine.stop();
  state.mode = 'result';
  playHud.hidden = true;
  resultOverlay.hidden = false;

  const avgSync = Math.round((state.syncSamples ? state.syncSum / state.syncSamples : 0.7) * 100);
  const avgExpr = Math.round((state.exprSamples ? state.exprSum / state.exprSamples : 0.7) * 100);
  const avgBpm = Math.round(state.bpmSamples ? state.bpmSum / state.bpmSamples : state.piece.targetBpm);
  const rank = getLiveRank();

  document.getElementById('resPieceName').textContent = state.piece.title;
  document.getElementById('resRank').textContent = rank;
  document.getElementById('resScore').textContent = state.score.toLocaleString();
  document.getElementById('resSub').textContent = `平均指挥速度 ${avgBpm} BPM · 共引导 ${state.totalConductedBeats} 拍`;
  document.getElementById('resSync').textContent = `${avgSync}%`;
  document.getElementById('resExpr').textContent = `${avgExpr}%`;
  document.getElementById('resStreak').textContent = String(state.maxStreak);

  const verdict = document.getElementById('resVerdict');
  if (rank === 'S') verdict.textContent = '🌟 金色大厅起立鼓掌 · LEGENDARY MAESTRO!';
  else if (rank === 'A') verdict.textContent = '🎻 精彩绝伦的交响演绎 · BRAVO!';
  else if (rank === 'B') verdict.textContent = '🎼 乐团默契配合 · WELL CONDUCTED';
  else verdict.textContent = '🎵 继续练习指挥节拍 · ENCORE!';

  shell.sfx.fanfare();
}

function backToMenu() {
  engine.stop();
  state.mode = 'menu';
  playHud.hidden = true;
  resultOverlay.hidden = true;
  startOverlay.hidden = false;
}

// ============================================================
// KEYBOARD & MOUSE ARC CONDUCTING FALLBACK (Preserved 100%)
// ============================================================
window.addEventListener('keydown', (e) => {
  if (shell.calibOpen) return;
  if (e.key === 'Shift') state.shiftHeld = true;

  if (state.mode === 'playing') {
    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      if (!state.hasMouseControl && state.piece) {
        const nodes = getPatternNodes(state.piece.timeSig);
        const node = nodes[state.totalConductedBeats % nodes.length];
        state.batonX = node.x;
        state.batonY = node.y;
      }
      const keyExpr = state.shiftHeld ? 0.94 : Math.max(0.32, state.targetExpr);
      registerConductBeat(performance.now(), keyExpr, 'space');
    } else if (e.code === 'ArrowUp') {
      state.targetExpr = Math.min(1.0, state.targetExpr + 0.08);
    } else if (e.code === 'ArrowDown') {
      state.targetExpr = Math.max(0.16, state.targetExpr - 0.08);
    } else if (e.code === 'Escape') {
      backToMenu();
    }
  } else if (state.mode === 'menu' && e.code === 'Enter') {
    startPiece(state.selectedIdx);
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'Shift') state.shiftHeld = false;
});

glCanvas.addEventListener('pointermove', (e) => {
  if (state.mode !== 'playing' || shell.calibOpen) return;
  const now = performance.now();
  const lay = getPatternLayout();
  state.hasMouseControl = true;
  state.batonX = Math.max(-1.25, Math.min(1.25, (e.clientX - lay.cx) / lay.rx));
  state.batonY = Math.max(-1.25, Math.min(1.25, (e.clientY - lay.cy) / lay.ry));

  if (state.mousePrevMs > 0) {
    const dt = Math.max(0.004, (now - state.mousePrevMs) / 1000);
    const dx = e.clientX - state.mousePrevX;
    const dy = e.clientY - state.mousePrevY;
    const vx = dx / dt;
    const vy = dy / dt;
    state.mouseVx = state.mouseVx * 0.55 + vx * 0.45;
    state.mouseVy = state.mouseVy * 0.55 + vy * 0.45;
    const sp = Math.hypot(state.mouseVx, state.mouseVy);

    if (now - state.lastMousePivotMs > 270) {
      if (!state.mouseActive && sp > 380) {
        state.mouseActive = true;
        state.mousePeakSp = sp;
        state.mousePeakVx = state.mouseVx;
        state.mousePeakVy = state.mouseVy;
        state.mouseArcDist = Math.hypot(dx, dy);
      } else if (state.mouseActive) {
        state.mouseArcDist += Math.hypot(dx, dy);
        if (sp > state.mousePeakSp) {
          state.mousePeakSp = sp;
          state.mousePeakVx = state.mouseVx;
          state.mousePeakVy = state.mouseVy;
        } else {
          const dot = (state.mouseVx * state.mousePeakVx + state.mouseVy * state.mousePeakVy) /
            (state.mousePeakSp * Math.max(1, sp));
          if ((dot < 0.25 || sp < state.mousePeakSp * 0.42) && state.mouseArcDist > 52) {
            state.mouseActive = false;
            state.lastMousePivotMs = now;
            const arcExpr = Math.max(0.18, Math.min(1.0, (state.mouseArcDist - 40) / 260));
            registerConductBeat(now, state.shiftHeld ? Math.max(arcExpr, 0.92) : arcExpr, 'mouse');
          }
        }
      }
    }
  }
  state.mousePrevX = e.clientX;
  state.mousePrevY = e.clientY;
  state.mousePrevMs = now;
});

glCanvas.addEventListener('pointerdown', () => {
  if (state.mode === 'playing' && !shell.calibOpen) {
    registerConductBeat(performance.now(), state.shiftHeld ? 0.94 : state.targetExpr, 'click');
  }
});

document.getElementById('btnStart').addEventListener('click', () => startPiece(state.selectedIdx));
document.getElementById('btnReplay').addEventListener('click', () => startPiece(state.selectedIdx));
document.getElementById('btnBackMenu').addEventListener('click', backToMenu);
document.getElementById('btnRestart').addEventListener('click', () => startPiece(state.selectedIdx));
document.getElementById('btnMenu').addEventListener('click', backToMenu);

// ============================================================
// 2D HUD OVERLAY: CONDUCTING PATTERN GUIDE & SECTION BADGES
// ============================================================
function drawConductingPatternGuide(beatPos, timeSig) {
  const lay = getPatternLayout();
  const nodes = getPatternNodes(timeSig);
  const { cx, cy, rx, ry } = lay;

  hctx.save();
  hctx.strokeStyle = 'rgba(253, 230, 138, 0.34)';
  hctx.lineWidth = 3;
  hctx.setLineDash([7, 7]);
  hctx.beginPath();
  for (let s = 0; s <= 120; s++) {
    const pt = samplePatternCurve(timeSig, (s / 120) * timeSig);
    const px = cx + pt.x * rx;
    const py = cy + pt.y * ry;
    if (s === 0) hctx.moveTo(px, py);
    else hctx.lineTo(px, py);
  }
  hctx.stroke();
  hctx.setLineDash([]);

  const currentBeatIdx = ((Math.floor(Math.max(0, beatPos)) % timeSig) + timeSig) % timeSig;
  nodes.forEach((node, idx) => {
    const nx = cx + node.x * rx;
    const ny = cy + node.y * ry;
    const isActive = idx === currentBeatIdx;
    const r = isActive ? 20 + state.beatFlash * 7 : 15;

    if (isActive) {
      const g = hctx.createRadialGradient(nx, ny, 2, nx, ny, 48 + state.beatFlash * 24);
      g.addColorStop(0, 'rgba(253, 224, 71, 0.72)');
      g.addColorStop(1, 'rgba(253, 224, 71, 0)');
      hctx.fillStyle = g;
      hctx.beginPath();
      hctx.arc(nx, ny, 48 + state.beatFlash * 24, 0, Math.PI * 2);
      hctx.fill();
    }

    hctx.fillStyle = isActive ? '#fbbf24' : 'rgba(28, 14, 14, 0.85)';
    hctx.strokeStyle = isActive ? '#fffbeb' : 'rgba(251, 191, 36, 0.65)';
    hctx.lineWidth = isActive ? 3 : 2;
    hctx.beginPath();
    hctx.arc(nx, ny, r, 0, Math.PI * 2);
    hctx.fill();
    hctx.stroke();

    hctx.fillStyle = isActive ? '#240e06' : '#fde68a';
    hctx.font = '900 15px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.textBaseline = 'middle';
    hctx.fillText(String(node.beatNum), nx, ny);

    hctx.strokeStyle = 'rgba(18, 8, 8, 0.9)';
    hctx.lineWidth = 4;
    hctx.font = '700 11px -apple-system, sans-serif';
    hctx.strokeText(node.label, nx, ny + r + 14);
    hctx.fillStyle = 'rgba(254, 243, 199, 0.9)';
    hctx.fillText(node.label, nx, ny + r + 14);
  });

  if (state.mode === 'playing') {
    const gPt = samplePatternCurve(timeSig, Math.max(0, beatPos));
    const gx = cx + gPt.x * rx;
    const gy = cy + gPt.y * ry;
    hctx.shadowColor = '#fde047';
    hctx.shadowBlur = 18;
    hctx.fillStyle = '#fffbeb';
    hctx.beginPath();
    hctx.arc(gx, gy, 8.5, 0, Math.PI * 2);
    hctx.fill();
    hctx.shadowBlur = 0;
  }
  hctx.restore();
}

// ============================================================
// MAIN 3D PHILHARMONIC HALL SIMULATION & RENDER LOOP
// ============================================================
let lastMs = performance.now();
const smoothBaton = { x: 0, y: 0 };

function loop(nowMs) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
  lastMs = nowMs;
  state.totalTime += dt;

  syncMute();

  if (state.mode === 'playing' && state.piece) {
    if (state.shiftHeld) {
      state.targetExpr = Math.min(1.0, state.targetExpr + dt * 1.1);
    } else if (!state.hasMouseControl && nowMs - state.lastConductMs > 1200) {
      state.targetExpr += (0.48 - state.targetExpr) * dt * 0.6;
    }

    const idleSec = (nowMs - state.lastConductMs) / 1000;
    const effectiveBpm = idleSec > 2.4
      ? Math.max(MIN_BPM, state.targetBpm * Math.max(0.75, 1 - (idleSec - 2.4) * 0.08))
      : state.targetBpm;

    engine.step(effectiveBpm, state.targetExpr, dt);

    const curBeat = Math.max(0, engine.beatPos);
    const phrase = getCurrentPhrase(curBeat);
    const dynObj = expressionToDynamic(engine.expression);
    const measureNum = Math.floor(curBeat / state.piece.timeSig) + 1;
    const beatInBar = Math.floor(curBeat % state.piece.timeSig) + 1;
    const avgSync = Math.round((state.syncSamples ? state.syncSum / state.syncSamples : 0.85) * 100);

    hudBpm.textContent = String(Math.round(engine.currentBpm));
    hudTempoWord.textContent = bpmToItalianTempo(engine.currentBpm);
    hudScore.textContent = `${state.score.toLocaleString()} pts`;
    hudRank.textContent = getLiveRank();
    hudSyncPct.textContent = `${avgSync}%`;
    hudSyncFill.style.width = `${avgSync}%`;

    hudCurDyn.textContent = dynObj.key;
    hudDynFill.style.width = `${Math.round(engine.expression * 100)}%`;
    hudMeasure.textContent = `第 ${measureNum} 小节 · 拍 ${beatInBar}/${state.piece.timeSig}`;
    if (phrase) {
      hudPhraseLabel.textContent = phrase.label;
      hudTargetDyn.textContent = phrase.targetDyn;
      hudDynTargetMark.style.left = `${Math.round(phrase.targetLevel * 100)}%`;
    }
    dynScaleEls.forEach((el) => el.classList.toggle('active', el.dataset.dyn === dynObj.key));

    if (engine.beatPos >= state.piece.totalBeats + 1.2) {
      finishPiece();
    }
  }

  state.beatFlash = Math.max(0, state.beatFlash - dt * 3.8);
  state.beatBurstAlpha = Math.max(0, state.beatBurstAlpha - dt * 1.6);

  const expr = state.mode === 'playing' ? engine.expression : 0.58;
  const beatPhase = state.mode === 'playing' ? Math.max(0, engine.beatPos) : state.totalTime * 1.85;
  const activeTimeSig = state.piece ? state.piece.timeSig : SYMPHONY_PIECES[state.selectedIdx].timeSig;

  // Dynamic concert hall warmth scaling with live orchestral expression!
  organGlowLight.intensity = 16 + expr * 26;
  hallKeyLight.intensity = 0.95 + expr * 0.72;

  // Animate each of the 4 orchestra sections: spotlights, cones, halos, instruments & rising particle arcs!
  const en = engine.sectionEnergy;
  for (const [key, sec] of Object.entries(orchestraSections)) {
    const energy = state.mode === 'playing'
      ? (en[key] || 0)
      : (0.25 + Math.max(0, Math.sin(beatPhase * 1.2 + sec.cfg.center.x)) * 0.45);
    sec.spot.intensity = 10 + energy * 62;
    sec.coneMat.opacity = 0.05 + energy * 0.18;
    sec.haloMat.opacity = 0.16 + energy * 0.68;
    sec.halo.scale.setScalar(1 + energy * 0.15);

    if (energy > 0.25 && Math.random() < energy * 0.35) {
      const pPos = sec.cfg.center.clone().add(new THREE.Vector3(
        (Math.random() - 0.5) * 2.2,
        0.7 + Math.random() * 0.5,
        (Math.random() - 0.5) * 1.2
      ));
      spawnMusicalParticle3D(
        pPos,
        new THREE.Vector3((Math.random() - 0.5) * 0.5, 1.3 + energy * 1.5, (Math.random() - 0.5) * 0.4),
        sec.cfg.color,
        0.55 + energy * 0.65,
        1.15 + Math.random() * 0.5,
        1.8
      );
    }
  }

  for (const st of animatedInstruments.strings) {
    const e = state.mode === 'playing' ? en.strings : 0.45;
    st.obj.rotation.z = st.baseRotZ + Math.sin(beatPhase * Math.PI * 2 + st.phase) * (0.04 + e * 0.22);
    st.obj.position.y = st.baseY + Math.abs(Math.sin(beatPhase * Math.PI + st.phase)) * e * 0.12;
  }
  for (const ww of animatedInstruments.woodwinds) {
    const e = state.mode === 'playing' ? en.woodwinds : 0.35;
    ww.obj.rotation.x = ww.baseRotX + Math.sin(beatPhase * Math.PI * 2 + ww.phase) * (0.03 + e * 0.18);
    ww.obj.position.y = ww.baseY + Math.abs(Math.sin(beatPhase * Math.PI + ww.phase)) * e * 0.10;
  }
  for (const br of animatedInstruments.brass) {
    const e = state.mode === 'playing' ? en.brass : 0.35;
    br.obj.rotation.x = -0.15 - e * 0.24;
    br.obj.position.y = br.baseY + e * 0.14;
  }
  for (const tm of animatedInstruments.timpani) {
    const e = state.mode === 'playing' ? en.timpani : 0.2;
    const bounce = 1 + e * 0.08 * Math.abs(Math.sin(beatPhase * Math.PI * 2 + tm.phase));
    tm.obj.scale.set(tm.baseScale * bounce, tm.baseScale / Math.sqrt(bounce), tm.baseScale * bounce);
  }

  // Smoothly animate 3D Conductor Baton & 3D Golden Ribbon Trail!
  let targetBX = state.batonX;
  let targetBY = state.batonY;
  if (state.mode === 'menu') {
    const demoPt = samplePatternCurve(activeTimeSig, beatPhase);
    targetBX = demoPt.x * 0.85;
    targetBY = demoPt.y * 0.85;
  }
  smoothBaton.x += (targetBX - smoothBaton.x) * Math.min(1, dt * 14);
  smoothBaton.y += (targetBY - smoothBaton.y) * Math.min(1, dt * 14);

  // Pivot near right hand of Maestro, pointing gracefully toward the conducting pattern plane
  const tipTarget = new THREE.Vector3(smoothBaton.x * 1.55, 2.08 - smoothBaton.y * 0.88, 3.35);
  const gripPos = new THREE.Vector3(0.45 + smoothBaton.x * 0.45, 1.32 - smoothBaton.y * 0.22, 4.78);
  batonRoot.position.copy(gripPos);
  const aimDir = tipTarget.clone().sub(gripPos).normalize();
  batonRoot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), aimDir);
  batonTipHalo.scale.setScalar(0.85 + expr * 0.85 + state.beatFlash * 0.9);
  batonTipLight.intensity = 4.5 + expr * 8 + state.beatFlash * 10;

  batonRoot.updateMatrixWorld(true);
  const tipWorld = new THREE.Vector3();
  batonTipAnchor.getWorldPosition(tipWorld);
  updateBatonTrail3D(tipWorld, expr);

  // Update rising 3D musical particle arcs
  for (let i = musicalParticles3D.length - 1; i >= 0; i--) {
    const p = musicalParticles3D[i];
    p.life -= dt;
    if (p.life <= 0) {
      fxGroup.remove(p.mesh);
      p.mat.dispose();
      musicalParticles3D.splice(i, 1);
      continue;
    }
    p.angle += p.swirl * dt;
    p.mesh.position.x += (p.vx + Math.cos(p.angle) * 0.55) * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += (p.vz + Math.sin(p.angle) * 0.35) * dt;
    p.mesh.rotation.y += dt * 4.5;
    p.mat.opacity = Math.max(0, (p.life / p.maxLife) * 0.95);
  }

  // Subtle majestic camera breath
  camera.position.set(
    Math.sin(state.totalTime * 0.35) * 0.14 + smoothBaton.x * 0.08,
    3.08 + Math.sin(state.totalTime * 0.55) * 0.04,
    6.25
  );
  camera.lookAt(0, 1.52, -2.6);

  renderer.render(scene, camera);

  // Render crisp 2D HUD overlay (#hud-canvas)
  hctx.clearRect(0, 0, state.width, state.height);

  // Section subtle labels projected cleanly beside each 3D orchestra riser with ZERO overlap!
  const labelOffsets = {
    strings: new THREE.Vector3(-0.35, 1.85, 0.0),
    woodwinds: new THREE.Vector3(-1.85, 1.48, 0.2),
    brass: new THREE.Vector3(0.35, 1.85, 0.0),
    timpani: new THREE.Vector3(0, 1.72, -0.3),
  };
  for (const [key, sec] of Object.entries(orchestraSections)) {
    const p = projectWorldToHud(sec.cfg.center.clone().add(labelOffsets[key]));
    const e = state.mode === 'playing' ? (en[key] || 0) : 0.35;
    hctx.save();
    hctx.font = '800 12px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.strokeStyle = 'rgba(18, 9, 8, 0.92)';
    hctx.lineWidth = 4;
    hctx.strokeText(sec.cfg.label, p.x, p.y);
    hctx.fillStyle = e > 0.25 ? '#fffbeb' : 'rgba(234, 212, 175, 0.82)';
    hctx.fillText(sec.cfg.label, p.x, p.y);
    hctx.restore();
  }

  // Floating 3/4 Triangle or 4/4 Cross Conducting Pattern Guide
  drawConductingPatternGuide(beatPhase, activeTimeSig);

  // Beat Sync Callout (positioned cleanly to upper-right of Beat 3 so it never collides with Timpani label)
  const lay = getPatternLayout();
  if (state.beatBurstAlpha > 0.02) {
    hctx.save();
    hctx.globalAlpha = state.beatBurstAlpha;
    hctx.font = '900 22px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.strokeStyle = 'rgba(24, 10, 8, 0.9)';
    hctx.lineWidth = 5;
    const cy = lay.cy - lay.ry - 42 - (1 - state.beatBurstAlpha) * 14;
    hctx.strokeText(state.beatBurstText, lay.cx + 150, cy);
    hctx.fillStyle = '#fef08a';
    hctx.fillText(state.beatBurstText, lay.cx + 150, cy);
    hctx.restore();
  }

  if (state.mode === 'playing' && (nowMs - state.lastConductMs) > 2200) {
    hctx.save();
    hctx.font = '700 15px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.strokeStyle = 'rgba(18, 9, 8, 0.85)';
    hctx.lineWidth = 4;
    const hint = '✨ 挥动指挥棒（或画弧移动鼠标 / 按空格）引导乐团速度！';
    hctx.strokeText(hint, state.width * 0.5, state.height - 56);
    hctx.fillStyle = 'rgba(253, 230, 138, 0.92)';
    hctx.fillText(hint, state.width * 0.5, state.height - 56);
    hctx.restore();
  }

  if (state.mode === 'playing' && state.piece) {
    const pct = Math.max(0, Math.min(1, engine.beatPos / state.piece.totalBeats));
    hctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    hctx.fillRect(0, state.height - 5, state.width, 5);
    hctx.fillStyle = '#f59e0b';
    hctx.fillRect(0, state.height - 5, state.width * pct, 5);
  }
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();
renderPieceList();
requestAnimationFrame(loop);
