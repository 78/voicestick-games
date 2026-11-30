// 3D 峡谷滑翔翼 (Sky Glider 3D PBR — 100% Open-Source 3D Models & Poly Haven PBR)
// Open-source 3D assets streamed over HTTPS CDNs (all non-DRACO for fast, reliable decoding):
// - Player Glider: ASK 21 Mi real 3D sailplane (glider.glb, helijah via sdrangel-3d-models, CC-BY 4.0)
// - Canyon Wildlife: Animated Stork.glb & Flamingo.glb (Three.js official models, MIT)
// - Canyon Mesas, Cliffs & Pines: Quaternius CC0 Rock_1.glb / Rock_2.glb / PineTree_1.glb
//   + Poly Haven CC0 namaqualand_cliff_01 / namaqualand_cliff_02 / namaqualand_boulder_02
// - Sky IBL & Canyon PBR Maps: Poly Haven CC0 industrial_sunset_02_puresky HDRI + red_laterite_soil_stones PBR

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { VoiceStickGameShell } from '../shared/game-shell.js';

const PH_CDN = 'https://dl.polyhaven.org/file/ph-assets';
const PH_BIN_RES = {
  namaqualand_cliff_01: '8k',
  namaqualand_cliff_02: '8k',
  namaqualand_boulder_02: '8k',
};
const GLIDER_URL = 'https://cdn.jsdelivr.net/gh/srcejon/sdrangel-3d-models@main/glider.glb';
const QUAT_CDN = 'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb';
const THREE_GLB_CDN = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf';

// DOM Refs
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('glider-loading');

const startOverlay = document.getElementById('start-overlay');
const resultOverlay = document.getElementById('result-overlay');
const hudLeft = document.getElementById('hud-left');
const hudRight = document.getElementById('hud-right');
const hudScore = document.getElementById('hud-score');
const hudHoops = document.getElementById('hud-hoops');
const hudCombo = document.getElementById('hud-combo');
const hudTime = document.getElementById('hud-time');
const hudLives = document.getElementById('hud-lives');
const hudSpd = document.getElementById('hud-spd');
const hudAlt = document.getElementById('hud-alt');
const hudBoostBar = document.getElementById('hud-boost-bar');
const hudRollBar = document.getElementById('hud-roll-bar');
const btnStart = document.getElementById('btn-start');
const btnPitchMode = document.getElementById('btn-pitch-mode');
const btnReplay = document.getElementById('btn-replay');
const btnMenu = document.getElementById('btn-menu');
const resKicker = document.getElementById('res-kicker');
const resTitle = document.getElementById('res-title');
const resRank = document.getElementById('res-rank');
const resSub = document.getElementById('res-sub');
const resGrid = document.getElementById('res-grid');

// Game Config
let gameMode = 'timed'; // 'timed' | 'endless'
let flightStickPitch = true; // true: pitch forward dives down (+speed), pull back climbs (+altitude)

// Input state
let imuActive = false;
let imuRoll = 0;
let imuPitch = 0;
let imuBoostHeld = false;
const keys = new Set();
let mouseDragging = false;
let mouseRoll = 0;
let mousePitch = 0;

// World & Player State
let state = 'menu'; // 'menu' | 'playing' | 'gameover'
let totalTime = 0;
let timeLeft = 90;
let score = 0;
let hoopsCleared = 0;
let thermalsHit = 0;
let barrelRollsDone = 0;
let combo = 1;
let maxSpeedReached = 0;
let lives = 3;
let shakeAmt = 0;
let damageFlash = 0;
let thermalGlow = 0;

const plane = {
  x: 0,           // lateral canyon offset
  y: 66,          // altitude above river/cloud floor (14..145)
  z: 0,           // forward distance (mapped to Three.js worldZ = -plane.z)
  speed: 145,     // world units / sec (88..265)
  roll: 0,        // bank angle radians (-0.82..+0.82)
  pitch: 0,       // pitch angle radians (-0.62..+0.62)
  boostEnergy: 1, // 0..1
  boosting: false,
  barrelTimer: 0, // >0 while rolling 360 deg
  barrelDir: 1,
  barrelCooldown: 0,
  invulnTimer: 0,
};

let worldObjects = [];
let particles3d = [];
let soaringBirds = [];
let callouts = [];
let nextSpawnZ = 220;

// VoiceStick Shell Connection
const shell = new VoiceStickGameShell({
  title: '3D 峡谷滑翔翼',
  subtitle: 'SKY GLIDER 3D PBR',
  roles: ['racket'],
  accent: '#38bdf8',
  controlsHint: 'StickS3 Pitch 俯仰 · Roll 滚转 · 语音键喷射 · 侧键/快翻桶滚 | 键盘 WASD · Space 喷射 · Shift/E 桶滚',
  onSample: (_sample, _role, tracker) => {
    imuActive = true;
    imuRoll = tracker.roll;
    imuPitch = tracker.pitch;
    // Right-hand roll snap produces gz < 0 and right-hand axial twist produces gy < 0.
    if (state === 'playing' && plane.barrelCooldown <= 0 && plane.barrelTimer <= 0) {
      const gz = tracker.gyro[2] || 0;
      const gy = tracker.gyro[1] || 0;
      const gx = tracker.gyro[0] || 0;
      if (Math.abs(gz) > 195 || Math.abs(gy) > 210 || (Math.abs(gx) > 240 && Math.abs(tracker.roll) > 0.35)) {
        const dir = Math.abs(gz) >= Math.abs(gy) ? -gz : -gy;
        triggerBarrelRoll(Math.sign(dir || tracker.roll || 1));
      }
    }
  },
  onButton: ({ button, action }) => {
    if (button === 'primary') {
      imuBoostHeld = action === 'down';
    } else if (button === 'secondary' && action === 'down') {
      if (state === 'playing') triggerBarrelRoll(plane.roll >= 0 ? 1 : -1);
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
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x699cc9);
scene.fog = new THREE.FogExp2(0xe2b494, 0.00058);

const camera = new THREE.PerspectiveCamera(62, viewW / viewH, 0.5, 2400);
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

// Golden-Hour Grand Canyon Lighting
const hemiLight = new THREE.HemisphereLight(0xffe7c2, 0x7c3a21, 1.05);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffdfb0, 2.85);
sunLight.position.set(160, 210, -240);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 420;
const shLim = 75;
sunLight.shadow.camera.left = -shLim;
sunLight.shadow.camera.right = shLim;
sunLight.shadow.camera.top = shLim;
sunLight.shadow.camera.bottom = -shLim;
sunLight.shadow.bias = -0.0006;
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

function fitModel(srcScene, targetSize, { groundBottom = true, rotY = 0, tintHex = null, roughness = null, cloneSkinned = false, castShadow = true } = {}) {
  const wrap = new THREE.Group();
  const inner = cloneSkinned ? SkeletonUtils.clone(srcScene) : srcScene.clone(true);
  inner.rotation.y = rotY;
  inner.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner);
  const size = new THREE.Vector3();
  box.getSize(size);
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
      if (tintHex !== null && o.material) {
        o.material = o.material.clone();
        if (o.material.color) o.material.color.setHex(tintHex);
        if (roughness !== null && 'roughness' in o.material) o.material.roughness = roughness;
      }
    }
  });
  wrap.add(inner);
  return wrap;
}

// ==================== CANYON GEOMETRY & PROCEDURAL FALLBACK ROCK TEXTURE ====================

function canyonCenterX(z) {
  return Math.sin(z * 0.0018) * 95 + Math.cos(z * 0.00085) * 65;
}

function makeRedRockStrataTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  const bands = ['#7c2d12', '#9a3412', '#b45309', '#c2410c', '#8c3718', '#a14624', '#d97706', '#6b2510'];
  for (let y = 0; y < 512; y += 16) {
    g.fillStyle = bands[(y / 16) % bands.length];
    g.fillRect(0, y, 512, 18);
  }
  for (let i = 0; i < 4500; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(254, 215, 170, 0.14)' : 'rgba(40, 12, 5, 0.18)';
    g.fillRect(Math.random() * 512, Math.random() * 512, 14 + Math.random() * 38, 2 + Math.random() * 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 18);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const canyonRockMat = new THREE.MeshStandardMaterial({
  map: makeRedRockStrataTexture(),
  color: 0xe69f7b,
  roughness: 0.9,
  metalness: 0.04,
});

const riverMat = new THREE.MeshStandardMaterial({
  color: 0x0e7490,
  roughness: 0.16,
  metalness: 0.58,
  emissive: 0x083344,
  emissiveIntensity: 0.25,
});

const cloudDeckMat = new THREE.MeshStandardMaterial({
  color: 0xfff5e4,
  roughness: 0.95,
  metalness: 0.02,
  transparent: true,
  opacity: 0.52,
  depthWrite: false,
});

// Scrolling 3D Grand Canyon Corridor (Left Terraced Cliff + Right Terraced Cliff + River Gorge + Soft Cloud Deck)
const CANYON_SEGS = 44;
const CANYON_STEP = 55;
const PROFILE_COLS = 11; // Cross-section vertices from far-left mesa -> river gorge -> far-right mesa

const canyonGeo = new THREE.BufferGeometry();
const canyonPositions = new Float32Array((CANYON_SEGS + 1) * PROFILE_COLS * 3);
const canyonUvs = new Float32Array((CANYON_SEGS + 1) * PROFILE_COLS * 2);
const canyonIndices = [];
for (let i = 0; i < CANYON_SEGS; i++) {
  for (let j = 0; j < PROFILE_COLS - 1; j++) {
    const a = i * PROFILE_COLS + j;
    const b = a + 1;
    const c = (i + 1) * PROFILE_COLS + j;
    const d = c + 1;
    // Counter-clockwise when viewed from +Y (since i advances along -Z and j advances along +X) -> normals point UP!
    canyonIndices.push(a, b, c, b, d, c);
  }
}
canyonGeo.setAttribute('position', new THREE.BufferAttribute(canyonPositions, 3));
canyonGeo.setAttribute('uv', new THREE.BufferAttribute(canyonUvs, 2));
canyonGeo.setIndex(canyonIndices);
const canyonMesh = new THREE.Mesh(canyonGeo, canyonRockMat);
canyonMesh.receiveShadow = true;
scene.add(canyonMesh);

// Instant Golden-Hour Sky Dome fallback (seamlessly replaced once Poly Haven sunset HDRI arrives!)
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(2100, 32, 20),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x1b4f8c) },
      midColor: { value: new THREE.Color(0x6ea8d8) },
      horizonColor: { value: new THREE.Color(0xf8b97c) },
      sunDir: { value: new THREE.Vector3(0.28, 0.24, -0.93).normalize() },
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
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.26, h));
        col = mix(col, topColor, smoothstep(0.22, 0.78, h));
        float sunAmt = max(dot(normalize(vDir), sunDir), 0.0);
        col += vec3(1.0, 0.85, 0.52) * pow(sunAmt, 14.0) * 0.55;
        col += vec3(1.0, 0.96, 0.86) * pow(sunAmt, 180.0) * 1.1;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
scene.add(skyDome);

// Shimmering Turquoise River flowing along canyon floor + golden mist cloud-sea plane
const riverPlane = new THREE.Mesh(new THREE.PlaneGeometry(520, 2600, 1, 1), riverMat);
riverPlane.rotation.x = -Math.PI / 2;
riverPlane.position.y = -4;
scene.add(riverPlane);

const cloudSeaPlane = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2600, 1, 1), cloudDeckMat);
cloudSeaPlane.rotation.x = -Math.PI / 2;
cloudSeaPlane.position.y = 6.5;
scene.add(cloudSeaPlane);

let lastCanyonSlice = -999999;
function updateCanyonRibbon(camForwardZ) {
  const baseSlice = Math.floor((camForwardZ - 160) / CANYON_STEP);
  if (baseSlice === lastCanyonSlice) return;
  lastCanyonSlice = baseSlice;

  // Cross-section offsets (x from canyon center, base y)
  const profile = [
    [-640, 210],
    [-400, 195],
    [-275, 168],
    [-215, 92],
    [-168, 22],
    [0, -14],
    [168, 22],
    [215, 92],
    [275, 168],
    [400, 195],
    [640, 210],
  ];

  let pIdx = 0;
  let uIdx = 0;
  for (let i = 0; i <= CANYON_SEGS; i++) {
    const gz = (baseSlice + i) * CANYON_STEP;
    const wz = -gz;
    const cx = canyonCenterX(gz);
    for (let j = 0; j < PROFILE_COLS; j++) {
      const [offX, baseY] = profile[j];
      const ridgeNoise =
        j === 5
          ? 0
          : Math.sin(gz * 0.0085 + j * 1.4) * (Math.abs(offX) > 200 ? 34 : 12) +
            Math.cos(gz * 0.019 - j * 2.1) * (Math.abs(offX) > 200 ? 18 : 6);
      canyonPositions[pIdx++] = cx + offX;
      canyonPositions[pIdx++] = baseY + ridgeNoise;
      canyonPositions[pIdx++] = wz;

      canyonUvs[uIdx++] = j / (PROFILE_COLS - 1);
      canyonUvs[uIdx++] = gz * 0.0022;
    }
  }
  canyonGeo.attributes.position.needsUpdate = true;
  canyonGeo.attributes.uv.needsUpdate = true;
  canyonGeo.computeVertexNormals();
}
updateCanyonRibbon(0);

// ==================== OPEN-SOURCE 3D MODEL BANK & GLIDER RIG ====================

const modelBank = {
  glider: null,
  rock1: null,
  rock2: null,
  pine: null,
  cliff1: null,
  cliff2: null,
  boulder: null,
  stork: null,
  flamingo: null,
};

// Player 3D Glider Assembly (ASK 21 Mi real sailplane + Boost Plasma + Shield Aura)
const gliderRoot = new THREE.Group();
const gliderAttitude = new THREE.Group();
const gliderModelSlot = new THREE.Group();
gliderAttitude.add(gliderModelSlot);
gliderRoot.add(gliderAttitude);
scene.add(gliderRoot);

// Boost Plasma Jet Flame behind tail
const boostFlameMat = new THREE.MeshBasicMaterial({
  color: 0x38e8ff,
  transparent: true,
  opacity: 0.9,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const boostFlameGeo = new THREE.ConeGeometry(0.65, 5.2, 12);
boostFlameGeo.rotateX(Math.PI / 2); // Tip points +Z (behind tail)
const boostFlame = new THREE.Mesh(boostFlameGeo, boostFlameMat);
boostFlame.position.set(0, 0.35, 5.4);
boostFlame.visible = false;
gliderAttitude.add(boostFlame);

// Invulnerable Barrel Roll Golden Energy Ring Aura (clean, never obscures aircraft!)
const barrelShieldMesh = new THREE.Mesh(
  new THREE.TorusGeometry(9.2, 0.38, 12, 48),
  new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
);
barrelShieldMesh.visible = false;
gliderRoot.add(barrelShieldMesh);

function mountOpenSourceGlider() {
  if (!modelBank.glider) return;
  while (gliderModelSlot.children.length > 0) gliderModelSlot.remove(gliderModelSlot.children[0]);
  // ASK 21 Mi sailplane (glider.glb, CC-BY 4.0): wingspan along X, nose points forward along -Z with rotY: Math.PI!
  const craft = fitModel(modelBank.glider, 17.5, { groundBottom: false, rotY: Math.PI });
  craft.traverse((o) => {
    if (o.isMesh && o.material) {
      if (o.material.name === 'DefaultWhite') {
        o.material = new THREE.MeshPhysicalMaterial({
          color: 0xf8fafc,
          metalness: 0.08,
          roughness: 0.18,
          clearcoat: 1.0,
          clearcoatRoughness: 0.08,
        });
      } else if (/transparent/i.test(o.material.name || '')) {
        o.material = new THREE.MeshPhysicalMaterial({
          color: 0xbae6fd,
          metalness: 0.15,
          roughness: 0.06,
          transparent: true,
          opacity: 0.42,
        });
      }
    }
  });
  gliderModelSlot.add(craft);
  if (loadingPill) loadingPill.hidden = true;
}

// Shared Materials & Geometries for 3D Hoops, Thermals, Rock Arches & Particles
const hoopGoldMat = new THREE.MeshPhysicalMaterial({
  color: 0xfacc15,
  emissive: 0xd97706,
  emissiveIntensity: 0.65,
  metalness: 0.88,
  roughness: 0.16,
  clearcoat: 1.0,
});
const hoopBonusMat = new THREE.MeshPhysicalMaterial({
  color: 0xfef08a,
  emissive: 0xf59e0b,
  emissiveIntensity: 1.05,
  metalness: 0.92,
  roughness: 0.12,
  clearcoat: 1.0,
});
const hoopInnerRingMat = new THREE.MeshBasicMaterial({
  color: 0x67e8f9,
  transparent: true,
  opacity: 0.82,
  blending: THREE.AdditiveBlending,
});
const hoopDiscMat = new THREE.MeshBasicMaterial({
  color: 0x38bdf8,
  transparent: true,
  opacity: 0.14,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

const thermalColMat = new THREE.MeshBasicMaterial({
  color: 0x38bdf8,
  transparent: true,
  opacity: 0.18,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const thermalRingMat = new THREE.MeshBasicMaterial({
  color: 0x7dd3fc,
  transparent: true,
  opacity: 0.72,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

const archGuideMat = new THREE.MeshBasicMaterial({
  color: 0x34f5a8,
  transparent: true,
  opacity: 0.75,
  blending: THREE.AdditiveBlending,
});

const worldGroup = new THREE.Group();
scene.add(worldGroup);

// 3D Wind Speed Streaks around player
const WIND_COUNT = 54;
const windMeshes = [];
const windGeo = new THREE.BoxGeometry(0.18, 0.18, 16);
const windMat = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.36,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
for (let i = 0; i < WIND_COUNT; i++) {
  const m = new THREE.Mesh(windGeo, windMat);
  m.userData = {
    ox: (Math.random() - 0.5) * 260,
    oy: (Math.random() - 0.5) * 110,
    dz: Math.random() * 480,
  };
  scene.add(m);
  windMeshes.push(m);
}

// 3D Particles (Contrails, Hoop Sparks, Thermal Mist)
const sparkGeo = new THREE.SphereGeometry(0.36, 8, 8);
const contrailGeo = new THREE.SphereGeometry(0.34, 7, 7);

function spawn3DParticle(pos, vel, colorHex, scale = 1, life = 0.55, additive = true) {
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: additive ? 0.92 : 0.42,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(additive ? sparkGeo : contrailGeo, mat);
  mesh.position.copy(pos);
  mesh.scale.setScalar(scale);
  scene.add(mesh);
  particles3d.push({ mesh, mat, vel, life, maxLife: life, additive });
  if (particles3d.length > 130) {
    const old = particles3d.shift();
    scene.remove(old.mesh);
    old.mat.dispose();
  }
}

// ==================== WORLD OBJECT 3D BUILDERS (USING REAL OPEN-SOURCE GLBs) ====================

function buildHoop3D(obj) {
  const g = new THREE.Group();
  g.position.set(obj.x, obj.y, -obj.z);

  const outer = new THREE.Mesh(
    new THREE.TorusGeometry(obj.r, 1.75, 16, 48),
    obj.gold ? hoopBonusMat : hoopGoldMat
  );
  const inner = new THREE.Mesh(
    new THREE.TorusGeometry(obj.r * 0.78, 0.55, 10, 36),
    hoopInnerRingMat
  );
  const disc = new THREE.Mesh(new THREE.CircleGeometry(obj.r * 0.88, 32), hoopDiscMat);
  g.add(outer, inner, disc);
  obj.mesh = g;
  obj.innerRing = inner;
  worldGroup.add(g);
}

function buildThermal3D(obj) {
  const g = new THREE.Group();
  g.position.set(obj.x, 0, -obj.z);

  const col = new THREE.Mesh(
    new THREE.CylinderGeometry(obj.r * 0.88, obj.r * 1.12, 165, 20, 1, true),
    thermalColMat
  );
  col.position.y = 80;
  g.add(col);

  const rings = [];
  const ringGeo = new THREE.TorusGeometry(obj.r * 0.92, 0.65, 8, 28);
  ringGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const r = new THREE.Mesh(ringGeo, thermalRingMat);
    r.position.y = (i / 6) * 155;
    g.add(r);
    rings.push(r);
  }
  obj.mesh = g;
  obj.rings = rings;
  worldGroup.add(g);
}

function attachArchRocks(obj) {
  if (!obj.rockGroup) return;
  while (obj.rockGroup.children.length > 0) obj.rockGroup.remove(obj.rockGroup.children[0]);
  const src = modelBank.boulder || modelBank.rock2 || modelBank.rock1;
  if (!src) return;
  // Clean sculpted sandstone stone arch (wide open flight portal, never blocks camera!)
  const count = 8;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const rx = Math.cos(a) * obj.spanW * 1.02;
    const ry = Math.sin(a) * obj.spanH * 1.02;
    const rock = fitModel(src, 14.5 + (i % 2) * 3.5, {
      groundBottom: false,
      rotY: a * 1.8 + i,
      tintHex: modelBank.boulder ? null : 0xc0562f,
      roughness: modelBank.boulder ? null : 0.9,
      castShadow: false,
    });
    rock.position.set(rx, ry, ((i % 2) - 0.5) * 3);
    rock.rotation.z = a;
    obj.rockGroup.add(rock);
  }
  obj.rockStyle = modelBank.boulder ? 'boulder' : 'quat';
}

function buildRockArch3D(obj) {
  const g = new THREE.Group();
  g.position.set(obj.x, obj.y, -obj.z);

  const rockGroup = new THREE.Group();
  g.add(rockGroup);

  // Subtle emerald guide ring marking the safe interior opening!
  const guide = new THREE.Mesh(
    new THREE.TorusGeometry(Math.min(obj.spanW, obj.spanH) * 0.56, 0.55, 8, 36),
    archGuideMat
  );
  g.add(guide);

  obj.mesh = g;
  obj.rockGroup = rockGroup;
  obj.rockStyle = null;
  attachArchRocks(obj);
  worldGroup.add(g);
}

function attachSpireMesh(obj) {
  if (!obj.mesh) return;
  while (obj.mesh.children.length > 0) obj.mesh.remove(obj.mesh.children[0]);
  const cliffSrc = obj.side < 0 ? (modelBank.cliff1 || modelBank.cliff2) : (modelBank.cliff2 || modelBank.cliff1);
  const src = cliffSrc || modelBank.rock1 || modelBank.rock2;
  if (!src) return;

  const isPolyHaven = !!cliffSrc;
  const rock = fitModel(src, obj.h * (isPolyHaven ? 1.55 : 1.05), {
    groundBottom: true,
    // Face Poly Haven cliff sculpts inward toward the canyon river so their back sits inside the canyon wall
    rotY: isPolyHaven ? (obj.side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + (obj.rotY - Math.PI) * 0.18 : obj.rotY,
    tintHex: isPolyHaven ? null : 0xa64424,
    roughness: isPolyHaven ? null : 0.92,
    castShadow: false,
  });
  obj.mesh.add(rock);

  // Add Quaternius CC0 Pine Trees perched along the sunlit upper mesa rim!
  if (modelBank.pine) {
    for (let i = 0; i < 3; i++) {
      const pine = fitModel(modelBank.pine, 20 + i * 6, { groundBottom: true, rotY: obj.rotY + i * 2, castShadow: false });
      pine.position.set(obj.side * (16 + i * 18), 115 + i * 16, (i - 1) * 28);
      obj.mesh.add(pine);
    }
  }
  obj.spireStyle = isPolyHaven ? 'ph' : 'quat';
}

function buildSpire3D(obj) {
  const g = new THREE.Group();
  g.position.set(obj.x, -22, -obj.z);
  obj.mesh = g;
  obj.spireStyle = null;
  attachSpireMesh(obj);
  worldGroup.add(g);
}

function spawnSoaringBird(zAhead) {
  const bank = Math.random() < 0.55 ? (modelBank.stork || modelBank.flamingo) : (modelBank.flamingo || modelBank.stork);
  if (!bank) return;
  const cx = canyonCenterX(zAhead);
  const bird = fitModel(bank.scene, 11.5, { groundBottom: false, rotY: Math.PI, cloneSkinned: true });
  bird.position.set(cx + (Math.random() - 0.5) * 170, 52 + Math.random() * 75, -zAhead);
  const mixer = new THREE.AnimationMixer(bird);
  if (bank.animations && bank.animations.length > 0) {
    const act = mixer.clipAction(bank.animations[0]);
    act.timeScale = 0.85 + Math.random() * 0.35;
    act.play();
  }
  scene.add(bird);
  soaringBirds.push({
    mesh: bird,
    mixer,
    z: zAhead,
    baseX: bird.position.x,
    baseY: bird.position.y,
    phase: Math.random() * Math.PI * 2,
    speed: 28 + Math.random() * 20,
  });
}

function refreshExistingScenery() {
  for (const obj of worldObjects) {
    if (obj.type === 'arch' && (obj.rockStyle !== 'boulder') && (modelBank.boulder || !obj.rockStyle)) {
      attachArchRocks(obj);
    } else if (obj.type === 'spire' && (obj.spireStyle !== 'ph') && (modelBank.cliff1 || modelBank.cliff2 || !obj.spireStyle)) {
      attachSpireMesh(obj);
    }
  }
}

// Stream 100% Open-Source 3D Models & Poly Haven PBR Maps in Priority Stages!
async function loadOpenSourceAssets() {
  const loadGltfFull = (url) => gltfLoader.loadAsync(url).catch((e) => { console.warn('3D load fail:', url, e); return null; });
  const loadTex = (url, repX, repY, srgb) => texLoader.loadAsync(url).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }).catch(() => null);

  // Stage 1 (Highest priority — ZERO contention!): Real ASK-21 Mi Glider + Quaternius Rocks & Pines + Golden Canyon Sunset HDRI!
  await Promise.all([
    loadGltfFull(GLIDER_URL).then((g) => {
      if (g) {
        modelBank.glider = g.scene;
        mountOpenSourceGlider();
      }
    }),
    loadGltfFull(`${QUAT_CDN}/nature_pack/Rock_1.glb`).then((g) => { if (g) { modelBank.rock1 = g.scene; refreshExistingScenery(); } }),
    loadGltfFull(`${QUAT_CDN}/nature_pack/Rock_2.glb`).then((g) => { if (g) { modelBank.rock2 = g.scene; refreshExistingScenery(); } }),
    loadGltfFull(`${QUAT_CDN}/nature_pack/PineTree_1.glb`).then((g) => { if (g) { modelBank.pine = g.scene; refreshExistingScenery(); } }),
    new HDRLoader()
      .setCrossOrigin('anonymous')
      .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/industrial_sunset_02_puresky_1k.hdr`)
      .then((hdrTex) => {
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        scene.environment = pmrem.fromEquirectangular(hdrTex).texture;
        scene.background = hdrTex;
        scene.backgroundBlurriness = 0.012;
        scene.backgroundIntensity = 1.08;
        skyDome.visible = false;
      })
      .catch(() => {}),
  ]);

  // Stage 2 (After glider & sky are live!): Poly Haven CC0 Canyon Cliffs, Boulders, Red-Rock PBR Maps & Animated Soaring Birds!
  Promise.all([
    loadGltfFull(`${THREE_GLB_CDN}/Stork.glb`).then((g) => {
      if (g) {
        modelBank.stork = g;
        for (let i = 0; i < 4; i++) spawnSoaringBird(plane.z + 260 + i * 260);
      }
    }),
    loadGltfFull(`${THREE_GLB_CDN}/Flamingo.glb`).then((g) => {
      if (g) {
        modelBank.flamingo = g;
        for (let i = 0; i < 3; i++) spawnSoaringBird(plane.z + 390 + i * 320);
      }
    }),
    loadGltfFull(`${PH_CDN}/Models/gltf/1k/namaqualand_cliff_01/namaqualand_cliff_01_1k.gltf`).then((g) => { if (g) { modelBank.cliff1 = g.scene; refreshExistingScenery(); } }),
    loadGltfFull(`${PH_CDN}/Models/gltf/1k/namaqualand_cliff_02/namaqualand_cliff_02_1k.gltf`).then((g) => { if (g) { modelBank.cliff2 = g.scene; refreshExistingScenery(); } }),
    loadGltfFull(`${PH_CDN}/Models/gltf/1k/namaqualand_boulder_02/namaqualand_boulder_02_1k.gltf`).then((g) => { if (g) { modelBank.boulder = g.scene; refreshExistingScenery(); } }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/red_laterite_soil_stones/red_laterite_soil_stones_diff_1k.jpg`, 4, 22, true).then((t) => {
      if (t) {
        canyonRockMat.map = t;
        canyonRockMat.color.setHex(0xefb495);
        canyonRockMat.needsUpdate = true;
      }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/red_laterite_soil_stones/red_laterite_soil_stones_nor_gl_1k.jpg`, 4, 22, false).then((t) => {
      if (t) {
        canyonRockMat.normalMap = t;
        canyonRockMat.normalScale = new THREE.Vector2(1.1, 1.1);
        canyonRockMat.needsUpdate = true;
      }
    }),
  ]);
}
loadOpenSourceAssets();

// ==================== INPUT & UI BINDINGS ====================

window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space' && state === 'playing') e.preventDefault();
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') && state === 'playing') {
    const dir = (keys.has('KeyA') || keys.has('ArrowLeft')) ? -1 : 1;
    triggerBarrelRoll(dir);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

glCanvas.addEventListener('pointerdown', (e) => {
  if (state !== 'playing') return;
  mouseDragging = true;
  updateMouseStick(e);
});
window.addEventListener('pointermove', (e) => {
  if (!mouseDragging || state !== 'playing') return;
  updateMouseStick(e);
});
window.addEventListener('pointerup', () => {
  mouseDragging = false;
  mouseRoll = 0;
  mousePitch = 0;
});

function updateMouseStick(e) {
  mouseRoll = Math.max(-1, Math.min(1, ((e.clientX / viewW) - 0.5) * 2.4));
  mousePitch = Math.max(-1, Math.min(1, ((e.clientY / viewH) - 0.5) * 2.4));
}

document.querySelectorAll('#mode-chips .vs-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('#mode-chips .vs-chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    gameMode = chip.dataset.mode;
    shell.sfx.tone({ freq: gameMode === 'timed' ? 540 : 660, duration: 0.08, gain: 0.1 });
  });
});

btnPitchMode.addEventListener('click', () => {
  flightStickPitch = !flightStickPitch;
  btnPitchMode.textContent = flightStickPitch ? '俯仰: 前倾俯冲 (飞行杆)' : '俯仰: 前倾爬升 (反向)';
  btnPitchMode.classList.toggle('active', !flightStickPitch);
  shell.sfx.tone({ freq: flightStickPitch ? 520 : 440, duration: 0.08, gain: 0.1 });
});

btnStart.addEventListener('click', () => {
  shell.sfx.ensure();
  startFlight();
});
btnReplay.addEventListener('click', () => startFlight());
btnMenu.addEventListener('click', () => {
  state = 'menu';
  hudLeft.hidden = true;
  hudRight.hidden = true;
  resultOverlay.hidden = true;
  startOverlay.hidden = false;
});

// ==================== SEGMENT SPAWNER & FLIGHT GAMEPLAY ====================

function clearWorldObjects() {
  for (const obj of worldObjects) {
    if (obj.mesh) worldGroup.remove(obj.mesh);
  }
  worldObjects = [];
}

function spawnSegmentAt(z) {
  const cx = canyonCenterX(z);
  const roll = Math.random();

  // Golden Target Hoop
  const hoop = {
    type: 'hoop',
    x: cx + (Math.random() - 0.5) * 135,
    y: 36 + Math.random() * 74,
    z,
    r: 23,
    hit: false,
    gold: Math.random() < 0.25,
    phase: Math.random() * Math.PI * 2,
    mesh: null,
  };
  buildHoop3D(hoop);
  worldObjects.push(hoop);

  // Shimmering Cyan Rising Thermal Updraft Pillar
  if (roll < 0.44) {
    const thermal = {
      type: 'thermal',
      x: cx + (Math.random() - 0.5) * 140,
      y: 0,
      z: z + 55,
      r: 28,
      used: false,
      phase: Math.random() * Math.PI * 2,
      mesh: null,
    };
    buildThermal3D(thermal);
    worldObjects.push(thermal);
  }

  // Sculpted 3D Canyon Rock Arch (~1 in 3 segments so the sunlit canyon vista stays wide & dramatic!)
  if (roll > 0.64) {
    const arch = {
      type: 'arch',
      x: cx + (Math.random() - 0.5) * 75,
      y: 52 + Math.random() * 40,
      z: z + 115,
      spanW: 52,
      spanH: 40,
      passed: false,
      collided: false,
      mesh: null,
    };
    buildRockArch3D(arch);
    worldObjects.push(arch);
  }

  // Towering Canyon Mesa Cliffs & Pine-Topped Spires framing the outer rims!
  for (const side of [-1, 1]) {
    if (Math.random() < 0.72) {
      const spire = {
        type: 'spire',
        side,
        x: cx + side * (215 + Math.random() * 75),
        y: 0,
        z: z + (side < 0 ? 35 : 95),
        h: 125 + Math.random() * 90,
        rotY: Math.random() * Math.PI * 2,
        mesh: null,
      };
      buildSpire3D(spire);
      worldObjects.push(spire);
    }
  }
}

function populateInitialCanyon() {
  clearWorldObjects();
  nextSpawnZ = plane.z + 210;
  while (nextSpawnZ < plane.z + 1950) {
    spawnSegmentAt(nextSpawnZ);
    nextSpawnZ += 205;
  }
}
populateInitialCanyon();

function startFlight() {
  state = 'playing';
  timeLeft = 90;
  score = 0;
  hoopsCleared = 0;
  thermalsHit = 0;
  barrelRollsDone = 0;
  combo = 1;
  maxSpeedReached = 145;
  lives = 3;
  shakeAmt = 0;
  damageFlash = 0;
  thermalGlow = 0;

  Object.assign(plane, {
    x: canyonCenterX(0),
    y: 68,
    z: 0,
    speed: 145,
    roll: 0,
    pitch: 0,
    boostEnergy: 1,
    boosting: false,
    barrelTimer: 0,
    barrelDir: 1,
    barrelCooldown: 0,
    invulnTimer: 0,
  });

  callouts = [];
  populateInitialCanyon();
  updateCanyonRibbon(0);

  startOverlay.hidden = true;
  resultOverlay.hidden = true;
  hudLeft.hidden = false;
  hudRight.hidden = false;
  shell.sfx.whoosh(1.25);
  addCallout('SKY GLIDER 3D · 展开双翼！', '#38bdf8', 1.15);
}

function addCallout(text, color = '#fde047', scale = 1) {
  callouts.push({ text, color, scale, life: 1.25, maxLife: 1.25 });
}

function triggerBarrelRoll(dir = 1) {
  if (plane.barrelCooldown > 0 || plane.barrelTimer > 0) return;
  plane.barrelTimer = 0.62;
  plane.barrelDir = dir >= 0 ? 1 : -1;
  plane.barrelCooldown = 1.65;
  plane.invulnTimer = 0.78;
  plane.speed = Math.min(270, plane.speed + 22);
  barrelRollsDone++;
  shell.sfx.whoosh(1.65);
  shell.sfx.chime(6);
  addCallout('🌀 BARREL ROLL! 无敌闪避', '#fde047', 1.1);
}

function endFlight(reason) {
  state = 'gameover';
  const isVictory = reason === 'time';
  if (isVictory) shell.sfx.fanfare();
  else shell.sfx.fail();

  const rank = score >= 9000 ? 'RANK S+' : score >= 6200 ? 'RANK S' : score >= 4000 ? 'RANK A' : score >= 2000 ? 'RANK B' : 'RANK C';
  resKicker.textContent = isVictory ? '90s CANYON GRAND TOUR COMPLETE' : 'GLIDER HULL DEPLETED';
  resTitle.textContent = isVictory ? '云海凯旋着陆！' : '滑翔航程结束';
  resRank.textContent = rank;
  resSub.textContent = `总得分 ${score.toLocaleString()} 分 · 穿越 ${hoopsCleared} 个金色光环 · 最高空速 ${Math.round(maxSpeedReached)} kt`;

  resGrid.innerHTML = `
    <div class="res-cell"><span>总分</span><strong>${score.toLocaleString()}</strong></div>
    <div class="res-cell"><span>金色光环</span><strong>${hoopsCleared}</strong></div>
    <div class="res-cell"><span>热气流</span><strong>${thermalsHit}</strong></div>
    <div class="res-cell"><span>桶滚特技</span><strong>${barrelRollsDone}</strong></div>
  `;
  resultOverlay.hidden = false;
}

// ==================== SIMULATION STEP & 3D CAMERA UPDATE ====================

function stepFlight(dt) {
  totalTime += dt;
  shakeAmt = Math.max(0, shakeAmt - dt * 16);
  damageFlash = Math.max(0, damageFlash - dt * 2.6);
  thermalGlow = Math.max(0, thermalGlow - dt * 2.2);

  for (let i = callouts.length - 1; i >= 0; i--) {
    callouts[i].life -= dt;
    if (callouts[i].life <= 0) callouts.splice(i, 1);
  }

  for (let i = particles3d.length - 1; i >= 0; i--) {
    const p = particles3d[i];
    p.life -= dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    if (!p.additive) p.mesh.scale.multiplyScalar(1 + dt * 1.4);
    p.mat.opacity = Math.max(0, (p.life / p.maxLife) * (p.additive ? 0.92 : 0.42));
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mat.dispose();
      particles3d.splice(i, 1);
    }
  }

  // Update animated soaring Storks & Flamingos
  for (const b of soaringBirds) {
    b.mixer.update(dt);
    b.z += b.speed * dt;
    if (b.z < plane.z - 80) {
      b.z = plane.z + 900 + Math.random() * 550;
      b.baseX = canyonCenterX(b.z) + (Math.random() - 0.5) * 160;
    }
    b.mesh.position.set(
      b.baseX + Math.sin(totalTime * 0.7 + b.phase) * 26,
      b.baseY + Math.cos(totalTime * 0.9 + b.phase) * 8,
      -b.z
    );
    b.mesh.rotation.z = -Math.cos(totalTime * 0.7 + b.phase) * 0.25;
  }

  // Animate Hoops & Thermal Vortex Rings
  for (const obj of worldObjects) {
    if (obj.type === 'hoop' && obj.mesh && !obj.hit) {
      obj.innerRing.rotation.z = totalTime * 2.8 + obj.phase;
      obj.mesh.position.y = obj.y + Math.sin(totalTime * 2.1 + obj.phase) * 1.8;
    } else if (obj.type === 'thermal' && obj.rings) {
      for (let i = 0; i < obj.rings.length; i++) {
        const frac = (totalTime * 0.75 + i / obj.rings.length + obj.phase) % 1;
        obj.rings[i].position.y = 8 + frac * 148;
        const sc = 0.8 + Math.sin(frac * Math.PI) * 0.35;
        obj.rings[i].scale.set(sc, 1, sc);
      }
    }
  }

  if (state !== 'playing') {
    // Scenic autopilot cruise through the golden sunset canyon on Menu/Result screens!
    plane.z += 112 * dt;
    plane.x += (canyonCenterX(plane.z + 110) - plane.x) * dt * 1.4;
    plane.y = 66 + Math.sin(totalTime * 0.8) * 14;
    plane.roll = Math.sin(totalTime * 0.6) * 0.24;
    plane.pitch = Math.cos(totalTime * 0.8) * 0.11;
    plane.boosting = false;
    plane.barrelTimer = 0;
    plane.invulnTimer = 0;
  } else {
    if (gameMode === 'timed') {
      timeLeft -= dt;
      if (timeLeft <= 0) {
        timeLeft = 0;
        endFlight('time');
        return;
      }
    }

    // Read Roll & Pitch Controls (Keyboard / Mouse / StickS3)
    let inRoll = 0;
    let inPitch = 0;
    let kbUsed = false;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) { inRoll -= 1; kbUsed = true; }
    if (keys.has('ArrowRight') || keys.has('KeyD')) { inRoll += 1; kbUsed = true; }
    if (keys.has('ArrowUp') || keys.has('KeyW')) { inPitch += 1; kbUsed = true; }
    if (keys.has('ArrowDown') || keys.has('KeyS')) { inPitch -= 1; kbUsed = true; }

    if (!kbUsed && mouseDragging) {
      inRoll = mouseRoll;
      inPitch = -mousePitch;
    } else if (!kbUsed && imuActive) {
      const dz = 0.045;
      const r = Math.abs(imuRoll) < dz ? 0 : (imuRoll - Math.sign(imuRoll) * dz) / (1 - dz);
      const p = Math.abs(imuPitch) < dz ? 0 : (imuPitch - Math.sign(imuPitch) * dz) / (1 - dz);
      inRoll = Math.max(-1, Math.min(1, r * 1.5));
      inPitch = Math.max(-1, Math.min(1, p * 1.5));
    }

    const targetPitch = (flightStickPitch ? -inPitch : inPitch) * 0.62;
    const targetRoll = inRoll * 0.82;
    const smooth = 1 - Math.exp(-8.5 * dt);
    plane.roll += (targetRoll - plane.roll) * smooth;
    plane.pitch += (targetPitch - plane.pitch) * smooth;

    plane.barrelCooldown = Math.max(0, plane.barrelCooldown - dt);
    plane.invulnTimer = Math.max(0, plane.invulnTimer - dt);
    if (plane.barrelTimer > 0) plane.barrelTimer = Math.max(0, plane.barrelTimer - dt);

    const boostWant = imuBoostHeld || keys.has('Space');
    if (boostWant && plane.boostEnergy > 0.05) {
      if (!plane.boosting) shell.sfx.whoosh(1.4);
      plane.boosting = true;
      plane.boostEnergy = Math.max(0, plane.boostEnergy - dt * 0.42);
    } else {
      plane.boosting = false;
      plane.boostEnergy = Math.min(1, plane.boostEnergy + dt * 0.16);
    }

    // Authentic Glider Energy Physics
    const diveAccel = -Math.sin(plane.pitch) * 145;
    const boostAccel = plane.boosting ? 135 : 0;
    const cruiseDrag = (plane.speed - 140) * 0.68;
    plane.speed += (diveAccel + boostAccel - cruiseDrag) * dt;
    plane.speed = Math.max(88, Math.min(265, plane.speed));
    if (plane.speed > maxSpeedReached) maxSpeedReached = plane.speed;

    plane.z += plane.speed * dt;
    const liftBias = (plane.speed - 115) * 0.08;
    plane.y += (Math.sin(plane.pitch) * plane.speed * 0.72 + liftBias) * dt;
    plane.x += Math.sin(plane.roll) * plane.speed * 0.92 * dt;

    const cx = canyonCenterX(plane.z);
    const relX = plane.x - cx;
    const MAX_W = 148;
    if (Math.abs(relX) > MAX_W) {
      plane.x = cx + Math.sign(relX) * MAX_W;
      plane.roll *= 0.8;
    }

    if (plane.y < 14) {
      plane.y = 14;
      plane.pitch = Math.max(0.12, plane.pitch);
      plane.speed = Math.max(105, plane.speed * 0.95);
    } else if (plane.y > 142) {
      plane.y = 142;
      plane.pitch = Math.min(0, plane.pitch);
    }

    // Check Collisions with 3D Hoops, Thermals & Canyon Rock Arches
    for (const obj of worldObjects) {
      const dz = obj.z - plane.z;
      if (Math.abs(dz) > 24) continue;

      if (obj.type === 'hoop' && !obj.hit) {
        const d = Math.hypot(plane.x - obj.x, plane.y - obj.y);
        const catchR = obj.r + (plane.barrelTimer > 0 ? 15 : 8);
        if (d < catchR) {
          obj.hit = true;
          if (obj.mesh) obj.mesh.visible = false;
          hoopsCleared++;
          combo = Math.min(10, combo + 1);
          const bullseye = d < obj.r * 0.48;
          const rollBonus = plane.barrelTimer > 0 ? 250 : 0;
          const pts = (obj.gold ? 500 : 250) * combo + (bullseye ? 150 : 0) + rollBonus;
          score += pts;
          plane.boostEnergy = Math.min(1, plane.boostEnergy + 0.25);
          plane.speed = Math.min(265, plane.speed + 18);
          shell.sfx.chime(Math.min(11, combo + 1));

          const burstOrigin = new THREE.Vector3(plane.x, plane.y, -plane.z - 5);
          for (let k = 0; k < 16; k++) {
            const a = (k / 16) * Math.PI * 2;
            spawn3DParticle(
              burstOrigin,
              new THREE.Vector3(Math.cos(a) * 32, Math.sin(a) * 32, -plane.speed * 0.4),
              obj.gold ? 0xfde047 : 0x38e8ff,
              1.6,
              0.55,
              true
            );
          }

          if (rollBonus > 0) addCallout(`🌀 桶滚穿环! +${pts}`, '#f472b6', 1.2);
          else if (bullseye) addCallout(`🎯 完美正中! +${pts} (x${combo})`, '#fde047', 1.15);
          else addCallout(`✨ 穿环成功 +${pts} (x${combo})`, '#34f5a8', 1.0);
        }
      } else if (obj.type === 'thermal' && !obj.used) {
        if (Math.abs(plane.x - obj.x) < obj.r + 12) {
          obj.used = true;
          thermalsHit++;
          plane.y = Math.min(138, plane.y + 34);
          plane.speed = Math.min(265, plane.speed + 28);
          plane.boostEnergy = Math.min(1, plane.boostEnergy + 0.4);
          score += 300;
          thermalGlow = 1;
          shell.sfx.whoosh(1.55);
          shell.sfx.tone({ freq: 440, endFreq: 880, duration: 0.32, type: 'sine', gain: 0.16 });
          for (let k = 0; k < 12; k++) {
            spawn3DParticle(
              new THREE.Vector3(plane.x + (Math.random() - 0.5) * 14, plane.y - 2, -plane.z - 9),
              new THREE.Vector3((Math.random() - 0.5) * 14, 34 + Math.random() * 20, -plane.speed * 0.55),
              0x67e8f9,
              1.1,
              0.55,
              true
            );
          }
          addCallout('💨 热气流急速攀升! +300', '#38bdf8', 1.15);
        }
      } else if (obj.type === 'arch' && !obj.passed && !obj.collided) {
        const dx = Math.abs(plane.x - obj.x);
        const dy = Math.abs(plane.y - obj.y);
        const insideOpening = dx < obj.spanW * 0.56 && dy < obj.spanH * 0.62;
        const hitRockRing = !insideOpening && dx < obj.spanW * 1.05 && dy < obj.spanH * 1.05;
        if (insideOpening) {
          obj.passed = true;
          const pts = 350 + (plane.barrelTimer > 0 ? 250 : 0);
          score += pts;
          shell.sfx.chime(8);
          addCallout(plane.barrelTimer > 0 ? `🪨 桶滚穿拱门! +${pts}` : `🪨 勇穿巨岩拱门! +${pts}`, '#fbbf24', 1.1);
        } else if (hitRockRing) {
          obj.collided = true;
          if (plane.invulnTimer > 0) {
            score += 250;
            shell.sfx.clang();
            addCallout('🛡️ 桶滚无敌弹开岩石! +250', '#34f5a8', 1.1);
          } else {
            lives--;
            combo = 1;
            plane.speed = Math.max(95, plane.speed * 0.72);
            plane.invulnTimer = 1.1;
            shakeAmt = 10;
            damageFlash = 0.7;
            shell.sfx.boom();
            addCallout('💥 擦撞浮空岩! 护盾 -1', '#f87171', 1.15);
            if (lives <= 0) {
              endFlight('crash');
              return;
            }
          }
        }
      }
    }

    score += Math.round(plane.speed * dt * 0.25);

    // Update HUD Elements
    hudScore.textContent = score.toLocaleString();
    hudHoops.textContent = String(hoopsCleared);
    hudCombo.textContent = `x${combo}`;
    hudTime.textContent = gameMode === 'timed' ? `${Math.ceil(timeLeft)}s` : '∞';
    hudLives.textContent = '❤️'.repeat(Math.max(0, lives)) + '🖤'.repeat(Math.max(0, 3 - lives));
    hudSpd.textContent = `${Math.round(plane.speed)} kt`;
    hudAlt.textContent = `${Math.round(plane.y * 4.5)} m`;
    hudBoostBar.style.width = `${(plane.boostEnergy * 100).toFixed(0)}%`;
    const rollReady = 1 - Math.min(1, plane.barrelCooldown / 1.65);
    hudRollBar.style.width = `${(rollReady * 100).toFixed(0)}%`;
  }

  // Spawn Canyon Segments Ahead & Cleanly Prune Behind
  while (nextSpawnZ < plane.z + 1950) {
    spawnSegmentAt(nextSpawnZ);
    nextSpawnZ += 205;
  }
  for (let i = worldObjects.length - 1; i >= 0; i--) {
    if (worldObjects[i].z < plane.z - 90) {
      if (worldObjects[i].mesh) worldGroup.remove(worldObjects[i].mesh);
      worldObjects.splice(i, 1);
    }
  }

  // Update Continuous Scrolling 3D Canyon Corridor, Sky Dome & River/Cloud Floor
  updateCanyonRibbon(plane.z);
  skyDome.position.set(plane.x, plane.y, -plane.z);
  riverPlane.position.set(canyonCenterX(plane.z + 500), -4, -plane.z - 800);
  cloudSeaPlane.position.set(canyonCenterX(plane.z + 500), 6.5 + Math.sin(totalTime * 0.8) * 0.8, -plane.z - 800);

  // Position & Bank the 3D ASK-21 Mi Glider
  let visualRoll = plane.roll * 0.88;
  if (plane.barrelTimer > 0) {
    const prog = 1 - plane.barrelTimer / 0.62;
    visualRoll += prog * Math.PI * 2 * plane.barrelDir;
  }
  gliderRoot.position.set(plane.x, plane.y, -plane.z);
  // Three.js right-handed space: +X right, +Y up, -Z forward
  // Positive pitch (climb) -> +rotation.x; Positive roll (bank right) -> -rotation.z!
  gliderAttitude.rotation.set(plane.pitch * 0.78, -plane.roll * 0.16, -visualRoll);

  // Jet-Boost Flame & Wingtip Contrails
  boostFlame.visible = plane.boosting;
  if (plane.boosting) {
    boostFlame.scale.set(1, 1, 0.85 + Math.random() * 0.7);
  }
  barrelShieldMesh.visible = plane.invulnTimer > 0;
  if (plane.invulnTimer > 0) {
    barrelShieldMesh.rotation.z += dt * 7.5;
    barrelShieldMesh.rotation.x = Math.sin(totalTime * 10) * 0.28;
  }

  // Emit subtle white contrail puffs from both wingtips (±8.1m)
  if (Math.random() < (plane.boosting ? 0.95 : 0.45)) {
    for (const side of [-1, 1]) {
      const tipLocal = new THREE.Vector3(side * 8.1, 0.15, 0.6);
      tipLocal.applyEuler(gliderAttitude.rotation).add(gliderRoot.position);
      spawn3DParticle(
        tipLocal,
        new THREE.Vector3(0, 0.5, 8),
        plane.boosting ? 0xbae6fd : 0xffffff,
        plane.boosting ? 0.9 : 0.55,
        0.48,
        false
      );
    }
  }

  // Update 3D Wind Speed Streaks
  const speedNorm = Math.max(0, (plane.speed - 105) / 160);
  windMat.opacity = Math.min(0.65, speedNorm * 0.42 + (plane.boosting ? 0.25 : 0));
  windMat.color.setHex(plane.boosting ? 0x7dd3fc : 0xffffff);
  for (const w of windMeshes) {
    w.userData.dz -= plane.speed * dt * 1.45;
    if (w.userData.dz < -35) {
      w.userData.dz = 440 + Math.random() * 140;
      w.userData.ox = (Math.random() - 0.5) * 260;
      w.userData.oy = (Math.random() - 0.5) * 110;
    }
    w.position.set(plane.x + w.userData.ox, Math.max(10, plane.y + w.userData.oy), -plane.z - w.userData.dz);
    w.scale.z = plane.boosting ? 2.1 : 1.0 + speedNorm * 0.8;
  }

  // Chase Camera with Dynamic FOV, Smooth Follow & Subtle Roll Tilt!
  const targetFov = plane.boosting ? 73 : 60 + speedNorm * 7;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
  camera.updateProjectionMatrix();

  const shX = shakeAmt > 0.2 ? (Math.random() - 0.5) * shakeAmt * 0.45 : 0;
  const shY = shakeAmt > 0.2 ? (Math.random() - 0.5) * shakeAmt * 0.45 : 0;
  const camX = plane.x - Math.sin(plane.roll) * 3.8 + shX;
  const camY = plane.y + 5.2 - plane.pitch * 3.8 + shY;
  const camZ = -plane.z + 20.5 + (plane.boosting ? 2.0 : 0);

  camera.position.set(camX, camY, camZ);
  camera.lookAt(
    plane.x + Math.sin(plane.roll) * 16,
    plane.y + 0.8 + Math.sin(plane.pitch) * 36,
    -plane.z - 120
  );
  // Subtle horizon bank following roll (gentle for comfort while aircraft banks dramatically!)
  camera.rotateZ(-plane.roll * 0.22);

  // Move Sun Shadow Frustum with Player
  sunLight.position.set(plane.x + 120, plane.y + 180, -plane.z - 110);
  sunLight.target.position.set(plane.x, plane.y, -plane.z - 35);
}

// ==================== 2D AVIATION HUD OVERLAY ====================

function renderHudOverlay() {
  hctx.clearRect(0, 0, viewW, viewH);

  if (state === 'playing') {
    const cx = viewW * 0.5;
    const cy = viewH * 0.46;
    hctx.save();

    // Banked Artificial Horizon Pitch Ladder
    hctx.save();
    hctx.translate(cx, cy);
    hctx.rotate(-plane.roll * 0.55);
    const pOff = plane.pitch * 115;
    hctx.strokeStyle = 'rgba(52, 245, 168, 0.55)';
    hctx.lineWidth = 1.8;
    for (let i = -2; i <= 2; i++) {
      const y = pOff + i * 34;
      const w = i === 0 ? 72 : 40;
      hctx.beginPath();
      hctx.moveTo(-w, y); hctx.lineTo(-18, y);
      hctx.moveTo(18, y); hctx.lineTo(w, y);
      hctx.stroke();
    }
    hctx.restore();

    // Center Flight-Path Reticle
    hctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    hctx.lineWidth = 2;
    hctx.beginPath();
    hctx.arc(cx, cy, 8, 0, Math.PI * 2);
    hctx.moveTo(cx - 20, cy); hctx.lineTo(cx - 9, cy);
    hctx.moveTo(cx + 9, cy); hctx.lineTo(cx + 20, cy);
    hctx.moveTo(cx, cy - 9); hctx.lineTo(cx, cy - 17);
    hctx.stroke();

    // Top Bank Arc Indicator
    hctx.strokeStyle = 'rgba(125, 211, 252, 0.5)';
    hctx.lineWidth = 2;
    hctx.beginPath();
    hctx.arc(cx, cy, 128, -Math.PI * 0.72, -Math.PI * 0.28);
    hctx.stroke();

    const bAng = -Math.PI * 0.5 + plane.roll * 0.7;
    hctx.fillStyle = '#fde047';
    hctx.beginPath();
    hctx.arc(cx + Math.cos(bAng) * 128, cy + Math.sin(bAng) * 128, 5, 0, Math.PI * 2);
    hctx.fill();
    hctx.restore();
  }

  // Thermal Glow / Damage Vignette
  if (thermalGlow > 0.01) {
    hctx.fillStyle = `rgba(56, 189, 248, ${thermalGlow * 0.22})`;
    hctx.fillRect(0, 0, viewW, viewH);
  }
  if (damageFlash > 0.01) {
    hctx.fillStyle = `rgba(248, 113, 113, ${damageFlash * 0.34})`;
    hctx.fillRect(0, 0, viewW, viewH);
  }

  // Callouts
  callouts.forEach((c, idx) => {
    const a = Math.min(1, c.life / 0.35);
    const y = viewH * 0.24 - idx * 34 - (1 - c.life / c.maxLife) * 24;
    hctx.save();
    hctx.globalAlpha = a;
    hctx.font = `900 ${Math.round(26 * c.scale)}px -apple-system, sans-serif`;
    hctx.textAlign = 'center';
    hctx.strokeStyle = 'rgba(7, 17, 32, 0.88)';
    hctx.lineWidth = 6;
    hctx.strokeText(c.text, viewW * 0.5, y);
    hctx.fillStyle = c.color;
    hctx.fillText(c.text, viewW * 0.5, y);
    hctx.restore();
  });
}

// Main Loop
let lastNow = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;
  stepFlight(dt);
  renderer.render(scene, camera);
  renderHudOverlay();
}
requestAnimationFrame(loop);
