// Scene: home. The cosy room where up to three dogs live. Petting, feeding, water, brushing, baths,
// toys (fetch, tug, squeaky), poop clean-up, dog switcher, needs HUD and a close-up cuddle mode.
// Debug helpers for screenshots (see bottom): home.slowDrag(points, ms), home.debugPet(dogIndex, region, ms),
// home.regionPoint(dogIndex, region), home.setMode(mode, arg).
import { game } from '../game.js';
import { W, H, MAX_DOGS_AT_HOME } from '../config.js';
import { ui, PAL, text, panel, roundRect, icon, wrapText, font } from '../ui.js';
import { drawNav, NAV_H } from '../nav.js';
import { audio } from '../audio.js';
import { activeDog, clamp, useItem, hasItem, simHooks } from '../state.js';
import { TRICKS } from '../data/tricks.js';
import { ITEMS } from '../data/items.js';
import { drawDog, dogHitTest, dogBounds, dogAnchors } from '../dog/render.js';
import { DogActor } from '../dog/actor.js';
import { roomLayout, depthScale, drawRoomBack, drawBed, drawBowl, drawBasket, drawLighting, drawToy, drawLamp } from '../room.js';
import { createFx } from '../home/fx.js';
import { homeBrain, poopDelay, releaseLocks, goNap, randomSpot, spotFor, foodColor, hideSpot } from '../home/brain.js';
import { createPetting } from '../home/petting.js';
import { drawHud, actionIcon, HUD_H, hitZone } from '../home/hud.js';
import { createThrow, createTug } from '../home/toys.js';
import { createPour, giveTreat, createBrush, createBath } from '../home/care.js';
import { closeupOpts, drawHand, drawBackdrop } from '../home/closeup.js';

const R = (a, b) => a + Math.random() * (b - a);
const THROWABLE = new Set(['ball', 'disc', 'squeaky']);
const WORLD_MODES = new Set(['room', 'throw', 'tug']); // pointer coords go through the room camera

// Long absences leave a mark: accidents on the floor and a "we missed you" note for the home scene.
simHooks.push((state, now, dtH) => {
  if (dtH < 4 || !state.dogs || !state.dogs.length) return;
  state.home ??= {}; state.home.poops ??= [];
  const L = roomLayout(H), n = Math.min(3 - state.home.poops.length, Math.floor(dtH / 4));
  for (let i = 0; i < n; i++) { const p = randomSpot(L, 20, { others: state.home.poops }); state.home.poops.push({ x: clamp(p.x, 40, W - 40), y: p.y, at: now, seed: Math.random() }); }
  state.home.neglect = { at: now, hours: Math.round(dtH) };
});
// Neglect end point (dogs are never deleted): a dog left hungry or thirsty for many hours hides in the
// corner and won't play until it has been fed, watered and gently coaxed out (see coaxTap / onPetUnit).
simHooks.push((state, now, dtH) => {
  for (const d of state.dogs || []) {
    const n = d.needs; if (!n) continue;
    if (Math.min(n.hunger, n.thirst) < 12) d.lowH = (d.lowH || 0) + dtH; else d.lowH = Math.max(0, (d.lowH || 0) - dtH * 2);
    if (!d.hiding && d.lowH >= HIDE_AFTER_H) d.hiding = { at: now, coax: 0 };
  }
});
const HIDE_AFTER_H = 10;
const easeOutBack = k => { const c = 1.6; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
const easeInOut = k => k * k * (3 - 2 * k);

export const home = {
  actors: new Map(), list: [], mode: 'room', ctrl: null, pour: null, treat: null, press: null, finger: null, rings: [],
  L: null, fx: null, locks: { food: null, water: null, bed: null }, cu: null, menu: null,
  cam: { s: 1, tx: 0, ty: 0 }, trail: null, maxOverlap: 0, near: null,

  enter(params = {}) {
    const st = game.state;
    st.home ??= {}; st.home.food ??= { item: null, amount: 0, happy: 0 }; st.home.water ??= 60; st.home.poops ??= [];
    st.decor ??= { wallpaper: 'cream', floor: 'wood', rug: null, bed: 'basic' };
    this.L = roomLayout(H);
    this.fx = createFx();
    this.actors = new Map(); this.list = [];
    this.locks = { food: null, water: null, bed: null };
    this.mode = 'room'; this.ctrl = null; this.pour = null; this.treat = null; this.press = null; this.finger = null; this.rings = []; this.menu = null; this.cu = null;
    this.cam = { s: 1, tx: 0, ty: 0 }; this.trail = null; this.maxOverlap = 0; this.fingerScreen = null; this.near = null; this.fetchOverlap = 0;
    this.pet = createPetting(this.env());
    this.syncActors(true);
    if (params.mode) this.setMode(params.mode, params.arg);
  },
  exit() {
    for (const a of this.list) a.carry = null;
    this.pet && this.pet.active && this.pet.end(true);
    game.save();
  },
  onBack() {
    if (this.menu) { this.menu = null; return true; }
    if (this.mode !== 'room') { this.setMode('room'); return true; }
    return false;
  },

  // ------------------------------------------------------------ helpers
  activeDog() { return activeDog(game.state); },
  activeActor() { const d = this.activeDog(); return d ? this.actors.get(d.id) : null; },
  env() {
    const self = this;
    return {
      L: () => self.L, fx: self.fx, sfx: n => audio.play(n), now: () => game.now(), time: () => game.time,
      actors: () => self.list, active: () => self.activeActor(), toast: (m, ic) => ui.toast(m, { icon: ic }), save: () => game.save(),
      home: () => game.state.home, world: () => self.world, pr: () => game.pixelRatio || 2,
      // close-up hooks for toys/care: bring a dog right up to the camera / send it back
      nearUp: (a, o) => self.summon(a, { ...o, keep: true }), nearDown: (a, quick) => { if (self.near && (!a || self.near.actor === a)) self.dismissNear(quick); },
      onPetUnit: (a, info) => self.onPetUnit(a, info), onRough: (a) => self.onRough(a),
    };
  },
  ownedToys() { const inv = game.state.inventory; return Object.keys(inv).filter(id => ITEMS[id] && ITEMS[id].kind === 'toy' && inv[id] > 0); },
  ownedFood() { const inv = game.state.inventory; return Object.keys(inv).filter(id => ITEMS[id] && (ITEMS[id].kind === 'food' || ITEMS[id].kind === 'treat') && inv[id] > 0); },
  area() { const L = this.L; return { x0: L.walkX0, x1: L.walkX1, y0: L.walkY0, y1: L.walkY1 }; },

  syncActors(initial = false) {
    const dogs = game.state.dogs.slice(0, MAX_DOGS_AT_HOME);
    const ids = new Set(dogs.map(d => d.id));
    for (const id of [...this.actors.keys()]) if (!ids.has(id)) this.actors.delete(id);
    dogs.forEach((d, i) => {
      let a = this.actors.get(d.id);
      if (!a) {
        const L = this.L;
        const sp = initial ? randomSpot(L, 24, { others: [...this.actors.values()].map(o => ({ x: o.x, y: o.y })) }) : { x: W + 40, y: L.walkY1 - 40 };
        a = new DogActor(d, { x: sp.x, y: sp.y, area: this.area(), scaleAt: y => depthScale(this.L, y), brain: homeBrain });
        a.memo.poopIn = poopDelay(a, { now: game.now() }) * (initial ? R(0.5, 1) : 1);
        a.memo.emoteIn = R(2, 6);
        a.idleFor = 0; a.memo.pause = R(0.2, 2.5);
        this.actors.set(d.id, a);
        if (initial && d.needs.energy < 30 && !this.locks.bed) { a.x = this.L.bed.x; a.y = this.L.bed.y - 6; goNap(a, this.makeWorld()); }
      } else a.dog = d;
    });
    this.list = [...this.actors.values()];
  },
  makeWorld() {
    const self = this, st = game.state;
    this.world = this.world || {};
    Object.assign(this.world, {
      now: game.now(), actors: this.list, finger: this.finger && this.mode === 'room' && !this.pet.active ? this.finger : null, fx: this.fx, sfx: n => audio.play(n),
      L: this.L, home: st.home, locks: this.locks, toys: this.ownedToys().filter(id => id !== (this.ctrl && this.ctrl.id)), save: () => game.save(),
      onPoop: (x, y, a) => self.addPoop(x, y, a), selected: this.activeActor(),
    });
    return this.world;
  },
  addPoop(x, y, a) {
    const st = game.state; if (st.home.poops.length >= 3) return;
    st.home.poops.push({ x: clamp(x, 40, W - 40), y: clamp(y, this.L.walkY0, this.L.walkY1), at: game.now(), seed: Math.random() });
    this.fx.burst('poof', x, y - 6, 3, { speed: [10, 30], size: 26, life: 0.6, color: 'rgba(255,255,255,0.8)' });
    audio.play('pop');
    if (a.stage(game.now()) === 'puppy' && !this._toldPoop) { this._toldPoop = true; ui.toast(`Oops! ${a.dog.name} had a little accident. Tap to tidy.`); }
    game.save();
  },
  selectDog(id) {
    const st = game.state; const was = st.activeDogId;
    st.activeDogId = id; const a = this.actors.get(id);
    if (this.near && this.near.actor !== a) this.dismissNear(false);
    if (a && was !== id && a.dog.hiding) { this.mariNote(a.dog); game.save(); }
    else if (a && was !== id) {
      audio.play('yip'); a.emote('heart', 1.5);
      if (!a.isDoing('nap') && !a.isDoing('held') && !a.isDoing('bath') && !a.isDoing('eat') && !a.isDoing('drink') && this.mode === 'room') {
        // the chosen dog trots up to the front of the room so you can see it properly
        const L = this.L, front = a.y > L.walkY0 + (L.walkY1 - L.walkY0) * 0.55;
        const p = front ? { x: a.x, y: a.y } : spotFor(a, this.makeWorld(), true);
        a.plan([{ type: 'do', fn: x => x.hop(80) }, { type: 'goto', x: p.x, y: p.y, run: true, stop: 8, expression: 'excited', tailWag: 1, tag: 'come' },
          { type: 'pose', pose: 'sit', dur: 2.5, expression: 'happy', tailWag: 1, lookAt: { x: p.x, y: p.y + 400 }, tag: 'come', onStart: x => x.squashImpulse(0.2) }]);
      }
      game.save();
    }
    if (this.mode === 'closeup') this.setMode('closeup');
  },
  callDogs() {
    audio.play('whistle');
    this.dismissNear(true);
    const n = this.list.length;
    this.list.forEach((a, i) => {
      if (a.isDoing('bath') || a.isDoing('held')) return;
      if (a.dog.hiding) { a.emote('?', 1.5); return; } // too scared to come
      const x = W / 2 + (i - (n - 1) / 2) * 140, y = this.L.walkY1 - 26 - (i % 2) * 18;
      const wasAsleep = a.pose === 'sleep';
      const delay = (wasAsleep ? 0.9 : 0.15) + i * 0.15;
      a.plan([
        { type: 'pose', pose: wasAsleep ? 'lie' : 'stand', dur: delay, expression: wasAsleep ? 'sleepy' : 'excited', tailWag: 1, onStart: x => { x.emote('!', 1.2); x.squashImpulse(0.2); } },
        { type: 'goto', x, y, run: true, stop: 8, expression: 'excited', tailWag: 1, tag: 'come' },
        { type: 'pose', pose: 'sit', dur: 6, expression: 'happy', tailWag: 1, lookAt: { x, y: y + 400 }, tag: 'come', onStart: x => { x.squashImpulse(0.25); audio.play(i % 2 ? 'yip' : 'bark'); x.dog.bond = clamp(x.dog.bond + 0.2); } },
      ]);
    });
  },

  setMode(mode, arg) {
    const prev = this.mode, a = this.activeActor();
    this.menu = null;
    if (mode !== 'room' && mode !== prev && ['throw', 'tug', 'brush', 'bath', 'closeup'].includes(mode) && this.hidingBlock()) return;
    if (mode !== 'room' && mode !== 'throw' && this.near) { const na = this.near.actor; this.dismissNear(true); this.near.k = 0; this.updateNear(0); if (na && (mode !== 'tug')) na.release(); }
    if (prev === 'closeup' && this.pet.active) this.pet.end(true);
    if (prev === 'closeup' && a && mode !== 'closeup') { a.release(); this.pet.rolled = false; }
    if ((prev === 'brush' || prev === 'bath' || prev === 'tug' || prev === 'throw') && a && mode !== prev) {
      if (prev === 'tug' && a.carry === 'rope' && !(this.ctrl && this.ctrl.over)) a.carry = null;
      if (prev === 'throw' && this.ctrl && this.ctrl.carrier) { this.ctrl.carrier.carry = null; }
      a.lift = 0; a.lean = 0;
      if ((prev === 'brush' || prev === 'bath') && this.ctrl) { // back in the room: a happy, fresh dog trots out in front
        const done = this.ctrl.done, c = this.ctrl;
        a.release(); a.x = W / 2; a.y = this.L.walkY1 - 30; a.facing = 1;
        if (done) a.plan([{ type: 'do', fn: x => { x.hop(130); audio.play('bark'); } },
          { type: 'pose', pose: 'sit', dur: 2.2, expression: 'excited', tailWag: 1, lookAt: { x: a.x, y: a.y + 400 }, onStart: x => {
            const b = x.bounds(game.now()); this.fx.burst('sparkle', x.x, b.y + b.h / 2, 12, { speed: [60, 200], size: 22, jitter: 30 });
            this.fx.text(x.x, b.y - 10, c.kind === 'bath' ? 'Squeaky clean!' : 'Silky soft!', c.kind === 'bath' ? '#4a7fd8' : '#c8644a', 28);
          } }]);
      }
      if (a.isDoing('groom') || a.isDoing('bath') || a.isDoing('tug') || a.isDoing('fetch')) a.release();
      for (const o of this.list) if (o.isDoing('fetch')) o.release();
    }
    this.mode = mode; this.ctrl = null; if (prev !== mode) this.press = null;
    if (!a && mode !== 'room') { this.mode = 'room'; return; }
    const env = this.env();
    if (['tug', 'brush', 'bath'].includes(mode)) for (const o of this.list) if (o !== a && !o.isDoing('nap') && !o.isDoing('eat') && !o.isDoing('drink')) { o.release(); o.idleFor = 5; }
    if (mode === 'throw') { this.ctrl = createThrow(env, arg || 'ball'); a.look({ x: W / 2 - 40, y: this.L.bottom - 60 }, 2); a.emote('!', 1.2); audio.play('yip'); }
    else if (mode === 'tug') { this.ctrl = createTug(env); this.ctrl.start(); }
    else if (mode === 'brush') { a.lift = 0; this.ctrl = createBrush(env); this.ctrl.start(); }
    else if (mode === 'bath') { a.lift = 0; this.ctrl = createBath(env); this.ctrl.start(); }
    else if (mode === 'closeup') {
      this.cu = { t: 0 }; this.pet.rolled = false;
      a.hold(a.pose === 'sleep' ? 'lie' : 'sit', { tag: 'held', ignoreFinger: true });
      this.pet.view = { pose: 'sit', base: 'sit', expression: 'happy', tailWag: 0.8, lookAt: null, wiggle: 0 };
      audio.play('pant');
    }
  },

  // Personal space: dogs never walk through each other, never leave the screen and never sit on a poop.
  // Each dog has a floor footprint (body width x a shallow depth band). Two dogs whose footprints
  // overlap would be drawn "through" each other, so: walkers sidestep in depth before they get there,
  // goto targets are moved off other dogs, and any overlap left is pushed apart (hard cap: never deep).
  steer(dt, area, hidden) {
    const now = game.now(), L = this.L, poops = game.state.home.poops;
    const PIN = new Set(['held', 'touch', 'eat', 'drink', 'trick', 'tug', 'treat', 'near', 'hide']);
    const pinned = a => (a.cur && a.cur.type === 'pose' && PIN.has(a.cur.tag)) || a.pose === 'sleep' || a.isDoing('held') || a.isDoing('touch') || (a.memo.near && a.memo.near.phase !== 'come');
    const free = a => a !== hidden && !a.lift && a.z < 1 && !pinned(a) && !(this.mode === 'tug' && a.isDoing('tug'));
    const list = this.list.filter(a => a !== hidden);
    const sel = this.list.length > 1 ? this.activeActor() : null; // nobody walks or parks in front of the selected dog
    const fp = new Map(list.map(a => { const b = a.bounds(now); return [a, { hw: b.w * 0.42, d: 32 * a.scale, b }]; }));
    // 1) look ahead: a walker about to pass through another dog steps in front of / behind it
    for (const m of list) {
      if (!free(m) || !m.moving || m._px == null) continue;
      const vx = m.x - m._px, vy = m.y - m._py, len = Math.hypot(vx, vy); if (len < 0.05) continue;
      for (const o of list) {
        if (o === m) continue;
        const a = fp.get(m), b = fp.get(o), needX = a.hw + b.hw, needY = a.d + b.d;
        const dx = o.x - m.x, dy = o.y - m.y, ahead = (dx * vx + dy * vy) / len;
        const shield = o === sel && m.y > o.y; // passing in front of the selected dog: go round the back instead
        if (ahead <= 0 || Math.abs(dx) > needX + 60 || Math.abs(dy) > (shield ? Math.max(needY * 1.2, a.b.h * 0.9) : needY * 1.2)) continue;
        let sy = shield ? -1 : Math.sign(m.y - o.y) || (m.y > (area.y0 + area.y1) / 2 ? 1 : -1);
        if (m.y + sy * 12 > area.y1 || m.y + sy * 12 < area.y0) sy = -sy;
        m.y += sy * 170 * dt;
      }
    }
    // 2) goto targets: never aim at a spot another dog occupies (or is heading to)
    for (const m of list) {
      const tk = m.cur; if (!tk || tk.type !== 'goto' || tk.noAvoid) continue;
      for (const o of list) {
        if (o === m) continue;
        const a = fp.get(m), b = fp.get(o), needX = (a.hw + b.hw) * 1.05, needY = Math.max(a.d + b.d, 0.5 * Math.max(a.b.h, b.b.h));
        const ot = o.cur && o.cur.type === 'goto' ? o.cur : null;
        for (const q of ot ? [o, ot] : [o]) {
          const shield = o === sel && tk.y > q.y && Math.abs(tk.x - q.x) < needX && tk.y - q.y < a.b.h * 0.9;
          if (shield) { const by = q.y - needY; if (by > area.y0) { tk.y = by; continue; } }
          if (Math.abs(tk.x - q.x) < needX && Math.abs(tk.y - q.y) < needY) {
            const side = tk.x >= q.x ? 1 : -1;
            let nx = q.x + side * needX;
            if (nx < area.x0 || nx > area.x1) nx = q.x - side * needX;
            if (nx < area.x0 || nx > area.x1) { tk.y = clamp(q.y + (q.y > (area.y0 + area.y1) / 2 ? -1 : 1) * needY, area.y0, area.y1); }
            else tk.x = nx;
          }
        }
      }
    }
    // 3) resolve what is left
    let worst = 0;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const p = list[i], q = list[j];
      const fpp = free(p), fqq = free(q);
      const a = fp.get(p), b = fp.get(q), needX = a.hw + b.hw, needY = a.d + b.d;
      const dx = q.x - p.x, dy = q.y - p.y;
      const ox = needX - Math.abs(dx), oy = needY - Math.abs(dy);
      if (ox <= 0 || oy <= 0) continue;
      worst = Math.max(worst, Math.min(ox / needX, oy / needY));
      if (!fpp && !fqq) continue;
      let wp = fpp && fqq ? 0.5 : fpp ? 1 : 0;
      if (fpp && fqq && p.moving !== q.moving) wp = p.moving ? 0.8 : 0.2; // the walker yields
      const wq = 1 - wp;
      const sx = Math.sign(dx || (i % 2 ? 1 : -1)), sy = Math.sign(dy || (p.y < (area.y0 + area.y1) / 2 ? 1 : -1));
      // depth is the cheap axis (one dog simply ends up in front), unless the floor edge is in the way
      let useY = oy < ox * 0.8;
      if (useY && ((wp && (p.y - sy * oy * wp < area.y0 || p.y - sy * oy * wp > area.y1)) || (wq && (q.y + sy * oy * wq > area.y1 || q.y + sy * oy * wq < area.y0)))) useY = false;
      const over = useY ? oy : ox, allow = 0.15 * (useY ? needY : needX);
      const amt = Math.max(Math.min(over, 280 * dt), over - allow); // soft push, but never let it get deep
      if (useY) { p.y -= sy * amt * wp; q.y += sy * amt * wq; } else { p.x -= sx * amt * wp; q.x += sx * amt * wq; }
    }
    // 4) resting dogs that hide each other (one standing just in front of the other) shuffle apart sideways
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const p = list[i], q = list[j];
      if (p.moving || q.moving) continue;
      const a = fp.get(p), b = fp.get(q), front = p.y > q.y ? a : b;
      const needX = (a.hw + b.hw) * 0.9, dx = q.x - p.x, dy = Math.abs(q.y - p.y);
      const hidesSel = sel && (p === sel || q === sel) && (p === sel ? q.y > p.y : p.y > q.y);
      if (Math.abs(dx) >= needX || dy >= (hidesSel ? 0.9 : 0.55) * front.b.h) continue;
      // who moves: an idle dog doing nothing in particular; the selected dog keeps its spot
      const idle = d => free(d) && (!d.cur || !d.cur.tag) && !(d.memo.shuffleAt > game.time - 2.5);
      const mv = (idle(q) && q !== sel) ? q : (idle(p) && p !== sel) ? p : idle(q) ? q : idle(p) ? p : null;
      if (!mv) continue;
      const other = mv === p ? q : p, side0 = Math.sign(mv.x - other.x) || 1;
      let side = side0, tx = other.x + side * (needX + 16);
      if (tx < area.x0 + 10 || tx > area.x1 - 10) { side = -side0; tx = other.x + side * (needX + 16); }
      if (tx < area.x0 || tx > area.x1) continue;
      mv.memo.shuffleAt = game.time;
      mv.plan([{ type: 'goto', x: tx, y: mv.y, stop: 4 }, { type: 'pose', pose: 'sit', dur: R(1.5, 3), lookAt: { x: tx, y: mv.y + 400 } }]);
    }
    this.overlapNow = worst;
    if (this.mode === 'room') this.maxOverlap = Math.max(this.maxOverlap, worst);
    for (const a of list) {
      if (!free(a)) continue;
      // keep off poops (they stay visible on the floor)
      for (const pp of poops) {
        const dx = a.x - pp.x, dy = (a.y - pp.y) * 2, d = Math.hypot(dx, dy), need = 46 * a.scale;
        if (d < need) { const k = Math.min(need - d, 200 * dt) / Math.max(1, d); a.x += (dx || 1) * k; a.y += dy / 2 * k; }
      }
      a.y = clamp(a.y, area.y0, area.y1);
      // whole body on screen
      const b = fp.get(a).b, m = 6 + Math.max(0, this.cam.s - 1) * W * 0.7;
      if (b.x < m) a.x += Math.min(m - b.x, 300 * dt + 1);
      else if (b.x + b.w > W - m) a.x -= Math.min(b.x + b.w - (W - m), 300 * dt + 1);
    }
  },

  // ------------------------------------------------------------ close-up in the room
  // Touch a dog: it trots to the front of the room, turns to face you and comes right up to the
  // camera (actor.zoom + a gentle camera push), so petting is big and responsive. It stays close while
  // you play with it and wanders back into the room after a few quiet seconds.
  //   summon(a, { speedMul, expression, keep, x, onArrive })   dismissNear(quick)
  summon(a, { speedMul = 1, expression = 'excited', keep = false, x: fx, onArrive = null, coax = false } = {}) {
    if (!a) return;
    if (this.near && this.near.actor !== a) this.dismissNear(true);
    const L = this.L, x = fx ?? clamp(a.x, W / 2 - 60, W / 2 + 60), y = L.walkY1 - 2;
    const n = this.near && this.near.actor === a ? this.near : { actor: a, k: 0, Z: 1, t: 0 };
    Object.assign(n, { phase: 'come', idle: 0, keep, coax, onArrive, look: () => this.nearLook(a) });
    this.near = n; a.memo.near = n;
    const self = this;
    a.plan([
      { type: 'goto', x, y, run: speedMul >= 1, speedMul, stop: 5, tag: 'near', ignoreFinger: true, noAvoid: true, expression, tailWag: coax ? 0.2 : 1,
        onStart: x => { if (!coax) { x.emote('!', 0.9); x.squashImpulse(0.2); } } },
      { type: 'do', tag: 'near', fn: x => self.arriveNear(x) },
    ]);
  },
  arriveNear(a) {
    const n = this.near; if (!n || n.actor !== a) return;
    const L = this.L, now = game.now();
    const o = { ...a.opts(now), view: 'front', pose: 'sit', scale: a.baseScale * a.scaleAt(a.y) };
    const b = dogBounds(a.dog, o);
    const Ht = (L.bottom - HUD_H) * 0.6, Wt = W * 0.8;
    n.Z = clamp(Math.min(Ht / Math.max(1, b.h), Wt / Math.max(1, b.w)), 1, 3.8);
    n.phase = 'close'; n.idle = 0; n.t = 0;
    a.speed = 0; a.squashImpulse(0.3);
    audio.play(n.coax ? 'whine' : 'pant');
    a.hold('sit', { tag: 'near', ignoreFinger: true, expression: n.coax ? 'sad' : 'happy', tailWag: n.coax ? 0.3 : 1, lookAt: n.look });
    if (n.onArrive) { const f = n.onArrive; n.onArrive = null; f(a); }
  },
  // where a close-up dog looks: your finger, otherwise straight out of the screen at you
  nearLook(a) {
    if (this.finger && this.press) return this.finger;
    const h = a.head(game.now()); return { x: a.x + Math.sin(game.time * 0.7) * 20, y: h.y + 90 };
  },
  dismissNear(quick = false) {
    const n = this.near; if (!n) return;
    if (n.phase === 'leave') { if (quick) n.quick = true; return; }
    n.phase = 'leave'; n.quick = quick;
    if (this.pet.active && this.pet.actor === n.actor) { this.pet.end(true); n.actor.release(); }
  },
  updateNear(dt) {
    const n = this.near; if (!n) return;
    const a = n.actor;
    if (!this.list.includes(a)) { this.near = null; return; }
    n.t += dt;
    if (n.phase === 'come') {
      if (!a.isDoing('near')) { this.near = null; a.memo.near = null; a.zoom = 1; a.turn = 0; return; } // interrupted on the way
      n.k = Math.max(0, n.k - dt / 0.3);
    } else if (n.phase === 'close') {
      n.k = Math.min(1, n.k + dt / 0.5);
      const busy = (this.pet.active && this.pet.actor === a) || (this.press && this.press.actor === a) || a.carry;
      n.idle = busy || n.keep ? 0 : n.idle + dt;
      if (a.moving) { this.dismissNear(true); }                  // something sent it off (a call, a bowl, a chase)
      else if (n.idle > (n.coax ? 10 : 7)) this.dismissNear(false);
    } else if (n.phase === 'leave') {
      n.k = Math.max(0, n.k - dt / (n.quick ? 0.22 : 0.45));
      if (n.k <= 0) {
        this.near = null; a.memo.near = null; a.zoom = 1; a.turn = 0; a.petting = null;
        if (!n.quick && !a.moving) {
          if (a.dog.hiding) this.goHide(a);
          else a.plan([{ type: 'pose', pose: 'stand', dur: 0.3, expression: 'happy', tailWag: 0.9 }, { type: 'goto', ...spotFor(a, this.makeWorld(), true), stop: 6 },
            { type: 'pose', pose: 'sit', dur: 2, expression: 'happy', tailWag: 0.8 }]);
        }
        return;
      }
    }
    const k = n.k, grow = n.phase === 'leave' ? easeInOut(k) : easeOutBack(k);
    a.zoom = Math.max(0.6, 1 + (n.Z - 1) * grow);
    a.turn = n.phase === 'come' ? 0 : clamp(k * 1.6, 0, 1);
  },
  isNear(a) { const n = this.near; return !!(n && n.actor === a && n.phase === 'close' && n.k > 0.6); },
  // Petting regions on a dog facing you: you see its chest, not its belly (until it rolls over).
  nearRegion(a, q) {
    const r = a.hit(q, game.now());
    if (r === 'belly' && a.turn >= 0.999 && !this.pet.rolled) return 'chest';
    return r;
  },
  // The petting hand is sized to the dog it's touching: never bigger than the dog.
  handScale(a) { if (!a) return 1; const b = a.bounds(game.now()); return clamp(b.h / 200, 0.45, 1.3); },
  // Screen point near the active dog's head, for the HUD's "+N Fun" pop-ups.
  tickAnchor() {
    const a = this.activeActor(); if (!a) return null;
    const now = game.now();
    try {
      if (this.mode === 'closeup') { const o = this.cuOpts(now); return o ? dogAnchors(a.dog, o).head : null; }
      if ((this.mode === 'brush' || this.mode === 'bath') && this.ctrl && this.ctrl.opts) return dogAnchors(a.dog, this.ctrl.opts()).head;
    } catch (e) { return null; }
    return this.toScreen(a.head(now));
  },

  // ------------------------------------------------------------ neglect: hiding and coaxing
  goHide(a, { first = false } = {}) {
    const sp = hideSpot(this.L, this.list.indexOf(a));
    a.plan([
      { type: 'goto', x: sp.x, y: sp.y, speedMul: 0.6, stop: 6, tag: 'hide', noAvoid: true, expression: 'sad', tailWag: 0.05, ignoreFinger: true },
      { type: 'pose', pose: 'lie', dur: 8, tag: 'hide', face: 1, expression: 'sad', tailWag: 0, ignoreFinger: true, lookAt: x => ({ x: x.x + 90, y: x.y + 10 }),
        onStart: x => { x.facing = 1; if (first) { audio.play('whine'); x.emote('?', 1.5); } },
        onTick: (x, dt, t) => { x.wiggle = Math.max(x.wiggle, 0.05); t.w = (t.w || 0) - dt; if (t.w <= 0) { t.w = R(4, 8); if (Math.random() < 0.5) audio.play('whine'); } } },
    ]);
  },
  hidingReady(d) { const n = d.needs; return n.hunger >= 50 && n.thirst >= 50; },
  mariNote(d) {
    if (this.hidingReady(d)) ui.toast(`Mari: ${d.name} has eaten. Now sit close and coax them out with slow, gentle strokes.`, { icon: 'heart', important: true });
    else ui.toast(`Mari: ${d.name} was left hungry too long and is hiding, scared. Fill the food and water bowls first, then coax them out gently.`, { icon: 'heart', important: true });
  },
  coaxTap(a) {
    const d = a.dog;
    game.state.activeDogId = d.id;
    if (!this.hidingReady(d)) { a.emote(d.needs.hunger < d.needs.thirst ? 'food' : 'water', 2.2); a.wiggle = 0.25; audio.play('whine'); this.mariNote(d); return; }
    this.summon(a, { speedMul: 0.45, expression: 'sad', coax: true });
    ui.toast(`Slowly... ${d.name} is creeping out. Stroke gently.`, { icon: 'heart' });
  },
  // refuse play while hiding
  hidingBlock() {
    const a = this.activeActor(); if (!a || !a.dog.hiding) return false;
    a.emote('?', 1.5); audio.play('whine'); this.mariNote(a.dog); return true;
  },
  onPetUnit(a, { speed }) {
    const h = a.dog.hiding; if (!h) return;
    if (!this.hidingReady(a.dog)) return;
    if (speed > 650) { if (game.time - (this._slowT || 0) > 1.5) { this._slowT = game.time; const hd = a.head(game.now()); this.fx.text(hd.x, hd.y - 40, 'Slower...', '#6a7fb0', 24); } return; }
    h.coax = Math.min(1, (h.coax || 0) + 0.125);
    if (h.coax >= 1) {
      a.dog.hiding = null; a.dog.lowH = 0; a.dog.bond = clamp(a.dog.bond + 3);
      const hd = a.head(game.now());
      this.fx.hearts(hd.x, hd.y - 20, 8, true); this.fx.burst('sparkle', hd.x, hd.y, 14, { speed: [80, 260], size: 26 });
      this.fx.text(hd.x, hd.y - 80, 'Trust regained!', '#c8644a', 32);
      audio.play('success'); audio.play('yip'); a.hop(90);
      if (this.near && this.near.actor === a) this.near.coax = false;
      ui.toast(`Mari: Well done. ${a.dog.name} feels safe again. Keep those bowls full!`, { icon: 'heart', important: true });
      game.save();
    }
  },
  onRough(a) {
    if (!a.dog.hiding) return false;
    a.dog.hiding.coax = Math.max(0, (a.dog.hiding.coax || 0) - 0.3);
    audio.play('whine'); a.emote('angry', 1.4);
    ui.toast(`Too rough! ${a.dog.name} scurried back to the corner.`);
    this.dismissNear(false); // shrinks back, then goHide (updateNear)
    return true;
  },

  // ------------------------------------------------------------ camera
  // A gentle camera: during an interaction with the selected dog (touch, petting, eating, drinking,
  // treats, tricks) it eases in (up to 1.3x) and frames the dog; the room always fills the view.
  camGoal() {
    const n = this.near;
    if (n && n.k > 0.02 && (this.mode === 'room' || this.mode === 'throw')) { // push in on the dog at the glass
      const b = n.actor.bounds(game.now());
      return { x: n.actor.x, y: b.y + b.h * 0.5, s: 1 + 0.07 * n.k };
    }
    if (this.mode !== 'room') return null;
    const a = this.activeActor(); if (!a) return null;
    const now = game.now();
    if (this.pour && !this.pour.done) { const b = this.pour.kind === 'water' ? this.L.water : this.L.food; return { x: b.x, y: b.y - 70, s: 1.2 }; }
    const eating = a.cur && a.cur.type === 'pose' && (a.cur.tag === 'eat' || a.cur.tag === 'drink');
    if (eating || (a.isDoing('treat') && !a.moving) || a.isDoing('trick')) {
      const b = a.bounds(now); return { x: b.x + b.w / 2, y: b.y + b.h * 0.55, s: eating ? 1.3 : 1.2 };
    }
    return null;
  },
  updateCam(dt) {
    const c = this.cam, L = this.L, g = this.camGoal(), k = 1 - Math.exp(-dt * 2.6);
    const s0 = c.s, s1 = s0 + ((g ? g.s : 1) - s0) * k;
    let tx, ty;
    if (g && g.anchor) { // zoom about the finger, so the spot under it stays put
      const S = this.fingerScreen; tx = S.x - (S.x - c.tx) / s0 * s1; ty = S.y - (S.y - c.ty) / s0 * s1;
    } else {
      const cy = (HUD_H + L.bottom) / 2;
      const gx = g ? W / 2 - g.x * s1 : 0, gy = g ? cy - g.y * s1 : 0;
      tx = c.tx + (gx - c.tx) * k; ty = c.ty + (gy - c.ty) * k;
    }
    c.s = s1;
    c.tx = clamp(tx, W - W * s1, 0); c.ty = clamp(ty, L.bottom - L.bottom * s1, 0);
    if (Math.abs(c.s - 1) < 0.002 && !g) { c.s = 1; c.tx = 0; c.ty = 0; }
  },
  toWorld(p) { const c = this.cam; return { ...p, x: (p.x - c.tx) / c.s, y: (p.y - c.ty) / c.s }; },
  toScreen(p) { const c = this.cam; return { x: p.x * c.s + c.tx, y: p.y * c.s + c.ty }; },

  // Touching a dog in the room: it stops, turns to face your hand and leans in while your finger is on it.
  touchHold(d, p) {
    if (Math.abs(p.x - d.x) > 14 && Math.sign(p.x - d.x) !== d.facing) { d.facing = Math.sign(p.x - d.x); d.squashImpulse(0.15); }
    const pose = ['sit', 'lie', 'stand'].includes(d.pose) ? d.pose : 'stand';
    d.hold(pose, { tag: 'touch', ignoreFinger: true, expression: 'happy', tailWag: 1, lookAt: () => this.finger || p });
    d.speed = 0; d.squashImpulse(0.12);
    audio.play('pant');
  },

  // A stroke drawn on the floor or in the air is a trick sign for the selected dog (training/anywhere.js).
  // A sign it knows: it stops and performs (hearts + a little bond). Unknown/garbled: a puzzled reaction.
  async castTrick(pts) {
    const a = this.activeActor(); if (!a) return;
    if (this._anywhere === undefined) {
      try { this._anywhere = await import('../training/anywhere.js'); } catch (e) { this._anywhere = null; }
    }
    const mod = this._anywhere;
    if (mod && mod.isSignStroke && !mod.isSignStroke(pts)) return; // just a scribble
    if (this.mode !== 'room' || this.activeActor() !== a) return;
    if (a.pose === 'sleep' || a.isDoing('bath') || a.isDoing('held') || a.isDoing('eat') || a.isDoing('drink')) { a.emote(a.pose === 'sleep' ? 'sleep' : '?', 1.2); return; }
    let r = null, u = null;
    if (mod && mod.castSign) { try { r = mod.castSign(a.dog, pts); } catch (e) { r = null; } }
    if (!r) { try { u = mod && mod.unknownReaction ? mod.unknownReaction(a.dog, pts) : null; } catch (e) { u = null; } u = u || { kind: 'tilt', pose: 'stand', line: 'Hmm?', sound: 'whine' }; }
    const ok = !!(r && r.ok), name = r ? (r.name || TRICKS[r.trickId]?.name) : null;
    const pose = r ? (ok ? (r.pose || TRICKS[r.trickId]?.pose || 'sit') : (r.pose || 'sit')) : (u.pose || 'stand');
    const motion = r ? !!r.motion || ['spin', 'roll', 'jump'].includes(pose) : false;
    const line = r ? (r.line || (ok ? `${name}!` : 'Not quite...')) : u.line;
    const self = this, look = { x: a.x, y: a.y + 400 };
    a.plan([
      { type: 'pose', pose: a.pose === 'lie' ? 'lie' : 'stand', dur: 0.35, expression: 'curious', tailWag: 0.8, tag: 'trick', lookAt: look,
        onStart: x => { x.emote(ok ? '!' : '?', 0.8); x.squashImpulse(0.12); } },
      { type: 'pose', pose, dur: motion ? 1.2 : 2, tag: 'trick', expression: ok ? 'excited' : 'curious', tailWag: ok ? 1 : 0.5, lookAt: look,
        onStart: x => {
          const h = x.head(game.now());
          if (ok) {
            if (pose === 'jump') x.hop(170); else x.squashImpulse(0.25);
            self.fx.hearts(h.x, h.y - 14, 4, true); self.fx.burst('sparkle', x.x, h.y, 6, { speed: [60, 160], size: 18 });
            x.dog.bond = clamp(x.dog.bond + 1.5 * (1 - x.dog.bond / 130)); x.dog.needs.fun = clamp(x.dog.needs.fun + 3);
            audio.play('success'); audio.play('bark');
          } else {
            x.emote('?', 2); audio.play(r ? 'whine' : (u.sound || 'whine'));
            if (!r && u.kind === 'bow') x.hop(60);
          }
          self.fx.text(h.x, h.y - 64, ok ? `${name || 'Good dog'}!` : r ? 'Almost!' : '?', ok ? '#c8644a' : '#8a6a5a', ok ? 30 : 26);
          if (line) ui.toast(line, { icon: ok ? 'star' : undefined });
          game.save();
        } },
      { type: 'pose', pose: motion || !ok ? 'sit' : pose, dur: motion ? 1 : 0.6, expression: ok ? 'happy' : 'neutral', tailWag: ok ? 1 : 0.5, tag: 'trick', lookAt: look },
      { type: 'pose', pose: 'sit', dur: 1, expression: ok ? 'happy' : 'neutral', tailWag: ok ? 1 : 0.6, lookAt: look },
    ]);
  },


  // ------------------------------------------------------------ actions
  doFeed(itemId) {
    const st = game.state, it = ITEMS[itemId]; if (!it || !hasItem(st, itemId)) return;
    this.menu = null;
    if (it.kind === 'treat') {
      if (this.treat && !this.treat.done) return;
      useItem(st, itemId); this.treat = giveTreat(this.env(), itemId); game.save(); return;
    }
    if (this.pour && !this.pour.done) return;
    useItem(st, itemId); this.pour = createPour(this.env(), 'food', itemId); game.save();
  },
  doWater() { if (this.pour && !this.pour.done) return; this.pour = createPour(this.env(), 'water', 'water'); },
  cuOpts(now) {
    const a = this.activeActor(); if (!a) return null;
    const v = this.pet.view || {};
    const o = closeupOpts(a.dog, this.L, { pose: v.pose || 'sit', now, t: a.t, groundY: this.L.bottom - 30 });
    o.expression = v.expression || 'happy'; o.tailWag = v.tailWag ?? 0.8;
    o.lookAt = v.lookAt || this.finger || { x: W / 2, y: this.L.bottom + 200 };
    o.dirty = clamp((72 - a.dog.needs.clean) / 62, 0, 1);
    if (this.pet.active && this.finger) o.petting = { x: this.finger.x, y: this.finger.y, region: this.pet.region };
    return o;
  },
  // Close-up regions: from the front you see the chest, not the belly (until the dog rolls over).
  cuRegion(p) {
    const a = this.activeActor(); if (!a) return null;
    const r = dogHitTest(a.dog, this.cuOpts(game.now()), p);
    if (r === 'belly' && !this.pet.rolled) return 'chest';
    return r;
  },

  // ------------------------------------------------------------ update
  update(dt) {
    const st = game.state;
    this.L = roomLayout(H);
    this.syncActors();
    const act0 = this.activeActor();
    const staged = act0 && ['tug', 'brush', 'bath', 'closeup'].includes(this.mode);
    if (staged) this.L.avoid = this.mode === 'tug' ? { x: W / 2, y: this.L.walkY1 - 80, rx: 290, ry: 120 } : { x: act0.x, y: act0.y, rx: 160, ry: 80 };
    const world = this.makeWorld();
    world.stage = staged ? { actor: act0 } : null;
    releaseLocks(this.locks);
    const area = this.area();
    for (const a of this.list) {
      a._px = a.x; a._py = a.y;
      a.area = area;
      a.memo.poopIn -= dt;
      a.memo.emoteIn -= dt;
      if (a.memo.emoteIn <= 0) {
        a.memo.emoteIn = R(7, 12);
        const n = a.dog.needs;
        const kind = n.hunger < 30 ? 'food' : n.thirst < 30 ? 'water' : (n.energy < 20 && a.pose !== 'sleep') ? 'sleep' : n.clean < 25 ? 'bath' : n.fun < 25 ? 'ball' : (a.dog.bond > 70 && Math.random() < 0.25 ? 'heart' : null);
        if (kind && !a.bubble && a.pose !== 'sleep') { a.emote(kind, 2.6); if (kind !== 'heart' && Math.random() < 0.5) audio.play('whine'); }
      }
      a.update(dt, world);
    }
    this.updateNear(dt);
    for (const a of this.list) { // zoom back to normal size unless up close (or tugging: the tug dog plays big)
      if (a.memo.near) continue;
      let zt = 1;
      if (this.mode === 'tug' && a === act0 && this.ctrl && !this.ctrl.over && a.isDoing('tug')) {
        a.memo.tugZ ??= clamp(210 / Math.max(1, a.bounds(game.now()).h / a.zoom), 1.3, 2.4); zt = a.memo.tugZ;
      } else a.memo.tugZ = null;
      a.zoom += (zt - a.zoom) * Math.min(1, dt * 5); if (Math.abs(a.zoom - zt) < 0.002) a.zoom = zt;
      a.turn = Math.max(0, a.turn - dt * 4);
    }
    this.steer(dt, area, staged ? act0 : null);
    if (this.mode === 'throw') this.fetchOverlap = Math.max(this.fetchOverlap, this.overlapNow || 0);
    this.updateCam(dt);
    // a dog that has just tipped over into hiding (live, while you watch) slinks off to the corner
    for (const a of this.list) {
      if (a.dog.hiding && !a.memo.hid && !a.memo.near && !a.isDoing('eat') && !a.isDoing('drink') && this.mode === 'room') {
        a.memo.hid = true; this.goHide(a, { first: true });
        if (!this._toldHide) { this._toldHide = true; this.mariNote(a.dog); }
      }
      if (!a.dog.hiding) a.memo.hid = false;
    }
    // came back after a long time away: the dogs let you know
    if (st.home.neglect && st.dogs.length) {
      const nm = st.dogs.slice(0, 3).map(d => d.name);
      ui.toast(`${nm.length > 1 ? nm.slice(0, -1).join(', ') + ' and ' + nm[nm.length - 1] : nm[0]} missed you! They need food, water and cuddles.`, { icon: 'heart' });
      for (const a of this.list) if (a.pose !== 'sleep') { a.emote(a.dog.needs.hunger < a.dog.needs.thirst ? 'food' : 'water', 3); a.memo.emoteIn = R(4, 8); }
      audio.play('whine');
      delete st.home.neglect; game.save();
    }
    const pr = this.press;
    // a finger resting on a dog: it leans into your hand
    if (pr && pr.kind === 'dog' && this.finger && pr.actor.isDoing('touch')) pr.actor.leanT = clamp((this.finger.x - pr.actor.x) / 260, -1, 1) * 0.11;
    // finger follow (hold still on the floor)
    if (pr && pr.kind === 'floor' && !pr.following && (pr.len || 0) < 24 && game.time - pr.t0 > 0.35) {
      const a = this.activeActor();
      if (a && !a.isDoing('bath') && !a.isDoing('held')) {
        pr.following = true;
        a.plan([{ type: 'follow', target: () => this.finger ? { x: this.finger.x, y: Math.max(this.L.walkY0, this.finger.y + 20) } : null, run: (x) => this.finger && Math.hypot(this.finger.x - x.x, this.finger.y - x.y) > 160,
          dur: 30, stop: 30, expression: 'excited', tailWag: 1, tag: 'follow', waitPose: 'sit', lookAt: () => this.finger }]);
        audio.play('yip');
      }
    }
    // a finger still resting on a dog that has just come up close: start petting straight away
    const nr = this.near;
    if (pr && pr.kind === 'dog' && !pr.petting && nr && nr.actor === pr.actor && this.isNear(pr.actor) && this.finger && !this.pet.active && pr.actor.hit(this.finger, game.now())) {
      this.pet.begin(pr.actor, this.finger, q => this.nearRegion(pr.actor, q)); pr.petting = true;
    }
    this.pet.update(dt);
    if (this.pet.active && (this.mode === 'room' || this.mode === 'throw') && !this.pet.actor.isDoing('held')) this.pet.active = false; // interrupted
    // renderer petting response (head pushes into the hand, eyes close, blurred wag) while a finger is on the dog
    for (const a of this.list) a.petting = null;
    if (this.pet.active && this.finger && this.pet.actor && this.mode !== 'closeup') this.pet.actor.petting = { x: this.finger.x, y: this.finger.y, region: this.pet.region };
    this.fx.update(dt);
    if (this.ctrl && this.ctrl.update) this.ctrl.update(dt);
    if (this.pour) { this.pour.update(dt); if (this.pour.done && this.pour.t > this.pour.dur + 0.1) this.pour = null; }
    if (this.treat) { this.treat.update(dt); if (this.treat.done) this.treat = null; }
    if (this.mode === 'brush' && this.ctrl && this.ctrl.done && this.ctrl.finishT > 2.6) this.setMode('room');
    if (this.mode === 'bath' && this.ctrl && this.ctrl.done) this.setMode('room');
    if (this.mode === 'tug' && this.ctrl && this.ctrl.over) { this.ctrl.overT = (this.ctrl.overT || 0) + dt; if (this.ctrl.overT > 3) this.setMode('room'); }
    if (this.cu) this.cu.t += dt;
    for (const r of this.rings) r.t += dt; this.rings = this.rings.filter(r => r.t < 0.7);
    if (this.trail && !this.trail.live) this.trail.t += dt;
    // idle close-up: the dog looks at you and breathes; occasionally tilts its head
    if (this.mode === 'closeup' && !this.pet.active && this.pet.view && Math.random() < dt * 0.25) this.pet.view.expression = ['happy', 'curious', 'happy', 'excited'][Math.floor(Math.random() * 4)];
  },

  // ------------------------------------------------------------ input
  onDown(p) {
    const now = game.now(), L = this.L, raw = { x: p.x, y: p.y };
    if (WORLD_MODES.has(this.mode)) { this.fingerScreen = raw; p = this.toWorld(p); }
    this.finger = { x: p.x, y: p.y };
    if (this.menu) { this.menu = null; return; }
    const a = this.activeActor();
    if (this.mode === 'closeup') {
      const o = this.cuOpts(now);
      if (o && dogHitTest(a.dog, o, p)) { this.pet.begin(a, p, q => this.cuRegion(q), { closeup: true }); this.press = { kind: 'cu' }; }
      return;
    }
    if (this.mode === 'throw' && this.ctrl && this.ctrl.down(p)) { this.press = { kind: 'toy' }; return; }
    if (this.mode === 'tug' && this.ctrl && this.ctrl.down(p)) { this.press = { kind: 'tug' }; return; }
    if (this.mode === 'brush' && this.ctrl) { this.ctrl.pdown(p); this.ctrl.pmove(p); this.press = { kind: 'brush' }; return; }
    if (this.mode === 'bath' && this.ctrl) { this.ctrl.pdown(p); this.press = { kind: 'bath' }; return; }
    // poop
    const poops = game.state.home.poops;
    for (let i = poops.length - 1; i >= 0; i--) {
      const q = poops[i];
      if (Math.hypot(p.x - q.x, (p.y - (q.y - 12)) * 1.2) < 34) { this.cleanPoop(i); this.press = null; return; }
    }
    // dogs, front-most first
    const sorted = [...this.list].sort((x, y) => y.y - x.y);
    for (const d of sorted) {
      const region = d.hit(p, now);
      if (region) {
        this.press = { kind: 'dog', actor: d, p0: { x: p.x, y: p.y }, t0: game.time, region };
        if (this.mode !== 'room' && this.mode !== 'throw') return;
        if (this.isNear(d) && !d.isDoing('fetch')) { // up close: petting starts the moment you touch
          game.state.activeDogId = d.dog.id;
          this.pet.begin(d, p, q => this.nearRegion(d, q)); this.press.petting = true;
          return;
        }
        if (this.mode !== 'room') return;
        if (d.dog.hiding) { this.press.coax = true; this.coaxTap(d); return; }
        if (d.pose !== 'sleep' && !['bath', 'held', 'fetch', 'tug', 'eat', 'drink', 'treat'].some(t => d.isDoing(t)) && !(this.near && this.near.actor === d)) {
          // anywhere in the room: the dog trots right up to the glass to see you
          if (game.state.activeDogId !== d.dog.id) { game.state.activeDogId = d.dog.id; audio.play('yip'); }
          this.summon(d); this.press.summoned = true;
        }
        return;
      }
    }
    const pts = [{ x: raw.x, y: raw.y, t: game.time }];
    if (p.y > L.floorTop - 10 && p.y < L.bottom) this.press = { kind: 'floor', p0: { x: p.x, y: p.y }, t0: game.time, pts, len: 0 };
    else this.press = { kind: 'wall', p0: { x: p.x, y: p.y }, t0: game.time, pts, len: 0 };
  },
  onMove(p) {
    if (!game.pointer.down && !this.press) return;
    const raw = { x: p.x, y: p.y };
    if (WORLD_MODES.has(this.mode)) { this.fingerScreen = raw; p = this.toWorld(p); }
    this.finger = { x: p.x, y: p.y };
    const pr0 = this.press;
    if (pr0 && (pr0.kind === 'floor' || pr0.kind === 'wall') && pr0.pts && !pr0.following) { // a stroke: maybe a trick sign
      const l = pr0.pts[pr0.pts.length - 1]; pr0.len += Math.hypot(raw.x - l.x, raw.y - l.y);
      pr0.pts.push({ x: raw.x, y: raw.y, t: game.time });
      if (pr0.len > 30 && this.mode === 'room') this.trail = { pts: pr0.pts, t: 0, live: true };
    }
    const pr = this.press; if (!pr) { if (this.mode === 'brush' && this.ctrl) this.ctrl.pmove(p); return; }
    if (pr.kind === 'cu') { this.pet.move(p); return; }
    if (['toy', 'tug', 'brush', 'bath'].includes(pr.kind) && !this.ctrl) { this.press = null; return; }
    if (pr.kind === 'toy') { this.ctrl.move(p); return; }
    if (pr.kind === 'tug') { this.ctrl.move(p); return; }
    if (pr.kind === 'brush') { this.ctrl.pmove(p); return; }
    if (pr.kind === 'bath') { this.ctrl.pmove(p); return; }
    if (pr.kind === 'dog') { if (this.pet.active && pr.petting) this.pet.move(p); }
  },
  onUp(p) {
    const pr = this.press; this.press = null;
    if (WORLD_MODES.has(this.mode)) p = this.toWorld(p);
    this.finger = null; this.fingerScreen = null;
    if (this.trail) this.trail.live = false;
    if (!pr) return;
    if (pr.kind === 'dog' && !pr.petting && pr.actor.isDoing('touch')) pr.actor.release();
    if ((pr.kind === 'floor' || pr.kind === 'wall') && !pr.following && pr.len > 60 && this.mode === 'room') { this.castTrick(pr.pts); return; }
    if (pr.kind === 'cu') { this.pet.end(); return; }
    if (['toy', 'tug', 'brush', 'bath'].includes(pr.kind) && !this.ctrl) return;
    if (pr.kind === 'toy') { this.ctrl.up(p); return; }
    if (pr.kind === 'tug') { this.ctrl.up(p); return; }
    if (pr.kind === 'brush' || pr.kind === 'bath') { this.ctrl.pup(p); return; }
    if (pr.kind === 'dog') {
      if (pr.petting) { if (this.pet.active) this.pet.end(); return; }
      const a = pr.actor;
      if (pr.summoned || pr.coax || this.mode !== 'room') return;
      if (game.state.activeDogId !== a.dog.id) { this.selectDog(a.dog.id); return; }
      if (a.pose === 'sleep') { a.emote('sleep', 1.5); a.look({ x: p.x, y: p.y }, 1); audio.play('pant'); return; }
      if (this.isNear(a)) { a.hop(90); audio.play('bark'); a.emote('heart', 1.3); } // a tap up close: a happy bounce
      return;
    }
    if (pr.kind === 'floor') {
      const a = this.activeActor(); if (!a) return;
      if (pr.len > 30 && !pr.following) return; // a short scribble: neither a call nor a sign
      if (pr.following) { if (a.isDoing('follow')) a.plan([{ type: 'pose', pose: 'sit', dur: 2.5, expression: 'happy', tailWag: 1, lookAt: { x: p.x, y: p.y } }]); return; }
      if (this.mode !== 'room' && this.mode !== 'throw') return;
      if (a.isDoing('bath') || a.isDoing('held') || a.isDoing('fetch')) return;
      this.rings.push({ x: p.x, y: p.y, t: 0 });
      const ty = clamp(p.y + 10, this.L.walkY0, this.L.walkY1);
      const far = Math.hypot(p.x - a.x, ty - a.y) > 180;
      a.plan([
        { type: 'pose', pose: a.pose === 'sleep' ? 'lie' : 'stand', dur: a.pose === 'sleep' ? 0.8 : 0.1, expression: 'curious', onStart: x => x.emote('!', 1) },
        { type: 'goto', x: p.x, y: ty, run: far, stop: 8, expression: 'excited', tailWag: 1, tag: 'come' },
        { type: 'pose', pose: 'sit', dur: 3, expression: 'happy', tailWag: 1, lookAt: { x: p.x, y: ty + 400 }, onStart: x => { x.squashImpulse(0.2); audio.play('yip'); } },
      ]);
    }
  },
  cleanPoop(i) {
    const st = game.state, q = st.home.poops[i];
    st.home.poops.splice(i, 1);
    this.fx.burst('poof', q.x, q.y - 10, 5, { speed: [20, 70], size: 30, life: 0.7 });
    this.fx.burst('sparkle', q.x, q.y - 14, 6, { speed: [60, 160], size: 18 });
    st.money += 3; this.fx.text(q.x, q.y - 40, '+3', '#b8862b', 26);
    audio.play('pop'); audio.play('coin');
    if (!st.home.poops.length) ui.toasts = ui.toasts.filter(t => !/accident|missed you/.test(t.msg)); // the "oops" note goes once it's tidy
    if (!this._toldTidy) { this._toldTidy = true; ui.toast('All tidy! +3 coins', { icon: 'coin' }); }
    game.save();
  },

  // ------------------------------------------------------------ draw
  draw(ctx) {
    const st = game.state, L = this.L || roomLayout(H), now = game.now(), t = game.time;
    const cam = this.cam;
    ctx.save(); ctx.translate(cam.tx, cam.ty); ctx.scale(cam.s, cam.s); // room camera (identity unless framing an interaction)
    drawRoomBack(ctx, st.decor, L, { now, t, pixelRatio: game.pixelRatio || 2 });
    const items = [];
    const bedId = st.decor.bed || 'basic';
    items.push({ y: L.floorTop + 14, d: () => drawLamp(ctx, L, now, t) });
    items.push({ y: L.bed.y - 40, d: () => drawBed(ctx, bedId, L.bed.x, L.bed.y, 'back', t) });
    items.push({ y: L.bed.y + 2, d: () => drawBed(ctx, bedId, L.bed.x, L.bed.y, 'front', t) });
    const inUse = this.ctrl && this.ctrl.id ? this.ctrl.id : (this.mode === 'tug' ? 'rope' : null);
    const carried = new Set(this.list.map(a => a.carry).filter(Boolean));
    const basketToys = this.ownedToys().filter(id => id !== inUse && !carried.has(id));
    items.push({ y: L.basket.y, d: () => drawBasket(ctx, L.basket.x, L.basket.y, basketToys, t) });
    const f = st.home.food;
    const bowl = (b, kind, lvl, o) => { const k = depthScale(L, b.y) * 1.08; ctx.save(); ctx.translate(b.x, b.y); ctx.scale(k, k); drawBowl(ctx, 0, 0, kind, lvl, o); ctx.restore(); };
    items.push({ y: L.food.y, d: () => bowl(L.food, 'food', clamp((f.amount || 0) / 60, 0, 1), { t, foodColor: foodColor(f.item) }) });
    items.push({ y: L.water.y, d: () => bowl(L.water, 'water', clamp(st.home.water / 100, 0, 1), { t, slosh: this.locks.water ? 1 : 0 }) });
    for (const q of st.home.poops) items.push({ y: q.y + 4, d: () => drawPoop(ctx, q, t) });
    const act = this.activeActor();
    const staged = ['closeup', 'brush', 'bath'].includes(this.mode);
    for (const a of this.list) {
      if (staged && a === act) continue;
      items.push({ y: a.y, d: () => this.drawActor(ctx, a, now) });
    }
    if (this.ctrl && this.ctrl.sortY) items.push({ y: this.ctrl.sortY(), d: () => this.ctrl.draw(ctx) });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.d();
    if (this.mode === 'tug' && this.ctrl) this.ctrl.draw(ctx);
    if (this.pour) this.pour.draw(ctx);
    if (this.treat) this.treat.draw(ctx);
    // tap ripples
    for (const r of this.rings) {
      ctx.save(); ctx.globalAlpha = 1 - r.t / 0.7; ctx.strokeStyle = PAL.white; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, 10 + r.t * 50, (10 + r.t * 50) * 0.4, 0, 0, 7); ctx.stroke(); ctx.restore();
    }
    if (!staged) this.drawMarker(ctx, now);
    if (!staged) this.fx.draw(ctx);
    for (const a of this.list) if (!(staged && a === act)) a.drawBubble(ctx, now);
    if (this.pet.active && (this.mode === 'room' || this.mode === 'throw') && this.finger) drawHand(ctx, this.finger.x, this.finger.y, this.handScale(this.pet.actor), -0.35 + Math.sin(t * 9) * 0.08);
    drawLighting(ctx, L, now, t);
    ctx.restore();
    if (this.trail && this.mode === 'room') this.drawTrail(ctx, t);
    if (this.mode === 'closeup') { this.drawCloseup(ctx, now, t); this.fx.draw(ctx); if (this.pet.active && this.finger) drawHand(ctx, this.finger.x, this.finger.y, 1.5, -0.35 + Math.sin(t * 9) * 0.08); }
    if ((this.mode === 'brush' || this.mode === 'bath') && this.ctrl && this.ctrl.drawStage) { this.ctrl.drawStage(ctx); this.fx.draw(ctx); }

    if (!st.dogs.length) { this.drawEmpty(ctx, L, t); drawNav(ctx, 'home'); return; }
    drawHud(ctx, this);
    this.drawBar(ctx, L, t);
    if (this.menu) this.drawMenu(ctx, L, t);
    drawNav(ctx, 'home');
  },

  drawActor(ctx, a, now) {
    const hl = a.dog.id === game.state.activeDogId && this.list.length > 1;
    if (hl && a.pose !== 'sleep') { // a soft glow under the selected dog
      const b = a.bounds(now);
      ctx.save(); ctx.globalAlpha = 0.5 + 0.15 * Math.sin(game.time * 3);
      ctx.strokeStyle = PAL.butter; ctx.lineWidth = 4; ctx.setLineDash([10, 8]); ctx.lineDashOffset = -game.time * 20;
      ctx.beginPath(); ctx.ellipse(a.x, a.y + 2, b.w * 0.36, 11 * a.scale, 0, 0, 7); ctx.stroke(); ctx.restore();
    }
    const hid = a.dog.hiding && !a.memo.near;
    if (hid) { // a gloomy shadowed corner around a hiding dog
      const b = a.bounds(now), cx = a.x, cy = a.y - b.h * 0.35, r = b.w * 0.75 + 50;
      const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, r);
      g.addColorStop(0, 'rgba(40,40,70,0.34)'); g.addColorStop(1, 'rgba(40,40,70,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
    }
    a.draw(ctx, now);
    if (hid) drawRainCloud(ctx, a, now, game.time, this.hidingReady(a.dog));
    if (a.carry && !(this.ctrl && this.ctrl.carrier === a) && !(a.carry === 'rope' && this.mode === 'tug' && this.ctrl && !this.ctrl.over)) {
      const m = a.mouth(now); drawToy(ctx, a.carry, m.x + a.facing * 4, m.y + 4, a.scale, a.facing * 0.2);
    }
  },

  // A small bobbing marker above the selected dog's head. Drawn on top of the room, but only where it
  // sits over the selected dog: if a dog in front covers that spot, it's hidden (the ground ring stays).
  drawMarker(ctx, now) {
    const a = this.activeActor(); if (!a || this.list.length < 2 || a.bubble || a.pose === 'sleep' || a.memo.near) return;
    if (this.pet.active && this.pet.actor === a) return;
    if (a.isDoing('touch') || a.isDoing('trick')) return;
    const h = a.head(now), b = a.bounds(now), x = h.x, y = b.y - 10 + Math.sin(game.time * 4) * 3;
    for (const o of this.list) {
      if (o === a) continue;
      const ob = o.bounds(now);
      if (x > ob.x - 8 && x < ob.x + ob.w + 8 && y > ob.y - 14 && y < ob.y + ob.h) return;
    }
    ctx.save(); ctx.fillStyle = PAL.butter; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x - 7, y - 9); ctx.lineTo(x + 7, y - 9); ctx.lineTo(x, y); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  },
  // The trick-sign stroke you are drawing: a sparkly ribbon that fades when you lift your finger.
  drawTrail(ctx, t) {
    const tr = this.trail, pts = tr.pts; if (pts.length < 2) return;
    const k = tr.live ? 1 : Math.max(0, 1 - tr.t / 0.6);
    if (k <= 0) { this.trail = null; return; }
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.35 * k; ctx.strokeStyle = PAL.terracotta; ctx.lineWidth = 16;
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
    ctx.globalAlpha = 0.9 * k; ctx.strokeStyle = PAL.butter; ctx.lineWidth = 6; ctx.stroke();
    ctx.restore();
    const e = pts[pts.length - 1];
    if (tr.live) icon(ctx, 'sparkle', e.x, e.y, 22 + Math.sin(t * 12) * 3, '#fffbe0');
  },

  drawCloseup(ctx, now, t) {
    const L = this.L, a = this.activeActor(); if (!a) return;
    drawBackdrop(ctx, L, 'cuddle', t);
    ctx.save();
    // soft cushion under the dog
    ctx.fillStyle = 'rgba(59,42,34,0.12)'; ctx.beginPath(); ctx.ellipse(W / 2, L.bottom - 14, 250, 42, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#f4a7b9'; ctx.beginPath(); ctx.ellipse(W / 2, L.bottom - 26, 244, 46, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(200,100,74,0.35)'; ctx.lineWidth = 2; ctx.setLineDash([5, 6]); ctx.beginPath(); ctx.ellipse(W / 2, L.bottom - 26, 226, 38, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.beginPath(); ctx.ellipse(W / 2 - 60, L.bottom - 44, 120, 12, 0, 0, 7); ctx.fill();
    const o = this.cuOpts(now);
    const pop = Math.min(1, this.cu.t * 4), s = 0.7 + 0.3 * (1 - Math.pow(1 - pop, 3)) + Math.sin(Math.min(1, this.cu.t * 3) * Math.PI) * 0.04;
    // lean into the hand while being petted
    const f = this.pet.active && this.finger ? this.finger : null;
    this.cu.lean = (this.cu.lean || 0) + ((f ? clamp((f.x - o.x) / 500, -0.1, 0.1) : 0) - (this.cu.lean || 0)) * 0.12;
    ctx.translate(o.x, o.y); ctx.scale(s * (1 + a.sq * 0.3), s * (1 - a.sq * 0.5));
    const wig = this.pet.view && this.pet.view.wiggle ? Math.sin(t * 40) * this.pet.view.wiggle : 0;
    ctx.rotate(wig * 0.1 + this.cu.lean);
    drawDog(ctx, a.dog, { ...o, x: 0, y: 0, lookAt: o.lookAt ? { x: o.lookAt.x - o.x, y: o.lookAt.y - o.y } : null,
      petting: o.petting ? { ...o.petting, x: (o.petting.x - o.x) / s, y: (o.petting.y - o.y) / s } : undefined });
    ctx.restore();
    // title + hint under the HUD
    panel(ctx, 40, HUD_H + 44, W - 80, 64, { fill: 'rgba(255,246,234,0.95)', r: 20, shadow: false });
    text(ctx, `Cuddle time with ${a.dog.name}`, W / 2, HUD_H + 64, { size: 22, color: PAL.terracotta });
    text(ctx, this.pet.rolled ? 'Belly up! Rub that tummy!' : 'Stroke head, chin, ears, chest. Long slow rubs...', W / 2, HUD_H + 90, { size: 15, color: PAL.cocoa, weight: 700 });
  },

  drawBar(ctx, L, t) {
    const y0 = L.bottom, h = H - NAV_H - y0;
    ctx.fillStyle = '#f3dcc0'; ctx.fillRect(0, y0, W, h);
    ctx.fillStyle = PAL.cocoa; ctx.fillRect(0, y0, W, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(0, y0 + 3, W, 4);
    const st = game.state, a = this.activeActor();
    const c = this.ctrl;
    const hint = () => {
      switch (this.mode) {
        case 'throw': return c && c.offering ? `Take the ${ITEMS[c.id]?.name || 'toy'} from ${c.offering.dog.name}'s mouth!` : c && c.state === 'hand' ? `Flick the ${ITEMS[c.id]?.name || 'toy'} into the room!` : 'Fetch!';
        case 'tug': return c && c.over ? (c.winner === 'you' ? 'You won the tug!' : 'Rematch soon!') : c && c.ready && c.ready() ? (c.started ? (c.m < -0.4 ? 'Nearly! Keep pulling!' : c.m > 0.4 ? 'Hold on tight! Pull!' : 'Pull away from the dog!') : 'Grab the knot and pull. Tug, tug!') : 'Get ready...';
        case 'brush': return !c ? '' : c.done ? 'So fluffy!' : `${['Brush the chest and ears', 'Now brush the back', 'Brush the tummy'][c.si || 0]}  ${Math.round(c.pct * 100)}%`;
        case 'bath': return !c ? '' : c.phase === 'scrub' ? `Scrub with the sponge! ${Math.round(c.progress * 100)}%` : c.phase === 'rinseReady' ? 'All soapy! Time to rinse.' : c.phase === 'enter' ? 'Into the tub...' : c.phase === 'rinse' ? `Shower off the suds! ${Math.round(c.progress * 100)}%` : c.phase === 'towel' ? `Rub dry with the towel! ${Math.round(c.progress * 100)}%` : c.phase === 'sparkle' || c.phase === 'out' ? 'Squeaky clean!' : 'Shake shake!';
        case 'closeup': return 'Pet with your finger. Hearts = happy!';
      }
      return '';
    };
    if (this.mode !== 'room') {
      panel(ctx, 14, y0 + 14, W - 28, h - 26, { fill: PAL.cream, r: 20, shadow: false });
      const rinseBtn = this.mode === 'bath' && c && c.phase === 'rinseReady';
      text(ctx, rinseBtn ? 'All soapy!' : hint(), 30, y0 + h / 2 + 1, { size: 20, align: 'left', color: PAL.ink, maxWidth: rinseBtn ? W - 340 : W - 210 });
      if (this.mode === 'brush' || this.mode === 'bath') {
        const pg = !this.ctrl ? 0 : this.mode === 'brush' ? this.ctrl.pct : this.ctrl.progress;
        ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, 30, y0 + h - 34, W - 230, 10, 5); ctx.fill();
        ctx.fillStyle = this.mode === 'bath' ? '#8fd0f2' : PAL.coral; roundRect(ctx, 30, y0 + h - 34, Math.max(10, (W - 230) * pg), 10, 5); ctx.fill();
      }
      if (this.mode === 'bath' && this.ctrl && this.ctrl.phase === 'rinseReady') {
        ui.button(ctx, { id: 'rinse', x: W - 300, y: y0 + 18, w: 120, h: h - 36, label: 'Rinse', color: '#8fd0f2', onTap: () => this.ctrl.rinse() });
      }
      ui.button(ctx, { id: 'done', x: W - 168, y: y0 + 18, w: 140, h: h - 36, label: this.mode === 'bath' && this.ctrl && !['out', 'sparkle', 'towel'].includes(this.ctrl.phase) ? 'Stop' : 'Done', style: 'primary', onTap: () => this.setMode('room') });
      return;
    }
    const acts = [
      ['feed', 'Feed', () => { this.menu = this.menu === 'food' ? null : 'food'; }, this.ownedFood().length > 0],
      ['water', 'Water', () => this.doWater(), true],
      ['brush', 'Brush', () => hasItem(st, 'brush') ? this.setMode('brush') : ui.toast('You need a brush. Find one in the Shop!'), hasItem(st, 'brush')],
      ['bath', 'Bath', () => { if (!hasItem(st, 'shampoo')) return ui.toast('Out of shampoo! Buy some in the Shop.'); useItem(st, 'shampoo'); game.save(); this.setMode('bath'); }, hasItem(st, 'shampoo')],
      ['play', 'Play', () => { this.menu = this.menu === 'toys' ? null : 'toys'; }, this.ownedToys().length > 0],
      ['cuddle', 'Cuddle', () => this.setMode('closeup'), true],
      ['call', 'Call', () => this.callDogs(), true],
    ];
    const gap = 6, bw = (W - 20 - gap * (acts.length - 1)) / acts.length, bh = h - 22;
    acts.forEach(([id, label, fn, ok], i) => {
      const x = 10 + i * (bw + gap), y = y0 + 12;
      const busy = (id === 'feed' || id === 'water') && this.pour && !this.pour.done;
      const b = ui.button(ctx, { id: 'act_' + id, x, y, w: bw, h: bh, style: 'secondary', color: this.menu && (this.menu === 'food' && id === 'feed' || this.menu === 'toys' && id === 'play') ? PAL.butter : ok ? PAL.cream : '#e6dbd0', onTap: fn, disabled: busy || !a });
      const dy = ui.pressed && ui.pressed.id === b.id ? 4 : 0;
      ctx.save(); if (!ok) ctx.globalAlpha = 0.45;
      actionIcon(ctx, id, x + bw / 2, y + bh * 0.4 + dy, 0.9, t);
      ctx.restore();
      text(ctx, label, x + bw / 2, y + bh - 13 + dy, { size: 13, color: ok ? PAL.cocoa : 'rgba(90,61,49,0.5)', weight: 900 });
      if (id === 'bath' && ok) badge(ctx, x + bw - 10, y + 8, st.inventory.shampoo);
    });
  },

  drawMenu(ctx, L, t) {
    const st = game.state;
    const isFood = this.menu === 'food';
    const ids = isFood ? this.ownedFood() : this.ownedToys();
    const rowH = 66, w = W - 40, h = Math.max(1, ids.length) * (rowH + 8) + 64;
    const x = 20, y = L.bottom - h - 8;
    panel(ctx, x, y, w, h, { fill: PAL.cream, r: 22 });
    text(ctx, isFood ? 'Pick a meal' : 'Pick a toy', x + 24, y + 30, { size: 22, align: 'left', color: PAL.terracotta });
    ui.button(ctx, { id: 'menu_close', x: x + w - 54, y: y + 10, w: 42, h: 40, label: '×', style: 'secondary', onTap: () => { this.menu = null; } });
    if (!ids.length) {
      text(ctx, isFood ? 'No food left! Visit the Shop.' : 'No toys yet! Visit the Shop.', W / 2, y + 90, { size: 20 });
      return;
    }
    ids.forEach((id, i) => {
      const it = ITEMS[id], ry = y + 54 + i * (rowH + 8);
      ui.button(ctx, { id: (isFood ? 'food_' : 'toy_') + id, x: x + 14, y: ry, w: w - 28, h: rowH, style: 'secondary', color: PAL.white, onTap: () => {
        this.menu = null;
        if (isFood) this.doFeed(id);
        else if (id === 'rope') this.setMode('tug');
        else this.setMode('throw', THROWABLE.has(id) ? id : 'ball');
      } });
      if (isFood) {
        if (it.kind === 'treat') icon(ctx, 'bone', x + 52, ry + rowH / 2, 32, '#e8c08c');
        else { ctx.save(); ctx.translate(x + 52, ry + rowH / 2); ctx.scale(0.85, 0.85); drawBowl(ctx, 0, 14, 'food', 1, { foodColor: foodColor(id) }); ctx.restore(); }
      } else drawToy(ctx, id, x + 52, ry + rowH / 2, 1.5, Math.sin(t * 2 + i) * 0.1);
      text(ctx, it.name, x + 96, ry + rowH / 2 - 9, { size: 20, align: 'left', color: PAL.ink });
      const sub = isFood ? (it.kind === 'treat' ? `Hand-feed  ·  +${it.fill} food  +${it.happy || 0} fun` : `Into the bowl  ·  +${it.fill} food${it.happy ? `  +${it.happy} fun` : ''}`) : (id === 'rope' ? 'Tug of war!' : id === 'squeaky' ? 'Throw it. Squeak squeak!' : 'Throw and fetch');
      text(ctx, sub, x + 96, ry + rowH / 2 + 14, { size: 14, align: 'left', color: PAL.cocoa, weight: 700 });
      if (isFood) text(ctx, '×' + st.inventory[id], x + w - 44, ry + rowH / 2, { size: 20, color: PAL.cocoa });
    });
  },

  drawEmpty(ctx, L, t) {
    const y = L.floorTop + (L.bottom - L.floorTop) * 0.5;
    const w = W - 70, h = 250, x = 35;
    panel(ctx, x, y - 160, w, h, { fill: 'rgba(255,246,234,0.97)', r: 28 });
    icon(ctx, 'heart', W / 2, y - 120 + Math.sin(t * 3) * 3, 40, PAL.coral);
    text(ctx, 'A cosy home, ready for a pup', W / 2, y - 76, { size: 25, color: PAL.terracotta });
    wrapText(ctx, 'The bed is fluffed and the bowls are shiny. Little ones at the shelter are waiting for a foster home.', x + 30, y - 52, w - 60, { size: 18, align: 'left', color: PAL.cocoa });
    ui.button(ctx, { id: 'go_foster', x: W / 2 - 130, y: y + 18, w: 260, h: 60, label: 'Meet the pups', icon: 'paw', onTap: () => game.go('foster') });
    const y0 = L.bottom, h2 = H - NAV_H - y0;
    ctx.fillStyle = '#f3dcc0'; ctx.fillRect(0, y0, W, h2); ctx.fillStyle = PAL.cocoa; ctx.fillRect(0, y0, W, 3);
    text(ctx, 'Your foster dogs will live here.', W / 2, y0 + h2 / 2, { size: 18, color: PAL.cocoa });
  },

  // ------------------------------------------------------------ debug helpers (screenshots / critics)
  slowDrag(points, ms = 1200) {
    const pts = points.map(([x, y]) => ({ x, y }));
    const segs = []; let total = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); segs.push(d); total += d; }
    const at = k => { let d = k * total; for (let i = 0; i < segs.length; i++) { if (d <= segs[i] || i === segs.length - 1) { const u = segs[i] ? Math.min(1, d / segs[i]) : 1; return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * u, y: pts[i].y + (pts[i + 1].y - pts[i].y) * u, id: 1 }; } d -= segs[i]; } return { ...pts[pts.length - 1], id: 1 }; };
    const p0 = { ...pts[0], id: 1 };
    game.pointer.down = true;
    if (!ui.pointerDown(p0)) this.onDown(p0);
    const start = performance.now();
    return new Promise(res => {
      const iv = setInterval(() => {
        const k = Math.min(1, (performance.now() - start) / ms), p = at(k);
        Object.assign(game.pointer, p); ui.pointerMove(p); this.onMove(p);
        if (k >= 1) { clearInterval(iv); game.pointer.down = false; if (!ui.pointerUp(p)) this.onUp(p); res('done'); }
      }, 16);
    });
  },
  // Zigzag the brush / sponge / shower over the whole coat (brush, bath scrub and rinse).
  debugScrub(ms = 3000, rows = 7) {
    const c = this.ctrl; if (!c || !c.grid) return 'no tool';
    const cells = c.grid(); if (!cells.length) return 'no cells';
    const x0 = Math.min(...cells.map(q => q.x)), x1 = Math.max(...cells.map(q => q.x)), y0 = Math.min(...cells.map(q => q.y)), y1 = Math.max(...cells.map(q => q.y));
    const pts = [];
    if (c.phase === 'rinse') { for (let i = 0; i <= 8; i++) pts.push([i % 2 ? x1 : x0, y0 - 30 + (i / 8) * (y1 - y0) * 0.5]); }
    else for (let i = 0; i <= rows; i++) { const y = y0 + (y1 - y0) * i / rows; pts.push([i % 2 ? x1 : x0, y], [i % 2 ? x0 : x1, y + (y1 - y0) / rows / 2]); }
    return this.slowDrag(pts, ms);
  },
  regionPoint(i, region) {
    const a = this.list[i] || this.activeActor(); if (!a) return null;
    const now = game.now();
    const closeup = this.mode === 'closeup' && a === this.activeActor();
    const o = closeup ? this.cuOpts(now) : a.opts(now);
    const b = dogBounds(a.dog, o);
    const hits = [];
    for (let gx = 0; gx <= 24; gx++) for (let gy = 0; gy <= 24; gy++) {
      const p = { x: b.x + b.w * gx / 24, y: b.y + b.h * gy / 24 };
      if ((closeup ? this.cuRegion(p) : dogHitTest(a.dog, o, p)) === region) hits.push(p);
    }
    if (!hits.length) return null;
    const cx = hits.reduce((s, p) => s + p.x, 0) / hits.length, cy = hits.reduce((s, p) => s + p.y, 0) / hits.length;
    let best = hits.reduce((m, p) => Math.hypot(p.x - cx, p.y - cy) < Math.hypot(m.x - cx, m.y - cy) ? p : m, hits[0]);
    if (!closeup && WORLD_MODES.has(this.mode)) best = this.toScreen(best); // pointer coords are screen coords
    return [Math.round(best.x), Math.round(best.y)];
  },
  // Gently rub a region of dog i back and forth for ms milliseconds (falls back to 'back'/'body').
  debugPet(i, region = 'head', ms = 2000, amp = 22) {
    const c = this.regionPoint(i, region) || this.regionPoint(i, 'back') || this.regionPoint(i, 'body');
    if (!c) return 'no dog';
    const pts = []; const n = Math.max(4, Math.round(ms / 160));
    for (let k = 0; k <= n; k++) pts.push([c[0] + (k % 2 ? amp : -amp), c[1] + Math.sin(k) * 4]);
    return this.slowDrag(pts, ms);
  },
};

function badge(ctx, x, y, n) {
  ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = PAL.white; ctx.stroke();
  text(ctx, String(n), x, y + 1, { size: 13, color: PAL.white });
}

// A little grey rain cloud over a dog hiding from neglect (it brightens once the dog has eaten and drunk).
function drawRainCloud(ctx, a, now, t, ready) {
  const b = a.bounds(now), x = a.x, y = b.y - 30 + Math.sin(t * 1.6) * 3;
  ctx.save();
  ctx.fillStyle = ready ? 'rgba(200,210,230,0.95)' : 'rgba(130,140,165,0.95)'; ctx.strokeStyle = 'rgba(70,75,100,0.9)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(x - 20, y, 14, Math.PI * 0.5, Math.PI * 1.5); ctx.arc(x - 4, y - 10, 16, Math.PI, Math.PI * 1.9); ctx.arc(x + 16, y - 2, 13, Math.PI * 1.3, Math.PI * 0.5); ctx.closePath(); ctx.fill(); ctx.stroke();
  if (!ready) {
    ctx.strokeStyle = '#7fb0e0'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) { const u = (t * 1.4 + i * 0.27) % 1, dx = -20 + i * 12; ctx.globalAlpha = 1 - u; ctx.beginPath(); ctx.moveTo(x + dx, y + 16 + u * 30); ctx.lineTo(x + dx - 2, y + 24 + u * 30); ctx.stroke(); }
  } else { ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 3); icon(ctx, 'heart', x + 30, y - 18, 16, PAL.coral); }
  ctx.restore();
}

// A cute little swirl with wavy stink lines and a buzzing fly.
function drawPoop(ctx, q, t) {
  const { x, y } = q, s = 0.9;
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = 'rgba(59,42,34,0.22)'; ctx.beginPath(); ctx.ellipse(0, 2, 22, 6, 0, 0, 7); ctx.fill();
  const tiers = [[0, -4, 20, 9], [1, -14, 15, 8], [-1, -23, 10, 7]];
  for (const [dx, dy, rx, ry] of tiers) {
    ctx.fillStyle = '#8a5a39'; ctx.beginPath(); ctx.ellipse(dx, dy, rx, ry, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.ellipse(dx - rx * 0.35, dy - ry * 0.35, rx * 0.35, ry * 0.3, -0.3, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#8a5a39'; ctx.beginPath(); ctx.moveTo(-4, -28); ctx.quadraticCurveTo(2, -40, 6, -30); ctx.quadraticCurveTo(2, -26, -4, -28); ctx.fill();
  ctx.strokeStyle = 'rgba(156,197,161,0.85)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
  for (let i = -1; i <= 1; i++) {
    const ph = t * 3 + i * 2 + q.seed * 6, yy = -40 - ((t * 14 + i * 9 + q.seed * 30) % 24);
    ctx.globalAlpha = 0.8 - ((t * 14 + i * 9 + q.seed * 30) % 24) / 30;
    ctx.beginPath(); ctx.moveTo(i * 12, yy + 14); ctx.bezierCurveTo(i * 12 + 6 * Math.sin(ph), yy + 8, i * 12 - 6 * Math.sin(ph), yy + 4, i * 12, yy); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const fa = t * 4 + q.seed * 10, fx = Math.cos(fa) * 26, fy = -36 + Math.sin(fa * 1.7) * 9;
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.ellipse(fx - 2, fy - 4, 3.5, 2, -0.5 + Math.sin(t * 60) * 0.4, 0, 7); ctx.ellipse(fx + 2, fy - 4, 3.5, 2, 0.5 - Math.sin(t * 60) * 0.4, 0, 7); ctx.fill();
  ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(fx, fy, 2.6, 0, 7); ctx.fill();
  ctx.restore();
}
