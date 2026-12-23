// Floor plan of the 3D home, in metres. The camera side (+Z) is open like a dollhouse; walls stand at
// x = -HX (left), x = +HX (right), z = -HZ (back), z = +HZ (front, cut away while the camera is there).
// Everything that walks or is placed in the room uses these spots, so logic never depends on rendering.
export const HX = 2.3, HZ = 2.15, WALL_H = 2.6;

export const ROOM = {
  HX, HZ, WALL_H,
  walk: { x0: -HX + 0.28, x1: HX - 0.28, z0: -HZ + 0.3, z1: HZ - 0.22 },
  stage: { x0: -1.3, x1: 1.3, z0: -0.9, z1: 1.35 },   // open middle of the floor: close-ups and care happen here
  bed: { x: -1.58, z: -1.5, r: 0.42 },               // back-left, by the lamp
  food: { x: -HX + 0.3, z: 0.1, r: 0.13 },           // dining mat along the left wall, room for two dogs side by side
  water: { x: -HX + 0.3, z: 0.7, r: 0.13 },
  basket: { x: 1.88, z: -1.74, r: 0.24 },            // toy basket, back-right corner
  plant: { x: 1.12, z: -1.86, r: 0.24 },
  lamp: { x: -2.07, z: -1.94, r: 0.16 },
  window: { x: -0.2, y: 1.5, w: 1.5, h: 1.15 },       // on the back wall
  rug: { x: 0.12, z: 0.3 },
  table: { x: HX - 0.36, z: 0.62, r: 0.36, h: 0.58 },  // skirted side table on the right wall: a hidey hole underneath
  cushions: [{ x: 1.8, z: -0.5, r: 0.25 }, { x: -1.7, z: 1.6, r: 0.25 }], // floor cushions: more nap spots
  tub: { x: 0.35, z: 0.6 },                          // bath tub appears here
  tug: { x: 0.35, z: 0.3 },
  front: { x: 0.1, z: 1.4 },                          // where called dogs line up
  center: { x: 0.05, z: 0.2 },
};
export const onStage = (x, z) => { const s = ROOM.stage; return { x: Math.max(s.x0, Math.min(s.x1, x)), z: Math.max(s.z0, Math.min(s.z1, z)) }; };

// Every solid floor obstacle as { k, x, z, r, h } (cushions are soft: dogs may step on them, so not listed).
let _furn = null;
export function furniture() {
  if (!_furn) {
    const R = ROOM, hs = { bed: 0.24, food: 0.08, water: 0.08, basket: 0.24, plant: 1.3, lamp: 1.45, table: R.table.h };
    _furn = ['bed', 'food', 'water', 'basket', 'plant', 'lamp', 'table'].map(k => ({ k, x: R[k].x, z: R[k].z, r: R[k].r, h: hs[k] }));
  }
  return _furn;
}
// Is a floor point free of furniture? (dogs never wander through the bed, bowls, basket, tub)
export function freeSpot(x, z, pad = 0.12, extra = null) {
  const R = ROOM, w = R.walk;
  if (x < w.x0 || x > w.x1 || z < w.z0 || z > w.z1) return false;
  for (const f of furniture()) if (Math.hypot(x - f.x, z - f.z) < f.r + pad) return false;
  if (extra) for (const f of extra) if (Math.hypot(x - f.x, z - f.z) < (f.r || 0.3) + pad) return false;
  return true;
}
// Push a point out of furniture (for walkers), returns {x,z}.
export function pushOut(x, z, rad, skip = null) {
  const R = ROOM;
  for (const f of furniture()) {
    if (skip && skip.includes(f.k)) continue;
    const dx = x - f.x, dz = z - f.z, d = Math.hypot(dx, dz), need = f.r + rad;
    if (d < need) { const s = (need - d) / Math.max(0.001, d); x += (dx || 0.01) * s; z += dz * s; }
  }
  const w = R.walk;
  return { x: Math.max(w.x0, Math.min(w.x1, x)), z: Math.max(w.z0, Math.min(w.z1, z)) };
}
// The nearest open floor point to x, z (for things left on the floor, which must stay reachable).
export function nearestFree(x, z, pad = 0.08) {
  for (let i = 0; i < 400; i++) {
    const r = 0.03 * Math.sqrt(i) * 1.6, an = i * 2.39996, px = x + Math.cos(an) * r, pz = z + Math.sin(an) * r;
    if (freeSpot(px, pz, pad)) return { x: px, z: pz };
  }
  return pushOut(x, z, pad);
}
// ---------------------------------------------------------------- solid bodies
// A dog on the floor is three circles in a row (chest and head, belly, hips), sized by its length. bodyPush says how
// far to move it so that none of them is inside a piece of furniture, `extra` circles or a wall.
const BODY = [[0.46, 0.13], [0.06, 0.19], [-0.34, 0.15]]; // [offset along the body, radius], as shares of the length
export const solids = () => furniture().filter(f => f.h >= 0.12); // bowls are low enough to step over
const skirt = f => f.r + (f.k === 'table' ? 0.09 : f.k === 'basket' || f.k === 'plant' ? 0.03 : 0); // cloth, rim and leaves reach past r
export function bodyPush(x, z, heading, len, { skip = null, extra = null } = {}) {
  const s = Math.sin(heading), c = Math.cos(heading), list = extra ? solids().concat(extra) : solids();
  let px = 0, pz = 0;
  for (let it = 0; it < 3; it++) {
    let moved = false;
    for (const [o, r] of BODY) {
      const R = r * len, bx = x + px + s * o * len, bz = z + pz + c * o * len;
      for (const f of list) {
        if (skip && skip.includes(f.k)) continue;
        const dx = bx - f.x, dz = bz - f.z, d = Math.hypot(dx, dz) || 1e-4, deep = skirt(f) + R - d;
        if (deep > 0) { px += dx / d * deep; pz += dz / d * deep; moved = true; }
      }
      const wx = Math.max(-HX + R, Math.min(HX - R, bx)) - bx, wz = Math.max(-HZ + R, Math.min(HZ - R, bz)) - bz;
      if (wx || wz) { px += wx; pz += wz; moved = true; }
    }
    if (!moved) break;
  }
  return { x: px, z: pz };
}
// The muzzle reaches past those circles and turns with the head: how far to move a nose at x, z so that it is out of
// the walls and of furniture as tall as a face.
export function noseOut(x, z, len, skip = null) {
  const r = 0.05 * len; let px = Math.max(-HX + r, Math.min(HX - r, x)) - x, pz = Math.max(-HZ + r, Math.min(HZ - r, z)) - z;
  for (const f of furniture()) {
    if (f.h <= 0.4 || (skip && skip.includes(f.k))) continue;
    const dx = x - f.x, dz = z - f.z, d = Math.hypot(dx, dz) || 1e-4, deep = f.r + r - d;
    if (deep > 0) { px += dx / d * deep; pz += dz / d * deep; }
  }
  return { x: px, z: pz };
}
// The nearest place to x, z where a dog this long can stand and turn round without touching anything.
export function standSpot(x, z, len, { skip = null, extra = null } = {}) {
  const pad = len * 0.5 + 0.03, list = extra ? solids().concat(extra) : solids();
  const ok = (px, pz) => Math.abs(px) <= HX - pad && Math.abs(pz) <= HZ - pad && list.every(f => (skip && skip.includes(f.k)) || Math.hypot(px - f.x, pz - f.z) >= skirt(f) + pad);
  for (let i = 0; i < 700; i++) { const r = 0.045 * Math.sqrt(i), an = i * 2.39996, px = x + Math.cos(an) * r, pz = z + Math.sin(an) * r; if (ok(px, pz)) return { x: px, z: pz }; }
  return { x, z };
}
// Walking from x, z to tx, tz: the point to head for next, so the path bends round whatever stands in the way.
// `memo` (kept on the walk) remembers which side was chosen, so a dog never dithers in front of the table.
export function wayRound(x, z, tx, tz, len, memo, { skip = null, extra = null } = {}) {
  const list = extra ? solids().concat(extra) : solids(), edge = len * 0.2;
  let nx = tx, nz = tz;
  for (let hop = 0; hop < 3; hop++) {
    const vx = nx - x, vz = nz - z, L = Math.hypot(vx, vz); if (L < 0.02) break;
    let hit = null, hitU = L;
    for (const f of list) {
      if (skip && skip.includes(f.k)) continue;
      const fx = f.x - x, fz = f.z - z, d = Math.hypot(fx, fz) || 1e-4;
      // keep a body's width away, or less if the walk starts or ends right beside it
      const keep = Math.min(skirt(f) + len * 0.3 + 0.04, d * 0.98, Math.max(skirt(f), Math.hypot(f.x - tx, f.z - tz) * 0.98));
      const u = (fx * vx + fz * vz) / L; if (u <= 0 || u >= L) continue;
      if (Math.abs(fx * vz - fz * vx) / L < keep - 0.005 && u < hitU) { hitU = u; hit = { f, d, keep, a: Math.atan2(fx, fz) }; }
    }
    if (!hit) break;
    const { f, d, keep, a } = hit, open = Math.asin(Math.min(1, keep / d)), run = Math.sqrt(Math.max(0.0025, d * d - keep * keep));
    const side = sd => {
      const an = a + sd * (open + 0.03), px = x + Math.sin(an) * run, pz = z + Math.cos(an) * run;
      const by = skirt(f) + edge, qx = f.x + Math.sin(a + sd * Math.PI / 2) * by, qz = f.z + Math.cos(a + sd * Math.PI / 2) * by, over = (u, v) => Math.max(0, Math.abs(u) - HX + edge) + Math.max(0, Math.abs(v) - HZ + edge);
      const out = over(px, pz) + over(qx, qz); // no way through between it and the wall
      return { px, pz, cost: run + Math.hypot(tx - px, tz - pz) + out * 50 + (memo.key === f.k && memo.side === sd ? -0.4 : 0) };
    };
    const l = side(-1), r = side(1), sd = l.cost < r.cost ? -1 : 1, best = sd < 0 ? l : r;
    if (hop === 0 || memo.key === f.k) { memo.key = f.k; memo.side = sd; }
    // look a little past the tangent point, so the dog rounds the corner instead of stopping at it
    const reach = Math.max(run, 0.25), an = a + sd * (open + 0.03); nx = x + Math.sin(an) * reach; nz = z + Math.cos(an) * reach;
    if (best.cost > 1e6) break;
  }
  return { x: nx, z: nz };
}
// Where a dog this long should stand to pick something up at x, z: nose on it, body clear of everything, not far from fx, fz.
export function reachSpot(x, z, fx, fz, len) {
  let best = null, bs = 1e9; const nose = len * 0.52, a0 = Math.atan2(x - fx, z - fz), off = (px, pz, h) => { const p = bodyPush(px, pz, h, len); return Math.hypot(p.x, p.z); };
  for (let i = 0; i < 24; i++) {
    const turn = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12, h = a0 + turn, s = Math.sin(h), c = Math.cos(h), sx = x - s * nose, sz = z - c * nose, p = bodyPush(sx, sz, h, len);
    // how far the nose stays from it, and whether the dog could walk in and back out of there at all
    const miss = Math.hypot(p.x, p.z) + off(sx + p.x, sz + p.z, h) * 4 + off(sx + p.x - s * len * 0.5, sz + p.z - c * len * 0.5, h), sc = miss * 12 + Math.abs(turn) * 0.25;
    if (sc < bs) { bs = sc; best = { x: sx + p.x, z: sz + p.z, face: h, miss }; }
  }
  if (best.miss > 0.1) { const p = standSpot(x, z, len); return { ...p, face: Math.atan2(x - p.x, z - p.z), miss: best.miss }; } // out of reach: wait beside it
  return best;
}
// Lying down at x, z: the heading nearest `want` that keeps the whole body off the furniture and walls.
export function restHeading(x, z, len, want, opts) {
  let best = want, bs = 1e9;
  for (let i = 0; i < 24; i++) {
    const off = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12, p = bodyPush(x, z, want + off, len * 1.1, opts), sc = Math.hypot(p.x, p.z) * 20 + Math.abs(off) * 0.3;
    if (sc < bs) { bs = sc; best = want + off; }
  }
  return best;
}
const R_ = (a, b) => a + Math.random() * (b - a);
// front: nearer the camera side; back: further back. others: [{x,z}] to keep clear of.
export function randomSpot(tries = 14, { front = false, back = false, others = null, extra = null } = {}) {
  const w = ROOM.walk;
  const z0 = front ? (w.z0 + w.z1) / 2 : w.z0, z1 = back ? w.z0 + (w.z1 - w.z0) * 0.6 : w.z1;
  let best = null, bestD = -1;
  for (let i = 0; i < tries; i++) {
    const x = R_(w.x0, w.x1), z = R_(z0, z1);
    if (!freeSpot(x, z, 0.14, extra)) continue;
    if (!others || !others.length) return { x, z };
    const d = Math.min(...others.map(o => Math.hypot(o.x - x, o.z - z)));
    if (d > 0.9) return { x, z };
    if (d > bestD) { bestD = d; best = { x, z }; }
  }
  return best || { x: ROOM.center.x + R_(-0.3, 0.3), z: ROOM.center.z + R_(-0.2, 0.2) };
}
// Hiding places for a neglected dog, each sized to the dog so it never pokes into a wall, the bed or the basket.
// It lies crouched, facing out at the room: under the skirted table (only its face shows in the gap of the cloth),
// tucked in behind the big plant by the window, or squeezed between the toy basket and the right wall.
//   HIDES[i].at(len, rad) -> { x, z, face, under }
export const HIDES = [
  { id: 'table', under: 'table', maxLen: 1.0, at: (len) => ({ x: ROOM.table.x - 0.03, z: Math.max(ROOM.table.z + 0.3 - len * 0.5, ROOM.table.z - 0.33 + len * 0.5), face: -0.1 }) },
  { id: 'plant', under: 'plant', at: (len, rad) => ({ x: ROOM.plant.x - ROOM.plant.r - rad * 0.5, z: -HZ + 0.04 + len * 0.47, face: 0.42 }) },
  { id: 'basket', under: 'basket', at: (len) => ({ x: HX - 0.07 - len * 0.45, z: ROOM.basket.z + ROOM.basket.r + 0.05 + len * 0.27, face: -Math.PI / 2 + 0.55 }) },
];
export function hideSpot(i = 0, len = 0.4, rad = 0.2) { const h = HIDES[i % HIDES.length]; return { ...h.at(len, rad), under: h.under, id: h.id }; }

// Legacy 2D poop coordinates (logical px from the old flat room) -> floor metres.
export function legacyToFloor(p, H = 1200) {
  const x = ((p.x - 40) / 460) * (ROOM.walk.x1 - ROOM.walk.x0) + ROOM.walk.x0;
  const top = 150 + (H - 104 - 96 - 150) * 0.42, bottom = H - 104 - 96;
  const z = ((p.y - top) / Math.max(1, bottom - top)) * (ROOM.walk.z1 - ROOM.walk.z0) + ROOM.walk.z0;
  return { x: Math.max(ROOM.walk.x0, Math.min(ROOM.walk.x1, x)), z: Math.max(ROOM.walk.z0, Math.min(ROOM.walk.z1, z)) };
}
