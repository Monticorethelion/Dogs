// Close-up helpers shared by cuddle, brushing and bathing: a big, centred, front-view dog.
//   closeupOpts(dog, L, { pose, now, t, groundY, widthFrac }) -> drawDog opts (view:'front', big scale)
//   coverGrid(dog, o, step) -> [{x,y,v}]  sample points that lie on the dog (for coverage-based progress)
//   drawCoat(ctx, dog, o, paint)  draws the dog, then paint(c) with 'source-atop' so marks follow the coat outline
//   drawBackdrop(ctx, L, kind)  soft focus overlay over the room ('cuddle' | 'brush' | 'bath')
import { W } from '../config.js';
import { drawDog, dogBounds, dogHitTest } from '../dog/render.js';
import { clamp } from '../state.js';
import { PAL } from '../ui.js';
import { HUD_H } from './hud.js';
import { gfx } from '../gfx/gfx.js';

export function closeupOpts(dog, L, { pose = 'sit', now, t = 0, groundY, widthFrac = 0.6, maxH, view = 'front', facing = 1 } = {}) {
  const gy = groundY ?? L.bottom - 26;
  const base = { x: W / 2, y: gy, scale: 1, view, facing, pose, t, now, shadow: false };
  const b = dogBounds(dog, { ...base, pose: 'sit' });
  const availH = maxH ?? (gy - HUD_H - 120);
  const byH = availH * 0.9 / Math.max(1, b.h), byW = W * widthFrac / Math.max(1, b.w);
  base.scale = clamp(Math.min(byH, byW), 1.3, 5);
  let bb = dogBounds(dog, base);
  if (bb.w > W - 40) { base.scale *= (W - 40) / bb.w; bb = dogBounds(dog, base); }
  base.x += W / 2 - (bb.x + bb.w / 2); // poses without a front view fall back to side view: keep centred
  return base;
}

export function coverGrid(dog, o, step = 30, filter = null) {
  const b = dogBounds(dog, o), pts = [];
  for (let y = b.y + step / 2; y < b.y + b.h; y += step) for (let x = b.x + step / 2; x < b.x + b.w; x += step) {
    const r = dogHitTest(dog, o, { x, y });
    if (r && (!filter || filter(r, x, y))) pts.push({ x, y, v: 0, r });
  }
  return pts;
}

let off = null;
// Draw the dog through an offscreen layer so overlays (lather, shine, tangles) stay inside the coat.
export function drawCoat(ctx, dog, o, paint, pr = 2) {
  if (typeof document === 'undefined') { drawDog(ctx, dog, o); return; }
  const b = dogBounds(dog, o), pad = Math.max(40, b.w * 0.35);
  const x0 = Math.floor(b.x - pad), y0 = Math.floor(b.y - pad), w = Math.ceil(b.w + pad * 2), h = Math.ceil(b.h + pad * 2);
  off = off || document.createElement('canvas');
  const cw = Math.ceil(w * pr), ch = Math.ceil(h * pr);
  if (off.width < cw || off.height < ch) { off.width = Math.max(off.width, cw); off.height = Math.max(off.height, ch); }
  const c = off.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, off.width, off.height);
  c.setTransform(pr, 0, 0, pr, -x0 * pr, -y0 * pr);
  c.globalCompositeOperation = 'source-over';
  drawDog(c, dog, o);
  c.globalCompositeOperation = 'source-atop';
  paint(c);
  c.globalCompositeOperation = 'source-over';
  ctx.drawImage(off, 0, 0, cw, ch, x0, y0, w, h);
}

export function drawBackdrop(ctx, L, kind, t = 0) {
  ctx.save();
  if (kind === 'bath') {
    ctx.fillStyle = 'rgba(214,236,246,0.9)'; ctx.fillRect(0, 0, W, L.bottom);
    // tiled wall
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3;
    for (let y = HUD_H + 10; y < L.bottom; y += 46) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    for (let x = 0, r = 0; x <= W; x += 46, r++) { ctx.beginPath(); ctx.moveTo(x, HUD_H); ctx.lineTo(x, L.bottom); ctx.stroke(); }
    ctx.fillStyle = 'rgba(143,208,242,0.25)'; for (let y = HUD_H + 10, r = 0; y < L.bottom; y += 46, r++) for (let x = (r % 2) * 46; x < W; x += 92) ctx.fillRect(x + 2, y + 2, 42, 42);
  } else {
    ctx.fillStyle = 'rgba(251,232,211,0.8)'; ctx.fillRect(0, 0, W, L.bottom);
  }
  const g = ctx.createRadialGradient(W / 2, L.bottom - 220, 40, W / 2, L.bottom - 220, 440);
  g.addColorStop(0, kind === 'bath' ? 'rgba(255,255,255,0.75)' : 'rgba(255,250,235,0.9)'); g.addColorStop(1, 'rgba(255,236,214,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, L.bottom);
  ctx.restore();
}

// A soft cartoon hand (index finger out) used as the petting cursor.
export function drawHand(ctx, x, y, s = 1, rot = -0.35, press = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s * (1 - press * 0.06), s * (1 - press * 0.06));
  ctx.fillStyle = 'rgba(59,42,34,0.18)'; ctx.beginPath(); ctx.ellipse(6, 30, 26, 30, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffd9c2'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
  // palm + curled fingers
  ctx.beginPath(); ctx.moveTo(-14, 10); ctx.quadraticCurveTo(-20, 44, 2, 56); ctx.quadraticCurveTo(24, 58, 26, 30); ctx.quadraticCurveTo(28, 14, 16, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(10 + i * 6, 14 + i * 2, 6, 9, 0.2, 0, 7); ctx.fill(); ctx.stroke(); }
  // index finger (tip at 0,0)
  ctx.beginPath(); ctx.moveTo(-7, 2); ctx.quadraticCurveTo(-8, -4, 0, -5); ctx.quadraticCurveTo(8, -4, 7, 2); ctx.lineTo(6, 22); ctx.lineTo(-8, 22); ctx.closePath(); ctx.fill(); ctx.stroke();
  // thumb
  ctx.beginPath(); ctx.ellipse(-16, 28, 7, 12, -0.6, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.ellipse(-2, 0, 2.5, 3.5, 0, 0, 7); ctx.fill();
  ctx.restore();
}

// The same hand as drawHand, closed around something (rope knot, toy). (x, y) = centre of the grip.
export function drawGrip(ctx, x, y, s = 1, rot = -0.2) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  ctx.fillStyle = 'rgba(59,42,34,0.18)'; ctx.beginPath(); ctx.ellipse(4, 26, 26, 30, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffd9c2'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
  // wrist + palm (same curves as the petting hand)
  ctx.beginPath(); ctx.moveTo(-14, 6); ctx.quadraticCurveTo(-20, 44, 2, 56); ctx.quadraticCurveTo(24, 58, 26, 30); ctx.quadraticCurveTo(28, 10, 16, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
  // four curled fingers wrapped over the front
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(-10 + i * 8.5, 2 + Math.abs(i - 1.5) * 1.5, 6, 9, 0.15, 0, 7); ctx.fill(); ctx.stroke(); }
  // thumb tucked across
  ctx.beginPath(); ctx.ellipse(-12, 18, 7, 12, -1.1, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.ellipse(-12, -2, 2.5, 3.5, 0, 0, 7); ctx.fill();
  ctx.restore();
}

// Petting touch: a warm hand whose fingertip rests right on the contact point on the fur, a soft warm glow and
// pressure ripples under it, and a few fur strands ruffling in the direction of the stroke.
//   drawPetTouch(ctx, pet, finger, t)   pet = home petting controller (pet.point = 3D contact), finger = logical px
const touch = { x: 0, y: 0, vx: 0, vy: 0, ring: 0, rings: [], lt: 0 };
export function drawPetTouch(ctx, pet, finger, t) {
  let x = finger.x, y = finger.y;
  if (pet.point) { const q = gfx.toLogical(pet.point); if (!q.behind && Math.hypot(q.x - x, q.y - y) < 90) { x = q.x; y = q.y; } }
  const dt = Math.min(0.1, Math.max(0.001, t - touch.lt)); touch.lt = t;
  const vx = (x - touch.x) / dt, vy = (y - touch.y) / dt; touch.x = x; touch.y = y;
  touch.vx += (clamp(vx, -900, 900) - touch.vx) * Math.min(1, dt * 10); touch.vy += (clamp(vy, -900, 900) - touch.vy) * Math.min(1, dt * 10);
  const sp = Math.hypot(touch.vx, touch.vy), dir = Math.atan2(touch.vy, touch.vx);
  ctx.save();
  // warm glow (body heat) under the finger
  const r = 46 + Math.sin(t * 5) * 3;
  let g = ctx.createRadialGradient(x, y, 2, x, y, r);
  g.addColorStop(0, 'rgba(255,236,200,0.75)'); g.addColorStop(0.45, 'rgba(255,190,150,0.32)'); g.addColorStop(1, 'rgba(255,170,140,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  // pressure ripples, more of them while stroking
  touch.ring -= dt * (1.2 + Math.min(2, sp / 250));
  if (touch.ring <= 0) { touch.ring = 1; touch.rings.push({ x, y, k: 0 }); }
  for (const rg of touch.rings) {
    rg.k += dt * 1.6;
    ctx.globalAlpha = Math.max(0, 0.55 * (1 - rg.k)); ctx.strokeStyle = '#ffb59a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(rg.x, rg.y, 10 + rg.k * 34, (10 + rg.k * 34) * 0.62, 0, 0, 7); ctx.stroke();
  }
  touch.rings = touch.rings.filter(rg => rg.k < 1);
  ctx.globalAlpha = 1;
  // fur strands combed by the stroke
  if (sp > 30) {
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      const ox = Math.cos(dir + Math.PI / 2) * i * 9, oy = Math.sin(dir + Math.PI / 2) * i * 9, L = 10 + Math.min(14, sp / 60), w = Math.sin(t * 20 + i) * 3;
      ctx.beginPath(); ctx.moveTo(x + ox - Math.cos(dir) * 8, y + oy - Math.sin(dir) * 8);
      ctx.quadraticCurveTo(x + ox - Math.cos(dir) * (8 + L * 0.5) + w, y + oy - Math.sin(dir) * (8 + L * 0.5), x + ox - Math.cos(dir) * (8 + L), y + oy - Math.sin(dir) * (8 + L)); ctx.stroke();
    }
  }
  // the hand: fingertip on the fur, pressing a little, rocking with the stroke
  const press = 0.5 + 0.5 * Math.sin(t * 9);
  const rot = -0.42 + clamp(touch.vx / 900, -0.3, 0.3) + Math.sin(t * 9) * 0.05;
  ctx.globalAlpha = 0.96;
  drawHand(ctx, x, y + 2, 1.3, rot, press);
  // fingertip contact highlight
  ctx.globalAlpha = 0.85; g = ctx.createRadialGradient(x, y, 0, x, y, 12);
  g.addColorStop(0, 'rgba(255,214,190,0.9)'); g.addColorStop(1, 'rgba(255,214,190,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 12, 0, 7); ctx.fill();
  ctx.restore();
}

// Soft warm edges while you are up close with a dog: the room melts away and the dog is all that matters.
export function drawSoftVignette(ctx, y0, y1, k = 1) {
  const cx = W / 2, cy = (y0 + y1) / 2, R = Math.hypot(W / 2, (y1 - y0) / 2);
  const g = ctx.createRadialGradient(cx, cy, R * 0.5, cx, cy, R * 1.02);
  g.addColorStop(0, 'rgba(255,226,196,0)'); g.addColorStop(0.7, `rgba(255,222,190,${0.22 * k})`); g.addColorStop(1, `rgba(250,206,170,${0.5 * k})`);
  ctx.save(); ctx.fillStyle = g; ctx.fillRect(0, y0 - 40, W, y1 - y0 + 40); ctx.restore();
}
