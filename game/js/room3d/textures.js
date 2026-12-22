// Runtime canvas textures for the 3D home: wallpapers, floors, rugs, the window sky, little pictures.
// Colours come from the shared decor catalog (room.js DECOR) so the shop swatches match the room.
import { THREE } from '../gfx/gfx.js';
import { DECOR } from '../room.js';
import { canvasTex } from './kit.js';

const pick = (slot, id, def) => DECOR[slot][id] || DECOR[slot][def];
const TAU = Math.PI * 2;
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function heart(c, x, y, r) { c.beginPath(); c.moveTo(x, y + r * 0.9); c.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.6, y - r * 1.1, x, y - r * 0.35); c.bezierCurveTo(x + r * 0.6, y - r * 1.1, x + r * 1.4, y - r * 0.1, x, y + r * 0.9); c.fill(); }
function star(c, x, y, r, rot = 0) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = rot + i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.closePath(); c.fill(); }
function paw(c, x, y, r, rot = 0) {
  c.save(); c.translate(x, y); c.rotate(rot);
  c.beginPath(); c.ellipse(0, r * 0.35, r * 0.62, r * 0.5, 0, 0, TAU); c.fill();
  for (const [dx, dy] of [[-0.62, -0.25], [-0.22, -0.62], [0.22, -0.62], [0.62, -0.25]]) { c.beginPath(); c.ellipse(dx * r, dy * r, r * 0.24, r * 0.3, dx * 0.4, 0, TAU); c.fill(); }
  c.restore();
}
function flower(c, x, y, r, col, mid) { c.fillStyle = col; for (let i = 0; i < 5; i++) { const a = i * TAU / 5; c.beginPath(); c.arc(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.5, 0, TAU); c.fill(); } c.fillStyle = mid; c.beginPath(); c.arc(x, y, r * 0.35, 0, TAU); c.fill(); }
function cloud(c, x, y, s) { c.beginPath(); c.arc(x, y, 14 * s, 0, TAU); c.arc(x + 16 * s, y - 6 * s, 16 * s, 0, TAU); c.arc(x + 34 * s, y, 13 * s, 0, TAU); c.rect(x, y, 34 * s, 13 * s); c.fill(); }
function grain(c, w, h, alpha = 0.05, n = 900, seed = 7) { const r = rng(seed); for (let i = 0; i < n; i++) { c.fillStyle = r() < 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(60,40,30,${alpha})`; c.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); } }

// One tile = 0.6 m of wall.
export function wallpaperTex(id) {
  const wp = pick('wallpaper', id, 'cream'), key = DECOR.wallpaper[id] ? id : 'cream';
  return canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = wp.base; c.fillRect(0, 0, w, h);
    c.fillStyle = wp.alt; c.strokeStyle = wp.alt;
    switch (key) {
      case 'mint':
        for (let x = 0; x < w; x += 64) c.fillRect(x, 0, 26, h);
        c.fillStyle = wp.accent; c.globalAlpha = 0.55;
        for (let x = 45; x < w; x += 64) for (let y = 16; y < h; y += 42) { c.beginPath(); c.ellipse(x, y, 4, 8, 0.6, 0, TAU); c.fill(); }
        break;
      case 'rose':
        for (let y = 0, r = 0; y < h + 40; y += 64, r++) for (let x = (r % 2) * 32; x < w + 40; x += 64) flower(c, x, y, 11, '#ffffff', wp.accent);
        break;
      case 'sky':
        c.fillStyle = '#ffffff'; c.globalAlpha = 0.85;
        cloud(c, 20, 60, 1.1); cloud(c, 150, 150, 1.3); cloud(c, 60, 220, 0.9); cloud(c, 190, 30, 0.8);
        break;
      case 'lilac':
        c.lineWidth = 5; c.globalAlpha = 0.9;
        for (let i = -h; i < w + h; i += 64) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + h, h); c.stroke(); c.beginPath(); c.moveTo(i + h, 0); c.lineTo(i, h); c.stroke(); }
        c.fillStyle = wp.accent; for (let x = 0; x < w + 1; x += 64) for (let y = 0; y < h + 1; y += 64) { c.beginPath(); c.arc(x, y, 6, 0, TAU); c.fill(); c.beginPath(); c.arc(x + 32, y + 32, 6, 0, TAU); c.fill(); }
        break;
      case 'butter':
        c.fillStyle = wp.alt; for (let y = 0, r = 0; y < h; y += 64, r++) for (let x = (r % 2) * 40 + 16; x < w; x += 80) paw(c, x, y + 30, 13, r % 2 ? 0.4 : -0.3);
        break;
      case 'stripes':
        for (let x = 0; x < w; x += 64) c.fillRect(x, 0, 32, h);
        c.fillStyle = wp.accent; c.globalAlpha = 0.7; for (let x = 30; x < w; x += 64) c.fillRect(x, 0, 4, h);
        break;
      case 'stars':
        c.fillStyle = wp.alt; { const r = rng(3); for (let i = 0; i < 14; i++) star(c, r() * w, r() * h, 5 + r() * 7, r() * 3); }
        c.fillStyle = wp.accent; { const r = rng(9); for (let i = 0; i < 30; i++) { c.beginPath(); c.arc(r() * w, r() * h, 1.5, 0, TAU); c.fill(); } }
        break;
      default: // cream dots
        c.fillStyle = wp.accent; c.globalAlpha = 0.8;
        for (let y = 16, r = 0; y < h; y += 32, r++) for (let x = (r % 2) * 16 + 8; x < w; x += 32) { c.beginPath(); c.arc(x, y, 3.2, 0, TAU); c.fill(); }
    }
    c.globalAlpha = 1; grain(c, w, h, 0.035, 700, 5);
  }, { repeat: true });
}

// One tile = 1.2 m of floor.
export function floorTex(id) {
  const fl = pick('floor', id, 'wood'), key = DECOR.floor[id] ? id : 'wood';
  return canvasTex(512, 512, (c, w, h) => {
    const r = rng(11);
    if (key === 'tile') {
      c.fillStyle = fl.b; c.fillRect(0, 0, w, h);
      const n = 4, s = w / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        c.fillStyle = fl.a; c.globalAlpha = 0.85 + r() * 0.15;
        c.beginPath(); c.roundRect ? c.roundRect(i * s + 5, j * s + 5, s - 10, s - 10, 10) : c.rect(i * s + 5, j * s + 5, s - 10, s - 10); c.fill();
        c.globalAlpha = 0.18; c.fillStyle = '#fff'; c.beginPath(); c.ellipse(i * s + s * 0.35, j * s + s * 0.3, s * 0.2, s * 0.08, -0.5, 0, TAU); c.fill();
      }
      c.globalAlpha = 1;
    } else if (key === 'checker') {
      const n = 4, s = w / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { c.fillStyle = (i + j) % 2 ? fl.b : fl.a; c.fillRect(i * s, j * s, s, s); }
      c.strokeStyle = 'rgba(0,0,0,0.15)'; c.lineWidth = 3; for (let i = 0; i <= n; i++) { c.beginPath(); c.moveTo(i * s, 0); c.lineTo(i * s, h); c.moveTo(0, i * s); c.lineTo(w, i * s); c.stroke(); }
    } else if (key === 'carpet') {
      c.fillStyle = fl.a; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) { c.fillStyle = r() < 0.5 ? fl.b : fl.line; c.globalAlpha = 0.5; c.fillRect(r() * w, r() * h, 2, 2); }
      c.globalAlpha = 1;
    } else { // planks running left-right
      const rows = 6, ph = h / rows;
      for (let i = 0; i < rows; i++) {
        let x = -r() * 300;
        while (x < w) {
          const len = 220 + r() * 200;
          c.fillStyle = r() < 0.5 ? fl.a : fl.b; c.fillRect(x, i * ph, len, ph);
          c.strokeStyle = fl.line; c.globalAlpha = 0.25; c.lineWidth = 1.5;
          for (let k = 0; k < 4; k++) { const yy = i * ph + 8 + r() * (ph - 16); c.beginPath(); c.moveTo(x + 6, yy); c.bezierCurveTo(x + len * 0.3, yy + (r() - 0.5) * 8, x + len * 0.6, yy + (r() - 0.5) * 8, x + len - 6, yy); c.stroke(); }
          c.globalAlpha = 0.7; c.lineWidth = 3; c.beginPath(); c.moveTo(x, i * ph); c.lineTo(x, i * ph + ph); c.stroke();
          x += len;
        }
        c.globalAlpha = 0.8; c.fillStyle = fl.line; c.fillRect(0, i * ph, w, 3);
        c.globalAlpha = 0.25; c.fillStyle = '#fff'; c.fillRect(0, i * ph + 3, w, 2);
      }
      c.globalAlpha = 1;
    }
    grain(c, w, h, 0.04, 1500, 13);
  }, { repeat: true });
}

// Rugs: shape painted with alpha (alphaTest on the plane). Returns { tex, w, d } (size in metres).
export const RUG_SIZE = { round: [2.05, 2.05], round_red: [2.0, 2.0], stripe: [2.6, 1.12], bone: [2.35, 1.18], paw: [2.0, 2.0], rainbow: [2.5, 1.65], oval_blue: [2.5, 1.6] };
export function rugTex(id) {
  const r = DECOR.rug[id]; if (!r || id === 'none') return null;
  const [rw, rd] = RUG_SIZE[id] || [2.05, 1.65];
  const W = 512, Hh = Math.round(512 * rd / rw);
  const tex = canvasTex(W, Hh, (c, w, h) => {
    const cx = w / 2, cy = h / 2;
    const fringe = (rx, ry) => { c.strokeStyle = r.b; c.lineWidth = 3; for (let a = 0; a < TAU; a += 0.06) { const x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 10, y + Math.sin(a) * 10); c.stroke(); } };
    if (id === 'stripe') {
      c.fillStyle = r.b; c.fillRect(24, 8, w - 48, h - 16);
      for (let x = 24, i = 0; x < w - 24; x += 46, i++) { c.fillStyle = i % 2 ? r.a : r.c; c.fillRect(x, 8, 26, h - 16); }
      c.strokeStyle = r.b; c.lineWidth = 3; for (let y = 12; y < h - 12; y += 8) { c.beginPath(); c.moveTo(6, y); c.lineTo(24, y); c.moveTo(w - 24, y); c.lineTo(w - 6, y); c.stroke(); }
    } else if (id === 'bone') {
      c.fillStyle = r.c; const draw = (s) => { c.beginPath(); c.ellipse(cx, cy, w * 0.34 * s, h * 0.2 * s, 0, 0, TAU); c.fill(); for (const sx of [-1, 1]) for (const sy of [-1, 1]) { c.beginPath(); c.arc(cx + sx * w * 0.36, cy + sy * h * 0.2, h * 0.23 * s, 0, TAU); c.fill(); } };
      draw(1.06); c.fillStyle = r.a; draw(1); c.fillStyle = r.b; c.globalAlpha = 0.6; c.beginPath(); c.ellipse(cx, cy, w * 0.26, h * 0.1, 0, 0, TAU); c.fill(); c.globalAlpha = 1;
    } else if (id === 'paw') {
      c.fillStyle = r.c; paw(c, cx, cy + 16, w * 0.36, 0); c.fillStyle = r.a; paw(c, cx, cy + 16, w * 0.34, 0);
      c.fillStyle = r.b; c.globalAlpha = 0.55; c.beginPath(); c.ellipse(cx, cy + 16 + w * 0.12, w * 0.12, w * 0.08, 0, 0, TAU); c.fill(); c.globalAlpha = 1;
    } else if (id === 'rainbow') {
      const cols = ['#f4a7b9', '#f7b98b', '#ffd97a', '#b9e3a5', '#a9d6f0', '#c7b6e8', '#fff6ea'];
      cols.forEach((col, i) => { c.fillStyle = col; c.beginPath(); c.ellipse(cx, cy, w * 0.46 * (1 - i * 0.13), h * 0.44 * (1 - i * 0.13), 0, 0, TAU); c.fill(); });
      fringe(w * 0.46, h * 0.44);
    } else if (id === 'oval_blue' || id === 'round_red' || id === 'round') {
      const rx = w * 0.44, ry = h * 0.44, ring = [r.a, r.b, r.c, r.a, r.b, r.a];
      ring.forEach((col, i) => { c.fillStyle = col; c.beginPath(); c.ellipse(cx, cy, rx * (1 - i * 0.15), ry * (1 - i * 0.15), 0, 0, TAU); c.fill(); });
      c.strokeStyle = 'rgba(0,0,0,0.12)'; c.lineWidth = 2; for (let i = 0; i < 18; i++) { c.beginPath(); c.ellipse(cx, cy, rx * (1 - i * 0.05), ry * (1 - i * 0.05), 0, 0, TAU); c.stroke(); }
      if (id === 'round') { c.fillStyle = r.c; heart(c, cx, cy, 34); }
      fringe(rx, ry);
    } else { c.fillStyle = r.a || '#f7b98b'; c.beginPath(); c.ellipse(cx, cy, w * 0.45, h * 0.45, 0, 0, TAU); c.fill(); }
    c.globalCompositeOperation = 'source-atop'; grain(c, w, h, 0.06, 2500, 21); c.globalCompositeOperation = 'source-over';
  });
  return { tex, w: rw, d: rd };
}

// ---------------------------------------------------------------- sky through the window
const SKY = [
  [0, '#0f1a3d', '#2a2f5e'], [5, '#1d2452', '#6a5a8a'], [6.5, '#f3a08e', '#ffd6a5'], [8, '#7fc4ef', '#d8f0fb'],
  [12, '#6db9ee', '#cdeefc'], [17, '#82bfe8', '#ffe2b4'], [19, '#e9876b', '#f9c58d'], [20.5, '#3a3770', '#a06a8a'],
  [22, '#121c42', '#2c3263'], [24, '#0f1a3d', '#2a2f5e'],
];
const hex2 = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mixC = (a, b, t) => { const A = hex2(a), B = hex2(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; };
export function skyAt(h) {
  for (let i = 0; i < SKY.length - 1; i++) { const [h0, t0, b0] = SKY[i], [h1, t1, b1] = SKY[i + 1]; if (h >= h0 && h <= h1) { const k = (h - h0) / (h1 - h0); return [mixC(t0, t1, k), mixC(b0, b1, k)]; } }
  return [SKY[0][1], SKY[0][2]];
}
export function paintSky(c, w, h, hour, day) {
  const [top, bot] = skyAt(hour);
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(1, bot);
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  const r = rng(5);
  if (day < 0.5) { c.fillStyle = `rgba(255,255,240,${0.9 * (1 - day * 2)})`; for (let i = 0; i < 60; i++) { const s = r() * 2 + 0.6; c.fillRect(r() * w, r() * h * 0.6, s, s); } }
  // sun or moon arcs across
  const k = ((hour - 6) / 14), sx = w * (0.1 + 0.8 * Math.min(1, Math.max(0, k))), sy = h * (0.6 - Math.sin(Math.min(1, Math.max(0, k)) * Math.PI) * 0.45);
  if (day > 0.15) { c.fillStyle = 'rgba(255,240,200,0.35)'; c.beginPath(); c.arc(sx, sy, 34, 0, TAU); c.fill(); c.fillStyle = '#fff6cf'; c.beginPath(); c.arc(sx, sy, 18, 0, TAU); c.fill(); }
  else { c.fillStyle = '#fff6da'; c.beginPath(); c.arc(w * 0.7, h * 0.22, 16, 0, TAU); c.fill(); c.fillStyle = top; c.beginPath(); c.arc(w * 0.7 + 7, h * 0.22 - 4, 14, 0, TAU); c.fill(); }
  c.fillStyle = day > 0.3 ? 'rgba(255,255,255,0.9)' : 'rgba(120,120,170,0.5)';
  cloud(c, w * 0.12, h * 0.3, 1.1); cloud(c, w * 0.55, h * 0.45, 0.9);
  // distant hills, a house with a lit window and trees
  c.fillStyle = day > 0.3 ? '#9cc58f' : '#2c3a52'; c.beginPath(); c.moveTo(0, h * 0.78); c.quadraticCurveTo(w * 0.3, h * 0.6, w * 0.6, h * 0.74); c.quadraticCurveTo(w * 0.85, h * 0.66, w, h * 0.72); c.lineTo(w, h); c.lineTo(0, h); c.fill();
  c.fillStyle = day > 0.3 ? '#7fb279' : '#233047'; c.beginPath(); c.moveTo(0, h * 0.88); c.quadraticCurveTo(w * 0.5, h * 0.76, w, h * 0.86); c.lineTo(w, h); c.lineTo(0, h); c.fill();
  const hx = w * 0.3, hy = h * 0.72;
  c.fillStyle = day > 0.3 ? '#f3dcc0' : '#4a4a6a'; c.fillRect(hx, hy - 22, 30, 22);
  c.fillStyle = day > 0.3 ? '#c8644a' : '#3a3050'; c.beginPath(); c.moveTo(hx - 5, hy - 22); c.lineTo(hx + 15, hy - 38); c.lineTo(hx + 35, hy - 22); c.fill();
  c.fillStyle = day > 0.3 ? '#8fd0f2' : '#ffd97a'; c.fillRect(hx + 10, hy - 16, 9, 8);
  for (const tx of [0.72, 0.84]) { c.fillStyle = day > 0.3 ? '#8a5a39' : '#2a2538'; c.fillRect(w * tx - 2, h * 0.72, 4, 14); c.fillStyle = day > 0.3 ? '#6fae6a' : '#24384a'; c.beginPath(); c.arc(w * tx, h * 0.7, 13, 0, TAU); c.fill(); }
}

// A tiny framed painting of a dog in a meadow (or a heart / paw print), for the walls.
export function pictureTex(kind = 'dog') {
  return canvasTex(128, 160, (c, w, h) => {
    if (kind === 'paw') { c.fillStyle = '#fbe3c4'; c.fillRect(0, 0, w, h); c.fillStyle = '#ef8a6a'; paw(c, w / 2, h / 2 + 6, 34, 0.2); return; }
    if (kind === 'heart') { c.fillStyle = '#e6f4fb'; c.fillRect(0, 0, w, h); c.fillStyle = '#f27a96'; heart(c, w / 2, h / 2, 30); c.fillStyle = '#ffd97a'; star(c, 30, 34, 10); star(c, 98, 120, 8); return; }
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#bfe3f7'); g.addColorStop(1, '#fdf1d8'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#9cc58f'; c.beginPath(); c.moveTo(0, h * 0.7); c.quadraticCurveTo(w / 2, h * 0.55, w, h * 0.7); c.lineTo(w, h); c.lineTo(0, h); c.fill();
    c.fillStyle = '#c98b55'; c.beginPath(); c.ellipse(64, 104, 26, 16, 0, 0, TAU); c.fill(); c.beginPath(); c.arc(86, 84, 15, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(80, 72, 5, 10, -0.4, 0, TAU); c.fill(); c.beginPath(); c.ellipse(94, 74, 5, 10, 0.4, 0, TAU); c.fill();
    c.fillRect(44, 112, 6, 16); c.fillRect(74, 112, 6, 16); c.strokeStyle = '#c98b55'; c.lineWidth = 5; c.beginPath(); c.moveTo(40, 100); c.quadraticCurveTo(30, 84, 36, 76); c.stroke();
    c.fillStyle = '#3b2a22'; c.beginPath(); c.arc(90, 82, 2.2, 0, TAU); c.arc(99, 88, 2.4, 0, TAU); c.fill();
    c.fillStyle = '#fff6cf'; c.beginPath(); c.arc(28, 30, 12, 0, TAU); c.fill();
  });
}

// Soft round glow (for the petting contact point, the lamp halo).
export function glowTex(inner = 'rgba(255,246,210,1)', outer = 'rgba(255,220,170,0)') {
  return canvasTex(128, 128, (c, w, h) => { const g = c.createRadialGradient(64, 64, 4, 64, 64, 62); g.addColorStop(0, inner); g.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.55)')); g.addColorStop(1, outer); c.fillStyle = g; c.fillRect(0, 0, w, h); });
}
// Dashed selection ring painted on the floor under the chosen dog.
export function ringTex() {
  return canvasTex(256, 256, (c) => {
    c.strokeStyle = '#ffd97a'; c.lineWidth = 16; c.setLineDash([26, 18]); c.lineCap = 'round';
    c.beginPath(); c.arc(128, 128, 104, 0, TAU); c.stroke();
    c.setLineDash([]); c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 5; c.beginPath(); c.arc(128, 128, 88, 0, TAU); c.stroke();
  });
}
// Tennis-ball felt with the white seam.
export function ballTex(base = '#d6e85a') {
  return canvasTex(128, 64, (c, w, h) => { c.fillStyle = base; c.fillRect(0, 0, w, h); c.strokeStyle = '#fffdf0'; c.lineWidth = 5; c.beginPath(); for (let x = 0; x <= w; x += 2) c.lineTo(x, h / 2 + Math.sin(x / w * TAU * 2) * h * 0.28); c.stroke(); grain(c, w, h, 0.08, 400, 2); });
}
// Striped towel cotton.
export function stripeTex(a = '#a9d6f0', b = '#fff6ea') {
  return canvasTex(64, 64, (c, w, h) => { c.fillStyle = a; c.fillRect(0, 0, w, h); c.fillStyle = b; for (let x = 0; x < w; x += 16) c.fillRect(x, 0, 6, h); grain(c, w, h, 0.08, 300, 4); }, { repeat: true });
}
export { THREE };
