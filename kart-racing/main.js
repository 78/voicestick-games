// 3D 体感方向盘赛车 (Motion Kart 3D PBR — 100% Open-Source 3D Models)
// Powered by real open-source 3D assets streamed over HTTPS CDNs:
// - Player & AI Supercars: Three.js official Ferrari 458 Italia (ferrari.glb, MIT) + Kenney/pmndrs CC0 race cars
// - Coastal Trees & Cliffs: Quaternius CC0 PalmTree_1.glb / PineTree_1.glb + Poly Haven CC0 coastal_cliff_01 / coast_rocks_01
// - PBR Materials & Sky IBL: Poly Haven CC0 kloofendal_48d_partly_cloudy_puresky HDRI + coast_sand_01 + hangar_concrete_floor

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { VoiceStickGameShell } from '../shared/game-shell.js';

const PH_CDN = 'https://dl.polyhaven.org/file/ph-assets';
const PH_BIN_RES = {
  coastal_cliff_01: '8k',
  coast_rocks_01: '8k',
  boulder_01: '8k',
  concrete_road_barrier: '8k',
  Barrel_01: '8k',
};
const FERRARI_URL = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/ferrari.glb';
const LOCAL_CAR_DIR = '../assets/3d/kart-racing';
const QUAT_CDN = 'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb';

// DOM & HUD Refs
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const kartLoading = document.getElementById('kart-loading');

const startOverlay = document.getElementById('start-overlay');
const resultOverlay = document.getElementById('result-overlay');
const hudLeft = document.getElementById('hud-left');
const hudItemBox = document.getElementById('hud-item-box');
const hudWheelBox = document.getElementById('hud-wheel-box');
const hudPos = document.getElementById('hud-pos');
const hudPosSuf = document.getElementById('hud-pos-suf');
const hudLap = document.getElementById('hud-lap');
const hudTime = document.getElementById('hud-time');
const hudSpeed = document.getElementById('hud-speed');
const hudItemIcon = document.getElementById('hud-item-icon');
const hudItemName = document.getElementById('hud-item-name');
const wheelSvg = document.getElementById('wheel-svg');
const hudDriftLabel = document.getElementById('hud-drift-label');
const hudDriftFill = document.getElementById('hud-drift-fill');
const resKicker = document.getElementById('res-kicker');
const resTitle = document.getElementById('res-title');
const resSub = document.getElementById('res-sub');
const standingsList = document.getElementById('standings-list');
const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const btnMenu = document.getElementById('btn-menu');

// Race Constants
const TOTAL_LAPS = 3;
const ROAD_HALF_W = 8.4;
const CC_SPEED = { 100: 56, 150: 68, 200: 80 };
let selectedCC = 150;

// Input State
let imuActive = false;
let imuRoll = 0;
let imuDrift = false;
let imuTrickSpike = false;
const keys = new Set();

// Race State
let mode = 'menu';
let countdown = 3.2;
let lastCountBeep = 4;
let raceTime = 0;
let totalTime = 0;
let shakeAmt = 0;

const player = {
  s: 0,
  x: 0,
  y: 0,
  vy: 0,
  speed: 0,
  steer: 0,
  lap: 1,
  totalDist: 0,
  drifting: false,
  driftDir: 0,
  driftCharge: 0,
  boostTime: 0,
  boostPower: 0,
  shieldTime: 0,
  item: null,
  itemRollTime: 0,
  trickDone: false,
  trickSpin: 0,
  hitCooldown: 0,
  spinOut: 0,
  finishTime: null,
  wheelSpin: 0,
};

let aiKarts = [];
let callouts = [];
let trackItems = [];
let boostPads = [];
let jumpRamps = [];
let oilSlicks = [];
let particles3d = [];

// VoiceStick Shell Connection
const shell = new VoiceStickGameShell({
  title: '3D 体感方向盘赛车',
  subtitle: 'MOTION KART 3D PBR',
  roles: ['racket'],
  accent: '#ec4899',
  controlsHint: 'StickS3 Roll 转向 · 长按语音键漂移 · 侧键道具 · 腾空上甩特技 | 键盘 A/D · Space 漂移 · E 道具 · W 特技',
  onSample: (_sample, _role, tracker) => {
    imuActive = true;
    imuRoll = tracker.roll;
    if (player.y > 0.7 && !player.trickDone) {
      if (tracker.gyroMag > 165 || tracker.linMag > 0.72) {
        imuTrickSpike = true;
      }
    }
  },
  onButton: ({ button, action }) => {
    if (button === 'primary') {
      imuDrift = action === 'down';
    } else if (button === 'secondary' && action === 'down') {
      if (mode === 'racing') useItem();
    }
  },
});

// ==================== THREE.JS PBR RENDERER & ASSET LOADERS ====================

let viewW = window.innerWidth;
let viewH = window.innerHeight;

const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(viewW, viewH, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x63a4db);
scene.fog = new THREE.FogExp2(0x9dc2df, 0.00135);

const camera = new THREE.PerspectiveCamera(62, viewW / viewH, 0.25, 1150);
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

// Sunlit Coastal Lighting
const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x4b5c34, 0.95);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff4dd, 2.7);
sunLight.position.set(95, 140, 80);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 360;
const sLim = 75;
sunLight.shadow.camera.left = -sLim;
sunLight.shadow.camera.right = sLim;
sunLight.shadow.camera.top = sLim;
sunLight.shadow.camera.bottom = -sLim;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);
scene.add(sunLight.target);

function resize() {
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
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

// ==================== UNIVERSAL OPEN-SOURCE 3D MODEL NORMALIZER ====================

function fitModel(srcScene, targetSize, { groundBottom = true, rotY = 0, castShadow = true } = {}) {
  const wrap = new THREE.Group();
  const inner = srcScene.clone(true);
  inner.rotation.y = rotY;
  inner.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const sc = targetSize / maxDim;
  inner.scale.multiplyScalar(sc);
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

// ==================== PROCEDURAL CANVAS MARKINGS + REAL POLY HAVEN PBR ====================

function makeAsphaltTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#2a303c';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6500; i++) {
    const v = 34 + Math.floor(Math.random() * 26);
    g.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 2, 2 + Math.random() * 3);
  }
  g.fillStyle = 'rgba(15, 18, 26, 0.25)';
  g.fillRect(110, 0, 70, 512);
  g.fillRect(332, 0, 70, 512);
  g.fillStyle = '#f8fafc';
  g.fillRect(14, 0, 12, 512);
  g.fillRect(486, 0, 12, 512);
  g.fillStyle = 'rgba(248, 250, 252, 0.85)';
  for (let y = 24; y < 512; y += 128) {
    g.fillRect(172, y, 10, 68);
    g.fillRect(330, y, 10, 68);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeCurbTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#ef4444';
  g.fillRect(0, 0, 64, 128);
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 128, 64, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCheckeredTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d');
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 === 0 ? '#f8fafc' : '#0f172a';
      g.fillRect(x * 32, y * 32, 32, 32);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeChevronTexture(bgCol, arrowCol) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = bgCol;
  g.fillRect(0, 0, 128, 256);
  g.strokeStyle = arrowCol;
  g.lineWidth = 18;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let y = 55; y <= 235; y += 85) {
    g.beginPath();
    g.moveTo(20, y);
    g.lineTo(64, y - 38);
    g.lineTo(108, y);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeQuestionTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 128, 128);
  gr.addColorStop(0, '#facc15');
  gr.addColorStop(0.5, '#f59e0b');
  gr.addColorStop(1, '#ec4899');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 10;
  g.strokeRect(8, 8, 112, 112);
  g.fillStyle = '#ffffff';
  g.font = '900 78px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('?', 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ==================== 3D CLOSED COASTAL GRAND PRIX CIRCUIT ====================

const TRACK_CTRL_PTS = [
  new THREE.Vector3(0, 4.5, 0),
  new THREE.Vector3(0, 4.5, -130),
  new THREE.Vector3(55, 8.5, -245),
  new THREE.Vector3(175, 13.0, -305),
  new THREE.Vector3(315, 7.0, -265),
  new THREE.Vector3(385, 4.5, -145),
  new THREE.Vector3(345, 11.5, -10),
  new THREE.Vector3(240, 15.0, 95),
  new THREE.Vector3(285, 8.0, 225),
  new THREE.Vector3(185, 4.8, 315),
  new THREE.Vector3(48, 6.2, 265),
  new THREE.Vector3(-24, 5.2, 145),
];

const trackCurve = new THREE.CatmullRomCurve3(TRACK_CTRL_PTS, true, 'catmullrom', 0.5);
const trackLength = trackCurve.getLength();
const TRACK_SAMPLES = 480;
const trackFrames = [];
let miniMapPts = [];

const roadMat = new THREE.MeshStandardMaterial({ map: makeAsphaltTexture(), roughness: 0.78, metalness: 0.1 });
const sandMat = new THREE.MeshStandardMaterial({ color: 0xd8b47c, roughness: 0.92, metalness: 0.04 });
const sceneryGroup = new THREE.Group();
scene.add(sceneryGroup);

function sampleTrackAt(s) {
  const wrapped = ((s % trackLength) + trackLength) % trackLength;
  const u = wrapped / trackLength;
  const pos = trackCurve.getPointAt(u);
  const tan = trackCurve.getTangentAt(u).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(tan, up).normalize();
  const trueUp = new THREE.Vector3().crossVectors(right, tan).normalize();
  return { pos, tan, right, up: trueUp, u };
}

function build3DCircuit() {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const rawMini = [];
  for (let i = 0; i <= TRACK_SAMPLES; i++) {
    const u = i / TRACK_SAMPLES;
    const f = sampleTrackAt(u * trackLength);
    trackFrames.push(f);
    if (i < TRACK_SAMPLES) {
      rawMini.push({ x: f.pos.x, z: f.pos.z });
      if (f.pos.x < minX) minX = f.pos.x;
      if (f.pos.x > maxX) maxX = f.pos.x;
      if (f.pos.z < minZ) minZ = f.pos.z;
      if (f.pos.z > maxZ) maxZ = f.pos.z;
    }
  }
  const span = Math.max(maxX - minX, maxZ - minZ) || 1;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  miniMapPts = rawMini.map((p) => ({ x: (p.x - cx) / span, y: (p.z - cz) / span }));

  function makeRibbon(offsetLeft, offsetRight, yOff, uRepeatPerMeter, mat) {
    const verts = [];
    const uvs = [];
    const indices = [];
    let dist = 0;
    for (let i = 0; i <= TRACK_SAMPLES; i++) {
      const f = trackFrames[i];
      if (i > 0) dist += f.pos.distanceTo(trackFrames[i - 1].pos);
      const pL = f.pos.clone().addScaledVector(f.right, offsetLeft).addScaledVector(f.up, yOff);
      const pR = f.pos.clone().addScaledVector(f.right, offsetRight).addScaledVector(f.up, yOff);
      verts.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
      uvs.push(0, dist * uRepeatPerMeter, 1, dist * uRepeatPerMeter);
      if (i < TRACK_SAMPLES) {
        const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    scene.add(m);
    return m;
  }

  // Main 3D Asphalt Highway + Red-White FIA Curbs + Beach Sand Verge + Grass Verge
  makeRibbon(-ROAD_HALF_W, ROAD_HALF_W, 0.04, 0.052, roadMat);
  const curbMat = new THREE.MeshStandardMaterial({ map: makeCurbTexture(), roughness: 0.65, metalness: 0.05 });
  makeRibbon(-ROAD_HALF_W - 1.35, -ROAD_HALF_W, 0.09, 0.14, curbMat);
  makeRibbon(ROAD_HALF_W, ROAD_HALF_W + 1.35, 0.09, 0.14, curbMat);

  const grassMat = new THREE.MeshStandardMaterial({ color: 0x3b7a44, roughness: 0.9, metalness: 0.03 });
  makeRibbon(-ROAD_HALF_W - 16, -ROAD_HALF_W - 1.3, -0.35, 0.04, sandMat);
  makeRibbon(ROAD_HALF_W + 1.3, ROAD_HALF_W + 17, -0.35, 0.04, grassMat);

  // Sparkling 3D Coastal Ocean + Coastal Island Base
  const oceanGeo = new THREE.PlaneGeometry(1800, 1800, 48, 48);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.MeshStandardMaterial({ color: 0x0b5882, roughness: 0.14, metalness: 0.62 });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.position.set(175, 0.2, 0);
  ocean.receiveShadow = true;
  scene.add(ocean);

  const islandMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(165, 220, 4.2, 32),
    new THREE.MeshStandardMaterial({ color: 0x3d7d47, roughness: 0.92, metalness: 0.03 })
  );
  islandMesh.position.set(175, 0.9, 5);
  islandMesh.receiveShadow = true;
  scene.add(islandMesh);

  // Checkered Start / Finish Gantry Arch at s = 0
  const startF = sampleTrackAt(0);
  const arch = new THREE.Group();
  arch.position.copy(startF.pos);
  arch.lookAt(startF.pos.clone().add(startF.tan));
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.72, roughness: 0.28 });
  const pL = new THREE.Mesh(new THREE.BoxGeometry(0.95, 9.5, 0.95), pillarMat);
  pL.position.set(-ROAD_HALF_W - 1.1, 4.75, 0);
  const pR = pL.clone();
  pR.position.x = ROAD_HALF_W + 1.1;
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(ROAD_HALF_W * 2 + 3.2, 2.2, 0.9),
    new THREE.MeshStandardMaterial({ map: makeCheckeredTexture(), roughness: 0.45 })
  );
  banner.position.set(0, 8.6, 0);
  const startStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD_HALF_W * 2, 2.8),
    new THREE.MeshStandardMaterial({ map: makeCheckeredTexture(), roughness: 0.7 })
  );
  startStrip.rotation.x = -Math.PI / 2;
  startStrip.position.y = 0.08;
  arch.add(pL, pR, banner, startStrip);
  scene.add(arch);

  // Interactive 3D Boost Pads, Jump Ramps, Spinning '?' Item Boxes & Oil Slicks
  const boostMat = new THREE.MeshStandardMaterial({ map: makeChevronTexture('#0284c7', '#38e8ff'), emissive: 0x0ea5e9, emissiveIntensity: 0.65, roughness: 0.2 });
  const rampMat = new THREE.MeshStandardMaterial({ map: makeChevronTexture('#b45309', '#fde047'), emissive: 0xd97706, emissiveIntensity: 0.35, roughness: 0.35 });
  const itemMat = new THREE.MeshStandardMaterial({
    map: makeQuestionTexture(),
    emissive: 0xf59e0b,
    emissiveIntensity: 0.4,
    roughness: 0.15,
    metalness: 0.25,
    transparent: true,
    opacity: 0.92,
  });
  const oilMat = new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.08, metalness: 0.85 });

  boostPads = [];
  for (let i = 0; i < 8; i++) {
    const s = ((i + 0.45) / 8) * trackLength;
    const laneX = i % 2 === 0 ? -0.34 : 0.34;
    const f = sampleTrackAt(s);
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 12.5), boostMat);
    pad.position.copy(f.pos).addScaledVector(f.right, laneX * ROAD_HALF_W).addScaledVector(f.up, 0.1);
    const m = new THREE.Matrix4().makeBasis(f.right, f.up, f.tan.clone().negate());
    pad.quaternion.setFromRotationMatrix(m);
    pad.rotateX(-Math.PI / 2);
    scene.add(pad);
    boostPads.push({ s, x: laneX, len: 13 });
  }

  jumpRamps = [];
  for (const frac of [0.22, 0.54, 0.82]) {
    const s = frac * trackLength;
    const f = sampleTrackAt(s);
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF_W * 1.55, 0.45, 9.5), rampMat);
    ramp.position.copy(f.pos).addScaledVector(f.up, 0.9);
    const m = new THREE.Matrix4().makeBasis(f.right, f.up, f.tan.clone().negate());
    ramp.quaternion.setFromRotationMatrix(m);
    ramp.rotateX(0.22);
    scene.add(ramp);
    jumpRamps.push({ s, len: 10 });
  }

  trackItems = [];
  const boxGeo = new THREE.BoxGeometry(1.55, 1.55, 1.55);
  for (const frac of [0.14, 0.38, 0.66, 0.90]) {
    const s = frac * trackLength;
    const f = sampleTrackAt(s);
    for (const laneX of [-0.52, 0, 0.52]) {
      const cube = new THREE.Mesh(boxGeo, itemMat);
      const basePos = f.pos.clone().addScaledVector(f.right, laneX * ROAD_HALF_W).addScaledVector(f.up, 1.45);
      cube.position.copy(basePos);
      scene.add(cube);
      trackItems.push({ s, x: laneX, active: true, respawn: 0, mesh: cube, baseY: basePos.y });
    }
  }

  oilSlicks = [];
  const oilGeo = new THREE.CircleGeometry(2.1, 18);
  oilGeo.rotateX(-Math.PI / 2);
  for (const frac of [0.29, 0.61, 0.75]) {
    const s = frac * trackLength;
    const laneX = frac > 0.5 ? 0.58 : -0.58;
    const f = sampleTrackAt(s);
    const slick = new THREE.Mesh(oilGeo, oilMat);
    slick.position.copy(f.pos).addScaledVector(f.right, laneX * ROAD_HALF_W).addScaledVector(f.up, 0.09);
    scene.add(slick);
    oilSlicks.push({ s, x: laneX });
  }

  return ocean;
}

const oceanMesh = build3DCircuit();
const oceanBaseY = oceanMesh.position.y;

// ==================== REAL OPEN-SOURCE 3D CAR & SCENERY SHELLS ====================

const modelBank = {
  ferrari: null,
  raceCar: null,
  raceFuture: null,
  palm: null,
  pine: null,
  rockFast: null,
  cliff: null,
  rock: null,
  barrier: null,
};

function makeRacerVisualShell(bodyHex, isPlayer = false) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const modelSlot = new THREE.Group();
  bodyGroup.add(modelSlot);
  root.add(bodyGroup);

  // Twin Exhaust Turbo Flame Cones anchored behind rear bumper
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38e8ff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
  });
  const flameGeo = new THREE.ConeGeometry(0.18, 1.4, 10);
  flameGeo.rotateX(-Math.PI / 2);
  const flameL = new THREE.Mesh(flameGeo, flameMat);
  flameL.position.set(-0.42, 0.44, -2.55);
  flameL.visible = false;
  const flameR = flameL.clone();
  flameR.position.x = 0.42;
  bodyGroup.add(flameL, flameR);

  let shieldMesh = null;
  if (isPlayer) {
    shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.75, 22, 16),
      new THREE.MeshBasicMaterial({
        color: 0x38e8ff,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    shieldMesh.position.y = 1.0;
    shieldMesh.visible = false;
    root.add(shieldMesh);
  }

  scene.add(root);
  return {
    root,
    bodyGroup,
    modelSlot,
    bodyHex,
    isPlayer,
    wheels: [],
    frontPivots: [],
    flames: [flameL, flameR],
    flameMat,
    shieldMesh,
    attachedKind: null,
  };
}

function attachOpenSourceCarToVisual(visual, kind = 'ferrari') {
  if (kind === 'ferrari' && modelBank.ferrari) {
    while (visual.modelSlot.children.length > 0) visual.modelSlot.remove(visual.modelSlot.children[0]);
    visual.wheels = [];
    visual.frontPivots = [];
    // Three.js official Ferrari 458 Italia (MIT): nose faces -Z -> rotate Y Math.PI to face +Z forward!
    const car = fitModel(modelBank.ferrari, 4.45, { groundBottom: true, rotY: Math.PI });
    const paintMat = new THREE.MeshPhysicalMaterial({
      color: visual.bodyHex,
      metalness: 0.72,
      roughness: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      metalness: 0.25,
      roughness: 0.06,
      transparent: true,
      opacity: 0.52,
    });
    car.traverse((o) => {
      if (o.isMesh) {
        if (o.name === 'body' || o.material?.name === 'body') {
          o.material = paintMat;
        } else if (o.name === 'glass' || o.material?.name === 'glass') {
          o.material = glassMat;
        }
      }
      if (/^wheel_(fl|fr|rl|rr)$/i.test(o.name)) {
        visual.wheels.push(o);
      }
    });
    visual.modelSlot.add(car);
    visual.attachedKind = 'ferrari';
    return;
  }

  const resolvedKind = kind === 'raceFuture'
    ? (modelBank.raceFuture ? 'raceFuture' : 'raceCar')
    : (modelBank.raceCar ? 'raceCar' : 'raceFuture');
  const src = resolvedKind === 'raceFuture' ? modelBank.raceFuture : modelBank.raceCar;
  if (!src) return;

  while (visual.modelSlot.children.length > 0) visual.modelSlot.remove(visual.modelSlot.children[0]);
  visual.wheels = [];
  visual.frontPivots = [];
  // pmndrs/market-assets Kenney CC0 race car (nose faces +Z!)
  const car = fitModel(src, 4.25, { groundBottom: true, rotY: 0 });
  car.traverse((o) => {
    if (o.isMesh && /body/i.test(o.name) && o.material) {
      o.material = o.material.clone();
      if (o.material.color) o.material.color.setHex(visual.bodyHex);
      o.material.metalness = 0.48;
      o.material.roughness = 0.26;
    }
    if (/wheel_/i.test(o.name)) {
      visual.wheels.push(o);
    }
  });
  visual.modelSlot.add(car);
  visual.attachedKind = resolvedKind;
}

function populateOpenSourceScenery() {
  while (sceneryGroup.children.length > 0) sceneryGroup.remove(sceneryGroup.children[0]);

  // 1) Real Quaternius CC0 Palm Trees (ocean beach side) & Pine Trees (hillside) + Poly Haven Concrete Barriers
  if (modelBank.palm || modelBank.pine) {
    for (let s = 22; s < trackLength - 18; s += 24) {
      const f = sampleTrackAt(s);
      for (const side of [-1, 1]) {
        const src = side < 0 ? (modelBank.palm || modelBank.pine) : (modelBank.pine || modelBank.palm);
        if (!src) continue;
        const distOut = ROAD_HALF_W + 4.8 + (Math.sin(s * 0.27 + side) * 2.4 + 2.4);
        const pos = f.pos.clone().addScaledVector(f.right, side * distOut);
        const targetH = side < 0 ? 8.8 + (s % 4) * 0.8 : 9.4 + (s % 5) * 0.9;
        const tree = fitModel(src, targetH, { groundBottom: true, rotY: (s * 0.7 + side) % 6.28 });
        tree.position.set(pos.x, Math.max(0.4, pos.y - 0.5), pos.z);
        sceneryGroup.add(tree);
      }
      if (modelBank.barrier && Math.round(s) % 72 === 0) {
        const bp = f.pos.clone().addScaledVector(f.right, -(ROAD_HALF_W + 2.2));
        const bar = fitModel(modelBank.barrier, 3.2, { groundBottom: true });
        bar.position.copy(bp);
        bar.lookAt(bp.clone().add(f.right));
        sceneryGroup.add(bar);
      }
    }
  }

  // 2) Real Poly Haven CC0 Coastal Cliffs & Boulders framing the ocean horizon & island!
  const cliffSrc = modelBank.cliff || modelBank.rock;
  if (cliffSrc) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const dist = 360 + (i % 2) * 75;
      const cliff = fitModel(cliffSrc, 95 + (i % 3) * 32, { groundBottom: true, rotY: a * 1.7, castShadow: false });
      cliff.position.set(175 + Math.cos(a) * dist, -4, Math.sin(a) * dist);
      sceneryGroup.add(cliff);
    }
  }
  const rockSrc = modelBank.rock || modelBank.rockFast;
  if (rockSrc) {
    const isPhRock = !!modelBank.rock;
    for (let i = 0; i < 10; i++) {
      const s = (i / 10) * trackLength + 38;
      const f = sampleTrackAt(s);
      const side = i % 3 === 0 ? 1 : -1;
      const rp = f.pos.clone().addScaledVector(f.right, side * (ROAD_HALF_W + 14 + (i % 3) * 4));
      const rock = fitModel(rockSrc, (isPhRock ? 7.5 : 4.2) + (i % 3) * (isPhRock ? 3.2 : 1.5), { groundBottom: true, rotY: i * 1.1, castShadow: false });
      if (!isPhRock) {
        rock.traverse((o) => {
          if (o.isMesh && o.material) {
            o.material = o.material.clone();
            if (o.material.color) o.material.color.setHex(0xb8a484);
          }
        });
      }
      rock.position.set(rp.x, Math.max(-0.4, rp.y - 1.4), rp.z);
      sceneryGroup.add(rock);
    }
  }
}

const playerVisual = makeRacerVisualShell(0xe11d48, true);

function refreshAllCarVisuals() {
  if (modelBank.ferrari) {
    if (playerVisual.attachedKind !== 'ferrari') attachOpenSourceCarToVisual(playerVisual, 'ferrari');
  } else if (!playerVisual.attachedKind && (modelBank.raceFuture || modelBank.raceCar)) {
    attachOpenSourceCarToVisual(playerVisual, modelBank.raceFuture ? 'raceFuture' : 'raceCar');
  }
  aiKarts.forEach((ai, idx) => {
    if (!ai.visual) return;
    const pref = modelBank.ferrari
      ? (idx % 2 === 0 ? 'ferrari' : (modelBank.raceFuture ? 'raceFuture' : 'ferrari'))
      : (idx % 2 === 0 ? (modelBank.raceCar ? 'raceCar' : 'raceFuture') : (modelBank.raceFuture ? 'raceFuture' : 'raceCar'));
    if (ai.visual.attachedKind !== pref) {
      attachOpenSourceCarToVisual(ai.visual, pref);
    }
  });
  if (kartLoading && playerVisual.attachedKind) {
    kartLoading.hidden = true;
  }
}

// Stream all open-source 3D GLB/glTF models & Poly Haven HDRI/PBR textures in staged priority order!
async function loadOpenSourceAssets() {
  const loadGltf = (url) => gltfLoader.loadAsync(url).then((g) => g.scene).catch((e) => { console.warn('3D load fail:', url, e); return null; });
  const loadTex = (url, repX, repY, srgb) => texLoader.loadAsync(url).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }).catch(() => null);

  // Stage 0: Instant local same-origin CC0 Kenney 3D race cars (<60ms via local Apache-2.0 Draco WASM — ZERO invisible cars!)
  await Promise.all([
    loadGltf(`${LOCAL_CAR_DIR}/race-car.gltf`).then((s) => { modelBank.raceCar = s; refreshAllCarVisuals(); }),
    loadGltf(`${LOCAL_CAR_DIR}/race-future.gltf`).then((s) => { modelBank.raceFuture = s; refreshAllCarVisuals(); }),
  ]);

  // Stage 1: Ferrari 458 Italia (MIT supercar upgrade!) + Quaternius CC0 Palm/Pine/Rock + Poly Haven HDRI Sky!
  await Promise.all([
    loadGltf(FERRARI_URL).then((s) => { modelBank.ferrari = s; refreshAllCarVisuals(); }),
    loadGltf(`${QUAT_CDN}/nature_pack/PalmTree_1.glb`).then((s) => { modelBank.palm = s; populateOpenSourceScenery(); }),
    loadGltf(`${QUAT_CDN}/nature_pack/PineTree_1.glb`).then((s) => { modelBank.pine = s; populateOpenSourceScenery(); }),
    loadGltf(`${QUAT_CDN}/nature_pack/Rock_1.glb`).then((s) => { modelBank.rockFast = s; populateOpenSourceScenery(); }),
    new HDRLoader()
      .setCrossOrigin('anonymous')
      .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr`)
      .then((hdrTex) => {
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        scene.environment = pmrem.fromEquirectangular(hdrTex).texture;
        scene.background = hdrTex;
        scene.backgroundBlurriness = 0.015;
        scene.backgroundIntensity = 1.08;
      })
      .catch(() => {}),
  ]);

  // Stage 2 (after Stage 1 completes, so it never starves car downloads!): Poly Haven CC0 Cliffs, Rocks, Barriers & PBR Maps
  Promise.all([
    loadGltf(`${PH_CDN}/Models/gltf/1k/coastal_cliff_01/coastal_cliff_01_1k.gltf`).then((s) => { modelBank.cliff = s; populateOpenSourceScenery(); }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/coast_rocks_01/coast_rocks_01_1k.gltf`).then((s) => { modelBank.rock = s; populateOpenSourceScenery(); }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/concrete_road_barrier/concrete_road_barrier_1k.gltf`).then((s) => { modelBank.barrier = s; populateOpenSourceScenery(); }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/coast_sand_01/coast_sand_01_diff_1k.jpg`, 4, 30, true).then((t) => { if (t) { sandMat.map = t; sandMat.color.setHex(0xffffff); sandMat.needsUpdate = true; } }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/coast_sand_01/coast_sand_01_nor_gl_1k.jpg`, 4, 30, false).then((t) => { if (t) { sandMat.normalMap = t; sandMat.needsUpdate = true; } }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/hangar_concrete_floor/hangar_concrete_floor_nor_gl_1k.jpg`, 1, 2, false).then((t) => { if (t) { roadMat.normalMap = t; roadMat.normalScale = new THREE.Vector2(0.7, 0.7); roadMat.needsUpdate = true; } }),
  ]);
}
loadOpenSourceAssets();

const sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.42);
const smokeGeo = new THREE.DodecahedronGeometry(0.28, 0);

function spawn3DParticle(pos, vel, colorHex, size = 1, life = 0.32, isSmoke = false) {
  const mat = isSmoke
    ? new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.95, transparent: true, opacity: 0.55 })
    : new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending });
  const mesh = new THREE.Mesh(isSmoke ? smokeGeo : sparkGeo, mat);
  mesh.position.copy(pos);
  mesh.scale.setScalar(size);
  scene.add(mesh);
  particles3d.push({ mesh, mat, vx: vel.x, vy: vel.y, vz: vel.z, life, maxLife: life, isSmoke });
  if (particles3d.length > 75) {
    const old = particles3d.shift();
    scene.remove(old.mesh);
    old.mat.dispose();
  }
}

// ==================== GAMEPLAY LOGIC & CONTROLS ====================

window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space' && mode === 'racing') e.preventDefault();
  if (e.code === 'KeyE' && mode === 'racing') useItem();
  if ((e.code === 'KeyW' || e.code === 'ArrowUp') && mode === 'racing' && player.y > 0.65 && !player.trickDone) {
    triggerAirTrick();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

document.querySelectorAll('#cc-chips .vs-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('#cc-chips .vs-chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    selectedCC = Number(chip.dataset.cc) || 150;
    shell.sfx.tone({ freq: 440 + selectedCC, duration: 0.08, gain: 0.1 });
  });
});

btnStart.addEventListener('click', () => {
  shell.sfx.ensure();
  startRace();
});
btnReplay.addEventListener('click', () => startRace());
btnMenu.addEventListener('click', () => {
  mode = 'menu';
  hudLeft.hidden = true;
  hudItemBox.hidden = true;
  hudWheelBox.hidden = true;
  resultOverlay.hidden = true;
  startOverlay.hidden = false;
});

function createAiKarts() {
  for (const old of aiKarts) {
    if (old.visual) scene.remove(old.visual.root);
  }
  const roster = [
    { name: 'COBALT-GT', body: 0x2563eb, css: '#3b82f6', lane: -0.46, pace: 0.99 },
    { name: 'SOLAR-458', body: 0xf59e0b, css: '#f59e0b', lane: 0.46, pace: 0.96 },
    { name: 'EMERALD-R', body: 0x16a34a, css: '#22c55e', lane: -0.25, pace: 0.93 },
    { name: 'CARBON-X', body: 0x334155, css: '#64748b', lane: 0.25, pace: 0.90 },
    { name: 'ROSSO-V8', body: 0xdc2626, css: '#ef4444', lane: 0.0, pace: 0.87 },
  ];
  const list = roster.map((r, idx) => ({
    ...r,
    s: (idx + 1) * 7.2,
    totalDist: (idx + 1) * 7.2,
    x: r.lane,
    targetX: r.lane,
    speed: 0,
    wheelSpin: 0,
    wobblePhase: Math.random() * Math.PI * 2,
    finishTime: null,
    visual: makeRacerVisualShell(r.body, false),
  }));
  return list;
}

aiKarts = createAiKarts();
refreshAllCarVisuals();

function startRace() {
  mode = 'countdown';
  countdown = 3.2;
  lastCountBeep = 4;
  raceTime = 0;
  callouts = [];

  for (const box of trackItems) {
    box.active = true;
    box.respawn = 0;
    box.mesh.visible = true;
  }

  Object.assign(player, {
    s: 0,
    x: 0,
    y: 0,
    vy: 0,
    speed: 0,
    steer: 0,
    lap: 1,
    totalDist: 0,
    drifting: false,
    driftDir: 0,
    driftCharge: 0,
    boostTime: 0,
    boostPower: 0,
    shieldTime: 0,
    item: null,
    itemRollTime: 0,
    trickDone: false,
    trickSpin: 0,
    hitCooldown: 0,
    spinOut: 0,
    finishTime: null,
  });

  aiKarts = createAiKarts();
  refreshAllCarVisuals();

  startOverlay.hidden = true;
  resultOverlay.hidden = true;
  hudLeft.hidden = false;
  hudItemBox.hidden = false;
  hudWheelBox.hidden = false;
  updateItemHud();
}

function addCallout(text, color = '#fde047', scale = 1) {
  callouts.push({ text, color, scale, life: 1.25, maxLife: 1.25 });
}

function updateItemHud() {
  if (player.itemRollTime > 0) {
    const flip = Math.floor(totalTime * 16) % 2 === 0;
    hudItemIcon.textContent = flip ? '🍄' : '🛡️';
    hudItemName.textContent = '抽取道具中…';
  } else if (player.item === 'mushroom') {
    hudItemIcon.textContent = '🍄';
    hudItemName.textContent = '冲刺蘑菇 · 按侧键/E 发射';
  } else if (player.item === 'shield') {
    hudItemIcon.textContent = '🛡️';
    hudItemName.textContent = '星光护盾 · 按侧键/E 激活';
  } else {
    hudItemIcon.textContent = '—';
    hudItemName.textContent = '穿过前方 ？道具箱拾取';
  }
}

function useItem() {
  if (!player.item || player.itemRollTime > 0) return;
  if (player.item === 'mushroom') {
    player.boostTime = Math.max(player.boostTime, 2.0);
    player.boostPower = Math.max(player.boostPower, 25);
    shell.sfx.whoosh(1.45);
    shell.sfx.chime(7);
    shakeAmt = 0.35;
    addCallout('🍄 TURBO MUSHROOM!', '#fb7185', 1.15);
  } else if (player.item === 'shield') {
    player.shieldTime = 5.5;
    player.boostTime = Math.max(player.boostTime, 1.15);
    player.boostPower = Math.max(player.boostPower, 13);
    shell.sfx.chime(9);
    shell.sfx.tone({ freq: 520, endFreq: 1040, duration: 0.25, type: 'triangle', gain: 0.16 });
    addCallout('🛡️ STAR SHIELD ON!', '#38bdf8', 1.15);
  }
  player.item = null;
  updateItemHud();
}

function triggerAirTrick() {
  if (player.trickDone || player.y <= 0.65) return;
  player.trickDone = true;
  player.trickSpin = Math.PI * 2;
  player.vy += 4.2;
  shell.sfx.chime(10);
  shell.sfx.whoosh(1.5);
  addCallout('⚡ TRICK BOOST! 空中 360° 特技!', '#fde047', 1.25);
}

function formatRaceTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function getRankings() {
  const all = [
    { name: 'YOU (玩家)', isPlayer: true, dist: player.totalDist, finishTime: player.finishTime, color: '#ec4899' },
    ...aiKarts.map((ai) => ({ name: ai.name, isPlayer: false, dist: ai.totalDist, finishTime: ai.finishTime, color: ai.css })),
  ];
  all.sort((a, b) => {
    if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
    if (a.finishTime !== null) return -1;
    if (b.finishTime !== null) return 1;
    return b.dist - a.dist;
  });
  return all;
}

function finishRace() {
  mode = 'finished';
  player.finishTime = raceTime;
  shell.sfx.fanfare();
  const ranks = getRankings();
  const pRank = ranks.findIndex((r) => r.isPlayer) + 1;
  const titles = ['🏆 海岸冠军！', '🥈 亚军冲线！', '🥉 季军领奖台！', '第 4 名完赛', '第 5 名完赛', '第 6 名完赛'];
  resKicker.textContent = `${selectedCC}cc 3D GRAND PRIX · ${formatRaceTime(raceTime)}`;
  resTitle.textContent = titles[Math.min(5, pRank - 1)];
  resSub.textContent = pRank === 1
    ? '漂移氮气与空中特技完美衔接，驾驶 3D 超跑称霸海岸公路！'
    : '多利用弯道漂移三级火花、加速带与跳台特技反超夺冠！';

  standingsList.innerHTML = ranks.map((r, i) => `
    <div class="standing-row${r.isPlayer ? ' player' : ''}">
      <span>#${i + 1} · <span style="color:${r.color}">●</span> ${r.name}</span>
      <strong>${r.finishTime !== null ? formatRaceTime(r.finishTime) : `+${Math.max(0.2, (player.totalDist - r.dist) / 55).toFixed(1)}s`}</strong>
    </div>
  `).join('');
  resultOverlay.hidden = false;
}

function wrappedDelta(a, b) {
  let d = a - b;
  if (d > trackLength * 0.5) d -= trackLength;
  if (d < -trackLength * 0.5) d += trackLength;
  return d;
}

function placeVisualOnTrack(visual, s, laneX, heightY, yawExtra = 0, rollExtra = 0, pitchExtra = 0, steerAmt = 0, wheelSpin = 0) {
  const f = sampleTrackAt(s);
  const worldPos = f.pos.clone().addScaledVector(f.right, laneX * ROAD_HALF_W).addScaledVector(f.up, heightY);
  visual.root.position.copy(worldPos);
  // Proper right-handed basis (det = +1): X = left (-right), Y = up, Z = forward (+tan)
  const left = f.right.clone().negate();
  const m = new THREE.Matrix4().makeBasis(left, f.up, f.tan);
  visual.root.quaternion.setFromRotationMatrix(m);
  visual.bodyGroup.rotation.set(pitchExtra, yawExtra, rollExtra);
  const spinDir = visual.attachedKind === 'ferrari' ? -1 : 1;
  for (const w of visual.wheels) w.rotation.x = wheelSpin * spinDir;
  return { worldPos, f };
}

// ==================== MAIN SIMULATION & 3D RENDER LOOP ====================

function stepSimulation(dt) {
  totalTime += dt;
  shakeAmt = Math.max(0, shakeAmt - dt * 1.4);
  oceanMesh.position.y = oceanBaseY + Math.sin(totalTime * 1.4) * 0.16;

  for (const box of trackItems) {
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) {
        box.active = true;
        box.mesh.visible = true;
      }
    } else {
      box.mesh.rotation.y += dt * 2.2;
      box.mesh.rotation.x = Math.sin(totalTime * 2 + box.s) * 0.25;
      box.mesh.position.y = box.baseY + Math.sin(totalTime * 3.2 + box.s) * 0.25;
    }
  }

  for (let i = particles3d.length - 1; i >= 0; i--) {
    const p = particles3d[i];
    p.life -= dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    if (p.isSmoke) p.mesh.scale.multiplyScalar(1 + dt * 2.4);
    p.mat.opacity = Math.max(0, (p.life / p.maxLife) * (p.isSmoke ? 0.5 : 0.95));
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mat.dispose();
      particles3d.splice(i, 1);
    }
  }

  for (let i = callouts.length - 1; i >= 0; i--) {
    callouts[i].life -= dt;
    if (callouts[i].life <= 0) callouts.splice(i, 1);
  }

  if (mode === 'menu') {
    player.s = (player.s + 32 * dt) % trackLength;
    player.x = Math.sin(totalTime * 0.65) * 0.35;
    player.wheelSpin += dt * 24;
    const { worldPos, f } = placeVisualOnTrack(playerVisual, player.s, player.x, 0, 0, -Math.cos(totalTime * 0.65) * 0.06, 0, 0, player.wheelSpin);
    for (const ai of aiKarts) {
      ai.s = (ai.s + 30 * dt) % trackLength;
      ai.wheelSpin += dt * 22;
      placeVisualOnTrack(ai.visual, ai.s, ai.x, 0, 0, 0, 0, 0, ai.wheelSpin);
    }
    const camPos = worldPos.clone().addScaledVector(f.tan, -10.2).addScaledVector(f.up, 4.3).addScaledVector(f.right, Math.sin(totalTime * 0.4) * 2.2);
    camera.position.lerp(camPos, Math.min(1, dt * 6));
    camera.lookAt(worldPos.clone().addScaledVector(f.tan, 15).addScaledVector(f.up, 1.3));
    return;
  }

  if (mode === 'countdown') {
    countdown -= dt;
    const ceilC = Math.ceil(countdown);
    if (ceilC < lastCountBeep && ceilC >= 1) {
      lastCountBeep = ceilC;
      shell.sfx.tone({ freq: 520, duration: 0.14, type: 'triangle', gain: 0.18 });
    }
    const { worldPos, f } = placeVisualOnTrack(playerVisual, player.s, player.x, 0, 0, 0, 0, 0, 0);
    for (const ai of aiKarts) placeVisualOnTrack(ai.visual, ai.s, ai.x, 0, 0, 0, 0, 0, 0);
    const camPos = worldPos.clone().addScaledVector(f.tan, -8.8).addScaledVector(f.up, 3.65);
    camera.position.lerp(camPos, Math.min(1, dt * 10));
    camera.lookAt(worldPos.clone().addScaledVector(f.tan, 16).addScaledVector(f.up, 1.1));
    if (countdown <= 0) {
      mode = 'racing';
      shell.sfx.tone({ freq: 920, endFreq: 1180, duration: 0.28, type: 'sawtooth', gain: 0.18 });
      addCallout('GO!! 极速发车!', '#34f5a8', 1.35);
    }
    return;
  }

  const maxSpeed = CC_SPEED[selectedCC] || 68;

  let rawSteer = 0;
  let kbSteer = false;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) { rawSteer -= 1; kbSteer = true; }
  if (keys.has('ArrowRight') || keys.has('KeyD')) { rawSteer += 1; kbSteer = true; }
  if (!kbSteer && imuActive) {
    const dz = 0.05;
    const r = Math.abs(imuRoll) < dz ? 0 : (imuRoll - Math.sign(imuRoll) * dz) / (1 - dz);
    rawSteer = Math.max(-1, Math.min(1, r * 1.55));
  }
  player.steer += (rawSteer - player.steer) * (1 - Math.exp(-12 * dt));

  if (mode === 'finished') {
    player.speed += (maxSpeed * 0.55 - player.speed) * dt * 2;
    player.s = (player.s + player.speed * dt) % trackLength;
    player.x *= Math.exp(-3 * dt);
    player.wheelSpin += player.speed * dt * 1.4;
    const { worldPos, f } = placeVisualOnTrack(playerVisual, player.s, player.x, 0, 0, 0, 0, 0, player.wheelSpin);
    camera.position.lerp(worldPos.clone().addScaledVector(f.tan, -10).addScaledVector(f.up, 4.2), Math.min(1, dt * 6));
    camera.lookAt(worldPos.clone().addScaledVector(f.tan, 14).addScaledVector(f.up, 1.3));
    return;
  }

  raceTime += dt;
  player.boostTime = Math.max(0, player.boostTime - dt);
  player.shieldTime = Math.max(0, player.shieldTime - dt);
  player.hitCooldown = Math.max(0, player.hitCooldown - dt);
  player.spinOut = Math.max(0, player.spinOut - dt * 5.2);

  if (player.itemRollTime > 0) {
    player.itemRollTime -= dt;
    if (player.itemRollTime <= 0) {
      player.item = Math.random() < 0.58 ? 'mushroom' : 'shield';
      shell.sfx.chime(6);
    }
    updateItemHud();
  }

  const braking = keys.has('KeyS') || keys.has('ArrowDown');
  const offRoad = Math.abs(player.x) > 1.05 && player.y <= 0.15 && player.shieldTime <= 0 && player.boostTime <= 0;
  const targetMax = (player.boostTime > 0 ? maxSpeed + player.boostPower : maxSpeed) * (offRoad ? 0.58 : 1);

  if (braking) {
    player.speed = Math.max(0, player.speed - 52 * dt);
  } else if (player.speed < targetMax) {
    const accel = player.boostTime > 0 ? 78 : 29;
    player.speed = Math.min(targetMax, player.speed + accel * dt);
  } else {
    player.speed += (targetMax - player.speed) * Math.min(1, dt * 3.8);
  }

  const driftHeld = imuDrift || keys.has('Space');
  if (driftHeld && player.y <= 0.15 && player.speed > maxSpeed * 0.42) {
    if (!player.drifting && Math.abs(player.steer) > 0.15) {
      player.drifting = true;
      player.driftDir = Math.sign(player.steer);
      player.driftCharge = 0;
      shell.sfx.tone({ freq: 240, endFreq: 380, duration: 0.08, type: 'triangle', gain: 0.1 });
    }
    if (player.drifting) {
      const chargeRate = 0.78 + Math.abs(player.steer) * 0.8;
      const prevLv = Math.floor(player.driftCharge);
      player.driftCharge = Math.min(3.0, player.driftCharge + chargeRate * dt);
      const newLv = Math.floor(player.driftCharge);
      if (newLv > prevLv && newLv >= 1) shell.sfx.chime(newLv * 2 + 2);
    }
  } else if (player.drifting) {
    const lv = Math.floor(player.driftCharge);
    if (lv >= 1) {
      player.boostTime = Math.max(player.boostTime, 0.65 + lv * 0.48);
      player.boostPower = Math.max(player.boostPower, 10 + lv * 6.5);
      shell.sfx.whoosh(1.1 + lv * 0.22);
      shakeAmt = 0.14 + lv * 0.08;
      const labels = ['', 'MINI-TURBO!', 'SUPER-TURBO!!', 'ULTRA-TURBO!!!'];
      const colors = ['', '#38bdf8', '#facc15', '#f472b6'];
      addCallout(labels[lv], colors[lv], 0.95 + lv * 0.15);
    }
    player.drifting = false;
    player.driftDir = 0;
    player.driftCharge = 0;
  }

  const prevS = player.s;
  const ds = player.speed * dt;
  player.s = (player.s + ds) % trackLength;
  player.totalDist += ds;
  player.wheelSpin += ds * 1.65;

  if (player.s < prevS) {
    player.lap++;
    if (player.lap > TOTAL_LAPS) {
      finishRace();
      return;
    }
    shell.sfx.chime(player.lap * 3);
    addCallout(player.lap === TOTAL_LAPS ? '🔥 FINAL LAP!' : `LAP ${player.lap} / ${TOTAL_LAPS}`, '#fde047', 1.25);
  }

  const fNow = sampleTrackAt(player.s);
  const fAhead = sampleTrackAt(player.s + 14);
  const curveSigned = fAhead.tan.clone().sub(fNow.tan).dot(fNow.right);
  const speedRatio = player.speed / maxSpeed;
  const driftBonus = player.drifting ? player.driftDir * 0.55 : 0;
  const steerForce = (player.steer * 1.85 + driftBonus) * Math.min(1.15, speedRatio + 0.25);
  player.x += (steerForce - curveSigned * 3.6 * speedRatio * speedRatio) * dt;
  player.x = Math.max(-1.42, Math.min(1.42, player.x));

  if (player.y > 0 || player.vy > 0) {
    player.vy -= 26 * dt;
    player.y += player.vy * dt;
    if (player.trickSpin > 0) player.trickSpin = Math.max(0, player.trickSpin - dt * 11.5);
    if (imuTrickSpike && !player.trickDone && player.y > 0.65) {
      imuTrickSpike = false;
      triggerAirTrick();
    }
    if (player.y <= 0) {
      player.y = 0;
      player.vy = 0;
      if (player.trickDone) {
        player.boostTime = Math.max(player.boostTime, 1.65);
        player.boostPower = Math.max(player.boostPower, 22);
        shell.sfx.whoosh(1.45);
        shakeAmt = 0.24;
        addCallout('🚀 LANDING BOOST!', '#34f5a8', 1.15);
      } else {
        shell.sfx.hit(0.45);
      }
      player.trickDone = false;
      player.trickSpin = 0;
    }
  } else {
    imuTrickSpike = false;
    for (const r of jumpRamps) {
      if (Math.abs(wrappedDelta(player.s, r.s)) < r.len * 0.45 && Math.abs(player.x) < 0.82 && player.speed > 28) {
        player.vy = 11.8;
        player.y = 0.25;
        player.trickDone = false;
        shell.sfx.tone({ freq: 280, endFreq: 720, duration: 0.22, type: 'triangle', gain: 0.18 });
        addCallout('飞跃跳台！上甩 / 按 W 特技！', '#38bdf8', 0.95);
        break;
      }
    }
    for (const b of boostPads) {
      if (Math.abs(wrappedDelta(player.s, b.s)) < b.len * 0.45 && Math.abs(player.x - b.x) < 0.28) {
        if (player.boostTime < 0.5) {
          shell.sfx.whoosh(1.3);
          shell.sfx.chime(5);
          addCallout('⚡ BOOST PAD!', '#38bdf8', 1.0);
        }
        player.boostTime = Math.max(player.boostTime, 1.1);
        player.boostPower = Math.max(player.boostPower, 19);
        shakeAmt = Math.max(shakeAmt, 0.16);
      }
    }
    for (const o of oilSlicks) {
      if (player.shieldTime <= 0 && player.hitCooldown <= 0 && Math.abs(wrappedDelta(player.s, o.s)) < 2.2 && Math.abs(player.x - o.x) < 0.24) {
        player.hitCooldown = 1.2;
        player.speed *= 0.62;
        player.spinOut = Math.PI * 2;
        shell.sfx.fail();
        shakeAmt = 0.28;
        addCallout('🛢️ 打滑油渍！', '#fbbf24', 1.0);
      }
    }
  }

  if (player.y < 3.2) {
    for (const box of trackItems) {
      if (box.active && Math.abs(wrappedDelta(player.s, box.s)) < 2.5 && Math.abs(player.x - box.x) < 0.24) {
        box.active = false;
        box.respawn = 6.5;
        box.mesh.visible = false;
        shell.sfx.clang();
        if (!player.item && player.itemRollTime <= 0) {
          player.itemRollTime = 0.72;
          updateItemHud();
        } else {
          player.boostTime = Math.max(player.boostTime, 0.55);
          player.boostPower = Math.max(player.boostPower, 10);
        }
      }
    }
  }

  const driftYaw = player.drifting ? -player.driftDir * 0.26 : 0;
  const bankRoll = -player.steer * 0.09 - (player.drifting ? player.driftDir * 0.08 : 0);
  const { worldPos: pPos, f: pFrame } = placeVisualOnTrack(
    playerVisual,
    player.s,
    player.x,
    player.y,
    driftYaw + player.spinOut,
    bankRoll + player.trickSpin,
    player.y > 0 ? Math.max(-0.35, Math.min(0.35, -player.vy * 0.025)) : 0,
    player.steer,
    player.wheelSpin
  );

  const flameOn = player.boostTime > 0 || (player.drifting && player.driftCharge >= 1);
  playerVisual.flameMat.color.setHex(
    player.boostTime > 0 ? 0x38e8ff : player.driftCharge >= 3 ? 0xf472b6 : player.driftCharge >= 2 ? 0xfacc15 : 0x38bdf8
  );
  for (const fl of playerVisual.flames) {
    fl.visible = flameOn;
    if (flameOn) fl.scale.set(1, 0.8 + Math.random() * 0.75, 1);
  }
  if (playerVisual.shieldMesh) {
    playerVisual.shieldMesh.visible = player.shieldTime > 0;
    if (player.shieldTime > 0) playerVisual.shieldMesh.rotation.y += dt * 3;
  }

  if (player.drifting && player.driftCharge > 0.15 && player.y <= 0.15 && Math.random() < 0.7) {
    const col = player.driftCharge >= 3 ? 0xf472b6 : player.driftCharge >= 2 ? 0xfacc15 : 0x38e8ff;
    const spPos = pPos.clone().addScaledVector(pFrame.tan, -1.6).addScaledVector(pFrame.right, -player.driftDir * 1.1).addScaledVector(pFrame.up, 0.3);
    const spVel = pFrame.tan.clone().multiplyScalar(-12).addScaledVector(pFrame.right, -player.driftDir * (5 + Math.random() * 6)).addScaledVector(pFrame.up, 2.5 + Math.random() * 3.5);
    spawn3DParticle(spPos, spVel, col, 1.0, 0.28, false);
  } else if (offRoad && player.speed > 14 && Math.random() < 0.45) {
    const dPos = pPos.clone().addScaledVector(pFrame.tan, -1.7).addScaledVector(pFrame.up, 0.3);
    spawn3DParticle(dPos, new THREE.Vector3(0, 2.2, 0), 0xd9a86c, 1.2, 0.35, true);
  }

  const totalTrackGoal = trackLength * TOTAL_LAPS;
  for (const ai of aiKarts) {
    const gap = player.totalDist - ai.totalDist;
    const rubber = Math.max(-0.11, Math.min(0.11, gap / 160));
    const aiTarget = maxSpeed * (ai.pace + rubber);
    ai.speed += (aiTarget - ai.speed) * Math.min(1, dt * 2.6);

    const stepS = ai.speed * dt;
    ai.s = (ai.s + stepS) % trackLength;
    ai.totalDist += stepS;
    ai.wheelSpin += stepS * 1.65;

    if (ai.finishTime === null && ai.totalDist >= totalTrackGoal) ai.finishTime = raceTime;
    const wantX = ai.targetX + Math.sin(totalTime * 0.85 + ai.wobblePhase) * 0.26;
    const prevX = ai.x;
    ai.x += (wantX - ai.x) * dt * 2.2;
    ai.x = Math.max(-0.82, Math.min(0.82, ai.x));
    const aiSteer = Math.max(-1, Math.min(1, (ai.x - prevX) * 14));

    placeVisualOnTrack(ai.visual, ai.s, ai.x, 0, 0, -aiSteer * 0.08, 0, aiSteer, ai.wheelSpin);

    const relS = wrappedDelta(ai.s, player.s);
    if (Math.abs(relS) < 4.2 && Math.abs(ai.x - player.x) < 0.26 && player.y < 1.8 && player.hitCooldown <= 0) {
      player.hitCooldown = 0.45;
      if (player.shieldTime > 0 || player.boostTime > 0) {
        ai.speed *= 0.65;
        ai.x += Math.sign(ai.x - player.x || 1) * 0.35;
        shell.sfx.clang();
        shakeAmt = 0.2;
        addCallout('💥 BUMP!', '#38bdf8', 0.95);
      } else {
        player.speed *= 0.8;
        player.x += Math.sign(player.x - ai.x || 1) * 0.2;
        shell.sfx.hit(0.7);
        shakeAmt = 0.22;
      }
    }
  }

  const targetFov = player.boostTime > 0 ? 74 : 62 + speedRatio * 5;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 7);
  camera.updateProjectionMatrix();

  const shX = (Math.random() - 0.5) * shakeAmt;
  const shY = (Math.random() - 0.5) * shakeAmt;
  const camTargetPos = pPos.clone()
    .addScaledVector(pFrame.tan, -8.5 - (player.boostTime > 0 ? 1.2 : 0))
    .addScaledVector(pFrame.up, 3.45 + player.y * 0.25)
    .addScaledVector(pFrame.right, player.steer * 0.85 + shX);
  camTargetPos.y += shY;
  camera.position.lerp(camTargetPos, Math.min(1, dt * 11));
  camera.lookAt(
    pPos.clone()
      .addScaledVector(pFrame.tan, 16)
      .addScaledVector(pFrame.up, 1.2)
      .addScaledVector(pFrame.right, player.steer * 1.4)
  );

  sunLight.position.set(pPos.x + 65, pPos.y + 95, pPos.z + 55);
  sunLight.target.position.copy(pPos);

  const ranks = getRankings();
  const pos = ranks.findIndex((r) => r.isPlayer) + 1;
  const sufs = ['ST', 'ND', 'RD', 'TH', 'TH', 'TH'];
  hudPos.textContent = String(pos);
  hudPosSuf.textContent = sufs[pos - 1] || 'TH';
  hudLap.textContent = `${Math.min(TOTAL_LAPS, player.lap)} / ${TOTAL_LAPS}`;
  hudTime.textContent = formatRaceTime(raceTime);
  hudSpeed.textContent = `${Math.round((player.speed / maxSpeed) * 215)} km/h`;

  wheelSvg.style.transform = `rotate(${(player.steer * 72).toFixed(1)}deg)`;
  hudDriftFill.style.width = `${Math.min(100, (player.driftCharge / 3) * 100).toFixed(0)}%`;
  if (player.drifting) {
    const lv = Math.floor(player.driftCharge);
    hudDriftLabel.textContent = lv >= 3 ? '🔥 ULTRA 涡轮就绪！松键喷射' : lv === 2 ? '⚡ SUPER 火花蓄力中…' : lv === 1 ? '💙 MINI 涡轮蓄力中…' : '漂移切弯中…';
  } else if (player.boostTime > 0) {
    hudDriftLabel.textContent = '🚀 氮气加速喷射中！';
  } else {
    hudDriftLabel.textContent = '按住 语音键 / Space 漂移蓄力';
  }
}

// ==================== 2D OVERLAY: MINIMAP, COUNTDOWN, SPEED LINES & CALLOUTS ====================

function renderHudOverlay() {
  hctx.clearRect(0, 0, viewW, viewH);

  if (mode === 'racing' && player.boostTime > 0) {
    hctx.save();
    hctx.strokeStyle = 'rgba(56, 232, 255, 0.34)';
    hctx.lineWidth = 2.4;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + totalTime * 3.5;
      const r0 = Math.min(viewW, viewH) * 0.36;
      const r1 = Math.max(viewW, viewH) * 0.75;
      hctx.beginPath();
      hctx.moveTo(viewW * 0.5 + Math.cos(a) * r0, viewH * 0.5 + Math.sin(a) * r0);
      hctx.lineTo(viewW * 0.5 + Math.cos(a) * r1, viewH * 0.5 + Math.sin(a) * r1);
      hctx.stroke();
    }
    hctx.restore();
  }

  if (mode === 'racing' || mode === 'countdown') {
    const mapSize = 136;
    const mx = viewW - mapSize - 18;
    const my = 68;
    hctx.save();
    hctx.fillStyle = 'rgba(8, 15, 28, 0.72)';
    hctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    hctx.lineWidth = 1.5;
    hctx.beginPath();
    hctx.roundRect(mx, my, mapSize, mapSize, 16);
    hctx.fill();
    hctx.stroke();

    const cx = mx + mapSize * 0.5;
    const cy = my + mapSize * 0.5;
    const sc = mapSize * 0.74;

    hctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
    hctx.lineWidth = 5;
    hctx.lineJoin = 'round';
    hctx.beginPath();
    miniMapPts.forEach((pt, i) => {
      const px = cx + pt.x * sc;
      const py = cy + pt.y * sc;
      if (i === 0) hctx.moveTo(px, py);
      else hctx.lineTo(px, py);
    });
    hctx.closePath();
    hctx.stroke();

    const plotDot = (s, color, r) => {
      const idx = Math.floor((((s % trackLength) + trackLength) % trackLength) / trackLength * miniMapPts.length) % miniMapPts.length;
      const pt = miniMapPts[idx];
      hctx.fillStyle = color;
      hctx.beginPath();
      hctx.arc(cx + pt.x * sc, cy + pt.y * sc, r, 0, Math.PI * 2);
      hctx.fill();
    };
    for (const ai of aiKarts) plotDot(ai.s, ai.css, 3.6);
    plotDot(player.s, '#ec4899', 5.8);
    hctx.restore();
  }

  if (mode === 'countdown') {
    const n = Math.max(1, Math.ceil(countdown));
    const pop = 1 + (countdown - Math.floor(countdown)) * 0.35;
    hctx.save();
    hctx.translate(viewW * 0.5, viewH * 0.38);
    hctx.scale(pop, pop);
    hctx.font = '900 108px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.textBaseline = 'middle';
    hctx.fillStyle = n === 1 ? '#34f5a8' : n === 2 ? '#fde047' : '#f87171';
    hctx.strokeStyle = '#0f172a';
    hctx.lineWidth = 10;
    hctx.strokeText(String(n), 0, 0);
    hctx.fillText(String(n), 0, 0);
    hctx.restore();
  }

  for (const c of callouts) {
    const t = 1 - c.life / c.maxLife;
    hctx.save();
    hctx.globalAlpha = Math.max(0, 1 - t * t);
    hctx.translate(viewW * 0.5, viewH * 0.27 - t * 38);
    hctx.scale(c.scale, c.scale);
    hctx.font = '900 32px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.strokeStyle = 'rgba(9, 13, 22, 0.9)';
    hctx.lineWidth = 7;
    hctx.strokeText(c.text, 0, 0);
    hctx.fillStyle = c.color;
    hctx.fillText(c.text, 0, 0);
    hctx.restore();
  }
}

let lastNow = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;
  stepSimulation(dt);
  renderer.render(scene, camera);
  renderHudOverlay();
}
requestAnimationFrame(loop);
