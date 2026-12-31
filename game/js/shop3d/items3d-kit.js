// Shape helpers for the 3D shop items (items3d-*.js). Everything is built in units of about 1.
//   Parts: one item under construction. p.m matte, p.s shiny, p.c cloth with a pattern texture, p.g clear glass.
//   Each is a kit(), so each becomes one draw call; empty ones are skipped.
//   p.at({p,r,s}) -> the same parts seen from a child transform (for charms, tilted things, stacks).
import { THREE } from '../gfx/gfx.js';
import { kit, matrixOf, canvasTex, vcMat, blob, cyl } from '../room3d/kit.js';
import { TAU } from '../maths.js';

export const INK = '#3b2a22';
export function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16), f = (c) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k);
  return '#' + ((1 << 24) | (f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).slice(1);
}

const wrap = (k, m) => ({ add(geo, color, o = {}) { const l = o.m || matrixOf(o); k.add(geo, color, { ...o, m: m ? m.clone().multiply(l) : l }); return this; } });
export class Parts {
  constructor(root = null, m = null) {
    this.root = root || this; this.mat = m;
    if (!root) this.kits = { m: kit(), s: kit(), c: kit(), g: kit() };
    for (const n of ['m', 's', 'c', 'g']) this[n] = wrap(this.root.kits[n], m);
  }
  at(o) { const l = o.isMatrix4 ? o : matrixOf(o); return new Parts(this.root, this.mat ? this.mat.clone().multiply(l) : l); }
  // cloth pattern for p.c: map is repeated `rep` times per unit, projected from the front; own = keep the shapes' own UVs
  cloth(map, rep = 1, { own = false, rough = 0.9, front = false } = {}) { Object.assign(this.root, { map, rep, own, crough: rough, cfront: front }); return this; }
  // -> [Mesh]
  meshes({ rough = 0.8, shiny = 0.32, glow = null } = {}) {
    const { m, s, c, g } = this.root.kits, out = [];
    if (m.parts.length) out.push(m.mesh(vcMat({ roughness: rough })));
    if (s.parts.length) out.push(s.mesh(vcMat({ roughness: shiny, metalness: 0.08, ...(glow ? { emissive: glow, emissiveIntensity: 0.35 } : {}) })));
    if (c.parts.length) {
      const mesh = c.mesh(vcMat({ roughness: this.root.crough, map: this.root.map, side: this.root.cfront ? THREE.FrontSide : THREE.DoubleSide }));
      if (!this.root.own) {
        const P = mesh.geometry.attributes.position, uv = new Float32Array(P.count * 2), k = this.root.rep;
        for (let i = 0; i < P.count; i++) { uv[i * 2] = P.getX(i) * k + 0.5; uv[i * 2 + 1] = P.getY(i) * k; }
        mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      }
      out.push(mesh);
    }
    if (g.parts.length) {
      const mesh = g.mesh(vcMat({ roughness: 0.12, transparent: true, opacity: 0.3, depthWrite: false }), { cast: false, receive: false });
      mesh.renderOrder = 2; out.push(mesh);
    }
    return out;
  }
}

// ---------------------------------------------------------------- geometry
// Averages normals across faces that meet at less than the crease angle: extruded shapes get soft edges.
export function soft(geo, crease = 0.45) {
  const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, n = P.count, map = new Map(), F = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); c.fromBufferAttribute(P, i + 2);
    const w = b.sub(a).cross(c.sub(a)), len = w.length() || 1, f = { w: w.clone(), u: w.clone().divideScalar(len) };
    F.push(f);
    for (let j = 0; j < 3; j++) { const k = [P.getX(i + j), P.getY(i + j), P.getZ(i + j)].map(v => Math.round(v * 1e4)).join(); (map.get(k) || map.set(k, []).get(k)).push(f); f['k' + j] = k; }
  }
  const N = new Float32Array(n * 3), s = new THREE.Vector3();
  F.forEach((f, i) => { for (let j = 0; j < 3; j++) { s.set(0, 0, 0); for (const o of map.get(f['k' + j])) if (o.u.dot(f.u) > crease) s.add(o.w); s.normalize(); N.set([s.x, s.y, s.z], (i * 3 + j) * 3); } });
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  return g;
}
// A cushion-edged cut-out of a flat outline ([[x,y],...] or THREE.Shape), centred in depth.
export function extr(shape, depth, { bevel = 0.02, seg = 10, smooth = false, steps = 2, crease = 0.3 } = {}) {
  let s = shape;
  if (Array.isArray(shape)) { s = new THREE.Shape(); const v = shape.map(p => new THREE.Vector2(p[0], p[1])); if (smooth) s.setFromPoints(new THREE.SplineCurve([...v, v[0]]).getPoints(shape.length * smooth)); else s.setFromPoints(v); }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel * 0.5, bevelSegments: steps, curveSegments: seg });
  g.translate(0, 0, -depth / 2);
  return soft(g, crease);
}
// Superellipsoid: e = 1 is a ball, towards 0 is a box. Pillowy packets.
export function puff(w, h, d, eY = 0.35, eR = 0.45, ws = 28, hs = 16) {
  const f = (v, e) => Math.abs(v) < 1e-6 ? 0 : Math.sign(v) * Math.abs(v) ** e;
  return grid(ws, hs, (u, v) => {
    const a = u * TAU, b = (v - 0.5) * Math.PI, r = f(Math.cos(b), eY);
    return [w / 2 * r * f(Math.sin(a), eR), h / 2 * f(Math.sin(b), eY), d / 2 * r * f(Math.cos(a), eR)];
  }, true);
}
// Surface from fn(u, v) with u, v in 0..1. closed: joins the shading across u = 0 / 1.
export function grid(nu, nv, fn, closed = false, flip = false) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv; pos.push(...fn(u, v)); uv.push(u, v); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 2, d = a + nu + 1; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  if (closed) {
    const N = g.attributes.normal, t = new THREE.Vector3(), t2 = new THREE.Vector3();
    for (let j = 0; j <= nv; j++) { const a = j * (nu + 1), b = a + nu; t.fromBufferAttribute(N, a).add(t2.fromBufferAttribute(N, b)).normalize(); N.setXYZ(a, t.x, t.y, t.z); N.setXYZ(b, t.x, t.y, t.z); }
  }
  return g;
}
// A tube through points whose radius may change along the way: r is a number or fn(t). Ends close when r reaches 0.
export function tube(pts, r, n = 24, m = 8) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
  const f = typeof r === 'function' ? r : () => r, g = new THREE.TubeGeometry(curve, n, 1, m, false), P = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= n; i++) { curve.getPointAt(i / n, c); const k = Math.max(0.0005, f(i / n)); for (let j = 0; j <= m; j++) { const q = i * (m + 1) + j; v.fromBufferAttribute(P, q).sub(c).multiplyScalar(k).add(c); P.setXYZ(q, v.x, v.y, v.z); } }
  return g;
}
// A turned shape whose profile is smoothed into a flowing curve.
export function turned(pts, seg = 32, k = 3) {
  const c = new THREE.CatmullRomCurve3(pts.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal').getPoints((pts.length - 1) * k);
  return new THREE.LatheGeometry(c.map(v => new THREE.Vector2(Math.max(0.0001, v.x), v.y)), seg);
}
export const ring = (R, r, ws = 32, hs = 8) => new THREE.TorusGeometry(R, r, hs, ws);
export const flat = (g) => g.rotateX(-Math.PI / 2);
// A round-edged coin facing +z.
export function disc(r, d, seg = 32, e = 0.3) {
  const h = d / 2, b = Math.min(h, r * e), q = [[0, -h], [r - b, -h], [r - b * 0.3, -h + b * 0.3], [r, -h + b], [r, h - b], [r - b * 0.3, h - b * 0.3], [r - b, h], [0, h]];
  return soft(new THREE.LatheGeometry(q.map(p => new THREE.Vector2(Math.max(0.0001, p[0]), p[1])), seg), 0.5).rotateX(Math.PI / 2);
}
// Bends a flat thing (facing +z, z = 0 on the surface) around an upright cylinder of radius R.
export function bend(g, R) {
  const P = g.attributes.position, N = g.attributes.normal;
  for (let i = 0; i < P.count; i++) {
    const a = P.getX(i) / R, r = R + P.getZ(i), nx = N.getX(i), nz = N.getZ(i);
    P.setXYZ(i, Math.sin(a) * r, P.getY(i), Math.cos(a) * r);
    N.setXYZ(i, nx * Math.cos(a) + nz * Math.sin(a), N.getY(i), nz * Math.cos(a) - nx * Math.sin(a));
  }
  return g;
}

// ---------------------------------------------------------------- little relief icons, all facing +z at z = 0
export const starPts = (r, k = 0.5, n = 5) => Array.from({ length: n * 2 }, (_, i) => { const a = Math.PI / 2 + i * Math.PI / n, q = i % 2 ? r * k : r; return [Math.cos(a) * q, Math.sin(a) * q]; });
export const star = (r, d = 0.02) => extr(starPts(r), d, { bevel: r * 0.12 });
export function paw(k, col, s, x = 0, y = 0, z = 0, d = 0.12) {
  k.add(blob(s * 0.44, s * 0.36, s * d, 12, 8), col, { p: [x, y - s * 0.22, z] });
  for (const [a, b, r] of [[-0.5, 0.2, 0.35], [-0.18, 0.5, 0.1], [0.18, 0.5, -0.1], [0.5, 0.2, -0.35]]) k.add(blob(s * 0.17, s * 0.22, s * d, 8, 6), col, { p: [x + a * s, y + b * s, z], r: [0, 0, r] });
}
// A fat dog biscuit lying along x, w long. Added to kit k, or to the Parts in o.at.
export function bone(k, col, w, h, o = {}) {
  const p = o.at ? o.at.m : k, d = o.d || h * 0.8;
  p.add(puff(w, h, d, 0.6, 0.8, 14, 8), col);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) p.add(blob(h * 0.52, h * 0.52, d * 0.62, 12, 8), col, { p: [sx * w * 0.47, sy * h * 0.42, 0] });
}

// ---------------------------------------------------------------- cloth patterns: the same as dog3d/accessories.js, drawn sharper
export function clothTex(pattern, c1, c2) {
  return canvasTex(256, 256, (x) => {
    x.scale(4, 4); x.fillStyle = c1; x.fillRect(0, 0, 64, 64); x.fillStyle = c2; x.strokeStyle = c2;
    const st = (cx, cy, r) => { x.beginPath(); for (const [a, b] of starPts(r, 0.45)) x.lineTo(cx + a, cy - b); x.fill(); };
    const all = (n, s, fn) => { for (let i = -1; i <= n; i++) for (let j = 0; j < n; j++) fn(s / 2 + i * s + (j % 2) * s / 2, s / 2 + j * s); };
    if (pattern === 'dots') all(4, 16, (a, b) => { x.beginPath(); x.arc(a, b, 3.2, 0, 7); x.fill(); });
    else if (pattern === 'stripes') for (let i = 0; i < 4; i++) x.fillRect(0, i * 16, 64, 7);
    else if (pattern === 'gingham') { x.globalAlpha = 0.55; for (let i = 0; i < 4; i++) { x.fillRect(i * 16, 0, 8, 64); x.fillRect(0, i * 16, 64, 8); } x.globalAlpha = 1; }
    else if (pattern === 'stars') all(4, 16, (a, b) => st(a, b, 4.6));
    else if (pattern === 'snow') all(2, 32, (a, b) => { x.lineWidth = 2; x.lineCap = 'round'; for (let i = 0; i < 6; i++) { const t = i * Math.PI / 3 + Math.PI / 2, c = Math.cos(t), s = Math.sin(t); x.beginPath(); x.moveTo(a, b); x.lineTo(a + c * 10, b + s * 10); x.stroke(); for (const q of [0.7, -0.7]) { x.beginPath(); x.moveTo(a + c * 6, b + s * 6); x.lineTo(a + Math.cos(t + q) * 9.5, b + Math.sin(t + q) * 9.5); x.stroke(); } } });
    else if (pattern === 'floral') all(4, 16, (a, b) => { x.fillStyle = c2; x.beginPath(); x.ellipse(a + 5, b + 4, 3, 1.5, 0.7, 0, 7); x.fill(); x.fillStyle = '#ffffff'; for (let i = 0; i < 5; i++) { const t = i * TAU / 5; x.beginPath(); x.arc(a + Math.cos(t) * 3.2, b + Math.sin(t) * 3.2, 2.6, 0, 7); x.fill(); } x.fillStyle = '#ffd34d'; x.beginPath(); x.arc(a, b, 2, 0, 7); x.fill(); });
  }, { repeat: true });
}
export { THREE, kit, canvasTex, blob, cyl };
