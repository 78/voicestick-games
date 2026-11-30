// All 5 Bespoke 6-Axis Motion Party Microgames (State Machines + Physics + Crisp 2D HUD Overlays)
// Rendered in full Three.js 0.187.0 3D PBR Kitchen Stage inside main.js using real Kenney CC0 pmndrs 3D models!

function emit3DEvent(s, kind, x = 0, y = 0, z = 0, color = '#fde047', count = 14) {
  if (!s.fxQueue) s.fxQueue = [];
  s.fxQueue.push({ kind, x, y, z, color, count });
}

function drawPillText(ctx, text, x, y, fill, fontSize = 28) {
  ctx.save();
  ctx.font = `900 ${fontSize}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(4, fontSize * 0.22);
  ctx.strokeStyle = 'rgba(9, 13, 22, 0.82)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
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
        fxQueue: [],
        sizzleT: 0,
      };
    },

    update(s, dt, input, sfx) {
      s.sizzleT += dt;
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
          emit3DEvent(s, 'spark', s.panX * 2.2, 0.7, 0, '#fde047', 16);
        }
      } else if (s.phase === 'air') {
        s.cakeVy -= 980 * dt;
        s.cakeY += s.cakeVy * dt;
        s.cakeX += s.cakeVx * dt;
        s.cakeRot += s.cakeSpin * dt;
        if (s.cakeRot >= Math.PI * 0.85) s.flipped = true;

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
            emit3DEvent(s, 'star', s.panX * 2.2, 0.85, 0, '#34f5a8', 22);
            emit3DEvent(s, 'spark', s.panX * 2.2, 0.9, 0, '#fde047', 14);
          } else {
            s.phase = 'dropped';
            s.result = 'lose';
            sfx.fail();
            emit3DEvent(s, 'smoke', s.cakeX * 2.2, 0.5, 0, '#f87171', 16);
          }
        }
      } else if (s.phase === 'dropped') {
        s.cakeY -= 420 * dt;
      }
      return s.result;
    },

    drawHud(s, ctx, w, h) {
      const cx = w * 0.5;
      const scale = Math.min(w, h) / 600;
      if (s.phase === 'ready') {
        const bob = Math.sin(s.sizzleT * 10) * 8 * scale;
        drawPillText(ctx, '⬆ 向上猛甩抛起煎饼！', cx, h * 0.20 + bob, '#fde047', Math.round(28 * scale));
      } else if (s.phase === 'air') {
        const ok = Math.abs(s.panTilt) < 0.34;
        drawPillText(
          ctx,
          ok ? '✓ 锅面平稳！稳稳接住！' : '⚠ 请放平平底锅！',
          cx,
          h * 0.20,
          ok ? '#34f5a8' : '#f87171',
          Math.round(24 * scale)
        );
      } else if (s.phase === 'caught') {
        drawPillText(ctx, '✨ 完美翻面！', cx, h * 0.20, '#34f5a8', Math.round(32 * scale));
      }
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
        slices: [],      // 3D slice state list synced in main.js
        boardShake: 0,
        fxQueue: [],
        result: null,
      };
    },

    update(s, dt, input, sfx) {
      s.chopCooldown = Math.max(0, s.chopCooldown - dt);
      s.knifeY = Math.max(0, s.knifeY - dt * 7.5);
      s.boardShake = Math.max(0, s.boardShake - dt * 28);

      for (const sl of s.slices) {
        sl.x += sl.vx * dt;
        sl.y += sl.vy * dt;
        sl.z += sl.vz * dt;
        sl.vy -= 11.5 * dt;
        if (sl.y < 0.26) {
          sl.y = 0.26;
          sl.vy *= -0.32;
          sl.vx *= 0.72;
          sl.vz *= 0.72;
        }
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
          x: 0.25 + s.cuts * 0.08,
          y: 0.42,
          z: 0.1 + (Math.random() - 0.5) * 0.22,
          vx: 1.55 + Math.random() * 1.1,
          vy: 2.3 + Math.random() * 1.3,
          vz: (Math.random() - 0.5) * 1.0,
          rot: 0,
          vrot: 6 + Math.random() * 6,
        });
        emit3DEvent(s, 'spark', 0.2, 0.55, 0.1, '#fb923c', 12);

        if (s.cuts >= s.targetCuts) {
          s.result = 'win';
          sfx.chime(8);
          emit3DEvent(s, 'star', 0.2, 0.9, 0.1, '#fde047', 24);
        }
      }
      return s.result;
    },

    drawHud(s, ctx, w, h) {
      const cx = w * 0.5;
      const scale = Math.min(w, h) / 600;
      drawPillText(ctx, `🥕 ${s.cuts} / ${s.targetCuts} 片`, cx, h * 0.19, '#fde047', Math.round(38 * scale));

      // Progress pips
      const pipW = 24 * scale;
      const gap = 8 * scale;
      const totalW = s.targetCuts * pipW + (s.targetCuts - 1) * gap;
      const x0 = cx - totalW * 0.5;
      const y0 = h * 0.255;
      ctx.save();
      for (let i = 0; i < s.targetCuts; i++) {
        ctx.fillStyle = i < s.cuts ? '#fb923c' : 'rgba(255,255,255,0.18)';
        ctx.strokeStyle = i < s.cuts ? '#fef08a' : 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x0 + i * (pipW + gap), y0, pipW, 10 * scale, 5 * scale);
        ctx.fill();
        ctx.stroke();
      }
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
        fxQueue: [],
        result: null,
      };
    },

    update(s, dt, input, sfx) {
      if (s.popped) {
        s.capVy -= 14 * dt;
        s.capY += s.capVy * dt;
        s.capRot += 14 * dt;
        return s.result;
      }

      const twistRate = input.twistPower; // degrees/sec equivalent
      if (twistRate > 20) {
        const gain = twistRate * dt * 0.22;
        s.progress = Math.min(100, s.progress + gain);
        s.angle += twistRate * dt * 0.035;

        if (s.progress - s.lastClickTick >= 12) {
          s.lastClickTick = s.progress;
          sfx.tone({ freq: 420 + s.progress * 4.5, duration: 0.05, type: 'triangle', gain: 0.14 });
        }

        if (s.progress >= 100) {
          s.popped = true;
          s.capVy = 11.5;
          s.result = 'win';
          sfx.splash();
          sfx.chime(9);
          emit3DEvent(s, 'spark', 0, 2.8, 0, '#67e8f9', 26);
          emit3DEvent(s, 'star', 0, 2.9, 0, '#fde047', 18);
          emit3DEvent(s, 'smoke', 0, 2.85, 0, '#ffffff', 12);
        }
      }
      return s.result;
    },

    drawHud(s, ctx, w, h) {
      const cx = w * 0.5;
      const scale = Math.min(w, h) / 600;
      drawPillText(
        ctx,
        s.popped ? '💥 POP!! 瓶盖弹飞!' : `↻ 旋转旋盖 ${Math.round(s.progress)}%`,
        cx,
        h * 0.19,
        s.popped ? '#34f5a8' : '#67e8f9',
        Math.round(32 * scale)
      );

      // Sleek radial arc progress indicator on right side
      const rx = cx + 195 * scale;
      const ry = h * 0.48;
      const rad = 46 * scale;
      ctx.save();
      ctx.fillStyle = 'rgba(9, 13, 22, 0.58)';
      ctx.beginPath();
      ctx.arc(rx, ry, rad + 10 * scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 9 * scale;
      ctx.beginPath();
      ctx.arc(rx, ry, rad, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = s.popped ? '#34f5a8' : '#22d3ee';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(rx, ry, rad, -Math.PI * 0.5, -Math.PI * 0.5 + (s.progress / 100) * Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.round(20 * scale)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.round(s.progress)}%`, rx, ry);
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
        level: 0.06,       // 0..1.0
        minZone: 0.62,
        maxZone: 0.84,
        pitcherTilt: 0,    // 0..1
        pouring: false,
        holdGreenSec: 0,
        streamT: 0,
        fxQueue: [],
        result: null,
      };
    },

    update(s, dt, input, sfx) {
      s.streamT += dt;
      if (s.result !== null) return s.result;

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
        if (Math.random() < 0.45) {
          emit3DEvent(s, 'spark', 0.35, 0.35 + Math.min(1, s.level) * 1.9, 0.2, '#f472b6', 2);
        }
      }

      if (s.level > 0.90) {
        s.result = 'lose';
        sfx.splash();
        sfx.fail();
        emit3DEvent(s, 'smoke', 0.35, 2.35, 0.2, '#f472b6', 22);
        return s.result;
      }

      const inBand = s.level >= s.minZone && s.level <= s.maxZone;
      if (inBand && !s.pouring) {
        s.holdGreenSec += dt;
        if (s.holdGreenSec >= 0.62) {
          s.result = 'win';
          sfx.chime(7);
          emit3DEvent(s, 'star', 0.35, 1.9, 0.2, '#34f5a8', 26);
        }
      } else {
        s.holdGreenSec = 0;
      }
      return s.result;
    },

    onTimeout(s) {
      return (s.level >= s.minZone && s.level <= s.maxZone) ? 'win' : 'lose';
    },

    drawHud(s, ctx, w, h) {
      const cx = w * 0.5;
      const scale = Math.min(w, h) / 600;
      const inBand = s.level >= s.minZone && s.level <= s.maxZone;
      const msg = s.level > 0.9
        ? '💦 倒溢出了！'
        : inBand
          ? (s.pouring ? '✋ 立刻松手回正！' : `✓ 稳住绿区! ${Math.round((s.holdGreenSec / 0.62) * 100)}%`)
          : '倾斜手柄 / 按住 Space 精准倒水';
      drawPillText(ctx, msg, cx, h * 0.19, s.level > 0.9 ? '#f87171' : inBand ? '#34f5a8' : '#fde047', Math.round(28 * scale));

      // Sleek vertical precision level meter on right side of glass
      const mx = cx + 190 * scale;
      const myTop = h * 0.32;
      const mh = 220 * scale;
      const mw = 28 * scale;
      const myBot = myTop + mh;

      ctx.save();
      ctx.fillStyle = 'rgba(9, 13, 22, 0.68)';
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(mx, myTop, mw, mh, 14 * scale);
      ctx.fill();
      ctx.stroke();

      // Target green band
      const minY = myBot - s.minZone * mh;
      const maxY = myBot - s.maxZone * mh;
      ctx.fillStyle = 'rgba(52, 245, 168, 0.42)';
      ctx.fillRect(mx + 2, maxY, mw - 4, minY - maxY);

      // Liquid level fill
      const fillH = Math.min(1, s.level) * (mh - 6);
      ctx.fillStyle = s.level > 0.9 ? '#f87171' : '#f472b6';
      ctx.beginPath();
      ctx.roundRect(mx + 4, myBot - 3 - fillH, mw - 8, fillH, 8 * scale);
      ctx.fill();

      // MAX / MIN labels
      ctx.strokeStyle = '#34f5a8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(mx - 8 * scale, maxY); ctx.lineTo(mx + mw + 8 * scale, maxY);
      ctx.moveTo(mx - 8 * scale, minY); ctx.lineTo(mx + mw + 8 * scale, minY);
      ctx.stroke();

      ctx.font = `800 ${Math.round(12 * scale)}px sans-serif`;
      ctx.fillStyle = '#34f5a8';
      ctx.textAlign = 'left';
      ctx.fillText('MAX ▲', mx + mw + 12 * scale, maxY + 4 * scale);
      ctx.fillText('MIN ▼', mx + mw + 12 * scale, minY + 4 * scale);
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
        lastTick: 0,
        fxQueue: [],
        result: null,
      };
    },

    update(s, dt, input, sfx) {
      s.jiggle = Math.max(0, s.jiggle - dt * 6);

      if (s.blasted) {
        s.corkY += s.corkVy * dt;
        s.foamH = Math.min(6.5, s.foamH + 15 * dt);
        if (Math.random() < 0.72) {
          emit3DEvent(s, 'spark', 0, 2.4 + Math.random() * 1.4, 0, '#fef08a', 4);
          emit3DEvent(s, 'smoke', 0, 2.6 + Math.random() * 1.6, 0, '#ffffff', 4);
        }
        return s.result;
      }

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
        s.corkVy = 16;
        s.result = 'win';
        sfx.boom();
        sfx.chime(10);
        emit3DEvent(s, 'spark', 0, 2.3, 0, '#facc15', 28);
        emit3DEvent(s, 'star', 0, 2.4, 0, '#fde047', 18);
        emit3DEvent(s, 'smoke', 0, 2.35, 0, '#ffffff', 16);
      }
      return s.result;
    },

    drawHud(s, ctx, w, h) {
      const cx = w * 0.5;
      const scale = Math.min(w, h) / 600;
      drawPillText(
        ctx,
        s.blasted ? '🚀 泡沫喷发冲向太空!!' : `💥 可乐气压 ${Math.round(s.pressure)}%`,
        cx,
        h * 0.19,
        s.blasted ? '#34f5a8' : '#fde047',
        Math.round(32 * scale)
      );

      // Right-hand Pressure Gauge Bar
      const gx = cx + 190 * scale;
      const gyTop = h * 0.32;
      const gh = 220 * scale;
      const gw = 26 * scale;
      const gyBot = gyTop + gh;

      ctx.save();
      ctx.fillStyle = 'rgba(9, 13, 22, 0.68)';
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(gx, gyTop, gw, gh, 13 * scale);
      ctx.fill();
      ctx.stroke();

      const fillH = (s.pressure / 100) * (gh - 6);
      const pg = ctx.createLinearGradient(0, gyBot, 0, gyTop);
      pg.addColorStop(0, '#facc15');
      pg.addColorStop(0.5, '#f97316');
      pg.addColorStop(1, '#ef4444');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.roundRect(gx + 3, gyBot - 3 - fillH, gw - 6, fillH, 10 * scale);
      ctx.fill();
      ctx.restore();
    },
  },
];
