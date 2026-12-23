// The 3D town of Bramblewick for walks. Built procedurally from the same street graph as the hand-drawn map
// (walk/town.js), so the route you trace is the route you walk. Static scenery is merged into vertex-coloured
// chunks (one solid + one glow draw call per 32 m cell, frustum culled), lit by a day/night rig from game.now().
//
//   const world = buildWorld({ tod, seed })   -> { scene, update(dt, focus, camera), dispose(), groundY(x,z), clampWalk(v),
//                                                 walkable(x,z), places, lamps, setTod(tod), parkField }
//   routePath(route, nodeX)                   -> { total, at(s, out), project(x, z, s0, s1), pts }
// Units: metres. Map units -> metres by S (the map's 500 x 700 units become ~170 x 240 m).
import { THREE } from '../gfx/gfx.js';
import * as town from '../walk/town.js';
import { PX_PER_UNIT } from '../walk/events.js';
import { Geo, prims, canvasTex, disposePrims } from './geo.js';
import { font, PAL } from '../ui.js';

export const S = 0.34;                   // metres per map unit
export const PXM = S / PX_PER_UNIT;      // metres per walk-track px (events.js positions)
export const ROAD_HW = 2.7, PAVE_HW = 5.2, WALK_U = 3.9;
const CELL = 32;
export const toWorld = (mx, my) => ({ x: (mx - 250) * S, z: (my - 350) * S });
export const toMap = (x, z) => ({ x: x / S + 250, y: z / S + 350 });

// ---------- terrain ----------
const HILL = { ...toWorld(74, 112), rx: 86 * S * 1.25, rz: 68 * S * 1.25 };
const PARK = { ...toWorld(128, 318), rx: 92 * S, rz: 62 * S };
export function hillH(x, z) {
  const r2 = ((x - HILL.x) / HILL.rx) ** 2 + ((z - HILL.z) / HILL.rz) ** 2;
  if (r2 >= 1) return 0; const f = 1 - r2; return 3.4 * f * f * (3 - 2 * f);
}
export function groundY(x, z) {
  const m = toMap(x, z), sea = m.x - town.coastX(m.y);
  return hillH(x, z) - (sea > 0 ? Math.min(1.2, sea * 0.05) : 0);
}
export const inParkW = (x, z) => ((x - PARK.x) / PARK.rx) ** 2 + ((z - PARK.z) / PARK.rz) ** 2 < 1;
const inHillW = (x, z) => ((x - HILL.x) / HILL.rx) ** 2 + ((z - HILL.z) / HILL.rz) ** 2 < 0.8;
const beachK = (x, z) => { const m = toMap(x, z); return m.x - town.coastX(m.y); }; // > 0 sea, > -28 sand

// ---------- streets ----------
const SEGS = []; // {ax,az,bx,bz,key}
const EDGEPTS = {};
for (const [a, b] of town.EDGES) {
  const k = town.edgeKey(a, b), pts = [];
  const n = Math.max(8, Math.round(town.edgeLen(a, b) * S / 1.6));
  for (let i = 0; i <= n; i++) { const p = town.edgePoint(a, b, i / n), w = toWorld(p.x, p.y); pts.push(w); }
  EDGEPTS[k] = { a, b, pts };
  for (let i = 1; i < pts.length; i++) SEGS.push({ ax: pts[i - 1].x, az: pts[i - 1].z, bx: pts[i].x, bz: pts[i].z, key: k });
}
// nearest point on any street centreline (exact; a bucket grid makes the common, near-a-street case cheap: it runs
// several times a frame for clamping and thousands of times for a path search)
const NB = 8, NB_R = 12, NBX0 = -130, NBZ0 = -150, NBW = Math.ceil(260 / NB), NBH = Math.ceil(300 / NB);
const BUCKETS = new Array(NBW * NBH);
function segD2(s, x, z, out) {
  const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1;
  let t = ((x - s.ax) * dx + (z - s.az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = s.ax + dx * t, pz = s.az + dz * t; if (out) { out.px = px; out.pz = pz; }
  return (x - px) ** 2 + (z - pz) ** 2;
}
{
  const reach = NB_R + NB * 0.7072, _o = {};
  for (let j = 0; j < NBH; j++) for (let i = 0; i < NBW; i++) {
    const cx = NBX0 + (i + 0.5) * NB, cz = NBZ0 + (j + 0.5) * NB;
    BUCKETS[j * NBW + i] = SEGS.filter(sg => segD2(sg, cx, cz, _o) <= reach * reach);
  }
}
const _sp = {};
function scan(list, x, z, out) {
  let best = 1e18;
  for (const sg of list) { const d = segD2(sg, x, z, _sp); if (d < best) { best = d; out.x = _sp.px; out.z = _sp.pz; out.key = sg.key; } }
  return best;
}
export function nearestStreet(x, z, out = {}) {
  const i = Math.floor((x - NBX0) / NB), j = Math.floor((z - NBZ0) / NB);
  let best = 1e18;
  if (i >= 0 && j >= 0 && i < NBW && j < NBH) best = scan(BUCKETS[j * NBW + i], x, z, out);
  if (best > NB_R * NB_R) best = scan(SEGS, x, z, out);
  out.d = Math.sqrt(best); return out;
}
// distance from a point to one street's centreline (by its edge key)
const SEGS_BY_KEY = {}; for (const sg of SEGS) (SEGS_BY_KEY[sg.key] = SEGS_BY_KEY[sg.key] || []).push(sg);
export function streetDist(x, z, key) { const l = SEGS_BY_KEY[key]; return l ? Math.sqrt(scan(l, x, z, {})) : 1e9; }
const _ns = {};
export function walkable(x, z) {
  if (beachK(x, z) > -2) return false;
  if (nearestStreet(x, z, _ns).d <= PAVE_HW) return true;
  return inParkW(x, z) || inHillW(x, z) || beachK(x, z) > -26;
}
// junctions: the only places people (and dogs on leads) step off the kerb; zebra crossings are painted there
const NODEW = Object.values(town.NODES).map(n => toWorld(n.x, n.y));
export const CROSS_D = ROAD_HW * 1.25 + 1.5, JUNCTION_R = CROSS_D + 1.0;
export function nearJunction(x, z, r = JUNCTION_R) { for (const p of NODEW) if (Math.abs(p.x - x) < r && Math.abs(p.z - z) < r && Math.hypot(p.x - x, p.z - z) < r) return true; return false; }
export const KERB_U = ROAD_HW + 0.34;
// zebra crossings: every junction arm gets one (arms meeting at a tight angle share a wider one), plus any mid-street
// crossing an event adds (the café's bowl across the road). A crossing is a band you may walk over the road on.
//   {x, z: centre on the road; ax, az: unit along the street; hw: half width along the street; hl: half length across}
export const CROSSINGS = [];
let crossVer = 0; export const crossingsVersion = () => crossVer; // bumps when an event adds one (path caches reset)
const CROSS_SLACK = 0.9; // a little give either side of the paint, so you can cut the corner a touch
export function onCrossing(x, z) {
  for (const c of CROSSINGS) {
    const dx = x - c.x, dz = z - c.z;
    if (Math.abs(dx * c.ax + dz * c.az) < c.hw + CROSS_SLACK && Math.abs(dx * c.az - dz * c.ax) < c.hl) return true;
  }
  return false;
}
// on the road just past the side of a crossing's band (or a junction's circle): put the point back on its edge,
// keeping how far across you are, so a diagonal drag slides over the crossing instead of snapping to a kerb
function backOntoCrossing(v) {
  for (const c of CROSSINGS) {
    const dx = v.x - c.x, dz = v.z - c.z, along = dx * c.ax + dz * c.az, across = dx * c.az - dz * c.ax, edge = c.hw + CROSS_SLACK;
    if (Math.abs(across) < c.hl && Math.abs(along) < edge + 0.5) {
      const a = Math.sign(along) * (edge - 0.02);
      v.x = c.x + c.ax * a + c.az * across; v.z = c.z + c.az * a - c.ax * across; return true;
    }
  }
  for (const p of NODEW) {
    const dx = v.x - p.x, dz = v.z - p.z, r = Math.hypot(dx, dz);
    if (r < JUNCTION_R + 0.5 && r > 1e-3) { const k = (JUNCTION_R - 0.02) / r; v.x = p.x + dx * k; v.z = p.z + dz * k; return true; }
  }
  return false;
}
// a junction and its arm crossings are one crossable area: the bit of road between the junction's circle and each arm's
// zebra (an arm's crossing sits a few metres out when streets meet at a tight angle) is open too, so the rules match
// what you'd expect from the paint and there's never a blocked sliver to get pinned in
function inApron(x, z) {
  for (const c of CROSSINGS) {
    if (!c.node || c.extra) continue;
    const N = c.N; if (Math.abs(x - N.x) > c.d + 4 || Math.abs(z - N.z) > c.d + 4) continue;
    if (Math.hypot(x - N.x, z - N.z) < c.d + c.hw && streetDist(x, z, c.edge) < KERB_U + 0.05) return true;
  }
  return false;
}
export const canCross = (x, z) => nearJunction(x, z) || onCrossing(x, z) || inApron(x, z);
// nearest crossing to a point: {c, d}
export function nearestCrossing(x, z) {
  let best = null, bd = 1e9;
  for (const c of CROSSINGS) { const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } }
  return { c: best, d: bd };
}
// per junction: one crossing per street that meets it, as close in as it can go while both of its ends land on clear
// pavement (never in the next street's road, which happens near the node when two streets meet at a tight angle) and
// it stays clear of the other crossings at that junction (no stripes painted over each other)
function segSegD(a, b, c, d) { // distance between segments ab and cd (2D, x/z)
  const pd = (p, q, r) => { const dx = r.x - q.x, dz = r.z - q.z, l2 = dx * dx + dz * dz || 1; let t = ((p.x - q.x) * dx + (p.z - q.z) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t; return Math.hypot(p.x - q.x - dx * t, p.z - q.z - dz * t); };
  const o = (p, q, r) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  if (o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) return 0;
  return Math.min(pd(a, c, d), pd(b, c, d), pd(c, a, b), pd(d, a, b));
}
function edgeFrom(node, other) { // the street's centreline points, starting at `node`, with running length
  const E = EDGEPTS[town.edgeKey(node, other)], pts = E.a === node ? E.pts : E.pts.slice().reverse(), cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  return { pts, cum, L: cum[cum.length - 1], key: town.edgeKey(node, other) };
}
function alongEdge(e, d) {
  let i = 1; while (i < e.pts.length - 1 && e.cum[i] < d) i++;
  const a = e.pts[i - 1], b = e.pts[i], t = Math.min(1, (d - e.cum[i - 1]) / Math.max(1e-6, e.cum[i] - e.cum[i - 1])), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
  return { x: a.x + dx * t, z: a.z + dz * t, ax: dx / l, az: dz / l };
}
function crossingArms() {
  const out = [];
  for (const [id] of Object.entries(town.NODES)) {
    const here = [];
    for (const m of town.ADJ[id] || []) {
      const e = edgeFrom(id, m), half = ROAD_HW + 0.1, reachEnd = KERB_U + 0.6;
      let pick = null, fallback = null;
      for (let d = CROSS_D; d <= Math.min(26, e.L * 0.42); d += 0.4) {
        const p = alongEdge(e, d), nx = -p.az, nz = p.ax;
        const A = { x: p.x + nx * reachEnd, z: p.z + nz * reachEnd }, B = { x: p.x - nx * reachEnd, z: p.z - nz * reachEnd };
        const clearEnds = [A, B].every(q => nearestStreet(q.x, q.z, {}).d >= KERB_U + 0.15 && walkable(q.x, q.z));
        if (!clearEnds) continue;
        if (!fallback) fallback = { p, d };
        if (here.every(c => segSegD(A, B, c.A, c.B) > 1.8)) { pick = { p, d }; break; }
      }
      const PK = pick || fallback || { p: alongEdge(e, CROSS_D), d: CROSS_D }, P = PK.p, nx = -P.az, nz = P.ax;
      const c = { node: id, N: e.pts[0], d: PK.d, edge: e.key, x: P.x, z: P.z, ax: P.ax, az: P.az, hw: 0.6, hl: half + 0.6 + 0.6, paintHalf: half,
        A: { x: P.x + nx * (KERB_U + 0.6), z: P.z + nz * (KERB_U + 0.6) }, B: { x: P.x - nx * (KERB_U + 0.6), z: P.z - nz * (KERB_U + 0.6) } };
      here.push(c); out.push(c);
    }
  }
  return out;
}
// is (x, z) on the paint of a crossing (pad: extra margin)? kerb lines and centre dashes stop there
export function inCrossPaint(x, z, pad = 0.3) {
  for (const c of CROSSINGS) { const dx = x - c.x, dz = z - c.z; if (Math.abs(dx * c.ax + dz * c.az) < c.hw + pad && Math.abs(dx * c.az - dz * c.ax) < c.paintHalf + 0.6 + pad) return true; }
  return false;
}
// stripes of a zebra crossing into a Geo builder (white bars along the street, spaced across it)
export function paintZebra(g, c, y0 = 0.058) {
  const nx = -c.az, nz = c.ax, K = Math.max(3, Math.floor((c.paintHalf - 0.22) / 0.74));
  for (let k = -K; k <= K; k++) {
    const u0 = k * 0.74 - 0.22, u1 = u0 + 0.44, a0 = -c.hw, a1 = c.hw;
    const P4 = (a, u) => { const x = c.x + c.ax * a + nx * u, z = c.z + c.az * a + nz * u; return [x, groundY(x, z) + y0, z]; };
    g.ribbon([[P4(a0, u0), P4(a0, u1)], [P4(a1, u0), P4(a1, u1)]], '#f7f1e6');
  }
  return g;
}
for (const c of crossingArms()) CROSSINGS.push(c);
// and on longer streets, a crossing part way along too (every ~40 m), so the other pavement is never a long way round
for (const E of Object.values(EDGEPTS)) {
  const pts = E.pts, cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const L = cum[cum.length - 1], n = Math.floor(L / 40);
  for (let k = 1; k <= n; k++) {
    const at = L * k / (n + 1); let i = 1; while (i < pts.length - 1 && cum[i] < at) i++;
    const a = pts[i - 1], b = pts[i], t = (at - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    const x = a.x + dx * t, z = a.z + dz * t;
    if (nearJunction(x, z, 14) || CROSSINGS.some(c => Math.hypot(c.x - x, c.z - z) < 9)) continue;
    CROSSINGS.push({ x, z, ax: dx / l, az: dz / l, hw: 0.6, hl: ROAD_HW + 1.2, paintHalf: ROAD_HW + 0.1, mid: true, edge: E.a < E.b ? town.edgeKey(E.a, E.b) : town.edgeKey(E.a, E.b) });
  }
}
const BASE_CROSSINGS = CROSSINGS.length;
// push a point back into the walkable area (slides along the pavement edge), and off the road except at crossings
export function clampWalk(v, laneOK = null) {
  if (!walkable(v.x, v.z)) {
    const n = nearestStreet(v.x, v.z, _ns), dx = v.x - n.x, dz = v.z - n.z, d = Math.hypot(dx, dz) || 1;
    if (beachK(v.x, v.z) > -2 && d < PAVE_HW) { v.x -= 0.3; return v; }
    v.x = n.x + dx / d * (PAVE_HW - 0.05); v.z = n.z + dz / d * (PAVE_HW - 0.05);
    return v;
  }
  const n = nearestStreet(v.x, v.z, _ns);
  if (n.d < KERB_U && !canCross(v.x, v.z) && !(laneOK && laneOK(v.x, v.z))) {
    if (backOntoCrossing(v)) return v; // stepped off the side of a crossing mid-road: slide along it, never pop back
    let dx = v.x - n.x, dz = v.z - n.z, d = Math.hypot(dx, dz);
    if (d < 1e-3) { dx = 1; dz = 0; d = 1; }
    v.x = n.x + dx / d * KERB_U; v.z = n.z + dz / d * KERB_U;
  }
  return v;
}

// ---------- the route as a world path; s in metres matches events.js track px * PXM ----------
export function routePath(route, nodeX) {
  const pts = [];
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i], n = Math.max(6, Math.round(town.edgeLen(a, b) * S / 1.2));
    const s0 = nodeX[i - 1] * PXM, s1 = nodeX[i] * PXM;
    for (let k = i === 1 ? 0 : 1; k <= n; k++) { const p = town.edgePoint(a, b, k / n), w = toWorld(p.x, p.y); pts.push({ x: w.x, z: w.z, s: s0 + (s1 - s0) * k / n, node: k === n ? i : k === 0 ? i - 1 : -1 }); }
  }
  const total = pts[pts.length - 1].s;
  function seg(s) { let lo = 0, hi = pts.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].s <= s) lo = m; else hi = m; } return lo; }
  return {
    pts, total,
    at(s, out = {}) {
      s = Math.max(0, Math.min(total, s));
      const i = Math.min(seg(s), pts.length - 2), a = pts[i], b = pts[i + 1], k = (s - a.s) / Math.max(1e-6, b.s - a.s);
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      out.x = a.x + dx * k; out.z = a.z + dz * k; out.tx = dx / l; out.tz = dz / l;
      out.nx = -out.tz; out.nz = out.tx; // "side" normal: + is the walking side (pavement)
      return out;
    },
    // closest s within [s0, s1] (so a loop that passes near itself never jumps ahead)
    project(x, z, s0 = 0, s1 = total) {
      let best = 1e18, bs = s0;
      const i0 = Math.max(0, seg(Math.max(0, s0)) - 1), i1 = Math.min(pts.length - 1, seg(Math.min(total, s1)) + 1);
      for (let i = i0; i < i1; i++) {
        const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
        let t = ((x - a.x) * dx + (z - a.z) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = (x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2;
        if (d < best) { best = d; bs = a.s + (b.s - a.s) * t; }
      }
      return { s: bs, d: Math.sqrt(best) };
    },
  };
}

// ---------- palette ----------
const C = {
  grass: '#8cc46a', grass2: '#7fb95f', park: '#7cc05c', hill: '#97cb6b', sand: '#f1dca6', wetsand: '#cdb98a',
  road: '#8e8a92', pave: '#d9cfc2', kerb: '#f3ede4', pit: '#7a5a40', path: '#e8d9bf',
  trunk: '#8a5a3c', leaf: ['#6fae55', '#5f9f4c', '#82bb5c', '#4f9a55', '#93c46a'], hedge: '#5d9c4f',
  walls: ['#fff1d6', '#ffd9a8', '#f7c9b6', '#d9e8c8', '#cfe1ef', '#e8d6f0', '#fbe3a1', '#f4c7a8'],
  roofs: ['#c8644a', '#9b5a44', '#7d8fb3', '#6f8f6a', '#b5675a', '#8a6a8f'],
  doors: ['#ef8a6a', '#5f9e8f', '#7d8fb3', '#c8644a', '#e2b04a', '#8a6a8f'],
  fence: '#fffaf2', frame: '#fffaf2', flowers: ['#f4a7b9', '#ffd97a', '#ef8a6a', '#c7b6e8', '#ffffff', '#e0573c'],
  lamp: '#3e5a4c', stone: '#cbbfae',
};
const pick = (r, a) => a[Math.floor(r() * a.length) % a.length];

export function buildWorld({ tod = 'day', seed = 'town' } = {}) {
  const P = prims(), r = town.rng('town3d:' + seed);
  const scene = new THREE.Scene();
  const disposables = [];
  const track = (o) => { disposables.push(o); return o; };
  const cells = new Map();
  const cellOf = (x, z) => {
    const k = Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
    let c = cells.get(k); if (!c) { c = { solid: new Geo(), flat: new Geo(), glow: new Geo(), water: new Geo() }; cells.set(k, c); }
    return c;
  };
  const gy = groundY;
  const lamps = [], trees = [], houses = [], walls = [], flowerSpots = [], places = {};

  // ---- ground (per cell patches, coloured by zone) ----
  const X0 = -110, X1 = 110, Z0 = -130, Z1 = 130, ST = 4;
  const gcol = new THREE.Color(), gtmp = new THREE.Color();
  function groundColor(x, z) {
    const bk = beachK(x, z);
    if (bk > 0) return gcol.set(C.wetsand);
    if (bk > -26) return gcol.set(C.sand).lerp(gtmp.set(C.grass), Math.max(0, Math.min(1, (-bk - 20) / 6)));
    const n = Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2) * 0.5 + Math.sin(z * 0.17 - x * 0.07) * 0.5;
    gcol.set(C.grass).lerp(gtmp.set(C.grass2), 0.5 + n * 0.5);
    if (inParkW(x, z)) { gcol.lerp(gtmp.set(C.park), 0.7); if (Math.floor((x - PARK.x) / 3) % 2 === 0) gcol.offsetHSL(0, 0, 0.025); }
    const h = hillH(x, z); if (h > 0) gcol.lerp(gtmp.set(C.hill), Math.min(1, h / 2));
    return gcol;
  }
  for (let cx = X0; cx < X1; cx += CELL) for (let cz = Z0; cz < Z1; cz += CELL) {
    const g = cellOf(cx + 1, cz + 1).flat, n = CELL / ST, base = g.n;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const x = cx + i * ST, z = cz + j * ST, c = groundColor(x, z);
      g.pos.push(x, gy(x, z), z); g.nor.push(0, 1, 0); g.col.push(c.r, c.g, c.b);
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const a = base + i * (n + 1) + j, b = a + n + 1;
      g.idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    g.n += (n + 1) * (n + 1);
  }
  // far ground ring + distant hills so the horizon is never an empty band
  const far = new Geo();
  far.ribbon([[[-400, -0.05, -400], [400, -0.05, -400]], [[-400, -0.05, 400], [400, -0.05, 400]]], C.grass2);
  for (let i = 0; i < 46; i++) {
    const a = i / 46 * Math.PI * 2, R = 150 + r() * 30, h = 14 + r() * 16;
    far.add(P.ico0, { p: [Math.cos(a) * R, -h * 0.35, Math.sin(a) * R], s: [28 + r() * 20, h, 26 + r() * 10], r: a }, r() < 0.5 ? '#7fae6c' : '#6e9f63');
  }
  for (let i = 0; i < 70; i++) { // a soft tree line in front of the hills
    const a = r() * Math.PI * 2, R = 118 + r() * 16, s = 7 + r() * 6;
    far.add(P.ico0, { p: [Math.cos(a) * R, s * 0.4, Math.sin(a) * R], s: [s, s * 1.3, s], r: r() * 3 }, pick(r, ['#5f9a58', '#6aa65e', '#558f52']));
  }

  // ---- streets: pavement + road ribbons, kerbs, junction discs ----
  for (const [k, E] of Object.entries(EDGEPTS)) {
    const pts = E.pts, L = pts.length;
    const frame = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(L - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      return { x: p.x, z: p.z, nx: -dz / l, nz: dx / l };
    });
    const strip = (u0, u1, y, col, skipEnds = 0, jitter = 0, clip = false) => {
      let acc = 0;
      for (let i = 1; i < L; i++) {
        const a = frame[i - 1], b = frame[i];
        acc += Math.hypot(b.x - a.x, b.z - a.z);
        const total = (L - 1) * 1.6;
        if (skipEnds && (acc < skipEnds || acc > total - skipEnds)) continue;
        if (clip) { const um = (u0 + u1) / 2, hit = (f) => inCrossPaint(f.x + f.nx * um, f.z + f.nz * um, 0.35); if (hit(a) || hit(b) || hit({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, nx: (a.nx + b.nx) / 2, nz: (a.nz + b.nz) / 2 })) continue; }
        const P4 = (f, u) => [f.x + f.nx * u, gy(f.x + f.nx * u, f.z + f.nz * u) + y, f.z + f.nz * u];
        const c = cellOf((a.x + b.x) / 2, (a.z + b.z) / 2).flat;
        const col2 = jitter ? new THREE.Color(col).offsetHSL(0, 0, (i % 2 ? 1 : -1) * jitter) : col;
        c.ribbon([[P4(a, u0), P4(a, u1)], [P4(b, u0), P4(b, u1)]], col2);
      }
    };
    strip(-PAVE_HW, PAVE_HW, 0.03, C.pave, 0, 0.012);
    strip(-ROAD_HW, ROAD_HW, 0.045, C.road);
    strip(ROAD_HW, ROAD_HW + 0.22, 0.06, C.kerb, 6.5, 0, true);
    strip(-ROAD_HW - 0.22, -ROAD_HW, 0.06, C.kerb, 6.5, 0, true);
    // dashed centre line
    for (let i = 4; i < L - 4; i += 2) {
      const a = frame[i], b = frame[i + 1]; if (!b) break;
      if (inCrossPaint(a.x, a.z, 0.4) || inCrossPaint(b.x, b.z, 0.4) || inCrossPaint((a.x + b.x) / 2, (a.z + b.z) / 2, 0.4)) continue; // no dashes through a zebra
      const c = cellOf(a.x, a.z).flat, P4 = (f, u) => [f.x + f.nx * u, gy(f.x, f.z) + 0.052, f.z + f.nz * u];
      c.ribbon([[P4(a, -0.07), P4(a, 0.07)], [P4(b, -0.07), P4(b, 0.07)]], '#f7efe0');
    }
  }
  for (const [id, n] of Object.entries(town.NODES)) {
    const w = toWorld(n.x, n.y), c = cellOf(w.x, w.z).flat, y = gy(w.x, w.z);
    c.add(P.disc, { p: [w.x, y + 0.035, w.z], s: [PAVE_HW * 2.15, 1, PAVE_HW * 2.15] }, C.pave);
    c.add(P.disc, { p: [w.x, y + 0.05, w.z], s: [ROAD_HW * 2.5, 1, ROAD_HW * 2.5] }, C.road);
  }
  // a zebra crossing over every street that meets a junction (tight arms share one wide crossing)
  for (let i = 0; i < BASE_CROSSINGS; i++) { const c = CROSSINGS[i]; paintZebra(cellOf(c.x, c.z).flat, c); }

  // ---- places: anchors in the widest gap between a node's streets ----
  function gapDir(node) {
    const n = town.NODES[node], angs = town.ADJ[node].map(m => { const q = town.edgePoint(node, m, 0.15); return Math.atan2(q.y - n.y, q.x - n.x); }).sort((a, b) => a - b);
    let best = 0, bd = -1;
    for (let i = 0; i < angs.length; i++) { const a = angs[i], b = i + 1 < angs.length ? angs[i + 1] : angs[0] + Math.PI * 2; if (b - a > bd) { bd = b - a; best = (a + b) / 2; } }
    return { x: Math.cos(best), z: Math.sin(best) };
  }
  for (const [id, p] of Object.entries(town.PLACES)) {
    const n = town.NODES[p.node], w = toWorld(n.x, n.y), d = gapDir(p.node);
    places[id] = { id, name: p.name, node: p.node, x: w.x, z: w.z, dx: d.x, dz: d.z };
  }
  // ---- helpers for scenery ----
  const parentM = (x, z, ry, y = gy(x, z)) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
  const facing = (fx, fz) => Math.atan2(fx, fz);
  function tree(x, z, s = 1, kind = 0) {
    const c = cellOf(x, z).solid, y = gy(x, z), lc = pick(r, C.leaf);
    c.add(P.trunk, { p: [x, y, z], s: [0.32 * s, 2.1 * s, 0.32 * s] }, C.trunk, 0.1);
    if (kind === 1) { // pointy
      c.add(P.cone, { p: [x, y + 1.3 * s, z], s: [2.4 * s, 3.6 * s, 2.4 * s] }, '#4f8f57', 0.12);
    } else {
      c.add(P.ico, { p: [x, y + 2.9 * s, z], s: [2.9 * s, 2.5 * s, 2.9 * s], r: r() * 3 }, lc, 0.12);
      c.add(P.ico0, { p: [x + 0.7 * s, y + 2.3 * s, z + 0.3 * s], s: 1.8 * s, r: r() * 3 }, lc, 0.18);
      c.add(P.ico0, { p: [x - 0.7 * s, y + 2.5 * s, z - 0.3 * s], s: 1.7 * s, r: r() * 3 }, lc, 0.18);
    }
    trees.push({ x, z, s, kind, y });
  }
  function bush(c, x, z, s = 1, col = C.hedge) { c.add(P.ico, { p: [x, gy(x, z) + 0.35 * s, z], s: [1.1 * s, 0.8 * s, 1.1 * s], r: r() * 3 }, col, 0.15); }
  function flowers(c, x, z, n = 5, spread = 0.6) {
    for (let i = 0; i < n; i++) {
      const fx = x + (r() - 0.5) * spread * 2, fz = z + (r() - 0.5) * spread * 2, y = gy(fx, fz);
      c.add(P.stem, { p: [fx, y, fz], s: [0.04, 0.3, 0.04] }, '#4f8f4c');
      c.add(P.octa, { p: [fx, y + 0.32, fz], s: 0.2, r: r() }, pick(r, C.flowers));
    }
    flowerSpots.push({ x, z });
  }
  function lamp(x, z, ry = 0) {
    const c = cellOf(x, z), y = gy(x, z);
    c.solid.add(P.cyl, { p: [x, y, z], s: [0.14, 3.3, 0.14] }, C.lamp);
    c.solid.add(P.cyl, { p: [x, y, z], s: [0.26, 0.35, 0.26] }, C.lamp);
    c.solid.add(P.cone, { p: [x, y + 3.62, z], s: [0.55, 0.32, 0.55] }, C.lamp);
    c.glow.add(P.box, { p: [x, y + 3.45, z], s: [0.32, 0.36, 0.32], r: ry }, '#fff2c8');
    lamps.push({ x, z, y: y + 3.4 });
  }
  function bench(x, z, ry, cc = cellOf(x, z).solid) {
    const M = parentM(x, z, ry);
    cc.add(P.boxB, { p: [0, 0.42, 0], s: [1.6, 0.07, 0.45], parent: M }, '#c98e5a');
    cc.add(P.boxB, { p: [0, 0.55, -0.22], s: [1.6, 0.38, 0.06], r: [-0.18, 0, 0], parent: M }, '#c98e5a');
    for (const sx of [-0.65, 0.65]) cc.add(P.boxB, { p: [sx, 0, 0], s: [0.08, 0.44, 0.42], parent: M }, '#5a4a40');
  }
  function sign(x, z, ry, label, sub = '', col = PAL.butter) {
    const tex = track(canvasTex(512, 192, (ctx, w, h) => {
      ctx.fillStyle = '#5a3d31'; roundRectP(ctx, 4, 4, w - 8, h - 8, 34); ctx.fill();
      ctx.fillStyle = col; roundRectP(ctx, 14, 14, w - 28, h - 28, 26); ctx.fill();
      ctx.fillStyle = '#3b2a22'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = font(sub ? 58 : 66); ctx.fillText(label, w / 2, sub ? h / 2 - 18 : h / 2 + 2, w - 50);
      if (sub) { ctx.font = font(34, 700); ctx.fillStyle = '#5a3d31'; ctx.fillText(sub, w / 2, h / 2 + 44, w - 60); }
    }));
    // front + back faces so it reads correctly from both sides of the street
    const mat = track(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    const pg = new THREE.PlaneGeometry(2.6, 0.98), back = pg.clone().rotateY(Math.PI);
    pg.translate(0, 0, 0.01); back.translate(0, 0, -0.01);
    const m = new THREE.Mesh(track(pg), mat); m.add(new THREE.Mesh(track(back), mat));
    const y = gy(x, z); m.position.set(x, y + 2.15, z); m.rotation.y = ry; scene.add(m);
    signs.push(m);
    const c = cellOf(x, z).solid, M = parentM(x, z, ry);
    for (const sx of [-1.15, 1.15]) c.add(P.cyl, { p: [sx, 0, -0.04], s: [0.12, 2.6, 0.12], parent: M }, '#8a5a3c');
    return m;
  }
  const signs = [];
  // a house: local +Z faces the street. Returns door position (world)
  function house(x, z, ry, o = {}) {
    const c = cellOf(x, z), y = gy(x, z) - 0.05, M = parentM(x, z, ry, y);
    const w = o.w ?? 5.6 + r() * 1.6, d = o.d ?? 5 + r() * 1.2, fl = o.floors ?? (r() < 0.55 ? 2 : 1), fh = 2.6, h = fl * fh + 0.3;
    const wall = o.wall ?? pick(r, C.walls), roof = o.roof ?? pick(r, C.roofs), door = o.door ?? pick(r, C.doors);
    c.solid.add(P.boxB, { p: [0, 0, 0], s: [w, h, d], parent: M }, wall, 0.04);
    c.solid.add(P.boxB, { p: [0, 0, 0], s: [w + 0.12, 0.35, d + 0.12], parent: M }, '#cdb9a4');
    const rh = o.roofH ?? 1.5 + r() * 0.7;
    c.solid.add(P.roof, { p: [0, h, 0], s: [w + 0.5, rh, d + 0.7], parent: M }, roof, 0.05);
    if (r() < 0.7) c.solid.add(P.boxB, { p: [w * (r() < 0.5 ? 0.28 : -0.28), h + rh * 0.4, -d * 0.15], s: [0.5, rh * 0.9, 0.5], parent: M }, '#b8735a');
    // door + step + porch light
    const dxo = o.doorX ?? (fl === 1 ? 0 : (r() < 0.5 ? -1 : 1) * w * 0.22);
    c.solid.add(P.boxB, { p: [dxo, 0, d / 2 + 0.02], s: [0.95, 1.95, 0.1], parent: M }, door);
    c.solid.add(P.boxB, { p: [dxo, 0, d / 2 + 0.25], s: [1.3, 0.14, 0.5], parent: M }, '#d7c9b6');
    c.solid.add(P.sph, { p: [dxo + 0.32, 0.95, d / 2 + 0.09], s: 0.08, parent: M }, '#e2b04a');
    // windows: frame + glowing pane, flower boxes on the ground floor
    const win = (lx, ly, lz, side = 0) => {
      const r2 = side ? [0, side * Math.PI / 2, 0] : 0; // quads face +Z; side windows turn to face +-X
      const off = side ? [lx, ly, lz] : [lx, ly, lz];
      c.solid.add(P.box, { p: off, s: [1.08, 1.08, 0.08], r: r2, parent: M }, C.frame);
      c.glow.add(P.quad, { p: [off[0] + (side ? side * 0.07 : 0), off[1], off[2] + (side ? 0 : 0.07)], s: [0.86, 0.86, 1], r: r2, parent: M }, '#ffffff');
      c.solid.add(P.quad, { p: [off[0] + (side ? side * 0.08 : 0), off[1], off[2] + (side ? 0 : 0.08)], s: [0.07, 0.86, 1], r: r2, parent: M }, C.frame);
      c.solid.add(P.quad, { p: [off[0] + (side ? side * 0.08 : 0), off[1], off[2] + (side ? 0 : 0.08)], s: [0.86, 0.07, 1], r: r2, parent: M }, C.frame);
    };
    for (let f = 0; f < fl; f++) {
      const wy = f * fh + 1.45;
      const xs = f === 0 ? [dxo < 0 ? w * 0.22 : -w * 0.22].concat(fl === 1 && w > 6 ? [] : []) : [-w * 0.24, w * 0.24];
      if (f === 0 && fl === 1) xs.push(dxo + (dxo <= 0 ? 1.6 : -1.6));
      for (const lx of xs) {
        if (Math.abs(lx - dxo) < 0.9) continue;
        win(lx, wy, d / 2 + 0.02);
        if (f === 0) { c.solid.add(P.boxB, { p: [lx, wy - 0.72, d / 2 + 0.16], s: [1.0, 0.2, 0.22], parent: M }, '#b8735a'); for (let i = 0; i < 3; i++) c.solid.add(P.octa, { p: [lx - 0.3 + i * 0.3, wy - 0.44, d / 2 + 0.18], s: 0.24, parent: M }, pick(r, C.flowers)); }
      }
      win(w / 2 + 0.02, wy, 0, 1); win(-w / 2 - 0.02, wy, 0, -1);
    }
    const doorW = new THREE.Vector3(dxo, 0, d / 2 + 0.6).applyMatrix4(M);
    houses.push({ x, z, rad: Math.max(w, d) * 0.62, ry, hw: w / 2 + 0.35, hd: d / 2 + 0.45, y0: y, y1: y + h + rh });
    return { door: doorW, w, d, M, c, ry };
  }
  // the front garden between the pavement and the house: fence/hedge with a gate, path, flowers
  function garden(H, gd, rnd = r()) {
    const { M, c, w, d } = H, fz = d / 2 + gd, half = w / 2 + 0.9, dxo = new THREE.Vector3().copy(H.door).applyMatrix4(new THREE.Matrix4().copy(M).invert()).x;
    c.solid.add(P.boxB, { p: [dxo, 0.0, d / 2 + gd / 2 + 0.3], s: [0.9, 0.06, gd], parent: M }, C.path);
    const kind = rnd < 0.5 ? 'picket' : rnd < 0.8 ? 'hedge' : 'wall';
    const segs = [[-half, dxo - 0.6], [dxo + 0.6, half]];
    for (const [a, b] of segs) {
      if (b - a < 0.2) continue;
      { const cw = new THREE.Vector3((a + b) / 2, 0, fz).applyMatrix4(M); walls.push({ x: cw.x, z: cw.z, ry: H.ry ?? 0, hw: (b - a) / 2 + 0.05, hd: 0.35, y0: gy(cw.x, cw.z) - 0.1, y1: gy(cw.x, cw.z) + (kind === 'hedge' ? 1.2 : kind === 'wall' ? 0.72 : 1.0) }); }
      if (kind === 'picket') {
        for (let x = a + 0.1; x < b; x += 0.32) c.solid.add(P.picket, { p: [x, 0, fz], s: [0.1, 0.95, 0.035], parent: M }, C.fence);
        for (const yy of [0.3, 0.68]) c.solid.add(P.boxB, { p: [(a + b) / 2, yy, fz - 0.03], s: [b - a, 0.07, 0.035], parent: M }, C.fence);
      } else if (kind === 'hedge') {
        c.solid.add(P.boxB, { p: [(a + b) / 2, 0, fz], s: [b - a, 0.85, 0.6], parent: M }, C.hedge, 0.1);
        c.solid.add(P.ico, { p: [(a + b) / 2, 0.8, fz], s: [b - a, 0.35, 0.62], parent: M }, C.hedge, 0.1);
      } else {
        c.solid.add(P.boxB, { p: [(a + b) / 2, 0, fz], s: [b - a, 0.6, 0.35], parent: M }, C.stone, 0.06);
        c.solid.add(P.boxB, { p: [(a + b) / 2, 0.6, fz], s: [b - a + 0.06, 0.08, 0.42], parent: M }, '#e2d6c4');
      }
    }
    for (const sx of [-1, 1]) { // corner bushes and flower beds
      const v = new THREE.Vector3(sx * (w / 2 - 0.6), 0, d / 2 + gd * 0.45).applyMatrix4(M);
      if (r() < 0.6) bush(c.solid, v.x, v.z, 0.9 + r() * 0.4); else flowers(c.solid, v.x, v.z, 6, 0.55);
    }
    if (r() < 0.45) { const v = new THREE.Vector3((r() < 0.5 ? -1 : 1) * (w / 2 + 1.6), 0, -d * 0.2).applyMatrix4(M); tree(v.x, v.z, 0.8 + r() * 0.35, r() < 0.25 ? 1 : 0); }
  }

  // ---- landmark buildings ----
  const landmarkPts = [];
  const shopFront = (H, awning, n = 7) => {
    const { M, c, w, d } = H;
    for (let i = 0; i < n; i++) c.solid.add(P.box, { p: [-w / 2 + (i + 0.5) * w / n, 2.75, d / 2 + 0.7], s: [w / n + 0.01, 0.08, 1.4], r: [0.32, 0, 0], parent: M }, awning[i % 2]);
    c.glow.add(P.box, { p: [w * 0.25, 1.35, d / 2 + 0.03], s: [w * 0.34, 1.5, 0.06], parent: M }, '#ffffff');
    c.solid.add(P.box, { p: [w * 0.25, 1.35, d / 2 + 0.01], s: [w * 0.34 + 0.2, 1.7, 0.06], parent: M }, C.frame);
  };
  for (const pl of Object.values(places)) {
    const ax = pl.x + pl.dx * 12.5, az = pl.z + pl.dz * 12.5, ry = facing(-pl.dx, -pl.dz);
    pl.ax = ax; pl.az = az; pl.ry = ry;
    const sx = pl.x + pl.dx * 6.9 + pl.dz * 2.2, sz = pl.z + pl.dz * 6.9 - pl.dx * 2.2;
    landmarkPts.push({ x: ax, z: az, r: 10 });
    if (pl.id === 'home') {
      const H = house(ax, az, ry, { w: 7, d: 6, floors: 1, wall: '#fff3d6', roof: '#c8644a', door: PAL.coral, doorX: 0, roofH: 2.4 });
      garden(H, 3.5, 0.1); pl.door = H.door;
      sign(sx, sz, ry, 'Home', 'Honeysuckle Cottage', '#fde3d8');
      for (let i = 0; i < 3; i++) { const v = new THREE.Vector3(-2.4 + i * 2.4, 0, 3.9).applyMatrix4(H.M); flowers(H.c.solid, v.x, v.z, 7, 0.6); }
    } else if (pl.id === 'foster') {
      const H = house(ax, az, ry, { w: 11, d: 7, floors: 1, wall: '#f7d6c4', roof: '#7d8fb3', door: '#5f9e8f', doorX: 0, roofH: 2.2 });
      garden(H, 3.2, 0.2); pl.door = H.door;
      for (const kx of [-3.6, 3.6]) { const v = new THREE.Vector3(kx, 0, 4.6).applyMatrix4(H.M); H.c.solid.add(P.boxB, { p: [v.x, gy(v.x, v.z), v.z], s: [1.1, 0.8, 1.0], r: ry }, '#e2b04a'); H.c.solid.add(P.roof, { p: [v.x, gy(v.x, v.z) + 0.8, v.z], s: [1.3, 0.6, 1.2], r: ry }, '#c8644a'); }
      sign(sx, sz, ry, 'Foster Centre', 'Bramblewick Paws', '#cfe9d2');
    } else if (pl.id === 'shop' || pl.id === 'bakery' || pl.id === 'cafe') {
      const spec = { shop: { w: 12, wall: '#fbe3a1', aw: ['#ef8a6a', '#fff6ea'], label: 'Market Lane', sub: 'shops · treats · toys' },
        bakery: { w: 7.5, wall: '#fff1d6', aw: ['#b5675a', '#fff6ea'], label: 'Crumb Lane Bakery', sub: 'fresh every morning' },
        cafe: { w: 8, wall: '#d9e8c8', aw: ['#5f9e8f', '#fff6ea'], label: 'The Waggle Café', sub: 'dogs welcome!' } }[pl.id];
      const H = house(ax, az, ry, { w: spec.w, d: 6.5, floors: 2, wall: spec.wall, doorX: -spec.w * 0.22 });
      shopFront(H, spec.aw, pl.id === 'shop' ? 12 : 7); pl.door = H.door;
      if (pl.id === 'shop') { // two more little shopfronts either side
        for (const s2 of [-1, 1]) { const v = new THREE.Vector3(s2 * 10.2, 0, -0.4).applyMatrix4(H.M); const H2 = house(v.x, v.z, ry, { w: 7.6, d: 6, floors: 2, wall: s2 < 0 ? '#f7c9b6' : '#cfe1ef', doorX: s2 * 2 }); shopFront(H2, s2 < 0 ? ['#9cc5a1', '#fff6ea'] : ['#c7b6e8', '#fff6ea']); }
      }
      if (pl.id === 'cafe') { // tables with parasols out front
        for (const tx of [-2.2, 2.6]) {
          const v = new THREE.Vector3(tx, 0, 5.4).applyMatrix4(H.M), y = gy(v.x, v.z), cc = H.c.solid;
          cc.add(P.cyl, { p: [v.x, y, v.z], s: [0.9, 0.06, 0.9] }, '#fffaf2'); cc.add(P.cyl, { p: [v.x, y, v.z], s: [0.08, 0.75, 0.08] }, '#5a4a40');
          cc.add(P.cyl, { p: [v.x, y + 0.74, v.z], s: [0.9, 0.05, 0.9] }, '#fffaf2'); cc.add(P.cyl, { p: [v.x, y + 0.75, v.z], s: [0.05, 1.5, 0.05] }, '#5a4a40');
          cc.add(P.cone, { p: [v.x, y + 2.0, v.z], s: [2.2, 0.55, 2.2] }, tx < 0 ? '#ef8a6a' : '#5f9e8f');
        }
      }
      sign(sx, sz, ry, spec.label, spec.sub, pl.id === 'cafe' ? '#cfe9d2' : pl.id === 'bakery' ? '#fde9cf' : PAL.butter);
    } else if (pl.id === 'garden') {
      const c = cellOf(ax, az).solid;
      for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; flowers(c, ax + Math.cos(a) * 4.5, az + Math.sin(a) * 4.5, 9, 0.9); }
      const M = parentM(ax, az, ry); // a little glasshouse
      cellOf(ax, az).glow.add(P.boxB, { p: [0, 0, -1.5], s: [3.2, 2.0, 2.2], parent: M }, '#ffffff');
      c.add(P.roof, { p: [0, 2.0, -1.5], s: [3.4, 1.0, 2.4], parent: M }, '#cfe1ef');
      sign(sx, sz, ry, 'Daisy Row', 'gardens', '#fde3ef');
      landmarkPts[landmarkPts.length - 1].r = 7;
    } else if (pl.id === 'park') {
      sign(sx, sz, ry, 'Clover Park', 'off-leash field', '#cfe9d2');
      const c = cellOf(sx, sz).solid, M = parentM(sx, sz, ry); // a hoop arch over the gate
      c.add(P.cyl, { p: [-2.4, 0, 1.2], s: [0.16, 2.9, 0.16], parent: M }, '#5f9e8f'); c.add(P.cyl, { p: [2.4, 0, 1.2], s: [0.16, 2.9, 0.16], parent: M }, '#5f9e8f');
      landmarkPts.pop();
    } else if (pl.id === 'pond') {
      // pond lies inside the park, toward the park's centre
      const dx = PARK.x - pl.x, dz = PARK.z - pl.z, l = Math.hypot(dx, dz) || 1;
      pl.px = pl.x + dx / l * 11; pl.pz = pl.z + dz / l * 11;
      sign(sx, sz, ry, 'Puddleby Pond', 'ducks!', '#cfe1ef');
      landmarkPts.pop();
    } else if (pl.id === 'hill') {
      sign(sx, sz, ry, 'Lookout Hill', 'bench with a view', '#e8f2d4');
      tree(pl.x + pl.dx * 8, pl.z + pl.dz * 8, 1.5);
      landmarkPts.pop();
    } else if (pl.id === 'beach') {
      sign(sx, sz, ry, 'Seaglass Beach', 'shells & waves', '#fde9cf');
      landmarkPts.pop();
    }
  }
  // ---- park: trees around the edge, flower beds, benches, the pond ----
  {
    for (let i = 0; i < 34; i++) {
      const a = r() * Math.PI * 2, k = 0.72 + r() * 0.3, x = PARK.x + Math.cos(a) * PARK.rx * k, z = PARK.z + Math.sin(a) * PARK.rz * k;
      if (nearestStreet(x, z).d < PAVE_HW + 2) continue;
      tree(x, z, 0.9 + r() * 0.5, r() < 0.2 ? 1 : 0);
    }
    for (let i = 0; i < 6; i++) {
      const a = r() * Math.PI * 2, k = r() * 0.6, x = PARK.x + Math.cos(a) * PARK.rx * k, z = PARK.z + Math.sin(a) * PARK.rz * k;
      if (nearestStreet(x, z).d < PAVE_HW + 2) continue;
      const c = cellOf(x, z).solid; c.add(P.cyl12, { p: [x, gy(x, z), z], s: [2.9, 0.1, 2.9] }, C.stone); c.add(P.cyl12, { p: [x, gy(x, z), z], s: [2.6, 0.13, 2.6] }, '#7a5a40');
      flowers(c, x, z, 16, 1.0); (places.beds || (places.beds = [])).push({ x, z, r: 1.5 });
    }
    // a gravel loop path with benches and lamps, and a fountain in the middle
    const ring = (k, i, n) => { const a = i / n * Math.PI * 2; return { x: PARK.x + Math.cos(a) * PARK.rx * k, z: PARK.z + Math.sin(a) * PARK.rz * k, a }; };
    const NR = 72;
    for (let i = 0; i < NR; i++) {
      const A = ring(0.56, i, NR), B = ring(0.56, i + 1, NR);
      if (nearestStreet(A.x, A.z).d < PAVE_HW + 1.2 || nearestStreet(B.x, B.z).d < PAVE_HW + 1.2) continue;
      const P4 = (q, u) => { const nx = Math.cos(q.a), nz = Math.sin(q.a); return [q.x + nx * u, gy(q.x + nx * u, q.z + nz * u) + 0.03, q.z + nz * u]; };
      cellOf(A.x, A.z).flat.ribbon([[P4(A, -0.8), P4(A, 0.8)], [P4(B, -0.8), P4(B, 0.8)]], C.path);
    }
    for (let i = 0; i < 7; i++) {
      const q = ring(0.56, i + 0.5, 7), bx = q.x + Math.cos(q.a) * 1.4, bz = q.z + Math.sin(q.a) * 1.4;
      if (nearestStreet(bx, bz).d < PAVE_HW + 2) continue;
      bench(bx, bz, Math.atan2(PARK.x - bx, PARK.z - bz));
      if (i % 2 === 0) { const lx = q.x + Math.cos(q.a + 0.12) * 1.3, lz = q.z + Math.sin(q.a + 0.12) * 1.3; lamp(lx, lz); }
    }
    {
      const fx = PARK.x, fz = PARK.z, y = gy(fx, fz), c = cellOf(fx, fz);
      c.solid.add(P.cyl12, { p: [fx, y, fz], s: [3.4, 0.45, 3.4] }, C.stone, 0.05);
      c.solid.add(P.cyl12, { p: [fx, y, fz], s: [0.5, 1.3, 0.5] }, '#e2d6c4');
      c.solid.add(P.cyl12, { p: [fx, y + 1.25, fz], s: [1.4, 0.18, 1.4] }, C.stone);
      c.water.add(P.disc, { p: [fx, y + 0.42, fz], s: [3.1, 1, 3.1] }, '#ffffff');
      c.water.add(P.disc, { p: [fx, y + 1.44, fz], s: [1.2, 1, 1.2] }, '#ffffff');
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; flowers(c.solid, fx + Math.cos(a) * 3.1, fz + Math.sin(a) * 3.1, 3, 0.3); }
      places.fountain = { x: fx, z: fz, r: 2.2 };
      houses.push({ x: fx, z: fz, rad: 1.8, ry: 0, hw: 1.75, hd: 1.75, y0: y, y1: y + 1.6 }); // the camera keeps out of it too
    }
    const pond = places.pond;
    if (pond) {
      const c = cellOf(pond.px, pond.pz), y = gy(pond.px, pond.pz);
      c.solid.add(P.cyl12, { p: [pond.px, y - 0.02, pond.pz], s: [13.4, 0.1, 9.4] }, '#cbbfae');
      c.water.add(P.disc, { p: [pond.px, y + 0.09, pond.pz], s: [12.6, 1, 8.6] }, '#ffffff');
      for (let i = 0; i < 14; i++) { const a = r() * Math.PI * 2, x = pond.px + Math.cos(a) * 6.3, z = pond.pz + Math.sin(a) * 4.3; c.solid.add(P.cone, { p: [x, y, z], s: [0.25, 0.9 + r() * 0.5, 0.25] }, '#5f8f4c'); }
      for (let i = 0; i < 5; i++) { const a = r() * Math.PI * 2, k = r() * 0.7; c.solid.add(P.disc, { p: [pond.px + Math.cos(a) * 5 * k, y + 0.11, pond.pz + Math.sin(a) * 3.5 * k], s: 0.7 }, '#6fae55'); }
      bench(pond.px + 0, pond.pz + 6.2, Math.PI);
      places.pond.bench = { x: pond.px, z: pond.pz + 6.2 };
    }
  }
  // ---- hill top bench ----
  { const h = places.hill; if (h) { const bx = h.x + h.dx * 6.5 - h.dz * 2, bz = h.z + h.dz * 6.5 + h.dx * 2; bench(bx, bz, facing(-h.dx, -h.dz)); } }
  // ---- beach: sea, huts, rocks ----
  const sea = new Geo();
  sea.ribbon([[[10, -0.12, -200], [260, -0.12, -200]], [[10, -0.12, 200], [260, -0.12, 200]]], '#ffffff');
  {
    for (let i = 0; i < 7; i++) {
      const my = 40 + i * 50, cx = town.coastX(my) - 14, w = toWorld(cx, my);
      if (!walkable(w.x, w.z) && nearestStreet(w.x, w.z).d < PAVE_HW + 1) continue;
      const M = parentM(w.x, w.z, -Math.PI / 2 + (r() - 0.5) * 0.3), c = cellOf(w.x, w.z).solid, col = pick(r, ['#ef8a6a', '#7fb6d9', '#ffd97a', '#9cc5a1', '#f4a7b9']);
      if (nearestStreet(w.x, w.z).d < PAVE_HW + 1.5) continue;
      c.add(P.boxB, { p: [0, 0, 0], s: [2, 2.1, 1.8], parent: M }, col); c.add(P.roof, { p: [0, 2.1, 0], s: [2.3, 0.9, 2.1], parent: M }, '#fff6ea');
      c.add(P.boxB, { p: [0, 0, 0.92], s: [0.8, 1.6, 0.05], parent: M }, '#fffaf2');
      for (let k = 0; k < 2; k++) { const rx = w.x + (r() - 0.5) * 6, rz = w.z + (r() - 0.5) * 8; c.add(P.ico0, { p: [rx, gy(rx, rz), rz], s: [0.9 + r(), 0.6, 0.8 + r()], r: r() * 3 }, '#b9b0a4', 0.1); }
    }
  }

  // ---- houses, street trees and lamps along every street ----
  const inZone = (x, z) => inParkW(x, z) || inHillW(x, z) || beachK(x, z) > -30 || landmarkPts.some(p => Math.hypot(p.x - x, p.z - z) < p.r + 5);
  for (const [k, E] of Object.entries(EDGEPTS)) {
    const pts = E.pts, L = pts.length;
    const cum = [0]; for (let i = 1; i < L; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const len = cum[L - 1];
    const at = (s) => { let i = 1; while (i < L - 1 && cum[i] < s) i++; const a = pts[i - 1], b = pts[i], t = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return { x: a.x + dx * t, z: a.z + dz * t, nx: -dz / l, nz: dx / l }; };
    for (const side of [-1, 1]) {
      let s = 7 + r() * 3;
      while (s < len - 7) {
        const f = at(s), d = 5 + r() * 1.1, D = PAVE_HW + 2.6 + d / 2, x = f.x + f.nx * side * D, z = f.z + f.nz * side * D;
        const w = 5.6 + r() * 1.6;
        const backX = f.x + f.nx * side * (D + d / 2 + 0.5), backZ = f.z + f.nz * side * (D + d / 2 + 0.5);
        const ok = !inZone(x, z) && nearestStreet(x, z).d > D - 0.4 && nearestStreet(backX, backZ).d > PAVE_HW + 1.5
          && houses.every(h => Math.hypot(h.x - x, h.z - z) > h.rad + Math.max(w, d) * 0.62 + 0.4);
        if (ok) { const H = house(x, z, facing(-f.nx * side, -f.nz * side), { w, d }); garden(H, D - d / 2 - PAVE_HW - 0.1); s += w + 2.2 + r() * 2; }
        else if (!inZone(x, z) && nearestStreet(x, z).d > PAVE_HW + 2 && r() < 0.5) { tree(x, z, 0.9 + r() * 0.5, r() < 0.2 ? 1 : 0); s += 5; }
        else s += 3;
      }
      // pavement-edge trees and lamps
      let s2 = 6 + (side > 0 ? 0 : 7);
      let n = 0;
      while (s2 < len - 6) {
        const f = at(s2), x = f.x + f.nx * side * (PAVE_HW - 0.35), z = f.z + f.nz * side * (PAVE_HW - 0.35);
        if (nearestStreet(x, z).d > PAVE_HW - 0.6 && beachK(x, z) < -2) {
          if (n % 2 === 0) lamp(x, z); else { cellOf(x, z).solid.add(P.disc, { p: [x, gy(x, z) + 0.04, z], s: 1.1 }, C.pit); tree(x, z, 0.75 + r() * 0.25); }
        }
        n++; s2 += 9 + r() * 4;
      }
    }
  }
  // a scatter of back-garden trees between the blocks (keeps every view leafy)
  for (let i = 0; i < 120; i++) {
    const x = X0 + r() * (X1 - X0), z = Z0 + r() * (Z1 - Z0);
    if (inParkW(x, z) || beachK(x, z) > -6) continue;
    if (nearestStreet(x, z).d < PAVE_HW + 4 || houses.some(h => Math.hypot(h.x - x, h.z - z) < h.rad + 1.2)) continue;
    tree(x, z, 0.8 + r() * 0.6, r() < 0.25 ? 1 : 0);
  }

  // ---- materials + meshes ----
  const matSolid = track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }));
  const matGlow = track(new THREE.MeshBasicMaterial({ vertexColors: true, color: '#cfe1ef', toneMapped: false }));
  const matWater = track(new THREE.MeshStandardMaterial({ color: '#6cb7e6', roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.88 }));
  const chunks = [];
  for (const [k, c] of cells) {
    const grp = { solid: null, flat: null, glow: null, water: null, x: 0, z: 0 };
    const [cx, cz] = k.split(',').map(Number); grp.x = (cx + 0.5) * CELL; grp.z = (cz + 0.5) * CELL;
    if (!c.solid.empty) { const m = new THREE.Mesh(track(c.solid.build()), matSolid); m.castShadow = true; m.receiveShadow = true; scene.add(m); grp.solid = m; }
    if (!c.flat.empty) { const m = new THREE.Mesh(track(c.flat.build()), matSolid); m.receiveShadow = true; scene.add(m); grp.flat = m; } // ground + streets: receive, never cast
    if (!c.glow.empty) { const m = new THREE.Mesh(track(c.glow.build()), matGlow); scene.add(m); grp.glow = m; }
    if (!c.water.empty) { const m = new THREE.Mesh(track(c.water.build()), matWater); m.receiveShadow = true; scene.add(m); grp.water = m; }
    chunks.push(grp);
  }
  const farMat = track(new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }));
  const farMesh = new THREE.Mesh(track(far.build()), farMat); scene.add(farMesh);
  const seaMesh = new THREE.Mesh(track(sea.build()), matWater); seaMesh.receiveShadow = true; scene.add(seaMesh);

  // ---- sky dome, clouds, stars ----
  const skyGeo = track(new THREE.SphereGeometry(190, 24, 12));
  const skyMat = track(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(skyGeo.attributes.position.count * 3), 3));
  const sky = new THREE.Mesh(skyGeo, skyMat); sky.renderOrder = -2; scene.add(sky);
  const cg = new Geo();
  for (let i = 0; i < 10; i++) {
    const a = r() * Math.PI * 2, R = 120 + r() * 40, y = 34 + r() * 26, cx = Math.cos(a) * R, cz = Math.sin(a) * R, s = 6 + r() * 6;
    for (let j = 0; j < 4; j++) cg.add(P.ico, { p: [cx + (j - 2) * s * 0.7, y + (j % 2) * s * 0.25 + (j === 2 ? s * 0.35 : 0), cz + (r() - 0.5) * s], s: [s * (j === 2 ? 1.6 : 1.1), s * (j === 2 ? 1.1 : 0.75), s], r: a }, '#ffffff');
  }
  const cloudMat = track(new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#b8c4d8', fog: false, flatShading: false }));
  const clouds = new THREE.Mesh(track(cg.build()), cloudMat); scene.add(clouds);
  const starPos = []; for (let i = 0; i < 260; i++) { const a = r() * Math.PI * 2, e = 0.15 + r() * 1.2; starPos.push(Math.cos(a) * Math.cos(e) * 170, Math.sin(e) * 170, Math.sin(a) * Math.cos(e) * 170); }
  const starGeo = track(new THREE.BufferGeometry()); starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, track(new THREE.PointsMaterial({ color: '#fffbe8', size: 1.6, sizeAttenuation: false, fog: false })));
  scene.add(stars);

  // ---- lights ----
  const hemi = new THREE.HemisphereLight('#dff1ff', '#7aa35a', 1.2); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff2dc', 2.2);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera; sc.left = -9; sc.right = 9; sc.top = 9; sc.bottom = -9; sc.near = 10; sc.far = 75; // tight round you two: ~1.8 cm texels
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025; sun.shadow.radius = 2;
  scene.add(sun, sun.target);
  const lampLights = [0, 1].map(() => { const l = new THREE.PointLight('#ffcf8a', 0, 11, 1.6); scene.add(l); return l; });
  scene.fog = new THREE.Fog('#cfe7f5', 28, 78);
  // warm pools of lamplight on the pavement after dark: one additive, instanced ground decal (no real lights needed)
  const poolTex = track(canvasTex(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,214,140,1)'); g.addColorStop(0.35, 'rgba(255,190,110,0.55)'); g.addColorStop(0.75, 'rgba(255,170,90,0.12)'); g.addColorStop(1, 'rgba(255,160,80,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  }));
  const poolMat = track(new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  const pools = new THREE.InstancedMesh(track(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), poolMat, Math.max(1, lamps.length));
  // and a soft glow round each lamp head (billboard-ish: a flat disc facing up reads as a halo from the walk camera)
  const haloTex = track(canvasTex(64, 64, (ctx) => { const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,230,170,1)'); g.addColorStop(0.4, 'rgba(255,200,120,0.4)'); g.addColorStop(1, 'rgba(255,180,100,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64); }));
  const haloMat = track(new THREE.SpriteMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
  const lampHeads = new THREE.Group();
  {
    const m4 = new THREE.Matrix4();
    lamps.forEach((l, i) => { m4.makeScale(6.5, 1, 6.5).setPosition(l.x, groundY(l.x, l.z) + 0.04, l.z); pools.setMatrixAt(i, m4); });
    pools.count = lamps.length; pools.instanceMatrix.needsUpdate = true; pools.computeBoundingSphere(); pools.renderOrder = 1; pools.userData.noCam = true;
    scene.add(pools);
  }
  scene.add(lampHeads);
  const halos = [0, 1, 2, 3].map(() => { const sp = new THREE.Sprite(haloMat); sp.scale.setScalar(1.6); sp.visible = false; lampHeads.add(sp); return sp; });

  // ---- living things: flocks in the sky, ducks on the pond ----
  const birdG = track(new THREE.BufferGeometry());
  birdG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.25, -0.55, 0.12, -0.05, 0, 0.02, -0.1, 0, 0, 0.25, 0, 0.02, -0.1, 0.55, 0.12, -0.05], 3));
  birdG.computeVertexNormals();
  const birdMat = track(new THREE.MeshBasicMaterial({ color: '#4a3d3a', side: THREE.DoubleSide, fog: true }));
  const NB = 14, flock = new THREE.InstancedMesh(birdG, birdMat, NB); flock.frustumCulled = false; scene.add(flock);
  const birds = Array.from({ length: NB }, (_, i) => ({ a: r() * 6.28, R: 10 + r() * 14, y: 13 + r() * 9, sp: 0.25 + r() * 0.2, ph: r() * 6, g: i < 7 ? 0 : 1 }));
  // butterflies over the flower beds by day, fireflies at night (one instanced draw call)
  const bfG = track(new THREE.BufferGeometry());
  bfG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.03, -0.09, 0, 0.07, -0.08, 0, -0.06, 0, 0, 0.03, 0.08, 0, -0.06, 0.09, 0, 0.07, 0, 0, 0.03, -0.08, 0, -0.06, -0.05, 0, -0.1, 0, 0, 0.03, 0.05, 0, -0.1, 0.08, 0, -0.06], 3));
  const bfMat = track(new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, toneMapped: false, fog: true }));
  const NBF = 12, bflies = new THREE.InstancedMesh(bfG, bfMat, NBF); bflies.frustumCulled = false; scene.add(bflies);
  const BFC = ['#ffd97a', '#f4a7b9', '#ffffff', '#c7b6e8', '#ef8a6a', '#9fd3f0'].map(c => new THREE.Color(c)), FLY = new THREE.Color('#fff3a0');
  const bf = Array.from({ length: NBF }, (_, i) => ({ spot: null, ph: r() * 6, sp: 0.6 + r() * 0.5, R: 0.5 + r() * 0.9, c: BFC[i % BFC.length], h: 0.35 + r() * 0.8 }));
  bf.forEach((b, i) => bflies.setColorAt(i, b.c));
  const duckG = new Geo(); duckG.add(P.sph, { p: [0, 0.12, 0], s: [0.34, 0.26, 0.5] }, '#fff6ea'); duckG.add(P.sph, { p: [0, 0.32, 0.2], s: 0.2 }, '#5f9e54'); duckG.add(P.cone, { p: [0, 0.3, 0.32], s: [0.08, 0.14, 0.08], r: [Math.PI / 2, 0, 0] }, '#ffb347');
  const duckGeo = track(duckG.build()), ducks = [];
  if (places.pond) for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(duckGeo, matSolid); m.castShadow = true; scene.add(m); ducks.push({ m, a: i * 2.1, R: 2 + i * 1.1 }); }

  // ---- day / night ----
  const SKY = {
    morning: { top: '#8fcdf2', hor: '#ffe7c7', fog: '#f4e6d4', sun: ['#ffe2b8', 2.0], hemi: ['#e8f3ff', '#8aa86a', 1.25], glow: '#d8e6ee', el: 0.45, az: -0.9, lamp: 0, cloud: '#c7cddc', star: false },
    day: { top: '#69b9ee', hor: '#d9f0fb', fog: '#cfe7f5', sun: ['#fff4e0', 2.4], hemi: ['#e3f2ff', '#86a861', 1.3], glow: '#cfe1ef', el: 0.95, az: 0.4, lamp: 0, cloud: '#b8c4d8', star: false },
    evening: { top: '#5b5aa6', hor: '#ffb48a', fog: '#d9a896', sun: ['#ffb27a', 1.55], hemi: ['#d8c8e8', '#6a7a4e', 0.8], glow: '#ffd98a', el: 0.28, az: 2.2, lamp: 0.55, cloud: '#e69a90', star: false, pool: 0.45 },
    night: { top: '#070b24', hor: '#26306a', fog: '#1a2150', sun: ['#9fb4ff', 0.42], hemi: ['#5d6cb0', '#1c2230', 0.5], glow: '#ffc96a', el: 0.9, az: -0.6, lamp: 1, cloud: '#262e5a', star: true, pool: 1 },
  };
  let cur = null;
  function setTod(t) {
    const k = SKY[t] || SKY.day; cur = { ...k, id: t };
    const top = new THREE.Color(k.top), hor = new THREE.Color(k.hor), col = skyGeo.attributes.color, pos = skyGeo.attributes.position, c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 190; c.copy(hor).lerp(top, Math.pow(Math.max(0, y), 0.55)); col.setXYZ(i, c.r, c.g, c.b); }
    col.needsUpdate = true;
    scene.fog.color.set(k.fog); scene.background = new THREE.Color(k.fog);
    sun.color.set(k.sun[0]); sun.intensity = k.sun[1];
    hemi.color.set(k.hemi[0]); hemi.groundColor.set(k.hemi[1]); hemi.intensity = k.hemi[2];
    matGlow.color.set(k.glow); cloudMat.emissive.set(k.cloud); cloudMat.color.set(t === 'night' ? '#6a74a0' : '#ffffff');
    stars.visible = k.star;
    farMat.color.set(t === 'night' ? '#55608a' : t === 'evening' ? '#d9b8b0' : '#ffffff');
    for (const l of lampLights) l.intensity = k.lamp * 18;
    pools.visible = !!k.pool; poolMat.opacity = k.pool || 0;
    lampHeads.visible = !!k.pool;
  }
  setTod(tod);

  let time = 0;
  const _v = new THREE.Vector3(), _bc = new THREE.Color();
  const world = {
    scene, places, lamps, trees, houses, walls, flowerSpots, signs, groundY, walkable, clampWalk, nearestStreet, nearJunction, park: PARK, hill: HILL, inPark: inParkW, PAVE_HW,
    get tod() { return cur.id; }, setTod, crossings: CROSSINGS, onCrossing, canCross, nearestCrossing, KERB_U,
    // a mid-street zebra crossing (an event's: the café's bowl across the road). at: a point on the road; ax, az: unit
    // along the street. Lives until the walk ends.
    addCrossing(at, ax, az) {
      const c = { x: at.x, z: at.z, ax, az, hw: 0.6, hl: ROAD_HW + 0.6 + 0.6, paintHalf: ROAD_HW + 0.1, extra: true };
      // a crossing already close by (a junction's) does the job: never paint one over another
      // a straight mid-street crossing right there already does the job (never paint one over another)
      const near = CROSSINGS.find(o => Math.hypot(o.x - c.x, o.z - c.z) < 8); if (near) return near;
      CROSSINGS.push(c); crossVer++;
      const g = new Geo(), nx = -az, nz = ax, P4 = (a, u) => { const x = c.x + ax * a + nx * u, z = c.z + az * a + nz * u; return [x, groundY(x, z) + 0.056, z]; };
      g.ribbon([[P4(-c.hw - 0.5, -ROAD_HW), P4(-c.hw - 0.5, ROAD_HW)], [P4(c.hw + 0.5, -ROAD_HW), P4(c.hw + 0.5, ROAD_HW)]], C.road); // tarmac over the centre dashes
      paintZebra(g, c, 0.062); const m = new THREE.Mesh(track(g.build()), matSolid); m.receiveShadow = true; scene.add(m);
      return c;
    },
    // focus: the dog's position (shadows, lamp pools and culling follow it)
    update(dt, focus, camera) {
      time += dt;
      const f = focus;
      const el = cur.el, az = cur.az;
      sun.position.set(f.x + Math.cos(az) * Math.cos(el) * 40, f.y + Math.sin(el) * 40, f.z + Math.sin(az) * Math.cos(el) * 40);
      sun.target.position.set(f.x, f.y, f.z); sun.target.updateMatrixWorld();
      sky.position.copy(camera.position); stars.position.copy(camera.position);
      farMesh.position.set(camera.position.x, 0, camera.position.z);
      clouds.position.set(camera.position.x, 0, camera.position.z); clouds.rotation.y = time * 0.004;
      // hide chunks far from the camera (fog hides them anyway)
      for (const ch of chunks) {
        const d = Math.hypot(ch.x - f.x, ch.z - f.z), vis = d < 86;
        if (ch.solid) ch.solid.visible = vis; if (ch.flat) ch.flat.visible = vis; if (ch.glow) ch.glow.visible = vis; if (ch.water) ch.water.visible = vis;
      }
      const cp = camera.position;
      for (const s of signs) s.visible = Math.hypot(s.position.x - f.x, s.position.z - f.z) < 60 && s.position.distanceTo(cp) > 2.2; // never fill the lens with a sign
      seaMesh.position.y = Math.sin(time * 0.8) * 0.04;
      // the two street lamps nearest the dog cast warm pools of light after dark
      if (cur.lamp > 0) {
        const near = lamps.map(l => ({ l, d: (l.x - f.x) ** 2 + (l.z - f.z) ** 2 })).sort((a, b) => a.d - b.d);
        lampLights.forEach((L, i) => { const n = near[i]; if (n) L.position.set(n.l.x, n.l.y - 0.2, n.l.z); });
        halos.forEach((h, i) => { const n = near[i]; h.visible = !!n && n.d < 40 * 40; if (n) h.position.set(n.l.x, n.l.y + 0.02, n.l.z); });
      }
      // flocks wheel overhead around the dog
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
      birds.forEach((b, i) => {
        b.a += b.sp * dt; const flap = Math.sin(time * 9 + b.ph);
        const cx = f.x + (b.g ? 14 : -10), cz = f.z + (b.g ? -16 : 12);
        _v.set(cx + Math.cos(b.a) * b.R, b.y + Math.sin(time * 0.7 + b.ph) * 0.8, cz + Math.sin(b.a) * b.R);
        q.setFromEuler(new THREE.Euler(0, -b.a, 0)); sc.set(1.2, 0.6 + flap * 0.9, 1.2);
        m4.compose(_v, q, sc); flock.setMatrixAt(i, m4);
      });
      flock.instanceMatrix.needsUpdate = true;
      flock.visible = cur.id !== 'night';
      // butterflies: each picks a flower bed near the dog and dances around it; at night they become fireflies
      const night = cur.id === 'night' || cur.id === 'evening';
      bf.forEach((b, i) => {
        if (!b.spot || (b.spot.x - f.x) ** 2 + (b.spot.z - f.z) ** 2 > 26 * 26) {
          const near = flowerSpots.filter(q => (q.x - f.x) ** 2 + (q.z - f.z) ** 2 < 20 * 20);
          b.spot = near.length ? near[(i * 7 + Math.floor(time)) % near.length] : { x: f.x + (r() - 0.5) * 16, z: f.z + (r() - 0.5) * 16 };
          b.y0 = groundY(b.spot.x, b.spot.z);
        }
        b.ph += dt * b.sp;
        const a = b.ph, x = b.spot.x + Math.sin(a) * b.R, z = b.spot.z + Math.sin(a * 2) * b.R * 0.6, y = b.y0 + b.h + Math.sin(a * 3.1) * 0.18;
        const flap = night ? 1 : 0.15 + 0.85 * Math.abs(Math.cos(time * 16 + i));
        _v.set(x, y, z); q.setFromEuler(new THREE.Euler(night ? 0 : 0.5, Math.atan2(Math.cos(a), Math.cos(a * 2) * 1.2), 0)); sc.set(night ? 0.35 : flap * 1.6, 1, night ? 0.35 : 1.6);
        m4.compose(_v, q, sc); bflies.setMatrixAt(i, m4);
        if (night) bflies.setColorAt(i, _bc.copy(FLY).multiplyScalar(0.6 + 0.4 * Math.sin(time * 3 + i * 1.7)));
        else if (b.night !== night) bflies.setColorAt(i, b.c);
        b.night = night;
      });
      bflies.instanceMatrix.needsUpdate = true; if (bflies.instanceColor) bflies.instanceColor.needsUpdate = true;
      for (const d of ducks) {
        d.a += dt * 0.18; const pond = places.pond;
        d.m.position.set(pond.px + Math.cos(d.a) * d.R * 1.3, groundY(pond.px, pond.pz) + 0.1 + Math.sin(time * 2 + d.R) * 0.02, pond.pz + Math.sin(d.a) * d.R * 0.8);
        d.m.rotation.y = -d.a;
      }
    },
    dispose() {
      sun.dispose(); // (its shadow map)
      CROSSINGS.length = BASE_CROSSINGS; crossVer++; // drop this walk's mid-street crossings
      for (const o of disposables) o.dispose && o.dispose();
      disposables.length = 0;
      disposePrims();
    },
  };
  return world;
}

function roundRectP(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
