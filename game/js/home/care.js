// Care interactions in the home: pouring food/water, hand-feeding treats, brushing and bathing.
// Each factory returns a small controller with update(dt), draw(ctx) and pointer handlers.
import { W } from '../config.js';
import { clamp, useItem } from '../state.js';
import { ITEMS } from '../data/items.js';
import { defaultCoat } from '../data/breeds.js';
import { PAL, roundRect, icon } from '../ui.js';
import { dogBounds } from '../dog/render.js';
import { foodColor, goEat, goDrink } from './brain.js';

const R = (a, b) => a + Math.random() * (b - a);
const ease = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

// ---------------------------------------------------------------- pouring into a bowl
export function createPour(env, kind, itemId) {
  const L = env.L(), bowl = kind === 'water' ? L.water : L.food;
  const p = {
    kind, itemId, t: 0, dur: 1.5, done: false, poured: false,
    update(dt) {
      this.t += dt;
      const k = this.t / this.dur;
      if (k > 0.25 && k < 0.8) {
        if (kind === 'water') {
          if (Math.random() < dt * 60) env.fx.spawn('drop', bowl.x - 6 + R(-4, 4), bowl.y - 92, { vx: R(-10, 10), vy: 120, g: 900, floor: bowl.y - 20, life: 1, size: 12, color: '#8fd0f2' });
          if (Math.random() < dt * 6) env.sfx('drink');
        } else {
          if (Math.random() < dt * 40) env.fx.spawn('kibble', bowl.x + R(-6, 6) - 8, bowl.y - 92, { vx: R(-30, 30), vy: R(40, 120), g: 1100, floor: bowl.y - 18 - R(0, 6), life: 1.1, size: 18, vr: R(-6, 6), color: foodColor(itemId) });
          if (Math.random() < dt * 8) env.sfx('pop');
        }
      }
      if (!this.poured && k > 0.55) {
        this.poured = true;
        const home = env.home();
        if (kind === 'water') { home.water = 100; }
        else {
          const it = ITEMS[itemId] || {};
          home.food = home.food || { item: null, amount: 0, happy: 0 };
          home.food.item = itemId; home.food.amount = Math.min(130, (home.food.amount || 0) + (it.fill || 30)); home.food.happy = (home.food.happy || 0) + (it.happy || 0);
        }
        env.save();
      }
      if (k >= 1 && !this.done) {
        this.done = true;
        env.fx.burst('sparkle', bowl.x, bowl.y - 30, 4, { speed: [30, 90], size: 14 });
        const a = env.active(); if (!a) return;
        const n = a.dog.needs;
        if (kind === 'water') {
          if (n.thirst < 92) { a.emote('water', 1.2); goDrink(a, env.world(), { fromPlayer: true }); } else env.toast(`${a.dog.name} isn't thirsty right now.`);
        } else {
          if (n.hunger < 92) { a.emote('food', 1.2); env.sfx('bark'); goEat(a, env.world(), { fromPlayer: true }); }
          else { env.toast(`${a.dog.name} is full. The food will wait in the bowl.`); a.plan([{ type: 'goto', x: bowl.x - 70, y: bowl.y + 6 }, { type: 'pose', pose: 'stand', dur: 1.2, expression: 'curious', lookAt: { x: bowl.x, y: bowl.y }, face: 1 }]); }
        }
      }
    },
    draw(ctx) {
      const k = this.t / this.dur;
      const appear = ease(k / 0.25), leave = ease((k - 0.8) / 0.2);
      const tilt = k < 0.25 ? 0 : k < 0.8 ? ease((k - 0.25) / 0.15) : 1 - leave;
      const x = bowl.x + 26, y = bowl.y - 120 - (1 - appear) * 80 - leave * 80;
      ctx.save(); ctx.globalAlpha = Math.min(1, appear * 1.5) * (1 - leave);
      ctx.translate(x, y); ctx.rotate(-tilt * 1.6);
      if (kind === 'water') { // a friendly jug
        ctx.fillStyle = '#cfe9f7'; roundRect(ctx, -20, -26, 40, 52, 12); ctx.fill();
        ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.fillStyle = '#8fd0f2'; roundRect(ctx, -16, -6, 32, 28, 9); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-20, -22); ctx.lineTo(-32, -30); ctx.lineTo(-20, -12); ctx.fillStyle = '#cfe9f7'; ctx.fill(); ctx.stroke();
        ctx.strokeStyle = PAL.cocoa; ctx.beginPath(); ctx.arc(22, 0, 11, -1.2, 1.2); ctx.stroke();
        icon(ctx, 'drop', 0, 6, 16, '#ffffff');
      } else { // food bag
        ctx.fillStyle = itemId === 'premium_food' ? '#7fb2d9' : itemId === 'puppy_food' ? '#f4a7b9' : '#f2c14e';
        ctx.beginPath(); ctx.moveTo(-22, -30); ctx.lineTo(22, -30); ctx.lineTo(26, 30); ctx.lineTo(-26, 30); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(0, 4, 12, 0, 7); ctx.fill();
        icon(ctx, 'bone', 0, 4, 18, '#c8935e');
        ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(-22, -30, 44, 8);
      }
      ctx.restore();
    },
  };
  env.sfx(kind === 'water' ? 'splash' : 'pop');
  return p;
}

// ---------------------------------------------------------------- treat: hand-feed
export function giveTreat(env, itemId) {
  const a = env.active(); if (!a) return null;
  const L = env.L(), it = ITEMS[itemId] || {};
  const spot = { x: W / 2 + 30, y: L.bottom - 50 };
  const fly = { t: -1, from: { x: W / 2 - 60, y: L.bottom - 10 }, done: false };
  a.plan([
    { type: 'goto', ...spot, run: true, stop: 8, expression: 'excited', tailWag: 1, tag: 'treat' },
    { type: 'pose', pose: 'beg', dur: 0.9, expression: 'excited', tailWag: 1, face: -1, lookAt: fly.from, tag: 'treat', onStart: x => { x.facing = -1; env.sfx('yip'); fly.t = 0; } },
    { type: 'pose', pose: 'eat', dur: 1.2, expression: 'blissful', tailWag: 1, tag: 'treat', onStart: x => {
      env.sfx('eat'); const n = x.dog.needs;
      n.hunger = clamp(n.hunger + (it.fill || 5)); n.fun = clamp(n.fun + (it.happy || 3));
      x.dog.bond = clamp(x.dog.bond + 1 * (1 - x.dog.bond / 130));
      const h = x.head(env.now()); env.fx.hearts(h.x, h.y - 10, 3); env.fx.spawn('text', h.x, h.y - 60, { text: 'Yum!', vy: -50, life: 1.2, size: 26, color: '#c8644a' });
      env.save();
    } },
    { type: 'pose', pose: 'sit', dur: 1.5, expression: 'happy', tailWag: 1, onStart: () => env.sfx('lick') },
  ]);
  return {
    fly, done: false,
    update(dt) { if (fly.t >= 0) fly.t += dt; if (fly.t > 0.5) this.done = true; },
    draw(ctx) {
      if (fly.t < 0 || fly.t > 0.45) {
        if (fly.t < 0) icon(ctx, 'bone', fly.from.x, fly.from.y - 10 + Math.sin(env.time() * 4) * 3, 34, '#e8c08c');
        return;
      }
      const k = ease(fly.t / 0.45), m = a.mouth(env.now());
      const x = fly.from.x + (m.x - fly.from.x) * k, y = fly.from.y + (m.y - fly.from.y) * k - Math.sin(k * Math.PI) * 80;
      ctx.save(); ctx.translate(x, y); ctx.rotate(k * 8); icon(ctx, 'bone', 0, 0, 30, '#e8c08c'); ctx.restore();
    },
  };
}

// ---------------------------------------------------------------- brushing
export function createBrush(env) {
  const a = env.active();
  const L = env.L();
  const coat = a.dog.coat || defaultCoat(a.dog.breed);
  const b = {
    progress: 0, cursor: null, down: false, snd: 0, done: false, finishT: 0, startClean: a.dog.needs.clean,
    start() {
      a.plan([{ type: 'goto', x: W / 2 + 20, y: L.walkY1 - 70, run: false, stop: 6, tag: 'groom', ignoreFinger: true },
        { type: 'pose', pose: 'stand', dur: Infinity, tag: 'groom', expression: 'happy', tailWag: 0.8, ignoreFinger: true, face: 1, lookAt: () => this.cursor ? { x: this.cursor.x, y: this.cursor.y } : null }]);
    },
    ready() { return a.isDoing('groom') && a.cur && a.cur.type === 'pose'; },
    pdown(p) { this.down = true; this.cursor = { x: p.x, y: p.y }; this.last = { x: p.x, y: p.y }; },
    pmove(p) {
      this.cursor = { x: p.x, y: p.y };
      if (!this.down || !this.ready() || this.done) { this.last = { x: p.x, y: p.y }; return; }
      const d = Math.hypot(p.x - this.last.x, p.y - this.last.y); this.last = { x: p.x, y: p.y };
      const region = a.hit(p, env.now());
      if (!region || d < 1) return;
      this.progress = Math.min(1, this.progress + d / 1600);
      a.dog.needs.clean = clamp(Math.max(a.dog.needs.clean, this.startClean + (Math.min(100, this.startClean + 30) - this.startClean) * this.progress));
      // fur tufts fly off the brush
      const n = Math.floor(d / 22 + Math.random());
      for (let i = 0; i < n; i++) env.fx.spawn('fur', p.x + R(-10, 10), p.y + R(-6, 6), { vx: R(-90, 90), vy: R(-140, -40), g: 120, drag: 1.5, floor: a.y + R(-4, 12), life: R(1.6, 2.6), size: R(14, 22), vr: R(-3, 3), color: Math.random() < 0.7 ? coat.base : coat.accent });
      this.snd -= d / 600; if (this.snd <= 0) { this.snd = 0.25; env.sfx('brush'); }
      if (Math.random() < d / 400) { a.squashImpulse(0.06); }
      if (Math.random() < d / 900) { const h = a.head(env.now()); env.fx.hearts(h.x, h.y - 10, 1); }
      if (a.cur && a.cur.tag === 'groom') { a.cur.expression = 'blissful'; a.cur.tailWag = 1; }
      if (this.progress >= 1) this.finish();
    },
    pup() { this.down = false; },
    finish() {
      this.done = true;
      a.dog.bond = clamp(a.dog.bond + 2 * (1 - a.dog.bond / 130)); a.dog.needs.fun = clamp(a.dog.needs.fun + 3);
      const bb = a.bounds(env.now());
      env.fx.burst('sparkle', bb.x + bb.w / 2, bb.y + bb.h / 2, 12, { speed: [60, 200], size: 22, jitter: 30 });
      env.fx.spawn('text', bb.x + bb.w / 2, bb.y - 10, { text: 'So fluffy!', vy: -40, life: 1.6, size: 28, color: '#c8644a' });
      env.sfx('sparkle');
      a.plan([{ type: 'pose', pose: 'stand', dur: 0.6, wiggle: 0.5, expression: 'blissful', tailWag: 1 }, { type: 'pose', pose: 'sit', dur: 1.5, expression: 'happy', tailWag: 1 }]);
      env.save();
    },
    update(dt) { if (this.done) this.finishT += dt; },
    draw(ctx) {
      if (!this.cursor) return;
      const { x, y } = this.cursor;
      ctx.save(); ctx.translate(x, y); ctx.rotate(-0.5 + (this.down ? Math.sin(env.time() * 25) * 0.15 : 0));
      ctx.fillStyle = 'rgba(59,42,34,0.2)'; roundRect(ctx, -22, -10, 44, 22, 8); ctx.fill();
      ctx.fillStyle = '#c8935e'; roundRect(ctx, -6, 6, 12, 40, 6); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = PAL.coral; roundRect(ctx, -24, -14, 48, 22, 9); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = PAL.cocoa; for (let i = -20; i <= 20; i += 5) { ctx.beginPath(); ctx.moveTo(i, -14); ctx.lineTo(i, -24); ctx.stroke(); }
      ctx.restore();
    },
  };
  return b;
}

// ---------------------------------------------------------------- bath
export function createBath(env) {
  const a = env.active();
  const L = env.L();
  const tub = { x: W / 2, y: L.bottom - 40 };
  const shy = (a.dog.personality?.shy ?? 0.3) > 0.55;
  const bath = {
    ts: 1, phase: 'enter', t: 0, slide: 0, progress: 0, suds: [], rinseT: 0, done: false, startClean: a.dog.needs.clean, tub, last: null, down: false, snd: 0,
    start() {
      const b0 = dogBounds(a.dog, { ...a.opts(env.now()), y: tub.y, pose: 'sit' });
      this.ts = Math.max(0.7, Math.min(1.15, b0.w / 190));
      a.plan([{ type: 'goto', x: tub.x - 150, y: tub.y - 6, stop: 8, run: true, tag: 'bath', ignoreFinger: true, expression: shy ? 'sad' : 'curious' },
        { type: 'pose', pose: 'stand', dur: 0.3, tag: 'bath', face: 1 },
        { type: 'do', fn: x => { x.hop(200); x.memo.jumpFrom = x.x; x.memo.jumpT = 0; } },
        { type: 'pose', pose: 'stand', dur: 0.45, tag: 'bath', onTick: (x, dt, t) => { x.x = x.memo.jumpFrom + (tub.x - x.memo.jumpFrom) * ease(t.age / 0.45); } },
        { type: 'do', fn: x => { x.x = tub.x; x.y = tub.y - 6; env.sfx('splash'); env.fx.burst('drop', tub.x, tub.y - 50, 14, { angle: -Math.PI / 2, spread: 2.4, speed: [120, 260], g: 900, floor: tub.y + 4, life: 1, size: 14 }); this.phase = 'scrub'; if (shy) { env.sfx('whine'); x.emote('?', 1.6); } } },
        { type: 'pose', pose: 'sit', dur: Infinity, tag: 'bath', expression: shy ? 'sad' : 'happy', tailWag: shy ? 0.2 : 0.7, ignoreFinger: true, face: 1, lookAt: () => this.last || null,
          onStart: x => { const b = dogBounds(x.dog, { ...x.opts(env.now()), pose: 'sit' }); x.lift = Math.max(0, 62 * this.ts - 6 - 0.14 * b.h); } }]);
    },
    pdown(p) { this.down = true; this.last = { x: p.x, y: p.y }; },
    pmove(p) {
      const prev = this.last; this.last = { x: p.x, y: p.y };
      if (!this.down || this.phase !== 'scrub' || !prev) return;
      const d = Math.hypot(p.x - prev.x, p.y - prev.y); if (d < 1) return;
      const region = a.hit(p, env.now()); if (!region) return;
      this.progress = Math.min(1, this.progress + d / 1900);
      a.dog.needs.clean = clamp(Math.max(a.dog.needs.clean, this.startClean + (90 - this.startClean) * this.progress));
      if (Math.random() < d / 18 && this.suds.length < 80) this.suds.push({ dx: p.x - a.x + R(-8, 8), dy: p.y - a.y + R(-8, 8), r: R(10, 22) * this.ts, wob: R(0, 6) });
      if (Math.random() < d / 40) env.fx.spawn('bubble', p.x + R(-10, 10), p.y, { vx: R(-30, 30), vy: R(-80, -40), life: R(1, 2), size: R(10, 22) });
      this.snd -= d / 500; if (this.snd <= 0) { this.snd = 0.2; env.sfx(Math.random() < 0.5 ? 'brush' : 'pop'); }
      if (a.cur && a.cur.tag === 'bath' && !shy && this.progress > 0.3) { a.cur.expression = 'blissful'; a.cur.tailWag = 1; }
      if (a.cur && shy && this.progress > 0.6) { a.cur.expression = 'neutral'; a.cur.tailWag = 0.5; }
      if (this.progress >= 1 && this.phase === 'scrub') { this.phase = 'rinseReady'; env.sfx('sparkle'); }
    },
    pup() { this.down = false; },
    rinse() { if (this.phase !== 'rinseReady') return; this.phase = 'rinse'; this.rinseT = 0; env.sfx('splash'); },
    update(dt) {
      this.t += dt; this.slide = Math.min(1, this.slide + dt * 3);
      if (this.phase === 'rinse') {
        this.rinseT += dt;
        const hy = a.head(env.now()).y - 70;
        for (let i = 0; i < 4; i++) env.fx.spawn('drop', a.x + R(-40, 40) * a.scale, hy + 10, { vx: R(-10, 10), vy: R(500, 700), g: 900, floor: a.y - R(10, 70), life: 1, size: R(10, 16), color: '#8fd0f2' });
        if (Math.random() < dt * 5) env.sfx('splash');
        // suds wash away
        for (const s of this.suds) s.dy += dt * 120;
        this.suds = this.suds.filter(s => s.dy < 10 && Math.random() > dt * 1.5);
        if (this.rinseT > 1.8) this.shakeOff();
      }
      if (this.phase === 'out') { this.slide = Math.max(0, 1 - (this.t - this.outAt) * 2); if (this.t - this.outAt > 1.3) this.done = true; }
    },
    shakeOff() {
      this.phase = 'out'; this.outAt = this.t; this.suds = [];
      const n = a.dog;
      n.needs.clean = 100; n.stats.baths = (n.stats.baths || 0) + 1; n.bond = clamp(n.bond + 2 * (1 - n.bond / 130)); n.needs.fun = clamp(n.needs.fun + (shy ? -2 : 4));
      env.save();
      const land = { x: tub.x + 150, y: tub.y - 10 };
      a.plan([
        { type: 'do', fn: x => { x.z = x.lift; x.lift = 0; x.vz = 0; x.hop(220); x.memo.jumpFrom = x.x; } },
        { type: 'pose', pose: 'stand', dur: 0.45, onTick: (x, dt, t) => { x.x = x.memo.jumpFrom + (land.x - x.memo.jumpFrom) * ease(t.age / 0.45); x.y = tub.y - 6 + (land.y - tub.y + 6) * ease(t.age / 0.45); } },
        { type: 'pose', pose: 'stand', dur: 1.2, wiggle: 1, expression: 'happy', tailWag: 1, onStart: x => {
          env.sfx('splash');
          const bb = x.bounds(env.now());
          for (let i = 0; i < 40; i++) { const ang = R(0, Math.PI * 2), sp = R(150, 420); env.fx.spawn('drop', x.x + R(-bb.w * 0.4, bb.w * 0.4), bb.y + bb.h * R(0.3, 0.7), { vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 120, g: 900, floor: x.y + R(-10, 20), life: 1.4, size: R(10, 16), color: '#8fd0f2' }); }
        } },
        { type: 'do', fn: x => { const bb = x.bounds(env.now()); env.fx.burst('sparkle', x.x, bb.y + bb.h / 2, 14, { speed: [60, 220], size: 22, jitter: 30 }); env.fx.spawn('text', x.x, bb.y - 10, { text: 'Squeaky clean!', vy: -40, life: 1.8, size: 28, color: '#4a7fd8' }); env.sfx('sparkle'); } },
        { type: 'pose', pose: 'sit', dur: 1.6, expression: 'happy', tailWag: 1 },
      ]);
    },
    drawBack(ctx) {
      const y = tub.y + (1 - ease(this.slide)) * 200;
      ctx.save(); ctx.translate(tub.x, y); ctx.scale(this.ts, this.ts); ctx.translate(-tub.x, -y);
      ctx.fillStyle = 'rgba(59,42,34,0.22)'; ctx.beginPath(); ctx.ellipse(tub.x, y + 6, 135, 20, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#d7e9f2'; ctx.beginPath(); ctx.ellipse(tub.x, y - 66, 124, 26, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#9fd3ef'; ctx.beginPath(); ctx.ellipse(tub.x, y - 62, 112, 20, 0, 0, 7); ctx.fill();
      ctx.restore();
    },
    drawSuds(ctx) {
      for (const s of this.suds) {
        const x = a.x + s.dx, y = a.y + s.dy, r = s.r * (1 + 0.06 * Math.sin(this.t * 4 + s.wob));
        ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(169,214,240,0.8)'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = 'rgba(244,167,185,0.35)'; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.25, 0, 7); ctx.fill();
      }
    },
    drawFront(ctx) {
      const y = tub.y + (1 - ease(this.slide)) * 200;
      ctx.save(); ctx.translate(tub.x, y); ctx.scale(this.ts, this.ts); ctx.translate(-tub.x, -y);
      // foamy water surface + tub body
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (let i = -5; i <= 5; i++) { ctx.beginPath(); ctx.arc(tub.x + i * 21, y - 62 + Math.sin(this.t * 3 + i) * 2, 13 + (i % 2) * 4, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#f7fbfd';
      ctx.beginPath(); ctx.moveTo(tub.x - 128, y - 66); ctx.quadraticCurveTo(tub.x - 124, y - 4, tub.x - 96, y - 2); ctx.lineTo(tub.x + 96, y - 2); ctx.quadraticCurveTo(tub.x + 124, y - 4, tub.x + 128, y - 66);
      ctx.ellipse(tub.x, y - 66, 128, 22, 0, 0, Math.PI); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#a9d6f0'; ctx.fillRect(tub.x - 118, y - 34, 236, 8);
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; roundRect(ctx, tub.x - 100, y - 54, 46, 10, 5); ctx.fill();
      // claw feet
      ctx.fillStyle = '#e5b94a'; for (const sx of [-80, 80]) { ctx.beginPath(); ctx.ellipse(tub.x + sx, y + 2, 12, 7, 0, 0, 7); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.stroke(); }
      // rubber duck floating
      ctx.save(); ctx.translate(tub.x + 92, y - 72 + Math.sin(this.t * 2) * 3); ctx.scale(-1, 1);
      ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.ellipse(0, 3, 11, 7, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(6, -5, 6, 0, 7); ctx.fill();
      ctx.fillStyle = '#f08a3a'; ctx.beginPath(); ctx.moveTo(11, -6); ctx.lineTo(17, -4); ctx.lineTo(11, -2); ctx.fill(); ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(8, -7, 1.4, 0, 7); ctx.fill();
      ctx.restore();
      ctx.restore(); ctx.save();
      // shower head while rinsing
      if (this.phase === 'rinse' || this.phase === 'rinseReady') {
        const sx = a.x, sy = a.head(env.now()).y - 60;
        ctx.strokeStyle = '#9aa7ae'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(W + 10, sy - 50); ctx.quadraticCurveTo(sx + 80, sy - 80, sx + 10, sy - 18); ctx.stroke();
        ctx.fillStyle = '#c9d4da'; ctx.beginPath(); ctx.ellipse(sx, sy - 10, 34, 12, 0, 0, 7); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.restore();
    },
  };
  return bath;
}
