// 3D 体感派对大作战 (Motion Party 3D Kitchen PBR — 5-in-1 WarioWare Microgames)
// Powered by Three.js 0.187.0 + Kenney CC0 pmndrs 3D models (local Apache-2.0 Draco WASM)
// + Poly Haven CC0 wooden_lounge HDRI + wood_table_001 butcher-block counter + brick_wall_001 backsplash

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { VoiceStickGameShell } from '../shared/game-shell.js';
import { MICROGAMES } from './games.js';

// ==================== STANDARD VERIFIED OPEN-SOURCE ASSET LOADERS ====================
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

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('../shared/draco/');
dracoLoader.preload(); // Local Apache-2.0 WASM -> decodes pmndrs CC0 glTF in ~20ms!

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

// ==================== DOM REFS (100% PRESERVED) ====================
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const partyLoading = document.getElementById('party-loading');

const startOverlay = document.getElementById('start-overlay');
const gameoverOverlay = document.getElementById('gameover-overlay');
const hudLeft = document.getElementById('hud-left');
const hudRight = document.getElementById('hud-right');
const hudHearts = document.getElementById('hud-hearts');
const hudWins = document.getElementById('hud-wins');
const hudSpeed = document.getElementById('hud-speed');
const hudBest = document.getElementById('hud-best');
const hudModeTag = document.getElementById('hud-mode-tag');
const btnStartParty = document.getElementById('btn-start-party');
const btnBackMenu = document.getElementById('btn-back-menu');
const btnReplayParty = document.getElementById('btn-replay-party');
const btnGoMenu = document.getElementById('btn-go-menu');
const goKicker = document.getElementById('go-kicker');
const goTitle = document.getElementById('go-title');
const goScore = document.getElementById('go-score');
const goSummary = document.getElementById('go-summary');

// ==================== PARTY STATE & 100HZ PEAK-LATCHED INPUT ====================
let bestWins = 0;
try { bestWins = Number(localStorage.getItem('vs_microgames_best') || 0); } catch {}
hudBest.textContent = String(bestWins);

let appState = 'menu'; // 'menu' | 'banner' | 'speedup' | 'playing' | 'outcome' | 'gameover'
let practiceIndex = null;
let lives = 4;
let wins = 0;
let speedMult = 1.0;
let lastGameIdx = -1;
let currentGame = MICROGAMES[0];
let gameState = currentGame.init();
let phaseTimer = 0;
let stageDuration = 6.0;
let lastOutcome = null;
let totalTime = 0;
let lastTickSec = 99;

// Unified Live Input State (StickS3 + Keyboard + Mouse) with 100Hz peak latching!
let imuActive = false;
let imuRoll = 0;
let imuPitch = 0;
let imuGyro = [0, 0, 0];
let imuGyroMag = 0;
let imuLinAccel = [0, 0, 0];
let imuLinMag = 0;
let imuPeakGyroMag = 0;
let imuPeakLinMag = 0;
let imuPeakLinY = 0;
let imuPeakSpin = 0;
let imuPrimaryHeld = false;

const keys = new Set();
let actionJustPressed = false;
let kbTwistPulse = 0;
let kbLastTwistKey = '';
let kbShakePulse = 0;
let mouseDown = false;
let lastMousePos = null;
let lastMouseAngle = null;
let mouseSpinAccum = 0;
let mouseShakeAccum = 0;

const shell = new VoiceStickGameShell({
  title: '体感派对大作战',
  subtitle: 'MOTION PARTY 3D KITCHEN',
  roles: ['racket'],
  accent: '#a855f7',
  controlsHint: 'StickS3 全六轴花式动作 | 键鼠：Space / WASD / 方向键 / 点击滑动全兼容 · R 校准握姿',
  onSample: (_sample, _role, tracker) => {
    imuActive = true;
    imuRoll = tracker.roll;
    imuPitch = tracker.pitch;
    imuGyro = tracker.gyro;
    imuGyroMag = tracker.gyroMag;
    imuLinAccel = tracker.linAccel;
    imuLinMag = tracker.linMag;
    // Latch 100 Hz peaks between 60 Hz animation frames so fast flicks/chops are never missed!
    if (tracker.gyroMag > imuPeakGyroMag) imuPeakGyroMag = tracker.gyroMag;
    if (tracker.linMag > imuPeakLinMag) imuPeakLinMag = tracker.linMag;
    if (tracker.linAccel[1] > imuPeakLinY) imuPeakLinY = tracker.linAccel[1];
    const spin = Math.abs(tracker.gyro[1]) + Math.abs(tracker.gyro[2]) * 0.85 + Math.abs(tracker.gyro[0]) * 0.45;
    if (spin > imuPeakSpin) imuPeakSpin = spin;
  },
  onButton: ({ button, action }) => {
    if (button === 'primary') {
      imuPrimaryHeld = action === 'down';
      if (action === 'down') actionJustPressed = true;
    } else if (button === 'secondary' && action === 'down') {
      shell.recenter();
    }
  },
});

// ==================== THREE.JS 0.187.0 SUNLIT KITCHEN STAGE ====================
let viewW = window.innerWidth;
let viewH = window.innerHeight;
let dpr = Math.min(window.devicePixelRatio || 1, 2);

const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(dpr);
renderer.setSize(viewW, viewH, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.16;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x3a2417);
scene.fog = new THREE.FogExp2(0x2c1b12, 0.016);

const camera = new THREE.PerspectiveCamera(42, viewW / viewH, 0.15, 120);
camera.position.set(0, 3.5, 8.0);
const camPosTarget = new THREE.Vector3(0, 3.5, 8.0);
const camLookCurr = new THREE.Vector3(0, 1.35, -0.2);
const camLookTarget = new THREE.Vector3(0, 1.35, -0.2);
scene.add(camera);

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
// Subtle studio reflection fallback on Frame 1 (kept balanced so colors stay rich until HDRI upgrades it!)
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;

// Cozy Sunlit Kitchen Lighting (Warm Window Sunlight + Overhead Pendant + Soft Fill)
const hemiLight = new THREE.HemisphereLight(0xfff5e2, 0x5c3820, 0.82);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff3d8, 2.35);
sunLight.position.set(-6.5, 12.0, 8.5);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 1.5;
sunLight.shadow.camera.far = 32;
sunLight.shadow.camera.left = -8.5;
sunLight.shadow.camera.right = 8.5;
sunLight.shadow.camera.top = 7.5;
sunLight.shadow.camera.bottom = -4.5;
sunLight.shadow.bias = -0.0005;
sunLight.shadow.normalBias = 0.02;
scene.add(sunLight);

const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.65);
rimLight.position.set(8.0, 6.5, -5.0);
scene.add(rimLight);

const frontFill = new THREE.DirectionalLight(0xfff7e8, 0.78);
frontFill.position.set(2.5, 4.2, 7.5);
scene.add(frontFill);

const pendantLight = new THREE.PointLight(0xffcb80, 9.0, 16, 1.8);
pendantLight.position.set(0, 5.2, 0.6);
scene.add(pendantLight);

function resize() {
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(viewW, viewH, false);
  camera.aspect = viewW / viewH;
  camera.updateProjectionMatrix();

  hudCanvas.width = Math.round(viewW * dpr);
  hudCanvas.height = Math.round(viewH * dpr);
  hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// ==================== PROCEDURAL FALLBACK MAPS (INSTANT FRAME 1) ====================
function makeCounterWoodFallback() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#7c4c26';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16; i++) {
    g.fillStyle = i % 2 === 0 ? 'rgba(54, 28, 10, 0.22)' : 'rgba(184, 124, 72, 0.14)';
    g.fillRect(0, i * 32, 512, 30);
    g.fillStyle = 'rgba(34, 16, 5, 0.32)';
    g.fillRect(0, i * 32, 512, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBrickFallback() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#c8b6a2';
  g.fillRect(0, 0, 512, 512);
  const rows = 12;
  const cols = 6;
  const bh = 512 / rows;
  const bw = 512 / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (bw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const shade = 155 + ((r * 37 + col * 53) % 36);
      g.fillStyle = `rgb(${shade}, ${Math.round(shade * 0.52)}, ${Math.round(shade * 0.38)})`;
      g.fillRect(col * bw + off + 3, r * bh + 3, bw - 6, bh - 6);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4.5, 2.4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const kitchenMats = {
  counter: new THREE.MeshStandardMaterial({
    map: makeCounterWoodFallback(),
    color: 0xf4dec4,
    roughness: 0.45,
    metalness: 0.05,
  }),
  cabinet: new THREE.MeshStandardMaterial({
    color: 0x2f3b4a,
    roughness: 0.6,
    metalness: 0.12,
  }),
  backsplash: new THREE.MeshStandardMaterial({
    map: makeBrickFallback(),
    color: 0xe6d4c3,
    roughness: 0.82,
    metalness: 0.04,
  }),
  shelf: new THREE.MeshStandardMaterial({
    map: makeCounterWoodFallback(),
    color: 0xb67d4a,
    roughness: 0.48,
    metalness: 0.06,
  }),
  metalDark: new THREE.MeshStandardMaterial({
    color: 0x242a34,
    metalness: 0.82,
    roughness: 0.34,
  }),
  brass: new THREE.MeshStandardMaterial({
    color: 0xe8b74f,
    metalness: 0.88,
    roughness: 0.24,
  }),
  capRed: new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    metalness: 0.35,
    roughness: 0.22,
  }),
  liquidPink: new THREE.MeshStandardMaterial({
    color: 0xf43f8e,
    emissive: 0x9d174d,
    emissiveIntensity: 0.35,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.92,
  }),
  foamCream: new THREE.MeshStandardMaterial({
    color: 0xfff8e7,
    roughness: 0.65,
    metalness: 0.02,
    emissive: 0xfef3c7,
    emissiveIntensity: 0.18,
  }),
};

// ==================== COZY SUNLIT KITCHEN COUNTERTOP ENVIRONMENT ====================
const kitchenEnv = new THREE.Group();
scene.add(kitchenEnv);

function buildKitchenRoom() {
  // Butcher-block island countertop (top flush at y = 0.0!)
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.56, 7.6), kitchenMats.counter);
  counterTop.position.set(0, -0.28, -0.35);
  counterTop.receiveShadow = true;
  counterTop.castShadow = true;
  kitchenEnv.add(counterTop);

  // Brass front accent rail & cozy navy island cabinetry underneath
  const cabinetBase = new THREE.Mesh(new THREE.BoxGeometry(15.6, 3.6, 6.8), kitchenMats.cabinet);
  cabinetBase.position.set(0, -2.36, -0.45);
  cabinetBase.receiveShadow = true;
  kitchenEnv.add(cabinetBase);

  const brassTrim = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.07, 0.09), kitchenMats.brass);
  brassTrim.position.set(0, -0.54, 3.46);
  kitchenEnv.add(brassTrim);

  // Warm Brick Backsplash Wall behind counter
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(28, 14), kitchenMats.backsplash);
  backWall.position.set(0, 4.2, -4.15);
  backWall.receiveShadow = true;
  kitchenEnv.add(backWall);

  // Two floating oak kitchen shelves with wrought-iron brackets
  for (const sy of [2.55, 4.35]) {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.20, 1.15), kitchenMats.shelf);
    shelf.position.set(0, sy, -3.55);
    shelf.castShadow = true;
    shelf.receiveShadow = true;
    kitchenEnv.add(shelf);
    for (const bxPos of [-4.4, 0, 4.4]) {
      const brk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 0.85), kitchenMats.metalDark);
      brk.position.set(bxPos, sy - 0.34, -3.65);
      kitchenEnv.add(brk);
    }
  }

  // Hanging brass dome pendant lamps above the kitchen island
  for (const lx of [-3.8, 0, 3.8]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.8, 8), kitchenMats.metalDark);
    cord.position.set(lx, 7.2, 0.4);
    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.68, 0.52, 24, 1, true),
      kitchenMats.brass
    );
    shade.position.set(lx, 5.75, 0.4);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff5cc })
    );
    bulb.position.set(lx, 5.56, 0.4);
    kitchenEnv.add(cord, shade, bulb);
  }
}
buildKitchenRoom();

const kitchenDecorGroup = new THREE.Group();
kitchenEnv.add(kitchenDecorGroup);

// ==================== UNIVERSAL OPEN-SOURCE 3D MODEL NORMALIZER ====================
const modelBank = {};
window.__modelDims = {};

function fitModel(srcScene, targetSize, {
  groundBottom = true,
  rotX = 0,
  rotY = 0,
  rotZ = 0,
  castShadow = true,
  centerAxis = 'center', // 'center' | 'ground'
  scaleBy = 'max', // 'max' | 'y' | 'x'
} = {}) {
  const wrap = new THREE.Group();
  const inner = srcScene.clone(true);
  inner.rotation.set(rotX, rotY, rotZ);
  inner.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner);
  const size = new THREE.Vector3();
  box.getSize(size);
  const refDim = scaleBy === 'y' ? (size.y || 1) : scaleBy === 'x' ? (size.x || 1) : (Math.max(size.x, size.y, size.z) || 1);
  inner.scale.multiplyScalar(targetSize / refDim);
  inner.updateMatrixWorld(true);

  const box2 = new THREE.Box3().setFromObject(inner);
  const c2 = new THREE.Vector3();
  box2.getCenter(c2);
  inner.position.x -= c2.x;
  inner.position.z -= c2.z;
  inner.position.y -= (groundBottom || centerAxis === 'ground') ? box2.min.y : c2.y;
  inner.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = castShadow;
      o.receiveShadow = true;
    }
  });
  wrap.add(inner);
  wrap.userData.fittedSize = box2.getSize(new THREE.Vector3());
  return wrap;
}

function clearSlot(slot) {
  while (slot.children.length > 0) slot.remove(slot.children[0]);
}

// ==================== 3D STAGE RIGS FOR MENU + ALL 5 MICROGAMES ====================
const stageGroups = {
  menu: new THREE.Group(),
  pancake: new THREE.Group(),
  chop: new THREE.Group(),
  twist: new THREE.Group(),
  pour: new THREE.Group(),
  shake: new THREE.Group(),
};
Object.values(stageGroups).forEach((g) => {
  g.visible = false;
  scene.add(g);
});

// --- MENU SHOWCASE TURNTABLE ---
const menuShowcase = {
  panSlot: new THREE.Group(),
  boardSlot: new THREE.Group(),
  bottleSlot: new THREE.Group(),
  glassSlot: new THREE.Group(),
  canSlot: new THREE.Group(),
};
menuShowcase.panSlot.position.set(-2.9, 0.02, 0.45);
menuShowcase.boardSlot.position.set(0.0, 0.0, 0.75);
menuShowcase.bottleSlot.position.set(2.55, 0.0, -0.2);
menuShowcase.glassSlot.position.set(1.45, 0.0, 0.85);
menuShowcase.canSlot.position.set(-1.35, 0.0, -0.45);
Object.values(menuShowcase).forEach((s) => stageGroups.menu.add(s));

// --- 1. PANCAKE FLIP 3D RIG ---
const pancakeRig = {
  burnerGroup: new THREE.Group(),
  flames: [],
  panPivot: new THREE.Group(),
  panSlot: new THREE.Group(),
  cakePivot: new THREE.Group(),
  cakeSlot: new THREE.Group(),
  levelRing: null,
  levelRingMat: null,
};
{
  // Sleek low-profile cast-iron gas cooktop burner on countertop
  const stoveBase = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.26, 0.11, 28), kitchenMats.metalDark);
  stoveBase.position.y = 0.055;
  stoveBase.receiveShadow = true;
  const burnerRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.055, 12, 28), kitchenMats.metalDark);
  burnerRing.rotation.x = Math.PI * 0.5;
  burnerRing.position.y = 0.16;
  pancakeRig.burnerGroup.add(stoveBase, burnerRing);

  // Grate crossbars
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.055, 0.075), kitchenMats.metalDark);
    bar.rotation.y = (i * Math.PI) / 4;
    bar.position.y = 0.20;
    pancakeRig.burnerGroup.add(bar);
  }

  // Flickering blue/amber 3D gas flame cones
  const flameGeo = new THREE.ConeGeometry(0.095, 0.36, 10);
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const fMat = new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? 0xfbbf24 : 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const f = new THREE.Mesh(flameGeo, fMat);
    f.position.set(Math.cos(ang) * 0.74, 0.28, Math.sin(ang) * 0.74);
    pancakeRig.burnerGroup.add(f);
    pancakeRig.flames.push(f);
  }

  // Subtle level guide glow ring around stove
  pancakeRig.levelRingMat = new THREE.MeshBasicMaterial({
    color: 0x34f5a8,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  pancakeRig.levelRing = new THREE.Mesh(new THREE.RingGeometry(1.58, 1.74, 36), pancakeRig.levelRingMat);
  pancakeRig.levelRing.rotation.x = -Math.PI * 0.5;
  pancakeRig.levelRing.position.y = 0.03;

  pancakeRig.panPivot.add(pancakeRig.panSlot);
  pancakeRig.cakePivot.add(pancakeRig.cakeSlot);
  stageGroups.pancake.add(pancakeRig.burnerGroup, pancakeRig.levelRing, pancakeRig.panPivot, pancakeRig.cakePivot);
}

// --- 2. SPEED CHOP 3D RIG ---
const chopRig = {
  boardGroup: new THREE.Group(),
  boardSlot: new THREE.Group(),
  carrotPivot: new THREE.Group(),
  carrotSlot: new THREE.Group(),
  knifePivot: new THREE.Group(),
  knifeSlot: new THREE.Group(),
  tomatoSlot: new THREE.Group(),
  broccoliSlot: new THREE.Group(),
  slicesGroup: new THREE.Group(),
  sliceMeshes: [],
};
{
  chopRig.boardGroup.add(chopRig.boardSlot, chopRig.carrotPivot, chopRig.slicesGroup);
  chopRig.carrotPivot.add(chopRig.carrotSlot);
  chopRig.knifePivot.add(chopRig.knifeSlot);
  chopRig.tomatoSlot.position.set(-2.35, 0.0, -1.05);
  chopRig.broccoliSlot.position.set(2.35, 0.0, -0.95);
  stageGroups.chop.add(chopRig.boardGroup, chopRig.knifePivot, chopRig.tomatoSlot, chopRig.broccoliSlot);
}

const carrotSliceOuterMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45, metalness: 0.04 });
const carrotSliceCoreMat = new THREE.MeshStandardMaterial({ color: 0xfed7aa, roughness: 0.52, metalness: 0.02 });
const carrotSliceGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.13, 18);
const carrotCoreGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.136, 14);
carrotSliceGeo.rotateZ(Math.PI * 0.5);
carrotCoreGeo.rotateZ(Math.PI * 0.5);

function makeCarrotSlice3D() {
  const g = new THREE.Group();
  const outer = new THREE.Mesh(carrotSliceGeo, carrotSliceOuterMat);
  outer.castShadow = true;
  outer.receiveShadow = true;
  const core = new THREE.Mesh(carrotCoreGeo, carrotSliceCoreMat);
  g.add(outer, core);
  return g;
}

// --- 3. CAP TWIST 3D RIG ---
const twistRig = {
  bottlePivot: new THREE.Group(),
  bottleSlot: new THREE.Group(),
  ketchupSlot: new THREE.Group(),
  capPivot: new THREE.Group(),
  progressHalo: null,
  fizzBubbles: [],
  capBaseY: 2.85,
};
{
  twistRig.bottlePivot.add(twistRig.bottleSlot);
  twistRig.ketchupSlot.position.set(-2.55, 0.0, -0.9);

  // Gleaming knurled crimson 3D twist cap mounted right on bottle neck
  const capBody = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.28, 0.30, 24), kitchenMats.capRed);
  capBody.castShadow = true;
  twistRig.capPivot.add(capBody);
  const ribGeo = new THREE.BoxGeometry(0.038, 0.27, 0.045);
  const ribMat = new THREE.MeshStandardMaterial({ color: 0xfecdd3, metalness: 0.45, roughness: 0.25 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rib = new THREE.Mesh(ribGeo, ribMat);
    rib.position.set(Math.cos(a) * 0.27, 0, Math.sin(a) * 0.27);
    rib.rotation.y = -a;
    twistRig.capPivot.add(rib);
  }
  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.05, 24), kitchenMats.brass);
  capTop.position.y = 0.16;
  twistRig.capPivot.add(capTop);

  // Glowing rotating cyan twist halo ring around bottle neck
  twistRig.progressHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.68, 0.038, 12, 36),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85 })
  );
  twistRig.progressHalo.rotation.x = Math.PI * 0.5;
  twistRig.progressHalo.position.y = 2.65;

  // Rising 3D fizz bubbles glimmering around the soda bottle
  const bubGeo = new THREE.SphereGeometry(0.055, 10, 8);
  const bubMat = new THREE.MeshBasicMaterial({ color: 0xa5f3fc, transparent: true, opacity: 0.65 });
  for (let i = 0; i < 16; i++) {
    const b = new THREE.Mesh(bubGeo, bubMat);
    const ang = Math.random() * Math.PI * 2;
    const rad = 0.32 + Math.random() * 0.25;
    b.userData = { ang, rad, y: Math.random() * 2.1, spd: 0.8 + Math.random() * 1.1 };
    b.position.set(Math.cos(ang) * rad, b.userData.y, Math.sin(ang) * rad);
    stageGroups.twist.add(b);
    twistRig.fizzBubbles.push(b);
  }

  stageGroups.twist.add(twistRig.bottlePivot, twistRig.ketchupSlot, twistRig.capPivot, twistRig.progressHalo);
}

// --- 4. PRECISION POUR 3D RIG ---
const pourRig = {
  bottlePivot: new THREE.Group(),
  bottleSlot: new THREE.Group(),
  glassGroup: new THREE.Group(),
  glassSlot: new THREE.Group(),
  liquidMesh: null,
  meniscusMesh: null,
  streamMesh: null,
  bandGroup: new THREE.Group(),
  glassH: 2.35,
  glassR: 0.62,
};
{
  pourRig.bottlePivot.position.set(-1.55, 2.30, 0.15);
  pourRig.bottlePivot.add(pourRig.bottleSlot);

  pourRig.glassGroup.position.set(0.42, 0.0, 0.15);
  pourRig.glassGroup.add(pourRig.glassSlot);

  // Shimmering 3D liquid volume inside glass (base anchored cleanly near glass bottom)
  const liqGeo = new THREE.CylinderGeometry(0.46, 0.38, 1.0, 24);
  liqGeo.translate(0, 0.5, 0); // bottom at y = 0, scales smoothly upward from 0..1!
  pourRig.liquidMesh = new THREE.Mesh(liqGeo, kitchenMats.liquidPink);
  pourRig.liquidMesh.position.y = 0.11;

  pourRig.meniscusMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.45, 24),
    new THREE.MeshBasicMaterial({ color: 0xfbcfe8, transparent: true, opacity: 0.94 })
  );
  pourRig.meniscusMesh.rotation.x = -Math.PI * 0.5;
  pourRig.meniscusMesh.position.y = 0.25;

  // Glowing emerald MIN / MAX 3D target rings wrapping the crystal glass!
  const minY3 = 0.11 + 0.62 * 1.82;
  const maxY3 = 0.11 + 0.84 * 1.82;
  const targetMat = new THREE.MeshBasicMaterial({
    color: 0x34f5a8,
    transparent: true,
    opacity: 0.94,
  });
  const ringMin = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.028, 10, 32), targetMat);
  ringMin.rotation.x = Math.PI * 0.5;
  ringMin.position.y = minY3;
  const ringMax = ringMin.clone();
  ringMax.position.y = maxY3;

  const bandCyl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.575, 0.56, maxY3 - minY3, 28, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x34f5a8,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  bandCyl.position.y = (minY3 + maxY3) * 0.5;
  pourRig.bandGroup.add(ringMin, ringMax, bandCyl);
  pourRig.glassGroup.add(pourRig.liquidMesh, pourRig.meniscusMesh, pourRig.bandGroup);

  // Curved shimmering 3D pouring liquid stream (Parabolic TubeGeometry!)
  const streamCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.32, 2.28, 0.15),
    new THREE.Vector3(0.36, 2.18, 0.15),
    new THREE.Vector3(0.42, 0.30, 0.15)
  );
  const streamGeo = new THREE.TubeGeometry(streamCurve, 18, 0.082, 10, false);
  pourRig.streamMesh = new THREE.Mesh(streamGeo, kitchenMats.liquidPink);
  pourRig.streamMesh.visible = false;

  stageGroups.pour.add(pourRig.bottlePivot, pourRig.glassGroup, pourRig.streamMesh);
}

// --- 5. SODA SHAKE 3D RIG ---
const shakeRig = {
  canPivot: new THREE.Group(),
  canSlot: new THREE.Group(),
  companionBottleSlot: new THREE.Group(),
  foamColumn: null,
  foamBlobs: [],
  heatRings: [],
  popTab: null,
  canHeight: 2.35,
};
{
  // Coaster pad beneath the soda can
  const coaster = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 1.12, 0.07, 28),
    new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55, metalness: 0.2 })
  );
  coaster.position.y = 0.035;
  coaster.receiveShadow = true;
  stageGroups.shake.add(coaster);

  shakeRig.canPivot.add(shakeRig.canSlot);
  shakeRig.companionBottleSlot.position.set(2.35, 0.0, -0.85);

  // Expanding glowing pressure rings around can base
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i === 2 ? 0xef4444 : 0xfacc15,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.05, 32), mat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.09 + i * 0.02;
    stageGroups.shake.add(ring);
    shakeRig.heatRings.push({ mesh: ring, mat });
  }

  // Towering 3D Fizz Foam Eruption Column + swirling foam spheres!
  const foamGeo = new THREE.CylinderGeometry(0.46, 0.16, 1.0, 20);
  foamGeo.translate(0, 0.5, 0);
  shakeRig.foamColumn = new THREE.Mesh(foamGeo, kitchenMats.foamCream);
  shakeRig.foamColumn.position.y = 2.15;
  shakeRig.foamColumn.visible = false;
  stageGroups.shake.add(shakeRig.foamColumn);

  const blobGeo = new THREE.DodecahedronGeometry(0.28, 1);
  for (let i = 0; i < 14; i++) {
    const blob = new THREE.Mesh(blobGeo, kitchenMats.foamCream);
    blob.visible = false;
    blob.userData = {
      ang: (i / 14) * Math.PI * 2,
      rad: 0.12 + (i % 3) * 0.16,
      phase: i * 0.7,
    };
    stageGroups.shake.add(blob);
    shakeRig.foamBlobs.push(blob);
  }

  // Pop-top lid launching skyward on eruption!
  shakeRig.popTab = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.32, 0.08, 20),
    kitchenMats.brass
  );
  shakeRig.popTab.visible = false;
  stageGroups.shake.add(shakeRig.popTab);

  stageGroups.shake.add(shakeRig.canPivot, shakeRig.companionBottleSlot);
}

// ==================== 3D PARTICLE POOL ====================
const particlesGroup = new THREE.Group();
scene.add(particlesGroup);
const particles3d = [];
const sparkGeo = new THREE.OctahedronGeometry(0.085, 0);
const smokeGeo = new THREE.DodecahedronGeometry(0.14, 0);

function spawn3DBurst(kind, x, y, z, colorHex, count = 14) {
  const isSmoke = kind === 'smoke';
  const col = new THREE.Color(colorHex);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = (0.7 + Math.random() * 2.2) * (isSmoke ? 0.85 : 1.2);
    const maxLife = 0.42 + Math.random() * 0.36;
    const mat = isSmoke
      ? new THREE.MeshStandardMaterial({ color: col, roughness: 0.9, transparent: true, opacity: 0.72 })
      : new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
    const mesh = new THREE.Mesh(isSmoke ? smokeGeo : sparkGeo, mat);
    mesh.position.set(x, y, z);
    particlesGroup.add(mesh);
    particles3d.push({
      mesh,
      mat,
      vx: Math.cos(a) * spd,
      vy: 1.8 + Math.random() * 3.4,
      vz: Math.sin(a) * spd,
      life: maxLife,
      maxLife,
      isSmoke,
    });
    if (particles3d.length > 100) {
      const old = particles3d.shift();
      particlesGroup.remove(old.mesh);
      old.mat.dispose();
    }
  }
}

function step3DParticles(dt) {
  for (let i = particles3d.length - 1; i >= 0; i--) {
    const p = particles3d[i];
    p.vy -= (p.isSmoke ? 2.8 : 9.2) * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y = Math.max(0.06, p.mesh.position.y + p.vy * dt);
    p.mesh.position.z += p.vz * dt;
    p.mesh.rotation.x += dt * 6;
    p.mesh.rotation.y += dt * 8;
    p.life -= dt;
    const a = Math.max(0, p.life / p.maxLife);
    p.mat.opacity = a * (p.isSmoke ? 0.65 : 0.95);
    p.mesh.scale.setScalar(p.isSmoke ? 0.7 + (1 - a) * 1.4 : 0.35 + a * 0.9);
    if (p.life <= 0) {
      particlesGroup.remove(p.mesh);
      p.mat.dispose();
      particles3d.splice(i, 1);
    }
  }
}

// ==================== MOUNT LOADED OPEN-SOURCE 3D MODELS INTO RIGS ====================
function makeTranslucentGlassClone(srcScene, targetH) {
  const m = fitModel(srcScene, targetH, { groundBottom: true, scaleBy: 'y', castShadow: false });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    roughness: 0.08,
    metalness: 0.18,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  m.traverse((o) => {
    if (o.isMesh) {
      o.material = glassMat;
      o.renderOrder = 3;
    }
  });
  return m;
}

function mountAllMicrogameModels() {
  // 1) PANCAKE FLIP: frying-pan + pancakes
  if (modelBank['frying-pan']) {
    clearSlot(pancakeRig.panSlot);
    const dims = window.__modelDims['frying-pan'] || { x: 1, y: 0.3, z: 1 };
    // Rotate so the longer handle axis runs horizontally along +X (rightward)!
    const rotY = dims.z > dims.x ? Math.PI * 0.5 : 0;
    const pan = fitModel(modelBank['frying-pan'], 3.55, { groundBottom: true, rotY });
    // Shift pan slightly right so the circular bowl sits centered over the gas flame (x=0)!
    pan.position.set(0.68, 0, 0);
    pancakeRig.panSlot.add(pan);

    clearSlot(menuShowcase.panSlot);
    const menuPan = fitModel(modelBank['frying-pan'], 2.45, { groundBottom: true, rotY: rotY + 0.45 });
    menuShowcase.panSlot.add(menuPan);
  }
  if (modelBank['pancakes']) {
    clearSlot(pancakeRig.cakeSlot);
    const cake = fitModel(modelBank['pancakes'], 1.48, { groundBottom: false });
    pancakeRig.cakeSlot.add(cake);

    // Place a mini stack of pancakes inside the menu showcase skillet too!
    if (menuShowcase.panSlot.children.length > 0 && menuShowcase.panSlot.children.length < 2) {
      const mCake = fitModel(modelBank['pancakes'], 1.0, { groundBottom: true });
      mCake.position.set(-0.35, 0.14, 0.12);
      menuShowcase.panSlot.add(mCake);
    }
  }

  // 2) SPEED CHOP: cutting-board-japanese + cooking-knife-chopping + carrot + tomato + broccoli
  if (modelBank['cutting-board-japanese']) {
    clearSlot(chopRig.boardSlot);
    const dims = window.__modelDims['cutting-board-japanese'] || { x: 1, y: 0.2, z: 1 };
    const rotY = dims.z > dims.x ? Math.PI * 0.5 : 0;
    const board = fitModel(modelBank['cutting-board-japanese'], 4.35, { groundBottom: true, rotY });
    chopRig.boardSlot.add(board);

    clearSlot(menuShowcase.boardSlot);
    const mBoard = fitModel(modelBank['cutting-board-japanese'], 2.8, { groundBottom: true, rotY });
    menuShowcase.boardSlot.add(mBoard);
  }
  if (modelBank['carrot']) {
    clearSlot(chopRig.carrotSlot);
    const dims = window.__modelDims['carrot'] || { x: 1, y: 0.4, z: 0.4 };
    // Lay carrot horizontally lengthwise along X across the cutting board!
    let rotX = 0, rotY = 0, rotZ = 0;
    if (dims.y >= dims.x && dims.y >= dims.z) {
      rotZ = Math.PI * 0.5;
    } else if (dims.z > dims.x) {
      rotY = Math.PI * 0.5;
    }
    const carrot = fitModel(modelBank['carrot'], 2.45, { groundBottom: true, rotX, rotY, rotZ });
    // Anchor carrot so its right tip ends cleanly near x = 0.25 (the chop line)
    carrot.position.set(-0.95, 0.20, 0.08);
    chopRig.carrotSlot.add(carrot);

    // Also place a carrot on the menu showcase cutting board!
    if (menuShowcase.boardSlot.children.length === 1) {
      const mCar = fitModel(modelBank['carrot'], 1.65, { groundBottom: true, rotX, rotY: rotY + 0.25, rotZ });
      mCar.position.set(0, 0.16, 0.05);
      menuShowcase.boardSlot.add(mCar);
    }
  }
  if (modelBank['cooking-knife-chopping']) {
    clearSlot(chopRig.knifeSlot);
    // Kenney cooking-knife-chopping lies flat on XZ (x=0.6 len, y=0.02 thickness, z=0.2 blade width).
    // Stand blade UPRIGHT in crisp 3/4 side profile with sharp edge pointing DOWN (-Y) & handle to the right!
    const knife = fitModel(modelBank['cooking-knife-chopping'], 2.45, {
      groundBottom: false,
      rotX: -Math.PI * 0.5,
      rotY: 0,
      rotZ: 0,
    });
    knife.rotation.y = -0.28;
    chopRig.knifeSlot.add(knife);
  }
  if (modelBank['tomato']) {
    clearSlot(chopRig.tomatoSlot);
    chopRig.tomatoSlot.add(fitModel(modelBank['tomato'], 1.05, { groundBottom: true }));
  }
  if (modelBank['broccoli']) {
    clearSlot(chopRig.broccoliSlot);
    chopRig.broccoliSlot.add(fitModel(modelBank['broccoli'], 1.25, { groundBottom: true }));
  }

  // 3) CAP TWIST: soda-bottle + bottle-ketchup
  if (modelBank['soda-bottle']) {
    clearSlot(twistRig.bottleSlot);
    const bot = fitModel(modelBank['soda-bottle'], 2.52, { groundBottom: true, scaleBy: 'y' });
    twistRig.bottleSlot.add(bot);
    twistRig.capBaseY = (bot.userData.fittedSize?.y || 2.52) - 0.04;
    twistRig.progressHalo.position.y = twistRig.capBaseY - 0.22;

    clearSlot(menuShowcase.bottleSlot);
    menuShowcase.bottleSlot.add(fitModel(modelBank['soda-bottle'], 2.15, { groundBottom: true, scaleBy: 'y' }));

    // Companion soda-bottle for Soda Shake stage!
    clearSlot(shakeRig.companionBottleSlot);
    shakeRig.companionBottleSlot.add(fitModel(modelBank['soda-bottle'], 2.25, { groundBottom: true, scaleBy: 'y', rotY: -0.3 }));
  }
  if (modelBank['bottle-ketchup']) {
    clearSlot(twistRig.ketchupSlot);
    twistRig.ketchupSlot.add(fitModel(modelBank['bottle-ketchup'], 2.15, { groundBottom: true, scaleBy: 'y', rotY: 0.4 }));
  }

  // 4) PRECISION POUR: bottle-oil (verified HTTP 200 pouring carafe!) + crystal glass
  if (modelBank['bottle-oil']) {
    clearSlot(pourRig.bottleSlot);
    const pourBot = fitModel(modelBank['bottle-oil'], 1.98, { groundBottom: false, scaleBy: 'y' });
    pourRig.bottleSlot.add(pourBot);
  }
  if (modelBank['glass']) {
    clearSlot(pourRig.glassSlot);
    const glassMesh = makeTranslucentGlassClone(modelBank['glass'], 2.02);
    pourRig.glassSlot.add(glassMesh);

    clearSlot(menuShowcase.glassSlot);
    menuShowcase.glassSlot.add(makeTranslucentGlassClone(modelBank['glass'], 1.45));
  }

  // 5) SODA SHAKE: soda-can
  if (modelBank['soda-can']) {
    clearSlot(shakeRig.canSlot);
    const can = fitModel(modelBank['soda-can'], 1.82, { groundBottom: true, scaleBy: 'y' });
    can.position.y = 0.07; // sits cleanly on coaster
    shakeRig.canSlot.add(can);
    shakeRig.canHeight = (can.userData.fittedSize?.y || 1.82) + 0.07;
    shakeRig.foamColumn.position.y = shakeRig.canHeight - 0.08;

    clearSlot(menuShowcase.canSlot);
    menuShowcase.canSlot.add(fitModel(modelBank['soda-can'], 1.4, { groundBottom: true, scaleBy: 'y', rotY: 0.35 }));
  }
}

function mountBackgroundKitchenDecor() {
  clearSlot(kitchenDecorGroup);

  // Dining prep table softly framing the left background of the sunlit kitchen
  if (modelBank['table']) {
    const tbl = fitModel(modelBank['table'], 4.2, { groundBottom: true, rotY: 0.25, castShadow: false });
    tbl.position.set(-8.6, -4.15, -2.1);
    kitchenDecorGroup.add(tbl);
  }

  // Lower floating oak shelf (y = 2.65, z = -3.5)
  const lowerShelfItems = [
    ['cup-tea', -4.6, 0.85, 0.3],
    ['bottle-oil', -3.0, 1.55, -0.2],
    ['waffle', -1.2, 1.05, 0.1],
    ['egg-cooked', 1.1, 0.95, 0.4],
    ['onion', 3.0, 0.85, -0.3],
    ['paprika', 4.5, 0.92, 0.2],
  ];
  for (const [id, xPos, sz, ry] of lowerShelfItems) {
    if (!modelBank[id]) continue;
    const prop = fitModel(modelBank[id], sz, { groundBottom: true, rotY: ry, castShadow: false });
    prop.position.set(xPos, 2.65, -3.5);
    kitchenDecorGroup.add(prop);
  }

  // Upper floating oak shelf (y = 4.45, z = -3.5)
  const upperShelfItems = [
    ['apple', -3.6, 0.78, 0.2],
    ['orange', -2.1, 0.78, -0.4],
    ['lemon', -0.7, 0.72, 0.5],
    ['cup-tea', 1.9, 0.88, -0.3],
    ['bottle-oil', 3.7, 1.55, 0.25],
  ];
  for (const [id, xPos, sz, ry] of upperShelfItems) {
    if (!modelBank[id]) continue;
    const prop = fitModel(modelBank[id], sz, { groundBottom: true, rotY: ry, castShadow: false });
    prop.position.set(xPos, 4.45, -3.5);
    kitchenDecorGroup.add(prop);
  }
}

// ==================== STAGED OPEN-SOURCE ASSET STREAMING ====================
async function loadOpenSourceAssets() {
  const loadPmndrs = (id) => gltfLoader.loadAsync(`${PMNDRS_CDN}/${id}/model.gltf`).then((g) => {
    const b = new THREE.Box3().setFromObject(g.scene);
    const sz = b.getSize(new THREE.Vector3());
    window.__modelDims[id] = { x: +sz.x.toFixed(3), y: +sz.y.toFixed(3), z: +sz.z.toFixed(3) };
    modelBank[id] = g.scene;
    return g.scene;
  }).catch((e) => {
    console.warn('pmndrs load skip:', id, e);
    return null;
  });

  const loadTex = (url, repX, repY, srgb) => texLoader.loadAsync(url).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }).catch(() => null);

  // Stage 1: ALL Hero 3D models for all 5 microgames + fast Poly Haven counter & brick PBR maps!
  const heroIds = [
    'frying-pan', 'pancakes',
    'cutting-board-japanese', 'cooking-knife-chopping', 'carrot', 'tomato', 'broccoli',
    'soda-bottle', 'bottle-ketchup',
    'bottle-oil', 'glass',
    'soda-can',
  ];

  await Promise.all([
    ...heroIds.map((id) => loadPmndrs(id).then(() => mountAllMicrogameModels())),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_table_001/wood_table_001_diff_1k.jpg`, 3, 1.5, true).then((t) => {
      if (t) { kitchenMats.counter.map = t; kitchenMats.counter.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_table_001/wood_table_001_nor_gl_1k.jpg`, 3, 1.5, false).then((t) => {
      if (t) { kitchenMats.counter.normalMap = t; kitchenMats.counter.normalScale = new THREE.Vector2(0.5, 0.5); kitchenMats.counter.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/brick_wall_001/brick_wall_001_diffuse_1k.jpg`, 4.5, 2.2, true).then((t) => {
      if (t) { kitchenMats.backsplash.map = t; kitchenMats.backsplash.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/brick_wall_001/brick_wall_001_nor_gl_1k.jpg`, 4.5, 2.2, false).then((t) => {
      if (t) { kitchenMats.backsplash.normalMap = t; kitchenMats.backsplash.normalScale = new THREE.Vector2(0.75, 0.75); kitchenMats.backsplash.needsUpdate = true; }
    }),
  ]);

  if (partyLoading) partyLoading.hidden = true;

  // Stage 2 (after Stage 1 finishes): Upgrade to wooden_lounge HDRI IBL + shelf wood PBR + kitchen shelf decor!
  new HDRLoader()
    .setCrossOrigin('anonymous')
    .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/wooden_lounge_1k.hdr`)
    .then((hdrTex) => {
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      const envTex = pmrem.fromEquirectangular(hdrTex).texture;
      scene.environment = envTex;
      scene.environmentIntensity = 0.88;
      hdrTex.dispose();
    })
    .catch(() => {});

  const decorIds = ['table', 'cup-tea', 'waffle', 'egg-cooked', 'onion', 'paprika', 'apple', 'orange', 'lemon'];
  Promise.all([
    ...decorIds.map((id) => loadPmndrs(id).then(() => mountBackgroundKitchenDecor())),
    loadTex(`${PH_CDN}/Textures/jpg/1k/fine_grained_wood/fine_grained_wood_col_1k.jpg`, 3, 1, true).then((t) => {
      if (t) { kitchenMats.shelf.map = t; kitchenMats.shelf.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/fine_grained_wood/fine_grained_wood_nor_gl_1k.jpg`, 3, 1, false).then((t) => {
      if (t) { kitchenMats.shelf.normalMap = t; kitchenMats.shelf.normalScale = new THREE.Vector2(0.5, 0.5); kitchenMats.shelf.needsUpdate = true; }
    }),
  ]);
}
loadOpenSourceAssets();

// ==================== KEYBOARD & MOUSE FALLBACKS (100% PRESERVED) ====================
window.addEventListener('keydown', (e) => {
  if (!e.repeat) {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'KeyW' || e.code === 'KeyS') {
      if (appState === 'playing') e.preventDefault();
      actionJustPressed = true;
      kbShakePulse = Math.min(4.2, kbShakePulse + 1.45);
    }
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
      kbTwistPulse = Math.min(620, kbTwistPulse + (kbLastTwistKey !== 'L' ? 320 : 120));
      kbLastTwistKey = 'L';
      kbShakePulse = Math.min(4.2, kbShakePulse + 1.1);
    }
    if (e.code === 'KeyD' || e.code === 'ArrowRight') {
      kbTwistPulse = Math.min(620, kbTwistPulse + (kbLastTwistKey !== 'R' ? 320 : 120));
      kbLastTwistKey = 'R';
      kbShakePulse = Math.min(4.2, kbShakePulse + 1.1);
    }
  }
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

glCanvas.addEventListener('pointerdown', () => {
  if (appState !== 'playing') return;
  shell.sfx.ensure();
  mouseDown = true;
  actionJustPressed = true;
  kbShakePulse = Math.min(4.2, kbShakePulse + 1.45);
});
window.addEventListener('pointerup', () => {
  mouseDown = false;
  lastMousePos = null;
  lastMouseAngle = null;
});
window.addEventListener('pointermove', (e) => {
  if (appState !== 'playing') return;
  const cx = viewW * 0.5;
  const cy = viewH * 0.55;
  const ang = Math.atan2(e.clientY - cy, e.clientX - cx);
  if (lastMouseAngle !== null) {
    let da = ang - lastMouseAngle;
    if (da > Math.PI) da -= Math.PI * 2;
    if (da < -Math.PI) da += Math.PI * 2;
    mouseSpinAccum = Math.min(680, mouseSpinAccum + Math.abs(da) * 320);
  }
  lastMouseAngle = ang;

  if (lastMousePos !== null) {
    const dist = Math.hypot(e.clientX - lastMousePos.x, e.clientY - lastMousePos.y);
    mouseShakeAccum = Math.min(4.8, mouseShakeAccum + dist * 0.032);
  }
  lastMousePos = { x: e.clientX, y: e.clientY };
});

// ==================== UI BUTTONS & SESSION FLOW (100% PRESERVED) ====================
btnStartParty.addEventListener('click', () => {
  shell.sfx.ensure();
  startSession(null);
});
btnReplayParty.addEventListener('click', () => startSession(null));
btnBackMenu.addEventListener('click', () => openMenu());
btnGoMenu.addEventListener('click', () => openMenu());

document.querySelectorAll('.practice-card').forEach((card) => {
  card.addEventListener('click', () => {
    shell.sfx.ensure();
    startSession(Number(card.dataset.game) || 0);
  });
});

function setAppState(next) {
  appState = next;
  document.body.dataset.appState = appState;
  document.body.dataset.gameId = currentGame.id;
}

function openMenu() {
  setAppState('menu');
  hudLeft.hidden = true;
  hudRight.hidden = true;
  gameoverOverlay.hidden = true;
  startOverlay.hidden = false;
}

function startSession(practiceIdx) {
  practiceIndex = practiceIdx;
  lives = 4;
  wins = 0;
  speedMult = 1.0;
  lastGameIdx = -1;

  startOverlay.hidden = true;
  gameoverOverlay.hidden = true;
  hudLeft.hidden = false;
  hudRight.hidden = false;
  hudModeTag.textContent = practiceIndex === null
    ? '🎉 派对连战'
    : `🎯 单关特训 · ${MICROGAMES[practiceIndex].title}`;

  updatePartyHud();
  queueNextMicrogame(false);
}

function updatePartyHud() {
  hudHearts.textContent = practiceIndex === null
    ? '❤️'.repeat(Math.max(0, lives)) + '🖤'.repeat(Math.max(0, 4 - lives))
    : '♾️ 练习模式';
  hudWins.textContent = String(wins);
  hudSpeed.textContent = `${speedMult.toFixed(2)}x`;
  hudBest.textContent = String(bestWins);
}

function pickNextGame() {
  if (practiceIndex !== null) return MICROGAMES[practiceIndex];
  let idx = Math.floor(Math.random() * MICROGAMES.length);
  if (idx === lastGameIdx) idx = (idx + 1 + Math.floor(Math.random() * (MICROGAMES.length - 1))) % MICROGAMES.length;
  lastGameIdx = idx;
  return MICROGAMES[idx];
}

function resetChopSlices3D() {
  while (chopRig.slicesGroup.children.length > 0) {
    chopRig.slicesGroup.remove(chopRig.slicesGroup.children[0]);
  }
  chopRig.sliceMeshes = [];
}

function queueNextMicrogame(triggerSpeedUp) {
  if (triggerSpeedUp) {
    setAppState('speedup');
    phaseTimer = 1.45;
    shell.sfx.fanfare();
    return;
  }
  currentGame = pickNextGame();
  gameState = currentGame.init();
  resetChopSlices3D();
  stageDuration = Math.max(3.6, currentGame.duration / speedMult);
  setAppState('banner');
  phaseTimer = Math.max(0.95, 1.35 / Math.sqrt(speedMult));
  lastOutcome = null;
  lastTickSec = 99;
  kbTwistPulse = 0;
  kbShakePulse = 0;
  mouseSpinAccum = 0;
  mouseShakeAccum = 0;
  actionJustPressed = false;
  shell.sfx.tone({ freq: 520 * speedMult, endFreq: 780 * speedMult, duration: 0.16, type: 'triangle', gain: 0.18 });
}

function finishMicrogame(outcome) {
  lastOutcome = outcome;
  setAppState('outcome');
  phaseTimer = 1.15;

  if (outcome === 'win') {
    wins++;
    if (practiceIndex === null && wins > bestWins) {
      bestWins = wins;
      try { localStorage.setItem('vs_microgames_best', String(bestWins)); } catch {}
    }
    shell.sfx.chime(6);
  } else {
    if (practiceIndex === null) lives--;
    shell.sfx.fail();
  }
  updatePartyHud();
}

function showPartyGameOver() {
  setAppState('gameover');
  shell.sfx.fail();
  goKicker.textContent = wins >= 15 ? 'ULTIMATE PARTY LEGEND!' : wins >= 8 ? 'SUPER MOTION STAR!' : 'PARTY OVER!';
  goTitle.textContent = wins >= 10 ? '体感派对天王！' : '派对挑战结束！';
  goScore.textContent = `${wins} 关`;
  goSummary.textContent = `本次连续攻克 ${wins} 个高能微游戏 · 最高节奏 ${speedMult.toFixed(2)}x · 历史纪录 ${bestWins} 关`;
  gameoverOverlay.hidden = false;
}

function buildInputSnapshot(dt) {
  kbTwistPulse = Math.max(0, kbTwistPulse - dt * 520);
  kbShakePulse = Math.max(0, kbShakePulse - dt * 3.8);
  mouseSpinAccum = Math.max(0, mouseSpinAccum - dt * 520);
  mouseShakeAccum = Math.max(0, mouseShakeAccum - dt * 4.2);

  let roll = imuActive ? imuRoll : 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) roll = -0.85;
  if (keys.has('ArrowRight') || keys.has('KeyD')) roll = 0.85;

  let pitch = imuActive ? imuPitch : 0;
  if (keys.has('ArrowUp') || keys.has('KeyW')) pitch = 0.8;
  if (keys.has('ArrowDown') || keys.has('KeyS')) pitch = -0.8;

  // Consume 100 Hz latched peaks so crisp wrist flicks never drop between 60 Hz frames!
  const frameGyroMag = Math.max(imuGyroMag, imuPeakGyroMag);
  const frameLinMag = Math.max(imuLinMag, imuPeakLinMag);
  const frameLinY = Math.max(imuLinAccel[1], imuPeakLinY);
  const frameSpin = Math.max(
    Math.abs(imuGyro[1]) + Math.abs(imuGyro[2]) * 0.85 + Math.abs(imuGyro[0]) * 0.45,
    imuPeakSpin
  );
  imuPeakGyroMag = 0;
  imuPeakLinMag = 0;
  imuPeakLinY = 0;
  imuPeakSpin = 0;

  const upFlick = imuActive && (frameGyroMag > 155 || frameLinY > 0.55 || frameLinMag > 0.72);
  const downChop = imuActive && (frameGyroMag > 145 || frameLinMag > 0.60);
  const imuSpin = imuActive ? frameSpin : 0;
  const twistPower = Math.max(imuSpin, kbTwistPulse, mouseSpinAccum);
  const holdAction = imuPrimaryHeld || keys.has('Space') || keys.has('KeyD') || keys.has('ArrowRight') || mouseDown;
  const imuShake = imuActive ? (frameLinMag * 2.4 + frameGyroMag / 130) : 0;
  const shakeEnergy = Math.max(imuShake > 1.05 ? imuShake : 0, kbShakePulse, mouseShakeAccum);

  const snap = {
    imuActive,
    roll,
    pitch,
    upFlick,
    downChop,
    twistPower,
    holdAction,
    shakeEnergy,
    actionJustPressed,
  };
  actionJustPressed = false;
  return snap;
}

function drainGameFxQueue() {
  if (!gameState || !gameState.fxQueue || gameState.fxQueue.length === 0) return;
  while (gameState.fxQueue.length > 0) {
    const ev = gameState.fxQueue.shift();
    spawn3DBurst(ev.kind, ev.x, ev.y, ev.z, ev.color, ev.count);
  }
}

function step(dt, wallDt = dt) {
  totalTime += dt;
  step3DParticles(dt);
  document.body.dataset.appState = appState;
  document.body.dataset.gameId = currentGame.id;

  if (appState === 'menu' || appState === 'gameover') return;

  if (appState === 'speedup') {
    phaseTimer -= wallDt;
    if (phaseTimer <= 0) queueNextMicrogame(false);
    return;
  }

  if (appState === 'banner') {
    phaseTimer -= wallDt;
    if (phaseTimer <= 0) {
      appState = 'playing';
      phaseTimer = stageDuration;
      lastTickSec = Math.ceil(stageDuration);
      document.body.dataset.appState = appState;
    }
    return;
  }

  if (appState === 'playing') {
    phaseTimer -= dt;
    const secCeil = Math.ceil(phaseTimer);
    if (secCeil < lastTickSec && secCeil <= 3 && secCeil >= 1) {
      lastTickSec = secCeil;
      shell.sfx.tone({ freq: 720 + (3 - secCeil) * 140, duration: 0.06, type: 'square', gain: 0.08 });
    }

    const input = buildInputSnapshot(dt);
    const res = currentGame.update(gameState, dt, input, shell.sfx);
    drainGameFxQueue();
    if (res === 'win' || res === 'lose') {
      finishMicrogame(res);
      return;
    }

    if (phaseTimer <= 0) {
      const timeoutOutcome = currentGame.onTimeout ? currentGame.onTimeout(gameState) : 'lose';
      finishMicrogame(timeoutOutcome);
    }
    return;
  }

  if (appState === 'outcome') {
    const idleSnap = {
      imuActive: false, roll: 0, pitch: 0, upFlick: false, downChop: false,
      twistPower: 0, holdAction: false, shakeEnergy: 0, actionJustPressed: false,
    };
    currentGame.update(gameState, dt * 0.6, idleSnap, shell.sfx);
    drainGameFxQueue();

    phaseTimer -= wallDt;
    if (phaseTimer <= 0) {
      if (practiceIndex === null && lives <= 0) {
        showPartyGameOver();
        return;
      }
      if (practiceIndex === null && lastOutcome === 'win' && wins > 0 && wins % 5 === 0) {
        speedMult = Math.min(1.75, +(speedMult + 0.15).toFixed(2));
        updatePartyHud();
        queueNextMicrogame(true);
      } else {
        queueNextMicrogame(false);
      }
    }
  }
}

// ==================== SYNC ACTIVE 3D MICROGAME STAGE ====================
const CAM_PRESETS = {
  menu:    { pos: [0.0, 3.35, 7.6], look: [0.0, 1.15, -0.3] },
  pancake: { pos: [0.0, 2.75, 6.9], look: [0.0, 1.55, 0.0] },
  chop:    { pos: [0.25, 3.2, 5.1], look: [0.15, 0.72, 0.05] },
  twist:   { pos: [0.0, 2.55, 5.75], look: [0.0, 1.72, 0.0] },
  pour:    { pos: [-0.1, 2.45, 5.85], look: [-0.1, 1.48, 0.1] },
  shake:   { pos: [0.0, 2.65, 6.35], look: [0.0, 1.65, 0.0] },
};

function sync3DStage(dt) {
  const activeKey = (appState === 'menu' || appState === 'gameover' || appState === 'speedup')
    ? 'menu'
    : currentGame.id;

  for (const [key, grp] of Object.entries(stageGroups)) {
    grp.visible = key === activeKey;
  }

  // Smooth camera framing per microgame
  const preset = CAM_PRESETS[activeKey] || CAM_PRESETS.menu;
  const aspect = viewW / Math.max(1, viewH);
  const aspectPull = aspect < 1.35 ? 1.35 / aspect : 1.0;
  camPosTarget.set(preset.pos[0], preset.pos[1] * aspectPull, preset.pos[2] * aspectPull);
  camLookTarget.set(preset.look[0], preset.look[1], preset.look[2]);

  const camLerp = 1 - Math.exp(-8 * dt);
  camera.position.lerp(camPosTarget, camLerp);
  camLookCurr.lerp(camLookTarget, camLerp);

  // Subtle ambient pendant sway
  pendantLight.intensity = 13.5 + Math.sin(totalTime * 3.1) * 0.8;

  if (activeKey === 'menu') {
    camera.position.x += Math.sin(totalTime * 0.45) * 0.35;
    menuShowcase.bottleSlot.rotation.y = Math.sin(totalTime * 0.8) * 0.25;
    menuShowcase.canSlot.rotation.y = totalTime * 0.5;
    camera.lookAt(camLookCurr);
    return;
  }

  const s = gameState;

  if (activeKey === 'pancake') {
    // Flickering blue/amber stove burner flames
    for (let i = 0; i < pancakeRig.flames.length; i++) {
      const f = pancakeRig.flames[i];
      const sc = 0.78 + Math.sin(totalTime * 22 + i * 1.4) * 0.28;
      f.scale.set(1, sc, 1);
    }

    const panX3 = s.panX * 2.2;
    const panY3 = 0.34 + s.panLift * 0.024;
    pancakeRig.panPivot.position.set(panX3, panY3, 0);
    pancakeRig.panPivot.rotation.set(0, 0, -s.panTilt);

    const cakeX3 = s.cakeX * 2.2;
    const cakeY3 = Math.max(-1.2, 0.66 + (s.phase === 'ready' ? s.panLift * 0.024 : 0) + s.cakeY * 0.0092);
    pancakeRig.cakePivot.position.set(cakeX3, cakeY3, 0);
    if (s.phase === 'ready') {
      pancakeRig.cakePivot.rotation.set(0, 0, -s.panTilt);
    } else if (s.phase === 'air') {
      pancakeRig.cakePivot.rotation.set(s.cakeRot, Math.sin(s.cakeRot) * 0.2, -s.panTilt * 0.25);
    } else if (s.phase === 'caught') {
      pancakeRig.cakePivot.rotation.set(Math.PI, 0, -s.panTilt);
    } else {
      pancakeRig.cakePivot.rotation.set(s.cakeRot + totalTime * 5, 0, 0.4);
    }

    const ok = Math.abs(s.panTilt) < 0.34;
    pancakeRig.levelRingMat.color.setHex(ok ? 0x34f5a8 : 0xf87171);
    pancakeRig.levelRingMat.opacity = s.phase === 'air' ? 0.65 : 0;
  } else if (activeKey === 'chop') {
    const sh = s.boardShake > 0.2 ? (Math.random() - 0.5) * s.boardShake * 0.015 : 0;
    chopRig.boardGroup.position.set(sh, 0, sh * 0.6);

    // Remaining 3D carrot slides & shortens crisply at the chop line
    const remain = Math.max(0, 1 - s.cuts / s.targetCuts);
    chopRig.carrotPivot.visible = remain > 0.01;
    if (remain > 0.01) {
      chopRig.carrotPivot.scale.set(remain, 1, 1);
      chopRig.carrotPivot.position.set(0.22 * (1 - remain), 0, 0);
    }

    // Gleaming 3D Japanese chef knife slamming straight down across the carrot!
    const knifeH = 1.24 - s.knifeY * 0.72;
    chopRig.knifePivot.position.set(0.62, knifeH, 0.22);
    chopRig.knifePivot.rotation.set(0, 0, 0.22 - s.knifeY * 0.34);

    // Sync real 3D popped carrot medallions!
    while (chopRig.sliceMeshes.length < s.slices.length) {
      const m = makeCarrotSlice3D();
      chopRig.slicesGroup.add(m);
      chopRig.sliceMeshes.push(m);
    }
    for (let i = 0; i < s.slices.length; i++) {
      const sl = s.slices[i];
      const m = chopRig.sliceMeshes[i];
      m.position.set(sl.x, sl.y, sl.z);
      m.rotation.set(sl.rot, sl.rot * 0.6, sl.rot * 0.4);
    }
  } else if (activeKey === 'twist') {
    const wobble = s.popped ? 0 : Math.sin(s.angle * 0.9) * 0.045;
    twistRig.bottlePivot.rotation.set(0, 0, wobble);

    // Rising, spinning ribbed 3D cap on top of soda bottle!
    const rise = (s.progress / 100) * 0.46;
    twistRig.capPivot.position.set(0, twistRig.capBaseY + rise + s.capY, 0);
    if (s.popped) {
      twistRig.capPivot.rotation.set(s.capRot, s.angle * 3.5, s.capRot * 0.7);
    } else {
      twistRig.capPivot.rotation.set(0, s.angle * 3.5, wobble);
    }

    twistRig.progressHalo.rotation.z = totalTime * 2.2 + s.angle;
    const haloScale = 1 + (s.progress / 100) * 0.16;
    twistRig.progressHalo.scale.setScalar(haloScale);

    for (const b of twistRig.fizzBubbles) {
      b.userData.y += b.userData.spd * dt * (1 + s.progress * 0.03);
      if (b.userData.y > twistRig.capBaseY) b.userData.y = 0.25;
      b.position.y = b.userData.y;
    }
  } else if (activeKey === 'pour') {
    // Tilt 3D bottle smoothly clockwise over crystal glass rim
    pourRig.bottlePivot.rotation.set(0, 0, -s.pitcherTilt * 1.38);
    pourRig.bottlePivot.position.set(-1.38 + s.pitcherTilt * 0.42, 2.28 - s.pitcherTilt * 0.12, 0.15);

    const clampedLv = Math.max(0.02, Math.min(1.04, s.level));
    const liqH = clampedLv * 1.82;
    pourRig.liquidMesh.scale.set(1, liqH, 1);
    pourRig.meniscusMesh.position.y = 0.11 + liqH + 0.01 + Math.sin(totalTime * 14) * (s.pouring ? 0.015 : 0.003);

    // Shimmering 3D liquid stream from bottle mouth into rising liquid surface!
    pourRig.streamMesh.visible = s.pouring;
    if (s.pouring) {
      const pulse = 0.8 + s.pitcherTilt * 0.45 + Math.sin(totalTime * 28) * 0.09;
      pourRig.streamMesh.scale.set(pulse, 1, pulse);
    }
  } else if (activeKey === 'shake') {
    // Violent high-frequency 3D rattling of the soda can!
    const amp = (0.04 + s.pressure * 0.0024) * s.jiggle;
    const sx = (Math.random() - 0.5) * amp * 2;
    const sy = (Math.random() - 0.5) * amp * 2.4;
    const sz = (Math.random() - 0.5) * amp * 1.6;
    const swell = 1 + (s.pressure / 100) * 0.15;

    shakeRig.canPivot.position.set(sx, Math.max(0, sy), sz);
    shakeRig.canPivot.rotation.set(
      (Math.random() - 0.5) * 0.22 * s.jiggle,
      0,
      (Math.random() - 0.5) * 0.28 * s.jiggle
    );
    shakeRig.canPivot.scale.set(swell, 1 + (s.pressure / 100) * 0.08, swell);

    // Pulsing pressure heat rings around base
    for (let i = 0; i < shakeRig.heatRings.length; i++) {
      const hr = shakeRig.heatRings[i];
      if (s.pressure > 15 && !s.blasted) {
        const pFrac = ((totalTime * 2.8 + i * 0.33) % 1);
        hr.mesh.scale.setScalar(0.95 + pFrac * (0.9 + s.pressure * 0.012));
        hr.mat.opacity = (1 - pFrac) * (s.pressure / 100) * 0.85;
      } else {
        hr.mat.opacity = 0;
      }
    }

    // 3D Fizz Foam Eruption Geyser!
    shakeRig.foamColumn.visible = s.blasted;
    shakeRig.popTab.visible = s.blasted;
    if (s.blasted) {
      const fh = Math.max(0.2, s.foamH);
      shakeRig.foamColumn.scale.set(1 + Math.sin(totalTime * 30) * 0.1, fh, 1 + Math.cos(totalTime * 30) * 0.1);
      shakeRig.popTab.position.set(0, shakeRig.canHeight + s.corkY, 0);
      shakeRig.popTab.rotation.set(totalTime * 18, totalTime * 12, 0);
      for (let i = 0; i < shakeRig.foamBlobs.length; i++) {
        const b = shakeRig.foamBlobs[i];
        b.visible = true;
        const t = ((totalTime * 2.6 + b.userData.phase) % 1);
        const hPos = shakeRig.canHeight + t * fh;
        const spread = b.userData.rad * (0.6 + t * 2.4);
        b.position.set(
          Math.cos(b.userData.ang + totalTime * 4) * spread,
          hPos,
          Math.sin(b.userData.ang + totalTime * 4) * spread
        );
        b.scale.setScalar(0.55 + t * 1.15);
      }
    } else {
      for (const b of shakeRig.foamBlobs) b.visible = false;
    }

    if (s.jiggle > 0.25) {
      camera.position.x += (Math.random() - 0.5) * amp * 0.45;
      camera.position.y += (Math.random() - 0.5) * amp * 0.45;
    }
  }

  camera.lookAt(camLookCurr);
}

// ==================== 2D WARIOWARE HUD CANVAS OVERLAYS ====================
function drawBombFuseBar() {
  const frac = Math.max(0, Math.min(1, phaseTimer / stageDuration));
  const barW = Math.min(620, viewW - 80);
  const x0 = (viewW - barW) * 0.5;
  const y0 = viewH - 64;

  hctx.save();
  hctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
  hctx.beginPath();
  hctx.roundRect(x0 - 6, y0 - 8, barW + 12, 16, 8);
  hctx.fill();

  const col = frac < 0.28 ? '#f87171' : frac < 0.55 ? '#facc15' : '#34f5a8';
  hctx.fillStyle = col;
  hctx.beginPath();
  hctx.roundRect(x0, y0 - 4, barW * frac, 8, 4);
  hctx.fill();

  hctx.font = '24px sans-serif';
  hctx.textAlign = 'center';
  hctx.textBaseline = 'middle';
  hctx.fillText('💣', x0 - 18, y0);

  const sparkX = x0 + barW * frac;
  const sparkR = 8 + Math.sin(totalTime * 38) * 3;
  const glow = hctx.createRadialGradient(sparkX, y0, 1, sparkX, y0, sparkR * 2.8);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
  glow.addColorStop(0.4, 'rgba(250, 204, 21, 0.85)');
  glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
  hctx.fillStyle = glow;
  hctx.beginPath();
  hctx.arc(sparkX, y0, sparkR * 2.8, 0, Math.PI * 2);
  hctx.fill();

  // Crisp bottom instruction pill
  const hintTxt = imuActive ? currentGame.imuHint : currentGame.kbHint;
  hctx.font = '700 13px sans-serif';
  const tw = hctx.measureText(hintTxt).width;
  hctx.fillStyle = 'rgba(9, 13, 22, 0.72)';
  hctx.beginPath();
  hctx.roundRect(viewW * 0.5 - tw * 0.5 - 14, y0 - 34, tw + 28, 22, 11);
  hctx.fill();
  hctx.fillStyle = '#f8fafc';
  hctx.fillText(hintTxt, viewW * 0.5, y0 - 23);
  hctx.restore();
}

function drawComicBanner() {
  // Translucent vignette over live 3D kitchen preview!
  hctx.save();
  hctx.fillStyle = 'rgba(12, 8, 20, 0.48)';
  hctx.fillRect(0, 0, viewW, viewH);

  const cx = viewW * 0.5;
  const cy = viewH * 0.5;
  const pop = 1 + Math.sin(Math.min(1, phaseTimer * 4) * Math.PI) * 0.08;

  hctx.translate(cx, cy);
  hctx.scale(pop, pop);
  hctx.rotate(-0.055);

  hctx.fillStyle = currentGame.accent;
  hctx.strokeStyle = '#ffffff';
  hctx.lineWidth = 6;
  hctx.beginPath();
  hctx.roundRect(-290, -112, 580, 224, 26);
  hctx.fill();
  hctx.stroke();

  hctx.textAlign = 'center';
  hctx.textBaseline = 'middle';
  hctx.font = '56px sans-serif';
  hctx.fillText(currentGame.badge, 0, -60);

  hctx.font = '900 44px sans-serif';
  hctx.fillStyle = '#ffffff';
  hctx.strokeStyle = '#090d16';
  hctx.lineWidth = 8;
  hctx.strokeText(currentGame.verb, 0, 6);
  hctx.fillText(currentGame.verb, 0, 6);

  hctx.fillStyle = 'rgba(9, 13, 22, 0.86)';
  hctx.beginPath();
  hctx.roundRect(-260, 46, 520, 52, 14);
  hctx.fill();

  hctx.font = '700 13px sans-serif';
  hctx.fillStyle = '#fde047';
  hctx.fillText(currentGame.imuHint, 0, 63);
  hctx.fillStyle = '#e2e8f0';
  hctx.fillText(currentGame.kbHint, 0, 83);
  hctx.restore();
}

function drawSpeedUpBanner() {
  hctx.save();
  hctx.fillStyle = 'rgba(30, 8, 42, 0.58)';
  hctx.fillRect(0, 0, viewW, viewH);

  const cx = viewW * 0.5;
  const cy = viewH * 0.5;
  const pulse = 1 + Math.sin(totalTime * 24) * 0.06;

  hctx.translate(cx, cy);
  hctx.scale(pulse, pulse);
  hctx.rotate(-0.05);

  hctx.fillStyle = '#facc15';
  hctx.strokeStyle = '#ffffff';
  hctx.lineWidth = 7;
  hctx.beginPath();
  hctx.roundRect(-270, -86, 540, 172, 24);
  hctx.fill();
  hctx.stroke();

  hctx.textAlign = 'center';
  hctx.textBaseline = 'middle';
  hctx.font = '900 54px sans-serif';
  hctx.fillStyle = '#0f172a';
  hctx.fillText('⚡ SPEED UP!!', 0, -14);

  hctx.font = '900 24px sans-serif';
  hctx.fillStyle = '#dc2626';
  hctx.fillText(`节奏飙升至 ${speedMult.toFixed(2)}x 速度！`, 0, 42);
  hctx.restore();
}

function drawOutcomeStamp() {
  const cx = viewW * 0.5;
  const cy = viewH * 0.44;
  const win = lastOutcome === 'win';

  hctx.save();
  hctx.translate(cx, cy);
  hctx.rotate(win ? -0.065 : 0.065);

  hctx.fillStyle = win ? 'rgba(16, 185, 129, 0.94)' : 'rgba(239, 68, 68, 0.94)';
  hctx.strokeStyle = '#ffffff';
  hctx.lineWidth = 6;
  hctx.beginPath();
  hctx.roundRect(-210, -64, 420, 128, 22);
  hctx.fill();
  hctx.stroke();

  hctx.textAlign = 'center';
  hctx.textBaseline = 'middle';
  hctx.font = '900 44px sans-serif';
  hctx.fillStyle = '#ffffff';
  hctx.fillText(win ? '✨ CLEAR! 过关!' : '💥 MISS! 失误!', 0, -8);

  hctx.font = '800 16px sans-serif';
  hctx.fillStyle = '#fef9c3';
  hctx.fillText(
    win ? `连胜 ${wins} 关！下一关马上开始…` : (practiceIndex === null ? `剩余红心 ${Math.max(0, lives)} ❤️` : '再试一次！'),
    0,
    36
  );
  hctx.restore();
}

function renderHud2D() {
  hctx.clearRect(0, 0, viewW, viewH);

  if (appState === 'menu' || appState === 'gameover') return;
  if (appState === 'speedup') {
    drawSpeedUpBanner();
    return;
  }
  if (appState === 'banner') {
    drawComicBanner();
    return;
  }

  if (currentGame.drawHud) {
    currentGame.drawHud(gameState, hctx, viewW, viewH);
  }
  if (appState === 'playing') {
    drawBombFuseBar();
  } else if (appState === 'outcome') {
    drawOutcomeStamp();
  }
}

// ==================== MAIN RAF LOOP ====================
let lastNow = performance.now();
function loop(now) {
  const wallDt = Math.min(0.25, Math.max(0.001, (now - lastNow) / 1000));
  const dt = Math.min(0.05, wallDt);
  lastNow = now;
  step(dt, wallDt);
  sync3DStage(dt);
  renderer.render(scene, camera);
  renderHud2D();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
