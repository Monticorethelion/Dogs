// Toys in the 3D room: flick a ball / disc / squeaky duck from your hand and it flies in a real arc,
// bounces off the floor and walls; dogs chase, catch (even mid-air) and bring it back to you. Rope tug-of-war.
// env (from scenes/home.js): { scene, camera, fx, sfx, now(), time(), actors(), active(), toast, save,
//   rayPoint(p, dist), planePoint(p, y), bottom(), nearUp(a, opts), nearDown(a, quick), focus(spec, s) }
import { THREE, gfx } from '../gfx/gfx.js';
import { W } from '../config.js';
import { clamp } from '../state.js';
import { PAL, font } from '../ui.js';
import { ROOM, HX, HZ, solids, standSpot, reachSpot } from '../room3d/layout.js';
import { toyMesh, ropeMaterial } from '../room3d/props.js';
import { disposeTree } from '../room3d/kit.js';
import { drawGrip } from './closeup.js';
import { HUD_H } from './hud.js';

const R = (a, b) => a + Math.random() * (b - a);
const _v = new THREE.Vector3(), _f = new THREE.Vector3();
const TOY_PHYS = {
  ball: { g: 9.8, bounce: 0.62, fric: 1.6, squeak: false },
  disc: { g: 9.8, bounce: 0.2, fric: 4, squeak: false, float: true },
  squeaky: { g: 9.8, bounce: 0.42, fric: 2.4, squeak: true },
};

// ---------------------------------------------------------------- throwable toy + fetch
export function createThrow(env, id) {
  const ph = TOY_PHYS[id] || TOY_PHYS.ball;
  const mesh = toyMesh(id), r = Math.max(0.03, mesh.userData.r || 0.04) * (id === 'disc' ? 0.15 : 1);
  env.scene.add(mesh);
  const handScreen = () => ({ x: W / 2 - 150, y: env.bottom() - 80 });
  const hand = () => env.rayPoint(handScreen(), 1.5);
  const toy = {
    id, ph, mesh, pos: hand().clone(), vel: new THREE.Vector3(), state: 'hand', carrier: null, samples: [], fetches: 0, lastBounce: 0,
    offering: null, offerT: 0, groundT: 0, squash: 0, spin: 0,
    screen() { return gfx.toLogical(this.pos); },
    near(p) { const q = this.screen(); return Math.hypot(p.x - q.x, p.y - q.y) < 70; },
    mouthScreen(a) { a.mouth(_v); return gfx.toLogical(_v); },
    offer(a) { if (this.carrier !== a) return; this.offering = a; this.offerT = 0; env.sfx('yip'); a.squashImpulse(0.2); a.emote('ball', 1.2); },
    take(a, p) {
      this.offering = null;
      const m = a.dropCarry(); if (m) env.scene.add(m);
      this.carrier = null;
      this.state = 'held'; this.samples = [{ x: p.x, y: p.y, t: env.time() }];
      this.pos.copy(env.rayPoint(p, 1.5)); this.squash = 1;
      env.sfx(ph.squeak ? 'squeak' : 'pop');
      this.reward(a);
      a.plan([{ type: 'pose', pose: 'sit', dur: 1.6, tag: 'near', ignoreFinger: true, expression: 'excited', tailWag: 1, lookAt: () => this.pos, onStart: x => { x.hop(70); env.sfx('bark'); } }]);
    },
    down(p) {
      if (this.state === 'carried' && this.offering && this.offering === this.carrier) {
        const a = this.offering, m = this.mouthScreen(a);
        if (Math.hypot(p.x - m.x, p.y - m.y) < 75) { this.take(a, p); return true; }
        return false;
      }
      if (this.state === 'hand' || (this.state === 'ground' && !this.chasers().length)) {
        if (!this.near(p)) return false;
        this.state = 'held'; this.samples = [{ x: p.x, y: p.y, t: env.time() }];
        this.pos.copy(env.rayPoint(p, 1.5));
        if (ph.squeak) { env.sfx('squeak'); this.squash = 1; for (const a of env.actors()) a.look(this.pos.clone(), 1.5); }
        return true;
      }
      return false;
    },
    move(p) {
      if (this.state !== 'held') return;
      this.samples.push({ x: p.x, y: p.y, t: env.time() }); if (this.samples.length > 8) this.samples.shift();
      this.pos.copy(env.rayPoint(p, 1.5));
    },
    up() {
      if (this.state !== 'held') return;
      const s = this.samples, a0 = s[0], a1 = s[s.length - 1];
      const dt = Math.max(a1.t - a0.t, 0.016 * (s.length - 1), 0.03);
      let vx = (a1.x - a0.x) / dt, vy = (a1.y - a0.y) / dt; const sp = Math.hypot(vx, vy);
      if (sp < 250 || (vy > 0 && sp < 600)) { // a tap or a weak flick: squeak / back in the hand
        this.state = 'hand';
        if (ph.squeak) { env.sfx('squeak'); this.squash = 1; const a = env.active(); if (a && !a.busy()) { a.emote('!', 1.2); a.hop(70); } }
        return;
      }
      const k = Math.min(1, 1700 / sp); vx *= k; vy *= k;
      this.launch(clamp(-vy / 1700, 0.2, 1), clamp(vx / 1700, -1, 1));
    },
    // power 0..1 (how hard you flicked up the screen), side -1..1
    launch(power, side) {
      const cam = env.camera; cam.getWorldDirection(_f); _f.y = 0; _f.normalize();
      const right = new THREE.Vector3(-_f.z, 0, _f.x);
      // the toy leaves your hand at the front edge of the room (the camera may be far back for the overview)
      const sp = this.samples && this.samples.length ? this.samples[this.samples.length - 1] : handScreen();
      const st = env.planePoint(sp, 0.5) || this.pos;
      this.pos.set(clamp(st.x, -HX + 0.2, HX - 0.2), 0.5, clamp(st.z, -HZ + 0.4, HZ - 0.15));
      const hs = 1.3 + 3.1 * power;
      this.vel.copy(_f).multiplyScalar(hs).addScaledVector(right, side * 2.3);
      this.vel.y = ph.float ? 0.8 + 1.0 * power : 1.3 + 1.6 * power;
      this.state = 'air'; this.groundT = 0; this.reChased = false; this.spin = (ph.float ? 18 : 8) * (side || 0.3);
      env.sfx('whistle');
      this.startChase();
    },
    chasers() { return env.actors().filter(a => a.isDoing('fetch')); },
    startChase() {
      const act = env.active();
      if (env.nearDown) env.nearDown(null, true);
      let lane = 0;
      for (const a of env.actors()) {
        if (a.isDoing('held') || a.isDoing('bath') || a.isDoing('groom')) continue;
        if (a.dog.hiding) { a.plan([{ type: 'pose', pose: 'lie', dur: 2, expression: 'sad', tailWag: 0, tag: 'hide' }]); continue; }
        const keen = a === act ? 1 : (a.dog.needs.energy / 100) * (0.3 + (a.dog.personality?.energy ?? 0.5)) * 0.8;
        if (a.dog.needs.energy < 10 && a !== act) continue;
        if (a.noFloorClamp && a.baseT) { a.baseT = 0; a.noFloorClamp = false; a.hop(50); }
        if (Math.random() > keen) { a.plan([{ type: 'pose', pose: 'sit', dur: 1.5, lookAt: () => this.pos, expression: 'curious' }]); continue; }
        const delay = a === act ? 0.12 : R(0.35, 0.7);
        const mine = a === act, hangBack = () => !mine && act && act.isDoing('fetch') && this.groundT < 2.5;
        const side = mine ? 0 : (lane++ % 2 ? 1 : -1) * (1 + Math.floor(lane / 2) * 0.6);
        let spot = null;
        const tgt = () => {
          if (this.state !== 'air' && this.state !== 'ground') return null;
          // run to where the toy will land, not where it is
          const lead = this.state === 'air' ? Math.min(0.6, Math.max(0, this.vel.y / ph.g + 0.2)) : 0;
          const px = this.pos.x + this.vel.x * lead, pz = this.pos.z + this.vel.z * lead;
          // the spot is worked out again only when the toy has moved on
          const back = hangBack();
          if (spot && spot.back === back && Math.hypot(spot.px - px, spot.pz - pz) < (back ? 0.12 : 0.04)) return spot;
          if (!back) return spot = { back, px, pz, ...reachSpot(px, pz, a.x, a.z, a.len) };
          // the others wait a body's length away, on the open side, each to its own side
          const an = Math.atan2(ROOM.center.x - px, ROOM.center.z - pz) + side * 0.8, away = a.len + 0.3;
          return spot = { back, px, pz, ...standSpot(px + Math.sin(an) * away, pz + Math.cos(an) * away, a.len) };
        };
        a.plan([
          { type: 'pose', pose: 'stand', dur: delay, expression: 'excited', tailWag: 1, lookAt: () => this.pos, tag: 'fetch', onStart: x => x.squashImpulse(0.2) },
          { type: 'follow', target: tgt, run: true, stop: () => hangBack() ? 0.2 : 0.04, face: () => this.pos, speedMul: mine ? 1.05 : 0.85, dur: 12, expression: 'excited', tailWag: 1, tag: 'fetch', ignoreFinger: true,
            lookAt: () => this.pos, until: (x) => this.tryCatch(x) },
        ]);
      }
    },
    tryCatch(a) {
      if (this.state !== 'air' && this.state !== 'ground') return true;
      const act = env.active();
      if (a !== act && act && act.isDoing('fetch') && this.groundT < 2.5) return false;
      a.mouth(_v);
      const dh = Math.hypot(_v.x - this.pos.x, _v.z - this.pos.z);
      const reach = 0.1 + a.len * 0.22 + (this.groundT > 2.5 ? 0.2 : 0), /* a toy tucked in a corner: it stretches for it */ high = this.pos.y - _v.y;
      if (dh < reach && high < (ph.float ? 0.45 : 0.25) + a.h * 0.3) {
        const aerial = this.pos.y > r + 0.12;
        this.state = 'carried'; this.carrier = a;
        env.scene.remove(this.mesh); a.setCarry(this.id, this.mesh);
        if (a !== act) env.fx.text3(_v.clone().setY(_v.y + 0.2), `${a.dog.name} got it first!`, '#c8644a', 24);
        env.sfx(ph.squeak ? 'squeak' : 'pop'); if (aerial) { a.hop(170); env.fx.text3(_v.clone().setY(_v.y + 0.12), 'Nice catch!', '#4a7fd8', 26); }
        for (const o of env.actors()) if (o !== a && o.isDoing('fetch')) o.plan([{ type: 'pose', pose: 'bow', dur: 0.6, expression: 'excited', tailWag: 1, lookAt: () => a.head() }, { type: 'pose', pose: 'sit', dur: 1.2, lookAt: () => a.head() }]);
        const self = this;
        a.plan([{ type: 'pose', pose: 'stand', dur: 0.25, expression: 'excited', tailWag: 1, tag: 'fetch', toy: true },
          { type: 'do', tag: 'fetch', fn: x => {
            if (!env.nearUp) return self.drop(x);
            env.nearUp(x, { expression: 'excited', fetch: true, onArrive: y => self.offer(y) });
            // the camera stays on its face and the toy in its mouth all the way back to you
            if (env.shot) env.shot('fetch', x, { body: 'whole', fill: 0.46, fillW: 0.6, pitch: 0.3, minD: 0.7 + x.h * 1.6, item: y => y.carryWrap ? [y.carryWrap.getWorldPosition(new THREE.Vector3())] : [], until: () => self.state !== 'carried' || self.carrier !== x, onEnd: () => env.playView && env.playView() });
          } }]);
        return true;
      }
      return false;
    },
    drop(a) {
      const m = a.dropCarry(); if (m) env.scene.add(m);
      this.carrier = null; this.offering = null; this.state = 'hand';
      this.reward(a);
    },
    reward(a) {
      this.fetches++;
      const sat = a.memo.fetchSat || 0, dim = 1 / (1 + sat);
      a.memo.fetchSat = sat + 0.35;
      a.dog.needs.fun = clamp(a.dog.needs.fun + 18 * dim);
      a.dog.bond = clamp(a.dog.bond + 3 * dim * (1 - a.dog.bond / 130));
      a.dog.needs.energy = clamp(a.dog.needs.energy - 3);
      a.head(_v);
      env.fx.hearts3(_v, 3, true);
      env.fx.text3(_v.clone().setY(_v.y + 0.15), this.fetches === 1 ? 'Good fetch!' : ['Again!', 'Good dog!', 'Woohoo!', 'Super!'][this.fetches % 4], '#c8644a', 26);
      env.sfx('success');
      if (a.dog.needs.energy < 25) { a.emote('sleep', 2.5); env.toast(`${a.dog.name} is getting sleepy...`); }
      env.save();
    },
    update(dt) {
      this.squash = Math.max(0, this.squash - dt * 4);
      if (this.offering) {
        this.offerT += dt;
        if (this.state !== 'carried' || this.carrier !== this.offering) this.offering = null;
        else if (this.offerT > 9) { const a = this.offering; this.drop(a); a.emote('?', 1.2); }
      }
      // called away on its way back: the toy lies where it let go until you pick it up (chasing it again would call the dog off)
      if (this.state === 'carried') { if (!this.carrier || !this.carrier.carry) { this.state = 'ground'; this.vel.set(0, 0, 0); this.reChased = true; if (!this.mesh.parent) env.scene.add(this.mesh); this.carrier && this.carrier.mouth(this.pos); this.carrier = null; } return; }
      if (this.state === 'hand') {
        const h = hand(); this.pos.lerp(h, Math.min(1, dt * 8)); this.pos.y += Math.sin(env.time() * 3) * 0.0015;
      } else if (this.state === 'air' || this.state === 'ground') {
        const g = ph.float && this.state === 'air' ? ph.g * (this.vel.y < 0 ? 0.28 : 0.6) : ph.g;
        this.vel.y -= g * dt;
        if (ph.float && this.state === 'air') { const k = Math.exp(-0.5 * dt); this.vel.x *= k; this.vel.z *= k; }
        this.pos.addScaledVector(this.vel, dt);
        const lim = (v, lo, hi, axis) => { if (this.pos[axis] < lo) { this.pos[axis] = lo; this.vel[axis] = Math.abs(this.vel[axis]) * 0.55; this.bounced(); } else if (this.pos[axis] > hi) { this.pos[axis] = hi; this.vel[axis] = -Math.abs(this.vel[axis]) * 0.55; this.bounced(); } };
        lim(0, -HX + 0.08, HX - 0.08, 'x'); lim(0, -HZ + 0.1, HZ - 0.06, 'z');
        for (const f of solids()) { // toys bounce off the furniture too
          const dx = this.pos.x - f.x, dz = this.pos.z - f.z, d = Math.hypot(dx, dz) || 1e-4, need = f.r + r;
          if (this.over || d >= need || this.pos.y > f.h) continue;
          const nx = dx / d, nz = dz / d, vn = this.vel.x * nx + this.vel.z * nz;
          this.pos.x = f.x + nx * need; this.pos.z = f.z + nz * need;
          if (vn < 0) { this.vel.x -= 1.5 * vn * nx; this.vel.z -= 1.5 * vn * nz; if (vn < -0.3) this.bounced(); }
        }
        if (this.pos.y <= r) {
          this.pos.y = r; this.over = false;
          if (this.vel.y < -0.8) { this.vel.y = -this.vel.y * ph.bounce; this.bounced(true); }
          else { this.vel.y = 0; this.state = 'ground'; }
        }
        if (this.state === 'ground') {
          this.groundT += dt; const f = Math.exp(-ph.fric * dt); this.vel.x *= f; this.vel.z *= f; this.spin *= f;
          // tucked in where no dog of this size can get at it: the first one there paws it back out into the room
          const by = this.groundT > 0.2 && this.chasers().find(a => Math.hypot(a.x - this.pos.x, a.z - this.pos.z) < a.len + 0.7);
          if (by && reachSpot(this.pos.x, this.pos.z, by.x, by.z, by.len).miss > 0.1) {
            const dx = ROOM.center.x - this.pos.x, dz = ROOM.center.z - this.pos.z, d = Math.hypot(dx, dz) || 1;
            const v = 1.15 * ph.g / 5; // far enough to clear the furniture
            this.vel.set(dx / d * v, 2.5, dz / d * v); this.state = 'air'; this.over = true; this.groundT = 0; by.hop(60); this.bounced();
          }
          if (this.groundT > 2.5 && !this.reChased && !this.chasers().length) { this.reChased = true; this.startChase(); }
        }
      }
      // pose the mesh
      this.mesh.position.copy(this.pos);
      if (this.state === 'air' || this.state === 'ground') {
        if (ph.float) { this.mesh.rotation.x = this.state === 'air' ? 0.15 : 0; this.mesh.rotation.y += this.spin * dt; }
        else { this.mesh.rotation.x += this.vel.z * dt / r * 0.5; this.mesh.rotation.z -= this.vel.x * dt / r * 0.5; }
      } else if (this.state === 'hand' || this.state === 'held') { this.mesh.rotation.set(ph.float ? 0.9 : 0.2, env.time() * 0.8, 0); }
      const q = this.squash; this.mesh.scale.set(1 + q * 0.25, 1 - q * 0.2, 1 + q * 0.25);
    },
    bounced(floor) {
      if (env.time() - this.lastBounce < 0.08) return; this.lastBounce = env.time();
      this.squash = 1; env.sfx(ph.squeak ? 'squeak' : 'pop');
      if (floor) env.fx.burst3('dust', _v.set(this.pos.x, 0.01, this.pos.z), 3, { speed: [0.1, 0.3], up: 0.4, life: 0.5, size: 12 });
    },
    draw2d(ctx) {
      const t = env.time();
      if (this.state === 'hand' || this.state === 'held') { // a soft glow says "grab me"
        const q = this.screen(), rr = 46;
        const g = ctx.createRadialGradient(q.x, q.y, 6, q.x, q.y, rr); g.addColorStop(0, 'rgba(255,246,200,0.55)'); g.addColorStop(1, 'rgba(255,246,200,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x, q.y, rr, 0, 7); ctx.fill();
        if (this.state === 'held') drawGrip(ctx, q.x + 4, q.y + 8, 0.9);
      }
      if (this.offering && this.state === 'carried') { // pulsing "take it" ring around the toy in its mouth
        const m = this.mouthScreen(this.offering), rr = 34 * (1 + 0.08 * Math.sin(t * 6));
        const g = ctx.createRadialGradient(m.x, m.y, rr * 0.3, m.x, m.y, rr * 1.5); g.addColorStop(0, 'rgba(255,246,200,0.6)'); g.addColorStop(1, 'rgba(255,246,200,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m.x, m.y, rr * 1.5, 0, 7); ctx.fill();
        ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 4; ctx.setLineDash([10, 9]); ctx.lineDashOffset = -t * 30;
        ctx.beginPath(); ctx.arc(m.x, m.y, rr * 1.15, 0, 7); ctx.stroke(); ctx.restore();
      }
    },
    dispose() {
      for (const a of env.actors()) if (a.carryMesh === this.mesh) a.dropCarry();
      if (this.mesh.parent) this.mesh.parent.remove(this.mesh);
      disposeTree(this.mesh);
    },
  };
  return toy;
}

// ---------------------------------------------------------------- rope tug
// The dog braces backwards and shakes its head in yanks; you drag the knot away from it.
// The meter runs from -1 (you win) to +1 (the dog wins).
export function createTug(env) {
  const a = env.active();
  const A = ROOM.tug;
  const camA = () => Math.atan2(env.camera.position.x - A.x, env.camera.position.z - A.z);
  const yankEvery = () => R(0.9, 1.7) * (a.dog.needs.energy < 30 ? 1.5 : 1);
  const ropeMat = ropeMaterial();
  const rope = new THREE.Mesh(new THREE.BufferGeometry(), ropeMat); rope.castShadow = true; rope.visible = false; env.scene.add(rope);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: '#4a7fd8', roughness: 0.8 })); knot.visible = false; env.scene.add(knot);
  const size = clamp(a.h / 0.4, 0.6, 1.4);
  const tug = {
    handS: { x: W / 2 - 110, y: 0 }, grabbed: false, pending: null, started: false, over: false, winner: null, t: 0, overT: 0,
    m: 0, yank: 0, yankIn: 1.2, tension: 0, shake: 0, tugs: 0, actor: a, flyRope: null, bannerT: 0,
    hand3: new THREE.Vector3(), mouth3: new THREE.Vector3(),
    start() {
      if (a.noFloorClamp && a.baseT) { a.baseT = 0; a.noFloorClamp = false; }
      a.plan([{ type: 'goto', x: A.x, z: A.z, run: true, stop: 0.05, tag: 'tug', ignoreFinger: true, face: 'camera' },
        { type: 'do', tag: 'tug', fn: (x) => { x.setCarry('rope_end', knotProxy()); x.carryOwned = true; env.sfx('yip'); x.hop(60); } }]);
      this.task = { type: 'pose', pose: 'bow', dur: Infinity, tag: 'tug', expression: 'excited', tailWag: 1, face: 'camera', ignoreFinger: true, lookAt: () => this.look(), noTurn: true };
      a.queue(this.task);
      // live framing on the dog (it may still be trotting over from across the room) and the tug spot
      if (env.shot) env.shot('tug', a, { body: 'whole', fill: 0.5, fillW: 0.6, pitch: 0.3, item: x => Math.hypot(x.x - A.x, x.z - A.z) > 0.35 ? [new THREE.Vector3(A.x, 0.02, A.z)] : [] });
      else env.focus({ target: [A.x, a.h * 0.7, A.z], dist: env.fit(a.h * 1.4 + 0.3), pitch: 0.32 }, 0.8);
    },
    look() { return this.hand3; },
    ready() { return a.carry === 'rope_end' && a.isDoing('tug') && a.cur === this.task; },
    mouthS() { a.mouth(this.mouth3); return gfx.toLogical(this.mouth3); },
    down(p) {
      if (this.over) return false;
      if (!this.ready()) { this.pending = { x: p.x, y: p.y }; return true; }
      // forgiving: a press anywhere in the room view takes the rope end into your hand
      if (Math.hypot(p.x - this.handS.x, p.y - this.handS.y) < 140 || (p.y > HUD_H && p.y < env.bottom())) { this.grab(p); return true; }
      return false;
    },
    grab(p) { this.grabbed = true; this.pending = null; if (!this.started) { this.started = true; env.sfx('bark'); } this.move(p); },
    move(p) { if (this.pending) { this.pending = { x: p.x, y: p.y }; return; } if (!this.grabbed) return; this.handS.x = clamp(p.x, 30, W - 30); this.handS.y = clamp(p.y, HUD_H + 60, env.bottom() - 30); },
    up() { this.grabbed = false; this.pending = null; },
    update(dt) {
      this.t += dt; this.bannerT += dt;
      if (this.flyRope) { this.flyRope.t += dt; if (this.flyRope.t > 0.5) this.flyRope = null; }
      const ms = this.mouthS();
      if (!this.grabbed && !this.started) { this.handS.x = clamp(ms.x - 150, 40, W - 40); this.handS.y = clamp(ms.y + 90, HUD_H + 60, env.bottom() - 40); }
      this.hand3.copy(env.rayPoint(this.handS, env.camera.position.distanceTo(this.mouth3) * 0.62));
      this.drawRope(dt);
      if (this.over || !this.ready()) return;
      if (this.pending) this.grab(this.pending);
      const dist = Math.hypot(ms.x - this.handS.x, ms.y - this.handS.y);
      this.tension = clamp((dist - 120) / 110, 0, 1.6);
      this.yankIn -= dt;
      if (this.yankIn <= 0 && this.started) {
        this.yankIn = yankEvery(); this.yank = 0.45;
        env.sfx(Math.random() < 0.6 ? 'growlPlay' : 'bark'); a.squashImpulse(0.15);
        env.fx.text3(this.mouth3.clone().setY(this.mouth3.y + 0.1), ['Grrr!', 'Rrrr!', 'Grrrr!', 'Rrff!'][Math.floor(Math.random() * 4)], '#c8644a', 28 + this.tension * 6);
        if (this.grabbed) { this.tugs++; a.dog.needs.fun = clamp(a.dog.needs.fun + 2); a.dog.needs.energy = clamp(a.dog.needs.energy - 0.6); }
      }
      this.yank = Math.max(0, this.yank - dt);
      const yanking = this.yank > 0 ? 1 : 0;
      this.shake = Math.max(yanking, this.shake - dt * 2.5) + (this.grabbed ? 0.15 : 0);
      const player = this.grabbed ? Math.min(1.9, this.tension * 1.6) : 0;
      const pluck = (a.dog.personality?.playful ?? 0.5);
      const dogF = this.started ? (0.32 + pluck * 0.2 + yanking * 1.5) * (a.dog.needs.energy < 25 ? 0.7 : 1) : 0;
      if (this.started) this.m = clamp(this.m + (dogF - player) * dt * 0.42, -1, 1);
      // dragged toward you as you win, braced and leaning back, head shaking in the yanks
      const ca = camA(), back = 0.1 + this.m * 0.22 + yanking * 0.05;
      const tx = A.x - Math.sin(ca) * back, tz = A.z - Math.cos(ca) * back;
      a.x += (tx - a.x) * Math.min(1, dt * 6); a.z += (tz - a.z) * Math.min(1, dt * 6);
      a.leanT = -(0.06 + this.tension * 0.1 + yanking * 0.08);
      a.wiggle = Math.max(a.wiggle, yanking * 0.25);
      if (yanking && Math.random() < dt * 20) env.fx.spawn3('dust', _v.set(a.x + R(-0.1, 0.1), 0.01, a.z + R(-0.1, 0.1)), { v: [R(-0.2, 0.2), R(0.05, 0.2), R(-0.2, 0.2)], life: 0.5, size: 12 });
      this.task.pose = 'bow'; this.task.expression = yanking ? 'excited' : 'happy';
      if (this.m <= -1) this.finish(false);
      else if (this.m >= 1) this.finish(true);
      else if (this.started && this.t > 28) this.finish(this.m > 0);
    },
    drawRope() {
      const has = a.carry === 'rope_end';
      rope.visible = knot.visible = has && !this.flyRope;
      if (!rope.visible) return;
      a.mouth(this.mouth3);
      const e = this.hand3, m = this.mouth3, taut = clamp(this.tension, 0, 1);
      const mid = e.clone().add(m).multiplyScalar(0.5); mid.y -= (1 - taut) * 0.12 * size;
      const vib = taut * Math.sin(this.t * 70) * 0.006; mid.y += vib;
      const curve = new THREE.QuadraticBezierCurve3(m.clone(), mid, e.clone());
      rope.geometry.dispose();
      rope.geometry = new THREE.TubeGeometry(curve, 20, (0.014 - taut * 0.004) * size, 6, false);
      const uv = rope.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 6);
      knot.position.copy(e); knot.scale.setScalar(0.03 * size);
    },
    finish(dogWins) {
      this.over = true; this.winner = dogWins ? 'dog' : 'you'; this.bannerT = 0; this.grabbed = false;
      a.dog.bond = clamp(a.dog.bond + 2.5 * (1 - a.dog.bond / 130));
      a.dog.needs.fun = clamp(a.dog.needs.fun + 8);
      env.sfx('success');
      a.head(_v); env.fx.hearts3(_v, 5, true);
      env.fx.burst3('star', _v, 12, { speed: [0.5, 1.2], size: 24, life: 1.2 });
      a.leanT = 0; a.lean = 0;
      if (dogWins) {
        this.flyRope = { t: 0, from: { ...this.handS }, to: this.mouthS() };
        env.sfx('bark');
        // a little victory loop on the open floor around the tug spot, on the camera's side of the room (never
        // behind the table or the plant), so you see it prance with its prize
        const ca = camA(), sx = Math.cos(ca), sz = -Math.sin(ca), L = 0.45 + a.len * 0.4;
        const pt = (u, v) => ({ x: clamp(A.x + sx * u + Math.sin(ca) * v, ROOM.stage.x0, ROOM.stage.x1), z: clamp(A.z + sz * u + Math.cos(ca) * v, ROOM.stage.z0, ROOM.stage.z1) });
        const p1 = pt(-L, 0.05), p2 = pt(L, -0.05);
        a.plan([{ type: 'do', toy: true, fn: x => x.hop(140) }, { type: 'goto', x: p1.x, z: p1.z, run: true, expression: 'excited', tailWag: 1, speedMul: 1.1, noAvoid: true },
          { type: 'pose', pose: 'stand', dur: 0.6, wiggle: 0.6, expression: 'excited', tailWag: 1, face: 'camera' },
          { type: 'goto', x: p2.x, z: p2.z, run: true, expression: 'excited', tailWag: 1, speedMul: 1.1, noAvoid: true },
          { type: 'do', fn: x => { x.setCarry(null); } }, { type: 'pose', pose: 'bow', dur: 0.9, expression: 'excited', tailWag: 1, face: 'camera' }]);
      } else {
        this.flyRope = { t: 0, from: this.mouthS(), to: { ...this.handS } };
        a.setCarry(null);
        a.mouth(_v); env.fx.spawn3('poof', _v, { life: 0.5, size: 30 });
        a.plan([{ type: 'do', fn: x => { x.hop(70); x.squashImpulse(0.4); } }, { type: 'pose', pose: 'sit', dur: 0.4, expression: 'curious', tailWag: 0.5, face: 'camera' },
          { type: 'pose', pose: 'bow', dur: 1.2, expression: 'excited', tailWag: 1, onStart: () => env.sfx('yip'), face: 'camera' }, { type: 'pose', pose: 'sit', dur: 1.5, expression: 'happy', tailWag: 1, face: 'camera' }]);
      }
      env.save();
      return dogWins;
    },
    draw2d(ctx) {
      const t = this.t, L = { floorTop: HUD_H + 70 };
      const my = L.floorTop - 20, mw = 250, mx = W / 2 - mw / 2;
      if (this.started || this.over) {
        ctx.save();
        ctx.fillStyle = 'rgba(255,246,234,0.92)'; rr(ctx, mx - 70, my - 22, mw + 140, 44, 22); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.fillStyle = '#cfe9d2'; rr(ctx, mx, my - 7, mw / 2, 14, 7); ctx.fill();
        ctx.fillStyle = '#f7c6b5'; rr(ctx, mx + mw / 2, my - 7, mw / 2, 14, 7); ctx.fill();
        ctx.fillStyle = PAL.cocoa; ctx.fillRect(W / 2 - 1.5, my - 10, 3, 20);
        ctx.font = font(15, 900); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#4a7fd8'; ctx.fillText('YOU', mx - 36, my + 1);
        ctx.fillStyle = PAL.terracotta; ctx.fillText(a.dog.name.length > 7 ? a.dog.name.slice(0, 6).toUpperCase() + '.' : a.dog.name.toUpperCase(), mx + mw + 36, my + 1, 64);
        const kx = W / 2 + this.m * mw / 2 + (this.yank > 0 ? Math.sin(t * 50) * 3 : 0);
        ctx.fillStyle = '#4a7fd8'; ctx.beginPath(); ctx.arc(kx, my, 12, 0, 7); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.stroke();
        ctx.restore();
      }
      if (this.flyRope) { const f = this.flyRope, k = Math.min(1, f.t / 0.45); drawGrip(ctx, f.from.x + (f.to.x - f.from.x) * k, f.from.y + (f.to.y - f.from.y) * k - Math.sin(k * Math.PI) * 90, 0.8, k * 9); }
      if (this.over) {
        if (this.winner === 'you' && !this.flyRope) drawGrip(ctx, this.handS.x, this.handS.y + 6, 1.1);
        const k = Math.min(1, this.bannerT * 5), s = 0.6 + 0.4 * k + Math.sin(Math.min(1, this.bannerT * 4) * Math.PI) * 0.12;
        ctx.save(); ctx.translate(W / 2, HUD_H + 70); ctx.scale(s, s); ctx.globalAlpha = Math.min(1, k * 2);
        ctx.fillStyle = this.winner === 'you' ? '#4a7fd8' : PAL.coral; rr(ctx, -170, -36, 340, 72, 36); ctx.fill();
        ctx.strokeStyle = PAL.white; ctx.lineWidth = 4; ctx.stroke();
        ctx.font = font(32, 900); ctx.fillStyle = PAL.white; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(this.winner === 'you' ? 'You win!' : `${a.dog.name} wins!`, 0, -4);
        ctx.font = font(15, 800); ctx.fillText(this.winner === 'you' ? 'Strong grip! Good game!' : 'Victory lap with the rope!', 0, 22);
        ctx.restore();
        return;
      }
      if (!this.ready()) return;
      const e = this.handS;
      if (!this.grabbed) {
        const g = ctx.createRadialGradient(e.x, e.y, 4, e.x, e.y, 50); g.addColorStop(0, 'rgba(255,246,200,0.8)'); g.addColorStop(1, 'rgba(255,246,200,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(e.x, e.y, 50 + Math.sin(t * 5) * 4, 0, 7); ctx.fill();
      } else drawGrip(ctx, e.x, e.y + 6, 1.05 + clamp(this.tension, 0, 1) * 0.05);
    },
    dispose() {
      if (a.carry === 'rope_end') a.setCarry(null);
      for (const m of [rope, knot]) { env.scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
      if (ropeMat.map) ropeMat.map.dispose();
    },
  };
  // the dog's end of the rope: a knot in its mouth
  function knotProxy() { const m = new THREE.Mesh(new THREE.SphereGeometry(0.024 * size, 10, 8), new THREE.MeshStandardMaterial({ color: '#e05d5d', roughness: 0.8 })); return m; }
  return tug;
}
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
