// 3D 体感太鼓达人 (Taiko Beats 3D PBR — Atmospheric Japanese Matsuri Night Shrine Stage)
// Open-source 3D assets streamed over HTTPS CDNs:
// - Shrine & Festival Models: Poly Haven CC0 Lantern_01, brass_diya_lantern, Barrel_01 + Quaternius CC0 Bamboo_1, PineTree_1, Bonfire_Lit
// - Night Sky IBL & Wood PBR: Poly Haven CC0 dikhololo_night_1k.hdr + wood_plank_wall & dark_wooden_planks PBR maps
// - Preserves 100% of songs.js charts, VoiceStickGameShell StickS3 sharp-stop strike detection, and keyboard/click controls.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { VoiceStickGameShell } from '../shared/game-shell.js';
import { TAIKO_SONGS, TaikoAudioEngine } from './songs.js';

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
// StickS3 6-Axis Sharp-Stop Strike Detector (Preserved 100%)
// ============================================================
class TaikoStrikeDetector {
  constructor(onStrike) {
    this.onStrike = onStrike;
    this.armed = false;
    this.peakGyro = 0;
    this.peakTimeMs = 0;
    this.armedAtMs = 0;
    this.peakRoll = 0;
    this.peakGx = 0;
    this.peakGy = 0;
    this.peakDomAxis = 0;
    this.peakDomSign = 1;
    this.prevGyroMag = 0;
    this.lastFireMs = 0;
    this.recentPeakDisplay = 0;
    this.cooldownMs = 78;
  }

  push(tracker, nowMs) {
    const [gx, gy, gz] = tracker.gyro;
    const gMag = tracker.gyroMag;
    this.recentPeakDisplay = Math.max(this.recentPeakDisplay * 0.92, gMag);

    if (nowMs - this.lastFireMs < this.cooldownMs) {
      this.prevGyroMag = gMag;
      return;
    }

    if (!this.armed) {
      if (gMag >= 195) {
        this.armed = true;
        this.armedAtMs = nowMs;
        this.peakGyro = gMag;
        this.peakTimeMs = nowMs;
        this.peakRoll = tracker.roll;
        this.peakGx = gx;
        this.peakGy = gy;
        const abs = [Math.abs(gx), Math.abs(gy), Math.abs(gz)];
        this.peakDomAxis = abs[0] >= abs[1] && abs[0] >= abs[2] ? 0 : abs[1] >= abs[2] ? 1 : 2;
        this.peakDomSign = Math.sign(tracker.gyro[this.peakDomAxis]) || 1;
      }
      this.prevGyroMag = gMag;
      return;
    }

    if (gMag > this.peakGyro) {
      this.peakGyro = gMag;
      this.peakTimeMs = nowMs;
      this.peakRoll = tracker.roll;
      this.peakGx = gx;
      this.peakGy = gy;
      const abs = [Math.abs(gx), Math.abs(gy), Math.abs(gz)];
      this.peakDomAxis = abs[0] >= abs[1] && abs[0] >= abs[2] ? 0 : abs[1] >= abs[2] ? 1 : 2;
      this.peakDomSign = Math.sign(tracker.gyro[this.peakDomAxis]) || 1;
      this.prevGyroMag = gMag;
      return;
    }

    const elapsedSincePeak = nowMs - this.peakTimeMs;
    const domVal = tracker.gyro[this.peakDomAxis];
    const zeroCrossed = domVal * this.peakDomSign <= 25;
    const sharpDrop = gMag < this.peakGyro * 0.62 || (this.peakGyro - gMag) > 95;
    const impactJolt = tracker.linMag > 1.15 && elapsedSincePeak >= 8;

    if (sharpDrop || zeroCrossed || impactJolt || elapsedSincePeak >= 34) {
      this.armed = false;
      this.lastFireMs = nowMs;
      const lateralWhip = Math.abs(this.peakGy) > Math.abs(this.peakGx) * 1.25 && Math.abs(this.peakGy) > 210;
      const isKa = Math.abs(this.peakRoll) >= 0.35 || lateralWhip;
      this.onStrike(isKa ? 'ka' : 'don', this.peakGyro);
    }

    this.prevGyroMag = gMag;
  }
}

// Timing judgment windows (seconds)
const WIN_PERFECT = 0.062;
const WIN_GOOD = 0.130;
const WIN_MISS = 0.175;
const SCROLL_TIME = 1.95;

// 3D Note Conveyor Geometry Constants
const TRACK_Y = 2.48;
const TRACK_Z = 0.25;
const HIT_X_3D = -2.45;
const SPAWN_X_3D = 5.45;
const UNITS_PER_SEC = (SPAWN_X_3D - HIT_X_3D) / SCROLL_TIME;

// DOM Refs (all existing HUD IDs preserved!)
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('taiko-loading');

const playHud = document.getElementById('playHud');
const startOverlay = document.getElementById('startOverlay');
const resultOverlay = document.getElementById('resultOverlay');
const songListEl = document.getElementById('songList');

const hudSongName = document.getElementById('hudSongName');
const hudBpm = document.getElementById('hudBpm');
const hudScore = document.getElementById('hudScore');
const hudCombo = document.getElementById('hudCombo');
const hudSoulLabel = document.getElementById('hudSoulLabel');
const hudSoulPct = document.getElementById('hudSoulPct');
const hudSoulFill = document.getElementById('hudSoulFill');
const imuZoneTag = document.getElementById('imuZoneTag');
const tiltNeedle = document.getElementById('tiltNeedle');
const imuPeakDps = document.getElementById('imuPeakDps');
const btnOffset = document.getElementById('btnOffset');

const audio = new TaikoAudioEngine();

const state = {
  mode: 'menu', // 'menu' | 'playing' | 'result'
  selectedSongIdx: 0,
  song: null,
  notes: [],
  score: 0,
  combo: 0,
  maxCombo: 0,
  perfect: 0,
  good: 0,
  miss: 0,
  rollHits: 0,
  soul: 0,
  fever: false,
  offsetMs: 0,
  width: window.innerWidth,
  height: window.innerHeight,
  drumDonFlash: 0,
  drumKaFlash: 0,
  drumScale: 1,
  drumRecoil: 0,
  leftBachiAnim: 0,
  rightBachiAnim: 0,
  leftBachiType: 'don',
  rightBachiType: 'don',
  nextBachiSide: 0,
  screenShake: 0,
  judgeText: '',
  judgeSub: '',
  judgeColor: '#fde047',
  judgeAlpha: 0,
  judgeScale: 1,
  comboBanner: '',
  comboBannerAlpha: 0,
  activeRollHits: 0,
  activeRollAlpha: 0,
  liveRoll: 0,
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
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x11081c);
scene.fog = new THREE.FogExp2(0x160a22, 0.024);

const camera = new THREE.PerspectiveCamera(50, state.width / state.height, 0.15, 140);
camera.position.set(0, 3.18, 7.15);
camera.lookAt(0, 1.72, -1.2);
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

// Warm Matsuri Night Shrine Lighting
const hemiLight = new THREE.HemisphereLight(0xffcf99, 0x26122c, 0.95);
scene.add(hemiLight);

const stageSpot = new THREE.SpotLight(0xffe0ad, 22, 26, Math.PI * 0.36, 0.52, 1.35);
stageSpot.position.set(0, 8.6, 5.2);
stageSpot.target.position.set(0, 0.8, 1.8);
stageSpot.castShadow = true;
stageSpot.shadow.mapSize.set(1024, 1024);
stageSpot.shadow.bias = -0.0005;
scene.add(stageSpot, stageSpot.target);

const lanternLightL = new THREE.PointLight(0xff7b36, 20, 18, 1.5);
lanternLightL.position.set(-4.2, 3.8, -1.4);
scene.add(lanternLightL);

const lanternLightR = new THREE.PointLight(0xff6b45, 20, 18, 1.5);
lanternLightR.position.set(4.2, 3.8, -1.4);
scene.add(lanternLightR);

const shrineBackLight = new THREE.PointLight(0xf43f5e, 24, 22, 1.4);
shrineBackLight.position.set(0, 3.4, -6.2);
scene.add(shrineBackLight);

const drumAccentLight = new THREE.PointLight(0xfbbf24, 3.0, 8, 1.8);
drumAccentLight.position.set(0, 2.2, 3.8);
scene.add(drumAccentLight);

// Starry night sky canopy above the shrine pines
{
  const sPos = new Float32Array(220 * 3);
  for (let i = 0; i < 220; i++) {
    sPos[i * 3] = (Math.random() - 0.5) * 65;
    sPos[i * 3 + 1] = 6.5 + Math.random() * 22;
    sPos[i * 3 + 2] = -14 - Math.random() * 34;
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  scene.add(new THREE.Points(
    sGeo,
    new THREE.PointsMaterial({ color: 0xfef3c7, size: 0.16, transparent: true, opacity: 0.78, fog: false })
  ));
}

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
// PROCEDURAL CANVAS PBR TEXTURES FOR TAIKO LEATHER, LACQUER & NOTES
// ============================================================
function makeTaikoLeatherTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');

  // Warm taut calfskin radial sheen
  const gr = g.createRadialGradient(236, 226, 16, 256, 256, 256);
  gr.addColorStop(0, '#fffaf0');
  gr.addColorStop(0.55, '#f2dfb8');
  gr.addColorStop(0.88, '#d4b483');
  gr.addColorStop(1, '#9d7a4e');
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 512);

  // Subtle organic leather grain speckles
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const a = 0.03 + Math.random() * 0.04;
    g.fillStyle = i % 2 === 0 ? `rgba(120, 74, 32, ${a})` : `rgba(255, 250, 235, ${a})`;
    g.fillRect(x, y, 2, 2);
  }

  // Outer decorative dark ink rings
  g.strokeStyle = 'rgba(72, 24, 18, 0.72)';
  g.lineWidth = 10;
  g.beginPath();
  g.arc(256, 256, 232, 0, Math.PI * 2);
  g.stroke();

  g.strokeStyle = 'rgba(185, 28, 28, 0.65)';
  g.lineWidth = 4;
  g.beginPath();
  g.arc(256, 256, 212, 0, Math.PI * 2);
  g.stroke();

  // Traditional Mitsudomoe (triple swirl crest) in the center
  g.save();
  g.translate(256, 256);
  for (let k = 0; k < 3; k++) {
    g.save();
    g.rotate((k * Math.PI * 2) / 3);
    g.fillStyle = 'rgba(153, 27, 27, 0.82)';
    g.beginPath();
    g.arc(0, -56, 40, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(18, -32, 66, -Math.PI * 0.5, Math.PI * 0.35);
    g.arc(8, -22, 36, Math.PI * 0.35, -Math.PI * 0.5, true);
    g.closePath();
    g.fill();
    g.restore();
  }
  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeNoteFaceTexture(isDon, isBig) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');

  // Cream outer ring
  g.fillStyle = '#fff7ed';
  g.fillRect(0, 0, 256, 256);

  // Inner vivid glossy face
  const gr = g.createRadialGradient(104, 96, 12, 128, 128, 114);
  if (isDon) {
    gr.addColorStop(0, '#fda4af');
    gr.addColorStop(0.5, '#f43f5e');
    gr.addColorStop(1, '#9f1239');
  } else {
    gr.addColorStop(0, '#7dd3fc');
    gr.addColorStop(0.5, '#0ea5e9');
    gr.addColorStop(1, '#0369a1');
  }
  g.fillStyle = gr;
  g.beginPath();
  g.arc(128, 128, 110, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = isBig ? '#fde047' : '#1e1020';
  g.lineWidth = isBig ? 12 : 8;
  g.stroke();

  // Cheerful Taiko festival face + Kanji badge
  g.fillStyle = '#1c0d16';
  g.beginPath();
  g.arc(92, 108, 12, 0, Math.PI * 2);
  g.arc(164, 108, 12, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(128, 134, 22, 0.08 * Math.PI, 0.92 * Math.PI);
  g.fill();

  g.fillStyle = '#fffbeb';
  g.font = `900 ${isBig ? 40 : 34}px -apple-system, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(isDon ? '咚' : '咔', 128, 198);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================
// 3D JAPANESE MATSURI NIGHT SHRINE STAGE ARCHITECTURE
// ============================================================
const stageDeckMat = new THREE.MeshStandardMaterial({
  color: 0x6b4428,
  roughness: 0.72,
  metalness: 0.08,
});
const darkWoodMat = new THREE.MeshStandardMaterial({
  color: 0x2d1812,
  roughness: 0.62,
  metalness: 0.12,
});
const vermilionMat = new THREE.MeshPhysicalMaterial({
  color: 0xb91c1c,
  roughness: 0.28,
  metalness: 0.18,
  clearcoat: 0.85,
  clearcoatRoughness: 0.16,
});
const goldTrimMat = new THREE.MeshStandardMaterial({
  color: 0xf59e0b,
  emissive: 0x78350f,
  emissiveIntensity: 0.35,
  metalness: 0.86,
  roughness: 0.22,
});

// Raised wooden shrine performance deck
const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.7, 11.5), stageDeckMat);
deckMesh.position.set(0, -0.35, -0.5);
deckMesh.receiveShadow = true;
scene.add(deckMesh);

// Ground courtyard stone/dark gravel beneath deck
const groundMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(80, 80),
  new THREE.MeshStandardMaterial({ color: 0x120c18, roughness: 0.95, metalness: 0.04 })
);
groundMesh.rotation.x = -Math.PI / 2;
groundMesh.position.y = -0.7;
groundMesh.receiveShadow = true;
scene.add(groundMesh);

// Stage wooden railings with vermilion & brass caps along left/right wings
for (const side of [-1, 1]) {
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 10.6), vermilionMat);
  rail.position.set(side * 6.8, 0.95, -0.8);
  scene.add(rail);
  for (let z = -5.5; z <= 3.5; z += 3.0) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.25, 0.22), darkWoodMat);
    post.position.set(side * 6.8, 0.62, z);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), goldTrimMat);
    cap.position.set(side * 6.8, 1.3, z);
    scene.add(post, cap);
  }
}

// Grand Vermilion Japanese Torii Gate framing the rear shrine skyline!
const toriiGroup = new THREE.Group();
toriiGroup.position.set(0, 0, -7.2);
for (const sx of [-3.6, 3.6]) {
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.95, 16), darkWoodMat);
  base.position.set(sx, 0.45, 0);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.36, 6.2, 18), vermilionMat);
  pillar.position.set(sx, 3.3, 0);
  toriiGroup.add(base, pillar);
}
// Upper curved kasagi lintel + nuki tie beam + central shrine tablet
const kasagi = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.46, 0.65), vermilionMat);
kasagi.position.set(0, 6.3, 0);
const kasagiCap = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.22, 0.78), darkWoodMat);
kasagiCap.position.set(0, 6.58, 0);
const nuki = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.30, 0.36), vermilionMat);
nuki.position.set(0, 5.15, 0);
const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.05, 0.16), darkWoodMat);
tablet.position.set(0, 5.72, 0.15);
const tabletBorder = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.15, 0.10), goldTrimMat);
tabletBorder.position.set(0, 5.72, 0.12);
toriiGroup.add(kasagi, kasagiCap, nuki, tablet, tabletBorder);
scene.add(toriiGroup);

// Curved Matsuri Lantern Rope across upper stage (mounted with real Poly Haven Lantern_01!)
const ropeCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-6.8, 5.25, -2.8),
  new THREE.Vector3(-2.6, 4.65, -2.5),
  new THREE.Vector3(0, 4.48, -2.4),
  new THREE.Vector3(2.6, 4.65, -2.5),
  new THREE.Vector3(6.8, 5.25, -2.8),
]);
const ropeMesh = new THREE.Mesh(
  new THREE.TubeGeometry(ropeCurve, 32, 0.032, 8, false),
  new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.85 })
);
scene.add(ropeMesh);

// Lantern pivots along the rope (real Poly Haven Lantern_01 attaches here!)
const hangingLanternPivots = [];
const lanternOrbGeo = new THREE.SphereGeometry(0.14, 12, 10);
const lanternOrbMat = new THREE.MeshBasicMaterial({ color: 0xffd180 });
for (let i = 0; i < 7; i++) {
  const u = (i + 0.5) / 7;
  const pt = ropeCurve.getPointAt(u);
  const pivot = new THREE.Group();
  pivot.position.copy(pt);
  // Warm glowing inner core visible inside/around lantern
  const glowBulb = new THREE.Mesh(lanternOrbGeo, lanternOrbMat);
  glowBulb.position.y = -0.45;
  pivot.add(glowBulb);
  const slot = new THREE.Group();
  pivot.add(slot);
  scene.add(pivot);
  hangingLanternPivots.push({ pivot, slot, idx: i });
}

// Shrine scenery container for Poly Haven brass_diya_lantern, Barrel_01 & Quaternius Bamboo/Pine/Bonfire
const sceneryGroup = new THREE.Group();
scene.add(sceneryGroup);

// ============================================================
// CENTERPIECE 3D LACQUERED-WOOD & STRETCHED-LEATHER TAIKO DRUM
// ============================================================
const taikoRoot = new THREE.Group();
taikoRoot.position.set(0, 1.05, 2.55);
scene.add(taikoRoot);

// Carved dark-wood crossed Miyadaiko stand underneath the drum
const standGroup = new THREE.Group();
standGroup.position.y = -1.05;
for (const sx of [-0.72, 0.72]) {
  const legF = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 0.22), darkWoodMat);
  legF.position.set(sx, 0.55, 0.34);
  legF.rotation.x = -0.35;
  legF.castShadow = true;
  const legB = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 0.22), darkWoodMat);
  legB.position.set(sx, 0.55, -0.34);
  legB.rotation.x = 0.35;
  legB.castShadow = true;
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 1.25), darkWoodMat);
  foot.position.set(sx, 0.07, 0);
  standGroup.add(legF, legB, foot);
}
const crossBar = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.16, 0.20), vermilionMat);
crossBar.position.set(0, 0.42, 0);
standGroup.add(crossBar);
taikoRoot.add(standGroup);

// Tilted Hero Taiko Drum Body (angled so BOTH taut leather face + crimson lacquered stave barrel shine!)
const drumPivot = new THREE.Group();
drumPivot.rotation.x = 0.72;
taikoRoot.add(drumPivot);

// Curved bulbous barrel via LatheGeometry
const barrelPts = [];
const DRUM_R = 1.05;
const BARREL_H = 1.18;
for (let i = 0; i <= 16; i++) {
  const t = i / 16;
  const y = (t - 0.5) * BARREL_H;
  const bulge = Math.sin(t * Math.PI) * 0.18;
  barrelPts.push(new THREE.Vector2(DRUM_R + bulge, y));
}
const barrelGeo = new THREE.LatheGeometry(barrelPts, 40);
const barrelMat = new THREE.MeshPhysicalMaterial({
  color: 0x7c1d18,
  emissive: 0x1a0404,
  emissiveIntensity: 0.35,
  roughness: 0.24,
  metalness: 0.18,
  clearcoat: 1.0,
  clearcoatRoughness: 0.12,
});
const barrelMesh = new THREE.Mesh(barrelGeo, barrelMat);
barrelMesh.castShadow = true;
barrelMesh.receiveShadow = true;
drumPivot.add(barrelMesh);

// Outer Wooden/Gold Rim Collar (Ka strike zone!)
const kaRimMat = new THREE.MeshPhysicalMaterial({
  color: 0x541b12,
  emissive: 0x0ea5e9,
  emissiveIntensity: 0.0,
  roughness: 0.26,
  metalness: 0.28,
  clearcoat: 0.9,
});
const kaRimMesh = new THREE.Mesh(new THREE.TorusGeometry(DRUM_R * 0.99, 0.09, 16, 44), kaRimMat);
kaRimMesh.rotation.x = Math.PI / 2;
kaRimMesh.position.y = BARREL_H * 0.5;
kaRimMesh.castShadow = true;
drumPivot.add(kaRimMesh);

// Gleaming metallic brass tacks (byou studs) ringing the drumhead edge
const tackGeo = new THREE.SphereGeometry(0.036, 10, 8);
for (let i = 0; i < 20; i++) {
  const a = (i / 20) * Math.PI * 2;
  const tack = new THREE.Mesh(tackGeo, goldTrimMat);
  tack.position.set(Math.cos(a) * (DRUM_R + 0.045), BARREL_H * 0.5 - 0.11, Math.sin(a) * (DRUM_R + 0.045));
  drumPivot.add(tack);
  const tackLow = new THREE.Mesh(tackGeo, goldTrimMat);
  tackLow.position.set(Math.cos(a) * (DRUM_R + 0.045), -BARREL_H * 0.5 + 0.11, Math.sin(a) * (DRUM_R + 0.045));
  drumPivot.add(tackLow);
}

// Brass side carrying rings (kan)
for (const side of [-1, 1]) {
  const kan = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 10, 20), goldTrimMat);
  kan.position.set(side * (DRUM_R + 0.20), 0, 0);
  kan.rotation.y = Math.PI / 2;
  drumPivot.add(kan);
}

// Stretched Calfskin Leather Drumhead (Don strike zone!)
const leatherTex = makeTaikoLeatherTexture();
const drumHeadMat = new THREE.MeshStandardMaterial({
  map: leatherTex,
  color: 0xe8d9be,
  emissive: 0xf43f5e,
  emissiveIntensity: 0.0,
  roughness: 0.74,
  metalness: 0.02,
});
const drumHeadMesh = new THREE.Mesh(new THREE.CylinderGeometry(DRUM_R * 0.94, DRUM_R * 0.94, 0.06, 44), drumHeadMat);
drumHeadMesh.position.y = BARREL_H * 0.5 + 0.01;
drumHeadMesh.receiveShadow = true;
drumPivot.add(drumHeadMesh);

// Twin Animated 3D Wooden Bachi Drumsticks
function create3DBachi(side) {
  const pivot = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xf4d8a8,
    roughness: 0.42,
    metalness: 0.04,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: side < 0 ? 0xe11d48 : 0x0284c7,
    roughness: 0.65,
  });

  // Stick extends forward (-Z) from player grip pivot!
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.048, 1.38, 14), woodMat);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = -0.68;
  shaft.castShadow = true;
  pivot.add(shaft);

  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), woodMat);
  tip.position.z = -1.37;
  pivot.add(tip);

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.049, 0.052, 0.34, 14), gripMat);
  grip.rotation.x = Math.PI / 2;
  grip.position.z = -0.18;
  pivot.add(grip);

  taikoRoot.add(pivot);
  return pivot;
}

const bachiLeft = create3DBachi(-1);
const bachiRight = create3DBachi(1);

function updateBachiPose(bachi, side, anim, hitType) {
  // anim: 1 at strike impact -> 0 at poised raised rest
  const strike = Math.sin(anim * Math.PI);
  const isKa = hitType === 'ka';
  const targetX = isKa ? side * 1.18 : side * 0.62;
  const restX = side * 1.12;
  const x = restX + (targetX - restX) * strike;
  const y = 0.74 - strike * 0.14;
  const z = 1.62 - strike * 0.08;
  bachi.position.set(x, y, z);

  // Pitch dips sharply down to tap center leather (Don) or swings outward onto rim (Ka)!
  const restPitch = 0.24;
  const impactPitch = isKa ? -0.26 : -0.34;
  const yaw = isKa ? side * 0.05 : side * 0.36;
  bachi.rotation.set(restPitch + (impactPitch - restPitch) * strike, yaw, side * -0.14);
}

// ============================================================
// 3D GLOWING RHYTHMIC NOTE STREAM CONVEYOR & SCULPTED 3D NOTES
// ============================================================
const conveyorGroup = new THREE.Group();
conveyorGroup.position.set(0, TRACK_Y, TRACK_Z);
scene.add(conveyorGroup);

// Sleek translucent obsidian-lacquer conveyor channel with gold-crimson trim rails
const laneBgMat = new THREE.MeshPhysicalMaterial({
  color: 0x130a1a,
  roughness: 0.22,
  metalness: 0.45,
  transparent: true,
  opacity: 0.82,
});
const laneBack = new THREE.Mesh(new THREE.BoxGeometry(12.6, 1.06, 0.08), laneBgMat);
laneBack.position.set(0.8, 0, -0.18);
conveyorGroup.add(laneBack);

const laneRailMat = new THREE.MeshStandardMaterial({
  color: 0xe11d48,
  emissive: 0xbe123c,
  emissiveIntensity: 0.85,
  metalness: 0.65,
  roughness: 0.22,
});
const railTop = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.075, 0.14), laneRailMat);
railTop.position.set(0.8, 0.55, -0.14);
const railBot = railTop.clone();
railBot.position.y = -0.55;
conveyorGroup.add(railTop, railBot);

const goldStripTop = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.028, 0.16), goldTrimMat);
goldStripTop.position.set(0.8, 0.49, -0.12);
const goldStripBot = goldStripTop.clone();
goldStripBot.position.y = -0.49;
conveyorGroup.add(goldStripTop, goldStripBot);

// Glowing 3D Target Judgment Ring at HIT_X_3D
const targetRingGroup = new THREE.Group();
targetRingGroup.position.set(HIT_X_3D, 0, -0.05);
const targetOuterMat = new THREE.MeshStandardMaterial({
  color: 0xfff7ed,
  emissive: 0xfbbf24,
  emissiveIntensity: 0.75,
  metalness: 0.82,
  roughness: 0.18,
});
const targetOuterRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.042, 16, 36), targetOuterMat);
const targetInnerDiscMat = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.14,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const targetInnerDisc = new THREE.Mesh(new THREE.CircleGeometry(0.33, 32), targetInnerDiscMat);
targetRingGroup.add(targetOuterRing, targetInnerDisc);
conveyorGroup.add(targetRingGroup);

// Shared 3D Sculpted Note Geometries & Materials
const noteDiscSmallGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.16, 28);
noteDiscSmallGeo.rotateX(Math.PI / 2);
const noteDiscBigGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.18, 32);
noteDiscBigGeo.rotateX(Math.PI / 2);
const noteRimSmallGeo = new THREE.TorusGeometry(0.29, 0.042, 12, 28);
const noteRimBigGeo = new THREE.TorusGeometry(0.39, 0.052, 14, 32);

const creamRimMat = new THREE.MeshPhysicalMaterial({
  color: 0xfff7ed,
  emissive: 0x451a03,
  emissiveIntensity: 0.15,
  roughness: 0.25,
  metalness: 0.15,
  clearcoat: 0.8,
});
const donSideMat = new THREE.MeshPhysicalMaterial({ color: 0xe11d48, emissive: 0x9f1239, emissiveIntensity: 0.55, roughness: 0.22, metalness: 0.3, clearcoat: 1.0 });
const kaSideMat = new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, emissive: 0x0369a1, emissiveIntensity: 0.55, roughness: 0.22, metalness: 0.3, clearcoat: 1.0 });

const donFaceSmallMat = new THREE.MeshStandardMaterial({ map: makeNoteFaceTexture(true, false), emissive: 0xf43f5e, emissiveIntensity: 0.28, roughness: 0.24 });
const donFaceBigMat = new THREE.MeshStandardMaterial({ map: makeNoteFaceTexture(true, true), emissive: 0xf43f5e, emissiveIntensity: 0.38, roughness: 0.2 });
const kaFaceSmallMat = new THREE.MeshStandardMaterial({ map: makeNoteFaceTexture(false, false), emissive: 0x38bdf8, emissiveIntensity: 0.28, roughness: 0.24 });
const kaFaceBigMat = new THREE.MeshStandardMaterial({ map: makeNoteFaceTexture(false, true), emissive: 0x38bdf8, emissiveIntensity: 0.38, roughness: 0.2 });

const rollBarMat = new THREE.MeshPhysicalMaterial({
  color: 0xfbbf24,
  emissive: 0xd97706,
  emissiveIntensity: 0.72,
  metalness: 0.72,
  roughness: 0.18,
  clearcoat: 1.0,
});

const notes3DGroup = new THREE.Group();
conveyorGroup.add(notes3DGroup);
const activeNoteMeshes = new Map();

// Beat bar pool on conveyor
const beatBarGroup = new THREE.Group();
conveyorGroup.add(beatBarGroup);
const beatBarPool = [];
const barMajorMat = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.45 });
const barMinorMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16 });
const beatBarGeo = new THREE.BoxGeometry(0.025, 0.96, 0.02);
for (let i = 0; i < 20; i++) {
  const m = new THREE.Mesh(beatBarGeo, barMinorMat);
  m.visible = false;
  beatBarGroup.add(m);
  beatBarPool.push(m);
}

function getOrCreateTaikoNoteMesh(n, rollLength = 1) {
  let entry = activeNoteMeshes.get(n.id);
  if (entry) return entry;

  const grp = new THREE.Group();
  let disposableGeo = null;

  if (n.type === 'roll') {
    const bodyLen = Math.max(0.2, rollLength);
    const geo = new THREE.CapsuleGeometry(0.27, bodyLen, 10, 20);
    geo.rotateZ(Math.PI / 2);
    disposableGeo = geo;
    const m = new THREE.Mesh(geo, rollBarMat);
    grp.add(m);
  } else {
    const isDon = n.type === 'don' || n.type === 'big_don';
    const isBig = n.type === 'big_don' || n.type === 'big_ka';
    const discGeo = isBig ? noteDiscBigGeo : noteDiscSmallGeo;
    const sideMat = isDon ? donSideMat : kaSideMat;
    const faceMat = isDon ? (isBig ? donFaceBigMat : donFaceSmallMat) : (isBig ? kaFaceBigMat : kaFaceSmallMat);
    const disc = new THREE.Mesh(discGeo, [sideMat, faceMat, faceMat]);
    disc.rotation.z = Math.PI / 2; // Orient eyes upright at top and 咚/咔 upright at bottom!
    const rim = new THREE.Mesh(isBig ? noteRimBigGeo : noteRimSmallGeo, isBig ? goldTrimMat : creamRimMat);
    rim.position.z = 0.015;
    grp.add(disc, rim);
  }

  notes3DGroup.add(grp);
  entry = { group: grp, disposableGeo };
  activeNoteMeshes.set(n.id, entry);
  return entry;
}

function removeTaikoNoteMesh(noteId) {
  const entry = activeNoteMeshes.get(noteId);
  if (entry) {
    notes3DGroup.remove(entry.group);
    if (entry.disposableGeo) entry.disposableGeo.dispose();
    activeNoteMeshes.delete(noteId);
  }
}

function clearAllTaikoNotes() {
  for (const [, entry] of activeNoteMeshes) {
    notes3DGroup.remove(entry.group);
    if (entry.disposableGeo) entry.disposableGeo.dispose();
  }
  activeNoteMeshes.clear();
}

// ============================================================
// 3D FIERY SHOCKWAVE RINGS, SPARKS, FLYING ORBS & SAKURA PETALS
// ============================================================
const fxGroup = new THREE.Group();
scene.add(fxGroup);

const shockwaves3D = [];
const sparks3D = [];
const flyingOrbs3D = [];
const shockRingGeo = new THREE.TorusGeometry(0.32, 0.048, 12, 32);
const sparkGeo = new THREE.OctahedronGeometry(0.065, 0);
const orbGeo = new THREE.SphereGeometry(0.14, 14, 12);

function spawn3DShockwave(worldPos, colorHex, maxScale = 3.2, tiltX = 0) {
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(shockRingGeo, mat);
  mesh.position.copy(worldPos);
  mesh.rotation.x = tiltX;
  fxGroup.add(mesh);
  shockwaves3D.push({ mesh, mat, life: 0.38, maxLife: 0.38, maxScale });
}

function spawn3DSparks(worldPos, colorHex, count = 16, speed = 4.6) {
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const sp = speed * (0.45 + Math.random() * 0.8);
    const mat = new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? 0xfef08a : colorHex,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const m = new THREE.Mesh(sparkGeo, mat);
    m.position.copy(worldPos);
    fxGroup.add(m);
    sparks3D.push({
      mesh: m,
      mat,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp + 2.2,
      vz: (Math.random() - 0.4) * 3.0,
      life: 0.45 + Math.random() * 0.3,
      maxLife: 0.75,
    });
  }
  while (sparks3D.length > 110) {
    const old = sparks3D.shift();
    fxGroup.remove(old.mesh);
    old.mat.dispose();
  }
}

function spawn3DFlyingOrb(colorHex) {
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const m = new THREE.Mesh(orbGeo, mat);
  m.position.set(HIT_X_3D, TRACK_Y, TRACK_Z + 0.15);
  fxGroup.add(m);
  flyingOrbs3D.push({
    mesh: m,
    mat,
    t: 0,
    dur: 0.52,
    p0: new THREE.Vector3(HIT_X_3D, TRACK_Y, TRACK_Z + 0.15),
    pc: new THREE.Vector3(-1.4, TRACK_Y + 2.1, TRACK_Z + 0.4),
    p1: new THREE.Vector3(-3.6, 4.15, 0.6),
  });
}

// Floating 3D Sakura Petals / Fever Embers
const petalGeo = new THREE.PlaneGeometry(0.14, 0.08);
const petalNormalMat = new THREE.MeshBasicMaterial({ color: 0xfda4af, side: THREE.DoubleSide, transparent: true, opacity: 0.72 });
const petalFeverMat = new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending });
const petals3D = [];
for (let i = 0; i < 42; i++) {
  const m = new THREE.Mesh(petalGeo, petalNormalMat);
  m.position.set((Math.random() - 0.5) * 14, 0.5 + Math.random() * 6.2, -5 + Math.random() * 9);
  scene.add(m);
  petals3D.push({
    mesh: m,
    vx: -0.45 - Math.random() * 0.55,
    vy: -0.35 - Math.random() * 0.45,
    vz: (Math.random() - 0.5) * 0.25,
    vrx: (Math.random() - 0.5) * 3.5,
    vry: (Math.random() - 0.5) * 3.5,
  });
}

// ============================================================
// OPEN-SOURCE 3D MODEL BANK (POLY HAVEN + QUATERNIUS STAGED)
// ============================================================
const modelBank = {
  lantern: null,
  brassLantern: null,
  bamboo: null,
  pine: null,
  bonfire: null,
  barrel: null,
};

function populateShrineScenery() {
  // 1) Attach Poly Haven Lantern_01 along the curved overhead festival rope
  if (modelBank.lantern) {
    for (const hl of hangingLanternPivots) {
      while (hl.slot.children.length > 0) hl.slot.remove(hl.slot.children[0]);
      const lantern = fitModel(modelBank.lantern, 0.92, { groundBottom: false, rotY: hl.idx * 0.8, castShadow: false });
      lantern.position.y = -0.48;
      lantern.traverse((o) => {
        if (o.isMesh && o.material) {
          o.material = o.material.clone();
          o.material.emissive = new THREE.Color(hl.idx % 2 === 0 ? 0xf43f5e : 0xf97316);
          o.material.emissiveIntensity = 0.55;
        }
      });
      hl.slot.add(lantern);
    }
  }

  // 2) Populate courtyard & stage wings with verified open-source 3D models
  while (sceneryGroup.children.length > 0) sceneryGroup.remove(sceneryGroup.children[0]);

  // Poly Haven brass_diya_lantern glowing on stage front corners
  if (modelBank.brassLantern) {
    for (const side of [-1, 1]) {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.55, 0.66), darkWoodMat);
      ped.position.set(side * 3.65, 0.275, 2.1);
      sceneryGroup.add(ped);

      const diya = fitModel(modelBank.brassLantern, 0.92, { groundBottom: true, rotY: side * 0.5, castShadow: false });
      diya.position.set(side * 3.65, 0.55, 2.1);
      diya.traverse((o) => {
        if (o.isMesh && o.material) {
          o.material = o.material.clone();
          o.material.emissive = new THREE.Color(0xd97706);
          o.material.emissiveIntensity = 0.25;
        }
      });
      sceneryGroup.add(diya);

      // Subtle warm glowing oil flame nestled inside the brass lantern body
      const flame = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending })
      );
      flame.position.set(side * 3.65, 0.84, 2.1);
      sceneryGroup.add(flame);
    }
  }

  // Quaternius Bamboo_1 framing left & right edges of the matsuri shrine stage
  if (modelBank.bamboo) {
    const bambooSpots = [
      [-6.1, -3.2, 5.2], [-6.8, -1.2, 5.8], [-5.4, -5.8, 5.6],
      [6.1, -3.2, 5.4], [6.8, -1.2, 5.8], [5.4, -5.8, 5.6],
    ];
    bambooSpots.forEach(([x, z, h], idx) => {
      const b = fitModel(modelBank.bamboo, h, { groundBottom: true, rotY: idx * 1.15, castShadow: false });
      b.position.set(x, -0.35, z);
      sceneryGroup.add(b);
    });
  }

  // Quaternius PineTree_1 silhouetted behind the vermilion Torii gate
  if (modelBank.pine) {
    const pineSpots = [
      [-8.2, -9.8, 9.2], [-4.8, -11.5, 10.4], [4.8, -11.5, 10.2], [8.2, -9.8, 9.4],
      [-11.2, -7.2, 8.6], [11.2, -7.2, 8.8],
    ];
    pineSpots.forEach(([x, z, h], idx) => {
      const p = fitModel(modelBank.pine, h, { groundBottom: true, rotY: idx * 0.9, castShadow: false });
      p.position.set(x, -0.7, z);
      sceneryGroup.add(p);
    });
  }

  // Stage-2 Quaternius Bonfire_Lit matsuri fire braziers on left/right rear stage corners
  if (modelBank.bonfire) {
    for (const side of [-1, 1]) {
      const fire = fitModel(modelBank.bonfire, 1.55, { groundBottom: true, rotY: side * 0.7, castShadow: false });
      fire.position.set(side * 5.2, 0.0, -4.4);
      sceneryGroup.add(fire);
    }
  }

  // Stage-2 Poly Haven Barrel_01 decorative festival sake barrels
  if (modelBank.barrel) {
    for (const side of [-1, 1]) {
      const bar1 = fitModel(modelBank.barrel, 1.15, { groundBottom: true, rotY: side * 0.6, castShadow: false });
      bar1.position.set(side * 5.4, 0, -1.2);
      const bar2 = fitModel(modelBank.barrel, 1.15, { groundBottom: true, rotY: side * 1.3, castShadow: false });
      bar2.position.set(side * 5.85, 0, -2.35);
      sceneryGroup.add(bar1, bar2);
    }
  }
}

async function loadOpenSourceAssets() {
  const loadGltf = (url) => gltfLoader.loadAsync(url).then((g) => g.scene).catch((e) => {
    console.warn('3D load fail:', url, e);
    return null;
  });
  const loadTex = (url, repX, repY, srgb) => texLoader.loadAsync(url).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }).catch(() => null);

  // Stage 1: Hero festival lanterns + Bamboo + Pines + Night Shrine HDRI!
  await Promise.all([
    loadGltf(`${PH_CDN}/Models/gltf/1k/Lantern_01/Lantern_01_1k.gltf`).then((s) => { modelBank.lantern = s; populateShrineScenery(); }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/brass_diya_lantern/brass_diya_lantern_1k.gltf`).then((s) => { modelBank.brassLantern = s; populateShrineScenery(); }),
    loadGltf(`${QUAT_CDN}/crops_pack/Bamboo_1.glb`).then((s) => { modelBank.bamboo = s; populateShrineScenery(); }),
    loadGltf(`${QUAT_CDN}/nature_pack/PineTree_1.glb`).then((s) => { modelBank.pine = s; populateShrineScenery(); }),
    new HDRLoader()
      .setCrossOrigin('anonymous')
      .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/dikhololo_night_1k.hdr`)
      .then((hdrTex) => {
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        scene.environment = pmrem.fromEquirectangular(hdrTex).texture;
        scene.environmentIntensity = 0.95;
        scene.background = hdrTex;
        scene.backgroundBlurriness = 0.05;
        scene.backgroundIntensity = 0.38;
      })
      .catch(() => {}),
  ]);

  if (loadingPill) loadingPill.hidden = true;

  // Stage 2 (after Stage 1 completes): Poly Haven wood plank PBR maps + Bonfire + Sake Barrels!
  Promise.all([
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_plank_wall/wood_plank_wall_diff_1k.jpg`, 4, 3, true).then((t) => {
      if (t) { stageDeckMat.map = t; stageDeckMat.color.setHex(0xd6b89c); stageDeckMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_plank_wall/wood_plank_wall_nor_gl_1k.jpg`, 4, 3, false).then((t) => {
      if (t) { stageDeckMat.normalMap = t; stageDeckMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/dark_wooden_planks/dark_wooden_planks_diff_1k.jpg`, 2, 2, true).then((t) => {
      if (t) { darkWoodMat.map = t; darkWoodMat.color.setHex(0xc8b2a2); darkWoodMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/dark_wooden_planks/dark_wooden_planks_nor_gl_1k.jpg`, 2, 2, false).then((t) => {
      if (t) { darkWoodMat.normalMap = t; darkWoodMat.needsUpdate = true; }
    }),
    loadGltf(`${QUAT_CDN}/medieval_village_pack/Bonfire_Lit.glb`).then((s) => { modelBank.bonfire = s; populateShrineScenery(); }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/Barrel_01/Barrel_01_1k.gltf`).then((s) => { modelBank.barrel = s; populateShrineScenery(); }),
  ]);
}
loadOpenSourceAssets();

// ============================================================
// SONG SELECTION, RESIZE & PROJECTION
// ============================================================
function renderSongList() {
  songListEl.innerHTML = '';
  TAIKO_SONGS.forEach((song, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'song-card' + (idx === state.selectedSongIdx ? ' active' : '');
    const stars = '★'.repeat(song.stars) + '☆'.repeat(5 - song.stars);
    btn.innerHTML = `
      <div>
        <div class="song-card-title">
          <span style="color:${song.themeColor}">●</span> ${song.title}
        </div>
        <div class="song-card-sub">${song.subtitle}</div>
      </div>
      <div class="song-card-right">
        <div class="song-stars">${stars}</div>
        <div class="song-bpm">${song.bpm} BPM · ${Math.round(song.durationSec)}s</div>
      </div>
    `;
    btn.addEventListener('click', () => {
      state.selectedSongIdx = idx;
      shell.sfx.chime(idx * 2 + 2);
      renderSongList();
    });
    songListEl.appendChild(btn);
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

const tmpProj = new THREE.Vector3();
function projectWorldToHud(wx, wy, wz) {
  tmpProj.set(wx, wy, wz).project(camera);
  return {
    x: (tmpProj.x * 0.5 + 0.5) * state.width,
    y: (-tmpProj.y * 0.5 + 0.5) * state.height,
  };
}

// ============================================================
// VoiceStick GameShell & 6-Axis IMU Integration (Preserved 100%)
// ============================================================
const strikeDetector = new TaikoStrikeDetector((hitType) => {
  if (shell.calibOpen) return;
  if (state.mode === 'playing') {
    handleStrike(hitType);
  }
});

const shell = new VoiceStickGameShell({
  title: '3D 体感太鼓达人',
  subtitle: 'TAIKO BEATS 3D PBR',
  roles: ['racket'],
  accent: '#f43f5e',
  controlsHint: 'StickS3：下挥急停 正面=咚(红) / 斜角=咔(蓝) · 语音键=咚 侧键=咔 ｜ 键盘：F/J=咚 · D/K=咔',
  onSample: (_sample, _role, tracker) => {
    state.liveRoll = tracker.roll;
    strikeDetector.push(tracker, performance.now());
  },
  onButton: ({ button, action }) => {
    if (action !== 'down' || shell.calibOpen) return;
    if (state.mode === 'playing') {
      if (button === 'primary') handleStrike('don');
      else if (button === 'secondary') handleStrike('ka');
    }
  },
});

function syncMute() {
  audio.setMuted(shell.sfx.muted);
}

// ============================================================
// GAMEPLAY START / STRIKE JUDGMENT / FINISH (Preserved 100%)
// ============================================================
function startSong(idx = state.selectedSongIdx) {
  state.selectedSongIdx = idx;
  const template = TAIKO_SONGS[idx];
  state.song = template;
  state.notes = template.notes.map((n) => ({ ...n, judged: false, hit: false, hits: 0, done: false }));
  state.score = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.perfect = 0;
  state.good = 0;
  state.miss = 0;
  state.rollHits = 0;
  state.soul = 18;
  state.fever = false;
  state.judgeAlpha = 0;
  state.comboBannerAlpha = 0;
  state.activeRollAlpha = 0;
  state.mode = 'playing';

  clearAllTaikoNotes();

  hudSongName.textContent = template.title;
  hudBpm.textContent = `${template.bpm} BPM`;
  updateHudDom();

  startOverlay.hidden = true;
  resultOverlay.hidden = true;
  playHud.hidden = false;

  syncMute();
  audio.start(template);
}

function triggerJudge(text, sub, color) {
  state.judgeText = text;
  state.judgeSub = sub;
  state.judgeColor = color;
  state.judgeAlpha = 1;
  state.judgeScale = 1.45;
}

function addSoul(delta) {
  const wasFever = state.fever;
  state.soul = Math.max(0, Math.min(100, state.soul + delta));
  state.fever = state.soul >= 80;
  if (!wasFever && state.fever) {
    audio.playFeverChime();
    state.comboBanner = '🔥 魂 FEVER TIME! 🔥';
    state.comboBannerAlpha = 1.4;
  }
}

function handleStrike(type) {
  if (state.mode !== 'playing') return;
  syncMute();

  const isDon = type === 'don';
  if (isDon) state.drumDonFlash = 1.0;
  else state.drumKaFlash = 1.0;
  state.drumScale = 1.09;
  state.drumRecoil = 1.0;

  if (state.nextBachiSide === 0) {
    state.leftBachiAnim = 1.0;
    state.leftBachiType = type;
  } else {
    state.rightBachiAnim = 1.0;
    state.rightBachiType = type;
  }
  state.nextBachiSide ^= 1;

  // Immediate fiery 3D shockwave ring on centerpiece Taiko drumhead!
  const drumImpactPos = new THREE.Vector3(0, 1.38, 3.58);
  spawn3DShockwave(drumImpactPos, isDon ? 0xf43f5e : 0x38bdf8, isDon ? 2.9 : 3.4, -0.58);
  spawn3DSparks(drumImpactPos, isDon ? 0xfb7185 : 0x38bdf8, 12, 3.6);

  const songTime = audio.getSongTime() + state.offsetMs / 1000;
  const hitWorldPos = new THREE.Vector3(HIT_X_3D, TRACK_Y, TRACK_Z + 0.1);

  // 1. Check active golden drumroll first
  const activeRoll = state.notes.find(
    (n) => n.type === 'roll' && songTime >= n.time - 0.08 && songTime <= n.endTime + 0.08
  );
  if (activeRoll) {
    if (isDon) audio.playDon(false);
    else audio.playKa(false);
    activeRoll.hits++;
    state.rollHits++;
    state.score += state.fever ? 180 : 120;
    addSoul(0.9);
    state.activeRollHits = activeRoll.hits;
    state.activeRollAlpha = 1.1;
    state.screenShake = Math.max(state.screenShake, 0.07);
    spawn3DShockwave(hitWorldPos, 0xfde047, 2.8, 0);
    spawn3DSparks(hitWorldPos, 0xfde047, 14, 4.4);
    updateHudDom();
    return;
  }

  // 2. Find closest unjudged note within timing window
  let best = null;
  let bestAbs = Infinity;
  for (const n of state.notes) {
    if (n.judged || n.type === 'roll') continue;
    const dt = songTime - n.time;
    const adt = Math.abs(dt);
    if (adt <= WIN_MISS && adt < bestAbs) {
      best = n;
      bestAbs = adt;
    }
  }

  if (!best) {
    if (isDon) audio.playDon(false);
    else audio.playKa(false);
    return;
  }

  const noteWantsDon = best.type === 'don' || best.type === 'big_don';
  const isBig = best.type === 'big_don' || best.type === 'big_ka';
  if (isDon) audio.playDon(isBig);
  else audio.playKa(isBig);

  if (noteWantsDon !== isDon) {
    best.judged = true;
    best.hit = false;
    removeTaikoNoteMesh(best.id);
    state.miss++;
    state.combo = 0;
    addSoul(-3.5);
    state.screenShake = 0.14;
    triggerJudge('不可', noteWantsDon ? '应敲红咚!' : '应敲蓝咔!', '#f87171');
    updateHudDom();
    return;
  }

  best.judged = true;
  best.hit = true;
  removeTaikoNoteMesh(best.id);
  const delta = songTime - best.time;
  const timingHint = Math.abs(delta) < 0.022 ? '' : delta < 0 ? '偏早 FAST' : '偏晚 SLOW';

  const bigMult = isBig ? 1.5 : 1.0;
  const feverMult = state.fever ? 1.25 : 1.0;

  if (bestAbs <= WIN_PERFECT) {
    state.perfect++;
    state.combo++;
    const comboMult = 1 + Math.min(1.5, Math.floor(state.combo / 10) * 0.15);
    state.score += Math.round(300 * bigMult * comboMult * feverMult);
    addSoul(isBig ? 4.2 : 2.8);
    state.screenShake = isBig ? 0.18 : 0.09;
    triggerJudge('良 PERFECT', timingHint, '#fde047');
    spawn3DShockwave(hitWorldPos, 0xfde047, isBig ? 4.2 : 3.2, 0);
    spawn3DShockwave(hitWorldPos, isDon ? 0xf43f5e : 0x38bdf8, isBig ? 3.5 : 2.5, 0);
    spawn3DSparks(hitWorldPos, isDon ? 0xfb7185 : 0x38bdf8, isBig ? 24 : 16, isBig ? 5.8 : 4.6);
    spawn3DFlyingOrb(isDon ? 0xf43f5e : 0x38bdf8);
  } else if (bestAbs <= WIN_GOOD) {
    state.good++;
    state.combo++;
    const comboMult = 1 + Math.min(1.5, Math.floor(state.combo / 10) * 0.15);
    state.score += Math.round(150 * bigMult * comboMult * feverMult);
    addSoul(isBig ? 2.2 : 1.4);
    triggerJudge('可 GOOD', timingHint, '#38bdf8');
    spawn3DShockwave(hitWorldPos, 0xe0f2fe, 2.3, 0);
    spawn3DSparks(hitWorldPos, 0xe0f2fe, 10, 3.8);
    spawn3DFlyingOrb(isDon ? 0xf43f5e : 0x38bdf8);
  } else {
    state.miss++;
    state.combo = 0;
    addSoul(-4.0);
    state.screenShake = 0.11;
    triggerJudge('不可 MISS', timingHint, '#f87171');
  }

  if (state.combo > state.maxCombo) state.maxCombo = state.combo;
  if (state.combo > 0 && (state.combo === 10 || state.combo === 30 || state.combo === 50 || state.combo % 50 === 0)) {
    state.comboBanner = `✨ ${state.combo} COMBO! ✨`;
    state.comboBannerAlpha = 1.25;
  }

  updateHudDom();
}

function updateHudDom() {
  hudScore.textContent = String(state.score).padStart(6, '0');
  hudCombo.textContent = String(state.combo);
  hudSoulPct.textContent = `${Math.round(state.soul)}%`;
  hudSoulFill.style.width = `${state.soul.toFixed(1)}%`;
  hudSoulFill.classList.toggle('fever', state.fever);
  hudSoulLabel.textContent = state.fever ? '🔥 魂 FEVER! (1.25x)' : '魂 · SOUL GAUGE';
}

function finishSong() {
  audio.stop();
  state.mode = 'result';
  playHud.hidden = true;
  resultOverlay.hidden = false;
  clearAllTaikoNotes();

  const totalJudged = Math.max(1, state.perfect + state.good + state.miss);
  const acc = ((state.perfect + state.good * 0.55) / totalJudged) * 100;
  const fullCombo = state.miss === 0 && totalJudged > 0;
  const cleared = state.soul >= 75;

  let rank = 'D';
  if (acc >= 94 && cleared) rank = 'S';
  else if (acc >= 85 && cleared) rank = 'A';
  else if (acc >= 72) rank = 'B';
  else if (acc >= 55) rank = 'C';

  document.getElementById('resSongTitle').textContent = state.song.title;
  document.getElementById('resRank').textContent = rank;
  document.getElementById('resScore').textContent = state.score.toLocaleString();
  document.getElementById('resAcc').textContent = `精准度 ${acc.toFixed(1)}% · 最大连击 ${state.maxCombo}`;
  document.getElementById('resPerfect').textContent = state.perfect;
  document.getElementById('resGood').textContent = state.good;
  document.getElementById('resMiss').textContent = state.miss;
  document.getElementById('resRoll').textContent = state.rollHits;

  const badge = document.getElementById('resClearBadge');
  if (fullCombo) {
    badge.textContent = '👑 FULL COMBO 全连冠绝祭典!';
    badge.style.color = '#fde047';
    badge.style.borderColor = '#fde047';
    shell.sfx.fanfare();
  } else if (cleared) {
    badge.textContent = '🎆 祭典演出圆满通关 CLEAR!';
    badge.style.color = '#34f5a8';
    badge.style.borderColor = '#34f5a8';
    shell.sfx.fanfare();
  } else {
    badge.textContent = '🏮 继续磨炼鼓技 · TRY AGAIN';
    badge.style.color = '#fbbf24';
    badge.style.borderColor = '#fbbf24';
    shell.sfx.chime(0);
  }
}

// ============================================================
// KEYBOARD & 3D RAYCASTER CLICK/TAP FALLBACK
// ============================================================
window.addEventListener('keydown', (e) => {
  if (e.repeat || shell.calibOpen) return;
  if (state.mode === 'playing') {
    if (e.code === 'KeyF' || e.code === 'KeyJ') {
      e.preventDefault();
      handleStrike('don');
    } else if (e.code === 'KeyD' || e.code === 'KeyK') {
      e.preventDefault();
      handleStrike('ka');
    } else if (e.code === 'Escape') {
      backToMenu();
    }
  } else if (state.mode === 'menu' && (e.code === 'Space' || e.code === 'Enter')) {
    e.preventDefault();
    startSong(state.selectedSongIdx);
  }
});

const raycaster = new THREE.Raycaster();
const ndcPointer = new THREE.Vector2();
glCanvas.addEventListener('pointerdown', (e) => {
  if (state.mode !== 'playing' || shell.calibOpen) return;
  ndcPointer.set((e.clientX / state.width) * 2 - 1, -(e.clientY / state.height) * 2 + 1);
  raycaster.setFromCamera(ndcPointer, camera);
  const hits = raycaster.intersectObjects([drumHeadMesh, kaRimMesh, barrelMesh], false);
  if (hits.length > 0) {
    handleStrike(hits[0].object === drumHeadMesh ? 'don' : 'ka');
    return;
  }
  // Fallback screen proximity around projected 3D drum center
  const dp = projectWorldToHud(0, 1.32, 3.35);
  const dist = Math.hypot(e.clientX - dp.x, e.clientY - dp.y);
  const rApprox = Math.min(state.width, state.height) * 0.16;
  if (dist <= rApprox * 0.78) handleStrike('don');
  else if (dist <= rApprox * 1.45) handleStrike('ka');
});

function backToMenu() {
  audio.stop();
  state.mode = 'menu';
  clearAllTaikoNotes();
  playHud.hidden = true;
  resultOverlay.hidden = true;
  startOverlay.hidden = false;
}

document.getElementById('btnStart').addEventListener('click', () => startSong(state.selectedSongIdx));
document.getElementById('btnPlayAgain').addEventListener('click', () => startSong(state.selectedSongIdx));
document.getElementById('btnBackSongs').addEventListener('click', backToMenu);
document.getElementById('btnRetry').addEventListener('click', () => startSong(state.selectedSongIdx));
document.getElementById('btnMenu').addEventListener('click', backToMenu);

const offsets = [0, -25, -50, 25, 50];
let offsetIdx = 0;
btnOffset.addEventListener('click', () => {
  offsetIdx = (offsetIdx + 1) % offsets.length;
  state.offsetMs = offsets[offsetIdx];
  const sign = state.offsetMs > 0 ? '+' : '';
  btnOffset.textContent = `⏱ 延迟 ${sign}${state.offsetMs}ms`;
});

// ============================================================
// MAIN 3D MATSURI STAGE SIMULATION & RENDER LOOP
// ============================================================
let lastFrameTime = performance.now();

function loop(nowMs) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameTime) / 1000));
  lastFrameTime = nowMs;
  state.totalTime += dt;

  syncMute();

  let songTime = 0;
  let beatPhase = state.totalTime * 2.0;
  if (state.mode === 'playing' && state.song) {
    audio.pump();
    songTime = audio.getSongTime() + state.offsetMs / 1000;
    const secPerBeat = 60 / state.song.bpm;
    beatPhase = Math.max(0, songTime / secPerBeat);

    for (const n of state.notes) {
      if (n.judged || n.type === 'roll') continue;
      if (songTime - n.time > WIN_MISS) {
        n.judged = true;
        n.hit = false;
        removeTaikoNoteMesh(n.id);
        state.miss++;
        state.combo = 0;
        addSoul(-4.2);
        triggerJudge('不可 MISS', '', '#f87171');
        updateHudDom();
      }
    }

    if (songTime > state.song.durationSec + 0.6) {
      finishSong();
    }
  }

  if (state.mode === 'playing') {
    const clampedRoll = Math.max(-1, Math.min(1, state.liveRoll));
    tiltNeedle.style.left = `${(50 + clampedRoll * 46).toFixed(1)}%`;
    const inKa = Math.abs(clampedRoll) >= 0.35;
    imuZoneTag.textContent = inKa ? '咔 边缘' : '咚 中心';
    imuZoneTag.className = inKa ? 'zone-ka' : 'zone-don';
    imuPeakDps.textContent = String(Math.round(strikeDetector.recentPeakDisplay));
  }

  // Decay interactive animations
  state.drumDonFlash = Math.max(0, state.drumDonFlash - dt * 5.2);
  state.drumKaFlash = Math.max(0, state.drumKaFlash - dt * 5.2);
  state.drumScale += (1 - state.drumScale) * Math.min(1, dt * 16);
  state.drumRecoil = Math.max(0, state.drumRecoil - dt * 8.5);
  state.leftBachiAnim = Math.max(0, state.leftBachiAnim - dt * 7.5);
  state.rightBachiAnim = Math.max(0, state.rightBachiAnim - dt * 7.5);
  state.screenShake = Math.max(0, state.screenShake - dt * 0.9);
  state.judgeAlpha = Math.max(0, state.judgeAlpha - dt * 1.9);
  state.judgeScale += (1 - state.judgeScale) * Math.min(1, dt * 15);
  state.comboBannerAlpha = Math.max(0, state.comboBannerAlpha - dt * 0.9);
  state.activeRollAlpha = Math.max(0, state.activeRollAlpha - dt * 1.5);

  // Animate swaying hanging Poly Haven festival lanterns & flickering warm lantern glow
  for (const hl of hangingLanternPivots) {
    hl.pivot.rotation.z = Math.sin(beatPhase * Math.PI + hl.idx * 0.95) * (state.fever ? 0.18 : 0.10);
  }
  const flicker = 0.92 + Math.sin(state.totalTime * 11) * 0.08;
  lanternLightL.intensity = (state.fever ? 32 : 22) * flicker;
  lanternLightR.intensity = (state.fever ? 32 : 22) * flicker;
  shrineBackLight.color.setHex(state.fever ? 0xfbbf24 : 0xf43f5e);
  shrineBackLight.intensity = state.fever ? 38 : 26;
  laneRailMat.color.setHex(state.fever ? 0xfbbf24 : 0xe11d48);
  laneRailMat.emissive.setHex(state.fever ? 0xd97706 : 0xbe123c);

  // Animate centerpiece 3D Taiko drum impact squash, emissive flashes & twin 3D bachi!
  const s = state.drumScale;
  drumPivot.scale.set(s, 1 / Math.sqrt(s), s);
  drumPivot.rotation.x = 0.72 + state.drumRecoil * 0.08;
  drumHeadMat.emissiveIntensity = state.drumDonFlash * 0.95;
  kaRimMat.emissiveIntensity = state.drumKaFlash * 1.65;
  drumAccentLight.color.setHex(
    state.drumDonFlash > state.drumKaFlash ? 0xf43f5e : state.drumKaFlash > 0.05 ? 0x38bdf8 : 0xfbbf24
  );
  drumAccentLight.intensity = 3.0 + Math.max(state.drumDonFlash, state.drumKaFlash) * 14;

  updateBachiPose(bachiLeft, -1, state.leftBachiAnim, state.leftBachiType);
  updateBachiPose(bachiRight, 1, state.rightBachiAnim, state.rightBachiType);

  // Pulse 3D target judgment ring
  const beatPulse = 1 + Math.pow(Math.max(0, Math.cos(beatPhase * Math.PI * 2)), 6) * 0.1;
  targetRingGroup.scale.setScalar(beatPulse);
  if (state.drumDonFlash > 0.08) {
    targetInnerDiscMat.color.setHex(0xf43f5e);
    targetInnerDiscMat.opacity = 0.28 + state.drumDonFlash * 0.45;
  } else if (state.drumKaFlash > 0.08) {
    targetInnerDiscMat.color.setHex(0x38bdf8);
    targetInnerDiscMat.opacity = 0.28 + state.drumKaFlash * 0.45;
  } else {
    targetInnerDiscMat.color.setHex(0xfffbeb);
    targetInnerDiscMat.opacity = 0.14;
  }

  // Update 3D scrolling beat grid bars & 3D rhythmic notes
  for (const bar of beatBarPool) bar.visible = false;
  if (state.mode === 'playing' && state.song) {
    const secPerBeat = 60 / state.song.bpm;
    const minBeat = Math.floor((songTime - 0.2) / secPerBeat);
    const maxBeat = Math.ceil((songTime + SCROLL_TIME + 0.2) / secPerBeat);
    let bi = 0;
    for (let b = minBeat; b <= maxBeat && bi < beatBarPool.length; b++) {
      if (b < 0) continue;
      const x = HIT_X_3D + (b * secPerBeat - songTime) * UNITS_PER_SEC;
      if (x < HIT_X_3D - 0.5 || x > SPAWN_X_3D + 0.4) continue;
      const bar = beatBarPool[bi++];
      bar.visible = true;
      bar.position.set(x, 0, -0.11);
      bar.material = b % 4 === 0 ? barMajorMat : barMinorMat;
    }

    for (let i = state.notes.length - 1; i >= 0; i--) {
      const n = state.notes[i];
      if (n.type === 'roll') {
        const xStart = HIT_X_3D + (n.time - songTime) * UNITS_PER_SEC;
        const xEnd = HIT_X_3D + (n.endTime - songTime) * UNITS_PER_SEC;
        if (xEnd < HIT_X_3D - 0.9 || xStart > SPAWN_X_3D + 0.8) {
          removeTaikoNoteMesh(n.id);
          continue;
        }
        const len = Math.max(0.2, xEnd - xStart);
        const entry = getOrCreateTaikoNoteMesh(n, len);
        entry.group.position.set((xStart + xEnd) * 0.5, 0, 0.04);
        continue;
      }

      if (n.judged) {
        removeTaikoNoteMesh(n.id);
        continue;
      }
      const x = HIT_X_3D + (n.time - songTime) * UNITS_PER_SEC;
      if (x < HIT_X_3D - 0.85 || x > SPAWN_X_3D + 0.75) {
        removeTaikoNoteMesh(n.id);
        continue;
      }
      const entry = getOrCreateTaikoNoteMesh(n);
      // Earlier notes render slightly closer in +Z so they never z-fight!
      const zLayer = 0.06 + (1 - Math.min(1, Math.max(0, (x - HIT_X_3D) / (SPAWN_X_3D - HIT_X_3D)))) * 0.12;
      entry.group.position.set(x, Math.sin(beatPhase * Math.PI * 2 + n.id) * 0.025, zLayer);
    }
  }

  // Update 3D shockwave rings, sparks, flying orbs & falling sakura petals
  for (let i = shockwaves3D.length - 1; i >= 0; i--) {
    const sw = shockwaves3D[i];
    sw.life -= dt;
    if (sw.life <= 0) {
      fxGroup.remove(sw.mesh);
      sw.mat.dispose();
      shockwaves3D.splice(i, 1);
      continue;
    }
    const t = 1 - sw.life / sw.maxLife;
    sw.mesh.scale.setScalar(1 + t * sw.maxScale);
    sw.mat.opacity = (1 - t) * 0.9;
  }

  for (let i = sparks3D.length - 1; i >= 0; i--) {
    const sp = sparks3D[i];
    sp.life -= dt;
    if (sp.life <= 0) {
      fxGroup.remove(sp.mesh);
      sp.mat.dispose();
      sparks3D.splice(i, 1);
      continue;
    }
    sp.vy -= 10.5 * dt;
    sp.mesh.position.x += sp.vx * dt;
    sp.mesh.position.y += sp.vy * dt;
    sp.mesh.position.z += sp.vz * dt;
    sp.mesh.rotation.x += dt * 8;
    sp.mesh.rotation.y += dt * 7;
    sp.mat.opacity = Math.max(0, sp.life / sp.maxLife);
  }

  for (let i = flyingOrbs3D.length - 1; i >= 0; i--) {
    const ob = flyingOrbs3D[i];
    ob.t += dt / ob.dur;
    if (ob.t >= 1) {
      fxGroup.remove(ob.mesh);
      ob.mat.dispose();
      flyingOrbs3D.splice(i, 1);
      continue;
    }
    const u = 1 - ob.t;
    ob.mesh.position.set(
      u * u * ob.p0.x + 2 * u * ob.t * ob.pc.x + ob.t * ob.t * ob.p1.x,
      u * u * ob.p0.y + 2 * u * ob.t * ob.pc.y + ob.t * ob.t * ob.p1.y,
      u * u * ob.p0.z + 2 * u * ob.t * ob.pc.z + ob.t * ob.t * ob.p1.z
    );
    ob.mesh.scale.setScalar(1 - ob.t * 0.45);
    ob.mat.opacity = 1 - ob.t * 0.5;
  }

  const petalSpeed = state.fever ? 1.9 : 1.0;
  for (const p of petals3D) {
    p.mesh.material = state.fever ? petalFeverMat : petalNormalMat;
    p.mesh.position.x += p.vx * dt * petalSpeed;
    p.mesh.position.y += p.vy * dt * petalSpeed;
    p.mesh.position.z += p.vz * dt;
    p.mesh.rotation.x += p.vrx * dt;
    p.mesh.rotation.y += p.vry * dt;
    if (p.mesh.position.y < -0.3 || p.mesh.position.x < -7.5) {
      p.mesh.position.set(5 + Math.random() * 4, 5.5 + Math.random() * 2, -4 + Math.random() * 7);
    }
  }

  // Camera subtle impact shake
  const shX = (Math.random() - 0.5) * state.screenShake;
  const shY = (Math.random() - 0.5) * state.screenShake;
  camera.position.set(shX, 3.18 + shY, 7.15);
  camera.lookAt(0, 1.72, -1.2);

  renderer.render(scene, camera);

  // Render crisp 2D HUD callouts & drum key legend on #hud-canvas
  hctx.clearRect(0, 0, state.width, state.height);

  const hit2d = projectWorldToHud(HIT_X_3D, TRACK_Y, TRACK_Z);
  const drum2d = projectWorldToHud(0, 0.72, 3.35);

  if (state.judgeAlpha > 0.02) {
    hctx.save();
    hctx.translate(hit2d.x, hit2d.y - 68 - (1 - state.judgeAlpha) * 20);
    hctx.scale(state.judgeScale, state.judgeScale);
    hctx.globalAlpha = Math.min(1, state.judgeAlpha);
    hctx.font = '900 30px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.strokeStyle = 'rgba(20, 8, 16, 0.92)';
    hctx.lineWidth = 6;
    hctx.strokeText(state.judgeText, 0, 0);
    hctx.fillStyle = state.judgeColor;
    hctx.fillText(state.judgeText, 0, 0);
    if (state.judgeSub) {
      hctx.font = '700 13px -apple-system, sans-serif';
      hctx.fillStyle = '#e2e8f0';
      hctx.fillText(state.judgeSub, 0, 22);
    }
    hctx.restore();
  }

  if (state.activeRollAlpha > 0.02) {
    hctx.save();
    hctx.globalAlpha = Math.min(1, state.activeRollAlpha);
    hctx.font = '900 32px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.fillStyle = '#fde047';
    hctx.strokeStyle = '#451a03';
    hctx.lineWidth = 6;
    const txt = `连打 ×${state.activeRollHits}!`;
    hctx.strokeText(txt, hit2d.x + 125, hit2d.y - 72);
    hctx.fillText(txt, hit2d.x + 125, hit2d.y - 72);
    hctx.restore();
  }

  if (state.comboBannerAlpha > 0.02) {
    hctx.save();
    hctx.globalAlpha = Math.min(1, state.comboBannerAlpha);
    hctx.font = '900 36px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.strokeStyle = 'rgba(24, 8, 18, 0.9)';
    hctx.lineWidth = 7;
    hctx.strokeText(state.comboBanner, state.width * 0.5, state.height * 0.25);
    hctx.fillStyle = '#fef08a';
    hctx.fillText(state.comboBanner, state.width * 0.5, state.height * 0.25);
    hctx.restore();
  }

  // Subtle floating key hints near 3D Taiko drum during play
  if (state.mode === 'playing') {
    hctx.save();
    hctx.font = '800 13px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.strokeStyle = 'rgba(12, 6, 14, 0.85)';
    hctx.lineWidth = 4;
    const lbl = '红咚 F / J (中心)   ·   蓝咔 D / K (鼓边)';
    const ly = Math.min(state.height - 54, drum2d.y + 82);
    hctx.strokeText(lbl, state.width * 0.5, ly);
    hctx.fillStyle = 'rgba(255, 247, 237, 0.88)';
    hctx.fillText(lbl, state.width * 0.5, ly);
    hctx.restore();
  }

  // Song progress bar along bottom edge
  if (state.mode === 'playing' && state.song) {
    const pct = Math.max(0, Math.min(1, songTime / state.song.durationSec));
    hctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    hctx.fillRect(0, state.height - 5, state.width, 5);
    hctx.fillStyle = '#fbbf24';
    hctx.fillRect(0, state.height - 5, state.width * pct, 5);
  }
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();
renderSongList();
requestAnimationFrame(loop);
