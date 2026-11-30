// 体感竞技射箭 3D PBR (Target Archery 3D — Alpine Medieval Range)
// 100% Verified Open-Source 3D Models & Poly Haven PBR/HDRI:
// - HDRI: Poly Haven CC0 alps_field_1k.hdr
// - Turf PBR: Poly Haven CC0 grass_path_2 (diffuse + normal)
// - First-Person Bow & Arrows: Quaternius CC0 Bow_Wooden.glb, Bow_Golden.glb, Arrow.glb
// - Alpine Scenery: Quaternius CC0 PineTree_1.glb, PineTree_2.glb, Cart.glb, Fence.glb
// - Props: Poly Haven CC0 Barrel_01, boulder_01

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { VoiceStickGameShell } from '../shared/game-shell.js';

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

const LB_KEY = 'vs_archery_lb_v1';
const TARGET_CENTER_Y = 1.72;
const TARGET_FACE_Z_LOCAL = 0.21;

const ROUNDS = [
  {
    idx: 0,
    distM: 30,
    dist3D: 13.5,
    label: '第 1 / 3 轮 · 30m 林间静靶',
    targetRadius3D: 1.06,
    moveAmp3D: 0,
    moveSpeed: 0,
    windMin: 0.5,
    windMax: 2.1,
    windInfluence3D: 0.13,
  },
  {
    idx: 1,
    distM: 50,
    dist3D: 16.5,
    label: '第 2 / 3 轮 · 50m 强风赛场',
    targetRadius3D: 1.02,
    moveAmp3D: 1.35,
    moveSpeed: 0.65,
    windMin: 2.0,
    windMax: 4.8,
    windInfluence3D: 0.18,
  },
  {
    idx: 2,
    distM: 70,
    dist3D: 19.6,
    label: '第 3 / 3 轮 · 70m 决赛移动靶',
    targetRadius3D: 0.96,
    moveAmp3D: 2.35,
    moveSpeed: 1.02,
    windMin: 2.6,
    windMax: 6.4,
    windInfluence3D: 0.22,
  },
];

// Authentic World Archery / Olympic 10-ring colors (ring 1 outermost -> ring 10 innermost)
const RING_COLORS = [
  '#f8fafc', // 1 - white
  '#f1f5f9', // 2 - white
  '#1e293b', // 3 - black
  '#0f172a', // 4 - black
  '#0284c7', // 5 - blue
  '#38bdf8', // 6 - blue
  '#dc2626', // 7 - red
  '#ef4444', // 8 - red
  '#eab308', // 9 - gold
  '#facc15', // 10 - gold
];

// DOM Refs (100% preserved)
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('archery-loading');

const hudEl = document.getElementById('ar-hud');
const startOverlay = document.getElementById('start-overlay');
const endOverlay = document.getElementById('end-overlay');
const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const btnEndMenu = document.getElementById('btn-end-menu');
const btnHudMenu = document.getElementById('btn-hud-menu');
const ctrlChips = [...document.querySelectorAll('#ctrl-select .vs-chip')];

const hudScoreEl = document.getElementById('hud-score');
const hudXCountEl = document.getElementById('hud-xcount');
const hudCtrlModeEl = document.getElementById('hud-ctrl-mode');
const hudRoundTitleEl = document.getElementById('hud-round-title');
const hudScorecardEl = document.getElementById('hud-scorecard');
const hudWindArrowEl = document.getElementById('hud-wind-arrow');
const hudWindSpeedEl = document.getElementById('hud-wind-speed');
const hudWindDirEl = document.getElementById('hud-wind-dir');

const startLbList = document.getElementById('start-lb-list');
const endLbList = document.getElementById('end-lb-list');
const endKicker = document.getElementById('end-kicker');
const endTitle = document.getElementById('end-title');
const endSubtitle = document.getElementById('end-subtitle');
const endStats = document.getElementById('end-stats');
const endBreakdown = document.getElementById('end-breakdown');

let W = window.innerWidth;
let H = window.innerHeight;
let DPR = Math.min(window.devicePixelRatio || 1, 2);

// ==================== GAME STATE ====================
const state = {
  ctrlPref: 'auto', // 'auto' | 'dual' | 'single'
  phase: 'menu', // 'menu' | 'aim' | 'flying' | 'impact' | 'roundTransition' | 'finished'
  roundIdx: 0,
  arrowInRound: 0, // 0, 1, 2
  scores: [], // { round, pts, isX }
  totalScore: 0,
  xCount: 0,
  // Aiming sight in screen-space offsets from center (px)
  aimX: 0,
  aimY: 0,
  targetAimX: 0,
  targetAimY: 0,
  swayX: 0,
  swayY: 0,
  // Bow drawing
  drawing: false,
  drawTension: 0,
  holdFullSec: 0,
  fatigue: 0,
  // Wind vector (m/s)
  windSpeed: 1.4,
  windAngle: 0,
  windX: 1.4,
  windY: 0,
  // Target motion
  targetPhase: 0,
  targetOffsetX: 0,
  stuckArrows: [], // { mesh, baseQuat, relX, relY, wobble, pts, isX }
  // Active flying arrow
  arrow: null,
  // Dramatic 3D impact zoom cam
  impactTimer: 0,
  impactZoom: 0,
  lastImpact: null,
  roundBannerTimer: 0,
  time: 0,
  // Input state
  imu: {
    leftActive: false,
    rightActive: false,
    leftTracker: null,
    rightTracker: null,
    rightPrimaryDown: false,
    singlePrimaryDown: false,
    pullBonus: 0,
  },
  keys: new Set(),
  mouseActive: false,
  mouseDown: false,
  spaceDown: false,
};

// ==================== THREE.JS PBR RENDERER & SCENE ====================
const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(DPR);
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x7cb5e4);
scene.fog = new THREE.FogExp2(0xcde2ef, 0.0082);

const camera = new THREE.PerspectiveCamera(42, W / H, 0.08, 280);
camera.position.set(0, 1.72, 0.5);
scene.add(camera);

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();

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

const texLoader = new THREE.TextureLoader();
texLoader.setCrossOrigin('anonymous');

// Sunlit Alpine Lighting
const hemiLight = new THREE.HemisphereLight(0xdff2ff, 0x3b5e2b, 1.08);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff4d6, 2.75);
sunLight.position.set(-22, 34, 16);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 85;
sunLight.shadow.camera.left = -22;
sunLight.shadow.camera.right = 22;
sunLight.shadow.camera.top = 18;
sunLight.shadow.camera.bottom = -18;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);
scene.add(sunLight.target);
sunLight.target.position.set(0, 1.5, -16);

// Instant Sunlit Alpine Sky Dome Fallback (replaced seamlessly when alps_field_1k.hdr loads)
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(220, 32, 20),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x1f62b5) },
      midColor: { value: new THREE.Color(0x76b8e8) },
      horizonColor: { value: new THREE.Color(0xe6f2e8) },
      sunDir: { value: new THREE.Vector3(-0.48, 0.56, -0.68).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
        col = mix(col, topColor, smoothstep(0.20, 0.78, h));
        float sunAmt = max(dot(normalize(vDir), sunDir), 0.0);
        col += vec3(1.0, 0.95, 0.78) * pow(sunAmt, 16.0) * 0.42;
        col += vec3(1.0, 0.99, 0.90) * pow(sunAmt, 180.0) * 1.0;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
scene.add(skyDome);

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(DPR);
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();

  hudCanvas.width = Math.round(W * DPR);
  hudCanvas.height = Math.round(H * DPR);
  hctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// ==================== MODEL NORMALIZER & TEXTURE GENERATORS ====================
function fitModel(srcScene, targetSize, { groundBottom = true, rotY = 0, castShadow = true, receiveShadow = true } = {}) {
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
      o.receiveShadow = receiveShadow;
    }
  });
  wrap.add(inner);
  return wrap;
}

function makeTurfFallbackTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#3f7d32';
  g.fillRect(0, 0, 512, 512);
  // Subtle mowed grass stripes
  g.fillStyle = 'rgba(134, 212, 74, 0.14)';
  for (let y = 0; y < 512; y += 64) {
    g.fillRect(0, y, 512, 32);
  }
  for (let i = 0; i < 6500; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(163, 230, 53, 0.16)' : 'rgba(20, 62, 22, 0.22)';
    g.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 3, 6 + Math.random() * 10);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 24);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeWoodTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#6f4222';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = i % 2 === 0 ? 'rgba(42, 22, 8, 0.24)' : 'rgba(160, 110, 64, 0.18)';
    g.fillRect(0, (i / 90) * 256, 256, 2 + Math.random() * 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStrawTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#c89b44';
  g.fillRect(0, 0, 512, 512);
  // Concentric woven straw coils
  for (let y = 0; y < 512; y += 12) {
    g.fillStyle = y % 24 === 0 ? 'rgba(146, 98, 28, 0.35)' : 'rgba(244, 212, 126, 0.28)';
    g.fillRect(0, y, 512, 6);
  }
  for (let i = 0; i < 4800; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(250, 228, 152, 0.35)' : 'rgba(110, 68, 16, 0.32)';
    g.fillRect(Math.random() * 512, Math.random() * 512, 14 + Math.random() * 24, 1.5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeOlympicTargetTexture() {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const cx = S / 2;
  const cy = S / 2;
  const R = S * 0.495;

  // Base cream paper backing
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, S, S);

  // 10 crisp World Archery scoring rings
  for (let ring = 1; ring <= 10; ring++) {
    const r = R * ((11 - ring) / 10);
    g.fillStyle = RING_COLORS[ring - 1];
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = ring === 3 || ring === 4 ? 'rgba(255, 255, 255, 0.42)' : 'rgba(15, 23, 42, 0.42)';
    g.lineWidth = 2.6;
    g.stroke();
  }

  // Inner X-ring bullseye circle & crosshair
  const xR = (R / 10) * 0.46;
  g.strokeStyle = 'rgba(120, 53, 15, 0.78)';
  g.lineWidth = 2.8;
  g.beginPath();
  g.arc(cx, cy, xR, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.moveTo(cx - 10, cy);
  g.lineTo(cx + 10, cy);
  g.moveTo(cx, cy - 10);
  g.lineTo(cx, cy + 10);
  g.stroke();

  // Subtle authentic ring score numerals on top & bottom axis
  g.font = '700 18px -apple-system, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let ring = 1; ring <= 9; ring++) {
    const midR = R * ((10.5 - ring) / 10);
    g.fillStyle = ring === 3 || ring === 4 ? 'rgba(255,255,255,0.65)' : 'rgba(15,23,42,0.55)';
    g.fillText(String(ring), cx, cy - midR);
  }

  // Subtle paper texture fiber grain
  for (let i = 0; i < 2400; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
    g.fillRect(Math.random() * S, Math.random() * S, 3, 3);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeDistanceSignTexture(distM) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#4a2c15';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#d4a359';
  g.lineWidth = 8;
  g.strokeRect(8, 8, 240, 112);
  g.fillStyle = '#fef08a';
  g.font = '900 54px -apple-system, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(`${distM}m`, 128, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ==================== 3D ALPINE ARCHERY RANGE TERRAIN & PROPS ====================
const turfMat = new THREE.MeshStandardMaterial({
  map: makeTurfFallbackTexture(),
  color: 0xb9d99f,
  roughness: 0.92,
  metalness: 0.02,
});

// Gently sculpted alpine meadow with flat central archery range & distant alpine foothills
const groundGeo = new THREE.PlaneGeometry(170, 170, 56, 56);
groundGeo.rotateX(-Math.PI / 2);
const gPos = groundGeo.attributes.position;
for (let i = 0; i < gPos.count; i++) {
  const x = gPos.getX(i);
  const z = gPos.getZ(i);
  // Keep central shooting range (-11..11, z > -28) completely flat!
  const laneMask = Math.max(0, Math.min(1, (Math.abs(x) - 10.5) / 14));
  const farMask = Math.max(0, Math.min(1, (-z - 28) / 26));
  const mask = Math.max(laneMask, farMask);
  const hill =
    mask *
    (Math.sin(x * 0.065) * 4.5 +
      Math.cos(z * 0.055) * 4.2 +
      Math.sin((x + z) * 0.04) * 3.8 +
      farMask * farMask * 16.0 +
      laneMask * 4.2);
  gPos.setY(i, Math.max(0, hill));
}
groundGeo.computeVertexNormals();
const groundMesh = new THREE.Mesh(groundGeo, turfMat);
groundMesh.position.set(0, 0, -45);
groundMesh.receiveShadow = true;
scene.add(groundMesh);

// White chalk range lane boundary lines & shooting line
const chalkMat = new THREE.MeshStandardMaterial({
  color: 0xf1f5f9,
  roughness: 0.9,
  transparent: true,
  opacity: 0.55,
});
for (const lx of [-3.8, 3.8]) {
  const line = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 28), chalkMat);
  line.rotation.x = -Math.PI / 2;
  line.position.set(lx, 0.015, -13);
  line.receiveShadow = true;
  scene.add(line);
}
const shootLine = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 0.16), chalkMat);
shootLine.rotation.x = -Math.PI / 2;
shootLine.position.set(0, 0.018, -1.2);
scene.add(shootLine);

// Wooden Range Yardage Signpost beside lane (updates per round!)
const woodMat = new THREE.MeshStandardMaterial({
  map: makeWoodTexture(),
  color: 0xb98555,
  roughness: 0.82,
  metalness: 0.04,
});
const signGroup = new THREE.Group();
const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.25, 10), woodMat);
signPost.position.y = 0.62;
signPost.castShadow = true;
const signBoardMat = new THREE.MeshStandardMaterial({ map: makeDistanceSignTexture(30), roughness: 0.7 });
const signBoard = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.48, 0.08), signBoardMat);
signBoard.position.set(0, 1.15, 0.085);
signBoard.castShadow = true;
signGroup.add(signPost, signBoard);
signGroup.position.set(-4.35, 0, -9.5);
signGroup.rotation.y = 0.25;
scene.add(signGroup);

function updateDistanceSign(distM) {
  if (signBoardMat.map) signBoardMat.map.dispose();
  signBoardMat.map = makeDistanceSignTexture(distM);
  signBoardMat.needsUpdate = true;
}

// ==================== 3D STRAW BULLSEYE TARGET ON WOODEN EASEL ====================
const targetAssembly = new THREE.Group();
scene.add(targetAssembly);

// Tripod Easel Frame
function buildTargetEasel() {
  const easel = new THREE.Group();
  const legGeo = new THREE.BoxGeometry(0.11, 3.25, 0.11);

  const leftLeg = new THREE.Mesh(legGeo, woodMat);
  leftLeg.position.set(-0.62, 1.54, 0.04);
  leftLeg.rotation.z = -0.22;
  leftLeg.rotation.x = -0.14;
  leftLeg.castShadow = true;
  leftLeg.receiveShadow = true;

  const rightLeg = new THREE.Mesh(legGeo, woodMat);
  rightLeg.position.set(0.62, 1.54, 0.04);
  rightLeg.rotation.z = 0.22;
  rightLeg.rotation.x = -0.14;
  rightLeg.castShadow = true;
  rightLeg.receiveShadow = true;

  const backLeg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 3.35, 0.11), woodMat);
  backLeg.position.set(0, 1.48, -0.78);
  backLeg.rotation.x = 0.44;
  backLeg.castShadow = true;
  backLeg.receiveShadow = true;

  const crossBar = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.11, 0.16), woodMat);
  crossBar.position.set(0, 0.54, 0.16);
  crossBar.castShadow = true;
  crossBar.receiveShadow = true;

  const topBracket = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.24), woodMat);
  topBracket.position.set(0, 2.98, -0.16);
  topBracket.castShadow = true;

  easel.add(leftLeg, rightLeg, backLeg, crossBar, topBracket);
  return easel;
}
targetAssembly.add(buildTargetEasel());

// Braided Straw Boss & Olympic Target Face Group (scales cleanly to each round's targetRadius3D!)
const targetBossGroup = new THREE.Group();
targetBossGroup.position.set(0, TARGET_CENTER_Y, 0);
targetAssembly.add(targetBossGroup);

const strawMat = new THREE.MeshStandardMaterial({
  map: makeStrawTexture(),
  color: 0xe9c46a,
  roughness: 0.94,
  metalness: 0.02,
});
const strawCylinder = new THREE.Mesh(new THREE.CylinderGeometry(1.13, 1.13, 0.38, 48), strawMat);
strawCylinder.rotation.x = Math.PI / 2;
strawCylinder.castShadow = true;
strawCylinder.receiveShadow = true;
targetBossGroup.add(strawCylinder);

// Leather-trimmed rim band around straw boss
const rimBandMat = new THREE.MeshStandardMaterial({ color: 0x5c3416, roughness: 0.78 });
const rimBand = new THREE.Mesh(new THREE.TorusGeometry(1.13, 0.045, 10, 48), rimBandMat);
rimBand.position.z = 0.17;
targetBossGroup.add(rimBand);

// Olympic 10-Ring Face (radius = 1.0 unit inside targetBossGroup; scaled by rd.targetRadius3D)
const targetFaceMat = new THREE.MeshStandardMaterial({
  map: makeOlympicTargetTexture(),
  roughness: 0.82,
  metalness: 0.02,
});
const targetFaceMesh = new THREE.Mesh(new THREE.CircleGeometry(1.0, 64), targetFaceMat);
targetFaceMesh.position.z = TARGET_FACE_Z_LOCAL;
targetFaceMesh.receiveShadow = true;
targetBossGroup.add(targetFaceMesh);

// Container for stuck 3D arrows embedded right into the moving target!
const stuckArrowsGroup = new THREE.Group();
targetAssembly.add(stuckArrowsGroup);

// ==================== DYNAMIC 3D WIND FLAGS & WINDSOCK ====================
const dynamicFlags = [];
const poleMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, metalness: 0.55, roughness: 0.42 });

function createMedievalPennant(x, z, colorHex, height = 4.2) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, height, 10), poleMat);
  pole.position.y = height * 0.5;
  pole.castShadow = true;
  g.add(pole);

  const finial = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.85, roughness: 0.2 })
  );
  finial.position.y = height + 0.05;
  g.add(finial);

  const clothGeo = new THREE.PlaneGeometry(1.35, 0.42, 10, 2);
  clothGeo.translate(0.675, 0, 0);
  // Taper tip into medieval forked/pointed pennant
  const cp = clothGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const u = cp.getX(i) / 1.35;
    cp.setY(i, cp.getY(i) * (1 - u * 0.78));
  }
  clothGeo.computeVertexNormals();
  const basePos = Float32Array.from(cp.array);

  const clothMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  const cloth = new THREE.Mesh(clothGeo, clothMat);
  cloth.position.set(0, height - 0.28, 0);
  cloth.castShadow = true;
  g.add(cloth);

  scene.add(g);
  dynamicFlags.push({ cloth, basePos, phase: Math.random() * Math.PI * 2, isSock: false });
}

// Pennants framing both sides of the alpine range
createMedievalPennant(-5.6, -12.5, 0xeab308, 4.3);
createMedievalPennant(5.6, -12.5, 0x0ea5e9, 4.3);
createMedievalPennant(-6.8, -21.5, 0xef4444, 4.9);
createMedievalPennant(6.8, -21.5, 0x84cc16, 4.9);

// 3D Striped Windsock on right side of range
const windSockRoot = new THREE.Group();
windSockRoot.position.set(4.5, 0, -11.5);
const sockPole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 3.7, 10), poleMat);
sockPole.position.y = 1.85;
sockPole.castShadow = true;
windSockRoot.add(sockPole);

const sockSegments = [];
const sockMatRed = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.62, side: THREE.DoubleSide });
const sockMatWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.62, side: THREE.DoubleSide });
for (let i = 0; i < 5; i++) {
  const r0 = 0.20 - i * 0.025;
  const r1 = 0.20 - (i + 1) * 0.025;
  const segGeo = new THREE.CylinderGeometry(r1, r0, 0.28, 14, 1, true);
  // Orient along +X so segment flows outward from local origin
  segGeo.rotateZ(-Math.PI / 2);
  segGeo.translate(0.14, 0, 0);
  const seg = new THREE.Mesh(segGeo, i % 2 === 0 ? sockMatRed : sockMatWhite);
  seg.castShadow = true;
  windSockRoot.add(seg);
  sockSegments.push(seg);
}
scene.add(windSockRoot);

// ==================== 3D OPEN-SOURCE MODEL BANK & FIRST-PERSON BOW RIG ====================
const modelBank = {
  bowWood: null,
  bowGold: null,
  arrow: null,
  pine1: null,
  pine2: null,
  fence: null,
  cart: null,
  crate: null,
  bonfire: null,
  boulder: null,
};

const sceneryGroup = new THREE.Group();
scene.add(sceneryGroup);

// First-person Bow Rig attached to Camera
const bowRig = new THREE.Group();
bowRig.position.set(0.40, -0.18, -1.12);
camera.add(bowRig);

const bowModelSlot = new THREE.Group();
bowRig.add(bowModelSlot);

// Dynamic 3D Bowstring (slender taut linen string connecting bow tips to pulled arrow nock!)
const stringMat = new THREE.MeshStandardMaterial({ color: 0xe8e0ca, roughness: 0.62, metalness: 0.04 });
const stringSegGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 1, 6);
const stringTopMesh = new THREE.Mesh(stringSegGeo, stringMat);
const stringBotMesh = new THREE.Mesh(stringSegGeo, stringMat);
bowRig.add(stringTopMesh, stringBotMesh);

let bowTipTopLocal = new THREE.Vector3(0, 0.52, 0.11);
let bowTipBotLocal = new THREE.Vector3(0, -0.52, 0.11);
let activeBowType = null;

// Nocked Arrow Slot inside Bow Rig
const nockedArrowSlot = new THREE.Group();
bowRig.add(nockedArrowSlot);

// Create a normalized 3D Arrow whose broadhead tip sits at local z=0 and shaft+fletching extends backward along -Z!
// Arrow.glb natively has broadhead at +Z and fletching at -Z, so Object3D.lookAt(targetPos) points the tip directly forward!
function buildNormalizedArrow(lengthMeters = 0.88) {
  const g = new THREE.Group();
  if (modelBank.arrow) {
    const inner = modelBank.arrow.clone(true);
    inner.updateMatrixWorld(true);
    const b1 = new THREE.Box3().setFromObject(inner);
    const sz = new THREE.Vector3();
    b1.getSize(sz);
    const len = sz.z || 1;
    const sc = lengthMeters / len;
    inner.scale.multiplyScalar(sc);
    inner.updateMatrixWorld(true);
    const b2 = new THREE.Box3().setFromObject(inner);
    const c2 = new THREE.Vector3();
    b2.getCenter(c2);
    inner.position.x -= c2.x;
    inner.position.y -= c2.y;
    inner.position.z -= b2.max.z; // broadhead tip right at z = 0, fletching tail at z = -lengthMeters!
    inner.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    g.add(inner);
  } else {
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.007, 0.007, lengthMeters, 8),
      new THREE.MeshStandardMaterial({ color: 0x3f2a1d, roughness: 0.6 })
    );
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = -lengthMeters * 0.5;
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.018, 0.07, 6),
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.9, roughness: 0.2 })
    );
    tip.rotation.x = Math.PI / 2;
    tip.position.z = -0.02;
    g.add(shaft, tip);
  }
  return g;
}

const NOCKED_ARROW_LEN = 0.86;
function mountNockedArrow() {
  while (nockedArrowSlot.children.length > 0) nockedArrowSlot.remove(nockedArrowSlot.children[0]);
  const arr = buildNormalizedArrow(NOCKED_ARROW_LEN);
  // Rotate Y by PI inside bowRig so broadhead tip points downrange (-Z) and fletching sits on bowstring (+Z)!
  arr.rotation.y = Math.PI;
  arr.position.set(-0.048, 0.015, bowTipTopLocal.z - NOCKED_ARROW_LEN);
  nockedArrowSlot.add(arr);
}

function mountFirstPersonBow(useGold = false) {
  const src = useGold ? (modelBank.bowGold || modelBank.bowWood) : (modelBank.bowWood || modelBank.bowGold);
  if (!src) return;
  const targetType = useGold && modelBank.bowGold ? 'gold' : 'wood';
  if (activeBowType === targetType && bowModelSlot.children.length > 0) return;
  activeBowType = targetType;

  while (bowModelSlot.children.length > 0) bowModelSlot.remove(bowModelSlot.children[0]);

  // Bow_Wooden.glb / Bow_Golden.glb: vertical along Y, belly faces -X, string on +X.
  // rotY = -Math.PI / 2 makes curved bow belly face forward (-Z) and string face archer (+Z)!
  const bow = fitModel(src, 1.12, { groundBottom: false, rotY: -Math.PI / 2, castShadow: false, receiveShadow: false });

  // Hide the static straight string sub-mesh inside the GLB so our dynamic 3D string bends smoothly!
  bow.updateMatrixWorld(true);
  const bowBox = new THREE.Box3().setFromObject(bow);
  const bowSize = new THREE.Vector3();
  bowBox.getSize(bowSize);
  bow.traverse((o) => {
    if (o.isMesh) {
      const mb = new THREE.Box3().setFromObject(o);
      const ms = new THREE.Vector3();
      mb.getSize(ms);
      if (ms.y > bowSize.y * 0.72 && ms.z < bowSize.z * 0.18) {
        o.visible = false;
      }
      if (o.material) {
        o.material = o.material.clone();
        o.material.roughness = Math.min(0.65, o.material.roughness ?? 0.5);
      }
    }
  });

  bowTipTopLocal.set(0, bowBox.max.y * 0.91, bowBox.max.z * 0.90);
  bowTipBotLocal.set(0, bowBox.min.y * 0.91, bowBox.max.z * 0.90);
  bowModelSlot.add(bow);
  mountNockedArrow();
  if (loadingPill) loadingPill.hidden = true;
}

function positionCylinderBetween(mesh, pA, pB) {
  const mid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);
  const dir = new THREE.Vector3().subVectors(pB, pA);
  const len = dir.length();
  mesh.position.copy(mid);
  mesh.scale.set(1, Math.max(0.001, len), 1);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
}

// ==================== 3D PARTICLES, POLLEN & ARROW RIBBON TRAIL ====================
const particles3d = [];
const sparkGeo = new THREE.SphereGeometry(0.045, 7, 7);

function spawn3DHitSparks(worldPos, isX, pts) {
  const count = isX ? 34 : pts === 10 ? 24 : 14;
  const col = isX ? 0xfef08a : pts >= 9 ? 0xfacc15 : 0xf87171;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const elev = (Math.random() - 0.25) * 2.5;
    const spd = 1.8 + Math.random() * 4.2;
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const m = new THREE.Mesh(sparkGeo, mat);
    m.position.copy(worldPos);
    scene.add(m);
    particles3d.push({
      mesh: m,
      mat,
      vel: new THREE.Vector3(Math.cos(a) * spd, Math.sin(a) * spd + elev, 1.2 + Math.random() * 2.4),
      life: 0.55 + Math.random() * 0.35,
      maxLife: 0.9,
    });
  }
}

// Floating sunlit alpine pollen motes drifting with wind
const POLLEN_COUNT = 55;
const pollenMeshes = [];
const pollenGeo = new THREE.SphereGeometry(0.025, 5, 5);
const pollenMat = new THREE.MeshBasicMaterial({
  color: 0xfef9c3,
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
});
for (let i = 0; i < POLLEN_COUNT; i++) {
  const m = new THREE.Mesh(pollenGeo, pollenMat);
  m.position.set((Math.random() - 0.5) * 16, 0.5 + Math.random() * 4.5, -2 - Math.random() * 24);
  m.userData = { phase: Math.random() * Math.PI * 2 };
  scene.add(m);
  pollenMeshes.push(m);
}

// Flying Arrow 3D Trail Line
const TRAIL_MAX = 26;
const trailPositions = new Float32Array(TRAIL_MAX * 3);
const trailGeo = new THREE.BufferGeometry();
trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
const trailMat = new THREE.LineBasicMaterial({
  color: 0xfef08a,
  transparent: true,
  opacity: 0.85,
});
const arrowTrailLine = new THREE.Line(trailGeo, trailMat);
arrowTrailLine.frustumCulled = false;
arrowTrailLine.visible = false;
scene.add(arrowTrailLine);

// ==================== POPULATE 3D ALPINE MEDIEVAL SCENERY ====================
function rebuildScenery() {
  while (sceneryGroup.children.length > 0) sceneryGroup.remove(sceneryGroup.children[0]);

  // 1. Pine Forest Perimeter & Alpine Foothills (castShadow: false on distant trees!)
  const pines = [modelBank.pine1, modelBank.pine2].filter(Boolean);
  if (pines.length > 0) {
    const placements = [
      // Midground flanking pines
      [-10.5, -8, 7.2, false], [11.2, -9, 7.6, false],
      [-13.5, -15, 8.8, false], [13.2, -16, 8.2, false],
      [-12.2, -23, 9.2, false], [12.5, -24, 9.5, false],
      [-17.0, -12, 9.5, false], [17.5, -13, 9.0, false],
      // Distant alpine ridge pines behind target
      [-16, -34, 11.5, false], [-9.5, -38, 12.2, false], [-3.0, -42, 13.0, false],
      [4.2, -41, 12.6, false], [10.8, -37, 11.8, false], [17.5, -35, 11.4, false],
      [-23, -29, 12.8, false], [24, -28, 12.4, false],
      [-21, -46, 15.0, false], [-11, -52, 16.0, false], [0, -54, 16.5, false],
      [12, -50, 15.5, false], [22, -45, 14.8, false],
    ];
    placements.forEach(([x, z, h, cast], idx) => {
      const src = pines[idx % pines.length];
      const tree = fitModel(src, h, { groundBottom: true, rotY: idx * 1.37, castShadow: cast });
      // Match gentle meadow elevation
      const laneMask = Math.max(0, Math.min(1, (Math.abs(x) - 10.5) / 14));
      const farMask = Math.max(0, Math.min(1, (-z - 28) / 26));
      const mask = Math.max(laneMask, farMask);
      const y = Math.max(
        0,
        mask * (Math.sin(x * 0.065) * 4.5 + Math.cos(z * 0.055) * 4.2 + Math.sin((x + z) * 0.04) * 3.8 + farMask * farMask * 16.0 + laneMask * 4.2)
      );
      tree.position.set(x, y - 0.25, z);
      sceneryGroup.add(tree);
    });
  }

  // 2. Medieval Wooden Fences lining both edges of the archery lane
  if (modelBank.fence) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const f = fitModel(modelBank.fence, 2.8, { groundBottom: true, rotY: Math.PI / 2, castShadow: i < 3 });
        f.position.set(side * 6.8, 0, -4.5 - i * 3.1);
        sceneryGroup.add(f);
      }
    }
  }

  // 3. Medieval Range Cart parked visibly along left edge
  if (modelBank.cart) {
    const cart = fitModel(modelBank.cart, 2.75, { groundBottom: true, rotY: 0.72, castShadow: true });
    cart.position.set(-5.3, 0, -11.4);
    sceneryGroup.add(cart);
  }

  // 4. Poly Haven Wooden Arrow Supply Crates & Medieval Range Campfire
  if (modelBank.crate) {
    const crateSpots = [
      [-4.15, -7.4, 1.05, 0.35],
      [4.55, -8.2, 1.08, -0.55],
      [-5.6, -15.2, 1.12, 1.15],
    ];
    for (const [bx, bz, bh, ry] of crateSpots) {
      const b = fitModel(modelBank.crate, bh, { groundBottom: true, rotY: ry, castShadow: true });
      b.position.set(bx, 0, bz);
      sceneryGroup.add(b);
    }
  }
  if (modelBank.bonfire) {
    const fire = fitModel(modelBank.bonfire, 1.25, { groundBottom: true, rotY: 0.4, castShadow: false });
    fire.position.set(5.3, 0, -14.8);
    sceneryGroup.add(fire);
  }

  // 5. Poly Haven Alpine Boulders dotting the meadow edges
  if (modelBank.boulder) {
    const boulderSpots = [
      [-6.8, -16.8, 2.2, 0.5],
      [6.4, -15.8, 2.0, 2.1],
      [7.8, -24.5, 3.0, 1.1],
      [-8.2, -25.0, 2.8, -0.9],
    ];
    for (const [rx, rz, rs, ry] of boulderSpots) {
      const r = fitModel(modelBank.boulder, rs, { groundBottom: true, rotY: ry, castShadow: false });
      r.position.set(rx, -0.15, rz);
      sceneryGroup.add(r);
    }
  }
}

// ==================== STAGED OPEN-SOURCE ASSET STREAMING ====================
async function loadOpenSourceAssets() {
  const loadGltf = (url) => gltfLoader.loadAsync(url).catch((e) => { console.warn('3D load fail:', url, e); return null; });
  const loadTex = (url, repX, repY, srgb) => texLoader.loadAsync(url).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }).catch(() => null);

  // STAGE 1: Fast jsDelivr Hero Bow + Golden Bow + Arrow + Alpine Pines, Fences, Cart & Bonfire
  await Promise.all([
    loadGltf(`${QUAT_CDN}/medieval_weapons_pack/Bow_Wooden.glb`).then((g) => {
      if (g) { modelBank.bowWood = g.scene; mountFirstPersonBow(state.roundIdx === 2); }
    }),
    loadGltf(`${QUAT_CDN}/medieval_weapons_pack/Bow_Golden.glb`).then((g) => {
      if (g) { modelBank.bowGold = g.scene; if (state.roundIdx === 2) mountFirstPersonBow(true); }
    }),
    loadGltf(`${QUAT_CDN}/medieval_weapons_pack/Arrow.glb`).then((g) => {
      if (g) { modelBank.arrow = g.scene; mountNockedArrow(); }
    }),
    loadGltf(`${QUAT_CDN}/nature_pack/PineTree_1.glb`).then((g) => {
      if (g) { modelBank.pine1 = g.scene; rebuildScenery(); }
    }),
    loadGltf(`${QUAT_CDN}/nature_pack/PineTree_2.glb`).then((g) => {
      if (g) { modelBank.pine2 = g.scene; rebuildScenery(); }
    }),
    loadGltf(`${QUAT_CDN}/medieval_village_pack/Fence.glb`).then((g) => {
      if (g) { modelBank.fence = g.scene; rebuildScenery(); }
    }),
    loadGltf(`${QUAT_CDN}/medieval_village_pack/Cart.glb`).then((g) => {
      if (g) { modelBank.cart = g.scene; rebuildScenery(); }
    }),
    loadGltf(`${QUAT_CDN}/medieval_village_pack/Bonfire_Lit.glb`).then((g) => {
      if (g) { modelBank.bonfire = g.scene; rebuildScenery(); }
    }),
  ]);

  if (loadingPill) loadingPill.hidden = true;

  // STAGE 2: Poly Haven Alpine HDRI + Turf PBR + Wooden Supply Crates & Boulders (non-blocking!)
  Promise.all([
    new HDRLoader()
      .setCrossOrigin('anonymous')
      .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/alps_field_1k.hdr`)
      .then((hdr) => {
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        scene.environment = pmrem.fromEquirectangular(hdr).texture;
        scene.background = hdr;
        scene.backgroundBlurriness = 0.01;
        scene.backgroundIntensity = 1.05;
        skyDome.visible = false;
      })
      .catch(() => {}),
    loadTex(`${PH_CDN}/Textures/jpg/1k/grass_path_2/grass_path_2_diff_1k.jpg`, 24, 24, true).then((t) => {
      if (t) { turfMat.map = t; turfMat.color.setHex(0xd6eab9); turfMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/grass_path_2/grass_path_2_nor_gl_1k.jpg`, 24, 24, false).then((t) => {
      if (t) { turfMat.normalMap = t; turfMat.normalScale = new THREE.Vector2(0.85, 0.85); turfMat.needsUpdate = true; }
    }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/wooden_military_crate/wooden_military_crate_1k.gltf`).then((g) => { if (g) { modelBank.crate = g.scene; rebuildScenery(); } }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/boulder_01/boulder_01_1k.gltf`).then((g) => { if (g) { modelBank.boulder = g.scene; rebuildScenery(); } }),
  ]);
}
loadOpenSourceAssets();

// ==================== LEADERBOARD & CONTROLS ====================
function loadLeaderboard() {
  try {
    const raw = JSON.parse(localStorage.getItem(LB_KEY) || '[]');
    if (Array.isArray(raw)) return raw.slice(0, 5);
  } catch {}
  return [];
}

function saveLeaderboard(entry) {
  const list = loadLeaderboard();
  list.push(entry);
  list.sort((a, b) => b.score - a.score || b.xCount - a.xCount);
  const top = list.slice(0, 5);
  try { localStorage.setItem(LB_KEY, JSON.stringify(top)); } catch {}
  renderLeaderboard();
  return top[0] === entry;
}

function renderLeaderboard() {
  const list = loadLeaderboard();
  const html = list.length
    ? list
        .map(
          (e, i) => `
          <div class="ar-lb-row">
            <span>#${i + 1} ${e.medal} · ${e.xCount}X · ${e.mode}</span>
            <span class="sc">${e.score} / 90</span>
          </div>`
        )
        .join('')
    : '<div class="ar-lb-empty">暂无比赛成绩 — 射出你的首场满分！</div>';
  startLbList.innerHTML = html;
  endLbList.innerHTML = html;
}

function getEffectiveCtrlMode() {
  if (state.ctrlPref !== 'auto') return state.ctrlPref;
  const bound = Object.keys(shell.roleToDevice).length;
  if (bound >= 2 || (state.imu.leftActive && state.imu.rightActive)) return 'dual';
  if (bound === 1 || state.imu.leftActive || state.imu.rightActive) return 'single';
  return 'mouse';
}

function updateCtrlBadge() {
  const eff = getEffectiveCtrlMode();
  if (eff === 'dual') hudCtrlModeEl.textContent = '👐 双持弓箭';
  else if (eff === 'single') hudCtrlModeEl.textContent = '☝️ 单持瞄射';
  else hudCtrlModeEl.textContent = '🖱️ 键鼠模式';
}

// VoiceStick Shell (100% preserved motion physics & bindings)
const shell = new VoiceStickGameShell({
  title: '体感竞技射箭',
  subtitle: 'TARGET ARCHERY 3D PBR',
  roles: ['leftHand', 'rightHand'],
  accent: '#84cc16',
  controlsHint: '双持：左手稳瞄 + 右手按语音键后拉放箭 | 单持：倾角瞄准 + 按住语音键拉弓松开 | 鼠标/WASD瞄准 + 左键/Space放箭 · R回正',
  onSample(sample, role, tracker) {
    if (shell.calibOpen) return;
    if (role === 'leftHand') {
      state.imu.leftActive = true;
      state.imu.leftTracker = tracker;
    } else if (role === 'rightHand') {
      state.imu.rightActive = true;
      state.imu.rightTracker = tracker;
    }
    state.mouseActive = false;
    updateCtrlBadge();

    const eff = getEffectiveCtrlMode();
    const isAimDevice = eff === 'dual' ? role === 'leftHand' : true;
    if (isAimDevice && state.phase === 'aim') {
      const yawTerm = Math.max(-0.65, Math.min(0.65, tracker.yaw * 0.72));
      const nx = Math.max(-1, Math.min(1, tracker.roll * 1.15 - yawTerm * 0.68));
      const ny = Math.max(-1, Math.min(1, tracker.pitch * 1.35));
      const spanX = Math.min(340, W * 0.34);
      const spanY = Math.min(230, H * 0.30);
      const alpha = state.drawing ? 0.18 : 0.42;
      state.targetAimX += (nx * spanX - state.targetAimX) * alpha;
      state.targetAimY += (ny * spanY - state.targetAimY) * alpha;
    }

    if (eff === 'dual' && role === 'rightHand' && state.drawing && state.imu.rightPrimaryDown) {
      const pullAccel = Math.max(0, -tracker.linAccel[2] * 0.65 + Math.max(0, -tracker.pitch) * 0.75 + tracker.gyroMag * 0.0025);
      state.imu.pullBonus = Math.min(1.6, pullAccel);
    }
  },
  onButton({ role, button, action }) {
    if (shell.calibOpen) return;
    const eff = getEffectiveCtrlMode();

    if (button === 'primary') {
      if (action === 'down' && (state.phase === 'menu' || state.phase === 'finished')) {
        startMatch();
        return;
      }
      if (eff === 'dual') {
        if (role === 'rightHand') {
          if (action === 'down') {
            state.imu.rightPrimaryDown = true;
            beginDraw();
          } else if (action === 'up') {
            state.imu.rightPrimaryDown = false;
            releaseArrow();
          }
        }
      } else {
        if (action === 'down') {
          state.imu.singlePrimaryDown = true;
          beginDraw();
        } else if (action === 'up') {
          state.imu.singlePrimaryDown = false;
          releaseArrow();
        }
      }
    } else if (button === 'secondary' && action === 'down') {
      cancelDraw();
    }
  },
  onRecenter() {
    state.targetAimX = 0;
    state.targetAimY = 0;
    state.aimX = 0;
    state.aimY = 0;
  },
  onStatusChange() {
    updateCtrlBadge();
  },
});

// Procedural Archery SFX
function sfxBowDraw() {
  shell.sfx.tone({ freq: 140, endFreq: 215, duration: 0.22, type: 'triangle', gain: 0.08 });
}

function sfxBowRelease(tension) {
  shell.sfx.tone({ freq: 210 + tension * 110, endFreq: 92, duration: 0.19, type: 'triangle', gain: 0.22 });
  shell.sfx.whoosh(0.95 + tension * 0.55);
}

function sfxTargetThud(pts, isX) {
  shell.sfx.tone({ freq: 145, endFreq: 52, duration: 0.13, type: 'sine', gain: 0.30 });
  shell.sfx.noise({ duration: 0.07, filterFreq: 750, q: 1.4, gain: 0.20 });
  if (isX) {
    shell.sfx.fanfare();
  } else if (pts >= 9) {
    shell.sfx.chime(7);
    shell.sfx.chime(11);
  } else if (pts >= 6) {
    shell.sfx.chime(4);
  } else if (pts === 0) {
    shell.sfx.fail();
  }
}

// Mouse & Keyboard Input
glCanvas.addEventListener('pointermove', (e) => {
  if (state.phase !== 'aim' && state.phase !== 'roundTransition') return;
  const rect = glCanvas.getBoundingClientRect();
  const cx = rect.width * 0.5;
  const cy = rect.height * 0.48;
  state.mouseActive = true;
  state.targetAimX = Math.max(-rect.width * 0.42, Math.min(rect.width * 0.42, e.clientX - rect.left - cx));
  state.targetAimY = Math.max(-rect.height * 0.38, Math.min(rect.height * 0.38, e.clientY - rect.top - cy));
});

glCanvas.addEventListener('pointerdown', (e) => {
  if (shell.calibOpen || state.phase !== 'aim') return;
  shell.sfx.ensure();
  if (e.button === 2) {
    cancelDraw();
    return;
  }
  if (e.button === 0) {
    state.mouseDown = true;
    beginDraw();
  }
});

window.addEventListener('pointerup', (e) => {
  if (e.button === 0 && state.mouseDown) {
    state.mouseDown = false;
    releaseArrow();
  }
});

glCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  if (shell.calibOpen) return;
  state.keys.add(e.code);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  if (e.code === 'Space' && !e.repeat) {
    shell.sfx.ensure();
    if (state.phase === 'aim') {
      state.spaceDown = true;
      beginDraw();
    }
  } else if (e.code === 'Escape') {
    cancelDraw();
  }
});

window.addEventListener('keyup', (e) => {
  state.keys.delete(e.code);
  if (e.code === 'Space' && state.spaceDown) {
    state.spaceDown = false;
    releaseArrow();
  }
});

// UI Buttons
ctrlChips.forEach((c) => {
  c.addEventListener('click', () => {
    ctrlChips.forEach((x) => x.classList.remove('active'));
    c.classList.add('active');
    state.ctrlPref = c.dataset.ctrl;
    updateCtrlBadge();
    shell.sfx.tone({ freq: 540, duration: 0.06, gain: 0.09 });
  });
});

btnStart.addEventListener('click', () => { shell.sfx.ensure(); startMatch(); });
btnReplay.addEventListener('click', () => { shell.sfx.ensure(); startMatch(); });
btnEndMenu.addEventListener('click', () => openMenu());
btnHudMenu.addEventListener('click', () => openMenu());

function openMenu() {
  state.phase = 'menu';
  hudEl.hidden = true;
  endOverlay.hidden = true;
  startOverlay.hidden = false;
  clearStuckArrows();
  clearFlyingArrow();
  renderLeaderboard();
}

function clearStuckArrows() {
  for (const sa of state.stuckArrows) {
    if (sa.mesh) stuckArrowsGroup.remove(sa.mesh);
  }
  state.stuckArrows = [];
}

function clearFlyingArrow() {
  if (state.arrow && state.arrow.mesh) {
    scene.remove(state.arrow.mesh);
  }
  state.arrow = null;
  arrowTrailLine.visible = false;
}

function rollWindForArrow() {
  const rd = ROUNDS[state.roundIdx];
  state.windSpeed = +(rd.windMin + Math.random() * (rd.windMax - rd.windMin)).toFixed(1);
  const side = Math.random() < 0.5 ? 0 : Math.PI;
  state.windAngle = side + (Math.random() - 0.5) * 0.72;
  state.windX = Math.cos(state.windAngle) * state.windSpeed;
  state.windY = Math.sin(state.windAngle) * state.windSpeed;
  updateWindHud();
}

function updateWindHud() {
  hudWindSpeedEl.textContent = `${state.windSpeed.toFixed(1)} m/s`;
  const deg = (state.windAngle * 180) / Math.PI;
  hudWindArrowEl.style.transform = `rotate(${deg.toFixed(1)}deg)`;

  const horiz = state.windX > 0.35 ? '向右' : state.windX < -0.35 ? '向左' : '';
  const vert = state.windY > 0.35 ? '下压' : state.windY < -0.35 ? '上扬' : '';
  const str = state.windSpeed < 1.8 ? '微风' : state.windSpeed < 3.8 ? '中风' : '强风';
  hudWindDirEl.textContent = `${str} ${horiz}${vert}`.trim();
}

function renderScorecard() {
  const curSlotIdx = state.roundIdx * 3 + state.arrowInRound;
  let html = '';
  for (let i = 0; i < 9; i++) {
    if (i === 3 || i === 6) html += '<div class="ar-slot-sep"></div>';
    const rec = state.scores[i];
    if (rec) {
      const cls = rec.pts >= 9 ? 'gold' : rec.pts >= 7 ? 'red' : rec.pts >= 5 ? 'blue' : 'hit';
      const txt = rec.isX ? 'X' : rec.pts === 0 ? 'M' : String(rec.pts);
      html += `<div class="ar-slot ${cls}">${txt}</div>`;
    } else if (i === curSlotIdx && state.phase !== 'finished') {
      html += `<div class="ar-slot active">●</div>`;
    } else {
      html += `<div class="ar-slot">-</div>`;
    }
  }
  hudScorecardEl.innerHTML = html;
  hudScoreEl.textContent = String(state.totalScore);
  hudXCountEl.textContent = String(state.xCount);
  hudRoundTitleEl.textContent = ROUNDS[state.roundIdx].label;
}

function syncRoundTargetGeometry() {
  const rd = ROUNDS[state.roundIdx];
  targetBossGroup.scale.setScalar(rd.targetRadius3D);
  targetAssembly.position.set(state.targetOffsetX, 0, -rd.dist3D);
  updateDistanceSign(rd.distM);
  mountFirstPersonBow(state.roundIdx === 2);
}

function startMatch() {
  state.roundIdx = 0;
  state.arrowInRound = 0;
  state.scores = [];
  state.totalScore = 0;
  state.xCount = 0;
  clearStuckArrows();
  clearFlyingArrow();
  state.aimX = 0;
  state.aimY = 0;
  state.targetAimX = 0;
  state.targetAimY = 0;
  state.drawing = false;
  state.drawTension = 0;
  state.holdFullSec = 0;
  state.fatigue = 0;
  state.impactZoom = 0;
  state.lastImpact = null;
  state.targetPhase = 0;
  state.targetOffsetX = 0;

  startOverlay.hidden = true;
  endOverlay.hidden = true;
  hudEl.hidden = false;
  updateCtrlBadge();
  beginRound(0);
}

function beginRound(idx) {
  state.roundIdx = idx;
  state.arrowInRound = 0;
  clearStuckArrows();
  clearFlyingArrow();
  state.targetPhase = 0;
  state.targetOffsetX = 0;
  state.phase = 'roundTransition';
  state.roundBannerTimer = 0.85;
  syncRoundTargetGeometry();
  rollWindForArrow();
  renderScorecard();
  shell.sfx.chime(idx * 2);
}

function beginDraw() {
  if (state.phase !== 'aim' || state.drawing) return;
  state.drawing = true;
  state.drawTension = 0.08;
  state.holdFullSec = 0;
  state.fatigue = 0;
  state.imu.pullBonus = 0;
  sfxBowDraw();
}

function cancelDraw() {
  if (!state.drawing) return;
  state.drawing = false;
  state.drawTension = 0;
  state.holdFullSec = 0;
  state.fatigue = 0;
  shell.sfx.tone({ freq: 180, endFreq: 110, duration: 0.1, gain: 0.08 });
}

// Unproject exact screen crosshair coordinate onto the 3D target face plane z = targetFaceZ!
const raycaster = new THREE.Raycaster();
const targetPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

function unprojectScreenToTargetPlane(screenX, screenY, planeWorldZ) {
  const ndcX = (screenX / W) * 2 - 1;
  const ndcY = -(screenY / H) * 2 + 1;
  raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  targetPlane.constant = -planeWorldZ;
  const out = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(targetPlane, out)) {
    return out;
  }
  return new THREE.Vector3(0, TARGET_CENTER_Y, planeWorldZ);
}

function releaseArrow() {
  if (state.phase !== 'aim' || !state.drawing) return;
  const tension = state.drawTension;
  state.drawing = false;
  state.drawTension = 0;
  state.holdFullSec = 0;

  if (tension < 0.22) {
    cancelDraw();
    return;
  }

  const rd = ROUNDS[state.roundIdx];
  const faceZ = -rd.dist3D + TARGET_FACE_Z_LOCAL * rd.targetRadius3D;
  const flightDur = 0.42 + (rd.distM / 70) * 0.34 + (1 - tension) * 0.18;

  // WYSIWYG 3D unprojection of optical sight point directly onto target plane!
  const sightScreenX = W * 0.5 + state.aimX + state.swayX;
  const sightScreenY = H * 0.48 + state.aimY + state.swayY;
  const aimWorld = unprojectScreenToTargetPlane(sightScreenX, sightScreenY, faceZ);

  // Authentic ballistic physics: crosswind drift + under-draw gravity drop + fatigue scatter
  const windDriftX = state.windX * rd.windInfluence3D;
  const windDriftY = -state.windY * rd.windInfluence3D * 0.55; // positive windY = '下压' -> downward (-Y)
  const underDraw = Math.max(0, 0.88 - tension);
  const gravityDrop = underDraw * underDraw * 2.95 + (1 - tension) * 0.26;
  const scatter = state.fatigue * 0.24;
  const scatterX = (Math.random() - 0.5) * scatter;
  const scatterY = (Math.random() - 0.5) * scatter;

  const endPos = new THREE.Vector3(
    aimWorld.x + windDriftX + scatterX,
    aimWorld.y + windDriftY - gravityDrop + scatterY,
    faceZ
  );

  // Start point right at the first-person bow hand in world space
  const startPos = new THREE.Vector3(0.24, -0.14, -0.95).applyMatrix4(camera.matrixWorld);

  const arrowMesh = buildNormalizedArrow(0.92);
  arrowMesh.position.copy(startPos);
  scene.add(arrowMesh);

  state.arrow = {
    mesh: arrowMesh,
    startPos,
    endPos,
    arcPeak: 0.72 + (rd.distM / 70) * 0.92,
    windCurveX: windDriftX * 0.45,
    t: 0,
    dur: flightDur,
    tension,
    trail: [],
  };
  arrowTrailLine.visible = true;
  state.phase = 'flying';
  sfxBowRelease(tension);
}

function evalArrowPos(a, u) {
  const x = THREE.MathUtils.lerp(a.startPos.x, a.endPos.x, u) - a.windCurveX * Math.sin(u * Math.PI) * 0.45;
  const y = THREE.MathUtils.lerp(a.startPos.y, a.endPos.y, u) + Math.sin(u * Math.PI) * a.arcPeak;
  const z = THREE.MathUtils.lerp(a.startPos.z, a.endPos.z, u);
  return new THREE.Vector3(x, y, z);
}

function resolveArrowImpact() {
  const rd = ROUNDS[state.roundIdx];
  const a = state.arrow;
  const targetWorldX = state.targetOffsetX;
  const relX = a.endPos.x - targetWorldX;
  const relY = a.endPos.y - TARGET_CENTER_Y;
  const dist = Math.hypot(relX, relY);

  let pts = 0;
  let isX = false;
  const hitTarget = dist <= rd.targetRadius3D;

  if (hitTarget) {
    const ringW = rd.targetRadius3D / 10;
    pts = Math.max(1, Math.min(10, 10 - Math.floor(dist / ringW)));
    if (dist <= ringW * 0.46) {
      pts = 10;
      isX = true;
    }

    // Embed real 3D arrow solidly into the moving 3D straw target!
    const stuckMesh = buildNormalizedArrow(0.90);
    const faceZLocal = TARGET_FACE_Z_LOCAL * rd.targetRadius3D;
    stuckMesh.position.set(relX, TARGET_CENTER_Y + relY, faceZLocal - 0.14);
    // Arrow arrived along -Z with slight downward pitch -> tip points into -Z, tail sticks out +Z & slightly up
    stuckMesh.rotation.set(-0.08, Math.PI, 0);
    const baseQuat = stuckMesh.quaternion.clone();
    stuckArrowsGroup.add(stuckMesh);

    state.stuckArrows.push({
      mesh: stuckMesh,
      baseQuat,
      relX,
      relY,
      wobble: 1.0,
      pts,
      isX,
    });
  }

  state.scores.push({ round: state.roundIdx, pts, isX });
  state.totalScore += pts;
  if (isX) state.xCount++;

  const worldHitPos = new THREE.Vector3(a.endPos.x, Math.max(0.15, a.endPos.y), a.endPos.z);
  state.lastImpact = {
    relX,
    relY,
    worldPos: worldHitPos,
    pts,
    isX,
    hitTarget,
  };

  if (a.mesh) scene.remove(a.mesh);
  state.arrow = null;
  arrowTrailLine.visible = false;

  state.phase = 'impact';
  state.impactTimer = isX || pts >= 9 ? 1.55 : 1.25;

  if (pts >= 8) {
    spawn3DHitSparks(worldHitPos, isX, pts);
  }
  sfxTargetThud(pts, isX);
  renderScorecard();
}

function advanceAfterImpact() {
  state.lastImpact = null;
  state.arrowInRound++;
  if (state.arrowInRound >= 3) {
    if (state.roundIdx >= ROUNDS.length - 1) {
      finishMatch();
      return;
    }
    beginRound(state.roundIdx + 1);
  } else {
    state.phase = 'aim';
    rollWindForArrow();
    renderScorecard();
  }
}

function finishMatch() {
  state.phase = 'finished';
  let medal = '🎯 精准新秀';
  let medalIcon = '🎯';
  if (state.totalScore >= 78) {
    medal = '🥇 奥运十环神射手';
    medalIcon = '🥇';
  } else if (state.totalScore >= 62) {
    medal = '🥈 森林银牌弓手';
    medalIcon = '🥈';
  } else if (state.totalScore >= 45) {
    medal = '🥉 靶场铜牌射手';
    medalIcon = '🥉';
  }

  const eff = getEffectiveCtrlMode();
  const modeLabel = eff === 'dual' ? '双持' : eff === 'single' ? '单持' : '键鼠';
  const isRecord = saveLeaderboard({
    score: state.totalScore,
    xCount: state.xCount,
    medal: medalIcon,
    mode: modeLabel,
  });

  endKicker.textContent = isRecord ? '✨ NEW HIGH SCORE · 刷新纪录!' : '3 ROUNDS · 9 ARROWS COMPLETE';
  endTitle.textContent = medal;
  endSubtitle.textContent = `9 箭总计 ${state.totalScore} / 90 环，其中命中 ${state.xCount} 记黄金 X 靶心！`;

  const avg = (state.totalScore / 9).toFixed(1);
  endStats.innerHTML = `
    <div class="ar-stat-tile"><div class="ar-stat-label">最终总分</div><div class="ar-stat-val">${state.totalScore} / 90</div></div>
    <div class="ar-stat-tile"><div class="ar-stat-label">X 靶心数</div><div class="ar-stat-val">${state.xCount} X</div></div>
    <div class="ar-stat-tile"><div class="ar-stat-label">箭均环数</div><div class="ar-stat-val">${avg} 环</div></div>
  `;

  endBreakdown.innerHTML = ROUNDS.map((rd, rIdx) => {
    const rArrows = state.scores.slice(rIdx * 3, rIdx * 3 + 3);
    const sum = rArrows.reduce((acc, b) => acc + b.pts, 0);
    const detail = rArrows.map((ar) => (ar.isX ? 'X' : ar.pts)).join(' · ');
    return `<div class="ar-rb-item"><strong>${rd.distM}m</strong>: ${sum}分<br /><small>${detail}</small></div>`;
  }).join('');

  endOverlay.hidden = false;
  shell.sfx.fanfare();
}

// ==================== SIMULATION UPDATE ====================
const baseCamPos = new THREE.Vector3(0, 1.78, 0.45);
const curCamPos = baseCamPos.clone();
const curLookAt = new THREE.Vector3(0, TARGET_CENTER_Y, -13.5);

function update(rawDt) {
  const dt = Math.min(0.05, rawDt);
  state.time += dt;

  const rd = ROUNDS[state.roundIdx];

  // Animate 3D wind pennants & striped windsock dynamically!
  const windDirSign = state.windX >= 0 ? 1 : -1;
  const speedRatio = Math.min(1, state.windSpeed / 6.2);
  for (const f of dynamicFlags) {
    const pos = f.cloth.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const bx = f.basePos[i * 3];
      const by = f.basePos[i * 3 + 1];
      const u = bx / 1.35;
      const flutter = Math.sin(state.time * (5.5 + state.windSpeed * 2.2) - u * 4.5 + f.phase) * (0.08 + speedRatio * 0.14) * u;
      const droop = -(1 - speedRatio) * 0.28 * u * u;
      pos.setXYZ(i, bx * windDirSign, by + droop, flutter);
    }
    pos.needsUpdate = true;
    f.cloth.geometry.computeVertexNormals();
  }

  // Striped 3D Windsock segments
  let sx = 0;
  let sy = 3.65;
  let sz = 0;
  for (let i = 0; i < sockSegments.length; i++) {
    const seg = sockSegments[i];
    const droop = (1 - speedRatio) * (0.48 + i * 0.14);
    const flutter = Math.sin(state.time * (5.5 + state.windSpeed * 2.3) - i * 0.9) * (0.09 + speedRatio * 0.12);
    const yaw = windDirSign > 0 ? 0 : Math.PI;
    const pitch = -droop + flutter;
    seg.position.set(sx, sy, sz);
    seg.rotation.set(0, yaw, pitch);
    const step = 0.27;
    sx += Math.cos(yaw) * Math.cos(pitch) * step;
    sy += Math.sin(pitch) * step;
    sz += Math.sin(state.time * 4 + i) * 0.025;
  }

  // Wind-drifting 3D pollen motes
  for (const p of pollenMeshes) {
    p.position.x += (state.windX * 0.45 + 0.15) * dt;
    p.position.y += (-state.windY * 0.18 + Math.sin(state.time * 1.8 + p.userData.phase) * 0.25) * dt;
    if (p.position.x > 9) p.position.x = -9;
    if (p.position.x < -9) p.position.x = 9;
    if (p.position.y > 5.2) p.position.y = 0.6;
    if (p.position.y < 0.4) p.position.y = 4.6;
  }

  // 3D Impact Spark Particles
  for (let i = particles3d.length - 1; i >= 0; i--) {
    const p = particles3d[i];
    p.life -= dt;
    p.vel.y -= 7.5 * dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    p.mat.opacity = Math.max(0, p.life / p.maxLife);
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mat.dispose();
      particles3d.splice(i, 1);
    }
  }

  // Target oscillation
  if (state.phase === 'aim' || state.phase === 'flying' || state.phase === 'roundTransition') {
    state.targetPhase += rd.moveSpeed * dt;
  }
  state.targetOffsetX = rd.moveAmp3D > 0 ? Math.sin(state.targetPhase) * rd.moveAmp3D : 0;
  targetAssembly.position.set(state.targetOffsetX, 0, -rd.dist3D);

  // Stuck 3D arrow vibration decay
  for (const sa of state.stuckArrows) {
    if (sa.wobble > 0) {
      sa.wobble = Math.max(0, sa.wobble - dt * 1.9);
      const vib = Math.sin(state.time * 46) * sa.wobble * 0.08;
      sa.mesh.quaternion.copy(sa.baseQuat);
      sa.mesh.rotateX(vib);
      sa.mesh.rotateY(vib * 0.7);
    }
  }

  // Round transition timer
  if (state.phase === 'roundTransition') {
    state.roundBannerTimer -= dt;
    if (state.roundBannerTimer <= 0) {
      state.phase = 'aim';
      if (state.imu.singlePrimaryDown || state.imu.rightPrimaryDown || state.mouseDown || state.spaceDown) {
        beginDraw();
      }
    }
  }

  // Aiming & Drawing logic
  if (state.phase === 'aim') {
    const kSpd = state.drawing ? 185 : 275;
    let kx = 0;
    let ky = 0;
    if (state.keys.has('KeyA') || state.keys.has('ArrowLeft')) kx -= 1;
    if (state.keys.has('KeyD') || state.keys.has('ArrowRight')) kx += 1;
    if (state.keys.has('KeyW') || state.keys.has('ArrowUp')) ky -= 1;
    if (state.keys.has('KeyS') || state.keys.has('ArrowDown')) ky += 1;
    if (kx !== 0 || ky !== 0) {
      state.targetAimX = Math.max(-W * 0.36, Math.min(W * 0.36, state.targetAimX + kx * kSpd * dt));
      state.targetAimY = Math.max(-H * 0.32, Math.min(H * 0.32, state.targetAimY + ky * kSpd * dt));
    }

    state.aimX += (state.targetAimX - state.aimX) * Math.min(1, dt * 13);
    state.aimY += (state.targetAimY - state.aimY) * Math.min(1, dt * 13);

    if (state.drawing) {
      const rate = 0.88 + state.imu.pullBonus * 0.55;
      state.drawTension = Math.min(1, state.drawTension + rate * dt);
      state.imu.pullBonus *= Math.pow(0.2, dt);
      if (state.drawTension >= 0.96) {
        state.holdFullSec += dt;
        if (state.holdFullSec > 2.4) {
          state.fatigue = Math.min(1, (state.holdFullSec - 2.4) / 2.2);
        }
      }
      const swayAmp = (state.drawTension >= 0.85 ? 4.5 : 8.5) + state.fatigue * 18;
      const swayFreq = 1.9 + state.fatigue * 6.5;
      state.swayX = Math.sin(state.time * swayFreq) * swayAmp;
      state.swayY = Math.cos(state.time * swayFreq * 1.37) * swayAmp * 0.82;
    } else {
      state.swayX *= Math.pow(0.05, dt);
      state.swayY *= Math.pow(0.05, dt);
    }
  }

  // Flying 3D Arrow Trajectory
  if (state.phase === 'flying' && state.arrow) {
    const a = state.arrow;
    a.t += dt;
    const u = Math.min(1, a.t / a.dur);
    const pos = evalArrowPos(a, u);
    const nextPos = evalArrowPos(a, Math.min(1.02, u + 0.025));

    a.mesh.position.copy(pos);
    a.mesh.lookAt(nextPos);
    a.mesh.rotateZ(state.time * 24); // aerodynamic fletching spin!

    a.trail.push(pos.clone());
    if (a.trail.length > TRAIL_MAX) a.trail.shift();
    for (let i = 0; i < TRAIL_MAX; i++) {
      const pt = a.trail[Math.min(i, a.trail.length - 1)] || pos;
      trailPositions[i * 3] = pt.x;
      trailPositions[i * 3 + 1] = pt.y;
      trailPositions[i * 3 + 2] = pt.z;
    }
    trailGeo.attributes.position.needsUpdate = true;

    if (u >= 1) {
      resolveArrowImpact();
    }
  }

  // Impact zoom cam timing
  if (state.phase === 'impact') {
    state.impactTimer -= dt;
    const targetZoom = state.impactTimer > 0.25 ? 1 : 0;
    state.impactZoom += (targetZoom - state.impactZoom) * Math.min(1, dt * 10);
    if (state.impactTimer <= 0) {
      advanceAfterImpact();
    }
  } else {
    state.impactZoom += (0 - state.impactZoom) * Math.min(1, dt * 8);
  }

  // ==================== CAMERA & FIRST-PERSON 3D BOW RIG UPDATE ====================
  let desiredPos = baseCamPos.clone();
  let desiredLook = new THREE.Vector3(0, TARGET_CENTER_Y, -rd.dist3D);
  let desiredFov = 42;

  if (state.phase === 'menu') {
    // Gentle scenic alpine pan behind the shooting line
    desiredPos.set(Math.sin(state.time * 0.28) * 1.4, 2.05, 1.4);
    desiredLook.set(0, TARGET_CENTER_Y, -13.5);
    desiredFov = 44;
  } else if (state.phase === 'impact' && state.lastImpact && state.impactZoom > 0.02) {
    // Dramatic 3D close-up camera swooping right up to the vibrating arrow in the straw target!
    const imp = state.lastImpact;
    const zoomTarget = new THREE.Vector3(
      state.targetOffsetX + THREE.MathUtils.clamp(imp.relX * 0.55, -0.85, 0.85),
      TARGET_CENTER_Y + THREE.MathUtils.clamp(imp.relY * 0.55, -0.85, 0.85),
      -rd.dist3D + TARGET_FACE_Z_LOCAL * rd.targetRadius3D
    );
    const closePos = new THREE.Vector3(zoomTarget.x + 0.55, zoomTarget.y + 0.14, zoomTarget.z + 3.05);
    desiredPos.lerpVectors(baseCamPos, closePos, state.impactZoom);
    desiredLook.lerpVectors(new THREE.Vector3(0, TARGET_CENTER_Y, -rd.dist3D), zoomTarget, state.impactZoom);
    desiredFov = THREE.MathUtils.lerp(42, 33, state.impactZoom);
  } else if (state.phase === 'aim') {
    // Subtle focus zoom when drawing to full tension
    desiredFov = 42 - state.drawTension * 7.5;
  } else if (state.phase === 'flying' && state.arrow) {
    desiredFov = 37;
    desiredLook.lerp(state.arrow.mesh.position, 0.22);
  }

  curCamPos.lerp(desiredPos, Math.min(1, dt * 9));
  curLookAt.lerp(desiredLook, Math.min(1, dt * 11));
  camera.position.copy(curCamPos);
  camera.lookAt(curLookAt);
  camera.fov += (desiredFov - camera.fov) * Math.min(1, dt * 9);
  camera.updateProjectionMatrix();

  // First-person 3D Bow & Dynamic Bending Bowstring
  const showBow = state.phase === 'aim' || state.phase === 'roundTransition' || state.phase === 'flying';
  bowRig.visible = showBow && state.impactZoom < 0.2;
  if (bowRig.visible) {
    const t = state.drawTension;
    const normAimX = (state.aimX + state.swayX) / (W * 0.5);
    const normAimY = (state.aimY + state.swayY) / (H * 0.5);
    // Position bow cleanly in right foreground well away from near plane, pulling slightly inward at full draw
    bowRig.position.set(
      0.40 - t * 0.06 + normAimX * 0.12,
      -0.18 - normAimY * 0.09 + Math.sin(state.time * 2.1) * 0.004,
      -1.14 + t * 0.04
    );
    bowRig.rotation.set(
      -normAimY * 0.24 + t * 0.03,
      -normAimX * 0.28 - 0.12,
      0.13 - t * 0.04
    );

    // Subtle limb flex scale during full draw
    bowModelSlot.scale.set(1, 1 - t * 0.04, 1 + t * 0.055);

    // Dynamic 3D bowstring pulling smoothly back to the nocked arrow!
    const pullZ = bowTipTopLocal.z + t * 0.22;
    const nockPt = new THREE.Vector3(-0.048, 0.015, pullZ);
    const flexedTop = new THREE.Vector3(bowTipTopLocal.x, bowTipTopLocal.y * (1 - t * 0.04), bowTipTopLocal.z * (1 + t * 0.055));
    const flexedBot = new THREE.Vector3(bowTipBotLocal.x, bowTipBotLocal.y * (1 - t * 0.04), bowTipBotLocal.z * (1 + t * 0.055));
    positionCylinderBetween(stringTopMesh, flexedTop, nockPt);
    positionCylinderBetween(stringBotMesh, flexedBot, nockPt);

    // Nocked arrow stays physically locked to the pulled bowstring!
    nockedArrowSlot.visible = state.phase !== 'flying';
    if (nockedArrowSlot.visible) {
      nockedArrowSlot.position.set(0, 0, t * 0.22);
    }
  }
}

// ==================== 2D OPTICAL SIGHT & BANNER HUD OVERLAY ====================
function renderHudOverlay() {
  hctx.clearRect(0, 0, W, H);

  // Olympic Optical Sight Crosshair + Full-Draw Sweet-Spot Arc
  if (state.phase === 'aim') {
    const sx = W * 0.5 + state.aimX + state.swayX;
    const sy = H * 0.48 + state.aimY + state.swayY;
    const t = state.drawTension;
    const inSweet = t >= 0.85 && state.fatigue < 0.45;
    const ringR = 26 - t * 6;

    hctx.save();
    hctx.translate(sx, sy);

    // Outer optical aperture ring
    hctx.strokeStyle = inSweet ? '#facc15' : state.fatigue > 0.45 ? '#f87171' : 'rgba(255, 255, 255, 0.88)';
    hctx.lineWidth = 2.4;
    hctx.beginPath();
    hctx.arc(0, 0, ringR, 0, Math.PI * 2);
    hctx.stroke();

    // Precision hairlines
    hctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    hctx.lineWidth = 1.4;
    hctx.beginPath();
    hctx.moveTo(-ringR - 7, 0); hctx.lineTo(-6, 0);
    hctx.moveTo(6, 0); hctx.lineTo(ringR + 7, 0);
    hctx.moveTo(0, -ringR - 7); hctx.lineTo(0, -6);
    hctx.moveTo(0, 6); hctx.lineTo(0, ringR + 7);
    hctx.stroke();

    // Draw tension circular gauge with golden sweet-spot arc (85%..100%)
    if (state.drawing) {
      hctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
      hctx.lineWidth = 5;
      hctx.beginPath();
      hctx.arc(0, 0, ringR + 9, -Math.PI / 2, Math.PI * 1.5);
      hctx.stroke();

      hctx.strokeStyle = 'rgba(250, 204, 21, 0.48)';
      hctx.lineWidth = 5;
      hctx.beginPath();
      hctx.arc(0, 0, ringR + 9, -Math.PI / 2 + Math.PI * 2 * 0.85, Math.PI * 1.5);
      hctx.stroke();

      hctx.strokeStyle = inSweet ? '#facc15' : state.fatigue > 0.45 ? '#ef4444' : '#a3e635';
      hctx.lineWidth = 5;
      hctx.beginPath();
      hctx.arc(0, 0, ringR + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t);
      hctx.stroke();
    }

    // Glowing fiber-optic center pin
    hctx.fillStyle = inSweet ? '#facc15' : '#ef4444';
    hctx.beginPath();
    hctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    hctx.fill();

    if (state.drawing) {
      hctx.font = '800 13px -apple-system, sans-serif';
      hctx.textAlign = 'center';
      hctx.strokeStyle = 'rgba(8, 16, 10, 0.85)';
      hctx.lineWidth = 4;
      const msg = state.fatigue > 0.45 ? '手臂酸痛！快放箭!' : inSweet ? '✨ 满弓甜蜜区 · 松开离弦!' : `拉弓蓄力 ${Math.round(t * 100)}%`;
      hctx.strokeText(msg, 0, ringR + 30);
      hctx.fillStyle = inSweet ? '#fef08a' : state.fatigue > 0.45 ? '#fca5a5' : '#ecfccb';
      hctx.fillText(msg, 0, ringR + 30);
    }
    hctx.restore();
  }

  // Round Intro Banner
  if (state.phase === 'roundTransition') {
    const rd = ROUNDS[state.roundIdx];
    hctx.save();
    hctx.translate(W * 0.5, H * 0.30);
    hctx.textAlign = 'center';
    hctx.font = '900 42px -apple-system, sans-serif';
    hctx.lineWidth = 7;
    hctx.strokeStyle = 'rgba(10, 20, 14, 0.88)';
    hctx.strokeText(rd.label, 0, 0);
    hctx.fillStyle = '#d9f99d';
    hctx.fillText(rd.label, 0, 0);

    hctx.font = '700 16px -apple-system, sans-serif';
    hctx.lineWidth = 4;
    const sub = rd.moveAmp3D > 0
      ? `注意风速 ${state.windSpeed.toFixed(1)} m/s 与横向移动标靶！`
      : `风速 ${state.windSpeed.toFixed(1)} m/s · 稳住准星冲击十环！`;
    hctx.strokeText(sub, 0, 42);
    hctx.fillStyle = '#fef08a';
    hctx.fillText(sub, 0, 42);
    hctx.restore();
  }

  // Cinematic Impact Score Banner during 3D close-up zoom!
  if (state.phase === 'impact' && state.lastImpact && state.impactZoom > 0.1) {
    const imp = state.lastImpact;
    hctx.save();
    hctx.globalAlpha = Math.min(1, state.impactZoom * 1.25);
    hctx.textAlign = 'center';
    hctx.font = '900 42px -apple-system, sans-serif';
    hctx.lineWidth = 7;
    hctx.strokeStyle = 'rgba(6, 14, 10, 0.9)';
    const label = imp.isX
      ? '🎯 10 环 · X 靶心！'
      : imp.pts > 0
        ? `🎯 命中 ${imp.pts} 环！`
        : '💨 脱靶 MISS!';
    const col = imp.isX ? '#fef08a' : imp.pts >= 9 ? '#a3e635' : imp.pts >= 5 ? '#38bdf8' : '#f87171';
    hctx.strokeText(label, W * 0.5, H * 0.80);
    hctx.fillStyle = col;
    hctx.fillText(label, W * 0.5, H * 0.80);
    hctx.restore();
  }
}

// ==================== MAIN LOOP ====================
syncRoundTargetGeometry();
renderLeaderboard();

let lastT = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = (now - lastT) / 1000;
  lastT = now;
  update(dt);
  renderer.render(scene, camera);
  renderHudOverlay();
}
requestAnimationFrame(loop);
