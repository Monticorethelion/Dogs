// Disc Dash: side-on disc-catching mini-game.
// Swipe up-right to fling (direction = angle, length = power). Wind drifts the disc.
// The dog sprints to where the disc will come down; tap to make it leap for a stylish catch.
import { game } from '../game.js';
import { W, H } from '../config.js';
import { PAL, text, panel, roundRect, font } from '../ui.js';
import { drawDog, dogBounds, dogAnchors } from '../dog/render.js';
import { audio } from '../audio.js';
import { CONTESTS } from './data.js';
import { dogAbility, Particles, drawDisc, drawPerson, drawSky, drawCrowd, drawBunting, makeRng, DISPLAY_FONT, star } from './common.js';

const M = 16;                 // pixels per metre
const THROWS = 3;
const X0 = 90;                // handler position (world)

export function createDisc({ dog, cls, onFinish }) {
  const C = CONTESTS.disc;
  const ab = dogAbility(dog, game.now());
  const rng = makeRng('disc' + game.now());
  const dogSpeed = 285 * ab.speed;
  const maxJump = 55 + 75 * Math.min(1.2, ab.jump);
  const S = {
    phase: 'intro', t: 0, throwN: 0, total: 0, scores: [],
    wind: 0, camX: 0, aim: null, msg: null, msgT: 0,
    disc: null, dg: null, fx: new Particles(), excite: 0, tapHintT: 0,
  };

  const gy = () => Math.round(H * 0.6);
  const Z = 1.25;               // world zoom (world px -> screen px)
  const VW = () => W / Z;       // visible world width
  const dogScale = () => 0.58;

  function resetThrow() {
    S.wind = Math.round((rng() * 2 - 1) * (1 + cls * 0.6) * 10) / 10;
    S.disc = null; S.aim = null; S.camX = 0;
    S.dg = { x: X0 + 92, vx: 0, jumpT: -1, jumpY: 0, facing: -1, mode: 'wait', holding: false, react: 0, leaps: 0 };
    S.phase = 'ready'; S.t = 0;
  }
  resetThrow(); S.phase = 'intro';

  function dogOpts(extra = {}) {
    const d = S.dg;
    return { x: d.x - S.camX, y: gy() - d.jumpY, scale: dogScale(), facing: d.facing, now: game.now(), t: game.time, ...extra };
  }
  // mouth position in world coords (from the renderer's bounds so it fits any art)
  function curPose() {
    const d = S.dg;
    if (d.jumpY > 2) return 'jump';
    if (S.phase === 'flight' && (d.mode === 'run' || Math.abs(d.vx) > 50)) return 'run';
    return 'stand';
  }
  function mouth() {
    const d = S.dg, o = { x: d.x, y: gy() - d.jumpY, scale: dogScale(), facing: d.facing, now: game.now(), pose: curPose(), t: game.time, blend: false };
    try { if (dogAnchors) { const m = dogAnchors(dog, o).mouth; if (m && isFinite(m.x) && isFinite(m.y)) return m; } } catch { }
    const b = dogBounds(dog, o);
    return { x: d.x + d.facing * b.w * 0.42, y: b.y + b.h * 0.3 };
  }

  // Predict where the disc reaches catch height (from current state).
  function predictLanding(dc) {
    const sim = { ...dc }; const mh = gy() - mouth().y;
    for (let i = 0; i < 900; i++) {
      stepDisc(sim, 1 / 60);
      if (sim.vy > 0 && sim.y > gy() - mh) return { x: sim.x, t: i / 60 };
    }
    return { x: sim.x, t: 15 };
  }
  function stepDisc(dc, dt) {
    dc.vx += S.wind * 18 * dt; dc.vx *= (1 - 0.16 * dt);
    const lift = Math.min(1, Math.max(0, dc.vx / 320)) * 150;
    dc.vy += (240 - lift) * dt; dc.vy *= (1 - 0.25 * dt);
    dc.x += dc.vx * dt; dc.y += dc.vy * dt; dc.spin += dt * 18;
  }

  function launch(dx, dy) {
    const len = Math.hypot(dx, dy);
    if (len < 40 || dx < 4 || dy > -4) { flash('Swipe up and to the right!', PAL.coral); audio.play('fail'); return; }
    const strength = Math.min(1, Math.max(0.15, len / 320));
    const ang = Math.max(8, Math.min(65, Math.atan2(-dy, dx) * 180 / Math.PI)) * Math.PI / 180;
    const sp = 140 + 230 * strength;
    S.disc = { x: X0 + 18, y: gy() - 95, vx: sp * Math.cos(ang), vy: -sp * Math.sin(ang), spin: 0, landed: false, skid: 0, trail: [] };
    S.phase = 'flight'; S.t = 0;
    S.dg.react = 0.35 - 0.15 * Math.min(1, ab.focus); S.dg.mode = 'react';
    S.handT = 0;
    audio.play('whistle'); audio.play('bark');
  }

  function flash(m, color = PAL.terracotta) { S.msg = { m, color }; S.msgT = 0; }

  function leap() {
    const d = S.dg;
    if (d.jumpT >= 0 || d.holding || d.leaps > 0) return;
    d.jumpT = 0; d.leaps++; audio.play('yip');
    S.fx.dust(d.x, gy(), 6);
  }

  function catchIt(kind, mult) {
    const d = S.dg, dist = Math.max(0, (S.disc.x - X0) / M);
    const pts = Math.round(dist * mult * 10) / 10;
    d.holding = true; S.disc.caught = true;
    S.scores.push({ dist, pts, kind }); S.total += pts;
    S.phase = 'caught'; S.t = 0; S.excite = 1;
    const mo = mouth();
    S.fx.burst(mo.x, mo.y, 'star', 14); S.fx.text(mo.x, mo.y - 60, kind, PAL.terracotta, 32);
    S.fx.text(mo.x, mo.y - 20, `+${pts.toFixed(1)}`, '#2f7a45', 28);
    audio.play('success'); setTimeout(() => audio.play('coin'), 220);
  }

  function miss() {
    S.scores.push({ dist: (S.disc.x - X0) / M, pts: 0, kind: 'Missed' });
    S.phase = 'missed'; S.t = 0; S.disc.landed = true;
    S.fx.dust(S.disc.x, gy(), 8);
    S.fx.text(S.disc.x, gy() - 120, 'So close!', PAL.coral, 30);
    audio.play('fail');
  }

  const ev = {
    hideNav: true,
    update(dt) {
      S.t += dt; S.msgT += dt; S.fx.update(dt); S.excite = Math.max(0, S.excite - dt * 0.4);
      const d = S.dg;
      // jumping
      if (d.jumpT >= 0) {
        d.jumpT += dt; const dur = 0.62; const u = d.jumpT / dur;
        d.jumpY = Math.sin(Math.min(1, u) * Math.PI) * maxJump;
        if (u >= 1) { d.jumpT = -1; d.jumpY = 0; S.fx.dust(d.x, gy(), 5); }
      }
      if (S.phase === 'flight') {
        const dc = S.disc; stepDisc(dc, dt);
        dc.trail.push({ x: dc.x, y: dc.y }); if (dc.trail.length > 14) dc.trail.shift();
        // dog
        if (d.mode === 'react') { d.react -= dt; if (d.react <= 0) { d.mode = 'run'; d.facing = 1; } }
        if (d.mode === 'run' || d.mode === 'settle') {
          const target = predictLanding(dc).x - 8;
          const diff = target - d.x;
          const want = Math.sign(diff) * Math.min(dogSpeed, Math.abs(diff) * 4);
          d.vx += (want - d.vx) * Math.min(1, dt * 5);
          d.x += d.vx * dt;
          if (Math.abs(d.vx) > 60) { d.facing = Math.sign(d.vx); if (Math.random() < dt * 10) S.fx.dust(d.x - d.facing * 20, gy(), 1); }
          else if (Math.abs(diff) < 30) { d.mode = 'settle'; d.facing = dc.x < d.x ? -1 : 1; }
        }
        // catch test
        const mo = mouth();
        const dist = Math.hypot(dc.x - mo.x, dc.y - mo.y);
        S.tapHintT = (dc.vy > 0 && Math.abs(dc.x - d.x) < 220 && d.jumpT < 0 && d.leaps === 0) ? S.tapHintT + dt : 0;
        if (S.t > 0.35 && dc.x > X0 + 50 && dist < 36 + (d.jumpY > 6 ? 10 : 0)) {
          if (d.jumpY > 6) catchIt(d.jumpY > maxJump * 0.7 ? 'Sky-high catch!' : 'Leaping catch!', d.jumpY > maxJump * 0.7 ? 1.7 : 1.5);
          else if (Math.abs(d.vx) > 80) catchIt('Running catch!', 1.25);
          else catchIt('Nice catch!', 1.0);
        } else if (dc.y >= gy() - 6) { dc.y = gy() - 6; miss(); }
        // camera
        const focus = Math.max(dc.x, d.x);
        const want = Math.max(0, focus - VW() * 0.55);
        S.camX += (want - S.camX) * Math.min(1, dt * 4);
      } else if (S.phase === 'caught' || S.phase === 'missed') {
        if (S.phase === 'missed' && S.disc) { S.disc.vx *= (1 - 4 * dt); S.disc.x += S.disc.vx * dt * 0.4; }
        if (S.phase === 'missed') { d.vx *= (1 - 5 * dt); d.x += d.vx * dt; }
        else { d.vx *= (1 - 6 * dt); d.x += d.vx * dt; }
        if (S.t > 2.2) {
          S.throwN++;
          if (S.throwN >= THROWS) { S.phase = 'done'; S.t = 0; }
          else resetThrow();
        }
      } else if (S.phase === 'done') {
        if (S.t > 1.0 && !S.finished) {
          S.finished = true;
          const score = Math.round(S.total * 10) / 10;
          onFinish({ score, label: `${score.toFixed(1)} pts`, detail: S.scores.map(s => s.pts ? `${s.dist.toFixed(1)} m ${s.kind.replace('!', '')}` : 'Miss').join(' · ') });
        }
      } else if (S.phase === 'intro') {
        if (S.t > 1.6) { S.phase = 'ready'; S.t = 0; }
      }
    },

    draw(ctx) {
      const gY = gy(), cam = S.camX, t = game.time;
      drawSky(ctx, W, gY, t, '#8fcbe8', '#fdf0dc', cam);
      ctx.save(); ctx.translate(0, gY); ctx.scale(Z, Z); ctx.translate(0, -gY);
      // distant hills + windmill (parallax)
      ctx.save(); ctx.translate(-cam * 0.25, 0);
      ctx.fillStyle = '#b9dcb2';
      ctx.beginPath(); ctx.moveTo(-50, gY - 90);
      for (let x = -50; x < W + 900; x += 60) ctx.quadraticCurveTo(x + 30, gY - 150 - Math.sin(x * 0.01) * 40, x + 60, gY - 100);
      ctx.lineTo(W + 900, gY); ctx.lineTo(-50, gY); ctx.fill();
      windmill(ctx, 420, gY - 170, t);
      ctx.restore();
      // crowd and fence (mid parallax)
      ctx.save(); ctx.translate(-cam * 0.6, 0);
      ctx.fillStyle = '#d7b98d'; ctx.fillRect(-40, gY - 112, W + 1600, 60);
      drawCrowd(ctx, -20, W + 1500, gY - 96, t, S.excite, 7);
      ctx.fillStyle = '#fff6ea'; ctx.fillRect(-40, gY - 62, W + 1600, 10);
      for (let x = -40; x < W + 1600; x += 46) { ctx.fillRect(x, gY - 70, 8, 40); }
      drawBunting(ctx, -40, W + 1600, gY - 140, 10, t);
      ctx.restore();
      // field
      const g = ctx.createLinearGradient(0, gY - 40, 0, H); g.addColorStop(0, '#9ed27f'); g.addColorStop(1, '#6fb05c');
      ctx.fillStyle = g; ctx.fillRect(0, gY - 40, W, H - gY + 40);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      for (let x = -((cam) % 120); x < W; x += 120) ctx.fillRect(x, gY - 40, 60, H);
      // metre markers
      for (let m = 5; m <= 70; m += 5) {
        const x = X0 + m * M - cam; if (x < -40 || x > W + 40) continue;
        ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = m % 10 ? 2 : 4;
        ctx.beginPath(); ctx.moveTo(x - 14, gY - 34); ctx.lineTo(x + 14, gY + 30); ctx.stroke();
        if (m % 10 === 0) {
          ctx.fillStyle = PAL.cocoa; ctx.fillRect(x - 2, gY - 70, 3, 36);
          ctx.fillStyle = m >= 40 ? PAL.coral : m >= 20 ? PAL.butter : PAL.white;
          ctx.beginPath(); ctx.moveTo(x + 1, gY - 70); ctx.lineTo(x + 26, gY - 62); ctx.lineTo(x + 1, gY - 54); ctx.fill();
          text(ctx, `${m}m`, x, gY + 46, { size: 18, color: 'rgba(59,42,34,0.6)' });
        }
      }
      // windsock
      windsock(ctx, X0 + 24 * M - cam * 1, gY - 40, S.wind, t);

      // handler
      const throwing = S.phase === 'flight' && S.t < 0.35;
      const aimAng = S.aim ? Math.atan2(S.aim.y1 - S.aim.y0, S.aim.x1 - S.aim.x0) : 0;
      const armA = S.aim ? (-Math.PI / 2 - 0.6 - Math.min(1, S.aim.len / 320) * 0.9) : throwing ? -Math.PI / 2 + 1.6 * Math.min(1, S.t / 0.2) - 0.6 : 0.25;
      drawPerson(ctx, X0 - cam - 10, gY + 4, { s: 0.95, look: { skin: '#f1c9a5', hair: '#7a4a2b', shirt: PAL.coral }, arm: armA, arm2: 0.3, t, mouth: S.phase === 'caught' ? 'open' : 'smile' });
      if (S.phase === 'ready' || S.phase === 'intro' || S.aim) drawDisc(ctx, X0 - cam + 14 + (S.aim ? -14 : 0), gY - 82 - (S.aim ? 20 : 0), 15, 0.4, t);

      // dog
      const d = S.dg; let pose = 'stand', expression = 'happy', look = null;
      if (S.phase === 'ready' || S.phase === 'intro') { pose = S.aim ? 'bow' : 'stand'; expression = 'excited'; look = { x: X0 - cam, y: gY - 90 }; }
      if (S.phase === 'flight') {
        pose = curPose();
        expression = 'excited'; look = { x: S.disc.x - cam, y: S.disc.y };
      }
      if (S.phase === 'caught') { pose = d.jumpY > 2 ? 'jump' : 'stand'; expression = 'blissful'; }
      if (S.phase === 'missed') { pose = S.t < 0.6 ? 'stand' : 'sit'; expression = 'sad'; look = S.disc ? { x: S.disc.x - cam, y: gY } : null; }
      drawDog(ctx, dog, dogOpts({ pose, expression, tailWag: S.phase === 'missed' ? 0.1 : 1, lookAt: look }));
      if (d.holding) { const mo = mouth(); drawDisc(ctx, mo.x - cam + d.facing * 4, mo.y + 2, 14, 0.9, 0); }

      // disc in flight
      if (S.disc && !S.disc.caught) {
        const dc = S.disc;
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineCap = 'round';
        dc.trail.forEach((p, i) => { if (i === 0) return; const q = dc.trail[i - 1]; ctx.lineWidth = i * 0.6; ctx.beginPath(); ctx.moveTo(q.x - cam, q.y); ctx.lineTo(p.x - cam, p.y); ctx.stroke(); });
        // ground shadow
        ctx.fillStyle = 'rgba(40,60,30,0.22)'; ctx.beginPath(); ctx.ellipse(dc.x - cam, gY + 4, 14, 4, 0, 0, 7); ctx.fill();
        drawDisc(ctx, dc.x - cam, dc.y, 15, Math.atan2(dc.vy, dc.vx), dc.spin);
      }
      S.fx.draw(ctx, cam);

      // aim guide
      if (S.aim) {
        const p = Math.min(1, S.aim.len / 320);
        const hx = X0 - cam + 10, hy = gY - 100;
        const ang = Math.atan2(S.aim.y1 - S.aim.y0, S.aim.x1 - S.aim.x0);
        ctx.save(); ctx.translate(hx, hy); ctx.rotate(ang);
        ctx.setLineDash([10, 10]); ctx.lineDashOffset = -t * 40;
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(60 + 160 * p, 0); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = p > 0.85 ? PAL.coral : PAL.butter; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(72 + 160 * p, 0); ctx.lineTo(52 + 160 * p, -14); ctx.lineTo(52 + 160 * p, 14); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
        const ok = (S.aim.x1 - S.aim.x0) > 4 && (S.aim.y1 - S.aim.y0) < -4;
        // power meter
        panel(ctx, 30, gY + 70, 200, 26, { r: 13, fill: '#fff', shadow: false });
        const pg = ctx.createLinearGradient(30, 0, 230, 0); pg.addColorStop(0, PAL.sage); pg.addColorStop(0.6, PAL.butter); pg.addColorStop(1, PAL.coral);
        ctx.fillStyle = pg; roundRect(ctx, 33, gY + 73, Math.max(20, 194 * p), 20, 10); ctx.fill();
        text(ctx, ok ? `Power ${Math.round(p * 100)}%` : 'Aim up-right', 130, gY + 84, { size: 16 });
        void aimAng;
      }
      ctx.restore();
      foreground(ctx, cam * Z * 1.2, gY, t);
      scorecards(ctx, t);

      // HUD
      hud(ctx);
      if (S.phase === 'ready' && !S.aim) hint(ctx, 'Swipe up & right to fling the disc!', t);
      if (S.phase === 'flight' && S.tapHintT > 0 && S.dg.leaps === 0) {
        const a = 0.6 + 0.4 * Math.sin(t * 14);
        ctx.save(); ctx.globalAlpha = a;
        text(ctx, 'TAP to leap!', W / 2, H - 240, { size: 40, color: PAL.coral, stroke: { color: '#fff', width: 8 } });
        ctx.restore();
      }
      if (S.phase === 'intro') banner(ctx, `Throw 1 of ${THROWS}`, 'Ready, set, fling!');
      if (S.phase === 'done') banner(ctx, `${S.total.toFixed(1)} points!`, 'Off to the judges...');
      if (S.phase === 'ready' && S.throwN > 0 && S.t < 1.1) banner(ctx, `Throw ${S.throwN + 1} of ${THROWS}`, windLabel());
      if (S.msg && S.msgT < 1.6) text(ctx, S.msg.m, W / 2, H * 0.3, { size: 26, color: S.msg.color, stroke: { color: '#fff', width: 6 } });
    },

    onDown(p) {
      if (S.phase === 'ready') S.aim = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, len: 0 };
      else if (S.phase === 'flight') leap();
    },
    onMove(p) {
      if (!S.aim) return;
      S.aim.x1 = p.x; S.aim.y1 = p.y; S.aim.len = Math.hypot(p.x - S.aim.x0, p.y - S.aim.y0);
    },
    onUp(p) {
      if (!S.aim) return;
      const a = S.aim; a.x1 = p.x; a.y1 = p.y; S.aim = null;
      launch(a.x1 - a.x0, a.y1 - a.y0);
    },
    state: S,
  };

  function windLabel() { return S.wind === 0 ? 'Calm air' : `Wind ${S.wind > 0 ? 'behind you' : 'in your face'} (${Math.abs(S.wind).toFixed(1)})`; }

  function hud(ctx) {
    panel(ctx, 14, 14, W - 28, 92, { fill: PAL.cream, r: 22 });
    ctx.font = DISPLAY_FONT(26); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(`${C.name}`, 34, 42);
    text(ctx, C.classes[cls], 34, 76, { size: 17, color: PAL.cocoa, align: 'left' });
    // throws
    for (let i = 0; i < THROWS; i++) {
      const s = S.scores[i]; const x = 268 + i * 34;
      ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa;
      ctx.fillStyle = s ? (s.pts ? PAL.sage : '#e2c9b8') : (i === S.throwN ? PAL.butter : '#f2e6da');
      ctx.beginPath(); ctx.arc(x, 44, 13, 0, 7); ctx.fill(); ctx.stroke();
      if (s) text(ctx, s.pts ? '✓' : '×', x, 45, { size: 16 });
    }
    text(ctx, windLabel(), 320, 78, { size: 14, color: PAL.cocoa });
    text(ctx, S.total.toFixed(1), W - 66, 46, { size: 32, color: PAL.terracotta });
    text(ctx, 'points', W - 66, 77, { size: 14, color: PAL.cocoa });
  }
  function scorecards(ctx, t) {
    const y = H - 190, cw = (W - 60) / THROWS;
    for (let i = 0; i < THROWS; i++) {
      const s = S.scores[i], x = 20 + i * (cw + 10), cur = i === S.throwN && !s;
      panel(ctx, x, y, cw, 84, { fill: s ? (s.pts ? '#f1fae9' : '#f6e9e2') : cur ? '#fff8e0' : 'rgba(255,246,234,0.75)', r: 16, border: cur ? PAL.terracotta : PAL.cocoa });
      text(ctx, `Throw ${i + 1}`, x + cw / 2, y + 18, { size: 14, color: PAL.cocoa });
      if (s) {
        text(ctx, s.pts ? `${s.dist.toFixed(1)} m` : 'Miss', x + cw / 2, y + 44, { size: 22, color: s.pts ? '#2f7a45' : PAL.coral });
        text(ctx, s.pts ? `${s.kind.replace('!', '')} · ${s.pts.toFixed(1)}` : 'no points', x + cw / 2, y + 68, { size: 12, color: PAL.cocoa, weight: 700, maxWidth: cw - 10 });
      } else text(ctx, cur ? 'Your turn' : '-', x + cw / 2, y + 50, { size: 18, color: cur ? PAL.terracotta : 'rgba(90,61,49,0.4)' });
    }
  }
  function hint(ctx, str, t) {
    const y = H - 70 + Math.sin(t * 3) * 3;
    panel(ctx, 40, y - 30, W - 80, 56, { fill: 'rgba(255,246,234,0.94)', r: 28 });
    text(ctx, str, W / 2, y - 1, { size: 21 });
  }
  function banner(ctx, a, b) {
    const y = H * 0.4;
    ctx.save();
    panel(ctx, 50, y - 60, W - 100, 116, { fill: PAL.cream });
    ctx.font = DISPLAY_FONT(38); ctx.fillStyle = C.dark; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(a, W / 2, y - 18);
    text(ctx, b, W / 2, y + 28, { size: 20, color: PAL.cocoa });
    ctx.restore();
  }
  return ev;
}

// Foreground meadow: grass tufts and little flowers sliding past faster than the field.
function foreground(ctx, ox, gY, t) {
  const y0 = gY + (H - gY) * 0.42;
  const cols = ['#fff6ea', PAL.butter, PAL.rose, '#ffffff', PAL.lilac];
  for (let i = 0; i < 26; i++) {
    const span = W + 120, x = ((i * 97 - ox) % span + span) % span - 60, y = y0 + (i * 53) % ((H - y0) * 0.5);
    ctx.fillStyle = '#5f9f4e';
    ctx.beginPath(); ctx.moveTo(x - 10, y + 8); ctx.quadraticCurveTo(x - 8, y - 10, x - 14, y - 18); ctx.quadraticCurveTo(x - 2, y - 6, x, y + 8);
    ctx.quadraticCurveTo(x + 2, y - 14, x + 12, y - 20); ctx.quadraticCurveTo(x + 6, y - 4, x + 10, y + 8); ctx.closePath(); ctx.fill();
    if (i % 3 === 0) {
      const c = cols[i % cols.length], sw = Math.sin(t * 2 + i) * 2;
      ctx.fillStyle = c; for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; ctx.beginPath(); ctx.arc(x + sw + Math.cos(a) * 5, y - 22 + Math.sin(a) * 5, 4, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.arc(x + sw, y - 22, 3, 0, 7); ctx.fill();
    }
  }
}

function windmill(ctx, x, y, t) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = '#f3e3cf'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-20, 80); ctx.lineTo(-12, 0); ctx.lineTo(12, 0); ctx.lineTo(20, 80); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PAL.terracotta; ctx.beginPath(); ctx.moveTo(-16, 2); ctx.lineTo(0, -16); ctx.lineTo(16, 2); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.translate(0, -4); ctx.rotate(t * 0.8);
  for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.fillStyle = '#fff'; ctx.fillRect(3, -5, 50, 10); ctx.strokeRect(3, -5, 50, 10); }
  ctx.fillStyle = PAL.cocoa; ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.fill();
  ctx.restore();
}
function windsock(ctx, x, y, wind, t) {
  ctx.save(); ctx.translate(x, y);
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, 40); ctx.lineTo(0, -60); ctx.stroke();
  const dir = wind >= 0 ? 1 : -1, droop = 1 - Math.min(1, Math.abs(wind) / 2.5);
  ctx.translate(0, -56); ctx.scale(dir, 1); ctx.rotate(droop * 1.2 + Math.sin(t * 5) * 0.06);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 ? '#fff' : PAL.coral;
    ctx.beginPath(); ctx.moveTo(i * 12, -9 + i * 1.5); ctx.lineTo(i * 12 + 12, -8 + i * 1.8); ctx.lineTo(i * 12 + 12, 8 - i * 1.8); ctx.lineTo(i * 12, 9 - i * 1.5); ctx.closePath(); ctx.fill();
    ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.restore();
}
