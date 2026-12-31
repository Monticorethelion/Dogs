// Home decor in 3D: wallpaper rolls, floor samples, rugs and beds, made from the very textures and meshes the 3D home
// uses (room3d/textures.js, bedMesh in room3d/room.js), so what you buy is what you get. Keyed by slot.
import { THREE, shade, puff, grid, tube, extr, ring, flat, blob } from './items3d-kit.js';
import { wallpaperTex, floorTex, rugTex } from '../room3d/textures.js';
import { bedMesh } from '../room3d/room.js';
import { DECOR } from '../room.js';
import { TAU } from '../maths.js';

export const DECOR3D = {
  wallpaper(p, it) {
    // a sheet unrolled from a standing roll: the pattern faces you, the roll shows the plain back of the paper
    const wp = DECOR.wallpaper[it.decor], H = 0.94, back = it.decor === 'stars' ? '#56649c' : shade(wp.base, -0.07), R = 0.15, cx = 0.27;
    p.cloth(wallpaperTex(it.decor), 1.12, { rough: 0.85, front: true });
    const path = (u) => { const x = -0.47 + u * 0.72; return [x, 0.06 * Math.sin(u * 3) - 0.09 - 0.03 * Math.cos(u * 5)]; };
    p.c.add(grid(20, 1, (u, v) => { const [x, z] = path(u); return [x, 0.0 + v * H, z]; }), '#ffffff');
    p.m.add(grid(20, 1, (u, v) => { const [x, z] = path(u); return [x, 0.0 + v * H, z - 0.008]; }, false, true), back);
    p.m.add(new THREE.CylinderGeometry(R, R, H, 36, 1, true), back, { p: [cx, H / 2, 0] });
    // the wound end: paper rings round a dark core
    for (const [y, f] of [[H, 1], [0, -1]]) {
      const cap = new THREE.CircleGeometry(R, 32).rotateX(-f * Math.PI / 2);
      p.m.add(cap, shade(wp.base, -0.02), { p: [cx, y, 0] });
      for (const r of [0.146, 0.118, 0.09, 0.064]) p.m.add(flat(ring(r, 0.0075, 32, 4)), shade(back, r > 0.14 ? -0.04 : -0.22), { p: [cx, y, 0] });
      p.m.add(new THREE.CircleGeometry(0.05, 20).rotateX(-f * Math.PI / 2), '#8a6a52', { p: [cx, y + f * 0.004, 0] });
    }
    // the sheet's loose edge curls towards you
    p.m.add(new THREE.CylinderGeometry(0.026, 0.026, H, 14), shade(back, 0.12), { p: [-0.47, H / 2, -0.1] });
  },
  floor(p, it) {
    // a little stack of samples, slightly turned: plain cut edges with the real floor on top
    const fl = DECOR.floor[it.decor], rugged = it.decor === 'carpet', h = rugged ? 0.1 : 0.075, rep = it.decor === 'checker' || it.decor === 'tile' ? 0.75 : 0.5;
    const edge = { tile: '#c9805f', checker: '#c9c2bb', carpet: fl.line }[it.decor] || shade(fl.line, 0.12);
    p.cloth(floorTex(it.decor), 1, { own: true, rough: rugged ? 1 : 0.6, front: true });
    [0.06, -0.08, 0.03].forEach((a, i) => {
      const y = i * h * 1.04, g = puff(0.93, 0.03, 0.73, 0.3, 0.1, 40, 8), P = g.attributes.position, U = g.attributes.uv;
      for (let j = 0; j < P.count; j++) U.setXY(j, (P.getX(j) + 0.465) / 0.93 * rep, (0.365 - P.getZ(j)) / 0.93 * rep);
      p.m.add(puff(0.94, h, 0.74, rugged ? 0.35 : 0.2, 0.1, 40, 8), i % 2 ? shade(edge, 0.12) : edge, { p: [0, y + h / 2, 0], r: [0, a, 0] });
      p.c.add(g, '#ffffff', { p: [0, y + h - 0.009, 0], r: [0, a, 0] });
    });
  },
  rug(p, it) {
    // the home's rug texture on a few cut-out layers, which gives it a woven edge
    const r = rugTex(it.decor), k = 1 / Math.max(r.w, r.d), n = 4;
    p.cloth(r.tex, 1, { own: true, rough: 1, front: true }); p.root.rug = true;
    for (let i = 0; i < n; i++) p.c.add(new THREE.PlaneGeometry(r.w * k, r.d * k).rotateX(-Math.PI / 2), i === n - 1 ? '#ffffff' : '#a89c94', { p: [0, 0.004 + i * 0.005, 0] });
  },
  // the home's own bed, as it is; the teepee is redrawn here with its poles gathered at the top
  bed(p, it) { if (it.decor === 'tent') teepee(p, DECOR.bed.tent); else p.root.extra = bedMesh(it.decor); },
};
function teepee(p, c) {
  const n = 6, R = 0.44, H = 0.84, top = 0.05, at = (a, v) => { const r = R + (top - R) * v; return [Math.sin(a) * r, v * H, Math.cos(a) * r]; };
  // six canvas panels, the front one parted into a doorway
  const door = Math.PI / n * 0.95;
  for (const [flip, off, col] of [[false, 0, c.a], [true, 0.03, shade(c.a, -0.16)]]) p.m.add(grid(40, 10, (u, v) => { const d = door * Math.max(0, 1 - v * 1.45), a = d + (TAU - 2 * d) * u, [x, y, z] = at(a, v); return [x * (1 - off), y, z * (1 - off)]; }, false, flip), col);
  for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU, [x, , z] = at(a, 0); p.m.add(tube([[x, 0, z], [0, H * 1.09, 0], [-x * 0.26, H * 1.32, -z * 0.26]], 0.014, 8, 7), c.c); }
  p.m.add(flat(ring(0.055, 0.02, 20, 6)), '#ef8a6a', { p: [0, H * 0.99, 0] });
  // doorway trim, bunting and the cushion inside
  for (const s of [-1, 1]) { const pts = []; for (let i = 0; i <= 8; i++) { const v = i / 8 * 0.69, [x, y, z] = at(s * door * (1 - v * 1.45), v); pts.push([x * 1.01, y, z * 1.01]); } p.m.add(tube(pts, 0.012, 14, 6), c.c); }
  const cols = ['#ef8a6a', '#ffd97a', '#a9d6f0', '#9cc5a1', '#f4a7b9'], line = [];
  for (let i = 0; i <= 10; i++) { const t = i / 5 - 1, [x, y, z] = at(t * 0.95, 0.62 + 0.07 * t * t); line.push([x * 1.06, y, z * 1.06]); }
  p.m.add(tube(line, 0.006, 20, 5), c.c);
  for (let i = 0; i < 5; i++) { const t = (i - 2) / 2.4, a = t * 0.95, [x, y, z] = at(a, 0.62 + 0.07 * t * t); p.m.add(extr([[-0.036, 0], [0.036, 0], [0, -0.08]], 0.006, { bevel: 0.006 }), cols[i], { p: [x * 1.08, y, z * 1.08], r: [-0.3, a, 0], order: 'YXZ' }); }
  p.m.add(blob(0.36, 0.02, 0.36, 24, 6), c.b, { p: [0, 0.02, 0] }); p.m.add(blob(0.31, 0.075, 0.31, 22, 10), '#f4a7b9', { p: [0, 0.07, 0.02] });
}
