// Walk finds in 3D (shell, coin, pinecone ...). Each builder adds a thing about 1 tall, centred on the origin and
// facing +z, so rare accessories can also hang a small one as a charm.
import { THREE, INK, soft, extr, grid, turned, tube, ring, disc, star, paw, blob, cyl, canvasTex } from './items3d-kit.js';
import { TAU } from '../maths.js';

// A spiral shell on the flat: a tube that winds out and grows, with ribs.
export function ammonite(k, R, col, dark, low = false) {
  const turns = 2.6, pts = [], at = (t) => { const a = t * turns * TAU + 0.6, r = R * (0.05 + 0.72 * t ** 1.15); return [Math.cos(a) * r, Math.sin(a) * r, 0]; };
  const n = low ? 25 : 84;
  for (let i = 0; i <= 40; i++) pts.push(at(i / 40));
  k.add(tube(pts, (t) => R * (0.075 + 0.17 * t) * (low ? 1 : 1 + 0.1 * Math.sin(t * 150)) * (t > 0.985 ? 0.6 : 1), n, low ? 5 : 8), col);
  k.add(disc(R * 0.84, R * 0.12, low ? 12 : 24), dark, { p: [0, 0, -R * 0.08] });
}

export const FINDS = {
  shell(p, low) {
    // a scallop: a fan of rounded ribs that meet at the hinge
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1) - 0.5) * 2.1, L = 0.88 - Math.abs(a) * 0.1, g = blob(1, 1, 1, low ? 8 : 12, low ? 8 : 14), P = g.attributes.position;
      for (let j = 0; j < P.count; j++) { const y = (P.getY(j) + 1) / 2, w = 0.03 + 0.155 * y; P.setXYZ(j, P.getX(j) * w, y * L, P.getZ(j) * (0.05 + 0.08 * y) + Math.sin(y * 2.6) * 0.16 * Math.cos(a * 0.8)); }
      p.s.add(soft(g, 0), i % 2 ? '#f0a9ba' : '#fadce3', { p: [0, -0.44, 0], r: [0, 0, -a] });
    }
    p.s.add(extr([[-0.2, -0.05], [0.2, -0.05], [0.13, 0.1], [-0.13, 0.1]], 0.08, { bevel: 0.03 }), '#f4b8c8', { p: [0, -0.43, 0.02] });
  },
  oldcoin(p) {
    p.s.add(disc(0.5, 0.11, 40), '#c9a24d');
    p.s.add(ring(0.43, 0.035, 40, 6), '#dcb962', { p: [0, 0, 0.05] });
    // a worn dog's head in profile
    p.s.add(extr([[-0.12, -0.26], [0.12, -0.26], [0.1, -0.08], [0.27, -0.06], [0.27, 0.06], [0.12, 0.12], [0.06, 0.24], [-0.08, 0.24], [-0.17, 0.08]], 0.03, { bevel: 0.02, smooth: 3 }), '#a8842f', { p: [-0.02, 0, 0.06] });
    p.s.add(blob(0.07, 0.15, 0.03, 10, 8), '#8f6e2b', { p: [-0.1, 0.07, 0.09], r: [0, 0, -0.25] });
    p.s.add(blob(0.022, 0.022, 0.015, 8, 6), '#6b5220', { p: [0.08, 0.09, 0.09] });
    p.s.add(blob(0.09, 0.05, 0.012, 10, 6), '#a08a4a', { p: [0.24, -0.26, 0.052], r: [0, 0, 0.6] });
  },
  pinecone(p, low) {
    const rows = low ? 6 : 9;
    p.m.add(blob(0.24, 0.42, 0.24, 12, 10), '#5f3d22');
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1), y = -0.36 + v * 0.74, R = 0.27 * Math.sin(0.55 + v * 2.25) ** 0.8, n = Math.max(4, Math.round(R * (low ? 26 : 34)));
      for (let i = 0; i < n; i++) {
        const a = (i + (r % 2) / 2) / n * TAU, up = 0.35 + v * 0.75;
        p.m.add(blob(0.092, 0.034, 0.1, 6, 4), r % 2 ? '#8a5a35' : '#a5714a', { m: new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeTranslation(0, y, R)).multiply(new THREE.Matrix4().makeRotationX(-up)) });
        if (!low) p.m.add(blob(0.036, 0.018, 0.022, 5, 3), '#d0a070', { m: new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeTranslation(0, y, R)).multiply(new THREE.Matrix4().makeRotationX(-up)).multiply(new THREE.Matrix4().makeTranslation(0, 0.006, 0.09)) });
      }
    }
    p.m.add(blob(0.06, 0.07, 0.06, 8, 6), '#a5714a', { p: [0, 0.42, 0] });
  },
  acorn(p, low) {
    p.s.add(turned([[0, -0.5], [0.03, -0.47], [0.07, -0.43], [0.2, -0.33], [0.29, -0.16], [0.31, 0.02], [0.29, 0.12]], low ? 14 : 26, low ? 1 : 3), '#c98b55');
    p.m.add(turned([[0, 0.02], [0.32, 0.03], [0.375, 0.08], [0.37, 0.16], [0.29, 0.27], [0.15, 0.34], [0, 0.36]], low ? 14 : 24, low ? 1 : 2), '#7a5432');
    for (let r = 0; r < 4; r++) { const v = r / 4, y = 0.11 + Math.sin(v * 1.45) * 0.22, R = 0.375 * Math.cos(v * 1.3), n = Math.round((low ? 9 : 16) * Math.cos(v * 1.3)); for (let i = 0; i < n; i++) { const a = (i + r % 2 / 2) / n * TAU; p.m.add(blob(0.05, 0.035, 0.03, low ? 5 : 6, low ? 3 : 4), r % 2 ? '#8f6640' : '#6a4728', { p: [Math.sin(a) * R, y, Math.cos(a) * R], r: [-v * 1.2, a, 0], order: 'YXZ' }); } }
    p.m.add(tube([[0, 0.33, 0], [0, 0.42, 0], [0.05, 0.5, 0]], 0.042, 6, 8), '#5e3f24'); p.m.add(blob(0.042, 0.03, 0.042, 8, 6), '#5e3f24', { p: [0.05, 0.5, 0] });
  },
  cap(p) {
    // crimped skirt behind, domed face in front
    const n = 21, wave = (a) => Math.cos(a * n);
    p.s.add(grid(n * 6, 5, (u, v) => { const a = -u * TAU, k = [0, 0.86, 0.96, 1, 1.06, 1.1][Math.round(v * 5)], w = [0, 0, 0.2, 0.5, 1, 1][Math.round(v * 5)], r = 0.43 * k + wave(a) * 0.022 * w, z = [0.13, 0.13, 0.1, 0.04, -0.06, -0.1][Math.round(v * 5)]; return [Math.cos(a) * r, Math.sin(a) * r, z]; }, true, false), '#d84a3a');
    p.s.add(disc(0.45, 0.05, 28), '#a83428', { p: [0, 0, -0.07] });
    p.s.add(disc(0.33, 0.04, 32), '#ee7468', { p: [0, 0, 0.125] });
    p.s.add(star(0.2, 0.03), '#ffffff', { p: [0, 0, 0.15] });
  },
  feather(p, low) {
    // a vane of coloured bands on a curved quill
    const w = (t) => 0.2 * Math.sin(Math.min(1, t * 1.02) * Math.PI) ** 0.6 * (0.75 + 0.35 * t), bend = (t) => [0.1 * Math.sin(t * 2.4) - 0.05, -0.32 + t * 0.82, 0.05 * Math.sin(t * 3)];
    const N = low ? 9 : 15;
    for (let i = 0; i < N; i++) {
      const t0 = i / N, t1 = (i + 1) / N, white = i < 2 || (!low && i === 2), dark = !white && i % 2;
      p.m.add(soft(grid(low ? 6 : 8, low ? 2 : 3, (u, v) => { const t = t0 + (t1 - t0) * v, x = (u - 0.5) * 2, b = bend(t); return [b[0] + x * w(t), b[1] + Math.abs(x) * 0.11, b[2] + 0.035 - 0.05 * x * x + (i % 2) * 0.004]; }), 0), white ? '#ffffff' : dark ? '#1f3e6e' : '#5a9fd8');
      p.m.add(soft(grid(low ? 6 : 8, low ? 2 : 3, (u, v) => { const t = t0 + (t1 - t0) * v, x = (u - 0.5) * 2, b = bend(t); return [b[0] + x * w(t), b[1] + Math.abs(x) * 0.11, b[2] - 0.02]; }, false, true), 0), white ? '#ffffff' : dark ? '#1f3e6e' : '#5a9fd8');
    }
    const q = [[-0.09, -0.5, 0.02]]; for (let i = 0; i <= 6; i++) { const b = bend(i / 6 * 0.95); q.push([b[0], b[1], b[2] + 0.04]); }
    p.m.add(tube(q, (t) => 0.022 * (1.1 - t), 20, 6), '#f3e6cf');
  },
  button(p) {
    // a thick rimmed button with four real-looking holes
    const s = new THREE.Shape(); s.absarc(0, 0, 0.44, 0, TAU);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const h = new THREE.Path(); h.absarc(x * 0.1, y * 0.1, 0.058, 0, TAU, true); s.holes.push(h); }
    p.s.add(extr(s, 0.07, { bevel: 0.015, seg: 20, crease: 0.85 }), '#e05d5d');
    p.s.add(ring(0.42, 0.07, 40, 10), '#ea7070', { p: [0, 0, 0.02] });
    p.s.add(disc(0.36, 0.01, 24), '#8a2f2f', { p: [0, 0, -0.05] });
    for (const x of [-0.1, 0.1]) p.m.add(tube([[x, -0.12, 0], [x, -0.1, 0.055], [x, 0.1, 0.055], [x, 0.12, 0]], 0.016, 10, 5), '#fff6ea');
  },
  rock(p) {
    const f = (g) => { const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 1 + 0.05 * Math.sin(x * 5 + 1) + 0.04 * Math.sin(z * 6 + y * 4); P.setXYZ(i, x * k, y * k, z * k); } return soft(g, -1); };
    p.m.add(f(blob(0.5, 0.34, 0.4, 24, 16)), '#aaa49b');
    for (let i = 0; i < 34; i++) { const b = Math.asin(1 - 2 * (i + 0.5) / 34), a = i * 2.4, k = 1.0, n = new THREE.Vector3(Math.cos(b) * Math.sin(a) * 0.5, Math.sin(b) * 0.34, Math.cos(b) * Math.cos(a) * 0.4), s = 0.018 + (i % 4) * 0.007; const kk = k + 0.05 * Math.sin(n.x * 5 + 1) + 0.04 * Math.sin(n.z * 6 + n.y * 4); p.m.add(blob(s * 1.3, s, s * 0.9, 6, 4), i % 3 ? '#77716a' : '#e9e4da', { m: new THREE.Matrix4().compose(n.clone().multiplyScalar(kk * 0.997), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(n.x / 0.25, n.y / 0.1156, n.z / 0.16).normalize()), new THREE.Vector3(1, 1, 0.35)) }); }
  },
  marble(p) {
    p.root.cloth(canvasTex(512, 256, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#e2f6fd'); g.addColorStop(1, '#93cde3'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.lineCap = 'round';
      for (const [lw, col] of [[60, '#ef8a6a'], [28, '#ffd97a']]) { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); for (let x = -20; x <= w + 20; x += 8) c.lineTo(x, h / 2 + Math.sin(x / w * TAU * 2 + 0.6) * h * 0.1); c.stroke(); }
    }), 1, { own: true, rough: 0.12, front: true });
    p.c.add(new THREE.SphereGeometry(0.46, 32, 20), '#ffffff', { r: [0.12, 0.7, 0.12] });
    p.s.add(blob(0.09, 0.055, 0.02, 10, 6), '#ffffff', { p: [-0.17, 0.24, 0.355], r: [-0.55, -0.4, 0.5] });
  },
  seaglass(p) {
    const g = extr([[-0.46, 0.04], [-0.3, 0.34], [0.12, 0.36], [0.46, 0.14], [0.42, -0.2], [0.05, -0.36], [-0.36, -0.28]], 0.08, { bevel: 0.09, smooth: 5, steps: 5, crease: -0.2 });
    p.s.add(g, '#7fd0a0');
    p.s.add(blob(0.16, 0.06, 0.012, 12, 6), '#d3f3df', { p: [-0.12, 0.17, 0.128], r: [0, 0, 0.3] });
    p.s.add(blob(0.05, 0.035, 0.01, 8, 6), '#d3f3df', { p: [0.13, 0.22, 0.128], r: [0, 0, 0.1] });
  },
  key(p) {
    const c = '#dcb044';
    p.s.add(ring(0.17, 0.052, 26, 8), c, { p: [0, 0.29, 0] });
    for (const a of [0.0, 2.1, 4.2]) p.s.add(blob(0.06, 0.06, 0.05, 10, 8), c, { p: [Math.sin(a) * 0.21, 0.29 + Math.cos(a) * 0.21, 0] });
    p.s.add(cyl(0.045, 0.045, 0.56, 12), c, { p: [0, -0.18, 0] }); p.s.add(blob(0.048, 0.04, 0.048, 10, 6), c, { p: [0, -0.46, 0] });
    for (const y of [0.06, 0.0]) p.s.add(ring(0.05, 0.022, 14, 6).rotateX(Math.PI / 2), '#eccb70', { p: [0, y, 0] });
    for (const [y, l] of [[-0.4, 0.17], [-0.28, 0.13]]) p.s.add(extr([[0, -0.04], [l, -0.04], [l, 0.04], [0, 0.04]], 0.04, { bevel: 0.014 }), c, { p: [0.02, y, 0] });
  },
  fossil(p, low) {
    if (!low) p.m.add(extr([[-0.5, 0.02], [-0.36, 0.33], [0.04, 0.45], [0.4, 0.32], [0.5, -0.04], [0.3, -0.36], [-0.08, -0.43], [-0.42, -0.28]], 0.08, { bevel: 0.05, smooth: 4 }), '#d8ccb4');
    ammonite(p.m.add ? { add: (g, c, o = {}) => p.m.add(g, c, { ...o, p: [(o.p || [0])[0], 0, ((o.p || [0, 0, 0])[2]) + (low ? 0 : 0.09)] }) } : p.m, low ? 0.48 : 0.36, '#a58c66', '#6f5a3e', low);
  },
  moon(p) {
    const s = new THREE.Shape(); s.absarc(0, 0, 0.45, 0.75, TAU - 0.75); s.absarc(0.24, 0, 0.33, TAU - 1.2, 1.2, true);
    p.s.add(extr(s, 0.08, { bevel: 0.05, seg: 18 }), '#f6eebc', { r: [0, 0, 0.35] });
  },
};
export { paw, INK };
