// Shared drawing helpers for fostering: dog fitting, photo scenes, polaroids, rings, chips, particles, grew-up card.
import { ui, PAL, font, text, roundRect, icon, wrapText } from '../ui.js';
import { drawDog, dogBounds, dogAnchors } from '../dog/render.js';
import { stageOf } from '../state.js';
import { STAGES, MS_PER_DOG_MONTH } from '../config.js';
import { drawHome, drawPerson, drawPet } from './people.js';

// Scale so a dog (at time `now`) fits a box of w x h. Pass a reference dog/now to share scale between two drawings.
export function fitScale(dog, now, w, h, pose = 'stand', o = {}) {
  const b = dogBounds(dog, { x: 0, y: 0, scale: 1, now, pose, facing: o.facing ?? 1, view: o.view || 'side', t: 0, blend: false });
  return Math.min(w / Math.max(1, b.w), h / Math.max(1, b.h));
}
// Where to put a dog so its whole bounding box is centred in (x,y,w,h), feet on the box bottom.
// Returns { x, y, scale } for drawDog. o: { pose, facing, view, scale (fixed), fill (0..1 margin), footPad }.
export function fitPlace(dog, now, x, y, w, h, o = {}) {
  const pose = o.pose || 'sit', facing = o.facing ?? 1, view = o.view || 'side';
  const b = dogBounds(dog, { x: 0, y: 0, scale: 1, now, pose, facing, view, t: 0, blend: false });
  const sc = o.scale ?? Math.min(w / Math.max(1, b.w), h / Math.max(1, b.h)) * (o.fill ?? 0.92);
  return { x: x + w / 2 - (b.x + b.w / 2) * sc, y: y + h - (b.y + b.h) * sc - (o.footPad ?? 2), scale: sc };
}
// Draw a whole dog fitted and centred in a box (feet at the box bottom).
export function drawDogFit(ctx, dog, x, y, w, h, o = {}) {
  const now = o.now;
  const pl = fitPlace(dog, now, x, y, w, h, o);
  drawDogG(ctx, dog, { x: pl.x, y: pl.y, scale: pl.scale, now, facing: o.facing ?? 1, pose: o.pose || 'sit', t: o.t || 0,
    expression: o.expression || 'happy', tailWag: o.tailWag ?? 0.6, view: o.view || 'side', lookAt: o.lookAt || null, dirty: o.dirty || 0,
    key: o.key, blend: o.blend, accessory: o.accessory });
  return pl.scale;
}

// ---------- special-needs gear: visible on every drawing of the dog ----------
// drawDogG = drawDog + the dog's gear (glasses, cone, wheel cart, eye patch). Same opts as drawDog.
const FRONT_POSES = new Set(['stand', 'sit', 'lie', 'sleep', 'beg', 'shake']);
export function drawDogG(ctx, dog, o) {
  const cart = dog.need === 'cart';
  if (cart) drawNeedGear(ctx, dog, o, 'back');
  drawDog(ctx, dog, o);
  if (dog.need) drawNeedGear(ctx, dog, o, 'front');
}
export function drawNeedGear(ctx, dog, o, layer = 'front') {
  const need = dog.need;
  if (!need || !['glasses', 'cone', 'cart', 'patch'].includes(need)) return;
  const pose = o.pose || 'stand';
  if (pose === 'sleep' && need !== 'cart' && need !== 'cone') return;
  const front = o.view === 'front' && FRONT_POSES.has(pose);
  const a = dogAnchors(dog, o), F = o.facing ?? 1;
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (front) {
    const R = Math.max(4, (a.mouth.y - a.head.y) / 1.15), hy = a.head.y + 0.6 * R, cx = a.head.x;
    const lw = Math.max(1.5, R * 0.07);
    if (need === 'glasses' && layer === 'front') {
      ctx.strokeStyle = '#3b2a22'; ctx.lineWidth = lw * 1.3; ctx.fillStyle = 'rgba(190,225,255,0.28)';
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + sx * R * 0.55, hy - R * 0.02, R * 0.36, 0, 7); ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(cx - R * 0.2, hy - R * 0.08); ctx.quadraticCurveTo(cx, hy - R * 0.2, cx + R * 0.2, hy - R * 0.08); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = lw;
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + sx * R * 0.55, hy - R * 0.02, R * 0.25, -2.4, -1.7); ctx.stroke(); }
    } else if (need === 'patch' && layer === 'front') {
      ctx.fillStyle = '#3b2a22'; ctx.beginPath(); ctx.ellipse(cx + R * 0.55, hy - R * 0.02, R * 0.3, R * 0.26, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#3b2a22'; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(cx - R * 1.0, hy - R * 0.55); ctx.lineTo(cx + R * 1.05, hy + R * 0.3); ctx.stroke();
    } else if (need === 'cone' && layer === 'front') {
      ctx.fillStyle = 'rgba(225,240,255,0.32)'; ctx.strokeStyle = 'rgba(90,120,150,0.85)'; ctx.lineWidth = lw * 1.4;
      ctx.beginPath(); ctx.ellipse(cx, hy + R * 0.25, R * 1.75, R * 1.55, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx, hy + R * 0.95, R * 0.75, R * 0.3, 0, 0, 7); ctx.stroke();
    } else if (need === 'cart') {
      const b = dogBounds(dog, o), r = Math.max(6, R * 0.62);
      if (layer === 'back') { ctx.strokeStyle = '#5b6b7a'; ctx.lineWidth = lw * 1.6; ctx.beginPath(); ctx.moveTo(b.x + 2, o.y - r); ctx.lineTo(b.x + b.w - 2, o.y - r); ctx.stroke(); }
      else for (const wx of [b.x - r * 0.2, b.x + b.w + r * 0.2]) wheel(ctx, wx, o.y - r, r, lw, o.t || 0);
    }
    ctx.restore(); return;
  }
  // side view
  const R = Math.max(4, (a.mouth.y - a.head.y) / 1.35);
  const hc = { x: a.head.x, y: a.head.y + 0.9 * R };
  const lw = Math.max(1.5, R * 0.08);
  const eye = { x: hc.x + F * R * 0.42, y: hc.y - R * 0.12 };
  if (need === 'glasses' && layer === 'front') {
    ctx.strokeStyle = '#3b2a22'; ctx.lineWidth = lw * 1.3; ctx.fillStyle = 'rgba(190,225,255,0.3)';
    ctx.beginPath(); ctx.arc(eye.x, eye.y, R * 0.34, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(eye.x - F * R * 0.34, eye.y - R * 0.04); ctx.lineTo(hc.x - F * R * 0.55, hc.y - R * 0.3); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(eye.x, eye.y, R * 0.22, -2.4, -1.7); ctx.stroke();
  } else if (need === 'patch' && layer === 'front') {
    ctx.fillStyle = '#3b2a22'; ctx.beginPath(); ctx.ellipse(eye.x, eye.y, R * 0.28, R * 0.24, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#3b2a22'; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(eye.x, eye.y - R * 0.2); ctx.lineTo(hc.x - F * R * 0.7, hc.y - R * 0.75); ctx.stroke();
  } else if (need === 'cone' && layer === 'front') {
    // a clear recovery cone: narrow at the neck, opening past the nose
    const dx = a.mouth.x - hc.x, dy = a.mouth.y - hc.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
    const n0 = { x: hc.x - ux * R * 0.75, y: hc.y - uy * R * 0.75 }, n1 = { x: hc.x + ux * R * 1.25, y: hc.y + uy * R * 1.25 };
    const w0 = R * 0.75, w1 = R * 1.6;
    ctx.fillStyle = 'rgba(225,240,255,0.32)'; ctx.strokeStyle = 'rgba(90,120,150,0.85)'; ctx.lineWidth = lw * 1.3;
    ctx.beginPath(); ctx.moveTo(n0.x + nx * w0, n0.y + ny * w0); ctx.lineTo(n1.x + nx * w1, n1.y + ny * w1);
    ctx.lineTo(n1.x - nx * w1, n1.y - ny * w1); ctx.lineTo(n0.x - nx * w0, n0.y - ny * w0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(n1.x, n1.y, R * 0.35, w1, Math.atan2(uy, ux), 0, 7); ctx.stroke();
  } else if (need === 'cart' && !/^(sleep|lie|belly|roll|playdead)$/.test(pose)) {
    const r = Math.max(6, R * 0.6), wx = a.tail.x + F * r * 0.1, wy = o.y - r;
    if (layer === 'back') {
      // far wheel + harness bar from the shoulders to the axle
      wheel(ctx, wx + F * r * 0.15, wy - r * 0.08, r * 0.92, lw, o.t || 0, true);
    } else {
      ctx.strokeStyle = '#3b2a22'; ctx.lineWidth = lw * 2.4; ctx.beginPath(); ctx.moveTo(a.back.x + F * R * 0.5, a.back.y + R * 0.9); ctx.lineTo(wx, wy); ctx.stroke();
      ctx.strokeStyle = '#5ec2e8'; ctx.lineWidth = lw * 1.4; ctx.stroke();
      wheel(ctx, wx, wy, r, lw, o.t || 0);
    }
  } else if (need === 'cart' && layer === 'back') {
    // lying down: the cart is unbuckled and parked right behind her, ready to go (never just gone)
    const r = Math.max(6, R * 0.6), px = a.tail.x - F * r * 1.7, py = o.y - r;
    wheel(ctx, px - F * r * 0.5, py - r * 0.1, r * 0.92, lw, 0, true);
    ctx.strokeStyle = '#3b2a22'; ctx.lineWidth = lw * 2.4; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + F * r * 1.6, py - r * 0.9); ctx.stroke();
    ctx.strokeStyle = '#5ec2e8'; ctx.lineWidth = lw * 1.4; ctx.stroke();
    wheel(ctx, px, py, r, lw, 0);
  }
  ctx.restore();
}
function wheel(ctx, x, y, r, lw, t, far = false) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = far ? '#4a4a52' : '#3b3b44'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
  ctx.fillStyle = far ? '#9aa3ad' : '#cfd6dd'; ctx.beginPath(); ctx.arc(0, 0, r * 0.7, 0, 7); ctx.fill();
  ctx.strokeStyle = '#3b2a22'; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke();
  ctx.rotate(t * 2); ctx.strokeStyle = '#7d8790'; ctx.lineWidth = lw * 0.8;
  for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(-r * 0.68, 0); ctx.lineTo(r * 0.68, 0); ctx.stroke(); }
  ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.arc(0, 0, r * 0.18, 0, 7); ctx.fill();
  ctx.restore();
}
// Expression that suits a dog's temperament: shy dogs that don't trust you yet look wary, not tongue-out happy.
export function moodFace(dog, happy = 'happy') {
  const shy = dog.personality?.shy ?? 0;
  if (shy > 0.6 && (dog.bond ?? 0) < 45) return (dog.bond ?? 0) < 20 ? 'neutral' : 'curious';
  return happy;
}

// ---------- particles ----------
export class Particles {
  constructor() { this.list = []; }
  burst(x, y, n = 12, kind = 'heart', o = {}) {
    if (ui.reduceMotion) { if (kind === 'confetti') return; n = Math.min(n, 3); }
    for (let i = 0; i < n; i++) {
      const a = (o.angle ?? -Math.PI / 2) + (Math.random() - 0.5) * (o.spread ?? Math.PI * 1.4);
      const v = (o.speed ?? 260) * (0.5 + Math.random() * 0.7);
      this.list.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: o.life ?? (1.2 + Math.random() * 0.8), t: 0, kind,
        s: (o.size ?? 22) * (0.6 + Math.random() * 0.6), rot: Math.random() * 6, vr: (Math.random() - 0.5) * 8,
        c: o.colors ? o.colors[Math.floor(Math.random() * o.colors.length)] : null, g: o.gravity ?? 260 });
    }
  }
  update(dt) {
    for (const p of this.list) { p.t += dt; p.vy += p.g * dt; p.vx *= 0.99; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; }
    this.list = this.list.filter(p => p.t < p.life);
  }
  draw(ctx) {
    for (const p of this.list) {
      const a = Math.min(1, (p.life - p.t) * 2.5, p.t * 10);
      ctx.save(); ctx.globalAlpha = a; ctx.translate(p.x, p.y);
      if (p.kind === 'confetti') { ctx.rotate(p.rot); ctx.fillStyle = p.c || PAL.coral; ctx.fillRect(-p.s * 0.3, -p.s * 0.15, p.s * 0.6, p.s * 0.3 * Math.abs(Math.cos(p.rot * 2)) + 2); }
      else { ctx.rotate(p.kind === 'star' ? p.rot : 0); icon(ctx, p.kind, 0, 0, p.s, p.c || undefined); }
      ctx.restore();
    }
  }
}
export const CONFETTI = [PAL.coral, PAL.butter, PAL.sky, PAL.sage, PAL.rose, PAL.lilac];

// ---------- photo backgrounds ----------
// ---------- per-family rooms (so every home's photos look like that home) ----------
function shadeHex(hex, k) {
  const n = parseInt(hex.slice(1), 16); const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = v => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return '#' + [f(r), f(g), f(b)].map(v => v.toString(16).padStart(2, '0')).join('');
}
export const ROOMS = {
  house: { wall: ['#f8e2c4', '#f1cfa6'], paper: 'stripes', floor: '#d6a878', sofa: '#7fb0a8', throw: '#f2c14e', pillow: '#f4a6b4', rug: ['#e98f7a', '#f6c36a'], deco: 'picture' },
  flat: { wall: ['#ece6f6', '#dcd2ee'], paper: 'dots', floor: '#c9a27a', sofa: '#e9846f', throw: '#9fc5e8', pillow: '#ffe08a', rug: ['#b9a6e0', '#f3eefc'], deco: 'city' },
  loft: { wall: ['#d98c6a', '#c97a5a'], paper: 'brick', floor: '#a98b6b', sofa: '#8b90aa', throw: '#f2c14e', pillow: '#7cc0a0', rug: ['#3f4a66', '#e9a23b'], deco: 'bigwindow' },
  cottage: { wall: ['#eaf4fa', '#d5e8f3'], paper: 'bluestripes', floor: '#e3c9a2', sofa: '#5f86b3', throw: '#ffffff', pillow: '#f2c14e', rug: ['#6cb7e6', '#ffffff'], deco: 'sea' },
  boat: { wall: ['#d9a777', '#c58f5f'], paper: 'planks', floor: '#8a5a34', sofa: '#c8644a', throw: '#f2c14e', pillow: '#5f86b3', rug: ['#5f86b3', '#f2c14e'], deco: 'porthole' },
  farm: { wall: ['#f6e6c8', '#ecd3a8'], paper: 'beams', floor: '#b5824f', sofa: '#9c6b4a', throw: '#d84a3a', pillow: '#f3ece2', rug: ['#6b8f3a', '#e6c25c'], deco: 'hills' },
  bungalow: { wall: ['#fdeee0', '#f7dcc6'], paper: 'floral', floor: '#d6a878', sofa: '#e5b94e', throw: '#9cc5a1', pillow: '#e77fa6', rug: ['#9cc5a1', '#fbe3c6'], deco: 'flowers' },
};
// 'house:garcia' -> that family's own room: every family in a plain house still gets its own sofa, walls and view
const HOUSE_VARIANTS = [
  { sofa: '#7fb0a8' }, { sofa: '#c8644a', wall: ['#fbe8d0', '#f3d3ae'], paper: 'floral', deco: 'flowers', rug: ['#3f6f9e', '#f2c14e'] },
  { sofa: '#5f86b3', wall: ['#eef3e6', '#dfe8d0'], paper: 'dots', deco: 'hills', throw: '#e9846f' }, { sofa: '#a780c9', wall: ['#fff4e2', '#f8e2c4'], paper: 'bluestripes', deco: 'picture', rug: ['#9cc5a1', '#fbe3c6'] },
  { sofa: '#e5b94e', wall: ['#f3eaf6', '#e3d6ec'], paper: 'stripes', deco: 'flowers', pillow: '#5f86b3' }, { sofa: '#6b8f3a', wall: ['#fdf0dc', '#f2dcb8'], paper: 'beams', deco: 'picture', throw: '#f4a6b4' },
];
const roomCache = new Map();
function roomFor(home = 'house') {
  if (roomCache.has(home)) return roomCache.get(home);
  const [kind, id] = String(home).split(':');
  let R = ROOMS[kind] || ROOMS.house;
  if (id && kind === 'house') { let hsh = 0; for (const ch of id) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0; R = { ...R, ...HOUSE_VARIANTS[hsh % HOUSE_VARIANTS.length] }; }
  roomCache.set(home, R); return R;
}
function wallpaper(ctx, kind, x, y, w, h, u) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  if (kind === 'stripes') { ctx.fillStyle = 'rgba(255,255,255,0.22)'; for (let i = 0; i < 10; i++) ctx.fillRect(x + i * w / 10, y, w / 20, h); }
  else if (kind === 'bluestripes') { ctx.fillStyle = 'rgba(95,134,179,0.16)'; for (let i = 0; i < 12; i++) ctx.fillRect(x + i * w / 12, y, w / 30, h); }
  else if (kind === 'dots') { ctx.fillStyle = 'rgba(150,120,200,0.18)'; for (let r = 0; r < 12; r++) for (let c = 0; c < 12; c++) { ctx.beginPath(); ctx.arc(x + (c + (r % 2) * 0.5) * w / 10, y + r * h / 9, u * 0.008, 0, 7); ctx.fill(); } }
  else if (kind === 'brick') {
    const bh = Math.max(5, h / 12), bw = bh * 2.6; ctx.strokeStyle = 'rgba(255,235,220,0.45)'; ctx.lineWidth = Math.max(1, bh * 0.12);
    for (let r = 0; r * bh < h; r++) { const yy = y + r * bh; ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke();
      for (let xx = x + (r % 2) * bw / 2; xx < x + w; xx += bw) { ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx, yy + bh); ctx.stroke(); } }
    ctx.fillStyle = 'rgba(120,50,30,0.12)'; for (let i = 0; i < 14; i++) ctx.fillRect(x + (i * 0.37 % 1) * w, y + (i * 0.61 % 1) * h, bw * 0.9, bh * 0.85);
  } else if (kind === 'planks') { ctx.strokeStyle = 'rgba(90,50,30,0.25)'; ctx.lineWidth = Math.max(1, u * 0.004); for (let i = 1; i < 14; i++) { ctx.beginPath(); ctx.moveTo(x + i * w / 14, y); ctx.lineTo(x + i * w / 14, y + h); ctx.stroke(); }
    ctx.fillStyle = 'rgba(90,50,30,0.35)'; for (let i = 0; i < 14; i++) { ctx.beginPath(); ctx.arc(x + (i + 0.5) * w / 14, y + ((i * 0.37) % 1) * h, u * 0.004, 0, 7); ctx.fill(); } }
  else if (kind === 'beams') { ctx.fillStyle = '#8a5a34'; ctx.fillRect(x, y, w, h * 0.06); for (const f of [0.04, 0.5, 0.96]) ctx.fillRect(x + f * w - w * 0.02, y, w * 0.04, h); ctx.fillStyle = 'rgba(90,50,30,0.15)'; ctx.fillRect(x, y + h * 0.06, w, h * 0.02); }
  else if (kind === 'floral') { for (let r = 0; r < 7; r++) for (let c = 0; c < 8; c++) { const fx = x + (c + (r % 2) * 0.5) * w / 7, fy = y + (r + 0.5) * h / 6.5; ctx.fillStyle = 'rgba(231,127,166,0.22)'; for (let k = 0; k < 5; k++) { const a = k * 1.256; ctx.beginPath(); ctx.arc(fx + Math.cos(a) * u * 0.012, fy + Math.sin(a) * u * 0.012, u * 0.009, 0, 7); ctx.fill(); } ctx.fillStyle = 'rgba(242,193,78,0.4)'; ctx.beginPath(); ctx.arc(fx, fy, u * 0.007, 0, 7); ctx.fill(); } }
  ctx.restore();
}
// The thing on the wall behind the sofa: a picture, or a window with that home's own view.
function roomDeco(ctx, deco, x, y, w, h, u, t) {
  const lw = Math.max(1.5, u * 0.008);
  ctx.save(); ctx.lineWidth = lw; ctx.strokeStyle = PAL.cocoa;
  if (deco === 'picture') {
    const fw = w * 0.2, fh = h * 0.17, fx = x + w * 0.66, fyy = y + h * 0.08;
    ctx.fillStyle = '#b07a4a'; roundRect(ctx, fx, fyy, fw, fh, 4); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.rect(fx + fw * 0.12, fyy + fh * 0.14, fw * 0.76, fh * 0.72); ctx.clip();
    ctx.fillStyle = '#bfe3f7'; ctx.fillRect(fx, fyy, fw, fh); ctx.fillStyle = '#9fd08a'; ctx.beginPath(); ctx.arc(fx + fw * 0.4, fyy + fh * 1.05, fw * 0.5, 0, 7); ctx.fill();
    ctx.fillStyle = PAL.butter; ctx.beginPath(); ctx.arc(fx + fw * 0.72, fyy + fh * 0.35, fh * 0.12, 0, 7); ctx.fill();
    ctx.restore(); return;
  }
  if (deco === 'porthole') {
    for (const px of [0.42, 0.72]) {
      const cx = x + w * px, cy = y + h * 0.18, r = h * 0.1;
      ctx.fillStyle = '#d9a640'; ctx.beginPath(); ctx.arc(cx, cy, r * 1.25, 0, 7); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip();
      ctx.fillStyle = '#bfe3f7'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2); ctx.fillStyle = '#5f9fbf'; ctx.fillRect(cx - r, cy + r * 0.1 + Math.sin(t * 1.5 + px * 9) * r * 0.08, r * 2, r);
      ctx.fillStyle = '#9cc5a1'; ctx.fillRect(cx - r, cy - r * 0.05, r * 2, r * 0.18); ctx.restore();
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
      ctx.fillStyle = PAL.cocoa; for (let k = 0; k < 6; k++) { const a = k * 1.047; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r * 1.12, cy + Math.sin(a) * r * 1.12, r * 0.06, 0, 7); ctx.fill(); }
    }
    // a coil of rope + life ring
    const lx = x + w * 0.9, ly = y + h * 0.22, lr = h * 0.08;
    ctx.lineWidth = lr * 0.55; ctx.strokeStyle = '#ffffff'; ctx.beginPath(); ctx.arc(lx, ly, lr, 0, 7); ctx.stroke();
    ctx.strokeStyle = '#e4573a'; ctx.setLineDash([lr * 0.7, lr * 0.7]); ctx.stroke(); ctx.setLineDash([]);
    ctx.restore(); return;
  }
  // windows with a view
  const big = deco === 'bigwindow';
  const ww = big ? w * 0.5 : w * 0.3, wh = big ? h * 0.38 : h * 0.24, wx = big ? x + w * 0.46 : x + w * 0.6, wy = y + h * 0.05;
  ctx.fillStyle = '#ffffff'; roundRect(ctx, wx - 4, wy - 4, ww + 8, wh + 8, 4); ctx.fill(); ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.rect(wx, wy, ww, wh); ctx.clip();
  const sk = ctx.createLinearGradient(0, wy, 0, wy + wh); sk.addColorStop(0, '#a9d6f0'); sk.addColorStop(1, '#eaf6fb'); ctx.fillStyle = sk; ctx.fillRect(wx, wy, ww, wh);
  if (deco === 'city' || big) {
    const cols = ['#8ea0bf', '#a7b3cc', '#7b8db0', '#b9c3d8'];
    for (let i = 0; i < 8; i++) { const bx = wx + i * ww / 7 - ww * 0.04, bh = wh * (0.35 + ((i * 37) % 5) * 0.1); ctx.fillStyle = cols[i % 4]; ctx.fillRect(bx, wy + wh - bh, ww / 7.5, bh);
      ctx.fillStyle = 'rgba(255,240,180,0.8)'; for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) if ((i + r + c) % 3) ctx.fillRect(bx + ww * 0.02 + c * ww * 0.05, wy + wh - bh + wh * 0.06 + r * wh * 0.1, ww * 0.02, wh * 0.04); }
  } else if (deco === 'sea') {
    ctx.fillStyle = '#5fa8d8'; ctx.fillRect(wx, wy + wh * 0.55, ww, wh); ctx.fillStyle = 'rgba(255,255,255,0.7)'; for (let i = 0; i < 4; i++) ctx.fillRect(wx + ((i * 0.27 + t * 0.02) % 1) * ww, wy + wh * (0.65 + i * 0.08), ww * 0.12, 1.5);
    const bx = wx + ww * (0.3 + Math.sin(t * 0.3) * 0.05), by = wy + wh * 0.55; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(bx, by - wh * 0.32); ctx.lineTo(bx, by - wh * 0.04); ctx.lineTo(bx + ww * 0.14, by - wh * 0.04); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c8644a'; ctx.fillRect(bx - ww * 0.06, by - wh * 0.04, ww * 0.24, wh * 0.06);
  } else if (deco === 'hills') {
    ctx.fillStyle = '#9fd08a'; ctx.beginPath(); ctx.moveTo(wx, wy + wh * 0.6); ctx.quadraticCurveTo(wx + ww * 0.4, wy + wh * 0.3, wx + ww, wy + wh * 0.55); ctx.lineTo(wx + ww, wy + wh); ctx.lineTo(wx, wy + wh); ctx.fill();
    ctx.fillStyle = '#ffffff'; for (const [sx, sy] of [[0.3, 0.72], [0.62, 0.66], [0.8, 0.8]]) { ctx.beginPath(); ctx.ellipse(wx + sx * ww, wy + sy * wh, ww * 0.06, wh * 0.06, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#3b2a22'; ctx.beginPath(); ctx.arc(wx + sx * ww + ww * 0.05, wy + sy * wh - wh * 0.02, wh * 0.025, 0, 7); ctx.fill(); ctx.fillStyle = '#ffffff'; }
  } else if (deco === 'flowers') {
    ctx.fillStyle = '#9fd08a'; ctx.fillRect(wx, wy + wh * 0.62, ww, wh);
    for (let i = 0; i < 9; i++) { const fx = wx + (i + 0.5) * ww / 9, fy = wy + wh * (0.6 + (i % 3) * 0.08); ctx.strokeStyle = '#5a9a50'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(fx, wy + wh); ctx.lineTo(fx, fy); ctx.stroke();
      ctx.fillStyle = [PAL.rose, PAL.butter, PAL.lilac, PAL.coral][i % 4]; ctx.beginPath(); ctx.arc(fx, fy, wh * 0.06, 0, 7); ctx.fill(); }
  }
  ctx.restore();
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = lw; ctx.strokeRect(wx, wy, ww, wh);
  ctx.lineWidth = lw * 1.5; ctx.strokeStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2, wy + wh); if (big) { ctx.moveTo(wx + ww / 4, wy); ctx.lineTo(wx + ww / 4, wy + wh); ctx.moveTo(wx + ww * 0.75, wy); ctx.lineTo(wx + ww * 0.75, wy + wh); } ctx.moveTo(wx, wy + wh / 2); ctx.lineTo(wx + ww, wy + wh / 2); ctx.stroke();
  // curtains (not on the loft's factory window)
  if (!big) { ctx.fillStyle = deco === 'sea' ? '#f3f8fb' : deco === 'hills' ? '#d84a3a' : deco === 'flowers' ? '#f4b6c8' : '#ffd97a'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = lw * 0.8;
    for (const sx of [0, 1]) { const cx0 = sx ? wx + ww - ww * 0.12 : wx - ww * 0.06; ctx.beginPath(); ctx.moveTo(cx0, wy - 6); ctx.lineTo(cx0 + ww * 0.18, wy - 6); ctx.quadraticCurveTo(cx0 + ww * (sx ? 0.05 : 0.14), wy + wh * 0.6, cx0 + ww * 0.12, wy + wh + 6); ctx.lineTo(cx0, wy + wh + 6); ctx.closePath(); ctx.fill(); ctx.stroke(); } }
  else { // a big leafy plant
    const px = x + w * 0.36, py = y + h * 0.78; ctx.fillStyle = '#c8644a'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(px - w * 0.04, py - h * 0.1); ctx.lineTo(px + w * 0.04, py - h * 0.1); ctx.lineTo(px + w * 0.03, py); ctx.lineTo(px - w * 0.03, py); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#5a9a50'; for (let k = 0; k < 6; k++) { const a = -Math.PI / 2 + (k - 2.5) * 0.4; ctx.beginPath(); ctx.ellipse(px + Math.cos(a) * h * 0.1, py - h * 0.12 + Math.sin(a) * h * 0.1, h * 0.03, h * 0.08, a + Math.PI / 2, 0, 7); ctx.fill(); ctx.stroke(); } }
  ctx.restore();
}

export function sceneBg(ctx, scene, x, y, w, h, t = 0, home = 'house') {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  const g = (c1, c2, y1 = y, y2 = y + h) => { const gr = ctx.createLinearGradient(0, y1, 0, y2); gr.addColorStop(0, c1); gr.addColorStop(1, c2); return gr; };
  const hz = y + h * 0.62;
  const sky = () => { ctx.fillStyle = g('#bfe3f7', '#fff3dc', y, hz); ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; for (const [cx, cy, r] of [[0.25, 0.18, 0.08], [0.33, 0.16, 0.1], [0.75, 0.26, 0.07]]) { ctx.beginPath(); ctx.arc(x + cx * w, y + cy * h, r * w, 0, 7); ctx.fill(); } };
  switch (scene) {
    case 'beach':
      sky(); ctx.fillStyle = '#6cb7e6'; ctx.fillRect(x, hz - h * 0.12, w, h * 0.14);
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; for (let i = 0; i < 5; i++) ctx.fillRect(x + ((i * 0.23 + t * 0.02) % 1) * w, hz - h * 0.06, w * 0.08, 2);
      ctx.fillStyle = '#f3dba6'; ctx.fillRect(x, hz, w, h); ctx.fillStyle = '#e9c98a'; for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(x + (i * 0.37 % 1) * w, hz + h * (0.12 + (i * 0.21 % 0.3)), 2, 0, 7); ctx.fill(); }
      break;
    case 'snow': {
      ctx.fillStyle = g('#b9d3ea', '#eef6ff', y, hz); ctx.fillRect(x, y, w, h);
      // snowy hills with little pines
      ctx.fillStyle = '#dfeaf5'; ctx.beginPath(); ctx.moveTo(x, hz - h * 0.05);
      ctx.quadraticCurveTo(x + w * 0.3, hz - h * 0.22, x + w * 0.62, hz - h * 0.06); ctx.quadraticCurveTo(x + w * 0.85, hz - h * 0.16, x + w, hz - h * 0.04);
      ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.fill();
      for (const [px, ph] of [[0.12, 0.2], [0.2, 0.15], [0.82, 0.22], [0.9, 0.16]]) {
        const tx = x + px * w, ty = hz - h * 0.08, th = h * ph;
        ctx.fillStyle = '#7d6250'; ctx.fillRect(tx - th * 0.05, ty - th * 0.15, th * 0.1, th * 0.2);
        for (let k = 0; k < 3; k++) { const yy = ty - th * 0.15 - k * th * 0.28, ww = th * (0.38 - k * 0.09);
          ctx.fillStyle = '#5f8f72'; ctx.beginPath(); ctx.moveTo(tx - ww, yy); ctx.lineTo(tx, yy - th * 0.42); ctx.lineTo(tx + ww, yy); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(tx - ww * 0.45, yy - th * 0.22); ctx.lineTo(tx, yy - th * 0.42); ctx.lineTo(tx + ww * 0.45, yy - th * 0.22); ctx.closePath(); ctx.fill(); }
      }
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(x, hz + h * 0.02); ctx.quadraticCurveTo(x + w * 0.5, hz - h * 0.04, x + w, hz + h * 0.03); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.fill();
      ctx.fillStyle = 'rgba(150,180,210,0.25)'; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.ellipse(x + (i * 0.29 % 1) * w, hz + h * (0.12 + (i * 0.13 % 0.25)), w * 0.08, h * 0.012, 0, 0, 7); ctx.fill(); }
      // a little snowman
      const sx = x + w * 0.84, sy = hz + h * 0.1, sr = Math.min(w, h) * 0.06;
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = 'rgba(90,61,49,0.45)'; ctx.lineWidth = 1.5;
      for (const [oy, r] of [[0, 1], [-1.5, 0.7]]) { ctx.beginPath(); ctx.arc(sx, sy + oy * sr, r * sr, 0, 7); ctx.fill(); ctx.stroke(); }
      ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.moveTo(sx, sy - 1.5 * sr); ctx.lineTo(sx + sr * 0.6, sy - 1.45 * sr); ctx.lineTo(sx, sy - 1.38 * sr); ctx.fill();
      ctx.fillStyle = '#d84a3a'; ctx.fillRect(sx - sr * 0.7, sy - sr * 1.0, sr * 1.4, sr * 0.22);
      ctx.fillStyle = 'rgba(255,255,255,0.95)'; for (let i = 0; i < 22; i++) { ctx.beginPath(); ctx.arc(x + (i * 0.618 % 1) * w, y + ((i * 0.37 + t * 0.06) % 1) * h, 1.5 + (i % 3), 0, 7); ctx.fill(); }
      break; }
    case 'sofa': {
      // cosy living room, themed per family home: wallpaper, the view from the window, sofa colour, rug
      const R = roomFor(home);
      ctx.fillStyle = g(R.wall[0], R.wall[1]); ctx.fillRect(x, y, w, h);
      const fy = y + h * 0.8, u = Math.min(w, h * 1.3);
      wallpaper(ctx, R.paper, x, y, w, fy - y, u);
      ctx.fillStyle = shadeHex(R.floor, -0.12); ctx.fillRect(x, fy - 5, w, 6);
      ctx.fillStyle = R.floor; ctx.fillRect(x, fy, w, h);
      ctx.strokeStyle = 'rgba(90,61,49,0.13)'; ctx.lineWidth = 1.5; for (let yy = fy + 10; yy < y + h; yy += 12) { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke(); }
      ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = Math.max(1.5, u * 0.008); ctx.lineJoin = 'round';
      roomDeco(ctx, R.deco, x, y, w, h, u, t);
      // floor lamp
      const lx = x + w * 0.1;
      ctx.strokeStyle = '#7a5a3a'; ctx.lineWidth = Math.max(2, u * 0.012); ctx.beginPath(); ctx.moveTo(lx, fy); ctx.lineTo(lx, y + h * 0.2); ctx.stroke();
      ctx.lineWidth = Math.max(1.5, u * 0.008); ctx.strokeStyle = PAL.cocoa;
      ctx.fillStyle = '#ffe6a8'; ctx.beginPath(); ctx.moveTo(lx - w * 0.06, y + h * 0.22); ctx.lineTo(lx + w * 0.06, y + h * 0.22); ctx.lineTo(lx + w * 0.04, y + h * 0.1); ctx.lineTo(lx - w * 0.04, y + h * 0.1); ctx.closePath(); ctx.fill(); ctx.stroke();
      const lg = ctx.createRadialGradient(lx, y + h * 0.24, 2, lx, y + h * 0.24, w * 0.22); lg.addColorStop(0, 'rgba(255,230,160,0.45)'); lg.addColorStop(1, 'rgba(255,230,160,0)');
      ctx.fillStyle = lg; ctx.fillRect(x, y, w, h);
      // sofa
      const sx0 = x + w * 0.06, sx1 = x + w * 0.94, sw = sx1 - sx0, sb = fy - h * 0.03;
      const body = R.sofa, dark = shadeHex(R.sofa, -0.14), light = shadeHex(R.sofa, 0.2);
      ctx.fillStyle = '#7a5a3a'; for (const lx2 of [sx0 + sw * 0.06, sx1 - sw * 0.06]) roundRect(ctx, lx2 - 4, sb - 2, 8, h * 0.045, 2), ctx.fill();
      ctx.fillStyle = body; roundRect(ctx, sx0 + sw * 0.06, y + h * 0.36, sw * 0.88, h * 0.3, h * 0.06); ctx.fill(); ctx.stroke(); // back
      ctx.fillStyle = light; for (let i = 0; i < 2; i++) { roundRect(ctx, sx0 + sw * (0.12 + i * 0.39), y + h * 0.4, sw * 0.37, h * 0.22, h * 0.05); ctx.fill(); ctx.stroke(); }
      ctx.strokeStyle = 'rgba(90,61,49,0.25)'; for (let i = 0; i < 2; i++) for (const k of [0.33, 0.66]) { ctx.beginPath(); ctx.arc(sx0 + sw * (0.12 + i * 0.39 + 0.37 * k), y + h * 0.51, 1.8, 0, 7); ctx.stroke(); }
      ctx.strokeStyle = PAL.cocoa;
      ctx.fillStyle = dark; roundRect(ctx, sx0 + sw * 0.05, y + h * 0.6, sw * 0.9, sb - (y + h * 0.6), h * 0.04); ctx.fill(); ctx.stroke(); // seat front
      ctx.fillStyle = body; for (let i = 0; i < 2; i++) { roundRect(ctx, sx0 + sw * (0.1 + i * 0.4), y + h * 0.58, sw * 0.4, h * 0.08, h * 0.03); ctx.fill(); ctx.stroke(); }
      for (const ax of [sx0, sx1 - sw * 0.11]) { ctx.fillStyle = body; roundRect(ctx, ax, y + h * 0.47, sw * 0.11, sb - (y + h * 0.47), sw * 0.05); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.18)'; roundRect(ctx, ax + sw * 0.02, y + h * 0.49, sw * 0.07, h * 0.04, 6); ctx.fill(); }
      // knitted throw over the right arm
      ctx.fillStyle = R.throw; ctx.beginPath(); ctx.moveTo(sx1 - sw * 0.13, y + h * 0.46); ctx.quadraticCurveTo(sx1 - sw * 0.02, y + h * 0.43, sx1 + sw * 0.01, y + h * 0.5);
      ctx.lineTo(sx1 - sw * 0.01, y + h * 0.72); ctx.lineTo(sx1 - sw * 0.12, y + h * 0.7); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(160,110,30,0.45)'; for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(sx1 - sw * (0.125 - k * 0.03), y + h * 0.47); ctx.lineTo(sx1 - sw * (0.12 - k * 0.03), y + h * 0.71); ctx.stroke(); }
      ctx.strokeStyle = PAL.cocoa;
      // pillow with a heart
      ctx.save(); ctx.translate(sx0 + sw * 0.2, y + h * 0.5); ctx.rotate(-0.2);
      const pw2 = sw * 0.15;
      ctx.fillStyle = R.pillow; ctx.beginPath(); ctx.moveTo(-pw2 / 2, -pw2 / 2); ctx.quadraticCurveTo(0, -pw2 * 0.38, pw2 / 2, -pw2 / 2); ctx.quadraticCurveTo(pw2 * 0.38, 0, pw2 / 2, pw2 / 2);
      ctx.quadraticCurveTo(0, pw2 * 0.38, -pw2 / 2, pw2 / 2); ctx.quadraticCurveTo(-pw2 * 0.38, 0, -pw2 / 2, -pw2 / 2); ctx.closePath(); ctx.fill(); ctx.stroke();
      icon(ctx, 'heart', 0, 0, pw2 * 0.45, '#fff5f0'); ctx.restore();
      // round rug
      ctx.fillStyle = R.rug[0]; ctx.beginPath(); ctx.ellipse(x + w / 2, fy + h * 0.1, w * 0.4, h * 0.06, 0, 0, 7); ctx.fill();
      ctx.fillStyle = R.rug[1]; ctx.beginPath(); ctx.ellipse(x + w / 2, fy + h * 0.1, w * 0.3, h * 0.042, 0, 0, 7); ctx.fill();
      break; }
    case 'kennel': { // the rescue's cosy meeting room: paw wallpaper, skirting, a plaid blanket on the floor
      ctx.fillStyle = g('#fbe3c6', '#f5d2aa', y, y + h * 0.7); ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(200,100,74,0.10)';
      for (let yy = y + 18, r = 0; yy < y + h * 0.66; yy += 40, r++) for (let xx = x + 16 + (r % 2) * 22; xx < x + w; xx += 44) icon(ctx, 'paw', xx, yy, 15, 'rgba(200,100,74,0.13)');
      const fy = y + h * 0.7;
      ctx.fillStyle = '#c99a6b'; ctx.fillRect(x, fy - 8, w, 10);
      ctx.fillStyle = '#e2b98a'; ctx.fillRect(x, fy, w, h);
      ctx.strokeStyle = 'rgba(90,61,49,0.15)'; ctx.lineWidth = 1.5;
      for (let yy = fy + 14; yy < y + h; yy += 16) { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke(); }
      // plaid blanket
      const bw = w * 0.78, bh = h * 0.2, bx = x + (w - bw) / 2, by = y + h * 0.78;
      ctx.save(); ctx.beginPath(); ctx.ellipse(bx + bw / 2, by + bh / 2, bw / 2, bh / 2, 0, 0, 7); ctx.clip();
      ctx.fillStyle = '#e98f7a'; ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = 'rgba(255,255,255,0.28)'; for (let i = 0; i < 10; i++) { ctx.fillRect(bx + i * bw / 9, by, bw / 30, bh); ctx.fillRect(bx, by + i * bh / 5, bw, bh / 22); }
      ctx.restore();
      ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(bx + bw / 2, by + bh / 2, bw / 2, bh / 2, 0, 0, 7); ctx.stroke();
      break; }
    case 'canal':
      sky(); ctx.fillStyle = '#9cc5a1'; ctx.fillRect(x, hz - h * 0.08, w, h * 0.1); ctx.fillStyle = '#5f9fbf'; ctx.fillRect(x, hz + h * 0.02, w, h);
      ctx.fillStyle = '#c8644a'; roundRect(ctx, x - 10, hz - h * 0.02, w * 0.6, h * 0.12, 6); ctx.fill();
      ctx.fillStyle = '#8a6a4a'; ctx.fillRect(x, y + h * 0.82, w, h * 0.18);
      break;
    case 'field':
      sky(); ctx.fillStyle = '#b7d68a'; ctx.beginPath(); ctx.moveTo(x, hz); ctx.quadraticCurveTo(x + w * 0.3, hz - h * 0.12, x + w * 0.6, hz - h * 0.02); ctx.quadraticCurveTo(x + w * 0.85, hz - h * 0.1, x + w, hz); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.fill();
      ctx.fillStyle = '#fff'; for (const [sx, sy] of [[0.2, 0.6], [0.8, 0.58]]) { ctx.beginPath(); ctx.ellipse(x + sx * w, y + sy * h, 9, 6, 0, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#e6c25c'; ctx.fillRect(x, y + h * 0.85, w, h * 0.15);
      break;
    case 'park':
      sky(); ctx.fillStyle = '#8fc47a'; ctx.fillRect(x, hz, w, h);
      for (const tx of [0.12, 0.85]) { ctx.fillStyle = '#7a5a3a'; ctx.fillRect(x + tx * w - 4, hz - h * 0.15, 8, h * 0.18); ctx.fillStyle = '#6aa863'; ctx.beginPath(); ctx.arc(x + tx * w, hz - h * 0.2, w * 0.1, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#d6e85a'; ctx.beginPath(); ctx.arc(x + w * 0.78, y + h * 0.86, 6, 0, 7); ctx.fill();
      break;
    case 'garden':
    default:
      sky(); ctx.fillStyle = '#e8c9a0'; ctx.fillRect(x, hz - h * 0.14, w, h * 0.14);
      ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.lineWidth = 2; for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.moveTo(x + i * w / 8, hz - h * 0.14); ctx.lineTo(x + i * w / 8, hz); ctx.stroke(); }
      ctx.fillStyle = '#9fd08a'; ctx.fillRect(x, hz, w, h);
      for (let i = 0; i < 7; i++) { const fx = x + (i * 0.41 % 1) * w, fy = hz + h * (0.05 + (i * 0.17 % 0.12)); ctx.fillStyle = [PAL.rose, PAL.butter, PAL.lilac][i % 3]; ctx.beginPath(); ctx.arc(fx, fy, 4, 0, 7); ctx.fill(); }
  }
  ctx.restore();
}

// A tilted polaroid with a drawn photo. drawInner(ctx, px, py, pw, ph) draws inside the photo area.
export function polaroid(ctx, cx, cy, w, h, angle, drawInner, caption, o = {}) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(angle);
  ctx.fillStyle = 'rgba(59,42,34,0.22)'; roundRect(ctx, -w / 2 + 3, -h / 2 + 6, w, h, 6); ctx.fill();
  ctx.fillStyle = '#fffdf8'; roundRect(ctx, -w / 2, -h / 2, w, h, 6); ctx.fill(); ctx.strokeStyle = 'rgba(90,61,49,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
  const pad = w * 0.07, ph = h - pad - (caption ? Math.max(26, h * 0.18) : pad);
  ctx.save(); ctx.beginPath(); ctx.rect(-w / 2 + pad, -h / 2 + pad, w - pad * 2, ph); ctx.clip();
  drawInner(ctx, -w / 2 + pad, -h / 2 + pad, w - pad * 2, ph);
  ctx.restore();
  ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.strokeRect(-w / 2 + pad, -h / 2 + pad, w - pad * 2, ph);
  if (caption) text(ctx, caption, 0, -h / 2 + pad + ph + (h / 2 - (-h / 2 + pad + ph)) / 2 - 1, { size: o.captionSize || Math.min(20, w * 0.09), color: PAL.cocoa, maxWidth: w - 16, weight: 800 });
  if (o.tape !== false) { ctx.fillStyle = 'rgba(255,217,122,0.75)'; ctx.save(); ctx.translate(0, -h / 2); ctx.rotate(-angle * 1.6 + 0.05); ctx.fillRect(-w * 0.18, -9, w * 0.36, 18); ctx.restore(); }
  if (o.pin) { ctx.fillStyle = o.pin; ctx.beginPath(); ctx.arc(0, -h / 2 + 8, 7, 0, 7); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.stroke(); }
  ctx.restore();
}

// Photo of a dog at a given time (renders it at the age it was then).
// o.fam: draw the dog with its new family + their home. People keep a fixed size, so a puppy visibly grows
// from letter to letter. o.members: indices of the family members in the photo. o.facing: dog facing.
const OUTDOOR = new Set(['garden', 'park', 'field', 'beach', 'canal', 'snow']);
export const DOG_PER_PERSON = 0.6; // dog scale relative to person scale (adult retriever ~ hip height)
export function dogPhoto(ctx, dog, at, scene, pose, x, y, w, h, t = 0, o = {}) {
  sceneBg(ctx, scene, x, y, w, h, t, o.fam ? o.fam.home + ':' + o.fam.id : 'house');
  const fam = o.framing === 'family' || !o.framing ? o.fam : null;
  const exp = o.expression || (pose === 'sleep' ? 'sleepy' : stageOf(dog, at).id === 'senior' ? 'blissful' : 'happy');
  if (!fam) {
    if (o.framing === 'close') { // close-up portrait: the dog fills the frame, face to the camera when the pose allows
      const fv = FRONT_POSES.has(pose) && pose !== 'sleep';
      drawDogFit(ctx, dog, x - w * 0.02, y + h * 0.06, w * 1.04, h * 1.0, { now: at, pose, t, expression: exp, tailWag: 0.9, view: fv ? 'front' : 'side', facing: o.facing ?? -1, key: o.key, blend: false, fill: 1.0, footPad: -h * 0.04 });
    } else {
      drawDogFit(ctx, dog, x + w * 0.06, y + h * 0.08, w * 0.88, h * 0.86, { now: at, pose, t, expression: exp, tailWag: 0.9, facing: o.facing ?? 1, key: o.key, blend: false });
      // the family's other pets photobomb the solo shots
      const pets = o.fam?.pets || [];
      pets.slice(0, 2).forEach((pk, i) => drawPet(ctx, pk, x + w * (0.86 - i * 0.12), y + h * 0.97, Math.min(w, h) / 150, t + i));
    }
    return;
  }
  // family portrait: everyone in the photo (o.members, or the whole family with o.members === 'all'),
  // people at a fixed size so a puppy visibly grows; the dog in front, the family pets at its side
  const idx = o.members === 'all' ? fam.members.map((m, i) => i) : (o.members || [0]);
  const ms = [...new Set(idx.map(i => i % fam.members.length))].map(i => fam.members[i]).filter(Boolean);
  const n = ms.length, pets = fam.pets || [];
  const ps = Math.min(h * 0.78 / 165, w / (n * 50 + 150));
  if (OUTDOOR.has(scene)) drawHome(ctx, fam.home, x + w * 0.16, y + h * 0.6, h * 0.3 / 29);
  const feet = y + h * 0.93;
  const span = Math.min(w * 0.6, (n - 1) * 48 * ps), px0 = x + w * (n > 1 ? 0.64 : 0.74) - span / 2;
  ms.forEach((m, i) => drawPerson(ctx, m, n > 1 ? px0 + i * span / (n - 1) : px0, feet - (i % 2) * 5 * ps, ps, t + i, { wave: i === 0 }));
  const k = ps * DOG_PER_PERSON * 1.2 * (o.dogScale || 1); // a touch larger than life: the dog is the star of every photo
  const b = dogBounds(dog, { x: 0, y: 0, scale: k, now: at, pose, facing: 1, t: 0, blend: false });
  const dx = x + w * (n > 2 ? 0.3 : 0.36) - (b.x + b.w / 2), dyy = y + h * 0.99;
  pets.slice(0, 2).forEach((pk, i) => drawPet(ctx, pk, Math.min(x + w - 14, dx + b.x + b.w + (20 + i * 30) * ps), dyy - 2, ps * 0.9, t + i));
  drawDogG(ctx, dog, { x: Math.max(x + 6 - b.x, dx), y: dyy, scale: k, now: at, pose, t, expression: exp, tailWag: 0.9, facing: 1, key: o.key, blend: false });
}

// Progress ring with centered label.
export function ring(ctx, x, y, r, p, color = PAL.sage, label = null, o = {}) {
  ctx.save(); ctx.lineCap = 'round';
  ctx.lineWidth = o.lw || r * 0.28; ctx.strokeStyle = 'rgba(90,61,49,0.15)'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = color; ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.001, Math.min(1, p))); ctx.stroke();
  ctx.restore();
  if (label != null) text(ctx, label, x, y + 1, { size: o.size || r * 0.62, color: o.textColor || PAL.ink });
}

// Small rounded label chip. Returns its width.
export function chip(ctx, label, x, y, { color = PAL.mint, size = 15, h = 26, textColor = PAL.ink, ic = null, align = 'left' } = {}) {
  ctx.font = font(size); const w = ctx.measureText(label).width + 20 + (ic ? 20 : 0);
  const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  ctx.fillStyle = color; roundRect(ctx, x0, y, w, h, h / 2); ctx.fill(); ctx.strokeStyle = 'rgba(90,61,49,0.45)'; ctx.lineWidth = 1.5; ctx.stroke();
  if (ic) icon(ctx, ic, x0 + 15, y + h / 2, h * 0.6);
  text(ctx, label, x0 + w / 2 + (ic ? 10 : 0), y + h / 2 + 1, { size, color: textColor });
  return w;
}

export function tick(ctx, x, y, ok, r = 14, p = 0) {
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.fillStyle = ok ? PAL.sage : PAL.cream; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  if (ok) { ctx.strokeStyle = '#2f5d36'; ctx.lineWidth = r * 0.3; ctx.beginPath(); ctx.moveTo(x - r * 0.45, y); ctx.lineTo(x - r * 0.1, y + r * 0.38); ctx.lineTo(x + r * 0.5, y - r * 0.4); ctx.stroke(); }
  else if (p > 0) { ctx.strokeStyle = PAL.butter; ctx.lineWidth = r * 0.35; ctx.beginPath(); ctx.arc(x, y, r * 0.55, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); ctx.stroke(); }
  ctx.restore();
}

export function letterPaper(ctx, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(59,42,34,0.2)'; roundRect(ctx, x + 4, y + 8, w, h, 10); ctx.fill();
  ctx.fillStyle = '#fffaf0'; roundRect(ctx, x, y, w, h, 10); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.strokeStyle = 'rgba(122,170,210,0.35)'; ctx.lineWidth = 1.2;
  for (let yy = y + 60; yy < y + h - 14; yy += 27) { ctx.beginPath(); ctx.moveTo(x + 16, yy); ctx.lineTo(x + w - 16, yy); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(239,138,106,0.45)'; ctx.beginPath(); ctx.moveTo(x + 40, y + 8); ctx.lineTo(x + 40, y + h - 8); ctx.stroke();
  ctx.restore();
}

export function envelope(ctx, x, y, w, h, open = false, color = '#fff4e0') {
  ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2;
  ctx.fillStyle = color; roundRect(ctx, x, y, w, h, 4); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y + 2); ctx.lineTo(x + w / 2, open ? y - h * 0.5 : y + h * 0.55); ctx.lineTo(x + w, y + 2); ctx.stroke();
  ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.arc(x + w / 2, y + h * 0.55, Math.min(w, h) * 0.13, 0, 7); ctx.fill();
  ctx.restore();
}

// ---------- the "Grew up!" card ----------
// card: { dogId, from, to, at }. Draws before/after portraits of the dog at both ages.
export function beforeTime(dog, card) {
  const fromSt = STAGES.find(s => s.id === card.from) || STAGES[0];
  const toSt = STAGES.find(s => s.id === card.to) || STAGES[1];
  // "then" = when you first met (if that was during the earlier stage), else early in that stage
  const start = dog.birthAt + (fromSt.fromMonths + (fromSt.fromMonths === 0 ? 1.2 : 1.5)) * MS_PER_DOG_MONTH;
  const end = dog.birthAt + (toSt.fromMonths - 1) * MS_PER_DOG_MONTH;
  if (dog.arrivedAt && dog.arrivedAt < end) return Math.max(start, dog.arrivedAt);
  const m = Math.max(fromSt.fromMonths + 1.5, Math.min(toSt.fromMonths - 2, fromSt.fromMonths + (toSt.fromMonths - fromSt.fromMonths) * 0.3));
  return dog.birthAt + m * MS_PER_DOG_MONTH;
}
// The growth moment: the dog sits by a door frame; it starts at its old size, a pencil mark records its height,
// then it grows (the renderer ages it smoothly) up to today's size and a second mark goes on the frame.
// el = seconds since the card appeared (drives the animation). Same pose + facing at both ages, one shared scale.
export function drawGrewUp(ctx, dog, card, x, y, w, h, t, now, el = 99) {
  const before = beforeTime(dog, card);
  const toSt = STAGES.find(s => s.id === card.to) || stageOf(dog, now);
  const fromSt = STAGES.find(s => s.id === card.from) || STAGES[0];
  const ez = u => 1 - Math.pow(1 - Math.max(0, Math.min(1, u)), 3);
  const grow = ez((el - 0.9) / 1.8), done = el > 2.8;
  ctx.save(); ctx.beginPath(); roundRect(ctx, x, y, w, h, 18); ctx.clip();
  // room: soft wallpaper + floorboards
  const fy = y + h * 0.86;
  const gw = ctx.createLinearGradient(0, y, 0, fy); gw.addColorStop(0, '#fff1dc'); gw.addColorStop(1, '#fbdcb8');
  ctx.fillStyle = gw; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(239,138,106,0.10)'; for (let i = 0; i < 12; i++) ctx.fillRect(x + i * w / 12, y, w / 24, fy - y);
  ctx.fillStyle = '#d6a878'; ctx.fillRect(x, fy, w, h); ctx.fillStyle = '#c3925f'; ctx.fillRect(x, fy - 4, w, 6);
  // door frame with a growth chart
  const dx0 = x + w * 0.1, dw = w * 0.13, dtop = y + 14;
  ctx.fillStyle = '#e8c49a'; ctx.fillRect(dx0 + dw, dtop + 10, w * 0.12, fy - dtop - 10); // the open doorway (hall beyond)
  ctx.fillStyle = 'rgba(90,61,49,0.12)'; ctx.fillRect(dx0 + dw, dtop + 10, w * 0.12, fy - dtop - 10);
  ctx.fillStyle = '#f7ead6'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
  ctx.fillRect(dx0, dtop, dw, fy - dtop); ctx.strokeRect(dx0, dtop, dw, fy - dtop);
  ctx.fillRect(dx0, dtop, dw + w * 0.16, 14); ctx.strokeRect(dx0, dtop, dw + w * 0.16, 14);
  // ruler ticks
  ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.lineWidth = 1.5;
  for (let yy = fy - 12, k = 0; yy > dtop + 20; yy -= 12, k++) { ctx.beginPath(); ctx.moveTo(dx0 + dw - (k % 4 ? 8 : 16), yy); ctx.lineTo(dx0 + dw, yy); ctx.stroke(); }
  // the dog: one scale for both ages (fitted to today's size), same sit pose, facing the frame
  const facing = -1, key = 'grew_' + dog.id;
  const bNow = dogBounds(dog, { x: 0, y: 0, scale: 1, now, pose: 'sit', facing, t: 0, blend: false });
  const sc = Math.min((w * 0.5) / bNow.w, (fy - y - 46) / bNow.h);
  const at = before + (now - before) * grow;
  const cx = x + w * 0.62;
  const place = when => { const b = dogBounds(dog, { x: 0, y: 0, scale: sc, now: when, pose: 'sit', facing, t: 0, blend: false }); return { x: cx - (b.x + b.w / 2), top: fy + b.y, b }; };
  const pB = place(before), pN = place(now), pA = place(at);
  // pencil marks (old one from the start, new one once grown)
  const mark = (my, label, col, a) => {
    ctx.save(); ctx.globalAlpha = a;
    ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(dx0 + 4, my); ctx.lineTo(dx0 + dw + 8, my); ctx.stroke();
    ctx.setLineDash([5, 5]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(dx0 + dw + 8, my); ctx.lineTo(pB.x + pB.b.x - 4, my); ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
    ctx.save(); ctx.globalAlpha = a; ctx.translate(dx0 + dw + 12, my - 11); ctx.rotate(-0.04);
    text(ctx, label, 0, 0, { size: 14, color: col, align: 'left', stroke: { color: '#fff6ea', width: 4 } }); ctx.restore();
  };
  mark(pB.top, `${fromSt.label}`, '#8a6a4a', Math.min(1, el * 3));
  if (grow > 0.98) mark(pN.top, `${toSt.label}!`, PAL.coral, Math.min(1, (el - 2.7) * 3));
  // growth arrow between the marks
  if (done && pB.top - pN.top > 16) {
    const ax = dx0 - 12, a = Math.min(1, (el - 2.8) * 3);
    ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = PAL.coral; ctx.fillStyle = PAL.coral; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(ax, pB.top); ctx.lineTo(ax, pN.top + 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ax - 7, pN.top + 10); ctx.lineTo(ax, pN.top); ctx.lineTo(ax + 7, pN.top + 10); ctx.fill(); ctx.restore();
  }
  // ghost of the old size while growing
  if (grow > 0 && grow < 1) { ctx.save(); ctx.globalAlpha = 0.25 * (1 - grow); drawDog(ctx, dog, { x: pB.x, y: fy, scale: sc, now: before, pose: 'sit', t, expression: 'happy', tailWag: 0.5, facing, key: key + 'g', blend: false, shadow: false }); ctx.restore(); }
  const squash = grow > 0 && grow < 1 ? 1 + Math.sin(grow * Math.PI * 6) * 0.03 : 1;
  ctx.save(); ctx.translate(pA.x, fy); ctx.scale(1 / squash, squash); ctx.translate(-pA.x, -fy);
  drawDogG(ctx, dog, { x: pA.x, y: fy, scale: sc, now: at, pose: 'sit', t, expression: done ? 'excited' : grow > 0 ? 'curious' : 'happy', tailWag: done ? 1 : 0.6, facing, key, blend: false, lookAt: done ? null : { x: dx0, y: pA.top } });
  ctx.restore();
  if (grow > 0 && grow < 1 && Math.floor(el * 8) % 2 === 0) { // little growth sparkles
    for (let i = 0; i < 3; i++) icon(ctx, 'sparkle', cx + Math.sin(el * 9 + i * 2) * pN.b.w * 0.5, pA.top + 10 + i * 30, 16, PAL.butter);
  }
  // the old photo, pinned in the corner for comparison
  const ph = Math.min(120, h * 0.34), pw = ph * 0.86;
  polaroid(ctx, x + w - pw / 2 - 12, y + ph / 2 + 14, pw, ph, 0.08, (c, px, py, pw2, ph2) => {
    sceneBg(c, 'kennel', px, py, pw2, ph2, t);
    drawDogFit(c, dog, px + 4, py + 6, pw2 - 8, ph2 - 8, { now: before, pose: 'sit', t, facing, expression: 'happy', key: key + 'p', blend: false, fill: 0.9 });
  }, 'then', { captionSize: 12, pin: PAL.sky, tape: false });
  ctx.restore();
  ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, x, y, w, h, 18); ctx.stroke();
  return { fromSt, toSt, grow, ratio: pN.b.h / Math.max(1, pB.b.h) };
}
