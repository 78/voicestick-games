// 3D 体感剑道对决 (Swordplay Duel 3D PBR — 100% Open-Source 3D Models & Poly Haven PBR)
// Powered by real open-source 3D assets streamed over HTTPS CDNs:
// - Rival & 2P Knights: Quaternius CC0 KnightCharacter.glb wielding Sword.glb & Shield_Celtic_Golden.glb / Shield_Heater.glb
// - First-Person Player Blade: Quaternius CC0 Sword_Golden.glb (Stage 1) -> Poly Haven CC0 antique_estoc (Stage 2)
// - Torchlit Medieval Courtyard Arena: Poly Haven CC0 fireplace_1k.hdr, wood_floor_deck PBR, Lantern_01, Barrel_01
//   + Quaternius CC0 Bonfire_Lit.glb, House_1.glb, Fence.glb

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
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

// ---------------------------------------------------------------------------
// Blade Stances & Perpendicular Parry Rule (Switch Sports Swordplay Style)
// ---------------------------------------------------------------------------
const STANCES = {
  vertical:   { id: 'vertical',   label: '| 竖剑',   angle: -Math.PI / 2,    blocks: 'horizontal' },
  horizontal: { id: 'horizontal', label: '— 横剑',   angle: 0,               blocks: 'vertical' },
  diagL:      { id: 'diagL',      label: '\\ 左斜',  angle: -Math.PI * 0.75, blocks: 'diagR' },
  diagR:      { id: 'diagR',      label: '/ 右斜',   angle: -Math.PI * 0.25, blocks: 'diagL' },
};
const STANCE_LIST = ['vertical', 'horizontal', 'diagL', 'diagR'];

const AI_RANKS = {
  novice:      { label: '初段门生', reactTime: 0.48, blockAcc: 0.45, attackInterval: [1.1, 1.8],  counterChance: 0.35 },
  master:      { label: '剑道师范', reactTime: 0.30, blockAcc: 0.72, attackInterval: [0.75, 1.35], counterChance: 0.68 },
  grandmaster: { label: '无双剑圣', reactTime: 0.19, blockAcc: 0.88, attackInterval: [0.55, 1.0],  counterChance: 0.90 },
};

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }

function angleToStance(ang) {
  const a = ((ang % Math.PI) + Math.PI) % Math.PI;
  if (a < Math.PI * 0.125 || a >= Math.PI * 0.875) return 'horizontal';
  if (a < Math.PI * 0.375) return 'diagL';
  if (a < Math.PI * 0.625) return 'vertical';
  return 'diagR';
}

function trackerToBladeAngle(tracker) {
  const roll = clamp(tracker.roll, -1, 1);
  const pitch = clamp(tracker.pitch, -1, 1);
  if (Math.abs(roll) < 0.14 && Math.abs(pitch) < 0.25) return -Math.PI / 2;
  return -Math.PI / 2 + roll * (Math.PI * 0.55) + pitch * 0.22;
}

// ---------------------------------------------------------------------------
// DOM References
// ---------------------------------------------------------------------------
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('sword-loading');

const hudDuel = document.getElementById('hud-duel');
const p1NameEl = document.getElementById('p1-name');
const p2NameEl = document.getElementById('p2-name');
const p1RoundsEl = document.getElementById('p1-rounds');
const p2RoundsEl = document.getElementById('p2-rounds');
const p1HeartsEl = document.getElementById('p1-hearts');
const p2HeartsEl = document.getElementById('p2-hearts');
const p1StanceEl = document.getElementById('p1-stance');
const p2StanceEl = document.getElementById('p2-stance');
const hudRoundEl = document.getElementById('hud-round');
const hudTimerEl = document.getElementById('hud-timer');

const overlayStart = document.getElementById('overlay-start');
const overlayEnd = document.getElementById('overlay-end');
const rankSelector = document.getElementById('rank-selector');
const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const endBadge = document.getElementById('end-badge');
const endTitle = document.getElementById('end-title');
const endScore = document.getElementById('end-score');
const endParries = document.getElementById('end-parries');
const endCounters = document.getElementById('end-counters');

let W = window.innerWidth;
let H = window.innerHeight;
let DPR = Math.min(window.devicePixelRatio || 1, 2);

// ---------------------------------------------------------------------------
// THREE.JS 0.187.0 Torchlit Medieval Courtyard Duel Arena
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(DPR);
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x16111c);
scene.fog = new THREE.FogExp2(0x1b121c, 0.028);

const camera = new THREE.PerspectiveCamera(52, W / H, 0.12, 160);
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

// Atmospheric Torchlit Courtyard Lights
const hemiLight = new THREE.HemisphereLight(0x8899cc, 0x3b2316, 0.72);
scene.add(hemiLight);

const moonKey = new THREE.DirectionalLight(0xffddb0, 2.25);
moonKey.position.set(8, 15, 7);
moonKey.castShadow = true;
moonKey.shadow.mapSize.set(1024, 1024);
moonKey.shadow.camera.near = 2;
moonKey.shadow.camera.far = 42;
moonKey.shadow.camera.left = -10;
moonKey.shadow.camera.right = 10;
moonKey.shadow.camera.top = 10;
moonKey.shadow.camera.bottom = -10;
moonKey.shadow.bias = -0.0006;
scene.add(moonKey);

const rimCool = new THREE.DirectionalLight(0x60a5fa, 0.9);
rimCool.position.set(-10, 8, -9);
scene.add(rimCool);

const torchLights = [];
const torchPositions = [
  [-3.8, 2.8, -3.5], [3.8, 2.8, -3.5],
  [-3.8, 2.8,  3.5], [3.8, 2.8,  3.5],
];
for (const [tx, ty, tz] of torchPositions) {
  const pl = new THREE.PointLight(0xff8a2b, 6.2, 16, 1.5);
  pl.position.set(tx, ty, tz);
  scene.add(pl);
  torchLights.push({ light: pl, phase: tx + tz });
}

const clashFlashLight = new THREE.PointLight(0xfde047, 0, 14, 1.4);
clashFlashLight.position.set(0, 1.6, 0);
scene.add(clashFlashLight);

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
// Raised Medieval Torchlit Duel Bridge & Surrounding Courtyard
// ---------------------------------------------------------------------------
const BRIDGE_HALF_LEN = 4.9; // maps fighter.x in [-1..+1] -> z = -fighter.x * 4.75
const BRIDGE_WIDTH = 4.6;

function makeDeckFallbackTex() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#4f3622';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 === 0 ? 'rgba(110,76,46,0.34)' : 'rgba(65,42,24,0.34)';
    g.fillRect(0, i * 64, 512, 61);
    g.fillStyle = '#1d120a';
    g.fillRect(0, (i + 1) * 64 - 3, 512, 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 4);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const deckMat = new THREE.MeshStandardMaterial({
  color: 0xc9a88a,
  map: makeDeckFallbackTex(),
  roughness: 0.72,
  metalness: 0.08,
});
const ironMat = new THREE.MeshStandardMaterial({
  color: 0x262933,
  roughness: 0.42,
  metalness: 0.82,
});
const stoneMat = new THREE.MeshStandardMaterial({
  color: 0x3a3742,
  roughness: 0.9,
  metalness: 0.06,
});

const arenaGroup = new THREE.Group();
scene.add(arenaGroup);

// Main wooden duel platform (top at y = 0)
const bridgeDeck = new THREE.Mesh(
  new THREE.BoxGeometry(BRIDGE_WIDTH, 0.45, BRIDGE_HALF_LEN * 2),
  deckMat
);
bridgeDeck.position.set(0, -0.225, 0);
bridgeDeck.receiveShadow = true;
arenaGroup.add(bridgeDeck);

// Forged iron side trims along bridge
for (const side of [-1, 1]) {
  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, BRIDGE_HALF_LEN * 2 + 0.1), ironMat);
  trim.position.set(side * (BRIDGE_WIDTH * 0.5 + 0.06), -0.2, 0);
  arenaGroup.add(trim);
}

// Glowing ember warning lines near both ring-out ends!
const dangerLineMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
for (const end of [-1, 1]) {
  const line = new THREE.Mesh(new THREE.BoxGeometry(BRIDGE_WIDTH - 0.12, 0.03, 0.16), dangerLineMat);
  line.position.set(0, 0.015, end * (BRIDGE_HALF_LEN - 0.35));
  arenaGroup.add(line);
  const edgeTrim = new THREE.Mesh(new THREE.BoxGeometry(BRIDGE_WIDTH + 0.25, 0.52, 0.2), ironMat);
  edgeTrim.position.set(0, -0.2, end * (BRIDGE_HALF_LEN + 0.05));
  arenaGroup.add(edgeTrim);
}

// Center dueling circle crest inlaid on deck
const centerRing = new THREE.Mesh(
  new THREE.RingGeometry(1.15, 1.32, 36),
  new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
);
centerRing.rotation.x = -Math.PI / 2;
centerRing.position.set(0, 0.018, 0);
arenaGroup.add(centerRing);

// Heavy stone pedestal piers under the bridge descending into misty courtyard floor
for (const pz of [-3.6, 0, 3.6]) {
  const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.55, 6.2, 10), stoneMat);
  pier.position.set(0, -3.5, pz);
  arenaGroup.add(pier);
}

// Four corner iron lantern posts flanking the duel deck
for (const [tx, , tz] of torchPositions) {
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 4.2, 8), ironMat);
  post.position.set(tx, 1.1, tz);
  arenaGroup.add(post);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.1, 0.1), ironMat);
  arm.position.set(tx + (tx > 0 ? -0.32 : 0.32), 3.1, tz);
  arenaGroup.add(arm);
}

// Lower stone courtyard ground & distant castle perimeter walls
const courtyardGround = new THREE.Mesh(
  new THREE.PlaneGeometry(88, 88),
  new THREE.MeshStandardMaterial({ color: 0x201b24, roughness: 0.95 })
);
courtyardGround.rotation.x = -Math.PI / 2;
courtyardGround.position.y = -4.2;
arenaGroup.add(courtyardGround);

// Courtyard wall ring in the distance
for (let i = 0; i < 8; i++) {
  const a = (i / 8) * Math.PI * 2 + 0.2;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(16, 10, 1.4), stoneMat);
  wall.position.set(Math.cos(a) * 26, 0.8, Math.sin(a) * 26);
  wall.lookAt(0, 0.8, 0);
  arenaGroup.add(wall);
}

// Rising ambient torch embers in 3D courtyard
const emberGeo = new THREE.OctahedronGeometry(0.055, 0);
const emberMat = new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending });
const ambientEmbers = [];
for (let i = 0; i < 42; i++) {
  const m = new THREE.Mesh(emberGeo, emberMat);
  m.position.set((Math.random() - 0.5) * 14, -2 + Math.random() * 8, (Math.random() - 0.5) * 14);
  scene.add(m);
  ambientEmbers.push({ mesh: m, vy: 0.55 + Math.random() * 1.1, phase: Math.random() * 6.28 });
}

const sceneryPropsGroup = new THREE.Group();
scene.add(sceneryPropsGroup);

// ---------------------------------------------------------------------------
// Open-Source 3D Model Bank, Weapon Normalizer & Knight Visual Rigs
// ---------------------------------------------------------------------------
const modelBank = {
  knightGltf: null,
  sword: null,
  swordGold: null,
  estoc: null,
  shieldGold: null,
  shieldHeater: null,
  lantern: null,
  barrel: null,
  bonfire: null,
  house: null,
  fence: null,
};

function fitModel(srcScene, targetSize, { groundBottom = true, rotY = 0, castShadow = true, useSkeleton = false } = {}) {
  const wrap = new THREE.Group();
  const inner = useSkeleton ? SkeletonUtils.clone(srcScene) : srcScene.clone(true);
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

// Normalize any 3D sword GLB/glTF so hilt is at local origin (0,0,0) and blade extends along +Y!
function buildNormalizedSword(src, length = 1.48, glowHex = null) {
  const wrap = new THREE.Group();
  const inner = src.clone(true);
  inner.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner);
  const size = new THREE.Vector3();
  box.getSize(size);

  if (size.x >= size.y && size.x >= size.z) {
    inner.rotation.z = Math.PI / 2;
  } else if (size.z >= size.x && size.z >= size.y) {
    inner.rotation.x = -Math.PI / 2;
  }
  inner.updateMatrixWorld(true);

  const box2 = new THREE.Box3().setFromObject(inner);
  const size2 = new THREE.Vector3();
  box2.getSize(size2);
  const sc = length / (size2.y || 1);
  inner.scale.multiplyScalar(sc);
  inner.updateMatrixWorld(true);

  const box3 = new THREE.Box3().setFromObject(inner);
  const c3 = new THREE.Vector3();
  box3.getCenter(c3);
  // Anchor hilt slightly below crossguard at y = 0
  inner.position.set(-c3.x, -box3.min.y - length * 0.12, -c3.z);

  inner.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      if (o.material) {
        o.material = o.material.clone();
        o.material.metalness = Math.max(o.material.metalness ?? 0.5, 0.78);
        o.material.roughness = Math.min(o.material.roughness ?? 0.4, 0.25);
      }
    }
  });
  wrap.add(inner);

  // Subtle luminous blade-edge aura tube for unmistakable stance readability in battle!
  if (glowHex) {
    const auraMat = new THREE.MeshBasicMaterial({
      color: glowHex,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const aura = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.042, length * 0.76, 8), auraMat);
    aura.position.set(0, length * 0.52, 0);
    aura.name = 'blade-aura';
    wrap.add(aura);
  }
  return wrap;
}

// ---------------------------------------------------------------------------
// First-Person Player Sword Rig (mounted to camera for 1P AI mode!)
// ---------------------------------------------------------------------------
const fpSwordRig = new THREE.Group();
fpSwordRig.position.set(0.34, -0.34, -0.98);
camera.add(fpSwordRig);

const fpSwordPivot = new THREE.Group();
fpSwordRig.add(fpSwordPivot);

const fpSwordSlot = new THREE.Group();
fpSwordPivot.add(fpSwordSlot);

// Golden translucent parry aura ring around P1 first-person blade while guarding
const fpGuardRing = new THREE.Mesh(
  new THREE.RingGeometry(0.38, 0.43, 36),
  new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
);
fpGuardRing.position.set(0, 0.48, -0.05);
fpGuardRing.visible = false;
fpSwordPivot.add(fpGuardRing);

let fpSwordKind = null;
function refreshFirstPersonSword() {
  const src = modelBank.estoc || modelBank.swordGold || modelBank.sword;
  const kind = modelBank.estoc ? 'estoc' : modelBank.swordGold ? 'gold' : 'sword';
  if (!src || fpSwordKind === kind) return;
  while (fpSwordSlot.children.length > 0) fpSwordSlot.remove(fpSwordSlot.children[0]);
  const blade = buildNormalizedSword(src, 1.46, 0x38bdf8);
  blade.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  fpSwordSlot.add(blade);
  fpSwordKind = kind;
}

// ---------------------------------------------------------------------------
// 3D Duelist Knight Rigs (P2 Rival in 1P & 2P; P1 Knight visible in 2P PK!)
// ---------------------------------------------------------------------------
function createKnightRig(accentHex, isP1) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const modelSlot = new THREE.Group();
  bodyGroup.add(modelSlot);

  // Articulated sword-hand pivot right beside knight's sword hand (never blocking helmet visor!)
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.58, 1.08, 0.34);
  bodyGroup.add(weaponPivot);
  const swordSlot = new THREE.Group();
  weaponPivot.add(swordSlot);

  // Guard energy shield halo on weapon hand (sleek & non-obstructive)
  const guardHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.46, 0.50, 36),
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  guardHalo.position.set(0, 0.42, 0.2);
  guardHalo.visible = false;
  weaponPivot.add(guardHalo);

  // Shield pivot on left arm
  const shieldPivot = new THREE.Group();
  shieldPivot.position.set(-0.56, 1.12, 0.34);
  bodyGroup.add(shieldPivot);
  const shieldSlot = new THREE.Group();
  shieldPivot.add(shieldSlot);

  // Dizzy stagger stars above helmet
  const dizzyGroup = new THREE.Group();
  dizzyGroup.position.set(0, 2.38, 0);
  dizzyGroup.visible = false;
  for (let i = 0; i < 3; i++) {
    const star = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    const a = (i / 3) * Math.PI * 2;
    star.position.set(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42);
    dizzyGroup.add(star);
  }
  root.add(dizzyGroup);

  // Team under-foot aura ring
  const footRing = new THREE.Mesh(
    new THREE.RingGeometry(0.52, 0.66, 28),
    new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
  );
  footRing.rotation.x = -Math.PI / 2;
  footRing.position.y = 0.03;
  root.add(footRing);

  scene.add(root);
  return {
    root,
    bodyGroup,
    modelSlot,
    weaponPivot,
    swordSlot,
    shieldPivot,
    shieldSlot,
    guardHalo,
    dizzyGroup,
    accentHex,
    isP1,
    mixer: null,
    mountedKnight: false,
    mountedSwordKind: null,
    mountedShieldKind: null,
  };
}

const p1Rig = createKnightRig(0x38bdf8, true);
const p2Rig = createKnightRig(0xfb7185, false);

function refreshKnightRig(rig) {
  // Mount Quaternius KnightCharacter.glb with SkeletonUtils.clone
  if (modelBank.knightGltf && !rig.mountedKnight) {
    while (rig.modelSlot.children.length > 0) rig.modelSlot.remove(rig.modelSlot.children[0]);
    const knight = fitModel(modelBank.knightGltf.scene, 2.15, {
      groundBottom: true,
      rotY: 0, // Quaternius KnightCharacter faces +Z natively!
      castShadow: true,
      useSkeleton: true,
    });
    // Subtle armor crest tint so P1 (cobalt steel) & P2 (crimson knight) read distinctly!
    knight.traverse((o) => {
      if (o.isMesh && o.material) {
        o.material = o.material.clone();
        o.material.metalness = Math.max(o.material.metalness ?? 0.3, 0.55);
        o.material.roughness = Math.min(o.material.roughness ?? 0.6, 0.42);
        if (/cape|plume|cloth|trim|tunic|accent|chest/i.test(o.name) || (rig.isP1 && /red|crimson/i.test(o.material.name || ''))) {
          o.material.color.lerp(new THREE.Color(rig.accentHex), 0.55);
        }
      }
    });
    rig.modelSlot.add(knight);

    // Play idle animation if the GLB includes one
    if (modelBank.knightGltf.animations && modelBank.knightGltf.animations.length > 0) {
      const mixer = new THREE.AnimationMixer(knight);
      const idleClip =
        modelBank.knightGltf.animations.find((c) => /idle/i.test(c.name)) ||
        modelBank.knightGltf.animations[0];
      if (idleClip) {
        const act = mixer.clipAction(idleClip);
        act.timeScale = 0.85;
        act.play();
        rig.mixer = mixer;
      }
    }
    rig.mountedKnight = true;
  }

  // Mount Sword
  const swordSrc = rig.isP1
    ? (modelBank.estoc || modelBank.swordGold || modelBank.sword)
    : (modelBank.sword || modelBank.swordGold);
  const swordKind = rig.isP1
    ? (modelBank.estoc ? 'estoc' : modelBank.swordGold ? 'gold' : 'sword')
    : (modelBank.sword ? 'sword' : 'gold');
  if (swordSrc && rig.mountedSwordKind !== swordKind) {
    while (rig.swordSlot.children.length > 0) rig.swordSlot.remove(rig.swordSlot.children[0]);
    const sw = buildNormalizedSword(swordSrc, 1.56, rig.accentHex);
    rig.swordSlot.add(sw);
    rig.mountedSwordKind = swordKind;
  }

  // Mount Shield
  const shieldSrc = rig.isP1
    ? (modelBank.shieldHeater || modelBank.shieldGold)
    : (modelBank.shieldGold || modelBank.shieldHeater);
  const shieldKind = rig.isP1
    ? (modelBank.shieldHeater ? 'heater' : 'celtic')
    : (modelBank.shieldGold ? 'celtic' : 'heater');
  if (shieldSrc && rig.mountedShieldKind !== shieldKind) {
    while (rig.shieldSlot.children.length > 0) rig.shieldSlot.remove(rig.shieldSlot.children[0]);
    const sh = fitModel(shieldSrc, 0.92, { groundBottom: false, rotY: 0, castShadow: true });
    rig.shieldSlot.add(sh);
    rig.mountedShieldKind = shieldKind;
  }
}

function populateCourtyardScenery() {
  while (sceneryPropsGroup.children.length > 0) sceneryPropsGroup.remove(sceneryPropsGroup.children[0]);

  // Hanging Poly Haven Lantern_01 on the 4 iron arena posts with glowing flame core
  if (modelBank.lantern) {
    for (const [tx, , tz] of torchPositions) {
      const lanWrap = new THREE.Group();
      const lan = fitModel(modelBank.lantern, 1.25, { groundBottom: false, castShadow: false });
      lan.traverse((o) => {
        if (o.isMesh && o.material) {
          o.material = o.material.clone();
          if (/glass|shade|glow/i.test(o.name) || o.material.transparent) {
            o.material.emissive = new THREE.Color(0xff9b38);
            o.material.emissiveIntensity = 1.6;
          }
        }
      });
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffd27d })
      );
      bulb.position.y = -0.06;
      lanWrap.add(lan, bulb);
      lanWrap.position.set(tx + (tx > 0 ? -0.58 : 0.58), 2.65, tz);
      sceneryPropsGroup.add(lanWrap);
    }
  }

  // Poly Haven Barrel_01 clusters in courtyard corners
  if (modelBank.barrel) {
    const spots = [
      [-6.8, -4.2, -5.2], [-7.9, -4.2, -4.3],
      [ 6.8, -4.2, -5.2], [ 7.8, -4.2, -4.1],
      [-7.2, -4.2,  4.8], [ 7.2, -4.2,  4.8],
    ];
    for (const [bx, by, bz] of spots) {
      const b = fitModel(modelBank.barrel, 1.35, { groundBottom: true, rotY: bx, castShadow: false });
      b.position.set(bx, by, bz);
      sceneryPropsGroup.add(b);
    }
  }

  // Quaternius Bonfire_Lit.glb braziers glowing around the courtyard below
  if (modelBank.bonfire) {
    for (const [fx, fz] of [[-5.6, -7.8], [5.6, -7.8], [-6.8, 0], [6.8, 0]]) {
      const bf = fitModel(modelBank.bonfire, 1.9, { groundBottom: true, rotY: fx, castShadow: false });
      bf.position.set(fx, -4.2, fz);
      sceneryPropsGroup.add(bf);
    }
  }

  // Quaternius Medieval Village Houses & Fences framing the courtyard skyline
  if (modelBank.house) {
    const houses = [
      { x: -12.5, z: -15.5, rot: 0.45, sc: 9.2 },
      { x:  12.5, z: -15.5, rot: -0.45, sc: 9.5 },
      { x:   0.0, z: -20.5, rot: 0, sc: 10.5 },
      { x:  15.5, z:  -1.0, rot: -1.55, sc: 8.8 },
    ];
    for (const h of houses) {
      const hm = fitModel(modelBank.house, h.sc, { groundBottom: true, rotY: h.rot, castShadow: false });
      hm.position.set(h.x, -4.2, h.z);
      sceneryPropsGroup.add(hm);
    }
  }

  if (modelBank.fence) {
    for (let i = -2; i <= 2; i++) {
      const fn = fitModel(modelBank.fence, 3.4, { groundBottom: true, rotY: 0, castShadow: false });
      fn.position.set(i * 3.2, -4.2, -10.5);
      sceneryPropsGroup.add(fn);
    }
  }
}

async function loadOpenSourceAssets() {
  const loadGltfFull = (url) =>
    gltfLoader.loadAsync(url).catch((e) => { console.warn('3D load warn:', url, e); return null; });
  const loadTex = (url, repX, repY, srgb) =>
    texLoader.loadAsync(url).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repX, repY);
      t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }).catch(() => null);

  // Fire HDRI in parallel (never blocks hero pill or Stage 2!)
  new HDRLoader()
    .setCrossOrigin('anonymous')
    .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/fireplace_1k.hdr`)
    .then((hdrTex) => {
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = pmrem.fromEquirectangular(hdrTex).texture;
      scene.environmentIntensity = 1.15;
    })
    .catch(() => {});

  // Stage 1: Hero Knight, Swords & Celtic Golden Shield (fast Quaternius GLBs!)
  await Promise.all([
    loadGltfFull(`${QUAT_CDN}/single_knight_pack/KnightCharacter.glb`).then((g) => {
      if (g) { modelBank.knightGltf = g; refreshKnightRig(p1Rig); refreshKnightRig(p2Rig); }
    }),
    loadGltfFull(`${QUAT_CDN}/medieval_weapons_pack/Sword.glb`).then((g) => {
      if (g) { modelBank.sword = g.scene; refreshKnightRig(p2Rig); refreshFirstPersonSword(); }
    }),
    loadGltfFull(`${QUAT_CDN}/medieval_weapons_pack/Sword_Golden.glb`).then((g) => {
      if (g) { modelBank.swordGold = g.scene; refreshKnightRig(p1Rig); refreshFirstPersonSword(); }
    }),
    loadGltfFull(`${QUAT_CDN}/medieval_weapons_pack/Shield_Celtic_Golden.glb`).then((g) => {
      if (g) { modelBank.shieldGold = g.scene; refreshKnightRig(p2Rig); refreshKnightRig(p1Rig); }
    }),
    loadGltfFull(`${QUAT_CDN}/medieval_weapons_pack/Shield_Heater.glb`).then((g) => {
      if (g) { modelBank.shieldHeater = g.scene; refreshKnightRig(p1Rig); }
    }),
  ]);

  if (loadingPill) loadingPill.hidden = true;

  // Stage 2: Photorealistic Poly Haven Antique Estoc, Lanterns, Barrels, Deck PBR & Medieval Courtyard
  Promise.all([
    loadGltfFull(`${PH_CDN}/Models/gltf/1k/antique_estoc/antique_estoc_1k.gltf`).then((g) => {
      if (g) { modelBank.estoc = g.scene; refreshFirstPersonSword(); refreshKnightRig(p1Rig); }
    }),
    loadGltfFull(`${PH_CDN}/Models/gltf/1k/Lantern_01/Lantern_01_1k.gltf`).then((g) => {
      if (g) { modelBank.lantern = g.scene; populateCourtyardScenery(); }
    }),
    loadGltfFull(`${PH_CDN}/Models/gltf/1k/Barrel_01/Barrel_01_1k.gltf`).then((g) => {
      if (g) { modelBank.barrel = g.scene; populateCourtyardScenery(); }
    }),
    loadGltfFull(`${QUAT_CDN}/medieval_village_pack/Bonfire_Lit.glb`).then((g) => {
      if (g) { modelBank.bonfire = g.scene; populateCourtyardScenery(); }
    }),
    loadGltfFull(`${QUAT_CDN}/medieval_village_pack/House_1.glb`).then((g) => {
      if (g) { modelBank.house = g.scene; populateCourtyardScenery(); }
    }),
    loadGltfFull(`${QUAT_CDN}/medieval_village_pack/Fence.glb`).then((g) => {
      if (g) { modelBank.fence = g.scene; populateCourtyardScenery(); }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_floor_deck/wood_floor_deck_diff_1k.jpg`, 2, 5, true).then((t) => {
      if (t) { deckMat.map = t; deckMat.color.setHex(0xe5cdb5); deckMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_floor_deck/wood_floor_deck_nor_gl_1k.jpg`, 2, 5, false).then((t) => {
      if (t) { deckMat.normalMap = t; deckMat.normalScale = new THREE.Vector2(0.9, 0.9); deckMat.needsUpdate = true; }
    }),
  ]);
}

// ---------------------------------------------------------------------------
// 3D Metallic Clash Sparks & Energy Slash Arcs
// ---------------------------------------------------------------------------
const spark3DGeo = new THREE.BoxGeometry(0.032, 0.032, 0.24);
const sparks3D = [];
const arcs3D = [];

function spawn3DSparks(worldPos, colorHex, count = 26) {
  clashFlashLight.position.copy(worldPos);
  clashFlashLight.color.set(colorHex);
  clashFlashLight.intensity = 12.0;

  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? 0xffffff : colorHex,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(spark3DGeo, mat);
    mesh.position.copy(worldPos);
    const theta = Math.random() * Math.PI * 2;
    const phi = (Math.random() - 0.25) * Math.PI;
    const spd = 3.2 + Math.random() * 8.5;
    const vx = Math.cos(theta) * Math.cos(phi) * spd;
    const vy = Math.sin(phi) * spd + 2.4;
    const vz = Math.sin(theta) * Math.cos(phi) * spd;
    scene.add(mesh);
    sparks3D.push({ mesh, mat, vx, vy, vz, life: 0.35 + Math.random() * 0.38, maxLife: 0.72 });
  }
  while (sparks3D.length > 150) {
    const old = sparks3D.shift();
    scene.remove(old.mesh);
    old.mat.dispose();
  }
}

function spawn3DSlashArc(worldPos, stanceId, colorHex, isParry = false) {
  const geo = isParry
    ? new THREE.RingGeometry(0.42, 0.47, 40)
    : new THREE.RingGeometry(0.76, 0.94, 28, 1, -0.82, 1.64);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: isParry ? 0.72 : 0.85,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(worldPos);
  if (!isParry) {
    const stAng = STANCES[stanceId]?.angle ?? -Math.PI / 2;
    mesh.rotation.z = -(stAng + Math.PI / 2);
  }
  scene.add(mesh);
  arcs3D.push({ mesh, geo, mat, life: isParry ? 0.28 : 0.22, maxLife: isParry ? 0.28 : 0.22, isParry });
}

// ---------------------------------------------------------------------------
// Fighter Factory & Game State (100% preserved combat rules!)
// ---------------------------------------------------------------------------
function makeFighter(id, startX, facing, primaryColor, glowColor) {
  return {
    id,
    x: startX,
    vx: 0,
    yOff: 0,
    vy: 0,
    facing,
    color: primaryColor,
    glow: glowColor,
    hp: 5,
    maxHp: 5,
    bladeAngle: -Math.PI / 2,
    targetAngle: -Math.PI / 2,
    stance: 'vertical',
    guarding: false,
    staggerTimer: 0,
    flashTimer: 0,
    attackTimer: 0,
    attackPhase: 'idle',
    attackStance: 'vertical',
    attackHitResolved: false,
    attackCooldown: 0,
    ringOut: false,
    imuPeakMag: 0,
    imuPeakGyro: [0, 0, 0],
    imuPeakEnd: 0,
    imuSlashLock: 0,
    imuConnected: false,
  };
}

const state = {
  phase: 'menu', // 'menu' | 'round_intro' | 'fight' | 'round_over' | 'ended'
  mode: 'ai',    // 'ai' | 'pvp'
  aiRank: 'master',
  round: 1,
  p1Wins: 0,
  p2Wins: 0,
  roundTimer: 60,
  pauseTimer: 0,
  totalParries: 0,
  totalCounters: 0,

  p1: makeFighter('p1', -0.26, 1, '#38bdf8', '#0ea5e9'),
  p2: makeFighter('p2', 0.26, -1, '#fb7185', '#e11d48'),

  aiThinkTimer: 0.7,
  aiGuardTimer: 0,
  aiTargetStance: 'vertical',

  popups: [],
  hitStop: 0,
  shake: 0,
  flashAlpha: 0,
  flashColor: '#ffffff',
  keysDown: new Set(),
};

// ---------------------------------------------------------------------------
// VoiceStick GameShell Integration (EXACT 1P & 2P Dual-StickS3 logic!)
// ---------------------------------------------------------------------------
const shell = new VoiceStickGameShell({
  title: '体感剑道对决 3D',
  subtitle: 'SWORDPLAY DUEL 3D PBR',
  roles: ['player1', 'player2'],
  accent: '#f97316',
  controlsHint: 'StickS3 旋转剑身 · 按住语音键格挡 · 高速挥剑斩击 | P1: 鼠标或 I/K/J/L + Space 格挡 · P2: 方向键 + Enter 格挡',
  onSample: (_sample, role, tracker) => {
    if (shell.calibOpen) return;
    const fighter = role === 'player2' && state.mode === 'pvp' ? state.p2 : role === 'player1' ? state.p1 : null;
    if (!fighter) return;
    fighter.imuConnected = true;

    const rawAng = trackerToBladeAngle(tracker);
    fighter.targetAngle = fighter.facing === 1 ? rawAng : Math.PI - rawAng;
    fighter.stance = angleToStance(rawAng);

    if (state.phase !== 'fight') return;
    if (fighter.staggerTimer > 0 || fighter.ringOut) return;

    const now = performance.now();
    if (!fighter.guarding && tracker.gyroMag > 215 && now > fighter.imuSlashLock) {
      if (tracker.gyroMag > fighter.imuPeakMag) {
        fighter.imuPeakMag = tracker.gyroMag;
        fighter.imuPeakGyro = [...tracker.gyro];
      }
      if (fighter.imuPeakEnd === 0) fighter.imuPeakEnd = now + 40;
    }

    if (fighter.imuPeakEnd > 0 && (now >= fighter.imuPeakEnd || tracker.gyroMag < fighter.imuPeakMag * 0.7)) {
      const [gx, gy, gz] = fighter.imuPeakGyro;
      const sweepAngle = Math.atan2(-gx, -gy - gz * 0.45);
      const slashStance = angleToStance(sweepAngle);
      fighter.imuPeakEnd = 0;
      fighter.imuPeakMag = 0;
      fighter.imuSlashLock = now + 240;
      initiateSlash(fighter, slashStance);
    }
  },
  onButton: ({ role, button, action }) => {
    if (button === 'primary') {
      if (action === 'down' && (state.phase === 'menu' || state.phase === 'ended')) {
        startMatch();
        return;
      }
      const fighter = role === 'player2' && state.mode === 'pvp' ? state.p2 : state.p1;
      fighter.guarding = action === 'down';
      if (action === 'down' && state.phase === 'fight') {
        shell.sfx.tone({ freq: 420, endFreq: 560, duration: 0.06, type: 'triangle', gain: 0.1 });
      }
    } else if (button === 'secondary' && action === 'down' && state.phase === 'fight') {
      const fighter = role === 'player2' && state.mode === 'pvp' ? state.p2 : state.p1;
      if (fighter.staggerTimer <= 0 && !fighter.ringOut) {
        fighter.vx -= fighter.facing * 0.85;
        shell.sfx.whoosh(1.2);
      }
    }
  },
  onStatusChange: ({ rolesBound }) => {
    if (rolesBound >= 2 && state.phase === 'menu') {
      setMode('pvp');
    }
  },
});

// ---------------------------------------------------------------------------
// UI Wiring
// ---------------------------------------------------------------------------
function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll('#mode-selector .vs-chip, #end-mode-selector .vs-chip').forEach((c) => {
    c.classList.toggle('active', c.dataset.mode === mode);
  });
  rankSelector.style.display = mode === 'ai' ? 'flex' : 'none';
}

function setRank(rank) {
  if (!AI_RANKS[rank]) return;
  state.aiRank = rank;
  document.querySelectorAll('#rank-selector .vs-chip').forEach((c) => {
    c.classList.toggle('active', c.dataset.rank === rank);
  });
}

document.querySelectorAll('#mode-selector .vs-chip, #end-mode-selector .vs-chip').forEach((c) => {
  c.addEventListener('click', () => {
    shell.sfx.tone({ freq: 560, duration: 0.06, gain: 0.1 });
    setMode(c.dataset.mode);
  });
});

document.querySelectorAll('#rank-selector .vs-chip').forEach((c) => {
  c.addEventListener('click', () => {
    shell.sfx.tone({ freq: 620, duration: 0.06, gain: 0.1 });
    setRank(c.dataset.rank);
  });
});

btnStart.addEventListener('click', () => startMatch());
btnReplay.addEventListener('click', () => startMatch());

function startMatch() {
  shell.sfx.ensure();
  shell.sfx.clang();
  state.round = 1;
  state.p1Wins = 0;
  state.p2Wins = 0;
  state.totalParries = 0;
  state.totalCounters = 0;

  overlayStart.hidden = true;
  overlayEnd.hidden = true;
  hudDuel.hidden = false;

  p1NameEl.textContent = 'P1 苍蓝剑客';
  p2NameEl.textContent = state.mode === 'ai' ? `AI ${AI_RANKS[state.aiRank].label}` : 'P2 绯红剑客';

  beginRound();
}

function beginRound() {
  const p1Imu = state.p1.imuConnected;
  const p2Imu = state.p2.imuConnected;
  state.p1 = makeFighter('p1', -0.26, 1, '#38bdf8', '#0ea5e9');
  state.p2 = makeFighter('p2', 0.26, -1, '#fb7185', '#e11d48');
  state.p1.imuConnected = p1Imu;
  state.p2.imuConnected = p2Imu;

  state.roundTimer = 60;
  state.phase = 'round_intro';
  state.pauseTimer = 1.05;
  state.aiThinkTimer = 0.65;
  state.aiGuardTimer = 0;

  addPopup(`⚔️ ROUND ${state.round} · 拔剑！`, W * 0.5, H * 0.34, '#fde047', 34);
  shell.sfx.whoosh(1.1);
  updateHud();
}

function updateHud() {
  p1RoundsEl.textContent = `${state.p1Wins >= 1 ? '●' : '○'}${state.p1Wins >= 2 ? '●' : '○'}`;
  p2RoundsEl.textContent = `${state.p2Wins >= 1 ? '●' : '○'}${state.p2Wins >= 2 ? '●' : '○'}`;
  p1HeartsEl.textContent = '♥'.repeat(Math.max(0, state.p1.hp)) + '♡'.repeat(Math.max(0, 5 - state.p1.hp));
  p2HeartsEl.textContent = '♥'.repeat(Math.max(0, state.p2.hp)) + '♡'.repeat(Math.max(0, 5 - state.p2.hp));

  p1StanceEl.textContent = state.p1.staggerTimer > 0
    ? '⚠️ 硬直破绽!'
    : `${state.p1.guarding ? '🛡️ 格挡 ' : '姿态: '}${STANCES[state.p1.stance].label}`;
  p2StanceEl.textContent = state.p2.staggerTimer > 0
    ? '⚠️ 硬直破绽!'
    : `${state.p2.guarding ? '🛡️ 格挡 ' : '姿态: '}${STANCES[state.p2.stance].label}`;

  hudRoundEl.textContent = `ROUND ${state.round}`;
  hudTimerEl.textContent = String(Math.ceil(state.roundTimer));
}

// ---------------------------------------------------------------------------
// Combat Resolution: Slash, Perpendicular Parry, Stagger & Ring-Out
// ---------------------------------------------------------------------------
function initiateSlash(fighter, stanceId) {
  if (state.phase !== 'fight') return;
  if (fighter.staggerTimer > 0 || fighter.ringOut) return;
  if (fighter.attackCooldown > 0 || fighter.attackPhase !== 'idle') return;

  fighter.stance = stanceId;
  fighter.attackStance = stanceId;
  fighter.targetAngle = fighter.facing === 1 ? STANCES[stanceId].angle : Math.PI - STANCES[stanceId].angle;
  fighter.attackPhase = 'windup';
  fighter.attackTimer = 0.11;
  fighter.attackHitResolved = false;
  fighter.attackCooldown = 0.34;
  shell.sfx.whoosh(1.0 + Math.random() * 0.25);
}

function resolveAttackHit(attacker, defender) {
  attacker.attackHitResolved = true;
  attacker.vx += attacker.facing * 0.38;

  const clashZ = -((attacker.x + defender.x) * 0.5) * 4.7;
  const clashPos3D = new THREE.Vector3(0, 1.48, clashZ);
  const screenClash = worldToScreen(clashPos3D);

  spawn3DSlashArc(clashPos3D, attacker.attackStance, attacker.color, false);

  if (Math.abs(attacker.x - defender.x) > 0.78) return;

  const defStance = STANCES[defender.stance];
  const isParried = defender.guarding && defender.staggerTimer <= 0 && defStance.blocks === attacker.attackStance;

  if (isParried) {
    state.totalParries++;
    attacker.staggerTimer = 1.15;
    attacker.attackPhase = 'idle';
    attacker.vx -= attacker.facing * 1.15;
    defender.vx -= defender.facing * 0.22;

    state.hitStop = 0.08;
    state.shake = 18;
    state.flashAlpha = 0.45;
    state.flashColor = '#fde047';

    shell.sfx.clang();
    spawn3DSparks(clashPos3D, 0xfde047, 36);
    spawn3DSlashArc(clashPos3D, attacker.attackStance, 0xfde047, true);
    addPopup('⚡ 完美弹反 PARRY! 破绽出现!', screenClash.x, clamp(screenClash.y - 60, 130, H - 140), '#fde047', 26);
    updateHud();
    return;
  }

  const isCounter = defender.staggerTimer > 0;
  const isGuardBreak = defender.guarding && !isParried;
  const dmg = isCounter ? 2 : 1;
  const push = isCounter ? 2.15 : isGuardBreak ? 1.35 : 1.55;

  defender.hp = Math.max(0, defender.hp - dmg);
  defender.staggerTimer = 0;
  defender.flashTimer = 0.28;
  defender.vx += attacker.facing * push;

  state.hitStop = isCounter ? 0.095 : 0.055;
  state.shake = isCounter ? 24 : 14;
  state.flashAlpha = isCounter ? 0.5 : 0.28;
  state.flashColor = attacker.color;

  if (isCounter) {
    state.totalCounters++;
    shell.sfx.slash(6);
    shell.sfx.hit(1.0);
    spawn3DSparks(clashPos3D, 0xfde047, 40);
    spawn3DSlashArc(clashPos3D, attacker.attackStance, 0xfde047, true);
    addPopup('💥 破绽重击 COUNTER! -2', screenClash.x, clamp(screenClash.y - 70, 130, H - 140), '#fde047', 30);
  } else if (isGuardBreak) {
    shell.sfx.slash(3);
    shell.sfx.hit(0.8);
    spawn3DSparks(clashPos3D, 0xfb923c, 26);
    addPopup('破防斩击 GUARD BREAK! -1', screenClash.x, clamp(screenClash.y - 60, 130, H - 140), '#fb923c', 24);
  } else {
    shell.sfx.slash(2);
    shell.sfx.hit(0.75);
    spawn3DSparks(clashPos3D, attacker.color, 22);
    addPopup('⚔️ 命中 -1', screenClash.x, clamp(screenClash.y - 55, 130, H - 140), '#ffffff', 22);
  }

  updateHud();
  if (defender.hp <= 0) {
    winRound(attacker.id, 'KO! 血量归零');
  }
}

function winRound(winnerId, reason) {
  if (state.phase !== 'fight') return;
  state.phase = 'round_over';
  state.pauseTimer = 1.9;

  if (winnerId === 'p1') state.p1Wins++;
  else state.p2Wins++;

  const winnerName = winnerId === 'p1' ? 'P1 苍蓝剑客' : (state.mode === 'ai' ? 'AI 剑豪' : 'P2 绯红剑客');
  addPopup(`🏆 ${winnerName} 胜出 · ${reason}`, W * 0.5, H * 0.30, '#fde047', 30);
  shell.sfx.fanfare();
  updateHud();
}

function finishMatch() {
  state.phase = 'ended';
  hudDuel.hidden = true;
  overlayEnd.hidden = false;

  const p1Won = state.p1Wins > state.p2Wins;
  endBadge.textContent = p1Won ? '🏆 P1 CHAMPION' : (state.mode === 'ai' ? 'AI VICTORY' : '🏆 P2 CHAMPION');
  endTitle.textContent = p1Won
    ? '苍蓝剑客 登顶决胜！'
    : state.mode === 'ai'
    ? '剑道修行仍需精进！'
    : '绯红剑客 制霸擂台！';
  endScore.textContent = `${state.p1Wins} : ${state.p2Wins}`;
  endParries.textContent = `${state.totalParries} 次`;
  endCounters.textContent = `${state.totalCounters} 次`;
}

function addPopup(text, x, y, color = '#fff', size = 24) {
  // Keep combat banners cleanly stacked with zero text overlap!
  for (const existing of state.popups) {
    if (Math.abs(existing.y - y) < 42) {
      existing.y -= 44;
      existing.life = Math.min(existing.life, 0.35);
    }
  }
  state.popups.push({ text, x, y, color, size, life: 1.05, maxLife: 1.05 });
}

function worldToScreen(pos3D) {
  const v = pos3D.clone().project(camera);
  return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H };
}

// ---------------------------------------------------------------------------
// AI Duelist Brain
// ---------------------------------------------------------------------------
function updateAi(dt) {
  if (state.mode !== 'ai' || state.phase !== 'fight') return;
  const cfg = AI_RANKS[state.aiRank];
  const ai = state.p2;
  const p1 = state.p1;

  if (ai.staggerTimer > 0 || ai.ringOut) {
    ai.guarding = false;
    return;
  }

  if (p1.attackPhase === 'windup' && state.aiGuardTimer <= 0) {
    if (Math.random() < cfg.blockAcc) {
      const counterGuard = STANCES[p1.attackStance].blocks;
      ai.stance = counterGuard;
      ai.targetAngle = Math.PI - STANCES[counterGuard].angle;
      ai.guarding = true;
      state.aiGuardTimer = 0.36;
    }
  }

  if (state.aiGuardTimer > 0) {
    state.aiGuardTimer -= dt;
    if (state.aiGuardTimer <= 0) ai.guarding = false;
  }

  if (p1.staggerTimer > 0.12 && ai.attackCooldown <= 0 && Math.random() < cfg.counterChance) {
    ai.guarding = false;
    initiateSlash(ai, STANCE_LIST[Math.floor(Math.random() * 4)]);
    return;
  }

  state.aiThinkTimer -= dt;
  if (state.aiThinkTimer <= 0) {
    const [minI, maxI] = cfg.attackInterval;
    state.aiThinkTimer = minI + Math.random() * (maxI - minI);
    let chosen;
    if (p1.guarding && Math.random() < cfg.blockAcc) {
      const nonBlocked = STANCE_LIST.filter((s) => STANCES[p1.stance].blocks !== s);
      chosen = nonBlocked[Math.floor(Math.random() * nonBlocked.length)];
    } else {
      chosen = STANCE_LIST[Math.floor(Math.random() * 4)];
    }
    ai.guarding = false;
    ai.stance = chosen;
    ai.targetAngle = Math.PI - STANCES[chosen].angle;
    initiateSlash(ai, chosen);
  }
}

// ---------------------------------------------------------------------------
// Mouse & Keyboard Fallback Controls (P1 + P2 preserved!)
// ---------------------------------------------------------------------------
glCanvas.addEventListener('pointermove', (e) => {
  if (state.p1.imuConnected || state.phase !== 'fight') return;
  const refX = state.mode === 'ai' ? W * 0.5 : W * 0.5 + state.p1.x * (W * 0.36);
  const refY = H * 0.55;
  const ang = Math.atan2(e.clientY - refY, e.clientX - refX);
  state.p1.targetAngle = ang;
  state.p1.stance = angleToStance(ang);
});

glCanvas.addEventListener('pointerdown', (e) => {
  if (state.phase !== 'fight') return;
  shell.sfx.ensure();
  if (e.button === 2) {
    state.p1.guarding = true;
  } else if (e.button === 0 && !state.p1.guarding) {
    initiateSlash(state.p1, state.p1.stance);
  }
});

glCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('pointerup', (e) => {
  if (e.button === 2) state.p1.guarding = false;
});

const P1_STANCE_KEYS = { KeyI: 'vertical', KeyK: 'horizontal', KeyJ: 'diagL', KeyL: 'diagR' };
const P2_STANCE_KEYS = { ArrowUp: 'vertical', ArrowDown: 'horizontal', ArrowLeft: 'diagL', ArrowRight: 'diagR' };

window.addEventListener('keydown', (e) => {
  state.keysDown.add(e.code);
  if (e.repeat) return;

  if (e.code === 'Space') {
    e.preventDefault();
    if (state.phase === 'menu' || state.phase === 'ended') {
      startMatch();
    } else if (state.phase === 'fight') {
      shell.sfx.ensure();
      state.p1.guarding = true;
    }
    return;
  }

  if (e.code === 'Enter') {
    e.preventDefault();
    if (state.phase === 'menu' || state.phase === 'ended') {
      startMatch();
    } else if (state.phase === 'fight' && state.mode === 'pvp') {
      shell.sfx.ensure();
      state.p2.guarding = true;
    }
    return;
  }

  if (state.phase !== 'fight') return;

  if (P1_STANCE_KEYS[e.code]) {
    shell.sfx.ensure();
    const st = P1_STANCE_KEYS[e.code];
    state.p1.stance = st;
    state.p1.targetAngle = STANCES[st].angle;
    if (!state.p1.guarding) initiateSlash(state.p1, st);
  }

  if (state.mode === 'pvp' && P2_STANCE_KEYS[e.code]) {
    e.preventDefault();
    shell.sfx.ensure();
    const st = P2_STANCE_KEYS[e.code];
    state.p2.stance = st;
    state.p2.targetAngle = Math.PI - STANCES[st].angle;
    if (!state.p2.guarding) initiateSlash(state.p2, st);
  }
});

window.addEventListener('keyup', (e) => {
  state.keysDown.delete(e.code);
  if (e.code === 'Space') state.p1.guarding = false;
  if (e.code === 'Enter' && state.mode === 'pvp') state.p2.guarding = false;
});

// ---------------------------------------------------------------------------
// 3D Animation Sync for Knights, First-Person Sword & Camera
// ---------------------------------------------------------------------------
const camPos = new THREE.Vector3(0.28, 2.15, 3.85);
const camLook = new THREE.Vector3(0, 1.45, -1.2);
const targetCamPos = new THREE.Vector3();
const targetCamLook = new THREE.Vector3();

function syncKnightVisual(rig, f, tSec) {
  const zPos = -f.x * 4.7;
  const yDrop = f.ringOut ? -f.yOff * 0.018 : 0;
  rig.root.position.set(0, yDrop, zPos);
  // P1 stands at +Z facing -Z (rotY = PI); P2 stands at -Z facing +Z (rotY = 0)
  rig.root.rotation.y = f.facing > 0 ? Math.PI : 0;

  // Dramatic body lean during windup / strike / stagger / ring-out
  let pitch = 0;
  let roll = 0;
  if (f.ringOut) {
    pitch = -0.8;
    roll = Math.sin(tSec * 12) * 0.5;
  } else if (f.attackPhase === 'windup') {
    pitch = -0.18;
  } else if (f.attackPhase === 'active') {
    pitch = 0.28;
  } else if (f.staggerTimer > 0) {
    pitch = -0.28;
    roll = Math.sin(tSec * 24) * 0.14;
  } else {
    pitch = Math.sin(tSec * 3.4 + (f.facing > 0 ? 0 : 1.5)) * 0.025;
  }
  rig.bodyGroup.rotation.x = lerp(rig.bodyGroup.rotation.x, pitch, 0.25);
  rig.bodyGroup.rotation.z = lerp(rig.bodyGroup.rotation.z, roll, 0.25);

  // Stagger stars
  rig.dizzyGroup.visible = f.staggerTimer > 0 && !f.ringOut;
  if (rig.dizzyGroup.visible) rig.dizzyGroup.rotation.y = tSec * 6.5;

  // Sword stance & attack swing (normalized cleanly so sword ALWAYS points upright/across, NEVER upside down!)
  const stanceMap = {
    vertical:   0,
    horizontal: f.facing < 0 ? -Math.PI * 0.44 : Math.PI * 0.44,
    diagL:      f.facing < 0 ? -Math.PI * 0.24 : Math.PI * 0.24,
    diagR:      f.facing < 0 ?  Math.PI * 0.24 : -Math.PI * 0.24,
  };
  let bladeRollZ = stanceMap[f.stance] ?? 0;

  let attackPitchX = 0.14;
  let handZ = 0.36;
  let handX = 0.58;
  if (f.guarding && f.staggerTimer <= 0) {
    handX = 0.22;
    handZ = 0.66;
    attackPitchX = 0.05;
  } else if (f.attackPhase === 'windup') {
    attackPitchX = -0.52;
    handZ = 0.14;
  } else if (f.attackPhase === 'active') {
    attackPitchX = 0.92;
    handZ = 0.92;
    handX = 0.26;
  } else if (f.staggerTimer > 0) {
    attackPitchX = -0.38;
    bladeRollZ += f.facing < 0 ? -0.45 : 0.45;
  }

  rig.weaponPivot.position.x = lerp(rig.weaponPivot.position.x, handX, 0.28);
  rig.weaponPivot.position.z = lerp(rig.weaponPivot.position.z, handZ, 0.28);
  rig.weaponPivot.rotation.z = lerp(rig.weaponPivot.rotation.z, bladeRollZ, 0.3);
  rig.weaponPivot.rotation.x = lerp(rig.weaponPivot.rotation.x, attackPitchX, 0.32);

  // Raise shield when guarding
  rig.shieldPivot.position.x = lerp(rig.shieldPivot.position.x, f.guarding ? -0.22 : -0.56, 0.25);
  rig.shieldPivot.position.z = lerp(rig.shieldPivot.position.z, f.guarding ? 0.64 : 0.34, 0.25);
  rig.guardHalo.visible = f.guarding && f.staggerTimer <= 0 && !f.ringOut;
  if (rig.guardHalo.visible) {
    const pulse = 0.94 + Math.sin(tSec * 14) * 0.08;
    rig.guardHalo.scale.setScalar(pulse);
  }
}

function syncFirstPersonSword(f, tSec) {
  const showFP = state.mode === 'ai';
  fpSwordRig.visible = showFP;
  p1Rig.root.visible = !showFP;
  if (!showFP) return;

  // Frame 100% of the steel blade & ornate guard inside viewport across ALL 4 stances!
  // Positive rollZ tilts +Y blade LEFT across center of screen (never off-screen right!)
  let targetX = 0.38;
  let targetY = -0.46 + Math.sin(tSec * 3.8) * 0.015;
  let targetZ = -1.04;
  let pitchX = -0.20;
  let yawY = -0.10;
  let rollZ = 0.12;

  if (f.stance === 'horizontal') {
    targetX = 0.56;
    targetY = -0.26;
    rollZ = 1.44;
  } else if (f.stance === 'diagL') {
    targetX = 0.46;
    targetY = -0.42;
    rollZ = 0.62;
  } else if (f.stance === 'diagR') {
    targetX = -0.18;
    targetY = -0.44;
    rollZ = -0.58;
  }

  if (f.staggerTimer > 0) {
    targetX = 0.46;
    targetY = -0.44;
    pitchX = 0.12;
    rollZ = 0.58 + Math.sin(tSec * 22) * 0.16;
  } else if (f.guarding) {
    targetX = f.stance === 'horizontal' ? 0.48 : 0.14;
    targetY = -0.30;
    targetZ = -0.94;
    pitchX = -0.05;
    yawY = 0;
  } else if (f.attackPhase === 'windup') {
    targetX += 0.12;
    targetY += 0.06;
    targetZ = -0.92;
    pitchX = 0.22;
    rollZ -= 0.28;
  } else if (f.attackPhase === 'active') {
    targetX = 0.12;
    targetY = -0.26;
    targetZ = -1.14;
    pitchX = -0.48;
    yawY = 0.32;
    rollZ += 0.45;
  }

  fpSwordRig.position.x = lerp(fpSwordRig.position.x, targetX, 0.28);
  fpSwordRig.position.y = lerp(fpSwordRig.position.y, targetY, 0.28);
  fpSwordRig.position.z = lerp(fpSwordRig.position.z, targetZ, 0.28);
  fpSwordPivot.rotation.x = lerp(fpSwordPivot.rotation.x, pitchX, 0.32);
  fpSwordPivot.rotation.y = lerp(fpSwordPivot.rotation.y, yawY, 0.28);
  fpSwordPivot.rotation.z = lerp(fpSwordPivot.rotation.z, rollZ, 0.34);

  fpGuardRing.visible = f.guarding && f.staggerTimer <= 0;
  if (fpGuardRing.visible) {
    fpGuardRing.rotation.z = tSec * 2.5;
  }
}

// ---------------------------------------------------------------------------
// Main Physics & Dual-Canvas Render Loop
// ---------------------------------------------------------------------------
let lastT = performance.now();

function stepFighter(f, other, dt) {
  f.bladeAngle = lerp(f.bladeAngle, f.targetAngle, Math.min(1, dt * 20));
  f.staggerTimer = Math.max(0, f.staggerTimer - dt);
  f.flashTimer = Math.max(0, f.flashTimer - dt);
  f.attackCooldown = Math.max(0, f.attackCooldown - dt);

  if (f.attackPhase !== 'idle') {
    f.attackTimer -= dt;
    if (f.attackPhase === 'windup' && f.attackTimer <= 0) {
      f.attackPhase = 'active';
      f.attackTimer = 0.10;
      if (!f.attackHitResolved) resolveAttackHit(f, other);
    } else if (f.attackPhase === 'active' && f.attackTimer <= 0) {
      f.attackPhase = 'recover';
      f.attackTimer = 0.14;
    } else if (f.attackPhase === 'recover' && f.attackTimer <= 0) {
      f.attackPhase = 'idle';
    }
  }

  if (!f.ringOut) {
    const dist = Math.abs(other.x - f.x);
    if (state.phase === 'fight' && f.staggerTimer <= 0 && dist > 0.44) {
      f.vx += f.facing * 0.48 * dt;
    }
    f.x += f.vx * dt;
    f.vx *= Math.pow(0.06, dt);

    if (f.facing === 1 && f.x > other.x - 0.30) {
      const mid = (f.x + other.x) * 0.5;
      f.x = mid - 0.15;
      other.x = mid + 0.15;
    }

    if (f.x < -1.03 || f.x > 1.03) {
      f.ringOut = true;
      f.vy = -2.2;
      shell.sfx.splash();
      winRound(other.id, 'RING OUT! 击落火炬擂台!');
    }
  } else {
    f.x += f.vx * dt;
    f.vy += 9.5 * dt;
    f.yOff += f.vy * dt * 120;
  }
}

function tick(now) {
  requestAnimationFrame(tick);
  const rawDt = Math.min(0.04, (now - lastT) / 1000);
  lastT = now;
  const tSec = now * 0.001;

  // Flickering medieval torches & rising embers
  for (const tl of torchLights) {
    tl.light.intensity = 5.8 + Math.sin(tSec * 9.5 + tl.phase) * 0.9 + Math.cos(tSec * 15.2 + tl.phase) * 0.45;
  }
  clashFlashLight.intensity = Math.max(0, clashFlashLight.intensity - rawDt * 42);
  for (const em of ambientEmbers) {
    em.mesh.position.y += em.vy * rawDt;
    em.mesh.position.x += Math.sin(tSec * 2 + em.phase) * 0.35 * rawDt;
    if (em.mesh.position.y > 6.5) em.mesh.position.y = -2.5;
  }

  if (p1Rig.mixer) p1Rig.mixer.update(rawDt);
  if (p2Rig.mixer) p2Rig.mixer.update(rawDt);

  if (state.hitStop > 0) {
    state.hitStop = Math.max(0, state.hitStop - rawDt);
    renderer.render(scene, camera);
    renderHud2D();
    return;
  }

  const dt = rawDt;

  if (state.phase === 'round_intro') {
    state.pauseTimer -= dt;
    if (state.pauseTimer <= 0) {
      state.phase = 'fight';
      addPopup('FIGHT!', W * 0.5, H * 0.36, '#34f5a8', 36);
    }
  } else if (state.phase === 'fight') {
    state.roundTimer = Math.max(0, state.roundTimer - dt);
    updateAi(dt);
    stepFighter(state.p1, state.p2, dt);
    stepFighter(state.p2, state.p1, dt);

    if (state.roundTimer <= 0) {
      const p1Better = state.p1.hp !== state.p2.hp
        ? state.p1.hp > state.p2.hp
        : Math.abs(state.p1.x) <= Math.abs(state.p2.x);
      winRound(p1Better ? 'p1' : 'p2', '时间到判定');
    }
    updateHud();
  } else if (state.phase === 'round_over') {
    stepFighter(state.p1, state.p2, dt);
    stepFighter(state.p2, state.p1, dt);
    state.pauseTimer -= dt;
    if (state.pauseTimer <= 0) {
      if (state.p1Wins >= 2 || state.p2Wins >= 2) {
        finishMatch();
      } else {
        state.round++;
        beginRound();
      }
    }
  }

  // Update 3D metallic sparks & slash arcs
  for (let i = sparks3D.length - 1; i >= 0; i--) {
    const sp = sparks3D[i];
    sp.mesh.position.x += sp.vx * dt;
    sp.mesh.position.y += sp.vy * dt;
    sp.mesh.position.z += sp.vz * dt;
    sp.vy -= 14.5 * dt;
    if (sp.mesh.position.y < 0.04) {
      sp.mesh.position.y = 0.04;
      sp.vy = Math.abs(sp.vy) * 0.42;
      sp.vx *= 0.72;
      sp.vz *= 0.72;
    }
    sp.mesh.lookAt(sp.mesh.position.x + sp.vx, sp.mesh.position.y + sp.vy, sp.mesh.position.z + sp.vz);
    sp.life -= dt;
    sp.mat.opacity = clamp(sp.life / sp.maxLife, 0, 1);
    if (sp.life <= 0) {
      scene.remove(sp.mesh);
      sp.mat.dispose();
      sparks3D.splice(i, 1);
    }
  }

  for (let i = arcs3D.length - 1; i >= 0; i--) {
    const a = arcs3D[i];
    a.life -= dt;
    const ratio = clamp(a.life / a.maxLife, 0, 1);
    a.mat.opacity = a.isParry ? ratio * ratio * 0.72 : ratio * 0.85;
    if (a.isParry) {
      a.mesh.scale.setScalar(0.95 + (1 - ratio) * 1.65);
    } else {
      a.mesh.scale.setScalar(0.85 + (1 - ratio) * 0.65);
    }
    if (a.life <= 0) {
      scene.remove(a.mesh);
      a.geo.dispose();
      a.mat.dispose();
      arcs3D.splice(i, 1);
    }
  }

  for (const pop of state.popups) {
    pop.y -= 36 * dt;
    pop.life -= dt;
  }
  state.popups = state.popups.filter((pop) => pop.life > 0);
  state.shake = Math.max(0, state.shake - dt * 48);
  state.flashAlpha = Math.max(0, state.flashAlpha - dt * 2.4);

  // Sync 3D Knight & First-Person Sword visuals
  syncKnightVisual(p1Rig, state.p1, tSec);
  syncKnightVisual(p2Rig, state.p2, tSec);
  syncFirstPersonSword(state.p1, tSec);

  // Dynamic camera framing (1P First-Person Duelist vs 2P Side-Arena Showdown)
  const p1Z = -state.p1.x * 4.7;
  const p2Z = -state.p2.x * 4.7;
  const p1Drop = state.p1.ringOut ? -state.p1.yOff * 0.015 : 0;
  if (state.mode === 'ai') {
    targetCamPos.set(0.18 + Math.sin(tSec * 1.1) * 0.05, 1.98 + p1Drop, p1Z + 2.38);
    targetCamLook.set(0, 1.42, p2Z - 0.5);
  } else {
    const midZ = (p1Z + p2Z) * 0.5;
    targetCamPos.set(-8.2, 3.25, midZ);
    targetCamLook.set(0, 1.25, midZ);
  }
  camPos.lerp(targetCamPos, Math.min(1, rawDt * 8));
  camLook.lerp(targetCamLook, Math.min(1, rawDt * 10));

  const sh = state.shake * 0.012;
  camera.position.set(
    camPos.x + (sh > 0.002 ? (Math.random() - 0.5) * sh : 0),
    camPos.y + (sh > 0.002 ? (Math.random() - 0.5) * sh : 0),
    camPos.z
  );
  camera.lookAt(camLook);

  renderer.render(scene, camera);
  renderHud2D();
}

function renderHud2D() {
  hctx.clearRect(0, 0, W, H);
  hctx.save();

  // Compact Ring-Out Bridge Position Meter during active duel
  if (state.phase === 'fight' || state.phase === 'round_intro' || state.phase === 'round_over') {
    const barW = Math.min(380, W * 0.56);
    const bx = W * 0.5 - barW * 0.5;
    const by = H - 58;

    hctx.fillStyle = 'rgba(15, 12, 20, 0.72)';
    hctx.strokeStyle = 'rgba(249, 115, 22, 0.45)';
    hctx.lineWidth = 1.5;
    hctx.beginPath();
    hctx.roundRect(bx - 16, by - 16, barW + 32, 34, 17);
    hctx.fill();
    hctx.stroke();

    // Danger ring-out ends
    hctx.fillStyle = 'rgba(239, 68, 68, 0.5)';
    hctx.fillRect(bx, by - 4, barW * 0.12, 8);
    hctx.fillRect(bx + barW * 0.88, by - 4, barW * 0.12, 8);
    hctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    hctx.fillRect(bx + barW * 0.12, by - 3, barW * 0.76, 6);

    // P1 & P2 dots on bridge [-1..+1]
    const p1Px = bx + ((clamp(state.p1.x, -1.05, 1.05) + 1.05) / 2.1) * barW;
    const p2Px = bx + ((clamp(state.p2.x, -1.05, 1.05) + 1.05) / 2.1) * barW;
    for (const [px, col, lbl] of [[p1Px, '#38bdf8', 'P1'], [p2Px, '#fb7185', state.mode === 'ai' ? 'AI' : 'P2']]) {
      hctx.fillStyle = col;
      hctx.beginPath();
      hctx.arc(px, by, 7.5, 0, Math.PI * 2);
      hctx.fill();
      hctx.strokeStyle = '#ffffff';
      hctx.lineWidth = 2;
      hctx.stroke();
      hctx.font = '800 10px -apple-system, sans-serif';
      hctx.textAlign = 'center';
      hctx.fillStyle = '#fff';
      hctx.fillText(lbl, px, by - 19);
    }

    // Opponent stance indicator pill in 1P mode for ultra-clear perpendicular parry coaching
    if (state.mode === 'ai' && state.p2.attackPhase === 'windup') {
      const needBlock = STANCES[state.p2.attackStance].blocks;
      hctx.font = '800 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      hctx.textAlign = 'center';
      hctx.fillStyle = '#fde047';
      hctx.strokeStyle = 'rgba(0,0,0,0.85)';
      hctx.lineWidth = 4;
      const hint = `⚔️ 对手来袭 ${STANCES[state.p2.attackStance].label} → 用 ${STANCES[needBlock].label} 格挡弹反!`;
      hctx.strokeText(hint, W * 0.5, by - 38);
      hctx.fillText(hint, W * 0.5, by - 38);
    }
  }

  // Popups
  for (const pop of state.popups) {
    hctx.save();
    hctx.globalAlpha = clamp(pop.life / pop.maxLife, 0, 1);
    hctx.font = `900 ${pop.size}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
    hctx.textAlign = 'center';
    hctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
    hctx.lineWidth = 5;
    hctx.strokeText(pop.text, pop.x, pop.y);
    hctx.fillStyle = pop.color;
    hctx.fillText(pop.text, pop.x, pop.y);
    hctx.restore();
  }

  // Clash screen flash
  if (state.flashAlpha > 0.01) {
    hctx.fillStyle = state.flashColor;
    hctx.globalAlpha = state.flashAlpha * 0.34;
    hctx.fillRect(0, 0, W, H);
  }

  hctx.restore();
}

loadOpenSourceAssets();
requestAnimationFrame(tick);
