// Market Lane in 3D: three little toy shops, Mags' cart, the daily-deal chalkboard and your own dog on the pavement.
//   const s = createStreet({ now, dog, time })   now = () => ms (or a number), dog = save dog (or null),
//       time = 'morning' | 'afternoon' | 'evening' | 'night' | an hour 0-23 | nothing (follows the clock)
//   gfx.use(s)   -> { scene, camera, update(dt), dispose() }  plus, in logical screen points (work out of the box, any phone height):
//   s.hit(p) -> 'dog' | 'sell' | 'deal' | 'pantry' | 'boutique' | 'home' | null
//   s.at(name) -> { x, y }   'pantry' 'boutique' 'home' 'sell' (their signs), 'deal' (top of the board), 'door-<shop>', 'rare'
//       (where a rare item floats over the cart), 'dog' (just above its head); 'board' -> { x, y, w, h } the chalk face
//   s.box(name) -> { x, y, w, h }   the tap area of a target
//   s.press(target | null)  s.setDogHappy(bool)  s.setDogDog(dog)  s.setTime(time)  s.wave(who, seconds)  s.keepers[key]
// The camera is fitted so the shop row fills the width and the plaza ends at the navigation bar, whatever the height.
import { gfx, THREE } from '../gfx/gfx.js';
import { W, H } from '../config.js';
import { NAV_H } from '../nav.js';
import { SHOPS, dayPart, dfont } from '../shop/street.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { kit, roundedBox, blob, cyl, lathe, vcMat, canvasTex, disposeTree } from '../room3d/kit.js';
import { makeKeeper, glowMat } from './keepers3d.js';

const PI = Math.PI, TOP = 88, KEYS = ['pantry', 'boutique', 'home'];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (a, b, dt, r) => a + (b - a) * (1 - Math.exp(-dt * r));
const rng = s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const shade = (c, l, s = 0) => new THREE.Color(c).offsetHSL(0, s, l);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _o = new THREE.Object3D(), _c = new THREE.Color();

const LIGHT = {
  morning: { sky: ['#8fd0f2', '#fbeedd'], hemi: ['#fff3e0', '#dcc2a8', 2.2], sun: ['#ffe9c8', 2.9, [-4.2, 5.2, 5.5]], glow: 0.05, lamp: 0, cloud: '#ffffff', far: 1, orb: '#ffe08a' },
  afternoon: { sky: ['#7cc6f0', '#fdf3df'], hemi: ['#fff8ea', '#dcc8b2', 2.35], sun: ['#fff4dd', 3.0, [-2.6, 7, 5.2]], glow: 0.05, lamp: 0, cloud: '#ffffff', far: 1, orb: '#ffd95e' },
  evening: { sky: ['#8d86c9', '#ffc79a'], hemi: ['#ffe3d2', '#b39aa0', 1.5], sun: ['#ffc79c', 1.8, [-5.2, 3.6, 5]], glow: 0.5, lamp: 0.75, cloud: '#ffd9c4', far: 0.8, orb: '#ffb35a' },
  night: { sky: ['#1d2653', '#5d5f9e'], hemi: ['#8e9ede', '#5a5072', 1.15], sun: ['#a9bcff', 0.85, [3.6, 6, 4.5]], glow: 0.85, lamp: 1, cloud: '#5f679c', far: 0.36, orb: '#fff6d8' },
};

function skyTex(L, part) {
  return canvasTex(270, 600, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h * 0.42); g.addColorStop(0, L.sky[0]); g.addColorStop(1, L.sky[1]); c.fillStyle = g; c.fillRect(0, 0, w, h);
    const R = rng(9); if (part === 'night') for (let i = 0; i < 70; i++) { c.fillStyle = `rgba(255,250,225,${0.35 + R() * 0.6})`; c.beginPath(); c.arc(R() * w, 40 + R() * 120, 0.5 + R() * 0.9, 0, 7); c.fill(); }
    const x = w * 0.87, y = part === 'evening' ? 92 : 68, r = part === 'night' ? 13 : 16, hg = c.createRadialGradient(x, y, r * 0.8, x, y, r * 3.6); hg.addColorStop(0, L.orb); hg.addColorStop(1, 'rgba(255,230,170,0)');
    c.globalAlpha = 0.55; c.fillStyle = hg; c.fillRect(0, 0, w, h); c.globalAlpha = 1; c.fillStyle = L.orb; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    if (part === 'night') { c.fillStyle = 'rgba(214,200,170,0.55)'; for (const [a, b, q] of [[-4, -3, 3], [4, 3, 2.2], [-1, 6, 1.6]]) { c.beginPath(); c.arc(x + a, y + b, q, 0, 7); c.fill(); } }
  });
}
// round cobbles in warm stone colours, seamless
function cobbleTex() {
  return canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#c9b298'; c.fillRect(0, 0, w, h); const R = rng(21), n = 8, m = 10, sx = w / n, sy = h / m, cols = ['#ead9c0', '#e4cfb3', '#efe0ca', '#dfc9b0', '#e8d2bd', '#e2d3c4'];
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const x = (i + (j % 2) / 2) * sx, y = j * sy, col = cols[Math.floor(R() * 6)], a = 2.5 + R() * 2;
      for (const ox of [0, -w]) { c.fillStyle = col; c.beginPath(); c.roundRect(x + ox + a, y + a, sx - a * 2, sy - a * 2, 17); c.fill(); c.fillStyle = 'rgba(255,255,255,0.28)'; c.beginPath(); c.roundRect(x + ox + a + 6, y + a + 4, sx - a * 2 - 18, sy * 0.32, 8); c.fill(); }
    }
  }, { repeat: true });
}
// every painted sign of the street on one sheet; cell(name) -> uv rectangle
const CELL = { pantry: [0, 0, 512, 176], boutique: [512, 0, 512, 176], home: [0, 176, 512, 176], sell: [512, 176, 512, 144], lane: [0, 352, 512, 88], open: [512, 320, 128, 64] };
function signTex() {
  return canvasTex(1024, 640, (c) => {
    const fit = (str, x, y, w, px, col) => { do { c.font = dfont(px); px -= 2; } while (c.measureText(str).width > w && px > 10); c.fillStyle = 'rgba(40,20,20,0.28)'; c.fillText(str, x, y + 3); c.fillStyle = col; c.fillText(str, x, y); };
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const k of KEYS) {
      const [x, y, w, h] = CELL[k], s = SHOPS[k], ws = s.name.split(' '), mid = Math.ceil(ws.length / 2), ls = [ws.slice(0, mid).join(' '), ws.slice(mid).join(' ')];
      c.fillStyle = s.sign; c.fillRect(x, y, w, h); c.strokeStyle = 'rgba(255,240,215,0.75)'; c.lineWidth = 5; c.beginPath(); c.roundRect(x + 13, y + 13, w - 26, h - 26, 20); c.stroke();
      const px = Math.min(...ls.map(l => { c.font = dfont(80); return 80 * Math.min(1, (w - 60) / c.measureText(l).width); }));
      ls.forEach((l, i) => fit(l, x + w / 2, y + h / 2 + (i - 0.5) * 70 + 6, w - 50, px, '#fff6ea'));
    }
    { const [x, y, w, h] = CELL.sell; c.fillStyle = '#fff3df'; c.fillRect(x, y, w, h); c.strokeStyle = '#e2a33b'; c.lineWidth = 6; c.beginPath(); c.roundRect(x + 11, y + 11, w - 22, h - 22, 18); c.stroke(); fit('Swap & Sell', x + w / 2, y + h / 2 + 6, w - 70, 84, '#c8523a'); }
    { const [x, y, w, h] = CELL.lane; c.fillStyle = '#3f6a8a'; c.fillRect(x, y, w, h); c.strokeStyle = '#ffffff'; c.lineWidth = 4; c.beginPath(); c.roundRect(x + 9, y + 9, w - 18, h - 18, 14); c.stroke(); fit('MARKET LANE', x + w / 2, y + h / 2 + 4, w - 60, 58, '#ffffff'); }
    { const [x, y, w, h] = CELL.open; c.fillStyle = '#fff6ea'; c.fillRect(x, y, w, h); fit('OPEN', x + w / 2, y + h / 2 + 3, w - 16, 44, '#c8523a'); }
  });
}
function cell(name, w, h) {
  const [x, y, cw, ch] = CELL[name], g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
  for (let i = 0; i < 4; i++) uv.setXY(i, (x + 1 + uv.getX(i) * (cw - 2)) / 1024, 1 - (y + 1 + (1 - uv.getY(i)) * (ch - 2)) / 640);
  return g;
}

// ---------------------------------------------------------------- little goods for the shop windows
const goods = {
  jar: (k, x, y, z, c) => { k.add(cyl(0.05, 0.052, 0.1, 12), c, { p: [x, y + 0.05, z] }); k.add(cyl(0.043, 0.043, 0.028, 12), '#fff3df', { p: [x, y + 0.113, z] }); },
  bag: (k, x, y, z, c) => { k.add(roundedBox(0.1, 0.13, 0.06, 0.018, 8, 6), c, { p: [x, y + 0.065, z] }); k.add(blob(0.028, 0.028, 0.008, 8, 6), '#fff3df', { p: [x, y + 0.065, z + 0.03] }); },
  ball: (k, x, y, z, c) => { k.add(blob(0.052, 0.052, 0.052, 12, 9), c, { p: [x, y + 0.052, z] }); },
  bone: (k, x, y, z, c) => { k.add(new THREE.CapsuleGeometry(0.018, 0.07, 3, 8).rotateZ(PI / 2), c, { p: [x, y + 0.03, z] }); for (const s of [-1, 1]) for (const u of [-1, 1]) k.add(blob(0.022, 0.022, 0.02, 7, 5), c, { p: [x + s * 0.047, y + 0.03 + u * 0.014, z] }); },
  bow: (k, x, y, z, c) => { for (const s of [-1, 1]) k.add(blob(0.045, 0.034, 0.02, 10, 7), c, { p: [x + s * 0.042, y + 0.045, z], r: [0, 0, s * 0.35] }); k.add(blob(0.018, 0.02, 0.022, 8, 6), shade(c, -0.12), { p: [x, y + 0.045, z] }); },
  hat: (k, x, y, z, c) => { k.add(cyl(0.075, 0.08, 0.014, 16), c, { p: [x, y + 0.007, z] }); k.add(blob(0.047, 0.055, 0.047, 12, 8), c, { p: [x, y + 0.022, z] }); k.add(cyl(0.05, 0.05, 0.018, 14), '#c8523a', { p: [x, y + 0.026, z] }); },
  cone: (k, x, y, z, c) => { k.add(new THREE.ConeGeometry(0.048, 0.13, 14), c, { p: [x, y + 0.065, z] }); k.add(blob(0.018, 0.018, 0.018, 7, 5), '#ffd97a', { p: [x, y + 0.135, z] }); },
  roll: (k, x, y, z, c) => { k.add(cyl(0.03, 0.03, 0.17, 12), c, { p: [x, y + 0.085, z] }); k.add(cyl(0.012, 0.012, 0.176, 8), '#fff6ea', { p: [x, y + 0.087, z] }); },
  bed: (k, x, y, z, c) => { k.add(new THREE.TorusGeometry(0.062, 0.028, 8, 18).rotateX(PI / 2), c, { p: [x, y + 0.028, z] }); k.add(cyl(0.06, 0.06, 0.02, 16), '#fbe3c6', { p: [x, y + 0.022, z] }); },
  pot: (k, x, y, z, c) => { k.add(cyl(0.036, 0.026, 0.055, 12), '#c8744f', { p: [x, y + 0.028, z] }); for (const s of [-1, 0, 1]) k.add(blob(0.028, 0.032, 0.028, 8, 6), '#7cb27a', { p: [x + s * 0.022, y + 0.075 + (s ? 0 : 0.018), z] }); k.add(blob(0.015, 0.015, 0.015, 7, 5), c, { p: [x, y + 0.115, z + 0.018] }); },
};
const STOCK = {
  pantry: { up: [['jar', '#d98a4a'], ['bag', '#f2b84a'], ['jar', '#c8523a'], ['bag', '#7fb6d9']], mid: [['bag', '#ef8a6a'], ['jar', '#9ccf7a'], ['ball', '#cfe04a']], front: [['bone', '#e8b878'], ['jar', '#e0a050'], ['ball', '#cfe04a'], ['bone', '#e8b878']] },
  boutique: { up: [['hat', '#f0cf86'], ['bow', '#b58ae0'], ['cone', '#5fb8c9'], ['bow', '#ef6f8f']], mid: [['cone', '#f2a24a'], ['hat', '#e8a0b8'], ['bow', '#4aa3b5']], front: [['bow', '#ef6f8f'], ['cone', '#7c8fe0'], ['bow', '#f2b84a'], ['hat', '#f0cf86']] },
  home: { up: [['roll', '#a8d5b5'], ['roll', '#e9a0a0'], ['roll', '#f2d08a'], ['pot', '#f4a3a8']], mid: [['pot', '#ffd97a'], ['roll', '#9fb8e8'], ['pot', '#c7b6e8']], front: [['bed', '#e0705a'], ['pot', '#f4a3a8'], ['bed', '#5f8fc9'], ['pot', '#ffd97a']] },
};
const FLOWERS = ['#f4877a', '#ffd97a', '#ffffff', '#f2a0c0', '#c7b6e8'];
function planter(k, x, y, z, w, col, seed = 0) {
  k.add(roundedBox(w, 0.13, 0.17, 0.035, 8, 6), col, { p: [x, y, z] }); const n = Math.max(3, Math.round(w / 0.125));
  for (let i = 0; i < n; i++) { const fx = x - w / 2 + (i + 0.5) * w / n, u = (i * 7 + seed) % 5; k.add(blob(0.075, 0.062, 0.07, 7, 4), i % 2 ? '#7cb872' : '#69a865', { p: [fx, y + 0.075, z] }); k.add(blob(0.034, 0.03, 0.034, 6, 4), FLOWERS[u], { p: [fx + 0.012, y + 0.135 + (i % 2) * 0.02, z + 0.035] }); k.add(blob(0.024, 0.022, 0.024, 5, 3), FLOWERS[(u + 2) % 5], { p: [fx - 0.045, y + 0.11, z + 0.06] }); }
}

// ---------------------------------------------------------------- one shop: front face at z = 0, 1.5 wide
const SW = 1.5, WX = -0.2, WW = 0.9, WY0 = 0.64, WY1 = 2.16, DX = 0.52, DWI = 0.33, DTOP = 1.95;
function makeShop(key, signs) {
  const S = SHOPS[key], g = new THREE.Group(), k = kit(), wallC = shade(S.wall, -0.02, 0.06), trim = S.trim, hi = shade(S.wall, 0.055), zf = 0;
  // walls round a real window opening
  const x0 = -SW / 2, x1 = SW / 2, wl = WX - WW / 2, wr = WX + WW / 2, top = 3.28, wall = (a, b, c, d) => k.add(box(b - a + 0.008, d - c + 0.008, 0.14), wallC, { p: [(a + b) / 2, (c + d) / 2, zf - 0.07] });
  wall(x0, wl, 0, WY1); wall(wr, x1, 0, WY1); wall(wl, wr, 0, WY0); wall(x0, x1, WY1, top);
  for (const s of [-1, 1]) { k.add(box(0.1, top, 1.1), wallC, { p: [s * (SW / 2 - 0.05), top / 2, -0.6] }); k.add(roundedBox(0.1, 2.3, 0.1, 0.035, 8, 6), hi, { p: [s * (SW / 2 - 0.04), 1.15, 0.0] }); }
  // a scatter of soft bricks
  const R = rng(key.length * 77 + 5); for (let i = 0; i < 16; i++) { const by = 0.12 + Math.floor(R() * 24) * 0.13, bx = x0 + 0.13 + R() * (SW - 0.26); if (by > 2.25 && by < 2.98 || (bx > wl - 0.16 && bx < wr + 0.14 && by > 0.4 && by < WY1 + 0.1) || (bx > DX - 0.28 && by < DTOP + 0.1)) continue; k.add(roundedBox(0.15, 0.07, 0.02, 0.009, 6, 4), hi, { p: [bx, by, 0.004] }); }
  k.add(roundedBox(SW + 0.03, 0.2, 0.1, 0.035, 8, 6), trim, { p: [0, 0.1, 0.02] });
  // window frame, glazing bars, sill and flower box
  for (const s of [-1, 1]) k.add(roundedBox(0.075, WY1 - WY0 + 0.13, 0.11, 0.028, 8, 6), trim, { p: [WX + s * (WW / 2 + 0.015), (WY0 + WY1) / 2, 0.035] });
  k.add(roundedBox(WW + 0.17, 0.08, 0.13, 0.03, 8, 6), trim, { p: [WX, WY0 - 0.02, 0.045] }); k.add(roundedBox(WW + 0.1, 0.075, 0.11, 0.028, 8, 6), trim, { p: [WX, WY1 + 0.02, 0.035] });
  planter(k, WX, WY0 - 0.2, 0.14, WW + 0.06, shade(trim, 0.08), key.length);
  // the door: panelled, glass on top, brass knob, step
  k.add(roundedBox(DWI + 0.13, DTOP, 0.1, 0.04, 8, 6), shade(trim, -0.07), { p: [DX, DTOP / 2 + 0.03, 0.01] }); k.add(roundedBox(DWI, DTOP - 0.1, 0.1, 0.035, 8, 6), shade(trim, 0.06, 0.05), { p: [DX, DTOP / 2 + 0.03, 0.035] });
  k.add(roundedBox(DWI - 0.09, 0.42, 0.03, 0.014, 8, 5), shade(trim, -0.01), { p: [DX, 0.36, 0.085] }); k.add(roundedBox(DWI - 0.05, 0.98, 0.03, 0.014, 8, 6), shade(trim, -0.05), { p: [DX, 1.33, 0.078] });
  k.add(blob(0.028, 0.028, 0.024, 10, 7), '#f2c14e', { p: [DX - DWI / 2 + 0.04, 0.74, 0.11] }); k.add(roundedBox(DWI + 0.2, 0.08, 0.3, 0.03, 8, 5), '#d9cbb8', { p: [DX, 0.04, 0.16] });
  // sign board on the wall, a little goose-neck lamp each side
  k.add(roundedBox(SW - 0.06, 0.6, 0.1, 0.045, 10, 7), shade(S.sign, -0.05), { p: [0, 2.93, 0.05] });
  // striped awning over the window and door, scalloped edge
  const an = 8, aw = (SW + 0.04) / an, a0 = 2.6, sl = 0.5, dep = 0.44, ang = Math.atan2(0.26, dep);
  for (let i = 0; i < an; i++) { const c = S.awning[i % 2], ax = -(SW + 0.04) / 2 + (i + 0.5) * aw; k.add(box(aw + 0.001, 0.035, sl), c, { p: [ax, a0 - 0.13, dep / 2], r: [ang, 0, 0] }); k.add(new THREE.CylinderGeometry(aw / 2, aw / 2, 0.03, 14, 1, false, PI / 2, PI).rotateX(-PI / 2), c, { p: [ax, a0 - 0.265, dep - 0.005], r: [0, 0, PI] }); }
  k.add(roundedBox(SW + 0.08, 0.055, 0.08, 0.025, 8, 5), trim, { p: [0, a0 + 0.005, 0.03] });
  // rooftops, one character each
  if (key === 'pantry') {
    k.add(roundedBox(SW + 0.12, 0.16, 0.5, 0.05, 10, 6), '#c98b55', { p: [0, 3.34, -0.12] }); for (let i = 0; i < 5; i++) k.add(roundedBox(0.19, 0.24, 0.4, 0.05, 8, 6), i % 2 ? '#d69a62' : '#c98b55', { p: [(i - 2) * 0.335, 3.5, -0.12] });
    k.add(cyl(0.1, 0.11, 0.3, 12), '#b5574a', { p: [-0.42, 3.72, -0.35] }); k.add(cyl(0.125, 0.125, 0.06, 12), '#8a5230', { p: [-0.42, 3.87, -0.35] });
    // a big wooden biscuit bone on top
    k.add(new THREE.CapsuleGeometry(0.07, 0.3, 4, 12).rotateZ(PI / 2), '#f3d6a2', { p: [0.16, 3.79, 0] }); for (const s of [-1, 1]) for (const u of [-1, 1]) k.add(blob(0.09, 0.09, 0.075, 12, 9), '#f3d6a2', { p: [0.16 + s * 0.2, 3.79 + u * 0.06, 0] });
  } else if (key === 'boutique') {
    k.add(new THREE.CylinderGeometry(0.79, 0.79, 0.5, 30, 1, false, PI / 2, PI).rotateX(-PI / 2), '#f8d6df', { p: [0, 3.26, -0.14], s: [1, 0.72, 1], r: [0, 0, PI] });
    const at = new THREE.TorusGeometry(0.79, 0.045, 8, 28, PI); at.scale(1, 0.72, 1); k.add(at, '#b06088', { p: [0, 3.27, 0.12] }); k.add(roundedBox(SW + 0.12, 0.1, 0.34, 0.04, 8, 5), '#b06088', { p: [0, 3.27, -0.03] });
    for (const s of [-1, 1]) { k.add(blob(0.17, 0.125, 0.07, 14, 10), '#d873a4', { p: [s * 0.16, 3.58, 0.16], r: [0, 0, s * 0.3] }); k.add(blob(0.06, 0.14, 0.035, 10, 8), '#c25f90', { p: [s * 0.085, 3.44, 0.15], r: [0, 0, s * 0.45] }); } k.add(blob(0.06, 0.065, 0.075, 12, 8), '#9b4a72', { p: [0, 3.565, 0.18] });
  } else {
    const rise = 0.62, half = SW / 2 + 0.1, len = Math.hypot(half, rise), a = Math.atan2(rise, half), sh = new THREE.Shape(); sh.moveTo(-SW / 2, 0); sh.lineTo(SW / 2, 0); sh.lineTo(0, rise); sh.closePath();
    k.add(new THREE.ExtrudeGeometry(sh, { depth: 0.14, bevelEnabled: false }), wallC, { p: [0, 3.27, -0.14] });
    for (const s of [-1, 1]) { k.add(roundedBox(len + 0.08, 0.1, 0.74, 0.04, 10, 6), '#d56a52', { p: [s * half / 2, 3.29 + rise / 2, -0.2], r: [0, 0, -s * a] }); for (let i = 0; i < 4; i++) k.add(roundedBox(0.045, 0.045, 0.76, 0.02, 6, 4), '#bd5742', { p: [s * half * (0.14 + i * 0.235), 3.345 + rise * (1 - (0.14 + i * 0.235)), -0.2], r: [0, 0, -s * a] }); }
    k.add(cyl(0.15, 0.15, 0.06, 18).rotateX(PI / 2), '#fff6ea', { p: [0, 3.5, 0.02] }); k.add(roundedBox(0.2, 0.46, 0.2, 0.03, 8, 6), '#b5574a', { p: [0.46, 3.92, -0.3] }); k.add(roundedBox(0.25, 0.07, 0.25, 0.025, 8, 5), '#8f4238', { p: [0.46, 4.13, -0.3] });
  }
  const shell = k.mesh(vcMat({ roughness: 0.88 }), { cast: false }); g.add(shell);
  // a few plain boxes throw the shadow of all that
  const ck = kit(); ck.add(box(SW, 3.25, 0.12), '#fff', { p: [0, 1.62, -0.12] }); ck.add(box(SW + 0.04, 0.03, sl), '#fff', { p: [0, a0 - 0.135, dep / 2], r: [ang, 0, 0] }); ck.add(box(WW + 0.06, 0.2, 0.14), '#fff', { p: [WX, WY0 - 0.17, 0.12] });
  const cast = ck.mesh(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), { receive: false }); g.add(cast);

  // ---- the lit inside
  const i3 = kit(), gm = glowMat({ roughness: 0.95 }), dz = -0.86, st = STOCK[key], shelfC = shade(trim, 0.2);
  i3.add(new THREE.PlaneGeometry(1.4, 1.9), S.interior, { p: [WX, 1.4, dz] }); i3.add(new THREE.PlaneGeometry(1.4, 0.76), S.interior2, { p: [WX, 0.6, -0.48], r: [-PI / 2, 0, 0] });
  for (const s of [-1, 1]) i3.add(new THREE.PlaneGeometry(0.76, 1.9), S.interior2, { p: [WX + s * (WW / 2 + 0.1), 1.4, -0.48], r: [0, -s * PI / 2, 0] });
  for (let i = 0; i < 6; i++) i3.add(new THREE.PlaneGeometry(0.075, 1.9), S.interior2, { p: [WX + (i - 2.5) * 0.2, 1.4, dz + 0.004] });
  const row = (list, y, z, span) => list.forEach(([n, c], i) => goods[n](i3, WX + (list.length > 1 ? (i / (list.length - 1) - 0.5) * span : 0), y, z, c));
  for (const [y, l] of [[1.82, st.up], [1.56, st.mid]]) { i3.add(roundedBox(1.05, 0.03, 0.17, 0.012, 6, 4), shelfC, { p: [WX, y - 0.015, dz + 0.1] }); row(l, y, dz + 0.1, 0.66); }
  i3.add(roundedBox(1.02, 0.36, 0.2, 0.03, 8, 6), shelfC, { p: [WX, 0.63, -0.13] }); i3.add(roundedBox(1.04, 0.035, 0.24, 0.015, 8, 4), shade(trim, 0.32), { p: [WX, 0.82, -0.13] }); row(st.front, 0.837, -0.07, 0.68);
  i3.add(new THREE.PlaneGeometry(DWI - 0.09, 0.9), '#ffe9bd', { p: [DX, 1.33, 0.096] }); if (key === 'home') i3.add(new THREE.CircleGeometry(0.11, 18), '#ffe9bd', { p: [0, 3.5, 0.056] });
  const inside = i3.mesh(gm.mat, { cast: false, receive: false }); g.add(inside);
  // painted signs, the OPEN card
  const s3 = kit(); s3.add(cell(key, SW - 0.15, 0.5), '#ffffff', { p: [0, 2.93, 0.103] }); s3.add(cell('open', 0.24, 0.12), '#ffffff', { p: [DX, 1.17, 0.105], r: [0, 0, 0.07] });
  const sm = s3.mesh(signs, { cast: false, receive: false }); g.add(sm);
  const keeper = makeKeeper(S.keeper, { detail: 0.5 }), kh = key === 'home' ? 1.0 : 1.08; keeper.root.scale.setScalar(kh); keeper.root.position.set(WX, 0.83 - 0.3 * kh, -0.42);
  keeper.root.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = false; }); g.add(keeper.root);
  return { key, g, keeper, setGlow(v) { gm.u.value = v; keeper.setGlow(v * 0.62); }, sign: [0, 2.93, 0.1], door: [DX, 1.0, 0.1], span: [[-SW / 2, 0, 0.1], [SW / 2, 3.75, 0]] };
}

// ---------------------------------------------------------------- Mags' cart (origin on the ground, front to +Z)
function makeCart(signs) {
  const g = new THREE.Group(), k = kit(), wood = '#cf935c', dark = '#8a5230', cols = ['#eda93c', '#fff6ea'];
  k.add(roundedBox(1.3, 0.5, 0.62, 0.05, 10, 7), wood, { p: [0, 0.5, 0] }); for (const y of [0.33, 0.66]) k.add(roundedBox(1.32, 0.03, 0.64, 0.012, 8, 4), '#b87c48', { p: [0, y, 0] });
  k.add(roundedBox(1.42, 0.06, 0.74, 0.026, 10, 5), '#e2ad74', { p: [0, 0.775, 0] }); for (const s of [-1, 1]) k.add(roundedBox(0.05, 0.05, 0.6, 0.02, 6, 5), dark, { p: [s * 0.74, 0.62, -0.02] });
  k.add(roundedBox(1.02, 0.34, 0.05, 0.022, 8, 6), dark, { p: [0, 0.5, 0.315] });
  // wheels
  for (const s of [-1, 1]) { const x = s * 0.47; k.add(new THREE.TorusGeometry(0.165, 0.032, 8, 22), dark, { p: [x, 0.195, 0.36] }); for (let i = 0; i < 4; i++) k.add(cyl(0.013, 0.013, 0.31, 6), '#a86c3e', { p: [x, 0.195, 0.36], r: [0, 0, i * PI / 4 + 0.2] }); k.add(blob(0.045, 0.045, 0.035, 10, 7), '#eda93c', { p: [x, 0.195, 0.38] }); k.add(new THREE.TorusGeometry(0.165, 0.032, 6, 16), dark, { p: [x, 0.195, -0.36] }); }
  // parasol: eight soft segments with a scalloped hem
  const px = -0.08, py = 1.56, n = 10; k.add(cyl(0.022, 0.026, 1.1, 10), dark, { p: [px + 0.36, 1.3, -0.62] });
  for (let i = 0; i < n; i++) { const a = i / n * PI * 2, pts = [[0.02, 0.27], [0.22, 0.23], [0.43, 0.12], [0.59, -0.04]].map(p => new THREE.Vector2(...p)); const s = new THREE.LatheGeometry(pts, 3, a, PI * 2 / n); k.add(s, cols[i % 2], { p: [px, py, -0.38], s: [1, 1, 0.8] }); const hem = new THREE.CylinderGeometry(0.595, 0.6, 0.1, 8, 3, true, a, PI * 2 / n), hp = hem.attributes.position; for (let q = 0; q < hp.count; q++) { const v = (0.05 - hp.getY(q)) / 0.1, u = (q % 9) / 8; hp.setY(q, 0.05 - v * (0.025 + 0.075 * Math.sin(u * PI))); } k.add(hem, cols[i % 2], { p: [px, py - 0.085, -0.38], s: [1, 1, 0.8] }); }
  k.add(blob(0.04, 0.05, 0.04, 10, 7), '#e07a4a', { p: [px, py + 0.3, -0.38] });
  // odd finds on the counter: shell, coin, feather, marble, key tin
  const cy = 0.805; k.add(blob(0.05, 0.04, 0.045, 10, 7), '#f3cdb8', { p: [-0.58, cy + 0.03, 0.2] }); for (let i = 0; i < 4; i++) k.add(cyl(0.036, 0.036, 0.013, 14), i % 2 ? '#e8b84a' : '#f4d070', { p: [-0.44 + (i % 2) * 0.006, cy + 0.008 + i * 0.014, 0.25] });
  k.add(blob(0.037, 0.037, 0.037, 12, 9), '#58b8a0', { p: [0.1, cy + 0.036, 0.27] }); k.add(blob(0.028, 0.028, 0.028, 10, 8), '#8f7fe0', { p: [0.19, cy + 0.028, 0.23] }); k.add(blob(0.05, 0.036, 0.046, 10, 8), '#b57a45', { p: [0.31, cy + 0.03, 0.26] }); k.add(blob(0.056, 0.022, 0.052, 10, 6), '#7a4f2c', { p: [0.31, cy + 0.056, 0.26] });
  // velvet stand for the day's rare treasure
  k.add(cyl(0.17, 0.19, 0.05, 22), '#8c3f78', { p: [0.46, cy + 0.025, 0.02] }); k.add(new THREE.TorusGeometry(0.178, 0.014, 6, 24).rotateX(PI / 2), '#f2c14e', { p: [0.46, cy + 0.045, 0.02] });
  const body = k.mesh(vcMat({ roughness: 0.82, side: THREE.DoubleSide })); g.add(body);
  const s3 = kit(); s3.add(cell('sell', 0.97, 0.29), '#ffffff', { p: [0, 0.5, 0.343] }); g.add(s3.mesh(signs, { cast: false, receive: false }));
  const keeper = makeKeeper('mags', { detail: 0.5 }); keeper.root.scale.setScalar(0.9); keeper.root.position.set(-0.24, 0.42, -0.44); // (behind the cart: the table hides the feet)
  keeper.root.traverse(o => { if (o.isMesh) o.castShadow = false; }); g.add(keeper.root);
  return { key: 'sell', g, keeper, setGlow(v) { keeper.setGlow(v * 0.3); }, sign: [0, 0.5, 0.35], rare: [0.46, 1.17, 0.02], span: [[-0.74, 0, 0.3], [0.74, 1.85, -0.3]] };
}
// the A-frame chalkboard: its face is left empty for the 2D words
const BW = 0.86, BH = 1.04;
function makeBoard() {
  const g = new THREE.Group(), k = kit(), wood = '#9a6238', lean = 0.1, m = o => ({ ...o, r: [-lean, 0, 0] }), fy = 0.7;
  k.add(roundedBox(BW + 0.12, BH + 0.12, 0.05, 0.024, 10, 7), wood, m({ p: [0, fy, 0] })); k.add(box(BW, BH, 0.02), '#34463d', m({ p: [0, fy + 0.002, 0.026] }));
  for (const s of [-1, 1]) { k.add(roundedBox(0.06, 1.3, 0.05, 0.02, 6, 6), shade(wood, -0.05), { p: [s * (BW / 2 + 0.03), 0.64, 0.004], r: [-lean, 0, 0] }); k.add(roundedBox(0.05, 1.28, 0.04, 0.018, 6, 6), '#7a4a28', { p: [s * (BW / 2), 0.62, -0.24], r: [0.24, 0, 0] }); }
  k.add(roundedBox(BW + 0.16, 0.05, 0.1, 0.02, 8, 5), wood, { p: [0, 0.155, 0.09] }); for (const [x, c] of [[-0.25, '#ffffff'], [-0.12, '#f7b7c0'], [0.24, '#ffe08a']]) k.add(cyl(0.012, 0.012, 0.08, 7).rotateZ(PI / 2), c, { p: [x, 0.19, 0.1] });
  k.add(blob(0.1, 0.06, 0.04, 12, 8), '#ef8a6a', { p: [0, 1.3, -0.04] }); for (const s of [-1, 1]) k.add(blob(0.05, 0.035, 0.03, 9, 6), '#7cb872', { p: [s * 0.12, 1.285, -0.035], r: [0, 0, -s * 0.3] });
  g.add(k.mesh(vcMat({ roughness: 0.9 })));
  const p = (x, y) => [x * BW / 2, fy + y * BH / 2 * Math.cos(lean), 0.04 - y * BH / 2 * Math.sin(lean)];
  return { key: 'deal', g, corners: [p(-1, -1), p(1, -1), p(-1, 1), p(1, 1)], sign: [0, 1.32, 0], span: [[-0.52, 0, 0.1], [0.52, 1.36, 0]] };
}

// ================================================================ the street
export function createStreet({ now = Date.now, dog = null, time = null } = {}) {
  const clock = typeof now === 'function' ? now : () => now, scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, gfx.aspect || W / H, 0.2, 60), owned = [];
  const add = (o, p = scene) => { p.add(o); return o; };
  const hemi = add(new THREE.HemisphereLight()), sun = new THREE.DirectionalLight(); scene.add(sun, sun.target); sun.target.position.set(0, 0.9, 1.6);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.022; sun.shadow.radius = 3; Object.assign(sun.shadow.camera, { left: -3.6, right: 3.6, top: 3.9, bottom: -3.6, near: 0.5, far: 18 });
  const lampL = add(new THREE.PointLight('#ffcf94', 0, 9, 1.1)); lampL.position.set(0.1, 2.5, 5.3);
  const signT = signTex(), signs = new THREE.MeshStandardMaterial({ map: signT, vertexColors: true, roughness: 0.8, emissive: '#ffffff', emissiveMap: signT, emissiveIntensity: 0 });

  // ---- targets
  const T = {}; KEYS.forEach((key, i) => { const s = T[key] = makeShop(key, signs); s.g.position.x = (i - 1) * 1.56; });
  T.sell = makeCart(signs); T.sell.g.position.set(-0.66, 0, 3.85); T.sell.g.rotation.y = 0.06; T.deal = makeBoard(); T.deal.g.position.set(0.8, 0, 3.75);
  for (const t of Object.values(T)) { scene.add(t.g); t.sq = 0; t.vel = 0; }
  const keepers = { pantry: T.pantry.keeper, boutique: T.boutique.keeper, home: T.home.keeper, sell: T.sell.keeper };

  // ---- ground
  const ct = cobbleTex(); ct.repeat.set(9, 7.6); owned.push(ct);
  const ground = add(new THREE.Mesh(new THREE.PlaneGeometry(16, 11).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ map: ct, roughness: 0.95 }))); ground.position.set(0, 0, 3); ground.receiveShadow = true;

  // ---- everything that stands still
  const k = kit();
  k.add(roundedBox(9, 0.06, 0.86, 0.025, 8, 4), '#e9dac5', { p: [0, 0.006, 0.42] }); for (let i = -9; i <= 9; i++) k.add(box(0.012, 0.004, 0.8), '#cdb99f', { p: [i * 0.46 + 0.2, 0.037, 0.42] }); k.add(roundedBox(9, 0.09, 0.09, 0.03, 8, 5), '#cbb8a2', { p: [0, 0.008, 0.87] });
  // plain neighbours left and right (seen on short, wide screens)
  for (const [s, c, r] of [[-1, '#c9d9b6', '#9a6a58'], [1, '#f0d2a0', '#7f8fb5']]) { k.add(box(1.6, 3.1, 0.8), c, { p: [s * 3.16, 1.55, -0.55] }); k.add(roundedBox(1.75, 0.5, 0.95, 0.12, 8, 6), r, { p: [s * 3.16, 3.25, -0.5] }); for (const y of [1.0, 2.2]) for (const x of [-0.35, 0.35]) k.add(roundedBox(0.44, 0.7, 0.06, 0.03, 8, 6), '#fff6ea', { p: [s * 3.16 + x, y, -0.14] }); }
  k.add(box(4.7, 3.1, 0.06), '#7a5a4c', { p: [0, 1.55, -0.98] });
  // street name plate on two short posts
  k.add(roundedBox(0.92, 0.2, 0.05, 0.022, 8, 6), '#2f5270', { p: [1.52, 0.56, 1.0] }); for (const s of [-1, 1]) { k.add(cyl(0.022, 0.026, 0.72, 9), '#4a4e69', { p: [1.52 + s * 0.4, 0.32, 0.98] }); k.add(blob(0.034, 0.034, 0.034, 9, 7), '#f2c14e', { p: [1.52 + s * 0.4, 0.69, 0.98] }); }
  // two lamp posts between the shops
  const LX = [-0.69, 0.69], LZ = 1.12, LY = 2.08, iron = '#4a4e69';
  for (const x of LX) { k.add(lathe([[0.001, 0], [0.095, 0], [0.09, 0.07], [0.05, 0.11], [0.045, 0.24], [0.026, 0.3], [0.022, LY - 0.1], [0.05, LY - 0.05], [0.055, LY - 0.02], [0.001, LY - 0.02]], 12), iron, { p: [x, 0, LZ] }); k.add(new THREE.ConeGeometry(0.115, 0.1, 6), iron, { p: [x, LY + 0.25, LZ] }); k.add(blob(0.022, 0.03, 0.022, 7, 6), '#f2c14e', { p: [x, LY + 0.32, LZ] }); for (let i = 0; i < 6; i++) k.add(box(0.009, 0.23, 0.009), iron, { p: [x + Math.cos(i * PI / 3) * 0.078, LY + 0.095, LZ + Math.sin(i * PI / 3) * 0.078] }); planter(k, x, LY - 0.5, LZ + 0.02, 0.27, '#8a5230', 3); }
  // planters, a crate of apples, a bench end
  planter(k, -1.62, 0.09, 1.28, 0.62, '#b5663f', 1); planter(k, 1.62, 0.09, 1.28, 0.62, '#b5663f', 4);
  // the tree: a round blossoming toy tree in a stone ring
  const TX = 0.33, TZ = 2.0; k.add(cyl(0.3, 0.33, 0.13, 20), '#d3c2ac', { p: [TX, 0.06, TZ] }); k.add(cyl(0.25, 0.25, 0.02, 18), '#8a6249', { p: [TX, 0.13, TZ] }); for (let i = 0; i < 9; i++) k.add(blob(0.045, 0.04, 0.045, 7, 5), i % 3 ? '#7cb872' : FLOWERS[i % 5], { p: [TX + Math.cos(i * 0.7) * 0.2, 0.15, TZ + Math.sin(i * 0.7) * 0.2] });
  k.add(cyl(0.04, 0.062, 0.6, 9), '#94694c', { p: [TX, 0.4, TZ] });
  add(k.mesh(vcMat({ roughness: 0.9 })));
  const pl = kit(); pl.add(cell('lane', 0.88, 0.155), '#ffffff', { p: [1.52, 0.56, 1.028] }); add(pl.mesh(signs, { cast: false, receive: false }));
  // its crown sways
  const ck = kit(); for (const [x, y, z, r, c] of [[0, 0.3, 0, 0.29, '#7fbf74'], [-0.2, 0.15, 0.04, 0.21, '#74b56b'], [0.21, 0.17, 0.02, 0.22, '#8bc97e'], [0.04, 0.12, 0.17, 0.2, '#94cf86'], [0.0, 0.46, 0.03, 0.18, '#94cf86']]) ck.add(blob(r, r * 0.92, r, 14, 10), c, { p: [x, y, z] });
  const Rb = rng(5); for (let i = 0; i < 22; i++) { const a = Rb() * PI * 2, e = Rb() * 1.5 - 0.35, q = 0.33; ck.add(blob(0.026, 0.026, 0.02, 6, 5), i % 3 ? '#ffc2cc' : '#fff3ee', { p: [Math.cos(a) * Math.cos(e) * q, 0.27 + Math.sin(e) * q * 0.9, Math.abs(Math.sin(a) * Math.cos(e)) * q * 0.9 + 0.03] }); }
  const crown = add(ck.mesh(vcMat({ roughness: 0.92 }))); crown.position.set(TX, 0.66, TZ);

  // slanting reflections on the window glass
  const gp = [], quad = (x, a, b, y0, y1, lean) => gp.push(x + a, y0, 0.01, x + a + b, y0, 0.01, x + a + b + lean, y1, 0.01, x + a, y0, 0.01, x + a + b + lean, y1, 0.01, x + a + lean, y1, 0.01);
  for (let i = -1; i <= 1; i++) { const x = i * 1.56 + WX - WW / 2; quad(x, 0.03, 0.1, WY0 + 0.6, WY1 - 0.03, 0.34); quad(x, 0.17, 0.035, WY0 + 0.6, WY1 - 0.03, 0.34); quad(x, 0.58, 0.12, WY0 + 0.04, WY0 + 0.62, 0.17); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.17, depthWrite: false })));

  // ---- far roofs and hills in soft colours, with windows that light up
  const fk = kit(), gk = kit(), Rr = rng(31), pastel = ['#e9c6cf', '#cfc4e6', '#f0d6b8', '#c3d8e6', '#d9e2c4'], roofs = ['#c98a86', '#9d8fc4', '#d39a72', '#7f9fc0', '#c77f74'];
  fk.add(blob(5, 5.6, 2, 18, 10), '#c4dcb4', { p: [-4.4, 0.4, -13] }); fk.add(blob(6, 5.2, 2, 18, 10), '#b7d5b4', { p: [4.2, 0.2, -14] });
  for (let i = 0; i < 13; i++) { const x = (i - 6) * 0.98 + (Rr() - 0.5) * 0.3, z = i % 2 ? -4.2 : -6.2, h = (i % 2 ? 3.7 : 4.45) + Rr() * 0.5, c = i % 5, w = 1.0 + Rr() * 0.25; fk.add(box(w, h, 0.8), pastel[c], { p: [x, h / 2, z] }); if (i % 3 === 1) fk.add(new THREE.ConeGeometry(w * 0.72, 0.95, 4, 1).rotateY(PI / 4), roofs[c], { p: [x, h + 0.46, z] }); else fk.add(new THREE.CylinderGeometry(w * 0.62, w * 0.62, 1, 3, 1).rotateX(PI / 2).rotateZ(PI), roofs[c], { p: [x, h + 0.18, z] , s: [1, 0.85, 1] }); fk.add(box(0.14, 0.4, 0.14), roofs[(c + 2) % 5], { p: [x + 0.28, h + 0.66, z] }); for (const s of [-1, 1]) gk.add(new THREE.PlaneGeometry(0.18, 0.27), '#ffdf9a', { p: [x + s * 0.23, h - 0.24, z + 0.41] }); }
  const farMat = new THREE.MeshLambertMaterial({ vertexColors: true }), far = add(fk.mesh(farMat, { cast: false, receive: false })); void far;

  // ---- strings of bunting: from roof to roof, and from lamp to lamp; little bulbs between the flags
  const ropes = [[[-2.5, 3.72, 0.35], [-0.78, 3.66, 0.35], 0.24, 8], [[-0.78, 3.66, 0.35], [0.78, 3.66, 0.35], -0.0, 0], [[0.78, 3.66, 0.35], [2.5, 3.72, 0.35], 0.24, 8], [[-0.69, 2.36, LZ], [0.69, 2.36, LZ], 0.2, 9], [[-2.6, 2.44, LZ], [-0.69, 2.36, LZ], 0.2, 9], [[0.69, 2.36, LZ], [2.6, 2.44, LZ], 0.2, 9]].filter(r => r[3]), flags = [], rk = kit();
  const FC = ['#f27f62', '#ffd25e', '#7cc3ea', '#8fd39a', '#f49ab4', '#b9a4ec'];
  for (const [a, b, sag, n] of ropes) { const pt = u => new THREE.Vector3(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - Math.sin(u * PI) * sag, a[2]); rk.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.2, 0.4, 0.6, 0.8, 1].map(pt)), 14, 0.0075, 4), '#8a6a58'); for (let i = 0; i < n; i++) { flags.push({ p: pt((i + 0.5) / n), c: FC[flags.length % 6], s: a[1] > 3 ? 1.15 : 0.8 }); if (i) gk.add(blob(0.021, 0.026, 0.021, 7, 5), '#ffe2a0', { p: pt(i / n).add(new THREE.Vector3(0, -0.03, 0.01)).toArray() }); } }
  add(rk.mesh(vcMat(), { cast: false }));
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute([-0.072, 0, 0, 0, -0.165, 0, 0.072, 0, 0], 3)); fg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  const flagM = add(new THREE.InstancedMesh(fg, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }), flags.length)); flags.forEach((f, i) => flagM.setColorAt(i, _c.set(f.c))); flagM.frustumCulled = false;
  // lantern glasses, bulbs and far windows: one unlit mesh that brightens at dusk
  for (const x of LX) gk.add(cyl(0.085, 0.06, 0.21, 6), '#ffe9b4', { p: [x, LY + 0.09, LZ] });
  const bulbs = kit(); for (let i = 0; i < 6; i++) { const a = -0.9 + i * 0.36; bulbs.add(blob(0.022, 0.028, 0.022, 7, 5), '#ffe2a0', { p: [-0.08 + Math.sin(a) * 0.5, 1.42, -0.38 + Math.cos(a) * 0.4] }); }
  const glowM = add(gk.mesh(new THREE.MeshBasicMaterial({ vertexColors: true }), { cast: false, receive: false })); T.sell.g.add(bulbs.mesh(glowM.material, { cast: false, receive: false }));
  // soft pools of light: halos round the lanterns, warm patches in front of the windows
  const ht = canvasTex(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 1, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.38)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }); owned.push(ht);
  const hk = kit(); for (const x of LX) { hk.add(new THREE.PlaneGeometry(1.1, 1.1), '#ffca7a', { p: [x, LY + 0.09, LZ + 0.12] }); hk.add(new THREE.PlaneGeometry(2.6, 2.2), '#b8763a', { p: [x, 0.05, LZ + 0.5], r: [-PI / 2, 0, 0] }); }
  for (let i = -1; i <= 1; i++) hk.add(new THREE.PlaneGeometry(1.5, 1.7), '#a8703a', { p: [i * 1.56 + WX, 0.054, 0.8], r: [-PI / 2, 0, 0] });
  const halo = add(hk.mesh(new THREE.MeshBasicMaterial({ map: ht, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), { cast: false, receive: false })); halo.renderOrder = 3;

  // ---- clouds, chimney smoke, pigeons, butterflies
  const blk = new THREE.SphereGeometry(1, 9, 6), CL = [[-2.6, 5.75, -9, 0.6], [1.5, 6.2, -10, 0.72], [-0.6, 6.75, -11, 0.5], [4.4, 5.9, -9.5, 0.55]], puffs = [[0, 0, 1], [0.95, 0.12, 0.8], [-0.95, 0.02, 0.72], [0.35, 0.42, 0.75]];
  const cloudM = add(new THREE.InstancedMesh(blk, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.93, toneMapped: false }), CL.length * 4)); cloudM.frustumCulled = false;
  const smokeM = add(new THREE.InstancedMesh(blk, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false }), 8)); smokeM.frustumCulled = false; owned.push(blk);
  const pk = kit(); pk.add(blob(0.062, 0.055, 0.09, 12, 8), '#9aa6bd', { p: [0, 0.095, 0] }); pk.add(blob(0.05, 0.03, 0.06, 10, 6), '#c3cbdb', { p: [0, 0.075, 0.03] }); pk.add(roundedBox(0.055, 0.016, 0.11, 0.007, 6, 4), '#69758f', { p: [0, 0.105, -0.105], r: [0.2, 0, 0] }); for (const s of [-1, 1]) { pk.add(blob(0.02, 0.038, 0.072, 8, 6), '#7e8aa4', { p: [s * 0.052, 0.1, -0.012] }); pk.add(cyl(0.006, 0.006, 0.05, 5), '#ef8a6a', { p: [s * 0.024, 0.025, 0.01] }); pk.add(blob(0.015, 0.005, 0.022, 6, 4), '#ef8a6a', { p: [s * 0.024, 0.004, 0.02] }); }
  const pe = kit(); pe.add(blob(0.033, 0.05, 0.033, 10, 7), '#6fa08f', { p: [0, 0.025, 0.012], r: [0.25, 0, 0] }); pe.add(blob(0.037, 0.036, 0.037, 11, 8), '#8a97b2', { p: [0, 0.078, 0.026] }); pe.add(new THREE.ConeGeometry(0.011, 0.036, 6).rotateX(PI / 2), '#f0a060', { p: [0, 0.072, 0.074] }); for (const s of [-1, 1]) pe.add(blob(0.0085, 0.0095, 0.006, 6, 5), '#2c1d18', { p: [s * 0.029, 0.086, 0.044] });
  const birds = [[1.15, 1.7, 1.2], [1.95, 1.85, -1.0], [1.5, 2.15, -0.6], [-0.95, 4.92, 0.5], [0.95, 4.8, -0.9]].map(([x, z, a], i) => ({ x, z, hx: x, hz: z, a, mode: 0, t: i * 0.7, s: 1.05, fly: 0, peck: 0 }));
  const bBody = add(pk.mesh(vcMat(), { cast: false, receive: false })), bHead = add(pe.mesh(vcMat(), { cast: false, receive: false })); const inst = m => { const im = new THREE.InstancedMesh(m.geometry, m.material, birds.length); im.frustumCulled = false; scene.remove(m); return add(im); };
  const birdB = inst(bBody), birdH = inst(bHead); birdB.castShadow = true;
  const wg = new THREE.CircleGeometry(0.045, 10); wg.scale(1, 1.2, 1); wg.translate(0.042, 0, 0); const flyM = add(new THREE.InstancedMesh(wg, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 6)); flyM.frustumCulled = false; for (let i = 0; i < 6; i++) flyM.setColorAt(i, _c.set(['#ffd25e', '#c7a8f2', '#ff9f8a'][i >> 1]));

  // ---- your dog
  let d3 = null, happy = false, hopT = 0, look = { at: 0, i: 0 }; const spot = { x: 0.13, z: 4.28 }, dopt = { now: clock(), idle: true, gear: true, lod: 1 }, lookV = new THREE.Vector3();
  function setDog(d) {
    if (d3) { d3.root.removeFromParent(); d3.dispose(); d3 = null; } if (!d) return;
    d3 = createDog3D(d, { ...dopt, now: clock() }); scene.add(d3.root); const tall = d3.restAnchor('head', _v).y;
    // little ones sit a bit nearer to you (and tiny puppies are drawn larger, or they would be lost on the cobbles)
    const u = clamp((tall - 0.35) / 0.55, 0, 1); d3.root.scale.setScalar(clamp(0.56 / tall, 1, 2)); spot.z = 4.78 - u * 0.28; spot.x = 0.13; d3.root.position.set(spot.x, 0, spot.z); d3.root.rotation.y = 0.12; d3.setAction('sit'); d3.setExpression('happy'); d3.setWag(0.55); d3.lookAt(eye());
  }
  // just below the lens: a chin tipped right up reads as a frown
  const eye = () => { const c = camera.position, p = d3.root.position; return lookV.set(c.x, Math.max(0.3, c.y - Math.hypot(c.x - p.x, c.z - p.z) * 0.52), c.z); };
  setDog(dog);

  // ---- light for the time of day
  let part = null, checkT = 0, L = LIGHT.morning; const partOf = t => (t == null ? dayPart(new Date(clock()).getHours()) : typeof t === 'number' ? dayPart(t) : LIGHT[t] ? t : 'afternoon');
  function setTime(t) {
    time = t; const p = partOf(t); if (p === part) return; part = p; L = LIGHT[p];
    if (scene.background) scene.background.dispose(); scene.background = skyTex(L, p); hemi.color.set(L.hemi[0]); hemi.groundColor.set(L.hemi[1]); hemi.intensity = L.hemi[2]; sun.color.set(L.sun[0]); sun.intensity = L.sun[1]; sun.position.set(...L.sun[2]).add(sun.target.position);
    lampL.intensity = L.lamp * 7; for (const q of Object.values(T)) if (q.setGlow) q.setGlow(L.glow); signs.emissiveIntensity = 0.1 + L.lamp * 0.24; halo.visible = L.lamp > 0; halo.material.opacity = L.lamp * 0.8; glowM.material.color.setScalar(0.86 + L.lamp * 0.4); cloudM.material.color.set(L.cloud); smokeM.material.color.set(p === 'night' ? '#9aa0c8' : '#ffffff'); farMat.color.setScalar(L.far * 0.62 + 0.3);
  }

  // ---- camera: shop row fills the width, its foot and the front of the plaza sit on chosen screen rows
  let fitKey = ''; const D = 9.2, PITCH = 0.17, FRONT = 4.95;
  function fit() {
    const key = W + 'x' + H; if (key === fitKey) return; fitKey = key;
    const avail = H - TOP - NAV_H, kpx = Math.min(W / 4.74, avail * 0.53 / 3.85), rowBase = TOP + 3.85 * kpx + clamp(avail * 0.13, 34, 128), rowFront = H - NAV_H - 6;
    // on short screens the cart and the board come forward, so they hide less of the shops
    const near = clamp((1130 - H) / 200, 0, 1) * 0.42; T.sell.g.position.z = 3.85 + near; T.deal.g.position.z = 3.75 + near * 0.8;
    camera.aspect = W / H; const place = h => {
      camera.position.set(0, h, D); camera.rotation.set(-PITCH, 0, 0); camera.clearViewOffset(); let f = kpx * D;
      for (let i = 0; i < 3; i++) { camera.fov = 2 * Math.atan(H / 2 / f) * 180 / PI; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); f *= kpx * SW / ((_v.set(SW / 2, 2, 0).project(camera).x - _w.set(-SW / 2, 2, 0).project(camera).x) * W / 2); }
      camera.fov = 2 * Math.atan(H / 2 / f) * 180 / PI; camera.updateProjectionMatrix(); const row = z => (1 - _v.set(0, 0, z).project(camera).y) / 2 * H, b = row(0); return [b, row(FRONT) - b];
    };
    let a = 1.2, b = 8; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (place(m)[1] < rowFront - rowBase) a = m; else b = m; }
    const base = place((a + b) / 2)[0]; camera.setViewOffset(W, H, 0, base - rowBase, W, H); camera.updateMatrixWorld(); if (d3) d3.lookAt(eye());
  }
  const screen = v => { _w.copy(v).project(camera); return { x: (_w.x + 1) / 2 * W, y: (1 - _w.y) / 2 * H }; }, local = (t, p) => { t.g.updateMatrixWorld(); return screen(_v.set(...p).applyMatrix4(t.g.matrixWorld)); };
  const wide = (x0, y0, x1, y1, m = 96) => { const px = Math.max(0, m - (x1 - x0)) / 2, py = Math.max(0, m - (y1 - y0)) / 2; return { x: x0 - px, y: y0 - py, w: x1 - x0 + px * 2, h: y1 - y0 + py * 2 }; };
  function boxOf(name) {
    if (name === 'dog') { if (!d3) return null; const p = d3.root.position, h = d3.restAnchor('head', _v).y * 1.25 * d3.root.scale.y, a = screen(_v.set(p.x, h, p.z)), b = screen(_v.set(p.x, 0, p.z + 0.1)), w = (b.y - a.y) * 0.4; return wide(b.x - w, a.y, b.x + w, b.y); }
    const t = T[name]; if (!t) return null; const a = local(t, t.span[0]), b = local(t, t.span[1]); return wide(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y));
  }

  // ---- shopkeepers look out and wave now and then
  const cue = { pantry: 1.2, boutique: 4, home: 6.6, sell: 2.6 }, forced = {}; let pressed = null, t = 0;
  function keep(dt) {
    for (const [key, kp] of Object.entries(keepers)) {
      cue[key] -= dt; if (forced[key] > 0) forced[key] -= dt; const on = forced[key] > 0 || (cue[key] < 0 && cue[key] > -1.7); if (cue[key] < -1.7) cue[key] = 6 + Math.random() * 6;
      kp.setMood(pressed === key ? 'happy' : happy && key === 'sell' ? 'happy' : on ? 'wave' : 'idle'); kp.update(dt);
    }
  }
  function fly(dt) {
    birds.forEach((b, i) => {
      b.t -= dt; b.peck = Math.max(0, b.peck - dt); const d = Math.hypot(b.tx - b.x, b.tz - b.z);
      if (happy && !b.fly && Math.hypot(b.x - spot.x, b.z - spot.z) < 2.4) b.fly = 0.001;
      if (b.fly) { b.fly += dt; if (b.fly > 1.5) b.fly = 0; }
      if (b.mode === 1) { if (d < 0.03 || b.t < 0) { b.mode = 0; b.t = 1 + Math.random() * 2; } else { const a = Math.atan2(b.tx - b.x, b.tz - b.z), e = Math.atan2(Math.sin(a - b.a), Math.cos(a - b.a)); b.a += clamp(e, -5 * dt, 5 * dt); b.x += Math.sin(b.a) * 0.2 * dt; b.z += Math.cos(b.a) * 0.2 * dt; } }
      else if (b.t < 0) { if (Math.random() < 0.5) { b.peck = 0.9; b.t = 1.1; } else { b.mode = 1; b.t = 2.2; const a = Math.random() * PI * 2; b.tx = b.hx + Math.cos(a) * 0.22; b.tz = b.hz + Math.sin(a) * 0.16; } }
      const y = b.fly ? Math.sin(clamp(b.fly / 1.5, 0, 1) * PI) * 0.45 : b.mode ? Math.abs(Math.sin(t * 14 + i)) * 0.008 : 0, dip = b.peck > 0 ? Math.max(0, Math.sin(b.peck * 14)) : 0;
      _o.position.set(b.x, y, b.z); _o.rotation.set(dip * 0.35, b.a, b.fly ? Math.sin(t * 34) * 0.32 : 0); _o.scale.setScalar(b.s); _o.updateMatrix(); birdB.setMatrixAt(i, _o.matrix);
      _v.set(0, 0.12, 0.055 + (b.mode ? Math.sin(t * 14 + i) * 0.014 : 0)).applyMatrix4(_o.matrix); _o.position.copy(_v); _o.rotation.set(dip * 1.5 + 0.02, b.a + (b.mode || dip ? 0 : Math.sin(t * 0.9 + i * 2) * 0.5), 0, 'YXZ'); _o.updateMatrix(); birdH.setMatrixAt(i, _o.matrix); _o.rotation.order = 'XYZ';
    });
    birdB.instanceMatrix.needsUpdate = birdH.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 6; i++) { const j = i >> 1, s = i % 2 ? -1 : 1, tt = t * 0.5 + j * 2.4; _o.position.set(Math.sin(tt) * 1.5 + Math.sin(tt * 2.7) * 0.2, 1.0 + Math.sin(tt * 1.9) * 0.28 + j * 0.14, 2.4 + Math.cos(tt * 0.8) * 0.5); _o.rotation.set(-0.7, Math.cos(tt) * 0.8 + (s < 0 ? PI : 0) + s * Math.sin(t * 15 + j) * 1.0, 0, 'YXZ'); _o.scale.setScalar(part === 'night' ? 0.0001 : 1); _o.updateMatrix(); flyM.setMatrixAt(i, _o.matrix); } _o.rotation.order = 'XYZ'; flyM.instanceMatrix.needsUpdate = true;
  }
  function air() {
    flags.forEach((f, i) => { _o.position.copy(f.p); _o.rotation.set(Math.sin(t * 2.6 + i * 0.7) * 0.22 + 0.06, 0, Math.sin(t * 1.9 + i) * 0.07); _o.scale.setScalar(f.s); _o.updateMatrix(); flagM.setMatrixAt(i, _o.matrix); }); flagM.instanceMatrix.needsUpdate = true; _o.rotation.set(0, 0, 0);
    CL.forEach(([x, y, z, s], i) => puffs.forEach(([a, b, r], j) => { const X = ((x + t * (0.05 + i * 0.012) + 7) % 14) - 7; _o.position.set(X + a * s, y + b * s, z); _o.scale.set(r * s, r * s * 0.62, r * s * 0.4); _o.updateMatrix(); cloudM.setMatrixAt(i * 4 + j, _o.matrix); })); cloudM.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 8; i++) { const h = i > 3, p = (t * 0.28 + i / 4) % 1, r = 0.05 + p * 0.1; _o.position.set((h ? 1.56 + 0.46 : -1.56 - 0.42) + Math.sin(p * 5 + i) * 0.05 + p * 0.12, (h ? 4.2 : 3.92) + p * 0.62, -0.32); _o.scale.setScalar(r * Math.min(1, p * 6) * Math.min(1, (1 - p) * 3)); _o.updateMatrix(); smokeM.setMatrixAt(i, _o.matrix); } smokeM.instanceMatrix.needsUpdate = true;
  }
  function pup(dt) {
    if (!d3) return; const r = d3.root;
    if (happy) { hopT += dt; const u = Math.abs(Math.sin(hopT * 6.4)); r.position.y = u * (0.06 + d3.height * 0.22); r.rotation.y = 0.12 + Math.sin(hopT * 3.2) * 0.22; d3.lookAt(eye()); }
    else {
      hopT = 0; r.position.y = ease(r.position.y, 0, dt, 16); r.rotation.y = ease(r.rotation.y, 0.12, dt, 6);
      // mostly at you, sometimes at the shops' goings-on: a pigeon, a butterfly, the cart, the board
      look.at -= dt; if (look.at < 0) { look.i = look.i ? 0 : 1 + Math.floor(Math.random() * 3); look.at = look.i ? 1.3 + Math.random() : 2.6 + Math.random() * 2.4; }
      if (look.i === 0) d3.lookAt(eye()); else { const h = d3.anchor('head', _w), sd = [0, -1, 1, -1][look.i]; d3.lookAt(lookV.set(h.x + sd * (look.i === 3 ? 0.7 : 1.4), h.y + [0, 0.25, 0.1, -0.3][look.i], h.z + 1.2)); }
    }
    d3.update(dt, clock());
  }

  const view = {
    scene, camera, keepers, get part() { return part; }, get d3() { return d3; },
    update(dt) {
      t += dt; fit(); checkT += dt; if (checkT > 20) { checkT = 0; if (time == null) setTime(null); }
      for (const [key, q] of Object.entries(T)) { const goal = pressed === key ? 1 : 0; q.vel += ((goal - q.sq) * 420 - q.vel * 20) * Math.min(dt, 0.033); q.sq += q.vel * Math.min(dt, 0.033); q.g.scale.set(1 + q.sq * 0.028, 1 - q.sq * 0.04, 1 + q.sq * 0.028); }
      keep(dt); pup(dt); fly(dt); air(); crown.rotation.z = Math.sin(t * 0.9) * 0.035; crown.rotation.x = Math.sin(t * 0.7 + 1) * 0.02;
      if (L.lamp) lampL.intensity = L.lamp * (7 + Math.sin(t * 7) * 0.12);
    },
    hit(p) { fit(); for (const n of ['dog', 'sell', 'deal', ...KEYS]) { const b = boxOf(n); if (b && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return n; } return null; },
    box(name) { fit(); return boxOf(name); },
    at(name) {
      fit(); if (name === 'dog') { if (!d3) return { x: W / 2, y: H - NAV_H - 120 }; const h = d3.anchor('head', _v); h.y += d3.height * d3.root.scale.y * 0.3; return screen(h); }
      if (name === 'board') { const c = T.deal.corners.map(p => local(T.deal, p)), x = Math.max(c[0].x, c[2].x), y = Math.max(c[2].y, c[3].y); return { x, y, w: Math.min(c[1].x, c[3].x) - x, h: Math.min(c[0].y, c[1].y) - y }; }
      if (name === 'rare') return local(T.sell, T.sell.rare); if (name.startsWith('door-')) { const q = T[name.slice(5)]; return q ? local(q, q.door) : null; } return T[name] ? local(T[name], T[name].sign) : null;
    },
    press(target) { if (pressed !== target) pressed = target || null; },
    setDogHappy(on) { if (on === happy) return; happy = on; if (d3) { d3.setAction(on ? 'stand' : 'sit'); d3.setExpression(on ? 'excited' : 'happy'); d3.setWag(on ? 1 : 0.55); } },
    setDogDog(d) { const h = happy; happy = false; setDog(d); if (h) view.setDogHappy(true); }, setTime,
    wave(who, sec = 1.6) { forced[who] = sec; },
    dispose() {
      if (gfx.view === view) gfx.use(null); for (const kp of Object.values(keepers)) kp.dispose(); if (d3) { d3.root.removeFromParent(); d3.dispose(); d3 = null; }
      for (const m of [cloudM, smokeM, birdB, birdH, flyM, flagM]) m.dispose(); disposeTree(scene); if (scene.background) scene.background.dispose(); signs.dispose(); signT.dispose(); for (const o of owned) o.dispose(); sun.dispose(); hemi.dispose(); lampL.dispose(); scene.clear();
    },
  };
  setTime(time); fit(); return view;
}
