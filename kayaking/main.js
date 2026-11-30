// 3D 激流体感皮划艇 (Rapid Kayaking 3D PBR — 100% Open-Source 3D Models & Poly Haven PBR)
// Authentic kayak yaw-thrust physics, dual/single StickS3 & keyboard controls, slalom gates,
// foaming alpine whitewater rapids, 3D boat-small + dipping paddles, boulders & pine forests.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { VoiceStickGameShell } from '../shared/game-shell.js';

// ==================== VERIFIED OPEN-SOURCE 3D ASSET CDNS ====================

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
const THREE_GLB_CDN = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf';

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

// ==================== CONSTANTS & COURSE DEFINITIONS ====================

const LB_KEY = 'vs_kayak_lb_v1';
const PX_PER_M = 8;      // 1 meter = 8 world px (preserves 100% original physics scale)
const WORLD_SCALE = 0.125; // 1 px = 0.125 Three.js meters (1m = 1 Three.js unit!)

const COURSES = {
  valley: {
    id: 'valley',
    name: '翠谷溪流',
    en: 'EMERALD VALLEY',
    lengthM: 1200,
    seed: 101,
    baseHalfW: 235,
    currentBase: 160,
    curveAmp: 175,
    curveFreq: 0.00058,
    gateCount: 10,
    redRatio: 0.25,
    rockCount: 28,
    whirlCount: 4,
    chuteCount: 5,
    goldTime: 36.0,
    silverTime: 46.0,
    waterColor: 0x0d8a88,
    waterDeep: 0x064e56,
    bankTint: 0xb7d4a5,
    cliffTint: 0x9aa9b2,
    fogColor: 0xb8dce8,
  },
  gorge: {
    id: 'gorge',
    name: '白水峡谷',
    en: 'WHITEWATER GORGE',
    lengthM: 1600,
    seed: 207,
    baseHalfW: 205,
    currentBase: 205,
    curveAmp: 230,
    curveFreq: 0.00074,
    gateCount: 14,
    redRatio: 0.30,
    rockCount: 46,
    whirlCount: 7,
    chuteCount: 7,
    goldTime: 44.0,
    silverTime: 56.0,
    waterColor: 0x0b7db5,
    waterDeep: 0x083d63,
    bankTint: 0xa4baa0,
    cliffTint: 0x8b98a8,
    fogColor: 0xb4d4e8,
  },
  devil: {
    id: 'devil',
    name: '狂澜魔鬼滩',
    en: "DEVIL'S RAPIDS",
    lengthM: 2000,
    seed: 313,
    baseHalfW: 185,
    currentBase: 245,
    curveAmp: 265,
    curveFreq: 0.00086,
    gateCount: 18,
    redRatio: 0.36,
    rockCount: 68,
    whirlCount: 10,
    chuteCount: 9,
    goldTime: 52.0,
    silverTime: 66.0,
    waterColor: 0x0c6b96,
    waterDeep: 0x082f4e,
    bankTint: 0x9ca996,
    cliffTint: 0x7e838c,
    fogColor: 0xa9cadc,
  },
};

const COURSE_ORDER = ['valley', 'gorge', 'devil'];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ==================== DOM REFS (100% PRESERVED) ====================

const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('kayaking-loading');

const hudEl = document.getElementById('ky-hud');
const startOverlay = document.getElementById('start-overlay');
const endOverlay = document.getElementById('end-overlay');
const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const btnNextCourse = document.getElementById('btn-next-course');
const btnEndMenu = document.getElementById('btn-end-menu');
const btnHudMenu = document.getElementById('btn-hud-menu');

const courseChips = [...document.querySelectorAll('#course-select .vs-chip')];
const ctrlChips = [...document.querySelectorAll('#ctrl-select .vs-chip')];

const hudTimeEl = document.getElementById('hud-time');
const hudBonusEl = document.getElementById('hud-bonus');
const hudPenaltyEl = document.getElementById('hud-penalty');
const hudCourseEl = document.getElementById('hud-course');
const hudProgressEl = document.getElementById('hud-progress');
const hudSpeedEl = document.getElementById('hud-speed');
const hudGatesEl = document.getElementById('hud-gates');
const hudComboEl = document.getElementById('hud-combo');
const hudCtrlModeEl = document.getElementById('hud-ctrl-mode');
const barLeftEl = document.getElementById('bar-left');
const barRightEl = document.getElementById('bar-right');

const startLbTitle = document.getElementById('start-lb-title');
const startLbList = document.getElementById('start-lb-list');
const endLbTitle = document.getElementById('end-lb-title');
const endLbList = document.getElementById('end-lb-list');
const endKicker = document.getElementById('end-kicker');
const endTitle = document.getElementById('end-title');
const endSubtitle = document.getElementById('end-subtitle');
const endStats = document.getElementById('end-stats');

// ==================== LEADERBOARD STORAGE ====================

function loadAllLeaderboards() {
  try {
    const raw = JSON.parse(localStorage.getItem(LB_KEY) || '{}');
    if (raw && typeof raw === 'object') return raw;
  } catch {}
  return {};
}

function saveRunScore(courseId, entry) {
  const all = loadAllLeaderboards();
  const list = Array.isArray(all[courseId]) ? all[courseId] : [];
  list.push(entry);
  list.sort((a, b) => a.netTime - b.netTime);
  all[courseId] = list.slice(0, 5);
  try {
    localStorage.setItem(LB_KEY, JSON.stringify(all));
  } catch {}
  renderLeaderboards(courseId);
  return all[courseId][0] === entry;
}

function renderLeaderboards(courseId) {
  const c = COURSES[courseId];
  const all = loadAllLeaderboards();
  const list = Array.isArray(all[courseId]) ? all[courseId] : [];
  const title = `🏆 ${c.name} · 计时赛排行榜`;
  startLbTitle.textContent = title;
  endLbTitle.textContent = title;

  const html = list.length
    ? list
        .map(
          (e, i) => `
          <div class="ky-lb-row">
            <span>#${i + 1} ${e.medal} · 过门 ${e.gates}/${e.totalGates} · ${e.mode}</span>
            <span class="tm">${e.netTime.toFixed(2)}s</span>
          </div>`
        )
        .join('')
    : '<div class="ky-lb-empty">暂无完赛纪录 — 划桨刷新首条成绩！</div>';
  startLbList.innerHTML = html;
  endLbList.innerHTML = html;
}

// ==================== RIVER GEOMETRY & COURSE GENERATION ====================

function riverCenterX(course, distPx) {
  const f = course.curveFreq;
  return (
    Math.sin(distPx * f) * course.curveAmp +
    Math.sin(distPx * f * 2.17 + 1.3) * (course.curveAmp * 0.42) +
    Math.cos(distPx * f * 0.53) * (course.curveAmp * 0.25)
  );
}

function riverSlope(course, distPx) {
  const eps = 12;
  return (riverCenterX(course, distPx + eps) - riverCenterX(course, distPx - eps)) / (2 * eps);
}

function riverHalfW(course, distPx) {
  return course.baseHalfW + Math.sin(distPx * 0.0014 + course.seed) * 32;
}

function canyonHeightAt(course, wxPx, wdPx) {
  const cx = riverCenterX(course, wdPx);
  const hw = riverHalfW(course, wdPx);
  const distFromBankM = (Math.abs(wxPx - cx) - hw) * WORLD_SCALE;
  if (distFromBankM <= 0) return -1.5;
  const distM = wdPx * WORLD_SCALE;
  const sideSign = wxPx >= cx ? 1 : -1;
  const undul =
    Math.sin(distM * 0.028 + sideSign * 1.4) * 3.2 +
    Math.cos(distM * 0.067 - sideSign * 2.1) * 1.6;
  if (distFromBankM < 6) {
    return 0.4 + (distFromBankM / 6) * 2.8 + undul * 0.15;
  }
  if (distFromBankM < 24) {
    const t = (distFromBankM - 6) / 18;
    return 3.2 + t * 11.5 + undul * (0.4 + t * 0.6);
  }
  const t = Math.min(1, (distFromBankM - 24) / 75);
  return 14.7 + Math.pow(t, 1.2) * 58 + undul * (1.2 + t * 2.8);
}

function generateCourseWorld(course) {
  const rand = mulberry32(course.seed);
  const lengthPx = course.lengthM * PX_PER_M;
  const gates = [];
  const rocks = [];
  const whirlpools = [];
  const chutes = [];
  const trees = [];

  // Slalom Gates evenly spaced from 520px to lengthPx - 430px
  const span = lengthPx - 950;
  for (let i = 0; i < course.gateCount; i++) {
    const d = 520 + (span * (i + 0.5)) / course.gateCount;
    const cx = riverCenterX(course, d);
    const hw = riverHalfW(course, d);
    const isRed = i > 0 && rand() < course.redRatio;
    const gateW = isRed ? 92 : 118;
    const offsetRange = hw - gateW * 0.5 - 32;
    const off = (rand() * 2 - 1) * offsetRange * (isRed ? 0.92 : 0.65);
    gates.push({
      id: i,
      d,
      x: cx + off,
      halfW: gateW * 0.5,
      isRed,
      status: 'pending',
      flash: 0,
      mesh: null,
    });
  }

  const nearGate = (x, d, pad) =>
    gates.some((g) => Math.abs(g.d - d) < 130 && Math.abs(g.x - x) < g.halfW + pad);

  // Boost chutes
  for (let i = 0; i < course.chuteCount; i++) {
    const d = 700 + rand() * (lengthPx - 1200);
    const cx = riverCenterX(course, d);
    const hw = riverHalfW(course, d);
    const x = cx + (rand() * 2 - 1) * (hw * 0.55);
    chutes.push({ d, x, w: 68, h: 170, mesh: null, chevrons: null });
  }

  // Whirlpools
  for (let i = 0; i < course.whirlCount; i++) {
    const d = 800 + rand() * (lengthPx - 1300);
    const cx = riverCenterX(course, d);
    const hw = riverHalfW(course, d);
    const x = cx + (rand() * 2 - 1) * (hw * 0.58);
    if (!nearGate(x, d, 70)) {
      whirlpools.push({
        d,
        x,
        r: 48 + rand() * 18,
        dir: rand() < 0.5 ? 1 : -1,
        phase: rand() * Math.PI * 2,
        mesh: null,
      });
    }
  }

  // Foaming Rocks / Boulders
  for (let i = 0; i < course.rockCount; i++) {
    const d = 340 + rand() * (lengthPx - 640);
    const cx = riverCenterX(course, d);
    const hw = riverHalfW(course, d);
    const r = 18 + rand() * 22;
    const x = cx + (rand() * 2 - 1) * (hw - r - 18);
    if (nearGate(x, d, r + 30)) continue;
    if (rocks.some((o) => Math.hypot(o.x - x, o.d - d) < o.r + r + 52)) continue;
    rocks.push({
      d,
      x,
      r,
      rot: rand() * Math.PI * 2,
      variant: i % 3,
      mesh: null,
      foamRing: null,
      modelStyle: null,
    });
  }

  // Lush Alpine Forest Banks (Pine & Birch trees + shoreline crag boulders)
  for (let d = -260; d < lengthPx + 900; d += 86) {
    const cx = riverCenterX(course, d);
    const hw = riverHalfW(course, d);
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const offsetPx = hw + 44 + k * 76 + rand() * 58;
        trees.push({
          d: d + (rand() - 0.5) * 44,
          x: cx + side * offsetPx,
          scale: 8.8 + rand() * 7.5 + k * 2.5,
          rot: rand() * Math.PI * 2,
          kind: rand() < 0.28 ? 'birch' : rand() < 0.65 ? 'pine1' : 'pine2',
          isShoreRock: k === 0 && rand() < 0.24,
          mesh: null,
          modelStyle: null,
        });
      }
    }
  }

  return { lengthPx, gates, rocks, whirlpools, chutes, trees, finishMesh: null };
}

// ==================== GAME STATE ====================

const state = {
  courseId: 'valley',
  ctrlPref: 'auto',
  phase: 'menu', // 'menu' | 'countdown' | 'racing' | 'finished'
  countdown: 3,
  world: null,
  boat: {
    x: 0,
    d: 0,
    vx: 0,
    vd: 0,
    heading: 0,
    omega: 0,
    leftAnim: 0,
    rightAnim: 0,
    doubleAnim: 0,
    leftMeter: 0,
    rightMeter: 0,
    hitFlash: 0,
    surgeTimer: 0,
    visualRoll: 0,
    visualPitch: 0,
  },
  camX: 0,
  camD: 0,
  rawTime: 0,
  bonusTime: 0,
  penaltyTime: 0,
  gatesCleared: 0,
  greenCleared: 0,
  redCleared: 0,
  combo: 0,
  maxCombo: 0,
  strokeCount: 0,
  rockHits: 0,
  floaters: [],
  confetti: [],
  shake: 0,
  time: 0,
  imu: {
    leftArmed: true,
    rightArmed: true,
    singleArmed: true,
    lastLeftMs: 0,
    lastRightMs: 0,
    lastDoubleMs: 0,
    lastSingleMs: 0,
    lastSingleSide: 'right',
    primaryDown: false,
    singleRoll: 0,
    leftActive: false,
    rightActive: false,
  },
  keyState: {
    leftDown: false,
    rightDown: false,
    doubleDown: false,
    leftCd: 0,
    rightCd: 0,
    doubleCd: 0,
  },
};

function getEffectiveCtrlMode() {
  if (state.ctrlPref !== 'auto') return state.ctrlPref;
  const bound = Object.keys(shell.roleToDevice).length;
  if (bound >= 2 || (state.imu.leftActive && state.imu.rightActive)) return 'dual';
  if (bound === 1 || state.imu.leftActive || state.imu.rightActive) return 'single';
  return 'keyboard';
}

function updateCtrlBadge() {
  const eff = getEffectiveCtrlMode();
  if (eff === 'dual') hudCtrlModeEl.textContent = '👐 双持 StickS3';
  else if (eff === 'single') hudCtrlModeEl.textContent = '☝️ 单持 StickS3';
  else hudCtrlModeEl.textContent = '⌨️ 键盘 A / D / W';
}

// ==================== VOICESTICK SHELL ====================

const shell = new VoiceStickGameShell({
  title: '3D 激流体感皮划艇',
  subtitle: 'RAPID KAYAKING 3D PBR',
  roles: ['leftHand', 'rightHand'],
  accent: '#14b8a6',
  controlsHint: '左桨→船头右转 · 右桨→船头左转 · 双桨→直线冲刺 | 键盘：A/← 左桨 · D/→ 右桨 · W/Space 双桨 · R 校准',
  onSample(sample, role, tracker) {
    if (shell.calibOpen) return;
    if (role === 'leftHand') state.imu.leftActive = true;
    if (role === 'rightHand') state.imu.rightActive = true;
    updateCtrlBadge();
    if (state.phase !== 'racing') return;
    handleImuPaddle(role, tracker);
  },
  onButton({ button, action }) {
    if (shell.calibOpen) return;
    if (button === 'primary') {
      state.imu.primaryDown = action === 'down';
      if (action === 'down' && (state.phase === 'menu' || state.phase === 'finished')) {
        startRace();
      }
    } else if (button === 'secondary' && action === 'down') {
      if (state.boat) state.boat.omega *= 0.25;
      shell.recenter();
    }
  },
  onStatusChange() {
    updateCtrlBadge();
  },
});

// ==================== THREE.JS PBR SCENE & RENDERER ====================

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
scene.background = new THREE.Color(0x8bc9e8);
scene.fog = new THREE.FogExp2(0xb8dce8, 0.0022);

const camera = new THREE.PerspectiveCamera(58, viewW / viewH, 0.4, 950);
scene.add(camera);

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();

// Sunlit Alpine Lighting
const hemiLight = new THREE.HemisphereLight(0xeef8ff, 0x265947, 1.15);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff5de, 2.75);
sunLight.position.set(55, 95, -45);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 6;
sunLight.shadow.camera.far = 260;
const shLim = 48;
sunLight.shadow.camera.left = -shLim;
sunLight.shadow.camera.right = shLim;
sunLight.shadow.camera.top = shLim;
sunLight.shadow.camera.bottom = -shLim;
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

// Instant Alpine Sky Dome Fallback (replaced once alps_field_1k.hdr arrives!)
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(840, 32, 20),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x1f6bb8) },
      midColor: { value: new THREE.Color(0x7ac3ea) },
      horizonColor: { value: new THREE.Color(0xdcf2fb) },
      sunDir: { value: new THREE.Vector3(0.45, 0.58, -0.68).normalize() },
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
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.25, h));
        col = mix(col, topColor, smoothstep(0.22, 0.78, h));
        float sunAmt = max(dot(normalize(vDir), sunDir), 0.0);
        col += vec3(1.0, 0.95, 0.80) * pow(sunAmt, 16.0) * 0.45;
        col += vec3(1.0, 0.98, 0.92) * pow(sunAmt, 200.0) * 1.0;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
scene.add(skyDome);

// ==================== PROCEDURAL PBR FALLBACK TEXTURES ====================

function makeAlpineTerrainFallbackTex() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#5f7d53';
  g.fillRect(0, 0, 512, 512);
  const colors = ['#4b6b43', '#6f8f5b', '#7f8782', '#52684d', '#8e938a', '#3d5838'];
  for (let i = 0; i < 3800; i++) {
    g.fillStyle = colors[i % colors.length];
    g.globalAlpha = 0.22 + (i % 5) * 0.06;
    g.fillRect(Math.random() * 512, Math.random() * 512, 6 + Math.random() * 24, 6 + Math.random() * 24);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeWhitewaterTextures() {
  // High-res 1024x1024 sunlit alpine emerald whitewater diffuse & foam map
  const dc = document.createElement('canvas');
  dc.width = 1024;
  dc.height = 1024;
  const dg = dc.getContext('2d');

  // Rich emerald-jade alpine river channel with foamy whitewater shores
  const baseGrad = dg.createLinearGradient(0, 0, 1024, 0);
  baseGrad.addColorStop(0.0, '#e6fbff');
  baseGrad.addColorStop(0.055, '#8ee4e3');
  baseGrad.addColorStop(0.15, '#19a5a3');
  baseGrad.addColorStop(0.32, '#0a7a85');
  baseGrad.addColorStop(0.5, '#076273');
  baseGrad.addColorStop(0.68, '#0a7a85');
  baseGrad.addColorStop(0.85, '#19a5a3');
  baseGrad.addColorStop(0.945, '#8ee4e3');
  baseGrad.addColorStop(1.0, '#e6fbff');
  dg.fillStyle = baseGrad;
  dg.fillRect(0, 0, 1024, 1024);

  // Subtle submerged riverbed current ribbons (dark emerald depth veins)
  for (let i = 0; i < 90; i++) {
    const x = 140 + Math.random() * 744;
    const y = Math.random() * 1024;
    const w = 14 + Math.random() * 44;
    const h = 110 + Math.random() * 240;
    const gDark = dg.createRadialGradient(x, y, 2, x, y, h * 0.5);
    gDark.addColorStop(0, 'rgba(3, 52, 66, 0.24)');
    gDark.addColorStop(1, 'rgba(3, 52, 66, 0)');
    dg.fillStyle = gDark;
    dg.beginPath();
    dg.ellipse(x, y, w, h * 0.5, 0, 0, Math.PI * 2);
    dg.fill();
  }

  // Fine feathery flowing whitewater rapids streaks (seamless vertical wrap)
  for (let i = 0; i < 1100; i++) {
    const u = Math.random();
    const edgeBoost = Math.pow(Math.abs(u - 0.5) * 2, 2.8);
    const x = u * 1024;
    const y = Math.random() * 1024;
    const len = 28 + Math.random() * 130;
    const w = 1.2 + Math.random() * (3.2 + edgeBoost * 8.5);
    const alpha = 0.08 + edgeBoost * 0.36 + Math.random() * 0.14;
    const sg = dg.createLinearGradient(x, y, x, y + len);
    sg.addColorStop(0, 'rgba(240, 253, 255, 0)');
    sg.addColorStop(0.35, `rgba(240, 253, 255, ${alpha})`);
    sg.addColorStop(0.7, `rgba(218, 250, 255, ${alpha * 0.7})`);
    sg.addColorStop(1, 'rgba(240, 253, 255, 0)');
    dg.fillStyle = sg;
    dg.fillRect(x - w * 0.5, y, w, len);
    if (y + len > 1024) {
      dg.fillRect(x - w * 0.5, y - 1024, w, len);
    }
  }

  // Soft aerated turbulent foam patches
  for (let i = 0; i < 320; i++) {
    const u = Math.random();
    const edgeBoost = Math.pow(Math.abs(u - 0.5) * 2, 2.0);
    const x = u * 1024;
    const y = Math.random() * 1024;
    const rx = 4 + Math.random() * (10 + edgeBoost * 18);
    const ry = 12 + Math.random() * 34;
    const g2 = dg.createRadialGradient(x, y, 1, x, y, ry);
    g2.addColorStop(0, `rgba(245, 254, 255, ${0.18 + edgeBoost * 0.34})`);
    g2.addColorStop(1, 'rgba(245, 254, 255, 0)');
    dg.fillStyle = g2;
    dg.beginPath();
    dg.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    dg.fill();
  }

  const diffTex = new THREE.CanvasTexture(dc);
  diffTex.wrapS = THREE.ClampToEdgeWrapping;
  diffTex.wrapT = THREE.RepeatWrapping;
  diffTex.colorSpace = THREE.SRGBColorSpace;
  diffTex.anisotropy = 8;

  // High-detail 512x512 multi-octave rippling wave normal map
  const nc = document.createElement('canvas');
  nc.width = 512;
  nc.height = 512;
  const ng = nc.getContext('2d');
  const img = ng.createImageData(512, 512);
  const d = img.data;
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const u = (x / 512) * Math.PI * 2;
      const v = (y / 512) * Math.PI * 2;
      const dx =
        Math.cos(u * 5 + v * 2) * 0.36 +
        Math.cos(u * 11 - v * 6) * 0.24 +
        Math.sin(u * 19 + v * 11) * 0.16 +
        Math.cos(u * 31 - v * 17) * 0.09;
      const dy =
        Math.sin(v * 7 + u * 3) * 0.34 +
        Math.cos(v * 13 - u * 5) * 0.24 +
        Math.sin(v * 23 + u * 9) * 0.16 +
        Math.sin(v * 37 - u * 15) * 0.09;
      const nx = -dx * 0.55;
      const ny = -dy * 0.55;
      const nz = Math.sqrt(Math.max(0.01, 1 - nx * nx - ny * ny));
      const idx = (y * 512 + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ng.putImageData(img, 0, 0);
  const normTex = new THREE.CanvasTexture(nc);
  normTex.wrapS = normTex.wrapT = THREE.RepeatWrapping;
  normTex.repeat.set(5, 14);
  return { diffTex, normTex };
}

function makeGateStripeTex(primaryHex) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 === 0 ? primaryHex : '#f8fafc';
    g.fillRect(0, i * 32, 64, 32);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCheckeredTex() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  const sq = 32;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 16; x++) {
      g.fillStyle = (x + y) % 2 === 0 ? '#ffffff' : '#0f172a';
      g.fillRect(x * sq, y * sq, sq, sq);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSpraySoftTex() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.45, 'rgba(218,248,255,0.55)');
  grad.addColorStop(1, 'rgba(218,248,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const spraySoftTex = makeSpraySoftTex();
const { diffTex: waterDiffTex, normTex: waterNormTex } = makeWhitewaterTextures();
const greenPoleTex = makeGateStripeTex('#10b981');
const redPoleTex = makeGateStripeTex('#f43f5e');
const checkeredTex = makeCheckeredTex();

const canyonMat = new THREE.MeshStandardMaterial({
  map: makeAlpineTerrainFallbackTex(),
  vertexColors: true,
  roughness: 0.9,
  metalness: 0.03,
});

const riverMat = new THREE.MeshPhysicalMaterial({
  map: waterDiffTex,
  normalMap: waterNormTex,
  normalScale: new THREE.Vector2(0.75, 0.75),
  color: 0xbef8fa,
  roughness: 0.16,
  metalness: 0.08,
  clearcoat: 0.85,
  clearcoatRoughness: 0.12,
  transparent: true,
  opacity: 0.94,
});

// ==================== SCROLLING 3D ALPINE CANYON & FOAMING RIVER MESHES ====================

const CANYON_SEGS = 60;
const CANYON_STEP_M = 8.0; // covers 480m of canyon
const CANYON_COLS = 15;    // left peaks -> left slope -> shore -> riverbed -> shore -> right slope -> right peaks

const canyonGeo = new THREE.BufferGeometry();
const canyonPos = new Float32Array((CANYON_SEGS + 1) * CANYON_COLS * 3);
const canyonCol = new Float32Array((CANYON_SEGS + 1) * CANYON_COLS * 3);
const canyonUvs = new Float32Array((CANYON_SEGS + 1) * CANYON_COLS * 2);
const canyonIdx = [];
for (let i = 0; i < CANYON_SEGS; i++) {
  for (let j = 0; j < CANYON_COLS - 1; j++) {
    const a = i * CANYON_COLS + j;
    const b = a + 1;
    const c = (i + 1) * CANYON_COLS + j;
    const d = c + 1;
    // CCW when viewed from +Y (i advances along -Z, j along +X) -> +Y normals!
    canyonIdx.push(a, b, c, b, d, c);
  }
}
canyonGeo.setAttribute('position', new THREE.BufferAttribute(canyonPos, 3));
canyonGeo.setAttribute('color', new THREE.BufferAttribute(canyonCol, 3));
canyonGeo.setAttribute('uv', new THREE.BufferAttribute(canyonUvs, 2));
canyonGeo.setIndex(canyonIdx);
const canyonMesh = new THREE.Mesh(canyonGeo, canyonMat);
canyonMesh.receiveShadow = true;
scene.add(canyonMesh);

// Scrolling Animated Whitewater River Surface
const RIVER_SEGS = 64;
const RIVER_STEP_M = 7.2;
const RIVER_COLS = 13;

const riverGeo = new THREE.BufferGeometry();
const riverPos = new Float32Array((RIVER_SEGS + 1) * RIVER_COLS * 3);
const riverUvs = new Float32Array((RIVER_SEGS + 1) * RIVER_COLS * 2);
const riverIdx = [];
for (let i = 0; i < RIVER_SEGS; i++) {
  for (let j = 0; j < RIVER_COLS - 1; j++) {
    const a = i * RIVER_COLS + j;
    const b = a + 1;
    const c = (i + 1) * RIVER_COLS + j;
    const d = c + 1;
    riverIdx.push(a, b, c, b, d, c);
  }
}
riverGeo.setAttribute('position', new THREE.BufferAttribute(riverPos, 3));
riverGeo.setAttribute('uv', new THREE.BufferAttribute(riverUvs, 2));
riverGeo.setIndex(riverIdx);
const riverMesh = new THREE.Mesh(riverGeo, riverMat);
riverMesh.receiveShadow = true;
scene.add(riverMesh);

let lastCanyonSlice = -999999;
let lastCanyonCourse = null;

function updateCanyonMesh(course, camDM) {
  const baseSlice = Math.floor((camDM - 42) / CANYON_STEP_M);
  if (baseSlice === lastCanyonSlice && lastCanyonCourse === course.id) return;
  lastCanyonSlice = baseSlice;
  lastCanyonCourse = course.id;

  const colShore = new THREE.Color(0x9da8a6);
  const colGrass = new THREE.Color(course.bankTint);
  const colCliff = new THREE.Color(course.cliffTint);
  const colSnow = new THREE.Color(0xeef6fa);
  const colBed = new THREE.Color(course.waterDeep);
  const tmpCol = new THREE.Color();

  // Bank offsets beyond riverHalfW (in meters): negative = inside channel, positive = outside bank
  const offsets = [
    { side: -1, extra: 130, yBase: 76, kind: 'peak' },
    { side: -1, extra: 78, yBase: 48, kind: 'cliff' },
    { side: -1, extra: 42, yBase: 24, kind: 'cliff' },
    { side: -1, extra: 20, yBase: 10.5, kind: 'grass' },
    { side: -1, extra: 7.5, yBase: 3.4, kind: 'grass' },
    { side: -1, extra: 1.4, yBase: 0.65, kind: 'shore' },
    { side: -1, extra: -5.0, yBase: -3.6, kind: 'bed' },
    { side: 0, extra: 0, yBase: -4.2, kind: 'bed' },
    { side: 1, extra: -5.0, yBase: -3.6, kind: 'bed' },
    { side: 1, extra: 1.4, yBase: 0.65, kind: 'shore' },
    { side: 1, extra: 7.5, yBase: 3.4, kind: 'grass' },
    { side: 1, extra: 20, yBase: 10.5, kind: 'grass' },
    { side: 1, extra: 42, yBase: 24, kind: 'cliff' },
    { side: 1, extra: 78, yBase: 48, kind: 'cliff' },
    { side: 1, extra: 130, yBase: 76, kind: 'peak' },
  ];

  let pIdx = 0;
  let cIdx = 0;
  let uIdx = 0;
  for (let i = 0; i <= CANYON_SEGS; i++) {
    const distM = (baseSlice + i) * CANYON_STEP_M;
    const distPx = distM * PX_PER_M;
    const cxM = riverCenterX(course, distPx) * WORLD_SCALE;
    const hwM = riverHalfW(course, distPx) * WORLD_SCALE;
    const wz = -distM;

    for (let j = 0; j < CANYON_COLS; j++) {
      const o = offsets[j];
      const wx = o.side === 0 ? cxM : cxM + o.side * (hwM + o.extra);
      const ridgeNoise =
        o.kind === 'bed'
          ? 0
          : Math.sin(distM * 0.028 + o.side * 1.4 + j * 0.5) * (o.kind === 'peak' ? 14 : o.kind === 'cliff' ? 6.5 : 1.6) +
            Math.cos(distM * 0.067 - o.side * 2.1 + j) * (o.kind === 'peak' ? 7 : o.kind === 'cliff' ? 3.2 : 0.7);

      const wy = o.yBase + ridgeNoise;
      canyonPos[pIdx++] = wx;
      canyonPos[pIdx++] = wy;
      canyonPos[pIdx++] = wz;

      if (o.kind === 'bed') tmpCol.copy(colBed);
      else if (o.kind === 'shore') tmpCol.copy(colShore);
      else if (o.kind === 'grass') tmpCol.copy(colGrass);
      else if (o.kind === 'cliff') tmpCol.copy(colCliff).lerp(colGrass, 0.25);
      else tmpCol.copy(colCliff).lerp(colSnow, wy > 74 ? 0.65 : 0.25);

      canyonCol[cIdx++] = tmpCol.r;
      canyonCol[cIdx++] = tmpCol.g;
      canyonCol[cIdx++] = tmpCol.b;

      canyonUvs[uIdx++] = j * 1.1;
      canyonUvs[uIdx++] = distM * 0.055;
    }
  }

  canyonGeo.attributes.position.needsUpdate = true;
  canyonGeo.attributes.color.needsUpdate = true;
  canyonGeo.attributes.uv.needsUpdate = true;
  canyonGeo.computeVertexNormals();
}

function updateRiverMesh(course, camDM, t) {
  const baseM = Math.floor((camDM - 38) / RIVER_STEP_M) * RIVER_STEP_M;
  const flowScroll = t * (course.currentBase * WORLD_SCALE) * 0.048;

  let pIdx = 0;
  let uIdx = 0;
  for (let i = 0; i <= RIVER_SEGS; i++) {
    const distM = baseM + i * RIVER_STEP_M;
    const distPx = distM * PX_PER_M;
    const cxM = riverCenterX(course, distPx) * WORLD_SCALE;
    const hwM = riverHalfW(course, distPx) * WORLD_SCALE + 2.8;
    const wz = -distM;

    for (let j = 0; j < RIVER_COLS; j++) {
      const frac = j / (RIVER_COLS - 1); // 0..1 across river
      const across = (frac - 0.5) * 2;   // -1..+1
      const wx = cxM + across * hwM;
      // Energetic alpine whitewater chop & surging waves!
      const wave =
        Math.sin(distM * 0.22 - t * 6.5 + across * 3.1) * 0.18 +
        Math.cos(distM * 0.47 - t * 8.2 - across * 5.2) * 0.11 +
        Math.pow(Math.abs(across), 3) * 0.16;

      riverPos[pIdx++] = wx;
      riverPos[pIdx++] = 0.05 + wave;
      riverPos[pIdx++] = wz;

      riverUvs[uIdx++] = frac;
      riverUvs[uIdx++] = distM * 0.032 - flowScroll;
    }
  }

  riverGeo.attributes.position.needsUpdate = true;
  riverGeo.attributes.uv.needsUpdate = true;
  riverGeo.computeVertexNormals();

  // Scroll normal map independently for crisp glittering ripples
  waterNormTex.offset.y = -t * 0.55;
  waterNormTex.offset.x = Math.sin(t * 0.4) * 0.08;
}

// ==================== OPEN-SOURCE 3D MODEL BANK & HERO KAYAK RIG ====================

const modelBank = {
  boat: null,
  paddle: null,
  rockSmall: null,
  rockLarge: null,
  boulder: null,
  coastRocks: null,
  quatRock: null,
  quatRock2: null,
  pine1: null,
  pine2: null,
  birch: null,
  stork: null,
  woodDiff: null,
  woodNorm: null,
};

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

// Hero 3D Kayak Assembly (pmndrs boat-small + animated left & right pmndrs paddles + surge aura + bow spray)
const boatRoot = new THREE.Group();
const boatAttitude = new THREE.Group();
const boatModelSlot = new THREE.Group();
const leftPaddlePivot = new THREE.Group();
const rightPaddlePivot = new THREE.Group();
boatAttitude.add(boatModelSlot, leftPaddlePivot, rightPaddlePivot);
boatRoot.add(boatAttitude);
scene.add(boatRoot);

leftPaddlePivot.position.set(-0.92, 1.32, -0.35);
rightPaddlePivot.position.set(0.92, 1.32, -0.35);

// Glowing water-level double-paddle surge foam ring
const surgeRingMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(7.6, 7.6),
  new THREE.MeshBasicMaterial({
    map: spraySoftTex,
    color: 0x99f6e4,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
);
surgeRingMesh.rotation.x = -Math.PI / 2;
surgeRingMesh.position.y = 0.25;
surgeRingMesh.visible = false;
boatRoot.add(surgeRingMesh);

// Bow foaming spray V-wake attached to boat front
const bowWakeMat = new THREE.MeshBasicMaterial({
  map: spraySoftTex,
  color: 0xe6fbff,
  transparent: true,
  opacity: 0.72,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const bowWakeL = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 4.6), bowWakeMat);
bowWakeL.rotation.x = -Math.PI / 2;
bowWakeL.rotation.z = 0.34;
bowWakeL.position.set(-1.3, 0.26, -0.8);

const bowWakeR = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 4.6), bowWakeMat);
bowWakeR.rotation.x = -Math.PI / 2;
bowWakeR.rotation.z = -0.34;
bowWakeR.position.set(1.3, 0.26, -0.8);
boatAttitude.add(bowWakeL, bowWakeR);

const boatHitMaterials = [];

function mountHeroBoat() {
  if (!modelBank.boat) return;
  while (boatModelSlot.children.length > 0) boatModelSlot.remove(boatModelSlot.children[0]);
  boatHitMaterials.length = 0;

  // Measure raw model orientation so bow ALWAYS aligns cleanly along -Z (downstream)!
  const probe = new THREE.Box3().setFromObject(modelBank.boat);
  const pSize = new THREE.Vector3();
  probe.getSize(pSize);
  const baseRotY = pSize.x > pSize.z * 1.1 ? Math.PI * 0.5 : 0;

  const boat = fitModel(modelBank.boat, 6.2, { groundBottom: true, rotY: baseRotY, castShadow: true });
  boat.position.y = -0.34;
  let meshIdx = 0;
  boat.traverse((o) => {
    if (o.isMesh && o.material) {
      // Rich sunlit varnished wood watercraft PBR material (avoid dark multiply when Poly Haven wood map is loaded!)
      const hasWood = Boolean(modelBank.woodDiff);
      const isTrim = meshIdx % 2 === 1;
      o.material = new THREE.MeshPhysicalMaterial({
        color: hasWood ? (isTrim ? 0xfff1dc : 0xfadbb8) : (isTrim ? 0xe08e3b : 0xc8742a),
        map: modelBank.woodDiff || null,
        normalMap: modelBank.woodNorm || null,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.3,
        metalness: 0.05,
        clearcoat: 0.85,
        clearcoatRoughness: 0.14,
      });
      boatHitMaterials.push({ mat: o.material, origEmissive: new THREE.Color(0x000000) });
      meshIdx++;
    }
  });
  boatModelSlot.add(boat);
  checkLoadingDone();
}

function mountHeroPaddles() {
  if (!modelBank.paddle) return;
  while (leftPaddlePivot.children.length > 0) leftPaddlePivot.remove(leftPaddlePivot.children[0]);
  while (rightPaddlePivot.children.length > 0) rightPaddlePivot.remove(rightPaddlePivot.children[0]);

  const probe = new THREE.Box3().setFromObject(modelBank.paddle);
  const pSize = new THREE.Vector3();
  probe.getSize(pSize);

  // Align paddle longest axis along Y with handle (+Y) anchored at oarlock pivot & wide blade (-Y) dipping outward into water!
  const buildSidePaddle = (sideSign) => {
    const holder = new THREE.Group();
    const inner = modelBank.paddle.clone(true);

    if (pSize.x >= pSize.y && pSize.x >= pSize.z) {
      inner.rotation.z = Math.PI * 0.5;
    } else if (pSize.z >= pSize.y && pSize.z >= pSize.x) {
      inner.rotation.x = Math.PI * 0.5;
    }
    inner.updateMatrixWorld(true);
    const b1 = new THREE.Box3().setFromObject(inner);
    const s1 = new THREE.Vector3();
    b1.getSize(s1);
    const sc = 3.55 / (Math.max(s1.x, s1.y, s1.z) || 1);
    inner.scale.multiplyScalar(sc);
    inner.updateMatrixWorld(true);

    const b2 = new THREE.Box3().setFromObject(inner);
    const c2 = new THREE.Vector3();
    b2.getCenter(c2);
    // Anchor handle (+Y end) right at the gunwale/oarlock pivot so blade (-Y end) extends cleanly outward into water!
    inner.position.set(-c2.x, -(b2.max.y - 0.55), -c2.z);

    inner.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.material = new THREE.MeshPhysicalMaterial({
          color: modelBank.woodDiff ? 0xffe4bd : 0xe29547,
          map: modelBank.woodDiff || null,
          normalMap: modelBank.woodNorm || null,
          normalScale: new THREE.Vector2(0.5, 0.5),
          roughness: 0.3,
          metalness: 0.06,
          clearcoat: 0.75,
        });
      }
    });

    holder.add(inner);
    // Rotate around +Z by sideSign * 1.12: sends blade (-Y) visibly outward over the emerald water!
    holder.rotation.z = sideSign * 1.12;
    return holder;
  };

  leftPaddlePivot.add(buildSidePaddle(-1));
  rightPaddlePivot.add(buildSidePaddle(1));
  checkLoadingDone();
}

function checkLoadingDone() {
  if (modelBank.boat && modelBank.paddle && loadingPill) {
    loadingPill.hidden = true;
  }
}

// ==================== 3D WORLD ENTITIES (SLALOM GATES, BOULDERS, TREES, CHUTES, WHIRLPOOLS) ====================

const worldGroup = new THREE.Group();
scene.add(worldGroup);

const poleGreenMat = new THREE.MeshStandardMaterial({ map: greenPoleTex, roughness: 0.35, metalness: 0.1 });
const poleRedMat = new THREE.MeshStandardMaterial({ map: redPoleTex, roughness: 0.35, metalness: 0.1 });
const pylonWoodMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.85, metalness: 0.05 });
const cableMat = new THREE.MeshBasicMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.72 });
const finishBannerMat = new THREE.MeshStandardMaterial({ map: checkeredTex, roughness: 0.4, side: THREE.DoubleSide });

const poleGeo = new THREE.CylinderGeometry(0.24, 0.24, 8.2, 12);
const pylonGeo = new THREE.CylinderGeometry(0.42, 0.56, 12.5, 10);

function buildSlalomGate3D(course, g) {
  const group = new THREE.Group();
  const wz = -g.d * WORLD_SCALE;
  const rcx = riverCenterX(course, g.d) * WORLD_SCALE;
  const rhw = riverHalfW(course, g.d) * WORLD_SCALE;
  const gx = g.x * WORLD_SCALE;
  const ghw = g.halfW * WORLD_SCALE;

  // Bank Stanchion Towers
  const leftBankX = rcx - rhw - 3.5;
  const rightBankX = rcx + rhw + 3.5;
  const pylonL = new THREE.Mesh(pylonGeo, pylonWoodMat);
  pylonL.position.set(leftBankX, 5.5, wz);
  const pylonR = new THREE.Mesh(pylonGeo, pylonWoodMat);
  pylonR.position.set(rightBankX, 5.5, wz);
  group.add(pylonL, pylonR);

  // Overhead Tension Cable spanning canyon banks
  const cableSpan = rightBankX - leftBankX;
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, cableSpan, 6), cableMat);
  cable.rotation.z = Math.PI * 0.5;
  cable.position.set((leftBankX + rightBankX) * 0.5, 9.6, wz);
  group.add(cable);

  // Twin Hanging Striped Slalom Poles
  const pMat = (g.isRed ? poleRedMat : poleGreenMat).clone();
  const pL = new THREE.Mesh(poleGeo, pMat);
  pL.position.set(gx - ghw, 5.4, wz);
  pL.castShadow = true;
  const pR = new THREE.Mesh(poleGeo, pMat);
  pR.position.set(gx + ghw, 5.4, wz);
  pR.castShadow = true;
  group.add(pL, pR);

  // Subtle feathered water shimmer line between the two hanging poles
  const stripMat = new THREE.MeshBasicMaterial({
    map: spraySoftTex,
    color: g.isRed ? 0xfb7185 : 0x34f5a8,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(ghw * 2.05, 3.6), stripMat);
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(gx, 0.28, wz);
  group.add(strip);

  // Overhead Gate Header Plaque on the wire
  const signMat = new THREE.MeshStandardMaterial({
    color: g.isRed ? 0xf43f5e : 0x10b981,
    emissive: g.isRed ? 0x9f1239 : 0x065f46,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(ghw * 1.15, 0.95, 0.25), signMat);
  sign.position.set(gx, 9.6, wz);
  group.add(sign);

  g.mesh = group;
  g.poleL = pL;
  g.poleR = pR;
  g.stripMat = stripMat;
  g.poleMat = pMat;
  worldGroup.add(group);
}

function buildRock3D(rk) {
  const group = new THREE.Group();
  const wx = rk.x * WORLD_SCALE;
  const wz = -rk.d * WORLD_SCALE;
  const radM = rk.r * WORLD_SCALE;
  group.position.set(wx, 0, wz);

  // Animated foaming whitewater ring around base of boulder
  const foamMat = new THREE.MeshBasicMaterial({
    map: spraySoftTex,
    color: 0xf0fcff,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const foamRing = new THREE.Mesh(new THREE.PlaneGeometry(radM * 3.4, radM * 3.8), foamMat);
  foamRing.rotation.x = -Math.PI / 2;
  foamRing.position.set(0, 0.24, 0.55 * radM); // slightly upstream (+Z) foam crest
  group.add(foamRing);

  const rockSlot = new THREE.Group();
  group.add(rockSlot);

  rk.mesh = group;
  rk.rockSlot = rockSlot;
  rk.foamRing = foamRing;
  rk.modelStyle = null;
  attachRockModel(rk);
  worldGroup.add(group);
}

function attachRockModel(rk) {
  if (!rk.rockSlot) return;
  const hasPH = Boolean(modelBank.boulder || modelBank.coastRocks);
  const desiredStyle = hasPH ? 'ph' : (modelBank.quatRock || modelBank.quatRock2) ? 'quat' : (modelBank.rockLarge || modelBank.rockSmall) ? 'pmndrs' : null;
  if (!desiredStyle || rk.modelStyle === desiredStyle) return;

  while (rk.rockSlot.children.length > 0) rk.rockSlot.remove(rk.rockSlot.children[0]);

  let src = null;
  if (desiredStyle === 'ph') {
    src = rk.variant === 2 && modelBank.coastRocks ? modelBank.coastRocks : (modelBank.boulder || modelBank.coastRocks);
  } else if (desiredStyle === 'quat') {
    src = rk.variant % 2 === 0 ? (modelBank.quatRock || modelBank.quatRock2) : (modelBank.quatRock2 || modelBank.quatRock);
  } else {
    src = rk.variant === 0 ? (modelBank.rockLarge || modelBank.rockSmall) : (modelBank.rockSmall || modelBank.rockLarge);
  }
  if (!src) return;

  const radM = rk.r * WORLD_SCALE;
  const rockObj = fitModel(src, radM * (desiredStyle === 'ph' ? 2.5 : 2.35), {
    groundBottom: true,
    rotY: rk.rot,
    // Keep photorealistic Poly Haven mossy granite PBR untouched; tint fallback rocks to wet alpine slate!
    tintHex: desiredStyle === 'ph' ? null : 0x5c6870,
    roughness: desiredStyle === 'ph' ? null : 0.78,
    castShadow: true,
  });
  rockObj.position.y = -0.55;
  rk.rockSlot.add(rockObj);
  rk.modelStyle = desiredStyle;
}

function buildChute3D(ch) {
  const group = new THREE.Group();
  const wx = ch.x * WORLD_SCALE;
  const wz = -ch.d * WORLD_SCALE;
  const wM = ch.w * WORLD_SCALE;
  const hM = ch.h * WORLD_SCALE;
  group.position.set(wx, 0.24, wz);

  const baseMat = new THREE.MeshBasicMaterial({
    color: 0x2dd4bf,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const basePlane = new THREE.Mesh(new THREE.PlaneGeometry(wM, hM), baseMat);
  basePlane.rotation.x = -Math.PI / 2;
  group.add(basePlane);

  // Glowing 3D racing chevron bars
  const chevrons = [];
  const chevMat = new THREE.MeshBasicMaterial({
    color: 0xccfbf1,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let i = 0; i < 5; i++) {
    const cg = new THREE.Group();
    const legGeo = new THREE.PlaneGeometry(wM * 0.44, 0.55);
    const l1 = new THREE.Mesh(legGeo, chevMat);
    l1.rotation.x = -Math.PI / 2;
    l1.rotation.z = 0.55;
    l1.position.set(-wM * 0.16, 0.04, 0);
    const l2 = new THREE.Mesh(legGeo, chevMat);
    l2.rotation.x = -Math.PI / 2;
    l2.rotation.z = -0.55;
    l2.position.set(wM * 0.16, 0.04, 0);
    cg.add(l1, l2);
    group.add(cg);
    chevrons.push(cg);
  }

  ch.mesh = group;
  ch.chevrons = chevrons;
  ch.hM = hM;
  worldGroup.add(group);
}

function buildWhirlpool3D(wp) {
  const group = new THREE.Group();
  const wx = wp.x * WORLD_SCALE;
  const wz = -wp.d * WORLD_SCALE;
  const rM = wp.r * WORLD_SCALE;
  group.position.set(wx, 0.24, wz);

  const coreMat = new THREE.MeshBasicMaterial({
    color: 0x052033,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const core = new THREE.Mesh(new THREE.CircleGeometry(rM * 0.52, 24), coreMat);
  core.rotation.x = -Math.PI / 2;
  group.add(core);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.68,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let k = 0; k < 3; k++) {
    const rad = rM * (0.38 + k * 0.26);
    const ring = new THREE.Mesh(new THREE.RingGeometry(rad, rad + 0.36, 20, 1, k * 2.1, Math.PI * 1.35), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03 * k;
    group.add(ring);
  }

  wp.mesh = group;
  worldGroup.add(group);
}

function buildBankTree3D(course, t) {
  const isPHRock = t.isShoreRock && Boolean(modelBank.boulder || modelBank.coastRocks);
  const src = t.isShoreRock
    ? (modelBank.boulder || modelBank.coastRocks || modelBank.quatRock || modelBank.rockLarge || modelBank.rockSmall)
    : t.kind === 'birch'
      ? (modelBank.birch || modelBank.pine1)
      : t.kind === 'pine2'
        ? (modelBank.pine2 || modelBank.pine1)
        : (modelBank.pine1 || modelBank.pine2);
  if (!src) return;

  const wy = canyonHeightAt(course, t.x, t.d);
  const obj = fitModel(src, t.isShoreRock ? t.scale * 0.62 : t.scale, {
    groundBottom: true,
    rotY: t.rot,
    tintHex: t.isShoreRock && !isPHRock ? 0x5c6870 : null,
    roughness: t.isShoreRock && !isPHRock ? 0.82 : null,
    castShadow: false,
  });
  obj.position.set(t.x * WORLD_SCALE, wy - 0.85, -t.d * WORLD_SCALE);
  t.mesh = obj;
  t.modelStyle = t.isShoreRock ? (isPHRock ? 'ph-rock' : 'rock') : t.kind;
  worldGroup.add(obj);
}

function buildFinishArch3D(course, world) {
  if (world.finishMesh) return;
  const g = new THREE.Group();
  const wz = -world.lengthPx * WORLD_SCALE;
  const rcx = riverCenterX(course, world.lengthPx) * WORLD_SCALE;
  const rhw = riverHalfW(course, world.lengthPx) * WORLD_SCALE;

  const towerGeo = new THREE.CylinderGeometry(0.75, 0.95, 16, 12);
  const towerMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4, metalness: 0.25 });
  const tL = new THREE.Mesh(towerGeo, towerMat);
  tL.position.set(rcx - rhw - 3, 7.2, wz);
  const tR = new THREE.Mesh(towerGeo, towerMat);
  tR.position.set(rcx + rhw + 3, 7.2, wz);
  g.add(tL, tR);

  const banner = new THREE.Mesh(new THREE.PlaneGeometry((rhw + 3) * 2, 4.2), finishBannerMat);
  banner.position.set(rcx, 12.6, wz);
  g.add(banner);

  // Water checkered finish line
  const waterLine = new THREE.Mesh(new THREE.PlaneGeometry(rhw * 2, 3.2), finishBannerMat);
  waterLine.rotation.x = -Math.PI / 2;
  waterLine.position.set(rcx, 0.29, wz);
  g.add(waterLine);

  world.finishMesh = g;
  worldGroup.add(g);
}

function clearAllWorldMeshes() {
  while (worldGroup.children.length > 0) worldGroup.remove(worldGroup.children[0]);
  if (!state.world) return;
  for (const g of state.world.gates) g.mesh = null;
  for (const rk of state.world.rocks) { rk.mesh = null; rk.rockSlot = null; rk.modelStyle = null; }
  for (const ch of state.world.chutes) ch.mesh = null;
  for (const wp of state.world.whirlpools) wp.mesh = null;
  for (const t of state.world.trees) { t.mesh = null; t.modelStyle = null; }
  state.world.finishMesh = null;
}

// Dynamically mount/prune 3D entities in the visible river corridor around the camera
function syncVisibleWorldEntities(course) {
  const w = state.world;
  if (!w) return;
  const minD = state.camD - 380;
  const maxD = state.camD + 3100;

  for (const g of w.gates) {
    const vis = g.d >= minD && g.d <= maxD;
    if (vis && !g.mesh) buildSlalomGate3D(course, g);
    else if (!vis && g.mesh) { worldGroup.remove(g.mesh); g.mesh = null; }
  }

  for (const rk of w.rocks) {
    const vis = rk.d >= minD && rk.d <= maxD;
    if (vis) {
      if (!rk.mesh) buildRock3D(rk);
      else attachRockModel(rk);
    } else if (rk.mesh) {
      worldGroup.remove(rk.mesh);
      rk.mesh = null;
      rk.rockSlot = null;
      rk.modelStyle = null;
    }
  }

  for (const ch of w.chutes) {
    const vis = ch.d >= minD && ch.d <= maxD;
    if (vis && !ch.mesh) buildChute3D(ch);
    else if (!vis && ch.mesh) { worldGroup.remove(ch.mesh); ch.mesh = null; }
  }

  for (const wp of w.whirlpools) {
    const vis = wp.d >= minD && wp.d <= maxD;
    if (vis && !wp.mesh) buildWhirlpool3D(wp);
    else if (!vis && wp.mesh) { worldGroup.remove(wp.mesh); wp.mesh = null; }
  }

  for (const t of w.trees) {
    const vis = t.d >= minD && t.d <= maxD + 400;
    if (vis) {
      if (!t.mesh) {
        buildBankTree3D(course, t);
      } else if (t.isShoreRock && t.modelStyle === 'rock' && (modelBank.boulder || modelBank.coastRocks)) {
        worldGroup.remove(t.mesh);
        t.mesh = null;
        buildBankTree3D(course, t);
      }
    } else if (t.mesh) {
      worldGroup.remove(t.mesh);
      t.mesh = null;
      t.modelStyle = null;
    }
  }

  if (w.lengthPx >= minD && w.lengthPx <= maxD + 500) {
    buildFinishArch3D(course, w);
  }
}

// ==================== 3D PARTICLES (SPLASHES, WAKE FOAM, GATE SPARKS) & BIRDS ====================

const particles3d = [];
const dropletGeo = new THREE.SphereGeometry(0.24, 6, 6);
const wakePlaneGeo = new THREE.PlaneGeometry(1.0, 1.0);

function spawn3DSpray(pos, vel, colorHex = 0xe8fbff, scale = 1, life = 0.65, flatWake = false) {
  const mat = new THREE.MeshBasicMaterial({
    map: flatWake ? spraySoftTex : null,
    color: colorHex,
    transparent: true,
    opacity: flatWake ? 0.56 : 0.9,
    depthWrite: false,
    side: flatWake ? THREE.DoubleSide : THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(flatWake ? wakePlaneGeo : dropletGeo, mat);
  mesh.position.copy(pos);
  if (flatWake) {
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.random() * Math.PI * 2;
  }
  mesh.scale.setScalar(scale);
  scene.add(mesh);
  particles3d.push({ mesh, mat, vel, life, maxLife: life, flatWake });
  if (particles3d.length > 140) {
    const old = particles3d.shift();
    scene.remove(old.mesh);
    old.mat.dispose();
  }
}

const soaringBirds = [];
function spawnAlpineBird(distM) {
  if (!modelBank.stork) return;
  const course = COURSES[state.courseId];
  const cxM = riverCenterX(course, distM * PX_PER_M) * WORLD_SCALE;
  const bird = fitModel(modelBank.stork.scene, 4.8, { groundBottom: false, rotY: Math.PI, cloneSkinned: true, castShadow: false });
  bird.position.set(cxM + (Math.random() - 0.5) * 48, 28 + Math.random() * 22, -distM);
  const mixer = new THREE.AnimationMixer(bird);
  if (modelBank.stork.animations && modelBank.stork.animations.length > 0) {
    const act = mixer.clipAction(modelBank.stork.animations[0]);
    act.timeScale = 0.85 + Math.random() * 0.3;
    act.play();
  }
  scene.add(bird);
  soaringBirds.push({
    mesh: bird,
    mixer,
    distM,
    baseX: bird.position.x,
    baseY: bird.position.y,
    phase: Math.random() * Math.PI * 2,
    speed: 14 + Math.random() * 9,
  });
}

// ==================== STAGED OPEN-SOURCE 3D ASSET LOADING ====================

async function loadOpenSourceAssets() {
  const loadGltfFull = (url) =>
    gltfLoader.loadAsync(url).catch((e) => {
      console.warn('Kayaking 3D load fail:', url, e);
      return null;
    });
  const loadTex = (url, repX, repY, srgb) =>
    texLoader
      .loadAsync(url)
      .then((t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(repX, repY);
        t.anisotropy = 8;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        return t;
      })
      .catch(() => null);

  // Stage 1 (Hero Models + HDRI + Essential Rocks & Forest Trees — ZERO contention!)
  await Promise.all([
    loadGltfFull(`${PMNDRS_CDN}/boat-small/model.gltf`).then((g) => {
      if (g) {
        modelBank.boat = g.scene;
        mountHeroBoat();
      }
    }),
    loadGltfFull(`${PMNDRS_CDN}/paddle/model.gltf`).then((g) => {
      if (g) {
        modelBank.paddle = g.scene;
        mountHeroPaddles();
      }
    }),
    loadGltfFull(`${PMNDRS_CDN}/formation-rock/model.gltf`).then((g) => {
      if (g) modelBank.rockSmall = g.scene;
    }),
    loadGltfFull(`${PMNDRS_CDN}/formation-large-rock/model.gltf`).then((g) => {
      if (g) modelBank.rockLarge = g.scene;
    }),
    loadGltfFull(`${QUAT_CDN}/nature_pack/PineTree_1.glb`).then((g) => {
      if (g) modelBank.pine1 = g.scene;
    }),
    loadGltfFull(`${QUAT_CDN}/nature_pack/BirchTree_1.glb`).then((g) => {
      if (g) modelBank.birch = g.scene;
    }),
    new HDRLoader()
      .setCrossOrigin('anonymous')
      .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/alps_field_1k.hdr`)
      .then((hdrTex) => {
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        scene.environment = pmrem.fromEquirectangular(hdrTex).texture;
        scene.background = hdrTex;
        scene.backgroundBlurriness = 0.015;
        scene.backgroundIntensity = 1.06;
        skyDome.visible = false;
      })
      .catch(() => {}),
  ]);

  if (loadingPill) loadingPill.hidden = true;

  // Stage 2 (Heavy Poly Haven PBR Boulder + Wood & Terrain PBR Maps + Extra Pines & Animated Alpine Storks)
  Promise.all([
    loadGltfFull(`${PH_CDN}/Models/gltf/1k/boulder_01/boulder_01_1k.gltf`).then((g) => {
      if (g) modelBank.boulder = g.scene;
    }),
    loadGltfFull(`${QUAT_CDN}/nature_pack/PineTree_2.glb`).then((g) => {
      if (g) modelBank.pine2 = g.scene;
    }),
    loadGltfFull(`${QUAT_CDN}/nature_pack/Rock_1.glb`).then((g) => {
      if (g) modelBank.quatRock = g.scene;
    }),
    loadGltfFull(`${QUAT_CDN}/nature_pack/Rock_2.glb`).then((g) => {
      if (g) modelBank.quatRock2 = g.scene;
    }),
    loadGltfFull(`${THREE_GLB_CDN}/Stork.glb`).then((g) => {
      if (g) {
        modelBank.stork = g;
        for (let i = 0; i < 4; i++) spawnAlpineBird(state.camD * WORLD_SCALE + 90 + i * 95);
      }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_table_001/wood_table_001_diff_1k.jpg`, 2, 2, true).then((t) => {
      if (t) {
        modelBank.woodDiff = t;
        mountHeroBoat();
        mountHeroPaddles();
      }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_table_001/wood_table_001_nor_gl_1k.jpg`, 2, 2, false).then((t) => {
      if (t) {
        modelBank.woodNorm = t;
        mountHeroBoat();
        mountHeroPaddles();
      }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/aerial_grass_rock/aerial_grass_rock_diff_1k.jpg`, 1, 1, true).then((t) => {
      if (t) {
        canyonMat.map = t;
        canyonMat.needsUpdate = true;
      }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/aerial_grass_rock/aerial_grass_rock_nor_gl_1k.jpg`, 1, 1, false).then((t) => {
      if (t) {
        canyonMat.normalMap = t;
        canyonMat.normalScale = new THREE.Vector2(0.95, 0.95);
        canyonMat.needsUpdate = true;
      }
    }),
  ]);
}
loadOpenSourceAssets();

// ==================== AUTHENTIC IMU & KAYAK STROKE PHYSICS ====================

function handleImuPaddle(role, t) {
  const now = performance.now();
  const eff = getEffectiveCtrlMode();
  const rowSignal = t.gyroMag + Math.max(0, -t.linAccel[2]) * 110;

  if (eff === 'dual') {
    if (role === 'leftHand') {
      if (rowSignal < 65) state.imu.leftArmed = true;
      if (state.imu.leftArmed && rowSignal > 115 && now - state.imu.lastLeftMs > 210) {
        state.imu.leftArmed = false;
        state.imu.lastLeftMs = now;
        const power = Math.max(0.75, Math.min(1.38, rowSignal / 190));
        if (now - state.imu.lastRightMs < 185 && now - state.imu.lastDoubleMs > 300) {
          state.imu.lastDoubleMs = now;
          applyPaddleStroke('double', Math.min(1.4, power * 1.15));
        } else {
          applyPaddleStroke('left', power);
        }
      }
    } else if (role === 'rightHand') {
      if (rowSignal < 65) state.imu.rightArmed = true;
      if (state.imu.rightArmed && rowSignal > 115 && now - state.imu.lastRightMs > 210) {
        state.imu.rightArmed = false;
        state.imu.lastRightMs = now;
        const power = Math.max(0.75, Math.min(1.38, rowSignal / 190));
        if (now - state.imu.lastLeftMs < 185 && now - state.imu.lastDoubleMs > 300) {
          state.imu.lastDoubleMs = now;
          applyPaddleStroke('double', Math.min(1.4, power * 1.15));
        } else {
          applyPaddleStroke('right', power);
        }
      }
    }
  } else {
    state.imu.singleRoll = t.roll;
    if (rowSignal < 65) state.imu.singleArmed = true;
    if (state.imu.singleArmed && rowSignal > 115 && now - state.imu.lastSingleMs > 210) {
      state.imu.singleArmed = false;
      state.imu.lastSingleMs = now;
      const power = Math.max(0.78, Math.min(1.35, rowSignal / 195));
      if (state.imu.primaryDown) {
        applyPaddleStroke('double', power * 1.1);
      } else if (t.roll < -0.14) {
        state.imu.lastSingleSide = 'left';
        applyPaddleStroke('left', power);
      } else if (t.roll > 0.14) {
        state.imu.lastSingleSide = 'right';
        applyPaddleStroke('right', power);
      } else {
        const nextSide = state.imu.lastSingleSide === 'left' ? 'right' : 'left';
        state.imu.lastSingleSide = nextSide;
        applyPaddleStroke(nextSide, power);
      }
    }
  }
}

function applyPaddleStroke(side, power = 1.0) {
  if (state.phase !== 'racing') return;
  const b = state.boat;
  state.strokeCount++;

  const thrustBase = 128 * power;
  const yawTorque = 1.65 * power;

  if (side === 'left') {
    // Left stroke: thrusts forward + yaws bow RIGHT (+omega)
    b.vx += Math.sin(b.heading) * thrustBase;
    b.vd += Math.cos(b.heading) * thrustBase;
    b.omega += yawTorque;
    b.leftAnim = 1;
    b.leftMeter = Math.min(1, 0.55 + power * 0.45);
    spawnOarSplash3D(-1, power);
    sfxPaddle(0.92);
  } else if (side === 'right') {
    // Right stroke: thrusts forward + yaws bow LEFT (-omega)
    b.vx += Math.sin(b.heading) * thrustBase;
    b.vd += Math.cos(b.heading) * thrustBase;
    b.omega -= yawTorque;
    b.rightAnim = 1;
    b.rightMeter = Math.min(1, 0.55 + power * 0.45);
    spawnOarSplash3D(1, power);
    sfxPaddle(1.08);
  } else if (side === 'double') {
    // Simultaneous double stroke: surges straight ahead!
    const surgeThrust = thrustBase * 1.62;
    b.vx += Math.sin(b.heading) * surgeThrust;
    b.vd += Math.cos(b.heading) * surgeThrust;
    b.omega *= 0.25;
    b.leftAnim = 1;
    b.rightAnim = 1;
    b.doubleAnim = 1;
    b.leftMeter = 1;
    b.rightMeter = 1;
    b.surgeTimer = 0.35;
    spawnOarSplash3D(-1, power * 1.15);
    spawnOarSplash3D(1, power * 1.15);
    sfxDoubleSurge();
    addFloater(b.x, b.d + 36, '⚡ 双桨冲刺!', '#5eead4');
  }
}

function sfxPaddle(pitch = 1) {
  shell.sfx.noise({ duration: 0.14, filterFreq: 950 * pitch, q: 1.1, gain: 0.16 });
  shell.sfx.tone({ freq: 190 * pitch, endFreq: 90 * pitch, duration: 0.11, type: 'sine', gain: 0.09 });
}

function sfxDoubleSurge() {
  shell.sfx.splash();
  shell.sfx.tone({ freq: 330, endFreq: 660, duration: 0.16, type: 'triangle', gain: 0.13 });
}

function spawnOarSplash3D(sideSign, power) {
  const b = state.boat;
  const cos = Math.cos(b.heading);
  const sin = Math.sin(b.heading);
  const oxM = (b.x + cos * (sideSign * 26)) * WORLD_SCALE;
  const ozM = -(b.d - sin * (sideSign * 26)) * WORLD_SCALE;

  // Expanding surface splash ripple
  spawn3DSpray(
    new THREE.Vector3(oxM, 0.28, ozM),
    new THREE.Vector3(sideSign * 1.2, 0, 3.5),
    0xdffbff,
    2.2 + power * 1.2,
    0.58,
    true
  );

  // Airborne whitewater droplets
  for (let i = 0; i < 8; i++) {
    spawn3DSpray(
      new THREE.Vector3(oxM + (Math.random() - 0.5) * 0.9, 0.45, ozM + (Math.random() - 0.5) * 0.9),
      new THREE.Vector3(
        sideSign * (1.8 + Math.random() * 3.8) + (Math.random() - 0.5) * 2.2,
        3.2 + Math.random() * 4.4 * power,
        2.5 + Math.random() * 5.2
      ),
      0xf0fdff,
      0.75 + Math.random() * 0.85,
      0.52 + Math.random() * 0.22,
      false
    );
  }
}

function addFloater(x, d, text, color) {
  state.floaters.push({ x, d, yOff: 3.4, text, color, life: 1.3, maxLife: 1.3 });
}

// ==================== KEYBOARD & UI CONTROLS ====================

window.addEventListener('keydown', (e) => {
  if (shell.calibOpen) return;
  shell.sfx.ensure();

  if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
    e.preventDefault();
    if (!e.repeat) {
      state.keyState.leftDown = true;
      if (state.phase === 'racing') {
        applyPaddleStroke('left', 1.0);
        state.keyState.leftCd = 0.28;
      }
    }
  } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
    e.preventDefault();
    if (!e.repeat) {
      state.keyState.rightDown = true;
      if (state.phase === 'racing') {
        applyPaddleStroke('right', 1.0);
        state.keyState.rightCd = 0.28;
      }
    }
  } else if (e.code === 'KeyW' || e.code === 'ArrowUp' || e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) {
      state.keyState.doubleDown = true;
      if (state.phase === 'racing' && state.keyState.doubleCd <= 0) {
        applyPaddleStroke('double', 1.05);
        state.keyState.doubleCd = 0.36;
      }
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keyState.leftDown = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keyState.rightDown = false;
  if (e.code === 'KeyW' || e.code === 'ArrowUp' || e.code === 'Space') state.keyState.doubleDown = false;
});

function applyCourseTheme(course) {
  riverMat.color.setHex(course.waterColor).lerp(new THREE.Color(0xffffff), 0.55);
  scene.fog.color.setHex(course.fogColor);
  lastCanyonCourse = null;
}

function initPreviewCourse(courseId) {
  clearAllWorldMeshes();
  const course = COURSES[courseId];
  applyCourseTheme(course);
  state.world = generateCourseWorld(course);
  state.boat.d = 60;
  state.boat.x = riverCenterX(course, state.boat.d);
  state.boat.heading = Math.atan2(riverSlope(course, state.boat.d), 1);
  state.camD = state.boat.d;
  state.camX = state.boat.x;
  syncVisibleWorldEntities(course);
}

courseChips.forEach((c) => {
  c.addEventListener('click', () => {
    courseChips.forEach((x) => x.classList.remove('active'));
    c.classList.add('active');
    state.courseId = c.dataset.course;
    renderLeaderboards(state.courseId);
    if (state.phase === 'menu') initPreviewCourse(state.courseId);
    shell.sfx.tone({ freq: 520, duration: 0.06, gain: 0.09 });
  });
});

ctrlChips.forEach((c) => {
  c.addEventListener('click', () => {
    ctrlChips.forEach((x) => x.classList.remove('active'));
    c.classList.add('active');
    state.ctrlPref = c.dataset.ctrl;
    updateCtrlBadge();
    shell.sfx.tone({ freq: 580, duration: 0.06, gain: 0.09 });
  });
});

btnStart.addEventListener('click', () => {
  shell.sfx.ensure();
  startRace();
});
btnReplay.addEventListener('click', () => {
  shell.sfx.ensure();
  startRace();
});
btnNextCourse.addEventListener('click', () => {
  const idx = COURSE_ORDER.indexOf(state.courseId);
  state.courseId = COURSE_ORDER[(idx + 1) % COURSE_ORDER.length];
  courseChips.forEach((c) => c.classList.toggle('active', c.dataset.course === state.courseId));
  renderLeaderboards(state.courseId);
  startRace();
});
btnEndMenu.addEventListener('click', () => openMenu());
btnHudMenu.addEventListener('click', () => openMenu());

function openMenu() {
  state.phase = 'menu';
  hudEl.hidden = true;
  endOverlay.hidden = true;
  startOverlay.hidden = false;
  renderLeaderboards(state.courseId);
  initPreviewCourse(state.courseId);
}

let prevCountdownInt = 3;

function startRace() {
  clearAllWorldMeshes();
  const course = COURSES[state.courseId];
  applyCourseTheme(course);
  state.world = generateCourseWorld(course);

  const startX = riverCenterX(course, 0);
  state.boat = {
    x: startX,
    d: 0,
    vx: 0,
    vd: 0,
    heading: 0,
    omega: 0,
    leftAnim: 0,
    rightAnim: 0,
    doubleAnim: 0,
    leftMeter: 0,
    rightMeter: 0,
    hitFlash: 0,
    surgeTimer: 0,
    visualRoll: 0,
    visualPitch: 0,
  };
  state.camX = startX;
  state.camD = 0;

  state.phase = 'countdown';
  state.countdown = 3.0;
  prevCountdownInt = 3;
  state.rawTime = 0;
  state.bonusTime = 0;
  state.penaltyTime = 0;
  state.gatesCleared = 0;
  state.greenCleared = 0;
  state.redCleared = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.strokeCount = 0;
  state.rockHits = 0;
  state.floaters = [];
  state.confetti = [];
  state.shake = 0;

  syncVisibleWorldEntities(course);
  updateCanyonMesh(course, 0);

  hudCourseEl.textContent = `${course.name} · ${course.en}`;
  startOverlay.hidden = true;
  endOverlay.hidden = true;
  hudEl.hidden = false;
  updateCtrlBadge();
  shell.sfx.tone({ freq: 440, duration: 0.12, gain: 0.14 });
}

function finishRace() {
  const course = COURSES[state.courseId];
  state.phase = 'finished';

  const netTime = Math.max(5, state.rawTime - state.bonusTime + state.penaltyTime);
  let medal = '🥉 铜牌完赛';
  let medalIcon = '🥉';
  if (netTime <= course.goldTime) {
    medal = '🥇 金牌激流王者';
    medalIcon = '🥇';
  } else if (netTime <= course.silverTime) {
    medal = '🥈 银牌激流高手';
    medalIcon = '🥈';
  }

  const eff = getEffectiveCtrlMode();
  const modeLabel = eff === 'dual' ? '双持' : eff === 'single' ? '单持' : '键盘';
  const isNewRecord = saveRunScore(course.id, {
    netTime,
    gates: state.gatesCleared,
    totalGates: state.world.gates.length,
    medal: medalIcon,
    mode: modeLabel,
  });

  for (let i = 0; i < 65; i++) {
    state.confetti.push({
      x: viewW * (0.2 + Math.random() * 0.6),
      y: viewH * 0.28 + (Math.random() - 0.5) * 60,
      vx: (Math.random() - 0.5) * 340,
      vy: -120 - Math.random() * 240,
      color: ['#2dd4bf', '#fbbf24', '#38bdf8', '#fb7185', '#34f5a8'][i % 5],
      size: 5 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      life: 2.8,
    });
  }

  shell.sfx.fanfare();

  endKicker.textContent = isNewRecord ? '✨ NEW COURSE RECORD · 新纪录诞生!' : `${course.en} COMPLETE`;
  endTitle.textContent = medal;
  endSubtitle.textContent = `${course.name} (${course.lengthM}m) 完赛！原始用时 ${state.rawTime.toFixed(2)}s，回旋门奖励 -${state.bonusTime.toFixed(1)}s，漏门罚时 +${state.penaltyTime.toFixed(1)}s。`;

  endStats.innerHTML = `
    <div class="ky-stat-tile"><div class="ky-stat-label">最终净成绩</div><div class="ky-stat-val">${netTime.toFixed(2)}s</div></div>
    <div class="ky-stat-tile"><div class="ky-stat-label">穿越回旋门</div><div class="ky-stat-val">${state.gatesCleared}/${state.world.gates.length}</div></div>
    <div class="ky-stat-tile"><div class="ky-stat-label">最高连击</div><div class="ky-stat-val">x${state.maxCombo}</div></div>
    <div class="ky-stat-tile"><div class="ky-stat-label">总划桨次数</div><div class="ky-stat-val">${state.strokeCount}</div></div>
  `;

  endOverlay.hidden = false;
}

// ==================== SIMULATION UPDATE & 3D CHASE CAMERA ====================

let wakeEmitAccum = 0;

function update(rawDt) {
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  state.time += dt;
  state.shake = Math.max(0, state.shake - dt * 32);

  // Confetti
  for (let i = state.confetti.length - 1; i >= 0; i--) {
    const c = state.confetti[i];
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 420 * dt;
    c.rot += dt * 7;
    c.life -= dt;
    if (c.life <= 0) state.confetti.splice(i, 1);
  }

  // 3D Particles
  for (let i = particles3d.length - 1; i >= 0; i--) {
    const p = particles3d[i];
    p.life -= dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    if (!p.flatWake) {
      p.vel.y -= 13.5 * dt;
      p.mesh.position.y = Math.max(0.18, p.mesh.position.y);
    } else {
      p.mesh.scale.multiplyScalar(1 + dt * 2.1);
    }
    p.mat.opacity = Math.max(0, (p.life / p.maxLife) * (p.flatWake ? 0.56 : 0.9));
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mat.dispose();
      particles3d.splice(i, 1);
    }
  }

  const course = COURSES[state.courseId];
  const b = state.boat;

  if (state.phase === 'menu' || state.phase === 'finished') {
    // Scenic sunlit autopilot cruise through the alpine rapids!
    b.d += 145 * dt;
    if (state.world && b.d > state.world.lengthPx - 500) b.d = 80;
    const targetX = riverCenterX(course, b.d + 90);
    b.x += (targetX - b.x) * Math.min(1, dt * 2.2);
    const targetHead = Math.atan2(riverSlope(course, b.d + 60), 1);
    b.heading += (targetHead - b.heading) * Math.min(1, dt * 3.0);
    b.vd = 145;
    b.vx = 0;
    // Rhythmic showcase paddling
    const cycle = state.time * 2.1;
    b.leftAnim = Math.max(0, Math.sin(cycle));
    b.rightAnim = Math.max(0, Math.sin(cycle + Math.PI));
  } else if (state.phase === 'countdown') {
    state.countdown -= dt;
    const curInt = Math.ceil(state.countdown);
    if (curInt !== prevCountdownInt && curInt > 0) {
      prevCountdownInt = curInt;
      shell.sfx.tone({ freq: 440 + (3 - curInt) * 110, duration: 0.12, gain: 0.15 });
    }
    if (state.countdown <= 0) {
      state.phase = 'racing';
      shell.sfx.tone({ freq: 880, duration: 0.25, type: 'triangle', gain: 0.2 });
      addFloater(b.x, b.d + 50, 'GO! 划桨冲刺!', '#34f5a8');
    }
  }

  // Keyboard held repeat
  if (state.phase === 'racing') {
    state.keyState.leftCd = Math.max(0, state.keyState.leftCd - dt);
    state.keyState.rightCd = Math.max(0, state.keyState.rightCd - dt);
    state.keyState.doubleCd = Math.max(0, state.keyState.doubleCd - dt);

    if (state.keyState.doubleDown && state.keyState.doubleCd <= 0) {
      applyPaddleStroke('double', 1.0);
      state.keyState.doubleCd = 0.36;
    } else {
      if (state.keyState.leftDown && state.keyState.leftCd <= 0) {
        applyPaddleStroke('left', 0.95);
        state.keyState.leftCd = 0.27;
      }
      if (state.keyState.rightDown && state.keyState.rightCd <= 0) {
        applyPaddleStroke('right', 0.95);
        state.keyState.rightCd = 0.27;
      }
    }
  }

  if (state.phase === 'racing') {
    state.rawTime += dt;

    if (getEffectiveCtrlMode() === 'single') {
      b.omega += state.imu.singleRoll * 0.55 * dt;
    }

    const slope = riverSlope(course, b.d);
    const tangentLen = Math.hypot(slope, 1);
    const tx = slope / tangentLen;
    const td = 1 / tangentLen;
    const curSpeed = course.currentBase;

    b.vx += (tx * curSpeed - b.vx) * dt * 0.85;
    b.vd += (td * curSpeed - b.vd) * dt * 0.65;

    // Boost Chutes
    for (const ch of state.world.chutes) {
      if (Math.abs(b.x - ch.x) < ch.w * 0.58 && Math.abs(b.d - ch.d) < ch.h * 0.5) {
        b.vd += 340 * dt;
        b.surgeTimer = Math.max(b.surgeTimer, 0.18);
      }
    }

    // Whirlpools
    for (const wp of state.world.whirlpools) {
      const dx = wp.x - b.x;
      const dd = wp.d - b.d;
      const dist = Math.hypot(dx, dd);
      if (dist < wp.r * 1.45 && dist > 1) {
        const strength = (1 - dist / (wp.r * 1.45)) * 220;
        b.vx += ((dx / dist) * 0.65 - (dd / dist) * wp.dir * 0.75) * strength * dt;
        b.vd += ((dd / dist) * 0.65 + (dx / dist) * wp.dir * 0.75) * strength * dt;
        b.omega += wp.dir * strength * 0.012 * dt;
      }
    }

    // Keel hydrodynamics
    const fx = Math.sin(b.heading);
    const fd = Math.cos(b.heading);
    const fwdVel = b.vx * fx + b.vd * fd;
    const latVel = b.vx * fd - b.vd * fx;

    const dampedFwd = Math.max(-40, Math.min(540, fwdVel * Math.pow(0.62, dt)));
    const dampedLat = latVel * Math.pow(0.14, dt);

    b.vx = fx * dampedFwd + fd * dampedLat;
    b.vd = fd * dampedFwd - fx * dampedLat;

    b.heading += b.omega * dt;
    b.omega *= Math.pow(0.06, dt);
    const riverAng = Math.atan2(slope, 1);
    const diff = riverAng - b.heading;
    b.heading += diff * dt * 0.42;
    b.heading = Math.max(-1.15, Math.min(1.15, b.heading));

    b.x += b.vx * dt;
    b.d += Math.max(25, b.vd) * dt;

    // Canyon Bank Collisions
    const rcx = riverCenterX(course, b.d);
    const rhw = riverHalfW(course, b.d);
    const margin = 24;
    if (b.x < rcx - rhw + margin) {
      b.x = rcx - rhw + margin;
      b.vx = Math.abs(b.vx) * 0.45 + 65;
      b.vd *= 0.82;
      b.heading = Math.max(0.1, b.heading);
      b.hitFlash = 0.6;
      state.shake = Math.max(state.shake, 7);
      shell.sfx.hit(0.45);
    } else if (b.x > rcx + rhw - margin) {
      b.x = rcx + rhw - margin;
      b.vx = -Math.abs(b.vx) * 0.45 - 65;
      b.vd *= 0.82;
      b.heading = Math.min(-0.1, b.heading);
      b.hitFlash = 0.6;
      state.shake = Math.max(state.shake, 7);
      shell.sfx.hit(0.45);
    }

    // Rock Collisions
    const boatR = 19;
    for (const rk of state.world.rocks) {
      const dx = b.x - rk.x;
      const dd = b.d - rk.d;
      const minD = rk.r + boatR;
      if (Math.abs(dd) < minD && Math.abs(dx) < minD) {
        const dist = Math.hypot(dx, dd) || 1;
        if (dist < minD) {
          const nx = dx / dist;
          const nd = dd / dist;
          b.x = rk.x + nx * minD;
          b.d = rk.d + nd * minD;
          b.vx = nx * 165;
          b.vd = Math.max(45, b.vd * 0.55 + nd * 90);
          b.omega += (nx > 0 ? 1 : -1) * 1.4;
          b.hitFlash = 1;
          state.rockHits++;
          state.combo = 0;
          state.shake = 14;
          shell.sfx.hit(0.85);
          shell.sfx.splash();
          addFloater(b.x, b.d + 25, '💥 撞礁减速!', '#fb7185');
          // Impact spray burst
          for (let k = 0; k < 12; k++) {
            spawn3DSpray(
              new THREE.Vector3(b.x * WORLD_SCALE, 0.8, -b.d * WORLD_SCALE),
              new THREE.Vector3((Math.random() - 0.5) * 11, 3 + Math.random() * 6, (Math.random() - 0.5) * 11),
              0xf0fdff,
              1.1,
              0.65,
              false
            );
          }
        }
      }
    }

    // Slalom Gate Detection
    for (const g of state.world.gates) {
      if (g.status !== 'pending') {
        g.flash = Math.max(0, g.flash - dt * 2.2);
        continue;
      }
      if (b.d >= g.d) {
        if (Math.abs(b.x - g.x) <= g.halfW + 10) {
          g.status = 'cleared';
          g.flash = 1;
          state.gatesCleared++;
          state.combo++;
          state.maxCombo = Math.max(state.maxCombo, state.combo);
          if (g.stripMat) g.stripMat.opacity = 0.65;
          if (g.isRed) {
            state.redCleared++;
            state.bonusTime += 4.0;
            shell.sfx.chime(state.combo + 4);
            addFloater(g.x, g.d + 30, '🔥 红门挑战 -4.0s!', '#fbbf24');
          } else {
            state.greenCleared++;
            state.bonusTime += 2.0;
            shell.sfx.chime(state.combo);
            addFloater(g.x, g.d + 30, '✓ 绿门通过 -2.0s', '#34f5a8');
          }
          b.vd += 65;
          // 3D celebration sparks
          for (let k = 0; k < 14; k++) {
            const a = (k / 14) * Math.PI * 2;
            spawn3DSpray(
              new THREE.Vector3(g.x * WORLD_SCALE, 2.2, -g.d * WORLD_SCALE),
              new THREE.Vector3(Math.cos(a) * 7, 4 + Math.random() * 5, Math.sin(a) * 7),
              g.isRed ? 0xfbbf24 : 0x34f5a8,
              1.1,
              0.7,
              false
            );
          }
        } else {
          g.status = 'missed';
          g.flash = 1;
          if (g.stripMat) g.stripMat.opacity = 0.08;
          if (!g.isRed) {
            state.penaltyTime += 2.0;
            state.combo = 0;
            shell.sfx.fail();
            addFloater(g.x, g.d + 30, '✕ 漏过绿门 +2.0s', '#f87171');
          } else {
            addFloater(g.x, g.d + 30, '跳过红门', '#94a3b8');
          }
        }
      }
    }

    if (b.d >= state.world.lengthPx) {
      finishRace();
    }
  }

  // Smooth camera tracking (keep kayak heroically framed in lower center!)
  const lookAheadD = b.d + 70;
  const targetCamX = b.x * 0.84 + riverCenterX(course, lookAheadD) * 0.16;
  state.camX += (targetCamX - state.camX) * Math.min(1, dt * 7.5);
  state.camD += (b.d - state.camD) * Math.min(1, dt * 11);

  // Decay boat animations & meters
  if (state.phase === 'racing' || state.phase === 'countdown') {
    b.leftAnim = Math.max(0, b.leftAnim - dt * 3.8);
    b.rightAnim = Math.max(0, b.rightAnim - dt * 3.8);
    b.doubleAnim = Math.max(0, b.doubleAnim - dt * 2.8);
  }
  b.leftMeter = Math.max(0, b.leftMeter - dt * 2.4);
  b.rightMeter = Math.max(0, b.rightMeter - dt * 2.4);
  b.hitFlash = Math.max(0, b.hitFlash - dt * 3.0);
  b.surgeTimer = Math.max(0, b.surgeTimer - dt);

  for (let i = state.floaters.length - 1; i >= 0; i--) {
    const f = state.floaters[i];
    f.yOff += 4.2 * dt;
    f.life -= dt;
    if (f.life <= 0) state.floaters.splice(i, 1);
  }

  // Emit continuous trailing 3D stern wake foam
  wakeEmitAccum += dt;
  if (wakeEmitAccum > 0.055) {
    wakeEmitAccum = 0;
    const sternX = (b.x - Math.sin(b.heading) * 24) * WORLD_SCALE;
    const sternZ = -(b.d - Math.cos(b.heading) * 24) * WORLD_SCALE;
    spawn3DSpray(
      new THREE.Vector3(sternX + (Math.random() - 0.5) * 0.6, 0.23, sternZ),
      new THREE.Vector3((Math.random() - 0.5) * 0.7, 0, 2.2),
      0xdcf8ff,
      1.7 + Math.min(1.8, Math.abs(b.vd) * 0.004),
      0.72,
      true
    );
  }

  // Update 3D Canyon, River, Visible Scenery & Animated Entities
  const camDM = state.camD * WORLD_SCALE;
  updateCanyonMesh(course, camDM);
  updateRiverMesh(course, camDM, state.time);
  syncVisibleWorldEntities(course);

  if (state.world) {
    // Animate hanging slalom poles swaying in alpine breeze
    for (const g of state.world.gates) {
      if (!g.mesh) continue;
      const sway = Math.sin(state.time * 2.4 + g.id * 1.1) * 0.06;
      if (g.poleL) g.poleL.rotation.z = sway;
      if (g.poleR) g.poleR.rotation.z = -sway * 0.85;
    }
    // Animate foaming rock rings
    for (const rk of state.world.rocks) {
      if (!rk.foamRing) continue;
      const pulse = 1 + Math.sin(state.time * 6.5 + rk.d * 0.04) * 0.09;
      rk.foamRing.scale.set(pulse, pulse, 1);
    }
    // Animate boost chutes racing chevrons
    for (const ch of state.world.chutes) {
      if (!ch.chevrons) continue;
      for (let i = 0; i < ch.chevrons.length; i++) {
        const frac = (state.time * 1.35 + i / ch.chevrons.length) % 1;
        ch.chevrons[i].position.z = (0.5 - frac) * ch.hM * 0.86;
      }
    }
    // Animate whirlpools spinning
    for (const wp of state.world.whirlpools) {
      if (wp.mesh) wp.mesh.rotation.y = -state.time * 2.6 * wp.dir + wp.phase;
    }
  }

  // Animate soaring alpine birds
  for (const bird of soaringBirds) {
    bird.mixer.update(dt);
    bird.distM += bird.speed * dt;
    if (bird.distM < camDM - 25) {
      bird.distM = camDM + 240 + Math.random() * 140;
      bird.baseX = riverCenterX(course, bird.distM * PX_PER_M) * WORLD_SCALE + (Math.random() - 0.5) * 44;
    }
    bird.mesh.position.set(
      bird.baseX + Math.sin(state.time * 0.65 + bird.phase) * 14,
      bird.baseY + Math.cos(state.time * 0.85 + bird.phase) * 2.5,
      -bird.distM
    );
    bird.mesh.rotation.z = -Math.cos(state.time * 0.65 + bird.phase) * 0.22;
  }

  // Position & Animate 3D Hero Kayak + Dipping Paddles
  const bxM = b.x * WORLD_SCALE;
  const bzM = -b.d * WORLD_SCALE;
  const bobY = 0.22 + Math.sin(state.time * 5.2 + b.d * 0.03) * 0.14;
  boatRoot.position.set(bxM, bobY, bzM);

  const targetRoll = (b.rightAnim - b.leftAnim) * 0.14 - b.omega * 0.08 + Math.sin(state.time * 3.8) * 0.03;
  const targetPitch = Math.min(0.14, Math.max(-0.08, (b.surgeTimer > 0 ? 0.1 : 0) + Math.cos(state.time * 4.5) * 0.035));
  b.visualRoll += (targetRoll - b.visualRoll) * Math.min(1, dt * 10);
  b.visualPitch += (targetPitch - b.visualPitch) * Math.min(1, dt * 10);

  // +heading turns RIGHT (+X) -> Three.js rotation.y = -b.heading!
  boatAttitude.rotation.set(b.visualPitch, -b.heading, b.visualRoll);

  // Left & Right 3D Paddle Dip & Power Pull Sweep Animation!
  // Handle is anchored at gunwale oarlock pivot; blade dips deep into whitewater (-Y) and sweeps forward (+rotX) -> back (-rotX)!
  const lActive = b.leftAnim > 0.02;
  const rActive = b.rightAnim > 0.02;
  const lPhase = (1 - b.leftAnim) * Math.PI; // 0 = forward catch, PI/2 = deep pull, PI = recovery
  const rPhase = (1 - b.rightAnim) * Math.PI;
  leftPaddlePivot.rotation.set(
    lActive ? Math.cos(lPhase) * 0.58 : -0.06,
    0,
    lActive ? Math.sin(lPhase) * 0.28 : 0
  );
  leftPaddlePivot.position.y = 1.32 - (lActive ? Math.sin(lPhase) * 0.34 : 0);

  rightPaddlePivot.rotation.set(
    rActive ? Math.cos(rPhase) * 0.58 : -0.06,
    0,
    rActive ? -Math.sin(rPhase) * 0.28 : 0
  );
  rightPaddlePivot.position.y = 1.32 - (rActive ? Math.sin(rPhase) * 0.34 : 0);

  // Impact flash tint on hull
  for (const hm of boatHitMaterials) {
    if (hm.mat.emissive) {
      if (b.hitFlash > 0.05) hm.mat.emissive.setRGB(b.hitFlash * 0.7, b.hitFlash * 0.12, b.hitFlash * 0.12);
      else hm.mat.emissive.copy(hm.origEmissive);
    }
  }

  // Surge aura & bow spray intensity
  surgeRingMesh.visible = b.surgeTimer > 0.01;
  if (surgeRingMesh.visible) {
    const sc = 1 + (0.35 - b.surgeTimer) * 1.4;
    surgeRingMesh.scale.set(sc, sc, 1);
    surgeRingMesh.material.opacity = Math.min(0.85, b.surgeTimer * 2.4);
  }
  const spdRatio = Math.min(1, Math.hypot(b.vx, b.vd) / 360);
  bowWakeMat.opacity = 0.3 + spdRatio * 0.52;
  const wakeScale = 0.8 + spdRatio * 0.55;
  bowWakeL.scale.set(wakeScale, wakeScale, 1);
  bowWakeR.scale.set(wakeScale, wakeScale, 1);

  // Chase Camera positioned cleanly behind & above kayak looking down the alpine whitewater canyon!
  const targetFov = b.surgeTimer > 0 ? 64 : 56 + spdRatio * 5;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
  camera.updateProjectionMatrix();

  const shX = state.shake > 0.2 ? (Math.random() - 0.5) * state.shake * 0.09 : 0;
  const shY = state.shake > 0.2 ? (Math.random() - 0.5) * state.shake * 0.09 : 0;
  const camWorldX = state.camX * WORLD_SCALE;
  const camWorldZ = -state.camD * WORLD_SCALE;
  const lookAheadX = (b.x * 0.62 + riverCenterX(course, state.camD + 240) * 0.38) * WORLD_SCALE;

  camera.position.set(camWorldX + shX, 8.6 + shY, camWorldZ + 15.8);
  camera.lookAt(lookAheadX, 1.5, camWorldZ - 32);

  // Keep sky dome & sun shadow frustum centered on player
  skyDome.position.set(camWorldX, 0, camWorldZ);
  sunLight.position.set(camWorldX + 42, 84, camWorldZ - 26);
  sunLight.target.position.set(bxM, 0, bzM - 18);

  // Update DOM HUD
  if (state.phase === 'racing' || state.phase === 'countdown') {
    const net = Math.max(0, state.rawTime - state.bonusTime + state.penaltyTime);
    hudTimeEl.textContent = `${net.toFixed(2)}s`;
    hudBonusEl.textContent = `奖励 -${state.bonusTime.toFixed(1)}s`;
    hudPenaltyEl.textContent = `罚时 +${state.penaltyTime.toFixed(1)}s`;
    const pct = Math.min(100, Math.max(0, (b.d / state.world.lengthPx) * 100));
    hudProgressEl.style.width = `${pct.toFixed(1)}%`;
    const kmh = Math.round(Math.hypot(b.vx, b.vd) * 0.11);
    hudSpeedEl.textContent = `${kmh}`;
    hudGatesEl.textContent = `${state.gatesCleared}/${state.world.gates.length}`;
    hudComboEl.textContent = `x${state.combo}`;
    barLeftEl.style.width = `${Math.round(b.leftMeter * 100)}%`;
    barRightEl.style.width = `${Math.round(b.rightMeter * 100)}%`;
  }
}

// ==================== 2D HUD OVERLAY (GATE BADGES, FLOATERS, COUNTDOWN, CONFETTI) ====================

const projVec = new THREE.Vector3();

function projectToScreen(wx, wy, wz) {
  projVec.set(wx, wy, wz).project(camera);
  if (projVec.z > 1) return null;
  return {
    x: (projVec.x * 0.5 + 0.5) * viewW,
    y: (-projVec.y * 0.5 + 0.5) * viewH,
  };
}

function renderHudOverlay() {
  hctx.clearRect(0, 0, viewW, viewH);

  // Crisp projected gate tags for upcoming slalom gates within 180m!
  if (state.world && (state.phase === 'racing' || state.phase === 'countdown')) {
    const b = state.boat;
    for (const g of state.world.gates) {
      if (g.status !== 'pending') continue;
      const distAheadPx = g.d - b.d;
      if (distAheadPx < 30 || distAheadPx > 1450) continue;
      const sc = projectToScreen(g.x * WORLD_SCALE, 10.9, -g.d * WORLD_SCALE);
      if (!sc || sc.x < -60 || sc.x > viewW + 60 || sc.y < 52 || sc.y > viewH - 40) continue;

      const label = g.isRed ? '红门 -4s' : '绿门 -2s';
      const distM = Math.round(distAheadPx / PX_PER_M);
      hctx.save();
      hctx.font = '800 12px -apple-system, sans-serif';
      const text = `${label} · ${distM}m`;
      const tw = hctx.measureText(text).width + 16;
      hctx.fillStyle = g.isRed ? 'rgba(159, 18, 57, 0.85)' : 'rgba(6, 95, 70, 0.85)';
      hctx.strokeStyle = g.isRed ? '#fda4af' : '#6ee7b7';
      hctx.lineWidth = 1.5;
      hctx.beginPath();
      hctx.roundRect(sc.x - tw * 0.5, sc.y - 12, tw, 22, 11);
      hctx.fill();
      hctx.stroke();
      hctx.fillStyle = '#ffffff';
      hctx.textAlign = 'center';
      hctx.textBaseline = 'middle';
      hctx.fillText(text, sc.x, sc.y - 1);
      hctx.restore();
    }

    // Subtle speed-surge edge vignette
    if (b.surgeTimer > 0.02) {
      const grad = hctx.createRadialGradient(viewW * 0.5, viewH * 0.5, viewW * 0.28, viewW * 0.5, viewH * 0.5, viewW * 0.65);
      grad.addColorStop(0, 'rgba(45, 212, 191, 0)');
      grad.addColorStop(1, `rgba(45, 212, 191, ${Math.min(0.28, b.surgeTimer * 0.72)})`);
      hctx.fillStyle = grad;
      hctx.fillRect(0, 0, viewW, viewH);
    }
  }

  // Floating 3D-projected feedback callouts
  for (const f of state.floaters) {
    const sc = projectToScreen(f.x * WORLD_SCALE, f.yOff, -f.d * WORLD_SCALE);
    const sx = sc ? Math.max(90, Math.min(viewW - 90, sc.x)) : viewW * 0.5;
    const sy = sc ? Math.max(90, Math.min(viewH - 90, sc.y)) : viewH * 0.34;
    hctx.save();
    hctx.globalAlpha = Math.min(1, f.life / 0.35);
    hctx.font = '900 22px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.lineWidth = 5;
    hctx.strokeStyle = 'rgba(4, 18, 26, 0.88)';
    hctx.strokeText(f.text, sx, sy);
    hctx.fillStyle = f.color;
    hctx.fillText(f.text, sx, sy);
    hctx.restore();
  }

  // Countdown overlay
  if (state.phase === 'countdown') {
    const num = Math.max(1, Math.ceil(state.countdown));
    const frac = state.countdown - Math.floor(state.countdown);
    const scale = 1 + frac * 0.45;
    hctx.save();
    hctx.translate(viewW * 0.5, viewH * 0.42);
    hctx.scale(scale, scale);
    hctx.font = '900 96px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.textBaseline = 'middle';
    hctx.lineWidth = 10;
    hctx.strokeStyle = 'rgba(4, 21, 28, 0.85)';
    hctx.strokeText(String(num), 0, 0);
    hctx.fillStyle = '#5eead4';
    hctx.fillText(String(num), 0, 0);
    hctx.restore();
  }

  // Finish Confetti
  for (const c of state.confetti) {
    hctx.save();
    hctx.translate(c.x, c.y);
    hctx.rotate(c.rot);
    hctx.fillStyle = c.color;
    hctx.globalAlpha = Math.min(1, c.life);
    hctx.fillRect(-c.size / 2, -c.size / 3, c.size, c.size * 0.66);
    hctx.restore();
  }
}

// ==================== BOOT & MAIN LOOP ====================

renderLeaderboards(state.courseId);
initPreviewCourse(state.courseId);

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
