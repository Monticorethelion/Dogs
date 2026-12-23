// Bramblewick: our original little town. Street graph, places, daily "?" spots, and the hand-drawn map.
// Map coordinates are in design units (MAP_W x MAP_H); the walk scene scales them to the screen.
import { PAL, FONT, font, text, tpx } from '../ui.js';

export const MAP_W = 500, MAP_H = 700;
export const M_PER_UNIT = 1.7;          // metres per map unit (shown as route length)
export const TOWN_NAME = 'Bramblewick';

// ---- tiny deterministic random helpers ----
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function rng(seed) {
  let a = (typeof seed === 'string' ? hashStr(seed) : seed) >>> 0 || 1;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hash01 = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// ---- street graph ----
export const NODES = {
  A: { x: 240, y: 652 }, B: { x: 112, y: 600 }, C: { x: 372, y: 604 }, D: { x: 50, y: 492 },
  E: { x: 236, y: 520 }, F: { x: 432, y: 498 }, G: { x: 128, y: 404 }, H: { x: 262, y: 392 },
  I: { x: 404, y: 378 }, J: { x: 52, y: 286 }, K: { x: 196, y: 272 }, L: { x: 318, y: 256 },
  M: { x: 440, y: 236 }, N: { x: 92, y: 132 }, O: { x: 262, y: 128 }, P: { x: 404, y: 96 },
};
export const EDGES = [
  ['A', 'B'], ['A', 'C'], ['A', 'E'], ['B', 'D'], ['B', 'E'], ['D', 'G'], ['E', 'G'], ['E', 'H'], ['C', 'F'],
  ['F', 'I'], ['H', 'I'], ['G', 'H'], ['G', 'J'], ['G', 'K'], ['H', 'L'], ['J', 'K'], ['K', 'L'], ['L', 'M'],
  ['I', 'M'], ['J', 'N'], ['K', 'O'], ['N', 'O'], ['O', 'P'], ['M', 'P'], ['L', 'O'], ['C', 'E'],
];
export const STREET_NAMES = {
  'A-B': 'Honeysuckle Way', 'A-C': 'Honeysuckle Way', 'A-E': 'Kettle Row', 'B-D': 'Wicket Lane', 'B-E': 'Plum Close',
  'D-G': 'Wicket Lane', 'E-G': 'Button Street', 'E-H': 'Kettle Row', 'C-F': 'Saltbox Road', 'F-I': 'Saltbox Road',
  'H-I': 'Crumb Lane', 'G-H': 'Crumb Lane', 'G-J': 'Reed Walk', 'G-K': 'Clover Path', 'H-L': 'Tinker Street',
  'J-K': 'Reed Walk', 'K-L': 'Acorn Avenue', 'L-M': 'Acorn Avenue', 'I-M': 'Gull Street', 'J-N': 'Hilltop Steps',
  'K-O': 'Clover Path', 'N-O': 'Ridgeway', 'O-P': 'Ridgeway', 'M-P': 'Shore Road', 'L-O': 'Tinker Street', 'C-E': 'Plum Close',
};

// Places along the streets. theme drives the side-scrolling street art.
export const PLACES = {
  home:   { node: 'A', name: 'Home', sub: 'Honeysuckle Cottage', theme: 'home' },
  foster: { node: 'D', name: 'Foster Centre', sub: 'Bramblewick Paws', theme: 'foster' },
  shop:   { node: 'F', name: 'Market Lane', sub: 'our shopping street', theme: 'shop' },
  cafe:   { node: 'H', name: 'The Waggle Café', sub: 'dog café', theme: 'cafe' },
  bakery: { node: 'I', name: 'Crumb Lane Bakery', sub: 'bakery street', theme: 'bakery' },
  pond:   { node: 'J', name: 'Puddleby Pond', sub: 'ducks!', theme: 'pond' },
  park:   { node: 'K', name: 'Clover Park', sub: 'off-leash field', theme: 'park' },
  hill:   { node: 'N', name: 'Lookout Hill', sub: 'bench with a view', theme: 'hill' },
  beach:  { node: 'P', name: 'Seaglass Beach', sub: 'shells & waves', theme: 'beach' },
  garden: { node: 'M', name: 'Daisy Row', sub: 'gardens', theme: 'garden' },
};
export const HOME = 'A';
export const placeAt = {};
for (const [id, p] of Object.entries(PLACES)) placeAt[p.node] = { id, ...p };

export const ADJ = {};
for (const k of Object.keys(NODES)) ADJ[k] = [];
for (const [a, b] of EDGES) { ADJ[a].push(b); ADJ[b].push(a); }
export const edgeKey = (a, b) => (a < b ? a + '-' + b : b + '-' + a);
export const hasEdge = (a, b) => ADJ[a] && ADJ[a].includes(b);
export const streetName = (a, b) => STREET_NAMES[edgeKey(a, b)] || 'a quiet lane';

// Each street is a gentle quadratic curve (hand-drawn feel). Control point is stable per edge.
const CURVES = {};
for (const [a, b] of EDGES) {
  const k = edgeKey(a, b), [p, q] = a < b ? [NODES[a], NODES[b]] : [NODES[b], NODES[a]];
  const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy);
  const off = (hash01(hashStr(k) % 1000) - 0.5) * 0.28 * len;
  CURVES[k] = { a: a < b ? a : b, cx: mx - dy / len * off, cy: my + dx / len * off };
}
export function edgePoint(a, b, t) {
  const c = CURVES[edgeKey(a, b)];
  if (c.a !== a) t = 1 - t;
  const p = NODES[c.a], q = NODES[c.a === a ? b : a];
  const u = 1 - t;
  return { x: u * u * p.x + 2 * u * t * c.cx + t * t * q.x, y: u * u * p.y + 2 * u * t * c.cy + t * t * q.y };
}
const LEN = {};
export function edgeLen(a, b) {
  const k = edgeKey(a, b);
  if (LEN[k] == null) {
    let L = 0, prev = edgePoint(a, b, 0);
    for (let i = 1; i <= 24; i++) { const p = edgePoint(a, b, i / 24); L += Math.hypot(p.x - prev.x, p.y - prev.y); prev = p; }
    LEN[k] = L;
  }
  return LEN[k];
}
export function routeUnits(route) { let L = 0; for (let i = 1; i < route.length; i++) L += edgeLen(route[i - 1], route[i]); return L; }
export const routeMetres = (route) => Math.round(routeUnits(route) * M_PER_UNIT / 10) * 10;

// Dijkstra shortest path a -> b (list of node ids including both ends).
export function shortestPath(a, b) {
  const dist = { [a]: 0 }, prev = {}, todo = new Set(Object.keys(NODES));
  while (todo.size) {
    let u = null; for (const n of todo) if (dist[n] != null && (u == null || dist[n] < dist[u])) u = n;
    if (u == null) break; todo.delete(u); if (u === b) break;
    for (const v of ADJ[u]) { const d = dist[u] + edgeLen(u, v); if (dist[v] == null || d < dist[v]) { dist[v] = d; prev[v] = u; } }
  }
  if (dist[b] == null) return null;
  const path = [b]; while (path[0] !== a) path.unshift(prev[path[0]]);
  return path;
}

// A pleasant random loop from home of roughly `targetUnits` length.
export function suggestRoute(targetUnits, seed) {
  const r = rng(seed);
  for (let attempt = 0; attempt < 40; attempt++) {
    const route = [HOME]; let L = 0;
    while (L < targetUnits * 0.55) {
      const cur = route[route.length - 1], prev = route[route.length - 2];
      const opts = ADJ[cur].filter(n => n !== prev && !route.includes(n));
      if (!opts.length) break;
      const n = opts[Math.floor(r() * opts.length)]; L += edgeLen(cur, n); route.push(n);
    }
    const back = shortestPath(route[route.length - 1], HOME);
    if (!back) continue;
    const full = route.concat(back.slice(1));
    const total = routeUnits(full);
    if (full.length > 3 && total < targetUnits * 1.25 && total > targetUnits * 0.6) return full;
  }
  const n = ADJ[HOME][0]; return [HOME, n, HOME];
}

// ---- daily "?" spots ----
export function dayKey(now) { const d = new Date(now); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
export function dailySpots(day) {
  const r = rng('spots:' + day);
  const edges = EDGES.slice().sort(() => r() - 0.5).slice(0, 9);
  const kinds = ['find', 'find', 'friend', 'find', 'toy', 'treat', 'friend', 'find', 'find'];
  return edges.map(([a, b], i) => ({
    id: day + ':' + i, a, b, t: 0.3 + r() * 0.4, kind: kinds[i], hidden: i >= 6 || r() < 0.15,
  }));
}

// ---- static decoration for the map (houses & trees placed away from streets) ----
const SAMPLES = []; // sampled street points for distance tests
for (const [a, b] of EDGES) for (let i = 0; i <= 20; i++) SAMPLES.push(edgePoint(a, b, i / 20));
const distToStreet = (x, y) => { let m = 1e9; for (const p of SAMPLES) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < m) m = d; } return Math.sqrt(m); };
export const inPark = (x, y) => ((x - 128) / 92) ** 2 + ((y - 318) / 62) ** 2 < 1;
export const inSea = (x, y) => x > coastX(y);
export function coastX(y) { return 468 + Math.sin(y / 60) * 10 + Math.max(0, (y - 170)) * 0.9 - Math.max(0, 70 - y) * 0.6; }
const inHill = (x, y) => ((x - 74) / 86) ** 2 + ((y - 112) / 68) ** 2 < 1;
const DECO = { houses: [], trees: [], specks: [] };
{
  const r = rng('bramblewick-deco');
  for (let i = 0; i < 900 && DECO.houses.length < 46; i++) {
    const x = 20 + r() * 460, y = 170 + r() * 520;
    if (inSea(x + 20, y) || inPark(x, y) || inHill(x, y)) continue;
    const d = distToStreet(x, y); if (d < 22 || d > 46) continue;
    if (Object.values(NODES).some(n => Math.hypot(n.x - x, n.y - y) < 40)) continue;
    if (DECO.houses.some(h => Math.hypot(h.x - x, h.y - y) < 26)) continue;
    DECO.houses.push({ x, y, c: Math.floor(r() * 5), s: 0.85 + r() * 0.3 });
  }
  for (let i = 0; i < 1400 && DECO.trees.length < 70; i++) {
    const x = 10 + r() * 480, y = 10 + r() * 680;
    if (inSea(x + 10, y)) continue;
    const d = distToStreet(x, y); if (d < 16) continue;
    const want = inPark(x, y) || inHill(x, y) ? 0.9 : 0.25;
    if (r() > want) continue;
    if (DECO.houses.some(h => Math.hypot(h.x - x, h.y - y) < 18) || DECO.trees.some(t => Math.hypot(t.x - x, t.y - y) < 14)) continue;
    if (Object.values(NODES).some(n => Math.hypot(n.x - x, n.y - y) < 28)) continue;
    if (Math.hypot(x - 60, y - 330) < 40) continue; // pond
    DECO.trees.push({ x, y, s: 0.7 + r() * 0.6, k: r() });
  }
  for (let i = 0; i < 160; i++) DECO.specks.push({ x: r() * MAP_W, y: r() * MAP_H, a: r() });
}

// ---- drawing ----
const ROOF = ['#c8644a', '#7aa6c2', '#9cc5a1', '#e2a04f', '#b07aa1'];
function wob(ctx, pts, close) { // hand-drawn polyline with slight wobble
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  if (close) ctx.closePath();
}
function tinyHouse(ctx, x, y, s, c) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = '#fff3df'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.rect(-7, -4, 14, 10); ctx.fill(); ctx.stroke();
  ctx.fillStyle = ROOF[c]; ctx.beginPath(); ctx.moveTo(-9.5, -3); ctx.lineTo(0, -12); ctx.lineTo(9.5, -3); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PAL.cocoa; ctx.fillRect(-1.6, 1, 3.2, 5);
  ctx.restore();
}
function tinyTree(ctx, x, y, s, k) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.5;
  ctx.fillStyle = '#8a6a4c'; ctx.fillRect(-1.3, 0, 2.6, 6);
  ctx.fillStyle = k < 0.5 ? '#86b98a' : '#9fcb8f';
  ctx.beginPath(); ctx.arc(-3, -3, 5.5, 0, 7); ctx.arc(3, -4, 5.5, 0, 7); ctx.arc(0, -8, 5.5, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -4, 8.5, Math.PI * 0.9, Math.PI * 2.1); ctx.stroke();
  ctx.restore();
}

// Landmark icons on the map (original, simple doodles).
function landmarkIcon(ctx, id, x, y, t) {
  ctx.save(); ctx.translate(x, y);
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.lineJoin = 'round';
  const bob = Math.sin(t * 2 + x) * 1.2;
  switch (id) {
    case 'home': {
      ctx.fillStyle = '#fff3df'; ctx.beginPath(); ctx.rect(-15, -10, 30, 22); ctx.fill(); ctx.stroke();
      ctx.fillStyle = PAL.terracotta; ctx.beginPath(); ctx.moveTo(-20, -8); ctx.lineTo(0, -26); ctx.lineTo(20, -8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = PAL.sage; ctx.fillRect(-4, 1, 8, 11); ctx.strokeRect(-4, 1, 8, 11);
      ctx.save(); ctx.translate(0, -34 + bob); ctx.scale(0.6, 0.6);
      ctx.beginPath(); ctx.moveTo(0, 10); ctx.bezierCurveTo(-16, -2, -10, -16, 0, -7); ctx.bezierCurveTo(10, -16, 16, -2, 0, 10); ctx.fillStyle = PAL.coral; ctx.fill(); ctx.restore();
      break; }
    case 'foster': {
      ctx.fillStyle = '#f9e1e6'; ctx.beginPath(); ctx.rect(-18, -12, 36, 22); ctx.fill(); ctx.stroke();
      ctx.fillStyle = PAL.rose; ctx.beginPath(); ctx.rect(-20, -18, 40, 7); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.translate(0, -1); ctx.scale(0.5, 0.5); ctx.beginPath(); ctx.moveTo(0, 10); ctx.bezierCurveTo(-16, -2, -10, -16, 0, -7); ctx.bezierCurveTo(10, -16, 16, -2, 0, 10); ctx.fillStyle = PAL.coral; ctx.fill(); ctx.restore();
      break; }
    case 'shop': {
      ctx.fillStyle = '#fff3df'; ctx.beginPath(); ctx.rect(-17, -12, 34, 22); ctx.fill(); ctx.stroke();
      for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#fff' : PAL.sage; ctx.fillRect(-18 + i * 7.2, -17, 7.2, 7); }
      ctx.strokeRect(-18, -17, 36, 7);
      ctx.fillStyle = PAL.cocoa; for (const [px, py] of [[-3, -1], [0, -4], [3, -1]]) { ctx.beginPath(); ctx.arc(px, py, 1.6, 0, 7); ctx.fill(); }
      ctx.beginPath(); ctx.ellipse(0, 3, 3.2, 2.6, 0, 0, 7); ctx.fill();
      break; }
    case 'cafe': {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-10, -8); ctx.lineTo(10, -8); ctx.lineTo(8, 10); ctx.lineTo(-8, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(12, 0, 5, -1.3, 1.3); ctx.stroke();
      ctx.strokeStyle = 'rgba(90,61,49,0.6)'; ctx.lineWidth = 1.6;
      for (const sx of [-4, 3]) { ctx.beginPath(); ctx.moveTo(sx, -12); ctx.bezierCurveTo(sx - 4, -16 + bob, sx + 4, -19, sx, -24 + bob); ctx.stroke(); }
      break; }
    case 'bakery': {
      ctx.fillStyle = '#e9b26a'; ctx.beginPath(); ctx.ellipse(0, 0, 16, 9, -0.15, 0, 7); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#a86a2b'; for (const sx of [-7, 0, 7]) { ctx.beginPath(); ctx.moveTo(sx - 3, -5); ctx.lineTo(sx + 3, 4); ctx.stroke(); }
      break; }
    case 'pond': {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(0, bob, 9, 6, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(7, -6 + bob, 4.5, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f2a33a'; ctx.beginPath(); ctx.moveTo(11, -6 + bob); ctx.lineTo(16, -5 + bob); ctx.lineTo(11, -4 + bob); ctx.fill();
      break; }
    case 'park': {
      tinyTree(ctx, -8, 6, 1.4, 0.2); tinyTree(ctx, 8, 8, 1.2, 0.8);
      break; }
    case 'hill': {
      ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(0, -16); ctx.stroke();
      ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.moveTo(0, -16); ctx.quadraticCurveTo(8, -14 + bob, 14, -11); ctx.lineTo(0, -7); ctx.closePath(); ctx.fill(); ctx.stroke();
      break; }
    case 'beach': {
      ctx.beginPath(); ctx.moveTo(0, 12); ctx.lineTo(0, -10); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-15, -6); ctx.quadraticCurveTo(0, -24, 15, -6); ctx.closePath();
      ctx.fillStyle = PAL.butter; ctx.fill(); ctx.stroke();
      ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.moveTo(-5, -6); ctx.quadraticCurveTo(0, -20, 5, -6); ctx.closePath(); ctx.fill();
      break; }
    case 'garden': {
      for (const [fx, fy, c] of [[-8, 2, PAL.rose], [0, -4, PAL.butter], [8, 3, PAL.lilac]]) {
        ctx.fillStyle = c; for (let i = 0; i < 5; i++) { const a = i * 1.256; ctx.beginPath(); ctx.arc(fx + Math.cos(a) * 3, fy + Math.sin(a) * 3, 2.6, 0, 7); ctx.fill(); }
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(fx, fy, 1.8, 0, 7); ctx.fill();
      }
      break; }
  }
  ctx.restore();
}

// Draw the whole map. o: { t, route, spots, usedSpots:Set, highlightEdges:Set, trace }
// The part of the map that never moves (paper, sea, hills, houses, streets), painted once per size into its own bitmap.
let base = null;
function drawBase(ctx) {
  // paper
  ctx.fillStyle = '#fbf0dc'; ctx.fillRect(0, 0, MAP_W, MAP_H);
  for (const s of DECO.specks) { ctx.fillStyle = `rgba(150,110,70,${0.05 + s.a * 0.07})`; ctx.fillRect(s.x, s.y, 2, 1.2); }

  // sea + sand (right side)
  ctx.beginPath(); ctx.moveTo(MAP_W + 5, -5);
  for (let y = -5; y <= MAP_H + 5; y += 10) ctx.lineTo(coastX(y), y);
  ctx.lineTo(MAP_W + 5, MAP_H + 5); ctx.closePath();
  ctx.fillStyle = '#f3dca8'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(MAP_W + 5, -5);
  for (let y = -5; y <= MAP_H + 5; y += 10) ctx.lineTo(coastX(y) + 12, y);
  ctx.lineTo(MAP_W + 5, MAP_H + 5); ctx.closePath();
  ctx.fillStyle = '#a9d6f0'; ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.stroke();

  // hill contours
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.ellipse(74, 116 - i * 6, 86 - i * 19, 66 - i * 14, -0.1, 0, 7);
    ctx.fillStyle = ['#dfe9c8', '#d3e3b8', '#c6dba8', '#b9d39b'][i]; ctx.fill();
    ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.lineWidth = 1.4; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
  }

  // park
  ctx.beginPath(); ctx.ellipse(128, 318, 92, 62, 0.05, 0, 7);
  ctx.fillStyle = '#cfe6bf'; ctx.fill(); ctx.strokeStyle = 'rgba(90,61,49,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([7, 5]); ctx.stroke(); ctx.setLineDash([]);
  // pond
  ctx.beginPath(); ctx.ellipse(62, 332, 34, 22, -0.2, 0, 7); ctx.fillStyle = '#9fd0ec'; ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(56, 330, 10, 3.6, 5.2); ctx.stroke();

  // garden rows near Daisy Row
  for (let i = 0; i < 4; i++) { ctx.strokeStyle = ['#f4a7b9', '#ffd97a', '#c7b6e8', '#f4a7b9'][i]; ctx.lineWidth = 3; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(392, 290 + i * 9); ctx.lineTo(438, 284 + i * 9); ctx.stroke(); }
  ctx.setLineDash([]);

  for (const tr of DECO.trees) tinyTree(ctx, tr.x, tr.y, tr.s, tr.k);
  for (const h of DECO.houses) tinyHouse(ctx, h.x, h.y, h.s, h.c);

  // streets: outline, fill, centre dashes
  const strokeEdges = (w, col, dash) => {
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.setLineDash(dash || []);
    for (const [a, b] of EDGES) {
      const c = CURVES[edgeKey(a, b)], p = NODES[c.a], q = NODES[c.a === a ? b : a];
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo(c.cx, c.cy, q.x, q.y); ctx.stroke();
    }
    ctx.setLineDash([]);
  };
  strokeEdges(19, PAL.cocoa);
  strokeEdges(14, '#f6e4c4');
  strokeEdges(1.6, 'rgba(90,61,49,0.28)', [5, 7]);
  ctx.fillStyle = '#f6e4c4';
  for (const n of Object.values(NODES)) { ctx.beginPath(); ctx.arc(n.x, n.y, 7, 0, 7); ctx.fill(); }
}
export function drawTownMap(ctx, o) {
  const t = o.t || 0, k = ctx.getTransform().a;
  if (!base || base.k !== k) {
    const c = document.createElement('canvas'); c.width = Math.ceil(MAP_W * k); c.height = Math.ceil(MAP_H * k);
    base = { c, k }; const g = c.getContext('2d'); g.scale(k, k); drawBase(g);
  }
  ctx.drawImage(base.c, 0, 0, base.c.width / k, base.c.height / k);
  // waves
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.6;
  for (let i = 0; i < 9; i++) {
    const y = 30 + i * 74, x = coastX(y) + 26 + ((i * 37) % 20), sh = Math.sin(t * 1.4 + i) * 3;
    if (x > MAP_W - 10) continue;
    ctx.beginPath(); ctx.moveTo(x + sh, y); ctx.quadraticCurveTo(x + 5 + sh, y - 4, x + 10 + sh, y); ctx.quadraticCurveTo(x + 15 + sh, y + 4, x + 20 + sh, y); ctx.stroke();
  }

  // highlighted route
  const route = o.route || [];
  if (route.length > 1) {
    const pathOf = () => {
      ctx.beginPath(); ctx.moveTo(NODES[route[0]].x, NODES[route[0]].y);
      for (let i = 1; i < route.length; i++) for (let k = 1; k <= 12; k++) { const p = edgePoint(route[i - 1], route[i], k / 12); ctx.lineTo(p.x, p.y); }
    };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    pathOf(); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 11; ctx.stroke();
    pathOf(); ctx.strokeStyle = o.routeColor || PAL.coral; ctx.lineWidth = 6.5; ctx.setLineDash([10, 7]); ctx.lineDashOffset = -t * 24; ctx.stroke();
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
    // little paw prints along the route
    let acc = 0;
    for (let i = 1; i < route.length; i++) {
      const L = edgeLen(route[i - 1], route[i]);
      for (let d = (40 - acc % 40); d < L; d += 40) {
        const p = edgePoint(route[i - 1], route[i], d / L), p2 = edgePoint(route[i - 1], route[i], Math.min(1, d / L + 0.02));
        const ang = Math.atan2(p2.y - p.y, p2.x - p.x);
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang + Math.PI / 2); ctx.scale(0.32, 0.32); ctx.translate(((Math.round((acc + d) / 40)) % 2 ? 9 : -9), 0);
        ctx.fillStyle = PAL.cocoa; ctx.beginPath(); ctx.ellipse(0, 5, 8, 7, 0, 0, 7); ctx.fill();
        for (const [px, py] of [[-9, -4], [-3.5, -10], [3.5, -10], [9, -4]]) { ctx.beginPath(); ctx.ellipse(px, py, 3.6, 4.5, 0, 0, 7); ctx.fill(); }
        ctx.restore();
      }
      acc += L;
    }
  }

  // landmark icons + labels (a name that would run into one already drawn steps down below it)
  const labels = [];
  for (const [id, p] of Object.entries(PLACES)) {
    const n = NODES[p.node];
    const onRoute = route.includes(p.node);
    const lx = n.x + (n.x > 400 ? -2 : n.x < 80 ? 4 : 0), ly = n.y - 22;
    if (onRoute && id !== 'home') { ctx.fillStyle = 'rgba(255,217,122,0.55)'; ctx.beginPath(); ctx.arc(lx, ly, 22 + Math.sin(t * 4) * 2, 0, 7); ctx.fill(); }
    landmarkIcon(ctx, id, lx, ly, t);
    const al = n.x > 420 ? 'right' : n.x < 70 ? 'left' : 'center';
    const tx = al === 'right' ? n.x + 18 : al === 'left' ? n.x - 18 : n.x;
    const px = tpx(13.5) / (o.scale || 1);
    ctx.font = `800 ${px}px ${FONT}`;
    const lw = ctx.measureText(p.name).width, x0 = Math.max(6, Math.min(MAP_W - 6 - lw, al === 'right' ? tx - lw : al === 'left' ? tx : tx - lw / 2));
    let ty = n.y + 19;
    for (const b of labels) if (x0 < b.x1 + 4 && x0 + lw > b.x0 - 4 && Math.abs(ty - b.y) < px) ty = b.y + px * 1.05;
    labels.push({ x0, x1: x0 + lw, y: ty });
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = '#fbf0dc'; ctx.strokeText(p.name, x0, ty);
    ctx.fillStyle = PAL.ink; ctx.fillText(p.name, x0, ty);
  }

  // "?" spots
  const used = o.usedSpots || new Set();
  for (const s of o.spots || []) {
    const p = edgePoint(s.a, s.b, s.t);
    if (used.has(s.id)) {
      ctx.globalAlpha = 0.6; ctx.fillStyle = PAL.sage; ctx.beginPath(); ctx.arc(p.x, p.y, 8, 0, 7); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(p.x - 4, p.y); ctx.lineTo(p.x - 1, p.y + 3); ctx.lineTo(p.x + 4, p.y - 3); ctx.stroke(); ctx.globalAlpha = 1;
      continue;
    }
    if (s.hidden) continue;
    const onRoute = o.highlightEdges && o.highlightEdges.has(edgeKey(s.a, s.b));
    const bob = Math.sin(t * 3 + s.t * 20) * 2.5;
    drawSpotIcon(ctx, p.x, p.y, onRoute ? 12 + Math.sin(t * 6) * 1.2 : 10, t + s.t * 7, { bob, lit: onRoute });
  }

  // compass + title cartouche
  ctx.save(); ctx.translate(30, 672);
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.6; ctx.fillStyle = '#fff6ea';
  ctx.beginPath(); ctx.arc(0, 0, 15, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(4, 0); ctx.lineTo(-4, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = PAL.cocoa; ctx.beginPath(); ctx.moveTo(0, 13); ctx.lineTo(4, 0); ctx.lineTo(-4, 0); ctx.closePath(); ctx.fill();
  ctx.restore();
  text(ctx, 'N', 30, 645, { size: 11, color: PAL.cocoa });
}

// Our "sparkle paw" spot marker: a little pin with a golden badge, a paw print and twinkling sparkles.
// (x, y) = the ground point the pin stands on; r = badge radius. Used on the map, mini-map, HUD and street.
export function drawSpotIcon(ctx, x, y, r = 11, t = 0, { bob = 0, lit = true, pin = true, alpha = 1 } = {}) {
  ctx.save(); ctx.globalAlpha *= alpha; ctx.lineJoin = 'round';
  const cy = pin ? y - r * 1.1 + bob : y;
  if (pin) {
    ctx.fillStyle = 'rgba(59,42,34,0.18)'; ctx.beginPath(); ctx.ellipse(x, y + 1, r * 0.7, r * 0.25, 0, 0, 7); ctx.fill();
    ctx.fillStyle = PAL.terracotta; ctx.beginPath(); ctx.moveTo(x - r * 0.42, cy + r * 0.7); ctx.lineTo(x, y + bob * 0.3); ctx.lineTo(x + r * 0.42, cy + r * 0.7); ctx.closePath(); ctx.fill();
  }
  if (lit) { ctx.fillStyle = 'rgba(255,217,122,0.45)'; ctx.beginPath(); ctx.arc(x, cy, r * (1.45 + Math.sin(t * 5) * 0.08), 0, 7); ctx.fill(); }
  ctx.fillStyle = lit ? PAL.butter : '#fff6ea'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = Math.max(1.5, r * 0.17);
  ctx.beginPath(); ctx.arc(x, cy, r, 0, 7); ctx.fill(); ctx.stroke();
  // paw print
  const k = r / 12; ctx.fillStyle = PAL.terracotta;
  ctx.beginPath(); ctx.ellipse(x, cy + 2.6 * k, 4.4 * k, 3.7 * k, 0, 0, 7); ctx.fill();
  for (const [px, py] of [[-5.2, -2], [-2, -5.6], [2, -5.6], [5.2, -2]]) { ctx.beginPath(); ctx.ellipse(x + px * k, cy + py * k, 1.9 * k, 2.4 * k, 0, 0, 7); ctx.fill(); }
  // twinkles
  const star = (sx, sy, s) => { ctx.beginPath(); ctx.moveTo(sx, sy - s); ctx.quadraticCurveTo(sx, sy, sx + s, sy); ctx.quadraticCurveTo(sx, sy, sx, sy + s); ctx.quadraticCurveTo(sx, sy, sx - s, sy); ctx.quadraticCurveTo(sx, sy, sx, sy - s); ctx.fill(); };
  ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa;
  const tw1 = 0.6 + 0.4 * Math.abs(Math.sin(t * 3.1)), tw2 = 0.6 + 0.4 * Math.abs(Math.sin(t * 2.3 + 1.7));
  ctx.fillStyle = '#fff'; star(x + r * 0.95, cy - r * 0.9, r * 0.5 * tw1);
  ctx.fillStyle = PAL.butter; star(x - r * 1.05, cy - r * 0.35, r * 0.34 * tw2);
  ctx.restore();
}

// Closest node to a map-space point (returns id, dist).
export function nearestNode(x, y) {
  let best = null, bd = 1e9;
  for (const [k, n] of Object.entries(NODES)) { const d = Math.hypot(n.x - x, n.y - y); if (d < bd) { bd = d; best = k; } }
  return { id: best, d: bd };
}

// A "Surprise" loop that is worth walking: tries many random loops and prefers ones that pass landmarks
// and today's unused "?" spots, at a comfortable length. spots: dailySpots(); used: Set of used spot ids.
export function suggestLoop(targetUnits, seed, spots = [], used = new Set()) {
  const r = rng(seed);
  const cands = [];
  for (let i = 0; i < 70; i++) {
    const want = targetUnits * (0.75 + r() * 0.45);
    const route = suggestRoute(want, seed + ':' + i);
    if (route.length <= 3) continue;
    const L = routeUnits(route);
    if (L < targetUnits * 0.55 || L > targetUnits * 1.25) continue;
    const edges = new Set(); let repeats = 0;
    for (let k = 1; k < route.length; k++) { const ek = edgeKey(route[k - 1], route[k]); if (edges.has(ek)) repeats++; edges.add(ek); }
    const places = new Set(route.filter((n, k) => k > 0 && k < route.length - 1 && placeAt[n]).map(n => placeAt[n].id));
    const q = spots.filter(s => !used.has(s.id) && edges.has(edgeKey(s.a, s.b)));
    const visibleQ = q.filter(s => !s.hidden).length;
    const score = places.size * 2 + visibleQ * 3 - repeats * 1.5 + (q.length - visibleQ) * 1 - Math.abs(L - targetUnits) / targetUnits * 3 + r() * 1.5;
    cands.push({ route, score });
  }
  cands.sort((a, b) => b.score - a.score);
  if (!cands.length) return suggestRoute(targetUnits, seed);
  return cands[Math.floor(r() * Math.min(3, cands.length))].route;
}
