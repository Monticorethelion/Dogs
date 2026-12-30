// Item pictures. drawItemArt(ctx, id, x, y, size, { t, locked }) draws the item centred at (x, y) inside a size x size box.
// The open shop shows pictures of its 3D models; on a walk, small finds are painted here.
import { ITEMS } from '../data/items.js';
import { PAL, roundRect } from '../ui.js';

const INK = PAL.cocoa;
function fs(ctx, fill, lw = 3) { ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke(); }
function ell(ctx, x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); }
function rr(ctx, x, y, w, h, r) { roundRect(ctx, x, y, w, h, r); }
function shine(ctx, x, y, w, h, a = 0.45) { ctx.fillStyle = `rgba(255,255,255,${a})`; rr(ctx, x, y, w, h, Math.min(w, h) / 2); ctx.fill(); }
function star(ctx, x, y, r, c) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const rad = i % 2 ? r * 0.45 : r, a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); }
  ctx.closePath(); ctx.fillStyle = c; ctx.fill();
}

// ---------------- found items ----------------
function foundArt(ctx, art, t) {
  switch (art) {
    case 'acorn': ell(ctx, 0, 10, 22, 26); fs(ctx, '#c98b55'); ctx.beginPath(); ctx.ellipse(0, -10, 28, 14, 0, Math.PI, 0); ctx.lineTo(28, -4); ctx.quadraticCurveTo(0, 2, -28, -4); ctx.closePath(); fs(ctx, '#7a5432'); ctx.fillStyle = '#5e3f24'; for (let i = -20; i <= 20; i += 8) { ell(ctx, i, -10, 2, 2); ctx.fill(); } rr(ctx, -3, -34, 6, 12, 3); fs(ctx, '#5e3f24', 2); ctx.fillStyle = 'rgba(255,255,255,0.3)'; ell(ctx, -8, 12, 5, 10); ctx.fill(); break;
    case 'cap': ctx.beginPath(); for (let i = 0; i < 21; i++) { const a = i / 21 * Math.PI * 2, r = i % 2 ? 30 : 36; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.8); } ctx.closePath(); fs(ctx, '#d84a3a'); ell(ctx, 0, 0, 24, 19); fs(ctx, '#e8665a', 2); star(ctx, 0, 0, 10, '#fff'); break;
    case 'feather': ctx.save(); ctx.rotate(-0.5); ctx.beginPath(); ctx.moveTo(0, -44); ctx.bezierCurveTo(22, -20, 16, 20, 0, 36); ctx.bezierCurveTo(-16, 20, -22, -20, 0, -44); fs(ctx, '#5a9fd8'); ctx.save(); ctx.clip(); ctx.fillStyle = '#1f3e6e'; for (let y = -36; y < 34; y += 9) ctx.fillRect(-20, y, 40, 3); ctx.fillStyle = '#fff'; ctx.fillRect(-20, 20, 40, 16); ctx.restore(); ctx.beginPath(); ctx.moveTo(0, -40); ctx.lineTo(0, 46); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke(); ctx.restore(); break;
    case 'button': ell(ctx, 0, 0, 32, 32); fs(ctx, '#e05d5d'); ell(ctx, 0, 0, 24, 24); ctx.strokeStyle = '#b84040'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = INK; for (const [bx, by] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) { ell(ctx, bx, by, 3.5, 3.5); ctx.fill(); } shine(ctx, -22, -12, 6, 16, 0.4); break;
    case 'rock': ell(ctx, 0, 4, 38, 30, 0.1); fs(ctx, '#a7a29a'); ctx.fillStyle = '#7e786f'; for (let i = 0; i < 14; i++) { ell(ctx, Math.cos(i * 2.3) * 24, 4 + Math.sin(i * 1.7) * 18, 2, 2); ctx.fill(); } ctx.fillStyle = 'rgba(255,255,255,0.35)'; ell(ctx, -14, -10, 10, 6, -0.4); ctx.fill(); break;
    case 'marble': ell(ctx, 0, 0, 30, 30); fs(ctx, 'rgba(190,230,245,0.9)'); ctx.save(); ell(ctx, 0, 0, 30, 30); ctx.clip(); ctx.rotate(t * 0.5); ctx.beginPath(); ctx.moveTo(-30, 6); ctx.bezierCurveTo(-10, -20, 10, 30, 30, -6); ctx.lineWidth = 9; ctx.strokeStyle = '#ef8a6a'; ctx.stroke(); ctx.lineWidth = 4; ctx.strokeStyle = '#ffd97a'; ctx.stroke(); ctx.restore(); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ell(ctx, -10, -12, 7, 5, -0.5); ctx.fill(); break;
    case 'seaglass': ctx.beginPath(); ctx.moveTo(-30, -10); ctx.quadraticCurveTo(-20, -34, 10, -28); ctx.quadraticCurveTo(36, -20, 30, 6); ctx.quadraticCurveTo(26, 30, -4, 28); ctx.quadraticCurveTo(-34, 22, -30, -10); fs(ctx, 'rgba(120,200,150,0.85)'); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ell(ctx, -8, -12, 12, 6, -0.3); ctx.fill(); break;
    case 'key': ell(ctx, -22, 0, 16, 16); ctx.moveTo(-16, 0); ctx.arc(-22, 0, 7, 0, Math.PI * 2, true); ctx.fillStyle = '#d6a93e'; ctx.fill('evenodd'); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke(); rr(ctx, -7, -5, 46, 10, 3); fs(ctx, '#d6a93e'); rr(ctx, 26, 4, 6, 12, 2); fs(ctx, '#d6a93e', 2); rr(ctx, 34, 4, 6, 9, 2); fs(ctx, '#d6a93e', 2); shine(ctx, -4, -4, 30, 3, 0.5); break;
    case 'fossil': ell(ctx, 0, 0, 36, 32); fs(ctx, '#d8ccb4'); ctx.beginPath(); for (let a = 0; a < 14; a += 0.2) { const r = 2 + a * 1.8; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.9); } ctx.lineWidth = 3; ctx.strokeStyle = '#8e7a5a'; ctx.stroke(); break;
  }
}
function rareAura(ctx, t) {
  ctx.save();
  const g = ctx.createRadialGradient(0, 0, 8, 0, 0, 56); g.addColorStop(0, 'rgba(255,233,150,0.55)'); g.addColorStop(1, 'rgba(255,233,150,0)');
  ctx.fillStyle = g; ell(ctx, 0, 0, 56, 56); ctx.fill();
  ctx.rotate(t * 0.5); ctx.fillStyle = 'rgba(255,217,122,0.35)';
  for (let i = 0; i < 8; i++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(5, -52); ctx.lineTo(-5, -52); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}

// While the shop is open, its 3D host draws the items (pictures of the models in shop3d/items3d.js).
let models = null;
export function setItemModels(fn) { models = fn; }
export function drawItemArt(ctx, id, x, y, size, { t = 0, locked = false, silhouette = false, bob = true } = {}) {
  const it = ITEMS[id]; if (!it) return;
  ctx.save();
  ctx.translate(x, y + (bob ? Math.sin(t * 2 + id.length) * size * 0.015 : 0));
  ctx.scale(size / 100, size / 100);
  if (models) { if (it.rare && !locked && !silhouette) rareAura(ctx, t); models(ctx, id, { locked, silhouette, stand: size >= 80 }); }
  else {
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.fillStyle = 'rgba(59,42,34,0.13)'; ell(ctx, 0, 44, 34, 6); ctx.fill(); // soft ground shadow
    foundArt(ctx, it.art, t);
  }
  ctx.restore();
}
