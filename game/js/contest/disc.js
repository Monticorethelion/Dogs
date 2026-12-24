// Disc Dash: side-on disc-catching mini-game.
// Swipe up-right to fling (direction = angle, length = power). Wind drifts the disc.
// The dog sprints to where the disc will come down; tap to make it leap for a stylish catch.
// Dog speed, reaction, leap height and catch reach grow with dog.skills.disc (contest runs + practice).
// Class-gated variety: bonus zones (2nd class+), floating target rings (3rd+), wind gusts (4th+).
// Shown in 3D (contest3d/disc3d.js): the 2D bookkeeping below (logical px, ground line gy) is the game; the stage maps
// it onto the field and follows it with a smooth camera. Overlays (arc, labels, trail, particles) use projected points.
import { game } from '../game.js';
import { W, H } from '../config.js';
import { ui, PAL, text, panel, roundRect, font } from '../ui.js';
import { dogBounds, dogAnchors } from '../dog/render.js';
import { createDiscStage } from '../contest3d/disc3d.js';
import { audio } from '../audio.js';
import { CONTESTS } from './data.js';
import { dogAbility, skillMul, skillOf, Particles, drawDisc, makeRng, DISPLAY_FONT } from './common.js';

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

  const groundY = () => Math.round(H * 0.63);   // ground line: less empty sky, room for the field + cards below
  let ground = groundY(); const gy = () => ground;
  // Folding or unfolding the phone moves the ground: everything placed above it goes along.
  function followGround() {
    const dy = groundY() - ground; if (!dy) return;
    ground += dy; S.idleArc = null;
    for (const q of [S.disc, S.ring, ...(S.disc?.trail || []), ...(S.path || []), ...(S.preview?.arc || [])]) if (q) q.y += dy;
  }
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
    S.result = null; S.hurry = false; S.preview = null; S.msg = null; S.idleArc = null; S.path = null; S.landing = null; S.calls = [];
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
  // the 3D stage (built now so the field shows from the first frame; mouth geometry comes from catchGeom above)
  let stage = createDiscStage({ dog, geom: { X0, M, HOME_X, mouthDX: S.mouthDX, mouthH: S.mouthH, maxJump, reach } });
  const clampX = (x, m = 60) => Math.max(m, Math.min(W - m, x));
  const syncStage = (dt) => { if (stage) stage.sync(dt, S, { gy: gy(), now: game.now(), time: game.time }); };
  syncStage(0);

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
    // the known flight (no gusts) for the 3D camera, so it frames where the disc is going, not where it was
    S.landing = landingOf(S.disc); S.path = [];
    { const dc = { ...S.disc, sim: true }; for (let i = 1; i < 900 && !(dc.vy > 0 && dc.y > gy() - 6); i++) { stepDisc(dc, 1 / 60); if (i % 3 === 0) S.path.push({ x: dc.x, y: dc.y, t: i / 60 }); } }
    S.dg.react = reactTime(); S.dg.mode = 'react'; S.preview = null;
    S.handT = 0;
    audio.play('whistle'); audio.play('bark');
  }

  // a floating call-out on a backing pill (reads over the busy crowd), always inside the safe area
  function callout(x, y, str, color, size = 22) { (S.calls ||= []).push({ x, y, str, color, size, t: 0 }); }
  // ...or pinned to a 3D point (projected every frame, so it stays on the dog while the camera moves)
  function calloutW(wp, dy, str, color, size = 22) { (S.calls ||= []).push({ x: 0, y: 0, w: wp, dy, str, color, size, t: 0 }); }
  // particles anchored in the world: spawned around (0, 0) and tagged with their 3D anchor (a point, or a function for a
  // live one), projected each frame in draw
  function fxAt(wp, fn) { if (!wp) return; const n0 = S.fx.list.length; fn(S.fx); for (let i = n0; i < S.fx.list.length; i++) S.fx.list[i].w = wp; }
  // a filled, tapering ribbon along a Catmull-Rom spline (no joints, no zig-zag); head = the disc's screen point
  function trailRibbon(ctx, P, head, r = 0) {
    // (it ends at the disc's trailing edge, never painted over the disc itself)
    P = P.slice(); const pb = P[P.length - 2], hl = Math.hypot(head.x - pb.x, head.y - pb.y) || 1, cut = Math.min(r, hl * 0.9);
    P[P.length - 1] = { x: head.x - (head.x - pb.x) / hl * cut, y: head.y - (head.y - pb.y) / hl * cut };
    const pts = [];
    for (let i = 0; i < P.length - 1; i++) {
      const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
      for (let k = 0; k < 4; k++) {
        const t = k / 4, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        pts.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
      }
    }
    pts.push(P[P.length - 1]);
    const n = pts.length; if (n < 3) return;
    const ribbon = (wMax, fill) => {
      const L = [], R = [];
      for (let i = 0; i < n; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
        let dx = b.x - a.x, dy = b.y - a.y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
        const u = i / (n - 1), w = wMax * Math.pow(u, 0.8) * (u > 0.9 ? 1 - (u - 0.9) * 4 : 1);
        L.push([pts[i].x - dy * w, pts[i].y + dx * w]); R.push([pts[i].x + dy * w, pts[i].y - dx * w]);
      }
      ctx.beginPath(); ctx.moveTo(L[0][0], L[0][1]);
      for (const q of L) ctx.lineTo(q[0], q[1]);
      for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
      ctx.closePath();
      const g = ctx.createLinearGradient(pts[0].x, pts[0].y, pts[n - 1].x, pts[n - 1].y);
      g.addColorStop(0, fill.replace('A', '0')); g.addColorStop(1, fill.replace('A', '0.85'));
      ctx.fillStyle = g; ctx.fill();
    };
    ctx.save(); ribbon(4.5, 'rgba(255,252,240,A)'); ribbon(2, 'rgba(255,96,40,A)'); ctx.restore();
  }
  function drawCallouts(ctx, dt) {
    for (const c of S.calls || []) {
      if (c.w && stage) { const q = stage.px(c.w); c.x = q.x; c.y = q.y - c.dy; }
      const a = Math.min(1, c.t * 6) * Math.min(1, (1.7 - c.t) * 3);
      if (a <= 0) continue;
      ctx.save(); ctx.font = font(c.size, 800);
      const tw = ctx.measureText(c.str).width + 30, ph = c.size + 18;
      const x = Math.max(16 + tw / 2, Math.min(W - 16 - tw / 2, c.x)), y = Math.max(200, Math.min(H - 260, c.y - c.t * 26));
      const k = 0.85 + 0.15 * Math.min(1, c.t * 5);
      ctx.globalAlpha = a; ctx.translate(x, y); ctx.scale(k, k);
      panel(ctx, -tw / 2, -ph / 2, tw, ph, { fill: '#fffaf0', r: ph / 2, shadow: true, border: c.color });
      text(ctx, c.str, 0, 1, { size: c.size, color: c.color });
      ctx.restore();
    }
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
    fxAt(stage.wDogGround(), f => f.dust(0, 0, 6));
  }

  function catchIt(kind, mult) {
    const d = S.dg, dist = Math.max(0, (S.disc.x - X0) / M);
    const inZone = S.zone && d.x >= S.zone.x0 && d.x <= S.zone.x0 + S.zone.w;
    const ringed = S.ring && S.ring.hit;
    // risk pays: a catch near the edge of the dog's reach is worth up to ~x1.5
    const edge = dist / Math.max(4, S.reachM), risk = edge > 0.7 ? Math.round((1 + (Math.min(1.15, edge) - 0.7) * 1.2) * 100) / 100 : 1;
    const pts = Math.round(((CATCH_BASE + dist) * mult * risk * (inZone ? 1.4 : 1) + (ringed ? 10 : 0)) * 10) / 10;
    d.holding = true; S.disc.caught = true;
    S.scores.push({ dist, pts, kind, zone: inZone, ring: ringed, risk }); S.total += pts; ui.announce(`${kind}, ${dist.toFixed(1)} metres, ${pts.toFixed(1)} points`);
    const extras = [`${dist.toFixed(1)} m + ${CATCH_BASE}` + (mult === 1 ? '' : `, clean catch x${mult}`)];
    if (risk > 1) extras.push(`far throw x${risk.toFixed(2)}`);
    if (inZone) extras.push('zone x1.4'); if (ringed) extras.push('ring +10');
    S.result = { title: `${kind} +${pts.toFixed(1)}`, sub: extras.join(' · '), color: PAL.good };
    const above = (dy, str, c, sz) => () => { if (!stage) return; calloutW(stage.wHead(), dy, str, c, sz); };
    if (risk >= 1.2) setTimeout(above(90, 'Edge of reach!', '#c4762b', 24), 150);
    if (inZone) setTimeout(above(130, 'Bonus zone x1.4!', '#c4762b', 26), 250);
    if (ringed) setTimeout(above(170, 'Ring bonus +10', '#7a62a8', 26), 450);
    S.phase = 'caught'; S.t = 0; S.excite = 1;
    // (stars and the points pop ride on the catch spot in the world; the full catch name lives on the result card)
    fxAt(stage.wMouth(), f => f.burst(0, 0, 'star', 14));
    fxAt(stage.wHead, f => f.text(0, -50, `+${pts.toFixed(1)}`, PAL.good, 24));   // (rides above the dog's head)
    audio.play('success'); setTimeout(() => audio.play('coin'), 220);
  }

  function miss() {
    const dist = (S.disc.x - X0) / M;
    S.scores.push({ dist, pts: 0, kind: 'Missed' }); ui.announce('Missed');
    S.phase = 'missed'; S.t = 0; S.disc.landed = true;
    fxAt(stage.wGround(S.disc.x), f => f.dust(0, 0, 8));
    const tooFar = dist > S.reachM + 1.5, wasThere = Math.abs(S.dg.x - S.disc.x) < 70;
    calloutW(stage.wGround(S.disc.x), 70, tooFar ? 'Too far!' : 'So close!', PAL.coral, 22);
    S.result = tooFar ? { title: `${dist.toFixed(0)} m: too far for ${dog.name}`, sub: `Throw inside the green band (~${S.reachM} m). Practice grows it!`, color: PAL.coral }
      : wasThere ? { title: 'Dropped it!', sub: 'Tap to leap just as the disc comes down to the dog', color: PAL.coral }
      : { title: 'Just out of reach', sub: 'Wind and gusts move the disc. Aim a little shorter', color: PAL.coral };
    audio.play('fail');
  }
  // After each throw the dog brings the disc back to the handler.
  function runTo(target, dt, speed) {
    const d = S.dg, diff = target - d.x, want = Math.sign(diff) * Math.min(speed, Math.abs(diff) * 5);
    d.vx += (want - d.vx) * Math.min(1, dt * 6); d.x += d.vx * dt;
    if (Math.abs(d.vx) > 40) { d.facing = Math.sign(d.vx); if (Math.random() < dt * 8) fxAt(stage.wDogGround(), f => f.dust(0, 0, 1)); }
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
      followGround();
      if (!(dt > 0)) return; // (a paused frame changes nothing; also keeps chase() away from 0/0)
      S.t += dt; S.msgT += dt; S.fx.update(dt);
      if (S.calls) { for (const c of S.calls) c.t += dt; S.calls = S.calls.filter(c => c.t < 1.7); } S.excite = Math.max(0, S.excite - dt * 0.4);
      const d = S.dg;
      // jumping
      if (d.jumpT >= 0) {
        d.jumpT += dt; const dur = 0.62; const u = d.jumpT / dur;
        d.jumpY = Math.sin(Math.min(1, u) * Math.PI) * maxJump;
        if (u >= 1) { d.jumpT = -1; d.jumpY = 0; fxAt(stage.wDogGround(), f => f.dust(0, 0, 5)); }
      }
      if (S.phase === 'flight') {
        const dc = S.disc; stepDisc(dc, dt);
        if (S.gust) { if (S.gust.t < 0 && S.t >= S.gust.at) { S.gust.t = 0; flash(S.gust.push > 0 ? 'Gust from behind!' : 'Headwind gust!', '#3f7fa6'); audio.play('whoosh'); } else if (S.gust.t >= 0) S.gust.t += dt; }
        if (S.ring && !S.ring.hit && Math.hypot(dc.x - S.ring.x, dc.y - S.ring.y) < S.ring.r) { S.ring.hit = true; audio.play('sparkle'); fxAt(stage.w(S.ring.x, gy() - S.ring.y), f => f.burst(0, 0, 'star', 12, '#c7b6e8')); }
        dc.trail.push({ x: dc.x, y: dc.y }); if (dc.trail.length > 14) dc.trail.shift();
        // dog
        if (d.mode === 'react') { d.react -= dt; if (d.react <= 0) { d.mode = 'run'; d.facing = 1; } }
        if (d.mode === 'run' || d.mode === 'settle') {
          // aim the mouth (not the body) at the spot where the disc comes down to mouth height
          const target = (dc.vy > 0 && gy() - dc.y < S.mouthH) ? d.x : landingOf(dc).x - S.mouthDX;
          const diff = target - d.x;
          chase(d, target, dt);
          if (Math.abs(d.vx) > 60) { d.facing = Math.sign(d.vx); if (Math.random() < dt * 10) fxAt(stage.wDogGround(), f => f.dust(0, 0, 1)); }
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
          fxAt(stage.wHand(), f => f.burst(0, 0, 'star', 8, PAL.rose)); audio.play('yip');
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
      syncStage(dt);
    },

    draw(ctx) {
      // the field, dog, handler and disc are 3D (gfx canvas underneath): only overlays from here on
      const gY = gy(), t = game.time;
      if (S.gust && S.gust.t >= 0 && S.gust.t < S.gust.dur) gustLines(ctx, S.gust, gY, t);
      const live = S.phase === 'ready' || S.phase === 'intro';
      // the dog's reach: label by the flag at the edge of the green band
      if (live) {
        // (on the grass, on the near side of the lane, at the band's edge)
        const F = stage.field, q = stage.wpx(stage.gx(X0 + S.reachM * M), F.flagH + 0.05, F.laneHW);
        if (!q.behind) {
          // (pinned to the screen edge with an arrow when the flag is out of the close-up frame)
          const off = q.x > W - 20 || q.y < 170;
          const str = off ? `${dog.name}'s reach ${S.reachM} m ›` : `${dog.name}'s reach ${S.reachM} m`; ctx.save(); ctx.font = font(15, 800);
          const tw = ctx.measureText(str).width + 22, x = Math.max(16 + tw / 2, Math.min(W - 16 - tw / 2, q.x)), y = Math.max(170, Math.min(H - 262, q.y - 18));
          panel(ctx, x - tw / 2, y - 14, tw, 28, { fill: 'rgba(241,250,233,0.95)', r: 14, shadow: false, border: PAL.good });
          text(ctx, str, x, y + 1, { size: 15, color: PAL.good }); ctx.restore();
        }
      }
      // bonus zone label on the grass
      if (S.zone && S.phase !== 'done') {
        const q = stage.wpx(stage.gx(S.zone.x0 + S.zone.w / 2), 0.05, 0);
        if (!q.behind && q.y < H - 200) text(ctx, 'BONUS x1.4', q.x, q.y, { size: 14, color: '#9b6a1c', stroke: { color: '#fff6d8', width: 4 } });
      }
      // target ring bonus tag
      if (S.ring && !S.ring.hit && S.phase !== 'done') {
        const q = stage.at(S.ring.x, S.ring.y - S.ring.r * 1.6, gY);
        if (!q.behind) text(ctx, '+10', q.x, q.y, { size: 15, color: '#7a62a8', stroke: { color: '#fff', width: 4 } });
      }
      // the flight path: dotted arc for the current swipe, or a faint one to the reach flag while waiting
      if (live) {
        const arc = S.aim && S.preview ? S.preview.arc : S.idleArc, on = !!(S.aim && S.preview);
        if (arc && arc.length > 2) {
          ctx.save(); ctx.lineCap = 'round';
          ctx.setLineDash(on ? [2, 14] : [2, 18]); ctx.lineDashOffset = -t * 30;
          ctx.strokeStyle = on ? (S.preview.ok ? 'rgba(47,122,69,0.8)' : 'rgba(239,138,106,0.85)') : 'rgba(255,255,255,0.75)';
          ctx.lineWidth = on ? 7 : 5; ctx.beginPath();
          arc.forEach((p, i) => { const q = stage.at(p.x, p.y, gY); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
          ctx.stroke(); ctx.restore();
        }
      }
      // aim preview: how far this swipe goes, on the landing ring
      if (S.aim && S.preview) {
        const pv = S.preview, q = stage.groundPx(pv.x), c = pv.ok ? PAL.good : PAL.coral;
        if (!q.behind) text(ctx, `${pv.m.toFixed(0)} m`, clampX(q.x, 40), q.y - 28, { size: 19, color: c, stroke: { color: '#fff', width: 5 } });
      }
      // disc trail: a short warm ribbon that tapers and fades behind the flying disc (a smooth spline through the samples)
      const tr = stage.st.trail;
      if (tr.length > 2 && S.disc && !S.disc.caught) {
        const P = tr.map(v => stage.px(v)).filter(q => !q.behind);
        const q = stage.discPx(), r = stage.discRpx() + 2;
        if (P.length > 2) trailRibbon(ctx, P, q, r);
        // a thin dark ring just outside the disc: it pops against the crowd as well as the sky
        if (!q.behind) { ctx.save(); ctx.strokeStyle = 'rgba(92,40,24,0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 7); ctx.stroke(); ctx.restore(); }
      }
      // a disc high above the frame: a marker at the top edge of the play area with its height
      if (S.phase === 'flight' && S.disc && !S.disc.caught) {
        const q = stage.discPx();
        if (q.y < 200 || q.x > W - 10) {
          const x = Math.max(40, Math.min(W - 40, q.x)), y = 214, k = Math.sin(t * 10) * 3;
          ctx.save(); ctx.globalAlpha = 0.92;
          panel(ctx, x - 26, y - 22 + k, 52, 44, { fill: '#fff', r: 20, shadow: false, border: PAL.coral });
          drawDisc(ctx, x, y + 6 + k, 13, 0.2, S.disc.spin);
          ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.moveTo(x, y - 18 + k); ctx.lineTo(x - 8, y - 8 + k); ctx.lineTo(x + 8, y - 8 + k); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }
      // a dropped disc gets the same soft halo, so it reads on the grass from afar
      if ((S.phase === 'missed' || S.phase === 'fetch') && S.disc && !S.disc.caught) {
        const q = stage.discPx();
        if (!q.behind) { ctx.save(); ctx.globalAlpha = 0.45 + 0.25 * Math.sin(t * 8); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(q.x, q.y, 22, 11, 0, 0, 7); ctx.stroke(); ctx.restore(); }
      }
      // world-anchored particles: offset by their anchor's projection for this frame's camera
      const fxw = S.fx.list.filter(p => p.w);
      for (const p of fxw) { const q = stage.px(typeof p.w === 'function' ? p.w() : p.w); p._ox = q.x; p._oy = q.y; if (p.k === 'text') p._ox = clampX(q.x + p.x, 80) - p.x; p.x += p._ox; p.y += p._oy; }
      S.fx.draw(ctx, 0);
      for (const p of fxw) { p.x -= p._ox; p.y -= p._oy; }
      drawCallouts(ctx);

      // aim guide: an arrow from the throwing hand, in the swipe's direction, growing with the power
      if (S.aim) {
        const p = Math.min(1, S.aim.len / 300), h = stage.handPx();
        const ang = Math.atan2(S.aim.y1 - S.aim.y0, S.aim.x1 - S.aim.x0);
        ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(ang);
        ctx.setLineDash([10, 10]); ctx.lineDashOffset = -t * 40;
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(60 + 160 * p, 0); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = p > 0.85 ? PAL.coral : PAL.butter; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(72 + 160 * p, 0); ctx.lineTo(52 + 160 * p, -14); ctx.lineTo(52 + 160 * p, 14); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
        const ok = (S.aim.x1 - S.aim.x0) > 4 && (S.aim.y1 - S.aim.y0) < -4;
        // power meter (just above the throw cards)
        const my = H - 236;
        panel(ctx, 30, my, 200, 26, { r: 13, fill: '#fff', shadow: false });
        const pg = ctx.createLinearGradient(30, 0, 230, 0); pg.addColorStop(0, PAL.sage); pg.addColorStop(0.6, PAL.butter); pg.addColorStop(1, PAL.coral);
        ctx.fillStyle = pg; roundRect(ctx, 33, my + 3, Math.max(20, 194 * p), 20, 10); ctx.fill();
        text(ctx, ok ? `Power ${Math.round(p * 100)}%` : 'Aim up-right', 130, my + 14, { size: 16 });
        if (ok && S.preview) text(ctx, S.preview.ok ? `${dog.name} can get it!` : 'Too far!', 244, my + 14, { size: 16, align: 'left', color: S.preview.ok ? PAL.good : PAL.coral, stroke: { color: '#fff', width: 4 } });
      }
      { const q = stage.dogPx();
        if ((q.x < 6 || q.x > W - 6) && S.phase === 'flight') { // dog is sprinting in from off-screen
          const ay = Math.min(H - 260, Math.max(240, q.y - 40)), k = Math.sin(t * 10) * 4, left = q.x < 6;
          panel(ctx, (left ? 8 : W - 126) + k, ay - 24, 118, 48, { fill: '#fff', r: 24, shadow: false });
          text(ctx, left ? `${dog.name} ›` : `‹ ${dog.name}`, (left ? 67 : W - 67) + k, ay + 1, { size: 17, color: PAL.terracotta, maxWidth: 104 });
        } }
      scorecards(ctx, t);

      // HUD
      hud(ctx);
      if (S.phase === 'ready' && !S.aim) hint(ctx, S.throwN === 0 ? `Swipe up & right. ${dog.name} can reach ~${S.reachM} m` : `${dog.name} can reach ~${S.reachM} m. Go long!`, t);
      if (S.phase === 'return' || S.phase === 'fetch') hint(ctx, S.hurry ? `${dog.name} is hurrying back!` : `${dog.name} brings the disc back · tap to hurry`, t);
      if (S.phase === 'flight' && S.tapHintT > 0 && S.dg.leaps === 0) {
        // (low, by the thumb and under the dog; it pulses between two strong looks, never fading out)
        const u = 0.5 + 0.5 * Math.sin(t * 14), on = u > 0.5;
        const y = H - 222, k = 1 + 0.06 * u;
        ctx.save(); ctx.translate(W / 2, y); ctx.scale(k, k);
        panel(ctx, -124, -27, 248, 54, { fill: on ? PAL.coral : '#fffaf0', r: 27, shadow: true, border: on ? '#fffaf0' : PAL.coral });
        text(ctx, 'TAP to leap!', 0, 1, { size: 30, color: on ? '#fff' : PAL.coral, stroke: { color: on ? '#c4583f' : '#fff', width: 5 } });
        ctx.restore();
      }
      { // screen readers and keyboards: one button that throws to the reach flag, leaps, then hurries the dog back
        const fly = S.phase === 'flight', back = S.phase === 'fetch' || S.phase === 'return';
        ui.zone('disc_go', 0, H - 260, W, 200, fly ? 'Leap!' : back ? `Hurry ${dog.name} back` : `Throw the disc to ${dog.name}`, () => {
          if (S.phase === 'ready') { const len = 300 * (S.reachStrength - S_MIN) / (S.powerMax - S_MIN), a = AIM_ANG * Math.PI / 180; launch(Math.max(45, len) * Math.cos(a), -Math.max(45, len) * Math.sin(a)); }
          else if (fly) leap(); else if (back) S.hurry = true;
        });
        if (ui.assist && fly && S.tapHintT > 0 && S.rung !== S.throwN) { S.rung = S.throwN; audio.play('pop'); ui.announce('Leap!'); }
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
    onCancel() { S.aim = null; S.preview = null; },
    state: S,
    // 3D: free the stage (contest.js switches the gfx view afterwards)
    dispose() { if (stage) { stage.dispose(); stage = null; } },
    get stage() { return stage; },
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
    ctx.fillText(practice ? 'Practice' : `${C.name}`, 82, 42);
    text(ctx, practice ? `${C.classes[cls]} field` : C.classes[cls], 82, 76, { size: 16, color: PAL.cocoa, align: 'left', maxWidth: 134 });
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
        text(ctx, s.pts ? `${s.dist.toFixed(1)} m` : 'Miss', x + cw / 2, y + 44, { size: 22, color: s.pts ? PAL.good : PAL.coral });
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
    text(ctx, str, W / 2, y - 1, { size: 21, maxWidth: W - 110 });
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

function gustLines(ctx, g, gY, t) {
  const a = Math.sin(Math.PI * g.t / g.dur), dir = Math.sign(g.push);
  ctx.save(); ctx.globalAlpha = 0.55 * a; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const y = 160 + (i * 67) % (gY - 200), x = ((i * 131 + t * 900 * dir) % (W + 200) + W + 200) % (W + 200) - 100;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 40 * dir, y - 8, x + 90 * dir, y); ctx.stroke();
  }
  ctx.restore();
}
