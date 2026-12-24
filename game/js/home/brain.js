// Home behaviours: what a dog does on its own in the 3D room, plus the care routines
// (eat, drink, nap, poop, play together) that both the brain and the player's actions use.
// Positions are floor metres (x, z) from room3d/layout.js. Pure logic: no drawing here.
// world: { now, actors, finger:{x,z}|null, fx, sfx(name), home (state.home), locks, onPoop(x,z,a), toys:[ids],
//          save(), selected, spot, bedSeat, camPos }
import { THREE } from '../gfx/gfx.js';
import { clamp } from '../state.js';
import { ROOM, randomSpot, freeSpot, restHeading, HIDES } from '../room3d/layout.js';

const R = (a, b) => a + Math.random() * (b - a);
const pickW = (opts) => { const tot = opts.reduce((s, o) => s + Math.max(0, o[0]), 0); let r = Math.random() * tot; for (const o of opts) { r -= Math.max(0, o[0]); if (r <= 0) return o[1]; } return opts[opts.length - 1][1]; };
const _p = new THREE.Vector3(), _p2 = new THREE.Vector3();

export const FOOD_COLORS = { kibble: '#a8683a', premium_food: '#ef9a7a', puppy_food: '#d9b48a', treat: '#c98b55', chicken_stew: '#c9a25a', veggie_bake: '#e0893c', feast_tin: '#9a5a3a' };
export const foodColor = id => FOOD_COLORS[id] || '#b07a4a';
export { randomSpot };
// Each hiding dog gets its own hidey place (smallest first: the table, then the plant, then the basket corner).
export function hideSpot(a, actors = []) {
  const hiders = actors.filter(o => o.dog.hiding || o === a).sort((p, q) => p.h - q.h || (p.dog.id > q.dog.id ? 1 : -1));
  const taken = new Set();
  for (const o of hiders) {
    let i = HIDES.findIndex((h, k) => !taken.has(k) && !(h.maxLen && o.len > h.maxLen));
    if (i < 0) i = HIDES.findIndex((h, k) => !taken.has(k)); if (i < 0) i = 1;
    taken.add(i);
    if (o === a) { const h = HIDES[i]; return { ...h.at(o.len, o.rad), under: h.under, id: h.id }; }
  }
  return { ...HIDES[1].at(a.len, a.rad), under: HIDES[1].under, id: HIDES[1].id };
}
// While you are busy with one dog (petting, a meal, a treat, grooming, a bath) the others give you room: they
// trot to a spot outside the moment (and, if they can, out of the camera's view) and sit or lie there watching.
//   world.spot = { actor, x, z, r, cam:{x,z}, inView(x, z, h) }
export function inCorridor(x, z, spot, pad) {
  const vx = spot.cam.x - spot.x, vz = spot.cam.z - spot.z, L2 = vx * vx + vz * vz || 1;
  const u = clamp(((x - spot.x) * vx + (z - spot.z) * vz) / L2, 0, 1);
  return u > 0.02 && Math.hypot(x - (spot.x + vx * u), z - (spot.z + vz * u)) < pad;
}
export function parkSpot(a, world) {
  const sp = world.spot, w = ROOM.walk, others = occupied(a, world);
  let best = null, bs = -1e9;
  for (let x = w.x0; x <= w.x1 + 1e-6; x += (w.x1 - w.x0) / 12) for (let z = w.z0; z <= w.z1 + 1e-6; z += (w.z1 - w.z0) / 11) {
    if (!freeSpot(x, z, a.rad * 0.6 + 0.04, world.extra)) continue;
    const d = Math.hypot(x - sp.x, z - sp.z);
    let s = -Math.hypot(x - a.x, z - a.z) * 0.6;
    if (d < sp.r + a.rad) s -= 10 + (sp.r + a.rad - d) * 10;
    if (inCorridor(x, z, sp, a.rad + 0.35)) s -= 8;
    if (sp.inView && sp.inView(x, z, a.h)) s -= 14;
    { // the walk there must not cut through the moment either
      const vx = x - a.x, vz = z - a.z, L2 = vx * vx + vz * vz || 1, u = clamp(((sp.x - a.x) * vx + (sp.z - a.z) * vz) / L2, 0, 1);
      if (Math.hypot(a.x + vx * u - sp.x, a.z + vz * u - sp.z) < sp.r * 0.8 + a.rad) s -= 5;
    }
    for (const o of others) { const e = Math.hypot(o.x - x, o.z - z); if (e < a.rad * 2 + 0.25) s -= 4 + (a.rad * 2 + 0.25 - e) * 6; }
    s += Math.min(d, 2.8) * 0.4;
    if (s > bs) { bs = s; best = { x, z }; }
  }
  return best || spotFor(a, world, false);
}
export function parkTasks(a, world) {
  const sp = world.spot, p = parkSpot(a, world), sa = sp.actor;
  const watch = () => { const h = sa.head(_p2); return h; };
  const home = world.home, locks = world.locks;
  const needsBowl = x => { const n = x.dog.needs; return (n.thirst < 30 && home && home.water > 4 && !locks.water) || (n.hunger < 30 && home && home.food && home.food.amount > 4 && !locks.food); };
  return [
    { type: 'goto', x: p.x, z: p.z, stop: 0.06, tag: 'park', ignoreFinger: true, park: p, until: needsBowl, run: Math.hypot(p.x - a.x, p.z - a.z) > 0.7, expression: 'curious', tailWag: 0.6 },
    { type: 'pose', pose: a.dog.needs.energy < 40 || Math.random() < 0.35 ? 'lie' : 'sit', dur: R(6, 10), tag: 'park', park: p, ignoreFinger: true, until: needsBowl, lookAt: watch, face: () => ({ x: sa.x, z: sa.z }), expression: 'curious', tailWag: 0.5 },
  ];
}

// Floor spots already taken: other dogs and where they are walking to.
export function occupied(a, world) {
  const out = [];
  for (const o of world.actors || []) {
    if (o === a) continue;
    out.push({ x: o.x, z: o.z });
    const c = o.cur; if (c && c.type === 'goto') out.push({ x: c.x, z: c.z });
    for (const t of o.tasks) if (t.type === 'goto') { out.push({ x: t.x, z: t.z }); break; }
  }
  return out;
}
// A free floor spot for this dog (the selected dog prefers the front of the room, nearer the camera).
export function spotFor(a, world, front) {
  const sel = world.selected === a, many = (world.actors || []).length > 1;
  return randomSpot(16, { front: front ?? sel, back: front == null && !sel && many, others: occupied(a, world), extra: world.extra });
}
// Neglected dogs droop: slow, low and sorry for themselves.
export function droopy(a) { const n = a.dog.needs; return Math.min(n.hunger, n.thirst) < 18 || (n.hunger + n.thirst + n.fun + n.clean) / 4 < 30; }
// Where to stand to eat from a bowl: on the room side of it, snout over the bowl.
export function bowlSpot(a, bowl) {
  const dx = ROOM.center.x - bowl.x, dz = ROOM.center.z - bowl.z, d = Math.hypot(dx, dz) || 1;
  const off = bowl.r * 0.6 + a.d3.bowlReach() * 0.95; // muzzle over the near half of the bowl (a walk ends 3 cm short of its spot): the face stays above the rim
  return { x: bowl.x + dx / d * off, z: bowl.z + dz / d * off * 0.6, face: { x: bowl.x, z: bowl.z } };
}

// On its way to something it wants (a drink, its food, its bed, a toy, a quiet corner)? Then a pet is a stop on the way:
// it stands and enjoys it, and goes on afterwards. (Also true while it stands there being petted.)
const GOALS = new Set(['eat', 'drink', 'nap', 'poop', 'toy']);
export function onItsWay(a) { const c = a.paused ? a.paused.cur : a.cur || a.tasks[0]; return !!c && c.type === 'goto' && GOALS.has(c.tag); }

// ---------------------------------------------------------------- care routines
// waitFor: () => bool  (the bowl is still being filled: trot over now, sit by it wagging, eat once it is full)
const waitAtBowl = (sp, bowl, tag, waitFor) => waitFor ? [{ type: 'pose', pose: 'sit', dur: 6, tag, ignoreFinger: true, face: sp.face, noTurn: true, expression: 'excited', tailWag: 1,
  lookAt: { x: bowl.x + 0.12, y: 0.3, z: bowl.z }, until: () => waitFor(), onStart: x => x.squashImpulse(0.2) }] : [];
export function goEat(a, world, { fromPlayer = false, waitFor = null } = {}) {
  const { home, locks } = world, bowl = ROOM.food;
  if (locks.food && locks.food !== a) { if (!fromPlayer) return false; const o = locks.food; locks.food = null; o.release(); }
  const sp = bowlSpot(a, bowl);
  locks.food = a; // claimed now, so nobody else heads for the same bowl
  if (a.noFloorClamp && a.baseT) leaveBed(a);
  a.plan([
    { type: 'goto', x: sp.x, z: sp.z, run: fromPlayer, stop: 0.04, tag: 'eat', ignoreFinger: true, noAvoid: true, face: sp.face, onEnd: x => { if (locks.food === x && !x.isDoing('eat')) locks.food = null; } },
    ...waitAtBowl(sp, bowl, 'eat', waitFor),
    { type: 'pose', pose: 'eat', face: sp.face, dur: 14, tag: 'eat', ignoreFinger: true, expression: 'happy', tailWag: 0.9, eaten: 0, snd: 0,
      onStart: (a) => { locks.food = a; },
      onTick: (a, dt, t) => {
        if (t.age < 0.4) return false;
        const f = home.food; if (!f || f.amount <= 0.05) return true;
        const n = a.dog.needs; t.rate ??= clamp((100 - n.hunger) / 6, 3, 14); // a proper meal takes a few seconds
        const amt = Math.min(f.amount, t.rate * dt, Math.max(0, 100.5 - n.hunger));
        n.hunger = clamp(n.hunger + amt); f.amount -= amt; t.eaten += amt;
        if (f.happy > 0) { const h = Math.min(f.happy, amt * 0.4); f.happy -= h; n.fun = clamp(n.fun + h); }
        t.snd -= dt;
        if (t.snd <= 0) {
          t.snd = 0.42; world.sfx('eat'); a.squashImpulse(0.05);
          a.mouth(_p); world.fx.burst3('crumb', _p, 2, { color: foodColor(f.item), g: 6, floor: 0.04, speed: [0.2, 0.5], up: 0.8, life: 1.1, size: 16 });
        }
        return n.hunger >= 99.5 || f.amount <= 0.05;
      },
      onEnd: (a, t) => {
        if (locks.food === a) locks.food = null;
        if (home.food && home.food.amount <= 0.05) { home.food.amount = 0; home.food.happy = 0; }
        if (t.eaten > 8) {
          a.dog.stats.meals = (a.dog.stats.meals || 0) + 1;
          a.head(_p); world.fx.hearts3(_p, 2);
          a.queue({ type: 'pose', pose: 'sit', dur: 1.6, expression: 'blissful', tailWag: 1, lookAt: 'camera', tag: 'eat', onStart: () => world.sfx('lick') });
          world.save();
        }
      } },
  ]);
  return true;
}

export function goDrink(a, world, { fromPlayer = false, waitFor = null } = {}) {
  const { home, locks } = world, bowl = ROOM.water;
  if (locks.water && locks.water !== a) { if (!fromPlayer) return false; const o = locks.water; locks.water = null; o.release(); }
  const sp = bowlSpot(a, bowl);
  locks.water = a;
  if (a.noFloorClamp && a.baseT) leaveBed(a);
  a.plan([
    { type: 'goto', x: sp.x, z: sp.z, run: fromPlayer, stop: 0.04, tag: 'drink', ignoreFinger: true, noAvoid: true, face: sp.face, onEnd: x => { if (locks.water === x && !x.isDoing('drink')) locks.water = null; } },
    ...waitAtBowl(sp, bowl, 'drink', waitFor),
    { type: 'pose', pose: 'drink', face: sp.face, dur: 12, tag: 'drink', ignoreFinger: true, expression: 'happy', tailWag: 0.8, drunk: 0, snd: 0,
      onStart: (a) => { locks.water = a; },
      onTick: (a, dt, t) => {
        if (t.age < 0.4) return false;
        if (home.water <= 0.05) return true;
        const n = a.dog.needs; t.rate ??= clamp((100 - n.thirst) / 5, 4, 18);
        const amt = Math.min(home.water * 3, t.rate * dt, Math.max(0, 100.5 - n.thirst));
        n.thirst = clamp(n.thirst + amt); home.water -= amt / 3; t.drunk += amt; // a full bowl quenches the whole pack
        t.snd -= dt;
        if (t.snd <= 0) {
          t.snd = 0.33; world.sfx('drink');
          a.mouth(_p); world.fx.burst3('drop', _p, 2, { color: '#8fd0f2', g: 7, floor: 0.03, speed: [0.25, 0.6], up: 0.9, life: 0.9, size: 12 });
        }
        return n.thirst >= 99.5 || home.water <= 0.05;
      },
      onEnd: (a, t) => {
        if (locks.water === a) locks.water = null;
        if (t.drunk > 8) { a.queue({ type: 'pose', pose: 'sit', dur: 1.4, expression: 'blissful', tailWag: 1, lookAt: 'camera', tag: 'drink', onStart: () => world.sfx('lick') }); world.save(); }
      } },
  ]);
  return true;
}

// Nap spots: the bed (one dog), the two floor cushions (one dog each), then the rug or a quiet free spot.
export function goNap(a, world) {
  const { locks } = world;
  const B = ROOM.bed;
  let spot, seat = 0.01, inBed = false, key = null;
  if (!locks.bed || locks.bed === a) { inBed = true; key = 'bed'; spot = { x: B.x, z: B.z }; seat = world.bedSeat ?? 0.09; }
  else {
    const i = ROOM.cushions.findIndex((c, k) => !locks['cush' + k] || locks['cush' + k] === a);
    if (i >= 0) { key = 'cush' + i; const C = ROOM.cushions[i]; spot = { x: C.x, z: C.z }; seat = 0.075; }
    else spot = world.home && world.rugSpot ? { x: ROOM.rug.x + R(-0.6, 0.6), z: ROOM.rug.z + R(-0.3, 0.3) } : spotFor(a, world, false);
  }
  if (key) locks[key] = a;
  const onBed = !!key;
  a.plan([
    { type: 'goto', x: spot.x, z: spot.z + (inBed ? B.r + 0.05 : 0), stop: 0.05, tag: 'nap', expression: 'sleepy', noAvoid: onBed },
    ...napTasks(a, world, spot, seat, onBed, key),
  ]);
  return true;
}
function napTasks(a, world, spot, seat, inBed, key) {
  const face = inBed ? restHeading(spot.x, spot.z, a.len, 0.5, { skip: ['bed'] }) : null;
  const { locks } = world;
  return [
    { type: 'do', tag: 'nap', fn: x => { if (inBed) { x.hop(70); x.x = spot.x; x.z = spot.z; x.baseT = seat; x.noFloorClamp = true; } } },
    { type: 'pose', pose: 'lie', dur: 1.2, tag: 'nap', expression: 'sleepy', tailWag: 0.2, face },
    { type: 'pose', pose: 'sleep', dur: 90, tag: 'nap', face,
      onTick: (a, dt, t) => {
        a.dog.needs.energy = clamp(a.dog.needs.energy + 1.6 * dt);
        t.zt = (t.zt || 0) - dt;
        if (t.zt <= 0) { t.zt = 1.4; a.head(_p); _p.y += 0.06; world.fx.spawn3('zzz', _p, { v: [0.05, 0.12, 0], life: 2.2, size: 18 + Math.random() * 8 }); }
        return a.dog.needs.energy >= 96;
      },
      onEnd: (a) => { if (key && locks[key] === a) locks[key] = null; } },
    { type: 'pose', pose: 'stand', dur: 0.8, expression: 'sleepy', wiggle: 0.6, tag: inBed ? 'wake' : undefined },
    { type: 'do', fn: x => { if (inBed) leaveBed(x); } },
  ];
}
// step down off the bed onto the floor in front of it
export function leaveBed(a) {
  if (!a.baseT && !a.noFloorClamp) return;
  a.baseT = 0; a.noFloorClamp = false; a.hop(50);
  const B = ROOM.bed;
  if (Math.hypot(a.x - B.x, a.z - B.z) < B.r + 0.05) { a.x = B.x + 0.1; a.z = B.z + B.r + a.rad * 0.6; }
}

export function goPoop(a, world) {
  const p = spotFor(a, world, false);
  a.plan([
    { type: 'goto', x: p.x, z: p.z, stop: 0.05, tag: 'poop', expression: 'curious' },
    { type: 'pose', pose: 'sniff', dur: 0.9, tag: 'poop' },
    { type: 'pose', pose: 'sit', dur: 1.5, expression: 'neutral', tailWag: 0.1, wiggle: 0.15, tag: 'poop',
      onEnd: (a, t) => { if (t.age < 1.4) return; const b = a.len * 0.62; world.onPoop(a.x - Math.sin(a.heading) * b, a.z - Math.cos(a.heading) * b, a); } },
    { type: 'do', fn: (a) => { a.hop(110); world.sfx('yip'); } },
    { type: 'goto', ...spotFor(a, world), run: true, expression: 'excited', tailWag: 1 },
  ]);
}

export function playTogether(a, b, world) {
  const p1 = spotFor(b, world, false), p2 = spotFor(b, world, false);
  const bow = (other) => ({ type: 'pose', pose: 'bow', dur: 0.8, expression: 'excited', tailWag: 1, lookAt: (x) => other.head(), face: { x: other.x, z: other.z }, onStart: (x) => { world.sfx('yip'); x.hop(60); } });
  b.plan([
    bow(a), { type: 'goto', ...p1, run: true, expression: 'excited', tailWag: 1, tag: 'play' },
    { type: 'goto', ...p2, run: true, expression: 'excited', tailWag: 1, tag: 'play' },
    { type: 'pose', pose: 'bow', dur: 0.7, expression: 'excited', tailWag: 1, lookAt: () => a.head(), face: () => ({ x: a.x, z: a.z }), tag: 'play', onStart: x => x.hop(70) },
    { type: 'pose', pose: 'sit', dur: 2, expression: 'happy', tailWag: 1, tag: 'play', onStart: () => world.sfx('pant') },
  ]);
  a.plan([
    { type: 'pose', pose: 'stand', dur: 0.3, lookAt: () => b.head(), face: { x: b.x, z: b.z } },
    bow(b), { type: 'follow', target: () => ({ x: b.x - Math.sin(b.heading) * (a.rad + b.rad) * 1.1, z: b.z - Math.cos(b.heading) * (a.rad + b.rad) * 1.1 }), run: true, dur: 4.2, stop: 0.08, expression: 'excited', tailWag: 1, tag: 'play' },
    { type: 'do', fn: (x) => { x.hop(140); world.sfx('bark'); } },
    { type: 'pose', pose: 'sit', dur: 2, expression: 'happy', tailWag: 1, lookAt: () => b.head(), face: () => ({ x: b.x, z: b.z }), tag: 'play' },
  ]);
  for (const x of [a, b]) x.dog.needs.fun = clamp(x.dog.needs.fun + 6);
}

function sniffDog(a, b, world) {
  const back = (a.rad + b.rad) * 1.05;
  const tx = b.x - Math.sin(b.heading) * back, tz = b.z - Math.cos(b.heading) * back;
  a.plan([
    { type: 'goto', x: tx, z: tz, stop: 0.05 },
    { type: 'pose', pose: 'sniff', dur: 1.8, expression: 'curious', tailWag: 0.8, face: () => ({ x: b.x, z: b.z }), tag: 'sniff',
      onStart: () => { if (!b.isDoing('nap') && !b.busy()) b.plan([{ type: 'pose', pose: 'stand', dur: 1.8, lookAt: () => a.head(), tailWag: 0.9 }]); } },
  ]);
}

// ---------------------------------------------------------------- the brain
// doing something with you, eating, drinking, napping or hiding: nobody talks such a dog into a game
const TAKEN = ['held', 'fetch', 'tug', 'come', 'follow', 'trick', 'treat', 'groom', 'bath', 'eat', 'drink', 'nap', 'hide'];
export function homeBrain(a, world) {
  const { home } = world;
  const n = a.dog.needs;
  const nr = a.memo.near;
  if (nr && nr.phase !== 'come') // up close with you: stay put, looking at you
    return [{ type: 'pose', pose: a.pose === 'lie' || a.pose === 'sleep' ? 'lie' : 'sit', dur: 1.5, tag: 'near', ignoreFinger: true, expression: nr.coax ? 'sad' : 'happy', tailWag: nr.coax ? 0.3 : 0.9, lookAt: 'camera' }];
  if (a.idleFor < (a.memo.pause ?? 0.8)) return null;
  if (a.noFloorClamp && a.baseT) leaveBed(a);
  // parched or starving with a full bowl in the room: that comes first, even while you are busy with another dog
  if (world.spot && world.spot.actor !== a && n.thirst < 30 && home.water > 4 && !world.locks.water) { goDrink(a, world); return null; }
  if (world.spot && world.spot.actor !== a && n.hunger < 30 && home.food && home.food.amount > 4 && !world.locks.food) { goEat(a, world); return null; }
  if (world.spot && world.spot.actor !== a && !a.dog.hiding) return parkTasks(a, world); // give them room, watch
  a.memo.pause = R(0.4, 1.6);
  if (a.dog.hiding && !(n.thirst < 50 && home.water > 4 && !world.locks.water) && !(n.hunger < 50 && home.food && home.food.amount > 4 && !world.locks.food)) return hideBrain(a, world);
  if (n.energy < 8) { goNap(a, world); return null; }
  // food and water come first (a hungry dog won't settle for a nap with a full bowl in the room)
  if (n.thirst < 50 && home.water > 4 && !world.locks.water) { goDrink(a, world); return null; }
  if (n.hunger < 50 && home.food && home.food.amount > 4 && !world.locks.food) { goEat(a, world); return null; }
  if (n.energy < 26) { goNap(a, world); return null; }
  if (a.memo.poopIn <= 0 && (home.poops || []).length < 3) { a.memo.poopIn = poopDelay(a, world); goPoop(a, world); return null; }

  const pup = a.stage(world.now) === 'puppy', P = a.dog.personality || {};
  const sel = world.selected === a;
  if (droopy(a)) { // neglected: mopes about slowly, lies down, whines
    const p = spotFor(a, world);
    if (Math.random() < 0.5) return [{ type: 'pose', pose: 'lie', dur: R(4, 7), expression: 'sad', tailWag: 0.05, onStart: x => { if (Math.random() < 0.5) { world.sfx('whine'); x.emote(x.dog.needs.hunger < x.dog.needs.thirst ? 'food' : 'water', 2.4); } } }];
    return [{ type: 'goto', ...p, speedMul: 0.5, expression: 'sad', tailWag: 0.05 }, { type: 'pose', pose: 'sit', dur: R(2, 4), expression: 'sad', tailWag: 0.05 }];
  }
  const others = world.actors.filter(o => o !== a && !(world.spot && world.spot.actor === o) && !TAKEN.some(k => o.isDoing(k)) && !o.memo.near);
  const friend = others.length ? others[Math.floor(Math.random() * others.length)] : null;
  const en = n.energy / 100;
  const choice = pickW([
    [3, 'wander'], [2.2, 'sniff'], [1.6, 'sit'], [1 + (1 - en) * 2, 'lie'],
    [friend && n.energy > 45 && friend.dog.needs.energy > 45 ? 1.4 * en * (0.5 + (P.energy ?? 0.5)) : 0, 'play'],
    [friend ? 0.8 : 0, 'sniffdog'],
    [pup ? 0.9 * en : 0.3 * en, 'zoomies'],
    [sel ? 0.3 : 0.6, 'window'],
    [world.toys.length ? 0.7 * en : 0, 'toy'],
    [pup ? 0.5 : 0.25, 'spin'],
    [sel ? 0.8 : 0, 'lookup'],
  ]);
  const spot = spotFor(a, world);
  switch (choice) {
    case 'wander': return [{ type: 'goto', ...spot }, { type: 'pose', pose: 'stand', dur: R(0.6, 1.8) }];
    case 'sniff': return [{ type: 'goto', ...spot }, { type: 'pose', pose: 'sniff', dur: R(1.4, 2.6), expression: 'curious', tailWag: 0.7 }];
    case 'sit': return [{ type: 'pose', pose: 'sit', dur: R(2, 5) }];
    case 'lie': return [{ type: 'goto', ...spot }, { type: 'pose', pose: 'lie', dur: R(3, 7) }];
    case 'lookup': return [{ type: 'pose', pose: 'sit', dur: R(2, 4), lookAt: 'camera', face: 'camera', expression: 'happy', tailWag: 0.9 }];
    case 'play': playTogether(a, friend, world); return null;
    case 'sniffdog': sniffDog(a, friend, world); return null;
    case 'zoomies': {
      const pts = [spotFor(a, world), spotFor(a, world), spotFor(a, world)];
      return [{ type: 'pose', pose: 'bow', dur: 0.5, expression: 'excited', tailWag: 1, onStart: () => world.sfx('yip') },
        ...pts.map(p => ({ type: 'goto', ...p, run: true, speedMul: 1.2, expression: 'excited', tailWag: 1 })),
        { type: 'pose', pose: 'sit', dur: 1.5, expression: 'happy', tailWag: 1, onStart: () => world.sfx('pant') }];
    }
    case 'window': {
      const w = ROOM.window, wx = w.x + R(-0.45, 0.45);
      return [{ type: 'goto', x: wx, z: ROOM.walk.z0 + 0.05 }, { type: 'pose', pose: Math.random() < 0.5 ? 'sit' : 'beg', dur: R(2.5, 4), face: Math.PI, lookAt: { x: w.x, y: w.y, z: -ROOM.HZ }, expression: 'curious', tailWag: 0.6,
        onStart: (a) => { if (Math.random() < 0.35) { a.emote('!', 1.5); world.sfx('bark'); a.hop(50); } } }];
    }
    case 'toy': {
      const toy = world.toys[Math.floor(Math.random() * world.toys.length)];
      const B = ROOM.basket, bx = B.x - 0.1, bz = B.z + B.r + 0.05 + a.len * 0.54; // from the front: beside it there is only a gap to the plant
      return [{ type: 'goto', x: bx, z: bz, stop: 0.05, tag: 'toy', noAvoid: true, face: { x: B.x, z: B.z } }, { type: 'pose', pose: 'dig', dur: 0.9, face: { x: B.x, z: B.z }, onStart: () => world.sfx('pop') },
        { type: 'do', fn: a => { a.setCarry(toy); a.hop(60); world.sfx(toy === 'squeaky' ? 'squeak' : 'pop'); } },
        { type: 'goto', ...spotFor(a, world), run: true, tag: 'toy', expression: 'excited', tailWag: 1 },
        { type: 'pose', pose: 'lie', dur: R(3, 5), expression: 'happy', tailWag: 0.8, onTick: (a, dt, t) => { t.c = (t.c || 0) - dt; if (t.c <= 0) { t.c = 0.9; a.squashImpulse(0.05); if (toy === 'squeaky') world.sfx('squeak'); } } },
        { type: 'do', fn: a => { a.setCarry(null); a.mouth(_p); world.fx.burst3('sparkle', _p, 3, { speed: [0.1, 0.3], size: 14 }); a.dog.needs.fun = clamp(a.dog.needs.fun + 5); } }];
    }
    case 'spin': return [{ type: 'pose', pose: 'spin', dur: 1.2, expression: 'excited', tailWag: 1, onStart: () => world.sfx('yip') }, { type: 'pose', pose: 'sit', dur: 1.2 }];
  }
  return null;
}

// Neglect end point: a dog that was left hungry/thirsty for hours hides: small dogs crawl under the skirted table
// (only a nose peeks out), bigger ones curl up in a corner facing the wall. It comes out to eat and drink, then
// waits (peeking at you) to be coaxed with slow pets.
export function hideTasks(a, world, { first = false } = {}) {
  const sp = hideSpot(a, world.actors || []), n = a.dog.needs;
  const there = Math.hypot(a.x - sp.x, a.z - sp.z) < 0.12;
  const ready = n.hunger >= 50 && n.thirst >= 50;
  const out = [];
  if (!there) out.push({ type: 'goto', x: sp.x, z: sp.z, speedMul: 0.85, stop: 0.05, tag: 'hide', under: sp.under, noAvoid: true, expression: 'sad', tailWag: 0.05, ignoreFinger: true, face: sp.face });
  // crouched low, ears back, facing out at the room (a fed dog peeks up at you, waiting to be coaxed)
  if (ready) out.push({ type: 'pose', pose: 'lie', dur: R(3, 5), tag: 'hide', under: sp.under, expression: 'sad', tailWag: 0.15, lookAt: 'camera', face: sp.face, noTurn: true, ignoreFinger: true,
    onStart: x => { if (Math.random() < 0.4) x.emote('heart', 1.4); } });
  else out.push({ type: 'pose', pose: 'lie', dur: R(5, 8), tag: 'hide', under: sp.under, face: sp.face, noTurn: true, expression: 'sad', tailWag: 0, ignoreFinger: true,
    lookAt: x => ({ x: x.x + Math.sin(sp.face) * 0.6, y: 0.02, z: x.z + Math.cos(sp.face) * 0.6 }),
    onStart: x => { if (first || Math.random() < 0.5) { world.sfx('whine'); if (sp.under !== 'table') x.emote(n.hunger < n.thirst ? 'food' : 'water', 2.4); } },
    onTick: (x) => { x.wiggle = Math.max(x.wiggle, 0.03); } });
  return out;
}
function hideBrain(a, world) { return hideTasks(a, world); }

export function poopDelay(a, world) {
  const st = a.stage(world.now);
  return (st === 'puppy' ? R(70, 140) : st === 'young' ? R(110, 220) : R(170, 320)) * (droopy(a) ? 0.35 : 1); // neglect -> accidents
}

// Free bowl/bed locks held by actors that were interrupted.
export function releaseLocks(locks) {
  if (locks.food && !locks.food.isDoing('eat')) locks.food = null;
  if (locks.water && !locks.water.isDoing('drink')) locks.water = null;
  for (const k of ['bed', 'cush0', 'cush1']) if (locks[k] && !locks[k].isDoing('nap')) locks[k] = null;
}
