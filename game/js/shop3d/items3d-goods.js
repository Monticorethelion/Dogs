// Pantry goods in 3D: food, treats, water, grooming and toys (rare ones too). Keyed by ITEMS[id].art.
// Each builder gets (p: Parts, it: catalog entry, id) and works in units of about 1.
import { THREE, INK, shade, soft, extr, puff, grid, tube, ring, flat, disc, bend, turned, star, paw, bone, blob, cyl, canvasTex } from './items3d-kit.js';
import { lathe, roundedBox } from '../room3d/kit.js';
import { TAU } from '../maths.js';

const oval = (rx, ry, d = 0.03, seg = 28) => { const s = new THREE.Shape(); s.absellipse(0, 0, rx, ry, 0, TAU); return extr(s, d, { bevel: 0.012, seg }); };
const kibble = (k, x, y, z, r = 0, s = 1) => k.add(blob(0.058 * s, 0.046 * s, 0.03 * s, 8, 6), '#b8743d', { p: [x, y, z], r: [0, 0, r] });
const seed = (i, k = 1) => { const v = Math.sin(i * 78.233 + k * 12.9898) * 43758.5453; return v - Math.floor(v); };

export const GOODS = {
  // ---------------------------------------------------------------- food
  bag(p, it, id) {
    const c = it.c1, dk = shade(c, -0.15);
    const g = puff(0.66, 0.8, 0.36, 0.22, 0.5, 28, 18), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const v = (P.getY(i) + 0.4) / 0.8; P.setX(i, P.getX(i) * (1.06 - v * 0.1)); P.setZ(i, P.getZ(i) * (1.12 - v * v * 0.62)); }
    p.m.add(soft(g, -1), c, { p: [0, 0.4, 0] });
    p.m.add(roundedBox(0.61, 0.17, 0.12, 0.045), dk, { p: [0, 0.83, 0] });
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) p.m.add(blob(0.013, 0.066, 0.012, 6, 5), shade(c, -0.36), { p: [-0.23 + i * 0.066, 0.83, s * 0.057] });
    // front panel leans with the bag
    const f = p.at({ p: [0, 0.4, 0.186], r: [-0.1, 0, 0] });
    f.m.add(oval(0.235, 0.225), it.c2);
    if (id === 'puppy_food') paw(f.m, '#ef8a6a', 0.26, 0, 0, 0.03);
    else if (id === 'veggie_bake') {
      f.m.add(tube([[0, 0.1, 0.03], [0, 0, 0.035], [0, -0.17, 0.03]], (t) => 0.072 * (1 - t) ** 0.6 + 0.004, 12, 10), '#f08a3c'); f.m.add(blob(0.072, 0.035, 0.05, 10, 6), '#f08a3c', { p: [0, 0.095, 0.03] });
      for (const [x, a] of [[-0.05, 0.5], [0, 0], [0.05, -0.5]]) f.m.add(blob(0.026, 0.06, 0.022, 8, 6), '#5fae5a', { p: [x, 0.15, 0.035], r: [0, 0, a] });
    } else {
      [[-0.09, 0.07], [0.07, 0.1], [0, -0.03], [0.12, -0.05], [-0.12, -0.08], [0.03, -0.14]].forEach(([x, y], i) => kibble(f.m, x, y, 0.03, i));
      [[0.36, 0.03, 0.2], [0.3, 0.03, 0.29], [-0.33, 0.03, 0.26]].forEach(([x, y, z], i) => p.m.add(blob(0.058, 0.032, 0.05, 8, 6), '#b8743d', { p: [x, y, z], r: [0, i, 0] }));
    }
  },
  can(p, it, id) {
    const R = 0.37;
    p.s.add(lathe([[0, 0.01], [R - 0.03, 0], [R + 0.012, 0.02], [R + 0.012, 0.045], [R - 0.012, 0.06], [R - 0.012, 0.09], [R + 0.004, 0.11], [R + 0.004, 0.68], [R - 0.012, 0.7], [R - 0.012, 0.73], [R + 0.012, 0.75], [R + 0.012, 0.78], [R - 0.02, 0.79], [R - 0.045, 0.765], [0, 0.765]], 36), '#d3dade');
    p.m.add(cyl(R + 0.012, R + 0.012, 0.53, 40, true), it.c1, { p: [0, 0.395, 0] });
    for (const y of [0.15, 0.64]) p.m.add(flat(ring(R + 0.008, 0.016, 40, 6)), it.c2, { p: [0, y, 0] });
    p.s.add(flat(ring(0.22, 0.012, 28, 5)), '#aeb7bd', { p: [0, 0.768, 0] });
    p.s.add(flat(ring(0.065, 0.02, 16, 6)), '#b4bdc3', { p: [0.03, 0.79, 0.06] }); p.s.add(blob(0.05, 0.016, 0.1, 10, 6), '#b4bdc3', { p: [0.03, 0.785, -0.04] });
    // the label picture wraps the can
    const on = { add: (g, c, o = {}) => { g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...(o.p || [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.r || [0, 0, 0]))), new THREE.Vector3(1, 1, 1))); p.m.add(bend(g, R + 0.012), c, { p: [0, 0.395, 0] }); } };
    on.add(oval(0.235, 0.18, 0.02), it.c2);
    if (id === 'premium_food') {
      on.add(blob(0.125, 0.07, 0.03, 16, 10), '#f07f5e', { p: [-0.025, 0, 0.02] });
      on.add(extr([[0.07, 0], [0.18, 0.08], [0.155, 0], [0.18, -0.08]], 0.02, { bevel: 0.014 }), '#f07f5e', { p: [0, 0, 0.025] });
      on.add(blob(0.015, 0.015, 0.012, 6, 5), INK, { p: [-0.095, 0.018, 0.046] }); on.add(blob(0.012, 0.04, 0.01, 6, 5), '#ffd0bd', { p: [-0.055, 0, 0.048], r: [0, 0, 0.2] });
    } else if (id === 'feast_tin') { // a roast drumstick bird with its bone ends
      on.add(blob(0.135, 0.088, 0.045, 16, 10), '#b8743d', { p: [0, -0.01, 0.02] }); on.add(blob(0.05, 0.022, 0.014, 8, 6), '#dca36a', { p: [-0.03, 0.03, 0.058], r: [0, 0, 0.3] });
      for (const s of [-1, 1]) { on.add(blob(0.06, 0.042, 0.035, 10, 6), '#a5652f', { p: [s * 0.1, 0.035, 0.03], r: [0, 0, s * 0.6] }); on.add(blob(0.024, 0.024, 0.02, 8, 6), '#ffffff', { p: [s * 0.155, 0.085, 0.03] }); on.add(blob(0.024, 0.024, 0.02, 8, 6), '#ffffff', { p: [s * 0.178, 0.06, 0.03] }); }
      on.add(blob(0.17, 0.022, 0.02, 12, 6), '#fff6ea', { p: [0, -0.1, 0.02] });
    } else { // chicken stew: peas and a drumstick
      on.add(blob(0.09, 0.065, 0.035, 12, 8), '#c98142', { p: [-0.05, 0.03, 0.02], r: [0, 0, -0.5] }); on.add(blob(0.05, 0.018, 0.02, 8, 6), '#fffaf0', { p: [-0.14, 0.095, 0.02], r: [0, 0, -0.6] }); on.add(blob(0.026, 0.026, 0.02, 8, 6), '#fffaf0', { p: [-0.17, 0.108, 0.02] });
      for (const [x, y] of [[0.06, 0.07], [0.13, 0.02], [0.05, -0.02], [0.12, -0.07], [0.01, -0.1], [-0.08, -0.09]]) on.add(blob(0.034, 0.034, 0.028, 8, 6), '#6cbf5a', { p: [x, y, 0.02] });
    }
  },
  // ---------------------------------------------------------------- treats
  biscuit(p, it) {
    [[0, 0.1, 0.02, 0.32, 0.06], [0.03, 0.29, -0.01, -0.3, -0.05], [-0.02, 0.48, 0.02, 0.15, 0.04]].forEach(([x, y, z, ry, rz], i) => {
      const b = p.at({ p: [x, y, z], r: [0, ry, rz] }), f = b.at({ r: [-Math.PI / 2, 0, 0] }), c = shade(it.c1, i * 0.1);
      bone(null, c, 0.74, 0.21, { at: f, d: 0.19 });
      for (let k = -1; k <= 1; k++) { f.m.add(blob(0.022, 0.022, 0.01, 8, 5), shade(c, -0.32), { p: [k * 0.17, 0, 0.093] }); b.m.add(blob(0.02, 0.02, 0.01, 8, 5), shade(c, -0.32), { p: [k * 0.17, 0, 0.105] }); }
    });
  },
  chew(p, it) {
    // three twisted sticks tied with a butter-yellow band
    for (let i = 0; i < 3; i++) {
      const a = 0.16 - i * 0.16, x = -0.19 + i * 0.19, z = i === 1 ? 0.07 : -0.03, q = p.at({ p: [x, 0.5, z], r: [0, 0, a] }), n = 40;
      q.m.add(soft(grid(16, n, (u, v) => { const t = -u * TAU + v * 7, w = v < 0.04 ? v / 0.04 : v > 0.96 ? (1 - v) / 0.04 : 1, r = 0.092 * (1 + 0.24 * Math.cos((-u * TAU) * 4)) * Math.sqrt(Math.max(0, w)); return [Math.sin(t) * -r, (v - 0.5) * 0.96, Math.cos(t) * r]; }), 0.2), i === 1 ? shade(it.c1, 0.14) : it.c1);
    }
    p.m.add(ring(0.24, 0.05, 32, 8), '#ffd97a', { p: [0, 0.48, 0.02], r: [Math.PI / 2, 0, 0], s: [1.25, 0.62, 1.3] });
    paw(p.m, '#c98b2e', 0.1, 0, 0.485, 0.215, 0.2);
  },
  jar(p, it) {
    const cookie = (x, y, z, rx, rz, s) => { const q = p.at({ p: [x, y, z], r: [rx, x * 1.2, rz], order: 'YXZ' }); q.m.add(blob(0.155, 0.045, 0.155, 16, 6), s % 2 ? shade(it.c1, -0.08) : shade(it.c1, 0.08)); for (let i = 0; i < 7; i++) { const d = 1; const a = i * 2.4 + s, r = 0.02 + i * 0.017; q.m.add(blob(0.023, 0.016, 0.023, 5, 4), '#4e2a14', { p: [Math.cos(a) * r, d * (0.044 - r * r * 1.6), Math.sin(a) * r] }); } };
    // cookies pile up inside, a few standing against the glass
    [[-0.13, 0.17, 0.16, 1.25, 0.1, 1], [0.14, 0.16, 0.15, 1.3, -0.1, 2], [0, 0.06, 0.05, 0.1, 0, 3], [0.0, 0.31, 0.2, 1.2, 0, 4], [-0.17, 0.4, 0.09, 1.1, 0.3, 5], [0.17, 0.41, 0.08, 1.1, -0.3, 6], [0, 0.3, -0.12, 0.5, 0.1, 7], [0.02, 0.5, 0.05, 0.75, 0.05, 8]].forEach(a => cookie(...a));
    p.g.add(lathe([[0, 0], [0.27, 0], [0.33, 0.05], [0.345, 0.12], [0.345, 0.52], [0.32, 0.62], [0.26, 0.68], [0.25, 0.71]], 32), '#cfeaf7');
    p.s.add(flat(ring(0.318, 0.018, 32, 6)), '#d9eff8', { p: [0, 0.035, 0] });
    p.s.add(lathe([[0.27, 0.69], [0.3, 0.7], [0.305, 0.82], [0.27, 0.855], [0, 0.865]], 32), it.c2);
    for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; p.s.add(blob(0.016, 0.05, 0.014, 6, 4), shade(it.c2, 0.3), { p: [Math.sin(a) * 0.303, 0.76, Math.cos(a) * 0.303], r: [0, a, 0] }); }
    p.s.add(blob(0.022, 0.17, 0.008, 8, 8), '#ffffff', { p: [-0.2, 0.36, 0.287], r: [0, -0.62, 0] });
  },
  pouch(p, it) {
    const g = puff(0.7, 0.84, 0.3, 0.3, 0.6, 28, 18), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const v = (P.getY(i) + 0.42) / 0.84; P.setZ(i, P.getZ(i) * (1.15 - v * v * 0.85)); P.setX(i, P.getX(i) * (1 - 0.05 * v)); }
    p.s.add(soft(g, -1), it.c1, { p: [0, 0.42, 0] });
    p.s.add(roundedBox(0.63, 0.15, 0.06, 0.025), shade(it.c1, -0.1), { p: [0, 0.86, 0] });
    p.s.add(roundedBox(0.6, 0.03, 0.09, 0.013), shade(it.c1, 0.35), { p: [0, 0.79, 0] });
    const f = p.at({ p: [0, 0.38, 0.158], r: [-0.12, 0, 0] });
    f.m.add(extr([[-0.21, -0.23], [0.21, -0.23], [0.21, 0.23], [-0.21, 0.23]], 0.03, { bevel: 0.035 }), '#fff6ea');
    for (let i = 0; i < 3; i++) { const q = f.at({ p: [-0.11 + i * 0.11, 0, 0.055], r: [0, 0, 0.28 - i * 0.28] }); q.m.add(puff(0.092, 0.36, 0.05, 0.5, 0.6, 12, 10), i === 1 ? '#a9552f' : '#8f4326'); for (const y of [-0.09, 0, 0.09]) q.m.add(blob(0.028, 0.012, 0.008, 6, 4), '#c97a4d', { p: [0, y, 0.025], r: [0, 0, 0.4] }); }
    p.s.add(star(0.085, 0.03), it.c2, { p: [0.21, 0.71, 0.085], r: [-0.2, 0, -0.2] });
  },
  pupcake(p, it) {
    p.m.add(grid(96, 4, (u, v) => { const a = u * TAU, r = (0.255 + v * 0.09) * (1 + 0.035 * Math.sin(a * 24)); return [Math.sin(a) * r, v * 0.38, Math.cos(a) * r]; }, true), '#a9d6f0');
    p.m.add(cyl(0.25, 0.25, 0.01, 24), '#a9d6f0', { p: [0, 0.006, 0] });
    p.m.add(blob(0.35, 0.1, 0.35, 24, 8), '#c98b55', { p: [0, 0.385, 0] });
    // frosting: one soft rope that winds up to a peak
    const pts = []; for (let i = 0; i <= 44; i++) { const t = i / 44, a = t * 2.6 * TAU, r = 0.235 * (1 - t) ** 0.8; pts.push([Math.cos(a) * r, 0.46 + t * 0.32, Math.sin(a) * r]); }
    p.m.add(blob(0.24, 0.24, 0.24, 18, 10), it.c1, { p: [0, 0.5, 0] });
    p.m.add(tube(pts, (t) => 0.115 * (1 - t * 0.6) * (t > 0.96 ? 0.5 : 1), 64, 9), it.c1); p.m.add(blob(0.05, 0.075, 0.05, 10, 8), it.c1, { p: [0, 0.8, 0] });
    const cols = ['#ffd97a', '#8fc9ea', '#9cd6ae', '#ffffff', '#ef8a6a'];
    for (let i = 0; i < 24; i++) { const a = i * 2.4, y = 0.45 + seed(i) * 0.2, r = 0.345 - (y - 0.45) * 0.62; if (Math.abs(Math.sin(a / 2)) > 0.32) p.m.add(tube([[-0.024, 0, 0], [0, 0, 0], [0.024, 0, 0]], 0.012, 2, 5), cols[i % 5], { p: [Math.sin(a) * r, y, Math.cos(a) * r], r: [0.3, a, seed(i, 2) * 3], order: 'YXZ' }); }
    const f = p.at({ p: [0, 0.59, 0.3], r: [-0.45, 0, 0] }); f.m.add(disc(0.135, 0.04, 24), '#fff1de'); paw(f.m, '#8a5230', 0.17, 0, 0, 0.025, 0.12);
  },
  // ---------------------------------------------------------------- water
  bowl(p, it) {
    p.s.add(lathe([[0, 0.02], [0.36, 0], [0.45, 0.02], [0.47, 0.05], [0.41, 0.28], [0.425, 0.31], [0.4, 0.335], [0.365, 0.32], [0.355, 0.26], [0, 0.26]], 44), '#e05d5d');
    p.s.add(lathe([[0.362, 0.288], [0, 0.292]], 40), '#6cb7e6');
    p.s.add(flat(ring(0.2, 0.006, 32, 4)), '#d3eefb', { p: [0.05, 0.293, 0.03] }); p.s.add(blob(0.08, 0.004, 0.025, 10, 5), '#ffffff', { p: [-0.18, 0.294, -0.1], r: [0, 0.5, 0] });
    paw(p.at({ p: [0, 0.165, 0.443], r: [-0.25, 0, 0] }).m, '#ffffff', 0.17, 0, 0, 0, 0.12);
  },
  // ---------------------------------------------------------------- grooming
  brush(p, it) {
    const q = p.at({ p: [0, 0.5, 0], r: [-0.12, 0, -0.5] });
    q.m.add(puff(0.5, 0.56, 0.12, 0.6, 0.75, 28, 14), it.c1, { p: [0, 0.2, 0] });
    q.m.add(puff(0.4, 0.45, 0.07, 0.6, 0.8, 24, 10), '#fff0e0', { p: [0, 0.2, 0.05] });
    q.m.add(tube([[0, -0.05, 0], [0, -0.2, 0], [0, -0.4, 0], [0, -0.56, 0]], (t) => 0.05 + 0.022 * Math.sin(t * 3.1) + (t < 0.15 ? 0.015 : 0), 14, 12), shade(it.c1, -0.12)); q.m.add(blob(0.052, 0.05, 0.052, 12, 8), shade(it.c1, -0.12), { p: [0, -0.56, 0] });
    q.m.add(cyl(0.075, 0.075, 0.05, 16), '#ef8a6a', { p: [0, -0.1, 0] });
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const x = i * 0.055 + (j % 2 ? 0.027 : 0), y = j * 0.058; if ((x / 0.17) ** 2 + (y / 0.2) ** 2 > 1) continue; q.m.add(cyl(0.007, 0.007, 0.08, 5).rotateX(Math.PI / 2), '#b9b2ac', { p: [x, 0.2 + y, 0.11] }); q.m.add(blob(0.017, 0.017, 0.017, 6, 5), '#f6b84a', { p: [x, 0.2 + y, 0.15] }); }
  },
  comb(p, it) {
    const q = p.at({ p: [0, 0.4, 0], r: [-0.15, 0, 0.22] });
    q.s.add(puff(1, 0.2, 0.11, 0.5, 0.35, 32, 10), it.c1, { p: [0, 0.13, 0] });
    q.s.add(puff(0.84, 0.03, 0.02, 0.6, 0.5, 16, 6), shade(it.c1, 0.5), { p: [0, 0.17, 0.05] });
    for (let i = 0; i < 9; i++) q.s.add(tube([[0, 0.08, 0], [0, -0.1, 0], [0, -0.29, 0]], (t) => 0.034 * (t > 0.95 ? 0.45 : 1 - t * 0.35), 8, 8), it.c1, { p: [-0.42 + i * 0.105, 0, 0] });
  },
  bottle(p, it, id) {
    const dk = shade(it.c1, -0.25);
    p.s.add(lathe([[0, 0.01], [0.24, 0], [0.285, 0.03], [0.3, 0.09], [0.3, 0.5], [0.27, 0.6], [0.17, 0.665], [0.115, 0.69], [0.115, 0.72], [0, 0.72]], 36), it.c1, { s: [1, 1, 0.78] });
    p.s.add(cyl(0.1, 0.1, 0.1, 20), '#ffffff', { p: [0, 0.75, 0] });
    p.s.add(lathe([[0, 0.79], [0.13, 0.79], [0.14, 0.81], [0.14, 0.87], [0.12, 0.895], [0, 0.9]], 24), dk);
    p.s.add(roundedBox(0.1, 0.05, 0.2, 0.024), dk, { p: [0, 0.925, 0.05] });
    const f = p.at({ p: [0, 0.32, 0.234 - 0.012] });
    const warp = (g, z0 = 0) => { const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i); P.setZ(i, P.getZ(i) + z0 - 0.234 + 0.234 * Math.sqrt(Math.max(0, 1 - (x / 0.3) ** 2))); } return g; };
    f.m.add(warp(bandLabel(0.4, 0.36)), it.c2);
    if (id === 'bubble_bath') { // a lavender sprig
      f.m.add(tube([[0.01, -0.13, 0.03], [0, 0, 0.035], [0, 0.12, 0.03]], 0.009, 8, 5), '#7fae7a');
      for (const [x, y] of [[0, 0.135], [-0.03, 0.1], [0.03, 0.1], [-0.042, 0.055], [0.042, 0.055], [-0.036, 0.01], [0.036, 0.01], [0, 0.07], [0, 0.025]]) f.m.add(blob(0.027, 0.034, 0.02, 8, 6), y > 0.08 ? '#a98be0' : '#8f70cc', { p: [x, y, 0.035] });
      for (const s of [-1, 1]) f.m.add(blob(0.016, 0.05, 0.01, 6, 5), '#7fae7a', { p: [s * 0.045, -0.085, 0.03], r: [0, 0, -s * 0.7] });
    } else { // an oat ear
      f.m.add(tube([[0, -0.14, 0.03], [0, 0, 0.035], [0, 0.1, 0.03]], 0.009, 8, 5), '#c99b4e');
      f.m.add(blob(0.026, 0.045, 0.02, 8, 6), '#d3a14b', { p: [0, 0.12, 0.035] });
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) f.m.add(blob(0.024, 0.046, 0.02, 8, 6), '#d3a14b', { p: [s * 0.042, 0.075 - i * 0.062, 0.035], r: [0, 0, -s * 0.6] });
    }
    p.s.add(blob(0.018, 0.17, 0.008, 8, 8), '#ffffff', { p: [-0.235, 0.33, 0.145], r: [0, -0.85, 0] });
    if (id === 'bubble_bath') for (const [x, y, z, r] of [[0.33, 0.07, 0.12, 0.07], [0.42, 0.05, 0.02, 0.05], [-0.34, 0.06, 0.1, 0.06], [0.25, 0.045, 0.24, 0.045], [-0.24, 0.04, 0.23, 0.04]]) { p.s.add(blob(r, r, r, 14, 10), '#e9f3fd', { p: [x, y, z] }); p.s.add(blob(r * 0.25, r * 0.18, r * 0.1, 6, 4), '#ffffff', { p: [x - r * 0.35, y + r * 0.45, z + r * 0.8] }); }
  },
  towel(p, it) {
    // three folded towels: each a pillow with a rolled fold line in front and a white woven stripe
    [it.c1, '#f4a7b9', it.c1].forEach((c, i) => {
      const w = 0.98 - i * 0.05, y = 0.12 + i * 0.215, q = p.at({ p: [0, y, 0], r: [0, (i - 1) * 0.05, 0] });
      for (const s of [-1, 1]) q.m.add(puff(w, 0.125, 0.66, 0.45, 0.25, 28, 8), s < 0 ? shade(c, -0.05) : c, { p: [0, s * 0.052, 0] });
      q.m.add(tube([[-w / 2 + 0.05, 0, 0.27], [0, 0, 0.275], [w / 2 - 0.05, 0, 0.27]], 0.092, 6, 12), c); for (const s of [-1, 1]) q.m.add(blob(0.03, 0.09, 0.09, 8, 8), shade(c, -0.06), { p: [s * (w / 2 - 0.05), 0, 0.272] });
      q.m.add(tube([[-w / 2 + 0.07, -0.035, 0.358], [0, -0.035, 0.363], [w / 2 - 0.07, -0.035, 0.358]], 0.011, 4, 6), '#ffffff');
    });
    paw(p.at({ p: [0.24, 0.6, 0.363], r: [-0.25, 0, 0] }).m, '#ffffff', 0.12, 0, 0, 0, 0.12);
  },
  tin(p, it) {
    // the lid leans behind an open tin of balm
    p.s.add(lathe([[0, 0], [0.4, 0], [0.43, 0.03], [0.43, 0.2], [0.415, 0.23], [0.39, 0.215], [0.385, 0.17], [0, 0.17]], 44), it.c1);
    p.m.add(lathe([[0.385, 0.18], [0.3, 0.195], [0.12, 0.225], [0, 0.23]], 32), it.c2);
    p.m.add(tube([[-0.16, 0.225, 0.03], [-0.06, 0.24, 0.12], [0.1, 0.24, 0.1], [0.15, 0.225, -0.02]], (t) => 0.022 * Math.sin(t * 3.1) + 0.002, 12, 6), '#ffffff');
    paw(p.at({ p: [0, 0.115, 0.43] }).m, '#ffffff', 0.13, 0, 0, 0, 0.12);
    const l = p.at({ p: [0.1, 0.42, -0.36], r: [-0.3, 0, 0] });
    l.s.add(disc(0.42, 0.13, 44, 0.12), shade(it.c1, -0.08)); l.s.add(disc(0.31, 0.03, 36), it.c2, { p: [0, 0, 0.06] }); paw(l.m, '#5fae5a', 0.32, 0, 0, 0.075, 0.08);
  },
  spray(p, it) {
    p.s.add(turned([[0, 0], [0.18, 0], [0.25, 0.03], [0.33, 0.15], [0.345, 0.28], [0.3, 0.42], [0.18, 0.52], [0.09, 0.555]], 36), it.c1);
    p.s.add(cyl(0.085, 0.095, 0.1, 20), '#e6c27a', { p: [0, 0.58, 0] });
    p.s.add(lathe([[0, 0.62], [0.125, 0.62], [0.14, 0.64], [0.135, 0.74], [0.1, 0.77], [0, 0.775]], 24), '#fff1de');
    p.s.add(cyl(0.028, 0.034, 0.09, 12).rotateZ(-Math.PI / 2), '#e6c27a', { p: [0.165, 0.695, 0] });
    // squeezy bulb on a little hose
    p.m.add(tube([[-0.11, 0.7, 0], [-0.22, 0.74, 0.02], [-0.33, 0.69, 0.05], [-0.37, 0.58, 0.07]], 0.026, 14, 8), '#e6c27a'); p.m.add(blob(0.1, 0.135, 0.1, 16, 12), '#ef8a6a', { p: [-0.385, 0.46, 0.08], r: [0, 0, -0.1] }); p.m.add(cyl(0.04, 0.05, 0.05, 12), '#e6c27a', { p: [-0.373, 0.585, 0.075] });
    const f = p.at({ p: [0, 0.25, 0.335], r: [0.03, 0, 0] }); f.m.add(disc(0.14, 0.035, 28), '#fff6ea'); paw(f.m, '#ef8a6a', 0.17, 0, 0, 0.02, 0.12);
    for (const [x, y, r] of [[0.3, 0.7, 0.026], [0.37, 0.76, 0.03], [0.38, 0.65, 0.026], [0.46, 0.71, 0.034]]) p.s.add(blob(r, r, r, 8, 6), '#fbd0dc', { p: [x, y, 0] });
  },
  // ---------------------------------------------------------------- toys
  ball(p, it) {
    // the same wavy seam as the ball at home
    p.m.add(new THREE.SphereGeometry(0.5, 36, 24), it.c1);
    const at = (t) => { const a = t * TAU, la = Math.sin(a * 2) * 0.28 * Math.PI; return [Math.cos(la) * Math.cos(a) * 0.497, Math.sin(la) * 0.497, Math.cos(la) * Math.sin(a) * 0.497]; };
    const pts = []; for (let i = 0; i <= 60; i++) pts.push(at(i / 60));
    p.m.add(tube(pts, 0.026, 96, 6), '#fffdf0', { r: [1.3, 0.62, 0] });
  },
  disc(p, it, id) {
    const glow = id === 'glow_disc', c = it.c1, q = p.at({ p: [0, 0.42, 0], r: [1.02, 0, 0.12], order: 'ZXY' });
    q.s.add(lathe([[0, 0.075], [0.17, 0.072], [0.19, 0.06], [0.33, 0.055], [0.4, 0.04], [0.47, 0.0], [0.5, -0.05], [0.485, -0.085], [0.46, -0.07], [0.44, 0.0], [0, 0.03]], 52), c);
    q.s.add(flat(ring(0.478, 0.034, 52, 8)), glow ? it.c2 : '#fff6ea', { p: [0, -0.03, 0] });
    for (const r of [0.27, 0.36]) q.s.add(flat(ring(r, 0.01, 44, 5)), glow ? it.c2 : shade(c, -0.18), { p: [0, r < 0.3 ? 0.06 : 0.05, 0] });
    q.s.add(cyl(0.155, 0.165, 0.02, 32), glow ? '#5b49bd' : '#ffffff', { p: [0, 0.078, 0] });
    if (glow) q.s.add(star(0.13, 0.025).rotateX(-Math.PI / 2), it.c2, { p: [0, 0.1, 0] }); else paw(q.at({ p: [0, 0.09, 0], r: [-Math.PI / 2, 0, 0] }).s, c, 0.18, 0, 0, 0, 0.08);
  },
  rope(p, it) {
    // two twisted strands with big knots and frayed ends
    const q = p.at({ r: [0, 0, 0.6] }), S = 3.2;
    for (let s = 0; s < 3; s++) { const pts = []; for (let i = 0; i <= 30; i++) { const x = -0.34 + i / 30 * 0.68, a = i / 30 * TAU * S + s * TAU / 3; pts.push([x, Math.cos(a) * 0.045, Math.sin(a) * 0.045]); } q.m.add(tube(pts, 0.05, 54, 6), s ? (s === 1 ? it.c2 : shade(it.c1, 0.12)) : it.c1); }
    for (const s of [-1, 1]) {
      q.m.add(blob(0.125, 0.13, 0.125, 16, 12), it.c1, { p: [s * 0.36, 0, 0] });
      q.m.add(ring(0.105, 0.05, 20, 8), it.c2, { p: [s * 0.36, 0, 0], r: [0.5, s * 0.5 + 0.4, 0] });
      for (let i = 0; i < 9; i++) { const a = i * 2.4, r = i ? 0.022 + 0.055 * Math.sqrt(i / 9) : 0; q.m.add(tube([[0, 0, 0], [s * 0.09, Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9], [s * 0.18, Math.cos(a) * r * 1.6, Math.sin(a) * r * 1.6]], (t) => 0.024 * (1.15 - t * 0.6), 5, 5), i % 2 ? it.c1 : it.c2, { p: [s * 0.43, 0, 0] }); }
    }
  },
  duck(p, it) {
    const c = it.c1, q = p.at({ r: [0, -0.75, 0] });
    const g = blob(0.34, 0.26, 0.42, 26, 18), P = g.attributes.position;
    // body: flat-bottomed, with an upturned tail
    for (let i = 0; i < P.count; i++) { const z = P.getZ(i), y = P.getY(i), t = Math.max(0, -z - 0.12); P.setY(i, Math.max(-0.2, y + t * t * 2.6)); P.setX(i, P.getX(i) * (1 - t * 1.4)); }
    q.s.add(soft(g, 0), c, { p: [0, 0.2, 0] });
    q.s.add(blob(0.235, 0.225, 0.225, 22, 16), c, { p: [0, 0.6, 0.17] });
    q.s.add(blob(0.17, 0.1, 0.16, 14, 8), c, { p: [0, 0.42, 0.14] });
    q.s.add(blob(0.1, 0.035, 0.11, 14, 8), '#f28c3a', { p: [0, 0.575, 0.42], r: [-0.12, 0, 0] }); q.s.add(blob(0.08, 0.026, 0.08, 12, 6), '#dd7426', { p: [0, 0.54, 0.4], r: [0.12, 0, 0] });
    for (const s of [-1, 1]) {
      q.s.add(blob(0.034, 0.042, 0.02, 10, 8), INK, { p: [s * 0.105, 0.665, 0.352], r: [-0.25, s * 0.45, 0] }); q.s.add(blob(0.011, 0.012, 0.008, 6, 5), '#ffffff', { p: [s * 0.1, 0.68, 0.372] });
      q.s.add(blob(0.042, 0.028, 0.012, 8, 6), '#ffb27a', { p: [s * 0.16, 0.57, 0.327], r: [0, s * 0.7, 0] });
      q.s.add(blob(0.06, 0.13, 0.2, 14, 10), shade(c, -0.1), { p: [s * 0.32, 0.26, -0.03], r: [0.35, 0, -s * 0.25] });
    }
    q.s.add(blob(0.028, 0.07, 0.04, 8, 6), c, { p: [0, 0.83, 0.13], r: [-0.5, 0, 0] });
  },
  ring(p, it) {
    const q = p.at({ p: [0, 0.5, 0], r: [-0.18, 0, 0] });
    q.s.add(ring(0.355, 0.135, 44, 14), it.c1);
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12; for (const [r, z] of [[0.355, 0.122], [0.465, 0.07]]) q.s.add(blob(0.035, 0.035, 0.026, 8, 6), shade(it.c1, -0.18), { p: [Math.cos(a + (r > 0.4 ? 0.26 : 0)) * r, Math.sin(a + (r > 0.4 ? 0.26 : 0)) * r, z] }); }
  },
  plush(p, it) {
    const c = it.c1, w = '#fff8ee', dk = '#4a2f22';
    p.m.add(blob(0.23, 0.235, 0.2, 18, 12), c, { p: [0, 0.23, 0] }); p.m.add(blob(0.145, 0.165, 0.07, 12, 8), w, { p: [0, 0.21, 0.145] });
    for (const s of [-1, 1]) { p.m.add(blob(0.085, 0.075, 0.13, 10, 8), c, { p: [s * 0.16, 0.075, 0.16], r: [0, s * 0.35, 0] }); p.m.add(blob(0.066, 0.06, 0.035, 10, 6), w, { p: [s * 0.2, 0.08, 0.275], r: [0, s * 0.35, 0] }); p.m.add(blob(0.055, 0.12, 0.06, 10, 8), dk, { p: [s * 0.19, 0.28, 0.12], r: [-0.4, 0, s * 0.45] }); }
    // big soft head with white cheeks and a dark nose
    const h = p.at({ p: [0, 0.6, 0.05] });
    h.m.add(blob(0.29, 0.225, 0.225, 22, 14), c);
    for (const s of [-1, 1]) {
      h.m.add(blob(0.15, 0.1, 0.1, 14, 10), w, { p: [s * 0.12, -0.075, 0.135], r: [0, s * 0.4, s * 0.25] });
      const ear = p.at({ p: [s * 0.19, 0.8, 0.02], r: [0, 0, -s * 0.25] }); ear.m.add(coneSoft(0.115, 0.27, 0.6), c, { p: [0, 0, 0] }); ear.m.add(coneSoft(0.066, 0.17, 0.35), '#fbe0cc', { p: [0, 0.0, 0.05] }); ear.m.add(blob(0.034, 0.05, 0.03, 8, 6), dk, { p: [0, 0.225, 0] });
      h.m.add(blob(0.03, 0.038, 0.02, 10, 8), INK, { p: [s * 0.115, 0.035, 0.205], r: [0, s * 0.4, 0] }); h.m.add(blob(0.01, 0.011, 0.008, 6, 4), '#ffffff', { p: [s * 0.108, 0.05, 0.224] });
      h.m.add(blob(0.042, 0.025, 0.012, 8, 6), '#f29a80', { p: [s * 0.2, -0.045, 0.2], r: [0, s * 0.8, 0] });
    }
    h.m.add(blob(0.085, 0.06, 0.085, 14, 10), w, { p: [0, -0.06, 0.2] }); h.m.add(blob(0.04, 0.03, 0.026, 10, 8), INK, { p: [0, -0.03, 0.28] });
    // bushy tail curling round
    p.m.add(tube([[0.12, 0.1, -0.14], [0.32, 0.1, -0.1], [0.42, 0.24, -0.03], [0.4, 0.42, 0]], (t) => 0.06 + 0.075 * Math.sin(t * 2.6), 16, 12), c); p.m.add(blob(0.098, 0.12, 0.098, 14, 10), w, { p: [0.395, 0.45, 0], r: [0, 0, 0.1] });
  },
  puzzle(p, it) {
    // a three-tier rubber treat toy with a biscuit tucked in and one beside it
    p.s.add(turned([[0, 0.0], [0.2, 0], [0.31, 0.04], [0.37, 0.15], [0.34, 0.26], [0.27, 0.32], [0.265, 0.345], [0.3, 0.42], [0.29, 0.52], [0.22, 0.585], [0.21, 0.61], [0.225, 0.68], [0.2, 0.76], [0.13, 0.8], [0.095, 0.8], [0.085, 0.76], [0, 0.74]], 34, 2), it.c1);
    p.m.add(cyl(0.088, 0.088, 0.02, 20), '#23405c', { p: [0, 0.775, 0] });
    bone(null, '#d9a464', 0.2, 0.07, { at: p.at({ p: [0.0, 0.85, 0], r: [0, 0, 1.25] }), d: 0.07 });
    bone(null, '#d9a464', 0.32, 0.1, { at: p.at({ p: [0.2, 0.06, 0.4], r: [-1.35, 0, 0.3] }), d: 0.09 });
    p.s.add(blob(0.03, 0.08, 0.012, 8, 6), '#bfe0f8', { p: [-0.21, 0.19, 0.283], r: [0, -0.64, 0.1] }); p.s.add(blob(0.024, 0.055, 0.01, 8, 6), '#bfe0f8', { p: [-0.17, 0.48, 0.24], r: [-0.2, -0.62, 0.1] });
  },
  driftwood(p) {
    const c = '#cdb89a', q = p.at({ r: [0, 0, 0.3] });
    q.m.add(tube([[-0.5, 0.0, 0], [-0.3, 0.035, 0.02], [0, -0.02, 0.03], [0.25, 0.015, 0], [0.5, 0.07, -0.02]], (t) => 0.075 + 0.014 * Math.sin(t * 17) - t * 0.018, 36, 12), c);
    for (const [x, y, r] of [[-0.5, 0, 0.073], [0.5, 0.07, 0.05]]) q.m.add(blob(0.03, r, r, 10, 10), '#e4d4b8', { p: [x, y, x > 0 ? -0.02 : 0], r: [0, 0, 0.1] });
    q.m.add(tube([[0.1, 0, 0.02], [0.2, 0.13, 0.03], [0.33, 0.25, 0.02]], (t) => 0.055 - t * 0.02, 12, 10), c); q.m.add(blob(0.036, 0.03, 0.036, 8, 6), '#e4d4b8', { p: [0.335, 0.255, 0.02], r: [0, 0, -0.7] });
    // grain lines, a knot, seaweed and a barnacle
    for (const [x, y, w] of [[-0.3, 0.06, 0.22], [-0.12, -0.01, 0.2], [0.3, 0.02, 0.2], [-0.36, -0.005, 0.12]]) q.m.add(tube([[x - w / 2, y, 0.082], [x, y - 0.018, 0.097], [x + w / 2, y - 0.005, 0.082]], (t) => 0.008 * Math.sin(t * 3.1) + 0.001, 10, 5), '#97805f');
    q.m.add(ring(0.024, 0.01, 14, 5), '#8b7454', { p: [-0.02, 0.025, 0.102] });
    q.m.add(tube([[0.38, 0.1, 0.0], [0.4, 0.06, 0.075], [0.41, -0.05, 0.065], [0.37, -0.12, 0.05], [0.4, -0.19, 0.04]], (t) => 0.026 * (1.05 - t * 0.7), 18, 7), '#5fae5a'); q.m.add(tube([[0.41, 0, 0.07], [0.46, -0.05, 0.06], [0.47, -0.12, 0.05]], (t) => 0.02 * (1.05 - t * 0.7), 8, 6), '#79c26f');
    for (const [x, y] of [[-0.41, -0.035], [-0.36, -0.06]]) { q.m.add(coneSoft(0.035, 0.04, 1).rotateX(Math.PI / 2), '#f8f1e6', { p: [x, y, 0.06], r: [0.5, 0, 0] }); }
  },
  pineplush(p) {
    // felt cone with overlapping scales, a leaf sprout and a smiling face
    const prof = (v) => 0.36 * Math.sin(0.25 + v * 2.6) ** 0.75 * (1.08 - v * 0.16), H = 1.02;
    p.m.add(lathe(Array.from({ length: 13 }, (_, i) => [prof(i / 12) * (i === 0 || i === 12 ? 0 : 0.96), i / 12 * H]), 28), '#8a5a35');
    for (let r = 0; r < 8; r++) { const v = 0.93 - r * 0.115, R = prof(v), n = Math.max(5, Math.round(R * 31)); for (let i = 0; i < n; i++) { const a = (i + r % 2 / 2) / n * TAU, d = Math.abs(((a + Math.PI) % TAU) - Math.PI); if (d < 0.66 && v > 0.3 && v < 0.62) continue; p.m.add(blob(0.09, 0.09, 0.034, 6, 4), r % 2 ? '#9a673f' : '#bb8052', { p: [Math.sin(a) * R, v * H, Math.cos(a) * R], r: [0.75 - v * 1.25, a, 0], order: 'YXZ' }); } }
    p.m.add(blob(0.225, 0.185, 0.1, 20, 12), '#f6e2c8', { p: [0, 0.45, 0.33] });
    for (const s of [-1, 1]) { p.m.add(blob(0.031, 0.038, 0.018, 10, 8), INK, { p: [s * 0.085, 0.49, 0.418] }); p.m.add(blob(0.01, 0.011, 0.008, 6, 4), '#ffffff', { p: [s * 0.085 - 0.008, 0.505, 0.434] }); p.m.add(blob(0.04, 0.026, 0.012, 8, 6), '#f4a58d', { p: [s * 0.15, 0.425, 0.4], r: [0, s * 0.4, 0] }); }
    p.m.add(tube([[-0.05, 0.43, 0.426], [0, 0.393, 0.428], [0.05, 0.43, 0.426]], 0.011, 10, 6), INK);
    p.m.add(cyl(0.025, 0.03, 0.08, 8), '#5a9a4c', { p: [0, 1.03, 0] }); for (const s of [-1, 1]) p.m.add(blob(0.115, 0.03, 0.06, 12, 8), '#6cbf5a', { p: [s * 0.1, 1.08, 0], r: [0.3, 0, s * 0.42] });
  },
  galaxyball(p) {
    p.root.cloth(canvasTex(512, 256, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#7c6bd6'); g.addColorStop(0.45, '#4a4aa8'); g.addColorStop(1, '#262c66'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.lineCap = 'round';
      for (const [lw, col] of [[64, 'rgba(200,120,190,0.35)'], [34, 'rgba(250,165,195,0.85)'], [10, '#d4f6ff']]) { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); for (let x = -20; x <= w + 20; x += 8) c.lineTo(x, h / 2 + Math.sin(x / w * TAU * 2 + 0.4) * h * 0.1); c.stroke(); }
      for (let i = 0; i < 46; i++) { const x = seed(i) * w, y = h * (0.12 + 0.76 * seed(i, 3)), r = i % 4 ? 2.6 : 7, st = w / h / 2; c.fillStyle = i % 3 ? '#fff6c4' : '#ffffff'; c.beginPath(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 - Math.PI / 2, q = k % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * q * st, y + Math.sin(a) * q); } c.fill(); }
    }, { repeat: true }), 1, { own: true, rough: 0.18, front: true });
    p.c.add(new THREE.SphereGeometry(0.5, 36, 24), '#ffffff', { r: [0.15, 0.9, 0.12] });
    p.s.add(blob(0.09, 0.055, 0.02, 10, 6), '#ffffff', { p: [-0.18, 0.27, 0.377], r: [-0.55, -0.42, 0.5] });
  },
};
// A sheet with rounded corners that can wrap (enough columns to bend smoothly).
function bandLabel(w, h, d = 0.022) {
  const f = (v, e) => Math.sign(v) * Math.abs(v) ** e;
  return grid(20, 8, (u, v) => { const x = f(u * 2 - 1, 1), y = v * 2 - 1, c = Math.max(0, Math.abs(x) - 0.72) / 0.28; return [x * w / 2, y * h / 2 * (0.75 + 0.25 * Math.sqrt(Math.max(0, 1 - c * c))), d]; });
}
// A cone with a rounded tip, standing on y = 0; flat < 1 squashes its depth.
function coneSoft(r, h, k = 1) { return lathe([[r * 0.8, -0.02], [r, 0.02], [r * 0.82, h * 0.3], [r * 0.5, h * 0.65], [r * 0.24, h * 0.9], [r * 0.1, h * 0.98], [0, h]], 16).scale(1, 1, k); }
