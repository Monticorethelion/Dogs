// Care interactions in the 3D home: pouring food/water into the bowls, hand-feeding treats, brushing
// and bathing. Everything happens on the real 3D dog, up close: the camera flies in, the brush and sponge
// follow your finger over the fur (picked on the dog's body), progress is coverage of the coat.
// env (from scenes/home.js): { scene, camera, fx, sfx, toast, save, now(), time(), home(), world(), active(),
//   use(id) (one item out of the larder), focus({ target, dist, pitch, yaw }, s), camYaw(), rayPoint(p, dist), planePoint(p, y), bottom() }
// Each factory returns a controller with update(dt), optional pdown/pmove/pup, draw2d(ctx) and dispose().
import { THREE, gfx } from '../gfx/gfx.js';
import { W } from '../config.js';
import { clamp, useItem } from '../state.js';
import { ITEMS } from '../data/items.js';
import { coatOf } from '../dog/proportions.js';
import { ROOM, freeSpot, pushOut, onStage } from '../room3d/layout.js';
import { jugMesh, bagMesh, boneMesh, brushMesh, spongeMesh, towelMesh, showerMesh, tubMesh, tuftGeometry, foamGeometry } from '../room3d/props.js';
import { disposeTree } from '../room3d/kit.js';
import { foodColor, goEat, goDrink } from './brain.js';
import { drawGrip } from './closeup.js';

const R = (a, b) => a + Math.random() * (b - a);
const ease = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const wrapA = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _up = new THREE.Vector3(0, 1, 0);
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
function shadeHex(hex, amt) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return hex || '#8a5a39';
  const n = parseInt(hex.slice(1), 16), f = v => Math.round(clamp(v + (amt < 0 ? v : 255 - v) * amt, 0, 255));
  return '#' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map(v => v.toString(16).padStart(2, '0')).join('');
}
const camAngle = (env, a) => { const c = env.camera.position; return Math.atan2(c.x - a.x, c.z - a.z); };

// ---------------------------------------------------------------- pouring into a bowl
export function createPour(env, kind, itemId) {
  const bowl = kind === 'water' ? ROOM.water : ROOM.food;
  const mesh = kind === 'water' ? jugMesh() : bagMesh(itemId === 'premium_food' ? '#7fb2d9' : itemId === 'puppy_food' ? '#f4a7b9' : (ITEMS[itemId]?.c1 || '#f2c14e'));
  env.scene.add(mesh);
  // the active dog hears the bag / jug and trots straight over, sits by the bowl wagging, and tucks in once it is full
  const a0 = env.active(), keen = a0 && !a0.isDoing('bath') && (kind === 'water' ? a0.dog.needs.thirst < 92 : a0.dog.needs.hunger < 92);
  const pourItem = () => mesh.visible ? [mesh.position] : [];
  if (keen) {
    a0.emote(kind === 'water' ? 'water' : 'food', 1.2);
    if (kind === 'water') goDrink(a0, env.world(), { fromPlayer: true, waitFor: () => p.poured });
    else goEat(a0, env.world(), { fromPlayer: true, waitFor: () => p.poured });
    const tag = kind === 'water' ? 'drink' : 'eat';
    if (env.shot) env.shot('meal', a0, { bowl, item: pourItem, body: 'whole', fill: 0.5, fillW: 0.68, pitch: 0.24, until: x => !x.isDoing(tag) && p.done });
  } else env.focus({ target: [bowl.x + 0.18, 0.12, bowl.z], dist: Math.max(1.1, env.fit(0.42)), pitch: 0.62, yaw: -0.3 }, 0.7);
  const p = {
    kind, itemId, t: 0, dur: 1.6, done: false, poured: false, mesh,
    update(dt) {
      this.t += dt;
      const k = this.t / this.dur;
      const appear = ease(k / 0.25), leave = ease((k - 0.8) / 0.2);
      const tilt = k < 0.25 ? 0 : k < 0.8 ? ease((k - 0.25) / 0.15) : 1 - leave;
      mesh.position.set(bowl.x + 0.16, 0.3 + (1 - appear) * 0.35 + leave * 0.35, bowl.z);
      mesh.rotation.set(0, Math.PI / 2, tilt * (kind === 'water' ? 1.5 : 1.9));
      mesh.visible = k < 1;
      if (k > 0.25 && k < 0.8) {
        _v.set(bowl.x + 0.06, 0.3, bowl.z);
        if (kind === 'water') {
          if (Math.random() < dt * 50) env.fx.spawn3('drop', _v, { v: [R(-0.05, 0.05), -0.2, R(-0.05, 0.05)], g: 6, floor: 0.07, life: 0.8, size: 12, color: '#8fd0f2' });
          if (Math.random() < dt * 6) env.sfx('drink');
        } else {
          if (Math.random() < dt * 40) env.fx.spawn3('kibble', _v, { v: [R(-0.15, 0.1), R(0, 0.2), R(-0.1, 0.1)], g: 7, floor: 0.06 + R(0, 0.02), life: 1, size: 16, vr: R(-6, 6), color: foodColor(itemId) });
          if (Math.random() < dt * 8) env.sfx('pop');
        }
      }
      if (!this.poured && k > 0.55) {
        this.poured = true;
        const home = env.home();
        if (kind === 'water') home.water = 100;
        else if (env.use(itemId)) { // out of the larder only as it lands in the bowl: leaving the room before that costs nothing
          const it = ITEMS[itemId] || {};
          home.food = home.food || { item: null, amount: 0, happy: 0 };
          home.food.item = itemId; home.food.amount = Math.min(130, (home.food.amount || 0) + (it.fill || 30)); home.food.happy = (home.food.happy || 0) + (it.happy || 0);
        }
        env.save();
      }
      if (k >= 1 && !this.done) {
        this.done = true;
        env.fx.burst3('sparkle', v3(bowl.x, 0.12, bowl.z), 5, { speed: [0.2, 0.5], size: 16 });
        const a = env.active(); if (!a) return;
        const n = a.dog.needs;
        if (keen && a === a0) { if (!a.isDoing(kind === 'water' ? 'drink' : 'eat')) { if (kind === 'water') goDrink(a, env.world(), { fromPlayer: true }); else goEat(a, env.world(), { fromPlayer: true }); } return; }
        if (kind === 'water') {
          if (n.thirst < 92) { a.emote('water', 1.2); goDrink(a, env.world(), { fromPlayer: true }); env.shot && env.shot('meal', a, { bowl, body: 'whole', fill: 0.5, fillW: 0.68, pitch: 0.24, until: x => !x.isDoing('drink') }); } else env.toast(`${a.dog.name} isn't thirsty right now.`);
        } else {
          if (n.hunger < 92) { a.emote('food', 1.2); env.sfx('bark'); goEat(a, env.world(), { fromPlayer: true }); env.shot && env.shot('meal', a, { bowl, body: 'whole', fill: 0.5, fillW: 0.68, pitch: 0.24, until: x => !x.isDoing('eat') }); }
          else { env.toast(`${a.dog.name} is full. The food will wait in the bowl.`); a.plan([{ type: 'goto', x: bowl.x + 0.45, z: bowl.z, stop: 0.05 }, { type: 'pose', pose: 'sniff', dur: 1.2, expression: 'curious', face: { x: bowl.x, z: bowl.z } }]); }
        }
      }
    },
    dispose() { env.scene.remove(mesh); disposeTree(mesh); },
  };
  env.sfx(kind === 'water' ? 'splash' : 'pop');
  return p;
}

// ---------------------------------------------------------------- treat: hand-feed
export function giveTreat(env, itemId) {
  const a = env.active(); if (!a) return null;
  const it = ITEMS[itemId] || {};
  // the dog comes right up to the front of the room, sits up and begs; the biscuit flies from your hand
  const g = env.planePoint({ x: W / 2 + 30, y: env.bottom() - 170 }, 0) || v3(0, 0, 0.9);
  let spot = pushOut(g.x, g.z, a.rad);
  spot = env.nearSpot ? env.nearSpot(a, spot) : onStage(spot.x, spot.z); // open floor, off the walls
  const bone = boneMesh(it.c1 || '#e8c08c'); env.scene.add(bone); bone.visible = false;
  const fly = { t: -1, from: new THREE.Vector3(), done: false };
  if (env.shot) env.shot('treat', a, { body: 'whole', fill: 0.56, fillW: 0.62, pitch: 0.3, until: x => !x.isDoing('treat') });
  else env.followDog && env.followDog(a, 'near', spot);
  a.plan([
    { type: 'goto', x: spot.x, z: spot.z, run: true, stop: 0.06, expression: 'excited', tailWag: 1, tag: 'treat', face: 'camera' },
    { type: 'pose', pose: 'sit', dur: 0.9, expression: 'excited', tailWag: 1, face: 'camera', lookAt: () => bone.visible ? bone.position : 'camera', tag: 'treat', onStart: x => { env.sfx('yip'); x.squashImpulse(0.2); } },
    { type: 'pose', pose: 'beg', dur: 1.1, expression: 'excited', tailWag: 1, face: 'camera', lookAt: () => bone.visible ? bone.position : 'camera', tag: 'treat', onStart: () => { env.sfx('yip'); fly.t = 0; } },
    { type: 'pose', pose: 'eat', dur: 2.2, expression: 'blissful', tailWag: 1, tag: 'treat', face: 'camera', onTick: x => { x.d3.chew && x.d3.chew(0.8); }, onEnd: x => { x.d3.chew && x.d3.chew(0); }, onStart: x => {
      if (!env.use(itemId)) return; // used up only now that the dog has it: a treat that is called off stays in the larder
      env.sfx('eat'); const n = x.dog.needs;
      n.hunger = clamp(n.hunger + (it.fill || 5)); n.fun = clamp(n.fun + (it.happy || 3));
      x.dog.bond = clamp(x.dog.bond + 1 * (1 - x.dog.bond / 130));
      x.head(_v); env.fx.hearts3(_v, 3); env.fx.text3(_v.clone().setY(_v.y + 0.12), 'Yum!', '#c8644a', 26);
      env.save();
    } },
    { type: 'pose', pose: 'sit', dur: 2.2, expression: 'happy', tailWag: 1, lookAt: 'camera', face: 'camera', tag: 'treat', onStart: () => env.sfx('lick') },
  ]);
  return {
    fly, done: false, spot, age: 0,
    update(dt) {
      this.age += dt;
      if (this.age > 0.4 && fly.t < 0 && !a.isDoing('treat')) { this.done = true; return; } // interrupted: put it away
      if (fly.t < 0) { this.late(); return; }
      fly.t += dt;
      const k = ease(fly.t / 0.45); a.mouth(_v);
      bone.position.lerpVectors(fly.from, _v, k); bone.position.y += Math.sin(k * Math.PI) * 0.15; bone.rotation.z = k * 8;
      if (fly.t > 0.45) { bone.visible = false; }
      if (fly.t > 0.5) this.done = true;
    },
    // held in your hand in camera space: placed after the camera has moved this frame (render3), so it never lags behind
    late() {
      if (fly.t >= 0 || this.done) return;
      const hand = env.rayPoint({ x: W / 2 - 90, y: env.bottom() - 190 }, 0.95);
      bone.visible = true; bone.position.copy(hand); bone.position.y += Math.sin(env.time() * 4) * 0.01; bone.rotation.set(0.3, env.time(), 0); fly.from.copy(bone.position);
    },
    // your hand holding the biscuit out, until it is tossed
    draw2d(ctx) {
      if (fly.t >= 0 || !bone.visible) return;
      const q = gfx.toLogical(bone.position); if (q.behind) return;
      drawGrip(ctx, q.x + 6, q.y + 22, 1.25, -0.25 + Math.sin(env.time() * 3) * 0.05);
    },
    dispose() { env.scene.remove(bone); disposeTree(bone); },
  };
}

// ---------------------------------------------------------------- coat coverage (brush, sponge, towel)
// Samples are points on the dog's body (picked through a screen grid), stored in the dog holder's local
// space so they follow the dog. v = 0 (messy) .. 1 (done).
function sampleCoat(env, a, keep, step = null) {
  const pts = [];
  a.holder.updateMatrixWorld(true);
  const c = a.chest(v3(0, 0, 0)), cs = gfx.toLogical(c);
  const ext = [a.head(v3(0, 0, 0)), a.anchor('tail', v3(0, 0, 0)), v3(a.x, a.base, a.z), c.clone().setY(c.y + a.h * 0.6)].map(p => gfx.toLogical(p));
  let x0 = Math.min(...ext.map(q => q.x)), x1 = Math.max(...ext.map(q => q.x)), y0 = Math.min(...ext.map(q => q.y)), y1 = Math.max(...ext.map(q => q.y));
  const pad = Math.max(40, (x1 - x0) * 0.25); x0 -= pad; x1 += pad; y0 -= pad; y1 += pad * 0.5;
  const st = step || Math.max(12, Math.sqrt((x1 - x0) * (y1 - y0) / 150));
  const inv = new THREE.Matrix4().copy(a.holder.matrixWorld).invert();
  const nm = new THREE.Matrix3().getNormalMatrix(inv);
  const skin = a.d3._surfacePts(3000), _s = v3(0, 0, 0), nose = a.anchor('nose', v3(0, 0, 0));
  for (let y = y0; y <= y1; y += st) for (let x = x0; x <= x1; x += st) {
    const h = a.pick({ x, y }); if (!h) continue;
    if (keep && !keep(h)) continue;
    // the touch areas are rough balls: move the spot onto the coat itself, or drop it when no coat is near
    let near = Infinity; for (let i = 0; i < skin.length; i += 3) { const d = (skin[i] - h.point.x) ** 2 + (skin[i + 1] - h.point.y) ** 2 + (skin[i + 2] - h.point.z) ** 2; if (d < near) { near = d; _s.set(skin[i], skin[i + 1], skin[i + 2]); } }
    if (near > (a.h * 0.22) ** 2 || _s.distanceTo(nose) < a.h * 0.13) continue;
    h.point.copy(_s);
    const local = h.point.clone().applyMatrix4(inv);
    const n = h.normal ? h.normal.clone().applyMatrix3(nm).normalize() : v3(0, 1, 0);
    pts.push({ local, n, region: h.region, v: 0, s: 1 });
  }
  void cs;
  return pts;
}
function sweepLocal(cells, p0, p1, rad, fn) {
  const d = _v2.copy(p1).sub(p0), l2 = d.lengthSq() || 1e-6;
  for (const c of cells) {
    const u = clamp(_v.copy(c.local).sub(p0).dot(d) / l2, 0, 1);
    const dist = _v.copy(p0).addScaledVector(d, u).distanceTo(c.local);
    if (dist < rad) fn(c, 1 - dist / rad);
  }
}
// InstancedMesh decorations on the coat (fur tufts, lather), attached to the dog holder.
function coatInstances(a, geo, mat, max) {
  const im = new THREE.InstancedMesh(geo, mat, max); im.count = 0; im.frustumCulled = false; im.castShadow = false;
  a.holder.add(im); return im;
}
function setInst(im, i, pos, n, s) { _q.setFromUnitVectors(_up, n); _m.compose(pos, _q, _v.set(s, s, s)); im.setMatrixAt(i, _m); }

// stage spot: where grooming happens (wherever the dog is, nudged off furniture)
function stageSpot(a, r = 0.45) {
  // open floor near the dog: off the furniture, the floor cushions, the bowls' mat and the walls
  const extra = ROOM.cushions.map(c => ({ x: c.x, z: c.z, r: c.r + 0.1 })).concat([{ x: ROOM.food.x, z: (ROOM.food.z + ROOM.water.z) / 2, r: 0.45 }]);
  const ok = (x, z) => freeSpot(x, z, r * 0.6, extra);
  let best = null, bs = -1e9;
  for (let i = 0; i < 60; i++) {
    const rr = i ? 0.08 + (i % 8) * 0.1 : 0, an = i * 2.39996;
    const { x, z } = onStage(a.x + Math.cos(an) * rr, a.z + Math.sin(an) * rr);
    if (!ok(x, z)) continue;
    const sc = -Math.hypot(x - a.x, z - a.z) - Math.abs(x) * 0.15;
    if (sc > bs) { bs = sc; best = { x, z }; }
  }
  return best || { x: ROOM.center.x, z: ROOM.center.z + 0.2 };
}

// ---------------------------------------------------------------- brushing (close-up on a towel mat)
export function createBrush(env) {
  const a = env.active();
  const coat = coatOf(a.dog);
  const dark = shadeHex(coat.base, -0.35), fluffC = shadeHex(coat.base, 0.62);
  const spot = stageSpot(a);
  const scene = env.scene;
  const size = clamp(a.h / 0.4, 0.45, 1.5);
  const mat = new THREE.Mesh(new THREE.CircleGeometry(0.5 * Math.max(0.8, size), 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#a9d6f0', roughness: 1 }));
  mat.position.set(spot.x, 0.01, spot.z); mat.receiveShadow = true; mat.scale.setScalar(0.01); scene.add(mat);
  const brush = brushMesh(); brush.scale.setScalar(clamp(size, 0.7, 1.3)); scene.add(brush);
  // soft matted knots in the coat's own colour (white knots on white patches), fuzzy wisps, no shine
  const tuftMat = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 1, emissive: shadeHex(coat.base, -0.2), emissiveIntensity: 0.12 });
  const tufts = coatInstances(a, tuftGeometry(), tuftMat, 220);
  const ang0 = Math.atan2(env.camera.position.x - spot.x, env.camera.position.z - spot.z);
  const b = {
    kind: 'brush', actor: a, spot, progress: 0, down: false, snd: 0, done: false, finishT: 0, startClean: a.dog.needs.clean, t: 0,
    cells: null, bliss: 0, kick: 0, kickT: 0, shook: false, last: null, hit: null, upT: 0,
    stages: [
      { pose: 'sit', face: 0, label: 'Chest and ears', keep: h => h.region !== 'chin' },
      { pose: 'stand', face: Math.PI / 2, label: 'Now the back!', keep: h => !['head', 'chin', 'ears'].includes(h.region) },
      { pose: 'belly', face: 0, label: 'Belly up!', keep: h => !['head', 'chin', 'ears'].includes(h.region) },
    ],
    si: 0, sp: 0, turnT: 0, STAGE_DONE: 0.8,
    get pct() { return this.done ? 1 : (this.si + Math.min(1, this.sp / this.STAGE_DONE)) / this.stages.length; },
    start() {
      env.sfx('pant');
      a.plan([{ type: 'goto', x: spot.x, z: spot.z, run: true, stop: 0.04, tag: 'groom', ignoreFinger: true, noAvoid: true }, this.makeTask()]);
      // live close framing: the whole dog fills most of the screen whatever its size or pose (sitting, side-on, belly up)
      if (env.shot) env.shot('brush', a, { body: 'whole', fill: 0.74, fillW: 0.84, pitch: 0.36, minD: 0.35 + a.h * 1.1, freeze: () => this.ready() || this.down });
      else env.focus({ target: [spot.x, a.h * 0.7, spot.z], dist: env.fit(a.h * 1.0 + 0.1), pitch: 0.34 }, 0.8);
    },
    makeTask() {
      const st = this.stages[this.si];
      this.task = { type: 'pose', pose: st.pose, dur: Infinity, tag: 'groom', ignoreFinger: true, expression: 'happy', tailWag: 0.8, face: ang0 + st.face, lookAt: () => this.look(), noTurn: true };
      return this.task;
    },
    look() { return this.bliss > 0.25 ? 'camera' : this.hit ? this.hit.point : 'camera'; },
    ready() { return !this.done && this.turnT > 0.9 && a.cur === this.task && Math.abs(wrapA(this.task.face - a.heading)) < 0.08 && (this.task.pose !== 'belly' || a.d3.onBack); },
    grid() {
      if (!this.cells) {
        this.cells = sampleCoat(env, a, this.stages[this.si].keep);
        if (this.cells.length < 6) this.cells = sampleCoat(env, a, null);
        tufts.count = this.cells.length;
        const cBase = new THREE.Color(shadeHex(coat.base, -0.14)), cAcc = new THREE.Color(coat.accent ? shadeHex(coat.accent, -0.04) : shadeHex(coat.base, 0.2));
        const light = new Set(['chest', 'belly', 'chin']);
        // show a knot only every few cm (the cells stay dense for the progress): no piles of flakes on the ears
        const gap = 0.028 * clamp(a.h / 0.35, 0.6, 1.4), shown = [];
        this.cells.forEach((c, i) => { c.seed = Math.random(); c.s = 1; c.show = !shown.some(o => o.distanceTo(c.local) < gap); if (c.show) shown.push(c.local); tufts.setColorAt(i, light.has(c.region) && coat.accent ? cAcc : cBase); });
        if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
        this.syncTufts(0);
      }
      return this.cells;
    },
    syncTufts(dt) {
      if (!this.cells) return;
      const sc = clamp(a.h / 0.35, 0.55, 1.4);
      this.cells.forEach((c, i) => { const tgt = c.v >= 1 || !c.show ? 0 : 1 - c.v * 0.6; c.s += (tgt - c.s) * Math.min(1, dt * 10 || 1); _v2.copy(c.n).applyAxisAngle(_up, (c.seed - 0.5) * 2).add(_v.set((c.seed - 0.5) * 0.6, 0, 0)).normalize(); setInst(tufts, i, c.local, _v2, Math.max(0.0001, c.s * sc)); });
      tufts.instanceMatrix.needsUpdate = true;
    },
    nextStage() {
      this.si++; this.sp = 0; this.cells = null; tufts.count = 0; this.turnT = 0; this.kick = 0; this.bliss = 0;
      const st = this.stages[this.si];
      a.hop(this.si === 2 ? 40 : 90); a.squashImpulse(0.35); env.sfx(this.si === 2 ? 'yip' : 'pant');
      a.chest(_v); env.fx.burst3('sparkle', _v, 10, { speed: [0.3, 0.8], size: 22, jitter: 0.05 });
      env.fx.text3(_v.clone().setY(_v.y + a.h * 0.8), st.label, '#c8644a', 30);
      a.plan([this.makeTask()]);
    },
    pdown(p) {
      this.down = true; this.last = null;
      const h = a.pick(p); this.hit = h;
      if (h) this.last = h.point.clone().applyMatrix4(_m.copy(a.holder.matrixWorld).invert());
      return true;
    },
    pmove(p) {
      if (!this.down) return;
      const h = a.pick(p); this.hit = h; this.cursor = p;
      if (!h || !this.ready()) { this.last = null; return; }
      const cur = h.point.clone().applyMatrix4(_m.copy(a.holder.matrixWorld).invert());
      const prev = this.last || cur; this.last = cur;
      const d = cur.distanceTo(prev); if (d < 0.002) return;
      const region = h.region;
      const sweet = ['back', 'chest', 'body', 'belly'].includes(region);
      if (sweet && this.bliss > 0.45 && this.si !== 1) this.kick = Math.min(1, this.kick + d / 0.12);
      let gained = 0;
      const rad = (0.05 + 0.05 * clamp((this.sp - 0.45) / 0.35, 0, 1)) * clamp(a.h / 0.35, 0.6, 1.5);
      sweepLocal(this.grid(), prev, cur, rad, (c, w) => { const nv = Math.min(1.2, c.v + Math.max(w, 0.35) * d / (0.035 * clamp(a.h / 0.35, 0.6, 1.5))); if (c.v < 1) { gained += Math.min(1, nv) - c.v; if (nv >= 1) { _v.copy(c.local).applyMatrix4(a.holder.matrixWorld); env.fx.spawn3('sparkle', _v, { v: [0, 0.1, 0], life: 0.6, size: R(12, 20) }); } } c.v = nv; });
      const cells = this.cells;
      this.sp = cells.reduce((s, c) => s + Math.min(1, c.v), 0) / cells.length;
      this.progress = this.pct;
      a.dog.needs.clean = clamp(Math.max(a.dog.needs.clean, this.startClean + (Math.min(100, this.startClean + 30) - this.startClean) * this.progress));
      this.bliss = Math.min(1, this.bliss + d / 0.15);
      // loose undercoat drifts up off the brush
      const n = Math.min(2, Math.floor(d / 0.05 + Math.random() * 0.6 + gained * 2));
      for (let i = 0; i < n; i++) env.fx.spawn3('fluff', h.point, { v: [R(-0.2, 0.2), R(0.1, 0.3), R(-0.2, 0.2)], g: -0.05, drag: 1.4, life: R(1, 1.7), size: R(13, 22), vr: R(-2, 2), color: Math.random() < 0.75 ? fluffC : shadeHex(coat.accent || coat.base, 0.55) });
      this.snd -= d / 0.4; if (this.snd <= 0) { this.snd = 0.25; env.sfx('brush'); }
      if (Math.random() < d / 0.5) a.squashImpulse(0.04);
      if (Math.random() < d / 0.5) { a.head(_v); env.fx.hearts3(_v, 1, true); }
      if (Math.random() < d / 2.4) { env.sfx('pant'); a.head(_v); _v.y += a.h * 0.4; env.fx.text3(_v, ['Ahh...', 'So nice!', '*happy sigh*'][Math.floor(Math.random() * 3)], '#c8644a', 22); }
      if (this.sp >= this.STAGE_DONE) { if (this.si < this.stages.length - 1) this.nextStage(); else this.finish(); }
    },
    pup() { this.down = false; this.last = null; this.upT = this.t; },
    finish() {
      this.done = true; this.progress = 1;
      a.dog.bond = clamp(a.dog.bond + 5 * (1 - a.dog.bond / 130)); a.dog.needs.fun = clamp(a.dog.needs.fun + 8);
      a.dog.stats.brushes = (a.dog.stats.brushes || 0) + 1;
      this.kick = 0; this.down = false;
      for (const c of this.cells || []) c.v = 1.2;
      a.chest(_v);
      env.fx.burst3('sparkle', _v, 22, { speed: [0.4, 1.1], size: 28, jitter: 0.08 });
      env.fx.hearts3(_v, 5, true);
      env.fx.text3(_v.clone().setY(_v.y + a.h), 'So fluffy!', '#c8644a', 36);
      env.sfx('sparkle'); a.squashImpulse(0.3);
      this.task.pose = 'sit'; this.task.expression = 'blissful'; this.task.face = ang0;
      env.save();
    },
    update(dt) {
      this.t += dt; this.turnT += dt;
      mat.scale.setScalar(Math.min(1, ease(this.t / 0.35)) || 0.01);
      if (this.ready() && !this.cells) this.grid();
      this.syncTufts(dt);
      if (this.done) {
        this.finishT += dt;
        if (!this.shook && this.finishT > 0.75) {
          this.shook = true; this.task.pose = 'shakeoff'; a.wiggle = 0.9; a.hop(60); env.sfx('bark');
          a.chest(_v); env.fx.burst3('fluff', _v, 14, { speed: [0.3, 0.8], size: 30, jitter: 0.08, life: 1.6, drag: 1.6, color: fluffC });
          env.fx.text3(_v.clone().setY(_v.y + a.h * 0.6), 'Silky soft!', '#e05a7a', 30);
        }
      } else if (this.task) {
        this.task.expression = this.bliss > 0.2 ? 'blissful' : 'happy'; this.task.tailWag = this.bliss > 0.1 ? 1 : 0.7;
      }
      // the happy back-leg thump while you brush the sweet spot
      if (this.kick > 0.05 && this.down && !this.done) {
        this.kickT += dt;
        if (this.kickT > 0.3) {
          this.kickT = 0; a.squashImpulse(0.05); env.sfx('pop');
          _v.set(a.x, 0.02, a.z); env.fx.burst3('dust', _v, 2, { speed: [0.1, 0.3], life: 0.5, size: 14 });
          if (Math.random() < 0.3) env.fx.text3(_v.clone().setY(a.h * 0.5), '*thump thump*', '#8a5a39', 18);
        }
      }
      if (!this.down || this.done) this.kick = Math.max(0, this.kick - dt * 1.5);
      this.bliss = Math.max(0, this.bliss - dt * (this.down ? 0.25 : 1.2));
      // the brush: on the fur under your finger, otherwise it hovers beside the dog inviting a stroke
      const h = this.down ? this.hit : null;
      if (h) {
        brush.position.copy(h.point); if (h.normal) brush.position.addScaledVector(h.normal, 0.015);
        if (h.normal) { brush.quaternion.setFromUnitVectors(_up, h.normal); }
        brush.rotateY(Math.sin(this.t * 25) * 0.15);
      } else {
        a.chest(_v); const ca = camAngle(env, a) + 0.9;
        brush.position.set(_v.x + Math.sin(ca) * (a.rad + 0.08), _v.y + a.h * 0.25 + Math.sin(this.t * 2.2) * 0.03, _v.z + Math.cos(ca) * (a.rad + 0.08));
        brush.quaternion.identity(); brush.rotation.z = -0.4;
      }
      brush.visible = !this.done || this.finishT < 0.5;
    },
    debugCells() { return (this.grid() || []).map(c => { _v.copy(c.local).applyMatrix4(a.holder.matrixWorld); const q = gfx.toLogical(_v); return { x: q.x, y: q.y }; }); },
    draw2d(ctx) {
      if (this.progress < 0.05 && !this.down && this.ready()) { // a dotted hint: stroke along the fur
        const q = gfx.toLogical(brush.position); const t = env.time();
        ctx.save(); ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 4); ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.setLineDash([2, 12]); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(q.x - 120, q.y + 10); ctx.lineTo(q.x - 24, q.y); ctx.stroke(); ctx.restore();
      }
    },
    dispose() {
      for (const m of [mat, brush]) { scene.remove(m); disposeTree(m); }
      a.holder.remove(tufts); tufts.geometry.dispose(); tuftMat.dispose(); tufts.dispose && tufts.dispose();
    },
  };
  return b;
}

// ---------------------------------------------------------------- bath (a tub appears; scrub, rinse, shake, towel)
export function createBath(env) {
  const a = env.active();
  const shy = (a.dog.personality?.shy ?? 0.3) > 0.55;
  const scene = env.scene, T = ROOM.tub;
  const ts = clamp(a.len / 0.5, 0.7, 1.7);
  const tub = tubMesh(); tub.position.set(T.x, 0, T.z); tub.scale.setScalar(0.01); scene.add(tub);
  const floorY = tub.userData.floorY * ts;
  const ang0 = Math.atan2(env.camera.position.x - T.x, env.camera.position.z - T.z);
  tub.rotation.y = ang0 + Math.PI / 2;
  const sponge = spongeMesh(), towel = towelMesh(), shower = showerMesh();
  const tsz = clamp(a.h / 0.4, 0.7, 1.4); sponge.scale.setScalar(tsz); towel.scale.setScalar(tsz); shower.scale.setScalar(tsz);
  scene.add(sponge, towel, shower); sponge.visible = towel.visible = shower.visible = false;
  // foam: soft white clumps (several puffs each) that pile up and grow where you keep scrubbing
  const latherMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, emissive: '#ffffff', emissiveIntensity: 0.32 });
  const FOAM_MAX = 100;
  const lather = coatInstances(a, foamGeometry(), latherMat, FOAM_MAX);
  const streamMat = new THREE.MeshBasicMaterial({ color: '#bfe6fa', transparent: true, opacity: 0.45, depthWrite: false });
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 1, 12, 1, true), streamMat); stream.visible = false; scene.add(stream);
  // where the water lands: a soft ring on the coat right under your finger, so you can see what you're rinsing
  const splashMat = new THREE.MeshBasicMaterial({ color: '#7fc8f0', transparent: true, opacity: 0.55, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
  const splash = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 28), splashMat); splash.rotation.x = -Math.PI / 2; splash.renderOrder = 5; splash.visible = false; scene.add(splash);
  const from = { x: a.x, z: a.z };
  const bath = {
    kind: 'bath', actor: a, spot: { x: T.x, z: T.z }, phase: 'enter', t: 0, progress: 0, rinseP: 0, blobs: [], cells: null, done: false, startClean: a.dog.needs.clean,
    last: null, down: false, snd: 0, nozzle: null, idleT: 0, total: 0, shakeT: 0, splats: [], hit: null, towelT: 0,
    start() {
      a.plan([]); a.noFloorClamp = true;
      this.task = { type: 'pose', pose: 'stand', dur: Infinity, tag: 'bath', ignoreFinger: true, expression: shy ? 'sad' : 'curious', tailWag: shy ? 0.2 : 0.7, face: ang0 + 0.85, lookAt: () => this.look(), noTurn: true };
      a.plan([this.task]);
      env.sfx(shy ? 'whine' : 'yip');
      if (env.shot) env.shot('bath', a, { body: 'whole', fill: 0.7, fillW: 0.82, pitch: 0.4, minD: 0.4 + a.h * 1.1, item: () => [this.outAt ? new THREE.Vector3(this.outAt.x, 0.02, this.outAt.z) : new THREE.Vector3(T.x, floorY + 0.02, T.z)], freeze: () => this.down || ((this.phase === 'scrub' || this.phase === 'towel') && this.t > 2.5 && !a.moving) });
      else env.focus({ target: [T.x, floorY + a.h * 0.7, T.z], dist: env.fit(Math.max(a.h * 0.95 + 0.1, 0.34)), pitch: 0.4 }, 0.8);
    },
    look() { return this.phase === 'rinse' && this.nozzle ? this.nozzle : this.hit && this.down ? this.hit.point : 'camera'; },
    grid() {
      if (this.cells && this.cellPose !== a.pose && !a.moving) { // the dog changed pose: resample the coat, keep the progress
        const old = this.cells; this.cells = null; this.grid();
        for (const c of this.cells) {
          let best = null, bd = 1e9;
          for (const o of old) { const d = o.local.distanceTo(c.local) + (o.region === c.region ? 0 : 0.05); if (d < bd) { bd = d; best = o; } }
          c.v = best ? best.v : 0;
        }
      }
      if (this.phase === 'enter') return this.cells || []; // still hopping in: sample once it stands in the tub
      if (this.cells && this.cells.length < 40 && (this.resamples || 0) < 3 && this.t - (this.cellT || 0) > 0.6) { this.resamples = (this.resamples || 0) + 1; // sampled mid-hop or mid-camera move: sample again
        const old = this.cells; this.cells = null; this.grid();
        for (const c of this.cells) { let best = null, bd = 1e9; for (const o of old) { const d = o.local.distanceTo(c.local); if (d < bd) { bd = d; best = o; } } c.v = best && bd < 0.05 ? best.v : 0; }
      }
      if (!this.cells) {
        this.cellPose = a.pose; this.cellT = this.t;
        const hy = a.head(v3(0, 0, 0)).applyMatrix4(_m.copy(a.holder.matrixWorld).invert()).y;
        this.cells = sampleCoat(env, a, h => h.region !== 'chin' && h.point.y > a.base + floorY * 0.2 + 0.02 && (h.region !== 'head' || h.point.clone().applyMatrix4(_m.copy(a.holder.matrixWorld).invert()).y > hy + 0.01));
        if (this.cells.length < 6) this.cells = sampleCoat(env, a, null);
      }
      return this.cells;
    },
    localOf(h) { return h.point.clone().applyMatrix4(_m.copy(a.holder.matrixWorld).invert()); },
    pdown(p) {
      this.down = true; this.idleT = 0; this.last = null;
      if (this.phase === 'rinseReady') this.rinse(); // all soapy: touching the dog starts the rinse (the Rinse button still works too)
      if (this.phase === 'rinse') { this.aimShower(p); return true; }
      const h = a.pick(p); this.hit = h; if (h) this.last = this.localOf(h);
      return true;
    },
    // The water lands exactly where your finger touches the dog (the shower head hangs straight above that spot).
    // Off the dog, it lands at the height of the dog's back under your finger, never far off on a plane overhead.
    aimShower(p) {
      const h = a.pick(p), g = h ? h.point : env.planePoint(p, a.base + a.h * 0.75); if (!g) return;
      const x = clamp(g.x, T.x - 0.6, T.x + 0.6), z = clamp(g.z, T.z - 0.5, T.z + 0.5);
      this.nozzle = v3(x, this.nozzleY(), z); this.land = h ? h.point.clone() : v3(x, a.base + a.h * 0.75, z);
    },
    nozzleY() { return a.base + a.h * 1.7 + 0.12; },
    // with no finger down, the shower glides to the nearest foam left, slowly (the player still does most of it)
    autoAim(dt) {
      if (!this.nozzle || !this.blobs.length) return;
      let best = null, bd = 1e9;
      for (const l of this.blobs) { _v.copy(l.p).applyMatrix4(a.holder.matrixWorld); const d = Math.hypot(_v.x - this.nozzle.x, _v.z - this.nozzle.z) - l.r * 3; if (d < bd) { bd = d; best = _v.clone(); } }
      const dx = best.x - this.nozzle.x, dz = best.z - this.nozzle.z, d = Math.hypot(dx, dz), step = Math.min(d, dt * 0.15);
      if (d > 1e-4) { this.nozzle.x += dx / d * step; this.nozzle.z += dz / d * step; }
      this.nozzle.y = this.nozzleY(); this.land = v3(this.nozzle.x, Math.max(best.y, a.base + a.h * 0.4), this.nozzle.z);
    },
    pmove(p) {
      if (!this.down) return;
      if (this.phase === 'rinse') { this.aimShower(p); this.idleT = 0; return; }
      const h = a.pick(p); this.hit = h;
      if (!h) { this.last = null; return; }
      const cur = this.localOf(h), prev = this.last || cur; this.last = cur;
      const d = cur.distanceTo(prev); if (d < 0.002) return;
      if (this.phase === 'towel') { this.idleT = 0; this.rub(prev, cur, d, h); return; }
      if (this.phase !== 'scrub') return;
      const size = clamp(a.h / 0.35, 0.6, 1.5);
      const face = h.region === 'chin' || (h.region === 'head' && cur.y < a.head(v3(0, 0, 0)).applyMatrix4(_m.copy(a.holder.matrixWorld).invert()).y + 0.01);
      if (face) { if (Math.random() < 0.3) env.fx.spawn3('bubble', h.point, { v: [R(-0.1, 0.1), R(0.2, 0.4), R(-0.1, 0.1)], life: 1.2, size: R(14, 24) }); }
      else {
        // foam builds up under the sponge: grow the clump already there, or start a new one beside the stroke
        this.foamAcc = (this.foamAcc || 0) + d;
        const nrm = h.normal ? h.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(_m.copy(a.holder.matrixWorld).invert())).normalize() : v3(0, 1, 0);
        while (this.foamAcc > 0.018 * size) {
          this.foamAcc -= 0.018 * size;
          const q = cur.clone().add(v3(R(-1, 1), R(-0.6, 1), R(-1, 1)).multiplyScalar(0.018 * size));
          let near = null, nd = 0.03 * size;
          for (const l of this.blobs) { const e = l.p.distanceTo(q); if (e < nd) { nd = e; near = l; } }
          const rMax = 0.034 * size;
          if (near && near.r < rMax) near.r = Math.min(rMax, near.r + 0.004 * size);
          else if (this.blobs.length < FOAM_MAX) this.blobs.push({ p: q, r: R(0.009, 0.016) * size, r0: 0, n: nrm.clone().lerp(v3(0, 1, 0), 0.35).normalize(), spin: R(0, 6.28), sq: R(0.75, 1.15) });
          else if (near) near.r = Math.min(rMax * 1.15, near.r + 0.002 * size);
        }
      }
      sweepLocal(this.grid(), prev, cur, Math.max(0.035, 0.07 * size), (c, w) => { c.v = Math.min(1, c.v + Math.max(w, 0.3) * d / (0.035 * size)); });
      this.progress = Math.min(1, this.cells.reduce((s, c) => s + Math.min(1, c.v * 1.25), 0) / this.cells.length / 0.86);
      a.dog.needs.clean = clamp(Math.max(a.dog.needs.clean, this.startClean + (90 - this.startClean) * this.progress));
      if (Math.random() < d / 0.03) env.fx.spawn3('bubble', h.point, { v: [R(-0.15, 0.15), R(0.2, 0.5), R(-0.15, 0.15)], life: R(1.2, 2), size: R(16, 34) });
      this.snd -= d / 0.3; if (this.snd <= 0) { this.snd = 0.2; env.sfx(Math.random() < 0.5 ? 'brush' : 'pop'); }
      if (!shy && Math.random() < d / 0.8) { a.head(_v); env.fx.hearts3(_v, 1, true); }
      if (Math.random() < d / 0.4) a.squashImpulse(0.04);
      if (this.progress >= 0.9 && this.phase === 'scrub') { this.phase = 'rinseReady'; env.sfx('sparkle'); a.head(_v); env.fx.text3(_v.setY(_v.y + a.h * 0.6), 'All soapy!', '#4a7fd8', 32); }
    },
    pup() { this.down = false; this.last = null; },
    rub(prev, cur, d, h) {
      const size = clamp(a.h / 0.35, 0.6, 1.5);
      sweepLocal(this.grid(), prev, cur, 0.07 * size, (c, w) => { c.v = Math.min(1, c.v + w * d / (0.045 * size)); });
      this.progress = Math.min(1, this.cells.reduce((s, c) => s + Math.min(1, c.v * 1.25), 0) / this.cells.length / 0.88);
      if (this.towelT > 9 && this.progress > 0.85) this.progress = Math.min(1, this.progress + 0.02); // the last damp bits (out of reach) dry by themselves
      if (Math.random() < d / 0.04) env.fx.spawn3('drop', h ? h.point : a.chest(_v), { v: [R(-0.6, 0.6), R(0.2, 0.7), R(-0.6, 0.6)], g: 7, floor: (this.outAt ? 0 : floorY) + 0.15, life: 0.7, size: R(10, 14), color: '#bfe6fa' });
      if (Math.random() < d / 0.5) { a.squashImpulse(0.05); a.wiggle = Math.max(a.wiggle, 0.15); }
      if (Math.random() < d / 0.8) { a.head(_v); env.fx.hearts3(_v, 1, true); }
      this.snd -= d / 0.35; if (this.snd <= 0) { this.snd = 0.25; env.sfx('brush'); }
      if (this.progress >= 0.93) this.sparkle();
    },
    sparkle() {
      if (this.phase !== 'towel') return;
      this.phase = 'sparkle'; this.sparkleT = 0; this.progress = 1; this.down = false;
      a.dog.bond = clamp(a.dog.bond + 2 * (1 - a.dog.bond / 130)); a.dog.needs.fun = clamp(a.dog.needs.fun + 3);
      env.sfx('sparkle'); env.sfx('success'); a.squashImpulse(0.3);
      a.chest(_v);
      env.fx.burst3('sparkle', _v, 24, { speed: [0.4, 1.2], size: 28, jitter: 0.1 });
      env.fx.burst3('star', _v, 6, { speed: [0.3, 0.8], size: 24, jitter: 0.06 });
      env.fx.hearts3(_v, 5, true);
      env.fx.text3(_v.clone().setY(_v.y + a.h), 'Squeaky clean!', '#4a7fd8', 36);
      env.save();
    },
    rinse() {
      if (this.phase !== 'rinseReady') return;
      this.phase = 'rinse'; this.rinseT = 0; this.sprayT = 0; this.idleT = 0; env.sfx('splash');
      this.total = this.blobs.reduce((s, l) => s + l.r * l.r, 0) || 1;
      a.chest(_v); this.nozzle = v3(_v.x, this.nozzleY(), _v.z); this.land = _v.clone();
    },
    // rinsed: hop out of the tub onto the floor in front of it (towards the camera), then shake and towel off there
    hopOut() {
      this.phase = 'hopOut'; this.hopT = 0; this.blobs = []; this.nozzle = null; this.land = null; this.down = false;
      const cam = env.camera.position, dx = cam.x - T.x, dz = cam.z - T.z, l = Math.hypot(dx, dz) || 1, r = Math.max(0.55, 0.42 * ts) + a.rad;
      const p = pushOut(T.x + dx / l * r, T.z + dz / l * r, a.rad);
      this.hopFrom = { x: a.x, z: a.z }; this.outAt = { x: p.x, z: p.z }; this.spot = { x: p.x, z: p.z };
      this.task.expression = 'excited'; env.sfx('yip'); a.squashImpulse(0.3);
    },
    shakeAmp() { const k = this.shakeT / 1.8; return k >= 1 ? 0 : Math.sin(Math.min(1, k * 1.25) * Math.PI) * (k < 0.15 ? k / 0.15 : 1); },
    shakeOff() {
      this.phase = 'shake'; this.shakeT = 0; this.blobs = []; this.nozzle = null; this.land = null; a.squashImpulse(0.3);
      this.task.pose = 'shakeoff'; this.task.expression = 'excited';
      const n = a.dog;
      n.needs.clean = 100; n.stats.baths = (n.stats.baths || 0) + 1; n.bond = clamp(n.bond + 3 * (1 - n.bond / 130)); n.needs.fun = clamp(n.needs.fun + (shy ? 0 : 4));
      env.sfx('splash'); env.sfx('sparkle');
      a.chest(_v); env.fx.text3(_v.clone().setY(_v.y + a.h * 0.8), 'Shake shake!', '#4a7fd8', 34);
      env.save();
    },
    update(dt) {
      this.t += dt;
      tub.scale.setScalar(Math.max(0.01, ts * (this.t < 0.35 ? ease(this.t / 0.35) * (1 + 0.1 * Math.sin(this.t / 0.35 * Math.PI)) : 1)));
      // hop into the tub
      if (this.phase === 'enter') {
        const k = clamp((this.t - 0.25) / 0.6, 0, 1);
        a.x = from.x + (T.x - from.x) * k; a.z = from.z + (T.z - from.z) * k;
        a.base = a.baseT = floorY * k + Math.sin(k * Math.PI) * (0.25 + a.h * 0.4);
        if (k >= 1 && !this.landed) { this.landed = true; a.base = a.baseT = floorY; env.sfx('splash'); a.squashImpulse(0.4); env.fx.burst3('drop', v3(T.x, floorY + 0.2 * ts, T.z), 26, { speed: [0.6, 1.6], up: 0.8, g: 7, floor: 0.02, life: 1, size: 16, color: '#8fd0f2' }); }
        if (this.t > 1.0) { this.phase = 'scrub'; this.task.expression = shy ? 'sad' : 'happy'; if (shy) a.emote('?', 1.6); }
      }
      // lather blobs on the coat
      let i = 0;
      for (const l of this.blobs) {
        l.r0 = Math.min(1, l.r0 + dt * 5); const s = Math.max(0.0001, l.r * (0.4 + 0.6 * ease(l.r0)) * (1 + 0.04 * Math.sin(this.t * 3 + l.spin)));
        _q.setFromUnitVectors(_up, l.n); _q2.setFromAxisAngle(_up, l.spin); _q.multiply(_q2);
        _m.compose(l.p, _q, _v.set(s, s * l.sq, s)); lather.setMatrixAt(i++, _m);
      }
      lather.count = i; lather.instanceMatrix.needsUpdate = true;
      for (const sp of this.splats) sp.t += dt; this.splats = this.splats.filter(sp => sp.t < sp.life);
      // tools
      sponge.visible = this.phase === 'scrub' || this.phase === 'rinseReady';
      towel.visible = this.phase === 'towel';
      shower.visible = this.phase === 'rinse';
      const tool = this.phase === 'towel' ? towel : sponge;
      if (tool.visible) {
        const h = this.down ? this.hit : null;
        if (h) { tool.position.copy(h.point); if (h.normal) { tool.position.addScaledVector(h.normal, 0.02 * tsz); tool.quaternion.setFromUnitVectors(_up, h.normal); } tool.rotateY(Math.sin(this.t * 18) * 0.2); }
        else { a.chest(_v); const ca = camAngle(env, a) - 0.8; tool.position.set(_v.x + Math.sin(ca) * (a.rad + 0.1), _v.y + a.h * 0.3 + Math.sin(this.t * 2.2) * 0.03, _v.z + Math.cos(ca) * (a.rad + 0.1)); tool.quaternion.identity(); tool.rotation.z = 0.3; }
      }
      if (this.phase === 'scrub' || this.phase === 'towel') this.task.expression = this.down ? 'blissful' : shy && this.phase === 'scrub' ? 'sad' : 'happy';
      if (this.phase === 'rinse') {
        this.rinseT += dt; this.idleT += dt;
        a.chest(_v);
        if (this.down) this.sprayT = (this.sprayT || 0) + dt;
        // let go for a while: the shower glides to the nearest foam by itself
        if (!this.down && this.idleT > 2.5) this.autoAim(dt);
        const n = this.nozzle;
        if (n) {
          n.y = this.nozzleY(); shower.position.copy(n); shower.rotation.set(0, 0, 0);
          const sw = 0.09 * clamp(a.h / 0.35, 0.7, 1.5), late = this.rinseP > 0.8 ? 2 : 1, drift = !this.down ? 0.2 : 1;
          for (const l of this.blobs) {
            _v.copy(l.p).applyMatrix4(a.holder.matrixWorld);
            const dd = Math.hypot(_v.x - n.x, _v.z - n.z);
            // foam washes off quickly where the stream lands (about a second per patch); the run-off beside it
            // thins it a little
            const k = dd < sw + l.r ? 0.016 : dd < sw * 2 ? 0.003 : 0;
            l.r -= dt * k * late * drift * clamp(a.h / 0.35, 0.7, 1.5); if (k) l.p.y -= dt * 0.03;
            if (k > 0.01 && Math.random() < dt * 4) env.fx.spawn3('bubble', _v, { v: [R(-0.1, 0.1), R(-0.2, 0.1), R(-0.1, 0.1)], life: 0.8, size: R(12, 20) });
          }
          this.blobs = this.blobs.filter(l => l.r > 0.003);
          const left = this.blobs.reduce((s, l) => s + l.r * l.r, 0);
          this.rinseP = Math.max(this.rinseP, clamp(1 - left / this.total, 0, 1)); this.progress = this.rinseP;
          const top = n.y - 0.03, bot = this.land ? Math.min(top - 0.05, this.land.y) : floorY + 0.1, len = Math.max(0.05, top - bot);
          stream.visible = true; stream.scale.set(sw * 0.7 / 0.06, len, sw * 0.7 / 0.06); stream.position.set(n.x, bot + len / 2, n.z);
          splash.visible = true; splash.position.set(n.x, bot + 0.01, n.z); splash.scale.setScalar(sw * (1 + 0.08 * Math.sin(this.t * 14)));
          for (let k = 0; k < 3; k++) env.fx.spawn3('drop', v3(n.x + R(-sw, sw) * 0.6, bot + 0.02, n.z + R(-sw, sw) * 0.6), { v: [R(-0.8, 0.8), R(0.3, 0.9), R(-0.8, 0.8)], g: 7, floor: floorY + 0.12, life: 0.7, size: R(10, 16), color: '#bfe6fa' });
          if (Math.random() < dt * 4) env.sfx('splash');
        }
        if (this.rinseP >= 0.95 || !this.blobs.length || (this.sprayT || 0) > 10 || this.rinseT > 30) { this.rinseP = this.progress = 1; stream.visible = splash.visible = false; this.hopOut(); }
      } else stream.visible = splash.visible = false;
      if (this.phase === 'hopOut') {
        this.hopT += dt;
        const k = clamp((this.hopT - 0.2) / 0.6, 0, 1), f = this.hopFrom, o = this.outAt;
        a.x = f.x + (o.x - f.x) * k; a.z = f.z + (o.z - f.z) * k;
        a.base = a.baseT = floorY * (1 - k) + Math.sin(k * Math.PI) * (0.22 + a.h * 0.4);
        if (k > 0.05 && k < 0.6 && Math.random() < dt * 30) env.fx.spawn3('drop', a.chest(_v), { v: [R(-0.5, 0.5), R(-0.2, 0.3), R(-0.5, 0.5)], g: 7, floor: 0.02, life: 0.8, size: R(10, 16), color: '#8fd0f2' });
        if (k >= 1) { a.base = a.baseT = 0; a.squashImpulse(0.35); env.sfx('splash'); this.shakeOff(); }
      }
      if (this.phase === 'shake') {
        this.shakeT += dt;
        const A = this.shakeAmp();
        a.wiggle = Math.max(a.wiggle, A * 0.8);
        if (A > 0.15) {
          a.chest(_v); const nn = Math.round(dt * 140 * A);
          for (let k = 0; k < nn; k++) { const ang = R(0, Math.PI * 2), sp = R(1.2, 2.6) * A; env.fx.spawn3('drop', v3(_v.x + Math.cos(ang) * a.rad, _v.y + R(-0.05, 0.08), _v.z + Math.sin(ang) * a.rad), { v: [Math.cos(ang) * sp, R(0.3, 1.2), Math.sin(ang) * sp], g: 7, floor: 0.02, life: 1.2, size: R(12, 22), color: Math.random() < 0.3 ? '#ffffff' : '#8fd0f2' }); }
          if (Math.random() < dt * 9 * A && this.splats.length < 14) this.splats.push({ x: R(30, W - 30), y: R(200, env.bottom() - 40), r: R(14, 34), t: 0, life: R(1.6, 2.6) });
          if (Math.random() < dt * 5) env.sfx('splash');
        }
        if (this.shakeT > 2.1) {
          this.phase = 'towel'; this.progress = 0; this.idleT = 0; this.towelT = 0; this.task.pose = 'stand'; for (const c of this.grid()) c.v = 0;
          a.chest(_v); env.fx.text3(_v.clone().setY(_v.y + a.h * 0.8), 'Towel time!', '#c8644a', 30);
        }
      }
      if (this.phase === 'towel') {
        this.idleT += dt; this.towelT += dt;
        if (!this.down && this.idleT > 2.5) { // let go: the towel keeps rubbing gently by itself
          const cells = this.grid();
          let c0 = null; for (const c of cells) if (!c0 || c.v < c0.v) c0 = c; // the dampest patch first
          let c1 = null, bd = 1e9; for (const c of cells) { if (c === c0) continue; const d = c.local.distanceTo(c0.local); if (d < bd) { bd = d; c1 = c; } }
          if (c0 && c1) { this.hit = null; this.rub(c0.local, c1.local, Math.min(0.03, dt * 0.5), null); towel.position.copy(c1.local).applyMatrix4(a.holder.matrixWorld); }
        }
      }
      if (this.phase === 'sparkle') {
        this.sparkleT += dt;
        if (Math.random() < dt * 10) { a.chest(_v); env.fx.spawn3('sparkle', v3(_v.x + R(-1, 1) * a.rad, _v.y + R(-0.5, 0.6) * a.h, _v.z + R(-1, 1) * a.rad), { v: [0, 0.1, 0], life: 0.8, size: R(16, 26) }); }
        if (this.sparkleT > 1.8) { this.phase = 'out'; this.done = true; }
      }
      const water = tub.userData.water; water.position.y = 0.28 + Math.sin(this.t * 3) * 0.003;
    },
    debugCells() {
      if (this.phase === 'rinse') { // where to hold your finger: on each patch of foam
        const pts = this.blobs.map(l => { _v.copy(l.p).applyMatrix4(a.holder.matrixWorld); const q = gfx.toLogical(_v); return { x: q.x, y: q.y }; });
        if (pts.length) return pts;
        a.chest(_v); const q = gfx.toLogical(_v); return [{ x: q.x, y: q.y }];
      }
      return this.grid().map(c => { _v.copy(c.local).applyMatrix4(a.holder.matrixWorld); const q = gfx.toLogical(_v); return { x: q.x, y: q.y }; });
    },
    draw2d(ctx) {
      for (const sp of this.splats) { // water drops on the lens
        const k = 1 - sp.t / sp.life;
        ctx.save(); ctx.globalAlpha = Math.min(1, k * 2) * 0.6;
        const g = ctx.createRadialGradient(sp.x - sp.r * 0.3, sp.y - sp.r * 0.3, 1, sp.x, sp.y, sp.r);
        g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.6, 'rgba(191,230,250,0.35)'); g.addColorStop(1, 'rgba(143,208,242,0.1)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sp.x, sp.y + sp.t * 18, sp.r, 0, 7); ctx.fill(); ctx.restore();
      }
    },
    // back on the floor next to the tub
    leave() {
      a.noFloorClamp = false; a.baseT = 0;
      if (this.outAt && this.phase !== 'hopOut') return; // already out on the floor (dried off beside the tub)
      const p = this.outAt || pushOut(T.x + 0.1, T.z + 0.45 * ts, a.rad); a.x = p.x; a.z = p.z; a.hop(100);
    },
    dispose() {
      for (const m of [tub, sponge, towel, shower, stream, splash]) { scene.remove(m); disposeTree(m); }
      a.holder.remove(lather); lather.geometry.dispose(); latherMat.dispose(); lather.dispose && lather.dispose();
    },
  };
  return bath;
}
export { useItem };
