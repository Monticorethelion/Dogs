// Clover Dash Agility: a side-on course. The dog runs on its own; the player cues each obstacle
// on the beat (tap for jumps, weave poles and the seesaw; swipe right for tunnels).
// Missed or wrong cues are faults (+5 s each). Perfect cues give the dog a burst of speed.
import { game } from '../game.js';
import { W, H } from '../config.js';
import { PAL, text, panel, roundRect } from '../ui.js';
import { drawDog } from '../dog/render.js';
import { audio } from '../audio.js';
import { CONTESTS } from './data.js';
import { dogAbility, Particles, drawSky, drawCrowd, drawBunting, DISPLAY_FONT, agilityObstacleCount, agilityLabel, star } from './common.js';

const ORDER = ['hurdle', 'tunnel', 'hurdle', 'weave', 'seesaw', 'hurdle', 'tunnel', 'weave', 'hurdle'];
const SPACING = 330, START_X = 120, FIRST = 420;
const LANE_PX = 230;   // rhythm lane pixels per second

export function createAgility({ dog, cls, onFinish }) {
  const C = CONTESTS.agility;
  const ab = dogAbility(dog, game.now());
  const baseV = 212 * ab.speed;
  const good = 0.24 - 0.02 * cls, perfect = 0.1 - 0.01 * cls;
  const count = agilityObstacleCount(cls);
  const obs = [], beats = [];
  for (let i = 0; i < count; i++) {
    const type = ORDER[i], x = FIRST + i * SPACING;
    const o = { type, x, faulted: false, i, knock: 0 };
    obs.push(o);
    const add = (bx, kind) => beats.push({ x: bx, kind, o, res: null });
    if (type === 'hurdle') add(x - 30, 'tap');
    else if (type === 'tunnel') add(x, 'swipe');
    else if (type === 'weave') { add(x, 'tap'); add(x + 100, 'tap'); add(x + 200, 'tap'); }
    else if (type === 'seesaw') { add(x, 'tap'); add(x + 130, 'tap'); }
  }
  const finishX = FIRST + count * SPACING - 40;
  const S = {
    phase: 'count', t: 0, time: 0, faults: 0, dogX: 60, v: baseV, boost: 0, pause: 0, camX: 0,
    fx: new Particles(), down: null, combo: 0, best: 0, perfects: 0, judgeFx: [], excite: 0, jump: null,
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
    S.fx.text(o.x, gY() - 150, why, PAL.coral, 26);
  }
  function judge(b, kind) {
    const dt = untilBeat(b);
    if (kind !== b.kind) { b.res = 'miss'; pop('Wrong cue!', PAL.coral); onMiss(b, true); return; }
    const a = Math.abs(dt);
    b.res = a <= perfect ? 'perfect' : 'good';
    S.combo++; S.best = Math.max(S.best, S.combo);
    if (b.res === 'perfect') { S.perfects++; S.boost = Math.min(0.12, S.boost + 0.04); pop('Perfect!', '#2f7a45'); audio.play('sparkle'); }
    else { S.boost = Math.min(0.12, S.boost + 0.015); pop('Good', PAL.terracotta); audio.play('pop'); }
    S.fx.burst(90, laneY(), 'star', b.res === 'perfect' ? 8 : 4);
    if (b.o.type === 'hurdle') { S.jump = { x0: S.dogX, len: 110 }; audio.play('yip'); }
    if (b.o.type === 'tunnel') audio.play('whistle');
  }
  function onMiss(b, wrong) {
    const o = b.o;
    if (!wrong) pop('Miss', PAL.coral);
    if (o.type === 'hurdle') { o.knock = 0.001; fault(o, 'Bar down!'); audio.play('step'); }
    else if (o.type === 'tunnel') { S.pause = 0.9; fault(o, 'Refusal!'); }
    else if (o.type === 'weave') { fault(o, 'Missed a pole!'); S.pause = Math.max(S.pause, 0.35); }
    else { fault(o, 'Off the seesaw!'); }
    S.boost = 0;
  }
  function pop(str, c) { S.judgeFx.push({ str, c, t: 0 }); }
  function input(kind) {
    if (S.phase !== 'run') return;
    const b = nextBeat(); if (!b) return;
    const dt = untilBeat(b);
    if (dt > good * 2.2) { pop('Too early', '#8f6a5a'); return; }
    if (dt > good) { b.res = 'miss'; onMiss(b); return; }
    judge(b, kind);
  }

  const ev = {
    hideNav: true,
    update(dt) {
      S.t += dt; S.fx.update(dt); S.excite = Math.max(0, S.excite - dt * 0.5);
      for (const j of S.judgeFx) j.t += dt; S.judgeFx = S.judgeFx.filter(j => j.t < 0.8);
      for (const o of obs) if (o.knock > 0) o.knock = Math.min(1, o.knock + dt * 3);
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
        if (S.jump && S.dogX > S.jump.x0 + S.jump.len) S.jump = null;
        if (S.dogX >= finishX) {
          S.phase = 'finish'; S.t = 0; S.excite = 1;
          S.fx.confetti(W * 0.5, gY() - 40, 60);
          audio.play(S.faults ? 'success' : 'success'); setTimeout(() => audio.play('whistle'), 150);
        }
      } else if (S.phase === 'finish') {
        S.dogX += Math.max(0, 1 - S.t * 1.2) * S.v * dt;
        if (S.t > 2.2 && !S.finished) {
          S.finished = true;
          const tm = Math.round(S.time * 10) / 10;
          onFinish({ time: tm, faults: S.faults, score: -(tm + 5 * S.faults), label: agilityLabel(tm, S.faults),
            detail: `${S.perfects} perfect cues · best streak ${S.best}` });
        }
      }
      S.camX = Math.max(0, S.dogX - (W / Z) * 0.3);
    },

    draw(ctx) {
      const t = game.time, cam = S.camX, gy = gY();
      drawSky(ctx, W, gy, t, '#a6d8ef', '#fbf1df', cam);
      arenaBackdrop(ctx, gy - 200 * Z, t, S.time, S.faults);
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
      // clover dots
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; for (let i = 0; i < 40; i++) { const x = ((i * 137 - cam) % (W + 40) + W + 40) % (W + 40) - 20; ctx.beginPath(); ctx.arc(x, gy + 10 + (i * 29) % 60, 2.5, 0, 7); ctx.fill(); }
      // start and finish
      gate(ctx, START_X - cam, gy, 'START', PAL.sky);
      gate(ctx, finishX - cam, gy, 'FINISH', PAL.butter);

      // obstacles behind dog
      const inTunnel = obs.find(o => o.type === 'tunnel' && S.dogX > o.x + 10 && S.dogX < o.x + 160);
      for (const o of obs) { const x = o.x - cam; if (x < -320 || x > W + 60) continue; drawObstacle(ctx, o, x, gy, t, S.dogX - o.x, 'back'); }
      // dog
      let dy = 0, pose = S.pause > 0 ? 'stand' : 'run';
      if (S.phase === 'count') pose = 'stand';
      if (S.phase === 'finish' && S.t > 0.8) pose = 'sit';
      if (S.jump) { const u = (S.dogX - S.jump.x0) / S.jump.len; dy = Math.sin(Math.max(0, Math.min(1, u)) * Math.PI) * 70; pose = 'jump'; }
      const see = obs.find(o => o.type === 'seesaw' && S.dogX > o.x - 10 && S.dogX < o.x + 260);
      if (see) dy = seesawHeight(S.dogX - see.x);
      const weave = obs.find(o => o.type === 'weave' && S.dogX > o.x - 10 && S.dogX < o.x + 270);
      const wy = weave ? Math.sin((S.dogX - weave.x) / 50 * Math.PI) * 8 : 0;
      if (!inTunnel) drawDog(ctx, dog, { x: S.dogX - cam, y: gy - dy + wy, scale: 0.72, facing: 1, pose, t, now: game.now(),
        expression: S.pause > 0 ? 'curious' : S.phase === 'finish' ? 'blissful' : 'excited', tailWag: 1 });
      for (const o of obs) { const x = o.x - cam; if (x < -320 || x > W + 60) continue; drawObstacle(ctx, o, x, gy, t, S.dogX - o.x, 'front'); }
      if (inTunnel) { // a bump travelling through the tunnel + wiggling tail tip at entrance
        const u = (S.dogX - inTunnel.x) / 170;
        ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(S.dogX - cam, gy - 42, 26, 30, 0, 0, 7); ctx.fill();
        void u;
      }
      S.fx.draw(ctx, cam);
      ctx.restore();
      // HUD and rhythm lane
      hud(ctx);
      lane(ctx, t);
      if (S.phase === 'count') {
        const n = Math.ceil(3 - S.t / 0.7), k = 1 + ((S.t / 0.7) % 1) * 0.4;
        ctx.save(); ctx.translate(W / 2, H * 0.36); ctx.scale(k, k);
        text(ctx, n > 0 ? String(n) : 'GO!', 0, 0, { size: 80, color: PAL.terracotta, stroke: { color: '#fff', width: 10 } });
        ctx.restore();
      }
      if (S.phase === 'finish') {
        ctx.save(); const k = Math.min(1, S.t * 4);
        ctx.translate(W / 2, H * 0.32); ctx.scale(k, k);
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
    state: S, beats,
  };

  function hud(ctx) {
    panel(ctx, 14, 14, W - 28, 92, { fill: PAL.cream, r: 22 });
    ctx.font = DISPLAY_FONT(26); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText('Clover Dash', 34, 42);
    text(ctx, C.classes[cls], 34, 76, { size: 17, color: PAL.cocoa, align: 'left' });
    text(ctx, `${S.time.toFixed(1)}s`, 300, 46, { size: 32, color: PAL.ink });
    text(ctx, 'time', 300, 77, { size: 14, color: PAL.cocoa });
    text(ctx, String(S.faults), W - 66, 46, { size: 32, color: S.faults ? PAL.coral : '#2f7a45' });
    text(ctx, 'faults', W - 66, 77, { size: 14, color: PAL.cocoa });
    // progress
    const u = Math.min(1, Math.max(0, (S.dogX - 60) / (finishX - 60)));
    ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, 30, 116, W - 60, 10, 5); ctx.fill();
    ctx.fillStyle = PAL.sage; roundRect(ctx, 30, 116, Math.max(10, (W - 60) * u), 10, 5); ctx.fill();
    for (const o of obs) { const x = 30 + (W - 60) * (o.x - 60) / (finishX - 60); ctx.fillStyle = o.faulted ? PAL.coral : '#fff'; ctx.beginPath(); ctx.arc(x, 121, 4, 0, 7); ctx.fill(); }
  }

  function lane(ctx, t) {
    const ly = laneY(), lh = H - ly;
    ctx.fillStyle = '#f6ead9'; ctx.fillRect(0, ly, W, lh);
    ctx.fillStyle = PAL.cocoa; ctx.fillRect(0, ly, W, 3);
    const ty = ly + 70;
    // track
    ctx.fillStyle = 'rgba(90,61,49,0.1)'; roundRect(ctx, 20, ty - 36, W - 40, 72, 36); ctx.fill();
    // beat guide ticks
    ctx.strokeStyle = 'rgba(90,61,49,0.12)'; ctx.lineWidth = 2;
    for (let s = 0; s < 3; s += 0.5) { const x = 90 + s * LANE_PX; ctx.beginPath(); ctx.moveTo(x, ty - 26); ctx.lineTo(x, ty + 26); ctx.stroke(); }
    // hit ring
    const nb = nextBeat(); const near = nb ? Math.abs(untilBeat(nb)) < good : false;
    ctx.lineWidth = 5; ctx.strokeStyle = near ? PAL.coral : PAL.cocoa; ctx.fillStyle = near ? 'rgba(239,138,106,0.18)' : 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.arc(90, ty, 32 + (near ? Math.sin(t * 30) * 2 : 0), 0, 7); ctx.fill(); ctx.stroke();
    // markers
    for (const b of beats) {
      const u = untilBeat(b), x = 90 + u * LANE_PX;
      if (x < 20 || x > W + 40) continue;
      if (b.res && b.res !== 'miss') continue;
      ctx.save(); ctx.globalAlpha = b.res === 'miss' ? 0.35 : 1;
      const col = { hurdle: PAL.coral, tunnel: '#6f8fc9', weave: PAL.lilac, seesaw: PAL.butter }[b.o.type];
      ctx.translate(x, ty);
      ctx.fillStyle = col; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
      if (b.kind === 'swipe') {
        roundRect(ctx, -34, -22, 68, 44, 22); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-14, -9); ctx.lineTo(4, -9); ctx.lineTo(4, -16); ctx.lineTo(20, 0); ctx.lineTo(4, 16); ctx.lineTo(4, 9); ctx.lineTo(-14, 9); ctx.closePath(); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(0, 0, 24, 0, 7); ctx.fill(); ctx.stroke();
        miniIcon(ctx, b.o.type);
      }
      ctx.restore();
    }
    // judgement pops
    for (const j of S.judgeFx) {
      ctx.save(); ctx.globalAlpha = 1 - j.t / 0.8;
      text(ctx, j.str, 90, ty - 56 - j.t * 30, { size: 24, color: j.c, stroke: { color: '#fff', width: 6 } });
      ctx.restore();
    }
    if (S.combo >= 2) text(ctx, `${S.combo} in a row!`, W - 110, ty - 52, { size: 18, color: '#2f7a45' });
    // legend
    const lgY = ty + 64;
    if (lgY + 20 < H) {
      text(ctx, 'Tap on the ring for jumps, weaves & seesaw', W / 2, lgY, { size: 18, color: PAL.cocoa });
      text(ctx, 'Swipe right for tunnels', W / 2, lgY + 28, { size: 18, color: '#6f8fc9' });
    }
  }
  return ev;
}

// Far wall of the arena: floodlights and a big scoreboard (screen space, behind the stands).
function arenaBackdrop(ctx, standsTop, t, time, faults) {
  const top = 140, room = standsTop - top;
  if (room < 120) return;
  // distant tree line
  ctx.fillStyle = '#a9d39a';
  for (let x = -20; x < W + 40; x += 46) { ctx.beginPath(); ctx.arc(x, standsTop + 6, 34 + (x * 7 % 13), Math.PI, 0); ctx.fill(); }
  // floodlights
  for (const fx of [46, W - 46]) {
    ctx.fillStyle = '#8a8f99'; ctx.fillRect(fx - 4, standsTop - room * 0.75, 8, room * 0.75 + 10);
    ctx.fillStyle = '#5d6470'; roundRect(ctx, fx - 30, standsTop - room * 0.75 - 30, 60, 34, 6); ctx.fill();
    ctx.fillStyle = '#fff7d6'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(fx - 18 + i * 18, standsTop - room * 0.75 - 13, 6, 0, 7); ctx.fill(); }
  }
  // scoreboard
  const bw = Math.min(330, W - 160), bh = Math.min(150, room * 0.6), bx = W / 2 - bw / 2, by = top + (room - bh) * 0.4;
  ctx.fillStyle = '#6a7078'; ctx.fillRect(W / 2 - 40, by + bh, 12, standsTop - by - bh); ctx.fillRect(W / 2 + 28, by + bh, 12, standsTop - by - bh);
  ctx.fillStyle = '#2f3a3a'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 4; roundRect(ctx, bx, by, bw, bh, 14); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#4d8a5a'; roundRect(ctx, bx + 10, by + 10, bw - 20, 34, 8); ctx.fill();
  text(ctx, 'CLOVERBROOK ARENA', W / 2, by + 28, { size: 18, color: '#fff6ea' });
  if (bh > 90) {
    ctx.font = '700 40px "Courier New", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd97a'; ctx.fillText(time.toFixed(1), W / 2 - bw * 0.2, by + 44 + (bh - 44) / 2);
    ctx.fillStyle = faults ? '#ff8a7a' : '#9cf0a8'; ctx.fillText(`F${faults}`, W / 2 + bw * 0.26, by + 44 + (bh - 44) / 2);
  }
}

function miniIcon(ctx, type) {
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  if (type === 'hurdle') { ctx.beginPath(); ctx.moveTo(-10, 8); ctx.lineTo(-10, -8); ctx.moveTo(10, 8); ctx.lineTo(10, -8); ctx.moveTo(-12, -3); ctx.lineTo(12, -3); ctx.stroke(); }
  else if (type === 'weave') { for (const x of [-8, 0, 8]) { ctx.beginPath(); ctx.moveTo(x, -10); ctx.lineTo(x, 10); ctx.stroke(); } }
  else { ctx.beginPath(); ctx.moveTo(-12, 6); ctx.lineTo(12, -4); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-4, 10); ctx.lineTo(0, 2); ctx.lineTo(4, 10); ctx.stroke(); }
}

function seesawHeight(rel) {
  // plank from rel 0..260, pivot at 130, pivot height 46
  if (rel < 0 || rel > 260) return 0;
  const tipped = rel > 130;
  const ang = tipped ? -1 : 1; // left end down before pivot, right end down after
  const along = (rel - 130) / 130; // -1..1
  return 46 + ang * along * 40 + 6;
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
    const w = 170;
    if (layer === 'back') {
      ctx.fillStyle = '#3c4f80'; ctx.beginPath(); ctx.ellipse(x, gy - 40, 22, 42, 0, 0, 7); ctx.fill();
    } else {
      const cols = ['#6f8fc9', '#f2c14e', '#ef8a6a'];
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = cols[i % 3]; const sx = x + i * w / 7;
        ctx.beginPath(); ctx.moveTo(sx, gy - 82); ctx.lineTo(sx + w / 7 + 1, gy - 82 + (i % 2 ? 0 : 2)); ctx.lineTo(sx + w / 7 + 1, gy); ctx.lineTo(sx, gy); ctx.closePath(); ctx.fill();
      }
      ctx.beginPath(); roundRect(ctx, x, gy - 84, w, 84, 40); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; roundRect(ctx, x + 10, gy - 76, w - 20, 16, 8); ctx.fill();
      ctx.fillStyle = '#2b3557'; ctx.beginPath(); ctx.ellipse(x + 4, gy - 42, 18, 38, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.beginPath(); ctx.ellipse(x + w / 2, gy + 3, w / 2, 7, 0, 0, 7); ctx.fill();
    }
  } else if (o.type === 'weave') {
    if (layer === 'back') {
      ctx.fillStyle = '#b48a62'; roundRect(ctx, x - 10, gy - 4, 270, 8, 4); ctx.fill(); ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const px = x + i * 50, sw = Math.max(0, 1 - Math.abs(rel - i * 50) / 50) * Math.sin(t * 20) * 4;
        ctx.save(); ctx.translate(px, gy); ctx.rotate(sw * 0.02);
        ctx.fillStyle = i % 2 ? '#fff' : PAL.lilac; roundRect(ctx, -5, -110, 10, 110, 5); ctx.fill(); ctx.stroke();
        ctx.fillStyle = i % 2 ? PAL.lilac : '#fff'; ctx.fillRect(-4, -100, 8, 16); ctx.fillRect(-4, -60, 8, 16);
        ctx.restore();
      }
    }
  } else if (o.type === 'seesaw') {
    if (layer === 'back') {
      ctx.fillStyle = PAL.terracotta; ctx.beginPath(); ctx.moveTo(x + 130 - 26, gy); ctx.lineTo(x + 130, gy - 46); ctx.lineTo(x + 130 + 26, gy); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else {
      const tipped = rel > 130 ? 1 : 0;
      const ang = tipped ? Math.atan2(40, 130) : -Math.atan2(40, 130);
      ctx.save(); ctx.translate(x + 130, gy - 50); ctx.rotate(ang);
      ctx.fillStyle = PAL.butter; roundRect(ctx, -138, -7, 276, 14, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = PAL.coral; ctx.fillRect(-138, -6, 40, 12); ctx.fillRect(98, -6, 40, 12);
      ctx.restore();
    }
  }
  ctx.restore();
}
