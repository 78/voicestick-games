import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { solveTwoBoneIK, buildRacketQuaternion } from './ik.js';

const XBOT_URL = './assets/Xbot.glb';

let sharedGLTFPromise = null;
function loadSharedXbotGLTF() {
  if (!sharedGLTFPromise) {
    const loader = new GLTFLoader();
    sharedGLTFPromise = new Promise((resolve, reject) => {
      loader.load(XBOT_URL, resolve, undefined, reject);
    });
  }
  return sharedGLTFPromise;
}

function makeMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.45,
    metalness: opts.metalness ?? 0.08,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    depthWrite: opts.depthWrite ?? true,
  });
}

export function buildDetailedRacket({ ghost = false, accentColor = 0x2563eb } = {}) {
  const root = new THREE.Group();

  const frameMat = ghost
    ? makeMat(0x52ffbe, { emissive: 0x1ee697, emissiveIntensity: 0.55, transparent: true, opacity: 0.85, roughness: 0.25 })
    : makeMat(0x111827, { roughness: 0.3, metalness: 0.45 });
  const accentMat = ghost
    ? makeMat(0xa7ffdf, { emissive: 0x34f5a8, emissiveIntensity: 0.7, transparent: true, opacity: 0.9 })
    : makeMat(accentColor, { roughness: 0.28, metalness: 0.2 });
  const gripMat = ghost
    ? makeMat(0x34f5a8, { transparent: true, opacity: 0.65 })
    : makeMat(0xf8fafc, { roughness: 0.8 });
  const stringMat = makeMat(ghost ? 0xc2ffea : 0xeff6f1, {
    transparent: true,
    opacity: ghost ? 0.45 : 0.72,
    roughness: 0.4,
  });

  // Grip centered near hand palm at y=0 (handle spans y=-0.05 to y=+0.18)
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.017, 0.23, 12), gripMat);
  grip.position.y = 0.065;
  grip.castShadow = !ghost;
  root.add(grip);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.019, 0.018, 12), accentMat);
  cap.position.y = -0.05;
  root.add(cap);

  // Throat V-arms
  for (const s of [-1, 1]) {
    const throat = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.0095, 0.16, 8), frameMat);
    throat.position.set(s * 0.044, 0.25, 0);
    throat.rotation.z = -s * 0.41;
    throat.castShadow = !ghost;
    root.add(throat);
  }

  // Oval head centered at y=0.47
  const head = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.012, 12, 36), frameMat);
  head.position.y = 0.47;
  head.scale.set(1.0, 1.24, 0.85);
  head.castShadow = !ghost;
  root.add(head);

  const rimAccent = new THREE.Mesh(new THREE.TorusGeometry(0.147, 0.0065, 8, 28, Math.PI), accentMat);
  rimAccent.position.y = 0.47;
  rimAccent.scale.set(1.0, 1.24, 0.92);
  root.add(rimAccent);

  // String bed
  for (let i = -4; i <= 4; i++) {
    const x = i * 0.027;
    const h = Math.sqrt(Math.max(0.001, 0.138 * 0.138 - x * x)) * 2.4;
    const vStr = new THREE.Mesh(new THREE.BoxGeometry(0.0028, h, 0.0028), stringMat);
    vStr.position.set(x, 0.47, 0);
    root.add(vStr);
  }
  for (let j = -5; j <= 5; j++) {
    const yOff = j * 0.028;
    const ny = yOff / 1.24;
    const w = Math.sqrt(Math.max(0.001, 0.138 * 0.138 - ny * ny)) * 1.95;
    const hStr = new THREE.Mesh(new THREE.BoxGeometry(w, 0.0028, 0.0028), stringMat);
    hStr.position.set(0, 0.47 + yOff, 0);
    root.add(hStr);
  }

  // Front (emerald) & Back (coral) string dampeners so racket face angle is crystal clear
  const frontTag = new THREE.Mesh(
    new THREE.BoxGeometry(0.056, 0.024, 0.009),
    makeMat(0x34f5a8, { emissive: 0x10b981, emissiveIntensity: 0.55 })
  );
  frontTag.position.set(0, 0.33, 0.011);
  root.add(frontTag);

  const backTag = new THREE.Mesh(
    new THREE.BoxGeometry(0.056, 0.024, 0.009),
    makeMat(0xff7a59, { emissive: 0xea580c, emissiveIntensity: 0.45 })
  );
  backTag.position.set(0, 0.33, -0.011);
  root.add(backTag);

  const sweetSpotAnchor = new THREE.Object3D();
  sweetSpotAnchor.position.set(0, 0.47, 0);
  root.add(sweetSpotAnchor);

  const tipAnchor = new THREE.Object3D();
  tipAnchor.position.set(0, 0.65, 0);
  root.add(tipAnchor);

  return { root, tipAnchor, sweetSpotAnchor };
}

/**
 * Full Skinned-Mesh Humanoid Avatar (Mixamo Xbot.glb) driven by exact World-Space
 * Analytical 2-Bone IK for both legs (feet planted flat on court) and both arms
 * (right hand gripping the racket cleanly at the exact target swing point).
 */
export class TennisAvatar {
  constructor({ ghost = false } = {}) {
    this.ghost = ghost;
    this.root = new THREE.Group();
    this.ready = false;
    this.bones = {};
    this.restQuats = {};
    this.lengths = {};
    this.baseHipsY = 0.96;
    this.latestPose = null;

    // World-aligned racket mounted inside avatar root so grip & string face are 100% exact
    const { root: racketMesh, tipAnchor, sweetSpotAnchor } = buildDetailedRacket({
      ghost,
      accentColor: ghost ? 0x34f5a8 : 0xff6b4a,
    });
    this.racket = racketMesh;
    this.tipAnchor = tipAnchor;
    this.sweetSpotAnchor = sweetSpotAnchor;
    this.root.add(this.racket);

    // Subtle ground court shadow/position ring
    this.shadowRing = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.38, 36),
      new THREE.MeshBasicMaterial({
        color: ghost ? 0x34f5a8 : 0x38e8ff,
        transparent: true,
        opacity: ghost ? 0.5 : 0.34,
        side: THREE.DoubleSide,
      })
    );
    this.shadowRing.rotation.x = -Math.PI / 2;
    this.shadowRing.position.y = 0.012;
    this.root.add(this.shadowRing);

    this.loadRiggedModel();
  }

  async loadRiggedModel() {
    try {
      const gltf = await loadSharedXbotGLTF();
      const model = SkeletonUtils.clone(gltf.scene);

      // Xbot faces +Z in bind pose; rotate inner rig 180 deg around Y so character faces -Z (toward net)
      this.modelHolder = new THREE.Group();
      this.modelHolder.rotation.y = Math.PI;
      this.modelHolder.add(model);
      this.root.add(this.modelHolder);

      // Style materials: Coach = crisp white/navy/coral Switch athlete; Ghost = glowing emerald hologram
      model.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = !this.ghost;
        obj.receiveShadow = !this.ghost;
        if (this.ghost) {
          const isJoint = obj.name.toLowerCase().includes('joint');
          obj.material = makeMat(isJoint ? 0x22d3ee : 0x52ffbe, {
            emissive: isJoint ? 0x0ea5e9 : 0x10b981,
            emissiveIntensity: isJoint ? 0.55 : 0.35,
            transparent: true,
            opacity: isJoint ? 0.52 : 0.38,
            roughness: 0.25,
            depthWrite: false,
          });
        } else {
          const isJoint = obj.name.toLowerCase().includes('joint');
          obj.material = isJoint
            ? makeMat(0x1e3a5f, { roughness: 0.38, metalness: 0.15 })
            : makeMat(0xf4f7fb, { roughness: 0.42, metalness: 0.08 });
        }
      });

      // Resolve Mixamo bones
      const needed = [
        'mixamorigHips',
        'mixamorigSpine',
        'mixamorigSpine1',
        'mixamorigSpine2',
        'mixamorigNeck',
        'mixamorigHead',
        'mixamorigLeftShoulder',
        'mixamorigLeftArm',
        'mixamorigLeftForeArm',
        'mixamorigLeftHand',
        'mixamorigRightShoulder',
        'mixamorigRightArm',
        'mixamorigRightForeArm',
        'mixamorigRightHand',
        'mixamorigLeftUpLeg',
        'mixamorigLeftLeg',
        'mixamorigLeftFoot',
        'mixamorigRightUpLeg',
        'mixamorigRightLeg',
        'mixamorigRightFoot',
      ];
      for (const name of needed) {
        const b = model.getObjectByName(name);
        if (b) {
          this.bones[name] = b;
          this.restQuats[name] = b.quaternion.clone();
        }
      }

      // Attach athletic coral visor to head & wristband to right wrist for tennis flair
      if (this.bones.mixamorigHead) {
        const visorColor = this.ghost ? 0x38e8ff : 0xff6b4a;
        const visorMat = makeMat(visorColor, {
          emissive: this.ghost ? 0x38e8ff : 0x000000,
          emissiveIntensity: this.ghost ? 0.55 : 0,
          transparent: this.ghost,
          opacity: this.ghost ? 0.65 : 1,
          roughness: 0.35,
        });
        const visorGroup = new THREE.Group();
        // Mixamo head bones are in centimeter scale (100x under Armature scale 0.01)
        const band = new THREE.Mesh(new THREE.TorusGeometry(10.6, 1.8, 8, 24), visorMat);
        band.position.set(0, 14.5, 0.5);
        band.rotation.x = Math.PI / 2;
        visorGroup.add(band);
        const brim = new THREE.Mesh(new THREE.BoxGeometry(15.5, 1.4, 9.5), visorMat);
        brim.position.set(0, 14.8, 10.5);
        brim.rotation.x = -0.08;
        visorGroup.add(brim);
        this.bones.mixamorigHead.add(visorGroup);
      }

      // Measure exact bind-pose world lengths of limbs
      this.root.updateMatrixWorld(true);
      const wPos = (name) => new THREE.Vector3().setFromMatrixPosition(this.bones[name].matrixWorld);
      this.baseHipsLocalPos = this.bones.mixamorigHips.position.clone();
      this.baseHipsWorldY = wPos('mixamorigHips').y;
      this.baseFootWorldY = Math.min(wPos('mixamorigLeftFoot').y, wPos('mixamorigRightFoot').y);

      this.lengths = {
        rUpperArm: wPos('mixamorigRightArm').distanceTo(wPos('mixamorigRightForeArm')),
        rForeArm: wPos('mixamorigRightForeArm').distanceTo(wPos('mixamorigRightHand')),
        lUpperArm: wPos('mixamorigLeftArm').distanceTo(wPos('mixamorigLeftForeArm')),
        lForeArm: wPos('mixamorigLeftForeArm').distanceTo(wPos('mixamorigLeftHand')),
        lThigh: wPos('mixamorigLeftUpLeg').distanceTo(wPos('mixamorigLeftLeg')),
        lShin: wPos('mixamorigLeftLeg').distanceTo(wPos('mixamorigLeftFoot')),
        rThigh: wPos('mixamorigRightUpLeg').distanceTo(wPos('mixamorigRightLeg')),
        rShin: wPos('mixamorigRightLeg').distanceTo(wPos('mixamorigRightFoot')),
      };

      this.ready = true;
      if (this.latestPose) this.applyPose(this.latestPose);
    } catch (err) {
      console.error('Failed to load Xbot.glb rigged character:', err);
    }
  }

  resetToBindPose() {
    for (const [name, q] of Object.entries(this.restQuats)) {
      this.bones[name].quaternion.copy(q);
    }
    if (this.bones.mixamorigHips && this.baseHipsLocalPos) {
      this.bones.mixamorigHips.position.copy(this.baseHipsLocalPos);
    }
  }

  /**
   * Apply biomechanical world-space IK pose:
   *  pelvis: [x, y, z] relative to avatar root (y = height of hips ~0.82..1.05m)
   *  torsoYaw: radians (+turn left, -turn right)
   *  torsoLean: radians (+lean forward toward net -Z)
   *  lFoot / rFoot: [x, y, z] exact foot positions in avatar local space (y=0 = court floor)
   *  rHand: [x, y, z] exact right-hand racket grip position in avatar local space
   *  racketDir: [x, y, z] racket tip direction (from handle to head)
   *  racketNormal: [x, y, z] front string face normal (green dampener)
   *  lHand: [x, y, z] left balance hand position
   */
  applyPose(p) {
    this.latestPose = p;
    if (!this.ready) return;

    this.resetToBindPose();

    const hips = this.bones.mixamorigHips;
    const spine = this.bones.mixamorigSpine;
    const spine1 = this.bones.mixamorigSpine1;
    const spine2 = this.bones.mixamorigSpine2;
    const head = this.bones.mixamorigHead;

    // 1. Place pelvis at exact world-scale offset (note Mixamo armature has 0.01 cm scale)
    const [px, py, pz] = p.pelvis;
    const dropY = py - this.baseHipsWorldY;
    // Because modelHolder is rotated 180 deg around Y, local +X is -worldX and local +Z is -worldZ
    const armScale = hips.parent ? Math.abs(hips.parent.scale.x) || 0.01 : 0.01;
    hips.position.set(
      this.baseHipsLocalPos.x - px / armScale,
      this.baseHipsLocalPos.y + dropY / armScale,
      this.baseHipsLocalPos.z - pz / armScale
    );

    // 2. Smoothly distribute torso yaw & athletic forward lean across hips + spine chain
    const yaw = p.torsoYaw || 0;
    const lean = p.torsoLean || 0.14;
    const qHipsYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw * 0.35);
    hips.quaternion.premultiply(qHipsYaw);

    const qSpineTurn = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean * 0.45, yaw * 0.3, 0, 'YXZ'));
    const qChestTurn = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean * 0.55, yaw * 0.35, 0, 'YXZ'));
    if (spine) spine.quaternion.multiply(qSpineTurn);
    if (spine1) spine1.quaternion.multiply(qChestTurn);
    if (spine2) spine2.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw * 0.12, 0)));

    // Keep head looking steadily toward the net (-Z) regardless of shoulder coil!
    if (head) {
      head.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-lean * 0.55, -yaw * 0.72, 0, 'YXZ')));
    }

    // Update shadow ring to track pelvis horizontal projection
    this.shadowRing.position.set(px, 0.012, pz);

    this.root.updateMatrixWorld(true);

    // Helper: convert avatar-local position/direction to world space
    const toWorldPos = (arr) => new THREE.Vector3(arr[0], arr[1], arr[2]).applyMatrix4(this.root.matrixWorld);
    const rootQuat = new THREE.Quaternion();
    this.root.getWorldQuaternion(rootQuat);
    const toWorldDir = (arr) => new THREE.Vector3(arr[0], arr[1], arr[2]).applyQuaternion(rootQuat).normalize();

    // 3. Solve Left & Right Leg 2-Bone IK (feet firmly planted, knees ALWAYS bend forward & slightly outward!)
    const footLiftY = this.baseFootWorldY;
    const lFootTarget = toWorldPos([p.lFoot[0], p.lFoot[1] + footLiftY, p.lFoot[2]]);
    const rFootTarget = toWorldPos([p.rFoot[0], p.rFoot[1] + footLiftY, p.rFoot[2]]);

    // Knee pole vectors point forward (-Z) and slightly outward (NEVER inward!)
    const lKneePole = toWorldDir([-0.28 + Math.sin(yaw) * 0.25, 0.08, -1.0]);
    const rKneePole = toWorldDir([0.28 + Math.sin(yaw) * 0.25, 0.08, -1.0]);

    solveTwoBoneIK(
      this.bones.mixamorigLeftUpLeg,
      this.bones.mixamorigLeftLeg,
      this.bones.mixamorigLeftFoot,
      lFootTarget,
      lKneePole,
      this.lengths.lThigh,
      this.lengths.lShin
    );
    solveTwoBoneIK(
      this.bones.mixamorigRightUpLeg,
      this.bones.mixamorigRightLeg,
      this.bones.mixamorigRightFoot,
      rFootTarget,
      rKneePole,
      this.lengths.rThigh,
      this.lengths.rShin
    );

    // 4. Solve Right Arm (Racket Arm) 2-Bone IK
    const rHandTarget = toWorldPos(p.rHand);
    const rElbowPole = toWorldDir(p.rElbowPole || [0.65, -0.55, 0.45]);
    solveTwoBoneIK(
      this.bones.mixamorigRightArm,
      this.bones.mixamorigRightForeArm,
      this.bones.mixamorigRightHand,
      rHandTarget,
      rElbowPole,
      this.lengths.rUpperArm,
      this.lengths.rForeArm
    );

    // 5. Solve Left Balance Arm 2-Bone IK
    const lHandTarget = toWorldPos(p.lHand);
    const lElbowPole = toWorldDir(p.lElbowPole || [-0.65, -0.55, 0.4]);
    solveTwoBoneIK(
      this.bones.mixamorigLeftArm,
      this.bones.mixamorigLeftForeArm,
      this.bones.mixamorigLeftHand,
      lHandTarget,
      lElbowPole,
      this.lengths.lUpperArm,
      this.lengths.lForeArm
    );

    // 6. Snap Tennis Racket directly into Right Hand palm with exact world-space tip & string-face orientation!
    this.bones.mixamorigRightHand.updateWorldMatrix(true, false);
    const actualHandWorld = new THREE.Vector3().setFromMatrixPosition(this.bones.mixamorigRightHand.matrixWorld);
    const actualHandLocal = this.root.worldToLocal(actualHandWorld.clone());
    this.racket.position.copy(actualHandLocal);
    buildRacketQuaternion(
      new THREE.Vector3(...p.racketDir),
      new THREE.Vector3(...p.racketNormal),
      this.racket.quaternion
    );
  }

  /**
   * Drives the Player Ghost Mirror Avatar 1:1 from the live StickS3 RacketPose quaternion!
   * Grip convention (exact match with StickS3 & RacketPose.swift):
   *   - USB port down (-Y), top of StickS3 up (+Y)
   *   - Screen + front voice button facing YOU (+Z, emerald front dampener faces you!)
   */
  applyLiveIMUOrientation(quat, swingSpeed = 0, liftOffset = 0) {
    // Live racket tip direction (+Y) in world space
    const racketDir = new THREE.Vector3(0, 1, 0).applyQuaternion(quat).normalize();

    // Only follow natural tilt/reach of the racket head (never invert wrist twist!)
    const sideHint = Math.max(-0.85, Math.min(0.85, racketDir.x * 0.85));
    const heightHint = Math.max(-0.28, Math.min(0.48, (racketDir.y - 0.85) * 0.35 + liftOffset));

    const torsoYaw = -sideHint * 0.38;
    const rHand = [
      0.22 + sideHint * 0.32,
      1.04 + heightHint,
      -0.36 + Math.abs(sideHint) * 0.1,
    ];
    const lHand = [
      -0.26,
      1.06,
      -0.32,
    ];

    this.applyPose({
      pelvis: [0, 0.89, 0],
      torsoYaw,
      torsoLean: 0.14,
      lFoot: [-0.28, 0, 0.08],
      rFoot: [0.28, 0, -0.06],
      rHand,
      racketDir: [0, 1, 0],
      racketNormal: [0, 0, 1],
      rElbowPole: [0.68, -0.6, 0.45],
      lHand,
      lElbowPole: [-0.65, -0.55, 0.4],
      trail: swingSpeed > 110,
    });

    // Apply the exact 1:1 sensor quaternion directly to the racket (zero reconstruction distortion!)
    this.racket.quaternion.copy(quat);

    const pulse = 1 + Math.min(0.42, swingSpeed / 850);
    this.shadowRing.scale.set(pulse, pulse, 1);
  }

  getRacketTipWorld(target = new THREE.Vector3()) {
    this.root.updateWorldMatrix(true, true);
    return this.tipAnchor.getWorldPosition(target);
  }

  getRacketSweetSpotWorld(target = new THREE.Vector3()) {
    this.root.updateWorldMatrix(true, true);
    return this.sweetSpotAnchor.getWorldPosition(target);
  }
}

export class SwingRibbon {
  constructor(color = 0x38e8ff, maxPoints = 36) {
    this.maxPoints = maxPoints;
    this.points = [];
    const positions = new Float32Array(maxPoints * 2 * 3);
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const indices = [];
    for (let i = 0; i < maxPoints - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    geom.setIndex(indices);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(geom, mat);
    this.mesh.frustumCulled = false;
  }

  clear() {
    this.points = [];
    this.mesh.geometry.setDrawRange(0, 0);
  }

  push(worldPos) {
    this.points.push(worldPos.clone());
    if (this.points.length > this.maxPoints) this.points.shift();
    this.rebuild();
  }

  rebuild() {
    const n = this.points.length;
    if (n < 2) {
      this.mesh.geometry.setDrawRange(0, 0);
      return;
    }
    const attr = this.mesh.geometry.getAttribute('position');
    const arr = attr.array;
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n; i++) {
      const p = this.points[i];
      const next = this.points[Math.min(n - 1, i + 1)];
      const prev = this.points[Math.max(0, i - 1)];
      const tan = next.clone().sub(prev).normalize();
      const side = new THREE.Vector3().crossVectors(tan, up);
      if (side.lengthSq() < 0.001) side.set(1, 0, 0);
      else side.normalize();
      const taper = Math.sin((i / (n - 1)) * Math.PI);
      const halfWidth = 0.018 + 0.085 * taper;
      const l = p.clone().addScaledVector(side, -halfWidth);
      const r = p.clone().addScaledVector(side, halfWidth);
      const base = i * 6;
      arr[base] = l.x; arr[base + 1] = l.y; arr[base + 2] = l.z;
      arr[base + 3] = r.x; arr[base + 4] = r.y; arr[base + 5] = r.z;
    }
    attr.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, (n - 1) * 6);
  }
}
