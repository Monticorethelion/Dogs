// Shared drawing helpers for fostering: dog fitting, photo scenes, polaroids, rings, chips, particles, grew-up card.
import { PAL, font, text, roundRect, icon, wrapText } from '../ui.js';
import { drawDog, dogBounds } from '../dog/render.js';
import { stageOf } from '../state.js';
import { STAGES, MS_PER_DOG_MONTH } from '../config.js';
import { drawHome, drawPerson } from './people.js';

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
  drawDog(ctx, dog, { x: pl.x, y: pl.y, scale: pl.scale, now, facing: o.facing ?? 1, pose: o.pose || 'sit', t: o.t || 0,
    expression: o.expression || 'happy', tailWag: o.tailWag ?? 0.6, view: o.view || 'side', lookAt: o.lookAt || null, dirty: o.dirty || 0,
    key: o.key, blend: o.blend, accessory: o.accessory });
  return pl.scale;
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
export function sceneBg(ctx, scene, x, y, w, h, t = 0) {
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
    case 'snow':
      ctx.fillStyle = g('#cfe0ee', '#f6fbff'); ctx.fillRect(x, y, w, h); ctx.fillStyle = '#ffffff'; ctx.fillRect(x, hz, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; for (let i = 0; i < 16; i++) { ctx.beginPath(); ctx.arc(x + (i * 0.618 % 1) * w, y + ((i * 0.37 + t * 0.05) % 1) * h, 2.5, 0, 7); ctx.fill(); }
      break;
    case 'sofa': {
      ctx.fillStyle = g('#f6d9b8', '#f0c9a0'); ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; for (let i = 0; i < 8; i++) ctx.fillRect(x + i * w / 8, y, w / 16, h * 0.6);
      ctx.fillStyle = '#b8835a'; ctx.fillRect(x, y + h * 0.8, w, h * 0.2);
      ctx.fillStyle = '#7fa7c9'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2;
      roundRect(ctx, x + w * 0.05, y + h * 0.32, w * 0.9, h * 0.32, 14); ctx.fill(); ctx.stroke();
      roundRect(ctx, x + w * 0.02, y + h * 0.55, w * 0.96, h * 0.25, 12); ctx.fill(); ctx.stroke();
      ctx.fillStyle = PAL.butter; roundRect(ctx, x + w * 0.1, y + h * 0.42, w * 0.18, h * 0.16, 8); ctx.fill(); ctx.stroke();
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
  sceneBg(ctx, scene, x, y, w, h, t);
  const fam = o.fam;
  if (!fam) {
    drawDogFit(ctx, dog, x + w * 0.06, y + h * 0.08, w * 0.88, h * 0.86, { now: at, pose, t, expression: o.expression || 'happy', tailWag: 0.9, facing: o.facing ?? 1, key: o.key, blend: false });
    return;
  }
  const ps = Math.min(h * 0.8 / 165, w / 260);
  if (OUTDOOR.has(scene)) drawHome(ctx, fam.home, x + w * 0.2, y + h * 0.6, h * 0.3 / 29);
  const ms = [...new Set((o.members || [0]).map(i => i % fam.members.length))].map(i => fam.members[i]).filter(Boolean);
  const feet = y + h * 0.95;
  ms.forEach((m, i) => drawPerson(ctx, m, x + w * (ms.length > 1 ? 0.66 + i * 0.2 : 0.76), feet - 6 - i * 4, ps, t + i, { wave: i === 0 }));
  const k = ps * DOG_PER_PERSON;
  const b = dogBounds(dog, { x: 0, y: 0, scale: k, now: at, pose, facing: 1, t: 0, blend: false });
  const dx = x + w * (ms.length > 1 ? 0.34 : 0.4) - (b.x + b.w / 2);
  drawDog(ctx, dog, { x: Math.max(x + 6 - b.x, dx), y: feet, scale: k, now: at, pose, t, expression: o.expression || 'happy', tailWag: 0.9, facing: 1, key: o.key, blend: false });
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
  if (ok) { ctx.strokeStyle = PAL.white; ctx.lineWidth = r * 0.3; ctx.beginPath(); ctx.moveTo(x - r * 0.45, y); ctx.lineTo(x - r * 0.1, y + r * 0.38); ctx.lineTo(x + r * 0.5, y - r * 0.4); ctx.stroke(); }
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
  const m = Math.max(fromSt.fromMonths + 1.5, Math.min(toSt.fromMonths - 2, fromSt.fromMonths + (toSt.fromMonths - fromSt.fromMonths) * 0.3));
  return dog.birthAt + m * MS_PER_DOG_MONTH;
}
export function drawGrewUp(ctx, dog, card, x, y, w, h, t, now) {
  const before = beforeTime(dog, card);
  const toSt = STAGES.find(s => s.id === card.to) || stageOf(dog, now);
  const fromSt = STAGES.find(s => s.id === card.from) || STAGES[0];
  // sunburst
  ctx.save(); ctx.translate(x + w / 2, y + h * 0.5);
  ctx.rotate(t * 0.2);
  for (let i = 0; i < 16; i++) { ctx.fillStyle = i % 2 ? 'rgba(255,217,122,0.35)' : 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, w * 0.6, i * Math.PI / 8, (i + 1) * Math.PI / 8); ctx.fill(); }
  ctx.restore();
  // two polaroids side by side; both dogs drawn at ONE scale (fitted to the grown-up) so the size change is the payoff
  const bw = w * 0.46, bh = Math.min(h * 0.86, bw * 1.12), by = y + (h - bh) / 2 - h * 0.04;
  const pad = bw * 0.07, iw = bw - pad * 2, ih = bh - pad - Math.max(26, bh * 0.18);
  const facing = 1, key = 'grew_' + dog.id;
  const bA = dogBounds(dog, { x: 0, y: 0, scale: 1, now, pose: 'sit', facing, t: 0, blend: false });
  const sc = Math.min((iw - 16) / bA.w, (ih * 0.8) / bA.h);
  const snap = (c, at, px, py, pw, ph, exp, k2) => {
    const b = dogBounds(dog, { x: 0, y: 0, scale: sc, now: at, pose: 'sit', facing, t: 0, blend: false });
    drawDog(c, dog, { x: px + pw / 2 - (b.x + b.w / 2), y: py + ph - 8, scale: sc, now: at, pose: 'sit', t, expression: exp, tailWag: 0.8, facing, key: key + k2, blend: false });
  };
  polaroid(ctx, x + w * 0.25, by + bh / 2, bw, bh, -0.05, (c, px, py, pw, ph) => {
    sceneBg(c, 'kennel', px, py, pw, ph, t); snap(c, before, px, py, pw, ph, 'happy', 'a');
  }, fromSt.label, { captionSize: 17 });
  polaroid(ctx, x + w * 0.75, by + bh / 2, bw, bh, 0.04, (c, px, py, pw, ph) => {
    sceneBg(c, 'kennel', px, py, pw, ph, t); snap(c, now, px, py, pw, ph, 'excited', 'b');
  }, toSt.label, { captionSize: 17 });
  // arrow
  ctx.save(); ctx.translate(x + w / 2, by + bh / 2 + 10 + Math.sin(t * 4) * 3);
  ctx.fillStyle = PAL.coral; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(-16, -8); ctx.lineTo(4, -8); ctx.lineTo(4, -17); ctx.lineTo(20, 0); ctx.lineTo(4, 17); ctx.lineTo(4, 8); ctx.lineTo(-16, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  return { fromSt, toSt };
}
