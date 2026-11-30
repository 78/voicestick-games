// 3D 海滨体感高尔夫 (Coastal Golf 3D PBR — Three.js 0.187.0 + Open-Source 3D Models & Poly Haven PBR)
// Verified open-source 3D assets (CC0):
// - Stage 1: Quaternius PalmTree_1.glb, PineTree_1.glb, Rock_1.glb
//            Poly Haven kloofendal_48d_partly_cloudy_puresky_1k.hdr, coast_sand_01 & grass_path_2 PBR maps
// - Stage 2: Poly Haven coastal_cliff_01, coast_rocks_01 + Quaternius ships_pack/BoatWSail.glb

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { VoiceStickGameShell } from '../shared/game-shell.js';
import { CLUBS, COURSES } from './courses.js';

// ---------------------------------------------------------------------------
// Verified Open-Source Asset CDNs & Standard Poly Haven URL Modifier
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// World Space Constants & Math Helpers (Exact 1200 x 720 courses.js mapping)
// ---------------------------------------------------------------------------
const WORLD_W = 1200;
const WORLD_H = 720;
const TERRAIN_MIN_X = -80;
const TERRAIN_MAX_X = 1280;
const TERRAIN_MIN_Y = -80;
const TERRAIN_MAX_Y = 800;
const TERRAIN_SPAN_X = TERRAIN_MAX_X - TERRAIN_MIN_X; // 1360
const TERRAIN_SPAN_Y = TERRAIN_MAX_Y - TERRAIN_MIN_Y; // 880

const WORLD_SCALE = 0.25;  // 1200 x 720 world units -> 300m x 180m in 3D space
const HEIGHT_SCALE = 0.17; // Ball flight vertical height scale
const BALL_RADIUS = 0.30;  // Crisp readable hero 3D golf ball

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function smin(a, b, k) {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b * (1 - h) + a * h - k * h * (1 - h);
}

function wxTo3D(wx) {
  return (wx - 600) * WORLD_SCALE;
}

function wyTo3D(wy) {
  return (wy - 360) * WORLD_SCALE;
}

function ellipseNormDist(px, py, e) {
  const dx = px - e.x;
  const dy = py - e.y;
  const c = Math.cos(-(e.rot || 0));
  const s = Math.sin(-(e.rot || 0));
  const rx = dx * c - dy * s;
  const ry = dx * s + dy * c;
  return Math.sqrt((rx * rx) / (e.rx * e.rx) + (ry * ry) / (e.ry * e.ry));
}

function pointInEllipse(px, py, e) {
  const dx = px - e.x;
  const dy = py - e.y;
  const c = Math.cos(-(e.rot || 0));
  const s = Math.sin(-(e.rot || 0));
  const rx = dx * c - dy * s;
  const ry = dx * s + dy * c;
  return (rx * rx) / (e.rx * e.rx) + (ry * ry) / (e.ry * e.ry) <= 1;
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// DOM & Dual Canvas Refs (100% Preserved DOM IDs)
// ---------------------------------------------------------------------------
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('golf-loading');

const windCanvas = document.getElementById('wind-compass');
const windCtx = windCanvas.getContext('2d');
const elevCanvas = document.getElementById('elev-mini');
const elevCtx = elevCanvas.getContext('2d');

const hudHole = document.getElementById('hud-hole');
const hudEnv = document.getElementById('hud-env');
const hudControls = document.getElementById('hud-controls');
const hudHoleNum = document.getElementById('hud-hole-num');
const hudHoleName = document.getElementById('hud-hole-name');
const hudPar = document.getElementById('hud-par');
const hudStroke = document.getElementById('hud-stroke');
const hudDist = document.getElementById('hud-dist');
const hudTotal = document.getElementById('hud-total');
const hudWind = document.getElementById('hud-wind');
const hudLie = document.getElementById('hud-lie');
const hudElev = document.getElementById('hud-elev');

const powerFill = document.getElementById('power-fill');
const powerVal = document.getElementById('power-val');
const curveDot = document.getElementById('curve-dot');
const curveVal = document.getElementById('curve-val');

const overlayStart = document.getElementById('overlay-start');
const overlayEnd = document.getElementById('overlay-end');
const overlayScorecard = document.getElementById('overlay-scorecard');
const scorecardTable = document.getElementById('scorecard-table');
const endScorecardTable = document.getElementById('end-scorecard-table');
const endBadge = document.getElementById('end-badge');
const endTitle = document.getElementById('end-title');
const endSub = document.getElementById('end-sub');

const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const btnScorecard = document.getElementById('btn-scorecard');
const btnCloseScorecard = document.getElementById('btn-close-scorecard');
const clubButtons = Array.from(document.querySelectorAll('#club-bar .gf-club'));

let W = window.innerWidth;
let H = window.innerHeight;
let DPR = Math.min(window.devicePixelRatio || 1, 2);

// Minimap inset geometry (top-right below #hud-env, exact 5:3 world aspect!)
function getMinimapRect() {
  const mw = W < 860 ? 170 : 220;
  const mh = Math.round(mw * (WORLD_H / WORLD_W));
  return {
    x: W - mw - 16,
    y: W < 720 ? 74 : 154,
    w: mw,
    h: mh,
  };
}

// ---------------------------------------------------------------------------
// Game State (Preserves 100% of 9-Hole Logic & StickS3 Swing State Machine)
// ---------------------------------------------------------------------------
const state = {
  phase: 'menu', // 'menu' | 'aim' | 'charging' | 'flight' | 'hole_done' | 'ended'
  holeIndex: 0,
  scores: Array(COURSES.length).fill(null),
  strokes: 0,
  clubIndex: 0,
  aimAngle: 0,
  wind: { speed: 3.0, angle: 0 },
  yardsPerUnit: 0.25,
  aerialScout: false, // Press V to toggle elevated links overview camera

  // Ball physics (logical 1200x720 + z height)
  ball: {
    x: 210,
    y: 400,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    curveAccel: 0,
    lastSafeX: 210,
    lastSafeY: 400,
    lie: 'tee', // 'tee' | 'fairway' | 'green' | 'rough' | 'bunker' | 'water'
    trail: [],
    bounces: 0,
    inCup: false,
    spin: 0,
    spinAxisX: 0,
    spinAxisZ: 1,
  },

  // Shot Power & Curve state
  power: 0,
  powerDir: 1,
  curve: 0,
  spaceCharging: false,
  mouseCharging: false,

  // 3D Club Swing Animation State
  swingAnim: {
    active: false,
    t: 0,
    startBackAngle: -1.1,
    maxFollow: 1.75,
    isPutter: false,
  },
  flightTime: 0,

  // IMU Swing State Machine
  imuActive: false,
  imuSecondaryHeld: false,
  imuSwingPhase: 'idle', // 'idle' | 'backswing' | 'downswing'
  imuBackswingAt: 0,
  imuPeakGyro: 0,
  imuPeakRoll: 0,
  imuPeakEndAt: 0,
  imuCooldownUntil: 0,

  // HUD / Visual FX
  popups: [],
  holePauseTimer: 0,
  shake: 0,
  keysDown: new Set(),
};

function currentHole() {
  return COURSES[state.holeIndex];
}

function currentClub() {
  return CLUBS[state.clubIndex];
}

// ---------------------------------------------------------------------------
// Surface Detection & Continuous 3D Terrain Elevation Function
// ---------------------------------------------------------------------------
function getSurfaceAt(x, y, hole = currentHole()) {
  if (pointInEllipse(x, y, hole.green)) return 'green';
  for (const wz of hole.waterZones) {
    if (pointInEllipse(x, y, wz)) return 'water';
  }
  for (const b of hole.bunkers) {
    if (pointInEllipse(x, y, b)) return 'bunker';
  }
  for (const fw of hole.fairways) {
    if (pointInEllipse(x, y, fw)) return 'fairway';
  }
  for (const isl of hole.islands) {
    if (pointInEllipse(x, y, isl)) return 'rough';
  }
  return 'water';
}

function sampleHoleElevation(wx, wy, hole) {
  const dx = hole.cup.x - hole.tee.x;
  const dy = hole.cup.y - hole.tee.y;
  const lenSq = dx * dx + dy * dy || 1;
  const t = clamp(((wx - hole.tee.x) * dx + (wy - hole.tee.y) * dy) / lenSq, 0, 1);
  const pts = hole.elevation;
  const f = t * (pts.length - 1);
  const i0 = Math.floor(f);
  const i1 = Math.min(pts.length - 1, i0 + 1);
  const u = f - i0;
  const su = u * u * (3 - 2 * u);
  return pts[i0] * (1 - su) + pts[i1] * su;
}

function getTerrainHeight(wx, wy, hole = currentHole()) {
  // 1. Smoothly united coastal island distance
  let minIslD = 9.0;
  for (let i = 0; i < hole.islands.length; i++) {
    const d = ellipseNormDist(wx, wy, hole.islands[i]);
    minIslD = i === 0 ? d : smin(minIslD, d, 0.08);
  }
  // Subtle organic coastline irregularity outside exact playable land boundary
  const coastWobble =
    minIslD > 1.03
      ? (Math.sin(wx * 0.024 + wy * 0.017) * 0.032 + Math.cos(wx * 0.041 - wy * 0.029) * 0.018) *
        smoothstep(1.03, 1.12, minIslD)
      : 0;
  const effIslD = minIslD + coastWobble;
  const landFactor = 1 - smoothstep(0.95, 1.17, effIslD);

  // 2. Inner water lagoon depressions
  let lagoonCut = 0;
  for (const wz of hole.waterZones) {
    const dw = ellipseNormDist(wx, wy, wz);
    lagoonCut = Math.max(lagoonCut, 1 - smoothstep(0.90, 1.15, dw));
  }
  const effectiveLand = landFactor * (1 - lagoonCut);

  // 3. Underwater seabed shelf to shoreline slope
  if (effectiveLand <= 0.001) {
    return -5.2;
  }

  // 4. Playable land elevation driven by hole.elevation + links contours
  const elevM = sampleHoleElevation(wx, wy, hole);
  let landY = 1.45 + elevM * 0.72;

  let fwMask = 0;
  for (const fw of hole.fairways) {
    fwMask = Math.max(fwMask, 1 - smoothstep(0.84, 1.08, ellipseNormDist(wx, wy, fw)));
  }
  const gDist = ellipseNormDist(wx, wy, hole.green);
  const greenMask = 1 - smoothstep(0.84, 1.10, gDist);
  const teeDist = Math.hypot(wx - hole.tee.x, wy - hole.tee.y);
  const teeFlat = 1 - smoothstep(20, 46, teeDist);

  // Rolling links dunes in rough, gentler undulation on fairway
  const linksWave =
    Math.sin(wx * 0.0105 + wy * 0.0078) * 0.62 +
    Math.cos(wx * 0.0185 - wy * 0.0145) * 0.34;
  const roughMask = effectiveLand * (1 - fwMask) * (1 - greenMask) * (1 - teeFlat);
  landY += roughMask * (0.95 + linksWave * 0.85);
  landY += fwMask * (1 - greenMask) * (1 - teeFlat) * (linksWave * 0.28);

  // Elevated level championship tee box pad
  landY += teeFlat * 0.42;

  // Slightly crowned putting green tilted smoothly along authentic slopeX / slopeY!
  if (greenMask > 0.001) {
    const slopeDelta =
      -((wx - hole.green.x) * hole.green.slopeX + (wy - hole.green.y) * hole.green.slopeY) * 0.22;
    landY += greenMask * (0.36 + clamp(slopeDelta, -0.75, 0.75));
  }

  // Sunken sand bunkers with subtle grassy lip rims
  for (const b of hole.bunkers) {
    const db = ellipseNormDist(wx, wy, b);
    if (db < 1.28) {
      if (db < 1.0) {
        const bowl = 1 - smoothstep(0.38, 1.0, db);
        landY -= bowl * 1.08;
      }
      if (db > 0.90 && db < 1.26) {
        const rimT = (db - 0.90) / 0.36;
        landY += Math.sin(rimT * Math.PI) * 0.34 * (1 - greenMask);
      }
    }
  }
  landY = Math.max(0.45, landY);

  // Blend smoothly from deep seabed (-5.2m) -> shallow golden shelf (-0.25m) -> beach -> upland
  const seabedToShore = -5.2 + 5.0 * smoothstep(0.0, 0.44, effectiveLand);
  const shoreBlend = smoothstep(0.36, 0.96, effectiveLand);
  return seabedToShore * (1 - shoreBlend) + landY * shoreBlend;
}

function distToCupYards() {
  const hole = currentHole();
  const d = Math.hypot(hole.cup.x - state.ball.x, hole.cup.y - state.ball.y);
  return Math.max(1, Math.round(d * state.yardsPerUnit));
}

function selectClub(idx) {
  state.clubIndex = ((idx % CLUBS.length) + CLUBS.length) % CLUBS.length;
  clubButtons.forEach((btn, i) => btn.classList.toggle('active', i === state.clubIndex));
  updateClubMeshSelection();
}

function autoSuggestClub() {
  const lie = state.ball.lie;
  const distY = distToCupYards();
  if (lie === 'green' || distY <= 26) {
    selectClub(3); // Putter
  } else if (lie === 'bunker' || distY <= 88) {
    selectClub(2); // Wedge
  } else if (distY <= 172) {
    selectClub(1); // 7-Iron
  } else {
    selectClub(0); // Driver
  }
}

// ---------------------------------------------------------------------------
// Three.js 0.187.0 PBR Renderer, Sky, Lighting & Asset Loaders
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x7cc4f0);
scene.fog = new THREE.FogExp2(0xc4e4f7, 0.00105);

const camera = new THREE.PerspectiveCamera(56, W / H, 0.25, 2200);
scene.add(camera);

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();

// Standard local Draco + Poly Haven URL Modifier (from verified catalog)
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

// Crisp Sunlit Coastal Links Lighting
const hemiLight = new THREE.HemisphereLight(0xdff4ff, 0x3b6e4c, 1.05);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff4dc, 2.75);
sunLight.position.set(85, 118, -72);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 360;
const shLim = 52;
sunLight.shadow.camera.left = -shLim;
sunLight.shadow.camera.right = shLim;
sunLight.shadow.camera.top = shLim;
sunLight.shadow.camera.bottom = -shLim;
sunLight.shadow.bias = -0.0005;
sunLight.shadow.normalBias = 0.04;
scene.add(sunLight);
scene.add(sunLight.target);

// Instant Frame-1 Sunlit Coastal Sky Dome Fallback (replaced seamlessly when HDRI mounts)
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(1850, 32, 20),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x1f6bb8) },
      midColor: { value: new THREE.Color(0x6ec0ed) },
      horizonColor: { value: new THREE.Color(0xe6f4fb) },
      sunDir: { value: new THREE.Vector3(0.54, 0.56, -0.62).normalize() },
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
        col += vec3(1.0, 0.96, 0.84) * pow(sunAmt, 16.0) * 0.35;
        col += vec3(1.0, 0.98, 0.92) * pow(sunAmt, 240.0) * 1.1;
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

// ---------------------------------------------------------------------------
// Universal Open-Source 3D Model Normalizer
// ---------------------------------------------------------------------------
function fitModel(
  srcScene,
  targetSize,
  { groundBottom = true, rotY = 0, castShadow = false, receiveShadow = true, scaleAxis = 'max' } = {}
) {
  const wrap = new THREE.Group();
  const inner = srcScene.clone(true);
  inner.rotation.y = rotY;
  inner.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner);
  const size = new THREE.Vector3();
  box.getSize(size);
  const refDim = scaleAxis === 'y' ? (size.y || 1) : (Math.max(size.x, size.y, size.z) || 1);
  const sc = targetSize / refDim;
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
      o.receiveShadow = receiveShadow;
    }
  });
  wrap.add(inner);
  return wrap;
}

// ---------------------------------------------------------------------------
// Procedural PBR Detail Maps (Ocean Waves, Golf Ball Dimples, Flag Pennant)
// ---------------------------------------------------------------------------
function makeOceanNormalTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const d = img.data;
  const tau = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Seamless multi-wave partial derivatives for crisp sparkling ocean ripples
      const dhdx =
        Math.cos((u * 3 + v * 1) * tau) * 0.42 +
        Math.cos((u * 7 - v * 4) * tau) * 0.28 +
        Math.cos((u * 13 + v * 9) * tau) * 0.16;
      const dhdy =
        Math.sin((v * 4 - u * 2) * tau) * 0.40 +
        Math.sin((v * 8 + u * 5) * tau) * 0.26 +
        Math.sin((v * 14 - u * 11) * tau) * 0.16;
      const nx = clamp(-dhdx * 0.55, -1, 1);
      const ny = clamp(-dhdy * 0.55, -1, 1);
      const nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny));
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(62, 62);
  tex.anisotropy = 4;
  return tex;
}

function makeGolfBallTextures() {
  // Dimple bump map
  const bw = 512;
  const bh = 256;
  const bc = document.createElement('canvas');
  bc.width = bw;
  bc.height = bh;
  const bg = bc.getContext('2d');
  bg.fillStyle = '#f2f2f2';
  bg.fillRect(0, 0, bw, bh);

  const rows = 14;
  for (let r = 1; r < rows; r++) {
    const v = r / rows;
    const latFactor = Math.sin(v * Math.PI);
    const cols = Math.max(8, Math.round(30 * latFactor));
    const y = v * bh;
    const rx = (bw / cols) * 0.38;
    const ry = (bh / rows) * 0.38;
    for (let c = 0; c < cols; c++) {
      const x = ((c + (r % 2) * 0.5) / cols) * bw;
      const grad = bg.createRadialGradient(x, y, 0.5, x, y, Math.max(rx, ry));
      grad.addColorStop(0, '#4a4a4a');
      grad.addColorStop(0.62, '#9a9a9a');
      grad.addColorStop(1, '#f2f2f2');
      bg.fillStyle = grad;
      bg.beginPath();
      bg.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      bg.fill();
    }
  }
  const bumpTex = new THREE.CanvasTexture(bc);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.ClampToEdgeWrapping;

  // Clean pro-tour ball albedo with subtle seam line & emerald tour mark
  const ac = document.createElement('canvas');
  ac.width = 512;
  ac.height = 256;
  const ag = ac.getContext('2d');
  ag.fillStyle = '#fbfdff';
  ag.fillRect(0, 0, 512, 256);
  ag.fillStyle = '#0f172a';
  ag.font = '900 18px -apple-system, sans-serif';
  ag.textAlign = 'center';
  ag.fillText('VOICESTICK', 256, 124);
  ag.fillStyle = '#16a34a';
  ag.fillRect(210, 132, 92, 4);
  ag.fillStyle = '#ef4444';
  ag.font = '800 15px -apple-system, sans-serif';
  ag.fillText('TOUR 1', 256, 152);
  const albedoTex = new THREE.CanvasTexture(ac);
  albedoTex.colorSpace = THREE.SRGBColorSpace;
  return { albedoTex, bumpTex };
}

function makeFlagPennantTexture(holeNum) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 148;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 256, 148);
  grad.addColorStop(0, '#dc2626');
  grad.addColorStop(0.55, '#ef4444');
  grad.addColorStop(1, '#b91c1c');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 148);

  // Crisp championship gold top/bottom trim stripes
  g.fillStyle = '#fde047';
  g.fillRect(0, 8, 256, 8);
  g.fillRect(0, 132, 256, 8);

  // Subtle hole number crest
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(92, 74, 38, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#b91c1c';
  g.font = '900 46px -apple-system, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(holeNum), 92, 76);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeSoftShadowBlobTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// ---------------------------------------------------------------------------
// Sparkling Animated 3D Coastal Ocean
// ---------------------------------------------------------------------------
const oceanNormalTex = makeOceanNormalTexture();
const oceanMat = new THREE.MeshPhysicalMaterial({
  color: 0x0b7da6,
  roughness: 0.14,
  metalness: 0.16,
  clearcoat: 1.0,
  clearcoatRoughness: 0.06,
  normalMap: oceanNormalTex,
  normalScale: new THREE.Vector2(0.55, 0.55),
  transparent: true,
  opacity: 0.85,
  envMapIntensity: 1.45,
});
const oceanMesh = new THREE.Mesh(new THREE.PlaneGeometry(2800, 2800, 1, 1), oceanMat);
oceanMesh.rotation.x = -Math.PI / 2;
oceanMesh.position.y = 0.0;
oceanMesh.receiveShadow = true;
scene.add(oceanMesh);

// Deep ocean backdrop floor beneath outer transparent water so horizon never reveals void
const deepSeaFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(3200, 3200, 1, 1),
  new THREE.MeshBasicMaterial({ color: 0x063b5c })
);
deepSeaFloor.rotation.x = -Math.PI / 2;
deepSeaFloor.position.y = -6.2;
scene.add(deepSeaFloor);

// ---------------------------------------------------------------------------
// Open-Source 3D Model & Poly Haven PBR Texture Bank
// ---------------------------------------------------------------------------
const assetBank = {
  palm: null,
  pine: null,
  rock1: null,
  cliff: null,
  coastRocks: null,
  sailboat: null,
  grassDiffImg: null,
  grassNormTex: null,
  sandDiffImg: null,
  sandNormTex: null,
  stage1Done: false,
};

// ---------------------------------------------------------------------------
// Dynamic Per-Hole 3D Terrain Mesh + Course Splat PBR Albedo Texture
// ---------------------------------------------------------------------------
const holeGroup = new THREE.Group();
scene.add(holeGroup);

const distantSceneryGroup = new THREE.Group();
scene.add(distantSceneryGroup);

const GRID_COLS = 148;
const GRID_ROWS = 96;

const terrainGeo = new THREE.BufferGeometry();
const terrainVertCount = (GRID_COLS + 1) * (GRID_ROWS + 1);
const terrainPositions = new Float32Array(terrainVertCount * 3);
const terrainUvs0 = new Float32Array(terrainVertCount * 2);
const terrainUvs1 = new Float32Array(terrainVertCount * 2);
const terrainIndices = [];

for (let iz = 0; iz <= GRID_ROWS; iz++) {
  const vz = iz / GRID_ROWS;
  for (let ix = 0; ix <= GRID_COLS; ix++) {
    const ux = ix / GRID_COLS;
    const vi = iz * (GRID_COLS + 1) + ix;
    terrainUvs0[vi * 2] = ux;
    // flipY = true on CanvasTexture: v=1 maps to top (wy = TERRAIN_MIN_Y, iz=0), v=0 maps to bottom!
    terrainUvs0[vi * 2 + 1] = 1 - vz;
    terrainUvs1[vi * 2] = ux * 34;
    terrainUvs1[vi * 2 + 1] = vz * 22;
  }
}

for (let iz = 0; iz < GRID_ROWS; iz++) {
  for (let ix = 0; ix < GRID_COLS; ix++) {
    const a = iz * (GRID_COLS + 1) + ix;
    const b = a + 1;
    const c = a + (GRID_COLS + 1);
    const d = c + 1;
    // Strictly +Y UP normals: (c - a) x (b - a) = (0, +dz*dx, 0)
    terrainIndices.push(a, c, b, b, c, d);
  }
}

terrainGeo.setAttribute('position', new THREE.BufferAttribute(terrainPositions, 3));
terrainGeo.setAttribute('uv', new THREE.BufferAttribute(terrainUvs0, 2));
terrainGeo.setAttribute('uv1', new THREE.BufferAttribute(terrainUvs1, 2));
terrainGeo.setIndex(terrainIndices);

// Offscreen 2048x1280 high-resolution PBR course splat albedo canvas
const courseCanvas = document.createElement('canvas');
courseCanvas.width = 2048;
courseCanvas.height = 1280;
const courseCtx = courseCanvas.getContext('2d');
const courseAlbedoTex = new THREE.CanvasTexture(courseCanvas);
courseAlbedoTex.colorSpace = THREE.SRGBColorSpace;
courseAlbedoTex.anisotropy = 8;

const terrainMat = new THREE.MeshStandardMaterial({
  map: courseAlbedoTex,
  roughness: 0.87,
  metalness: 0.02,
});

const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
terrainMesh.receiveShadow = true;
terrainMesh.castShadow = false;
scene.add(terrainMesh);

function paintTiledPattern(ctx2d, img, scale, alpha, compOp = 'source-over') {
  if (!img || !img.complete || !img.naturalWidth) return false;
  ctx2d.save();
  ctx2d.globalAlpha = alpha;
  ctx2d.globalCompositeOperation = compOp;
  const pat = ctx2d.createPattern(img, 'repeat');
  if (pat) {
    const m = new DOMMatrix().scale(scale, scale);
    if (pat.setTransform) pat.setTransform(m);
    ctx2d.fillStyle = pat;
    ctx2d.fillRect(TERRAIN_MIN_X, TERRAIN_MIN_Y, TERRAIN_SPAN_X, TERRAIN_SPAN_Y);
  }
  ctx2d.restore();
  return true;
}

function rebuildCourseTexture(hole) {
  const cw = courseCanvas.width;
  const ch = courseCanvas.height;
  const g = courseCtx;

  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  // 1. Deep golden-tan sandy seabed base (shimmers under translucent turquoise water!)
  g.fillStyle = '#a8946c';
  g.fillRect(0, 0, cw, ch);

  // Map logical course coordinates (TERRAIN_MIN_X..TERRAIN_MAX_X, TERRAIN_MIN_Y..TERRAIN_MAX_Y) -> canvas pixels
  const sx = cw / TERRAIN_SPAN_X;
  const sy = ch / TERRAIN_SPAN_Y;
  g.scale(sx, sy);
  g.translate(-TERRAIN_MIN_X, -TERRAIN_MIN_Y);

  // Helper to clip union of ellipses cleanly (moveTo prevents bridge segments between islands!)
  const traceEllipses = (list, pad = 0) => {
    g.beginPath();
    for (const e of list) {
      g.save();
      g.translate(e.x, e.y);
      g.rotate(e.rot || 0);
      g.moveTo(e.rx + pad, 0);
      g.ellipse(0, 0, e.rx + pad, e.ry + pad, 0, 0, Math.PI * 2);
      g.restore();
    }
  };

  // 2. Shallow sandy turquoise shelf + bright sunlit beach ring around islands
  g.save();
  traceEllipses(hole.islands, 44);
  g.fillStyle = '#d9c598';
  g.fill();
  g.clip();
  paintTiledPattern(g, assetBank.sandDiffImg, 0.22, 0.55);
  g.restore();

  g.save();
  traceEllipses(hole.islands, 14);
  g.fillStyle = '#ead8ae';
  g.fill();
  g.clip();
  paintTiledPattern(g, assetBank.sandDiffImg, 0.18, 0.62);
  g.restore();

  // 3. Lush Coastal Links Rough Turf (islands)
  g.save();
  traceEllipses(hole.islands, 0);
  g.fillStyle = '#1f6a36';
  g.fill();
  g.clip();
  // Subtle coastal links wild grass patches
  const rand = seededRand(hole.num * 9973 + 17);
  for (let i = 0; i < 240; i++) {
    const px = rand() * WORLD_W;
    const py = rand() * WORLD_H;
    const pr = 14 + rand() * 36;
    g.fillStyle = i % 2 === 0 ? 'rgba(22, 82, 41, 0.35)' : 'rgba(56, 136, 62, 0.28)';
    g.beginPath();
    g.arc(px, py, pr, 0, Math.PI * 2);
    g.fill();
  }
  paintTiledPattern(g, assetBank.grassDiffImg, 0.18, 0.36, 'overlay');
  paintTiledPattern(g, assetBank.grassDiffImg, 0.16, 0.18, 'source-over');
  g.restore();

  // 4. Championship Mowed-Stripe Fairways
  const holeAngle = Math.atan2(hole.cup.y - hole.tee.y, hole.cup.x - hole.tee.x);
  g.save();
  traceEllipses(hole.fairways, 3);
  g.fillStyle = '#257d3d';
  g.fill();
  g.restore();

  g.save();
  traceEllipses(hole.fairways, 0);
  g.fillStyle = '#32a44a';
  g.fill();
  g.clip();

  // Crisp alternating mower stripes angled naturally across the hole line
  g.save();
  g.translate(600, 360);
  g.rotate(holeAngle + 0.14);
  const stripeW = 22;
  for (let x = -900; x <= 900; x += stripeW * 2) {
    g.fillStyle = 'rgba(176, 245, 132, 0.22)';
    g.fillRect(x, -700, stripeW, 1400);
    g.fillStyle = 'rgba(14, 72, 34, 0.12)';
    g.fillRect(x + stripeW, -700, stripeW, 1400);
  }
  g.restore();
  paintTiledPattern(g, assetBank.grassDiffImg, 0.14, 0.26, 'overlay');
  g.restore();

  // 5. Inner Water Lagoons (golden-sandy bank fading into dark teal seabed!)
  for (const wz of hole.waterZones) {
    g.save();
    g.translate(wz.x, wz.y);
    g.rotate(wz.rot || 0);
    g.beginPath();
    g.ellipse(0, 0, wz.rx + 12, wz.ry + 12, 0, 0, Math.PI * 2);
    g.fillStyle = '#d6c193';
    g.fill();
    g.beginPath();
    g.ellipse(0, 0, wz.rx, wz.ry, 0, 0, Math.PI * 2);
    const wg = g.createRadialGradient(0, 0, 6, 0, 0, Math.max(wz.rx, wz.ry));
    wg.addColorStop(0, '#0d4e66');
    wg.addColorStop(0.75, '#19728f');
    wg.addColorStop(1, '#c8b384');
    g.fillStyle = wg;
    g.fill();
    g.restore();
  }

  // 6. Sculpted Sand Bunkers with Lip Shadows & Hand-Raked Contours
  for (const b of hole.bunkers) {
    g.save();
    g.translate(b.x, b.y);
    g.rotate(b.rot || 0);
    // Grassy lip edge shading
    g.beginPath();
    g.ellipse(0, 0, b.rx + 4.5, b.ry + 4.5, 0, 0, Math.PI * 2);
    g.fillStyle = '#246c35';
    g.fill();
    // Inner bunker shadow wall
    g.beginPath();
    g.ellipse(0, 0, b.rx, b.ry, 0, 0, Math.PI * 2);
    g.fillStyle = '#c4a76e';
    g.fill();
    g.clip();
    // Bright sunlit bunker floor offset slightly for realistic lip shadow
    g.beginPath();
    g.ellipse(2.5, 3.5, b.rx * 0.92, b.ry * 0.88, 0, 0, Math.PI * 2);
    g.fillStyle = '#efe0b6';
    g.fill();
    // Subtle concentric sand rake lines
    g.strokeStyle = 'rgba(180, 146, 86, 0.34)';
    g.lineWidth = 1.6;
    for (let k = 0.25; k <= 0.85; k += 0.2) {
      g.beginPath();
      g.ellipse(2, 2.5, b.rx * k, b.ry * k, 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();

    // Real Poly Haven coast_sand_01 grain inside bunker
    g.save();
    g.beginPath();
    g.save();
    g.translate(b.x, b.y);
    g.rotate(b.rot || 0);
    g.ellipse(0, 0, b.rx, b.ry, 0, 0, Math.PI * 2);
    g.restore();
    g.clip();
    paintTiledPattern(g, assetBank.sandDiffImg, 0.14, 0.56);
    g.restore();
  }

  // 7. Putting Green (Collar Apron + Fine Velvety Mowed Stripes + Subtle Break Grid)
  const gr = hole.green;
  g.save();
  g.translate(gr.x, gr.y);
  g.rotate(gr.rot || 0);
  // Manicured collar/fringe
  g.beginPath();
  g.ellipse(0, 0, gr.rx + 8.5, gr.ry + 8.5, 0, 0, Math.PI * 2);
  g.fillStyle = '#21833c';
  g.fill();

  // Putting green velvety surface
  g.beginPath();
  g.ellipse(0, 0, gr.rx, gr.ry, 0, 0, Math.PI * 2);
  g.fillStyle = '#4ad164';
  g.fill();
  g.clip();

  // Ultra-fine putting stripes
  for (let x = -gr.rx - 20; x <= gr.rx + 20; x += 18) {
    g.fillStyle = 'rgba(210, 255, 180, 0.24)';
    g.fillRect(x, -gr.ry - 20, 9, gr.ry * 2 + 40);
  }
  // Subtle green-reading slope grid cues
  g.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  g.lineWidth = 1.0;
  for (let x = -gr.rx; x <= gr.rx; x += 22) {
    g.beginPath();
    g.moveTo(x, -gr.ry);
    g.lineTo(x, gr.ry);
    g.stroke();
  }
  for (let y = -gr.ry; y <= gr.ry; y += 22) {
    g.beginPath();
    g.moveTo(-gr.rx, y);
    g.lineTo(gr.rx, y);
    g.stroke();
  }
  g.restore();

  // Subtle grass grain over green
  g.save();
  g.beginPath();
  g.save();
  g.translate(gr.x, gr.y);
  g.rotate(gr.rot || 0);
  g.ellipse(0, 0, gr.rx, gr.ry, 0, 0, Math.PI * 2);
  g.restore();
  g.clip();
  paintTiledPattern(g, assetBank.grassDiffImg, 0.10, 0.15, 'overlay');
  g.restore();

  // 8. Manicured Championship Tee Box Pad
  g.save();
  g.translate(hole.tee.x, hole.tee.y);
  g.rotate(holeAngle);
  g.fillStyle = '#248440';
  g.fillRect(-18, -22, 36, 44);
  g.fillStyle = '#48c760';
  g.fillRect(-14, -18, 28, 36);
  g.restore();

  g.restore();
  courseAlbedoTex.needsUpdate = true;
}

function rebuildTerrainGeometry(hole) {
  let pIdx = 0;
  for (let iz = 0; iz <= GRID_ROWS; iz++) {
    const wy = TERRAIN_MIN_Y + (iz / GRID_ROWS) * TERRAIN_SPAN_Y;
    const z3 = wyTo3D(wy);
    for (let ix = 0; ix <= GRID_COLS; ix++) {
      const wx = TERRAIN_MIN_X + (ix / GRID_COLS) * TERRAIN_SPAN_X;
      const x3 = wxTo3D(wx);
      const y3 = getTerrainHeight(wx, wy, hole);
      terrainPositions[pIdx++] = x3;
      terrainPositions[pIdx++] = y3;
      terrainPositions[pIdx++] = z3;
    }
  }
  terrainGeo.attributes.position.needsUpdate = true;
  terrainGeo.computeVertexNormals();
  terrainGeo.computeBoundingSphere();
}

// ---------------------------------------------------------------------------
// Per-Hole 3D Props (Cup, Fluttering Pin Flag, Tee Markers, Trees, Rocks, Surf)
// ---------------------------------------------------------------------------
let flagClothMesh = null;
let flagClothBasePos = null;
let flagPivot = null;
let surfRingMeshes = [];
let holeTreeRefs = [];
let greenSlopeArrows = [];
let holePropGroup = new THREE.Group();
holeGroup.add(holePropGroup);

const cupMatDark = new THREE.MeshStandardMaterial({ color: 0x090f18, roughness: 0.95 });
const cupMatRim = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.1 });
const poleMatWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.25 });
const poleMatGold = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.72 });
const teeMarkerMat = new THREE.MeshPhysicalMaterial({ color: 0xfef9c3, roughness: 0.18, clearcoat: 1.0 });
const teeMarkerBaseMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.65 });
const surfRingMat = new THREE.MeshBasicMaterial({
  color: 0xe0f7ff,
  transparent: true,
  opacity: 0.38,
  side: THREE.DoubleSide,
  depthWrite: false,
});

function clearHoleProps() {
  while (holePropGroup.children.length > 0) {
    const child = holePropGroup.children[0];
    holePropGroup.remove(child);
  }
  if (flagClothMesh && flagClothMesh.material && flagClothMesh.material.map) {
    flagClothMesh.material.map.dispose();
    flagClothMesh.material.dispose();
  }
  if (flagClothMesh && flagClothMesh.geometry) {
    flagClothMesh.geometry.dispose();
  }
  flagClothMesh = null;
  flagClothBasePos = null;
  flagPivot = null;
  surfRingMeshes = [];
  holeTreeRefs = [];
  greenSlopeArrows = [];
}

function buildCupAndFlag(hole) {
  const cx = wxTo3D(hole.cup.x);
  const cz = wyTo3D(hole.cup.y);
  const cy = getTerrainHeight(hole.cup.x, hole.cup.y, hole);

  const cupRoot = new THREE.Group();
  cupRoot.position.set(cx, cy, cz);

  // Dark golf cup interior
  const holeCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.35, 24), cupMatDark);
  holeCyl.position.y = -0.11;
  cupRoot.add(holeCyl);

  // Crisp white cup liner rim flush with green
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.70, 0.08, 10, 28), cupMatRim);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.05;
  cupRoot.add(rim);

  // Sleek fiberglass flagstick with gold finial
  const poleH = 10.6;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, poleH, 10), poleMatWhite);
  pole.position.y = poleH * 0.5;
  pole.castShadow = true;
  cupRoot.add(pole);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), poleMatGold);
  finial.position.y = poleH + 0.08;
  cupRoot.add(finial);

  // Animated 3D Cloth Pennant rotating with live sea wind!
  flagPivot = new THREE.Group();
  flagPivot.position.y = poleH - 1.15;
  cupRoot.add(flagPivot);

  const flagGeo = new THREE.PlaneGeometry(3.8, 2.2, 14, 4);
  flagGeo.translate(1.9, 0, 0); // Attach left edge to pole
  const flagMat = new THREE.MeshStandardMaterial({
    map: makeFlagPennantTexture(hole.num),
    roughness: 0.55,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  flagClothMesh = new THREE.Mesh(flagGeo, flagMat);
  flagClothMesh.castShadow = true;
  flagClothBasePos = new Float32Array(flagGeo.attributes.position.array);
  flagPivot.add(flagClothMesh);

  holePropGroup.add(cupRoot);
}

function buildTeeMarkers(hole) {
  const angle = Math.atan2(hole.cup.y - hole.tee.y, hole.cup.x - hole.tee.x);
  const perpX = -Math.sin(angle);
  const perpY = Math.cos(angle);
  for (const side of [-1, 1]) {
    const mx = hole.tee.x + perpX * side * 14;
    const my = hole.tee.y + perpY * side * 14;
    const g = new THREE.Group();
    g.position.set(wxTo3D(mx), getTerrainHeight(mx, my, hole), wyTo3D(my));
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.42, 8), teeMarkerBaseMat);
    stem.position.y = 0.21;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), teeMarkerMat);
    orb.position.y = 0.48;
    orb.castShadow = true;
    g.add(stem, orb);
    holePropGroup.add(g);
  }
}

function buildGreenSlopeCues(hole) {
  const gr = hole.green;
  const mag = Math.hypot(gr.slopeX, gr.slopeY);
  if (mag < 0.005) return;
  const slopeAng = Math.atan2(gr.slopeY, gr.slopeX);
  const arrowGeo = new THREE.ConeGeometry(0.45, 1.35, 3);
  arrowGeo.rotateZ(-Math.PI / 2); // Tip points +X
  arrowGeo.scale(1, 0.14, 1);     // Flat glowing chevron on turf
  const arrowMat = new THREE.MeshBasicMaterial({
    color: 0xe0ffec,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  const offsets = [
    [-34, -22], [0, -24], [32, -20],
    [-32, 0], [32, 2],
    [-28, 24], [4, 24], [30, 22],
  ];
  for (let i = 0; i < offsets.length; i++) {
    const [ox, oy] = offsets[i];
    const wx = gr.x + ox;
    const wy = gr.y + oy;
    if (!pointInEllipse(wx, wy, gr)) continue;
    const m = new THREE.Mesh(arrowGeo, arrowMat);
    m.position.set(wxTo3D(wx), getTerrainHeight(wx, wy, hole) + 0.12, wyTo3D(wy));
    m.rotation.y = -slopeAng;
    m.userData = { baseWx: wx, baseWy: wy, phase: i * 0.7, slopeAng };
    holePropGroup.add(m);
    greenSlopeArrows.push(m);
  }
}

function buildShorelineSurfRings(hole) {
  for (let i = 0; i < hole.islands.length; i++) {
    const isl = hole.islands[i];
    const rx = (isl.rx + 18) * WORLD_SCALE;
    const ry = (isl.ry + 18) * WORLD_SCALE;
    const ringGeo = new THREE.RingGeometry(0.95, 1.07, 48);
    ringGeo.rotateX(-Math.PI / 2);
    ringGeo.scale(rx, 1, ry);
    const mesh = new THREE.Mesh(ringGeo, surfRingMat);
    mesh.position.set(wxTo3D(isl.x), 0.07, wyTo3D(isl.y));
    mesh.rotation.y = -(isl.rot || 0);
    mesh.userData = { phase: i * 1.6 };
    holePropGroup.add(mesh);
    surfRingMeshes.push(mesh);
  }
}

function populateHoleTreesAndRocks(hole) {
  // Remove previously mounted trees/rocks on this hole before remounting
  for (const ref of holeTreeRefs) {
    holePropGroup.remove(ref);
  }
  holeTreeRefs = [];

  const rand = seededRand(hole.num * 3571 + 41);

  // 1. Real 3D Trees at EVERY exact courses.js hole.trees position!
  hole.trees.forEach((tree, idx) => {
    // Hole 6 is 松林狗腿弯 (pine forest), other coastal holes mix tropical Palms & Monterey Pines!
    const wantPine = hole.num === 6 ? idx % 4 !== 0 : idx % 3 === 1;
    const src = wantPine ? (assetBank.pine || assetBank.palm) : (assetBank.palm || assetBank.pine);
    if (!src) return;

    const targetH = clamp(tree.r * 0.78, 15.5, 22.5);
    const treeMesh = fitModel(src, targetH, {
      groundBottom: true,
      rotY: rand() * Math.PI * 2,
      castShadow: true,
      receiveShadow: true,
      scaleAxis: 'y',
    });
    const ty = getTerrainHeight(tree.x, tree.y, hole);
    treeMesh.position.set(wxTo3D(tree.x), ty - 0.38, wyTo3D(tree.y));
    treeMesh.userData = { swayPhase: idx * 1.3 + rand() * 3 };
    holePropGroup.add(treeMesh);
    holeTreeRefs.push(treeMesh);
  });

  // 2. Lush Scenic Perimeter Palms/Pines & Shoreline Rocks (strictly outside fairways/green/bunkers/corridor!)
  const palmOrPine = assetBank.palm || assetBank.pine;
  const rockSrc = assetBank.coastRocks || assetBank.rock1;
  const distToSegment = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy || 1;
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  };

  for (let i = 0; i < hole.islands.length; i++) {
    const isl = hole.islands[i];
    // Coastal perimeter rocks tucked around island shorelines
    if (rockSrc) {
      const rockCount = 5;
      for (let k = 0; k < rockCount; k++) {
        const ang = (k / rockCount) * Math.PI * 2 + rand() * 0.65;
        const rMul = 1.03 + rand() * 0.11;
        const rxL = Math.cos(ang) * isl.rx * rMul;
        const ryL = Math.sin(ang) * isl.ry * rMul;
        const cosR = Math.cos(isl.rot || 0);
        const sinR = Math.sin(isl.rot || 0);
        const wx = isl.x + rxL * cosR - ryL * sinR;
        const wy = isl.y + rxL * sinR + ryL * cosR;
        if (Math.hypot(wx - hole.tee.x, wy - hole.tee.y) < 75) continue;
        if (Math.hypot(wx - hole.cup.x, wy - hole.cup.y) < 75) continue;
        const usePhRock = assetBank.coastRocks && k % 2 === 0;
        const chosenRock = usePhRock ? assetBank.coastRocks : (assetBank.rock1 || assetBank.coastRocks);
        const rSize = usePhRock ? (7.5 + rand() * 5.5) : (4.2 + rand() * 4.0);
        const rock = fitModel(chosenRock, rSize, {
          groundBottom: true,
          rotY: rand() * Math.PI * 2,
          castShadow: false,
          receiveShadow: true,
        });
        const ryH = getTerrainHeight(wx, wy, hole);
        rock.position.set(wxTo3D(wx), Math.max(-0.5, ryH - 0.55), wyTo3D(wy));
        holePropGroup.add(rock);
        holeTreeRefs.push(rock);
      }
    }

    // Scenic perimeter palms framing outer rough edges well clear of flight lines
    if (palmOrPine) {
      const scenicCount = 4;
      for (let k = 0; k < scenicCount; k++) {
        const ang = (k / scenicCount) * Math.PI * 2 + 0.4 + rand() * 0.5;
        const rMul = 0.86 + rand() * 0.10;
        const rxL = Math.cos(ang) * isl.rx * rMul;
        const ryL = Math.sin(ang) * isl.ry * rMul;
        const cosR = Math.cos(isl.rot || 0);
        const sinR = Math.sin(isl.rot || 0);
        const wx = isl.x + rxL * cosR - ryL * sinR;
        const wy = isl.y + rxL * sinR + ryL * cosR;
        const surf = getSurfaceAt(wx, wy, hole);
        if (surf !== 'rough') continue;
        if (Math.hypot(wx - hole.tee.x, wy - hole.tee.y) < 88) continue;
        if (Math.hypot(wx - hole.cup.x, wy - hole.cup.y) < 92) continue;
        if (distToSegment(wx, wy, hole.tee.x, hole.tee.y, hole.cup.x, hole.cup.y) < 72) continue;
        const tooClose = hole.trees.some((t) => Math.hypot(wx - t.x, wy - t.y) < 42);
        if (tooClose) continue;

        const src = (k + i) % 3 === 0 ? (assetBank.pine || assetBank.palm) : (assetBank.palm || assetBank.pine);
        const scenicTree = fitModel(src, 14 + rand() * 7.5, {
          groundBottom: true,
          rotY: rand() * Math.PI * 2,
          castShadow: false,
          receiveShadow: true,
          scaleAxis: 'y',
        });
        scenicTree.position.set(wxTo3D(wx), getTerrainHeight(wx, wy, hole) - 0.45, wyTo3D(wy));
        scenicTree.userData = { swayPhase: (k + i) * 2.1 };
        holePropGroup.add(scenicTree);
        holeTreeRefs.push(scenicTree);
      }
    }
  }
}

function rebuildHole3D(hole) {
  rebuildTerrainGeometry(hole);
  rebuildCourseTexture(hole);
  clearHoleProps();
  buildCupAndFlag(hole);
  buildTeeMarkers(hole);
  buildGreenSlopeCues(hole);
  buildShorelineSurfRings(hole);
  populateHoleTreesAndRocks(hole);
}

// ---------------------------------------------------------------------------
// Distant Horizon Coastal Cliffs, Headland Rocks & Animated Sailboats (Stage 2)
// ---------------------------------------------------------------------------
const sailboats = [];
let distantCliffsMounted = false;
let sailboatsMounted = false;

function mountDistantCliffs() {
  if (distantCliffsMounted || !assetBank.cliff) return;
  distantCliffsMounted = true;

  // Dramatic coastal headland cliffs framing the bay along the distant ocean perimeter!
  const cliffPlacements = [
    { x: 265, z: -185, size: 150, rotY: -2.2 },
    { x: 315, z: 12, size: 165, rotY: -1.65 },
    { x: 255, z: 205, size: 145, rotY: -1.0 },
    { x: 35, z: -260, size: 160, rotY: -3.05 },
    { x: -245, z: -200, size: 140, rotY: 2.35 },
    { x: -265, z: 180, size: 135, rotY: 0.75 },
    { x: 45, z: 270, size: 155, rotY: 0.1 },
  ];
  for (const cp of cliffPlacements) {
    const cliff = fitModel(assetBank.cliff, cp.size, {
      groundBottom: true,
      rotY: cp.rotY,
      castShadow: false,
      receiveShadow: false,
    });
    cliff.position.set(cp.x, -4.5, cp.z);
    distantSceneryGroup.add(cliff);

    // Crown distant cliffs with a couple of silhouetted coastal palms/pines
    if (assetBank.pine || assetBank.palm) {
      const crownSrc = assetBank.pine || assetBank.palm;
      for (let j = 0; j < 2; j++) {
        const pt = fitModel(crownSrc, 22 + j * 6, {
          groundBottom: true,
          rotY: cp.rotY + j * 2.1,
          castShadow: false,
          receiveShadow: false,
          scaleAxis: 'y',
        });
        pt.position.set(cp.x + (j - 0.5) * 18, cp.size * 0.24, cp.z + (j - 0.5) * 14);
        distantSceneryGroup.add(pt);
      }
    }
  }
}

function mountSailboats() {
  if (sailboatsMounted || !assetBank.sailboat) return;
  sailboatsMounted = true;

  const routes = [
    { cx: 175, cz: -135, radX: 38, radZ: 24, speed: 0.085, phase: 0.2, size: 15.5 },
    { cx: 190, cz: 135, radX: 34, radZ: 22, speed: -0.075, phase: 1.9, size: 14.0 },
    { cx: -35, cz: -175, radX: 46, radZ: 20, speed: 0.068, phase: 3.1, size: 16.0 },
    { cx: 40, cz: 175, radX: 44, radZ: 18, speed: -0.062, phase: 4.5, size: 14.5 },
    { cx: 245, cz: -55, radX: 28, radZ: 36, speed: 0.055, phase: 5.4, size: 17.0 },
  ];
  for (const r of routes) {
    const boat = fitModel(assetBank.sailboat, r.size, {
      groundBottom: true,
      rotY: 0,
      castShadow: false,
      receiveShadow: true,
    });
    distantSceneryGroup.add(boat);
    sailboats.push({ mesh: boat, ...r });
  }
}

// ---------------------------------------------------------------------------
// Hero 3D Golf Ball, Wooden Tee Peg & Contact Shadow
// ---------------------------------------------------------------------------
const { albedoTex: ballAlbedoTex, bumpTex: ballBumpTex } = makeGolfBallTextures();
const ballMat = new THREE.MeshPhysicalMaterial({
  color: 0xffffff,
  map: ballAlbedoTex,
  bumpMap: ballBumpTex,
  bumpScale: 0.04,
  roughness: 0.18,
  metalness: 0.02,
  clearcoat: 1.0,
  clearcoatRoughness: 0.06,
});
const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 28, 20), ballMat);
ballMesh.castShadow = true;
ballMesh.receiveShadow = true;
scene.add(ballMesh);

// Ground contact shadow disc beneath ball (helps judge height during airborne flight!)
const ballGroundShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(BALL_RADIUS * 3.8, BALL_RADIUS * 3.8),
  new THREE.MeshBasicMaterial({
    map: makeSoftShadowBlobTexture(),
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  })
);
ballGroundShadow.rotation.x = -Math.PI / 2;
scene.add(ballGroundShadow);

// Sculpted wooden golf tee peg (shown when ball is teed up!)
const teePegGroup = new THREE.Group();
const teeWoodMat = new THREE.MeshStandardMaterial({ color: 0xf4e4c1, roughness: 0.45 });
const teeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.025, 0.42, 8), teeWoodMat);
teeStem.position.y = 0.21;
const teeCup = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.055, 0.08, 10), teeWoodMat);
teeCup.position.y = 0.44;
teePegGroup.add(teeStem, teeCup);
scene.add(teePegGroup);

// ---------------------------------------------------------------------------
// Sculpted 3D Golf Club Rig (Driver / 7-Iron / Wedge / Mallet Putter)
// ---------------------------------------------------------------------------
const golfClubRoot = new THREE.Group();
const clubSwingPivot = new THREE.Group();
golfClubRoot.add(clubSwingPivot);
scene.add(golfClubRoot);

const clubModels = {};

function buildGolfClubs() {
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.82, metalness: 0.05 });
  const gripRingMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.35, metalness: 0.4 });
  const graphiteShaftMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.26, metalness: 0.72 });
  const steelShaftMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.16, metalness: 0.92 });
  const ferruleMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35 });
  const driverCrownMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.14,
    metalness: 0.45,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const titaniumFaceMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.88 });
  const chromeBladeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.15, metalness: 0.94 });
  const copperAccentMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.24, metalness: 0.85 });
  const malletBodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    roughness: 0.22,
    metalness: 0.82,
    clearcoat: 0.8,
  });
  const sightlineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  const makeShaftAssembly = (shaftLen, shaftMat) => {
    const g = new THREE.Group();
    // Leather grip at top (near hands pivot)
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.92, 12), gripMat);
    grip.position.y = -0.35;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.07, 12), gripRingMat);
    cap.position.y = 0.12;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.055, 0.06, 12), gripRingMat);
    collar.position.y = -0.82;

    // Tapered shaft descending down to hosel
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, shaftLen, 10), shaftMat);
    shaft.position.y = -0.82 - shaftLen * 0.5;
    shaft.castShadow = true;

    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.050, 0.14, 10), ferruleMat);
    ferrule.position.y = -0.82 - shaftLen;

    g.add(grip, cap, collar, shaft, ferrule);
    const tipY = -0.82 - shaftLen - 0.06;
    return { g, tipY };
  };

  // 1. Driver (Oversized aerodynamic titanium-carbon wood head, counter-rotated so sole rests flat!)
  {
    const lieAngle = 0.52;
    const { g, tipY } = makeShaftAssembly(2.55, graphiteShaftMat);
    const head = new THREE.Group();
    head.position.set(0, tipY, 0);
    head.rotation.x = lieAngle; // Counter-rotate so club sole sits flush with ground!
    // Sculpted teardrop driver crown extending toward +Z (behind ball) & -X (aerodynamic back)
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.30, 20, 14), driverCrownMat);
    body.scale.set(1.25, 0.62, 1.48);
    body.position.set(-0.22, -0.02, 0.28);
    body.castShadow = true;
    // Brushed titanium striking face (+X side facing the ball!)
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.68), titaniumFaceMat);
    face.position.set(0.14, -0.02, 0.28);
    face.rotation.z = -0.18; // ~10.5 deg driver loft
    // Emerald sole weight stripe
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.36), gripRingMat);
    sole.position.set(-0.18, -0.20, 0.28);
    head.add(body, face, sole);
    g.add(head);
    clubModels.driver = { group: g, handsY: 3.24, handsZ: -1.98, lieX: -lieAngle, offsetX: -0.52 };
    clubSwingPivot.add(g);
  }

  // 2. 7-Iron (Forged chrome cavity-back blade)
  {
    const lieAngle = 0.46;
    const { g, tipY } = makeShaftAssembly(2.28, steelShaftMat);
    const head = new THREE.Group();
    head.position.set(0, tipY, 0);
    head.rotation.x = lieAngle;
    const hosel = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.22, 10), chromeBladeMat);
    hosel.position.set(0, -0.06, 0);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.34, 0.64), chromeBladeMat);
    blade.position.set(-0.02, -0.16, 0.28);
    blade.rotation.z = -0.42; // 7-iron loft
    blade.castShadow = true;
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 0.62), titaniumFaceMat);
    sole.position.set(-0.07, -0.30, 0.28);
    head.add(hosel, blade, sole);
    g.add(head);
    clubModels.iron = { group: g, handsY: 3.08, handsZ: -1.68, lieX: -lieAngle, offsetX: -0.44 };
    clubSwingPivot.add(g);
  }

  // 3. Sand Wedge (High-loft satin chrome & copper sole)
  {
    const lieAngle = 0.43;
    const { g, tipY } = makeShaftAssembly(2.10, steelShaftMat);
    const head = new THREE.Group();
    head.position.set(0, tipY, 0);
    head.rotation.x = lieAngle;
    const hosel = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.20, 10), chromeBladeMat);
    hosel.position.set(0, -0.05, 0);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.36, 0.62), chromeBladeMat);
    blade.position.set(-0.04, -0.15, 0.27);
    blade.rotation.z = -0.72; // High wedge loft!
    blade.castShadow = true;
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.60), copperAccentMat);
    sole.position.set(-0.08, -0.28, 0.27);
    head.add(hosel, blade, sole);
    g.add(head);
    clubModels.wedge = { group: g, handsY: 2.94, handsZ: -1.51, lieX: -lieAngle, offsetX: -0.42 };
    clubSwingPivot.add(g);
  }

  // 4. Mallet Putter (Precision-milled mallet with white alignment sightline)
  {
    const lieAngle = 0.30;
    const { g, tipY } = makeShaftAssembly(1.96, steelShaftMat);
    const head = new THREE.Group();
    head.position.set(0, tipY, 0);
    head.rotation.x = lieAngle;
    const faceBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.20, 0.72), titaniumFaceMat);
    faceBar.position.set(0.06, -0.08, 0.24);
    faceBar.castShadow = true;
    const malletBack = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.16, 20, 1, false, Math.PI, Math.PI), malletBodyMat);
    malletBack.position.set(0.02, -0.09, 0.24);
    malletBack.castShadow = true;
    const sightline = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.045), sightlineMat);
    sightline.position.set(-0.12, 0.015, 0.24);
    const accent = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.52), gripRingMat);
    accent.position.set(-0.24, 0.0, 0.24);
    head.add(faceBar, malletBack, sightline, accent);
    g.add(head);
    clubModels.putter = { group: g, handsY: 2.92, handsZ: -1.08, lieX: -lieAngle, offsetX: -0.42 };
    clubSwingPivot.add(g);
  }
}
buildGolfClubs();

function updateClubMeshSelection() {
  const activeId = currentClub().id;
  for (const [id, entry] of Object.entries(clubModels)) {
    entry.group.visible = id === activeId;
  }
}
updateClubMeshSelection();

// ---------------------------------------------------------------------------
// 3D Aiming Arc Preview, Landing Marker Ring & Flight Tracer Ribbon
// ---------------------------------------------------------------------------
const AIM_DOT_COUNT = 22;
const aimArcGroup = new THREE.Group();
scene.add(aimArcGroup);

const aimDotGeo = new THREE.SphereGeometry(0.24, 10, 8);
const aimDotMatNormal = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78 });
const aimDotMatCharge = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.94 });
const aimDots = [];
for (let i = 0; i < AIM_DOT_COUNT; i++) {
  const m = new THREE.Mesh(aimDotGeo, aimDotMatNormal);
  aimArcGroup.add(m);
  aimDots.push(m);
}

const landingRingGroup = new THREE.Group();
const landingOuter = new THREE.Mesh(
  new THREE.RingGeometry(1.55, 2.05, 36),
  new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false })
);
landingOuter.rotation.x = -Math.PI / 2;
const landingInner = new THREE.Mesh(
  new THREE.RingGeometry(0.45, 0.78, 24),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
);
landingInner.rotation.x = -Math.PI / 2;
landingRingGroup.add(landingOuter, landingInner);
aimArcGroup.add(landingRingGroup);

// Glowing PGA-style 3D Ball Flight Tracer Ribbon!
const MAX_TRAIL_PTS = 80;
const tracerPositions = new Float32Array(MAX_TRAIL_PTS * 2 * 3);
const tracerColors = new Float32Array(MAX_TRAIL_PTS * 2 * 3);
const tracerIndices = [];
for (let i = 0; i < MAX_TRAIL_PTS - 1; i++) {
  const a = i * 2;
  const b = a + 1;
  const c = a + 2;
  const d = a + 3;
  tracerIndices.push(a, b, c, b, d, c);
}
const tracerGeo = new THREE.BufferGeometry();
tracerGeo.setAttribute('position', new THREE.BufferAttribute(tracerPositions, 3));
tracerGeo.setAttribute('color', new THREE.BufferAttribute(tracerColors, 3));
tracerGeo.setIndex(tracerIndices);
tracerGeo.setDrawRange(0, 0);
const tracerMat = new THREE.MeshBasicMaterial({
  vertexColors: true,
  transparent: true,
  opacity: 0.78,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const tracerMesh = new THREE.Mesh(tracerGeo, tracerMat);
tracerMesh.frustumCulled = false;
scene.add(tracerMesh);

function updateFlightTracer3D(hole) {
  const tr = state.ball.trail;
  if (tr.length < 2) {
    tracerGeo.setDrawRange(0, 0);
    return;
  }
  const n = Math.min(tr.length, MAX_TRAIL_PTS);
  const start = tr.length - n;
  const halfWBase = 0.22;

  for (let i = 0; i < n; i++) {
    const p = tr[start + i];
    const frac = i / Math.max(1, n - 1);
    const x3 = wxTo3D(p.x);
    const z3 = wyTo3D(p.y);
    const y3 = getTerrainHeight(p.x, p.y, hole) + p.z * HEIGHT_SCALE + BALL_RADIUS;

    // Ribbon perpendicular in XZ so it stays crisp from chase & overview angles
    const pNext = tr[start + Math.min(n - 1, i + 1)];
    const pPrev = tr[start + Math.max(0, i - 1)];
    let dx = wxTo3D(pNext.x) - wxTo3D(pPrev.x);
    let dz = wyTo3D(pNext.y) - wyTo3D(pPrev.y);
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const px = -dz;
    const pz = dx;
    const hw = halfWBase * (0.3 + frac * 0.95);

    const vi = i * 6;
    tracerPositions[vi] = x3 - px * hw;
    tracerPositions[vi + 1] = y3;
    tracerPositions[vi + 2] = z3 - pz * hw;
    tracerPositions[vi + 3] = x3 + px * hw;
    tracerPositions[vi + 4] = y3;
    tracerPositions[vi + 5] = z3 + pz * hw;

    // Cyan-gold-white luminance ramp
    const r = frac * 0.98 + (1 - frac) * 0.22;
    const gCol = frac * 0.96 + (1 - frac) * 0.78;
    const bCol = frac * 0.85 + (1 - frac) * 0.98;
    const fade = frac * frac;
    tracerColors[vi] = r * fade;
    tracerColors[vi + 1] = gCol * fade;
    tracerColors[vi + 2] = bCol * fade;
    tracerColors[vi + 3] = r * fade;
    tracerColors[vi + 4] = gCol * fade;
    tracerColors[vi + 5] = bCol * fade;
  }
  tracerGeo.attributes.position.needsUpdate = true;
  tracerGeo.attributes.color.needsUpdate = true;
  tracerGeo.setDrawRange(0, (n - 1) * 6);
}

// ---------------------------------------------------------------------------
// 3D Particles & Expanding Water/Turf Ripples
// ---------------------------------------------------------------------------
const particles3d = [];
const ripples3d = [];
const particleGeo = new THREE.SphereGeometry(0.22, 7, 6);
const rippleRingGeo = new THREE.RingGeometry(0.78, 1.0, 28);
rippleRingGeo.rotateX(-Math.PI / 2);

function spawn3DSpray(wx, wy, colorHex, count = 16, { spark = false, splash = false } = {}) {
  const hole = currentHole();
  const baseX = wxTo3D(wx);
  const baseZ = wyTo3D(wy);
  const baseY = splash ? 0.15 : getTerrainHeight(wx, wy, hole) + 0.25;

  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const hSpd = spark ? (4 + Math.random() * 14) : splash ? (3 + Math.random() * 9) : (2.5 + Math.random() * 8.5);
    const vSpd = spark ? (8 + Math.random() * 14) : splash ? (7 + Math.random() * 12) : (3.5 + Math.random() * 7.5);
    const maxLife = spark ? (0.7 + Math.random() * 0.5) : (0.45 + Math.random() * 0.35);

    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: spark ? 0.95 : 0.82,
      blending: spark ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(particleGeo, mat);
    mesh.position.set(baseX, baseY, baseZ);
    mesh.scale.setScalar(spark ? (0.85 + Math.random() * 1.1) : (0.55 + Math.random() * 0.85));
    scene.add(mesh);
    particles3d.push({
      mesh,
      mat,
      vx: Math.cos(a) * hSpd,
      vy: vSpd,
      vz: Math.sin(a) * hSpd,
      gravity: spark ? 12 : 24,
      life: maxLife,
      maxLife,
    });
    if (particles3d.length > 140) {
      const old = particles3d.shift();
      scene.remove(old.mesh);
      old.mat.dispose();
    }
  }
}

function spawn3DRipple(wx, wy, colorHex, maxR = 10, duration = 0.65, onWater = false) {
  const hole = currentHole();
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(rippleRingGeo, mat);
  const y = onWater ? 0.10 : getTerrainHeight(wx, wy, hole) + 0.14;
  mesh.position.set(wxTo3D(wx), y, wyTo3D(wy));
  mesh.scale.setScalar(0.5);
  scene.add(mesh);
  ripples3d.push({ mesh, mat, maxR, life: duration, maxLife: duration });
}

function addPopup(text, x, y, color = '#fff', size = 24) {
  state.popups.push({ text, x, y, color, size, life: 1.55, maxLife: 1.55 });
}

// ---------------------------------------------------------------------------
// Staged Open-Source Asset Loading (Stage 1 -> Hide Pill -> Stage 2)
// ---------------------------------------------------------------------------
async function loadOpenSourceAssets() {
  const loadGltf = (url) =>
    gltfLoader.loadAsync(url).catch((e) => {
      console.warn('3D load fail:', url, e);
      return null;
    });

  const loadTex = (url, srgb = false, repX = 1, repY = 1) =>
    texLoader
      .loadAsync(url)
      .then((t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(repX, repY);
        t.anisotropy = 8;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        return t;
      })
      .catch((e) => {
        console.warn('Tex load fail:', url, e);
        return null;
      });

  // STAGE 1: Hero Course Trees, Rocks, Sunlit Coastal HDRI, Grass & Sand PBR Maps
  await Promise.all([
    loadGltf(`${QUAT_CDN}/nature_pack/PalmTree_1.glb`).then((g) => {
      if (g) assetBank.palm = g.scene;
    }),
    loadGltf(`${QUAT_CDN}/nature_pack/PineTree_1.glb`).then((g) => {
      if (g) assetBank.pine = g.scene;
    }),
    loadGltf(`${QUAT_CDN}/nature_pack/Rock_1.glb`).then((g) => {
      if (g) assetBank.rock1 = g.scene;
    }),
    new HDRLoader()
      .setCrossOrigin('anonymous')
      .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr`)
      .then((hdrTex) => {
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        scene.environment = pmrem.fromEquirectangular(hdrTex).texture;
        scene.background = hdrTex;
        scene.backgroundBlurriness = 0.008;
        scene.backgroundIntensity = 1.05;
        skyDome.visible = false;
      })
      .catch(() => {}),
    loadTex(`${PH_CDN}/Textures/jpg/1k/grass_path_2/grass_path_2_diff_1k.jpg`, true).then((t) => {
      if (t && t.image) assetBank.grassDiffImg = t.image;
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/grass_path_2/grass_path_2_nor_gl_1k.jpg`, false, 1, 1).then((t) => {
      if (t) {
        t.channel = 1; // Uses uv1 tiled 34x22 across the entire course!
        assetBank.grassNormTex = t;
        terrainMat.normalMap = t;
        terrainMat.normalScale = new THREE.Vector2(0.42, 0.42);
        terrainMat.needsUpdate = true;
      }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/coast_sand_01/coast_sand_01_diff_1k.jpg`, true).then((t) => {
      if (t && t.image) assetBank.sandDiffImg = t.image;
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/coast_sand_01/coast_sand_01_nor_gl_1k.jpg`, false, 1, 1).then((t) => {
      if (t) assetBank.sandNormTex = t;
    }),
  ]);

  assetBank.stage1Done = true;
  rebuildCourseTexture(currentHole());
  populateHoleTreesAndRocks(currentHole());
  if (loadingPill) loadingPill.hidden = true;

  // STAGE 2: Distant Coastal Cliffs, Photogrammetry Coast Rocks & Scenic Sailboats!
  Promise.all([
    loadGltf(`${PH_CDN}/Models/gltf/1k/coastal_cliff_01/coastal_cliff_01_1k.gltf`).then((g) => {
      if (g) {
        assetBank.cliff = g.scene;
        mountDistantCliffs();
      }
    }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/coast_rocks_01/coast_rocks_01_1k.gltf`).then((g) => {
      if (g) {
        assetBank.coastRocks = g.scene;
        populateHoleTreesAndRocks(currentHole());
      }
    }),
    loadGltf(`${QUAT_CDN}/ships_pack/BoatWSail.glb`).then((g) => {
      if (g) {
        assetBank.sailboat = g.scene;
        mountSailboats();
      }
    }),
  ]);
}

// ---------------------------------------------------------------------------
// VoiceStick GameShell Integration (100% Preserved StickS3 Swing/Putt/Curve!)
// ---------------------------------------------------------------------------
const shell = new VoiceStickGameShell({
  title: '3D 海滨体感高尔夫',
  subtitle: 'COASTAL GOLF 3D PBR',
  roles: ['racket'],
  accent: '#4ade80',
  controlsHint: 'StickS3 语音键换杆 · 倾角/侧键瞄准 · 后拉前挥击球 | 键盘 A/D 瞄准 · C 换杆 · Q/E 曲球 · Space 挥杆 · V 航拍',
  onSample: (_sample, _role, tracker) => {
    if (shell.calibOpen) return;
    state.imuActive = true;
    if (state.phase !== 'aim') return;

    const now = performance.now();
    const club = currentClub();
    const gMag = tracker.gyroMag;
    const [gx] = tracker.gyro;

    // Aim with wrist roll ONLY when steady (never shift aim mid-swing!)
    if (state.imuSwingPhase === 'idle' && gMag < 55) {
      const dead = state.imuSecondaryHeld ? 0.08 : 0.22;
      if (Math.abs(tracker.roll) > dead) {
        const rate = state.imuSecondaryHeld ? 0.022 : 0.0085;
        state.aimAngle += (tracker.roll - Math.sign(tracker.roll) * dead) * rate;
      }
      if (!club.isPutter) {
        state.curve = clamp(tracker.roll * 0.65, -0.75, 0.75);
      } else {
        state.curve = 0;
      }
    }

    if (now < state.imuCooldownUntil) return;

    // Responsive indoor golf swing thresholds: works for BOTH 2-phase pendulum swings AND direct crisp swings!
    const backThresh = club.isPutter ? 42 : 95;
    const forwardThresh = club.isPutter ? 78 : 175;
    const isBackPull = gx > (club.isPutter ? 28 : 45);

    if (state.imuSwingPhase === 'idle') {
      if (isBackPull && gMag > backThresh) {
        state.imuSwingPhase = 'backswing';
        state.imuBackswingAt = now;
        state.power = 0.18;
      } else if (gMag > forwardThresh) {
        state.imuSwingPhase = 'downswing';
        state.imuPeakGyro = gMag;
        state.imuPeakRoll = tracker.roll;
        state.imuPeakEndAt = now + 65;
      } else if (gMag > backThresh) {
        state.imuSwingPhase = 'backswing';
        state.imuBackswingAt = now;
        state.power = 0.16;
      }
    } else if (state.imuSwingPhase === 'backswing') {
      state.power = clamp(state.power + (gMag / (club.isPutter ? 380 : 720)) * 0.06, 0.16, 0.88);
      if (now - state.imuBackswingAt > 1800) {
        state.imuSwingPhase = 'idle';
        state.power = 0;
      } else if (gMag > forwardThresh && !isBackPull) {
        state.imuSwingPhase = 'downswing';
        state.imuPeakGyro = gMag;
        state.imuPeakRoll = tracker.roll;
        state.imuPeakEndAt = now + 65;
      }
    } else if (state.imuSwingPhase === 'downswing') {
      if (gMag > state.imuPeakGyro) {
        state.imuPeakGyro = gMag;
        state.imuPeakRoll = tracker.roll;
        state.imuPeakEndAt = now + 45;
      }
      if (now >= state.imuPeakEndAt || gMag < state.imuPeakGyro * 0.68) {
        const pwr = club.isPutter
          ? clamp(0.18 + ((state.imuPeakGyro - 65) / 185) * 0.82, 0.14, 1.0)
          : clamp(0.30 + ((state.imuPeakGyro - 150) / 185) * 0.70, 0.24, 1.0);
        const impactCurve = club.isPutter ? 0 : clamp(state.imuPeakRoll * 0.62, -0.75, 0.75);
        state.imuSwingPhase = 'idle';
        state.imuCooldownUntil = now + 700;
        state.power = pwr;
        state.curve = impactCurve;
        launchGolfShot(pwr, impactCurve);
      }
    }
  },
  onButton: ({ button, action }) => {
    if (button === 'primary' && action === 'down') {
      if (state.phase === 'menu' || state.phase === 'ended') {
        startTournament();
      } else if (state.phase === 'aim') {
        selectClub(state.clubIndex + 1);
        shell.sfx.tone({ freq: 520 + state.clubIndex * 90, duration: 0.06, gain: 0.1 });
        updateHud();
      }
    } else if (button === 'secondary') {
      state.imuSecondaryHeld = action === 'down';
    }
  },
  onRecenter: () => {
    const hole = currentHole();
    state.aimAngle = Math.atan2(hole.cup.y - state.ball.y, hole.cup.x - state.ball.x);
  },
});

// ---------------------------------------------------------------------------
// Hole Setup & Tournament Lifecycle (100% Preserved 9-Hole Par & Scorecard)
// ---------------------------------------------------------------------------
function startTournament() {
  shell.sfx.ensure();
  shell.sfx.chime(2);
  state.scores = Array(COURSES.length).fill(null);
  state.holeIndex = 0;

  overlayStart.hidden = true;
  overlayEnd.hidden = true;
  overlayScorecard.hidden = true;
  hudHole.hidden = false;
  hudEnv.hidden = false;
  hudControls.hidden = false;

  loadHole(0);
}

function loadHole(idx) {
  state.holeIndex = idx;
  const hole = currentHole();
  const teeToCup = Math.hypot(hole.cup.x - hole.tee.x, hole.cup.y - hole.tee.y);
  state.yardsPerUnit = hole.yards / Math.max(100, teeToCup);

  state.wind = {
    speed: Number((hole.windBase.speed * (0.85 + Math.random() * 0.3)).toFixed(1)),
    angle: hole.windBase.angle + (Math.random() - 0.5) * 0.35,
  };

  state.strokes = 0;
  state.phase = 'aim';
  state.power = 0;
  state.powerDir = 1;
  state.curve = 0;
  state.aerialScout = false;
  state.imuSwingPhase = 'idle';
  state.swingAnim.active = false;
  state.flightTime = 0;

  state.ball = {
    x: hole.tee.x,
    y: hole.tee.y,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    curveAccel: 0,
    lastSafeX: hole.tee.x,
    lastSafeY: hole.tee.y,
    lie: 'tee',
    trail: [],
    bounces: 0,
    inCup: false,
    spin: 0,
    spinAxisX: 0,
    spinAxisZ: 1,
  };

  state.aimAngle = Math.atan2(hole.cup.y - hole.tee.y, hole.cup.x - hole.tee.x);
  rebuildHole3D(hole);
  tracerGeo.setDrawRange(0, 0);
  autoSuggestClub();
  snapCameraToAddress();

  addPopup(`第 ${hole.num} 洞 · ${hole.name} (Par ${hole.par})`, W * 0.5, H * 0.25, '#86efac', 26);
  updateHud();
  drawMiniEnvWidgets();
}

function completeHole() {
  const hole = currentHole();
  state.scores[state.holeIndex] = state.strokes;
  state.phase = 'hole_done';
  state.holePauseTimer = 2.2;

  const diff = state.strokes - hole.par;
  let callout = '⛳ 标准杆 PAR';
  let color = '#86efac';
  if (state.strokes === 1) {
    callout = '✨ 一杆进洞 HOLE IN ONE!!';
    color = '#fde047';
    shell.sfx.fanfare();
    spawn3DSpray(hole.cup.x, hole.cup.y, 0xfde047, 32, { spark: true });
  } else if (diff <= -2) {
    callout = '🦅 老鹰球 EAGLE!';
    color = '#fde047';
    shell.sfx.fanfare();
    spawn3DSpray(hole.cup.x, hole.cup.y, 0xfde047, 26, { spark: true });
  } else if (diff === -1) {
    callout = '🐦 小鸟球 BIRDIE! -1';
    color = '#4ade80';
    shell.sfx.chime(7);
    spawn3DSpray(hole.cup.x, hole.cup.y, 0x86efac, 22, { spark: true });
  } else if (diff === 0) {
    callout = '⛳ 保帕 PAR';
    color = '#7dd3fc';
    shell.sfx.chime(4);
    spawn3DSpray(hole.cup.x, hole.cup.y, 0x7dd3fc, 14, { spark: true });
  } else if (diff === 1) {
    callout = '柏忌 BOGEY +1';
    color = '#fbbf24';
    shell.sfx.tone({ freq: 380, duration: 0.18, gain: 0.14 });
  } else {
    callout = `+${diff} 进洞`;
    color = '#fb7185';
    shell.sfx.tone({ freq: 300, duration: 0.18, gain: 0.14 });
  }

  addPopup(callout, W * 0.5, H * 0.30, color, 34);
  updateHud();
}

function finishTournament() {
  state.phase = 'ended';
  hudHole.hidden = true;
  hudEnv.hidden = true;
  hudControls.hidden = true;
  overlayScorecard.hidden = true;
  overlayEnd.hidden = false;

  const totalPar = COURSES.reduce((s, h) => s + h.par, 0);
  const totalScore = state.scores.reduce((s, v) => s + (v || 0), 0);
  const rel = totalScore - totalPar;
  const relStr = rel === 0 ? 'E (平标准杆)' : rel > 0 ? `+${rel}` : `${rel}`;

  let badge = '⛳ 海岸球手';
  if (rel <= -4) badge = '👑 海滨巡回赛大师';
  else if (rel <= 0) badge = '🏆 单差点高手';
  else if (rel <= 6) badge = '🌴 精英业余球手';

  endBadge.textContent = badge;
  endTitle.textContent = `9 洞完赛 · ${relStr}`;
  endSub.textContent = `总杆数 ${totalScore} 杆（标准杆 ${totalPar} 杆）`;
  renderScorecardHtml(endScorecardTable);
  shell.sfx.fanfare();
}

function renderScorecardHtml(container) {
  const totalPar = COURSES.reduce((s, h) => s + h.par, 0);
  const playedTotal = state.scores.reduce((s, v) => s + (v || 0), 0);
  let html = '<table class="gf-score-table"><thead><tr><th>球洞</th>';
  for (const h of COURSES) html += `<th>${h.num}</th>`;
  html += '<th>合计</th></tr></thead><tbody>';

  html += '<tr><td>标准杆</td>';
  for (const h of COURSES) html += `<td>${h.par}</td>`;
  html += `<td><strong>${totalPar}</strong></td></tr>`;

  html += '<tr><td>杆数</td>';
  COURSES.forEach((h, i) => {
    const s = state.scores[i];
    if (s == null) {
      html += '<td>-</td>';
    } else {
      const d = s - h.par;
      const cls = d <= -2 ? 'gf-score-eagle' : d === -1 ? 'gf-score-birdie' : d >= 1 ? 'gf-score-bogey' : '';
      html += `<td class="${cls}">${s}</td>`;
    }
  });
  html += `<td><strong>${playedTotal || '-'}</strong></td></tr></tbody></table>`;
  container.innerHTML = html;
}

// ---------------------------------------------------------------------------
// Shot Launch & Ball Physics (100% Preserved Authentic Golf Physics)
// ---------------------------------------------------------------------------
function launchGolfShot(power, curve) {
  if (state.phase !== 'aim' && state.phase !== 'charging') return;
  const club = currentClub();
  const b = state.ball;

  state.strokes++;
  state.phase = 'flight';
  state.aerialScout = false;
  state.flightTime = 0;

  // Trigger dramatic 3D club follow-through animation!
  const pwrClamped = clamp(power, 0.08, 1.0);
  state.swingAnim = {
    active: true,
    t: 0,
    startBackAngle: -(club.isPutter ? 0.55 : 1.72) * Math.max(0.28, pwrClamped),
    maxFollow: (club.isPutter ? 0.68 : 1.85) * Math.max(0.35, pwrClamped),
    isPutter: club.isPutter,
  };

  b.lastSafeX = b.x;
  b.lastSafeY = b.y;
  b.trail = [{ x: b.x, y: b.y, z: 0 }];
  b.bounces = 0;

  // Lie penalties (rough reduces power 15%, sand bunker reduces 32% except wedge!)
  let lieMul = 1.0;
  if (b.lie === 'rough' && !club.isPutter) lieMul = 0.85;
  if (b.lie === 'bunker') {
    lieMul = club.id === 'wedge' ? 0.88 : 0.64;
    spawn3DSpray(b.x, b.y, 0xfde68a, 22);
  } else if (!club.isPutter) {
    spawn3DSpray(b.x, b.y, 0x86efac, 14);
  }

  const targetYards = club.maxYards * pwrClamped * lieMul;
  const targetUnits = targetYards / state.yardsPerUnit;

  if (club.isPutter) {
    const speed = Math.sqrt(Math.max(20, targetUnits * 2 * 135));
    b.vx = Math.cos(state.aimAngle) * speed;
    b.vy = Math.sin(state.aimAngle) * speed;
    b.vz = 0;
    b.z = 0;
    b.curveAccel = 0;
    shell.sfx.tone({ freq: 290, endFreq: 160, duration: 0.06, type: 'triangle', gain: 0.2 });
  } else {
    const carryUnits = targetUnits * (0.68 + club.loft * 0.24);
    const flightTime = clamp(1.15 + (carryUnits / 420) * 1.55 + club.loft * 0.45, 0.85, 3.1);
    const gravityZ = 340;
    const hSpeed = carryUnits / flightTime;

    b.vx = Math.cos(state.aimAngle) * hSpeed;
    b.vy = Math.sin(state.aimAngle) * hSpeed;
    b.vz = 0.5 * gravityZ * flightTime;
    b.z = 1;
    b.curveAccel = curve * club.curveMul * 78 * clamp(power, 0.3, 1);

    shell.sfx.hit(clamp(power, 0.4, 1.0));
    if (club.id === 'driver' && power > 0.75) {
      shell.sfx.tone({ freq: 920, endFreq: 420, duration: 0.09, type: 'triangle', gain: 0.16 });
      state.shake = Math.max(state.shake, 7);
    }

    if (Math.abs(curve) > 0.25) {
      const label = curve < 0 ? '↙ 左曲 DRAW' : '↘ 右曲 FADE';
      addPopup(label, W * 0.5, H * 0.23, curve < 0 ? '#38bdf8' : '#fb923c', 22);
    }
  }

  updateHud();
}

function handleWaterHazard() {
  const b = state.ball;
  shell.sfx.splash();
  spawn3DSpray(b.x, b.y, 0xbae6fd, 28, { splash: true });
  spawn3DRipple(b.x, b.y, 0xe0f2fe, 12, 0.85, true);
  state.strokes++; // +1 water penalty
  addPopup('🌊 落水罚杆 +1 · 回到原位', W * 0.5, H * 0.30, '#38bdf8', 26);

  b.x = b.lastSafeX;
  b.y = b.lastSafeY;
  b.z = 0;
  b.vx = 0;
  b.vy = 0;
  b.vz = 0;
  b.lie = getSurfaceAt(b.x, b.y);
  state.phase = 'aim';
  state.power = 0;
  state.aimAngle = Math.atan2(currentHole().cup.y - b.y, currentHole().cup.x - b.x);
  autoSuggestClub();
  updateHud();
}

// ---------------------------------------------------------------------------
// UI, Keyboard & Mouse Controls (Preserves Space/A/D/Arrows/C/Q/E/Tab + Minimap!)
// ---------------------------------------------------------------------------
btnStart.addEventListener('click', () => startTournament());
btnReplay.addEventListener('click', () => startTournament());
btnScorecard.addEventListener('click', () => {
  renderScorecardHtml(scorecardTable);
  overlayScorecard.hidden = false;
});
btnCloseScorecard.addEventListener('click', () => {
  overlayScorecard.hidden = true;
});

clubButtons.forEach((btn, i) => {
  btn.addEventListener('click', () => {
    if (state.phase !== 'aim') return;
    selectClub(i);
    shell.sfx.tone({ freq: 520 + i * 90, duration: 0.06, gain: 0.1 });
    updateHud();
  });
});

glCanvas.addEventListener('pointerdown', (e) => {
  if (state.phase !== 'aim') return;
  shell.sfx.ensure();

  // Clicking inside the tactical top-down minimap aims directly toward that course spot!
  const mr = getMinimapRect();
  if (e.clientX >= mr.x && e.clientX <= mr.x + mr.w && e.clientY >= mr.y && e.clientY <= mr.y + mr.h) {
    const wx = ((e.clientX - mr.x) / mr.w) * WORLD_W;
    const wy = ((e.clientY - mr.y) / mr.h) * WORLD_H;
    const d = Math.hypot(wx - state.ball.x, wy - state.ball.y);
    if (d > 10) {
      state.aimAngle = Math.atan2(wy - state.ball.y, wx - state.ball.x);
      shell.sfx.tone({ freq: 620, duration: 0.04, gain: 0.06 });
      drawWindCompass();
    }
    return;
  }

  // Holding down on the main 3D course charges the swing power smoothly!
  state.mouseCharging = true;
  state.phase = 'charging';
  state.power = 0.05;
  state.powerDir = 1;
});

window.addEventListener('pointerup', () => {
  if (state.mouseCharging && state.phase === 'charging') {
    state.mouseCharging = false;
    launchGolfShot(state.power, currentClub().isPutter ? 0 : state.curve);
  }
});

window.addEventListener('keydown', (e) => {
  state.keysDown.add(e.code);
  if (e.repeat) return;

  if (e.code === 'Space') {
    e.preventDefault();
    if (state.phase === 'menu' || state.phase === 'ended') {
      startTournament();
    } else if (state.phase === 'aim') {
      shell.sfx.ensure();
      state.spaceCharging = true;
      state.phase = 'charging';
      state.power = 0.05;
      state.powerDir = 1;
    }
  } else if (e.code === 'KeyC' && state.phase === 'aim') {
    selectClub(state.clubIndex + 1);
    shell.sfx.tone({ freq: 520 + state.clubIndex * 90, duration: 0.06, gain: 0.1 });
    updateHud();
  } else if (e.code === 'KeyV' && (state.phase === 'aim' || state.phase === 'charging')) {
    state.aerialScout = !state.aerialScout;
    shell.sfx.tone({ freq: state.aerialScout ? 680 : 480, duration: 0.06, gain: 0.08 });
  } else if (e.code === 'Tab' && state.phase !== 'menu' && state.phase !== 'ended') {
    e.preventDefault();
    if (overlayScorecard.hidden) {
      renderScorecardHtml(scorecardTable);
      overlayScorecard.hidden = false;
    } else {
      overlayScorecard.hidden = true;
    }
  }
});

window.addEventListener('keyup', (e) => {
  state.keysDown.delete(e.code);
  if (e.code === 'Space' && state.spaceCharging && state.phase === 'charging') {
    state.spaceCharging = false;
    launchGolfShot(state.power, currentClub().isPutter ? 0 : state.curve);
  }
});

// ---------------------------------------------------------------------------
// HUD & Mini Wind / Elevation Widgets
// ---------------------------------------------------------------------------
function updateHud() {
  const hole = currentHole();
  hudHoleNum.textContent = `HOLE ${hole.num}/9`;
  hudHoleName.textContent = hole.name;
  hudPar.textContent = String(hole.par);
  hudStroke.textContent = String(state.strokes + (state.phase === 'aim' || state.phase === 'charging' ? 1 : 0));
  hudDist.textContent = `${distToCupYards()} yd`;

  let doneStrokes = 0;
  let donePar = 0;
  state.scores.forEach((s, i) => {
    if (s != null) {
      doneStrokes += s;
      donePar += COURSES[i].par;
    }
  });
  const rel = doneStrokes - donePar;
  hudTotal.textContent = rel === 0 ? 'E' : rel > 0 ? `+${rel}` : `${rel}`;

  hudWind.textContent = `${state.wind.speed.toFixed(1)} m/s`;
  const lieMap = {
    tee: '开球台 TEE',
    fairway: '球道 FAIRWAY',
    green: '果岭 GREEN',
    rough: '长草 ROUGH',
    bunker: '沙坑 BUNKER',
    water: '水域 WATER',
  };
  hudLie.textContent = lieMap[state.ball.lie] || '球道';

  const elevDiff = hole.elevation[hole.elevation.length - 1] - hole.elevation[0];
  hudElev.textContent = `${elevDiff >= 0 ? '+' : ''}${elevDiff}m`;

  powerFill.style.width = `${Math.round(clamp(state.power, 0, 1) * 100)}%`;
  powerVal.textContent = `${Math.round(clamp(state.power, 0, 1) * 100)}%`;

  const cPct = clamp(50 + state.curve * 46, 6, 94);
  curveDot.style.left = `${cPct.toFixed(1)}%`;
  if (Math.abs(state.curve) < 0.14) curveVal.textContent = '直球';
  else if (state.curve < 0) curveVal.textContent = `左曲 ${Math.round(-state.curve * 100)}%`;
  else curveVal.textContent = `右曲 ${Math.round(state.curve * 100)}%`;
}

function drawWindCompass() {
  windCtx.clearRect(0, 0, 52, 52);
  windCtx.save();
  windCtx.translate(26, 26);
  windCtx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  windCtx.lineWidth = 1.5;
  windCtx.beginPath();
  windCtx.arc(0, 0, 21, 0, Math.PI * 2);
  windCtx.stroke();

  // Relative to player's 3D view forward direction (UP = tailwind ahead, RIGHT = L->R crosswind!)
  windCtx.rotate(state.wind.angle - state.aimAngle - Math.PI * 0.5);
  windCtx.strokeStyle = '#38bdf8';
  windCtx.fillStyle = '#38bdf8';
  windCtx.lineWidth = 2.5;
  windCtx.beginPath();
  windCtx.moveTo(-13, 0);
  windCtx.lineTo(11, 0);
  windCtx.stroke();
  windCtx.beginPath();
  windCtx.moveTo(15, 0);
  windCtx.lineTo(6, -5);
  windCtx.lineTo(6, 5);
  windCtx.closePath();
  windCtx.fill();
  windCtx.restore();
}

function drawMiniEnvWidgets() {
  drawWindCompass();

  const hole = currentHole();
  elevCtx.clearRect(0, 0, 128, 34);
  const pts = hole.elevation;
  const maxE = Math.max(10, ...pts);
  elevCtx.beginPath();
  elevCtx.moveTo(4, 30);
  pts.forEach((e, i) => {
    const x = 4 + (i / (pts.length - 1)) * 120;
    const y = 28 - (e / maxE) * 22;
    elevCtx.lineTo(x, y);
  });
  elevCtx.lineTo(124, 30);
  elevCtx.closePath();
  elevCtx.fillStyle = 'rgba(74, 222, 128, 0.3)';
  elevCtx.fill();
  elevCtx.strokeStyle = '#4ade80';
  elevCtx.lineWidth = 2;
  elevCtx.stroke();
}

// ---------------------------------------------------------------------------
// Physics Step (100% Preserved Ball Flight, Wind, Curve, Trees, Green Slope)
// ---------------------------------------------------------------------------
function stepBallFlight(dt) {
  const hole = currentHole();
  const club = currentClub();
  const b = state.ball;
  state.flightTime += dt;

  const prevZ = b.z;
  const gravityZ = 340;

  if (b.z > 0 || b.vz > 0) {
    const windAx = Math.cos(state.wind.angle) * state.wind.speed * 5.2 * club.windMul;
    const windAy = Math.sin(state.wind.angle) * state.wind.speed * 5.2 * club.windMul;

    const speedH = Math.hypot(b.vx, b.vy) || 1;
    const perpX = -b.vy / speedH;
    const perpY = b.vx / speedH;

    b.vx += (windAx + perpX * b.curveAccel) * dt;
    b.vy += (windAy + perpY * b.curveAccel) * dt;
    b.vz -= gravityZ * dt;

    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.spin += Math.hypot(b.vx, b.vy) * dt * 0.055;
    b.spinAxisX = -b.vy / speedH;
    b.spinAxisZ = b.vx / speedH;

    // Low-altitude tree deflection
    if (b.z < 58) {
      for (const tree of hole.trees) {
        const dx = b.x - tree.x;
        const dy = b.y - tree.y;
        const d = Math.hypot(dx, dy);
        if (d < tree.r + 5) {
          const nx = dx / (d || 1);
          const ny = dy / (d || 1);
          b.x = tree.x + nx * (tree.r + 6);
          b.y = tree.y + ny * (tree.r + 6);
          b.vx = nx * speedH * 0.35;
          b.vy = ny * speedH * 0.35;
          b.vz *= 0.4;
          spawn3DSpray(b.x, b.y, 0x22c55e, 16);
          shell.sfx.hit(0.45);
          break;
        }
      }
    }

    // Touchdown bounce
    if (prevZ >= 0 && b.z <= 0) {
      b.z = 0;
      const surface = getSurfaceAt(b.x, b.y, hole);
      if (surface === 'water') {
        handleWaterHazard();
        return;
      }

      b.bounces++;
      if (surface === 'bunker') {
        b.vz = 0;
        b.vx *= 0.22;
        b.vy *= 0.22;
        spawn3DSpray(b.x, b.y, 0xfde68a, 20);
        shell.sfx.noise({ duration: 0.14, filterFreq: 900, gain: 0.18 });
      } else {
        const bounceRest = surface === 'green' ? 0.34 : surface === 'rough' ? 0.26 : 0.42;
        const fwdKeep = surface === 'green' ? (club.id === 'wedge' ? 0.42 : 0.62) : surface === 'rough' ? 0.48 : 0.72;
        if (Math.abs(b.vz) > 48 && b.bounces < 3) {
          b.vz = -b.vz * bounceRest;
          b.vx *= fwdKeep;
          b.vy *= fwdKeep;
          b.curveAccel *= 0.35;
          shell.sfx.tone({ freq: 240, endFreq: 120, duration: 0.05, gain: 0.12 });
          spawn3DRipple(b.x, b.y, 0xbbf7d0, 4.5, 0.38, false);
          spawn3DSpray(b.x, b.y, 0x86efac, 8);
        } else {
          b.vz = 0;
          b.vx *= fwdKeep;
          b.vy *= fwdKeep;
        }
      }
    }
  } else {
    // Ground roll physics
    const surface = getSurfaceAt(b.x, b.y, hole);
    if (surface === 'water') {
      handleWaterHazard();
      return;
    }

    if (surface === 'green') {
      b.vx += hole.green.slopeX * 360 * dt;
      b.vy += hole.green.slopeY * 360 * dt;
    }

    const dragPerSec =
      surface === 'bunker' ? 5.6 :
      surface === 'rough' ? 3.2 :
      surface === 'green' ? 1.25 : 1.75;

    const spd = Math.hypot(b.vx, b.vy);
    const decel = Math.max(0, spd - (48 + spd * dragPerSec) * dt);
    if (spd > 0.01) {
      b.vx = (b.vx / spd) * decel;
      b.vy = (b.vy / spd) * decel;
      b.spinAxisX = -b.vy / spd;
      b.spinAxisZ = b.vx / spd;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.spin += decel * dt * 0.12;

    // Tree trunk collision while rolling
    for (const tree of hole.trees) {
      const dx = b.x - tree.x;
      const dy = b.y - tree.y;
      const d = Math.hypot(dx, dy);
      if (d < tree.r * 0.52) {
        const nx = dx / (d || 1);
        const ny = dy / (d || 1);
        b.x = tree.x + nx * (tree.r * 0.55);
        b.y = tree.y + ny * (tree.r * 0.55);
        b.vx = nx * spd * 0.5;
        b.vy = ny * spd * 0.5;
        shell.sfx.hit(0.35);
      }
    }

    // Cup drop-in check!
    const distCup = Math.hypot(hole.cup.x - b.x, hole.cup.y - b.y);
    if (distCup < 12 && spd < 195) {
      b.x = hole.cup.x;
      b.y = hole.cup.y;
      b.vx = 0;
      b.vy = 0;
      b.inCup = true;
      shell.sfx.tone({ freq: 640, endFreq: 980, duration: 0.14, gain: 0.22 });
      spawn3DSpray(hole.cup.x, hole.cup.y, 0xfde047, 26, { spark: true });
      completeHole();
      return;
    }

    // Ball came to rest
    if (decel < 4.5) {
      b.vx = 0;
      b.vy = 0;
      b.lie = getSurfaceAt(b.x, b.y, hole);
      if (b.lie === 'water') {
        handleWaterHazard();
        return;
      }
      state.phase = 'aim';
      state.power = 0;
      state.aimAngle = Math.atan2(hole.cup.y - b.y, hole.cup.x - b.x);
      autoSuggestClub();
      updateHud();
      drawWindCompass();
    }
  }

  b.trail.push({ x: b.x, y: b.y, z: b.z });
  if (b.trail.length > MAX_TRAIL_PTS) b.trail.shift();

  hudDist.textContent = `${distToCupYards()} yd`;

  if (b.x < -80 || b.x > WORLD_W + 80 || b.y < -80 || b.y > WORLD_H + 80) {
    handleWaterHazard();
  }
}

// ---------------------------------------------------------------------------
// Cinematic 3D Camera Controller (Menu / Address / Putting / Follow / Celebration)
// ---------------------------------------------------------------------------
const camPosCur = new THREE.Vector3(-100, 46, -83);
const camLookCur = new THREE.Vector3(15, 3.5, 3);
const camPosTarget = new THREE.Vector3();
const camLookTarget = new THREE.Vector3();

function computeAddressCameraTargets(outPos, outLook) {
  const hole = currentHole();
  const b = state.ball;
  const club = currentClub();
  const bx = wxTo3D(b.x);
  const bz = wyTo3D(b.y);
  const by = getTerrainHeight(b.x, b.y, hole) + BALL_RADIUS;

  if (state.aerialScout) {
    const midX = wxTo3D((hole.tee.x + hole.cup.x) * 0.5);
    const midZ = wyTo3D((hole.tee.y + hole.cup.y) * 0.5);
    outPos.set(midX - 42, 102, midZ + 115);
    outLook.set(midX + 10, 2, midZ - 8);
    return;
  }

  const fwdX = Math.cos(state.aimAngle);
  const fwdZ = Math.sin(state.aimAngle);
  const rightX = -fwdZ;
  const rightZ = fwdX;

  const isPuttingView = club.isPutter || b.lie === 'green';
  const backDist = isPuttingView ? 7.2 : 11.6;
  const camHeight = isPuttingView ? 3.2 : 5.3;
  const rightBias = isPuttingView ? 0.25 : 0.45;
  const lookAhead = isPuttingView ? 22 : 48;

  const cx = bx - fwdX * backDist + rightX * rightBias;
  const cz = bz - fwdZ * backDist + rightZ * rightBias;
  const camGround = getTerrainHeight(cx / WORLD_SCALE + 600, cz / WORLD_SCALE + 360, hole);
  const cy = Math.max(by + camHeight, camGround + 2.5);

  outPos.set(cx, cy, cz);

  // Pitch camera slightly downward (~12 deg) so the golf ball sits cleanly at ~71% screen height
  // (well ABOVE #hud-controls) while horizon & sunlit sky crown the upper ~30%!
  const lookX = bx + fwdX * lookAhead;
  const lookZ = bz + fwdZ * lookAhead;
  const lookTerrainY = getTerrainHeight(lookX / WORLD_SCALE + 600, lookZ / WORLD_SCALE + 360, hole);
  const pitchDrop = (backDist + lookAhead) * (isPuttingView ? 0.195 : 0.205);
  const ly = Math.max(lookTerrainY - 2.5, cy - pitchDrop);
  outLook.set(lookX, ly, lookZ);
}

function snapCameraToAddress() {
  computeAddressCameraTargets(camPosTarget, camLookTarget);
  camPosCur.copy(camPosTarget);
  camLookCur.copy(camLookTarget);
  camera.position.copy(camPosCur);
  camera.lookAt(camLookCur);
}

function updateCamera3D(dt, tSec) {
  const hole = currentHole();
  const b = state.ball;
  let targetFov = 56;
  let lerpSpeed = 5.5;

  if (state.phase === 'menu' || state.phase === 'ended') {
    // Sweeping sunlit coastal links aerial panorama behind the start/end card
    const orbit = tSec * 0.14;
    const midX = wxTo3D((hole.tee.x + hole.cup.x) * 0.5);
    const midZ = wyTo3D((hole.tee.y + hole.cup.y) * 0.5);
    camPosTarget.set(
      midX + Math.cos(orbit - 2.3) * 145,
      46 + Math.sin(tSec * 0.28) * 7,
      midZ + Math.sin(orbit - 2.3) * 115
    );
    camLookTarget.set(midX + 18, 3.5, midZ);
    lerpSpeed = 2.4;
    targetFov = 52;
  } else if (state.phase === 'aim' || state.phase === 'charging') {
    computeAddressCameraTargets(camPosTarget, camLookTarget);
    targetFov = state.aerialScout ? 50 : (currentClub().isPutter ? 50 : 56);
    lerpSpeed = 7.0;
  } else if (state.phase === 'flight') {
    const bx = wxTo3D(b.x);
    const bz = wyTo3D(b.y);
    const groundY = getTerrainHeight(b.x, b.y, hole);
    const by = groundY + b.z * HEIGHT_SCALE + BALL_RADIUS;

    const spd = Math.hypot(b.vx, b.vy);
    const dirX = spd > 5 ? b.vx / spd : Math.cos(state.aimAngle);
    const dirZ = spd > 5 ? b.vy / spd : Math.sin(state.aimAngle);

    if (state.flightTime < 0.28 && !currentClub().isPutter) {
      // Hold briefly behind tee watching club follow-through & initial launch!
      computeAddressCameraTargets(camPosTarget, camLookTarget);
      camLookTarget.set(bx + dirX * 14, by + 2.5, bz + dirZ * 14);
      lerpSpeed = 6.5;
    } else {
      const airLift = clamp(b.z * HEIGHT_SCALE * 0.35, 0, 14);
      const followDist = currentClub().isPutter ? 9.5 : 15.5 + airLift * 0.45;
      const followH = currentClub().isPutter ? 4.4 : 6.8 + airLift * 0.42;

      const fx = bx - dirX * followDist;
      const fz = bz - dirZ * followDist;
      const camGnd = getTerrainHeight(fx / WORLD_SCALE + 600, fz / WORLD_SCALE + 360, hole);
      const fy = Math.max(by + followH, camGnd + 3.2);

      camPosTarget.set(fx, fy, fz);
      // Blend look smoothly toward cup as ball gets close to the green!
      const cupX = wxTo3D(hole.cup.x);
      const cupZ = wyTo3D(hole.cup.y);
      const cupY = getTerrainHeight(hole.cup.x, hole.cup.y, hole) + 1.0;
      const distToCup3D = Math.hypot(cupX - bx, cupZ - bz);
      const cupBlend = clamp(1 - distToCup3D / 48, 0, 0.42);
      camLookTarget.set(
        bx * (1 - cupBlend) + cupX * cupBlend + dirX * 6 * (1 - cupBlend),
        by * (1 - cupBlend) + cupY * cupBlend,
        bz * (1 - cupBlend) + cupZ * cupBlend + dirZ * 6 * (1 - cupBlend)
      );
      targetFov = 58 + clamp(b.z * 0.04, 0, 8);
      lerpSpeed = 4.6;
    }
  } else if (state.phase === 'hole_done') {
    const cx = wxTo3D(hole.cup.x);
    const cz = wyTo3D(hole.cup.y);
    const cy = getTerrainHeight(hole.cup.x, hole.cup.y, hole);
    const ang = tSec * 0.7;
    camPosTarget.set(cx + Math.cos(ang) * 14, cy + 6.5, cz + Math.sin(ang) * 14);
    camLookTarget.set(cx, cy + 1.8, cz);
    lerpSpeed = 3.5;
    targetFov = 50;
  }

  const alpha = 1 - Math.exp(-lerpSpeed * dt);
  camPosCur.lerp(camPosTarget, alpha);
  camLookCur.lerp(camLookTarget, alpha);

  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 5);
  camera.updateProjectionMatrix();

  const shX = state.shake > 0.2 ? (Math.random() - 0.5) * state.shake * 0.08 : 0;
  const shY = state.shake > 0.2 ? (Math.random() - 0.5) * state.shake * 0.08 : 0;
  camera.position.set(camPosCur.x + shX, camPosCur.y + shY, camPosCur.z);
  camera.lookAt(camLookCur);

  // Keep directional sun shadow frustum centered crisply on the active golf ball!
  const bx = wxTo3D(b.x);
  const bz = wyTo3D(b.y);
  const by = getTerrainHeight(b.x, b.y, hole);
  sunLight.position.set(bx + 75, by + 115, bz - 68);
  sunLight.target.position.set(bx + Math.cos(state.aimAngle) * 12, by, bz + Math.sin(state.aimAngle) * 12);
  sunLight.target.updateMatrixWorld();
}

// ---------------------------------------------------------------------------
// 3D Scene Per-Frame Visual Updates (Ball, Club, Aim Arc, Ocean, Flag, Boats)
// ---------------------------------------------------------------------------
function updateScene3D(dt, tSec) {
  const hole = currentHole();
  const b = state.ball;
  const club = currentClub();

  // 1. Golf Ball, Contact Shadow & Wooden Tee Peg
  const bx = wxTo3D(b.x);
  const bz = wyTo3D(b.y);
  const groundY = getTerrainHeight(b.x, b.y, hole);
  const onTeePeg = b.lie === 'tee' && (state.phase === 'aim' || state.phase === 'charging' || state.phase === 'menu') && !club.isPutter;
  const teeLift = onTeePeg ? 0.36 : 0;
  const by = groundY + b.z * HEIGHT_SCALE + BALL_RADIUS + teeLift;

  ballMesh.visible = !b.inCup;
  ballMesh.position.set(bx, by, bz);
  if (b.spin > 0) {
    ballMesh.rotation.set(b.spin * b.spinAxisX, 0, b.spin * b.spinAxisZ);
  }

  teePegGroup.visible = onTeePeg;
  if (onTeePeg) {
    teePegGroup.position.set(bx, groundY, bz);
  }

  const shadowScale = clamp(1 - b.z / 260, 0.38, 1.0);
  ballGroundShadow.visible = !b.inCup && groundY > -0.1;
  ballGroundShadow.position.set(bx + 0.08, groundY + 0.06, bz + 0.08);
  ballGroundShadow.scale.setScalar(shadowScale);
  ballGroundShadow.material.opacity = 0.62 * shadowScale;

  // 2. Sculpted 3D Golf Club Pose & Real-Time Swing Animation!
  const entry = clubModels[club.id];
  const showClub =
    state.phase === 'aim' ||
    state.phase === 'charging' ||
    (state.phase === 'flight' && state.swingAnim.active);
  golfClubRoot.visible = showClub && !state.aerialScout;

  if (golfClubRoot.visible && entry) {
    golfClubRoot.position.set(bx, groundY + teeLift * 0.5, bz);
    golfClubRoot.rotation.y = -state.aimAngle;
    clubSwingPivot.position.set(entry.offsetX, entry.handsY, entry.handsZ);

    let swingAngle = 0;
    let bodyTwist = 0;

    if (state.swingAnim.active) {
      state.swingAnim.t += dt;
      const st = state.swingAnim.t;
      const downDur = state.swingAnim.isPutter ? 0.14 : 0.095;
      const followDur = state.swingAnim.isPutter ? 0.28 : 0.34;
      const holdEnd = downDur + followDur + 0.42;

      if (st < downDur) {
        const u = st / downDur;
        const ease = u * u;
        swingAngle = state.swingAnim.startBackAngle * (1 - ease);
      } else if (st < downDur + followDur) {
        const u = (st - downDur) / followDur;
        const easeOut = 1 - Math.pow(1 - u, 3);
        swingAngle = state.swingAnim.maxFollow * easeOut;
      } else if (st < holdEnd) {
        swingAngle = state.swingAnim.maxFollow;
      } else {
        state.swingAnim.active = false;
      }
      bodyTwist = state.swingAnim.isPutter ? 0 : swingAngle * 0.24;
    } else if (state.phase === 'charging' || state.imuSwingPhase === 'backswing') {
      const maxBack = club.isPutter ? 0.62 : 1.78;
      swingAngle = -clamp(state.power, 0, 1) * maxBack;
      bodyTwist = club.isPutter ? 0 : swingAngle * 0.22;
    } else {
      // Subtle athletic golfer address waggle
      swingAngle = Math.sin(tSec * 2.4) * (club.isPutter ? 0.025 : 0.045) - 0.04;
    }

    clubSwingPivot.rotation.set(entry.lieX, bodyTwist, swingAngle);
  }

  // 3. 3D Aim Trajectory Preview Arc & Landing Target Ring
  const showAim = state.phase === 'aim' || state.phase === 'charging';
  aimArcGroup.visible = showAim;
  if (showAim) {
    const previewUnits =
      Math.min(club.maxYards / state.yardsPerUnit, 560) *
      (state.phase === 'charging' ? Math.max(0.18, state.power) : 0.78);
    const peakArc = club.isPutter ? 0.25 : clamp(previewUnits * 0.068 * (0.65 + club.loft * 0.65), 3.5, 24);
    const dotMat = state.phase === 'charging' ? aimDotMatCharge : aimDotMatNormal;

    let endWx = b.x;
    let endWy = b.y;
    for (let i = 0; i < AIM_DOT_COUNT; i++) {
      const f = (i + 1) / AIM_DOT_COUNT;
      const dist = previewUnits * f;
      const curveShift = club.isPutter ? 0 : state.curve * club.curveMul * 68 * f * f;
      const px = b.x + Math.cos(state.aimAngle) * dist - Math.sin(state.aimAngle) * curveShift;
      const py = b.y + Math.sin(state.aimAngle) * dist + Math.cos(state.aimAngle) * curveShift;
      const gnd = Math.max(0.1, getTerrainHeight(px, py, hole));
      const arcH = club.isPutter ? 0.35 : Math.sin(f * Math.PI) * peakArc + 0.35;

      const dot = aimDots[i];
      dot.material = dotMat;
      dot.position.set(wxTo3D(px), gnd + arcH, wyTo3D(py));
      const pulse = 0.75 + Math.sin(tSec * 5 - i * 0.45) * 0.25;
      dot.scale.setScalar(pulse * (club.isPutter ? 0.7 : 1.0 + f * 0.45));

      if (i === AIM_DOT_COUNT - 1) {
        endWx = px;
        endWy = py;
      }
    }

    const endGnd = Math.max(0.12, getTerrainHeight(endWx, endWy, hole));
    landingRingGroup.position.set(wxTo3D(endWx), endGnd + 0.16, wyTo3D(endWy));
    const ringPulse = 1 + Math.sin(tSec * 4.2) * 0.12;
    landingRingGroup.scale.setScalar(club.isPutter ? ringPulse * 0.55 : ringPulse);
    landingRingGroup.rotation.y = tSec * 0.9;
  }

  // 4. Flight Tracer Ribbon
  if (state.phase === 'flight' || state.phase === 'hole_done') {
    updateFlightTracer3D(hole);
  } else {
    tracerGeo.setDrawRange(0, 0);
  }

  // 5. Sparkling Ocean Normal Drift, Shoreline Surf Pulse & Flag Cloth Flutter in Live Wind!
  const windCos = Math.cos(state.wind.angle);
  const windSin = Math.sin(state.wind.angle);
  oceanNormalTex.offset.x = (oceanNormalTex.offset.x + windCos * dt * 0.042 + dt * 0.015) % 1;
  oceanNormalTex.offset.y = (oceanNormalTex.offset.y + windSin * dt * 0.042 + dt * 0.011) % 1;
  oceanMesh.position.y = Math.sin(tSec * 1.35) * 0.06;

  for (const ring of surfRingMeshes) {
    const s = 1.0 + Math.sin(tSec * 1.9 + ring.userData.phase) * 0.018;
    ring.scale.set(s, 1, s);
  }

  if (flagPivot && flagClothMesh && flagClothBasePos) {
    flagPivot.rotation.y = -state.wind.angle;
    const pos = flagClothMesh.geometry.attributes.position;
    const wSpd = clamp(state.wind.speed, 1.5, 9.0);
    for (let i = 0; i < pos.count; i++) {
      const bx0 = flagClothBasePos[i * 3];
      const by0 = flagClothBasePos[i * 3 + 1];
      const pinned = clamp(bx0 / 3.8, 0, 1);
      const wave =
        Math.sin(bx0 * 1.55 - tSec * (5.2 + wSpd * 1.15) + by0 * 0.45) *
        pinned *
        (0.24 + wSpd * 0.065);
      pos.setZ(i, wave);
    }
    pos.needsUpdate = true;
    flagClothMesh.geometry.computeVertexNormals();
  }

  // Gentle wind sway on course trees
  for (const tr of holeTreeRefs) {
    if (tr.userData && tr.userData.swayPhase !== undefined) {
      const sway = Math.sin(tSec * 1.5 + tr.userData.swayPhase) * 0.016 * (0.5 + state.wind.speed * 0.12);
      tr.rotation.z = sway;
    }
  }

  // Animated green slope flow chevrons
  for (const arr of greenSlopeArrows) {
    const shift = ((tSec * 8 + arr.userData.phase * 4) % 10) - 5;
    const wx = arr.userData.baseWx + Math.cos(arr.userData.slopeAng) * shift * 0.4;
    const wy = arr.userData.baseWy + Math.sin(arr.userData.slopeAng) * shift * 0.4;
    arr.position.set(wxTo3D(wx), getTerrainHeight(wx, wy, hole) + 0.12, wyTo3D(wy));
  }

  // Scenic distant sailboats bobbing & cruising smoothly around the bay
  for (const sb of sailboats) {
    const ang = tSec * sb.speed + sb.phase;
    const x = sb.cx + Math.cos(ang) * sb.radX;
    const z = sb.cz + Math.sin(ang) * sb.radZ;
    const dx = -Math.sin(ang) * sb.radX * sb.speed;
    const dz = Math.cos(ang) * sb.radZ * sb.speed;
    sb.mesh.position.set(x, -0.35 + Math.sin(tSec * 1.8 + sb.phase) * 0.22, z);
    sb.mesh.rotation.y = Math.atan2(dx, dz);
    sb.mesh.rotation.z = Math.sin(tSec * 1.4 + sb.phase) * 0.055;
  }

  // 6. Step 3D Impact / Splash / Celebration Particles & Ripples
  for (let i = particles3d.length - 1; i >= 0; i--) {
    const p = particles3d[i];
    p.life -= dt;
    p.vy -= p.gravity * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.mat.opacity = Math.max(0, (p.life / p.maxLife) * 0.9);
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mat.dispose();
      particles3d.splice(i, 1);
    }
  }

  for (let i = ripples3d.length - 1; i >= 0; i--) {
    const r = ripples3d[i];
    r.life -= dt;
    const frac = 1 - Math.max(0, r.life / r.maxLife);
    r.mesh.scale.setScalar(0.5 + frac * r.maxR);
    r.mat.opacity = Math.max(0, (1 - frac) * 0.75);
    if (r.life <= 0) {
      scene.remove(r.mesh);
      r.mat.dispose();
      ripples3d.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------------------
// 2D Tactical HUD Canvas (Compact Top-Down Minimap Inset + Callout Popups!)
// ---------------------------------------------------------------------------
function drawMinimap(tSec) {
  if (state.phase === 'menu' || state.phase === 'ended') return;
  const hole = currentHole();
  const mr = getMinimapRect();
  const sx = mr.w / WORLD_W;
  const sy = mr.h / WORLD_H;

  hctx.save();
  // Dark coastal glass container
  hctx.beginPath();
  hctx.roundRect(mr.x, mr.y, mr.w, mr.h, 12);
  hctx.fillStyle = 'rgba(7, 36, 58, 0.84)';
  hctx.fill();
  hctx.strokeStyle = 'rgba(74, 222, 128, 0.45)';
  hctx.lineWidth = 1.5;
  hctx.stroke();
  hctx.clip();

  hctx.save();
  hctx.translate(mr.x, mr.y);
  hctx.scale(sx, sy);

  const fillEllipses = (list, fill, pad = 0) => {
    hctx.fillStyle = fill;
    for (const e of list) {
      hctx.save();
      hctx.translate(e.x, e.y);
      hctx.rotate(e.rot || 0);
      hctx.beginPath();
      hctx.ellipse(0, 0, e.rx + pad, e.ry + pad, 0, 0, Math.PI * 2);
      hctx.fill();
      hctx.restore();
    }
  };

  fillEllipses(hole.islands, '#e8d5a2', 12);
  fillEllipses(hole.islands, '#166534', 0);
  fillEllipses(hole.fairways, '#22c55e', 0);
  fillEllipses(hole.waterZones, '#0284c7', 0);
  fillEllipses(hole.bunkers, '#fde68a', 0);
  fillEllipses([hole.green], '#4ade80', 0);

  // Tree dots
  hctx.fillStyle = '#0f3f21';
  for (const tr of hole.trees) {
    hctx.beginPath();
    hctx.arc(tr.x, tr.y, tr.r * 0.72, 0, Math.PI * 2);
    hctx.fill();
  }

  // Aim line & landing marker on minimap
  const b = state.ball;
  if (state.phase === 'aim' || state.phase === 'charging') {
    const club = currentClub();
    const previewUnits =
      Math.min(club.maxYards / state.yardsPerUnit, 560) *
      (state.phase === 'charging' ? Math.max(0.18, state.power) : 0.78);
    hctx.strokeStyle = state.phase === 'charging' ? '#fde047' : 'rgba(255, 255, 255, 0.85)';
    hctx.lineWidth = 7;
    hctx.setLineDash([18, 14]);
    hctx.beginPath();
    hctx.moveTo(b.x, b.y);
    let lx = b.x;
    let ly = b.y;
    for (let i = 1; i <= 12; i++) {
      const f = i / 12;
      const dist = previewUnits * f;
      const cShift = club.isPutter ? 0 : state.curve * club.curveMul * 68 * f * f;
      lx = b.x + Math.cos(state.aimAngle) * dist - Math.sin(state.aimAngle) * cShift;
      ly = b.y + Math.sin(state.aimAngle) * dist + Math.cos(state.aimAngle) * cShift;
      hctx.lineTo(lx, ly);
    }
    hctx.stroke();
    hctx.setLineDash([]);

    hctx.strokeStyle = '#fde047';
    hctx.lineWidth = 6;
    hctx.beginPath();
    hctx.arc(lx, ly, 16, 0, Math.PI * 2);
    hctx.stroke();
  }

  // Cup & red pin marker
  hctx.fillStyle = '#ef4444';
  hctx.beginPath();
  hctx.arc(hole.cup.x, hole.cup.y, 17, 0, Math.PI * 2);
  hctx.fill();
  hctx.fillStyle = '#ffffff';
  hctx.beginPath();
  hctx.arc(hole.cup.x, hole.cup.y, 7, 0, Math.PI * 2);
  hctx.fill();

  // Pulsing golf ball dot
  if (!b.inCup) {
    const pulse = 15 + Math.sin(tSec * 6) * 3;
    hctx.fillStyle = 'rgba(255,255,255,0.35)';
    hctx.beginPath();
    hctx.arc(b.x, b.y, pulse + 8, 0, Math.PI * 2);
    hctx.fill();
    hctx.fillStyle = '#ffffff';
    hctx.beginPath();
    hctx.arc(b.x, b.y, 14, 0, Math.PI * 2);
    hctx.fill();
  }

  hctx.restore();

  // Crisp micro header inside minimap
  hctx.fillStyle = 'rgba(10, 22, 34, 0.72)';
  hctx.fillRect(mr.x, mr.y, mr.w, 18);
  hctx.fillStyle = '#86efac';
  hctx.font = '800 9.5px -apple-system, sans-serif';
  hctx.textAlign = 'left';
  hctx.textBaseline = 'middle';
  hctx.fillText(`MAP · 点击瞄准`, mr.x + 8, mr.y + 9.5);
  hctx.fillStyle = '#bae6fd';
  hctx.textAlign = 'right';
  hctx.fillText(state.aerialScout ? 'V: 返回球位' : 'V: 航拍', mr.x + mr.w - 8, mr.y + 9.5);

  hctx.restore();
}

function renderHudOverlay(tSec) {
  hctx.clearRect(0, 0, W, H);
  drawMinimap(tSec);

  // Subtle green slope callout pill when putting
  if ((state.phase === 'aim' || state.phase === 'charging') && (state.ball.lie === 'green' || currentClub().isPutter)) {
    const gr = currentHole().green;
    const slopeMag = Math.hypot(gr.slopeX, gr.slopeY);
    if (slopeMag > 0.005) {
      const relAng = Math.atan2(gr.slopeY, gr.slopeX) - state.aimAngle;
      const sideBreak = Math.sin(relAng);
      const breakTxt =
        Math.abs(sideBreak) < 0.22
          ? '果岭直推'
          : sideBreak > 0
            ? '果岭坡度 ↘ 向右偏转'
            : '果岭坡度 ↙ 向左偏转';
      hctx.save();
      hctx.font = '700 12px -apple-system, "PingFang SC", sans-serif';
      hctx.textAlign = 'center';
      const tw = hctx.measureText(breakTxt).width + 26;
      const bx = W * 0.5 - tw * 0.5;
      const by = 66;
      hctx.fillStyle = 'rgba(10, 24, 38, 0.78)';
      hctx.strokeStyle = 'rgba(74, 222, 128, 0.45)';
      hctx.lineWidth = 1.2;
      hctx.beginPath();
      hctx.roundRect(bx, by, tw, 26, 999);
      hctx.fill();
      hctx.stroke();
      hctx.fillStyle = '#bbf7d0';
      hctx.textBaseline = 'middle';
      hctx.fillText(breakTxt, W * 0.5, by + 13);
      hctx.restore();
    }
  }

  // Screen-space popups (HOLE intro, DRAW/FADE, BIRDIE/EAGLE/PAR, Water Penalty)
  for (const pop of state.popups) {
    hctx.save();
    hctx.globalAlpha = clamp(pop.life / Math.min(0.45, pop.maxLife), 0, 1);
    hctx.font = `900 ${pop.size}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
    hctx.textAlign = 'center';
    hctx.textBaseline = 'middle';
    hctx.strokeStyle = 'rgba(5, 14, 24, 0.85)';
    hctx.lineWidth = 6;
    hctx.strokeText(pop.text, pop.x, pop.y);
    hctx.fillStyle = pop.color;
    hctx.fillText(pop.text, pop.x, pop.y);
    hctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Initial Hole 1 Scenic Setup & Main 60fps Loop
// ---------------------------------------------------------------------------
rebuildHole3D(COURSES[0]);
state.aimAngle = Math.atan2(COURSES[0].cup.y - COURSES[0].tee.y, COURSES[0].cup.x - COURSES[0].tee.x);
state.wind = { speed: COURSES[0].windBase.speed, angle: COURSES[0].windBase.angle };
loadOpenSourceAssets();

let lastTime = performance.now();

function step(now) {
  requestAnimationFrame(step);
  const dt = Math.min(0.04, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  const tSec = now * 0.001;

  if (state.phase === 'aim') {
    const aimRate = 1.45;
    let aimChanged = false;
    if (state.keysDown.has('KeyA') || state.keysDown.has('ArrowLeft')) {
      state.aimAngle -= aimRate * dt;
      aimChanged = true;
    }
    if (state.keysDown.has('KeyD') || state.keysDown.has('ArrowRight')) {
      state.aimAngle += aimRate * dt;
      aimChanged = true;
    }

    if (!currentClub().isPutter) {
      if (state.keysDown.has('KeyQ')) state.curve = clamp(state.curve - 1.5 * dt, -1, 1);
      if (state.keysDown.has('KeyE')) state.curve = clamp(state.curve + 1.5 * dt, -1, 1);
    } else {
      state.curve = 0;
    }
    if (aimChanged || state.imuActive) drawWindCompass();
    updateHud();
  } else if (state.phase === 'charging') {
    const rate = currentClub().isPutter ? 0.85 : 1.15;
    state.power += state.powerDir * rate * dt;
    if (state.power >= 1) {
      state.power = 1;
      state.powerDir = -1;
    } else if (state.power <= 0.06) {
      state.power = 0.06;
      state.powerDir = 1;
    }
    updateHud();
  } else if (state.phase === 'flight') {
    stepBallFlight(dt);
  } else if (state.phase === 'hole_done') {
    state.holePauseTimer -= dt;
    if (state.holePauseTimer <= 0) {
      if (state.holeIndex + 1 < COURSES.length) {
        loadHole(state.holeIndex + 1);
      } else {
        finishTournament();
      }
    }
  }

  for (const pop of state.popups) {
    pop.y -= 26 * dt;
    pop.life -= dt;
  }
  state.popups = state.popups.filter((pop) => pop.life > 0);
  state.shake = Math.max(0, state.shake - dt * 32);

  updateScene3D(dt, tSec);
  updateCamera3D(dt, tSec);
  renderer.render(scene, camera);
  renderHudOverlay(tSec);
}

requestAnimationFrame(step);
