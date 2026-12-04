// DogActor: a dog that lives and moves on a 2.5D floor. Reusable by any scene (home, walk, park...).
//
//   import { DogActor, wanderBrain } from '../dog/actor.js';
//   const a = new DogActor(dog, { x, y, area: { x0, x1, y0, y1 }, scaleAt: y => 1, brain: wanderBrain });
//   each frame: a.update(dt, world); a.draw(ctx, now)  (sort actors by a.y for depth)
//   world (all optional): { now, actors, finger: {x,y} | null, fx, sfx(name) }
//
// Behaviour is a queue of small TASKS. When the queue is empty, a.brain(a, world) is asked for more.
//   a.plan([...tasks])  replace the queue (interrupts)      a.queue(...tasks)  append
//   a.walkTo(x, y, { run, stop, then })                      a.comeTo(x, y)  run over, sit, look up
//   a.hold(pose, opts) -> task   stay in a pose until a.release(); edit the returned task live
//   a.hop(h)  small jump        a.squashImpulse(v)  squash/stretch      a.emote(kind, secs)  thought bubble
//   a.hit(p, now) -> region     a.bounds(now)   a.mouth(now) -> {x,y}   a.head(now) -> {x,y}
// Task shapes:
//   { type: 'goto', x, y, run, stop = 6, face }                      walk/run to a point
//   { type: 'follow', target: () => ({x,y}) | null, dur, run, stop }  chase a moving target
//   { type: 'pose', pose, dur, expression, tailWag, lookAt, face, wiggle, onTick(a,dt,task) }
//   { type: 'do', fn(a) }                                             run a callback instantly
// Every task may also have onStart(a, task), onEnd(a, task) and until(a) -> true to finish early.
import { drawDog, dogHitTest, dogBounds, dogAnchors } from './render.js';
import { moodOf, stageOf } from '../state.js';
import { PAL, icon } from '../ui.js';
import { drawBowl } from '../room.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const R = (a, b) => a + Math.random() * (b - a);

export class DogActor {
  constructor(dog, { x = 270, y = 600, area, scaleAt, brain, baseScale = 1 } = {}) {
    this.dog = dog; this.x = x; this.y = y; this.z = 0; this.vz = 0; this.lift = 0; // lift: extra height (e.g. standing in a tub)
    this.area = area || { x0: 40, x1: 500, y0: 400, y1: 800 };
    this.scaleAt = scaleAt || (() => 1);
    this.baseScale = baseScale;
    this.brain = brain || wanderBrain;
    this.facing = Math.random() < 0.5 ? 1 : -1;
    this.pose = 'stand'; this.expression = 'happy'; this.tailWag = 0.5; this.lookAt = null;
    this.t = Math.random() * 10;          // personal animation clock
    this.tasks = []; this.cur = null;
    this.sq = 0; this.vsq = 0;            // squash spring
    this.wiggle = 0;                      // shake-off wobble amplitude
    this.lean = 0; this.leanT = 0;        // lean (radians) around the feet, e.g. into a petting hand
    this.bubble = null;                   // { kind, t, dur }
    this.idleFor = 0; this.moving = false; this.speed = 0;
    this.lookOverride = null; this.lookOverrideT = 0;
    this.memo = {};                       // free slot for brains (timers, flags)
    this.zoom = 1;                        // extra close-up scale (a dog brought right up to the camera)
    this.turn = 0;                        // 0 = side view .. 1 = turned to face the camera (closeView)
    this.closeView = 'front';             // view used once fully turned ('front' or 'three4')
    this.petting = null;                  // { x, y, region } while a finger is on the dog (renderer response)
  }
  get scale() { return this.baseScale * this.scaleAt(this.y) * this.zoom; }

  // ---------------------------------------------------------- task API
  plan(tasks) { this._end(); this.tasks = [...tasks]; this.cur = null; return this; }
  queue(...tasks) { this.tasks.push(...tasks); return this; }
  busy() { return !!this.cur || this.tasks.length > 0; }
  isDoing(tag) { return (this.cur && this.cur.tag === tag) || this.tasks.some(t => t.tag === tag); }
  walkTo(x, y, { run = false, stop = 6, then = [] } = {}) { return this.plan([{ type: 'goto', x, y, run, stop }, ...then]); }
  comeTo(x, y, { sitFor = 5, lookAt } = {}) {
    return this.plan([
      { type: 'goto', x, y, run: true, stop: 8, tag: 'come' },
      { type: 'pose', pose: 'sit', dur: sitFor, expression: 'excited', tailWag: 1, lookAt: lookAt || { x, y: y + 400 }, tag: 'come', onStart: a => a.squashImpulse(0.25) },
    ]);
  }
  hold(pose = 'stand', opts = {}) { const t = { type: 'pose', pose, dur: Infinity, ...opts }; this.plan([t]); this._start(t); this.cur = t; this.tasks.shift(); return t; }
  release() { this.plan([]); }
  hop(h = 160) { if (this.z <= 0.5) this.vz = h * 4; }
  squashImpulse(v = 0.3) { this.vsq += v * 12; }
  emote(kind, dur = 2.2) { this.bubble = { kind, t: 0, dur }; }
  look(p, secs = 1.2) { this.lookOverride = p; this.lookOverrideT = secs; }

  _start(t) { t.age = 0; if (t.onStart) t.onStart(this, t); }
  _end() { const c = this.cur; this.cur = null; if (c && c.onEnd) c.onEnd(this, c); }

  // ---------------------------------------------------------- per-frame
  update(dt, world = {}) {
    this.t += dt;
    const now = world.now || Date.now();
    // squash spring + hop
    this.vsq += (-140 * this.sq - 11 * this.vsq) * dt; this.sq += this.vsq * dt;
    if (this.z > 0 || this.vz > 0) { this.vz -= 2600 * dt; this.z += this.vz * dt; if (this.z <= 0) { this.z = 0; this.vz = 0; this.squashImpulse(0.35); } }
    this.wiggle *= Math.exp(-2.5 * dt);
    this.lean += (this.leanT - this.lean) * Math.min(1, dt * 8); this.leanT *= Math.exp(-2.5 * dt);
    if (this.bubble) { this.bubble.t += dt; if (this.bubble.t > this.bubble.dur) this.bubble = null; }
    if (this.lookOverrideT > 0) { this.lookOverrideT -= dt; if (this.lookOverrideT <= 0) this.lookOverride = null; }

    if (!this.cur) {
      if (!this.tasks.length) { const more = this.brain(this, world); if (more && more.length) this.tasks.push(...more); }
      if (this.tasks.length) { this.cur = this.tasks.shift(); this._start(this.cur); }
    }
    this.moving = false;
    const mood = moodOf(this.dog), n = this.dog.needs;
    // defaults derived from needs; tasks override
    let expression = n.energy < 22 ? 'sleepy' : mood < 32 ? 'sad' : mood > 70 ? 'happy' : 'neutral';
    let tailWag = clamp(mood / 100, 0.05, 1) * (mood < 32 ? 0.3 : 1);
    this.droop = mood < 32; // neglected dogs hang their heads (see default lookAt below)
    let pose = 'stand', lookAt = null;
    const t = this.cur;
    if (t) {
      t.age += dt;
      if (t.type === 'goto' || t.type === 'follow') {
        let tx = t.x, ty = t.y;
        if (t.type === 'follow') { const p = t.target && t.target(this); if (p) { tx = p.x; ty = p.y; } else t.done = true; }
        tx = clamp(tx, this.area.x0, this.area.x1); ty = clamp(ty, this.area.y0, this.area.y1);
        const dx = tx - this.x, dy = (ty - this.y) * 1.6, d = Math.hypot(dx, dy);
        const run = typeof t.run === 'function' ? t.run(this) : t.run;
        const sp = (run ? 230 : 82) * this.baseScale * this.scaleAt(this.y) * (t.speedMul || 1) * (this.dog.needs.energy < 15 ? 0.7 : 1) * (mood < 30 ? 0.65 : 1);
        const stop = typeof t.stop === 'function' ? t.stop(this) : (t.stop ?? 6);
        if (d > stop) {
          // ease in from rest, slow down near the target
          this.speed = Math.min(sp, this.speed + sp * 4 * dt, Math.max(40, d * 3));
          const step = Math.min(d, this.speed * dt);
          this.x += dx / d * step; this.y += dy / d * step / 1.6;
          if (Math.abs(dx) > 3) { const nf = Math.sign(dx); if (nf !== this.facing && Math.abs(dx) > 10) { this.facing = nf; this.squashImpulse(0.12); } }
          pose = run && this.speed > 120 * this.baseScale * this.scaleAt(this.y) ? 'run' : 'walk';
          this.moving = true;
          if (t.type === 'goto' && t.age > 9) t.done = true; // never get stuck
        } else {
          this.speed = 0;
          if (t.type === 'goto') t.done = true;
          else pose = t.waitPose || 'stand';
          if (t.face) this.facing = t.face;
          if (t.onReach && !t.reached) { t.reached = true; t.onReach(this, t); }
        }
        if (t.type === 'follow' && t.dur != null && t.age >= t.dur) t.done = true;
        if (t.expression) expression = t.expression;
        if (t.tailWag != null) tailWag = t.tailWag;
        if (t.lookAt) lookAt = typeof t.lookAt === 'function' ? t.lookAt(this) : t.lookAt;
      } else if (t.type === 'pose') {
        pose = t.pose || 'stand';
        if (t.expression) expression = t.expression;
        if (t.tailWag != null) tailWag = t.tailWag;
        if (t.lookAt) lookAt = typeof t.lookAt === 'function' ? t.lookAt(this) : t.lookAt;
        if (t.face) this.facing = t.face;
        if (t.wiggle) this.wiggle = Math.max(this.wiggle, t.wiggle);
        if (t.onTick && t.onTick(this, dt, t)) t.done = true;
        if (t.age >= (t.dur ?? 1)) t.done = true;
        this.speed = 0;
      } else if (t.type === 'do') { t.fn && t.fn(this); t.done = true; }
      if (t.until && t.until(this)) t.done = true;
      if (t.done) { this._end(); }
    }
    // finger / attention overrides head direction (not while sleeping)
    if (pose !== 'sleep') {
      if (this.lookOverride) lookAt = this.lookOverride;
      else if (!lookAt && world.finger && !(t && t.ignoreFinger)) lookAt = world.finger;
      if (!lookAt && this.droop && !this.moving) lookAt = { x: this.x + this.facing * 70, y: this.y + 30 };
      // turn around to face something behind us when standing still
      if (lookAt && !this.moving && (!t || !t.face) && Math.abs(lookAt.x - this.x) > 50 * this.scale && Math.sign(lookAt.x - this.x) !== this.facing
          && (pose === 'stand' || pose === 'sit')) { this.facing = Math.sign(lookAt.x - this.x); this.squashImpulse(0.1); }
    } else { expression = 'sleepy'; lookAt = null; tailWag = 0; }
    if (pose !== this.pose) { if (['sit', 'lie', 'sleep', 'beg', 'bow', 'belly', 'roll'].includes(pose)) this.squashImpulse(0.18); this.pose = pose; }
    this.expression = expression; this.tailWag = tailWag; this.lookAt = lookAt;
    if (this.cur || this.moving) this.idleFor = 0; else this.idleFor += dt;
    this.x = clamp(this.x, this.area.x0 - 30, this.area.x1 + 30);
  }

  // ---------------------------------------------------------- drawing
  opts(now, extra = {}) {
    const n = this.dog.needs;
    return {
      x: this.x, y: this.y - this.z - this.lift, scale: this.scale, facing: this.facing, view: this.turn >= 0.999 ? this.closeView : 'side', pose: this.pose, t: this.t,
      expression: this.expression, tailWag: this.tailWag, lookAt: this.lookAt, ...(this.turn > 0.001 && this.turn < 0.999 ? { turn: this.turn } : null),
      ...(this.petting ? { petting: this.petting } : null),
      dirty: clamp((72 - n.clean) / 62, 0, 1), now, ...extra,
    };
  }
  draw(ctx, now, extra = {}) {
    const o = this.opts(now, extra);
    const sx = 1 + this.sq * 0.6, sy = 1 - this.sq;
    const wig = this.wiggle > 0.01 ? Math.sin(this.t * 42) * this.wiggle : 0;
    ctx.save();
    // ground shadow stays on the floor while hopping
    if (this.z > 1) {
      const b = dogBounds(this.dog, o);
      ctx.fillStyle = `rgba(59,42,34,${0.16 * Math.max(0.3, 1 - this.z / 200)})`;
      ctx.beginPath(); ctx.ellipse(o.x, this.y, b.w * 0.35 * Math.max(0.5, 1 - this.z / 300), 8, 0, 0, 7); ctx.fill();
    }
    const tx = o.x + wig * 6 * o.scale, ty = o.y;
    ctx.translate(tx, ty);
    ctx.rotate(wig * 0.12 + this.lean);
    ctx.scale(sx, sy);
    // drawn at the origin under a transform: lookAt must be in the same local space
    const lookAt = o.lookAt ? { x: o.lookAt.x - tx, y: o.lookAt.y - ty } : null;
    const petting = o.petting ? { ...o.petting, x: o.petting.x - tx, y: o.petting.y - ty } : undefined;
    drawDog(ctx, this.dog, { ...o, x: 0, y: 0, lookAt, petting, shadow: o.shadow ?? !(this.z > 1 || this.lift > 0) });
    ctx.restore();
  }
  drawBubble(ctx, now) {
    if (!this.bubble) return;
    const b = this.bubble, k = Math.min(1, b.t * 5, (b.dur - b.t) * 4);
    if (k <= 0) return;
    const h = this.head(now);
    const bx = h.x + this.facing * 26, by = h.y - 44 * this.scale - 10;
    ctx.save(); ctx.globalAlpha = k; ctx.translate(bx, by + Math.sin(b.t * 3) * 3); ctx.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k);
    // cloud bubble with two trailing puffs
    ctx.fillStyle = 'rgba(59,42,34,0.15)'; ctx.beginPath(); ctx.ellipse(2, 4, 34, 27, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
    ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ctx.moveTo(Math.cos(a) * 24 + 10, Math.sin(a) * 17); ctx.arc(Math.cos(a) * 24, Math.sin(a) * 17, 10, 0, 7); } ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, 30, 22, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(-this.facing * 20, 28, 6, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(-this.facing * 30, 40, 3.5, 0, 7); ctx.fill(); ctx.stroke();
    drawBubbleIcon(ctx, b.kind, b.t);
    ctx.restore();
  }

  // ---------------------------------------------------------- geometry helpers
  bounds(now) { return dogBounds(this.dog, this.opts(now)); }
  hit(p, now) { return dogHitTest(this.dog, this.opts(now), p); }
  anchors(now) { return dogAnchors(this.dog, this.opts(now)); }
  head(now) { const h = this.anchors(now).head; return { x: h.x, y: h.y }; }
  mouth(now) { const m = this.anchors(now).mouth; return { x: m.x, y: m.y }; }
  stage(now) { return stageOf(this.dog, now).id; }
}

export function drawBubbleIcon(ctx, kind, t = 0) {
  switch (kind) {
    case 'food': ctx.save(); ctx.scale(0.62, 0.62); drawBowl(ctx, 0, 14, 'food', 0.9); ctx.restore(); break;
    case 'water': icon(ctx, 'drop', 0, 0, 26); break;
    case 'sleep': ctx.font = '900 20px sans-serif'; ctx.fillStyle = '#7a8fc9'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('z', -8, 5); ctx.fillText('Z', 8, -4); break;
    case 'ball': icon(ctx, 'ball', 0, 0, 26); break;
    case 'bath': icon(ctx, 'sparkle', -6, -2, 18, '#8fd0f2'); icon(ctx, 'sparkle', 8, 4, 12, '#8fd0f2'); break;
    case 'heart': icon(ctx, 'heart', 0, 2 + Math.sin(t * 8) * 1, 28, PAL.coral); break;
    case 'bone': icon(ctx, 'bone', 0, 0, 26, '#f3dcc0'); ctx.strokeStyle = PAL.cocoa; break;
    case 'note': ctx.fillStyle = PAL.cocoa; ctx.font = '900 24px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('♪', 0, 1); break;
    case '!': case '?': ctx.fillStyle = kind === '!' ? PAL.coral : PAL.cocoa; ctx.font = '900 28px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(kind, 0, 2); break;
    case 'angry': ctx.strokeStyle = '#d84a3a'; ctx.lineWidth = 3; for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(3, 3); ctx.quadraticCurveTo(4, 10, 10, 5); ctx.stroke(); } break;
    default: icon(ctx, kind, 0, 0, 24);
  }
}

// ---------------------------------------------------------------- default brain: potter about
export function wanderBrain(a, world) {
  if (a.idleFor < 0.6) return null;
  const ar = a.area, r = Math.random();
  if (r < 0.45) return [{ type: 'goto', x: R(ar.x0, ar.x1), y: R(ar.y0, ar.y1) }, { type: 'pose', pose: 'stand', dur: R(0.8, 2) }];
  if (r < 0.7) return [{ type: 'pose', pose: 'sit', dur: R(2, 4) }];
  if (r < 0.85) return [{ type: 'pose', pose: 'stand', dur: R(1, 2), lookAt: { x: a.x + a.facing * 90, y: a.y + 6 } }];
  return [{ type: 'pose', pose: 'lie', dur: R(3, 6) }];
}
