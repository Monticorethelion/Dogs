// Wearable accessories for the dog renderer (items.js: style collar | bandana | bow | sweater | hat,
// color, color2, pattern solid | gingham | dots | stripes | stars | floral, hat beanie | party | straw | crown).
// Each drawer works in a local frame set up by render.js:
//   neckSide   : origin on the neck, +x along the neck toward the head, +y across it toward the throat, half-width nw.
//   neckFront  : front view, collar line at y, half-width w (x centred on the dog).
//   headItem   : the head frame from head.js (origin = cranium centre, +x = facing, yaw from st).
//   sweaterSide/sweaterFront: inside the body clip.
import { ell, fluffEll, mix } from './util.js';
import { TAU } from '../maths.js';

const OUT = '#5a3d31';
let AT = 0; // animation time (s) for swinging charms; set by render.js each draw
export function setAccTime(t) { AT = t || 0; }

// ---------- patterns (draw inside the current clip) ----------
function star(ctx, x, y, r) {
  ctx.moveTo(x, y - r);
  for (let i = 1; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath();
}
export function patternFill(ctx, item, x0, y0, w, h, u) {
  const pat = item.pattern, c2 = item.color2 || '#ffffff';
  if (!pat || pat === 'solid') return;
  ctx.save();
  if (pat === 'dots') {
    ctx.fillStyle = c2; ctx.beginPath();
    for (let j = 0, y = y0; y < y0 + h + u; y += u * 1.6, j++) for (let x = x0 + (j % 2) * u * 0.8; x < x0 + w + u; x += u * 1.6) { ctx.moveTo(x + u * 0.32, y); ctx.arc(x, y, u * 0.32, 0, TAU); }
    ctx.fill();
  } else if (pat === 'stripes') {
    ctx.fillStyle = c2; ctx.beginPath();
    for (let y = y0; y < y0 + h; y += u * 2) ctx.rect(x0, y, w, u * 0.9);
    ctx.fill();
  } else if (pat === 'gingham') {
    ctx.fillStyle = c2; ctx.globalAlpha = 0.5; ctx.beginPath();
    for (let y = y0; y < y0 + h; y += u * 1.8) ctx.rect(x0, y, w, u * 0.9);
    ctx.fill(); ctx.beginPath();
    for (let x = x0; x < x0 + w; x += u * 1.8) ctx.rect(x, y0, u * 0.9, h);
    ctx.fill();
  } else if (pat === 'stars') {
    ctx.fillStyle = c2; ctx.beginPath();
    for (let j = 0, y = y0 + u * 0.6; y < y0 + h + u; y += u * 2, j++) for (let x = x0 + (j % 2) * u; x < x0 + w + u; x += u * 2) star(ctx, x, y, u * 0.55);
    ctx.fill();
  } else if (pat === 'floral') {
    for (let j = 0, y = y0 + u * 0.6; y < y0 + h + u; y += u * 2.2, j++) for (let x = x0 + (j % 2) * u * 1.1; x < x0 + w + u; x += u * 2.2) {
      ctx.fillStyle = '#ffffff'; ctx.beginPath();
      for (let k = 0; k < 5; k++) { const a = k * TAU / 5; ell(ctx, x + Math.cos(a) * u * 0.32, y + Math.sin(a) * u * 0.32, u * 0.26, u * 0.26); }
      ctx.fill();
      ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.arc(x, y, u * 0.2, 0, TAU); ctx.fill();
      ctx.fillStyle = c2; ctx.beginPath(); ell(ctx, x + u * 0.65, y + u * 0.45, u * 0.28, u * 0.13, 0.6); ctx.fill();
    }
  }
  ctx.restore();
}

function tag(ctx, x, y, r, ow) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.lineWidth = ow * 1.4; ctx.strokeStyle = '#8a5a1c'; ctx.stroke(); ctx.fillStyle = '#f2c14e'; ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.3, 0, TAU); ctx.fill();
}
function buckle(ctx, x, y, s, col, ow) {
  ctx.lineWidth = ow * 1.2; ctx.strokeStyle = mix(col, '#3b2a22', 0.45); ctx.fillStyle = col;
  ctx.beginPath(); ctx.rect(x - s * 0.55, y - s * 0.7, s * 1.1, s * 1.4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x - s * 0.35, y - s * 0.5, s * 0.25, s);
}

// A bow: two loops and a knot, centred at (x,y), size s, rotated a.
function bow(ctx, x, y, s, a, item, ow) {
  const col = item.color || '#f07fa6', dark = mix(col, '#3b2a22', 0.3);
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  ctx.lineJoin = 'round';
  // tails
  ctx.beginPath();
  ctx.moveTo(-s * 0.1, s * 0.1); ctx.lineTo(-s * 0.45, s * 0.75); ctx.lineTo(-s * 0.22, s * 0.68); ctx.lineTo(-s * 0.12, s * 0.85); ctx.lineTo(s * 0.05, s * 0.12);
  ctx.moveTo(s * 0.1, s * 0.1); ctx.lineTo(s * 0.42, s * 0.78); ctx.lineTo(s * 0.2, s * 0.7); ctx.lineTo(s * 0.12, s * 0.86); ctx.lineTo(-s * 0.02, s * 0.12);
  ctx.lineWidth = ow * 1.6; ctx.strokeStyle = OUT; ctx.stroke(); ctx.fillStyle = dark; ctx.fill();
  // loops
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.bezierCurveTo(-s * 0.35, -s * 0.75, -s * 1.15, -s * 0.45, -s * 0.95, s * 0.1); ctx.bezierCurveTo(-s * 0.8, s * 0.55, -s * 0.3, s * 0.3, 0, 0);
  ctx.moveTo(0, 0); ctx.bezierCurveTo(s * 0.35, -s * 0.75, s * 1.15, -s * 0.45, s * 0.95, s * 0.1); ctx.bezierCurveTo(s * 0.8, s * 0.55, s * 0.3, s * 0.3, 0, 0);
  ctx.lineWidth = ow * 1.8; ctx.strokeStyle = OUT; ctx.stroke(); ctx.fillStyle = col; ctx.fill();
  ctx.save(); ctx.clip(); patternFill(ctx, item, -s * 1.2, -s * 0.8, s * 2.4, s * 1.4, s * 0.22); ctx.restore();
  ctx.strokeStyle = 'rgba(60,35,25,0.35)'; ctx.lineWidth = ow * 0.8; ctx.beginPath();
  ctx.moveTo(-s * 0.25, -s * 0.05); ctx.quadraticCurveTo(-s * 0.55, -s * 0.2, -s * 0.75, -s * 0.05);
  ctx.moveTo(s * 0.25, -s * 0.05); ctx.quadraticCurveTo(s * 0.55, -s * 0.2, s * 0.75, -s * 0.05); ctx.stroke();
  // knot
  ctx.beginPath(); ell(ctx, 0, 0.02 * s, s * 0.24, s * 0.26);
  ctx.lineWidth = ow * 1.6; ctx.strokeStyle = OUT; ctx.stroke(); ctx.fillStyle = item.color2 && item.pattern === 'stripes' ? item.color2 : mix(col, '#ffffff', 0.15); ctx.fill();
  ctx.restore();
}

function bandanaShape(ctx, item, ow, path, bx, by, bw, bh, u) {
  path();
  ctx.lineWidth = ow * 2; ctx.strokeStyle = OUT; ctx.stroke(); ctx.fillStyle = item.color || '#4a7fd8'; ctx.fill();
  ctx.save(); path(); ctx.clip(); patternFill(ctx, item, bx, by, bw, bh, u);
  ctx.fillStyle = 'rgba(60,35,25,0.12)'; ctx.fillRect(bx, by, bw, bh * 0.18); ctx.restore();
}


// ---------- charms (rare items: item.charm, or style 'charm') ----------
// A little trinket hanging from a ring at (x,y), swinging gently. s = size (about the charm's height).
export function charm(ctx, kind, x, y, s, ow, item, swing = 1) {
  const a = Math.sin(AT * 2.6 + x * 0.1) * 0.16 * swing;
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // jump ring
  ctx.beginPath(); ctx.arc(0, s * 0.08, s * 0.12, 0, TAU); ctx.lineWidth = Math.max(1.4, s * 0.07); ctx.strokeStyle = '#b8892e'; ctx.stroke();
  ctx.translate(0, s * 0.2);
  const line = (w = 1.6) => { ctx.lineWidth = ow * w; ctx.strokeStyle = OUT; ctx.stroke(); };
  const gloss = (gx, gy, r) => { ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ell(ctx, gx, gy, r, r * 0.6, -0.5); ctx.fill(); };
  switch (kind) {
    case 'shell': { // scallop fan
      const w = s * 0.55, h = s * 0.8;
      ctx.beginPath(); ctx.moveTo(0, 0);
      for (let i = 0; i <= 5; i++) { const u = i / 5, ang = Math.PI * (0.15 + 0.7 * u); ctx.lineTo(-Math.cos(ang) * w, h * (0.55 + 0.45 * Math.sin(ang))); if (i < 5) { const m = Math.PI * (0.15 + 0.7 * (u + 0.1)); ctx.quadraticCurveTo(-Math.cos(m) * w * 1.12, h * (0.6 + 0.5 * Math.sin(m)), -Math.cos(m + 0.22) * w, h * (0.55 + 0.45 * Math.sin(m + 0.22))); } }
      ctx.closePath(); line(); ctx.fillStyle = (item && item.color2) || '#f8d3dc'; ctx.fill();
      ctx.strokeStyle = 'rgba(160,90,90,0.55)'; ctx.lineWidth = ow * 0.8; ctx.beginPath();
      for (let i = 1; i < 5; i++) { const ang = Math.PI * (0.15 + 0.7 * i / 5); ctx.moveTo(0, h * 0.08); ctx.lineTo(-Math.cos(ang) * w * 0.9, h * (0.55 + 0.4 * Math.sin(ang))); }
      ctx.stroke();
      ctx.beginPath(); ell(ctx, 0, h * 0.06, w * 0.28, h * 0.12); ctx.fillStyle = mix((item && item.color2) || '#f8d3dc', '#a0605a', 0.25); ctx.fill(); line(1);
      gloss(-w * 0.3, h * 0.55, s * 0.08);
      break; }
    case 'key': { // brass key: round bow, shank, two bits
      const g = '#f2c14e', d = '#a8781e';
      ctx.beginPath(); ctx.arc(0, s * 0.18, s * 0.18, 0, TAU); ctx.moveTo(s * 0.05, s * 0.34);
      ctx.rect(-s * 0.05, s * 0.32, s * 0.1, s * 0.6); ctx.rect(s * 0.05, s * 0.72, s * 0.16, s * 0.07); ctx.rect(s * 0.05, s * 0.84, s * 0.12, s * 0.07);
      line(1.4); ctx.fillStyle = g; ctx.fill();
      ctx.beginPath(); ctx.arc(0, s * 0.18, s * 0.08, 0, TAU); ctx.fillStyle = d; ctx.fill();
      gloss(-s * 0.08, s * 0.1, s * 0.05);
      break; }
    case 'feather': featherShape(ctx, 0, 0, s * 1.15, 0.25, item, ow); break;
    case 'moon': { // silver crescent
      ctx.beginPath(); ctx.arc(0, s * 0.45, s * 0.38, -Math.PI * 0.62, Math.PI * 0.62, true);
      ctx.arc(s * 0.16, s * 0.4, s * 0.3, Math.PI * 0.55, -Math.PI * 0.6, false); ctx.closePath();
      line(1.4); ctx.fillStyle = '#eceaf8'; ctx.fill();
      ctx.fillStyle = '#ffe58a'; ctx.beginPath(); starPath(ctx, s * 0.32, s * 0.1, s * 0.12); ctx.fill();
      gloss(-s * 0.22, s * 0.35, s * 0.06);
      break; }
    case 'acorn': {
      ctx.beginPath(); ell(ctx, 0, s * 0.55, s * 0.26, s * 0.32); line(1.4); ctx.fillStyle = '#c98a4b'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(-s * 0.32, s * 0.36); ctx.quadraticCurveTo(0, s * 0.02, s * 0.32, s * 0.36); ctx.quadraticCurveTo(0, s * 0.46, -s * 0.32, s * 0.36);
      line(1.4); ctx.fillStyle = '#7a5230'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, s * 0.18); ctx.lineTo(s * 0.04, s * 0.04); ctx.lineWidth = ow * 1.6; ctx.strokeStyle = '#5a3a22'; ctx.stroke();
      gloss(-s * 0.1, s * 0.55, s * 0.06);
      break; }
    case 'seaglass': { // frosted sea-glass pebble
      ctx.beginPath(); ctx.moveTo(0, s * 0.05); ctx.bezierCurveTo(s * 0.42, s * 0.1, s * 0.38, s * 0.78, 0, s * 0.85); ctx.bezierCurveTo(-s * 0.4, s * 0.8, -s * 0.36, s * 0.08, 0, s * 0.05);
      line(1.3); ctx.fillStyle = '#8fd0b4'; ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ell(ctx, -s * 0.06, s * 0.4, s * 0.2, s * 0.28, 0.3); ctx.fill();
      gloss(-s * 0.12, s * 0.25, s * 0.07);
      break; }
    case 'fossil': ammonite(ctx, 0, s * 0.42, s * 0.4, ow, '#efe2c6'); break;
    default: // a gold heart
      ctx.beginPath(); ctx.moveTo(0, s * 0.85); ctx.bezierCurveTo(-s * 0.55, s * 0.45, -s * 0.35, -s * 0.05, 0, s * 0.25); ctx.bezierCurveTo(s * 0.35, -s * 0.05, s * 0.55, s * 0.45, 0, s * 0.85);
      line(1.4); ctx.fillStyle = (item && item.color2) || '#f2c14e'; ctx.fill(); gloss(-s * 0.15, s * 0.3, s * 0.07);
  }
  ctx.restore();
}
function starPath(ctx, x, y, r) { star(ctx, x, y, r); }
// Spiral ammonite shell (fossil), centred at (x,y), radius r.
function ammonite(ctx, x, y, r, ow, col) {
  ctx.save(); ctx.translate(x, y);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.lineWidth = ow * 1.6; ctx.strokeStyle = OUT; ctx.stroke(); ctx.fillStyle = col; ctx.fill();
  ctx.fillStyle = 'rgba(160,120,70,0.22)'; ctx.beginPath(); ctx.arc(r * 0.15, r * 0.15, r * 0.85, 0, TAU); ctx.fill();
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) { const u = i / 40, a = u * TAU * 2.2, rr = r * (0.9 - 0.8 * u); const px = Math.cos(a) * rr, py = Math.sin(a) * rr; if (!i) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
  ctx.lineWidth = Math.max(1, ow * 1.1); ctx.strokeStyle = '#8a6a44'; ctx.stroke();
  ctx.beginPath(); for (let i = 0; i < 9; i++) { const a = i * TAU / 9; ctx.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62); ctx.lineTo(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92); }
  ctx.lineWidth = Math.max(0.8, ow * 0.7); ctx.strokeStyle = 'rgba(138,106,68,0.6)'; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ell(ctx, -r * 0.4, -r * 0.45, r * 0.22, r * 0.12, -0.6); ctx.fill();
  ctx.restore();
}
// Striped jay feather along +y from (x,y), length L, leaning ang.
function featherShape(ctx, x, y, L, ang, item, ow) {
  const blue = (item && item.color2) || '#2f6fb8';
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  const w = L * 0.2;
  const path = () => { ctx.beginPath(); ctx.moveTo(0, L * 0.12); ctx.bezierCurveTo(w * 1.3, L * 0.3, w * 1.1, L * 0.85, 0, L); ctx.bezierCurveTo(-w * 1.1, L * 0.85, -w * 1.2, L * 0.3, 0, L * 0.12); ctx.closePath(); };
  path(); ctx.lineWidth = ow * 1.5; ctx.strokeStyle = OUT; ctx.stroke(); ctx.fillStyle = blue; ctx.fill();
  ctx.save(); path(); ctx.clip();
  ctx.fillStyle = '#1b2f55'; for (let i = 0; i < 5; i++) ctx.fillRect(-w * 1.5, L * (0.28 + i * 0.15), w * 3, L * 0.045);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-w * 1.5, L * 0.86, w * 3, L * 0.2);
  ctx.restore();
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, L * 0.95); ctx.lineWidth = Math.max(1, ow * 0.8); ctx.strokeStyle = '#f4ead8'; ctx.stroke();
  ctx.restore();
}
// Hang a charm from local point (x,y) with gravity: keep position + scale, drop rotation / mirroring.
function hangCharm(ctx, kind, x, y, s, ow, item) {
  ctx.save(); ctx.translate(x, y);
  const m = ctx.getTransform(), sc = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
  ctx.setTransform(sc, 0, 0, sc, m.e, m.f);
  charm(ctx, kind, 0, 0, s, ow / Math.max(0.2, sc) * Math.max(0.2, Math.hypot(m.a, m.b)), item);
  ctx.restore();
}
const charmOf = (item) => item.charm || (item.style === 'charm' ? (item.charmShape || 'shell') : null);

// ---------- side view: neck items ----------
export function neckSide(ctx, P, item, nw, ow) {
  const col = item.color || '#d84a3a', st = item.style;
  const R = P.headR;
  if (st === 'bandana') {
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(-4, -nw * 0.92); ctx.lineTo(5, nw * 1.0);
      ctx.quadraticCurveTo(-nw * 0.3, nw * 2.0, -nw * 1.15, nw * 2.15);
      ctx.quadraticCurveTo(-nw * 0.45, nw * 0.9, -9, -nw * 0.8); ctx.closePath();
    };
    bandanaShape(ctx, item, ow, path, -nw * 1.3, -nw, nw * 1.6, nw * 3.3, Math.max(2.4, nw * 0.24));
    ctx.beginPath(); ell(ctx, -3, -nw * 0.95, 4.5, 4); ctx.fillStyle = mix(col, '#2b1d18', 0.3); ctx.fill(); ctx.lineWidth = ow; ctx.strokeStyle = OUT; ctx.stroke();
    if (charmOf(item)) hangCharm(ctx, charmOf(item), -nw * 1.0, nw * 2.0, Math.max(10, R * 0.4), ow, item);
    return;
  }
  if (st === 'sweater') { // roll-neck collar of the sweater
    const w = Math.max(7, R * 0.3);
    ctx.beginPath(); ctx.moveTo(-w * 0.2, -nw * 1.06); ctx.quadraticCurveTo(-w * 0.6, 0, -w * 0.2, nw * 1.06);
    ctx.lineWidth = w + ow * 2; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.lineWidth = w; ctx.strokeStyle = item.color2 || mix(col, '#ffffff', 0.2); ctx.stroke();
    ctx.strokeStyle = 'rgba(60,35,25,0.25)'; ctx.lineWidth = ow * 0.7; ctx.beginPath();
    for (let i = -3; i <= 3; i++) { const y = i * nw * 0.28; ctx.moveTo(-w * 0.75, y); ctx.lineTo(w * 0.25, y); }
    ctx.stroke();
    if (charmOf(item)) hangCharm(ctx, charmOf(item), -w * 0.3, nw * 1.0, Math.max(10, R * 0.4), ow, item);
    return;
  }
  if (st === 'charm') { // a thin cord with a big charm
    ctx.beginPath(); ctx.moveTo(0, -nw * 1.02); ctx.quadraticCurveTo(-2, 0, 0, nw * 1.02);
    ctx.lineWidth = 3 + ow * 2; ctx.strokeStyle = OUT; ctx.stroke(); ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.stroke();
    hangCharm(ctx, charmOf(item), 0, nw * 1.02, Math.max(12, R * 0.48), ow, item);
    return;
  }
  // collar band (also under a bow tie)
  const bw = Math.max(6, R * 0.24);
  ctx.beginPath(); ctx.moveTo(0, -nw * 1.04); ctx.quadraticCurveTo(-3, 0, 0, nw * 1.04);
  ctx.lineWidth = bw + ow * 2; ctx.strokeStyle = OUT; ctx.stroke();
  ctx.lineWidth = bw; ctx.strokeStyle = st === 'bow' ? mix(col, '#ffffff', 0.1) : col; ctx.stroke();
  if (item.pattern === 'stars' && st === 'collar') {
    ctx.fillStyle = item.color2 || '#ffd97a'; ctx.beginPath();
    for (let i = -2; i <= 2; i++) star(ctx, -1.5 + Math.abs(i) * 0.4, i * nw * 0.38, bw * 0.3);
    ctx.fill();
  }
  ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath(); ctx.moveTo(bw * 0.25, -nw * 0.8); ctx.quadraticCurveTo(-1, 0, bw * 0.25, nw * 0.5); ctx.stroke();
  if (st === 'bow') { bow(ctx, 0, nw * 1.0, Math.max(9, R * 0.36), -Math.PI / 2, item, ow); return; }
  if (item.color2 && /leather/i.test(item.name || '')) buckle(ctx, -0.5, -nw * 0.15, bw * 0.75, item.color2, ow);
  if (charmOf(item)) hangCharm(ctx, charmOf(item), 0, nw * 1.04 + bw * 0.3, Math.max(11, R * 0.44), ow, item);
  else tag(ctx, 0, nw * 1.04 + bw * 0.55 + 2.5, Math.max(3.8, R * 0.13), ow);
}

// ---------- front view: neck items ----------
export function neckFront(ctx, P, item, y, w, ow) {
  const col = item.color || '#d84a3a', st = item.style, R = P.headR;
  if (st === 'bandana') {
    const path = () => {
      ctx.beginPath(); ctx.moveTo(-w * 1.08, y - 4); ctx.quadraticCurveTo(0, y + 7, w * 1.08, y - 4);
      ctx.quadraticCurveTo(w * 0.5, y + R * 0.55, 0, y + R * 1.0); ctx.quadraticCurveTo(-w * 0.5, y + R * 0.55, -w * 1.08, y - 4); ctx.closePath();
    };
    bandanaShape(ctx, item, ow, path, -w * 1.1, y - 6, w * 2.2, R * 1.1, Math.max(2.6, R * 0.12));
    if (charmOf(item)) hangCharm(ctx, charmOf(item), 0, y + R * 0.9, Math.max(11, R * 0.42), ow, item);
    return;
  }
  if (st === 'sweater') {
    const bw = Math.max(8, R * 0.32);
    ctx.beginPath(); ctx.moveTo(-w * 1.05, y - 4); ctx.quadraticCurveTo(0, y + 8, w * 1.05, y - 4);
    ctx.lineWidth = bw + ow * 2; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.lineWidth = bw; ctx.strokeStyle = item.color2 || mix(col, '#ffffff', 0.2); ctx.stroke();
    ctx.strokeStyle = 'rgba(60,35,25,0.25)'; ctx.lineWidth = ow * 0.7; ctx.beginPath();
    for (let i = -4; i <= 4; i++) { const x = i * w * 0.24, yy = y - 4 + 12 * (1 - (x / w) ** 2) * 0.5; ctx.moveTo(x, yy - bw * 0.4); ctx.lineTo(x, yy + bw * 0.45); }
    ctx.stroke();
    if (charmOf(item)) hangCharm(ctx, charmOf(item), 0, y + bw * 0.5 + 1, Math.max(11, R * 0.44), ow, item);
    return;
  }
  if (st === 'charm') {
    ctx.beginPath(); ctx.moveTo(-w, y - 4); ctx.quadraticCurveTo(0, y + 7, w, y - 4);
    ctx.lineWidth = 3 + ow * 2; ctx.strokeStyle = OUT; ctx.stroke(); ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.stroke();
    hangCharm(ctx, charmOf(item), 0, y + 1.5, Math.max(13, R * 0.5), ow, item);
    return;
  }
  const bw = Math.max(7, R * 0.26);
  ctx.beginPath(); ctx.moveTo(-w, y - 4); ctx.quadraticCurveTo(0, y + 7, w, y - 4);
  ctx.lineWidth = bw + ow * 2; ctx.strokeStyle = OUT; ctx.stroke();
  ctx.lineWidth = bw; ctx.strokeStyle = col; ctx.stroke();
  if (item.pattern === 'stars' && st === 'collar') {
    ctx.fillStyle = item.color2 || '#ffd97a'; ctx.beginPath();
    for (let i = -3; i <= 3; i++) { if (!i) continue; const x = i * w * 0.27; star(ctx, x, y - 4 + 11 * (1 - (x / w) ** 2) * 0.5, bw * 0.3); }
    ctx.fill();
  }
  ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath(); ctx.moveTo(-w * 0.7, y - 4.5); ctx.quadraticCurveTo(0, y + 2.5, w * 0.7, y - 4.5); ctx.stroke();
  if (st === 'bow') { bow(ctx, 0, y + 2, Math.max(10, R * 0.42), 0, item, ow); return; }
  if (item.color2 && /leather/i.test(item.name || '')) buckle(ctx, w * 0.55, y - 1, bw * 0.75, item.color2, ow);
  if (charmOf(item)) hangCharm(ctx, charmOf(item), 0, y + bw * 0.35 + 1.5, Math.max(12, R * 0.48), ow, item);
  else tag(ctx, 0, y + bw * 0.5 + 4.5, Math.max(4.2, R * 0.15), ow);
}

// ---------- sweaters (inside the body clip) ----------
// Side view, body frame: x = 0 at the chest centre, -L at the hips, y down. nb* = neck base, hb* = head centre.
export function sweaterSide(ctx, P, item, L, crx, cry, hry, nbx, nby, hbx, hby, ow) {
  const col = item.color || '#f1e4cc', c2 = item.color2 || mix(col, '#ffffff', 0.3);
  const top = -Math.max(cry, hry) * 1.8, bot = Math.max(cry, hry) * 1.8;
  const backX = -L * 0.72, bellyX = -L * 0.3;
  ctx.beginPath();
  ctx.moveTo(crx * 1.6, top); ctx.lineTo(backX, top); ctx.lineTo(bellyX, bot); ctx.lineTo(crx * 1.6, bot); ctx.closePath();
  // up the neck a little
  const nx = nbx + (hbx - nbx) * 0.32, ny = nby + (hby - nby) * 0.32;
  ctx.moveTo(nbx, nby); ell(ctx, nx, ny, cry * 0.85, cry * 0.85);
  ctx.fillStyle = col; ctx.fill();
  ctx.save(); ctx.clip();
  patternFill(ctx, item, backX - 10, top, crx * 1.6 - backX + 20, bot - top, Math.max(3, cry * 0.16));
  // knit texture: little v's
  ctx.strokeStyle = mix(col, '#3b2a22', 0.18); ctx.lineWidth = ow * 0.6; ctx.globalAlpha = 0.5; ctx.beginPath();
  const k = Math.max(4, cry * 0.2);
  for (let x = backX; x < crx * 1.4; x += k * 1.3) for (let y = top * 0.6; y < bot * 0.6; y += k) { ctx.moveTo(x - k * 0.3, y - k * 0.25); ctx.lineTo(x, y + k * 0.2); ctx.lineTo(x + k * 0.3, y - k * 0.25); }
  ctx.stroke(); ctx.globalAlpha = 1;
  ctx.restore();
  // ribbed hem along the back edge
  const hw = Math.max(5, cry * 0.26);
  ctx.beginPath(); ctx.moveTo(backX, top); ctx.lineTo(bellyX, bot);
  ctx.lineWidth = hw + ow * 2; ctx.strokeStyle = OUT; ctx.stroke(); ctx.lineWidth = hw; ctx.strokeStyle = c2; ctx.stroke();
  ctx.strokeStyle = 'rgba(60,35,25,0.22)'; ctx.lineWidth = ow * 0.7; ctx.beginPath();
  for (let i = 0; i <= 12; i++) { const u = i / 12, x = backX + (bellyX - backX) * u, y = top + (bot - top) * u; ctx.moveTo(x - hw * 0.5, y); ctx.lineTo(x + hw * 0.5, y); }
  ctx.stroke();
}

// Front view: fill the chest down to the hem (inside the body clip).
export function sweaterFront(ctx, P, item, cw, ch, chestY, ow) {
  const col = item.color || '#f1e4cc', c2 = item.color2 || mix(col, '#ffffff', 0.3);
  const hem = chestY + ch * 0.78;
  ctx.fillStyle = col; ctx.fillRect(-cw * 2, chestY - ch * 3, cw * 4, hem - (chestY - ch * 3));
  patternFill(ctx, item, -cw * 1.5, chestY - ch * 1.5, cw * 3, hem - chestY + ch * 1.5, Math.max(3, ch * 0.15));
  ctx.strokeStyle = mix(col, '#3b2a22', 0.18); ctx.lineWidth = ow * 0.6; ctx.globalAlpha = 0.45; ctx.beginPath();
  const k = Math.max(4, ch * 0.18);
  for (let x = -cw; x < cw; x += k * 1.3) for (let y = chestY - ch; y < hem - k; y += k) { ctx.moveTo(x - k * 0.3, y - k * 0.25); ctx.lineTo(x, y + k * 0.2); ctx.lineTo(x + k * 0.3, y - k * 0.25); }
  ctx.stroke(); ctx.globalAlpha = 1;
  const hw = Math.max(6, ch * 0.2);
  ctx.fillStyle = OUT; ctx.fillRect(-cw * 2, hem - hw / 2 - ow, cw * 4, hw + ow * 2);
  ctx.fillStyle = c2; ctx.fillRect(-cw * 2, hem - hw / 2, cw * 4, hw);
  ctx.strokeStyle = 'rgba(60,35,25,0.22)'; ctx.lineWidth = ow * 0.7; ctx.beginPath();
  for (let x = -cw * 1.2; x < cw * 1.2; x += hw * 0.55) { ctx.moveTo(x, hem - hw / 2); ctx.lineTo(x, hem + hw / 2); }
  ctx.stroke();
}
// Short sleeve over a front-view foreleg (from the shoulder at (x,y0) toward the paw at y1).
export function sleeveFront(ctx, item, x0, y0, x1, y1, w, ow) {
  const col = item.color || '#f1e4cc', c2 = item.color2 || mix(col, '#ffffff', 0.3);
  const yb = y0 + (y1 - y0) * 0.38, xb = x0 + (x1 - x0) * 0.38;
  ctx.lineCap = 'butt';
  ctx.strokeStyle = OUT; ctx.lineWidth = w + ow * 2; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(xb, yb + 2); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(xb, yb); ctx.stroke();
  ctx.strokeStyle = c2; ctx.beginPath(); ctx.moveTo(xb, yb - 4); ctx.lineTo(xb, yb + 1); ctx.stroke();
  ctx.lineCap = 'round';
}

// ---------- head items (head frame) ----------
export function headItem(ctx, P, item, st) {
  const R = P.headR, ow = P.ow, yaw = st.yaw || 0, sy = Math.sin(yaw);
  const col = item.color || '#e05d5d', c2 = item.color2 || '#ffffff';
  const prick = P.ear === 'prick' || P.ear === 'tipped';
  if (item.style === 'bow') { // perky bow on top of the head, a little toward the near ear
    const x = -R * 0.38 * (1 - sy * 0.5) + R * 0.1 * sy, y = -R * (prick ? 0.86 : 0.8);
    if (charmOf(item)) hangCharm(ctx, charmOf(item), x, y + R * 0.08, R * 0.42, ow, item);
    bow(ctx, x, y, R * 0.42, -0.35, item, ow);
    return;
  }
  if (item.style !== 'hat') return;
  const kind = item.hat || 'party';
  const ox = R * 0.06 * sy, oy = -R * 0.68;
  ctx.save(); ctx.translate(ox, oy); ctx.rotate(-0.12 * sy);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const outline = () => { ctx.lineWidth = ow * 2; ctx.strokeStyle = OUT; ctx.stroke(); };
  if (kind === 'party') {
    ctx.rotate(0.22);
    const bw = R * 0.42, h = R * 1.05;
    const path = () => { ctx.beginPath(); ctx.moveTo(-bw, 0); ctx.quadraticCurveTo(0, R * 0.12, bw, 0); ctx.lineTo(R * 0.04, -h); ctx.lineTo(-R * 0.04, -h); ctx.closePath(); };
    path(); outline(); ctx.fillStyle = col; ctx.fill();
    ctx.save(); path(); ctx.clip(); patternFill(ctx, item, -bw, -h, bw * 2, h, R * 0.13);
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.moveTo(-bw * 0.55, 0); ctx.lineTo(-R * 0.02, -h); ctx.lineTo(-bw * 0.2, 0); ctx.fill(); ctx.restore();
    ctx.beginPath(); for (let i = 0; i <= 6; i++) { const x = -bw + i * bw / 3; ctx.lineTo(x, i % 2 ? R * 0.1 : -R * 0.02); }
    ctx.lineWidth = ow * 2.6 + 3; ctx.strokeStyle = OUT; ctx.stroke(); ctx.lineWidth = 3.5; ctx.strokeStyle = c2; ctx.stroke();
    ctx.beginPath(); fluffEll(ctx, 0, -h - R * 0.08, R * 0.17, R * 0.17, 0, 7, 0.12); outline(); ctx.fillStyle = c2; ctx.fill();
  } else if (kind === 'beanie') {
    const w = R * 0.92, h = R * 0.62;
    const path = () => { ctx.beginPath(); ctx.moveTo(-w, R * 0.12); ctx.bezierCurveTo(-w * 1.02, -h * 1.1, w * 1.02, -h * 1.1, w, R * 0.12); ctx.quadraticCurveTo(0, R * 0.24, -w, R * 0.12); ctx.closePath(); };
    path(); outline(); ctx.fillStyle = col; ctx.fill();
    ctx.save(); path(); ctx.clip(); patternFill(ctx, item, -w, -h * 1.1, w * 2, h * 1.4, R * 0.12);
    ctx.strokeStyle = 'rgba(60,35,25,0.18)'; ctx.lineWidth = ow * 0.7; ctx.beginPath();
    for (let x = -w; x < w; x += R * 0.16) { ctx.moveTo(x, -h); ctx.lineTo(x * 1.05, R * 0.2); } ctx.stroke(); ctx.restore();
    // ribbed brim
    ctx.beginPath(); ctx.moveTo(-w * 1.04, R * 0.08); ctx.quadraticCurveTo(0, R * 0.26, w * 1.04, R * 0.08);
    ctx.lineWidth = R * 0.26 + ow * 2; ctx.strokeStyle = OUT; ctx.stroke(); ctx.lineWidth = R * 0.26; ctx.strokeStyle = mix(col, '#3b2a22', 0.12); ctx.stroke();
    if (item.charm === 'acorn') { // acorn-cap beanie: a stalk instead of a pom, and a little acorn pinned to the brim
      ctx.beginPath(); ctx.moveTo(-R * 0.04, -h * 0.98); ctx.quadraticCurveTo(R * 0.02, -h * 1.3, R * 0.2, -h * 1.38);
      ctx.lineWidth = R * 0.12 + ow * 2; ctx.strokeStyle = OUT; ctx.stroke(); ctx.lineWidth = R * 0.12; ctx.strokeStyle = '#5a3a22'; ctx.stroke();
      charm(ctx, 'acorn', w * 0.62, R * 0.02, R * 0.42, ow, item, 0.6);
    } else { ctx.beginPath(); fluffEll(ctx, R * 0.05, -h * 0.98 - R * 0.14, R * 0.27, R * 0.25, 0, 9, 0.12); outline(); ctx.fillStyle = c2; ctx.fill(); }
  } else if (kind === 'straw') {
    ctx.beginPath(); ell(ctx, 0, R * 0.02, R * 1.4, R * 0.36); outline(); ctx.fillStyle = col; ctx.fill();
    ctx.save(); ctx.beginPath(); ell(ctx, 0, R * 0.02, R * 1.4, R * 0.36); ctx.clip();
    ctx.strokeStyle = mix(col, '#7a5a2c', 0.35); ctx.lineWidth = ow * 0.7; ctx.beginPath();
    for (let i = 1; i < 4; i++) ell(ctx, 0, R * 0.02, R * 1.4 * i / 4, R * 0.36 * i / 4); ctx.stroke(); ctx.restore();
    const path = () => { ctx.beginPath(); ctx.moveTo(-R * 0.62, 0); ctx.bezierCurveTo(-R * 0.66, -R * 0.62, R * 0.66, -R * 0.62, R * 0.62, 0); ctx.quadraticCurveTo(0, R * 0.12, -R * 0.62, 0); ctx.closePath(); };
    path(); outline(); ctx.fillStyle = mix(col, '#ffffff', 0.08); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-R * 0.63, -R * 0.08); ctx.quadraticCurveTo(0, R * 0.06, R * 0.63, -R * 0.08);
    ctx.lineWidth = R * 0.16 + ow * 2; ctx.strokeStyle = OUT; ctx.stroke(); ctx.lineWidth = R * 0.16; ctx.strokeStyle = c2; ctx.stroke();
    ctx.beginPath(); ell(ctx, R * 0.5, -R * 0.02, R * 0.14, R * 0.1); ctx.fillStyle = c2; ctx.fill(); ctx.lineWidth = ow; ctx.strokeStyle = OUT; ctx.stroke();
    if (item.charm === 'feather') featherShape(ctx, -R * 0.42, -R * 0.02, R * 1.15, Math.PI + 0.75 + Math.sin(AT * 3) * 0.05, item, ow);
  } else if (item.charm === 'fossil') { // Fossil Tiara: gold band, three spiral shells, sea-glass gems
    ctx.rotate(0.08);
    const w = R * 0.78;
    ctx.beginPath(); ctx.moveTo(-w, R * 0.12); ctx.quadraticCurveTo(0, -R * 0.12, w, R * 0.12);
    ctx.lineWidth = R * 0.14 + ow * 2; ctx.strokeStyle = OUT; ctx.stroke(); ctx.lineWidth = R * 0.14; ctx.strokeStyle = '#f2c14e'; ctx.stroke();
    ctx.lineWidth = R * 0.04; ctx.strokeStyle = '#fff1b8'; ctx.beginPath(); ctx.moveTo(-w * 0.8, R * 0.06); ctx.quadraticCurveTo(0, -R * 0.15, w * 0.8, R * 0.06); ctx.stroke();
    // little gold spikes behind the shells
    ctx.beginPath();
    for (const [x, hgt] of [[-0.62, 0.42], [-0.32, 0.58], [0.32, 0.58], [0.62, 0.42]]) { ctx.moveTo(x * w - R * 0.07, R * 0.0); ctx.lineTo(x * w, -R * hgt); ctx.lineTo(x * w + R * 0.07, R * 0.0); }
    ctx.lineWidth = ow * 1.4; ctx.strokeStyle = OUT; ctx.stroke(); ctx.fillStyle = '#f2c14e'; ctx.fill();
    ammonite(ctx, -w * 0.5, -R * 0.12, R * 0.2, ow, '#f4ead2');
    ammonite(ctx, w * 0.5, -R * 0.12, R * 0.2, ow, '#f4ead2');
    ammonite(ctx, 0, -R * 0.32, R * 0.3, ow, '#fbf3df');
    ctx.fillStyle = c2; ctx.beginPath();
    for (const x of [-0.82, 0.82]) ell(ctx, x * w, R * 0.1, R * 0.08, R * 0.1);
    ell(ctx, 0, R * 0.02, R * 0.09, R * 0.075);
    ctx.fill(); ctx.lineWidth = ow; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(-R * 0.025, -R * 0.0, R * 0.025, 0, TAU); ctx.fill();
  } else { // crown
    ctx.rotate(0.12);
    const w = R * 0.56, h = R * 0.5;
    const path = () => {
      ctx.beginPath(); ctx.moveTo(-w, R * 0.05);
      for (let i = 0; i <= 4; i++) { const x = -w + i * w / 2; ctx.lineTo(x, -h); if (i < 4) ctx.lineTo(x + w / 4, -h * 0.45); }
      ctx.lineTo(w, R * 0.05); ctx.quadraticCurveTo(0, R * 0.14, -w, R * 0.05); ctx.closePath();
    };
    path(); outline(); ctx.fillStyle = col; ctx.fill();
    ctx.save(); path(); ctx.clip(); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(-w, -h, w * 0.35, h * 1.4); ctx.fillStyle = 'rgba(120,70,0,0.18)'; ctx.fillRect(w * 0.5, -h, w, h * 1.4); ctx.restore();
    ctx.fillStyle = '#fff6d6'; ctx.beginPath();
    for (let i = 0; i <= 4; i++) { const x = -w + i * w / 2; ctx.moveTo(x + R * 0.07, -h); ctx.arc(x, -h, R * 0.07, 0, TAU); }
    ctx.fill();
    ctx.beginPath(); for (let i = -1; i <= 1; i++) ell(ctx, i * w * 0.55, -R * 0.05, R * 0.08, R * 0.09);
    ctx.fillStyle = c2; ctx.fill(); ctx.lineWidth = ow * 0.8; ctx.strokeStyle = OUT; ctx.stroke();
  }
  ctx.restore();
}
