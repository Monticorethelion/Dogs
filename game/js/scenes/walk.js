// Scene: walk. Step 1: draw a loop on the hand-drawn map of Bramblewick. Step 2: the walk itself, a
// parallax street scene with the dog on a leash, events along the route, and a summary card at the end.
import { game } from '../game.js';
import { ui, PAL, text, panel, roundRect, wrapText, icon, font } from '../ui.js';
import { drawNav, NAV_H } from '../nav.js';
import { W, H } from '../config.js';
import { stageOf, activeDog, clamp, addItem } from '../state.js';
import { drawDog, dogBounds } from '../dog/render.js';
import { audio } from '../audio.js';
import { ITEMS } from '../data/items.js';
import * as town from '../walk/town.js';
import { drawStreetBack, drawStreetFront, layout, timeOfDay, drawBench } from '../walk/street.js';
import { buildTrack, PX_PER_UNIT } from '../walk/events.js';
import { drawPerson, neighbourDog, drawItemArt } from '../walk/people.js';

// Per growth stage: comfortable range (m), walking speed (px/s), energy per 100 m, rest minutes after a walk.
const STAGE = {
  puppy: { range: 950, speed: 96, cost: 3.4, rest: 40, label: 'Little legs' },
  young: { range: 1600, speed: 106, cost: 2.4, rest: 30, label: 'Bouncy' },
  adult: { range: 2400, speed: 114, cost: 1.7, rest: 30, label: 'Long strider' },
  senior: { range: 1100, speed: 82, cost: 2.6, rest: 40, label: 'Gentle pace' },
};
const HAND_X = 58, DOG_SCALE = 0.98, NPC_SCALE = 0.9, LEASH_LEN = 270;

const S = { mode: 'map', route: [], trace: [], drawing: false, dogId: null, fx: [], t: 0, w: null, sum: null, warned: false };

function ensureWalkState(st) {
  st.walk ??= { lastWalkAt: 0, found: [] };
  const wk = st.walk;
  wk.lastWalkAt ??= 0; wk.found ??= []; wk.rest ??= {}; wk.friends ??= {}; wk.used ??= []; wk.day ??= '';
  const today = town.dayKey(game.now());
  if (wk.day !== today) { wk.day = today; wk.used = []; }
  return wk;
}
const stageId = (dog) => stageOf(dog, game.now()).id;
const params = (dog) => STAGE[stageId(dog)] || STAGE.adult;
const selDog = () => game.state.dogs.find(d => d.id === S.dogId) || activeDog(game.state);
const restLeft = (dog) => Math.max(0, (game.state.walk.rest[dog.id] || 0) - game.now());
const fmtTime = (ms) => { const s = Math.ceil(ms / 1000), m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, '0')}`; };
const fmtDist = (m) => (m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 0 : 1) + ' km' : Math.round(m) + ' m');
const itemName = (id) => (ITEMS[id] && ITEMS[id].name) || id;
const pxToM = (px) => px / PX_PER_UNIT * town.M_PER_UNIT;

// ===================================================================== MAP (step 1)
function mapRect() {
  const top = 176, bottom = H - NAV_H - 132, avail = bottom - top;
  const s = Math.min((W - 20) / town.MAP_W, avail / town.MAP_H), w = town.MAP_W * s, h = town.MAP_H * s;
  return { x: (W - w) / 2, y: top + (avail - h) / 2, s, w, h };
}
const toMap = (p, R = mapRect()) => ({ x: (p.x - R.x) / R.s, y: (p.y - R.y) / R.s });
const routeComplete = () => S.route.length > 2 && S.route[S.route.length - 1] === town.HOME;
function routeEdges() { const s = new Set(); for (let i = 1; i < S.route.length; i++) s.add(town.edgeKey(S.route[i - 1], S.route[i])); return s; }
function todaySpots() { return town.dailySpots(town.dayKey(game.now())); }

function forecast(dog) {
  const m = town.routeMetres(S.route), P = params(dog);
  const over = Math.max(0, m - P.range);
  const cost = P.cost * (m - over) / 100 + P.cost * 2 * over / 100;
  return { m, cost, after: clamp(dog.needs.energy - cost), over: over > 0, P };
}

function extendTo(id) {
  const r = S.route, last = r[r.length - 1];
  if (id === last) return;
  if (r.length > 1 && id === r[r.length - 2]) { r.pop(); audio.play('step'); return; }
  let path = town.hasEdge(last, id) ? [last, id] : town.shortestPath(last, id);
  if (!path || path.length > 3) return;
  const dog = selDog(), cap = dog ? params(dog).range * 1.6 : 3000;
  const next = r.concat(path.slice(1));
  if (town.routeMetres(next) > cap && id !== town.HOME) {
    if (!S.warned) { ui.toast('That is far enough for one walk!', { icon: 'paw' }); S.warned = true; }
    return;
  }
  for (const n of path.slice(1)) r.push(n);
  audio.play(id === town.HOME && routeComplete() ? 'success' : 'tap');
  if (id === town.HOME && routeComplete()) {
    const R = mapRect(), n = town.NODES[town.HOME];
    burst(S.fx, R.x + n.x * R.s, R.y + n.y * R.s, 14, 'sparkle');
  }
}
function mapPoint(p) {
  const R = mapRect(), mp = toMap(p, R);
  S.trace.push(mp); if (S.trace.length > 60) S.trace.shift();
  const nn = town.nearestNode(mp.x, mp.y);
  if (nn.d < 30) extendTo(nn.id);
}

function startWalk() {
  const dog = selDog(); if (!dog || !routeComplete()) return;
  const wk = ensureWalkState(game.state);
  const st = stageId(dog), P = params(dog);
  const track = buildTrack(S.route, todaySpots(), new Set(wk.used), st, 'walk:' + game.now());
  game.state.activeDogId = dog.id;
  S.mode = 'walk';
  S.w = {
    dog, P, stage: st, track, street: track.street, events: track.events, evI: 0, active: null,
    ox: 0, lead: 170, leadT: 190, speed: 0, facing: 1, yOff: 0, hop: 0,
    hold: false, holdT: 0, downP: null, tugged: false, tug: 0, tugTimes: [], interacted: false,
    t: 0, step: 0, pose: 'walk', expr: 'happy', look: null, wag: 0.7,
    dirt: clamp(1 - dog.needs.clean / 100, 0, 1) * 0.6,
    parts: [], poops: [], items: [], walkers: [], critters: [],
    res: { finds: [], friends: [], places: [], bond: 0, fun: 0, energy: 0, thirst: 0, clean: 0, pp: 0, scooped: 0, missed: 0, heel: 0, dragged: 0, splashes: 0 },
    shake: 0, prompt: null, banner: null, ending: 0, offLeash: false, startedAt: game.now(), visited: new Set(),
  };
  audio.play('bark');
  audio.music && audio.music('walk');
}

// ===================================================================== WALK (step 2)
const dogX = (w) => w.ox + w.lead;
const camX = (w) => w.ox - HAND_X;
function curNeeds(w) {
  const n = w.dog.needs, r = w.res;
  return { energy: clamp(n.energy + r.energy), fun: clamp(n.fun + r.fun), thirst: clamp(n.thirst + r.thirst), clean: clamp(n.clean + r.clean), bond: clamp(w.dog.bond + r.bond) };
}
function floater(w, msg, x, y, color = PAL.ink) { w.parts.push({ kind: 'text', msg, x, y, vx: 0, vy: -40, life: 1.8, max: 1.8, color, world: true }); }
function burst(list, x, y, n, kind, world) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 160;
    list.push({ kind, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80, life: 0.8 + Math.random() * 0.6, max: 1.4, rot: Math.random() * 6, world });
  }
}
function hearts(w, n = 3) { const L = layout(H); for (let i = 0; i < n; i++) w.parts.push({ kind: 'heart', x: dogX(w) + (Math.random() - 0.3) * 50, y: L.ground - 120, vx: (Math.random() - 0.5) * 40, vy: -70 - Math.random() * 40, life: 1.4, max: 1.4, world: true }); }

function tug(w) {
  w.tug = 1; w.lead = Math.max(110, w.lead - 46); w.interacted = true;
  audio.play('pop');
  const e = w.active;
  const now = w.t; w.tugTimes = w.tugTimes.filter(x => now - x < 5); w.tugTimes.push(now);
  if (e && e.onTug && e.onTug(w, e)) return;
  if (w.tugTimes.length >= 5) { w.res.bond -= 1; floater(w, 'Gentle with the leash!', dogX(w), layout(H).ground - 170, PAL.terracotta); w.tugTimes = []; }
  else { w.look = { x: HAND_X, y: layout(H).ground - 180 }; w.lookT = 0.8; }
}

// ---------- events ----------
const EV = {
  sniff: {
    pre: 0,
    start(w, e) { w.prompt = 'Let them sniff... or swipe back to move on'; audio.play('pant'); },
    update(w, e, dt) {
      e.block = true; w.pose = 'stand'; w.expr = 'curious'; w.look = { x: dogX(w) - camX(w) + 70, y: layout(H).ground + 14 };
      if (Math.floor(e.t * 2.2) !== Math.floor((e.t - dt) * 2.2)) floater(w, 'sniff', dogX(w) + 70 + Math.random() * 20, layout(H).ground - 30, PAL.cocoa);
      if (e.t > 2.6) { w.res.fun += 3; floater(w, 'What a good smell!', dogX(w), layout(H).ground - 160); return true; }
    },
    onTug(w, e) { e.finish = true; floater(w, "Let's go!", dogX(w), layout(H).ground - 160); return true; },
  },
  pull: {
    pre: 0,
    start(w, e) {
      const L = layout(H);
      w.critters.push({ kind: e.critter, x: dogX(w) + 230, y: L.base - 40, vx: 150, t: 0, life: 4.5 });
      w.prompt = 'Hold the screen to slow down!'; audio.play('bark'); e.heldFor = 0;
    },
    update(w, e, dt) {
      w.leadT = 310; w.expr = 'excited'; w.pose = 'run'; w.wag = 1; e.boost = w.hold ? 0.8 : 2.0;
      if (w.hold) e.heldFor += dt;
      if (e.heldFor > 0.7) {
        w.res.bond += 1; w.res.heel++; w.res.pp += 1; audio.play('success');
        floater(w, 'Good heel!', dogX(w), layout(H).ground - 170, '#3c7a46'); hearts(w, 2); return true;
      }
      if (e.t > 2.6) {
        w.res.bond -= 1; w.res.dragged++; w.shake = 0.5; audio.play('yip');
        floater(w, `Whoa! ${w.dog.name} is walking YOU!`, dogX(w) - 40, layout(H).ground - 170, PAL.terracotta); return true;
      }
    },
  },
  gross: {
    pre: 140,
    start(w, e) { w.prompt = 'Swipe back on the leash! Leave it!'; },
    update(w, e, dt) {
      if (e.phase === 'eat') {
        e.block = true; w.pose = 'eat'; w.expr = 'happy';
        if (e.t - e.at > 1.1) { w.res.fun += 2; w.res.clean -= 2; floater(w, 'Chomp... yuck!', dogX(w), layout(H).ground - 160, PAL.terracotta); e.eaten = true; return true; }
        return;
      }
      w.leadT = 270; w.expr = 'excited'; w.look = { x: e.x - camX(w), y: layout(H).ground };
      if (dogX(w) >= e.x - 75) { e.phase = 'eat'; e.at = e.t; w.prompt = null; audio.play('eat'); }
    },
    onTug(w, e) {
      if (e.phase === 'eat') return false;
      e.left = true; w.res.bond += 1; w.res.pp += 1; audio.play('success');
      floater(w, 'Leave it. Good dog!', dogX(w), layout(H).ground - 170, '#3c7a46'); e.finish = true; return true;
    },
  },
  puddle: {
    pre: 300,
    start(w, e) { w.prompt = 'Puddle! Swipe back to steer around it'; },
    update(w, e, dt) {
      const dx = dogX(w) - e.x;
      if (e.dodged) w.yOffT = -20;
      if (dx > -20 && !e.hit && !e.dodged) {
        e.hit = true; w.prompt = null; w.res.clean -= 14; w.res.fun += 4; w.res.splashes++; w.dirt = Math.min(1, w.dirt + 0.35);
        audio.play('splash'); const L = layout(H);
        for (let i = 0; i < 18; i++) w.parts.push({ kind: 'drop', x: e.x + (Math.random() - 0.5) * 60, y: L.ground + 4, vx: (Math.random() - 0.5) * 220, vy: -160 - Math.random() * 200, life: 0.9, max: 0.9, world: true });
        floater(w, 'Splish splash!', dogX(w), L.ground - 170, '#3d7fae');
      }
      if (dx > 90) { w.yOffT = 0; return true; }
    },
    onTug(w, e) {
      if (e.hit || e.dodged) return false;
      e.dodged = true; w.prompt = null; w.res.bond += 0.5; audio.play('success');
      floater(w, 'Nice steering!', dogX(w), layout(H).ground - 170, '#3c7a46'); return true;
    },
  },
  find: {
    pre: 170,
    start(w, e) { audio.play('sparkle'); floater(w, '!', dogX(w) + 10, layout(H).ground - 150, PAL.terracotta); },
    update(w, e, dt) {
      const L = layout(H);
      if (!e.phase) {
        w.leadT = 240; w.expr = 'curious'; w.look = { x: e.x - camX(w), y: L.ground + 10 };
        if (dogX(w) >= e.x - 40) { e.phase = 'dig'; e.at = e.t; audio.play('pant'); }
        return;
      }
      e.block = true;
      if (e.phase === 'dig') {
        w.pose = 'dig'; w.expr = 'excited'; w.wag = 1;
        if (Math.random() < dt * 14) w.parts.push({ kind: 'dirt', x: dogX(w) + 30, y: L.ground, vx: -40 - Math.random() * 120, vy: -120 - Math.random() * 120, life: 0.7, max: 0.7, world: true });
        if (e.t - e.at > 1.5) {
          e.phase = 'wait'; e.at = e.t; audio.play('pop');
          e.obj = { id: e.item, x: dogX(w) + 40, y: L.ground - 10, vx: 70, vy: -420, landed: false, t: 0, ev: e };
          w.items.push(e.obj); w.prompt = 'Tap the treasure to pick it up!';
        }
      } else if (e.phase === 'wait') {
        w.pose = 'sit'; w.expr = 'excited'; w.look = { x: e.obj.x - camX(w), y: e.obj.y };
        if (e.obj.got) return true;
        if (e.t - e.at > 4) { collectItem(w, e.obj, true); return true; }
      }
    },
  },
  gift: {
    pre: 0,
    start(w, e) { audio.play('coin'); const L = layout(H); e.obj = { id: e.item, x: e.x + 30, y: L.base - 90, vx: (dogX(w) - e.x) * 1.2 - 30, vy: -300, landed: false, t: 0, gift: true }; w.items.push(e.obj); floater(w, e.text, dogX(w) + 20, L.ground - 210, PAL.cocoa); },
    update(w, e) {
      e.block = true; w.pose = 'sit'; w.expr = 'excited'; w.wag = 1; w.look = { x: e.obj.x - camX(w), y: e.obj.y };
      if (e.t > 1.4 && !e.obj.got) { collectItem(w, e.obj, false, e.n || 1); hearts(w, 2); }
      if (e.t > 2.2) return true;
    },
  },
  poop: {
    pre: 0,
    start(w, e) { audio.play('whine'); },
    update(w, e) {
      e.block = true; w.pose = 'sit'; w.expr = 'neutral'; w.look = { x: dogX(w) - camX(w) + 120, y: layout(H).ground - 40 };
      if (e.t > 1.5 && !e.poop) {
        e.poop = { x: dogX(w) - 100 * DOG_SCALE, t: 0, got: false, miss: false }; w.poops.push(e.poop);
        audio.play('pop'); w.prompt = 'Tap the poop to scoop it up!';
        floater(w, 'Oops...', dogX(w) - 90, layout(H).ground - 120, PAL.cocoa);
      }
      // wait a moment (dog looks back proudly) so there is time to scoop
      if (e.poop) { w.pose = 'stand'; w.expr = 'happy'; w.wag = 1; w.look = { x: e.poop.x - camX(w), y: layout(H).ground }; if (e.poop.got || e.t > 4.5) return true; }
    },
  },
  friend: {
    pre: 640,
    start(w, e) {
      const known = (game.state.walk.friends[e.npc.id] || 0) > 0;
      const nd = neighbourDog(e.npc, game.now()), now = game.now();
      const ob = dogBounds(w.dog, { x: 0, y: 0, scale: DOG_SCALE, now }), nb = dogBounds(nd, { x: 0, y: 0, scale: NPC_SCALE, now });
      e.meet = (ob.w + nb.w) * 0.36 + 16;
      e.walker = { npc: e.npc, dog: nd, x: dogX(w) + 760, off: nb.w * 0.5 + 64, walking: true, play: 0, leaving: false, known };
      w.walkers.push(e.walker); e.phase = 'approach';
    },
    update(w, e, dt) {
      const k = e.walker, L = layout(H);
      const npcDogX = k.x - k.off;
      if (e.phase === 'approach') {
        const gap = npcDogX - dogX(w);
        k.walking = gap > e.meet; if (k.walking) k.x -= 62 * dt;
        if (gap < 360) { w.leadT = 150; w.look = { x: npcDogX - camX(w), y: L.ground - 50 }; w.expr = 'excited'; w.wag = 1; }
        if (gap < e.meet) { e.block = true; e.phase = 'sniff'; e.at = e.t; audio.play('yip'); }
        return;
      }
      e.block = true; w.leadT = 150;
      w.look = { x: npcDogX - camX(w), y: L.ground - 50 };
      if (e.phase === 'sniff') {
        w.pose = 'stand'; w.expr = 'curious'; k.lean = Math.sin((e.t - e.at) * 9) * 6;
        if (e.t - e.at > 1.7) { e.phase = 'chat'; e.at = e.t; k.lean = 0; hearts(w, 2); audio.play('bark'); }
      } else if (e.phase === 'chat') {
        w.pose = 'stand'; w.expr = 'happy'; w.wag = 1; k.talk = e.t - e.at < 2.2;
        w.prompt = null;
        if (e.t - e.at > 9) e.phase = 'bye';
      } else if (e.phase === 'play') {
        const pt = e.t - e.at; k.play = pt;
        w.pose = 'run'; w.expr = 'excited'; w.wag = 1;
        w.playOff = Math.sin(pt * 3.2) * 70; w.yOff = -Math.abs(Math.sin(pt * 6.4)) * 26;
        if (Math.random() < dt * 4) hearts(w, 1);
        if (pt > 3.8) { w.playOff = 0; w.yOff = 0; k.play = 0; w.res.fun += 10; w.res.bond += 2; w.res.pp += 2; e.phase = 'bye'; floater(w, 'Best friends!', dogX(w) + 40, L.ground - 190, PAL.terracotta); }
      } else if (e.phase === 'bye') {
        if (!e.counted) countFriend(w, e);
        k.leaving = true; k.walking = true; k.wave = 1.2; return true;
      }
    },
  },
  park: {
    pre: 0,
    start(w, e) { e.phase = 'ask'; audio.play('bark'); },
    update(w, e, dt) {
      e.block = true; const L = layout(H);
      if (e.phase === 'ask') { w.pose = 'sit'; w.expr = 'excited'; w.wag = 1; w.look = { x: HAND_X, y: L.ground - 180 }; return; }
      if (e.phase === 'free') {
        const ft = e.t - e.at;
        w.offLeash = true;
        if (!e.target || Math.abs(e.target - w.lead) < 20) { if (e.target != null && Math.abs(e.target - w.lead) < 20) { hearts(w, 1); w.yOff = -30; } e.target = 120 + Math.random() * 330; }
        const dir = Math.sign(e.target - w.lead); w.facing = dir || 1;
        w.lead += dir * Math.min(Math.abs(e.target - w.lead), 330 * dt);
        w.pose = 'run'; w.expr = 'excited'; w.wag = 1; w.look = null;
        w.res.fun += 2.2 * dt; w.res.energy -= 1.1 * dt;
        if (Math.random() < dt * 2) w.parts.push({ kind: 'dust', x: dogX(w) - w.facing * 30, y: L.ground, vx: -w.facing * 30, vy: -20, life: 0.6, max: 0.6, world: true });
        if (ft > 7.5) { e.phase = 'return'; w.prompt = null; audio.play('whistle'); }
        return;
      }
      if (e.phase === 'return') {
        const dir = Math.sign(190 - w.lead); w.facing = dir || 1;
        w.lead += dir * Math.min(Math.abs(190 - w.lead), 300 * dt); w.pose = 'run';
        if (Math.abs(190 - w.lead) < 4) { w.facing = 1; w.offLeash = false; w.res.bond += 2; w.res.pp += 2; hearts(w, 3); floater(w, 'Zoomies complete!', dogX(w), L.ground - 180, '#3c7a46'); return true; }
      }
    },
    onTap(w, e, p) {
      if (e.phase !== 'free') return false;
      const L = layout(H); if (p.y < L.base - 60) return false;
      e.target = clamp(p.x - HAND_X, 60, W - HAND_X - 50); audio.play('whistle');
      w.parts.push({ kind: 'ring', x: p.x + camX(w), y: L.ground, life: 0.6, max: 0.6, world: true, vx: 0, vy: 0 });
      return true;
    },
  },
  bench: {
    pre: 0,
    start(w, e) { e.phase = 'ask'; },
    update(w, e, dt) {
      e.block = true; const L = layout(H);
      if (e.phase === 'ask') { w.pose = 'stand'; w.look = { x: HAND_X, y: L.ground - 180 }; return; }
      if (e.phase === 'rest') {
        w.pose = 'sit'; w.expr = 'blissful'; w.wag = 0.5; w.leadT = 150; w.look = { x: HAND_X + 30, y: L.ground - 190 };
        const gain = Math.min(dt * 2.2, 9 - (e.gained || 0)); e.gained = (e.gained || 0) + gain; w.res.energy += gain;
        if (Math.random() < dt * 1.2) hearts(w, 1);
        if (e.t - e.at > 4.2) { w.res.bond += 2; floater(w, 'Refreshed!', dogX(w), L.ground - 170, '#3c7a46'); return true; }
      }
    },
  },
};

function countFriend(w, e) {
  e.counted = true;
  const n = e.npc, wk = game.state.walk;
  wk.friends[n.id] = (wk.friends[n.id] || 0) + 1;
  if (!w.res.friends.includes(n.dog.name)) w.res.friends.push(n.dog.name);
  w.res.fun += 3; w.res.pp += 1;
  if (e.spotId) markSpot(e.spotId);
}
function markSpot(id) { const wk = game.state.walk; if (!wk.used.includes(id)) wk.used.push(id); }
function collectItem(w, obj, auto, n = 1) {
  if (obj.got) return;
  obj.got = true; obj.gotT = 0;
  if (ITEMS[obj.id]) addItem(game.state, obj.id, n);
  for (let i = 0; i < n; i++) w.res.finds.push(obj.id);
  const wk = game.state.walk; wk.found.push({ id: obj.id, at: game.now() }); if (wk.found.length > 60) wk.found.splice(0, wk.found.length - 60);
  w.res.pp += 1; audio.play('sparkle');
  if (obj.ev && obj.ev.spotId) markSpot(obj.ev.spotId);
  w.prompt = null;
  burst(w.parts, obj.x, obj.y - 10, 10, 'sparkle', true);
  floater(w, `${auto ? 'Pocketed' : 'Got'}: ${itemName(obj.id)}${n > 1 ? ' x' + n : ''}`, obj.x, obj.y - 50, '#7a4fa8');
}

function walkUpdate(dt) {
  const w = S.w, L = layout(H);
  w.t += dt;
  w.pose = 'walk'; w.expr = curNeeds(w).energy < 15 ? 'sleepy' : 'happy'; w.wag = 0.7; w.yOffT = w.yOffT ?? 0;
  if (w.lookT > 0) w.lookT -= dt; else w.look = null;
  let boost = 1, block = false;
  w.leadT = 190 + Math.sin(w.t * 0.8) * 16 + (w.hold ? -45 : 0);
  if (w.hold) w.holdT += dt;

  // activate next event
  if (!w.active && !w.ending) {
    const e = w.events[w.evI];
    if (e && dogX(w) >= e.x - (EV[e.type].pre || 0)) { w.active = e; e.t = 0; w.evI++; EV[e.type].start(w, e); }
  }
  const e = w.active;
  if (e) {
    e.t += dt; e.block = false; e.boost = 1;
    const done = e.finish || EV[e.type].update(w, e, dt);
    block = e.block; boost = e.boost || 1;
    if (done) { e.done = true; w.active = null; if (w.prompt && e.type !== 'find' && e.type !== 'poop') w.prompt = null; if (e.spotId && e.type !== 'friend' && e.type !== 'find') markSpot(e.spotId); }
  }
  // the end: home!
  if (!w.ending && dogX(w) >= w.track.total - 30 && !w.active) { w.ending = 0.001; audio.play('success'); hearts(w, 4); }
  if (w.ending) { w.ending += dt; block = true; w.pose = 'sit'; w.expr = 'blissful'; w.wag = 1; w.look = { x: HAND_X, y: L.ground - 190 }; if (w.ending > 1.6) finishWalk(false); }

  // movement
  const tired = curNeeds(w).energy < 12;
  let target = block ? 0 : w.P.speed * boost * (tired ? 0.6 : 1) * (w.hold ? 0.45 : 1);
  w.speed += (target - w.speed) * Math.min(1, dt * (target > w.speed ? 3 : 6));
  if (w.speed < 1 && target === 0) w.speed = 0;
  const before = w.ox;
  w.ox = Math.min(w.ox + w.speed * dt, w.track.total + 400);
  const dm = pxToM(w.ox - before);
  const over = pxToM(w.ox) > w.P.range ? 2 : 1;
  w.res.energy -= w.P.cost * over * dm / 100; w.res.thirst -= 2.4 * dm / 100; w.res.fun += 1.4 * dm / 100;
  if (!w.offLeash) w.lead += (w.leadT - w.lead) * Math.min(1, dt * 3);
  w.yOff += ((w.yOffT || 0) - w.yOff) * Math.min(1, dt * 6);
  if (!block && w.pose === 'walk' && w.speed > w.P.speed * 1.35) w.pose = 'run';
  if (!block && w.speed < 6 && w.pose === 'walk') w.pose = 'stand';
  if (!w.offLeash) w.facing = 1;
  w.step += w.speed * dt / 38;
  if (w.tug > 0) w.tug = Math.max(0, w.tug - dt * 3);
  if (w.shake > 0) w.shake = Math.max(0, w.shake - dt);
  if (w.speed > 20 && Math.floor(w.step) !== Math.floor(w.step - w.speed * dt / 38) && Math.floor(w.step) % 2 === 0) audio.play('step');

  // places we pass
  for (const l of w.street.landmarks) if (Math.abs(l.x - dogX(w)) < 120 && !w.visited.has(l.name) && l.place !== 'home') {
    w.visited.add(l.name); w.res.places.push(l.name); w.banner = { text: l.name, t: 0 };
  }
  if (w.banner) { w.banner.t += dt; if (w.banner.t > 3) w.banner = null; }

  // poops: missed if they scroll off the left edge
  for (const p of w.poops) {
    p.t += dt;
    if (!p.got && !p.miss && p.x - camX(w) < -30) {
      p.miss = true; w.res.missed++; w.res.pp -= 2; w.prompt = null;
      ui.toast('Oh no, you left the poop behind!', { icon: 'paw', color: '#fde2d8' }); audio.play('fail');
    }
    if (p.got) p.gotT = (p.gotT || 0) + dt;
  }
  // items in flight
  for (const it of w.items) {
    it.t += dt;
    if (it.got) { it.gotT += dt; continue; }
    if (!it.landed) { it.vy += 1100 * dt; it.x += it.vx * dt; it.y += it.vy * dt; if (it.y >= L.ground - 6 && it.vy > 0) { it.y = L.ground - 6; if (it.vy > 220) { it.vy *= -0.38; it.vx *= 0.5; } else { it.landed = true; } } }
  }
  w.items = w.items.filter(it => !it.got || it.gotT < 1);
  // walkers (neighbours leaving)
  for (const k of w.walkers) if (k.leaving) k.x -= 70 * dt;
  w.walkers = w.walkers.filter(k => !k.leaving || k.x - camX(w) > -200);
  for (const c of w.critters) { c.t += dt; c.x += c.vx * dt; if (c.t > 2) c.vx += 300 * dt; }
  w.critters = w.critters.filter(c => c.t < c.life);
  // particles
  for (const p of w.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.kind === 'drop' || p.kind === 'dirt' || p.kind === 'sparkle') p.vy += 700 * dt; }
  w.parts = w.parts.filter(p => p.life > 0);
}

function finishWalk(early) {
  const w = S.w; if (!w || S.mode !== 'walk') return;
  const st = game.state, dog = w.dog, r = w.res, now = game.now();
  const dist = pxToM(Math.min(w.ox, w.track.total));
  if (early && dist < 150) { S.mode = 'map'; S.w = null; game.save(); ui.toast('Walk cancelled. Maybe later!', { icon: 'paw' }); return; }
  if (!early) r.fun += 4;
  if (r.scooped > 0 && r.missed === 0) r.bond += 1;
  const pp = Math.max(0, Math.round(dist / 160 + r.pp));
  const before = { bond: dog.bond, ...dog.needs };
  dog.needs.energy = clamp(dog.needs.energy + r.energy);
  dog.needs.fun = clamp(dog.needs.fun + r.fun);
  dog.needs.thirst = clamp(dog.needs.thirst + r.thirst);
  dog.needs.clean = clamp(dog.needs.clean + r.clean - 3 * dist / 1000);
  dog.bond = clamp(dog.bond + r.bond + (early ? 0 : 2));
  dog.stats.walks = (dog.stats.walks || 0) + 1;
  st.pawPoints = (st.pawPoints || 0) + pp;
  const wk = ensureWalkState(st);
  const restMin = Math.max(10, w.P.rest * Math.min(1.2, 0.5 + dist / Math.max(600, w.P.range)));
  wk.lastWalkAt = now; wk.rest[dog.id] = now + restMin * 60e3;
  wk.lastSummary = { dogId: dog.id, at: now, dist: Math.round(dist), finds: r.finds.slice(), friends: r.friends.slice(), pp };
  game.save();
  S.sum = {
    dog, early, dist, pp, finds: r.finds.slice(), friends: r.friends.slice(), places: r.places.slice(), scooped: r.scooped, missed: r.missed,
    heel: r.heel, dragged: r.dragged, splashes: r.splashes,
    d: { bond: dog.bond - before.bond, fun: dog.needs.fun - before.fun, energy: dog.needs.energy - before.energy, thirst: dog.needs.thirst - before.thirst, clean: dog.needs.clean - before.clean },
    t: 0, camX: camX(w), street: w.street, restMin,
  };
  S.mode = 'summary'; S.route = []; S.trace = [];
  audio.play('success');
}

// ---------- walk drawing ----------
function drawHandAndLeash(ctx, w, L, dogOpts) {
  const bob = w.speed > 10 ? Math.sin(w.step * Math.PI) * 4 : Math.sin(w.t * 2) * 1.5;
  const hx = HAND_X - w.tug * 18 - (w.hold ? 10 : 0), hy = L.ground - 182 + bob + w.tug * 6;
  const taut = w.lead > 255 || w.tug > 0.3;
  // leash
  if (!w.offLeash) {
    const b = dogBounds(w.dog, dogOpts);
    const cx = dogOpts.x + dogOpts.facing * b.w * 0.17, cy = b.y + b.h * 0.42;
    const d = Math.hypot(cx - hx, cy - hy), sag = taut ? 4 : Math.max(10, (LEASH_LEN - d) * 0.55 + 18);
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hx + 6, hy + 4); ctx.quadraticCurveTo((hx + cx) / 2, (hy + cy) / 2 + sag, cx, cy); ctx.stroke();
    ctx.strokeStyle = taut ? '#e0573c' : PAL.coral; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(hx + 6, hy + 4); ctx.quadraticCurveTo((hx + cx) / 2, (hy + cy) / 2 + sag, cx, cy); ctx.stroke();
    ctx.fillStyle = '#c9c4bd'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, 7); ctx.fill(); ctx.stroke();
  }
  // sleeve + hand reaching in from the left (that's you!)
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(-0.12 + w.tug * 0.25);
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  ctx.fillStyle = '#7fb6d9'; roundRect(ctx, -150, -22, 140, 44, 20); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; for (let i = 0; i < 4; i++) ctx.fillRect(-140 + i * 28, -20, 8, 40);
  ctx.fillStyle = '#e9e1d6'; roundRect(ctx, -22, -24, 20, 48, 9); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f2c9a6'; ctx.beginPath(); ctx.ellipse(10, 0, 20, 17, 0, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(18, -11, 9, 6, -0.4, 0, 7); ctx.fill(); ctx.stroke();
  // leash handle loop
  ctx.strokeStyle = PAL.coral; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(12, 4, 9, 16, 0.2, 0, 7); ctx.stroke();
  ctx.fillStyle = '#f2c9a6'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(22, -2 + i * 9, 8, 5, 0, 0, 7); ctx.fill(); ctx.stroke(); }
  ctx.restore();
}

function drawProps(ctx, w, L, cx) {
  // bench props
  for (const e of w.events) if (e.type === 'bench') { const x = e.x - cx; if (x > -200 && x < W + 200) drawBench(ctx, x - 20, L.base + 2); }
  // critters
  for (const c of w.critters) {
    const x = c.x - cx, y = c.y; ctx.save(); ctx.translate(x, y); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
    if (c.kind === 'squirrel') {
      ctx.fillStyle = '#b5652f'; ctx.beginPath(); ctx.ellipse(-22, -18, 14, 22, -0.5 + Math.sin(c.t * 14) * 0.2, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, -6, 14, 10, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(13, -13, 8, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(16, -15, 1.8, 0, 7); ctx.fill();
    } else {
      ctx.fillStyle = '#6f7378'; ctx.beginPath(); ctx.ellipse(0, -14, 22, 12, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(22, -24, 11, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(15, -32); ctx.lineTo(18, -42); ctx.lineTo(23, -34); ctx.moveTo(25, -34); ctx.lineTo(30, -42); ctx.lineTo(31, -31); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-20, -16); ctx.quadraticCurveTo(-34, -34 + Math.sin(c.t * 10) * 6, -28, -44); ctx.stroke();
      ctx.fillStyle = '#d6e85a'; ctx.beginPath(); ctx.arc(26, -26, 2, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
  // ground things
  for (const e of w.events) {
    const x = e.x - cx; if (x < -120 || x > W + 120) continue;
    if (e.type === 'puddle') {
      ctx.fillStyle = 'rgba(80,140,190,0.55)'; ctx.beginPath(); ctx.ellipse(x, L.ground + 8, 62, 15, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(200,235,255,0.7)'; ctx.beginPath(); ctx.ellipse(x - 14, L.ground + 5, 22, 4, 0, 0, 7); ctx.fill();
      const rr = (w.t * 0.8) % 1; ctx.strokeStyle = `rgba(255,255,255,${0.7 * (1 - rr)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x + 18, L.ground + 9, 6 + rr * 22, 2 + rr * 5, 0, 0, 7); ctx.stroke();
    } else if (e.type === 'gross' && !e.eaten) {
      ctx.save(); ctx.translate(x, L.ground + 6); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
      ctx.fillStyle = '#f0d9a6'; ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(18, 0); ctx.lineTo(0, -16); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#8cbf78'; ctx.fillRect(-12, -5, 24, 3); ctx.restore();
      ctx.strokeStyle = 'rgba(120,150,80,0.6)'; ctx.lineWidth = 2; for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.moveTo(x - 6 + i * 12, L.ground - 14); ctx.quadraticCurveTo(x - 12 + i * 12, L.ground - 24 - Math.sin(w.t * 4 + i) * 4, x - 4 + i * 12, L.ground - 34); ctx.stroke(); }
    } else if (e.type === 'find' && !e.phase && !e.done) {
      // a twinkle where something is buried
      const s = 0.8 + Math.sin(w.t * 5) * 0.25;
      ctx.fillStyle = 'rgba(120,90,60,0.3)'; ctx.beginPath(); ctx.ellipse(x, L.ground + 8, 24, 6, 0, 0, 7); ctx.fill();
      icon(ctx, 'sparkle', x, L.ground - 6, 24 * s, PAL.butter); icon(ctx, 'sparkle', x + 16, L.ground - 22, 12 * s, '#fff');
    }
  }
  // poops
  for (const p of w.poops) {
    let x = p.x - cx, y = L.ground + 4;
    if (p.got) { const k = Math.min(1, p.gotT * 2.5); x = x + (HAND_X - x) * k; y = y + (L.ground - 180 - y) * k; if (k >= 1) continue; }
    ctx.save(); ctx.translate(x, y); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2;
    ctx.fillStyle = '#7a5236'; for (const [ox, oy, rx] of [[0, -4, 13], [0, -12, 10], [1, -19, 6]]) { ctx.beginPath(); ctx.ellipse(ox, oy, rx, 6, 0, 0, 7); ctx.fill(); ctx.stroke(); }
    ctx.restore();
    if (!p.got && !p.miss) {
      ctx.strokeStyle = 'rgba(150,170,90,0.7)'; ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x - 10 + i * 10, y - 26); ctx.quadraticCurveTo(x - 16 + i * 10, y - 36 - Math.sin(w.t * 5 + i) * 4, x - 8 + i * 10, y - 46); ctx.stroke(); }
      const pr = (w.t * 1.5) % 1; ctx.strokeStyle = `rgba(239,138,106,${1 - pr})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y - 10, 26 + pr * 26, 0, 7); ctx.stroke();
      // a little scoop-bag tag
      ctx.save(); ctx.translate(x + 30, y - 52 + Math.sin(w.t * 5) * 4);
      ctx.fillStyle = '#9cc5a1'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; roundRect(ctx, -14, -12, 28, 28, 6); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-6, -12); ctx.lineTo(-4, -18); ctx.moveTo(6, -12); ctx.lineTo(4, -18); ctx.stroke();
      text(ctx, 'tap', 0, 3, { size: 12, color: PAL.ink });
      ctx.restore();
    }
  }
}

function drawWalker(ctx, w, L, k, cx) {
  const npcDogX = k.x - k.off - cx, px = k.x - cx;
  const dogPose = k.play ? (Math.sin(k.play * 6) > 0.3 ? 'jump' : 'run') : k.walking ? 'walk' : 'stand';
  const pOff = k.play ? -Math.sin(k.play * 3.2) * 60 : 0;
  const dOpts = { x: npcDogX + (k.lean || 0) + pOff, y: L.ground - 16 - (k.play ? Math.abs(Math.sin(k.play * 6.4 + 1)) * 22 : 0), scale: NPC_SCALE, facing: k.play && Math.cos(k.play * 3.2) > 0 ? 1 : -1,
    pose: dogPose, t: w.t + 1.3, expression: k.play ? 'excited' : 'happy', tailWag: 1, lookAt: { x: dogX(w) - cx, y: L.ground - 60 }, now: game.now() };
  const hand = drawPerson(ctx, k.npc, px, L.ground - 18, w.t, { walking: k.walking, facing: -1, wave: k.wave > 0 ? 1 : 0, talk: k.talk });
  if (k.wave > 0) k.wave -= 1 / 60;
  drawDog(ctx, k.dog, dOpts);
  const b = dogBounds(k.dog, dOpts);
  const cxx = dOpts.x + dOpts.facing * b.w * 0.17, cyy = b.y + b.h * 0.42;
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(hand.x, hand.y); ctx.quadraticCurveTo((hand.x + cxx) / 2, (hand.y + cyy) / 2 + 30, cxx, cyy); ctx.stroke();
}

function bubble(ctx, msg, x, y, maxW = 300, tailX) {
  ctx.font = font(19, 800);
  const words = msg.split(' '); const lines = []; let line = '';
  for (const wd of words) { const t = line ? line + ' ' + wd : wd; if (ctx.measureText(t).width > maxW - 32 && line) { lines.push(line); line = wd; } else line = t; }
  lines.push(line);
  const bw = Math.min(maxW, Math.max(...lines.map(l => ctx.measureText(l).width)) + 34), bh = lines.length * 25 + 20;
  const bx = clamp(x - bw / 2, 10, W - bw - 10), by = y - bh;
  ctx.fillStyle = PAL.shadow; roundRect(ctx, bx, by + 5, bw, bh, 18); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; roundRect(ctx, bx, by, bw, bh, 18); ctx.fill(); ctx.stroke();
  const tx = clamp(tailX ?? x, bx + 20, bx + bw - 20);
  ctx.beginPath(); ctx.moveTo(tx - 10, by + bh - 1); ctx.lineTo(tx, by + bh + 14); ctx.lineTo(tx + 10, by + bh - 1); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(tx - 10, by + bh); ctx.lineTo(tx, by + bh + 14); ctx.lineTo(tx + 10, by + bh); ctx.stroke();
  lines.forEach((l, i) => text(ctx, l, bx + bw / 2, by + 22 + i * 25, { size: 19, color: PAL.ink }));
  return { x: bx, y: by, w: bw, h: bh };
}

function drawHud(ctx, w, L) {
  // progress strip
  panel(ctx, 12, 14, W - 24, 96, { fill: 'rgba(255,246,234,0.94)', r: 22 });
  const x0 = 96, x1 = W - 40, y = 48, total = w.track.total;
  ctx.strokeStyle = 'rgba(90,61,49,0.25)'; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
  const prog = clamp(dogX(w) / total, 0, 1);
  ctx.strokeStyle = PAL.coral; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + (x1 - x0) * prog, y); ctx.stroke();
  for (const l of w.street.landmarks) {
    const lx = x0 + (x1 - x0) * l.x / total;
    ctx.fillStyle = l.place === 'home' ? PAL.terracotta : prog * total >= l.x ? PAL.sage : '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(lx, y, 7, 0, 7); ctx.fill(); ctx.stroke();
  }
  for (const e of w.events) if (e.spotId && !e.hiddenSpot && !e.done) { const ex = x0 + (x1 - x0) * e.x / total; if (e.x > dogX(w)) text(ctx, '?', ex, y - 16, { size: 14, color: PAL.terracotta }); }
  icon(ctx, 'paw', x0 + (x1 - x0) * prog, y - 1 + Math.sin(w.t * 8) * 1.5, 22, PAL.cocoa);
  icon(ctx, 'house', x1 + 2, y - 18, 16);
  text(ctx, `${fmtDist(pxToM(Math.min(dogX(w), total)))} of ${fmtDist(pxToM(total))}`, x0, y + 30, { size: 16, align: 'left', color: PAL.cocoa });
  const n = curNeeds(w);
  // mini meters: energy & fun
  const mx = W - 210;
  for (const [i, [ic, v, col]] of [['bolt', n.energy, PAL.butter], ['heart', n.fun, PAL.rose]].entries()) {
    const yy = y + 22 + 0 * i, xx = mx + i * 96;
    icon(ctx, ic, xx, yy + 8, 18);
    ctx.fillStyle = 'rgba(90,61,49,0.18)'; roundRect(ctx, xx + 12, yy + 3, 64, 11, 5); ctx.fill();
    ctx.fillStyle = v < 20 ? PAL.coral : col; roundRect(ctx, xx + 12, yy + 3, Math.max(10, 64 * v / 100), 11, 5); ctx.fill();
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.6; roundRect(ctx, xx + 12, yy + 3, 64, 11, 5); ctx.stroke();
  }
  // finds / friends counters
  const cy = 136;
  const chips = [['sparkle', w.res.finds.length, PAL.lilac], ['heart', w.res.friends.length, PAL.coral]];
  chips.forEach(([ic, v, c], i) => { const cx = W - 150 + i * 72; panel(ctx, cx, cy - 18, 62, 36, { fill: 'rgba(255,255,255,0.9)', r: 18, shadow: false }); icon(ctx, ic, cx + 18, cy, 20, c); text(ctx, String(v), cx + 44, cy + 1, { size: 19 }); });
  // end walk button
  ui.button(ctx, { id: 'walk_end', x: 22, y: 26, w: 60, h: 60, icon: 'back', style: 'secondary', onTap: confirmEnd });
  // place banner
  if (w.banner) {
    const a = Math.min(1, w.banner.t * 4, (3 - w.banner.t) * 2);
    ctx.save(); ctx.globalAlpha = a;
    ctx.font = font(26); const bw = ctx.measureText(w.banner.text).width + 60;
    const by = 140 - (1 - Math.min(1, w.banner.t * 4)) * 20;
    panel(ctx, 20, by - 26, bw, 52, { fill: PAL.butter, r: 26 });
    text(ctx, w.banner.text, 20 + bw / 2, by + 1, { size: 26, color: PAL.ink });
    ctx.restore();
  }
}

function drawWalk(ctx) {
  const w = S.w, now = game.now(), tod = timeOfDay(now);
  let cx = camX(w);
  ctx.save();
  if (w.shake > 0) ctx.translate(Math.sin(w.t * 60) * w.shake * 10, Math.cos(w.t * 47) * w.shake * 5);
  const L = drawStreetBack(ctx, w.street, cx, w.t, tod, H);
  drawProps(ctx, w, L, cx);
  for (const k of w.walkers) drawWalker(ctx, w, L, k, cx);
  // items on the ground / in flight
  for (const it of w.items) {
    let x = it.x - cx, y = it.y;
    if (it.got) { const k = Math.min(1, it.gotT * 2); x += (HAND_X - x) * k; y += (L.ground - 190 - y) * k; ctx.globalAlpha = 1 - k * 0.6; }
    const s = 1.4 + (it.landed && !it.got ? Math.sin(w.t * 6) * 0.08 : 0);
    if (!it.got && it.landed) { ctx.fillStyle = 'rgba(255,217,122,0.45)'; ctx.beginPath(); ctx.arc(x, y - 12, 34 + Math.sin(w.t * 5) * 4, 0, 7); ctx.fill(); }
    drawItemArt(ctx, it.id, x, y - 14, s); ctx.globalAlpha = 1;
  }
  // our dog
  const dx = HAND_X + w.lead + (w.playOff || 0);
  const dogOpts = { x: dx, y: L.ground + w.yOff, scale: DOG_SCALE, facing: w.playOff ? (Math.cos(w.t * 3.2) > 0 ? 1 : -1) : w.facing, pose: w.pose, t: w.t,
    expression: w.expr, tailWag: w.wag, lookAt: w.look, dirty: w.dirt, now };
  drawDog(ctx, w.dog, dogOpts);
  drawHandAndLeash(ctx, w, L, dogOpts);
  drawStreetFront(ctx, w.street, cx, w.t, tod, H);
  // particles
  for (const p of w.parts) {
    const x = p.world ? p.x - cx : p.x, a = Math.max(0, Math.min(1, p.life / p.max * 1.6));
    ctx.save(); ctx.globalAlpha = a;
    if (p.kind === 'text') { ctx.font = font(22); const hw = ctx.measureText(p.msg).width / 2 + 12; text(ctx, p.msg, clamp(x, hw, W - hw), p.y, { size: 22, color: p.color, stroke: { color: '#fff', width: 6 } }); }
    else if (p.kind === 'heart') icon(ctx, 'heart', x, p.y, 24);
    else if (p.kind === 'sparkle') icon(ctx, 'sparkle', x, p.y, 18, PAL.butter);
    else if (p.kind === 'drop') { ctx.fillStyle = '#7ab8e0'; ctx.beginPath(); ctx.arc(x, p.y, 5, 0, 7); ctx.fill(); }
    else if (p.kind === 'dirt') { ctx.fillStyle = '#8a6040'; ctx.beginPath(); ctx.arc(x, p.y, 4.5, 0, 7); ctx.fill(); }
    else if (p.kind === 'dust') { ctx.fillStyle = 'rgba(220,200,170,0.8)'; ctx.beginPath(); ctx.arc(x, p.y, 10 + (1 - p.life / p.max) * 14, 0, 7); ctx.fill(); }
    else if (p.kind === 'ring') { ctx.strokeStyle = PAL.coral; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(x, p.y, 20 + (1 - p.life / p.max) * 30, 7 + (1 - p.life / p.max) * 8, 0, 0, 7); ctx.stroke(); }
    ctx.restore();
  }
  ctx.restore();
  drawHud(ctx, w, L);

  // event UI: neighbour chat / park / bench choices
  const e = w.active;
  const by = Math.min(H - 190, L.curb + 60);
  if (e && e.type === 'friend' && e.phase === 'chat') {
    const k = e.walker, px = k.x - cx;
    const line = `${k.npc.name}: "${k.known ? k.npc.lines[1] : k.npc.lines[0]}"`;
    bubble(ctx, line, px - 40, L.ground - 250, 340, px);
    ui.button(ctx, { id: 'walk_play', x: 30, y: by, w: 270, h: 70, label: 'Let them play!', icon: 'heart', onTap: () => { e.phase = 'play'; e.at = e.t; audio.play('bark'); countFriend(w, e); } });
    ui.button(ctx, { id: 'walk_bye', x: 316, y: by, w: 194, h: 70, label: 'Wave bye', style: 'secondary', onTap: () => { e.phase = 'bye'; } });
  } else if (e && e.type === 'park' && e.phase === 'ask') {
    bubble(ctx, `${e.place}! The off-leash field is open. Let ${w.dog.name} run free?`, W / 2, L.ground - 220, 400, dx);
    ui.button(ctx, { id: 'walk_offleash', x: 30, y: by, w: 290, h: 70, label: 'Off-leash run!', icon: 'bolt', onTap: () => { e.phase = 'free'; e.at = e.t; w.prompt = `Tap the grass to send ${w.dog.name} zooming!`; audio.play('bark'); } });
    ui.button(ctx, { id: 'walk_skip', x: 336, y: by, w: 174, h: 70, label: 'Keep going', style: 'secondary', onTap: () => { e.finish = true; } });
  } else if (e && e.type === 'bench' && e.phase === 'ask') {
    bubble(ctx, `A bench at ${e.place}. Sit and rest a moment?`, W / 2, L.ground - 220, 400, dx);
    ui.button(ctx, { id: 'walk_rest', x: 30, y: by, w: 260, h: 70, label: 'Rest a while', icon: 'star', onTap: () => { e.phase = 'rest'; e.at = e.t; audio.play('pant'); } });
    ui.button(ctx, { id: 'walk_skip', x: 306, y: by, w: 204, h: 70, label: 'Keep going', style: 'secondary', onTap: () => { e.finish = true; } });
  } else {
    // prompt / hint over the road
    const msg = w.prompt || (w.ending ? 'Home sweet home!' : 'Hold to slow down  ·  swipe back to tug');
    const strong = !!w.prompt;
    ctx.font = font(strong ? 22 : 18); const tw = ctx.measureText(msg).width + 40;
    const py = Math.min(H - 60, L.curb + 90);
    ctx.save(); if (strong) { const pulse = 1 + Math.sin(w.t * 6) * 0.03; ctx.translate(W / 2, py); ctx.scale(pulse, pulse); ctx.translate(-W / 2, -py); }
    panel(ctx, W / 2 - tw / 2, py - 24, tw, 48, { fill: strong ? PAL.butter : 'rgba(255,246,234,0.85)', r: 24, shadow: strong, border: strong ? PAL.cocoa : null });
    text(ctx, msg, W / 2, py + 1, { size: strong ? 22 : 18, color: PAL.ink });
    ctx.restore();
  }
}

function confirmEnd() {
  if (S.mode !== 'walk' || ui.dialogStack.length) return;
  ui.dialog({ title: 'Head home early?', body: `${S.w.dog.name} will be a little disappointed, but you keep everything found so far.`, h: 300,
    buttons: [{ label: 'Keep walking' }, { id: 'home', label: 'Head home', onTap: () => finishWalk(true) }] });
}

// ===================================================================== SUMMARY
function drawSummary(ctx) {
  const s = S.sum; s.t += 1 / 60;
  const tod = timeOfDay(game.now());
  const L = drawStreetBack(ctx, s.street, s.street.total - HAND_X - 190, game.time, tod, H);
  drawDog(ctx, s.dog, { x: W / 2 + 140, y: L.ground, scale: DOG_SCALE, facing: -1, pose: 'sit', t: game.time, expression: 'blissful', tailWag: 1, now: game.now() });
  drawStreetFront(ctx, s.street, s.street.total - HAND_X - 190, game.time, tod, H);
  ctx.fillStyle = 'rgba(59,42,34,0.35)'; ctx.fillRect(0, 0, W, H);
  const k = Math.min(1, s.t * 3), ease = 1 - Math.pow(1 - k, 3);
  const nRows = 1 + (s.places.length ? 1 : 0) + (s.scooped || s.missed ? 1 : 0) + (s.heel || s.dragged ? 1 : 0), nD = 4 + (s.d.clean < -4 ? 1 : 0);
  const cw = 480, ch = Math.min(H - 70, 236 + 44 + nRows * 34 + 6 + nD * 32 + 50 + 100), cx = (W - cw) / 2, cy = (H - ch) / 2 + (1 - ease) * 80;
  ctx.save(); ctx.globalAlpha = ease;
  panel(ctx, cx, cy, cw, ch, { fill: PAL.cream, r: 28 });
  // ribbon header
  ctx.fillStyle = PAL.coral; roundRect(ctx, cx + 40, cy - 22, cw - 80, 58, 18); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.stroke();
  text(ctx, s.early ? 'Home a bit early' : 'Back home!', W / 2, cy + 8, { size: 30, color: '#fff' });
  // dog portrait
  ctx.fillStyle = '#fde9cf'; ctx.beginPath(); ctx.arc(cx + 104, cy + 140, 78, 0, 7); ctx.fill();
  drawDog(ctx, s.dog, { x: cx + 100, y: cy + 206, scale: 1.0, facing: 1, pose: 'sit', t: game.time, expression: 'blissful', tailWag: 1, now: game.now() });
  for (let i = 0; i < 3; i++) icon(ctx, 'heart', cx + 168 + i * 4, cy + 120 - i * 26 + Math.sin(game.time * 3 + i) * 5, 16 + i * 3);
  text(ctx, s.dog.name, cx + 290, cy + 70, { size: 28, color: PAL.terracotta });
  text(ctx, `walked ${fmtDist(s.dist)}`, cx + 290, cy + 104, { size: 22, color: PAL.ink });
  text(ctx, `Walk #${s.dog.stats.walks}`, cx + 290, cy + 134, { size: 17, color: PAL.cocoa, weight: 700 });
  // paw points
  panel(ctx, cx + 200, cy + 154, 180, 48, { fill: PAL.butter, r: 24, shadow: false });
  icon(ctx, 'paw', cx + 224, cy + 178, 22); text(ctx, `+${s.pp} Paw Points`, cx + 304, cy + 179, { size: 19, maxWidth: 140 });

  let y = cy + 236;
  const row = (label, val, col) => { text(ctx, label, cx + 34, y, { size: 19, align: 'left', color: PAL.cocoa }); text(ctx, val, cx + cw - 34, y, { size: 18, align: 'right', color: col || PAL.ink, maxWidth: cw - 210 }); y += 34; };
  // finds
  text(ctx, 'Finds', cx + 34, y, { size: 19, align: 'left', color: PAL.cocoa });
  if (s.finds.length) {
    const counts = {}; for (const f of s.finds) counts[f] = (counts[f] || 0) + 1;
    let fx = cx + 120;
    for (const [id, n] of Object.entries(counts)) { if (fx > cx + cw - 60) break; drawItemArt(ctx, id, fx + 16, y + 2, 0.95); if (n > 1) text(ctx, 'x' + n, fx + 40, y + 12, { size: 15 }); fx += 64; }
  } else text(ctx, 'none today', cx + cw - 34, y, { size: 19, align: 'right', color: '#9a8a80' });
  y += 44;
  row('Friends met', s.friends.length ? s.friends.join(', ') : 'nobody out today');
  if (s.places.length) row('Visited', s.places.slice(0, 3).join(', ') + (s.places.length > 3 ? '…' : ''));
  if (s.scooped || s.missed) row('Good citizen', s.missed ? `${s.scooped} scooped, ${s.missed} missed` : `${s.scooped} scooped!`, s.missed ? PAL.terracotta : '#3c7a46');
  if (s.heel || s.dragged) row('Leash manners', [s.heel ? `${s.heel} good heel${s.heel === 1 ? '' : 's'}` : '', s.dragged ? `pulled ahead ${s.dragged}x` : ''].filter(Boolean).join(', '), s.dragged > s.heel ? PAL.terracotta : '#3c7a46');
  y += 6;
  // need deltas as bars
  const deltas = [['Bond', 'heart', s.d.bond, PAL.coral], ['Fun', 'star', s.d.fun, PAL.butter], ['Energy', 'bolt', s.d.energy, '#f2c14e'], ['Thirst', 'drop', s.d.thirst, '#6cb7e6']];
  if (s.d.clean < -4) deltas.push(['Clean', 'sparkle', s.d.clean, PAL.sky]);
  for (const [lab, ic, v, col] of deltas) {
    icon(ctx, ic, cx + 46, y, 22, col);
    text(ctx, lab, cx + 66, y, { size: 18, align: 'left', color: PAL.cocoa });
    const bx = cx + 170, bw = 200, mid = bx + bw / 2;
    ctx.fillStyle = 'rgba(90,61,49,0.12)'; roundRect(ctx, bx, y - 7, bw, 14, 7); ctx.fill();
    const len = clamp(Math.abs(v) / 40, 0, 1) * bw / 2 * ease;
    ctx.fillStyle = v >= 0 ? '#7fc28a' : PAL.coral; if (v >= 0) ctx.fillRect(mid, y - 7, len, 14); else ctx.fillRect(mid - len, y - 7, len, 14);
    ctx.fillStyle = PAL.cocoa; ctx.fillRect(mid - 1, y - 10, 2, 20);
    const r = Math.round(v);
    text(ctx, (r > 0 ? '+' : '') + r, cx + cw - 34, y, { size: 19, align: 'right', color: v >= 0 ? '#3c7a46' : PAL.terracotta });
    y += 32;
  }
  wrapText(ctx, `${s.dog.name} needs about ${Math.round(s.restMin)} minutes of rest before the next walk.`, cx + 34, y + 2, cw - 68, { size: 16, color: PAL.cocoa, weight: 700 });
  ctx.restore();
  ui.button(ctx, { id: 'walk_done', x: cx + 40, y: cy + ch - 86, w: cw - 80, h: 66, label: 'Lovely!', icon: 'paw', onTap: () => { S.mode = 'map'; S.sum = null; const fresh = game.state.dogs.find(d => !restLeft(d) && d.needs.energy >= 15); if (fresh) S.dogId = fresh.id; } });
}

// ===================================================================== MAP drawing
function drawDogChips(ctx) {
  const dogs = game.state.dogs;
  S.chips = [];
  if (!dogs.length) return;
  const n = Math.min(dogs.length, 4), gap = 10, cw = (W - 24 - gap * (n - 1)) / n, y = 70, h = 94;
  dogs.slice(0, 4).forEach((d, i) => {
    const x = 12 + i * (cw + gap), sel = d.id === selDog().id, rest = restLeft(d), P = params(d);
    panel(ctx, x, y, cw, h, { fill: sel ? '#fff3c4' : PAL.cream, r: 20, border: sel ? PAL.terracotta : PAL.cocoa });
    if (sel) { ctx.lineWidth = 2; ctx.strokeStyle = PAL.terracotta; roundRect(ctx, x + 4, y + 4, cw - 8, h - 8, 16); ctx.stroke(); }
    ctx.save(); roundRect(ctx, x + 3, y + 3, cw - 6, h - 6, 18); ctx.clip();
    drawDog(ctx, d, { x: x + 44, y: y + h - 14, scale: 0.36, facing: 1, pose: rest ? 'sleep' : 'sit', t: S.t + i, expression: rest ? 'sleepy' : 'happy', tailWag: sel ? 1 : 0.4, now: game.now() });
    ctx.restore();
    text(ctx, d.name, x + 86, y + 22, { size: 19, align: 'left', maxWidth: cw - 92 });
    text(ctx, stageOf(d, game.now()).label, x + 86, y + 44, { size: 14, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: cw - 92 });
    if (rest) {
      ctx.fillStyle = PAL.lilac; roundRect(ctx, x + 84, y + 58, cw - 92, 24, 12); ctx.fill();
      text(ctx, 'zZ ' + fmtTime(rest), x + 84 + (cw - 92) / 2, y + 71, { size: 14, color: PAL.ink });
    } else {
      const e = d.needs.energy;
      icon(ctx, 'bolt', x + 94, y + 70, 16);
      ctx.fillStyle = 'rgba(90,61,49,0.18)'; roundRect(ctx, x + 104, y + 64, cw - 116, 12, 6); ctx.fill();
      ctx.fillStyle = e < 25 ? PAL.coral : '#f2c14e'; roundRect(ctx, x + 104, y + 64, Math.max(8, (cw - 116) * e / 100), 12, 6); ctx.fill();
    }
    S.chips.push({ x, y, w: cw, h, id: d.id });
  });
}

function drawMapScene(ctx) {
  const st = game.state;
  ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, W, H);
  // header
  text(ctx, 'Walkies!', 24, 36, { size: 32, align: 'left', color: PAL.terracotta });
  text(ctx, `a map of ${town.TOWN_NAME}`, 172, 40, { size: 17, align: 'left', color: PAL.cocoa, weight: 700 });
  panel(ctx, W - 132, 16, 118, 42, { fill: PAL.butter, r: 21, shadow: false });
  icon(ctx, 'paw', W - 110, 37, 20); text(ctx, String(st.pawPoints || 0), W - 64, 38, { size: 20 });
  if (!st.dogs.length) {
    panel(ctx, 40, 260, W - 80, 200);
    wrapText(ctx, 'No dogs to walk yet. Visit the Foster Centre to welcome your first pup!', 70, 300, W - 140, { size: 22, align: 'left' });
    drawNav(ctx, 'walk'); return;
  }
  drawDogChips(ctx);

  // map sheet
  const R = mapRect();
  ctx.save();
  ctx.fillStyle = PAL.shadow; roundRect(ctx, R.x - 4, R.y + 4, R.w + 8, R.h + 8, 14); ctx.fill();
  ctx.translate(R.x, R.y); ctx.scale(R.s, R.s);
  ctx.save(); roundRect(ctx, 0, 0, town.MAP_W, town.MAP_H, 12); ctx.clip();
  const spots = todaySpots(), used = new Set(st.walk.used);
  town.drawTownMap(ctx, { t: S.t, route: S.route, spots, usedSpots: used, highlightEdges: routeEdges(), routeColor: routeComplete() ? '#e0573c' : PAL.coral });
  // pencil line from the route end to the finger while drawing
  if (S.drawing && S.trace.length && S.route.length) {
    const last = town.NODES[S.route[S.route.length - 1]], f = S.trace[S.trace.length - 1];
    ctx.strokeStyle = 'rgba(90,61,49,0.45)'; ctx.lineWidth = 3; ctx.setLineDash([3, 6]); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(f.x, f.y); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(239,138,106,0.35)'; ctx.beginPath(); ctx.arc(f.x, f.y, 16, 0, 7); ctx.fill();
  }
  // walker marker at the end of the route
  const endN = town.NODES[S.route.length ? S.route[S.route.length - 1] : town.HOME];
  ctx.save(); ctx.translate(endN.x, endN.y - 4 + Math.sin(S.t * 5) * 2);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, -16, 13, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(0, 2); ctx.lineTo(6, -6); ctx.fill(); icon(ctx, 'paw', 0, -16, 16, PAL.terracotta);
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3 / R.s; roundRect(ctx, 0, 0, town.MAP_W, town.MAP_H, 12); ctx.stroke();
  ctx.restore();

  // hint bubble when empty
  if (S.route.length < 2) {
    const hn = town.NODES[town.HOME], hx = R.x + hn.x * R.s, hy = R.y + hn.y * R.s;
    bubble(ctx, 'Start at Home and trace the streets with your finger. Come back home to finish!', W / 2, hy - 64, 380, hx);
    const fp = (S.t * 0.6) % 1, fx = hx + Math.sin(fp * Math.PI * 2) * 40, fy = hy - fp * 70;
    ctx.save(); ctx.globalAlpha = 0.85; ctx.fillStyle = '#f2c9a6'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(fx + 6, fy + 18, 12, 18, -0.3, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(fx, fy, 6, 12, -0.2, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
  }

  // bottom panel
  const dog = selDog(), y0 = H - NAV_H - 124;
  panel(ctx, 12, y0, W - 24, 116, { fill: PAL.cream, r: 22 });
  const rest = restLeft(dog), f = forecast(dog), done = routeComplete();
  if (S.route.length > 1) {
    text(ctx, fmtDist(f.m), 30, y0 + 26, { size: 24, align: 'left', color: done ? PAL.terracotta : PAL.ink });
    const onRoute = spots.filter(s => !s.hidden && !used.has(s.id) && routeEdges().has(town.edgeKey(s.a, s.b))).length;
    text(ctx, `${onRoute} ? spot${onRoute === 1 ? '' : 's'}${done ? '' : ' · finish at Home'}`, 130, y0 + 27, { size: 16, align: 'left', color: PAL.cocoa, weight: 700 });
    // energy forecast
    const bx = 30, bw = 200, by = y0 + 50;
    icon(ctx, 'bolt', bx + 8, by + 7, 18);
    ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, bx + 22, by, bw, 14, 7); ctx.fill();
    ctx.fillStyle = '#f2c14e'; roundRect(ctx, bx + 22, by, Math.max(10, bw * dog.needs.energy / 100), 14, 7); ctx.fill();
    ctx.fillStyle = f.after < 15 ? PAL.coral : '#e6a93a'; ctx.fillRect(bx + 22 + bw * f.after / 100, by, bw * (dog.needs.energy - f.after) / 100, 14);
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.6; roundRect(ctx, bx + 22, by, bw, 14, 7); ctx.stroke();
    text(ctx, f.over ? `Long for a ${stageId(dog)}! (${fmtDist(f.P.range)} is comfy)` : `${dog.name} will use ${Math.round(f.cost)} energy`, 30, y0 + 86, { size: 15, align: 'left', color: f.over ? PAL.terracotta : PAL.cocoa, weight: 700, maxWidth: 230 });
  } else {
    text(ctx, `${dog.name} · ${STAGE[stageId(dog)] ? STAGE[stageId(dog)].label : ''}`, 30, y0 + 30, { size: 20, align: 'left', maxWidth: 222 });
    text(ctx, `Comfy walk: up to ${fmtDist(params(dog).range)}`, 30, y0 + 58, { size: 16, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: 222 });
    text(ctx, 'Longer = more finds, more tired paws', 30, y0 + 84, { size: 15, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: 222 });
  }
  ui.button(ctx, { id: 'walk_clear', x: 262, y: y0 + 14, w: 116, h: 40, label: S.route.length > 1 ? 'Clear' : 'Surprise', size: 18, style: 'secondary',
    onTap: () => {
      if (S.route.length > 1) { S.route = []; S.warned = false; return; }
      S.route = town.suggestRoute(params(dog).range * 0.75 / town.M_PER_UNIT, 'sug' + Math.floor(game.now() / 1000));
      audio.play('success');
    } });
  const sleepy = dog.needs.energy < 15;
  const label = rest ? `Resting ${fmtTime(rest)}` : sleepy ? 'Too sleepy' : "Let's go!";
  ui.button(ctx, { id: 'walk_go', x: 262, y: y0 + 60, w: W - 286, h: 48, label, icon: rest || sleepy ? undefined : 'paw', disabled: !done || !!rest || sleepy, size: rest ? 17 : 22, onTap: startWalk });
  ui.button(ctx, { id: 'walk_undo', x: 390, y: y0 + 14, w: W - 414, h: 40, label: 'Undo', size: 18, style: 'secondary', disabled: S.route.length < 2, onTap: () => { S.route.pop(); if (S.route.length === 1) S.route = []; } });

  // map sparkle fx
  for (const p of S.fx) { ctx.save(); ctx.globalAlpha = Math.max(0, p.life / p.max); icon(ctx, p.kind === 'sparkle' ? 'sparkle' : 'heart', p.x, p.y, 18, PAL.butter); ctx.restore(); }
  drawNav(ctx, 'walk');
}

// ===================================================================== scene
export const walk = {
  _s: S,
  enter(params = {}) {
    ensureWalkState(game.state);
    S.mode = 'map'; S.route = []; S.trace = []; S.drawing = false; S.fx = []; S.w = null; S.sum = null; S.warned = false;
    const a = activeDog(game.state); S.dogId = params.dogId || (a && a.id) || null;
    if (params.route) S.route = params.route.slice();
  },
  exit() { S.drawing = false; },
  update(dt) {
    S.t += dt;
    for (const p of S.fx) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; }
    S.fx = S.fx.filter(p => p.life > 0);
    if (S.mode === 'walk' && S.w && !ui.dialogStack.length) walkUpdate(dt);
  },
  draw(ctx) {
    if (S.mode === 'walk' && S.w) drawWalk(ctx);
    else if (S.mode === 'summary' && S.sum) drawSummary(ctx);
    else drawMapScene(ctx);
  },
  onDown(p) {
    if (S.mode === 'map') {
      for (const c of S.chips || []) if (p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h) {
        if (S.dogId !== c.id) { S.dogId = c.id; audio.play('yip'); }
        return;
      }
      const R = mapRect();
      if (p.x < R.x || p.x > R.x + R.w || p.y < R.y || p.y > R.y + R.h || !game.state.dogs.length) return;
      const mp = toMap(p, R), nh = town.NODES[town.HOME];
      if (!S.route.length || (routeComplete() && Math.hypot(mp.x - nh.x, mp.y - nh.y) < 30)) S.route = [town.HOME];
      S.drawing = true; S.trace = []; S.warned = false;
      mapPoint(p);
      return;
    }
    if (S.mode !== 'walk' || !S.w) return;
    const w = S.w, L = layout(H), cx = camX(w);
    // tap targets: items, poop, park field
    for (const it of w.items) if (!it.got && !it.gift && Math.hypot(p.x - (it.x - cx), p.y - (it.y - 14)) < 60) { collectItem(w, it, false); return; }
    for (const pp of w.poops) if (!pp.got && !pp.miss && Math.hypot(p.x - (pp.x - cx), p.y - (L.ground - 8)) < 70) {
      pp.got = true; pp.gotT = 0; w.res.scooped++; w.res.pp += 3; w.prompt = null; audio.play('success');
      burst(w.parts, pp.x, L.ground - 10, 8, 'sparkle', true); ui.toast('Good citizen! +3', { icon: 'star' }); return;
    }
    if (w.active && EV[w.active.type].onTap && EV[w.active.type].onTap(w, w.active, p)) return;
    w.hold = true; w.holdT = 0; w.downP = { x: p.x, y: p.y }; w.tugged = false; w.interacted = true;
  },
  onMove(p) {
    if (S.mode === 'map' && S.drawing) { mapPoint(p); return; }
    if (S.mode === 'walk' && S.w && S.w.downP && !S.w.tugged && p.x - S.w.downP.x < -42) { S.w.tugged = true; tug(S.w); }
  },
  onUp(p) {
    if (S.mode === 'map') { S.drawing = false; S.trace = []; if (routeComplete()) ui.toast('Route ready!', { icon: 'paw' }); return; }
    if (S.w) { S.w.hold = false; S.w.downP = null; }
  },
  onBack() {
    if (S.mode === 'walk') { confirmEnd(); return true; }
    if (S.mode === 'summary') { S.mode = 'map'; S.sum = null; return true; }
    return false;
  },
};
