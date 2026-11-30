// Photorealistic Three.js 3D Tactical Range & Light Gun Engine (light-gun/scene3d.js)
// Powered by real local CC0 Poly Haven 3D glTF models, PBR maps, HDRIs & Three.js MIT animated GLBs:
// - Weapons: 7.62 Heavy Tactical LMG (bolt_action_rifle_7_62 + box mag + shroud + holographic red-dot)
//            & Full-Auto Service Machine Pistol (service_pistol with real reciprocating slide_a!)
// - Range Props: concrete_road_barrier, Barrel_01, wooden_military_crate, ammo_box,
//                metal_jerrycan_green, wine_bottles_01, caged_hanging_light
// - PBR Maps: hangar_concrete_floor, precast_concrete_wall, wood_plank_wall, rusty_metal_02
// - HDRI IBL: small_hangar_01, industrial_sunset_02_puresky, neon_photostudio
// - Animated Targets: Flamingo.glb, Parrot.glb, Stork.glb, Soldier.glb, RobotExpressive.glb

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const PH_CDN = 'https://dl.polyhaven.org/file/ph-assets';
// Poly Haven hosts shared .bin buffers under each model's master resolution folder and 1k textures under /Models/jpg/1k/
const PH_BIN_RES = {
  service_pistol: '4k',
  bolt_action_rifle_7_62: '8k',
  concrete_road_barrier: '8k',
  Barrel_01: '8k',
  wooden_military_crate: '4k',
  ammo_box: '4k',
  metal_jerrycan_green: '8k',
  wine_bottles_01: '8k',
  caged_hanging_light: '8k',
};
const THREE_GLB_CDN = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf';
const GLB_PATHS = {
  'Parrot.glb': `${THREE_GLB_CDN}/Parrot.glb`,
  'Flamingo.glb': `${THREE_GLB_CDN}/Flamingo.glb`,
  'Stork.glb': `${THREE_GLB_CDN}/Stork.glb`,
  'Soldier.glb': `${THREE_GLB_CDN}/Soldier.glb`,
  'RobotExpressive.glb': `${THREE_GLB_CDN}/RobotExpressive/RobotExpressive.glb`,
};

function makeBullseyeTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  // Brushed steel backing
  g.fillStyle = '#d4d8df';
  g.fillRect(0, 0, 512, 512);
  // Subtle metallic wear grain
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)';
    g.fillRect(Math.random() * 512, Math.random() * 512, 8 + Math.random() * 24, 1.5);
  }
  const rings = [
    [244, '#181c24'],
    [212, '#f8fafc'],
    [168, '#dc2626'],
    [122, '#f8fafc'],
    [76, '#dc2626'],
    [34, '#facc15'],
  ];
  for (const [r, col] of rings) {
    g.beginPath();
    g.arc(256, 256, r, 0, Math.PI * 2);
    g.fillStyle = col;
    g.fill();
  }
  // Crosshair ticks
  g.strokeStyle = 'rgba(15,23,42,0.45)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(256, 16); g.lineTo(256, 496);
  g.moveTo(16, 256); g.lineTo(496, 256);
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHostageTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 768;
  const g = c.getContext('2d');
  g.fillStyle = '#1e3a8a';
  g.fillRect(0, 0, 512, 768);
  g.strokeStyle = '#60a5fa';
  g.lineWidth = 18;
  g.strokeRect(14, 14, 484, 740);
  // Silhouette head + shoulders + raised hands
  g.fillStyle = '#93c5fd';
  g.beginPath();
  g.arc(256, 170, 74, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.roundRect(110, 265, 292, 340, 48);
  g.fill();
  // Caution banner
  g.fillStyle = '#0f172a';
  g.fillRect(42, 360, 428, 126);
  g.strokeStyle = '#38bdf8';
  g.lineWidth = 6;
  g.strokeRect(42, 360, 428, 126);
  g.fillStyle = '#ffffff';
  g.font = '900 58px -apple-system, sans-serif';
  g.textAlign = 'center';
  g.fillText('NO SHOOT', 256, 422);
  g.fillStyle = '#38bdf8';
  g.font = '800 34px -apple-system, sans-serif';
  g.fillText('勿射人质 · 停火', 256, 468);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBulletHoleTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const rad = g.createRadialGradient(64, 64, 4, 64, 64, 58);
  rad.addColorStop(0, 'rgba(5,5,8,0.98)');
  rad.addColorStop(0.26, 'rgba(20,22,26,0.92)');
  rad.addColorStop(0.45, 'rgba(130,136,146,0.55)');
  rad.addColorStop(0.75, 'rgba(30,32,36,0.22)');
  rad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMuzzleFlashTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  const cx = 128, cy = 128;
  const core = g.createRadialGradient(cx, cy, 2, cx, cy, 122);
  core.addColorStop(0, 'rgba(255,255,245,1)');
  core.addColorStop(0.22, 'rgba(255,220,120,0.95)');
  core.addColorStop(0.55, 'rgba(255,120,25,0.55)');
  core.addColorStop(1, 'rgba(255,60,0,0)');
  g.fillStyle = core;
  g.fillRect(0, 0, 256, 256);
  // Crisp star spikes
  g.save();
  g.translate(cx, cy);
  for (let i = 0; i < 8; i++) {
    g.rotate(Math.PI / 4);
    const spike = g.createLinearGradient(0, 0, 118, 0);
    spike.addColorStop(0, 'rgba(255,250,220,0.95)');
    spike.addColorStop(0.5, 'rgba(255,155,40,0.55)');
    spike.addColorStop(1, 'rgba(255,80,0,0)');
    g.fillStyle = spike;
    g.beginPath();
    g.moveTo(0, -11);
    g.lineTo(118, 0);
    g.lineTo(0, 11);
    g.closePath();
    g.fill();
  }
  g.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class TacticalRange3D {
  constructor(canvas, { onProgress } = {}) {
    this.canvas = canvas;
    this.onProgress = onProgress;
    this.ready = false;
    this.mode = 'arcade';
    this.weaponType = 'lmg'; // 'lmg' | 'smg'

    // Renderer with AAA ACES Filmic Tone Mapping + Soft Shadows
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c1320);
    this.scene.fog = new THREE.FogExp2(0x0c1320, 0.014);

    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.05, 160);
    this.camera.position.set(0, 1.62, 0.25);
    this.camera.lookAt(0, 1.48, -18);
    this.scene.add(this.camera);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();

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
    this.gltfLoader = new GLTFLoader(phManager);
    this.gltfLoader.setCrossOrigin('anonymous');
    this.hdrLoader = new HDRLoader();
    this.hdrLoader.setCrossOrigin('anonymous');
    this.texLoader = new THREE.TextureLoader();
    this.texLoader.setCrossOrigin('anonymous');

    // Shared procedural textures
    this.bullseyeTex = makeBullseyeTexture();
    this.hostageTex = makeHostageTexture();
    this.bulletHoleTex = makeBulletHoleTexture();
    this.muzzleTex = makeMuzzleFlashTexture();

    // Asset cache
    this.assets = {
      models: {},
      glbs: {},
      hdris: {},
      pbr: {},
      bottles: [],
    };

    // Scene groups
    this.arenaGroup = new THREE.Group();
    this.scene.add(this.arenaGroup);
    this.targetGroup = new THREE.Group();
    this.scene.add(this.targetGroup);
    this.fxGroup = new THREE.Group();
    this.scene.add(this.fxGroup);
    this.decalGroup = new THREE.Group();
    this.scene.add(this.decalGroup);
    this.envColliders = [];

    // Dynamic lighting
    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.85);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff4e0, 2.3);
    this.keyLight.position.set(8, 16, 10);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 55;
    this.keyLight.shadow.camera.left = -20;
    this.keyLight.shadow.camera.right = 20;
    this.keyLight.shadow.camera.top = 18;
    this.keyLight.shadow.camera.bottom = -10;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    this.rimLight.position.set(-12, 9, -24);
    this.scene.add(this.rimLight);

    // Camera-attached first-person weapon rig:
    // weaponPivot aligns its local -Z bore axis MATHEMATICALLY COLLINEAR with the exact 3D crosshair ray!
    // weaponRecoilGroup handles transient kickback/climb without breaking resting barrel-to-crosshair alignment.
    this.weaponPivot = new THREE.Group();
    this.weaponPivot.position.set(0.20, -0.20, -0.44);
    this.camera.add(this.weaponPivot);

    this.weaponRecoilGroup = new THREE.Group();
    this.weaponPivot.add(this.weaponRecoilGroup);
    this._basisMat = new THREE.Matrix4();
    this._upVec = new THREE.Vector3(0, 1, 0);
    this._zAxis = new THREE.Vector3();
    this._xAxis = new THREE.Vector3();
    this._yAxis = new THREE.Vector3();
    this._targetLocal = new THREE.Vector3();

    this.lmgRig = null;
    this.smgRig = null;
    this.activeRig = null;
    this.weaponParts = { lmgBolt: [], smgSlide: null, smgSlideBaseX: 0 };

    // Dynamic muzzle flash light & volumetric star attached directly on the bore axis (0, 0, -barrelLen)
    this.muzzleLight = new THREE.PointLight(0xff9b35, 0, 11, 1.8);
    this.weaponRecoilGroup.add(this.muzzleLight);
    this.muzzleAnchor = new THREE.Group();
    this.weaponRecoilGroup.add(this.muzzleAnchor);
    this._buildMuzzleFlashMesh();

    // Subtle under-barrel tactical red laser beam
    const laserMat = new THREE.LineBasicMaterial({
      color: 0xff2a3c,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
    });
    const laserGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -24),
    ]);
    this.laserLine = new THREE.Line(laserGeo, laserMat);
    this.scene.add(this.laserLine);

    // Shared geometries/materials for FX pools
    this.shellGeo = new THREE.CylinderGeometry(0.0052, 0.0056, 0.024, 8);
    this.shellMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      metalness: 0.92,
      roughness: 0.22,
    });
    this.sparkGeo = new THREE.BoxGeometry(0.032, 0.032, 0.14);
    this.shardGeo = new THREE.TetrahedronGeometry(0.045, 0);
    this.featherGeo = new THREE.PlaneGeometry(0.16, 0.07);
    this.smokeGeo = new THREE.DodecahedronGeometry(0.14, 0);
    this.smokeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.95,
      metalness: 0.02,
      transparent: true,
      opacity: 0.62,
    });
    this.decalGeo = new THREE.PlaneGeometry(0.14, 0.14);
    this.decalMat = new THREE.MeshBasicMaterial({
      map: this.bulletHoleTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    // Dynamic state
    this.targets = [];
    this.shells = [];
    this.tracers = [];
    this.rockets = [];
    this.explosions = [];
    this.particles = [];
    this.decals = [];
    this.mixers = [];
    this.raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._aimWorld = new THREE.Vector3(0, 1.5, -18);
    this._muzzleWorld = new THREE.Vector3();

    // Weapon animation spring state
    this.recoilZ = 0;
    this.recoilPitch = 0;
    this.recoilRoll = 0;
    this.slideKick = 0;
    this.muzzleTimer = 0;
    this.camShake = 0;
    this.elapsed = 0;
    this.smoothAimX = 0;
    this.smoothAimY = 0;
    this.firingHeat = 0;

    // Build instant fallback arena so first frame renders immediately while glTF/HDRIs load
    this._buildFallbackArena();
    this._buildFallbackWeapon();
  }

  _buildMuzzleFlashMesh() {
    const mat = new THREE.MeshBasicMaterial({
      map: this.muzzleTex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), mat);
    const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), mat);
    p2.rotation.z = Math.PI / 4;
    const p3 = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.34), mat);
    p3.rotation.y = Math.PI / 2;
    this.muzzleFlashGroup = new THREE.Group();
    this.muzzleFlashGroup.add(p1, p2, p3);
    this.muzzleFlashGroup.visible = false;
    this.muzzleAnchor.add(this.muzzleFlashGroup);
  }

  _buildFallbackArena() {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 56),
      new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.85, metalness: 0.1 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.arenaGroup.add(floor);
  }

  _buildFallbackWeapon() {
    const g = new THREE.Group();
    const gunMat = new THREE.MeshStandardMaterial({ color: 0x232830, metalness: 0.8, roughness: 0.3 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.45), gunMat);
    g.add(body);
    this.fallbackWeapon = g;
    this.weaponRecoilGroup.add(g);
  }

  async loadAllAssets() {
    let done = 0;
    const coreTotal = 10;
    const tick = (label, isCore = true) => {
      if (!isCore) return;
      done++;
      this.onProgress?.(Math.min(1, done / coreTotal), label);
    };

    const loadModel = (id, isCore = true) =>
      this.gltfLoader
        .loadAsync(`${PH_CDN}/Models/gltf/1k/${id}/${id}_1k.gltf`)
        .then((gltf) => {
          gltf.scene.traverse((o) => {
            if (o.isMesh) {
              o.castShadow = true;
              o.receiveShadow = true;
            }
          });
          this.assets.models[id] = gltf.scene;
          tick(`3D 模型: ${id}`, isCore);
        })
        .catch((e) => { console.warn('Model load fail:', id, e); tick(id, isCore); });

    const loadGlb = (name) =>
      this.gltfLoader
        .loadAsync(GLB_PATHS[name] || `${THREE_GLB_CDN}/${name}`)
        .then((gltf) => {
          gltf.scene.traverse((o) => {
            if (o.isMesh) {
              o.castShadow = true;
              o.receiveShadow = true;
            }
          });
          this.assets.glbs[name] = gltf;
        })
        .catch((e) => { console.warn('GLB load fail:', name, e); });

    const loadPbr = async (id, repeatX, repeatY, isCore = true) => {
      const loadTex = (channel, isSRGB) =>
        this.texLoader.loadAsync(`${PH_CDN}/Textures/jpg/1k/${id}/${id}_${channel}_1k.jpg`).then((t) => {
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.repeat.set(repeatX, repeatY);
          t.anisotropy = 8;
          if (isSRGB) t.colorSpace = THREE.SRGBColorSpace;
          return t;
        }).catch(() => null);
      const [map, normalMap, roughnessMap] = await Promise.all([
        loadTex('diff', true),
        loadTex('nor_gl', false),
        loadTex('rough', false),
      ]);
      this.assets.pbr[id] = { map, normalMap, roughnessMap };
      tick(`PBR 材质: ${id}`, isCore);
    };

    const loadHdri = (id, isCore = true) =>
      this.hdrLoader
        .loadAsync(`${PH_CDN}/HDRIs/hdr/1k/${id}_1k.hdr`)
        .then((hdrTex) => {
          hdrTex.mapping = THREE.EquirectangularReflectionMapping;
          const envRT = this.pmrem.fromEquirectangular(hdrTex);
          this.assets.hdris[id] = { envMap: envRT.texture, bgTex: hdrTex };
          tick(`HDRI 环境光: ${id}`, isCore);
        })
        .catch((e) => { console.warn('HDRI load fail:', id, e); tick(id, isCore); });

    const refreshWeaponView = () => {
      if (this.lmgRig) { this.weaponRecoilGroup.remove(this.lmgRig); this.lmgRig = null; }
      if (this.smgRig) { this.weaponRecoilGroup.remove(this.smgRig); this.smgRig = null; }
      this.weaponParts = { lmgBolt: [], smgSlide: null, smgSlideBaseX: 0 };
      this._buildWeaponRigs();
      this.setWeapon(this.weaponType);
    };

    // Stage 1: Critical first-screen weapons, main HDRI & concrete floor (fastest possible visual pop-in!)
    const coreFast = Promise.all([
      loadModel('bolt_action_rifle_7_62', true).then(refreshWeaponView),
      loadModel('service_pistol', true).then(refreshWeaponView),
      loadHdri('small_hangar_01', true).then(() => {
        const h = this.assets.hdris.small_hangar_01;
        if (h && this.mode === 'arcade') {
          this.scene.environment = h.envMap;
          this.scene.background = h.envMap;
        }
      }),
      loadPbr('hangar_concrete_floor', 6, 8, true),
    ]);

    // Stage 1b: Core range walls & props (loads right alongside Stage 1 without blocking weapon pop-in!)
    const coreProps = Promise.all([
      loadModel('concrete_road_barrier', true),
      loadModel('Barrel_01', true),
      loadModel('wooden_military_crate', true),
      loadModel('ammo_box', true),
      loadPbr('precast_concrete_wall', 6, 2, true),
      loadPbr('wood_plank_wall', 4, 1, true),
    ]).then(() => {
      refreshWeaponView();
      this.buildArena(this.mode);
    });

    // Resolve loader pill as soon as coreFast completes (or max 12s on slow links) so UI never hangs!
    await Promise.race([
      Promise.all([coreFast, coreProps]),
      new Promise((r) => setTimeout(r, 12000)),
    ]);
    refreshWeaponView();
    if (!this.ready) this.buildArena(this.mode);
    this.ready = true;

    // Stage 2: Stream extra props (bottles, lights, jerrycans), other modes' HDRIs & animated birds/soldiers in background!
    Promise.all([
      loadModel('metal_jerrycan_green', false),
      loadModel('wine_bottles_01', false),
      loadModel('caged_hanging_light', false),
      loadPbr('rusty_metal_02', 2, 2, false),
      loadHdri('industrial_sunset_02_puresky', false),
      loadHdri('neon_photostudio', false),
      loadGlb('Parrot.glb'),
      loadGlb('Flamingo.glb'),
      loadGlb('Stork.glb'),
      loadGlb('Soldier.glb'),
      loadGlb('RobotExpressive.glb'),
    ]).then(() => {
      this._extractBottleVariants();
      const hdriKey =
        this.mode === 'ducks'
          ? 'industrial_sunset_02_puresky'
          : this.mode === 'crisis'
            ? 'neon_photostudio'
            : 'small_hangar_01';
      const hdri = this.assets.hdris[hdriKey];
      if (hdri) {
        this.scene.environment = hdri.envMap;
        this.scene.background = this.mode === 'ducks' ? hdri.bgTex : hdri.envMap;
      }
    });
  }

  _extractBottleVariants() {
    const src = this.assets.models.wine_bottles_01;
    if (!src) return;
    src.children.forEach((child) => {
      const wrap = new THREE.Group();
      const c = child.clone(true);
      c.position.set(0, 0, 0);
      wrap.add(c);
      this.assets.bottles.push(wrap);
    });
  }

  _buildWeaponRigs() {
    if (this.fallbackWeapon) {
      this.weaponRecoilGroup.remove(this.fallbackWeapon);
      this.fallbackWeapon = null;
    }

    // 1) HEAVY TACTICAL MACHINE GUN (Poly Haven bolt_action_rifle_7_62 + realistic open-frame LMG kit!)
    const lmgGroup = new THREE.Group();
    const darkSteel = new THREE.MeshStandardMaterial({ color: 0x1e242d, metalness: 0.88, roughness: 0.28 });
    const matteRail = new THREE.MeshStandardMaterial({ color: 0x141820, metalness: 0.72, roughness: 0.42 });

    const rifleSrc = this.assets.models.bolt_action_rifle_7_62;
    if (rifleSrc) {
      const rifle = rifleSrc.clone(true);
      rifle.traverse((o) => {
        if (o.name === 'bolt_action_rifle_7_62_bullet_54mm') o.visible = false;
        if (o.name.includes('bolt_action_rifle_7_62_bolt')) {
          o.userData.baseX = o.position.x;
          this.weaponParts.lmgBolt.push(o);
        }
        if (o.isMesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      // Model barrel points +X -> rotate Y +90° so barrel points straight -Z!
      rifle.rotation.y = Math.PI / 2;
      rifle.scale.setScalar(0.95);
      rifle.position.set(0, -0.025, 0.08);
      lmgGroup.add(rifle);
    }

    // Sleek flush-mounted muzzle brake aligned strictly coaxial with the real 7.62 rifle barrel
    const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.0145, 0.075, 14), darkSteel);
    brake.rotation.x = Math.PI / 2;
    brake.position.set(0, 0.024, -0.52);
    lmgGroup.add(brake);

    // Under-receiver tactical olive ammo box (reusing real Poly Haven ammo_box!)
    if (this.assets.models.ammo_box) {
      const drum = this.assets.models.ammo_box.clone(true);
      drum.scale.set(0.46, 0.52, 0.38);
      drum.rotation.y = Math.PI / 2;
      drum.position.set(0.025, -0.115, -0.06);
      lmgGroup.add(drum);
    }

    // Brass cartridge belt feeding from olive ammo box into the receiver!
    for (let i = 0; i < 7; i++) {
      const cartridge = new THREE.Mesh(this.shellGeo, this.shellMat);
      cartridge.rotation.z = Math.PI / 2;
      cartridge.position.set(0.028, -0.055 + i * 0.012, -0.05 - i * 0.003);
      lmgGroup.add(cartridge);
    }

    // Tactical laser-pointer module mounted sleekly along side of handguard
    const peq = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.014, 0.052), matteRail);
    peq.position.set(-0.02, 0.024, -0.25);
    const peqLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.003, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2a44 })
    );
    peqLed.position.set(-0.02, 0.024, -0.278);
    lmgGroup.add(peq, peqLed);

    // Center barrel bore strictly on local (x=0, y=0, -z) so barrel, laser & crosshair are 100% collinear!
    lmgGroup.position.set(0, -0.024, 0);
    this.lmgRig = lmgGroup;
    this.weaponRecoilGroup.add(lmgGroup);

    // 2) FULL-AUTO TACTICAL MACHINE PISTOL (Poly Haven service_pistol with real reciprocating slide!)
    const smgGroup = new THREE.Group();
    const pistolSrc = this.assets.models.service_pistol;
    if (pistolSrc) {
      const pistol = pistolSrc.clone(true);
      pistol.traverse((o) => {
        if (
          o.name.includes('_b') ||
          o.name.includes('magazine') ||
          o.name.includes('bullet')
        ) {
          o.visible = false;
        }
        if (o.name === 'service_pistol_slide_a') {
          this.weaponParts.smgSlide = o;
          this.weaponParts.smgSlideBaseX = o.position.x;
        }
        if (o.isMesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      pistol.rotation.y = Math.PI / 2;
      pistol.scale.setScalar(2.05);
      pistol.position.set(0, -0.08, 0.06);
      smgGroup.add(pistol);
    }
    // Flush-aligned cylindrical tactical suppressor + extended mag + crisp glowing tritium iron-sight dots
    const comp = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.16, 16), darkSteel);
    comp.rotation.x = Math.PI / 2;
    comp.position.set(0, 0.052, -0.35);
    const extMag = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.042), matteRail);
    extMag.rotation.x = 0.22;
    extMag.position.set(0, -0.17, 0.11);
    const tritiumL = new THREE.Mesh(new THREE.SphereGeometry(0.0024, 8, 8), new THREE.MeshBasicMaterial({ color: 0x34f5a8 }));
    tritiumL.position.set(-0.006, 0.081, 0.068);
    const tritiumR = tritiumL.clone();
    tritiumR.position.x = 0.006;
    smgGroup.add(comp, extMag, tritiumL, tritiumR);

    // Center pistol bore strictly on local (x=0, y=0, -z) for razor-straight collinear aim!
    smgGroup.position.set(0, -0.052, 0);
    this.smgRig = smgGroup;
    this.weaponRecoilGroup.add(smgGroup);
  }

  setWeapon(type) {
    this.weaponType = type === 'smg' ? 'smg' : 'lmg';
    if (this.lmgRig) this.lmgRig.visible = this.weaponType === 'lmg';
    if (this.smgRig) this.smgRig.visible = this.weaponType === 'smg';
    if (this.weaponType === 'lmg') {
      this.muzzleAnchor.position.set(0, 0, -0.57);
      this.muzzleLight.position.set(0, 0.02, -0.62);
    } else {
      this.muzzleAnchor.position.set(0, 0, -0.44);
      this.muzzleLight.position.set(0, 0.02, -0.49);
    }
  }

  _clearGroup(group) {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  _makePbrMaterial(pbrKey, fallbackColor, roughness = 0.78, metalness = 0.08) {
    const p = this.assets.pbr[pbrKey];
    const cfg = { color: p?.map ? 0xffffff : fallbackColor, roughness, metalness };
    if (p?.map) cfg.map = p.map;
    if (p?.normalMap) {
      cfg.normalMap = p.normalMap;
      cfg.normalScale = new THREE.Vector2(1.15, 1.15);
    }
    if (p?.roughnessMap) cfg.roughnessMap = p.roughnessMap;
    return new THREE.MeshStandardMaterial(cfg);
  }

  _placeProp(modelKey, x, y, z, rotY = 0, scale = 1, collide = true) {
    const src = this.assets.models[modelKey];
    if (!src) return null;
    const obj = src.clone(true);
    obj.position.set(x, y, z);
    obj.rotation.y = rotY;
    obj.scale.setScalar(scale);
    this.arenaGroup.add(obj);
    if (collide) this.envColliders.push(obj);
    return obj;
  }

  buildArena(mode) {
    this.mode = mode;
    this._clearGroup(this.arenaGroup);
    this._clearGroup(this.decalGroup);
    this.decals = [];
    this.envColliders = [];
    this.clearTargets();

    // 1) Set HDRI IBL + Skybox + Atmospheric Lighting per mode
    const hdriKey =
      mode === 'ducks'
        ? 'industrial_sunset_02_puresky'
        : mode === 'crisis'
          ? 'neon_photostudio'
          : 'small_hangar_01';
    const hdri = this.assets.hdris[hdriKey];
    if (hdri) {
      this.scene.environment = hdri.envMap;
      this.scene.background = mode === 'ducks' ? hdri.bgTex : hdri.envMap;
      this.scene.backgroundBlurriness = mode === 'ducks' ? 0.02 : 0.14;
      this.scene.backgroundIntensity = mode === 'crisis' ? 0.48 : mode === 'ducks' ? 1.05 : 0.65;
    }

    if (mode === 'ducks') {
      this.scene.fog = new THREE.FogExp2(0xd89f6d, 0.009);
      this.renderer.toneMappingExposure = 1.1;
      this.keyLight.color.setHex(0xffd296);
      this.keyLight.intensity = 2.8;
      this.keyLight.position.set(-14, 18, 8);
      this.hemiLight.color.setHex(0xfef3c7);
      this.hemiLight.groundColor.setHex(0x3f4c36);
      this.hemiLight.intensity = 0.9;
      this.rimLight.color.setHex(0xf97316);
      this.rimLight.intensity = 0.8;
    } else if (mode === 'crisis') {
      this.scene.fog = new THREE.FogExp2(0x0b0a1d, 0.02);
      this.renderer.toneMappingExposure = 1.2;
      this.keyLight.color.setHex(0x88d8ff);
      this.keyLight.intensity = 1.65;
      this.keyLight.position.set(6, 14, 6);
      this.hemiLight.color.setHex(0x7c3aed);
      this.hemiLight.groundColor.setHex(0x0f172a);
      this.hemiLight.intensity = 0.75;
      this.rimLight.color.setHex(0xec4899);
      this.rimLight.intensity = 2.1;
    } else {
      this.scene.fog = new THREE.FogExp2(0x111722, 0.015);
      this.renderer.toneMappingExposure = 1.15;
      this.keyLight.color.setHex(0xfff1dc);
      this.keyLight.intensity = 2.45;
      this.keyLight.position.set(6, 16, 10);
      this.hemiLight.color.setHex(0xcbd5e1);
      this.hemiLight.groundColor.setHex(0x1e2530);
      this.hemiLight.intensity = 0.85;
      this.rimLight.color.setHex(0x38bdf8);
      this.rimLight.intensity = 1.05;
    }

    // 2) Floor with real Poly Haven PBR concrete / expansive sunlit outdoor range meadow
    const floorMat =
      mode === 'ducks'
        ? this._makePbrMaterial('hangar_concrete_floor', 0x4b533b, 0.94, 0.04)
        : this._makePbrMaterial('hangar_concrete_floor', 0x2c3440, 0.82, 0.12);
    if (mode === 'ducks') floorMat.color.setHex(0x888367);
    const floorW = mode === 'ducks' ? 240 : 54;
    const floorD = mode === 'ducks' ? 240 : 64;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(floorW, floorD), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, mode === 'ducks' ? -100 : -24);
    floor.receiveShadow = true;
    this.arenaGroup.add(floor);
    this.envColliders.push(floor);

    // 3) Wooden shooting booth counter directly in front of player!
    const benchMat = this._makePbrMaterial('wood_plank_wall', 0x5c3e26, 0.74, 0.05);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.1, 0.72), benchMat);
    bench.position.set(0, 0.96, -1.18);
    bench.receiveShadow = true;
    bench.castShadow = true;
    this.arenaGroup.add(bench);
    // Ammo box resting on left side of the shooting bench for authentic tactile depth!
    this._placeProp('ammo_box', -0.92, 1.01, -1.16, 0.35, 1.05, false);

    // 4) Mode-specific architecture & Poly Haven 3D prop staging
    const wallMat = this._makePbrMaterial('precast_concrete_wall', 0x3b424d, 0.86, 0.06);
    if (mode === 'arcade' || mode === 'crisis') {
      // Backstop bullet-trap concrete wall + side tactical range baffles
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(30, 10, 0.8), wallMat);
      backWall.position.set(0, 5, -30);
      backWall.receiveShadow = true;
      this.arenaGroup.add(backWall);
      this.envColliders.push(backWall);

      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.8, 10, 36), wallMat);
      leftWall.position.set(-13.5, 5, -14);
      leftWall.receiveShadow = true;
      this.arenaGroup.add(leftWall);
      this.envColliders.push(leftWall);

      const rightWall = leftWall.clone();
      rightWall.position.x = 13.5;
      this.arenaGroup.add(rightWall);
      this.envColliders.push(rightWall);

      // Enclosed industrial steel ceiling slab above overhead trusses
      const ceiling = new THREE.Mesh(
        new THREE.PlaneGeometry(30, 38),
        new THREE.MeshStandardMaterial({ color: mode === 'crisis' ? 0x0b0e18 : 0x1b212c, roughness: 0.85, metalness: 0.35 })
      );
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.set(0, 7.9, -14);
      this.arenaGroup.add(ceiling);

      // Overhead ceiling steel girders + Poly Haven caged_hanging_light fixtures
      const beamMat = this._makePbrMaterial('rusty_metal_02', 0x262c36, 0.55, 0.7);
      for (const bz of [-8, -16, -24]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(27, 0.38, 0.42), beamMat);
        beam.position.set(0, 7.6, bz);
        this.arenaGroup.add(beam);
        this._placeProp('caged_hanging_light', -4.2, 7.45, bz, 0, 1.1, false);
        this._placeProp('caged_hanging_light', 4.2, 7.45, bz, 0, 1.1, false);

        const lampColor = mode === 'crisis' ? (bz === -16 ? 0xec4899 : 0x38bdf8) : 0xffe9c7;
        const pl = new THREE.PointLight(lampColor, mode === 'crisis' ? 14 : 18, 22, 1.7);
        pl.position.set(0, 6.4, bz);
        this.arenaGroup.add(pl);
      }

      // Distance lane stripe markers on floor (10M / 18M / 25M)
      const stripeMat = new THREE.MeshBasicMaterial({
        color: mode === 'crisis' ? 0x38e8ff : 0xfacc15,
        transparent: true,
        opacity: 0.42,
      });
      for (const lz of [-9.5, -17.5, -24.5]) {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(24, 0.14), stripeMat);
        line.rotation.x = -Math.PI / 2;
        line.position.set(0, 0.012, lz);
        this.arenaGroup.add(line);
      }

      // Real Poly Haven 3D cover layout (Concrete Jersey barriers, Oil Barrels, Military Crates, Jerrycans!)
      this._placeProp('concrete_road_barrier', -5.4, 0, -10.5, 0.12, 1.25);
      this._placeProp('concrete_road_barrier', 5.2, 0, -11.2, -0.14, 1.25);
      this._placeProp('concrete_road_barrier', 0.0, 0, -16.8, 0.02, 1.35);
      this._placeProp('concrete_road_barrier', -7.8, 0, -19.5, 0.25, 1.3);
      this._placeProp('concrete_road_barrier', 7.6, 0, -19.2, -0.22, 1.3);

      this._placeProp('Barrel_01', -3.2, 0, -12.4, 0.4, 1.2);
      this._placeProp('Barrel_01', 3.4, 0, -13.0, 1.8, 1.2);
      this._placeProp('Barrel_01', -8.8, 0, -14.2, 2.2, 1.25);
      this._placeProp('Barrel_01', 8.9, 0, -15.4, 0.9, 1.25);

      this._placeProp('wooden_military_crate', -1.8, 0, -13.8, 0.18, 1.35);
      this._placeProp('wooden_military_crate', 4.6, 0, -18.0, -0.28, 1.45);
      this._placeProp('wooden_military_crate', -5.6, 0, -22.8, 0.15, 1.5);
      this._placeProp('metal_jerrycan_green', -2.3, 0.56, -13.8, 0.6, 1.15);
      this._placeProp('metal_jerrycan_green', 6.2, 0, -12.2, -0.8, 1.2);
      this._placeProp('ammo_box', 5.0, 0.60, -17.9, 0.4, 1.5);
    } else {
      // Outdoor Golden-Hour 3D Wing-Shooting Range (Ducks/Birds)
      for (let i = -3; i <= 3; i++) {
        this._placeProp('concrete_road_barrier', i * 3.8, 0, -13.5, 0, 1.15);
      }
      this._placeProp('wooden_military_crate', -6.5, 0, -9.0, 0.4, 1.3);
      this._placeProp('wooden_military_crate', 6.8, 0, -9.2, -0.35, 1.3);
      this._placeProp('Barrel_01', -8.2, 0, -10.5, 0.2, 1.2);
      this._placeProp('Barrel_01', 8.4, 0, -10.4, 1.2, 1.2);
    }
  }

  clearTargets() {
    for (const t of this.targets) {
      this.targetGroup.remove(t.root);
      if (t.mixer) {
        const idx = this.mixers.indexOf(t.mixer);
        if (idx >= 0) this.mixers.splice(idx, 1);
      }
    }
    this.targets = [];
  }

  // ==================== 3D TARGET FACTORIES ====================

  _registerTarget(target) {
    this.targetGroup.add(target.root);
    this.targets.push(target);
    return target;
  }

  spawnSteelBullseye() {
    const root = new THREE.Group();
    const lanes = [-7.2, -4.4, -1.6, 1.8, 4.6, 7.4];
    const zDepth = -(9.5 + Math.random() * 14.5);
    const x = lanes[Math.floor(Math.random() * lanes.length)] + (Math.random() - 0.5) * 1.4;

    // Steel pole + hinged circular bullseye plate
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.35 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.55, 10), poleMat);
    pole.position.y = 0.77;
    pole.castShadow = true;
    root.add(pole);

    const radius = 0.58 + Math.random() * 0.16;
    const plateMat = new THREE.MeshStandardMaterial({
      map: this.bullseyeTex,
      metalness: 0.45,
      roughness: 0.42,
    });
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.055, 28), plateMat);
    plate.rotation.x = Math.PI / 2;
    plate.position.y = 1.65;
    plate.castShadow = true;
    plate.receiveShadow = true;
    root.add(plate);

    // Outer steel rim ring
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.032, 10, 28),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.9, roughness: 0.25 })
    );
    rim.position.y = 1.65;
    root.add(rim);

    // Pop-up hinge starts tilted flat and springs upright!
    root.position.set(x, 0, zDepth);
    root.rotation.x = -Math.PI * 0.48;

    return this._registerTarget({
      kind: 'bullseye',
      root,
      hitMeshes: [plate, rim],
      centerLocalY: 1.65,
      hitRadius: radius,
      hp: 1,
      points: 150,
      color: 0xfacc15,
      vx: (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 2.2),
      vy: 0,
      vz: 0,
      ttl: 4.5,
      age: 0,
      dead: false,
      knockingDown: false,
      knockT: 0,
      springIn: 1,
    });
  }

  spawnGlassBottle() {
    const spots = [
      [-3.2, 1.06, -12.4],
      [3.4, 1.06, -13.0],
      [-5.4, 1.04, -10.5],
      [5.2, 1.04, -11.2],
      [0.0, 1.12, -16.8],
      [-1.8, 0.57, -13.8],
      [4.6, 0.61, -18.0],
    ];
    const [x, y, z] = spots[Math.floor(Math.random() * spots.length)];
    const jitterX = (Math.random() - 0.5) * 0.4;

    const root = new THREE.Group();
    let meshObj;
    if (this.assets.bottles.length > 0) {
      meshObj = this.assets.bottles[Math.floor(Math.random() * this.assets.bottles.length)].clone(true);
      meshObj.scale.setScalar(2.35);
    } else {
      meshObj = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.11, 0.72, 14),
        new THREE.MeshStandardMaterial({ color: 0x10b981, metalness: 0.1, roughness: 0.12, transparent: true, opacity: 0.85 })
      );
      meshObj.position.y = 0.36;
    }
    // Subtle glowing highlight ring at base so bottles pop clearly in range depth!
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.14, 0.22, 20),
      new THREE.MeshBasicMaterial({ color: 0x34f5a8, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    root.add(meshObj, ring);

    // Invisible generous collider cylinder for fast full-auto satisfaction
    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.85, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    col.position.y = 0.42;
    root.add(col);
    root.position.set(x + jitterX, y, z);

    return this._registerTarget({
      kind: 'bottle',
      root,
      hitMeshes: [col, meshObj],
      centerLocalY: 0.42,
      hitRadius: 0.34,
      hp: 1,
      points: 220,
      color: 0x34f5a8,
      vx: 0,
      vy: 0,
      vz: 0,
      ttl: 5.5,
      age: 0,
      dead: false,
    });
  }

  spawnClayPigeon() {
    const fromLeft = Math.random() < 0.5;
    const root = new THREE.Group();
    const discMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0x7c2d12,
      emissiveIntensity: 0.35,
      roughness: 0.42,
      metalness: 0.15,
    });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, 0.11, 20), discMat);
    const col = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 10), new THREE.MeshBasicMaterial({ visible: false }));
    root.add(disc, col);
    root.position.set(fromLeft ? -11.5 : 11.5, 1.3 + Math.random() * 0.8, -(14 + Math.random() * 9));

    return this._registerTarget({
      kind: 'clay',
      root,
      hitMeshes: [col, disc],
      centerLocalY: 0,
      hitRadius: 0.52,
      hp: 1,
      points: 260,
      color: 0xfb923c,
      vx: (fromLeft ? 1 : -1) * (6.8 + Math.random() * 4.2),
      vy: 6.4 + Math.random() * 2.4,
      vz: 0,
      gravity: -7.6,
      ttl: 4.5,
      age: 0,
      dead: false,
    });
  }

  spawnHostage() {
    const root = new THREE.Group();
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 1.32, 0.06),
      new THREE.MeshStandardMaterial({ map: this.hostageTex, roughness: 0.55 })
    );
    board.position.y = 1.22;
    board.castShadow = true;
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.65, 8),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.35 })
    );
    pole.position.y = 0.32;
    root.add(board, pole);
    root.position.set((Math.random() - 0.5) * 11, 0, -(10 + Math.random() * 9));
    root.rotation.x = -Math.PI * 0.48;

    return this._registerTarget({
      kind: 'civilian',
      root,
      hitMeshes: [board],
      centerLocalY: 1.22,
      hitRadius: 0.55,
      hp: 1,
      points: 0,
      color: 0x38bdf8,
      vx: (Math.random() - 0.5) * 1.4,
      vy: 0,
      vz: 0,
      ttl: 3.1,
      age: 0,
      dead: false,
      springIn: 1,
    });
  }

  spawnFlyingBird(wave = 1) {
    const species = [
      { file: 'Flamingo.glb', scale: 0.021, pts: 240, col: 0xfb7185, name: '火烈鸟' },
      { file: 'Parrot.glb', scale: 0.024, pts: 340, col: 0xfacc15, name: '金彩鹦鹉' },
      { file: 'Stork.glb', scale: 0.019, pts: 200, col: 0xe2e8f0, name: '荒野白鹳' },
    ];
    const sp = species[Math.floor(Math.random() * species.length)];
    const fromLeft = Math.random() < 0.5;
    const zDepth = -(12 + Math.random() * 11);
    const speed = 4.6 + wave * 1.15 + Math.random() * 2.4;

    const root = new THREE.Group();
    let mixer = null;
    const gltf = this.assets.glbs[sp.file];
    if (gltf) {
      const bird = gltf.scene.clone(true);
      bird.scale.setScalar(sp.scale);
      bird.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
      root.add(bird);
      if (gltf.animations?.length) {
        mixer = new THREE.AnimationMixer(bird);
        const action = mixer.clipAction(gltf.animations[0]);
        action.timeScale = 1.25 + Math.random() * 0.35;
        action.play();
        this.mixers.push(mixer);
      }
    } else {
      const fallback = new THREE.Mesh(
        new THREE.ConeGeometry(0.4, 1.2, 8),
        new THREE.MeshStandardMaterial({ color: sp.col })
      );
      fallback.rotation.x = Math.PI / 2;
      root.add(fallback);
    }

    const col = new THREE.Mesh(new THREE.SphereGeometry(1.08, 10, 10), new THREE.MeshBasicMaterial({ visible: false }));
    root.add(col);
    root.position.set(fromLeft ? -13.5 : 13.5, 2.3 + Math.random() * 3.1, zDepth);

    const vx = (fromLeft ? 1 : -1) * speed;
    const vy = (Math.random() - 0.4) * 1.4;
    root.rotation.y = Math.atan2(vx, 0.2);

    return this._registerTarget({
      kind: 'duck',
      root,
      hitMeshes: [col],
      centerLocalY: 0,
      hitRadius: 1.08,
      hp: 1,
      points: sp.pts,
      color: sp.col,
      vx,
      vy,
      vz: (Math.random() - 0.5) * 0.9,
      ttl: 6.8,
      age: 0,
      dead: false,
      mixer,
      swoopFreq: 1.6 + Math.random() * 1.5,
    });
  }

  spawnCrisisEnemy(score = 0) {
    const useSoldier = Math.random() < 0.62;
    const file = useSoldier ? 'Soldier.glb' : 'RobotExpressive.glb';
    const gltf = this.assets.glbs[file];
    const root = new THREE.Group();
    let mixer = null;

    if (gltf) {
      const clone = SkeletonUtils.clone(gltf.scene);
      // Explicit world-unit calibrated scale (Soldier.glb = ~1.8m @ 1.0; RobotExpressive.glb = ~4.4m @ 1.0)
      // plus frustumCulled=false so SkinnedMeshes NEVER disappear under skeletal animation!
      clone.scale.setScalar(useSoldier ? 1.18 : 0.46);
      if (useSoldier) clone.rotation.y = Math.PI; // Soldier faces -Z by default -> face +Z toward player!
      clone.traverse((o) => {
        if (o.isMesh || o.isSkinnedMesh) {
          o.frustumCulled = false;
          o.castShadow = true;
          o.receiveShadow = true;
          if (o.material && o.material.isMeshStandardMaterial) {
            o.material = o.material.clone();
            if (o.name.includes('visor')) {
              o.material.emissive = new THREE.Color(0xff2a55);
              o.material.emissiveIntensity = 1.4;
            } else {
              o.material.emissive = new THREE.Color(useSoldier ? 0x162540 : 0x2a1448);
              o.material.emissiveIntensity = 0.28;
            }
          }
        }
      });
      root.add(clone);

      if (gltf.animations?.length) {
        mixer = new THREE.AnimationMixer(clone);
        const clip =
          gltf.animations.find((a) => /run|walk/i.test(a.name)) ||
          gltf.animations.find((a) => /idle/i.test(a.name)) ||
          gltf.animations[0];
        const act = mixer.clipAction(clip);
        act.play();
        mixer.update(0.01);
        this.mixers.push(mixer);
      }
    } else {
      const fallback = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.32, 1.1, 6, 12),
        new THREE.MeshStandardMaterial({ color: 0xc084fc, metalness: 0.6, roughness: 0.3 })
      );
      fallback.position.y = 0.95;
      root.add(fallback);
    }

    // Separate Headshot & Body Hit Colliders (accurate FPS hitboxes!)
    const headCol = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 10), new THREE.MeshBasicMaterial({ visible: false }));
    headCol.position.y = 1.82;
    headCol.userData.isHead = true;
    const bodyCol = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.42, 1.42, 10), new THREE.MeshBasicMaterial({ visible: false }));
    bodyCol.position.y = 0.92;
    root.add(headCol, bodyCol);

    // Threat lock-on laser ring hovering around enemy head!
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const threatRing = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 24), ringMat);
    threatRing.position.set(0, 1.82, 0.3);
    root.add(threatRing);

    const spots = [
      [-5.6, -11.5],
      [-2.2, -14.5],
      [2.4, -14.2],
      [5.8, -11.8],
      [0.0, -15.2],
      [-4.2, -17.8],
      [4.4, -17.6],
    ];
    const [sx, sz] = spots[Math.floor(Math.random() * spots.length)];
    root.position.set(sx + (Math.random() - 0.5) * 1.1, 0, sz);

    const lockTime = Math.max(2.2, 3.9 - score / 6500);
    return this._registerTarget({
      kind: 'bot',
      root,
      hitMeshes: [headCol, bodyCol],
      headMesh: headCol,
      threatRing,
      ringMat,
      centerLocalY: 1.4,
      hitRadius: 0.58,
      hp: 3,
      points: 280,
      color: 0xc084fc,
      vx: (Math.random() - 0.5) * 2.0,
      vy: 0,
      vz: 0.85 + Math.random() * 0.65,
      ttl: lockTime,
      maxTtl: lockTime,
      age: 0,
      dead: false,
      mixer,
    });
  }

  // ==================== 3D BALLISTICS, RECOIL & FX ====================

  /**
   * Perform true 3D raycast from camera through screen pixel (aimX, aimY).
   * Returns { hitTarget, isHeadshot, hitPoint, envHit } and spawns 3D tracer, muzzle flash, brass shell, and impact FX!
   */
  fireRound(aimX, aimY, W, H, isAuto = false) {
    this._ndc.set((aimX / W) * 2 - 1, -(aimY / H) * 2 + 1);
    this.raycaster.setFromCamera(this._ndc, this.camera);

    // 1) Kick 3D weapon recoil, slide/bolt blowback & muzzle light
    const isLmg = this.weaponType === 'lmg';
    this.recoilZ = Math.min(0.11, this.recoilZ + (isLmg ? 0.052 : 0.036));
    this.recoilPitch = Math.min(0.22, this.recoilPitch + (isLmg ? 0.085 : 0.055));
    this.recoilRoll = (Math.random() - 0.5) * (isLmg ? 0.09 : 0.06);
    this.slideKick = 1.0;
    this.muzzleTimer = 0.055;
    this.camShake = Math.min(0.032, this.camShake + (isLmg ? 0.011 : 0.006));
    this.firingHeat = Math.min(1, this.firingHeat + 0.14);

    if (this.muzzleFlashGroup) {
      this.muzzleFlashGroup.visible = true;
      this.muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2;
      const sc = (isLmg ? 1.15 : 0.82) * (0.85 + Math.random() * 0.35);
      this.muzzleFlashGroup.scale.setScalar(sc);
    }
    this.muzzleLight.intensity = isLmg ? 18 : 13;

    // 2) Eject real 3D spinning brass shell casing from right side of weapon!
    this._spawnBrassShell();

    // 3) Check hits against all active 3D targets first
    const allHitMeshes = [];
    const meshToTarget = new Map();
    for (const t of this.targets) {
      if (t.dead || t.knockingDown) continue;
      for (const m of t.hitMeshes) {
        allHitMeshes.push(m);
        meshToTarget.set(m, t);
        m.traverse((sub) => { if (sub.isMesh) meshToTarget.set(sub, t); });
      }
    }

    const hits = this.raycaster.intersectObjects(allHitMeshes, true);
    let hitTarget = null;
    let isHeadshot = false;
    let isBullseye = false;
    let hitPoint = null;

    if (hits.length > 0) {
      // Check if headshot collider was hit among close hits
      const first = hits[0];
      hitTarget = meshToTarget.get(first.object);
      hitPoint = first.point.clone();

      for (const h of hits) {
        if (meshToTarget.get(h.object) === hitTarget && h.object.userData?.isHead) {
          isHeadshot = true;
          hitPoint = h.point.clone();
          break;
        }
      }
      if (hitTarget && hitTarget.kind === 'bullseye') {
        const centerWorld = new THREE.Vector3(0, hitTarget.centerLocalY, 0).applyMatrix4(hitTarget.root.matrixWorld);
        if (hitPoint.distanceTo(centerWorld) < hitTarget.hitRadius * 0.38) {
          isBullseye = true;
        }
      }
    }

    // 4) Environment raycast for bullet decals & spark impact when missing targets
    let envHit = null;
    if (!hitPoint) {
      const envHits = this.raycaster.intersectObjects(this.envColliders, true);
      if (envHits.length > 0) {
        envHit = envHits[0];
        hitPoint = envHit.point.clone();
        this._spawnBulletDecal(envHit);
        this.spawnImpactSparks(hitPoint, 0xffd580, 6);
      } else {
        hitPoint = this.raycaster.ray.origin.clone().addScaledVector(this.raycaster.ray.direction, 36);
      }
    }

    // 5) Glowing 3D Tracer round from gun muzzle to impact point!
    this.muzzleAnchor.getWorldPosition(this._muzzleWorld);
    this._spawnTracer(this._muzzleWorld, hitPoint, isHeadshot || isBullseye ? 0xfde047 : 0xffb347);

    // 6) Immediate hit impact FX on targets
    if (hitTarget) {
      if (hitTarget.kind === 'bottle') {
        this.spawnGlassShatter(hitPoint, 0x6ee7b7);
      } else if (hitTarget.kind === 'duck') {
        this.spawnFeathers(hitPoint, hitTarget.color);
      } else if (hitTarget.kind === 'clay') {
        this.spawnImpactSparks(hitPoint, 0xf97316, 18);
      } else {
        this.spawnImpactSparks(hitPoint, isHeadshot || isBullseye ? 0xfde047 : 0x38e8ff, isHeadshot || isBullseye ? 20 : 11);
      }
    }

    return { hitTarget, isHeadshot, isBullseye, hitPoint };
  }

  /**
   * Launch a real 3D High-Explosive Rocket along the exact collinear bore-to-crosshair line!
   * Flies at 34 m/s leaving billowing 3D white exhaust smoke, then detonates in a huge 3D fireball
   * with shockwave ring, dynamic explosion PointLight, heavy camera shake, and 5.4m AOE blast!
   */
  fireRocket(aimX, aimY, W, H, onDetonate) {
    this._ndc.set((aimX / W) * 2 - 1, -(aimY / H) * 2 + 1);
    this.raycaster.setFromCamera(this._ndc, this.camera);

    // Determine exact 3D impact point along crosshair ray (closest target OR concrete/prop collider)
    const allHitMeshes = [];
    for (const t of this.targets) {
      if (t.dead || t.knockingDown) continue;
      allHitMeshes.push(...t.hitMeshes);
    }
    const targetHits = this.raycaster.intersectObjects(allHitMeshes, true);
    const envHits = this.raycaster.intersectObjects(this.envColliders, true);
    let dest = this.raycaster.ray.origin.clone().addScaledVector(this.raycaster.ray.direction, 26);
    if (targetHits.length > 0 && (!envHits.length || targetHits[0].distance <= envHits[0].distance)) {
      dest = targetHits[0].point.clone();
    } else if (envHits.length > 0) {
      dest = envHits[0].point.clone();
    }

    // Heavy launcher kick & bright backblast muzzle flash
    this.recoilZ = 0.14;
    this.recoilPitch = 0.24;
    this.recoilRoll = (Math.random() - 0.5) * 0.08;
    this.slideKick = 1.0;
    this.muzzleTimer = 0.11;
    this.camShake = 0.028;
    if (this.muzzleFlashGroup) {
      this.muzzleFlashGroup.visible = true;
      this.muzzleFlashGroup.scale.setScalar(1.9);
      this.muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2;
    }
    this.muzzleLight.intensity = 28;

    // Build realistic 3D HE Rocket warhead mesh (olive body + red-tip warhead + steel tail fins + thruster glow)
    const rocketGroup = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3f4f38, metalness: 0.45, roughness: 0.42 });
    const tipMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.35, roughness: 0.35 });
    const finMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.3 });

    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.46, 12), bodyMat);
    tube.rotation.x = Math.PI / 2;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.056, 0.22, 12), tipMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 0.32;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.046, 0.046, 0.04, 12),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    band.rotation.x = Math.PI / 2;
    band.position.z = 0.16;
    rocketGroup.add(tube, nose, band);

    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.13, 0.11), finMat);
      fin.rotation.z = (i * Math.PI) / 2;
      fin.position.z = -0.20;
      rocketGroup.add(fin);
    }

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.34, 10),
      new THREE.MeshBasicMaterial({
        color: 0xffa030,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
      })
    );
    flame.rotation.x = -Math.PI / 2;
    flame.position.z = -0.40;
    const rocketLight = new THREE.PointLight(0xff7b1c, 12, 10, 1.6);
    rocketLight.position.z = -0.35;
    rocketGroup.add(flame, rocketLight);

    this.muzzleAnchor.getWorldPosition(this._muzzleWorld);
    rocketGroup.position.copy(this._muzzleWorld);
    rocketGroup.lookAt(dest);
    this.fxGroup.add(rocketGroup);

    const dir = new THREE.Vector3().subVectors(dest, this._muzzleWorld);
    const totalDist = Math.max(1.2, dir.length());
    dir.normalize();

    this.rockets.push({
      mesh: rocketGroup,
      flame,
      dir,
      dest,
      speed: 36,
      traveled: 0,
      totalDist,
      smokeAccum: 0,
      onDetonate,
    });
  }

  _detonateRocket(pos, onDetonate) {
    // Huge 3D fireball + expanding shockwave ring + intense orange flash + debris & smoke cloud!
    this.camShake = 0.085;

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 16), coreMat);
    core.position.copy(pos);

    const fireMat = new THREE.MeshBasicMaterial({
      color: 0xff5a1f,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fire = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), fireMat);
    fire.position.copy(pos);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.85, 32), ringMat);
    ring.position.copy(pos);
    ring.lookAt(this.camera.position);

    const light = new THREE.PointLight(0xff6b1a, 45, 24, 1.4);
    light.position.copy(pos);

    this.fxGroup.add(core, fire, ring, light);
    this.explosions.push({ core, coreMat, fire, fireMat, ring, ringMat, light, life: 0.52, maxLife: 0.52 });

    // Intense 3D spark shower + billowing dark/orange smoke puffs
    this.spawnImpactSparks(pos, 0xffae34, 34);
    this.spawnImpactSparks(pos, 0xfff3b0, 16);
    for (let i = 0; i < 14; i++) {
      const puffMat = new THREE.MeshStandardMaterial({
        color: i < 5 ? 0xf97316 : 0x475569,
        emissive: i < 5 ? 0x9a3412 : 0x000000,
        roughness: 0.92,
        transparent: true,
        opacity: 0.78,
      });
      const puff = new THREE.Mesh(this.smokeGeo, puffMat);
      puff.position.copy(pos);
      puff.scale.setScalar(1.4 + Math.random() * 1.6);
      this.fxGroup.add(puff);
      this.particles.push({
        mesh: puff,
        vx: (Math.random() - 0.5) * 6.5,
        vy: 1.5 + Math.random() * 4.8,
        vz: (Math.random() - 0.5) * 6.5,
        gravity: -1.6,
        rotSpeed: 3.5,
        life: 0.75 + Math.random() * 0.45,
        maxLife: 1.2,
      });
    }

    // Collect every non-hostage active target within 5.6m blast radius!
    const BLAST_RADIUS = 5.6;
    const hitTargets = [];
    const tPos = new THREE.Vector3();
    for (const t of this.targets) {
      if (t.dead || t.knockingDown || t.kind === 'civilian') continue;
      tPos.set(0, t.centerLocalY || 0, 0).applyMatrix4(t.root.matrixWorld);
      if (tPos.distanceTo(pos) <= BLAST_RADIUS + (t.hitRadius || 0.5)) {
        hitTargets.push(t);
        if (t.kind === 'bottle') this.spawnGlassShatter(tPos, 0x6ee7b7);
        else if (t.kind === 'duck') this.spawnFeathers(tPos, t.color);
      }
    }

    onDetonate?.(pos, hitTargets);
  }

  _spawnBrassShell() {
    const shell = new THREE.Mesh(this.shellGeo, this.shellMat);
    const ejectLocal = new THREE.Vector3(0.05, 0.04, 0.02);
    this.weaponPivot.localToWorld(ejectLocal);
    shell.position.copy(ejectLocal);
    shell.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    this.fxGroup.add(shell);
    this.shells.push({
      mesh: shell,
      vx: 1.55 + Math.random() * 0.9,
      vy: 1.25 + Math.random() * 0.65,
      vz: 0.3 + Math.random() * 0.45,
      rx: 12 + Math.random() * 14,
      ry: 16 + Math.random() * 14,
      life: 1.15,
    });
    if (this.shells.length > 36) {
      const old = this.shells.shift();
      this.fxGroup.remove(old.mesh);
    }
  }

  _spawnTracer(start, end, colorHex) {
    const dir = new THREE.Vector3().subVectors(end, start);
    const dist = Math.max(0.2, dir.length());
    const len = Math.min(dist, 5.5);
    const geo = new THREE.CylinderGeometry(0.008, 0.015, len, 6);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start).addScaledVector(dir.normalize(), Math.min(dist * 0.55, 4.5));
    mesh.lookAt(end);
    this.fxGroup.add(mesh);
    this.tracers.push({ mesh, geo, mat, life: 0.055, maxLife: 0.055 });
  }

  _spawnBulletDecal(hit) {
    if (!hit.face) return;
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
    const decal = new THREE.Mesh(this.decalGeo, this.decalMat);
    decal.position.copy(hit.point).addScaledVector(normal, 0.012);
    decal.lookAt(hit.point.clone().add(normal));
    decal.rotation.z = Math.random() * Math.PI * 2;
    this.decalGroup.add(decal);
    this.decals.push(decal);
    if (this.decals.length > 48) {
      const old = this.decals.shift();
      this.decalGroup.remove(old);
    }
  }

  spawnImpactSparks(pos, colorHex, count = 14) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
    });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sparkGeo, mat);
      m.position.copy(pos);
      const vx = (Math.random() - 0.5) * 9.5;
      const vy = 1.5 + Math.random() * 6.5;
      const vz = 1.5 + Math.random() * 5.5;
      m.lookAt(pos.x + vx, pos.y + vy, pos.z + vz);
      this.fxGroup.add(m);
      this.particles.push({
        mesh: m,
        vx, vy, vz,
        gravity: -14,
        rotSpeed: 8,
        life: 0.28 + Math.random() * 0.25,
        maxLife: 0.53,
      });
    }
  }

  spawnGlassShatter(pos, colorHex) {
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.45,
      metalness: 0.2,
      roughness: 0.08,
      transparent: true,
      opacity: 0.88,
    });
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(this.shardGeo, mat);
      m.position.copy(pos);
      this.fxGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 6.2,
        vy: 1.8 + Math.random() * 5.2,
        vz: (Math.random() - 0.5) * 6.2,
        gravity: -13,
        rotSpeed: 14,
        life: 0.65 + Math.random() * 0.35,
        maxLife: 1.0,
      });
    }
  }

  spawnFeathers(pos, colorHex) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
    });
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(this.featherGeo, mat);
      m.position.copy(pos);
      this.fxGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 5.2,
        vy: 0.8 + Math.random() * 3.8,
        vz: (Math.random() - 0.5) * 4.2,
        gravity: -2.4,
        rotSpeed: 7,
        life: 0.85 + Math.random() * 0.45,
        maxLife: 1.3,
      });
    }
  }

  markTargetKilled(t) {
    if (t.kind === 'bullseye') {
      t.knockingDown = true;
      t.knockT = 0;
    } else {
      t.dead = true;
    }
  }

  projectToScreen(worldPos, W, H) {
    const p = worldPos.clone().project(this.camera);
    return {
      x: (p.x * 0.5 + 0.5) * W,
      y: (-p.y * 0.5 + 0.5) * H,
    };
  }

  // ==================== PER-FRAME UPDATE & RENDER ====================

  update(dt, { aimX, aimY, W, H, playing, onBotAttack, onDuckEscaped }) {
    this.elapsed += dt;

    // 1) Update Mixers (wing-flapping birds & running soldiers/robots)
    for (const m of this.mixers) m.update(dt);

    // 2) Smooth weapon aim parallax + breathing sway + spring recoil
    const nx = playing ? (aimX / W) * 2 - 1 : Math.sin(this.elapsed * 0.45) * 0.18;
    const ny = playing ? -((aimY / H) * 2 - 1) : Math.cos(this.elapsed * 0.35) * 0.08;
    this.smoothAimX += (nx - this.smoothAimX) * Math.min(1, dt * 18);
    this.smoothAimY += (ny - this.smoothAimY) * Math.min(1, dt * 18);

    // Subtle camera look parallax so 3D range depth feels alive and physical!
    this.camera.position.x = this.smoothAimX * 0.16 + (Math.random() - 0.5) * this.camShake;
    this.camera.position.y = 1.62 + this.smoothAimY * 0.07 + (Math.random() - 0.5) * this.camShake;
    this.camera.lookAt(this.smoothAimX * 1.45, 1.46 + this.smoothAimY * 0.85, -18);

    // Spring decay
    this.recoilZ *= Math.exp(-dt * 24);
    this.recoilPitch *= Math.exp(-dt * 22);
    this.recoilRoll *= Math.exp(-dt * 20);
    this.slideKick *= Math.exp(-dt * 34);
    this.camShake *= Math.exp(-dt * 26);
    this.firingHeat = Math.max(0, this.firingHeat - dt * 0.45);

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) {
        this.muzzleLight.intensity = 0;
        if (this.muzzleFlashGroup) this.muzzleFlashGroup.visible = false;
      } else {
        this.muzzleLight.intensity *= Math.exp(-dt * 28);
      }
    }

    // Reciprocate real 3D slide (pistol) or bolt (LMG)
    if (this.weaponParts.smgSlide) {
      this.weaponParts.smgSlide.position.x = this.weaponParts.smgSlideBaseX - this.slideKick * 0.036;
    }
    for (const b of this.weaponParts.lmgBolt) {
      b.position.x = b.userData.baseX - this.slideKick * 0.065;
    }

    // Position weapon pivot ergonomically at shoulder/hip, then align local -Z bore MATHEMATICALLY COLLINEAR
    // with the exact 3D crosshair ray so the gun barrel, muzzle, laser beam & crosshair form ONE straight line!
    this.camera.updateMatrixWorld(true);
    const swayX = Math.sin(this.elapsed * 1.8) * 0.003;
    const swayY = Math.cos(this.elapsed * 3.1) * 0.0025;
    const baseRight = this.weaponType === 'lmg' ? 0.19 : 0.18;
    const baseDown = this.weaponType === 'lmg' ? -0.19 : -0.175;
    this.weaponPivot.position.set(
      baseRight + this.smoothAimX * 0.035 + swayX,
      baseDown + this.smoothAimY * 0.025 + swayY,
      -0.44
    );

    // Exact 3D crosshair target point in world space (at mid-range 18m down the exact aim ray!)
    this._ndc.set(playing ? (aimX / W) * 2 - 1 : this.smoothAimX * 0.5, playing ? -((aimY / H) * 2 - 1) : this.smoothAimY * 0.5);
    this.raycaster.setFromCamera(this._ndc, this.camera);
    this._aimWorld.copy(this.raycaster.ray.origin).addScaledVector(this.raycaster.ray.direction, 18);

    // Compute exact zero-roll orthonormal basis in camera space where -Z points straight through targetLocal!
    this._targetLocal.copy(this._aimWorld);
    this.camera.worldToLocal(this._targetLocal);
    this._zAxis.copy(this.weaponPivot.position).sub(this._targetLocal).normalize();
    this._xAxis.crossVectors(this._upVec, this._zAxis).normalize();
    this._yAxis.crossVectors(this._zAxis, this._xAxis).normalize();
    this._basisMat.makeBasis(this._xAxis, this._yAxis, this._zAxis);
    this.weaponPivot.quaternion.setFromRotationMatrix(this._basisMat);

    // Apply pure transient recoil on child weaponRecoilGroup (resting recoil = 0 -> 100% straight line!)
    this.weaponRecoilGroup.position.set(0, 0, this.recoilZ);
    this.weaponRecoilGroup.rotation.set(this.recoilPitch * 0.52, 0, this.recoilRoll * 0.45);
    this.weaponPivot.updateMatrixWorld(true);

    // Tactical red laser beam runs straight out the bore center -> dead-center on screen crosshair!
    this.laserLine.visible = playing;
    if (playing) {
      this.muzzleAnchor.getWorldPosition(this._muzzleWorld);
      const posAttr = this.laserLine.geometry.attributes.position;
      posAttr.setXYZ(0, this._muzzleWorld.x, this._muzzleWorld.y, this._muzzleWorld.z);
      posAttr.setXYZ(1, this._aimWorld.x, this._aimWorld.y, this._aimWorld.z);
      posAttr.needsUpdate = true;
    }

    // 3) Update 3D Targets
    for (const t of this.targets) {
      if (t.dead) continue;
      t.age += dt;

      if (t.knockingDown) {
        t.knockT += dt * 7.5;
        t.root.rotation.x = -Math.min(Math.PI * 0.5, t.knockT * Math.PI * 0.5);
        if (t.knockT >= 1.15) t.dead = true;
        continue;
      }

      if (t.springIn && t.springIn > 0) {
        t.springIn = Math.max(0, t.springIn - dt * 5.2);
        t.root.rotation.x = -t.springIn * Math.PI * 0.48;
      }

      t.ttl -= dt;
      t.root.position.x += t.vx * dt;
      t.root.position.y += t.vy * dt;
      t.root.position.z += t.vz * dt;

      if (t.kind === 'clay') {
        t.vy += t.gravity * dt;
        t.root.rotation.y += dt * 11;
        t.root.rotation.x = 0.25;
        if (t.root.position.y < 0.1) t.dead = true;
      } else if (t.kind === 'bullseye' || t.kind === 'civilian') {
        if (t.root.position.x < -8.5 || t.root.position.x > 8.5) t.vx *= -1;
      } else if (t.kind === 'duck') {
        t.root.position.y += Math.sin(t.age * t.swoopFreq) * 1.6 * dt;
        if (t.root.position.y < 2.2) t.vy = Math.abs(t.vy) + 0.5;
        if (t.root.position.y > 7.8) t.vy = -Math.abs(t.vy);
        if (t.root.position.x < -17.5 || t.root.position.x > 17.5) {
          t.dead = true;
          onDuckEscaped?.();
        }
      } else if (t.kind === 'bot') {
        if (t.root.position.x < -7.6 || t.root.position.x > 7.6) t.vx *= -1;
        if (t.root.position.z > -7.2) t.vz = 0;
        if (t.threatRing) {
          const frac = Math.max(0, t.ttl / t.maxTtl);
          const s = 0.75 + frac * 1.15;
          t.threatRing.scale.setScalar(s);
          t.threatRing.lookAt(this.camera.position);
          t.ringMat.color.setHex(frac < 0.35 ? 0xef4444 : 0xc084fc);
        }
        if (t.ttl <= 0) {
          t.dead = true;
          onBotAttack?.(t);
        }
      }

      if (t.ttl <= 0 && t.kind !== 'bot') {
        if (t.kind === 'duck') onDuckEscaped?.();
        t.dead = true;
      }
    }

    // Prune dead targets
    for (let i = this.targets.length - 1; i >= 0; i--) {
      if (this.targets[i].dead) {
        const t = this.targets[i];
        this.targetGroup.remove(t.root);
        if (t.mixer) {
          const mi = this.mixers.indexOf(t.mixer);
          if (mi >= 0) this.mixers.splice(mi, 1);
        }
        this.targets.splice(i, 1);
      }
    }

    // 4) Update 3D brass shells
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life -= dt;
      s.vy -= 9.8 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.rotation.x += s.rx * dt;
      s.mesh.rotation.y += s.ry * dt;
      if (s.mesh.position.y < 0.02) {
        s.mesh.position.y = 0.02;
        s.vy = Math.abs(s.vy) * 0.35;
        s.vx *= 0.6;
        s.vz *= 0.6;
      }
      if (s.life <= 0) {
        this.fxGroup.remove(s.mesh);
        this.shells.splice(i, 1);
      }
    }

    // 5) Update 3D tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      tr.mat.opacity = Math.max(0, tr.life / tr.maxLife);
      if (tr.life <= 0) {
        this.fxGroup.remove(tr.mesh);
        tr.geo.dispose();
        tr.mat.dispose();
        this.tracers.splice(i, 1);
      }
    }

    // 5b) Update 3D High-Explosive Rockets & Exhaust Smoke Trail
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const rk = this.rockets[i];
      const step = rk.speed * dt;
      rk.traveled += step;
      rk.mesh.position.addScaledVector(rk.dir, step);
      rk.mesh.rotation.z += dt * 16;
      if (rk.flame) {
        rk.flame.scale.set(1, 0.8 + Math.random() * 0.55, 1);
      }
      rk.smokeAccum += dt;
      if (rk.smokeAccum >= 0.014) {
        rk.smokeAccum = 0;
        const sm = new THREE.Mesh(this.smokeGeo, this.smokeMat);
        sm.position.copy(rk.mesh.position).addScaledVector(rk.dir, -0.35);
        sm.scale.setScalar(0.55 + Math.random() * 0.45);
        this.fxGroup.add(sm);
        this.particles.push({
          mesh: sm,
          vx: (Math.random() - 0.5) * 0.7,
          vy: 0.4 + Math.random() * 0.5,
          vz: (Math.random() - 0.5) * 0.7,
          gravity: 0.25,
          rotSpeed: 2.2,
          life: 0.42,
          maxLife: 0.42,
        });
      }
      if (rk.traveled >= rk.totalDist) {
        this.fxGroup.remove(rk.mesh);
        this.rockets.splice(i, 1);
        this._detonateRocket(rk.dest, rk.onDetonate);
      }
    }

    // 5c) Update 3D Explosion Fireballs & Shockwave Rings
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.life -= dt;
      const u = 1 - Math.max(0, ex.life / ex.maxLife);
      const fade = Math.max(0, 1 - u);
      ex.core.scale.setScalar(1 + u * 3.4);
      ex.coreMat.opacity = fade * fade;
      ex.fire.scale.setScalar(1 + u * 4.8);
      ex.fire.rotation.y += dt * 5;
      ex.fireMat.opacity = fade * 0.88;
      ex.ring.scale.setScalar(1 + u * 7.8);
      ex.ring.lookAt(this.camera.position);
      ex.ringMat.opacity = fade * 0.85;
      ex.light.intensity = 45 * fade * fade;
      if (ex.life <= 0) {
        this.fxGroup.remove(ex.core, ex.fire, ex.ring, ex.light);
        ex.core.geometry.dispose(); ex.coreMat.dispose();
        ex.fire.geometry.dispose(); ex.fireMat.dispose();
        ex.ring.geometry.dispose(); ex.ringMat.dispose();
        this.explosions.splice(i, 1);
      }
    }

    // 6) Update 3D impact sparks / glass shards / feathers
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vy += p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.rotSpeed * dt;
      p.mesh.rotation.y += p.rotSpeed * 0.7 * dt;
      p.mesh.scale.setScalar(Math.max(0.05, p.life / p.maxLife));
      if (p.life <= 0) {
        this.fxGroup.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  resize(W, H) {
    this.camera.aspect = W / H;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(W, H, false);
  }
}
