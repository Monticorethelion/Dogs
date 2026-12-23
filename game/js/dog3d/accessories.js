// Worn items in 3D: dog.accessory (neck slot: collar, bandana, bow tie, sweater, charms) and dog.headwear
// (head slot: party hat, beanie, sun hat, crown/tiara, hair bow). Simple soft shapes parented to bones so they
// follow the rig; sweaters are a skinned shell copied from the body surface. Charms swing on a spring.
import { THREE } from '../gfx/gfx.js';
import { ITEMS } from '../data/items.js';
import { itemMesh, disposeItem } from '../shop3d/items3d.js';
import { fitNeck, neckBand, neckScarf, STRAP, ROLL } from './neckfit.js';

const texCache = new Map();
function patternTex(pattern, c1, c2) {
  const key = pattern + c1 + c2;
  let e = texCache.get(key);
  if (e) { e.refs++; return e; }
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const x = cv.getContext('2d');
  x.fillStyle = c1; x.fillRect(0, 0, 64, 64);
  x.fillStyle = c2; x.strokeStyle = c2;
  if (pattern === 'dots') { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.beginPath(); x.arc(8 + i * 16 + (j % 2) * 8, 8 + j * 16, 3.2, 0, 7); x.fill(); } }
  else if (pattern === 'stripes') { for (let i = 0; i < 4; i++) x.fillRect(0, i * 16, 64, 7); }
  else if (pattern === 'gingham') { x.globalAlpha = 0.55; for (let i = 0; i < 4; i++) { x.fillRect(i * 16, 0, 8, 64); x.fillRect(0, i * 16, 64, 8); } x.globalAlpha = 1; }
  else if (pattern === 'stars') { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) star(x, 11 + i * 21 + (j % 2) * 10, 11 + j * 21, 4.5); }
  else if (pattern === 'snow') { x.lineWidth = 2; x.lineCap = 'round'; for (const [a, b] of [[16, 16], [48, 48]]) for (let i = 0; i < 6; i++) { const t = i * Math.PI / 3, c = Math.cos(t), s = Math.sin(t); x.beginPath(); x.moveTo(a, b); x.lineTo(a + c * 11, b + s * 11); for (const q of [0.7, -0.7]) { x.moveTo(a + c * 6, b + s * 6); x.lineTo(a + Math.cos(t + q) * 10, b + Math.sin(t + q) * 10); } x.stroke(); } }
  else if (pattern === 'cable') { // rows of small stitches between twisted cables
    x.lineCap = 'round'; x.lineWidth = 1.6; x.globalAlpha = 0.5; for (const a of [36, 43, 50, 57]) for (let j = 0; j < 8; j++) { x.beginPath(); x.moveTo(a - 2.6, j * 8); x.lineTo(a, j * 8 + 4); x.lineTo(a + 2.6, j * 8); x.stroke(); }
    x.globalAlpha = 0.45; x.fillRect(2, 0, 27, 64); x.globalAlpha = 1; const rope = (q, w, c) => { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); for (let y = -2; y <= 66; y += 2) x.lineTo(15.5 + q * 6.5 * Math.cos(y / 64 * Math.PI * 4), y); x.stroke(); };
    for (const q of [1, -1]) { rope(q, 10, c2); rope(q, 7.5, c1); } for (let j = 0; j < 4; j++) { const y = j * 16 + 8, s = j % 2 ? -1 : 1; x.strokeStyle = c1; x.lineWidth = 7.5; x.beginPath(); x.moveTo(15.5 - s * 5, y - 5); x.lineTo(15.5 + s * 5, y + 5); x.stroke(); }
  } else if (pattern === 'floral') { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) flower(x, 11 + i * 21 + (j % 2) * 10, 11 + j * 21, c2); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  e = { t, refs: 1, key }; texCache.set(key, e);
  return e;
}
function star(x, cx, cy, r) { x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } x.fill(); }
function flower(x, cx, cy, c) { x.fillStyle = '#ffffff'; for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; x.beginPath(); x.arc(cx + Math.cos(a) * 3.2, cy + Math.sin(a) * 3.2, 2.6, 0, 7); x.fill(); } x.fillStyle = '#ffd34d'; x.beginPath(); x.arc(cx, cy, 2, 0, 7); x.fill(); x.fillStyle = c; }

// How each hat sits. s: size, in skull widths; r: tilt; in: how wide the hat is inside at its rim, as a share of its size
// (it sinks down over the skull until it is as wide as that); z: how far forward of the middle of the skull.
const HEADWEAR = {
  party: { s: 0.74, in: 0.3, r: [0.1, 0, -0.1], z: 0.06 }, beanie: { snug: true, s: 1.02, in: 0.425, r: [-0.2, 0, 0.05], z: 0 }, straw: { s: 1.32, in: 0.29, r: [0.04, -0.2, -0.08], z: 0.05 },
  crown: { s: 0.66, in: 0.4, r: [0.06, 0, -0.08], z: 0.05 }, bow: { s: 0.56, r: [-0.05, 0, -0.12], z: 0.2 },
};
const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hexN = (h) => parseInt(String(h || '#888888').replace('#', ''), 16);

export function buildAccessories(dog, model, bones, skeleton, bindMatrix, opts = {}) {
  const L = model.L, B = model.B;
  const disposables = [], meshes = [], swings = [], models = [];
  const ids = [opts.headwear !== undefined ? opts.headwear : dog.headwear, opts.accessory !== undefined ? opts.accessory : dog.accessory];
  const texs = [];
  const mat = (c, o = {}) => { const m = new THREE.MeshStandardMaterial({ color: o.map ? 0xffffff : hexN(c), roughness: o.rough ?? 0.75, metalness: o.metal ?? 0, map: o.map || null, side: o.side || THREE.FrontSide, vertexColors: !!o.vc }); disposables.push(m); return m; };
  const geo = (g) => { disposables.push(g); return g; };
  const at = (boneName, obj, worldRestPos) => {
    const b = bones[B[boneName]]; const r = model.rest[boneName];
    obj.position.set(worldRestPos[0] - r[0], worldRestPos[1] - r[1], worldRestPos[2] - r[2]);
    b.add(obj); meshes.push(obj); return obj;
  };
  const hR = L.hR;
  const neckItems = [], headItems = [];
  for (const id of ids) {
    const it = id && ITEMS[id];
    if (!it || it.kind !== 'accessory') continue;
    if (it.slot === 'head') headItems.push({ ...it, id }); else neckItems.push(it);
  }
  // ---------- special-needs gear (opts.gear: the foster centre's portraits and ceremonies) ----------
  if (opts.gear && dog.need) needGear(dog.need, { L, nk: fitNeck(model), at, mat, geo, rest: model.rest });
  // ---------- neck ----------
  const nk = fitNeck(model), H = L.withers, R = nk.R, skins = [], soft = [];
  const half = clamp(R * 0.17, 0.018 * H, 0.034 * H), thick = 0.011 * H, lift = 0.004 * H; // a strap: half its width, how thick, how far off the skin
  const worn = (g, m) => { const o = new THREE.SkinnedMesh(geo(g), m); o.bind(skeleton, bindMatrix); o.frustumCulled = false; if (opts.parent) opts.parent.add(o); skins.push(o); meshes.push(o); return o; };
  const tied = (group, p, { si, sw }) => { // a knot or a bow: moves exactly as the band it is tied to
    group.position.set(...p); group.updateMatrixWorld(true);
    group.traverse((o) => { if (!o.isMesh) return; const g = o.geometry.clone().applyMatrix4(o.matrixWorld), n = g.attributes.position.count; g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: n * 4 }, (_, i) => si[i % 4]), 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => sw[i % 4]), 4)); worn(g, o.material); });
  };
  const front = new THREE.Vector3(...nk.normal(0));
  const hang = (d, out) => { const p = nk.at(0, d, out); return { p, bone: nk.boneAt(p, model.boneDefs) }; };
  for (const it of neckItems) {
    const print = it.style === 'sweater' ? { stars: 'snow', solid: 'cable' }[it.pattern] || it.pattern : it.pattern, pat = print && print !== 'solid' ? patternTex(print, it.color, it.color2) : null;
    if (pat) texs.push(pat);
    let drop = lift + thick; // how far out a charm hangs
    if (it.style === 'collar' || it.style === 'charm') {
      if (pat) pat.t.repeat.set(1, 1);
      worn(neckBand(nk, { half, thick, shape: STRAP, lift }), mat(it.color, { map: pat && pat.t, rough: 0.6 })); soft.push([nk.d0, half * 1.5, half * 1.6]);
      const metal = mat(it.color2 && !pat ? it.color2 : '#f2c14e', { metal: 0.7, rough: 0.3 }), h = hang(nk.d0 + half * 0.7, lift + thick * 1.1), piv = new THREE.Object3D(), r = clamp(R * 0.2, 0.028 * H, 0.042 * H);
      at(h.bone, piv, h.p); swings.push({ o: piv, x: 0, z: 0, vx: 0, vz: 0 });
      const ring = new THREE.Mesh(geo(new THREE.TorusGeometry(r * 0.34, r * 0.09, 6, 14)), metal); ring.position.set(0, -r * 0.2, r * 0.12); ring.rotation.y = 1.2; piv.add(ring);
      if (!it.charm) { const tag = new THREE.Mesh(geo(new THREE.CylinderGeometry(r, r, r * 0.2, 20)), metal); tag.position.set(0, -r * 1.45, r * 0.18); tag.rotation.x = Math.PI / 2; piv.add(tag); }
    }
    if (it.style === 'bandana') { // a folded band, a triangle over the chest, and the knot at the back
      if (pat) pat.t.repeat.set(1, 1);
      const m = mat(it.color, { map: pat ? pat.t : null, side: THREE.DoubleSide, rough: 0.85 }), len = clamp(R * 1.75, 0.2 * H, 0.34 * H);
      const band = neckBand(nk, { half: half * 1.05, thick: thick * 1.5, shape: ROLL, lift }); worn(band, m); worn(neckScarf(nk, { len, lift: lift + thick }), m);
      soft.push([nk.d0, half * 1.6, half * 1.6], [nk.d0 + len * 0.5, len * 0.5, len * 0.12, 1.75]);
      const p = nk.at(Math.PI, nk.d0, lift + thick * 1.4), ball = geo(new THREE.SphereGeometry(half * 1.25, 12, 9)), g = new THREE.Group(), kn = new THREE.Mesh(ball, m); kn.scale.set(1.15, 0.8, 0.9); g.add(kn);
      for (const x of [-1, 1]) { const e = new THREE.Mesh(ball, m); e.scale.set(1.5, 0.28, 0.75); e.position.set(x * half * 1.7, -half * 0.25, -half * 0.35); e.rotation.set(0.2, x * 0.35, x * -0.35); g.add(e); }
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...nk.normal(Math.PI))); tied(g, p, band.userData.ride(Math.PI)); drop = lift + thick * 2.4;
    }
    if (it.style === 'bow') {
      if (pat) pat.t.repeat.set(1, 1);
      const band = neckBand(nk, { half: half * 0.8, thick, shape: STRAP, lift }); worn(band, mat(it.color, { rough: 0.6 })); soft.push([nk.d0, half * 1.4, half * 1.6]);
      const s = clamp(R * 1.0, 0.13 * H, 0.2 * H), g = bowGroup(it, s, mat, geo, pat); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, front.y * 0.6, front.z).normalize()); tied(g, nk.at(0, nk.d0 + half * 0.4, lift + thick + s * 0.12), band.userData.ride(0));
    }
    if (it.style === 'sweater') {
      const m = sweaterMesh(it, model, nk, skeleton, bindMatrix, geo, mat, pat && pat.t);
      if (m) { meshes.push(m); opts.parent && opts.parent.add(m); }
      const w = clamp(R * 0.2, 0.026 * H, 0.045 * H), roll = neckBand(nk, { d: nk.d0 + w * 0.3, half: w, thick: w * 0.95, shape: ROLL, lift: 0.012 * H, n: 132 });
      { const p = roll.attributes.position, n = roll.attributes.normal, k = ROLL.length + 1; for (let i = 0; i < p.count; i++) { const q = (Math.floor(i / k) % 3 === 0 ? -0.0045 : 0.001) * H; p.setXYZ(i, p.getX(i) + n.getX(i) * q, p.getY(i) + n.getY(i) * q, p.getZ(i) + n.getZ(i) * q); } roll.computeVertexNormals(); }  // (ribbed)
      worn(roll, mat('#' + new THREE.Color(hexN(it.color)).multiplyScalar(0.84).getHexString(), { rough: 0.95 })); soft.push([nk.d0, w * 1.5, w * 1.2]); drop = 0.012 * H + w * 1.3;
    }
    const ch = it.charm || (it.style === 'charm' ? (it.charmShape || 'shell') : null);
    if (ch) {
      const h = hang(nk.d0 + half * 0.7, drop), piv = new THREE.Object3D(); at(h.bone, piv, h.p);
      const s = clamp(R * 0.6, 0.08 * H, 0.13 * H), g = charmShape(ch, s, mat, geo, it); g.position.set(0, -s * 0.5, s * 0.1); piv.add(g);
      swings.push({ o: piv, x: 0, z: 0, vx: 0, vz: 0 });
    }
  }
  // ---------- head ----------
  const hats = [];
  for (const it of headItems) { // the very model the shop sells, sized to this head
    const w = HEADWEAR[it.style === 'bow' ? 'bow' : it.hat]; if (!w) continue;
    const m = itemMesh(it.id), f = seatHat(model, w); m.scale.set(f.size, f.size, f.size * f.long); m.rotation.set(...w.r); models.push(m); at('head', m, f.p); if (f.under) hats.push(f.under);
  }
  // Textured pieces cast no shadow: three's shared shadow-depth material keeps a reference to the last map it saw,
  // which would re-upload (leak) a pattern texture after the outfit is disposed. The body under them casts anyway.
  for (const m of meshes) m.traverse(o => { if (o.isMesh) { o.castShadow = !o.material.map; o.userData.region = 'collar'; } });
  return {
    meshes, fur: flattened(model, nk, soft, neckItems.some(i => i.style === 'sweater'), hats),
    update(dt, acc) {
      // acc: neck acceleration in dog space -> charms swing (spring)
      for (const s of swings) {
        const k = 90, c = 7;
        s.vx += (-k * s.x - c * s.vx + (acc ? acc.z * 4 : 0)) * dt; s.vz += (-k * s.z - c * s.vz - (acc ? acc.x * 4 : 0)) * dt;
        s.x += s.vx * dt; s.z += s.vz * dt;
        s.x = Math.max(-0.9, Math.min(0.9, s.x)); s.z = Math.max(-0.9, Math.min(0.9, s.z));
        s.o.rotation.set(s.x, 0, s.z);
      }
    },
    dispose() {
      for (const m of meshes) { if (m.parent) m.parent.remove(m); }
      for (const m of models) disposeItem(m);
      for (const d of disposables) d.dispose();
      for (const t of texs) { if (--t.refs <= 0) { t.t.dispose(); texCache.delete(t.key); } }
    },
  };
}

// Where a hat rests on this skull: slices square to the hat, from the crown down, until the skull fills the hat's rim.
function seatHat(model, w) {
  const L = model.L, B = L.body, P = model.geo.attributes.position.array, F = model.geo.attributes.furD, skull = new Set(['head', 'brow', 'topknot'].map(t => B.TAGS.indexOf(t))), hR = L.hR, up = [Math.cos(w.r[0]), Math.sin(w.r[0])], n = 26, step = hR * 0.05;
  const zc = L.Hc[2], x = new Float32Array(n), z0 = new Float32Array(n).fill(Infinity), z1 = new Float32Array(n).fill(-Infinity), H = (i) => (P[i * 3 + 1] - L.Hc[1]) * up[0] + (P[i * 3 + 2] - zc) * up[1]; let top = -Infinity, wide = 0;
  for (let i = 0; i < B.vcount; i++) if (skull.has(B.vtag[i])) { const h = H(i); if (h > top) top = h; }
  for (let i = 0; i < B.vcount; i++) if (skull.has(B.vtag[i])) {
    const k = Math.floor((top - H(i)) / step); if (k < 0 || k >= n) continue; const z = (P[i * 3 + 2] - zc) * up[0] - (P[i * 3 + 1] - L.Hc[1]) * up[1], fur = F ? F.array[i * 4 + 3] * 0.3 : 0;
    x[k] = Math.max(x[k], Math.abs(P[i * 3]) + fur); z0[k] = Math.min(z0[k], z); z1[k] = Math.max(z1[k], z);
  }
  for (let k = 1; k < n; k++) { x[k] = Math.max(x[k], x[k - 1]); z0[k] = Math.min(z0[k], z0[k - 1]); z1[k] = Math.max(z1[k], z1[k - 1]); }
  wide = x[Math.round(hR * 0.9 / step)];
  const ear = L.ears[0].base ? Math.abs(L.ears[0].base[0]) : hR, pricked = L.earType !== 'fold' && L.ears[0].pts.at(-1)[1] > L.ears[0].base[1];
  if (pricked && w.snug) wide = clamp(ear * 1.35, wide * 0.78, wide);   // (upright ears: a cap sits between them)
  const size = wide * 2 * w.s, rim = w.in ? size * w.in : 0; let d = 0; if (rim) while (d < n - 1 && x[d + 1] < rim) d++;
  const h = top - d * step - (rim ? step * 2.4 : step * 3.6), mid = (d ? (z0[d] + z1[d]) / 2 : 0) + w.z * hR, long = d ? clamp((z1[d] - z0[d]) / 2 / x[d], 1, 1.15) : 1;
  return { size, long, p: [0, L.Hc[1] + h * up[0] - mid * up[1], zc + h * up[1] + mid * up[0]],
    under: rim && ((px, py, pz) => { const q = (py - L.Hc[1]) * up[0] + (pz - zc) * up[1] - h, r = Math.hypot(px, ((pz - zc) * up[0] - (py - L.Hc[1]) * up[1] - mid) / long); return Math.min(q + step, rim * 1.12 - r); }) };
}

// The coat lies flat under a strap, a scarf or a knit: this dog's own copy of the fur lengths. soft: [[where, how wide, how gently it ends, how far round], ..]
function flattened(model, nk, soft, knit, hats) {
  const src = model.geo.attributes.furD; if (!src || !(soft.length || knit || hats.length)) return null;
  const f = src.array.slice(), P = model.geo.attributes.position.array, cut = knit && knitCut(model, nk), sm = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  for (let i = 0; i < nk.h.length; i++) {
    let k = 1; const d = nk.h[i];
    for (const [c, w, e, round] of soft) { let q = sm((Math.abs(d - c) - w) / e + 1); if (round && q < 1) { const a = Math.abs(nk.angle(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])) / round, reach = 1 - clamp((d - nk.d0) / (w * 2), 0, 1); q = Math.max(q, sm((a - reach) / 0.15 + 1)); } k = Math.min(k, q); }
    if (cut) k = Math.min(k, sm(1 - (cut(i) + 0.006 * nk.H) / (0.02 * nk.H)));
    if (nk.isHead(i)) { k = 1; for (const under of hats) k = Math.min(k, sm(1 - under(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]) / (0.02 * nk.H))); }
    if (k < 1) f[i * 4 + 3] *= k;
  }
  return new THREE.BufferAttribute(f, 4);
}

function bowGroup(it, s, mat, geo, pat) {
  const g = new THREE.Group();
  const m = mat(it.color, { map: pat ? pat.t : null, rough: 0.55 });
  const lobe = geo(new THREE.SphereGeometry(s * 0.5, 12, 8));
  for (const side of [-1, 1]) {
    const l = new THREE.Mesh(lobe, m); l.scale.set(1.05, 0.62, 0.38); l.position.set(side * s * 0.48, 0, 0); l.rotation.z = side * 0.25; g.add(l);
    const tail = new THREE.Mesh(lobe, m); tail.scale.set(0.35, 0.6, 0.2); tail.position.set(side * s * 0.2, -s * 0.38, 0); tail.rotation.z = side * 0.4; g.add(tail);
  }
  const k = new THREE.Mesh(geo(new THREE.SphereGeometry(s * 0.2, 10, 8)), mat(it.color2 || it.color, { rough: 0.5 })); k.scale.set(1, 1.1, 0.8); g.add(k);
  return g;
}

// a ribbed scallop shell, hanging from its hinge
function scallop(r) {
  const pos = [], idx = [], nu = 36, nv = 5;
  for (const side of [1, -1]) for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const a = (i / nu - 0.5) * 2.5, t = j / nv, rib = Math.cos(i / nu * Math.PI * 14), q = r * 1.7 * t * (0.86 + 0.14 * Math.cos(a * 1.1)) * (1 + 0.03 * rib * t);
    pos.push(Math.sin(a) * q, -Math.cos(a) * q, side * r * (0.32 * Math.sin(Math.PI * Math.min(1, t * 0.75 + 0.12)) * Math.cos(a * 0.9) + 0.045 * rib * t) * (t < 1 ? 1 : 0.4));
  }
  for (let s = 0; s < 2; s++) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = s * (nv + 1) * (nu + 1) + j * (nu + 1) + i, b = a + nu + 1; s ? idx.push(a, a + 1, b, a + 1, b + 1, b) : idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

function charmShape(kind, s, mat, geo, it) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(geo(new THREE.TorusGeometry(s * 0.14, s * 0.04, 5, 10)), mat('#e6c27a', { metal: 0.8, rough: 0.3 })); ring.position.y = s * 0.12; g.add(ring);
  if (kind === 'shell' || kind === 'fossil') {
    const m = mat(kind === 'fossil' ? '#d8ccb4' : '#f8d3dc', { rough: 0.5 });
    const sh = new THREE.Mesh(geo(kind === 'shell' ? scallop(s * 0.5) : new THREE.SphereGeometry(s * 0.4, 14, 10)), m); if (kind === 'fossil') sh.scale.set(1, 1, 0.4); sh.position.y = kind === 'shell' ? 0 : -s * 0.32; g.add(sh);
    if (kind === 'fossil') { const sp = new THREE.Mesh(geo(new THREE.TorusGeometry(s * 0.22, s * 0.08, 6, 14)), m); sp.position.set(0, -s * 0.32, s * 0.12); g.add(sp); }
  } else if (kind === 'key') {
    const m = mat('#e6b84a', { metal: 0.85, rough: 0.3 });
    const bow = new THREE.Mesh(geo(new THREE.TorusGeometry(s * 0.16, s * 0.05, 6, 12)), m); bow.position.y = -s * 0.1; g.add(bow);
    const sh = new THREE.Mesh(geo(new THREE.BoxGeometry(s * 0.07, s * 0.55, s * 0.05)), m); sh.position.y = -s * 0.5; g.add(sh);
    const bit = new THREE.Mesh(geo(new THREE.BoxGeometry(s * 0.16, s * 0.08, s * 0.05)), m); bit.position.set(s * 0.1, -s * 0.7, 0); g.add(bit);
  } else if (kind === 'feather') {
    const f = new THREE.Mesh(geo(new THREE.SphereGeometry(s * 0.5, 10, 8)), mat('#2f6fb8', { rough: 0.8 })); f.scale.set(0.28, 1.4, 0.08); f.position.y = -s * 0.5; g.add(f);
    const st = new THREE.Mesh(geo(new THREE.SphereGeometry(s * 0.5, 8, 6)), mat('#f3ece2', { rough: 0.8 })); st.scale.set(0.12, 0.5, 0.1); st.position.y = -s * 0.95; g.add(st);
  } else if (kind === 'moon') {
    const m = new THREE.Mesh(geo(new THREE.TorusGeometry(s * 0.3, s * 0.1, 8, 16, Math.PI * 1.25)), mat('#f2e6a8', { metal: 0.4, rough: 0.35 })); m.position.y = -s * 0.35; m.rotation.z = -0.4; g.add(m);
  } else if (kind === 'acorn') {
    const nut = new THREE.Mesh(geo(new THREE.SphereGeometry(s * 0.26, 10, 8)), mat('#b07a45', { rough: 0.5 })); nut.scale.set(1, 1.25, 1); nut.position.y = -s * 0.45; g.add(nut);
    const cap = new THREE.Mesh(geo(new THREE.SphereGeometry(s * 0.29, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)), mat('#6b4a2b', { rough: 0.9 })); cap.position.y = -s * 0.28; g.add(cap);
  } else {
    const gl = new THREE.Mesh(geo(new THREE.OctahedronGeometry(s * 0.3, 0)), mat('#8fd0b4', { rough: 0.15 })); gl.scale.set(1, 1.2, 0.6); gl.position.y = -s * 0.4; g.add(gl);
  }
  return g;
}

// How far inside the knit's edges a spot of the coat lies (metres, < 0 outside): the neck, the rump, the leg openings.
function knitCut(model, nk) {
  const L = model.L, sc = L.withers, P = model.geo.attributes.position.array, zR = L.zR + L.rRz * 0.15;
  return (i) => {
    const y = P[i * 3 + 1], z = P[i * 3 + 2];
    // leg openings: the shell stops a little below the line of the torso's underside
    const t = clamp((z - L.zR) / (L.zC - L.zR), 0, 1), under = (L.yR - L.rRy * 0.78) * (1 - t) + (L.yc - L.cRy * 0.8) * t;
    // in front it closes under the chest and reaches down the forelegs as short sleeves
    const f = clamp((z - (L.zC - sc * 0.22)) / (sc * 0.16), 0, 1);
    const low = y - under + sc * 0.17 * f * f * (3 - 2 * f), back = z - zR, r = sc * 0.16, u = Math.max(0, r - low), v = Math.max(0, r - back); // (the hem turns the corner in a curve)
    return Math.min(u && v ? r - Math.hypot(u, v) : Math.min(low, back), nk.h[i] - nk.d0);
  };
}

// Knitted sweater: a skinned shell copied from the torso part of the body surface, pushed out a little. Its edges
// (neck, tail end, leg openings) are cut per pixel from a smooth field, so they are clean curves with a ribbed cuff.
function sweaterMesh(it, model, nk, skeleton, bindMatrix, geo, mat, tex) {
  const body = model.L.body, G = model.geo;
  const T = body.TAGS, vt = body.vtag;
  const want = new Set(['waist', 'chest', 'brisket', 'shoulder', 'rump', 'neck', 'ruff', 'thigh', 'legF', 'legH', 'body'].map(t => T.indexOf(t)));
  const P = G.attributes.position.array, N = G.attributes.normal.array, SI = G.attributes.skinIndex.array, SW = G.attributes.skinWeight.array;
  const I = G.index.array;
  const sc = model.L.withers;
  const map = new Int32Array(body.vcount).fill(-1);
  const pos = [], nrm = [], col = [], uv = [], si = [], sw = [], idx = [], cut = [];
  const c1 = new THREE.Color(hexN(it.color));
  c1.convertSRGBToLinear();
  const F = new Float32Array(body.vcount), field = knitCut(model, nk);
  for (let i = 0; i < body.vcount; i++) F[i] = want.has(vt[i]) ? field(i) : -1;
  // stripes run round the body: upright along the back, then fanning from above the withers until they lie level with the collar
  const n = nk.normal(Math.PI), q = nk.r(Math.PI, nk.d0) + sc * 0.16, py = nk.c[1] - nk.axis[1] * nk.d0 + n[1] * q, pz = nk.c[2] - nk.axis[2] * nk.d0 + n[2] * q;
  const fan = (y, z) => (z <= pz ? z : pz + Math.atan2(z - pz, py - y) * sc * 0.5);
  const lift = (v) => { const t = clamp(F[v] / (sc * 0.07), 0, 1); return sc * (0.008 + 0.014 * t * (2 - t)); }; // (the hems hug the coat)
  for (let t = 0; t < body.icount; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (!want.has(vt[a]) || !want.has(vt[b]) || !want.has(vt[c])) continue;
    if (Math.max(F[a], F[b], F[c]) <= 0) continue;
    for (const v of [a, b, c]) {
      if (map[v] < 0) {
        map[v] = pos.length / 3; const off = lift(v);
        pos.push(P[v * 3] + N[v * 3] * off, P[v * 3 + 1] + N[v * 3 + 1] * off, P[v * 3 + 2] + N[v * 3 + 2] * off);
        nrm.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
        const z = P[v * 3 + 2], y = P[v * 3 + 1], x = P[v * 3];
        // pattern comes from a texture (crisp edges); stripes run around the body, others are projected from the side
        if (it.pattern === 'stripes') uv.push(x / (sc * 0.3), fan(y, z) / (sc * 0.26));
        else uv.push((z + Math.abs(x)) / (sc * 0.27), y / (sc * 0.27));
        const cc = tex ? { r: 1, g: 1, b: 1 } : c1;
        col.push(cc.r, cc.g, cc.b);
        cut.push(F[v] / sc);
        for (let q = 0; q < 4; q++) { si.push(SI[v * 4 + q]); sw.push(SW[v * 4 + q]); }
      }
    }
    idx.push(map[a], map[b], map[c]);
  }
  if (!idx.length) return null;
  const g = geo(new THREE.BufferGeometry());
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('cut', new THREE.Float32BufferAttribute(cut, 1)); g.setAttribute('rest', new THREE.Float32BufferAttribute(pos.map(v => v / sc), 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx); g.computeBoundingSphere();
  const m = mat('#ffffff', { vc: true, rough: 0.95, map: tex || null, side: THREE.DoubleSide });
  // Patterned knits are laid on from the front, the side and above, whichever a spot faces, so the motifs never stretch.
  const facing = !tex || it.pattern === 'stripes' ? '#include <map_fragment>' : `vec3 kn = pow(abs(normalize(vRestN)), vec3(5.0)); kn /= kn.x + kn.y + kn.z; vec3 kp = vRestS * 3.4;
  diffuseColor *= texture2D(map, kp.zy) * kn.x + texture2D(map, kp.xz) * kn.y + texture2D(map, kp.xy + 0.25) * kn.z;`;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float cut;\nattribute vec3 rest;\nvarying float vCut;\nvarying vec3 vRestS;\nvarying vec3 vRestN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vCut = cut; vRestS = rest; vRestN = normal;');
    sh.fragmentShader = 'varying float vCut;\nvarying vec3 vRestS;\nvarying vec3 vRestN;\n' + sh.fragmentShader.replace('#include <map_fragment>', facing).replace('#include <color_fragment>', `#include <color_fragment>
  {
    // clean cut edge + knitted rib cuff along it
    float wob = sin(vRestS.x * 260.0) * 0.0006 + sin(vRestS.z * 240.0) * 0.0006;
    if (vCut + wob < 0.0) discard;
    float cuff = 1.0 - smoothstep(0.03, 0.045, vCut);
    float rib = 0.82 + 0.18 * smoothstep(-0.3, 0.3, sin((vRestS.x + vRestS.z) * 520.0));
    diffuseColor.rgb *= mix(0.97 + 0.03 * sin(vRestS.x * 260.0), rib * 0.95, cuff);
  }`);
  };
  m.customProgramCacheKey = () => 'dog3d-sweater-v5' + facing.length;
  const mesh = new THREE.SkinnedMesh(g, m);
  mesh.bind(skeleton, bindMatrix); mesh.castShadow = true; mesh.frustumCulled = false;
  return mesh;
}

// Glasses, an eye patch, a clear recovery cone or a wheel cart, fitted to this dog's own head and hips.
function needGear(need, { L, nk, at, mat, geo, rest }) {
  const hR = L.hR, [e0, e1] = L.eyes.map(e => new THREE.Vector3(...e.c));
  const Z = new THREE.Vector3(0, 0, 1), fwd = (e) => new THREE.Quaternion().setFromUnitVectors(Z, new THREE.Vector3(...e.f).normalize());
  if (need === 'glasses') {
    const frame = mat('#3b2a22', { rough: 0.5 }), r = hR * 0.36;
    L.eyes.forEach((e, i) => {
      const m = new THREE.Mesh(geo(new THREE.TorusGeometry(r, hR * 0.045, 6, 20)), frame), f = new THREE.Vector3(...e.f).normalize();
      m.quaternion.copy(fwd(e)); at('head', m, (i ? e1 : e0).clone().addScaledVector(f, hR * 0.3).toArray());
    });
    const a = e0.clone().addScaledVector(new THREE.Vector3(...L.eyes[0].f).normalize(), hR * 0.32), b = e1.clone().addScaledVector(new THREE.Vector3(...L.eyes[1].f).normalize(), hR * 0.32);
    const d = Math.max(hR * 0.1, a.distanceTo(b) - r * 1.8), br = new THREE.Mesh(geo(new THREE.CylinderGeometry(hR * 0.04, hR * 0.04, d, 6)), frame);
    br.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); at('head', br, a.add(b).multiplyScalar(0.5).toArray());
  } else if (need === 'patch') {
    const e = L.eyes[0], m = new THREE.Mesh(geo(new THREE.SphereGeometry(hR * 0.44, 18, 12)), mat('#6b4230', { rough: 0.6 })); m.scale.set(1, 0.9, 0.35);
    m.quaternion.copy(fwd(e)); at('head', m, e0.clone().addScaledVector(new THREE.Vector3(...e.f).normalize(), hR * 0.2).toArray());
  } else if (need === 'cone') {
    const base = new THREE.Vector3(...nk.c).addScaledVector(new THREE.Vector3(...nk.axis), -nk.d0), dir = new THREE.Vector3(...L.Mt).sub(base).normalize().add(new THREE.Vector3(...nk.axis).multiplyScalar(0.5)).normalize(), reach = new THREE.Vector3(...L.noseTip).sub(base).dot(dir);
    const len = Math.max(hR * 1.9, reach * 0.82), wide = nk.R + len * 0.62, m = new THREE.Mesh(geo(new THREE.CylinderGeometry(wide, nk.R * 1.12, len, 30, 1, true)), mat('#dff0fb', { rough: 0.25, side: THREE.DoubleSide }));
    m.material.transparent = true; m.material.opacity = 0.34; m.material.depthWrite = false;
    const rim = new THREE.Mesh(geo(new THREE.TorusGeometry(wide, hR * 0.04, 6, 34)), mat('#8fb6d0'));
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); rim.quaternion.setFromUnitVectors(Z, dir);
    at('head', m, base.clone().addScaledVector(dir, len / 2).toArray()); at('head', rim, base.addScaledVector(dir, len).toArray());
  } else if (need === 'cart') {
    const p = rest.pelvis, r = Math.max(0.05, p[1] * 0.5), w = L.rRx * 1.35, bar = mat('#5ec2e8', { rough: 0.5 }), tyre = mat('#3b3b44'), hub = mat('#cfd6dd', { rough: 0.4 });
    for (const sx of [-1, 1]) {
      const t = new THREE.Mesh(geo(new THREE.TorusGeometry(r * 0.84, r * 0.17, 8, 22)), tyre), h = new THREE.Mesh(geo(new THREE.CylinderGeometry(r * 0.72, r * 0.72, r * 0.1, 18)), hub);
      t.rotation.y = Math.PI / 2; h.rotation.z = Math.PI / 2;
      at('pelvis', t, [sx * (w + r * 0.2), r, p[2]]); at('pelvis', h, [sx * (w + r * 0.2), r, p[2]]);
      const len = L.zC - p[2], b = new THREE.Mesh(geo(new THREE.CylinderGeometry(r * 0.09, r * 0.09, len, 6)), bar); b.rotation.x = Math.PI / 2;
      at('pelvis', b, [sx * w, p[1] * 0.92, p[2] + len / 2]);
      const post = new THREE.Mesh(geo(new THREE.CylinderGeometry(r * 0.09, r * 0.09, p[1] * 0.92 - r, 6)), bar); at('pelvis', post, [sx * w, (p[1] * 0.92 + r) / 2, p[2]]);
    }
  }
}
