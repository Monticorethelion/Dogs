// Touch-gesture recogniser for the Manners Showcase (second opinion when the training piece's recogniser
// can't place a stroke) plus canonical gesture paths used for hint cards.
// Gesture names match data/tricks.js: tap-paw, swipe-down, swipe-down-long, swipe-up, swipe-up-long,
// circle, loop, zigzag, swipe-down-up.
const LONG_SWIPE = 230;

export function recognizeLocal(pts) {
  if (!pts || pts.length < 2) return 'tap-paw';
  let L = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    if (i) L += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
  }
  if (L < 28) return 'tap-paw';
  const r = resample(pts, 40);
  const bw = maxX - minX, bh = maxY - minY, size = Math.max(bw, bh);
  // signed turning
  let turn = 0;
  for (let i = 2; i < r.length; i++) {
    const a1 = Math.atan2(r[i - 1].y - r[i - 2].y, r[i - 1].x - r[i - 2].x), a2 = Math.atan2(r[i].y - r[i - 1].y, r[i].x - r[i - 1].x);
    let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; turn += d;
  }
  const s = pts[0], e = pts[pts.length - 1];
  const dx = e.x - s.x, dy = e.y - s.y;
  if (Math.abs(turn) > Math.PI * 1.5 && size > 50) {
    return Math.hypot(dx, dy) < size * 0.45 ? 'circle' : 'loop';
  }
  // x reversals (zigzag)
  let rev = 0, last = 0;
  for (let i = 1; i < r.length; i++) {
    const ddx = r[i].x - r[i - 1].x; if (Math.abs(ddx) < 2) continue;
    const sg = Math.sign(ddx); if (last && sg !== last) rev++; last = sg;
  }
  if (rev >= 2 && bw > 70) return 'zigzag';
  // down then up (a V)
  if (bh > 60 && maxY - s.y > bh * 0.6 && maxY - e.y > bh * 0.5 && Math.abs(dx) < bh * 1.2) return 'swipe-down-up';
  if (Math.abs(dy) > Math.abs(dx) * 1.2) {
    if (dy > 0) return Math.abs(dy) > LONG_SWIPE ? 'swipe-down-long' : 'swipe-down';
    return Math.abs(dy) > LONG_SWIPE ? 'swipe-up-long' : 'swipe-up';
  }
  return dx > 0 ? 'swipe-right' : 'swipe-left';
}

function resample(pts, n) {
  let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  const step = L / (n - 1); const out = [{ x: pts[0].x, y: pts[0].y }]; let acc = 0;
  const p = pts.map(q => ({ x: q.x, y: q.y }));
  for (let i = 1; i < p.length; i++) {
    const d = Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
    if (acc + d >= step && d > 0) {
      const u = (step - acc) / d, q = { x: p[i - 1].x + u * (p[i].x - p[i - 1].x), y: p[i - 1].y + u * (p[i].y - p[i - 1].y) };
      out.push(q); p.splice(i, 0, q); acc = 0;
    } else acc += d;
  }
  while (out.length < n) out.push({ ...pts[pts.length - 1] });
  return out;
}

// Canonical gesture paths in a unit box roughly -1..1 (y down). Scale by the mat size.
export function gesturePath(name) {
  const P = [];
  const line = (x0, y0, x1, y1, n = 12) => { for (let i = 0; i <= n; i++) P.push({ x: x0 + (x1 - x0) * i / n, y: y0 + (y1 - y0) * i / n }); };
  switch (name) {
    case 'tap-paw': P.push({ x: 0, y: 0 }, { x: 0.01, y: 0.01 }); break;
    case 'swipe-down': line(0, -0.45, 0, 0.45); break;
    case 'swipe-down-long': line(0, -1.05, 0, 1.05, 20); break;
    case 'swipe-up': line(0, 0.45, 0, -0.45); break;
    case 'swipe-up-long': line(0, 1.05, 0, -1.05, 20); break;
    case 'circle': for (let i = 0; i <= 36; i++) { const a = -Math.PI / 2 + i / 36 * Math.PI * 2; P.push({ x: Math.cos(a) * 0.7, y: Math.sin(a) * 0.7 }); } break;
    case 'loop': for (let i = 0; i <= 40; i++) { const u = i / 40, a = Math.PI / 2 - u * Math.PI * 2; P.push({ x: -0.9 + 1.8 * u + Math.cos(a) * 0.45 * 1, y: 0.2 - Math.sin(a) * 0.55 + 0.35 }); } break;
    case 'zigzag': line(-0.8, -0.6, 0.8, -0.2, 8); line(0.8, -0.2, -0.8, 0.2, 8); line(-0.8, 0.2, 0.8, 0.6, 8); break;
    case 'swipe-down-up': line(-0.5, -0.7, 0, 0.7, 10); line(0, 0.7, 0.5, -0.7, 10); break;
    case 'swipe-right': line(-0.6, 0, 0.6, 0); break;
    case 'swipe-left': line(0.6, 0, -0.6, 0); break;
    case 'check': line(-0.6, 0, -0.2, 0.5, 6); line(-0.2, 0.5, 0.7, -0.6, 12); break;
    case 'wave': for (let i = 0; i <= 40; i++) { const u = i / 40; P.push({ x: -0.9 + 1.8 * u, y: Math.sin(u * Math.PI * 4) * 0.35 }); } break;
    default: line(-0.6, 0, 0.6, 0);
  }
  return P;
}

export const GESTURE_LABEL = {
  'tap-paw': 'Tap once', 'swipe-down': 'Short swipe down', 'swipe-down-long': 'Long swipe down', 'swipe-up': 'Short swipe up',
  'swipe-up-long': 'Long swipe up', circle: 'Draw a circle', loop: 'Draw a loop-de-loop', zigzag: 'Draw a zigzag', 'swipe-down-up': 'Draw a V',
  'swipe-right': 'Swipe right', 'swipe-left': 'Swipe left', check: 'Draw a tick', wave: 'Draw a wave',
};
