// Touch gesture ("trick sign") recogniser + canonical shapes for hints and glyphs.
// recognizeGesture(points) -> { id, score, reason, ... }   points: [{x, y}] in logical px.
// Ids match data/tricks.js gesture field: swipe-down, swipe-down-long, swipe-up, swipe-up-long,
// circle, loop, zigzag, swipe-down-up, tap-paw, swipe-right, swipe-left (check and wave are glyph-only ideas). id = null when nothing matched (reason says why).
// Tolerant by design: smoothing + resampling, hysteresis on direction changes, generous angles.
//
// Personal signs (each dog learns the player's own shapes): see the "Personal signs" section below.
//   makeSign(points) -> JSON-safe template stored at dog.signs[trickId]
//   recognizeForDog(dog, points) -> like recognizeGesture, plus { trick, custom, dist }; id is the trick's
//     catalogue gesture id (data/tricks.js) so callers that compare gesture ids keep working.
//   recognizeGesture(points, dog) -> same as recognizeForDog when a dog is given.
import { PAL } from '../ui.js';
import { TRICKS, TRICK_IDS } from '../data/tricks.js';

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

// Even spacing before smoothing: sparse fast strokes (few touch samples) and dense slow ones look the same.
function densify(raw, len) { return resample(raw, Math.max(16, Math.min(96, Math.round(len / 6)))); }

export function gestureFeatures(raw) {
  const len = pathLength(raw);
  const sm = smooth(smooth(smooth(densify(raw, len))));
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
    comesBack: comesBack(pts, size),
  };
}
// How close the stroke's end returns to its beginning (min over the first third), as a fraction of size.
// A circle with a bit of overdraw still "comes back"; a travelling loop-the-loop does not.
function comesBack(pts, size) {
  const n = pts.length, e = pts[n - 1]; let best = Infinity;
  for (let i = 0; i < Math.ceil(n / 3); i++) best = Math.min(best, dist(pts[i], e));
  // also: does the tail pass back over the start point?
  for (let i = Math.floor(n * 0.66); i < n; i++) best = Math.min(best, dist(pts[i], pts[0]));
  return best / size;
}

export function recognizeGesture(raw, dog) {
  if (dog && typeof dog === 'object') return recognizeForDog(dog, raw);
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
    const back = Math.min(f.closure, f.comesBack);
    if (back < 0.4 && aspect > 0.4) return { ...base, id: 'circle', score: Math.min(1, T / (2 * Math.PI), 2.6 * Math.PI / T) * (1 - back * 0.6) * (0.7 + 0.3 * aspect) };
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
  if (f.straight > 0.6 && adx > 1.15 * ady && f.xLegs.length <= 1)
    return { ...base, id: f.dx > 0 ? 'swipe-right' : 'swipe-left', score: Math.min(1, f.straight * 1.1) * Math.min(1, adx / (adx + ady) * 1.2) };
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
SHAPES['swipe-right'] = [[-0.45, 0], [0.45, 0]];
SHAPES['swipe-left'] = [[0.45, 0], [-0.45, 0]];
SHAPES['check'] = [[-0.7, -0.05], [-0.25, 0.55], [0.75, -0.7]];
SHAPES['wave'] = Array.from({ length: 33 }, (_, i) => { const u = i / 32; return [-0.85 + 1.7 * u, -Math.sin(u * Math.PI * 3) * 0.35]; });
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
export function drawGestureGlyph(ctx, id, x, y, s, opts = {}) {
  drawShapeGlyph(ctx, gestureShape(id), x, y, s, opts, id === 'tap-paw', id.endsWith('-long'));
}
function drawShapeGlyph(ctx, shape, x, y, s, { color = PAL.terracotta, width = 4, upto = 1, alpha = 1 } = {}, isTap = false, long = false) {
  ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(x, y);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width;
  if (isTap) {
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
  if (long) { // tick marks so long reads differently from short
    ctx.lineWidth = width * 0.6;
    for (const k of [-0.5, 0, 0.5]) { ctx.beginPath(); ctx.moveTo(-s * 0.22, k * s); ctx.lineTo(-s * 0.08, k * s); ctx.stroke(); }
  }
  ctx.restore();
}

// ---------------- Personal signs ----------------
// A sign is { pts: [[x,y]...] (centred, largest side = 1), len: stroke length px, closed } or { tap: true }.
// Matching is a template matcher in the spirit of the $1 recogniser, but orientation- and direction-aware
// (an up-swipe is not a down-swipe), with uniform scaling (a line stays a line), a mild size term, and
// start-point / direction tolerance for closed shapes (circles can start anywhere).
const SIGN_N = 32;
export const SIGN_MATCH = 0.2;   // mean normalised point distance that still counts as "that sign"
export const SIGN_CLASH = 0.25;  // two signs closer than this are too alike to tell apart
const clamp01 = v => Math.max(0, Math.min(1, v));
const r3 = v => Math.round(v * 1000) / 1000;

export function isTapStroke(raw) { return !raw || raw.length < 2 || pathLength(raw) < 18; }

function normalise(pts) {
  let cx = 0, cy = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { cx += p.x; cy += p.y; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  cx /= pts.length; cy /= pts.length; const sc = Math.max(x1 - x0, y1 - y0, 1e-6);
  return pts.map(p => ({ x: (p.x - cx) / sc, y: (p.y - cy) / sc }));
}
function signPts(raw, n = SIGN_N) { const len = pathLength(raw); return normalise(resample(trimOverdraw(smooth(densify(raw, len))), n)); }
// A closed shape drawn past its start (circle with overdraw): cut it where it comes back to the start.
function trimOverdraw(pts) {
  const n = pts.length; if (n < 12) return pts;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const size = Math.max(x1 - x0, y1 - y0, 1); let bi = -1, bd = Infinity;
  for (let i = Math.floor(n * 0.55); i < n; i++) { const d = dist(pts[i], pts[0]); if (d < bd) { bd = d; bi = i; } }
  return bd < 0.2 * size && bi < n - 2 ? pts.slice(0, bi + 1) : pts;
}
function isClosed(pts) { const L = pathLength(pts); return L > 0 && comesBack(resample(pts, 32), 1) < 0.28 && L > 2.2; }

export function makeSign(raw) {
  if (isTapStroke(raw)) return { tap: true };
  const pts = signPts(raw);
  return { pts: pts.map(p => [r3(p.x), r3(p.y)]), len: Math.round(pathLength(raw)), closed: isClosed(pts) };
}
const asPts = sign => sign._p || Object.defineProperty(sign, '_p', { value: sign.pts.map(([x, y]) => ({ x, y })), enumerable: false })._p;

function meanDist(a, b, shift = 0, rev = false) {
  const n = a.length; let s = 0;
  for (let i = 0; i < n; i++) { let j = rev ? n - 1 - i : i; j = (j + shift) % n; s += dist(a[i], b[j]); }
  return s / n;
}
function tdist(a, b, closed, lenA, lenB) {
  let d = meanDist(a, b);
  if (closed) for (let sh = 0; sh < a.length; sh += 2) { d = Math.min(d, meanDist(a, b, sh), meanDist(a, b, sh, true)); }
  if (lenA && lenB) d += Math.min(0.12, 0.06 * Math.abs(Math.log(lenA / lenB)));
  return d;
}
// Distance between a stored sign and a drawn stroke (0 = identical; Infinity = tap vs stroke).
export function signDistance(sign, raw) {
  if (!sign) return Infinity;
  const tap = isTapStroke(raw);
  if (sign.tap || tap) return sign.tap && tap ? 0 : Infinity;
  const q = signPts(raw);
  return tdist(asPts(sign), q, sign.closed && isClosed(q), sign.len, pathLength(raw));
}
export function signsDistance(a, b) {
  if (!a || !b) return Infinity;
  if (a.tap || b.tap) return a.tap && b.tap ? 0 : Infinity;
  return tdist(asPts(a), asPts(b), a.closed && b.closed, a.len, b.len);
}

// Template for a catalogue gesture (for dogs that learnt a trick before personal signs existed).
const DEF_SIZE = { 'swipe-down': 90, 'swipe-up': 90, 'swipe-down-long': 230, 'swipe-up-long': 230, 'swipe-right': 90, 'swipe-left': 90 };
const defCache = {};
export function defaultSign(gestureId) {
  if (defCache[gestureId]) return defCache[gestureId];
  if (gestureId === 'tap-paw') return (defCache[gestureId] = { tap: true });
  const k = (DEF_SIZE[gestureId] || 220) / 2;
  const raw = resample(gestureShape(gestureId).map(([x, y]) => ({ x: x * k, y: y * k })), 64);
  return (defCache[gestureId] = makeSign(raw));
}
export function signFor(dog, trickId) { return dog?.signs?.[trickId] || (TRICKS[trickId] ? defaultSign(TRICKS[trickId].gesture) : null); }
export function hasOwnSign(dog, trickId) { return !!dog?.signs?.[trickId]; }

// Which of the dog's tricks a stroke asks for. Tricks with a personal sign use the template matcher;
// older tricks without one fall back to the catalogue recogniser.
export function recognizeForDog(dog, raw) {
  const base = recognizeGesture(raw);
  if (!dog) return base;
  let best = null, second = Infinity;
  for (const id of TRICK_IDS) {
    const own = dog.signs?.[id], m = dog.tricks?.[id] || 0;
    let d = Infinity;
    if (own) d = signDistance(own, raw);
    else if (m > 0 && base.id && base.id === TRICKS[id].gesture) // catalogue sign: recognised; neatness from the template
      d = Math.min(SIGN_MATCH * 0.95, 0.4 * SIGN_MATCH * (1 - clamp01(base.score ?? 0.8)) + 0.7 * (base.tap ? 0 : signDistance(defaultSign(base.id), raw)));
    if (!best || d < best.d) { if (best) second = Math.min(second, best.d); best = { trick: id, d }; } else second = Math.min(second, d);
  }
  if (!best || !(best.d <= SIGN_MATCH)) {
    const near = best && best.d < SIGN_MATCH * 1.7 ? best.trick : null;
    return { ...base, id: null, trick: null, reason: base.reason || 'unknown', near };
  }
  // cleanliness: how close to the template, a little less when another sign is nearly as close
  const margin = clamp01((second - best.d) / SIGN_MATCH);
  const score = clamp01(1 - best.d / SIGN_MATCH * 0.85) * (0.85 + 0.15 * margin);
  return { ...base, id: TRICKS[best.trick].gesture, trick: best.trick, custom: !!dog.signs?.[best.trick], dist: best.d, score };
}

// Before saving a new sign for trickId: another trick whose sign looks the same, or null.
export function signClash(dog, trickId, raw) {
  const cand = makeSign(raw); const base = recognizeGesture(raw);
  let worst = null;
  for (const id of TRICK_IDS) {
    if (id === trickId) continue;
    const own = dog.signs?.[id];
    let d = Infinity;
    if (own) d = signsDistance(own, cand);
    else if ((dog.tricks?.[id] || 0) > 0) d = base.id === TRICKS[id].gesture ? 0 : signsDistance(defaultSign(TRICKS[id].gesture), cand) + 0.04;
    if (d < SIGN_CLASH && (!worst || d < worst.d)) worst = { trick: id, d };
  }
  return worst && worst.trick;
}

// While a stroke is still being drawn: does it look like the start of `sign`? -> { frac, d }
export function signProgress(sign, partial) {
  if (!sign || sign.tap || !partial || partial.length < 3) return { frac: 0, d: Infinity };
  const L = pathLength(partial), frac = L / Math.max(1, sign.len);
  if (L < 40) return { frac, d: Infinity };
  const t = asPts(sign), k = Math.max(4, Math.min(t.length, Math.round(Math.min(1, frac) * (t.length - 1)) + 1));
  const pre = normalise(resample(t.slice(0, k), 16)), q = normalise(resample(smooth(densify(partial, L)), 16));
  return { frac, d: meanDist(pre, q) };
}

// Normalised polyline for drawing a sign as a glyph (fits -1..1).
const shapeCache = new WeakMap();
export function signShape(sign) {
  if (!sign || sign.tap) return [[0, 0]];
  let sh = shapeCache.get(sign); if (sh) return sh;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of sign.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, k = 1.8 / Math.max(x1 - x0, y1 - y0, 1e-6);
  sh = sign.pts.map(([x, y]) => [(x - cx) * k, (y - cy) * k]); shapeCache.set(sign, sh); return sh;
}
export function drawSignGlyph(ctx, sign, x, y, s, opts = {}) {
  if (!sign) return;
  drawShapeGlyph(ctx, signShape(sign), x, y, s, opts, !!sign.tap, false);
}
