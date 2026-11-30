// 3D 重力迷宫滚球 (Tilt Labyrinth 3D PBR — Handcrafted Mahogany/Oak Mechanical Tabletop)
// Powered by Three.js 0.187.0 + Poly Haven CC0 HDRI (billiard_hall) & PBR wood maps
// (wood_table_001, dark_wooden_planks, fine_grained_wood) + Poly Haven CC0 Lantern_01 / brass_diya_lantern

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { VoiceStickGameShell } from '../shared/game-shell.js';
import { BOARD_W, BOARD_H, BALL_R, LEVELS } from './levels.js';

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

// ==================== DOM ELEMENTS (100% PRESERVED) ====================
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const mazeLoading = document.getElementById('maze-loading');

const startOverlay = document.getElementById('start-overlay');
const resultOverlay = document.getElementById('result-overlay');
const hudLeft = document.getElementById('hud-left');
const hudRight = document.getElementById('hud-right');
const hudLevel = document.getElementById('hud-level');
const hudLevelName = document.getElementById('hud-level-name');
const hudTime = document.getElementById('hud-time');
const hudStars = document.getElementById('hud-stars');
const hudFalls = document.getElementById('hud-falls');
const tiltDot = document.getElementById('tilt-dot');
const hopFill = document.getElementById('hop-fill');
const brakeStateEl = document.getElementById('brake-state');
const levelChipsEl = document.getElementById('level-chips');
const btnStart = document.getElementById('btn-start');
const btnInvertY = document.getElementById('btn-invert-y');
const btnLevelMenu = document.getElementById('btn-level-menu');
const btnNext = document.getElementById('btn-next');
const btnReplay = document.getElementById('btn-replay');
const btnSelectAgain = document.getElementById('btn-select-again');
const resultKicker = document.getElementById('result-kicker');
const resultTitle = document.getElementById('result-title');
const resultStarsEl = document.getElementById('result-stars');
const resultSummary = document.getElementById('result-summary');
const resultStats = document.getElementById('result-stats');

// ==================== BOARD 3D COORDINATE CONSTANTS ====================
const S = 0.02; // 1000 x 640 -> 20.0 x 12.8 world units
const BW = BOARD_W * S; // 20.0
const BH = BOARD_H * S; // 12.8
const BALL_R_3D = BALL_R * S; // 0.36
const FLOOR_THICK = 0.44;
const WALL_H = 0.80;
const FRAME_H = 0.96;
const MAX_TILT_RAD = 0.205; // ~11.8 deg genuine 3D mechanical board tilt

const bx = (x) => (x - BOARD_W * 0.5) * S;
const bz = (y) => (y - BOARD_H * 0.5) * S;
const br = (r) => r * S;

// ==================== GAME STATE & PHYSICS (PRESERVED) ====================
const bestStars = new Array(LEVELS.length).fill(0);
const bestTimes = new Array(LEVELS.length).fill(null);

let selectedLevelIdx = 0;
let invertPitch = false;
let imuActive = false;
let imuRoll = 0;
let imuPitch = 0;
let imuBrake = false;
const keys = new Set();

let mode = 'menu'; // 'menu' | 'playing' | 'falling' | 'cleared'
let level = LEVELS[0];
let levelTime = 0;
let totalTime = 0;
let falls = 0;
let shakeTime = 0;
let shakeAmp = 0;
let flashAlpha = 0;
let flashColor = '#facc15';

const ball = {
  x: 92,
  y: 92,
  vx: 0,
  vy: 0,
  z: 0,
  vz: 0,
  spinX: 0,
  spinY: 0,
  hopCooldown: 0,
  fallProgress: 0,
  fallHole: null,
  goalPull: 0,
};

const tilt = { x: 0, y: 0 };

let runtimeStars = [];
let bumperPulse = [];
let floatTexts = [];
let lastWallSfx = 0;
let lastBoostSfx = 0;

// Connect unified VoiceStick shell
const shell = new VoiceStickGameShell({
  title: '重力迷宫滚球',
  subtitle: 'TILT LABYRINTH 3D PBR',
  roles: ['racket'],
  accent: '#eab308',
  controlsHint: 'StickS3 倾斜控球 · 语音键小跳 · 侧键急刹 | 键盘 WASD/方向键 · Space 小跳 · Shift 急刹 · R 校准',
  onSample: (_sample, _role, tracker) => {
    imuActive = true;
    imuRoll = tracker.roll;
    imuPitch = tracker.pitch;
  },
  onButton: ({ button, action }) => {
    if (button === 'primary' && action === 'down') {
      if (mode === 'playing') triggerHop();
    } else if (button === 'secondary') {
      imuBrake = action === 'down';
    }
  },
});

// ==================== THREE.JS PBR RENDERER & SCENE ====================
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
renderer.toneMappingExposure = 1.2;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1f140d);
scene.fog = new THREE.FogExp2(0x180f0a, 0.009);

const camera = new THREE.PerspectiveCamera(38, viewW / viewH, 0.2, 180);
scene.add(camera);

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
// Instant studio reflection environment on Frame 1 so mirror-chrome steel ball & gold stars shine immediately!
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

// Warm Parlor & Studio Lighting (looks rich from Frame 1 even before HDRI finishes!)
const hemiLight = new THREE.HemisphereLight(0xfff5e4, 0x4b2f1d, 1.2);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff5e2, 3.0);
keyLight.position.set(7.5, 23, 11.5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.near = 4;
keyLight.shadow.camera.far = 52;
keyLight.shadow.camera.left = -15;
keyLight.shadow.camera.right = 15;
keyLight.shadow.camera.top = 12;
keyLight.shadow.camera.bottom = -12;
keyLight.shadow.bias = -0.0006;
keyLight.shadow.normalBias = 0.02;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0xdbeafe, 1.25);
rimLight.position.set(-14, 12, -12);
scene.add(rimLight);

const lanternLightL = new THREE.PointLight(0xffb454, 18, 28, 1.7);
lanternLightL.position.set(-12.2, 2.2, -8.2);
scene.add(lanternLightL);

const lanternLightR = new THREE.PointLight(0xffb454, 18, 28, 1.7);
lanternLightR.position.set(12.2, 2.2, -8.2);
scene.add(lanternLightR);

function updateCameraFraming() {
  const aspect = viewW / Math.max(1, viewH);
  // Generous framing showing all 4 brass mahogany corners, gimbal pedestals, control knobs & parlor lanterns
  const distScale = aspect < 1.55 ? 1.55 / aspect : 1.0;
  camera.position.set(0, 20.6 * distScale, 14.5 * distScale);
  camera.lookAt(0, -0.45, 0.25);
}

function resize() {
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(viewW, viewH, false);
  camera.aspect = viewW / viewH;
  camera.updateProjectionMatrix();
  updateCameraFraming();

  hudCanvas.width = Math.round(viewW * dpr);
  hudCanvas.height = Math.round(viewH * dpr);
  hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// ==================== HELPER: MODEL NORMALIZER & PROCEDURAL FALLBACK MAPS ====================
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

function makeWoodGrainFallback(baseHex, grainHex) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = baseHex;
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = grainHex;
  for (let y = 0; y < 512; y += 5) {
    g.globalAlpha = 0.08 + (y % 15) * 0.012;
    g.lineWidth = 1.5 + (y % 3);
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) {
      g.lineTo(x, y + Math.sin(x * 0.02 + y * 0.04) * 3.5);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeBoostChevronTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#082f49';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#38e8ff';
  g.lineWidth = 16;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let x = 28; x <= 240; x += 64) {
    g.beginPath();
    g.moveTo(x - 18, 22);
    g.lineTo(x + 14, 64);
    g.lineTo(x - 18, 106);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeNeonGridTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 512);
  g.strokeStyle = 'rgba(56, 189, 248, 0.24)';
  g.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStartMedallionTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  g.strokeStyle = '#fbbf24';
  g.lineWidth = 12;
  g.beginPath();
  g.arc(128, 128, 108, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = 'rgba(254, 240, 138, 0.5)';
  g.lineWidth = 4;
  g.setLineDash([12, 10]);
  g.beginPath();
  g.arc(128, 128, 86, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = '#fef3c7';
  g.font = '900 44px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('START', 128, 132);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ==================== SHARED PBR MATERIALS (UPGRADED LIVE BY POLY HAVEN MAPS) ====================
const fallbackFloorTex = makeWoodGrainFallback('#c69259', '#6e3f19');
const fallbackDarkWoodTex = makeWoodGrainFallback('#4c2a14', '#261106');
const fallbackWallTex = makeWoodGrainFallback('#9a5f32', '#522b10');
const boostChevronTex = makeBoostChevronTexture();
const neonGridTex = makeNeonGridTexture();
const startMedallionTex = makeStartMedallionTexture();

const mats = {
  tableTop: new THREE.MeshStandardMaterial({
    map: fallbackDarkWoodTex,
    color: 0xa67c5c,
    roughness: 0.56,
    metalness: 0.08,
  }),
  floorWood: new THREE.MeshStandardMaterial({
    map: fallbackFloorTex,
    color: 0xffffff,
    roughness: 0.36,
    metalness: 0.08,
  }),
  floorNeon: new THREE.MeshStandardMaterial({
    map: fallbackFloorTex,
    color: 0x4a7ab8,
    emissive: 0x0b1d3a,
    emissiveIntensity: 0.65,
    roughness: 0.32,
    metalness: 0.42,
  }),
  frameWood: new THREE.MeshStandardMaterial({
    map: fallbackDarkWoodTex,
    color: 0xd49460,
    roughness: 0.40,
    metalness: 0.1,
  }),
  frameNeon: new THREE.MeshStandardMaterial({
    map: fallbackDarkWoodTex,
    color: 0x324b73,
    roughness: 0.28,
    metalness: 0.65,
  }),
  wallWood: new THREE.MeshStandardMaterial({
    map: fallbackWallTex,
    color: 0xf2ba82,
    roughness: 0.36,
    metalness: 0.08,
  }),
  wallNeon: new THREE.MeshStandardMaterial({
    map: fallbackWallTex,
    color: 0x3b76b8,
    emissive: 0x0c284a,
    emissiveIntensity: 0.45,
    roughness: 0.26,
    metalness: 0.58,
  }),
  brass: new THREE.MeshStandardMaterial({
    color: 0xf2c65a,
    metalness: 0.88,
    roughness: 0.2,
  }),
  chrome: new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.96,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.85,
  }),
  chromeSeam: new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.88,
    roughness: 0.28,
  }),
  goldStar: new THREE.MeshPhysicalMaterial({
    color: 0xffe45e,
    metalness: 0.90,
    roughness: 0.14,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    emissive: 0xd97706,
    emissiveIntensity: 0.48,
  }),
  gateBrass: new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    metalness: 0.86,
    roughness: 0.22,
    emissive: 0x78350f,
    emissiveIntensity: 0.18,
  }),
  holeAbyss: new THREE.MeshStandardMaterial({
    color: 0x050406,
    roughness: 0.95,
    metalness: 0.0,
  }),
  holeRimWood: new THREE.MeshStandardMaterial({
    color: 0x6b3f1e,
    metalness: 0.45,
    roughness: 0.36,
  }),
  holeRimNeon: new THREE.MeshStandardMaterial({
    color: 0xf87171,
    metalness: 0.55,
    roughness: 0.26,
    emissive: 0xdc2626,
    emissiveIntensity: 0.45,
  }),
  neonTrim: new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.85,
    roughness: 0.2,
    metalness: 0.4,
  }),
  woodTrim: new THREE.MeshStandardMaterial({
    color: 0xf3d078,
    metalness: 0.85,
    roughness: 0.24,
  }),
  bumperBodyWood: new THREE.MeshStandardMaterial({
    color: 0xe68a19,
    metalness: 0.72,
    roughness: 0.24,
    emissive: 0x7c2d12,
    emissiveIntensity: 0.25,
  }),
  bumperBodyNeon: new THREE.MeshStandardMaterial({
    color: 0xf97316,
    metalness: 0.6,
    roughness: 0.22,
    emissive: 0xea580c,
    emissiveIntensity: 0.45,
  }),
  boostPad: new THREE.MeshStandardMaterial({
    map: boostChevronTex,
    emissive: 0x0ea5e9,
    emissiveMap: boostChevronTex,
    emissiveIntensity: 0.85,
    roughness: 0.22,
    metalness: 0.35,
  }),
};

// ==================== PARLOR TABLETOP & MECHANICAL GIMBAL BASE ====================
const parlorGroup = new THREE.Group();
scene.add(parlorGroup);

// Luxury parlor table slab beneath the labyrinth gimbal
const tableGeo = new THREE.BoxGeometry(58, 1.2, 42);
const tableMesh = new THREE.Mesh(tableGeo, mats.tableTop);
tableMesh.position.set(0, -2.95, 0);
tableMesh.receiveShadow = true;
parlorGroup.add(tableMesh);

// Stationary Outer Mechanical Gimbal Cradle (with wooden base & brass pivot trunnions)
const gimbalCradle = new THREE.Group();
parlorGroup.add(gimbalCradle);

function buildGimbalCradle() {
  const railMat = mats.frameWood;
  const standL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.35, 1.65), railMat);
  standL.position.set(-(BW * 0.5 + 1.05), -1.18, 0);
  standL.castShadow = true;
  standL.receiveShadow = true;

  const standR = standL.clone();
  standR.position.x = BW * 0.5 + 1.05;

  const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(BW + 2.8, 0.32, BH + 2.4), railMat);
  basePlinth.position.set(0, -2.22, 0);
  basePlinth.receiveShadow = true;

  const pinGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.72, 18);
  pinGeo.rotateZ(Math.PI * 0.5);
  const pinL = new THREE.Mesh(pinGeo, mats.brass);
  pinL.position.set(-(BW * 0.5 + 0.65), -0.1, 0);
  const pinR = pinL.clone();
  pinR.position.x = BW * 0.5 + 0.65;

  // Classic BRIO-style brass control knobs on the front & right of cradle!
  const knobStem = new THREE.CylinderGeometry(0.11, 0.11, 0.85, 14);
  const knobWheel = new THREE.CylinderGeometry(0.55, 0.58, 0.32, 24);
  const knobR = new THREE.Group();
  const sR = new THREE.Mesh(knobStem, mats.brass);
  sR.rotation.z = Math.PI * 0.5;
  const wR = new THREE.Mesh(knobWheel, mats.brass);
  wR.rotation.z = Math.PI * 0.5;
  wR.position.x = 0.5;
  knobR.add(sR, wR);
  knobR.position.set(BW * 0.5 + 1.45, -1.25, 4.4);

  const knobF = new THREE.Group();
  const sF = new THREE.Mesh(knobStem, mats.brass);
  sF.rotation.x = Math.PI * 0.5;
  const wF = new THREE.Mesh(knobWheel, mats.brass);
  wF.rotation.x = Math.PI * 0.5;
  wF.position.z = 0.5;
  knobF.add(sF, wF);
  knobF.position.set(6.8, -1.25, BH * 0.5 + 1.45);

  gimbalCradle.add(standL, standR, basePlinth, pinL, pinR, knobR, knobF);
  return { knobR, knobF };
}
const { knobR: gimbalKnobR, knobF: gimbalKnobF } = buildGimbalCradle();

// Stage-2 Decorative Parlor Props Slot (outside maze perimeter)
const parlorPropsGroup = new THREE.Group();
parlorGroup.add(parlorPropsGroup);

// ==================== TILTING 3D LABYRINTH BOARD PIVOT ====================
const boardPivot = new THREE.Group();
scene.add(boardPivot);

const levelGroup = new THREE.Group();
boardPivot.add(levelGroup);

const particlesGroup = new THREE.Group();
boardPivot.add(particlesGroup);

// Dynamic per-level 3D visual handles
let dynGateMeshes = [];
let dynBumperMeshes = [];
let dynLaserMeshes = [];
let dynStarMeshes = [];
let goalVisual = null;
let goalPointLight = null;
let particles3d = [];
let trailMeshes = [];

// ==================== MIRROR-CHROME PBR STEEL BALL BEARING ====================
const ballGroup = new THREE.Group();
boardPivot.add(ballGroup);

const ballSphere = new THREE.Mesh(new THREE.SphereGeometry(BALL_R_3D, 36, 28), mats.chrome);
ballSphere.castShadow = true;
ballSphere.receiveShadow = true;
ballGroup.add(ballSphere);

// Subtle machined bearing groove rings so physical 3D rolling spin reads crisply
const seamGeo = new THREE.TorusGeometry(BALL_R_3D * 0.995, 0.014, 8, 36);
const seamA = new THREE.Mesh(seamGeo, mats.chromeSeam);
const seamB = new THREE.Mesh(seamGeo, mats.chromeSeam);
seamB.rotation.y = Math.PI * 0.5;
ballSphere.add(seamA, seamB);

// Contact shadow / brake / hop aura ring on board floor beneath ball
const brakeRingMat = new THREE.MeshBasicMaterial({
  color: 0x34f5a8,
  transparent: true,
  opacity: 0,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const brakeRing = new THREE.Mesh(new THREE.RingGeometry(BALL_R_3D * 1.15, BALL_R_3D * 1.48, 32), brakeRingMat);
brakeRing.rotation.x = -Math.PI * 0.5;
brakeRing.position.y = 0.025;
boardPivot.add(brakeRing);

const hopAuraMat = new THREE.MeshBasicMaterial({
  color: 0xfde047,
  transparent: true,
  opacity: 0,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const hopAura = new THREE.Mesh(new THREE.RingGeometry(BALL_R_3D * 0.7, BALL_R_3D * 1.4, 28), hopAuraMat);
hopAura.rotation.x = -Math.PI * 0.5;
hopAura.position.y = 0.02;
boardPivot.add(hopAura);

// ==================== 3D GEOMETRY BUILDERS ====================
function createStarGeometry() {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? 0.52 : 0.23;
    const a = Math.PI * 0.5 + (i * Math.PI) / 5;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) sh.moveTo(px, py);
    else sh.lineTo(px, py);
  }
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}
const sharedStarGeo = createStarGeometry();

function createBeveledWallMesh(wUnits, hUnits, height3D, bodyMat, trimMat) {
  const grp = new THREE.Group();
  const w3 = wUnits * S;
  const d3 = hUnits * S;
  const bevel = Math.min(0.055, w3 * 0.16, d3 * 0.16);

  // Main beveled body (bottom slightly wider, chamfered cap on top)
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(w3, height3D - bevel, d3), bodyMat);
  mainBody.position.y = (height3D - bevel) * 0.5;
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  grp.add(mainBody);

  const capMesh = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(0.04, w3 - bevel * 1.2), bevel, Math.max(0.04, d3 - bevel * 1.2)),
    bodyMat
  );
  capMesh.position.y = height3D - bevel * 0.5;
  capMesh.castShadow = true;
  capMesh.receiveShadow = true;
  grp.add(capMesh);

  // Sleek metallic brass / neon inlay rail along top spine
  const inlay = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(0.03, w3 - bevel * 2.4), 0.022, Math.max(0.03, d3 - bevel * 2.4)),
    trimMat
  );
  inlay.position.y = height3D + 0.008;
  grp.add(inlay);

  return grp;
}

function disposeGroup(grp) {
  while (grp.children.length > 0) {
    const child = grp.children[0];
    grp.remove(child);
    child.traverse((o) => {
      if (o.isMesh && o.geometry && o.geometry !== sharedStarGeo) {
        o.geometry.dispose();
      }
      if (o.isMesh && o.material && !Object.values(mats).includes(o.material)) {
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material.dispose();
      }
    });
  }
}

function buildLevel3D(lv) {
  disposeGroup(levelGroup);
  dynGateMeshes = [];
  dynBumperMeshes = [];
  dynLaserMeshes = [];
  dynStarMeshes = [];
  goalVisual = null;
  if (goalPointLight) {
    boardPivot.remove(goalPointLight);
    goalPointLight = null;
  }

  const isNeon = lv.theme === 'neon';
  const floorMat = isNeon ? mats.floorNeon : mats.floorWood;
  const frameMat = isNeon ? mats.frameNeon : mats.frameWood;
  const wallMat = isNeon ? mats.wallNeon : mats.wallWood;
  const trimMat = isNeon ? mats.neonTrim : mats.woodTrim;
  const holeRimMat = isNeon ? mats.holeRimNeon : mats.holeRimWood;
  const bumperMat = isNeon ? mats.bumperBodyNeon : mats.bumperBodyWood;

  // Update atmosphere hue smoothly per theme
  if (!scene.background || scene.background.isColor) {
    scene.background = new THREE.Color(isNeon ? 0x071022 : 0x1c120c);
  }
  scene.fog.color.setHex(isNeon ? 0x071022 : 0x140d09);
  hemiLight.color.setHex(isNeon ? 0xcce8ff : 0xfff1d6);
  hemiLight.groundColor.setHex(isNeon ? 0x13203b : 0x3b2416);

  // 1) TRUE PERFORATED 3D PLAYFIELD FLOOR SLAB (with REAL circular trap holes & goal well!)
  const boardShape = new THREE.Shape();
  const hw = BW * 0.5;
  const hh = BH * 0.5;
  boardShape.moveTo(-hw, -hh);
  boardShape.lineTo(hw, -hh);
  boardShape.lineTo(hw, hh);
  boardShape.lineTo(-hw, hh);
  boardShape.closePath();

  for (const h of lv.holes) {
    const hp = new THREE.Path();
    hp.absarc(bx(h.x), -bz(h.y), br(h.r), 0, Math.PI * 2, true);
    boardShape.holes.push(hp);
  }
  {
    const gp = new THREE.Path();
    gp.absarc(bx(lv.goal.x), -bz(lv.goal.y), br(lv.goal.r * 0.85), 0, Math.PI * 2, true);
    boardShape.holes.push(gp);
  }

  const floorGeo = new THREE.ExtrudeGeometry(boardShape, {
    depth: FLOOR_THICK,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 24,
  });

  // Normalize UVs smoothly across board surface so Poly Haven wood_table_001 maps without distortion!
  const posAttr = floorGeo.attributes.position;
  const uvAttr = floorGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    uvAttr.setXY(i, (px + hw) / BW, (py + hh) / BH);
  }
  uvAttr.needsUpdate = true;

  floorGeo.rotateX(-Math.PI * 0.5);
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = -(FLOOR_THICK + 0.03); // Top surface sits cleanly at y = 0.0!
  floorMesh.receiveShadow = true;
  floorMesh.castShadow = true;
  levelGroup.add(floorMesh);

  // Subtle neon cyber grid overlay on neon boards
  if (isNeon) {
    const gridOverlay = new THREE.Mesh(
      new THREE.PlaneGeometry(BW - 0.64, BH - 0.64),
      new THREE.MeshBasicMaterial({
        map: neonGridTex,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    gridOverlay.rotation.x = -Math.PI * 0.5;
    gridOverlay.position.y = 0.008;
    levelGroup.add(gridOverlay);
  }

  // Dark recessed under-tray catching light beneath the perforated trap holes
  const underTray = new THREE.Mesh(new THREE.BoxGeometry(BW + 0.9, 0.16, BH + 0.9), mats.holeAbyss);
  underTray.position.y = -0.92;
  underTray.castShadow = true;
  underTray.receiveShadow = true;
  levelGroup.add(underTray);

  // 2) OUTER HANDCRAFTED MAHOGANY / SLATE BOX FRAME + BRASS CORNER BRACKETS
  const frameThick = 0.68; // Inner edge sits cleanly at pad = 16 -> 0.32 inside board edge!
  const padIn = 16 * S; // 0.32
  const totalBoxH = FRAME_H + 0.96;
  const frameCenterY = FRAME_H - totalBoxH * 0.5;

  // Top & bottom outer frame rails
  const railHGeo = new THREE.BoxGeometry(BW + frameThick * 2 - padIn * 2, totalBoxH, frameThick);
  const topRail = new THREE.Mesh(railHGeo, frameMat);
  topRail.position.set(0, frameCenterY, -(hh - padIn + frameThick * 0.5));
  topRail.castShadow = true;
  topRail.receiveShadow = true;
  const botRail = new THREE.Mesh(railHGeo.clone(), frameMat);
  botRail.position.set(0, frameCenterY, hh - padIn + frameThick * 0.5);
  botRail.castShadow = true;
  botRail.receiveShadow = true;

  // Left & right outer frame rails
  const railVGeo = new THREE.BoxGeometry(frameThick, totalBoxH, BH - padIn * 2);
  const leftRail = new THREE.Mesh(railVGeo, frameMat);
  leftRail.position.set(-(hw - padIn + frameThick * 0.5), frameCenterY, 0);
  leftRail.castShadow = true;
  leftRail.receiveShadow = true;
  const rightRail = new THREE.Mesh(railVGeo.clone(), frameMat);
  rightRail.position.set(hw - padIn + frameThick * 0.5, frameCenterY, 0);
  rightRail.castShadow = true;
  rightRail.receiveShadow = true;
  levelGroup.add(topRail, botRail, leftRail, rightRail);

  // Outer metallic trim strips & 4 brass corner plates with domed rivets
  const rimTop = new THREE.Mesh(new THREE.BoxGeometry(BW + frameThick * 1.4, 0.035, 0.12), trimMat);
  rimTop.position.set(0, FRAME_H + 0.015, -(hh - padIn + frameThick * 0.5));
  const rimBot = rimTop.clone();
  rimBot.position.z = hh - padIn + frameThick * 0.5;
  const rimLeft = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, BH + frameThick * 1.4), trimMat);
  rimLeft.position.set(-(hw - padIn + frameThick * 0.5), FRAME_H + 0.015, 0);
  const rimRight = rimLeft.clone();
  rimRight.position.x = hw - padIn + frameThick * 0.5;
  levelGroup.add(rimTop, rimBot, rimLeft, rimRight);

  const cornerX = hw - padIn + frameThick * 0.5;
  const cornerZ = hh - padIn + frameThick * 0.5;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.76), mats.brass);
      cap.position.set(sx * cornerX, FRAME_H + 0.02, sz * cornerZ);
      const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), mats.chrome);
      rivet.position.set(sx * cornerX, FRAME_H + 0.06, sz * cornerZ);
      levelGroup.add(cap, rivet);
    }
  }

  // 3) START PAD MEDALLION
  const startDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.62, 32),
    new THREE.MeshBasicMaterial({ map: startMedallionTex, transparent: true, opacity: 0.92, depthWrite: false })
  );
  startDisc.rotation.x = -Math.PI * 0.5;
  startDisc.position.set(bx(lv.start.x), 0.014, bz(lv.start.y));
  levelGroup.add(startDisc);

  // 4) RECESSED TRAP HOLES (cylindrical pit liners + chamfered metallic rim rings)
  for (const h of lv.holes) {
    const r3 = br(h.r);
    const hx = bx(h.x);
    const hz = bz(h.y);

    const liner = new THREE.Mesh(
      new THREE.CylinderGeometry(r3, r3 * 0.96, 0.86, 26, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x160c07, roughness: 0.88, side: THREE.BackSide })
    );
    liner.position.set(hx, -0.45, hz);
    levelGroup.add(liner);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(r3 + 0.02, 0.042, 12, 28), holeRimMat);
    collar.rotation.x = Math.PI * 0.5;
    collar.position.set(hx, 0.01, hz);
    levelGroup.add(collar);
  }

  // 5) GLOWING EXIT GOAL VORTEX WELL
  {
    const gx = bx(lv.goal.x);
    const gz = bz(lv.goal.y);
    const gr = br(lv.goal.r);
    const gGrp = new THREE.Group();
    gGrp.position.set(gx, 0, gz);

    const pitGlow = new THREE.Mesh(
      new THREE.CircleGeometry(gr * 0.92, 32),
      new THREE.MeshBasicMaterial({ color: 0x059669, transparent: true, opacity: 0.95 })
    );
    pitGlow.rotation.x = -Math.PI * 0.5;
    pitGlow.position.y = -0.35;
    gGrp.add(pitGlow);

    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(gr * 1.02, 0.055, 14, 36),
      new THREE.MeshStandardMaterial({ color: 0x34f5a8, emissive: 0x10b981, emissiveIntensity: 1.25, roughness: 0.15, metalness: 0.5 })
    );
    ring1.rotation.x = Math.PI * 0.5;
    ring1.position.y = 0.04;

    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(gr * 0.72, 0.036, 12, 30, Math.PI * 1.45),
      new THREE.MeshBasicMaterial({ color: 0xa7f3d0 })
    );
    ring2.rotation.x = Math.PI * 0.5;
    ring2.position.y = 0.12;

    const ring3 = new THREE.Mesh(
      new THREE.TorusGeometry(gr * 0.45, 0.03, 12, 24, Math.PI * 1.35),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    ring3.rotation.x = Math.PI * 0.5;
    ring3.position.y = 0.22;

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(gr * 0.62, gr * 0.88, 1.85, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x34f5a8,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    beam.position.y = 0.92;
    gGrp.add(ring1, ring2, ring3, beam);
    levelGroup.add(gGrp);

    goalPointLight = new THREE.PointLight(0x34f5a8, 7.5, 6.5, 1.7);
    goalPointLight.position.set(gx, 0.95, gz);
    boardPivot.add(goalPointLight);
    goalVisual = { group: gGrp, ring2, ring3, beam };
  }

  // 6) STATIC BEVELED WOOD / NEON MAZE WALLS
  for (const [wx, wy, ww, wh] of lv.walls) {
    const mesh = createBeveledWallMesh(ww, wh, WALL_H, wallMat, trimMat);
    mesh.position.set(bx(wx + ww * 0.5), 0, bz(wy + wh * 0.5));
    levelGroup.add(mesh);
  }

  // 7) MOVING SLIDING BRASS GATES
  for (const g of lv.gates) {
    // Subtle recessed slide groove on floor
    const trackLen = (g.axis === 'x' ? g.w + g.amp * 2 : g.h + g.amp * 2) * S;
    const trackW = (g.axis === 'x' ? g.h : g.w) * S * 0.35;
    const track = new THREE.Mesh(
      new THREE.BoxGeometry(g.axis === 'x' ? trackLen : trackW, 0.02, g.axis === 'x' ? trackW : trackLen),
      mats.holeAbyss
    );
    track.position.set(bx(g.x + g.w * 0.5), 0.008, bz(g.y + g.h * 0.5));
    levelGroup.add(track);

    const gateMesh = createBeveledWallMesh(g.w, g.h, WALL_H * 1.05, mats.gateBrass, mats.chrome);
    gateMesh.position.set(bx(g.x + g.w * 0.5), 0, bz(g.y + g.h * 0.5));
    levelGroup.add(gateMesh);
    dynGateMeshes.push({ gate: g, mesh: gateMesh });
  }

  // 8) SPEED BOOST STRIPS
  for (const st of lv.boosts) {
    const len = Math.abs(st.dx) > 0.5 ? st.w : st.h;
    const wid = Math.abs(st.dx) > 0.5 ? st.h : st.w;
    const padGrp = new THREE.Group();
    padGrp.position.set(bx(st.x + st.w * 0.5), 0.024, bz(st.y + st.h * 0.5));
    padGrp.rotation.y = -Math.atan2(st.dy, st.dx);

    const padPlane = new THREE.Mesh(new THREE.PlaneGeometry(len * S, wid * S), mats.boostPad);
    padPlane.rotation.x = -Math.PI * 0.5;
    padGrp.add(padPlane);

    const railGeo = new THREE.BoxGeometry(len * S, 0.04, 0.05);
    const rA = new THREE.Mesh(railGeo, mats.neonTrim);
    rA.position.z = -wid * S * 0.5;
    const rB = rA.clone();
    rB.position.z = wid * S * 0.5;
    padGrp.add(rA, rB);
    levelGroup.add(padGrp);
  }

  // 9) BOUNCY 3D BRASS / PINBALL BUMPERS
  lv.bumpers.forEach((b) => {
    const r3 = br(b.r);
    const grp = new THREE.Group();
    grp.position.set(bx(b.x), 0, bz(b.y));

    const baseCollar = new THREE.Mesh(new THREE.CylinderGeometry(r3 * 1.04, r3 * 1.12, 0.14, 24), mats.brass);
    baseCollar.position.y = 0.07;
    baseCollar.castShadow = true;

    const body = new THREE.Mesh(new THREE.CylinderGeometry(r3 * 0.92, r3 * 0.98, 0.52, 24), bumperMat);
    body.position.y = 0.40;
    body.castShadow = true;
    body.receiveShadow = true;

    const bounceRing = new THREE.Mesh(new THREE.TorusGeometry(r3 * 0.96, 0.065, 12, 28), mats.goldStar);
    bounceRing.rotation.x = Math.PI * 0.5;
    bounceRing.position.y = 0.36;

    const dome = new THREE.Mesh(new THREE.SphereGeometry(r3 * 0.72, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), mats.chrome);
    dome.position.y = 0.64;
    dome.castShadow = true;

    const shockMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shock = new THREE.Mesh(new THREE.RingGeometry(r3 * 0.95, r3 * 1.2, 28), shockMat);
    shock.rotation.x = -Math.PI * 0.5;
    shock.position.y = 0.04;

    grp.add(baseCollar, body, bounceRing, dome, shock);
    levelGroup.add(grp);
    dynBumperMeshes.push({ group: grp, shock, shockMat, baseR: r3 });
  });

  // 10) PULSING 3D PLASMA LASERS
  for (const ls of lv.lasers) {
    const p1 = new THREE.Vector3(bx(ls.x1), 0.34, bz(ls.y1));
    const p2 = new THREE.Vector3(bx(ls.x2), 0.34, bz(ls.y2));
    const len = p1.distanceTo(p2);
    const mid = p1.clone().add(p2).multiplyScalar(0.5);
    const ang = Math.atan2(p2.x - p1.x, p2.z - p1.z);

    const postGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.66, 16);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.25 });
    const post1 = new THREE.Mesh(postGeo, postMat);
    post1.position.set(p1.x, 0.33, p1.z);
    post1.castShadow = true;
    const post2 = post1.clone();
    post2.position.set(p2.x, 0.33, p2.z);

    const ledMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
    const led1 = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), ledMat);
    led1.position.set(p1.x, 0.68, p1.z);
    const led2 = led1.clone();
    led2.position.set(p2.x, 0.68, p2.z);

    const beamOuterMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beamOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, len, 12), beamOuterMat);
    beamOuter.position.copy(mid);
    beamOuter.rotation.set(Math.PI * 0.5, 0, -ang);

    const beamCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff1f2 });
    const beamCore = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, len, 10), beamCoreMat);
    beamCore.position.copy(mid);
    beamCore.rotation.set(Math.PI * 0.5, 0, -ang);

    const warnMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.55 });
    const warnBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 8), warnMat);
    warnBeam.position.copy(mid);
    warnBeam.rotation.set(Math.PI * 0.5, 0, -ang);
    warnBeam.visible = false;

    levelGroup.add(post1, post2, led1, led2, beamOuter, beamCore, warnBeam);
    dynLaserMeshes.push({ ls, ledMat, beamOuter, beamCore, warnBeam });
  }

  // 11) SPINNING 3D METALLIC GOLDEN STARS
  for (const st of lv.stars) {
    const sGrp = new THREE.Group();
    sGrp.position.set(bx(st.x), 0.56, bz(st.y));

    const starMesh = new THREE.Mesh(sharedStarGeo, mats.goldStar);
    starMesh.castShadow = true;

    const auraRing = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.48, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    auraRing.rotation.x = -Math.PI * 0.5;
    auraRing.position.y = -0.53;

    sGrp.add(starMesh, auraRing);
    levelGroup.add(sGrp);
    dynStarMeshes.push({ group: sGrp, starMesh, auraRing, baseX: st.x });
  }
}

// ==================== 3D PARTICLES & MARBLE TRAIL ====================
const sparkGeo = new THREE.OctahedronGeometry(0.075, 0);
const trailGeo = new THREE.SphereGeometry(0.11, 10, 8);

function spawnParticles(x, y, colorHex, count = 14, speed = 160) {
  const col = new THREE.Color(colorHex);
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = (0.35 + Math.random() * 0.75) * speed * S;
    const maxLife = 0.35 + Math.random() * 0.35;
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sparkGeo, mat);
    mesh.position.set(bx(x), BALL_R_3D + ball.z * S + 0.1, bz(y));
    particlesGroup.add(mesh);
    particles3d.push({
      mesh,
      mat,
      vx: Math.cos(ang) * spd,
      vy: 1.5 + Math.random() * 2.8,
      vz: Math.sin(ang) * spd,
      life: maxLife,
      maxLife,
    });
    if (particles3d.length > 90) {
      const old = particles3d.shift();
      particlesGroup.remove(old.mesh);
      old.mat.dispose();
    }
  }
}

function clear3DParticles() {
  for (const p of particles3d) {
    particlesGroup.remove(p.mesh);
    p.mat.dispose();
  }
  particles3d = [];
  for (const t of trailMeshes) {
    particlesGroup.remove(t.mesh);
    t.mat.dispose();
  }
  trailMeshes = [];
}

function addFloatText(x, y, text, color = '#fff') {
  floatTexts.push({ x, y, z: ball.z + 26, text, color, life: 0.9, maxLife: 0.9 });
}

function triggerShake(amp, duration = 0.22) {
  shakeAmp = Math.max(shakeAmp, amp);
  shakeTime = Math.max(shakeTime, duration);
}

// ==================== STAGED POLY HAVEN HDRI, PBR TEXTURES & PARLOR PROPS ====================
async function loadOpenSourceAssets() {
  const loadTex = (url, repX, repY, srgb) => texLoader.loadAsync(url).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }).catch(() => null);

  const loadGltf = (url) => gltfLoader.loadAsync(url).then((g) => g.scene).catch((e) => {
    console.warn('3D model load skipped:', url, e);
    return null;
  });

  // Stage 1: Fast Poly Haven Wood PBR Diffuse & Normal Maps (all verified HTTP 200!)
  await Promise.all([
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_table_001/wood_table_001_diff_1k.jpg`, 2.2, 1.4, true).then((t) => {
      if (t) {
        mats.floorWood.map = t;
        mats.floorWood.needsUpdate = true;
        mats.floorNeon.map = t;
        mats.floorNeon.needsUpdate = true;
      }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_table_001/wood_table_001_nor_gl_1k.jpg`, 2.2, 1.4, false).then((t) => {
      if (t) {
        mats.floorWood.normalMap = t;
        mats.floorWood.normalScale = new THREE.Vector2(0.45, 0.45);
        mats.floorWood.needsUpdate = true;
        mats.floorNeon.normalMap = t;
        mats.floorNeon.normalScale = new THREE.Vector2(0.35, 0.35);
        mats.floorNeon.needsUpdate = true;
      }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/dark_wooden_planks/dark_wooden_planks_diff_1k.jpg`, 3, 2, true).then((t) => {
      if (t) {
        mats.frameWood.map = t;
        mats.frameWood.needsUpdate = true;
        mats.tableTop.map = t;
        mats.tableTop.needsUpdate = true;
      }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/dark_wooden_planks/dark_wooden_planks_nor_gl_1k.jpg`, 3, 2, false).then((t) => {
      if (t) {
        mats.frameWood.normalMap = t;
        mats.frameWood.normalScale = new THREE.Vector2(0.65, 0.65);
        mats.frameWood.needsUpdate = true;
        mats.tableTop.normalMap = t;
        mats.tableTop.normalScale = new THREE.Vector2(0.6, 0.6);
        mats.tableTop.needsUpdate = true;
      }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/fine_grained_wood/fine_grained_wood_col_1k.jpg`, 2, 1, true).then((t) => {
      if (t) {
        mats.wallWood.map = t;
        mats.wallWood.needsUpdate = true;
      }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/fine_grained_wood/fine_grained_wood_nor_gl_1k.jpg`, 2, 1, false).then((t) => {
      if (t) {
        mats.wallWood.normalMap = t;
        mats.wallWood.normalScale = new THREE.Vector2(0.55, 0.55);
        mats.wallWood.needsUpdate = true;
      }
    }),
  ]);

  if (mazeLoading) mazeLoading.hidden = true;

  // Stage 2: Upgrade to full Poly Haven billiard_hall HDRI IBL + brass tabletop lanterns framing rear corners
  new HDRLoader()
    .setCrossOrigin('anonymous')
    .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/billiard_hall_1k.hdr`)
    .then((hdrTex) => {
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      const envTex = pmrem.fromEquirectangular(hdrTex).texture;
      scene.environment = envTex;
      scene.background = envTex;
      scene.backgroundIntensity = 0.82;
      hdrTex.dispose();
    })
    .catch(() => {});

  Promise.all([
    loadGltf(`${PH_CDN}/Models/gltf/1k/Lantern_01/Lantern_01_1k.gltf`),
    loadGltf(`${PH_CDN}/Models/gltf/1k/brass_diya_lantern/brass_diya_lantern_1k.gltf`),
  ]).then(([lantern, diya]) => {
    const propL = lantern || diya;
    const propR = diya || lantern;
    if (propL) {
      const mL = fitModel(propL, 4.2, { groundBottom: true, rotY: 0.45, castShadow: false });
      mL.position.set(-12.8, -2.35, -8.3);
      parlorPropsGroup.add(mL);
    }
    if (propR) {
      const mR = fitModel(propR, 3.4, { groundBottom: true, rotY: -0.6, castShadow: false });
      mR.position.set(12.8, -2.35, -8.3);
      parlorPropsGroup.add(mR);
    }
  });
}

// ==================== CONTROLS, UI & LEVEL LIFECYCLE (100% PRESERVED) ====================
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space' && mode === 'playing') {
    e.preventDefault();
    triggerHop();
  }
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

function renderLevelChips() {
  levelChipsEl.innerHTML = '';
  LEVELS.forEach((lv, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `vs-chip${idx === selectedLevelIdx ? ' active' : ''}`;
    const starBadge = bestStars[idx] > 0 ? ` ${'★'.repeat(bestStars[idx])}` : '';
    btn.textContent = `${lv.id}. ${lv.name}${starBadge}`;
    btn.addEventListener('click', () => {
      selectedLevelIdx = idx;
      level = LEVELS[idx];
      buildLevel3D(level);
      resetBallToStart();
      shell.sfx.tone({ freq: 520 + idx * 45, duration: 0.08, gain: 0.1 });
      renderLevelChips();
    });
    levelChipsEl.appendChild(btn);
  });
}
renderLevelChips();

btnInvertY.addEventListener('click', () => {
  invertPitch = !invertPitch;
  btnInvertY.textContent = `俯仰方向: ${invertPitch ? '反转' : '标准'}`;
  btnInvertY.classList.toggle('active', invertPitch);
  shell.sfx.tone({ freq: invertPitch ? 420 : 620, duration: 0.08, gain: 0.1 });
});

btnStart.addEventListener('click', () => {
  shell.sfx.ensure();
  startLevel(selectedLevelIdx);
});
btnLevelMenu.addEventListener('click', () => openMenu());
btnNext.addEventListener('click', () => {
  if (selectedLevelIdx < LEVELS.length - 1) startLevel(selectedLevelIdx + 1);
  else startLevel(0);
});
btnReplay.addEventListener('click', () => startLevel(selectedLevelIdx));
btnSelectAgain.addEventListener('click', () => openMenu());

function openMenu() {
  mode = 'menu';
  hudLeft.hidden = true;
  hudRight.hidden = true;
  resultOverlay.hidden = true;
  startOverlay.hidden = false;
  renderLevelChips();
}

function startLevel(idx) {
  selectedLevelIdx = idx;
  level = LEVELS[idx];
  mode = 'playing';
  levelTime = 0;
  falls = 0;
  floatTexts = [];
  clear3DParticles();
  runtimeStars = level.stars.map((s) => ({ ...s, collected: false, anim: 0 }));
  bumperPulse = level.bumpers.map(() => 0);

  buildLevel3D(level);
  resetBallToStart();

  startOverlay.hidden = true;
  resultOverlay.hidden = true;
  hudLeft.hidden = false;
  hudRight.hidden = false;
  hudLevel.textContent = `LV ${level.id}/${LEVELS.length}`;
  hudLevelName.textContent = level.name;
  updateHud();
  shell.sfx.chime(2);
}

function resetBallToStart() {
  ball.x = level.start.x;
  ball.y = level.start.y;
  ball.vx = 0;
  ball.vy = 0;
  ball.z = 26;
  ball.vz = 0;
  ball.hopCooldown = 0;
  ball.fallProgress = 0;
  ball.fallHole = null;
  ball.goalPull = 0;
  ballSphere.quaternion.identity();
}

function triggerHop() {
  if (ball.z > 1 || ball.hopCooldown > 0) return;
  ball.vz = 340;
  ball.z = 1;
  ball.hopCooldown = 0.68;
  shell.sfx.tone({ freq: 290, endFreq: 640, duration: 0.14, type: 'triangle', gain: 0.18 });
  spawnParticles(ball.x, ball.y, '#fde047', 14, 150);
  addFloatText(ball.x, ball.y - 18, 'HOP!', '#fde047');
}

function getDynamicWalls(time) {
  const list = level.walls.map(([x, y, w, h]) => ({ x, y, w, h, moving: false }));
  for (const g of level.gates) {
    const offset = Math.sin(time * g.speed + g.phase) * g.amp;
    list.push({
      x: g.x + (g.axis === 'x' ? offset : 0),
      y: g.y + (g.axis === 'y' ? offset : 0),
      w: g.w,
      h: g.h,
      moving: true,
    });
  }
  return list;
}

function isLaserActive(laser, time) {
  const cyc = ((time + laser.phase) % laser.period) / laser.period;
  const on = cyc < laser.duty;
  const warning = !on && cyc > 1 - 0.18;
  return { on, warning, cyc };
}

function distPointToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function updateHud() {
  hudTime.textContent = `${levelTime.toFixed(1)}s`;
  const collected = runtimeStars.filter((s) => s.collected).length;
  hudStars.textContent = '★'.repeat(collected) + '☆'.repeat(3 - collected);
  hudFalls.textContent = String(falls);

  const dx = tilt.x * 20;
  const dy = tilt.y * 20;
  tiltDot.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;

  const hopReady = Math.max(0, Math.min(1, 1 - ball.hopCooldown / 0.68));
  hopFill.style.width = `${(hopReady * 100).toFixed(0)}%`;

  const braking = imuBrake || keys.has('ShiftLeft') || keys.has('ShiftRight');
  brakeStateEl.textContent = braking ? '● 磁力急刹生效中!' : '急刹待命 (侧键/Shift)';
  brakeStateEl.classList.toggle('braking', braking);
}

function completeLevel() {
  mode = 'cleared';
  shell.sfx.fanfare();
  spawnParticles(level.goal.x, level.goal.y, '#34f5a8', 36, 260);
  spawnParticles(level.goal.x, level.goal.y, '#facc15', 24, 210);

  const collected = runtimeStars.filter((s) => s.collected).length;
  const earnedStars = Math.max(1, collected);
  if (earnedStars > bestStars[selectedLevelIdx]) bestStars[selectedLevelIdx] = earnedStars;
  if (bestTimes[selectedLevelIdx] === null || levelTime < bestTimes[selectedLevelIdx]) {
    bestTimes[selectedLevelIdx] = levelTime;
  }

  const allDone = selectedLevelIdx === LEVELS.length - 1;
  const totalStarsEarned = bestStars.reduce((a, b) => a + b, 0);

  resultKicker.textContent = allDone ? 'ALL 6 LABYRINTHS CONQUERED!' : `STAGE ${level.id} CLEAR!`;
  resultTitle.textContent = allDone ? '终极迷宫大师！' : `${level.name} 通关`;
  resultStarsEl.textContent = '★'.repeat(collected) + '☆'.repeat(3 - collected);
  resultSummary.textContent = levelTime <= level.parTime && falls === 0
    ? `完美行云流水！刷新标准时间 (${level.parTime}s) 且零失误！`
    : `本关标准时间 ${level.parTime}s，可收集全部 3 颗星冲击完美记录。`;

  resultStats.innerHTML = `
    <div class="stat-pill"><span>通关用时</span><strong>${levelTime.toFixed(2)}s</strong></div>
    <div class="stat-pill"><span>掉落次数</span><strong>${falls}</strong></div>
    <div class="stat-pill"><span>累计星数</span><strong>${totalStarsEarned} / ${LEVELS.length * 3}</strong></div>
  `;
  btnNext.textContent = allDone ? '从第 1 关再战 ↺' : `进入第 ${level.id + 1} 关 →`;
  resultOverlay.hidden = false;
}

function playWallHit(impact) {
  if (totalTime - lastWallSfx < 0.08) return;
  lastWallSfx = totalTime;
  const power = Math.min(1, impact / 460);
  shell.sfx.hit(power * 0.55);
}

// ==================== PHYSICS STEP ====================
const _rollAxis = new THREE.Vector3();
const _rollQuat = new THREE.Quaternion();
let trailTimer = 0;

function stepPhysics(dt) {
  totalTime += dt;
  if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
  if (flashAlpha > 0) flashAlpha = Math.max(0, flashAlpha - dt * 2.5);

  // Animate 3D sparks
  for (let i = particles3d.length - 1; i >= 0; i--) {
    const p = particles3d[i];
    p.vy -= 9.5 * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y = Math.max(0.06, p.mesh.position.y + p.vy * dt);
    p.mesh.position.z += p.vz * dt;
    p.mesh.rotation.x += dt * 7;
    p.mesh.rotation.y += dt * 9;
    p.life -= dt;
    const a = Math.max(0, p.life / p.maxLife);
    p.mat.opacity = a * 0.95;
    p.mesh.scale.setScalar(0.4 + a * 0.9);
    if (p.life <= 0) {
      particlesGroup.remove(p.mesh);
      p.mat.dispose();
      particles3d.splice(i, 1);
    }
  }

  for (let i = trailMeshes.length - 1; i >= 0; i--) {
    const t = trailMeshes[i];
    t.life -= dt;
    const a = Math.max(0, t.life / 0.28);
    t.mat.opacity = a * 0.34;
    t.mesh.scale.setScalar(0.35 + a * 0.85);
    if (t.life <= 0) {
      particlesGroup.remove(t.mesh);
      t.mat.dispose();
      trailMeshes.splice(i, 1);
    }
  }

  for (let i = floatTexts.length - 1; i >= 0; i--) {
    const f = floatTexts[i];
    f.z += 36 * dt;
    f.life -= dt;
    if (f.life <= 0) floatTexts.splice(i, 1);
  }
  for (let i = 0; i < bumperPulse.length; i++) {
    bumperPulse[i] = Math.max(0, bumperPulse[i] - dt * 4.5);
  }

  // Read tilt input (Keyboard smoothly overrides when pressed, otherwise live StickS3 IMU)
  let targetX = 0;
  let targetY = 0;
  let kbActive = false;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) { targetX -= 1; kbActive = true; }
  if (keys.has('ArrowRight') || keys.has('KeyD')) { targetX += 1; kbActive = true; }
  if (keys.has('ArrowUp') || keys.has('KeyW')) { targetY -= 1; kbActive = true; }
  if (keys.has('ArrowDown') || keys.has('KeyS')) { targetY += 1; kbActive = true; }

  if (kbActive) {
    const m = Math.hypot(targetX, targetY) || 1;
    targetX = (targetX / m) * 0.85;
    targetY = (targetY / m) * 0.85;
  } else if (imuActive) {
    const dz = 0.045;
    const rx = Math.abs(imuRoll) < dz ? 0 : (imuRoll - Math.sign(imuRoll) * dz) / (1 - dz);
    const ryRaw = invertPitch ? imuPitch : -imuPitch;
    const ry = Math.abs(ryRaw) < dz ? 0 : (ryRaw - Math.sign(ryRaw) * dz) / (1 - dz);
    targetX = Math.max(-1, Math.min(1, rx * 1.45));
    targetY = Math.max(-1, Math.min(1, ry * 1.45));
  } else if (mode === 'menu') {
    // Gentle showcase rocking on start menu so players immediately see the 3D tilting table!
    targetX = Math.sin(totalTime * 0.7) * 0.28;
    targetY = Math.cos(totalTime * 0.55) * 0.22;
  }

  const smooth = 1 - Math.exp(-15 * dt);
  tilt.x += (targetX - tilt.x) * smooth;
  tilt.y += (targetY - tilt.y) * smooth;

  if (mode === 'falling') {
    ball.fallProgress += dt * 2.4;
    if (ball.fallHole) {
      ball.x += (ball.fallHole.x - ball.x) * Math.min(1, dt * 13);
      ball.y += (ball.fallHole.y - ball.y) * Math.min(1, dt * 13);
    }
    if (ball.fallProgress >= 1) {
      mode = 'playing';
      resetBallToStart();
      shell.sfx.tone({ freq: 340, endFreq: 480, duration: 0.14, gain: 0.12 });
    }
    updateHud();
    return;
  }

  if (mode !== 'playing') return;

  levelTime += dt;
  ball.hopCooldown = Math.max(0, ball.hopCooldown - dt);

  const braking = imuBrake || keys.has('ShiftLeft') || keys.has('ShiftRight');

  const GRAVITY = 1280;
  ball.vx += tilt.x * GRAVITY * dt;
  ball.vy += tilt.y * GRAVITY * dt;

  const drag = braking && ball.z <= 1 ? Math.exp(-9.5 * dt) : Math.exp(-1.55 * dt);
  ball.vx *= drag;
  ball.vy *= drag;

  const spd = Math.hypot(ball.vx, ball.vy);
  const MAX_SPD = 760;
  if (spd > MAX_SPD) {
    ball.vx = (ball.vx / spd) * MAX_SPD;
    ball.vy = (ball.vy / spd) * MAX_SPD;
  }

  // Vertical hop physics
  if (ball.z > 0 || ball.vz !== 0) {
    ball.vz -= 1220 * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      if (ball.vz < -90) {
        shell.sfx.hit(Math.min(0.6, Math.abs(ball.vz) / 520));
        spawnParticles(ball.x, ball.y, '#cbd5e1', 7, 90);
      }
      ball.vz = 0;
    }
  }

  const prevX = ball.x;
  const prevY = ball.y;

  // Sub-stepped collision integration
  const SUBS = 3;
  const sdt = dt / SUBS;
  const walls = getDynamicWalls(levelTime);

  for (let s = 0; s < SUBS; s++) {
    ball.x += ball.vx * sdt;
    ball.y += ball.vy * sdt;

    const pad = 16;
    if (ball.x - BALL_R < pad) {
      ball.x = pad + BALL_R;
      if (Math.abs(ball.vx) > 95) playWallHit(Math.abs(ball.vx));
      ball.vx = Math.abs(ball.vx) * 0.48;
    } else if (ball.x + BALL_R > BOARD_W - pad) {
      ball.x = BOARD_W - pad - BALL_R;
      if (Math.abs(ball.vx) > 95) playWallHit(Math.abs(ball.vx));
      ball.vx = -Math.abs(ball.vx) * 0.48;
    }
    if (ball.y - BALL_R < pad) {
      ball.y = pad + BALL_R;
      if (Math.abs(ball.vy) > 95) playWallHit(Math.abs(ball.vy));
      ball.vy = Math.abs(ball.vy) * 0.48;
    } else if (ball.y + BALL_R > BOARD_H - pad) {
      ball.y = BOARD_H - pad - BALL_R;
      if (Math.abs(ball.vy) > 95) playWallHit(Math.abs(ball.vy));
      ball.vy = -Math.abs(ball.vy) * 0.48;
    }

    for (const w of walls) {
      const cx = Math.max(w.x, Math.min(ball.x, w.x + w.w));
      const cy = Math.max(w.y, Math.min(ball.y, w.y + w.h));
      const dx = ball.x - cx;
      const dy = ball.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < BALL_R * BALL_R) {
        const d = Math.sqrt(d2) || 0.001;
        const nx = dx / d;
        const ny = dy / d;
        ball.x += nx * (BALL_R - d);
        ball.y += ny * (BALL_R - d);
        const vn = ball.vx * nx + ball.vy * ny;
        if (vn < 0) {
          if (Math.abs(vn) > 110) playWallHit(Math.abs(vn));
          const rest = w.moving ? 0.65 : 0.46;
          ball.vx -= (1 + rest) * vn * nx;
          ball.vy -= (1 + rest) * vn * ny;
        }
      }
    }

    level.bumpers.forEach((b, idx) => {
      const dx = ball.x - b.x;
      const dy = ball.y - b.y;
      const d = Math.hypot(dx, dy) || 0.001;
      const minD = BALL_R + b.r;
      if (d < minD) {
        const nx = dx / d;
        const ny = dy / d;
        ball.x = b.x + nx * minD;
        ball.y = b.y + ny * minD;
        ball.vx = nx * b.power;
        ball.vy = ny * b.power;
        bumperPulse[idx] = 1;
        shell.sfx.clang();
        triggerShake(0.22, 0.14);
        spawnParticles(b.x + nx * b.r, b.y + ny * b.r, '#f59e0b', 16, 220);
      }
    });
  }

  // Real physical 3D steel ball rolling rotation!
  const dx3 = (ball.x - prevX) * S;
  const dz3 = (ball.y - prevY) * S;
  const rollDist = Math.hypot(dx3, dz3);
  if (rollDist > 0.0001) {
    _rollAxis.set(dz3 / rollDist, 0, -dx3 / rollDist);
    _rollQuat.setFromAxisAngle(_rollAxis, rollDist / BALL_R_3D);
    ballSphere.quaternion.premultiply(_rollQuat);
  }

  // Subtle marble trail beads
  trailTimer += dt;
  if (spd > 65 && trailTimer >= 0.025) {
    trailTimer = 0;
    const tMat = new THREE.MeshBasicMaterial({
      color: level.theme === 'neon' ? 0x38bdf8 : 0xfff7d6,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const tMesh = new THREE.Mesh(trailGeo, tMat);
    tMesh.position.set(bx(ball.x), BALL_R_3D * 0.45 + ball.z * S, bz(ball.y));
    particlesGroup.add(tMesh);
    trailMeshes.push({ mesh: tMesh, mat: tMat, life: 0.28 });
    if (trailMeshes.length > 22) {
      const old = trailMeshes.shift();
      particlesGroup.remove(old.mesh);
      old.mat.dispose();
    }
  }

  // Speed boost strips
  if (ball.z < 10) {
    for (const st of level.boosts) {
      if (ball.x >= st.x && ball.x <= st.x + st.w && ball.y >= st.y && ball.y <= st.y + st.h) {
        ball.vx += st.dx * st.force * dt * 3.4;
        ball.vy += st.dy * st.force * dt * 3.4;
        if (totalTime - lastBoostSfx > 0.24) {
          lastBoostSfx = totalTime;
          shell.sfx.whoosh(1.35);
          spawnParticles(ball.x, ball.y, '#38bdf8', 9, 165);
        }
      }
    }
  }

  // Collectable 3D Golden Stars
  for (let i = 0; i < runtimeStars.length; i++) {
    const st = runtimeStars[i];
    if (st.collected) continue;
    const d = Math.hypot(ball.x - st.x, ball.y - st.y);
    if (d < BALL_R + 22) {
      st.collected = true;
      const count = runtimeStars.filter((s) => s.collected).length;
      shell.sfx.chime(count * 2 + 2);
      spawnParticles(st.x, st.y, '#facc15', 22, 220);
      addFloatText(st.x, st.y - 12, '★ STAR!', '#facc15');
    }
  }

  // Pitfalls (safely jumped over if airborne z >= 10!)
  if (ball.z < 10) {
    for (const h of level.holes) {
      const dx = h.x - ball.x;
      const dy = h.y - ball.y;
      const d = Math.hypot(dx, dy);
      if (d < h.r + 12 && d > 1) {
        const pull = ((h.r + 12 - d) / (h.r + 12)) * 680;
        ball.vx += (dx / d) * pull * dt;
        ball.vy += (dy / d) * pull * dt;
      }
      if (d < h.r - 3) {
        falls++;
        mode = 'falling';
        ball.fallProgress = 0;
        ball.fallHole = h;
        shell.sfx.fail();
        triggerShake(0.32, 0.22);
        flashColor = '#f87171';
        flashAlpha = 0.24;
        addFloatText(h.x, h.y - 18, '掉入陷阱!', '#f87171');
        updateHud();
        return;
      }
    }
  }

  // Moving lasers (safely jumped over if airborne z >= 14!)
  if (ball.z < 14) {
    for (const ls of level.lasers) {
      const { on } = isLaserActive(ls, levelTime);
      if (!on) continue;
      const d = distPointToSegment(ball.x, ball.y, ls.x1, ls.y1, ls.x2, ls.y2);
      if (d < BALL_R + 4) {
        falls++;
        shell.sfx.boom();
        triggerShake(0.38, 0.26);
        flashColor = '#fb7185';
        flashAlpha = 0.34;
        spawnParticles(ball.x, ball.y, '#fb7185', 24, 240);
        addFloatText(ball.x, ball.y - 18, '激光击中!', '#fb7185');
        resetBallToStart();
        updateHud();
        return;
      }
    }
  }

  // Glowing Exit Goal Vortex
  const gdx = level.goal.x - ball.x;
  const gdy = level.goal.y - ball.y;
  const gd = Math.hypot(gdx, gdy);
  if (gd < level.goal.r + 22 && gd > 1) {
    ball.vx += (gdx / gd) * 420 * dt;
    ball.vy += (gdy / gd) * 420 * dt;
  }
  if (gd < level.goal.r - 4 && ball.z < 20) {
    completeLevel();
  }

  updateHud();
}

// ==================== 3D SCENE SYNC & 2D HUD OVERLAY ====================
const _proj = new THREE.Vector3();

function sync3DVisuals() {
  // Genuine 3D mechanical board tilt matching Roll & Pitch!
  boardPivot.rotation.z = -tilt.x * MAX_TILT_RAD;
  boardPivot.rotation.x = tilt.y * MAX_TILT_RAD;

  // Turn the physical brass gimbal handwheels smoothly as the board tilts!
  gimbalKnobR.rotation.x = tilt.y * 2.8;
  gimbalKnobF.rotation.z = -tilt.x * 2.8;

  // Animate scrolling chevron texture on boost pads
  boostChevronTex.offset.x = -(totalTime * 1.45) % 1;

  // Flicker warm parlor lanterns gently
  lanternLightL.intensity = 13 + Math.sin(totalTime * 6.2) * 1.4;
  lanternLightR.intensity = 13 + Math.cos(totalTime * 5.7) * 1.4;

  // Position steel ball bearing (real 3D drop down through hole when falling!)
  const fallDrop = mode === 'falling' ? ball.fallProgress * ball.fallProgress * 1.35 : 0;
  const ballY = BALL_R_3D + ball.z * S * 1.35 - fallDrop;
  ballGroup.position.set(bx(ball.x), ballY, bz(ball.y));
  const fallScale = mode === 'falling' ? Math.max(0.2, 1 - ball.fallProgress * 0.55) : 1;
  ballGroup.scale.setScalar(fallScale);

  // Magnetic brake ring & airborne hop aura
  const braking = (imuBrake || keys.has('ShiftLeft') || keys.has('ShiftRight')) && mode === 'playing';
  brakeRing.position.x = bx(ball.x);
  brakeRing.position.z = bz(ball.y);
  brakeRingMat.opacity = braking ? 0.65 + Math.sin(totalTime * 16) * 0.2 : 0;
  brakeRing.scale.setScalar(braking ? 1 + Math.sin(totalTime * 16) * 0.08 : 1);

  hopAura.position.x = bx(ball.x);
  hopAura.position.z = bz(ball.y);
  hopAuraMat.opacity = ball.z > 2 && mode === 'playing' ? Math.min(0.65, ball.z * 0.015) : 0;
  hopAura.scale.setScalar(1 + ball.z * 0.01);

  // Sliding gates
  for (const item of dynGateMeshes) {
    const g = item.gate;
    const off = Math.sin(levelTime * g.speed + g.phase) * g.amp;
    item.mesh.position.x = bx(g.x + g.w * 0.5 + (g.axis === 'x' ? off : 0));
    item.mesh.position.z = bz(g.y + g.h * 0.5 + (g.axis === 'y' ? off : 0));
  }

  // Bumper bounce pulses
  for (let i = 0; i < dynBumperMeshes.length; i++) {
    const p = bumperPulse[i] || 0;
    const item = dynBumperMeshes[i];
    const sc = 1 + p * 0.22;
    item.group.scale.set(sc, 1 - p * 0.14, sc);
    item.shockMat.opacity = p * 0.85;
    item.shock.scale.setScalar(1 + (1 - p) * 1.5);
  }

  // Pulsing lasers
  for (const item of dynLaserMeshes) {
    const { on, warning } = isLaserActive(item.ls, levelTime);
    item.beamOuter.visible = on;
    item.beamCore.visible = on;
    item.warnBeam.visible = warning && Math.floor(totalTime * 14) % 2 === 0;
    item.ledMat.color.setHex(on ? 0xfb7185 : warning ? 0xfbbf24 : 0x64748b);
    if (on) {
      const pulse = 0.88 + Math.sin(totalTime * 34) * 0.16;
      item.beamOuter.scale.set(pulse, 1, pulse);
    }
  }

  // Spinning 3D metallic golden stars
  for (let i = 0; i < dynStarMeshes.length; i++) {
    const st = runtimeStars[i];
    const item = dynStarMeshes[i];
    const active = !st || !st.collected;
    item.group.visible = active;
    if (active) {
      item.starMesh.rotation.x = 0.28;
      item.starMesh.rotation.y = totalTime * 2.4 + i * 1.1;
      item.group.position.y = 0.64 + Math.sin(totalTime * 3.8 + item.baseX * 0.02) * 0.11;
      item.auraRing.rotation.z = totalTime * 1.6;
    }
  }

  // Goal vortex rings & shimmer
  if (goalVisual) {
    goalVisual.ring2.rotation.z = totalTime * 2.8;
    goalVisual.ring3.rotation.z = -totalTime * 3.9;
    goalVisual.beam.material.opacity = 0.14 + Math.sin(totalTime * 5) * 0.05;
  }

  // Micro camera impact shake
  updateCameraFraming();
  if (shakeTime > 0) {
    camera.position.x += (Math.random() - 0.5) * shakeAmp;
    camera.position.y += (Math.random() - 0.5) * shakeAmp;
  }
}

function drawHud2D() {
  hctx.clearRect(0, 0, viewW, viewH);

  // Subtle screen impact flash
  if (flashAlpha > 0) {
    hctx.save();
    hctx.fillStyle = flashColor;
    hctx.globalAlpha = flashAlpha * 0.45;
    hctx.fillRect(0, 0, viewW, viewH);
    hctx.restore();
  }

  // Project 3D board floating callouts cleanly onto 2D HUD canvas
  if (floatTexts.length > 0) {
    boardPivot.updateMatrixWorld(true);
    for (const f of floatTexts) {
      _proj.set(bx(f.x), f.z * S, bz(f.y));
      boardPivot.localToWorld(_proj);
      _proj.project(camera);
      const sx = (_proj.x * 0.5 + 0.5) * viewW;
      const sy = (-_proj.y * 0.5 + 0.5) * viewH;

      hctx.save();
      hctx.globalAlpha = Math.max(0, f.life / f.maxLife);
      hctx.font = '900 22px sans-serif';
      hctx.textAlign = 'center';
      hctx.lineWidth = 5;
      hctx.strokeStyle = 'rgba(0,0,0,0.72)';
      hctx.strokeText(f.text, sx, sy);
      hctx.fillStyle = f.color;
      hctx.fillText(f.text, sx, sy);
      hctx.restore();
    }
  }
}

// ==================== BOOT LEVEL 1 PREVIEW & START MAIN LOOP ====================
runtimeStars = level.stars.map((s) => ({ ...s, collected: false, anim: 0 }));
bumperPulse = level.bumpers.map(() => 0);
buildLevel3D(level);
resetBallToStart();
loadOpenSourceAssets();

let lastNow = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;
  stepPhysics(dt);
  sync3DVisuals();
  renderer.render(scene, camera);
  drawHud2D();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
