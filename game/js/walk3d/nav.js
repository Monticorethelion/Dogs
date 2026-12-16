// Getting around on foot in the 3D town: a small grid search that follows the same rules as clampWalk (stay on what
// is walkable, and only step onto the road on a zebra crossing or in a junction). Used to walk you both back to your
// loop when you end up somewhere off it (across the road after the café, off in the park), and by tests to prove
// every spot an event can take you to has a way back.
import { walkable, nearestStreet, canCross, KERB_U } from './world.js';

const _ns = {};
// may you stand here? (a person on foot with a dog on a lead)
export function passable(x, z) {
  if (!walkable(x, z)) return false;
  return nearestStreet(x, z, _ns).d >= KERB_U || canCross(x, z);
}

// Breadth-first search on a square grid round `from` (8-neighbour, no corner cutting through blocked cells).
// isGoal(x, z) -> true for cells you'd be happy to reach. Returns a list of {x, z} waypoints (simplified, ending on the
// goal) or null if no goal can be reached inside the search box.
export function navPath(from, isGoal, { radius = 48, step = 0.6 } = {}) {
  const N = Math.ceil(radius * 2 / step) + 1, x0 = from.x - radius, z0 = from.z - radius;
  const idx = (i, j) => j * N + i, cx = (i) => x0 + i * step, cz = (j) => z0 + j * step;
  const state = new Int8Array(N * N); // 0 unknown, 1 open, 2 blocked
  const cell = (i, j) => { const k = idx(i, j); if (!state[k]) state[k] = passable(cx(i), cz(j)) ? 1 : 2; return state[k] === 1; };
  const prev = new Int32Array(N * N).fill(-1), seen = new Uint8Array(N * N);
  let si = Math.round((from.x - x0) / step), sj = Math.round((from.z - z0) / step);
  // start: the nearest open cell (you may be standing a hair over a kerb)
  if (!cell(si, sj)) {
    let found = false;
    for (let r = 1; r < 6 && !found; r++) for (let di = -r; di <= r && !found; di++) for (let dj = -r; dj <= r && !found; dj++) {
      const i = si + di, j = sj + dj; if (i >= 0 && j >= 0 && i < N && j < N && cell(i, j)) { si = i; sj = j; found = true; }
    }
    if (!found) return null;
  }
  const q = new Int32Array(N * N); let qh = 0, qt = 0;
  q[qt++] = idx(si, sj); seen[idx(si, sj)] = 1;
  let goal = -1;
  while (qh < qt) {
    const k = q[qh++], i = k % N, j = (k - i) / N;
    if (isGoal(cx(i), cz(j))) { goal = k; break; }
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= N || b >= N) continue;
      const kk = idx(a, b); if (seen[kk]) continue;
      if (!cell(a, b)) continue;
      if (di && dj && (!cell(i + di, j) || !cell(i, j + dj))) continue;
      seen[kk] = 1; prev[kk] = k; q[qt++] = kk;
    }
  }
  if (goal < 0) return null;
  const raw = [];
  for (let k = goal; k >= 0; k = prev[k]) { const i = k % N; raw.push({ x: cx(i), z: cz((k - i) / N) }); }
  raw.reverse();
  // simplify: keep a point only where the straight line from the last kept point would leave open ground
  const out = [];
  let a = raw[0];
  const clear = (p, q2) => { const n = Math.ceil(Math.hypot(q2.x - p.x, q2.z - p.z) / (step * 0.5)); for (let t = 1; t < n; t++) { const x = p.x + (q2.x - p.x) * t / n, z = p.z + (q2.z - p.z) * t / n; if (!passable(x, z)) return false; } return true; };
  for (let i = 2; i < raw.length; i++) if (!clear(a, raw[i])) { out.push(raw[i - 1]); a = raw[i - 1]; }
  out.push(raw[raw.length - 1]);
  return out;
}
