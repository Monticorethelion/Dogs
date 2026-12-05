// Floor plan of the 3D home, in metres. The camera side (+Z) is open like a dollhouse; walls stand at
// x = -HX (left), x = +HX (right), z = -HZ (back), z = +HZ (front, cut away while the camera is there).
// Everything that walks or is placed in the room uses these spots, so logic never depends on rendering.
export const HX = 1.6, HZ = 1.4, WALL_H = 2.2;

export const ROOM = {
  HX, HZ, WALL_H,
  walk: { x0: -HX + 0.28, x1: HX - 0.28, z0: -HZ + 0.3, z1: HZ - 0.22 },
  bed: { x: -1.02, z: -0.86, r: 0.42 },              // back-left, by the lamp
  food: { x: -1.3, z: 0.18, r: 0.13 },               // dining mat along the left wall
  water: { x: -1.3, z: 0.62, r: 0.13 },
  basket: { x: 1.22, z: -1.02, r: 0.24 },            // toy basket, back-right corner
  plant: { x: 0.62, z: -1.16, r: 0.2 },
  lamp: { x: -1.38, z: -1.2, r: 0.16 },
  window: { x: -0.12, y: 1.32, w: 1.1, h: 0.95 },     // on the back wall
  rug: { x: 0.18, z: 0.22 },
  tub: { x: 0.35, z: 0.55 },                         // bath tub appears here
  tug: { x: 0.35, z: 0.2 },
  front: { x: 0.1, z: 1.0 },                          // where called dogs line up
  center: { x: 0.05, z: 0.15 },
};

// Is a floor point free of furniture? (dogs never wander through the bed, bowls, basket, tub)
export function freeSpot(x, z, pad = 0.12, extra = null) {
  const R = ROOM, w = R.walk;
  if (x < w.x0 || x > w.x1 || z < w.z0 || z > w.z1) return false;
  for (const k of ['bed', 'food', 'water', 'basket', 'plant', 'lamp']) { const f = R[k]; if (Math.hypot(x - f.x, z - f.z) < f.r + pad) return false; }
  if (extra) for (const f of extra) if (Math.hypot(x - f.x, z - f.z) < (f.r || 0.3) + pad) return false;
  return true;
}
// Push a point out of furniture (for walkers), returns {x,z}.
export function pushOut(x, z, rad, skip = null) {
  const R = ROOM;
  for (const k of ['bed', 'food', 'water', 'basket', 'plant', 'lamp']) {
    if (skip && skip.includes(k)) continue;
    const f = R[k], dx = x - f.x, dz = z - f.z, d = Math.hypot(dx, dz), need = f.r + rad;
    if (d < need) { const s = (need - d) / Math.max(0.001, d); x += (dx || 0.01) * s; z += dz * s; }
  }
  const w = R.walk;
  return { x: Math.max(w.x0, Math.min(w.x1, x)), z: Math.max(w.z0, Math.min(w.z1, z)) };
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
    if (d > 0.6) return { x, z };
    if (d > bestD) { bestD = d; best = { x, z }; }
  }
  return best || { x: ROOM.center.x + R_(-0.3, 0.3), z: ROOM.center.z + R_(-0.2, 0.2) };
}
// Each hiding dog has its own gloomy corner (behind the basket, beside the bed, far right).
export const hideSpot = (i = 0) => [{ x: 1.32, z: -0.62 }, { x: -0.48, z: -1.1 }, { x: 1.3, z: 0.75 }][i % 3];

// Legacy 2D poop coordinates (logical px from the old flat room) -> floor metres.
export function legacyToFloor(p, H = 1200) {
  const x = ((p.x - 40) / 460) * (ROOM.walk.x1 - ROOM.walk.x0) + ROOM.walk.x0;
  const top = 150 + (H - 104 - 96 - 150) * 0.42, bottom = H - 104 - 96;
  const z = ((p.y - top) / Math.max(1, bottom - top)) * (ROOM.walk.z1 - ROOM.walk.z0) + ROOM.walk.z0;
  return { x: Math.max(ROOM.walk.x0, Math.min(ROOM.walk.x1, x)), z: Math.max(ROOM.walk.z0, Math.min(ROOM.walk.z1, z)) };
}
