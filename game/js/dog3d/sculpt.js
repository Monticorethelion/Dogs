// The sculpted dogs: loads a breed's baked file (game/models/dogs/<breed>.dog, made by tools/dogmodel/bake.py) and turns
// it into the same kind of model that model.js builds: geometry, skeleton and layout. Every age of a breed shares its
// vertices, so a growing dog is a blend of its puppy, young, adult and senior shapes.
import { THREE } from '../gfx/gfx.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const lin = (c) => { c = clamp(c, 0, 1); return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export const SCULPTED = ['mutt', 'lab', 'corgi', 'shiba', 'dachshund', 'poodle', 'husky', 'beagle', 'pug', 'collie'];
const TYPES = { u1: Uint8Array, i1: Int8Array, u2: Uint16Array, i2: Int16Array };
const files = new Map(), loading = new Map();

export const hasSculpt = (breed) => files.has(breed);
// Fetch the files of these breeds (once). A breed that cannot be loaded keeps its old model.
export function loadSculpts(breeds = SCULPTED) {
  return Promise.all(breeds.filter(b => SCULPTED.includes(b)).map((b) => {
    if (!loading.has(b)) loading.set(b, fetch('models/dogs/' + b + '.dog').then(r => { if (!r.ok && r.status !== 0) throw new Error(r.status); return r.arrayBuffer(); }).then(buf => files.set(b, parse(buf)))
      .catch((e) => { loading.delete(b); console.warn('dog model ' + b + ' not loaded', e); }));
    return loading.get(b);
  }));
}
function parse(buf) {
  if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== 'DOG1') throw new Error('not a dog file');
  const n = new DataView(buf).getUint32(4, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), a = {};
  for (const [k, [off, len, t]] of Object.entries(H.arrays)) a[k] = new TYPES[t](buf, 8 + n + off, len);
  return { H, a };
}

// how much of each age's shape: puppy up to ~2 months, young around 7, adult from 12, then slowly senior
function ageMix(D) {
  const y = 0.6, p0 = 0.17, w = { puppy: 0, young: 0, adult: 0, senior: 0 };
  if (D.g < y) { const t = sm((D.g - p0) / (y - p0)); w.puppy = 1 - t; w.young = t; } else { const t = sm((D.g - y) / (1 - y)); w.young = 1 - t; w.adult = t; }
  w.senior = w.adult * D.sen; w.adult -= w.senior;
  return Object.entries(w).filter(([, v]) => v > 0);
}
const blend = (parts) => { // same-shaped numbers / arrays / objects, weighted
  const v = parts[0][0];
  if (typeof v === 'number') return parts.reduce((s, [x, k]) => s + x * k, 0);
  if (Array.isArray(v)) return v.map((_, i) => blend(parts.map(([x, k]) => [x[i], k])));
  return Object.fromEntries(Object.keys(v).map(i => [i, blend(parts.map(([x, k]) => [x[i], k]))]));
};
const scaled = (v, s) => (typeof v === 'number' ? v * s : Array.isArray(v) ? v.map(x => scaled(x, s)) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scaled(x, s)])));

// tail carriage of the sculpted breeds (radians: lift at the root, curl along the tail, lean to one side)
const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
const TAIL = { husky: { tailUp: 0.95, tailCurl: 2.5, tailSide: 0.35 }, lab: { tailUp: -0.02, tailCurl: 0.60 }, mutt: { tailUp: 0.55, tailCurl: 1.5, tailSide: 0.2 }, corgi: { tailUp: 0.1, tailCurl: 0 },
  shiba: { tailUp: 1.15, tailCurl: 4.2, tailSide: 0.5 }, dachshund: { tailUp: -0.05, tailCurl: 0.5 }, poodle: { tailUp: 0.35, tailCurl: 0.1 }, beagle: { tailUp: 0.55, tailCurl: 0.55 },
  pug: { tailUp: 1.15, tailCurl: 6.0, tailSide: 0.6 }, collie: { tailUp: -0.12, tailCurl: 1.5 } };
// natural coat colours the catalogue's bright ones lean toward (last number: how far)
const TINT = { lab: [0.955, 0.79, 0.56, 0.55], poodle: [1.0, 0.955, 0.865, 0.75], dachshund: [0.60, 0.34, 0.19, 0.8], corgi: [0.80, 0.58, 0.36, 0.4], shiba: [0.80, 0.54, 0.31, 0.4], beagle: [0.72, 0.47, 0.26, 0.45], mutt: [0.76, 0.56, 0.38, 0.3], collie: [0.66, 0.42, 0.25, 0.35], pug: [0.90, 0.78, 0.60, 0.5] };
// which marks the coat shader draws on the face (see faceMask in coat3d.js), and how wide a blaze is
const FACE = { mask: { husky: 1, shiba: 2, pug: 5 }, blaze: 3, tricolor: 3, collar: 3, tan: 4, socks: 6 }, BLAZE = { corgi: 0.030, beagle: 0.034, collie: 0.040 };

export function buildSculpt(D0) {
  const t0 = performance.now(), { H, a } = files.get(D0.breed), mix = ageMix(D0);
  const U = blend(mix.map(([k, w]) => [H.layout[k], w])), h = U.H, n = H.verts;       // U: layout in withers heights
  const D = { ...D0, sc: h, legR: U.legR, paw: U.paw, look: { ...D0.look, ...TAIL[D0.breed], fluffBum: false }, sculpt: true };
  const L = scaled(U, h);
  Object.assign(L, { H: h, earType: H.ear === 'fold' ? 'fold' : D.earType, NT: 8, tailDir: U.tailDir, nDir: U.nDir, jawK: 0.66, tailCurly: false, tailTight: H.breed === 'pug', sculpt: true });
  L.collar.axis = U.collar.axis; L.collar.front = U.collar.front.map(v => -v);
  L.tailR = { r: U.tailRad, rMax: U.tailRad }; delete L.tailRad;
  L.tongue.ty = 0; L.tongue.tz0 = 0; L.tongue.slide = L.tongue.tl * (D0.breed === 'pug' ? 0.72 : 0.46); L.tongue.lift = L.tongue.tt * (D0.breed === 'pug' ? 1.7 : 3.1);
  L.front = [L.front, mirrorAll(L.front)]; L.hind = [L.hind, mirrorAll(L.hind)];
  const ep = L.ears; L.ears = ['L', 'R'].map((s, i) => ({ n: s, s: i ? -1 : 1, base: i ? mirror(ep[0]) : ep[0], pts: i ? ep.map(mirror) : ep, wAx: [0, 0, 1] }));
  const m = U.eye.M, col = (j) => [m[0][j], m[1][j], m[2][j]], ex = col(0), ey = col(1), ef = col(2);
  L.re = L.eye.r; L.lidOpen = U.eye.open;
  L.eyes = [{ c: L.eye.c, x: ex, y: ey, f: ef, s: 1 }, { c: mirror(L.eye.c), x: [ex[0], -ex[1], -ex[2]], y: mirror(ey), f: mirror(ef), s: -1 }];
  const plain0 = D.pattern === 'solid', pal = { ...D.pal }, brown = plain0 && pal.base[0] > pal.base[2] * 1.5 && lum(pal.base) < (D0.breed === 'poodle' ? 0.62 : 0.5), choc = brown && D0.breed !== 'dachshund', tint = TINT[D0.breed];     // (a brown retriever or poodle: brown nose)
  if (choc) pal.base = D0.breed === 'lab' ? mixc(pal.base, [0.24, 0.15, 0.115], 0.5) : mixc(pal.base, [0.50, 0.33, 0.22], 0.4); else if (pal.dark) pal.base = mixc(pal.base, [0.34, 0.33, 0.36], 0.12);
  else if (tint) pal.base = mixc(pal.base, tint, tint[3]);
  if (D.pattern === 'tan') pal.acc = mixc(pal.acc, [0.66, 0.42, 0.26], 0.6);
  if (D0.breed === 'pug') pal.acc = mixc(pal.acc, [0.30, 0.25, 0.22], 0.65);                          // (a soft charcoal mask: nose and mouth stay readable)
  L.lidCol = [[pal.base, pal.base], [pal.base, pal.base]].map(p => p.map(c => c.map(lin)));

  // skeleton
  const boneDefs = H.bones.map(([name, parent]) => ({ name, parent })), B = {}, rest = L.rest; delete L.rest;
  boneDefs.forEach((b, i) => { B[b.name] = i; });

  // shape
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), furD = new Float32Array(n * 4), ao = new Float32Array(n);
  for (const [k, w] of mix) {
    const p = a['pos_' + k], q = a['nrm_' + k], f = a['fur_' + k], o = a['ao_' + k], s = H.half / 32767 * w * h, mid = H.mid * w * h;
    for (let i = 0; i < n * 3; i++) { pos[i] += p[i] * s + mid; nrm[i] += q[i] * w / 127; }
    for (let i = 0; i < n * 4; i++) furD[i] += f[i] * w / 127 * (i % 4 === 3 ? H.furMax * h : 1);
    for (let i = 0; i < n; i++) ao[i] += o[i] * w / 255;
  }
  for (let i = 0; i < n * 3; i += 3) { const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1; nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l; }

  // colours
  const color = new Float32Array(n * 3), colB = new Float32Array(n * 4), aux = new Float32Array(n * 3);
  const M = {}; for (const k in a) if (k[1] === '_' && k[0] === 'm') M[k.slice(2)] = a[k];
  const [ear0, ear1] = H.earVerts;
  const plain = D.pattern === 'solid', dark = pal.dark, tags = H.tags, MZ = tags.indexOf('muzzle'), CH = tags.indexOf('chin'), HD = tags.indexOf('head'), CK = tags.indexOf('cheek');
  const light = plain ? mixc(pal.base, dark ? [0.36, 0.29, 0.25] : [1, 0.965, 0.9], dark ? 0.35 : D0.breed === 'dachshund' ? 0.16 : choc && D0.breed === 'poodle' ? 0.22 : 0.62) : mixc(pal.base, [1, 1, 1], 0.12), deep = mixc(pal.base, dark ? [0.05, 0.035, 0.03] : [0.35, 0.2, 0.1], plain ? 0.3 : 0.28);
  const nose = choc ? [0.29, 0.17, 0.135] : [0.15, 0.128, 0.132];
  const PARTS = [['inner', mixc([0.90, 0.74, 0.68], plain ? pal.base : pal.acc, dark ? 0.55 : 0.45), 0], ['pad', dark ? [0.16, 0.12, 0.115] : D0.g < 0.4 ? [0.55, 0.36, 0.35] : [0.27, 0.20, 0.195], 0.15], ['lip', dark ? [0.1, 0.075, 0.07] : [0.33, 0.21, 0.19], 0.2], ['rim', dark ? [0.085, 0.06, 0.055] : [0.16, 0.115, 0.10], 0.3], ['gum', [0.62, 0.27, 0.29], 0.7],
    ['tongue', [0.88, 0.45, 0.48], 0.72], ['tooth', [0.96, 0.94, 0.87], 0.7], ['claw', mixc(dark ? [0.13, 0.1, 0.1] : [0.40, 0.33, 0.30], plain ? pal.base : pal.acc, dark ? 0.1 : 0.22), 0.4]];
  for (let i = 0; i < n; i++) {
    let c = mixc(pal.base, light, M.light[i] / 255); c = mixc(c, deep, M.dark[i] / 255);
    let b = pal.acc, g = 0; const t = a.tag[i];
    if (D.sen > 0) { const gr = (t === MZ || t === CH || t === HD || t === CK ? 0.3 + 0.65 * M.light[i] / 255 : 0) * D.sen; if (gr) { c = mixc(c, pal.grey, gr); b = mixc(b, pal.grey, gr); } }
    for (const [k, col2, gl] of PARTS) { const w = M[k][i] / 255; if (w) { c = mixc(c, col2, w); b = mixc(b, col2, w); g += (gl - g) * w; } }
    const o = 0.42 + 0.58 * ao[i];
    for (let k = 0; k < 3; k++) { color[i * 3 + k] = lin(c[k]) * o; colB[i * 4 + k] = lin(b[k]) * o; }
    colB[i * 4 + 3] = plain ? 0 : (D.pattern === 'chest' ? M.mask2 : M.mask)[i] / 255; aux[i * 3] = g; aux[i * 3 + 1] = D.pattern === 'tricolor' ? M.sad[i] / 255 : 0; aux[i * 3 + 2] = i >= ear0 && i < ear1 ? 0 : 1;
  }

  const geo = new THREE.BufferGeometry(), at = (k, arr, s, norm) => geo.setAttribute(k, new THREE.BufferAttribute(arr, s, !!norm));
  at('position', pos, 3); at('normal', nrm, 3); at('color', color, 3); at('colB', colB, 4); at('aux', aux, 3); at('furD', furD, 4); at('skinIndex', a.skinIndex, 4);
  const sw = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) sw[i] = a.skinWeight[i] / 255; at('skinWeight', sw, 4);
  const idx = [a.index, a.index1, a.index2].map(x => new THREE.BufferAttribute(x, 1));
  geo.setIndex(idx[D.lod ? 1 : 0]); geo.computeBoundingSphere(); geo.computeBoundingBox();

  // the fur: the same skin drawn again in thin layers, only where hair grows
  const fi = furIndex(H, a), shell = new THREE.InstancedBufferGeometry();
  for (const k in geo.attributes) shell.setAttribute(k, geo.attributes[k]);
  shell.setIndex(fi[D.lod ? 1 : 0]); shell.boundingSphere = geo.boundingSphere; shell.boundingBox = geo.boundingBox;
  const NS = 16, lay = new Float32Array(NS); for (let i = 0; i < NS; i++) lay[i] = i; shell.setAttribute('aShell', new THREE.InstancedBufferAttribute(lay, 1));

  const eyeGeo = eyeballs(L, B), hlGeo = null;
  const fm = FACE[D.pattern]; L.headP = [...U.head, (fm && typeof fm === 'object' ? fm[D0.breed] : fm) || 0]; L.lidK = D0.breed === 'pug' ? 0.45 : D0.breed === 'husky' ? 0.8 : dark ? 0.35 : D.pattern === 'solid' ? 0.1 : 0; L.blaze = BLAZE[D0.breed] || 0.03; L.curl = D.fur === 'curly' ? 1 : 0; L.sadC = pal.saddle.map(lin); L.eyeP = U.eyeP; L.phil = U.phil; L.noseP = U.nose; L.smile = U.smile; L.noseC = nose.map(lin); L.sheen = dark ? 2.2 : choc ? 0.9 : 0.5; L.withers = h; L.length = L.noseTip[2] - (L.zR - L.rRz);
  L.body = { vcount: H.bodyVerts, icount: H.groups.body[1] * 3, vtag: a.tag, TAGS: tags };
  // (how far out the haunch reaches, standing: a lying dog tucks a wide one in against its body)
  const ti = H.bones.map(b => /^(thigh|hip|knee)L$/.test(b[0])); L.haunch = 0;
  for (let i = 0; i < H.bodyVerts; i++) { let w = 0; for (let j = 0; j < 4; j++) if (ti[a.skinIndex[i * 4 + j]]) w += a.skinWeight[i * 4 + j]; if (w > 153) L.haunch = Math.max(L.haunch, pos[i * 3]); }
  L.tuckIn = Math.max(0, L.haunch * 1.23 - Math.max(L.cRx * 1.1, 0.28 * L.withers));
  L.tailV = { v0: H.bodyVerts, tf: 0.12, t: Array.from({ length: 21 * 14 + 1 }, (_, i) => Math.min(1, -0.1 + 1.1 * Math.floor(i / 14) / 20)) };
  L.tris = a.index.length / 3 + eyeGeo.index.count / 3; L.furTris = fi[0].count / 3; L.bodyTris = L.body.icount / 3; L.buildMs = performance.now() - t0;
  return { geo, idx, furIdx: fi, eyeGeo, hlGeo, shell, boneDefs, B, rest, L, D };
}

const mirror = (p) => [-p[0], p[1], p[2]];
const mirrorAll = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, mirror(v)]));

const furIdx = new Map();
function furIndex(H, a) {                                                            // for each triangle list: the part of it that grows hair
  let r = furIdx.get(H.breed); if (r) return r;
  const f = a.fur_adult, bare = 0.0016 / H.furMax * 127;
  r = [a.index, a.index1, a.index2].map((src) => {
    const out = [];
    for (let t = 0; t < src.length; t += 3) if (f[src[t] * 4 + 3] > bare && f[src[t + 1] * 4 + 3] > bare && f[src[t + 2] * 4 + 3] > bare) out.push(src[t], src[t + 1], src[t + 2]);
    return new THREE.BufferAttribute(new Uint16Array(out), 1);
  });
  furIdx.set(H.breed, r); return r;
}

function eyeballs(L, B) {
  const pos = [], nrm = [], el = [], si = [], sw = [], idx = [], nu = 22, nv = 9;     // only the front of the ball can ever be seen
  for (const [i, e] of L.eyes.entries()) {
    const v0 = pos.length / 3, b = B[i ? 'eyeR' : 'eyeL'], cs = Math.cos(0.44), sn = Math.sin(0.44) * (i ? 1 : -1);  // the pupil looks a little more forward than the socket
    for (let j = 0; j <= nv; j++) for (let k = 0; k <= nu; k++) {
      const th = j / nv * 1.75, ph = k / nu * Math.PI * 2, x = Math.sin(th) * Math.cos(ph), y = Math.sin(th) * Math.sin(ph), z = Math.cos(th);
      const d = [0, 1, 2].map(q => e.x[q] * x + e.y[q] * y + e.f[q] * z), r = L.re * (1 + 0.03 * Math.max(0, 1 - (th / 0.75) ** 2));  // (a slightly domed cornea)
      pos.push(...d.map((v, q) => e.c[q] + v * r)); nrm.push(...d); el.push(x * cs - z * sn, y, x * sn + z * cs, i); si.push(b, 0, 0, 0); sw.push(1, 0, 0, 0);
    }
    for (let j = 0; j < nv; j++) for (let k = 0; k < nu; k++) { const p = v0 + j * (nu + 1) + k, q = p + nu + 1; if (j) idx.push(p, q, p + 1); idx.push(p + 1, q, q + 1); }
  }
  const g = new THREE.BufferGeometry(), at = (k, a, s) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
  at('position', pos, 3); at('normal', nrm, 3); at('eyeL', el, 4); at('skinWeight', sw, 4); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setIndex(idx); g.computeBoundingSphere();
  return g;
}
