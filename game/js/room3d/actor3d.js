// Actor3D: a dog that lives on the 3D room floor (metres). It owns a Dog3D (dog3d.js contract) inside a
// holder group, and runs a small TASK queue, so home brains stay simple.
//
//   const a = new Actor3D(dog, { x, z, heading, brain, now, parent });   parent: group for loose carried toys
//   each frame: a.update(dt, world)   world: { now, actors, finger:{x,z}|null, camPos: Vector3, ... }
//   a.plan([...]) a.queue(...) a.hold(pose, opts) a.release() a.hop(px) a.squashImpulse(v) a.emote(kind, s) a.look(vec3, s)
//   a.interrupt(pose, opts)   holds a pose like hold(), but what the dog was doing goes on when that task ends (a new plan drops it)
//   a.head(out) a.mouth(out) (world)  a.headScreen() (logical px)  a.pick(p) -> { point, region } | null
// Tasks:
//   { type:'goto', x, z, run, stop = 0.06, speedMul, face }           face: angle | {x,z} | 'camera' (on arrival)
//   { type:'follow', target: () => ({x,z}) | null, dur, run, stop }
//   { type:'pose', pose, dur, expression, tailWag, lookAt, face, wiggle, onTick(a,dt,task) }
//   { type:'do', fn(a) }      every task: tag, onStart, onEnd, until(a), ignoreFinger, toy: true = goes on with the toy in its mouth
// lookAt: Vector3 | {x,y,z} | (a) => ... | 'camera'
import { THREE, gfx } from '../gfx/gfx.js';
const SCRIPTED = new Set(['groom', 'bath', 'held', 'tug', 'near', 'trick', 'fetch']);
import { createDog3D } from '../dog3d/dog3d.js';
import { moodOf, stageOf } from '../state.js';
import { PAL, icon } from '../ui.js';
import { drawBowl } from '../room.js';
import { ROOM, standSpot, wayRound, noseOut } from './layout.js';
import { toyMesh } from './props.js';
import { ITEMS } from '../data/items.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const ONESHOT = new Set(['roll', 'spin', 'jump', 'shakeoff', 'scratch']);
// What a walk may touch on purpose: the bed for a nap, its hidey place for a dog that hides.
// Between two tasks it still lies where the last one put it, so that one's answer holds.
export function solidSkip(a) { const t = a.cur; if (t) a.memo.solidSkip = t.tag === 'nap' ? NAP_SKIP : t.tag === 'hide' ? HIDE_SKIP[t.under] : null; return a.memo.solidSkip || null; }
const NAP_SKIP = ['bed'], HIDE_SKIP = { table: ['table'], plant: ['plant'], basket: ['basket'] };
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

const GRIP = { ball: 'ball', galaxyball: 'ball', disc: 'disc', rope: 'stick', driftwood: 'stick', ring: 'ring' };
function gripKind(id) { const it = ITEMS[id] || {}; return GRIP[it.art || id] || GRIP[id] || 'plush'; }

// What a thought bubble shows.
function drawBubbleIcon(ctx, kind, t = 0) {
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

export class Actor3D {
  constructor(dog, { x = 0, z = 0, heading = 0, brain, now = Date.now(), parent = null } = {}) {
    this.dog = dog; this.d3 = createDog3D(dog, { now });
    this.holder = new THREE.Group(); this.holder.rotation.order = 'YXZ'; this.holder.add(this.d3.root);
    this.holder.name = 'dog_' + dog.id;
    this.parent = parent;
    this.x = x; this.z = z; this.heading = heading; this.y = 0; this.vy = 0; this.base = 0; this.baseT = 0;
    this.brain = brain || (() => null);
    this.pose = 'stand'; this.expression = 'happy'; this.tailWag = 0.5; this.lookAt = null;
    this.t = Math.random() * 10; this.tasks = []; this.cur = null; this.paused = null; this.memo = {};
    this.sq = 0; this.vsq = 0; this.wiggle = 0; this.lean = 0; this.leanT = 0;
    this.bubble = null; this.idleFor = 0; this.moving = false; this.speed = 0; this.turnRate = 0;
    this.lookOverride = null; this.lookOverrideT = 0;
    this.carry = null; this.carryMesh = null; this.carryLoose = false;
    this._act = null; this._expr = null; this._wag = -1; this._dirty = -1; this.lastLook = null;
    this.noFloorClamp = false; this.swerve = 0; this.swerveT = 0; this._y1 = 0; this._y2 = 0; this.turnV = 0; this.coast = 0; this.upright = false; this.stuck = 0; this.yielding = false; this._px = x; this._pz = z;
    this.sync(0);
  }
  get h() { return this.d3.height || 0.3; }
  get len() { return this.d3.length || this.h * 1.4; }
  get rad() { return Math.max(0.1, this.len * 0.42); }
  get walkSpeed() { return 0.3 + 0.55 * this.h; }
  get topSpeed() { return 5.2 * this.h; } // any faster and the shortest legs (corgi and pug puppies) step in a blur
  stage(now) { return stageOf(this.dog, now).id; }

  // ---------------------------------------------------------- task API (same shape as DogActor)
  // (the step that would have put its toy down goes with the old plan, so a new plan without the toy puts it down here)
  plan(tasks) { if (this.paused) { this._end(); this._resume(); } this._end(); if (this.carry && !tasks.some(t => t.toy)) this.setCarry(null); this.tasks = [...tasks]; this.cur = null; return this; }
  queue(...tasks) { this.tasks.push(...tasks); return this; }
  busy() { return !!this.cur || this.tasks.length > 0; }
  isDoing(tag) { const p = this.paused, on = (c, q) => !!(c && c.tag === tag) || q.some(t => t.tag === tag); return on(this.cur, this.tasks) || !!p && on(p.cur, p.tasks); }
  hold(pose = 'stand', opts = {}) { const t = { type: 'pose', pose, dur: Infinity, ...opts }; this.plan([t]); this._start(t); this.cur = t; this.tasks.shift(); return t; }
  release() { this.plan([]); }
  interrupt(pose, opts = {}) {
    const t = { type: 'pose', pose, dur: Infinity, ...opts };
    if (this.paused) this._end(); else this.paused = { cur: this.cur, tasks: this.tasks };
    this.tasks = []; this.cur = t; this._onResume = t.onResume; this._start(t); return t;
  }
  _resume() { const p = this.paused; this.paused = null; this.cur = p.cur; this.tasks = p.tasks; }
  _goOn() { const f = this._onResume; this._onResume = null; this._resume(); if (f) f(this); }
  hop(px = 100) { if (this.y <= 0.001) { const hm = px * 0.0011 * clamp(this.h / 0.35, 0.6, 1.3); this.vy = Math.sqrt(2 * 9.8 * hm); } }
  squashImpulse(v = 0.3) { this.vsq += v * 12; }
  emote(kind, dur = 2.2) { this.bubble = { kind, t: 0, dur }; }
  look(p, secs = 1.2) { this.lookOverride = p; this.lookOverrideT = secs; }
  _start(t) { t.age = 0; if (t.onStart) t.onStart(this, t); if (t.type === 'pose' && ONESHOT.has(t.pose)) this._act = null; }
  _end() { const c = this.cur; this.cur = null; if (c && c.onEnd) c.onEnd(this, c); }

  faceAngle(f, world) {
    if (f == null) return null;
    if (typeof f === 'number') return f;
    if (f === 'camera') { const c = world && world.camPos; return c ? Math.atan2(c.x - this.x, c.z - this.z) : null; }
    if (typeof f === 'function') return this.faceAngle(f(this), world);
    return Math.atan2(f.x - this.x, f.z - this.z);
  }
  resolveLook(l, world) {
    if (!l) return null;
    if (typeof l === 'function') l = l(this);
    if (!l) return null;
    if (l === 'camera') return world && world.camPos ? _v2.copy(world.camPos) : null;
    if (l.isVector3) return l;
    return _v2.set(l.x, l.y ?? this.h, l.z);
  }

  // ---------------------------------------------------------- per frame
  update(dt, world = {}) {
    this.t += dt;
    const now = world.now || Date.now();
    this.vsq += (-140 * this.sq - 20 * this.vsq) * dt; this.sq += this.vsq * dt; // near-critically damped: one soft squash, no wobble
    if (this.y > 0 || this.vy > 0) { this.vy -= 9.8 * dt; this.y += this.vy * dt; if (this.y <= 0) { this.y = 0; this.vy = 0; this.squashImpulse(0.3); } }
    this.base += (this.baseT - this.base) * Math.min(1, dt * 8);
    this.wiggle *= Math.exp(-2.5 * dt);
    this.lean += (this.leanT - this.lean) * Math.min(1, dt * 8); this.leanT *= Math.exp(-2.5 * dt);
    if (this.bubble) { this.bubble.t += dt; if (this.bubble.t > this.bubble.dur) this.bubble = null; }
    if (this.lookOverrideT > 0) { this.lookOverrideT -= dt; if (this.lookOverrideT <= 0) this.lookOverride = null; }

    if (!this.cur) {
      if (this.paused && !this.tasks.length) this._goOn();
      if (!this.cur && !this.tasks.length) { const more = this.brain(this, world); if (more && more.length) this.tasks.push(...more); }
      if (!this.cur && this.tasks.length) { this.cur = this.tasks.shift(); this._start(this.cur); }
    }
    this.moving = false; this._turned = false; this.upright = false;
    const mood = moodOf(this.dog), n = this.dog.needs;
    let expression = n.energy < 22 ? 'sleepy' : mood < 32 ? 'sad' : mood > 70 ? 'happy' : 'neutral';
    let tailWag = clamp(mood / 100, 0.05, 1) * (mood < 32 ? 0.3 : 1);
    this.droop = mood < 32;
    let pose = 'stand', lookAt = null, faceT = null;
    const t = this.cur, h0 = this.heading;
    if (t) {
      t.age += dt;
      if ((t.type === 'goto' || t.type === 'follow') && this.d3.tipped) { t.age -= dt; this.speed = this.coast = 0; if (t.expression) expression = t.expression; } // on its back or side: up on its feet first, it never slides along like that
      else if (t.type === 'goto' || t.type === 'follow') {
        let tx = t.x, tz = t.z;
        if (t.type === 'follow') { const p = t.target && t.target(this); if (p) { tx = p.x; tz = p.z; } else t.done = true; }
        if (!t.free) { const w = ROOM.walk; tx = clamp(tx, w.x0 - 0.15, w.x1 + 0.15); tz = clamp(tz, w.z0 - 0.15, w.z1 + 0.15); }
        const opts = { skip: solidSkip(this), extra: world.extra };
        if (t.type === 'goto' && !t.free && !t.noAvoid) { // a spot this body fits in (picked once; asked again if the walk is retargeted)
          if (!t.fit || t.fit.fx !== t.x || t.fit.fz !== t.z) {
            // and not where another dog stands or is heading
            const taken = (world.actors || []).filter(o => o !== this).map(o => ({ k: 'dog', x: o.cur && o.cur.fit ? o.cur.fit.x : o.x, z: o.cur && o.cur.fit ? o.cur.fit.z : o.z, r: o.rad }));
            t.fit = { fx: t.x, fz: t.z, ...standSpot(tx, tz, this.len, { skip: opts.skip, extra: taken.concat(world.extra || []) }) };
          }
          tx = t.fit.x; tz = t.fit.z;
        }
        const d = Math.hypot(tx - this.x, tz - this.z);
        const way = t.free ? { x: tx, z: tz } : wayRound(this.x, this.z, tx, tz, this.len, t.way ??= {}, opts);
        const dx = way.x - this.x, dz = way.z - this.z, dw = Math.hypot(dx, dz) || 1e-4;
        const run = typeof t.run === 'function' ? t.run(this) : t.run;
        const sp = Math.min(this.topSpeed, this.walkSpeed * (run ? 2.6 : 1) * (t.speedMul || 1)) * (n.energy < 15 ? 0.7 : 1) * (mood < 30 ? 0.65 : 1);
        const stop = typeof t.stop === 'function' ? t.stop(this) : (t.stop ?? 0.06);
        if (d > stop) {
          this.swerve += ((d > 0.25 ? this.swerveT : 0) - this.swerve) * Math.min(1, dt * 6); // bending round another dog (home.js steer)
          const want = Math.atan2(dx, dz) + this.swerve, diff = wrap(want - this.heading);
          this._turn(diff, run ? 6 : 4.5, dt);
          // it goes where it is facing: turning round first, then curving in, instead of sliding sideways
          const left = wrap(want - this.heading), align = d < 0.12 ? Math.max(0.3, Math.cos(left)) : Math.max(0, Math.cos(left)) ** 2;
          const dir = d < 0.12 ? want : this.heading + clamp(left, -0.2, 0.2);
          const was = this.speed; this.speed = Math.min(sp, this.speed + sp * 3 * dt, Math.max(0.15, d * 3));
          if (this.yielding) this.speed = Math.max(this.speed - sp * 6 * dt, sp * 0.1);
          if (!t.free) { // about to run its nose into a wall or the furniture: brake first
            const deep = this.noseIn(this.heading, was * 0.25);
            if (deep > this.noseIn(this.heading)) this.speed = Math.min(this.speed, Math.max(was - sp * 8 * dt, sp * Math.max(0.25, 1 / (1 + deep * 12))));
          }
          const step = Math.min(dw, this.speed * align * dt);
          this.x += Math.sin(dir) * step; this.z += Math.cos(dir) * step;
          this.moving = true;
          // blocked (usually by another dog): it squeezes past (home.js steer), and a dog that was only strolling thinks of something else
          this.stuck = Math.max(0, this.stuck + (!this.yielding && Math.hypot(this.x - this._px, this.z - this._pz) < sp * dt * 0.25 && Math.abs(left) < 1 ? dt : -dt * 2)); this._px = this.x; this._pz = this.z;
          if (this.stuck > 1 && !t.noAvoid && (!t.tag || t.tag === 'play' || t.tag === 'park')) t.done = true;
          if (t.type === 'goto' && t.age > (t.giveUp ??= Math.max(12, d / sp * 1.8 + 4))) t.done = true; // stuck: long enough for a slow puppy to cross the whole room
        } else {
          this.speed = 0; this.stuck = 0;
          if (t.type === 'goto') t.done = true;
          else pose = t.waitPose || 'stand';
          if (t.face != null) faceT = this.faceAngle(t.face, world);
          if (t.onReach && !t.reached) { t.reached = true; t.onReach(this, t); }
        }
        if (t.type === 'goto' && t.done && t.face != null) this.memo.faceAfter = this.faceAngle(t.face, world);
        if (t.type === 'follow' && t.dur != null && t.age >= t.dur) t.done = true;
        if (t.expression) expression = t.expression;
        if (t.tailWag != null) tailWag = t.tailWag;
        if (t.lookAt) lookAt = t.lookAt;
      } else if (t.type === 'pose') {
        pose = t.pose || 'stand';
        if (t.expression) expression = t.expression;
        if (t.tailWag != null) tailWag = t.tailWag;
        if (t.lookAt) lookAt = t.lookAt;
        if (t.face != null) faceT = this.faceAngle(t.face, world);
        if (t.wiggle) this.wiggle = Math.max(this.wiggle, t.wiggle);
        if (t.onTick && t.onTick(this, dt, t)) t.done = true;
        if (t.age >= (t.dur ?? 1)) t.done = true;
        this.speed = 0;
      } else if (t.type === 'do') { t.fn && t.fn(this); t.done = true; }
      if (t.until && t.until(this)) t.done = true;
      if (t.done) this._end();
    }
    if (faceT == null && !this.moving && this.memo.faceAfter != null) faceT = this.memo.faceAfter;
    if (this.moving) this.memo.faceAfter = null;
    if (faceT != null && pose !== 'sleep' && !this._turned) {
      const df = wrap(faceT - this.heading); this._turn(df, 5, dt);
      if (Math.abs(df) > 0.7 && (pose === 'sit' || pose === 'lie' || pose === 'bow' || pose === 'belly' && !this.d3.tipped)) this.upright = true; // gets up to turn round, then sits
    }
    if (this.memo.faceAfter != null && Math.abs(wrap(this.memo.faceAfter - this.heading)) < 0.03) this.memo.faceAfter = null;
    if (pose !== 'sleep') {
      if (this.lookOverride) lookAt = this.lookOverride;
      else if (!lookAt && world.finger && !(t && t.ignoreFinger)) lookAt = { x: world.finger.x, y: 0.05, z: world.finger.z };
      if (!lookAt && this.droop && !this.moving) lookAt = { x: this.x + Math.sin(this.heading) * 0.5, y: 0, z: this.z + Math.cos(this.heading) * 0.5 };
      // turn round to face something behind us when standing still
      if (lookAt && !this.moving && faceT == null && (pose === 'stand' || pose === 'sit') && !(t && t.noTurn)) {
        const L = this.resolveLook(lookAt, world);
        if (L) { const fa = Math.atan2(L.x - this.x, L.z - this.z), df = wrap(fa - this.heading); if (Math.abs(df) > 1.5 && Math.hypot(L.x - this.x, L.z - this.z) > this.rad) this._turn(df, 4, dt); }
      }
    } else { expression = 'sleepy'; lookAt = null; tailWag = 0; }
    if (!this._turned) { this.turnV *= Math.exp(-dt * 14); if (pose !== 'sleep' && !(t && SCRIPTED.has(t.tag))) this.heading += this.turnV * dt; }
    // stopping from a walk or a run takes a step or two, it does not freeze mid-stride
    if (this.moving) { this.coast = this.speed; }
    else if (this.coast > 0.02 && dt > 0) {
      this.coast *= Math.exp(-dt / 0.09);
      if (!this.noFloorClamp && pose !== 'sleep' && !(t && SCRIPTED.has(t.tag) && !t.coast)) { this.x += Math.sin(this.heading) * this.coast * dt; this.z += Math.cos(this.heading) * this.coast * dt; } else this.coast = 0;
    } else this.coast = 0;
    this.heading = wrap(this.heading);
    this.turnRate = dt > 0 ? wrap(this.heading - h0) / dt : 0;
    if (pose !== this.pose) { if (['sit', 'lie', 'sleep', 'beg', 'bow', 'belly', 'roll'].includes(pose)) this.squashImpulse(0.15); this.pose = pose; }
    this.expression = expression; this.tailWag = tailWag; this.lookAt = lookAt;
    if (this.cur || this.moving) this.idleFor = 0; else this.idleFor += dt;
    if (!this.noFloorClamp) { const w = ROOM.walk; this.x = clamp(this.x, w.x0 - 0.2, w.x1 + 0.2); this.z = clamp(this.z, w.z0 - 0.2, w.z1 + 0.2); }
    this.sync(dt, world, now);
  }

  // how deep its nose would be in a wall or the furniture, facing `heading` and `ahead` metres further on (head turned as it is now)
  noseIn(heading, ahead = 0) {
    if (this.noFloorClamp || this.isDoing('held')) return 0;
    const H = this.holder, n = this.anchor('nose', _v), nx = n.x - H.position.x, nz = n.z - H.position.z, r = Math.hypot(nx, nz), to = heading + Math.atan2(nx, nz) - H.rotation.y;
    const p = noseOut(this.x + Math.sin(heading) * ahead + Math.sin(to) * r, this.z + Math.cos(heading) * ahead + Math.cos(to) * r, this.len, solidSkip(this));
    return Math.hypot(p.x, p.z);
  }

  // turn by `diff` at up to `max` rad/s, easing into it and out of it, and slower while that swings its head into something solid
  _turn(diff, max, dt) {
    this._turned = true;
    const deep = this.noseIn(this.heading + Math.sign(diff) * Math.min(Math.abs(diff), Math.max(1.2, Math.abs(this.turnV)) * 0.2));
    if (deep > this.noseIn(this.heading)) max = Math.max(1.2, max / (1 + deep * 40));
    const v = Math.sign(diff) * Math.min(max, Math.abs(diff) * 9, Math.sqrt(50 * Math.abs(diff))); this.turnV += clamp((v - this.turnV) * Math.min(1, dt * 18), -32 * dt, 32 * dt); this.heading += this.turnV * dt;
  }

  // push the simulation state into the 3D dog
  sync(dt, world = {}, now) {
    const d3 = this.d3, H = this.holder;
    { const k = dt > 0 ? 1 - Math.exp(-dt / 0.03) : 0; this._y1 += (this.y - this._y1) * k; this._y2 += (this._y1 - this._y2) * k; } // a hop pushes off and lands over a few frames
    H.position.set(this.x, this.base + this._y2, this.z);
    H.rotation.y = this.heading;
    // happy wiggle: a slow, small side-to-side sway (it used to buzz at ~7 Hz and read as vibrating)
    const wig = this.wiggle > 0.01 ? Math.sin(this.t * 2 * Math.PI * 1.6) * Math.min(this.wiggle, 0.25) : 0;
    H.rotation.x = this.lean; H.rotation.z = wig * 0.08;
    const sq = clamp(this.sq, -0.5, 0.5);
    H.scale.set(1 + sq * 0.12, 1 - sq * 0.18, 1 + sq * 0.12);
    if (!dt && dt !== 0) return;
    const act = this.moving || this.upright ? 'stand' : this.pose;
    if (act !== this._act) { this._act = act; d3.setAction(act, { loop: !ONESHOT.has(act) }); }
    d3.setSpeed(this.moving ? (this.stuck < 0.3 ? this.speed : 0) : this.coast); // no running on the spot
    { // no idle fidgets (sitting / lying down by itself) while it is being groomed, bathed, held or played with
      const tg = this.cur && this.cur.tag, idle = !(tg && SCRIPTED.has(tg));
      if (idle !== this._idleOn) { this._idleOn = idle; if (d3.setIdle) d3.setIdle(idle); }
    }
    d3.setTurn && d3.setTurn(this.turnRate);
    if (this.expression !== this._expr) { this._expr = this.expression; d3.setExpression(this.expression); }
    if (Math.abs(this.tailWag - this._wag) > 0.02) { this._wag = this.tailWag; d3.setWag(this.tailWag); }
    const dirty = clamp((72 - this.dog.needs.clean) / 62, 0, 1);
    if (Math.abs(dirty - this._dirty) > 0.01) { this._dirty = dirty; d3.setDirty && d3.setDirty(dirty); }
    d3.setPanting && d3.setPanting(this.moving && this.speed > this.walkSpeed * 1.5 ? 1 : this.expression === 'excited' ? 0.6 : 0);
    const L = this.resolveLook(this.lookAt, world);
    this.lastLook = L ? (this.lastLook || new THREE.Vector3()).copy(L) : null;
    d3.lookAt(this.lastLook);
    if (dt > 0) d3.update(dt, now);
    if (this.carryWrap && this.carryLoose) this.mouth(this.carryWrap.position);
  }

  // ---------------------------------------------------------- carried toys
  // Toys are sized to the dog's mouth (a puppy carries a smaller-looking duck that never hides its face) and held
  // centred on the muzzle. The toy's own mesh is wrapped, so it comes back unscaled when it is dropped.
  setCarry(id, mesh = null) {
    if (this.carryMesh) {
      if (!this.carryLoose) this.d3.holdItem(null);
      const w = this.carryWrap; if (w && w.parent) w.parent.remove(w);
      if (w) w.remove(this.carryMesh);
      if (this.carryOwned) disposeObj(this.carryMesh);
    }
    this.carry = id || null; this.carryMesh = null; this.carryWrap = null; this.carryLoose = false; this.carryOwned = false;
    if (!id) return null;
    const m = mesh || toyMesh(id); this.carryOwned = !mesh;
    const r = m.userData.r || 0.05;
    const w = new THREE.Group(); w.name = 'carry'; w.add(m);
    m.scale.setScalar(1); m.position.set(0, 0, 0);
    // the dog sizes and places the toy between its teeth for its own muzzle (see dog3d holdItem grip)
    this.d3.holdItem(w, { kind: gripKind(id), r });
    if (!w.parent && this.parent) { this.parent.add(w); this.carryLoose = true; this.mouth(w.position); }
    this.carryMesh = m; this.carryWrap = w;
    return m;
  }
  // detach the carried mesh without disposing it (handing it to someone else)
  dropCarry() {
    const m = this.carryMesh, w = this.carryWrap;
    if (m) { if (!this.carryLoose) this.d3.holdItem(null); if (w && w.parent) w.parent.remove(w); if (w) w.remove(m); m.scale.setScalar(1); m.position.set(0, 0, 0); }
    this.carry = null; this.carryMesh = null; this.carryWrap = null; this.carryLoose = false; return m;
  }

  // ---------------------------------------------------------- geometry
  head(out = new THREE.Vector3()) { return this.d3.anchor('head', out); }
  mouth(out = new THREE.Vector3()) { return this.d3.anchor('mouth', out); }
  // horizontal distance from the paws' centre to the mouth (how far ahead of the body the muzzle reaches)
  reach() { this.mouth(_v); const r = Math.hypot(_v.x - this.x, _v.z - this.z); return r > 0.01 && r < 1 ? r : this.len * 0.5; }
  anchor(n, out = new THREE.Vector3()) { return this.d3.anchor(n, out); }
  chest(out = new THREE.Vector3()) { return out.set(this.x + Math.sin(this.heading) * this.len * 0.2, this.base + this.h * 0.75, this.z + Math.cos(this.heading) * this.len * 0.2); }
  headScreen() { this.head(_v); const q = gfx.toLogical(_v); return { x: q.x, y: q.y, behind: q.behind }; }
  pick(p) {
    const hits = gfx.pick(p, this.d3.hitMeshes);
    if (!hits.length) return null;
    const h = hits[0];
    return { point: h.point.clone(), region: this.d3.regionAt(h) || 'body', dist: h.distance, normal: h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : null, hit: h };
  }
  drawBubble(ctx) {
    if (!this.bubble) return;
    const b = this.bubble, k = Math.min(1, b.t * 5, (b.dur - b.t) * 4);
    if (k <= 0) return;
    this.head(_v); _v.y += Math.max(0.12, this.h * 0.55);
    const q = gfx.toLogical(_v); if (q.behind) return;
    ctx.save(); ctx.globalAlpha = k; ctx.translate(q.x + 18, q.y - 20 + Math.sin(b.t * 3) * 3); ctx.scale(0.55 + 0.35 * k, 0.55 + 0.35 * k);
    ctx.fillStyle = 'rgba(59,42,34,0.15)'; ctx.beginPath(); ctx.ellipse(2, 4, 34, 27, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
    ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ctx.moveTo(Math.cos(a) * 24 + 10, Math.sin(a) * 17); ctx.arc(Math.cos(a) * 24, Math.sin(a) * 17, 10, 0, 7); } ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, 30, 22, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(-20, 28, 6, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(-30, 40, 3.5, 0, 7); ctx.fill(); ctx.stroke();
    drawBubbleIcon(ctx, b.kind, b.t);
    ctx.restore();
  }
  // Fade the whole dog (0 = gone .. 1 = solid): used to keep the camera's view of another dog clear and to
  // make sure the camera never ends up looking out from inside a dog.
  setFade(k) {
    k = clamp(k, 0, 1);
    const was = this._fade ?? 1; this._fade = k;
    if (k >= 0.995 && was >= 0.995) return;
    this.holder.visible = k > 0.03;
    const tr = k < 0.995, meshes = this.d3.meshes, body = meshes[0];
    // only the coat material belongs to this dog alone (eyes, highlights and accessories may be shared): fade the
    // coat, and hide the small parts while the dog is mostly transparent
    const mt = body && body.material;
    if (mt) { if (mt.transparent !== tr) { mt.transparent = tr; mt.needsUpdate = true; } mt.opacity = k; }
    const extra = meshes.slice(1); if (this.carryMesh) extra.push(this.carryMesh);
    for (const m of extra) {
      if (k < 0.6) { if (m.visible) { m.visible = false; m.userData.fadeHid = true; } }
      else if (m.userData.fadeHid) { m.visible = true; m.userData.fadeHid = false; }
    }
  }
  get fade() { return this._fade ?? 1; }
  dispose() {
    this.setCarry(null);
    if (this.holder.parent) this.holder.parent.remove(this.holder);
    this.d3.dispose();
  }
}
function disposeObj(o) { o.traverse(c => { if (c.geometry) c.geometry.dispose(); const ms = Array.isArray(c.material) ? c.material : c.material ? [c.material] : []; for (const m of ms) { if (m.map) m.map.dispose(); m.dispose(); } }); }
