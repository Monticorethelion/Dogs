// Toys in the room: fling-to-throw physics with fetch, and rope tug-of-war.
import { W } from '../config.js';
import { clamp } from '../state.js';
import { drawToy } from '../room.js';
import { PAL } from '../ui.js';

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
  const hand = () => ({ x: W / 2 - 40, y: env.L().bottom - 30 });
  const toy = {
    id, ph, x: hand().x, y: hand().y, z: 34, vx: 0, vy: 0, vz: 0, rot: 0, state: 'hand', carrier: null, samples: [], fetches: 0, lastBounce: 0,
    grabbedAt: null,
    near(p) { const sy = this.y - this.z; return Math.hypot(p.x - this.x, p.y - sy) < 60; },
    down(p) {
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
      this.state = 'air'; this.rotV = vx * 0.02;
      env.sfx('whistle');
      this.startChase();
    },
    chasers() { return env.actors().filter(a => a.isDoing('fetch')); },
    startChase() {
      const act = env.active();
      for (const a of env.actors()) {
        if (a.isDoing('held') || a.isDoing('bath')) continue;
        const keen = a === act ? 1 : (a.dog.needs.energy / 100) * (0.3 + (a.dog.personality?.energy ?? 0.5)) * 0.8;
        if (a.dog.needs.energy < 10 && a !== act) continue;
        if (Math.random() > keen) { a.plan([{ type: 'pose', pose: 'sit', dur: 1.5, lookAt: () => ({ x: this.x, y: this.y - this.z }), expression: 'curious' }]); continue; }
        const delay = a === act ? 0.12 : R(0.2, 0.6);
        a.plan([
          { type: 'pose', pose: 'stand', dur: delay, expression: 'excited', tailWag: 1, lookAt: () => ({ x: this.x, y: this.y - this.z }), tag: 'fetch', onStart: x => x.squashImpulse(0.2) },
          { type: 'follow', target: () => (this.state === 'air' || this.state === 'ground' ? { x: this.x - Math.sign(this.x - x0(a)) * 10, y: this.y } : null), run: true, stop: 12, dur: 12, expression: 'excited', tailWag: 1, tag: 'fetch', ignoreFinger: true,
            lookAt: () => ({ x: this.x, y: this.y - this.z }),
            onTick: undefined, until: (x) => this.tryCatch(x) },
        ]);
      }
      function x0(a) { return a.x; }
    },
    tryCatch(a) {
      if (this.state !== 'air' && this.state !== 'ground') return true;
      const m = a.mouth(env.now());
      const d = Math.hypot(m.x - this.x, (a.y - this.y) * 1.5);
      if (d < 46 * a.scale + 10 && this.z < (ph.float ? 110 : 40)) {
        const aerial = this.z > 30;
        this.state = 'carried'; this.carrier = a; a.carry = this.id;
        env.sfx(ph.squeak ? 'squeak' : 'pop'); if (aerial) { a.hop(170); env.fx.spawn('text', m.x, m.y - 40, { text: 'Nice catch!', vy: -50, life: 1.3, size: 24, color: '#4a7fd8' }); }
        for (const o of env.actors()) if (o !== a && o.isDoing('fetch')) o.plan([{ type: 'pose', pose: 'bow', dur: 0.6, expression: 'excited', tailWag: 1, lookAt: () => a.head(env.now()) }, { type: 'pose', pose: 'sit', dur: 1.2, lookAt: () => a.head(env.now()) }]);
        const h = hand();
        a.plan([
          { type: 'pose', pose: 'stand', dur: 0.25, expression: 'excited', tailWag: 1, tag: 'fetch' },
          { type: 'goto', x: h.x + 70, y: h.y - 22, run: true, stop: 8, expression: 'excited', tailWag: 1, tag: 'fetch', ignoreFinger: true },
          { type: 'do', fn: (a) => { a.facing = -1; this.drop(a); } },
          { type: 'pose', pose: 'sit', dur: 2.2, expression: 'excited', tailWag: 1, lookAt: () => ({ x: this.x, y: this.y - 60 }), onStart: x => { x.squashImpulse(0.25); env.sfx('bark'); } },
        ]);
        return true;
      }
      return false;
    },
    drop(a) {
      a.carry = null; this.carrier = null;
      const h = hand(); this.state = 'hand'; this.x = h.x + 20; this.y = h.y; this.z = 60; this.vz = 0;
      this.fetches++;
      const sat = a.memo.fetchSat || 0, dim = 1 / (1 + sat);
      a.memo.fetchSat = sat + 0.35;
      a.dog.needs.fun = clamp(a.dog.needs.fun + 14 * dim);
      a.dog.bond = clamp(a.dog.bond + 1.6 * dim * (1 - a.dog.bond / 130));
      a.dog.needs.energy = clamp(a.dog.needs.energy - 3);
      const hd = a.head(env.now());
      env.fx.hearts(hd.x, hd.y - 10, 3, true);
      env.fx.spawn('text', hd.x, hd.y - 60, { text: this.fetches === 1 ? 'Good fetch!' : ['Again!', 'Good dog!', 'Woohoo!', 'Super!'][this.fetches % 4], vy: -50, life: 1.4, size: 26, color: '#c8644a' });
      env.fx.burst('sparkle', this.x, this.y - 40, 5, { speed: [40, 120], size: 16 });
      env.sfx('success');
      if (a.dog.needs.energy < 25) { a.emote('sleep', 2.5); env.toast(`${a.dog.name} is getting sleepy...`); }
      env.save();
    },
    update(dt) {
      this.squash = Math.max(0, (this.squash || 0) - dt * 4);
      const L = env.L();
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
      if (this.state === 'ground') { const f = Math.exp(-ph.fric * dt); this.vx *= f; this.vy *= f; this.rotV = (this.rotV || 0) * f; }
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
        const a = this.carrier; if (!a) return; const m = a.mouth(env.now());
        drawToy(ctx, this.id, m.x + a.facing * 4, m.y + 4, a.scale * 1.05, a.facing * 0.2); return;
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
  const L = env.L();
  const a = env.active();
  const tug = {
    hand: { x: W / 2 - 120, y: L.bottom - 70 }, grabbed: false, tugs: 0, pull: 0, lastFar: false, over: false, anchorX: W / 2 + 90, t: 0, growl: 0, actor: a,
    start() {
      a.plan([{ type: 'goto', x: this.anchorX, y: L.bottom - 60, run: true, stop: 6, tag: 'tug', ignoreFinger: true },
        { type: 'do', fn: (x) => { x.facing = -1; x.carry = 'rope'; env.sfx('yip'); x.hop(60); } }]);
      this.task = { type: 'pose', pose: 'bow', dur: Infinity, tag: 'tug', expression: 'excited', tailWag: 1, face: -1, ignoreFinger: true, lookAt: () => this.hand };
      a.queue(this.task);
    },
    ready() { return a.carry === 'rope'; },
    mouth() { return a.mouth(env.now()); },
    down(p) { if (!this.ready() || this.over) return false; if (Math.hypot(p.x - this.hand.x, p.y - this.hand.y) < 120) { this.grabbed = true; this.move(p); return true; } return false; },
    move(p) {
      if (!this.grabbed) return;
      this.hand.x = clamp(p.x, 30, W - 30); this.hand.y = clamp(p.y, L.floorTop, L.bottom - 10);
    },
    up() { this.grabbed = false; },
    update(dt) {
      this.t += dt;
      if (!this.ready()) return;
      const m = this.mouth();
      const dist = Math.hypot(m.x - this.hand.x, m.y - this.hand.y);
      const slack = 150;
      const tension = Math.max(0, dist - slack);
      // dog pulls back in rhythmic yanks; player's pull drags the dog
      const yank = Math.max(0, Math.sin(this.t * 5.5));
      if (this.grabbed && tension > 0) {
        const dir = Math.sign(this.hand.x - a.x) || -1;
        a.x += dir * Math.min(tension, 200) * dt * 1.4;
        a.wiggle = Math.max(a.wiggle, 0.25);
      }
      a.x += (this.anchorX - a.x) * dt * 0.9 + yank * 30 * dt;
      // a "tug" = pulling the knot 55px further away than the last slack point, then easing off
      const far = tension > 20;
      if (!this.grabbed) { this.valley = dist; this.pulling = true; }
      else if (this.pulling) {
        this.valley = Math.min(this.valley ?? dist, dist);
        if (dist > this.valley + 55) { this.pulling = false; this.peak = dist; this.onTug(a); }
      } else { this.peak = Math.max(this.peak, dist); if (dist < this.peak - 25) { this.pulling = true; this.valley = dist; } }
      this.lastFar = far;
      this.task.pose = far || yank > 0.6 ? 'bow' : 'stand';
    },
    onTug(a) {
      this.tugs++; env.sfx(this.tugs % 2 ? 'yip' : 'squeak'); a.squashImpulse(0.2); a.wiggle = Math.max(a.wiggle, 0.5);
      env.fx.burst('dust', a.x, a.y, 4, { speed: [30, 90], angle: -Math.PI / 2, spread: 2, life: 0.6, size: 14 });
      a.dog.needs.fun = clamp(a.dog.needs.fun + 3); a.dog.needs.energy = clamp(a.dog.needs.energy - 0.8);
      const h = a.head(env.now());
      if (this.tugs % 2 === 0) env.fx.spawn('text', h.x, h.y - 40, { text: ['Grrr!', 'Tug!', 'Rrrff!'][this.tugs % 3], vy: -50, life: 1, size: 22, color: '#c8644a' });
      if (this.tugs >= 6) this.finish();
    },
    finish() {
      this.over = true; this.grabbed = false;
      const dogWins = Math.random() < 0.5;
      a.dog.bond = clamp(a.dog.bond + 2.5 * (1 - a.dog.bond / 130));
      a.dog.needs.fun = clamp(a.dog.needs.fun + 8);
      env.sfx('success');
      const h = a.head(env.now()); env.fx.hearts(h.x, h.y - 10, 4, true);
      if (dogWins) {
        env.fx.spawn('text', h.x, h.y - 60, { text: `${a.dog.name} wins!`, vy: -45, life: 1.6, size: 26, color: '#c8644a' });
        a.plan([{ type: 'do', fn: x => x.hop(120) }, { type: 'goto', x: R(120, 420), y: L.walkY0 + 60, run: true, expression: 'excited', tailWag: 1 }, { type: 'goto', x: R(120, 420), y: L.walkY1 - 40, run: true, expression: 'excited', tailWag: 1 },
          { type: 'do', fn: x => { x.carry = null; } }, { type: 'pose', pose: 'bow', dur: 0.8, expression: 'excited', tailWag: 1 }]);
      } else {
        env.fx.spawn('text', h.x, h.y - 60, { text: 'You win! Good game!', vy: -45, life: 1.6, size: 24, color: '#4a7fd8' });
        a.carry = null;
        a.plan([{ type: 'pose', pose: 'bow', dur: 1, expression: 'excited', tailWag: 1, onStart: () => env.sfx('bark') }, { type: 'pose', pose: 'sit', dur: 1.5, expression: 'happy', tailWag: 1 }]);
      }
      env.save();
      return dogWins;
    },
    draw(ctx) {
      if (!this.ready() && !this.over) return;
      const m = this.mouth();
      const hx = this.over && a.carry !== 'rope' ? null : this.hand;
      if (!hx) return;
      const end = a.carry === 'rope' && !this.over ? this.hand : { x: m.x - 60, y: a.y - 4 };
      const dist = Math.hypot(m.x - end.x, m.y - end.y), sag = Math.max(0, 150 - dist) * 0.5 + 6;
      ctx.save(); ctx.lineCap = 'round';
      ctx.strokeStyle = '#e6d2b0'; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(end.x, end.y); ctx.quadraticCurveTo((end.x + m.x) / 2, (end.y + m.y) / 2 + sag, m.x, m.y); ctx.stroke();
      ctx.strokeStyle = PAL.coral; ctx.lineWidth = 3; ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#4a7fd8'; ctx.beginPath(); ctx.arc(m.x, m.y, 7, 0, 7); ctx.fill();
      // knot under the player's hand + glow
      if (!this.over) {
        const g = ctx.createRadialGradient(end.x, end.y, 4, end.x, end.y, this.grabbed ? 30 : 44); g.addColorStop(0, 'rgba(255,246,200,0.7)'); g.addColorStop(1, 'rgba(255,246,200,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(end.x, end.y, 44, 0, 7); ctx.fill();
      }
      ctx.fillStyle = '#4a7fd8'; ctx.beginPath(); ctx.arc(end.x, end.y, 11, 0, 7); ctx.fill();
      ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
    },
  };
  return tug;
}
