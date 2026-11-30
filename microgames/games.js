// All 5 Bespoke 6-Axis Motion Party Microgames
// Each microgame exports: id, title, verb, color, bg, duration, imuHint, kbHint, init(), update(dt, input, sfx), draw(ctx, w, h)

function spawnBurst(list, x, y, color, count = 14, speed = 220, kind = 'spark') {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = (0.3 + Math.random() * 0.8) * speed;
    const maxLife = 0.4 + Math.random() * 0.35;
    list.push({
      x, y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s - 40,
      r: 3 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 8,
      color,
      kind,
      life: maxLife,
      maxLife,
    });
  }
}

function stepParticles(list, dt, gravity = 420) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.vy += gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.vrot) p.rot += p.vrot * dt;
    p.life -= dt;
    if (p.life <= 0) list.splice(i, 1);
  }
}

function drawParticles(ctx, list, sprites) {
  for (const p of list) {
    const a = Math.max(0, p.life / p.maxLife);
    const key = p.kind || 'spark';
    const isSmoke = key === 'smoke';
    const sz = p.r * (isSmoke ? 12 : 7.8);
    if (sprites && sprites.draw(ctx, key, p.x, p.y, sz, sz, { rot: p.rot || 0, alpha: a * (isSmoke ? 0.52 : 0.92), additive: !isSmoke })) {
      if (!isSmoke) {
        ctx.globalAlpha = a * 0.8;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

export const MICROGAMES = [
  // =========================================================================
  // 1. 颠勺翻煎饼 (Pancake Flip)
  // =========================================================================
  {
    id: 'pancake',
    title: '颠勺翻煎饼',
    verb: '上甩翻面！FLIP!',
    badge: '🥞',
    accent: '#f59e0b',
    bgTop: '#451a03',
    bgBot: '#1c1917',
    duration: 6.2,
    imuHint: 'StickS3：手腕猛向上甩抛起煎饼，再放平稳接！',
    kbHint: '键鼠：按 Space / ↑ / 点击抛起，A/D 稳住平底锅接住！',

    init() {
      return {
        phase: 'ready', // 'ready' | 'air' | 'caught' | 'dropped'
        panX: 0,        // -1..+1
        panTilt: 0,     // radians
        panLift: 0,
        cakeX: 0,
        cakeY: 0,       // height above pan (0 = in pan, + = up)
        cakeVx: 0,
        cakeVy: 0,
        cakeRot: 0,     // radians, >= Math.PI means flipped!
        cakeSpin: 0,
        flipped: false,
        result: null,   // null | 'win' | 'lose'
        particles: [],
        sizzleT: 0,
      };
    },

    update(s, dt, input, sfx) {
      s.sizzleT += dt;
      stepParticles(s.particles, dt, 380);
      s.panLift = Math.max(0, s.panLift - dt * 120);

      // Steer & level pan using zero-drift roll (or A/D)
      const targetPanX = Math.max(-0.55, Math.min(0.55, input.roll * 0.6));
      s.panX += (targetPanX - s.panX) * Math.min(1, dt * 12);
      s.panTilt += (input.roll * 0.38 - s.panTilt) * Math.min(1, dt * 12);

      if (s.phase === 'ready') {
        s.cakeX = s.panX;
        s.cakeY = 0;
        const flickUp = input.upFlick || input.actionJustPressed;
        if (flickUp) {
          s.phase = 'air';
          s.panLift = 26;
          s.cakeVy = 690;
          s.cakeVx = s.panTilt * 0.42;
          s.cakeSpin = 9.2; // cleanly flips > 180 deg in air!
          sfx.whoosh(1.25);
          spawnBurst(s.particles, 0, 0, '#fde047', 16, 190, 'spark');
        }
      } else if (s.phase === 'air') {
        s.cakeVy -= 980 * dt;
        s.cakeY += s.cakeVy * dt;
        s.cakeX += s.cakeVx * dt;
        s.cakeRot += s.cakeSpin * dt;
        if (s.cakeRot >= Math.PI * 0.85) s.flipped = true;

        // Coming back down to skillet height
        if (s.cakeY <= 0 && s.cakeVy < 0) {
          const offset = Math.abs(s.cakeX - s.panX);
          const levelOk = Math.abs(s.panTilt) < 0.34;
          if (offset < 0.34 && levelOk && s.flipped) {
            s.phase = 'caught';
            s.cakeY = 0;
            s.cakeX = s.panX;
            s.cakeRot = Math.PI;
            s.result = 'win';
            sfx.hit(0.65);
            sfx.chime(6);
            spawnBurst(s.particles, 0, 0, '#34f5a8', 20, 240, 'star');
            spawnBurst(s.particles, 0, -10, '#fde047', 10, 170, 'spark');
          } else {
            s.phase = 'dropped';
            s.result = 'lose';
            sfx.fail();
            spawnBurst(s.particles, 0, 0, '#f87171', 16, 200, 'smoke');
          }
        }
      } else if (s.phase === 'dropped') {
        s.cakeY -= 420 * dt;
      }
      return s.result;
    },

    draw(s, ctx, w, h, sprites) {
      const cx = w * 0.5;
      const baseY = h * 0.72;
      const scale = Math.min(w, h) / 600;

      // Kitchen tiles backdrop
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 2;
      for (let x = 0; x < w; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = 0; y < h; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

      // Stove flames beneath skillet (FluentUI fire + gas flame glow)
      ctx.save();
      ctx.translate(cx, baseY + 56 * scale);
      for (let i = -3; i <= 3; i++) {
        const fh = (18 + Math.sin(s.sizzleT * 24 + i) * 6) * scale;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.75)';
        ctx.beginPath();
        ctx.ellipse(i * 22 * scale, 0, 9 * scale, fh, 0, 0, Math.PI * 2);
        ctx.fill();
        if (i % 2 === 0 && sprites) {
          const fSz = (32 + Math.sin(s.sizzleT * 20 + i) * 6) * scale;
          sprites.draw(ctx, 'fire', i * 24 * scale, -4 * scale, fSz, fSz, { alpha: 0.78 });
        }
      }
      ctx.restore();

      const panScreenX = cx + s.panX * 220 * scale;
      const panScreenY = baseY - s.panLift * scale;

      // Skillet handle & cast-iron pan
      ctx.save();
      ctx.translate(panScreenX, panScreenY);
      ctx.rotate(s.panTilt);

      // Handle
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(108 * scale, -8 * scale, 130 * scale, 22 * scale, 10 * scale);
      ctx.fill();

      // Cast-iron pan body
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 4 * scale;
      ctx.beginPath();
      ctx.moveTo(-125 * scale, -12 * scale);
      ctx.lineTo(125 * scale, -12 * scale);
      ctx.lineTo(100 * scale, 26 * scale);
      ctx.lineTo(-100 * scale, 26 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Level guide badge when airborne
      if (s.phase === 'air') {
        const ok = Math.abs(s.panTilt) < 0.34;
        ctx.fillStyle = ok ? '#34f5a8' : '#f87171';
        ctx.font = `900 ${Math.round(16 * scale)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(ok ? '✓ 锅面平稳！接住！' : '⚠ 请放平平底锅！', 0, 52 * scale);
      }
      ctx.restore();

      // Pancake (Real MIT FluentUI 3D pancakes sprite with 3D flip squash!)
      const cakeScreenX = cx + s.cakeX * 220 * scale;
      const cakeScreenY = baseY - 24 * scale - s.cakeY * 0.95 * scale;
      const cosFlip = Math.cos(s.cakeRot);
      const isBrowned = cosFlip < 0;

      ctx.save();
      ctx.translate(cakeScreenX, cakeScreenY);
      ctx.rotate(s.phase === 'ready' ? s.panTilt : Math.sin(s.cakeRot) * 0.25);

      const thickness = Math.max(0.2, Math.abs(cosFlip));
      if (sprites && sprites.get('pancakes')) {
        if (s.flipped && isBrowned) {
          sprites.draw(ctx, 'star', 0, -14 * scale, 155 * scale, 155 * scale, { rot: s.sizzleT * 2.5, alpha: 0.45, additive: true });
        }
        ctx.save();
        ctx.scale(1, 0.32 + thickness * 0.68);
        sprites.draw(ctx, 'pancakes', 0, -12 * scale, 185 * scale, 165 * scale, { rot: isBrowned ? Math.PI : 0 });
        ctx.restore();
      } else {
        // Procedural fallback while sprite loads
        const rx = 86 * scale;
        const ry = 22 * scale * thickness + 8 * scale;

        ctx.fillStyle = isBrowned ? '#b45309' : '#f59e0b';
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = isBrowned ? '#d97706' : '#fef08a';
        ctx.beginPath();
        ctx.ellipse(0, -2 * scale, rx * 0.82, ry * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();

        if (isBrowned && thickness > 0.45) {
          ctx.fillStyle = '#fef9c3';
          ctx.fillRect(-14 * scale, -10 * scale, 28 * scale, 16 * scale);
        }
      }
      ctx.restore();

      // Prompt arrow when ready
      if (s.phase === 'ready') {
        const bob = Math.sin(s.sizzleT * 10) * 10 * scale;
        ctx.fillStyle = '#fde047';
        ctx.font = `900 ${Math.round(30 * scale)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('⬆ 向上猛甩！', cx, baseY - 150 * scale + bob);
      }

      ctx.save();
      ctx.translate(panScreenX, panScreenY - 10 * scale);
      drawParticles(ctx, s.particles, sprites);
      ctx.restore();
    },
  },

  // =========================================================================
  // 2. 节奏切菜 (Speed Chop)
  // =========================================================================
  {
    id: 'chop',
    title: '节奏切菜',
    verb: '切完 8 片！CHOP!',
    badge: '🥕',
    accent: '#fb923c',
    bgTop: '#14532d',
    bgBot: '#052e16',
    duration: 5.8,
    imuHint: 'StickS3：连续有节奏地向下劈切 8 下！',
    kbHint: '键鼠：快速连按 Space / ↓ 或疯狂点击鼠标切菜！',

    init() {
      return {
        targetCuts: 8,
        cuts: 0,
        knifeY: 0,       // 0 = raised, 1 = chopped down
        chopCooldown: 0,
        slices: [],
        particles: [],
        boardShake: 0,
        result: null,
      };
    },

    update(s, dt, input, sfx) {
      s.chopCooldown = Math.max(0, s.chopCooldown - dt);
      s.knifeY = Math.max(0, s.knifeY - dt * 7.5);
      s.boardShake = Math.max(0, s.boardShake - dt * 28);
      stepParticles(s.particles, dt, 620);

      for (const sl of s.slices) {
        sl.x += sl.vx * dt;
        sl.y += sl.vy * dt;
        sl.vy += 680 * dt;
        if (sl.y > 0) { sl.y = 0; sl.vy *= -0.3; sl.vx *= 0.72; }
        sl.rot += sl.vrot * dt;
      }

      const doChop = (input.downChop || input.actionJustPressed) && s.chopCooldown <= 0 && s.result === null;
      if (doChop) {
        s.cuts++;
        s.knifeY = 1;
        s.chopCooldown = 0.13;
        s.boardShake = 8;
        sfx.slash(s.cuts);

        s.slices.push({
          x: 16 + s.cuts * 4,
          y: -12,
          vx: 110 + Math.random() * 95,
          vy: -150 - Math.random() * 90,
          rot: 0,
          vrot: 4 + Math.random() * 5,
        });
        spawnBurst(s.particles, 0, 0, '#fb923c', 12, 220, 'spark');

        if (s.cuts >= s.targetCuts) {
          s.result = 'win';
          sfx.chime(8);
          spawnBurst(s.particles, 0, -20, '#fde047', 24, 260, 'star');
        }
      }
      return s.result;
    },

    draw(s, ctx, w, h, sprites) {
      const cx = w * 0.5;
      const cy = h * 0.62;
      const scale = Math.min(w, h) / 600;
      const sh = s.boardShake > 0.2 ? (Math.random() - 0.5) * s.boardShake : 0;

      ctx.save();
      ctx.translate(cx + sh, cy + sh);

      // Wooden Cutting Board
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.roundRect(-240 * scale, -40 * scale, 480 * scale, 150 * scale, 22 * scale);
      ctx.fill();
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.roundRect(-225 * scale, -28 * scale, 450 * scale, 126 * scale, 16 * scale);
      ctx.fill();

      // Remaining Carrot Body on left side of blade (Real MIT FluentUI 3D carrot!)
      const remain = Math.max(0, 1 - s.cuts / s.targetCuts);
      const bodyLen = 220 * remain * scale;
      if (remain > 0.01) {
        if (sprites && sprites.get('carrot')) {
          ctx.save();
          // Clip cleanly at the chop line (x = 12*scale) and slide carrot rightward as slices come off!
          ctx.beginPath();
          ctx.rect(-260 * scale, -95 * scale, 272 * scale, 210 * scale);
          ctx.clip();
          const slideX = (-120 + (1 - remain) * 185) * scale;
          sprites.draw(ctx, 'carrot', slideX, 14 * scale, 250 * scale, 250 * scale, { rot: -Math.PI * 0.75 });
          ctx.restore();
        } else {
          // Procedural carrot fallback while loading
          ctx.fillStyle = '#22c55e';
          for (let i = -1; i <= 1; i++) {
            ctx.beginPath();
            ctx.ellipse((-bodyLen - 26 * scale), (10 + i * 16) * scale, 34 * scale, 10 * scale, i * 0.35, 0, Math.PI * 2);
            ctx.fill();
          }
          const cg = ctx.createLinearGradient(0, -22 * scale, 0, 44 * scale);
          cg.addColorStop(0, '#fdba74');
          cg.addColorStop(0.5, '#f97316');
          cg.addColorStop(1, '#c2410c');
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.roundRect(-bodyLen, -14 * scale, bodyLen + 6 * scale, 52 * scale, 14 * scale);
          ctx.fill();
        }
      }

      // Popped-off Carrot Slices on right!
      for (const sl of s.slices) {
        ctx.save();
        ctx.translate(sl.x * scale, (16 + sl.y) * scale);
        ctx.rotate(sl.rot);
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.ellipse(0, 0, 12 * scale, 24 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fed7aa';
        ctx.beginPath();
        ctx.ellipse(0, 0, 5 * scale, 11 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Gleaming Chef Knife (Real MIT FluentUI 3D kitchen_knife!)
      const bladeY = (-165 + s.knifeY * 145) * scale;
      ctx.save();
      ctx.translate(32 * scale, bladeY);
      const chopAngle = -0.18 + s.knifeY * 0.24;
      if (sprites && sprites.draw(ctx, 'knife', 0, -14 * scale, 235 * scale, 235 * scale, { rot: Math.PI * 0.25 + chopAngle, flipX: true })) {
        if (s.knifeY > 0.65) {
          sprites.draw(ctx, 'spark', -26 * scale, 28 * scale, 125 * scale, 125 * scale, { rot: s.cuts * 1.1, alpha: 0.9, additive: true });
        }
      } else {
        // Procedural cleaver fallback while loading
        ctx.translate(-22 * scale, 0);
        ctx.rotate(chopAngle);
        const bg = ctx.createLinearGradient(0, -40 * scale, 0, 45 * scale);
        bg.addColorStop(0, '#f8fafc');
        bg.addColorStop(0.6, '#cbd5e1');
        bg.addColorStop(1, '#ffffff');
        ctx.fillStyle = bg;
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 3 * scale;
        ctx.beginPath();
        ctx.roundRect(-95 * scale, -45 * scale, 180 * scale, 82 * scale, 8 * scale);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#451a03';
        ctx.beginPath();
        ctx.roundRect(80 * scale, -34 * scale, 95 * scale, 28 * scale, 8 * scale);
        ctx.fill();
      }
      ctx.restore();

      // Big Slice Counter
      ctx.fillStyle = '#fde047';
      ctx.font = `900 ${Math.round(44 * scale)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`${s.cuts} / ${s.targetCuts}`, 0, -185 * scale);

      drawParticles(ctx, s.particles, sprites);
      ctx.restore();
    },
  },

  // =========================================================================
  // 3. 拧开汽水瓶盖 (Cap Twist)
  // =========================================================================
  {
    id: 'twist',
    title: '拧开汽水瓶盖',
    verb: '旋转拧开！TWIST!',
    badge: '🍾',
    accent: '#22d3ee',
    bgTop: '#083344',
    bgBot: '#0f172a',
    duration: 6.2,
    imuHint: 'StickS3：像拧瓶盖一样持续旋转手柄！',
    kbHint: '键鼠：交替狂按 A / D（或 ← / →）或画圈滑动鼠标！',

    init() {
      return {
        progress: 0, // 0..100
        angle: 0,
        popped: false,
        capY: 0,
        capVy: 0,
        capRot: 0,
        lastClickTick: 0,
        bubbles: Array.from({ length: 18 }, () => ({
          x: (Math.random() - 0.5) * 90,
          y: Math.random() * 190,
          r: 3 + Math.random() * 6,
          spd: 40 + Math.random() * 70,
        })),
        particles: [],
        result: null,
      };
    },

    update(s, dt, input, sfx) {
      stepParticles(s.particles, dt, 480);
      for (const b of s.bubbles) {
        b.y -= b.spd * dt * (1 + s.progress * 0.02);
        if (b.y < 0) b.y = 190;
      }

      if (s.popped) {
        s.capVy += 880 * dt;
        s.capY += s.capVy * dt;
        s.capRot += 14 * dt;
        return s.result;
      }

      // Accumulate axial rotation from StickS3 gyro OR alternating keyboard/mouse spin!
      const twistRate = input.twistPower; // degrees/sec equivalent
      if (twistRate > 20) {
        const gain = twistRate * dt * 0.088;
        s.progress = Math.min(100, s.progress + gain);
        s.angle += twistRate * dt * 0.035;

        if (s.progress - s.lastClickTick >= 12) {
          s.lastClickTick = s.progress;
          sfx.tone({ freq: 420 + s.progress * 4.5, duration: 0.05, type: 'triangle', gain: 0.14 });
        }

        if (s.progress >= 100) {
          s.popped = true;
          s.capVy = -720;
          s.result = 'win';
          sfx.splash();
          sfx.chime(9);
          spawnBurst(s.particles, 0, -110, '#67e8f9', 24, 320, 'spark');
          spawnBurst(s.particles, 0, -110, '#fde047', 16, 260, 'star');
          spawnBurst(s.particles, 0, -115, '#ffffff', 12, 200, 'smoke');
        }
      }
      return s.result;
    },

    draw(s, ctx, w, h, sprites) {
      const cx = w * 0.5;
      const cy = h * 0.6;
      const scale = Math.min(w, h) / 600;

      ctx.save();
      ctx.translate(cx, cy);

      // Circular progress ring around bottle neck
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 12 * scale;
      ctx.beginPath();
      ctx.arc(0, -105 * scale, 86 * scale, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 12 * scale;
      ctx.beginPath();
      ctx.arc(0, -105 * scale, 86 * scale, -Math.PI / 2, -Math.PI / 2 + (s.progress / 100) * Math.PI * 2);
      ctx.stroke();

      // Real MIT FluentUI 3D Popping Bottle (rotated upright!)
      const wobble = s.popped ? 0 : Math.sin(s.angle * 0.8) * 0.045;
      const drewBottle = sprites && sprites.get('bottle');
      if (drewBottle) {
        ctx.save();
        // While unscrewing, clip off the pre-popped top cork so the live animated twisting cap sits cleanly on the neck
        if (!s.popped) {
          ctx.beginPath();
          ctx.rect(-200 * scale, -102 * scale, 400 * scale, 360 * scale);
          ctx.clip();
        }
        sprites.draw(ctx, 'bottle', 0, 56 * scale, 325 * scale, 325 * scale, { rot: Math.PI * 0.25 + wobble });
        ctx.restore();

        // Rising Fizz Bubbles glimmering along bottle front
        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        for (const b of s.bubbles) {
          ctx.beginPath();
          ctx.arc(b.x * 0.65 * scale, (18 + b.y * 0.85) * scale, b.r * 0.75 * scale, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Procedural bottle fallback while loading
        ctx.fillStyle = 'rgba(6, 182, 212, 0.45)';
        ctx.strokeStyle = '#a5f3fc';
        ctx.lineWidth = 4 * scale;
        ctx.beginPath();
        ctx.moveTo(-34 * scale, -105 * scale);
        ctx.lineTo(-34 * scale, -40 * scale);
        ctx.quadraticCurveTo(-82 * scale, -5 * scale, -82 * scale, 55 * scale);
        ctx.lineTo(-82 * scale, 185 * scale);
        ctx.quadraticCurveTo(-82 * scale, 205 * scale, -60 * scale, 205 * scale);
        ctx.lineTo(60 * scale, 205 * scale);
        ctx.quadraticCurveTo(82 * scale, 205 * scale, 82 * scale, 185 * scale);
        ctx.lineTo(82 * scale, 55 * scale);
        ctx.quadraticCurveTo(82 * scale, -5 * scale, 34 * scale, -40 * scale);
        ctx.lineTo(34 * scale, -105 * scale);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        for (const b of s.bubbles) {
          ctx.beginPath();
          ctx.arc(b.x * scale, (10 + b.y) * scale, b.r * scale, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = '#0ea5e9';
        ctx.fillRect(-76 * scale, 55 * scale, 152 * scale, 72 * scale);
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${Math.round(24 * scale)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('FIZZ SODA', 0, 98 * scale);

        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 3 * scale;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(-34 * scale, (-96 + i * 11) * scale);
          ctx.lineTo(34 * scale, (-90 + i * 11) * scale);
          ctx.stroke();
        }
      }

      // Rotating Bottle Cap rising off the neck!
      const rise = (s.progress / 100) * 32;
      ctx.save();
      ctx.translate(0, (-112 - rise + s.capY) * scale);
      ctx.rotate(s.capRot);
      ctx.fillStyle = '#f43f5e';
      ctx.strokeStyle = '#fecdd3';
      ctx.lineWidth = 3 * scale;
      ctx.beginPath();
      ctx.roundRect(-42 * scale, -22 * scale, 84 * scale, 34 * scale, 8 * scale);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2.5 * scale;
      for (let i = -3; i <= 3; i++) {
        const ox = (((i * 14 + s.angle * 16) % 72) + 72) % 72 - 36;
        ctx.beginPath();
        ctx.moveTo(ox * scale, -18 * scale);
        ctx.lineTo(ox * scale, 8 * scale);
        ctx.stroke();
      }
      ctx.restore();

      // Big percentage label
      ctx.fillStyle = '#67e8f9';
      ctx.font = `900 ${Math.round(32 * scale)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(s.popped ? '💥 POP!!' : `↻ ${Math.round(s.progress)}%`, 0, -210 * scale);

      drawParticles(ctx, s.particles, sprites);
      ctx.restore();
    },
  },

  // =========================================================================
  // 4. 精准倒水 (Precision Pour)
  // =========================================================================
  {
    id: 'pour',
    title: '精准倒水',
    verb: '停在绿线区！POUR!',
    badge: '🥤',
    accent: '#34f5a8',
    bgTop: '#1e1b4b',
    bgBot: '#0f172a',
    duration: 6.8,
    imuHint: 'StickS3：倾斜倒水，水位进入绿色目标区立刻回正！',
    kbHint: '键鼠：按住 Space / D / 鼠标左键倒水，松手回正停在绿区！',

    init() {
      return {
        level: 0.05,       // 0..1.0
        minZone: 0.62,
        maxZone: 0.84,
        pitcherTilt: 0,    // 0..1
        pouring: false,
        holdGreenSec: 0,
        streamT: 0,
        particles: [],
        result: null,
      };
    },

    update(s, dt, input, sfx) {
      s.streamT += dt;
      stepParticles(s.particles, dt, 460);
      if (s.result !== null) return s.result;

      // Pour intensity from StickS3 tilt (roll or pitch) OR Space/Mouse hold
      let tiltPour = 0;
      if (input.holdAction) {
        tiltPour = 0.82;
      } else if (input.imuActive) {
        const mag = Math.max(Math.abs(input.roll), Math.abs(input.pitch));
        if (mag > 0.22) tiltPour = Math.min(1, (mag - 0.22) / 0.52);
      }

      s.pitcherTilt += (tiltPour - s.pitcherTilt) * Math.min(1, dt * 11);
      s.pouring = s.pitcherTilt > 0.14;

      if (s.pouring) {
        const rate = 0.28 + s.pitcherTilt * 0.34;
        s.level += rate * dt;
        if (Math.random() < 0.35) {
          sfx.tone({ freq: 260 + s.level * 520, duration: 0.045, type: 'sine', gain: 0.06 });
        }
        if (Math.random() < 0.5) {
          spawnBurst(s.particles, 0, 140 - s.level * 240, '#f472b6', 2, 90, 'spark');
        }
      }

      // Overflow check!
      if (s.level > 0.90) {
        s.result = 'lose';
        sfx.splash();
        sfx.fail();
        spawnBurst(s.particles, 0, -100, '#f472b6', 26, 260, 'smoke');
        return s.result;
      }

      // If stopped cleanly inside target green band, hold 0.65s for crisp WIN!
      const inBand = s.level >= s.minZone && s.level <= s.maxZone;
      if (inBand && !s.pouring) {
        s.holdGreenSec += dt;
        if (s.holdGreenSec >= 0.62) {
          s.result = 'win';
          sfx.chime(7);
          spawnBurst(s.particles, 0, -40, '#34f5a8', 26, 240, 'star');
        }
      } else {
        s.holdGreenSec = 0;
      }
      return s.result;
    },

    onTimeout(s) {
      return (s.level >= s.minZone && s.level <= s.maxZone) ? 'win' : 'lose';
    },

    draw(s, ctx, w, h, sprites) {
      const cx = w * 0.5;
      const cy = h * 0.6;
      const scale = Math.min(w, h) / 600;

      ctx.save();
      ctx.translate(cx, cy);

      // Tall Cup dimensions
      const gw = 148 * scale;
      const gh = 260 * scale;
      const topY = -110 * scale;
      const botY = topY + gh;

      // Pouring Beverage Box above-left of cup (Real MIT FluentUI 3D beverage_box!)
      ctx.save();
      ctx.translate(-145 * scale, -175 * scale);
      ctx.rotate(s.pitcherTilt * 1.05);
      if (!sprites || !sprites.draw(ctx, 'beverageBox', 0, 0, 148 * scale, 148 * scale)) {
        // Procedural pitcher fallback while loading
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 4 * scale;
        ctx.beginPath();
        ctx.roundRect(-45 * scale, -55 * scale, 90 * scale, 110 * scale, 16 * scale);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(42 * scale, -45 * scale);
        ctx.lineTo(74 * scale, -56 * scale);
        ctx.lineTo(42 * scale, -18 * scale);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Sparkling Liquid Stream when pouring
      if (s.pouring) {
        const liqTopY = botY - Math.min(1, s.level) * gh;
        ctx.strokeStyle = '#f472b6';
        ctx.lineWidth = (7 + s.pitcherTilt * 9) * scale;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-78 * scale, -160 * scale);
        ctx.quadraticCurveTo(0, -155 * scale, 0, liqTopY);
        ctx.stroke();
      }

      // Real MIT FluentUI 3D Cup with Straw behind translucent precision fill window!
      const hasCup = sprites && sprites.draw(ctx, 'cupStraw', 0, -14 * scale, 290 * scale, 355 * scale, { alpha: 0.94 });

      // Translucent Precision Meter Window inside cup so level & green target band stay razor-clear
      if (hasCup) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
        ctx.beginPath();
        ctx.roundRect(-gw * 0.52, topY, gw * 1.04, gh, 14 * scale);
        ctx.fill();
      }

      // Target Safe Green Zone Overlay inside glass
      const minY = botY - s.minZone * gh;
      const maxY = botY - s.maxZone * gh;
      ctx.fillStyle = 'rgba(52, 245, 168, 0.28)';
      ctx.fillRect(-gw * 0.5, maxY, gw, minY - maxY);

      // Liquid Fill inside Glass
      const clampedLv = Math.min(1.02, s.level);
      const fillH = clampedLv * gh;
      const liqGrad = ctx.createLinearGradient(0, botY - fillH, 0, botY);
      liqGrad.addColorStop(0, '#f472b6');
      liqGrad.addColorStop(1, '#9d174d');
      ctx.fillStyle = liqGrad;
      ctx.fillRect(-gw * 0.48, botY - fillH, gw * 0.96, fillH);

      // Wavy meniscus
      ctx.fillStyle = '#fbcfe8';
      ctx.beginPath();
      ctx.ellipse(0, botY - fillH, gw * 0.48, 7 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Glass Outline
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = hasCup ? 3.5 * scale : 5 * scale;
      ctx.beginPath();
      ctx.moveTo(-gw * 0.52, topY);
      ctx.lineTo(-gw * 0.48, botY);
      ctx.lineTo(gw * 0.48, botY);
      ctx.lineTo(gw * 0.52, topY);
      ctx.stroke();

      // MAX / MIN Dashed Target Markers
      ctx.strokeStyle = '#34f5a8';
      ctx.lineWidth = 3 * scale;
      ctx.setLineDash([7 * scale, 5 * scale]);
      ctx.beginPath();
      ctx.moveTo(-gw * 0.65, minY); ctx.lineTo(gw * 0.65, minY);
      ctx.moveTo(-gw * 0.65, maxY); ctx.lineTo(gw * 0.65, maxY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = `800 ${Math.round(14 * scale)}px sans-serif`;
      ctx.fillStyle = '#34f5a8';
      ctx.textAlign = 'left';
      ctx.fillText('MAX ▲', gw * 0.7, maxY + 5 * scale);
      ctx.fillText('MIN ▼', gw * 0.7, minY + 5 * scale);

      // Status Callout
      const inBand = s.level >= s.minZone && s.level <= s.maxZone;
      ctx.textAlign = 'center';
      ctx.font = `900 ${Math.round(28 * scale)}px sans-serif`;
      ctx.fillStyle = s.level > 0.9 ? '#f87171' : inBand ? '#34f5a8' : '#fde047';
      const msg = s.level > 0.9
        ? '💦 倒溢出了！'
        : inBand
          ? (s.pouring ? '✋ 立刻停手回正！' : `✓ 稳住! ${Math.round((s.holdGreenSec / 0.62) * 100)}%`)
          : '倾斜手柄 / 按住 Space 倒水';
      ctx.fillText(msg, 0, -210 * scale);

      drawParticles(ctx, s.particles, sprites);
      ctx.restore();
    },
  },

  // =========================================================================
  // 5. 狂摇可乐喷发 (Soda Shake)
  // =========================================================================
  {
    id: 'shake',
    title: '狂摇可乐喷发',
    verb: '狂摇发射！SHAKE!',
    badge: '🚀',
    accent: '#ef4444',
    bgTop: '#450a0a',
    bgBot: '#090d16',
    duration: 5.8,
    imuHint: 'StickS3：高频上下狂摇手柄给可乐加压！',
    kbHint: '键鼠：疯狂连按 Space 或来回高速晃动鼠标！',

    init() {
      return {
        pressure: 0, // 0..100
        jiggle: 0,
        blasted: false,
        corkY: 0,
        corkVy: 0,
        foamH: 0,
        particles: [],
        lastTick: 0,
        result: null,
      };
    },

    update(s, dt, input, sfx) {
      stepParticles(s.particles, dt, 300);
      s.jiggle = Math.max(0, s.jiggle - dt * 6);

      if (s.blasted) {
        s.corkY += s.corkVy * dt;
        s.foamH = Math.min(480, s.foamH + 1400 * dt);
        if (Math.random() < 0.7) {
          spawnBurst(s.particles, 0, -120, '#fef08a', 3, 280, 'spark');
          spawnBurst(s.particles, 0, -120, '#ffffff', 3, 220, 'smoke');
        }
        return s.result;
      }

      // Accumulate high-frequency shaking energy from linMag + gyroMag OR Space/mouse shake
      const energy = input.shakeEnergy;
      if (energy > 0.25) {
        s.pressure = Math.min(100, s.pressure + energy * dt * 28);
        s.jiggle = Math.min(1, s.jiggle + dt * 10);
        if (s.pressure - s.lastTick >= 10) {
          s.lastTick = s.pressure;
          sfx.noise({ duration: 0.05, filterFreq: 900 + s.pressure * 14, gain: 0.14 });
        }
      } else {
        s.pressure = Math.max(0, s.pressure - dt * 5);
      }

      if (s.pressure >= 100) {
        s.blasted = true;
        s.corkVy = -1350;
        s.result = 'win';
        sfx.boom();
        sfx.chime(10);
        spawnBurst(s.particles, 0, -110, '#facc15', 26, 360, 'spark');
        spawnBurst(s.particles, 0, -110, '#fde047', 18, 300, 'star');
        spawnBurst(s.particles, 0, -110, '#ffffff', 14, 240, 'smoke');
      }
      return s.result;
    },

    draw(s, ctx, w, h, sprites) {
      const cx = w * 0.5;
      const cy = h * 0.62;
      const scale = Math.min(w, h) / 600;

      ctx.save();
      ctx.translate(cx, cy);

      // Pressure Gauge Bar on Right
      const gx = 155 * scale;
      const gh = 250 * scale;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.beginPath();
      ctx.roundRect(gx, -120 * scale, 26 * scale, gh, 13 * scale);
      ctx.fill();

      const fillH = (s.pressure / 100) * gh;
      const pg = ctx.createLinearGradient(0, 130 * scale, 0, -120 * scale);
      pg.addColorStop(0, '#facc15');
      pg.addColorStop(0.5, '#f97316');
      pg.addColorStop(1, '#ef4444');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.roundRect(gx, (130 * scale) - fillH, 26 * scale, fillH, 13 * scale);
      ctx.fill();

      // Rattling Soda Bottle
      const amp = (4 + s.pressure * 0.18) * s.jiggle * scale;
      const bx = (Math.random() - 0.5) * amp * 2;
      const by = (Math.random() - 0.5) * amp * 2;
      const rot = (Math.random() - 0.5) * 0.14 * s.jiggle;

      // Rocket Foam & Fire Geyser when blasted!
      if (s.blasted) {
        ctx.fillStyle = '#fef3c7';
        ctx.beginPath();
        ctx.moveTo(-24 * scale, -110 * scale);
        ctx.lineTo(-54 * scale, (-110 - s.foamH) * scale);
        ctx.lineTo(54 * scale, (-110 - s.foamH) * scale);
        ctx.lineTo(24 * scale, -110 * scale);
        ctx.closePath();
        ctx.fill();

        if (sprites) {
          sprites.draw(ctx, 'fire', 0, -145 * scale, 135 * scale, 155 * scale, { alpha: 0.95 });
          sprites.draw(ctx, 'smoke', 0, (-120 - s.foamH * 0.5) * scale, 180 * scale, 180 * scale, { alpha: 0.45 });
        }
      }

      // Building pressure flames beneath bottle as pressure climbs > 35%!
      if (!s.blasted && s.pressure > 35 && sprites) {
        const heat = (s.pressure - 35) / 65;
        const flSz = (72 + heat * 86) * scale;
        sprites.draw(ctx, 'fire', -54 * scale, 155 * scale, flSz * 0.72, flSz * 0.85, { rot: -0.2, alpha: 0.55 + heat * 0.4 });
        sprites.draw(ctx, 'fire', 54 * scale, 155 * scale, flSz * 0.72, flSz * 0.85, { rot: 0.2, alpha: 0.55 + heat * 0.4 });
        sprites.draw(ctx, 'fire', 0, 168 * scale, flSz, flSz, { alpha: 0.65 + heat * 0.35 });
      }

      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(rot);

      const swell = 1 + (s.pressure / 100) * 0.12;
      if (sprites && sprites.draw(ctx, 'bottle', 0, 42 * scale, 325 * scale * swell, 325 * scale * swell, { rot: Math.PI * 0.25 })) {
        // Boiling heat aura inside bottle as pressure nears 100%
        if (s.pressure > 20) {
          const glowA = (s.pressure / 100) * 0.55;
          sprites.draw(ctx, 'spark', 0, 40 * scale, 210 * scale, 210 * scale, { rot: s.pressure * 0.2, alpha: glowA, additive: true });
        }
        // Cork blasting into space when popped!
        if (s.blasted) {
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.roundRect(-24 * scale, (-140 + s.corkY) * scale, 48 * scale, 30 * scale, 6 * scale);
          ctx.fill();
        }
      } else {
        // Procedural bottle fallback while loading
        ctx.fillStyle = '#451a03';
        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 4 * scale;
        ctx.beginPath();
        ctx.moveTo(-26 * scale, -115 * scale);
        ctx.lineTo(-26 * scale, -52 * scale);
        ctx.quadraticCurveTo(-76 * scale, -12 * scale, -76 * scale, 48 * scale);
        ctx.lineTo(-76 * scale, 165 * scale);
        ctx.quadraticCurveTo(-76 * scale, 192 * scale, -48 * scale, 192 * scale);
        ctx.lineTo(48 * scale, 192 * scale);
        ctx.quadraticCurveTo(76 * scale, 192 * scale, 76 * scale, 165 * scale);
        ctx.lineTo(76 * scale, 48 * scale);
        ctx.quadraticCurveTo(76 * scale, -12 * scale, 26 * scale, -52 * scale);
        ctx.lineTo(26 * scale, -115 * scale);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        const boilH = (s.pressure / 100) * 185 * scale;
        ctx.fillStyle = 'rgba(254, 240, 138, 0.55)';
        ctx.fillRect(-68 * scale, 178 * scale - boilH, 136 * scale, boilH);

        ctx.fillStyle = '#dc2626';
        ctx.fillRect(-74 * scale, 35 * scale, 148 * scale, 74 * scale);
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${Math.round(30 * scale)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('COLA!', 0, 82 * scale);

        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.roundRect(-24 * scale, (-140 + s.corkY) * scale, 48 * scale, 30 * scale, 6 * scale);
        ctx.fill();
      }
      ctx.restore();

      // Pressure readout
      ctx.fillStyle = s.blasted ? '#34f5a8' : '#fde047';
      ctx.font = `900 ${Math.round(36 * scale)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(s.blasted ? '🚀 冲向太空!!' : `气压 ${Math.round(s.pressure)}%`, 0, -210 * scale);

      drawParticles(ctx, s.particles, sprites);
      ctx.restore();
    },
  },
];
