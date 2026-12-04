// Clover Dash Agility: a side-on course. The dog runs on its own; the player cues each obstacle
// on the beat (tap for jumps, weave poles and the seesaw; swipe right for tunnels).
// Missed or wrong cues are faults (+5 s each). Perfect cues give the dog a burst of speed.
// The dog physically takes every obstacle: arcs over jumps, vanishes inside the tunnel, threads in
// front of / behind the weave poles and rides the tilting seesaw. Speed grows with dog.skills.agility.
import { game } from '../game.js';
import { W, H } from '../config.js';
import { PAL, text, panel, roundRect } from '../ui.js';
import { drawDog } from '../dog/render.js';
import { audio } from '../audio.js';
import { CONTESTS } from './data.js';
import { dogAbility, skillMul, skillOf, Particles, drawSky, drawCrowd, drawBunting, DISPLAY_FONT, agilityObstacleCount, agilityLabel, star } from './common.js';

const ORDER = ['hurdle', 'tunnel', 'hurdle', 'weave', 'seesaw', 'hurdle', 'tunnel', 'weave', 'hurdle'];
const SPACING = 330, START_X = 120, FIRST = 420;
const LANE_PX = 230;   // rhythm lane pixels per second
const TUN_W = 176, WEAVE_N = 6, WEAVE_GAP = 50, SEE_L = 276, SEE_PIV = 50;
const OB_COL = { hurdle: '#ef8a6a', tunnel: '#6f8fc9', weave: '#b49ad8', seesaw: '#e9b949' };
const OB_NAME = { hurdle: 'Jump', tunnel: 'Tunnel', weave: 'Weave', seesaw: 'Seesaw' };

export function createAgility({ dog, cls, onFinish, practice = false }) {
  const C = CONTESTS.agility;
  const ab = dogAbility(dog, game.now());
  const skill = skillOf(dog, 'agility');
  const baseV = 212 * ab.speed * skillMul(dog, 'agility', 0.8, 1.42);
  const good = 0.24 - 0.02 * cls + 0.04 * skill / 100, perfect = 0.1 - 0.01 * cls + 0.015 * skill / 100;
  const count = agilityObstacleCount(cls);
  const obs = [], beats = [];
  for (let i = 0; i < count; i++) {
    const type = ORDER[i], x = FIRST + i * SPACING;
    const o = { type, x, faulted: false, i, knock: 0, done: false, ang: type === 'seesaw' ? -Math.atan2(40, 130) : 0, bulge: 0 };
    obs.push(o);
    const add = (bx, kind) => beats.push({ x: bx, kind, o, res: null });
    if (type === 'hurdle') add(x - 105, 'tap');   // take-off point: the dog's body peaks over the bar
    else if (type === 'tunnel') add(x - 70, 'swipe'); // nose at the tunnel mouth
    else if (type === 'weave') { add(x, 'tap'); add(x + 100, 'tap'); add(x + 200, 'tap'); }
    else if (type === 'seesaw') { add(x, 'tap'); add(x + 130, 'tap'); }
  }
  const finishX = FIRST + count * SPACING - 40;
  const S = {
    phase: 'count', t: 0, time: 0, faults: 0, dogX: 60, v: baseV, boost: 0, pause: 0, camX: 0,
    fx: new Particles(), down: null, combo: 0, best: 0, perfects: 0, goods: 0, pop: null, callout: null, excite: 0, jump: null,
  };
  const laneY = () => Math.round(H - Math.min(290, H * 0.27));
  const gY = () => laneY() - 64;
  const Z = 1.3; // world zoom
  const v = () => S.pause > 0 ? 0 : S.v * (1 + S.boost);

  function untilBeat(b) { return (b.x - S.dogX) / Math.max(60, S.v * (1 + S.boost)); }
  function nextBeat() { return beats.find(b => !b.res); }

  function fault(o, why) {
    if (!o.faulted) { o.faulted = true; S.faults++; }
    S.combo = 0; audio.play('fail');
    S.callout = { str: why, t: 0, c: PAL.coral };
  }
  function judge(b, kind) {
    const dt = untilBeat(b);
    if (kind !== b.kind) { b.res = 'miss'; pop(b.kind === 'swipe' ? 'Swipe for tunnels!' : 'Tap, not swipe!', PAL.coral); onMiss(b, true); return; }
    const a = Math.abs(dt);
    b.res = a <= perfect ? 'perfect' : 'good';
    S.combo++; S.best = Math.max(S.best, S.combo);
    if (b.res === 'perfect') { S.perfects++; S.boost = Math.min(0.12, S.boost + 0.04); pop('Perfect!', '#2f7a45'); audio.play('sparkle'); }
    else { S.goods++; S.boost = Math.min(0.12, S.boost + 0.015); pop('Good', PAL.terracotta); audio.play('pop'); }
    S.fx.burst(S.dogX, gY() - 60, 'star', b.res === 'perfect' ? 8 : 4);
    if (b.o.type === 'hurdle') { S.jump = { x0: S.dogX, x1: S.dogX + 190, h: 40 }; audio.play('yip'); }
    if (b.o.type === 'tunnel') audio.play('whistle');
  }
  function onMiss(b, wrong) {
    const o = b.o;
    if (!wrong) pop('Miss', PAL.coral);
    if (o.type === 'hurdle') { o.knock = 0.001; fault(o, 'Bar down!'); audio.play('step'); S.jump = { x0: S.dogX, x1: S.dogX + 120, h: 22 }; }
    else if (o.type === 'tunnel') { S.pause = 0.9; S.dogX = Math.min(S.dogX, o.x - 95); fault(o, 'Refusal at the tunnel!'); }
    else if (o.type === 'weave') { fault(o, 'Missed a pole!'); S.pause = Math.max(S.pause, 0.35); }
    else { fault(o, 'Hopped off the seesaw!'); }
    S.boost = 0;
  }
  // One judgement pop at a time: a new one replaces the old (no ghosting / stacking).
  function pop(str, c) { S.pop = { str, c, t: 0 }; }
  function input(kind) {
    if (S.phase !== 'run') return;
    const b = nextBeat(); if (!b) return;
    const dt = untilBeat(b);
    if (dt > good * 2.2) { pop('Too early', '#8f6a5a'); return; }
    if (dt > good) { b.res = 'miss'; onMiss(b); return; }
    judge(b, kind);
  }

  // ---- where the dog is on the obstacles (world units) ----
  function dogPlacement() {
    const x = S.dogX; let dy = 0, depth = 0, rot = 0, hidden = null, pose = S.pause > 0 ? 'stand' : 'run';
    if (S.jump) { const u = Math.max(0, Math.min(1, (x - S.jump.x0) / (S.jump.x1 - S.jump.x0))); dy = Math.sin(u * Math.PI) * S.jump.h; pose = 'jump'; }
    for (const o of obs) {
      const rel = x - o.x;
      if (o.type === 'tunnel' && rel > -40 && rel < TUN_W + 40) hidden = o;
      if (o.type === 'weave' && rel > -25 && rel < (WEAVE_N - 1) * WEAVE_GAP + 25 && !(o.faulted && S.pause <= 0 && rel > 200)) depth = Math.cos(Math.PI * rel / WEAVE_GAP);
      if (o.type === 'seesaw' && !o.faulted && rel > -6 && rel < SEE_L + 4) {
        const dx = rel - SEE_L / 2;
        dy = Math.max(0, SEE_PIV + 7 - dx * Math.tan(o.ang)); rot = o.ang; pose = 'walk';
      }
    }
    return { dy, depth, rot, hidden, pose };
  }

  const ev = {
    hideNav: true,
    update(dt) {
      S.t += dt; S.fx.update(dt); S.excite = Math.max(0, S.excite - dt * 0.5);
      if (S.pop) { S.pop.t += dt; if (S.pop.t > 0.9) S.pop = null; }
      if (S.callout) { S.callout.t += dt; if (S.callout.t > 1.6) S.callout = null; }
      for (const o of obs) {
        if (o.knock > 0) o.knock = Math.min(1, o.knock + dt * 3);
        const rel = S.dogX - o.x;
        if (o.type === 'seesaw') { const want = rel > SEE_L / 2 && !o.faulted ? Math.atan2(40, 130) : -Math.atan2(40, 130); const prev = o.ang; o.ang += (want - o.ang) * Math.min(1, dt * 7); if (prev < 0 && o.ang >= 0) { audio.play('step'); S.fx.dust(o.x + SEE_L - 10, gY(), 6); } }
        if (o.type === 'tunnel') o.bulge = rel > 0 && rel < TUN_W ? rel / TUN_W : -1;
        const end = o.type === 'hurdle' ? 40 : o.type === 'tunnel' ? TUN_W : o.type === 'weave' ? (WEAVE_N - 1) * WEAVE_GAP : SEE_L;
        if (!o.done && rel > end) { o.done = true; if (!o.faulted) S.fx.burst(o.x + end * 0.5, gY() - 40, 'star', 5, PAL.butter); }
      }
      if (S.phase === 'count') {
        const prev = Math.ceil(3 - (S.t - dt) / 0.7), cur = Math.ceil(3 - S.t / 0.7);
        if (cur !== prev && cur > 0) audio.play('tap');
        if (S.t > 2.1) { S.phase = 'run'; S.t = 0; audio.play('whistle'); audio.play('bark'); }
      } else if (S.phase === 'run') {
        S.time += dt;
        S.pause = Math.max(0, S.pause - dt); S.boost = Math.max(0, S.boost - dt * 0.05);
        S.dogX += v() * dt;
        if (v() > 0 && Math.random() < dt * 8) S.fx.dust(S.dogX - 24, gY(), 1);
        if (S.auto) { const b = nextBeat(); if (b && Math.abs(untilBeat(b)) < perfect * 0.5) input(b.kind); } // test autopilot
        for (const b of beats) if (!b.res && untilBeat(b) < -good) { b.res = 'miss'; onMiss(b); }
        if (S.jump && S.dogX > S.jump.x1) S.jump = null;
        if (S.dogX >= finishX) {
          S.phase = 'finish'; S.t = 0; S.excite = 1;
          S.fx.confetti(S.dogX, gY() - 40, 60);
          audio.play('success'); setTimeout(() => audio.play('whistle'), 150);
        }
      } else if (S.phase === 'finish') {
        S.dogX += Math.max(0, 1 - S.t * 1.2) * S.v * dt;
        if (S.t > 2.2 && !S.finished) {
          S.finished = true;
          const tm = Math.round(S.time * 10) / 10;
          const quality = Math.max(0, Math.min(1, (S.perfects + 0.55 * S.goods) / beats.length - 0.12 * S.faults));
          onFinish({ time: tm, faults: S.faults, score: -(tm + 5 * S.faults), tb: S.perfects, tbLabel: 'more perfect cues', quality,
            label: agilityLabel(tm, S.faults), detail: `${S.perfects} perfect cues · best streak ${S.best}` });
        }
      }
      S.camX = Math.max(0, S.dogX - (W / Z) * 0.3);
    },

    draw(ctx) {
      const t = game.time, cam = S.camX, gy = gY();
      const standsTop = gy - 200 * Z;
      drawSky(ctx, W, gy, t, '#a6d8ef', '#fbf1df', cam);
      arenaBackdrop(ctx, standsTop, t);
      ctx.save(); ctx.translate(0, gy); ctx.scale(Z, Z); ctx.translate(0, -gy);
      // stands
      ctx.save(); ctx.translate(-cam * 0.5, 0);
      const len = finishX + 800;
      ctx.fillStyle = '#c9a27a'; ctx.fillRect(-40, gy - 190, len, 110);
      ctx.fillStyle = '#b48a62'; for (let y = gy - 170; y < gy - 80; y += 30) ctx.fillRect(-40, y, len, 4);
      drawCrowd(ctx, -20, len, gy - 172, t, S.excite + (S.combo >= 3 ? 0.3 : 0), 3);
      drawCrowd(ctx, 0, len, gy - 132, t + 1, S.excite + (S.combo >= 3 ? 0.3 : 0), 5);
      ctx.fillStyle = '#4d8a5a'; ctx.fillRect(-40, gy - 84, len, 28);
      for (let x = 40; x < len; x += 260) { ctx.fillStyle = '#fff6ea'; roundRect(ctx, x, gy - 80, 140, 20, 6); ctx.fill(); text(ctx, 'CLOVERBROOK', x + 70, gy - 70, { size: 13, color: '#4d8a5a' }); }
      drawBunting(ctx, -40, len, gy - 200, 8, t);
      ctx.restore();
      // grass
      const g = ctx.createLinearGradient(0, gy - 56, 0, laneY()); g.addColorStop(0, '#93cf7c'); g.addColorStop(1, '#6cad5b');
      ctx.fillStyle = g; ctx.fillRect(0, gy - 56, W, laneY() - gy + 56);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; for (let x = -(cam % 100); x < W; x += 100) ctx.fillRect(x, gy - 56, 50, laneY());
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; for (let i = 0; i < 40; i++) { const x = ((i * 137 - cam) % (W + 40) + W + 40) % (W + 40) - 20; ctx.beginPath(); ctx.arc(x, gy + 10 + (i * 29) % 60, 2.5, 0, 7); ctx.fill(); }
      gate(ctx, START_X - cam, gy, 'START', PAL.sky);
      gate(ctx, finishX - cam, gy, 'FINISH', PAL.butter);

      const P = dogPlacement();
      const visible = o => { const x = o.x - cam; return x > -340 && x < W / Z + 60; };
      // obstacle numbers on little ground flags
      for (const o of obs) if (visible(o)) numberFlag(ctx, o.x - cam - 46, gy + 26, o.i + 1, o);
      // obstacles behind the dog
      for (const o of obs) if (visible(o)) drawObstacle(ctx, o, o.x - cam, gy, t, S.dogX - o.x, 'back');
      // dog
      let pose = P.pose, expression = S.pause > 0 ? 'curious' : S.phase === 'finish' ? 'blissful' : 'excited';
      if (S.phase === 'count') pose = 'stand';
      if (S.phase === 'finish' && S.t > 0.8) pose = 'sit';
      const sc = 0.72 * (1 + 0.07 * P.depth), dx = S.dogX - cam, dyy = gy - P.dy + P.depth * 9;
      ctx.save();
      if (P.hidden) { // anything inside the tube is out of sight
        const tx = P.hidden.x - cam;
        ctx.beginPath(); ctx.rect(-200, -200, 4000, 4000); ctx.rect(tx + 14, gy - 120, TUN_W - 22, 140); ctx.clip('evenodd');
      }
      if (P.rot) { ctx.translate(dx, dyy); ctx.rotate(P.rot); ctx.translate(-dx, -dyy); }
      drawDog(ctx, dog, { x: dx, y: dyy, scale: sc, facing: 1, pose, t, now: game.now(), expression, tailWag: 1, shadow: !P.dy });
      ctx.restore();
      for (const o of obs) if (visible(o)) drawObstacle(ctx, o, o.x - cam, gy, t, S.dogX - o.x, 'front');
      S.fx.draw(ctx, cam);
      ctx.restore();
      // HUD, course map and rhythm lane
      hud(ctx);
      courseMap(ctx, t, standsTop);
      lane(ctx, t);
      if (S.callout) {
        const k = Math.min(1, S.callout.t * 6), a = Math.min(1, (1.6 - S.callout.t) * 4);
        ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2, laneY() - 26); ctx.scale(0.7 + 0.3 * k, 0.7 + 0.3 * k);
        panel(ctx, -170, -22, 340, 44, { fill: '#fff1ec', border: PAL.coral, r: 22, shadow: false });
        text(ctx, S.callout.str + '  +5 s', 0, 1, { size: 21, color: '#c4513a' });
        ctx.restore();
      }
      if (S.phase === 'count') {
        const n = Math.ceil(3 - S.t / 0.7), k = 1 + ((S.t / 0.7) % 1) * 0.4;
        ctx.save(); ctx.translate(W / 2, gy - 120 * Z); ctx.scale(k, k);
        text(ctx, n > 0 ? String(n) : 'GO!', 0, 0, { size: 80, color: PAL.terracotta, stroke: { color: '#fff', width: 10 } });
        ctx.restore();
      }
      if (S.phase === 'finish') {
        ctx.save(); const k = Math.min(1, S.t * 4);
        ctx.translate(W / 2, gy - 150 * Z); ctx.scale(k, k);
        panel(ctx, -200, -56, 400, 112, { fill: PAL.cream });
        ctx.font = DISPLAY_FONT(38); ctx.fillStyle = C.dark; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(S.faults ? `${S.faults} fault${S.faults > 1 ? 's' : ''}` : 'Clear round!', 0, -18);
        text(ctx, `${S.time.toFixed(1)} s${S.faults ? `  (+${S.faults * 5} s)` : ''}`, 0, 28, { size: 22, color: PAL.cocoa });
        ctx.restore();
      }
    },
    onDown(p) { S.down = { x: p.x, y: p.y }; },
    onMove(p) { },
    onUp(p) {
      if (!S.down) return;
      const dx = p.x - S.down.x, dy = p.y - S.down.y; S.down = null;
      const d = Math.hypot(dx, dy);
      if (d > 45 && dx > Math.abs(dy)) input('swipe');
      else if (d < 34) input('tap');
    },
    state: S, beats, obs,
  };

  function hud(ctx) {
    panel(ctx, 14, 14, W - 28, 92, { fill: PAL.cream, r: 22 });
    ctx.font = DISPLAY_FONT(26); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(practice ? 'Practice run' : 'Clover Dash', 34, 42);
    text(ctx, practice ? `${C.classes[cls]} · practice` : C.classes[cls], 34, 76, { size: 17, color: PAL.cocoa, align: 'left', maxWidth: 236 });
    text(ctx, `${S.time.toFixed(1)}s`, 330, 46, { size: 32, color: PAL.ink });
    text(ctx, 'time', 330, 77, { size: 14, color: PAL.cocoa });
    text(ctx, String(S.faults), W - 66, 46, { size: 32, color: S.faults ? PAL.coral : '#2f7a45' });
    text(ctx, 'faults', W - 66, 77, { size: 14, color: PAL.cocoa });
  }

  // Top-down course map: the serpentine route, numbered obstacles, and a marker for the dog.
  function courseMap(ctx, t, standsTop) {
    const mx = 20, my = 118, mw = W - 40, mh = Math.max(0, Math.min(360, standsTop - my - 20));
    if (mh < 110) return;
    panel(ctx, mx, my, mw, mh, { fill: '#f6ecd8', r: 22, shadow: true });
    // field
    const fx = mx + 12, fy = my + 36, fw = mw - 24, fh = mh - 48;
    ctx.save(); roundRect(ctx, fx, fy, fw, fh, 16); ctx.clip();
    ctx.fillStyle = '#9fd38a'; ctx.fillRect(fx, fy, fw, fh);
    ctx.fillStyle = 'rgba(255,255,255,0.13)'; for (let x = fx; x < fx + fw; x += 44) ctx.fillRect(x, fy, 22, fh);
    ctx.restore();
    ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, fx, fy, fw, fh, 16); ctx.stroke();
    ctx.font = DISPLAY_FONT(19); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText('Course map', mx + 16, my + 19);
    const nx = obs.findIndex(o => !o.done);
    text(ctx, nx >= 0 ? `Next: ${nx + 1} ${OB_NAME[obs[nx].type]}` : 'Home stretch!', mx + mw - 16, my + 19, { size: 15, color: PAL.cocoa, align: 'right' });
    const pt = (u) => ({ x: fx + fw * (0.5 - 0.4 * Math.cos(3 * Math.PI * u)), y: fy + fh * (0.86 - 0.72 * u) });
    // obstacles sit at even spacing along the route (never bunched on a hairpin); the dog interpolates between them
    const mid = (o) => o.x + (o.type === 'weave' ? 125 : o.type === 'seesaw' ? 130 : o.type === 'tunnel' ? 88 : 0);
    // spread obstacles over the three straight legs of the S-route, keeping clear of the hairpins
    const legN = [0, 1, 2].map(l => Math.floor(obs.length / 3) + (l < obs.length % 3 ? 1 : 0));
    const slot = [];
    legN.forEach((k, l) => { for (let j = 0; j < k; j++) slot.push((l + 0.24 + 0.52 * (j + 0.5) / k) / 3); });
    const knots = [[START_X, 0], ...obs.map((o, i) => [mid(o), slot[i]]), [finishX, 1]];
    const uOf = (wx) => {
      if (wx <= knots[0][0]) return 0;
      for (let k = 1; k < knots.length; k++) if (wx <= knots[k][0]) { const [x0, u0] = knots[k - 1], [x1, u1] = knots[k]; return u0 + (u1 - u0) * (wx - x0) / Math.max(1, x1 - x0); }
      return 1;
    };
    // route: dashed ahead, solid behind
    const du = uOf(S.dogX);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 7; ctx.setLineDash([2, 12]);
    ctx.beginPath(); for (let i = 0; i <= 120; i++) { const p = pt(i / 120); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); } ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 6;
    ctx.beginPath(); for (let i = 0; i <= 120 * du; i++) { const p = pt(i / 120); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); } ctx.stroke();
    // start / finish
    const s0 = pt(0), s1 = pt(1);
    ctx.fillStyle = PAL.sky; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; roundRect(ctx, s0.x - 24, s0.y + 8, 48, 18, 6); ctx.fill(); ctx.stroke();
    text(ctx, 'START', s0.x, s0.y + 17, { size: 11 });
    ctx.fillStyle = PAL.butter; roundRect(ctx, s1.x - 26, s1.y - 26, 52, 18, 6); ctx.fill(); ctx.stroke();
    text(ctx, 'FINISH', s1.x, s1.y - 17, { size: 11 });
    // obstacles
    const badges = obs.map(o => {
      const u = uOf(mid(o)), p = pt(u), q = pt(Math.min(1, u + 0.01)), ang = Math.atan2(q.y - p.y, q.x - p.x);
      return { o, p, ang, bx: p.x, by: p.y + 24 };   // number badge always just below its glyph
    });
    // nudge any number badges that still touch apart
    for (let it = 0; it < 6; it++) for (let a = 0; a < badges.length; a++) for (let b = a + 1; b < badges.length; b++) {
      const A = badges[a], B = badges[b], dx = B.bx - A.bx, dy = B.by - A.by, d = Math.hypot(dx, dy) || 0.01;
      if (d < 30) { const k = (30 - d) / 2 / d; A.bx -= dx * k; A.by -= dy * k; B.bx += dx * k; B.by += dy * k; }
    }
    for (const { o, p, ang, bx, by } of badges) {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang); mapGlyph(ctx, o.type); ctx.restore();
      const cur = nx === o.i;
      ctx.fillStyle = o.done ? (o.faulted ? PAL.coral : '#5fae6e') : cur ? '#fff' : '#fff6ea';
      ctx.strokeStyle = cur ? PAL.terracotta : PAL.cocoa; ctx.lineWidth = cur ? 3.5 : 2;
      ctx.beginPath(); ctx.arc(bx, by, cur ? 13 + Math.sin(t * 8) : 11, 0, 7); ctx.fill(); ctx.stroke();
      text(ctx, o.done ? (o.faulted ? '×' : '✓') : String(o.i + 1), bx, by + 1, { size: o.done ? 14 : 13, color: o.done ? '#fff' : PAL.ink });
    }
    // dog marker
    const dp = pt(du);
    ctx.fillStyle = 'rgba(59,42,34,0.2)'; ctx.beginPath(); ctx.ellipse(dp.x, dp.y + 4, 14, 5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = PAL.terracotta; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(dp.x, dp.y - 2 - Math.abs(Math.sin(t * 10)) * 3, 11, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; const py0 = dp.y - 2 - Math.abs(Math.sin(t * 10)) * 3;
    ctx.beginPath(); ctx.ellipse(dp.x, py0 + 2.5, 4, 3.4, 0, 0, 7); ctx.fill();
    for (const [ax, ay] of [[-4.5, -2.5], [-1.5, -5], [1.5, -5], [4.5, -2.5]]) { ctx.beginPath(); ctx.arc(dp.x + ax, py0 + ay, 1.6, 0, 7); ctx.fill(); }
    if (mh > 170) text(ctx, dog.name, dp.x, py0 - 22, { size: 13, color: PAL.terracotta, stroke: { color: '#fff', width: 4 } });
  }

  function lane(ctx, t) {
    const ly = laneY(), lh = H - ly;
    ctx.fillStyle = '#f6ead9'; ctx.fillRect(0, ly, W, lh);
    ctx.fillStyle = PAL.cocoa; ctx.fillRect(0, ly, W, 3);
    const ty = ly + 70;
    ctx.fillStyle = 'rgba(90,61,49,0.1)'; roundRect(ctx, 20, ty - 36, W - 40, 72, 36); ctx.fill();
    ctx.strokeStyle = 'rgba(90,61,49,0.12)'; ctx.lineWidth = 2;
    for (let s = 0; s < 3; s += 0.5) { const x = 90 + s * LANE_PX; ctx.beginPath(); ctx.moveTo(x, ty - 26); ctx.lineTo(x, ty + 26); ctx.stroke(); }
    const nb = nextBeat(); const near = nb ? Math.abs(untilBeat(nb)) < good : false;
    ctx.lineWidth = 5; ctx.strokeStyle = near ? PAL.coral : PAL.cocoa; ctx.fillStyle = near ? 'rgba(239,138,106,0.18)' : 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.arc(90, ty, 32 + (near ? Math.sin(t * 30) * 2 : 0), 0, 7); ctx.fill(); ctx.stroke();
    for (const b of beats) {
      const u = untilBeat(b), x = 90 + u * LANE_PX;
      if (x < 20 || x > W + 40) continue;
      if (b.res && b.res !== 'miss') continue;
      ctx.save(); ctx.globalAlpha = b.res === 'miss' ? 0.35 : 1;
      ctx.translate(x, ty);
      ctx.fillStyle = OB_COL[b.o.type]; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
      if (b.kind === 'swipe') {
        roundRect(ctx, -34, -22, 68, 44, 22); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-14, -9); ctx.lineTo(4, -9); ctx.lineTo(4, -16); ctx.lineTo(20, 0); ctx.lineTo(4, 16); ctx.lineTo(4, 9); ctx.lineTo(-14, 9); ctx.closePath(); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(0, 0, 24, 0, 7); ctx.fill(); ctx.stroke();
        miniIcon(ctx, b.o.type);
      }
      ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(18, -20, 9, 0, 7); ctx.fill(); ctx.stroke();
      text(ctx, String(b.o.i + 1), 18, -19.5, { size: 11 });
      ctx.restore();
    }
    // single judgement pop with a punchy scale-in (never stacks)
    if (S.pop) {
      const j = S.pop, k = j.t < 0.12 ? 0.6 + j.t / 0.12 * 0.55 : 1.15 - Math.min(0.15, (j.t - 0.12) * 0.8);
      ctx.save(); ctx.globalAlpha = Math.min(1, (0.9 - j.t) * 4); ctx.translate(150, ty - 58 - j.t * 14); ctx.scale(k, k);
      text(ctx, j.str, 0, 0, { size: 26, color: j.c, stroke: { color: '#fff', width: 6 } });
      ctx.restore();
    }
    if (S.combo >= 2) text(ctx, `${S.combo} in a row!`, W - 100, ty - 58, { size: 18, color: '#2f7a45' });
    const lgY = ty + 64;
    if (lgY + 20 < H) {
      text(ctx, 'Tap on the ring for jumps, weaves & seesaw', W / 2, lgY, { size: 18, color: PAL.cocoa });
      text(ctx, 'Swipe right for tunnels', W / 2, lgY + 28, { size: 18, color: '#6f8fc9' });
      if (lgY + 64 < H) text(ctx, `Agility skill ${Math.round(skill)} · practise to run faster`, W / 2, lgY + 58, { size: 14, color: 'rgba(90,61,49,0.6)' });
    }
  }
  return ev;
}

// Distant arena: tree line and floodlights only (the course map now carries the info).
function arenaBackdrop(ctx, standsTop, t) {
  ctx.fillStyle = '#a9d39a';
  for (let x = -20; x < W + 40; x += 46) { ctx.beginPath(); ctx.arc(x, standsTop + 6, 34 + (x * 7 % 13), Math.PI, 0); ctx.fill(); }
  for (const fx of [34, W - 34]) {
    const top = standsTop - 90;
    ctx.fillStyle = '#8a8f99'; ctx.fillRect(fx - 4, top, 8, 100);
    ctx.fillStyle = '#5d6470'; roundRect(ctx, fx - 26, top - 26, 52, 30, 6); ctx.fill();
    ctx.fillStyle = '#fff7d6'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(fx - 15 + i * 15, top - 11, 5, 0, 7); ctx.fill(); }
  }
  void t;
}

function mapGlyph(ctx, type) {
  ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; ctx.lineCap = 'round';
  if (type === 'hurdle') { ctx.fillStyle = OB_COL.hurdle; roundRect(ctx, -3, -14, 6, 28, 3); ctx.fill(); ctx.stroke(); }
  else if (type === 'tunnel') { ctx.fillStyle = OB_COL.tunnel; ctx.beginPath(); ctx.moveTo(-20, -7); ctx.quadraticCurveTo(0, -16, 20, -7); ctx.lineTo(20, 7); ctx.quadraticCurveTo(0, -2, -20, 7); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  else if (type === 'weave') { ctx.fillStyle = OB_COL.weave; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(-20 + i * 8, 0, 3, 0, 7); ctx.fill(); ctx.stroke(); } }
  else { ctx.fillStyle = OB_COL.seesaw; roundRect(ctx, -22, -5, 44, 10, 4); ctx.fill(); ctx.stroke(); ctx.fillStyle = PAL.terracotta; ctx.beginPath(); ctx.arc(0, 0, 3, 0, 7); ctx.fill(); }
}

function numberFlag(ctx, x, gy, n, o) {
  ctx.save();
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, gy + 8); ctx.lineTo(x, gy - 24); ctx.stroke();
  ctx.fillStyle = o.done ? (o.faulted ? PAL.coral : '#5fae6e') : '#fff6ea';
  roundRect(ctx, x - 15, gy - 42, 30, 22, 6); ctx.fill(); ctx.stroke();
  text(ctx, String(n), x, gy - 31, { size: 14, color: o.done ? '#fff' : PAL.ink });
  ctx.restore();
}

function miniIcon(ctx, type) {
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  if (type === 'hurdle') { ctx.beginPath(); ctx.moveTo(-10, 8); ctx.lineTo(-10, -8); ctx.moveTo(10, 8); ctx.lineTo(10, -8); ctx.moveTo(-12, -3); ctx.lineTo(12, -3); ctx.stroke(); }
  else if (type === 'weave') { for (const x of [-8, 0, 8]) { ctx.beginPath(); ctx.moveTo(x, -10); ctx.lineTo(x, 10); ctx.stroke(); } }
  else { ctx.beginPath(); ctx.moveTo(-12, 6); ctx.lineTo(12, -4); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-4, 10); ctx.lineTo(0, 2); ctx.lineTo(4, 10); ctx.stroke(); }
}

function gate(ctx, x, gy, label, col) {
  if (x < -100 || x > W + 100) return;
  ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  ctx.fillRect(x - 4, gy - 150, 8, 150); ctx.strokeRect(x - 4, gy - 150, 8, 150);
  ctx.fillStyle = col; roundRect(ctx, x - 50, gy - 176, 100, 34, 10); ctx.fill(); ctx.stroke();
  text(ctx, label, x, gy - 158, { size: 18, color: PAL.cocoa });
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.setLineDash([10, 8]); ctx.beginPath(); ctx.moveTo(x, gy - 40); ctx.lineTo(x, gy + 40); ctx.stroke(); ctx.setLineDash([]);
}

function drawObstacle(ctx, o, x, gy, t, rel, layer) {
  ctx.save(); ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.lineJoin = 'round';
  if (o.type === 'hurdle') {
    if (layer === 'back') {
      for (const px of [x - 30, x + 30]) {
        ctx.fillStyle = '#fff'; ctx.fillRect(px - 5, gy - 96, 10, 96); ctx.strokeRect(px - 5, gy - 96, 10, 96);
        ctx.fillStyle = PAL.coral; for (let y = gy - 90; y < gy; y += 24) ctx.fillRect(px - 4, y, 8, 10);
      }
    } else {
      const k = o.knock;
      ctx.save(); ctx.translate(x, gy - 62 + k * 58); ctx.rotate(k * 0.5);
      ctx.fillStyle = PAL.butter; roundRect(ctx, -40, -6, 80, 12, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = PAL.coral; for (let i = -30; i < 40; i += 20) ctx.fillRect(i, -5, 9, 10);
      ctx.restore();
    }
  } else if (o.type === 'tunnel') {
    const w = TUN_W, top = gy - 96;
    if (layer === 'back') {
      ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.beginPath(); ctx.ellipse(x + w / 2, gy + 3, w / 2 + 8, 8, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#26304f'; ctx.beginPath(); ctx.ellipse(x + 8, gy - 47, 22, 46, 0, 0, 7); ctx.fill();
    } else {
      const cols = ['#6f8fc9', '#f2c14e', '#ef8a6a'];
      ctx.save(); roundRect(ctx, x + 14, top, w - 14, 96, 44); ctx.clip();
      for (let i = 0; i < 8; i++) { ctx.fillStyle = cols[i % 3]; ctx.fillRect(x + 14 + i * (w - 14) / 8, top, (w - 14) / 8 + 1, 96); }
      // fabric ribs + a bulge travelling along while the dog is inside
      ctx.strokeStyle = 'rgba(59,42,34,0.25)'; ctx.lineWidth = 2;
      for (let i = 1; i < 8; i++) { const sx = x + 14 + i * (w - 14) / 8; ctx.beginPath(); ctx.moveTo(sx, top); ctx.quadraticCurveTo(sx + 5, gy - 48, sx, gy); ctx.stroke(); }
      if (o.bulge >= 0) { const bx = x + 14 + o.bulge * (w - 14); const rg = ctx.createRadialGradient(bx, gy - 60, 4, bx, gy - 60, 46); rg.addColorStop(0, 'rgba(255,255,255,0.5)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = rg; ctx.fillRect(bx - 50, top, 100, 96); }
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; roundRect(ctx, x + 24, top + 8, w - 40, 14, 7); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x + 14, gy - 16, w, 16);
      ctx.restore();
      ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, x + 14, top, w - 14, 96, 44); ctx.stroke();
      // entrance rim (open mouth stays visible behind the dog) and exit ring
      ctx.lineWidth = 7; ctx.strokeStyle = '#4f6db0'; ctx.beginPath(); ctx.ellipse(x + 8, gy - 47, 22, 46, 0, -Math.PI / 2, Math.PI / 2, true); ctx.stroke();
      ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.beginPath(); ctx.ellipse(x + 8, gy - 47, 26, 50, 0, -Math.PI / 2, Math.PI / 2, true); ctx.stroke();
      ctx.fillStyle = '#26304f'; ctx.beginPath(); ctx.ellipse(x + w - 2, gy - 47, 10, 44, 0, 0, 7); ctx.fill(); ctx.stroke();
    }
  } else if (o.type === 'weave') {
    const near = rel > -70 && rel < (WEAVE_N - 1) * WEAVE_GAP + 40;
    if (layer === 'back') { ctx.fillStyle = '#b48a62'; roundRect(ctx, x - 10, gy - 4, (WEAVE_N - 1) * WEAVE_GAP + 20, 8, 4); ctx.fill(); ctx.stroke(); }
    for (let i = 0; i < WEAVE_N; i++) {
      const inFront = near && i % 2 === 1;  // the dog threads in front of even poles and behind odd ones
      if ((layer === 'front') !== inFront) continue;
      const px = x + i * WEAVE_GAP, sw = Math.max(0, 1 - Math.abs(rel - i * WEAVE_GAP) / 50) * Math.sin(t * 20) * 4;
      ctx.save(); ctx.translate(px, gy); ctx.rotate(sw * 0.02);
      ctx.fillStyle = i % 2 ? '#fff' : PAL.lilac; roundRect(ctx, -5, -110, 10, 110, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = i % 2 ? PAL.lilac : '#fff'; ctx.fillRect(-4, -100, 8, 16); ctx.fillRect(-4, -60, 8, 16);
      ctx.restore();
    }
  } else if (o.type === 'seesaw') {
    const px = x + SEE_L / 2;
    if (layer === 'back') {
      ctx.fillStyle = PAL.terracotta; ctx.beginPath(); ctx.moveTo(px - 26, gy); ctx.lineTo(px, gy - SEE_PIV + 4); ctx.lineTo(px + 26, gy); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.translate(px, gy - SEE_PIV); ctx.rotate(o.ang);
      ctx.fillStyle = PAL.butter; roundRect(ctx, -SEE_L / 2, -7, SEE_L, 14, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = PAL.coral; ctx.fillRect(-SEE_L / 2 + 2, -6, 40, 12); ctx.fillRect(SEE_L / 2 - 42, -6, 40, 12);
      ctx.fillStyle = 'rgba(90,61,49,0.25)'; for (let k = -110; k <= 110; k += 22) ctx.fillRect(k, -6, 3, 12);
      ctx.restore();
      ctx.fillStyle = PAL.cocoa; ctx.beginPath(); ctx.arc(px, gy - SEE_PIV, 5, 0, 7); ctx.fill();
    }
  }
  ctx.restore();
}
