// 3D 体感垂钓大师 (Master Fishing 3D PBR — 100% Open-Source 3D Models & Poly Haven PBR/HDRI)
// Open-source 3D assets streamed over HTTPS CDNs:
// - Fishing Rod, Wooden Pier, Cove Boat & 6 Animated Fish Species: Quaternius CC0 Cute Fish Pack
// - Coastal Sailboat, Evergreen Pines & Shoreline Rocks: Quaternius CC0 Ships & Nature Packs
// - Sunlit Sky IBL, Coastal Cliffs, Rocks & Decking PBR: Poly Haven CC0 HDRI / Models / PBR Textures

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { VoiceStickGameShell } from '../shared/game-shell.js';

const DEX_KEY = 'voicestick_fishing_dex_v1';

// ==================== VERIFIED OPEN-SOURCE CDN & LOADERS ====================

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

// ==================== SPECIES CATALOG (MAPPED TO REAL 3D GLBs) ====================

const SPECIES = [
  {
    id: 'crucian',
    name: '鲫鱼',
    en: 'Crucian Carp',
    rarity: 'COMMON',
    rarityLabel: '普通',
    color: '#94a3b8',
    modelKey: 'goldfish',
    size3d: 1.15,
    tintHex: 0xd9e8f5,
    emissiveHex: null,
    minKg: 0.45,
    maxKg: 1.85,
    basePoints: 120,
    minDist: 0.15,
    strength: 0.52,
    stamina: 58,
    agility: 0.75,
    hookWindow: 1.45,
    flavor: '近岸浅水区常见的灵巧小鱼，咬钩试探轻快，最适合练手抛投。',
  },
  {
    id: 'seabass',
    name: '海鲈',
    en: 'Coastal Sea Bass',
    rarity: 'UNCOMMON',
    rarityLabel: '优良',
    color: '#38bdf8',
    modelKey: 'grouper',
    size3d: 1.5,
    tintHex: 0x8be2ff,
    emissiveHex: null,
    minKg: 1.6,
    maxKg: 4.9,
    basePoints: 260,
    minDist: 0.30,
    strength: 0.78,
    stamina: 82,
    agility: 1.05,
    hookWindow: 1.32,
    flavor: '阳光海岸线的敏捷猎手，上钩后会频繁左右变向冲刺！',
  },
  {
    id: 'koi',
    name: '锦鲤',
    en: 'Golden Koi',
    rarity: 'RARE',
    rarityLabel: '稀有',
    color: '#fb923c',
    modelKey: 'clownfish',
    size3d: 1.72,
    tintHex: null,
    emissiveHex: null,
    minKg: 2.5,
    maxKg: 6.8,
    basePoints: 480,
    minDist: 0.45,
    strength: 0.96,
    stamina: 102,
    agility: 1.25,
    hookWindow: 1.22,
    flavor: '传说带来好运的红白金斑锦鲤，水下姿态优雅但爆发力惊人。',
  },
  {
    id: 'tuna',
    name: '蓝鳍金枪鱼',
    en: 'Bluefin Tuna',
    rarity: 'EPIC',
    rarityLabel: '史诗',
    color: '#818cf8',
    modelKey: 'bluetang',
    size3d: 2.35,
    tintHex: 0x58a6ff,
    emissiveHex: 0x102a66,
    minKg: 18.0,
    maxKg: 68.5,
    basePoints: 950,
    minDist: 0.64,
    strength: 1.24,
    stamina: 138,
    agility: 1.45,
    hookWindow: 1.12,
    flavor: '深蓝远投区才能遇见的海洋导弹，拉线张力飙升时切记反向压竿！',
  },
  {
    id: 'dragon',
    name: '传说龙王鱼',
    en: 'Mythic Dragon King',
    rarity: 'MYTHIC',
    rarityLabel: '传说',
    color: '#facc15',
    modelKey: 'angler',
    size3d: 2.95,
    tintHex: 0xffc83d,
    emissiveHex: 0x994d00,
    minKg: 88.0,
    maxKg: 225.0,
    basePoints: 2200,
    minDist: 0.78,
    strength: 1.48,
    stamina: 175,
    agility: 1.7,
    hookWindow: 1.05,
    flavor: '碧海深处的传奇霸主，金鳞耀水，唯有大师级摇轮与压竿方能驯服！',
  },
];

function loadDex() {
  try {
    const raw = localStorage.getItem(DEX_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveDex(dex) {
  try {
    localStorage.setItem(DEX_KEY, JSON.stringify(dex));
  } catch {}
}

// ==================== DOM REFS (100% PRESERVED) ====================

const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('fishing-loading');

const hudLeft = document.getElementById('hud-left');
const hudRight = document.getElementById('hud-right');
const hudScore = document.getElementById('hud-score');
const hudCount = document.getElementById('hud-count');
const hudTimerWrap = document.getElementById('hud-timer-wrap');
const hudTimer = document.getElementById('hud-timer');
const hudPhase = document.getElementById('hud-phase');
const actionBanner = document.getElementById('action-banner');
const dexProgressEl = document.getElementById('dex-progress');

const startOverlay = document.getElementById('start-overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayDesc = document.getElementById('overlay-desc');
const resultSummary = document.getElementById('result-summary');
const btnStart = document.getElementById('btn-start');
const modeGroup = document.getElementById('mode-group');

const dexOverlay = document.getElementById('dex-overlay');
const dexGrid = document.getElementById('dex-grid');
const btnDex = document.getElementById('btn-dex');
const btnCloseDex = document.getElementById('btn-close-dex');
const btnModeMenu = document.getElementById('btn-mode-menu');

const catchOverlay = document.getElementById('catch-overlay');
const catchPreview = document.getElementById('catch-preview');
const catchRarity = document.getElementById('catch-rarity');
const catchName = document.getElementById('catch-name');
const catchWeight = document.getElementById('catch-weight');
const catchPoints = document.getElementById('catch-points');
const catchRecord = document.getElementById('catch-record');
const catchFlavor = document.getElementById('catch-flavor');
const btnContinueFish = document.getElementById('btn-continue-fish');

let W = window.innerWidth;
let H = window.innerHeight;
let dpr = Math.min(window.devicePixelRatio || 1, 2);

// ==================== GAMEPLAY STATE (100% PRESERVED PHYSICS) ====================

const state = {
  mode: 'free', // 'free' | 'tournament'
  active: false,
  phase: 'idle', // 'idle' | 'charging' | 'casting' | 'waiting' | 'bite' | 'fighting' | 'caught'
  score: 0,
  catches: 0,
  timeLeft: 180,
  dex: loadDex(),

  // Cast & bobber
  castPower: 0,
  castDir: 1,
  castTargetNorm: 0.5, // 0.15..0.95
  castProgress: 0,
  bobberNorm: 0.5, // 0 = near pier, 1 = far deep water
  bobberDip: 0,
  bobberWorld: new THREE.Vector3(0, 0, -18),
  bobberScreen: { x: W * 0.5, y: H * 0.5, visible: false },

  // Waiting / Bite
  waitTimer: 0,
  nibbleTimer: 0,
  biteTimer: 0,
  biteDuration: 1.3,
  shadowAngle: 0,
  shadowDist: 5.5,
  shadowVisible: false,

  // Fighting
  fish: null,
  fishWeight: 1,
  lineDist: 32,
  maxLineDist: 35,
  tension: 42, // 0..100
  dangerTime: 0,
  slackTime: 0,
  fishPullDir: 0, // -1 left, 0 center, +1 right
  fishPullTimer: 0,
  fishSurging: false,
  fishSurgeTimer: 0,
  fishLateral: 0, // -1..+1 cove offset
  fishLeapTimer: 2.2,
  fishLeapProgress: -1, // 0..1 while leaping out of waves
  fishLeapHeight: 2.0,
  fishYaw: 0,
  reelSpoolAngle: 0,
  reelRate: 0,
  rodLean: 0, // -1..+1
  rodFlex: 0,
  rodBendSmoothY: 0,
  rodBendSmoothX: 0,
  reelClickAccum: 0,
  perfectHook: false,

  // IMU & Keyboard input
  imuActive: false,
  imuPrimaryDown: false,
  imuPeakSwing: 0,
  imuRoll: 0,
  imuPitch: 0,
  imuGyroMag: 0,
  imuCircleEnergy: 0,

  keys: { left: false, right: false, space: false },
  spaceTapBoost: 0,
  mouseDown: false,
  mouseLastAngle: null,
  mouseSpinBoost: 0,

  // Visual effects & HUD callouts
  callouts: [],
  bannerText: '',
  bannerKind: '',
  bannerTimer: 0,
  shake: 0,
  t: 0,
};

// ==================== VOICESTICK SHELL & 6-AXIS MOTION PHYSICS ====================

const shell = new VoiceStickGameShell({
  title: '3D 体感垂钓大师',
  subtitle: 'MASTER FISHING 3D PBR',
  roles: ['racket'],
  accent: '#06b6d4',
  controlsHint: 'VoiceStick: 按住语音键甩杆抛钩 · 上扬提竿 · 画圈收线+Roll压竿 | 键鼠: 空格抛竿/提竿/收线 · A/D压竿',
  onSample: (_sample, _role, tracker) => {
    state.imuActive = true;
    const prevPitch = state.imuPitch;
    state.imuRoll = tracker.roll;
    state.imuPitch = tracker.pitch;
    state.imuGyroMag = tracker.gyroMag;
    const dpitch = tracker.pitch - prevPitch;

    if (!state.active || !dexOverlay.hidden || !catchOverlay.hidden) return;

    // Stage 1: Track forward cast velocity while primary button held
    if (state.phase === 'charging' && state.imuPrimaryDown) {
      const swingSpeed = Math.max(tracker.gyroMag, tracker.linMag * 210);
      if (swingSpeed > state.imuPeakSwing) state.imuPeakSwing = swingSpeed;
      state.castPower = Math.min(1, Math.max(state.castPower, (state.imuPeakSwing - 45) / 360));
    }

    // Stage 3: Bite -> Snap wrist UP to hook!
    if (state.phase === 'bite') {
      const upwardSnap =
        tracker.gyro[0] > 95 ||
        tracker.gyroMag > 155 ||
        tracker.linAccel[1] > 0.38 ||
        dpitch < -0.025;
      if (upwardSnap) {
        triggerHook();
      }
    }

    // Stage 4: Smooth circular wrist reeling!
    if (state.phase === 'fighting') {
      const rotMag = Math.hypot(tracker.gyro[0], tracker.gyro[1], tracker.gyro[2]);
      if (rotMag > 38) {
        const add = Math.min(1.6, (rotMag - 30) / 180);
        state.imuCircleEnergy = Math.min(1.4, state.imuCircleEnergy + add * 0.18);
      }
    }
  },
  onButton: ({ button, action }) => {
    if (!state.active || !dexOverlay.hidden || !catchOverlay.hidden) return;
    if (button === 'primary') {
      if (action === 'down') {
        state.imuPrimaryDown = true;
        if (state.phase === 'idle') {
          state.phase = 'charging';
          state.castPower = 0.25;
          state.imuPeakSwing = 0;
          setPhaseLabel('蓄力甩杆中… 向前挥动并松开语音键！');
          shell.sfx.tone({ freq: 320, duration: 0.08, gain: 0.08 });
        } else if (state.phase === 'bite') {
          triggerHook();
        }
      } else if (action === 'up') {
        state.imuPrimaryDown = false;
        if (state.phase === 'charging') {
          const power = Math.max(0.28, Math.min(1, state.imuPeakSwing > 65 ? (state.imuPeakSwing - 35) / 340 : state.castPower));
          launchCast(power);
        }
      }
    } else if (button === 'secondary' && action === 'down') {
      if (state.phase === 'waiting') {
        resetToIdle('收回鱼线，准备重新抛竿');
      }
    }
  },
});

// ==================== THREE.JS 0.187.0 PBR SCENE & RENDERER ====================

const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(dpr);
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x6ec3eb);
scene.fog = new THREE.FogExp2(0xa6daf2, 0.0036);

const camera = new THREE.PerspectiveCamera(54, W / H, 0.15, 600);
camera.position.set(0, 3.82, 5.1);
camera.lookAt(0, 0.25, -16);
scene.add(camera);

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();

// Sunlit Coastal Lighting
const hemiLight = new THREE.HemisphereLight(0xd9f2ff, 0x0f5d78, 1.05);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff3dc, 2.9);
sunLight.position.set(42, 62, -48);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 5;
sunLight.shadow.camera.far = 160;
const shLim = 24;
sunLight.shadow.camera.left = -shLim;
sunLight.shadow.camera.right = shLim;
sunLight.shadow.camera.top = shLim;
sunLight.shadow.camera.bottom = -shLim;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);
scene.add(sunLight.target);
sunLight.target.position.set(0, 0, -4);

// Subtle warm bounce light onto the wooden pier & foreground rod
const pierFillLight = new THREE.PointLight(0xffe6bd, 1.4, 14, 1.6);
pierFillLight.position.set(1.6, 4.2, 4.8);
scene.add(pierFillLight);

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();

  hudCanvas.width = Math.round(W * dpr);
  hudCanvas.height = Math.round(H * dpr);
  hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// ==================== INSTANT SUNLIT COASTAL SKY DOME FALLBACK ====================

const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(480, 32, 20),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x1664ba) },
      midColor: { value: new THREE.Color(0x69bfe8) },
      horizonColor: { value: new THREE.Color(0xe2f5ff) },
      sunDir: { value: new THREE.Vector3(0.45, 0.36, -0.82).normalize() },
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
        float sunAmt = max(dot(normalize(vDir), sunDir), 0.0001);
        col += vec3(1.0, 0.94, 0.78) * pow(sunAmt, 16.0) * 0.42;
        col += vec3(1.0, 0.99, 0.92) * pow(sunAmt, 220.0) * 1.15;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
scene.add(skyDome);

// ==================== ANIMATED SHIMMERING 3D OCEAN WATER & SEABED ====================

function waterHeightAt(wx, wz, t) {
  const w1 = Math.sin(wx * 0.22 + wz * 0.18 + t * 1.45) * 0.11;
  const w2 = Math.sin(wx * -0.15 + wz * 0.34 - t * 1.85) * 0.075;
  const w3 = Math.cos(wx * 0.48 - wz * 0.29 + t * 2.35) * 0.04;
  return w1 + w2 + w3;
}

function waterWorldPos(norm, lat = 0) {
  const z = -(3.4 + norm * 36.6);
  const spread = 5.0 + norm * 11.2;
  const x = lat * spread;
  const y = waterHeightAt(x, z, state.t);
  return { x, y, z };
}

// Sunlit sandy seabed beneath the translucent turquoise water so 3D fish shine visibly!
function makeSandFallbackTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#c5ad80';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,244,218,0.16)' : 'rgba(92,72,42,0.14)';
    g.fillRect(Math.random() * 256, Math.random() * 256, 6 + Math.random() * 16, 2 + Math.random() * 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const seabedMat = new THREE.MeshStandardMaterial({
  map: makeSandFallbackTexture(),
  color: 0xb6a982,
  roughness: 0.95,
  metalness: 0.02,
});
const seabedMesh = new THREE.Mesh(new THREE.PlaneGeometry(340, 240, 1, 1), seabedMat);
seabedMesh.rotation.x = -Math.PI / 2 - 0.065;
seabedMesh.position.set(0, -4.6, -72);
scene.add(seabedMesh);

// Custom PBR Animated Ocean Shader: Organic Multi-Angle Wave Normals, True Fresnel Sky Reflection & Sun Glint!
const waterUniforms = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.45, 0.52, -0.72).normalize() },
};

const waterGeo = new THREE.PlaneGeometry(380, 280, 128, 96);
const waterMat = new THREE.MeshStandardMaterial({
  color: 0x0a84a4,
  roughness: 0.18,
  metalness: 0.12,
  envMapIntensity: 0.45,
  transparent: true,
  opacity: 0.88,
});

waterMat.onBeforeCompile = (shader) => {
  shader.uniforms.uTime = waterUniforms.uTime;
  shader.uniforms.uSunDir = waterUniforms.uSunDir;

  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;
      varying vec3 vWaterWorldPos;
      varying vec3 vWaterWorldNorm;
      varying float vWaveH;
      float fishWaveH(vec2 p, float t) {
        float w1 = sin(p.x * 0.22 + p.y * 0.18 + t * 1.45) * 0.11;
        float w2 = sin(p.x * -0.15 + p.y * 0.34 - t * 1.85) * 0.075;
        float w3 = cos(p.x * 0.48 - p.y * 0.29 + t * 2.35) * 0.04;
        return w1 + w2 + w3;
      }`
    )
    .replace(
      '#include <beginnormal_vertex>',
      `#include <beginnormal_vertex>
      vec2 wPos = vec2(position.x, -95.0 - position.y);
      float epsW = 0.28;
      float hC = fishWaveH(wPos, uTime);
      float hX = fishWaveH(wPos + vec2(epsW, 0.0), uTime);
      float hZ = fishWaveH(wPos + vec2(0.0, epsW), uTime);
      float dhdx = (hX - hC) / epsW;
      float dhdz = (hZ - hC) / epsW;
      vec3 wNorm = normalize(vec3(-dhdx * 1.55, 1.0, -dhdz * 1.55));
      // Plane rotated -PI/2 around X: local +X -> world +X, local +Y -> world -Z, local +Z -> world +Y
      objectNormal = vec3(wNorm.x, -wNorm.z, wNorm.y);`
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      transformed.z += hC;
      vWaterWorldPos = vec3(wPos.x, hC, wPos.y);
      vWaterWorldNorm = wNorm;
      vWaveH = hC;`
    );

  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;
      uniform vec3 uSunDir;
      varying vec3 vWaterWorldPos;
      varying vec3 vWaterWorldNorm;
      varying float vWaveH;`
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 wp = vWaterWorldPos.xz;
      float distOut = max(0.0, -wp.y);
      float shallowMix = smoothstep(2.0, 24.0, distOut);
      float deepMix = smoothstep(20.0, 56.0, distOut);
      vec3 cShallow = vec3(0.03, 0.56, 0.68);
      vec3 cMid = vec3(0.01, 0.34, 0.58);
      vec3 cDeep = vec3(0.01, 0.14, 0.36);
      vec3 waterCol = mix(cShallow, cMid, shallowMix);
      waterCol = mix(waterCol, cDeep, deepMix);

      // Organic non-periodic domain-warped multi-angle wavelets (ZERO grid/dots!)
      float p1 = dot(wp, vec2(0.92, 0.39)) * 0.95 + uTime * 1.45;
      float p2 = dot(wp, vec2(-0.54, 0.84)) * 1.62 - uTime * 1.85;
      float p3 = dot(wp, vec2(0.31, -0.95)) * 2.55 + uTime * 2.25 + sin(p1) * 0.72;
      float p4 = dot(wp, vec2(-0.88, -0.47)) * 3.95 - uTime * 2.65 + sin(p2) * 0.58;
      vec2 ripSlope = vec2(0.92, 0.39) * cos(p1) * 0.085
                    + vec2(-0.54, 0.84) * cos(p2) * 0.068
                    + vec2(0.31, -0.95) * cos(p3) * 0.048
                    + vec2(-0.88, -0.47) * cos(p4) * 0.032;
      float ripFade = smoothstep(130.0, 6.0, distOut);
      vec3 wN = normalize(vWaterWorldNorm + vec3(ripSlope.x, 0.0, ripSlope.y) * ripFade);
      vec3 wV = normalize(cameraPosition - vWaterWorldPos);

      // Physical Fresnel azure sky reflection + broken sunlit specular glint path
      float ndotv = clamp(dot(wN, wV), 0.0, 1.0);
      float fresnel = pow(max(1.0 - ndotv, 0.0001), 3.6);
      vec3 skyRefl = mix(vec3(0.24, 0.66, 0.88), vec3(0.56, 0.82, 0.96), smoothstep(22.0, 115.0, distOut));
      waterCol = mix(waterCol, skyRefl, fresnel * 0.36);

      vec3 wH = normalize(uSunDir + wV);
      float ndoth = max(dot(wN, wH), 0.0001);
      float sunSpec = pow(ndoth, 110.0) * 1.45 + pow(ndoth, 24.0) * 0.14;
      float crestFoam = smoothstep(0.155, 0.23, vWaveH) * 0.22 * ripFade;

      // Subtle deep-water trophy drop-off color accent around z = -30.8 (bobberNorm = 0.75)
      float dropD = (distOut - 30.8) * 0.48;
      float dropoff = exp(-(dropD * dropD)) * 0.07;

      diffuseColor.rgb = waterCol + vec3(0.35, 0.56, 0.64) * crestFoam
        + vec3(1.0, 0.98, 0.90) * sunSpec
        + vec3(0.06, 0.40, 0.68) * dropoff;
      diffuseColor.a = mix(0.76, 0.96, smoothstep(3.0, 36.0, distOut));`
    );
};

const waterMesh = new THREE.Mesh(waterGeo, waterMat);
waterMesh.rotation.x = -Math.PI / 2;
waterMesh.position.set(0, 0, -95);
waterMesh.receiveShadow = true;
scene.add(waterMesh);

// ==================== SUNLIT WOODEN PIER (DOCK_WIDE + WOOD_FLOOR_DECK PBR) ====================

const pierGroup = new THREE.Group();
scene.add(pierGroup);

function makeWoodPlankFallbackTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#8b5e3c';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8; i++) {
    const x = i * 64;
    const tone = ['#8f623f', '#7d5232', '#9c6c46', '#72492b'][i % 4];
    g.fillStyle = tone;
    g.fillRect(x + 2, 0, 60, 512);
    g.fillStyle = 'rgba(28, 14, 6, 0.42)';
    g.fillRect(x, 0, 3, 512);
    for (let k = 0; k < 28; k++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255, 224, 182, 0.08)' : 'rgba(30, 14, 5, 0.1)';
      g.fillRect(x + 4 + Math.random() * 52, Math.random() * 512, 3, 25 + Math.random() * 65);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const pierDeckMat = new THREE.MeshStandardMaterial({
  map: makeWoodPlankFallbackTexture(),
  color: 0xe6cca8,
  roughness: 0.68,
  metalness: 0.04,
});

// Photorealistic Poly Haven wood_floor_deck foreground planks raised cleanly above Dock_Wide deck
const deckSurface = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.16, 7.8), pierDeckMat);
deckSurface.position.set(0, 1.78, 6.1);
deckSurface.receiveShadow = true;
deckSurface.castShadow = true;
pierGroup.add(deckSurface);

const curbMat = new THREE.MeshStandardMaterial({
  color: 0x6b472b,
  roughness: 0.82,
  metalness: 0.05,
});
const frontCurb = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.22, 0.28), curbMat);
frontCurb.position.set(0, 1.86, 2.28);
frontCurb.castShadow = true;
frontCurb.receiveShadow = true;
pierGroup.add(frontCurb);

// Mooring timber bollards on left/right corners of the pier edge
for (const side of [-1, 1]) {
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 2.9, 12), curbMat);
  post.position.set(side * 3.42, 1.05, 2.48);
  post.castShadow = true;
  post.receiveShadow = true;
  pierGroup.add(post);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.08, 12), curbMat);
  cap.position.set(side * 3.42, 2.52, 2.48);
  pierGroup.add(cap);
}

const dockModelSlot = new THREE.Group();
pierGroup.add(dockModelSlot);

// ==================== UNIVERSAL OPEN-SOURCE 3D MODEL NORMALIZER ====================

function fitModel(srcScene, targetSize, {
  groundBottom = true,
  rotY = 0,
  tintHex = null,
  emissiveHex = null,
  roughness = null,
  metalness = null,
  doubleSide = false,
  cloneSkinned = false,
  castShadow = true,
  receiveShadow = true,
} = {}) {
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
      o.receiveShadow = receiveShadow;
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const cloned = mats.map((m) => {
          const nm = m.clone();
          if (tintHex !== null && nm.color) nm.color.lerp(new THREE.Color(tintHex), 0.58);
          if (emissiveHex !== null && nm.emissive) {
            nm.emissive.setHex(emissiveHex);
            nm.emissiveIntensity = 0.45;
          }
          if (roughness !== null && 'roughness' in nm) nm.roughness = roughness;
          if (metalness !== null && 'metalness' in nm) nm.metalness = metalness;
          if (doubleSide) nm.side = THREE.DoubleSide;
          return nm;
        });
        o.material = Array.isArray(o.material) ? cloned : cloned[0];
      }
    }
  });
  wrap.add(inner);
  return wrap;
}

// ==================== HERO 3D FISHING ROD WITH REAL-TIME VERTEX BENDING ====================

const rodRig = new THREE.Group();
rodRig.position.set(0.62, 2.02, 3.55);
scene.add(rodRig);

const rodLeanGroup = new THREE.Group();
rodRig.add(rodLeanGroup);

const rodPitchGroup = new THREE.Group();
rodPitchGroup.rotation.y = 0.14;
rodLeanGroup.add(rodPitchGroup);

const rodModelSlot = new THREE.Group();
rodPitchGroup.add(rodModelSlot);

const rodUniforms = {
  uBendY: { value: 0 }, // Positive bends forward/downward toward water/fish!
  uBendX: { value: 0 }, // Lateral bend toward thrashing fish!
};
let rodTipSourceMesh = null;
const rodTipWorld = new THREE.Vector3(0.4, 3.1, 1.2);
const _rodTipLocal = new THREE.Vector3();

// Spinning Reel Crank Arm attached cleanly at the rod grip so player sees it spin while reeling!
const reelCrankGroup = new THREE.Group();
reelCrankGroup.position.set(-0.14, 0.32, -0.09);
rodPitchGroup.add(reelCrankGroup);

const crankMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.85, roughness: 0.22 });
const crankBody = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 14), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.26 }));
crankBody.rotation.z = Math.PI / 2;
reelCrankGroup.add(crankBody);

const crankArmPivot = new THREE.Group();
crankArmPivot.position.set(-0.05, 0, 0);
reelCrankGroup.add(crankArmPivot);

const crankArm = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.13, 0.022), crankMat);
crankArm.position.set(0, 0.055, 0);
crankArmPivot.add(crankArm);

const crankKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.06, 10), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 }));
crankKnob.rotation.z = Math.PI / 2;
crankKnob.position.set(-0.032, 0.115, 0);
crankArmPivot.add(crankKnob);

// Clean temporary placeholder rod until Quaternius FishingRod_Lvl2.glb arrives in Stage 1 (~300ms)
const placeholderRod = new THREE.Mesh(
  new THREE.CylinderGeometry(0.012, 0.036, 3.1, 10),
  new THREE.MeshStandardMaterial({ color: 0x0f766e, metalness: 0.55, roughness: 0.3 })
);
placeholderRod.position.y = 1.45;
rodModelSlot.add(placeholderRod);

function mountOpenSourceFishingRod(rodScene) {
  while (rodModelSlot.children.length > 0) rodModelSlot.remove(rodModelSlot.children[0]);
  const rod = rodScene.clone(true);
  // FishingRod_Lvl2.glb world bounds: Y from -1.39 (butt) to +4.95 (tip), length 6.34
  // Scale by 0.56 -> butt at -0.78m, reel/grip at 0.0m, tip at +2.77m!
  rod.scale.setScalar(0.56);
  rod.position.set(0, 0.34, 0);

  rodTipSourceMesh = null;
  rod.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const nextMats = mats.map((m) => {
        const nm = m.clone();
        nm.onBeforeCompile = (shader) => {
          shader.uniforms.uBendY = rodUniforms.uBendY;
          shader.uniforms.uBendX = rodUniforms.uBendX;
          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              `#include <common>
              uniform float uBendY;
              uniform float uBendX;`
            )
            .replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
              float rodT = clamp((transformed.z + 0.004) / 0.0535, 0.0, 1.0);
              float rodBend = rodT * rodT;
              transformed.y += uBendY * rodBend;
              transformed.x += uBendX * rodBend;
              transformed.z -= (uBendY * uBendY + uBendX * uBendX) * 7.5 * rodBend;`
            );
        };
        return nm;
      });
      o.material = Array.isArray(o.material) ? nextMats : nextMats[0];
      if (!rodTipSourceMesh) rodTipSourceMesh = o;
    }
  });
  rodModelSlot.add(rod);
}

function updateRodTipWorldPos() {
  rodRig.updateMatrixWorld(true);
  if (rodTipSourceMesh) {
    const by = rodUniforms.uBendY.value;
    const bx = rodUniforms.uBendX.value;
    _rodTipLocal.set(bx, 0.0005 + by, 0.0495 - (by * by + bx * bx) * 7.5);
    rodTipWorld.copy(_rodTipLocal).applyMatrix4(rodTipSourceMesh.matrixWorld);
  } else {
    rodTipWorld.set(0, 3.0, 0).applyMatrix4(rodPitchGroup.matrixWorld);
  }
}

// ==================== 3D FISHING LINE & CRISP RED-WHITE BOBBER ====================

const LINE_SEGMENTS = 28;
const linePositions = new Float32Array((LINE_SEGMENTS + 1) * 3);
const lineGeo = new THREE.BufferGeometry();
lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
const lineMat = new THREE.LineBasicMaterial({
  color: 0xe0f7ff,
  transparent: true,
  opacity: 0.88,
});
const fishingLine3D = new THREE.Line(lineGeo, lineMat);
fishingLine3D.visible = false;
fishingLine3D.frustumCulled = false;
scene.add(fishingLine3D);

// Crisp 3D Bobber (Glossy Clearcoat Red Top + Glossy White Bottom + Glowing Yellow Sight Antenna)
const bobberGroup = new THREE.Group();
const bobberRedTop = new THREE.Mesh(
  new THREE.SphereGeometry(0.24, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
  new THREE.MeshPhysicalMaterial({ color: 0xef4444, roughness: 0.14, metalness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.06 })
);
const bobberWhiteBot = new THREE.Mesh(
  new THREE.SphereGeometry(0.24, 18, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
  new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.18, metalness: 0.05, clearcoat: 0.9 })
);
const bobberStem = new THREE.Mesh(
  new THREE.CylinderGeometry(0.032, 0.042, 0.42, 10),
  new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.45, roughness: 0.25 })
);
bobberStem.position.y = 0.34;
const bobberTip = new THREE.Mesh(
  new THREE.SphereGeometry(0.058, 10, 10),
  new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 0.7 })
);
bobberTip.position.y = 0.54;
bobberGroup.add(bobberRedTop, bobberWhiteBot, bobberStem, bobberTip);
bobberGroup.visible = false;
scene.add(bobberGroup);

// ==================== 3D WATER RIPPLES & 3D SPRAY DROPLETS ====================

const ripples3D = [];
const droplets3D = [];
const rippleGeo = new THREE.RingGeometry(0.84, 1.0, 32);
rippleGeo.rotateX(-Math.PI / 2);
const dropletGeo = new THREE.SphereGeometry(0.13, 7, 7);

function spawnRipple3D(wx, wz, maxRadius = 2.6, colorHex = 0xdff8ff, speed = 1.0) {
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.84,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(rippleGeo, mat);
  mesh.position.set(wx, waterHeightAt(wx, wz, state.t) + 0.07, wz);
  mesh.scale.setScalar(0.32);
  scene.add(mesh);
  ripples3D.push({ mesh, mat, wx, wz, r: 0.32, maxR: maxRadius, speed });
  if (ripples3D.length > 44) {
    const old = ripples3D.shift();
    scene.remove(old.mesh);
    old.mat.dispose();
  }
}

function spawnSplash3D(wx, wy, wz, count = 22, colorHex = 0xf4fcff, power = 1.0) {
  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? 0xffffff : colorHex,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(dropletGeo, mat);
    const angle = Math.random() * Math.PI * 2;
    const hSpd = (1.1 + Math.random() * 3.1) * power;
    const vSpd = (3.4 + Math.random() * 5.0) * power;
    mesh.position.set(wx + (Math.random() - 0.5) * 0.55, wy + 0.16, wz + (Math.random() - 0.5) * 0.55);
    mesh.scale.setScalar(0.9 + Math.random() * 1.35);
    scene.add(mesh);
    droplets3D.push({
      mesh,
      mat,
      vx: Math.cos(angle) * hSpd,
      vy: vSpd,
      vz: Math.sin(angle) * hSpd,
      life: 0.5 + Math.random() * 0.45,
      maxLife: 0.95,
    });
  }
  while (droplets3D.length > 180) {
    const old = droplets3D.shift();
    scene.remove(old.mesh);
    old.mat.dispose();
  }
}

// ==================== 3D MODEL BANK, ANIMATED FISH & COASTAL SCENERY ====================

const modelBank = {
  rod: null,
  dock: null,
  boat: null,
  sailboat: null,
  pine1: null,
  pine2: null,
  rock1: null,
  cliff: null,
  coastRocks: null,
  boulder: null,
  fish: {
    clownfish: null,
    bluetang: null,
    grouper: null,
    angler: null,
    butterfly: null,
    goldfish: null,
  },
};

const ambientFishList = [];
const bobbingBoats = [];
const sceneryGroup = new THREE.Group();
scene.add(sceneryGroup);

// Approaching fish (underwater during waiting/bite) & Hooked thrashing/leaping fish (during fighting)
const approachFishRoot = new THREE.Group();
approachFishRoot.visible = false;
scene.add(approachFishRoot);
let approachFishAnim = null;

const hookedFishRoot = new THREE.Group();
hookedFishRoot.visible = false;
scene.add(hookedFishRoot);
let hookedFishAnim = null;

function createAnimatedFish(modelKey, targetSize, { tintHex = null, emissiveHex = null, castShadow = false } = {}) {
  const bank = modelBank.fish[modelKey];
  if (!bank) return null;
  const wrap = fitModel(bank.scene, targetSize, {
    groundBottom: false,
    rotY: 0, // Quaternius fish head faces +Z naturally!
    tintHex,
    emissiveHex,
    roughness: 0.24,
    metalness: 0.16,
    cloneSkinned: true,
    castShadow,
    receiveShadow: true,
  });
  const mixer = new THREE.AnimationMixer(wrap);
  const actions = {};
  for (const clip of bank.animations || []) {
    if (/Swimming_Normal/i.test(clip.name)) actions.normal = mixer.clipAction(clip);
    else if (/Swimming_Fast/i.test(clip.name)) actions.fast = mixer.clipAction(clip);
    else if (/Swimming_Impulse/i.test(clip.name)) actions.impulse = mixer.clipAction(clip);
    else if (/Out_Of_Water/i.test(clip.name)) actions.out = mixer.clipAction(clip);
    else if (/Attack/i.test(clip.name)) actions.attack = mixer.clipAction(clip);
  }
  const fallbackClip = bank.animations?.[0] ? mixer.clipAction(bank.animations[0]) : null;
  let currentAction = actions.normal || fallbackClip;
  if (currentAction) currentAction.play();

  function setClip(name, speed = 1.0) {
    const next = actions[name] || actions.normal || fallbackClip;
    if (!next) return;
    if (next !== currentAction) {
      if (currentAction) currentAction.fadeOut(0.15);
      next.reset().fadeIn(0.15).play();
      currentAction = next;
    }
    next.timeScale = speed;
  }

  return { mesh: wrap, mixer, setClip };
}

function spawnAmbientCoveFish() {
  if (ambientFishList.length > 0) return;
  const schoolConfigs = [
    { key: 'clownfish', size: 1.25, cx: -5.5, cz: -10.0, rx: 4.0, rz: 2.8, y: -0.45, spd: 0.55 },
    { key: 'butterfly', size: 1.15, cx: 4.8, cz: -11.5, rx: 3.8, rz: 2.6, y: -0.42, spd: 0.62 },
    { key: 'goldfish', size: 1.18, cx: -2.0, cz: -7.8, rx: 3.2, rz: 1.9, y: -0.38, spd: 0.68 },
    { key: 'grouper', size: 1.55, cx: 8.5, cz: -16.8, rx: 4.8, rz: 3.6, y: -0.68, spd: 0.44 },
    { key: 'bluetang', size: 1.48, cx: -8.8, cz: -18.5, rx: 5.0, rz: 3.8, y: -0.65, spd: 0.52 },
    { key: 'butterfly', size: 1.22, cx: 1.5, cz: -14.5, rx: 4.6, rz: 3.2, y: -0.55, spd: 0.48 },
    { key: 'clownfish', size: 1.28, cx: 10.5, cz: -12.5, rx: 3.6, rz: 2.8, y: -0.48, spd: 0.58 },
    { key: 'goldfish', size: 1.25, cx: -6.8, cz: -13.8, rx: 4.2, rz: 3.0, y: -0.52, spd: 0.50 },
    { key: 'bluetang', size: 2.05, cx: 3.5, cz: -27.0, rx: 7.5, rz: 4.8, y: -0.88, spd: 0.38 },
    { key: 'grouper', size: 1.85, cx: -7.5, cz: -25.5, rx: 6.8, rz: 4.2, y: -0.82, spd: 0.42 },
    { key: 'angler', size: 2.35, cx: 0.0, cz: -34.5, rx: 8.5, rz: 4.0, y: -1.05, spd: 0.32, tintHex: 0xffc83d },
    { key: 'butterfly', size: 1.08, cx: -2.8, cz: -6.4, rx: 2.4, rz: 1.5, y: -0.36, spd: 0.72 },
  ];

  for (let i = 0; i < schoolConfigs.length; i++) {
    const cfg = schoolConfigs[i];
    const inst = createAnimatedFish(cfg.key, cfg.size, { tintHex: cfg.tintHex || null, castShadow: false });
    if (!inst) continue;
    inst.setClip('normal', 0.85 + Math.random() * 0.35);
    scene.add(inst.mesh);
    ambientFishList.push({
      ...inst,
      ...cfg,
      phase: Math.random() * Math.PI * 2,
      dir: i % 2 === 0 ? 1 : -1,
    });
  }
}

function mountApproachingFish(sp) {
  while (approachFishRoot.children.length > 0) approachFishRoot.remove(approachFishRoot.children[0]);
  approachFishAnim = createAnimatedFish(sp.modelKey, sp.size3d * 1.18, {
    tintHex: sp.tintHex,
    emissiveHex: sp.emissiveHex,
    castShadow: false,
  });
  if (approachFishAnim) {
    approachFishAnim.setClip('normal', 1.15);
    approachFishRoot.add(approachFishAnim.mesh);
    approachFishRoot.visible = true;
  }
}

function mountHookedFish(sp) {
  while (hookedFishRoot.children.length > 0) hookedFishRoot.remove(hookedFishRoot.children[0]);
  hookedFishAnim = createAnimatedFish(sp.modelKey, sp.size3d * 1.48, {
    tintHex: sp.tintHex,
    emissiveHex: sp.emissiveHex,
    castShadow: true,
  });
  if (hookedFishAnim) {
    hookedFishAnim.setClip('fast', 1.65);
    hookedFishRoot.add(hookedFishAnim.mesh);
    hookedFishRoot.visible = true;
  }
}

function mountMainDockAndJetties() {
  if (!modelBank.dock) return;
  while (dockModelSlot.children.length > 0) dockModelSlot.remove(dockModelSlot.children[0]);
  // Main wooden pier framing the crisp Poly Haven boardwalk (pilings + side posts + mooring ropes visible!)
  const mainDock = modelBank.dock.clone(true);
  mainDock.scale.setScalar(0.55);
  mainDock.position.set(0, -0.48, 8.2);
  mainDock.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  dockModelSlot.add(mainDock);

  // Scenic secondary coastal fisherman's jetty in left cove (cleanly separated from moored Boat.glb!)
  const sideDock = modelBank.dock.clone(true);
  sideDock.scale.setScalar(0.42);
  sideDock.position.set(-21.5, -0.35, -23.5);
  sideDock.rotation.y = 0.72;
  sideDock.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = true;
    }
  });
  dockModelSlot.add(sideDock);
}

// Sculpted Sunlit Coastal Headland Islands & Distant Cove Peninsula so ALL pines & cliffs sit 100% grounded!
const headlandMat = new THREE.MeshStandardMaterial({
  color: 0x3b6b45,
  roughness: 0.92,
  metalness: 0.02,
});
const headlandShoreMat = new THREE.MeshStandardMaterial({
  color: 0x877b69,
  roughness: 0.94,
  metalness: 0.03,
});
function addCoastalHeadland(cx, cz, rx, ry, rz) {
  const hillGeo = new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const pos = hillGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n = 1 + Math.sin(vx * 4.3 + vz * 3.1 + cx) * 0.1 + Math.cos(vx * 7.1 - vz * 5.2 + cz) * 0.06;
    pos.setXYZ(i, vx * rx * n, vy * ry * n, vz * rz * n);
  }
  hillGeo.computeVertexNormals();
  const hill = new THREE.Mesh(hillGeo, headlandMat);
  hill.position.set(cx, -0.9, cz);
  hill.receiveShadow = true;
  sceneryGroup.add(hill);

  const rockBase = new THREE.Mesh(new THREE.CylinderGeometry(rx * 0.98, rx * 1.12, 2.2, 18), headlandShoreMat);
  rockBase.position.set(cx, -0.5, cz);
  sceneryGroup.add(rockBase);
}
// Left headland, Right headland, and Distant Scenic Alpine-Coastal Cove Ridge!
addCoastalHeadland(-31, -46, 20, 9.5, 22);
addCoastalHeadland(33, -48, 21, 10.2, 22);
addCoastalHeadland(-20, -90, 28, 12.5, 16);
addCoastalHeadland(28, -92, 28, 13.0, 16);
addCoastalHeadland(4, -96, 22, 9.2, 14);

const cliffSlot = new THREE.Group();
const coastRocksSlot = new THREE.Group();
const boulderSlot = new THREE.Group();
const pineSlot = new THREE.Group();
const boatSlot = new THREE.Group();
const sailboatSlot = new THREE.Group();
sceneryGroup.add(cliffSlot, coastRocksSlot, boulderSlot, pineSlot, boatSlot, sailboatSlot);

function clearSlot(group) {
  while (group.children.length > 0) group.remove(group.children[0]);
}

function mountCliffs() {
  if (!modelBank.cliff) return;
  clearSlot(cliffSlot);
  // Framed inside 54° FOV: left & right coastal headlands + scenic distant bay peninsulas
  const cliffPlacements = [
    { x: -29, y: -1.1, z: -40, size: 58, rotY: 0.92 },
    { x: 31, y: -1.1, z: -44, size: 62, rotY: -0.95 },
    { x: -19, y: -1.6, z: -86, size: 78, rotY: 0.14 },
    { x: 30, y: -1.5, z: -90, size: 74, rotY: -0.24 },
  ];
  for (const c of cliffPlacements) {
    const m = fitModel(modelBank.cliff, c.size, {
      groundBottom: true,
      rotY: c.rotY,
      doubleSide: true,
      castShadow: false,
      receiveShadow: true,
    });
    m.position.set(c.x, c.y, c.z);
    cliffSlot.add(m);
  }
}

function mountCoastRocks() {
  const rockSrcA = modelBank.coastRocks || modelBank.rock1;
  if (!rockSrcA) return;
  clearSlot(coastRocksSlot);
  const outcropSpots = [
    { x: -20, y: -0.5, z: -26, size: 17, rotY: 0.55 },
    { x: 21, y: -0.5, z: -27, size: 18, rotY: -0.85 },
    { x: -34, y: -0.7, z: -58, size: 26, rotY: 1.3 },
    { x: 36, y: -0.7, z: -60, size: 26, rotY: -1.5 },
  ];
  for (const r of outcropSpots) {
    const m = fitModel(rockSrcA, r.size, {
      groundBottom: true,
      rotY: r.rotY,
      doubleSide: true,
      castShadow: false,
      receiveShadow: true,
    });
    m.position.set(r.x, r.y, r.z);
    coastRocksSlot.add(m);
  }
}

function mountBoulders() {
  const boulderSrc = modelBank.boulder || modelBank.rock1;
  if (!boulderSrc) return;
  clearSlot(boulderSlot);
  const boulderSpots = [
    { x: -14.5, y: -0.45, z: -23.5, size: 5.4, rotY: 0.7 },
    { x: 15.5, y: -0.4, z: -22.0, size: 5.2, rotY: 2.1 },
    { x: 19.5, y: -0.45, z: -34.5, size: 7.0, rotY: 1.2 },
    { x: -19.5, y: -0.45, z: -35.5, size: 6.8, rotY: -0.6 },
  ];
  for (const b of boulderSpots) {
    const m = fitModel(boulderSrc, b.size, {
      groundBottom: true,
      rotY: b.rotY,
      castShadow: false,
      receiveShadow: true,
    });
    m.position.set(b.x, b.y, b.z);
    boulderSlot.add(m);
  }
}

function mountPineGroves() {
  if (!modelBank.pine1 && !modelBank.pine2) return;
  clearSlot(pineSlot);
  const pineSpots = [
    // Left sunlit coastal headland evergreen grove (grounded firmly on left headland!)
    { x: -25, y: 4.2, z: -38, s: 11.5, t: 1 },
    { x: -30, y: 6.4, z: -43, s: 13.8, t: 2 },
    { x: -35, y: 7.2, z: -47, s: 15.0, t: 1 },
    { x: -24, y: 4.0, z: -48, s: 11.8, t: 2 },
    { x: -37, y: 6.2, z: -54, s: 14.5, t: 1 },
    { x: -29, y: 5.5, z: -56, s: 13.2, t: 2 },
    // Right sunlit coastal headland evergreen grove (grounded firmly on right headland!)
    { x: 26, y: 4.2, z: -39, s: 11.5, t: 2 },
    { x: 31, y: 6.8, z: -44, s: 14.0, t: 1 },
    { x: 37, y: 7.6, z: -49, s: 15.2, t: 2 },
    { x: 26, y: 4.5, z: -51, s: 12.0, t: 1 },
    { x: 38, y: 6.6, z: -56, s: 14.8, t: 2 },
    { x: 31, y: 5.8, z: -58, s: 13.5, t: 1 },
    // Distant scenic coastal bay peninsula evergreens (grounded solidly on distant hills!)
    { x: -26, y: 7.5, z: -88, s: 15.5, t: 1 },
    { x: -16, y: 8.8, z: -90, s: 16.5, t: 2 },
    { x: -5, y: 5.5, z: -92, s: 13.8, t: 1 },
    { x: 6, y: 6.2, z: -95, s: 14.5, t: 2 },
    { x: 20, y: 7.8, z: -91, s: 15.8, t: 1 },
    { x: 31, y: 9.2, z: -91, s: 17.0, t: 2 },
  ];
  for (let i = 0; i < pineSpots.length; i++) {
    const p = pineSpots[i];
    const src = p.t === 1 ? (modelBank.pine1 || modelBank.pine2) : (modelBank.pine2 || modelBank.pine1);
    const tree = fitModel(src, p.s, {
      groundBottom: true,
      rotY: i * 1.37,
      castShadow: false,
      receiveShadow: false,
    });
    tree.position.set(p.x, p.y, p.z);
    pineSlot.add(tree);
  }
}

function mountBoats() {
  bobbingBoats.length = 0;
  clearSlot(boatSlot);
  clearSlot(sailboatSlot);
  if (modelBank.boat) {
    const boat = fitModel(modelBank.boat, 5.8, {
      groundBottom: true,
      rotY: 0.78,
      castShadow: false,
      receiveShadow: true,
    });
    boat.position.set(-10.8, -0.15, -16.5);
    boatSlot.add(boat);
    bobbingBoats.push({ mesh: boat, baseX: -10.8, baseZ: -16.5, baseRotY: 0.78, driftSpeed: 0, phase: 0.4, sink: -0.22 });
  }
  if (modelBank.sailboat) {
    const sail = fitModel(modelBank.sailboat, 10.6, {
      groundBottom: true,
      rotY: Math.PI * 0.52,
      castShadow: false,
      receiveShadow: false,
    });
    sail.position.set(14.0, -0.2, -48.0);
    sailboatSlot.add(sail);
    bobbingBoats.push({ mesh: sail, baseX: 14.0, baseZ: -48.0, baseRotY: Math.PI * 0.52, driftSpeed: -0.85, phase: 2.1, sink: -0.26 });
  }
}

// ==================== DEDICATED 3D TROPHY SHOWCASE FOR #catch-preview ====================

let trophyRenderer = null;
const trophyScene = new THREE.Scene();
const trophyCamera = new THREE.PerspectiveCamera(34, 280 / 140, 0.1, 40);
trophyCamera.position.set(0, 0.25, 4.1);
trophyCamera.lookAt(0, 0, 0);

const trophyHemi = new THREE.HemisphereLight(0xe0f7ff, 0x0c3452, 1.35);
trophyScene.add(trophyHemi);
const trophyKey = new THREE.DirectionalLight(0xfff6e5, 2.8);
trophyKey.position.set(4, 5, 6);
trophyScene.add(trophyKey);
const trophyRim = new THREE.DirectionalLight(0x38bdf8, 1.8);
trophyRim.position.set(-4, 2, -5);
trophyScene.add(trophyRim);

const trophySlot = new THREE.Group();
trophyScene.add(trophySlot);
let trophyFishAnim = null;

try {
  trophyRenderer = new THREE.WebGLRenderer({
    canvas: catchPreview,
    alpha: true,
    antialias: true,
    powerPreference: 'default',
  });
  trophyRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  trophyRenderer.setSize(280, 140, false);
  trophyRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  trophyRenderer.toneMappingExposure = 1.12;
  trophyRenderer.outputColorSpace = THREE.SRGBColorSpace;
} catch {
  trophyRenderer = null;
}

function mountCatchTrophy3D(sp) {
  while (trophySlot.children.length > 0) trophySlot.remove(trophySlot.children[0]);
  trophyFishAnim = createAnimatedFish(sp.modelKey, 2.35, {
    tintHex: sp.tintHex,
    emissiveHex: sp.emissiveHex,
    castShadow: false,
  });
  if (trophyFishAnim) {
    trophyFishAnim.setClip('normal', 1.25);
    trophySlot.add(trophyFishAnim.mesh);
    trophySlot.rotation.set(0.08, Math.PI * 0.42, 0);
  }
  if (trophyRim) {
    trophyRim.color.set(sp.color);
  }
}

// ==================== STAGED OPEN-SOURCE ASSET STREAMING ====================

async function loadOpenSourceAssets() {
  const loadGltf = (url) => gltfLoader.loadAsync(url).catch((e) => {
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

  // Safety fallback so loading pill NEVER blocks the HUD even if a CDN asset is slow
  setTimeout(() => { if (loadingPill) loadingPill.hidden = true; }, 2200);

  // Fire Poly Haven HDRI & Pier Wood PBR immediately in parallel (never blocks Stage-1 pill or Stage-2 models!)
  new HDRLoader()
    .setCrossOrigin('anonymous')
    .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr`)
    .then((hdrTex) => {
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      const envMap = pmrem.fromEquirectangular(hdrTex).texture;
      scene.environment = envMap;
      scene.background = hdrTex;
      scene.backgroundBlurriness = 0.01;
      scene.backgroundIntensity = 1.04;
      skyDome.visible = false;
      trophyScene.environment = envMap;
    })
    .catch(() => {});

  loadTex(`${PH_CDN}/Textures/jpg/1k/wood_floor_deck/wood_floor_deck_diff_1k.jpg`, 3.5, 4.0, true).then((t) => {
    if (t) {
      pierDeckMat.map = t;
      pierDeckMat.color.setHex(0xf2e0c8);
      pierDeckMat.needsUpdate = true;
    }
  });
  loadTex(`${PH_CDN}/Textures/jpg/1k/wood_floor_deck/wood_floor_deck_nor_gl_1k.jpg`, 3.5, 4.0, false).then((t) => {
    if (t) {
      pierDeckMat.normalMap = t;
      pierDeckMat.normalScale = new THREE.Vector2(1.25, 1.25);
      pierDeckMat.needsUpdate = true;
    }
  });

  // STAGE 1 (Fast jsDelivr Quaternius Hero GLBs ONLY -> hides loading pill immediately!):
  await Promise.all([
    loadGltf(`${QUAT_CDN}/cute_fish_pack/FishingRod_Lvl2.glb`).then((g) => {
      if (g) {
        modelBank.rod = g.scene;
        mountOpenSourceFishingRod(g.scene);
      }
    }),
    loadGltf(`${QUAT_CDN}/cute_fish_pack/Dock_Wide.glb`).then((g) => {
      if (g) {
        modelBank.dock = g.scene;
        mountMainDockAndJetties();
      }
    }),
    loadGltf(`${QUAT_CDN}/cute_fish_pack/Clownfish.glb`).then((g) => { if (g) modelBank.fish.clownfish = g; }),
    loadGltf(`${QUAT_CDN}/cute_fish_pack/BlueTang.glb`).then((g) => { if (g) modelBank.fish.bluetang = g; }),
    loadGltf(`${QUAT_CDN}/cute_fish_pack/CoralGrouper.glb`).then((g) => { if (g) modelBank.fish.grouper = g; }),
    loadGltf(`${QUAT_CDN}/cute_fish_pack/Anglerfish.glb`).then((g) => { if (g) modelBank.fish.angler = g; }),
    loadGltf(`${QUAT_CDN}/cute_fish_pack/ButterflyFish.glb`).then((g) => { if (g) modelBank.fish.butterfly = g; }),
    loadGltf(`${QUAT_CDN}/cute_fish_pack/BlueGoldfish.glb`).then((g) => { if (g) modelBank.fish.goldfish = g; }),
  ]);

  // Stage-1 hero models & 6 animated 3D fish ready -> populate ambient reef life & hide loading pill IMMEDIATELY!
  spawnAmbientCoveFish();
  if (loadingPill) loadingPill.hidden = true;

  // STAGE 2: Fast Quaternius Boats/Pines/Rocks + Poly Haven Coastal Cliffs/Rocks/Seabed in parallel!
  Promise.all([
    loadGltf(`${QUAT_CDN}/cute_fish_pack/Boat.glb`).then((g) => { if (g) { modelBank.boat = g.scene; mountBoats(); } }),
    loadGltf(`${QUAT_CDN}/ships_pack/BoatWSail.glb`).then((g) => { if (g) { modelBank.sailboat = g.scene; mountBoats(); } }),
    loadGltf(`${QUAT_CDN}/nature_pack/PineTree_1.glb`).then((g) => { if (g) { modelBank.pine1 = g.scene; mountPineGroves(); } }),
    loadGltf(`${QUAT_CDN}/nature_pack/PineTree_2.glb`).then((g) => { if (g) { modelBank.pine2 = g.scene; mountPineGroves(); } }),
    loadGltf(`${QUAT_CDN}/nature_pack/Rock_1.glb`).then((g) => { if (g) { modelBank.rock1 = g.scene; mountCoastRocks(); mountBoulders(); } }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/coastal_cliff_01/coastal_cliff_01_1k.gltf`).then((g) => { if (g) { modelBank.cliff = g.scene; mountCliffs(); } }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/coast_rocks_01/coast_rocks_01_1k.gltf`).then((g) => { if (g) { modelBank.coastRocks = g.scene; mountCoastRocks(); } }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/boulder_01/boulder_01_1k.gltf`).then((g) => { if (g) { modelBank.boulder = g.scene; mountBoulders(); } }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/coast_sand_01/coast_sand_01_diff_1k.jpg`, 24, 18, true).then((t) => {
      if (t) {
        seabedMat.map = t;
        seabedMat.color.setHex(0xc9ba95);
        seabedMat.needsUpdate = true;
      }
    }),
  ]);
}
loadOpenSourceAssets();

// ==================== GAMEPLAY LOGIC (100% PRESERVED MECHANICS) ====================

function addCallout(text, color = '#fde047', scale = 1.0) {
  state.callouts.push({ text, color, scale, life: 1.35, maxLife: 1.35 });
  if (state.callouts.length > 4) state.callouts.shift();
}

function showBanner(text, kind = '', duration = 2.0) {
  state.bannerText = text;
  state.bannerKind = kind;
  state.bannerTimer = duration;
  actionBanner.textContent = text;
  actionBanner.className = 'fish-banner' + (kind ? ' ' + kind : '');
  actionBanner.hidden = false;
}

function setPhaseLabel(text) {
  hudPhase.textContent = text;
}

function updateDexProgress() {
  const unlocked = SPECIES.filter((s) => state.dex[s.id]?.count > 0).length;
  dexProgressEl.textContent = `${unlocked}/${SPECIES.length}`;
}

function renderDexModal() {
  dexGrid.innerHTML = '';
  for (const sp of SPECIES) {
    const rec = state.dex[sp.id];
    const unlocked = rec && rec.count > 0;
    const item = document.createElement('div');
    item.className = 'dex-item' + (unlocked ? '' : ' locked');
    item.innerHTML = `
      <div class="dex-head">
        <span class="dex-name">${unlocked ? sp.name : '???'}</span>
        <span class="dex-tag" style="background:${sp.color}26;color:${sp.color};border:1px solid ${sp.color}66">${sp.rarityLabel}</span>
      </div>
      <div class="dex-meta">
        ${unlocked
          ? `钓获：<strong>${rec.count}</strong> 条<br/>最重纪录：<strong>${rec.bestKg.toFixed(2)} kg</strong><br/>基础分：${sp.basePoints}`
          : `出没深度：${Math.round(sp.minDist * 100)}%+ 远投区<br/>尚未解锁该鱼种`}
      </div>
    `;
    dexGrid.appendChild(item);
  }
}

function pickFishForDistance(distNorm) {
  const candidates = SPECIES.filter((s) => distNorm >= s.minDist - 0.05);
  const weights = candidates.map((s) => {
    const deepBonus = distNorm > 0.75 ? 1.8 : 1;
    if (s.rarity === 'MYTHIC') return 6 * deepBonus;
    if (s.rarity === 'EPIC') return 14 * deepBonus;
    if (s.rarity === 'RARE') return 24;
    if (s.rarity === 'UNCOMMON') return 36;
    return 44;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r <= 0) return candidates[i];
  }
  return candidates[0];
}

function resetToIdle(msg = '') {
  state.phase = 'idle';
  state.castPower = 0;
  state.imuPeakSwing = 0;
  state.fish = null;
  state.shadowVisible = false;
  state.tension = 40;
  state.rodFlex = 0;
  state.fishLateral = 0;
  state.fishLeapProgress = -1;
  bobberGroup.visible = false;
  fishingLine3D.visible = false;
  approachFishRoot.visible = false;
  hookedFishRoot.visible = false;
  setPhaseLabel('准备抛竿 · 按住语音键或空格甩杆');
  if (msg) showBanner(msg, '', 1.8);
}

function launchCast(power) {
  const clamped = Math.max(0.22, Math.min(1, power));
  state.phase = 'casting';
  state.castTargetNorm = 0.22 + clamped * 0.72;
  state.castProgress = 0;
  state.fishLateral = (Math.random() - 0.5) * 0.22;
  state.rodFlex = -0.7;
  bobberGroup.visible = true;
  fishingLine3D.visible = true;
  approachFishRoot.visible = false;
  hookedFishRoot.visible = false;
  shell.sfx.whoosh(0.85 + clamped * 0.5);
  const distM = Math.round(10 + clamped * 38);
  setPhaseLabel(`抛竿 ${distM}m…`);
  showBanner(clamped > 0.8 ? `🔥 超级远投 ${distM}m！(深水稀有区)` : `🎣 抛投 ${distM}m`, '', 1.5);
  if (clamped > 0.8) addCallout(`🔥 超级远投 ${distM}m!`, '#facc15', 1.15);
}

function enterWaiting() {
  state.phase = 'waiting';
  state.bobberNorm = state.castTargetNorm;
  const wp = waterWorldPos(state.bobberNorm, state.fishLateral);
  state.bobberWorld.set(wp.x, wp.y, wp.z);
  spawnSplash3D(wp.x, wp.y, wp.z, 20, 0xe8f9ff, 0.85);
  spawnRipple3D(wp.x, wp.z, 3.2, 0xd8f8ff, 1.15);
  shell.sfx.splash();

  state.fish = pickFishForDistance(state.bobberNorm);
  state.waitTimer = 1.9 + Math.random() * 2.6;
  state.nibbleTimer = 0.7 + Math.random() * 0.8;
  state.shadowVisible = true;
  state.shadowDist = 5.4;
  state.shadowAngle = Math.random() * Math.PI * 2;
  mountApproachingFish(state.fish);
  setPhaseLabel('静候鱼讯… 留意 3D 浮漂下沉！');
}

function enterBite() {
  state.phase = 'bite';
  state.biteDuration = state.fish.hookWindow;
  state.biteTimer = state.biteDuration;
  state.bobberDip = 0.42;
  state.shake = 0.25;
  const wp = waterWorldPos(state.bobberNorm, state.fishLateral);
  spawnSplash3D(wp.x, wp.y, wp.z, 28, 0xfef08a, 1.2);
  spawnRipple3D(wp.x, wp.z, 4.6, 0xfde047, 1.7);
  if (approachFishAnim) approachFishAnim.setClip('attack', 1.6);
  shell.sfx.splash();
  shell.sfx.chime(9);
  shell.sfx.chime(12);
  setPhaseLabel('⚡ 咬钩了！立刻上扬提竿！');
  showBanner('⚡ BITE! 咬钩！立刻向上提竿 / 按空格！', 'alert', state.biteDuration + 0.15);
  addCallout('⚡ 咬钩! 提竿!', '#fef08a', 1.25);
}

function triggerHook() {
  if (state.phase !== 'bite') return;
  const reactSec = state.biteDuration - state.biteTimer;
  state.perfectHook = reactSec < 0.45;
  state.phase = 'fighting';
  state.maxLineDist = 18 + state.bobberNorm * 28;
  state.lineDist = state.perfectHook ? state.maxLineDist * 0.86 : state.maxLineDist;
  state.tension = 46;
  state.dangerTime = 0;
  state.slackTime = 0;
  state.fishPullDir = Math.random() < 0.5 ? -1 : 1;
  state.fishPullTimer = 1.6 + Math.random() * 1.4;
  state.fishSurging = false;
  state.fishSurgeTimer = 2.0 + Math.random() * 1.5;
  state.fishLeapTimer = 0.65 + Math.random() * 0.6;
  state.fishLeapProgress = -1;
  state.imuCircleEnergy = 0;
  state.rodFlex = 0.9;
  state.shake = 0.32;

  bobberGroup.visible = false;
  approachFishRoot.visible = false;
  mountHookedFish(state.fish);

  const wp = waterWorldPos(state.bobberNorm, state.fishLateral);
  spawnSplash3D(wp.x, wp.y, wp.z, 34, 0x7dd3fc, 1.35);
  spawnRipple3D(wp.x, wp.z, 5.2, 0x67e8f9, 1.6);
  shell.sfx.hit(0.9);
  shell.sfx.chime(state.perfectHook ? 7 : 4);

  setPhaseLabel('遛鱼中！画圈收线 + 反向压竿控张力');
  showBanner(
    state.perfectHook
      ? `✨ 完美提竿！(${Math.round(reactSec * 1000)}ms) 快摇轮收线！`
      : `🎣 刺鱼成功！画圈收线并反向压竿！`,
    '',
    2.0
  );
  addCallout(state.perfectHook ? '✨ 完美提竿!' : '🎣 刺鱼成功!', state.perfectHook ? '#34f5a8' : '#38bdf8', 1.15);
}

function triggerFishLeap() {
  if (state.phase !== 'fighting' || state.fishLeapProgress >= 0 || !state.fish) return;
  state.fishLeapProgress = 0;
  state.fishLeapHeight = 1.55 + Math.min(1.4, state.fish.size3d * 0.48);
  if (hookedFishAnim) hookedFishAnim.setClip('out', 1.85);
  const wp = waterWorldPos(state.bobberNorm, state.fishLateral);
  spawnSplash3D(wp.x, wp.y, wp.z, 26, 0xe8f9ff, 1.3);
  spawnRipple3D(wp.x, wp.z, 4.4, 0xbae6fd, 1.5);
  shell.sfx.splash();
}

function finishCatch() {
  state.phase = 'caught';
  const sp = state.fish;
  const randFactor = Math.pow(Math.random(), 1.35);
  const kg = sp.minKg + (sp.maxKg - sp.minKg) * (0.15 + randFactor * 0.85);
  const weightBonus = Math.round((kg / sp.maxKg) * sp.basePoints * 0.65);
  const perfectBonus = state.perfectHook ? Math.round(sp.basePoints * 0.2) : 0;
  const pts = sp.basePoints + weightBonus + perfectBonus;

  state.score += pts;
  state.catches++;
  hudScore.textContent = String(state.score);
  hudCount.textContent = String(state.catches);

  const prev = state.dex[sp.id] || { count: 0, bestKg: 0 };
  const isNewRecord = kg > prev.bestKg;
  state.dex[sp.id] = {
    count: prev.count + 1,
    bestKg: Math.max(prev.bestKg, kg),
  };
  saveDex(state.dex);
  updateDexProgress();

  const wp = waterWorldPos(0.10, state.fishLateral);
  spawnSplash3D(wp.x, wp.y, wp.z, 42, 0xfde047, 1.5);
  spawnRipple3D(wp.x, wp.z, 5.6, 0xfef08a, 1.6);
  hookedFishRoot.visible = false;
  fishingLine3D.visible = false;
  shell.sfx.fanfare();

  // Populate catch card + mount real animated 3D fish trophy in #catch-preview!
  catchRarity.textContent = `${sp.rarity} · ${sp.rarityLabel}`;
  catchRarity.style.background = sp.color + '28';
  catchRarity.style.color = sp.color;
  catchRarity.style.border = `1px solid ${sp.color}88`;
  catchName.textContent = `${sp.name} (${sp.en})`;
  catchWeight.textContent = `${kg.toFixed(2)} kg`;
  catchPoints.textContent = `+${pts}`;
  catchRecord.hidden = !isNewRecord;
  catchFlavor.textContent = sp.flavor;

  mountCatchTrophy3D(sp);
  catchOverlay.hidden = false;
}

function endTournament() {
  state.active = false;
  catchOverlay.hidden = true;
  dexOverlay.hidden = true;
  overlayTitle.textContent = '🏆 3分钟钓王赛结束！';
  overlayDesc.textContent = '渔获已计入海岸图鉴，再来一局冲击更高总分与传说龙王鱼吧！';
  resultSummary.hidden = false;
  const unlocked = SPECIES.filter((s) => state.dex[s.id]?.count > 0).length;
  resultSummary.innerHTML = `总积分：<strong>${state.score}</strong> 分 · 钓获 <strong>${state.catches}</strong> 条 · 图鉴解锁 <strong>${unlocked}/${SPECIES.length}</strong>`;
  btnStart.textContent = '再钓一局 🎣';
  startOverlay.hidden = false;
  shell.sfx.fanfare();
}

function startGame() {
  shell.sfx.ensure();
  state.active = true;
  state.score = 0;
  state.catches = 0;
  state.timeLeft = 180;
  hudScore.textContent = '0';
  hudCount.textContent = '0';
  hudTimerWrap.hidden = state.mode !== 'tournament';
  hudLeft.hidden = false;
  hudRight.hidden = false;
  startOverlay.hidden = true;
  catchOverlay.hidden = true;
  dexOverlay.hidden = true;
  resultSummary.hidden = true;
  updateDexProgress();
  resetToIdle('按住语音键前甩（或按住空格松开）开始抛竿！');
}

// ==================== UI & KEYBOARD / MOUSE BINDINGS ====================

modeGroup.addEventListener('click', (e) => {
  const chip = e.target.closest('.vs-chip');
  if (!chip) return;
  for (const c of modeGroup.querySelectorAll('.vs-chip')) c.classList.remove('active');
  chip.classList.add('active');
  state.mode = chip.dataset.mode;
});

btnStart.addEventListener('click', startGame);
btnContinueFish.addEventListener('click', () => {
  catchOverlay.hidden = true;
  resetToIdle();
});

btnDex.addEventListener('click', () => {
  renderDexModal();
  dexOverlay.hidden = false;
});
btnCloseDex.addEventListener('click', () => {
  dexOverlay.hidden = true;
});
btnModeMenu.addEventListener('click', () => {
  state.active = false;
  overlayTitle.textContent = '🎣 体感垂钓大师';
  resultSummary.hidden = true;
  btnStart.textContent = '开始垂钓 🎣';
  startOverlay.hidden = false;
});

window.addEventListener('keydown', (e) => {
  if (!state.active || !dexOverlay.hidden || !catchOverlay.hidden) {
    if (e.code === 'Space' && !catchOverlay.hidden) {
      e.preventDefault();
      catchOverlay.hidden = true;
      resetToIdle();
    }
    return;
  }
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = true;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = true;
  if (e.code === 'KeyW' || e.code === 'ArrowUp') {
    if (state.phase === 'bite') triggerHook();
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) {
      if (state.phase === 'idle') {
        state.phase = 'charging';
        state.castPower = 0.15;
        state.castDir = 1;
        setPhaseLabel('蓄力中… 松开空格抛竿！');
      } else if (state.phase === 'bite') {
        triggerHook();
      } else if (state.phase === 'fighting') {
        state.spaceTapBoost = Math.min(1.4, state.spaceTapBoost + 0.55);
      }
    }
    state.keys.space = true;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = false;
  if (e.code === 'Space') {
    state.keys.space = false;
    if (state.active && state.phase === 'charging' && !state.imuPrimaryDown) {
      launchCast(state.castPower);
    }
  }
});

glCanvas.addEventListener('pointerdown', (e) => {
  if (!state.active || !dexOverlay.hidden || !catchOverlay.hidden) return;
  shell.sfx.ensure();
  state.mouseDown = true;
  if (state.phase === 'idle') {
    state.phase = 'charging';
    state.castPower = 0.15;
    state.castDir = 1;
    setPhaseLabel('蓄力中… 松开鼠标抛竿！');
  } else if (state.phase === 'bite') {
    triggerHook();
  } else if (state.phase === 'fighting') {
    state.spaceTapBoost = Math.min(1.4, state.spaceTapBoost + 0.5);
  }
  state.mouseLastAngle = Math.atan2(e.clientY - H * 0.65, e.clientX - W * 0.5);
});

window.addEventListener('pointerup', () => {
  if (state.mouseDown && state.active && state.phase === 'charging' && !state.imuPrimaryDown) {
    launchCast(state.castPower);
  }
  state.mouseDown = false;
  state.mouseLastAngle = null;
});

window.addEventListener('pointermove', (e) => {
  if (!state.active || state.phase !== 'fighting') return;
  const ang = Math.atan2(e.clientY - H * 0.65, e.clientX - W * 0.5);
  if (state.mouseLastAngle !== null) {
    let da = ang - state.mouseLastAngle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    if (Math.abs(da) > 0.04 && Math.abs(da) < 1.2) {
      state.mouseSpinBoost = Math.min(1.4, state.mouseSpinBoost + Math.abs(da) * 1.4);
    }
  }
  state.mouseLastAngle = ang;
});

// ==================== SIMULATION UPDATE & 3D SCENE ANIMATION ====================

const _projVec = new THREE.Vector3();
const _lineTarget = new THREE.Vector3();
const _lineMid = new THREE.Vector3();

function update(dt) {
  state.t += dt;
  waterUniforms.uTime.value = state.t;
  state.shake = Math.max(0, state.shake - dt * 1.6);

  if (state.bannerTimer > 0) {
    state.bannerTimer -= dt;
    if (state.bannerTimer <= 0 && state.phase !== 'bite') {
      actionBanner.hidden = true;
    }
  }

  for (let i = state.callouts.length - 1; i >= 0; i--) {
    state.callouts[i].life -= dt;
    if (state.callouts[i].life <= 0) state.callouts.splice(i, 1);
  }

  // Animate ambient swimming 3D fish school beneath the sunlit turquoise cove
  for (const af of ambientFishList) {
    af.mixer.update(dt);
    const a = state.t * af.spd * af.dir + af.phase;
    const nx = af.cx + Math.cos(a) * af.rx;
    const nz = af.cz + Math.sin(a * 0.85) * af.rz;
    const vx = -Math.sin(a) * af.rx * af.spd * af.dir;
    const vz = Math.cos(a * 0.85) * 0.85 * af.rz * af.spd * af.dir;
    af.mesh.position.set(nx, af.y + Math.sin(state.t * 1.7 + af.phase) * 0.14, nz);
    af.mesh.rotation.y = Math.atan2(vx, vz);
    af.mesh.rotation.z = Math.sin(state.t * 2.4 + af.phase) * 0.08;
  }

  // Animate gently bobbing boats in the coastal bay
  for (const b of bobbingBoats) {
    if (b.driftSpeed !== 0) {
      b.baseX += b.driftSpeed * dt;
      if (b.baseX < -36) b.baseX = 36;
    }
    const wh = waterHeightAt(b.baseX, b.baseZ, state.t);
    b.mesh.position.set(b.baseX, wh + b.sink, b.baseZ);
    b.mesh.rotation.z = Math.sin(state.t * 1.35 + b.phase) * 0.055;
    b.mesh.rotation.x = Math.cos(state.t * 1.05 + b.phase) * 0.04;
  }

  // Update 3D water ripples
  for (let i = ripples3D.length - 1; i >= 0; i--) {
    const rp = ripples3D[i];
    rp.r += dt * 2.5 * rp.speed;
    rp.mesh.scale.setScalar(rp.r);
    rp.mesh.position.y = waterHeightAt(rp.wx, rp.wz, state.t) + 0.06;
    rp.mat.opacity = Math.max(0, (1 - rp.r / rp.maxR) * 0.78);
    if (rp.r >= rp.maxR) {
      scene.remove(rp.mesh);
      rp.mat.dispose();
      ripples3D.splice(i, 1);
    }
  }

  // Update 3D spray droplets
  for (let i = droplets3D.length - 1; i >= 0; i--) {
    const p = droplets3D[i];
    p.life -= dt;
    p.vy -= 13.5 * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.mat.opacity = Math.max(0, (p.life / p.maxLife) * 0.92);
    if (p.life <= 0 || p.mesh.position.y < -0.5) {
      scene.remove(p.mesh);
      p.mat.dispose();
      droplets3D.splice(i, 1);
    }
  }

  // Animate 3D Catch Reveal Trophy if modal is open
  if (!catchOverlay.hidden && trophyFishAnim) {
    trophyFishAnim.mixer.update(dt);
    trophySlot.rotation.y = Math.PI * 0.42 + Math.sin(state.t * 1.35) * 0.34;
    trophySlot.position.y = Math.sin(state.t * 2.2) * 0.08;
  }

  // Core Gameplay State Machine (only runs while active & modals closed)
  if (state.active && dexOverlay.hidden && catchOverlay.hidden) {
    if (state.mode === 'tournament') {
      state.timeLeft = Math.max(0, state.timeLeft - dt);
      const m = Math.floor(state.timeLeft / 60);
      const s = Math.floor(state.timeLeft % 60);
      hudTimer.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      if (state.timeLeft <= 0 && state.phase !== 'fighting') {
        endTournament();
        return;
      }
    }

    // Rod lean control (IMU roll or keyboard A/D)
    const keyLean = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
    const targetLean = keyLean !== 0 ? keyLean : Math.max(-1, Math.min(1, state.imuRoll * 1.45));
    state.rodLean += (targetLean - state.rodLean) * Math.min(1, dt * 10);

    if (state.phase === 'charging') {
      if (!state.imuPrimaryDown) {
        state.castPower += state.castDir * dt * 1.15;
        if (state.castPower >= 1) {
          state.castPower = 1;
          state.castDir = -1;
        } else if (state.castPower <= 0.12) {
          state.castPower = 0.12;
          state.castDir = 1;
        }
      }
      state.rodFlex = -0.35 - state.castPower * 0.5;
    } else if (state.phase === 'casting') {
      state.castProgress += dt * 1.65;
      state.rodFlex += (0.25 - state.rodFlex) * dt * 8;
      if (state.castProgress >= 1) {
        enterWaiting();
      }
    } else if (state.phase === 'waiting') {
      state.rodFlex += (0.05 - state.rodFlex) * dt * 6;
      state.bobberDip *= Math.pow(0.05, dt);
      state.waitTimer -= dt;
      state.nibbleTimer -= dt;
      state.shadowAngle += dt * 1.35;
      state.shadowDist = Math.max(1.15, state.shadowDist - dt * 1.35);

      if (state.nibbleTimer <= 0 && state.waitTimer > 0.35) {
        state.nibbleTimer = 0.75 + Math.random() * 0.9;
        state.bobberDip = 0.22;
        const wp = waterWorldPos(state.bobberNorm, state.fishLateral);
        spawnRipple3D(wp.x, wp.z, 2.2, 0xbef5ff, 1.15);
        shell.sfx.tone({ freq: 240, endFreq: 160, duration: 0.08, gain: 0.07 });
      }
      if (state.waitTimer <= 0) {
        enterBite();
      }
    } else if (state.phase === 'bite') {
      state.biteTimer -= dt;
      state.bobberDip = 0.38 + Math.sin(state.t * 36) * 0.14;
      if (Math.random() < dt * 10) {
        const wp = waterWorldPos(state.bobberNorm, state.fishLateral);
        spawnSplash3D(wp.x, wp.y, wp.z, 4, 0xfef08a, 0.75);
      }
      if (state.biteTimer <= 0) {
        shell.sfx.fail();
        resetToIdle('💨 鱼跑掉了！下次咬钩更快向上提竿！');
      }
    } else if (state.phase === 'fighting') {
      const sp = state.fish;
      state.imuCircleEnergy = Math.max(0, state.imuCircleEnergy - dt * 1.45);
      state.spaceTapBoost = Math.max(0, state.spaceTapBoost - dt * 1.9);
      state.mouseSpinBoost = Math.max(0, state.mouseSpinBoost - dt * 2.0);
      const keyHoldReel = state.keys.space || state.mouseDown ? 0.68 : 0;
      const targetReel = Math.min(1.4, Math.max(state.imuCircleEnergy, state.spaceTapBoost, state.mouseSpinBoost, keyHoldReel));
      state.reelRate += (targetReel - state.reelRate) * Math.min(1, dt * 12);
      state.reelSpoolAngle += state.reelRate * dt * 14;

      // Reel click audio
      state.reelClickAccum += state.reelRate * dt * 10;
      if (state.reelClickAccum >= 1) {
        state.reelClickAccum = 0;
        shell.sfx.tone({ freq: 620 + state.tension * 4.5, duration: 0.025, type: 'triangle', gain: 0.045 });
      }

      // Fish AI pull direction & surge bursts
      state.fishPullTimer -= dt;
      if (state.fishPullTimer <= 0) {
        const dirs = [-1, 1, -1, 1, 0];
        state.fishPullDir = dirs[Math.floor(Math.random() * dirs.length)];
        state.fishPullTimer = (1.2 + Math.random() * 1.6) / sp.agility;
      }

      state.fishSurgeTimer -= dt;
      if (state.fishSurgeTimer <= 0) {
        state.fishSurging = !state.fishSurging;
        state.fishSurgeTimer = state.fishSurging
          ? 0.9 + Math.random() * 0.85
          : 1.5 + Math.random() * 1.7;
        if (state.fishSurging) {
          const wp = waterWorldPos(state.bobberNorm, state.fishLateral);
          spawnSplash3D(wp.x, wp.y, wp.z, 20, 0xfef08a, 1.15);
          spawnRipple3D(wp.x, wp.z, 4.2, 0xfde047, 1.5);
          shell.sfx.splash();
          showBanner('⚠️ 大鱼发力狂奔！反向压竿，稍缓收线！', 'warn', 1.4);
          if (Math.random() < 0.7) triggerFishLeap();
        }
      }

      // Periodic dramatic 3D fish breaches out of the waves!
      state.fishLeapTimer -= dt;
      if (state.fishLeapTimer <= 0 && state.fishLeapProgress < 0) {
        state.fishLeapTimer = 2.3 + Math.random() * 1.9;
        triggerFishLeap();
      }
      if (state.fishLeapProgress >= 0) {
        state.fishLeapProgress += dt * 1.28;
        if (state.fishLeapProgress >= 1) {
          state.fishLeapProgress = -1;
          if (hookedFishAnim) hookedFishAnim.setClip('fast', 1.65);
          const wp = waterWorldPos(state.bobberNorm, state.fishLateral);
          spawnSplash3D(wp.x, wp.y, wp.z, 28, 0xe8f9ff, 1.25);
          spawnRipple3D(wp.x, wp.z, 4.8, 0xbae6fd, 1.6);
          shell.sfx.splash();
        }
      }

      // Lateral fish swim
      state.fishLateral += (state.fishPullDir * 0.65 - state.fishLateral) * dt * 1.5;
      state.fishLateral = Math.max(-0.85, Math.min(0.85, state.fishLateral));

      // Counter-lean effectiveness: opposite sign of fishPullDir is GOOD!
      const counterAlign = state.fishPullDir === 0
        ? 1 - Math.abs(state.rodLean) * 0.4
        : Math.max(-1, Math.min(1, -state.fishPullDir * state.rodLean));

      // Tension physics
      const surgeFactor = state.fishSurging ? 1.75 : 1.0;
      const fishPullTension = (18 + 20 * sp.strength) * surgeFactor;
      const reelTension = state.reelRate * (state.fishSurging ? 38 : 20);
      const counterRelief = counterAlign > 0.25 ? counterAlign * 24 : counterAlign * 14;
      const baseDecay = 22;

      state.tension += (fishPullTension + reelTension - counterRelief - baseDecay) * dt;
      state.tension = Math.max(0, Math.min(100, state.tension));

      // Distance progress
      const sweetSpotBonus = state.tension >= 28 && state.tension <= 78 ? 1.25 : 0.85;
      const counterBonus = counterAlign > 0.3 ? 1.28 : 0.92;
      const pullIn = state.reelRate * (7.2 / Math.pow(sp.strength, 0.55)) * sweetSpotBonus * counterBonus;
      const fishRun = state.fishSurging ? 4.4 * sp.strength * (counterAlign > 0.35 ? 0.55 : 1.15) : 0.9 * sp.strength;
      state.lineDist = Math.max(0, Math.min(state.maxLineDist + 8, state.lineDist - (pullIn - fishRun) * dt));
      state.bobberNorm = Math.max(0.08, Math.min(0.95, (state.lineDist / state.maxLineDist) * state.castTargetNorm));

      // Rod flex & continuous bright 3D water commotion + whitewater plumes
      state.rodFlex = 0.4 + (state.tension / 100) * 0.95;
      if (Math.random() < dt * (state.fishSurging ? 16 : 8)) {
        const wp = waterWorldPos(state.bobberNorm, state.fishLateral);
        spawnRipple3D(wp.x, wp.z, 3.6, 0xe0faff, 1.45);
        if (state.fishSurging || state.fishLeapProgress < 0) {
          spawnSplash3D(wp.x, wp.y, wp.z, state.fishSurging ? 10 : 5, 0xffffff, state.fishSurging ? 1.15 : 0.78);
        }
      }

      // Snap / Escape / Catch
      if (state.tension >= 96) {
        state.dangerTime += dt;
        state.shake = Math.max(state.shake, 0.16);
        if (state.dangerTime >= 0.85) {
          shell.sfx.boom();
          resetToIdle('💥 张力爆表断线了！发力时记得反向压竿并松缓摇轮！');
          return;
        }
      } else {
        state.dangerTime = Math.max(0, state.dangerTime - dt * 1.4);
      }

      if (state.tension <= 6) {
        state.slackTime += dt;
        if (state.slackTime >= 2.2) {
          shell.sfx.fail();
          resetToIdle('💨 鱼线太松，鱼挣脱了！保持摇轮张力在绿色区！');
          return;
        }
      } else {
        state.slackTime = Math.max(0, state.slackTime - dt * 2.0);
      }

      if (state.lineDist <= 0.4) {
        finishCatch();
      }
    }
  }

  // ==================== UPDATE 3D ROD RIG, BENDING, LINE, BOBBER & HOOKED FISH ====================

  const idleBreath = Math.sin(state.t * 1.7) * 0.025;
  let targetPitch = -1.02 + idleBreath; // Angled forward cleanly over the cove!
  let targetBendY = 0.002;
  let targetBendX = 0;

  if (state.phase === 'charging') {
    targetPitch = -0.78 + state.castPower * 0.64; // Pulls rod back over shoulder!
    targetBendY = -0.003 - state.castPower * 0.009;
  } else if (state.phase === 'casting') {
    const whip = Math.sin(state.castProgress * Math.PI);
    targetPitch = -1.24 + (1 - state.castProgress) * 0.42;
    targetBendY = whip * 0.011;
  } else if (state.phase === 'waiting') {
    targetPitch = -1.04 + idleBreath - state.bobberDip * 0.25;
    targetBendY = 0.003 + state.bobberDip * 0.014;
  } else if (state.phase === 'bite') {
    targetPitch = -1.16 + Math.sin(state.t * 36) * 0.06;
    targetBendY = 0.014 + Math.sin(state.t * 38) * 0.004;
  } else if (state.phase === 'fighting') {
    const tFrac = state.tension / 100;
    const throb = Math.sin(state.t * (state.fishSurging ? 26 : 14)) * (0.0018 + tFrac * 0.0022);
    targetPitch = -0.68 - tFrac * 0.16; // Angler lifts rod upright against the pull!
    targetBendY = 0.010 + tFrac * 0.019 + throb; // Dramatic realistic parabolic rod bow!
    targetBendX = state.fishLateral * 0.012 - state.rodLean * 0.006;
  }

  const sm = Math.min(1, dt * 11);
  rodPitchGroup.rotation.x += (targetPitch - rodPitchGroup.rotation.x) * sm;
  rodLeanGroup.position.x = state.rodLean * 0.56;
  rodLeanGroup.rotation.z = -state.rodLean * 0.52;
  rodLeanGroup.rotation.y = -state.rodLean * 0.24;
  crankArmPivot.rotation.x = state.reelSpoolAngle;

  state.rodBendSmoothY += (targetBendY - state.rodBendSmoothY) * sm;
  state.rodBendSmoothX += (targetBendX - state.rodBendSmoothX) * sm;
  rodUniforms.uBendY.value = state.rodBendSmoothY;
  rodUniforms.uBendX.value = state.rodBendSmoothX;

  updateRodTipWorldPos();

  // Position 3D Bobber, Approaching Fish, Hooked Leaping 3D Fish & Curved 3D Fishing Line
  if (state.phase === 'casting') {
    const targetWp = waterWorldPos(state.castTargetNorm, state.fishLateral);
    const p = state.castProgress;
    const arcY = Math.sin(p * Math.PI) * (5.2 + state.castTargetNorm * 4.0);
    state.bobberWorld.set(
      rodTipWorld.x + (targetWp.x - rodTipWorld.x) * p,
      rodTipWorld.y + (targetWp.y - rodTipWorld.y) * p + arcY,
      rodTipWorld.z + (targetWp.z - rodTipWorld.z) * p
    );
    bobberGroup.position.copy(state.bobberWorld);
    bobberGroup.rotation.set(p * 4, 0, p * 2.5);
    _lineTarget.copy(state.bobberWorld);
  } else if (state.phase === 'waiting' || state.phase === 'bite') {
    const wp = waterWorldPos(state.bobberNorm, state.fishLateral);
    state.bobberWorld.set(wp.x, wp.y - state.bobberDip + Math.sin(state.t * 4.2) * 0.04, wp.z);
    bobberGroup.position.copy(state.bobberWorld);
    bobberGroup.rotation.set(
      Math.sin(state.t * 2.8) * 0.14 + (state.phase === 'bite' ? Math.sin(state.t * 32) * 0.35 : 0),
      0,
      Math.cos(state.t * 2.3) * 0.14
    );
    _lineTarget.copy(state.bobberWorld);
    _lineTarget.y += 0.22;

    // Position approaching 3D fish circling just beneath the translucent surface!
    if (approachFishRoot.visible && approachFishAnim) {
      approachFishAnim.mixer.update(dt);
      const ax = wp.x + Math.cos(state.shadowAngle) * state.shadowDist;
      const az = wp.z + Math.sin(state.shadowAngle) * state.shadowDist * 0.72;
      const ay = state.phase === 'bite' ? wp.y - 0.32 : wp.y - 0.65;
      approachFishRoot.position.set(ax, ay, az);
      approachFishRoot.rotation.y = Math.atan2(wp.x - ax, wp.z - az);
    }
  } else if (state.phase === 'fighting') {
    const wp = waterWorldPos(state.bobberNorm, state.fishLateral);
    state.bobberWorld.set(wp.x, wp.y, wp.z);

    if (hookedFishRoot.visible && hookedFishAnim) {
      hookedFishAnim.mixer.update(dt);
      // Keep hooked 3D fish riding dramatically right at the sunlit waterline & leaping high out of the waves!
      let fy = wp.y + 0.08 + Math.sin(state.t * 14) * 0.16;
      let fPitch = 0;
      let fRoll = Math.sin(state.t * 18) * 0.28;

      if (state.fishLeapProgress >= 0) {
        const lp = state.fishLeapProgress;
        fy = wp.y + Math.sin(lp * Math.PI) * (state.fishLeapHeight + 0.45);
        // Nose points up on rising half, arcs down diving cleanly back into water!
        fPitch = -Math.cos(lp * Math.PI) * 0.85;
        fRoll = Math.sin(lp * Math.PI * 5) * 0.42;
      }

      const targetYaw =
        state.fishPullDir < 0 ? -Math.PI * 0.56 :
        state.fishPullDir > 0 ? Math.PI * 0.56 :
        Math.sin(state.t * 3.5) * 0.55;
      state.fishYaw += (targetYaw - state.fishYaw) * Math.min(1, dt * 6);

      hookedFishRoot.position.set(wp.x, fy, wp.z);
      hookedFishRoot.rotation.set(fPitch, state.fishYaw, fRoll);

      // Attach fishing line right to the hooked fish's head!
      _lineTarget.set(
        wp.x + Math.sin(state.fishYaw) * 0.52,
        fy + 0.16,
        wp.z + Math.cos(state.fishYaw) * 0.52
      );
    } else {
      _lineTarget.copy(state.bobberWorld);
    }
  }

  // Update 3D Catenary / Taut Fishing Line Geometry
  if (fishingLine3D.visible) {
    const taut = state.phase === 'fighting' ? Math.min(1, state.tension / 68) : state.phase === 'bite' ? 0.65 : 0.12;
    const dist = rodTipWorld.distanceTo(_lineTarget);
    const sag = (1 - taut) * Math.min(2.8, dist * 0.14);
    _lineMid.copy(rodTipWorld).lerp(_lineTarget, 0.5);
    _lineMid.y -= sag;

    const posAttr = lineGeo.attributes.position;
    for (let i = 0; i <= LINE_SEGMENTS; i++) {
      const t = i / LINE_SEGMENTS;
      const inv = 1 - t;
      const x = inv * inv * rodTipWorld.x + 2 * inv * t * _lineMid.x + t * t * _lineTarget.x;
      const y = inv * inv * rodTipWorld.y + 2 * inv * t * _lineMid.y + t * t * _lineTarget.y;
      const z = inv * inv * rodTipWorld.z + 2 * inv * t * _lineMid.z + t * t * _lineTarget.z;
      posAttr.setXYZ(i, x, y, z);
    }
    posAttr.needsUpdate = true;

    if (state.phase === 'fighting' && state.tension > 84) {
      lineMat.color.setHex(0xf87171);
      lineMat.opacity = 0.98;
    } else if (state.phase === 'fighting' && state.tension > 65) {
      lineMat.color.setHex(0xfde047);
      lineMat.opacity = 0.94;
    } else {
      lineMat.color.setHex(0xe8f9ff);
      lineMat.opacity = 0.82;
    }
  }

  // Subtle dynamic pier camera framing (gentle tracking toward bobber/fish + impact shake!)
  const shX = state.shake > 0.01 ? (Math.random() - 0.5) * state.shake * 0.28 : 0;
  const shY = state.shake > 0.01 ? (Math.random() - 0.5) * state.shake * 0.24 : 0;
  const camTargetX = state.phase === 'fighting' ? state.fishLateral * 1.1 : state.rodLean * 0.22;
  const camTargetZ = state.phase === 'fighting' ? 4.85 : 5.1;
  camera.position.x += (camTargetX + shX - camera.position.x) * Math.min(1, dt * 4.5);
  camera.position.y += (3.82 + shY - camera.position.y) * Math.min(1, dt * 6);
  camera.position.z += (camTargetZ - camera.position.z) * Math.min(1, dt * 4);

  const lookX = state.phase === 'fighting' ? state.bobberWorld.x * 0.26 : state.phase === 'waiting' || state.phase === 'bite' ? state.bobberWorld.x * 0.14 : Math.sin(state.t * 0.22) * 0.35;
  const lookY = state.phase === 'fighting' ? 0.35 : 0.28;
  camera.lookAt(lookX, lookY, -16);

  // Project bobber world position to 2D HUD canvas for crisp bite reticle!
  if (state.phase === 'bite' || state.phase === 'waiting') {
    _projVec.copy(state.bobberWorld);
    _projVec.y += 0.25;
    _projVec.project(camera);
    state.bobberScreen.visible = _projVec.z < 1;
    state.bobberScreen.x = (_projVec.x * 0.5 + 0.5) * W;
    state.bobberScreen.y = (-_projVec.y * 0.5 + 0.5) * H;
  } else {
    state.bobberScreen.visible = false;
  }
}

// ==================== 2D HUD OVERLAY CANVAS (#hud-canvas) ====================

function renderHudOverlay() {
  hctx.clearRect(0, 0, W, H);

  if (state.active) {
    // 1. Bite reaction countdown ring projected cleanly onto the splashing 3D bobber!
    if (state.phase === 'bite' && state.bobberScreen.visible) {
      const frac = Math.max(0, state.biteTimer / state.biteDuration);
      const bx = state.bobberScreen.x;
      const by = state.bobberScreen.y;
      hctx.save();
      hctx.strokeStyle = 'rgba(11, 22, 36, 0.55)';
      hctx.lineWidth = 8;
      hctx.beginPath();
      hctx.arc(bx, by, 26 + frac * 34, 0, Math.PI * 2);
      hctx.stroke();

      hctx.strokeStyle = '#fde047';
      hctx.lineWidth = 4.5;
      hctx.beginPath();
      hctx.arc(bx, by, 26 + frac * 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      hctx.stroke();

      hctx.font = '900 18px -apple-system, sans-serif';
      hctx.textAlign = 'center';
      hctx.strokeStyle = 'rgba(8, 17, 30, 0.9)';
      hctx.lineWidth = 5;
      hctx.strokeText('⚡ 提竿!', bx, by - 44);
      hctx.fillStyle = '#fef08a';
      hctx.fillText('⚡ 提竿!', bx, by - 44);
      hctx.restore();
    }

    // 2. Cast Power Gauge
    if (state.phase === 'charging') {
      const mw = 300;
      const mh = 18;
      const mx = (W - mw) / 2;
      const my = H - 108;
      hctx.save();
      hctx.fillStyle = 'rgba(8, 18, 32, 0.86)';
      hctx.strokeStyle = 'rgba(103, 232, 249, 0.55)';
      hctx.lineWidth = 1.6;
      hctx.beginPath();
      hctx.roundRect(mx - 14, my - 32, mw + 28, 66, 15);
      hctx.fill();
      hctx.stroke();

      hctx.fillStyle = '#e0f2fe';
      hctx.font = '700 13px -apple-system, sans-serif';
      hctx.textAlign = 'center';
      hctx.fillText(`抛竿蓄力 ${Math.round(state.castPower * 100)}% — 远投深蓝海域出稀有大鱼！`, W / 2, my - 11);

      hctx.fillStyle = 'rgba(255,255,255,0.12)';
      hctx.beginPath();
      hctx.roundRect(mx, my, mw, mh, 9);
      hctx.fill();

      // Deep water threshold tick (78%)
      hctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
      hctx.fillRect(mx + mw * 0.78, my, mw * 0.22, mh);

      const g = hctx.createLinearGradient(mx, 0, mx + mw, 0);
      g.addColorStop(0, '#38bdf8');
      g.addColorStop(0.65, '#34f5a8');
      g.addColorStop(1, '#facc15');
      hctx.fillStyle = g;
      hctx.beginPath();
      hctx.roundRect(mx, my, mw * state.castPower, mh, 9);
      hctx.fill();
      hctx.restore();
    }

    // 3. Fighting Dashboard (Tension Bar + Fish Distance Progress + Counter-Pull Hint + Reel Dial)
    if (state.phase === 'fighting') {
      const panelW = Math.min(470, W - 36);
      const px = (W - panelW) / 2;
      const py = H - 142;

      // Subtle outer-edge red tension danger vignette (keeps center ocean & sky 100% vivid!)
      if (state.tension > 85) {
        const alpha = Math.min(0.42, ((state.tension - 85) / 15) * 0.42);
        const vig = hctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.36, W * 0.5, H * 0.5, Math.max(W, H) * 0.68);
        vig.addColorStop(0, 'rgba(239, 68, 68, 0)');
        vig.addColorStop(0.65, 'rgba(239, 68, 68, 0)');
        vig.addColorStop(1, `rgba(239, 68, 68, ${alpha})`);
        hctx.fillStyle = vig;
        hctx.fillRect(0, 0, W, H);
      }

      hctx.save();
      hctx.fillStyle = 'rgba(7, 17, 31, 0.88)';
      hctx.strokeStyle = state.tension > 84 ? '#f87171' : 'rgba(56, 189, 248, 0.5)';
      hctx.lineWidth = 1.8;
      hctx.beginPath();
      hctx.roundRect(px, py, panelW, 88, 15);
      hctx.fill();
      hctx.stroke();

      // Header row: Distance + Fish Counter Direction
      hctx.font = '700 13px -apple-system, sans-serif';
      hctx.textAlign = 'left';
      hctx.fillStyle = '#e0f2fe';
      hctx.fillText(`剩余线距：${state.lineDist.toFixed(1)} m`, px + 16, py + 22);

      hctx.textAlign = 'right';
      const dirTxt =
        state.fishPullDir < 0 ? '鱼向左逃！→ 向右压竿 (D / 右倾)' :
        state.fishPullDir > 0 ? '← 向左压竿 (A / 左倾)！鱼向右逃' :
        '鱼潜底中！稳定居中摇轮收线';
      hctx.fillStyle = state.fishSurging ? '#fde047' : '#67e8f9';
      hctx.fillText(dirTxt, px + panelW - 16, py + 22);

      // Compact Fish-to-Pier Distance Progress Track
      const distFrac = Math.max(0, Math.min(1, 1 - state.lineDist / Math.max(1, state.maxLineDist)));
      const bx = px + 16;
      const bw = panelW - 76;
      hctx.fillStyle = 'rgba(255,255,255,0.10)';
      hctx.beginPath();
      hctx.roundRect(bx, py + 29, bw, 6, 3);
      hctx.fill();
      hctx.fillStyle = '#38bdf8';
      hctx.beginPath();
      hctx.roundRect(bx, py + 29, bw * distFrac, 6, 3);
      hctx.fill();

      // Tension Bar with Green Sweet Spot (28%..78%) & Red Snap Danger (>85%)
      const by = py + 43;
      const bh = 17;
      hctx.fillStyle = 'rgba(255,255,255,0.11)';
      hctx.beginPath();
      hctx.roundRect(bx, by, bw, bh, 8);
      hctx.fill();

      hctx.fillStyle = 'rgba(52, 245, 168, 0.28)';
      hctx.fillRect(bx + bw * 0.28, by, bw * 0.50, bh);
      hctx.fillStyle = 'rgba(248, 113, 113, 0.36)';
      hctx.fillRect(bx + bw * 0.85, by, bw * 0.15, bh);

      const tFrac = state.tension / 100;
      hctx.fillStyle = state.tension > 85 ? '#ef4444' : state.tension >= 28 ? '#34f5a8' : '#38bdf8';
      hctx.beginPath();
      hctx.roundRect(bx, by, bw * tFrac, bh, 8);
      hctx.fill();

      // Spinning Reel RPM Indicator Dial (right side of dashboard)
      const rx = px + panelW - 32;
      const ry = py + 54;
      hctx.fillStyle = 'rgba(15, 29, 48, 0.9)';
      hctx.strokeStyle = state.reelRate > 0.2 ? '#34f5a8' : 'rgba(148, 163, 184, 0.5)';
      hctx.lineWidth = 2.2;
      hctx.beginPath();
      hctx.arc(rx, ry, 18, 0, Math.PI * 2);
      hctx.fill();
      hctx.stroke();

      hctx.strokeStyle = '#fde047';
      hctx.lineWidth = 3;
      hctx.lineCap = 'round';
      hctx.beginPath();
      hctx.moveTo(rx, ry);
      hctx.lineTo(rx + Math.cos(state.reelSpoolAngle) * 14, ry + Math.sin(state.reelSpoolAngle) * 14);
      hctx.stroke();

      // Bottom status readout
      hctx.font = '600 11px -apple-system, sans-serif';
      hctx.textAlign = 'left';
      hctx.fillStyle = '#94a3b8';
      hctx.fillText(`张力 ${Math.round(state.tension)}% (保持绿色最佳区)`, bx, py + 76);
      hctx.textAlign = 'right';
      hctx.fillStyle = state.reelRate > 0.2 ? '#34f5a8' : '#fbbf24';
      hctx.fillText(state.reelRate > 0.2 ? '● 正在摇轮收线！' : '○ 手腕画圈 / 空格收线', bx + bw, py + 76);
      hctx.restore();
    }
  }

  // 4. Floating Callouts
  state.callouts.forEach((c, idx) => {
    const a = Math.min(1, c.life / 0.35);
    const y = H * 0.25 - idx * 34 - (1 - c.life / c.maxLife) * 26;
    hctx.save();
    hctx.globalAlpha = a;
    hctx.font = `900 ${Math.round(25 * c.scale)}px -apple-system, sans-serif`;
    hctx.textAlign = 'center';
    hctx.strokeStyle = 'rgba(7, 17, 32, 0.88)';
    hctx.lineWidth = 5.5;
    hctx.strokeText(c.text, W * 0.5, y);
    hctx.fillStyle = c.color;
    hctx.fillText(c.text, W * 0.5, y);
    hctx.restore();
  });
}

// ==================== MAIN 60FPS RENDER LOOP ====================

let lastTime = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  update(dt);
  renderer.render(scene, camera);
  if (trophyRenderer && !catchOverlay.hidden) {
    trophyRenderer.render(trophyScene, trophyCamera);
  }
  renderHudOverlay();
}

updateDexProgress();
requestAnimationFrame(loop);
