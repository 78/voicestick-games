// 3D 居合切水果 (Samurai Fruit Slash 3D PBR — 100% Open-Source 3D Models & Poly Haven PBR)
// Open-source 3D assets streamed over HTTPS CDNs:
// - Whole & Half 3D Fruits + Cannonball Bomb: pmndrs/market-assets Kenney CC0 glTF (decoded via local ../shared/draco/)
// - Katana Blade: Quaternius CC0 Katana.glb (Stage 1 instant) -> Poly Haven CC0 antique_katana_01 (Stage 2 upgrade)
// - Japanese Sunlit Dojo Scenery & Lighting: Poly Haven CC0 wooden_lounge_1k.hdr, wood_plank_wall, wood_floor_deck,
//   Lantern_01 + Quaternius CC0 Bamboo_1.glb

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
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
const PMNDRS_CDN = 'https://cdn.jsdelivr.net/gh/pmndrs/market-assets@main/files/models';

// ---------------------------------------------------------------------------
// Fruit definitions (mapped to real pmndrs Kenney CC0 whole & half 3D GLTFs)
// ---------------------------------------------------------------------------
const FRUIT_TYPES = [
  {
    id: 'watermelon',
    name: '西瓜',
    modelKey: 'watermelon',
    halfKey: null, // sliced dynamically via 3D clip planes + juicy seeded cross-section cap!
    radius: 46,
    worldSize: 1.55,
    points: 2,
    rind: '#15803d',
    innerRind: '#bbf7d0',
    flesh: '#f43f5e',
    juice: '#fb7185',
    seeds: '#1c1917',
    pulpType: 'watermelon',
  },
  {
    id: 'orange',
    name: '香橙',
    modelKey: 'orange',
    halfKey: null,
    radius: 36,
    worldSize: 1.18,
    points: 2,
    rind: '#f97316',
    innerRind: '#ffedd5',
    flesh: '#fb923c',
    juice: '#fdba74',
    seeds: '#fef3c7',
    pulpType: 'citrus',
  },
  {
    id: 'apple',
    name: '红富士苹果',
    modelKey: 'apple',
    halfKey: 'apple-half',
    radius: 35,
    worldSize: 1.15,
    points: 2,
    rind: '#dc2626',
    innerRind: '#fef9c3',
    flesh: '#fef3c7',
    juice: '#fda4af',
    seeds: '#451a03',
    pulpType: 'apple',
  },
  {
    id: 'lemon',
    name: '青柠',
    modelKey: 'lemon',
    halfKey: 'lemon-half',
    radius: 33,
    worldSize: 1.08,
    points: 2,
    rind: '#eab308',
    innerRind: '#fef9c3',
    flesh: '#fde047',
    juice: '#fef08a',
    seeds: '#fefce8',
    pulpType: 'citrus',
  },
  {
    id: 'pear',
    name: '香梨',
    modelKey: 'pear',
    halfKey: 'pear-half',
    radius: 36,
    worldSize: 1.18,
    points: 2,
    rind: '#84cc16',
    innerRind: '#ecfccb',
    flesh: '#fef9c3',
    juice: '#bef264',
    seeds: '#3f2e12',
    pulpType: 'apple',
  },
  {
    id: 'coconut',
    name: '椰子',
    modelKey: 'coconut',
    halfKey: 'coconut-half',
    radius: 39,
    worldSize: 1.25,
    points: 3,
    rind: '#78350f',
    innerRind: '#ffffff',
    flesh: '#f8fafc',
    juice: '#e2e8f0',
    seeds: '#451a03',
    pulpType: 'coconut',
  },
  {
    id: 'avocado',
    name: '牛油果',
    modelKey: 'avocado',
    halfKey: 'avocado-half',
    radius: 35,
    worldSize: 1.12,
    points: 3,
    rind: '#166534',
    innerRind: '#bef264',
    flesh: '#a3e635',
    juice: '#84cc16',
    seeds: '#78350f',
    pulpType: 'avocado',
  },
  {
    id: 'banana',
    name: '香蕉',
    modelKey: 'banana',
    halfKey: null,
    radius: 37,
    worldSize: 1.32,
    points: 2,
    rind: '#facc15',
    innerRind: '#fef9c3',
    flesh: '#fef08a',
    juice: '#fde047',
    seeds: '#a16207',
    pulpType: 'banana',
  },
  {
    id: 'strawberry',
    name: '草莓',
    modelKey: 'strawberry',
    halfKey: null,
    radius: 33,
    worldSize: 1.08,
    points: 3,
    rind: '#e11d48',
    innerRind: '#ffe4e6',
    flesh: '#fb7185',
    juice: '#f43f5e',
    seeds: '#fde047',
    pulpType: 'strawberry',
  },
];

const GOLDEN_PINEAPPLE = {
  id: 'golden',
  name: '黄金菠萝',
  modelKey: 'pineapple',
  halfKey: null,
  radius: 44,
  worldSize: 1.52,
  points: 10,
  rind: '#f59e0b',
  innerRind: '#fef9c3',
  flesh: '#fcd34d',
  juice: '#fde047',
  seeds: '#b45309',
  pulpType: 'pineapple',
  golden: true,
};

const STORAGE_PREFIX = 'vs_fruit_slash_best_';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function distPointToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// ---------------------------------------------------------------------------
// DOM References
// ---------------------------------------------------------------------------
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('fruit-loading');

const hudLeft = document.getElementById('hud-left');
const hudRight = document.getElementById('hud-right');
const hudIaido = document.getElementById('hud-iaido');
const hudScore = document.getElementById('hud-score');
const hudBest = document.getElementById('hud-best');
const hudMaxCombo = document.getElementById('hud-max-combo');
const hudModeLabel = document.getElementById('hud-mode-label');
const hudTimer = document.getElementById('hud-timer');
const btnEndZen = document.getElementById('btn-end-zen');
const iaidoFill = document.getElementById('iaido-fill');
const iaidoStatus = document.getElementById('iaido-status');

const overlayStart = document.getElementById('overlay-start');
const overlayEnd = document.getElementById('overlay-end');
const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const endRank = document.getElementById('end-rank');
const endTitle = document.getElementById('end-title');
const endScore = document.getElementById('end-score');
const endSliced = document.getElementById('end-sliced');
const endCombo = document.getElementById('end-combo');
const endIaido = document.getElementById('end-iaido');
const endRecord = document.getElementById('end-record');

let W = window.innerWidth;
let H = window.innerHeight;
let DPR = Math.min(window.devicePixelRatio || 1, 2);

// ---------------------------------------------------------------------------
// THREE.JS 0.187.0 Photorealistic Sunlit Japanese Dojo Scene
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(DPR);
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x281812);
scene.fog = new THREE.FogExp2(0x2d1b14, 0.022);

const CAM_Y = 2.1;
const CAM_Z = 12.2;
const camera = new THREE.PerspectiveCamera(44, W / H, 0.15, 120);
camera.position.set(0, CAM_Y, CAM_Z);
camera.lookAt(0, CAM_Y, 0);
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

// Warm Sunlit Japanese Dojo Lighting
const hemiLight = new THREE.HemisphereLight(0xfff1d6, 0x3b2217, 0.92);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffe7c2, 2.65);
sunLight.position.set(7.5, 11.5, 13.5);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 36;
sunLight.shadow.camera.left = -10;
sunLight.shadow.camera.right = 10;
sunLight.shadow.camera.top = 9;
sunLight.shadow.camera.bottom = -6;
sunLight.shadow.bias = -0.0008;
scene.add(sunLight);

const rimLight = new THREE.DirectionalLight(0xffb4a2, 0.9);
rimLight.position.set(-9, 5, -3);
scene.add(rimLight);

const lanternLightL = new THREE.PointLight(0xffaa55, 4.5, 14, 1.5);
lanternLightL.position.set(-5.8, 4.3, -2.5);
scene.add(lanternLightL);

const lanternLightR = new THREE.PointLight(0xffaa55, 4.5, 14, 1.5);
lanternLightR.position.set(5.8, 4.3, -2.5);
scene.add(lanternLightR);

const iaidoGlowLight = new THREE.PointLight(0xf43f5e, 0, 18, 1.4);
iaidoGlowLight.position.set(0, 2.2, 4.0);
scene.add(iaidoGlowLight);

// Exact Screen <-> World Plane Projection at z = planeZ
function getPlaneBoundsAtZ(z = 0) {
  const dist = CAM_Z - z;
  const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * dist;
  const halfW = halfH * camera.aspect;
  return { halfW, halfH };
}

function screenToWorld(sx, sy, z = 0) {
  const { halfW, halfH } = getPlaneBoundsAtZ(z);
  const nx = (sx / Math.max(1, W)) * 2 - 1;
  const ny = 1 - (sy / Math.max(1, H)) * 2;
  return new THREE.Vector3(nx * halfW, CAM_Y + ny * halfH, z);
}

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

// ---------------------------------------------------------------------------
// Dojo Architecture (Sunlit Wood Plank Wall, Hinoki Floor, Shoji Windows)
// ---------------------------------------------------------------------------
const dojoGroup = new THREE.Group();
scene.add(dojoGroup);

// Procedural warm wood fallback texture so frame 1 looks rich before Poly Haven PBR streams in
function makeFallbackWoodTex(baseHex, grainHex, plankCount = 10) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = baseHex;
  g.fillRect(0, 0, 512, 512);
  const ph = 512 / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const shade = (i % 3 - 1) * 10;
    g.fillStyle = `rgba(${130 + shade}, ${82 + shade}, ${50 + shade}, 0.28)`;
    g.fillRect(0, i * ph, 512, ph - 2);
    g.fillStyle = 'rgba(20, 10, 5, 0.55)';
    g.fillRect(0, (i + 1) * ph - 2, 512, 2);
    g.strokeStyle = grainHex;
    g.globalAlpha = 0.22;
    for (let k = 0; k < 14; k++) {
      const y = i * ph + Math.random() * ph;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(170, y + (Math.random() - 0.5) * 6, 340, y + (Math.random() - 0.5) * 6, 512, y);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const wallMat = new THREE.MeshStandardMaterial({
  color: 0xd4a982,
  map: makeFallbackWoodTex('#6d4429', '#3a2011', 12),
  roughness: 0.78,
  metalness: 0.04,
});
const floorMat = new THREE.MeshStandardMaterial({
  color: 0x9c724d,
  map: makeFallbackWoodTex('#4b2e1b', '#261409', 16),
  roughness: 0.48,
  metalness: 0.08,
});
const darkBeamMat = new THREE.MeshStandardMaterial({
  color: 0x2c1910,
  roughness: 0.62,
  metalness: 0.08,
});

// Back wooden dojo wall
const backWall = new THREE.Mesh(new THREE.PlaneGeometry(34, 18), wallMat);
backWall.position.set(0, 2.5, -5.6);
backWall.receiveShadow = true;
dojoGroup.add(backWall);

// Dojo wooden floor deck
const dojoFloor = new THREE.Mesh(new THREE.PlaneGeometry(34, 24), floorMat);
dojoFloor.rotation.x = -Math.PI / 2;
dojoFloor.position.set(0, -3.4, 2.5);
dojoFloor.receiveShadow = true;
dojoGroup.add(dojoFloor);

// Traditional dark hinoki timber beams & vertical pillars
for (const px of [-7.4, -3.7, 3.7, 7.4]) {
  const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 14, 0.48), darkBeamMat);
  pillar.position.set(px, 2.5, -5.32);
  pillar.receiveShadow = true;
  dojoGroup.add(pillar);
}
const topBeam = new THREE.Mesh(new THREE.BoxGeometry(26, 0.56, 0.72), darkBeamMat);
topBeam.position.set(0, 6.2, -5.2);
dojoGroup.add(topBeam);

const midBeam = new THREE.Mesh(new THREE.BoxGeometry(26, 0.34, 0.56), darkBeamMat);
midBeam.position.set(0, -2.55, -5.22);
dojoGroup.add(midBeam);

// Warm sunlit shoji sliding screens framing the dojo edges
function makeShojiTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#fff7e0');
  grad.addColorStop(0.55, '#fde2b2');
  grad.addColorStop(1, '#f5ba7a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 512);
  g.fillStyle = '#3c2112';
  for (let x = 0; x <= 256; x += 64) g.fillRect(x - 3, 0, 6, 512);
  for (let y = 0; y <= 512; y += 64) g.fillRect(0, y - 3, 256, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const shojiMat = new THREE.MeshStandardMaterial({
  map: makeShojiTex(),
  emissive: 0xffc882,
  emissiveIntensity: 0.45,
  roughness: 0.85,
});
for (const sx of [-9.4, 9.4]) {
  const shoji = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 8.8), shojiMat);
  shoji.position.set(sx, 2.1, -4.4);
  shoji.rotation.y = sx < 0 ? 0.36 : -0.36;
  dojoGroup.add(shoji);
}

// Subtle floating calligraphy crest plaque on upper wall
function makeDojoPlaqueTex() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const g = c.getContext('2d');
  g.fillStyle = '#1b100b';
  g.fillRect(0, 0, 512, 192);
  g.strokeStyle = '#d9a441';
  g.lineWidth = 10;
  g.strokeRect(10, 10, 492, 172);
  g.fillStyle = '#f8e6c1';
  g.font = '900 84px "Songti SC", "Hiragino Mincho ProN", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('居 合 道 場', 256, 102);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const plaque = new THREE.Mesh(
  new THREE.BoxGeometry(3.5, 1.3, 0.14),
  new THREE.MeshStandardMaterial({ map: makeDojoPlaqueTex(), roughness: 0.45, metalness: 0.15 })
);
plaque.position.set(0, 5.25, -5.42);
dojoGroup.add(plaque);

const sceneryPropsGroup = new THREE.Group();
scene.add(sceneryPropsGroup);

// 3D Floating Sakura Petals
const petalGeo = new THREE.PlaneGeometry(0.14, 0.085);
const petalMat = new THREE.MeshStandardMaterial({
  color: 0xffb7c5,
  emissive: 0xfb7185,
  emissiveIntensity: 0.18,
  roughness: 0.6,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.85,
});
const petals3D = [];
for (let i = 0; i < 36; i++) {
  const m = new THREE.Mesh(petalGeo, petalMat);
  m.position.set((Math.random() - 0.5) * 18, -2 + Math.random() * 10, -4.5 + Math.random() * 8.5);
  m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
  scene.add(m);
  petals3D.push({
    mesh: m,
    vx: -0.6 - Math.random() * 0.9,
    vy: -0.55 - Math.random() * 0.7,
    vz: (Math.random() - 0.5) * 0.25,
    rx: (Math.random() - 0.5) * 2.5,
    ry: (Math.random() - 0.5) * 2.5,
  });
}

// ---------------------------------------------------------------------------
// 3D Model Bank & Open-Source Asset Normalization
// ---------------------------------------------------------------------------
const modelBank = {};
const bambooInstances = [];
const lanternInstances = [];

function fitModel(srcScene, targetSize, { groundBottom = false, rotY = 0, castShadow = true } = {}) {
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

// Procedural juicy fruit cross-section textures for clipped half-fruits
const pulpTexCache = {};
function getPulpCapTexture(def) {
  if (pulpTexCache[def.id]) return pulpTexCache[def.id];
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  const cx = 128;
  const cy = 128;

  g.fillStyle = def.rind;
  g.beginPath();
  g.arc(cx, cy, 124, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = def.innerRind;
  g.beginPath();
  g.arc(cx, cy, 112, 0, Math.PI * 2);
  g.fill();

  const rad = g.createRadialGradient(cx, cy, 8, cx, cy, 104);
  rad.addColorStop(0, def.innerRind);
  rad.addColorStop(0.22, def.flesh);
  rad.addColorStop(1, def.flesh);
  g.fillStyle = rad;
  g.beginPath();
  g.arc(cx, cy, 102, 0, Math.PI * 2);
  g.fill();

  if (def.pulpType === 'citrus') {
    g.strokeStyle = def.innerRind;
    g.lineWidth = 6;
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI * 2) / 10;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a) * 102, cy + Math.sin(a) * 102);
      g.stroke();
    }
    g.fillStyle = def.innerRind;
    g.beginPath();
    g.arc(cx, cy, 18, 0, Math.PI * 2);
    g.fill();
  } else if (def.pulpType === 'watermelon') {
    g.fillStyle = def.seeds;
    for (let i = 0; i < 14; i++) {
      const a = (i * Math.PI * 2) / 14;
      const dist = i % 2 === 0 ? 64 : 42;
      g.save();
      g.translate(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist);
      g.rotate(a);
      g.beginPath();
      g.ellipse(0, 0, 9, 4.5, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  } else if (def.pulpType === 'pineapple') {
    g.fillStyle = '#fde047';
    g.beginPath();
    g.arc(cx, cy, 34, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 4;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * 34, cy + Math.sin(a) * 34);
      g.lineTo(cx + Math.cos(a) * 98, cy + Math.sin(a) * 98);
      g.stroke();
    }
  } else if (def.pulpType === 'strawberry') {
    g.fillStyle = '#fff1f2';
    g.beginPath();
    g.arc(cx, cy, 38, 0, Math.PI * 2);
    g.fill();
  }

  // Glossy wet sheen
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.beginPath();
  g.ellipse(cx - 32, cy - 36, 40, 20, -0.5, 0, Math.PI * 2);
  g.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  pulpTexCache[def.id] = tex;
  return tex;
}

// Juice splatter decal texture for dojo wall
function makeSplatTexture(hexColor) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = hexColor;
  g.beginPath();
  g.arc(128, 128, 52, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + Math.random() * 0.35;
    const d = 42 + Math.random() * 62;
    const r = 8 + Math.random() * 19;
    g.beginPath();
    g.ellipse(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, r * 1.4, r * 0.72, a, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const splatTexCache = {};
function getSplatTex(color) {
  if (!splatTexCache[color]) splatTexCache[color] = makeSplatTexture(color);
  return splatTexCache[color];
}

// ---------------------------------------------------------------------------
// 3D Katana Rig & 3D Glowing Slash Ribbon
// ---------------------------------------------------------------------------
const katanaPivot = new THREE.Group();
katanaPivot.position.set(1.85, -1.65, 6.4);
scene.add(katanaPivot);

const katanaModelSlot = new THREE.Group();
katanaPivot.add(katanaModelSlot);
let katanaAttachedKind = null;

function mountKatanaModel(src, kind) {
  while (katanaModelSlot.children.length > 0) katanaModelSlot.remove(katanaModelSlot.children[0]);
  const inner = src.clone(true);
  inner.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner);
  const size = new THREE.Vector3();
  box.getSize(size);

  // Align the blade's longest axis along +Y so our pivot tilts cleanly with wrist/slash angle!
  if (size.x >= size.y && size.x >= size.z) {
    inner.rotation.z = Math.PI / 2;
  } else if (size.z >= size.x && size.z >= size.y) {
    inner.rotation.x = -Math.PI / 2;
  }
  inner.updateMatrixWorld(true);

  const box2 = new THREE.Box3().setFromObject(inner);
  const size2 = new THREE.Vector3();
  box2.getSize(size2);
  const targetLen = 3.25;
  const sc = targetLen / (size2.y || 1);
  inner.scale.multiplyScalar(sc);
  inner.updateMatrixWorld(true);

  const box3 = new THREE.Box3().setFromObject(inner);
  const c3 = new THREE.Vector3();
  box3.getCenter(c3);
  // Put hilt near origin so katana swings from the wrist & blade rises visibly into frame!
  inner.position.set(-c3.x, -box3.min.y - 0.25, -c3.z);

  inner.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      if (o.material) {
        o.material = o.material.clone();
        if (kind === 'quat') {
          o.material.metalness = Math.max(o.material.metalness ?? 0.5, 0.82);
          o.material.roughness = Math.min(o.material.roughness ?? 0.4, 0.2);
        }
      }
    }
  });
  katanaModelSlot.add(inner);
  katanaAttachedKind = kind;
}

// 3D Glowing Crescent Katana Slash Ribbon (tapers cleanly to razor tips at both ends!)
const ribbons3D = [];
function spawn3DSlashRibbon(x1, y1, x2, y2, crimson = false, width = 0.24, life = 0.30) {
  const pStart = screenToWorld(x1, y1, 1.45);
  const pEnd = screenToWorld(x2, y2, 1.45);
  const segs = 22;
  const dir = new THREE.Vector3().subVectors(pEnd, pStart);
  dir.normalize();
  const perp = new THREE.Vector3(-dir.y, dir.x, 0);

  const buildArcGeo = (scaleW) => {
    const positions = new Float32Array((segs + 1) * 2 * 3);
    const uvs = new Float32Array((segs + 1) * 2 * 2);
    const indices = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const sinT = Math.sin(t * Math.PI);
      const arcLift = sinT * (crimson ? 0.62 : 0.34);
      const taper = Math.pow(sinT, 1.75);
      const halfW = width * scaleW * taper;
      const center = new THREE.Vector3()
        .lerpVectors(pStart, pEnd, t)
        .addScaledVector(perp, arcLift);

      const a = center.clone().addScaledVector(perp, halfW);
      const b = center.clone().addScaledVector(perp, -halfW);
      positions[i * 6] = a.x;
      positions[i * 6 + 1] = a.y;
      positions[i * 6 + 2] = a.z;
      positions[i * 6 + 3] = b.x;
      positions[i * 6 + 4] = b.y;
      positions[i * 6 + 5] = b.z;

      uvs[i * 4] = t;
      uvs[i * 4 + 1] = 0;
      uvs[i * 4 + 2] = t;
      uvs[i * 4 + 3] = 1;

      if (i < segs) {
        const k = i * 2;
        indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  };

  const geo = buildArcGeo(1.0);
  const coreGeo = buildArcGeo(0.32);

  const mat = new THREE.MeshBasicMaterial({
    color: crimson ? 0xff3b6b : 0x38bdf8,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);

  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.position.z = 0.02;
  scene.add(coreMesh);

  ribbons3D.push({ mesh, coreMesh, geo, coreGeo, mat, coreMat, life, maxLife: life });
}

// ---------------------------------------------------------------------------
// 3D Fruit / Bomb / Split-Half / Droplet Builders
// ---------------------------------------------------------------------------
const dropletGeo = new THREE.SphereGeometry(0.085, 8, 8);
const capDiscGeo = new THREE.CircleGeometry(0.46, 20);
const entityGroup = new THREE.Group();
scene.add(entityGroup);

function create3DFruitMesh(f) {
  const root = new THREE.Group();
  if (f.isBomb) {
    const src = modelBank['cannon-ball'];
    if (src) {
      const ball = fitModel(src, 1.24, { groundBottom: false, castShadow: true });
      ball.traverse((o) => {
        if (o.isMesh && o.material) {
          o.material = o.material.clone();
          o.material.metalness = 0.78;
          o.material.roughness = 0.34;
        }
      });
      root.add(ball);
    } else {
      const fallback = new THREE.Mesh(
        new THREE.SphereGeometry(0.58, 20, 20),
        new THREE.MeshStandardMaterial({ color: 0x1e1e24, metalness: 0.8, roughness: 0.35 })
      );
      fallback.castShadow = true;
      root.add(fallback);
    }
    // Burning 3D fuse cord + glowing spark ember
    const fuseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.52, 0),
      new THREE.Vector3(0.18, 0.78, 0.05),
      new THREE.Vector3(0.42, 0.84, -0.05),
    ]);
    const fuseMesh = new THREE.Mesh(
      new THREE.TubeGeometry(fuseCurve, 10, 0.045, 6, false),
      new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.9 })
    );
    root.add(fuseMesh);

    const sparkMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14, 0),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    sparkMesh.position.set(0.42, 0.84, -0.05);
    sparkMesh.name = 'bomb-spark';
    root.add(sparkMesh);

    const dangerHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.78, 28),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending })
    );
    dangerHalo.name = 'bomb-halo';
    root.add(dangerHalo);

    const bombLight = new THREE.PointLight(0xf97316, 2.2, 4.5);
    bombLight.position.set(0.42, 0.86, 0.1);
    root.add(bombLight);
  } else {
    const src = modelBank[f.def.modelKey];
    if (src) {
      const m = fitModel(src, f.def.worldSize, { groundBottom: false, castShadow: true });
      if (f.def.golden) {
        m.traverse((o) => {
          if (o.isMesh && o.material) {
            o.material = o.material.clone();
            o.material.emissive = new THREE.Color(0xf59e0b);
            o.material.emissiveIntensity = 0.35;
            o.material.metalness = 0.38;
            o.material.roughness = 0.22;
          }
        });
        const goldAura = new THREE.PointLight(0xfde047, 3.0, 5.5);
        root.add(goldAura);
      }
      root.add(m);
    } else {
      const fallback = new THREE.Mesh(
        new THREE.SphereGeometry(f.def.worldSize * 0.48, 20, 20),
        new THREE.MeshStandardMaterial({ color: f.def.rind, roughness: 0.35, metalness: 0.08 })
      );
      fallback.castShadow = true;
      root.add(fallback);
    }
  }
  entityGroup.add(root);
  return root;
}

function create3DSplitHalf(f, side, cutAngle) {
  const root = new THREE.Group();
  const def = f.def;
  const halfSrc = def.halfKey ? modelBank[def.halfKey] : null;
  let clipPlane = null;
  let localNormal = null;
  const clonedMats = [];

  if (halfSrc) {
    // Genuine Kenney CC0 3D half-fruit model!
    const halfModel = fitModel(halfSrc, def.worldSize * 0.92, { groundBottom: false, castShadow: true });
    // Orient two halves back-to-back along cutAngle
    halfModel.rotation.z = cutAngle + (side > 0 ? 0 : Math.PI);
    halfModel.rotation.x = side > 0 ? 0.35 : -0.35;
    root.add(halfModel);
  } else if (modelBank[def.modelKey]) {
    // Dynamically bisected real 3D fruit using world-synced clipping plane + juicy cross-section cap!
    clipPlane = new THREE.Plane(new THREE.Vector3(0, side, 0), 0);
    localNormal = new THREE.Vector3(0, side, 0);
    const slicedModel = fitModel(modelBank[def.modelKey], def.worldSize, { groundBottom: false, castShadow: true });
    slicedModel.traverse((o) => {
      if (o.isMesh && o.material) {
        const m = o.material.clone();
        m.clippingPlanes = [clipPlane];
        m.clipShadows = true;
        m.side = THREE.DoubleSide;
        if (def.golden) {
          m.emissive = new THREE.Color(0xf59e0b);
          m.emissiveIntensity = 0.35;
        }
        o.material = m;
        clonedMats.push(m);
      }
    });
    root.add(slicedModel);

    // Juicy painted pulp cut-face disc right on the bisecting plane
    const capMat = new THREE.MeshStandardMaterial({
      map: getPulpCapTexture(def),
      roughness: 0.25,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    clonedMats.push(capMat);
    const cap = new THREE.Mesh(capDiscGeo, capMat);
    cap.scale.setScalar(def.worldSize * 0.82);
    cap.rotation.x = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    root.add(cap);
  } else {
    const hemi = new THREE.Mesh(
      new THREE.SphereGeometry(def.worldSize * 0.45, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
      new THREE.MeshStandardMaterial({ color: def.rind, roughness: 0.35, side: THREE.DoubleSide })
    );
    if (side < 0) hemi.rotation.x = Math.PI;
    root.add(hemi);
  }

  entityGroup.add(root);
  return { root, clipPlane, localNormal, clonedMats };
}

function disposeObject3D(obj) {
  if (!obj) return;
  entityGroup.remove(obj);
  scene.remove(obj);
}

// ---------------------------------------------------------------------------
// Staged Open-Source 3D Asset Loader (Throttled to prevent jsDelivr 403 bursts!)
// ---------------------------------------------------------------------------
function populateDojoScenery() {
  while (sceneryPropsGroup.children.length > 0) sceneryPropsGroup.remove(sceneryPropsGroup.children[0]);
  bambooInstances.length = 0;
  lanternInstances.length = 0;

  // Poly Haven CC0 Lantern_01 hanging visibly inside upper dojo corners
  if (modelBank.lantern) {
    for (const side of [-1, 1]) {
      const lanWrap = new THREE.Group();
      const lantern = fitModel(modelBank.lantern, 1.38, { groundBottom: false, castShadow: false });
      lantern.traverse((o) => {
        if (o.isMesh && o.material) {
          o.material = o.material.clone();
          if (/glass|shade|paper|glow/i.test(o.name) || o.material.transparent) {
            o.material.emissive = new THREE.Color(0xffb454);
            o.material.emissiveIntensity = 1.4;
          }
        }
      });
      // Warm glowing candle core inside lantern
      const flame = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffd27d })
      );
      flame.position.y = -0.08;
      lanWrap.add(lantern, flame);
      lanWrap.position.set(side * 4.55, 3.65, -3.55);
      sceneryPropsGroup.add(lanWrap);
      lanternInstances.push({ obj: lanWrap, phase: side > 0 ? 0 : 1.7 });
    }
  }

  // Quaternius CC0 Bamboo_1.glb framing left & right shoji windows cleanly
  if (modelBank.bamboo) {
    const spots = [
      { x: -6.9, z: -4.2, h: 7.8, rot: 0.4 },
      { x: -7.9, z: -3.5, h: 6.9, rot: 1.9 },
      { x:  6.9, z: -4.2, h: 7.8, rot: 2.3 },
      { x:  7.9, z: -3.5, h: 6.9, rot: 0.9 },
    ];
    for (const sp of spots) {
      const b = fitModel(modelBank.bamboo, sp.h, { groundBottom: true, rotY: sp.rot, castShadow: false });
      b.position.set(sp.x, -3.4, sp.z);
      sceneryPropsGroup.add(b);
      bambooInstances.push({ obj: b, phase: sp.x });
    }
  }
}

let stage1Ready = false;
async function loadOpenSourceAssets() {
  const loadGltf = async (url, retries = 1) => {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const g = await gltfLoader.loadAsync(url);
        return g.scene;
      } catch (e) {
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 320 * (attempt + 1)));
          continue;
        }
        console.warn('3D load warn:', url, e);
        return null;
      }
    }
    return null;
  };
  const loadTex = (url, repX, repY, srgb) =>
    texLoader.loadAsync(url).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repX, repY);
      t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }).catch(() => null);

  // Helper: load list with gentle max concurrency = 4 to prevent CDN 403 rate limiting!
  async function loadPool(items, concurrency, fn) {
    let idx = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (idx < items.length) {
        const cur = items[idx++];
        await fn(cur);
      }
    });
    await Promise.all(workers);
  }

  // Kick off Poly Haven HDRI immediately in background (never blocks loading pill!)
  new HDRLoader()
    .setCrossOrigin('anonymous')
    .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/wooden_lounge_1k.hdr`)
    .then((hdrTex) => {
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = pmrem.fromEquirectangular(hdrTex).texture;
      scene.environmentIntensity = 1.05;
    })
    .catch(() => {});

  // Stage 1: Core Hero Katana + Whole/Half Fruits + Cannonball Bomb (concurrency 4 -> 0 HTTP 403!)
  const fruitModelKeys = [
    'watermelon', 'pineapple', 'apple', 'apple-half', 'orange',
    'lemon', 'lemon-half', 'pear', 'pear-half', 'coconut', 'coconut-half',
    'avocado', 'avocado-half', 'banana', 'strawberry', 'cannon-ball',
  ];

  const katanaPromise = loadGltf(`${QUAT_CDN}/single_knight_pack/Katana.glb`).then((s) => {
    if (s) {
      modelBank.katanaQuat = s;
      if (!katanaAttachedKind) mountKatanaModel(s, 'quat');
    }
  });

  await Promise.all([
    katanaPromise,
    loadPool(fruitModelKeys, 4, async (key) => {
      const s = await loadGltf(`${PMNDRS_CDN}/${key}/model.gltf`, 1);
      if (s) modelBank[key] = s;
    }),
  ]);

  stage1Ready = true;
  if (loadingPill) loadingPill.hidden = true;
  spawnMenuShowcase();

  // Stage 2: Photorealistic Poly Haven Antique Katana, Lanterns, Bamboo & Wood PBR Textures
  Promise.all([
    loadGltf(`${PH_CDN}/Models/gltf/1k/antique_katana_01/antique_katana_01_1k.gltf`, 0).then((s) => {
      if (s) {
        modelBank.katanaPH = s;
        mountKatanaModel(s, 'ph');
      }
    }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/Lantern_01/Lantern_01_1k.gltf`, 0).then((s) => {
      if (s) {
        modelBank.lantern = s;
        populateDojoScenery();
      }
    }),
    loadGltf(`${QUAT_CDN}/crops_pack/Bamboo_1.glb`, 0).then((s) => {
      if (s) {
        modelBank.bamboo = s;
        populateDojoScenery();
      }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_plank_wall/wood_plank_wall_diff_1k.jpg`, 4, 2, true).then((t) => {
      if (t) { wallMat.map = t; wallMat.color.setHex(0xebd4be); wallMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_plank_wall/wood_plank_wall_nor_gl_1k.jpg`, 4, 2, false).then((t) => {
      if (t) { wallMat.normalMap = t; wallMat.normalScale = new THREE.Vector2(0.85, 0.85); wallMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_floor_deck/wood_floor_deck_diff_1k.jpg`, 5, 4, true).then((t) => {
      if (t) { floorMat.map = t; floorMat.color.setHex(0xdcbba0); floorMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_floor_deck/wood_floor_deck_nor_gl_1k.jpg`, 5, 4, false).then((t) => {
      if (t) { floorMat.normalMap = t; floorMat.needsUpdate = true; }
    }),
  ]);
}

// Ambient floating fruit showcase while on the start menu
const showcaseGroup = new THREE.Group();
scene.add(showcaseGroup);
function spawnMenuShowcase() {
  while (showcaseGroup.children.length > 0) showcaseGroup.remove(showcaseGroup.children[0]);
  if (state.phase !== 'menu') return;
  const picks = ['watermelon', 'pineapple', 'apple', 'orange', 'lemon', 'strawberry'];
  picks.forEach((key, idx) => {
    const src = modelBank[key];
    if (!src) return;
    const m = fitModel(src, 1.35, { groundBottom: false, castShadow: true });
    const side = idx % 2 === 0 ? -1 : 1;
    const row = Math.floor(idx / 2);
    m.position.set(side * (4.3 + row * 0.9), 0.3 + row * 1.85, -1.2 + (idx % 3) * 0.5);
    m.userData = { baseY: m.position.y, phase: idx * 1.15 };
    showcaseGroup.add(m);
  });
}

// ---------------------------------------------------------------------------
// Game State (100% preserved rules, physics & StickS3 telemetry!)
// ---------------------------------------------------------------------------
const state = {
  phase: 'menu', // 'menu' | 'playing' | 'ended'
  mode: 'arcade', // 'arcade' | 'zen'
  score: 0,
  best: 0,
  slicedCount: 0,
  maxCombo: 0,
  iaidoUses: 0,
  timeLeft: 60,
  elapsed: 0,
  spawnTimer: 0.35,

  fruits: [],
  halves: [],
  particles3D: [],
  stains3D: [],
  slashes: [],
  popups: [],
  shockwaves: [],

  comboCount: 0,
  comboTimer: 0,
  comboX: 0,
  comboY: 0,

  iaidoEnergy: 55,
  iaidoCharging: false,
  iaidoHoldTime: 0,
  iaidoFlash: 0,
  hitStop: 0,
  shake: 0,
  bombFlash: 0,

  pointerDown: false,
  pointerX: W * 0.5,
  pointerY: H * 0.5,
  trail: [],
  imuActive: false,
  imuCursorX: W * 0.5,
  imuCursorY: H * 0.5,
  imuAngle: -Math.PI / 4,

  imuSlashCooldown: 0,
  imuPeakMag: 0,
  imuPeakGyro: [0, 0, 0],
  imuPeakTimer: 0,
  primaryHeld: false,
  spaceHeld: false,

  keysDown: new Set(),
  keySlashCooldown: 0,

  // 3D Katana swing animation
  katanaSwingTimer: 0,
  katanaSwingAngle: -0.5,
  katanaTargetPos: new THREE.Vector3(2.8, 0.3, 4.6),
};

function getBestScore(mode) {
  try {
    return Number(localStorage.getItem(STORAGE_PREFIX + mode) || 0) || 0;
  } catch {
    return 0;
  }
}

function saveBestScore(mode, val) {
  try {
    localStorage.setItem(STORAGE_PREFIX + mode, String(val));
  } catch {}
}

// ---------------------------------------------------------------------------
// VoiceStick GameShell Integration (EXACT StickS3 physics preserved!)
// ---------------------------------------------------------------------------
const shell = new VoiceStickGameShell({
  title: '居合切水果 3D',
  subtitle: 'SAMURAI FRUIT SLASH 3D PBR',
  roles: ['racket'],
  accent: '#fb7185',
  controlsHint: 'StickS3 高速挥砍切果 · 按住语音键居合蓄力 | 鼠标划切 · WASD/方向键 8向斩 · Space 居合',
  onSample: (_sample, _role, tracker) => {
    if (shell.calibOpen) return;
    state.imuActive = true;
    const targetX = clamp(W * (0.5 + tracker.roll * 0.68 - tracker.yaw * 0.24), 50, W - 50);
    const targetY = clamp(H * (0.52 + tracker.pitch * 0.56), 80, H - 80);
    state.imuCursorX += (targetX - state.imuCursorX) * 0.34;
    state.imuCursorY += (targetY - state.imuCursorY) * 0.34;
    state.imuAngle = Math.atan2(tracker.pitch, tracker.roll || 0.001);

    if (state.phase !== 'playing') return;

    const now = performance.now();
    const gMag = tracker.gyroMag;
    if (gMag > 225 && now > state.imuSlashCooldown) {
      if (gMag > state.imuPeakMag) {
        state.imuPeakMag = gMag;
        state.imuPeakGyro = [...tracker.gyro];
      }
      if (state.imuPeakTimer === 0) {
        state.imuPeakTimer = now + 32;
      }
    }

    if (state.imuPeakTimer > 0 && (now >= state.imuPeakTimer || gMag < state.imuPeakMag * 0.72)) {
      const [gx, gy, gz] = state.imuPeakGyro;
      const vx = -gy - gz * 0.45;
      const vy = -gx;
      const angle = Math.atan2(vy, vx);
      const power = clamp((state.imuPeakMag - 190) / 420, 0.42, 1.35);
      state.imuPeakTimer = 0;
      state.imuPeakMag = 0;
      state.imuSlashCooldown = now + 125;

      if (state.iaidoCharging && state.iaidoHoldTime > 0.08) {
        releaseIaidoSlash(angle);
      } else {
        triggerDirectionalKatanaSlash(angle, power, state.imuCursorX, state.imuCursorY);
      }
    }
  },
  onButton: ({ button, action }) => {
    if (button === 'primary') {
      if (action === 'down') {
        state.primaryHeld = true;
        if (state.phase === 'menu' || state.phase === 'ended') {
          startGame();
        } else {
          beginIaidoCharge();
        }
      } else if (action === 'up') {
        state.primaryHeld = false;
        if (state.phase === 'playing' && state.iaidoCharging) {
          releaseIaidoSlash(state.imuAngle);
        }
      }
    } else if (button === 'secondary' && action === 'down') {
      if (state.phase === 'menu') {
        setMode(state.mode === 'arcade' ? 'zen' : 'arcade');
      } else if (state.phase === 'playing' && state.mode === 'zen') {
        endGame('禅意修行完毕');
      }
    }
  },
  onRecenter: () => {
    state.imuCursorX = W * 0.5;
    state.imuCursorY = H * 0.54;
  },
});

// ---------------------------------------------------------------------------
// Mode Selection & UI Wiring
// ---------------------------------------------------------------------------
function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll('#mode-selector .vs-chip, #end-mode-selector .vs-chip').forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.mode === mode);
  });
}

document.querySelectorAll('#mode-selector .vs-chip, #end-mode-selector .vs-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    shell.sfx.tone({ freq: 560, duration: 0.06, gain: 0.1 });
    setMode(chip.dataset.mode);
  });
});

btnStart.addEventListener('click', () => startGame());
btnReplay.addEventListener('click', () => startGame());
btnEndZen.addEventListener('click', () => {
  if (state.phase === 'playing') endGame('禅意修行完毕');
});

function clearAllEntities3D() {
  for (const f of state.fruits) disposeObject3D(f.mesh);
  for (const h of state.halves) {
    disposeObject3D(h.mesh);
    if (h.clonedMats) h.clonedMats.forEach((m) => m.dispose());
  }
  for (const p of state.particles3D) {
    scene.remove(p.mesh);
    p.mat.dispose();
  }
  for (const st of state.stains3D) {
    scene.remove(st.mesh);
    st.mat.dispose();
  }
  for (const rb of ribbons3D) {
    scene.remove(rb.mesh);
    scene.remove(rb.coreMesh);
    rb.geo.dispose();
    rb.mat.dispose();
    rb.coreMat.dispose();
  }
  ribbons3D.length = 0;
  state.fruits = [];
  state.halves = [];
  state.particles3D = [];
  state.stains3D = [];
  state.slashes = [];
  state.popups = [];
  state.shockwaves = [];
  state.trail = [];
}

function startGame() {
  shell.sfx.ensure();
  shell.sfx.whoosh(1.25);

  while (showcaseGroup.children.length > 0) showcaseGroup.remove(showcaseGroup.children[0]);
  clearAllEntities3D();

  state.phase = 'playing';
  state.score = 0;
  state.best = getBestScore(state.mode);
  state.slicedCount = 0;
  state.maxCombo = 0;
  state.iaidoUses = 0;
  state.timeLeft = 60;
  state.elapsed = 0;
  state.spawnTimer = 0.25;

  state.comboCount = 0;
  state.comboTimer = 0;
  state.iaidoEnergy = 55;
  state.iaidoCharging = false;
  state.iaidoHoldTime = 0;
  state.iaidoFlash = 0;
  state.hitStop = 0;
  state.shake = 0;
  state.bombFlash = 0;

  overlayStart.hidden = true;
  overlayEnd.hidden = true;
  hudLeft.hidden = false;
  hudRight.hidden = false;
  hudIaido.hidden = false;
  hudModeLabel.textContent = state.mode === 'arcade' ? '街机 60s' : '禅意无限';
  btnEndZen.hidden = state.mode !== 'zen';

  updateHud();
}

function endGame(reasonTitle = '时间到！') {
  state.phase = 'ended';
  state.iaidoCharging = false;

  const prevBest = getBestScore(state.mode);
  const isNewRecord = state.score > prevBest && state.score > 0;
  if (isNewRecord) {
    saveBestScore(state.mode, state.score);
    state.best = state.score;
  }

  let rank = '见习刀童';
  if (state.score >= 220) rank = '⚡ 剑圣 · 天下一闪';
  else if (state.score >= 145) rank = '🔥 居合达人';
  else if (state.score >= 85) rank = '⚔️ 侍刀剑豪';
  else if (state.score >= 40) rank = '🎋 新锐浪人';

  endRank.textContent = rank;
  endTitle.textContent = reasonTitle;
  endScore.textContent = String(state.score);
  endSliced.textContent = String(state.slicedCount);
  endCombo.textContent = `${state.maxCombo}x`;
  endIaido.textContent = `${state.iaidoUses} 次`;
  endRecord.hidden = !isNewRecord;

  hudLeft.hidden = true;
  hudRight.hidden = true;
  hudIaido.hidden = true;
  overlayEnd.hidden = false;

  if (state.score >= 40) shell.sfx.fanfare();
  else shell.sfx.chime(2);
}

function updateHud() {
  hudScore.textContent = String(state.score);
  hudBest.textContent = String(Math.max(state.best, state.score));
  hudMaxCombo.textContent = `${state.maxCombo}x`;

  if (state.mode === 'arcade') {
    hudTimer.textContent = state.timeLeft.toFixed(1);
    hudTimer.classList.toggle('urgent', state.timeLeft <= 10);
  } else {
    const mins = Math.floor(state.elapsed / 60);
    const secs = Math.floor(state.elapsed % 60).toString().padStart(2, '0');
    hudTimer.textContent = `${mins}:${secs}`;
    hudTimer.classList.remove('urgent');
  }

  iaidoFill.style.width = `${clamp(state.iaidoEnergy, 0, 100).toFixed(1)}%`;
  if (state.iaidoCharging) {
    iaidoStatus.textContent = '🔥 居合蓄力中 — 松手或快挥斩出！';
    iaidoStatus.classList.add('ready');
  } else if (state.iaidoEnergy >= 35) {
    iaidoStatus.textContent = '⚡ 就绪 · 按住语音键 / Space';
    iaidoStatus.classList.add('ready');
  } else {
    iaidoStatus.textContent = `剑气 ${Math.floor(state.iaidoEnergy)}%`;
    iaidoStatus.classList.remove('ready');
  }
}

// ---------------------------------------------------------------------------
// Iaido Bullet-Time, 3D Katana Slashing & 3D Juice Splash
// ---------------------------------------------------------------------------
function beginIaidoCharge() {
  if (state.phase !== 'playing') return;
  if (state.iaidoEnergy < 22) {
    shell.sfx.tone({ freq: 180, duration: 0.08, type: 'sawtooth', gain: 0.08 });
    return;
  }
  if (!state.iaidoCharging) {
    state.iaidoCharging = true;
    state.iaidoHoldTime = 0;
    shell.sfx.tone({ freq: 240, endFreq: 520, duration: 0.25, type: 'sine', gain: 0.14 });
  }
}

function releaseIaidoSlash(angle = -0.35) {
  if (!state.iaidoCharging) return;
  state.iaidoCharging = false;

  if (state.iaidoEnergy < 20) return;

  const chargeBonus = clamp(state.iaidoHoldTime / 0.65, 0.35, 1.15);
  state.iaidoEnergy = Math.max(0, state.iaidoEnergy - 48);
  state.iaidoUses++;
  state.iaidoFlash = 1.0;
  state.hitStop = 0.085;
  state.shake = Math.max(state.shake, 22);
  state.katanaSwingTimer = 0.32;
  state.katanaSwingAngle = angle;

  const diag = Math.hypot(W, H) * 0.58;
  const cx = W * 0.5;
  const cy = H * 0.5;
  const x1 = cx - Math.cos(angle) * diag;
  const y1 = cy - Math.sin(angle) * diag;
  const x2 = cx + Math.cos(angle) * diag;
  const y2 = cy + Math.sin(angle) * diag;

  spawn3DSlashRibbon(x1, y1, x2, y2, true, 0.38, 0.46);
  const perp = angle + (Math.random() > 0.5 ? 0.14 : -0.14);
  spawn3DSlashRibbon(
    cx - Math.cos(perp) * diag * 0.85,
    cy - Math.sin(perp) * diag * 0.85,
    cx + Math.cos(perp) * diag * 0.85,
    cy + Math.sin(perp) * diag * 0.85,
    true,
    0.20,
    0.36
  );

  state.slashes.push({ x1, y1, x2, y2, life: 0.52, maxLife: 0.52, width: 22, crimson: true });

  const targets = state.fruits.filter((f) => !f.isBomb && !f.sliced);
  if (targets.length > 0) {
    let gained = 0;
    for (const f of targets) {
      sliceFruit(f, angle, true);
      gained += f.def.points;
    }
    const iaidoBonus = Math.round(targets.length * 3 * chargeBonus);
    state.score += iaidoBonus;
    if (targets.length > state.maxCombo) state.maxCombo = targets.length;
    addPopup(W * 0.5, H * 0.36, `⚡ 居合·一闪！${targets.length}连斩 +${gained + iaidoBonus}`, '#fde047', 34);
    shell.sfx.clang();
    shell.sfx.slash(targets.length + 3);
    shell.sfx.chime(Math.min(11, targets.length + 2));
  } else {
    addPopup(W * 0.5, H * 0.42, '⚡ 居合空斩', '#fda4af', 24);
    shell.sfx.whoosh(1.4);
  }
}

function triggerDirectionalKatanaSlash(angle, power = 1, originX = W * 0.5, originY = H * 0.5) {
  let cx = originX;
  let cy = originY;
  const activeFruits = state.fruits.filter((f) => !f.isBomb && !f.sliced);
  if (activeFruits.length > 0) {
    let bestF = activeFruits[0];
    let bestD = Infinity;
    for (const f of activeFruits) {
      const d = Math.hypot(f.x - originX, f.y - originY);
      if (d < bestD) {
        bestD = d;
        bestF = f;
      }
    }
    cx = originX * 0.35 + bestF.x * 0.65;
    cy = originY * 0.35 + bestF.y * 0.65;
  }

  const halfLen = Math.min(W, H) * (0.42 + power * 0.2);
  const x1 = cx - Math.cos(angle) * halfLen;
  const y1 = cy - Math.sin(angle) * halfLen;
  const x2 = cx + Math.cos(angle) * halfLen;
  const y2 = cy + Math.sin(angle) * halfLen;

  state.katanaSwingTimer = 0.24;
  state.katanaSwingAngle = angle;

  spawn3DSlashRibbon(x1, y1, x2, y2, false, 0.22 + power * 0.08, 0.26);
  state.slashes.push({ x1, y1, x2, y2, life: 0.26, maxLife: 0.26, width: 12 + power * 4, crimson: false });

  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    state.trail.push({
      x: x1 + (x2 - x1) * t,
      y: y1 + (y2 - y1) * t,
      life: 0.16,
      maxLife: 0.16,
    });
  }

  shell.sfx.whoosh(0.95 + power * 0.3);
  testSegmentAgainstEntities(x1, y1, x2, y2, angle, 26);
}

function testSegmentAgainstEntities(x1, y1, x2, y2, cutAngle, extraPad = 12) {
  for (const entity of state.fruits) {
    if (entity.sliced) continue;
    const hitDist = distPointToSegment(entity.x, entity.y, x1, y1, x2, y2);
    if (hitDist <= entity.radius + extraPad) {
      if (entity.isBomb) {
        triggerBombExplosion(entity);
      } else {
        sliceFruit(entity, cutAngle, false);
      }
    }
  }
}

function spawn3DDroplet(worldPos, vel, colorHex, scale = 1, life = 0.65, additive = false) {
  const mat = additive
    ? new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending })
    : new THREE.MeshPhysicalMaterial({ color: colorHex, roughness: 0.12, metalness: 0.05, clearcoat: 1.0, transparent: true, opacity: 0.92 });
  const mesh = new THREE.Mesh(dropletGeo, mat);
  mesh.position.copy(worldPos);
  mesh.scale.setScalar(scale);
  scene.add(mesh);
  state.particles3D.push({ mesh, mat, vx: vel.x, vy: vel.y, vz: vel.z, life, maxLife: life });
  if (state.particles3D.length > 140) {
    const old = state.particles3D.shift();
    scene.remove(old.mesh);
    old.mat.dispose();
  }
}

function spawnWallStain3D(wx, wy, colorHex, size) {
  const mat = new THREE.MeshBasicMaterial({
    map: getSplatTex(colorHex),
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  mesh.position.set(wx * 1.18, wy * 1.04, -5.52 + (state.stains3D.length % 5) * 0.004);
  mesh.rotation.z = Math.random() * Math.PI * 2;
  scene.add(mesh);
  state.stains3D.push({ mesh, mat, alpha: 0.44 });
  if (state.stains3D.length > 22) {
    const old = state.stains3D.shift();
    scene.remove(old.mesh);
    old.mat.dispose();
  }
}

function sliceFruit(f, cutAngle, fromIaido) {
  f.sliced = true;
  disposeObject3D(f.mesh);

  state.slicedCount++;
  state.score += f.def.points;

  if (!fromIaido) {
    state.iaidoEnergy = clamp(state.iaidoEnergy + (f.def.golden ? 40 : 7.5), 0, 100);
    state.comboCount++;
    state.comboTimer = 0.16;
    state.comboX = f.x;
    state.comboY = f.y;
  }

  const worldPos = screenToWorld(f.x, f.y, f.zDepth);

  // Spawn twin flying 3D half-fruit models separating cleanly along cutAngle!
  const nx = -Math.sin(cutAngle);
  const ny = Math.cos(cutAngle);
  const splitSpeed = 145 + Math.random() * 85;
  for (const side of [-1, 1]) {
    const built = create3DSplitHalf(f, side, cutAngle);
    built.root.position.copy(worldPos);
    built.root.rotation.set(f.rotX, f.rotY, -cutAngle);
    state.halves.push({
      x: f.x + nx * side * 8,
      y: f.y + ny * side * 8,
      zDepth: f.zDepth + side * 0.25,
      vx: f.vx + nx * side * splitSpeed + Math.cos(cutAngle) * 35,
      vy: f.vy + ny * side * splitSpeed - 65,
      vz: side * (1.2 + Math.random() * 1.4),
      rotX: f.rotX,
      rotY: f.rotY,
      rotZ: -cutAngle,
      vrotX: (Math.random() - 0.5) * 6.5,
      vrotY: side * (4.5 + Math.random() * 3.5),
      vrotZ: side * (3.6 + Math.random() * 2.8),
      mesh: built.root,
      clipPlane: built.clipPlane,
      localNormal: built.localNormal,
      clonedMats: built.clonedMats,
      alpha: 1,
    });
  }

  // 3D juice splatter decal on the wood dojo wall
  spawnWallStain3D(worldPos.x, worldPos.y, f.def.juice, 1.5 + Math.random() * 1.1);

  // Glossy 3D juice splash droplets bursting outward along the slash!
  const dropCount = f.def.golden ? 24 : 15;
  for (let i = 0; i < dropCount; i++) {
    const spread = cutAngle + (Math.random() - 0.5) * 2.2;
    const spd = 2.6 + Math.random() * 6.8;
    const vel = new THREE.Vector3(
      Math.cos(spread) * spd,
      -Math.sin(spread) * spd + 1.8,
      (Math.random() - 0.3) * 4.5
    );
    const col = i % 3 === 0 ? f.def.flesh : f.def.juice;
    spawn3DDroplet(worldPos, vel, col, 0.7 + Math.random() * 1.35, 0.45 + Math.random() * 0.35, f.def.golden && i % 2 === 0);
  }

  state.shockwaves.push({
    x: f.x,
    y: f.y,
    r: f.radius * 0.4,
    maxR: f.radius * 2.3,
    color: fromIaido ? '#fde047' : f.def.juice,
    life: 0.24,
    maxLife: 0.24,
  });

  if (!fromIaido) {
    shell.sfx.slash(state.comboCount);
    if (f.def.golden) {
      shell.sfx.chime(7);
      addPopup(f.x, f.y - 20, `✨ ${f.def.name} +${f.def.points}`, '#fde047', 26);
      state.shake = Math.max(state.shake, 9);
    } else {
      addPopup(f.x, f.y - 16, `+${f.def.points}`, '#ffffff', 20);
      state.shake = Math.max(state.shake, 4.5);
    }
  }
}

function triggerBombExplosion(bomb) {
  bomb.sliced = true;
  disposeObject3D(bomb.mesh);

  state.score = Math.max(0, state.score - 15);
  state.comboCount = 0;
  state.comboTimer = 0;
  state.bombFlash = 0.85;
  state.shake = 28;
  state.hitStop = 0.09;

  shell.sfx.boom();
  addPopup(bomb.x, bomb.y - 12, '💥 炸弹 -15', '#fb7185', 32);

  state.shockwaves.push({ x: bomb.x, y: bomb.y, r: 18, maxR: 260, color: '#ef4444', life: 0.45, maxLife: 0.45 });

  const worldPos = screenToWorld(bomb.x, bomb.y, bomb.zDepth);
  for (let i = 0; i < 34; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 3.5 + Math.random() * 9.5;
    const vel = new THREE.Vector3(Math.cos(a) * spd, Math.sin(a) * spd + 1.5, (Math.random() - 0.5) * 6);
    const col = i % 3 === 0 ? 0xfef08a : i % 2 === 0 ? 0xf97316 : 0xef4444;
    spawn3DDroplet(worldPos, vel, col, 1.1 + Math.random() * 1.4, 0.5 + Math.random() * 0.45, true);
  }
}

function flushCombo() {
  if (state.comboCount >= 3) {
    const bonus = state.comboCount * 2;
    state.score += bonus;
    state.iaidoEnergy = clamp(state.iaidoEnergy + state.comboCount * 4.5, 0, 100);
    if (state.comboCount > state.maxCombo) state.maxCombo = state.comboCount;
    addPopup(
      clamp(state.comboX, 140, W - 140),
      clamp(state.comboY - 38, 120, H - 140),
      `🔥 ${state.comboCount}x COMBO! +${bonus}`,
      '#fde047',
      30
    );
    shell.sfx.chime(Math.min(11, state.comboCount));
    state.shake = Math.max(state.shake, 8 + state.comboCount * 1.4);
  } else if (state.comboCount > state.maxCombo) {
    state.maxCombo = state.comboCount;
  }
  state.comboCount = 0;
  state.comboTimer = 0;
}

function addPopup(x, y, text, color = '#fff', size = 22) {
  state.popups.push({ x, y, vy: -68, text, color, size, life: 0.95, maxLife: 0.95 });
}

// ---------------------------------------------------------------------------
// Wave Spawner
// ---------------------------------------------------------------------------
function spawnWave() {
  const progress = state.mode === 'arcade' ? 1 - state.timeLeft / 60 : Math.min(1, state.elapsed / 90);
  const count = Math.floor(2 + Math.random() * (2.6 + progress * 2.8));
  const bombChance = state.mode === 'arcade' ? 0.14 + progress * 0.1 : 0;

  let bombsInWave = 0;
  for (let i = 0; i < count; i++) {
    const isBomb = bombsInWave < 1 && Math.random() < bombChance;
    if (isBomb) bombsInWave++;

    const isGolden = !isBomb && Math.random() < 0.085;
    const def = isGolden
      ? GOLDEN_PINEAPPLE
      : FRUIT_TYPES[Math.floor(Math.random() * FRUIT_TYPES.length)];

    const margin = Math.min(150, W * 0.16);
    const x = margin + Math.random() * (W - margin * 2);
    const y = H + 55 + i * 24;

    const apexY = H * (0.14 + Math.random() * 0.28);
    const gravity = 820;
    const vy = -Math.sqrt(2 * gravity * (y - apexY));
    const targetX = W * (0.2 + Math.random() * 0.6);
    const flightTime = (Math.abs(vy) / gravity) * 1.35;
    const vx = clamp((targetX - x) / Math.max(0.7, flightTime), -260, 260);
    const zDepth = (i - count * 0.5) * 0.45;

    const f = {
      x,
      y,
      zDepth,
      vx,
      vy,
      gravity,
      rotX: Math.random() * Math.PI * 2,
      rotY: Math.random() * Math.PI * 2,
      rotZ: Math.random() * Math.PI * 2,
      vrotX: (Math.random() - 0.5) * 3.8,
      vrotY: (Math.random() - 0.5) * 4.4,
      vrotZ: (Math.random() - 0.5) * 3.2,
      radius: isBomb ? 38 : def.radius,
      def,
      isBomb,
      sliced: false,
      fusePhase: Math.random() * 6,
      mesh: null,
    };
    f.mesh = create3DFruitMesh(f);
    f.mesh.position.copy(screenToWorld(x, y, zDepth));
    state.fruits.push(f);
  }

  shell.sfx.whoosh(0.65);
  state.spawnTimer = clamp(1.7 - progress * 0.52 + Math.random() * 0.42, 0.85, 2.05);
}

// ---------------------------------------------------------------------------
// Mouse, Touch & Keyboard Controls
// ---------------------------------------------------------------------------
function getCanvasPos(e) {
  const rect = glCanvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

let lastRibbonPt = null;
glCanvas.addEventListener('pointerdown', (e) => {
  if (state.phase !== 'playing') return;
  shell.sfx.ensure();
  state.pointerDown = true;
  const p = getCanvasPos(e);
  state.pointerX = p.x;
  state.pointerY = p.y;
  lastRibbonPt = { x: p.x, y: p.y };
  state.trail.push({ x: p.x, y: p.y, life: 0.18, maxLife: 0.18 });
});

glCanvas.addEventListener('pointermove', (e) => {
  const p = getCanvasPos(e);
  const prevX = state.pointerX;
  const prevY = state.pointerY;
  state.pointerX = p.x;
  state.pointerY = p.y;

  if (!state.pointerDown || state.phase !== 'playing') return;
  const dist = Math.hypot(p.x - prevX, p.y - prevY);
  if (dist < 4) return;

  state.trail.push({ x: p.x, y: p.y, life: 0.18, maxLife: 0.18 });
  if (state.trail.length > 26) state.trail.shift();

  const cutAngle = Math.atan2(p.y - prevY, p.x - prevX);
  state.katanaSwingAngle = cutAngle;
  state.katanaSwingTimer = Math.max(state.katanaSwingTimer, 0.14);

  if (lastRibbonPt && Math.hypot(p.x - lastRibbonPt.x, p.y - lastRibbonPt.y) > 48) {
    spawn3DSlashRibbon(lastRibbonPt.x, lastRibbonPt.y, p.x, p.y, state.iaidoCharging, 0.28, 0.2);
    lastRibbonPt = { x: p.x, y: p.y };
  }

  testSegmentAgainstEntities(prevX, prevY, p.x, p.y, cutAngle, 12);
});

window.addEventListener('pointerup', () => {
  state.pointerDown = false;
  lastRibbonPt = null;
});

const DIR_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
  KeyQ: [-1, -1], KeyE: [1, -1],
  KeyZ: [-1, 1], KeyC: [1, 1],
};

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (state.phase === 'playing') {
      shell.sfx.ensure();
      state.spaceHeld = true;
      beginIaidoCharge();
    } else {
      startGame();
    }
    return;
  }
  if (e.code === 'Enter' && state.phase !== 'playing') {
    startGame();
    return;
  }

  if (DIR_KEYS[e.code]) {
    e.preventDefault();
    state.keysDown.add(e.code);
    if (state.phase === 'playing') {
      shell.sfx.ensure();
      let dx = 0;
      let dy = 0;
      for (const k of state.keysDown) {
        if (DIR_KEYS[k]) {
          dx += DIR_KEYS[k][0];
          dy += DIR_KEYS[k][1];
        }
      }
      if (dx === 0 && dy === 0) [dx, dy] = DIR_KEYS[e.code];
      const angle = Math.atan2(dy, dx);
      if (state.iaidoCharging) {
        releaseIaidoSlash(angle);
      } else if (performance.now() > state.keySlashCooldown) {
        state.keySlashCooldown = performance.now() + 95;
        triggerDirectionalKatanaSlash(angle, 0.95, W * 0.5, H * 0.5);
      }
    }
  }
});

window.addEventListener('keyup', (e) => {
  state.keysDown.delete(e.code);
  if (e.code === 'Space') {
    state.spaceHeld = false;
    if (state.phase === 'playing' && state.iaidoCharging) {
      releaseIaidoSlash(-0.32);
    }
  }
});

// ---------------------------------------------------------------------------
// Main Update & Dual-Canvas 3D + 2D HUD Render Loop
// ---------------------------------------------------------------------------
let lastTime = performance.now();
const tmpNorm = new THREE.Vector3();

function tick(now) {
  requestAnimationFrame(tick);
  const rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const tSec = now * 0.001;

  // Ambient dojo animation (lantern sway, bamboo breeze, sakura petals, menu showcase)
  lanternLightL.intensity = 4.2 + Math.sin(tSec * 5.2) * 0.55;
  lanternLightR.intensity = 4.2 + Math.cos(tSec * 4.7) * 0.55;
  for (const b of bambooInstances) {
    b.obj.rotation.z = Math.sin(tSec * 1.4 + b.phase) * 0.04;
  }
  for (const l of lanternInstances) {
    l.obj.rotation.z = Math.sin(tSec * 1.7 + l.phase) * 0.055;
  }
  for (const p of petals3D) {
    p.mesh.position.x += p.vx * rawDt;
    p.mesh.position.y += p.vy * rawDt;
    p.mesh.position.z += p.vz * rawDt;
    p.mesh.rotation.x += p.rx * rawDt;
    p.mesh.rotation.y += p.ry * rawDt;
    if (p.mesh.position.x < -10) p.mesh.position.x = 10;
    if (p.mesh.position.y < -3.5) {
      p.mesh.position.y = 7.5;
      p.mesh.position.x = (Math.random() - 0.5) * 18;
    }
  }

  if (state.phase === 'menu') {
    for (const child of showcaseGroup.children) {
      child.rotation.y += rawDt * 0.85;
      child.rotation.x = Math.sin(tSec * 1.2 + child.userData.phase) * 0.25;
      child.position.y = child.userData.baseY + Math.sin(tSec * 1.8 + child.userData.phase) * 0.22;
    }
  }

  // Update 3D Katana pose in foreground — full curved blade & tsuba heroically framed!
  const aimX = state.imuActive ? state.imuCursorX : state.pointerX;
  const aimY = state.imuActive ? state.imuCursorY : state.pointerY;
  const bladeAnchor = screenToWorld(aimX, aimY, 6.4);
  if (state.phase === 'playing') {
    state.katanaTargetPos.set(
      clamp(bladeAnchor.x * 0.45 + 1.55, -2.0, 2.75),
      clamp(bladeAnchor.y * 0.35 - 1.35, -1.85, 0.55),
      6.4
    );
  } else {
    state.katanaTargetPos.set(1.95, -1.35 + Math.sin(tSec * 1.6) * 0.1, 6.4);
  }
  katanaPivot.position.lerp(state.katanaTargetPos, Math.min(1, rawDt * 16));

  if (state.katanaSwingTimer > 0) {
    state.katanaSwingTimer = Math.max(0, state.katanaSwingTimer - rawDt);
    const swingProg = 1 - state.katanaSwingTimer / 0.28;
    const sweep = -1.05 + swingProg * 2.1;
    katanaPivot.rotation.set(
      -0.25 + Math.sin(swingProg * Math.PI) * 0.45,
      -0.35 + sweep * 0.45,
      0.55 + sweep * 0.72
    );
  } else if (state.iaidoCharging) {
    // Low crouched Iaido draw stance!
    katanaPivot.rotation.x = THREE.MathUtils.lerp(katanaPivot.rotation.x, 0.15, rawDt * 10);
    katanaPivot.rotation.y = THREE.MathUtils.lerp(katanaPivot.rotation.y, 0.52, rawDt * 10);
    katanaPivot.rotation.z = THREE.MathUtils.lerp(katanaPivot.rotation.z, 1.32, rawDt * 10);
  } else {
    const restZ = state.imuActive ? -state.imuAngle * 0.32 + 0.58 : 0.62 + (aimX / W - 0.5) * -0.42;
    katanaPivot.rotation.x = THREE.MathUtils.lerp(katanaPivot.rotation.x, -0.22, rawDt * 10);
    katanaPivot.rotation.y = THREE.MathUtils.lerp(katanaPivot.rotation.y, -0.32, rawDt * 10);
    katanaPivot.rotation.z = THREE.MathUtils.lerp(katanaPivot.rotation.z, restZ, rawDt * 10);
  }

  // Iaido crimson ambient glow
  iaidoGlowLight.intensity = THREE.MathUtils.lerp(
    iaidoGlowLight.intensity,
    state.iaidoCharging ? 6.5 : state.iaidoFlash * 10,
    Math.min(1, rawDt * 12)
  );

  // Gameplay physics tick
  if (state.phase === 'playing') {
    if (state.hitStop > 0) {
      state.hitStop = Math.max(0, state.hitStop - rawDt);
    } else {
      const timeScale = state.iaidoCharging ? 0.2 : 1.0;
      const dt = rawDt * timeScale;

      if (state.iaidoCharging) {
        state.iaidoHoldTime += rawDt;
        state.iaidoEnergy = Math.max(0, state.iaidoEnergy - rawDt * 18);
        if (state.iaidoEnergy <= 1 || state.iaidoHoldTime >= 2.2) {
          releaseIaidoSlash(state.imuActive ? state.imuAngle : -0.35);
        }
      } else {
        state.iaidoEnergy = clamp(state.iaidoEnergy + rawDt * 4.5, 0, 100);
      }

      state.elapsed += rawDt;
      if (state.mode === 'arcade') {
        state.timeLeft = Math.max(0, state.timeLeft - rawDt);
        if (state.timeLeft <= 0) {
          flushCombo();
          endGame('60 秒时间到！');
        }
      }

      if (state.comboTimer > 0) {
        state.comboTimer -= rawDt;
        if (state.comboTimer <= 0) flushCombo();
      }

      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0 && state.phase === 'playing') spawnWave();

      // Active 3D fruits & bombs
      for (let i = state.fruits.length - 1; i >= 0; i--) {
        const f = state.fruits[i];
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.vy += f.gravity * dt;
        f.rotX += f.vrotX * dt;
        f.rotY += f.vrotY * dt;
        f.rotZ += f.vrotZ * dt;
        f.fusePhase += rawDt;

        if (f.sliced || f.y > H + 150) {
          disposeObject3D(f.mesh);
          state.fruits.splice(i, 1);
          continue;
        }

        f.mesh.position.copy(screenToWorld(f.x, f.y, f.zDepth));
        f.mesh.rotation.set(f.rotX, f.rotY, f.rotZ);
        if (f.isBomb) {
          const sp = f.mesh.getObjectByName('bomb-spark');
          if (sp) sp.scale.setScalar(0.75 + Math.sin(f.fusePhase * 22) * 0.4);
          const halo = f.mesh.getObjectByName('bomb-halo');
          if (halo) {
            halo.quaternion.copy(f.mesh.quaternion).invert();
            halo.scale.setScalar(0.95 + Math.sin(f.fusePhase * 12) * 0.14);
          }
        }
      }

      // Tumbling 3D split fruit halves
      for (let i = state.halves.length - 1; i >= 0; i--) {
        const h = state.halves[i];
        h.x += h.vx * dt;
        h.y += h.vy * dt;
        h.vy += 860 * dt;
        h.zDepth += h.vz * dt;
        h.rotX += h.vrotX * dt;
        h.rotY += h.vrotY * dt;
        h.rotZ += h.vrotZ * dt;
        h.alpha -= rawDt * 0.42;

        if (h.alpha <= 0 || h.y > H + 170) {
          disposeObject3D(h.mesh);
          if (h.clonedMats) h.clonedMats.forEach((m) => m.dispose());
          state.halves.splice(i, 1);
          continue;
        }

        h.mesh.position.copy(screenToWorld(h.x, h.y, h.zDepth));
        h.mesh.rotation.set(h.rotX, h.rotY, h.rotZ);
        if (h.clipPlane && h.localNormal) {
          tmpNorm.copy(h.localNormal).applyQuaternion(h.mesh.quaternion);
          h.clipPlane.setFromNormalAndCoplanarPoint(tmpNorm, h.mesh.position);
        }
      }

      // 3D Juice & Bomb droplets
      for (let i = state.particles3D.length - 1; i >= 0; i--) {
        const p = state.particles3D[i];
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.vy -= 12.5 * dt;
        p.life -= rawDt;
        const ratio = clamp(p.life / p.maxLife, 0, 1);
        p.mat.opacity = ratio * 0.92;
        p.mesh.scale.setScalar(0.35 + ratio * 0.9);
        if (p.life <= 0) {
          scene.remove(p.mesh);
          p.mat.dispose();
          state.particles3D.splice(i, 1);
        }
      }

      // 3D Wall stains
      for (let i = state.stains3D.length - 1; i >= 0; i--) {
        const s = state.stains3D[i];
        s.alpha -= rawDt * 0.05;
        s.mat.opacity = Math.max(0, s.alpha);
        if (s.alpha <= 0.01) {
          scene.remove(s.mesh);
          s.mat.dispose();
          state.stains3D.splice(i, 1);
        }
      }

      // 3D Slash ribbons
      for (let i = ribbons3D.length - 1; i >= 0; i--) {
        const rb = ribbons3D[i];
        rb.life -= rawDt;
        const ratio = clamp(rb.life / rb.maxLife, 0, 1);
        rb.mat.opacity = ratio * 0.82;
        rb.coreMat.opacity = ratio;
        if (rb.life <= 0) {
          scene.remove(rb.mesh);
          scene.remove(rb.coreMesh);
          rb.geo.dispose();
          if (rb.coreGeo) rb.coreGeo.dispose();
          rb.mat.dispose();
          rb.coreMat.dispose();
          ribbons3D.splice(i, 1);
        }
      }

      // 2D HUD FX
      for (const s of state.slashes) s.life -= rawDt;
      state.slashes = state.slashes.filter((s) => s.life > 0);
      for (const t of state.trail) t.life -= rawDt;
      state.trail = state.trail.filter((t) => t.life > 0);
      for (const sw of state.shockwaves) {
        sw.life -= rawDt;
        sw.r = sw.maxR * (1 - sw.life / sw.maxLife);
      }
      state.shockwaves = state.shockwaves.filter((sw) => sw.life > 0);
      for (const pop of state.popups) {
        pop.y += pop.vy * rawDt;
        pop.vy *= 0.94;
        pop.life -= rawDt;
      }
      state.popups = state.popups.filter((pop) => pop.life > 0);
    }

    state.shake = Math.max(0, state.shake - rawDt * 58);
    state.iaidoFlash = Math.max(0, state.iaidoFlash - rawDt * 2.2);
    state.bombFlash = Math.max(0, state.bombFlash - rawDt * 1.9);
    updateHud();
  }

  // Camera subtle shake
  const shX = state.shake > 0.2 ? (Math.random() - 0.5) * state.shake * 0.015 : 0;
  const shY = state.shake > 0.2 ? (Math.random() - 0.5) * state.shake * 0.015 : 0;
  camera.position.set(shX, CAM_Y + shY, CAM_Z);
  camera.lookAt(0, CAM_Y, 0);

  renderer.render(scene, camera);
  renderHud2D();
}

function renderHud2D() {
  hctx.clearRect(0, 0, W, H);
  hctx.save();

  // Iaido Bullet-Time dark crimson vignette + target lock-on rings
  if (state.iaidoCharging) {
    const vig = hctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.16, W * 0.5, H * 0.5, Math.max(W, H) * 0.68);
    vig.addColorStop(0, 'rgba(20, 4, 14, 0.08)');
    vig.addColorStop(1, 'rgba(136, 19, 55, 0.64)');
    hctx.fillStyle = vig;
    hctx.fillRect(0, 0, W, H);

    for (const f of state.fruits) {
      if (f.isBomb || f.sliced) continue;
      hctx.save();
      hctx.translate(f.x, f.y);
      hctx.strokeStyle = '#fde047';
      hctx.lineWidth = 2.2;
      hctx.beginPath();
      hctx.arc(0, 0, f.radius + 10, 0, Math.PI * 2);
      hctx.stroke();
      hctx.beginPath();
      hctx.moveTo(-f.radius - 18, 0);
      hctx.lineTo(f.radius + 18, 0);
      hctx.stroke();
      hctx.restore();
    }
  }

  // Crisp shockwaves
  for (const sw of state.shockwaves) {
    const a = sw.life / sw.maxLife;
    hctx.save();
    hctx.strokeStyle = sw.color;
    hctx.globalAlpha = a * 0.72;
    hctx.lineWidth = 2.5 + a * 4;
    hctx.beginPath();
    hctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
    hctx.stroke();
    hctx.restore();
  }

  // Sharp blade gleam flash overlays
  for (const s of state.slashes) {
    const t = s.life / s.maxLife;
    hctx.save();
    hctx.lineCap = 'round';
    hctx.shadowColor = s.crimson ? '#f43f5e' : '#38bdf8';
    hctx.shadowBlur = s.crimson ? 28 : 16;
    hctx.strokeStyle = s.crimson ? `rgba(251, 113, 133, ${t * 0.85})` : `rgba(186, 230, 253, ${t * 0.75})`;
    hctx.lineWidth = s.width * t;
    hctx.beginPath();
    hctx.moveTo(s.x1, s.y1);
    hctx.lineTo(s.x2, s.y2);
    hctx.stroke();

    hctx.strokeStyle = `rgba(255, 255, 255, ${t})`;
    hctx.lineWidth = Math.max(2, s.width * 0.34 * t);
    hctx.stroke();
    hctx.restore();
  }

  // Live Pointer Ribbon Trail
  if (state.trail.length >= 2) {
    hctx.save();
    hctx.lineCap = 'round';
    hctx.lineJoin = 'round';
    for (let i = 1; i < state.trail.length; i++) {
      const a = state.trail[i - 1];
      const b = state.trail[i];
      const t = b.life / b.maxLife;
      hctx.strokeStyle = `rgba(255, 255, 255, ${t * 0.92})`;
      hctx.shadowColor = state.iaidoCharging ? '#f43f5e' : '#fda4af';
      hctx.shadowBlur = 14;
      hctx.lineWidth = 2 + t * 9;
      hctx.beginPath();
      hctx.moveTo(a.x, a.y);
      hctx.lineTo(b.x, b.y);
      hctx.stroke();
    }
    hctx.restore();
  }

  // StickS3 Katana Poise Reticle
  if (state.imuActive && state.phase === 'playing') {
    hctx.save();
    hctx.translate(state.imuCursorX, state.imuCursorY);
    hctx.strokeStyle = state.iaidoCharging ? '#fde047' : 'rgba(251, 113, 133, 0.78)';
    hctx.lineWidth = 2;
    hctx.beginPath();
    hctx.arc(0, 0, state.iaidoCharging ? 28 : 16, 0, Math.PI * 2);
    hctx.stroke();
    hctx.rotate(state.imuAngle);
    hctx.beginPath();
    hctx.moveTo(-22, 0);
    hctx.lineTo(22, 0);
    hctx.stroke();
    hctx.restore();
  }

  // Floating Combo & Score Popups
  for (const pop of state.popups) {
    const a = clamp(pop.life / pop.maxLife, 0, 1);
    hctx.save();
    hctx.globalAlpha = a;
    hctx.font = `900 ${pop.size}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
    hctx.textAlign = 'center';
    hctx.strokeStyle = 'rgba(0, 0, 0, 0.78)';
    hctx.lineWidth = 5;
    hctx.strokeText(pop.text, pop.x, pop.y);
    hctx.fillStyle = pop.color;
    hctx.fillText(pop.text, pop.x, pop.y);
    hctx.restore();
  }

  // Screen Flashes
  if (state.iaidoFlash > 0.01) {
    hctx.fillStyle = `rgba(255, 228, 235, ${state.iaidoFlash * 0.4})`;
    hctx.fillRect(0, 0, W, H);
  }
  if (state.bombFlash > 0.01) {
    hctx.fillStyle = `rgba(239, 68, 68, ${state.bombFlash * 0.45})`;
    hctx.fillRect(0, 0, W, H);
  }

  hctx.restore();
}

loadOpenSourceAssets();
requestAnimationFrame(tick);
