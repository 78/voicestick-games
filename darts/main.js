// 体感飞镖 501 3D PBR (British Pub Dart Lounge 3D)
// 100% Verified Open-Source 3D Models & Poly Haven PBR/HDRI:
// - Hero Dartboard: Poly Haven CC0 dartboard (8k geometry + 1k PBR sisal/metal maps)
// - HDRI: Poly Haven CC0 billiard_hall_1k.hdr
// - Pub Wall & Floor PBR: Poly Haven CC0 wood_plank_wall & dark_wooden_planks
// - Pub Props: Poly Haven CC0 Lantern_01, bar_chair_round_01, Barrel_01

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

const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const BEST_KEY = 'voicestick_darts_best_v1';

// Radial ring boundaries normalized to Double-Outer wire = 1.0 (matched to Poly Haven regulation bristle dartboard!)
const R_INNER_BULL = 0.044;
const R_OUTER_BULL = 0.104;
const R_TRIPLE_IN = 0.578;
const R_TRIPLE_OUT = 0.642;
const R_DOUBLE_IN = 0.932;
const R_DOUBLE_OUT = 1.000;

// 3D Dartboard physical constants (mounted centered on British pub back wall z=0)
const BOARD_CX = 0.04;
const BOARD_CY = 0.08;
const BOARD_TOTAL_RADIUS = 0.94;   // scaled radius of Poly Haven dartboard (raw 0.22535m)
const SCORE_RADIUS_RATIO = 0.752;  // regulation 170mm / 225.5mm double-outer wire ratio!
const SCORE_RADIUS = BOARD_TOTAL_RADIUS * SCORE_RADIUS_RATIO;
const BOARD_DEPTH = BOARD_TOTAL_RADIUS * (0.0398 / 0.22535);
const BOARD_MOUNT_Z = 0.08;
const BOARD_FACE_Z = BOARD_MOUNT_Z + BOARD_DEPTH;

// DOM Refs (100% preserved)
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('darts-loading');

const hudPanel = document.getElementById('hud-panel');
const hudRight = document.getElementById('hud-right');
const hudMode = document.getElementById('hud-mode');
const hudScore = document.getElementById('hud-score');
const hudRound = document.getElementById('hud-round');
const hudThrown = document.getElementById('hud-thrown');
const hudAvg = document.getElementById('hud-avg');
const checkoutHint = document.getElementById('checkout-hint');
const dartCallout = document.getElementById('dart-callout');
const slotEls = [
  document.getElementById('slot-0'),
  document.getElementById('slot-1'),
  document.getElementById('slot-2'),
];

const startOverlay = document.getElementById('start-overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayDesc = document.getElementById('overlay-desc');
const resultBox = document.getElementById('result-box');
const modeGroup = document.getElementById('mode-group');
const btnStart = document.getElementById('btn-start');
const btnSwitchMode = document.getElementById('btn-switch-mode');
const btnRestart = document.getElementById('btn-restart');

let W = window.innerWidth;
let H = window.innerHeight;
let dpr = Math.min(window.devicePixelRatio || 1, 2);

// ==================== THREE.JS RENDERER & PUB LOUNGE SCENE ====================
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
scene.background = new THREE.Color(0x160e0a);
scene.fog = new THREE.FogExp2(0x140c08, 0.055);

const camera = new THREE.PerspectiveCamera(45, W / H, 0.08, 45);
camera.position.set(0, 0.08, 4.45);
camera.lookAt(BOARD_CX, BOARD_CY, BOARD_FACE_Z);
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

// Warm Cozy British Pub Lighting Rig
const ambientLight = new THREE.HemisphereLight(0xffe7c4, 0x2c180f, 0.95);
scene.add(ambientLight);

// Championship overhead brass gallery spotlight directly illuminating the bristle board!
const boardSpot = new THREE.SpotLight(0xfff4d8, 24.0, 12, Math.PI * 0.36, 0.45, 1.25);
boardSpot.position.set(BOARD_CX, 1.85, 2.05);
boardSpot.target.position.set(BOARD_CX, BOARD_CY, BOARD_FACE_Z);
boardSpot.castShadow = true;
boardSpot.shadow.mapSize.set(1024, 1024);
boardSpot.shadow.camera.near = 0.4;
boardSpot.shadow.camera.far = 8;
boardSpot.shadow.bias = -0.0005;
scene.add(boardSpot);
scene.add(boardSpot.target);

// Warm gallery key fill so dartboard sisal & metallic wires always pop crisply
const boardFill = new THREE.DirectionalLight(0xffeed4, 1.15);
boardFill.position.set(-1.2, 2.1, 3.8);
scene.add(boardFill);

// Warm flanking amber pub lantern lights
const leftLanternLight = new THREE.PointLight(0xffaa4c, 6.2, 9.5, 1.45);
leftLanternLight.position.set(-2.35, 0.65, 0.65);
scene.add(leftLanternLight);

const rightLanternLight = new THREE.PointLight(0xffaa4c, 6.2, 9.5, 1.45);
rightLanternLight.position.set(2.42, 0.65, 0.65);
scene.add(rightLanternLight);

// Subtle warm rim light for player's held metallic dart
const handFillLight = new THREE.PointLight(0xffe7c2, 2.4, 4.5, 1.5);
handFillLight.position.set(0.6, 0.9, 3.8);
scene.add(handFillLight);

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  // Frame full British pub dart cabinet, overhead brass lamp, flanking lanterns, wood wall & bar stools cleanly!
  const aspectFactor = Math.max(1, 1.42 / Math.max(0.7, camera.aspect));
  camera.position.set(0, 0.08, 4.45 * aspectFactor);
  camera.lookAt(BOARD_CX, BOARD_CY, BOARD_FACE_Z);
  camera.updateProjectionMatrix();

  hudCanvas.width = Math.round(W * dpr);
  hudCanvas.height = Math.round(H * dpr);
  hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// ==================== TEXTURE GENERATORS & PUB ARCHITECTURE ====================
function makeWoodPlankFallback(baseHex, grainHex) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = baseHex;
  g.fillRect(0, 0, 512, 512);
  for (let p = 0; p < 6; p++) {
    const y0 = p * (512 / 6);
    g.fillStyle = p % 2 === 0 ? 'rgba(255,215,170,0.04)' : 'rgba(0,0,0,0.08)';
    g.fillRect(0, y0, 512, 512 / 6);
    g.fillStyle = 'rgba(12, 6, 3, 0.6)';
    g.fillRect(0, y0, 512, 3);
  }
  for (let i = 0; i < 180; i++) {
    g.fillStyle = grainHex;
    g.fillRect(0, Math.random() * 512, 512, 1 + Math.random() * 2.5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeChalkboardTexture(title, lines) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#181c1a';
  g.fillRect(0, 0, 256, 512);
  // Subtle chalk dust smudge
  for (let i = 0; i < 650; i++) {
    g.fillStyle = `rgba(255,255,255,${(Math.random() * 0.03).toFixed(3)})`;
    g.fillRect(Math.random() * 256, Math.random() * 512, 8 + Math.random() * 22, 4);
  }
  g.strokeStyle = 'rgba(245, 240, 220, 0.55)';
  g.lineWidth = 3;
  g.strokeRect(14, 14, 228, 484);
  g.beginPath();
  g.moveTo(24, 72);
  g.lineTo(232, 72);
  g.stroke();

  g.fillStyle = '#fef3c7';
  g.font = '800 30px Georgia, serif';
  g.textAlign = 'center';
  g.fillText(title, 128, 54);

  g.font = '700 24px monospace';
  g.fillStyle = 'rgba(241, 245, 249, 0.82)';
  lines.forEach((ln, idx) => {
    g.fillText(ln, 128, 126 + idx * 54);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const pubWallMat = new THREE.MeshStandardMaterial({
  map: makeWoodPlankFallback('#3b2316', 'rgba(20, 9, 4, 0.16)'),
  color: 0xa67c5e,
  roughness: 0.82,
  metalness: 0.04,
});
const pubFloorMat = new THREE.MeshStandardMaterial({
  map: makeWoodPlankFallback('#291810', 'rgba(10, 5, 2, 0.22)'),
  color: 0x87644c,
  roughness: 0.78,
  metalness: 0.06,
});
const mahoganyMat = new THREE.MeshStandardMaterial({
  color: 0x3a1c11,
  roughness: 0.42,
  metalness: 0.08,
});
const brassMat = new THREE.MeshStandardMaterial({
  color: 0xd9a84e,
  metalness: 0.88,
  roughness: 0.22,
});

// British Pub Back Wall, Side Walls & Floor
const backWall = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 6.2), pubWallMat);
backWall.position.set(0, 0.3, 0);
backWall.receiveShadow = true;
scene.add(backWall);

const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 6.2), pubWallMat);
leftWall.rotation.y = Math.PI / 2;
leftWall.position.set(-4.1, 0.3, 3.2);
leftWall.receiveShadow = true;
scene.add(leftWall);

const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 6.2), pubWallMat);
rightWall.rotation.y = -Math.PI / 2;
rightWall.position.set(4.1, 0.3, 3.2);
rightWall.receiveShadow = true;
scene.add(rightWall);

const pubFloor = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 9.0), pubFloorMat);
pubFloor.rotation.x = -Math.PI / 2;
pubFloor.position.set(0, -1.85, 3.5);
pubFloor.receiveShadow = true;
scene.add(pubFloor);

// Wainscot Chair Rail & Crown Molding Trim
const railMesh = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.12, 0.10), mahoganyMat);
railMesh.position.set(0, -1.08, 0.05);
scene.add(railMesh);

// Handcrafted Mahogany Pub Dartboard Cabinet + Open Chalkboard Doors + Overhead Brass Lamp!
const cabinetGroup = new THREE.Group();
cabinetGroup.position.set(BOARD_CX, BOARD_CY, 0);
scene.add(cabinetGroup);

// Dark crimson felt backing inside cabinet behind dartboard
const feltBack = new THREE.Mesh(
  new THREE.BoxGeometry(2.30, 2.30, 0.07),
  new THREE.MeshStandardMaterial({ color: 0x3b0c12, roughness: 0.94 })
);
feltBack.position.set(0, 0, 0.035);
feltBack.receiveShadow = true;
cabinetGroup.add(feltBack);

// Outer cabinet frame beams
const frameTop = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.12, 0.18), mahoganyMat);
frameTop.position.set(0, 1.18, 0.09);
frameTop.castShadow = true;
const frameBot = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.12, 0.18), mahoganyMat);
frameBot.position.set(0, -1.18, 0.09);
frameBot.receiveShadow = true;
const frameLeft = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.38, 0.18), mahoganyMat);
frameLeft.position.set(-1.17, 0, 0.09);
const frameRight = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.38, 0.18), mahoganyMat);
frameRight.position.set(1.17, 0, 0.09);
cabinetGroup.add(frameTop, frameBot, frameLeft, frameRight);

// Open Hinged Side Chalkboard Doors (angled slightly forward toward viewer!)
function makeCabinetDoor(side, title, lines) {
  const doorPivot = new THREE.Group();
  doorPivot.position.set(side * 1.21, 0, 0.15);
  doorPivot.rotation.y = -side * 0.24;

  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.76, 2.26, 0.06), mahoganyMat);
  panel.position.set(side * 0.39, 0, 0);
  panel.castShadow = true;
  panel.receiveShadow = true;

  const chalkFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 2.02),
    new THREE.MeshStandardMaterial({ map: makeChalkboardTexture(title, lines), roughness: 0.9 })
  );
  chalkFace.position.set(side * 0.39, 0, 0.033);
  doorPivot.add(panel, chalkFace);

  // Brass hinges
  for (const hy of [-0.75, 0.75]) {
    const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.04), brassMat);
    hinge.position.set(0, hy, 0.03);
    doorPivot.add(hinge);
  }
  return doorPivot;
}
cabinetGroup.add(makeCabinetDoor(-1, 'HOME', ['501', '361', '221', '121', 'T20 · 180', 'BULL · 50']));
cabinetGroup.add(makeCabinetDoor(1, 'GUEST', ['501', '401', '261', '141', 'D20 · 40', 'PRO PUB']));

// Overhead Antique Brass Gallery Lamp shining down on the bristle dartboard
const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.62, 10), brassMat);
lampArm.rotation.x = Math.PI / 2 - 0.15;
lampArm.position.set(0, 1.38, 0.34);
const lampShade = new THREE.Mesh(
  new THREE.CylinderGeometry(0.075, 0.095, 0.64, 16, 1, false, 0, Math.PI),
  brassMat
);
lampShade.rotation.z = Math.PI / 2;
lampShade.rotation.y = Math.PI;
lampShade.position.set(0, 1.35, 0.62);
const lampBulb = new THREE.Mesh(
  new THREE.CylinderGeometry(0.03, 0.03, 0.52, 12),
  new THREE.MeshBasicMaterial({ color: 0xfff5d6 })
);
lampBulb.rotation.z = Math.PI / 2;
lampBulb.position.set(0, 1.33, 0.62);
cabinetGroup.add(lampArm, lampShade, lampBulb);

// ==================== POLY HAVEN CC0 3D DARTBOARD MOUNT ====================
const dartboardSlot = new THREE.Group();
dartboardSlot.position.set(BOARD_CX, BOARD_CY, BOARD_MOUNT_Z);
scene.add(dartboardSlot);

// Clean temporary placeholder cylinder ONLY for the first ~300ms while Poly Haven dartboard streams
const placeholderBoard = new THREE.Mesh(
  new THREE.CylinderGeometry(BOARD_TOTAL_RADIUS, BOARD_TOTAL_RADIUS, BOARD_DEPTH, 48),
  new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.9 })
);
placeholderBoard.rotation.x = Math.PI / 2;
placeholderBoard.position.z = BOARD_DEPTH * 0.5;
dartboardSlot.add(placeholderBoard);

const propsGroup = new THREE.Group();
scene.add(propsGroup);

function fitModel(srcScene, targetSize, { groundBottom = true, rotY = 0, castShadow = true } = {}) {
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
  const b2 = new THREE.Box3().setFromObject(inner);
  const c2 = new THREE.Vector3();
  b2.getCenter(c2);
  inner.position.x -= c2.x;
  inner.position.z -= c2.z;
  inner.position.y -= groundBottom ? b2.min.y : c2.y;
  inner.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = castShadow;
      o.receiveShadow = true;
    }
  });
  wrap.add(inner);
  return wrap;
}

const modelBank = {
  dartboard: null,
  lantern: null,
  chair: null,
  barrel: null,
};

function mountPolyHavenDartboard() {
  if (!modelBank.dartboard) return;
  while (dartboardSlot.children.length > 0) dartboardSlot.remove(dartboardSlot.children[0]);

  const board = modelBank.dartboard.clone(true);
  board.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(board);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  const rawRadius = Math.max(rawSize.x, rawSize.y) * 0.5 || 0.22535;
  const sc = BOARD_TOTAL_RADIUS / rawRadius;
  board.scale.setScalar(sc);
  board.updateMatrixWorld(true);

  const b2 = new THREE.Box3().setFromObject(board);
  const c2 = new THREE.Vector3();
  b2.getCenter(c2);
  board.position.x -= c2.x;
  board.position.y -= c2.y;
  board.position.z -= b2.min.z; // back flush at z = 0 inside dartboardSlot, front face at z = BOARD_DEPTH!

  board.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  dartboardSlot.add(board);
  if (loadingPill) loadingPill.hidden = true;
}

function rebuildPubProps() {
  while (propsGroup.children.length > 0) propsGroup.remove(propsGroup.children[0]);

  // Glowing Pub Brass Lanterns symmetrically flanking the dartboard cabinet below the HUD boxes!
  if (modelBank.lantern) {
    for (const [lx, ly, lz, ry] of [[-2.38, 0.08, 0.38, 0.35], [2.46, 0.08, 0.38, -0.35]]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.08, 0.44), mahoganyMat);
      bracket.position.set(lx, ly + 0.62, 0.20);
      propsGroup.add(bracket);

      const lantern = fitModel(modelBank.lantern, 0.68, { groundBottom: true, rotY: ry, castShadow: false });
      lantern.position.set(lx, ly, lz);
      propsGroup.add(lantern);

      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(0.072, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffd27d })
      );
      glow.position.set(lx, ly + 0.25, lz);
      propsGroup.add(glow);
    }
  }

  // Classic Cozy British Pub Round Bar Stools flanking lower pub lounge!
  if (modelBank.chair) {
    for (const [cx, cz, ch, ry] of [[-2.42, 0.72, 1.18, 0.4], [2.48, 0.76, 1.18, -0.5]]) {
      const stool = fitModel(modelBank.chair, ch, { groundBottom: true, rotY: ry, castShadow: false });
      stool.position.set(cx, -1.85, cz);
      propsGroup.add(stool);
    }
  }
}

// ==================== SCULPTED METALLIC 3D STEEL-TIP FEATHERED DARTS ====================
const steelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.96, roughness: 0.12 });
const tungstenMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.92, roughness: 0.24 });
const brassAccentMat = new THREE.MeshStandardMaterial({ color: 0xf5c451, metalness: 0.9, roughness: 0.2 });
const shaftMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.3 });

// Lathe profile for sculpted knurled tungsten dart barrel (oriented along +Y before rotation to Z)
const barrelPts = [
  new THREE.Vector2(0.004, 0.00),
  new THREE.Vector2(0.015, 0.018),
  new THREE.Vector2(0.020, 0.032),
  new THREE.Vector2(0.017, 0.044),
  new THREE.Vector2(0.021, 0.056),
  new THREE.Vector2(0.017, 0.068),
  new THREE.Vector2(0.021, 0.080),
  new THREE.Vector2(0.017, 0.092),
  new THREE.Vector2(0.020, 0.104),
  new THREE.Vector2(0.014, 0.130),
  new THREE.Vector2(0.009, 0.148),
];
const barrelGeo = new THREE.LatheGeometry(barrelPts, 20);
barrelGeo.rotateX(-Math.PI / 2); // now extends from z = 0 to z = -0.148!

// Sculpted Dart Flight Vane Shape
const vaneShape = new THREE.Shape();
vaneShape.moveTo(0, 0);
vaneShape.lineTo(0.058, 0.036);
vaneShape.lineTo(0.056, 0.125);
vaneShape.lineTo(0.018, 0.142);
vaneShape.lineTo(0, 0.122);
vaneShape.closePath();
const vaneGeo = new THREE.ExtrudeGeometry(vaneShape, { depth: 0.003, bevelEnabled: false });
vaneGeo.translate(0, 0, -0.0015);
vaneGeo.rotateX(-Math.PI / 2); // now vane lies in XZ/YZ extending along -Z!

function createDart3D(colorHex = 0xef4444) {
  const g = new THREE.Group();

  // Sharp steel needle point (tip at z = 0, base at z = -0.095)
  const tipCone = new THREE.Mesh(new THREE.ConeGeometry(0.0042, 0.032, 12), steelMat);
  tipCone.rotation.x = Math.PI / 2;
  tipCone.position.z = -0.016;
  const tipStem = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.005, 0.068, 12), steelMat);
  tipStem.rotation.x = Math.PI / 2;
  tipStem.position.z = -0.064;
  g.add(tipCone, tipStem);

  // Machined knurled tungsten barrel
  const barrel = new THREE.Mesh(barrelGeo, tungstenMat);
  barrel.position.z = -0.095;
  barrel.castShadow = true;
  g.add(barrel);

  // Colored anodized grip rings on barrel
  const liveryMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.25,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });
  for (const rz of [-0.142, -0.168, -0.194]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0195, 0.0032, 8, 20), liveryMat);
    ring.position.z = rz;
    g.add(ring);
  }

  // Brass collar + anodized aluminum shaft
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.018, 14), brassAccentMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.z = -0.246;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0082, 0.0096, 0.145, 14), shaftMat);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = -0.324;
  shaft.castShadow = true;
  g.add(collar, shaft);

  // 4-Vane Cross Feathered Flights!
  for (let i = 0; i < 4; i++) {
    const vane = new THREE.Mesh(vaneGeo, liveryMat);
    vane.position.z = -0.345;
    vane.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;
    vane.castShadow = true;
    g.add(vane);
  }

  // White/gold flight cap at tail
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.010, 10, 10), brassAccentMat);
  cap.position.z = -0.478;
  g.add(cap);

  return g;
}

const DART_COLORS = [0xef4444, 0x38bdf8, 0xfacc15];
const stuckDartsGroup = new THREE.Group();
scene.add(stuckDartsGroup);

// First-person Held 3D Dart in foreground right hand
const heldDartSlot = new THREE.Group();
scene.add(heldDartSlot);
let heldDartColorIdx = -1;

function syncHeldDartColor() {
  const idx = state.dartInVisit % 3;
  if (idx === heldDartColorIdx && heldDartSlot.children.length > 0) return;
  heldDartColorIdx = idx;
  while (heldDartSlot.children.length > 0) heldDartSlot.remove(heldDartSlot.children[0]);
  const d = createDart3D(DART_COLORS[idx]);
  d.scale.setScalar(1.08);
  heldDartSlot.add(d);
}

// 3D Impact Sparks & Expanding Board Ring Flashes
const particles3d = [];
const impactRings3d = [];
const sparkGeo = new THREE.SphereGeometry(0.018, 6, 6);

function spawn3DImpactSparks(wx, wy, colorHex, count = 16, isGold = false) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 0.65 + Math.random() * 1.85;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const m = new THREE.Mesh(sparkGeo, mat);
    m.position.set(wx, wy, BOARD_FACE_Z + 0.02);
    scene.add(m);
    particles3d.push({
      mesh: m,
      mat,
      vel: new THREE.Vector3(Math.cos(a) * spd, Math.sin(a) * spd + 0.4, 0.55 + Math.random() * 1.1),
      life: 0.35 + Math.random() * 0.25,
      maxLife: 0.6,
    });
  }

  const ringMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.045, 28), ringMat);
  ring.position.set(wx, wy, BOARD_FACE_Z + 0.015);
  scene.add(ring);
  impactRings3d.push({ mesh: ring, mat: ringMat, life: isGold ? 0.72 : 0.42, maxLife: isGold ? 0.72 : 0.42, isGold });
}

// ==================== STAGED OPEN-SOURCE ASSET LOADING ====================
async function loadOpenSourceAssets() {
  const loadGltf = (url) => gltfLoader.loadAsync(url).catch((e) => { console.warn('3D load fail:', url, e); return null; });
  const loadTex = (url, repX, repY, srgb) => texLoader.loadAsync(url).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }).catch(() => null);

  // STAGE 1 (ZERO contention!): Load Authentic Poly Haven CC0 Dartboard FIRST!
  const boardGltf = await loadGltf(`${PH_CDN}/Models/gltf/1k/dartboard/dartboard_1k.gltf`);
  if (boardGltf) {
    modelBank.dartboard = boardGltf.scene;
    mountPolyHavenDartboard();
  }
  if (loadingPill) loadingPill.hidden = true;

  // STAGE 2: British Billiard Hall HDRI + Pub Wood Plank Wall/Floor PBR + Brass Lanterns, Bar Stools & Oak Ale Barrels
  Promise.all([
    new HDRLoader()
      .setCrossOrigin('anonymous')
      .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/billiard_hall_1k.hdr`)
      .then((hdr) => {
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        scene.environment = pmrem.fromEquirectangular(hdr).texture;
        scene.environmentIntensity = 0.78;
      })
      .catch(() => {}),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_plank_wall/wood_plank_wall_diff_1k.jpg`, 3.5, 2.2, true).then((t) => {
      if (t) { pubWallMat.map = t; pubWallMat.color.setHex(0xb8967c); pubWallMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_plank_wall/wood_plank_wall_nor_gl_1k.jpg`, 3.5, 2.2, false).then((t) => {
      if (t) { pubWallMat.normalMap = t; pubWallMat.normalScale = new THREE.Vector2(1.0, 1.0); pubWallMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/dark_wooden_planks/dark_wooden_planks_diff_1k.jpg`, 4, 4, true).then((t) => {
      if (t) { pubFloorMat.map = t; pubFloorMat.color.setHex(0xa88a74); pubFloorMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/dark_wooden_planks/dark_wooden_planks_nor_gl_1k.jpg`, 4, 4, false).then((t) => {
      if (t) { pubFloorMat.normalMap = t; pubFloorMat.normalScale = new THREE.Vector2(0.9, 0.9); pubFloorMat.needsUpdate = true; }
    }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/Lantern_01/Lantern_01_1k.gltf`).then((g) => { if (g) { modelBank.lantern = g.scene; rebuildPubProps(); } }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/bar_chair_round_01/bar_chair_round_01_1k.gltf`).then((g) => { if (g) { modelBank.chair = g.scene; rebuildPubProps(); } }),
  ]);
}
loadOpenSourceAssets();

// ==================== SCORING & GAME STATE (100% PRESERVED!) ====================
function boardNormToWorld(nx, ny, z = BOARD_FACE_Z) {
  return new THREE.Vector3(BOARD_CX + nx * SCORE_RADIUS, BOARD_CY - ny * SCORE_RADIUS, z);
}

function evaluateDartHit(nx, ny) {
  const dist = Math.hypot(nx, ny);
  if (dist > R_DOUBLE_OUT) {
    return { points: 0, mult: 0, sector: 0, label: 'MISS', isGold: false };
  }
  if (dist <= R_INNER_BULL) {
    return { points: 50, mult: 2, sector: 25, label: 'BULL 50', isGold: true };
  }
  if (dist <= R_OUTER_BULL) {
    return { points: 25, mult: 1, sector: 25, label: '25', isGold: true };
  }
  let ang = Math.atan2(ny, nx) + Math.PI / 2;
  if (ang < 0) ang += Math.PI * 2;
  const idx = Math.floor(((ang + Math.PI / 20) % (Math.PI * 2)) / (Math.PI / 10));
  const sector = SECTORS[idx % 20];

  if (dist >= R_TRIPLE_IN && dist <= R_TRIPLE_OUT) {
    return { points: sector * 3, mult: 3, sector, label: `T${sector}`, isGold: sector === 20 || sector >= 17 };
  }
  if (dist >= R_DOUBLE_IN && dist <= R_DOUBLE_OUT) {
    return { points: sector * 2, mult: 2, sector, label: `D${sector}`, isGold: sector === 20 };
  }
  return { points: sector, mult: 1, sector, label: `${sector}`, isGold: false };
}

const state = {
  mode: '501', // '501' | 'high9'
  active: false,
  score: 501,
  visitStartScore: 501,
  totalPointsScored: 0,
  totalDarts: 0,
  round: 1,
  dartInVisit: 0,
  visitResults: [],
  visitClearTimer: 0,

  // Aiming (normalized board coords -1.2..+1.2; ny = -0.60 is T20 at 12 o'clock!)
  aimX: 0,
  aimY: -0.61,
  reticleX: 0,
  reticleY: -0.61,
  gripping: false,
  timingPos: 0,
  timingDir: 1,

  flyingDart: null,
  stuckDarts: [],
  calloutTimer: 0,

  imuActive: false,
  imuPrimaryDown: false,
  imuPeakFlick: 0,
  imuRoll: 0,
  imuPitch: 0,

  keys: { up: false, down: false, left: false, right: false },
  t: 0,
};

// VoiceStick Shell (100% preserved StickS3 wrist-aim + forward-flick throw logic!)
const shell = new VoiceStickGameShell({
  title: '体感飞镖 501',
  subtitle: 'PRO DARTS 3D PBR',
  roles: ['racket'],
  accent: '#ef4444',
  controlsHint: 'VoiceStick: Roll/Pitch 瞄准 · 按住语音键捏镖 · 向前轻挥松开掷出 | 键鼠: 鼠标/WASD瞄准 · 按住左键/空格对准绿区松开',
  onSample: (sample, role, tracker) => {
    state.imuActive = true;
    state.imuRoll = tracker.roll;
    state.imuPitch = tracker.pitch;
    if (!state.active || !startOverlay.hidden) return;

    const tx = Math.max(-1.18, Math.min(1.18, tracker.roll * 1.38));
    const ty = Math.max(-1.18, Math.min(1.18, tracker.pitch * 1.38));
    if (!state.gripping) {
      const smooth = tracker.gyroMag < 25 ? 0.14 : 0.24;
      state.aimX += (tx - state.aimX) * smooth;
      state.aimY += (ty - state.aimY) * smooth;
    } else if (tracker.gyroMag < 48) {
      state.aimX += (tx - state.aimX) * 0.06;
      state.aimY += (ty - state.aimY) * 0.06;
    }

    if (state.imuPrimaryDown && state.gripping) {
      const forwardFlick = Math.max(-tracker.gyro[0], tracker.gyroMag * 0.85, tracker.linMag * 170);
      if (forwardFlick > state.imuPeakFlick) state.imuPeakFlick = forwardFlick;
    }
  },
  onButton: ({ button, action }) => {
    if (!state.active || !startOverlay.hidden) return;
    if (button === 'secondary' && action === 'down') {
      state.aimX = 0;
      state.aimY = 0;
      shell.recenter();
      return;
    }
    if (button === 'primary') {
      if (action === 'down') {
        state.imuPrimaryDown = true;
        if (!state.flyingDart && state.visitClearTimer <= 0) {
          state.gripping = true;
          state.imuPeakFlick = 0;
          shell.sfx.tone({ freq: 380, duration: 0.06, gain: 0.07 });
        }
      } else if (action === 'up') {
        state.imuPrimaryDown = false;
        if (state.gripping && !state.flyingDart) {
          state.gripping = false;
          let dropY = 0;
          let scatter = 0.025;
          if (state.imuPeakFlick < 85) {
            dropY = 0.08 * (1 - state.imuPeakFlick / 85);
            scatter = 0.035;
          } else if (state.imuPeakFlick > 440) {
            scatter = 0.075;
          } else {
            scatter = 0.018;
          }
          launchDart(state.reticleX, state.reticleY + dropY, scatter);
        }
      }
    }
  },
});

function showCallout(text, isGold = false, dur = 1.6) {
  dartCallout.textContent = text;
  dartCallout.className = 'dart-callout' + (isGold ? ' gold' : '');
  dartCallout.hidden = false;
  state.calloutTimer = dur;
}

function getCheckoutSuggestion(rem) {
  if (rem > 170 || rem <= 0) return '';
  if (rem === 50) return '收官建议：直接命中内红心 (BULL 50)！';
  if (rem <= 20) return `收官建议：命中单倍 ${rem} 区即可完赛！`;
  if (rem <= 40 && rem % 2 === 0) return `收官建议：双倍 D${rem / 2} 或直接凑满 ${rem} 分！`;
  if (rem <= 60 && rem % 3 === 0) return `收官建议：三倍 T${rem / 3} 一镖绝杀！`;
  const t = Math.min(20, Math.floor((rem - 20) / 3));
  if (t >= 10) return `冲刺提示：瞄准 T${t} 迅速拉近收官区！`;
  return `剩余 ${rem} 分 · 精准凑满即可结束！`;
}

function updateHud() {
  hudMode.textContent = state.mode === '501' ? '501 COUNTDOWN' : '9-DART HIGH SCORE';
  hudScore.textContent = String(state.score);
  hudRound.textContent = state.mode === 'high9' ? `${Math.min(3, state.round)} / 3` : String(state.round);
  hudThrown.textContent = state.mode === 'high9' ? `${state.totalDarts} / 9` : String(state.totalDarts);
  const avg = state.totalDarts > 0 ? (state.totalPointsScored / state.totalDarts) * 3 : 0;
  hudAvg.textContent = avg.toFixed(1);

  for (let i = 0; i < 3; i++) {
    const res = state.visitResults[i];
    const el = slotEls[i];
    if (!res) {
      el.textContent = '-';
      el.className = 'slot';
    } else {
      el.textContent = res.label;
      el.className = 'slot ' + (res.isGold ? 'gold' : 'hit');
    }
  }

  if (state.mode === '501') {
    const tip = getCheckoutSuggestion(state.score);
    checkoutHint.textContent = tip;
    checkoutHint.hidden = !tip;
  } else {
    checkoutHint.hidden = true;
  }
}

function clearStuckDarts3D() {
  for (const d of state.stuckDarts) {
    if (d.mesh) stuckDartsGroup.remove(d.mesh);
  }
  state.stuckDarts = [];
}

function launchDart(targetNx, targetNy, scatter) {
  const ang = Math.random() * Math.PI * 2;
  const mag = Math.random() * scatter;
  const finalNx = targetNx + Math.cos(ang) * mag;
  const finalNy = targetNy + Math.sin(ang) * mag;

  const colorHex = DART_COLORS[state.dartInVisit % 3];
  const mesh = createDart3D(colorHex);
  const startPos = heldDartSlot.position.clone();
  const targetPos = boardNormToWorld(finalNx, finalNy, BOARD_FACE_Z - 0.032);
  mesh.position.copy(startPos);
  scene.add(mesh);

  state.flyingDart = {
    mesh,
    colorHex,
    startPos,
    targetPos,
    targetNx: finalNx,
    targetNy: finalNy,
    progress: 0,
    dur: 0.25,
  };
  shell.sfx.whoosh(1.25);
}

function evalDartPos(fd, p) {
  const ease = 1 - Math.pow(1 - p, 1.55);
  const x = THREE.MathUtils.lerp(fd.startPos.x, fd.targetPos.x, ease);
  const y = THREE.MathUtils.lerp(fd.startPos.y, fd.targetPos.y, ease) + Math.sin(p * Math.PI) * 0.28;
  const z = THREE.MathUtils.lerp(fd.startPos.z, fd.targetPos.z, ease);
  return new THREE.Vector3(x, y, z);
}

function onDartLanded(nx, ny, colorHex) {
  const hit = evaluateDartHit(nx, ny);
  const worldHit = boardNormToWorld(nx, ny, BOARD_FACE_Z - 0.032);

  // Mount solidly embedded 3D steel-tip dart into bristle board!
  const stuckMesh = createDart3D(colorHex);
  stuckMesh.position.copy(worldHit);
  // Tip buried into -Z, feathered tail sticking out toward +Z and angled realistically upward (+6 deg)!
  stuckMesh.rotation.set(-0.11 + (Math.random() - 0.5) * 0.04, Math.PI + (Math.random() - 0.5) * 0.05, Math.random() * Math.PI);
  const baseQuat = stuckMesh.quaternion.clone();
  stuckDartsGroup.add(stuckMesh);

  state.stuckDarts.push({
    mesh: stuckMesh,
    baseQuat,
    nx,
    ny,
    wobble: 1.0,
    colorHex,
  });

  state.totalDarts++;
  state.visitResults.push(hit);
  state.dartInVisit++;

  if (hit.points === 0) {
    shell.sfx.fail();
    showCallout('MISS · 脱靶！', false, 1.1);
  } else if (hit.points === 50) {
    shell.sfx.fanfare();
    spawn3DImpactSparks(worldHit.x, worldHit.y, 0xfacc15, 28, true);
    showCallout('🎯 BULLSEYE! 正中内红心 +50！', true, 1.8);
  } else if (hit.mult === 3) {
    shell.sfx.chime(8);
    shell.sfx.hit(0.8);
    spawn3DImpactSparks(worldHit.x, worldHit.y, 0x34f5a8, 20, true);
    showCallout(`🔥 TRIPLE ${hit.sector}! +${hit.points}`, true, 1.4);
  } else if (hit.mult === 2) {
    shell.sfx.chime(5);
    shell.sfx.hit(0.7);
    spawn3DImpactSparks(worldHit.x, worldHit.y, 0x60a5fa, 14, false);
    showCallout(`✨ DOUBLE ${hit.sector}! +${hit.points}`, false, 1.2);
  } else {
    shell.sfx.hit(0.6);
    spawn3DImpactSparks(worldHit.x, worldHit.y, 0xe2e8f0, 8, false);
    showCallout(`+${hit.points} (${hit.label})`, false, 0.9);
  }

  let finished = false;
  let busted = false;

  if (state.mode === '501') {
    const next = state.score - hit.points;
    if (next < 0) {
      busted = true;
      state.score = state.visitStartScore;
      shell.sfx.fail();
      showCallout('💥 BUST! 爆分！本轮积分还原', false, 1.8);
    } else {
      state.score = next;
      state.totalPointsScored += hit.points;
      if (state.score === 0) finished = true;
    }
  } else {
    state.score += hit.points;
    state.totalPointsScored += hit.points;
    if (state.totalDarts >= 9) finished = true;
  }

  if (!busted && state.dartInVisit === 3) {
    const visitSum = state.visitResults.reduce((a, b) => a + b.points, 0);
    if (visitSum === 180) {
      shell.sfx.fanfare();
      showCallout('👑 ONE HUNDRED AND EIGHTY!! (180)', true, 2.3);
    } else if (visitSum >= 100 && !finished) {
      showCallout(`⚡ TON+ 本轮狂砍 ${visitSum} 分！`, true, 1.6);
    }
  }

  updateHud();
  syncHeldDartColor();

  if (finished) {
    finishMatch();
    return;
  }

  if (busted || state.dartInVisit >= 3) {
    state.visitClearTimer = 1.15;
  }
}

function finishMatch() {
  state.active = false;
  shell.sfx.fanfare();

  let best = {};
  try { best = JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); } catch {}

  if (state.mode === '501') {
    const prevBest = best.darts501 || Infinity;
    const isRecord = state.totalDarts < prevBest;
    if (isRecord) {
      best.darts501 = state.totalDarts;
      try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch {}
    }
    const avg = ((501 / state.totalDarts) * 3).toFixed(1);
    overlayTitle.textContent = '🏆 501 结镖成功！';
    overlayDesc.textContent = isRecord ? '刷新个人最少镖数结镖纪录！' : '精彩精准的投掷，再来一局冲击更少镖数！';
    resultBox.innerHTML = `总用镖：<strong>${state.totalDarts} 镖</strong> · 3镖均分：<strong>${avg}</strong><br/>最佳纪录：<strong>${best.darts501} 镖</strong>`;
  } else {
    const prevBest = best.high9 || 0;
    const isRecord = state.score > prevBest;
    if (isRecord) {
      best.high9 = state.score;
      try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch {}
    }
    const avg = ((state.score / 9) * 3).toFixed(1);
    overlayTitle.textContent = `🔥 9 镖总分：${state.score} 分！`;
    overlayDesc.textContent = isRecord ? '🏆 恭喜打破 9 镖高分纪录！' : '瞄准三倍 20 区（T20）可冲击 540 满分！';
    resultBox.innerHTML = `9 镖总分：<strong>${state.score}</strong> · 3镖均分：<strong>${avg}</strong><br/>最高纪录：<strong>${best.high9} 分</strong>`;
  }

  resultBox.hidden = false;
  btnStart.textContent = '再来一局 🎯';
  startOverlay.hidden = false;
}

function startGame() {
  shell.sfx.ensure();
  state.active = true;
  state.score = state.mode === '501' ? 501 : 0;
  state.visitStartScore = state.score;
  state.totalPointsScored = 0;
  state.totalDarts = 0;
  state.round = 1;
  state.dartInVisit = 0;
  state.visitResults = [];
  clearStuckDarts3D();
  if (state.flyingDart && state.flyingDart.mesh) scene.remove(state.flyingDart.mesh);
  state.flyingDart = null;
  state.visitClearTimer = 0;
  state.gripping = false;
  state.aimX = 0;
  state.aimY = -0.61;
  syncHeldDartColor();

  hudPanel.hidden = false;
  hudRight.hidden = false;
  startOverlay.hidden = true;
  resultBox.hidden = true;
  updateHud();
  showCallout(state.mode === '501' ? '🎯 501 开赛！瞄准 T20 疯狂下分！' : '🔥 9 镖高分赛！冲击最高分！', false, 1.8);
}

modeGroup.addEventListener('click', (e) => {
  const chip = e.target.closest('.vs-chip');
  if (!chip) return;
  for (const c of modeGroup.querySelectorAll('.vs-chip')) c.classList.remove('active');
  chip.classList.add('active');
  state.mode = chip.dataset.mode;
});

btnStart.addEventListener('click', startGame);
btnRestart.addEventListener('click', startGame);
btnSwitchMode.addEventListener('click', () => {
  state.active = false;
  overlayTitle.textContent = '🎯 体感飞镖 501';
  resultBox.hidden = true;
  btnStart.textContent = '开始掷镖 🎯';
  startOverlay.hidden = false;
});

// Raycasted 3D Pointer Aiming directly onto the Poly Haven Dartboard front plane!
const raycaster = new THREE.Raycaster();
const boardPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -BOARD_FACE_Z);

glCanvas.addEventListener('pointermove', (e) => {
  if (!state.active || state.imuActive) return;
  const ndcX = (e.clientX / W) * 2 - 1;
  const ndcY = -(e.clientY / H) * 2 + 1;
  raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  const hitPt = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(boardPlane, hitPt)) {
    state.aimX = Math.max(-1.18, Math.min(1.18, (hitPt.x - BOARD_CX) / SCORE_RADIUS));
    state.aimY = Math.max(-1.18, Math.min(1.18, -(hitPt.y - BOARD_CY) / SCORE_RADIUS));
  }
});

glCanvas.addEventListener('pointerdown', () => {
  if (!state.active || state.flyingDart || state.visitClearTimer > 0) return;
  shell.sfx.ensure();
  state.gripping = true;
  state.timingPos = -1;
  state.timingDir = 1;
});

window.addEventListener('pointerup', () => {
  if (state.active && state.gripping && !state.imuPrimaryDown && !state.flyingDart) {
    state.gripping = false;
    const err = Math.abs(state.timingPos);
    const scatter = 0.015 + err * 0.14;
    const dropY = state.timingPos * 0.05;
    launchDart(state.reticleX, state.reticleY + dropY, scatter);
  }
});

window.addEventListener('keydown', (e) => {
  if (!state.active) return;
  if (e.code === 'KeyW' || e.code === 'ArrowUp') state.keys.up = true;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') state.keys.down = true;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = true;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = true;
  if (e.code === 'Space' && !e.repeat && !state.flyingDart && state.visitClearTimer <= 0) {
    e.preventDefault();
    state.gripping = true;
    state.timingPos = -1;
    state.timingDir = 1;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') state.keys.up = false;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') state.keys.down = false;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = false;
  if (e.code === 'Space' && state.active && state.gripping && !state.imuPrimaryDown && !state.flyingDart) {
    state.gripping = false;
    const err = Math.abs(state.timingPos);
    launchDart(state.reticleX, state.reticleY, 0.015 + err * 0.14);
  }
});

// ==================== SIMULATION UPDATE ====================
function update(dt) {
  state.t += dt;

  // Cozy warm pub lantern flicker
  leftLanternLight.intensity = 4.5 + Math.sin(state.t * 5.2) * 0.35 + Math.cos(state.t * 11.4) * 0.15;
  rightLanternLight.intensity = 4.5 + Math.cos(state.t * 4.8) * 0.35 + Math.sin(state.t * 10.7) * 0.15;

  if (state.calloutTimer > 0) {
    state.calloutTimer -= dt;
    if (state.calloutTimer <= 0) dartCallout.hidden = true;
  }

  // Update 3D impact sparks & expanding rings
  for (let i = particles3d.length - 1; i >= 0; i--) {
    const p = particles3d[i];
    p.life -= dt;
    p.vel.y -= 4.2 * dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    p.mat.opacity = Math.max(0, p.life / p.maxLife);
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mat.dispose();
      particles3d.splice(i, 1);
    }
  }
  for (let i = impactRings3d.length - 1; i >= 0; i--) {
    const r = impactRings3d[i];
    r.life -= dt;
    const f = Math.max(0, r.life / r.maxLife);
    const expand = 1 + (1 - f) * (r.isGold ? 4.8 : 2.6);
    r.mesh.scale.setScalar(expand);
    r.mat.opacity = f * 0.85;
    if (r.life <= 0) {
      scene.remove(r.mesh);
      r.mat.dispose();
      impactRings3d.splice(i, 1);
    }
  }

  // Stuck 3D dart wobble decay
  for (const d of state.stuckDarts) {
    if (d.wobble > 0) {
      d.wobble = Math.max(0, d.wobble - dt * 3.4);
      const wob = Math.sin(state.t * 48) * d.wobble * 0.10;
      d.mesh.quaternion.copy(d.baseQuat);
      d.mesh.rotateX(wob);
      d.mesh.rotateY(wob * 0.65);
    }
  }

  // Gentle cinematic pub camera sway on start screen, rock-steady when playing!
  const aspectFactor = Math.max(1, 1.42 / Math.max(0.7, camera.aspect));
  const baseCamZ = 4.45 * aspectFactor;
  if (!state.active) {
    camera.position.set(Math.sin(state.t * 0.35) * 0.28, 0.10 + Math.cos(state.t * 0.25) * 0.05, baseCamZ);
    camera.lookAt(BOARD_CX, BOARD_CY, BOARD_FACE_Z);
    heldDartSlot.visible = false;
    return;
  }

  camera.position.lerp(new THREE.Vector3(state.reticleX * 0.06, 0.08 - state.reticleY * 0.05, baseCamZ), Math.min(1, dt * 6));
  camera.lookAt(BOARD_CX, BOARD_CY, BOARD_FACE_Z);

  // Keyboard smooth reticle motion
  const kx = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
  const ky = (state.keys.down ? 1 : 0) - (state.keys.up ? 1 : 0);
  if (kx || ky) {
    state.aimX = Math.max(-1.18, Math.min(1.18, state.aimX + kx * dt * 1.1));
    state.aimY = Math.max(-1.18, Math.min(1.18, state.aimY + ky * dt * 1.1));
  }

  // Natural subtle hand breathing sway
  const swayAmp = state.gripping ? 0.022 : 0.044;
  state.reticleX = state.aimX + Math.sin(state.t * 2.3) * swayAmp + Math.cos(state.t * 4.1) * swayAmp * 0.35;
  state.reticleY = state.aimY + Math.cos(state.t * 1.9) * swayAmp + Math.sin(state.t * 3.7) * swayAmp * 0.35;

  // Timing bar oscillation when holding mouse/space
  if (state.gripping && !state.imuPrimaryDown) {
    state.timingPos += state.timingDir * dt * 2.55;
    if (state.timingPos >= 1) { state.timingPos = 1; state.timingDir = -1; }
    else if (state.timingPos <= -1) { state.timingPos = -1; state.timingDir = 1; }
  }

  // Position First-Person Held 3D Dart visibly in lower-right foreground aiming smoothly at reticle!
  heldDartSlot.visible = !state.flyingDart && state.visitClearTimer <= 0;
  if (heldDartSlot.visible) {
    const pullBack = state.gripping ? 0.14 : 0;
    const handX = camera.position.x + 0.34 + state.reticleX * 0.16;
    const handY = camera.position.y - 0.25 - state.reticleY * 0.10 + (state.gripping ? 0.03 : Math.sin(state.t * 2.4) * 0.008);
    const handZ = camera.position.z - 1.12 + pullBack;
    heldDartSlot.position.set(handX, handY, handZ);
    const aimWorld = boardNormToWorld(state.reticleX, state.reticleY, BOARD_FACE_Z);
    heldDartSlot.lookAt(aimWorld);
  }

  // Flying 3D Dart Arc
  if (state.flyingDart) {
    const fd = state.flyingDart;
    fd.progress += dt / fd.dur;
    const p = Math.min(1, fd.progress);
    const pos = evalDartPos(fd, p);
    const nextPos = evalDartPos(fd, Math.min(1.03, p + 0.04));
    fd.mesh.position.copy(pos);
    fd.mesh.lookAt(nextPos);
    fd.mesh.rotateZ(state.t * 18);

    if (fd.progress >= 1) {
      const { targetNx, targetNy, colorHex, mesh } = fd;
      scene.remove(mesh);
      state.flyingDart = null;
      onDartLanded(targetNx, targetNy, colorHex);
    }
  }

  // Clear visit darts before next round
  if (state.visitClearTimer > 0) {
    state.visitClearTimer -= dt;
    if (state.visitClearTimer <= 0) {
      clearStuckDarts3D();
      state.visitResults = [];
      state.dartInVisit = 0;
      state.round++;
      state.visitStartScore = state.score;
      syncHeldDartColor();
      updateHud();
      shell.sfx.tone({ freq: 520, duration: 0.08, gain: 0.08 });
    }
  }
}

// ==================== 2D AIM RETICLE & TIMING BAR OVERLAY ====================
function renderHudOverlay() {
  hctx.clearRect(0, 0, W, H);

  if (state.active && !state.flyingDart && state.visitClearTimer <= 0) {
    // Project exact 3D board point onto 2D screen!
    const worldPt = boardNormToWorld(state.reticleX, state.reticleY, BOARD_FACE_Z);
    const proj = worldPt.clone().project(camera);
    const rx = (proj.x * 0.5 + 0.5) * W;
    const ry = (-proj.y * 0.5 + 0.5) * H;
    const hitPreview = evaluateDartHit(state.reticleX, state.reticleY);
    const ringR = state.gripping ? 15 : 21;

    hctx.save();
    hctx.strokeStyle = state.gripping ? '#34f5a8' : '#f87171';
    hctx.lineWidth = 2.4;
    hctx.beginPath();
    hctx.arc(rx, ry, ringR, 0, Math.PI * 2);
    hctx.stroke();

    // Precision crosshairs
    hctx.beginPath();
    hctx.moveTo(rx - ringR - 7, ry); hctx.lineTo(rx - 5, ry);
    hctx.moveTo(rx + 5, ry); hctx.lineTo(rx + ringR + 7, ry);
    hctx.moveTo(rx, ry - ringR - 7); hctx.lineTo(rx, ry - 5);
    hctx.moveTo(rx, ry + 5); hctx.lineTo(rx, ry + ringR + 7);
    hctx.stroke();

    // Center glowing pinpoint
    hctx.fillStyle = state.gripping ? '#34f5a8' : '#fef08a';
    hctx.beginPath();
    hctx.arc(rx, ry, 2.8, 0, Math.PI * 2);
    hctx.fill();

    // Live zone readout badge next to reticle
    hctx.fillStyle = 'rgba(11, 17, 26, 0.88)';
    hctx.strokeStyle = hitPreview.isGold ? 'rgba(250, 204, 21, 0.7)' : 'rgba(248, 113, 113, 0.45)';
    hctx.lineWidth = 1.2;
    hctx.beginPath();
    hctx.roundRect(rx + 18, ry - 26, 60, 22, 6);
    hctx.fill();
    hctx.stroke();
    hctx.fillStyle = hitPreview.isGold ? '#fde047' : '#e2e8f0';
    hctx.font = '800 12px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.textBaseline = 'middle';
    hctx.fillText(hitPreview.label, rx + 48, ry - 15);
    hctx.restore();

    // Mouse/Keyboard timing bar OR StickS3 flick bar while gripping
    if (state.gripping) {
      const bw = 240;
      const cx = W * 0.5;
      const bx = cx - bw / 2;
      const by = H - 96;
      hctx.save();
      hctx.fillStyle = 'rgba(11, 17, 26, 0.90)';
      hctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
      hctx.lineWidth = 1.5;
      hctx.beginPath();
      hctx.roundRect(bx - 12, by - 26, bw + 24, 54, 12);
      hctx.fill();
      hctx.stroke();

      hctx.fillStyle = '#e2e8f0';
      hctx.font = '700 12px -apple-system, sans-serif';
      hctx.textAlign = 'center';
      hctx.textBaseline = 'alphabetic';
      hctx.fillText(
        state.imuPrimaryDown
          ? '已捏稳飞镖！向前轻挥手腕并在高点松开语音键！'
          : '对准中间绿色区松开投掷！',
        cx,
        by - 8
      );

      if (!state.imuPrimaryDown) {
        hctx.fillStyle = 'rgba(255,255,255,0.12)';
        hctx.beginPath();
        hctx.roundRect(bx, by, bw, 14, 7);
        hctx.fill();
        hctx.fillStyle = 'rgba(52, 245, 168, 0.48)';
        hctx.fillRect(cx - 26, by, 52, 14);
        const mx = cx + state.timingPos * (bw * 0.46);
        hctx.fillStyle = Math.abs(state.timingPos) < 0.24 ? '#34f5a8' : '#f87171';
        hctx.beginPath();
        hctx.arc(mx, by + 7, 8, 0, Math.PI * 2);
        hctx.fill();
      } else {
        const flickNorm = Math.min(1, state.imuPeakFlick / 300);
        hctx.fillStyle = 'rgba(255,255,255,0.12)';
        hctx.beginPath();
        hctx.roundRect(bx, by, bw, 14, 7);
        hctx.fill();
        hctx.fillStyle = '#34f5a8';
        hctx.beginPath();
        hctx.roundRect(bx, by, bw * flickNorm, 14, 7);
        hctx.fill();
      }
      hctx.restore();
    }
  }
}

syncHeldDartColor();

let lastTime = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  renderer.render(scene, camera);
  renderHudOverlay();
}
requestAnimationFrame(loop);
