// Worn items in 3D: dog.accessory (neck slot: collar, bandana, bow tie, sweater, charms) and dog.headwear
// (head slot: party hat, beanie, sun hat, crown/tiara, hair bow). Simple soft shapes parented to bones so they
// follow the rig; sweaters are a skinned shell copied from the body surface. Charms swing on a spring.
import { THREE } from '../gfx/gfx.js';
import { ITEMS } from '../data/items.js';
import { itemMesh, disposeItem } from '../shop3d/items3d.js';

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
  else if (pattern === 'floral') { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) flower(x, 11 + i * 21 + (j % 2) * 10, 11 + j * 21, c2); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  e = { t, refs: 1, key }; texCache.set(key, e);
  return e;
}
function star(x, cx, cy, r) { x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } x.fill(); }
function flower(x, cx, cy, c) { x.fillStyle = '#ffffff'; for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; x.beginPath(); x.arc(cx + Math.cos(a) * 3.2, cy + Math.sin(a) * 3.2, 2.6, 0, 7); x.fill(); } x.fillStyle = '#ffd34d'; x.beginPath(); x.arc(cx, cy, 2, 0, 7); x.fill(); x.fillStyle = c; }

// Where each kind of headwear sits, in head radii from the top of the skull: size, place, tilt.
const HEADWEAR = {
  party: { s: 1.4, p: [0, -0.13, 0.16], r: [0.16, 0, -0.1] }, beanie: { s: 1.85, p: [0, -0.48, 0.05], r: [-0.12, 0, 0.06] }, straw: { s: 2.15, p: [0, -0.16, 0.12], r: [0.1, -0.2, -0.1] },
  crown: { s: 1.15, p: [0, -0.25, 0.15], r: [0.1, 0, -0.1] }, bow: { s: 1.12, p: [0.05, -0.16, 0.6], r: [-0.1, 0, -0.12] },
};
const hexN = (h) => parseInt(String(h || '#888888').replace('#', ''), 16);

export function buildAccessories(dog, model, bones, skeleton, bindMatrix, opts = {}) {
  const L = model.L, B = model.B;
  const disposables = [], meshes = [], swings = [], models = [];
  const ids = [opts.headwear !== undefined ? opts.headwear : dog.headwear, opts.accessory !== undefined ? opts.accessory : dog.accessory];
  const texs = [];
  const mat = (c, o = {}) => { const m = new THREE.MeshStandardMaterial({ color: hexN(c), roughness: o.rough ?? 0.75, metalness: o.metal ?? 0, map: o.map || null, side: o.side || THREE.FrontSide, vertexColors: !!o.vc }); disposables.push(m); return m; };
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
  if (opts.gear && dog.need) needGear(dog.need, { L, at, mat, geo, rest: model.rest });
  // ---------- neck ----------
  const C = L.collar;
  const axis = new THREE.Vector3(...C.axis);
  const qAxis = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
  const front = new THREE.Vector3(...C.front).multiplyScalar(-1); // forward-down side of the neck
  const ringR = C.r * 1.02;
  const charmAnchor = new THREE.Vector3(...C.c).addScaledVector(front, ringR * 1.08);
  for (const it of neckItems) {
    const pat = it.pattern && it.pattern !== 'solid' ? patternTex(it.style === 'sweater' && it.pattern === 'stars' ? 'snow' : it.pattern, it.color, it.color2) : null;
    if (pat) texs.push(pat);
    if (it.style === 'collar' || it.style === 'charm' || it.style === 'bandana' || it.style === 'bow') {
      const thick = ringR * (it.style === 'collar' ? 0.16 : 0.1);
      const g = geo(new THREE.TorusGeometry(ringR, thick, 6, 28));
      const m = mat(it.style === 'bandana' ? it.color : it.color, { map: pat && it.style === 'collar' ? pat.t : null, rough: 0.6 });
      if (pat && it.style === 'collar') { pat.t.repeat.set(4, 1); }
      const ring = new THREE.Mesh(g, m); ring.quaternion.copy(qAxis); ring.scale.set(1, 1, it.style === 'collar' ? 1.6 : 1); ring.castShadow = true;
      at('neck1', ring, C.c);
      if (it.style === 'collar') {
        const tag = new THREE.Mesh(geo(new THREE.CylinderGeometry(ringR * 0.22, ringR * 0.22, ringR * 0.05, 14)), mat(it.color2 || '#f2c14e', { metal: 0.7, rough: 0.3 }));
        const piv = new THREE.Object3D(); at('neck1', piv, charmAnchor.toArray());
        tag.position.set(0, -ringR * 0.26, 0); tag.rotation.x = Math.PI / 2;
        piv.add(tag); swings.push({ o: piv, x: 0, z: 0, vx: 0, vz: 0 });
      }
    }
    if (it.style === 'bandana') {
      // triangular scarf over the chest, tied around the neck
      const nu = 14, nv = 6, pos = [], uv = [], idx = [];
      const tip = new THREE.Vector3(...C.c).addScaledVector(front, ringR * 1.25).add(new THREE.Vector3(0, -ringR * 1.25, ringR * 0.35));
      const cc = new THREE.Vector3(...C.c);
      const u0 = new THREE.Vector3(1, 0, 0), v0 = new THREE.Vector3().crossVectors(axis, u0).normalize();
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const a = Math.PI * (0.5 + 1.15 * (i / nu - 0.5)) + Math.PI; // around the front
        const ring = cc.clone().addScaledVector(u0, Math.cos(a) * ringR * 1.08).addScaledVector(v0, Math.sin(a) * ringR * 1.08);
        const t = j / nv, w = 1 - t;
        const p = ring.clone().lerp(tip, t);
        // keep the fabric off the chest: bulge outward
        const out = p.clone().sub(cc); out.y = 0; out.normalize();
        p.addScaledVector(out, Math.sin(Math.PI * t) * ringR * 0.25 * w);
        pos.push(p.x, p.y, p.z); uv.push(i / nu * 2, t * 2);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 2, d = a + nu + 1; idx.push(a, b, c, a, c, d); }
      const g = geo(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      // bake into neck1 space
      const r = model.rest.neck1; g.translate(-r[0], -r[1], -r[2]);
      const m = mat(it.color, { map: pat ? pat.t : null, side: THREE.DoubleSide, rough: 0.85 });
      const mesh = new THREE.Mesh(g, m); mesh.castShadow = true;
      bones[B.neck1].add(mesh); meshes.push(mesh);
      // knot at the back
      const knot = new THREE.Mesh(geo(new THREE.SphereGeometry(ringR * 0.22, 10, 8)), m);
      at('neck1', knot, cc.clone().addScaledVector(front, -ringR * 1.02).toArray());
    }
    if (it.style === 'bow') {
      const g = bowGroup(it, ringR * 0.95, mat, geo, pat);
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), front.clone().normalize());
      at('neck1', g, charmAnchor.clone().addScaledVector(front, ringR * 0.05).toArray());
    }
    if (it.style === 'sweater') {
      const m = sweaterMesh(it, model, skeleton, bindMatrix, geo, mat, pat && pat.t);
      if (m) { meshes.push(m); opts.parent && opts.parent.add(m); }
      // a thick ribbed roll collar, snug round the neck over the knit's top edge
      // (as wide as this breed's coat really is there: the collar line sits deep in some coats and loose on others)
      const cp = new THREE.Vector3(...C.c).addScaledVector(axis, -ringR * 0.12), q0 = model.geo.attributes.position, v = new THREE.Vector3(); let far = 0, cnt = 0; const mid = new THREE.Vector3(), near = [];
      for (let i = 0; i < L.body.vcount; i++) { v.fromBufferAttribute(q0, i).sub(cp); const d = v.dot(axis); if (Math.abs(d) > ringR * 0.16) continue; v.addScaledVector(axis, -d); if (v.length() < ringR * 1.9) { near.push(v.clone()); mid.add(v); cnt++; } }
      if (cnt) mid.multiplyScalar(1 / cnt); for (const p of near) far += p.distanceTo(mid) / cnt;
      const R = cnt ? far + L.withers * 0.022 : ringR, n = 44, tg = geo(new THREE.TorusGeometry(R, R * 0.13, 9, n * 2)), tp = tg.attributes.position;
      for (let i = 0; i < tp.count; i++) { const a = Math.atan2(tp.getY(i), tp.getX(i)), q = 1 + 0.022 * Math.cos(a * n); tp.setXY(i, tp.getX(i) * q, tp.getY(i) * q); } tg.computeVertexNormals();
      const roll = new THREE.Mesh(tg, mat('#' + new THREE.Color(hexN(it.color)).multiplyScalar(0.8).getHexString(), { rough: 0.95 })); roll.quaternion.copy(qAxis); roll.scale.z = 1.4; at('neck1', roll, cp.add(mid).toArray());
    }
    const ch = it.charm || (it.style === 'charm' ? (it.charmShape || 'shell') : null);
    if (ch) {
      const piv = new THREE.Object3D(); at('neck1', piv, charmAnchor.toArray());
      const g = charmShape(ch, ringR * 0.5, mat, geo, it);
      g.position.set(0, -ringR * 0.45, ringR * 0.05); piv.add(g);
      swings.push({ o: piv, x: 0, z: 0, vx: 0, vz: 0 });
    }
  }
  // ---------- head ----------
  const top = new THREE.Vector3(...L.headTop);
  for (const it of headItems) { // the very model the shop sells, sized to this head
    const w = HEADWEAR[it.style === 'bow' ? 'bow' : it.hat]; if (!w) continue;
    const g = new THREE.Group(), m = itemMesh(it.id); m.scale.setScalar(hR * w.s); m.position.set(...w.p.map(v => v * hR)); m.rotation.set(...w.r); g.add(m); models.push(m);
    at('head', g, top.toArray());
  }
  // Textured pieces cast no shadow: three's shared shadow-depth material keeps a reference to the last map it saw,
  // which would re-upload (leak) a pattern texture after the outfit is disposed. The body under them casts anyway.
  for (const m of meshes) m.traverse(o => { if (o.isMesh) { o.castShadow = !o.material.map; o.userData.region = 'collar'; } });
  return {
    meshes,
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

function charmShape(kind, s, mat, geo, it) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(geo(new THREE.TorusGeometry(s * 0.14, s * 0.04, 5, 10)), mat('#e6c27a', { metal: 0.8, rough: 0.3 })); ring.position.y = s * 0.12; g.add(ring);
  if (kind === 'shell' || kind === 'fossil') {
    const m = mat(kind === 'fossil' ? '#d8ccb4' : '#f8d3dc', { rough: 0.5 });
    const sh = new THREE.Mesh(geo(new THREE.SphereGeometry(s * 0.42, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)), m); sh.scale.set(1, 0.9, 0.35); sh.rotation.x = Math.PI / 2; sh.position.y = -s * 0.25; g.add(sh);
    if (kind === 'fossil') { const sp = new THREE.Mesh(geo(new THREE.TorusGeometry(s * 0.22, s * 0.08, 6, 14)), m); sp.position.y = -s * 0.2; g.add(sp); }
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

// Knitted sweater: a skinned shell copied from the torso part of the body surface, pushed out a little. Its edges
// (neck, tail end, leg openings) are cut per pixel from a smooth field, so they are clean curves with a ribbed cuff.
function sweaterMesh(it, model, skeleton, bindMatrix, geo, mat, tex) {
  const body = model.L.body, G = model.geo;
  const T = body.TAGS, vt = body.vtag;
  const want = new Set(['waist', 'chest', 'brisket', 'shoulder', 'rump', 'neck', 'ruff', 'thigh', 'legF', 'legH', 'body'].map(t => T.indexOf(t)));
  const P = G.attributes.position.array, N = G.attributes.normal.array, SI = G.attributes.skinIndex.array, SW = G.attributes.skinWeight.array;
  const I = G.index.array;
  const L = model.L, sc = L.withers;
  const map = new Int32Array(body.vcount).fill(-1);
  const pos = [], nrm = [], col = [], uv = [], si = [], sw = [], idx = [], cut = [];
  const c1 = new THREE.Color(hexN(it.color));
  c1.convertSRGBToLinear();
  const zR = L.zR + L.rRz * 0.15, nTop = L.collar.c, ax = L.nDir;
  // signed field (metres): > 0 inside the sweater
  const field = (x, y, z) => {
    const dRear = z - zR;
    const dNeck = -((x - nTop[0]) * ax[0] + (y - nTop[1]) * ax[1] + (z - nTop[2]) * ax[2]);
    // leg openings: the shell stops a little below the line of the torso's underside
    const t = Math.max(0, Math.min(1, (z - L.zR) / (L.zC - L.zR)));
    const under = (L.yR - L.rRy * 0.78) * (1 - t) + (L.yc - L.cRy * 0.8) * t;
    // in front it closes under the chest and reaches down the forelegs as short sleeves
    const f = Math.max(0, Math.min(1, (z - (L.zC - sc * 0.22)) / (sc * 0.16))), dLeg = y - under + sc * 0.17 * f * f * (3 - 2 * f);
    return Math.min(dRear, dNeck, dLeg);
  };
  const F = new Float32Array(body.vcount);
  for (let i = 0; i < body.vcount; i++) F[i] = want.has(vt[i]) ? field(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]) : -1;
  const off = sc * 0.022;
  for (let t = 0; t < body.icount; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (!want.has(vt[a]) || !want.has(vt[b]) || !want.has(vt[c])) continue;
    if (Math.max(F[a], F[b], F[c]) <= 0) continue;
    for (const v of [a, b, c]) {
      if (map[v] < 0) {
        map[v] = pos.length / 3;
        pos.push(P[v * 3] + N[v * 3] * off, P[v * 3 + 1] + N[v * 3 + 1] * off, P[v * 3 + 2] + N[v * 3 + 2] * off);
        nrm.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
        const z = P[v * 3 + 2], y = P[v * 3 + 1], x = P[v * 3];
        // pattern comes from a texture (crisp edges); stripes run around the body, others are projected from the side
        if (it.pattern === 'stripes') uv.push(x / (sc * 0.3), z / (sc * 0.26));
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
    diffuseColor.rgb *= mix(0.92 + 0.08 * sin(vRestS.x * 260.0), rib * 0.9, cuff);
  }`);
  };
  m.customProgramCacheKey = () => 'dog3d-sweater-v4' + facing.length;
  const mesh = new THREE.SkinnedMesh(g, m);
  mesh.bind(skeleton, bindMatrix); mesh.castShadow = true; mesh.frustumCulled = false;
  return mesh;
}

// Glasses, an eye patch, a clear recovery cone or a wheel cart, fitted to this dog's own head and hips.
function needGear(need, { L, at, mat, geo, rest }) {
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
    const e = L.eyes[0], m = new THREE.Mesh(geo(new THREE.SphereGeometry(hR * 0.34, 14, 10)), mat('#3b2a22')); m.scale.set(1, 0.9, 0.35);
    m.quaternion.copy(fwd(e)); at('head', m, e0.clone().addScaledVector(new THREE.Vector3(...e.f).normalize(), hR * 0.12).toArray());
  } else if (need === 'cone') {
    const c = L.collar, len = hR * 2.1, g = geo(new THREE.CylinderGeometry(hR * 1.95, c.r * 1.15, len, 26, 1, true));
    const m = new THREE.Mesh(g, mat('#dff0fb', { rough: 0.25, side: THREE.DoubleSide })); m.material.transparent = true; m.material.opacity = 0.34; m.material.depthWrite = false;
    const rim = new THREE.Mesh(geo(new THREE.TorusGeometry(hR * 1.95, hR * 0.04, 6, 30)), mat('#8fb6d0'));
    const dir = new THREE.Vector3(...L.Mt).sub(new THREE.Vector3(...c.c)).normalize(), base = new THREE.Vector3(...c.c);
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
