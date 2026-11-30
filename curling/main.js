// 3D 体感冰壶大师 (Olympic Ice Curling 3D PBR — Three.js 0.187.0)
// Photorealistic Olympic frosted ice curling arena:
// - Poly Haven CC0 HDRI: snowy_park_01_1k.hdr (crisp winter ice lighting & specular reflections)
// - Poly Haven CC0 PBR Textures: snow_02 (pebbled frost micro-relief blended with glossy clearcoat translucent ice),
//   wood_plank_wall (wooden rink boards & bumper trim), hangar_concrete_floor (arena walkway)
// - Poly Haven CC0 3D Props: WoodenChair_01 & WoodenTable_01 (coach lounge) + pmndrs CC0 water bottle
// - Sculpted polished Ailsa Craig speckled granite 3D curling stones with red/yellow collars & curved goose-neck handles
// - Animated 3D carbon-fiber curling broom sweeping ahead of sliding stone + 3D frost-spray & collision spark particles!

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

// DOM Refs (100% preserved IDs!)
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('curling-loading');

const hudScore = document.getElementById('hud-score');
const hudEnd = document.getElementById('hud-end');
const scoreRedEl = document.getElementById('score-red');
const scoreYellowEl = document.getElementById('score-yellow');
const stonesRedEl = document.getElementById('stones-red');
const stonesYellowEl = document.getElementById('stones-yellow');
const btnSpinCCW = document.getElementById('btn-spin-ccw');
const btnSpinCW = document.getElementById('btn-spin-cw');
const curlBanner = document.getElementById('curl-banner');

const startOverlay = document.getElementById('start-overlay');
const btnStart = document.getElementById('btn-start');
const endOverlay = document.getElementById('end-overlay');
const endKicker = document.getElementById('end-kicker');
const endTitle = document.getElementById('end-title');
const endDesc = document.getElementById('end-desc');
const escRed = document.getElementById('esc-red');
const escYellow = document.getElementById('esc-yellow');
const btnNextEnd = document.getElementById('btn-next-end');

// Logical curling sheet coordinates (meters — 100% preserved!):
// X: -2.35 .. +2.35 (width = 4.7m)
// Y: 0 (hack/launch) -> 33.2 (far backline) => mapped to Three.js worldZ = -Y!
const SHEET_HALF_W = 2.35;
const SHEET_LEN = 33.2;
const HACK_Y = 2.2;
const NEAR_HOG_Y = 7.2;
const FAR_HOG_Y = 22.0;
const TEE_Y = 28.6;
const BACK_Y = 31.5;
const HOUSE_R12 = 1.83;
const HOUSE_R8 = 1.22;
const HOUSE_R4 = 0.61;
const STONE_R = 0.15;

let W = window.innerWidth;
let H = window.innerHeight;
let dpr = Math.min(window.devicePixelRatio || 1, 2);

// ==================== THREE.JS PBR RENDERER, CAMERA & ASSET LOADERS ====================

const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(dpr);
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0c192b);
scene.fog = new THREE.FogExp2(0x0e1d32, 0.011);

const camera = new THREE.PerspectiveCamera(46, W / H, 0.15, 110);
camera.position.set(0, 2.75, 2.5);
camera.lookAt(0, 0.1, -18);
scene.add(camera);

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
// Instant studio IBL reflections on Frame 1 before Poly Haven snowy_park_01_1k.hdr finishes streaming!
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.86;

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

// ==================== OLYMPIC ICE ARENA LIGHTING ====================

const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x1e3554, 1.05);
scene.add(hemiLight);

const mainIceLight = new THREE.DirectionalLight(0xf4faff, 2.2);
mainIceLight.position.set(6, 14, -10);
mainIceLight.castShadow = true;
mainIceLight.shadow.mapSize.set(1024, 1024);
mainIceLight.shadow.camera.near = 2;
mainIceLight.shadow.camera.far = 48;
mainIceLight.shadow.camera.left = -8;
mainIceLight.shadow.camera.right = 8;
mainIceLight.shadow.camera.top = 20;
mainIceLight.shadow.camera.bottom = -20;
mainIceLight.shadow.bias = -0.0005;
scene.add(mainIceLight);
scene.add(mainIceLight.target);
mainIceLight.target.position.set(0, 0, -24);

const houseSpot = new THREE.SpotLight(0xdbeafe, 46, 36, Math.PI * 0.28, 0.48, 1.2);
houseSpot.position.set(0, 9.5, -24.5);
houseSpot.target.position.set(0, 0, -TEE_Y);
scene.add(houseSpot, houseSpot.target);

const hackSpot = new THREE.SpotLight(0xe0f2fe, 24, 20, Math.PI * 0.35, 0.5, 1.3);
hackSpot.position.set(0, 7.5, -1.5);
hackSpot.target.position.set(0, 0, -HACK_Y - 1.5);
scene.add(hackSpot, hackSpot.target);

// ==================== PROCEDURAL PBR TEXTURES (SUB-ICE HOUSE RINGS & GRANITE) ====================

function makeSubIceSheetTexture(isMainSheet = true) {
  const w = 1024;
  const h = 4096;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');

  // Crisp glacial sub-ice white painted floor
  const bg = g.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#eaf5fc');
  bg.addColorStop(0.5, '#f5fbff');
  bg.addColorStop(1, '#e1f0fa');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  // Subtle frozen frost crystalline variations beneath clear ice
  let seed = isMainSheet ? 9001 : 4041;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 6500; i++) {
    const px = rnd() * w;
    const py = rnd() * h;
    const r = 4 + rnd() * 14;
    g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(186,230,253,0.14)';
    g.beginPath();
    g.arc(px, py, r, 0, Math.PI * 2);
    g.fill();
  }

  // UV mapping: PlaneGeometry(SHEET_W, SHEET_LEN) rotated -PI/2 around X:
  // Canvas y=0 maps to top (-Z, far end y = SHEET_LEN); Canvas y=h maps to bottom (+Z, near end y = 0)
  const worldToCanvas = (wx, wy) => ({
    x: ((wx + SHEET_HALF_W) / (SHEET_HALF_W * 2)) * w,
    y: ((SHEET_LEN - wy) / SHEET_LEN) * h,
  });
  const pxPerMeterX = w / (SHEET_HALF_W * 2);
  const pxPerMeterY = h / SHEET_LEN;

  // Draw Olympic House Rings at Far Tee (TEE_Y = 28.6) AND subtle near-end house at y = 4.6
  function paintHouse(teeY, alpha = 1) {
    const cPt = worldToCanvas(0, teeY);
    g.save();
    g.globalAlpha = alpha;
    // 12-ft Olympic Royal Blue
    g.fillStyle = '#1d4ed8';
    g.beginPath();
    g.ellipse(cPt.x, cPt.y, HOUSE_R12 * pxPerMeterX, HOUSE_R12 * pxPerMeterY, 0, 0, Math.PI * 2);
    g.fill();
    // 8-ft Snow White
    g.fillStyle = '#f8fafc';
    g.beginPath();
    g.ellipse(cPt.x, cPt.y, HOUSE_R8 * pxPerMeterX, HOUSE_R8 * pxPerMeterY, 0, 0, Math.PI * 2);
    g.fill();
    // 4-ft Olympic Crimson Red
    g.fillStyle = '#dc2626';
    g.beginPath();
    g.ellipse(cPt.x, cPt.y, HOUSE_R4 * pxPerMeterX, HOUSE_R4 * pxPerMeterY, 0, 0, Math.PI * 2);
    g.fill();
    // Button White Center
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(cPt.x, cPt.y, 0.17 * pxPerMeterX, 0.17 * pxPerMeterY, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  paintHouse(TEE_Y, 1.0);
  paintHouse(4.6, 0.55);

  // Center Line
  g.strokeStyle = 'rgba(30, 58, 138, 0.42)';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(w * 0.5, 0);
  g.lineTo(w * 0.5, h);
  g.stroke();

  // Horizontal Sheet Lines (Back Line, Tee Line, Hog Lines)
  const paintHLine = (wy, color, lw, label) => {
    const p = worldToCanvas(0, wy);
    g.fillStyle = color;
    g.fillRect(0, p.y - lw * 0.5, w, lw);
    if (label && isMainSheet) {
      g.fillStyle = color;
      g.font = '900 36px sans-serif';
      g.textAlign = 'left';
      g.fillText(label, 28, p.y - lw * 0.5 - 14);
    }
  };
  paintHLine(BACK_Y, 'rgba(15, 23, 42, 0.6)', 8, 'BACK LINE');
  paintHLine(TEE_Y, 'rgba(15, 23, 42, 0.45)', 6, '');
  paintHLine(FAR_HOG_Y, 'rgba(220, 38, 38, 0.85)', 24, 'HOG LINE');
  paintHLine(NEAR_HOG_Y, 'rgba(220, 38, 38, 0.65)', 20, '');

  // Subtle Olympic ice watermark text along mid-sheet
  if (isMainSheet) {
    g.save();
    g.fillStyle = 'rgba(30, 64, 175, 0.12)';
    g.font = '900 72px sans-serif';
    g.textAlign = 'center';
    const midP = worldToCanvas(0, 15.0);
    g.fillText('OLYMPIC CURLING', midP.x, midP.y);
    g.font = '800 44px sans-serif';
    g.fillText('SHEET B · VOICESTICK', midP.x, midP.y + 72);
    g.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeGraniteTextures() {
  const w = 512;
  const h = 256;
  const diffC = document.createElement('canvas');
  diffC.width = w;
  diffC.height = h;
  const dg = diffC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = w;
  bumpC.height = h;
  const bg = bumpC.getContext('2d');

  // Authentic Scottish Ailsa Craig dark blue-gray granite with lighter matte striking band along equator!
  dg.fillStyle = '#3c4553';
  dg.fillRect(0, 0, w, h);

  // Mid-belly honed striking band (slightly lighter matte gray strip)
  dg.fillStyle = '#6f7b8a';
  dg.fillRect(0, h * 0.4, w, h * 0.24);

  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, w, h);

  let seed = 8821;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 9500; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const sz = 1 + rnd() * 2.4;
    const p = rnd();
    dg.fillStyle = p < 0.35 ? 'rgba(226,232,240,0.42)' : (p < 0.7 ? 'rgba(15,23,42,0.48)' : 'rgba(100,116,139,0.35)');
    dg.fillRect(x, y, sz, sz);
    bg.fillStyle = p < 0.5 ? '#a8a8a8' : '#585858';
    bg.fillRect(x, y, sz, sz);
  }

  const map = new THREE.CanvasTexture(diffC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = THREE.RepeatWrapping;
  return { map, bumpMap };
}

function makeOlympicScoreboardCanvas() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  function redraw(endNum, maxEnds, redPts, yelPts) {
    g.fillStyle = '#071122';
    g.fillRect(0, 0, 512, 160);
    g.strokeStyle = '#60a5fa';
    g.lineWidth = 6;
    g.strokeRect(5, 5, 502, 150);

    g.font = '800 20px sans-serif';
    g.textAlign = 'center';
    g.fillStyle = '#f87171';
    g.fillText('RED TEAM', 110, 38);
    g.fillStyle = '#93c5fd';
    g.fillText(`END ${endNum} / ${maxEnds}`, 256, 40);
    g.fillStyle = '#fde047';
    g.fillText('YELLOW AI', 402, 38);

    g.font = '900 76px monospace';
    g.fillStyle = '#fecaca';
    g.fillText(String(redPts), 110, 120);
    g.fillStyle = '#64748b';
    g.fillText('-', 256, 114);
    g.fillStyle = '#fef08a';
    g.fillText(String(yelPts), 402, 120);

    tex.needsUpdate = true;
  }
  redraw(1, 4, 0, 0);
  return { tex, redraw };
}

// ==================== BUILD 3D OLYMPIC CURLING RINK & ARENA ====================

const frostIceTopMat = new THREE.MeshPhysicalMaterial({
  color: 0xe6f6ff,
  roughness: 0.14,
  metalness: 0.04,
  clearcoat: 1.0,
  clearcoatRoughness: 0.07,
  reflectivity: 0.96,
  transparent: true,
  opacity: 0.25,
  depthWrite: false,
});

const rinkWoodBoardMat = new THREE.MeshStandardMaterial({
  color: 0x8b5a3c,
  roughness: 0.56,
  metalness: 0.06,
});

const walkwayConcreteMat = new THREE.MeshStandardMaterial({
  color: 0x2a3548,
  roughness: 0.78,
  metalness: 0.08,
});

const arenaBoard = makeOlympicScoreboardCanvas();
const sceneryGroup = new THREE.Group();
scene.add(sceneryGroup);

function buildOlympicCurlingArena() {
  const sheetW = SHEET_HALF_W * 2;

  // 1) Main Sheet Sub-Ice Painted Base + Translucent Glossy Pebbled Frost Layer
  const subIceBase = new THREE.Mesh(
    new THREE.PlaneGeometry(sheetW, SHEET_LEN),
    new THREE.MeshStandardMaterial({
      map: makeSubIceSheetTexture(true),
      roughness: 0.28,
      metalness: 0.04,
    })
  );
  subIceBase.rotation.x = -Math.PI / 2;
  subIceBase.position.set(0, -0.012, -SHEET_LEN * 0.5);
  subIceBase.receiveShadow = true;
  scene.add(subIceBase);

  const frostOverlay = new THREE.Mesh(new THREE.PlaneGeometry(sheetW, SHEET_LEN), frostIceTopMat);
  frostOverlay.rotation.x = -Math.PI / 2;
  frostOverlay.position.set(0, 0.002, -SHEET_LEN * 0.5);
  frostOverlay.receiveShadow = true;
  scene.add(frostOverlay);

  // Rubber Foot Hacks at HACK_Y (2.2m)
  const hackMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.8 });
  for (const hx of [-0.14, 0.14]) {
    const hack = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.055, 0.22), hackMat);
    hack.position.set(hx, 0.025, -HACK_Y + 0.35);
    scene.add(hack);
  }

  // Adjacent Multi-Sheet Olympic Lanes (Left & Right) so arena feels grand & authentic!
  const sideIceTex = makeSubIceSheetTexture(false);
  const sideIceMat = new THREE.MeshStandardMaterial({ map: sideIceTex, roughness: 0.26, metalness: 0.05 });
  for (const offsetX of [-sheetW - 0.55, sheetW + 0.55]) {
    const adj = new THREE.Mesh(new THREE.PlaneGeometry(sheetW, SHEET_LEN), sideIceMat);
    adj.rotation.x = -Math.PI / 2;
    adj.position.set(offsetX, -0.014, -SHEET_LEN * 0.5);
    scene.add(adj);
  }

  // Outer Concrete Stadium Walkway Floor
  const walkway = new THREE.Mesh(new THREE.PlaneGeometry(46, 54), walkwayConcreteMat);
  walkway.rotation.x = -Math.PI / 2;
  walkway.position.set(0, -0.06, -16);
  walkway.receiveShadow = true;
  scene.add(walkway);

  // 2) Wooden Rink Sideboards + White Foam Dividers & Far-End Bumper Cushions!
  const capMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.32, metalness: 0.15 });
  const padBlueMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.52, metalness: 0.08 });
  const redAccentMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.1 });

  // Main sheet low wooden/foam divider curbs (X = ±(SHEET_HALF_W + 0.14))
  for (const side of [-1, 1]) {
    const divider = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, SHEET_LEN + 0.4), rinkWoodBoardMat);
    divider.position.set(side * (SHEET_HALF_W + 0.14), 0.07, -SHEET_LEN * 0.5);
    divider.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.035, SHEET_LEN + 0.44), capMat);
    cap.position.set(side * (SHEET_HALF_W + 0.14), 0.16, -SHEET_LEN * 0.5);
    scene.add(divider, cap);

    // Outer stadium tall wooden rink perimeter walls flanking the adjacent sheets
    const outerBoard = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.15, SHEET_LEN + 2), rinkWoodBoardMat);
    outerBoard.position.set(side * (SHEET_HALF_W * 3 + 0.9), 0.55, -SHEET_LEN * 0.5);
    const outerCap = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, SHEET_LEN + 2.1), capMat);
    outerCap.position.set(side * (SHEET_HALF_W * 3 + 0.9), 1.15, -SHEET_LEN * 0.5);
    scene.add(outerBoard, outerCap);
  }

  // Far-End Padded Bumper Board behind Back Line (z = -SHEET_LEN - 0.18)
  const farBoard = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.95, 0.34), rinkWoodBoardMat);
  farBoard.position.set(0, 0.45, -SHEET_LEN - 0.2);
  const farPad = new THREE.Mesh(new THREE.BoxGeometry(sheetW + 0.2, 0.32, 0.18), padBlueMat);
  farPad.position.set(0, 0.16, -SHEET_LEN - 0.04);
  const farStripe = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.12, 0.38), redAccentMat);
  farStripe.position.set(0, 0.94, -SHEET_LEN - 0.2);
  scene.add(farBoard, farPad, farStripe);

  // Far Arena Backdrop Wall + Warm Coach Lounge Glass Partition + Live Scoreboard!
  const endWallMat = new THREE.MeshStandardMaterial({ color: 0x101c30, roughness: 0.78, metalness: 0.1 });
  const farWall = new THREE.Mesh(new THREE.PlaneGeometry(34, 13), endWallMat);
  farWall.position.set(0, 6.2, -SHEET_LEN - 6.5);
  scene.add(farWall);

  // Olympic Suspended Arena Scoreboard above Far House
  const sbFrame = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 1.85, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.78, roughness: 0.28 })
  );
  sbFrame.position.set(0, 4.35, -SHEET_LEN - 0.35);
  const sbFace = new THREE.Mesh(
    new THREE.PlaneGeometry(5.32, 1.62),
    new THREE.MeshBasicMaterial({ map: arenaBoard.tex })
  );
  sbFace.position.set(0, 4.35, -SHEET_LEN - 0.2);
  scene.add(sbFrame, sbFace);

  // Olympic Arena Overhead Roof Trusses & Cool Ice-White LED Floodlight Banks
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.78, roughness: 0.3 });
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xf0f9ff });
  for (let z = -3; z >= -32; z -= 6.8) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(20, 0.26, 0.26), trussMat);
    beam.position.set(0, 7.6, z);
    scene.add(beam);
    for (const lx of [-4.6, 0, 4.6]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 0.45), trussMat);
      box.position.set(lx, 7.42, z);
      const lens = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.34), ledMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(lx, 7.34, z);
      scene.add(box, lens);
    }
  }
}

buildOlympicCurlingArena();

// ==================== SCULPTED 3D GRANITE CURLING STONES & 3D BROOM ====================

const graniteMaps = makeGraniteTextures();
const graniteMat = new THREE.MeshPhysicalMaterial({
  map: graniteMaps.map,
  bumpMap: graniteMaps.bumpMap,
  bumpScale: 0.004,
  roughness: 0.22,
  metalness: 0.12,
  clearcoat: 0.85,
  clearcoatRoughness: 0.14,
});

// Sculpted Olympic Curling Stone LatheGeometry profile (radius 0.15m, height 0.112m)
const stoneProfile = [
  new THREE.Vector2(0.0, 0.002),
  new THREE.Vector2(STONE_R * 0.62, 0.002), // running band contact ring
  new THREE.Vector2(STONE_R * 0.82, 0.012),
  new THREE.Vector2(STONE_R * 0.96, 0.032),
  new THREE.Vector2(STONE_R, 0.056),        // widest striking band equator
  new THREE.Vector2(STONE_R * 0.96, 0.080),
  new THREE.Vector2(STONE_R * 0.80, 0.102),
  new THREE.Vector2(STONE_R * 0.56, 0.112), // top shoulder
  new THREE.Vector2(0.0, 0.112),
];
const stoneBodyGeo = new THREE.LatheGeometry(stoneProfile, 32);

// Sculpted Curved Goose-Neck Olympic Handle TubeGeometry!
const handleCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 0.112, -0.02),
  new THREE.Vector3(0, 0.148, -0.012),
  new THREE.Vector3(0, 0.168, 0.025),
  new THREE.Vector3(0, 0.164, 0.095),
]);
const stoneHandleGeo = new THREE.TubeGeometry(handleCurve, 20, 0.0145, 10, false);
const stoneCollarGeo = new THREE.CylinderGeometry(STONE_R * 0.54, STONE_R * 0.60, 0.014, 24);
const stoneBoltGeo = new THREE.CylinderGeometry(0.026, 0.030, 0.018, 16);
const stoneTipGeo = new THREE.SphereGeometry(0.015, 12, 10);
const scoringHaloGeo = new THREE.RingGeometry(STONE_R * 1.12, STONE_R * 1.38, 28);
scoringHaloGeo.rotateX(-Math.PI / 2);

const redTeamMat = new THREE.MeshPhysicalMaterial({
  color: 0xdc2626,
  roughness: 0.24,
  metalness: 0.15,
  clearcoat: 0.8,
  clearcoatRoughness: 0.14,
});
const yellowTeamMat = new THREE.MeshPhysicalMaterial({
  color: 0xeab308,
  roughness: 0.24,
  metalness: 0.15,
  clearcoat: 0.8,
  clearcoatRoughness: 0.14,
});
const chromeBoltMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.18 });

function create3DCurlingStone(team) {
  const root = new THREE.Group();
  const teamMat = team === 'red' ? redTeamMat : yellowTeamMat;

  const body = new THREE.Mesh(stoneBodyGeo, graniteMat);
  body.scale.y = 1.25;
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  // Bright red or yellow inset collar ring
  const collar = new THREE.Mesh(stoneCollarGeo, teamMat);
  collar.position.y = 0.141;
  collar.castShadow = true;
  root.add(collar);

  // Center steel bolt cap
  const bolt = new THREE.Mesh(stoneBoltGeo, chromeBoltMat);
  bolt.position.set(0, 0.151, -0.016);
  root.add(bolt);

  // Curved Olympic goose-neck handle + smooth grip tip
  const handle = new THREE.Mesh(stoneHandleGeo, teamMat);
  handle.position.y = 0.028;
  handle.castShadow = true;
  const tip = new THREE.Mesh(stoneTipGeo, teamMat);
  tip.position.set(0, 0.192, 0.095);
  root.add(handle, tip);

  // Glowing scoring indicator ring on ice (visible when stone sits in scoring position!)
  const haloMat = new THREE.MeshBasicMaterial({
    color: team === 'red' ? 0xf87171 : 0xfde047,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(scoringHaloGeo, haloMat);
  halo.position.y = 0.008;
  halo.visible = false;
  root.add(halo);

  scene.add(root);
  return { root, halo, haloMat };
}

// Preview red stone resting in the hack during aim / charging
const hackPreviewStone = create3DCurlingStone('red');
hackPreviewStone.root.position.set(0, 0, -HACK_Y);
hackPreviewStone.root.visible = false;

// Animated 3D Carbon-Fiber Olympic Curling Broom!
const curlingBroom = new THREE.Group();
{
  const padMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45, metalness: 0.12 });
  const padFoamMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 });
  const shaftMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.25 });
  const gripYellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4, metalness: 0.1 });

  // Brush head pad resting flush on ice
  const padTop = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.028, 0.085), padMat);
  padTop.position.set(0, 0.024, 0);
  padTop.castShadow = true;
  const padBottom = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.016, 0.092), padFoamMat);
  padBottom.position.set(0, 0.008, 0);

  // Swivel knuckle
  const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.045, 12), chromeBoltMat);
  knuckle.position.set(0, 0.05, 0);

  // Angled carbon-fiber sweeping pole
  const polePivot = new THREE.Group();
  polePivot.position.set(0, 0.055, 0);
  polePivot.rotation.z = -0.58;
  polePivot.rotation.x = 0.22;

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 1.32, 12), shaftMat);
  pole.position.y = 0.66;
  pole.castShadow = true;
  const gripBand = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.36, 12), gripYellowMat);
  gripBand.position.y = 1.05;
  polePivot.add(pole, gripBand);

  // Ice-polish frost shimmer aura directly under broom pad
  const glowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.22, 20),
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  glowDisc.rotation.x = -Math.PI / 2;
  glowDisc.position.y = 0.006;

  curlingBroom.add(padTop, padBottom, knuckle, polePivot, glowDisc);
  curlingBroom.visible = false;
  scene.add(curlingBroom);
}

// 3D Curved Aim Preview Ribbon Dots & Active Stone Frost Trail Dots
const aimPreviewDots = [];
const aimDotGeo = new THREE.SphereGeometry(0.048, 10, 8);
const aimDotMat = new THREE.MeshBasicMaterial({
  color: 0xf87171,
  transparent: true,
  opacity: 0.72,
  depthWrite: false,
});
for (let i = 0; i < 26; i++) {
  const m = new THREE.Mesh(aimDotGeo, aimDotMat);
  m.visible = false;
  scene.add(m);
  aimPreviewDots.push(m);
}

const iceTrailMeshes = [];
const iceTrailGeo = new THREE.CircleGeometry(0.075, 12);
iceTrailGeo.rotateX(-Math.PI / 2);
for (let i = 0; i < 65; i++) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const m = new THREE.Mesh(iceTrailGeo, mat);
  m.position.y = 0.005;
  m.visible = false;
  scene.add(m);
  iceTrailMeshes.push({ mesh: m, mat });
}

// 3D Frost Shaving & Golden Granite Collision Particles
const frostGeo = new THREE.OctahedronGeometry(0.026, 0);
const particles3d = [];

function spawnIceSparks(wx, wy, count = 4, color = '#bae6fd') {
  const isCollision = color === '#fde047';
  const col = new THREE.Color(color);
  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(frostGeo, mat);
    mesh.position.set(
      wx + (Math.random() - 0.5) * 0.24,
      isCollision ? 0.07 + Math.random() * 0.06 : 0.02 + Math.random() * 0.03,
      -(wy + (isCollision ? 0 : 0.35) + (Math.random() - 0.5) * 0.2)
    );
    const sc = isCollision ? (0.85 + Math.random() * 0.9) : (0.6 + Math.random() * 0.75);
    mesh.scale.setScalar(sc);
    scene.add(mesh);
    particles3d.push({
      mesh,
      mat,
      vx: (Math.random() - 0.5) * (isCollision ? 2.4 : 1.3),
      vy: (isCollision ? 1.1 : 0.45) + Math.random() * (isCollision ? 1.8 : 0.75),
      vz: (Math.random() - 0.5) * (isCollision ? 2.4 : 1.0),
      life: 0.35 + Math.random() * 0.28,
      maxLife: 0.63,
      sc,
    });
    if (particles3d.length > 120) {
      const old = particles3d.shift();
      scene.remove(old.mesh);
      old.mat.dispose();
    }
  }
}

// ==================== OPEN-SOURCE 3D MODEL NORMALIZER & STAGED LOADER ====================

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

function populateStadiumProps() {
  while (sceneryGroup.children.length > 0) sceneryGroup.remove(sceneryGroup.children[0]);

  // Raised Heated Spectator / Coach Viewing Deck behind Far Bumper Board
  const deckMesh = new THREE.Mesh(
    new THREE.BoxGeometry(16.4, 0.65, 3.2),
    walkwayConcreteMat
  );
  deckMesh.position.set(0, 0.325, -SHEET_LEN - 2.0);
  sceneryGroup.add(deckMesh);

  if (propBank.table) {
    for (const tx of [-2.45, 2.45]) {
      const tbl = fitModel(propBank.table, 1.45, { groundBottom: true, rotY: 0, castShadow: false });
      tbl.position.set(tx, 0.65, -SHEET_LEN - 1.35);
      sceneryGroup.add(tbl);
      if (propBank.bottle) {
        tbl.updateMatrixWorld(true);
        const topY = new THREE.Box3().setFromObject(tbl).max.y - 0.004;
        const b = fitModel(propBank.bottle, 0.25, { groundBottom: true, castShadow: false });
        b.position.set(tx + 0.22, topY, -SHEET_LEN - 1.35);
        sceneryGroup.add(b);
      }
    }
  }
  if (propBank.chair) {
    for (const cx of [-3.4, -1.6, 1.6, 3.4]) {
      const ch = fitModel(propBank.chair, 0.94, { groundBottom: true, rotY: 0, castShadow: false });
      ch.position.set(cx, 0.65, -SHEET_LEN - 1.95);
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

  // Fire Winter/Ice HDRI in background so 1.6MB HDR never blocks Stage 1 ice PBR or Stage 2 props!
  new HDRLoader()
    .setCrossOrigin('anonymous')
    .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/snowy_park_01_1k.hdr`)
    .then((hdrTex) => {
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = pmrem.fromEquirectangular(hdrTex).texture;
      scene.environmentIntensity = 0.96;
      scene.background = hdrTex;
      scene.backgroundBlurriness = 0.12;
      scene.backgroundIntensity = 0.34;
      window.__arenaAssets.hdri = true;
    })
    .catch(() => {});

  // Stage 1: Poly Haven snow_02 pebbled frost normal/diffuse maps (with 3.8s safety race so loading pill & Stage 2 never stall!)
  const stage1P = Promise.all([
    loadTex(`${PH_CDN}/Textures/jpg/1k/snow_02/snow_02_diff_1k.jpg`, 4, 24, true).then((t) => {
      if (t) { frostIceTopMat.map = t; frostIceTopMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/snow_02/snow_02_nor_gl_1k.jpg`, 4, 24, false).then((t) => {
      if (t) { frostIceTopMat.normalMap = t; frostIceTopMat.normalScale.set(0.32, 0.32); frostIceTopMat.needsUpdate = true; }
    }),
  ]);
  await Promise.race([stage1P, new Promise((r) => setTimeout(r, 3800))]);

  window.__arenaAssets.stage1 = true;
  if (loadingPill) loadingPill.hidden = true;

  // Stage 2: Wooden Rink Boards, Concrete Walkway & Coach Lounge 3D Props
  await Promise.all([
    stage1P,
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_plank_wall/wood_plank_wall_diff_1k.jpg`, 10, 1, true).then((t) => {
      if (t) { rinkWoodBoardMat.map = t; rinkWoodBoardMat.color.setHex(0xdcbda3); rinkWoodBoardMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/wood_plank_wall/wood_plank_wall_nor_gl_1k.jpg`, 10, 1, false).then((t) => {
      if (t) { rinkWoodBoardMat.normalMap = t; rinkWoodBoardMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/hangar_concrete_floor/hangar_concrete_floor_diff_1k.jpg`, 8, 8, true).then((t) => {
      if (t) { walkwayConcreteMat.map = t; walkwayConcreteMat.color.setHex(0x64748b); walkwayConcreteMat.needsUpdate = true; }
    }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/WoodenChair_01/WoodenChair_01_1k.gltf`).then((s) => {
      propBank.chair = s; populateStadiumProps();
    }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/WoodenTable_01/WoodenTable_01_1k.gltf`).then((s) => {
      propBank.table = s; populateStadiumProps();
    }),
    loadGltf(`${PMNDRS_CDN}/bottle/model.gltf`).then((s) => {
      propBank.bottle = s; populateStadiumProps();
    }),
  ]);
  window.__arenaAssets.stage2 = true;
}
loadOpenSourceAssets();

// ==================== GAME STATE & VOICESTICK SHELL (100% PRESERVED!) ====================

const state = {
  active: false,
  end: 1,
  maxEnds: 4,
  scoreRed: 0,
  scoreYellow: 0,
  hammer: 'red',
  turn: 'red',
  redThrown: 0,
  yellowThrown: 0,
  stonesPerEnd: 4,
  phase: 'aim', // 'aim' | 'charging' | 'sliding' | 'ai_think' | 'end_wait' | 'match_over'
  aiTimer: 0,
  settleTimer: 0,

  stones: [],
  activeStone: null,

  aimAngle: 0,
  curlDir: -1,
  power: 0.65,
  powerDir: 1,
  sweepEnergy: 0,
  broomPhase: 0,
  sweepSoundAccum: 0,

  imuActive: false,
  imuPrimaryDown: false,
  imuPeakPush: 0,
  imuRoll: 0,
  imuPrevShakeSign: 0,
  imuLastShakeAt: 0,

  keys: { left: false, right: false },
  lastMouseX: null,
  lastMouseDir: 0,

  trails: [],
  camPos: new THREE.Vector3(0, 2.75, 2.5),
  camTarget: new THREE.Vector3(0, 0.1, -18),
  camShake: 0,
  t: 0,
};

const shell = new VoiceStickGameShell({
  title: '3D 体感冰壶大师',
  subtitle: 'OLYMPIC ICE CURLING 3D',
  roles: ['racket'],
  accent: '#60a5fa',
  controlsHint: 'VoiceStick: Roll瞄准 · 按住语音键前推松开出手(扭腕加旋) · 左右高频狂摇擦冰 | 键鼠: A/D瞄准 · Q/E旋球 · 空格蓄力/狂按擦冰',
  onSample: (sample, role, tracker) => {
    state.imuActive = true;
    state.imuRoll = tracker.roll;
    if (!state.active || !endOverlay.hidden) return;

    if (state.turn === 'red' && (state.phase === 'aim' || state.phase === 'charging')) {
      if (state.phase === 'aim' || tracker.gyroMag < 50) {
        const targetAim = Math.max(-0.145, Math.min(0.145, tracker.roll * 0.16));
        state.aimAngle += (targetAim - state.aimAngle) * (state.phase === 'charging' ? 0.08 : 0.2);
      }

      if (state.phase === 'charging' && state.imuPrimaryDown) {
        const pushImpulse = Math.max(-tracker.linAccel[2] * 1.15, tracker.linMag * 0.85, tracker.gyroMag / 240);
        if (pushImpulse > state.imuPeakPush) state.imuPeakPush = pushImpulse;
        state.power = Math.max(0.38, Math.min(0.95, 0.42 + state.imuPeakPush * 0.32));
      }
    }

    if (state.phase === 'sliding' && state.activeStone && state.activeStone.team === 'red') {
      const lateralRate = Math.abs(tracker.gyro[1]) > Math.abs(tracker.gyro[2]) ? tracker.gyro[1] : tracker.gyro[2];
      const latAccel = tracker.linAccel[0];
      const shakeVal = Math.abs(lateralRate) > 85 ? lateralRate : (Math.abs(latAccel) > 0.35 ? latAccel * 260 : 0);
      if (Math.abs(shakeVal) > 80) {
        const sign = shakeVal > 0 ? 1 : -1;
        const now = performance.now();
        if (sign !== state.imuPrevShakeSign && now - state.imuLastShakeAt < 340) {
          boostSweep(0.42);
        } else {
          boostSweep(0.12);
        }
        state.imuPrevShakeSign = sign;
        state.imuLastShakeAt = now;
      }
    }
  },
  onButton: ({ button, action }) => {
    if (!state.active || !endOverlay.hidden) return;
    if (button === 'primary') {
      if (action === 'down') {
        state.imuPrimaryDown = true;
        if (state.turn === 'red' && state.phase === 'aim') {
          state.phase = 'charging';
          state.imuPeakPush = 0;
          state.power = 0.42;
          showBanner('前推手柄并松开语音键出手！（扭转手腕决定左/右旋）');
          shell.sfx.tone({ freq: 340, duration: 0.08, gain: 0.08 });
        } else if (state.phase === 'sliding' && state.activeStone?.team === 'red') {
          boostSweep(0.32);
        }
      } else if (action === 'up') {
        state.imuPrimaryDown = false;
        if (state.turn === 'red' && state.phase === 'charging') {
          if (Math.abs(state.imuRoll) > 0.18) {
            setCurlDir(state.imuRoll > 0 ? 1 : -1);
          }
          launchStone('red', state.aimAngle, state.power, state.curlDir);
        }
      }
    } else if (button === 'secondary' && action === 'down') {
      setCurlDir(-state.curlDir);
    }
  },
});

function showBanner(text, cls = '') {
  curlBanner.textContent = text;
  curlBanner.className = 'curl-banner' + (cls ? ' ' + cls : '');
  curlBanner.hidden = false;
}

function setCurlDir(dir) {
  state.curlDir = dir >= 0 ? 1 : -1;
  btnSpinCCW.classList.toggle('active', state.curlDir < 0);
  btnSpinCW.classList.toggle('active', state.curlDir > 0);
  shell.sfx.tone({ freq: state.curlDir > 0 ? 520 : 440, duration: 0.07, gain: 0.07 });
}

function boostSweep(amount) {
  state.sweepEnergy = Math.min(1, state.sweepEnergy + amount);
}

function renderStonePips() {
  stonesRedEl.innerHTML = '';
  stonesYellowEl.innerHTML = '';
  for (let i = 0; i < state.stonesPerEnd; i++) {
    const r = document.createElement('span');
    r.className = 'stone-pip red' + (i < state.redThrown ? ' used' : '');
    stonesRedEl.appendChild(r);
    const y = document.createElement('span');
    y.className = 'stone-pip yellow' + (i < state.yellowThrown ? ' used' : '');
    stonesYellowEl.appendChild(y);
  }
}

function updateHud() {
  hudEnd.textContent = String(state.end);
  scoreRedEl.textContent = String(state.scoreRed);
  scoreYellowEl.textContent = String(state.scoreYellow);
  renderStonePips();
  arenaBoard.redraw(state.end, state.maxEnds, state.scoreRed, state.scoreYellow);
}

function clearStoneMeshes() {
  for (const s of state.stones) {
    if (s.visual) {
      scene.remove(s.visual.root);
      s.visual.haloMat.dispose();
      s.visual = null;
    }
  }
}

function launchStone(team, angle, power, curlDir) {
  const speed = 4.65 + power * 4.45;
  const visual = create3DCurlingStone(team);
  visual.root.position.set(0, 0, -HACK_Y);

  const stone = {
    id: Math.random().toString(36).slice(2),
    team,
    x: 0,
    y: HACK_Y,
    vx: Math.sin(angle) * speed,
    vy: Math.cos(angle) * speed,
    spin: curlDir * (1.8 + power * 1.1),
    rot: 0,
    alive: true,
    crossedHog: false,
    visual,
  };
  state.stones.push(stone);
  state.activeStone = stone;
  if (team === 'red') state.redThrown++;
  else state.yellowThrown++;
  state.phase = 'sliding';
  state.sweepEnergy = 0;
  state.settleTimer = 0;
  state.trails = [];
  updateHud();
  shell.sfx.whoosh(0.75 + power * 0.55);

  if (team === 'red') {
    showBanner('🧹 滑行中！高频左右狂摇手柄 / 连按空格擦冰加速！', 'sweep');
  } else {
    showBanner('🤖 黄队 AI 投壶滑行中…');
  }
}

function chooseAIShot() {
  const inHouse = state.stones
    .filter((s) => s.alive && Math.hypot(s.x, s.y - TEE_Y) <= HOUSE_R12 + STONE_R)
    .sort((a, b) => Math.hypot(a.x, a.y - TEE_Y) - Math.hypot(b.x, b.y - TEE_Y));

  let targetX = (Math.random() - 0.5) * 0.45;
  let targetY = TEE_Y + (Math.random() - 0.5) * 0.55;
  let power = 0.61 + (Math.random() - 0.5) * 0.08;
  let curlDir = Math.random() < 0.5 ? -1 : 1;

  if (inHouse.length > 0 && inHouse[0].team === 'red' && Math.hypot(inHouse[0].x, inHouse[0].y - TEE_Y) < 0.95 && Math.random() < 0.58) {
    targetX = inHouse[0].x;
    targetY = inHouse[0].y;
    power = 0.88 + Math.random() * 0.1;
    curlDir = targetX >= 0 ? -1 : 1;
  } else {
    curlDir = targetX >= 0 ? 1 : -1;
    const dist = targetY - HACK_Y;
    const desiredV = Math.sqrt(2 * 1.03 * dist);
    power = Math.max(0.35, Math.min(0.95, (desiredV - 4.65) / 4.45 + (Math.random() - 0.5) * 0.04));
  }

  const curlComp = -curlDir * (power > 0.8 ? 0.16 : 0.44);
  const dx = targetX + curlComp;
  const dy = targetY - HACK_Y;
  const angle = Math.max(-0.135, Math.min(0.135, Math.atan2(dx, dy) + (Math.random() - 0.5) * 0.012));

  launchStone('yellow', angle, power, curlDir);
}

function advanceTurn() {
  if (state.redThrown >= state.stonesPerEnd && state.yellowThrown >= state.stonesPerEnd) {
    scoreEnd();
    return;
  }
  state.turn = state.turn === 'red' ? 'yellow' : 'red';
  state.activeStone = null;
  if (state.turn === 'red') {
    state.phase = 'aim';
    state.power = 0.58;
    state.powerDir = 1;
    showBanner('🎯 轮到你（红队）！瞄准后按住语音键/空格投壶');
  } else {
    state.phase = 'ai_think';
    state.aiTimer = 0.95;
    showBanner('🤖 轮到黄队 AI 战术思考中…');
  }
}

function computeLiveHouseScoring() {
  const inHouse = state.stones
    .filter((s) => s.alive && Math.hypot(s.x, s.y - TEE_Y) <= HOUSE_R12 + STONE_R)
    .map((s) => ({ stone: s, dist: Math.hypot(s.x, s.y - TEE_Y) }))
    .sort((a, b) => a.dist - b.dist);

  if (inHouse.length === 0) return { team: null, points: 0, scoringIds: new Set(), closestDist: null };
  const winTeam = inHouse[0].stone.team;
  let pts = 0;
  const scoringIds = new Set();
  for (const item of inHouse) {
    if (item.stone.team === winTeam) {
      pts++;
      scoringIds.add(item.stone.id);
    } else {
      break;
    }
  }
  return { team: winTeam, points: pts, scoringIds, closestDist: inHouse[0].dist };
}

function scoreEnd() {
  state.phase = 'end_wait';
  const res = computeLiveHouseScoring();
  if (res.team === 'red') state.scoreRed += res.points;
  else if (res.team === 'yellow') state.scoreYellow += res.points;
  updateHud();

  const isFinal = state.end >= state.maxEnds;
  if (res.team === 'red') {
    state.hammer = 'yellow';
    shell.sfx.fanfare();
    endDesc.textContent = `红队最接近圆心，本局斩获 +${res.points} 分！`;
  } else if (res.team === 'yellow') {
    state.hammer = 'red';
    shell.sfx.fail();
    endDesc.textContent = `黄队占领圆心，本局得 +${res.points} 分。下局你拥有后手优势！`;
  } else {
    endDesc.textContent = '本局大本营内无冰壶，双方均得 0 分！';
  }

  escRed.textContent = String(state.scoreRed);
  escYellow.textContent = String(state.scoreYellow);

  if (isFinal) {
    state.phase = 'match_over';
    endKicker.textContent = '4-END MATCH COMPLETE';
    if (state.scoreRed > state.scoreYellow) {
      endTitle.textContent = '🏆 恭喜！红队赢得冰壶大师赛！';
      shell.sfx.fanfare();
    } else if (state.scoreRed < state.scoreYellow) {
      endTitle.textContent = '❄️ 黄队险胜，再来一局雪耻！';
    } else {
      endTitle.textContent = '🤝 势均力敌！双方战成平局！';
    }
    btnNextEnd.textContent = '再来一场 4 局对决 🥌';
  } else {
    endKicker.textContent = `END ${state.end} / ${state.maxEnds}`;
    endTitle.textContent = `第 ${state.end} 局结算`;
    btnNextEnd.textContent = `进入第 ${state.end + 1} 局 🥌`;
  }
  endOverlay.hidden = false;
}

function startEnd(endNum) {
  clearStoneMeshes();
  state.end = endNum;
  state.stones = [];
  state.activeStone = null;
  state.redThrown = 0;
  state.yellowThrown = 0;
  state.trails = [];
  state.turn = state.hammer === 'red' ? 'yellow' : 'red';
  updateHud();
  endOverlay.hidden = true;

  if (state.turn === 'red') {
    state.phase = 'aim';
    showBanner(`第 ${state.end} 局开始！你先手投第一壶`);
  } else {
    state.phase = 'ai_think';
    state.aiTimer = 0.85;
    showBanner(`第 ${state.end} 局开始！你拥有后手优势，AI 先投`);
  }
}

function startMatch() {
  shell.sfx.ensure();
  state.active = true;
  state.scoreRed = 0;
  state.scoreYellow = 0;
  state.hammer = 'red';
  hudScore.hidden = false;
  startOverlay.hidden = true;
  startEnd(1);
}

btnStart.addEventListener('click', startMatch);
btnNextEnd.addEventListener('click', () => {
  if (state.phase === 'match_over') startMatch();
  else startEnd(state.end + 1);
});
btnSpinCCW.addEventListener('click', () => setCurlDir(-1));
btnSpinCW.addEventListener('click', () => setCurlDir(1));

// Keyboard & mouse fallback (100% preserved!)
window.addEventListener('keydown', (e) => {
  if (!state.active || !endOverlay.hidden) return;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = true;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = true;
  if (e.code === 'KeyQ') setCurlDir(-1);
  if (e.code === 'KeyE') setCurlDir(1);
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) {
      if (state.turn === 'red' && state.phase === 'aim') {
        state.phase = 'charging';
        state.power = 0.25;
        state.powerDir = 1;
        showBanner('松开空格出手！（约 62% 精准落入圆心）');
      } else if (state.phase === 'sliding' && state.activeStone?.team === 'red') {
        boostSweep(0.36);
      }
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = false;
  if (e.code === 'Space') {
    if (state.active && state.turn === 'red' && state.phase === 'charging' && !state.imuPrimaryDown) {
      launchStone('red', state.aimAngle, state.power, state.curlDir);
    }
  }
});

glCanvas.addEventListener('pointerdown', () => {
  if (!state.active || !endOverlay.hidden) return;
  shell.sfx.ensure();
  if (state.turn === 'red' && state.phase === 'aim') {
    state.phase = 'charging';
    state.power = 0.25;
    state.powerDir = 1;
    showBanner('松开鼠标出手！');
  } else if (state.phase === 'sliding' && state.activeStone?.team === 'red') {
    boostSweep(0.36);
  }
});

window.addEventListener('pointerup', () => {
  if (state.active && state.turn === 'red' && state.phase === 'charging' && !state.imuPrimaryDown) {
    launchStone('red', state.aimAngle, state.power, state.curlDir);
  }
});

window.addEventListener('pointermove', (e) => {
  if (!state.active || !endOverlay.hidden) return;
  if (state.turn === 'red' && state.phase === 'aim' && !state.imuActive) {
    const norm = (e.clientX - W * 0.5) / (W * 0.35);
    state.aimAngle = Math.max(-0.145, Math.min(0.145, norm * 0.145));
  }
  if (state.phase === 'sliding' && state.activeStone?.team === 'red') {
    if (state.lastMouseX !== null) {
      const dx = e.clientX - state.lastMouseX;
      if (Math.abs(dx) > 10) {
        const dir = dx > 0 ? 1 : -1;
        if (dir !== state.lastMouseDir) {
          boostSweep(0.32);
          state.lastMouseDir = dir;
        } else {
          boostSweep(0.06);
        }
      }
    }
    state.lastMouseX = e.clientX;
  }
});

// ==================== PHYSICS & 3D SYNCHRONIZATION ====================

function updatePhysics(dt) {
  let anyMoving = false;

  for (const s of state.stones) {
    if (!s.alive) continue;
    const speed = Math.hypot(s.vx, s.vy);
    if (speed > 0.025) {
      anyMoving = true;

      const isSwept = s === state.activeStone && s.team === 'red' && state.sweepEnergy > 0.05;
      const sweepFactor = isSwept ? state.sweepEnergy : 0;
      const friction = 1.03 * (1 - sweepFactor * 0.42);

      const curlAccel = s.spin * (0.046 + 0.055 / (speed + 0.55)) * (1 - sweepFactor * 0.45);
      const nx = s.vx / speed;
      const ny = s.vy / speed;
      s.vx += ny * curlAccel * dt;
      s.vy += -nx * curlAccel * dt;

      const newSpeed = Math.max(0, speed - friction * dt);
      const ratio = speed > 0 ? newSpeed / speed : 0;
      s.vx *= ratio;
      s.vy *= ratio;

      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.rot += s.spin * dt * 1.3;

      if (s.y >= FAR_HOG_Y) s.crossedHog = true;

      if (s === state.activeStone) {
        state.trails.push({ x: s.x, y: s.y, alpha: 0.72 });
        if (state.trails.length > 65) state.trails.shift();
        if (isSwept) {
          state.broomPhase += dt * (16 + sweepFactor * 22);
          spawnIceSparks(s.x, s.y, 2, '#e0f2fe');
          state.sweepSoundAccum += dt * (4 + sweepFactor * 8);
          if (state.sweepSoundAccum >= 1) {
            state.sweepSoundAccum = 0;
            shell.sfx.noise({ duration: 0.07, filterFreq: 2400 + sweepFactor * 1200, q: 2.2, gain: 0.08 });
          }
        }
      }

      if (Math.abs(s.x) > SHEET_HALF_W - STONE_R * 0.4 || s.y > BACK_Y + STONE_R) {
        s.alive = false;
        s.vx = 0;
        s.vy = 0;
        shell.sfx.tone({ freq: 180, endFreq: 90, duration: 0.14, gain: 0.09 });
      }
    } else {
      s.vx = 0;
      s.vy = 0;
    }
  }

  // Elastic stone-to-stone collisions
  for (let i = 0; i < state.stones.length; i++) {
    const a = state.stones[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < state.stones.length; j++) {
      const b = state.stones[j];
      if (!b.alive) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = STONE_R * 2;
      if (dist > 0.0001 && dist < minDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = (minDist - dist) * 0.505;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal < 0) {
          const restitution = 0.92;
          const jImp = -(1 + restitution) * velAlongNormal * 0.5;
          a.vx -= jImp * nx;
          a.vy -= jImp * ny;
          b.vx += jImp * nx;
          b.vy += jImp * ny;

          const impactPower = Math.min(1, Math.abs(velAlongNormal) / 5);
          state.camShake = Math.max(state.camShake, 0.06 + impactPower * 0.1);
          shell.sfx.hit(0.45 + impactPower * 0.55);
          shell.sfx.tone({ freq: 880 + impactPower * 420, endFreq: 520, duration: 0.09, type: 'triangle', gain: 0.14 });
          spawnIceSparks((a.x + b.x) / 2, (a.y + b.y) / 2, 12, '#fde047');
        }
      }
    }
  }

  if (!anyMoving) {
    if (state.activeStone && state.activeStone.alive && !state.activeStone.crossedHog) {
      state.activeStone.alive = false;
      showBanner('⚠️ 未过前掷线（Hog Line）！该冰壶出局');
      shell.sfx.fail();
    }
    state.settleTimer += dt;
    if (state.settleTimer >= 0.55) {
      advanceTurn();
    }
  }
}

function update(dt) {
  state.t += dt;
  state.sweepEnergy = Math.max(0, state.sweepEnergy - dt * 0.95);
  state.camShake = Math.max(0, state.camShake - dt * 0.65);

  for (const tr of state.trails) tr.alpha = Math.max(0, tr.alpha - dt * 0.35);

  // Step 3D frost & collision particles
  for (let i = particles3d.length - 1; i >= 0; i--) {
    const p = particles3d[i];
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.vy -= 4.2 * dt;
    p.mesh.rotation.x += dt * 7;
    p.mesh.rotation.y += dt * 5;
    p.life -= dt;
    const a = Math.max(0, p.life / p.maxLife);
    p.mat.opacity = a * 0.9;
    p.mesh.scale.setScalar(p.sc * (0.35 + a * 0.75));
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mat.dispose();
      particles3d.splice(i, 1);
    }
  }

  if (state.active && endOverlay.hidden) {
    if (state.turn === 'red' && state.phase === 'aim') {
      const dir = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
      if (dir !== 0) {
        state.aimAngle = Math.max(-0.145, Math.min(0.145, state.aimAngle + dir * dt * 0.24));
      }
    } else if (state.turn === 'red' && state.phase === 'charging') {
      if (!state.imuPrimaryDown) {
        state.power += state.powerDir * dt * 0.9;
        if (state.power >= 1) { state.power = 1; state.powerDir = -1; }
        else if (state.power <= 0.22) { state.power = 0.22; state.powerDir = 1; }
      }
    } else if (state.phase === 'ai_think') {
      state.aiTimer -= dt;
      if (state.aiTimer <= 0) {
        chooseAIShot();
      }
    } else if (state.phase === 'sliding') {
      updatePhysics(dt);
    }
  }

  sync3DScene(dt);
}

function sync3DScene(dt) {
  const liveScore = computeLiveHouseScoring();

  // 1) Sync all thrown 3D granite stones
  for (const s of state.stones) {
    if (!s.visual) continue;
    s.visual.root.visible = s.alive;
    if (!s.alive) continue;
    s.visual.root.position.set(s.x, 0, -s.y);
    s.visual.root.rotation.y = -s.rot;
    const isScorer = liveScore.scoringIds.has(s.id);
    s.visual.halo.visible = isScorer;
    if (isScorer) {
      s.visual.halo.scale.setScalar(1.0 + Math.sin(state.t * 6) * 0.08);
    }
  }

  // 2) Hack preview stone & curved 3D trajectory ribbon during aim/charging
  const showAim = state.active && state.turn === 'red' && (state.phase === 'aim' || state.phase === 'charging');
  hackPreviewStone.root.visible = showAim;
  if (showAim) {
    hackPreviewStone.root.position.set(0, 0, -HACK_Y);
    hackPreviewStone.root.rotation.y = -state.t * state.curlDir * 1.5;

    const previewDist = 9 + state.power * 20;
    const ctrlX = Math.sin(state.aimAngle) * previewDist * 0.55;
    const ctrlY = HACK_Y + Math.cos(state.aimAngle) * previewDist * 0.55;
    const endX = Math.sin(state.aimAngle) * previewDist + state.curlDir * 0.42;
    const endY = Math.min(BACK_Y, HACK_Y + Math.cos(state.aimAngle) * previewDist);

    const inSweet = state.phase === 'charging' && state.power >= 0.54 && state.power <= 0.68;
    aimDotMat.color.setHex(inSweet ? 0x34f5a8 : 0xf87171);

    for (let i = 0; i < aimPreviewDots.length; i++) {
      const t = (i + 1) / (aimPreviewDots.length + 1);
      const omt = 1 - t;
      const wx = 2 * omt * t * ctrlX + t * t * endX;
      const wy = omt * omt * HACK_Y + 2 * omt * t * ctrlY + t * t * endY;
      const dot = aimPreviewDots[i];
      dot.visible = true;
      dot.position.set(wx, 0.04, -wy);
      dot.scale.setScalar(0.85 + Math.sin(state.t * 5 - i * 0.4) * 0.2);
    }
  } else {
    for (const dot of aimPreviewDots) dot.visible = false;
  }

  // 3) Glowing frost trail behind active sliding stone
  for (let i = 0; i < iceTrailMeshes.length; i++) {
    const slot = iceTrailMeshes[i];
    if (i < state.trails.length) {
      const tr = state.trails[i];
      slot.mesh.visible = tr.alpha > 0.02;
      slot.mesh.position.set(tr.x, 0.006, -tr.y);
      slot.mat.opacity = tr.alpha * 0.36;
    } else {
      slot.mesh.visible = false;
    }
  }

  // 4) Animated 3D Curling Broom sweeping ahead of sliding red stone!
  const showBroom = state.phase === 'sliding' && state.activeStone && state.activeStone.alive && state.activeStone.team === 'red' && state.sweepEnergy > 0.08;
  curlingBroom.visible = showBroom;
  if (showBroom) {
    const sway = Math.sin(state.broomPhase) * 0.24;
    curlingBroom.position.set(state.activeStone.x + sway, 0, -(state.activeStone.y + 0.56));
    curlingBroom.rotation.y = Math.cos(state.broomPhase) * 0.18;
  }

  // 5) Cinematic Olympic Broadcast Camera Framing!
  const desiredPos = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();

  if (!state.active) {
    // Menu showcase: sweeping low-angle orbit over the Olympic House & glowing frost sheet
    const ang = Math.sin(state.t * 0.3) * 0.55;
    desiredPos.set(Math.sin(ang) * 4.2, 3.25, -TEE_Y + 7.2);
    desiredLook.set(0, 0.05, -TEE_Y);
  } else if (state.phase === 'aim' || state.phase === 'charging') {
    desiredPos.set(state.aimAngle * 2.2, 2.25, -HACK_Y + 3.45);
    desiredLook.set(state.aimAngle * 8.5, 0.08, -TEE_Y + 3.5);
  } else if (state.phase === 'sliding' && state.activeStone) {
    const sy = state.activeStone.y;
    // Continuous clamped follow-camera centered heroically on the granite stone & animated 3D broom (54%-58% down screen, well above HUD!)
    const houseBlend = Math.min(1, Math.max(0, (sy - 19.0) / 8.0));
    const camZ = Math.max(-23.2, -sy + 4.3);
    const camY = 1.65 + houseBlend * 0.85;
    const camX = state.activeStone.x * (0.35 - houseBlend * 0.1) + 0.62;
    const lookZ = -(sy + 0.85) * (1 - houseBlend) + (-TEE_Y + 0.2) * houseBlend;
    const lookX = state.activeStone.x * (0.6 * (1 - houseBlend));
    desiredPos.set(camX, camY, camZ);
    desiredLook.set(lookX, 0.12, lookZ);
  } else {
    // AI think / End settle: elevated broadcast view of Olympic House
    desiredPos.set(0.45, 2.55, -23.0);
    desiredLook.set(0, 0.1, -TEE_Y + 0.2);
  }

  const lerpRate = Math.min(1, dt * (state.phase === 'sliding' ? 11.0 : 4.8));
  state.camPos.lerp(desiredPos, lerpRate);
  state.camTarget.lerp(desiredLook, lerpRate);

  const sx = state.camShake > 0.002 ? (Math.random() - 0.5) * state.camShake : 0;
  const sy = state.camShake > 0.002 ? (Math.random() - 0.5) * state.camShake : 0;
  camera.position.set(state.camPos.x + sx, state.camPos.y + sy, state.camPos.z);
  camera.lookAt(state.camTarget);
}

// ==================== 2D TRANSPARENT HUD (HOUSE ZOOM TACTICAL RADAR & POWER/SWEEP METER) ====================

function drawTacticalHouseZoom(liveScore) {
  if (!state.active || W < 820) return;

  const boxSize = Math.min(248, W * 0.24, H * 0.39);
  const bx = W - boxSize - 18;
  const by = 68;
  const zScale = (boxSize * 0.43) / HOUSE_R12;
  const zcx = bx + boxSize / 2;
  const zcy = by + boxSize / 2 + 10;

  hctx.save();
  hctx.fillStyle = 'rgba(11, 21, 36, 0.88)';
  hctx.strokeStyle = 'rgba(96, 165, 250, 0.45)';
  hctx.lineWidth = 1.5;
  hctx.beginPath();
  hctx.roundRect(bx, by, boxSize, boxSize + 36, 16);
  hctx.fill();
  hctx.stroke();

  hctx.fillStyle = '#93c5fd';
  hctx.font = '800 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  hctx.textAlign = 'left';
  hctx.fillText('🔍 大本营特写 (HOUSE ZOOM)', bx + 14, by + 22);

  hctx.save();
  hctx.beginPath();
  hctx.roundRect(bx + 10, by + 32, boxSize - 20, boxSize - 12, 12);
  hctx.clip();
  hctx.fillStyle = '#e8f4fc';
  hctx.fillRect(bx + 10, by + 32, boxSize - 20, boxSize - 12);

  // Crisp radar house rings
  for (const [r, col] of [
    [HOUSE_R12, '#2563eb'],
    [HOUSE_R8, '#f8fafc'],
    [HOUSE_R4, '#dc2626'],
    [0.17, '#ffffff'],
  ]) {
    hctx.fillStyle = col;
    hctx.beginPath();
    hctx.arc(zcx, zcy, r * zScale, 0, Math.PI * 2);
    hctx.fill();
  }

  hctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
  hctx.lineWidth = 1;
  hctx.beginPath();
  hctx.moveTo(zcx - boxSize, zcy);
  hctx.lineTo(zcx + boxSize, zcy);
  hctx.moveTo(zcx, zcy - boxSize);
  hctx.lineTo(zcx, zcy + boxSize);
  hctx.stroke();

  for (const s of state.stones) {
    if (!s.alive) continue;
    const sx = zcx + s.x * zScale;
    const sy = zcy - (s.y - TEE_Y) * zScale;
    if (sy > by + 16 && sy < by + boxSize + 36) {
      const rPx = STONE_R * zScale;
      if (liveScore.scoringIds.has(s.id)) {
        hctx.strokeStyle = s.team === 'red' ? '#f87171' : '#fde047';
        hctx.lineWidth = 2.4;
        hctx.beginPath();
        hctx.arc(sx, sy, rPx + 4, 0, Math.PI * 2);
        hctx.stroke();
      }
      hctx.fillStyle = '#475569';
      hctx.beginPath();
      hctx.arc(sx, sy, rPx, 0, Math.PI * 2);
      hctx.fill();
      hctx.fillStyle = s.team === 'red' ? '#ef4444' : '#facc15';
      hctx.beginPath();
      hctx.arc(sx, sy, rPx * 0.68, 0, Math.PI * 2);
      hctx.fill();
    }
  }
  hctx.restore();

  hctx.font = '700 11.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  hctx.textAlign = 'center';
  if (liveScore.team) {
    hctx.fillStyle = liveScore.team === 'red' ? '#f87171' : '#fde047';
    hctx.fillText(
      `领先：${liveScore.team === 'red' ? '红队' : '黄队'} +${liveScore.points}分 (${(liveScore.closestDist * 100).toFixed(0)}cm)`,
      zcx,
      by + boxSize + 28
    );
  } else {
    hctx.fillStyle = '#94a3b8';
    hctx.fillText('大本营暂空 · 进圈即计分', zcx, by + boxSize + 28);
  }
  hctx.restore();
}

function renderHudOverlay() {
  hctx.clearRect(0, 0, W, H);
  if (!state.active) return;

  const liveScore = computeLiveHouseScoring();
  drawTacticalHouseZoom(liveScore);

  // Power Gauge & Sweep Meter at Bottom Center
  if (state.turn === 'red' && (state.phase === 'aim' || state.phase === 'charging')) {
    const gw = 290;
    const gx = W * 0.5 - gw / 2;
    const gy = H - 92;
    hctx.save();
    hctx.fillStyle = 'rgba(10, 18, 32, 0.86)';
    hctx.strokeStyle = 'rgba(96, 165, 250, 0.55)';
    hctx.lineWidth = 1.5;
    hctx.beginPath();
    hctx.roundRect(gx - 14, gy - 28, gw + 28, 58, 12);
    hctx.fill();
    hctx.stroke();

    hctx.fillStyle = '#e0f2fe';
    hctx.font = '700 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    hctx.textAlign = 'center';
    hctx.fillText(
      state.phase === 'charging'
        ? `推壶力度：${Math.round(state.power * 100)}%（绿色区精准入营 · 红色区强力撞击）`
        : `瞄准偏角 ${Math.round(state.aimAngle * 57.3)}° · ${state.curlDir < 0 ? '↺左旋' : '↻右旋'} · 按住语音键/空格蓄力`,
      gx + gw / 2,
      gy - 10
    );

    hctx.fillStyle = 'rgba(255,255,255,0.12)';
    hctx.beginPath();
    hctx.roundRect(gx, gy, gw, 16, 8);
    hctx.fill();

    // Sweet draw zone marker (54%..68%)
    hctx.fillStyle = 'rgba(52, 245, 168, 0.42)';
    hctx.fillRect(gx + gw * 0.54, gy, gw * 0.14, 16);

    const pGrad = hctx.createLinearGradient(gx, 0, gx + gw, 0);
    pGrad.addColorStop(0, '#38bdf8');
    pGrad.addColorStop(0.62, '#34f5a8');
    pGrad.addColorStop(1, '#f87171');
    hctx.fillStyle = pGrad;
    hctx.beginPath();
    hctx.roundRect(gx, gy, gw * state.power, 16, 8);
    hctx.fill();
    hctx.restore();
  } else if (state.phase === 'sliding' && state.activeStone?.team === 'red') {
    const gw = 290;
    const gx = W * 0.5 - gw / 2;
    const gy = H - 92;
    hctx.save();
    hctx.fillStyle = 'rgba(10, 18, 32, 0.86)';
    hctx.strokeStyle = state.sweepEnergy > 0.3 ? '#38bdf8' : 'rgba(148, 163, 184, 0.45)';
    hctx.lineWidth = 1.5;
    hctx.beginPath();
    hctx.roundRect(gx - 14, gy - 28, gw + 28, 58, 12);
    hctx.fill();
    hctx.stroke();

    hctx.fillStyle = '#bae6fd';
    hctx.font = '800 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    hctx.textAlign = 'center';
    hctx.fillText(`🧹 擦冰减阻强度 ${Math.round(state.sweepEnergy * 100)}% (最高减阻 42%)`, gx + gw / 2, gy - 10);

    hctx.fillStyle = 'rgba(255,255,255,0.12)';
    hctx.beginPath();
    hctx.roundRect(gx, gy, gw, 16, 8);
    hctx.fill();
    hctx.fillStyle = '#38bdf8';
    hctx.beginPath();
    hctx.roundRect(gx, gy, gw * state.sweepEnergy, 16, 8);
    hctx.fill();
    hctx.restore();
  }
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
