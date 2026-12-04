// Small math + colour helpers for the dog renderer (no per-frame allocations in the hot helpers).
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const fract = (x) => x - Math.floor(x);

// Deterministic per-dog hash 0..1 (for blink timing, mud spot layout, etc.)
export function hash01(str, salt = 0) {
  let h = 2166136261 ^ salt;
  const s = String(str);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function parse(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (r, g, b) => '#' + ((1 << 24) | (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)).toString(16).slice(1);
const mixCache = new Map();
// Mix two hex colours (cached: palettes are computed once per coat).
export function mix(a, b, t) {
  const k = a + b + t;
  let v = mixCache.get(k);
  if (v) return v;
  const A = parse(a), B = parse(b);
  v = toHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
  if (mixCache.size > 2000) mixCache.clear();
  mixCache.set(k, v);
  return v;
}
export function lum(hex) { const [r, g, b] = parse(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; }
export function rgba(hex, a) { const [r, g, b] = parse(hex); return `rgba(${r},${g},${b},${a})`; }

// 2-bone IK. Writes the middle joint into out. dir=+1 bends the joint to the left of a->b
// (for a downward leg: backwards), dir=-1 to the right (forwards).
export function ik(ax, ay, bx, by, l1, l2, dir, out) {
  const dx = bx - ax, dy = by - ay;
  const d = Math.hypot(dx, dy) || 1e-3;
  const ux = dx / d, uy = dy / d;
  if (d >= l1 + l2 - 0.01) { const f = l1 / (l1 + l2); out.x = ax + dx * f; out.y = ay + dy * f; return; }
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  out.x = ax + ux * a - uy * h * dir;
  out.y = ay + uy * a + ux * h * dir;
}

// Ellipse sub-path (moveTo first so sub-paths never join). ccw keeps winding consistent in flipped frames.
export function ell(ctx, x, y, rx, ry, rot = 0, ccw = false) {
  ctx.moveTo(x + Math.cos(rot) * rx, y + Math.sin(rot) * rx);
  ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU, ccw);
}

// Scalloped ("fluffy") ellipse sub-path: n outward bumps of relative size amp.
// from/to (radians) restrict the bumps to an arc; the rest is a plain ellipse arc.
export function fluffEll(ctx, x, y, rx, ry, rot, n, amp, ccw = false, from = 0, to = TAU) {
  if (n <= 0 || amp <= 0) { ell(ctx, x, y, rx, ry, rot, ccw); return; }
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const P = (a, m, o) => { const ex = Math.cos(a) * rx * m, ey = Math.sin(a) * ry * m; o[0] = x + ex * cr - ey * sr; o[1] = y + ex * sr + ey * cr; };
  const p = _p, q = _q;
  const sgn = ccw ? -1 : 1;
  P(0, 1, p); ctx.moveTo(p[0], p[1]);
  const steps = Math.max(n, 6);
  for (let i = 0; i < steps; i++) {
    const a0 = sgn * TAU * i / steps, a1 = sgn * TAU * (i + 1) / steps, am = (a0 + a1) / 2;
    const an = ((am % TAU) + TAU) % TAU;
    const inside = from <= to ? (an >= from && an <= to) : (an >= from || an <= to);
    if (inside) { P(am, 1 + amp * 1.9, q); P(a1, 1, p); ctx.quadraticCurveTo(q[0], q[1], p[0], p[1]); }
    else { P(am, 1 / Math.cos(Math.PI / steps), q); P(a1, 1, p); ctx.quadraticCurveTo(q[0], q[1], p[0], p[1]); }
  }
  ctx.closePath();
}
const _p = [0, 0], _q = [0, 0];

// Capsule sub-path between (ax,ay) and (bx,by): radii ra / rb. ccw reverses the winding.
export function capsule(ctx, ax, ay, ra, bx, by, rb, ccw = false) {
  const an = Math.atan2(by - ay, bx - ax), h = Math.PI / 2;
  if (!ccw) {
    ctx.moveTo(bx + Math.cos(an - h) * rb, by + Math.sin(an - h) * rb);
    ctx.arc(bx, by, rb, an - h, an + h);
    ctx.arc(ax, ay, ra, an + h, an + 3 * h);
  } else {
    ctx.moveTo(bx + Math.cos(an + h) * rb, by + Math.sin(an + h) * rb);
    ctx.arc(bx, by, rb, an + h, an - h, true);
    ctx.arc(ax, ay, ra, an - h, an - 3 * h, true);
  }
  ctx.closePath();
}
