// Soft, hand-drawn human arms and hands for the big fostering moments (waving, petting, hugging).
// One merged silhouette: every part is outlined first, then filled, so fingers, palm and cuff read as one soft shape.
import { PAL } from '../ui.js';

const INK = PAL.cocoa;
export const SKIN = '#f3c9a6';
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16); const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

// A hand at (x,y) = wrist, fingers pointing along angle `ang`. s = hand length (px).
// o.pose: 'open' (fingers spread, waving), 'stroke' (flat, fingers together), 'cup' (fingers curled round fur).
// o.side: 1 right hand, -1 left hand (thumb side). o.skin, o.wiggle (0..1 finger motion), o.t.
export function drawHand(ctx, x, y, ang, s, o = {}) {
  const side = o.side ?? 1, pose = o.pose || 'open', skin = o.skin || SKIN, lw = Math.max(1.8, s * 0.045), t = o.t || 0;
  const wig = (o.wiggle || 0);
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // local frame: +x = towards fingertips, +y*side = thumb side
  const spread = pose === 'open' ? 0.16 : pose === 'cup' ? 0.05 : 0.07;
  const fingers = [];
  for (let i = 0; i < 4; i++) {
    const k = i - 1.5, len = s * (pose === 'cup' ? 0.36 : 0.46) * [0.86, 1, 0.97, 0.8][i];
    const a = k * spread + Math.sin(t * 9 + i) * 0.05 * wig;
    const bx = s * 0.5, by = -side * k * s * 0.13;
    const bend = pose === 'cup' ? 0.9 : pose === 'stroke' ? 0.12 : 0.05 + Math.sin(t * 7 + i * 1.3) * 0.08 * wig;
    const mx = bx + Math.cos(a) * len * 0.55, my = by + Math.sin(a) * len * 0.55;
    const ex = mx + Math.cos(a + bend * side) * len * 0.5, ey = my + Math.sin(a + bend * side) * len * 0.5;
    fingers.push([bx, by, mx, my, ex, ey, s * 0.17]);
  }
  const thA = side * (pose === 'open' ? 1.0 : pose === 'cup' ? 0.55 : 0.7);
  const thumb = [s * 0.22, side * s * 0.2, s * 0.22 + Math.cos(thA) * s * 0.22, side * s * 0.2 + Math.sin(thA) * s * 0.22,
    s * 0.22 + Math.cos(thA * 0.6) * s * 0.4, side * s * 0.2 + Math.sin(thA * 0.6) * s * 0.4, s * 0.19];
  const parts = [...fingers, thumb];
  const palm = () => { ctx.beginPath(); ctx.ellipse(s * 0.3, 0, s * 0.3, s * 0.27, 0, 0, Math.PI * 2); };
  const seg = f => { ctx.beginPath(); ctx.moveTo(f[0], f[1]); ctx.quadraticCurveTo(f[2], f[3], f[4], f[5]); };
  // outline pass
  ctx.strokeStyle = INK;
  for (const f of parts) { ctx.lineWidth = f[6] + lw * 2; seg(f); ctx.stroke(); }
  ctx.lineWidth = lw * 2; palm(); ctx.stroke();
  // fill pass
  ctx.strokeStyle = skin; ctx.fillStyle = skin;
  for (const f of parts) { ctx.lineWidth = f[6]; seg(f); ctx.stroke(); }
  palm(); ctx.fill();
  // soft shading + knuckle creases + nails
  ctx.fillStyle = 'rgba(200,120,90,0.18)'; ctx.beginPath(); ctx.ellipse(s * 0.3, -side * s * 0.08, s * 0.22, s * 0.12, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(150,80,60,0.35)'; ctx.lineWidth = lw * 0.7;
  for (let i = 0; i < 3; i++) { const f = fingers[i], g = fingers[i + 1]; ctx.beginPath(); ctx.moveTo((f[0] + g[0]) / 2 + s * 0.02, (f[1] + g[1]) / 2); ctx.lineTo((f[2] + g[2]) / 2, (f[3] + g[3]) / 2); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,240,235,0.75)';
  for (const f of fingers) { ctx.beginPath(); ctx.arc(f[4], f[5], f[6] * 0.22, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

// A soft sleeve from shoulder (x0,y0) curving through (cx,cy) to the wrist (x1,y1), tapering w0 -> w1,
// with fabric folds and a knitted cuff, then the hand. o: { color, cuff, hand: {pose, side, size, wiggle}, t }
export function softArm(ctx, x0, y0, cx, cy, x1, y1, w0, w1, o = {}) {
  const col = o.color || '#7fb3d9', N = 18, L = [], R = [];
  const P = u => ({ x: (1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * cx + u * u * x1, y: (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * cy + u * u * y1 });
  const T = u => { const dx = 2 * (1 - u) * (cx - x0) + 2 * u * (x1 - cx), dy = 2 * (1 - u) * (cy - y0) + 2 * u * (y1 - cy), l = Math.hypot(dx, dy) || 1; return { x: dx / l, y: dy / l }; };
  for (let i = 0; i <= N; i++) {
    const u = i / N, p = P(u), d = T(u), w = (w0 + (w1 - w0) * u) / 2 * (1 + Math.sin(u * Math.PI) * 0.06);
    L.push({ x: p.x - d.y * w, y: p.y + d.x * w }); R.push({ x: p.x + d.y * w, y: p.y - d.x * w });
  }
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(L[0].x, L[0].y);
  for (const q of L) ctx.lineTo(q.x, q.y);
  // rounded end at the wrist
  const de = T(1); ctx.quadraticCurveTo(x1 + de.x * w1 * 0.35, y1 + de.y * w1 * 0.35, R[N].x, R[N].y);
  for (let i = N; i >= 0; i--) ctx.lineTo(R[i].x, R[i].y);
  ctx.closePath();
  ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = Math.max(2.5, w1 * 0.07); ctx.stroke();
  // light down one side, folds across the sleeve
  ctx.save(); ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = w0 * 0.18; ctx.beginPath();
  for (let i = 0; i <= N; i++) { const q = L[i], p = P(i / N); const xx = q.x + (p.x - q.x) * 0.45, yy = q.y + (p.y - q.y) * 0.45; i ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy); } ctx.stroke();
  ctx.strokeStyle = shade(col.startsWith('#') ? col : '#7fb3d9', -0.25); ctx.lineWidth = Math.max(1.5, w1 * 0.05);
  for (const u of [0.38, 0.52, 0.66]) { const p = P(u), d = T(u), w = (w0 + (w1 - w0) * u) / 2; ctx.beginPath(); ctx.moveTo(p.x - d.y * w * 0.7, p.y + d.x * w * 0.7); ctx.quadraticCurveTo(p.x + d.x * w * 0.35, p.y + d.y * w * 0.35, p.x + d.y * w * 0.25, p.y - d.x * w * 0.25); ctx.stroke(); }
  ctx.restore();
  // knitted cuff
  const cu = 0.9, pc = P(cu), dc = T(cu), wc = (w0 + (w1 - w0) * cu) / 2 * 1.08;
  ctx.save(); ctx.translate(pc.x, pc.y); ctx.rotate(Math.atan2(dc.y, dc.x));
  ctx.fillStyle = o.cuff || shade(col.startsWith('#') ? col : '#7fb3d9', 0.35); ctx.strokeStyle = INK; ctx.lineWidth = Math.max(2, w1 * 0.06);
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-w1 * 0.12, -wc, w1 * 0.36, wc * 2, w1 * 0.1) : ctx.rect(-w1 * 0.12, -wc, w1 * 0.36, wc * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(90,61,49,0.3)'; ctx.lineWidth = 1.5;
  for (let k = -3; k <= 3; k++) { ctx.beginPath(); ctx.moveTo(-w1 * 0.08, k * wc / 3.6); ctx.lineTo(w1 * 0.2, k * wc / 3.6); ctx.stroke(); }
  ctx.restore();
  ctx.restore();
  if (o.hand !== false) {
    const h = o.hand || {};
    const ang = h.ang ?? Math.atan2(de.y, de.x);
    drawHand(ctx, x1 + de.x * w1 * 0.1, y1 + de.y * w1 * 0.1, ang, h.size || w1 * 1.7, { pose: h.pose, side: h.side, wiggle: h.wiggle, t: o.t, skin: h.skin });
  }
}
