// 3D 体感乒乓球 (Table Tennis PRO 3D PBR — Three.js 0.187.0)
// Photorealistic championship indoor table tennis arena:
// - Poly Haven CC0 HDRI: billiard_hall_1k.hdr
// - Poly Haven CC0 PBR Textures: plank_flooring_04 (arena floor), fine_grained_wood (paddle blade & handle), wood_plank_wall (arena backdrop)
// - Poly Haven CC0 3D Props: WoodenChair_01 (umpire & courtside seating), WoodenTable_01 (umpire desk) + pmndrs CC0 bottle
// - Pro matte-blue championship ITTF table with crisp white lines, steel undercarriage, taut mesh net & metal clamps
// - Real-time wrist-tilting first-person 3D red/black rubber & laminated wood paddle + opponent 3D AI paddle + 3-star spinning ball with topspin/backspin glow trail!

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

// ---------------------------------------------------------------------------
// Constants & Table Geometry (meters, right-handed 3D space — 100% preserved!)
// Table surface at y = 0, net at z = 0, player at z = +1.37, AI at z = -1.37
// ---------------------------------------------------------------------------
const TABLE_HALF_W = 0.7625;
const TABLE_HALF_L = 1.37;
const TABLE_FLOOR_Y = -0.76;
const NET_H = 0.1525;
const GRAVITY = 9.81;
const BALL_R = 0.025; // crisp readable championship 40+ ball

const DIFFICULTIES = {
  easy: {
    label: '入门新秀',
    aiSpeed: 2.35,
    aiReactZ: -0.15,
    aiError: 0.14,
    aiSpeedMul: 0.86,
    aiSpinChance: 0.25,
    aiMissChance: 0.12,
  },
  normal: {
    label: '俱乐部主力',
    aiSpeed: 3.45,
    aiReactZ: 0.35,
    aiError: 0.075,
    aiSpeedMul: 1.0,
    aiSpinChance: 0.55,
    aiMissChance: 0.04,
  },
  pro: {
    label: '国家队大师',
    aiSpeed: 4.85,
    aiReactZ: 0.85,
    aiError: 0.032,
    aiSpeedMul: 1.15,
    aiSpinChance: 0.82,
    aiMissChance: 0.01,
  },
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// ---------------------------------------------------------------------------
// DOM Refs (100% preserved IDs!)
// ---------------------------------------------------------------------------
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('tt-loading');

const hudScore = document.getElementById('hud-score');
const hudBlade = document.getElementById('hud-blade');
const serveBanner = document.getElementById('serve-banner');
const ptsPlayerEl = document.getElementById('pts-player');
const ptsAiEl = document.getElementById('pts-ai');
const servePlayerDot = document.getElementById('serve-player');
const serveAiDot = document.getElementById('serve-ai');
const hudRally = document.getElementById('hud-rally');
const hudDiffTag = document.getElementById('hud-diff-tag');
const hudSpinMode = document.getElementById('hud-spin-mode');
const bladeThumb = document.getElementById('blade-thumb');

const overlayStart = document.getElementById('overlay-start');
const overlayEnd = document.getElementById('overlay-end');
const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const endBadge = document.getElementById('end-badge');
const endTitle = document.getElementById('end-title');
const endFinalScore = document.getElementById('end-final-score');
const endMaxRally = document.getElementById('end-max-rally');
const endSpinShots = document.getElementById('end-spin-shots');

let W = window.innerWidth;
let H = window.innerHeight;
let DPR = Math.min(window.devicePixelRatio || 1, 2);

// ---------------------------------------------------------------------------
// Three.js PBR Renderer, Scene, Camera & Asset Loaders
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

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0c1424);
scene.fog = new THREE.FogExp2(0x0b1220, 0.036);

const camera = new THREE.PerspectiveCamera(44, W / H, 0.1, 60);
const BASE_CAM_POS = new THREE.Vector3(0, 1.14, 2.94);
const BASE_CAM_LOOK = new THREE.Vector3(0, 0.08, -0.22);
camera.position.copy(BASE_CAM_POS);
camera.lookAt(BASE_CAM_LOOK);
scene.add(camera);

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
// Instant studio IBL reflections on Frame 1 before Poly Haven billiard_hall_1k.hdr finishes streaming!
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.85;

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

function projectToScreen(wx, wy, wz) {
  const v = new THREE.Vector3(wx, wy, wz).project(camera);
  return {
    sx: (v.x * 0.5 + 0.5) * W,
    sy: (-v.y * 0.5 + 0.5) * H,
  };
}

// ---------------------------------------------------------------------------
// Championship Indoor Arena Lighting
// ---------------------------------------------------------------------------
const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x261d18, 0.92);
scene.add(hemiLight);

const overheadKey = new THREE.DirectionalLight(0xfffaf0, 2.35);
overheadKey.position.set(1.6, 5.8, 1.9);
overheadKey.castShadow = true;
overheadKey.shadow.mapSize.set(1024, 1024);
overheadKey.shadow.camera.near = 0.5;
overheadKey.shadow.camera.far = 16;
overheadKey.shadow.camera.left = -2.6;
overheadKey.shadow.camera.right = 2.6;
overheadKey.shadow.camera.top = 2.8;
overheadKey.shadow.camera.bottom = -2.8;
overheadKey.shadow.bias = -0.0005;
scene.add(overheadKey);

const arenaSpotL = new THREE.SpotLight(0xbae6fd, 22, 16, Math.PI * 0.32, 0.55, 1.3);
arenaSpotL.position.set(-2.2, 4.4, -0.5);
arenaSpotL.target.position.set(0, 0, -0.4);
scene.add(arenaSpotL, arenaSpotL.target);

const arenaSpotR = new THREE.SpotLight(0xfff1dc, 20, 16, Math.PI * 0.32, 0.55, 1.3);
arenaSpotR.position.set(2.2, 4.4, 0.8);
arenaSpotR.target.position.set(0, 0, 0.4);
scene.add(arenaSpotR, arenaSpotR.target);

// ---------------------------------------------------------------------------
// Procedural Championship PBR Textures (Tabletop, Net, Barriers, Ball, Rubber)
// ---------------------------------------------------------------------------
function makeTabletopTexture() {
  const w = 1024;
  const h = 1536;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');

  // Pro ITTF matte royal championship blue gradient + anti-glare micro grain
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#0a4a7f');
  gr.addColorStop(0.5, '#0c5a98');
  gr.addColorStop(1, '#0a4c82');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);

  // Fine matte ITTF coating grain
  let seed = 4242;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 12000; i++) {
    g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,18,38,0.03)';
    g.fillRect(rnd() * w, rnd() * h, 2, 2);
  }

  // Crisp 2cm official white perimeter boundary lines
  const border = 22;
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, w, border);
  g.fillRect(0, h - border, w, border);
  g.fillRect(0, 0, border, h);
  g.fillRect(w - border, 0, border, h);

  // Crisp 3mm center white service line
  g.fillStyle = 'rgba(248, 250, 252, 0.92)';
  g.fillRect(w * 0.5 - 4, border, 8, h - border * 2);

  // Subtle center net shadow strip
  g.fillStyle = 'rgba(4, 15, 32, 0.16)';
  g.fillRect(border, h * 0.5 - 6, w - border * 2, 12);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeNetMeshTexture() {
  const w = 1024;
  const h = 160;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.clearRect(0, 0, w, h);

  // Subtle dark translucent woven mesh background
  g.fillStyle = 'rgba(12, 20, 34, 0.24)';
  g.fillRect(0, 22, w, h - 22);

  // Fine taut grid lines
  g.strokeStyle = 'rgba(226, 232, 240, 0.65)';
  g.lineWidth = 1.6;
  const step = 12;
  for (let x = 0; x <= w; x += step) {
    g.beginPath();
    g.moveTo(x, 22);
    g.lineTo(x, h);
    g.stroke();
  }
  for (let y = 22; y <= h; y += step) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w, y);
    g.stroke();
  }

  // Crisp white woven cotton top tape (15mm)
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, w, 22);
  g.fillStyle = 'rgba(148, 163, 184, 0.45)';
  g.fillRect(0, 20, w, 3);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeBarrierBannerTexture() {
  const w = 1024;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');

  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#0f2342');
  gr.addColorStop(1, '#091529');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);

  // Top cyan & coral accent bands
  g.fillStyle = '#38bdf8';
  g.fillRect(0, 0, w, 14);
  g.fillStyle = '#e11d48';
  g.fillRect(0, h - 10, w, 10);

  // Subtle geometric chevron backdrop
  g.fillStyle = 'rgba(56, 189, 248, 0.08)';
  for (let x = 0; x < w; x += 128) {
    g.beginPath();
    g.moveTo(x, 14);
    g.lineTo(x + 48, 14);
    g.lineTo(x + 16, h - 10);
    g.lineTo(x - 32, h - 10);
    g.closePath();
    g.fill();
  }

  g.fillStyle = '#e0f2fe';
  g.font = '900 54px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('VOICESTICK OPEN  ·  PRO SERIES', w * 0.5, h * 0.52);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makePingPongBallTexture() {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');

  g.fillStyle = '#fdfcf9';
  g.fillRect(0, 0, w, h);

  // Official 3-star ITTF championship stamp so spin rotation is visually unmistakable!
  g.fillStyle = '#0f172a';
  g.font = '900 32px sans-serif';
  g.textAlign = 'center';
  g.fillText('★★★', w * 0.5, h * 0.44);
  g.fillStyle = '#e11d48';
  g.font = '800 22px sans-serif';
  g.fillText('40+ PRO', w * 0.5, h * 0.62);

  // Subtle equatorial seam line
  g.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, h * 0.5);
  g.lineTo(w, h * 0.5);
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeArenaWallScoreboard() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  function redraw(pScore, aScore, rally) {
    g.fillStyle = '#070e1c';
    g.fillRect(0, 0, 512, 160);
    g.strokeStyle = '#38bdf8';
    g.lineWidth = 5;
    g.strokeRect(4, 4, 504, 152);

    g.font = '800 20px sans-serif';
    g.textAlign = 'center';
    g.fillStyle = '#38bdf8';
    g.fillText('YOU', 110, 38);
    g.fillStyle = '#fde047';
    g.fillText(`RALLY ${rally}`, 256, 40);
    g.fillStyle = '#fb7185';
    g.fillText('AI PRO', 402, 38);

    g.font = '900 76px monospace';
    g.fillStyle = '#e0f2fe';
    g.fillText(String(pScore).padStart(2, '0'), 110, 118);
    g.fillStyle = '#64748b';
    g.fillText(':', 256, 112);
    g.fillStyle = '#ffe4e6';
    g.fillText(String(aScore).padStart(2, '0'), 402, 118);

    tex.needsUpdate = true;
  }
  redraw(0, 0, 0);
  return { tex, redraw };
}

// ---------------------------------------------------------------------------
// Build 3D Championship Arena, Matte-Blue Table, Net & Sculpted 3D Paddles
// ---------------------------------------------------------------------------
const arenaFloorWoodMat = new THREE.MeshPhysicalMaterial({
  color: 0xc29568,
  roughness: 0.36,
  metalness: 0.04,
  clearcoat: 0.48,
  clearcoatRoughness: 0.22,
});
const paddleWoodMat = new THREE.MeshStandardMaterial({
  color: 0xd19a66,
  roughness: 0.45,
  metalness: 0.04,
});
const arenaWallWoodMat = new THREE.MeshStandardMaterial({
  color: 0x3b2c25,
  roughness: 0.78,
  metalness: 0.06,
});

const wallScoreboard = makeArenaWallScoreboard();
const sceneryGroup = new THREE.Group();
scene.add(sceneryGroup);

let netMeshObj = null;
let netVibration = 0;

function buildArenaAndTable() {
  // 1) Main Polished Hardwood Arena Floor at y = TABLE_FLOOR_Y (-0.76)
  const woodFloor = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), arenaFloorWoodMat);
  woodFloor.rotation.x = -Math.PI / 2;
  woodFloor.position.set(0, TABLE_FLOOR_Y, 0);
  woodFloor.receiveShadow = true;
  scene.add(woodFloor);

  // Championship ITTF Burgundy/Crimson Match Court Mat centered under table (leaving gleaming hardwood floor visible along wings!)
  const courtMatGeo = new THREE.PlaneGeometry(4.1, 6.2);
  const courtMat = new THREE.Mesh(
    courtMatGeo,
    new THREE.MeshStandardMaterial({
      color: 0x6f1d2f,
      roughness: 0.62,
      metalness: 0.04,
    })
  );
  courtMat.rotation.x = -Math.PI / 2;
  courtMat.position.set(0, TABLE_FLOOR_Y + 0.004, 0);
  courtMat.receiveShadow = true;
  scene.add(courtMat);

  // Crisp White Court Mat Border Frame
  const borderMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
  const bw = 4.1, bl = 6.2, t = 0.04;
  for (const [w, l, x, z] of [
    [bw, t, 0, -bl / 2], [bw, t, 0, bl / 2],
    [t, bl, -bw / 2, 0], [t, bl, bw / 2, 0],
  ]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, l), borderMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(x, TABLE_FLOOR_Y + 0.007, z);
    scene.add(strip);
  }

  // 2) Championship Surround Barriers enclosing the court
  const barrierTex = makeBarrierBannerTexture();
  const barrierMat = new THREE.MeshStandardMaterial({ map: barrierTex, roughness: 0.55, metalness: 0.1 });
  const barrierFrameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.35 });

  function addBarrier(x, z, len, rotY) {
    const g = new THREE.Group();
    const panel = new THREE.Mesh(new THREE.BoxGeometry(len, 0.72, 0.05), barrierMat);
    panel.position.y = 0.36;
    panel.receiveShadow = true;
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(len + 0.04, 0.04, 0.07), barrierFrameMat);
    topBar.position.y = 0.72;
    g.add(panel, topBar);
    g.position.set(x, TABLE_FLOOR_Y, z);
    g.rotation.y = rotY;
    scene.add(g);
  }
  // Rear barriers behind AI
  addBarrier(-1.75, -3.75, 2.5, 0);
  addBarrier(0.85, -3.75, 2.5, 0);
  addBarrier(2.6, -3.75, 1.0, 0);
  // Left & Right side barriers
  addBarrier(-2.95, -2.0, 2.6, Math.PI / 2);
  addBarrier(-2.95, 0.85, 2.6, Math.PI / 2);
  addBarrier(2.95, -2.0, 2.6, -Math.PI / 2);
  addBarrier(2.95, 0.85, 2.6, -Math.PI / 2);

  // Indoor Hall Backdrop Walls & Acoustic Wood Slats
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(24, 9), arenaWallWoodMat);
  backWall.position.set(0, 3.6, -7.2);
  scene.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(18, 9), arenaWallWoodMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-8.5, 3.6, 0);
  scene.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(18, 9), arenaWallWoodMat);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(8.5, 3.6, 0);
  scene.add(rightWall);

  // Elevated Spectator Stand Steps in background (warm stadium lighting)
  const standMat = new THREE.MeshStandardMaterial({ color: 0x1d2b45, roughness: 0.72, metalness: 0.12 });
  for (let row = 0; row < 4; row++) {
    const tier = new THREE.Mesh(new THREE.BoxGeometry(15, 0.42, 0.85), standMat);
    tier.position.set(0, TABLE_FLOOR_Y + 0.25 + row * 0.48, -4.6 - row * 0.65);
    scene.add(tier);
  }

  // Suspended Championship Wall Scoreboard positioned cleanly to upper-left above rear barrier (never clipped by topbar or HUD!)
  const sbGroup = new THREE.Group();
  sbGroup.position.set(-2.35, 0.62, -5.2);
  sbGroup.rotation.y = 0.22;
  const sbBox = new THREE.Mesh(
    new THREE.BoxGeometry(2.15, 0.72, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.72, roughness: 0.28 })
  );
  const sbScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(2.02, 0.62),
    new THREE.MeshBasicMaterial({ map: wallScoreboard.tex })
  );
  sbScreen.position.z = 0.08;
  sbGroup.add(sbBox, sbScreen);
  scene.add(sbGroup);

  // Overhead Championship Light Truss & Glowing Linear LED Spotlights visible at top of arena!
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x263449, metalness: 0.8, roughness: 0.28 });
  const glowTubeMat = new THREE.MeshBasicMaterial({ color: 0xf8fcff });
  for (const lz of [-3.2, -0.8, 1.6]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.1, 0.12), trussMat);
    bar.position.set(0, 2.72, lz);
    scene.add(bar);
    for (const lx of [-2.4, 0, 2.4]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.09, 0.22), trussMat);
      box.position.set(lx, 2.62, lz);
      const lens = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.16), glowTubeMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(lx, 2.57, lz);
      scene.add(box, lens);
    }
  }

  // 3) PRO MATTE-BLUE CHAMPIONSHIP TABLE (ITTF regulation surface at y = 0!)
  const tableGroup = new THREE.Group();
  scene.add(tableGroup);

  const topTex = makeTabletopTexture();
  const sideApronMat = new THREE.MeshStandardMaterial({ color: 0x0c1e36, roughness: 0.42, metalness: 0.45 });
  const topSurfaceMat = new THREE.MeshPhysicalMaterial({
    map: topTex,
    roughness: 0.4,
    metalness: 0.04,
    clearcoat: 0.18,
    clearcoatRoughness: 0.35,
  });

  // 28mm heavy ITTF tournament tabletop (top face sits at exact y = 0)
  const tabletop = new THREE.Mesh(
    new THREE.BoxGeometry(TABLE_HALF_W * 2, 0.028, TABLE_HALF_L * 2),
    [sideApronMat, sideApronMat, topSurfaceMat, sideApronMat, sideApronMat, sideApronMat]
  );
  tabletop.position.set(0, -0.014, 0);
  tabletop.castShadow = true;
  tabletop.receiveShadow = true;
  tableGroup.add(tabletop);

  // Recessed steel structural skirt apron beneath tabletop
  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(TABLE_HALF_W * 1.92, 0.055, TABLE_HALF_L * 1.94),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.68, roughness: 0.35 })
  );
  apron.position.set(0, -0.055, 0);
  apron.castShadow = true;
  tableGroup.add(apron);

  // Glowing cyan tournament logo trim bar on front & side aprons
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.35, roughness: 0.3 });
  const frontTrim = new THREE.Mesh(new THREE.BoxGeometry(TABLE_HALF_W * 1.6, 0.014, 0.01), trimMat);
  frontTrim.position.set(0, -0.055, TABLE_HALF_L * 0.97 + 0.005);
  tableGroup.add(frontTrim);

  // Heavy Tournament Undercarriage Legs, Diagonal Braces & Casters
  const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.78, roughness: 0.28 });
  const legH = Math.abs(TABLE_FLOOR_Y) - 0.06;
  for (const [lx, lz] of [
    [-TABLE_HALF_W * 0.82, -TABLE_HALF_L * 0.72],
    [TABLE_HALF_W * 0.82, -TABLE_HALF_L * 0.72],
    [-TABLE_HALF_W * 0.82, TABLE_HALF_L * 0.72],
    [TABLE_HALF_W * 0.82, TABLE_HALF_L * 0.72],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, legH, 0.055), legMat);
    leg.position.set(lx, TABLE_FLOOR_Y + legH * 0.5, lz);
    leg.castShadow = true;
    tableGroup.add(leg);
  }
  // Center undercarriage wheel carriage
  const centerBridge = new THREE.Mesh(new THREE.BoxGeometry(TABLE_HALF_W * 1.66, 0.05, 0.05), legMat);
  centerBridge.position.set(0, TABLE_FLOOR_Y + 0.26, -TABLE_HALF_L * 0.72);
  const centerBridge2 = centerBridge.clone();
  centerBridge2.position.z = TABLE_HALF_L * 0.72;
  const spineBar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, TABLE_HALF_L * 1.44), legMat);
  spineBar.position.set(0, TABLE_FLOOR_Y + 0.26, 0);
  tableGroup.add(centerBridge, centerBridge2, spineBar);

  // 4) TAUT CHAMPIONSHIP MESH NET & CLAMP POSTS (z = 0, y = 0..NET_H)
  const netW = (TABLE_HALF_W + 0.125) * 2;
  const netMat = new THREE.MeshStandardMaterial({
    map: makeNetMeshTexture(),
    transparent: true,
    side: THREE.DoubleSide,
    roughness: 0.75,
    metalness: 0.05,
    depthWrite: false,
  });
  netMeshObj = new THREE.Mesh(new THREE.PlaneGeometry(netW, NET_H, 16, 1), netMat);
  netMeshObj.position.set(0, NET_H * 0.5, 0);
  tableGroup.add(netMeshObj);

  const clampMetal = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.22 });
  for (const side of [-1, 1]) {
    const px = side * (TABLE_HALF_W + 0.12);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, NET_H + 0.03, 12), clampMetal);
    post.position.set(px, NET_H * 0.5, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.032), clampMetal);
    arm.position.set(side * (TABLE_HALF_W + 0.06), -0.01, 0);
    const clampGrip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.065, 0.045), legMat);
    clampGrip.position.set(side * (TABLE_HALF_W + 0.01), -0.025, 0);
    tableGroup.add(post, arm, clampGrip);
  }
}

buildArenaAndTable();

// ---------------------------------------------------------------------------
// Sculpted 3D Table Tennis Paddle (ITTF Laminated Wood Blade + Red/Black Rubber + FL Handle)
// ---------------------------------------------------------------------------
function create3DPaddle(isPlayer) {
  const root = new THREE.Group();

  // ITTF teardrop blade outline centered around (0, 0) in XY plane (blade radius ~0.082m)
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.022, -0.078);
  bladeShape.bezierCurveTo(-0.072, -0.072, -0.086, -0.024, -0.082, 0.026);
  bladeShape.bezierCurveTo(-0.078, 0.074, -0.042, 0.098, 0, 0.098);
  bladeShape.bezierCurveTo(0.042, 0.098, 0.078, 0.074, 0.082, 0.026);
  bladeShape.bezierCurveTo(0.086, -0.024, 0.072, -0.072, 0.022, -0.078);
  bladeShape.closePath();

  // 1) Multi-ply Laminated Wood Core Blade
  const coreGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.0015,
    bevelSize: 0.0012,
    bevelSegments: 2,
    curveSegments: 24,
  });
  coreGeo.translate(0, 0, -0.004);
  const coreMesh = new THREE.Mesh(coreGeo, paddleWoodMat);
  coreMesh.castShadow = true;
  root.add(coreMesh);

  // 2) Crimson Red ITTF Rubber Sheet (+Z face for AI, -Z face facing table for Player!)
  const rubberGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.0032,
    bevelEnabled: true,
    bevelThickness: 0.0008,
    bevelSize: 0.0005,
    bevelSegments: 1,
    curveSegments: 24,
  });
  const redRubberMat = new THREE.MeshPhysicalMaterial({
    color: 0xdc2626,
    roughness: 0.34,
    metalness: 0.04,
    clearcoat: 0.28,
    clearcoatRoughness: 0.38,
    transparent: isPlayer,
    opacity: isPlayer ? 0.88 : 1.0,
  });
  const blackRubberMat = new THREE.MeshPhysicalMaterial({
    color: 0x161b24,
    roughness: 0.36,
    metalness: 0.08,
    clearcoat: 0.25,
    clearcoatRoughness: 0.4,
    transparent: isPlayer,
    opacity: isPlayer ? 0.84 : 1.0,
  });

  // Both paddles show vibrant Crimson Red rubber toward the camera & Carbon-Black rubber on the opposite face!
  // (AI paddle is rotated Math.PI around Y, so its local -Z faces the camera!)
  const frontSheet = new THREE.Mesh(rubberGeo, isPlayer ? redRubberMat : blackRubberMat);
  frontSheet.position.z = 0.0042;
  const backSheet = new THREE.Mesh(rubberGeo, isPlayer ? blackRubberMat : redRubberMat);
  backSheet.position.z = -0.0074;
  root.add(frontSheet, backSheet);

  // 3) Sculpted Flared (FL) Ergonomic Wood Handle extending downward (-Y)
  const handlePts = [
    new THREE.Vector2(0.017, -0.175),
    new THREE.Vector2(0.016, -0.16),
    new THREE.Vector2(0.013, -0.125),
    new THREE.Vector2(0.0135, -0.095),
    new THREE.Vector2(0.016, -0.072),
  ];
  const handleGeo = new THREE.LatheGeometry(handlePts, 18);
  handleGeo.scale(1.12, 1.0, 0.72);
  const handleMesh = new THREE.Mesh(handleGeo, paddleWoodMat);
  handleMesh.castShadow = true;
  root.add(handleMesh);

  // Inlaid dark-blue / crimson wood handle accent stripes
  const stripeMat = new THREE.MeshStandardMaterial({
    color: isPlayer ? 0x0284c7 : 0xbe123c,
    roughness: 0.35,
    metalness: 0.15,
  });
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.092, 0.022), stripeMat);
  stripe.position.set(0, -0.124, 0);
  root.add(stripe);

  // Subtle metallic edge ring glow for player blade tilt feedback (orange=topspin, purple=chop, cyan=flat)
  let auraRing = null;
  if (isPlayer) {
    const ringGeo = new THREE.RingGeometry(0.088, 0.096, 36);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    auraRing = new THREE.Mesh(ringGeo, ringMat);
    auraRing.position.set(0, 0.01, 0.009);
    root.add(auraRing);
  }

  scene.add(root);
  return { root, auraRing };
}

const playerPaddle3D = create3DPaddle(true);
const aiPaddle3D = create3DPaddle(false);

// ---------------------------------------------------------------------------
// Spinning 3D Ping-Pong Ball, Table Shadow Disc, Glowing Spin Trail & FX
// ---------------------------------------------------------------------------
const ballMesh = new THREE.Mesh(
  new THREE.SphereGeometry(BALL_R, 28, 22),
  new THREE.MeshPhysicalMaterial({
    map: makePingPongBallTexture(),
    roughness: 0.28,
    metalness: 0.02,
    clearcoat: 0.45,
    clearcoatRoughness: 0.2,
  })
);
ballMesh.castShadow = true;
scene.add(ballMesh);

// Subtle emissive spin halo around fast-spinning ball
const ballSpinHaloMat = new THREE.MeshBasicMaterial({
  color: 0x7dd3fc,
  transparent: true,
  opacity: 0.0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const ballSpinHalo = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * 1.65, 16, 12), ballSpinHaloMat);
ballMesh.add(ballSpinHalo);

// Grounded shadow ellipse directly below ball on tabletop
const ballShadowMat = new THREE.MeshBasicMaterial({
  color: 0x020612,
  transparent: true,
  opacity: 0.48,
  depthWrite: false,
});
const ballShadowMesh = new THREE.Mesh(new THREE.CircleGeometry(BALL_R * 1.35, 20), ballShadowMat);
ballShadowMesh.rotation.x = -Math.PI / 2;
ballShadowMesh.position.y = 0.002;
scene.add(ballShadowMesh);

// 3D Glowing Spin Trail Pool (22 smooth spheres tapering along ball.trail)
const trailMeshes = [];
const trailGeo = new THREE.SphereGeometry(BALL_R * 0.75, 10, 8);
for (let i = 0; i < 22; i++) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const m = new THREE.Mesh(trailGeo, mat);
  m.visible = false;
  scene.add(m);
  trailMeshes.push({ mesh: m, mat });
}

// 3D Table Bounce Ripples & 3D Impact Spark Particles
const rippleGeo = new THREE.RingGeometry(0.035, 0.052, 28);
rippleGeo.rotateX(-Math.PI / 2);
const sparkGeo = new THREE.OctahedronGeometry(0.014, 0);
const ripples3d = [];
const particles3d = [];

// ---------------------------------------------------------------------------
// Open-Source 3D Model Normalizer & Staged Loader
// ---------------------------------------------------------------------------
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

const propBank = { chair: null, table: null, bottle: null };
window.__arenaAssets = { stage1: false, stage2: false, hdri: false };

function populateArenaProps() {
  while (sceneryGroup.children.length > 0) sceneryGroup.remove(sceneryGroup.children[0]);

  // Umpire table & chair on the right mid-court sideline + coach seating on left sideline (framed cleanly inside view!)
  if (propBank.table) {
    const umpTable = fitModel(propBank.table, 1.12, { groundBottom: true, rotY: Math.PI / 2, castShadow: false });
    umpTable.position.set(1.92, TABLE_FLOOR_Y, -0.35);
    sceneryGroup.add(umpTable);

    if (propBank.bottle) {
      umpTable.updateMatrixWorld(true);
      const topY = new THREE.Box3().setFromObject(umpTable).max.y - 0.003;
      const b1 = fitModel(propBank.bottle, 0.22, { groundBottom: true, castShadow: false });
      b1.position.set(1.88, topY, -0.52);
      sceneryGroup.add(b1);
    }
  }
  if (propBank.chair) {
    // Umpire chair right behind umpire table
    const umpChair = fitModel(propBank.chair, 0.88, { groundBottom: true, rotY: -Math.PI / 2, castShadow: false });
    umpChair.position.set(2.38, TABLE_FLOOR_Y, -0.35);
    sceneryGroup.add(umpChair);

    // Courtside coach chairs along left wing (clearly visible!)
    for (const cz of [-1.45, -0.35]) {
      const ch = fitModel(propBank.chair, 0.86, { groundBottom: true, rotY: Math.PI / 2, castShadow: false });
      ch.position.set(-2.12, TABLE_FLOOR_Y, cz);
      sceneryGroup.add(ch);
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

  // Fire HDRI in background so 1.6MB HDR never blocks Stage 1 textures or Stage 2 props!
  new HDRLoader()
    .setCrossOrigin('anonymous')
    .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/billiard_hall_1k.hdr`)
    .then((hdrTex) => {
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = pmrem.fromEquirectangular(hdrTex).texture;
      scene.environmentIntensity = 1.0;
      scene.background = hdrTex;
      scene.backgroundBlurriness = 0.08;
      scene.backgroundIntensity = 0.45;
      window.__arenaAssets.hdri = true;
    })
    .catch(() => {});

  // Stage 1: Hardwood Floor & Paddle Wood PBR (with 3.8s safety race so Stage 2 props are never starved!)
  const stage1P = Promise.all([
    loadTex(`${PH_CDN}/Textures/jpg/1k/plank_flooring_04/plank_flooring_04_diff_1k.jpg`, 8, 8, true).then((t) => {
      if (t) { arenaFloorWoodMat.map = t; arenaFloorWoodMat.color.setHex(0xebd4be); arenaFloorWoodMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/plank_flooring_04/plank_flooring_04_nor_gl_1k.jpg`, 8, 8, false).then((t) => {
      if (t) { arenaFloorWoodMat.normalMap = t; arenaFloorWoodMat.normalScale.set(0.45, 0.45); arenaFloorWoodMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/fine_grained_wood/fine_grained_wood_col_1k.jpg`, 2, 2, true).then((t) => {
      if (t) { paddleWoodMat.map = t; paddleWoodMat.color.setHex(0xffe7ce); paddleWoodMat.needsUpdate = true; }
    }),
  ]);
  await Promise.race([stage1P, new Promise((r) => setTimeout(r, 3800))]);

  window.__arenaAssets.stage1 = true;
  if (loadingPill) loadingPill.hidden = true;

  // Stage 2: Arena Walls & Umpire/Courtside 3D Props
  await Promise.all([
    stage1P,
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_plank_wall/wood_plank_wall_diff_1k.jpg`, 6, 3, true).then((t) => {
      if (t) { arenaWallWoodMat.map = t; arenaWallWoodMat.color.setHex(0x9a8272); arenaWallWoodMat.needsUpdate = true; }
    }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/WoodenChair_01/WoodenChair_01_1k.gltf`).then((s) => {
      propBank.chair = s; populateArenaProps();
    }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/WoodenTable_01/WoodenTable_01_1k.gltf`).then((s) => {
      propBank.table = s; populateArenaProps();
    }),
    loadGltf(`${PMNDRS_CDN}/bottle/model.gltf`).then((s) => {
      propBank.bottle = s; populateArenaProps();
    }),
  ]);
  window.__arenaAssets.stage2 = true;
}
loadOpenSourceAssets();

// ---------------------------------------------------------------------------
// Game State (100% preserved logic & physics!)
// ---------------------------------------------------------------------------
const state = {
  phase: 'menu', // 'menu' | 'serve_player' | 'serve_ai' | 'rally' | 'point_pause' | 'ended'
  diffKey: 'normal',
  playerScore: 0,
  aiScore: 0,
  server: 'player',
  rallyCount: 0,
  maxRally: 0,
  spinShots: 0,
  pauseTimer: 0,
  aiServeTimer: 0,

  paddle: {
    x: 0,
    y: 0.22,
    z: 1.48,
    targetX: 0,
    pitch: 0,
    roll: 0,
    swingAnim: 0,
    swingDir: 1,
    hitCooldown: 0,
  },

  ai: {
    x: 0,
    y: 0.22,
    z: -1.46,
    swingAnim: 0,
    targetX: 0,
    aimOffset: 0,
  },

  ball: {
    active: false,
    x: 0,
    y: 0.35,
    z: 1.22,
    vx: 0,
    vy: 0,
    vz: 0,
    spinTop: 0,
    spinSide: 0,
    lastHitter: null,
    bouncedPlayer: false,
    bouncedAi: false,
    trail: [],
    color: '#ffffff',
  },

  popups: [],
  shake: 0,

  imuActive: false,
  imuSwingCooldown: 0,
  mouseNormX: 0,
  mouseNormY: 0,
  spinOverride: null,
  keysDown: new Set(),
};

// ---------------------------------------------------------------------------
// VoiceStick GameShell Integration (100% preserved!)
// ---------------------------------------------------------------------------
const shell = new VoiceStickGameShell({
  title: '3D 体感乒乓球',
  subtitle: 'TABLE TENNIS PRO 3D',
  roles: ['racket'],
  accent: '#38bdf8',
  controlsHint: 'StickS3 手腕 Roll 移拍 · Pitch 控上旋/削球 · 快甩击球 | 鼠标移拍 · 点击/Space 击球 · Q 弧圈 · E 削球',
  onSample: (_sample, _role, tracker) => {
    if (shell.calibOpen) return;
    state.imuActive = true;
    state.paddle.targetX = clamp(tracker.roll * 1.42, -1.04, 1.04);
    state.paddle.roll = clamp(tracker.roll, -1, 1);
    state.paddle.pitch = lerp(state.paddle.pitch, clamp(tracker.pitch * 1.25, -1, 1), 0.25);

    if (state.phase === 'menu' || state.phase === 'ended') return;

    const now = performance.now();
    if (tracker.gyroMag > 175 && now > state.imuSwingCooldown) {
      state.imuSwingCooldown = now + 180;
      const power = clamp((tracker.gyroMag - 140) / 460, 0.42, 1.25);
      const extraSpin = clamp(tracker.gyro[0] / 520, -0.45, 0.45);
      attemptPlayerStrike(power, extraSpin);
    }
  },
  onButton: ({ button, action }) => {
    if (action !== 'down') return;
    if (button === 'primary') {
      if (state.phase === 'menu' || state.phase === 'ended') {
        startMatch();
      } else if (state.phase === 'serve_player') {
        attemptPlayerStrike(0.72, 0);
      } else if (state.phase === 'rally') {
        attemptPlayerStrike(0.85, 0);
      }
    } else if (button === 'secondary') {
      state.paddle.targetX = 0;
      state.paddle.pitch = -0.35;
      if (state.phase === 'rally') {
        attemptPlayerStrike(0.68, -0.45);
      } else {
        shell.recenter();
      }
    }
  },
  onRecenter: () => {
    state.paddle.targetX = 0;
    state.paddle.pitch = 0;
  },
});

// ---------------------------------------------------------------------------
// UI Wiring
// ---------------------------------------------------------------------------
function setDiff(diffKey) {
  if (!DIFFICULTIES[diffKey]) return;
  state.diffKey = diffKey;
  document.querySelectorAll('#diff-selector .vs-chip, #end-diff-selector .vs-chip').forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.diff === diffKey);
  });
}

document.querySelectorAll('#diff-selector .vs-chip, #end-diff-selector .vs-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    shell.sfx.tone({ freq: 580, duration: 0.06, gain: 0.1 });
    setDiff(chip.dataset.diff);
  });
});

btnStart.addEventListener('click', () => startMatch());
btnReplay.addEventListener('click', () => startMatch());

function startMatch() {
  shell.sfx.ensure();
  shell.sfx.chime(2);

  state.playerScore = 0;
  state.aiScore = 0;
  state.server = 'player';
  state.rallyCount = 0;
  state.maxRally = 0;
  state.spinShots = 0;
  state.popups = [];
  state.shake = 0;

  overlayStart.hidden = true;
  overlayEnd.hidden = true;
  hudScore.hidden = false;
  hudBlade.hidden = false;
  hudDiffTag.textContent = DIFFICULTIES[state.diffKey].label;

  prepareServe();
  updateHud();
}

function prepareServe() {
  const totalPts = state.playerScore + state.aiScore;
  if (state.playerScore >= 10 && state.aiScore >= 10) {
    state.server = totalPts % 2 === 0 ? 'player' : 'ai';
  } else {
    state.server = Math.floor(totalPts / 2) % 2 === 0 ? 'player' : 'ai';
  }

  state.rallyCount = 0;
  state.ball.trail = [];
  state.ball.bouncedPlayer = false;
  state.ball.bouncedAi = false;
  state.ball.spinTop = 0;
  state.ball.spinSide = 0;
  state.ball.color = '#7dd3fc';

  if (state.server === 'player') {
    state.phase = 'serve_player';
    state.ball.active = false;
    state.ball.x = clamp(state.paddle.x, -0.5, 0.5);
    state.ball.y = 0.28;
    state.ball.z = 1.25;
    serveBanner.hidden = false;
  } else {
    state.phase = 'serve_ai';
    state.ball.active = false;
    state.ball.x = (Math.random() - 0.5) * 0.7;
    state.ball.y = 0.30;
    state.ball.z = -1.25;
    state.aiServeTimer = 0.85;
    serveBanner.hidden = true;
  }
  updateHud();
}

function updateHud() {
  ptsPlayerEl.textContent = String(state.playerScore);
  ptsAiEl.textContent = String(state.aiScore);
  servePlayerDot.hidden = state.server !== 'player';
  serveAiDot.hidden = state.server !== 'ai';

  const isDeuce = state.playerScore >= 10 && state.aiScore >= 10;
  hudRally.textContent = isDeuce ? `DEUCE · ${state.rallyCount}拍` : `RALLY ${state.rallyCount}`;

  const pitch = getEffectivePitch();
  const pct = clamp(50 + pitch * 46, 6, 94);
  bladeThumb.style.left = `${pct.toFixed(1)}%`;

  hudSpinMode.classList.remove('topspin', 'chop');
  if (pitch > 0.24) {
    hudSpinMode.textContent = '🔥 上旋弧圈 TOPSPIN';
    hudSpinMode.classList.add('topspin');
  } else if (pitch < -0.24) {
    hudSpinMode.textContent = '❄️ 下旋削球 CHOP';
    hudSpinMode.classList.add('chop');
  } else {
    hudSpinMode.textContent = '⚡ 平击快攻 FLAT';
  }
  wallScoreboard.redraw(state.playerScore, state.aiScore, state.rallyCount);
}

function getEffectivePitch() {
  if (state.spinOverride === 'topspin') return 0.78;
  if (state.spinOverride === 'chop') return -0.78;
  return state.paddle.pitch;
}

// ---------------------------------------------------------------------------
// Acoustics, 3D FX & Ballistics Solver (100% preserved!)
// ---------------------------------------------------------------------------
function playPingPongBounce(isPaddle = false, power = 0.8) {
  if (isPaddle) {
    shell.sfx.tone({ freq: 520 + power * 180, endFreq: 210, duration: 0.055, type: 'triangle', gain: 0.24 });
    shell.sfx.noise({ duration: 0.035, filterFreq: 2200, q: 1.8, gain: 0.14 });
  } else {
    shell.sfx.tone({ freq: 1180 + Math.random() * 90, endFreq: 760, duration: 0.045, type: 'sine', gain: 0.2 });
    shell.sfx.tone({ freq: 1860, endFreq: 1320, duration: 0.025, type: 'triangle', gain: 0.09 });
  }
}

function spawnTableRipple(x, z, color = '#38bdf8') {
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(rippleGeo, mat);
  mesh.position.set(x, 0.004, z);
  scene.add(mesh);
  ripples3d.push({ mesh, mat, life: 0.42, maxLife: 0.42 });
}

function spawnHitSparks(x, y, z, color, count = 12) {
  const col = new THREE.Color(color);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 0.55 + Math.random() * 1.8;
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sparkGeo, mat);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    particles3d.push({
      mesh,
      mat,
      vx: Math.cos(a) * spd,
      vy: 0.5 + Math.random() * 1.5,
      vz: Math.sin(a) * spd,
      life: 0.28 + Math.random() * 0.22,
      maxLife: 0.5,
    });
    if (particles3d.length > 90) {
      const old = particles3d.shift();
      scene.remove(old.mesh);
      old.mat.dispose();
    }
  }
}

function addPopup(text, x, y, color = '#fff', size = 24) {
  state.popups.push({ text, x, y, color, size, life: 0.95, maxLife: 0.95 });
}

function launchBallToTarget({ targetX, targetZ, flightTime, spinTop, spinSide, color }) {
  const b = state.ball;
  const gEff = GRAVITY + spinTop * 3.8;
  const axSide = spinSide * 2.1;

  b.vx = (targetX - b.x - 0.5 * axSide * flightTime * flightTime) / flightTime;
  b.vz = (targetZ - b.z) / flightTime;
  b.vy = (0.5 * gEff * flightTime * flightTime - b.y) / flightTime;

  const tNet = (0 - b.z) / b.vz;
  if (tNet > 0 && tNet < flightTime) {
    const yAtNet = b.y + b.vy * tNet - 0.5 * gEff * tNet * tNet;
    const minNetClear = NET_H + 0.085;
    if (yAtNet < minNetClear) {
      b.vy += (minNetClear - yAtNet) / tNet;
    }
  }

  b.spinTop = spinTop;
  b.spinSide = spinSide;
  b.color = color;
  b.active = true;
  b.trail = [];
}

// ---------------------------------------------------------------------------
// Player & AI Strikes (100% preserved!)
// ---------------------------------------------------------------------------
function attemptPlayerStrike(power = 0.8, extraSpin = 0) {
  const p = state.paddle;
  p.swingAnim = 1.0;
  p.swingDir = p.x >= 0 ? 1 : -1;

  if (state.phase === 'serve_player') {
    state.phase = 'rally';
    serveBanner.hidden = true;
    const pitch = getEffectivePitch();
    const spinTop = clamp(pitch * 1.15 + extraSpin, -1.2, 1.3);
    const spinSide = clamp(p.roll * 0.9, -1, 1);

    state.ball.x = clamp(p.x, -0.58, 0.58);
    state.ball.y = 0.26;
    state.ball.z = 1.24;
    state.ball.lastHitter = 'player';
    state.ball.bouncedPlayer = false;
    state.ball.bouncedAi = false;

    const targetX = clamp(-p.x * 0.45 + p.roll * 0.52 + (Math.random() - 0.5) * 0.22, -0.64, 0.64);
    const targetZ = clamp(-0.78 - power * 0.34, -1.24, -0.52);
    const flightTime = clamp(0.64 - power * 0.14, 0.44, 0.68);
    const color = spinTop > 0.25 ? '#fb923c' : spinTop < -0.25 ? '#c084fc' : '#7dd3fc';

    launchBallToTarget({ targetX, targetZ, flightTime, spinTop, spinSide, color });
    playPingPongBounce(true, power);
    spawnHitSparks(state.ball.x, state.ball.y, state.ball.z, color, 10);
    state.rallyCount = 1;
    state.ai.aimOffset = (Math.random() - 0.5) * DIFFICULTIES[state.diffKey].aiError * 2;
    updateHud();
    return;
  }

  if (state.phase !== 'rally' || !state.ball.active) return;
  if (p.hitCooldown > 0) return;

  const b = state.ball;
  const canHit = b.vz > 0 && b.z >= 0.38 && b.z <= 2.22 && Math.abs(b.x - p.x) <= 0.74;
  if (!canHit) {
    shell.sfx.whoosh(1.1);
    return;
  }

  p.hitCooldown = 0.22;
  const pitch = getEffectivePitch();
  const timingQuality = 1 - clamp(Math.abs(b.z - 1.35) / 0.78, 0, 1);
  const lateralError = (b.x - p.x) / 0.62;

  let spinTop = clamp(pitch * 1.4 + extraSpin, -1.4, 1.55);
  let spinSide = clamp(p.roll * 1.15 + lateralError * 0.45, -1.2, 1.2);
  let shotLabel = '';
  let shotColor = '#7dd3fc';
  let flightTime = clamp(0.60 - power * 0.17 - timingQuality * 0.06, 0.34, 0.64);
  let targetZ = clamp(-0.74 - power * 0.44, -1.30, -0.52);

  if (power > 1.02 && b.y > 0.24 && Math.abs(pitch) < 0.45) {
    shotLabel = '⚡ 爆冲扣杀 SMASH!';
    shotColor = '#fde047';
    flightTime = clamp(flightTime * 0.84, 0.30, 0.46);
    targetZ = -1.14;
    state.shake = Math.max(state.shake, 0.055);
    state.spinShots++;
  } else if (spinTop > 0.35) {
    shotLabel = '🔥 上旋弧圈 LOOP!';
    shotColor = '#fb923c';
    flightTime = clamp(flightTime * 0.92, 0.34, 0.56);
    state.spinShots++;
  } else if (spinTop < -0.35) {
    shotLabel = '❄️ 下旋削球 CHOP!';
    shotColor = '#c084fc';
    flightTime = clamp(flightTime * 1.14, 0.48, 0.72);
    targetZ = clamp(-0.62 - power * 0.26, -1.08, -0.46);
    state.spinShots++;
  }

  const aimX = clamp(p.roll * 0.68 - lateralError * 0.42 + (Math.random() - 0.5) * 0.08, -0.70, 0.70);

  b.lastHitter = 'player';
  b.bouncedPlayer = false;
  b.bouncedAi = false;
  launchBallToTarget({ targetX: aimX, targetZ, flightTime, spinTop, spinSide, color: shotColor });

  playPingPongBounce(true, power);
  spawnHitSparks(b.x, b.y, b.z, shotColor, shotLabel ? 18 : 11);
  state.shake = Math.max(state.shake, 0.018 + power * 0.016);

  state.rallyCount++;
  if (state.rallyCount > state.maxRally) state.maxRally = state.rallyCount;
  state.ai.aimOffset = (Math.random() - 0.5) * DIFFICULTIES[state.diffKey].aiError * 2;

  if (shotLabel) {
    const sp = projectToScreen(b.x, b.y + 0.18, b.z);
    addPopup(shotLabel, clamp(sp.sx, 140, W - 140), clamp(sp.sy - 20, 120, H - 150), shotColor, 22);
  }
  updateHud();
}

function executeAiStrike(isServe = false) {
  const cfg = DIFFICULTIES[state.diffKey];
  const b = state.ball;
  state.ai.swingAnim = 1.0;

  const spinDifficulty = (Math.abs(b.spinTop) + Math.abs(b.spinSide)) * 0.04;
  if (!isServe && Math.random() < cfg.aiMissChance + spinDifficulty * (state.diffKey === 'easy' ? 1.4 : 0.45)) {
    b.lastHitter = 'ai';
    b.bouncedAi = false;
    b.bouncedPlayer = false;
    launchBallToTarget({
      targetX: (Math.random() > 0.5 ? 1 : -1) * (TABLE_HALF_W + 0.28),
      targetZ: 1.58,
      flightTime: 0.56,
      spinTop: 0,
      spinSide: 0,
      color: '#fda4af',
    });
    playPingPongBounce(true, 0.55);
    return;
  }

  let spinTop = 0;
  let spinSide = 0;
  let color = '#fda4af';
  if (!isServe && Math.random() < cfg.aiSpinChance) {
    if (Math.random() < 0.62) {
      spinTop = 0.6 + Math.random() * 0.65;
      color = '#fb7185';
    } else {
      spinTop = -(0.5 + Math.random() * 0.55);
      color = '#c084fc';
    }
    spinSide = (Math.random() - 0.5) * 0.9;
  }

  const targetX = clamp((Math.random() - 0.5) * 1.28, -0.66, 0.66);
  const targetZ = clamp(0.68 + Math.random() * 0.52, 0.58, 1.24);
  const baseFlight = isServe ? 0.66 : 0.58 / cfg.aiSpeedMul;
  const flightTime = clamp(baseFlight + (Math.random() - 0.5) * 0.08, 0.39, 0.72);

  b.lastHitter = 'ai';
  b.bouncedAi = false;
  b.bouncedPlayer = false;
  launchBallToTarget({ targetX, targetZ, flightTime, spinTop, spinSide, color });
  playPingPongBounce(true, 0.8);
  spawnHitSparks(b.x, b.y, b.z, '#fb7185', 10);
  state.rallyCount++;
  if (state.rallyCount > state.maxRally) state.maxRally = state.rallyCount;
  updateHud();
}

function awardPoint(winner, reasonText) {
  if (state.phase !== 'rally') return;
  state.ball.active = false;
  state.phase = 'point_pause';
  state.pauseTimer = 1.15;

  if (winner === 'player') {
    state.playerScore++;
    shell.sfx.chime(Math.min(10, state.playerScore));
    addPopup(`+1 得分！${reasonText}`, W * 0.5, H * 0.34, '#34f5a8', 28);
  } else {
    state.aiScore++;
    shell.sfx.fail();
    addPopup(`对手得分 · ${reasonText}`, W * 0.5, H * 0.34, '#fb7185', 26);
  }
  updateHud();

  const lead = Math.abs(state.playerScore - state.aiScore);
  if ((state.playerScore >= 11 || state.aiScore >= 11) && lead >= 2) {
    state.pauseTimer = 1.35;
  }
}

function finishMatch() {
  state.phase = 'ended';
  const won = state.playerScore > state.aiScore;
  endBadge.textContent = won ? '🏆 VICTORY' : 'DEFEAT';
  endBadge.style.color = won ? '#34f5a8' : '#fb7185';
  endTitle.textContent = won ? '恭喜赢得比赛！' : '惜败，再来一局！';
  endFinalScore.textContent = `${state.playerScore} : ${state.aiScore}`;
  endMaxRally.textContent = `${state.maxRally} 拍`;
  endSpinShots.textContent = `${state.spinShots} 次`;

  hudScore.hidden = true;
  hudBlade.hidden = true;
  serveBanner.hidden = true;
  overlayEnd.hidden = false;

  if (won) shell.sfx.fanfare();
  else shell.sfx.fail();
}

// ---------------------------------------------------------------------------
// Mouse & Keyboard Fallback Controls (100% preserved!)
// ---------------------------------------------------------------------------
glCanvas.addEventListener('pointermove', (e) => {
  const rect = glCanvas.getBoundingClientRect();
  state.mouseNormX = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
  state.mouseNormY = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);

  if (!state.imuActive) {
    state.paddle.targetX = state.mouseNormX * 1.05;
    state.paddle.roll = clamp(state.mouseNormX * 0.9, -1, 1);
    if (!state.spinOverride) {
      state.paddle.pitch = clamp(-state.mouseNormY * 0.95, -1, 1);
    }
  }
});

glCanvas.addEventListener('pointerdown', () => {
  if (state.phase === 'serve_player' || state.phase === 'rally') {
    shell.sfx.ensure();
    attemptPlayerStrike(0.88, 0);
  }
});

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  state.keysDown.add(e.code);

  if (e.code === 'Space') {
    e.preventDefault();
    if (state.phase === 'menu' || state.phase === 'ended') {
      startMatch();
    } else {
      shell.sfx.ensure();
      attemptPlayerStrike(0.92, 0);
    }
  } else if (e.code === 'KeyQ') {
    state.spinOverride = 'topspin';
  } else if (e.code === 'KeyE') {
    state.spinOverride = 'chop';
  }
});

window.addEventListener('keyup', (e) => {
  state.keysDown.delete(e.code);
  if ((e.code === 'KeyQ' && state.spinOverride === 'topspin') || (e.code === 'KeyE' && state.spinOverride === 'chop')) {
    state.spinOverride = null;
  }
});

// ---------------------------------------------------------------------------
// Physics Step & 3D Scene Synchronization
// ---------------------------------------------------------------------------
function stepBallPhysics(dt) {
  const b = state.ball;
  const cfg = DIFFICULTIES[state.diffKey];
  const subSteps = 3;
  const sdt = dt / subSteps;

  for (let s = 0; s < subSteps; s++) {
    if (!b.active) break;

    const prevZ = b.z;
    const prevY = b.y;

    const ay = -(GRAVITY + b.spinTop * 3.8);
    const ax = b.spinSide * 2.1;

    b.vx += ax * sdt;
    b.vy += ay * sdt;
    b.x += b.vx * sdt;
    b.y += b.vy * sdt;
    b.z += b.vz * sdt;

    // Net collision at z = 0
    if ((prevZ > 0 && b.z <= 0) || (prevZ < 0 && b.z >= 0)) {
      if (b.y < NET_H + BALL_R * 0.7 && Math.abs(b.x) <= TABLE_HALF_W + 0.14) {
        netVibration = 1.0;
        if (b.y > NET_H - 0.025) {
          b.vy = Math.max(b.vy, 1.35);
          b.vz *= 0.74;
          shell.sfx.tone({ freq: 420, duration: 0.05, gain: 0.14 });
        } else {
          shell.sfx.hit(0.45);
          awardPoint(b.lastHitter === 'player' ? 'ai' : 'player', '触网失误');
          return;
        }
      }
    }

    // Table surface bounce at y = BALL_R
    if (prevY >= BALL_R && b.y < BALL_R && b.vy < 0) {
      const onTableX = Math.abs(b.x) <= TABLE_HALF_W + 0.02;
      const onTableZ = Math.abs(b.z) <= TABLE_HALF_L + 0.02;

      if (onTableX && onTableZ) {
        b.y = BALL_R;
        const restitution = clamp(0.84 - b.spinTop * 0.04, 0.74, 0.90);
        b.vy = -b.vy * restitution;
        b.vz *= clamp(1 + b.spinTop * 0.08, 0.84, 1.15);
        b.vx += b.spinSide * 0.35;
        b.spinTop *= 0.55;
        b.spinSide *= 0.6;

        playPingPongBounce(false, 0.8);
        spawnTableRipple(b.x, b.z, b.z > 0 ? '#38bdf8' : '#fb7185');

        if (b.z > 0) {
          if (b.bouncedPlayer) {
            awardPoint('ai', '二次弹跳');
            return;
          }
          b.bouncedPlayer = true;
        } else {
          if (b.bouncedAi) {
            awardPoint('player', '对手未接起');
            return;
          }
          b.bouncedAi = true;
        }
      } else {
        if (b.lastHitter === 'player') {
          if (b.bouncedAi) awardPoint('player', '制胜好球！');
          else awardPoint('ai', '出界');
        } else {
          if (b.bouncedPlayer) awardPoint('ai', '未能接球');
          else awardPoint('player', '对手出界');
        }
        return;
      }
    }

    if (b.z > 2.35) {
      awardPoint(b.bouncedPlayer ? 'ai' : 'player', b.bouncedPlayer ? '漏球失分' : '对手打飞');
      return;
    }
    if (b.z < -2.35) {
      awardPoint(b.bouncedAi ? 'player' : 'ai', b.bouncedAi ? '制胜得分！' : '出界');
      return;
    }
  }

  b.trail.push({ x: b.x, y: b.y, z: b.z });
  if (b.trail.length > 22) b.trail.shift();

  // AI tracking & return strike
  if (b.vz < 0 && b.z < cfg.aiReactZ) {
    state.ai.targetX = clamp(b.x + state.ai.aimOffset, -0.96, 0.96);
  } else {
    state.ai.targetX = lerp(state.ai.targetX, 0, dt * 1.5);
  }
  const aiDiff = state.ai.targetX - state.ai.x;
  const maxStep = cfg.aiSpeed * dt;
  state.ai.x += clamp(aiDiff, -maxStep, maxStep);

  if (b.vz < 0 && b.bouncedAi && b.z <= -1.26 && b.z >= -1.82) {
    if (Math.abs(b.x - state.ai.x) <= 0.34) {
      executeAiStrike(false);
    }
  }
}

function sync3DObjects(dt, now) {
  const p = state.paddle;
  const a = state.ai;
  const b = state.ball;
  const pitch = getEffectivePitch();

  // 1) Real-time Wrist-Tilting First-Person 3D Player Paddle!
  const zForward = p.swingAnim * 0.32;
  const yLift = p.swingAnim * 0.085;
  playerPaddle3D.root.position.set(p.x, p.y + 0.1 + yLift, p.z - zForward);
  // Real 3D Roll/Pitch wrist blade angle:
  // +pitch tilts blade forward (closed face for topspin loop); -pitch opens face upward (backspin chop)!
  playerPaddle3D.root.rotation.order = 'YXZ';
  playerPaddle3D.root.rotation.x = -pitch * 0.65 - p.swingAnim * 0.38;
  playerPaddle3D.root.rotation.z = -p.roll * 0.56 + p.swingAnim * p.swingDir * 0.34;
  playerPaddle3D.root.rotation.y = -p.x * 0.32 + p.swingAnim * p.swingDir * 0.35;

  if (playerPaddle3D.auraRing) {
    const auraCol = pitch > 0.24 ? 0xfb923c : pitch < -0.24 ? 0xc084fc : 0x38bdf8;
    playerPaddle3D.auraRing.material.color.setHex(auraCol);
    playerPaddle3D.auraRing.material.opacity = p.swingAnim > 0.05 ? 0.78 : 0.34;
    playerPaddle3D.auraRing.scale.setScalar(1 + p.swingAnim * 0.14);
  }

  // 2) Opponent AI 3D Paddle (far end of table)
  const aiForward = a.swingAnim * 0.26;
  aiPaddle3D.root.position.set(a.x, a.y + 0.02 + a.swingAnim * 0.05, a.z + aiForward);
  aiPaddle3D.root.rotation.order = 'YXZ';
  aiPaddle3D.root.rotation.x = 0.24 + a.swingAnim * 0.4;
  aiPaddle3D.root.rotation.z = a.x * 0.35 - a.swingAnim * 0.32;
  aiPaddle3D.root.rotation.y = Math.PI + a.x * 0.22;

  // 3) Spinning 3D Ball, Tabletop Shadow & Topspin/Backspin Glow Trail
  const showBall = b.active || state.phase === 'serve_player' || state.phase === 'serve_ai';
  ballMesh.visible = showBall;
  if (showBall) {
    ballMesh.position.set(b.x, b.y, b.z);
    // Spin visual rotation reflects real topspin/backspin & sidespin!
    ballMesh.rotation.x += (b.spinTop * 26 + (b.vz < 0 ? -12 : 12)) * dt;
    ballMesh.rotation.y += (b.spinSide * 24 + 4) * dt;

    const hasHeavySpin = Math.abs(b.spinTop) > 0.32 || b.color === '#fde047';
    ballSpinHaloMat.color.set(b.color || '#7dd3fc');
    ballSpinHaloMat.opacity = hasHeavySpin ? 0.38 : 0.12;

    const onTableShadow = Math.abs(b.x) <= TABLE_HALF_W + 0.18 && Math.abs(b.z) <= TABLE_HALF_L + 0.2;
    ballShadowMesh.visible = onTableShadow;
    if (onTableShadow) {
      const shScale = clamp(1 - b.y * 0.72, 0.35, 1.05);
      ballShadowMesh.position.set(b.x, 0.0025, b.z);
      ballShadowMesh.scale.setScalar(shScale);
      ballShadowMat.opacity = 0.48 * shScale;
    }
  } else {
    ballShadowMesh.visible = false;
  }

  // Smooth glowing spin trail behind ball
  const trailCol = new THREE.Color(b.color || '#7dd3fc');
  for (let i = 0; i < trailMeshes.length; i++) {
    const slot = trailMeshes[i];
    if (showBall && i < b.trail.length) {
      const pt = b.trail[i];
      const frac = (i + 1) / b.trail.length;
      slot.mesh.visible = true;
      slot.mesh.position.set(pt.x, pt.y, pt.z);
      slot.mesh.scale.setScalar(0.4 + frac * 1.0);
      slot.mat.color.copy(trailCol);
      slot.mat.opacity = frac * 0.68;
    } else {
      slot.mesh.visible = false;
    }
  }

  // Subtle net vibration on cord graze
  if (netMeshObj) {
    netVibration = Math.max(0, netVibration - dt * 4.5);
    netMeshObj.position.z = Math.sin(now * 0.07) * netVibration * 0.015;
  }

  // Dynamic camera subtle tracking & impact shake
  if (state.phase === 'menu') {
    camera.position.set(Math.sin(now * 0.00045) * 0.55, 1.36, 2.78);
    camera.lookAt(0, 0.04, -0.15);
  } else {
    const targetCamX = clamp(p.x * 0.22, -0.26, 0.26);
    const sx = state.shake > 0.002 ? (Math.random() - 0.5) * state.shake : 0;
    const sy = state.shake > 0.002 ? (Math.random() - 0.5) * state.shake : 0;
    camera.position.x = lerp(camera.position.x, targetCamX, Math.min(1, dt * 6)) + sx;
    camera.position.y = BASE_CAM_POS.y + sy;
    camera.position.z = BASE_CAM_POS.z;
    camera.lookAt(targetCamX * 0.3, BASE_CAM_LOOK.y, BASE_CAM_LOOK.z);
  }

  // Update 3D ripples
  for (let i = ripples3d.length - 1; i >= 0; i--) {
    const r = ripples3d[i];
    r.life -= dt;
    const t = 1 - r.life / r.maxLife;
    r.mesh.scale.setScalar(0.8 + t * 3.4);
    r.mat.opacity = (1 - t) * 0.82;
    if (r.life <= 0) {
      scene.remove(r.mesh);
      r.mat.dispose();
      ripples3d.splice(i, 1);
    }
  }

  // Update 3D impact sparks
  for (let i = particles3d.length - 1; i >= 0; i--) {
    const pt = particles3d[i];
    pt.mesh.position.x += pt.vx * dt;
    pt.mesh.position.y += pt.vy * dt;
    pt.mesh.position.z += pt.vz * dt;
    pt.vy -= 6.5 * dt;
    pt.mesh.rotation.x += dt * 10;
    pt.mesh.rotation.y += dt * 8;
    pt.life -= dt;
    const a = clamp(pt.life / pt.maxLife, 0, 1);
    pt.mat.opacity = a;
    pt.mesh.scale.setScalar(0.4 + a * 0.8);
    if (pt.life <= 0) {
      scene.remove(pt.mesh);
      pt.mat.dispose();
      particles3d.splice(i, 1);
    }
  }
}

function renderHudPopups() {
  hctx.clearRect(0, 0, W, H);
  for (const pop of state.popups) {
    hctx.save();
    hctx.globalAlpha = clamp(pop.life / pop.maxLife, 0, 1);
    hctx.font = `900 ${pop.size}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
    hctx.textAlign = 'center';
    hctx.strokeStyle = 'rgba(0, 0, 0, 0.78)';
    hctx.lineWidth = 4;
    hctx.strokeText(pop.text, pop.x, pop.y);
    hctx.fillStyle = pop.color;
    hctx.fillText(pop.text, pop.x, pop.y);
    hctx.restore();
  }
}

let lastT = performance.now();
function step(now) {
  requestAnimationFrame(step);
  const dt = Math.min(0.04, (now - lastT) / 1000);
  lastT = now;

  if (!state.imuActive) {
    const moveSpeed = 2.45;
    if (state.keysDown.has('KeyA') || state.keysDown.has('ArrowLeft')) {
      state.paddle.targetX = clamp(state.paddle.targetX - moveSpeed * dt, -1.04, 1.04);
      state.paddle.roll = clamp(state.paddle.targetX * 0.85, -1, 1);
    }
    if (state.keysDown.has('KeyD') || state.keysDown.has('ArrowRight')) {
      state.paddle.targetX = clamp(state.paddle.targetX + moveSpeed * dt, -1.04, 1.04);
      state.paddle.roll = clamp(state.paddle.targetX * 0.85, -1, 1);
    }
  }

  state.paddle.x = lerp(state.paddle.x, state.paddle.targetX, Math.min(1, dt * 18));
  state.paddle.swingAnim = Math.max(0, state.paddle.swingAnim - dt * 5.2);
  state.paddle.hitCooldown = Math.max(0, state.paddle.hitCooldown - dt);
  state.ai.swingAnim = Math.max(0, state.ai.swingAnim - dt * 4.8);

  if (state.phase === 'serve_player') {
    state.ball.x = clamp(state.paddle.x, -0.55, 0.55);
    state.ball.y = 0.28 + Math.sin(now * 0.006) * 0.025;
    state.ball.z = 1.24;
  } else if (state.phase === 'serve_ai') {
    state.ai.x = lerp(state.ai.x, state.ball.x, Math.min(1, dt * 8));
    state.aiServeTimer -= dt;
    if (state.aiServeTimer <= 0) {
      state.phase = 'rally';
      executeAiStrike(true);
    }
  } else if (state.phase === 'point_pause') {
    state.pauseTimer -= dt;
    if (state.pauseTimer <= 0) {
      const lead = Math.abs(state.playerScore - state.aiScore);
      if ((state.playerScore >= 11 || state.aiScore >= 11) && lead >= 2) {
        finishMatch();
      } else {
        prepareServe();
      }
    }
  } else if (state.phase === 'rally' && state.ball.active) {
    stepBallPhysics(dt);
  }

  for (const pop of state.popups) {
    pop.y -= 42 * dt;
    pop.life -= dt;
  }
  state.popups = state.popups.filter((pop) => pop.life > 0);

  state.shake = Math.max(0, state.shake - dt * 0.35);
  if (state.phase !== 'menu' && state.phase !== 'ended') {
    updateHud();
  }

  sync3DObjects(dt, now);
  renderer.render(scene, camera);
  renderHudPopups();
}

requestAnimationFrame(step);
