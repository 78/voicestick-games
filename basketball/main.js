// 3D 体感定点投篮 (Arcade Hoops 3D PBR — Three.js 0.187.0)
// Photorealistic indoor hardwood basketball arena:
// - Poly Haven CC0 HDRI: gym_entrance_1k.hdr
// - Poly Haven CC0 PBR Textures: plank_flooring_04 (hardwood court), laminate_floor_02 (apron), brick_wall_001 (arena backdrop)
// - Poly Haven CC0 3D Props: WoodenChair_01 (courtside benches), WoodenTable_01 (scorer's table) + pmndrs CC0 water bottles
// - Tempered glass backboard + steel hydraulic stanchion + metallic orange breakaway rim + dynamic vertex-animated braided net
// - Sculpted PBR pebbled leather basketball + Red/White/Blue 2x Money Ball + live 3D parabolic flight & ON FIRE flame FX!

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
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
const PMNDRS_CDN = 'https://cdn.jsdelivr.net/gh/pmndrs/market-assets@main/files/models';

const BEST_KEY = 'voicestick_basketball_best_v1';

// 5 iconic perimeter shooting spots (world X in meters, distance Z in meters from hoop)
const SPOTS = [
  { name: '左底角 Left Corner', x: -2.4, z: 5.5 },
  { name: '左翼 45° Left Wing', x: -1.45, z: 6.1 },
  { name: '弧顶中路 Top of Key', x: 0.0, z: 6.4 },
  { name: '右翼 45° Right Wing', x: 1.45, z: 6.1 },
  { name: '右底角 Right Corner', x: 2.4, z: 5.5 },
];

// Hoop world geometry (preserved 100%):
// Origin (0, 0, 0) = directly below hoop center on floor
// Hoop ring at y = 3.05m, z = 0, radius = 0.285m (generous arcade fun!)
// Backboard plane at z = -0.36m, x in [-0.95, 0.95], y in [2.85, 4.05]
const RIM_Y = 3.05;
const RIM_R = 0.285;
const BALL_R = 0.125;
const BOARD_Z = -0.36;
const GRAVITY = 9.81;

// DOM Refs (100% preserved IDs)
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('basketball-loading');

const hoopHud = document.getElementById('hoop-hud');
const hoopRack = document.getElementById('hoop-rack');
const hudScore = document.getElementById('hud-score');
const hudTime = document.getElementById('hud-time');
const hudStreak = document.getElementById('hud-streak');
const hudSpot = document.getElementById('hud-spot');
const rackBallsEl = document.getElementById('rack-balls');
const fireBadge = document.getElementById('fire-badge');
const hoopCallout = document.getElementById('hoop-callout');

const startOverlay = document.getElementById('start-overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayDesc = document.getElementById('overlay-desc');
const hoopSummary = document.getElementById('hoop-summary');
const btnStart = document.getElementById('btn-start');

let W = window.innerWidth;
let H = window.innerHeight;
let dpr = Math.min(window.devicePixelRatio || 1, 2);

// ==================== THREE.JS PBR RENDERER & LOADERS ====================

const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(dpr);
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b1512);
scene.fog = new THREE.FogExp2(0x1f1713, 0.016);

const camera = new THREE.PerspectiveCamera(50, W / H, 0.15, 90);
camera.position.set(0, 2.08, 8.2);
camera.lookAt(0, 2.45, -0.35);
scene.add(camera);

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
// Instant studio IBL reflections on Frame 1 before Poly Haven gym_entrance_1k.hdr finishes streaming!
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.78;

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

// ==================== ARENA LIGHTING ====================

const hemiLight = new THREE.HemisphereLight(0xfff4e0, 0x4a2c18, 1.05);
scene.add(hemiLight);

const mainKeyLight = new THREE.DirectionalLight(0xfff3dc, 2.5);
mainKeyLight.position.set(5.5, 11.5, 6.5);
mainKeyLight.castShadow = true;
mainKeyLight.shadow.mapSize.set(1024, 1024);
mainKeyLight.shadow.camera.near = 1;
mainKeyLight.shadow.camera.far = 30;
mainKeyLight.shadow.camera.left = -9;
mainKeyLight.shadow.camera.right = 9;
mainKeyLight.shadow.camera.top = 9;
mainKeyLight.shadow.camera.bottom = -9;
mainKeyLight.shadow.bias = -0.0005;
scene.add(mainKeyLight);

const backSpotLight = new THREE.SpotLight(0xffeed4, 38, 28, Math.PI * 0.34, 0.45, 1.3);
backSpotLight.position.set(-4.5, 9.2, 2.5);
backSpotLight.target.position.set(0, 1.8, -0.2);
scene.add(backSpotLight);
scene.add(backSpotLight.target);

const warmRimGlowLight = new THREE.PointLight(0xff7a18, 0, 7.5, 1.6);
warmRimGlowLight.position.set(0, RIM_Y + 0.15, 0.3);
scene.add(warmRimGlowLight);

// ==================== PROCEDURAL PBR TEXTURES FOR SPORTS HEROES ====================

function makePebbledBasketballTextures(isMoney) {
  const w = 1024;
  const h = 512;

  const diffC = document.createElement('canvas');
  diffC.width = w;
  diffC.height = h;
  const dg = diffC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = w;
  bumpC.height = h;
  const bg = bumpC.getContext('2d');

  // Base leather color
  if (isMoney) {
    // Authentic ABA / All-Star 3-Point Contest Red / White / Royal Blue alternating vertical gore panels!
    const panels = 8;
    const colors = ['#dc2626', '#f8fafc', '#1d4ed8', '#f8fafc', '#dc2626', '#f8fafc', '#1d4ed8', '#f8fafc'];
    const pw = w / panels;
    for (let i = 0; i < panels; i++) {
      const grad = dg.createLinearGradient(i * pw, 0, (i + 1) * pw, 0);
      grad.addColorStop(0, colors[i]);
      grad.addColorStop(0.5, colors[i]);
      grad.addColorStop(1, colors[i]);
      dg.fillStyle = grad;
      dg.fillRect(i * pw, 0, pw + 1, h);
    }
  } else {
    const grad = dg.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#c84b14');
    grad.addColorStop(0.5, '#dd5d18');
    grad.addColorStop(1, '#b84210');
    dg.fillStyle = grad;
    dg.fillRect(0, 0, w, h);
  }

  bg.fillStyle = '#787878';
  bg.fillRect(0, 0, w, h);

  // Pebbled basketball leather dimples!
  let seed = isMoney ? 7331 : 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 16000; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 1.3 + rand() * 1.4;
    bg.fillStyle = rand() > 0.35 ? '#c6c6c6' : '#555555';
    bg.beginPath();
    bg.arc(x, y, r, 0, Math.PI * 2);
    bg.fill();

    dg.fillStyle = isMoney ? 'rgba(0,0,0,0.045)' : (rand() > 0.5 ? 'rgba(255,190,120,0.08)' : 'rgba(60,18,4,0.12)');
    dg.beginPath();
    dg.arc(x, y, r, 0, Math.PI * 2);
    dg.fill();
  }

  // Deep black rubber basketball channel seams
  const drawSeam = (ctx2d, strokeColor, lw) => {
    ctx2d.strokeStyle = strokeColor;
    ctx2d.lineWidth = lw;
    ctx2d.lineCap = 'round';
    // Equator rib
    ctx2d.beginPath();
    ctx2d.moveTo(0, h * 0.5);
    ctx2d.lineTo(w, h * 0.5);
    ctx2d.stroke();

    // Two full meridian ribs (at u=0.25 and u=0.75)
    for (const u of [0.0, 0.5, 1.0]) {
      ctx2d.beginPath();
      ctx2d.moveTo(u * w, 0);
      ctx2d.lineTo(u * w, h);
      ctx2d.stroke();
    }

    // Classic sinusoidal side-lobe ribs
    for (const offset of [0.25, 0.75]) {
      ctx2d.beginPath();
      for (let i = 0; i <= 64; i++) {
        const t = (i / 64) * Math.PI * 2;
        const px = (offset + Math.sin(t) * 0.145) * w;
        const py = (0.5 + Math.cos(t) * 0.42) * h;
        if (i === 0) ctx2d.moveTo(px, py);
        else ctx2d.lineTo(px, py);
      }
      ctx2d.stroke();
    }
  };

  // Recessed groove in bump map
  drawSeam(bg, '#101010', 11);
  // Crisp dark rubber ribs + golden trim on Money Ball
  drawSeam(dg, isMoney ? '#171717' : '#1b1411', 9.5);
  if (isMoney) {
    drawSeam(dg, 'rgba(250, 204, 21, 0.6)', 2.4);
  }

  const diffTex = new THREE.CanvasTexture(diffC);
  diffTex.colorSpace = THREE.SRGBColorSpace;
  diffTex.wrapS = THREE.RepeatWrapping;
  diffTex.anisotropy = 8;

  const bumpTex = new THREE.CanvasTexture(bumpC);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.anisotropy = 4;

  return { map: diffTex, bumpMap: bumpTex };
}

function makeCourtPaintDecalTexture() {
  // Maps onto a 16m (X: -8..+8) x 14m (Z: -2.2..+11.8) plane right above the hardwood planks!
  const w = 1024;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.clearRect(0, 0, w, h);

  const worldToUV = (wx, wz) => ({
    x: ((wx + 8) / 16) * w,
    y: ((wz + 2.2) / 14) * h,
  });
  const pxPerMeterX = w / 16;
  const pxPerMeterZ = h / 14;

  // Semi-transparent NBA painted key lane (deep slate blue so hardwood planks shine through!)
  const keyTopL = worldToUV(-2.45, -1.25);
  const keyBotR = worldToUV(2.45, 4.55);
  g.fillStyle = 'rgba(18, 42, 82, 0.66)';
  g.fillRect(keyTopL.x, keyTopL.y, keyBotR.x - keyTopL.x, keyBotR.y - keyTopL.y);

  // Subtle warm orange paint border inside the key
  g.strokeStyle = 'rgba(249, 115, 22, 0.85)';
  g.lineWidth = 4;
  g.strokeRect(keyTopL.x + 8, keyTopL.y + 8, keyBotR.x - keyTopL.x - 16, keyBotR.y - keyTopL.y - 16);

  // Crisp painted white court lines
  g.strokeStyle = 'rgba(252, 250, 245, 0.94)';
  g.lineWidth = 6;
  g.lineJoin = 'round';

  // Outer court boundary (baseline at z = -1.25, sidelines at x = ±7.4)
  const bL = worldToUV(-7.4, -1.25);
  const bR = worldToUV(7.4, 11.4);
  g.strokeRect(bL.x, bL.y, bR.x - bL.x, bR.y - bL.y);

  // Painted key outer rectangle
  g.strokeRect(keyTopL.x, keyTopL.y, keyBotR.x - keyTopL.x, keyBotR.y - keyTopL.y);

  // Free throw circle (centered at x=0, z=4.55, r=1.8m)
  const ftC = worldToUV(0, 4.55);
  g.beginPath();
  g.ellipse(ftC.x, ftC.y, 1.8 * pxPerMeterX, 1.8 * pxPerMeterZ, 0, 0, Math.PI * 2);
  g.stroke();

  // Restricted area arc under basket (centered at 0,0, r=1.25m)
  const hoopC = worldToUV(0, 0);
  g.beginPath();
  g.ellipse(hoopC.x, hoopC.y, 1.25 * pxPerMeterX, 1.25 * pxPerMeterZ, 0, 0, Math.PI);
  g.stroke();

  // Official 3-point perimeter arc (r = 5.75m matching the 5 arcade spots!)
  g.lineWidth = 7.5;
  g.beginPath();
  g.ellipse(hoopC.x, hoopC.y, 5.75 * pxPerMeterX, 5.75 * pxPerMeterZ, 0, 0.14, Math.PI - 0.14);
  g.stroke();

  // Corner 3-point straight segments
  const c3Lx = -Math.cos(0.14) * 5.75;
  const c3z = Math.sin(0.14) * 5.75;
  const c3L0 = worldToUV(c3Lx, -1.25);
  const c3L1 = worldToUV(c3Lx, c3z);
  const c3R0 = worldToUV(-c3Lx, -1.25);
  const c3R1 = worldToUV(-c3Lx, c3z);
  g.beginPath();
  g.moveTo(c3L0.x, c3L0.y);
  g.lineTo(c3L1.x, c3L1.y);
  g.moveTo(c3R0.x, c3R0.y);
  g.lineTo(c3R1.x, c3R1.y);
  g.stroke();

  // Lane hash marks
  g.lineWidth = 5;
  for (const lz of [0.9, 1.75, 2.6, 3.45]) {
    const hL = worldToUV(-2.45, lz);
    const hR = worldToUV(2.45, lz);
    g.beginPath();
    g.moveTo(hL.x - 16, hL.y);
    g.lineTo(hL.x, hL.y);
    g.moveTo(hR.x, hR.y);
    g.lineTo(hR.x + 16, hR.y);
    g.stroke();
  }

  // Painted baseline typography ("VOICESTICK ARENA")
  g.save();
  g.fillStyle = 'rgba(255, 245, 230, 0.42)';
  g.font = '900 34px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const txtP = worldToUV(0, -1.72);
  g.fillText('VOICESTICK CHAMPIONSHIP COURT', txtP.x, txtP.y);
  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeBackboardOverlayTexture() {
  const w = 1024;
  const h = 640;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.clearRect(0, 0, w, h);

  // Subtle tempered glass diagonal highlight sheen
  const sheen = g.createLinearGradient(0, 0, w, h);
  sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
  sheen.addColorStop(0.35, 'rgba(224,242,254,0.04)');
  sheen.addColorStop(0.55, 'rgba(255,255,255,0.18)');
  sheen.addColorStop(1, 'rgba(186,230,253,0.06)');
  g.fillStyle = sheen;
  g.fillRect(0, 0, w, h);

  // Crisp NBA outer white perimeter rectangle
  g.strokeStyle = '#f8fafc';
  g.lineWidth = 22;
  g.strokeRect(20, 20, w - 40, h - 40);

  // Inner red/orange shooter's target square (aligns cleanly above rim!)
  const sqW = w * 0.305;
  const sqH = h * 0.38;
  const sqX = (w - sqW) * 0.5;
  const sqY = h - sqH - h * 0.145;
  g.strokeStyle = '#ef4444';
  g.lineWidth = 18;
  g.strokeRect(sqX, sqY, sqW, sqH);

  // Tiny center mounting bolt plate shadow inside bottom of square
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.fillRect(w * 0.5 - 38, h - 102, 76, 32);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeNetWeaveTexture() {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.clearRect(0, 0, w, h);

  // Crisp braided diamond nylon cord net!
  const cols = 12;
  const rows = 5;
  const cw = w / cols;
  const rh = h / rows;

  g.strokeStyle = '#f8fafc';
  g.lineWidth = 6.5;
  g.lineCap = 'round';
  g.lineJoin = 'round';

  for (let r = 0; r < rows; r++) {
    for (let i = -1; i <= cols + 1; i++) {
      const x0 = i * cw + (r % 2 === 0 ? 0 : cw * 0.5);
      const y0 = r * rh;
      const xL = x0 - cw * 0.5;
      const xR = x0 + cw * 0.5;
      const y1 = (r + 1) * rh;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(xL, y1);
      g.moveTo(x0, y0);
      g.lineTo(xR, y1);
      g.stroke();

      // Braided knot dot
      g.fillStyle = '#e2e8f0';
      g.beginPath();
      g.arc(x0, y0, 4.5, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Top attachment loops
  g.strokeStyle = '#ffffff';
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(0, 4);
  g.lineTo(w, 4);
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeArenaScoreboardCanvas() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  function redraw(score, timeLeft, streak, isFire) {
    g.fillStyle = '#090d16';
    g.fillRect(0, 0, 512, 160);
    g.strokeStyle = isFire ? '#f97316' : '#38bdf8';
    g.lineWidth = 6;
    g.strokeRect(5, 5, 502, 150);

    g.fillStyle = '#94a3b8';
    g.font = '800 18px sans-serif';
    g.textAlign = 'center';
    g.fillText('SCORE', 110, 38);
    g.fillText('SHOT CLOCK', 256, 38);
    g.fillText('STREAK', 402, 38);

    g.font = '900 68px monospace';
    g.fillStyle = '#fb923c';
    g.fillText(String(score).padStart(2, '0'), 110, 112);

    g.fillStyle = timeLeft <= 10 ? '#f87171' : '#fef08a';
    g.fillText(timeLeft.toFixed(1), 256, 112);

    g.fillStyle = isFire ? '#f97316' : '#34f5a8';
    g.fillText(isFire ? `🔥${streak}` : String(streak), 402, 112);

    tex.needsUpdate = true;
  }
  redraw(0, 60.0, 0, false);
  return { tex, redraw };
}

const stdBallMaps = makePebbledBasketballTextures(false);
const moneyBallMaps = makePebbledBasketballTextures(true);

const stdBallMat = new THREE.MeshStandardMaterial({
  map: stdBallMaps.map,
  bumpMap: stdBallMaps.bumpMap,
  bumpScale: 0.015,
  roughness: 0.56,
  metalness: 0.04,
});
const moneyBallMat = new THREE.MeshStandardMaterial({
  map: moneyBallMaps.map,
  bumpMap: moneyBallMaps.bumpMap,
  bumpScale: 0.015,
  roughness: 0.44,
  metalness: 0.08,
});
const fireBallMat = new THREE.MeshStandardMaterial({
  map: stdBallMaps.map,
  bumpMap: stdBallMaps.bumpMap,
  bumpScale: 0.015,
  roughness: 0.42,
  metalness: 0.06,
  emissive: new THREE.Color(0xff5500),
  emissiveIntensity: 0.42,
});
const fireMoneyBallMat = new THREE.MeshStandardMaterial({
  map: moneyBallMaps.map,
  bumpMap: moneyBallMaps.bumpMap,
  bumpScale: 0.015,
  roughness: 0.36,
  metalness: 0.12,
  emissive: new THREE.Color(0xff7b00),
  emissiveIntensity: 0.34,
});

const ballSphereGeo = new THREE.SphereGeometry(BALL_R, 32, 24);

// ==================== BUILD 3D HARDWOOD ARENA & HERO HOOP ====================

function makeFallbackHardwoodTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  const planks = 12;
  const ph = 512 / planks;
  let seed = 101;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let r = 0; r < planks; r++) {
    const tone = 195 + Math.floor(rnd() * 34);
    g.fillStyle = `rgb(${tone}, ${Math.floor(tone * 0.72)}, ${Math.floor(tone * 0.44)})`;
    g.fillRect(0, r * ph, 512, ph);
    // Plank horizontal joint & wood grain streaks
    g.fillStyle = 'rgba(72, 38, 14, 0.28)';
    g.fillRect(0, r * ph, 512, 1.5);
    const seamX = Math.floor(((r * 137) % 440) + 32);
    g.fillRect(seamX, r * ph, 1.5, ph);
    for (let s = 0; s < 14; s++) {
      g.fillStyle = rnd() > 0.5 ? 'rgba(255,230,190,0.08)' : 'rgba(90,45,16,0.09)';
      g.fillRect(0, r * ph + rnd() * ph, 512, 1.2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeFallbackBrickTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#3b2b25';
  g.fillRect(0, 0, 512, 512);
  const rows = 16;
  const cols = 8;
  const rh = 512 / rows;
  const cw = 512 / cols;
  let seed = 313;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const v = 104 + Math.floor(rnd() * 38);
      g.fillStyle = `rgb(${v + 18}, ${Math.floor(v * 0.62)}, ${Math.floor(v * 0.48)})`;
      g.fillRect(col * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeArenaBannerTexture(title, sub, bgHex, accentHex) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 384;
  const g = c.getContext('2d');
  g.fillStyle = bgHex;
  g.fillRect(0, 0, 256, 384);
  g.strokeStyle = accentHex;
  g.lineWidth = 10;
  g.strokeRect(12, 12, 232, 360);
  g.fillStyle = accentHex;
  g.font = '900 28px sans-serif';
  g.textAlign = 'center';
  g.fillText('★ ★ ★', 128, 72);
  g.fillStyle = '#ffffff';
  g.font = '900 34px sans-serif';
  g.fillText(title, 128, 175);
  g.fillStyle = accentHex;
  g.font = '800 24px sans-serif';
  g.fillText(sub, 128, 225);
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.fillRect(42, 265, 172, 6);
  g.fillStyle = '#cbd5e1';
  g.font = '700 20px sans-serif';
  g.fillText('CHAMPIONS', 128, 316);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const courtWoodMat = new THREE.MeshPhysicalMaterial({
  map: makeFallbackHardwoodTexture(),
  color: 0xffebd6,
  roughness: 0.24,
  metalness: 0.04,
  clearcoat: 0.78,
  clearcoatRoughness: 0.12,
});

const apronWoodMat = new THREE.MeshStandardMaterial({
  color: 0x3b2619,
  roughness: 0.48,
  metalness: 0.05,
});

const brickWallMat = new THREE.MeshStandardMaterial({
  map: makeFallbackBrickTexture(),
  color: 0xc8a496,
  roughness: 0.85,
  metalness: 0.04,
});

const arenaBoard = makeArenaScoreboardCanvas();
const spotMarkerMeshes = [];
const sceneryGroup = new THREE.Group();
scene.add(sceneryGroup);

// Net geometry references for live swish vertex animation
let netGeo = null;
let netBasePositions = null;
let hoopAssembly = null;
let rimPivotGroup = null;
let rimFlameMeshes = [];
let shotClockMat = null;

function buildArenaAndHoop() {
  // 1) Main Polished Hardwood Court Floor (16m x 14m)
  const courtMesh = new THREE.Mesh(new THREE.PlaneGeometry(16, 14), courtWoodMat);
  courtMesh.rotation.x = -Math.PI / 2;
  courtMesh.position.set(0, 0, 4.8);
  courtMesh.receiveShadow = true;
  scene.add(courtMesh);

  // Outer Courtside Apron Floor
  const apronMesh = new THREE.Mesh(new THREE.PlaneGeometry(36, 32), apronWoodMat);
  apronMesh.rotation.x = -Math.PI / 2;
  apronMesh.position.set(0, -0.012, 4.5);
  apronMesh.receiveShadow = true;
  scene.add(apronMesh);

  // Crisp Painted Court Markings Overlay Decal
  const paintOverlay = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 14),
    new THREE.MeshStandardMaterial({
      map: makeCourtPaintDecalTexture(),
      transparent: true,
      roughness: 0.3,
      metalness: 0.02,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  paintOverlay.rotation.x = -Math.PI / 2;
  paintOverlay.position.set(0, 0.004, 4.8);
  paintOverlay.receiveShadow = true;
  scene.add(paintOverlay);

  // 5 Glowing 3-Point Shooting Spot Floor Rings
  const spotRingGeo = new THREE.RingGeometry(0.24, 0.35, 32);
  spotRingGeo.rotateX(-Math.PI / 2);
  SPOTS.forEach((sp) => {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfb923c,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const m = new THREE.Mesh(spotRingGeo, mat);
    m.position.set(sp.x, 0.014, sp.z);
    scene.add(m);
    spotMarkerMeshes.push({ mesh: m, mat });
  });

  // 2) Brick Gymnasium End Wall & Side Walls with Padded Baseline Wall Mats
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(34, 13), brickWallMat);
  backWall.position.set(0, 6.2, -5.8);
  backWall.receiveShadow = true;
  scene.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(26, 13), brickWallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-12.5, 6.2, 5.5);
  scene.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(26, 13), brickWallMat);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(12.5, 6.2, 5.5);
  scene.add(rightWall);

  // Protective Padded Navy Wall Mats behind baseline
  const padMat = new THREE.MeshStandardMaterial({ color: 0x16243d, roughness: 0.65, metalness: 0.08 });
  const backPads = new THREE.Mesh(new THREE.BoxGeometry(16.4, 2.35, 0.16), padMat);
  backPads.position.set(0, 1.18, -5.68);
  backPads.receiveShadow = true;
  scene.add(backPads);

  // Glowing Orange Arena Trim Strip above pads
  const trimStrip = new THREE.Mesh(
    new THREE.BoxGeometry(16.4, 0.1, 0.18),
    new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.6, roughness: 0.3 })
  );
  trimStrip.position.set(0, 2.38, -5.66);
  scene.add(trimStrip);

  // Wall-mounted Live LED Arena Scoreboard positioned cleanly to upper-left of backboard (never behind center HUD!)
  const sbGroup = new THREE.Group();
  sbGroup.position.set(-4.35, 4.1, -5.42);
  sbGroup.rotation.y = 0.12;
  const sbFrame = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 1.25, 0.22),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.74, roughness: 0.28 })
  );
  const sbFace = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 1.08),
    new THREE.MeshBasicMaterial({ map: arenaBoard.tex })
  );
  sbFace.position.z = 0.12;
  sbGroup.add(sbFrame, sbFace);
  scene.add(sbGroup);

  // Twin Championship Arena Banners on the right brick wall
  const banner1 = new THREE.Mesh(
    new THREE.PlaneGeometry(1.45, 2.2),
    new THREE.MeshStandardMaterial({ map: makeArenaBannerTexture('VOICESTICK', 'ALL-STAR', '#172554', '#fb923c'), roughness: 0.65 })
  );
  banner1.position.set(3.25, 4.25, -5.66);
  const banner2 = new THREE.Mesh(
    new THREE.PlaneGeometry(1.45, 2.2),
    new THREE.MeshStandardMaterial({ map: makeArenaBannerTexture('3-POINT', 'SHOOTOUT', '#7c2d12', '#fde047'), roughness: 0.65 })
  );
  banner2.position.set(5.1, 4.25, -5.66);
  scene.add(banner1, banner2);

  // Sunlit Upper Gymnasium Clerestory Windows letting golden afternoon light into the hardwood arena!
  const windowFrameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.35 });
  const windowGlowMat = new THREE.MeshBasicMaterial({ color: 0xfff5db });
  for (const wx of [-6.4, -2.2, 2.2, 6.4]) {
    const wf = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.35, 0.14), windowFrameMat);
    wf.position.set(wx, 6.6, -5.7);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(2.86, 1.12), windowGlowMat);
    pane.position.set(wx, 6.6, -5.61);
    scene.add(wf, pane);
  }

  // Overhead Steel Gymnasium Roof Trusses & Bright Arena LED Floodlight Fixtures
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.75, roughness: 0.35 });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xfff7e6 });
  for (const tz of [-3.2, 1.5, 6.2]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(25, 0.32, 0.32), trussMat);
    beam.position.set(0, 9.2, tz);
    scene.add(beam);

    for (const lx of [-5.2, 0, 5.2]) {
      const housing = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.18, 0.55), trussMat);
      housing.position.set(lx, 8.95, tz);
      scene.add(housing);
      const lens = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.42), lampGlowMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(lx, 8.85, tz);
      scene.add(lens);
    }
  }

  // Tiered Spectator Bleacher Risers flanking left & right rear arena corners
  const bleacherMat = new THREE.MeshStandardMaterial({ color: 0x263144, roughness: 0.72, metalness: 0.12 });
  for (const side of [-1, 1]) {
    for (let step = 0; step < 4; step++) {
      const tier = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.42, 12.5), bleacherMat);
      tier.position.set(side * (9.2 + step * 0.72), 0.21 + step * 0.46, 2.2);
      scene.add(tier);
    }
  }

  // 3) HERO NBA HYDRAULIC STANCHION, TEMPERED-GLASS BACKBOARD, BREAKAWAY RIM & ANIMATED NET!
  hoopAssembly = new THREE.Group();
  scene.add(hoopAssembly);

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e2532, metalness: 0.78, roughness: 0.28 });
  const padBlueMat = new THREE.MeshStandardMaterial({ color: 0x152a52, roughness: 0.55, metalness: 0.08 });
  const accentOrangeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35, metalness: 0.2 });

  // Heavy weighted floor base unit behind baseline (z = -2.35)
  const baseBox = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.05, 1.55), padBlueMat);
  baseBox.position.set(0, 0.525, -2.55);
  baseBox.castShadow = true;
  baseBox.receiveShadow = true;
  hoopAssembly.add(baseBox);

  const baseStripe = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 1.58), accentOrangeMat);
  baseStripe.position.set(0, 0.92, -2.55);
  hoopAssembly.add(baseStripe);

  // Main upright steel mast + protective front cushion
  const uprightPost = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.35, 0.28), steelMat);
  uprightPost.position.set(0, 1.72, -1.92);
  uprightPost.castShadow = true;
  hoopAssembly.add(uprightPost);

  const frontCushion = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.1, 0.14), padBlueMat);
  frontCushion.position.set(0, 1.15, -1.72);
  frontCushion.castShadow = true;
  hoopAssembly.add(frontCushion);

  // Forward-reaching hydraulic boom arm connecting upright (-1.92) to backboard frame (BOARD_Z - 0.1)
  const boomArm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 1.62), steelMat);
  boomArm.position.set(0, 3.24, -1.18);
  boomArm.castShadow = true;
  hoopAssembly.add(boomArm);

  // Diagonal hydraulic strut brace
  const diagBrace = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.78, 12), steelMat);
  diagBrace.position.set(0, 2.65, -1.32);
  diagBrace.rotation.x = 0.74;
  hoopAssembly.add(diagBrace);

  // H-frame steel backing brackets behind glass backboard
  const hBar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.1, 0.08), steelMat);
  hBar.position.set(0, 3.44, BOARD_Z - 0.09);
  hoopAssembly.add(hBar);
  for (const sx of [-0.54, 0.54]) {
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.92, 0.08), steelMat);
    vBar.position.set(sx, 3.44, BOARD_Z - 0.09);
    hoopAssembly.add(vBar);
  }

  // Tempered-Glass Backboard (width 1.88m, height 1.18m, y: 2.86..4.04 at BOARD_Z = -0.36)
  const boardW = 1.88;
  const boardH = 1.18;
  const boardCenterY = 3.45;

  const glassPane = new THREE.Mesh(
    new THREE.BoxGeometry(boardW, boardH, 0.032),
    new THREE.MeshPhysicalMaterial({
      color: 0xe6f4ff,
      roughness: 0.05,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.28,
      reflectivity: 0.95,
      envMapIntensity: 1.8,
      depthWrite: false,
    })
  );
  glassPane.position.set(0, boardCenterY, BOARD_Z - 0.016);
  hoopAssembly.add(glassPane);

  // Crisp painted white outer perimeter + red shooter's square on front of glass
  const boardPaint = new THREE.Mesh(
    new THREE.PlaneGeometry(boardW - 0.02, boardH - 0.02),
    new THREE.MeshBasicMaterial({
      map: makeBackboardOverlayTexture(),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  boardPaint.position.set(0, boardCenterY, BOARD_Z + 0.002);
  hoopAssembly.add(boardPaint);

  // Brushed aluminum outer frame rails around glass backboard
  const alumMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, metalness: 0.86, roughness: 0.22 });
  const fTop = new THREE.Mesh(new THREE.BoxGeometry(boardW + 0.06, 0.045, 0.055), alumMat);
  fTop.position.set(0, boardCenterY + boardH / 2 + 0.015, BOARD_Z - 0.016);
  const fL = new THREE.Mesh(new THREE.BoxGeometry(0.045, boardH + 0.06, 0.055), alumMat);
  fL.position.set(-boardW / 2 - 0.015, boardCenterY, BOARD_Z - 0.016);
  const fR = fL.clone();
  fR.position.x = boardW / 2 + 0.015;
  hoopAssembly.add(fTop, fL, fR);

  // Protective dark navy bottom foam padding along bottom of backboard
  const bottomPad = new THREE.Mesh(new THREE.BoxGeometry(boardW + 0.08, 0.075, 0.08), padBlueMat);
  bottomPad.position.set(0, boardCenterY - boardH / 2 - 0.02, BOARD_Z - 0.016);
  hoopAssembly.add(bottomPad);

  // Red/Amber Mini Shot Clock Box mounted cleanly above backboard
  const scBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.16), steelMat);
  scBox.position.set(0, boardCenterY + boardH / 2 + 0.24, BOARD_Z - 0.06);
  hoopAssembly.add(scBox);
  shotClockMat = new THREE.MeshBasicMaterial({ color: 0xff4526 });
  const scGlowBar = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.2), shotClockMat);
  scGlowBar.position.set(0, boardCenterY + boardH / 2 + 0.24, BOARD_Z + 0.025);
  hoopAssembly.add(scGlowBar);

  // Breakaway Rim + Mounting Plate + Dynamic Braided Nylon Net (pivots slightly on rimShake!)
  rimPivotGroup = new THREE.Group();
  rimPivotGroup.position.set(0, RIM_Y, BOARD_Z + 0.02);
  hoopAssembly.add(rimPivotGroup);

  const rimMat = new THREE.MeshPhysicalMaterial({
    color: 0xff4d12,
    metalness: 0.65,
    roughness: 0.22,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });

  // Mounting flange + spring box connecting backboard to rim
  const flange = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.05), rimMat);
  flange.position.set(0, -0.02, 0.025);
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, -BOARD_Z - RIM_R + 0.04), rimMat);
  neck.position.set(0, -0.01, (-BOARD_Z - RIM_R) * 0.5);
  rimPivotGroup.add(flange, neck);

  // Metallic Orange Rim Torus centered at world (0, RIM_Y, 0) => local z = -BOARD_Z - 0.02
  const rimLocalZ = -BOARD_Z - 0.02;
  const rimTorus = new THREE.Mesh(new THREE.TorusGeometry(RIM_R, 0.016, 16, 40), rimMat);
  rimTorus.rotation.x = Math.PI / 2;
  rimTorus.position.set(0, 0, rimLocalZ);
  rimTorus.castShadow = true;
  rimPivotGroup.add(rimTorus);

  // 12 metallic net hooks under the rim
  const hookGeo = new THREE.TorusGeometry(0.01, 0.003, 6, 10);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const hook = new THREE.Mesh(hookGeo, rimMat);
    hook.position.set(Math.cos(a) * RIM_R, -0.02, rimLocalZ + Math.sin(a) * RIM_R);
    hook.rotation.y = -a;
    rimPivotGroup.add(hook);
  }

  // Animated 3D Braided White Nylon Net (open tapered cylinder with 8 vertical rings for realistic swish ripples!)
  const netHeight = 0.46;
  netGeo = new THREE.CylinderGeometry(RIM_R * 0.96, RIM_R * 0.54, netHeight, 24, 8, true);
  netGeo.translate(0, -netHeight * 0.5 - 0.015, 0);
  netBasePositions = new Float32Array(netGeo.attributes.position.array);

  const netMat = new THREE.MeshStandardMaterial({
    map: makeNetWeaveTexture(),
    transparent: true,
    alphaTest: 0.12,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.02,
  });
  const netMesh = new THREE.Mesh(netGeo, netMat);
  netMesh.position.set(0, 0, rimLocalZ);
  rimPivotGroup.add(netMesh);

  // 3D ON-FIRE Flame Tongues around rim (visible when streak >= 3)
  rimFlameMeshes = [];
  const flameConeGeo = new THREE.ConeGeometry(0.065, 0.24, 10);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const fm = new THREE.Mesh(
      flameConeGeo,
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xf97316 : 0xfde047,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    fm.position.set(Math.cos(a) * RIM_R, 0.1, rimLocalZ + Math.sin(a) * RIM_R);
    fm.visible = false;
    rimPivotGroup.add(fm);
    rimFlameMeshes.push({ mesh: fm, angle: a });
  }
}

buildArenaAndHoop();

// ==================== 3D BALL RACK CART, HELD BALL & AIM ARC ====================

// 3D Metal Shooting Rack Cart standing just beside the active spot!
const ballRackGroup = new THREE.Group();
scene.add(ballRackGroup);
const rackBallMeshes = [];
{
  const rackMetalMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.82, roughness: 0.25 });
  const bar1 = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.38, 10), rackMetalMat);
  bar1.rotation.z = Math.PI / 2;
  bar1.position.set(0, 0.86, -0.09);
  const bar2 = bar1.clone();
  bar2.position.z = 0.09;
  ballRackGroup.add(bar1, bar2);

  for (const lx of [-0.66, 0.66]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.9, 10), rackMetalMat);
    leg.position.set(lx, 0.45, 0);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.36), rackMetalMat);
    foot.position.set(lx, 0.03, 0);
    ballRackGroup.add(leg, foot);
  }

  for (let i = 0; i < 5; i++) {
    const bm = new THREE.Mesh(ballSphereGeo, i === 4 ? moneyBallMat : stdBallMat);
    bm.position.set(-0.52 + i * 0.26, 0.98, 0);
    bm.castShadow = true;
    ballRackGroup.add(bm);
    rackBallMeshes.push(bm);
  }
}

// Held 3D Basketball visible in foreground before shooting
const heldBallGroup = new THREE.Group();
const heldBallMesh = new THREE.Mesh(ballSphereGeo, stdBallMat);
heldBallMesh.castShadow = true;
heldBallGroup.add(heldBallMesh);

const heldFireAura = new THREE.Mesh(
  new THREE.SphereGeometry(BALL_R * 1.38, 18, 14),
  new THREE.MeshBasicMaterial({
    color: 0xff7b1c,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
);
heldFireAura.visible = false;
heldBallGroup.add(heldFireAura);
scene.add(heldBallGroup);

// 3D Live Parabolic Aim Preview Dots + Target Rim Halo
const aimArcDots = [];
const aimDotGeo = new THREE.SphereGeometry(0.028, 10, 8);
const aimDotMat = new THREE.MeshBasicMaterial({
  color: 0xfde047,
  transparent: true,
  opacity: 0.72,
  depthWrite: false,
});
for (let i = 0; i < 18; i++) {
  const m = new THREE.Mesh(aimDotGeo, aimDotMat);
  m.visible = false;
  scene.add(m);
  aimArcDots.push(m);
}

const aimTargetRing = new THREE.Mesh(
  new THREE.RingGeometry(0.11, 0.145, 28),
  new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.7,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
);
aimTargetRing.rotation.x = Math.PI / 2;
aimTargetRing.visible = false;
scene.add(aimTargetRing);

// ==================== OPEN-SOURCE 3D MODEL NORMALIZER & STAGED LOADER ====================

function fitModel(srcScene, targetSize, { groundBottom = true, rotY = 0, castShadow = true } = {}) {
  const wrap = new THREE.Group();
  const inner = srcScene.clone(true);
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
    }
  });
  wrap.add(inner);
  return wrap;
}

const propBank = { chair: null, table: null, bottle: null };
window.__arenaAssets = { stage1: false, stage2: false, hdri: false };

function populateCourtsideProps() {
  while (sceneryGroup.children.length > 0) sceneryGroup.remove(sceneryGroup.children[0]);

  // Courtside wooden team bench chairs (Poly Haven WoodenChair_01) visibly framing BOTH baseline wings!
  if (propBank.chair) {
    for (let i = 0; i < 4; i++) {
      const cR = fitModel(propBank.chair, 0.96, { groundBottom: true, rotY: -0.25, castShadow: false });
      cR.position.set(2.35 + i * 0.88, 0, -4.15);
      sceneryGroup.add(cR);

      const cL = fitModel(propBank.chair, 0.96, { groundBottom: true, rotY: 0.25, castShadow: false });
      cL.position.set(-2.35 - i * 0.88, 0, -4.15);
      sceneryGroup.add(cL);
    }
    // Sideline chairs visible when shooting from corner spots
    for (let i = 0; i < 3; i++) {
      const sR = fitModel(propBank.chair, 0.94, { groundBottom: true, rotY: -Math.PI * 0.5, castShadow: false });
      sR.position.set(6.8, 0, -1.0 + i * 1.15);
      sceneryGroup.add(sR);

      const sL = fitModel(propBank.chair, 0.94, { groundBottom: true, rotY: Math.PI * 0.5, castShadow: false });
      sL.position.set(-6.8, 0, -1.0 + i * 1.15);
      sceneryGroup.add(sL);
    }
  }

  // Courtside scorer's table (Poly Haven WoodenTable_01) + pmndrs water bottles sitting 100% flush on tabletop!
  if (propBank.table) {
    const tblR = fitModel(propBank.table, 1.75, { groundBottom: true, rotY: -0.22, castShadow: false });
    tblR.position.set(3.85, 0, -2.55);
    sceneryGroup.add(tblR);

    const tblL = fitModel(propBank.table, 1.75, { groundBottom: true, rotY: 0.22, castShadow: false });
    tblL.position.set(-3.85, 0, -2.55);
    sceneryGroup.add(tblL);

    if (propBank.bottle) {
      tblR.updateMatrixWorld(true);
      const tableTopY = new THREE.Box3().setFromObject(tblR).max.y - 0.004;
      for (const [bx, bz] of [[3.55, -2.48], [4.12, -2.6], [-3.55, -2.48], [-4.12, -2.6]]) {
        const bot = fitModel(propBank.bottle, 0.26, { groundBottom: true, castShadow: false });
        bot.position.set(bx, tableTopY, bz);
        sceneryGroup.add(bot);
      }
    }
  }
}

async function loadOpenSourceAssets() {
  const loadGltf = (url) => gltfLoader.loadAsync(url).then((g) => g.scene).catch((e) => { console.warn('3D load fail:', url, e); return null; });
  const loadTex = (url, repX, repY, srgb) => texLoader.loadAsync(url).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }).catch(() => null);

  // Fire HDRI in background so slow 1.6MB HDR never blocks court PBR or Stage 2 props (RoomEnvironment already active on Frame 1!)
  new HDRLoader()
    .setCrossOrigin('anonymous')
    .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/gym_entrance_1k.hdr`)
    .then((hdrTex) => {
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = pmrem.fromEquirectangular(hdrTex).texture;
      scene.environmentIntensity = 0.96;
      scene.background = hdrTex;
      scene.backgroundBlurriness = 0.08;
      scene.backgroundIntensity = 0.52;
      window.__arenaAssets.hdri = true;
    })
    .catch(() => {});

  // Stage 1: Court Hardwood PBR Maps (fast hero textures, with 4s safety race so Stage 2 props are never starved!)
  const stage1P = Promise.all([
    loadTex(`${PH_CDN}/Textures/jpg/1k/plank_flooring_04/plank_flooring_04_diff_1k.jpg`, 6, 6, true).then((t) => {
      if (t) { courtWoodMat.map = t; courtWoodMat.color.setHex(0xffe8d0); courtWoodMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/plank_flooring_04/plank_flooring_04_nor_gl_1k.jpg`, 6, 6, false).then((t) => {
      if (t) { courtWoodMat.normalMap = t; courtWoodMat.normalScale.set(0.45, 0.45); courtWoodMat.needsUpdate = true; }
    }),
  ]);
  await Promise.race([stage1P, new Promise((r) => setTimeout(r, 3800))]);

  window.__arenaAssets.stage1 = true;
  if (loadingPill) loadingPill.hidden = true;

  // Stage 2 (after Stage 1 completes): Brick Wall, Apron Laminate & Courtside 3D Props
  await Promise.all([
    stage1P,
    loadTex(`${PH_CDN}/Textures/jpg/1k/laminate_floor_02/laminate_floor_02_diff_1k.jpg`, 12, 12, true).then((t) => {
      if (t) { apronWoodMat.map = t; apronWoodMat.color.setHex(0x886d58); apronWoodMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/brick_wall_001/brick_wall_001_diffuse_1k.jpg`, 10, 4, true).then((t) => {
      if (t) { brickWallMat.map = t; brickWallMat.color.setHex(0xc8a496); brickWallMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/brick_wall_001/brick_wall_001_nor_gl_1k.jpg`, 10, 4, false).then((t) => {
      if (t) { brickWallMat.normalMap = t; brickWallMat.normalScale.set(0.85, 0.85); brickWallMat.needsUpdate = true; }
    }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/WoodenChair_01/WoodenChair_01_1k.gltf`).then((s) => {
      propBank.chair = s; populateCourtsideProps();
    }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/WoodenTable_01/WoodenTable_01_1k.gltf`).then((s) => {
      propBank.table = s; populateCourtsideProps();
    }),
    loadGltf(`${PMNDRS_CDN}/bottle/model.gltf`).then((s) => {
      propBank.bottle = s; populateCourtsideProps();
    }),
  ]);
  window.__arenaAssets.stage2 = true;
}
loadOpenSourceAssets();

// ==================== 3D PARTICLE SYSTEM (SPARKS, SWISH BURST & FIRE TRAIL) ====================

const sparkGeo = new THREE.OctahedronGeometry(0.032, 0);
const firePuffGeo = new THREE.DodecahedronGeometry(0.055, 0);
const particles3d = [];

function spawnParticles(wx, wy, wz, colorHex, count = 14, kind = 'spark') {
  const baseCol = typeof colorHex === 'string' ? new THREE.Color(colorHex) : new THREE.Color(colorHex);
  for (let i = 0; i < count; i++) {
    const isFire = kind === 'fire';
    const mat = new THREE.MeshBasicMaterial({
      color: baseCol,
      transparent: true,
      opacity: isFire ? 0.88 : 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(isFire ? firePuffGeo : sparkGeo, mat);
    mesh.position.set(
      wx + (Math.random() - 0.5) * 0.14,
      wy + (Math.random() - 0.5) * 0.12,
      wz + (Math.random() - 0.5) * 0.14
    );
    const scale = isFire ? (0.7 + Math.random() * 0.9) : (0.65 + Math.random() * 1.1);
    mesh.scale.setScalar(scale);
    scene.add(mesh);

    particles3d.push({
      mesh,
      mat,
      vx: (Math.random() - 0.5) * (isFire ? 0.65 : 2.9),
      vy: (isFire ? 0.5 : 0.6) + Math.random() * (isFire ? 1.1 : 2.6),
      vz: (Math.random() - 0.5) * (isFire ? 0.65 : 2.5),
      life: (isFire ? 0.24 : 0.38) + Math.random() * 0.34,
      maxLife: isFire ? 0.45 : 0.72,
      isFire,
      baseScale: scale,
    });

    if (particles3d.length > 140) {
      const old = particles3d.shift();
      scene.remove(old.mesh);
      old.mat.dispose();
    }
  }
}

// ==================== GAMEPLAY STATE & VOICESTICK SHELL (100% PRESERVED!) ====================

const state = {
  active: false,
  timeLeft: 60.0,
  score: 0,
  made: 0,
  attempts: 0,
  streak: 0,
  bestStreak: 0,
  spotIdx: 0,
  ballInRack: 0, // 0..4 (4 = money ball!)

  camX: 0,
  camZ: 7.4,

  aimOffset: 0, // -1.2..+1.2 horizontal meters at hoop plane
  cradling: false,
  power: 0.25, // 0..1 (sweet spot ~0.68..0.80)
  powerDir: 1,

  balls: [],
  netSwish: 0,
  swishFlash: 0,
  swishIsMoney: false,
  rimShake: 0,
  calloutTimer: 0,

  imuActive: false,
  imuPrimaryDown: false,
  imuPeakUpGyro: 0,
  imuPitch: 0,
  imuRoll: 0,

  keys: { left: false, right: false },
  t: 0,
  lastBoardRedraw: 0,
};

const shell = new VoiceStickGameShell({
  title: '3D 体感定点投篮',
  subtitle: 'ARCADE HOOPS 3D PBR',
  roles: ['racket'],
  accent: '#fb923c',
  controlsHint: 'VoiceStick: Roll微调左右 · 按住语音键持球向上压腕并在最高点松手投篮 | 键鼠: 鼠标/A·D瞄准 · 空格/左键绿区松开投篮',
  onSample: (sample, role, tracker) => {
    state.imuActive = true;
    state.imuRoll = tracker.roll;
    state.imuPitch = tracker.pitch;
    if (!state.active || !startOverlay.hidden) return;

    if (!state.cradling || tracker.gyroMag < 50) {
      const targetAim = Math.max(-0.9, Math.min(0.9, tracker.roll * 1.15));
      state.aimOffset += (targetAim - state.aimOffset) * (state.cradling ? 0.08 : 0.22);
    }

    if (state.imuPrimaryDown && state.cradling) {
      const upFlick = Math.max(
        tracker.gyroMag * 0.85,
        Math.abs(tracker.gyro[0]) * 1.15,
        tracker.linAccel[1] * 260,
        tracker.linMag * 180
      );
      if (upFlick > state.imuPeakUpGyro) state.imuPeakUpGyro = upFlick;
      const flickPower = Math.min(0.96, 0.52 + Math.min(1, Math.max(0, (state.imuPeakUpGyro - 60) / 380)) * 0.38);
      state.power = Math.max(state.power, flickPower);
    }
  },
  onButton: ({ button, action }) => {
    if (!state.active || !startOverlay.hidden) return;
    if (button === 'secondary' && action === 'down') {
      state.aimOffset = 0;
      shell.recenter();
      return;
    }
    if (button === 'primary') {
      if (action === 'down') {
        state.imuPrimaryDown = true;
        if (!state.cradling) {
          state.cradling = true;
          state.imuPeakUpGyro = 0;
          state.power = 0.22;
          shell.sfx.tone({ freq: 280, duration: 0.07, gain: 0.07 });
        }
      } else if (action === 'up') {
        state.imuPrimaryDown = false;
        if (state.cradling) {
          state.cradling = false;
          const rawP = state.imuPeakUpGyro > 55
            ? Math.max(0.54, Math.min(0.94, 0.56 + Math.min(1, (state.imuPeakUpGyro - 60) / 380) * 0.34))
            : Math.max(0.56, state.power);
          shootBall(rawP, state.aimOffset);
        }
      }
    }
  },
});

function showCallout(text, isSwish = false, dur = 1.35) {
  hoopCallout.textContent = text;
  hoopCallout.className = 'hoop-callout' + (isSwish ? ' swish' : '');
  hoopCallout.hidden = false;
  state.calloutTimer = dur;
}

function updateRackUI() {
  rackBallsEl.innerHTML = '';
  for (let i = 0; i < 5; i++) {
    const pip = document.createElement('div');
    pip.className = 'rack-pip' + (i === 4 ? ' money' : '') + (i < state.ballInRack ? ' used' : '');
    rackBallsEl.appendChild(pip);
  }
  hudSpot.textContent = `${state.spotIdx + 1} / ${SPOTS.length}`;
  fireBadge.hidden = state.streak < 3;

  // Sync 3D rack balls visibility
  for (let i = 0; i < 5; i++) {
    rackBallMeshes[i].visible = i >= state.ballInRack;
  }
}

function updateHud() {
  hudScore.textContent = String(state.score);
  hudStreak.textContent = String(state.streak);
  hudTime.textContent = state.timeLeft.toFixed(1);
  hudTime.parentElement.classList.toggle('urgent', state.timeLeft <= 10);
  updateRackUI();
  arenaBoard.redraw(state.score, state.timeLeft, state.streak, state.streak >= 3);
}

function computeShotVelocity(spot, power, aimOffset) {
  const powerDelta = power - 0.74;
  const flightTime = 1.06 + powerDelta * 0.14;
  const distScale = 1 + powerDelta * 0.42;

  const startX = spot.x;
  const startY = 1.82;
  const startZ = spot.z;

  const targetX = aimOffset * 0.78;
  const targetZ = 0 - powerDelta * 1.45;
  const targetY = RIM_Y + 0.08 + powerDelta * 0.85;

  const vx = (targetX - startX) / flightTime;
  const vz = ((targetZ - startZ) * distScale) / flightTime;
  const vy = (targetY - startY + 0.5 * GRAVITY * flightTime * flightTime) / flightTime;
  return { startX, startY, startZ, vx, vy, vz, flightTime };
}

function create3DBallMesh(isMoney, isFire) {
  const group = new THREE.Group();
  const mat = isMoney ? (isFire ? fireMoneyBallMat : moneyBallMat) : (isFire ? fireBallMat : stdBallMat);
  const sphere = new THREE.Mesh(ballSphereGeo, mat);
  sphere.castShadow = true;
  sphere.receiveShadow = true;
  group.add(sphere);

  if (isMoney || isFire) {
    const aura = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R * (isFire ? 1.48 : 1.24), 16, 12),
      new THREE.MeshBasicMaterial({
        color: isFire ? 0xff6b14 : 0xfde047,
        transparent: true,
        opacity: isFire ? 0.34 : 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    group.add(aura);
  }
  scene.add(group);
  return { group, sphere };
}

function dispose3DBallMesh(b) {
  if (!b.meshGroup) return;
  scene.remove(b.meshGroup);
  b.meshGroup.traverse((o) => {
    if (o.isMesh && o.geometry !== ballSphereGeo) {
      o.geometry.dispose();
      if (o.material && o.material !== stdBallMat && o.material !== moneyBallMat && o.material !== fireBallMat && o.material !== fireMoneyBallMat) {
        o.material.dispose();
      }
    }
  });
  b.meshGroup = null;
}

function shootBall(power, aimOffset) {
  const spot = SPOTS[state.spotIdx];
  const isMoney = state.ballInRack === 4;
  const isFire = state.streak >= 3;
  const { startX, startY, startZ, vx, vy, vz } = computeShotVelocity(spot, power, aimOffset);

  const { group, sphere } = create3DBallMesh(isMoney, isFire);
  group.position.set(startX, startY, startZ);

  state.balls.push({
    x: startX,
    y: startY,
    z: startZ,
    vx,
    vy,
    vz,
    prevY: startY,
    spin: 0,
    isMoney,
    isFire,
    touchedRim: false,
    touchedBoard: false,
    scored: false,
    resolved: false,
    age: 0,
    meshGroup: group,
    sphereMesh: sphere,
  });

  state.attempts++;
  state.ballInRack++;
  if (state.ballInRack >= 5) {
    state.ballInRack = 0;
    state.spotIdx = (state.spotIdx + 1) % SPOTS.length;
  }
  updateHud();
  shell.sfx.whoosh(0.95 + power * 0.35);
}

function handleScore(ball) {
  ball.scored = true;
  ball.resolved = true;
  state.made++;
  state.streak++;
  if (state.streak > state.bestStreak) state.bestStreak = state.streak;

  const swish = !ball.touchedRim && !ball.touchedBoard;
  const bank = ball.touchedBoard && !ball.touchedRim;
  const basePts = ball.isMoney ? 4 : 2;
  const fireMult = state.streak >= 3 ? 2 : 1;
  const swishBonus = swish ? 1 : 0;
  const totalPts = basePts * fireMult + swishBonus;

  state.score += totalPts;
  state.netSwish = 1.0;
  state.swishFlash = swish ? 1.0 : 0.65;
  state.swishIsMoney = ball.isMoney;
  updateHud();

  spawnParticles(0, RIM_Y - 0.15, 0, ball.isMoney ? '#fde047' : (state.streak >= 3 ? '#fb923c' : '#34f5a8'), swish ? 26 : 16, 'spark');
  if (state.streak >= 3) {
    spawnParticles(0, RIM_Y - 0.05, 0, '#fb923c', 10, 'fire');
  }

  if (swish) {
    shell.sfx.noise({ duration: 0.22, filterFreq: 2600, q: 1.5, gain: 0.22 });
    shell.sfx.chime(Math.min(11, state.streak + 2));
    showCallout(
      `${ball.isMoney ? '🌈 花球' : '✨'} SWISH 空心入网！+${totalPts}${state.streak >= 3 ? ' 🔥' : ''}`,
      true,
      1.3
    );
  } else if (bank) {
    shell.sfx.chime(4);
    showCallout(`🎯 打板入筐 BANK SHOT! +${totalPts}`, true, 1.25);
  } else {
    shell.sfx.chime(2);
    showCallout(`🏀 命中！+${totalPts}`, false, 1.0);
  }
}

function handleMiss(ball) {
  if (ball.resolved) return;
  ball.resolved = true;
  if (state.streak >= 3) {
    showCallout('💨 连击中断！继续调整弧线！', false, 1.0);
  }
  state.streak = 0;
  updateHud();
}

function endGame() {
  state.active = false;
  state.cradling = false;
  shell.sfx.fanfare();

  let best = 0;
  try { best = Number(localStorage.getItem(BEST_KEY) || 0); } catch {}
  const isNew = state.score > best;
  if (isNew) {
    best = state.score;
    try { localStorage.setItem(BEST_KEY, String(best)); } catch {}
  }

  const pct = state.attempts > 0 ? Math.round((state.made / state.attempts) * 100) : 0;
  overlayTitle.textContent = `⏱️ 时间到！总分 ${state.score} 分`;
  overlayDesc.textContent = isNew ? '🏆 刷新街机投篮最高纪录！手感火热！' : '保持绿色完美弧线与连击火焰，再来冲击更高分！';
  hoopSummary.innerHTML = `命中：<strong>${state.made} / ${state.attempts}</strong> (${pct}%) · 最高连中：<strong>${state.bestStreak}</strong><br/>历史最高分：<strong>${best} 分</strong>`;
  hoopSummary.hidden = false;
  btnStart.textContent = '再来一局 60s 🏀';
  startOverlay.hidden = false;
}

function startGame() {
  shell.sfx.ensure();
  for (const b of state.balls) dispose3DBallMesh(b);

  state.active = true;
  state.timeLeft = 60.0;
  state.score = 0;
  state.made = 0;
  state.attempts = 0;
  state.streak = 0;
  state.bestStreak = 0;
  state.spotIdx = 0;
  state.ballInRack = 0;
  state.balls = [];
  state.swishFlash = 0;
  state.cradling = false;
  state.aimOffset = 0;
  state.power = 0.25;
  state.camX = SPOTS[0].x * 0.72;
  state.camZ = SPOTS[0].z + 1.85;

  hoopHud.hidden = false;
  hoopRack.hidden = false;
  startOverlay.hidden = true;
  hoopSummary.hidden = true;
  updateHud();
  showCallout('🏀 60 秒定点投篮开始！', false, 1.4);
}

btnStart.addEventListener('click', startGame);

// Keyboard & Mouse fallback (100% preserved!)
glCanvas.addEventListener('pointermove', (e) => {
  if (!state.active || state.imuActive) return;
  const norm = (e.clientX - W * 0.5) / (W * 0.35);
  state.aimOffset = Math.max(-0.9, Math.min(0.9, norm * 0.9));
});

glCanvas.addEventListener('pointerdown', () => {
  if (!state.active) return;
  shell.sfx.ensure();
  state.cradling = true;
  state.power = 0.25;
  state.powerDir = 1;
});

window.addEventListener('pointerup', () => {
  if (state.active && state.cradling && !state.imuPrimaryDown) {
    state.cradling = false;
    shootBall(state.power, state.aimOffset);
  }
});

window.addEventListener('keydown', (e) => {
  if (!state.active) return;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = true;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = true;
  if (e.code === 'Space' && !e.repeat) {
    e.preventDefault();
    state.cradling = true;
    state.power = 0.25;
    state.powerDir = 1;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = false;
  if (e.code === 'Space' && state.active && state.cradling && !state.imuPrimaryDown) {
    state.cradling = false;
    shootBall(state.power, state.aimOffset);
  }
});

// ==================== UPDATE PHYSICS & 3D ANIMATIONS ====================

function updateNetAnimation() {
  if (!netGeo || !netBasePositions) return;
  const posAttr = netGeo.attributes.position;
  const arr = posAttr.array;
  const swish = state.netSwish;
  const t = state.t;

  for (let i = 0; i < arr.length; i += 3) {
    const bx = netBasePositions[i];
    const by = netBasePositions[i + 1];
    const bz = netBasePositions[i + 2];
    // Normalized depth along net (0 at rim, 1 at bottom opening)
    const frac = Math.min(1, Math.max(0, -by / 0.46));
    const sway = Math.sin(t * 2.2 + bx * 4) * 0.008 * frac;
    const swishWave = swish > 0.005
      ? Math.sin(swish * Math.PI * 3.5 - frac * 2.4) * swish * 0.14 * frac
      : 0;
    const radialFlare = swish > 0.005
      ? 1 + Math.sin(frac * Math.PI) * swish * 0.45
      : 1;
    const liftY = swish > 0.005 ? Math.abs(swishWave) * 0.42 * frac : 0;

    arr[i] = bx * radialFlare + swishWave + sway;
    arr[i + 1] = by + liftY;
    arr[i + 2] = bz * radialFlare + Math.cos(swish * 14 + frac * 2) * swish * 0.05 * frac;
  }
  posAttr.needsUpdate = true;
}

function update(dt) {
  state.t += dt;
  state.netSwish = Math.max(0, state.netSwish - dt * 2.0);
  state.swishFlash = Math.max(0, state.swishFlash - dt * 1.85);
  state.rimShake = Math.max(0, state.rimShake - dt * 4.5);

  if (state.calloutTimer > 0) {
    state.calloutTimer -= dt;
    if (state.calloutTimer <= 0) hoopCallout.hidden = true;
  }

  // Smooth camera glide to current shooting spot (gentle idle orbit while in menu)
  const spot = SPOTS[state.spotIdx];
  if (state.active) {
    state.camX += (spot.x * 0.78 - state.camX) * Math.min(1, dt * 5.2);
    state.camZ += ((spot.z + 1.85) - state.camZ) * Math.min(1, dt * 5.2);
    camera.position.set(state.camX, 2.08, state.camZ);
    camera.lookAt(state.camX * 0.16, 2.55, -0.35);
  } else {
    const orbit = Math.sin(state.t * 0.32) * 2.4;
    camera.position.set(orbit, 2.28 + Math.sin(state.t * 0.5) * 0.12, 7.6);
    camera.lookAt(0, 2.55, -0.35);
  }

  // Position 3D ball rack cart cleanly in view beside the active shooting spot!
  const rackSide = spot.x <= 0 ? 1 : -1;
  ballRackGroup.position.set(spot.x + rackSide * 1.48, 0, spot.z - 1.55);
  ballRackGroup.lookAt(0, 0, -0.5);

  // Highlight active spot ring on the hardwood floor
  spotMarkerMeshes.forEach((sm, idx) => {
    const isCur = idx === state.spotIdx;
    sm.mat.color.setHex(isCur ? 0xfb923c : 0xe2e8f0);
    sm.mat.opacity = isCur ? 0.65 + Math.sin(state.t * 6) * 0.2 : 0.22;
    sm.mesh.scale.setScalar(isCur ? 1.08 + Math.sin(state.t * 6) * 0.06 : 0.92);
  });

  // Rim spring vibration & ON-FIRE flames
  if (rimPivotGroup) {
    rimPivotGroup.rotation.x = Math.sin(state.t * 58) * state.rimShake * 0.08;
    rimPivotGroup.rotation.z = Math.cos(state.t * 48) * state.rimShake * 0.04;
  }
  const onFire = state.streak >= 3;
  warmRimGlowLight.intensity = (onFire ? 3.2 + Math.sin(state.t * 14) * 0.9 : 0) + state.swishFlash * 5.5;
  warmRimGlowLight.color.setHex(state.swishIsMoney && state.swishFlash > 0.1 ? 0xfde047 : 0xff7a18);
  rimFlameMeshes.forEach((rf, idx) => {
    rf.mesh.visible = onFire;
    if (onFire) {
      const f = 0.8 + Math.sin(state.t * 18 + idx * 1.4) * 0.32;
      rf.mesh.scale.set(0.9, f, 0.9);
      rf.mesh.position.y = 0.06 + f * 0.07;
    }
  });
  if (shotClockMat) {
    shotClockMat.color.setHex(state.timeLeft <= 10 ? 0xff2222 : (onFire ? 0xfb923c : 0xff4d2a));
  }

  updateNetAnimation();

  // Step 3D particles
  for (let i = particles3d.length - 1; i >= 0; i--) {
    const p = particles3d[i];
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.vy -= (p.isFire ? -1.8 : 6.8) * dt;
    p.mesh.rotation.x += dt * 7;
    p.mesh.rotation.y += dt * 6;
    p.life -= dt;
    const alpha = Math.max(0, p.life / p.maxLife);
    p.mat.opacity = alpha * (p.isFire ? 0.85 : 0.95);
    p.mesh.scale.setScalar(p.baseScale * (p.isFire ? (0.4 + alpha * 0.9) : (0.3 + alpha * 0.8)));
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mat.dispose();
      particles3d.splice(i, 1);
    }
  }

  // Update held basketball & live 3D parabolic trajectory preview
  heldBallGroup.visible = state.active;
  if (state.active) {
    const isMoney = state.ballInRack === 4;
    heldBallMesh.material = isMoney ? (onFire ? fireMoneyBallMat : moneyBallMat) : (onFire ? fireBallMat : stdBallMat);
    heldFireAura.visible = onFire;
    const holdLift = state.cradling ? state.power * 0.36 : Math.sin(state.t * 3.5) * 0.025;
    heldBallGroup.position.set(spot.x * 0.86 + state.aimOffset * 0.12, 1.46 + holdLift, spot.z + 0.18);
    heldBallMesh.rotation.x -= dt * 1.4;
    heldBallMesh.rotation.y += dt * 0.8;

    // 3D dotted parabolic preview arc
    const previewPower = state.cradling ? state.power : 0.74;
    const { startX, startY, startZ, vx, vy, vz, flightTime } = computeShotVelocity(spot, previewPower, state.aimOffset);
    const inSweet = state.cradling && state.power >= 0.68 && state.power <= 0.80;
    aimDotMat.color.setHex(inSweet ? 0x34f5a8 : (state.cradling ? 0xfb923c : 0xfde047));
    aimDotMat.opacity = state.cradling ? 0.82 : 0.36;

    for (let i = 0; i < aimArcDots.length; i++) {
      const f = (i + 1) / (aimArcDots.length + 1);
      const tPt = f * flightTime * (state.cradling ? 0.92 : 0.55);
      const dm = aimArcDots[i];
      dm.visible = true;
      dm.position.set(
        startX + vx * tPt,
        startY + vy * tPt - 0.5 * GRAVITY * tPt * tPt,
        startZ + vz * tPt
      );
      dm.scale.setScalar(1.05 - f * 0.45);
    }

    aimTargetRing.visible = true;
    aimTargetRing.position.set(state.aimOffset * 0.78, RIM_Y + 0.02, 0);
    aimTargetRing.material.color.setHex(inSweet ? 0x34f5a8 : 0xfde047);
  } else {
    for (const dm of aimArcDots) dm.visible = false;
    aimTargetRing.visible = false;
  }

  if (!state.active) return;

  // Countdown clock
  state.timeLeft = Math.max(0, state.timeLeft - dt);
  hudTime.textContent = state.timeLeft.toFixed(1);
  hudTime.parentElement.classList.toggle('urgent', state.timeLeft <= 10);
  if (state.t - state.lastBoardRedraw > 0.15) {
    state.lastBoardRedraw = state.t;
    arenaBoard.redraw(state.score, state.timeLeft, state.streak, state.streak >= 3);
  }

  if (state.timeLeft <= 0 && state.balls.every((b) => b.resolved)) {
    endGame();
    return;
  }

  // Keyboard aim
  const dir = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
  if (dir !== 0) {
    state.aimOffset = Math.max(-0.9, Math.min(0.9, state.aimOffset + dir * dt * 1.4));
  }

  // Mouse/Keyboard power oscillator
  if (state.cradling && !state.imuPrimaryDown) {
    state.power += state.powerDir * dt * 1.25;
    if (state.power >= 1) { state.power = 1; state.powerDir = -1; }
    else if (state.power <= 0.2) { state.power = 0.2; state.powerDir = 1; }
  }

  // Step 3D ball physics (100% preserved rim/backboard/swish math!)
  for (let i = state.balls.length - 1; i >= 0; i--) {
    const b = state.balls[i];
    b.age += dt;
    b.prevY = b.y;
    b.vy -= GRAVITY * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.spin += dt * 11;

    if (b.isFire && !b.resolved && Math.random() < dt * 36) {
      spawnParticles(b.x, b.y, b.z, Math.random() < 0.5 ? '#f97316' : '#fde047', 1, 'fire');
    }

    // Backboard collision
    if (b.z - BALL_R < BOARD_Z && b.vz < 0 && Math.abs(b.x) < 0.96 && b.y > 2.82 && b.y < 4.1) {
      b.z = BOARD_Z + BALL_R;
      b.vz = -b.vz * 0.58;
      b.vx *= 0.85;
      b.vy *= 0.85;
      b.touchedBoard = true;
      shell.sfx.hit(0.65);
    }

    // Rim torus collision check
    const radialDist = Math.hypot(b.x, b.z);
    if (Math.abs(b.y - RIM_Y) < BALL_R + 0.04 && Math.abs(radialDist - RIM_R) < BALL_R + 0.025 && !b.scored) {
      const rx = radialDist > 0.001 ? (b.x / radialDist) * RIM_R : RIM_R;
      const rz = radialDist > 0.001 ? (b.z / radialDist) * RIM_R : 0;
      const dx = b.x - rx;
      const dy = b.y - RIM_Y;
      const dz = b.z - rz;
      const d = Math.hypot(dx, dy, dz) || 0.001;
      const minD = BALL_R + 0.02;
      if (d < minD) {
        const nx = dx / d;
        const ny = dy / d;
        const nz = dz / d;
        b.x = rx + nx * minD;
        b.y = RIM_Y + ny * minD;
        b.z = rz + nz * minD;
        const vn = b.vx * nx + b.vy * ny + b.vz * nz;
        if (vn < 0) {
          b.vx -= 1.52 * vn * nx;
          b.vy -= 1.52 * vn * ny;
          b.vz -= 1.52 * vn * nz;
          b.touchedRim = true;
          state.rimShake = 0.8;
          shell.sfx.clang();
        }
      }
    }

    // Score check: crossing downward through hoop cylinder!
    if (!b.scored && b.prevY >= RIM_Y && b.y < RIM_Y && b.vy < 0) {
      if (Math.hypot(b.x, b.z) < RIM_R - BALL_R * 0.15) {
        handleScore(b);
        b.vx *= 0.25;
        b.vz *= 0.25;
      }
    }

    // Floor bounce
    if (b.y < BALL_R) {
      b.y = BALL_R;
      b.vy = -b.vy * 0.55;
      b.vx *= 0.8;
      b.vz *= 0.8;
      if (!b.resolved) handleMiss(b);
      if (Math.abs(b.vy) > 0.8) shell.sfx.hit(0.35);
    }

    // Update 3D ball transform
    if (b.meshGroup) {
      b.meshGroup.position.set(b.x, b.y, b.z);
      b.sphereMesh.rotation.x = -b.spin;
      b.sphereMesh.rotation.z = b.vx * 0.35;
    }

    if (b.age > 3.6 || b.z < -4.5) {
      if (!b.resolved) handleMiss(b);
      dispose3DBallMesh(b);
      state.balls.splice(i, 1);
    }
  }
}

// ==================== 2D TRANSPARENT HUD OVERLAY (SHOT ARC METER) ====================

function renderHudOverlay() {
  hctx.clearRect(0, 0, W, H);
  if (!state.active) return;

  const spot = SPOTS[state.spotIdx];
  const mw = 300;
  const mx = (W - mw) / 2;
  const my = H - 88;

  hctx.save();
  hctx.fillStyle = 'rgba(11, 17, 26, 0.84)';
  hctx.strokeStyle = state.cradling ? '#fb923c' : 'rgba(255,255,255,0.18)';
  hctx.lineWidth = 1.6;
  hctx.beginPath();
  hctx.roundRect(mx - 14, my - 28, mw + 28, 56, 12);
  hctx.fill();
  hctx.stroke();

  hctx.fillStyle = '#ffedd5';
  hctx.font = '700 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  hctx.textAlign = 'center';
  hctx.fillText(
    state.cradling
      ? '绿色区域 = 空心完美弧线！松开出手！'
      : `${spot.name} · 按住语音键向上压腕 / 按住空格投篮`,
    W / 2,
    my - 10
  );

  hctx.fillStyle = 'rgba(255,255,255,0.12)';
  hctx.beginPath();
  hctx.roundRect(mx, my, mw, 16, 8);
  hctx.fill();

  // Sweet-spot green window (0.68..0.80)
  hctx.fillStyle = 'rgba(52, 245, 168, 0.48)';
  hctx.fillRect(mx + mw * 0.68, my, mw * 0.12, 16);

  if (state.cradling) {
    const inSweet = state.power >= 0.68 && state.power <= 0.80;
    hctx.fillStyle = inSweet ? '#34f5a8' : '#fb923c';
    hctx.beginPath();
    hctx.roundRect(mx, my, mw * state.power, 16, 8);
    hctx.fill();
  }
  hctx.restore();
}

// ==================== MAIN RENDER LOOP ====================

let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  renderer.render(scene, camera);
  renderHudOverlay();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
