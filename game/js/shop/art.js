// Procedural item art for the shops, bag and sell counter. Every item gets its own look:
// drawItemArt(ctx, id, x, y, size, { t, locked }) draws the item centred at (x, y) inside a size x size box.
// Also exports decor painters (wallpaper / floor / rug / bed) reused by the room preview.
import { ITEMS } from '../data/items.js';
import { PAL, roundRect } from '../ui.js';
import { DECOR, roomLayout, drawRoomBack, drawBed as roomBed } from '../room.js';
import { W } from '../config.js';

const INK = PAL.cocoa;
function shade(hex, k) { // k<0 darker, k>0 lighter
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = (c) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k);
  return '#' + ((1 << 24) | (f(r) << 16) | (f(g) << 8) | f(b)).toString(16).slice(1);
}
export { shade };

function fs(ctx, fill, lw = 3) { ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke(); }
function ell(ctx, x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); }
function rr(ctx, x, y, w, h, r) { roundRect(ctx, x, y, w, h, r); }
function shine(ctx, x, y, w, h, a = 0.45) { ctx.fillStyle = `rgba(255,255,255,${a})`; rr(ctx, x, y, w, h, Math.min(w, h) / 2); ctx.fill(); }
function star(ctx, x, y, r, c) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const rad = i % 2 ? r * 0.45 : r, a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); }
  ctx.closePath(); ctx.fillStyle = c; ctx.fill();
}
function paw(ctx, x, y, s, c) {
  ctx.fillStyle = c; ell(ctx, x, y + s * 0.25, s * 0.42, s * 0.36); ctx.fill();
  for (const [px, py] of [[-0.48, -0.2], [-0.18, -0.5], [0.18, -0.5], [0.48, -0.2]]) { ell(ctx, x + px * s, y + py * s, s * 0.17, s * 0.21); ctx.fill(); }
}
function bone(ctx, x, y, w, h, c) {
  ctx.beginPath(); rr(ctx, x - w / 2, y - h / 2, w, h, h / 2);
  for (const [bx, by] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) { ctx.moveTo(x + bx * w / 2 + h * 0.55, y + by * h * 0.45); ctx.arc(x + bx * w / 2, y + by * h * 0.45, h * 0.55, 0, 7); }
  fs(ctx, c, 2.5);
}
// pattern fill clipped into the current path
function patternFill(ctx, pattern, c1, c2, x, y, w, h) {
  ctx.save(); ctx.clip();
  ctx.fillStyle = c1; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = c2;
  if (pattern === 'dots') { for (let i = 0; i < w; i += 11) for (let j = 0; j < h; j += 11) { ell(ctx, x + i + ((j / 11) % 2) * 5.5, y + j, 2.4, 2.4); ctx.fill(); } }
  else if (pattern === 'gingham') { ctx.globalAlpha = 0.55; for (let i = 0; i < w; i += 12) ctx.fillRect(x + i, y, 6, h); for (let j = 0; j < h; j += 12) ctx.fillRect(x, y + j, w, 6); }
  else if (pattern === 'stripes') { for (let i = 0; i < h; i += 12) ctx.fillRect(x, y + i, w, 5); }
  else if (pattern === 'stars') { for (let i = 0; i < w; i += 16) for (let j = 0; j < h; j += 16) star(ctx, x + i + ((j / 16) % 2) * 8, y + j, 4, c2); }
  else if (pattern === 'floral') { for (let i = 0; i < w; i += 18) for (let j = 0; j < h; j += 18) { const fx = x + i + ((j / 18) % 2) * 9, fy = y + j; ctx.fillStyle = '#fff'; for (let k = 0; k < 5; k++) { ell(ctx, fx + Math.cos(k * 1.26) * 3.3, fy + Math.sin(k * 1.26) * 3.3, 2.3, 2.3); ctx.fill(); } ctx.fillStyle = PAL.butter; ell(ctx, fx, fy, 1.8, 1.8); ctx.fill(); } }
  ctx.restore();
}

// ---------------- packaged goods ----------------
function bagArt(ctx, it, id) {
  const c1 = it.c1, c2 = it.c2 || PAL.cream;
  ctx.beginPath(); ctx.moveTo(-30, -30); ctx.lineTo(30, -30); ctx.lineTo(34, 40); ctx.quadraticCurveTo(0, 46, -34, 40); ctx.closePath(); fs(ctx, c1);
  ctx.beginPath(); ctx.moveTo(-30, -30); ctx.lineTo(-26, -44); ctx.lineTo(26, -44); ctx.lineTo(30, -30); ctx.closePath(); fs(ctx, shade(c1, -0.15));
  ctx.strokeStyle = shade(c1, -0.35); ctx.lineWidth = 2; for (let i = -22; i <= 22; i += 6) { ctx.beginPath(); ctx.moveTo(i, -43); ctx.lineTo(i, -32); ctx.stroke(); }
  ell(ctx, 0, 6, 22, 20); fs(ctx, c2, 2.5);
  if (id === 'puppy_food') { paw(ctx, 0, 6, 16, PAL.coral); }
  else if (id === 'veggie_bake') { ctx.beginPath(); ctx.moveTo(-4, -8); ctx.lineTo(4, -8); ctx.lineTo(0, 18); ctx.closePath(); fs(ctx, '#f08a3c', 2); ctx.fillStyle = '#5fae5a'; ell(ctx, -4, -11, 4, 6, -0.4); ctx.fill(); ell(ctx, 4, -11, 4, 6, 0.4); ctx.fill(); }
  else { for (const [kx, ky] of [[-8, 0], [6, -4], [0, 10], [10, 10], [-10, 13]]) { ell(ctx, kx, ky, 5, 4, kx * 0.1); fs(ctx, '#b8743d', 1.5); } }
  shine(ctx, -26, -24, 7, 52, 0.3);
}
function canArt(ctx, it, id) {
  const c1 = it.c1, c2 = it.c2 || PAL.cream;
  rr(ctx, -30, -30, 60, 64, 8); fs(ctx, '#cfd6da');
  rr(ctx, -30, -20, 60, 44, 2); fs(ctx, c1);
  ell(ctx, 0, -30, 30, 8); fs(ctx, '#e7ecef'); ell(ctx, 0, -30, 22, 5); ctx.strokeStyle = '#9aa4aa'; ctx.lineWidth = 2; ctx.stroke();
  rr(ctx, -4, -34, 14, 5, 2.5); fs(ctx, '#bfc7cc', 1.5);
  ell(ctx, 0, 2, 17, 14); fs(ctx, c2, 2);
  if (id === 'premium_food') { ctx.beginPath(); ctx.ellipse(-2, 2, 10, 6, 0, 0, 7); ctx.moveTo(8, 2); ctx.lineTo(14, -4); ctx.lineTo(14, 8); ctx.closePath(); fs(ctx, '#f48b6a', 2); }
  else if (id === 'feast_tin') { ell(ctx, 0, 5, 11, 7); fs(ctx, '#b8743d', 2); ctx.fillStyle = '#fff'; ell(ctx, -9, 0, 3, 3); ctx.fill(); ell(ctx, 9, 0, 3, 3); ctx.fill(); }
  else { for (const [px, py] of [[-6, -2], [3, 4], [7, -5], [-3, 7]]) { ell(ctx, px, py, 3.2, 3.2); fs(ctx, '#6cbf5a', 1.2); } }
  ctx.strokeStyle = shade('#cfd6da', -0.25); ctx.lineWidth = 1.5; for (const yy of [26, 30]) { ctx.beginPath(); ctx.moveTo(-29, yy); ctx.lineTo(29, yy); ctx.stroke(); }
  shine(ctx, -25, -16, 6, 36, 0.35);
}
function jarArt(ctx, it) {
  rr(ctx, -28, -26, 56, 66, 14); fs(ctx, 'rgba(220,240,250,0.65)');
  for (const [cx, cy] of [[-12, 24], [10, 22], [-2, 8], [12, 4], [-14, 0]]) { ell(ctx, cx, cy, 11, 10); fs(ctx, it.c1, 2); ctx.fillStyle = '#6b3d22'; for (let k = 0; k < 3; k++) { ell(ctx, cx - 4 + k * 4, cy - 2 + (k % 2) * 4, 1.6, 1.6); ctx.fill(); } }
  rr(ctx, -24, -38, 48, 14, 5); fs(ctx, it.c2);
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; for (let i = -20; i < 22; i += 8) ctx.fillRect(i, -36, 3, 10);
  shine(ctx, -23, -18, 6, 44, 0.5);
}
function pouchArt(ctx, it) {
  ctx.beginPath(); ctx.moveTo(-28, -34); ctx.lineTo(28, -34); ctx.quadraticCurveTo(34, 10, 30, 40); ctx.lineTo(-30, 40); ctx.quadraticCurveTo(-34, 10, -28, -34); fs(ctx, it.c1);
  ctx.fillStyle = shade(it.c1, -0.3); ctx.fillRect(-26, -30, 52, 5);
  rr(ctx, -18, -14, 36, 38, 10); fs(ctx, '#fff6ea', 2);
  for (let i = 0; i < 3; i++) { ctx.save(); ctx.translate(-9 + i * 9, 6); ctx.rotate(-0.3 + i * 0.3); rr(ctx, -3.5, -14, 7, 28, 3); fs(ctx, '#9a4b2a', 1.5); ctx.restore(); }
  star(ctx, 16, -24, 7, it.c2);
}
function biscuitArt(ctx, it) {
  for (let i = 0; i < 3; i++) { ctx.save(); ctx.translate(-6 + i * 6, 14 - i * 16); ctx.rotate(-0.35 + i * 0.25); bone(ctx, 0, 0, 52, 15, shade(it.c1, i * 0.08)); ctx.fillStyle = shade(it.c1, -0.25); for (let k = -1; k <= 1; k++) { ell(ctx, k * 12, 0, 1.8, 1.8); ctx.fill(); } ctx.restore(); }
}
function chewArt(ctx, it) {
  for (let i = 0; i < 3; i++) {
    ctx.save(); ctx.translate(-14 + i * 14, 0); ctx.rotate(0.15 - i * 0.15);
    ctx.beginPath(); ctx.moveTo(-7, -38); ctx.lineTo(7, -38); ctx.lineTo(7, 38); ctx.lineTo(-7, 38); ctx.closePath(); fs(ctx, it.c1, 2.5);
    ctx.strokeStyle = shade(it.c1, -0.3); ctx.lineWidth = 2; for (let y = -32; y < 36; y += 9) { ctx.beginPath(); ctx.moveTo(-7, y); ctx.lineTo(7, y + 6); ctx.stroke(); }
    ctx.restore();
  }
  rr(ctx, -26, -4, 52, 12, 4); fs(ctx, PAL.butter, 2);
}
function pupcakeArt(ctx, it) {
  ctx.beginPath(); ctx.moveTo(-26, 4); ctx.lineTo(26, 4); ctx.lineTo(19, 40); ctx.lineTo(-19, 40); ctx.closePath(); fs(ctx, '#a9d6f0');
  ctx.strokeStyle = '#6aa8cc'; ctx.lineWidth = 2; for (let i = -16; i <= 16; i += 8) { ctx.beginPath(); ctx.moveTo(i * 1.3, 6); ctx.lineTo(i, 38); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(-30, 6); ctx.bezierCurveTo(-36, -18, -14, -18, -12, -24); ctx.bezierCurveTo(-6, -40, 10, -38, 12, -26); ctx.bezierCurveTo(30, -24, 36, -4, 30, 6); ctx.closePath(); fs(ctx, it.c1);
  paw(ctx, 0, -12, 11, '#8a5230');
  for (const [sx, sy, c] of [[-20, -4, PAL.butter], [18, -6, PAL.sky], [6, 0, PAL.mint], [-10, -24, PAL.butter]]) { ctx.fillStyle = c; rr(ctx, sx - 3, sy - 1.5, 6, 3, 1.5); ctx.fill(); }
}
function bowlArt(ctx, it) {
  ctx.beginPath(); ctx.moveTo(-38, -4); ctx.lineTo(38, -4); ctx.lineTo(30, 24); ctx.lineTo(-30, 24); ctx.closePath(); fs(ctx, '#e05d5d');
  ell(ctx, 0, -4, 38, 10); fs(ctx, '#c84848'); ell(ctx, 0, -3, 32, 7); ctx.fillStyle = it.c1; ctx.fill();
  paw(ctx, 0, 10, 8, '#fff');
}
// ---------------- grooming ----------------
function brushArt(ctx, it) {
  ctx.save(); ctx.rotate(-0.5);
  rr(ctx, -6, 6, 12, 40, 6); fs(ctx, shade(it.c1, -0.1));
  rr(ctx, -26, -34, 52, 42, 18); fs(ctx, it.c1);
  ctx.fillStyle = '#fff6ea'; rr(ctx, -20, -28, 40, 30, 12); ctx.fill();
  ctx.fillStyle = INK; for (let i = -14; i <= 14; i += 7) for (let j = -22; j <= -2; j += 7) { ell(ctx, i, j, 1.6, 1.6); ctx.fill(); }
  ctx.restore();
}
function combArt(ctx, it) {
  ctx.save(); ctx.rotate(-0.25);
  ctx.beginPath(); rr(ctx, -40, -18, 80, 14, 6); fs(ctx, it.c1);
  for (let i = -34; i <= 34; i += 8.5) { rr(ctx, i - 2.5, -6, 5, 28, 2.5); fs(ctx, it.c1, 2); }
  shine(ctx, -36, -16, 60, 4, 0.5);
  ctx.restore();
}
function bottleArt(ctx, it, id, t) {
  rr(ctx, -24, -20, 48, 62, 14); fs(ctx, it.c1);
  rr(ctx, -9, -34, 18, 16, 3); fs(ctx, '#fff');
  rr(ctx, -12, -42, 24, 10, 4); fs(ctx, shade(it.c1, -0.25));
  rr(ctx, -17, -4, 34, 30, 8); fs(ctx, it.c2, 2);
  if (id === 'bubble_bath') { ctx.fillStyle = '#9a7fd0'; for (const [lx, ly] of [[-5, 4], [3, 2], [-1, 12], [6, 12]]) { ell(ctx, lx, ly, 3, 5, 0.4); ctx.fill(); } }
  else { ctx.fillStyle = '#c99b4e'; for (const [lx, ly] of [[-6, 8], [0, 4], [6, 8], [0, 14]]) { ell(ctx, lx, ly, 3.5, 2.4); ctx.fill(); } }
  shine(ctx, -19, -14, 6, 44, 0.4);
  for (let i = 0; i < 3; i++) { const p = (t * 0.6 + i / 3) % 1; ctx.globalAlpha = 1 - p; ell(ctx, 22 + i * 5, -36 - p * 22, 4 + i, 4 + i); ctx.strokeStyle = '#8fc9ea'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill(); ctx.globalAlpha = 1; }
}
function towelArt(ctx, it) {
  for (let i = 0; i < 3; i++) {
    const y = 26 - i * 20, c = i === 1 ? PAL.rose : it.c1;
    rr(ctx, -38 + i * 2, y - 10, 76 - i * 4, 20, 9); fs(ctx, c);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-30 + i * 2, y + 4); ctx.lineTo(30 - i * 2, y + 4); ctx.stroke();
  }
  paw(ctx, 18, -14, 7, '#fff');
}
function tinArt(ctx, it) {
  ell(ctx, 0, 14, 36, 14); fs(ctx, shade(it.c1, -0.2)); ctx.fillRect(-36, -2, 72, 16);
  ctx.beginPath(); ctx.moveTo(-36, -2); ctx.lineTo(-36, 14); ctx.moveTo(36, -2); ctx.lineTo(36, 14); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  ell(ctx, 0, -2, 36, 14); fs(ctx, it.c1); ell(ctx, 0, -2, 22, 8); fs(ctx, it.c2, 2);
  paw(ctx, 0, -2, 6, '#5fae5a');
}
function sprayArt(ctx, it) {
  ell(ctx, 0, 16, 26, 26); fs(ctx, it.c1); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ell(ctx, -9, 8, 7, 11, 0.4); ctx.fill();
  rr(ctx, -6, -18, 12, 14, 3); fs(ctx, '#e9e2d8', 2);
  rr(ctx, -10, -30, 22, 12, 4); fs(ctx, '#c9b8a6', 2);
  ctx.beginPath(); ctx.moveTo(-14, -40); ctx.quadraticCurveTo(-28, -36, -22, -26); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  ell(ctx, -22, -24, 6, 6); fs(ctx, '#ef8a6a', 2);
  ctx.fillStyle = 'rgba(244,167,185,0.6)'; for (let i = 0; i < 5; i++) { ell(ctx, 22 + (i % 2) * 6, -30 + i * 5, 2.5, 2.5); ctx.fill(); }
}
// ---------------- toys ----------------
function ballArt(ctx, it) {
  ell(ctx, 0, 0, 34, 34); fs(ctx, it.c1);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(-42, 0, 32, -0.75, 0.75); ctx.stroke(); ctx.beginPath(); ctx.arc(42, 0, 32, Math.PI - 0.75, Math.PI + 0.75); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ell(ctx, -12, -14, 9, 6, -0.6); ctx.fill();
}
function discArt(ctx, it, id, t) {
  ctx.save(); ctx.scale(1, 0.62);
  if (id === 'glow_disc') { ctx.shadowColor = it.c2; ctx.shadowBlur = 16 + Math.sin(t * 4) * 6; }
  ell(ctx, 0, 0, 42, 42); fs(ctx, it.c1); ctx.shadowBlur = 0;
  ell(ctx, 0, 0, 30, 30); ctx.strokeStyle = id === 'glow_disc' ? it.c2 : shade(it.c1, -0.25); ctx.lineWidth = 4; ctx.stroke();
  ell(ctx, 0, 0, 12, 12); ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fill();
  ctx.restore();
  if (id === 'glow_disc') star(ctx, 0, 0, 7, it.c2);
}
function ropeArt(ctx, it) {
  const seg = (x0, y0, x1, y1) => {
    ctx.lineCap = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 15; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.lineWidth = 10; const g = ctx.createLinearGradient(x0, y0, x1, y1); for (let i = 0; i <= 8; i++) { g.addColorStop(i / 8, i % 2 ? it.c1 : it.c2); } ctx.strokeStyle = g; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  };
  seg(-28, 18, 28, -18);
  for (const [kx, ky] of [[-30, 20], [30, -20]]) { ell(ctx, kx, ky, 11, 11); fs(ctx, it.c1); ctx.strokeStyle = it.c2; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(kx - 8, ky - 4); ctx.lineTo(kx + 8, ky + 4); ctx.stroke(); }
  ctx.strokeStyle = it.c2; ctx.lineWidth = 2; for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(s * 38, -s * 22 + i * 3 - 4); ctx.lineTo(s * 46, -s * 24 + i * 5 - 6); ctx.stroke(); }
}
function duckArt(ctx, it) {
  ell(ctx, 4, 14, 32, 22); fs(ctx, it.c1);
  ell(ctx, -12, -14, 18, 17); fs(ctx, it.c1);
  ctx.beginPath(); ctx.moveTo(-28, -14); ctx.quadraticCurveTo(-44, -12, -40, -6); ctx.quadraticCurveTo(-34, -4, -26, -8); fs(ctx, '#f28c3a', 2.5);
  ctx.fillStyle = INK; ell(ctx, -15, -18, 3, 3.5); ctx.fill(); ctx.fillStyle = '#fff'; ell(ctx, -14, -19, 1, 1); ctx.fill();
  ctx.beginPath(); ctx.moveTo(14, 8); ctx.quadraticCurveTo(24, 0, 30, 10); ctx.quadraticCurveTo(22, 18, 14, 8); fs(ctx, shade(it.c1, -0.12), 2);
  ctx.fillStyle = 'rgba(255,255,255,0.4)'; ell(ctx, -6, 6, 8, 5, -0.4); ctx.fill();
}
function ringArt(ctx, it) {
  ell(ctx, 0, 0, 38, 38); ctx.moveTo(18, 0); ctx.arc(0, 0, 18, 0, Math.PI * 2, true); ctx.fillStyle = it.c1; ctx.fill('evenodd'); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = shade(it.c1, -0.2); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; ell(ctx, Math.cos(a) * 28, Math.sin(a) * 28, 3, 3); ctx.fill(); }
}
function plushArt(ctx, it) {
  // body
  ell(ctx, 4, 20, 24, 20); fs(ctx, it.c1);
  ctx.beginPath(); ctx.moveTo(24, 24); ctx.quadraticCurveTo(46, 10, 40, -8); ctx.quadraticCurveTo(30, 14, 18, 14); fs(ctx, it.c1);
  ctx.beginPath(); ctx.moveTo(40, -8); ctx.quadraticCurveTo(38, 0, 34, 6); ctx.lineTo(44, -2); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill();
  // head
  ctx.beginPath(); ctx.moveTo(-30, -24); ctx.lineTo(-22, -44); ctx.lineTo(-12, -28); ctx.lineTo(4, -28); ctx.lineTo(14, -44); ctx.lineTo(20, -22); ctx.quadraticCurveTo(22, 2, -4, 6); ctx.quadraticCurveTo(-30, 2, -30, -24); fs(ctx, it.c1);
  ctx.beginPath(); ctx.moveTo(-22, -8); ctx.quadraticCurveTo(-4, 14, 14, -8); ctx.quadraticCurveTo(-4, 0, -22, -8); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.fillStyle = INK; ell(ctx, -14, -16, 3, 3.5); ctx.fill(); ell(ctx, 6, -16, 3, 3.5); ctx.fill(); ell(ctx, -4, -4, 3.5, 2.5); ctx.fill();
  ctx.fillStyle = 'rgba(239,138,106,0.5)'; ell(ctx, -20, -8, 4, 2.5); ctx.fill(); ell(ctx, 12, -8, 4, 2.5); ctx.fill();
  ctx.strokeStyle = shade(it.c1, -0.3); ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(4, 4); ctx.lineTo(4, 36); ctx.stroke(); ctx.setLineDash([]);
}
function puzzleArt(ctx, it) {
  ell(ctx, 0, 22, 30, 20); fs(ctx, it.c1);
  ell(ctx, 0, -6, 22, 16); fs(ctx, it.c1);
  ell(ctx, 0, -28, 14, 11); fs(ctx, it.c1);
  ell(ctx, 0, -36, 6, 3); ctx.fillStyle = INK; ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ell(ctx, -12, 16, 6, 9, 0.3); ctx.fill(); ell(ctx, -9, -10, 4, 6, 0.3); ctx.fill();
  ctx.save(); ctx.translate(14, 34); ctx.rotate(-0.3); bone(ctx, 0, 0, 22, 7, '#d9a464'); ctx.restore();
}
// ---------------- accessories (shop display) ----------------
export function accessoryArt(ctx, it, t = 0) {
  const c = it.color, c2 = it.color2 || '#fff', pat = it.pattern || 'solid';
  if (it.style === 'collar') {
    ctx.save(); ctx.scale(1, 0.55);
    ell(ctx, 0, 0, 38, 38); ctx.moveTo(30, 0); ctx.arc(0, 0, 30, 0, Math.PI * 2, true); ctx.lineWidth = 3; ctx.strokeStyle = INK;
    if (pat === 'solid') { ctx.fillStyle = c; ctx.fill('evenodd'); } else { ctx.save(); ctx.fillStyle = c; ctx.fill('evenodd'); ctx.restore(); }
    ctx.stroke();
    if (pat === 'stars') for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; star(ctx, Math.cos(a) * 34, Math.sin(a) * 34, 3.5, c2); }
    else { ctx.fillStyle = shade(c, -0.2); for (let i = 0; i < 14; i++) { const a = i * Math.PI / 7; ell(ctx, Math.cos(a) * 34, Math.sin(a) * 34, 1.6, 1.6); ctx.fill(); } }
    ctx.restore();
    rr(ctx, -9, 14, 18, 12, 3); fs(ctx, c2, 2.5); // buckle
    ctx.beginPath(); ctx.moveTo(0, 26); ctx.lineTo(0, 30); ctx.stroke();
    const sw = Math.sin(t * 3) * 0.15;
    ctx.save(); ctx.translate(0, 30); ctx.rotate(sw); ell(ctx, 0, 9, 9, 9); fs(ctx, it.id === 'collar_red' ? '#f2c14e' : c2, 2.5); paw(ctx, 0, 9, 5, shade(c2, -0.45)); ctx.restore();
  } else if (it.style === 'bandana') {
    ctx.beginPath(); ctx.moveTo(-42, -20); ctx.quadraticCurveTo(0, -12, 42, -20); ctx.lineTo(4, 38); ctx.quadraticCurveTo(0, 42, -4, 38); ctx.closePath();
    patternFill(ctx, pat, c, c2, -44, -24, 88, 68);
    ctx.beginPath(); ctx.moveTo(-42, -20); ctx.quadraticCurveTo(0, -12, 42, -20); ctx.lineTo(4, 38); ctx.quadraticCurveTo(0, 42, -4, 38); ctx.closePath(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 40, -20); ctx.quadraticCurveTo(s * 50, -30, s * 46, -36); ctx.quadraticCurveTo(s * 40, -28, s * 36, -22); fs(ctx, c, 2.5); }
  } else if (it.style === 'bow') {
    const tie = it.slot === 'neck';
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(s * 18, -30, s * 46, -26, s * 42, 0); ctx.bezierCurveTo(s * 46, 26, s * 18, 30, 0, 0);
      patternFill(ctx, pat, c, c2, s < 0 ? -48 : 0, -30, 48, 60);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(s * 18, -30, s * 46, -26, s * 42, 0); ctx.bezierCurveTo(s * 46, 26, s * 18, 30, 0, 0); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
      if (!tie) { ctx.beginPath(); ctx.moveTo(s * 4, 6); ctx.lineTo(s * 16, 38); ctx.lineTo(s * 24, 30); ctx.closePath(); fs(ctx, c, 2.5); }
    }
    rr(ctx, -9, -11, 18, 22, 7); fs(ctx, tie ? c2 : shade(c, -0.12), 3);
  } else if (it.style === 'sweater') {
    ctx.beginPath();
    ctx.moveTo(-18, -36); ctx.quadraticCurveTo(0, -26, 18, -36); ctx.lineTo(34, -26); ctx.lineTo(46, 2); ctx.lineTo(32, 10); ctx.lineTo(26, -4); ctx.lineTo(26, 38); ctx.lineTo(-26, 38); ctx.lineTo(-26, -4); ctx.lineTo(-32, 10); ctx.lineTo(-46, 2); ctx.lineTo(-34, -26); ctx.closePath();
    patternFill(ctx, pat === 'solid' ? 'solid' : pat, c, c2, -48, -40, 96, 80);
    ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    if (pat === 'solid') { ctx.strokeStyle = shade(c, -0.18); ctx.lineWidth = 2.5; for (const x of [-12, 0, 12]) { ctx.beginPath(); for (let y = -24; y <= 32; y += 8) { ctx.moveTo(x - 4, y); ctx.lineTo(x, y + 4); ctx.lineTo(x + 4, y); } ctx.stroke(); } }
    rr(ctx, -26, 30, 52, 9, 3); fs(ctx, shade(c, -0.15), 2.5);
    ctx.beginPath(); ctx.moveTo(-18, -36); ctx.quadraticCurveTo(0, -24, 18, -36); ctx.lineWidth = 6; ctx.strokeStyle = shade(c, -0.15); ctx.stroke();
  } else if (it.style === 'hat') hatArt(ctx, it, t);
}
// A little spiral ammonite fossil (cream disc, brown spiral, ribbed edge).
function ammonite(ctx, x, y, r) {
  ell(ctx, x, y, r, r); fs(ctx, '#efe4cc', 2);
  ctx.save(); ctx.translate(x, y);
  ctx.strokeStyle = '#8e7a5a'; ctx.lineWidth = Math.max(1.4, r * 0.16); ctx.beginPath();
  for (let a = 0; a < 12.5; a += 0.25) { const rr2 = r * 0.06 + a * r * 0.068; ctx.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2); }
  ctx.stroke();
  ctx.lineWidth = 1.2; for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) { ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72); ctx.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95); ctx.stroke(); }
  ctx.restore();
}
function hatArt(ctx, it, t) {
  const c = it.color, c2 = it.color2;
  if (it.hat === 'party') {
    ctx.beginPath(); ctx.moveTo(-28, 34); ctx.lineTo(0, -38); ctx.lineTo(28, 34); ctx.quadraticCurveTo(0, 42, -28, 34);
    patternFill(ctx, 'dots', c, c2, -30, -40, 60, 82);
    ctx.beginPath(); ctx.moveTo(-28, 34); ctx.lineTo(0, -38); ctx.lineTo(28, 34); ctx.quadraticCurveTo(0, 42, -28, 34); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + t; ctx.fillStyle = [PAL.coral, PAL.butter, PAL.mint][i % 3]; ell(ctx, Math.cos(a) * 6, -40 + Math.sin(a) * 6, 5, 5); ctx.fill(); }
  } else if (it.hat === 'beanie') {
    ctx.beginPath(); ctx.moveTo(-34, 22); ctx.bezierCurveTo(-36, -34, 36, -34, 34, 22); ctx.closePath();
    patternFill(ctx, 'stripes', c, c2, -36, -30, 72, 54);
    ctx.beginPath(); ctx.moveTo(-34, 22); ctx.bezierCurveTo(-36, -34, 36, -34, 34, 22); ctx.closePath(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    rr(ctx, -38, 16, 76, 18, 8); fs(ctx, shade(c, -0.12));
    ctx.strokeStyle = shade(c, -0.35); ctx.lineWidth = 2; for (let x = -32; x <= 32; x += 7) { ctx.beginPath(); ctx.moveTo(x, 19); ctx.lineTo(x, 31); ctx.stroke(); }
    ell(ctx, 0, -28, 13, 12); fs(ctx, c2); ctx.fillStyle = 'rgba(0,0,0,0.08)'; for (let i = 0; i < 8; i++) { ell(ctx, Math.cos(i) * 7, -28 + Math.sin(i * 1.7) * 6, 2, 2); ctx.fill(); }
  } else if (it.hat === 'straw') {
    ell(ctx, 0, 16, 48, 16); fs(ctx, c);
    ctx.beginPath(); ctx.moveTo(-24, 14); ctx.bezierCurveTo(-26, -30, 26, -30, 24, 14); ctx.closePath(); fs(ctx, shade(c, 0.1));
    ctx.strokeStyle = shade(c, -0.25); ctx.lineWidth = 1.5; for (let i = -40; i <= 40; i += 8) { ctx.beginPath(); ctx.moveTo(i, 8); ctx.lineTo(i * 1.1, 26); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-24, 4); ctx.quadraticCurveTo(0, 12, 24, 4); ctx.lineTo(24, 12); ctx.quadraticCurveTo(0, 20, -24, 12); ctx.closePath(); fs(ctx, c2, 2);
    ell(ctx, 18, 10, 8, 6); fs(ctx, PAL.butter, 2); ell(ctx, 18, 10, 3, 3); ctx.fillStyle = PAL.coral; ctx.fill();
  } else if (it.hat === 'crown') {
    ctx.beginPath(); ctx.moveTo(-34, 26); ctx.lineTo(-38, -22); ctx.lineTo(-18, 0); ctx.lineTo(0, -32); ctx.lineTo(18, 0); ctx.lineTo(38, -22); ctx.lineTo(34, 26); ctx.closePath();
    ctx.shadowColor = '#fff3b0'; ctx.shadowBlur = 10 + Math.sin(t * 3) * 6; fs(ctx, c); ctx.shadowBlur = 0;
    rr(ctx, -36, 18, 72, 12, 5); fs(ctx, c2, 2.5);
    if (it.charm === 'fossil') {
      // Fossil Tiara: a spiral ammonite on every point and a big one on the front
      for (const [gx, gy, gr] of [[-37, -24, 9], [0, -34, 10], [37, -24, 9], [-18, 8, 8], [18, 8, 8]]) ammonite(ctx, gx, gy, gr);
      ammonite(ctx, 0, 6, 14);
    } else {
      for (const [gx, gy, gc] of [[-38, -24, PAL.sky], [0, -34, c2], [38, -24, PAL.mint]]) { ell(ctx, gx, gy, 5, 5); fs(ctx, gc, 2); }
      for (const gx of [-18, 0, 18]) { ell(ctx, gx, 8, 4, 5); fs(ctx, gx ? PAL.sky : c2, 2); }
    }
    shine(ctx, -28, -4, 6, 18, 0.5);
  }
}
// ---------------- decor painters (also used by the room preview) ----------------
export const WALL_COLORS = { cream: '#f6e7cf', mint: '#cfe9d2', sky: '#cfe6f5', rose: '#f8d3dc', stripes: '#fbe3c4', stars: '#3d4a7a' };
export function drawWallpaper(ctx, id, x, y, w, h) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = WALL_COLORS[id] || WALL_COLORS.cream; ctx.fillRect(x, y, w, h);
  if (id === 'stripes') { for (let i = 0; i < w; i += 24) { ctx.fillStyle = '#f4a7b9'; ctx.fillRect(x + i, y, 9, h); ctx.fillStyle = '#fff6ea'; ctx.fillRect(x + i + 13, y, 3, h); } }
  else if (id === 'stars') { for (let i = 0; i < w + 30; i += 30) for (let j = 0; j < h + 30; j += 30) star(ctx, x + i + ((j / 30) % 2) * 15, y + j + 8, 5, '#ffd97a'); ctx.fillStyle = 'rgba(255,255,255,0.5)'; for (let i = 0; i < 40; i++) { ell(ctx, x + (i * 73) % w, y + (i * 41) % h, 1.2, 1.2); ctx.fill(); } }
  else if (id === 'mint') { ctx.fillStyle = 'rgba(255,255,255,0.35)'; for (let i = 0; i < w; i += 28) for (let j = 0; j < h; j += 28) { ell(ctx, x + i + ((j / 28) % 2) * 14, y + j, 4, 2.4, 0.6); ctx.fill(); } }
  else if (id === 'sky') { ctx.fillStyle = 'rgba(255,255,255,0.6)'; for (let i = 0; i < w + 60; i += 70) for (let j = 10; j < h; j += 50) { const cx = x + i + ((j / 50) % 2) * 35; ell(ctx, cx, y + j, 10, 5); ctx.fill(); ell(ctx, cx + 8, y + j - 3, 7, 5); ctx.fill(); } }
  else if (id === 'rose') { ctx.fillStyle = 'rgba(255,255,255,0.5)'; for (let i = 0; i < w; i += 26) for (let j = 0; j < h; j += 26) { const cx = x + i + ((j / 26) % 2) * 13, cy = y + j; ctx.save(); ctx.translate(cx, cy); ctx.scale(0.25, 0.25); ctx.beginPath(); ctx.moveTo(0, 10); ctx.bezierCurveTo(-16, -2, -10, -16, 0, -7); ctx.bezierCurveTo(10, -16, 16, -2, 0, 10); ctx.fill(); ctx.restore(); } }
  else { ctx.fillStyle = 'rgba(200,150,100,0.12)'; for (let i = 0; i < w; i += 22) for (let j = 0; j < h; j += 22) { ell(ctx, x + i + ((j / 22) % 2) * 11, y + j, 2, 2); ctx.fill(); } }
  ctx.restore();
}
export function drawFloor(ctx, id, x, y, w, h) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  if (id === 'tile') { ctx.fillStyle = '#d9825a'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = '#f3d2b5'; ctx.lineWidth = 2.5; const s = 26; for (let i = 0; i <= w; i += s) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i, y + h); ctx.stroke(); } for (let j = 0; j <= h; j += s) { ctx.beginPath(); ctx.moveTo(x, y + j); ctx.lineTo(x + w, y + j); ctx.stroke(); } ctx.fillStyle = 'rgba(255,255,255,0.12)'; for (let i = 0; i < w; i += s * 2) for (let j = 0; j < h; j += s * 2) ctx.fillRect(x + i + 2, y + j + 2, s - 4, s - 4); }
  else if (id === 'carpet') { ctx.fillStyle = '#b9a6d9'; ctx.fillRect(x, y, w, h); ctx.fillStyle = 'rgba(255,255,255,0.15)'; for (let i = 0; i < 400; i++) { ctx.fillRect(x + (i * 37) % w, y + (i * 53) % h, 2, 2); } }
  else if (id === 'checker') { const s = 22; for (let i = 0; i * s < w; i++) for (let j = 0; j * s < h; j++) { ctx.fillStyle = (i + j) % 2 ? '#fff6ea' : '#4a4e69'; ctx.fillRect(x + i * s, y + j * s, s, s); } }
  else { ctx.fillStyle = '#d9a066'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = '#b97c45'; ctx.lineWidth = 2; for (let j = 0; j < h; j += 16) { ctx.beginPath(); ctx.moveTo(x, y + j); ctx.lineTo(x + w, y + j); ctx.stroke(); for (let i = ((j / 16) % 2) * 40; i < w; i += 80) { ctx.beginPath(); ctx.moveTo(x + i, y + j); ctx.lineTo(x + i, y + j + 16); ctx.stroke(); } } ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(x, y, w, h * 0.3); }
  ctx.restore();
}
export function drawRug(ctx, id, cx, cy, w, h) {
  if (!id) return;
  if (id === 'round_red') { ell(ctx, cx, cy, w / 2, h / 2); fs(ctx, '#d9534a'); ell(ctx, cx, cy, w * 0.36, h * 0.36); ctx.strokeStyle = '#ffd97a'; ctx.lineWidth = 3; ctx.stroke(); ell(ctx, cx, cy, w * 0.2, h * 0.2); ctx.strokeStyle = '#f7b98b'; ctx.stroke(); }
  else if (id === 'oval_blue') { for (let i = 0; i < 4; i++) { ell(ctx, cx, cy, w / 2 - i * w * 0.1, h / 2 - i * h * 0.1); i === 0 ? fs(ctx, '#4a7fd8') : (ctx.strokeStyle = i % 2 ? '#a9d6f0' : '#2f5fae', ctx.lineWidth = 3, ctx.stroke()); } }
  else if (id === 'paw') { ctx.save(); ctx.translate(cx, cy); ctx.scale(w / 100, h / 60); paw(ctx, 0, 0, 52, INK); paw(ctx, 0, 0, 47, '#f7b98b'); ctx.restore(); }
}
export function drawBed(ctx, id, cx, cy, s) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s / 100, s / 100);
  if (id === 'cushion') { ell(ctx, 0, 6, 48, 20); fs(ctx, '#a9d6f0'); ell(ctx, 0, 0, 36, 12); fs(ctx, '#e6f4fb', 2); for (let i = -2; i <= 2; i++) { ell(ctx, i * 18, 20, 3, 2); ctx.fillStyle = '#7fb3d2'; ctx.fill(); } }
  else if (id === 'tent') { ell(ctx, 0, 22, 46, 8); ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fill(); ctx.beginPath(); ctx.moveTo(-40, 22); ctx.lineTo(0, -44); ctx.lineTo(40, 22); ctx.closePath(); fs(ctx, '#f3ece2'); ctx.beginPath(); ctx.moveTo(-14, 22); ctx.lineTo(0, -16); ctx.lineTo(14, 22); ctx.closePath(); fs(ctx, '#5a3d31', 2); ctx.strokeStyle = INK; ctx.lineWidth = 3; for (const s2 of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, -44); ctx.lineTo(s2 * 10, -56); ctx.stroke(); } for (let i = 0; i < 5; i++) { ctx.beginPath(); const bx = -28 + i * 14; ctx.moveTo(bx - 5, -4 + Math.abs(bx) * 0.9 - 20); ctx.lineTo(bx + 5, -4 + Math.abs(bx) * 0.9 - 20); ctx.lineTo(bx, 4 + Math.abs(bx) * 0.9 - 20); ctx.closePath(); ctx.fillStyle = [PAL.coral, PAL.butter, PAL.sky, PAL.mint, PAL.rose][i]; ctx.fill(); } }
  else if (id === 'sofa') { rr(ctx, -46, -18, 92, 30, 12); fs(ctx, '#7c4a8a'); rr(ctx, -52, -4, 20, 30, 9); fs(ctx, '#8d5a9c'); rr(ctx, 32, -4, 20, 30, 9); fs(ctx, '#8d5a9c'); rr(ctx, -34, 4, 68, 18, 7); fs(ctx, '#a274b0'); ctx.fillStyle = '#ffd97a'; for (const lx of [-44, 44]) { rr(ctx, lx - 3, 24, 6, 8, 2); ctx.fill(); } for (const bx of [-20, 0, 20]) { ell(ctx, bx, -6, 2, 2); ctx.fillStyle = '#4e2d5a'; ctx.fill(); } }
  else { ell(ctx, 0, 8, 46, 18); fs(ctx, '#c99b5f'); ctx.strokeStyle = '#a77a43'; ctx.lineWidth = 2; for (let i = -40; i <= 40; i += 8) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i * 0.9, 22); ctx.stroke(); } ell(ctx, 0, 0, 38, 10); fs(ctx, '#e57d6a', 2.5); ctx.fillStyle = '#fff'; for (let i = -24; i <= 24; i += 12) { ell(ctx, i, 0, 2, 2); ctx.fill(); } }
  ctx.restore();
}
// ---------------- decor painted by the real home renderer (room.js) ----------------
// Swatches are rendered once per decor id into small offscreen canvases using drawRoomBack, so the
// shop shows exactly what the home will show. Ids the room does not know yet fall back to the
// local painters above.
export const PREVIEW_H = 860;                    // compact room layout used by previews and swatches
const SW_PR = 0.75;                              // swatch pixel ratio (unique key for room.js' cache)
const swatches = new Map();
const hasRoomDecor = (slot, id) => !!(DECOR[slot] && DECOR[slot][id]);
function noon() { const d = new Date(); d.setHours(12, 0, 0, 0); return d.getTime(); }
// Layout with the window, clock and shelf pushed off-canvas so the wall is pure wallpaper.
function bareLayout() {
  const L = roomLayout(PREVIEW_H);
  return { ...L, window: { x: -4000, y: -4000, w: 10, h: 10 }, clock: { x: -4000, y: -4000 }, shelf: { x: -4000, y: -4000, w: 10 } };
}
function paintRoom(decor) {
  if (typeof document === 'undefined') return null;
  const L = bareLayout();
  const c = document.createElement('canvas');
  c.width = Math.round(W * SW_PR); c.height = Math.round(PREVIEW_H * SW_PR);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.setTransform(SW_PR, 0, 0, SW_PR, 0, 0);
  try { drawRoomBack(g, decor, L, { now: noon(), t: 0, pixelRatio: SW_PR }); } catch (e) { return null; }
  return { c, L };
}
// Returns { canvas, sx, sy, sw, sh } (source rect in canvas pixels) or null.
function roomSwatch(slot, id) {
  const key = slot + ':' + id;
  if (swatches.has(key)) return swatches.get(key);
  let out = null;
  const base = { wallpaper: 'cream', floor: 'wood', rug: null, bed: 'basic' };
  if (slot === 'wallpaper') {
    const r = paintRoom({ ...base, wallpaper: id });
    if (r) out = { canvas: r.c, sx: 20 * SW_PR, sy: 12 * SW_PR, sw: 84 * SW_PR, sh: 108 * SW_PR };
  } else if (slot === 'floor') {
    const r = paintRoom({ ...base, floor: id });
    if (r) out = { canvas: r.c, sx: 110 * SW_PR, sy: (r.L.floorTop + 2) * SW_PR, sw: 300 * SW_PR, sh: 154 * SW_PR };
  } else if (slot === 'rug') {
    const a = paintRoom({ ...base, rug: id }), b = paintRoom({ ...base, rug: null });
    if (a && b) {
      const R = a.L.rug, mx = 26, my = 26;
      const sx = Math.max(0, Math.round((R.x - R.rx - mx) * SW_PR)), sy = Math.round((R.y - R.ry - my) * SW_PR);
      const sw = Math.min(a.c.width - sx, Math.round((R.rx * 2 + mx * 2) * SW_PR)), sh = Math.round((R.ry * 2 + my * 2) * SW_PR);
      const ia = a.c.getContext('2d').getImageData(sx, sy, sw, sh), ib = b.c.getContext('2d').getImageData(sx, sy, sw, sh);
      const da = ia.data, db = ib.data;
      for (let i = 0; i < da.length; i += 4) {
        const diff = Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]);
        da[i + 3] = diff < 6 ? 0 : Math.min(255, diff * 12);
      }
      const c = document.createElement('canvas'); c.width = sw; c.height = sh; c.getContext('2d').putImageData(ia, 0, 0);
      out = { canvas: c, sx: 0, sy: 0, sw, sh };
    }
  }
  swatches.set(key, out);
  return out;
}
function blit(ctx, s, x, y, w, h) { ctx.drawImage(s.canvas, s.sx, s.sy, s.sw, s.sh, x, y, w, h); }
// Draws a bed exactly as the home does (back + front), centred at (cx, cy) inside a box ~size wide.
export function drawRoomBedArt(ctx, id, cx, cy, size, t = 0) {
  if (id === 'basket') { const k = size / 200; ctx.save(); ctx.translate(cx, cy); ctx.scale(k, k); drawWickerBasket(ctx, 0, 20, 'back', t); drawWickerBasket(ctx, 0, 20, 'front', t); ctx.restore(); return; }
  if (!hasRoomDecor('bed', id)) { drawBed(ctx, id, cx, cy, size); return; }
  const k = size / 200;                           // room beds are ~184 px wide (156 * 1.18)
  ctx.save(); ctx.translate(cx, cy); ctx.scale(k, k);
  roomBed(ctx, id, 0, 20, 'back', t); roomBed(ctx, id, 0, 20, 'front', t);
  ctx.restore();
}
// Wicker Basket bed, drawn like room.js beds (ground point x,y; ~184 px wide; part 'back' | 'front').
// Low woven sides with an over-under weave, a rolled rim, side handles and a pink gingham blanket
// spilling over the front, so it reads as a cosy basket (not a cage). Offered to room.js as well.
export function drawWickerBasket(ctx, x, y, part, t = 0) {
  const rx = 78, ry = 34, rimY = y - 12, baseY = y + 8, wick = '#d2a463', dark = '#9a6a35', mid = '#b98a4f';
  ctx.save(); ctx.translate(x, y); ctx.scale(1.18, 1.18); ctx.translate(-x, -y);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const weaveRows = (yTop, h, front) => {
    for (let r = 0, yy = yTop; yy < yTop + h; r++, yy += 6) {
      for (let a = (r % 2) * 0.13 + 0.03; a < Math.PI; a += 0.26) {
        const ang = front ? a : Math.PI + a;
        const px = x + Math.cos(ang) * rx * 0.99, py = yy + Math.sin(ang) * ry;
        ctx.fillStyle = 'rgba(255,240,205,0.55)'; ctx.beginPath(); ctx.ellipse(px, py, 7.5 * Math.max(0.35, Math.abs(Math.sin(ang))), 2.3, 0, 0, 7); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(120,80,40,0.45)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(x, yy + 3, rx, ry, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2); ctx.stroke();
    }
  };
  if (part === 'back') {
    ctx.fillStyle = 'rgba(59,42,34,0.2)'; ctx.beginPath(); ctx.ellipse(x, y + 12, rx + 8, ry + 6, 0, 0, 7); ctx.fill();
    // inner back wall (shaded) and basket floor
    ctx.fillStyle = mid; ctx.beginPath(); ctx.ellipse(x, rimY, rx, ry, 0, 0, 7); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.ellipse(x, rimY, rx, ry, 0, 0, 7); ctx.clip(); weaveRows(rimY - ry, 22, false); ctx.restore();
    ctx.fillStyle = 'rgba(90,55,25,0.25)'; ctx.beginPath(); ctx.ellipse(x, rimY + 8, rx * 0.86, ry * 0.7, 0, 0, 7); ctx.fill();
    // blanket: soft pink gingham with a fold
    ctx.save(); ctx.beginPath(); ctx.ellipse(x, rimY + 6, rx * 0.84, ry * 0.66, 0, 0, 7); ctx.clip();
    ctx.fillStyle = '#f6b3c4'; ctx.fillRect(x - rx, rimY - ry, rx * 2, ry * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; for (let i = -6; i <= 6; i++) { ctx.fillRect(x + i * 13 - 3, rimY - ry, 6, ry * 2); } for (let j = -3; j <= 3; j++) ctx.fillRect(x - rx, rimY + 6 + j * 11 - 3, rx * 2, 6);
    ctx.fillStyle = 'rgba(200,90,120,0.18)'; ctx.beginPath(); ctx.ellipse(x - 10, rimY + 12, rx * 0.5, ry * 0.25, -0.15, 0, 7); ctx.fill();
    ctx.restore();
    // back half of the rolled rim
    ctx.strokeStyle = dark; ctx.lineWidth = 9; ctx.beginPath(); ctx.ellipse(x, rimY, rx, ry, 0, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = wick; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(x, rimY - 1, rx, ry, 0, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,205,0.8)'; ctx.lineWidth = 2; ctx.setLineDash([5, 6]); ctx.beginPath(); ctx.ellipse(x, rimY - 1, rx, ry, 0, Math.PI, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  } else {
    // front wall: low woven band between the rim and the base
    ctx.beginPath(); ctx.ellipse(x, rimY, rx, ry, 0, 0, Math.PI); ctx.lineTo(x - rx * 0.95, baseY); ctx.ellipse(x, baseY, rx * 0.95, ry * 0.95, 0, Math.PI, 0, true); ctx.closePath();
    ctx.fillStyle = wick; ctx.fill();
    ctx.save(); ctx.clip(); weaveRows(rimY + 2, 24, true); ctx.fillStyle = 'rgba(90,55,25,0.18)'; ctx.fillRect(x - rx, baseY + ry * 0.6, rx * 2, 20); ctx.restore();
    ctx.strokeStyle = dark; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(x, baseY, rx * 0.95, ry * 0.95, 0, 0.05, Math.PI - 0.05); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - rx, rimY); ctx.lineTo(x - rx * 0.95, baseY); ctx.moveTo(x + rx, rimY); ctx.lineTo(x + rx * 0.95, baseY); ctx.stroke();
    // blanket corner spilling over the front lip
    const sway = Math.sin(t * 1.3) * 1.5;
    ctx.beginPath(); ctx.moveTo(x - 50, rimY + ry * 0.75); ctx.quadraticCurveTo(x - 30, rimY + ry + 2, x - 8, rimY + ry);
    ctx.lineTo(x - 14 + sway, rimY + ry + 20); ctx.quadraticCurveTo(x - 30, rimY + ry + 26, x - 44 + sway, rimY + ry + 16); ctx.closePath();
    ctx.fillStyle = '#f6b3c4'; ctx.fill(); ctx.strokeStyle = '#d97c98'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; for (const [bx, by] of [[-36, 10], [-24, 14], [-28, 22]]) ctx.fillRect(x + bx - 3 + sway * 0.5, rimY + ry + by - 3, 6, 6);
    // front half of the rolled rim, braided
    ctx.strokeStyle = dark; ctx.lineWidth = 10; ctx.beginPath(); ctx.ellipse(x, rimY, rx, ry, 0, 0, Math.PI); ctx.stroke();
    ctx.strokeStyle = wick; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(x, rimY - 1, rx, ry, 0, 0, Math.PI); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,205,0.85)'; ctx.lineWidth = 2.2; ctx.setLineDash([5, 6]); ctx.beginPath(); ctx.ellipse(x, rimY - 1, rx, ry, 0, 0, Math.PI); ctx.stroke(); ctx.setLineDash([]);
    // side handles
    for (const sd of [-1, 1]) { ctx.strokeStyle = dark; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(x + sd * (rx + 2), rimY - 2, 9, 12, 0, sd < 0 ? Math.PI * 0.5 : -Math.PI * 0.5, sd < 0 ? Math.PI * 1.5 : Math.PI * 0.5); ctx.stroke(); ctx.strokeStyle = wick; ctx.lineWidth = 3; ctx.stroke(); }
  }
  ctx.restore();
}
function decorArt(ctx, it, t) {
  const sw = hasRoomDecor(it.slot, it.decor) ? roomSwatch(it.slot, it.decor) : null;
  if (it.slot === 'wallpaper') {
    // a wallpaper roll partly unrolled
    ctx.save(); rr(ctx, -34, -36, 56, 72, 4); ctx.clip();
    if (sw) blit(ctx, sw, -34, -36, 56, 72); else drawWallpaper(ctx, it.decor, -34, -36, 56, 72);
    ctx.restore();
    rr(ctx, -34, -36, 56, 72, 4); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    const base = (DECOR.wallpaper[it.decor] && DECOR.wallpaper[it.decor].base) || WALL_COLORS[it.decor] || '#eee';
    rr(ctx, 18, -40, 22, 80, 11); fs(ctx, base);
    ell(ctx, 29, -30, 8, 6); fs(ctx, shade(base, -0.2), 2);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(22, -20, 4, 54);
  } else if (it.slot === 'floor') {
    ctx.save(); ctx.beginPath(); ctx.moveTo(-26, -30); ctx.lineTo(42, -30); ctx.lineTo(26, 34); ctx.lineTo(-42, 34); ctx.closePath(); ctx.clip();
    if (sw) blit(ctx, sw, -50, -30, 128, 66); else { ctx.transform(1, 0, -0.25, 1, 0, 0); drawFloor(ctx, it.decor, -40, -30, 100, 64); }
    ctx.restore();
    ctx.beginPath(); ctx.moveTo(-26, -30); ctx.lineTo(42, -30); ctx.lineTo(26, 34); ctx.lineTo(-42, 34); ctx.closePath(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-42, 34); ctx.lineTo(-42, 40); ctx.lineTo(26, 40); ctx.lineTo(42, -24); ctx.lineTo(42, -30); ctx.lineTo(26, 34); ctx.closePath(); fs(ctx, 'rgba(90,61,49,0.4)', 2);
  } else if (it.slot === 'rug') {
    if (sw) { const w = 100, h = w * sw.sh / sw.sw; ctx.save(); ctx.translate(0, 6); ctx.scale(1, 1.25); blit(ctx, sw, -w / 2, -h / 2, w, h); ctx.restore(); }
    else drawRug(ctx, it.decor, 0, 4, 88, it.decor === 'paw' ? 70 : 56);
  }
  else if (it.slot === 'bed') drawRoomBedArt(ctx, it.decor, 0, 4, 100, t);
}
// ---------------- found items ----------------
function foundArt(ctx, it, t) {
  switch (it.art) {
    case 'shell': ctx.beginPath(); ctx.moveTo(0, 30); ctx.bezierCurveTo(-46, 10, -36, -34, 0, -34); ctx.bezierCurveTo(36, -34, 46, 10, 0, 30); fs(ctx, '#f8d3dc'); ctx.strokeStyle = '#d98ba0'; ctx.lineWidth = 2.5; for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(0, 28); ctx.lineTo(i * 10, -30 + Math.abs(i) * 4); ctx.stroke(); } rr(ctx, -10, 26, 20, 10, 4); fs(ctx, '#f4b8c8', 2); break;
    case 'oldcoin': ell(ctx, 0, 0, 34, 34); fs(ctx, '#c9a24d'); ell(ctx, 0, 0, 26, 26); ctx.strokeStyle = '#8f6e2b'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#a8842f'; ctx.beginPath(); ctx.moveTo(-8, 12); ctx.quadraticCurveTo(-14, -6, -2, -14); ctx.quadraticCurveTo(10, -16, 10, -4); ctx.quadraticCurveTo(14, 4, 6, 6); ctx.quadraticCurveTo(4, 12, -8, 12); ctx.fill(); ctx.fillStyle = 'rgba(90,70,30,0.25)'; ell(ctx, 14, 14, 8, 5); ctx.fill(); shine(ctx, -24, -14, 6, 20, 0.35); break;
    case 'pinecone': for (let r = 0; r < 6; r++) for (let k = -2; k <= 2; k++) { const w = 8 - Math.abs(r - 2.5) * 1.2; ell(ctx, k * w * 1.4, -26 + r * 11, w, 7); fs(ctx, r % 2 ? '#8a5a35' : '#9c6a40', 2); } rr(ctx, -3, -42, 6, 10, 3); fs(ctx, '#6a4a2a', 2); break;
    case 'acorn': ell(ctx, 0, 10, 22, 26); fs(ctx, '#c98b55'); ctx.beginPath(); ctx.ellipse(0, -10, 28, 14, 0, Math.PI, 0); ctx.lineTo(28, -4); ctx.quadraticCurveTo(0, 2, -28, -4); ctx.closePath(); fs(ctx, '#7a5432'); ctx.fillStyle = '#5e3f24'; for (let i = -20; i <= 20; i += 8) { ell(ctx, i, -10, 2, 2); ctx.fill(); } rr(ctx, -3, -34, 6, 12, 3); fs(ctx, '#5e3f24', 2); ctx.fillStyle = 'rgba(255,255,255,0.3)'; ell(ctx, -8, 12, 5, 10); ctx.fill(); break;
    case 'cap': ctx.beginPath(); for (let i = 0; i < 21; i++) { const a = i / 21 * Math.PI * 2, r = i % 2 ? 30 : 36; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.8); } ctx.closePath(); fs(ctx, '#d84a3a'); ell(ctx, 0, 0, 24, 19); fs(ctx, '#e8665a', 2); star(ctx, 0, 0, 10, '#fff'); break;
    case 'feather': ctx.save(); ctx.rotate(-0.5); ctx.beginPath(); ctx.moveTo(0, -44); ctx.bezierCurveTo(22, -20, 16, 20, 0, 36); ctx.bezierCurveTo(-16, 20, -22, -20, 0, -44); fs(ctx, '#5a9fd8'); ctx.save(); ctx.clip(); ctx.fillStyle = '#1f3e6e'; for (let y = -36; y < 34; y += 9) ctx.fillRect(-20, y, 40, 3); ctx.fillStyle = '#fff'; ctx.fillRect(-20, 20, 40, 16); ctx.restore(); ctx.beginPath(); ctx.moveTo(0, -40); ctx.lineTo(0, 46); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke(); ctx.restore(); break;
    case 'button': ell(ctx, 0, 0, 32, 32); fs(ctx, '#e05d5d'); ell(ctx, 0, 0, 24, 24); ctx.strokeStyle = '#b84040'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = INK; for (const [bx, by] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) { ell(ctx, bx, by, 3.5, 3.5); ctx.fill(); } shine(ctx, -22, -12, 6, 16, 0.4); break;
    case 'rock': ell(ctx, 0, 4, 38, 30, 0.1); fs(ctx, '#a7a29a'); ctx.fillStyle = '#7e786f'; for (let i = 0; i < 14; i++) { ell(ctx, Math.cos(i * 2.3) * 24, 4 + Math.sin(i * 1.7) * 18, 2, 2); ctx.fill(); } ctx.fillStyle = 'rgba(255,255,255,0.35)'; ell(ctx, -14, -10, 10, 6, -0.4); ctx.fill(); break;
    case 'marble': ell(ctx, 0, 0, 30, 30); fs(ctx, 'rgba(190,230,245,0.9)'); ctx.save(); ell(ctx, 0, 0, 30, 30); ctx.clip(); ctx.rotate(t * 0.5); ctx.beginPath(); ctx.moveTo(-30, 6); ctx.bezierCurveTo(-10, -20, 10, 30, 30, -6); ctx.lineWidth = 9; ctx.strokeStyle = '#ef8a6a'; ctx.stroke(); ctx.lineWidth = 4; ctx.strokeStyle = '#ffd97a'; ctx.stroke(); ctx.restore(); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ell(ctx, -10, -12, 7, 5, -0.5); ctx.fill(); break;
    case 'seaglass': ctx.beginPath(); ctx.moveTo(-30, -10); ctx.quadraticCurveTo(-20, -34, 10, -28); ctx.quadraticCurveTo(36, -20, 30, 6); ctx.quadraticCurveTo(26, 30, -4, 28); ctx.quadraticCurveTo(-34, 22, -30, -10); fs(ctx, 'rgba(120,200,150,0.85)'); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ell(ctx, -8, -12, 12, 6, -0.3); ctx.fill(); break;
    case 'key': ell(ctx, -22, 0, 16, 16); ctx.moveTo(-16, 0); ctx.arc(-22, 0, 7, 0, Math.PI * 2, true); ctx.fillStyle = '#d6a93e'; ctx.fill('evenodd'); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke(); rr(ctx, -7, -5, 46, 10, 3); fs(ctx, '#d6a93e'); rr(ctx, 26, 4, 6, 12, 2); fs(ctx, '#d6a93e', 2); rr(ctx, 34, 4, 6, 9, 2); fs(ctx, '#d6a93e', 2); shine(ctx, -4, -4, 30, 3, 0.5); break;
    case 'fossil': ell(ctx, 0, 0, 36, 32); fs(ctx, '#d8ccb4'); ctx.beginPath(); for (let a = 0; a < 14; a += 0.2) { const r = 2 + a * 1.8; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.9); } ctx.lineWidth = 3; ctx.strokeStyle = '#8e7a5a'; ctx.stroke(); break;
    default: ell(ctx, 0, 0, 28, 28); fs(ctx, PAL.peach);
  }
}

// ---------------- rare swaps (Mags' cart) ----------------
function driftwoodArt(ctx) {
  ctx.save(); ctx.rotate(-0.35);
  ctx.beginPath(); ctx.moveTo(-46, -6); ctx.bezierCurveTo(-20, -14, 10, -4, 44, -10); ctx.lineTo(46, 2); ctx.bezierCurveTo(14, 8, -18, 2, -44, 8); ctx.closePath(); fs(ctx, '#cdb89a');
  ctx.beginPath(); ctx.moveTo(8, -6); ctx.quadraticCurveTo(18, -22, 30, -28); ctx.lineTo(33, -22); ctx.quadraticCurveTo(22, -16, 16, -4); fs(ctx, '#cdb89a', 2.5);
  ctx.strokeStyle = '#a08a6c'; ctx.lineWidth = 2; for (const k of [-30, -12, 22]) { ctx.beginPath(); ctx.moveTo(k, -4); ctx.quadraticCurveTo(k + 8, -1, k + 16, -4); ctx.stroke(); }
  ell(ctx, -6, 0, 4, 2.6); ctx.fillStyle = '#9c8466'; ctx.fill();
  shine(ctx, -36, -8, 50, 3, 0.45);
  // a curl of seaweed and a barnacle
  ctx.strokeStyle = '#5fae5a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(36, -6); ctx.quadraticCurveTo(44, 8, 34, 16); ctx.stroke();
  ell(ctx, -30, 4, 4, 3); fs(ctx, '#f3ece2', 1.5);
  ctx.restore();
}
function pinePlushArt(ctx) {
  // squishy cone body made of soft felt scales
  ctx.beginPath(); ctx.moveTo(0, -40); ctx.bezierCurveTo(34, -30, 38, 22, 0, 38); ctx.bezierCurveTo(-38, 22, -34, -30, 0, -40); fs(ctx, '#a0683d');
  ctx.save(); ctx.clip();
  for (let r = 0; r < 7; r++) for (let k = -3; k <= 3; k++) { ctx.beginPath(); ctx.arc(k * 12 + (r % 2) * 6, -34 + r * 11, 8, 0, Math.PI); ctx.fillStyle = r % 2 ? '#8a5a35' : '#b5794a'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(90,61,49,0.6)'; ctx.stroke(); }
  ctx.restore();
  ctx.beginPath(); ctx.moveTo(0, -40); ctx.bezierCurveTo(34, -30, 38, 22, 0, 38); ctx.bezierCurveTo(-38, 22, -34, -30, 0, -40); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  // leaf sprout + face
  ctx.fillStyle = '#6cbf5a'; ell(ctx, -6, -44, 7, 4, -0.5); ctx.fill(); ell(ctx, 6, -44, 7, 4, 0.5); ctx.fill();
  ell(ctx, 0, 6, 17, 13); ctx.fillStyle = '#f3dcc0'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = INK; ell(ctx, -6, 3, 2.5, 3); ctx.fill(); ell(ctx, 6, 3, 2.5, 3); ctx.fill();
  ctx.beginPath(); ctx.arc(0, 8, 4, 0.2, Math.PI - 0.2); ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = 'rgba(239,138,106,0.55)'; ell(ctx, -11, 10, 3.5, 2.2); ctx.fill(); ell(ctx, 11, 10, 3.5, 2.2); ctx.fill();
}
function galaxyBallArt(ctx, t) {
  ell(ctx, 0, 0, 34, 34); const g = ctx.createRadialGradient(-10, -12, 4, 0, 0, 36); g.addColorStop(0, '#7c6bd6'); g.addColorStop(0.6, '#2f3f7a'); g.addColorStop(1, '#1d2350');
  ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  ctx.save(); ell(ctx, 0, 0, 34, 34); ctx.clip(); ctx.rotate(t * 0.4);
  ctx.beginPath(); ctx.moveTo(-36, 10); ctx.bezierCurveTo(-12, -16, 12, 26, 36, -4); ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(244,167,185,0.75)'; ctx.stroke(); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(191,244,255,0.9)'; ctx.stroke();
  for (let i = 0; i < 9; i++) star(ctx, Math.cos(i * 2.4) * 22, Math.sin(i * 1.7) * 22, 2.5 + (i % 3), '#fff6c4');
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.7)'; ell(ctx, -12, -14, 8, 5, -0.5); ctx.fill();
}
// tiny keepsake charm hung on rare accessories (drawn at the item's lower right)
function charmArt(ctx, charm, t = 0) {
  ctx.save(); ctx.translate(30, 26); ctx.rotate(Math.sin(t * 2.4) * 0.12); ctx.scale(0.56, 0.56);
  ctx.strokeStyle = '#d6a93e'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-14, -56); ctx.lineTo(0, -40); ctx.stroke();
  ell(ctx, 0, -40, 6, 6); fs(ctx, '#f2c14e', 3);
  ctx.fillStyle = 'rgba(255,255,255,0.9)'; ell(ctx, 0, 0, 40, 40); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#d6a93e'; ctx.stroke();
  const map = { shell: 'shell', feather: 'feather', acorn: 'acorn', seaglass: 'seaglass', key: 'key', fossil: 'fossil' };
  if (charm === 'moon') { ctx.beginPath(); ctx.arc(0, 0, 28, 0.6, Math.PI * 2 - 0.6); ctx.arc(14, 0, 22, Math.PI * 2 - 0.9, 0.9, true); ctx.closePath(); fs(ctx, '#f6f0c8'); }
  else if (map[charm]) foundArt(ctx, { art: map[charm] }, 0);
  ctx.restore();
}
function rareAura(ctx, t) {
  ctx.save();
  const g = ctx.createRadialGradient(0, 0, 8, 0, 0, 56); g.addColorStop(0, 'rgba(255,233,150,0.55)'); g.addColorStop(1, 'rgba(255,233,150,0)');
  ctx.fillStyle = g; ell(ctx, 0, 0, 56, 56); ctx.fill();
  ctx.rotate(t * 0.5); ctx.fillStyle = 'rgba(255,217,122,0.35)';
  for (let i = 0; i < 8; i++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(5, -52); ctx.lineTo(-5, -52); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}

// ---------------- entry point ----------------
// Greyed-out (locked) and blacked-out (silhouette) items are painted ONCE into a small cached sprite with the
// filter applied a single time, then blitted each frame. Never set ctx.filter in a per-frame draw: on phones every
// shape drawn under a filter costs a full-canvas filter pass (the Sell cart took ~485 ms a frame that way).
const LOCK_FILTERS = { locked: 'grayscale(1) brightness(0.75) contrast(0.8)', silhouette: 'brightness(0)' };
const SPRITE_EXT = 90;                       // half-size of the sprite box, in the art's 100-unit space
const sprites = new Map();
function filteredSprite(id, mode, px) {
  const key = id + '|' + mode + '|' + px;
  let c = sprites.get(key);
  if (c) return c;
  const k = px / (SPRITE_EXT * 2);
  const raw = document.createElement('canvas'); raw.width = raw.height = px;
  const rc = raw.getContext('2d');
  rc.setTransform(k, 0, 0, k, px / 2, px / 2);
  drawArtBody(rc, id, 0, true);
  c = document.createElement('canvas'); c.width = c.height = px;
  const cc = c.getContext('2d');
  cc.filter = LOCK_FILTERS[mode]; cc.drawImage(raw, 0, 0);
  if (sprites.size > 300) sprites.clear();
  sprites.set(key, c);
  return c;
}
// While the shop is open, its 3D host draws the items instead (pictures of the models in shop3d/items3d.js).
let models = null;
export function setItemModels(fn) { models = fn; }
export function drawItemArt(ctx, id, x, y, size, { t = 0, locked = false, silhouette = false, bob = true } = {}) {
  const it = ITEMS[id]; if (!it) return;
  ctx.save();
  ctx.translate(x, y + (bob ? Math.sin(t * 2 + id.length) * size * 0.015 : 0));
  ctx.scale(size / 100, size / 100);
  if (models) { if (it.rare && !locked && !silhouette) rareAura(ctx, t); models(ctx, id, { locked, silhouette, stand: size >= 80 }); ctx.restore(); return; }
  if (locked || silhouette) {
    const m = ctx.getTransform(), dev = Math.hypot(m.a, m.b);   // device pixels per art unit
    const px = Math.min(1024, Math.max(16, Math.ceil(SPRITE_EXT * 2 * dev / 8) * 8));
    ctx.drawImage(filteredSprite(id, silhouette ? 'silhouette' : 'locked', px), -SPRITE_EXT, -SPRITE_EXT, SPRITE_EXT * 2, SPRITE_EXT * 2);
    ctx.restore();
    return;
  }
  drawArtBody(ctx, id, t, false);
  ctx.restore();
}
function drawArtBody(ctx, id, t, locked) {
  const it = ITEMS[id];
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // soft ground shadow
  ctx.fillStyle = 'rgba(59,42,34,0.13)'; ell(ctx, 0, 44, 34, 6); ctx.fill();
  const a = { ...it, id };
  if (it.rare && !locked) rareAura(ctx, t);
  if (it.kind === 'accessory') { accessoryArt(ctx, a, t); if (it.charm && !(it.charm === 'fossil' && it.hat === 'crown')) charmArt(ctx, it.charm, t); }
  else if (it.kind === 'decor') decorArt(ctx, a, t);
  else if (it.kind === 'found') foundArt(ctx, a, t);
  else switch (it.art) {
    case 'bag': bagArt(ctx, a, id); break;
    case 'can': canArt(ctx, a, id); break;
    case 'jar': jarArt(ctx, a); break;
    case 'pouch': pouchArt(ctx, a); break;
    case 'biscuit': biscuitArt(ctx, a); break;
    case 'chew': chewArt(ctx, a); break;
    case 'pupcake': pupcakeArt(ctx, a); break;
    case 'bowl': bowlArt(ctx, a); break;
    case 'brush': brushArt(ctx, a); break;
    case 'comb': combArt(ctx, a); break;
    case 'bottle': bottleArt(ctx, a, id, t); break;
    case 'towel': towelArt(ctx, a); break;
    case 'tin': tinArt(ctx, a); break;
    case 'spray': sprayArt(ctx, a); break;
    case 'ball': ballArt(ctx, a); break;
    case 'disc': discArt(ctx, a, id, t); break;
    case 'rope': ropeArt(ctx, a); break;
    case 'duck': duckArt(ctx, a); break;
    case 'ring': ringArt(ctx, a); break;
    case 'plush': plushArt(ctx, a); break;
    case 'puzzle': puzzleArt(ctx, a); break;
    case 'driftwood': driftwoodArt(ctx); break;
    case 'pineplush': pinePlushArt(ctx); break;
    case 'galaxyball': galaxyBallArt(ctx, t); break;
    default: ell(ctx, 0, 0, 30, 30); fs(ctx, it.c1 || PAL.peach);
  }
}
