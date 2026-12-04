// Disc Dash: side-on disc-catching mini-game.
// Swipe up-right to fling (direction = angle, length = power). Wind drifts the disc.
// The dog sprints to where the disc will come down; tap to make it leap for a stylish catch.
// Dog speed, reaction, leap height and catch reach grow with dog.skills.disc (contest runs + practice).
// Class-gated variety: bonus zones (2nd class+), floating target rings (3rd+), wind gusts (4th+).
// The camera zooms so the throw arc fills the screen.
import { game } from '../game.js';
import { W, H } from '../config.js';
import { PAL, text, panel, roundRect, font } from '../ui.js';
import { drawDog, dogBounds, dogAnchors } from '../dog/render.js';
import { audio } from '../audio.js';
import { CONTESTS } from './data.js';
import { dogAbility, skillMul, skillOf, Particles, drawDisc, drawPerson, drawSky, drawCrowd, drawBunting, makeRng, DISPLAY_FONT, star } from './common.js';

const M = 16;                 // pixels per metre
const LOFT = 3.0;             // vertical exaggeration: taller arcs (fills the portrait sky) with the same range and hang time
const THROWS = 3;
const X0 = 90;                // handler position (world)
const S_MIN = -0.35;          // softest lob (strength), so even a puppy has catchable throws
const CATCH_BASE = 5;         // every clean catch is worth this many metres on top of its distance

export function createDisc({ dog, cls, onFinish, practice = false }) {
  const C = CONTESTS.disc;
  const ab = dogAbility(dog, game.now());
  const rng = makeRng('disc' + game.now());
  const skill = skillOf(dog, 'disc');
  const dogSpeed = 285 * ab.speed * skillMul(dog, 'disc', 0.66, 1.18);
  const maxJump = (55 + 75 * Math.min(1.2, ab.jump)) * skillMul(dog, 'disc', 0.72, 1.15);
  const reach = 26 + 14 * skill / 100;   // how close the disc must pass the mouth (logical px, world scale)
  const S = {
    phase: 'intro', t: 0, throwN: 0, total: 0, scores: [],
    wind: 0, camX: 0, aim: null, msg: null, msgT: 0, zoom: 1.7,
    disc: null, dg: null, fx: new Particles(), excite: 0, tapHintT: 0,
    zone: null, ring: null, gust: null,
    reachM: 15, powerMax: 1, preview: null, result: null, hurry: false,
  };
  const reactTime = () => 0.35 - 0.15 * Math.min(1, ab.focus) + 0.3 * (1 - skill / 100);
  const AIM_ANG = 32;          // the "typical" throw angle the reach band is measured with
  const HOME_X = X0 + 82;      // where the dog waits / drops the disc

  const gy = () => Math.round(H * 0.63);   // ground line: less empty sky, room for the field + cards below
  const VW = () => W / S.zoom;  // visible world width
  const dogScale = () => 0.58;

  function resetThrow() {
    S.wind = Math.round((rng() * 2 - 1) * (1 + cls * 0.6) * 10) / 10;
    S.disc = null; S.aim = null; S.camX = 0;
    // class-gated variety
    S.zone = cls >= 1 ? { x0: X0 + (20 + rng() * 18) * M, w: (7 - cls) * M } : null;
    S.ring = cls >= 2 ? { x: X0 + (14 + rng() * 16) * M, y: gy() - (210 + rng() * 110), r: 32 - cls * 2, hit: false } : null;
    S.gust = cls >= 3 ? { at: 0.5 + rng() * 0.8, dur: 0.9, push: (rng() < 0.5 ? -1 : 1) * (2.2 + rng() * 1.5), t: -1 } : null;
    S.dg = { x: HOME_X, vx: 0, jumpT: -1, jumpY: 0, facing: -1, mode: 'wait', holding: false, react: 0, leaps: 0 };
    S.result = null; S.hurry = false; S.preview = null; S.msg = null; S.idleArc = null;
    computeReach();
    S.phase = 'ready'; S.t = 0;
  }
  // Simulate a throw (current wind, no gusts) and the dog's sprint to it: where it lands, and can the dog get there?
  function simThrow(strength, angDeg) {
    const ang = angDeg * Math.PI / 180, sp = 140 + 230 * strength;
    const dc = { x: X0 + 18, y: gy() - 95, vx: sp * Math.cos(ang), vy: -sp * Math.sin(ang) * LOFT, spin: 0, sim: true };
    const land = landingOf(dc);
    // dog: same chase rules as the live update
    const dd = { x: HOME_X, vx: 0 }, target = land.x - S.mouthDX, dt = 1 / 60;
    for (let t = 0; t < land.t; t += dt) { if (t >= reactTime()) chase(dd, target, dt); }
    return { x: land.x, m: Math.max(0, (land.x - X0) / M), ok: Math.abs(dd.x - target) < reach * 0.8 };
  }
  // The flight path of a throw (no gusts), sampled for the dotted aim arc.
  function arcPoints(strength, angDeg) {
    const ang = angDeg * Math.PI / 180, sp = 140 + 230 * strength, out = [];
    const dc = { x: X0 + 18, y: gy() - 95, vx: sp * Math.cos(ang), vy: -sp * Math.sin(ang) * LOFT, spin: 0, sim: true };
    let apex = 0;
    for (let i = 0; i < 900 && !(dc.vy > 0 && dc.y > gy() - 6); i++) { stepDisc(dc, 1 / 60); apex = Math.max(apex, gy() - dc.y); if (i % 4 === 0) out.push({ x: dc.x, y: dc.y }); }
    out.apex = apex; return out;
  }
  // Where (and when) a disc comes down to the standing dog's mouth height.
  function landingOf(dc0) {
    const dc = { ...dc0, sim: true }, dt = 1 / 60;
    for (let i = 0; i < 900; i++) { stepDisc(dc, dt); if (dc.vy > 0 && dc.y > gy() - S.mouthH) return { x: dc.x, t: (i + 1) * dt }; }
    return { x: dc.x, t: 15 };
  }
  // Sprint to the target and brake smoothly so the dog stops on the spot (no creeping up short).
  const DECEL = 1100;
  function chase(d, target, dt) {
    const diff = target - d.x, dist = Math.abs(diff);
    const want = Math.sign(diff) * Math.min(dogSpeed, Math.sqrt(2 * DECEL * dist), dist / dt * 0.5);
    d.vx += (want - d.vx) * Math.min(1, dt * 10);
    d.x += d.vx * dt;
    if (dist < 1.5 && Math.abs(d.vx) < 40) { d.x = target; d.vx = 0; }
  }
  // Catch geometry from the renderer: the standing dog's mouth, relative to its feet (facing right).
  function catchGeom() {
    try {
      const o = { x: 0, y: gy(), scale: dogScale(), facing: 1, now: game.now(), pose: 'stand', t: 0, blend: false };
      const m = mouthAt(o); S.mouthDX = m.x; S.mouthH = gy() - m.y;
    } catch { S.mouthDX = 30; S.mouthH = 40; }
    if (!isFinite(S.mouthDX) || !isFinite(S.mouthH) || S.mouthH < 8) { S.mouthDX = 30; S.mouthH = 40; }
  }
  // The dog's reach for this throw (shown as a band on the field), and the swipe power scale so that
  // a normal swipe lands near it and a full-length swipe overshoots it by about a third.
  function computeReach() {
    catchGeom();
    let best = 3, bestS = S_MIN + 0.2, far = 0, sims = [];
    for (let st = S_MIN; st <= 1.0001; st += 0.025) {
      const r = simThrow(st, AIM_ANG); sims.push([st, r.m, r.ok]); far = Math.max(far, r.m);
      if (r.ok && r.m > best) { best = r.m; bestS = st; }
    }
    S.reachM = Math.round(best); S._sims = sims; S.reachStrength = bestS;
    const want = Math.min(far, best * 1.35);
    const hit = sims.find(([, m]) => m >= want);
    S.powerMax = Math.max(Math.min(1, bestS + 0.1), hit ? hit[0] : 1);
  }
  const strengthOf = (len) => S_MIN + (S.powerMax - S_MIN) * Math.min(1, len / 300);
  const angleOf = (dx, dy) => Math.max(8, Math.min(65, Math.atan2(-dy, dx) * 180 / Math.PI));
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
    if ((S.phase === 'fetch' || S.phase === 'return') && Math.abs(d.vx) > 40) return 'run';
    return 'stand';
  }
  function mouth() {
    const d = S.dg;
    return mouthAt({ x: d.x, y: gy() - d.jumpY, scale: dogScale(), facing: d.facing, now: game.now(), pose: curPose(), t: game.time, blend: false });
  }
  function mouthAt(o) {
    try { if (dogAnchors) { const m = dogAnchors(dog, o).mouth; if (m && isFinite(m.x) && isFinite(m.y)) return m; } } catch { }
    const b = dogBounds(dog, o);
    return { x: o.x + o.facing * b.w * 0.42, y: b.y + b.h * 0.3 };
  }

  function stepDisc(dc, dt) {
    const g = S.gust && S.gust.t >= 0 && S.gust.t < S.gust.dur && !dc.sim ? S.gust.push : 0;
    dc.vx += (S.wind + g) * 18 * dt; dc.vx *= (1 - 0.16 * dt); dc.vy -= g * 6 * dt * Math.sign(g);
    const lift = Math.min(1, Math.max(0, dc.vx / 320)) * 150;
    dc.vy += (240 - lift) * LOFT * dt; dc.vy *= (1 - 0.25 * dt);
    dc.x += dc.vx * dt; dc.y += dc.vy * dt; dc.spin += dt * 18;
  }

  function launch(dx, dy) {
    const len = Math.hypot(dx, dy);
    if (len < 40 || dx < 4 || dy > -4) { flash('Swipe up and to the right!', PAL.coral); audio.play('fail'); return; }
    const strength = strengthOf(len);
    const ang = angleOf(dx, dy) * Math.PI / 180;
    const sp = 140 + 230 * strength;
    S.disc = { x: X0 + 18, y: gy() - 95, vx: sp * Math.cos(ang), vy: -sp * Math.sin(ang) * LOFT, spin: 0, landed: false, skid: 0, trail: [] };
    S.phase = 'flight'; S.t = 0; S.peak = 0;
    S.dg.react = reactTime(); S.dg.mode = 'react'; S.preview = null;
    S.handT = 0;
    audio.play('whistle'); audio.play('bark');
  }

  function flash(m, color = PAL.terracotta) { S.msg = { m, color }; S.msgT = 0; }
  // Zoom so the whole throw arc fills the space between the HUD and the ground.
  function fitZoom(dt, height, span, minZ = 1.15) {
    const want = Math.max(minZ, Math.min(1.95, (gy() - 150) / (height + 50), W / span));
    S.zoom += (want - S.zoom) * Math.min(1, dt * 2.5);
  }

  function leap() {
    const d = S.dg;
    if (d.jumpT >= 0 || d.holding || d.leaps > 0) return;
    d.jumpT = 0; d.leaps++; audio.play('yip');
    S.fx.dust(d.x, gy(), 6);
  }

  function catchIt(kind, mult) {
    const d = S.dg, dist = Math.max(0, (S.disc.x - X0) / M);
    const inZone = S.zone && d.x >= S.zone.x0 && d.x <= S.zone.x0 + S.zone.w;
    const ringed = S.ring && S.ring.hit;
    // risk pays: a catch near the edge of the dog's reach is worth up to ~x1.5
    const edge = dist / Math.max(4, S.reachM), risk = edge > 0.7 ? Math.round((1 + (Math.min(1.15, edge) - 0.7) * 1.2) * 100) / 100 : 1;
    const pts = Math.round(((CATCH_BASE + dist) * mult * risk * (inZone ? 1.4 : 1) + (ringed ? 10 : 0)) * 10) / 10;
    d.holding = true; S.disc.caught = true;
    S.scores.push({ dist, pts, kind, zone: inZone, ring: ringed, risk }); S.total += pts;
    const extras = [`(${CATCH_BASE} + ${dist.toFixed(1)} m) x${mult}`];
    if (risk > 1) extras.push(`edge of reach x${risk.toFixed(2)}`);
    if (inZone) extras.push('zone x1.4'); if (ringed) extras.push('ring +10');
    S.result = { title: `${kind} +${pts.toFixed(1)}`, sub: extras.join(' · '), color: '#2f7a45' };
    if (risk >= 1.2) setTimeout(() => S.fx.text(d.x, gy() - 160, 'Edge of reach!', '#c4762b', 24), 150);
    if (inZone) setTimeout(() => S.fx.text(d.x, gy() - 200, 'Bonus zone x1.4!', '#c4762b', 26), 250);
    if (ringed) setTimeout(() => S.fx.text(d.x, gy() - 240, 'Ring bonus +10', '#7a62a8', 26), 450);
    S.phase = 'caught'; S.t = 0; S.excite = 1;
    const mo = mouth();
    S.fx.burst(mo.x, mo.y, 'star', 14);   // the full catch name lives on the result card under the HUD
    S.fx.text(Math.min(mo.x, S.camX + VW() - 50), mo.y - 40, `+${pts.toFixed(1)}`, '#2f7a45', 24);
    audio.play('success'); setTimeout(() => audio.play('coin'), 220);
  }

  function miss() {
    const dist = (S.disc.x - X0) / M;
    S.scores.push({ dist, pts: 0, kind: 'Missed' });
    S.phase = 'missed'; S.t = 0; S.disc.landed = true;
    S.fx.dust(S.disc.x, gy(), 8);
    const tooFar = dist > S.reachM + 1.5, wasThere = Math.abs(S.dg.x - S.disc.x) < 70;
    S.fx.text(Math.min(S.disc.x, S.camX + VW() - 60), gy() - 110, tooFar ? 'Too far!' : 'So close!', PAL.coral, 22);
    S.result = tooFar ? { title: `${dist.toFixed(0)} m: too far for ${dog.name}`, sub: `Throw inside the green band (~${S.reachM} m). Practice grows it!`, color: PAL.coral }
      : wasThere ? { title: 'Dropped it!', sub: 'Tap to leap just as the disc comes down to the dog', color: PAL.coral }
      : { title: 'Just out of reach', sub: 'Wind and gusts move the disc. Aim a little shorter', color: PAL.coral };
    audio.play('fail');
  }
  // After each throw the dog brings the disc back to the handler.
  function runTo(target, dt, speed) {
    const d = S.dg, diff = target - d.x, want = Math.sign(diff) * Math.min(speed, Math.abs(diff) * 5);
    d.vx += (want - d.vx) * Math.min(1, dt * 6); d.x += d.vx * dt;
    if (Math.abs(d.vx) > 40) { d.facing = Math.sign(d.vx); if (Math.random() < dt * 8) S.fx.dust(d.x - d.facing * 20, gy(), 1); }
    return Math.abs(diff) < 8;
  }
  function nextThrow() {
    S.throwN++;
    if (S.throwN >= THROWS) { S.phase = 'done'; S.t = 0; }
    else resetThrow();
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
        if (S.gust) { if (S.gust.t < 0 && S.t >= S.gust.at) { S.gust.t = 0; flash(S.gust.push > 0 ? 'Gust from behind!' : 'Headwind gust!', '#3f7fa6'); audio.play('whoosh'); } else if (S.gust.t >= 0) S.gust.t += dt; }
        if (S.ring && !S.ring.hit && Math.hypot(dc.x - S.ring.x, dc.y - S.ring.y) < S.ring.r) { S.ring.hit = true; audio.play('sparkle'); S.fx.burst(S.ring.x, S.ring.y, 'star', 12, '#c7b6e8'); }
        dc.trail.push({ x: dc.x, y: dc.y }); if (dc.trail.length > 14) dc.trail.shift();
        // dog
        if (d.mode === 'react') { d.react -= dt; if (d.react <= 0) { d.mode = 'run'; d.facing = 1; } }
        if (d.mode === 'run' || d.mode === 'settle') {
          // aim the mouth (not the body) at the spot where the disc comes down to mouth height
          const target = (dc.vy > 0 && gy() - dc.y < S.mouthH) ? d.x : landingOf(dc).x - S.mouthDX;
          const diff = target - d.x;
          chase(d, target, dt);
          if (Math.abs(d.vx) > 60) { d.facing = Math.sign(d.vx); if (Math.random() < dt * 10) S.fx.dust(d.x - d.facing * 20, gy(), 1); }
          else if (Math.abs(diff) < 30) { d.mode = 'settle'; d.facing = 1; }
        }
        // catch test: the disc passes close to the mouth (a leap raises the mouth to meet it); a disc
        // that drops past the mouth in reach is scooped up before it touches the grass
        const mo = mouth();
        const ddx = dc.x - mo.x, ddy = dc.y - mo.y;
        const near = (ddx / reach) ** 2 + (ddy / (reach * 1.15)) ** 2 < 1;
        const scoop = d.jumpY <= 6 && dc.vy > 0 && ddy > 0 && Math.abs(ddx) < reach && dc.y < gy() - 4;
        // in the air the mouth sweeps up through every height below it: a disc inside that sweep is snapped
        const sweep = d.jumpY > 6 && Math.abs(ddx) < reach && ddy > -reach * 0.5 && dc.y < gy() - S.mouthH + reach * 0.6;
        const dist = near || scoop || sweep ? 0 : Infinity;
        const caughtH = gy() - S.mouthH - dc.y;   // how far above the standing mouth the disc was met
        S.tapHintT = (dc.vy > 0 && Math.abs(dc.x - d.x) < 220 && d.jumpT < 0 && d.leaps === 0) ? S.tapHintT + dt : 0;
        if (S.auto && d.leaps === 0 && dc.vy > 0 && Math.abs(dc.x - d.x) < 70 && gy() - dc.y < maxJump + 70 && gy() - dc.y > maxJump * 0.6 + 30) leap(); // test autopilot
        if (S.t > 0.35 && dc.x > X0 + 50 && dist < 1) {
          if (d.jumpY > 6) {
            if (caughtH > maxJump * 0.6) catchIt('Sky-high catch!', 1.7);
            else if (caughtH > maxJump * 0.25) catchIt('Leaping catch!', 1.5);
            else catchIt('Hop catch!', 1.25);
          }
          else if (Math.abs(d.vx) > 80) catchIt('Running catch!', 1.25);
          else catchIt('Nice catch!', 1.0);
        } else if (dc.y >= gy() - 6) { dc.y = gy() - 6; miss(); }
        // camera
        // camera: keep disc and dog framed; zoom so the (lofted) arc fills the sky
        S.peak = Math.max(S.peak || 0, gy() - dc.y);
        fitZoom(dt, Math.max(gy() - dc.y, 200), Math.abs(dc.x - d.x) * 0.75 + 230);
        const focus = Math.max(dc.x, d.x);
        const want = Math.max(0, focus - VW() * 0.6);
        S.camX += (want - S.camX) * Math.min(1, dt * 4);
      }
      if (S.phase === 'caught' || S.phase === 'missed' || S.phase === 'fetch' || S.phase === 'return' || S.phase === 'deliver') {
        fitZoom(dt, 200, Math.max(300, d.x - X0 + 160));
        const want = Math.max(0, d.x - VW() * 0.55);
        S.camX += (want - S.camX) * Math.min(1, dt * 3);
      }
      if (S.phase === 'flight') {
        // (handled above)
      } else if (S.phase === 'ready' || S.phase === 'intro') {
        const far = Math.max(S.reachM * M, S.preview ? S.preview.x - X0 : 0);
        S.idleArc ??= arcPoints(S.reachStrength ?? 0.4, AIM_ANG);
        const apex = S.preview && S.preview.arc ? S.preview.arc.apex : S.idleArc.apex;
        fitZoom(dt, apex, Math.max(300, far + 110), 0.8);
        S.camX += (0 - S.camX) * Math.min(1, dt * 4);
        if (S.phase === 'intro' && S.t > 1.6) { S.phase = 'ready'; S.t = 0; }
        if (S.auto && S.phase === 'ready' && S.t > 0.4 && !S.disc) launch(175, -105);
      } else if (S.phase === 'caught' || S.phase === 'missed') {
        if (S.phase === 'missed' && S.disc) { S.disc.vx *= (1 - 4 * dt); S.disc.x += S.disc.vx * dt * 0.4; }
        d.vx *= (1 - 6 * dt); d.x += d.vx * dt;
        if (S.t > (S.phase === 'caught' ? 0.9 : 1.1)) { S.phase = S.phase === 'caught' ? 'return' : 'fetch'; S.t = 0; audio.play('step'); }
      } else if (S.phase === 'fetch') {   // trot to the dropped disc and pick it up
        if (runTo(S.disc.x - 10, dt, Math.max(240, dogSpeed) * (S.hurry ? 1.8 : 1)) || S.t > 4) { d.holding = true; S.disc.caught = true; S.phase = 'return'; S.t = 0; audio.play('pop'); }
      } else if (S.phase === 'return') {  // proud trot back with the disc
        if (runTo(HOME_X, dt, Math.max(250, dogSpeed * 0.95) * (S.hurry ? 1.8 : 1)) || S.t > 6) {
          d.vx = 0; d.facing = -1; d.holding = false; S.phase = 'deliver'; S.t = 0;
          S.fx.burst(X0 - 4, gy() - 70, 'star', 8, PAL.rose); audio.play('yip');
        }
      } else if (S.phase === 'deliver') {
        if (S.t > 0.9) nextThrow();
      } else if (S.phase === 'done') {
        if (S.t > 1.0 && !S.finished) {
          S.finished = true;
          const score = Math.round(S.total * 10) / 10;
          const best = S.scores.reduce((m, x) => Math.max(m, x.pts), 0);
          const quality = Math.min(1, S.scores.filter(x => x.pts).length / THROWS * 0.6 + Math.min(1, S.total / (60 + 45 * cls)) * 0.4);
          onFinish({ score, label: `${score.toFixed(1)} pts`, tb: best, tbLabel: 'longer best throw', quality, detail: S.scores.map(s => s.pts ? `${s.dist.toFixed(1)} m ${s.kind.replace('!', '')}` : 'Miss').join(' · ') });
        }
      } else if (S.phase === 'intro') {
        if (S.t > 1.6) { S.phase = 'ready'; S.t = 0; }
      }
    },

    draw(ctx) {
      const gY = gy(), cam = S.camX, t = game.time, Z = S.zoom;
      drawSky(ctx, W, gY, t, '#8fcbe8', '#fdf0dc', cam);
      skyLife(ctx, gY, t, cam, S.wind);
      if (S.gust && S.gust.t >= 0 && S.gust.t < S.gust.dur) gustLines(ctx, S.gust, gY, t);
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
      const FW = W / Math.min(1, Z) + 60;
      ctx.fillStyle = g; ctx.fillRect(-30, gY - 40, FW, (H - gY) / Math.min(1, Z) + 40);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      for (let x = -((cam) % 120); x < FW; x += 120) ctx.fillRect(x, gY - 40, 60, H);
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
      // the dog's reach: a soft green band on the grass from the dog to how far it can sprint in time
      if (S.phase !== 'done') {
        const rx0 = HOME_X - 40 - cam, rx1 = X0 + S.reachM * M - cam, live = S.phase === 'ready' || S.phase === 'intro';
        const a = live ? 0.5 + 0.1 * Math.sin(t * 3) : 0.22;
        const bg = ctx.createLinearGradient(rx0, 0, rx1, 0); bg.addColorStop(0, `rgba(200,250,170,${a * 0.35})`); bg.addColorStop(1, `rgba(170,245,140,${a})`);
        ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(rx0 - 14, gY - 34); ctx.lineTo(rx1 - 14, gY - 34); ctx.lineTo(rx1 + 14, gY + 30); ctx.lineTo(rx0 + 14, gY + 30); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = live ? '#2f7a45' : 'rgba(47,122,69,0.45)'; ctx.lineWidth = 4; ctx.setLineDash([10, 7]);
        ctx.beginPath(); ctx.moveTo(rx1 - 14, gY - 34); ctx.lineTo(rx1 + 14, gY + 30); ctx.stroke(); ctx.setLineDash([]);
        if (live) {
          // reach flag at the edge
          ctx.fillStyle = PAL.cocoa; ctx.fillRect(rx1 - 16, gY - 92, 3, 58);
          ctx.fillStyle = '#5fae6e'; ctx.beginPath(); ctx.moveTo(rx1 - 13, gY - 92); ctx.lineTo(rx1 + 22, gY - 82); ctx.lineTo(rx1 - 13, gY - 72); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.5; ctx.stroke();
          text(ctx, `${dog.name}'s reach`, rx1 - 14, gY - 104, { size: 13, color: '#2f7a45', stroke: { color: '#fff', width: 4 } });
        }
      }
      // bonus zone: a glowing band on the grass
      if (S.zone) {
        const zx = S.zone.x0 - cam, pulse = 0.5 + 0.5 * Math.sin(t * 4);
        ctx.fillStyle = `rgba(255,217,122,${0.35 + 0.2 * pulse})`; ctx.beginPath();
        ctx.moveTo(zx - 14, gY - 34); ctx.lineTo(zx + S.zone.w - 14, gY - 34); ctx.lineTo(zx + S.zone.w + 14, gY + 30); ctx.lineTo(zx + 14, gY + 30); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#e0a63c'; ctx.lineWidth = 3; ctx.setLineDash([8, 6]); ctx.stroke(); ctx.setLineDash([]);
        text(ctx, 'BONUS x1.4', zx + S.zone.w / 2, gY + 12, { size: 13, color: '#9b6a1c' });
      }
      // aim preview: where this swipe will come down, and whether the dog can get there
      if (S.aim && S.preview) {
        const pv = S.preview, px = pv.x - cam, ok = pv.ok, c = ok ? '#2f7a45' : PAL.coral;
        ctx.save(); ctx.globalAlpha = 0.85;
        ctx.strokeStyle = c; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(px, gY, 26 + Math.sin(t * 8) * 2, 9, 0, 0, 7); ctx.stroke();
        ctx.fillStyle = ok ? 'rgba(95,174,110,0.3)' : 'rgba(239,138,106,0.3)'; ctx.fill();
        ctx.restore();
        text(ctx, `${pv.m.toFixed(0)} m`, px, gY - 26, { size: 18, color: c, stroke: { color: '#fff', width: 5 } });
      }
      // the flight path: dotted arc for the current swipe, or a faint one to the reach flag while waiting
      if (S.phase === 'ready' || S.phase === 'intro') {
        const arc = S.aim && S.preview ? S.preview.arc : S.idleArc, live = !!(S.aim && S.preview);
        if (arc && arc.length > 2) {
          ctx.save(); ctx.lineCap = 'round';
          ctx.setLineDash(live ? [2, 14] : [2, 18]); ctx.lineDashOffset = -t * 30;
          ctx.strokeStyle = live ? (S.preview.ok ? 'rgba(47,122,69,0.75)' : 'rgba(239,138,106,0.8)') : 'rgba(255,255,255,0.7)';
          ctx.lineWidth = live ? 7 : 5; ctx.beginPath(); arc.forEach((p, i) => i ? ctx.lineTo(p.x - cam, p.y) : ctx.moveTo(p.x - cam, p.y)); ctx.stroke();
          ctx.restore();
        }
      }
      // windsock
      windsock(ctx, X0 + 34 * M - cam * 1, gY - 40, S.wind, t);

      // handler
      const throwing = S.phase === 'flight' && S.t < 0.35;
      const aimAng = S.aim ? Math.atan2(S.aim.y1 - S.aim.y0, S.aim.x1 - S.aim.x0) : 0;
      const armA = S.phase === 'deliver' ? -0.6 + Math.sin(t * 10) * 0.25 : S.aim ? (-Math.PI / 2 - 0.6 - Math.min(1, S.aim.len / 300) * 0.9) : throwing ? -Math.PI / 2 + 1.6 * Math.min(1, S.t / 0.2) - 0.6 : 0.25;
      drawPerson(ctx, X0 - cam - 10, gY + 4, { s: 0.95, look: { skin: '#f1c9a5', hair: '#7a4a2b', shirt: PAL.coral }, arm: armA, arm2: 0.3, t, mouth: S.phase === 'caught' || S.phase === 'deliver' ? 'open' : 'smile' });
      if (S.phase === 'deliver') drawDisc(ctx, X0 - cam + 16, gY - 2, 13, 0.1, 0);
      if (S.phase === 'ready' || S.phase === 'intro' || S.aim) drawDisc(ctx, X0 - cam + 14 + (S.aim ? -14 : 0), gY - 82 - (S.aim ? 20 : 0), 15, 0.4, t);

      // dog
      const d = S.dg; let pose = 'stand', expression = 'happy', look = null;
      if (S.phase === 'ready' || S.phase === 'intro') { pose = S.aim ? 'bow' : 'stand'; expression = 'excited'; look = { x: X0 - cam, y: gY - 90 }; }
      if (S.phase === 'flight') {
        pose = curPose();
        expression = 'excited'; look = { x: S.disc.x - cam, y: S.disc.y };
      }
      if (S.phase === 'caught') { pose = d.jumpY > 2 ? 'jump' : 'stand'; expression = 'blissful'; }
      if (S.phase === 'fetch' || S.phase === 'return') { pose = curPose(); expression = S.phase === 'return' && S.scores[S.scores.length - 1]?.pts ? 'blissful' : 'happy'; }
      if (S.phase === 'deliver') { pose = 'sit'; expression = 'excited'; look = { x: X0 - cam - 10, y: gY - 110 }; }
      if (S.phase === 'missed') { pose = S.t < 0.6 ? 'stand' : 'sit'; expression = 'sad'; look = S.disc ? { x: S.disc.x - cam, y: gY } : null; }
      drawDog(ctx, dog, dogOpts({ pose, expression, tailWag: S.phase === 'missed' ? 0.1 : 1, lookAt: look }));
      if (S.phase === 'fetch' && S.disc && !S.disc.caught) drawDisc(ctx, S.disc.x - cam, gY - 4, 14, 0.1, 0);
      if (d.holding) { const mo = mouth(); drawDisc(ctx, mo.x - cam + d.facing * 4, mo.y + 2, 14, 0.9, 0); }

      // floating target ring (drawn as back half / front half around the disc)
      if (S.ring) ring(ctx, S.ring.x - cam, S.ring.y, S.ring.r, t, S.ring.hit, 'back', gY - 30 - S.ring.y);
      // disc in flight
      if (S.disc && !S.disc.caught) {
        const dc = S.disc;
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineCap = 'round';
        dc.trail.forEach((p, i) => { if (i === 0) return; const q = dc.trail[i - 1]; ctx.lineWidth = i * 0.6; ctx.beginPath(); ctx.moveTo(q.x - cam, q.y); ctx.lineTo(p.x - cam, p.y); ctx.stroke(); });
        // ground shadow
        ctx.fillStyle = 'rgba(40,60,30,0.22)'; ctx.beginPath(); ctx.ellipse(dc.x - cam, gY + 4, 14, 4, 0, 0, 7); ctx.fill();
        drawDisc(ctx, dc.x - cam, dc.y, 15, Math.atan2(dc.vy, dc.vx), dc.spin);
      }
      if (S.ring) ring(ctx, S.ring.x - cam, S.ring.y, S.ring.r, t, S.ring.hit, 'front');
      S.fx.draw(ctx, cam);

      // aim guide
      if (S.aim) {
        const p = Math.min(1, S.aim.len / 300);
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
        if (ok && S.preview) text(ctx, S.preview.ok ? `${dog.name} can get it!` : 'Too far!', 244, gY + 84, { size: 16, align: 'left', color: S.preview.ok ? '#2f7a45' : PAL.coral, stroke: { color: '#fff', width: 4 } });
        void aimAng;
      }
      ctx.restore();
      if ((S.dg.x - cam) * Z < 10 && S.phase === 'flight') { // dog is sprinting in from off-screen
        const ay = gY - 40, k = Math.sin(t * 10) * 4;
        panel(ctx, 8 + k, ay - 24, 118, 48, { fill: '#fff', r: 24, shadow: false });
        text(ctx, `${dog.name} ›`, 67 + k, ay + 1, { size: 17, color: PAL.terracotta, maxWidth: 104 });
      }
      foreground(ctx, cam * Z * 1.2, gY, t);
      scorecards(ctx, t);

      // HUD
      hud(ctx);
      if (S.phase === 'ready' && !S.aim) hint(ctx, S.throwN === 0 ? `Swipe up & right. ${dog.name} can reach ~${S.reachM} m` : `${dog.name} can reach ~${S.reachM} m. Longer = more points!`, t);
      if (S.phase === 'return' || S.phase === 'fetch') hint(ctx, S.hurry ? `${dog.name} is hurrying back!` : `${dog.name} brings the disc back · tap to hurry`, t);
      if (S.phase === 'flight' && S.tapHintT > 0 && S.dg.leaps === 0) {
        const a = 0.6 + 0.4 * Math.sin(t * 14);
        ctx.save(); ctx.globalAlpha = a;
        text(ctx, 'TAP to leap!', W / 2, Math.min(H * 0.3, gy() - 380), { size: 40, color: PAL.coral, stroke: { color: '#fff', width: 8 } });
        ctx.restore();
      }
      if (S.phase === 'intro') banner(ctx, `Throw 1 of ${THROWS}`, 'Ready, set, fling!');
      if (S.phase === 'done') banner(ctx, `${S.total.toFixed(1)} points!`, 'Off to the judges...');
      if (S.phase === 'ready' && S.throwN > 0 && S.t < 1.1) banner(ctx, `Throw ${S.throwN + 1} of ${THROWS}`, windLabel());
      // one message slot under the HUD: the catch result stays up until the next throw
      if (S.result && S.phase !== 'done') resultCard(ctx, S.result);
      else if (S.msg && S.msgT < 1.6) {
        const k = Math.min(1, S.msgT * 6);
        ctx.save(); ctx.translate(W / 2, 140); ctx.scale(0.8 + 0.2 * k, 0.8 + 0.2 * k);
        panel(ctx, -150, -22, 300, 44, { fill: '#fff', r: 22, shadow: false, border: S.msg.color });
        text(ctx, S.msg.m, 0, 1, { size: 21, color: S.msg.color, maxWidth: 280 });
        ctx.restore();
      }
    },

    onDown(p) {
      if (S.phase === 'ready') S.aim = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, len: 0 };
      else if (S.phase === 'flight') leap();
      else if (S.phase === 'fetch' || S.phase === 'return') S.hurry = true;
    },
    onMove(p) {
      if (!S.aim) return;
      S.aim.x1 = p.x; S.aim.y1 = p.y; S.aim.len = Math.hypot(p.x - S.aim.x0, p.y - S.aim.y0);
      const dx = p.x - S.aim.x0, dy = p.y - S.aim.y0;
      S.preview = S.aim.len >= 40 && dx >= 4 && dy <= -4 ? simThrow(strengthOf(S.aim.len), angleOf(dx, dy)) : null;
      if (S.preview) S.preview.arc = arcPoints(strengthOf(S.aim.len), angleOf(dx, dy));
    },
    onUp(p) {
      if (!S.aim) return;
      const a = S.aim; a.x1 = p.x; a.y1 = p.y; S.aim = null;
      launch(a.x1 - a.x0, a.y1 - a.y0);
    },
    state: S,
    // test hooks: start a fresh throw; ability numbers; landing of a disc state
    _reset: () => resetThrow(), _dbg: () => ({ maxJump, reach, dogSpeed, mouthDX: S.mouthDX, mouthH: S.mouthH }), _mouth: () => mouth(), _leap: () => leap(),
  };

  // Wind in words (no numbers): strength band + direction. The HUD shows it as a windsock + arrows.
  const windLevel = () => { const a = Math.abs(S.wind); return a < 0.15 ? 0 : a < 1 ? 1 : a < 2 ? 2 : 3; };
  function windLabel() {
    const l = windLevel(); if (!l) return 'Calm air';
    return `${['', 'Light', 'Steady', 'Strong'][l]} ${S.wind > 0 ? 'tailwind' : 'headwind'}`;
  }
  // HUD wind badge: a little windsock that fills and points with the wind, plus 1-3 chevrons.
  function windBadge(ctx, x, y, t) {
    const l = windLevel(), dir = S.wind >= 0 ? 1 : -1;
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(0, -14); ctx.stroke();
    ctx.translate(0, -12); ctx.scale(dir, 1); ctx.rotate((1 - l / 3) * 1.25 + Math.sin(t * (3 + l * 2)) * 0.07 * (l ? 1 : 0.3));
    for (let i = 0; i < 4; i++) {
      const w0 = 7 - i * 1.1, w1 = 7 - (i + 1) * 1.1;
      ctx.fillStyle = i % 2 ? '#fff' : PAL.coral; ctx.beginPath();
      ctx.moveTo(i * 9, -w0); ctx.lineTo(i * 9 + 9, -w1); ctx.lineTo(i * 9 + 9, w1); ctx.lineTo(i * 9, w0); ctx.closePath(); ctx.fill();
      ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.restore();
    // chevrons: how strong, pointing downfield (tailwind) or back at you (headwind)
    const cx = x + 52;
    if (!l) text(ctx, 'Calm', cx + 4, y - 2, { size: 14, color: PAL.cocoa, align: 'left' });
    for (let i = 0; i < l; i++) {
      const px = cx + i * 13 + ((t * 18 * dir) % 13 + 13) % 13 * 0.35;
      ctx.save(); ctx.translate(px, y - 2); ctx.scale(dir, 1);
      ctx.strokeStyle = S.wind > 0 ? '#3f7fa6' : PAL.coral; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-4, -7); ctx.lineTo(3, 0); ctx.lineTo(-4, 7); ctx.stroke(); ctx.restore();
    }
  }

  function hud(ctx) {
    panel(ctx, 14, 14, W - 28, 92, { fill: PAL.cream, r: 22 });
    ctx.font = DISPLAY_FONT(26); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(practice ? 'Practice' : `${C.name}`, 34, 42);
    text(ctx, practice ? `${C.classes[cls]} field` : C.classes[cls], 34, 76, { size: 17, color: PAL.cocoa, align: 'left' });
    // throws
    for (let i = 0; i < THROWS; i++) {
      const s = S.scores[i]; const x = 268 + i * 34;
      ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa;
      ctx.fillStyle = s ? (s.pts ? PAL.sage : '#e2c9b8') : (i === S.throwN ? PAL.butter : '#f2e6da');
      ctx.beginPath(); ctx.arc(x, 44, 13, 0, 7); ctx.fill(); ctx.stroke();
      if (s) text(ctx, s.pts ? '✓' : '×', x, 45, { size: 16 });
    }
    windBadge(ctx, 236, 82, game.time);
    if (windLevel()) text(ctx, S.wind > 0 ? 'Tailwind' : 'Headwind', 334, 80, { size: 14, color: PAL.cocoa, align: 'left', maxWidth: W - 128 - 334 });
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
  function resultCard(ctx, r) {
    const y = 118;
    panel(ctx, 30, y, W - 60, 62, { fill: 'rgba(255,250,240,0.96)', r: 20, border: r.color });
    ctx.font = DISPLAY_FONT(24); ctx.fillStyle = r.color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(r.title, W / 2, y + 22, W - 90);
    text(ctx, r.sub, W / 2, y + 47, { size: 14, color: PAL.cocoa, maxWidth: W - 90 });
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

// Windmill Hill is famous for kites: a few drift in the sky (their tails show the wind) plus a balloon.
function skyLife(ctx, gY, t, cam, wind) {
  const kites = [['#ef8a6a', 0.18, 0.30], ['#9cc5a1', 0.62, 0.22], ['#c7b6e8', 0.86, 0.42], ['#f2c14e', 0.40, 0.48]];
  kites.forEach(([c, u, v], i) => {
    const span = W + 160, x = ((u * span - cam * 0.08 + Math.sin(t * 0.4 + i) * 18) % span + span) % span - 80, y = 140 + v * (gY - 260) + Math.sin(t * 1.3 + i * 2) * 8;
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 1.1 + i) * 0.15 - 0.1 * Math.sign(wind || 1));
    ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, 20); ctx.lineTo(-60 - i * 10, 260); ctx.stroke();
    ctx.fillStyle = c; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(16, 0); ctx.lineTo(0, 22); ctx.lineTo(-16, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(0, 22); ctx.moveTo(-16, 0); ctx.lineTo(16, 0); ctx.lineWidth = 1.2; ctx.stroke();
    // tail bows
    ctx.strokeStyle = 'rgba(90,61,49,0.5)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, 22);
    for (let k = 1; k <= 4; k++) ctx.lineTo(-Math.sign(wind || 1) * k * 7 + Math.sin(t * 4 + k + i) * 5, 22 + k * 14); ctx.stroke();
    for (let k = 1; k <= 4; k++) { ctx.fillStyle = k % 2 ? '#fff' : c; ctx.beginPath(); ctx.arc(-Math.sign(wind || 1) * k * 7 + Math.sin(t * 4 + k + i) * 5, 22 + k * 14, 3.5, 0, 7); ctx.fill(); }
    ctx.restore();
  });
  // hot-air balloon far away
  const bx = ((W * 0.72 - cam * 0.03 + t * 4) % (W + 120) + W + 120) % (W + 120) - 60, by = 190 + Math.sin(t * 0.6) * 10;
  ctx.save(); ctx.globalAlpha = 0.85;
  ctx.fillStyle = '#f4a7b9'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(bx, by, 26, 30, 0, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.ellipse(bx, by, 9, 30, 0, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(bx - 14, by + 25); ctx.lineTo(bx - 7, by + 44); ctx.moveTo(bx + 14, by + 25); ctx.lineTo(bx + 7, by + 44); ctx.stroke();
  ctx.fillStyle = '#9b6234'; ctx.fillRect(bx - 8, by + 44, 16, 11); ctx.strokeRect(bx - 8, by + 44, 16, 11);
  ctx.restore();
}

function ring(ctx, x, y, r, t, hit, half, pole = 0) {
  ctx.save(); ctx.translate(x, y);
  const a0 = half === 'back' ? Math.PI : 0, a1 = half === 'back' ? Math.PI * 2 : Math.PI;
  if (half === 'back' && pole > r) { // pole planted in the grass (never through the HUD cards)
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, r); ctx.lineTo(0, pole); ctx.stroke();
    ctx.fillStyle = PAL.cocoa; ctx.beginPath(); ctx.ellipse(0, pole, 7, 3, 0, 0, 7); ctx.fill();
  }
  ctx.lineWidth = 9; ctx.strokeStyle = PAL.cocoa; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.45, r, 0, a0 - Math.PI / 2, a1 - Math.PI / 2); ctx.stroke();
  ctx.lineWidth = 5; ctx.strokeStyle = hit ? '#9cf0a8' : (Math.sin(t * 6) > 0 ? '#c7b6e8' : '#f4a7b9'); ctx.stroke();
  if (half === 'front' && !hit) { ctx.globalAlpha = 0.9; text(ctx, '+10', r * 0.45 + 22, -r * 0.7, { size: 14, color: '#7a62a8', stroke: { color: '#fff', width: 4 } }); }
  ctx.restore();
}
function gustLines(ctx, g, gY, t) {
  const a = Math.sin(Math.PI * g.t / g.dur), dir = Math.sign(g.push);
  ctx.save(); ctx.globalAlpha = 0.55 * a; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const y = 160 + (i * 67) % (gY - 200), x = ((i * 131 + t * 900 * dir) % (W + 200) + W + 200) % (W + 200) - 100;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 40 * dir, y - 8, x + 90 * dir, y); ctx.stroke();
  }
  ctx.restore();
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
