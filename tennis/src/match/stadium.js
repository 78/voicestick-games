import * as THREE from 'three';

// Regulation court dimensions (meters):
// Singles width = 8.23m (-4.115..+4.115), Doubles width = 10.97m (-5.485..+5.485)
// Length = 23.77m (-11.885 far baseline .. +11.885 near baseline), Net at z = 0
export const COURT = {
  singlesHalfW: 4.115,
  doublesHalfW: 5.485,
  halfL: 11.885,
  serviceL: 6.40,
  netHCenter: 0.914,
  netHPost: 1.07,
};

export class CoastalStadiumScene {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();

    // Golden-hour coastal sky
    this.scene.background = new THREE.Color(0x9bd2f5);
    this.scene.fog = new THREE.FogExp2(0xd8e8f2, 0.011);

    this.camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      180
    );
    this.camPos = new THREE.Vector3(0, 5.4, 18.8);
    this.camGoalPos = this.camPos.clone();
    this.camTarget = new THREE.Vector3(0, 1.15, -1.5);
    this.camGoalTarget = this.camTarget.clone();
    this.shakeAmount = 0;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    this.palmFronds = [];
    this.crowdInstanced = null;
    this.crowdBaseY = [];
    this.cheerTimer = 0;
    this.dustPuffs = [];
    this.sparkRings = [];
    this.groundRings = [];

    this.buildSkyAndLights();
    this.buildCourtAndNet();
    this.buildStadiumStands();
    this.buildCoastalPalms();
    this.buildBallAndEffects();

    this.handleResize = () => {
      const w = Math.max(1, this.container.clientWidth);
      const h = Math.max(1, this.container.clientHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener('resize', this.handleResize);
  }

  buildSkyAndLights() {
    // Stylized golden-hour sky dome shader
    const skyGeo = new THREE.SphereGeometry(120, 32, 18);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x2e7dd1) },
        horizonColor: { value: new THREE.Color(0xffdfa8) },
        sunDir: { value: new THREE.Vector3(-0.55, 0.36, -0.75).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y * 1.45, 0.0, 1.0);
          vec3 col = mix(horizonColor, topColor, pow(h, 0.62));
          float sunAmt = max(dot(dir, sunDir), 0.0);
          col += vec3(1.0, 0.88, 0.62) * pow(sunAmt, 14.0) * 0.55;
          col += vec3(1.0, 0.96, 0.85) * pow(sunAmt, 180.0) * 0.9;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    const hemi = new THREE.HemisphereLight(0xfff7e6, 0x1e5c6b, 1.05);
    this.scene.add(hemi);

    // Warm golden-hour directional sunlight casting crisp athlete & ball shadows
    const sun = new THREE.DirectionalLight(0xffe6bd, 2.55);
    sun.position.set(-16, 17, -14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 65;
    sun.shadow.camera.left = -18;
    sun.shadow.camera.right = 18;
    sun.shadow.camera.top = 18;
    sun.shadow.camera.bottom = -18;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    // Subtle cool sky fill from behind player so foreground athlete pops crisply
    const rim = new THREE.DirectionalLight(0x88d4ff, 0.8);
    rim.position.set(10, 9, 18);
    this.scene.add(rim);
  }

  buildCourtAndNet() {
    // Emerald outer apron
    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 48),
      new THREE.MeshStandardMaterial({ color: 0x26795f, roughness: 0.78 })
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.015;
    apron.receiveShadow = true;
    this.scene.add(apron);

    // Deep ocean-blue hard court
    const innerCourt = new THREE.Mesh(
      new THREE.PlaneGeometry(COURT.doublesHalfW * 2, COURT.halfL * 2),
      new THREE.MeshStandardMaterial({ color: 0x1e5b96, roughness: 0.62, metalness: 0.04 })
    );
    innerCourt.rotation.x = -Math.PI / 2;
    innerCourt.receiveShadow = true;
    this.scene.add(innerCourt);

    // Crisp white chalk lines
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xf7fbff });
    const line = (x, z, w, d) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.005, z);
      this.scene.add(m);
    };
    const dw = COURT.doublesHalfW;
    const sw = COURT.singlesHalfW;
    const hl = COURT.halfL;
    const sl = COURT.serviceL;
    // Baselines
    line(0, hl, dw * 2 + 0.08, 0.09);
    line(0, -hl, dw * 2 + 0.08, 0.09);
    // Doubles sidelines
    line(-dw, 0, 0.07, hl * 2);
    line(dw, 0, 0.07, hl * 2);
    // Singles sidelines
    line(-sw, 0, 0.065, hl * 2);
    line(sw, 0, 0.065, hl * 2);
    // Service lines & center service line
    line(0, sl, sw * 2, 0.06);
    line(0, -sl, sw * 2, 0.06);
    line(0, 0, 0.06, sl * 2);
    // Center service marks on baselines
    line(0, hl - 0.14, 0.06, 0.28);
    line(0, -hl + 0.14, 0.06, 0.28);

    // Regulation Tennis Net
    const netW = (dw + 0.9) * 2;
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.55 });
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, COURT.netHPost, 14), postMat);
      post.position.set(s * (netW / 2), COURT.netHPost / 2, 0);
      post.castShadow = true;
      this.scene.add(post);
    }

    // Net mesh (subtle dark woven grid)
    const netPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(netW, COURT.netHCenter, 44, 6),
      new THREE.MeshBasicMaterial({
        color: 0x10222f,
        wireframe: true,
        transparent: true,
        opacity: 0.48,
      })
    );
    netPlane.position.set(0, COURT.netHCenter / 2, 0);
    this.scene.add(netPlane);

    // Crisp white top net tape & center strap
    const tape = new THREE.Mesh(
      new THREE.BoxGeometry(netW + 0.06, 0.075, 0.055),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 })
    );
    tape.position.set(0, COURT.netHCenter + 0.01, 0);
    tape.castShadow = true;
    this.scene.add(tape);

    const strap = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, COURT.netHCenter, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })
    );
    strap.position.set(0, COURT.netHCenter / 2, 0);
    this.scene.add(strap);
  }

  buildStadiumStands() {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x16443d, roughness: 0.65 });
    const accentWallMat = new THREE.MeshStandardMaterial({ color: 0xf5efe2, roughness: 0.7 });
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x9c7248, roughness: 0.72 });

    // Low court-level perimeter walls
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(34, 1.35, 0.6), wallMat);
    backWall.position.set(0, 0.675, -18.5);
    backWall.receiveShadow = true;
    this.scene.add(backWall);

    for (const s of [-1, 1]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.35, 40), wallMat);
      sideWall.position.set(s * 16.5, 0.675, 0);
      sideWall.receiveShadow = true;
      this.scene.add(sideWall);
    }

    // Tiered stadium seating behind far baseline & sides
    const tiers = 5;
    const spectatorTransforms = [];
    const spectatorColors = [];
    const palette = [0xff6b4a, 0x38bdf8, 0xfacc15, 0xf8fafc, 0x34d399, 0xfb7185, 0x818cf8, 0xfdba74];

    for (let t = 0; t < tiers; t++) {
      const y = 1.45 + t * 0.82;
      const zFar = -19.4 - t * 1.15;
      const step = new THREE.Mesh(new THREE.BoxGeometry(34 + t * 2.2, 0.78, 1.15), t % 2 === 0 ? benchMat : accentWallMat);
      step.position.set(0, y, zFar);
      step.receiveShadow = true;
      this.scene.add(step);

      // Populate far stand spectators
      for (let x = -15.2; x <= 15.2; x += 0.92) {
        if (Math.abs(x) < 1.3 || Math.abs(x - 7.5) < 0.7 || Math.abs(x + 7.5) < 0.7) continue; // stadium aisles
        if (Math.random() < 0.14) continue;
        spectatorTransforms.push({
          x: x + (Math.random() - 0.5) * 0.25,
          y: y + 0.66,
          z: zFar + (Math.random() - 0.5) * 0.2,
          phase: Math.random() * Math.PI * 2,
        });
        spectatorColors.push(palette[Math.floor(Math.random() * palette.length)]);
      }

      // Side stands
      for (const s of [-1, 1]) {
        const xSide = s * (17.4 + t * 1.15);
        const sideStep = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.78, 38), t % 2 === 0 ? benchMat : accentWallMat);
        sideStep.position.set(xSide, y, -1);
        this.scene.add(sideStep);

        for (let z = -16.5; z <= 12.0; z += 1.1) {
          if (Math.random() < 0.22) continue;
          spectatorTransforms.push({
            x: xSide + (Math.random() - 0.5) * 0.2,
            y: y + 0.66,
            z: z + (Math.random() - 0.5) * 0.25,
            phase: Math.random() * Math.PI * 2,
          });
          spectatorColors.push(palette[Math.floor(Math.random() * palette.length)]);
        }
      }
    }

    // Outer stadium rim wall behind top tier
    const rimBack = new THREE.Mesh(new THREE.BoxGeometry(46, 2.2, 0.8), wallMat);
    rimBack.position.set(0, 6.2, -25.4);
    this.scene.add(rimBack);

    // Instanced stylized stadium spectators (super fast single draw call!)
    const specGeo = new THREE.CapsuleGeometry(0.2, 0.36, 4, 8);
    const specMat = new THREE.MeshStandardMaterial({ roughness: 0.7 });
    const inst = new THREE.InstancedMesh(specGeo, specMat, spectatorTransforms.length);
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    spectatorTransforms.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.set(1, 0.9 + Math.random() * 0.2, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      c.setHex(spectatorColors[idx]);
      inst.setColorAt(idx, c);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.scene.add(inst);
    this.crowdInstanced = inst;
    this.crowdMeta = spectatorTransforms;
  }

  buildCoastalPalms() {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5838, roughness: 0.85 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f7d46, roughness: 0.68, side: THREE.DoubleSide });
    const positions = [
      [-15, -26.5, 1.15],
      [-7.5, -27.5, 1.3],
      [-1.5, -28.0, 1.05],
      [6.5, -27.2, 1.25],
      [14.5, -26.5, 1.15],
      [-23, -15, 1.2],
      [23, -14, 1.2],
    ];
    for (const [x, z, sc] of positions) {
      const tree = new THREE.Group();
      tree.position.set(x, 0, z);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * sc, 0.38 * sc, 10.5 * sc, 8), trunkMat);
      trunk.position.y = 5.25 * sc;
      trunk.rotation.z = (Math.random() - 0.5) * 0.14;
      tree.add(trunk);

      const crown = new THREE.Group();
      crown.position.set(trunk.rotation.z * -4 * sc, 10.2 * sc, 0);
      for (let i = 0; i < 7; i++) {
        const ang = (i / 7) * Math.PI * 2;
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.85 * sc, 4.2 * sc, 4), leafMat);
        frond.position.set(Math.cos(ang) * 1.6 * sc, 0.25 * sc, Math.sin(ang) * 1.6 * sc);
        frond.rotation.z = -Math.PI * 0.38;
        frond.rotation.y = -ang;
        crown.add(frond);
      }
      tree.add(crown);
      this.palmFronds.push({ crown, phase: Math.random() * Math.PI * 2 });
      this.scene.add(tree);
    }
  }

  buildBallAndEffects() {
    // High-visibility tennis ball + soft ground shadow
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.115, 22, 16),
      new THREE.MeshStandardMaterial({
        color: 0xeaff3b,
        emissive: 0x99ad00,
        emissiveIntensity: 0.45,
        roughness: 0.38,
      })
    );
    this.ball.castShadow = true;
    this.scene.add(this.ball);

    this.ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.16, 20),
      new THREE.MeshBasicMaterial({ color: 0x071a26, transparent: true, opacity: 0.42 })
    );
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.01;
    this.scene.add(this.ballShadow);

    // Glowing court bounce landing-zone marker
    this.landingRing = new THREE.Group();
    const ringOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.62, 36),
      new THREE.MeshBasicMaterial({ color: 0x52ffbe, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    ringOuter.rotation.x = -Math.PI / 2;
    const ringInner = new THREE.Mesh(
      new THREE.CircleGeometry(0.32, 28),
      new THREE.MeshBasicMaterial({ color: 0x52ffbe, transparent: true, opacity: 0.24, side: THREE.DoubleSide })
    );
    ringInner.rotation.x = -Math.PI / 2;
    ringInner.position.y = 0.004;
    this.landingOuterMat = ringOuter.material;
    this.landingInnerMat = ringInner.material;
    this.landingRing.add(ringOuter, ringInner);
    this.landingRing.position.y = 0.018;
    this.landingRing.visible = false;
    this.scene.add(this.landingRing);

    // Glowing luminous energy ball trail ribbon (color-coded by shot type!)
    this.trailMax = 28;
    this.trailPoints = [];
    const posArr = new Float32Array(this.trailMax * 2 * 3);
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const indices = [];
    for (let i = 0; i < this.trailMax - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    tGeo.setIndex(indices);
    this.trailMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.trailMesh = new THREE.Mesh(tGeo, this.trailMat);
    this.trailMesh.frustumCulled = false;
    this.scene.add(this.trailMesh);
  }

  clearTrail() {
    this.trailPoints = [];
    this.trailMesh.geometry.setDrawRange(0, 0);
  }

  setTrailColor(hex) {
    this.trailMat.color.set(hex);
  }

  pushTrailPoint(pos) {
    this.trailPoints.push(pos.clone());
    if (this.trailPoints.length > this.trailMax) this.trailPoints.shift();
    const n = this.trailPoints.length;
    if (n < 2) {
      this.trailMesh.geometry.setDrawRange(0, 0);
      return;
    }
    const attr = this.trailMesh.geometry.getAttribute('position');
    const arr = attr.array;
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n; i++) {
      const p = this.trailPoints[i];
      const next = this.trailPoints[Math.min(n - 1, i + 1)];
      const prev = this.trailPoints[Math.max(0, i - 1)];
      const tan = next.clone().sub(prev);
      if (tan.lengthSq() < 1e-6) tan.set(0, 0, -1);
      else tan.normalize();
      const side = new THREE.Vector3().crossVectors(tan, up);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      else side.normalize();
      const frac = i / (n - 1);
      const halfW = 0.015 + frac * 0.11;
      const l = p.clone().addScaledVector(side, -halfW);
      const r = p.clone().addScaledVector(side, halfW);
      const base = i * 6;
      arr[base] = l.x; arr[base + 1] = l.y; arr[base + 2] = l.z;
      arr[base + 3] = r.x; arr[base + 4] = r.y; arr[base + 5] = r.z;
    }
    attr.needsUpdate = true;
    this.trailMesh.geometry.setDrawRange(0, (n - 1) * 6);
  }

  spawnImpactBurst(worldPos, colorHex = 0xffe066, shake = 0.14) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.08, 0.26, 28),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95, side: THREE.DoubleSide })
    );
    ring.position.copy(worldPos);
    ring.lookAt(this.camera.position);
    this.scene.add(ring);
    this.sparkRings.push({ mesh: ring, age: 0, life: 0.24 });
    this.shakeAmount = Math.max(this.shakeAmount, shake);
  }

  spawnSneakerDust(x, z) {
    const puff = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xe8f4f8, transparent: true, opacity: 0.55 })
    );
    puff.position.set(x + (Math.random() - 0.5) * 0.25, 0.08, z + (Math.random() - 0.5) * 0.25);
    this.scene.add(puff);
    this.dustPuffs.push({
      mesh: puff,
      vx: (Math.random() - 0.5) * 0.8,
      vy: 0.55 + Math.random() * 0.45,
      vz: (Math.random() - 0.5) * 0.8,
      age: 0,
      life: 0.36,
    });
  }

  spawnSplitStepRing(x, z) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.42, 36),
      new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.95, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.028, z);
    this.scene.add(ring);
    this.groundRings.push({ mesh: ring, age: 0, life: 0.48 });

    // Radial burst of golden-tinted sneaker dust puffs around feet
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xffe89e, transparent: true, opacity: 0.68 })
      );
      puff.position.set(x + Math.cos(ang) * 0.32, 0.09, z + Math.sin(ang) * 0.32);
      this.scene.add(puff);
      this.dustPuffs.push({
        mesh: puff,
        vx: Math.cos(ang) * 1.9,
        vy: 0.65 + Math.random() * 0.35,
        vz: Math.sin(ang) * 1.9,
        age: 0,
        life: 0.44,
      });
    }
  }

  triggerCrowdCheer(duration = 1.6) {
    this.cheerTimer = Math.max(this.cheerTimer, duration);
  }

  setLandingMarker(x, z, visible, inStrikeWindow = false, mode = 'normal') {
    this.landingRing.visible = visible;
    if (!visible) return;
    this.landingRing.position.set(x, 0.018, z);
    const col = mode === 'smash'
      ? 0xff7a2f
      : mode === 'net'
        ? 0x38e8ff
        : inStrikeWindow
          ? 0xffe14d
          : 0x52ffbe;
    this.landingOuterMat.color.setHex(col);
    this.landingInnerMat.color.setHex(col);
    const baseScale = mode === 'smash' ? 1.38 : mode === 'net' ? 1.15 : 1.0;
    const pulse = inStrikeWindow || mode === 'smash'
      ? (baseScale * (1.06 + 0.18 * Math.sin(performance.now() * 0.02)))
      : (baseScale * (0.95 + 0.06 * Math.sin(performance.now() * 0.008)));
    this.landingRing.scale.set(pulse, 1, pulse);
  }

  updateGripCameraGoal(playerX, playerZ) {
    // Close-up 3/4 portrait camera showing the protagonist & live racket clearly on the left side!
    this.camGoalPos.set(playerX + 1.15, 1.72, playerZ + 2.75);
    this.camGoalTarget.set(playerX + 0.78, 1.20, playerZ - 0.15);
  }

  updateCameraGoal(playerX, playerZ, ballPos, inRally) {
    // Sleek Switch/TopSpin dynamic behind-the-player broadcast camera (tracks net approaches & high lobs!)
    const camX = playerX * 0.48;
    const camZ = Math.max(12.2, playerZ + 7.0);
    const lobLift = ballPos && ballPos.y > 3.2 ? Math.min(1.6, (ballPos.y - 3.2) * 0.35) : 0;
    const camY = (inRally ? 4.95 : 5.35) + lobLift * 0.4;
    this.camGoalPos.set(camX, camY, camZ);
    const lookX = playerX * 0.24 + (ballPos ? ballPos.x * 0.16 : 0);
    const lookY = 1.15 + lobLift * 0.55;
    const lookZ = ballPos ? Math.max(-5.5, Math.min(3.5, ballPos.z * 0.32 - 1.2)) : -1.8;
    this.camGoalTarget.set(lookX, lookY, lookZ);
  }

  render(dt) {
    const now = performance.now() * 0.001;

    // Gentle palm tree sway
    for (const p of this.palmFronds) {
      p.crown.rotation.z = Math.sin(now * 1.15 + p.phase) * 0.045;
    }

    // Subtle crowd bounce on points/winners
    if (this.cheerTimer > 0 && this.crowdInstanced) {
      this.cheerTimer = Math.max(0, this.cheerTimer - dt);
      const dummy = new THREE.Object3D();
      const amp = Math.min(1, this.cheerTimer) * 0.22;
      for (let i = 0; i < this.crowdMeta.length; i++) {
        const m = this.crowdMeta[i];
        const hop = Math.abs(Math.sin(now * 8.5 + m.phase)) * amp;
        dummy.position.set(m.x, m.y + hop, m.z);
        dummy.updateMatrix();
        this.crowdInstanced.setMatrixAt(i, dummy.matrix);
      }
      this.crowdInstanced.instanceMatrix.needsUpdate = true;
    }

    // Update impact spark rings
    for (let i = this.sparkRings.length - 1; i >= 0; i--) {
      const s = this.sparkRings[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        s.mesh.material.dispose();
        this.sparkRings.splice(i, 1);
      } else {
        const u = s.age / s.life;
        const sc = 0.7 + u * 3.4;
        s.mesh.scale.set(sc, sc, 1);
        s.mesh.material.opacity = (1 - u) * 0.95;
      }
    }

    // Update split-step golden ground rings
    for (let i = this.groundRings.length - 1; i >= 0; i--) {
      const g = this.groundRings[i];
      g.age += dt;
      if (g.age >= g.life) {
        this.scene.remove(g.mesh);
        g.mesh.geometry.dispose();
        g.mesh.material.dispose();
        this.groundRings.splice(i, 1);
      } else {
        const u = g.age / g.life;
        const sc = 0.8 + u * 3.8;
        g.mesh.scale.set(sc, sc, 1);
        g.mesh.material.opacity = (1 - u) * 0.9;
      }
    }

    // Update sneaker dust puffs
    for (let i = this.dustPuffs.length - 1; i >= 0; i--) {
      const p = this.dustPuffs[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.dustPuffs.splice(i, 1);
      } else {
        const u = p.age / p.life;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        const sc = 1 + u * 1.4;
        p.mesh.scale.set(sc, sc, sc);
        p.mesh.material.opacity = (1 - u) * 0.5;
      }
    }

    // Smooth camera follow + impact punch shake
    const smooth = 1 - Math.exp(-dt * 4.8);
    this.camPos.lerp(this.camGoalPos, smooth);
    this.camTarget.lerp(this.camGoalTarget, smooth);

    this.camera.position.copy(this.camPos);
    if (this.shakeAmount > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeAmount;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeAmount;
      this.shakeAmount *= Math.exp(-dt * 14);
    }
    this.camera.lookAt(this.camTarget);
    this.renderer.render(this.scene, this.camera);
  }
}
