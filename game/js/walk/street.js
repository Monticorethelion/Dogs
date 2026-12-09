// Side-scrolling street scene for walks: sky, parallax hills and tree line, house fronts and landmark
// buildings for each place on the route, pavement, kerb and road. Everything is procedural.
import { PAL, roundRect, text } from '../ui.js';
import { W as SCREEN_W } from '../config.js';

// Drawing width: the screen, or wider while the walk camera zooms out (Clover Park's off-leash field).
let W = SCREEN_W, VIEW_TOP = 0, VIEW_BOTTOM = null;
export function setViewWidth(v, top = 0, bottom = null) { W = v || SCREEN_W; VIEW_TOP = top; VIEW_BOTTOM = bottom; }
import { hash01 } from './town.js';
import { drawFacade, bunting } from '../shop/street.js';

export const SLOT = 160;
const NATURE = new Set(['park', 'pond', 'hill', 'beach', 'garden']);

// Vertical layout from the live screen height.
export function layout(H) {
  // The street sits a little high so the road band below the kerb can be the leash/control zone.
  // The pad keeps a fixed, comfortable height (prompt, meter, mini-map, choice buttons); on tall phones
  // the extra height goes to the street, not to empty pad.
  const padH = Math.max(200, Math.min(215, H * 0.2)), curb = Math.round(Math.max(H * 0.725, H - padH - 22)), dy = curb - Math.round(H * 0.725);
  const base = Math.round(H * 0.595) + dy;
  return { horizon: Math.round(H * 0.44) + dy, base, ground: Math.round(H * 0.665) + dy, curb, lane: Math.round((curb - base) * 0.36), pad: curb + 18 };
}

export function timeOfDay(now) {
  const h = new Date(now).getHours() + new Date(now).getMinutes() / 60;
  if (h >= 6 && h < 10.5) return 'morning';
  if (h >= 10.5 && h < 17) return 'day';
  if (h >= 17 && h < 20.5) return 'evening';
  return 'night';
}
const SKY = {
  morning: ['#a9dcf4', '#d6eef7', '#ffe6c4'], day: ['#7fc7ef', '#bfe5f7', '#eef9ff'],
  evening: ['#8d86c8', '#f2a382', '#ffdca0'], night: ['#1f2a52', '#36407a', '#6b6a9a'],
};

// street = { total, landmarks: [{ x, theme, name }] }
export function themeAt(street, x) {
  let best = null, bd = 1e9;
  for (const l of street.landmarks) {
    const zone = NATURE.has(l.theme) ? 430 : 210;
    const d = Math.abs(l.x - x);
    if (d < zone && d < bd) { bd = d; best = l; }
  }
  return best ? best.theme : 'houses';
}
const groundKind = (th) => (th === 'beach' ? 'boardwalk' : th === 'park' ? 'field' : th === 'hill' || th === 'pond' ? 'path' : 'paving');

// ---------- small art helpers ----------
function tree(ctx, x, by, s, k, night) {
  ctx.save(); ctx.translate(x, by); ctx.scale(s, s);
  ctx.fillStyle = '#8a6a4c'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(-6, -70); ctx.lineTo(6, -70); ctx.lineTo(10, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  const g = night ? ['#3f6a58', '#4f7d64'] : k < 0.5 ? ['#7fb685', '#9ccc8f'] : ['#8cbf78', '#b1d68f'];
  const crown = () => { ctx.beginPath(); for (const [cx, cy, r] of [[-30, -78, 34], [28, -82, 36], [0, -118, 42], [-6, -74, 30]]) { ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, 7); } };
  crown(); ctx.lineWidth = 6; ctx.stroke(); ctx.fillStyle = g[0]; crown(); ctx.fill();
  ctx.fillStyle = g[1]; ctx.beginPath(); ctx.arc(-12, -124, 22, 0, 7); ctx.arc(20, -96, 16, 0, 7); ctx.fill();
  if (k > 0.7 && !night) { ctx.fillStyle = PAL.coral; for (const [ax, ay] of [[-30, -90], [18, -70], [4, -130], [36, -100]]) { ctx.beginPath(); ctx.arc(ax, ay, 4.5, 0, 7); ctx.fill(); } }
  ctx.restore();
}
function bush(ctx, x, by, w, col, flowers) {
  ctx.fillStyle = col; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  const n = Math.max(2, Math.round(w / 30));
  const path = () => { ctx.beginPath(); ctx.moveTo(x - w / 2, by); for (let i = 0; i < n; i++) { const cx = x - w / 2 + (i + 0.5) * w / n, cy = by - 18 - (i % 2) * 6, r = w / n * 0.75; ctx.lineTo(cx - r, cy); ctx.arc(cx, cy, r, Math.PI, 0); } ctx.lineTo(x + w / 2, by); ctx.closePath(); };
  ctx.save(); ctx.beginPath(); ctx.rect(x - w, by - 200, w * 2, 200); ctx.clip();
  path(); ctx.lineWidth = 6; ctx.stroke(); path(); ctx.fill(); ctx.restore();
  if (flowers) for (let i = 0; i < n * 2; i++) { ctx.fillStyle = flowers[i % flowers.length]; ctx.beginPath(); ctx.arc(x - w / 2 + 10 + (i * 37 % (w - 16)), by - 14 - (i * 13 % 18), 4, 0, 7); ctx.fill(); }
}
function picket(ctx, x0, x1, by, col = '#fffaf2') {
  ctx.fillStyle = col; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.2;
  ctx.fillRect(x0, by - 30, x1 - x0, 6); ctx.strokeRect(x0, by - 30, x1 - x0, 6);
  for (let x = x0 + 4; x < x1 - 6; x += 16) {
    ctx.beginPath(); ctx.moveTo(x, by); ctx.lineTo(x, by - 40); ctx.lineTo(x + 5, by - 46); ctx.lineTo(x + 10, by - 40); ctx.lineTo(x + 10, by); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
}
function windowBox(ctx, x, y, w, h, night, curtain, seed) {
  ctx.fillStyle = night ? (seed > 0.35 ? '#ffe59a' : '#3d4670') : '#cfe9f7';
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
  roundRect(ctx, x, y, w, h, 4); ctx.fill(); ctx.stroke();
  if (!night) { ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.moveTo(x + 5, y + h - 6); ctx.lineTo(x + w * 0.45, y + 5); ctx.lineTo(x + w * 0.6, y + 5); ctx.lineTo(x + 12, y + h - 6); ctx.fill(); }
  if (curtain) { ctx.fillStyle = curtain; ctx.beginPath(); ctx.moveTo(x + 2, y + 2); ctx.quadraticCurveTo(x + w * 0.3, y + h * 0.5, x + 3, y + h - 2); ctx.lineTo(x + 2, y + 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + w - 2, y + 2); ctx.quadraticCurveTo(x + w * 0.7, y + h * 0.5, x + w - 3, y + h - 2); ctx.lineTo(x + w - 2, y + 2); ctx.fill(); }
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke();
}
function door(ctx, x, by, w, h, col) {
  ctx.fillStyle = col; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x, by); ctx.lineTo(x, by - h + w / 2); ctx.arc(x + w / 2, by - h + w / 2, w / 2, Math.PI, 0); ctx.lineTo(x + w, by); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.arc(x + w - 8, by - h * 0.45, 3.2, 0, 7); ctx.fill();
}
function awning(ctx, x, y, w, c1, c2) {
  const n = Math.round(w / 26);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i % 2 ? c2 : c1;
    ctx.beginPath(); ctx.moveTo(x + i * w / n, y); ctx.lineTo(x + (i + 1) * w / n, y); ctx.lineTo(x + (i + 1) * w / n + 4, y + 32);
    ctx.arc(x + (i + 0.5) * w / n + 4, y + 32, w / n / 2, 0, Math.PI); ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w + 4, y + 32);
  for (let i = n - 1; i >= 0; i--) ctx.arc(x + (i + 0.5) * w / n + 4, y + 32, w / n / 2, 0, Math.PI);
  ctx.closePath(); ctx.stroke();
}
function signBoard(ctx, x, y, w, label, fill = '#fff6ea', size = 20, color = PAL.cocoa) {
  ctx.fillStyle = 'rgba(59,42,34,0.22)'; roundRect(ctx, x - w / 2, y - 18 + 4, w, 38, 10); ctx.fill();
  ctx.fillStyle = fill; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; roundRect(ctx, x - w / 2, y - 18, w, 38, 10); ctx.fill(); ctx.stroke();
  text(ctx, label, x, y + 1, { size, color, maxWidth: w - 16 });
}
function roofGable(ctx, x, y, w, h, col) {
  ctx.fillStyle = col; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x - 12, y); ctx.lineTo(x + w / 2, y - h); ctx.lineTo(x + w + 12, y); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(59,42,34,0.25)'; ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++) { const yy = y - h + h * i / 4; const hw = (w / 2 + 12) * i / 4; ctx.beginPath(); ctx.moveTo(x + w / 2 - hw, yy); ctx.lineTo(x + w / 2 + hw, yy); ctx.stroke(); }
}
const WALLS = ['#fde7c9', '#f8d3c5', '#dcebd2', '#d8e6f2', '#efe0f5', '#fff1b8', '#f6d9a8'];
const ROOFS = ['#c8644a', '#6f95b3', '#7fa77f', '#b77a5a', '#9a78a8', '#d78f4b'];
const CURT = ['#f4a7b9', '#ffd97a', '#c7b6e8', '#9cc5a1', null];

function house(ctx, x, by, seed, night) {
  const r = (n) => hash01(seed * 7.13 + n * 3.7);
  const w = 118 + r(1) * 22, h = 120 + r(2) * 70, wall = WALLS[Math.floor(r(3) * WALLS.length)], roof = ROOFS[Math.floor(r(4) * ROOFS.length)];
  const left = x - w / 2, top = by - h;
  const kind = r(5);
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  if (kind < 0.55) {
    // cottage with gable
    if (r(9) > 0.4) { ctx.fillStyle = '#b56a4f'; ctx.fillRect(left + w * 0.68, top - 52, 16, 34); ctx.strokeRect(left + w * 0.68, top - 52, 16, 34); }
    ctx.fillStyle = wall; ctx.fillRect(left, top, w, h); ctx.strokeRect(left, top, w, h);
    roofGable(ctx, left, top + 2, w, 50 + r(6) * 16, roof);
    if (r(10) > 0.5) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(left + w / 2, top - 22, 9, 0, 7); ctx.fill(); ctx.stroke(); }
  } else {
    // townhouse with flat cornice
    ctx.fillStyle = wall; ctx.fillRect(left, top - 20, w, h + 20); ctx.strokeRect(left, top - 20, w, h + 20);
    ctx.fillStyle = roof; ctx.fillRect(left - 8, top - 32, w + 16, 14); ctx.strokeRect(left - 8, top - 32, w + 16, 14);
  }
  const doorLeft = r(7) > 0.5;
  const dx = doorLeft ? left + 14 : left + w - 50;
  door(ctx, dx, by, 36, 64, ROOFS[Math.floor(r(8) * ROOFS.length)]);
  const wx = doorLeft ? left + 62 : left + 14;
  windowBox(ctx, wx, by - 72, 42, 40, night, CURT[Math.floor(r(11) * CURT.length)], r(12));
  if (h > 150) { windowBox(ctx, left + 16, top + 12, 36, 34, night, CURT[Math.floor(r(13) * CURT.length)], r(14)); windowBox(ctx, left + w - 52, top + 12, 36, 34, night, null, r(15)); }
  // window box flowers
  ctx.fillStyle = '#a86a4c'; ctx.fillRect(wx - 3, by - 30, 48, 7); ctx.strokeRect(wx - 3, by - 30, 48, 7);
  for (let i = 0; i < 6; i++) { ctx.fillStyle = [PAL.coral, PAL.butter, PAL.rose][(i + Math.floor(seed)) % 3]; ctx.beginPath(); ctx.arc(wx + 3 + i * 8, by - 34 - (i % 2) * 3, 4, 0, 7); ctx.fill(); }
}

// Landmark buildings (drawn centred at x, standing on the pavement's back edge `by`).
function landmark(ctx, l, x, by, t, night) {
  const th = l.theme;
  ctx.lineJoin = 'round';
  if (th === 'home') {
    // our cottage
    ctx.fillStyle = '#b56a4f'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.fillRect(x + 50, by - 250, 22, 50); ctx.strokeRect(x + 50, by - 250, 22, 50);
    for (let i = 0; i < 3; i++) { const p = (t * 0.35 + i / 3) % 1; ctx.fillStyle = `rgba(255,255,255,${0.7 * (1 - p)})`; ctx.beginPath(); ctx.arc(x + 61 + Math.sin(p * 6) * 8, by - 258 - p * 70, 9 + p * 12, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#fff3df'; ctx.fillRect(x - 120, by - 170, 240, 170); ctx.strokeRect(x - 120, by - 170, 240, 170);
    roofGable(ctx, x - 120, by - 168, 240, 86, PAL.terracotta);
    door(ctx, x - 24, by, 48, 92, PAL.sage);
    ctx.save(); ctx.translate(x, by - 64); ctx.scale(0.5, 0.5); ctx.beginPath(); ctx.moveTo(0, 10); ctx.bezierCurveTo(-16, -2, -10, -16, 0, -7); ctx.bezierCurveTo(10, -16, 16, -2, 0, 10); ctx.fillStyle = PAL.coral; ctx.fill(); ctx.restore();
    windowBox(ctx, x - 100, by - 120, 54, 50, night, PAL.rose, 0.9); windowBox(ctx, x + 46, by - 120, 54, 50, night, PAL.butter, 0.9);
    bush(ctx, x - 80, by, 70, '#8cbf78', [PAL.rose, PAL.butter]); bush(ctx, x + 84, by, 64, '#8cbf78', [PAL.lilac, '#fff']);
    signBoard(ctx, x, by - 196, 150, 'Home', '#fff6ea', 22, PAL.terracotta);
    return;
  }
  if (th === 'bakery') {
    ctx.fillStyle = '#f3c9a0'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.fillRect(x - 140, by - 230, 280, 230); ctx.strokeRect(x - 140, by - 230, 280, 230);
    ctx.strokeStyle = 'rgba(160,90,60,0.25)'; ctx.lineWidth = 2; for (let yy = by - 220; yy < by - 140; yy += 14) for (let xx = x - 136 + ((yy / 14) % 2) * 14; xx < x + 130; xx += 28) ctx.strokeRect(xx, yy, 26, 12);
    awning(ctx, x - 140, by - 136, 280, PAL.butter, '#fff');
    windowBox(ctx, x - 124, by - 92, 140, 74, night, null, 1);
    // loaves in the window
    for (let i = 0; i < 4; i++) { ctx.fillStyle = '#d99a52'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x - 104 + i * 32, by - 30, 14, 9, 0, Math.PI, 0); ctx.fill(); ctx.stroke(); }
    door(ctx, x + 40, by, 52, 96, '#c8644a');
    // hanging bread sign
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x + 140, by - 190); ctx.lineTo(x + 186, by - 190); ctx.stroke();
    const sw = Math.sin(t * 1.6) * 0.08; ctx.save(); ctx.translate(x + 176, by - 190); ctx.rotate(sw);
    ctx.fillStyle = '#e9b26a'; ctx.beginPath(); ctx.ellipse(0, 26, 26, 14, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
    signBoard(ctx, x, by - 196, 230, 'Crumb Lane Bakery', '#fff6ea', 19);
    return;
  }
  if (th === 'cafe') {
    ctx.fillStyle = '#cfe9d2'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.fillRect(x - 140, by - 220, 280, 220); ctx.strokeRect(x - 140, by - 220, 280, 220);
    awning(ctx, x - 140, by - 140, 280, PAL.coral, '#fff');
    windowBox(ctx, x - 124, by - 96, 120, 80, night, null, 1);
    door(ctx, x + 18, by, 50, 96, PAL.cream);
    // table + umbrella + water bowl
    ctx.fillStyle = PAL.cocoa; ctx.fillRect(x + 100, by - 54, 4, 54); ctx.fillRect(x + 84, by - 56, 36, 6);
    ctx.fillStyle = PAL.rose; ctx.beginPath(); ctx.moveTo(x + 62, by - 92); ctx.quadraticCurveTo(x + 102, by - 140, x + 142, by - 92); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#7aa6c2'; ctx.beginPath(); ctx.ellipse(x + 130, by - 4, 14, 6, 0, 0, 7); ctx.fill(); ctx.stroke();
    signBoard(ctx, x, by - 190, 210, 'The Waggle Café', '#fff6ea', 20);
    return;
  }
  if (th === 'shop') {
    // Market Lane: our shopping street (the same shops you visit from the Shop tab)
    drawFacade(ctx, 'pantry', x - 192, by - 236, 188, 236, t);
    drawFacade(ctx, 'boutique', x + 6, by - 236, 186, 236, t);
    bunting(ctx, x - 196, by - 250, x + 196, by - 250, 18, t, 12);
    ctx.fillStyle = '#4f5a4c'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.fillRect(x - 3, by - 300, 6, 300);
    signBoard(ctx, x, by - 300, 176, 'Market Lane', '#fff6ea', 21, PAL.terracotta);
    return;
  }
  if (th === 'foster') {
    ctx.fillStyle = '#f9dfe4'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.fillRect(x - 150, by - 210, 300, 210); ctx.strokeRect(x - 150, by - 210, 300, 210);
    ctx.fillStyle = PAL.rose; ctx.fillRect(x - 160, by - 226, 320, 22); ctx.strokeRect(x - 160, by - 226, 320, 22);
    for (let i = 0; i < 3; i++) {
      const wx = x - 130 + i * 84; windowBox(ctx, wx, by - 150, 58, 52, night, null, 1);
      // a pup peeking out
      const pk = Math.max(0, Math.sin(t * 1.3 + i * 2)) * 8;
      ctx.save(); ctx.beginPath(); ctx.rect(wx, by - 150, 58, 52); ctx.clip();
      ctx.fillStyle = ['#c98b55', '#f3ece2', '#3d332e'][i]; ctx.beginPath(); ctx.arc(wx + 29, by - 96 - pk, 15, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(wx + 16, by - 104 - pk, 5, 9, 0.4, 0, 7); ctx.ellipse(wx + 42, by - 104 - pk, 5, 9, -0.4, 0, 7); ctx.fill();
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(wx + 24, by - 100 - pk, 2, 0, 7); ctx.arc(wx + 34, by - 100 - pk, 2, 0, 7); ctx.fill();
      ctx.restore();
    }
    door(ctx, x + 70, by, 50, 86, PAL.cream);
    signBoard(ctx, x - 40, by - 252, 220, 'Foster Centre', '#fff6ea', 20, PAL.terracotta);
    ctx.save(); ctx.translate(x - 40, by - 40); ctx.scale(1.2, 1.2); ctx.beginPath(); ctx.moveTo(0, 10); ctx.bezierCurveTo(-16, -2, -10, -16, 0, -7); ctx.bezierCurveTo(10, -16, 16, -2, 0, 10); ctx.fillStyle = PAL.coral; ctx.fill(); ctx.restore();
    return;
  }
  // nature landmarks: a post sign
  ctx.fillStyle = '#a77b55'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  ctx.fillRect(x - 4, by - 92, 8, 92); ctx.strokeRect(x - 4, by - 92, 8, 92);
  if (th === 'park') {
    // gate arch
    ctx.strokeStyle = '#4f5a4c'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(x - 110, by); ctx.lineTo(x - 110, by - 150); ctx.quadraticCurveTo(x, by - 210, x + 110, by - 150); ctx.lineTo(x + 110, by); ctx.stroke();
    signBoard(ctx, x, by - 170, 170, 'Clover Park', '#e6f4dd', 21);
    return;
  }
  const label = { pond: 'Puddleby Pond', hill: 'Lookout Hill', beach: 'Seaglass Beach', garden: 'Daisy Row' }[th] || l.name;
  signBoard(ctx, x, by - 100, 180, label, '#fff6ea', 19);
}

// ---------- scene layers ----------
function sky(ctx, tod, L, t, camX) {
  const c = SKY[tod];
  const g = ctx.createLinearGradient(0, VIEW_TOP, 0, L.horizon + 40);
  g.addColorStop(0, c[0]); g.addColorStop(0.6, c[1]); g.addColorStop(1, c[2]);
  ctx.fillStyle = g; ctx.fillRect(0, VIEW_TOP, W, L.base - VIEW_TOP);
  if (tod === 'night') {
    for (let i = 0; i < 50; i++) { const x = hash01(i) * W, y = hash01(i + 99) * L.horizon * 0.85; ctx.fillStyle = `rgba(255,255,230,${0.4 + 0.5 * Math.abs(Math.sin(t * 1.5 + i))})`; ctx.fillRect(x, y, 2.4, 2.4); }
    ctx.fillStyle = '#fff6d6'; ctx.beginPath(); ctx.arc(W - 90, 170, 30, 0, 7); ctx.fill();
    ctx.fillStyle = c[0]; ctx.beginPath(); ctx.arc(W - 78, 162, 26, 0, 7); ctx.fill();
  } else {
    const sy = tod === 'evening' ? L.horizon - 40 : tod === 'morning' ? 200 : 150;
    ctx.fillStyle = tod === 'evening' ? 'rgba(255,190,120,0.35)' : 'rgba(255,240,180,0.35)'; ctx.beginPath(); ctx.arc(W - 100, sy, 70, 0, 7); ctx.fill();
    ctx.fillStyle = tod === 'evening' ? '#ffb46b' : '#ffe27a'; ctx.beginPath(); ctx.arc(W - 100, sy, 40, 0, 7); ctx.fill();
  }
  // birds drifting across
  if (tod !== 'night') {
    ctx.strokeStyle = 'rgba(80,70,90,0.55)'; ctx.lineWidth = 2.2;
    for (let i = 0; i < 4; i++) {
      const span = W + 200, x = ((t * (18 + i * 4) + i * 170 - camX * 0.02) % span + span) % span - 100, y = 250 + i * 34 + Math.sin(t * 0.8 + i) * 10, fl = Math.sin(t * 7 + i * 2) * 4;
      ctx.beginPath(); ctx.moveTo(x - 9, y - fl); ctx.quadraticCurveTo(x - 4, y - 5, x, y); ctx.quadraticCurveTo(x + 4, y - 5, x + 9, y - fl); ctx.stroke();
    }
  }
  // clouds (slow parallax + drift)
  ctx.fillStyle = tod === 'night' ? 'rgba(200,205,240,0.18)' : 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 5; i++) {
    const span = W + 300;
    let x = ((i * 260 - camX * 0.05 - t * 6) % span + span) % span - 150;
    const y = 140 + (i % 3) * 70 + hash01(i + 3) * 30, s = 0.7 + hash01(i + 7) * 0.6;
    ctx.beginPath(); ctx.arc(x, y, 26 * s, 0, 7); ctx.arc(x + 30 * s, y - 14 * s, 32 * s, 0, 7); ctx.arc(x + 64 * s, y, 24 * s, 0, 7); ctx.rect(x, y, 64 * s, 22 * s); ctx.fill();
  }
}
function hills(ctx, L, camX, tod, beachNear) {
  const night = tod === 'night';
  const layers = [[0.08, night ? '#3c4f6e' : '#bcd9b9', 60, 0.006], [0.16, night ? '#36506a' : '#a5cda2', 34, 0.011]];
  // distant mountains with snowcaps (very slow)
  ctx.fillStyle = night ? '#3a4568' : '#c9dbe6';
  ctx.beginPath(); ctx.moveTo(0, L.horizon);
  for (let x = 0; x <= W + 10; x += 8) { const wx = x + camX * 0.03; ctx.lineTo(x, L.horizon - 150 - 70 * Math.abs(Math.sin(wx * 0.004)) - 30 * Math.sin(wx * 0.011 + 2)); }
  ctx.lineTo(W, L.horizon); ctx.closePath(); ctx.fill();
  const yOf = (li, x, pf, amp, f) => { const wx = x + camX * pf + li * 300; return L.horizon - 30 + li * 40 - amp * (0.6 + 0.4 * Math.sin(wx * f) * Math.sin(wx * f * 0.37 + 1)); };
  layers.forEach(([pf, col, amp, f], li) => {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, L.base);
    for (let x = 0; x <= W + 10; x += 10) ctx.lineTo(x, yOf(li, x, pf, amp * 1.8, f));
    ctx.lineTo(W, L.base); ctx.closePath(); ctx.fill();
    // little trees & farm houses dotting the hills
    const step = li ? 46 : 64, off = camX * pf;
    for (let k = Math.floor(off / step) - 1; k < Math.ceil((off + W) / step) + 1; k++) {
      const r = hash01(k * 13.7 + li * 91); if (r < 0.45) continue;
      const x = k * step - off + r * 20, y = yOf(li, x, pf, amp * 1.8, f) + 6 + r * 10;
      if (r > 0.93) { ctx.fillStyle = night ? '#5a5f80' : '#f4e6d6'; ctx.fillRect(x - 7, y - 10, 14, 10); ctx.fillStyle = night ? '#3a3f5c' : '#d58c6c'; ctx.beginPath(); ctx.moveTo(x - 9, y - 10); ctx.lineTo(x, y - 17); ctx.lineTo(x + 9, y - 10); ctx.fill(); }
      else { ctx.fillStyle = night ? '#2f4a3e' : (li ? '#86b98a' : '#9cc59a'); const s = (li ? 9 : 6) * (0.7 + r * 0.5); ctx.beginPath(); ctx.ellipse(x, y - s, s * 0.8, s * 1.3, 0, 0, 7); ctx.fill(); }
    }
  });
  if (beachNear > 0) {
    ctx.save(); ctx.globalAlpha = beachNear;
    const top = L.horizon + 24;
    const g = ctx.createLinearGradient(0, top, 0, L.base); g.addColorStop(0, night ? '#2b4f78' : '#7cc3ea'); g.addColorStop(1, night ? '#3a6890' : '#bfe6f7');
    ctx.fillStyle = g; ctx.fillRect(0, top, W, L.base - top);
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(0, top, W, 3);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) { const x = ((i * 97 - camX * 0.3) % (W + 60) + W + 60) % (W + 60) - 30, y = top + 18 + (i % 4) * 20; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 10, y - 5, x + 20, y); ctx.stroke(); }
    // a little sailboat
    const bx = ((camX * -0.08 + 400) % (W + 200) + W + 200) % (W + 200) - 100, by = top + 30;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, by - 4); ctx.lineTo(bx, by - 34); ctx.lineTo(bx + 20, by - 6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.moveTo(bx - 16, by - 4); ctx.lineTo(bx + 24, by - 4); ctx.lineTo(bx + 16, by + 4); ctx.lineTo(bx - 10, by + 4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}
function treeLine(ctx, L, camX, tod) {
  const pf = 0.4, step = 70, night = tod === 'night';
  const k0 = Math.floor((camX * pf - 100) / step), k1 = Math.ceil((camX * pf + W + 100) / step);
  for (let k = k0; k <= k1; k++) {
    const x = k * step - camX * pf, r = hash01(k * 1.7);
    if (r < 0.28) { // distant rooftop
      ctx.fillStyle = night ? '#4a5170' : '#e8c9b6'; ctx.fillRect(x - 24, L.base - 120 - r * 40, 48, 140);
      ctx.fillStyle = night ? '#3a3f5c' : '#c99b8a'; ctx.beginPath(); ctx.moveTo(x - 30, L.base - 118 - r * 40); ctx.lineTo(x, L.base - 150 - r * 40); ctx.lineTo(x + 30, L.base - 118 - r * 40); ctx.fill();
    } else {
      ctx.fillStyle = night ? '#355447' : (r < 0.6 ? '#94c497' : '#86b98a');
      const s = 0.7 + r * 0.6; ctx.beginPath(); ctx.arc(x, L.base - 90 * s, 36 * s, 0, 7); ctx.arc(x + 22 * s, L.base - 66 * s, 30 * s, 0, 7); ctx.arc(x - 22 * s, L.base - 64 * s, 28 * s, 0, 7); ctx.rect(x - 40 * s, L.base - 66 * s, 80 * s, 70 * s); ctx.fill();
    }
  }
}
function natureSlot(ctx, th, x, by, k, t, night) {
  const r = hash01(k * 3.1);
  if (th === 'park' || th === 'garden') {
    ctx.fillStyle = night ? '#3f6a50' : '#b4dba0'; ctx.fillRect(x - SLOT / 2, by - 60, SLOT + 1, 60);
    if (th === 'park') { if (r < 0.6) tree(ctx, x + (r - 0.3) * 60, by - 8, 0.95 + r * 0.4, r, night); else bush(ctx, x, by, 110, '#86b98a', [PAL.butter, '#fff']); }
    else { picket(ctx, x - SLOT / 2, x + SLOT / 2, by); bush(ctx, x, by - 2, 120, '#8cbf78', [PAL.rose, PAL.butter, PAL.lilac]); if (r > 0.5) house(ctx, x, by - 50, k, night); }
    // low iron fence for the park
    if (th === 'park') { ctx.strokeStyle = '#4f5a4c'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - SLOT / 2, by - 24); ctx.lineTo(x + SLOT / 2, by - 24); for (let i = 0; i < 8; i++) { ctx.moveTo(x - SLOT / 2 + i * 20 + 4, by); ctx.lineTo(x - SLOT / 2 + i * 20 + 4, by - 34); } ctx.stroke(); }
  } else if (th === 'pond') {
    ctx.fillStyle = night ? '#2f5f78' : '#94cdea'; ctx.beginPath(); ctx.ellipse(x, by - 40, SLOT * 0.62, 44, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 40 + Math.sin(t + k) * 6, by - 46); ctx.lineTo(x - 10 + Math.sin(t + k) * 6, by - 46); ctx.stroke();
    if (r > 0.45) { // duck
      const dx = x + Math.sin(t * 0.6 + k) * 30, dy = by - 50 + Math.sin(t * 2 + k) * 1.5;
      ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.ellipse(dx, dy, 18, 10, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(dx + 14, dy - 12, 8, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f2a33a'; ctx.beginPath(); ctx.moveTo(dx + 21, dy - 13); ctx.lineTo(dx + 30, dy - 11); ctx.lineTo(dx + 21, dy - 8); ctx.fill();
      ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(dx + 16, dy - 14, 1.8, 0, 7); ctx.fill();
    }
    ctx.strokeStyle = '#5f8a4c'; ctx.lineWidth = 3;
    for (let i = 0; i < 5; i++) { const rx = x - 60 + i * 26 + r * 10; ctx.beginPath(); ctx.moveTo(rx, by); ctx.quadraticCurveTo(rx + 3, by - 30, rx + Math.sin(t + i) * 3, by - 50 - i % 2 * 10); ctx.stroke();
      if (i % 2) { ctx.fillStyle = '#8a5a3a'; ctx.beginPath(); ctx.ellipse(rx + Math.sin(t + i) * 3, by - 50 - 10, 3.5, 9, 0, 0, 7); ctx.fill(); } }
    if (r < 0.25) tree(ctx, x + 50, by - 4, 0.9, 0.4, night);
  } else if (th === 'hill') {
    ctx.fillStyle = night ? '#3c6450' : '#a8d197';
    ctx.beginPath(); ctx.moveTo(x - SLOT / 2, by); ctx.lineTo(x - SLOT / 2, by - 90 - Math.sin(k * 0.9) * 40); ctx.quadraticCurveTo(x, by - 120 - Math.sin(k * 0.9 + 0.5) * 40, x + SLOT / 2 + 1, by - 90 - Math.sin((k + 1) * 0.9) * 40); ctx.lineTo(x + SLOT / 2 + 1, by); ctx.fill();
    for (let i = 0; i < 6; i++) { ctx.fillStyle = [PAL.butter, '#fff', PAL.lilac][i % 3]; ctx.beginPath(); ctx.arc(x - 60 + i * 24, by - 20 - ((i * 17 + k * 5) % 40), 3.5, 0, 7); ctx.fill(); }
    if (r < 0.3) tree(ctx, x, by - 30, 0.8, r, night);
  } else if (th === 'beach') {
    ctx.fillStyle = '#f3dca8'; ctx.beginPath(); ctx.moveTo(x - SLOT / 2, by); ctx.lineTo(x - SLOT / 2, by - 30); ctx.quadraticCurveTo(x, by - 56 - r * 20, x + SLOT / 2 + 1, by - 30); ctx.lineTo(x + SLOT / 2 + 1, by); ctx.fill();
    if (r < 0.45) { // beach hut
      const c = [PAL.sky, PAL.rose, PAL.butter, PAL.mint][k & 3];
      ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
      ctx.fillStyle = c; ctx.fillRect(x - 32, by - 112, 64, 92); ctx.strokeRect(x - 32, by - 112, 64, 92);
      ctx.fillStyle = '#fff'; for (let i = 0; i < 4; i++) ctx.fillRect(x - 30 + i * 16, by - 110, 6, 88);
      ctx.fillStyle = PAL.terracotta; ctx.beginPath(); ctx.moveTo(x - 40, by - 110); ctx.lineTo(x, by - 140); ctx.lineTo(x + 40, by - 110); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (r < 0.7) { ctx.strokeStyle = '#7fa77f'; ctx.lineWidth = 3; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(x - 20 + i * 8, by - 26); ctx.quadraticCurveTo(x - 30 + i * 12, by - 60, x - 40 + i * 16, by - 70); ctx.stroke(); } }
    // gull
    const gx = x + Math.sin(t * 0.7 + k) * 40, gy = by - 220 - r * 60 + Math.sin(t * 3 + k) * 6;
    ctx.strokeStyle = night ? '#ccd' : PAL.cocoa; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(gx - 12, gy); ctx.quadraticCurveTo(gx - 6, gy - 7 - Math.sin(t * 8 + k) * 3, gx, gy); ctx.quadraticCurveTo(gx + 6, gy - 7 - Math.sin(t * 8 + k) * 3, gx + 12, gy); ctx.stroke();
  }
}
function houseSlot(ctx, x, by, k, night) {
  const r = hash01(k * 5.3);
  if (r < 0.14) { tree(ctx, x, by - 4, 1, r * 3, night); bush(ctx, x + 40, by, 60, '#8cbf78', [PAL.rose]); return; }
  house(ctx, x, by - 6, k, night);
  if (r > 0.6) picket(ctx, x - SLOT / 2 + 4, x + SLOT / 2 - 4, by); else bush(ctx, x - 30, by, 70, '#8cbf78', r > 0.4 ? [PAL.rose, PAL.butter] : null);
}
function lampPost(ctx, x, by, night) {
  ctx.fillStyle = '#4f5a4c'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2;
  ctx.fillRect(x - 4, by - 220, 8, 220);
  ctx.beginPath(); ctx.moveTo(x - 14, by); ctx.lineTo(x + 14, by); ctx.lineTo(x + 8, by - 18); ctx.lineTo(x - 8, by - 18); ctx.closePath(); ctx.fill();
  ctx.fillStyle = night ? '#ffe79a' : '#fff6d8'; ctx.beginPath(); ctx.moveTo(x - 14, by - 222); ctx.lineTo(x + 14, by - 222); ctx.lineTo(x + 10, by - 252); ctx.lineTo(x - 10, by - 252); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#4f5a4c'; ctx.beginPath(); ctx.moveTo(x - 16, by - 252); ctx.lineTo(x, by - 266); ctx.lineTo(x + 16, by - 252); ctx.closePath(); ctx.fill();
  if (night) { const g = ctx.createRadialGradient(x, by - 236, 4, x, by - 236, 120); g.addColorStop(0, 'rgba(255,230,150,0.45)'); g.addColorStop(1, 'rgba(255,230,150,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, by - 236, 120, 0, 7); ctx.fill(); }
}
function pavement(ctx, street, camX, L, night) {
  const k0 = Math.floor((camX - SLOT) / SLOT), k1 = Math.ceil((camX + W + SLOT) / SLOT);
  for (let k = k0; k <= k1; k++) {
    const wx = k * SLOT, x = wx - camX, kind = groundKind(themeAt(street, wx + SLOT / 2));
    if (kind === 'paving') {
      ctx.fillStyle = night ? '#9b98a6' : '#e9dfd2'; ctx.fillRect(x, L.base, SLOT + 1, L.curb - L.base);
      ctx.strokeStyle = night ? 'rgba(40,40,60,0.35)' : 'rgba(120,95,75,0.25)'; ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) { const sx = x + i * 40; ctx.beginPath(); ctx.moveTo(sx + 10, L.base); ctx.lineTo(sx, L.curb); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(x, (L.base + L.curb) / 2); ctx.lineTo(x + SLOT, (L.base + L.curb) / 2); ctx.stroke();
    } else if (kind === 'field') {
      // Clover Park's off-leash field: proper mown grass with stripes, clover and daisies
      const dh = L.curb - L.base;
      ctx.fillStyle = night ? '#3f6a50' : '#8fcb7a'; ctx.fillRect(x, L.base, SLOT + 1, dh);
      ctx.fillStyle = night ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.13)';
      for (let i = 0; i < 4; i++) { const sx = x + i * 40; ctx.beginPath(); ctx.moveTo(sx + 14, L.base); ctx.lineTo(sx + 34, L.base); ctx.lineTo(sx + 20, L.curb); ctx.lineTo(sx, L.curb); ctx.closePath(); if (i % 2 === 0) ctx.fill(); }
      ctx.strokeStyle = night ? '#2f5a40' : '#6aae5c'; ctx.lineWidth = 2.2;
      for (let i = 0; i < 16; i++) { const gx = x + hash01(k * 11 + i) * SLOT, gy = L.base + 10 + hash01(k * 5 + i * 3) * (dh - 14); ctx.beginPath(); ctx.moveTo(gx - 3, gy); ctx.lineTo(gx - 5, gy - 8); ctx.moveTo(gx, gy); ctx.lineTo(gx + 1, gy - 10); ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 6, gy - 7); ctx.stroke(); }
      for (let i = 0; i < 6; i++) {
        const fx = x + hash01(k * 17 + i * 7) * SLOT, fy = L.base + 12 + hash01(k * 13 + i) * (dh - 20), clover = i % 3 === 0;
        if (clover) { ctx.fillStyle = night ? '#4f8060' : '#5f9e54'; for (let a = 0; a < 3; a++) { ctx.beginPath(); ctx.arc(fx + Math.cos(a * 2.1) * 4, fy + Math.sin(a * 2.1) * 4, 4, 0, 7); ctx.fill(); } }
        else { ctx.fillStyle = '#fff'; for (let a = 0; a < 5; a++) { ctx.beginPath(); ctx.arc(fx + Math.cos(a * 1.26) * 4, fy + Math.sin(a * 1.26) * 4, 2.8, 0, 7); ctx.fill(); } ctx.fillStyle = PAL.butter; ctx.beginPath(); ctx.arc(fx, fy, 2.4, 0, 7); ctx.fill(); }
      }
    } else if (kind === 'path') {
      ctx.fillStyle = night ? '#4d7258' : '#a8d197'; ctx.fillRect(x, L.base, SLOT + 1, L.curb - L.base);
      ctx.fillStyle = night ? '#9c8f7e' : '#e6cfa5'; ctx.fillRect(x, L.base + 12, SLOT + 1, L.curb - L.base - 20);
      ctx.fillStyle = 'rgba(120,90,60,0.25)';
      for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.ellipse(x + hash01(k * 9 + i) * SLOT, L.base + 18 + hash01(k * 7 + i) * (L.curb - L.base - 32), 4, 2.5, 0, 0, 7); ctx.fill(); }
      ctx.strokeStyle = night ? '#3f6a50' : '#7fb06f'; ctx.lineWidth = 2.5;
      for (let i = 0; i < 6; i++) { const gx = x + i * 27 + 6; ctx.beginPath(); ctx.moveTo(gx, L.base + 14); ctx.lineTo(gx + 3, L.base + 4); ctx.moveTo(gx + 6, L.base + 14); ctx.lineTo(gx + 8, L.base + 2); ctx.stroke(); }
    } else {
      ctx.fillStyle = night ? '#8a7560' : '#d9b48a'; ctx.fillRect(x, L.base, SLOT + 1, L.curb - L.base);
      ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.lineWidth = 2;
      for (let yy = L.base + 14; yy < L.curb; yy += 14) { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + SLOT, yy); ctx.stroke(); }
      for (let i = 0; i < 3; i++) { const sx = x + ((i * 53 + k * 31) % SLOT); ctx.beginPath(); ctx.moveTo(sx, L.base); ctx.lineTo(sx, L.curb); ctx.stroke(); }
    }
  }
  ctx.fillStyle = 'rgba(59,42,34,0.12)'; ctx.fillRect(0, L.base, W, 6);
}

// World x of the lamp posts between x0 and x1 (the same ones drawStreetBack draws).
export function lampXs(street, x0, x1) {
  const out = [];
  for (let k = Math.floor((x0 - 230) / 480); k <= Math.ceil((x1 - 230) / 480); k++) {
    const wx = k * 480 + 230;
    if (wx < x0 || wx > x1 || NATURE.has(themeAt(street, wx)) || street.landmarks.some(l => Math.abs(l.x - wx) < 170)) continue;
    out.push(wx);
  }
  return out;
}
// Where the shopkeeper / baker stands to toss a treat (offset from the landmark x).
export const DOOR_X = { bakery: 66, shop: -30 };

// Draw everything behind the characters. Returns the layout.
export function drawStreetBack(ctx, street, camX, t, tod, H, extras) {
  const L = layout(H), night = tod === 'night';
  const mid = themeAt(street, camX + W / 2);
  let beachNear = 0;
  for (const l of street.landmarks) if (l.theme === 'beach') beachNear = Math.max(beachNear, 1 - Math.min(1, Math.max(0, Math.abs(l.x - camX - W / 2) - 250) / 300));
  if (mid === 'hill') beachNear = Math.max(beachNear, 0.55);
  sky(ctx, tod, L, t, camX);
  hills(ctx, L, camX, tod, beachNear);
  treeLine(ctx, L, camX, tod);

  // facade layer
  const k0 = Math.floor((camX - SLOT * 2) / SLOT), k1 = Math.ceil((camX + W + SLOT * 2) / SLOT);
  for (let k = k0; k <= k1; k++) {
    const cx = k * SLOT + SLOT / 2, x = cx - camX;
    const th = themeAt(street, cx);
    const nearBuilding = street.landmarks.some(l => !NATURE.has(l.theme) && Math.abs(l.x - cx) < 200);
    if (nearBuilding) continue;
    if (NATURE.has(th)) natureSlot(ctx, th, x, L.base, k, t, night);
    else houseSlot(ctx, x, L.base, k, night);
  }
  for (const l of street.landmarks) { const x = l.x - camX; if (x > -260 && x < W + 260) landmark(ctx, l, x, L.base, t, night); }
  if (extras) extras(L);
  // lamp posts every ~3 slots (not in nature zones)
  for (const wx of lampXs(street, camX - 100, camX + W + 100)) lampPost(ctx, wx - camX, L.base + 8, night);
  pavement(ctx, street, camX, L, night);
  return L;
}

// Kerb, road and foreground (drawn after the characters).
export function drawStreetFront(ctx, street, camX, t, tod, H) {
  const L = layout(H), night = tod === 'night';
  ctx.fillStyle = night ? '#6f6c7c' : '#cbbfb2'; ctx.fillRect(0, L.curb, W, 14);
  ctx.fillStyle = 'rgba(59,42,34,0.25)'; ctx.fillRect(0, L.curb + 14, W, 4);
  ctx.fillStyle = night ? '#4a4858' : '#8f8794'; ctx.fillRect(0, L.curb + 18, W, (VIEW_BOTTOM ?? H) - L.curb - 18);
  // road texture and dashes (closer to camera: faster parallax)
  const pf = 1.25, ry = L.curb + 18 + (H - L.curb - 18) * 0.42;
  ctx.fillStyle = night ? '#dcd5a8' : '#fff4cf';
  for (let k = Math.floor(camX * pf / 140) - 1; k < Math.ceil((camX * pf + W) / 140) + 1; k++) { const x = k * 140 - camX * pf; roundRect(ctx, x, ry, 76, 10, 5); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let i = 0; i < 40; i++) { const x = ((hash01(i) * 900 - camX * pf) % 900 + 900) % 900 - 100, y = L.curb + 30 + hash01(i + 40) * (H - L.curb - 40); ctx.fillRect(x, y, 6, 3); }
  // kerb-side tufts & flowers
  for (let k = Math.floor(camX / 90) - 1; k < Math.ceil((camX + W) / 90) + 1; k++) {
    const r = hash01(k * 2.3); if (r < 0.55) continue;
    const x = k * 90 - camX + r * 40, y = L.curb + 2;
    ctx.strokeStyle = night ? '#3f6a50' : '#6fa461'; ctx.lineWidth = 3; ctx.beginPath();
    for (let i = -2; i <= 2; i++) { ctx.moveTo(x + i * 4, y); ctx.quadraticCurveTo(x + i * 6, y - 10, x + i * 8, y - 16 - (i & 1) * 4); }
    ctx.stroke();
    if (r > 0.8) { ctx.fillStyle = [PAL.butter, PAL.rose, '#fff'][k & 1 ? 0 : 1]; ctx.beginPath(); ctx.arc(x, y - 18, 4.5, 0, 7); ctx.fill(); }
  }
  if (night) { ctx.fillStyle = 'rgba(20,30,70,0.18)'; ctx.fillRect(0, VIEW_TOP, W, (VIEW_BOTTOM ?? H) - VIEW_TOP); }
}

// Bench prop (drawn at the pavement's back edge).
export function drawBench(ctx, x, by) {
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.fillStyle = '#b9825a';
  for (let i = 0; i < 3; i++) { roundRect(ctx, x - 80, by - 74 + i * 14, 160, 10, 4); ctx.fill(); ctx.stroke(); }
  roundRect(ctx, x - 86, by - 30, 172, 12, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#4f5a4c'; for (const lx of [-70, 66]) { ctx.fillRect(x + lx, by - 30, 6, 30); }
}
