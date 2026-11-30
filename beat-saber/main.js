// 3D 霓虹光剑音游 (Neon Saber 3D PBR — Photorealistic Synthwave Cyber Concert Tunnel)
// Open-source 3D assets streamed over HTTPS CDNs:
// - Stage Architecture: Quaternius CC0 modular_sci_fi (Column_1, Column_2, Details_Hexagon) & cyberpunk_pack (Light_Street_1, Light_Square)
// - IBL & PBR Textures: Poly Haven CC0 neon_photostudio_1k.hdr + hangar_concrete_floor_nor_gl_1k.jpg
// - Preserves 100% of tracks.js synthwave charts, VoiceStickGameShell single/dual StickS3 motion physics, and keyboard/mouse controls.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SABER_TRACKS, SaberAudioEngine } from './tracks.js';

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
const QUAT_CDN = 'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb';

// ============================================================
// Fast 6-Axis Gyro Sweep Angle Detector (Preserved 100%)
// ============================================================
class SaberSwipeDetector {
  constructor(hand, onSwipe) {
    this.hand = hand; // 'rightHand' | 'leftHand'
    this.onSwipe = onSwipe;
    this.armed = false;
    this.peakSp = 0;
    this.peakVx = 0;
    this.peakVy = 0;
    this.armedMs = 0;
    this.lastFireMs = 0;
    this.cooldownMs = 115;
  }

  push(tracker, nowMs) {
    const [gx, gy, gz] = tracker.gyro;
    const vx = -gy - gz * 0.45;
    const vy = -gx;
    const sp = Math.hypot(vx, vy);

    if (nowMs - this.lastFireMs < this.cooldownMs) return;

    if (!this.armed) {
      if (sp > 175) {
        this.armed = true;
        this.armedMs = nowMs;
        this.peakSp = sp;
        this.peakVx = vx;
        this.peakVy = vy;
      }
      return;
    }

    if (sp > this.peakSp) {
      this.peakSp = sp;
      this.peakVx = vx;
      this.peakVy = vy;
    }

    if (sp < this.peakSp * 0.78 || nowMs - this.armedMs >= 26) {
      this.armed = false;
      this.lastFireMs = nowMs;
      const angle = Math.atan2(this.peakVy, this.peakVx); // screen coords (+x right, +y down)
      const dir = angleToDirection(angle);
      this.onSwipe(this.hand, dir, angle, this.peakSp);
    }
  }
}

function angleToDirection(rad) {
  const deg = (rad * 180) / Math.PI;
  if (deg >= -45 && deg <= 45) return 'right';
  if (deg > 45 && deg < 135) return 'down';
  if (deg >= 135 || deg <= -135) return 'left';
  return 'up';
}

function dirToArrowRotZ(dir) {
  // Base arrow points +X (right) in Three.js (+X right, +Y up)
  if (dir === 'right') return 0;
  if (dir === 'up') return Math.PI / 2;
  if (dir === 'left') return Math.PI;
  if (dir === 'down') return -Math.PI / 2;
  return 0;
}

// ============================================================
// 3D Tunnel & Timing Constants
// ============================================================
const APPROACH_SEC = 1.65;
const SPAWN_Z = 34;
const STRIKE_Z = 2.4;
const SPEED_Z = (SPAWN_Z - STRIKE_Z) / APPROACH_SEC;
const HIT_WINDOW_SEC = 0.25;

// 4 horizontal lanes & 2 heights in real 3D meters (+Y up, -Z forward)
const LANE_X = [-1.52, -0.51, 0.51, 1.52];
const ROW_Y = [1.05, 1.92]; // row 0 = lower chest, row 1 = upper shoulder

// DOM Refs (all existing HUD IDs preserved!)
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('beat-saber-loading');

const playHud = document.getElementById('playHud');
const startOverlay = document.getElementById('startOverlay');
const resultOverlay = document.getElementById('resultOverlay');
const trackListEl = document.getElementById('trackList');
const modeSwitchEl = document.getElementById('modeSwitch');

const hudTrackName = document.getElementById('hudTrackName');
const hudModePill = document.getElementById('hudModePill');
const hudScore = document.getElementById('hudScore');
const hudCombo = document.getElementById('hudCombo');
const hudMult = document.getElementById('hudMult');
const hudEnergyPct = document.getElementById('hudEnergyPct');
const hudEnergyFill = document.getElementById('hudEnergyFill');
const hudLeanDot = document.getElementById('hudLeanDot');
const btnHudModeToggle = document.getElementById('btnHudModeToggle');

const audio = new SaberAudioEngine();

const state = {
  mode: 'menu', // 'menu' | 'playing' | 'result'
  saberMode: 'single', // 'single' | 'dual'
  manualModeOverride: false,
  selectedTrackIdx: 0,
  track: null,
  cubes: [],
  walls: [],
  score: 0,
  combo: 0,
  maxCombo: 0,
  cuts: 0,
  misses: 0,
  dodges: 0,
  energy: 80,
  width: window.innerWidth,
  height: window.innerHeight,
  leanX: 0,
  imuLeanTarget: 0,
  hasImuStream: false,
  keyLeanLeft: false,
  keyLeanRight: false,
  wallDamageFlash: 0,
  screenShake: 0,
  sabers: {
    left: { x: -0.65, y: 0.25, angle: -0.35, slashTimer: 0, slashAngle: 0, slashDir: 'down' },
    right: { x: 0.65, y: 0.25, angle: 0.35, slashTimer: 0, slashAngle: 0, slashDir: 'down' },
  },
  callouts: [],
  mouseDown: false,
  mouseLastX: 0,
  mouseLastY: 0,
  mouseLastSlashMs: 0,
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
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x090418);
scene.fog = new THREE.FogExp2(0x120624, 0.0175);

const camera = new THREE.PerspectiveCamera(62, state.width / state.height, 0.15, 160);
camera.position.set(0, 1.68, 2.05);
camera.lookAt(0, 1.32, -16);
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

// Synthwave Concert Stage Lighting
const hemiLight = new THREE.HemisphereLight(0xc084fc, 0x160a2e, 1.1);
scene.add(hemiLight);

const keyDirLight = new THREE.DirectionalLight(0xe0e7ff, 1.45);
keyDirLight.position.set(4, 14, 6);
keyDirLight.castShadow = true;
keyDirLight.shadow.mapSize.set(1024, 1024);
keyDirLight.shadow.camera.near = 1;
keyDirLight.shadow.camera.far = 42;
keyDirLight.shadow.camera.left = -7;
keyDirLight.shadow.camera.right = 7;
keyDirLight.shadow.camera.top = 10;
keyDirLight.shadow.camera.bottom = -16;
keyDirLight.shadow.bias = -0.0005;
scene.add(keyDirLight);

const leftNeonLight = new THREE.PointLight(0xfb2c65, 22, 28, 1.5);
leftNeonLight.position.set(-4.2, 2.8, -6.5);
scene.add(leftNeonLight);

const rightNeonLight = new THREE.PointLight(0x38bdf8, 22, 28, 1.5);
rightNeonLight.position.set(4.2, 2.8, -6.5);
scene.add(rightNeonLight);

const farVioletLight = new THREE.PointLight(0xc084fc, 34, 48, 1.3);
farVioletLight.position.set(0, 5.2, -26);
scene.add(farVioletLight);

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
// PROCEDURAL PBR RUNWAY, SYNTHWAVE SUN & WALL TEXTURES
// ============================================================
function makeRunwayEmissiveTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#04020a';
  g.fillRect(0, 0, 512, 512);

  // Subtle synth grid cells
  g.strokeStyle = 'rgba(139, 92, 246, 0.25)';
  g.lineWidth = 2;
  for (let y = 0; y < 512; y += 64) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(512, y);
    g.stroke();
  }

  // Outer crimson & cyan laser runway borders
  const borderL = g.createLinearGradient(0, 0, 42, 0);
  borderL.addColorStop(0, '#fb2c65');
  borderL.addColorStop(1, 'rgba(251, 44, 101, 0)');
  g.fillStyle = borderL;
  g.fillRect(0, 0, 42, 512);

  const borderR = g.createLinearGradient(470, 0, 512, 0);
  borderR.addColorStop(0, 'rgba(56, 189, 248, 0)');
  borderR.addColorStop(1, '#38bdf8');
  g.fillStyle = borderR;
  g.fillRect(470, 0, 42, 512);

  // Crisp 4-lane divider glowing rails
  g.fillStyle = '#fb2c65';
  g.fillRect(10, 0, 6, 512);
  g.fillStyle = '#38bdf8';
  g.fillRect(496, 0, 6, 512);

  g.fillStyle = 'rgba(192, 132, 252, 0.72)';
  g.fillRect(254, 0, 4, 512);

  g.fillStyle = 'rgba(56, 189, 248, 0.35)';
  g.fillRect(132, 0, 3, 512);
  g.fillRect(377, 0, 3, 512);

  // Scrolling subtle forward chevron accents along center strip
  g.strokeStyle = 'rgba(192, 132, 252, 0.35)';
  g.lineWidth = 4;
  for (let y = 32; y < 512; y += 128) {
    g.beginPath();
    g.moveTo(190, y + 26);
    g.lineTo(256, y);
    g.lineTo(322, y + 26);
    g.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeSynthSunTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 512);

  // Outer halo
  const halo = g.createRadialGradient(256, 256, 120, 256, 256, 250);
  halo.addColorStop(0, 'rgba(251, 44, 101, 0.52)');
  halo.addColorStop(0.6, 'rgba(192, 132, 252, 0.18)');
  halo.addColorStop(1, 'rgba(192, 132, 252, 0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, 512, 512);

  // Main outrun gradient disc
  g.save();
  g.beginPath();
  g.arc(256, 256, 175, 0, Math.PI * 2);
  g.clip();
  const grad = g.createLinearGradient(0, 81, 0, 431);
  grad.addColorStop(0, '#fef08a');
  grad.addColorStop(0.35, '#fb923c');
  grad.addColorStop(0.68, '#fb2c65');
  grad.addColorStop(1, '#7e22ce');
  g.fillStyle = grad;
  g.fillRect(80, 80, 352, 352);

  // Retro scanline slice cutouts in bottom half
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 6; i++) {
    const sy = 266 + i * 27;
    g.fillRect(60, sy, 392, 4 + i * 2.5);
  }
  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWallHazardTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(251, 44, 101, 0.22)';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(255, 160, 205, 0.55)';
  g.lineWidth = 10;
  for (let i = -256; i < 512; i += 36) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 256, 256);
    g.stroke();
  }
  // Subtle scanlines
  g.fillStyle = 'rgba(255, 255, 255, 0.14)';
  for (let y = 0; y < 256; y += 8) g.fillRect(0, y, 256, 2);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================
// 3D CYBERPUNK CONCERT TUNNEL STAGE
// ============================================================
const runwayEmissiveTex = makeRunwayEmissiveTexture();
const runwayMat = new THREE.MeshPhysicalMaterial({
  color: 0x0b0a18,
  emissive: 0xffffff,
  emissiveMap: runwayEmissiveTex,
  emissiveIntensity: 0.92,
  metalness: 0.72,
  roughness: 0.16,
  clearcoat: 1.0,
  clearcoatRoughness: 0.1,
});
const runwayMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.3, 74), runwayMat);
runwayMesh.rotation.x = -Math.PI / 2;
runwayMesh.position.set(0, 0, -32);
runwayMesh.receiveShadow = true;
scene.add(runwayMesh);

// Glossy dark side catwalks flanking the main runway
const sideFloorMat = new THREE.MeshStandardMaterial({
  color: 0x080614,
  metalness: 0.55,
  roughness: 0.35,
});
for (const side of [-1, 1]) {
  const catwalk = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.35, 74), sideFloorMat);
  catwalk.position.set(side * 5.65, -0.18, -32);
  catwalk.receiveShadow = true;
  scene.add(catwalk);

  // Continuous neon runway curb rail
  const curbRail = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.14, 74),
    new THREE.MeshStandardMaterial({
      color: side < 0 ? 0xfb2c65 : 0x38bdf8,
      emissive: side < 0 ? 0xfb2c65 : 0x38bdf8,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    })
  );
  curbRail.position.set(side * 2.7, 0.06, -32);
  scene.add(curbRail);
}

// Distant Synthwave Outrun Horizon Sun + Glowing Mountain Silhouettes
const sunDiscMat = new THREE.MeshBasicMaterial({
  map: makeSynthSunTexture(),
  transparent: true,
  depthWrite: false,
  fog: false,
});
const sunDisc = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), sunDiscMat);
sunDisc.position.set(0, 7.6, -64);
scene.add(sunDisc);

// Subtle glowing starfield particles high above the cyber tunnel
{
  const starCount = 260;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  const palette = [new THREE.Color(0xfb2c65), new THREE.Color(0x38bdf8), new THREE.Color(0xc084fc), new THREE.Color(0xfef08a)];
  for (let i = 0; i < starCount; i++) {
    starPos[i * 3] = (Math.random() - 0.5) * 76;
    starPos[i * 3 + 1] = 4 + Math.random() * 28;
    starPos[i * 3 + 2] = -12 - Math.random() * 68;
    const c = palette[i % palette.length];
    starCol[i * 3] = c.r;
    starCol[i * 3 + 1] = c.g;
    starCol[i * 3 + 2] = c.b;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ size: 0.24, vertexColors: true, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
  );
  scene.add(stars);
}

// Strike Zone Laser Gate at worldZ = -STRIKE_Z
const strikeGateGroup = new THREE.Group();
strikeGateGroup.position.set(0, 0, -STRIKE_Z);
const strikeStripMat = new THREE.MeshBasicMaterial({
  color: 0xe9d5ff,
  transparent: true,
  opacity: 0.72,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const strikeFloorBar = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.04, 0.08), strikeStripMat);
strikeFloorBar.position.y = 0.025;
strikeGateGroup.add(strikeFloorBar);

const bracketMat = new THREE.MeshStandardMaterial({
  color: 0xc084fc,
  emissive: 0xc084fc,
  emissiveIntensity: 1.5,
  metalness: 0.8,
  roughness: 0.2,
});
for (const sx of [-2.22, 2.22]) {
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.055, 2.35, 0.055), bracketMat);
  post.position.set(sx, 1.35, 0);
  strikeGateGroup.add(post);
}
scene.add(strikeGateGroup);

// Scrolling 3D Cyber Tunnel Bays (populated with real Quaternius GLB models!)
const BAY_COUNT = 10;
const BAY_SPACING = 5.8;
const TUNNEL_SPAN = BAY_COUNT * BAY_SPACING;
const tunnelBays = [];
const equalizerBars = [];

const archFrameMat = new THREE.MeshStandardMaterial({
  color: 0x1e1636,
  metalness: 0.85,
  roughness: 0.22,
});
const archGlowMatRed = new THREE.MeshStandardMaterial({
  color: 0xfb2c65,
  emissive: 0xfb2c65,
  emissiveIntensity: 1.65,
  roughness: 0.2,
});
const archGlowMatCyan = new THREE.MeshStandardMaterial({
  color: 0x38bdf8,
  emissive: 0x38bdf8,
  emissiveIntensity: 1.65,
  roughness: 0.2,
});
const archGlowMatViolet = new THREE.MeshStandardMaterial({
  color: 0xc084fc,
  emissive: 0xc084fc,
  emissiveIntensity: 1.45,
  roughness: 0.2,
});

for (let i = 0; i < BAY_COUNT; i++) {
  const bay = new THREE.Group();
  bay.position.z = 2 - i * BAY_SPACING;

  // Overhead octagonal neon truss frame (instant geometry even before GLBs finish!)
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.14, 0.18), archFrameMat);
  topBeam.position.set(0, 5.2, 0);
  const topNeon = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.06, 0.08), archGlowMatViolet);
  topNeon.position.set(0, 5.1, 0.08);
  bay.add(topBeam, topNeon);

  for (const side of [-1, 1]) {
    // Slanted upper shoulder strut
    const strut = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.13, 0.16), archFrameMat);
    strut.position.set(side * 4.35, 4.35, 0);
    strut.rotation.z = side * -0.68;
    bay.add(strut);

    // Audio-reactive vertical neon equalizer light pillar
    const eqMat = side < 0 ? archGlowMatRed : archGlowMatCyan;
    const eqBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 0.14), eqMat);
    eqBar.position.set(side * 3.35, 1.2, 0);
    bay.add(eqBar);
    equalizerBars.push({ mesh: eqBar, side, idx: i });
  }

  // Dedicated slots where real Quaternius GLBs mount when loaded
  const modelSlot = new THREE.Group();
  bay.add(modelSlot);

  scene.add(bay);
  tunnelBays.push({ group: bay, modelSlot, index: i });
}

// ============================================================
// SYNTHWAVE CYBER-NIGHT SKY DOME (ZERO STUDIO SOFTBOX WALLS!)
// ============================================================
function makeSynthSkyDome() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#04010d');
  grad.addColorStop(0.38, '#100426');
  grad.addColorStop(0.49, '#2d0a4e');
  grad.addColorStop(0.53, '#4c0d48');
  grad.addColorStop(0.60, '#140526');
  grad.addColorStop(1.0, '#04020a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.SphereGeometry(96, 32, 20),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false })
  );
}
scene.add(makeSynthSkyDome());

// ============================================================
// OPEN-SOURCE 3D MODEL BANK (QUATERNIUS + POLY HAVEN STAGED)
// ============================================================
const modelBank = {
  column1: null,
  column2: null,
  hexPanel: null,
  streetLight: null,
  lightSquare: null,
};

function styleCyberMesh(root, accentHex, emissiveStrength = 0.22) {
  root.traverse((o) => {
    if (o.isMesh && o.material) {
      o.material = o.material.clone();
      if (o.material.color) o.material.color.multiplyScalar(0.32);
      o.material.metalness = 0.78;
      o.material.roughness = 0.24;
      o.material.emissive = new THREE.Color(accentHex);
      o.material.emissiveIntensity = emissiveStrength;
    }
  });
}

function populateTunnelModels() {
  for (const bay of tunnelBays) {
    while (bay.modelSlot.children.length > 0) {
      bay.modelSlot.remove(bay.modelSlot.children[0]);
    }
    const i = bay.index;

    // Quaternius Column_1 / Column_2 styled as dark anodized cyber-steel monoliths
    const colSrc = (i % 2 === 1 && modelBank.column2) ? modelBank.column2 : modelBank.column1;
    if (colSrc) {
      for (const side of [-1, 1]) {
        const col = fitModel(colSrc, 5.4, { groundBottom: true, rotY: side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5, castShadow: false });
        col.position.set(side * 4.75, 0, 0);
        styleCyberMesh(col, side < 0 ? 0x4c0925 : 0x082f4e, 0.28);
        bay.modelSlot.add(col);
      }
    }

    // Quaternius Details_Hexagon futuristic hexagonal cyber wall panels angled inward
    if (modelBank.hexPanel) {
      for (const side of [-1, 1]) {
        const hex = fitModel(modelBank.hexPanel, 2.35, { groundBottom: false, rotY: side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5, castShadow: false });
        hex.position.set(side * 5.25, 2.75, -BAY_SPACING * 0.5);
        hex.rotation.z = side * -0.18;
        styleCyberMesh(hex, side < 0 ? 0x9f1239 : 0x0369a1, 0.55);
        bay.modelSlot.add(hex);
      }
    }

    // Quaternius Cyberpunk Light_Street_1 arching over alternating bays
    if (modelBank.streetLight && i % 2 === 0) {
      for (const side of [-1, 1]) {
        const lamp = fitModel(modelBank.streetLight, 6.2, {
          groundBottom: true,
          rotY: side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
          castShadow: false,
        });
        lamp.position.set(side * 5.95, 0, -1.6);
        styleCyberMesh(lamp, side < 0 ? 0xfb2c65 : 0x38bdf8, 0.35);
        bay.modelSlot.add(lamp);
      }
    }

    // Stage-2 Cyberpunk Light_Square mounted as overhead stage spotlights on odd bays
    if (modelBank.lightSquare && i % 2 === 1) {
      const sq = fitModel(modelBank.lightSquare, 1.35, { groundBottom: false, rotY: 0, castShadow: false });
      sq.position.set(0, 5.05, 0);
      sq.rotation.x = Math.PI * 0.5;
      styleCyberMesh(sq, 0xc084fc, 0.45);
      bay.modelSlot.add(sq);
    }
  }
}

async function loadOpenSourceAssets() {
  const loadGltf = (url) => gltfLoader.loadAsync(url).then((g) => g.scene).catch((e) => {
    console.warn('3D model load failed:', url, e);
    return null;
  });
  const loadTex = (url, repX, repY, srgb) => texLoader.loadAsync(url).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }).catch(() => null);

  // Stage 1: Hero cyberpunk tunnel models + neon_photostudio HDRI IBL!
  await Promise.all([
    loadGltf(`${QUAT_CDN}/modular_sci_fi/Column_1.glb`).then((s) => { modelBank.column1 = s; populateTunnelModels(); }),
    loadGltf(`${QUAT_CDN}/modular_sci_fi/Details_Hexagon.glb`).then((s) => { modelBank.hexPanel = s; populateTunnelModels(); }),
    loadGltf(`${QUAT_CDN}/cyberpunk_pack/Light_Street_1.glb`).then((s) => { modelBank.streetLight = s; populateTunnelModels(); }),
    new HDRLoader()
      .setCrossOrigin('anonymous')
      .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/neon_photostudio_1k.hdr`)
      .then((hdrTex) => {
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        scene.environment = pmrem.fromEquirectangular(hdrTex).texture;
        scene.environmentIntensity = 1.25;
      })
      .catch(() => {}),
  ]);

  if (loadingPill) loadingPill.hidden = true;

  // Stage 2 (after Stage 1 completes): secondary columns, stage beacons & concrete normal map!
  Promise.all([
    loadGltf(`${QUAT_CDN}/modular_sci_fi/Column_2.glb`).then((s) => { modelBank.column2 = s; populateTunnelModels(); }),
    loadGltf(`${QUAT_CDN}/cyberpunk_pack/Light_Square.glb`).then((s) => { modelBank.lightSquare = s; populateTunnelModels(); }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/hangar_concrete_floor/hangar_concrete_floor_nor_gl_1k.jpg`, 2, 22, false).then((t) => {
      if (t) {
        runwayMat.normalMap = t;
        runwayMat.normalScale = new THREE.Vector2(0.35, 0.35);
        runwayMat.needsUpdate = true;
      }
    }),
  ]);
}
loadOpenSourceAssets();

// ============================================================
// 3D BEVELED METALLIC NOTE BLOCKS & TUMBLING SPLIT HALVES
// ============================================================
function createRoundedSquareShape(w, h, r) {
  const s = new THREE.Shape();
  const hw = w * 0.5;
  const hh = h * 0.5;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

const cubeBevelGeo = new THREE.ExtrudeGeometry(createRoundedSquareShape(0.62, 0.62, 0.08), {
  depth: 0.54,
  bevelEnabled: true,
  bevelThickness: 0.08,
  bevelSize: 0.07,
  bevelSegments: 3,
});
cubeBevelGeo.center();

const halfBevelGeo = new THREE.ExtrudeGeometry(createRoundedSquareShape(0.62, 0.27, 0.05), {
  depth: 0.54,
  bevelEnabled: true,
  bevelThickness: 0.06,
  bevelSize: 0.05,
  bevelSegments: 2,
});
halfBevelGeo.center();

const innerPlateGeo = new THREE.BoxGeometry(0.46, 0.46, 0.03);

const arrowShape = new THREE.Shape();
arrowShape.moveTo(0.22, 0);
arrowShape.lineTo(-0.14, 0.21);
arrowShape.lineTo(-0.04, 0);
arrowShape.lineTo(-0.14, -0.21);
arrowShape.closePath();
const arrowGeo = new THREE.ExtrudeGeometry(arrowShape, {
  depth: 0.045,
  bevelEnabled: true,
  bevelThickness: 0.012,
  bevelSize: 0.01,
  bevelSegments: 2,
});
arrowGeo.center();

const anyDotGeo = new THREE.OctahedronGeometry(0.15, 2);

const redBlockMat = new THREE.MeshPhysicalMaterial({
  color: 0xfb2c65,
  emissive: 0xbe123c,
  emissiveIntensity: 0.72,
  metalness: 0.68,
  roughness: 0.16,
  clearcoat: 1.0,
  clearcoatRoughness: 0.08,
});
const blueBlockMat = new THREE.MeshPhysicalMaterial({
  color: 0x38bdf8,
  emissive: 0x0284c7,
  emissiveIntensity: 0.72,
  metalness: 0.68,
  roughness: 0.16,
  clearcoat: 1.0,
  clearcoatRoughness: 0.08,
});
const darkFaceMat = new THREE.MeshStandardMaterial({
  color: 0x0b0718,
  metalness: 0.75,
  roughness: 0.3,
});
const whiteArrowMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  emissive: 0xffffff,
  emissiveIntensity: 2.2,
  roughness: 0.1,
});
const moltenCutMatRed = new THREE.MeshBasicMaterial({ color: 0xffc2d4 });
const moltenCutMatBlue = new THREE.MeshBasicMaterial({ color: 0xcffafe });

const notesGroup = new THREE.Group();
scene.add(notesGroup);
const activeNoteMeshes = new Map(); // cube.id -> THREE.Group

function getOrCreateNoteMesh(cube) {
  let grp = activeNoteMeshes.get(cube.id);
  if (grp) return grp;

  grp = new THREE.Group();
  const isRed = cube.color === 'red';
  const body = new THREE.Mesh(cubeBevelGeo, isRed ? redBlockMat : blueBlockMat);
  body.castShadow = true;
  body.receiveShadow = true;
  grp.add(body);

  const plate = new THREE.Mesh(innerPlateGeo, darkFaceMat);
  plate.position.z = 0.355;
  grp.add(plate);

  if (cube.dir === 'any') {
    const orb = new THREE.Mesh(anyDotGeo, whiteArrowMat);
    orb.position.z = 0.385;
    grp.add(orb);
  } else {
    const arr = new THREE.Mesh(arrowGeo, whiteArrowMat);
    arr.position.z = 0.385;
    arr.rotation.z = dirToArrowRotZ(cube.dir);
    grp.add(arr);
  }

  notesGroup.add(grp);
  activeNoteMeshes.set(cube.id, grp);
  return grp;
}

function removeNoteMesh(cubeId) {
  const grp = activeNoteMeshes.get(cubeId);
  if (grp) {
    notesGroup.remove(grp);
    activeNoteMeshes.delete(cubeId);
  }
}

// ============================================================
// TRANSLUCENT 3D NEON BARRIER WALLS
// ============================================================
const wallHazardTex = makeWallHazardTexture();
const wallBodyMat = new THREE.MeshPhysicalMaterial({
  color: 0xfb2c65,
  emissive: 0xec4899,
  emissiveIntensity: 0.65,
  map: wallHazardTex,
  transparent: true,
  opacity: 0.32,
  roughness: 0.12,
  metalness: 0.1,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const wallEdgeMat = new THREE.LineBasicMaterial({
  color: 0xf9a8d4,
  transparent: true,
  opacity: 0.92,
});

const wallsGroup = new THREE.Group();
scene.add(wallsGroup);
const activeWallMeshes = new Map(); // wall.id -> { group, length }

function getOrCreateWallMesh(wall, length) {
  let entry = activeWallMeshes.get(wall.id);
  if (entry) return entry;

  const wWidth = 2.25;
  const wHeight = 2.75;
  const geo = new THREE.BoxGeometry(wWidth, wHeight, length);
  const mesh = new THREE.Mesh(geo, wallBodyMat);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), wallEdgeMat);
  const grp = new THREE.Group();
  grp.add(mesh, edges);
  wallsGroup.add(grp);

  entry = { group: grp, geo, edgesGeo: edges.geometry, length };
  activeWallMeshes.set(wall.id, entry);
  return entry;
}

function clearAllWallMeshes() {
  for (const [, entry] of activeWallMeshes) {
    wallsGroup.remove(entry.group);
    entry.geo.dispose();
    entry.edgesGeo.dispose();
  }
  activeWallMeshes.clear();
}

function clearAllNoteMeshes() {
  for (const [, grp] of activeNoteMeshes) {
    notesGroup.remove(grp);
  }
  activeNoteMeshes.clear();
}

// ============================================================
// 3D TUMBLING SPLIT HALVES, SLASH SHOCKWAVES & PLASMA SPARKS
// ============================================================
const fxGroup = new THREE.Group();
scene.add(fxGroup);

const splitHalves3D = [];
const slashBursts3D = [];
const sparks3D = [];

const cutPlaneGeo = new THREE.PlaneGeometry(0.60, 0.52);
const sparkStreakGeo = new THREE.BoxGeometry(0.045, 0.045, 0.28);
const ringFxGeo = new THREE.RingGeometry(0.32, 0.44, 28);
const slashArcGeo = new THREE.PlaneGeometry(2.4, 0.16);

function spawn3DSplitHalves(cube, slashAngleScreen) {
  const wx = LANE_X[cube.lane];
  const wy = ROW_Y[cube.row];
  const wz = -STRIKE_Z;
  const isRed = cube.color === 'red';
  const mainHex = isRed ? 0xfb2c65 : 0x38bdf8;
  const rot3d = -slashAngleScreen;

  // Normal perpendicular to cut plane in XY (+X right, +Y up)
  const nx = -Math.sin(rot3d);
  const ny = Math.cos(rot3d);

  for (const side of [-1, 1]) {
    const grp = new THREE.Group();
    const halfMat = (isRed ? redBlockMat : blueBlockMat).clone();
    halfMat.transparent = true;
    halfMat.opacity = 1;
    const mesh = new THREE.Mesh(halfBevelGeo, halfMat);
    grp.add(mesh);

    // Glowing white-hot severed plasma interior seam!
    const cutMat = (isRed ? moltenCutMatRed : moltenCutMatBlue).clone();
    cutMat.transparent = true;
    const cutFace = new THREE.Mesh(cutPlaneGeo, cutMat);
    cutFace.rotation.x = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    cutFace.position.y = side > 0 ? -0.175 : 0.175;
    grp.add(cutFace);

    grp.position.set(wx + nx * side * 0.18, wy + ny * side * 0.18, wz);
    grp.rotation.z = rot3d;
    fxGroup.add(grp);

    splitHalves3D.push({
      group: grp,
      mats: [halfMat, cutMat],
      vx: nx * side * (3.1 + Math.random() * 1.6) + Math.cos(rot3d) * 1.1,
      vy: ny * side * (2.6 + Math.random() * 1.4) + 1.8,
      vz: 1.4 + Math.random() * 1.8,
      vrx: (Math.random() - 0.5) * 8,
      vry: (Math.random() - 0.5) * 9,
      vrz: side * (5.5 + Math.random() * 4.5),
      life: 0.92,
      maxLife: 0.92,
    });
  }

  // Expanding glowing plasma shockwave ring + bright slash flare plane
  const ringMat = new THREE.MeshBasicMaterial({
    color: mainHex,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(ringFxGeo, ringMat);
  ring.position.set(wx, wy, wz + 0.12);
  fxGroup.add(ring);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(slashArcGeo, beamMat);
  beam.position.set(wx, wy, wz + 0.18);
  beam.rotation.z = rot3d;
  fxGroup.add(beam);

  slashBursts3D.push({ ring, beam, ringMat, beamMat, life: 0.30, maxLife: 0.30 });

  // Explosive 3D additive sparks shooting out from the slice!
  for (let i = 0; i < 22; i++) {
    const a = rot3d + (Math.random() - 0.5) * 1.3 + (i % 2 === 0 ? 0 : Math.PI);
    const sp = 4.2 + Math.random() * 7.5;
    const mat = new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? 0xffffff : mainHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const m = new THREE.Mesh(sparkStreakGeo, mat);
    m.position.set(wx, wy, wz + 0.08);
    const vel = new THREE.Vector3(
      Math.cos(a) * sp,
      Math.sin(a) * sp + 1.2,
      (Math.random() - 0.35) * 5.2
    );
    m.lookAt(m.position.clone().add(vel));
    fxGroup.add(m);
    sparks3D.push({
      mesh: m,
      mat,
      vx: vel.x,
      vy: vel.y,
      vz: vel.z,
      life: 0.35 + Math.random() * 0.32,
      maxLife: 0.67,
    });
  }
  while (sparks3D.length > 120) {
    const old = sparks3D.shift();
    fxGroup.remove(old.mesh);
    old.mat.dispose();
  }
}

// ============================================================
// GLOWING 3D LASER SABERS + VOLUMETRIC RIBBON LIGHT TRAILS
// ============================================================
const TRAIL_SEGMENTS = 10;

function create3DLaserSaber(colorHex) {
  const root = new THREE.Group();
  const bladeLen = 1.48;

  // Machined metallic titanium hilt
  const hiltMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.88,
    roughness: 0.24,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.94,
    roughness: 0.14,
  });

  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.040, 0.34, 16), hiltMat);
  hilt.position.y = -0.17;
  root.add(hilt);

  // Knurled chrome emitter shroud & pommel collar
  const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.06, 16), chromeMat);
  emitter.position.y = 0.01;
  root.add(emitter);

  for (let g = 0; g < 3; g++) {
    const gripRing = new THREE.Mesh(new THREE.TorusGeometry(0.039, 0.006, 8, 16), chromeMat);
    gripRing.rotation.x = Math.PI / 2;
    gripRing.position.y = -0.09 - g * 0.075;
    root.add(gripRing);
  }

  const ringGlowMat = new THREE.MeshBasicMaterial({ color: colorHex });
  const emitterLed = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.008, 8, 18), ringGlowMat);
  emitterLed.rotation.x = Math.PI / 2;
  emitterLed.position.y = 0.042;
  root.add(emitterLed);

  // White-hot inner plasma core
  const coreGeo = new THREE.CylinderGeometry(0.019, 0.024, bladeLen, 14);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.y = 0.04 + bladeLen * 0.5;
  root.add(core);

  const tipCap = new THREE.Mesh(new THREE.SphereGeometry(0.019, 12, 10), coreMat);
  tipCap.position.y = 0.04 + bladeLen;
  root.add(tipCap);

  // Volumetric outer neon aura cylinder
  const auraGeo = new THREE.CylinderGeometry(0.056, 0.068, bladeLen + 0.06, 16, 1, false);
  const auraMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.44,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const aura = new THREE.Mesh(auraGeo, auraMat);
  aura.position.y = 0.04 + bladeLen * 0.5;
  root.add(aura);

  // Soft wide bloom sheath
  const bloomMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bloom = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.125, bladeLen + 0.12, 14), bloomMat);
  bloom.position.y = 0.04 + bladeLen * 0.5;
  root.add(bloom);

  // Real-time dynamic light on saber casting reflections onto runway & blocks
  const saberLight = new THREE.PointLight(colorHex, 6.5, 9, 1.8);
  saberLight.position.y = 0.78;
  root.add(saberLight);

  // Local anchors for trail sampling
  const baseAnchor = new THREE.Object3D();
  baseAnchor.position.set(0, 0.08, 0);
  const tipAnchor = new THREE.Object3D();
  tipAnchor.position.set(0, 0.04 + bladeLen, 0);
  root.add(baseAnchor, tipAnchor);

  scene.add(root);

  // Real-time 3D volumetric light ribbon trail mesh
  const trailPositions = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
  const trailColors = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
  const indices = [];
  for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailColors, 3));
  trailGeo.setIndex(indices);
  const trailMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const trailMesh = new THREE.Mesh(trailGeo, trailMat);
  trailMesh.frustumCulled = false;
  scene.add(trailMesh);

  return {
    root,
    baseAnchor,
    tipAnchor,
    auraMat,
    bloomMat,
    ringGlowMat,
    saberLight,
    trailGeo,
    trailMat,
    trailMesh,
    color: new THREE.Color(colorHex),
    history: [],
    setColor(hex) {
      this.color.setHex(hex);
      this.auraMat.color.setHex(hex);
      this.bloomMat.color.setHex(hex);
      this.ringGlowMat.color.setHex(hex);
      this.saberLight.color.setHex(hex);
    },
    clearTrail() {
      this.history.length = 0;
      trailPositions.fill(0);
      trailGeo.attributes.position.needsUpdate = true;
    },
    pushTrailSample(intensity = 1) {
      this.root.updateMatrixWorld(true);
      const b = new THREE.Vector3();
      const t = new THREE.Vector3();
      this.baseAnchor.getWorldPosition(b);
      this.tipAnchor.getWorldPosition(t);
      this.history.push({ b, t, intensity });
      if (this.history.length > TRAIL_SEGMENTS) this.history.shift();

      const n = this.history.length;
      if (n < 2) return;
      for (let i = 0; i < TRAIL_SEGMENTS; i++) {
        const sample = this.history[Math.min(i, n - 1)];
        const frac = i / (TRAIL_SEGMENTS - 1);
        const fade = Math.pow(frac, 1.75) * sample.intensity;
        const pIdx = i * 6;
        trailPositions[pIdx] = sample.b.x;
        trailPositions[pIdx + 1] = sample.b.y;
        trailPositions[pIdx + 2] = sample.b.z;
        trailPositions[pIdx + 3] = sample.t.x;
        trailPositions[pIdx + 4] = sample.t.y;
        trailPositions[pIdx + 5] = sample.t.z;

        // Base softer neon, tip brighter white-neon core
        trailColors[pIdx] = this.color.r * fade * 0.45;
        trailColors[pIdx + 1] = this.color.g * fade * 0.45;
        trailColors[pIdx + 2] = this.color.b * fade * 0.45;
        trailColors[pIdx + 3] = Math.min(1, (this.color.r * 0.8 + 0.3) * fade);
        trailColors[pIdx + 4] = Math.min(1, (this.color.g * 0.8 + 0.3) * fade);
        trailColors[pIdx + 5] = Math.min(1, (this.color.b * 0.8 + 0.3) * fade);
      }
      trailGeo.attributes.position.needsUpdate = true;
      trailGeo.attributes.color.needsUpdate = true;
    },
  };
}

const saber3DLeft = create3DLaserSaber(0xfb2c65);
const saber3DRight = create3DLaserSaber(0xc084fc);

function updateSaber3DVisuals(side, saber3D, sb, visible) {
  saber3D.root.visible = visible;
  saber3D.trailMesh.visible = visible;
  if (!visible) return;

  const isRight = side === 'right';
  const isSingle = state.saberMode === 'single';
  const slashProg = sb.slashTimer > 0 ? 1 - sb.slashTimer / 0.24 : 0; // 0 -> 1
  const slashKick = sb.slashTimer > 0 ? Math.sin(slashProg * Math.PI) : 0;

  // Anchor comfortably in front of player hands (visible in camera lower-foreground!)
  const camX = state.leanX * 0.68;
  const idleSway = Math.sin(state.totalTime * 2.1 + (isRight ? 0 : 1.7)) * 0.06;
  const handX = camX + (isSingle ? 0.34 : (isRight ? 0.72 : -0.72)) + sb.x * 0.38;
  const handY = 0.72 - sb.y * 0.25 + idleSway;
  const handZ = 0.42 - slashKick * 0.35;

  saber3D.root.position.set(handX, handY, handZ);

  // Blade points forward into the tunnel (-Z) and sweeps aggressively across slashAngle when slashing!
  if (sb.slashTimer > 0) {
    const sweep = (slashProg - 0.5) * 2.15;
    const rot3d = -sb.slashAngle;
    const swingX = Math.cos(rot3d) * sweep;
    const swingY = Math.sin(rot3d) * sweep;
    saber3D.root.rotation.set(
      -0.98 + swingY * 0.65,
      (isRight ? 0.14 : -0.14) - swingX * 0.55,
      -swingX * 0.95 + (isSingle ? 0.08 : (isRight ? 0.24 : -0.24))
    );
  } else {
    const restRoll = isSingle ? 0.18 : (isRight ? 0.32 : -0.32);
    saber3D.root.rotation.set(
      -0.88 - sb.y * 0.35,
      (isRight ? 0.16 : -0.16) - sb.x * 0.28,
      restRoll - sb.angle * 0.45
    );
  }

  saber3D.saberLight.intensity = 6.5 + slashKick * 12;
  saber3D.auraMat.opacity = 0.44 + slashKick * 0.28;
  saber3D.pushTrailSample(0.55 + slashKick * 0.95);
}

// ============================================================
// UI / MODE / TRACK SELECTION & RESIZE
// ============================================================
function setSaberMode(mode, isManual = false) {
  state.saberMode = mode;
  if (isManual) state.manualModeOverride = true;
  modeSwitchEl.querySelectorAll('.vs-chip').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.saber === mode);
  });
  const label = mode === 'dual' ? '双剑双持 (红左/蓝右)' : '单剑自适应';
  hudModePill.textContent = label;
  btnHudModeToggle.textContent = mode === 'dual' ? '⚔️ 切回单剑' : '⚔️ 切换双剑';

  if (mode === 'dual') {
    saber3DLeft.setColor(0xfb2c65);
    saber3DRight.setColor(0x38bdf8);
  } else {
    saber3DRight.setColor(0xc084fc);
  }
  saber3DLeft.clearTrail();
  saber3DRight.clearTrail();
}

function renderTrackList() {
  trackListEl.innerHTML = '';
  SABER_TRACKS.forEach((tr, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'track-card' + (idx === state.selectedTrackIdx ? ' active' : '');
    const stars = '★'.repeat(tr.stars) + '☆'.repeat(5 - tr.stars);
    btn.innerHTML = `
      <div>
        <div class="track-title"><span style="color:${tr.accent}">◆</span> ${tr.title}</div>
        <div class="track-sub">${tr.subtitle}</div>
      </div>
      <div class="track-right">
        <div class="track-stars">${stars}</div>
        <div class="track-bpm">${tr.bpm} BPM · ${Math.round(tr.durationSec)}s</div>
      </div>
    `;
    btn.addEventListener('click', () => {
      state.selectedTrackIdx = idx;
      shell.sfx.chime(idx * 2 + 4);
      renderTrackList();
    });
    trackListEl.appendChild(btn);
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

// Project 3D world point onto 2D HUD canvas for crisp callouts & dodge arrows
const tmpProj = new THREE.Vector3();
function projectWorldToHud(wx, wy, wz) {
  tmpProj.set(wx, wy, wz).project(camera);
  return {
    x: (tmpProj.x * 0.5 + 0.5) * state.width,
    y: (-tmpProj.y * 0.5 + 0.5) * state.height,
    visible: tmpProj.z < 1,
  };
}

// ============================================================
// VoiceStick GameShell (Auto 1-Device Single / 2-Device Dual!)
// ============================================================
const rightDetector = new SaberSwipeDetector('rightHand', (hand, dir, angle) => {
  if (shell.calibOpen || state.mode !== 'playing') return;
  performSlash(hand, dir, angle);
});

const leftDetector = new SaberSwipeDetector('leftHand', (hand, dir, angle) => {
  if (shell.calibOpen || state.mode !== 'playing') return;
  performSlash(hand, dir, angle);
});

const shell = new VoiceStickGameShell({
  title: '3D 霓虹光剑音游',
  subtitle: 'NEON SABER 3D PBR',
  roles: ['rightHand', 'leftHand'],
  accent: '#c084fc',
  controlsHint: 'StickS3：按箭头方向挥剑，侧倾 Roll 躲光墙（双台自动双持）｜ 键盘：WASD(左红) & 方向键(右蓝) / 鼠标滑砍 · Q/E 闪避',
  onStatusChange: ({ deviceCount, rolesBound }) => {
    if (!state.manualModeOverride) {
      if (rolesBound >= 2 || deviceCount >= 2) {
        setSaberMode('dual', false);
      } else {
        setSaberMode('single', false);
      }
    }
  },
  onSample: (_sample, role, tracker) => {
    if (shell.calibOpen) return;
    state.hasImuStream = true;
    const now = performance.now();

    const side = role === 'leftHand' ? 'left' : 'right';
    const sb = state.sabers[side];
    sb.x = (side === 'left' ? -0.7 : 0.7) + tracker.roll * 0.65 - tracker.yaw * 0.45;
    sb.y = 0.25 + tracker.pitch * 0.55;
    sb.angle = tracker.roll * 1.1;

    const rTracker = shell.trackers.rightHand;
    const lTracker = shell.trackers.leftHand;
    const rollVal = (shell.roleToDevice.leftHand && shell.roleToDevice.rightHand)
      ? (rTracker.roll + lTracker.roll) * 0.5
      : tracker.roll;
    state.imuLeanTarget = Math.max(-1.35, Math.min(1.35, rollVal * 1.9));

    if (state.mode === 'playing') {
      if (role === 'leftHand') leftDetector.push(tracker, now);
      else rightDetector.push(tracker, now);
    }
  },
  onButton: ({ role, button, action }) => {
    if (action !== 'down' || shell.calibOpen || state.mode !== 'playing') return;
    if (button === 'primary') {
      performSlash(role === 'leftHand' ? 'leftHand' : 'rightHand', 'any', Math.PI / 2);
    } else if (button === 'secondary') {
      state.imuLeanTarget = 0;
      shell.recenter();
    }
  },
});

function syncMute() {
  audio.setMuted(shell.sfx.muted);
}

// ============================================================
// Gameplay Start / Slash Matching / Split Physics / End
// ============================================================
function startTrack(idx = state.selectedTrackIdx) {
  state.selectedTrackIdx = idx;
  const template = SABER_TRACKS[idx];
  state.track = template;
  state.cubes = template.cubes.map((c) => ({ ...c, sliced: false, missed: false }));
  state.walls = template.walls.map((w) => ({ ...w, hit: false, dodged: false }));
  state.score = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.cuts = 0;
  state.misses = 0;
  state.dodges = 0;
  state.energy = 80;
  state.callouts = [];
  state.wallDamageFlash = 0;
  state.mode = 'playing';

  clearAllNoteMeshes();
  clearAllWallMeshes();
  saber3DLeft.clearTrail();
  saber3DRight.clearTrail();

  hudTrackName.textContent = template.title;
  setSaberMode(state.saberMode, state.manualModeOverride);
  updateHudDom();

  startOverlay.hidden = true;
  resultOverlay.hidden = true;
  playHud.hidden = false;

  syncMute();
  audio.start(template);
}

function addCallout(text, x, y, color) {
  state.callouts.push({ text, x, y, color, life: 0.78, maxLife: 0.78 });
}

function performSlash(hand, dir, slashAngle) {
  if (state.mode !== 'playing') return;
  syncMute();

  const isRight = hand === 'rightHand';
  const saberSide = state.saberMode === 'single' ? 'right' : (isRight ? 'right' : 'left');
  const sb = state.sabers[saberSide];
  sb.slashTimer = 0.24;
  sb.slashAngle = slashAngle;
  sb.slashDir = dir;
  audio.playSwing(isRight);

  const songTime = audio.getSongTime();

  const candidates = [];
  for (const c of state.cubes) {
    if (c.sliced || c.missed) continue;
    const dt = songTime - c.time;
    if (Math.abs(dt) <= HIT_WINDOW_SEC) {
      candidates.push({ cube: c, adt: Math.abs(dt) });
    }
  }
  candidates.sort((a, b) => a.adt - b.adt);

  let hitAny = false;
  for (const cand of candidates) {
    const c = cand.cube;
    if (state.saberMode === 'dual') {
      const wantColor = isRight ? 'blue' : 'red';
      if (c.color !== wantColor) continue;
    }

    const dirMatch = c.dir === 'any' || dir === 'any' || c.dir === dir;
    const p = projectWorldToHud(LANE_X[c.lane], ROW_Y[c.row], -STRIKE_Z);
    c.sliced = true;
    removeNoteMesh(c.id);
    hitAny = true;

    if (dirMatch) {
      state.cuts++;
      state.combo++;
      if (state.combo > state.maxCombo) state.maxCombo = state.combo;
      const mult = Math.min(8, 1 + Math.floor(state.combo / 8));
      const perfect = cand.adt < 0.085;
      const pts = (perfect ? 115 : 85) * mult;
      state.score += pts;
      state.energy = Math.min(100, state.energy + 3.2);
      state.screenShake = Math.max(state.screenShake, perfect ? 0.14 : 0.08);
      audio.playSlice(state.combo);
      spawn3DSplitHalves(c, slashAngle);
      addCallout(perfect ? `${pts} PERFECT!` : `${pts} GOOD`, p.x, p.y - 26, c.color === 'red' ? '#fda4af' : '#7dd3fc');
    } else {
      state.misses++;
      state.combo = 0;
      state.energy = Math.max(5, state.energy - 8);
      state.screenShake = 0.18;
      audio.playBadCut();
      addCallout('× 错向 WRONG DIR', p.x, p.y - 24, '#f87171');
    }

    if (state.saberMode === 'dual') break;
  }

  if (hitAny) updateHudDom();
}

function updateHudDom() {
  const mult = Math.min(8, 1 + Math.floor(state.combo / 8));
  hudScore.textContent = String(state.score).padStart(6, '0');
  hudCombo.textContent = String(state.combo);
  hudMult.textContent = String(mult);
  hudEnergyPct.textContent = `${Math.round(state.energy)}%`;
  hudEnergyFill.style.width = `${state.energy.toFixed(1)}%`;
}

function finishTrack() {
  audio.stop();
  state.mode = 'result';
  playHud.hidden = true;
  resultOverlay.hidden = false;
  clearAllNoteMeshes();
  clearAllWallMeshes();

  const total = Math.max(1, state.cuts + state.misses);
  const acc = (state.cuts / total) * 100;
  let rank = 'D';
  if (acc >= 93) rank = 'S';
  else if (acc >= 83) rank = 'A';
  else if (acc >= 70) rank = 'B';
  else if (acc >= 55) rank = 'C';

  document.getElementById('resTrackTitle').textContent = state.track.title;
  document.getElementById('resRank').textContent = rank;
  document.getElementById('resScore').textContent = state.score.toLocaleString();
  document.getElementById('resSub').textContent = `劈裂率 ${acc.toFixed(1)}% · 最大连斩 ${state.maxCombo}`;
  document.getElementById('resCuts').textContent = state.cuts;
  document.getElementById('resMiss').textContent = state.misses;
  document.getElementById('resDodges').textContent = state.dodges;
  document.getElementById('resMode').textContent = state.saberMode === 'dual' ? '双剑双持' : '单剑自适应';

  const badge = document.getElementById('resBadge');
  badge.textContent = state.misses === 0 ? '👑 FULL COMBO 霓虹剑圣!' : acc >= 70 ? '⚡ STAGE CLEARED 完美通关!' : '⚔️ 再次挑战更高精准度!';
  shell.sfx.fanfare();
}

function backToMenu() {
  audio.stop();
  state.mode = 'menu';
  clearAllNoteMeshes();
  clearAllWallMeshes();
  playHud.hidden = true;
  resultOverlay.hidden = true;
  startOverlay.hidden = false;
}

// ============================================================
// Keyboard (WASD Left / Arrows Right / Q-E Lean) & Mouse Sweep
// ============================================================
window.addEventListener('keydown', (e) => {
  if (shell.calibOpen) return;
  if (e.code === 'KeyQ') state.keyLeanLeft = true;
  if (e.code === 'KeyE') state.keyLeanRight = true;

  if (e.repeat) return;
  if (state.mode === 'playing') {
    if (e.code === 'KeyW') { e.preventDefault(); performSlash('leftHand', 'up', -Math.PI / 2); }
    else if (e.code === 'KeyS') { e.preventDefault(); performSlash('leftHand', 'down', Math.PI / 2); }
    else if (e.code === 'KeyA') { e.preventDefault(); performSlash('leftHand', 'left', Math.PI); }
    else if (e.code === 'KeyD') { e.preventDefault(); performSlash('leftHand', 'right', 0); }
    else if (e.code === 'ArrowUp') { e.preventDefault(); performSlash('rightHand', 'up', -Math.PI / 2); }
    else if (e.code === 'ArrowDown') { e.preventDefault(); performSlash('rightHand', 'down', Math.PI / 2); }
    else if (e.code === 'ArrowLeft') { e.preventDefault(); performSlash('rightHand', 'left', Math.PI); }
    else if (e.code === 'ArrowRight') { e.preventDefault(); performSlash('rightHand', 'right', 0); }
    else if (e.code === 'Escape') backToMenu();
  } else if (state.mode === 'menu' && (e.code === 'Space' || e.code === 'Enter')) {
    e.preventDefault();
    startTrack(state.selectedTrackIdx);
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyQ') state.keyLeanLeft = false;
  if (e.code === 'KeyE') state.keyLeanRight = false;
});

glCanvas.addEventListener('pointerdown', (e) => {
  state.mouseDown = true;
  state.mouseLastX = e.clientX;
  state.mouseLastY = e.clientY;
});
window.addEventListener('pointerup', () => { state.mouseDown = false; });

glCanvas.addEventListener('pointermove', (e) => {
  if (state.mode !== 'playing' || shell.calibOpen) return;
  const dx = e.clientX - state.mouseLastX;
  const dy = e.clientY - state.mouseLastY;
  const dist = Math.hypot(dx, dy);
  const now = performance.now();

  const normX = (e.clientX / state.width - 0.5) * 2;
  const normY = (e.clientY / state.height - 0.5) * 2;
  const handSide = (state.saberMode === 'dual' && normX < 0) ? 'left' : 'right';
  state.sabers[handSide].x = normX * 1.1;
  state.sabers[handSide].y = normY * 0.7;

  if (dist > 34 && now - state.mouseLastSlashMs > 125) {
    const angle = Math.atan2(dy, dx);
    const dir = angleToDirection(angle);
    const hand = (state.saberMode === 'dual' && e.clientX < state.width * 0.5) ? 'leftHand' : 'rightHand';
    state.mouseLastSlashMs = now;
    state.mouseLastX = e.clientX;
    state.mouseLastY = e.clientY;
    performSlash(hand, dir, angle);
  }
});

modeSwitchEl.querySelectorAll('.vs-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    setSaberMode(btn.dataset.saber, true);
    shell.sfx.chime(6);
  });
});

btnHudModeToggle.addEventListener('click', () => {
  setSaberMode(state.saberMode === 'dual' ? 'single' : 'dual', true);
  shell.sfx.chime(7);
});

document.getElementById('btnStart').addEventListener('click', () => startTrack(state.selectedTrackIdx));
document.getElementById('btnReplay').addEventListener('click', () => startTrack(state.selectedTrackIdx));
document.getElementById('btnBackMenu').addEventListener('click', backToMenu);
document.getElementById('btnRetry').addEventListener('click', () => startTrack(state.selectedTrackIdx));
document.getElementById('btnMenu').addEventListener('click', backToMenu);

// ============================================================
// MAIN 3D SIMULATION + 2D HUD OVERLAY LOOP
// ============================================================
let lastMs = performance.now();

function loop(nowMs) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
  lastMs = nowMs;
  state.totalTime += dt;

  syncMute();
  audio.kickPulse = Math.max(0, audio.kickPulse - dt * 4.5);

  // Smooth player lean (IMU roll or Q/E keyboard)
  let targetLean = state.hasImuStream ? state.imuLeanTarget : 0;
  if (state.keyLeanLeft) targetLean = -1.25;
  else if (state.keyLeanRight) targetLean = 1.25;
  state.leanX += (targetLean - state.leanX) * Math.min(1, dt * 11);
  hudLeanDot.style.left = `${(50 + (state.leanX / 1.35) * 44).toFixed(1)}%`;

  state.sabers.left.slashTimer = Math.max(0, state.sabers.left.slashTimer - dt);
  state.sabers.right.slashTimer = Math.max(0, state.sabers.right.slashTimer - dt);
  state.wallDamageFlash = Math.max(0, state.wallDamageFlash - dt * 3.2);
  state.screenShake = Math.max(0, state.screenShake - dt * 0.9);

  // Animate rushing cyber tunnel bays & glossy runway grid
  const scrollSpeed = state.mode === 'playing' ? SPEED_Z * 0.65 : 8.5;
  runwayEmissiveTex.offset.y -= dt * (scrollSpeed / 5.3);
  wallHazardTex.offset.y -= dt * 0.9;

  for (const bay of tunnelBays) {
    bay.group.position.z += scrollSpeed * dt;
    if (bay.group.position.z > 4.2) {
      bay.group.position.z -= TUNNEL_SPAN;
    }
  }

  // Audio-reactive equalizer pillars & horizon synth sun pulse
  const beatGlow = 0.8 + audio.kickPulse * 1.4;
  archGlowMatRed.emissiveIntensity = 1.35 + audio.kickPulse * 1.1;
  archGlowMatCyan.emissiveIntensity = 1.35 + audio.kickPulse * 1.1;
  archGlowMatViolet.emissiveIntensity = 1.1 + audio.kickPulse * 0.9;
  leftNeonLight.intensity = 20 + audio.kickPulse * 18;
  rightNeonLight.intensity = 20 + audio.kickPulse * 18;
  farVioletLight.intensity = 30 + audio.kickPulse * 24;
  sunDisc.scale.setScalar(1 + audio.kickPulse * 0.065);
  strikeStripMat.opacity = 0.55 + audio.kickPulse * 0.4;

  for (const eq of equalizerBars) {
    const h = 1.1 + audio.kickPulse * 1.8 + Math.sin(state.totalTime * 5.2 + eq.idx * 0.8 + eq.side) * 0.55;
    eq.mesh.scale.y = Math.max(0.4, h);
    eq.mesh.position.y = eq.mesh.scale.y * 0.5 + 0.1;
  }

  // Camera tracking head lean + crisp impact shake
  const shX = (Math.random() - 0.5) * state.screenShake;
  const shY = (Math.random() - 0.5) * state.screenShake;
  const camX = state.leanX * 0.68;
  camera.position.set(camX + shX, 1.66 + shY, 2.08);
  camera.rotation.z = -state.leanX * 0.045;
  camera.lookAt(camX * 0.45, 1.34, -18);

  // Update gameplay note blocks & neon barrier walls
  let songTime = 0;
  const wallDodgePrompts = [];

  if (state.mode === 'playing' && state.track) {
    audio.pump();
    songTime = audio.getSongTime();

    // Update approaching 3D note blocks
    for (const c of state.cubes) {
      if (c.sliced || c.missed) {
        removeNoteMesh(c.id);
        continue;
      }
      if (songTime - c.time > HIT_WINDOW_SEC) {
        c.missed = true;
        removeNoteMesh(c.id);
        state.misses++;
        state.combo = 0;
        state.energy = Math.max(5, state.energy - 7);
        const p = projectWorldToHud(LANE_X[c.lane], ROW_Y[c.row], -STRIKE_Z);
        addCallout('MISS', p.x, p.y, '#f87171');
        updateHudDom();
        continue;
      }

      const distZ = STRIKE_Z + (c.time - songTime) * SPEED_Z;
      if (distZ > SPAWN_Z || distZ < 0.3) {
        removeNoteMesh(c.id);
        continue;
      }

      const meshGrp = getOrCreateNoteMesh(c);
      const popIn = Math.min(1, Math.max(0.15, (SPAWN_Z - distZ) / 6.5));
      const prox = Math.max(0, 1 - Math.abs(distZ - STRIKE_Z) / 4.5);
      meshGrp.position.set(LANE_X[c.lane], ROW_Y[c.row] + Math.sin(state.totalTime * 6 + c.id) * 0.025, -distZ);
      meshGrp.scale.setScalar(popIn * (1 + prox * 0.06));
      meshGrp.rotation.y = Math.sin(c.id * 1.3) * 0.04 * (1 - popIn);
    }

    // Update approaching translucent 3D neon barrier walls & dodge check
    for (const wObj of state.walls) {
      if (songTime >= wObj.startTime && songTime <= wObj.endTime) {
        const inWall = (wObj.side === 'left' && state.leanX < 0.22) || (wObj.side === 'right' && state.leanX > -0.22);
        if (inWall && !wObj.hit) {
          wObj.hit = true;
          state.combo = 0;
          state.energy = Math.max(5, state.energy - 12);
          state.wallDamageFlash = 1.0;
          state.screenShake = 0.24;
          audio.playBadCut();
          addCallout('⚡ 撞墙 WALL HIT!', state.width * 0.5, state.height * 0.35, '#fb7185');
          updateHudDom();
        }
      } else if (songTime > wObj.endTime && !wObj.hit && !wObj.dodged) {
        wObj.dodged = true;
        state.dodges++;
        state.score += 150;
        addCallout('✨ +150 DODGE!', state.width * 0.5, state.height * 0.32, '#34f5a8');
        updateHudDom();
      }

      const zFront = STRIKE_Z + (wObj.startTime - songTime) * SPEED_Z;
      const zBack = STRIKE_Z + (wObj.endTime - songTime) * SPEED_Z;
      if (zFront > SPAWN_Z || zBack < 0.4) {
        const entry = activeWallMeshes.get(wObj.id);
        if (entry) {
          wallsGroup.remove(entry.group);
          entry.geo.dispose();
          entry.edgesGeo.dispose();
          activeWallMeshes.delete(wObj.id);
        }
        continue;
      }

      const len = Math.max(0.8, zBack - zFront);
      const entry = getOrCreateWallMesh(wObj, len);
      const wx = wObj.side === 'left' ? -1.25 : 1.25;
      const wzCenter = -(zFront + zBack) * 0.5;
      entry.group.position.set(wx, 1.42, wzCenter);

      if (zFront > 1.8 && zFront < 18) {
        const p = projectWorldToHud(wx, 1.5, -zFront);
        if (p.visible) {
          wallDodgePrompts.push({
            x: p.x,
            y: p.y,
            text: wObj.side === 'left' ? '闪避 →' : '← 闪避',
          });
        }
      }
    }

    if (songTime > state.track.durationSec + 0.8) {
      finishTrack();
    }
  }

  // Step 3D tumbling split cube halves
  for (let i = splitHalves3D.length - 1; i >= 0; i--) {
    const hf = splitHalves3D[i];
    hf.life -= dt;
    if (hf.life <= 0) {
      fxGroup.remove(hf.group);
      for (const m of hf.mats) m.dispose();
      splitHalves3D.splice(i, 1);
      continue;
    }
    hf.vy -= 14.5 * dt;
    hf.group.position.x += hf.vx * dt;
    hf.group.position.y += hf.vy * dt;
    hf.group.position.z += hf.vz * dt;
    if (hf.group.position.y < 0.24) {
      hf.group.position.y = 0.24;
      hf.vy = Math.abs(hf.vy) * 0.35;
    }
    hf.group.rotation.x += hf.vrx * dt;
    hf.group.rotation.y += hf.vry * dt;
    hf.group.rotation.z += hf.vrz * dt;
    const alpha = Math.min(1, (hf.life / hf.maxLife) * 1.45);
    for (const m of hf.mats) m.opacity = alpha;
  }

  // Step 3D slash shockwaves
  for (let i = slashBursts3D.length - 1; i >= 0; i--) {
    const sbFx = slashBursts3D[i];
    sbFx.life -= dt;
    if (sbFx.life <= 0) {
      fxGroup.remove(sbFx.ring);
      fxGroup.remove(sbFx.beam);
      sbFx.ringMat.dispose();
      sbFx.beamMat.dispose();
      slashBursts3D.splice(i, 1);
      continue;
    }
    const t = sbFx.life / sbFx.maxLife;
    sbFx.ring.scale.setScalar(1 + (1 - t) * 3.4);
    sbFx.ringMat.opacity = t * 0.9;
    sbFx.beam.scale.set(1 + (1 - t) * 0.85, t * 1.3, 1);
    sbFx.beamMat.opacity = t;
  }

  // Step 3D plasma sparks
  for (let i = sparks3D.length - 1; i >= 0; i--) {
    const sp = sparks3D[i];
    sp.life -= dt;
    if (sp.life <= 0) {
      fxGroup.remove(sp.mesh);
      sp.mat.dispose();
      sparks3D.splice(i, 1);
      continue;
    }
    sp.vy -= 9.5 * dt;
    sp.mesh.position.x += sp.vx * dt;
    sp.mesh.position.y += sp.vy * dt;
    sp.mesh.position.z += sp.vz * dt;
    sp.mat.opacity = Math.max(0, sp.life / sp.maxLife);
  }

  // Update 3D laser sabers & volumetric trails
  if (state.saberMode === 'dual') {
    updateSaber3DVisuals('left', saber3DLeft, state.sabers.left, true);
    updateSaber3DVisuals('right', saber3DRight, state.sabers.right, true);
  } else {
    updateSaber3DVisuals('left', saber3DLeft, state.sabers.left, false);
    updateSaber3DVisuals('right', saber3DRight, state.sabers.right, true);
  }

  // Render 3D WebGL scene
  renderer.render(scene, camera);

  // Render crisp 2D HUD overlay (#hud-canvas)
  hctx.clearRect(0, 0, state.width, state.height);

  for (const wp of wallDodgePrompts) {
    hctx.save();
    hctx.font = '900 22px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.strokeStyle = 'rgba(12, 4, 24, 0.9)';
    hctx.lineWidth = 6;
    hctx.strokeText(wp.text, wp.x, wp.y);
    hctx.fillStyle = '#fde047';
    hctx.fillText(wp.text, wp.x, wp.y);
    hctx.restore();
  }

  for (let i = state.callouts.length - 1; i >= 0; i--) {
    const cl = state.callouts[i];
    cl.life -= dt;
    if (cl.life <= 0) {
      state.callouts.splice(i, 1);
      continue;
    }
    cl.y -= 48 * dt;
    hctx.save();
    hctx.globalAlpha = Math.min(1, (cl.life / cl.maxLife) * 1.45);
    hctx.font = '900 24px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.strokeStyle = 'rgba(8, 4, 18, 0.92)';
    hctx.lineWidth = 6;
    hctx.strokeText(cl.text, cl.x, cl.y);
    hctx.fillStyle = cl.color;
    hctx.fillText(cl.text, cl.x, cl.y);
    hctx.restore();
  }

  if (state.wallDamageFlash > 0.02) {
    hctx.fillStyle = `rgba(244, 63, 94, ${state.wallDamageFlash * 0.38})`;
    hctx.fillRect(0, 0, state.width, state.height);
  }

  if (state.mode === 'playing' && state.track) {
    const pct = Math.max(0, Math.min(1, songTime / state.track.durationSec));
    hctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    hctx.fillRect(0, state.height - 5, state.width, 5);
    hctx.fillStyle = '#c084fc';
    hctx.fillRect(0, state.height - 5, state.width * pct, 5);
  }
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();
renderTrackList();
setSaberMode('single', false);
requestAnimationFrame(loop);
