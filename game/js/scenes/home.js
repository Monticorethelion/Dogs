// Scene: home. The cosy room where up to three dogs live. Petting, feeding, water, brushing, baths,
// toys (fetch, tug, squeaky), poop clean-up, dog switcher, needs HUD and a close-up cuddle mode.
// Debug helpers for screenshots (see bottom): home.slowDrag(points, ms), home.debugPet(dogIndex, region, ms),
// home.regionPoint(dogIndex, region), home.setMode(mode, arg).
import { game } from '../game.js';
import { W, H, MAX_DOGS_AT_HOME } from '../config.js';
import { ui, PAL, text, panel, roundRect, icon, wrapText, font } from '../ui.js';
import { drawNav, NAV_H } from '../nav.js';
import { audio } from '../audio.js';
import { activeDog, clamp, useItem, hasItem } from '../state.js';
import { ITEMS } from '../data/items.js';
import { drawDog, dogHitTest, dogBounds } from '../dog/render.js';
import { DogActor } from '../dog/actor.js';
import { roomLayout, depthScale, drawRoomBack, drawBed, drawBowl, drawBasket, drawLighting, drawToy, drawLamp } from '../room.js';
import { createFx } from '../home/fx.js';
import { homeBrain, poopDelay, releaseLocks, goNap, randomSpot, foodColor } from '../home/brain.js';
import { createPetting } from '../home/petting.js';
import { drawHud, actionIcon, HUD_H, hitZone } from '../home/hud.js';
import { createThrow, createTug } from '../home/toys.js';
import { createPour, giveTreat, createBrush, createBath } from '../home/care.js';
import { closeupOpts, drawHand, drawBackdrop } from '../home/closeup.js';

const R = (a, b) => a + Math.random() * (b - a);
const THROWABLE = new Set(['ball', 'disc', 'squeaky']);

export const home = {
  actors: new Map(), list: [], mode: 'room', ctrl: null, pour: null, treat: null, press: null, finger: null, rings: [],
  L: null, fx: null, locks: { food: null, water: null, bed: null }, cu: null, menu: null,

  enter(params = {}) {
    const st = game.state;
    st.home ??= {}; st.home.food ??= { item: null, amount: 0, happy: 0 }; st.home.water ??= 60; st.home.poops ??= [];
    st.decor ??= { wallpaper: 'cream', floor: 'wood', rug: null, bed: 'basic' };
    this.L = roomLayout(H);
    this.fx = createFx();
    this.actors = new Map(); this.list = [];
    this.locks = { food: null, water: null, bed: null };
    this.mode = 'room'; this.ctrl = null; this.pour = null; this.treat = null; this.press = null; this.finger = null; this.rings = []; this.menu = null; this.cu = null;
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
        const sp = initial ? randomSpot(L) : { x: W + 40, y: L.walkY1 - 40 };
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
      onPoop: (x, y, a) => self.addPoop(x, y, a),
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
    if (a && was !== id) {
      audio.play('yip'); a.emote('heart', 1.5);
      if (!a.isDoing('nap') && !a.isDoing('held') && !a.isDoing('bath')) { a.hop(80); a.look({ x: a.x, y: a.y + 400 }, 1.5); }
      game.save();
    }
    if (this.mode === 'closeup') this.setMode('closeup');
  },
  callDogs() {
    audio.play('whistle');
    const n = this.list.length;
    this.list.forEach((a, i) => {
      if (a.isDoing('bath') || a.isDoing('held')) return;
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

  // Personal space: dogs never overlap, never leave the screen and never sit on a poop.
  steer(dt, area, hidden) {
    const now = game.now(), L = this.L, poops = game.state.home.poops;
    const free = a => a !== hidden && !a.lift && a.z < 1 && !a.isDoing('held') && !(a.isDoing('nap') && a.pose === 'sleep') && !(this.mode === 'tug' && a.isDoing('tug'));
    const bs = new Map(this.list.map(a => [a, a.bounds(now)]));
    for (let i = 0; i < this.list.length; i++) for (let j = i + 1; j < this.list.length; j++) {
      const p = this.list[i], q = this.list[j];
      if (p === hidden || q === hidden) continue;
      const fp = free(p), fq = free(q); if (!fp && !fq) continue;
      const bp = bs.get(p), bq = bs.get(q);
      const needX = (bp.w + bq.w) * 0.5, needY = Math.max(50 * (p.scale + q.scale) / 2, (bp.h + bq.h) * 0.4);
      const dx = q.x - p.x, dy = q.y - p.y;
      const ox = needX - Math.abs(dx), oy = needY - Math.abs(dy);
      if (ox <= 0 || oy <= 0) continue;
      // resolve along the cheaper axis, sharing the push between movable dogs
      const sx = Math.sign(dx || (i % 2 ? 1 : -1)), sy = Math.sign(dy || 1);
      const useY = oy * 2.2 < ox;
      const amt = Math.min(useY ? oy : ox, 260 * dt) * (p.moving || q.moving ? 1 : 0.7);
      // the walker yields to a dog that is standing still, and picks a spot beside it instead
      let wp = fp && fq ? 0.5 : fp ? 1 : 0;
      if (fp && fq && p.moving !== q.moving) wp = p.moving ? 0.85 : 0.15;
      const wq = 1 - wp;
      for (const [mv, st] of [[p, q], [q, p]]) {
        const tk = mv.cur; if (!mv.moving || !tk || tk.type !== 'goto') continue;
        if (Math.abs(tk.x - st.x) < needX && Math.abs(tk.y - st.y) < needY) { tk.x = clamp(st.x + (tk.x >= st.x ? 1 : -1) * needX * 1.05, area.x0, area.x1); if (tk.x === area.x0 || tk.x === area.x1) tk.x = clamp(st.x - (tk.x >= st.x ? 1 : -1) * needX * 1.05, area.x0, area.x1); }
      }
      if (useY) { p.y -= sy * amt * wp; q.y += sy * amt * wq; } else { p.x -= sx * amt * wp; q.x += sx * amt * wq; }
    }
    for (const a of this.list) {
      if (a === hidden || !free(a)) continue;
      // keep off poops (they stay visible on the floor)
      for (const pp of poops) {
        const dx = a.x - pp.x, dy = (a.y - pp.y) * 2, d = Math.hypot(dx, dy), need = 46 * a.scale;
        if (d < need) { const k = Math.min(need - d, 200 * dt) / Math.max(1, d); a.x += (dx || 1) * k; a.y += dy / 2 * k; }
      }
      a.y = clamp(a.y, area.y0, area.y1);
      // whole body on screen
      const b = bs.get(a), m = 6;
      if (b.x < m) a.x += Math.min(m - b.x, 300 * dt + 1);
      else if (b.x + b.w > W - m) a.x -= Math.min(b.x + b.w - (W - m), 300 * dt + 1);
    }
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
    if (staged) this.L.avoid = this.mode === 'tug' ? { x: W / 2, y: this.L.bottom - 70, rx: 280, ry: 110 } : { x: act0.x, y: act0.y, rx: 160, ry: 80 };
    const world = this.makeWorld();
    world.stage = staged ? { actor: act0 } : null;
    releaseLocks(this.locks);
    const area = this.area();
    for (const a of this.list) {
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
    this.steer(dt, area, staged ? act0 : null);
    // finger follow (hold on the floor)
    const pr = this.press;
    if (pr && pr.kind === 'floor' && !pr.following && game.time - pr.t0 > 0.35) {
      const a = this.activeActor();
      if (a && !a.isDoing('bath') && !a.isDoing('held')) {
        pr.following = true;
        a.plan([{ type: 'follow', target: () => this.finger ? { x: this.finger.x, y: Math.max(this.L.walkY0, this.finger.y + 20) } : null, run: (x) => this.finger && Math.hypot(this.finger.x - x.x, this.finger.y - x.y) > 160,
          dur: 30, stop: 30, expression: 'excited', tailWag: 1, tag: 'follow', waitPose: 'sit', lookAt: () => this.finger }]);
        audio.play('yip');
      }
    }
    this.pet.update(dt);
    if (this.pet.active && this.mode === 'room' && !this.pet.actor.isDoing('held')) this.pet.active = false; // interrupted
    this.fx.update(dt);
    if (this.ctrl && this.ctrl.update) this.ctrl.update(dt);
    if (this.pour) { this.pour.update(dt); if (this.pour.done && this.pour.t > this.pour.dur + 0.1) this.pour = null; }
    if (this.treat) { this.treat.update(dt); if (this.treat.done) this.treat = null; }
    if (this.mode === 'brush' && this.ctrl && this.ctrl.done && this.ctrl.finishT > 1.6) this.setMode('room');
    if (this.mode === 'bath' && this.ctrl && this.ctrl.done) this.setMode('room');
    if (this.mode === 'tug' && this.ctrl && this.ctrl.over) { this.ctrl.overT = (this.ctrl.overT || 0) + dt; if (this.ctrl.overT > 3) this.setMode('room'); }
    if (this.cu) this.cu.t += dt;
    for (const r of this.rings) r.t += dt; this.rings = this.rings.filter(r => r.t < 0.7);
    // idle close-up: the dog looks at you and breathes; occasionally tilts its head
    if (this.mode === 'closeup' && !this.pet.active && this.pet.view && Math.random() < dt * 0.25) this.pet.view.expression = ['happy', 'curious', 'happy', 'excited'][Math.floor(Math.random() * 4)];
  },

  // ------------------------------------------------------------ input
  onDown(p) {
    const now = game.now(), L = this.L;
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
      if (region) { this.press = { kind: 'dog', actor: d, p0: { x: p.x, y: p.y }, t0: game.time, region }; return; }
    }
    if (p.y > L.floorTop - 10 && p.y < L.bottom) this.press = { kind: 'floor', p0: { x: p.x, y: p.y }, t0: game.time };
    else this.press = { kind: 'wall', p0: { x: p.x, y: p.y }, t0: game.time };
  },
  onMove(p) {
    if (!game.pointer.down && !this.press) return;
    this.finger = { x: p.x, y: p.y };
    const pr = this.press; if (!pr) { if (this.mode === 'brush' && this.ctrl) this.ctrl.pmove(p); return; }
    if (pr.kind === 'cu') { this.pet.move(p); return; }
    if (['toy', 'tug', 'brush', 'bath'].includes(pr.kind) && !this.ctrl) { this.press = null; return; }
    if (pr.kind === 'toy') { this.ctrl.move(p); return; }
    if (pr.kind === 'tug') { this.ctrl.move(p); return; }
    if (pr.kind === 'brush') { this.ctrl.pmove(p); return; }
    if (pr.kind === 'bath') { this.ctrl.pmove(p); return; }
    if (pr.kind === 'dog') {
      const a = pr.actor;
      if (!this.pet.active && !pr.petting && Math.hypot(p.x - pr.p0.x, p.y - pr.p0.y) > 10 && !a.isDoing('bath')) {
        if (this.mode !== 'room') return;
        if (game.state.activeDogId !== a.dog.id) game.state.activeDogId = a.dog.id;
        this.pet.begin(a, pr.p0, q => a.hit(q, game.now()));
        pr.petting = true;
      }
      if (this.pet.active) this.pet.move(p);
    }
  },
  onUp(p) {
    const pr = this.press; this.press = null;
    this.finger = null;
    if (!pr) return;
    if (pr.kind === 'cu') { this.pet.end(); return; }
    if (['toy', 'tug', 'brush', 'bath'].includes(pr.kind) && !this.ctrl) return;
    if (pr.kind === 'toy') { this.ctrl.up(p); return; }
    if (pr.kind === 'tug') { this.ctrl.up(p); return; }
    if (pr.kind === 'brush' || pr.kind === 'bath') { this.ctrl.pup(p); return; }
    if (pr.kind === 'dog') {
      if (pr.petting) { if (this.pet.active) this.pet.end(); return; }
      const a = pr.actor;
      if (game.state.activeDogId !== a.dog.id) { this.selectDog(a.dog.id); return; }
      // tap the active dog: it perks up and gives you its attention
      if (a.isDoing('bath') || a.isDoing('held')) return;
      if (a.pose === 'sleep') { a.emote('sleep', 1.5); a.look({ x: p.x, y: p.y }, 1); audio.play('pant'); return; }
      a.plan([{ type: 'do', fn: x => { x.hop(110); audio.play('bark'); } }, { type: 'pose', pose: 'sit', dur: 2.5, expression: 'excited', tailWag: 1, lookAt: { x: a.x, y: a.y + 400 } }]);
      a.emote('heart', 1.3);
      return;
    }
    if (pr.kind === 'floor') {
      const a = this.activeActor(); if (!a) return;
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
    if (!this._toldTidy) { this._toldTidy = true; ui.toast('All tidy! +3 coins', { icon: 'coin' }); }
    game.save();
  },

  // ------------------------------------------------------------ draw
  draw(ctx) {
    const st = game.state, L = this.L || roomLayout(H), now = game.now(), t = game.time;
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
    items.push({ y: L.food.y, d: () => drawBowl(ctx, L.food.x, L.food.y, 'food', clamp((f.amount || 0) / 60, 0, 1), { t, foodColor: foodColor(f.item) }) });
    items.push({ y: L.water.y, d: () => drawBowl(ctx, L.water.x, L.water.y, 'water', clamp(st.home.water / 100, 0, 1), { t, slosh: this.locks.water ? 1 : 0 }) });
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
    if (!staged) this.fx.draw(ctx);
    for (const a of this.list) if (!(staged && a === act)) a.drawBubble(ctx, now);
    if (this.pet.active && this.mode === 'room' && this.finger) drawHand(ctx, this.finger.x, this.finger.y, 1.1, -0.35 + Math.sin(t * 9) * 0.08);
    drawLighting(ctx, L, now, t);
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
      ctx.beginPath(); ctx.ellipse(a.x, a.y + 2, b.w * 0.42, 14 * a.scale, 0, 0, 7); ctx.stroke(); ctx.restore();
    }
    a.draw(ctx, now);
    if (hl && !a.bubble && !(this.pet.active && this.pet.actor === a)) { // a little bobbing marker over the selected dog
      const h = a.head(now), y = h.y - 26 * a.scale - 8 + Math.sin(game.time * 4) * 4;
      ctx.save(); ctx.globalAlpha = 0.9; ctx.fillStyle = PAL.butter; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(h.x - 11, y - 10); ctx.lineTo(h.x + 11, y - 10); ctx.lineTo(h.x, y + 3); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    if (a.carry && !(this.ctrl && this.ctrl.carrier === a) && !(a.carry === 'rope' && this.mode === 'tug' && this.ctrl && !this.ctrl.over)) {
      const m = a.mouth(now); drawToy(ctx, a.carry, m.x + a.facing * 4, m.y + 4, a.scale, a.facing * 0.2);
    }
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
    drawDog(ctx, a.dog, { ...o, x: 0, y: 0, lookAt: o.lookAt ? { x: o.lookAt.x - o.x, y: o.lookAt.y - o.y } : null });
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
        case 'throw': return c && c.state === 'hand' ? `Flick the ${ITEMS[c.id]?.name || 'toy'} into the room!` : 'Fetch!';
        case 'tug': return c && c.over ? (c.winner === 'you' ? 'You won the tug!' : 'Rematch soon!') : c && c.ready && c.ready() ? (c.started ? (c.m < -0.4 ? 'Nearly! Keep pulling!' : c.m > 0.4 ? 'Hold on tight! Pull!' : 'Pull away from the dog!') : 'Grab the knot and pull. Tug, tug!') : 'Get ready...';
        case 'brush': return !c ? '' : c.done ? 'So fluffy!' : `Brush out the tangles!  ${Math.round(Math.min(1, c.progress / 0.86) * 100)}%`;
        case 'bath': return !c ? '' : c.phase === 'scrub' ? `Scrub with the sponge! ${Math.round(c.progress * 100)}%` : c.phase === 'rinseReady' ? 'All soapy! Time to rinse.' : c.phase === 'enter' ? 'Into the tub...' : c.phase === 'rinse' ? `Shower off the suds! ${Math.round(c.progress * 100)}%` : 'Shake shake!';
        case 'closeup': return 'Pet with your finger. Hearts = happy!';
      }
      return '';
    };
    if (this.mode !== 'room') {
      panel(ctx, 14, y0 + 14, W - 28, h - 26, { fill: PAL.cream, r: 20, shadow: false });
      const rinseBtn = this.mode === 'bath' && c && c.phase === 'rinseReady';
      text(ctx, rinseBtn ? 'All soapy!' : hint(), 30, y0 + h / 2 + 1, { size: 20, align: 'left', color: PAL.ink, maxWidth: rinseBtn ? W - 340 : W - 210 });
      if (this.mode === 'brush' || this.mode === 'bath') {
        const pg = !this.ctrl ? 0 : this.mode === 'brush' ? Math.min(1, this.ctrl.progress / 0.86) : this.ctrl.progress;
        ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, 30, y0 + h - 34, W - 230, 10, 5); ctx.fill();
        ctx.fillStyle = this.mode === 'bath' ? '#8fd0f2' : PAL.coral; roundRect(ctx, 30, y0 + h - 34, Math.max(10, (W - 230) * pg), 10, 5); ctx.fill();
      }
      if (this.mode === 'bath' && this.ctrl && this.ctrl.phase === 'rinseReady') {
        ui.button(ctx, { id: 'rinse', x: W - 300, y: y0 + 18, w: 120, h: h - 36, label: 'Rinse', color: '#8fd0f2', onTap: () => this.ctrl.rinse() });
      }
      ui.button(ctx, { id: 'done', x: W - 168, y: y0 + 18, w: 140, h: h - 36, label: this.mode === 'bath' && this.ctrl && this.ctrl.phase !== 'out' ? 'Stop' : 'Done', style: 'primary', onTap: () => this.setMode('room') });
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
    const best = hits.reduce((m, p) => Math.hypot(p.x - cx, p.y - cy) < Math.hypot(m.x - cx, m.y - cy) ? p : m, hits[0]);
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
