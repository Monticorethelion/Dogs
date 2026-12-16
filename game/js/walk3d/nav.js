// Getting around on foot in the 3D town: an A* search on one town-wide grid that follows the same rules as clampWalk
// (stay on what is walkable; only step onto the road on a zebra crossing or in a junction). Which cells are open is
// worked out lazily and cached for the whole walk (reset when an event adds a crossing), so repeat searches are cheap.
// Used to walk you both back to your loop when you end up off it, to steer a finger-lead over the nearest crossing
// when you point across a road, for the café and park trips, and by tests to prove nothing can strand you.
import { walkable, nearestStreet, canCross, KERB_U, crossingsVersion } from './world.js';

const _ns = {};
// may you stand here? (a person on foot with a dog on a lead)
export function passable(x, z) {
  if (!walkable(x, z)) return false;
  return nearestStreet(x, z, _ns).d >= KERB_U || canCross(x, z);
}
// the same with a little margin off kerbs (and in from the edge of what you can stand on), so a path drawn through
// open cells never grazes a kerb and gets nudged back
function roomy(x, z) {
  if (!walkable(x, z) || !walkable(x + 0.25, z) || !walkable(x - 0.25, z) || !walkable(x, z + 0.25) || !walkable(x, z - 0.25)) return false;
  return nearestStreet(x, z, _ns).d >= KERB_U + 0.2 || canCross(x, z);
}

export const navOpenAt = (x, z) => roomy(x, z);
// spots a walk-back got stuck at (this walk only): searches route round them. navBlock(x, z, r) / navUnblockAll()
const blocked = new Set();
export function navBlock(x, z, r = 0.8) {
  const i0 = Math.round((x - r - X0) / STEP), i1 = Math.round((x + r - X0) / STEP), j0 = Math.round((z - r - Z0) / STEP), j1 = Math.round((z + r - Z0) / STEP);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (Math.hypot(X0 + i * STEP - x, Z0 + j * STEP - z) <= r) blocked.add(j * NX + i);
}
export function navUnblockAll() { blocked.clear(); }
const STEP = 0.5, X0 = -125, Z0 = -145, NX = Math.ceil(250 / STEP) + 1, NZ = Math.ceil(290 / STEP) + 1;
let OPEN = null, ver = -1; // 0 unknown, 1 open, 2 blocked
export const navStats = { calls: 0, ms: 0, maxMs: 0, last: 0, cells: 0 };
function grid() { if (!OPEN || ver !== crossingsVersion()) { OPEN = new Uint8Array(NX * NZ); ver = crossingsVersion(); } return OPEN; }
function open(i, j) {
  if (i < 0 || j < 0 || i >= NX || j >= NZ) return false;
  const k = j * NX + i; let v = OPEN[k];
  if (!v) { v = OPEN[k] = roomy(X0 + i * STEP, Z0 + j * STEP) ? 1 : 2; }
  return v === 1;
}
// is the straight line a -> b legal on foot (sampled every 0.35 m)? extra(x, z) can allow more (the loop's own lane)
export function lineClear(a, b, extra = null) {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.35));
  grid();
  for (let t = 1; t <= n; t++) { const x = a.x + (b.x - a.x) * t / n, z = a.z + (b.z - a.z) * t / n; if (!roomy(x, z) && !(extra && extra(x, z))) return false; }
  return true;
}

// A* from `from` to the nearest cell where isGoal(x, z) holds. hint {x, z}: where the goal roughly is (guides the
// search; leave it out for a plain breadth-first flood). Returns simplified {x, z} waypoints ending on the goal, or null.
export function navPath(from, isGoal, { hint = null, maxCells = 30000 } = {}) {
  const t0 = performance.now(); grid(); let n = 0;
  const ci = (x) => Math.round((x - X0) / STEP), cj = (z) => Math.round((z - Z0) / STEP);
  let si = ci(from.x), sj = cj(from.z);
  if (!open(si, sj) || blocked.has(sj * NX + si)) { // you may be standing a hair over a kerb: start from the nearest open
    // cell you can actually step to from where you are (a straight line on ground you may stand on), never one over a kerb
    let best = null;
    const stepTo = (i, j) => { const n = Math.max(1, Math.ceil(Math.hypot(X0 + i * STEP - from.x, Z0 + j * STEP - from.z) / 0.15)); for (let t = 1; t <= n; t++) if (!passable(from.x + (X0 + i * STEP - from.x) * t / n, from.z + (Z0 + j * STEP - from.z) * t / n)) return false; return true; };
    for (let r = 1; r <= 8 && !best; r++) for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) if ((Math.abs(di) === r || Math.abs(dj) === r) && open(si + di, sj + dj) && (!best || di * di + dj * dj < best[2]) && stepTo(si + di, sj + dj)) best = [si + di, sj + dj, di * di + dj * dj];
    if (!best) return done(null);
    si = best[0]; sj = best[1];
  }
  const g = new Map(), prev = new Map(), closed = new Set();
  const h = hint ? (i, j) => Math.hypot(X0 + i * STEP - hint.x, Z0 + j * STEP - hint.z) : () => 0;
  // binary heap of [f, k]
  const heap = []; const push = (f, k) => { heap.push([f, k]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const k0 = sj * NX + si; g.set(k0, 0); push(h(si, sj), k0);
  let goal = -1;
  while (heap.length && n < maxCells) {
    const [, k] = pop(); if (closed.has(k)) continue; closed.add(k); n++;
    const i = k % NX, j = (k - i) / NX;
    if (isGoal(X0 + i * STEP, Z0 + j * STEP)) { goal = k; break; }
    const gk = g.get(k);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const a = i + di, b = j + dj; if (!open(a, b) || blocked.has(b * NX + a)) continue;
      if (di && dj && (!open(i + di, j) || !open(i, j + dj))) continue; // no cutting a blocked corner
      const kk = b * NX + a; if (closed.has(kk)) continue;
      const ng = gk + (di && dj ? 1.4142 : 1) * STEP;
      if (ng < (g.get(kk) ?? 1e18)) { g.set(kk, ng); prev.set(kk, k); push(ng + h(a, b), kk); }
    }
  }
  navStats.cells = n;
  if (goal < 0) return done(null);
  const raw = [];
  for (let k = goal; k !== undefined; k = prev.get(k)) { const i = k % NX; raw.push({ x: X0 + i * STEP, z: Z0 + ((k - i) / NX) * STEP }); if (k === k0) break; }
  raw.reverse();
  // simplify: keep a point only where the straight line from the last kept point would leave open ground
  const out = []; let a = { x: from.x, z: from.z };
  for (let i = 1; i < raw.length; i++) if (!lineClear(a, raw[i])) { out.push(raw[i - 1]); a = raw[i - 1]; }
  out.push(raw[raw.length - 1]);
  return done(out);
  function done(r) { const ms = performance.now() - t0; navStats.calls++; navStats.ms += ms; navStats.last = ms; if (ms > navStats.maxMs) { navStats.maxMs = ms; navStats.slowest = { from: [+from.x.toFixed(1), +from.z.toFixed(1)], hint: hint && [+hint.x.toFixed(1), +hint.z.toFixed(1)], found: !!r, cells: n }; } return r; }
}
