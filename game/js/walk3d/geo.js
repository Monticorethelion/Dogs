// Geometry helpers for the 3D walk: a vertex-coloured mesh builder that merges many small parts into one
// BufferGeometry (one draw call per town chunk), shared primitive geometries, and canvas textures.
import { THREE } from '../gfx/gfx.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const _nm = new THREE.Matrix3(), _v = new THREE.Vector3(), _c = new THREE.Color();

// Shared unit primitives (never disposed until the walk ends: see disposePrims).
let PR = null;
export function prims() {
  if (PR) return PR;
  PR = {
    box: new THREE.BoxGeometry(1, 1, 1),
    boxB: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),           // base on y=0
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 7, 1).translate(0, 0.5, 0),
    cyl12: new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1).translate(0, 0.5, 0),
    cone: new THREE.ConeGeometry(0.5, 1, 7, 1).translate(0, 0.5, 0),
    ico: new THREE.IcosahedronGeometry(0.5, 1),
    ico0: new THREE.IcosahedronGeometry(0.5, 0),
    sph: new THREE.SphereGeometry(0.5, 10, 7),
    disc: new THREE.CircleGeometry(0.5, 18).rotateX(-Math.PI / 2),
    stem: new THREE.CylinderGeometry(0.5, 0.5, 1, 3, 1, true).translate(0, 0.5, 0),
    trunk: new THREE.CylinderGeometry(0.4, 0.5, 1, 5, 1, true).translate(0, 0.5, 0),
    octa: new THREE.OctahedronGeometry(0.5, 0),
    quad: new THREE.PlaneGeometry(1, 1),
    // a gable roof: triangular prism, ridge along X, base on y=0, 1 x 1 x 1
    roof: (() => {
      const s = new THREE.Shape(); s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(0, 1); s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }); g.translate(0, 0, -0.5); g.rotateY(Math.PI / 2);
      return g;
    })(),
    picket: (() => { // flat picket with a pointed top, base on y=0, both faces (6 triangles)
      const s = new THREE.Shape(); s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(0.5, 0.82); s.lineTo(0, 1); s.lineTo(-0.5, 0.82); s.closePath();
      const a = new THREE.ShapeGeometry(s), b = new THREE.ShapeGeometry(s).rotateY(Math.PI);
      const pos = [...a.attributes.position.array, ...b.attributes.position.array], nor = [...a.attributes.normal.array, ...b.attributes.normal.array];
      const n = a.attributes.position.count, idx = [...a.index.array, ...[...b.index.array].map(i => i + n)];
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
      a.dispose(); b.dispose(); return g;
    })(),
  };
  return PR;
}
export function disposePrims() { if (!PR) return; for (const g of Object.values(PR)) g.dispose(); PR = null; }

export function colorOf(c) { return c && c.isColor ? c : _c.set(c); }

// Builder: add(geometry, {p:[x,y,z], r:[rx,ry,rz] | ry, s:[sx,sy,sz] | number}, color, jitter)
export class Geo {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; this.n = 0; }
  addM(geo, matrix, color, jitter = 0) {
    const P = geo.attributes.position, N = geo.attributes.normal, I = geo.index;
    _nm.getNormalMatrix(matrix);
    const c = colorOf(color), base = this.n;
    let r = c.r, g = c.g, b = c.b;
    if (jitter) { const k = 1 + (Math.random() - 0.5) * jitter; r *= k; g *= k; b *= k; }
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(matrix); this.pos.push(_v.x, _v.y, _v.z);
      if (N) { _v.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize(); this.nor.push(_v.x, _v.y, _v.z); } else this.nor.push(0, 1, 0);
      this.col.push(r, g, b);
    }
    if (I) for (let i = 0; i < I.count; i++) this.idx.push(base + I.getX(i));
    else for (let i = 0; i < P.count; i++) this.idx.push(base + i);
    this.n += P.count;
    return this;
  }
  add(geo, t = {}, color = '#fff', jitter = 0) {
    const p = t.p || [0, 0, 0], r = t.r == null ? [0, 0, 0] : typeof t.r === 'number' ? [0, t.r, 0] : t.r;
    const s = t.s == null ? [1, 1, 1] : typeof t.s === 'number' ? [t.s, t.s, t.s] : t.s;
    _q.setFromEuler(_e.set(r[0], r[1], r[2], 'YXZ'));
    _m.compose(_p.set(p[0], p[1], p[2]), _q, _s.set(s[0], s[1], s[2]));
    if (t.parent) _m.premultiply(t.parent);
    return this.addM(geo, _m, color, jitter);
  }
  // raw triangle-strip ribbon: list of [left xyz, right xyz] pairs, all one colour, normal up
  ribbon(pairs, color, nUp = true) {
    const c = colorOf(color), base = this.n;
    for (const [a, b] of pairs) { this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2]); this.nor.push(0, 1, 0, 0, 1, 0); this.col.push(c.r, c.g, c.b, c.r, c.g, c.b); }
    // wind so the strip faces up (+Y), whichever side is 'left'
    const A = pairs[0][0], B = pairs[0][1], Cc = pairs[1][0];
    const up = (B[2] - A[2]) * (Cc[0] - A[0]) - (B[0] - A[0]) * (Cc[2] - A[2]) > 0;
    for (let i = 0; i < pairs.length - 1; i++) {
      const a = base + i * 2, b = a + 1, c2 = a + 2, d = a + 3;
      if (up === nUp) this.idx.push(a, b, c2, b, d, c2); else this.idx.push(a, c2, b, b, c2, d);
    }
    this.n += pairs.length * 2;
    return this;
  }
  get empty() { return this.n === 0; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}

// A small canvas texture drawn with 2D canvas code (labels, item art, sparkle markers).
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2;
  return t;
}
