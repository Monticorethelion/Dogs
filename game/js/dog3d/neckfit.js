// Fits worn things to a dog's own neck and chest. The body mesh is cut into slices square to the neck, from just under
// the jaw down over the chest; each slice is a ring of radii around the neck's axis. Straps, bow ties, scarves and roll
// collars are laid on that measured surface, and are skinned like the coat under them, so they move with it.
import { THREE } from '../gfx/gfx.js';

const NA = 48, HEAD = new Set(['head', 'cheek', 'muzzle', 'chin', 'nose', 'gum', 'topknot', 'brow', 'lip', 'socket']), TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// -> { r(angle, down), at(angle, down, lift) -> [x, y, z], normal(angle), d0 (where a collar sits), R (mean radius there), height(p), angle(p), skin(points) }
// angle 0 is the front of the neck, positive to the dog's left; `down` is metres from the slice stack's origin toward the chest.
export function fitNeck(model) {
  const L = model.L; if (L.neckFit) return L.neckFit;
  const C = L.collar, axis = C.axis, H = L.withers, B = L.body, front = C.front[2] < 0 ? C.front.map(v => -v) : C.front, c = C.c;
  const P = model.geo.attributes.position.array, SI = model.geo.attributes.skinIndex.array, SW = model.geo.attributes.skinWeight.array, I = (model.idx ? model.idx[0] : model.geo.index).array;
  const top = 0.10 * H, step = 0.02 * H, NK = 28, rings = Array.from({ length: NK }, () => new Float32Array(NA)); // slice k lies `k * step - top` below the middle of the neck
  const isHead = B.TAGS.map(t => HEAD.has(t)), h = new Float32Array(B.vcount), near = [];
  for (let i = 0; i < B.vcount; i++) { h[i] = -((P[i * 3] - c[0]) * axis[0] + (P[i * 3 + 1] - c[1]) * axis[1] + (P[i * 3 + 2] - c[2]) * axis[2]); if (!isHead[B.vtag[i]] && h[i] > -top - step && h[i] < NK * step) near.push(i); }
  const put = (ring, x, y, z) => { const f = (y - c[1]) * front[1] + (z - c[2]) * front[2], r = Math.hypot(x - c[0], f), b = Math.round(Math.atan2(x - c[0], f) / TAU * NA + NA) % NA; if (r > ring[b]) ring[b] = r; };
  for (let t = 0; t < B.icount; t += 3) {
    const a = [I[t], I[t + 1], I[t + 2]]; if (isHead[B.vtag[a[0]]] || isHead[B.vtag[a[1]]] || isHead[B.vtag[a[2]]]) continue;
    const lo = Math.min(h[a[0]], h[a[1]], h[a[2]]), hi = Math.max(h[a[0]], h[a[1]], h[a[2]]);
    for (let k = Math.max(0, Math.ceil((lo + top) / step)); k < NK && k * step - top <= hi; k++) {
      const d = k * step - top; let q = null;
      for (let e = 0; e < 3; e++) {
        const i = a[e], j = a[(e + 1) % 3]; if ((h[i] - d) * (h[j] - d) > 0 || h[i] === h[j]) continue;
        const u = (d - h[i]) / (h[j] - h[i]), p = [0, 1, 2].map(m => P[i * 3 + m] + (P[j * 3 + m] - P[i * 3 + m]) * u);
        put(rings[k], ...p); if (q) for (const w of [0.33, 0.67]) put(rings[k], ...p.map((v, m) => v + (q[m] - v) * w)); q = p;
      }
    }
  }
  // gaps are bridged, then every ring is softened (a strap does not follow each hair)
  const gaps = rings.map((g) => {
    const have = [...g.keys()].filter(i => g[i] > 0); if (have.length < 4) return NA;
    for (let i = 0; i < NA; i++) if (!g[i]) { let a = 1, b = 1; while (!(g[(i - a + NA) % NA] > 0)) a++; while (!(g[(i + b) % NA] > 0)) b++; g[i] = -(g[(i - a + NA) % NA] * b + g[(i + b) % NA] * a) / (a + b); }
    for (let i = 0; i < NA; i++) g[i] = Math.abs(g[i]);
    const raw = g.slice(); for (let n = 0; n < 3; n++) { const s = g.slice(); for (let i = 0; i < NA; i++) g[i] = (s[(i + NA - 1) % NA] + 2 * s[i] + s[(i + 1) % NA]) / 4; } for (let i = 0; i < NA; i++) g[i] = Math.max(g[i], raw[i] * 0.985);
    return NA - have.length;
  });
  const mean = (g) => g.reduce((a, b) => a + b, 0) / NA;
  let k0 = -1, best = Infinity; for (let k = 2; k < 13; k++) if (gaps[k] < 4 && gaps[k - 1] < 8) { const m = mean(rings[k]) * (1 + 0.02 * Math.abs(k - 6)); if (m < best) { best = m; k0 = k; } } // the slimmest place under the jaw
  if (k0 < 0) k0 = 6;
  for (let k = k0 - 1; k >= 0; k--) if (gaps[k] >= 8) rings[k].set(rings[k + 1]);            // (above it the head begins)
  const r = (a, d) => {
    const u = ((a / TAU * NA) % NA + NA) % NA, i = Math.floor(u) % NA, j = (i + 1) % NA, f = u - Math.floor(u), v = clamp((d + top) / step, 0, NK - 1.001), k = Math.floor(v), g = v - k;
    return (rings[k][i] * (1 - f) + rings[k][j] * f) * (1 - g) + (rings[k + 1][i] * (1 - f) + rings[k + 1][j] * f) * g;
  };
  const normal = (a) => [Math.sin(a), Math.cos(a) * front[1], Math.cos(a) * front[2]];
  const at = (a, d, lift = 0) => { const n = normal(a), q = r(a, d) + lift; return [0, 1, 2].map(m => c[m] - axis[m] * d + n[m] * q); };
  const skin = (pts) => { // [[x, y, z], ..] -> the skin indices and weights of the coat nearest to each
    const si = [], sw = [];
    for (const p of pts) { let b = 0, m = Infinity; for (const i of near) { const x = P[i * 3] - p[0], y = P[i * 3 + 1] - p[1], z = P[i * 3 + 2] - p[2], q = x * x + y * y + z * z; if (q < m) { m = q; b = i; } } for (let k = 0; k < 4; k++) { si.push(SI[b * 4 + k]); sw.push(SW[b * 4 + k]); } }
    return { si, sw };
  };
  return (L.neckFit = { r, at, normal, axis, front, c, H, d0: k0 * step - top, R: mean(rings[k0]), h, skin, isHead: (i) => isHead[B.vtag[i]],
    boneAt: (p, defs) => { const { si, sw } = skin([p]), sum = {}; si.forEach((b, i) => { sum[b] = (sum[b] || 0) + sw[i]; }); return defs[Object.keys(sum).reduce((a, b) => (sum[a] >= sum[b] ? a : b))].name; }, // (what a hanging thing is tied to)
    angle: (x, y, z) => Math.atan2(x - c[0], (y - c[1]) * front[1] + (z - c[2]) * front[2]) });
}

// A closed band round the neck. shape: [[across -1..1, out 0..1], ..], a loop seen in cross section.
export function neckBand(nk, { d = nk.d0, half, thick, shape, lift = 0, n = 56, tile = half * 4 }) {
  const m = shape.length, pts = [], uv = [], idx = [], turns = Math.max(1, Math.round(TAU * nk.R / tile)); // (tile: how long one repeat of the pattern is)
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const a = i / n * TAU + Math.PI, [s, q] = shape[j % m]; pts.push(nk.at(a, d + s * half, lift + q * thick)); uv.push(i / n * turns, 0.5 + s * half / tile); }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  // it bends as one strap: each step round the neck moves with the coat under its middle, softened along the band
  const mid = nk.skin(Array.from({ length: n }, (_, i) => nk.at(i / n * TAU + Math.PI, d))), rows = Array.from({ length: n }, (_, i) => { const o = {}; for (let k = 0; k < 4; k++) o[mid.si[i * 4 + k]] = (o[mid.si[i * 4 + k]] || 0) + mid.sw[i * 4 + k]; return o; }), w = Math.round(n * 0.09), si = [], sw = [];
  for (let i = 0; i <= n; i++) {
    const o = {}; for (let q = -w; q <= w; q++) for (const [b, v] of Object.entries(rows[(i + q + n) % n])) o[b] = (o[b] || 0) + v * (w + 1 - Math.abs(q));
    const best = Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = best.reduce((a, b) => a + b[1], 0); while (best.length < 4) best.push([0, 0]);
    for (let j = 0; j <= m; j++) for (const [b, v] of best) { si.push(+b); sw.push(v / sum); }
  }
  const g = cloth(nk, pts, uv, idx, (m + 1) * n, { si, sw }); g.userData.ride = (a) => { const i = (((Math.round((a - Math.PI) / TAU * n) % n) + n) % n) * (m + 1) * 4; return { si: si.slice(i, i + 4), sw: sw.slice(i, i + 4) }; }; // (what moves the band at this angle)
  return g;
}
export const STRAP = [[-1, -0.6], [-1, 0.45], [-0.8, 1], [0.8, 1], [1, 0.45], [1, -0.6]], ROLL = Array.from({ length: 10 }, (_, i) => { const a = i / 10 * TAU; return [-Math.cos(a), 0.35 + 0.75 * Math.sin(a)]; });

// The scarf: a triangle that hangs from the neck and lies on the chest.
export function neckScarf(nk, { len, wide = 1.9, lift }) {
  const nu = 24, nv = 8, pts = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu * 2 - 1, a = u * wide, t = j / nv, e = 1 - Math.pow(Math.abs(u), 1.25), d = nk.d0 + t * len * e;
    // the cloth is taut: between the neck and its own hem it bridges hollows instead of sinking into them
    const r0 = nk.r(a, nk.d0), r1 = nk.r(a, nk.d0 + len * e), over = Math.max(0, r0 + (r1 - r0) * t - nk.r(a, d));
    pts.push(nk.at(a, d, lift * (0.6 + 0.8 * Math.sin(Math.PI * Math.min(1, t * 0.6))) + over + Math.sin(u * 9) * 0.004 * nk.H * t * e)); uv.push(u * 1.6, t * 1.6 * e);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  return cloth(nk, pts, uv, idx, 0);
}

function cloth(nk, pts, uv, idx, seam, bones) {
  const g = new THREE.BufferGeometry(), { si, sw } = bones || nk.skin(pts);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.length === pts.length * 2 ? uv : uv.flat(), 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setIndex(idx); g.computeVertexNormals();
  if (seam) { const N = g.attributes.normal, w = pts.length - seam; for (let j = 0; j < w; j++) { const v = new THREE.Vector3(N.getX(j) + N.getX(seam + j), N.getY(j) + N.getY(seam + j), N.getZ(j) + N.getZ(seam + j)).normalize(); N.setXYZ(j, v.x, v.y, v.z); N.setXYZ(seam + j, v.x, v.y, v.z); } } // (no crease where the band closes)
  return g;
}
