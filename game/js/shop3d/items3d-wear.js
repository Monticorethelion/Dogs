// Boutique accessories in 3D: collars, bandanas, bows, sweaters and hats, with the same colours, patterns and charms
// as the worn ones in dog3d/accessories.js. Keyed by style (hats by their hat field).
import { THREE, shade, soft, extr, grid, tube, ring, flat, disc, star, paw, blob, cyl, clothTex } from './items3d-kit.js';
import { lathe } from '../room3d/kit.js';
import { FINDS, ammonite } from './items3d-finds.js';
import { TAU } from '../maths.js';

const GOLD = '#e8bf5c';
// A walk find hung from a gold ring; (x, y, z) is the ring.
function charm(p, it, x, y, z, s) {
  const q = p.at({ p: [x, y, z] });
  q.s.add(ring(s * 0.13, s * 0.045, 14, 6), GOLD); q.s.add(cyl(s * 0.04, s * 0.04, s * 0.1, 8), GOLD, { p: [0, -s * 0.15, 0] });
  FINDS[it.charm](q.at({ p: [0, -s * 0.62, s * 0.05], s }), true);
}

export const WEAR = {
  collar(p, it) {
    // a soft strap standing on its tag, tipped towards you so the whole loop shows
    const c = it.color, R = 0.42, t = p.at({ p: [0, 0.56, 0], r: [0.62, 0, 0] });
    t.m.add(lathe([[R - 0.028, -0.062], [R + 0.012, -0.075], [R + 0.032, -0.05], [R + 0.036, 0], [R + 0.032, 0.05], [R + 0.012, 0.075], [R - 0.028, 0.062], [R - 0.034, 0], [R - 0.028, -0.062]], 56), c);
    const on = (a, y, fn) => fn(t.at({ p: [Math.sin(a) * (R + 0.036), y, Math.cos(a) * (R + 0.036)], r: [0, a, 0] }));
    if (it.pattern === 'stars') for (let i = 0; i < 16; i++) { const a = (i + 0.5) / 16 * TAU; on(a, i % 2 ? 0.016 : -0.016, q => q.m.add(star(0.047, 0.008), it.color2)); }
    else if (it.pattern === 'dots') for (let i = 0; i < 26; i++) on((i + 0.5) / 26 * TAU, i % 2 ? 0.03 : -0.03, q => q.m.add(blob(0.019, 0.019, 0.008, 8, 5), it.color2));
    else for (let i = 0; i < 36; i++) for (const y of [-0.045, 0.045]) on((i + 0.5) / 36 * TAU, y, q => q.m.add(blob(0.016, 0.007, 0.006, 5, 3), shade(c, c === '#8a5230' ? 0.4 : -0.24)));
    // belt loop and buckle at the front, then the tag
    on(0, 0, q => { q.s.add(extr(frame(0.2, 0.2, 0.036), 0.02, { bevel: 0.014 }), it.color2 === '#ffffff' ? '#e9eef0' : it.color2 === '#f8d3dc' ? GOLD : it.color2, { p: [0, 0, 0.012] }); q.s.add(cyl(0.013, 0.013, 0.14, 8).rotateZ(Math.PI / 2), shade(GOLD, 0.2), { p: [0.02, 0, 0.03] }); });
    on(0.42, 0, q => q.m.add(tube([[-0.03, -0.09, -0.02], [-0.03, -0.085, 0.012], [-0.03, 0.085, 0.012], [-0.03, 0.09, -0.02]], 0.022, 10, 6), shade(c, -0.12)));
    const f = p.at({ p: [0, 0.56 - 0.31, 0.42] });
    f.s.add(ring(0.045, 0.014, 18, 6), GOLD, { p: [0, 0.0, 0.01] });
    if (it.charm) charm(p, it, 0, 0.21, 0.45, 0.36);
    else { const col = it.color2 === '#ffffff' ? '#f3f6f7' : it.color2; f.s.add(disc(0.13, 0.04, 32), col, { p: [0, -0.15, 0.02] }); f.s.add(ring(0.112, 0.013, 30, 5), shade(col, 0.35), { p: [0, -0.15, 0.04] }); paw(f.m, shade(col, -0.45), 0.13, 0, -0.15, 0.043, 0.09); }
  },
  bandana(p, it) {
    // a triangle of cloth with a rolled top edge and a knotted corner at each end
    p.cloth(clothTex(it.pattern, it.color, it.color2), 2.05);
    const W = 0.5, top = 0.62, y0 = (x) => top + 0.34 * x * x, tri = (x) => { const k = Math.min(1, Math.abs(x) / W); return 0.03 + (y0(x) - 0.03) * k ** 0.92; };
    const z = (x, v) => 0.12 * Math.cos(x * 2.6) - 0.05 + 0.022 * Math.sin(x * 17 + 0.6) * v + 0.035 * Math.sin(v * 3.1);
    for (const s of [1, -1]) p.c.add(grid(36, 10, (u, v) => { const x = (u - 0.5) * 2 * W, y = y0(x) + (tri(x) - y0(x)) * (1 - v), e = Math.min(1, (y - tri(x)) * 18, (y0(x) - tri(x)) * 12); return [x, y, z(x, 1 - v) + s * 0.014 * Math.sqrt(Math.max(0, e))]; }, false, s < 0), '#ffffff');
    const e = []; for (let i = 0; i <= 12; i++) { const x = (i / 12 - 0.5) * 2 * W; e.push([x, y0(x), z(x, 0)]); }
    p.c.add(tube(e, (t) => 0.034 + 0.012 * Math.sin(t * Math.PI), 32, 8), '#ffffff');
    for (const s of [-1, 1]) {
      const q = p.at({ p: [s * W, y0(W) - 0.005, z(W, 0)] });
      q.m.add(blob(0.052, 0.06, 0.052, 12, 8), shade(it.color, -0.06));
      for (const [a, l] of [[0.35, 0.2], [-0.5, 0.16]]) q.m.add(tube([[0, 0, 0], [0, l * 0.5, 0.01], [0, l, 0]], (t) => 0.018 + 0.03 * Math.sin(Math.min(1, t * 1.15) * 2.7), 8, 8), it.color, { r: [0, 0, -s * (a + 0.1)], s: [1, 1, 0.45] });
    }
    if (it.charm) charm(p, it, 0, 0.6, 0.15, 0.36);
  },
  bow(p, it) {
    const neck = it.slot === 'neck', pat = it.pattern !== 'solid', k = pat ? 'c' : 'm';
    if (pat) p.cloth(clothTex(it.pattern, it.color, it.color2), it.pattern === 'stripes' ? 2 : 2.3, { rough: 0.6 });
    const col = (d) => pat ? '#ffffff' : shade(it.color, d), y = neck ? 0.3 : 0.44, q = p.at({ p: [0, y, 0] });
    for (const s of [-1, 1]) {
      // each loop: narrow at the knot, full and round outside, with a soft pleat
      const lobe = grid(28, 18, (u, v) => {
        const a = u * TAU, t = v, x = 0.03 + 0.47 * t, e = Math.sin(Math.min(1, t / 0.96) ** 0.75 * Math.PI) ** 0.5, w = (0.05 + 0.21 * Math.min(1, t * 1.55) ** 1.1) * (t > 0.7 ? Math.sqrt(Math.max(0, 1 - ((t - 0.7) / 0.3) ** 2)) : 1) * (t < 0.02 ? 0.8 : 1);
        const pl = 1 - 0.3 * (1 - t) * Math.cos(a * 4) ** 2;
        return [s * x, Math.cos(a) * w * 1.08, -Math.sin(a) * s * w * 0.5 * pl * (0.6 + 0.4 * e)];
      }, true);
      q[k].add(lobe, col(0));
      for (const [y1, l] of [[0.03, 0.2], [-0.035, 0.17]]) q.m.add(tube([[s * 0.09, y1 * 0.6, 0.05], [s * (0.09 + l / 2), y1 * 1.3, 0.082], [s * (0.09 + l), y1 * 2, 0.093]], (t) => 0.011 * (1 - t) + 0.001, 8, 6), shade(it.color, -0.24));
      if (!neck) q[k].add(soft(extr([[-0.05, 0.02], [0.05, 0.02], [0.105, -0.36], [0.0, -0.3], [-0.105, -0.36]], 0.03, { bevel: 0.02 }), 0.3), col(-0.06), { p: [s * 0.05, -0.02, -0.03], r: [0.08, 0, s * 0.42] });
    }
    q.m.add(blob(0.095, 0.125, 0.105, 18, 12), neck || it.charm ? it.color2 : shade(it.color, -0.12), { p: [0, 0, 0.02] });
    for (const x of [-0.035, 0.03]) q.m.add(tube([[x, -0.1, 0.075], [x * 1.3, 0, 0.128], [x, 0.1, 0.075]], 0.008, 8, 5), shade(neck || it.charm ? it.color2 : it.color, -0.26));
    if (it.charm) charm(p, it, 0, 0.35, 0.16, 0.36);
  },
  sweater(p, it) {
    const c = it.color, pat = it.pattern, dk = shade(c, -0.15), plain = pat === 'solid', k = plain ? 'm' : 'c', col = plain ? c : '#ffffff';
    if (!plain) p.cloth(clothTex(pat === 'stars' ? 'snow' : pat, c, it.color2), pat === 'stripes' ? 1.75 : 1.7, { rough: 0.95 });
    p[k].add(lathe([[0.3, 0.08], [0.315, 0.12], [0.315, 0.35], [0.325, 0.55], [0.3, 0.68], [0.22, 0.77], [0.15, 0.81], [0.13, 0.82]], 30).scale(1, 1, 0.62), col);
    for (const s of [-1, 1]) {
      const pts = [[s * 0.2, 0.655, 0], [s * 0.32, 0.58, 0.01], [s * 0.41, 0.42, 0.03], [s * 0.44, 0.3, 0.05]];
      p[k].add(tube(pts, (t) => 0.125 - t * 0.03, 10, 14), col);
      p.m.add(tube([[s * 0.437, 0.315, 0.047], [s * 0.445, 0.27, 0.055], [s * 0.448, 0.23, 0.06]], (t) => 0.107 * (t > 0.95 ? 0.85 : 1), 4, 12), dk); p.m.add(blob(0.08, 0.02, 0.08, 12, 4), shade(c, -0.4), { p: [s * 0.448, 0.232, 0.06], r: [0, 0, s * 0.07] });
    }
    // ribbed hem and roll neck
    const rib = (R, n, y, h, sz, r) => { for (let i = 0; i < n; i++) { const a = i / n * TAU; p.m.add(blob(r, h, r * 0.8, 5, 4), i % 2 ? dk : shade(c, -0.08), { p: [Math.sin(a) * R, y, Math.cos(a) * R * sz], r: [0, a, 0] }); } };
    p.m.add(lathe([[0, 0.02], [0.28, 0.01], [0.305, 0.03], [0.31, 0.1], [0.29, 0.12]], 32).scale(1, 1, 0.62), dk); rib(0.308, 36, 0.062, 0.055, 0.63, 0.021);
    p.m.add(flat(ring(0.13, 0.05, 24, 8)), dk, { p: [0, 0.835, 0], s: [1.08, 1.15, 0.9] }); p.m.add(cyl(0.125, 0.125, 0.01, 20), shade(c, -0.45), { p: [0, 0.85, 0], s: [1, 1, 0.85] }); rib(0.178, 22, 0.838, 0.042, 0.84, 0.015);
    if (plain) for (const x of [-0.15, 0, 0.15]) for (let i = 0; i < 8; i++) for (const s of [-1, 1]) { // cable stitches
      const y = 0.17 + i * 0.073, X = x + s * 0.026, R = 0.32, z = 0.62 * Math.sqrt(R * R - X * X); p.m.add(blob(0.044, 0.022, 0.026, 5, 3), it.color2, { p: [X, y, z - (y > 0.6 ? (y - 0.6) * 0.25 : 0)], r: [0, X * 1.6, s * 0.65] });
    }
    if (it.charm) charm(p, it, 0, 0.72, 0.2, 0.32);
  },
  party(p, it) {
    p.cloth(clothTex('dots', it.color, it.color2), 2.2, { rough: 0.6 });
    p.c.add(lathe([[0.32, 0.05], [0.31, 0.08], [0.02, 0.83], [0.0, 0.85]], 40), '#ffffff');
    for (let i = 0; i < 22; i++) { const a = i / 22 * TAU; p.m.add(blob(0.052, 0.045, 0.052, 8, 6), i % 2 ? it.color2 : shade(it.color2, 0.3), { p: [Math.sin(a) * 0.32, 0.045, Math.cos(a) * 0.32] }); }
    const cols = ['#ef8a6a', '#ffd97a', '#9cd6ae', '#fff6ea'];
    for (let i = 0; i < 22; i++) { const b = Math.asin(1 - 2 * (i + 0.5) / 22), a = i * 2.4; p.m.add(blob(0.034, 0.075, 0.034, 6, 5), cols[i % 4], { p: [Math.cos(b) * Math.sin(a) * 0.06, 0.88 + Math.sin(b) * 0.06, Math.cos(b) * Math.cos(a) * 0.06], r: [Math.PI / 2 - b, a, 0], order: 'YXZ' }); }
  },
  beanie(p, it) {
    p.cloth(clothTex('stripes', it.color, it.color2), 1.75, { rough: 0.95 });
    p.c.add(lathe([[0.41, 0.12], [0.43, 0.22], [0.425, 0.33], [0.385, 0.46], [0.3, 0.57], [0.17, 0.645], [0, 0.67]], 36), '#ffffff');
    const dk = shade(it.color, -0.12); // ribbed cuff
    p.m.add(lathe([[0.36, 0.0], [0.43, 0.01], [0.455, 0.05], [0.455, 0.17], [0.43, 0.21], [0.39, 0.2]], 40), shade(it.color, -0.24)); p.m.add(cyl(0.38, 0.38, 0.01, 30), shade(it.color, -0.5), { p: [0, 0.02, 0] });
    for (let i = 0; i < 34; i++) { const a = i / 34 * TAU; p.m.add(blob(0.034, 0.105, 0.026, 5, 5), dk, { p: [Math.sin(a) * 0.452, 0.108, Math.cos(a) * 0.452], r: [0, a, 0] }); }
    for (let i = 0; i < 44; i++) { const b = Math.asin(1 - 2 * (i + 0.5) / 44), a = i * 2.4, r = 0.105; p.m.add(blob(0.05, 0.05, 0.05, 5, 4), i % 3 ? it.color2 : shade(it.color2, -0.07), { p: [Math.cos(b) * Math.sin(a) * r, 0.75 + Math.sin(b) * r, Math.cos(b) * Math.cos(a) * r] }); }
    if (it.charm) charm(p, it, 0.24, 0.24, 0.42, 0.33);
  },
  straw(p, it) {
    const c = it.color, dk = shade(c, -0.16), Y = (r) => 0.05 + 0.05 * Math.cos((r - 0.25) * 9);
    p.m.add(lathe([[0.2, 0.02], [0.36, Y(0.36) - 0.035], [0.47, Y(0.47) - 0.03], [0.5, Y(0.5) - 0.005], [0.47, Y(0.47) + 0.015], [0.36, Y(0.36) + 0.01], [0.27, Y(0.27) + 0.02], [0.25, 0.14], [0.235, 0.27], [0.2, 0.345], [0.12, 0.385], [0, 0.39]], 48), c);
    // woven rounds
    for (const r of [0.3, 0.35, 0.4, 0.45]) for (let i = 0, n = Math.round(r * 72); i < n; i++) { const a = (i + (r * 20 % 2) / 2) / n * TAU; p.m.add(blob(0.03, 0.008, 0.016, 4, 3), i % 2 ? dk : shade(c, 0.3), { p: [Math.sin(a) * r, Y(r) + 0.012, Math.cos(a) * r], r: [0, a, 0] }); }
    for (const [r, y] of [[0.236, 0.27], [0.205, 0.338], [0.12, 0.386]]) p.m.add(flat(ring(r, 0.01, 36, 5)), dk, { p: [0, y, 0] });
    p.m.add(lathe([[0.256, 0.1], [0.27, 0.12], [0.264, 0.195], [0.245, 0.205]], 40), it.color2);
    if (it.charm) { // a jay feather tucked in the band
      FINDS.feather(p.at({ p: [0.2, 0.42, 0.17], r: [-0.1, -0.25, -0.5], s: 0.62 }), true); p.s.add(blob(0.04, 0.04, 0.025, 10, 8), '#e05d5d', { p: [0.13, 0.155, 0.235], r: [0, 0.5, 0] }); return;
    }
    const q = p.at({ p: [0.15, 0.155, 0.225], r: [-0.05, 0.58, 0] }); // daisy
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; q.m.add(blob(0.035, 0.05, 0.016, 8, 6), '#fffdf2', { p: [Math.sin(a) * 0.055, Math.cos(a) * 0.055, 0.015], r: [0, 0, -a] }); } q.m.add(blob(0.036, 0.036, 0.026, 10, 6), '#ffc94d', { p: [0, 0, 0.026] });
    for (const s of [-1, 1]) q.m.add(tube([[0, 0, 0], [s * 0.05, -0.05, 0.03], [s * 0.075, -0.11, 0.05]], 0.02, 6, 6), shade(it.color2, -0.1), { s: [1, 1, 0.6] });
  },
  crown(p, it) {
    const foss = it.charm === 'fossil', c = it.color, n = 5, H = 0.4, R = 0.38, k = foss ? 'm' : 's', wave = (u) => { const f = Math.abs(((u * n) % 1) - 0.5) * 2; return 0.24 + H * (1 - Math.min(1, f * 1.06)) ** 0.9; };
    const wall = (u, v) => { const h = wave(u), out = v < 0.5, y = v < 0.17 || v > 0.83 ? 0.05 : h, r = R * (1 + (y - 0.05) * 0.24) + (out ? 0.02 : -0.02), a = u * TAU + Math.PI; return [Math.sin(a) * r, y, Math.cos(a) * r]; };
    p[k].add(soft(grid(70, 3, wall), 0.4), c);
    // velvet inside, a padded band round the bottom and a trim line
    p.m.add(blob(R * 0.95, 0.12, R * 0.95, 20, 8), foss ? '#f0e6d2' : '#c44a4a', { p: [0, 0.09, 0] });
    p.m.add(flat(ring(R + 0.01, 0.052, 36, 8)), it.color2, { p: [0, 0.055, 0] }); p[k].add(flat(ring(R + 0.032, 0.014, 36, 5)), shade(c, foss ? -0.14 : 0.3), { p: [0, 0.135, 0] });
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, y = 0.64, r = R * 1.14, q = p.at({ p: [Math.sin(a) * r, y, Math.cos(a) * r], r: [0, (a > Math.PI ? a - TAU : a) * (foss ? 0.3 : 1), 0] }), g = p.at({ p: [Math.sin(a) * (R + 0.045), 0.28, Math.cos(a) * (R + 0.045)], r: [-0.1, a, 0] });
      const back = Math.cos(a) < -0.2;
      if (foss) { ammonite({ add: (x, y2, o) => q.m.add(x, y2, o) }, 0.105, '#a58c66', '#efe4cc', true); if (i && !back) ammonite({ add: (x, y2, o) => g.m.add(x, y2, o) }, 0.085, '#a58c66', '#efe4cc', true); } else {
        q.s.add(blob(0.058, 0.058, 0.058, 14, 10), ['#e05d5d', '#8fc9ea', '#9cd6ae', '#9cd6ae', '#8fc9ea'][i]);
        if (!back) { g.s.add(blob(0.05, 0.065, 0.03, 12, 8), i ? '#7fc0ea' : '#e05d5d'); g.s.add(ring(0.056, 0.012, 20, 5), shade(c, 0.35), { s: [1, 1.25, 1] }); }
      }
    }
    if (foss) ammonite({ add: (x, y2, o) => p.at({ p: [0, 0.29, R + 0.08], r: [-0.1, 0, 0] }).m.add(x, y2, o) }, 0.165, '#a58c66', '#efe4cc', true);
  },
};
function frame(w, h, t) { const r = (P, a, b) => { P.moveTo(-a, -b); P.lineTo(a, -b); P.lineTo(a, b); P.lineTo(-a, b); P.closePath(); return P; }, s = r(new THREE.Shape(), w / 2, h / 2); s.holes.push(r(new THREE.Path(), w / 2 - t, h / 2 - t)); return s; }
