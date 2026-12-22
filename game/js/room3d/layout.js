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
