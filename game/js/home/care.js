// Care interactions in the home: pouring food/water, hand-feeding treats, brushing and bathing.
// Each factory returns a small controller with update(dt), draw(ctx) and pointer handlers.
import { W } from '../config.js';
import { clamp, useItem } from '../state.js';
import { ITEMS } from '../data/items.js';
import { defaultCoat } from '../data/breeds.js';
import { PAL, roundRect, icon } from '../ui.js';
import { drawDog, dogBounds, dogHitTest, dogAnchors } from '../dog/render.js';
import { closeupOpts, coverGrid, drawCoat, drawBackdrop } from './closeup.js';
import { HUD_H } from './hud.js';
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

// ---------------------------------------------------------------- shared close-up stage bits
function shadeHex(hex, amt) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return hex || '#8a5a39';
  const n = parseInt(hex.slice(1), 16), f = v => Math.round(clamp(v + (amt < 0 ? v : 255 - v) * amt, 0, 255));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
function stageDog(env, a, o, extra) {
  return { ...o, expression: a.expression, tailWag: a.tailWag, dirty: clamp((72 - a.dog.needs.clean) / 62, 0, 1), ...extra };
}
// stroke along a segment: call fn(cell, weight) for grid cells within rad of the segment
function sweep(cells, p0, p1, rad, fn) {
  const dx = p1.x - p0.x, dy = p1.y - p0.y, l2 = dx * dx + dy * dy || 1;
  for (const c of cells) {
    const u = clamp(((c.x - p0.x) * dx + (c.y - p0.y) * dy) / l2, 0, 1);
    const d = Math.hypot(c.x - p0.x - dx * u, c.y - p0.y - dy * u);
    if (d < rad) fn(c, 1 - d / rad);
  }
}

// ---------------------------------------------------------------- brushing (close-up on a towel)
export function createBrush(env) {
  const a = env.active();
  const L = env.L();
  const coat = a.dog.coat || defaultCoat(a.dog.breed);
  const dark = shadeHex(coat.base, -0.35), light = shadeHex(coat.base, 0.55), fluffC = shadeHex(coat.base, 0.62);
  const b = {
    kind: 'brush', progress: 0, cursor: null, down: false, snd: 0, done: false, finishT: 0, startClean: a.dog.needs.clean, t: 0,
    cells: null, lean: 0, bliss: 0, kick: 0, kickT: 0, shook: false,
    // three sides of the coat: the dog turns side-on, then rolls belly-up, so you brush every area
    stages: [
      { view: 'front', pose: 'sit', facing: 1, label: 'Chest and ears' },
      { view: 'side', pose: 'stand', facing: 1, label: 'Now the back!' },
      { view: 'front', pose: 'belly', facing: 1, label: 'Belly up!' },
    ],
    si: 0, sp: 0, turnT: 9, STAGE_DONE: 0.8,
    get pct() { return this.done ? 1 : (this.si + Math.min(1, this.sp / this.STAGE_DONE)) / this.stages.length; },
    start() {
      a.hold('sit', { tag: 'groom', ignoreFinger: true, expression: 'happy', tailWag: 0.8 });
      env.sfx('pant');
    },
    ready() { return this.t > 0.35 && !this.done && this.turnT > 0.7; },
    stageOpts(st) {
      const L2 = env.L();
      return closeupOpts(a.dog, L2, { pose: st.pose, view: st.view, facing: st.facing, now: env.now(), t: a.t, groundY: L2.bottom - 40, widthFrac: st.view === 'side' ? 0.92 : st.pose === 'belly' ? 0.86 : 0.6 });
    },
    opts(settled = false) {
      // mid-turn (card flip): the first half still shows the old side
      const st = this.stages[!settled && this.turnT < 0.35 && this.si > 0 ? this.si - 1 : this.si];
      const o = this.stageOpts(st);
      const pop = settled ? 1 : ease(this.t / 0.35);
      o.scale *= 0.75 + 0.25 * pop;
      o.x += this.lean * 18;
      return stageDog(env, a, o, {
        expression: this.done ? (this.finishT < 0.7 ? 'blissful' : 'excited') : this.bliss > 0.2 ? 'blissful' : 'happy', tailWag: this.bliss > 0.1 || this.done ? 1 : 0.7,
        lookAt: this.cursor && !this.bliss ? this.cursor : this.bliss > 0.2 ? { x: o.x + this.lean * 120, y: o.y - 900 } : { x: o.x, y: o.y + 300 },
      });
    },
    grid() {
      if (!this.cells) {
        const o = this.opts(true), hy = dogAnchors(a.dog, o).head.y, st = this.stages[this.si];
        this.cells = coverGrid(a.dog, o, 26, st.view === 'front' && st.pose === 'sit' ? (r, x, y) => r !== 'chin' && (r !== 'head' || y < hy + 6) : (r) => r !== 'chin' && r !== 'head' && r !== 'ears');
        if (!this.cells.length) this.cells = [{ x: W / 2, y: L.bottom - 200, v: 0 }];
      }
      return this.cells;
    },
    nextStage() {
      this.si++; this.sp = 0; this.cells = null; this.turnT = 0; this.kick = 0; this.bliss = 0;
      const st = this.stages[this.si];
      a.hop(this.si === 2 ? 40 : 90); a.squashImpulse(0.35); env.sfx(this.si === 2 ? 'yip' : 'pant');
      const bb = dogBounds(a.dog, this.opts(true));
      env.fx.burst('sparkle', bb.x + bb.w / 2, bb.y + bb.h * 0.4, 10, { speed: [80, 220], size: 22, jitter: 40 });
      env.fx.spawn('text', W / 2, bb.y - 20, { text: st.label, vy: -40, life: 1.4, size: 32, color: '#c8644a' });
    },
    pdown(p) { this.down = true; this.cursor = { x: p.x, y: p.y }; this.last = { x: p.x, y: p.y }; },
    pmove(p) {
      this.cursor = { x: p.x, y: p.y };
      const prev = this.last || p; this.last = { x: p.x, y: p.y };
      if (!this.down || !this.ready()) return;
      const d = Math.hypot(p.x - prev.x, p.y - prev.y);
      if (d < 1) return;
      const o = this.opts();
      const region = dogHitTest(a.dog, o, p);
      if (!region) return;
      // the sweet spots (back, chest, belly) set off the happy back-leg kick
      if ((region === 'back' || region === 'chest' || region === 'body' || region === 'belly') && this.bliss > 0.45 && this.si !== 1) this.kick = Math.min(1, this.kick + d / 160);
      let gained = 0;
      // the brush gets broader as a side nears done, so the last stray tufts don't need endless zigzags
      const rad = 42 + 58 * clamp((this.sp - 0.45) / 0.35, 0, 1);
      sweep(this.grid(), prev, p, rad, (c, w) => { const nv = Math.min(1.2, c.v + Math.max(w, 0.35) * d / 50); if (c.v < 1) gained += Math.min(1, nv) - c.v; c.v = nv; });
      const cells = this.cells;
      this.sp = cells.reduce((s, c) => s + Math.min(1, c.v), 0) / cells.length;
      this.progress = this.pct;
      a.dog.needs.clean = clamp(Math.max(a.dog.needs.clean, this.startClean + (Math.min(100, this.startClean + 30) - this.startClean) * this.progress));
      this.bliss = Math.min(1, this.bliss + d / 220);
      this.lean += ((p.x > o.x ? 1 : -1) * 0.8 - this.lean) * Math.min(1, d / 200);
      // soft clouds of loose undercoat drift up off the brush
      const n = Math.floor(d / 34 + Math.random() * 0.8 + gained * 4);
      for (let i = 0; i < n; i++) env.fx.spawn('fluff', p.x + R(-16, 16), p.y + R(-8, 8), { vx: R(-70, 70), vy: R(-90, -30), g: -12, drag: 1.4, life: R(1.2, 2), size: R(22, 38), vr: R(-2, 2), color: Math.random() < 0.75 ? fluffC : shadeHex(coat.accent || coat.base, 0.55) });
      if (gained > 0.02 && Math.random() < 0.5) env.fx.spawn('sparkle', p.x + R(-20, 20), p.y + R(-20, 20), { vy: -30, life: 0.7, size: R(16, 26) });
      this.snd -= d / 500; if (this.snd <= 0) { this.snd = 0.25; env.sfx('brush'); }
      if (Math.random() < d / 500) a.squashImpulse(0.05);
      if (Math.random() < d / 600) { const h = dogAnchors(a.dog, o).head; env.fx.hearts(h.x + R(-40, 40), h.y - 20, 2, true); }
      if (Math.random() < d / 2600) { env.sfx('pant'); const m = dogAnchors(a.dog, o).mouth; env.fx.spawn('text', m.x + 70, m.y - 30, { text: ['Ahh...', 'So nice!', '*happy sigh*'][Math.floor(Math.random() * 3)], vy: -40, life: 1.2, size: 24, color: '#c8644a' }); }
      if (this.sp >= this.STAGE_DONE) { if (this.si < this.stages.length - 1) this.nextStage(); else this.finish(); }
    },
    pup() { this.down = false; },
    finish() {
      this.done = true; this.progress = 1;
      a.dog.bond = clamp(a.dog.bond + 5 * (1 - a.dog.bond / 130)); a.dog.needs.fun = clamp(a.dog.needs.fun + 8);
      a.dog.stats.brushes = (a.dog.stats.brushes || 0) + 1;
      this.kick = 0; this.down = false;
      const o = this.opts(), bb = dogBounds(a.dog, o);
      env.fx.burst('sparkle', bb.x + bb.w / 2, bb.y + bb.h / 2, 22, { speed: [100, 320], size: 30, jitter: 60 });
      env.fx.hearts(bb.x + bb.w / 2, bb.y + 20, 5, true);
      env.fx.spawn('text', W / 2, bb.y - 10, { text: 'So fluffy!', vy: -40, life: 1.6, size: 38, color: '#c8644a' });
      env.sfx('sparkle'); a.squashImpulse(0.3); // eyes close in bliss for a beat, then the happy shake
      env.save();
    },
    update(dt) {
      this.t += dt; this.turnT += dt;
      if (this.done) {
        this.finishT += dt;
        if (!this.shook && this.finishT > 0.75) { // full-body happy shake with a cloud of fluff
          this.shook = true; a.wiggle = 0.9; a.hop(60); env.sfx('bark');
          const bb = dogBounds(a.dog, this.opts());
          env.fx.burst('fluff', bb.x + bb.w / 2, bb.y + bb.h * 0.5, 14, { speed: [80, 220], size: 34, jitter: bb.w * 0.25, life: 1.6, drag: 1.6, g: -20, color: fluffC });
          env.fx.burst('sparkle', bb.x + bb.w / 2, bb.y + bb.h * 0.4, 10, { speed: [80, 240], size: 24, jitter: 40 });
          env.fx.spawn('text', W / 2, bb.y + 30, { text: 'Silky soft!', vy: -40, life: 1.4, size: 30, color: '#e05a7a' });
        }
      }
      // back-leg kick: thump thump while you brush the sweet spot
      if (this.kick > 0.05 && this.down && !this.done) {
        this.kickT += dt;
        if (this.kickT > 0.28) {
          this.kickT = 0; a.squashImpulse(0.06); env.sfx('pop');
          const bb = dogBounds(a.dog, this.opts()), fx = bb.x + bb.w * (this.lean > 0 ? 0.2 : 0.8);
          env.fx.burst('dust', fx, bb.y + bb.h - 4, 2, { speed: [20, 60], angle: -Math.PI / 2, spread: 2, life: 0.5, size: 14 });
          if (Math.random() < 0.35) env.fx.spawn('text', fx, bb.y + bb.h - 40, { text: '*thump thump*', vy: -40, life: 0.9, size: 18, color: '#8a5a39' });
        }
      }
      if (!this.down || this.done) this.kick = Math.max(0, this.kick - dt * 1.5);
      this.bliss = Math.max(0, this.bliss - dt * (this.down ? 0.25 : 1.2));
      if (!this.down) this.lean *= Math.exp(-3 * dt);
    },
    drawStage(ctx) {
      const L2 = env.L(), o = this.opts(), t = env.time();
      drawBackdrop(ctx, L2, 'brush', t);
      drawTowel(ctx, L2, t);
      const cells = this.grid(), s = o.scale;
      ctx.save();
      const wig = a.wiggle > 0.01 ? Math.sin(a.t * 40) * a.wiggle : 0;
      const flip = this.turnT < 0.7 && this.si > 0 ? Math.max(0.06, Math.abs(Math.cos(this.turnT / 0.7 * Math.PI))) : 1; // turning round / rolling over
      ctx.translate(o.x, o.y); ctx.rotate(wig * 0.08 + this.lean * 0.05); ctx.scale((1 + a.sq * 0.4) * flip, 1 - a.sq * 0.6); ctx.translate(-o.x, -o.y);
      const turning = this.turnT < 0.7 && this.si > 0;
      drawCoat(ctx, a.dog, o, c => {
        if (turning) return;
        c.lineCap = 'round';
        for (const cell of cells) {
          const k = 1 - Math.min(1, cell.v);
          if (k > 0.05) { // messy tufts of fur sticking out at odd angles
            const hsh = Math.abs(Math.sin(cell.x * 12.9898 + cell.y * 78.233) * 43758.5453) % 1;
            if (hsh > 0.62) continue;
            const ang = hsh * 9, cx2 = cell.x + (hsh - 0.3) * 16, cy2 = cell.y + ((hsh * 7) % 1 - 0.5) * 14;
            c.globalAlpha = 0.8 * k; c.strokeStyle = dark; c.lineWidth = 2.4;
            for (let j = -1; j <= 1; j++) {
              const a2 = ang + j * 0.5, l = 11 + j * 2;
              c.beginPath(); c.moveTo(cx2, cy2); c.quadraticCurveTo(cx2 + Math.cos(a2 + 0.8) * l * 0.6, cy2 + Math.sin(a2 + 0.8) * l * 0.6, cx2 + Math.cos(a2) * l, cy2 + Math.sin(a2) * l); c.stroke();
            }
            c.strokeStyle = light; c.lineWidth = 1.6; c.globalAlpha = 0.6 * k;
            c.beginPath(); c.moveTo(cx2 + 3, cy2 - 2); c.quadraticCurveTo(cx2 + Math.cos(ang + 2) * 7, cy2 + Math.sin(ang + 2) * 7, cx2 + Math.cos(ang + 1.6) * 10, cy2 + Math.sin(ang + 1.6) * 10); c.stroke();
          } else { // brushed: soft glossy combed lines
            c.globalAlpha = 0.28; c.strokeStyle = '#ffffff'; c.lineWidth = 2;
            c.beginPath(); c.moveTo(cell.x - 4, cell.y - 9); c.quadraticCurveTo(cell.x - 1, cell.y, cell.x + 2, cell.y + 9); c.stroke();
          }
        }
        c.globalAlpha = 1;
        if (this.done) sheen(c, dogBounds(a.dog, o), this.finishT);
      }, env.pr());
      ctx.restore();
      if (this.kick > 0.05 && !this.done) drawKickPaw(ctx, dogBounds(a.dog, o), this.lean > 0 ? -1 : 1, t, this.kick, coat.base);
      // twinkles on finished fur
      if (this.done || this.progress > 0.5) for (let i = 0; i < (this.done ? 9 : 3); i++) { const cell = cells[Math.floor((t * 3 + i * 17) % cells.length)]; const k = Math.sin(t * 6 + i * 2); if (cell && cell.v >= 1 && k > 0.6) drawTwinkle(ctx, cell.x, cell.y, 10 * k); }
      // the brush
      let cx, cy, idle = false;
      if (this.cursor && (this.down || this.t - (this.upT || 0) < 0.3)) { cx = this.cursor.x; cy = this.cursor.y; }
      else { idle = true; const bb = dogBounds(a.dog, o); cx = bb.x + bb.w * 0.78 + Math.sin(t * 2.2) * 40; cy = bb.y + bb.h * 0.55 + Math.cos(t * 2.2) * 10; }
      ctx.save(); ctx.globalAlpha = idle && !this.done ? 0.85 : 1; drawBrushTool(ctx, cx, cy, this.down ? Math.sin(t * 25) * 0.15 : 0, 1.5); ctx.restore();
      if (idle && !this.done && this.progress < 0.05) { ctx.save(); ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 4); ctx.strokeStyle = PAL.white; ctx.lineWidth = 5; ctx.setLineDash([2, 12]); ctx.beginPath(); ctx.moveTo(cx - 120, cy + 10); ctx.lineTo(cx - 20, cy); ctx.stroke(); ctx.restore(); }
    },
    draw() {},
  };
  return b;
}
// A glossy light band sweeping across a freshly finished coat (paint inside drawCoat).
function sheen(c, bb, t) {
  const u = (t % 1.3) / 1.0, x = bb.x - bb.w * 0.3 + (bb.w * 1.6) * u;
  const g = c.createLinearGradient(x - 110, bb.y, x + 110, bb.y + 80);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,235,${0.8 * Math.max(0, 1 - Math.max(0, t - 2) * 2)})`); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.globalAlpha = 1; c.fillStyle = g; c.fillRect(bb.x - 100, bb.y - 20, bb.w + 200, bb.h + 40);
  c.fillStyle = `rgba(255,250,225,${0.14 * Math.max(0, 1 - t / 2.4)})`; c.fillRect(bb.x - 100, bb.y - 20, bb.w + 200, bb.h + 40);
}
// A hind paw thumping the floor beside the sitting dog.
function drawKickPaw(ctx, bb, side, t, k, col) {
  const x = bb.x + bb.w / 2 + side * bb.w * 0.47, base = bb.y + bb.h - 10, lift = Math.abs(Math.sin(t * 11)) * 26 * k;
  ctx.save(); ctx.translate(x, base - lift); ctx.rotate(side * -0.5 * Math.min(1, lift / 26));
  ctx.fillStyle = col; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(0, 0, 20, 13, 0, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); for (const dx of [-7, 0, 7]) { ctx.moveTo(dx, 6); ctx.lineTo(dx, 12); } ctx.stroke();
  ctx.restore();
  if (lift < 4) { ctx.save(); ctx.strokeStyle = 'rgba(90,61,49,0.5)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; for (const a of [-0.6, 0, 0.6]) { ctx.beginPath(); ctx.moveTo(x + Math.sin(a) * 26, base + 6 - Math.cos(a) * 4); ctx.lineTo(x + Math.sin(a) * 36, base + 6 - Math.cos(a) * 10); ctx.stroke(); } ctx.restore(); }
}
function drawTwinkle(ctx, x, y, r) {
  ctx.save(); ctx.fillStyle = '#fffbe6'; ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill(); ctx.restore();
}
function drawTowel(ctx, L, t) {
  const y = L.bottom - 40;
  ctx.save();
  ctx.fillStyle = 'rgba(59,42,34,0.15)'; ctx.beginPath(); ctx.ellipse(W / 2, y + 14, 250, 44, 0, 0, 7); ctx.fill();
  // fluffy towel spread on your lap
  ctx.beginPath(); ctx.ellipse(W / 2, y, 246, 50, 0, 0, 7); ctx.fillStyle = '#a9d6f0'; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = '#fff6ea'; for (let x = -260; x < 260; x += 56) ctx.fillRect(W / 2 + x, y - 60, 20, 120);
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; for (let i = 0; i < 80; i++) { ctx.beginPath(); ctx.arc(W / 2 + ((i * 53) % 480) - 240, y - 46 + ((i * 29) % 92), 2.2, 0, 7); ctx.fill(); }
  ctx.restore();
  ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(W / 2, y, 246, 50, 0, 0, 7); ctx.stroke();
  // fringe
  ctx.strokeStyle = '#fff6ea'; ctx.lineWidth = 3;
  for (let a = 0.15; a < Math.PI - 0.1; a += 0.07) { const x = W / 2 + Math.cos(a) * 246, yy = y + Math.sin(a) * 50; ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + Math.cos(a) * 4, yy + 9); ctx.stroke(); }
  ctx.restore();
}
function drawBrushTool(ctx, x, y, wob, s = 1) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.5 + wob); ctx.scale(s, s);
  ctx.fillStyle = 'rgba(59,42,34,0.2)'; roundRect(ctx, -22, -6, 48, 22, 8); ctx.fill();
  ctx.fillStyle = '#c8935e'; roundRect(ctx, -7, 6, 14, 46, 7); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.3)'; roundRect(ctx, -4, 10, 4, 36, 2); ctx.fill();
  ctx.fillStyle = PAL.coral; roundRect(ctx, -26, -14, 52, 22, 9); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; roundRect(ctx, -20, -10, 30, 5, 2.5); ctx.fill();
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; for (let i = -22; i <= 22; i += 4.4) { ctx.beginPath(); ctx.moveTo(i, -14); ctx.lineTo(i + wob * 8, -26); ctx.stroke(); }
  ctx.restore();
}

// ---------------------------------------------------------------- bath (close-up in a big tub)
export function createBath(env) {
  const a = env.active();
  const shy = (a.dog.personality?.shy ?? 0.3) > 0.55;
  const geo = () => { const L = env.L(); const rimY = L.bottom - 168; return { L, rimY, cx: W / 2, rx: 238, groundY: rimY + 50 }; };
  const bath = {
    kind: 'bath', phase: 'enter', t: 0, progress: 0, rinseP: 0, lather: [], cells: null, done: false, startClean: a.dog.needs.clean,
    last: null, down: false, snd: 0, nozzle: null, idleT: 0, total: 0, shakeT: 0, drop: 0, splats: [],
    get tub() { const g = geo(); return { x: g.cx, y: g.rimY }; },
    start() {
      a.hold('sit', { tag: 'bath', ignoreFinger: true, expression: shy ? 'sad' : 'curious', tailWag: shy ? 0.2 : 0.7 });
      if (shy) { env.sfx('whine'); } else env.sfx('yip');
    },
    opts(settled = false) {
      const g = geo();
      const o = closeupOpts(a.dog, g.L, { pose: 'sit', now: env.now(), t: a.t, groundY: g.groundY, maxH: g.groundY - HUD_H - 40, widthFrac: 0.62 });
      if (!settled && this.phase === 'shake') o.pose = 'stand'; // stands up to shake off
      // drop into the tub at the start
      const k = settled ? 1 : clamp(this.t / 0.55, 0, 1); o.y -= (1 - k * k) * 360;
      let expression = shy ? (this.progress > 0.6 ? 'neutral' : 'sad') : (this.down && this.phase === 'scrub' ? 'blissful' : 'happy');
      if (this.phase === 'rinse') expression = shy ? 'sad' : 'blissful';
      if (this.phase === 'shake' || this.phase === 'out') expression = 'excited';
      if (this.phase === 'towel') expression = this.down ? 'blissful' : 'happy';
      if (this.phase === 'sparkle') expression = this.sparkleT < 0.6 ? 'blissful' : 'excited';
      return stageDog(env, a, o, { expression, tailWag: shy && this.progress < 0.6 ? 0.2 : 1,
        lookAt: this.phase === 'rinse' && this.nozzle ? this.nozzle : this.last && this.down ? this.last : { x: o.x, y: o.y + 300 } });
    },
    grid() { if (!this.cells) { const o = this.opts(true); const an = dogAnchors(a.dog, o), fr = Math.abs(an.mouth.y - an.head.y) * 0.95;
      this.cells = coverGrid(a.dog, o, 28, (r, x, y) => y < geo().rimY + 4 && r !== 'chin' && !(y > an.head.y + 4 && y < an.mouth.y + 30 && Math.abs(x - an.head.x) < fr)); if (!this.cells.length) this.cells = [{ x: W / 2, y: geo().rimY - 60, v: 0 }]; } return this.cells; },
    pdown(p) { this.down = true; this.last = { x: p.x, y: p.y }; this.idleT = 0; if (this.phase === 'rinse') this.nozzle = { x: p.x, y: p.y }; if (this.phase === 'towel') this.towel = { x: p.x, y: p.y }; },
    pmove(p) {
      const prev = this.last; this.last = { x: p.x, y: p.y };
      if (!this.down) return;
      if (this.phase === 'rinse') { this.nozzle = { x: p.x, y: p.y }; this.idleT = 0; return; }
      if (this.phase === 'towel' && prev) { this.towel = { x: p.x, y: p.y }; this.idleT = 0; this.rub(prev, p); return; }
      if (this.phase !== 'scrub' || !prev) return;
      const d = Math.hypot(p.x - prev.x, p.y - prev.y); if (d < 1) return;
      const o = this.opts();
      if (!dogHitTest(a.dog, o, p) || p.y > geo().rimY + 10) return;
      const face = this.face || (this.face = (() => { const an = dogAnchors(a.dog, this.opts(true)); return { x: an.head.x, y0: an.head.y + 4, y1: an.mouth.y + 30, rx: Math.abs(an.mouth.y - an.head.y) * 0.95 }; })());
      const onFace = q => q.y > face.y0 && q.y < face.y1 && Math.abs(q.x - face.x) < face.rx; // keep soap out of the eyes
      // lather blobs stick to the coat (clipped to the silhouette when drawn)
      const steps = Math.max(1, Math.floor(d / 10));
      for (let i = 0; i < steps && this.lather.length < 260; i++) {
        const u = (i + 1) / steps;
        const q = { x: prev.x + (p.x - prev.x) * u + R(-12, 12), y: prev.y + (p.y - prev.y) * u + R(-12, 12), r: R(20, 34), r0: 0, ph: R(0, 6) };
        if (onFace(q)) { if (Math.random() < 0.3) env.fx.spawn('bubble', q.x, q.y, { vx: R(-30, 30), vy: R(-90, -40), life: 1.2, size: R(14, 26) }); continue; }
        this.lather.push(q);
      }
      sweep(this.grid(), prev, p, 40, (c, w) => { c.v = Math.min(1, c.v + w * d / 45); });
      this.progress = this.cells.reduce((s, c) => s + c.v, 0) / this.cells.length;
      a.dog.needs.clean = clamp(Math.max(a.dog.needs.clean, this.startClean + (90 - this.startClean) * this.progress));
      if (Math.random() < d / 35) env.fx.spawn('bubble', p.x + R(-20, 20), p.y + R(-10, 10), { vx: R(-40, 40), vy: R(-110, -50), life: R(1.2, 2.2), size: R(18, 40) });
      this.snd -= d / 400; if (this.snd <= 0) { this.snd = 0.2; env.sfx(Math.random() < 0.5 ? 'brush' : 'pop'); }
      if (!shy && Math.random() < d / 900) { const h = dogAnchors(a.dog, o).head; env.fx.hearts(h.x + R(-50, 50), h.y - 10, 1, true); }
      if (Math.random() < d / 400) a.squashImpulse(0.05);
      if (this.progress >= 0.9 && this.phase === 'scrub') { this.phase = 'rinseReady'; env.sfx('sparkle'); env.fx.spawn('text', W / 2, geo().rimY - 330, { text: 'All soapy!', vy: -30, life: 1.4, size: 34, color: '#4a7fd8' }); }
    },
    pup() { this.down = false; },
    // towel-drying: rubbing over the coat dries it (coverage), with happy wiggles
    rub(prev, p) {
      const d = Math.hypot(p.x - prev.x, p.y - prev.y); if (d < 1) return;
      sweep(this.grid(), prev, p, 52, (c, w) => { c.v = Math.min(1, c.v + w * d / 50); });
      this.progress = this.cells.reduce((s, c) => s + c.v, 0) / this.cells.length;
      if (Math.random() < d / 60) env.fx.spawn('drop', p.x + R(-30, 30), p.y + R(-10, 10), { vx: R(-120, 120), vy: R(-160, -40), g: 900, floor: geo().rimY + 40, life: 0.7, size: R(10, 14), color: '#bfe6fa' });
      if (Math.random() < d / 500) { a.squashImpulse(0.06); a.wiggle = Math.max(a.wiggle, 0.15); }
      if (Math.random() < d / 900) { const h = dogAnchors(a.dog, this.opts()).head; env.fx.hearts(h.x + R(-40, 40), h.y - 10, 1, true); }
      this.snd -= d / 450; if (this.snd <= 0) { this.snd = 0.25; env.sfx('brush'); }
      if (this.progress >= 0.85) this.sparkle();
    },
    sparkle() {
      if (this.phase !== 'towel') return;
      this.phase = 'sparkle'; this.sparkleT = 0; this.progress = 1; this.towel = null; this.down = false;
      a.dog.bond = clamp(a.dog.bond + 2 * (1 - a.dog.bond / 130)); a.dog.needs.fun = clamp(a.dog.needs.fun + 3);
      const o = this.opts(), bb = dogBounds(a.dog, o);
      env.sfx('sparkle'); env.sfx('success'); a.squashImpulse(0.3);
      env.fx.burst('sparkle', bb.x + bb.w / 2, bb.y + bb.h * 0.45, 24, { speed: [100, 320], size: 30, jitter: 70 });
      env.fx.burst('star', bb.x + bb.w / 2, bb.y + bb.h * 0.3, 6, { speed: [60, 180], size: 26, jitter: 40 });
      env.fx.hearts(bb.x + bb.w / 2, bb.y + 20, 5, true);
      env.fx.spawn('text', W / 2, bb.y - 10, { text: 'Squeaky clean!', vy: -40, life: 1.6, size: 38, color: '#4a7fd8' });
      env.save();
    },
    rinse() {
      if (this.phase !== 'rinseReady') return;
      this.phase = 'rinse'; this.rinseT = 0; this.idleT = 0; env.sfx('splash');
      this.total = this.lather.reduce((s, l) => s + l.r * l.r, 0) || 1;
      const o = this.opts(), bb = dogBounds(a.dog, o);
      this.nozzle = { x: bb.x + bb.w * 0.2, y: bb.y - 20 };
    },
    update(dt) {
      this.t += dt;
      const g = geo();
      for (const l of this.lather) l.r0 = Math.min(1, l.r0 + dt * 6);
      for (const sp of this.splats) sp.t += dt; this.splats = this.splats.filter(sp => sp.t < sp.life);
      if (this.t > 0.55 && !this.landed) { this.landed = true; env.sfx('splash'); a.squashImpulse(0.4); env.fx.burst('drop', W / 2, g.rimY - 10, 26, { angle: -Math.PI / 2, spread: 2.6, speed: [200, 480], g: 1200, floor: g.rimY + 60, life: 1, size: 18, color: '#8fd0f2' }); }
      if (this.phase === 'enter' && this.t > 0.8) { this.phase = 'scrub'; if (shy) a.emote('?', 1.6); }
      if (this.phase === 'rinse') {
        this.rinseT += dt; this.idleT += dt;
        const o = this.opts(), bb = dogBounds(a.dog, o);
        if (!this.down && this.idleT > 1.2) { // gentle auto-sweep if you let go
          const k = this.idleT - 1.2;
          this.nozzle = { x: W / 2 + Math.sin(k * 1.7) * bb.w * 0.42, y: bb.y - 10 + Math.abs(Math.sin(k * 0.6)) * bb.h * 0.35 };
        }
        const n = this.nozzle; if (!n) return;
        const sw = 46; // stream half-width at the dog
        for (const l of this.lather) if (Math.abs(l.x - n.x) < sw + l.r * 0.5 && l.y > n.y - 10) { l.r -= dt * 70; l.y += dt * 60; }
        this.lather = this.lather.filter(l => l.r > 5);
        const left = this.lather.reduce((s, l) => s + l.r * l.r, 0);
        this.rinseP = clamp(1 - left / this.total, 0, 1);
        this.progress = this.rinseP;
        for (let i = 0; i < 3; i++) env.fx.spawn('drop', n.x + R(-sw, sw), g.rimY - 4, { vx: R(-200, 200), vy: R(-260, -80), g: 1200, floor: g.rimY + 40, life: 0.7, size: R(10, 18), color: '#bfe6fa' });
        if (Math.random() < dt * 4) env.sfx('splash');
        if (this.rinseP >= 0.97 || this.rinseT > 14) this.shakeOff();
      }
      if (this.phase === 'shake') {
        this.shakeT += dt;
        const A = this.shakeAmp(), sw = this.shakeOsc();
        if (A > 0.15) { // water flies off tangentially from the twisting coat, in sheets
          const o = this.opts(), bb = dogBounds(a.dog, o), cx = o.x, cy = bb.y + bb.h * 0.5, n = Math.round(dt * 160 * A);
          const spin = Math.sign(Math.cos(this.shakeT * Math.PI * 2 * 6.5)) || 1;
          for (let i = 0; i < n; i++) {
            const ang = R(0, Math.PI * 2), rx = bb.w * 0.48, ry = bb.h * 0.42, px = cx + Math.cos(ang) * rx, py = cy + Math.sin(ang) * ry;
            const sp = R(380, 820) * A, tx = -Math.sin(ang) * spin, ty = Math.cos(ang) * spin;
            env.fx.spawn('drop', px, py, { vx: (tx * 0.8 + Math.cos(ang) * 0.6) * sp, vy: (ty * 0.8 + Math.sin(ang) * 0.6) * sp - 120, g: 1200, floor: g.L.bottom - R(0, 40), life: 1.2, size: R(12, 24), color: Math.random() < 0.3 ? '#ffffff' : '#8fd0f2' });
          }
          if (Math.random() < dt * 9 * A && this.splats.length < 14) this.splats.push({ x: R(30, W - 30), y: R(HUD_H + 20, g.rimY), r: R(14, 34), t: 0, life: R(1.6, 2.6) }); // drops hit the screen
          if (Math.random() < dt * 5) env.sfx('splash');
        }
        a.wiggle = 0;
        if (this.shakeT > 2.1) { // on to the towel
          this.phase = 'towel'; this.progress = 0; this.idleT = 0; this.towelT = 0; for (const c of this.grid()) c.v = 0;
          env.fx.spawn('text', W / 2, g.rimY - 330, { text: 'Towel time!', vy: -30, life: 1.3, size: 32, color: '#c8644a' });
        }
      }
      if (this.phase === 'towel') {
        this.idleT += dt; this.towelT += dt;
        if (!this.down && this.idleT > 2.5) { // let go: the towel keeps rubbing gently by itself
          const o = this.opts(), bb = dogBounds(a.dog, o), k = this.idleT - 2.5;
          const prev = this.towel || { x: W / 2, y: bb.y + bb.h * 0.4 };
          const p = { x: W / 2 + Math.sin(k * 3.2) * bb.w * 0.38, y: bb.y + bb.h * (0.25 + 0.25 * (0.5 + 0.5 * Math.sin(k * 0.9))) };
          this.towel = p; this.rub(prev, p);
        }
      }
      if (this.phase === 'sparkle') {
        this.sparkleT += dt;
        if (Math.random() < dt * 10) { const bb = dogBounds(a.dog, this.opts()); env.fx.spawn('sparkle', bb.x + R(0.1, 0.9) * bb.w, bb.y + R(0.1, 0.7) * bb.h, { vy: -20, life: 0.8, size: R(16, 28) }); }
        if (this.sparkleT > 1.8) { this.phase = 'out'; this.done = true; }
      }
    },
    // full-body shake: head first, the body follows; amplitude builds, peaks and settles over ~1.8s
    shakeAmp() { const k = this.shakeT / 1.8; return k >= 1 ? 0 : Math.sin(Math.min(1, k * 1.25) * Math.PI) * (k < 0.15 ? k / 0.15 : 1); },
    shakeOsc(lag = 0) { return Math.sin((this.shakeT - lag) * Math.PI * 2 * 6.5); },
    shakeOff() {
      this.phase = 'shake'; this.shakeT = 0; this.lather = []; this.nozzle = null; a.squashImpulse(0.3);
      const n = a.dog;
      n.needs.clean = 100; n.stats.baths = (n.stats.baths || 0) + 1; n.bond = clamp(n.bond + 3 * (1 - n.bond / 130)); n.needs.fun = clamp(n.needs.fun + (shy ? 0 : 4));
      env.sfx('splash'); env.sfx('sparkle');
      const o = this.opts(), bb = dogBounds(a.dog, o);
      env.fx.spawn('text', W / 2, bb.y - 20, { text: 'Shake shake!', vy: -40, life: 1.4, size: 36, color: '#4a7fd8' });
      env.fx.burst('sparkle', W / 2, bb.y + bb.h * 0.4, 18, { speed: [120, 320], size: 30, jitter: 60 });
      env.save();
    },
    drawStage(ctx) {
      const g = geo(), t = env.time(), o = this.opts();
      drawBackdrop(ctx, g.L, 'bath', t);
      const slide = ease(this.t / 0.4), ty = (1 - slide) * 300;
      ctx.save(); ctx.translate(0, ty);
      drawTubBack(ctx, g, t);
      ctx.restore();
      // dog (with lather clipped to its coat)
      const cells = this.grid(), wig = a.wiggle > 0.01 ? Math.sin(a.t * 44) * a.wiggle : 0;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W, g.rimY + 6 + ty); ctx.clip(); // body below the waterline is hidden
      const wet = this.phase === 'rinse' || this.phase === 'shake' ? 1 : this.phase === 'towel' ? Math.max(0, 1 - this.progress * 1.1) : 0;
      const shaking = this.phase === 'shake' && this.shakeAmp() > 0.02;
      const bbS = shaking ? dogBounds(a.dog, o) : null, pivY = bbS ? bbS.y + bbS.h * 0.55 : o.y;
      const twist = (A, osc) => { ctx.translate(o.x, pivY); ctx.rotate(osc * 0.3 * A); ctx.scale(1 + 0.1 * A * Math.abs(osc), 1 - 0.05 * A); ctx.translate(-o.x, -pivY); };
      if (shaking) { // motion-blur ghosts at both ends of the twist
        const A = this.shakeAmp();
        for (const side of [-1, 1]) { ctx.save(); ctx.globalAlpha = 0.28 * A; twist(A, side); drawDog(ctx, a.dog, { ...o, expression: 'excited' }); ctx.restore(); }
        twist(A, this.shakeOsc());
      } else { ctx.translate(o.x, o.y); ctx.rotate(wig * 0.14); ctx.scale(1 + a.sq * 0.4, 1 - a.sq * 0.6); ctx.translate(-o.x, -o.y); }
      drawCoat(ctx, a.dog, o, c => {
        if (this.phase === 'sparkle' || this.phase === 'out') sheen(c, dogBounds(a.dog, o), this.sparkleT || 0);
        if (wet) { c.globalAlpha = wet; c.fillStyle = 'rgba(60,110,160,0.12)'; c.fillRect(0, 0, W, g.L.H); c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 3; for (let i = 0; i < 14; i++) { const x = o.x - 140 + i * 21, y0 = g.rimY - 260 + ((t * 120 + i * 37) % 240); c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y0 + 14); c.stroke(); } } c.globalAlpha = 1;
        for (const l of this.lather) { // foam layer 1: soft base
          const r = l.r * l.r0 * (1 + 0.05 * Math.sin(t * 3 + l.ph));
          c.fillStyle = '#eef8fd'; c.beginPath(); c.arc(l.x, l.y, r, 0, 7); c.fill();
        }
        for (const l of this.lather) { // layer 2: bubble shading + highlights
          const r = l.r * l.r0;
          c.fillStyle = 'rgba(255,255,255,0.95)'; c.beginPath(); c.arc(l.x - r * 0.15, l.y - r * 0.2, r * 0.7, 0, 7); c.fill();
          c.strokeStyle = 'rgba(143,208,242,0.35)'; c.lineWidth = 2; c.beginPath(); c.arc(l.x, l.y, r * 0.8, 0.3, 2.2); c.stroke();
        }
      }, env.pr());
      // foam that pokes out past the coat outline, so the suds look thick and 3D
      for (let i = 0; i < this.lather.length; i += 5) {
        const l = this.lather[i], r = l.r * l.r0 * 0.4, x = l.x + Math.sin(l.ph) * 10, y = l.y + Math.cos(l.ph) * 10;
        ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.arc(x + r * 0.9, y + r * 0.3, r * 0.7, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(169,214,240,0.5)'; ctx.beginPath(); ctx.arc(x + r * 0.2, y + r * 0.45, r * 0.45, 0, Math.PI); ctx.fill();
        ctx.fillStyle = 'rgba(244,167,185,0.5)'; ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.2, 0, 7); ctx.fill();
      }
      ctx.restore();
      ctx.save(); ctx.translate(0, ty); drawTubFront(ctx, g, t, this.phase === 'scrub' || this.phase === 'rinseReady' ? 1 : 0.5); ctx.restore();
      // tools
      if (this.phase === 'scrub' || this.phase === 'rinseReady') {
        let sx, sy, idle = false;
        if (this.last && this.down) { sx = this.last.x; sy = this.last.y; }
        else { idle = true; sx = W / 2 + 150 + Math.sin(t * 2) * 10; sy = g.rimY - 40 + Math.cos(t * 2) * 6; }
        drawSponge(ctx, sx, sy, this.down ? Math.sin(t * 30) * 0.12 : 0.2, idle ? 0 : 1, t);
      }
      if (this.phase === 'rinse' && this.nozzle) drawShower(ctx, this.nozzle, g, t);
      if (this.phase === 'shake' && this.shakeAmp() > 0.05) { // whoosh arcs either side of the shaking dog
        const A = this.shakeAmp(), bb = dogBounds(a.dog, o), cy = bb.y + bb.h * 0.5;
        ctx.save(); ctx.strokeStyle = `rgba(255,255,255,${0.85 * A})`; ctx.lineWidth = 5; ctx.lineCap = 'round';
        for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) {
          const r = bb.w * 0.55 + i * 18, a0 = sd > 0 ? -0.5 : Math.PI - 0.5;
          ctx.beginPath(); ctx.arc(o.x, cy, r, a0 + this.shakeOsc(i * 0.02) * 0.2, a0 + 1 + this.shakeOsc(i * 0.02) * 0.2); ctx.stroke();
        }
        ctx.restore();
      }
      for (const sp of this.splats) { // water drops on the glass
        const k = Math.min(1, sp.t * 8) * Math.max(0, 1 - sp.t / sp.life), y = sp.y + sp.t * sp.t * 14;
        ctx.save(); ctx.globalAlpha = k * 0.75;
        ctx.fillStyle = 'rgba(190,230,250,0.45)'; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(sp.x, y, sp.r, sp.r * 1.1, 0, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.ellipse(sp.x - sp.r * 0.35, y - sp.r * 0.4, sp.r * 0.25, sp.r * 0.18, -0.5, 0, 7); ctx.fill();
        ctx.restore();
      }
      if (this.phase === 'towel') {
        const bb = dogBounds(a.dog, o), tw = this.towel || { x: W / 2 + 150 + Math.sin(t * 2) * 8, y: g.rimY - 60 };
        drawBathTowel(ctx, tw.x, tw.y, this.down ? Math.sin(t * 18) * 0.12 : -0.2, t);
        if (!this.towel && this.progress < 0.05) { ctx.save(); ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 4); ctx.strokeStyle = PAL.white; ctx.lineWidth = 5; ctx.setLineDash([2, 12]); ctx.beginPath(); ctx.moveTo(tw.x - 40, tw.y); ctx.lineTo(bb.x + bb.w * 0.6, bb.y + bb.h * 0.35); ctx.stroke(); ctx.restore(); }
      }
    },
    draw() {},
  };
  return bath;
}
// A fluffy striped towel bunched in your hand.
function drawBathTowel(ctx, x, y, rot, t) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.fillStyle = 'rgba(59,42,34,0.18)'; roundRect(ctx, -70, -40, 146, 92, 30); ctx.fill();
  ctx.fillStyle = '#f4a7b9'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-72, -30); ctx.quadraticCurveTo(-40, -52, 0, -40); ctx.quadraticCurveTo(40, -54, 72, -32);
  ctx.quadraticCurveTo(84, 6, 70, 38); ctx.quadraticCurveTo(30, 54, 0, 44); ctx.quadraticCurveTo(-36, 56, -70, 40); ctx.quadraticCurveTo(-86, 4, -72, -30); ctx.closePath(); ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = PAL.cream; for (let i = -3; i <= 3; i++) ctx.fillRect(i * 26 - 6, -60, 11, 130);
  ctx.fillStyle = 'rgba(255,255,255,0.3)'; for (let i = 0; i < 40; i++) { ctx.beginPath(); ctx.arc(((i * 37) % 150) - 75, ((i * 23) % 96) - 48, 2.2, 0, 7); ctx.fill(); }
  ctx.restore(); ctx.stroke();
  ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.lineWidth = 2; // folds
  for (const [a, b] of [[-40, -10], [10, 8], [44, -14]]) { ctx.beginPath(); ctx.moveTo(a - 16, b - 10); ctx.quadraticCurveTo(a, b + 6, a + 16, b - 8); ctx.stroke(); }
  ctx.restore();
}
function drawTubBack(ctx, g, t) {
  const { cx, rimY, rx } = g;
  ctx.fillStyle = 'rgba(59,42,34,0.18)'; ctx.beginPath(); ctx.ellipse(cx, rimY + 160, rx + 10, 26, 0, 0, 7); ctx.fill();
  // inner back wall of the tub + water
  ctx.fillStyle = '#e8f3f8'; ctx.beginPath(); ctx.ellipse(cx, rimY, rx, 44, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#9fd3ef'; ctx.beginPath(); ctx.ellipse(cx, rimY + 10, rx - 16, 32, 0, 0, 7); ctx.fill();
}
function drawTubFront(ctx, g, t, foam) {
  const { cx, rimY, rx } = g;
  // water surface foam in front of the dog
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  for (let i = -8; i <= 8; i++) { const r = 18 + ((i * 7) % 3 + 3) % 3 * 5; ctx.beginPath(); ctx.arc(cx + i * 27, rimY + 18 + Math.sin(t * 3 + i) * 3 - (1 - Math.abs(i) / 8) * 6 * foam, r * (0.6 + 0.4 * foam), 0, 7); ctx.fill(); }
  // tub body
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(cx - rx, rimY);
  ctx.bezierCurveTo(cx - rx, rimY + 120, cx - rx + 40, rimY + 150, cx - rx + 90, rimY + 152);
  ctx.lineTo(cx + rx - 90, rimY + 152);
  ctx.bezierCurveTo(cx + rx - 40, rimY + 150, cx + rx, rimY + 120, cx + rx, rimY);
  ctx.ellipse(cx, rimY, rx, 44, 0, 0, Math.PI);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  const gr = ctx.createLinearGradient(0, rimY, 0, rimY + 150); gr.addColorStop(0, 'rgba(169,214,240,0)'); gr.addColorStop(1, 'rgba(169,214,240,0.45)');
  ctx.fillStyle = gr; ctx.fill();
  // rim lip
  ctx.strokeStyle = '#dbeef7'; ctx.lineWidth = 10; ctx.beginPath(); ctx.ellipse(cx, rimY, rx - 5, 41, 0, 0.05, Math.PI - 0.05); ctx.stroke();
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(cx, rimY, rx, 44, 0, 0, Math.PI); ctx.stroke();
  ctx.fillStyle = '#f4a7b9'; for (let i = -4; i <= 4; i++) { ctx.beginPath(); ctx.arc(cx + i * 46, rimY + 92 + Math.abs(i) * -2, 9, 0, 7); ctx.fill(); } // polka dots
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; roundRect(ctx, cx - rx + 30, rimY + 52, 70, 12, 6); ctx.fill();
  // claw feet
  ctx.fillStyle = '#e5b94a'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + sx * (rx - 70), rimY + 156, 22, 12, 0, 0, 7); ctx.fill(); ctx.stroke(); }
  // shampoo bottle on the rim + duck
  ctx.save(); ctx.translate(cx - rx + 34, rimY - 6);
  ctx.fillStyle = '#f4a7b9'; roundRect(ctx, -16, -52, 32, 52, 10); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PAL.white; roundRect(ctx, -10, -36, 20, 20, 5); ctx.fill(); icon(ctx, 'paw', 0, -26, 14, '#e05a7a');
  ctx.fillStyle = '#c7b6e8'; roundRect(ctx, -7, -64, 14, 14, 4); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.save(); ctx.translate(cx + rx - 58, rimY + 8 + Math.sin(t * 2) * 3); ctx.scale(-1.6, 1.6);
  ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.ellipse(0, 3, 11, 7, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(6, -5, 6, 0, 7); ctx.fill();
  ctx.fillStyle = '#f08a3a'; ctx.beginPath(); ctx.moveTo(11, -6); ctx.lineTo(17, -4); ctx.lineTo(11, -2); ctx.fill(); ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(8, -7, 1.4, 0, 7); ctx.fill();
  ctx.restore();
}
function drawSponge(ctx, x, y, rot, active, t) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); const sq = active ? 1 + Math.sin(t * 24) * 0.06 : 1; ctx.scale(sq, 2 - sq);
  ctx.fillStyle = 'rgba(59,42,34,0.2)'; roundRect(ctx, -34, -18, 72, 46, 14); ctx.fill();
  ctx.fillStyle = '#ffd34d'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; roundRect(ctx, -36, -24, 72, 44, 14); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#7fc89a'; roundRect(ctx, -36, 8, 72, 12, 6); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(200,140,40,0.45)'; for (const [px, py, r] of [[-20, -12, 4], [-4, -6, 3], [12, -14, 4.5], [22, -2, 3], [-14, 0, 2.5], [4, -18, 2.5]]) { ctx.beginPath(); ctx.arc(px, py, r, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,0.95)'; // foam on top
  for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.arc(i * 10, -24 + Math.sin(t * 5 + i) * 1.5, 7 + (i & 1) * 3, 0, 7); ctx.fill(); }
  ctx.restore();
}
function drawShower(ctx, n, g, t) {
  const bottom = g.rimY + 14;
  ctx.save();
  // the hose comes in from the top-right corner, so the shower head is never floating
  ctx.lineCap = 'round';
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 15;
  ctx.beginPath(); ctx.moveTo(W + 20, HUD_H + 10); ctx.bezierCurveTo(W - 40, HUD_H + 120, n.x + 140, n.y - 140, n.x + 26, n.y - 34); ctx.stroke();
  ctx.strokeStyle = '#b8c6cd'; ctx.lineWidth = 10; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 3; ctx.setLineDash([6, 8]); ctx.stroke(); ctx.setLineDash([]);
  // water stream: thick, translucent, with moving streaks
  const top = n.y + 10, w0 = 36, w1 = 66;
  const sg = ctx.createLinearGradient(0, top, 0, bottom);
  sg.addColorStop(0, 'rgba(150,215,250,0.92)'); sg.addColorStop(1, 'rgba(150,215,250,0.7)');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.moveTo(n.x - w0, top); ctx.lineTo(n.x + w0, top); ctx.lineTo(n.x + w1, bottom); ctx.lineTo(n.x - w1, bottom); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(74,127,216,0.45)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(n.x - w0, top); ctx.lineTo(n.x - w1, bottom); ctx.moveTo(n.x + w0, top); ctx.lineTo(n.x + w1, bottom); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(n.x - w0, top); ctx.lineTo(n.x + w0, top); ctx.lineTo(n.x + w1, bottom); ctx.lineTo(n.x - w1, bottom); ctx.closePath();
  ctx.save(); ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 3;
  for (let i = -4; i <= 4; i++) { for (let k = 0; k < 4; k++) { const yy = top + ((t * 520 + k * 90 + i * 37) % Math.max(60, bottom - top)); const xx = n.x + i * 9 * (1 + (yy - top) / Math.max(1, bottom - top) * 0.7); ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx, yy + 22); ctx.stroke(); } }
  ctx.restore();
  // splash crown where the stream meets the water
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.arc(n.x + i * 16, bottom - 4 - Math.abs(Math.sin(t * 14 + i)) * 10, 8, 0, 7); ctx.fill(); }
  // shower head (handheld), tilted down
  ctx.translate(n.x, n.y); ctx.rotate(0.35);
  ctx.fillStyle = '#d5dee3'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  roundRect(ctx, 8, -40, 18, 46, 8); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, 4, 38, 15, 0, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#9aa7ae'; for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.arc(i * 9, 8, 2.4, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.ellipse(-12, -2, 12, 4, 0, 0, 7); ctx.fill();
  ctx.restore();
}
