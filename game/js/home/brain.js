// Home behaviours: what a dog does on its own in the room, plus the care routines
// (eat, drink, nap, poop, play together) that both the brain and the player's actions use.
// world: { now, actors, finger, fx, sfx(name), L (roomLayout), home (state.home), locks, onPoop(x,y,a), toys: [ids] , save() }
import { clamp } from '../state.js';
import { ITEMS } from '../data/items.js';

const R = (a, b) => a + Math.random() * (b - a);
const pickW = (opts) => { const tot = opts.reduce((s, o) => s + Math.max(0, o[0]), 0); let r = Math.random() * tot; for (const o of opts) { r -= Math.max(0, o[0]); if (r <= 0) return o[1]; } return opts[opts.length - 1][1]; };

export const FOOD_COLORS = { kibble: '#a8683a', premium_food: '#ef9a7a', puppy_food: '#d9b48a', treat: '#c98b55' };
export const foodColor = id => FOOD_COLORS[id] || '#b07a4a';

// Is a floor point free of furniture? (keeps dogs from wandering through the bed and bowls)
export function freeSpot(L, x, y) {
  if (Math.hypot((x - L.bed.x) / 95, (y - L.bed.y) / 48) < 1) return false;
  for (const b of [L.food, L.water]) if (Math.hypot((x - b.x) / 70, (y - b.y) / 40) < 1) return false;
  if (Math.hypot((x - L.basket.x) / 60, (y - L.basket.y) / 30) < 1) return false;
  if (L.avoid && Math.hypot((x - L.avoid.x) / L.avoid.rx, (y - L.avoid.y) / L.avoid.ry) < 1) return false;
  return true;
}
// front: pick from the front half of the floor (the selected dog likes to stay close to the player).
// others: [{x,y}] spots to keep clear of (other dogs and where they are heading).
export function randomSpot(L, tries = 12, { front = false, back = false, others = null } = {}) {
  const y0 = front ? L.walkY0 + (L.walkY1 - L.walkY0) * 0.5 : L.walkY0 + 10;
  const y1 = back ? L.walkY0 + (L.walkY1 - L.walkY0) * 0.7 : L.walkY1;
  let best = null, bestD = -1;
  for (let i = 0; i < tries; i++) {
    const x = R(L.walkX0 + 10, L.walkX1 - 10), y = R(y0, y1);
    if (!freeSpot(L, x, y)) continue;
    if (!others || !others.length) return { x, y };
    const d = Math.min(...others.map(o => Math.hypot((o.x - x) / 1.6, o.y - y)));
    if (d > 110) return { x, y };
    if (d > bestD) { bestD = d; best = { x, y }; }
  }
  if (best) return best;
  return { x: L.front.x, y: L.front.y - 30 };
}

function stageOfActor(a, world) { return a.stage(world.now); }
// Floor spots already taken: other dogs and where they are walking to.
export function occupied(a, world) {
  const out = [];
  for (const o of world.actors || []) {
    if (o === a) continue;
    out.push({ x: o.x, y: o.y });
    const c = o.cur; if (c && c.type === 'goto') out.push({ x: c.x, y: c.y });
    for (const t of o.tasks) if (t.type === 'goto') { out.push({ x: t.x, y: t.y }); break; }
  }
  return out;
}
// A free floor spot for this dog (the selected dog prefers the front of the room).
export function spotFor(a, world, front) {
  const sel = world.selected === a, many = (world.actors || []).length > 1;
  // the selected dog stays up front; the others potter about further back so they don't block the view
  return randomSpot(world.L, 14, { front: front ?? sel, back: front == null && !sel && many, others: occupied(a, world) });
}
// Neglected dogs droop: slow, low and sorry for themselves.
export function droopy(a) { const n = a.dog.needs; return Math.min(n.hunger, n.thirst) < 18 || (n.hunger + n.thirst + n.fun + n.clean) / 4 < 30; }

// ---------------------------------------------------------------- care routines
export function goEat(a, world, { fromPlayer = false } = {}) {
  const { L, home, locks } = world, bowl = L.food;
  if (locks.food && locks.food !== a) return false;
  const bw = a.bounds(world.now).w, side = bowl.x < 270 ? -1 : 1; // stand on the room side of the bowl, face it
  a.plan([
    { type: 'goto', x: bowl.x - side * bw * 0.36, y: bowl.y - 7, run: fromPlayer, stop: 4, tag: 'eat', ignoreFinger: true, noAvoid: true }, // just behind the bowl: snout in, bowl in view
    { type: 'pose', pose: 'eat', face: side, dur: 14, tag: 'eat', ignoreFinger: true, expression: 'happy', tailWag: 0.9, eaten: 0, snd: 0,
      onStart: (a) => { locks.food = a; },
      onTick: (a, dt, t) => {
        const f = home.food; if (!f || f.amount <= 0.05) return true;
        const n = a.dog.needs, amt = Math.min(f.amount, 16 * dt, Math.max(0, 100.5 - n.hunger));
        n.hunger = clamp(n.hunger + amt); f.amount -= amt; t.eaten += amt;
        if (f.happy > 0) { const h = Math.min(f.happy, amt * 0.4); f.happy -= h; n.fun = clamp(n.fun + h); }
        t.snd -= dt;
        if (t.snd <= 0) {
          t.snd = 0.42; world.sfx('eat'); a.squashImpulse(0.06);
          const m = a.mouth(world.now); world.fx.burst('crumb', m.x, m.y, 2, { color: foodColor(f.item), g: 600, floor: bowl.y + 6, speed: [40, 110], angle: -Math.PI / 2, spread: 2.4, life: 1.2, size: 18 });
        }
        return n.hunger >= 99.5 || f.amount <= 0.05;
      },
      onEnd: (a, t) => {
        if (locks.food === a) locks.food = null;
        if (home.food && home.food.amount <= 0.05) { home.food.amount = 0; home.food.happy = 0; }
        if (t.eaten > 8) {
          a.dog.stats.meals = (a.dog.stats.meals || 0) + 1;
          const h = a.head(world.now); world.fx.hearts(h.x, h.y - 10, 2);
          a.queue({ type: 'pose', pose: 'sit', dur: 1.4, expression: 'blissful', tailWag: 1, onStart: () => world.sfx('lick') });
          world.save();
        }
      } },
  ]);
  return true;
}

export function goDrink(a, world, { fromPlayer = false } = {}) {
  const { L, home, locks } = world, bowl = L.water;
  if (locks.water && locks.water !== a) return false;
  const bw = a.bounds(world.now).w, side = bowl.x < 270 ? -1 : 1;
  a.plan([
    { type: 'goto', x: bowl.x - side * bw * 0.36, y: bowl.y - 7, run: fromPlayer, stop: 4, tag: 'drink', ignoreFinger: true, noAvoid: true },
    { type: 'pose', pose: 'drink', face: side, dur: 12, tag: 'drink', ignoreFinger: true, expression: 'happy', tailWag: 0.8, drunk: 0, snd: 0,
      onStart: (a) => { locks.water = a; },
      onTick: (a, dt, t) => {
        if (home.water <= 0.05) return true;
        const n = a.dog.needs, amt = Math.min(home.water, 18 * dt, Math.max(0, 100.5 - n.thirst));
        n.thirst = clamp(n.thirst + amt); home.water -= amt; t.drunk += amt;
        t.snd -= dt;
        if (t.snd <= 0) {
          t.snd = 0.33; world.sfx('drink');
          const m = a.mouth(world.now); world.fx.burst('drop', m.x, m.y - 4, 2, { color: '#8fd0f2', g: 700, floor: bowl.y + 4, speed: [50, 120], angle: -Math.PI / 2, spread: 1.8, life: 0.9, size: 12 });
        }
        return n.thirst >= 99.5 || home.water <= 0.05;
      },
      onEnd: (a, t) => {
        if (locks.water === a) locks.water = null;
        if (t.drunk > 8) { a.queue({ type: 'pose', pose: 'stand', dur: 1, expression: 'blissful', tailWag: 1, onStart: () => world.sfx('lick') }); world.save(); }
      } },
  ]);
  return true;
}

export function goNap(a, world) {
  const { L, locks } = world;
  const inBed = !locks.bed || locks.bed === a;
  const spot = inBed ? { x: L.bed.x, y: L.bed.y - 6 } : (world.home && L.rug ? { x: L.rug.x + R(-80, 80), y: L.rug.y + R(-20, 20) } : spotFor(a, world, false));
  a.plan([
    { type: 'goto', x: spot.x, y: spot.y, stop: 4, tag: 'nap', expression: 'sleepy', onStart: () => { if (inBed) locks.bed = a; } },
    { type: 'pose', pose: 'lie', dur: 1.2, tag: 'nap', expression: 'sleepy', tailWag: 0.2 },
    { type: 'pose', pose: 'sleep', dur: 90, tag: 'nap', z: 0,
      onTick: (a, dt, t) => {
        a.dog.needs.energy = clamp(a.dog.needs.energy + 1.6 * dt);
        t.zt = (t.zt || 0) - dt;
        if (t.zt <= 0) { t.zt = 1.3; const h = a.head(world.now); world.fx.spawn('zzz', h.x + a.facing * 10, h.y - 14, { vx: 12, vy: -26, life: 2.2, size: 18 + Math.random() * 8 }); }
        return a.dog.needs.energy >= 96;
      },
      onEnd: (a) => { if (locks.bed === a) locks.bed = null; } },
    { type: 'pose', pose: 'stand', dur: 0.8, expression: 'sleepy', wiggle: 0.6 },
  ]);
  // locks are also released by the scene when the actor stops doing 'nap' (see releaseLocks)
  return true;
}

export function goPoop(a, world) {
  const { L } = world;
  const p = spotFor(a, world, false);
  a.plan([
    { type: 'goto', x: p.x, y: p.y, stop: 4, tag: 'poop', expression: 'curious' },
    { type: 'pose', pose: 'stand', dur: 0.8, lookAt: { x: p.x + a.facing * 60, y: p.y + 20 }, tag: 'poop' },
    { type: 'pose', pose: 'sit', dur: 1.5, expression: 'neutral', tailWag: 0.1, wiggle: 0.15, tag: 'poop',
      onEnd: (a, t) => { if (t.age < 1.4) return; const bw = a.bounds(world.now).w; world.onPoop(a.x - a.facing * bw * 0.36, a.y + 3, a); } },
    { type: 'do', fn: (a) => { a.hop(110); world.sfx('yip'); } },
    { type: 'goto', ...spotFor(a, world), run: true, expression: 'excited', tailWag: 1 },
  ]);
}

export function playTogether(a, b, world) {
  const { L } = world;
  const p1 = spotFor(b, world, false), p2 = spotFor(b, world, false);
  const bow = (other) => ({ type: 'pose', pose: 'bow', dur: 0.8, expression: 'excited', tailWag: 1, lookAt: () => other.head(world.now), onStart: (x) => { x.facing = Math.sign(other.x - x.x) || 1; world.sfx('yip'); x.hop(60); } });
  b.plan([
    bow(a), { type: 'goto', ...p1, run: true, expression: 'excited', tailWag: 1, tag: 'play' },
    { type: 'goto', ...p2, run: true, expression: 'excited', tailWag: 1, tag: 'play' },
    { type: 'do', fn: (x) => { x.facing = Math.sign(a.x - x.x) || 1; } },
    { type: 'pose', pose: 'bow', dur: 0.7, expression: 'excited', tailWag: 1, lookAt: () => a.head(world.now), tag: 'play', onStart: x => x.hop(70) },
    { type: 'pose', pose: 'sit', dur: 2, expression: 'happy', tailWag: 1, tag: 'play', onStart: () => world.sfx('pant') },
  ]);
  a.plan([
    { type: 'pose', pose: 'stand', dur: 0.3, lookAt: () => b.head(world.now) },
    bow(b), { type: 'follow', target: () => ({ x: b.x - b.facing * (a.bounds(world.now).w + b.bounds(world.now).w) * 0.48, y: b.y }), run: true, dur: 4.2, stop: 30, expression: 'excited', tailWag: 1, tag: 'play' },
    { type: 'do', fn: (x) => { x.hop(140); world.sfx('bark'); } },
    { type: 'pose', pose: 'sit', dur: 2, expression: 'happy', tailWag: 1, lookAt: () => b.head(world.now), tag: 'play' },
  ]);
  for (const x of [a, b]) x.dog.needs.fun = clamp(x.dog.needs.fun + 6);
}

function sniffDog(a, b, world) {
  const bw = b.bounds(world.now).w;
  const tx = b.x - b.facing * (bw + a.bounds(world.now).w) * 0.47;
  a.plan([
    { type: 'goto', x: tx, y: b.y + 2, stop: 6 },
    { type: 'pose', pose: 'stand', dur: 1.8, expression: 'curious', tailWag: 0.8, lookAt: () => ({ x: b.x - b.facing * bw * 0.4, y: b.y - 20 }), face: Math.sign(b.x - tx) || 1, tag: 'sniff',
      onStart: () => { if (!b.isDoing('nap') && !b.busy()) b.plan([{ type: 'pose', pose: 'stand', dur: 1.8, lookAt: () => a.head(world.now), tailWag: 0.9 }]); } },
  ]);
}

// ---------------------------------------------------------------- the brain
export function homeBrain(a, world) {
  const { L, home, now } = world;
  const n = a.dog.needs;
  const nr = a.memo.near;
  if (nr && nr.phase !== 'come') // up close at the glass: stay put, looking at you
    return [{ type: 'pose', pose: 'sit', dur: 1.5, tag: 'near', ignoreFinger: true, expression: nr.coax ? 'sad' : 'happy', tailWag: nr.coax ? 0.3 : 0.9, lookAt: nr.look }];
  if (a.idleFor < (a.memo.pause ?? 0.8)) return null;
  if (world.stage && world.stage.actor !== a) { // something is happening with another dog: watch it
    const s = world.stage, sa = s.actor;
    if (Math.random() < 0.6) { const p = spotFor(a, world, false); return [{ type: 'goto', ...p }, { type: 'pose', pose: Math.random() < 0.7 ? 'sit' : 'lie', dur: R(3, 6), lookAt: () => sa.head(world.now), expression: 'curious', tailWag: 0.7 }]; }
  }
  a.memo.pause = R(0.4, 1.6);
  if (a.dog.hiding && !(n.thirst < 50 && home.water > 4 && !world.locks.water) && !(n.hunger < 50 && home.food && home.food.amount > 4 && !world.locks.food)) return hideBrain(a, world);
  if (n.energy < 26) { goNap(a, world); return null; }
  if (n.thirst < 50 && home.water > 4 && !world.locks.water) { goDrink(a, world); return null; }
  if (n.hunger < 50 && home.food && home.food.amount > 4 && !world.locks.food) { goEat(a, world); return null; }
  if (a.memo.poopIn <= 0 && (home.poops || []).length < 3) { a.memo.poopIn = poopDelay(a, world); goPoop(a, world); return null; }

  const pup = stageOfActor(a, world) === 'puppy', P = a.dog.personality || {};
  const sel = world.selected === a;
  // the selected dog drifts back to the front of the room, close to the player
  if (sel && a.y < L.walkY0 + (L.walkY1 - L.walkY0) * 0.45) {
    const p = spotFor(a, world, true);
    return [{ type: 'goto', ...p, tag: 'front' }, { type: 'pose', pose: 'sit', dur: R(1.5, 3), lookAt: { x: p.x, y: p.y + 400 }, tailWag: 0.9 }];
  }
  if (droopy(a)) { // neglected: mopes about slowly, lies down, whines
    const p = spotFor(a, world);
    if (Math.random() < 0.5) return [{ type: 'pose', pose: 'lie', dur: R(4, 7), expression: 'sad', tailWag: 0.05, lookAt: (x) => ({ x: x.x + x.facing * 60, y: x.y + 30 }), onStart: x => { if (Math.random() < 0.5) { world.sfx('whine'); x.emote(x.dog.needs.hunger < x.dog.needs.thirst ? 'food' : 'water', 2.4); } } }];
    return [{ type: 'goto', ...p, speedMul: 0.5, expression: 'sad', tailWag: 0.05 }, { type: 'pose', pose: 'sit', dur: R(2, 4), expression: 'sad', tailWag: 0.05, lookAt: (x) => ({ x: x.x + x.facing * 60, y: x.y + 40 }) }];
  }
  const others = world.actors.filter(o => o !== a && !(world.stage && world.stage.actor === o) && !o.isDoing('nap') && !o.isDoing('eat') && !o.isDoing('drink') && !o.isDoing('held'));
  const friend = others.length ? others[Math.floor(Math.random() * others.length)] : null;
  const en = n.energy / 100;
  const choice = pickW([
    [3, 'wander'], [2.2, 'sniff'], [1.6, 'sit'], [1 + (1 - en) * 2, 'lie'],
    [friend && n.energy > 45 && friend.dog.needs.energy > 45 ? 1.4 * en * (0.5 + (P.energy ?? 0.5)) : 0, 'play'],
    [friend ? 0.8 : 0, 'sniffdog'],
    [pup ? 0.9 * en : 0.3 * en, 'zoomies'],
    [sel ? 0.12 : 0.6, 'window'],
    [world.toys.length ? 0.7 * en : 0, 'toy'],
    [pup ? 0.5 : 0.25, 'spin'],
  ]);
  const spot = spotFor(a, world);
  switch (choice) {
    case 'wander': return [{ type: 'goto', ...spot }, { type: 'pose', pose: 'stand', dur: R(0.6, 1.8) }];
    case 'sniff': return [{ type: 'goto', ...spot }, { type: 'pose', pose: 'stand', dur: R(1.4, 2.6), expression: 'curious', lookAt: (a) => ({ x: a.x + a.facing * 70, y: a.y + 14 + Math.sin(a.t * 9) * 4 }), tailWag: 0.7,
      onTick: (a, dt, t) => { t.d = (t.d || 0) - dt; if (t.d <= 0) { t.d = 0.5; const m = a.mouth(now); world.fx.spawn('dust', m.x, a.y, { vy: -10, life: 0.8, size: 10 }); } } }];
    case 'sit': return [{ type: 'pose', pose: 'sit', dur: R(2, 5) }];
    case 'lie': return [{ type: 'goto', ...spot }, { type: 'pose', pose: 'lie', dur: R(3, 7) }];
    case 'play': playTogether(a, friend, world); return null;
    case 'sniffdog': sniffDog(a, friend, world); return null;
    case 'zoomies': {
      const pts = [spotFor(a, world), spotFor(a, world), spotFor(a, world)];
      return [{ type: 'pose', pose: 'bow', dur: 0.5, expression: 'excited', tailWag: 1, onStart: a => world.sfx('yip') },
        ...pts.map(p => ({ type: 'goto', ...p, run: true, speedMul: 1.2, expression: 'excited', tailWag: 1 })),
        { type: 'pose', pose: 'sit', dur: 1.5, expression: 'happy', tailWag: 1, onStart: () => world.sfx('pant') }];
    }
    case 'window': {
      const w = L.window;
      return [{ type: 'goto', x: w.x + w.w / 2 + R(-50, 50), y: L.walkY0 + 4 }, { type: 'pose', pose: 'sit', dur: R(2.5, 4), lookAt: { x: w.x + w.w / 2, y: w.y + w.h / 2 }, expression: 'curious', tailWag: 0.6,
        onStart: (a) => { if (Math.random() < 0.35) { a.emote('!', 1.5); world.sfx('bark'); a.hop(50); } } }];
    }
    case 'toy': {
      const toy = world.toys[Math.floor(Math.random() * world.toys.length)];
      const bx = L.basket.x - 46;
      return [{ type: 'goto', x: bx, y: L.basket.y + 8 }, { type: 'pose', pose: 'dig', dur: 0.9, face: 1, onStart: () => world.sfx('pop') },
        { type: 'do', fn: a => { a.carry = toy; a.hop(60); world.sfx(toy === 'squeaky' ? 'squeak' : 'pop'); } },
        { type: 'goto', ...spotFor(a, world), run: true, expression: 'excited', tailWag: 1 },
        { type: 'pose', pose: 'lie', dur: R(3, 5), expression: 'happy', tailWag: 0.8, onTick: (a, dt, t) => { t.c = (t.c || 0) - dt; if (t.c <= 0) { t.c = 0.9; a.squashImpulse(0.05); if (toy === 'squeaky') world.sfx('squeak'); } } },
        { type: 'do', fn: a => { a.carry = null; const m = a.mouth(now); world.fx.burst('sparkle', m.x, m.y, 3, { speed: [20, 60], size: 14 }); a.dog.needs.fun = clamp(a.dog.needs.fun + 5); } }];
    }
    case 'spin': return [{ type: 'pose', pose: 'spin', dur: 1.2, expression: 'excited', tailWag: 1, onStart: () => world.sfx('yip') }, { type: 'pose', pose: 'sit', dur: 1.2 }];
  }
  return null;
}

// Neglect end point: a dog that was left hungry/thirsty for hours hides in the back corner, curled up
// facing the wall. It comes out to eat and drink, then waits (peeking at you) to be coaxed with slow pets.
// each dog has its own hiding place: the back corner by the toy basket, behind the bed, the far corner
export const hideSpot = (L, i = 0) => [{ x: 540 - 74, y: L.walkY0 }, { x: L.bed.x + 6, y: L.walkY0 }, { x: 540 - 200, y: L.walkY0 + 6 }][i % 3];
function hideBrain(a, world) {
  const sp = hideSpot(world.L, (world.actors || []).indexOf(a)), n = a.dog.needs;
  const there = Math.hypot(a.x - sp.x, a.y - sp.y) < 30;
  const ready = n.hunger >= 50 && n.thirst >= 50;
  const out = [];
  if (!there) out.push({ type: 'goto', x: sp.x, y: sp.y, speedMul: 0.55, stop: 6, tag: 'hide', noAvoid: true, expression: 'sad', tailWag: 0.05, ignoreFinger: true });
  if (ready) out.push({ type: 'pose', pose: 'sit', dur: R(3, 5), tag: 'hide', expression: 'sad', tailWag: 0.15, lookAt: x => ({ x: x.x - 140, y: x.y + 160 }), // peeking out at you
    onStart: x => { x.facing = -1; if (Math.random() < 0.4) x.emote('heart', 1.4); } });
  else out.push({ type: 'pose', pose: 'lie', dur: R(5, 8), tag: 'hide', face: 1, expression: 'sad', tailWag: 0, ignoreFinger: true, lookAt: x => ({ x: x.x + 90, y: x.y + 10 }),
    onStart: x => { x.facing = 1; if (Math.random() < 0.5) { world.sfx('whine'); x.emote(n.hunger < n.thirst ? 'food' : 'water', 2.4); } },
    onTick: (x) => { x.wiggle = Math.max(x.wiggle, 0.05); } });
  return out;
}

export function poopDelay(a, world) {
  const st = a.stage(world.now);
  return (st === 'puppy' ? R(70, 140) : st === 'young' ? R(110, 220) : R(170, 320)) * (droopy(a) ? 0.35 : 1); // neglect -> accidents
}

// Free bowl/bed locks held by actors that were interrupted.
export function releaseLocks(locks) {
  if (locks.food && !locks.food.isDoing('eat')) locks.food = null;
  if (locks.water && !locks.water.isDoing('drink')) locks.water = null;
  if (locks.bed && !locks.bed.isDoing('nap')) locks.bed = null;
}
