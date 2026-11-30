// 3D 西部牛仔拔枪对决 (Quick Draw Duel 3D PBR — 100% Open-Source 3D Models & Poly Haven PBR)
// Powered by real open-source 3D assets streamed over HTTPS CDNs:
// - First-Person & Duelist Sidearm: Poly Haven CC0 service_pistol
// - Gunslingers / Outlaws: pmndrs/market-assets Kenney CC0 pirate-captain & survivor-male
// - High-Noon Wild West Frontier Town: Poly Haven CC0 belfast_sunset_puresky_1k.hdr, coast_sand_01 PBR,
//   Barrel_01, wooden_military_crate + pmndrs barn, cactus, low-poly-horse, formation-large-rock
//   + Quaternius CC0 Cart.glb, Cactus_1.glb, Cactus_2.glb, Fence.glb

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
const PMNDRS_CDN = 'https://cdn.jsdelivr.net/gh/pmndrs/market-assets@main/files/models';

const LB_KEY = 'vs_quickdraw_lb_v1';

const OUTLAWS = [
  {
    name: '铁锈鲍勃',
    alias: 'Rusty Bob',
    bounty: 200,
    reactionMs: 580,
    jitterMs: 55,
    accuracy: 0.84,
    modelKey: 'pirateCaptain',
    hatColor: '#5c3a21',
    coatColor: '#7c4a2d',
    scarfColor: '#d97706',
    quote: '“小子，你的靴子比你的枪还慢！”',
  },
  {
    name: '响尾蛇杰克',
    alias: 'Rattler Jack',
    bounty: 500,
    reactionMs: 470,
    jitterMs: 45,
    accuracy: 0.90,
    modelKey: 'pirateCaptain',
    hatColor: '#3f3f46',
    coatColor: '#4d5d42',
    scarfColor: '#84cc16',
    quote: '“听见沙漠响尾蛇的警告了吗？”',
  },
  {
    name: '绯红罗斯',
    alias: 'Scarlet Rose',
    bounty: 1000,
    reactionMs: 370,
    jitterMs: 36,
    accuracy: 0.94,
    modelKey: 'pirateCaptain',
    hatColor: '#4c1d24',
    coatColor: '#881337',
    scarfColor: '#fb7185',
    quote: '“黄昏的红玫瑰，只开在一瞬间。”',
  },
  {
    name: '独眼霍克',
    alias: 'One-Eye Hawk',
    bounty: 2000,
    reactionMs: 290,
    jitterMs: 28,
    accuracy: 0.96,
    modelKey: 'pirateCaptain',
    hatColor: '#27272a',
    coatColor: '#334155',
    scarfColor: '#38bdf8',
    quote: '“一只眼睛，足以锁死你的眉心。”',
  },
  {
    name: '午夜死神',
    alias: 'El Diablo',
    bounty: 5000,
    reactionMs: 220,
    jitterMs: 22,
    accuracy: 0.98,
    modelKey: 'pirateCaptain',
    hatColor: '#0f0f12',
    coatColor: '#1e1b2e',
    scarfColor: '#ef4444',
    quote: '“影子落地之前，胜负已定。”',
  },
];

// DOM References
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('qd-loading');

const hudEl = document.getElementById('qd-hud');
const quickActionsEl = document.getElementById('qd-quick-actions');
const btnNextRound = document.getElementById('btn-next-round');
const btnBackMenu = document.getElementById('btn-back-menu');
const startOverlay = document.getElementById('start-overlay');
const endOverlay = document.getElementById('end-overlay');
const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const btnEndMenu = document.getElementById('btn-end-menu');
const modeChips = [...document.querySelectorAll('#mode-select .vs-chip')];

const p1NameEl = document.getElementById('p1-name');
const p2NameEl = document.getElementById('p2-name');
const p1InputEl = document.getElementById('p1-input');
const p2InputEl = document.getElementById('p2-input');
const p1PipsEl = document.getElementById('p1-pips');
const p2PipsEl = document.getElementById('p2-pips');
const p1PoseEl = document.getElementById('p1-pose');
const p2PoseEl = document.getElementById('p2-pose');
const p1MsEl = document.getElementById('p1-ms');
const p2MsEl = document.getElementById('p2-ms');
const hudModeTag = document.getElementById('hud-mode-tag');
const hudRoundTitle = document.getElementById('hud-round-title');
const hudBestMs = document.getElementById('hud-best-ms');
const hudStreak = document.getElementById('hud-streak');

const startLbList = document.getElementById('start-lb-list');
const endLbList = document.getElementById('end-lb-list');
const endKicker = document.getElementById('end-kicker');
const endTitle = document.getElementById('end-title');
const endSubtitle = document.getElementById('end-subtitle');
const endStats = document.getElementById('end-stats');

let W = window.innerWidth;
let H = window.innerHeight;
let DPR = Math.min(window.devicePixelRatio || 1, 2);

// ---------------------------------------------------------------------------
// THREE.JS 0.187.0 High-Noon Wild West Frontier Town Scene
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
scene.background = new THREE.Color(0xc86d3c);
scene.fog = new THREE.FogExp2(0xc47b47, 0.0145);

const camera = new THREE.PerspectiveCamera(50, W / H, 0.08, 220);
camera.position.set(0, 1.65, 5.8);
camera.lookAt(0, 1.35, -5.5);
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

// Warm Golden Sunset Desert Lighting
const hemiLight = new THREE.HemisphereLight(0xffe0b2, 0x6b3b22, 0.92);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffcb80, 3.0);
sunLight.position.set(22, 16, -14);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 75;
sunLight.shadow.camera.left = -22;
sunLight.shadow.camera.right = 22;
sunLight.shadow.camera.top = 22;
sunLight.shadow.camera.bottom = -22;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0xff9b66, 0.85);
fillLight.position.set(-14, 9, 14);
scene.add(fillLight);

const muzzlePointLight = new THREE.PointLight(0xffe494, 0, 14, 1.5);
scene.add(muzzlePointLight);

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
// Dusty Frontier Main Street Ground & Weathered Wooden Boardwalks
// ---------------------------------------------------------------------------
function makeDustFallbackTex() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#9c633a';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4500; i++) {
    const v = Math.floor((Math.random() - 0.5) * 32);
    g.fillStyle = `rgb(${156 + v},${99 + Math.floor(v * 0.7)},${58 + Math.floor(v * 0.5)})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(22, 22);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const sandMat = new THREE.MeshStandardMaterial({
  color: 0xd9a06c,
  map: makeDustFallbackTex(),
  roughness: 0.92,
  metalness: 0.02,
});
const groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), sandMat);
groundMesh.rotation.x = -Math.PI / 2;
groundMesh.receiveShadow = true;
scene.add(groundMesh);

// Subtle sun-baked main street wooden boardwalks flanking both sides
const boardMat = new THREE.MeshStandardMaterial({ color: 0x5c3820, roughness: 0.84 });
for (const sx of [-7.6, 7.6]) {
  const walk = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.22, 42), boardMat);
  walk.position.set(sx, 0.11, -10);
  walk.receiveShadow = true;
  scene.add(walk);
}

// Rolling 3D Tumbleweeds & Floating Golden Dust Motes
function create3DTumbleweed(radius) {
  const grp = new THREE.Group();
  const twigMat = new THREE.MeshStandardMaterial({ color: 0x6b4728, roughness: 0.95 });
  for (let i = 0; i < 7; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * (0.7 + (i % 3) * 0.15), 0.022, 5, 14), twigMat);
    ring.rotation.set(i * 0.85, i * 1.2, i * 0.5);
    ring.castShadow = true;
    grp.add(ring);
  }
  scene.add(grp);
  return grp;
}

const dustGeo = new THREE.SphereGeometry(0.032, 6, 6);
const dustMat = new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.42 });
const dustMotes3D = [];
for (let i = 0; i < 48; i++) {
  const m = new THREE.Mesh(dustGeo, dustMat);
  m.position.set((Math.random() - 0.5) * 20, 0.3 + Math.random() * 5.2, -12 + Math.random() * 18);
  scene.add(m);
  dustMotes3D.push({ mesh: m, vx: 0.65 + Math.random() * 1.15, phase: Math.random() * 6.28 });
}

const townSceneryGroup = new THREE.Group();
scene.add(townSceneryGroup);

// ---------------------------------------------------------------------------
// Open-Source 3D Model Bank & Normalization Helpers
// ---------------------------------------------------------------------------
const modelBank = {
  servicePistol: null,
  pirateCaptain: null,
  survivorMale: null,
  barn: null,
  cactusPm: null,
  cactusQ1: null,
  cactusQ2: null,
  horse: null,
  cart: null,
  fence: null,
  barrel: null,
  crate: null,
  rockLarge: null,
  rockSmall: null,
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

// Soft radial fiery starburst muzzle-flash texture (photorealistic additive glow, zero blocky cones!)
let _muzzleFlashTex = null;
function getMuzzleFlashTex() {
  if (_muzzleFlashTex) return _muzzleFlashTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  const cx = 128;
  const cy = 128;
  const grad = g.createRadialGradient(cx, cy, 4, cx, cy, 124);
  grad.addColorStop(0.0, 'rgba(255, 255, 245, 1.0)');
  grad.addColorStop(0.22, 'rgba(254, 240, 138, 0.92)');
  grad.addColorStop(0.55, 'rgba(249, 115, 22, 0.45)');
  grad.addColorStop(1.0, 'rgba(234, 88, 12, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);

  // Delicate fiery flash spikes
  g.save();
  g.translate(cx, cy);
  for (let i = 0; i < 8; i++) {
    g.rotate(Math.PI / 4);
    const sg = g.createLinearGradient(0, 0, 0, -118);
    sg.addColorStop(0, 'rgba(255, 252, 220, 0.92)');
    sg.addColorStop(0.45, 'rgba(251, 191, 36, 0.5)');
    sg.addColorStop(1, 'rgba(249, 115, 22, 0)');
    g.fillStyle = sg;
    g.beginPath();
    g.moveTo(-10, 0);
    g.lineTo(0, i % 2 === 0 ? -120 : -82);
    g.lineTo(10, 0);
    g.closePath();
    g.fill();
  }
  g.restore();

  _muzzleFlashTex = new THREE.CanvasTexture(c);
  _muzzleFlashTex.colorSpace = THREE.SRGBColorSpace;
  return _muzzleFlashTex;
}

// Build normalized Poly Haven service_pistol (isolating ONLY clean assembled *_a pistol nodes!)
// Verified node layout: slide/muzzle faces +X, hammer at -X, iron sights +Y -> rotY = +PI/2 aims muzzle strictly -Z!
function buildNormalizedPistol(src, length = 0.54, castShadow = true) {
  const wrap = new THREE.Group();
  const inner = src.clone(true);

  // Isolate the single assembled hero pistol (_a nodes) and hide detached studio duplicates (_b, loose mags, bullet)
  const toRemove = [];
  inner.traverse((o) => {
    if (o !== inner && /(?:_b$|magazine|bullet)/i.test(o.name)) {
      toRemove.push(o);
    }
  });
  for (const r of toRemove) {
    if (r.parent) r.parent.remove(r);
  }

  inner.rotation.y = Math.PI / 2;
  inner.updateMatrixWorld(true);

  const box2 = new THREE.Box3().setFromObject(inner);
  const size2 = new THREE.Vector3();
  box2.getSize(size2);
  const sc = length / (Math.max(size2.z, size2.x) || 1);
  inner.scale.multiplyScalar(sc);
  inner.updateMatrixWorld(true);

  const box3 = new THREE.Box3().setFromObject(inner);
  const c3 = new THREE.Vector3();
  box3.getCenter(c3);
  const h3 = box3.max.y - box3.min.y;
  // Put grip pivot at origin so pitching barrel rotates naturally around the wrist!
  inner.position.set(-c3.x, -box3.min.y - h3 * 0.35, -box3.max.z + length * 0.28);

  inner.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = castShadow;
      o.receiveShadow = true;
      if (o.material) {
        o.material = o.material.clone();
        o.material.metalness = Math.max(o.material.metalness ?? 0.35, 0.58);
      }
    }
  });
  wrap.add(inner);

  // Muzzle tip anchor aligned squarely with the slide bore at the front tip (-Z)
  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(0, h3 * 0.48, -length * 0.76);
  muzzleAnchor.name = 'muzzle-anchor';
  wrap.add(muzzleAnchor);

  // Photorealistic additive crossed-plane fiery radial muzzle flash at barrel tip!
  const flashGroup = new THREE.Group();
  flashGroup.position.copy(muzzleAnchor.position);
  flashGroup.position.z -= 0.06;
  flashGroup.name = 'muzzle-flash';
  flashGroup.visible = false;
  const flashMat = new THREE.MeshBasicMaterial({
    map: getMuzzleFlashTex(),
    transparent: true,
    opacity: 0.94,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const frontStar = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), flashMat);
  const sideFlame1 = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.16), flashMat);
  sideFlame1.rotation.y = Math.PI / 2;
  sideFlame1.position.z = -0.14;
  const sideFlame2 = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.16), flashMat);
  sideFlame2.rotation.y = Math.PI / 2;
  sideFlame2.rotation.x = Math.PI / 2;
  sideFlame2.position.z = -0.14;
  flashGroup.add(frontStar, sideFlame1, sideFlame2);
  wrap.add(flashGroup);

  return wrap;
}

// ---------------------------------------------------------------------------
// First-Person Poly Haven Service Pistol Rig (for 1P Arcade High-Noon!)
// ---------------------------------------------------------------------------
const fpGunRoot = new THREE.Group();
fpGunRoot.position.set(0.36, -0.44, -0.78);
camera.add(fpGunRoot);

const fpGunSlot = new THREE.Group();
fpGunRoot.add(fpGunSlot);
let fpGunMounted = false;

function refreshFirstPersonGun() {
  if (!modelBank.servicePistol || fpGunMounted) return;
  while (fpGunSlot.children.length > 0) fpGunSlot.remove(fpGunSlot.children[0]);
  const pistol = buildNormalizedPistol(modelBank.servicePistol, 0.56, false);
  fpGunSlot.add(pistol);
  fpGunMounted = true;
  window.__qdPistolReady = true;
}

// ---------------------------------------------------------------------------
// 3D Gunslinger Rigs (Rival Outlaw in 1P + Both Sheriff & Outlaw in 2P PK!)
// ---------------------------------------------------------------------------
function createGunslingerRig(isP1) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const modelSlot = new THREE.Group();
  bodyGroup.add(modelSlot);

  // Cowboy hat / outlaw badge crown that flies off dramatically on KO!
  const hatPivot = new THREE.Group();
  hatPivot.position.set(0, 1.98, 0);
  bodyGroup.add(hatPivot);
  const hatBrim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.38, 0.04, 18),
    new THREE.MeshStandardMaterial({ color: 0x3b2414, roughness: 0.85 })
  );
  const hatCrown = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.22, 0.22, 16),
    new THREE.MeshStandardMaterial({ color: 0x3b2414, roughness: 0.85 })
  );
  hatCrown.position.y = 0.12;
  const hatBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.215, 0.225, 0.055, 16),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 })
  );
  hatBand.position.y = 0.04;
  hatPivot.add(hatBrim, hatCrown, hatBand);

  // Sidearm gun-hand pivot on right hip/waist
  const gunPivot = new THREE.Group();
  gunPivot.position.set(0.36, 1.16, 0.22);
  bodyGroup.add(gunPivot);
  const gunSlot = new THREE.Group();
  gunPivot.add(gunSlot);

  scene.add(root);
  return {
    root,
    bodyGroup,
    modelSlot,
    hatPivot,
    hatBrim,
    hatCrown,
    hatBand,
    gunPivot,
    gunSlot,
    isP1,
    mountedModelKey: null,
    mountedGun: false,
  };
}

const p1Rig = createGunslingerRig(true);
const p2Rig = createGunslingerRig(false);

function refreshGunslingerRig(rig, preferredModelKey, colors) {
  const actualKey =
    (preferredModelKey && modelBank[preferredModelKey]) ? preferredModelKey :
    modelBank.pirateCaptain ? 'pirateCaptain' :
    modelBank.survivorMale ? 'survivorMale' : null;
  const src = actualKey ? modelBank[actualKey] : null;
  const cacheTag = `${actualKey}_${colors.coatColor}`;

  if (src && rig.mountedModelKey !== cacheTag) {
    while (rig.modelSlot.children.length > 0) rig.modelSlot.remove(rig.modelSlot.children[0]);
    const charMesh = fitModel(src, 2.02, { groundBottom: true, rotY: 0, castShadow: true, useSkeleton: actualKey === 'survivorMale' });
    const tintCol = new THREE.Color(colors.coatColor);
    rig.armRightNode = null;
    rig.armLeftNode = null;
    charMesh.traverse((o) => {
      if (o.name === 'armRight') rig.armRightNode = o;
      if (o.name === 'armLeft') rig.armLeftNode = o;
      if (o.isMesh && o.material) {
        o.material = o.material.clone();
        if (o.material.color) {
          o.material.color.lerp(tintCol, 0.24);
        }
      }
    });
    // Hide duplicate procedural hat if pirate-captain already has its own sculpted hat!
    rig.hatPivot.visible = actualKey !== 'pirateCaptain';
    rig.modelSlot.add(charMesh);
    rig.mountedModelKey = cacheTag;
  }

  rig.hatBrim.material.color.set(colors.hatColor);
  rig.hatCrown.material.color.set(colors.hatColor);
  rig.hatBand.material.color.set(colors.scarfColor);

  if (modelBank.servicePistol && !rig.mountedGun) {
    while (rig.gunSlot.children.length > 0) rig.gunSlot.remove(rig.gunSlot.children[0]);
    const p = buildNormalizedPistol(modelBank.servicePistol, 0.46, true);
    p.rotation.y = Math.PI;
    rig.gunSlot.add(p);
    rig.mountedGun = true;
  }
}

function populateFrontierTown() {
  while (townSceneryGroup.children.length > 0) townSceneryGroup.remove(townSceneryGroup.children[0]);

  // Left & Right Western Saloon / Livery Barns (pmndrs barn)
  if (modelBank.barn) {
    const barns = [
      { x: -11.6, z: -6.2, rot: Math.PI * 0.48, size: 11.2 },
      { x:  11.6, z: -7.2, rot: -Math.PI * 0.52, size: 10.8 },
      { x: -12.8, z: -19.5, rot: Math.PI * 0.5, size: 11.5 },
      { x:  12.8, z: -20.5, rot: -Math.PI * 0.5, size: 11.0 },
    ];
    for (const b of barns) {
      const m = fitModel(modelBank.barn, b.size, { groundBottom: true, rotY: b.rot, castShadow: true });
      m.position.set(b.x, 0, b.z);
      townSceneryGroup.add(m);
    }
  }

  // Quaternius Wooden Wagon Cart parked roadside
  if (modelBank.cart) {
    const cart1 = fitModel(modelBank.cart, 3.8, { groundBottom: true, rotY: 0.45, castShadow: true });
    cart1.position.set(-5.2, 0, -9.2);
    townSceneryGroup.add(cart1);

    const cart2 = fitModel(modelBank.cart, 3.5, { groundBottom: true, rotY: -2.4, castShadow: false });
    cart2.position.set(5.8, 0, -16.5);
    townSceneryGroup.add(cart2);
  }

  // pmndrs Low-Poly Horse tied outside left saloon corral!
  if (modelBank.horse) {
    const horse = fitModel(modelBank.horse, 2.45, { groundBottom: true, rotY: 0.95, castShadow: true });
    horse.position.set(-4.8, 0, -2.5);
    townSceneryGroup.add(horse);
  }

  // Quaternius Fences forming the hitching corral
  if (modelBank.fence) {
    for (const [fx, fz, rot] of [[-6.8, -1.5, Math.PI / 2], [-6.8, -4.6, Math.PI / 2], [6.8, -2.5, Math.PI / 2], [6.8, -5.6, Math.PI / 2]]) {
      const fn = fitModel(modelBank.fence, 3.1, { groundBottom: true, rotY: rot, castShadow: false });
      fn.position.set(fx, 0, fz);
      townSceneryGroup.add(fn);
    }
  }

  // Poly Haven Barrel_01 & wooden_military_crate roadside cover
  if (modelBank.barrel) {
    for (const [bx, bz] of [[5.4, -4.4], [6.1, -5.2], [-5.8, -7.2], [5.8, -11.5]]) {
      const bar = fitModel(modelBank.barrel, 1.2, { groundBottom: true, rotY: bx + bz, castShadow: true });
      bar.position.set(bx, 0, bz);
      townSceneryGroup.add(bar);
    }
  }
  if (modelBank.crate) {
    for (const [cx, cz, rot] of [[5.2, -8.5, 0.25], [-5.6, -12.6, -0.35]]) {
      const cr = fitModel(modelBank.crate, 1.45, { groundBottom: true, rotY: rot, castShadow: true });
      cr.position.set(cx, 0, cz);
      townSceneryGroup.add(cr);
    }
  }

  // Genuine Wild West Desert Saguaro Cacti (Quaternius Cactus_1 & Cactus_2 — NO potted indoor plants!)
  const cactusPool = [modelBank.cactusQ1, modelBank.cactusQ2].filter(Boolean);
  if (cactusPool.length > 0) {
    const spots = [
      [-7.8, -13.5, 3.2], [8.0, -12.2, 3.4], [-4.4, -23.5, 3.6], [5.1, -22.0, 3.2],
      [-15.5, -14.5, 4.0], [15.0, -14.0, 3.8], [3.2, -31.0, 3.7], [-6.0, -33.0, 3.4],
    ];
    spots.forEach(([x, z, h], idx) => {
      const src = cactusPool[idx % cactusPool.length];
      const c = fitModel(src, h, { groundBottom: true, rotY: idx * 1.3, castShadow: false });
      c.position.set(x, 0, z);
      townSceneryGroup.add(c);
    });
  }

  // Distant Red-Rock Canyon Mesas & Buttes on the sunset horizon
  const rockSrc = modelBank.rockLarge || modelBank.rockSmall;
  if (rockSrc) {
    const mesas = [
      { x: -28, z: -56, sc: 32 },
      { x:  30, z: -58, sc: 36 },
      { x:  -2, z: -74, sc: 44 },
      { x: -52, z: -40, sc: 28 },
      { x:  52, z: -42, sc: 30 },
    ];
    for (const ms of mesas) {
      const r = fitModel(rockSrc, ms.sc, { groundBottom: true, rotY: ms.x * 0.1, castShadow: false });
      r.position.set(ms.x, -1.2, ms.z);
      townSceneryGroup.add(r);
    }
  }
}

async function loadOpenSourceAssets() {
  const loadGltf = async (url, retries = 1) => {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const g = await gltfLoader.loadAsync(url);
        return g.scene;
      } catch (e) {
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 320 * (attempt + 1)));
          continue;
        }
        console.warn('3D load warn:', url, e);
        return null;
      }
    }
    return null;
  };
  const loadTex = (url, repX, repY, srgb) =>
    texLoader.loadAsync(url).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repX, repY);
      t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }).catch(() => null);

  // Stage 1: ONLY Poly Haven Hero service_pistol (100% uncontested Poly Haven bandwidth!) + fast jsDelivr Town & Outlaw!
  const pistolPromise = loadGltf(`${PH_CDN}/Models/gltf/1k/service_pistol/service_pistol_1k.gltf`, 0).then((s) => {
    if (s) { modelBank.servicePistol = s; refreshFirstPersonGun(); refreshFighterModels(); }
  });

  const fastTownPromise = Promise.all([
    loadGltf(`${PMNDRS_CDN}/pirate-captain/model.gltf`, 1).then((s) => { if (s) { modelBank.pirateCaptain = s; refreshFighterModels(); } }),
    loadGltf(`${PMNDRS_CDN}/barn/model.gltf`, 1).then((s) => { if (s) { modelBank.barn = s; populateFrontierTown(); } }),
    loadGltf(`${PMNDRS_CDN}/formation-large-rock/model.gltf`, 1).then((s) => { if (s) { modelBank.rockLarge = s; populateFrontierTown(); } }),
    loadGltf(`${QUAT_CDN}/crops_pack/Cactus_1.glb`, 0).then((s) => { if (s) { modelBank.cactusQ1 = s; populateFrontierTown(); } }),
    loadGltf(`${QUAT_CDN}/crops_pack/Cactus_2.glb`, 0).then((s) => { if (s) { modelBank.cactusQ2 = s; populateFrontierTown(); } }),
    loadGltf(`${QUAT_CDN}/medieval_village_pack/Cart.glb`, 0).then((s) => { if (s) { modelBank.cart = s; populateFrontierTown(); } }),
    loadGltf(`${QUAT_CDN}/medieval_village_pack/Fence.glb`, 0).then((s) => { if (s) { modelBank.fence = s; populateFrontierTown(); } }),
  ]);

  // Wait for Hero Outlaw + Town + Service Pistol BEFORE Stage 2 starts (so Stage 2 NEVER starves service_pistol!)
  await Promise.all([fastTownPromise, pistolPromise]);
  if (loadingPill) loadingPill.hidden = true;

  // Stage 2: Sunset HDRI & Desert Sand PBR first, then Roadside Barrels & Military Crates
  await Promise.all([
    new HDRLoader()
      .setCrossOrigin('anonymous')
      .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/belfast_sunset_puresky_1k.hdr`)
      .then((hdrTex) => {
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        scene.environment = pmrem.fromEquirectangular(hdrTex).texture;
        scene.background = hdrTex;
        scene.backgroundIntensity = 1.05;
        scene.backgroundBlurriness = 0.015;
      })
      .catch(() => {}),
    loadTex(`${PH_CDN}/Textures/jpg/1k/coast_sand_01/coast_sand_01_diff_1k.jpg`, 28, 28, true).then((t) => {
      if (t) { sandMat.map = t; sandMat.color.setHex(0xebd2b5); sandMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/coast_sand_01/coast_sand_01_nor_gl_1k.jpg`, 28, 28, false).then((t) => {
      if (t) { sandMat.normalMap = t; sandMat.normalScale = new THREE.Vector2(0.85, 0.85); sandMat.needsUpdate = true; }
    }),
  ]);
  Promise.all([
    loadGltf(`${PH_CDN}/Models/gltf/1k/Barrel_01/Barrel_01_1k.gltf`, 0).then((s) => { if (s) { modelBank.barrel = s; populateFrontierTown(); } }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/wooden_military_crate/wooden_military_crate_1k.gltf`, 0).then((s) => { if (s) { modelBank.crate = s; populateFrontierTown(); } }),
  ]);
}

// ---------------------------------------------------------------------------
// 3D Gunsmoke Puffs, Bullet Tracers & Impact Sparks
// ---------------------------------------------------------------------------
const smokeGeo = new THREE.DodecahedronGeometry(0.045, 1);
const sparkGeo = new THREE.BoxGeometry(0.035, 0.035, 0.24);
const smoke3D = [];
const sparks3D = [];
const tracers3D = [];

function spawn3DGunsmoke(worldPos, dirVec, count = 10) {
  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xe6dcd2,
      roughness: 0.96,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(smokeGeo, mat);
    // Offset slightly downrange & upward from barrel tip so wispy gunsmoke curls ABOVE the service_pistol without hiding it!
    mesh.position.copy(worldPos)
      .addScaledVector(dirVec, 0.32 + Math.random() * 0.45)
      .add(new THREE.Vector3((Math.random() - 0.5) * 0.08, 0.06 + Math.random() * 0.1, (Math.random() - 0.5) * 0.08));
    const s = 0.65 + Math.random() * 0.7;
    mesh.scale.setScalar(s);
    scene.add(mesh);
    smoke3D.push({
      mesh,
      mat,
      vx: dirVec.x * (0.9 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.45,
      vy: 0.75 + Math.random() * 0.95,
      vz: dirVec.z * (0.9 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.45,
      life: 0.85 + Math.random() * 0.55,
      maxLife: 1.4,
    });
  }
}

function spawn3DBulletTracer(fromPos, toPos, hit) {
  const dist = fromPos.distanceTo(toPos);
  const geo = new THREE.CylinderGeometry(0.018, 0.025, dist, 6);
  geo.rotateX(Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: hit ? 0xfef08a : 0xfb923c,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.lerpVectors(fromPos, toPos, 0.5);
  mesh.lookAt(toPos);
  scene.add(mesh);
  tracers3D.push({ mesh, geo, mat, life: 0.28, maxLife: 0.28 });

  // Impact sparks at target
  for (let i = 0; i < (hit ? 24 : 14); i++) {
    const sMat = new THREE.MeshBasicMaterial({
      color: hit ? 0xfef08a : 0xd6b89c,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
    });
    const sp = new THREE.Mesh(sparkGeo, sMat);
    sp.position.copy(toPos);
    scene.add(sp);
    const a = Math.random() * Math.PI * 2;
    const spd = 2.2 + Math.random() * 6.5;
    sparks3D.push({
      mesh: sp,
      mat: sMat,
      vx: Math.cos(a) * spd,
      vy: 1.5 + Math.random() * 4.2,
      vz: Math.sin(a) * spd,
      life: 0.45 + Math.random() * 0.35,
      maxLife: 0.8,
    });
  }
}

// ---------------------------------------------------------------------------
// Leaderboard & Game State (100% preserved Quick Draw Duel rules!)
// ---------------------------------------------------------------------------
function loadLeaderboard() {
  try {
    const raw = JSON.parse(localStorage.getItem(LB_KEY) || '[]');
    if (Array.isArray(raw)) return raw.slice(0, 5);
  } catch {}
  return [];
}

function saveLeaderboardEntry(entry) {
  const list = loadLeaderboard();
  list.push(entry);
  list.sort((a, b) => a.ms - b.ms);
  const trimmed = list.slice(0, 5);
  try { localStorage.setItem(LB_KEY, JSON.stringify(trimmed)); } catch {}
  renderLeaderboards();
  return trimmed;
}

function renderLeaderboards() {
  const list = loadLeaderboard();
  const html = list.length
    ? list.map((e, i) => `
        <div class="qd-lb-row">
          <span>#${i + 1} ${e.label} · 稳枪 ${e.steadiness}%</span>
          <span class="ms">${e.ms} ms</span>
        </div>`).join('')
    : '<div class="qd-lb-empty">暂无最快拔枪纪录 — 成为小镇第一快枪手！</div>';
  startLbList.innerHTML = html;
  endLbList.innerHTML = html;
  hudBestMs.textContent = list.length ? `${list[0].ms} ms` : '-- ms';
}

function makeFighter(id) {
  return {
    id,
    imuActive: false,
    lastImuMs: 0,
    holstered: false,
    levelAim: false,
    barrelAngle: 1.25,
    targetAngle: 1.25,
    steadiness: 100,
    recentGyro: 0,
    fired: false,
    missed: false,
    fouled: false,
    reactionMs: null,
    shotSteadiness: null,
    keyHolsterDown: false,
    keyReleasedAt: 0,
    recoil: 0,
    hitKnock: 0,
    hatFly: 0,
    hatVelY: 0,
    hatRot: 0,
    muzzleFlash: 0,
    wins: 0,
    swayPhase: Math.random() * Math.PI * 2,
    peakGyroPostFire: 0,
  };
}

const state = {
  mode: 'arcade', // 'arcade' | 'duel2p'
  phase: 'menu',  // 'menu' | 'intro' | 'holster' | 'suspense' | 'fire' | 'resolve' | 'gameover'
  outlawIndex: 0,
  roundNum: 1,
  p1: makeFighter('player1'),
  p2: makeFighter('player2'),
  holsterHoldSec: 0,
  suspenseTimer: 0,
  suspenseTotal: 2.5,
  nextBeatIn: 0.65,
  beatPulse: 0,
  fireSignalMs: 0,
  aiTargetMs: 500,
  aiWillMiss: false,
  aiFired: false,
  phaseTimer: 0,
  screenFlash: 0,
  shake: 0,
  slowMo: 0,
  letterbox: 0,
  bannerText: '',
  bannerSub: '',
  bannerColor: '#fbbf24',
  bannerPop: 0,
  roundWinner: null,
  bestReactionRun: null,
  reactionHistory: [],
  streak: 0,
  totalBounty: 0,
  canAdvance: false,
  tumbleweeds3D: [],
  time: 0,
};

function spawnTumbleweed3D() {
  const radius = 0.32 + Math.random() * 0.24;
  const mesh = create3DTumbleweed(radius);
  const z = -1.2 - Math.random() * 5.2;
  mesh.position.set(-12, radius, z);
  state.tumbleweeds3D.push({
    mesh,
    radius,
    vx: 1.9 + Math.random() * 1.8,
    bouncePhase: Math.random() * Math.PI * 2,
  });
}
spawnTumbleweed3D();

function refreshFighterModels() {
  const p1Colors = { hatColor: '#3b2414', coatColor: '#1e3a5f', scarfColor: '#f59e0b' };
  const p2Colors = state.mode === 'arcade'
    ? OUTLAWS[state.outlawIndex]
    : { hatColor: '#27272a', coatColor: '#7f1d1d', scarfColor: '#38bdf8' };
  refreshGunslingerRig(p1Rig, 'pirateCaptain', p1Colors);
  refreshGunslingerRig(p2Rig, state.mode === 'arcade' ? OUTLAWS[state.outlawIndex].modelKey : 'pirateCaptain', p2Colors);
}

// ---------------------------------------------------------------------------
// VoiceStick GameShell Integration (EXACT StickS3 physics preserved!)
// ---------------------------------------------------------------------------
const shell = new VoiceStickGameShell({
  title: '西部牛仔拔枪对决 3D',
  subtitle: 'QUICK DRAW DUEL 3D PBR',
  roles: ['player1', 'player2'],
  accent: '#d97706',
  controlsHint: '体感：枪口朝下待命 → FIRE! 抬平按语音键 | 键盘：P1 按住 S → 松开 Space · P2 按住 ↓ → 松开 Enter · R 校准',
  onSample(sample, role, tracker) {
    if (shell.calibOpen) return;
    const f = role === 'player2' ? state.p2 : state.p1;
    if (state.mode === 'arcade' && role === 'player2') return;
    f.imuActive = true;
    f.lastImuMs = performance.now();
    handleImuSample(f, tracker);
  },
  onButton({ role, button, action }) {
    if (shell.calibOpen) return;
    if (action !== 'down') return;
    const f = role === 'player2' ? state.p2 : state.p1;

    if (button === 'primary') {
      if (state.phase === 'resolve' && state.canAdvance) {
        advanceAfterRound();
        return;
      }
      if (state.phase === 'menu' || state.phase === 'gameover') {
        startMatch();
        return;
      }
      if (state.mode === 'arcade' && role === 'player2') return;
      handleTriggerPull(f, 'imu');
    } else if (button === 'secondary') {
      shell.recenter();
    }
  },
  onStatusChange() {
    updateInputBadges();
  },
});

// Western Procedural Sound Helpers
function sfxHeartbeat(intensity = 0) {
  const gain = 0.18 + intensity * 0.16;
  shell.sfx.tone({ freq: 68, endFreq: 38, duration: 0.11, type: 'sine', gain });
  shell.sfx.tone({ freq: 82, endFreq: 42, duration: 0.09, type: 'sine', gain: gain * 0.72, delay: 0.13 });
}
function sfxGunshot(panHeavy = 1) {
  shell.sfx.noise({ duration: 0.24, filterFreq: 1350, q: 0.7, gain: 0.36 * panHeavy });
  shell.sfx.noise({ duration: 0.10, filterFreq: 3100, q: 1.2, gain: 0.26 * panHeavy });
  shell.sfx.tone({ freq: 190, endFreq: 34, duration: 0.22, type: 'sawtooth', gain: 0.28 * panHeavy });
  shell.sfx.noise({ duration: 0.28, filterFreq: 680, q: 1.1, gain: 0.11, delay: 0.18 });
}
function sfxRicochet() {
  shell.sfx.tone({ freq: 1850, endFreq: 520, duration: 0.26, type: 'triangle', gain: 0.15 });
  shell.sfx.clang();
}
function sfxFireSignal() {
  shell.sfx.tone({ freq: 880, endFreq: 874, duration: 0.42, type: 'triangle', gain: 0.22 });
  shell.sfx.tone({ freq: 1318.5, endFreq: 1310, duration: 0.36, type: 'sine', gain: 0.16 });
  shell.sfx.tone({ freq: 220, endFreq: 110, duration: 0.25, type: 'sawtooth', gain: 0.16 });
}
function sfxHolsterClick() {
  shell.sfx.tone({ freq: 420, endFreq: 210, duration: 0.05, type: 'triangle', gain: 0.14 });
}
function sfxWesternIntro() {
  const notes = [
    { f: 587.33, d: 0.16, t: 0.0 },
    { f: 698.46, d: 0.14, t: 0.17 },
    { f: 587.33, d: 0.28, t: 0.32 },
  ];
  for (const n of notes) shell.sfx.tone({ freq: n.f, duration: n.d, type: 'sine', gain: 0.12, delay: n.t });
}

// IMU Pose Evaluation (EXACT preserved thresholds)
function isTrackerHolstered(t) { return t.upright < -0.35 || t.pitch > 0.48; }
function isTrackerLevel(t) { return Math.abs(t.pitch) < 0.58 && t.upright > 0.30; }
function computeImuSteadiness(t) {
  const gyroPenalty = Math.max(0, (t.gyroMag - 95) * 0.11);
  const pitchPenalty = Math.max(0, (Math.abs(t.pitch) - 0.16) * 46);
  const rollPenalty = Math.max(0, (Math.abs(t.roll) - 0.32) * 28);
  return Math.round(Math.max(12, Math.min(100, 100 - gyroPenalty - pitchPenalty - rollPenalty)));
}

function handleImuSample(f, t) {
  const wasHolstered = f.holstered;
  const holstered = isTrackerHolstered(t);
  const level = isTrackerLevel(t);

  f.holstered = holstered;
  f.levelAim = level;
  f.recentGyro = f.recentGyro * 0.72 + t.gyroMag * 0.28;
  f.steadiness = computeImuSteadiness(t);
  f.targetAngle = holstered ? 1.25 : Math.max(-0.4, Math.min(1.25, t.pitch * 1.1));

  if (state.phase === 'holster' && holstered && !wasHolstered) sfxHolsterClick();

  if (state.phase === 'suspense' && !holstered) {
    if (t.upright > 0.45 && t.pitch < 0.24) {
      triggerFoul(f, '提前拔枪！');
    }
  }

  if (state.phase === 'fire' && !f.fired && !f.fouled) {
    if (t.gyroMag > f.peakGyroPostFire) f.peakGyroPostFire = t.gyroMag;
    if (level) {
      const elapsed = performance.now() - state.fireSignalMs;
      if (elapsed > 85 && (t.linMag > 1.15 || (f.peakGyroPostFire > 220 && t.gyroMag < 145))) {
        handleTriggerPull(f, 'imu-flick');
      }
    }
  }
}

// Keyboard Controls (EXACT preserved bindings!)
const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (shell.calibOpen) return;
  if (e.repeat) return;
  keys.add(e.code);
  shell.sfx.ensure();

  if (e.code === 'KeyS') {
    state.p1.keyHolsterDown = true;
    if (!state.p1.imuActive) {
      state.p1.holstered = true;
      state.p1.levelAim = false;
      state.p1.targetAngle = 1.25;
      if (state.phase === 'holster') sfxHolsterClick();
    }
  }
  if (e.code === 'ArrowDown' && state.mode === 'duel2p') {
    e.preventDefault();
    state.p2.keyHolsterDown = true;
    if (!state.p2.imuActive) {
      state.p2.holstered = true;
      state.p2.levelAim = false;
      state.p2.targetAngle = 1.25;
      if (state.phase === 'holster') sfxHolsterClick();
    }
  }

  if (e.code === 'Space') {
    e.preventDefault();
    if (state.phase === 'resolve' && state.canAdvance) {
      advanceAfterRound();
      return;
    }
    if (state.phase === 'suspense' || state.phase === 'fire') {
      handleTriggerPull(state.p1, 'key');
    }
  }

  if (e.code === 'Enter') {
    if (state.phase === 'resolve' && state.canAdvance) {
      advanceAfterRound();
      return;
    }
    if (state.mode === 'duel2p' && (state.phase === 'suspense' || state.phase === 'fire')) {
      handleTriggerPull(state.p2, 'key');
    }
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'KeyS') {
    state.p1.keyHolsterDown = false;
    state.p1.keyReleasedAt = performance.now();
    if (!state.p1.imuActive) {
      state.p1.holstered = false;
      state.p1.levelAim = true;
      state.p1.targetAngle = 0;
      if (state.phase === 'suspense') triggerFoul(state.p1, '提前松开收枪键！');
    }
  }
  if (e.code === 'ArrowDown' && state.mode === 'duel2p') {
    state.p2.keyHolsterDown = false;
    state.p2.keyReleasedAt = performance.now();
    if (!state.p2.imuActive) {
      state.p2.holstered = false;
      state.p2.levelAim = true;
      state.p2.targetAngle = 0;
      if (state.phase === 'suspense') triggerFoul(state.p2, '提前松开收枪键！');
    }
  }
});

// UI Buttons
modeChips.forEach((chip) => {
  chip.addEventListener('click', () => {
    modeChips.forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    state.mode = chip.dataset.mode;
    refreshFighterModels();
    shell.sfx.tone({ freq: 520, duration: 0.06, gain: 0.1 });
  });
});

btnStart.addEventListener('click', () => { shell.sfx.ensure(); startMatch(); });
btnReplay.addEventListener('click', () => { shell.sfx.ensure(); startMatch(); });
btnEndMenu.addEventListener('click', () => returnToMenu());
btnBackMenu.addEventListener('click', () => returnToMenu());
btnNextRound.addEventListener('click', () => advanceAfterRound());

function returnToMenu() {
  state.phase = 'menu';
  hudEl.hidden = true;
  quickActionsEl.hidden = true;
  endOverlay.hidden = true;
  startOverlay.hidden = false;
  renderLeaderboards();
}

function startMatch() {
  state.p1 = makeFighter('player1');
  state.p2 = makeFighter('player2');
  const now = performance.now();
  if (shell.roleToDevice.player1) {
    state.p1.imuActive = true;
    state.p1.lastImuMs = now;
  }
  if (shell.roleToDevice.player2 && state.mode === 'duel2p') {
    state.p2.imuActive = true;
    state.p2.lastImuMs = now;
  }

  state.outlawIndex = 0;
  state.roundNum = 1;
  state.bestReactionRun = null;
  state.reactionHistory = [];
  state.streak = 0;
  state.totalBounty = 0;

  startOverlay.hidden = true;
  endOverlay.hidden = true;
  hudEl.hidden = false;
  quickActionsEl.hidden = false;

  updateInputBadges();
  startRound();
}

function updateInputBadges() {
  const p1Imu = Boolean(shell.roleToDevice.player1) || state.p1.imuActive;
  const p2Imu = state.mode === 'duel2p' && (Boolean(shell.roleToDevice.player2) || state.p2.imuActive);

  p1InputEl.textContent = p1Imu ? 'VoiceStick #1' : '键盘 S + Space';
  p1InputEl.className = 'qd-input-badge' + (p1Imu ? ' imu' : '');

  if (state.mode === 'arcade') {
    p2InputEl.textContent = `AI · ~${OUTLAWS[state.outlawIndex].reactionMs}ms`;
    p2InputEl.className = 'qd-input-badge';
  } else {
    p2InputEl.textContent = p2Imu ? 'VoiceStick #2' : '键盘 ↓ + Enter';
    p2InputEl.className = 'qd-input-badge' + (p2Imu ? ' imu' : '');
  }
}

function renderPips() {
  const maxPips = state.mode === 'arcade' ? OUTLAWS.length : 3;
  p1PipsEl.innerHTML = Array.from({ length: maxPips }, (_, i) =>
    `<span class="qd-pip ${i < state.p1.wins ? 'won' : ''}"></span>`
  ).join('');

  if (state.mode === 'arcade') {
    p2PipsEl.innerHTML = `<span class="qd-pip ${state.roundWinner === 'p2' ? 'won' : ''}"></span>`;
  } else {
    p2PipsEl.innerHTML = Array.from({ length: maxPips }, (_, i) =>
      `<span class="qd-pip ${i < state.p2.wins ? 'won' : ''}"></span>`
    ).join('');
  }
}

function resetFighterForRound(f) {
  f.fired = false;
  f.missed = false;
  f.fouled = false;
  f.reactionMs = null;
  f.shotSteadiness = null;
  f.recoil = 0;
  f.hitKnock = 0;
  f.hatFly = 0;
  f.hatVelY = 0;
  f.hatRot = 0;
  f.muzzleFlash = 0;
  f.peakGyroPostFire = 0;
  if (!f.imuActive) {
    f.holstered = f.keyHolsterDown;
    f.levelAim = !f.keyHolsterDown;
    f.targetAngle = f.holstered ? 1.25 : 0.45;
  }
}

function startRound() {
  resetFighterForRound(state.p1);
  resetFighterForRound(state.p2);
  refreshFighterModels();
  state.holsterHoldSec = 0;
  state.phase = 'intro';
  state.phaseTimer = 1.25;
  state.canAdvance = false;
  state.roundWinner = null;
  state.aiFired = false;
  btnNextRound.hidden = true;

  if (state.mode === 'arcade') {
    const outlaw = OUTLAWS[state.outlawIndex];
    p1NameEl.textContent = 'P1 警长';
    p2NameEl.textContent = outlaw.name;
    hudModeTag.textContent = `1P 荒野闯关 · 第 ${state.outlawIndex + 1} / ${OUTLAWS.length} 关`;
    hudRoundTitle.textContent = `${outlaw.name} (${outlaw.alias}) · 悬赏 $${outlaw.bounty}`;
    state.bannerText = `第 ${state.outlawIndex + 1} 关 · ${outlaw.name}`;
    state.bannerSub = outlaw.quote;
    state.bannerColor = '#fbbf24';
  } else {
    p1NameEl.textContent = 'P1 左枪手';
    p2NameEl.textContent = 'P2 右枪手';
    hudModeTag.textContent = `2P 双机同屏 PK · 第 ${state.roundNum} 回合`;
    hudRoundTitle.textContent = `五局三胜 · ${state.p1.wins} : ${state.p2.wins}`;
    state.bannerText = `ROUND ${state.roundNum}`;
    state.bannerSub = '双方收枪待命，抢先 3 胜夺冠！';
    state.bannerColor = '#38bdf8';
  }

  state.bannerPop = 1;
  hudStreak.textContent = state.mode === 'arcade' ? `总悬赏 $${state.totalBounty}` : `连胜 ${state.streak}`;
  p1MsEl.textContent = '-- ms';
  p2MsEl.textContent = '-- ms';
  updateInputBadges();
  renderPips();
  sfxWesternIntro();
}

function enterHolsterPhase() {
  state.phase = 'holster';
  state.holsterHoldSec = 0;
  state.bannerText = 'HOLSTER · 收枪待命';
  state.bannerSub = state.mode === 'arcade'
    ? (state.p1.imuActive ? '将 VoiceStick 枪口朝下稳住 0.5 秒' : '按住 S 键收枪待命（或将 VoiceStick 朝下）')
    : '双方收枪朝下（P1 按住 S · P2 按住 ↓）';
  state.bannerColor = '#fde68a';
  state.bannerPop = 0.8;
}

function enterSuspensePhase() {
  state.phase = 'suspense';
  state.suspenseTotal = 1.8 + Math.random() * 2.7;
  state.suspenseTimer = state.suspenseTotal;
  state.nextBeatIn = 0.2;
  state.bannerText = 'READY...';
  state.bannerSub = '屏息以待，切勿抢跑！';
  state.bannerColor = '#fb923c';
  state.bannerPop = 0.9;
}

function enterFirePhase() {
  state.phase = 'fire';
  state.fireSignalMs = performance.now();
  state.screenFlash = 0.85;
  state.shake = 12;
  state.bannerText = 'FIRE! 拔枪！';
  state.bannerSub = state.p1.imuActive ? '迅速抬平并按语音键！' : '松开收枪键并立即按 Space / Enter！';
  state.bannerColor = '#fef08a';
  state.bannerPop = 1.25;
  sfxFireSignal();

  if (state.mode === 'arcade') {
    const outlaw = OUTLAWS[state.outlawIndex];
    const jitter = (Math.random() * 2 - 1) * outlaw.jitterMs;
    state.aiTargetMs = Math.max(175, Math.round(outlaw.reactionMs + jitter));
    state.aiWillMiss = Math.random() > outlaw.accuracy;
    state.aiFired = false;
  }
}

function triggerFoul(f, reason) {
  if (state.phase !== 'suspense') return;
  f.fouled = true;
  f.targetAngle = -0.15;
  const winner = f === state.p1 ? 'p2' : 'p1';
  state.roundWinner = winner;
  state.phase = 'resolve';
  state.phaseTimer = 0;
  state.canAdvance = false;
  state.shake = 16;
  state.screenFlash = 0.45;
  shell.sfx.fail();

  const who = f === state.p1 ? p1NameEl.textContent : p2NameEl.textContent;
  state.bannerText = 'FOUL! 抢跑犯规';
  state.bannerSub = `${who}${reason}本回合判负`;
  state.bannerColor = '#f87171';
  state.bannerPop = 1.15;

  if (state.mode === 'duel2p') {
    if (winner === 'p1') state.p1.wins++;
    else state.p2.wins++;
  } else {
    state.streak = 0;
  }
  renderPips();
  setTimeout(() => showAdvanceOption(), 900);
}

function getMuzzleWorldPos(shooter) {
  const pos = new THREE.Vector3();
  if (state.mode === 'arcade' && shooter === state.p1) {
    const anchor = fpGunSlot.getObjectByName('muzzle-anchor');
    if (anchor) return anchor.getWorldPosition(pos);
    return camera.localToWorld(new THREE.Vector3(0.32, -0.32, -1.25));
  }
  const rig = shooter === state.p1 ? p1Rig : p2Rig;
  const anchor = rig.gunSlot.getObjectByName('muzzle-anchor');
  if (anchor) return anchor.getWorldPosition(pos);
  return rig.root.position.clone().add(new THREE.Vector3(0, 1.25, 0));
}

function spawnShotEffects(shooter, target, hit) {
  shooter.recoil = 1;
  shooter.muzzleFlash = 1;

  const fromPos = getMuzzleWorldPos(shooter);
  let toPos;
  if (state.mode === 'arcade' && target === state.p1) {
    toPos = camera.position.clone().add(new THREE.Vector3(hit ? 0 : 1.4, -0.25, -0.5));
  } else {
    const targetRig = target === state.p1 ? p1Rig : p2Rig;
    toPos = targetRig.root.position.clone().add(new THREE.Vector3(hit ? 0 : (Math.random() > 0.5 ? 1.5 : -1.5), hit ? 1.32 : 0.4, 0));
  }

  muzzlePointLight.position.copy(fromPos);
  muzzlePointLight.intensity = 16.0;

  const dirVec = new THREE.Vector3().subVectors(toPos, fromPos).normalize();
  spawn3DGunsmoke(fromPos, dirVec, 15);
  spawn3DBulletTracer(fromPos, toPos, hit);

  if (hit) {
    target.hitKnock = 1;
    target.hatVelY = 6.2;
    sfxGunshot(1);
    shell.sfx.hit(0.95);
  } else {
    sfxGunshot(0.75);
    sfxRicochet();
  }
}

function handleTriggerPull(f, source) {
  if (state.phase === 'suspense') {
    triggerFoul(f, '提前扣动扳机！');
    return;
  }
  if (state.phase !== 'fire' || f.fired || f.fouled) return;

  const now = performance.now();
  const reactionMs = Math.max(45, Math.round(now - state.fireSignalMs));
  f.fired = true;
  f.reactionMs = reactionMs;
  f.targetAngle = 0;

  let steadiness = 92;
  let missed = false;

  if (source === 'imu' || source === 'imu-flick') {
    const tracker = shell.trackers[f.id];
    steadiness = computeImuSteadiness(tracker);
    if (!isTrackerLevel(tracker) || steadiness < 22) missed = true;
  } else {
    const focus = 0.5 + 0.5 * Math.cos(f.swayPhase);
    steadiness = Math.round(74 + focus * 26);
    if (f.keyHolsterDown) {
      f.holstered = false;
      f.levelAim = true;
      steadiness = Math.max(52, steadiness - 24);
    }
  }

  f.shotSteadiness = steadiness;
  f.missed = missed;

  const opponent = f === state.p1 ? state.p2 : state.p1;
  if (f === state.p1) {
    p1MsEl.textContent = missed ? `${reactionMs}ms 脱靶` : `${reactionMs} ms`;
  } else {
    p2MsEl.textContent = missed ? `${reactionMs}ms 脱靶` : `${reactionMs} ms`;
  }

  spawnShotEffects(f, opponent, !missed);
  state.shake = missed ? 10 : 20;
  state.screenFlash = missed ? 0.25 : 0.65;

  if (!missed) {
    state.slowMo = 0.55;
    resolveRound(f === state.p1 ? 'p1' : 'p2', f, reactionMs, steadiness);
  } else {
    if (opponent.fired && opponent.missed) {
      resolveRound('draw', null, reactionMs, steadiness);
    } else {
      state.bannerText = 'MISS! 枪口抖动脱靶！';
      state.bannerSub = `${f === state.p1 ? p1NameEl.textContent : p2NameEl.textContent} 稳枪仅 ${steadiness}% · 对手仍有机会！`;
      state.bannerColor = '#f97316';
      state.bannerPop = 0.95;
    }
  }
}

function fireAiShot() {
  if (state.phase !== 'fire' || state.aiFired) return;
  state.aiFired = true;
  const f = state.p2;
  f.fired = true;
  f.reactionMs = state.aiTargetMs;
  f.targetAngle = 0;
  f.missed = state.aiWillMiss;
  f.shotSteadiness = state.aiWillMiss ? 28 : Math.round(86 + Math.random() * 13);

  p2MsEl.textContent = f.missed ? `${f.reactionMs}ms 脱靶` : `${f.reactionMs} ms`;
  spawnShotEffects(f, state.p1, !f.missed);
  state.shake = f.missed ? 9 : 18;
  state.screenFlash = f.missed ? 0.2 : 0.55;

  if (!f.missed) {
    state.slowMo = 0.5;
    resolveRound('p2', f, f.reactionMs, f.shotSteadiness);
  } else if (state.p1.fired && state.p1.missed) {
    resolveRound('draw', null, f.reactionMs, f.shotSteadiness);
  } else {
    state.bannerText = `${OUTLAWS[state.outlawIndex].name} 射偏了！`;
    state.bannerSub = '绝佳反击机会 — 稳住开火！';
    state.bannerColor = '#34f5a8';
    state.bannerPop = 0.9;
  }
}

function resolveRound(winner, winnerFighter, ms, steadiness) {
  state.phase = 'resolve';
  state.roundWinner = winner;
  state.phaseTimer = 0;
  state.canAdvance = false;

  if (winner === 'draw') {
    state.bannerText = '双方双双脱靶！';
    state.bannerSub = '重新收枪再战一回合';
    state.bannerColor = '#94a3b8';
    shell.sfx.whoosh(0.8);
  } else if (winner === 'p1') {
    state.p1.wins++;
    state.streak++;
    if (ms) {
      state.reactionHistory.push(ms);
      if (state.bestReactionRun === null || ms < state.bestReactionRun) state.bestReactionRun = ms;
      saveLeaderboardEntry({
        label: state.mode === 'arcade' ? `胜 ${OUTLAWS[state.outlawIndex].name}` : '2P 左枪手胜',
        ms,
        steadiness,
      });
    }
    if (state.mode === 'arcade') {
      const outlaw = OUTLAWS[state.outlawIndex];
      state.totalBounty += outlaw.bounty;
      state.bannerText = `击倒 ${outlaw.name}！`;
      state.bannerSub = `反应 ${ms} ms · 稳枪 ${steadiness}% · 悬赏 +$${outlaw.bounty}`;
    } else {
      state.bannerText = 'P1 左枪手获胜！';
      state.bannerSub = `闪电反应 ${ms} ms · 稳枪精度 ${steadiness}%`;
    }
    state.bannerColor = '#34f5a8';
    shell.sfx.fanfare();
  } else {
    state.streak = 0;
    if (state.mode === 'duel2p') {
      state.p2.wins++;
      if (ms) saveLeaderboardEntry({ label: '2P 右枪手胜', ms, steadiness });
      state.bannerText = 'P2 右枪手获胜！';
      state.bannerSub = `闪电反应 ${ms} ms · 稳枪精度 ${steadiness}%`;
      state.bannerColor = '#38bdf8';
      shell.sfx.fanfare();
    } else {
      const outlaw = OUTLAWS[state.outlawIndex];
      state.bannerText = `惨遭 ${outlaw.name} 击倒！`;
      state.bannerSub = `对手反应仅 ${ms} ms — 按继续重新挑战此关`;
      state.bannerColor = '#f87171';
      shell.sfx.fail();
    }
  }

  state.bannerPop = 1.2;
  hudStreak.textContent = state.mode === 'arcade' ? `总悬赏 $${state.totalBounty}` : `连胜 ${state.streak}`;
  renderPips();
  setTimeout(() => showAdvanceOption(), 1050);
}

function showAdvanceOption() {
  if (state.phase !== 'resolve') return;
  state.canAdvance = true;

  if (state.mode === 'arcade' && state.roundWinner === 'p1' && state.outlawIndex >= OUTLAWS.length - 1) {
    finishMatch(true);
    return;
  }
  if (state.mode === 'duel2p' && (state.p1.wins >= 3 || state.p2.wins >= 3)) {
    finishMatch(state.p1.wins >= 3);
    return;
  }

  btnNextRound.hidden = false;
  if (state.mode === 'arcade') {
    btnNextRound.textContent = state.roundWinner === 'p1'
      ? `挑战下一位通缉犯 (${OUTLAWS[state.outlawIndex + 1].name}) →`
      : '重新挑战本关 →';
  } else {
    btnNextRound.textContent = `进入第 ${state.roundNum + 1} 回合 →`;
  }
}

function advanceAfterRound() {
  if (!state.canAdvance) return;
  if (state.mode === 'arcade') {
    if (state.roundWinner === 'p1') state.outlawIndex++;
  } else {
    if (state.roundWinner !== 'draw') state.roundNum++;
  }
  startRound();
}

function finishMatch(p1Champion) {
  state.phase = 'gameover';
  btnNextRound.hidden = true;
  endOverlay.hidden = false;
  renderLeaderboards();

  const avgMs = state.reactionHistory.length
    ? Math.round(state.reactionHistory.reduce((a, b) => a + b, 0) / state.reactionHistory.length)
    : '--';

  if (state.mode === 'arcade') {
    endKicker.textContent = 'WILD WEST CHAMPION · 荒野制霸';
    endTitle.textContent = '🏆 黄金大警长诞生！';
    endSubtitle.textContent = `你一口气击败了全部 5 位西部通缉悍匪，横扫 $${state.totalBounty} 巨额悬赏！`;
    endStats.innerHTML = `
      <div class="qd-stat-tile"><div class="qd-stat-label">最快拔枪</div><div class="qd-stat-val">${state.bestReactionRun ?? '--'} ms</div></div>
      <div class="qd-stat-tile"><div class="qd-stat-label">平均反应</div><div class="qd-stat-val">${avgMs} ms</div></div>
      <div class="qd-stat-tile"><div class="qd-stat-label">总悬赏金</div><div class="qd-stat-val">$${state.totalBounty}</div></div>
    `;
  } else {
    endKicker.textContent = '2P SHOWDOWN COMPLETE';
    endTitle.textContent = p1Champion ? '🥇 P1 左枪手赢得对决！' : '🥇 P2 右枪手赢得对决！';
    endSubtitle.textContent = `五局三胜最终比分 ${state.p1.wins} : ${state.p2.wins} — 西部最快的枪已经分晓！`;
    endStats.innerHTML = `
      <div class="qd-stat-tile"><div class="qd-stat-label">最终比分</div><div class="qd-stat-val">${state.p1.wins} : ${state.p2.wins}</div></div>
      <div class="qd-stat-tile"><div class="qd-stat-label">总回合数</div><div class="qd-stat-val">${state.roundNum}</div></div>
      <div class="qd-stat-tile"><div class="qd-stat-label">全场最快</div><div class="qd-stat-val">${loadLeaderboard()[0]?.ms ?? '--'} ms</div></div>
    `;
  }
  shell.sfx.fanfare();
}

// ---------------------------------------------------------------------------
// 3D Rig Sync (1P First-Person Service Pistol vs 2P Wide Standoff)
// ---------------------------------------------------------------------------
function sync3DCharactersAndCamera(rawDt) {
  const is1P = state.mode === 'arcade';
  fpGunRoot.visible = is1P;
  p1Rig.root.visible = !is1P;

  // Sync P1 First-Person Service Pistol (always framed cleanly in bottom-right foreground!)
  if (is1P) {
    const f = state.p1;
    const holsterFrac = Math.max(0, Math.min(1, f.barrelAngle / 1.25));
    const swayX = Math.sin(state.time * 2.2) * 0.01;
    const swayY = Math.cos(state.time * 1.7) * 0.007;
    // Holstered -> tilted downward (-0.85 rad) at bottom-right; Drawn -> snapped crisp level (0 rad) aiming downrange!
    const targetPitch = -holsterFrac * 0.85 + f.recoil * 0.28;
    const targetY = -0.18 - holsterFrac * 0.14 + f.recoil * 0.03 + swayY;
    const targetZ = -0.62 + f.recoil * 0.08;
    const targetX = 0.25 - (1 - holsterFrac) * 0.04 + swayX;

    fpGunRoot.position.x += (targetX - fpGunRoot.position.x) * Math.min(1, rawDt * 18);
    fpGunRoot.position.y += (targetY - fpGunRoot.position.y) * Math.min(1, rawDt * 18);
    fpGunRoot.position.z += (targetZ - fpGunRoot.position.z) * Math.min(1, rawDt * 18);
    fpGunRoot.rotation.x += (targetPitch - fpGunRoot.rotation.x) * Math.min(1, rawDt * 20);
    fpGunRoot.rotation.y = 0.05 - (1 - holsterFrac) * 0.04;
    fpGunRoot.rotation.z = -holsterFrac * 0.18;

    const flash = fpGunSlot.getObjectByName('muzzle-flash');
    if (flash) {
      flash.visible = f.muzzleFlash > 0.08;
      flash.scale.setScalar(0.75 + f.muzzleFlash * 0.8);
      flash.rotation.z = state.time * 25;
    }

    // Rival Outlaw straight down Main Street facing +Z toward player
    p2Rig.root.position.set(0, 0, -5.8);
    p2Rig.root.rotation.y = 0;

    // Spaghetti Western camera suspense dolly zoom!
    const wantFov = state.phase === 'suspense' ? 42 : state.phase === 'fire' ? 46 : 50;
    camera.fov += (wantFov - camera.fov) * Math.min(1, rawDt * 3.5);
    camera.updateProjectionMatrix();

    const sh = state.shake * 0.012;
    camera.position.set(
      (sh > 0.002 ? (Math.random() - 0.5) * sh : 0),
      1.65 + (sh > 0.002 ? (Math.random() - 0.5) * sh : 0),
      5.8 - (state.phase === 'suspense' ? 0.45 : 0)
    );
    camera.lookAt(0, 1.32, -5.8);
  } else {
    // 2P Wide Spaghetti Western Side-Street Standoff!
    p1Rig.root.position.set(-4.1, 0, -1.6);
    p1Rig.root.rotation.y = Math.PI / 2;
    p2Rig.root.position.set(4.1, 0, -1.6);
    p2Rig.root.rotation.y = -Math.PI / 2;

    camera.fov += (48 - camera.fov) * Math.min(1, rawDt * 4);
    camera.updateProjectionMatrix();
    const sh = state.shake * 0.014;
    camera.position.set(
      (sh > 0.002 ? (Math.random() - 0.5) * sh : 0),
      2.15 + (sh > 0.002 ? (Math.random() - 0.5) * sh : 0),
      9.4
    );
    camera.lookAt(0, 1.35, -1.6);
  }

  // Animate 3D Gunslinger body knockback, flying cowboy hat & sidearm pitch
  for (const [rig, f] of [[p1Rig, state.p1], [p2Rig, state.p2]]) {
    const knockTilt = f.hitKnock > 0 ? -Math.min(1.25, f.hitKnock * 0.92) : 0;
    rig.bodyGroup.rotation.x = knockTilt;
    rig.bodyGroup.position.z = -f.hitKnock * 0.75;
    rig.bodyGroup.position.y = Math.sin(state.time * 2.5 + (rig.isP1 ? 0 : 1.7)) * 0.025;

    // Cowboy hat flies upward & spins when shot!
    rig.hatPivot.position.y = 1.98 + Math.max(-1.4, f.hatFly);
    rig.hatPivot.position.z = -f.hitKnock * 0.55;
    rig.hatPivot.rotation.x = f.hatRot;
    rig.hatPivot.rotation.z = f.hatRot * 0.6;

    // Sidearm barrelAngle (+1.25 down holstered -> 0 level aimed -> recoil up)
    rig.gunPivot.rotation.x = f.barrelAngle - f.recoil * 0.48;
    if (rig.armRightNode) {
      rig.armRightNode.rotation.x = -(1.25 - f.barrelAngle) * 1.15 - f.recoil * 0.35;
    }
    const flash = rig.gunSlot.getObjectByName('muzzle-flash');
    if (flash) {
      flash.visible = f.muzzleFlash > 0.08;
      flash.scale.setScalar(0.8 + f.muzzleFlash * 0.9);
    }
  }
}

// ---------------------------------------------------------------------------
// Main Simulation & Dual-Canvas Render Loop
// ---------------------------------------------------------------------------
function update(rawDt) {
  const dt = Math.min(0.05, rawDt) * (state.slowMo > 0 ? 0.28 : 1);
  if (state.slowMo > 0) state.slowMo = Math.max(0, state.slowMo - rawDt);
  state.time += dt;

  state.screenFlash = Math.max(0, state.screenFlash - rawDt * 2.4);
  state.shake = Math.max(0, state.shake - rawDt * 42);
  state.beatPulse = Math.max(0, state.beatPulse - rawDt * 3.0);
  state.bannerPop = Math.max(0, state.bannerPop - rawDt * 3.5);
  muzzlePointLight.intensity = Math.max(0, muzzlePointLight.intensity - rawDt * 65);

  const wantLetterbox = state.phase === 'suspense' || state.phase === 'fire' ? 1 : 0;
  state.letterbox += (wantLetterbox - state.letterbox) * Math.min(1, rawDt * 5);

  for (const f of [state.p1, state.p2]) {
    f.barrelAngle += (f.targetAngle - f.barrelAngle) * Math.min(1, dt * 18);
    f.recoil = Math.max(0, f.recoil - dt * 5.2);
    f.muzzleFlash = Math.max(0, f.muzzleFlash - dt * 14);
    f.swayPhase += dt * 4.2;
    if (f.hitKnock > 0) {
      f.hitKnock = Math.min(1.6, f.hitKnock + dt * 2.1);
      f.hatFly += f.hatVelY * dt;
      f.hatVelY -= 14.5 * dt;
      f.hatRot += dt * 7.5;
    }
    if (f.imuActive && performance.now() - f.lastImuMs > 4000 && !shell.roleToDevice[f.id]) {
      f.imuActive = false;
      updateInputBadges();
    }
  }

  // Update pose telemetry badges
  const updatePosePill = (f, el, isAi) => {
    if (isAi) {
      el.textContent = state.phase === 'suspense' ? '屏息瞄准…' : state.phase === 'fire' ? '正在拔枪!' : f.fired ? '已开火' : '已收枪';
      el.className = 'qd-state-pill' + (state.phase === 'suspense' ? ' ready' : '');
      return;
    }
    if (f.fouled) {
      el.textContent = '抢跑犯规!';
      el.className = 'qd-state-pill foul';
    } else if (f.fired) {
      el.textContent = f.missed ? `脱靶 (${f.shotSteadiness}%)` : `命中 · 稳枪 ${f.shotSteadiness}%`;
      el.className = 'qd-state-pill fired';
    } else if (f.holstered) {
      el.textContent = '✓ 已收枪朝下';
      el.className = 'qd-state-pill ready';
    } else {
      el.textContent = f.imuActive ? '请枪口朝下收枪' : (f === state.p1 ? '请按住 S 收枪' : '请按住 ↓ 收枪');
      el.className = 'qd-state-pill';
    }
  };
  updatePosePill(state.p1, p1PoseEl, false);
  updatePosePill(state.p2, p2PoseEl, state.mode === 'arcade');

  // Phase Logic
  if (state.phase === 'intro') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) enterHolsterPhase();
  } else if (state.phase === 'holster') {
    const p1Ready = state.p1.holstered;
    const p2Ready = state.mode === 'arcade' ? true : state.p2.holstered;
    if (p1Ready && p2Ready) {
      state.holsterHoldSec += dt;
      if (state.holsterHoldSec >= 0.45) enterSuspensePhase();
    } else {
      state.holsterHoldSec = Math.max(0, state.holsterHoldSec - dt * 2);
    }
  } else if (state.phase === 'suspense') {
    state.suspenseTimer -= dt;
    state.nextBeatIn -= dt;
    const progress = 1 - Math.max(0, state.suspenseTimer / state.suspenseTotal);
    if (state.nextBeatIn <= 0) {
      sfxHeartbeat(progress);
      state.beatPulse = 0.7 + progress * 0.3;
      state.nextBeatIn = Math.max(0.32, 0.72 - progress * 0.35);
    }
    if (state.suspenseTimer <= 0) enterFirePhase();
  } else if (state.phase === 'fire') {
    const elapsed = performance.now() - state.fireSignalMs;
    if (state.mode === 'arcade' && !state.aiFired && elapsed >= state.aiTargetMs) {
      fireAiShot();
    }
    if (elapsed > 4500) resolveRound('draw', null, null, 0);
  }

  // Rolling 3D Tumbleweeds & Sunset Dust Motes
  if (Math.random() < dt * 0.25 && state.tumbleweeds3D.length < 2) spawnTumbleweed3D();
  for (let i = state.tumbleweeds3D.length - 1; i >= 0; i--) {
    const tw = state.tumbleweeds3D[i];
    tw.mesh.position.x += tw.vx * dt;
    tw.bouncePhase += dt * 4.2;
    tw.mesh.position.y = tw.radius + Math.abs(Math.sin(tw.bouncePhase)) * 0.34;
    tw.mesh.rotation.z -= (tw.vx / tw.radius) * dt;
    tw.mesh.rotation.y += dt * 0.8;
    if (tw.mesh.position.x > 14) {
      scene.remove(tw.mesh);
      state.tumbleweeds3D.splice(i, 1);
    }
  }

  for (const d of dustMotes3D) {
    d.mesh.position.x += d.vx * dt;
    d.mesh.position.y += Math.sin(state.time * 1.4 + d.phase) * 0.22 * dt;
    if (d.mesh.position.x > 11) d.mesh.position.x = -11;
  }

  // 3D Gunsmoke, Tracers & Sparks
  for (let i = smoke3D.length - 1; i >= 0; i--) {
    const s = smoke3D[i];
    s.mesh.position.x += s.vx * dt;
    s.mesh.position.y += s.vy * dt;
    s.mesh.position.z += s.vz * dt;
    s.vx *= Math.pow(0.25, dt);
    s.vz *= Math.pow(0.25, dt);
    s.mesh.scale.addScalar(dt * 0.75);
    s.life -= dt;
    s.mat.opacity = Math.max(0, (s.life / s.maxLife) * 0.34);
    if (s.life <= 0) {
      scene.remove(s.mesh);
      s.mat.dispose();
      smoke3D.splice(i, 1);
    }
  }

  for (let i = sparks3D.length - 1; i >= 0; i--) {
    const sp = sparks3D[i];
    sp.mesh.position.x += sp.vx * dt;
    sp.mesh.position.y += sp.vy * dt;
    sp.mesh.position.z += sp.vz * dt;
    sp.vy -= 13 * dt;
    sp.life -= dt;
    sp.mat.opacity = Math.max(0, sp.life / sp.maxLife);
    if (sp.life <= 0) {
      scene.remove(sp.mesh);
      sp.mat.dispose();
      sparks3D.splice(i, 1);
    }
  }

  for (let i = tracers3D.length - 1; i >= 0; i--) {
    const tr = tracers3D[i];
    tr.life -= dt;
    tr.mat.opacity = Math.max(0, tr.life / tr.maxLife);
    if (tr.life <= 0) {
      scene.remove(tr.mesh);
      tr.geo.dispose();
      tr.mat.dispose();
      tracers3D.splice(i, 1);
    }
  }

  sync3DCharactersAndCamera(rawDt);
}

function drawFighterGauge(f, x, y, label) {
  if (state.phase === 'menu' || state.phase === 'gameover') return;
  hctx.save();
  hctx.translate(x, y);

  hctx.fillStyle = 'rgba(18, 11, 8, 0.78)';
  hctx.strokeStyle = f.holstered ? 'rgba(52, 245, 168, 0.7)' : 'rgba(251, 191, 36, 0.45)';
  hctx.lineWidth = 1.5;
  hctx.beginPath();
  hctx.roundRect(-94, -22, 188, 44, 12);
  hctx.fill();
  hctx.stroke();

  hctx.fillStyle = '#e7d5c5';
  hctx.font = '700 11px -apple-system, sans-serif';
  hctx.textAlign = 'left';
  hctx.fillText(label, -78, -5);

  const steady = f.imuActive
    ? f.steadiness
    : Math.round(74 + (0.5 + 0.5 * Math.cos(f.swayPhase)) * 26);
  hctx.textAlign = 'right';
  hctx.fillStyle = steady >= 65 ? '#6ee7b7' : steady >= 35 ? '#fde047' : '#f87171';
  hctx.fillText(`稳枪 ${steady}%`, 78, -5);

  hctx.fillStyle = 'rgba(255,255,255,0.14)';
  hctx.beginPath();
  hctx.roundRect(-78, 4, 156, 8, 4);
  hctx.fill();

  const barW = Math.max(8, (156 * steady) / 100);
  hctx.fillStyle = steady >= 65 ? '#34f5a8' : steady >= 35 ? '#fbbf24' : '#ef4444';
  hctx.beginPath();
  hctx.roundRect(-78, 4, barW, 8, 4);
  hctx.fill();

  if (state.phase === 'holster' && state.holsterHoldSec > 0) {
    const pct = Math.min(1, state.holsterHoldSec / 0.45);
    hctx.fillStyle = 'rgba(52, 245, 168, 0.95)';
    hctx.fillRect(-78, 15, 156 * pct, 3);
  }
  hctx.restore();
}

function renderHud2D() {
  hctx.clearRect(0, 0, W, H);

  // Heartbeat tension vignette
  if (state.beatPulse > 0.01) {
    const v = hctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, Math.max(W, H) * 0.68);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, `rgba(185, 28, 28, ${state.beatPulse * 0.36})`);
    hctx.fillStyle = v;
    hctx.fillRect(0, 0, W, H);
  }

  // Cinematic Letterbox bar
  if (state.letterbox > 0.01) {
    const barH = 34 * state.letterbox;
    hctx.fillStyle = 'rgba(10, 6, 5, 0.9)';
    hctx.fillRect(0, H - barH, W, barH);
  }

  // Target lock crosshair on FIRE!
  if (state.phase === 'fire' && state.mode === 'arcade' && !state.p1.fired && !state.p1.fouled) {
    const pulse = 1 + Math.sin(state.time * 18) * 0.09;
    hctx.save();
    hctx.translate(W * 0.5, H * 0.52);
    hctx.strokeStyle = state.p1.levelAim ? 'rgba(254, 240, 138, 0.92)' : 'rgba(251, 191, 36, 0.45)';
    hctx.lineWidth = 2.4;
    hctx.beginPath();
    hctx.arc(0, 0, 28 * pulse, 0, Math.PI * 2);
    hctx.stroke();
    hctx.beginPath();
    hctx.moveTo(-40 * pulse, 0);
    hctx.lineTo(-16 * pulse, 0);
    hctx.moveTo(16 * pulse, 0);
    hctx.lineTo(40 * pulse, 0);
    hctx.moveTo(0, -40 * pulse);
    hctx.lineTo(0, -16 * pulse);
    hctx.moveTo(0, 16 * pulse);
    hctx.lineTo(0, 40 * pulse);
    hctx.stroke();
    hctx.restore();
  }

  // Fighter steadiness gauges
  if (state.mode === 'arcade') {
    drawFighterGauge(state.p1, W * 0.22, H - 104, 'P1 警长');
  } else {
    drawFighterGauge(state.p1, W * 0.24, H - 104, 'P1 左枪手');
    drawFighterGauge(state.p2, W * 0.76, H - 104, 'P2 右枪手');
  }

  // Dramatic Western Center Banner
  if (state.phase !== 'menu' && state.phase !== 'gameover' && state.bannerText) {
    const scale = 1 + state.bannerPop * 0.24;
    hctx.save();
    hctx.translate(W * 0.5, H * 0.30);
    hctx.scale(scale, scale);
    hctx.textAlign = 'center';
    hctx.textBaseline = 'middle';

    if (state.phase === 'fire') {
      hctx.fillStyle = 'rgba(251, 191, 36, 0.2)';
      hctx.beginPath();
      hctx.ellipse(0, 0, 210, 58, 0, 0, Math.PI * 2);
      hctx.fill();
    }

    hctx.font = state.phase === 'fire'
      ? '900 66px -apple-system, BlinkMacSystemFont, sans-serif'
      : '900 42px -apple-system, BlinkMacSystemFont, sans-serif';
    hctx.lineWidth = 7;
    hctx.strokeStyle = 'rgba(20, 10, 6, 0.88)';
    hctx.strokeText(state.bannerText, 0, 0);
    hctx.fillStyle = state.bannerColor;
    hctx.fillText(state.bannerText, 0, 0);

    if (state.bannerSub) {
      hctx.font = '700 16px -apple-system, BlinkMacSystemFont, sans-serif';
      hctx.lineWidth = 4;
      hctx.strokeText(state.bannerSub, 0, 46);
      hctx.fillStyle = '#fff7ed';
      hctx.fillText(state.bannerSub, 0, 46);
    }
    hctx.restore();
  }

  // Muzzle / FIRE screen flash
  if (state.screenFlash > 0.01) {
    hctx.fillStyle = `rgba(255, 248, 220, ${state.screenFlash * 0.62})`;
    hctx.fillRect(0, 0, W, H);
  }
}

let lastT = performance.now();
function loop(now) {
  const dt = (now - lastT) / 1000;
  lastT = now;
  update(dt);
  renderer.render(scene, camera);
  renderHud2D();
  requestAnimationFrame(loop);
}

renderLeaderboards();
loadOpenSourceAssets();
requestAnimationFrame(loop);
