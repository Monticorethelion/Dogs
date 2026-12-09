// The Clover Dash show ring around the agility course: a mown lawn with a lighter course strip, a white picket ring
// fence hung with bunting, a covered grandstand with a cheering crowd (instanced, wrapped around the camera so a short
// crowd fills any course length), round trees, a painted backdrop of hills, and a warm sun whose shadow box follows the
// dog. Real metres scaled by E (softened with the dog's size). ~7 draw calls.
//   const r = buildAgilityRing(scene, { E, x0, x1, courseW, h })
//   r.follow(camPos, focusVec3, radius)   r.update(dt, excite 0..1+, time)   r.dispose()
import { THREE } from '../gfx/gfx.js';
import { vcMat, roundedBox, blob, cyl, canvasTex, disposeTree } from '../room3d/kit.js';
import { chunkKit } from './agility-kit.js';

const TAU = Math.PI * 2;
function seeded(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

function lawnTex() {
  return canvasTex(256, 256, (c, w, h) => {
    const R = seeded(17);
    c.fillStyle = '#8cc46e'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,235,0.08)'; c.fillRect(0, 0, w, h / 2); // mowing stripe
    for (let i = 0; i < 2400; i++) {
      const x = R() * w, y = R() * h, l = 2 + R() * 4;
      c.strokeStyle = R() < 0.5 ? 'rgba(78,136,58,0.33)' : 'rgba(205,238,165,0.33)';
      c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (R() - 0.5) * 2, y - l); c.stroke();
    }
    for (let i = 0; i < 22; i++) { // clover patches
      c.fillStyle = 'rgba(112,170,86,0.4)'; const x = R() * w, y = R() * h;
      for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(x + Math.cos(k * 2.1) * 3.2, y + Math.sin(k * 2.1) * 3.2, 3.2, 0, TAU); c.fill(); }
    }
    for (let i = 0; i < 6; i++) {
      const x = R() * w, y = R() * h;
      c.fillStyle = '#fffaf0'; for (let k = 0; k < 6; k++) { c.beginPath(); c.arc(x + Math.cos(k / 6 * TAU) * 2.6, y + Math.sin(k / 6 * TAU) * 2.6, 1.8, 0, TAU); c.fill(); }
      c.fillStyle = '#ffd34d'; c.beginPath(); c.arc(x, y, 1.6, 0, TAU); c.fill();
    }
  }, { repeat: true });
}
// the course strip: freshly mown, lighter, soft edges (alpha), with faint chalk side lines
function stripTex() {
  return canvasTex(64, 128, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(214,240,170,0)'); g.addColorStop(0.12, 'rgba(214,240,170,0.42)'); g.addColorStop(0.88, 'rgba(214,240,170,0.42)'); g.addColorStop(1, 'rgba(214,240,170,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(0, h * 0.1, w * 0.6, 2); c.fillRect(0, h * 0.9 - 2, w * 0.6, 2);
  }, { repeat: true });
}
function backdropTex() {
  return canvasTex(1024, 256, (c, w, h) => {
    const R = seeded(5);
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#9fd3ef'); g.addColorStop(0.6, '#d6edf5'); g.addColorStop(1, '#eef5e2');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,0.92)';
    for (const [x, y, s] of [[90, 52, 1.1], [380, 34, 0.9], [640, 64, 1.2], [900, 42, 0.85]]) for (const [ox, oy, r] of [[0, 0, 22], [24, -10, 26], [50, 0, 20], [24, 6, 22]]) { c.beginPath(); c.arc(x + ox * s, y + oy * s, r * s, 0, TAU); c.fill(); }
    c.fillStyle = '#c2e2b5'; c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w; x += 16) c.lineTo(x, h * 0.6 - Math.sin(x / 110) * 18 - Math.sin(x / 41 + 1) * 6);
    c.lineTo(w, h); c.fill();
    c.fillStyle = '#a7d39c'; c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w; x += 16) c.lineTo(x, h * 0.72 - Math.sin(x / 80 + 2) * 10);
    c.lineTo(w, h); c.fill();
    // a far marquee tent and a windmill: a show ground in the countryside
    c.fillStyle = '#fff6ea'; c.fillRect(300, h * 0.6, 90, 26); c.fillStyle = '#ef8a6a';
    for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(300 + i * 18, h * 0.6); c.lineTo(309 + i * 18, h * 0.5); c.lineTo(318 + i * 18, h * 0.6); c.fill(); }
    c.fillStyle = '#e9dcc8'; c.fillRect(760, h * 0.48, 14, 40); c.strokeStyle = '#fff6ea'; c.lineWidth = 4;
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; c.beginPath(); c.moveTo(767, h * 0.48); c.lineTo(767 + Math.cos(a) * 24, h * 0.48 + Math.sin(a) * 24); c.stroke(); }
    for (let i = 0; i < 30; i++) {
      const x = R() * w, r = 12 + R() * 18, y = h * (0.74 + R() * 0.08);
      c.fillStyle = ['#86bb84', '#7cb27a', '#93c48d', '#76ab75'][i % 4];
      c.beginPath(); c.arc(x, y - r * 0.6, r, 0, TAU); c.arc(x - r * 0.6, y - r * 0.2, r * 0.75, 0, TAU); c.arc(x + r * 0.6, y - r * 0.2, r * 0.75, 0, TAU); c.fill();
    }
  });
}
function picketGeo(w, h, d) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h * 0.84); s.quadraticCurveTo(w * 0.3, h * 0.95, 0, h); s.quadraticCurveTo(-w * 0.3, h * 0.95, -w / 2, h * 0.84); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -d / 2); g.deleteAttribute('uv');
  return g;
}
function triGeo(a, b, c) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...b], 3));
  g.computeVertexNormals(); return g;
}

export function buildAgilityRing(scene, { E = 1, x0 = -10, x1 = 50, courseW = 4, h = 0.5 }) {
  const R = seeded(41);
  scene.background = new THREE.Color('#cde8f2');
  scene.fog = new THREE.Fog('#e4f0e0', 14 * E, 60 * E);
  const len = x1 - x0, xm = (x0 + x1) / 2;

  // ---- ground + course strip
  const lawnT = lawnTex(); const GW = len + 240 * E, GD = 200 * E;
  lawnT.repeat.set(GW / (2.4 * E), GD / (2.4 * E));
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(GW, GD).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: lawnT, roughness: 1 }));
  lawn.position.set(xm, 0, 0); lawn.receiveShadow = true; scene.add(lawn);
  const stripT = stripTex(); stripT.repeat.set(len / (0.9 * courseW), 1); stripT.wrapT = THREE.ClampToEdgeWrapping;
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(len, courseW).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: stripT, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  strip.position.set(xm, 0.002, 0); strip.receiveShadow = true; strip.renderOrder = 0; scene.add(strip);

  // ---- static ring: fence, bunting, grandstand, trees (merged, in chunks along x so off-screen parts are culled)
  const k = chunkKit(x0 - 40 * E, 20 * E);
  const FZ = -Math.max(2.6 * E, courseW * 0.62), FH = 0.62 * E, cream = '#fbf3e3';
  const fx0 = x0 - 12 * E, fx1 = x1 + 12 * E;
  for (let x = fx0; x <= fx1; x += 0.26 * E) k.add(picketGeo(0.13 * E, FH * (0.96 + R() * 0.06), 0.025 * E), cream, { p: [x, 0, FZ] });
  for (const y of [0.16, 0.46]) k.add(roundedBox(fx1 - fx0, 0.055 * E, 0.035 * E, 0.012 * E, 6, 4), '#efe2cc', { p: [(fx0 + fx1) / 2, y * E, FZ - 0.03 * E] });
  const flagC = ['#f4a3a8', '#ffd97a', '#a9d6f0', '#b8e0b0', '#d7b8f0', '#ffbf8a'];
  let fi = 0;
  const PS = 2.2 * E;
  for (let x = fx0; x < fx1; x += PS) {
    k.add(roundedBox(0.1 * E, 1.25 * E, 0.1 * E, 0.03 * E, 6, 4), '#f6ead6', { p: [x, 0.62 * E, FZ - 0.02 * E] });
    k.add(blob(0.07 * E, 0.06 * E, 0.07 * E, 8, 5), '#ef8a6a', { p: [x, 1.27 * E, FZ - 0.02 * E] });
    const y0 = 1.2 * E, sag = (u) => y0 - Math.sin(u * Math.PI) * 0.2 * E;
    for (let i = 1; i < 9; i++) {
      const u = i / 9, xx = x + u * PS, y = sag(u);
      k.add(triGeo([xx - 0.07 * E, y, FZ], [xx + 0.07 * E, y, FZ], [xx, y - 0.17 * E, FZ + 0.01 * E]), flagC[fi++ % flagC.length]);
    }
  }
  // grandstand: three stepped tiers of benches under a striped awning
  const SZ = FZ - 1.5 * E, sx0 = x0 - 25 * E, sx1 = x1 + 25 * E, SL = sx1 - sx0, sxm = (sx0 + sx1) / 2;
  for (let r = 0; r < 3; r++) {
    const z = SZ - r * 0.85 * E, y = 0.32 * E + r * 0.45 * E;
    k.add(roundedBox(SL, y, 0.85 * E, 0.03 * E, 6, 4), r % 2 ? '#c9a27a' : '#d6b089', { p: [sxm, y / 2, z] });
    k.add(roundedBox(SL, 0.07 * E, 0.42 * E, 0.025 * E, 6, 4), '#9a6a46', { p: [sxm, y + 0.035 * E, z + 0.12 * E] });
  }
  const BZ = SZ - 2.9 * E;
  k.add(roundedBox(SL, 2.9 * E, 0.2 * E, 0.04 * E, 6, 4), '#e9d6bb', { p: [sxm, 1.45 * E, BZ] });
  for (let x = sx0; x <= sx1; x += 4 * E) {
    k.add(cyl(0.06 * E, 0.07 * E, 3.2 * E, 8), '#fff6ea', { p: [x, 1.6 * E, SZ + 0.45 * E] });
  }
  const AW = 1.5 * E;
  for (let x = sx0, i = 0; x < sx1; x += AW * 0.5, i++) {
    k.add(roundedBox(AW * 0.5, 0.05 * E, 3.8 * E, 0.02 * E, 4, 3), i % 2 ? '#fff6ea' : '#ef8a6a', { p: [x + AW * 0.25, 3.25 * E, SZ - 1.2 * E], r: [-0.18, 0, 0] });
    k.add(blob(AW * 0.26, 0.2 * E, 0.04 * E, 8, 5), i % 2 ? '#fff6ea' : '#ef8a6a', { p: [x + AW * 0.25, 2.92 * E, SZ + 0.7 * E] });
  }
  // round trees behind the stands
  for (let x = sx0 - 6 * E; x < sx1 + 6 * E; x += (4 + R() * 4) * E) {
    const s = (0.9 + R() * 0.6) * E, z = BZ - (2 + R() * 4) * E;
    k.add(cyl(0.1 * s, 0.14 * s, 2 * s, 7), '#8a6249', { p: [x, s, z] });
    for (const [ox, oy, r] of [[0, 2.5, 0.95], [-0.6, 2.0, 0.7], [0.62, 2.05, 0.75], [0.05, 1.7, 0.6]]) k.add(blob(r * s, r * s * 0.92, r * s, 9, 6), R() < 0.5 ? '#86bb84' : '#7cb27a', { p: [x + ox * s, oy * s, z], vary: 0.05 });
  }
  // a few trees and a hedge on the near side too (seen as the camera swings round at the finish)
  for (let x = x0 - 10 * E; x < x1 + 10 * E; x += (6 + R() * 5) * E) {
    const s = (0.8 + R() * 0.5) * E, z = (9 + R() * 4) * E + courseW;
    for (const [ox, oy, r] of [[0, 0.5, 0.8], [0.7, 0.4, 0.6], [-0.6, 0.35, 0.55]]) k.add(blob(r * s, r * s * 0.8, r * s, 8, 5), '#7ab474', { p: [x + ox * s, oy * s, z], vary: 0.06 });
  }
  const ringMeshes = k.meshes(vcMat({ roughness: 0.9 }), { cast: false, receive: true });
  for (const m of ringMeshes) scene.add(m);

  // ---- the crowd: soft bean people on the benches (instanced), wrapped around the camera
  const ROWS = 3, PER = 28, SP = 0.62 * E, SPAN = PER * SP;
  const N = ROWS * PER;
  const bodyG = new THREE.SphereGeometry(1, 7, 5); bodyG.scale(0.2 * E, 0.3 * E, 0.16 * E); bodyG.translate(0, 0.27 * E, 0);
  const headG = new THREE.SphereGeometry(1, 8, 6); headG.scale(0.15 * E, 0.15 * E, 0.15 * E); headG.translate(0, 0.68 * E, 0);
  const hairG = new THREE.SphereGeometry(1, 8, 3, 0, TAU, 0, Math.PI * 0.55); hairG.scale(0.158 * E, 0.16 * E, 0.158 * E); hairG.rotateX(-0.35); hairG.translate(0, 0.7 * E, -0.012 * E);
  // head + hair are one instanced mesh (one draw call): the instance colour is the skin, the hair's vertex colour a
  // brown that the skin tints (light skin: chestnut hair, dark skin: near-black)
  const hk = [[headG, [1, 1, 1]], [hairG, [0.5, 0.36, 0.28]]].map(([g, c]) => {
    const ng = g.toNonIndexed(); g.dispose();
    const n = ng.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set(c, i * 3);
    ng.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return ng;
  });
  const headHairG = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const A = hk.map(g => g.attributes[name].array), out = new Float32Array(A[0].length + A[1].length);
    out.set(A[0], 0); out.set(A[1], A[0].length);
    headHairG.setAttribute(name, new THREE.BufferAttribute(out, 3));
  }
  hk.forEach(g => g.dispose());
  const pm = new THREE.MeshStandardMaterial({ roughness: 0.9 }), pmV = new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true });
  const bodies = new THREE.InstancedMesh(bodyG, pm, N), heads = new THREE.InstancedMesh(headHairG, pmV, N);
  const shirts = ['#ef8a6a', '#8fcbe8', '#f2c14e', '#9ed08a', '#c9a5ef', '#f4a3a8', '#fff6ea', '#6f8fc9', '#e9b949'];
  const skins = ['#f6d3b5', '#e8b48f', '#c98d63', '#9a6646', '#f1c7a5'];
  const crowd = [];
  const col = new THREE.Color();
  for (let r = 0; r < ROWS; r++) for (let i = 0; i < PER; i++) {
    const j = crowd.length, empty = R() < 0.12;
    crowd.push({ r, i, bx: i * SP + (R() - 0.5) * 0.08 * E, ph: R() * TAU, w: 7 + R() * 5, y: 0.32 * E + r * 0.45 * E + 0.07 * E, z: SZ - r * 0.85 * E + 0.05 * E, yaw: (R() - 0.5) * 0.5, s: empty ? 0 : 0.9 + R() * 0.2 });
    bodies.setColorAt(j, col.set(shirts[Math.floor(R() * shirts.length)]));
    heads.setColorAt(j, col.set(skins[Math.floor(R() * skins.length)]));
  }
  for (const m of [bodies, heads]) { m.frustumCulled = true; m.castShadow = false; m.receiveShadow = false; m.instanceColor.needsUpdate = true; scene.add(m); }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
  let camX = xm;
  function placeCrowd(t, excite) {
    const lo = camX - SPAN * 0.35;
    for (let j = 0; j < N; j++) {
      const c = crowd[j];
      let x = c.bx + Math.floor((lo - c.bx) / SPAN + 1) * SPAN; // wrap into [lo, lo + SPAN)
      if (x < sx0 + 0.3 * E || x > sx1 - 0.3 * E) { _s.set(0, 0, 0); }
      else _s.setScalar(c.s);
      const hop = Math.max(0, Math.sin(t * c.w + c.ph)) * (0.02 + 0.09 * Math.min(1.3, excite)) * E;
      _p.set(x, c.y + hop, c.z);
      _q.setFromEuler(_e.set(0, c.yaw + Math.sin(t * 0.7 + c.ph) * 0.12, Math.sin(t * c.w * 0.5 + c.ph) * 0.05 * (0.3 + excite)));
      _m.compose(_p, _q, _s);
      bodies.setMatrixAt(j, _m); heads.setMatrixAt(j, _m);
    }
    bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
    // (culled as a whole when the stands are out of view: the bounds follow the wrapped crowd)
    bodies.computeBoundingSphere(); heads.boundingSphere = bodies.boundingSphere.clone(); heads.boundingSphere.radius += 0.5 * E;
  }

  // ---- painted backdrop (follows the camera like a sky)
  const backT = backdropTex();
  const back = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 40, 1, true), new THREE.MeshBasicMaterial({ map: backT, side: THREE.BackSide, fog: false, depthWrite: false }));
  back.renderOrder = -1; scene.add(back);
  const BR = 110 * E;
  back.scale.set(BR, BR * 0.34, BR); back.position.y = BR * 0.17 - 2 * E;

  // ---- lights
  const hemi = new THREE.HemisphereLight('#fff6e6', '#86b86a', 1.25); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0d6', 2.3);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight('#eef6ff', 1.2); scene.add(rim, rim.target);

  const r = {
    follow(cam, p, rad) {
      camX = cam.x;
      back.position.x = cam.x; back.position.z = cam.z;
      sun.target.position.copy(p); rim.target.position.copy(p);
      sun.position.set(p.x + rad * 1.6, p.y + rad * 4.5, p.z + rad * 2.6);
      rim.position.set(p.x + rad * 1.2, p.y + rad * 2.2, p.z - rad * 3.2);
      const sc = sun.shadow.camera; sc.left = -rad * 1.7; sc.right = rad * 1.7; sc.top = rad * 1.7; sc.bottom = -rad * 1.7; sc.near = rad * 0.5; sc.far = rad * 12;
      sc.updateProjectionMatrix();
    },
    update(dt, excite, t) { placeCrowd(t, excite); },
    dispose() {
      for (const m of [bodies, heads]) { m.dispose(); scene.remove(m); }
      bodyG.dispose(); headHairG.dispose(); pm.dispose(); pmV.dispose();
      sun.dispose(); hemi.dispose(); rim.dispose();
      lawnT.dispose(); stripT.dispose(); backT.dispose();
      disposeTree(lawn); disposeTree(strip); for (const m of ringMeshes) disposeTree(m); disposeTree(back);
    },
  };
  placeCrowd(0, 0);
  void h;
  return r;
}
