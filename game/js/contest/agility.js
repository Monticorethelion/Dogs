// Clover Dash Agility: a side-on course. The dog runs on its own; the player cues each obstacle
// on the beat (tap for jumps, weave poles and the seesaw; swipe right for tunnels).
// Forks: at some obstacles a decoy stands on the other line (near or far side of the field). The
// player steers with a swipe up (far line) or down (near line); left to itself the dog guesses, and
// taking the decoy is a wrong-course fault. So the run never plays itself.
// Missed or wrong cues are faults (+5 s each). Perfect cues give the dog a burst of speed.
// The dog physically takes every obstacle: arcs over jumps, vanishes inside the tunnel, threads in
// front of / behind the weave poles and rides the tilting seesaw. Speed grows with dog.skills.agility.
import { game } from '../game.js';
import { W, H } from '../config.js';
import { PAL, text, panel, roundRect } from '../ui.js';
import { drawDog } from '../dog/render.js';
import { audio } from '../audio.js';
import { CONTESTS } from './data.js';
import { dogAbility, skillMul, skillOf, Particles, drawSky, drawCrowd, drawBunting, DISPLAY_FONT, agilityObstacleCount, agilityLabel, star, makeRng } from './common.js';

const ORDER = ['hurdle', 'tunnel', 'hurdle', 'weave', 'seesaw', 'hurdle', 'tunnel', 'weave', 'hurdle'];
const SPACING = 330, START_X = 120, FIRST = 420;
const LANE_PX = 230;   // rhythm lane pixels per second
const TUN_W = 176, WEAVE_N = 6, WEAVE_GAP = 50, SEE_L = 276, SEE_PIV = 50;
const OB_COL = { hurdle: '#ef8a6a', tunnel: '#6f8fc9', weave: '#b49ad8', seesaw: '#e9b949' };
const OB_NAME = { hurdle: 'Jump', tunnel: 'Tunnel', weave: 'Weave', seesaw: 'Seesaw' };
const LANE_OFF = { far: -24, near: 30 };            // world y offset of the far / near line at a fork
const FORKS = [1, 1, 2, 2, 3];                     // forks per class
const FORK_AHEAD = 345, FORK_LOCK = 130;
const decoyDX = (f) => f.decoy === 'tunnel' ? -TUN_W / 2 : TUN_W / 2;   // decoys sit centred on the real obstacle           // fork shows this far ahead; the line locks this close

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
  // forks: a decoy of another type on the other line; only at single-cue obstacles (jumps, tunnels)
  const frng = makeRng('agi' + game.now());
  const cand = obs.filter(o => o.i >= 1 && (o.type === 'hurdle' || o.type === 'tunnel'));
  for (let k = 0; k < FORKS[Math.max(0, Math.min(4, cls))] && cand.length; k++) {
    const o = cand.splice(Math.floor(frng() * cand.length), 1)[0];
    const line = frng() < 0.5 ? 'far' : 'near';
    // the decoy wears another obstacle's number (as off-course equipment does), never the next one
    let num = ((o.i + 2 + Math.floor(frng() * Math.max(1, count - 2))) % count) + 1; if (num === o.i + 1) num = (num % count) + 1;
    o.fork = { line, decoy: o.type === 'hurdle' ? 'tunnel' : 'hurdle', pick: null, auto: false, taken: null, wrong: false, num };
  }
  // left alone the dog guesses the line: smarter, better-trained dogs guess right more often
  const guessRight = Math.min(0.85, 0.45 + 0.35 * skill / 100 + 0.1 * (ab.focus ?? 0.5));
  const S = {
    phase: 'count', t: 0, time: 0, faults: 0, dogX: 60, v: baseV, boost: 0, pause: 0, camX: 0,
    fx: new Particles(), down: null, combo: 0, best: 0, perfects: 0, goods: 0, pop: null, callout: null, excite: 0, jump: null,
    laneOff: 0, wrongCourse: 0, steers: 0,
  };
  const laneY = () => Math.round(H - Math.min(290, H * 0.27));
  const MAP_Y = 116, MAP_H = 118;   // compact course strip under the HUD
  // world zoom: the live course fills the space between the course strip and the rhythm lane; on tall
  // phones the spare height goes partly to a deeper field (room for the near / far fork lines)
  let Z = 1.3, G = 600;
  const fitZ = () => {
    const top = MAP_Y + MAP_H + 14, base = laneY() - 64, avail = base - top;
    Z = Math.max(1.25, Math.min(1.6, avail / 205));
    G = Math.round(base - Math.max(0, avail - 205 * Z) * 0.55);
    return Z;
  };
  const gY = () => G;
  fitZ();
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

  // ---- forks ----
  const forkAhead = () => obs.find(o => o.fork && !o.fork.taken && o.x - S.dogX < FORK_AHEAD && o.x - S.dogX > -40);
  function steer(dir) {
    const o = forkAhead();
    if (!o) { pop(dir === 'far' ? 'No fork here' : 'No fork here', '#8f6a5a'); return; }
    if (o.x - S.dogX < FORK_LOCK) { pop('Too late to turn!', PAL.coral); return; }
    o.fork.pick = dir; o.fork.auto = false; S.steers++;
    pop(dir === 'far' ? 'Far line!' : 'Near line!', '#3f7fa6'); audio.play('whistle');
  }
  function resolveFork(o) {
    const f = o.fork;
    if (!f.pick) { f.pick = frng() < guessRight ? f.line : (f.line === 'far' ? 'near' : 'far'); f.auto = true; }
    f.taken = f.pick; f.wrong = f.pick !== f.line;
    if (f.wrong) {
      // took the decoy: the real obstacle's cues no longer count, and it's a wrong-course fault
      for (const b of beats) if (b.o === o && !b.res) b.res = 'void';
      o.faulted = true; S.faults++; S.wrongCourse++; S.combo = 0; S.boost = 0;
      S.callout = { str: f.auto ? `${dog.name} guessed wrong: off course!` : 'Wrong course!', t: 0, c: PAL.coral };
      audio.play('fail');
      if (f.decoy === 'hurdle') S.jump = { x0: o.x + decoyDX(f) - 105, x1: o.x + decoyDX(f) + 85, h: 40 };
    } else if (f.auto) pop(`${dog.name} found the line`, '#2f7a45');
  }

  // ---- where the dog is on the obstacles (world units) ----
  function dogPlacement() {
    const x = S.dogX; let dy = 0, depth = 0, rot = 0, hidden = null, pose = S.pause > 0 ? 'stand' : 'run';
    if (S.jump) { const u = Math.max(0, Math.min(1, (x - S.jump.x0) / (S.jump.x1 - S.jump.x0))); dy = Math.sin(u * Math.PI) * S.jump.h; pose = 'jump'; }
    for (const o of obs) {
      const rel = x - o.x;
      const wrong = o.fork && o.fork.wrong;
      if (o.type === 'tunnel' && !wrong && rel > -40 && rel < TUN_W + 40) hidden = o;
      if (wrong && o.fork.decoy === 'tunnel') { const r2 = rel - decoyDX(o.fork); if (r2 > -40 && r2 < TUN_W + 40) hidden = { x: o.x + decoyDX(o.fork) }; }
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
        if (o.type === 'tunnel') o.bulge = !(o.fork && o.fork.wrong) && rel > 0 && rel < TUN_W ? rel / TUN_W : -1;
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
        // forks: the line locks in just before the obstacle; the dog drifts onto its chosen line
        for (const o of obs) if (o.fork && !o.fork.taken && o.x - S.dogX < FORK_LOCK) resolveFork(o);
        const fo = obs.find(o => o.fork && S.dogX > o.x - FORK_AHEAD && S.dogX < o.x + (o.type === 'tunnel' ? TUN_W : 60) + 40);
        const wantOff = fo ? LANE_OFF[fo.fork.taken || fo.fork.pick || 'mid'] ?? 0 : 0;
        S.laneOff += (wantOff - S.laneOff) * Math.min(1, dt * 5);
        if (S.auto && S.auto !== 'nosteer') { const f = forkAhead(); if (f && !f.fork.pick && f.x - S.dogX > FORK_LOCK + 20 && f.x - S.dogX < FORK_AHEAD - 40) steer(S.auto === 'wrong' ? (f.fork.line === 'far' ? 'near' : 'far') : f.fork.line); }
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
          const live = beats.filter(b => b.res !== 'void').length || 1;
          const quality = Math.max(0, Math.min(1, (S.perfects + 0.55 * S.goods) / live - 0.12 * S.faults));
          onFinish({ time: tm, faults: S.faults, score: -(tm + 5 * S.faults), tb: S.perfects, tbLabel: 'more perfect cues', quality,
            label: agilityLabel(tm, S.faults), detail: `${S.perfects} perfect cues · best streak ${S.best}` + (S.wrongCourse ? ` · ${S.wrongCourse} wrong course` : '') });
        }
      }
      fitZ(); S.camX = Math.max(0, S.dogX - (W / Z) * 0.3);
    },

    draw(ctx) {
      fitZ();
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
      for (const o of obs) if (visible(o)) {
        numberFlag(ctx, o.x - cam - 46, (o.fork ? gy + LANE_OFF[o.fork.line] : gy) + 26, o.i + 1, o);
        if (o.fork) numberFlag(ctx, o.x + decoyDX(o.fork) - cam - 46, gy + LANE_OFF[o.fork.line === 'far' ? 'near' : 'far'] + 26, o.fork.num, { done: false, decoy: true });
      }
      // fork decoys and far-line obstacles sit up-field (behind); near-line ones down-field (in front)
      const obY = (o) => o.fork ? gy + LANE_OFF[o.fork.line] : gy;
      const decoyOf = (o) => { const x = o.x + decoyDX(o.fork), rel = S.dogX - x; return { ...o, x, type: o.fork.decoy, fork: null, knock: 0, decoy: true, num: o.fork.num, done: false, faulted: false,
        bulge: o.fork.wrong && rel > 0 && rel < TUN_W ? rel / TUN_W : -1, ang: 0 }; };
      const decY = (o) => gy + LANE_OFF[o.fork.line === 'far' ? 'near' : 'far'];
      const layers = (front) => {
        const list = [];
        for (const o of obs) if (visible(o)) {
          list.push([o, obY(o)]);
          if (o.fork) list.push([decoyOf(o), decY(o)]);
        }
        return list.sort((a, b) => a[1] - b[1]);
      };
      const lineDraw = layers();
      for (const [o, y] of lineDraw) if (o.fork || o.decoy) forkLine(ctx, o, o.x - cam, y, t);
      // obstacles behind the dog
      for (const [o, y] of lineDraw) drawObstacle(ctx, o, o.x - cam, y, t, S.dogX - o.x, 'back');
      // dog
      let pose = P.pose, expression = S.pause > 0 ? 'curious' : S.phase === 'finish' ? 'blissful' : 'excited';
      if (S.phase === 'count') pose = 'stand';
      if (S.phase === 'finish' && S.t > 0.8) pose = 'sit';
      const sc = 0.72 * (1 + 0.07 * P.depth) * (1 + S.laneOff * 0.002), dx = S.dogX - cam, dyy = gy + S.laneOff - P.dy + P.depth * 9;
      ctx.save();
      if (P.hidden) { // anything inside the tube is out of sight
        const tx = P.hidden.x - cam;
        const ty0 = gy + S.laneOff;
        ctx.beginPath(); ctx.rect(-200, -200, 4000, 4000); ctx.rect(tx + 14, ty0 - 120, TUN_W - 22, 140); ctx.clip('evenodd');
      }
      if (P.rot) { ctx.translate(dx, dyy); ctx.rotate(P.rot); ctx.translate(-dx, -dyy); }
      drawDog(ctx, dog, { x: dx, y: dyy, scale: sc, facing: 1, pose, t, now: game.now(), expression, tailWag: 1, shadow: !P.dy });
      ctx.restore();
      for (const [o, y] of lineDraw) drawObstacle(ctx, o, o.x - cam, y, t, S.dogX - o.x, 'front');
      S.fx.draw(ctx, cam);
      ctx.restore();
      forkPrompt(ctx, cam, gy, t);
      // HUD, course map and rhythm lane
      hud(ctx);
      courseMap(ctx, t);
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
      else if (d > 45 && Math.abs(dy) > Math.abs(dx)) { if (S.phase === 'run') steer(dy < 0 ? 'far' : 'near'); }
      else if (d < 34) input('tap');
    },
    state: S, beats, obs, steer,
  };

  // Chalk lines on the grass from the run line to both sides of a fork (the chosen one glows).
  function forkLine(ctx, o, x, y, t) {
    const real = !o.decoy, f = real ? o.fork : obs[o.i].fork; if (!f) return;
    const side = real ? f.line : (f.line === 'far' ? 'near' : 'far');
    const chosen = (f.taken || f.pick) === side;
    if (f.taken && !chosen) return;
    const gy = gY(), x0 = x - FORK_AHEAD + 60, x1 = x - 60;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = chosen ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.45)'; ctx.lineWidth = chosen ? 6 : 4;
    ctx.setLineDash([3, 13]); ctx.lineDashOffset = -t * 40;
    ctx.beginPath(); ctx.moveTo(x0, gy + 4); ctx.bezierCurveTo(x0 + 120, gy + 4, x1 - 120, y + 4, x1, y + 4); ctx.stroke();
    ctx.restore();
  }
  // Screen prompt while a fork is coming up: which number is next, and the two lines to steer to.
  function forkPrompt(ctx, cam, gy, t) {
    const o = forkAhead(); if (!o || S.phase !== 'run') return;
    const f = o.fork, d = o.x - S.dogX, locked = d < FORK_LOCK || !!f.taken;
    if (f.taken && d < -20) return;
    const cx = W / 2, cy = MAP_Y + MAP_H + 44;
    const farLbl = f.line === 'far' ? `${o.i + 1} ${OB_NAME[o.type]}` : `${f.num} ${OB_NAME[f.decoy]}`;
    const nearLbl = f.line === 'near' ? `${o.i + 1} ${OB_NAME[o.type]}` : `${f.num} ${OB_NAME[f.decoy]}`;
    const pulse = locked ? 0 : Math.sin(t * 8) * 0.04;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(1 + pulse, 1 + pulse);
    panel(ctx, -230, -34, 460, 68, { fill: 'rgba(255,250,240,0.96)', r: 22, border: '#3f7fa6', shadow: false });
    text(ctx, `Fork! Next is #${o.i + 1}`, 0, -16, { size: 18, color: '#3f7fa6' });
    const pick = f.taken || f.pick;
    const chip = (x, dir, lbl) => {
      const on = pick === dir;
      panel(ctx, x - 104, 0, 208, 28, { fill: on ? (f.taken && f.wrong ? '#fde3da' : '#e3f3dc') : '#fff', r: 14, shadow: false, border: on ? (f.taken && f.wrong ? PAL.coral : '#5fae6e') : 'rgba(90,61,49,0.35)' });
      text(ctx, `${dir === 'far' ? '↑ far' : '↓ near'}: #${lbl}`, x, 14, { size: 15, color: PAL.ink, maxWidth: 196 });
    };
    chip(-110, 'far', farLbl); chip(110, 'near', nearLbl);
    ctx.restore();
    if (!locked && !f.pick) text(ctx, 'Swipe up or down to steer!', cx, cy + 50, { size: 15, color: '#3f7fa6', stroke: { color: '#fff', width: 4 } });
  }

  function hud(ctx) {
    panel(ctx, 14, 14, W - 28, 92, { fill: PAL.cream, r: 22 });
    ctx.font = DISPLAY_FONT(26); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(practice ? 'Practice run' : 'Clover Dash', 34, 42);
    text(ctx, practice ? `${C.classes[cls]} · practice` : C.classes[cls], 34, 76, { size: 17, color: PAL.cocoa, align: 'left', maxWidth: 236 });
    text(ctx, `${S.time.toFixed(1)}s`, 330, 46, { size: 32, color: PAL.ink });
    text(ctx, 'time', 330, 77, { size: 14, color: PAL.cocoa });
    text(ctx, String(S.faults), W - 66, 46, { size: 32, color: S.faults ? PAL.coral : '#2f7a45' });
    text(ctx, 'faults', W - 66, 77, { size: 14, color: PAL.cocoa });
  }

  // Compact top-down course strip: the winding route, numbered obstacles (ring = obstacle type),
  // fork decoys as grey dots, and a marker for the dog. The live course below gets the space.
  function courseMap(ctx, t) {
    const mx = 20, my = MAP_Y, mw = W - 40, mh = MAP_H;
    panel(ctx, mx, my, mw, mh, { fill: '#f6ecd8', r: 20, shadow: true });
    const fx = mx + 10, fy = my + 30, fw = mw - 20, fh = mh - 38;
    ctx.save(); roundRect(ctx, fx, fy, fw, fh, 14); ctx.clip();
    ctx.fillStyle = '#9fd38a'; ctx.fillRect(fx, fy, fw, fh);
    ctx.fillStyle = 'rgba(255,255,255,0.13)'; for (let x = fx; x < fx + fw; x += 36) ctx.fillRect(x, fy, 18, fh);
    ctx.restore();
    ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, fx, fy, fw, fh, 14); ctx.stroke();
    ctx.font = DISPLAY_FONT(17); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText('Course', mx + 14, my + 16);
    const nx = obs.findIndex(o => !o.done);
    text(ctx, nx >= 0 ? `Next: ${nx + 1} ${OB_NAME[obs[nx].type]}${obs[nx].fork && !obs[nx].fork.taken ? ' (fork!)' : ''}` : 'Home stretch!', mx + mw - 14, my + 16, { size: 14, color: PAL.cocoa, align: 'right' });
    const pt = (u) => ({ x: fx + fw * (0.06 + 0.88 * u), y: fy + fh * (0.5 - 0.27 * Math.sin(u * Math.PI * 3)) });
    const mid = (o) => o.x + (o.type === 'weave' ? 125 : o.type === 'seesaw' ? 130 : o.type === 'tunnel' ? 88 : 0);
    const knots = [[START_X, 0], ...obs.map((o, i) => [mid(o), (i + 1) / (obs.length + 1)]), [finishX, 1]];
    const uOf = (wx) => {
      if (wx <= knots[0][0]) return 0;
      for (let k = 1; k < knots.length; k++) if (wx <= knots[k][0]) { const [x0, u0] = knots[k - 1], [x1, u1] = knots[k]; return u0 + (u1 - u0) * (wx - x0) / Math.max(1, x1 - x0); }
      return 1;
    };
    const du = uOf(S.dogX);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 5; ctx.setLineDash([2, 10]);
    ctx.beginPath(); for (let i = 0; i <= 100; i++) { const p = pt(i / 100); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); } ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 5;
    ctx.beginPath(); for (let i = 0; i <= 100 * du; i++) { const p = pt(i / 100); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); } ctx.stroke();
    const s0 = pt(0), s1 = pt(1);
    ctx.fillStyle = PAL.sky; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s0.x, s0.y, 7, 0, 7); ctx.fill(); ctx.stroke();
    star(ctx, s1.x, s1.y, 9, PAL.butter);
    for (const o of obs) {
      const u = uOf(mid(o)), p = pt(u), cur = nx === o.i;
      if (o.fork && !o.fork.taken) {  // decoy beside the route
        const side = o.fork.line === 'far' ? 1 : -1;
        ctx.fillStyle = '#e6dfd6'; ctx.strokeStyle = 'rgba(90,61,49,0.6)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(p.x, p.y + side * 17, 7, 0, 7); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = o.done ? (o.faulted ? PAL.coral : '#5fae6e') : '#fff';
      ctx.strokeStyle = o.done ? PAL.cocoa : OB_COL[o.type]; ctx.lineWidth = cur ? 4 : 3;
      const r = cur ? 11 + Math.sin(t * 8) : 9.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill(); ctx.stroke();
      text(ctx, o.done ? (o.faulted ? '×' : '✓') : String(o.i + 1), p.x, p.y + 1, { size: o.done ? 12 : 12, color: o.done ? '#fff' : PAL.ink });
    }
    const dp = pt(du), bob = Math.abs(Math.sin(t * 10)) * 2;
    ctx.fillStyle = PAL.terracotta; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(dp.x, dp.y - 14 - bob, 7, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(dp.x - 4, dp.y - 9 - bob); ctx.lineTo(dp.x, dp.y - 3 - bob); ctx.lineTo(dp.x + 4, dp.y - 9 - bob); ctx.fillStyle = PAL.terracotta; ctx.fill();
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
    // fork markers: the moment the line locks, as a blue up/down token travelling down the lane
    for (const o of obs) {
      if (!o.fork || o.fork.taken) continue;
      const u = (o.x - FORK_LOCK - S.dogX) / Math.max(60, S.v * (1 + S.boost)), x = 90 + u * LANE_PX;
      if (x < 20 || x > W + 40) continue;
      ctx.save(); ctx.translate(x, ty);
      ctx.fillStyle = o.fork.pick ? '#9cc5a1' : '#8fcbe8'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
      roundRect(ctx, -20, -30, 40, 60, 16); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff';
      for (const sy of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, sy * 24); ctx.lineTo(-10, sy * 10); ctx.lineTo(10, sy * 10); ctx.closePath(); ctx.fill(); }
      ctx.fillRect(-3, -10, 6, 20);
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
      text(ctx, obs.some(o => o.fork) ? 'Swipe right for tunnels · up/down at forks' : 'Swipe right for tunnels', W / 2, lgY + 28, { size: 18, color: '#6f8fc9' });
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

function numberFlag(ctx, x, gy, n, o) {
  ctx.save();
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, gy + 8); ctx.lineTo(x, gy - 24); ctx.stroke();
  ctx.fillStyle = o.decoy ? '#e6dfd6' : o.done ? (o.faulted ? PAL.coral : '#5fae6e') : '#fff6ea';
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
