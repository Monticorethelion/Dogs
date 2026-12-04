// Toys in the room: fling-to-throw physics with fetch, and rope tug-of-war.
import { W } from '../config.js';
import { clamp } from '../state.js';
import { drawToy } from '../room.js';
import { PAL, font } from '../ui.js';
import { drawGrip } from './closeup.js';
import { HUD_H } from './hud.js';

const R = (a, b) => a + Math.random() * (b - a);
const TOY_PHYS = {
  ball: { g: 1500, bounce: 0.6, fric: 1.6, squeak: false },
  disc: { g: 520, bounce: 0.25, fric: 3.5, squeak: false, float: true },
  squeaky: { g: 1500, bounce: 0.42, fric: 2.4, squeak: true },
};

// ---------------------------------------------------------------- throwable toy + fetch
export function createThrow(env, id) {
  // env: { L, fx, sfx, now(), actors(), active(), toast, save, time() }
  const ph = TOY_PHYS[id] || TOY_PHYS.ball;
  const L = env.L();
  const hand = () => ({ x: W / 2 - 140, y: env.L().bottom - 36 });
  const toy = {
    id, ph, x: hand().x, y: hand().y, z: 34, vx: 0, vy: 0, vz: 0, rot: 0, state: 'hand', carrier: null, samples: [], fetches: 0, lastBounce: 0,
    grabbedAt: null, offering: null, offerT: 0,
    near(p) { const sy = this.y - this.z; return Math.hypot(p.x - this.x, p.y - sy) < 60; },
    // the dog sits up big at the glass holding the toy out: tap or drag it out of its mouth
    mouthPt(a) { const m = a.mouth(env.now()), front = a.turn >= 1; return { x: m.x + (front ? 0 : a.facing * 4), y: m.y + (front ? 10 : 4) * a.scale }; },
    offer(a) { if (this.carrier !== a) return; this.offering = a; this.offerT = 0; env.sfx('yip'); a.squashImpulse(0.2); a.emote('ball', 1.2); },
    take(a, p) {
      this.offering = null; a.carry = null; this.carrier = null;
      this.state = 'held'; this.samples = [{ x: p.x, y: p.y, t: env.time() }]; this.grabbedAt = { x: p.x, y: p.y };
      this.x = p.x; this.y = p.y + 30; this.z = 30;
      env.sfx(ph.squeak ? 'squeak' : 'pop'); this.squash = 1;
      this.reward(a);
      a.plan([{ type: 'pose', pose: 'sit', dur: 1.6, tag: 'near', ignoreFinger: true, expression: 'excited', tailWag: 1, lookAt: () => ({ x: this.x, y: this.y - this.z }), onStart: x => { x.hop(70); env.sfx('bark'); } }]);
    },
    down(p) {
      if (this.state === 'carried' && this.offering && this.offering === this.carrier) {
        const a = this.offering, m = this.mouthPt(a);
        if (Math.hypot(p.x - m.x, p.y - m.y) < Math.max(60, 26 * a.scale)) { this.take(a, p); return true; }
        return false;
      }
      if (this.state === 'hand' || (this.state === 'ground' && !this.chasers().length)) {
        if (!this.near(p)) return false;
        this.state = 'held'; this.samples = [{ x: p.x, y: p.y, t: env.time() }]; this.grabbedAt = { x: p.x, y: p.y };
        this.x = p.x; this.y = p.y + 30; this.z = 30;
        if (ph.squeak) { env.sfx('squeak'); this.squash = 1; for (const a of env.actors()) a.look({ x: p.x, y: p.y }, 1.5); }
        return true;
      }
      return false;
    },
    move(p) {
      if (this.state !== 'held') return;
      this.samples.push({ x: p.x, y: p.y, t: env.time() }); if (this.samples.length > 8) this.samples.shift();
      this.x = p.x; this.y = Math.max(env.L().floorTop + 30, p.y + 30); this.z = 30;
    },
    up(p) {
      if (this.state !== 'held') return;
      const s = this.samples, a0 = s[0], a1 = s[s.length - 1];
      const dt = Math.max(a1.t - a0.t, 0.016 * (s.length - 1), 0.03);
      let vx = (a1.x - a0.x) / dt, vy = (a1.y - a0.y) / dt; const sp = Math.hypot(vx, vy);
      if (sp < 250 || vy > 0 && sp < 600) { // a tap or weak flick: squeak / drop back in the hand
        this.state = 'hand'; const h = hand(); this.x = h.x; this.y = h.y; this.z = 34;
        if (ph.squeak) { env.sfx('squeak'); this.squash = 1; const a = env.active(); if (a && !a.busy()) { a.emote('!', 1.2); a.hop(70); } }
        return;
      }
      const k = Math.min(1, 1700 / sp); vx *= k; vy *= k;
      this.vx = vx * 0.75; this.vy = vy * 0.5; this.vz = Math.min(620, Math.hypot(vx, vy) * 0.36) * (ph.float ? 0.55 : 1);
      this.state = 'air'; this.rotV = vx * 0.02; this.groundT = 0; this.reChased = false;
      env.sfx('whistle');
      this.startChase();
    },
    chasers() { return env.actors().filter(a => a.isDoing('fetch')); },
    startChase() {
      const act = env.active();
      if (env.nearDown) env.nearDown(null, true); // whoever was up close shrinks back and joins the chase
      let lane = 0;
      for (const a of env.actors()) {
        if (a.isDoing('held') || a.isDoing('bath')) continue;
        if (a.dog.hiding) { a.plan([{ type: 'pose', pose: 'lie', dur: 2, expression: 'sad', tailWag: 0, tag: 'hide' }]); continue; } // too scared to play
        const keen = a === act ? 1 : (a.dog.needs.energy / 100) * (0.3 + (a.dog.personality?.energy ?? 0.5)) * 0.8;
        if (a.dog.needs.energy < 10 && a !== act) continue;
        if (Math.random() > keen) { a.plan([{ type: 'pose', pose: 'sit', dur: 1.5, lookAt: () => ({ x: this.x, y: this.y - this.z }), expression: 'curious' }]); continue; }
        const delay = a === act ? 0.12 : R(0.35, 0.7);
        // the selected dog gets first go: the others trail behind and hang back while it's chasing
        const mine = a === act, hangBack = () => !mine && act && act.isDoing('fetch') && (this.groundT || 0) < 2.5;
        const side = mine ? 0 : (lane++ % 2 ? 1 : -1) * (1 + Math.floor(lane / 2) * 0.6); // the others fan out to either side
        const tgt = () => {
          if (this.state !== 'air' && this.state !== 'ground') return null;
          if (!hangBack()) return { x: this.x - Math.sign(this.x - a.x) * 10, y: this.y };
          const bw = a.bounds(env.now()).w;
          return { x: clamp(this.x + side * (bw + 70), 50, W - 50), y: this.y + side * 30 };
        };
        a.plan([
          { type: 'pose', pose: 'stand', dur: delay, expression: 'excited', tailWag: 1, lookAt: () => ({ x: this.x, y: this.y - this.z }), tag: 'fetch', onStart: x => x.squashImpulse(0.2) },
          { type: 'follow', target: tgt, run: true, stop: () => hangBack() ? 30 : 12, speedMul: mine ? 1.05 : 0.85, dur: 12, expression: 'excited', tailWag: 1, tag: 'fetch', ignoreFinger: true,
            lookAt: () => ({ x: this.x, y: this.y - this.z }),
            onTick: undefined, until: (x) => this.tryCatch(x) },
        ]);
      }
    },
    tryCatch(a) {
      if (this.state !== 'air' && this.state !== 'ground') return true;
      const act = env.active();
      if (a !== act && act && act.isDoing('fetch') && (this.groundT || 0) < 2.5) return false; // the selected dog has priority
      const m = a.mouth(env.now());
      const d = Math.hypot(m.x - this.x, (a.y - this.y) * 1.5);
      if (d < 46 * a.scale + 10 && this.z < (ph.float ? 110 : 40)) {
        const aerial = this.z > 30;
        this.state = 'carried'; this.carrier = a; a.carry = this.id;
        if (a !== act) { env.fx.spawn('text', m.x, m.y - 70, { text: `${a.dog.name} got it first!`, vy: -40, life: 1.6, size: 24, color: '#c8644a' }); }
        env.sfx(ph.squeak ? 'squeak' : 'pop'); if (aerial) { a.hop(170); env.fx.spawn('text', m.x, m.y - 40, { text: 'Nice catch!', vy: -50, life: 1.3, size: 24, color: '#4a7fd8' }); }
        for (const o of env.actors()) if (o !== a && o.isDoing('fetch')) o.plan([{ type: 'pose', pose: 'bow', dur: 0.6, expression: 'excited', tailWag: 1, lookAt: () => a.head(env.now()) }, { type: 'pose', pose: 'sit', dur: 1.2, lookAt: () => a.head(env.now()) }]);
        // proud trot right up to the front edge, then sit up big at the glass and hold it out for you
        const self = this;
        a.plan([{ type: 'pose', pose: 'stand', dur: 0.25, expression: 'excited', tailWag: 1, tag: 'fetch' },
          { type: 'do', tag: 'fetch', fn: x => { if (env.nearUp) env.nearUp(x, { x: W / 2 + 50, expression: 'excited', onArrive: y => self.offer(y) }); else self.drop(x); } }]);
        return true;
      }
      return false;
    },
    drop(a) {
      a.carry = null; this.carrier = null; this.offering = null;
      const h = hand(); this.state = 'hand'; this.x = h.x + 20; this.y = h.y; this.z = 60; this.vz = 0;
      this.reward(a);
    },
    reward(a) {
      this.fetches++;
      const sat = a.memo.fetchSat || 0, dim = 1 / (1 + sat);
      a.memo.fetchSat = sat + 0.35;
      a.dog.needs.fun = clamp(a.dog.needs.fun + 18 * dim);
      a.dog.bond = clamp(a.dog.bond + 3 * dim * (1 - a.dog.bond / 130));
      a.dog.needs.energy = clamp(a.dog.needs.energy - 3);
      const hd = a.head(env.now());
      env.fx.hearts(hd.x, hd.y - 10, 3, true);
      env.fx.spawn('text', hd.x, hd.y - 60, { text: this.fetches === 1 ? 'Good fetch!' : ['Again!', 'Good dog!', 'Woohoo!', 'Super!'][this.fetches % 4], vy: -50, life: 1.4, size: 26, color: '#c8644a' });
      env.fx.burst('sparkle', this.x, this.y - this.z, 5, { speed: [40, 120], size: 16 });
      env.sfx('success');
      if (a.dog.needs.energy < 25) { a.emote('sleep', 2.5); env.toast(`${a.dog.name} is getting sleepy...`); }
      env.save();
    },
    update(dt) {
      this.squash = Math.max(0, (this.squash || 0) - dt * 4);
      const L = env.L();
      if (this.offering) {
        this.offerT += dt;
        if (this.state !== 'carried' || this.carrier !== this.offering) this.offering = null;
        else if (this.offerT > 9) { const a = this.offering; this.drop(a); a.emote('?', 1.2); } // you didn't take it: it drops it at your feet
      }
      if (this.state === 'hand') { const h = hand(); this.x += (h.x - this.x) * Math.min(1, dt * 8); this.y += (h.y - this.y) * Math.min(1, dt * 8); this.z += (34 + Math.sin(env.time() * 3) * 4 - this.z) * Math.min(1, dt * 8); return; }
      if (this.state === 'carried') { const a = this.carrier; if (!a || !a.carry) { this.state = 'ground'; } else { const m = a.mouth(env.now()); this.x = m.x; this.y = a.y + 1; this.z = a.y - m.y; } return; }
      if (this.state !== 'air' && this.state !== 'ground') return;
      this.vz -= ph.g * dt; this.z += this.vz * dt;
      this.x += this.vx * dt; this.y += this.vy * dt; this.rot += (this.rotV || 0) * dt;
      if (ph.float && this.state === 'air') { this.vx *= Math.exp(-0.4 * dt); this.vy *= Math.exp(-0.4 * dt); }
      if (this.x < 26) { this.x = 26; this.vx = Math.abs(this.vx) * 0.6; this.bounced(); }
      if (this.x > W - 26) { this.x = W - 26; this.vx = -Math.abs(this.vx) * 0.6; this.bounced(); }
      if (this.y < L.floorTop + 22) { this.y = L.floorTop + 22; this.vy = Math.abs(this.vy) * 0.55; this.bounced(); }
      if (this.y > L.bottom - 8) { this.y = L.bottom - 8; this.vy = -Math.abs(this.vy) * 0.55; }
      if (this.z <= 0) {
        this.z = 0;
        if (this.vz < -120) { this.vz = -this.vz * ph.bounce; this.bounced(true); }
        else { this.vz = 0; this.state = 'ground'; }
      }
      if (this.state === 'ground' && this.groundT > 2.5 && !this.reChased && !this.chasers().length) { this.reChased = true; this.startChase(); } // nobody went: try again
      if (this.state === 'ground') { this.groundT = (this.groundT || 0) + dt; const f = Math.exp(-ph.fric * dt); this.vx *= f; this.vy *= f; this.rotV = (this.rotV || 0) * f; }
    },
    bounced(floor) {
      if (env.time() - this.lastBounce < 0.08) return; this.lastBounce = env.time();
      this.squash = 1;
      env.sfx(ph.squeak ? 'squeak' : 'pop');
      if (floor) env.fx.burst('dust', this.x, this.y, 3, { speed: [20, 60], angle: -Math.PI / 2, spread: 2.5, life: 0.5, size: 12 });
    },
    sortY() { return this.state === 'carried' && this.carrier ? this.carrier.y + 0.5 : this.y; },
    draw(ctx) {
      if (this.state === 'carried') { // drawn by the carrier's mouth
        const a = this.carrier; if (!a) return; const m = this.mouthPt(a), front = a.turn >= 1;
        if (this.offering === a) { // pulsing "take it" glow
          const r = Math.max(30, 15 * a.scale) * (1 + 0.08 * Math.sin(env.time() * 6));
          const g = ctx.createRadialGradient(m.x, m.y, r * 0.3, m.x, m.y, r * 1.5); g.addColorStop(0, 'rgba(255,246,200,0.75)'); g.addColorStop(1, 'rgba(255,246,200,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m.x, m.y, r * 1.5, 0, 7); ctx.fill();
          ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 4; ctx.setLineDash([10, 9]); ctx.lineDashOffset = -env.time() * 30;
          ctx.beginPath(); ctx.arc(m.x, m.y, r * 1.15, 0, 7); ctx.stroke(); ctx.restore();
        }
        drawToy(ctx, this.id, m.x, m.y, a.scale * (front ? 0.72 : 1.05), front ? 0 : a.facing * 0.2); return;
      }
      const sy = this.y - this.z, s = 1.15 * (0.85 + 0.3 * (this.y - L.floorTop) / (L.bottom - L.floorTop));
      // shadow
      ctx.fillStyle = `rgba(59,42,34,${0.22 * Math.max(0.25, 1 - this.z / 300)})`;
      ctx.beginPath(); ctx.ellipse(this.x, this.y, 13 * s * Math.max(0.5, 1 - this.z / 400), 4.5 * s, 0, 0, 7); ctx.fill();
      ctx.save(); ctx.translate(this.x, sy);
      const q = this.squash || 0; ctx.scale(1 + q * 0.25, 1 - q * 0.2);
      if (this.state === 'hand' || this.state === 'held') { // a soft glow says "grab me"
        const g = ctx.createRadialGradient(0, 0, 6, 0, 0, 40); g.addColorStop(0, 'rgba(255,246,200,0.6)'); g.addColorStop(1, 'rgba(255,246,200,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 40, 0, 7); ctx.fill();
      }
      drawToy(ctx, this.id, 0, 0, s * (this.state === 'held' ? 1.25 : 1), this.rot);
      ctx.restore();
    },
  };
  return toy;
}

// ---------------------------------------------------------------- rope tug
export function createTug(env) {
  // Tug of war: the dog braces backwards, shakes its head and growls in yanks; you drag the knot away.
  // A meter runs from -1 (you win) to +1 (the dog wins).
  const L = env.L();
  const a = env.active();
  // mid-floor, well away from the bowls in the front corners; the dog plays big (zoom, see home.update)
  const anchorX = W / 2 + 100, anchorY = L.walkY1 - 78;
  const yankEvery = () => R(0.9, 1.7) * (a.dog.needs.energy < 30 ? 1.5 : 1);
  const tug = {
    hand: { x: W / 2 - 120, y: anchorY - 60 }, grabbed: false, pending: null, started: false, over: false, winner: null, t: 0, overT: 0,
    m: 0, yank: 0, yankIn: 1.2, tension: 0, shake: 0, tugs: 0, anchorX, actor: a, flyRope: null, bannerT: 0, actorFree: false,
    start() {
      a.plan([{ type: 'goto', x: anchorX, y: anchorY, run: true, stop: 6, tag: 'tug', ignoreFinger: true },
        { type: 'do', fn: (x) => { x.facing = -1; x.carry = 'rope'; env.sfx('yip'); x.hop(60); } }]);
      this.task = { type: 'pose', pose: 'bow', dur: Infinity, tag: 'tug', expression: 'excited', tailWag: 1, face: -1, ignoreFinger: true, lookAt: () => this.look() };
      a.queue(this.task);
    },
    look() { const s = Math.sin(this.t * 24) * this.shake; return { x: this.hand.x, y: this.hand.y + s * 160 }; },
    ready() { return a.carry === 'rope' && a.isDoing('tug'); },
    mouth() { // anchor mouth, rotated with the actor's lean around its feet
      const m = a.mouth(env.now()), c = Math.cos(a.lean), s = Math.sin(a.lean), dx = m.x - a.x, dy = m.y - a.y;
      return { x: a.x + dx * c - dy * s, y: a.y + dx * s + dy * c };
    },
    // grabs are accepted at once: before the dog is ready the grab waits and takes the knot as soon as it is offered
    down(p) {
      if (this.over) return false;
      if (!this.ready()) { this.pending = { x: p.x, y: p.y }; return true; }
      if (Math.hypot(p.x - this.hand.x, p.y - this.hand.y) < 130) { this.grab(p); return true; }
      return false;
    },
    grab(p) { this.grabbed = true; this.pending = null; if (!this.started) { this.started = true; env.sfx('bark'); } this.move(p); },
    move(p) { if (this.pending) { this.pending = { x: p.x, y: p.y }; return; } if (!this.grabbed) return; this.hand.x = clamp(p.x, 30, W - 30); this.hand.y = clamp(p.y, L.floorTop, L.bottom - 40); },
    up() { this.grabbed = false; this.pending = null; },
    update(dt) {
      this.t += dt; this.bannerT += dt;
      if (this.flyRope) { this.flyRope.t += dt; if (this.flyRope.t > 0.5) this.flyRope = null; }
      if (this.over || !this.ready()) return;
      if (this.pending) this.grab(this.pending);
      const m = this.mouth();
      const dist = Math.hypot(m.x - this.hand.x, m.y - this.hand.y);
      this.tension = clamp((dist - 120) / 110, 0, 1.6);
      // the dog yanks in bursts
      this.yankIn -= dt;
      if (this.yankIn <= 0 && this.started) {
        this.yankIn = yankEvery(); this.yank = 0.45;
        env.sfx(Math.random() < 0.6 ? 'growlPlay' : 'bark'); a.squashImpulse(0.15);
        const g = ['Grrr!', 'Rrrr!', 'Grrrr!', 'Rrff!'][Math.floor(Math.random() * 4)];
        env.fx.spawn('text', m.x + R(-10, 30), m.y - 50, { text: g, vy: -70, life: 0.9, size: 30 + this.tension * 6, color: '#c8644a' });
        if (this.grabbed) { this.tugs++; a.dog.needs.fun = clamp(a.dog.needs.fun + 2); a.dog.needs.energy = clamp(a.dog.needs.energy - 0.6); }
      }
      this.yank = Math.max(0, this.yank - dt);
      const yanking = this.yank > 0 ? 1 : 0;
      this.shake = Math.max(yanking * 1, this.shake - dt * 2.5) + (this.grabbed ? 0.15 : 0);
      // forces
      const player = this.grabbed ? Math.min(1.9, this.tension * 1.6) : 0;
      const pluck = (a.dog.personality?.playful ?? 0.5);
      const dogF = this.started ? (0.32 + pluck * 0.2 + yanking * 1.5) * (a.dog.needs.energy < 25 ? 0.7 : 1) : 0;
      if (this.started) this.m = clamp(this.m + (dogF - player) * dt * 0.42, -1, 1);
      // body: dragged toward you as you win, braced and leaning back
      const tx = anchorX + this.m * 80 + yanking * 16;
      a.x += (tx - a.x) * Math.min(1, dt * 6);
      a.leanT = 0.08 + this.tension * 0.12 + yanking * 0.1; // facing left: positive = leaning back
      if (yanking && Math.random() < dt * 20) env.fx.spawn('dust', a.x + R(10, 40), a.y, { vx: R(20, 80), vy: R(-40, -10), life: 0.5, size: 12 });
      a.wiggle = Math.max(a.wiggle, yanking * 0.2);
      this.task.pose = 'bow'; this.task.expression = yanking ? 'excited' : 'happy';
      if (this.m <= -1) this.finish(false);
      else if (this.m >= 1) this.finish(true);
      else if (this.started && this.t > 28) this.finish(this.m > 0);
    },
    finish(dogWins) {
      this.over = true; this.winner = dogWins ? 'dog' : 'you'; this.bannerT = 0; this.grabbed = false;
      a.dog.bond = clamp(a.dog.bond + 2.5 * (1 - a.dog.bond / 130));
      a.dog.needs.fun = clamp(a.dog.needs.fun + 8);
      env.sfx('success');
      const h = a.head(env.now()), m = this.mouth();
      env.fx.hearts(h.x, h.y - 10, 5, true);
      env.fx.burst('star', W / 2, L.floorTop + 120, 16, { speed: [120, 320], size: 26, life: 1.2 });
      a.leanT = 0; a.lean = 0;
      if (dogWins) {
        this.flyRope = { t: 0, from: { ...this.hand }, to: m }; // yanked out of your hand
        env.sfx('bark');
        a.plan([{ type: 'do', fn: x => x.hop(140) }, { type: 'goto', x: R(300, 470), y: L.walkY0 + 70, run: true, expression: 'excited', tailWag: 1, speedMul: 1.2 },
          { type: 'pose', pose: 'stand', dur: 0.6, wiggle: 0.6, expression: 'excited', tailWag: 1 },
          { type: 'goto', x: R(80, 260), y: L.walkY1 - 60, run: true, expression: 'excited', tailWag: 1, speedMul: 1.2 },
          { type: 'do', fn: x => { x.carry = null; } }, { type: 'pose', pose: 'bow', dur: 0.9, expression: 'excited', tailWag: 1 }]);
      } else {
        this.flyRope = { t: 0, from: m, to: { ...this.hand } }; // the dog lets go
        a.carry = null;
        env.fx.spawn('poof', m.x, m.y, { life: 0.5, size: 30 });
        a.plan([{ type: 'do', fn: x => { x.hop(70); x.squashImpulse(0.4); } }, { type: 'pose', pose: 'sit', dur: 0.4, expression: 'curious', tailWag: 0.5 },
          { type: 'pose', pose: 'bow', dur: 1.2, expression: 'excited', tailWag: 1, onStart: () => env.sfx('yip') }, { type: 'pose', pose: 'sit', dur: 1.5, expression: 'happy', tailWag: 1 }]);
      }
      env.save();
      return dogWins;
    },
    draw(ctx) {
      const t = this.t;
      // tug meter under the HUD
      const my = L.floorTop - 40, mw = 250, mx = W / 2 - mw / 2;
      if (this.started || this.over) {
        ctx.save();
        ctx.fillStyle = 'rgba(255,246,234,0.92)'; roundRectP(ctx, mx - 70, my - 22, mw + 140, 44, 22); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.fillStyle = '#cfe9d2'; roundRectP(ctx, mx, my - 7, mw / 2, 14, 7); ctx.fill();
        ctx.fillStyle = '#f7c6b5'; roundRectP(ctx, mx + mw / 2, my - 7, mw / 2, 14, 7); ctx.fill();
        ctx.fillStyle = PAL.cocoa; ctx.fillRect(W / 2 - 1.5, my - 10, 3, 20);
        ctx.font = font(15, 900); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#4a7fd8'; ctx.fillText('YOU', mx - 36, my + 1);
        ctx.fillStyle = PAL.terracotta; ctx.fillText(a.dog.name.length > 7 ? a.dog.name.slice(0, 6).toUpperCase() + '.' : a.dog.name.toUpperCase(), mx + mw + 36, my + 1, 64);
        const kx = W / 2 + this.m * mw / 2 + (this.yank > 0 ? Math.sin(t * 50) * 3 : 0);
        ctx.fillStyle = '#4a7fd8'; ctx.beginPath(); ctx.arc(kx, my, 12, 0, 7); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.arc(kx - 4, my - 4, 4, 0, 7); ctx.fill();
        ctx.restore();
      }
      if (this.flyRope) { const f = this.flyRope, k = Math.min(1, f.t / 0.45); drawToy(ctx, 'rope', f.from.x + (f.to.x - f.from.x) * k, f.from.y + (f.to.y - f.from.y) * k - Math.sin(k * Math.PI) * 90, 1.6, k * 9); }
      if (this.over) {
        if (this.winner === 'you' && !this.flyRope) { drawToy(ctx, 'rope', this.hand.x, this.hand.y, 1.6, Math.sin(t * 6) * 0.3); drawFist(ctx, this.hand.x, this.hand.y + 6, 1.1); }
        const k = Math.min(1, this.bannerT * 5), s = 0.6 + 0.4 * k + Math.sin(Math.min(1, this.bannerT * 4) * Math.PI) * 0.12;
        const by = HUD_H + 58; // up on the wall, clear of the dogs on the floor
        ctx.save(); ctx.translate(W / 2, by); ctx.scale(s, s); ctx.globalAlpha = Math.min(1, k * 2);
        ctx.fillStyle = this.winner === 'you' ? '#4a7fd8' : PAL.coral; roundRectP(ctx, -170, -36, 340, 72, 36); ctx.fill();
        ctx.strokeStyle = PAL.white; ctx.lineWidth = 4; ctx.stroke();
        ctx.font = font(32, 900); ctx.fillStyle = PAL.white; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(this.winner === 'you' ? 'You win!' : `${a.dog.name} wins!`, 0, -4);
        ctx.font = font(15, 800); ctx.fillText(this.winner === 'you' ? 'Strong grip! Good game!' : 'Victory lap with the rope!', 0, 22);
        ctx.restore();
        return;
      }
      if (!this.ready()) return;
      const m = this.mouth(), e = this.hand;
      const dist = Math.hypot(m.x - e.x, m.y - e.y), taut = clamp(this.tension, 0, 1);
      const sag = (1 - taut) * Math.max(10, 150 - dist * 0.4) * 0.6;
      const vib = taut * Math.sin(t * 70) * 3;
      const midX = (e.x + m.x) / 2, midY = (e.y + m.y) / 2 + sag + vib;
      const thick = 12 - taut * 4; // the rope stretches thinner when pulled hard
      ctx.save(); ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(59,42,34,0.18)'; ctx.lineWidth = thick + 4; ctx.beginPath(); ctx.moveTo(e.x, e.y + 10); ctx.quadraticCurveTo(midX, midY + 12, m.x, m.y + 10); ctx.stroke();
      ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = thick + 3; ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.quadraticCurveTo(midX, midY, m.x, m.y); ctx.stroke();
      ctx.strokeStyle = '#f0dfbf'; ctx.lineWidth = thick; ctx.stroke();
      // twisted strands slide along as it stretches
      ctx.strokeStyle = PAL.coral; ctx.lineWidth = thick * 0.45; ctx.setLineDash([7, 9 + taut * 6]); ctx.lineDashOffset = -t * 30 * taut; ctx.stroke();
      ctx.strokeStyle = '#4a7fd8'; ctx.lineDashOffset = 8 - t * 30 * taut; ctx.stroke(); ctx.setLineDash([]);
      // strain marks when taut
      if (taut > 0.5) { ctx.strokeStyle = `rgba(90,61,49,${(taut - 0.5) * 1.4})`; ctx.lineWidth = 2.5;
        for (const u of [0.3, 0.55, 0.8]) { const px = e.x + (m.x - e.x) * u, py = e.y + (m.y - e.y) * u + vib; ctx.beginPath(); ctx.moveTo(px - 4, py - 12); ctx.lineTo(px + 2, py - 20); ctx.moveTo(px + 4, py + 12); ctx.lineTo(px - 2, py + 20); ctx.stroke(); } }
      ctx.fillStyle = '#4a7fd8'; ctx.beginPath(); ctx.arc(m.x, m.y, 8, 0, 7); ctx.fill();
      if (!this.grabbed) { // glowing knot invites a grab
        const g = ctx.createRadialGradient(e.x, e.y, 4, e.x, e.y, 46); g.addColorStop(0, 'rgba(255,246,200,0.8)'); g.addColorStop(1, 'rgba(255,246,200,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(e.x, e.y, 46 + Math.sin(t * 5) * 4, 0, 7); ctx.fill();
      }
      ctx.fillStyle = '#4a7fd8'; ctx.beginPath(); ctx.arc(e.x, e.y, 14, 0, 7); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; ctx.stroke();
      if (this.grabbed) drawFist(ctx, e.x, e.y + 6, 1.1 + taut * 0.05);
      ctx.restore();
    },
  };
  return tug;
}
function roundRectP(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
// your hand gripping the knot: same skin, outline and palm shape as the petting hand (closeup.js drawHand)
function drawFist(ctx, x, y, s = 1) { drawGrip(ctx, x, y, s); }
