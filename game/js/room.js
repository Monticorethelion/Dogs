// Room art for the home scene: wall, window with a real-clock sky, floor, rug, dog bed, bowls,
// toy basket, wall decorations and time-of-day lighting. All procedural.
//
// API
//   DECOR                         catalog of decor variants by slot (wallpaper, floor, rug, bed) -> { id: { name, ... } }
//   roomLayout(H)                 positions of everything (floor band, bed, bowls, basket, walk area)
//   drawRoomBack(ctx, decor, L, { now, t })   wall, window, floor, rug (static parts cached)
//   drawBed(ctx, id, x, y, part, t)           part = 'back' | 'front' (dogs nap between the two)
//   drawBowl(ctx, x, y, kind, level, opts)    kind = 'food' | 'water'; level 0..1
//   drawBasket(ctx, x, y, toys, t)            toys = list of toy ids to peek out
//   drawLighting(ctx, L, now, t)              night tint + warm lamp glow, call after the dogs
//   hourOf(now), daylight(hour)
import { W } from './config.js';
import { NAV_H } from './nav.js';
import { PAL, roundRect } from './ui.js';

// ---------------------------------------------------------------- decor catalog
export const DECOR = {
  wallpaper: {
    cream:  { name: 'Cream Dots',      base: '#fbeedb', alt: '#f3dcc0', accent: '#e9b98f', curtain: '#ef8a6a' },
    mint:   { name: 'Mint Stripes',    base: '#dcefdc', alt: '#c7e4c9', accent: '#8fbf96', curtain: '#f4a7b9' },
    rose:   { name: 'Rosy Blossoms',   base: '#fbe1e3', alt: '#f6c9cf', accent: '#e58f9e', curtain: '#9cc5a1' },
    sky:    { name: 'Cloud Nine',      base: '#dcecf7', alt: '#ffffff', accent: '#9ccbe8', curtain: '#ffd97a' },
    lilac:  { name: 'Lilac Trellis',   base: '#ece3f6', alt: '#d9c9ee', accent: '#b49ad9', curtain: '#f7b98b' },
    butter: { name: 'Sunny Pawprints', base: '#fff1c4', alt: '#f8df98', accent: '#e8b74e', curtain: '#9cc5a1' },
    stripes: { name: 'Candy Stripes',  base: '#fbe3c4', alt: '#f4a7b9', accent: '#fff6ea', curtain: '#9cc5a1' },
    stars:  { name: 'Starry Night',    base: '#3d4a7a', alt: '#ffd97a', accent: '#c7b6e8', curtain: '#ffd97a', dark: true },
  },
  floor: {
    wood:     { name: 'Honey Planks',  a: '#e2b07a', b: '#d39d65', line: '#b57d4a' },
    darkwood: { name: 'Walnut Planks', a: '#9a6743', b: '#8a5a39', line: '#6c4129' },
    birch:    { name: 'Birch Planks',  a: '#f0dcb8', b: '#e6cda3', line: '#c9a877' },
    tile:     { name: 'Terracotta Tile', a: '#e9a27e', b: '#f6dcc4', line: '#c87b5b' },
    carpet:   { name: 'Moss Carpet',   a: '#a9c8a0', b: '#9dbe94', line: '#86a87e' },
    checker:  { name: 'Checkerboard',  a: '#fff6ea', b: '#4a4e69', line: '#3a3d55' },
  },
  rug: {
    none:    { name: 'No Rug' },
    round:   { name: 'Peach Round Rug', a: '#f7b98b', b: '#fff1de', c: '#ef8a6a' },
    stripe:  { name: 'Striped Runner',  a: '#9cc5a1', b: '#fff6ea', c: '#5f9a6a' },
    bone:    { name: 'Bone Rug',        a: '#fff1de', b: '#f3dcc0', c: '#c8a27e' },
    paw:     { name: 'Paw Print Rug',   a: '#c7b6e8', b: '#e7dcf7', c: '#8f78bf' },
    rainbow: { name: 'Rainbow Rug',     a: '#f4a7b9', b: '#ffd97a', c: '#a9d6f0' },
    round_red: { name: 'Round Red Rug', a: '#d9534a', b: '#ffd97a', c: '#f7b98b' },
    oval_blue: { name: 'Oval Blue Rug', a: '#4a7fd8', b: '#a9d6f0', c: '#2f5fae' },
  },
  bed: {
    basic:  { name: 'Comfy Cushion', a: '#c8644a', b: '#f7d9bf', c: '#9e4a35' },
    donut:  { name: 'Fluffy Donut',  a: '#efe6dc', b: '#d9c7b5', c: '#bba48d' },
    basket: { name: 'Wicker Basket', a: '#c99a5b', b: '#f4a7b9', c: '#9a6f3a' },
    royal:  { name: 'Royal Velvet',  a: '#7b3b8c', b: '#c7a3d6', c: '#e5b94a' },
    cushion: { name: 'Cloud Cushion', a: '#a9d6f0', b: '#e6f4fb', c: '#7fb3d2' },
    tent:   { name: 'Teepee Tent',   a: '#f3ece2', b: '#5a3d31', c: '#c8a27e' },
    sofa:   { name: 'Tiny Sofa',     a: '#7c4a8a', b: '#a274b0', c: '#ffd97a' },
  },
};
const pick = (slot, id, def) => DECOR[slot][id] || DECOR[slot][def];

// ---------------------------------------------------------------- layout
export function roomLayout(H) {
  const bottom = H - NAV_H - 96;                         // top edge of the action bar
  const floorTop = Math.round(150 + (bottom - 150) * 0.42);
  const walkY0 = floorTop + 46, walkY1 = bottom - 14;
  const winH = Math.max(130, Math.min(210, floorTop - 240));
  return {
    H, bottom, floorTop, walkY0, walkY1, walkX0: 40, walkX1: W - 40,
    window: { x: 222, y: floorTop - 62 - winH, w: 200, h: winH },
    clock: floorTop - 70 - winH * 0.72 > floorTop - 205 ? { x: 470, y: floorTop - 118 } : { x: 96, y: floorTop - 70 - winH * 0.72 },
    shelf: { x: 40, y: floorTop - 92, w: 130 },
    bed: { x: 104, y: floorTop + 74, w: 156 },
    // bowls sit in the front corners so eating and drinking happen big and close to the player
    food: { x: 84, y: bottom - 26 },
    water: { x: W - 84, y: bottom - 26 },
    basket: { x: 492, y: floorTop + 46 },
    rug: { x: W / 2 + 20, y: floorTop + (bottom - floorTop) * 0.6, rx: 175, ry: 62 },
    front: { x: W / 2, y: bottom - 40 },                    // where dogs come when called
  };
}
// Depth scale for things standing on the floor at y.
export function depthScale(L, y) { return 0.86 + 0.42 * Math.max(0, Math.min(1, (y - L.walkY0) / (L.walkY1 - L.walkY0))); }

// ---------------------------------------------------------------- time of day
export function hourOf(now) { const d = new Date(now); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; }
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function daylight(h) { return smooth(5.5, 8, h) * (1 - smooth(18, 20.5, h)); }
const SKY = [
  [0, '#0f1a3d', '#2a2f5e'], [5, '#1d2452', '#6a5a8a'], [6.5, '#f3a08e', '#ffd6a5'], [8, '#7fc4ef', '#d8f0fb'],
  [12, '#6db9ee', '#cdeefc'], [17, '#82bfe8', '#ffe2b4'], [19, '#e9876b', '#f9c58d'], [20.5, '#3a3770', '#a06a8a'],
  [22, '#121c42', '#2c3263'], [24, '#0f1a3d', '#2a2f5e'],
];
function hex2rgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function mix(a, b, t) { const A = hex2rgb(a), B = hex2rgb(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; }
function skyAt(h) {
  for (let i = 0; i < SKY.length - 1; i++) {
    const [h0, t0, b0] = SKY[i], [h1, t1, b1] = SKY[i + 1];
    if (h >= h0 && h <= h1) { const k = (h - h0) / (h1 - h0); return [mix(t0, t1, k), mix(b0, b1, k)]; }
  }
  return [SKY[0][1], SKY[0][2]];
}

// ---------------------------------------------------------------- static layer cache
let cache = null, cacheKey = '';
export function drawRoomBack(ctx, decor, L, { now, t, pixelRatio = 2 }) {
  const d = decor || {};
  const key = [d.wallpaper, d.floor, d.rug, L.H, pixelRatio].join('|');
  if (key !== cacheKey && typeof document !== 'undefined') {
    cache = cache || document.createElement('canvas');
    cache.width = Math.round(W * pixelRatio); cache.height = Math.round(L.H * pixelRatio);
    const c = cache.getContext('2d');
    c.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    c.clearRect(0, 0, W, L.H);
    paintStatic(c, d, L);
    cacheKey = key;
  }
  if (cache) ctx.drawImage(cache, 0, 0, W, L.H); else paintStatic(ctx, d, L);
  const h = hourOf(now);
  drawWindow(ctx, d, L, h, t);
  drawSunbeam(ctx, L, h);
  drawClock(ctx, L, now);
  drawLights(ctx, L, h, t);
}

function paintStatic(ctx, d, L) {
  drawWall(ctx, pick('wallpaper', d.wallpaper, 'cream'), L);
  drawFloor(ctx, pick('floor', d.floor, 'wood'), L);
  if (d.rug && d.rug !== 'none' && DECOR.rug[d.rug]) drawRug(ctx, d.rug, DECOR.rug[d.rug], L);
  drawShelf(ctx, L, pick('wallpaper', d.wallpaper, 'cream'));
}

// ---------------------------------------------------------------- wall
function drawWall(ctx, wp, L) {
  const ft = L.floorTop;
  ctx.fillStyle = wp.base; ctx.fillRect(0, 0, W, ft);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, ft); ctx.clip();
  const id = Object.keys(DECOR.wallpaper).find(k => DECOR.wallpaper[k] === wp);
  ctx.fillStyle = wp.alt; ctx.strokeStyle = wp.alt;
  if (id === 'mint') {
    for (let x = 0; x < W; x += 44) { ctx.fillRect(x, 0, 18, ft); }
    ctx.fillStyle = wp.accent; ctx.globalAlpha = 0.35;
    for (let x = 31; x < W; x += 44) for (let y = 20; y < ft; y += 40) { ctx.beginPath(); ctx.ellipse(x, y, 2.5, 5, 0.6, 0, 7); ctx.fill(); }
  } else if (id === 'rose') {
    for (let row = 0, y = 18; y < ft; y += 46, row++) for (let x = (row % 2) * 30 + 14; x < W; x += 60) flower(ctx, x, y, 7, wp.accent, wp.alt);
  } else if (id === 'sky') {
    for (let row = 0, y = 30; y < ft; y += 70, row++) for (let x = (row % 2) * 60 + 10; x < W + 40; x += 120) cloud(ctx, x, y, 0.55, wp.alt);
  } else if (id === 'lilac') {
    ctx.lineWidth = 2; ctx.globalAlpha = 0.8;
    for (let x = -ft; x < W; x += 36) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + ft, ft); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + ft, 0); ctx.lineTo(x, ft); ctx.stroke(); }
    ctx.fillStyle = wp.accent; ctx.globalAlpha = 0.5;
    for (let x = 0; x < W; x += 36) for (let y = 0; y < ft; y += 36) { ctx.beginPath(); ctx.arc(x, y, 2.5, 0, 7); ctx.fill(); }
  } else if (id === 'butter') {
    ctx.globalAlpha = 0.5;
    for (let row = 0, y = 26; y < ft; y += 52, row++) for (let x = (row % 2) * 34 + 18; x < W; x += 68) miniPaw(ctx, x, y, 0.45 * (row % 2 ? 1 : -1), wp.accent);
  } else if (id === 'stripes') {
    for (let x = 0; x < W; x += 40) { ctx.fillStyle = wp.alt; ctx.fillRect(x, 0, 15, ft); ctx.fillStyle = wp.accent; ctx.fillRect(x + 22, 0, 5, ft); }
  } else if (id === 'stars') {
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 90; i++) { ctx.beginPath(); ctx.arc(rnd() * W, rnd() * ft, 0.8 + rnd() * 1.2, 0, 7); ctx.fill(); }
    for (let row = 0, y = 26; y < ft; y += 54, row++) for (let x = (row % 2) * 36 + 20; x < W; x += 72) star5(ctx, x + rnd() * 8, y + rnd() * 8, 6 + rnd() * 4, wp.alt, rnd() * 1.2);
    ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(470, 40, 16, 0, 7); ctx.fill(); ctx.fillStyle = wp.base; ctx.beginPath(); ctx.arc(478, 34, 14, 0, 7); ctx.fill();
  } else { // cream dots
    for (let row = 0, y = 14; y < ft; y += 28, row++) for (let x = (row % 2) * 14 + 7; x < W; x += 28) { ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); }
  }
  ctx.restore();
  // soft vignette at the top and corners for depth
  let g = ctx.createLinearGradient(0, 0, 0, ft);
  g.addColorStop(0, 'rgba(90,61,49,0.16)'); g.addColorStop(0.5, 'rgba(90,61,49,0)'); g.addColorStop(1, 'rgba(90,61,49,0.08)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, ft);
  g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, 'rgba(90,61,49,0.12)'); g.addColorStop(0.15, 'rgba(90,61,49,0)'); g.addColorStop(0.85, 'rgba(90,61,49,0)'); g.addColorStop(1, 'rgba(90,61,49,0.12)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, ft);
  // wainscot rail + skirting board
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(0, ft - 64, W, 5);
  ctx.fillStyle = 'rgba(90,61,49,0.12)'; ctx.fillRect(0, ft - 59, W, 2);
  ctx.fillStyle = '#fff6ea'; ctx.fillRect(0, ft - 22, W, 22);
  ctx.fillStyle = 'rgba(90,61,49,0.15)'; ctx.fillRect(0, ft - 22, W, 3);
  ctx.fillStyle = 'rgba(90,61,49,0.3)'; ctx.fillRect(0, ft - 2, W, 3);
}
function star5(ctx, x, y, r, c, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillStyle = c; ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill(); ctx.restore();
}
function flower(ctx, x, y, r, c, c2) {
  ctx.save(); ctx.globalAlpha = 0.75; ctx.fillStyle = c2;
  for (let i = 0; i < 5; i++) { const a = i * 1.2566; ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7, r * 0.55, 0, 7); ctx.fill(); }
  ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r * 0.35, 0, 7); ctx.fill(); ctx.restore();
}
function cloud(ctx, x, y, s, c) {
  ctx.fillStyle = c; ctx.beginPath();
  ctx.arc(x, y, 18 * s, 0, 7); ctx.arc(x + 20 * s, y - 8 * s, 22 * s, 0, 7); ctx.arc(x + 42 * s, y, 17 * s, 0, 7); ctx.rect(x, y, 42 * s, 17 * s); ctx.fill();
}
export function miniPaw(ctx, x, y, rot, c) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillStyle = c;
  ctx.beginPath(); ctx.ellipse(0, 4, 7, 6, 0, 0, 7); ctx.fill();
  for (const [px, py] of [[-8, -3], [-3, -8], [3, -8], [8, -3]]) { ctx.beginPath(); ctx.ellipse(px, py, 3, 3.8, 0, 0, 7); ctx.fill(); }
  ctx.restore();
}

// ---------------------------------------------------------------- floor
function drawFloor(ctx, fl, L) {
  const ft = L.floorTop, fb = L.H, vx = W / 2, vy = ft - 700;
  const id = Object.keys(DECOR.floor).find(k => DECOR.floor[k] === fl);
  ctx.save(); ctx.beginPath(); ctx.rect(0, ft, W, fb - ft); ctx.clip();
  ctx.fillStyle = fl.a; ctx.fillRect(0, ft, W, fb - ft);
  const xAt = (x0, y) => vx + (x0 - vx) * (y - vy) / (fb - vy); // x0 at the bottom edge
  if (id === 'tile') {
    const rows = []; let y = ft, h = 26; while (y < fb) { rows.push([y, Math.min(fb, y + h)]); y += h; h *= 1.16; }
    rows.forEach(([y0, y1], r) => {
      for (let i = -14; i < 14; i++) {
        if ((i + r) % 2 === 0) continue;
        const a = vx + i * 78, b = a + 78;
        ctx.fillStyle = fl.b; ctx.beginPath();
        ctx.moveTo(xAt(a, y0), y0); ctx.lineTo(xAt(b, y0), y0); ctx.lineTo(xAt(b, y1), y1); ctx.lineTo(xAt(a, y1), y1); ctx.fill();
      }
    });
    ctx.strokeStyle = fl.line; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.5;
    for (const [y0] of rows) { ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(W, y0); ctx.stroke(); }
    for (let i = -14; i < 15; i++) { const a = vx + i * 78; ctx.beginPath(); ctx.moveTo(xAt(a, ft), ft); ctx.lineTo(a, fb); ctx.stroke(); }
  } else if (id === 'checker') {
    const rows = []; let y = ft, h = 24; while (y < fb) { rows.push([y, Math.min(fb, y + h)]); y += h; h *= 1.14; }
    rows.forEach(([y0, y1], r) => {
      for (let i = -16; i < 16; i++) {
        if ((i + r) % 2 === 0) continue;
        const a = vx + i * 60, b = a + 60;
        ctx.fillStyle = fl.b; ctx.beginPath();
        ctx.moveTo(xAt(a, y0), y0); ctx.lineTo(xAt(b, y0), y0); ctx.lineTo(xAt(b, y1), y1); ctx.lineTo(xAt(a, y1), y1); ctx.fill();
      }
    });
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(0, ft, W, (fb - ft) * 0.35);
  } else if (id === 'carpet') {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 1400; i++) {
      const y = ft + rnd() * (fb - ft), x = rnd() * W;
      ctx.fillStyle = rnd() < 0.5 ? fl.b : fl.line; ctx.globalAlpha = 0.5;
      ctx.fillRect(x, y, 2, 3);
    }
  } else { // planks
    const n = 22;
    for (let i = -n; i <= n; i++) {
      const a = vx + i * 46, b = a + 46;
      ctx.fillStyle = (i & 1) ? fl.a : fl.b;
      ctx.beginPath(); ctx.moveTo(xAt(a, ft), ft); ctx.lineTo(xAt(b, ft), ft); ctx.lineTo(b, fb); ctx.lineTo(a, fb); ctx.fill();
      ctx.strokeStyle = fl.line; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(xAt(a, ft), ft); ctx.lineTo(a, fb); ctx.stroke();
      // staggered plank joints
      let y = ft + ((i * 37) % 60 + 60) % 60 + 10, h = 70;
      while (y < fb) {
        ctx.beginPath(); ctx.moveTo(xAt(a, y), y); ctx.lineTo(xAt(b, y), y); ctx.stroke();
        // grain
        ctx.save(); ctx.globalAlpha = 0.18; ctx.lineWidth = 1;
        const ym = y + h * 0.4; ctx.beginPath(); ctx.moveTo(xAt(a + 12, ym), ym); ctx.quadraticCurveTo(xAt(a + 22, ym + 8), ym + 8, xAt(a + 34, ym + 2), ym + 2); ctx.stroke(); ctx.restore();
        y += h; h *= 1.12;
      }
    }
  }
  ctx.restore();
  // depth shading: darker near the wall, slight highlight in the middle
  const g = ctx.createLinearGradient(0, ft, 0, fb);
  g.addColorStop(0, 'rgba(59,42,34,0.28)'); g.addColorStop(0.18, 'rgba(59,42,34,0.06)'); g.addColorStop(1, 'rgba(59,42,34,0.12)');
  ctx.fillStyle = g; ctx.fillRect(0, ft, W, fb - ft);
  const g2 = ctx.createRadialGradient(W / 2, ft + 160, 40, W / 2, ft + 160, 420);
  g2.addColorStop(0, 'rgba(255,240,215,0.18)'); g2.addColorStop(1, 'rgba(255,240,215,0)');
  ctx.fillStyle = g2; ctx.fillRect(0, ft, W, fb - ft);
}

// ---------------------------------------------------------------- rugs
function drawRug(ctx, id, r, L) {
  const { x, y, rx, ry } = L.rug;
  ctx.save();
  ctx.fillStyle = 'rgba(59,42,34,0.16)'; ctx.beginPath(); ctx.ellipse(x, y + 6, rx + 4, ry + 4, 0, 0, 7); ctx.fill();
  if (id === 'round') {
    for (let i = 0; i < 4; i++) {
      const k = 1 - i * 0.22; ctx.fillStyle = [r.a, r.b, r.c, r.b][i];
      ctx.beginPath(); ctx.ellipse(x, y, rx * k, ry * k, 0, 0, 7); ctx.fill();
    }
    ctx.strokeStyle = r.c; ctx.lineWidth = 2; ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.ellipse(x, y, rx - 8, ry - 5, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    fringe(ctx, x, y, rx, ry, r.b);
  } else if (id === 'stripe') {
    const w = rx * 1.05, h = ry * 1.1, sk = 22;
    ctx.beginPath(); ctx.moveTo(x - w + sk, y - h); ctx.lineTo(x + w - sk, y - h); ctx.lineTo(x + w, y + h); ctx.lineTo(x - w, y + h); ctx.closePath();
    ctx.fillStyle = r.b; ctx.fill(); ctx.save(); ctx.clip();
    for (let i = 0; i < 9; i++) { if (i % 2) continue; const yy = y - h + i * (2 * h / 9); ctx.fillStyle = i % 4 ? r.a : r.c; ctx.fillRect(x - w, yy, 2 * w, 2 * h / 9); }
    ctx.restore(); ctx.strokeStyle = r.c; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = r.b; ctx.lineWidth = 2;
    for (let xx = x - w + 4; xx < x + w; xx += 7) { ctx.beginPath(); ctx.moveTo(xx, y + h); ctx.lineTo(xx, y + h + 7); ctx.stroke(); }
  } else if (id === 'bone') {
    ctx.fillStyle = r.a; ctx.strokeStyle = r.c; ctx.lineWidth = 3;
    const bw = rx * 0.75, bh = ry * 0.55;
    ctx.beginPath(); ctx.rect(x - bw, y - bh, bw * 2, bh * 2);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) ctx.ellipse(x + sx * bw, y + sy * bh * 0.8, ry * 0.55 * 1.3, ry * 0.55, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = r.b; ctx.beginPath(); ctx.ellipse(x, y, bw * 0.9, bh * 0.6, 0, 0, 7); ctx.fill();
    ctx.setLineDash([4, 5]); ctx.beginPath(); ctx.ellipse(x, y, bw * 0.9, bh * 0.6, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  } else if (id === 'paw') {
    ctx.fillStyle = r.a;
    ctx.beginPath(); ctx.ellipse(x, y + ry * 0.25, rx * 0.55, ry * 0.7, 0, 0, 7); ctx.fill();
    for (const [px, py] of [[-0.78, -0.25], [-0.3, -0.72], [0.3, -0.72], [0.78, -0.25]]) { ctx.beginPath(); ctx.ellipse(x + px * rx, y + py * ry, rx * 0.2, ry * 0.34, 0, 0, 7); ctx.fill(); }
    ctx.fillStyle = r.b; ctx.beginPath(); ctx.ellipse(x, y + ry * 0.25, rx * 0.4, ry * 0.5, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = r.c; ctx.lineWidth = 2; ctx.setLineDash([3, 5]); ctx.stroke(); ctx.setLineDash([]);
  } else if (id === 'round_red') {
    const k = Math.min(rx, ry * 2.4);
    ctx.fillStyle = r.a; ctx.beginPath(); ctx.ellipse(x, y, k, k * ry / rx * 1.15, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = r.b; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(x, y, k * 0.74, k * ry / rx * 0.85, 0, 0, 7); ctx.stroke();
    ctx.strokeStyle = r.c; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y, k * 0.44, k * ry / rx * 0.5, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.ellipse(x - k * 0.2, y - ry * 0.3, k * 0.4, ry * 0.25, 0, 0, 7); ctx.fill();
    fringe(ctx, x, y, k, k * ry / rx * 1.15, r.b);
  } else if (id === 'oval_blue') {
    for (let i = 0; i < 6; i++) { // braided rings
      const k = 1 - i * 0.15; ctx.fillStyle = [r.a, r.b, r.c, r.a, r.b, '#e6f4fb'][i];
      ctx.beginPath(); ctx.ellipse(x, y, rx * k, ry * k, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
    }
  } else if (id === 'rainbow') {
    const cols = ['#f4a7b9', '#f7b98b', '#ffd97a', '#cfe9d2', '#a9d6f0', '#c7b6e8', '#fff6ea'];
    cols.forEach((c, i) => { const k = 1 - i * 0.13; ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y, rx * k, ry * k, 0, 0, 7); ctx.fill(); });
    fringe(ctx, x, y, rx, ry, '#fff6ea');
  }
  ctx.restore();
}
function fringe(ctx, x, y, rx, ry, c) {
  ctx.strokeStyle = c; ctx.lineWidth = 2;
  for (let a = 0; a < Math.PI * 2; a += 0.09) {
    const cx = x + Math.cos(a) * rx, cy = y + Math.sin(a) * ry;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * 7, cy + Math.sin(a) * 4); ctx.stroke();
  }
}

// ---------------------------------------------------------------- shelf with photo + plant (static)
function drawShelf(ctx, L, wp) {
  const { x, y, w } = L.shelf;
  // framed photo of a little dog silhouette
  const px = x + 18, py = y - 74;
  ctx.fillStyle = 'rgba(59,42,34,0.18)'; roundRect(ctx, px + 3, py + 4, 50, 62, 6); ctx.fill();
  ctx.fillStyle = '#b57d4a'; roundRect(ctx, px, py, 50, 62, 6); ctx.fill();
  ctx.fillStyle = '#fff1de'; roundRect(ctx, px + 6, py + 6, 38, 50, 4); ctx.fill();
  ctx.fillStyle = '#cfe9d2'; ctx.fillRect(px + 6, py + 40, 38, 16);
  ctx.fillStyle = PAL.cocoa; // tiny dog silhouette
  ctx.beginPath(); ctx.ellipse(px + 25, py + 38, 10, 6, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(px + 34, py + 30, 6, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.moveTo(px + 31, py + 25); ctx.lineTo(px + 33, py + 19); ctx.lineTo(px + 36, py + 25); ctx.fill();
  ctx.fillRect(px + 17, py + 40, 3, 8); ctx.fillRect(px + 29, py + 40, 3, 8);
  ctx.fillStyle = '#ef8a6a'; ctx.beginPath(); ctx.arc(px + 14, py + 18, 4, 0, 7); ctx.fill(); // tiny heart-ish sun
  // shelf board + brackets
  ctx.fillStyle = 'rgba(59,42,34,0.18)'; ctx.fillRect(x + 2, y + 6, w, 10);
  ctx.fillStyle = '#c8935e'; roundRect(ctx, x, y, w, 11, 3); ctx.fill();
  ctx.fillStyle = '#a8743f'; ctx.fillRect(x, y + 8, w, 3);
  for (const bx of [x + 16, x + w - 22]) { ctx.fillStyle = '#8f6033'; ctx.beginPath(); ctx.moveTo(bx, y + 11); ctx.lineTo(bx + 6, y + 11); ctx.lineTo(bx + 6, y + 28); ctx.closePath(); ctx.fill(); }
  // potted plant
  const qx = x + w - 34, qy = y;
  ctx.fillStyle = '#5f9a6a';
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i - 2.5) * 0.42;
    ctx.save(); ctx.translate(qx, qy - 22); ctx.rotate(a + Math.PI / 2);
    ctx.beginPath(); ctx.ellipse(0, -16, 6, 16, 0, 0, 7); ctx.fill(); ctx.restore();
  }
  ctx.fillStyle = '#7fb989';
  for (let i = 0; i < 3; i++) { ctx.save(); ctx.translate(qx, qy - 22); ctx.rotate((i - 1) * 0.5); ctx.beginPath(); ctx.ellipse(0, -14, 4, 12, 0, 0, 7); ctx.fill(); ctx.restore(); }
  ctx.fillStyle = '#d9785a'; ctx.beginPath(); ctx.moveTo(qx - 15, qy - 24); ctx.lineTo(qx + 15, qy - 24); ctx.lineTo(qx + 11, qy); ctx.lineTo(qx - 11, qy); ctx.fill();
  ctx.fillStyle = '#c8644a'; ctx.fillRect(qx - 16, qy - 26, 32, 6);
  // little book stack
  ctx.fillStyle = '#9cc5a1'; ctx.fillRect(x + 76, y - 10, 30, 10);
  ctx.fillStyle = '#f4a7b9'; ctx.fillRect(x + 79, y - 18, 25, 8);
  ctx.fillStyle = '#ffd97a'; ctx.fillRect(x + 74, y - 25, 28, 7);
}

// ---------------------------------------------------------------- window with live sky
function drawWindow(ctx, d, L, h, t) {
  const { x, y, w, h: wh } = L.window;
  const wp = pick('wallpaper', d.wallpaper, 'cream');
  const [top, bot] = skyAt(h);
  const dl = daylight(h);
  ctx.save();
  // outer shadow + frame
  ctx.fillStyle = 'rgba(59,42,34,0.2)'; roundRect(ctx, x - 12, y - 10, w + 24, wh + 26, 12); ctx.fill();
  ctx.beginPath(); roundRect(ctx, x, y, w, wh, 8); ctx.save(); ctx.clip();
  let g = ctx.createLinearGradient(0, y, 0, y + wh); g.addColorStop(0, top); g.addColorStop(1, bot);
  ctx.fillStyle = g; ctx.fillRect(x, y, w, wh);
  // stars
  if (dl < 0.6) {
    ctx.fillStyle = '#fffbe8';
    for (let i = 0; i < 26; i++) {
      const sx = x + ((i * 73.1) % w), sy = y + ((i * 41.7) % (wh * 0.7));
      ctx.globalAlpha = (1 - dl / 0.6) * (0.5 + 0.5 * Math.sin(t * 2 + i * 1.7));
      ctx.beginPath(); ctx.arc(sx, sy, i % 5 === 0 ? 1.8 : 1.1, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // sun or moon on an arc across the window
  const isDay = h >= 6 && h < 19.5;
  const k = isDay ? (h - 6) / 13.5 : ((h + 24 - 19.5) % 24) / 10.5;
  const bx = x + 20 + k * (w - 40), by = y + wh * 0.62 - Math.sin(k * Math.PI) * wh * 0.48;
  if (isDay) {
    const sg = ctx.createRadialGradient(bx, by, 4, bx, by, 46); sg.addColorStop(0, 'rgba(255,244,190,0.9)'); sg.addColorStop(1, 'rgba(255,244,190,0)');
    ctx.fillStyle = sg; ctx.fillRect(bx - 50, by - 50, 100, 100);
    ctx.fillStyle = '#fff1a8'; ctx.beginPath(); ctx.arc(bx, by, 15, 0, 7); ctx.fill();
  } else {
    const mg = ctx.createRadialGradient(bx, by, 4, bx, by, 40); mg.addColorStop(0, 'rgba(230,236,255,0.5)'); mg.addColorStop(1, 'rgba(230,236,255,0)');
    ctx.fillStyle = mg; ctx.fillRect(bx - 45, by - 45, 90, 90);
    ctx.fillStyle = '#f4f1e1'; ctx.beginPath(); ctx.arc(bx, by, 12, 0, 7); ctx.fill();
    ctx.fillStyle = top; ctx.beginPath(); ctx.arc(bx + 6, by - 4, 10, 0, 7); ctx.fill();
  }
  // drifting clouds
  ctx.globalAlpha = 0.35 + 0.55 * dl;
  for (let i = 0; i < 3; i++) {
    const cx = x - 60 + ((t * (6 + i * 3) + i * 97) % (w + 120)), cy = y + 22 + i * 26;
    cloud(ctx, cx, cy, 0.5 + 0.15 * i, dl > 0.3 ? '#ffffff' : '#8a86b0');
  }
  ctx.globalAlpha = 1;
  // hills, tree, fence outside
  const hillA = mix('#2b3b4f', '#8cc08a', dl), hillB = mix('#22303f', '#6fa86f', dl);
  ctx.fillStyle = hillA; ctx.beginPath(); ctx.moveTo(x, y + wh); ctx.quadraticCurveTo(x + w * 0.3, y + wh * 0.55, x + w * 0.65, y + wh * 0.78); ctx.quadraticCurveTo(x + w * 0.85, y + wh * 0.7, x + w, y + wh * 0.74); ctx.lineTo(x + w, y + wh); ctx.fill();
  ctx.fillStyle = hillB; ctx.beginPath(); ctx.moveTo(x, y + wh * 0.86); ctx.quadraticCurveTo(x + w * 0.5, y + wh * 0.7, x + w, y + wh * 0.88); ctx.lineTo(x + w, y + wh); ctx.lineTo(x, y + wh); ctx.fill();
  // tree
  const tx = x + w * 0.78, ty = y + wh * 0.8;
  ctx.fillStyle = mix('#2a2420', '#7a5236', dl); ctx.fillRect(tx - 3, ty - 20, 6, 22);
  ctx.fillStyle = mix('#1f3a33', '#5f9a6a', dl);
  ctx.beginPath(); ctx.arc(tx, ty - 30, 16, 0, 7); ctx.arc(tx - 11, ty - 22, 11, 0, 7); ctx.arc(tx + 11, ty - 22, 11, 0, 7); ctx.fill();
  // neighbour's house with a lit window at night
  const hx = x + w * 0.18, hy = y + wh * 0.82;
  ctx.fillStyle = mix('#3a3550', '#f3dcc0', dl); ctx.fillRect(hx - 16, hy - 20, 32, 22);
  ctx.fillStyle = mix('#4a2f3a', '#c8644a', dl); ctx.beginPath(); ctx.moveTo(hx - 20, hy - 18); ctx.lineTo(hx, hy - 34); ctx.lineTo(hx + 20, hy - 18); ctx.fill();
  ctx.fillStyle = dl < 0.5 ? '#ffd97a' : '#a9d6f0'; ctx.fillRect(hx - 6, hy - 13, 10, 8);
  // fence
  ctx.fillStyle = mix('#6b6470', '#fff6ea', dl);
  for (let fx = x + 4; fx < x + w; fx += 14) { ctx.fillRect(fx, y + wh - 18, 7, 18); ctx.beginPath(); ctx.moveTo(fx, y + wh - 18); ctx.lineTo(fx + 3.5, y + wh - 23); ctx.lineTo(fx + 7, y + wh - 18); ctx.fill(); }
  ctx.fillRect(x, y + wh - 12, w, 4);
  // glass glare
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.moveTo(x + 18, y); ctx.lineTo(x + 52, y); ctx.lineTo(x + 8, y + wh); ctx.lineTo(x - 26, y + wh); ctx.fill();
  ctx.restore();
  // frame
  ctx.strokeStyle = '#fff6ea'; ctx.lineWidth = 10; roundRect(ctx, x, y, w, wh, 8); ctx.stroke();
  ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.lineWidth = 2; roundRect(ctx, x - 5, y - 5, w + 10, wh + 10, 10); ctx.stroke();
  ctx.fillStyle = '#fff6ea'; ctx.fillRect(x + w / 2 - 4, y, 8, wh); ctx.fillRect(x, y + wh * 0.45 - 4, w, 8);
  // sill
  ctx.fillStyle = 'rgba(59,42,34,0.2)'; ctx.fillRect(x - 16, y + wh + 12, w + 32, 6);
  ctx.fillStyle = '#fff6ea'; roundRect(ctx, x - 18, y + wh + 2, w + 36, 12, 4); ctx.fill();
  ctx.strokeStyle = 'rgba(90,61,49,0.3)'; ctx.lineWidth = 1.5; ctx.stroke();
  // cactus pot on sill
  const cx = x + 30, cy = y + wh + 2;
  ctx.fillStyle = '#7fb989'; roundRect(ctx, cx - 6, cy - 26, 12, 24, 6); ctx.fill();
  roundRect(ctx, cx - 14, cy - 18, 7, 12, 3.5); ctx.fill(); roundRect(ctx, cx + 7, cy - 22, 7, 10, 3.5); ctx.fill();
  ctx.fillStyle = '#f4a7b9'; ctx.beginPath(); ctx.arc(cx, cy - 27, 3, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffd97a'; roundRect(ctx, cx - 10, cy - 8, 20, 10, 3); ctx.fill();
  // curtains, tied back, swaying gently
  for (const side of [-1, 1]) {
    const ex = side < 0 ? x - 14 : x + w + 14, sw = Math.sin(t * 0.9 + side) * 2.5;
    ctx.fillStyle = wp.curtain;
    ctx.beginPath(); ctx.moveTo(ex, y - 18);
    ctx.lineTo(ex - side * 40, y - 18);
    ctx.quadraticCurveTo(ex - side * 14 + sw, y + wh * 0.55, ex - side * 10, y + wh * 0.62);
    ctx.quadraticCurveTo(ex - side * 26 + sw, y + wh * 0.85, ex - side * 36 + sw, y + wh + 22);
    ctx.lineTo(ex + side * 8, y + wh + 22); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(59,42,34,0.18)'; ctx.lineWidth = 2;
    for (let i = 1; i < 3; i++) { ctx.beginPath(); ctx.moveTo(ex - side * i * 11, y - 16); ctx.quadraticCurveTo(ex - side * (i * 5) + sw, y + wh * 0.6, ex - side * i * 9 + sw, y + wh + 20); ctx.stroke(); }
    ctx.fillStyle = PAL.butter; roundRect(ctx, ex - side * 18 - 9, y + wh * 0.58, 18, 8, 4); ctx.fill();
  }
  // rail
  ctx.fillStyle = '#a8743f'; roundRect(ctx, x - 60, y - 24, w + 120, 8, 4); ctx.fill();
  ctx.beginPath(); ctx.arc(x - 60, y - 20, 7, 0, 7); ctx.arc(x + w + 60, y - 20, 7, 0, 7); ctx.fill();
  ctx.restore();
}

function drawSunbeam(ctx, L, h) {
  const dl = daylight(h); if (dl <= 0.05) return;
  const { x, w, y, h: wh } = L.window;
  const shift = (h - 12.5) * -26; // morning light falls right, afternoon left
  const fy0 = L.floorTop + 8, fy1 = L.floorTop + 150;
  ctx.save(); ctx.globalAlpha = 0.16 * dl;
  ctx.fillStyle = '#fff4c8';
  ctx.beginPath(); ctx.moveTo(x + 6, fy0); ctx.lineTo(x + w - 6, fy0); ctx.lineTo(x + w + shift + 40, fy1); ctx.lineTo(x + shift - 40, fy1); ctx.fill();
  ctx.globalAlpha = 0.07 * dl;
  ctx.beginPath(); ctx.moveTo(x, y + wh); ctx.lineTo(x + w, y + wh); ctx.lineTo(x + w + 6, fy0); ctx.lineTo(x - 6, fy0); ctx.fill();
  ctx.restore();
}

function drawClock(ctx, L, now) {
  const { x, y } = L.clock; const d = new Date(now);
  const hr = d.getHours() % 12 + d.getMinutes() / 60, mn = d.getMinutes() + d.getSeconds() / 60;
  ctx.save();
  ctx.fillStyle = 'rgba(59,42,34,0.18)'; ctx.beginPath(); ctx.arc(x + 3, y + 5, 30, 0, 7); ctx.fill();
  ctx.fillStyle = '#ef8a6a'; ctx.beginPath(); ctx.arc(x, y, 30, 0, 7); ctx.fill();
  // ears: a dog-face clock
  ctx.fillStyle = '#c8644a';
  ctx.beginPath(); ctx.ellipse(x - 26, y - 14, 9, 16, 0.5, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x + 26, y - 14, 9, 16, -0.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff6ea'; ctx.beginPath(); ctx.arc(x, y, 23, 0, 7); ctx.fill();
  ctx.fillStyle = PAL.cocoa;
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 18, y + Math.sin(a) * 18, i % 3 ? 1.2 : 2.2, 0, 7); ctx.fill(); }
  ctx.strokeStyle = PAL.ink; ctx.lineCap = 'round';
  const ha = hr / 12 * Math.PI * 2 - Math.PI / 2, ma = mn / 60 * Math.PI * 2 - Math.PI / 2;
  ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(ha) * 11, y + Math.sin(ha) * 11); ctx.stroke();
  ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(ma) * 16, y + Math.sin(ma) * 16); ctx.stroke();
  ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(x, y + 1, 3, 0, 7); ctx.fill();
  ctx.fillStyle = '#3b2a22'; ctx.beginPath(); ctx.ellipse(x, y + 27, 6, 4, 0, 0, 7); ctx.fill(); // nose
  ctx.restore();
}

// string of fairy lights across the upper wall; glow at night
function drawLights(ctx, L, h, t) {
  const y0 = 158, dl = daylight(h);
  if (L.window.y - 24 < y0 + 30) return; // no room on short screens
  ctx.save();
  ctx.strokeStyle = 'rgba(59,42,34,0.55)'; ctx.lineWidth = 1.5;
  const pts = [];
  ctx.beginPath();
  for (let i = 0; i <= 3; i++) {
    const xa = i * W / 3 - 10, xb = (i + 1) * W / 3 + 10;
    if (i === 3) break;
    ctx.moveTo(xa, y0); ctx.quadraticCurveTo((xa + xb) / 2, y0 + 34, xb, y0);
    for (let k = 1; k < 7; k++) { const u = k / 7; pts.push([(1 - u) * (1 - u) * xa + 2 * u * (1 - u) * (xa + xb) / 2 + u * u * xb, y0 + 2 * u * (1 - u) * 34]); }
  }
  ctx.stroke();
  const cols = ['#ffd97a', '#f4a7b9', '#a9d6f0', '#cfe9d2', '#f7b98b'];
  pts.forEach(([px, py], i) => {
    const on = 1 - dl * 0.7, tw = 0.75 + 0.25 * Math.sin(t * 2.2 + i * 1.3);
    if (on > 0.4) {
      const g = ctx.createRadialGradient(px, py + 6, 1, px, py + 6, 22); g.addColorStop(0, `rgba(255,226,150,${0.45 * on * tw})`); g.addColorStop(1, 'rgba(255,226,150,0)');
      ctx.fillStyle = g; ctx.fillRect(px - 22, py - 16, 44, 44);
    }
    ctx.fillStyle = cols[i % cols.length]; ctx.globalAlpha = 0.65 + 0.35 * on * tw;
    ctx.beginPath(); ctx.ellipse(px, py + 6, 4, 6, 0, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = PAL.cocoa; ctx.fillRect(px - 2, py - 1, 4, 3);
  });
  ctx.restore();
}

// ---------------------------------------------------------------- lighting overlay
export function drawLighting(ctx, L, now, t) {
  const h = hourOf(now), dl = daylight(h);
  const dusk = Math.max(0, 1 - Math.abs(h - 19.2) / 1.4) + Math.max(0, 1 - Math.abs(h - 6.7) / 1.1) * 0.7;
  ctx.save();
  if (dusk > 0) { ctx.fillStyle = `rgba(255,150,90,${0.08 * Math.min(1, dusk)})`; ctx.fillRect(0, 0, W, L.bottom); }
  if (dl < 1) {
    ctx.fillStyle = `rgba(28,26,70,${0.26 * (1 - dl)})`; ctx.fillRect(0, 0, W, L.bottom);
    const g = ctx.createRadialGradient(W / 2, L.floorTop - 30, 30, W / 2, L.floorTop, 420);
    g.addColorStop(0, `rgba(255,205,130,${0.22 * (1 - dl)})`); g.addColorStop(1, 'rgba(255,205,130,0)');
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, L.bottom);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- beds
export function drawBed(ctx, id, x, y, part, t = 0) {
  const b = DECOR.bed[id] || DECOR.bed.basic;
  const w = 156, rx = w / 2, ry = 36;
  ctx.save(); ctx.translate(x, y); ctx.scale(1.18, 1.18); ctx.translate(-x, -y);
  if (part === 'back') {
    ctx.fillStyle = 'rgba(59,42,34,0.2)'; ctx.beginPath(); ctx.ellipse(x, y + 8, rx + 8, ry + 6, 0, 0, 7); ctx.fill();
    if (id === 'donut') {
      fuzzy(ctx, x, y - 14, rx, ry + 14, b.a, b.b);
      ctx.fillStyle = b.c; ctx.beginPath(); ctx.ellipse(x, y - 4, rx * 0.68, ry * 0.6, 0, 0, 7); ctx.fill();
      ctx.fillStyle = b.b; ctx.beginPath(); ctx.ellipse(x, y - 1, rx * 0.62, ry * 0.5, 0, 0, 7); ctx.fill();
    } else if (id === 'basket') {
      ctx.fillStyle = b.a; ctx.beginPath(); ctx.ellipse(x, y - 18, rx, ry + 8, 0, Math.PI, 0); ctx.lineTo(x + rx, y); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI); ctx.fill();
      weave(ctx, x, y - 18, rx, ry + 8, b.c, true);
      ctx.fillStyle = b.b; ctx.beginPath(); ctx.ellipse(x, y - 6, rx * 0.86, ry * 0.7, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      for (let i = -3; i <= 3; i++) for (let j = -1; j <= 1; j++) { ctx.fillRect(x + i * 18 - 4, y - 6 + j * 10 - 2, 8, 4); }
    } else if (id === 'cushion') {
      ctx.fillStyle = b.c; ctx.beginPath(); ctx.ellipse(x, y - 6, rx + 2, ry + 10, 0, 0, 7); ctx.fill();
      for (let a = 0; a < Math.PI * 2; a += 0.5) { ctx.fillStyle = b.a; ctx.beginPath(); ctx.arc(x + Math.cos(a) * rx * 0.82, y - 10 + Math.sin(a) * (ry + 2) * 0.8, 20, 0, 7); ctx.fill(); }
      ctx.fillStyle = b.b; ctx.beginPath(); ctx.ellipse(x, y - 6, rx * 0.72, ry * 0.6, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.ellipse(x - 26, y - 30, 26, 7, -0.1, 0, 7); ctx.fill();
      ctx.fillStyle = b.c; for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.arc(x + i * 18, y - 6 + Math.abs(i) * 2, 2.5, 0, 7); ctx.fill(); }
    } else if (id === 'tent') {
      ctx.fillStyle = b.b; ctx.beginPath(); ctx.ellipse(x, y - 2, rx * 0.9, ry * 0.7, 0, 0, 7); ctx.fill(); // floor mat
      // poles
      ctx.strokeStyle = '#a77a43'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      for (const s2 of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + s2 * 10, y - 150); ctx.lineTo(x - s2 * 4, y - 118); ctx.stroke(); }
      ctx.fillStyle = b.a; ctx.strokeStyle = 'rgba(90,61,49,0.55)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(x - rx * 0.95, y + 4); ctx.lineTo(x, y - 128); ctx.lineTo(x + rx * 0.95, y + 4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(200,162,126,0.25)'; ctx.beginPath(); ctx.moveTo(x, y - 128); ctx.lineTo(x + rx * 0.95, y + 4); ctx.lineTo(x + rx * 0.4, y + 4); ctx.closePath(); ctx.fill();
      // dark doorway with flaps tied back
      ctx.fillStyle = '#6b4a3a'; ctx.beginPath(); ctx.moveTo(x - 46, y + 2); ctx.lineTo(x, y - 84); ctx.lineTo(x + 46, y + 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f7d9bf'; ctx.beginPath(); ctx.ellipse(x, y - 4, 40, 12, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#e9dccb'; for (const s2 of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x, y - 84); ctx.quadraticCurveTo(x + s2 * 30, y - 40, x + s2 * 54, y + 2); ctx.lineTo(x + s2 * 40, y + 2); ctx.quadraticCurveTo(x + s2 * 20, y - 40, x, y - 84); ctx.fill(); }
      // bunting
      const cols = [PAL.coral, PAL.butter, PAL.sky, PAL.sage, PAL.rose];
      for (let i = 0; i < 7; i++) { const u = (i + 0.5) / 7, bx = x - rx * 0.62 + u * rx * 1.24, by = y - 60 + Math.abs(bx - x) * 0.05 + Math.sin(u * Math.PI) * 10;
        ctx.fillStyle = cols[i % 5]; ctx.beginPath(); ctx.moveTo(bx - 7, by); ctx.lineTo(bx + 7, by); ctx.lineTo(bx, by + 12 + Math.sin(t * 2 + i) * 1.2); ctx.closePath(); ctx.fill(); }
      ctx.strokeStyle = 'rgba(90,61,49,0.5)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x - rx * 0.62, y - 60); ctx.quadraticCurveTo(x, y - 40, x + rx * 0.62, y - 60); ctx.stroke();
    } else if (id === 'sofa') {
      ctx.fillStyle = b.a; roundRect(ctx, x - rx, y - 74, w, 66, 26); ctx.fill(); // backrest
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; roundRect(ctx, x - rx + 10, y - 68, w - 20, 16, 8); ctx.fill();
      ctx.fillStyle = '#4e2d5a'; for (const bx of [-40, 0, 40]) { ctx.beginPath(); ctx.arc(x + bx, y - 46, 3, 0, 7); ctx.fill(); }
      ctx.fillStyle = b.b; roundRect(ctx, x - rx + 14, y - 26, w - 28, 30, 12); ctx.fill(); // seat
      for (const s2 of [-1, 1]) { ctx.fillStyle = '#8d5a9c'; roundRect(ctx, x + s2 * (rx - 6) - 16, y - 46, 32, 52, 14); ctx.fill(); } // arms
    } else if (id === 'royal') {
      ctx.fillStyle = b.a; roundRect(ctx, x - rx, y - 46, w, 46, 20); ctx.fill();
      ctx.strokeStyle = b.c; ctx.lineWidth = 3; roundRect(ctx, x - rx + 4, y - 42, w - 8, 40, 17); ctx.stroke();
      ctx.fillStyle = b.c; // crown emblem
      ctx.beginPath(); ctx.moveTo(x - 12, y - 24); ctx.lineTo(x - 12, y - 34); ctx.lineTo(x - 6, y - 28); ctx.lineTo(x, y - 36); ctx.lineTo(x + 6, y - 28); ctx.lineTo(x + 12, y - 34); ctx.lineTo(x + 12, y - 24); ctx.fill();
      ctx.fillStyle = b.b; ctx.beginPath(); ctx.ellipse(x, y - 4, rx * 0.9, ry * 0.75, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.ellipse(x - 20, y - 10, rx * 0.4, ry * 0.25, 0, 0, 7); ctx.fill();
    } else {
      ctx.fillStyle = b.c; ctx.beginPath(); ctx.ellipse(x, y - 12, rx, ry + 12, 0, 0, 7); ctx.fill();
      ctx.fillStyle = b.a; ctx.beginPath(); ctx.ellipse(x, y - 14, rx - 4, ry + 8, 0, 0, 7); ctx.fill();
      ctx.fillStyle = b.b; ctx.beginPath(); ctx.ellipse(x, y - 4, rx * 0.8, ry * 0.62, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(158,74,53,0.4)'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.ellipse(x, y - 4, rx * 0.72, ry * 0.52, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
  } else { // front lip that covers the sleeping dog's feet
    if (id === 'donut') {
      ctx.beginPath(); ctx.ellipse(x, y + 2, rx, ry * 0.7, 0, 0.05, Math.PI - 0.05); ctx.ellipse(x, y - 4, rx * 0.66, ry * 0.45, 0, Math.PI, 0, true); ctx.closePath();
      ctx.fillStyle = b.a; ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      for (let a = 0.25; a < Math.PI - 0.2; a += 0.22) { ctx.beginPath(); ctx.arc(x + Math.cos(a) * rx * 0.86, y + Math.sin(a) * ry * 0.5 + 2, 7, 0, 7); ctx.fill(); }
    } else if (id === 'basket') {
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI); ctx.ellipse(x, y - 6, rx * 0.9, ry * 0.55, 0, Math.PI, 0, true); ctx.closePath();
      ctx.fillStyle = b.a; ctx.fill(); ctx.save(); ctx.clip(); weave(ctx, x, y, rx, ry, b.c, false); ctx.restore();
      ctx.strokeStyle = b.c; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y - 6, rx * 0.95, ry * 0.6, 0, 0.1, Math.PI - 0.1); ctx.stroke();
    } else if (id === 'cushion') {
      ctx.fillStyle = b.a; ctx.beginPath(); ctx.ellipse(x, y + 4, rx - 2, ry * 0.6, 0, 0.05, Math.PI - 0.05); ctx.ellipse(x, y - 4, rx * 0.72, ry * 0.4, 0, Math.PI - 0.1, 0.1, true); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)'; for (let a = 0.35; a < Math.PI - 0.3; a += 0.4) { ctx.beginPath(); ctx.arc(x + Math.cos(a) * rx * 0.82, y + 4 + Math.sin(a) * ry * 0.45, 6, 0, 7); ctx.fill(); }
    } else if (id === 'tent') {
      ctx.fillStyle = b.a; ctx.beginPath(); ctx.moveTo(x - rx * 0.95, y + 4); ctx.lineTo(x - 50, y + 4); ctx.lineTo(x - 56, y - 10); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x + rx * 0.95, y + 4); ctx.lineTo(x + 50, y + 4); ctx.lineTo(x + 56, y - 10); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f7d9bf'; ctx.beginPath(); ctx.ellipse(x, y + 4, 44, 7, 0, 0, Math.PI); ctx.fill();
    } else if (id === 'sofa') {
      ctx.fillStyle = b.b; roundRect(ctx, x - rx + 14, y - 4, w - 28, 16, 8); ctx.fill();
      ctx.fillStyle = b.a; roundRect(ctx, x - rx + 4, y + 6, w - 8, 18, 9); ctx.fill(); // skirt
      for (const s2 of [-1, 1]) { ctx.fillStyle = '#8d5a9c'; roundRect(ctx, x + s2 * (rx - 6) - 16, y - 20, 32, 42, 14); ctx.fill(); ctx.fillStyle = b.c; roundRect(ctx, x + s2 * (rx - 14) - 4, y + 22, 8, 10, 3); ctx.fill(); }
    } else if (id === 'royal') {
      ctx.fillStyle = b.a; roundRect(ctx, x - rx, y - 8, w, 26, 12); ctx.fill();
      ctx.strokeStyle = b.c; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - rx + 10, y + 2); ctx.lineTo(x + rx - 10, y + 2); ctx.stroke();
      for (const sx of [-1, 1]) { ctx.fillStyle = b.c; ctx.beginPath(); ctx.arc(x + sx * (rx - 6), y + 10, 5, 0, 7); ctx.fill(); ctx.fillRect(x + sx * (rx - 6) - 2, y + 12, 4, 10 + Math.sin(t * 2 + sx) * 1.5); }
    } else {
      ctx.beginPath(); ctx.ellipse(x, y - 2, rx - 2, ry * 0.75, 0, 0.05, Math.PI - 0.05); ctx.ellipse(x, y - 6, rx * 0.8, ry * 0.5, 0, Math.PI - 0.1, 0.1, true); ctx.closePath();
      ctx.fillStyle = b.a; ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.ellipse(x - 30, y + 8, 30, 6, 0.1, 0, 7); ctx.fill();
    }
  }
  ctx.restore();
}
function fuzzy(ctx, x, y, rx, ry, c1, c2) {
  ctx.fillStyle = c2; ctx.beginPath(); ctx.ellipse(x, y + 4, rx, ry, 0, 0, 7); ctx.fill();
  ctx.fillStyle = c1;
  for (let a = 0; a < Math.PI * 2; a += 0.18) { ctx.beginPath(); ctx.arc(x + Math.cos(a) * rx * 0.92, y + Math.sin(a) * ry * 0.9, 9, 0, 7); ctx.fill(); }
  ctx.beginPath(); ctx.ellipse(x, y, rx * 0.9, ry * 0.88, 0, 0, 7); ctx.fill();
}
function weave(ctx, x, y, rx, ry, c, top) {
  ctx.strokeStyle = c; ctx.lineWidth = 1.6;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(x, y + (top ? -ry * 0.7 : 0) + i * 7, rx * (1 - i * 0.02), ry * 0.9, 0, top ? Math.PI : 0.1, top ? 0 : Math.PI - 0.1); ctx.stroke(); }
  for (let a = 0.1; a < Math.PI; a += 0.16) { const px = x + Math.cos(a) * rx; ctx.beginPath(); ctx.moveTo(px, y - (top ? ry * 1.2 : 0)); ctx.lineTo(px, y + (top ? 0 : ry * Math.sin(a))); ctx.stroke(); }
}

// ---------------------------------------------------------------- bowls
export function drawBowl(ctx, x, y, kind, level = 0, { t = 0, foodColor = '#a8683a', slosh = 0 } = {}) {
  ctx.save();
  const rx = 30, ry = 10;
  ctx.fillStyle = 'rgba(59,42,34,0.22)'; ctx.beginPath(); ctx.ellipse(x, y + 2, rx + 6, ry, 0, 0, 7); ctx.fill();
  const body = kind === 'water' ? '#6fa9d6' : '#ef8a6a', dark = kind === 'water' ? '#4d82ad' : '#c8644a';
  // body
  ctx.fillStyle = body; ctx.beginPath(); ctx.moveTo(x - rx, y - 18); ctx.lineTo(x - rx + 7, y); ctx.ellipse(x, y, rx - 7, 6, 0, Math.PI, 0, true); ctx.lineTo(x + rx, y - 18); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x - rx + 6, y - 14, 8, 10);
  // rim and inside
  ctx.fillStyle = dark; ctx.beginPath(); ctx.ellipse(x, y - 18, rx, ry, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#f5ede4'; ctx.beginPath(); ctx.ellipse(x, y - 18, rx - 4, ry - 3, 0, 0, 7); ctx.fill();
  if (level > 0.01) {
    const k = 0.35 + 0.6 * Math.min(1, level);
    if (kind === 'water') {
      ctx.fillStyle = '#8fd0f2'; ctx.beginPath(); ctx.ellipse(x, y - 17 + (1 - level) * 3, (rx - 5) * k, (ry - 4) * k, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.5;
      const wob = Math.sin(t * 3) * 2 + slosh * Math.sin(t * 20) * 3;
      ctx.beginPath(); ctx.ellipse(x - 6 + wob, y - 18, 8 * k, 2 * k, 0, 0, Math.PI); ctx.stroke();
    } else {
      ctx.fillStyle = foodColor;
      const n = Math.round(6 + level * 16);
      for (let i = 0; i < n; i++) {
        const a = i * 2.39996, r = Math.sqrt(i / n) * (rx - 9) * k;
        ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * r, y - 18 + Math.sin(a) * r * 0.32 - level * 4, 4.2, 3.2, a, 0, 7); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      for (let i = 0; i < n; i += 3) { const a = i * 2.39996, r = Math.sqrt(i / n) * (rx - 9) * k; ctx.beginPath(); ctx.arc(x + Math.cos(a) * r - 1, y - 19 + Math.sin(a) * r * 0.32 - level * 4, 1.3, 0, 7); ctx.fill(); }
    }
  }
  // name decal
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  if (kind === 'water') { ctx.beginPath(); ctx.moveTo(x, y - 12); ctx.bezierCurveTo(x + 4, y - 7, x + 4, y - 4, x, y - 4); ctx.bezierCurveTo(x - 4, y - 4, x - 4, y - 7, x, y - 12); ctx.fill(); }
  else miniPaw(ctx, x, y - 8, 0, 'rgba(255,255,255,0.85)');
  ctx.restore();
}

// ---------------------------------------------------------------- toy basket
export function drawBasket(ctx, x, y, toys = [], t = 0) {
  ctx.save();
  ctx.fillStyle = 'rgba(59,42,34,0.22)'; ctx.beginPath(); ctx.ellipse(x, y + 2, 42, 9, 0, 0, 7); ctx.fill();
  // toys peeking out
  toys.slice(0, 4).forEach((id, i) => {
    const tx = x - 18 + i * 13, ty = y - 44 + (i % 2) * 5;
    drawToy(ctx, id, tx, ty, 0.8, Math.sin(t + i) * 0.08);
  });
  ctx.fillStyle = '#c99a5b'; ctx.beginPath(); ctx.moveTo(x - 38, y - 40); ctx.lineTo(x + 38, y - 40); ctx.lineTo(x + 32, y); ctx.lineTo(x - 32, y); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#9a6f3a'; ctx.lineWidth = 2;
  for (let yy = y - 34; yy < y; yy += 8) { ctx.beginPath(); ctx.moveTo(x - 37 + (yy - y + 40) * 0.15, yy); ctx.lineTo(x + 37 - (yy - y + 40) * 0.15, yy); ctx.stroke(); }
  for (let xx = -30; xx <= 30; xx += 10) { ctx.beginPath(); ctx.moveTo(x + xx * 1.05, y - 40); ctx.lineTo(x + xx * 0.9, y); ctx.stroke(); }
  ctx.fillStyle = '#a8743f'; roundRect(ctx, x - 41, y - 45, 82, 9, 4); ctx.fill();
  ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.moveTo(x - 8, y - 22); ctx.bezierCurveTo(x - 16, y - 30, x - 8, y - 36, x, y - 29); ctx.bezierCurveTo(x + 8, y - 36, x + 16, y - 30, x + 8, y - 22); ctx.lineTo(x, y - 16); ctx.closePath(); ctx.fill();
  ctx.restore();
}

// Toys (shared by the basket, the toy menu and the in-room physics objects)
export function drawToy(ctx, id, x, y, s = 1, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  if (id === 'ball') {
    ctx.fillStyle = '#d6e85a'; ctx.beginPath(); ctx.arc(0, 0, 11, 0, 7); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(-14, 0, 11, -0.8, 0.8); ctx.stroke(); ctx.beginPath(); ctx.arc(14, 0, 11, Math.PI - 0.8, Math.PI + 0.8); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(-4, -4, 4, 0, 7); ctx.fill();
  } else if (id === 'disc') {
    ctx.fillStyle = '#4a7fd8'; ctx.beginPath(); ctx.ellipse(0, 0, 16, 7, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#7aa6ef'; ctx.beginPath(); ctx.ellipse(0, -2, 11, 4, 0, 0, 7); ctx.fill();
  } else if (id === 'rope') {
    ctx.strokeStyle = '#e6d2b0'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-14, 0); ctx.quadraticCurveTo(0, -8, 14, 0); ctx.stroke();
    ctx.strokeStyle = '#ef8a6a'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#4a7fd8'; ctx.beginPath(); ctx.arc(-15, 1, 6, 0, 7); ctx.arc(15, 1, 6, 0, 7); ctx.fill();
  } else if (id === 'squeaky') {
    ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.ellipse(0, 3, 13, 9, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(7, -7, 7, 0, 7); ctx.fill();
    ctx.fillStyle = '#f08a3a'; ctx.beginPath(); ctx.moveTo(13, -8); ctx.lineTo(20, -6); ctx.lineTo(13, -4); ctx.fill();
    ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(9, -9, 1.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#f2bb2e'; ctx.beginPath(); ctx.ellipse(-3, 3, 6, 4, -0.3, 0, 7); ctx.fill();
  } else {
    ctx.fillStyle = PAL.lilac; ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); ctx.fill();
    ctx.fillStyle = PAL.white; ctx.beginPath(); ctx.arc(-3, -3, 3, 0, 7); ctx.fill();
  }
  ctx.restore();
}

// Floor lamp in the right corner; its shade glows warmly after dark.
export function drawLamp(ctx, L, now, t) {
  const x = W - 34, y = L.floorTop + 14, top = Math.max(L.floorTop - 250, 178), dl = daylight(hourOf(now));
  ctx.save();
  ctx.fillStyle = 'rgba(59,42,34,0.2)'; ctx.beginPath(); ctx.ellipse(x, y + 2, 26, 6, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#5a3d31'; ctx.beginPath(); ctx.ellipse(x, y, 22, 6, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#7a5236'; ctx.fillRect(x - 3, top + 40, 6, y - top - 40);
  if (dl < 0.9) {
    const g = ctx.createRadialGradient(x, top + 30, 10, x, top + 30, 190);
    g.addColorStop(0, `rgba(255,214,140,${0.5 * (1 - dl)})`); g.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = g; ctx.fillRect(x - 200, top - 160, 400, 380);
  }
  ctx.fillStyle = dl < 0.5 ? '#ffe6a8' : '#f7d9bf';
  ctx.beginPath(); ctx.moveTo(x - 22, top); ctx.lineTo(x + 22, top); ctx.lineTo(x + 36, top + 44); ctx.lineTo(x - 36, top + 44); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,61,49,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = 'rgba(200,100,74,0.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 33, top + 38); ctx.lineTo(x + 33, top + 38); ctx.stroke();
  ctx.restore();
}
