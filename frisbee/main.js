// 海滨极限飞盘 3D PBR (Tropical Beach Sky Frisbee 3D)
// 100% Verified Open-Source 3D Models & Poly Haven PBR/HDRI:
// - HDRI: Poly Haven CC0 syferfontein_18d_clear_puresky_1k.hdr
// - Sand PBR: Poly Haven CC0 coast_sand_01 (diffuse + normal)
// - Coastal Cliffs & Rocks: Poly Haven CC0 coastal_cliff_01, coast_rocks_01
// - Tropical Palms & Sailboats: Quaternius CC0 PalmTree_1.glb, BoatWSail.glb
// - Soaring Tropical Birds: Three.js official MIT Flamingo.glb & Parrot.glb (animated!)

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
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
const THREE_GLB_CDN = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf';

const BEST_KEY = 'voicestick_frisbee_best_v1';
const TOTAL_THROWS = 10;

// DOM Refs (100% preserved)
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('frisbee-loading');

const frisbeeHud = document.getElementById('frisbee-hud');
const frisbeeBank = document.getElementById('frisbee-bank');
const hudScore = document.getElementById('hud-score');
const hudThrow = document.getElementById('hud-throw');
const hudRings = document.getElementById('hud-rings');
const hudWind = document.getElementById('hud-wind');
const bankValEl = document.getElementById('bank-val');
const calloutEl = document.getElementById('frisbee-callout');

const startOverlay = document.getElementById('start-overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayDesc = document.getElementById('overlay-desc');
const summaryEl = document.getElementById('frisbee-summary');
const btnStart = document.getElementById('btn-start');

let W = window.innerWidth;
let H = window.innerHeight;
let dpr = Math.min(window.devicePixelRatio || 1, 2);

// ==================== GAME STATE (100% PRESERVED PHYSICS!) ====================
const state = {
  active: false,
  throwNum: 1,
  score: 0,
  ringsCleared: 0,
  dogCatches: 0,
  phase: 'aim', // 'aim' | 'charging' | 'flying' | 'resolve'
  resolveTimer: 0,

  // Course for current throw (physics coords: x right, y up, z forward 0..65m -> Three.js worldZ = -z)
  wind: 1.4,
  rings: [],
  dogZone: { x: 0, z: 48, r: 5.2 },
  dog: { x: 0, y: 0, z: 48, jumpY: 0, caught: false, wag: 0, facing: 1 },

  // Player throw controls
  bank: 0, // -1 (left hyzer) .. +1 (right anhyzer)
  aimYaw: 0,
  power: 0.72,
  powerDir: 1,

  disc: null,
  trail: [],
  throwRingsHit: 0,

  imuActive: false,
  imuPrimaryDown: false,
  imuPeakWhip: 0,
  imuRoll: 0,
  imuPitch: 0,

  keys: { left: false, right: false, up: false, down: false },
  calloutTimer: 0,
  t: 0,
};

// ==================== THREE.JS RENDERER & TROPICAL BEACH SCENE ====================
const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(dpr);
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x52b6ec);
scene.fog = new THREE.FogExp2(0xc9ecf8, 0.0042);

const camera = new THREE.PerspectiveCamera(54, W / H, 0.1, 420);
camera.position.set(0, 3.0, 4.6);
camera.lookAt(0, 2.3, -26);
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

// Radiant Tropical Sun Lighting
const hemiLight = new THREE.HemisphereLight(0xd9f4ff, 0xe8bd74, 1.15);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff7df, 2.95);
sunLight.position.set(42, 54, -22);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 4;
sunLight.shadow.camera.far = 140;
sunLight.shadow.camera.left = -28;
sunLight.shadow.camera.right = 28;
sunLight.shadow.camera.top = 34;
sunLight.shadow.camera.bottom = -34;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);
scene.add(sunLight.target);
sunLight.target.position.set(0, 0, -28);

// Instant Crystal-Clear Tropical Sky Dome Fallback (replaced seamlessly when HDRI loads!)
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(360, 32, 20),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x0b6bcb) },
      midColor: { value: new THREE.Color(0x4fc3f7) },
      horizonColor: { value: new THREE.Color(0xe6f9ff) },
      sunDir: { value: new THREE.Vector3(0.55, 0.58, -0.60).normalize() },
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
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
        col = mix(col, topColor, smoothstep(0.22, 0.80, h));
        float sunAmt = max(dot(normalize(vDir), sunDir), 0.0);
        col += vec3(1.0, 0.96, 0.78) * pow(sunAmt, 14.0) * 0.45;
        col += vec3(1.0, 0.99, 0.92) * pow(sunAmt, 190.0) * 1.1;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
scene.add(skyDome);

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

// ==================== TROPICAL BEACH PENINSULA & SHIMMERING TURQUOISE OCEAN ====================
function makeSandFallbackTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#e8c486';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6500; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255, 245, 214, 0.25)' : 'rgba(182, 134, 68, 0.22)';
    g.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 4, 2 + Math.random() * 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 18);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const sandMat = new THREE.MeshStandardMaterial({
  map: makeSandFallbackTexture(),
  color: 0xf4dca8,
  roughness: 0.90,
  metalness: 0.02,
});

// Sculpted Golden Sand Beach Peninsula gently curving down into the turquoise water on left, right & far end!
const beachGeo = new THREE.PlaneGeometry(46, 98, 44, 60);
beachGeo.rotateX(-Math.PI / 2);
const bPos = beachGeo.attributes.position;
for (let i = 0; i < bPos.count; i++) {
  const x = bPos.getX(i);
  const z = bPos.getZ(i); // centered at z = -34 once placed
  const worldZ = z - 34;
  // Wide flat golden beach (|x| <= 14.5, worldZ from +12 to -60), sloping softly below sea level outside
  const halfW = 15.8 - Math.max(0, (-worldZ - 42) * 0.12) + Math.sin(worldZ * 0.09) * 1.4;
  const edgeDist = Math.abs(x) - halfW;
  const farDist = (-worldZ) - 64;
  let y = 0.04 + Math.sin(x * 0.22 + worldZ * 0.14) * 0.08;
  if (edgeDist > 0) y -= edgeDist * 0.24;
  if (farDist > 0) y -= farDist * 0.18;
  bPos.setY(i, y);
}
beachGeo.computeVertexNormals();
const beachMesh = new THREE.Mesh(beachGeo, sandMat);
beachMesh.position.set(0, 0, -34);
beachMesh.receiveShadow = true;
scene.add(beachMesh);

// Shimmering Animated Turquoise Tropical Ocean Shader
const oceanUniforms = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.52, 0.58, -0.62).normalize() },
};
const oceanMat = new THREE.ShaderMaterial({
  uniforms: oceanUniforms,
  transparent: true,
  vertexShader: `
    uniform float uTime;
    varying vec3 vWorldPos;
    varying float vWave;
    void main() {
      vec3 p = position;
      float w = sin(p.x * 0.18 + uTime * 1.6) * 0.14 + cos(p.z * 0.14 - uTime * 1.35) * 0.12;
      p.y += w;
      vWave = w;
      vec4 wp = modelMatrix * vec4(p, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform vec3 uSunDir;
    varying vec3 vWorldPos;
    varying float vWave;
    void main() {
      // Distance from beach peninsula shoreline for turquoise lagoon gradient & animated surf foam!
      float halfW = 15.8 - max(0.0, (-vWorldPos.z - 42.0) * 0.12) + sin(vWorldPos.z * 0.09) * 1.4;
      float dx = max(0.0, abs(vWorldPos.x) - halfW);
      float dz = max(0.0, -vWorldPos.z - 64.0);
      float shoreDist = length(vec2(dx, dz));

      vec3 shallowCol = vec3(0.14, 0.84, 0.80);
      vec3 midCol = vec3(0.04, 0.58, 0.78);
      vec3 deepCol = vec3(0.02, 0.30, 0.58);
      vec3 col = mix(shallowCol, midCol, smoothstep(0.0, 18.0, shoreDist));
      col = mix(col, deepCol, smoothstep(16.0, 85.0, shoreDist));

      // Animated surf foam ribbons along shoreline
      float foamWave = sin(shoreDist * 2.1 - uTime * 2.6 + sin(vWorldPos.z * 0.25) * 1.8);
      float foam = smoothstep(3.2, 0.2, shoreDist) * (0.58 + 0.42 * smoothstep(0.15, 0.85, foamWave));
      col = mix(col, vec3(0.95, 0.99, 1.0), foam * 0.85);

      // Sunlit sparkling ocean ripples
      vec3 viewDir = normalize(cameraPosition - vWorldPos);
      vec3 nrm = normalize(vec3(
        cos(vWorldPos.x * 0.45 + uTime * 2.1) * 0.11 + sin(vWorldPos.z * 0.7 - uTime * 1.8) * 0.07,
        1.0,
        sin(vWorldPos.z * 0.52 - uTime * 1.9) * 0.11
      ));
      vec3 hVec = normalize(uSunDir + viewDir);
      float spec = pow(max(dot(nrm, hVec), 0.0), 96.0);
      float fresnel = pow(1.0 - max(dot(nrm, viewDir), 0.0), 3.0);
      col += vec3(1.0, 0.97, 0.86) * spec * 1.25;
      col += vec3(0.55, 0.88, 1.0) * fresnel * 0.28;

      // Soft horizon atmospheric blend
      float fogAmt = 1.0 - exp(-pow(length(cameraPosition - vWorldPos) * 0.0042, 2.0));
      col = mix(col, vec3(0.79, 0.93, 0.97), clamp(fogAmt, 0.0, 0.92));

      gl_FragColor = vec4(col, 0.94);
    }
  `,
});
const oceanMesh = new THREE.Mesh(new THREE.PlaneGeometry(520, 520, 72, 72), oceanMat);
oceanMesh.rotation.x = -Math.PI / 2;
oceanMesh.position.set(0, -0.35, -135);
scene.add(oceanMesh);

// ==================== 3D STRIPED BEACH WINDSOCK & COASTAL WIND STREAKS ====================
const windSockGroup = new THREE.Group();
windSockGroup.position.set(-8.2, 0, -12.5);
const sockPole = new THREE.Mesh(
  new THREE.CylinderGeometry(0.06, 0.08, 4.6, 10),
  new THREE.MeshStandardMaterial({ color: 0x7c4d26, roughness: 0.82 })
);
sockPole.position.y = 2.3;
sockPole.castShadow = true;
windSockGroup.add(sockPole);

const sockSegs = [];
const orangeClothMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55, side: THREE.DoubleSide });
const whiteClothMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55, side: THREE.DoubleSide });
for (let i = 0; i < 5; i++) {
  const r0 = 0.26 - i * 0.032;
  const r1 = 0.26 - (i + 1) * 0.032;
  const geo = new THREE.CylinderGeometry(r1, r0, 0.36, 14, 1, true);
  geo.rotateZ(-Math.PI / 2);
  geo.translate(0.18, 0, 0);
  const seg = new THREE.Mesh(geo, i % 2 === 0 ? orangeClothMat : whiteClothMat);
  seg.castShadow = true;
  windSockGroup.add(seg);
  sockSegs.push(seg);
}
scene.add(windSockGroup);

// 3D Coastal Wind Breeze Streaks sweeping laterally across the beach
const WIND_STREAK_COUNT = 28;
const windStreaks = [];
const windStreakGeo = new THREE.BoxGeometry(2.6, 0.045, 0.045);
const windStreakMat = new THREE.MeshBasicMaterial({
  color: 0xe0f2fe,
  transparent: true,
  opacity: 0.32,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
for (let i = 0; i < WIND_STREAK_COUNT; i++) {
  const m = new THREE.Mesh(windStreakGeo, windStreakMat);
  m.position.set((Math.random() - 0.5) * 34, 1.4 + Math.random() * 5.8, -6 - Math.random() * 56);
  m.userData = { spdMul: 0.75 + Math.random() * 0.55 };
  scene.add(m);
  windStreaks.push(m);
}

// ==================== GLOSSY 3D AERODYNAMIC SPINNING FRISBEE ====================
function makeFrisbeeTopTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const cx = S / 2;
  const cy = S / 2;

  // Vibrant coastal gradient
  const rad = g.createRadialGradient(cx, cy, 20, cx, cy, 256);
  rad.addColorStop(0, '#fef08a');
  rad.addColorStop(0.35, '#2dd4bf');
  rad.addColorStop(0.72, '#0284c7');
  rad.addColorStop(1, '#f43f5e');
  g.fillStyle = rad;
  g.fillRect(0, 0, S, S);

  // Dynamic curved tropical turbine stripes (makes spin unmistakable!)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.save();
    g.translate(cx, cy);
    g.rotate(a);
    g.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.82)' : 'rgba(254, 240, 138, 0.78)';
    g.beginPath();
    g.moveTo(28, 0);
    g.quadraticCurveTo(115, -48, 224, -12);
    g.lineTo(224, 18);
    g.quadraticCurveTo(115, -14, 28, 12);
    g.closePath();
    g.fill();
    g.restore();
  }

  // Crisp concentric flight grip rings
  g.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  g.lineWidth = 7;
  g.beginPath();
  g.arc(cx, cy, 186, 0, Math.PI * 2);
  g.stroke();

  g.fillStyle = '#0f172a';
  g.beginPath();
  g.arc(cx, cy, 34, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#5eead4';
  g.beginPath();
  g.arc(cx, cy, 20, 0, Math.PI * 2);
  g.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createFrisbee3D() {
  const g = new THREE.Group();
  // Aerodynamic domed rim profile via LatheGeometry
  const pts = [
    new THREE.Vector2(0.001, 0.088),
    new THREE.Vector2(0.28, 0.085),
    new THREE.Vector2(0.46, 0.072),
    new THREE.Vector2(0.55, 0.042),
    new THREE.Vector2(0.58, 0.008),
    new THREE.Vector2(0.56, -0.055),
    new THREE.Vector2(0.50, -0.058),
    new THREE.Vector2(0.47, 0.022),
    new THREE.Vector2(0.001, 0.042),
  ];
  const rimGeo = new THREE.LatheGeometry(pts, 40);
  const rimMat = new THREE.MeshPhysicalMaterial({
    color: 0x0ea5e9,
    roughness: 0.14,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.castShadow = true;
  g.add(rimMesh);

  // Glossy patterned top flight plate cap
  const topCap = new THREE.Mesh(
    new THREE.CircleGeometry(0.50, 40),
    new THREE.MeshPhysicalMaterial({
      map: makeFrisbeeTopTexture(),
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    })
  );
  topCap.rotation.x = -Math.PI / 2;
  topCap.position.y = 0.089;
  g.add(topCap);

  // Subtle luminous rim accent ring so flying disc pops against bright tropical sky
  const glowRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.575, 0.016, 8, 40),
    new THREE.MeshBasicMaterial({ color: 0x99f6e4 })
  );
  glowRing.rotation.x = Math.PI / 2;
  glowRing.position.y = 0.008;
  g.add(glowRing);

  return g;
}

const discRoot = new THREE.Group();
const discBankGroup = new THREE.Group();
const discSpinMesh = createFrisbee3D();
discBankGroup.add(discSpinMesh);
discRoot.add(discBankGroup);
scene.add(discRoot);

// 3D Aerodynamic Ribbon Trail behind flying frisbee
const TRAIL_PTS = 44;
const trailVerts = new Float32Array(TRAIL_PTS * 2 * 3);
const trailIndices = [];
for (let i = 0; i < TRAIL_PTS - 1; i++) {
  const a = i * 2;
  const b = a + 1;
  const c = a + 2;
  const d = a + 3;
  trailIndices.push(a, b, c, b, d, c);
}
const trailGeo = new THREE.BufferGeometry();
trailGeo.setAttribute('position', new THREE.BufferAttribute(trailVerts, 3));
trailGeo.setIndex(trailIndices);
const trailMat = new THREE.MeshBasicMaterial({
  color: 0x38e8ff,
  transparent: true,
  opacity: 0.38,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const trailRibbon = new THREE.Mesh(trailGeo, trailMat);
trailRibbon.frustumCulled = false;
trailRibbon.visible = false;
scene.add(trailRibbon);

// 3D Dotted Trajectory Preview Orbs (matches exact stepDiscAero physics!)
const PREVIEW_COUNT = 24;
const previewOrbs = [];
const previewGeo = new THREE.SphereGeometry(0.18, 10, 10);
for (let i = 0; i < PREVIEW_COUNT; i++) {
  const frac = 1 - i / PREVIEW_COUNT;
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.18 + frac * 0.68,
    depthWrite: false,
  });
  const orb = new THREE.Mesh(previewGeo, mat);
  orb.scale.setScalar(0.55 + frac * 0.75);
  orb.visible = false;
  scene.add(orb);
  previewOrbs.push(orb);
}

// ==================== 3D GLOWING SKY HOOPS & BEACH CATCH ZONE + ARTICULATED 3D PUP ====================
const hoopsGroup = new THREE.Group();
scene.add(hoopsGroup);

function rebuild3DHoops() {
  while (hoopsGroup.children.length > 0) hoopsGroup.remove(hoopsGroup.children[0]);
  for (const rg of state.rings) {
    const g = new THREE.Group();
    g.position.set(rg.x, rg.y, -rg.z);

    const col = new THREE.Color(rg.color);
    const outerMat = new THREE.MeshPhysicalMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.72,
      metalness: 0.75,
      roughness: 0.18,
      clearcoat: 1.0,
    });
    const outer = new THREE.Mesh(new THREE.TorusGeometry(rg.r, 0.16, 16, 48), outerMat);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
    });
    const inner = new THREE.Mesh(new THREE.TorusGeometry(rg.r * 0.82, 0.055, 8, 36), innerMat);
    const discMat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.13,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(rg.r * 0.9, 32), discMat);

    g.add(outer, inner, disc);
    hoopsGroup.add(g);
    rg.mesh = g;
    rg.outerMat = outerMat;
    rg.innerRing = inner;
    rg.discMat = discMat;
  }
}

// 3D Glowing Beach Catch Zone Ring
const catchZoneGroup = new THREE.Group();
const catchOuterMat = new THREE.MeshBasicMaterial({
  color: 0x2dd4bf,
  transparent: true,
  opacity: 0.85,
  side: THREE.DoubleSide,
});
const catchOuterRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 48), catchOuterMat);
catchOuterRing.rotation.x = -Math.PI / 2;
const catchFillMat = new THREE.MeshBasicMaterial({
  color: 0x14b8a6,
  transparent: true,
  opacity: 0.24,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const catchFillDisc = new THREE.Mesh(new THREE.CircleGeometry(0.92, 48), catchFillMat);
catchFillDisc.rotation.x = -Math.PI / 2;
catchZoneGroup.add(catchOuterRing, catchFillDisc);
catchZoneGroup.position.set(0, 0.12, -48);
scene.add(catchZoneGroup);

// Articulated Sculpted 3D Golden Beach Dog inside the Catch Zone!
const dogRig = new THREE.Group();
let dogTailPivot, dogHeadGroup, dogLegs = [];
{
  const furGold = new THREE.MeshStandardMaterial({ color: 0xe9a944, roughness: 0.78 });
  const furCream = new THREE.MeshStandardMaterial({ color: 0xf7d894, roughness: 0.82 });
  const earBrown = new THREE.MeshStandardMaterial({ color: 0xa66321, roughness: 0.84 });
  const collarRed = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 });
  const darkNose = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.25 });

  // Torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.72, 8, 16), furGold);
  torso.rotation.z = Math.PI / 2;
  torso.position.set(0, 0.62, 0);
  torso.castShadow = true;
  dogRig.add(torso);

  // Fluffy chest
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.33, 14, 14), furCream);
  chest.position.set(0.35, 0.66, 0);
  dogRig.add(chest);

  // Red beach collar
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 8, 18), collarRed);
  collar.rotation.y = Math.PI / 2;
  collar.rotation.x = 0.3;
  collar.position.set(0.46, 0.82, 0);
  dogRig.add(collar);

  // Head + Snout + Floppy Ears + Eyes
  dogHeadGroup = new THREE.Group();
  dogHeadGroup.position.set(0.54, 0.96, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 14), furGold);
  const snout = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.16, 6, 10), furCream);
  snout.rotation.z = Math.PI / 2;
  snout.position.set(0.22, -0.05, 0);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), darkNose);
  nose.position.set(0.34, -0.02, 0);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.18, 6, 8), earBrown);
    ear.position.set(-0.04, -0.04, side * 0.23);
    ear.rotation.x = side * 0.24;
    dogHeadGroup.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), darkNose);
    eye.position.set(0.20, 0.07, side * 0.11);
    dogHeadGroup.add(eye);
  }
  dogHeadGroup.add(skull, snout, nose);
  dogRig.add(dogHeadGroup);

  // Wagging Tail
  dogTailPivot = new THREE.Group();
  dogTailPivot.position.set(-0.52, 0.72, 0);
  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.42, 6, 10), furGold);
  tail.position.set(-0.18, 0.18, 0);
  tail.rotation.z = 0.75;
  dogTailPivot.add(tail);
  dogRig.add(dogTailPivot);

  // 4 Articulated Legs
  const legGeo = new THREE.CapsuleGeometry(0.085, 0.38, 6, 10);
  for (const [lx, lz] of [[0.34, 0.18], [0.34, -0.18], [-0.34, 0.18], [-0.34, -0.18]]) {
    const leg = new THREE.Mesh(legGeo, furGold);
    leg.position.set(lx, 0.28, lz);
    leg.castShadow = true;
    dogRig.add(leg);
    dogLegs.push(leg);
  }
  dogRig.scale.setScalar(1.38); // charmingly readable from across the beach!
}
scene.add(dogRig);

// ==================== 3D PARTICLES & RING SHOCKWAVES ====================
const particles3d = [];
const ringFlashes3d = [];
const sparkGeo = new THREE.OctahedronGeometry(0.22, 0);

function spawn3DParticles(wx, wy, wz, colorHex, count = 22) {
  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const m = new THREE.Mesh(sparkGeo, mat);
    m.position.set(wx, wy, -wz);
    scene.add(m);
    particles3d.push({
      mesh: m,
      mat,
      vel: new THREE.Vector3((Math.random() - 0.5) * 9, 1.5 + Math.random() * 6.5, (Math.random() - 0.5) * 7),
      life: 0.55 + Math.random() * 0.4,
      maxLife: 0.95,
    });
  }
}

function spawn3DRingFlash(x, y, z, r, colorHex) {
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.14, 10, 40), mat);
  m.position.set(x, y, -z);
  scene.add(m);
  ringFlashes3d.push({ mesh: m, mat, life: 0.65, maxLife: 0.65 });
}

// ==================== OPEN-SOURCE 3D COASTAL SCENERY & ANIMATED BIRDS ====================
const modelBank = {
  palm: null,
  boat: null,
  cliff: null,
  rocks: null,
  flamingo: null,
  parrot: null,
};

const sceneryGroup = new THREE.Group();
scene.add(sceneryGroup);
const swayPalms = [];
const sailboats = [];
const soaringBirds = [];

function fitModel(srcScene, targetSize, { groundBottom = true, rotY = 0, cloneSkinned = false, castShadow = true } = {}) {
  const wrap = new THREE.Group();
  const inner = cloneSkinned ? SkeletonUtils.clone(srcScene) : srcScene.clone(true);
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

function rebuildCoastalScenery() {
  while (sceneryGroup.children.length > 0) sceneryGroup.remove(sceneryGroup.children[0]);
  swayPalms.length = 0;
  sailboats.length = 0;

  // 1. Tropical Palm Trees swaying along both sandy edges of the beach!
  if (modelBank.palm) {
    const palmSpots = [
      [-12.8, -8, 10.5, 0.4, true], [13.2, -9.5, 11.2, 2.1, true],
      [-14.5, -21, 11.8, 1.3, false], [14.2, -23, 10.8, 3.8, false],
      [-13.8, -36, 12.2, 2.7, false], [14.8, -39, 11.4, 0.9, false],
      [-13.0, -52, 11.0, 4.4, false], [12.8, -55, 12.5, 1.8, false],
    ];
    for (const [px, pz, ph, ry, cast] of palmSpots) {
      const palm = fitModel(modelBank.palm, ph, { groundBottom: true, rotY: ry, castShadow: cast });
      palm.position.set(px, -0.15, pz);
      palm.userData = { baseRotZ: (px < 0 ? -0.06 : 0.06), phase: Math.random() * Math.PI * 2 };
      sceneryGroup.add(palm);
      swayPalms.push(palm);
    }
  }

  // 2. Sailboats gliding serenely across the turquoise bay!
  if (modelBank.boat) {
    const boatSpots = [
      [-34, -54, 11.5, 0.65, 1.8],
      [38, -76, 12.8, -0.85, -1.5],
      [24, -108, 14.0, 0.35, 1.2],
    ];
    for (const [bx, bz, bs, ry, spd] of boatSpots) {
      const boat = fitModel(modelBank.boat, bs, { groundBottom: true, rotY: ry, castShadow: false });
      boat.position.set(bx, -0.55, bz);
      boat.userData = { baseX: bx, baseZ: bz, spd, phase: Math.random() * Math.PI * 2 };
      sceneryGroup.add(boat);
      sailboats.push(boat);
    }
  }

  // 3. Poly Haven Coastal Headland Cliffs visibly framing the turquoise bay horizon (castShadow: false!)
  if (modelBank.cliff) {
    const cliffSpots = [
      [-34, -76, 44, 0.72],
      [36, -80, 46, -0.88],
      [-5, -128, 60, 0.15],
    ];
    for (const [cx, cz, cs, ry] of cliffSpots) {
      const cliff = fitModel(modelBank.cliff, cs, { groundBottom: true, rotY: ry, castShadow: false });
      cliff.position.set(cx, -2.5, cz);
      sceneryGroup.add(cliff);
    }
  }

  // 4. Poly Haven Coastal Rocks dotting the sandy shoreline coves!
  if (modelBank.rocks) {
    const rockSpots = [
      [-14.5, -18, 4.6, 0.5],
      [15.2, -21, 4.4, 1.9],
      [-15.8, -41, 5.6, 2.8],
      [14.8, -45, 5.2, -1.1],
      [9.2, -64, 6.2, 0.4],
    ];
    for (const [rx, rz, rs, ry] of rockSpots) {
      const rock = fitModel(modelBank.rocks, rs, { groundBottom: true, rotY: ry, castShadow: false });
      rock.position.set(rx, -0.45, rz);
      sceneryGroup.add(rock);
    }
  }
}

function spawnAnimatedBird(bank, isFlamingo, idx) {
  if (!bank) return;
  const bird = fitModel(bank.scene, isFlamingo ? 3.8 : 2.9, { groundBottom: false, rotY: 0, cloneSkinned: true, castShadow: false });
  const mixer = new THREE.AnimationMixer(bird);
  if (bank.animations && bank.animations.length > 0) {
    const act = mixer.clipAction(bank.animations[0]);
    act.timeScale = 0.9 + Math.random() * 0.35;
    act.play();
  }
  const radiusX = 10.5 + idx * 2.8;
  const radiusZ = 9.5 + idx * 2.5;
  const centerZ = -22 - idx * 6.5;
  const altitude = 6.2 + (idx % 3) * 1.4;
  scene.add(bird);
  soaringBirds.push({
    mesh: bird,
    mixer,
    centerX: (idx % 2 === 0 ? -3.5 : 3.5),
    centerZ,
    radiusX,
    radiusZ,
    altitude,
    speed: (isFlamingo ? 0.34 : 0.44) * (idx % 2 === 0 ? 1 : -1),
    phase: idx * 1.55 + 0.6,
  });
}

// ==================== STAGED OPEN-SOURCE ASSET STREAMING ====================
async function loadOpenSourceAssets() {
  const loadGltf = (url) => gltfLoader.loadAsync(url).catch((e) => { console.warn('3D load fail:', url, e); return null; });
  const loadTex = (url, repX, repY, srgb) => texLoader.loadAsync(url).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }).catch(() => null);

  // STAGE 1: Fast jsDelivr Tropical Palms, Sailboats & Animated Three.js MIT Flamingos & Parrots!
  await Promise.all([
    loadGltf(`${QUAT_CDN}/nature_pack/PalmTree_1.glb`).then((g) => { if (g) { modelBank.palm = g.scene; rebuildCoastalScenery(); } }),
    loadGltf(`${QUAT_CDN}/ships_pack/BoatWSail.glb`).then((g) => { if (g) { modelBank.boat = g.scene; rebuildCoastalScenery(); } }),
    loadGltf(`${THREE_GLB_CDN}/Flamingo.glb`).then((g) => {
      if (g) {
        modelBank.flamingo = g;
        spawnAnimatedBird(g, true, 0);
        spawnAnimatedBird(g, true, 1);
      }
    }),
    loadGltf(`${THREE_GLB_CDN}/Parrot.glb`).then((g) => {
      if (g) {
        modelBank.parrot = g;
        spawnAnimatedBird(g, false, 2);
        spawnAnimatedBird(g, false, 3);
      }
    }),
  ]);

  if (loadingPill) loadingPill.hidden = true;

  // STAGE 2: Poly Haven Tropical Sky HDRI, Sand PBR, Coastal Cliffs & Shoreline Rocks (non-blocking!)
  Promise.all([
    new HDRLoader()
      .setCrossOrigin('anonymous')
      .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/syferfontein_18d_clear_puresky_1k.hdr`)
      .then((hdr) => {
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        scene.environment = pmrem.fromEquirectangular(hdr).texture;
        scene.background = hdr;
        scene.backgroundBlurriness = 0.008;
        scene.backgroundIntensity = 1.04;
        skyDome.visible = false;
      })
      .catch(() => {}),
    loadTex(`${PH_CDN}/Textures/jpg/1k/coast_sand_01/coast_sand_01_diff_1k.jpg`, 8, 18, true).then((t) => {
      if (t) { sandMat.map = t; sandMat.color.setHex(0xfce6bd); sandMat.needsUpdate = true; }
    }),
    loadTex(`${PH_CDN}/Textures/jpg/1k/coast_sand_01/coast_sand_01_nor_gl_1k.jpg`, 8, 18, false).then((t) => {
      if (t) { sandMat.normalMap = t; sandMat.normalScale = new THREE.Vector2(0.85, 0.85); sandMat.needsUpdate = true; }
    }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/coastal_cliff_01/coastal_cliff_01_1k.gltf`).then((g) => { if (g) { modelBank.cliff = g.scene; rebuildCoastalScenery(); } }),
    loadGltf(`${PH_CDN}/Models/gltf/1k/coast_rocks_01/coast_rocks_01_1k.gltf`).then((g) => { if (g) { modelBank.rocks = g.scene; rebuildCoastalScenery(); } }),
  ]);
}
loadOpenSourceAssets();

// ==================== VOICESTICK SHELL & GAME LOGIC (100% PRESERVED!) ====================
const shell = new VoiceStickGameShell({
  title: '海滨极限飞盘',
  subtitle: 'SKY FRISBEE 3D PBR',
  roles: ['racket'],
  accent: '#2dd4bf',
  controlsHint: 'VoiceStick: Roll调节倾角弧线 · 按住语音键反手横甩松手掷出 | 键鼠: 鼠标/A·D调弧线 · 空格/左键蓄力松手掷出',
  onSample: (sample, role, tracker) => {
    state.imuActive = true;
    state.imuRoll = tracker.roll;
    state.imuPitch = tracker.pitch;
    if (!state.active || !startOverlay.hidden) return;

    if (state.phase === 'aim' || state.phase === 'charging') {
      if (state.phase === 'aim' || tracker.gyroMag < 55) {
        const targetBank = Math.max(-1, Math.min(1, tracker.roll * 1.35));
        const alpha = state.phase === 'charging' ? 0.08 : 0.22;
        state.bank += (targetBank - state.bank) * alpha;
        state.aimYaw = Math.max(-0.24, Math.min(0.24, -tracker.yaw * 0.35 - state.bank * 0.12));
      }

      if (state.phase === 'charging' && state.imuPrimaryDown) {
        const whip = Math.max(Math.abs(tracker.gyro[1]) * 1.15, tracker.gyroMag * 0.85, tracker.linMag * 190);
        if (whip > state.imuPeakWhip) state.imuPeakWhip = whip;
        state.power = Math.max(0.40, Math.min(1.0, 0.36 + (state.imuPeakWhip / 275) * 0.64));
      }
    }
  },
  onButton: ({ button, action }) => {
    if (!state.active || !startOverlay.hidden) return;
    if (button === 'secondary' && action === 'down') {
      state.bank = 0;
      state.aimYaw = 0;
      shell.recenter();
      return;
    }
    if (button === 'primary') {
      if (action === 'down') {
        state.imuPrimaryDown = true;
        if (state.phase === 'aim') {
          state.phase = 'charging';
          state.imuPeakWhip = 0;
          state.power = 0.45;
          shell.sfx.tone({ freq: 360, duration: 0.07, gain: 0.07 });
        }
      } else if (action === 'up') {
        state.imuPrimaryDown = false;
        if (state.phase === 'charging') {
          const p = state.imuPeakWhip > 55 ? Math.max(0.42, Math.min(1.0, 0.38 + (state.imuPeakWhip / 350) * 0.62)) : state.power;
          launchDisc(p, state.bank, state.aimYaw);
        }
      }
    }
  },
});

function showCallout(text, gold = false, dur = 1.6) {
  calloutEl.textContent = text;
  calloutEl.className = 'frisbee-callout' + (gold ? ' gold' : '');
  calloutEl.hidden = false;
  state.calloutTimer = dur;
}

function setupCourseForThrow(num) {
  const windMax = Math.min(4.8, 1.2 + num * 0.38);
  state.wind = (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * (windMax - 0.8));
  if (num === 1) state.wind = 1.4;

  const curveBias = (num % 2 === 0 ? 1 : -1) * (2.5 + Math.min(4.5, num * 0.45));
  const moveSpeed = num >= 4 ? 0.55 + num * 0.08 : 0;

  state.rings = [
    {
      baseX: curveBias * 0.35,
      x: curveBias * 0.35,
      y: 3.1 + (num % 3) * 0.45,
      z: 18,
      r: 2.35,
      pts: 150,
      amp: num >= 5 ? 2.4 : 0,
      phase: 0.4,
      speed: moveSpeed,
      hit: false,
      color: '#2dd4bf',
    },
    {
      baseX: curveBias * 0.95,
      x: curveBias * 0.95,
      y: 3.5 + ((num + 1) % 3) * 0.4,
      z: 32,
      r: 2.25,
      pts: 250,
      amp: num >= 4 ? 3.2 : 0,
      phase: 1.9,
      speed: moveSpeed * 1.15,
      hit: false,
      color: '#38bdf8',
    },
    {
      baseX: curveBias * 1.15,
      x: curveBias * 1.15,
      y: 2.7,
      z: 44,
      r: 2.2,
      pts: 350,
      amp: num >= 7 ? 3.5 : 0,
      phase: 3.2,
      speed: moveSpeed * 1.25,
      hit: false,
      color: '#facc15',
    },
  ];
  rebuild3DHoops();

  const dogX = curveBias * 0.9 + (Math.random() - 0.5) * 3.5;
  const dogZ = 48 + (num % 3) * 3;
  state.dogZone = { x: dogX, z: dogZ, r: 5.2 };
  state.dog = { x: dogX, y: 0, z: dogZ, jumpY: 0, caught: false, wag: 0, facing: dogX >= 0 ? -1 : 1 };

  catchZoneGroup.position.set(dogX, 0.14, -dogZ);
  catchZoneGroup.scale.setScalar(state.dogZone.r);
  catchOuterMat.color.setHex(0x2dd4bf);
  catchFillMat.color.setHex(0x14b8a6);

  state.disc = null;
  state.trail = [];
  trailRibbon.visible = false;
  state.throwRingsHit = 0;
  state.phase = 'aim';
  updateHud();
}

function updateHud() {
  hudScore.textContent = String(state.score);
  hudThrow.textContent = `${state.throwNum} / ${TOTAL_THROWS}`;
  hudRings.textContent = String(state.ringsCleared);
  const wArrow = state.wind >= 0 ? '→ 右侧风' : '← 左侧风';
  hudWind.textContent = `🌬 海风：${wArrow} ${Math.abs(state.wind).toFixed(1)} m/s`;

  const deg = Math.round(state.bank * 38);
  const tag = Math.abs(deg) < 5 ? '平飞 Straight' : deg < 0 ? '左弧 Hyzer ↶' : '右弧 Anhyzer ↷';
  bankValEl.textContent = `${tag} ${deg > 0 ? '+' : ''}${deg}°`;
}

// Shared aerodynamic step so 3D trajectory preview matches real 3D disc flight!
function stepDiscAero(d, wind, dt) {
  const speed = Math.hypot(d.vx, d.vz);
  const curveAccel = d.bank * (4.8 + speed * 0.24);
  const windAccel = wind * 0.82;
  const lift = Math.min(7.8, speed * 0.34 * d.spin);
  const netGravity = 9.2 - lift;

  d.vx += (curveAccel + windAccel) * dt;
  d.vy -= netGravity * dt;
  const drag = 1 - 0.14 * dt;
  d.vx *= drag;
  d.vz *= drag;
  d.spin = Math.max(0.25, d.spin - dt * 0.16);

  d.x += d.vx * dt;
  d.y += d.vy * dt;
  d.z += d.vz * dt;
}

function createDiscState(power, bank, aimYaw) {
  const speed = 17.5 + power * 13.5;
  const yaw = aimYaw - bank * 0.26;
  return {
    x: 0,
    y: 1.55,
    z: 1.2,
    vx: Math.sin(yaw) * speed,
    vy: 2.3 + power * 2.1,
    vz: Math.cos(yaw) * speed,
    bank,
    spin: 1.0,
    rot: 0,
    age: 0,
  };
}

function launchDisc(power, bank, aimYaw) {
  state.disc = createDiscState(power, bank, aimYaw);
  state.trail = [];
  state.throwRingsHit = 0;
  state.phase = 'flying';
  trailRibbon.visible = true;
  shell.sfx.whoosh(1.0 + power * 0.55);
}

function finishThrow(caughtByDog) {
  state.phase = 'resolve';
  state.resolveTimer = 1.45;
  if (caughtByDog) {
    state.dog.caught = true;
    state.dogCatches++;
    const bonus = state.throwRingsHit >= 2 ? 500 : 320;
    state.score += bonus;
    catchOuterMat.color.setHex(0xfde047);
    catchFillMat.color.setHex(0xfacc15);
    spawn3DParticles(state.dog.x, state.dog.jumpY + 1.4, state.dog.z, 0xfde047, 30);
    shell.sfx.fanfare();
    showCallout(`🐕 萌犬飞身接盘！+${bonus}${state.throwRingsHit >= 2 ? ' 完美穿环连击！' : ''}`, true, 1.5);
  } else if (state.throwRingsHit === 0) {
    shell.sfx.splash();
    showCallout('🌊 飞盘落海/沙滩！看准风向调倾角再来！', false, 1.3);
  } else {
    showCallout(`✨ 穿越 ${state.throwRingsHit} 道光环！准备下一轮`, false, 1.2);
  }
  updateHud();
}

function finishSession() {
  state.active = false;
  shell.sfx.fanfare();

  let best = 0;
  try { best = Number(localStorage.getItem(BEST_KEY) || 0); } catch {}
  const isNew = state.score > best;
  if (isNew) {
    best = state.score;
    try { localStorage.setItem(BEST_KEY, String(best)); } catch {}
  }

  overlayTitle.textContent = `🥏 10 轮挑战完成 · ${state.score} 分！`;
  overlayDesc.textContent = isNew ? '🏆 恭喜刷新海滨飞盘最高纪录！气动大师！' : '善用 Roll 倾角切风画弧，一盘连穿 3 环 + 萌犬接盘可冲超高分！';
  summaryEl.innerHTML = `总穿环：<strong>${state.ringsCleared}</strong> 个 · 萌犬飞身接盘：<strong>${state.dogCatches}</strong> 次<br/>历史最高分：<strong>${best} 分</strong>`;
  summaryEl.hidden = false;
  btnStart.textContent = '再玩 10 轮 🥏';
  startOverlay.hidden = false;
}

function startGame() {
  shell.sfx.ensure();
  state.active = true;
  state.throwNum = 1;
  state.score = 0;
  state.ringsCleared = 0;
  state.dogCatches = 0;
  state.bank = 0;
  state.aimYaw = 0;
  state.power = 0.72;

  frisbeeHud.hidden = false;
  frisbeeBank.hidden = false;
  startOverlay.hidden = true;
  summaryEl.hidden = true;
  setupCourseForThrow(1);
  showCallout('🥏 第 1 轮：观察海风，甩出弧线穿环！', false, 1.8);
}

btnStart.addEventListener('click', startGame);

// Mouse & Keyboard fallback
glCanvas.addEventListener('pointermove', (e) => {
  if (!state.active || state.imuActive) return;
  if (state.phase === 'aim' || state.phase === 'charging') {
    const norm = (e.clientX - W * 0.5) / (W * 0.36);
    state.bank = Math.max(-1, Math.min(1, norm));
    state.aimYaw = Math.max(-0.22, Math.min(0.22, -state.bank * 0.1));
    updateHud();
  }
});

glCanvas.addEventListener('pointerdown', () => {
  if (!state.active || state.phase !== 'aim') return;
  shell.sfx.ensure();
  state.phase = 'charging';
  state.power = 0.32;
  state.powerDir = 1;
});

window.addEventListener('pointerup', () => {
  if (state.active && state.phase === 'charging' && !state.imuPrimaryDown) {
    launchDisc(state.power, state.bank, state.aimYaw);
  }
});

window.addEventListener('keydown', (e) => {
  if (!state.active) return;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = true;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = true;
  if (e.code === 'Space' && !e.repeat && state.phase === 'aim') {
    e.preventDefault();
    state.phase = 'charging';
    state.power = 0.32;
    state.powerDir = 1;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = false;
  if (e.code === 'Space' && state.active && state.phase === 'charging' && !state.imuPrimaryDown) {
    launchDisc(state.power, state.bank, state.aimYaw);
  }
});

// ==================== SIMULATION UPDATE & 3D CHASE CAMERA ====================
const camPosCur = new THREE.Vector3(0, 3.1, 4.6);
const camLookCur = new THREE.Vector3(0, 2.3, -26);

function update(dt) {
  state.t += dt;
  oceanUniforms.uTime.value = state.t;

  if (state.calloutTimer > 0) {
    state.calloutTimer -= dt;
    if (state.calloutTimer <= 0) calloutEl.hidden = true;
  }

  // Sway tropical palm trees in the coastal breeze
  const windNorm = THREE.MathUtils.clamp(state.wind / 4.8, -1, 1);
  for (const palm of swayPalms) {
    palm.rotation.z = palm.userData.baseRotZ - windNorm * 0.08 + Math.sin(state.t * 1.7 + palm.userData.phase) * 0.035;
  }

  // Gently bob and sail boats across the bay
  for (const b of sailboats) {
    b.position.x = b.userData.baseX + Math.sin(state.t * 0.08 + b.userData.phase) * 14;
    b.position.y = -0.55 + Math.sin(state.t * 1.4 + b.userData.phase) * 0.14;
    b.rotation.z = Math.cos(state.t * 1.2 + b.userData.phase) * 0.045;
  }

  // Animated soaring Flamingos & Parrots circling overhead!
  for (const b of soaringBirds) {
    b.mixer.update(dt);
    const ang = state.t * b.speed + b.phase;
    const nx = b.centerX + Math.cos(ang) * b.radiusX;
    const nz = b.centerZ + Math.sin(ang) * b.radiusZ;
    const ny = b.altitude + Math.sin(state.t * 1.1 + b.phase) * 1.4;
    const nextAng = ang + b.speed * 0.12;
    const tx = b.centerX + Math.cos(nextAng) * b.radiusX;
    const tz = b.centerZ + Math.sin(nextAng) * b.radiusZ;
    b.mesh.position.set(nx, ny, nz);
    b.mesh.lookAt(tx, ny, tz);
  }

  // Animate 3D striped beach windsock
  const wDir = state.wind >= 0 ? 1 : -1;
  const wStrength = Math.min(1, Math.abs(state.wind) / 4.5);
  let sx = 0;
  let sy = 4.48;
  let sz = 0;
  for (let i = 0; i < sockSegs.length; i++) {
    const seg = sockSegs[i];
    const droop = (1 - wStrength) * (0.45 + i * 0.12);
    const flutter = Math.sin(state.t * (6.5 + wStrength * 6) - i * 0.85) * (0.08 + wStrength * 0.12);
    const yaw = wDir > 0 ? 0 : Math.PI;
    const pitch = -droop + flutter;
    seg.position.set(sx, sy, sz);
    seg.rotation.set(0, yaw, pitch);
    const step = 0.34;
    sx += Math.cos(yaw) * Math.cos(pitch) * step;
    sy += Math.sin(pitch) * step;
    sz += Math.sin(state.t * 4.2 + i) * 0.025;
  }

  // Update 3D coastal wind streaks
  windStreakMat.opacity = 0.14 + wStrength * 0.32;
  for (const ws of windStreaks) {
    ws.position.x += (state.wind * 2.8 + wDir * 1.6) * ws.userData.spdMul * dt;
    if (ws.position.x > 18) ws.position.x = -18;
    if (ws.position.x < -18) ws.position.x = 18;
    ws.scale.x = 0.7 + wStrength * 0.9;
  }

  // Update 3D particles & ring burst flashes
  for (let i = particles3d.length - 1; i >= 0; i--) {
    const p = particles3d[i];
    p.life -= dt;
    p.vel.y -= 9.5 * dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    p.mesh.rotation.x += dt * 7;
    p.mesh.rotation.y += dt * 5;
    p.mat.opacity = Math.max(0, p.life / p.maxLife);
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mat.dispose();
      particles3d.splice(i, 1);
    }
  }
  for (let i = ringFlashes3d.length - 1; i >= 0; i--) {
    const rf = ringFlashes3d[i];
    rf.life -= dt;
    const f = Math.max(0, rf.life / rf.maxLife);
    rf.mesh.scale.setScalar(1 + (1 - f) * 1.15);
    rf.mat.opacity = f * 0.9;
    if (rf.life <= 0) {
      scene.remove(rf.mesh);
      rf.mat.dispose();
      ringFlashes3d.splice(i, 1);
    }
  }

  // Animate 3D airborne sky hoops
  for (const rg of state.rings) {
    if (rg.amp > 0) {
      rg.x = rg.baseX + Math.sin(state.t * rg.speed + rg.phase) * rg.amp;
    }
    if (rg.mesh) {
      rg.mesh.position.set(rg.x, rg.y + Math.sin(state.t * 2.1 + rg.phase) * 0.16, -rg.z);
      rg.innerRing.rotation.z = state.t * 2.6 + rg.phase;
    }
  }

  // Animate energetic 3D beach pup
  state.dog.wag += dt * 14;
  dogTailPivot.rotation.y = Math.sin(state.dog.wag) * 0.55;
  const runAmp = state.phase === 'flying' ? 0.52 : 0.14;
  for (let i = 0; i < dogLegs.length; i++) {
    dogLegs[i].rotation.z = Math.sin(state.dog.wag * 0.8 + (i % 2 === 0 ? 0 : Math.PI)) * runAmp;
  }
  dogRig.position.set(state.dog.x, 0.1 + state.dog.jumpY + Math.abs(Math.sin(state.dog.wag * 0.5)) * 0.08, -state.dog.z);
  dogRig.rotation.y = state.dog.facing > 0 ? 0.15 : Math.PI - 0.15;
  dogHeadGroup.rotation.z = state.dog.jumpY > 0.1 ? 0.35 : Math.sin(state.t * 2.8) * 0.08;

  if (!state.active) {
    // Scenic tropical beach pan on start/end overlay
    discRoot.visible = false;
    for (const o of previewOrbs) o.visible = false;
    camera.position.set(Math.sin(state.t * 0.24) * 3.8, 3.6, 5.2);
    camera.lookAt(0, 2.4, -30);
    return;
  }

  // Keyboard bank adjustment
  const dir = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
  if (dir !== 0 && (state.phase === 'aim' || state.phase === 'charging')) {
    state.bank = Math.max(-1, Math.min(1, state.bank + dir * dt * 1.45));
    state.aimYaw = Math.max(-0.22, Math.min(0.22, -state.bank * 0.1));
    updateHud();
  }

  if (state.imuActive && (state.phase === 'aim' || state.phase === 'charging')) {
    updateHud();
  }

  if (state.phase === 'charging' && !state.imuPrimaryDown) {
    state.power += state.powerDir * dt * 1.05;
    if (state.power >= 1) { state.power = 1; state.powerDir = -1; }
    else if (state.power <= 0.30) { state.power = 0.30; state.powerDir = 1; }
  }

  // Active 3D Disc Flight Physics
  if (state.disc && state.phase === 'flying') {
    const d = state.disc;
    const prevZ = d.z;
    stepDiscAero(d, state.wind, dt);
    d.rot += dt * 26;
    d.age += dt;

    state.trail.push({ x: d.x, y: d.y, z: d.z, bank: d.bank });
    if (state.trail.length > TRAIL_PTS) state.trail.shift();

    // Update sleek translucent 3D aerodynamic ribbon trail (draw ONLY active points!)
    const nPts = state.trail.length;
    if (nPts >= 2) {
      for (let i = 0; i < nPts; i++) {
        const pt = state.trail[i];
        const frac = i / Math.max(1, nPts - 1);
        const halfSpan = 0.22 * (0.2 + frac * 0.8);
        const bx = Math.cos(pt.bank * 0.55) * halfSpan;
        const by = -Math.sin(pt.bank * 0.55) * halfSpan;
        const idx = i * 6;
        trailVerts[idx] = pt.x - bx;
        trailVerts[idx + 1] = pt.y - by;
        trailVerts[idx + 2] = -pt.z;
        trailVerts[idx + 3] = pt.x + bx;
        trailVerts[idx + 4] = pt.y + by;
        trailVerts[idx + 5] = -pt.z;
      }
      trailGeo.setDrawRange(0, (nPts - 1) * 6);
      trailGeo.attributes.position.needsUpdate = true;
    } else {
      trailGeo.setDrawRange(0, 0);
    }

    // Beach dog eagerly tracks incoming disc inside catch zone!
    const desiredDogX = Math.max(
      state.dogZone.x - state.dogZone.r * 0.82,
      Math.min(state.dogZone.x + state.dogZone.r * 0.82, d.x)
    );
    const dogDx = desiredDogX - state.dog.x;
    if (Math.abs(dogDx) > 0.08) state.dog.facing = dogDx > 0 ? 1 : -1;
    state.dog.x += dogDx * Math.min(1, dt * 6);

    // Check passing through each glowing 3D hoop!
    for (const rg of state.rings) {
      if (rg.hit) continue;
      if (prevZ <= rg.z && d.z >= rg.z) {
        const dist = Math.hypot(d.x - rg.x, d.y - rg.y);
        if (dist <= rg.r + 0.55) {
          rg.hit = true;
          state.throwRingsHit++;
          state.ringsCleared++;
          const comboMult = state.throwRingsHit;
          const pts = rg.pts * comboMult;
          state.score += pts;
          updateHud();

          if (rg.outerMat) {
            rg.outerMat.color.setHex(0x34f5a8);
            rg.outerMat.emissive.setHex(0x34f5a8);
            rg.outerMat.emissiveIntensity = 0.25;
            rg.discMat.opacity = 0.03;
          }
          spawn3DParticles(rg.x, rg.y, rg.z, new THREE.Color(rg.color).getHex(), 26);
          spawn3DRingFlash(rg.x, rg.y, rg.z, rg.r, new THREE.Color(rg.color).getHex());
          shell.sfx.chime(state.throwRingsHit * 3 + 2);
          showCallout(`✨ 穿环 x${comboMult}！+${pts}`, comboMult >= 2, 1.15);
        }
      }
    }

    // Check mid-air beach dog catch!
    const distToZone = Math.hypot(d.x - state.dogZone.x, d.z - state.dogZone.z);
    if (distToZone <= state.dogZone.r && d.y <= 2.35 && d.y >= 0.15 && d.z > state.dogZone.z - state.dogZone.r) {
      state.dog.x = d.x;
      state.dog.z = d.z;
      state.dog.jumpY = Math.max(0.65, d.y - 0.5);
      finishThrow(true);
      return;
    }

    // Ground/ocean landing or out of bounds
    if (d.y <= 0.12 || d.z > 68 || d.age > 4.5) {
      d.y = 0.12;
      finishThrow(false);
    }
  } else if (state.phase === 'resolve') {
    state.dog.jumpY = Math.max(0, state.dog.jumpY - dt * 2.0);
    state.resolveTimer -= dt;
    if (state.resolveTimer <= 0) {
      if (state.throwNum >= TOTAL_THROWS) {
        finishSession();
      } else {
        state.throwNum++;
        setupCourseForThrow(state.throwNum);
      }
    }
  }

  // ==================== POSITION 3D FRISBEE, TRAJECTORY PREVIEW & CHASE CAMERA ====================
  const isAiming = state.phase === 'aim' || state.phase === 'charging';

  if (isAiming) {
    // Held glossy 3D disc hovering right in front of thrower, banking visibly with wrist roll!
    discRoot.visible = true;
    const pullZ = state.phase === 'charging' ? (state.power - 0.3) * 0.65 : 0;
    discRoot.position.set(0, 1.55 + Math.sin(state.t * 3.2) * 0.04, -1.6 + pullZ);
    discBankGroup.rotation.set(0.14, -state.aimYaw, -state.bank * 0.58);
    discSpinMesh.rotation.y = state.t * 4.5;

    // 3D Dotted Trajectory Preview stepping through exact stepDiscAero physics!
    const sim = createDiscState(state.power, state.bank, state.aimYaw);
    for (let i = 0; i < PREVIEW_COUNT; i++) {
      stepDiscAero(sim, state.wind, 0.065);
      if (sim.y < 0.15) {
        for (let k = i; k < PREVIEW_COUNT; k++) previewOrbs[k].visible = false;
        break;
      }
      previewOrbs[i].visible = true;
      previewOrbs[i].position.set(sim.x, sim.y, -sim.z);
    }

    // Smooth tee camera looking down the sunny tropical beach
    const targetCamPos = new THREE.Vector3(state.bank * 0.65, 3.05, 4.4);
    const targetCamLook = new THREE.Vector3(state.bank * 1.4, 2.35, -26);
    camPosCur.lerp(targetCamPos, Math.min(1, dt * 6));
    camLookCur.lerp(targetCamLook, Math.min(1, dt * 7));
    camera.fov += (54 - camera.fov) * Math.min(1, dt * 6);
  } else if (state.disc) {
    for (const o of previewOrbs) o.visible = false;
    discRoot.visible = true;
    const d = state.disc;
    discRoot.position.set(d.x, Math.max(0.14, d.y), -d.z);
    const pitchVel = Math.atan2(d.vy, Math.max(2, d.vz)) * 0.5;
    discBankGroup.rotation.set(pitchVel, -Math.atan2(d.vx, Math.max(2, d.vz)) * 0.35, -d.bank * 0.58);
    discSpinMesh.rotation.y = d.rot;

    // Exhilarating 3D Chase Camera smoothly following the spinning frisbee!
    const chasePos = new THREE.Vector3(
      d.x * 0.72,
      Math.max(2.1, d.y + 1.65),
      Math.min(4.4, -d.z + 7.6)
    );
    const chaseLook = new THREE.Vector3(
      d.x * 0.92,
      Math.max(1.2, d.y * 0.85),
      -d.z - 14.0
    );
    camPosCur.lerp(chasePos, Math.min(1, dt * 5.5));
    camLookCur.lerp(chaseLook, Math.min(1, dt * 7.5));
    camera.fov += (60 - camera.fov) * Math.min(1, dt * 5);
  }

  camera.position.copy(camPosCur);
  camera.lookAt(camLookCur);
  camera.updateProjectionMatrix();
}

// ==================== 2D HUD OVERLAY (POWER BAR & RING SCORE TAGS) ====================
function renderHudOverlay() {
  hctx.clearRect(0, 0, W, H);
  if (!state.active) return;

  // Floating crisp score labels above unhit 3D hoops
  for (const rg of state.rings) {
    if (rg.hit) continue;
    const topWorld = new THREE.Vector3(rg.x, rg.y + rg.r + 0.55, -rg.z);
    const proj = topWorld.project(camera);
    if (proj.z < 1 && proj.z > -1) {
      const sx = (proj.x * 0.5 + 0.5) * W;
      const sy = (-proj.y * 0.5 + 0.5) * H;
      hctx.save();
      hctx.font = '900 14px -apple-system, sans-serif';
      hctx.textAlign = 'center';
      hctx.strokeStyle = 'rgba(7, 20, 30, 0.85)';
      hctx.lineWidth = 4;
      hctx.strokeText(`+${rg.pts}`, sx, sy);
      hctx.fillStyle = rg.color;
      hctx.fillText(`+${rg.pts}`, sx, sy);
      hctx.restore();
    }
  }

  // Catch zone label projected gently below 3D golden dog
  {
    const dogLbl = new THREE.Vector3(state.dogZone.x, 0.2, -state.dogZone.z + state.dogZone.r + 0.6).project(camera);
    if (dogLbl.z < 1 && dogLbl.z > -1) {
      const sx = (dogLbl.x * 0.5 + 0.5) * W;
      const sy = (-dogLbl.y * 0.5 + 0.5) * H;
      hctx.save();
      hctx.font = '800 12px -apple-system, sans-serif';
      hctx.textAlign = 'center';
      hctx.strokeStyle = 'rgba(6, 20, 28, 0.85)';
      hctx.lineWidth = 3.5;
      hctx.strokeText('🐕 萌犬接盘加分区', sx, sy);
      hctx.fillStyle = state.dog.caught ? '#fef08a' : '#99f6e4';
      hctx.fillText('🐕 萌犬接盘加分区', sx, sy);
      hctx.restore();
    }
  }

  // Bottom Throw Power Bar during aim/charging
  if (state.phase === 'aim' || state.phase === 'charging') {
    const mw = 276;
    const mx = (W - mw) / 2;
    const my = H - 82;
    hctx.save();
    hctx.fillStyle = 'rgba(10, 20, 32, 0.86)';
    hctx.strokeStyle = state.phase === 'charging' ? '#2dd4bf' : 'rgba(255,255,255,0.20)';
    hctx.lineWidth = 1.6;
    hctx.beginPath();
    hctx.roundRect(mx - 12, my - 26, mw + 24, 52, 12);
    hctx.fill();
    hctx.stroke();

    hctx.fillStyle = '#ccfbf1';
    hctx.font = '700 12px -apple-system, sans-serif';
    hctx.textAlign = 'center';
    hctx.fillText(
      state.phase === 'charging'
        ? `掷盘力度 ${Math.round(state.power * 100)}% — 松开甩出弧线飞盘！`
        : '调整倾角对齐 3D 光环 · 按住语音键横甩 / 空格蓄力掷出',
      W / 2,
      my - 8
    );

    hctx.fillStyle = 'rgba(255,255,255,0.12)';
    hctx.beginPath();
    hctx.roundRect(mx, my, mw, 14, 7);
    hctx.fill();

    const pg = hctx.createLinearGradient(mx, 0, mx + mw, 0);
    pg.addColorStop(0, '#38bdf8');
    pg.addColorStop(0.7, '#2dd4bf');
    pg.addColorStop(1, '#facc15');
    hctx.fillStyle = pg;
    hctx.beginPath();
    hctx.roundRect(mx, my, mw * state.power, 14, 7);
    hctx.fill();
    hctx.restore();
  }
}

// Initialize scenic beach course immediately for menu background
setupCourseForThrow(1);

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
