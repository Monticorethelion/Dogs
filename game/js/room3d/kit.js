// Small procedural-geometry toolkit for the 3D home: soft rounded shapes, vertex-colour merging
// (many static parts -> one draw call), canvas textures and disposal.
//   const k = kit();  k.add(geo, '#hex', { p:[x,y,z], r:[x,y,z], s:[x,y,z] | n });  k.mesh(material?) -> Mesh
//   roundedBox(w, h, d, r)  pillowy box (soft toy look)      blob(rx, ry, rz)  squashed sphere
//   triGeo(a, b, c)  one triangle   radialTex(size, stops)  soft round blob   lawnTex({ seed, ... })  mown grass
//   lathe(points[[r,y]...], seg)   canvasTex(w, h, paint(ctx, w, h), { repeat })   disposeTree(obj)
import { THREE } from '../gfx/gfx.js';
import { TAU, lehmer } from '../maths.js';

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

export function matrixOf(o = {}) {
  const p = o.p || [0, 0, 0], r = o.r || [0, 0, 0];
  const s = o.s == null ? [1, 1, 1] : typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s;
  _e.set(r[0], r[1], r[2], o.order || 'XYZ'); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(p[0], p[1], p[2]), _q, _s.set(s[0], s[1], s[2]));
}

// A rounded box built from a sphere whose halves are pushed apart: smooth corners, soft "pillow" faces.
export function roundedBox(w, h, d, r = 0.05, ws = 12, hs = 9) {
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  const g = new THREE.SphereGeometry(r, ws, hs, Math.PI / ws);
  const pos = g.attributes.position, hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    pos.setXYZ(i, x + Math.sign(x) * hx, y + Math.sign(y) * hy, z + Math.sign(z) * hz);
  }
  g.computeBoundingSphere();
  return g;
}
export const blob = (rx, ry, rz, ws = 14, hs = 10) => { const g = new THREE.SphereGeometry(1, ws, hs); g.scale(rx, ry, rz); return g; };
export function lathe(pts, seg = 24) { return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)), seg); }
export const cyl = (rt, rb, h, seg = 16, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);

// Merge many coloured parts into one non-indexed geometry with a colour attribute.
export function kit() {
  const parts = [];
  const k = {
    parts,
    add(geo, color, o = {}) {
      let g = geo.index ? geo.toNonIndexed() : geo.clone();
      if (geo !== g) geo.dispose();
      g.applyMatrix4(o.m || matrixOf(o));
      const c = new THREE.Color(color), n = g.attributes.position.count, arr = new Float32Array(n * 3);
      const v = o.vary || 0;
      for (let i = 0; i < n; i++) {
        const j = v ? 1 + (Math.sin(i * 12.9898) * 43758.5453 % 1) * v : 1;
        arr[i * 3] = c.r * j; arr[i * 3 + 1] = c.g * j; arr[i * 3 + 2] = c.b * j;
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      if (!g.attributes.normal) g.computeVertexNormals();
      parts.push(g);
      return k;
    },
    geometry() {
      let n = 0; for (const g of parts) n += g.attributes.position.count;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3);
      const withUV = parts.length && parts.every(g => g.attributes.uv), U = withUV ? new Float32Array(n * 2) : null; // keep UVs when every part has them (textured kits)
      let o = 0;
      for (const g of parts) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3); if (U) U.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count; g.dispose(); }
      parts.length = 0;
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.BufferAttribute(P, 3));
      out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      out.setAttribute('color', new THREE.BufferAttribute(C, 3));
      if (U) out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
      out.computeBoundingSphere(); out.computeBoundingBox();
      return out;
    },
    mesh(mat, { cast = true, receive = true } = {}) {
      const m = new THREE.Mesh(k.geometry(), mat || vcMat());
      m.castShadow = cast; m.receiveShadow = receive;
      return m;
    },
  };
  return k;
}
export const vcMat = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, ...o });

export function canvasTex(w, h, paint, { repeat = false, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); paint(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}

// Dispose every geometry, material and texture under obj.
export function disposeTree(obj) {
  if (!obj) return;
  const seen = new Set();
  obj.traverse(o => {
    if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) {
      if (seen.has(m)) continue; seen.add(m);
      for (const k of ['map', 'alphaMap', 'emissiveMap', 'normalMap', 'roughnessMap']) if (m[k] && !seen.has(m[k])) { seen.add(m[k]); m[k].dispose(); }
      m.dispose();
    }
  });
}
// One triangle seen from both sides (bunting flags, pennants).
export function triGeo(a, b, c) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...b], 3));
  g.computeVertexNormals(); return g;
}
// A texture that fades from the centre outwards. stops: [[0..1, colour], ...]
export function radialTex(size, stops) {
  return canvasTex(size, size, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    for (const [at, color] of stops) g.addColorStop(at, color);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
}
// Tiling lawn: one mowing stripe ([colour, 'across' | 'along']), blade flecks in two colours, clover patches and daisies ([count, petal ring, petal, middle]).
export function lawnTex({ seed, base, stripe, blades, blade, clover = null, daisies }) {
  return canvasTex(256, 256, (c, w, h) => {
    const R = lehmer(seed);
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    c.fillStyle = stripe[0]; if (stripe[1] === 'across') c.fillRect(0, 0, w, h / 2); else c.fillRect(0, 0, w / 2, h);
    for (let i = 0; i < blades; i++) {
      const x = R() * w, y = R() * h, l = 2 + R() * 4;
      c.strokeStyle = R() < 0.5 ? blade[0] : blade[1];
      c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (R() - 0.5) * 2, y - l); c.stroke();
    }
    if (clover) for (let i = 0; i < clover.n; i++) {
      c.fillStyle = clover.color; const x = R() * w, y = R() * h, r = clover.r;
      for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(x + Math.cos(k * 2.1) * r, y + Math.sin(k * 2.1) * r, r, 0, TAU); c.fill(); }
    }
    const [n, ring, petal, middle] = daisies;
    for (let i = 0; i < n; i++) {
      const x = R() * w, y = R() * h;
      c.fillStyle = '#fffaf0'; for (let k = 0; k < 6; k++) { c.beginPath(); c.arc(x + Math.cos(k / 6 * TAU) * ring, y + Math.sin(k / 6 * TAU) * ring, petal, 0, TAU); c.fill(); }
      c.fillStyle = '#ffd34d'; c.beginPath(); c.arc(x, y, middle, 0, TAU); c.fill();
    }
  }, { repeat: true });
}
