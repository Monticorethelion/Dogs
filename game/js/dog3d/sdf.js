// Signed-distance modelling for the 3D dog body: smooth-union of ellipsoids and round cones, polygonised with
// surface nets on a coarse grid, then projected onto the true surface. One watertight, smooth surface (no seams
// where legs, neck and head meet the body). Each primitive carries bone bindings so the mesh can be skinned.
//
//   const S = new SDF();
//   S.ell(center[3], radii[3], { k, tag, bones:[b0], rot:[pitch,yaw,roll], curl })
//   S.cone(a[3], b[3], ra, rb, { k, tag, bones:[b0,b1], t0, t1, curl })   bones blend b0 -> b1 between t0..t1
//   const mesh = S.mesh(cellSize)  -> { pos, nrm, idx, own (owner prim per vertex), vcount }
//   S.eval(x,y,z) -> distance;   S.ray(origin, dir, maxDist) -> hit point or null
//   S.weights(x,y,z, out) -> fills out.bones/out.w (up to 4) and returns the owner prim
export const T_ELL = 0, T_CONE = 1;

function smin(a, b, k) {
  if (k <= 0) return a < b ? a : b;
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

// Euler (x=pitch, y=yaw, z=roll; applied Y then X then Z) -> 3x3 world->local rotation (row-major)
function rotInv(rx, ry, rz) {
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  // R = Ry * Rx * Rz  (local -> world); we store R^T
  const r00 = cy * cz + sy * sx * sz, r01 = -cy * sz + sy * sx * cz, r02 = sy * cx;
  const r10 = cx * sz, r11 = cx * cz, r12 = -sx;
  const r20 = -sy * cz + cy * sx * sz, r21 = sy * sz + cy * sx * cz, r22 = cy * cx;
  return [r00, r10, r20, r01, r11, r21, r02, r12, r22];
}

export class SDF {
  constructor() { this.prims = []; this.margin = 0.02; }

  ell(c, r, o = {}) {
    const p = { type: T_ELL, c, r, k: o.k ?? 0, tag: o.tag || 'body', bones: o.bones || [0], t0: 0, t1: 1, curl: o.curl || 0, curlF: o.curlF || 0,
      sub: !!o.sub, inv: o.rot ? rotInv(o.rot[0], o.rot[1], o.rot[2]) : null, w: o.w ?? 1, noSkin: !!o.noSkin, ir: [1 / r[0], 1 / r[1], 1 / r[2]] };
    const m = Math.max(r[0], r[1], r[2]);
    p.min = [c[0] - m, c[1] - m, c[2] - m]; p.max = [c[0] + m, c[1] + m, c[2] + m];
    this.prims.push(p); return p;
  }
  cone(a, b, ra, rb, o = {}) {
    const p = { type: T_CONE, a, b, ra, rb, k: o.k ?? 0, tag: o.tag || 'body', bones: o.bones || [0], t0: o.t0 ?? 0.5, t1: o.t1 ?? 1,
      curl: o.curl || 0, curlF: o.curlF || 0, sub: !!o.sub, w: o.w ?? 1, noSkin: !!o.noSkin };
    const ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    p.ba = ba; p.l2 = ba[0] * ba[0] + ba[1] * ba[1] + ba[2] * ba[2]; p.rr = ra - rb; p.a2 = p.l2 - p.rr * p.rr; p.il2 = 1 / p.l2;
    const m = Math.max(ra, rb);
    p.min = [Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.min(a[2], b[2]) - m];
    p.max = [Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m, Math.max(a[2], b[2]) + m];
    this.prims.push(p); return p;
  }

  // distance to one primitive (also writes p._t = param along a cone)
  dist(p, x, y, z) {
    let d;
    if (p.type === T_ELL) {
      let lx = x - p.c[0], ly = y - p.c[1], lz = z - p.c[2];
      if (p.inv) { const m = p.inv; const ax = m[0] * lx + m[1] * ly + m[2] * lz, ay = m[3] * lx + m[4] * ly + m[5] * lz, az = m[6] * lx + m[7] * ly + m[8] * lz; lx = ax; ly = ay; lz = az; }
      const r = p.r;
      const ax = lx * p.ir[0], ay = ly * p.ir[1], az = lz * p.ir[2];
      const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
      const bx = ax * p.ir[0], by = ay * p.ir[1], bz = az * p.ir[2];
      const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
      d = k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -Math.min(r[0], r[1], r[2]);
      p._t = 0;
    } else {
      const a = p.a, ba = p.ba, l2 = p.l2, rr = p.rr, a2 = p.a2, il2 = p.il2;
      const pax = x - a[0], pay = y - a[1], paz = z - a[2];
      const yy = pax * ba[0] + pay * ba[1] + paz * ba[2];
      const zz = yy - l2;
      const qx = pax * l2 - ba[0] * yy, qy = pay * l2 - ba[1] * yy, qz = paz * l2 - ba[2] * yy;
      const x2 = qx * qx + qy * qy + qz * qz;
      const y2 = yy * yy * l2, z2 = zz * zz * l2;
      const k = (rr < 0 ? -1 : 1) * rr * rr * x2;
      if ((zz < 0 ? -1 : 1) * a2 * z2 > k) d = Math.sqrt(x2 + z2) * il2 - p.rb;
      else if ((yy < 0 ? -1 : 1) * a2 * y2 < k) d = Math.sqrt(x2 + y2) * il2 - p.ra;
      else d = (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - p.ra;
      p._t = Math.max(0, Math.min(1, yy * il2));
    }
    // curls only matter near the surface: skip the noise when far inside/outside (keeps poodle builds fast)
    if (p.curl && d < p.k + p.curl * 4 && d > -p.k - p.curl * 4) {
      const f = p.curlF;
      d -= p.curl * (Math.sin(x * f + 1.3) * Math.sin(y * f * 1.07 + 0.4) * Math.sin(z * f * 0.93 + 2.1) * 0.5 + 0.5);
    }
    return d;
  }

  _prep(h) {
    const m = h * 1.6;
    for (const p of this.prims) {
      const e = p.k + m + (p.curl || 0);
      p.bmin = [p.min[0] - e, p.min[1] - e, p.min[2] - e];
      p.bmax = [p.max[0] + e, p.max[1] + e, p.max[2] + e];
    }
  }

  eval(x, y, z) {
    let f = 1e3;
    for (const p of this.prims) {
      if (x < p.bmin[0] || y < p.bmin[1] || z < p.bmin[2] || x > p.bmax[0] || y > p.bmax[1] || z > p.bmax[2]) continue;
      const d = this.dist(p, x, y, z);
      f = p.sub ? Math.max(f, -d) : smin(f, d, p.k);
    }
    return f;
  }

  grad(x, y, z, e, out) {
    // tetrahedral gradient
    const a = this.eval(x + e, y - e, z - e), b = this.eval(x - e, y - e, z + e), c = this.eval(x - e, y + e, z - e), d = this.eval(x + e, y + e, z + e);
    out[0] = a - b - c + d; out[1] = -a - b + c + d; out[2] = -a + b - c + d;
    const l = Math.sqrt(out[0] * out[0] + out[1] * out[1] + out[2] * out[2]) || 1;
    out[0] /= l; out[1] /= l; out[2] /= l;
    return (a + b + c + d) * 0.25;
  }

  // Trilinear sample of the last polygonised grid (cheap; for ambient occlusion etc.)
  sample(x, y, z) {
    const G = this.grid; if (!G) return this.eval(x, y, z);
    const fx = (x - G.mn[0]) / G.h, fy = (y - G.mn[1]) / G.h, fz = (z - G.mn[2]) / G.h;
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
    if (i < 0 || j < 0 || k < 0 || i >= G.nx - 1 || j >= G.ny - 1 || k >= G.nz - 1) return 1;
    const tx = fx - i, ty = fy - j, tz = fz - k, nx = G.nx, sxy = G.nx * G.ny, F = G.F;
    const b = i + nx * j + sxy * k;
    const c00 = F[b] + (F[b + 1] - F[b]) * tx, c10 = F[b + nx] + (F[b + nx + 1] - F[b + nx]) * tx;
    const c01 = F[b + sxy] + (F[b + sxy + 1] - F[b + sxy]) * tx, c11 = F[b + sxy + nx] + (F[b + sxy + nx + 1] - F[b + sxy + nx]) * tx;
    const c0 = c00 + (c10 - c00) * ty, c1 = c01 + (c11 - c01) * ty;
    return c0 + (c1 - c0) * tz;
  }

  // March from origin along dir until the surface. Returns [x,y,z] or null.
  ray(o, dir, maxD = 1) {
    let t = 0;
    const cap = Math.max(maxD / 24, 1e-3);
    for (let i = 0; i < 200 && t < maxD; i++) {
      const x = o[0] + dir[0] * t, y = o[1] + dir[1] * t, z = o[2] + dir[2] * t;
      const d = this.eval(x, y, z);
      if (Math.abs(d) < 1e-4) return [x, y, z];
      if (d < 0) { t -= cap * 0.5; return this._refine(o, dir, t, t + cap * 0.5); }
      t += Math.min(Math.max(d * 0.9, 1e-4), cap);
    }
    return null;
  }
  _refine(o, dir, a, b) {
    for (let i = 0; i < 30; i++) {
      const m = (a + b) / 2, d = this.eval(o[0] + dir[0] * m, o[1] + dir[1] * m, o[2] + dir[2] * m);
      if (d > 0) a = m; else b = m;
    }
    const t = (a + b) / 2; return [o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t];
  }
  // From inside a primitive (centre c) walk outward along dir to the surface (robust for "surface point on the head").
  surfaceFrom(c, dir, maxD = 1) {
    const o = [c[0] + dir[0] * maxD, c[1] + dir[1] * maxD, c[2] + dir[2] * maxD];
    const hit = this.ray(o, [-dir[0], -dir[1], -dir[2]], maxD);
    return hit || [c[0], c[1], c[2]];
  }

  // Skin weights at a point: owner prim + up to 4 bone weights. Primitives close to the surface contribute
  // with a soft falloff so joints bend smoothly.
  weights(x, y, z, out, soft = 1) {
    const ws = out._acc || (out._acc = new Float32Array(256));
    const touched = out._t || (out._t = []);
    for (const b of touched) ws[b] = 0;
    touched.length = 0;
    const addw = (b, w) => { if (ws[b] === 0) touched.push(b); ws[b] += w; };
    let best = null, bestD = 1e9;
    const ds = out._ds || (out._ds = []);
    ds.length = 0;
    for (const p of this.prims) {
      if (p.sub || p.noSkin) continue;
      if (x < p.bmin[0] || y < p.bmin[1] || z < p.bmin[2] || x > p.bmax[0] || y > p.bmax[1] || z > p.bmax[2]) continue;
      const d = this.dist(p, x, y, z);
      ds.push(p, d, p._t);
      if (d < bestD) { bestD = d; best = p; }
    }
    for (let i = 0; i < ds.length; i += 3) {
      const p = ds[i], d = ds[i + 1], t = ds[i + 2];
      const fall = (p.k * 0.6 + 0.004) * soft;
      const w = Math.exp(-Math.max(0, d - bestD) / fall) * p.w;
      if (w < 0.02) continue;
      if (p.bones.length === 1) addw(p.bones[0], w);
      else {
        let u = (t - p.t0) / Math.max(1e-6, p.t1 - p.t0); u = u < 0 ? 0 : u > 1 ? 1 : u * u * (3 - 2 * u);
        if (u < 1) addw(p.bones[0], w * (1 - u));
        if (u > 0) addw(p.bones[1], w * u);
      }
    }
    // top 4 by weight (insertion into a fixed 4-slot list; no allocation)
    const ob = out.bones || (out.bones = [0, 0, 0, 0]), ow = out.w || (out.w = [0, 0, 0, 0]);
    ob[0] = ob[1] = ob[2] = ob[3] = 0; ow[0] = ow[1] = ow[2] = ow[3] = 0;
    for (const b of touched) {
      const w = ws[b];
      if (w <= ow[3]) continue;
      let s = 3; while (s > 0 && ow[s - 1] < w) { ow[s] = ow[s - 1]; ob[s] = ob[s - 1]; s--; }
      ow[s] = w; ob[s] = b;
    }
    const sum = ow[0] + ow[1] + ow[2] + ow[3];
    if (sum > 0) for (let i = 0; i < 4; i++) ow[i] /= sum;
    else { ob[0] = best ? best.bones[0] : 0; ow[0] = 1; }
    return best;
  }

  // Surface nets polygonisation.
  // res: target cells across the bounding box "area" (vertex count ~ res^2)
  mesh(res) {
    const P = this.prims;
    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (const p of P) { if (p.sub) continue; for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], p.min[i] - p.k); mx[i] = Math.max(mx[i], p.max[i] + p.k); } }
    const ex = mx[0] - mn[0], ey = mx[1] - mn[1], ez = mx[2] - mn[2];
    const h = Math.sqrt(2 * (ex * ey + ey * ez + ez * ex)) / res;
    this.h = h;
    this._prep(h);
    for (let i = 0; i < 3; i++) { mn[i] -= h * 2; mx[i] += h * 2; }
    const nx = Math.ceil((mx[0] - mn[0]) / h) + 1, ny = Math.ceil((mx[1] - mn[1]) / h) + 1, nz = Math.ceil((mx[2] - mn[2]) / h) + 1;
    const N = nx * ny * nz, sxy = nx * ny;
    const F = new Float32Array(N).fill(1e3);
    // fill field primitive by primitive (bbox only)
    for (const p of P) {
      const i0 = Math.max(0, Math.floor((p.bmin[0] - mn[0]) / h)), i1 = Math.min(nx - 1, Math.ceil((p.bmax[0] - mn[0]) / h));
      const j0 = Math.max(0, Math.floor((p.bmin[1] - mn[1]) / h)), j1 = Math.min(ny - 1, Math.ceil((p.bmax[1] - mn[1]) / h));
      const k0 = Math.max(0, Math.floor((p.bmin[2] - mn[2]) / h)), k1 = Math.min(nz - 1, Math.ceil((p.bmax[2] - mn[2]) / h));
      const k = p.k, deep = p.sub ? -1e9 : -(k + h * 2.5);
      for (let kk = k0; kk <= k1; kk++) {
        const z = mn[2] + kk * h;
        for (let j = j0; j <= j1; j++) {
          const y = mn[1] + j * h;
          let idx = i0 + nx * j + sxy * kk;
          for (let i = i0; i <= i1; i++, idx++) {
            const f = F[idx];
            if (f < deep) continue; // deep inside: cannot change the surface
            const d = this.dist(p, mn[0] + i * h, y, z);
            if (p.sub) { if (-d > f) F[idx] = -d; }
            else if (k <= 0) { if (d < f) F[idx] = d; }
            else { const hh = Math.max(k - Math.abs(f - d), 0) / k; F[idx] = Math.min(f, d) - hh * hh * k * 0.25; }
          }
        }
      }
    }
    // cell vertices
    const cnx = nx - 1, cny = ny - 1, cnz = nz - 1;
    const cellV = new Int32Array(cnx * cny * cnz).fill(-1);
    const pos = [];
    const off = [0, 1, nx, nx + 1, sxy, sxy + 1, sxy + nx, sxy + nx + 1];
    const cx = [0, 1, 0, 1, 0, 1, 0, 1], cyy = [0, 0, 1, 1, 0, 0, 1, 1], cz = [0, 0, 0, 0, 1, 1, 1, 1];
    const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const v = new Float32Array(8);
    for (let k = 0; k < cnz; k++) for (let j = 0; j < cny; j++) for (let i = 0; i < cnx; i++) {
      const base = i + nx * j + sxy * k;
      let mask = 0;
      for (let c = 0; c < 8; c++) { v[c] = F[base + off[c]]; if (v[c] < 0) mask |= 1 << c; }
      if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (const [a, b] of E) {
        const va = v[a], vb = v[b];
        if ((va < 0) === (vb < 0)) continue;
        const t = va / (va - vb);
        sx += cx[a] + (cx[b] - cx[a]) * t; sy += cyy[a] + (cyy[b] - cyy[a]) * t; sz += cz[a] + (cz[b] - cz[a]) * t; n++;
      }
      cellV[i + cnx * j + cnx * cny * k] = pos.length / 3;
      pos.push(mn[0] + (i + sx / n) * h, mn[1] + (j + sy / n) * h, mn[2] + (k + sz / n) * h);
    }
    // quads across sign-changing grid edges
    const idx = [];
    const cid = (i, j, k) => cellV[i + cnx * j + cnx * cny * k];
    const quad = (a, b, c, d, flip) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (flip) { const t = b; b = d; d = t; }
      // shorter diagonal
      const dac = dist2(pos, a, c), dbd = dist2(pos, b, d);
      if (dac < dbd) idx.push(a, b, c, a, c, d); else idx.push(a, b, d, b, c, d);
    };
    for (let k = 1; k < cnz; k++) for (let j = 1; j < cny; j++) for (let i = 0; i < cnx; i++) {
      const p0 = F[i + nx * j + sxy * k], p1 = F[i + 1 + nx * j + sxy * k];
      if ((p0 < 0) === (p1 < 0)) continue;
      quad(cid(i, j - 1, k - 1), cid(i, j, k - 1), cid(i, j, k), cid(i, j - 1, k), p0 < 0);
    }
    for (let k = 1; k < cnz; k++) for (let j = 0; j < cny; j++) for (let i = 1; i < cnx; i++) {
      const p0 = F[i + nx * j + sxy * k], p1 = F[i + nx * (j + 1) + sxy * k];
      if ((p0 < 0) === (p1 < 0)) continue;
      quad(cid(i - 1, j, k - 1), cid(i - 1, j, k), cid(i, j, k), cid(i, j, k - 1), p0 < 0);
    }
    for (let k = 0; k < cnz; k++) for (let j = 1; j < cny; j++) for (let i = 1; i < cnx; i++) {
      const p0 = F[i + nx * j + sxy * k], p1 = F[i + nx * j + sxy * (k + 1)];
      if ((p0 < 0) === (p1 < 0)) continue;
      quad(cid(i - 1, j - 1, k), cid(i, j - 1, k), cid(i, j, k), cid(i - 1, j, k), p0 < 0);
    }
    // project onto the true surface + analytic-ish normals
    const vc = pos.length / 3;
    const P3 = new Float32Array(pos), N3 = new Float32Array(vc * 3);
    const g = [0, 0, 0], e = h * 0.3;
    const all = this.prims, near = [];
    for (let i = 0; i < vc; i++) {
      let x = P3[i * 3], y = P3[i * 3 + 1], z = P3[i * 3 + 2];
      // only primitives whose (padded) box holds this vertex can affect the four gradient taps
      near.length = 0;
      for (const p of all) if (!(x < p.bmin[0] || y < p.bmin[1] || z < p.bmin[2] || x > p.bmax[0] || y > p.bmax[1] || z > p.bmax[2])) near.push(p);
      this.prims = near;
      const d = this.grad(x, y, z, e, g);
      const s = Math.max(-h * 0.6, Math.min(h * 0.6, d));
      x -= g[0] * s; y -= g[1] * s; z -= g[2] * s;
      P3[i * 3] = x; P3[i * 3 + 1] = y; P3[i * 3 + 2] = z;
      N3[i * 3] = g[0]; N3[i * 3 + 1] = g[1]; N3[i * 3 + 2] = g[2];
    }
    this.prims = all;
    this.grid = { F, mn, nx, ny, nz, h };
    return { pos: P3, nrm: N3, idx, vcount: vc };
  }
}
function dist2(p, a, b) { const x = p[a * 3] - p[b * 3], y = p[a * 3 + 1] - p[b * 3 + 1], z = p[a * 3 + 2] - p[b * 3 + 2]; return x * x + y * y + z * z; }
