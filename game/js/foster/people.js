// Procedural people for fostering: family members, the rescue coordinator (Mari), little pets, home icons.
// All original, soft rounded "hand-drawn" style using the shared palette.
import { PAL, roundRect, font } from '../ui.js';

const INK = PAL.cocoa;
function shade(hex, k) { // k<0 darker, k>0 lighter
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function blob(ctx, x, y, rx, ry, fill, stroke = INK, lw = 2.5) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.stroke(); }
}

// Head with hair and face. (cx,cy) head centre, r radius.
export function drawHead(ctx, cx, cy, r, m, t = 0, o = {}) {
  const hc = m.hc || '#6b4128', lw = Math.max(1.5, r * 0.09);
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // back hair
  ctx.fillStyle = hc; ctx.strokeStyle = INK; ctx.lineWidth = lw;
  if (m.hair === 'long') { roundRect(ctx, cx - r * 1.08, cy - r * 0.6, r * 2.16, r * 2.0, r * 0.7); ctx.fill(); ctx.stroke(); }
  if (m.hair === 'bob') { roundRect(ctx, cx - r * 1.12, cy - r * 0.7, r * 2.24, r * 1.6, r * 0.6); ctx.fill(); ctx.stroke(); }
  if (m.hair === 'pony') { const sw = Math.sin(t * 3) * r * 0.15; ctx.beginPath(); ctx.ellipse(cx + r * 0.95 + sw, cy + r * 0.1, r * 0.32, r * 0.7, 0.4, 0, 7); ctx.fill(); ctx.stroke(); }
  if (m.hair === 'bun') { blob(ctx, cx, cy - r * 1.05, r * 0.45, r * 0.4, hc, INK, lw); }
  if (m.hair === 'afro') { blob(ctx, cx, cy - r * 0.2, r * 1.35, r * 1.25, hc, INK, lw); }
  if (m.hair === 'curly') for (let i = 0; i < 9; i++) { const a = Math.PI * (0.95 + i * 0.137); blob(ctx, cx + Math.cos(a) * r * 1.0, cy + Math.sin(a) * r * 0.95, r * 0.36, r * 0.36, hc, null); }
  // ears + face
  blob(ctx, cx - r * 0.98, cy + r * 0.08, r * 0.2, r * 0.26, m.skin, INK, lw);
  blob(ctx, cx + r * 0.98, cy + r * 0.08, r * 0.2, r * 0.26, m.skin, INK, lw);
  blob(ctx, cx, cy, r, r * 1.02, m.skin, INK, lw);
  // front hair
  ctx.fillStyle = hc;
  if (m.hair === 'short' || m.hair === 'pony' || m.hair === 'bun' || m.hair === 'long' || m.hair === 'bob') {
    ctx.beginPath(); ctx.moveTo(cx - r * 1.02, cy - r * 0.05);
    ctx.bezierCurveTo(cx - r * 1.1, cy - r * 1.25, cx + r * 1.1, cy - r * 1.25, cx + r * 1.02, cy - r * 0.05);
    ctx.quadraticCurveTo(cx + r * 0.7, cy - r * 0.55, cx + r * 0.1, cy - r * 0.5);
    ctx.quadraticCurveTo(cx - r * 0.5, cy - r * 0.62, cx - r * 1.02, cy - r * 0.05);
    ctx.fill(); ctx.stroke();
  } else if (m.hair === 'spiky') {
    ctx.beginPath(); ctx.moveTo(cx - r, cy - r * 0.2);
    for (let i = 0; i <= 6; i++) { const xx = cx - r + i * r / 3; ctx.lineTo(xx, cy - r * (i % 2 ? 1.5 : 0.75)); }
    ctx.lineTo(cx + r, cy - r * 0.2); ctx.quadraticCurveTo(cx, cy - r * 0.6, cx - r, cy - r * 0.2); ctx.fill(); ctx.stroke();
  } else if (m.hair === 'curly' || m.hair === 'afro') {
    for (let i = 0; i < 5; i++) blob(ctx, cx - r * 0.65 + i * r * 0.33, cy - r * 0.72 + (i % 2) * r * 0.1, r * 0.3, r * 0.28, hc, null);
  } else if (m.hair === 'bald') {
    blob(ctx, cx - r * 0.95, cy - r * 0.25, r * 0.22, r * 0.35, hc, null); blob(ctx, cx + r * 0.95, cy - r * 0.25, r * 0.22, r * 0.35, hc, null);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(cx - r * 0.3, cy - r * 0.6, r * 0.25, r * 0.12, -0.4, 0, 7); ctx.fill();
  }
  // face
  const blink = (Math.sin(t * 1.3 + r) > 0.985) ? 0.15 : 1;
  const ey = cy + r * 0.05, ex = r * 0.36;
  ctx.fillStyle = PAL.ink;
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + sx * ex, ey, r * 0.1, r * 0.13 * blink, 0, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + sx * ex + r * 0.03, ey - r * 0.04, r * 0.035, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(239,122,122,0.35)';
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + sx * r * 0.6, cy + r * 0.35, r * 0.18, r * 0.11, 0, 0, 7); ctx.fill(); }
  if (o.freckles) { ctx.fillStyle = 'rgba(150,80,40,0.55)'; for (const [fx, fy] of [[-0.62, 0.22], [-0.5, 0.3], [-0.68, 0.34], [0.62, 0.22], [0.5, 0.3], [0.68, 0.34]]) { ctx.beginPath(); ctx.arc(cx + fx * r, cy + fy * r, r * 0.035, 0, 7); ctx.fill(); } }
  // mouth
  ctx.strokeStyle = PAL.ink; ctx.lineWidth = lw * 0.9;
  const talk = o.talking ? Math.abs(Math.sin(t * 13)) : 0;
  if (talk > 0.2) { ctx.fillStyle = '#8a3b3b'; ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.45, r * 0.16, r * 0.12 * talk + r * 0.04, 0, 0, 7); ctx.fill(); ctx.stroke(); }
  else { ctx.beginPath(); ctx.arc(cx, cy + r * 0.3, r * 0.22, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke(); }
  // accessories
  if (m.acc === 'beard') { ctx.fillStyle = m.hc; ctx.beginPath(); ctx.moveTo(cx - r * 0.9, cy + r * 0.15); ctx.quadraticCurveTo(cx, cy + r * 1.55, cx + r * 0.9, cy + r * 0.15); ctx.quadraticCurveTo(cx, cy + r * 0.75, cx - r * 0.9, cy + r * 0.15); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy + r * 0.5, r * 0.15, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); }
  if (m.acc === 'glasses' || o.glasses) {
    ctx.strokeStyle = o.glassColor || PAL.ink; ctx.lineWidth = lw;
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + sx * ex, ey, r * 0.26, 0, 7); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(cx - ex + r * 0.26, ey); ctx.lineTo(cx + ex - r * 0.26, ey); ctx.stroke();
  }
  if (m.acc === 'hat') {
    ctx.fillStyle = m.top; ctx.strokeStyle = INK; ctx.lineWidth = lw;
    ctx.beginPath(); ctx.moveTo(cx - r * 1.05, cy - r * 0.35); ctx.bezierCurveTo(cx - r, cy - r * 1.45, cx + r, cy - r * 1.45, cx + r * 1.05, cy - r * 0.35); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx + r * 0.6, cy - r * 0.38, r * 0.75, r * 0.14, 0, 0, 7); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

// Full-body person, feet at (x,y). m from data/families.js.
export function drawPerson(ctx, m, x, y, s = 1, t = 0, o = {}) {
  const kid = m.age === 'kid', elder = m.age === 'elder';
  const legH = (kid ? 30 : 48) * s, torsoH = (kid ? 34 : elder ? 50 : 54) * s, torsoW = (kid ? 34 : 46) * s, r = (kid ? 21 : 24) * s;
  const bob = Math.sin(t * (kid ? 5 : 2.4) + x * 0.05) * (kid ? 2.2 : 1.2) * s;
  const lw = Math.max(1.5, 2.6 * s);
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.fillStyle = 'rgba(59,42,34,0.16)'; ctx.beginPath(); ctx.ellipse(x, y, torsoW * 0.7, 6 * s, 0, 0, 7); ctx.fill();
  // legs
  const pants = m.pants || (kid ? '#4b6fa8' : elder ? '#6f6258' : '#3f4a66');
  ctx.fillStyle = pants; ctx.strokeStyle = INK; ctx.lineWidth = lw;
  for (const sx of [-1, 1]) { roundRect(ctx, x + sx * torsoW * 0.22 - 7 * s, y - legH - 2 * s + bob * 0.3, 14 * s, legH, 6 * s); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = '#5a3d31';
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(x + sx * torsoW * 0.22 + sx * 3 * s, y - 3 * s, 10 * s, 5.5 * s, 0, 0, 7); ctx.fill(); ctx.stroke(); }
  // torso
  const ty = y - legH + bob;
  ctx.fillStyle = m.top;
  ctx.beginPath(); ctx.moveTo(x - torsoW * 0.42, ty - torsoH); ctx.lineTo(x + torsoW * 0.42, ty - torsoH);
  ctx.quadraticCurveTo(x + torsoW * 0.58, ty - torsoH * 0.4, x + torsoW * 0.5, ty);
  ctx.lineTo(x - torsoW * 0.5, ty); ctx.quadraticCurveTo(x - torsoW * 0.58, ty - torsoH * 0.4, x - torsoW * 0.42, ty - torsoH);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; roundRect(ctx, x - torsoW * 0.3, ty - torsoH + 4 * s, torsoW * 0.25, torsoH * 0.5, 6 * s); ctx.fill();
  // arms
  const sh = ty - torsoH + 8 * s;
  for (const sx of [-1, 1]) {
    const waving = o.wave && sx === (o.waveSide || 1);
    const hug = o.hug;
    let ax, ay;
    if (waving) { const a = -Math.PI / 2 + Math.sin(t * 8) * 0.45 + sx * 0.35; ax = x + sx * torsoW * 0.45 + Math.cos(a) * 34 * s; ay = sh + Math.sin(a) * 34 * s; }
    else if (hug) { ax = x + sx * torsoW * 0.15; ay = sh + torsoH * 0.6; }
    else { ax = x + sx * (torsoW * 0.62); ay = sh + (kid ? 30 : 40) * s; }
    ctx.strokeStyle = INK; ctx.lineWidth = 12 * s + lw * 2; ctx.beginPath(); ctx.moveTo(x + sx * torsoW * 0.42, sh); ctx.lineTo(ax, ay); ctx.stroke();
    ctx.strokeStyle = m.top; ctx.lineWidth = 12 * s; ctx.beginPath(); ctx.moveTo(x + sx * torsoW * 0.42, sh); ctx.lineTo(ax, ay); ctx.stroke();
    blob(ctx, ax, ay, 6.5 * s, 6.5 * s, m.skin, INK, lw);
  }
  // neck + head
  ctx.fillStyle = m.skin; ctx.fillRect(x - 5 * s, ty - torsoH - 8 * s, 10 * s, 10 * s);
  drawHead(ctx, x, ty - torsoH - r * 0.88, r, m, t, o);
  ctx.restore();
  return { headY: ty - torsoH - r * 0.88, top: ty - torsoH - r * 2.1 };
}

// Family group portrait centred at (x, y=feet line). Returns width used.
export function drawFamily(ctx, fam, x, y, s = 1, t = 0, o = {}) {
  const ms = [...fam.members].sort((a, b) => (a.age === 'kid') - (b.age === 'kid'));
  const gap = 44 * s;
  const adults = ms.filter(m => m.age !== 'kid'), kids = ms.filter(m => m.age === 'kid');
  const order = [];
  adults.forEach((m, i) => (i % 2 ? order.push(m) : order.unshift(m)));
  kids.forEach((m, i) => (i % 2 ? order.push(m) : order.unshift(m)));
  const total = (order.length - 1) * gap;
  order.forEach((m, i) => drawPerson(ctx, m, x - total / 2 + i * gap, y + (m.age === 'kid' ? 4 * s : 0), s, t + i * 0.7, { wave: o.wave && i % 2 === 0, waveSide: i < order.length / 2 ? -1 : 1 }));
  let px = x + total / 2 + 34 * s;
  for (const pet of fam.pets) { drawPet(ctx, pet, px, y + 2 * s, s * 0.9, t); px += 34 * s; }
  return total + 60 * s;
}

export function drawPet(ctx, kind, x, y, s = 1, t = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.lineJoin = 'round'; ctx.lineWidth = 2.4; ctx.strokeStyle = INK;
  if (kind === 'cat') {
    const c = '#8d8d96';
    ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(12, -8); ctx.quadraticCurveTo(28 + Math.sin(t * 2) * 4, -30, 22, -36); ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 3; ctx.strokeStyle = c; ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
    blob(ctx, 0, -12, 15, 13, c); blob(ctx, 0, -32, 12, 11, c);
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sx * 11, -36); ctx.lineTo(sx * 9, -48); ctx.lineTo(sx * 2, -41); ctx.closePath(); ctx.fillStyle = c; ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = PAL.ink; for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * 4.5, -33, 1.8, 2.6, 0, 0, 7); ctx.fill(); }
    ctx.fillStyle = PAL.rose; ctx.beginPath(); ctx.arc(0, -29, 1.8, 0, 7); ctx.fill();
  } else if (kind === 'rabbit') {
    const c = '#f1ebe4';
    blob(ctx, 0, -10, 14, 11, c); blob(ctx, 8, -24, 10, 9, c);
    for (const dx of [4, 11]) { ctx.beginPath(); ctx.ellipse(dx, -40, 3.5, 11, 0.1, 0, 7); ctx.fillStyle = c; ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(12, -25, 1.8, 0, 7); ctx.fill();
    blob(ctx, -13, -9, 4, 4, '#fff');
  } else { // a small resident dog
    const c = '#b07a4a';
    blob(ctx, 0, -12, 17, 11, c); blob(ctx, 14, -26, 10, 9, c);
    ctx.fillStyle = shade(c, -0.3); ctx.beginPath(); ctx.ellipse(8, -24, 4, 8, 0.3, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(17, -27, 1.8, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(24, -24, 2.4, 0, 7); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-15, -14); ctx.quadraticCurveTo(-24, -24 + Math.sin(t * 10) * 5, -22, -30); ctx.stroke();
  }
  ctx.restore();
}

// Mari, the Hazelbrook Rescue foster coordinator: curly auburn hair, green headscarf, round glasses,
// freckles, mustard cardigan with a paw badge, holding a clipboard. (x,y) = bottom centre of the bust.
export const MARI = { skin: '#f3c9a6', hair: 'curly', hc: '#b5532f', top: '#e7b544' };
export function drawCoordinator(ctx, x, y, s = 1, t = 0, o = {}) {
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const bob = Math.sin(t * 2) * 2 * s + (o.bounce || 0) * s;
  const lw = 3 * s;
  ctx.translate(x, y + bob);
  // body / cardigan
  ctx.strokeStyle = INK; ctx.lineWidth = lw;
  ctx.fillStyle = MARI.top;
  ctx.beginPath(); ctx.moveTo(-120 * s, 0); ctx.quadraticCurveTo(-118 * s, -120 * s, -60 * s, -140 * s); ctx.lineTo(60 * s, -140 * s);
  ctx.quadraticCurveTo(118 * s, -120 * s, 120 * s, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  // shirt V + collar
  ctx.fillStyle = '#fffaf2'; ctx.beginPath(); ctx.moveTo(-34 * s, -140 * s); ctx.lineTo(0, -62 * s); ctx.lineTo(34 * s, -140 * s); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#7cc0a0'; ctx.beginPath(); ctx.moveTo(-30 * s, -140 * s); ctx.lineTo(0, -104 * s); ctx.lineTo(30 * s, -140 * s); ctx.lineTo(0, -126 * s); ctx.closePath(); ctx.fill(); ctx.stroke();
  // buttons + knit texture
  ctx.fillStyle = PAL.terracotta; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-8 * s, (-44 + i * 18) * s, 4.5 * s, 0, 7); ctx.fill(); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(90,61,49,0.22)'; ctx.lineWidth = 2 * s;
  for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo((-100 + i * 6) * s, (-10 - i * 18) * s); ctx.lineTo((-60 + i * 4) * s, (-6 - i * 18) * s); ctx.stroke(); }
  // name badge with paw (game font, sized to fit the name)
  ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.8;
  ctx.font = font(12 * s); const nw = ctx.measureText('MARI').width;
  const bw = 30 * s + nw, bx = 30 * s, by = -112 * s;
  ctx.fillStyle = PAL.white; roundRect(ctx, bx, by, bw, 30 * s, 8 * s); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PAL.coral;
  const pcx = bx + 12 * s, pcy = by + 18 * s;
  ctx.beginPath(); ctx.ellipse(pcx, pcy, 5.5 * s, 4.5 * s, 0, 0, 7); ctx.fill();
  for (const [px, py] of [[-5.5, -6], [-2, -9], [2, -9], [5.5, -6]]) { ctx.beginPath(); ctx.arc(pcx + px * s, pcy + py * s, 2 * s, 0, 7); ctx.fill(); }
  ctx.fillStyle = PAL.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText('MARI', bx + 22 * s, by + 16 * s);
  // clipboard arm
  if (!o.wave) {
    ctx.save(); ctx.translate(-70 * s, -40 * s); ctx.rotate(-0.12);
    ctx.fillStyle = '#b9864f'; ctx.strokeStyle = INK; ctx.lineWidth = lw; roundRect(ctx, -36 * s, -54 * s, 72 * s, 92 * s, 8 * s); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PAL.white; roundRect(ctx, -28 * s, -44 * s, 56 * s, 74 * s, 4 * s); ctx.fill();
    ctx.strokeStyle = 'rgba(90,61,49,0.4)'; ctx.lineWidth = 2 * s; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-20 * s, (-30 + i * 13) * s); ctx.lineTo(20 * s, (-30 + i * 13) * s); ctx.stroke(); }
    ctx.fillStyle = '#9aa3ad'; ctx.strokeStyle = INK; roundRect(ctx, -14 * s, -60 * s, 28 * s, 14 * s, 5 * s); ctx.fill(); ctx.stroke();
    ctx.restore();
    blob(ctx, -40 * s, -30 * s, 13 * s, 12 * s, MARI.skin, INK, lw);
  } else {
    const a = Math.sin(t * 9) * 0.4;
    ctx.save(); ctx.translate(-92 * s, -120 * s); ctx.rotate(-0.5 + a);
    ctx.strokeStyle = INK; ctx.lineWidth = 30 * s + lw * 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -70 * s); ctx.stroke();
    ctx.strokeStyle = MARI.top; ctx.lineWidth = 30 * s; ctx.stroke();
    blob(ctx, 0, -84 * s, 15 * s, 16 * s, MARI.skin, INK, lw);
    ctx.restore();
  }
  // neck + head
  ctx.fillStyle = MARI.skin; ctx.strokeStyle = INK; ctx.lineWidth = lw;
  roundRect(ctx, -18 * s, -168 * s, 36 * s, 36 * s, 10 * s); ctx.fill();
  const hr = 62 * s, hy = -212 * s;
  // big curly hair back
  for (let i = 0; i < 14; i++) { const a = Math.PI * (0.85 + i * 0.1); blob(ctx, Math.cos(a) * hr * 1.05, hy + Math.sin(a) * hr * 1.0 + 6 * s, hr * 0.34, hr * 0.34, MARI.hc, INK, lw * 0.8); }
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) blob(ctx, sx * hr * (1.0 - k * 0.05), hy + hr * (0.25 + k * 0.32), hr * 0.3, hr * 0.28, MARI.hc, INK, lw * 0.8);
  drawHead(ctx, 0, hy, hr, { ...MARI, hair: 'none', acc: null }, t, { talking: o.talking, freckles: true, glasses: true, glassColor: '#3f6f9e' });
  // fringe curls
  for (let i = 0; i < 6; i++) blob(ctx, (-48 + i * 19) * s, hy - hr * 0.72 + (i % 2) * 5 * s, hr * 0.24, hr * 0.22, MARI.hc, null);
  // green headscarf band with knot
  ctx.fillStyle = '#5fa57a'; ctx.strokeStyle = INK; ctx.lineWidth = lw;
  ctx.beginPath(); ctx.moveTo(-hr * 1.0, hy - hr * 0.55); ctx.quadraticCurveTo(0, hy - hr * 1.25, hr * 1.0, hy - hr * 0.55);
  ctx.lineTo(hr * 0.95, hy - hr * 0.35); ctx.quadraticCurveTo(0, hy - hr * 1.02, -hr * 0.95, hy - hr * 0.35); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.7)'; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc((-40 + i * 20) * s, hy - hr * (0.78 + (i === 2 ? 0.06 : 0)), 3 * s, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#5fa57a';
  const kx = hr * 0.92, ky = hy - hr * 0.5, flap = Math.sin(t * 3) * 0.15;
  for (const a of [0.3 + flap, 0.9 - flap]) { ctx.save(); ctx.translate(kx, ky); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(18 * s, 0, 20 * s, 9 * s, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore(); }
  blob(ctx, kx, ky, 9 * s, 8 * s, '#4e9468', INK, lw);
  ctx.restore();
}

// Little home illustration for family cards.
// Half-width of a home drawing at scale 1 (for fitting big homes on screen).
export const HOME_HALF_W = { flat: 13, loft: 13, boat: 20, bungalow: 19, farm: 19, house: 16, cottage: 16 };
export function drawHome(ctx, kind, x, y, s = 1, o = {}) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = Math.min(2.2, 4.5 / s);
  const wall = { flat: '#d9a383', house: '#f3dfb8', farm: '#d9644a', cottage: '#ffffff', boat: '#5b84c9', bungalow: '#f0c98a', loft: '#a7a3b5' }[kind] || '#f3dfb8';
  const roof = { flat: '#8c5a46', house: '#c8644a', farm: '#7a3b2b', cottage: '#6a8fb5', boat: '#f2c14e', bungalow: '#9c5b3a', loft: '#5a5670' }[kind] || PAL.terracotta;
  if (kind === 'boat') {
    ctx.fillStyle = '#6cb7e6'; ctx.fillRect(-20, 6, 40, 6);
    ctx.fillStyle = wall; ctx.beginPath(); ctx.moveTo(-19, -2); ctx.lineTo(19, -2); ctx.lineTo(15, 8); ctx.lineTo(-15, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = roof; roundRect(ctx, -12, -12, 22, 10, 3); ctx.fill(); ctx.stroke();
  } else if (kind === 'flat' || kind === 'loft') {
    ctx.fillStyle = wall; roundRect(ctx, -13, -18, 26, 30, 3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PAL.sky; for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) ctx.fillRect(-8 + c * 10, -13 + r * 9, 6, 5);
  } else {
    const wide = kind === 'bungalow' || kind === 'farm';
    const w = wide ? 30 : 24;
    ctx.fillStyle = wall; ctx.fillRect(-w / 2, -4, w, 16); ctx.strokeRect(-w / 2, -4, w, 16);
    ctx.fillStyle = roof; ctx.beginPath(); ctx.moveTo(-w / 2 - 4, -3); ctx.lineTo(0, kind === 'bungalow' ? -12 : -17); ctx.lineTo(w / 2 + 4, -3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PAL.cocoa; ctx.fillRect(-3, 3, 6, 9);
    if ((kind === 'house' || kind === 'farm') && !o.noBush) { ctx.fillStyle = PAL.sage; ctx.beginPath(); ctx.arc(w / 2 + 7, 6, 6, 0, 7); ctx.fill(); ctx.stroke(); }
  }
  ctx.restore();
}
