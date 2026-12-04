// Touch gesture ("trick sign") recogniser + canonical shapes for hints and glyphs.
// recognizeGesture(points) -> { id, score, reason, ... }   points: [{x, y}] in logical px.
// Ids match data/tricks.js gesture field: swipe-down, swipe-down-long, swipe-up, swipe-up-long,
// circle, loop, zigzag, swipe-down-up, tap-paw. id = null when nothing matched (reason says why).
// Tolerant by design: smoothing + resampling, hysteresis on direction changes, generous angles.
import { PAL } from '../ui.js';

export const LONG_SWIPE = 185; // logical px: swipes at least this tall count as "long"

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function pathLength(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]); return L; }

function smooth(pts) {
  if (pts.length < 3) return pts.slice();
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) out.push({ x: (pts[i - 1].x + 2 * pts[i].x + pts[i + 1].x) / 4, y: (pts[i - 1].y + 2 * pts[i].y + pts[i + 1].y) / 4 });
  out.push(pts[pts.length - 1]);
  return out;
}

export function resample(pts, n) {
  const L = pathLength(pts); if (L === 0) return Array.from({ length: n }, () => ({ ...pts[0] }));
  const step = L / (n - 1); const out = [{ x: pts[0].x, y: pts[0].y }];
  let acc = 0; let prev = { x: pts[0].x, y: pts[0].y };
  for (let i = 1; i < pts.length; i++) {
    let cur = pts[i]; let d = dist(prev, cur);
    while (acc + d >= step && out.length < n) {
      const t = (step - acc) / d;
      const q = { x: prev.x + (cur.x - prev.x) * t, y: prev.y + (cur.y - prev.y) * t };
      out.push(q); prev = q; d = dist(prev, cur); acc = 0;
    }
    acc += d; prev = cur;
  }
  while (out.length < n) out.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y });
  return out;
}

// Split a 1-D sequence into monotonic legs, ignoring wiggles smaller than th.
function legs(vals, th) {
  const out = []; let dir = 0, anchor = vals[0], ext = vals[0];
  for (const v of vals) {
    if (dir === 0) { if (Math.abs(v - anchor) > th) { dir = Math.sign(v - anchor); ext = v; } }
    else if (dir > 0) { if (v > ext) ext = v; else if (ext - v > th) { out.push({ dir: 1, amt: ext - anchor }); anchor = ext; dir = -1; ext = v; } }
    else { if (v < ext) ext = v; else if (v - ext > th) { out.push({ dir: -1, amt: anchor - ext }); anchor = ext; dir = 1; ext = v; } }
  }
  if (dir) out.push({ dir, amt: Math.abs(ext - anchor) });
  return out;
}

const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export function gestureFeatures(raw) {
  const len = pathLength(raw);
  const sm = smooth(smooth(smooth(raw)));
  const slen = pathLength(sm);
  const pts = resample(sm, 48);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const w = x1 - x0, h = y1 - y0, size = Math.max(w, h, 1);
  const s = pts[0], e = pts[pts.length - 1];
  let turn = 0, absTurn = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const a1 = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
    const a2 = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
    const d = wrap(a2 - a1); turn += d; absTurn += Math.abs(d);
  }
  const th = Math.max(16, 0.18 * size);
  return {
    len, w, h, size, pts, turn, absTurn,
    dx: e.x - s.x, dy: e.y - s.y, straight: dist(s, e) / Math.max(1, slen), closure: dist(s, e) / size,
    xLegs: legs(pts.map(p => p.x), th), yLegs: legs(pts.map(p => p.y), th),
    cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, bbox: { x: x0, y: y0, w, h },
  };
}

export function recognizeGesture(raw) {
  if (!raw || !raw.length) return { id: null, reason: 'none' };
  const len = pathLength(raw);
  const last = raw[raw.length - 1];
  if (len < 18) return { id: 'tap-paw', tap: true, x: last.x, y: last.y, score: 1, cx: last.x, cy: last.y };
  const f = gestureFeatures(raw);
  const base = { cx: f.cx, cy: f.cy, len, f };
  if (len < 50) return { ...base, id: null, reason: 'small' };
  const T = Math.abs(f.turn);
  // Round shapes: closed = circle, travelling = loop-the-loop.
  if (T >= 1.45 * Math.PI && f.straight < 0.6) {
    const aspect = Math.min(f.w, f.h) / f.size;
    if (f.closure < 0.55 && aspect > 0.35) return { ...base, id: 'circle', score: Math.min(1, T / (2 * Math.PI)) * (1 - f.closure * 0.5) };
    return { ...base, id: 'loop', score: Math.min(1, T / (2 * Math.PI)) };
  }
  // Zigzag: 3+ strokes back and forth along either axis.
  if ((f.xLegs.length >= 3 && f.w > 50) || (f.yLegs.length >= 3 && f.h > 50 && f.xLegs.length <= 2)) {
    if (f.xLegs.length >= 3 || f.yLegs.length >= 4) return { ...base, id: 'zigzag', score: Math.min(1, Math.max(f.xLegs.length, f.yLegs.length) / 4 + 0.25) };
  }
  // V: down then back up (each leg a decent part of the height).
  if (f.yLegs.length === 2 && f.yLegs[0].dir > 0 && f.yLegs[1].amt > 0.35 * f.yLegs[0].amt && f.h > 45)
    return { ...base, id: 'swipe-down-up', score: 0.8 + 0.2 * Math.min(1, f.yLegs[1].amt / f.yLegs[0].amt) };
  if (f.yLegs.length === 2 && f.yLegs[0].dir < 0 && f.yLegs[1].amt > 0.35 * f.yLegs[0].amt)
    return { ...base, id: null, reason: 'up-down' };
  // Straight-ish swipes (curvy is fine as long as it heads mostly one way).
  const ady = Math.abs(f.dy), adx = Math.abs(f.dx);
  if (f.straight > 0.55 && ady > 1.15 * adx && f.yLegs.length <= 1) {
    const long = ady >= LONG_SWIPE;
    const id = f.dy > 0 ? (long ? 'swipe-down-long' : 'swipe-down') : (long ? 'swipe-up-long' : 'swipe-up');
    return { ...base, id, score: Math.min(1, f.straight * 1.1) * Math.min(1, ady / (adx + ady) * 1.2) };
  }
  if (f.straight > 0.6 && adx > 1.15 * ady) return { ...base, id: null, reason: 'sideways' };
  return { ...base, id: null, reason: 'messy' };
}

// Friendly hint when the player drew `got` (result) but we wanted `want`.
export function gestureHint(got, want) {
  const g = got && got.id;
  if (!got || got.reason === 'small') return 'Draw it a little bigger.';
  if (want === 'swipe-down-long' && g === 'swipe-down') return 'Longer! Swipe all the way from top to bottom.';
  if (want === 'swipe-down' && g === 'swipe-down-long') return 'Shorter! Just a small flick down.';
  if (want === 'swipe-up-long' && g === 'swipe-up') return 'Longer! Swipe from low to high.';
  if (want === 'swipe-up' && g === 'swipe-up-long') return 'Shorter! Just a small flick up.';
  if (want === 'circle' && g === 'loop') return 'Close the circle: finish where you started.';
  if (want === 'loop' && g === 'circle') return 'Keep travelling sideways after the loop.';
  if (want === 'swipe-down-up' && got.reason === 'up-down') return 'Go down first, then back up.';
  if (want === 'tap-paw') return 'Just tap the raised paw.';
  return null;
}

// ---- Canonical shapes (normalised to roughly -1..1) for glyphs and animated hints ----
const SHAPES = {};
SHAPES['swipe-down'] = [[0, -0.45], [0, 0.45]];
SHAPES['swipe-down-long'] = [[0, -1], [0, 1]];
SHAPES['swipe-up'] = [[0, 0.45], [0, -0.45]];
SHAPES['swipe-up-long'] = [[0, 1], [0, -1]];
SHAPES['circle'] = Array.from({ length: 33 }, (_, i) => { const a = -Math.PI / 2 + i / 32 * Math.PI * 2 * 0.97; return [Math.cos(a) * 0.8, Math.sin(a) * 0.8]; });
SHAPES['loop'] = Array.from({ length: 41 }, (_, i) => { const t = -Math.PI + i / 40 * Math.PI * 2; return [(0.3 * t - 0.62 * Math.sin(t)) * 0.95, -0.62 * Math.cos(t) * 1.1]; });
SHAPES['zigzag'] = [[-0.8, -0.7], [0.8, -0.35], [-0.8, 0.05], [0.8, 0.45]];
SHAPES['swipe-down-up'] = [[-0.5, -0.7], [0, 0.7], [0.5, -0.7]];
SHAPES['tap-paw'] = [[0, 0]];
export function gestureShape(id) { return SHAPES[id] || SHAPES['swipe-down']; }

// Point at fraction u (0..1) along a shape polyline.
export function shapeAt(shape, u) {
  if (shape.length < 2) return { x: shape[0][0], y: shape[0][1], ang: 0 };
  const segs = []; let L = 0;
  for (let i = 1; i < shape.length; i++) { const d = Math.hypot(shape[i][0] - shape[i - 1][0], shape[i][1] - shape[i - 1][1]); segs.push(d); L += d; }
  let target = Math.max(0, Math.min(1, u)) * L;
  for (let i = 0; i < segs.length; i++) {
    if (target <= segs[i] || i === segs.length - 1) {
      const t = segs[i] ? Math.min(1, target / segs[i]) : 0; const a = shape[i], b = shape[i + 1];
      return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) };
    }
    target -= segs[i];
  }
  const e = shape[shape.length - 1]; return { x: e[0], y: e[1], ang: 0 };
}

// Small icon of a gesture: path with start dot and arrowhead. s = half-size in px.
export function drawGestureGlyph(ctx, id, x, y, s, { color = PAL.terracotta, width = 4, upto = 1, alpha = 1 } = {}) {
  const shape = gestureShape(id);
  ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(x, y);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width;
  if (id === 'tap-paw') {
    ctx.beginPath(); ctx.arc(0, 0, s * 0.22, 0, 7); ctx.fill();
    ctx.lineWidth = width * 0.7;
    for (const r of [0.5, 0.8]) { ctx.beginPath(); ctx.arc(0, 0, s * r, -0.9, 0.9); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, s * r, Math.PI - 0.9, Math.PI + 0.9); ctx.stroke(); }
    ctx.restore(); return;
  }
  const N = 40; ctx.beginPath();
  for (let i = 0; i <= N; i++) { const p = shapeAt(shape, i / N * upto); i ? ctx.lineTo(p.x * s, p.y * s) : ctx.moveTo(p.x * s, p.y * s); }
  ctx.stroke();
  const st = shapeAt(shape, 0); ctx.beginPath(); ctx.arc(st.x * s, st.y * s, width * 1.1, 0, 7); ctx.fill();
  const en = shapeAt(shape, upto); const a = en.ang, hs = width * 2.4 + s * 0.08;
  ctx.beginPath(); ctx.moveTo(en.x * s + Math.cos(a) * hs * 0.6, en.y * s + Math.sin(a) * hs * 0.6);
  ctx.lineTo(en.x * s + Math.cos(a + 2.5) * hs, en.y * s + Math.sin(a + 2.5) * hs);
  ctx.lineTo(en.x * s + Math.cos(a - 2.5) * hs, en.y * s + Math.sin(a - 2.5) * hs); ctx.closePath(); ctx.fill();
  if (id.endsWith('-long')) { // tick marks so long reads differently from short
    ctx.lineWidth = width * 0.6;
    for (const k of [-0.5, 0, 0.5]) { ctx.beginPath(); ctx.moveTo(-s * 0.22, k * s); ctx.lineTo(-s * 0.08, k * s); ctx.stroke(); }
  }
  ctx.restore();
}
