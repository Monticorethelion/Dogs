// Scene: walk. Step 1: draw a loop on the hand-drawn map of Bramblewick. Step 2: the walk itself, a
// parallax street scene with the dog on a leash, events along the route, and a summary card at the end.
import { game } from '../game.js';
import { ui, PAL, text, panel, roundRect, wrapText, icon, font } from '../ui.js';
import { drawNav, NAV_H } from '../nav.js';
import { W, H } from '../config.js';
import { stageOf, activeDog, clamp, addItem } from '../state.js';
import { drawDog, dogBounds, dogAnchors } from '../dog/render.js';
import { proportions } from '../dog/proportions.js';
import { audio } from '../audio.js';
import { ITEMS } from '../data/items.js';
import * as town from '../walk/town.js';
import { drawSpotIcon } from '../walk/town.js';
import { drawStreetBack, drawStreetFront, layout, timeOfDay, drawBench, setViewWidth } from '../walk/street.js';
import { drawKeeper } from '../shop/street.js';
import { buildTrack, PX_PER_UNIT } from '../walk/events.js';
import { drawPerson, neighbourDog, drawItemArt, NEIGHBOURS, drawSeatedOwner, BAKER, drawCritter, drawWall } from '../walk/people.js';

// Per growth stage: comfortable range (m), walking speed (px/s), energy per 100 m, rest minutes after a walk.
// (a full comfy walk costs an adult ~30 energy and ~30 thirst: 2.4 km)
const STAGE = {
  puppy: { range: 950, speed: 96, cost: 2.5, rest: 40, label: 'Little legs' },
  young: { range: 1600, speed: 106, cost: 1.75, rest: 30, label: 'Bouncy' },
  adult: { range: 2400, speed: 114, cost: 1.25, rest: 30, label: 'Long strider' },
  senior: { range: 1100, speed: 82, cost: 1.9, rest: 40, label: 'Gentle pace' },
};
const THIRST_PER_100M = 1.25;
const HAND_X = 58, DOG_SCALE = 1.45, DOG_MAX_W = 310, NPC_SCALE = 1.2, LEASH_LEN = 300, LEAD0 = 190;
const SNIFF_FINDS = ['bottle_cap', 'button', 'pretty_rock', 'marble', 'acorn', 'feather'];
const BUFFER_S = 0.5;       // a swipe made just before an event starts still counts
const HURRY_S = 2.6, MAX_FORKS = 2, FORK_MIN_T = 8.5;
const SHORT = { bakery: 'Bakery', pond: 'Pond', park: 'Park', cafe: 'Café', shop: 'Market Lane', foster: 'Foster Centre', hill: 'Lookout Hill', beach: 'Beach', garden: 'Daisy Row', home: 'Home' };

const S = { mode: 'map', route: [], trace: [], drawing: false, dogId: null, fx: [], t: 0, w: null, sum: null, warned: false, note: null };
// one-line note on the map (replaces stacking toasts that covered the dog cards)
function note(msg) { S.note = { msg, t: 0 }; }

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
const CHIP_Y = 84; // dog cards sit under the shared header
function mapRect() {
  const top = CHIP_Y + 94 + 12, bottom = H - NAV_H - 132, avail = bottom - top;
  const s = Math.min((W - 20) / town.MAP_W, avail / town.MAP_H), w = town.MAP_W * s, h = town.MAP_H * s;
  return { x: (W - w) / 2, y: top + (avail - h) / 2, s, w, h };
}
const toMap = (p, R = mapRect()) => ({ x: (p.x - R.x) / R.s, y: (p.y - R.y) / R.s });
const routeComplete = () => S.route.length > 2 && S.route[S.route.length - 1] === town.HOME;
function routeEdges() { const s = new Set(); for (let i = 1; i < S.route.length; i++) s.add(town.edgeKey(S.route[i - 1], S.route[i])); return s; }
function todaySpots() { return town.dailySpots(town.dayKey(game.now())); }
function routeSpots() { const used = new Set(game.state.walk.used), edges = routeEdges(); return todaySpots().filter(s => !s.hidden && !used.has(s.id) && edges.has(town.edgeKey(s.a, s.b))).length; }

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
    if (!S.warned) { note('That is far enough for one walk!'); S.warned = true; }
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
  const seed = 'walk:' + game.now() + ':' + Math.random();
  const track = buildTrack(S.route, todaySpots(), new Set(wk.used), st, seed);
  game.state.activeDogId = dog.id;
  // gait: how far a paw travels per second of animation time, so legs match the ground speed (no foot sliding)
  // 1.5x the old size, but big adults are capped so they still fit the street
  const bw1 = dogBounds(dog, { x: 0, y: 0, scale: 1, pose: 'stand', now: game.now() }).w, dscale = Math.min(DOG_SCALE, DOG_MAX_W / Math.max(1, bw1));
  const PP = proportions(dog, game.now()), K = dscale * PP.k * 0.92, sl = 1 - 0.22 * (PP.sen || 0);
  const footWalk = (PP.legLen * 0.6 + 4) * PP.walkHz * sl / 0.62 * K, footRun = (PP.legLen * 1.05 + 8) * PP.walkHz * 1.55 * sl / 0.38 * K;
  S.mode = 'walk';
  S.w = {
    dog, P, stage: st, seed, track, street: track.street, events: track.events, evI: 0, active: null,
    route: S.route.slice(), routeM: town.routeMetres(S.route), mm: miniMapPath(S.route, track.nodeX),
    scale: dscale, footWalk, footRun, gaitT: 0, lane: 0, laneT: 0, laneStart: 0, prog: 0, trophies: [], chipBump: 0, yank: 0, finger: null,
    ox: 0, lead: 170, leadT: LEAD0, speed: 0, facing: 1, yOff: 0, hop: 0,
    hold: false, holdT: 0, downP: null, tugged: false, tug: 0, tugTimes: [], interacted: false,
    t: 0, step: 0, pose: 'walk', expr: 'happy', look: null, wag: 0.7,
    dirt: clamp(1 - dog.needs.clean / 100, 0, 1) * 0.6,
    parts: [], poops: [], items: [], walkers: [], critters: [],
    res: { finds: [], friends: [], places: [], nose: 0, bond: 0, fun: 0, energy: 0, thirst: 0, clean: 0, pp: 0, scooped: 0, missed: 0, heel: 0, dragged: 0, splashes: 0, lost: 0, tags: 0, sniffs: 0, eaten: 0 },
    shake: 0, prompt: null, banner: null, ending: 0, offLeash: false, startedAt: game.now(), visited: new Set(),
    hurry: 0, hurried: false, stopT: 0, tugBuf: -9, forks: 0, forkX: 0, squat: 0, snout: 120, dogOpts: null, shopAfter: false,
    // the physical leash: how hard the dog pulls (pullW), how taut the leash is (tens), where your hand has
    // been dragged to (hand, px forward of its rest spot), the dog's lean, the leash's swinging sag
    pullW: 0, tens: 0, hand: 0, lean: 0, sag: 30, sagV: 0, leashK: 240, whiffT: 6 + Math.random() * 4, whiff: 0,
    zoom: 1, flop: null, flopCD: 10, pantT: 0, thirstSaid: false, tiredSaid: false,
  };
  audio.play('bark');
  audio.music && audio.music('walk');
}

// A walk makes thirst worse: say so before setting off with a hungry or parched dog.
function tryStartWalk() {
  const dog = selDog(); if (!dog || !routeComplete()) return;
  const n = dog.needs, parched = n.thirst < 15, starving = n.hunger < 15;
  if (!parched && !starving) { startWalk(); return; }
  const what = parched && starving ? 'hungry and very thirsty' : parched ? 'very thirsty' : 'very hungry';
  ui.dialog({ title: `${dog.name} is ${what}!`, body: `Walks use up water and energy. ${parched ? 'A drink' : 'A meal'} at home first would make this walk much happier.`, h: 320,
    buttons: [{ id: 'walk_care', label: parched ? 'Give water first' : 'Feed first', onTap: () => game.go('home') }, { id: 'walk_anyway', label: 'Walk anyway', style: 'secondary', onTap: () => startWalk() }] });
}

// ===================================================================== WALK (step 2)
const dogX = (w) => w.ox + w.lead;
const camX = (w) => w.ox - HAND_X;
const dogY = (w, L) => L.ground + w.lane * L.lane + w.yOff;
const nameOf = (w) => w.dog.name;
function curNeeds(w) {
  const n = w.dog.needs, r = w.res;
  return { energy: clamp(n.energy + r.energy), fun: clamp(n.fun + r.fun), thirst: clamp(n.thirst + r.thirst), clean: clamp(n.clean + r.clean), bond: clamp(w.dog.bond + r.bond) };
}
// Floating words queue up: at most one new one every 0.4 s, never the same words twice at once, and the
// ones on screen stack (drawFloaters) so they never print over each other.
function floater(w, msg, x, y, color = PAL.ink) {
  const live = w.parts.filter(p => p.kind === 'text');
  if (live.some(p => p.msg === msg && p.life > 0.6)) return;
  const lastAt = Math.max(w.t - 1, ...live.map(p => p.at));
  const at = Math.max(w.t, lastAt + 0.4);
  w.parts.push({ kind: 'text', msg, x, y, vx: 0, vy: -26, life: 1.9, max: 1.9, color, world: true, at, delay: at - w.t });
}
function drawFloaters(ctx, w, cx) {
  // newest at the bottom, older ones pushed up above it; the stack never climbs under the HUD
  const live = w.parts.filter(p => p.kind === 'text' && !(p.delay > 0)).sort((a, b) => b.at - a.at).slice(0, 4);
  ctx.font = font(22);
  const boxes = [];
  for (const p of live) {
    const hw = ctx.measureText(p.msg).width / 2 + 12, Z = w.zoomT || { z: 1, ax: 0, ay: 0 };
    const x = clamp(Z.ax + ((p.world ? p.x - cx : p.x) - Z.ax) * Z.z, hw, W - hw);
    let y = Z.ay + (p.y - Z.ay) * Z.z;
    for (const b of boxes) if (Math.abs(b.x - x) < b.hw + hw - 10 && y > b.y - 30) y = b.y - 30;
    boxes.push({ x, y, hw, p });
  }
  const top = boxes.length ? Math.min(...boxes.map(b => b.y)) : 0, shift = Math.max(0, 182 - top);
  for (const b of boxes.reverse()) {
    const p = b.p, a = Math.max(0, Math.min(1, p.life / p.max * 1.6, (p.max - p.life) * 8));
    ctx.save(); ctx.globalAlpha = a;
    const ty = b.y + shift; p.sy = p.sy == null ? ty : p.sy + (ty - p.sy) * 0.3;
    text(ctx, p.msg, b.x, p.sy, { size: 22, color: p.color, stroke: { color: '#fff', width: 6 } });
    ctx.restore();
  }
}
function burst(list, x, y, n, kind, world) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 160;
    list.push({ kind, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80, life: 0.8 + Math.random() * 0.6, max: 1.4, rot: Math.random() * 6, world });
  }
}
function hearts(w, n = 3) { const L = layout(H); for (let i = 0; i < n; i++) w.parts.push({ kind: 'heart', x: dogX(w) + (Math.random() - 0.3) * 60, y: dogY(w, L) - 170, vx: (Math.random() - 0.5) * 40, vy: -70 - Math.random() * 40, life: 1.4, max: 1.4, world: true }); }
const headY = (w) => dogY(w, layout(H)) - 210;

// Route polyline for the mini-map: map points with their distance (world px) along the walk.
function miniMapPath(route, nodeX) {
  const pts = [];
  for (let i = 1; i < route.length; i++) {
    for (let k = i === 1 ? 0 : 1; k <= 12; k++) {
      const p = town.edgePoint(route[i - 1], route[i], k / 12);
      pts.push({ x: p.x, y: p.y, d: nodeX[i - 1] + (nodeX[i] - nodeX[i - 1]) * k / 12 });
    }
  }
  return pts;
}
function mmAt(pts, d) {
  if (d <= pts[0].d) return pts[0];
  for (let i = 1; i < pts.length; i++) if (pts[i].d >= d) { const a = pts[i - 1], b = pts[i], k = (d - a.d) / Math.max(1e-6, b.d - a.d); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; }
  return pts[pts.length - 1];
}

function tug(w) {
  w.tug = 1; w.lead = Math.max(110, w.lead - 46); w.interacted = true;
  audio.play('pop');
  const e = w.active;
  const now = w.t; w.tugTimes = w.tugTimes.filter(x => now - x < 5); w.tugTimes.push(now);
  if (e && EV[e.type].onTug && EV[e.type].onTug(w, e)) return;
  w.tugBuf = w.t; // nobody used it: an event starting in the next half second still gets it
  if (w.tugTimes.length >= 5) { w.res.bond -= 1; floater(w, 'Gentle with the leash!', dogX(w), headY(w), PAL.terracotta); w.tugTimes = []; }
  else { w.look = { x: HAND_X, y: layout(H).ground - 180 }; w.lookT = 0.8; }
}
// world x of the dog's nose (measured from the drawn dog every frame)
const snoutX = (w) => dogX(w) + w.snout;
const hintOf = (w, e) => { const h = e && EV[e.type].hint; return typeof h === 'function' ? h(w, e) : (h || null); };
// swipe → : hurry along for a few seconds (a little more tiring)
function hurry(w) {
  w.interacted = true;
  if (w.offLeash || w.ending) return;
  const blocked = w.active && w.active.block;
  if (blocked) { floater(w, 'Not now, busy!', dogX(w), headY(w), PAL.cocoa); return; }
  w.hurry = HURRY_S; audio.play('whistle'); w.yOff = -10;
  floater(w, 'Hurry up!', dogX(w) + 60, headY(w), PAL.terracotta);
}
// an item pops out of the ground (dig, sniff) beside the snout and waits to be tapped
function popItem(w, e, id) {
  const L = layout(H);
  e.obj = { id, x: snoutX(w) + 34, y: L.ground - 8, vx: 60, vy: -340, landed: false, t: 0, ev: e, born: w.t };
  w.items.push(e.obj); audio.play('pop');
  for (let i = 0; i < 8; i++) w.parts.push({ kind: 'dirt', x: e.obj.x, y: L.ground, vx: (Math.random() - 0.5) * 220, vy: -120 - Math.random() * 160, life: 0.7, max: 0.7, world: true });
}

// ---------- events ----------
// hint: which control the event wants ('hold' | 'tug' | 'steer' | 'tap'); meter(w,e) -> {label, v 0..1, col}
const EV = {
  sniff: {
    pre: 0, hint: (w, e) => (e.phase === 'pop' ? 'tap' : 'hold'),
    start(w, e) { e.meter = 0; e.idle = 0; w.prompt = `${nameOf(w)} smells something! HOLD to let them sniff`; audio.play('sniff'); },
    meter: (w, e) => (e.phase === 'pop' ? { label: 'Grab it!', v: 1 - (w.t - e.obj.born) / 3.6, col: PAL.lilac } : { label: 'Sniffing', v: e.meter, col: '#8cc77a' }),
    update(w, e, dt) {
      e.block = true; const L = layout(H);
      if (e.phase === 'pop') { // the sniff turned up something: same rules as a find
        w.pose = 'sit'; w.expr = 'excited'; w.look = { x: e.obj.x - camX(w), y: e.obj.y };
        if (e.obj.got) return true;
        if (w.t - e.obj.born > 3.6) { loseItem(w, e.obj); return true; }
        return;
      }
      w.pose = 'stand'; w.expr = 'curious'; w.look = { x: dogX(w) - camX(w) + 110, y: L.ground + 40 };
      if (w.hold) {
        e.meter = Math.min(1, e.meter + dt / 2.2); w.wag = 1;
        if (Math.floor(e.t * 1.4) !== Math.floor((e.t - dt) * 1.4)) floater(w, 'sniff', dogX(w) + 60 + Math.random() * 80, dogY(w, L) - 60, PAL.cocoa);
      } else { e.idle += dt; w.wag = 0.3; }
      if (e.meter >= 1) {
        w.res.fun += 5; w.res.bond += 0.5; w.res.sniffs++; audio.play('success');
        floater(w, 'Best smell ever! +Fun', dogX(w), headY(w), '#3c7a46'); hearts(w, 1);
        if (Math.random() < 0.45) { const pool = SNIFF_FINDS.filter(id => ITEMS[id]); if (pool.length) { e.phase = 'pop'; popItem(w, e, pool[Math.floor(Math.random() * pool.length)]); w.prompt = 'The sniff found something! Tap it!'; return; } }
        return true;
      }
      if (e.idle > 4.2) { w.res.fun -= 1; floater(w, `${nameOf(w)} didn't get a proper sniff...`, dogX(w), headY(w), PAL.terracotta); audio.play('whine'); return true; }
    },
    onTug(w, e) { if (e.phase === 'pop') return false; e.finish = true; floater(w, "Let's go!", dogX(w), headY(w)); return true; },
  },
  pull: {
    pre: 0, hint: 'hold',
    start(w, e) {
      const L = layout(H);
      // the critter sits up in full view ahead of the dog, stares, then bolts
      w.critters.push({ kind: e.critter, sx: W - 46, y: L.base + 10, vx: 0, t: 0, life: 4.2, screen: true, taunt: 1.3 });
      w.prompt = `${e.critter === 'cat' ? 'A cat' : 'A squirrel'}! HOLD to brace, swipe ← to reel in`; audio.play('bark'); e.braced = 0; e.tension = 0;
    },
    meter: (w, e) => ({ label: e.braced > e.tension ? 'Bracing...' : 'Leash strain!', v: Math.max(e.tension, e.braced / 0.9), col: e.braced > e.tension ? '#8cc77a' : PAL.coral }),
    update(w, e, dt) {
      w.leadT = w.hold ? LEAD0 + 30 : e.t < 1.3 ? 250 : 330; w.expr = 'excited'; w.pose = 'run'; w.wag = 1; e.boost = w.hold ? 0.7 : 2.0;
      if (w.hold) { e.braced += dt; e.tension = Math.max(0, e.tension - dt); } else e.tension += dt / 2.4;
      w.yank = Math.max(w.yank, e.tension);
      if (e.braced > 0.9) {
        w.res.bond += 1; w.res.heel++; w.res.pp += 1; audio.play('success');
        floater(w, 'Good heel!', dogX(w), headY(w), '#3c7a46'); hearts(w, 2); return true;
      }
      if (e.tension >= 1) {
        w.res.bond -= 1; w.res.dragged++; w.shake = 0.6; audio.play('yip'); w.hand = 90; w.yank = 1;
        floater(w, `Whoa! ${nameOf(w)} is walking YOU!`, dogX(w) - 40, headY(w), PAL.terracotta); return true;
      }
    },
    onTug(w, e) { e.braced += 0.45; e.tension = Math.max(0, e.tension - 0.3); floater(w, 'Easy...', dogX(w), headY(w), PAL.cocoa); return true; },
  },
  gross: {
    pre: 170, hint: (w, e) => (e.phase === 'eat' || e.left ? null : 'tug'),
    start(w, e) { w.prompt = 'A dropped sandwich! Swipe ← to tug: "Leave it!"'; e.gap0 = Math.max(60, e.x - 75 - dogX(w)); },
    meter: (w, e) => ({ label: e.phase === 'eat' ? 'Chomp...' : 'Leave it!', v: e.phase === 'eat' ? 1 : 1 - clamp((e.x - 75 - dogX(w)) / e.gap0, 0, 1), col: PAL.coral }),
    update(w, e, dt) {
      if (e.phase === 'eat') {
        e.block = true; w.pose = 'eat'; w.expr = 'happy';
        if (e.t - e.at > 1.1) { w.res.fun += 2; w.res.clean -= 2; w.res.eaten++; floater(w, 'Chomp... tummy rumble!', dogX(w), headY(w), PAL.terracotta); e.eaten = true; return true; }
        return;
      }
      w.leadT = 280; w.expr = 'excited'; w.look = { x: e.x - camX(w), y: layout(H).ground };
      if (dogX(w) >= e.x - 75) { e.phase = 'eat'; e.at = e.t; w.prompt = null; audio.play('eat'); }
    },
    onTug(w, e) {
      if (e.phase === 'eat') return false;
      e.left = true; w.res.bond += 1; w.res.pp += 1; audio.play('success');
      floater(w, 'Leave it. Good dog!', dogX(w), headY(w), '#3c7a46'); hearts(w, 1); e.finish = true; return true;
    },
  },
  puddle: {
    pre: 420, hint: 'steer',
    start(w, e) { e.lane = e.lane ?? 0; w.prompt = 'Puddle! Drag up/down to steer around it'; },
    meter: (w, e) => ({ label: e.hit ? 'Splash!' : e.dodged ? 'Dodged!' : 'Puddle ahead', v: 1 - clamp((e.x - 30 - dogX(w)) / 420, 0, 1), col: '#7ab8e0' }),
    update(w, e, dt) {
      const dx = dogX(w) - e.x, L = layout(H);
      if (dx > -30 && !e.hit && !e.dodged) {
        w.prompt = null;
        if (Math.abs(w.lane - e.lane) < 0.75) {
          e.hit = true; w.res.clean -= 14; w.res.fun += 4; w.res.splashes++; w.dirt = Math.min(1, w.dirt + 0.35);
          audio.play('splash'); w.yOff = -24;
          for (let i = 0; i < 22; i++) w.parts.push({ kind: 'drop', x: e.x + (Math.random() - 0.5) * 70, y: L.ground + e.lane * L.lane + 4, vx: (Math.random() - 0.5) * 240, vy: -180 - Math.random() * 220, life: 0.9, max: 0.9, world: true });
          floater(w, 'Splish splash! Muddy paws...', dogX(w), headY(w), '#3d7fae');
        } else {
          e.dodged = true; w.res.bond += 0.5; w.res.pp += 1; audio.play('success');
          floater(w, 'Nice steering! Clean paws', dogX(w), headY(w), '#3c7a46');
        }
      }
      if (dx > 110) return true;
    },
  },
  find: {
    pre: 170, hint: (w, e) => (e.phase === 'wait' ? 'tap' : null),
    start(w, e) { audio.play('sparkle'); floater(w, '!', dogX(w) + 10, headY(w) + 20, PAL.terracotta); },
    meter: (w, e) => (e.phase === 'wait' ? { label: 'Grab it!', v: 1 - (w.t - e.obj.born) / 3.6, col: PAL.lilac } : e.phase === 'dig' ? { label: 'Digging...', v: (e.t - e.at) / 1.5, col: '#c79a6a' } : null),
    update(w, e, dt) {
      const L = layout(H);
      if (!e.phase) {
        w.leadT = 240; w.expr = 'curious'; w.look = { x: e.x - camX(w), y: L.ground + 10 };
        if (snoutX(w) >= e.x - 6) { e.phase = 'dig'; e.at = e.t; audio.play('dig'); }
        return;
      }
      e.block = true;
      if (e.phase === 'dig') {
        w.pose = 'dig'; w.expr = 'excited'; w.wag = 1;
        if (Math.random() < dt * 14) w.parts.push({ kind: 'dirt', x: snoutX(w) - 20, y: dogY(w, L), vx: -40 - Math.random() * 120, vy: -120 - Math.random() * 120, life: 0.7, max: 0.7, world: true });
        if (e.t - e.at > 1.5) { e.phase = 'wait'; e.at = e.t; popItem(w, e, e.item); w.prompt = 'Treasure! Tap it before it rolls away!'; }
      } else if (e.phase === 'wait') {
        w.pose = 'sit'; w.expr = 'excited'; w.look = { x: e.obj.x - camX(w), y: e.obj.y };
        if (e.obj.got) return true;
        if (w.t - e.obj.born > 3.6) { loseItem(w, e.obj); return true; }
      }
    },
  },
  gift: {
    pre: 0, hint: (w, e) => (e.obj && !e.obj.got ? 'tap' : null),
    start(w, e) { e.phase = 'wave'; audio.play('bark'); w.prompt = null; },
    meter: (w, e) => (e.obj && !e.obj.got ? { label: 'Catch!', v: 1 - (w.t - e.obj.born) / 3, col: PAL.butter } : null),
    update(w, e, dt) {
      e.block = true; w.pose = 'sit'; w.expr = 'excited'; w.wag = 1;
      const L = layout(H);
      if (e.phase === 'wave') { // the baker / shopkeeper leans out of the door and waves, then tosses
        w.look = { x: e.door - camX(w), y: L.base - 140 };
        if (e.t > 0.9) {
          e.phase = 'toss'; audio.play('coin');
          e.obj = { id: e.item, n: e.n || 1, x: e.door - 24, y: L.base - 120, vx: -70, vy: -330, landed: false, t: 0, gift: true, born: w.t };
          w.items.push(e.obj); w.prompt = 'Catch it! Tap the treat before the dog does!';
        }
        return;
      }
      if (e.phase === 'toss') {
        w.look = { x: e.obj.x - camX(w), y: e.obj.y };
        if (e.obj.got) { if (!e.gotAt) e.gotAt = e.t; if (e.t - e.gotAt > 0.6) { if (e.market) { e.phase = 'ask'; return; } return true; } return; }
        if (w.t - e.obj.born > 3) { e.obj.eaten = true; e.obj.got = true; e.obj.gotT = 1; w.res.fun += 2; w.res.eaten++; audio.play('eat'); floater(w, `${nameOf(w)} gobbled it first!`, dogX(w), headY(w), PAL.terracotta); w.prompt = null; if (e.market) e.phase = 'ask'; else return true; }
        return;
      }
      if (e.phase === 'ask') { w.pose = 'sit'; w.look = { x: e.door - camX(w), y: L.base - 140 }; e.askT = (e.askT || 0) + dt; if (e.askT > 10) return true; }
    },
  },
  poop: {
    pre: 0, hint: (w, e) => (e.poop && !e.poop.got && !e.poop.miss ? 'tap' : null),
    start(w, e) { audio.play('whine'); e.phase = 'circle'; w.prompt = null; floater(w, `${nameOf(w)} needs to go...`, dogX(w), headY(w), PAL.cocoa); },
    meter: (w, e) => (e.poop && !e.poop.got ? { label: 'Scoop it!', v: clamp(1 - (e.poop.x - camX(w)) / 260, 0, 1), col: '#9cc5a1' } : null),
    update(w, e, dt) {
      const L = layout(H);
      if (e.phase === 'circle') { // a little sniff-and-turn to find the right spot
        e.block = true; w.pose = 'stand'; w.expr = 'curious'; w.look = { x: dogX(w) - camX(w) + 60 + Math.sin(e.t * 5) * 70, y: L.ground + 20 };
        if (e.t > 1.1) { e.phase = 'squat'; e.at = e.t; }
        return;
      }
      if (e.phase === 'squat') { // squat: sit pose with the rump lifted off the ground, a little tremble
        e.block = true; w.pose = 'sit'; w.expr = 'neutral'; w.wag = 0.1; w.look = { x: dogX(w) - camX(w) + 140, y: L.ground - 80 };
        w.squat = Math.min(1, w.squat + dt * 5);
        if (e.t - e.at > 1.3 && !e.poop) {
          const a = w.dogOpts ? dogAnchors(w.dog, w.dogOpts) : null, tx = (a ? a.tail.x - 18 * w.scale : HAND_X + w.lead - 90) + camX(w);
          e.poop = { x: tx, y0: a ? a.tail.y + 10 : L.ground - 60, drop: 0, lane: w.lane, t: 0, got: false, miss: false }; w.poops.push(e.poop);
          audio.play('pop');
        }
        if (e.poop && e.poop.drop >= 1 && e.t - e.at > 2) { e.phase = 'after'; e.at = e.t; w.squat = 0; w.prompt = 'Tap the poop to scoop it up!'; floater(w, 'Phew!', dogX(w) + 40, headY(w), PAL.cocoa); }
        return;
      }
      // proud little stand, looking back at it; walk on after a moment (it is missed if it scrolls away)
      w.pose = 'stand'; w.expr = 'happy'; w.wag = 1; w.look = { x: e.poop.x - camX(w), y: L.ground };
      w.leadT = LEAD0 + 50; // a proud step forward, so you can see what was left behind
      e.block = !e.poop.got && e.t - e.at < 3.2;
      if (e.poop.got && e.poop.gotT > 1.0) return true;
      if (!e.poop.got && e.t - e.at > 3.2) return true;
    },
  },
  friend: {
    pre: 760,
    start(w, e) {
      const known = (game.state.walk.friends[e.npc.id] || 0) > 0;
      const nd = neighbourDog(e.npc, game.now()), now = game.now();
      const ob = dogBounds(w.dog, { x: 0, y: 0, scale: w.scale, now }), nb = dogBounds(nd, { x: 0, y: 0, scale: NPC_SCALE, now });
      e.meet = (ob.w + nb.w) * 0.36 + 16;
      e.walker = { npc: e.npc, dog: nd, x: dogX(w) + 860, off: nb.w * 0.5 + 64, walking: true, play: 0, leaving: false, known };
      w.walkers.push(e.walker); e.phase = 'approach';
    },
    update(w, e, dt) {
      const k = e.walker, L = layout(H);
      const npcDogX = k.x - k.off;
      w.laneT = 0;
      if (e.phase === 'approach') {
        const gap = npcDogX - dogX(w);
        k.walking = gap > e.meet; if (k.walking) k.x -= 62 * dt;
        if (gap < 380) { w.leadT = 150; w.look = { x: npcDogX - camX(w), y: L.ground - 50 }; w.expr = 'excited'; w.wag = 1; }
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
        if (e.t - e.at > 12) e.phase = 'bye';
      } else if (e.phase === 'play') {
        const pt = e.t - e.at; k.play = pt; w.prompt = `${nameOf(w)} and ${k.dog.name} are playing!`;
        w.pose = 'run'; w.expr = 'excited'; w.wag = 1;
        w.playOff = Math.sin(pt * 3.2) * 80; w.yOff = -Math.abs(Math.sin(pt * 6.4)) * 30;
        if (Math.random() < dt * 4) hearts(w, 1);
        if (pt > 3.8) { w.playOff = 0; w.yOff = 0; k.play = 0; w.prompt = null; w.res.fun += 10; w.res.bond += 2; w.res.pp += 2; e.phase = 'bye'; floater(w, 'Best friends!', dogX(w) + 40, headY(w), PAL.terracotta); }
      } else if (e.phase === 'bye') {
        if (!e.counted) countFriend(w, e);
        k.leaving = true; k.walking = true; k.wave = 1.2; return true;
      }
    },
  },
  park: {
    pre: 0, hint: 'tap',
    start(w, e) { e.phase = 'ask'; audio.play('bark'); },
    meter: (w, e) => (e.phase === 'free' ? { label: `Play time · ${e.tags || 0} tag${e.tags === 1 ? '' : 's'}`, v: 1 - (e.t - e.at) / 12, col: '#8cc77a' } : null),
    update(w, e, dt) {
      e.block = true; const L = layout(H);
      if (e.phase === 'ask') { w.pose = 'sit'; w.expr = 'excited'; w.wag = 1; w.look = { x: HAND_X, y: L.ground - 180 }; return; }
      if (e.phase === 'free') {
        const ft = e.t - e.at;
        if (!e.met) { e.met = true; meetPals(w, e); }
        w.offLeash = true;
        updatePals(w, e, dt, L);
        // our dog: chase a tapped pal, run to a tapped spot, or bound about
        let tx = e.target, tl = e.targetLane ?? w.lane;
        if (e.chase) { tx = e.chase.x; tl = e.chase.lane; }
        if (tx == null || (!e.chase && Math.abs(tx - w.lead) < 20 && Math.abs(tl - w.lane) < 0.15)) {
          if (tx != null && !e.chase) { w.yOff = -30; }
          const o = openSpot(w, e, null); e.target = tx = o.x; e.targetLane = tl = o.l * 0.9;
        }
        const dx = tx - w.lead, dir = Math.sign(dx); w.facing = dir || w.facing;
        const sp = e.chase ? 380 : 330;
        w.lead += dir * Math.min(Math.abs(dx), sp * dt);
        w.lane += clamp(tl - w.lane, -2.2 * dt, 2.2 * dt); w.laneT = w.lane;
        w.pose = 'run'; w.expr = 'excited'; w.wag = 1; w.look = e.chase ? { x: HAND_X + e.chase.x, y: dogY(w, L) - 60 } : null;
        if (e.chase && Math.abs(dx) < 70 && Math.abs(tl - w.lane) < 0.45) tagPal(w, e, e.chase);
        w.res.fun += 2.2 * dt; w.res.energy -= 0.6 * dt; w.res.thirst -= 0.5 * dt;
        if (Math.random() < dt * 3) w.parts.push({ kind: 'dust', x: dogX(w) - w.facing * 40, y: dogY(w, L), vx: -w.facing * 30, vy: -20, life: 0.6, max: 0.6, world: true });
        if (ft > 12) { e.phase = 'return'; w.prompt = null; e.chase = null; audio.play('whistle'); for (const p of e.pals) { p.leaving = true; } }
        return;
      }
      if (e.phase === 'return') {
        updatePals(w, e, dt, L);
        const dir = Math.sign(LEAD0 - w.lead); w.facing = dir || 1;
        w.lead += dir * Math.min(Math.abs(LEAD0 - w.lead), 300 * dt); w.lane += clamp(-w.lane, -2 * dt, 2 * dt); w.laneT = w.lane; w.pose = 'run';
        if (Math.abs(LEAD0 - w.lead) < 4 && Math.abs(w.lane) < 0.05) {
          w.facing = 1; w.offLeash = false; w.res.bond += 2; w.res.pp += 2 + (e.tags || 0); hearts(w, 3);
          floater(w, e.tags ? `Zoomies complete! ${e.tags} tag${e.tags === 1 ? '' : 's'}!` : 'Zoomies complete!', dogX(w), headY(w), '#3c7a46'); return true;
        }
      }
    },
    onTap(w, e, p) {
      if (e.phase !== 'free') return false;
      const L = layout(H), z = w.zoom, ax = W / 2, ay = L.curb;
      p = { x: ax + (p.x - ax) / z, y: ay + (p.y - ay) / z }; // screen → zoomed-out field
      if (p.y < L.base - 160 || p.y > L.curb + 20) return false;
      // a pal?
      let best = null, bd = 90;
      bd = 130; for (const pal of e.pals) { const d = Math.hypot(p.x - (HAND_X + pal.x), p.y - (L.ground + pal.lane * L.lane - 50)); if (d < bd) { bd = d; best = pal; } }
      e.lastTapT = w.t;
      if (best) { e.chase = best; audio.play('bark'); floater(w, 'Chase!', HAND_X + best.x + camX(w), L.ground - 170, PAL.terracotta); return true; }
      e.chase = null;
      e.target = clamp(p.x - HAND_X, e.fx0 ?? FIELD_X0, e.fx1 ?? FIELD_X1); e.targetLane = clamp((p.y - L.ground) / L.lane, -1, 1); audio.play('whistle');
      w.parts.push({ kind: 'ring', x: p.x + camX(w), y: p.y, life: 0.6, max: 0.6, world: true, vx: 0, vy: 0 });
      return true;
    },
  },
  bench: {
    pre: 0, hint: 'tap',
    start(w, e) { e.phase = 'ask'; },
    meter: (w, e) => (e.phase === 'rest' ? { label: `Resting · ${e.pets || 0} cuddle${e.pets === 1 ? '' : 's'}`, v: (e.t - e.at) / 6, col: PAL.lilac } : null),
    update(w, e, dt) {
      e.block = true; const L = layout(H);
      if (e.phase === 'ask') { w.pose = 'stand'; w.look = { x: HAND_X, y: L.ground - 180 }; return; }
      if (e.phase === 'rest') {
        // sit at your feet in front of the bench
        w.leadT = e.x + 40 - w.ox; w.laneT = 0.5;
        const settled = Math.abs(w.leadT - w.lead) < 10;
        w.pose = settled ? 'sit' : 'walk'; w.expr = 'blissful'; w.wag = 0.6; w.look = { x: e.x - 50 - camX(w), y: L.base - 120 };
        const gain = Math.min(dt * 2.2, 9 - (e.gained || 0)); e.gained = (e.gained || 0) + gain; w.res.energy += gain;
        if (Math.random() < dt * 0.8) hearts(w, 1);
        if (e.t - e.at > 6) { w.res.bond += 2 + Math.min(2, (e.pets || 0) * 0.5); floater(w, 'Refreshed!', dogX(w), headY(w), '#3c7a46'); w.prompt = null; return true; }
      }
    },
    onTap(w, e, p) {
      if (e.phase !== 'rest') return false;
      const L = layout(H);
      if (Math.abs(p.x - (dogX(w) - camX(w))) > 130 || p.y < dogY(w, L) - 260 || p.y > dogY(w, L) + 30) return false;
      e.pets = (e.pets || 0) + 1; e.petT = w.t; hearts(w, 3); audio.play('pop'); w.wag = 1;
      return true;
    },
  },
  // A junction: pick which way the rest of the loop goes. The dog's nose has an opinion.
  fork: {
    pre: 0, hint: null,
    start(w, e) { audio.play('whistle'); w.prompt = null; },
    meter: (w, e) => ({ label: 'Which way?', v: 1 - e.t / 7, col: PAL.sky }),
    update(w, e, dt) {
      const L = layout(H);
      // stroll up to the junction and wait there
      if (snoutX(w) >= e.x - 10) e.block = true; else e.boost = 0.55;
      w.expr = 'curious'; w.wag = 0.8;
      w.laneT = e.nose === 0 ? -0.55 : 0.55; // leaning toward the way it smells best
      w.look = { x: dogX(w) - camX(w) + 200, y: L.ground + (e.nose === 0 ? -120 : 20) };
      if (Math.floor(e.t * 1.2) !== Math.floor((e.t - dt) * 1.2)) floater(w, 'sniff sniff', snoutX(w) + 20, dogY(w, L) - 90, PAL.cocoa);
      if (e.t > 7) takeFork(w, e, e.planned);
    },
  },
  // The Waggle Café's water bowl: a thirsty dog tows you to it and laps it up.
  water: {
    pre: 330, hint: null,
    start(w, e) {
      e.phase = 'go'; e.level = 1; e.thirsty = curNeeds(w).thirst < 88;
      if (e.thirsty) { floater(w, curNeeds(w).thirst < 30 ? 'WATER!' : 'A water bowl!', dogX(w) + 40, headY(w), '#3d7fae'); audio.play('bark'); }
    },
    meter: (w, e) => (e.phase === 'drink' ? { label: 'Lap lap lap...', v: e.gain / e.need, col: '#7ab8e0' } : null),
    update(w, e, dt) {
      const L = layout(H);
      if (e.phase === 'go') {
        w.look = { x: e.x - camX(w), y: L.ground - 4 };
        if (!e.thirsty) { w.expr = 'curious'; if (dogX(w) > e.x + 40) { floater(w, 'Not thirsty, thanks!', dogX(w), headY(w), PAL.cocoa); return true; } return; }
        w.expr = 'excited'; w.wag = 1; w.laneT = 0;
        if (snoutX(w) >= e.x - 6) { e.phase = 'drink'; e.at = e.t; e.gain = 0; e.need = clamp(97 - curNeeds(w).thirst, 12, 75); }
        return;
      }
      e.block = true; w.pose = 'drink'; w.expr = 'blissful'; w.wag = 0.9; w.look = { x: e.x - camX(w), y: L.ground };
      const g = Math.min(dt * 15, e.need - e.gain); e.gain += g; w.res.thirst += g; e.level = Math.max(0.15, 1 - e.gain / 90);
      if (Math.floor(e.t * 3) !== Math.floor((e.t - dt) * 3)) audio.play('drink');
      if (Math.random() < dt * 10) w.parts.push({ kind: 'drop', x: e.x + (Math.random() - 0.5) * 30, y: L.ground - 10, vx: (Math.random() - 0.5) * 120, vy: -90 - Math.random() * 120, life: 0.5, max: 0.5, world: true });
      if (e.gain >= e.need - 0.01 && e.t - e.at > 2.2) {
        w.res.drank = (w.res.drank || 0) + 1; w.res.bond += 0.5; w.thirstSaid = false;
        floater(w, 'Ahh! Thirst quenched', dogX(w), headY(w), '#3d7fae'); hearts(w, 2); audio.play('success'); return true;
      }
    },
  },
  // Little things to look at between the bigger moments.
  ambient: {
    pre: 0,
    hint: (w, e) => (e.kind === 'lamp' ? 'hold' : e.kind === 'wave' && !e.waved ? 'tap' : e.kind === 'cat' ? 'hold' : null),
    start(w, e) {
      const L = layout(H), name = nameOf(w);
      e.phase = 'go';
      if (e.kind === 'lamp') w.prompt = `A lamp post! ${name} wants to read the neighbourhood news. HOLD to let them`;
      else if (e.kind === 'bird') { e.bird = { kind: 'bird', x: e.x + 360, y: L.ground + 0.55 * L.lane, vx: 0, vy: 0, t: 0, life: 99 }; w.critters.push(e.bird); }
      else if (e.kind === 'wave') { e.who = NEIGHBOURS[Math.floor(Math.random() * NEIGHBOURS.length)]; e.wx = e.x + 330; }
      else if (e.kind === 'cat') { e.wx = e.x + 300; w.prompt = `A cat on the wall... HOLD to keep ${name} calm`; }
      else if (e.kind === 'leaves') {
        audio.play('rustle');
        for (let i = 0; i < 16; i++) w.parts.push({ kind: 'leaf', x: W + 20 + Math.random() * 260, y: L.base - 260 + Math.random() * 300, vx: -260 - Math.random() * 160, vy: 30 + Math.random() * 40, life: 3.2, max: 3.2, rot: Math.random() * 6, col: ['#e9a23b', '#d9653b', '#c9a43b', '#a8b14a'][i % 4], world: false });
      }
    },
    update(w, e, dt) {
      const L = layout(H), name = nameOf(w);
      if (e.kind === 'lamp') {
        if (e.phase === 'go') {
          w.laneT = -0.8; w.look = { x: e.x - camX(w), y: L.base + 4 }; w.expr = 'curious';
          if (snoutX(w) >= e.x - 26) { e.phase = 'sniff'; e.at = e.t; e.held = 0; audio.play('sniff'); }
          return;
        }
        e.block = true; w.pose = 'stand'; w.expr = w.hold ? 'blissful' : 'curious'; w.look = { x: e.x - camX(w), y: L.base + 10 }; w.laneT = -0.8;
        if (w.hold) { e.held += dt; w.wag = 1; }
        if (Math.floor(e.t * 1.5) !== Math.floor((e.t - dt) * 1.5)) floater(w, 'sniff', snoutX(w) + 10, dogY(w, L) - 70, PAL.cocoa);
        if (e.t - e.at > (w.hold ? 3.4 : 1.6)) {
          if (e.held > 1) { w.res.fun += 4; w.res.sniffs++; floater(w, 'All caught up on the news! +Fun', dogX(w), headY(w), '#3c7a46'); hearts(w, 1); audio.play('success'); }
          else floater(w, 'Quick sniff...', dogX(w), headY(w), PAL.cocoa);
          w.prompt = null; return true;
        }
        return;
      }
      if (e.kind === 'bird') {
        const b = e.bird; b.t += 0;
        if (!e.flew) {
          w.look = { x: b.x - camX(w), y: b.y - 20 }; w.expr = 'excited'; w.wag = 1;
          if (snoutX(w) > b.x - 70) { e.flew = true; b.vx = 160; b.vy = -260; b.fly = true; audio.play('whistle'); w.yOffT = 0; w.yOff = -18; floater(w, 'Birdie!', dogX(w), headY(w), PAL.terracotta); w.res.fun += 1; }
          return;
        }
        w.look = { x: b.x - camX(w), y: b.y }; w.expr = 'excited';
        if (b.y < L.horizon - 200) { b.life = 0; return true; }
        return;
      }
      if (e.kind === 'wave') {
        const sx = e.wx - camX(w);
        if (sx < W - 40 && !e.said) { e.said = true; e.sayT = e.t; audio.play('heart'); }
        if (sx < W + 20) { w.look = { x: sx, y: L.base - 160 }; w.wag = 1; }
        if (sx < -60) return true;
        return;
      }
      if (e.kind === 'cat') {
        const sx = e.wx - camX(w);
        if (sx < W) { w.look = { x: sx, y: L.base - 110 }; w.expr = 'excited'; }
        if (Math.abs(sx - (snoutX(w) - camX(w))) < 140 && !e.judged) {
          e.judged = true;
          if (w.hold) { w.res.bond += 1; w.res.pp += 1; hearts(w, 1); floater(w, 'So calm! Good dog', dogX(w), headY(w), '#3c7a46'); audio.play('success'); }
          else { w.yank = 0.7; w.yOff = -14; audio.play('yip'); floater(w, `${name} yips at the cat!`, dogX(w), headY(w), PAL.terracotta); e.hiss = e.t; }
        }
        if (sx < -100) { w.prompt = null; return true; }
        return;
      }
      if (e.kind === 'leaves') {
        // eyes follow a leaf, then a little pounce
        const lf = w.parts.find(p => p.kind === 'leaf');
        if (lf) w.look = { x: lf.x, y: lf.y };
        w.expr = 'excited'; w.wag = 1;
        if (!e.pounced && e.t > 1.4) { e.pounced = true; w.yOff = -34; audio.play('yip'); floater(w, 'Got one! (not really)', dogX(w), headY(w), PAL.terracotta); w.res.fun += 1; }
        if (e.t > 3) return true;
      }
    },
    onTap(w, e, p) {
      if (e.kind !== 'wave' || e.waved) return false;
      const L = layout(H), sx = e.wx - camX(w);
      if (Math.abs(p.x - sx) > 80 || p.y > L.base + 10 || p.y < L.base - 260) return false;
      e.waved = true; e.wavedT = e.t; w.res.bond += 1; w.res.pp += 1; hearts(w, 2); audio.play('success');
      floater(w, `You waved to ${e.who.name}!`, e.wx, L.base - 230, '#3c7a46');
      return true;
    },
  },
};

// Other dogs playing in Clover Park's off-leash field (screen-space x like w.lead, lane like w.lane).
// The camera pulls back over the field so three dogs have room to run (x is relative to HAND_X).
const PARK_ZOOM = 0.62, PARK_OFF = (W / PARK_ZOOM - W) / 2;
const FIELD_X0 = -PARK_OFF + 80 - HAND_X, FIELD_X1 = W + PARK_OFF - 80 - HAND_X;
// a free spot on the field, as far as possible from the other dogs
function openSpot(w, e, self) {
  let best = null, bd = -1;
  for (let i = 0; i < 6; i++) {
    const x0 = e.fx0 ?? FIELD_X0, x1 = e.fx1 ?? FIELD_X1, x = x0 + Math.random() * (x1 - x0), l = (Math.random() - 0.5) * 2;
    const others = [{ x: w.lead, lane: w.lane }].concat((e.pals || []).filter(p => p !== self).map(p => ({ x: p.tx ?? p.x, lane: p.tl ?? p.lane })));
    const d = Math.min(...others.map(o => Math.abs(o.x - x) + Math.abs(o.lane - l) * 60));
    if (d > bd) { bd = d; best = { x, l }; }
  }
  return best;
}
function spawnPals(w, e) {
  const pool = NEIGHBOURS.slice().sort(() => Math.random() - 0.5).slice(0, 2);
  // the field is the park's grass (not the pavement either side of it)
  const lm = w.street.landmarks.find(l => l.place === 'park'), px = lm ? lm.x - camX(w) - HAND_X : (FIELD_X0 + FIELD_X1) / 2;
  e.fx0 = Math.max(FIELD_X0, px - 360); e.fx1 = Math.min(FIELD_X1, px + 360);
  e.pals = pool.map((n, i) => ({ n, dog: neighbourDog(n, game.now()), x: W + PARK_OFF + 60 + i * 140, lane: i ? 0.8 : -0.7, tx: i ? e.fx1 - 20 : e.fx1 - 300, tl: i ? 0.8 : -0.8, face: -1, flee: 0, t: i * 1.7, bow: 0 }));
  e.tags = 0;
}
function updatePals(w, e, dt, L) {
  for (const p of e.pals) {
    p.t += dt; if (p.flee > 0) p.flee -= dt; if (p.bow > 0) p.bow -= dt;
    if (p.leaving) { p.tx = W + PARK_OFF + 200; }
    const dx = p.tx - p.x, sp = p.flee > 0 ? 400 : p.leaving ? 320 : 230;
    if (Math.abs(dx) < 12 && Math.abs(p.tl - p.lane) < 0.1 && !p.leaving) {
      // pick a new spot; sometimes stop for a play bow
      if (Math.random() < 0.35) p.bow = 0.9;
      const sp2 = openSpot(w, e, p); p.tx = sp2.x; p.tl = sp2.l;
    }
    // never pile up: a pal that ends up on top of another dog (or heading there) picks a fresh spot
    if (!p.leaving && p.flee <= 0) {
      const crowd = [{ x: w.lead, lane: w.lane }].concat(e.pals.filter(q => q !== p));
      if (crowd.some(q => Math.abs(q.x - p.x) < 120 && Math.abs(q.lane - p.lane) < 0.7) && (p.unpile = (p.unpile ?? 0) - dt) <= 0) { const o = openSpot(w, e, p); p.tx = o.x; p.tl = o.l; p.unpile = 0.8; }
    }
    if (p.bow > 0) continue;
    if (Math.abs(dx) > 2) p.face = Math.sign(dx);
    p.x += Math.sign(dx) * Math.min(Math.abs(dx), sp * dt);
    p.lane += clamp(p.tl - p.lane, -1.8 * dt, 1.8 * dt);
  }
}
// The dogs you played with at the park count as friends met.
function meetPals(w, e) {
  for (const p of e.pals || []) if (!w.res.friends.includes(p.dog.name)) w.res.friends.push(p.dog.name);
}
function tagPal(w, e, p) {
  if (p.flee > 0) return;
  e.tags = (e.tags || 0) + 1; w.res.tags++; w.res.fun += 3; p.flee = 1.2; p.bow = 0;
  const o = openSpot(w, e, p); p.tx = o.x; p.tl = o.l;
  e.chase = null; hearts(w, 2); audio.play('yip'); w.yOff = -36;
  floater(w, 'Tag! You\'re it!', HAND_X + p.x + camX(w), layout(H).ground - 190, PAL.terracotta);
}

function countFriend(w, e) {
  e.counted = true;
  const n = e.npc, wk = game.state.walk;
  wk.friends[n.id] = (wk.friends[n.id] || 0) + 1;
  if (!w.res.friends.includes(n.dog.name)) w.res.friends.push(n.dog.name);
  w.res.fun += 3; w.res.pp += 1;
  if (e.spotId) markSpot(e.spotId);
}
function markSpot(id) { const wk = game.state.walk; if (!wk.used.includes(id)) wk.used.push(id); }
function collectItem(w, obj) {
  if (obj.got) return;
  const n = obj.n || 1;
  obj.got = true; obj.gotT = 0;
  if (ITEMS[obj.id]) addItem(game.state, obj.id, n);
  for (let i = 0; i < n; i++) w.res.finds.push(obj.id);
  const wk = game.state.walk; wk.found.push({ id: obj.id, at: game.now() }); if (wk.found.length > 60) wk.found.splice(0, wk.found.length - 60);
  w.res.pp += 1; audio.play('sparkle');
  if (obj.ev && obj.ev.spotId) markSpot(obj.ev.spotId);
  w.prompt = null;
  burst(w.parts, obj.x, obj.y - 10, 14, 'sparkle', true);
  // juice: the item pops up big in the middle of the screen, then flies into the finds counter
  w.trophies.push({ id: obj.id, n, t: 0, x0: obj.x - camX(w), y0: obj.y - 14 });
}
function loseItem(w, obj) {
  if (obj.got || obj.lost) return;
  obj.lost = true; obj.lostT = 0; obj.vx = 240; obj.landed = true; w.res.lost++;
  w.prompt = null; audio.play('fail');
  floater(w, `Too slow! The ${itemName(obj.id)} rolled away...`, obj.x, obj.y - 60, PAL.terracotta);
}

// ---------- forks: choose the way at a junction ----------
function firstPlace(path) { for (const n of path) { const p = town.placeAt[n]; if (p && p.id !== 'home') return p; } return null; }
function branchLabel(path) { const p = firstPlace(path.slice(1)); return p ? (SHORT[p.id] || p.name) : 'Home'; }
function forkAt(w, i) {
  const route = w.route, node = route[i], prev = route[i - 1], next = route[i + 1];
  if (!next || town.ADJ[node].length < 3) return null;
  const planned = route.slice(i), plannedU = town.routeUnits(planned), doneU = town.routeUnits(route.slice(0, i + 1));
  const alts = [];
  const tryPath = (path) => {
    if (new Set(path).size !== path.length && path[path.length - 1] !== path[0]) return; // no loops back on itself
    if (path.slice(1).includes(node)) return;
    const u = town.routeUnits(path);
    if (u > plannedU * 1.8 + 120 || (doneU + u) * town.M_PER_UNIT > w.P.range * 1.8) return;
    const pl = firstPlace(path.slice(1)), seen = pl && route.slice(0, i).some(r => town.placeAt[r] && town.placeAt[r].id === pl.id);
    alts.push({ path, score: (pl && !seen ? 3 : 0) - Math.abs(u - plannedU) / Math.max(60, plannedU) + Math.random() });
  };
  for (const n of town.ADJ[node]) {
    if (n === prev || n === next) continue;
    const back = town.shortestPath(n, town.HOME); if (back) tryPath([node].concat(back));
    for (const m of town.ADJ[n]) { if (m === node) continue; const b2 = town.shortestPath(m, town.HOME); if (b2) tryPath([node, n].concat(b2)); }
  }
  if (!alts.length) return null;
  alts.sort((a, b) => b.score - a.score);
  const A = { path: planned, label: branchLabel(planned) }, B = { path: alts[0].path, label: branchLabel(alts[0].path) };
  if (A.label === B.label) { A.label = town.streetName(planned[0], planned[1]); B.label = town.streetName(B.path[0], B.path[1]); if (A.label === B.label) return null; }
  for (const o of A.label === 'Home' || B.label === 'Home' ? [A, B] : []) if (o.label === 'Home') o.label = 'Short way home';
  return { opts: [A, B], planned: 0, nose: Math.random() < 0.5 ? 0 : 1, idx: i };
}
function maybeFork(w) {
  if (w.forks >= MAX_FORKS || w.t < FORK_MIN_T) return false;
  const nx = w.track.nodeX, sn = snoutX(w), nextE = w.events[w.evI];
  for (let i = 1; i < w.route.length - 1; i++) {
    const x = nx[i];
    if (x <= w.forkX) continue;
    if (x - sn > 300) return false;
    if (nextE && nextE.x - (EV[nextE.type].pre || 0) < x + 120) return false; // let that moment happen first
    w.forkX = x;
    if (x - sn < 40 || x > w.track.total - 650) continue;
    const f = forkAt(w, i); if (!f) continue;
    Object.assign(f, { type: 'fork', x, t: 0, started: true });
    w.active = f; w.forks++; EV.fork.start(w, f);
    return true;
  }
  return false;
}
function takeFork(w, e, k) {
  if (e.finish) return;
  e.finish = true; e.choice = k;
  const opt = e.opts[k];
  if (k === e.nose) { w.res.fun += 3; w.res.bond += 0.5; w.res.nose++; hearts(w, 2); floater(w, `Following ${nameOf(w)}'s nose!`, dogX(w), headY(w), '#3c7a46'); audio.play('success'); }
  else { floater(w, `This way: ${opt.label}!`, dogX(w), headY(w), PAL.cocoa); audio.play('tap'); }
  if (k !== e.planned) reroute(w, e.idx, opt.path);
}
// Swap the rest of the loop after junction i for `path` (keeps everything already walked).
function reroute(w, i, path) {
  const route = w.route.slice(0, i + 1).concat(path.slice(1));
  const nodeXi = w.track.nodeX[i], cut = nodeXi + 230;
  const keep = w.events.filter(ev => ev.started || (ev.x <= cut && !(ev.spotId && ev.x > nodeXi)));
  const used = new Set(game.state.walk.used.concat(keep.filter(ev => ev.spotId).map(ev => ev.spotId)));
  const tr = buildTrack(route, todaySpots(), used, w.stage, w.seed + ':fork' + w.forks, { from: cut + 60, prior: keep });
  w.events = keep.concat(tr.events.filter(ev => ev.x > cut + 60)).sort((a, b) => a.x - b.x);
  w.evI = w.events.findIndex(ev => !ev.started); if (w.evI < 0) w.evI = w.events.length;
  w.track = tr; w.street = tr.street; w.route = route; w.routeM = town.routeMetres(route);
  w.mm = miniMapPath(route, tr.nodeX); w.mmBox = null;
}

function walkUpdate(dt) {
  const w = S.w, L = layout(H);
  w.t += dt;
  w.pose = 'walk'; w.expr = curNeeds(w).energy < 15 ? 'sleepy' : 'happy'; w.wag = 0.7; w.yOffT = w.yOffT ?? 0;
  if (w.lookT > 0) w.lookT -= dt; else w.look = null;
  let boost = 1, block = false;
  w.leadT = LEAD0 + Math.sin(w.t * 0.8) * 16 + (w.hold ? -45 : 0);
  if (w.hold) w.holdT += dt;
  if (w.hurry > 0) w.hurry -= dt;
  if (!(w.active && w.active.type === 'poop' && w.active.phase === 'squat')) w.squat = Math.max(0, w.squat - dt * 5);
  w.yank = Math.max(0, w.yank - dt * 2);
  const leadBefore = w.lead;

  // activate next event
  if (!w.active && !w.ending && !w.flop && !maybeFork(w)) {
    const e = w.events[w.evI];
    if (e && dogX(w) >= e.x - (EV[e.type].pre || 0)) {
      w.active = e; e.t = 0; e.started = true; w.evI++; EV[e.type].start(w, e); if (e.type === 'park') spawnPals(w, e);
      // input buffer: a leash swipe made just before this moment began still counts
      if (EV[e.type].onTug && (e.type === 'pull' || hintOf(w, e) === 'tug') && w.t - w.tugBuf < BUFFER_S) { w.tugBuf = -9; EV[e.type].onTug(w, e); }
    }
  }
  const e = w.active;
  if (e) {
    e.t += dt; e.block = false; e.boost = 1;
    const done = e.finish || EV[e.type].update(w, e, dt);
    block = e.block; boost = e.boost || 1;
    if (done) { e.done = true; w.active = null; w.prompt = null; if (e.spotId && e.type !== 'friend' && e.type !== 'find') markSpot(e.spotId); }
  }
  // the end: home!
  if (!w.ending && dogX(w) >= w.track.total - 30 && !w.active) { w.ending = 0.001; w.prog = w.track.total; audio.play('success'); hearts(w, 4); }
  if (w.ending) { w.ending += dt; block = true; w.pose = 'sit'; w.expr = 'blissful'; w.wag = 1; w.look = { x: HAND_X, y: L.ground - 190 }; w.laneT = 0; if (w.ending > 1.6) finishWalk(false); }

  bodyUpdate(w, dt, L, block);
  const field = w.active && w.active.type === 'park' && w.active.phase === 'free';
  w.zoom += ((field ? PARK_ZOOM : 1) - w.zoom) * Math.min(1, dt * 2.2);
  if (Math.abs(w.zoom - 1) < 0.002) w.zoom = 1;
  if (w.flop) block = true;
  if (!block && !w.hold && !w.active && w.pullW > 0.3) boost *= 1 + 0.35 * w.pullW * w.tens; // being towed along by an eager nose

  // movement
  const nd = curNeeds(w), slow = (nd.energy < 12 ? 0.6 : w.tired ? 0.75 : 1) * (w.thirsty ? 0.86 : 1);
  // HOLD stops the walk (unless this moment wants a hold for something else); swipe → hurries along
  const holdStop = w.hold && w.holdT > 0.12 && hintOf(w, e) !== 'hold' && !w.offLeash;
  if (w.hurry > 0 && !block) boost *= 1.75;
  let target = block || holdStop ? 0 : w.P.speed * boost * slow;
  w.speed += (target - w.speed) * Math.min(1, dt * (target > w.speed ? 3 : 6));
  if (w.speed < 1 && target === 0) w.speed = 0;
  const before = w.ox;
  w.ox = Math.min(w.ox + w.speed * dt, w.track.total + 400);
  const dm = pxToM(w.ox - before);
  const over = pxToM(w.ox) > w.P.range ? 2 : 1;
  w.res.energy -= w.P.cost * over * (w.hurry > 0 ? 1.5 : 1) * dm / 100; w.res.thirst -= THIRST_PER_100M * dm / 100; w.res.fun += 1.4 * dm / 100;
  if (!w.offLeash) {
    w.lead += (w.leadT - w.lead) * Math.min(1, dt * 3);
    // the leash is a real length: the dog can only get as far ahead as your hand lets it
    if (!restingAt(w)) w.lead = Math.min(w.lead, w.leashK + w.hand + 14);
    // steering: the dog follows your finger across the pavement, and drifts back to the middle when nothing is going on
    if (!w.downP && !(e && e.type === 'puddle')) w.laneT += (0 - w.laneT) * Math.min(1, dt * 0.6);
    w.lane += clamp(w.laneT - w.lane, -2.4 * dt, 2.4 * dt);
  }
  // progress only ever moves forward (stops for the park and bench no longer pull it backwards)
  w.prog = w.ending ? w.track.total : Math.max(w.prog, Math.min(w.track.total, w.ox + LEAD0));
  w.yOff += ((w.yOffT || 0) - w.yOff) * Math.min(1, dt * 6);
  if (!block && w.pose === 'walk' && w.speed > w.P.speed * 1.35) w.pose = 'run';
  if (!block && w.speed < 6 && w.pose === 'walk') w.pose = 'stand';
  if (!w.offLeash) w.facing = 1;
  // stopped on purpose: the dog has a good nose around the pavement
  if (holdStop && !e && !w.ending) {
    w.stopT += dt;
    if (w.stopT > 0.4) {
      w.expr = 'curious'; w.wag = 0.9; w.look = { x: dogX(w) - camX(w) + 150 + Math.sin(w.t * 1.7) * 60, y: L.ground + 10 + Math.sin(w.t * 2.3) * 14 };
      if (w.res.noseFun == null) w.res.noseFun = 0;
      if (w.res.noseFun < 5) { const g = Math.min(dt * 0.8, 5 - w.res.noseFun); w.res.noseFun += g; w.res.fun += g; }
      if (Math.floor(w.stopT * 0.9) !== Math.floor((w.stopT - dt) * 0.9)) floater(w, 'sniff sniff', snoutX(w) + 20, dogY(w, L) - 80, PAL.cocoa);
    }
  } else w.stopT = 0;
  // gait clock: legs move exactly as fast as the ground passes under them
  const v = Math.abs(w.speed * (w.offLeash ? 0 : 1) + (w.lead - leadBefore) / Math.max(dt, 1e-4));
  const foot = w.pose === 'run' ? w.footRun : w.footWalk;
  w.gaitT += dt * (w.pose === 'walk' || w.pose === 'run' ? clamp(v / foot, 0.35, 3) : 1);
  w.step += w.speed * dt / 38;
  if (w.tug > 0) w.tug = Math.max(0, w.tug - dt * 3);
  if (w.shake > 0) w.shake = Math.max(0, w.shake - dt);
  if (w.chipBump > 0) w.chipBump = Math.max(0, w.chipBump - dt * 3);
  if (w.speed > 20 && Math.floor(w.step) !== Math.floor(w.step - w.speed * dt / 38) && Math.floor(w.step) % 2 === 0) audio.play('step');

  // places we pass
  for (const l of w.street.landmarks) if (Math.abs(l.x - dogX(w)) < 120 && !w.visited.has(l.name) && l.place !== 'home') {
    w.visited.add(l.name); w.res.places.push(l.name); w.banner = { text: l.name, t: 0 };
  }
  if (w.banner) { w.banner.t += dt; if (w.banner.t > 3) w.banner = null; }

  // poops: missed if they scroll off the left edge
  for (const p of w.poops) {
    p.t += dt; if (p.drop != null && p.drop < 1) p.drop = Math.min(1, p.drop + dt * 3.2);
    if (!p.got && !p.miss && p.x - camX(w) < -30) {
      p.miss = true; w.res.missed++; w.res.pp -= 2; w.prompt = null;
      floater(w, 'Oh no, you left the poop behind!', camX(w) + W / 2, L.ground - 220, PAL.terracotta); audio.play('fail');
    }
    if (p.got) p.gotT = (p.gotT || 0) + dt;
  }
  // items in flight / rolling away
  for (const it of w.items) {
    it.t += dt;
    if (it.got) { it.gotT += dt; continue; }
    if (it.lost) { it.lostT += dt; it.x += it.vx * dt; it.vx *= 1 + dt * 0.8; continue; }
    if (!it.landed) { it.vy += 1100 * dt; it.x += it.vx * dt; it.y += it.vy * dt; if (it.y >= L.ground - 6 && it.vy > 0) { it.y = L.ground - 6; if (it.vy > 220) { it.vy *= -0.38; it.vx *= 0.5; } else { it.landed = true; } } }
  }
  w.items = w.items.filter(it => !(it.got && it.gotT > 0.05) && !(it.lost && it.lostT > 1.4));
  for (const tr of w.trophies) { tr.t += dt; if (tr.t >= 1.45 && !tr.hit) { tr.hit = true; w.chipBump = 1; audio.play('coin'); } }
  w.trophies = w.trophies.filter(tr => tr.t < 1.5);
  // walkers (neighbours leaving)
  for (const k of w.walkers) if (k.leaving) k.x -= 70 * dt;
  w.walkers = w.walkers.filter(k => !k.leaving || k.x - camX(w) > -200);
  for (const c of w.critters) {
    c.t += dt;
    if (c.screen) { if (c.t > c.taunt) { c.vx = Math.min(560, c.vx + 1000 * dt); c.sx += c.vx * dt; } }
    else if (c.kind === 'bird') { if (c.fly) { c.x += c.vx * dt; c.y += c.vy * dt; c.vy -= 80 * dt; } }
    else { c.x += c.vx * dt; if (c.t > 2) c.vx += 300 * dt; }
  }
  w.critters = w.critters.filter(c => c.t < c.life && !(c.screen && c.sx > W + 140));
  // particles
  for (const p of w.parts) { if (p.delay > 0) { p.delay -= dt; continue; } p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.kind === 'leaf') { p.y += Math.sin(p.life * 5 + p.rot) * 70 * dt; p.rot += dt * 5; } if (p.kind === 'drop' || p.kind === 'dirt' || p.kind === 'sparkle') p.vy += 700 * dt; }
  w.parts = w.parts.filter(p => p.life > 0);
}

// Thirst, tiredness and the nose: how the dog's body shapes the walk (and the pull on your hand).
function bodyUpdate(w, dt, L, block) {
  const nd = curNeeds(w), name = nameOf(w), ae = w.active;
  w.thirsty = nd.thirst < 30 && !w.offLeash; w.tired = nd.energy < 18 && !w.offLeash;
  if (w.thirsty && !w.thirstSaid && !w.ending) {
    w.thirstSaid = true;
    const bowl = w.events.some(v => v.type === 'water' && !v.started);
    floater(w, bowl ? `${name} is panting... water at the café!` : `${name} is panting... so thirsty!`, dogX(w), headY(w), '#3d7fae'); audio.play('pant');
  }
  if (w.thirsty) {
    w.pantT += dt; if (w.pantT > 4.5 && !block) { w.pantT = 0; audio.play('pant'); }
    if (w.expr === 'happy') w.expr = 'excited'; // tongue out
    if (w.dogOpts && Math.random() < dt * 3.2 && w.pose !== 'drink') { const a = dogAnchors(w.dog, w.dogOpts); w.parts.push({ kind: 'puff', x: a.mouth.x + camX(w) + 8, y: a.mouth.y + 4, vx: 30, vy: -18, life: 0.7, max: 0.7, world: true }); }
  }
  if (w.tired && !w.tiredSaid && !w.ending) { w.tiredSaid = true; floater(w, `${name}'s paws are getting tired...`, dogX(w), headY(w), '#7a62a8'); }
  // a worn-out dog flops down for a breather now and then (a pep talk gets them up sooner)
  if (w.flop) {
    w.flop.t += dt; w.pose = 'lie'; w.expr = 'sleepy'; w.wag = 0.15; w.look = { x: HAND_X, y: L.ground - 160 };
    if (w.flop.t > w.flop.dur) { w.flop = null; w.prompt = null; w.yOff = -10; floater(w, 'Up we get!', dogX(w), headY(w), '#3c7a46'); }
  } else if (nd.energy < 15 && !ae && !w.ending && !w.offLeash) {
    w.flopCD -= dt;
    if (w.flopCD <= 0) {
      w.flop = { t: 0, dur: 5, pep: 0 }; w.flopCD = 15 + Math.random() * 6;
      w.prompt = `${name} flopped down, worn out. Tap them for a pep talk!`; audio.play('whine');
      floater(w, 'Paws need a rest...', dogX(w), headY(w), '#7a62a8');
    }
  }
  // what the nose wants right now: critters, snacks, smells and sparkles ahead make the dog lean and pull
  let want = 0;
  if (ae && !w.offLeash) {
    if (ae.type === 'pull') want = 1;
    else if (ae.type === 'gross' && ae.phase !== 'eat' && !ae.finish) want = 0.7;
    else if (ae.type === 'find' && !ae.phase) want = 0.6;
    else if (ae.type === 'water' && ae.phase === 'go' && ae.thirsty) want = 0.8;
    else if (ae.type === 'ambient' && ae.kind === 'lamp' && ae.phase === 'go') want = 0.55;
    else if (ae.type === 'ambient' && ae.kind === 'bird' && !ae.flew) want = 0.7;
    else if (ae.type === 'ambient' && ae.kind === 'cat' && !ae.judged) want = 0.65;
    else if (ae.type === 'friend' && ae.phase === 'approach') want = 0.45;
  }
  const nx = w.events[w.evI];
  if (!ae && nx && nx.type === 'sniff' && nx.x - dogX(w) < 300) want = Math.max(want, 0.55);
  if (!ae && !w.ending && !w.flop && w.t > 4) { w.whiffT -= dt; if (w.whiffT <= 0) { w.whiff = 1.8; w.whiffT = 9 + Math.random() * 8; } }
  if (w.whiff > 0) {
    w.whiff -= dt;
    if (!ae) { want = Math.max(want, 0.6); w.expr = 'curious'; w.look = { x: dogX(w) - camX(w) + 240, y: L.ground + 16 }; }
  }
  if (w.flop || w.offLeash || w.ending || restingAt(w) || (ae && ae.block)) want = 0;
  if (w.tired) want *= 0.5;
  w.pullW += (want - w.pullW) * Math.min(1, dt * (want > w.pullW ? 5 : 3));
  if (!w.offLeash && !restingAt(w)) w.leadT += w.pullW * 130 * (w.hold ? 0.12 : 1);
  // leash tension and your hand: dragged forward by a pulling dog, braced back while you HOLD
  const leadMax = w.leashK + w.hand;
  w.tens = w.offLeash || restingAt(w) ? 0 : clamp((w.lead - (leadMax - 40)) / 40, 0, 1);
  const strain = w.tens * Math.max(w.pullW, w.hurry > 0 ? 0.4 : 0);
  const bracing = w.hold && !w.offLeash;
  w.handT = bracing ? -18 - strain * 10 : strain * 64;
  w.hand += (w.handT - w.hand) * Math.min(1, dt * (bracing ? 9 : 5));
  if (!bracing && strain > 0.35) w.yank = Math.max(w.yank, strain * 0.55);
  w.brace = bracing ? Math.min(1, (w.brace || 0) + dt * 6) : Math.max(0, (w.brace || 0) - dt * 4);
  w.strain = strain;
  const wk = game.state.walk;
  if (bracing && w.pullW > 0.3 && !wk.knowsBrace) { wk.knowsBrace = true; }
  w.strainT = strain > 0.45 && !bracing && !wk.knowsBrace ? (w.strainT || 0) + dt : 0;
  // lean: chest-down into the pull, or reined back up when you brace against it
  const leanT = w.offLeash || w.flop ? 0 : bracing && w.pullW > 0.2 ? -0.08 * w.pullW : w.pullW * (0.35 + 0.65 * w.tens) * 0.11;
  w.lean += (leanT - w.lean) * Math.min(1, dt * 6);
}

function finishWalk(early) {
  const w = S.w; if (!w || S.mode !== 'walk') return;
  const st = game.state, dog = w.dog, r = w.res, now = game.now();
  // the distance shown is the route you drew (same number as on the map) unless you head home early
  const dist = early ? Math.round(pxToM(Math.min(w.prog, w.track.total)) / 10) * 10 : w.routeM;
  if (early && dist < 150) { S.mode = 'map'; S.w = null; game.save(); note('Walk cancelled. Maybe later!'); return; }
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
    heel: r.heel, dragged: r.dragged, splashes: r.splashes, lost: r.lost, tags: r.tags,
    d: { bond: dog.bond - before.bond, fun: dog.needs.fun - before.fun, energy: dog.needs.energy - before.energy, thirst: dog.needs.thirst - before.thirst, clean: dog.needs.clean - before.clean },
    t: 0, camX: camX(w), street: w.street, restMin, shopAfter: w.shopAfter, nose: r.nose,
    alerts: walkAlerts(dog, { thirst: dog.needs.thirst - before.thirst, energy: dog.needs.energy - before.energy, clean: dog.needs.clean - before.clean }, r),
  };
  S.mode = 'summary'; S.route = []; S.trace = [];
  audio.play('success');
}

// ---------- walk drawing ----------
// A leash of fixed length: it hangs in a swinging curve while there is slack, and snaps straight (and
// trembles, reddening) as the dog takes up the slack and pulls.
function leashLine(ctx, hx, hy, cx, cy, sag = null, tens = 0, t = 0) {
  const d = Math.hypot(cx - hx, cy - hy);
  if (sag == null) sag = Math.sqrt(Math.max(0, 3 * d * (LEASH_LEN - d) / 8));
  const mx = (hx + cx) / 2, my = (hy + cy) / 2, nx = -(cy - hy) / Math.max(1, d), ny = (cx - hx) / Math.max(1, d);
  const buzz = tens > 0.5 ? Math.sin(t * 55) * 2.2 * tens : 0;
  const qx = mx + nx * buzz, qy = my + Math.max(0, sag) * 2 + ny * buzz;
  ctx.lineCap = 'round';
  const path = () => { ctx.beginPath(); ctx.moveTo(hx, hy); ctx.quadraticCurveTo(qx, qy, cx, cy); };
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 7 + tens; path(); ctx.stroke();
  const r = Math.round(239 - 15 * tens), g = Math.round(138 - 60 * tens), b = Math.round(106 - 50 * tens);
  ctx.strokeStyle = `rgb(${r},${g},${b})`; ctx.lineWidth = 4; path(); ctx.stroke();
  if (tens > 0.55) { // strain ticks along a taut leash
    ctx.strokeStyle = `rgba(224,87,60,${(tens - 0.55) * 2})`; ctx.lineWidth = 2.5;
    for (const k of [0.3, 0.5, 0.7]) { const px = hx + (cx - hx) * k, py = hy + (cy - hy) * k; ctx.beginPath(); ctx.moveTo(px + nx * 7, py + ny * 7 - 2); ctx.lineTo(px + nx * 13, py + ny * 13 - 4); ctx.moveTo(px - nx * 7, py - ny * 7 + 2); ctx.lineTo(px - nx * 13, py - ny * 13 + 4); ctx.stroke(); }
  }
  ctx.fillStyle = '#c9c4bd'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, 5, 0, 7); ctx.fill(); ctx.stroke();
  return { qx, qy };
}
const collarOf = (w, o) => {
  const b = dogBounds(w.dog, o), c = { x: o.x + o.facing * b.w * 0.17, y: b.y + b.h * 0.42 }, lp = w.leanPivot;
  if (!lp) return c;
  const ca = Math.cos(lp.a), sa = Math.sin(lp.a), dx = c.x - lp.x, dy = c.y - lp.y;
  return { x: lp.x + dx * ca - dy * sa, y: lp.y + dx * sa + dy * ca };
};
function handPos(w, L) {
  const bob = w.speed > 10 ? Math.sin(w.step * Math.PI) * 4 : Math.sin(w.t * 2) * 1.5;
  const shakeY = (w.strain || 0) > 0.3 && !w.hold ? Math.sin(w.t * 38) * 3 * w.strain : 0;
  const yank = w.yank * (6 + Math.sin(w.t * 40) * 3);
  return { x: HAND_X + w.hand - w.tug * 18 + yank, y: L.ground - 200 + bob + w.tug * 6 + yank * 0.5 + shakeY + (w.brace || 0) * 6 };
}
function drawHandAndLeash(ctx, w, L, dogOpts) {
  const { x: hx, y: hy } = handPos(w, L), br = w.brace || 0;
  let lp = null;
  if (!w.offLeash) {
    const c = collarOf(w, dogOpts), d = Math.hypot(c.x - hx - 6, c.y - hy - 4);
    // remember the leash's reach so the update can keep the dog inside it
    const dy = c.y - hy - 4, reach = Math.sqrt(Math.max(0, LEASH_LEN * LEASH_LEN - dy * dy));
    w.leashK = reach - (c.x - dogOpts.x) + 6 - (HAND_X + w.hand - hx);
    // slack swings like a rope: a damped spring toward the hanging sag
    const target = Math.sqrt(Math.max(0, 3 * d * (LEASH_LEN - d) / 8));
    w.sagV += ((target - w.sag) * 60 - w.sagV * 7) / 60; w.sag += w.sagV / 60;
    if (target < 2) { w.sag = Math.min(w.sag, target + 1); w.sagV = 0; }
    lp = leashLine(ctx, hx + 6, hy + 4, c.x, c.y, w.sag, w.tens, w.t);
    lp.hx = hx + 6; lp.hy = hy + 4; lp.cx = c.x; lp.cy = c.y;
  }
  w.leashPts = lp;
  // sleeve + hand reaching in from the left (that's you!). Dragged forward it stretches out with speed
  // lines; braced (HOLD) it pulls back, wrist cocked, knuckles tight.
  const yankRot = (w.strain || 0) * 0.28 * (w.hold ? 0 : 1);
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(-0.12 + w.tug * 0.25 + w.yank * 0.2 + yankRot - br * 0.3);
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  ctx.fillStyle = '#7fb6d9'; roundRect(ctx, -190, -22, 180, 44, 20); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; for (let i = 0; i < 5; i++) ctx.fillRect(-180 + i * 30 + (br ? 4 : 0), -20, 8, 40);
  if (br > 0.3) { ctx.strokeStyle = 'rgba(59,42,34,0.45)'; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-60 - i * 12, -18); ctx.quadraticCurveTo(-54 - i * 12, 0, -60 - i * 12, 18); ctx.stroke(); } ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; }
  ctx.fillStyle = '#e9e1d6'; roundRect(ctx, -22, -24, 20, 48, 9); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f2c9a6'; ctx.beginPath(); ctx.ellipse(10, 0, 20 - br * 2, 17, 0, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(18 - br * 6, -11 + br * 3, 9, 6, -0.4, 0, 7); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = PAL.coral; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(12, 4, 9, 16, 0.2, 0, 7); ctx.stroke();
  ctx.fillStyle = br > 0.5 ? '#f7dcc4' : '#f2c9a6'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(22 - br * 4, -2 + i * 9, 8, 5 - br, 0, 0, 7); ctx.fill(); ctx.stroke(); }
  ctx.restore();
  // speed lines when the dog is towing you; grip sparks when you brace against it
  if ((w.strain || 0) > 0.3 && !w.hold) {
    ctx.strokeStyle = `rgba(90,61,49,${0.5 * w.strain})`; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) { const yy = hy - 16 + i * 16, ph = (w.t * 6 + i * 0.33) % 1; ctx.beginPath(); ctx.moveTo(hx - 60 - ph * 30, yy); ctx.lineTo(hx - 30 - ph * 30, yy); ctx.stroke(); }
  }
  if (br > 0.5 && w.pullW > 0.25) {
    ctx.strokeStyle = PAL.terracotta; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) { const a = -2.3 + i * 0.5 + Math.sin(w.t * 20 + i) * 0.08; ctx.beginPath(); ctx.moveTo(hx + 4 + Math.cos(a) * 30, hy + Math.sin(a) * 30); ctx.lineTo(hx + 4 + Math.cos(a) * 42, hy + Math.sin(a) * 42); ctx.stroke(); }
  }
}
// ---------- contextual hints: a ghost finger on the thing to touch, an arrow on the leash ----------
function ghostFinger(ctx, x, y, t, mode = 'tap', label = null) {
  let ox = 0, oy = 0, press = 0;
  if (mode === 'tap') { const k = (t * 1.3) % 1; press = k < 0.3 ? Math.sin(k / 0.3 * Math.PI) : 0; oy = 10 - press * 10; }
  else if (mode === 'hold') press = 0.75 + 0.25 * Math.sin(t * 5);
  else if (mode === 'swipeL' || mode === 'swipeR') { const k = (t * 0.9) % 1; ox = (mode === 'swipeL' ? -1 : 1) * Math.min(1, k / 0.75) * 90; press = k < 0.8 ? 1 : 0; }
  else if (mode === 'drag') { const k = (t * 0.7) % 1; oy = Math.sin(k * Math.PI * 2) * 38; press = 1; }
  const fx = x + ox, fy = y + oy;
  ctx.save();
  if (press > 0) {
    ctx.fillStyle = `rgba(239,138,106,${0.28 * press})`; ctx.beginPath(); ctx.arc(fx, fy, 30, 0, 7); ctx.fill();
    ctx.strokeStyle = `rgba(239,138,106,${0.8 * press})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(fx, fy, 16 + (1 - press) * 16, 0, 7); ctx.stroke();
  }
  if (mode === 'swipeL' || mode === 'swipeR' || mode === 'drag') { // the path the finger takes
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 5; ctx.setLineDash([6, 8]); ctx.beginPath();
    if (mode === 'drag') { ctx.moveTo(x, y - 40); ctx.lineTo(x, y + 40); } else { ctx.moveTo(x, y); ctx.lineTo(x + (mode === 'swipeL' ? -90 : 90), y); }
    ctx.stroke(); ctx.setLineDash([]);
  }
  const s = 1 - press * 0.08;
  ctx.translate(fx, fy); ctx.scale(s, s); ctx.globalAlpha = 0.92;
  ctx.fillStyle = '#f2c9a6'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(10, 34, 15, 22, -0.25, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(1, 10, 7.5, 15, -0.15, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.ellipse(0, 1, 3.5, 2.4, 0, 0, 7); ctx.fill();
  ctx.restore();
  if (label) {
    ctx.font = font(16); const tw = ctx.measureText(label).width + 22, lx = clamp(x + 4, tw / 2 + 6, W - tw / 2 - 6), ly = y + 76;
    panel(ctx, lx - tw / 2, ly - 15, tw, 30, { fill: PAL.coral, r: 15, shadow: false });
    text(ctx, label, lx, ly + 1, { size: 16, color: '#fff', stroke: { color: PAL.cocoa, width: 3 } });
  }
}
// chevrons sliding along the leash toward your hand: "pull back / brace"
function leashArrow(ctx, w, t, col = PAL.coral) {
  const lp = w.leashPts; if (!lp) return;
  const at = (k) => { const u = 1 - k; return { x: u * u * lp.hx + 2 * u * k * lp.qx + k * k * lp.cx, y: u * u * lp.hy + 2 * u * k * lp.qy + k * k * lp.cy }; };
  for (let i = 0; i < 3; i++) {
    const k = 0.78 - (((t * 0.8) + i / 3) % 1) * 0.56, p = at(k), q = at(k - 0.04), ang = Math.atan2(q.y - p.y, q.x - p.x);
    ctx.save(); ctx.translate(p.x, p.y - 16); ctx.rotate(ang); ctx.globalAlpha = 0.9;
    ctx.fillStyle = col; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-6, -10); ctx.lineTo(-1, 0); ctx.lineTo(-6, 10); ctx.closePath(); ctx.stroke(); ctx.fill();
    ctx.restore();
  }
}
// Only when needed: what this moment wants, shown on the thing itself, and only until you do it.
function drawHints(ctx, w, L, cx) {
  const e = w.active, want = hintOf(w, e), t = w.t, hp = handPos(w, L), name = nameOf(w);
  const dogPt = () => { const b = w.dogOpts ? dogBounds(w.dog, w.dogOpts) : { x: dogX(w) - cx - 80, y: L.ground - 160, w: 160, h: 160 }; return { x: b.x + b.w * 0.5, y: b.y + b.h * 0.45 }; };
  if (w.flop && w.flop.pep === 0 && w.flop.t > 0.8) { const d = dogPt(); ghostFinger(ctx, d.x, d.y, t, 'tap', `Pep talk!`); return; }
  if (!e) {
    // a dog towing you for a while: show how to brace (the arrow sits on the leash itself)
    if (w.strainT > 0.9 && !w.hold) { leashArrow(ctx, w, t); ghostFinger(ctx, hp.x + 14, hp.y + 8, t, 'hold', 'HOLD to brace'); }
    return;
  }
  const since = e.t || 0;
  if (want === 'hold' && !w.hold && since > 0.35) { leashArrow(ctx, w, t); ghostFinger(ctx, hp.x + 14, hp.y + 8, t, 'hold', e.type === 'pull' ? 'HOLD! Brace!' : 'HOLD'); return; }
  if (want === 'tug' && since > 0.25 && !e.finish) { leashArrow(ctx, w, t, '#e0573c'); ghostFinger(ctx, hp.x + 40, hp.y + 8, t, 'swipeL', 'Swipe ← Leave it!'); return; }
  if (want === 'steer' && !w.steering && !e.hit && !e.dodged) { const d = dogPt(); ghostFinger(ctx, d.x + 20, d.y + 10, t, 'drag', 'Drag ↕ to steer'); return; }
  if (want !== 'tap') return;
  // tap targets: a find or a tossed treat, the poop, a pal in the park, your resting dog, a waving neighbour
  const it = w.items.find(i => !i.got && !i.lost);
  if (it) { ghostFinger(ctx, it.x - cx + 26, it.y - 4, t, 'tap'); return; }
  const pp = w.poops.find(q => !q.got && !q.miss && (q.drop == null || q.drop >= 1));
  if (pp) { const gx = pp.x - cx, gy = L.ground + (pp.lane || 0) * L.lane - 4; ghostFinger(ctx, gx + 6, gy, t, 'tap', 'Scoop it!'); return; }
  if (e.type === 'park' && e.phase === 'free' && e.pals && !e.chase && (e.tags || 0) < 2 && (w.t - (e.lastTapT || -9)) > 2.5) {
    let best = null; for (const p of e.pals) if (p.flee <= 0 && (!best || Math.abs(p.x - w.lead) > Math.abs(best.x - w.lead))) best = p;
    if (best) ghostFinger(ctx, HAND_X + best.x, L.ground + best.lane * L.lane - 70, t, 'tap', `Chase ${best.dog.name}!`);
    return;
  }
  if (e.type === 'bench' && e.phase === 'rest' && (e.pets || 0) < 2) { const d = dogPt(); ghostFinger(ctx, d.x, d.y - 20, t, 'tap', `Cuddle ${name}`); return; }
  if (e.type === 'ambient' && e.kind === 'wave' && !e.waved) { const x = e.wx - cx; if (x < W - 60 && x > 60) ghostFinger(ctx, x + 10, L.base - 150, t, 'tap', 'Wave back!'); }
}
const restingAt = (w) => (w.active && w.active.type === 'bench' && w.active.phase === 'rest' ? w.active : null);

function drawProps(ctx, w, L, cx) {
  for (const e of w.events) if (e.type === 'bench') { const x = e.x - cx; if (x > -200 && x < W + 200) drawBench(ctx, x - 20, L.base + 2); }
  for (const e of w.events) if (e.type === 'water') { const x = e.x - cx; if (x > -160 && x < W + 160) drawWaterBowl(ctx, x, L, e.level ?? 1, w.t); }
  // background characters: a neighbour waving over the fence, a cat on a wall, the baker / shopkeeper at their door
  for (const e of w.events) {
    if (e.type === 'ambient' && e.kind === 'wave' && e.started && !e.done && e.who) {
      const x = e.wx - cx; if (x < -100 || x > W + 100) continue;
      ctx.save(); ctx.translate(x, L.base + 4); ctx.scale(0.78, 0.78);
      drawPerson(ctx, e.who, 0, 0, w.t, { facing: -1, wave: e.waved && e.t - e.wavedT > 1.2 ? 0 : 1, talk: e.said && e.t - e.sayT < 1.6 ? 1 : 0 });
      ctx.restore();
      ctx.fillStyle = '#fffaf2'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; // a bit of garden fence in front
      for (let i = -3; i <= 3; i++) { const px = x + i * 18; ctx.beginPath(); ctx.moveTo(px - 6, L.base); ctx.lineTo(px - 6, L.base - 48); ctx.lineTo(px, L.base - 56); ctx.lineTo(px + 6, L.base - 48); ctx.lineTo(px + 6, L.base); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      ctx.fillRect(x - 64, L.base - 38, 128, 7); ctx.strokeRect(x - 64, L.base - 38, 128, 7);
      if (e.said && e.t - e.sayT < 2.6) bubble(ctx, e.waved ? 'Ha! Hello to you too!' : `${greeting()}, ${w.dog.name}!`, x, L.base - 190, 260, x);
    }
    if (e.type === 'ambient' && e.kind === 'cat' && e.started && !e.done) {
      const x = e.wx - cx; if (x < -120 || x > W + 120) continue;
      drawWall(ctx, x, L.base + 2, 150, 58);
      const hiss = e.hiss != null && e.t - e.hiss < 1.2;
      drawCritter(ctx, 'cat', x + 10 + (hiss ? -4 : 0), L.base - 66 - (hiss ? 6 : 0), w.t, { facing: -1, s: 1.35, perch: true });
      if (hiss) text(ctx, 'hsss!', x - 30, L.base - 170, { size: 18, color: PAL.terracotta, stroke: { color: '#fff', width: 5 } });
      else if (e.judged) text(ctx, 'z', x + 40, L.base - 150 - (w.t % 1) * 20, { size: 18, color: PAL.cocoa });
    }
    if (e.type === 'gift' && e.door != null) {
      const x = e.door - cx; if (x < -120 || x > W + 120) continue;
      const near = e.started && !e.done, waving = near && (e.phase === 'wave' || e.phase === 'ask');
      if (e.who === 'bramble') drawKeeper(ctx, 'bramble', x, L.base + 4, 0.72, w.t, waving ? 'wave' : near ? 'happy' : 'idle');
      else { ctx.save(); ctx.translate(x, L.base + 4); ctx.scale(0.8, 0.8); drawPerson(ctx, BAKER, 0, 0, w.t, { facing: -1, wave: waving ? 1 : 0, talk: near && e.t < 1.2 ? 1 : 0 }); ctx.restore(); if (!e.done) drawBakerHat(ctx, x, L.base + 4); }
      if (near && e.phase !== 'ask' && e.t < 2.2) bubble(ctx, e.t < 0.9 ? `${w.dog.name}! Here you go!` : e.text, x - 40, L.base - (e.who === 'bramble' ? 150 : 210), 280, x);
    }
  }
  // the critter you just spotted: in full view, staring, then off it goes
  for (const c of w.critters) {
    if (c.kind === 'bird') { drawCritter(ctx, 'bird', c.x - cx, c.y, w.t + c.x, { facing: c.fly ? 1 : -1, run: c.fly ? 1 : 0, s: 1.5 }); continue; }
    const x = c.screen ? c.sx : c.x - cx, running = c.t > (c.taunt || 0);
    drawCritter(ctx, c.kind, x, c.y, w.t, { facing: running ? 1 : -1, run: running ? 1 : 0, s: 1.45 });
    if (!running && c.t > 0.2) text(ctx, c.kind === 'cat' ? '...' : '!?', x - 10, c.y - 110, { size: 20, color: PAL.cocoa, stroke: { color: '#fff', width: 5 } });
  }
  // junction signpost while choosing a way
  if (w.active && w.active.type === 'fork') {
    const f = w.active, x = Math.min(f.x - cx + 40, W - 200);
    ctx.fillStyle = '#a77b55'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.fillRect(x - 5, L.base - 200, 10, 204); ctx.strokeRect(x - 5, L.base - 200, 10, 204);
    f.opts.forEach((o, i) => {
      const y = L.base - 186 + i * 54, sw = Math.sin(w.t * 2 + i) * 0.03, nose = f.nose === i;
      ctx.save(); ctx.translate(x, y); ctx.rotate(sw);
      ctx.font = font(17); const tw = ctx.measureText(o.label).width + 34;
      ctx.fillStyle = nose ? PAL.butter : '#fff6ea'; ctx.beginPath(); ctx.moveTo(-8, -18); ctx.lineTo(tw, -18); ctx.lineTo(tw + 16, 0); ctx.lineTo(tw, 18); ctx.lineTo(-8, 18); ctx.closePath(); ctx.fill(); ctx.stroke();
      text(ctx, o.label, tw / 2 + 2, 1, { size: 17, color: PAL.ink });
      ctx.restore();
    });
  }
  for (const e of w.events) {
    const x = e.x - cx; if (x < -140 || x > W + 140) continue;
    // a promised sparkle-paw spot: marked on the pavement as you approach, until its moment starts
    if (e.spotId && !e.hiddenSpot && (!e.started || (e.type === 'find' && !e.phase) || (e.type === 'friend' && e.phase === 'approach'))) {
      const pulse = (w.t * 1.2) % 1;
      ctx.fillStyle = 'rgba(255,217,122,0.45)'; ctx.beginPath(); ctx.ellipse(x, L.ground + 8, 54, 13, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = `rgba(200,100,74,${0.8 * (1 - pulse)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, L.ground + 8, 30 + pulse * 50, 7 + pulse * 12, 0, 0, 7); ctx.stroke();
      drawSpotIcon(ctx, x, L.ground + 6, 21, w.t + e.x, { bob: Math.sin(w.t * 4) * 5 });
      continue;
    }
    if (e.type === 'puddle') {
      const py = L.ground + (e.lane || 0) * L.lane + 6;
      ctx.fillStyle = 'rgba(80,140,190,0.6)'; ctx.beginPath(); ctx.ellipse(x, py, 84, 20, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(60,100,140,0.5)'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = 'rgba(200,235,255,0.75)'; ctx.beginPath(); ctx.ellipse(x - 20, py - 4, 28, 5, 0, 0, 7); ctx.fill();
      const rr = (w.t * 0.8) % 1; ctx.strokeStyle = `rgba(255,255,255,${0.7 * (1 - rr)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x + 24, py + 2, 8 + rr * 28, 2 + rr * 7, 0, 0, 7); ctx.stroke();
      // steering hint: arrows showing the dry way round
      if (w.active === e && !e.hit && !e.dodged) {
        const dry = (e.lane || 0) > 0.2 ? -1 : (e.lane || 0) < -0.2 ? 1 : (w.lane >= 0 ? 1 : -1);
        const ay = L.ground + dry * L.lane * 1.05, bob = Math.sin(w.t * 8) * 4;
        ctx.save(); ctx.globalAlpha = 0.85; ctx.fillStyle = '#3c7a46';
        for (let i = 0; i < 3; i++) { const ax = x - 90 + i * 60 + bob; ctx.beginPath(); ctx.moveTo(ax - 10, ay - 9); ctx.lineTo(ax + 10, ay); ctx.lineTo(ax - 10, ay + 9); ctx.closePath(); ctx.fill(); }
        ctx.restore();
      }
    } else if (e.type === 'sniff' && !e.done) {
      ctx.fillStyle = 'rgba(120,90,60,0.25)'; ctx.beginPath(); ctx.ellipse(x + 90, L.ground + 14, 30, 7, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(140,170,90,0.75)'; ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) { const wx = x + 76 + i * 14; ctx.beginPath(); ctx.moveTo(wx, L.ground + 8); ctx.bezierCurveTo(wx - 10, L.ground - 10, wx + 10, L.ground - 22 - Math.sin(w.t * 4 + i) * 4, wx, L.ground - 40); ctx.stroke(); }
    } else if (e.type === 'gross' && !e.eaten) {
      ctx.save(); ctx.translate(x, L.ground + 8); ctx.scale(1.5, 1.5); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.2;
      ctx.fillStyle = '#f0d9a6'; ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(18, 0); ctx.lineTo(0, -16); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#8cbf78'; ctx.fillRect(-12, -5, 24, 3); ctx.fillStyle = '#e0573c'; ctx.fillRect(-9, -8, 18, 2.5); ctx.restore();
      ctx.strokeStyle = 'rgba(120,150,80,0.6)'; ctx.lineWidth = 2; for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.moveTo(x - 6 + i * 12, L.ground - 18); ctx.quadraticCurveTo(x - 12 + i * 12, L.ground - 28 - Math.sin(w.t * 4 + i) * 4, x - 4 + i * 12, L.ground - 40); ctx.stroke(); }
    } else if (e.type === 'find' && !e.phase && !e.done) {
      const s = 0.8 + Math.sin(w.t * 5) * 0.25;
      ctx.fillStyle = 'rgba(120,90,60,0.3)'; ctx.beginPath(); ctx.ellipse(x, L.ground + 8, 30, 7, 0, 0, 7); ctx.fill();
      icon(ctx, 'sparkle', x, L.ground - 8, 30 * s, PAL.butter); icon(ctx, 'sparkle', x + 20, L.ground - 28, 15 * s, '#fff');
    }
  }
  for (const p of w.poops) {
    if (p.got && p.gotT >= 0.3) continue;
    const gx = p.x - cx, gy = L.ground + (p.lane || 0) * L.lane + 4;
    const y = p.drop != null && p.drop < 1 ? p.y0 + (gy - p.y0) * p.drop * p.drop : gy;
    drawPoop(ctx, gx, y, 1);
  }
}
// Drawn over the dog: the "scoop it" hint and the bag-scoop animation.
function drawPoopFx(ctx, w, L, cx) {
  for (const p of w.poops) {
    const gx = p.x - cx, gy = L.ground + (p.lane || 0) * L.lane + 4;
    if (p.got) {
      // a bag-covered hand swoops down, grabs, ties the bag and carries it back to your hand
      const k = p.gotT;
      if (k < 0.3) drawBag(ctx, gx + (1 - k / 0.3) * -40, gy - 18 - (1 - k / 0.3) * 160, 1, false, w.t);
      else if (k < 0.5) drawBag(ctx, gx, gy - 16 + Math.sin((k - 0.3) * 30) * 3, 1, true, w.t);
      else if (k < 1.1) { const u = (k - 0.5) / 0.6, e2 = u * u * (3 - 2 * u); drawBag(ctx, gx + (HAND_X + 30 - gx) * e2, gy - 16 + (L.ground - 190 - gy) * e2 - Math.sin(u * Math.PI) * 70, 1 - 0.35 * e2, true, w.t); if (!p.spark && u > 0.9) { p.spark = true; burst(w.parts, HAND_X + 30 + cx, L.ground - 190, 10, 'sparkle', true); } }
      continue;
    }
    if (p.miss || (p.drop != null && p.drop < 1)) continue;
    const pr = (w.t * 1.5) % 1; ctx.strokeStyle = `rgba(239,138,106,${1 - pr})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(gx, gy - 12, 30 + pr * 28, 0, 7); ctx.stroke();
  }
}
function drawPoop(ctx, x, y, s = 1, local = false) {
  ctx.save(); if (!local) { ctx.translate(x, y); ctx.scale(1.3 * s, 1.3 * s); }
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.fillStyle = '#7a5236';
  for (const [ox, oy, rx] of [[0, -4, 13], [0, -12, 10], [1, -19, 6]]) { ctx.beginPath(); ctx.ellipse(ox, oy, rx, 6, 0, 0, 7); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(-4, -14, 3, 1.6, -0.3, 0, 7); ctx.fill();
  ctx.restore();
}
// A green poop bag. closed = tied with a knot (and full); open = over a hand reaching down.
function drawBag(ctx, x, y, s, closed, t, icon_ = false) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.lineJoin = 'round'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
  ctx.fillStyle = '#9cc5a1';
  if (closed) {
    ctx.beginPath(); ctx.moveTo(-15, -6); ctx.quadraticCurveTo(-20, 20, 0, 22); ctx.quadraticCurveTo(20, 20, 15, -6); ctx.quadraticCurveTo(6, -12, 4, -16); ctx.lineTo(-4, -16); ctx.quadraticCurveTo(-6, -12, -15, -6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-7, -21, 6, 4, -0.5, 0, 7); ctx.ellipse(7, -21, 6, 4, 0.5, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.beginPath(); ctx.ellipse(-7, 2, 3, 8, 0.2, 0, 7); ctx.fill();
  } else {
    roundRect(ctx, -18, -24, 36, 44, 9); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-8, -24); ctx.lineTo(-6, -31); ctx.moveTo(8, -24); ctx.lineTo(6, -31); ctx.stroke();
    if (!icon_) { ctx.fillStyle = '#f2c9a6'; ctx.beginPath(); ctx.ellipse(0, -30, 12, 9, 0, 0, 7); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(-12, -18, 5, 30);
    icon(ctx, 'paw', 2, 0, 16, 'rgba(59,42,34,0.45)');
  }
  ctx.restore();
}
// The Waggle Café's water bowl on the pavement, with its little chalkboard sign.
function drawWaterBowl(ctx, x, L, level, t) {
  const sx = x + 70, sy = L.base + 6; // A-frame sign at the back of the pavement
  ctx.save(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  ctx.fillStyle = '#a77b55'; ctx.beginPath(); ctx.moveTo(sx - 30, sy); ctx.lineTo(sx - 18, sy - 78); ctx.lineTo(sx + 18, sy - 78); ctx.lineTo(sx + 30, sy); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#3f4a44'; ctx.beginPath(); ctx.moveTo(sx - 23, sy - 8); ctx.lineTo(sx - 15, sy - 70); ctx.lineTo(sx + 15, sy - 70); ctx.lineTo(sx + 23, sy - 8); ctx.closePath(); ctx.fill();
  text(ctx, 'WATER', sx, sy - 52, { size: 11, color: '#fff' }); text(ctx, 'for', sx, sy - 39, { size: 10, color: '#cfe8f5' }); text(ctx, 'DOGS', sx, sy - 26, { size: 11, color: '#fff' });
  icon(ctx, 'paw', sx, sy - 14, 9, '#ffd97a');
  // the bowl
  const by = L.ground - 2;
  ctx.fillStyle = 'rgba(59,42,34,0.18)'; ctx.beginPath(); ctx.ellipse(x, by + 6, 40, 8, 0, 0, 7); ctx.fill();
  const g = ctx.createLinearGradient(x - 34, 0, x + 34, 0); g.addColorStop(0, '#9aa7b0'); g.addColorStop(0.45, '#eef3f6'); g.addColorStop(1, '#8b98a2');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - 36, by - 16); ctx.lineTo(x - 28, by + 4); ctx.quadraticCurveTo(x, by + 9, x + 28, by + 4); ctx.lineTo(x + 36, by - 16); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#dfe7ec'; ctx.beginPath(); ctx.ellipse(x, by - 16, 36, 8, 0, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#7ab8e0'; ctx.beginPath(); ctx.ellipse(x, by - 15, 30 * (0.55 + 0.45 * level), 5.5 * (0.55 + 0.45 * level), 0, 0, 7); ctx.fill();
  const rr = (t * 0.9) % 1; ctx.strokeStyle = `rgba(255,255,255,${0.8 * (1 - rr)})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(x + 6, by - 15, 4 + rr * 16, 1 + rr * 3, 0, 0, 7); ctx.stroke();
  ctx.restore();
}
function drawBakerHat(ctx, x, by) {
  // the baker's tall white hat (on top of the cap hair style)
  const hy = by - 0.8 * 196 - 0.8 * 24;
  ctx.save(); ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(x - 18, hy); ctx.lineTo(x - 16, hy - 22); ctx.arc(x - 9, hy - 26, 11, Math.PI, Math.PI * 1.7); ctx.arc(x + 4, hy - 32, 12, Math.PI * 1.2, Math.PI * 1.9); ctx.arc(x + 14, hy - 22, 9, Math.PI * 1.4, Math.PI * 0.2); ctx.lineTo(x + 18, hy); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}
function greeting() { const h = new Date(game.now()).getHours(); return h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening'; }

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

const CHIP_X = () => W - 150;
function drawHud(ctx, w, L) {
  panel(ctx, 12, 14, W - 24, 96, { fill: 'rgba(255,246,234,0.94)', r: 22 });
  const x0 = 96, x1 = W - 40, y = 48, total = w.track.total;
  ctx.strokeStyle = 'rgba(90,61,49,0.25)'; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
  const prog = clamp(w.prog / total, 0, 1);
  ctx.strokeStyle = PAL.coral; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + (x1 - x0) * prog, y); ctx.stroke();
  for (const l of w.street.landmarks) {
    const lx = x0 + (x1 - x0) * l.x / total;
    ctx.fillStyle = l.place === 'home' ? PAL.terracotta : prog * total >= l.x ? PAL.sage : '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(lx, y, 7, 0, 7); ctx.fill(); ctx.stroke();
  }
  for (const e of w.events) if (e.spotId && !e.hiddenSpot && !e.done && e.x > w.prog) drawSpotIcon(ctx, x0 + (x1 - x0) * e.x / total, y - 4, 8, w.t + e.x, { lit: false });
  icon(ctx, 'paw', x0 + (x1 - x0) * prog, y - 1 + Math.sin(w.t * 8) * 1.5, 22, PAL.cocoa);
  icon(ctx, 'house', x1 + 2, y - 18, 16);
  text(ctx, `${fmtDist(Math.round(prog * w.routeM / 10) * 10)} of ${fmtDist(w.routeM)}`, x0, y + 30, { size: 16, align: 'left', color: PAL.cocoa });
  const n = curNeeds(w);
  const mx = W - 210;
  for (const [i, [ic, v, col]] of [['bolt', n.energy, PAL.butter], ['heart', n.fun, PAL.rose]].entries()) {
    const yy = y + 22, xx = mx + i * 96;
    icon(ctx, ic, xx, yy + 8, 18);
    ctx.fillStyle = 'rgba(90,61,49,0.18)'; roundRect(ctx, xx + 12, yy + 3, 64, 11, 5); ctx.fill();
    ctx.fillStyle = v < 20 ? PAL.coral : col; roundRect(ctx, xx + 12, yy + 3, Math.max(10, 64 * v / 100), 11, 5); ctx.fill();
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.6; roundRect(ctx, xx + 12, yy + 3, 64, 11, 5); ctx.stroke();
  }
  // finds / friends counters (the finds chip bounces when a pickup lands in it)
  const cy = 136;
  const inFlight = w.trophies.filter(tr => !tr.hit).reduce((a, tr) => a + tr.n, 0);
  const chips = [['sparkle', w.res.finds.length - inFlight, PAL.lilac], ['heart', w.res.friends.length, PAL.coral]];
  chips.forEach(([ic, v, c], i) => {
    const cx = CHIP_X() + i * 72, sc = i === 0 ? 1 + w.chipBump * 0.35 : 1;
    ctx.save(); ctx.translate(cx + 31, cy); ctx.scale(sc, sc); ctx.translate(-cx - 31, -cy);
    panel(ctx, cx, cy - 18, 62, 36, { fill: i === 0 && w.chipBump > 0 ? PAL.butter : 'rgba(255,255,255,0.9)', r: 18, shadow: false });
    icon(ctx, ic, cx + 18, cy, 20, c); text(ctx, String(v), cx + 44, cy + 1, { size: 19 });
    ctx.restore();
  });
  ui.button(ctx, { id: 'walk_end', x: 22, y: 26, w: 60, h: 60, icon: 'back', style: 'secondary', onTap: confirmEnd });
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

// Pickups: pop up big in the middle with their name, then fly into the finds counter.
function drawTrophies(ctx, w) {
  for (const tr of w.trophies) {
    const t = tr.t, cx = W / 2, cy = 300;
    let x, y, s, a = 1;
    if (t < 0.35) { const k = t / 0.35, e = 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2); x = tr.x0 + (cx - tr.x0) * k; y = tr.y0 + (cy - tr.y0) * k - Math.sin(k * Math.PI) * 60; s = 1.4 + 2.2 * e; }
    else if (t < 0.95) { x = cx; y = cy + Math.sin((t - 0.35) * 8) * 4; s = 3.6 + Math.sin((t - 0.35) * 10) * 0.1; }
    else { const k = Math.min(1, (t - 0.95) / 0.5), e = k * k; x = cx + (CHIP_X() + 18 - cx) * e; y = cy + (136 - cy) * e - Math.sin(k * Math.PI) * 40; s = 3.6 - 3.0 * e; a = 1 - Math.max(0, k - 0.85) * 6; }
    ctx.save(); ctx.globalAlpha = Math.max(0, a);
    if (t > 0.2 && t < 1.05) {
      const ga = Math.min(1, (t - 0.2) * 6, (1.05 - t) * 8);
      ctx.save(); ctx.globalAlpha = ga * 0.9; ctx.translate(cx, cy); ctx.rotate(t * 1.5);
      ctx.fillStyle = 'rgba(255,217,122,0.55)'; for (let i = 0; i < 10; i++) { ctx.rotate(Math.PI / 5); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-14, -130); ctx.lineTo(14, -130); ctx.closePath(); ctx.fill(); }
      ctx.restore();
      ctx.fillStyle = `rgba(255,246,234,${0.95 * ga})`; ctx.beginPath(); ctx.arc(cx, cy, 70, 0, 7); ctx.fill();
    }
    drawItemArt(ctx, tr.id, x, y, s);
    if (t > 0.3 && t < 1.0) {
      const ta = Math.min(1, (t - 0.3) * 6, (1.0 - t) * 8);
      ctx.globalAlpha = ta;
      const label = `${itemName(tr.id)}${tr.n > 1 ? ' x' + tr.n : ''}!`;
      ctx.font = font(30); const tw = ctx.measureText(label).width + 50;
      panel(ctx, cx - tw / 2, cy + 82, tw, 52, { fill: PAL.butter, r: 26 });
      text(ctx, label, cx, cy + 109, { size: 30, color: PAL.ink });
    }
    ctx.restore();
  }
}

// The road band below the kerb is your leash hand: hold, tug, steer and tap, with a mini-map of the route.
function drawPad(ctx, w, L, choice) {
  const top = L.pad + 4, bh = H - top - 10;
  const mh = Math.min(bh - 16, 230), mw = Math.round(mh * town.MAP_W / town.MAP_H);
  const mx = W - 18 - mw, my = top + (bh - mh) / 2;
  panel(ctx, 10, top, W - 20, bh, { fill: 'rgba(255,246,234,0.95)', r: 24 });
  drawMiniMap(ctx, w, mx, my, mw, mh);
  const x0 = 26, x1 = mx - 14, pw = x1 - x0;
  const chH = Math.min(58, Math.max(44, bh * 0.22)), chY = top + 12;
  const e = w.active, def = e ? EV[e.type] : null;
  // prompt (choices put their buttons here instead)
  const nm = nameOf(w), bowlAhead = w.events.some(v => v.type === 'water' && !v.started);
  const soft = w.ending ? 'Home sweet home!' : w.offLeash ? '' : w.stopT > 0.4 ? `Stopped for a sniff. Let go to walk on` : w.hurry > 0 ? 'Hurrying! Swipe → again to keep it up'
    : w.pullW > 0.4 && !w.hold ? `${nm} is pulling you along! HOLD to brace` : w.hold && w.pullW > 0.25 ? `Bracing... ${nm} eases off` : w.thirsty ? `${nm} is panting. ${bowlAhead ? 'Water bowl at the Waggle Café ahead!' : 'A drink at home soon!'}`
    : w.tired ? `${nm} is tired: nice and easy now` : w.t < 9 && !w.interacted ? `Walking ${nm}... HOLD to stop, swipe → to hurry` : `Walking ${nm} around ${town.TOWN_NAME}`;
  const msg = choice ? '' : (w.prompt || soft);
  const strong = !!w.prompt && !choice;
  if (msg) {
    ctx.font = font(strong ? 20 : 17);
    const lines = []; let line = '';
    for (const wd of msg.split(' ')) { const t = line ? line + ' ' + wd : wd; if (ctx.measureText(t).width > pw - 16 && line) { lines.push(line); line = wd; } else line = t; }
    lines.push(line);
    const lh = strong ? 25 : 22, ph = lines.length * lh + 16, py = top + 12;
    if (strong) { const pulse = 1 + Math.sin(w.t * 6) * 0.02; ctx.save(); ctx.translate(x0 + pw / 2, py + ph / 2); ctx.scale(pulse, pulse); ctx.translate(-x0 - pw / 2, -py - ph / 2); panel(ctx, x0, py, pw, ph, { fill: PAL.butter, r: 16, shadow: false }); }
    lines.slice(0, 3).forEach((l, i) => text(ctx, l, x0 + pw / 2, py + 8 + lh / 2 + i * lh, { size: strong ? 20 : 17, color: strong ? PAL.ink : PAL.cocoa, maxWidth: pw - 12 }));
    if (strong) ctx.restore();
  }
  // event meter, along the bottom of the pad (the leash controls are taught on the dog and leash itself)
  const m = def && def.meter ? def.meter(w, e) : null;
  const gauge = !choice && !w.offLeash && !restingAt(w) && !w.ending;
  if (m) {
    const my2 = top + bh - 42, v = clamp(m.v, 0, 1);
    text(ctx, m.label, x0 + 4, my2 - 2, { size: 16, align: 'left', color: PAL.cocoa });
    ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, x0 + 4, my2 + 10, pw - 8, 16, 8); ctx.fill();
    ctx.fillStyle = m.col; roundRect(ctx, x0 + 4, my2 + 10, Math.max(16, (pw - 8) * v), 16, 8); ctx.fill();
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.6; roundRect(ctx, x0 + 4, my2 + 10, pw - 8, 16, 8); ctx.stroke();
  }
  if (gauge && (!m || bh > 190)) {
    // a live leash gauge: slack ... taut, and "Bracing!" while you HOLD against a pull
    const gy = top + bh - (m ? 82 : 30), gw = pw - 8, k = clamp(w.tens * 0.45 + (w.strain || 0) * 0.55, 0, 1);
    text(ctx, w.hold ? (w.pullW > 0.25 ? 'Bracing!' : 'Holding') : (w.strain || 0) > 0.4 ? 'Leash: pulling!' : k > 0.2 ? 'Leash: tight' : 'Leash: slack', x0 + 4, gy - 14, { size: 15, align: 'left', color: w.hold ? '#3c7a46' : k > 0.6 ? PAL.terracotta : PAL.cocoa });
    ctx.fillStyle = 'rgba(90,61,49,0.12)'; roundRect(ctx, x0 + 4, gy, gw, 12, 6); ctx.fill();
    const grad = ctx.createLinearGradient(x0, 0, x0 + gw, 0); grad.addColorStop(0, '#9cc5a1'); grad.addColorStop(0.6, PAL.butter); grad.addColorStop(1, '#e0573c');
    ctx.fillStyle = grad; roundRect(ctx, x0 + 4, gy, Math.max(12, gw * k), 12, 6); ctx.fill();
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.5; roundRect(ctx, x0 + 4, gy, gw, 12, 6); ctx.stroke();
  }
  // finger feedback
  if (w.finger) {
    ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = w.hold ? PAL.coral : PAL.butter;
    ctx.beginPath(); ctx.arc(w.finger.x, w.finger.y, 26 + Math.sin(w.t * 10) * 2, 0, 7); ctx.fill(); ctx.restore();
  }
  return { x0, x1, top, bh, chY, chH };
}
function drawMiniMap(ctx, w, x, y, mw, mh) {
  // zoomed to the drawn loop (with a margin), so the route, the dog dot and the "?" spots read clearly
  const pts = w.mm;
  if (!w.mmBox) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const pad = 46, bw = Math.max(x1 - x0 + pad * 2, (y1 - y0 + pad * 2) * mw / mh), bh = Math.max(y1 - y0 + pad * 2, bw * mh / mw);
    w.mmBox = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, s: Math.min(mw / bw, mh / bh) };
  }
  const B = w.mmBox, s = B.s, ox = x + mw / 2 - B.cx * s, oy = y + mh / 2 - B.cy * s;
  const P = (p) => ({ x: ox + p.x * s, y: oy + p.y * s });
  ctx.save();
  ctx.fillStyle = '#fbf1dd'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; roundRect(ctx, x, y, mw, mh, 12); ctx.fill(); ctx.stroke();
  ctx.save(); roundRect(ctx, x, y, mw, mh, 12); ctx.clip();
  ctx.save(); ctx.translate(ox, oy); ctx.scale(s, s);
  ctx.fillStyle = '#bfe3f2'; ctx.beginPath(); ctx.moveTo(town.MAP_W + 200, -100); for (let yy = -100; yy <= town.MAP_H + 100; yy += 20) ctx.lineTo(town.coastX(yy) + 10, yy); ctx.lineTo(town.MAP_W + 200, town.MAP_H + 100); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(156,197,161,0.55)'; ctx.beginPath(); ctx.ellipse(128, 318, 92, 62, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(90,61,49,0.18)'; ctx.lineWidth = 6 / s; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [a, b] of town.EDGES) { ctx.beginPath(); for (let k = 0; k <= 8; k++) { const p = town.edgePoint(a, b, k / 8); k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); } ctx.stroke(); }
  const lw = 7 / s;
  ctx.strokeStyle = 'rgba(239,138,106,0.6)'; ctx.lineWidth = lw; ctx.setLineDash([lw * 1.2, lw * 0.9]); ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = '#c8644a'; ctx.lineWidth = lw; ctx.beginPath();
  let started = false; for (const p of pts) { if (p.d > w.prog) break; started ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); started = true; }
  const here = mmAt(pts, w.prog); if (started) ctx.lineTo(here.x, here.y); ctx.stroke();
  // choosing a way at a junction: both branches, the one the nose likes glowing
  const fk = w.active && w.active.type === 'fork' && !w.active.finish ? w.active : null;
  if (fk) fk.opts.forEach((o, i) => {
    ctx.strokeStyle = i === fk.nose ? 'rgba(255,217,122,0.9)' : 'rgba(255,255,255,0.9)'; ctx.lineWidth = lw * 2.2; ctx.setLineDash([]);
    const line = () => { ctx.beginPath(); for (let k = 1; k < o.path.length; k++) for (let j = 0; j <= 10; j++) { const q = town.edgePoint(o.path[k - 1], o.path[k], j / 10); (k === 1 && j === 0) ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y); } };
    line(); ctx.stroke();
    ctx.strokeStyle = i === 0 ? PAL.coral : '#5f9e54'; ctx.lineWidth = lw; ctx.setLineDash([lw * 1.4, lw]); line(); ctx.stroke(); ctx.setLineDash([]);
  });
  ctx.restore();
  if (fk) fk.opts.forEach((o, i) => {
    const q = P(town.edgePoint(o.path[0], o.path[1], 0.75));
    ctx.font = font(12); const tw = ctx.measureText(o.label).width + 14;
    panel(ctx, clamp(q.x - tw / 2, x + 4, x + mw - tw - 4), q.y - 10, tw, 20, { fill: i === fk.nose ? PAL.butter : '#fff', r: 10, shadow: false });
    text(ctx, o.label, clamp(q.x, x + 4 + tw / 2, x + mw - 4 - tw / 2), q.y, { size: 12, color: PAL.ink });
  });
  // places on the route, home, and upcoming "?" spots (screen space: crisp and finger-sized)
  for (const l of w.street.landmarks) { if (l.place === 'home') continue; const p = P(mmAt(pts, l.x)); ctx.fillStyle = l.x <= w.prog ? PAL.sage : '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, 7); ctx.fill(); ctx.stroke(); }
  const hp = P(town.NODES[town.HOME]); icon(ctx, 'house', hp.x, hp.y - 4, 20);
  for (const e of w.events) if (e.spotId && !e.hiddenSpot && !e.done && e.x > w.prog) {
    const p = P(mmAt(pts, e.x));
    drawSpotIcon(ctx, p.x, p.y, 10, w.t + e.x, { bob: Math.sin(w.t * 4 + e.x) * 2 });
  }
  const d = P(here), pr = 1 + Math.sin(w.t * 6) * 0.12;
  ctx.fillStyle = 'rgba(239,138,106,0.35)'; ctx.beginPath(); ctx.arc(d.x, d.y, 16 * pr, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(d.x, d.y, 10, 0, 7); ctx.fill(); ctx.stroke();
  icon(ctx, 'paw', d.x, d.y, 13, PAL.terracotta);
  ctx.restore();
  // label
  panel(ctx, x + 8, y + 6, 74, 24, { fill: 'rgba(255,255,255,0.92)', r: 12, shadow: false });
  text(ctx, 'My loop', x + 45, y + 18, { size: 13, color: PAL.cocoa });
  ctx.restore();
}

function drawPal(ctx, w, L, p, e) {
  const y = L.ground + p.lane * L.lane - (p.flee > 0 ? Math.abs(Math.sin(p.t * 12)) * 16 : 0);
  if (e && e.phase === 'free' && !p.leaving) {
    // which dogs you can tap: a ring on the grass, a name tag; the one being chased gets a red marker
    const gx = HAND_X + p.x, gy = L.ground + p.lane * L.lane + 6, chased = e.chase === p, pr = (w.t * 1.4 + p.t) % 1;
    ctx.save();
    ctx.fillStyle = chased ? 'rgba(224,87,60,0.28)' : 'rgba(255,217,122,0.45)'; ctx.beginPath(); ctx.ellipse(gx, gy, 70, 16, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = chased ? '#e0573c' : `rgba(200,100,74,${0.9 * (1 - pr)})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(gx, gy, chased ? 70 : 50 + pr * 40, chased ? 16 : 11 + pr * 9, 0, 0, 7); ctx.stroke();
    const bb = dogBounds(p.dog, { x: gx, y: gy - 6, scale: NPC_SCALE, facing: p.face, pose: 'run', now: game.now() });
    ctx.font = font(20); const tw = ctx.measureText(p.dog.name).width + 26, ty = bb.y - 26 - Math.sin(w.t * 4 + p.t) * 4;
    panel(ctx, gx - tw / 2, ty - 16, tw, 32, { fill: chased ? '#e0573c' : '#fff', r: 16, shadow: false });
    text(ctx, p.dog.name, gx, ty + 1, { size: 20, color: chased ? '#fff' : PAL.ink });
    ctx.restore();
  }
  const moving = p.bow <= 0;
  drawDog(ctx, p.dog, { x: HAND_X + p.x, y, scale: NPC_SCALE, facing: p.face, pose: p.bow > 0 ? 'bow' : moving ? 'run' : 'stand', t: w.t * 1.2 + p.t, expression: 'excited', tailWag: 1, lookAt: { x: dogX(w) - camX(w), y: dogY(w, L) - 60 }, now: game.now(), key: 'pal_' + p.n.id });
}

function drawWalk(ctx) {
  const w = S.w, now = game.now(), tod = timeOfDay(now);
  let cx = camX(w);
  ctx.save();
  if (w.shake > 0) ctx.translate(Math.sin(w.t * 60) * w.shake * 10, Math.cos(w.t * 47) * w.shake * 5);
  // zoomed out over the park field: the plain scene fills the margins, then the wide view is drawn smaller
  const z = w.zoom, Lz = layout(H), off = z < 1 ? (W / z - W) / 2 : 0;
  w.zoomT = { z, ax: W / 2, ay: Lz.curb };
  const vTop = z < 1 ? Lz.curb - Lz.curb / z - 2 : 0, vBot = z < 1 ? Lz.curb + (H - Lz.curb) / z + 2 : null;
  if (z < 1) { ctx.translate(W / 2, Lz.curb); ctx.scale(z, z); ctx.translate(-W / 2, -Lz.curb); }
  ctx.save(); ctx.translate(-off, 0); setViewWidth(W + 2 * off, vTop, vBot);
  const L = drawStreetBack(ctx, w.street, cx - off, w.t, tod, H);
  setViewWidth(); ctx.restore();
  drawProps(ctx, w, L, cx);
  for (const k of w.walkers) drawWalker(ctx, w, L, k, cx);
  const rest = restingAt(w);
  let ownerHand = null;
  if (rest) ownerHand = drawSeatedOwner(ctx, rest.x - 20 - 40 - cx, L.base + 2, w.t, { pet: rest.petT && w.t - rest.petT < 1 ? 1 : 0.3 });
  // off-leash pals (behind our dog if further back)
  const pals = w.active && w.active.type === 'park' && w.active.pals ? w.active.pals : [];
  for (const p of pals) if (p.lane < w.lane) drawPal(ctx, w, L, p, w.active);
  // our dog (1.5x bigger, gait locked to the ground speed)
  const dx = HAND_X + w.lead + (w.playOff || 0);
  const pant = w.thirsty && (w.pose === 'stand' || w.pose === 'walk' || w.pose === 'sit') ? Math.sin(w.t * 17) * 1.4 : 0;
  const dogOpts = { x: dx, y: dogY(w, L) + pant, scale: w.scale, facing: w.playOff ? (Math.cos(w.t * 3.2) > 0 ? 1 : -1) : w.facing, pose: w.pose, t: w.gaitT,
    expression: w.expr, tailWag: w.wag, lookAt: w.look, dirty: w.dirt, now };
  w.dogOpts = dogOpts;
  if (!w.offLeash && w.facing === 1 && w.pose !== 'dig') { const a = dogAnchors(w.dog, dogOpts); w.snout += (a.mouth.x - dx - w.snout) * 0.2; }
  if (w.squat > 0) {
    // poop squat: the sit pose with the rump lifted off the pavement (pivot on the front paws), trembling a little
    const b = dogBounds(w.dog, dogOpts), px = dx + b.w * 0.28, py = dogOpts.y;
    ctx.save(); ctx.translate(px + Math.sin(w.t * 45) * 1.2 * w.squat, py); ctx.rotate(0.15 * w.squat); ctx.translate(-px, -py);
    drawDog(ctx, w.dog, dogOpts); ctx.restore();
    if (Math.sin(w.t * 3) > 0.2) for (const k of [0, 1]) { const a = dogAnchors(w.dog, dogOpts); ctx.strokeStyle = 'rgba(90,61,49,0.6)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(a.head.x + 30 + k * 12, a.head.y - 20 - k * 8); ctx.lineTo(a.head.x + 40 + k * 14, a.head.y - 34 - k * 10); ctx.stroke(); }
  } else if (Math.abs(w.lean) > 0.004) {
    // leaning into the pull (chest down, hind legs pushing) or reined back up by a braced leash
    const b = dogBounds(w.dog, dogOpts), px = dx - b.w * 0.3, py = dogOpts.y;
    w.leanPivot = { x: px, y: py, a: w.lean };
    ctx.save(); ctx.translate(px, py); ctx.rotate(w.lean); ctx.translate(-px, -py); drawDog(ctx, w.dog, dogOpts); ctx.restore();
  } else drawDog(ctx, w.dog, dogOpts);
  if (Math.abs(w.lean) <= 0.004 || w.squat > 0) w.leanPivot = null;
  for (const p of pals) if (p.lane >= w.lane) drawPal(ctx, w, L, p, w.active);
  // items on the ground / in flight
  for (const it of w.items) {
    if (it.got) continue;
    const x = it.x - cx, y = it.y;
    if (it.lost) ctx.globalAlpha = Math.max(0, 1 - it.lostT / 1.4);
    const s = 1.9 + (it.landed && !it.lost ? Math.sin(w.t * 6) * 0.1 : 0);
    if (it.landed && !it.lost) {
      ctx.fillStyle = 'rgba(255,217,122,0.5)'; ctx.beginPath(); ctx.arc(x, y - 16, 44 + Math.sin(w.t * 5) * 5, 0, 7); ctx.fill();
      // countdown ring: tap before it runs out
      const life = it.gift ? 3 : 3.6, k = clamp(1 - (w.t - it.born) / life, 0, 1);
      ctx.strokeStyle = k < 0.35 ? PAL.terracotta : '#fff'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(x, y - 16, 52, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke();
    }
    ctx.save(); ctx.translate(x, y - 16); if (it.lost) ctx.rotate(it.lostT * 9); drawItemArt(ctx, it.id, 0, 0, s); ctx.restore();
    ctx.globalAlpha = 1;
  }
  drawPoopFx(ctx, w, L, cx);
  if (rest) { const c = collarOf(w, dogOpts); leashLine(ctx, ownerHand.x, ownerHand.y, c.x, c.y); }
  else drawHandAndLeash(ctx, w, L, dogOpts);
  ctx.save(); ctx.translate(-off, 0); setViewWidth(W + 2 * off, vTop, vBot);
  drawStreetFront(ctx, w.street, cx - off, w.t, tod, H);
  setViewWidth(); ctx.restore();
  for (const p of w.parts) {
    const x = p.world ? p.x - cx : p.x, a = Math.max(0, Math.min(1, p.life / p.max * 1.6));
    ctx.save(); ctx.globalAlpha = a;
    if (p.kind === 'text') { /* drawn by drawFloaters */ }
    else if (p.kind === 'heart') icon(ctx, 'heart', x, p.y, 26);
    else if (p.kind === 'sparkle') icon(ctx, 'sparkle', x, p.y, 20, PAL.butter);
    else if (p.kind === 'drop') { ctx.fillStyle = '#7ab8e0'; ctx.beginPath(); ctx.arc(x, p.y, 5.5, 0, 7); ctx.fill(); }
    else if (p.kind === 'dirt') { ctx.fillStyle = '#8a6040'; ctx.beginPath(); ctx.arc(x, p.y, 5, 0, 7); ctx.fill(); }
    else if (p.kind === 'dust') { ctx.fillStyle = 'rgba(220,200,170,0.8)'; ctx.beginPath(); ctx.arc(x, p.y, 12 + (1 - p.life / p.max) * 16, 0, 7); ctx.fill(); }
    else if (p.kind === 'leaf') { ctx.translate(x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.col; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-11, 0); ctx.quadraticCurveTo(0, -9, 11, 0); ctx.quadraticCurveTo(0, 9, -11, 0); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.stroke(); }
    else if (p.kind === 'puff') { const k = 1 - p.life / p.max; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, p.y, 5 + k * 8, -1.2, 1.2); ctx.stroke(); }
    else if (p.kind === 'ring') { ctx.strokeStyle = PAL.coral; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(x, p.y, 20 + (1 - p.life / p.max) * 30, 7 + (1 - p.life / p.max) * 8, 0, 0, 7); ctx.stroke(); }
    ctx.restore();
  }
  drawHints(ctx, w, L, cx);
  ctx.restore();
  drawFloaters(ctx, w, cx);
  drawHud(ctx, w, L);

  // event UI: choices (neighbour chat / park / bench / junction / Market Lane) sit at the top of the leash pad;
  // the leash controls under them keep working the whole time
  const e = w.active;
  const choice = e && ((e.type === 'friend' && e.phase === 'chat') || (e.type === 'park' && e.phase === 'ask') || (e.type === 'bench' && e.phase === 'ask') || (e.type === 'fork' && !e.finish) || (e.type === 'gift' && e.phase === 'ask'));
  const pad = drawPad(ctx, w, L, choice);
  if (choice) {
    const bw = (pad.x1 - pad.x0 - 10) / 2, bhh = pad.chH, y1 = pad.chY, xA = pad.x0, xB = pad.x0 + bw + 10;
    const two = (a, b) => { ui.button(ctx, { x: xA, y: y1, w: bw, h: bhh, size: 18, ...a }); ui.button(ctx, { x: xB, y: y1, w: bw, h: bhh, size: 18, style: 'secondary', ...b }); };
    if (e.type === 'friend') {
      const k = e.walker, px = k.x - cx;
      bubble(ctx, `${k.npc.name}: "${k.known ? k.npc.lines[1] : k.npc.lines[0]}"`, px - 40, L.ground - 270, 340, px);
      two({ id: 'walk_play', label: 'Play!', icon: 'heart', onTap: () => { e.phase = 'play'; e.at = e.t; audio.play('bark'); countFriend(w, e); } },
        { id: 'walk_bye', label: 'Wave bye', onTap: () => { e.phase = 'bye'; } });
    } else if (e.type === 'park') {
      bubble(ctx, `${e.place}! The off-leash field is open and other dogs are playing. Let ${w.dog.name} run free?`, W / 2, L.ground - 250, 420, dx);
      two({ id: 'walk_offleash', label: 'Off-leash!', icon: 'bolt', onTap: () => { e.phase = 'free'; e.at = e.t; w.prompt = `Tap a dog to chase it, or tap the grass to zoom!`; audio.play('bark'); } },
        { id: 'walk_skip', label: 'Keep going', onTap: () => { e.finish = true; } });
    } else if (e.type === 'bench') {
      bubble(ctx, `A bench at ${e.place}. Sit and rest a moment together?`, W / 2, L.ground - 250, 400, dx);
      two({ id: 'walk_rest', label: 'Rest', icon: 'star', onTap: () => { e.phase = 'rest'; e.at = e.t; w.prompt = `Tap ${w.dog.name} for a cuddle`; audio.play('pant'); } },
        { id: 'walk_skip', label: 'Keep going', onTap: () => { e.finish = true; } });
    } else if (e.type === 'fork') {
      const [A, B] = e.opts;
      bubble(ctx, `Which way? ${A.label} or ${B.label}? ${w.dog.name}'s nose says ${e.opts[e.nose].label}!`, W / 2, L.ground - 290, 420, dx + 60);
      e.opts.forEach((o, i) => {
        ui.button(ctx, { id: 'walk_fork' + i, x: i ? xB : xA, y: y1, w: bw, h: bhh, size: 18, label: o.label, icon: e.nose === i ? 'paw' : 'map', style: e.nose === i ? undefined : 'secondary', onTap: () => takeFork(w, e, i) });
      });
    } else if (e.type === 'gift') {
      bubble(ctx, `Pop into Market Lane after the walk? We've got treats, toys and comfy beds!`, W / 2, L.ground - 300, 420, e.door - cx);
      two({ id: 'walk_market', label: 'After the walk!', icon: 'bag', onTap: () => { w.shopAfter = true; e.finish = true; floater(w, 'See you soon!', e.door, L.base - 150, '#3c7a46'); audio.play('coin'); } },
        { id: 'walk_nomarket', label: 'Not today', onTap: () => { e.finish = true; } });
    }
  }
  drawTrophies(ctx, w);
}

function confirmEnd() {
  if (S.mode !== 'walk' || ui.dialogStack.length) return;
  ui.dialog({ title: 'Head home early?', body: `${S.w.dog.name} will be a little disappointed, but you keep everything found so far.`, h: 300,
    buttons: [{ label: 'Keep walking' }, { id: 'home', label: 'Head home', onTap: () => finishWalk(true) }] });
}

// ===================================================================== SUMMARY
// Honest care reminders, but only about what this walk did (d = change in each need during the walk).
function walkAlerts(dog, d, r) {
  const n = dog.needs, out = [];
  if (n.thirst < 30 && d.thirst < -3) out.push(['water', r.drank ? 'Still thirsty after the walk: water bowl!' : 'Thirsty after the walk: water bowl!', '#3d7fae']);
  if (n.energy < 20 && d.energy < -3) out.push(['bed', 'Tired paws from the walk: nap time', '#7a62a8']);
  if (n.clean < 40 && (r.splashes > 0 || r.eaten > 0) && d.clean < (r.splashes ? -4 : -8)) out.push(['bath', r.splashes ? 'Muddy from the puddles: bath time' : 'Grubby snout from street snacks: bath time', '#8a6040']);
  return out;
}
function lineWrap(ctx, str, maxW) {
  const lines = []; let line = '';
  for (const wd of str.split(' ')) { const t = line ? line + ' ' + wd : wd; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = wd; } else line = t; }
  if (line) lines.push(line);
  return lines;
}
function drawSummary(ctx) {
  const s = S.sum; s.t += 1 / 60;
  const tod = timeOfDay(game.now());
  const L = drawStreetBack(ctx, s.street, s.street.total - HAND_X - 190, game.time, tod, H);
  drawDog(ctx, s.dog, { x: W / 2 + 140, y: L.ground, scale: DOG_SCALE, facing: -1, pose: 'sit', t: game.time, expression: 'blissful', tailWag: 1, now: game.now() });
  drawStreetFront(ctx, s.street, s.street.total - HAND_X - 190, game.time, tod, H);
  ctx.fillStyle = 'rgba(59,42,34,0.35)'; ctx.fillRect(0, 0, W, H);
  const k = Math.min(1, s.t * 3), ease = 1 - Math.pow(1 - k, 3);
  const counts = {}; for (const f of s.finds) counts[f] = (counts[f] || 0) + 1;
  const findList = Object.entries(counts), findRows = Math.max(1, Math.ceil(findList.length / 2)) + (s.lost ? 1 : 0);
  const cw = 500, valW = cw - 200;
  ctx.font = font(18);
  const visited = s.places.length ? lineWrap(ctx, s.places.join(', '), valW) : [];
  const friendsL = lineWrap(ctx, s.friends.length ? s.friends.join(', ') : 'nobody out today', valW);
  const extraLines = Math.max(0, visited.length - 1) + Math.max(0, friendsL.length - 1);
  const nRows = 1 + (s.places.length ? 1 : 0) + (s.scooped || s.missed ? 1 : 0) + (s.heel || s.dragged ? 1 : 0) + (s.tags ? 1 : 0) + (s.nose ? 1 : 0), nD = 4 + (s.d.clean < -4 ? 1 : 0);
  const extras = [];
  if (s.shopAfter) extras.push({ id: 'walk_to_market', label: 'Market Lane', icon: 'bag', onTap: () => { S.mode = 'map'; S.sum = null; game.go('shop'); } });
  if (s.alerts.length) extras.push({ id: 'walk_to_care', label: 'Care at home', icon: 'house', onTap: () => { S.mode = 'map'; S.sum = null; game.go('home'); } });
  const full = 236 + 34 + findRows * 50 + nRows * 34 + extraLines * 24 + 6 + nD * 32 + s.alerts.length * 40 + 50 + 100 + (extras.length ? 66 : 0);
  const ch = Math.min(H - 30, full), cx = (W - cw) / 2, cy = (H - ch) / 2 + 10 + (1 - ease) * 80;
  const squeeze = full > H - 30 ? (H - 30 - full) / Math.max(1, nRows + nD + s.alerts.length) : 0; // tall summaries tighten up on short phones
  ctx.save(); ctx.globalAlpha = ease;
  panel(ctx, cx, cy, cw, ch, { fill: PAL.cream, r: 28 });
  // ribbon header
  ctx.fillStyle = PAL.coral; roundRect(ctx, cx + 40, cy - 22, cw - 80, 58, 18); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.stroke();
  text(ctx, s.early ? 'Home a bit early' : 'Back home!', W / 2, cy + 8, { size: 30, color: '#fff' });
  // dog portrait
  ctx.fillStyle = '#fde9cf'; ctx.beginPath(); ctx.arc(cx + 104, cy + 140, 78, 0, 7); ctx.fill();
  drawDog(ctx, s.dog, { x: cx + 100, y: cy + 206, scale: 1.0, facing: 1, pose: 'sit', t: game.time, expression: s.alerts.length ? 'sleepy' : 'blissful', tailWag: 1, now: game.now() });
  for (let i = 0; i < 3; i++) icon(ctx, 'heart', cx + 168 + i * 4, cy + 120 - i * 26 + Math.sin(game.time * 3 + i) * 5, 16 + i * 3);
  text(ctx, s.dog.name, cx + 290, cy + 70, { size: 28, color: PAL.terracotta });
  text(ctx, `walked ${fmtDist(s.dist)}`, cx + 290, cy + 104, { size: 22, color: PAL.ink });
  text(ctx, `Walk #${s.dog.stats.walks}`, cx + 290, cy + 134, { size: 17, color: PAL.cocoa, weight: 700 });
  panel(ctx, cx + 200, cy + 154, 180, 48, { fill: PAL.butter, r: 24, shadow: false });
  icon(ctx, 'paw', cx + 224, cy + 178, 22); text(ctx, `+${s.pp} Paw Points`, cx + 304, cy + 179, { size: 19, maxWidth: 140 });

  let y = cy + 236;
  const rowH = 34 + squeeze;
  const row = (label, val, col) => {
    const lines = Array.isArray(val) ? val : [val];
    text(ctx, label, cx + 34, y, { size: 19, align: 'left', color: PAL.cocoa });
    lines.forEach((l, i) => text(ctx, l, cx + cw - 34, y + i * 24, { size: 18, align: 'right', color: col || PAL.ink, maxWidth: valW }));
    y += rowH + (lines.length - 1) * 24;
  };
  text(ctx, `Finds (${s.finds.length})`, cx + 34, y, { size: 19, align: 'left', color: PAL.cocoa });
  y += 34;
  if (findList.length) {
    findList.forEach(([id, n], i) => {
      const col = i % 2, fx = cx + 24 + col * (cw - 48) / 2, fy = y + Math.floor(i / 2) * 50, cwid = (cw - 48) / 2 - 8;
      ctx.fillStyle = 'rgba(199,182,232,0.28)'; roundRect(ctx, fx, fy - 22, cwid, 44, 14); ctx.fill();
      drawItemArt(ctx, id, fx + 26, fy, 0.95);
      text(ctx, itemName(id) + (n > 1 ? ` x${n}` : ''), fx + 50, fy + 1, { size: 17, align: 'left', color: PAL.ink, maxWidth: cwid - 56 });
    });
    y += Math.ceil(findList.length / 2) * 50;
  } else { text(ctx, 'Nothing picked up this time', cx + 34, y, { size: 17, align: 'left', color: '#9a8a80' }); y += 50; }
  if (s.lost) { text(ctx, `${s.lost} find${s.lost === 1 ? '' : 's'} rolled away (tap faster!)`, cx + 34, y - 8, { size: 16, align: 'left', color: PAL.terracotta }); y += 42; }
  row('Friends met', friendsL);
  if (visited.length) row('Visited', visited);
  if (s.nose) row('Followed the nose', `${s.nose} time${s.nose === 1 ? '' : 's'}`, '#3c7a46');
  if (s.scooped || s.missed) row('Good citizen', s.missed ? `${s.scooped} scooped, ${s.missed} missed` : `${s.scooped} scooped!`, s.missed ? PAL.terracotta : '#3c7a46');
  if (s.tags) row('Park chase', `${s.tags} tag${s.tags === 1 ? '' : 's'} with new pals`, '#3c7a46');
  if (s.heel || s.dragged) row('Leash manners', [s.heel ? `${s.heel} good heel${s.heel === 1 ? '' : 's'}` : '', s.dragged ? `pulled ahead ${s.dragged}x` : ''].filter(Boolean).join(', '), s.dragged > s.heel ? PAL.terracotta : '#3c7a46');
  y += 6;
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
    y += 32 + squeeze;
  }
  // care alerts: never pretend everything is fine
  for (const [ic, msg, col] of s.alerts) {
    const pulse = 1 + Math.sin(game.time * 5) * 0.02;
    ctx.save(); ctx.translate(W / 2, y + 4); ctx.scale(pulse, pulse); ctx.translate(-W / 2, -y - 4);
    panel(ctx, cx + 30, y - 14, cw - 60, 36, { fill: '#fde3d8', r: 18, border: PAL.terracotta, shadow: false });
    icon(ctx, ic, cx + 54, y + 4, 24, col);
    text(ctx, msg, cx + 74, y + 5, { size: 18, align: 'left', color: PAL.terracotta, maxWidth: cw - 120 });
    ctx.restore();
    y += 40 + squeeze;
  }
  wrapText(ctx, `${s.dog.name} needs about ${Math.round(s.restMin)} minutes of rest before the next walk.`, cx + 34, y + 2, cw - 68, { size: 16, color: PAL.cocoa, weight: 700 });
  ctx.restore();
  const by = cy + ch - 86;
  if (extras.length) {
    const ew = (cw - 80 - (extras.length - 1) * 10) / extras.length;
    extras.forEach((b, i) => ui.button(ctx, { ...b, x: cx + 40 + i * (ew + 10), y: by - 64, w: ew, h: 56, size: 19, style: 'secondary' }));
  }
  ui.button(ctx, { id: 'walk_done', x: cx + 40, y: by, w: cw - 80, h: 66, label: 'Lovely!', icon: 'paw', onTap: () => { S.mode = 'map'; S.sum = null; const fresh = game.state.dogs.find(d => !restLeft(d) && d.needs.energy >= 15); if (fresh) S.dogId = fresh.id; } });
}

// ===================================================================== MAP drawing
function drawDogChips(ctx) {
  const dogs = game.state.dogs;
  S.chips = [];
  if (!dogs.length) return;
  const n = Math.min(dogs.length, 4), gap = 10, cw = (W - 24 - gap * (n - 1)) / n, y = CHIP_Y, h = 94;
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
  ui.header(ctx, 'Walkies!', { subtitle: `Trace a loop around ${town.TOWN_NAME}`, wallet: { money: st.money || 0, pawPoints: st.pawPoints || 0 } });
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
    // narrow, between the Foster Centre and Market Lane labels, so no place name is covered
    bubble(ctx, 'Trace a loop from Home and back again!', hx, hy - 64, 250, hx);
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
    const onRoute = routeSpots();
    // a little sparkle-paw badge + plain words
    drawSpotIcon(ctx, 140, y0 + 27, 11, S.t, { pin: false, lit: !!onRoute, alpha: onRoute ? 1 : 0.5 });
    text(ctx, done ? (onRoute ? `x${onRoute} to explore` : 'none on this loop') : 'finish at Home', 158, y0 + 27, { size: 15, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: 98 });
    // energy forecast
    const bx = 30, bw = 200, by = y0 + 50;
    icon(ctx, 'bolt', bx + 8, by + 7, 18);
    ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, bx + 22, by, bw, 14, 7); ctx.fill();
    ctx.fillStyle = '#f2c14e'; roundRect(ctx, bx + 22, by, Math.max(10, bw * dog.needs.energy / 100), 14, 7); ctx.fill();
    ctx.fillStyle = f.after < 15 ? PAL.coral : '#e6a93a'; ctx.fillRect(bx + 22 + bw * f.after / 100, by, bw * (dog.needs.energy - f.after) / 100, 14);
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.6; roundRect(ctx, bx + 22, by, bw, 14, 7); ctx.stroke();
    {
      ctx.font = font(15, 700);
      const ln = f.over ? [`Long for a ${stageId(dog)}!`, `Comfy walk: ${fmtDist(f.P.range)}`] : lineWrap(ctx, `${dog.name} will use ${Math.round(f.cost)} energy`, 214).slice(0, 2);
      ln.forEach((l, i) => text(ctx, l, 30, y0 + (ln.length > 1 ? 79 : 86) + i * 18, { size: ln.length > 1 ? 14 : 15, align: 'left', color: f.over ? PAL.terracotta : PAL.cocoa, weight: 700, maxWidth: 214 }));
    }
  } else {
    text(ctx, `${dog.name} · ${STAGE[stageId(dog)] ? STAGE[stageId(dog)].label : ''}`, 30, y0 + 30, { size: 20, align: 'left', maxWidth: 222 });
    text(ctx, `Comfy walk: up to ${fmtDist(params(dog).range)}`, 30, y0 + 58, { size: 16, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: 222 });
    text(ctx, 'Longer = more finds, more tired paws', 30, y0 + 84, { size: 15, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: 222 });
  }
  ui.button(ctx, { id: 'walk_clear', x: 262, y: y0 + 14, w: 116, h: 40, label: S.route.length > 1 ? 'Clear' : 'Surprise', size: 18, style: 'secondary',
    onTap: () => {
      if (S.route.length > 1) { S.route = []; S.warned = false; return; }
      S.route = town.suggestLoop(params(dog).range * 0.85 / town.M_PER_UNIT, 'sug' + Math.floor(game.now() / 1000) + ':' + (S.sugN = (S.sugN || 0) + 1), todaySpots(), new Set(game.state.walk.used));
      const n = routeSpots(), places = S.route.slice(1, -1).filter(id => town.placeAt[id]).map(id => town.placeAt[id].name);
      note(places.length ? `Surprise loop via ${places.slice(0, 2).join(' & ')}${n ? ` · ${n} sparkle spot${n === 1 ? '' : 's'}` : ''}` : `Surprise loop${n ? ` with ${n} sparkle spot${n === 1 ? '' : 's'}` : ''}!`);
      audio.play('success');
    } });
  const sleepy = dog.needs.energy < 15;
  const label = rest ? `Resting ${fmtTime(rest)}` : sleepy ? 'Too sleepy' : "Let's go!";
  ui.button(ctx, { id: 'walk_go', x: 262, y: y0 + 60, w: W - 286, h: 48, label, icon: rest || sleepy ? undefined : 'paw', disabled: !done || !!rest || sleepy, size: rest ? 17 : 22, onTap: tryStartWalk });
  ui.button(ctx, { id: 'walk_undo', x: 390, y: y0 + 14, w: W - 414, h: 40, label: 'Undo', size: 18, style: 'secondary', disabled: S.route.length < 2, onTap: () => { S.route.pop(); if (S.route.length === 1) S.route = []; } });

  // one note at a time, just above the bottom panel (never stacks over the dog cards)
  if (S.note) {
    const a = Math.max(0, Math.min(1, S.note.t * 5, (3 - S.note.t) * 3));
    ctx.save(); ctx.globalAlpha = a; ctx.font = font(18); const tw = Math.min(W - 40, ctx.measureText(S.note.msg).width + 44), ny = y0 - 34 - (1 - Math.min(1, S.note.t * 5)) * 10;
    panel(ctx, W / 2 - tw / 2, ny - 21, tw, 42, { fill: PAL.butter, r: 21 });
    text(ctx, S.note.msg, W / 2, ny + 1, { size: 18, color: PAL.ink, maxWidth: tw - 24 });
    ctx.restore();
  }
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
    if (S.note) { S.note.t += dt; if (S.note.t > 3) S.note = null; }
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
    // tap targets: items (finds and tossed treats), poop, park field / pals, bench cuddles
    for (const it of w.items) if (!it.got && !it.lost && Math.hypot(p.x - (it.x - cx), p.y - (it.y - 16)) < 75) { collectItem(w, it); return; }
    for (const pp of w.poops) if (!pp.got && !pp.miss && (pp.drop == null || pp.drop >= 1) && Math.hypot(p.x - (pp.x - cx), p.y - (L.ground + (pp.lane || 0) * L.lane - 12)) < 80) {
      pp.got = true; pp.gotT = 0; w.res.scooped++; w.res.pp += 3; w.prompt = null; audio.play('rustle');
      floater(w, 'Good citizen! +3', pp.x + 40, L.ground - 150, '#3c7a46'); return;
    }
    if (w.flop && w.dogOpts) {
      const b = dogBounds(w.dog, w.dogOpts);
      if (p.x > b.x - 30 && p.x < b.x + b.w + 30 && p.y > b.y - 40 && p.y < b.y + b.h + 30) {
        w.flop.pep++; hearts(w, 2); audio.play('heart'); w.wag = 1;
        if (w.flop.pep === 1) w.res.bond += 0.5;
        floater(w, ['You can do it!', 'Nearly home!', 'Good dog!'][Math.min(2, w.flop.pep - 1)], dogX(w), headY(w), '#3c7a46');
        w.flop.dur = Math.min(w.flop.dur, w.flop.t + 0.7); return;
      }
    }
    if (w.active && EV[w.active.type].onTap && EV[w.active.type].onTap(w, w.active, p)) return;
    w.hold = true; w.holdT = 0; w.downP = { x: p.x, y: p.y }; w.tugged = false; w.hurried = false; w.interacted = true; w.laneStart = w.laneT; w.steering = false; w.finger = { x: p.x, y: p.y };
  },
  onMove(p) {
    if (S.mode === 'map' && S.drawing) { mapPoint(p); return; }
    const w = S.w;
    if (S.mode !== 'walk' || !w || !w.downP) return;
    w.finger = { x: p.x, y: p.y };
    const dx = p.x - w.downP.x, dy = p.y - w.downP.y;
    if (!w.tugged && dx < -42 && Math.abs(dx) > Math.abs(dy)) { w.tugged = true; w.hold = false; tug(w); }
    if (!w.hurried && dx > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) { w.hurried = true; w.hold = false; hurry(w); }
    // vertical drag steers the dog across the pavement (down = nearer the kerb, up = nearer the houses)
    if (!w.offLeash && (w.steering || Math.abs(dy) > 14) && Math.abs(dy) > Math.abs(dx) * 0.6) { if (!w.steering && hintOf(w, w.active) !== 'hold') w.hold = false; w.steering = true; w.laneT = clamp(w.laneStart + dy / 70, -1, 1); }
  },
  onUp(p) {
    if (S.mode === 'map') { S.drawing = false; S.trace = []; if (routeComplete()) { const n = routeSpots(); note(`Route ready! ${n ? n + ' sparkle spot' + (n === 1 ? '' : 's') + ' on the way' : 'Tap "Let\'s go!"'}`); } return; }
    if (S.w) { S.w.hold = false; S.w.downP = null; S.w.steering = false; S.w.finger = null; }
  },
  onBack() {
    if (S.mode === 'walk') { confirmEnd(); return true; }
    if (S.mode === 'summary') { S.mode = 'map'; S.sum = null; return true; }
    return false;
  },
};
