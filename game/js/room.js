// The room's decor catalogue, the light of the real clock, and small painted bowls and toys for buttons and menus.
import { PAL } from './ui.js';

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


// ---------------------------------------------------------------- time of day
export function hourOf(now) { const d = new Date(now); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; }
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function daylight(h) { return smooth(5.5, 8, h) * (1 - smooth(18, 20.5, h)); }


function miniPaw(ctx, x, y, rot, c) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillStyle = c;
  ctx.beginPath(); ctx.ellipse(0, 4, 7, 6, 0, 0, 7); ctx.fill();
  for (const [px, py] of [[-8, -3], [-3, -8], [3, -8], [8, -3]]) { ctx.beginPath(); ctx.ellipse(px, py, 3, 3.8, 0, 0, 7); ctx.fill(); }
  ctx.restore();
}


// ---------------------------------------------------------------- rugs


// ---------------------------------------------------------------- window with live sky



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

// Toys (the toy menu and the button)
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
