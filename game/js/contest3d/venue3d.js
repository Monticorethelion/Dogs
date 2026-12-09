// Contest venues in 3D: shared building blocks for the contest scene (hub, venue intros, Manners Showcase, podium).
// Everything here is procedural and phone-light: each venue's static dressing is ONE vertex-coloured mesh, plus a lawn /
// floor, a painted backdrop and a merged crowd (a few draw calls). No textures from outside: small canvas paintings only.
//
//   const v = buildVenue(kind)        kind: 'grounds' (hub fair) | 'disc' | 'obedience' | 'agility'
//     v.scene, v.lights.focus(vec3, r), v.crowd (or null): crowd.update(dt, excite 0..1), v.update(dt), v.dispose()
//   camera helpers (logical px, all exact for the given camera):
//     aim(cam, { D, p, gy, cx, cz })   camera at distance D, pitch p, so the ground point (cx, 0, cz) sits on screen row gy
//     proj(cam, vec3, out)              world -> logical { x, y, behind }
//     groundAt(cam, px, py, out)        logical point -> point on the ground plane (or null above the horizon)
//     pxPerM(cam, vec3)                 screen pixels per metre (vertical) at a world point
//     spotFor(cam, px, heightM, wantPx, minPy, maxPy) ground point in column px where something heightM tall shows wantPx tall
//   props: makeRosette(place) makeTrophy() makeStand(color) (Object3D, dispose with disposeTree)
//   makeConfetti(n) -> { mesh, burst(center vec3, spread), update(dt), dispose() }
//   personSpec(look)  contest people looks (data.js) -> walk3d/people3d.js spec
//   createVenueView(type, dog, opts)  venue intro / practice view: the venue, the announcer and the player's dog
import { gfx, THREE } from '../gfx/gfx.js';
import { W, H } from '../config.js';
import { kit, vcMat, roundedBox, blob, lathe, cyl, canvasTex, disposeTree, matrixOf } from '../room3d/kit.js';
import { makePerson } from '../walk3d/people3d.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { CONTESTS } from '../contest/data.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export function seeded(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _ndc = new THREE.Vector2(), _ray = new THREE.Raycaster();
const _gp = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

// ---------------------------------------------------------------- camera helpers
export function aim(cam, { D, p = 0.15, gy, cx = 0, cz = 0 }) {
  cam.aspect = gfx.aspect || W / H; cam.updateProjectionMatrix();
  const tv = Math.tan(cam.fov * Math.PI / 360), n0 = 1 - 2 * gy / H;
  const ty = n0 * tv * D / (-Math.cos(p) - n0 * tv * Math.sin(p));
  cam.position.set(cx, ty + Math.sin(p) * D, cz + Math.cos(p) * D);
  cam.lookAt(cx, ty, cz);
  cam.updateMatrixWorld();
  return cam;
}
export function proj(cam, v, out = {}) {
  _v2.copy(v).project(cam);
  out.x = (_v2.x + 1) / 2 * W; out.y = (1 - _v2.y) / 2 * H; out.behind = _v2.z > 1;
  return out;
}
export function groundAt(cam, px, py, out = new THREE.Vector3(), y = 0) {
  _ray.setFromCamera(_ndc.set(px / W * 2 - 1, -(py / H) * 2 + 1), cam);
  _gp.constant = -y;
  return _ray.ray.intersectPlane(_gp, out);
}
const _q1 = {}, _q2 = {};
export function pxPerM(cam, v) {
  proj(cam, v, _q1); proj(cam, _v.copy(v).setY(v.y + 1), _q2);
  return Math.abs(_q1.y - _q2.y);
}
// The ground point in screen column px where an object heightM tall projects wantPx tall (rows minPy..maxPy searched).
export function spotFor(cam, px, heightM, wantPx, minPy, maxPy, out = new THREE.Vector3()) {
  let lo = minPy, hi = maxPy; // nearer the bottom = nearer the camera = taller
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    if (!groundAt(cam, px, mid, out)) { lo = mid; continue; }
    if (pxPerM(cam, out) * heightM > wantPx) hi = mid; else lo = mid;
  }
  if (!groundAt(cam, px, (lo + hi) / 2, out)) out.set(0, 0, -4);
  return out;
}

// ---------------------------------------------------------------- textures
function lawnTex(base = '#8fc471', seed = 11) {
  return canvasTex(256, 256, (c, w, h) => {
    const R = seeded(seed);
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,240,0.08)'; c.fillRect(0, 0, w / 2, h);
    for (let i = 0; i < 2200; i++) {
      const x = R() * w, y = R() * h, l = 2 + R() * 4;
      c.strokeStyle = R() < 0.5 ? 'rgba(80,140,60,0.32)' : 'rgba(200,235,160,0.32)';
      c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (R() - 0.5) * 2, y - l); c.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const x = R() * w, y = R() * h;
      c.fillStyle = '#fffaf0'; for (let k = 0; k < 6; k++) { c.beginPath(); c.arc(x + Math.cos(k / 6 * TAU) * 2.6, y + Math.sin(k / 6 * TAU) * 2.6, 1.8, 0, TAU); c.fill(); }
      c.fillStyle = '#ffd34d'; c.beginPath(); c.arc(x, y, 1.6, 0, TAU); c.fill();
    }
  }, { repeat: true });
}
function planksTex() {
  return canvasTex(256, 256, (c, w, h) => {
    const R = seeded(5);
    for (let i = 0; i < 8; i++) {
      const y = i * h / 8, l = 0.5 + R() * 0.12;
      c.fillStyle = `hsl(26, 46%, ${Math.round(l * 100)}%)`; c.fillRect(0, y, w, h / 8);
      c.fillStyle = 'rgba(90,50,30,0.35)'; c.fillRect(0, y, w, 2);
      const jx = R() * w; c.fillRect(jx, y, 2, h / 8);
      c.strokeStyle = 'rgba(120,70,40,0.18)'; c.lineWidth = 1;
      for (let k = 0; k < 4; k++) { const yy = y + 4 + R() * (h / 8 - 8); c.beginPath(); c.moveTo(0, yy); c.bezierCurveTo(w * 0.3, yy + 2, w * 0.6, yy - 2, w, yy); c.stroke(); }
    }
  }, { repeat: true });
}
function sandTex() {
  return canvasTex(256, 256, (c, w, h) => {
    const R = seeded(17);
    c.fillStyle = '#e9cf9c'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) { c.fillStyle = R() < 0.5 ? 'rgba(190,150,100,0.25)' : 'rgba(255,245,220,0.3)'; c.fillRect(R() * w, R() * h, 1.5, 1.5); }
  }, { repeat: true });
}
// Painted far backdrop (wrapped on the back half of a big cylinder).
function backdropTex(kind) {
  return canvasTex(1024, 256, (c, w, h) => {
    const R = seeded(kind.length * 7 + 3);
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, kind === 'agility' ? '#a6d8ef' : '#9fd3ef'); g.addColorStop(0.62, '#d7edf5'); g.addColorStop(1, '#f3f4e2');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,0.92)';
    for (const [x, y, s] of [[90, 54, 1.1], [380, 34, 0.8], [640, 66, 1.2], [900, 40, 0.9]]) for (const [ox, oy, r] of [[0, 0, 22], [24, -10, 26], [50, 0, 20], [24, 6, 22]]) { c.beginPath(); c.arc(x + ox * s, y + oy * s, r * s, 0, TAU); c.fill(); }
    const hill = (y0, amp, f, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 16) c.lineTo(x, h * y0 - Math.sin(x / f) * amp - Math.sin(x / 37 + 1) * amp * 0.3); c.lineTo(w, h); c.fill(); };
    hill(0.6, 18, 130, '#c3e2b8');
    if (kind === 'disc') { // a windmill on the far hill
      const x = 640, y = h * 0.52;
      c.fillStyle = '#f6ead6'; c.beginPath(); c.moveTo(x - 12, y + 26); c.lineTo(x - 7, y - 20); c.lineTo(x + 7, y - 20); c.lineTo(x + 12, y + 26); c.fill();
      c.fillStyle = '#d9785a'; c.beginPath(); c.moveTo(x - 10, y - 18); c.lineTo(x, y - 32); c.lineTo(x + 10, y - 18); c.fill();
      c.strokeStyle = '#8a6a55'; c.lineWidth = 3; for (let k = 0; k < 4; k++) { const a = k * TAU / 4 + 0.4; c.beginPath(); c.moveTo(x, y - 20); c.lineTo(x + Math.cos(a) * 30, y - 20 + Math.sin(a) * 30); c.stroke(); }
    }
    hill(0.72, 10, 90, '#a9d49f');
    if (kind === 'grounds' || kind === 'agility') { // far marquees
      for (let i = 0; i < 7; i++) {
        const x = 60 + i * 140 + R() * 40, y = h * 0.74, s = 0.6 + R() * 0.5, cols = [['#f4a3a8', '#fff6ea'], ['#a9d6f0', '#fff6ea'], ['#ffd97a', '#fff6ea'], ['#b8e0b0', '#fff6ea']][i % 4];
        for (let k = 0; k < 6; k++) { c.fillStyle = cols[k % 2]; c.fillRect(x - 30 * s + k * 10 * s, y - 26 * s, 10 * s, 26 * s); }
        c.fillStyle = cols[0]; c.beginPath(); c.moveTo(x - 34 * s, y - 26 * s); c.lineTo(x, y - 50 * s); c.lineTo(x + 34 * s, y - 26 * s); c.fill();
        c.strokeStyle = '#8a6a55'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y - 50 * s); c.lineTo(x, y - 62 * s); c.stroke();
        c.fillStyle = cols[0]; c.beginPath(); c.moveTo(x, y - 62 * s); c.lineTo(x + 10 * s, y - 58 * s); c.lineTo(x, y - 54 * s); c.fill();
      }
    }
    for (let i = 0; i < 30; i++) {
      const x = R() * w, r = 12 + R() * 18, y = h * (0.78 + R() * 0.08);
      c.fillStyle = ['#86bb84', '#7cb27a', '#93c48d', '#76ab75'][i % 4];
      c.beginPath(); c.arc(x, y - r * 0.6, r, 0, TAU); c.arc(x - r * 0.6, y - r * 0.2, r * 0.75, 0, TAU); c.arc(x + r * 0.6, y - r * 0.2, r * 0.75, 0, TAU); c.fill();
    }
  });
}
// soft round contact shadow (shared look with the tricks yard)
function blobTex() {
  return canvasTex(128, 128, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(40,40,30,0.6)'); g.addColorStop(0.5, 'rgba(40,40,30,0.34)'); g.addColorStop(1, 'rgba(40,40,30,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
}
let BLOB = null, blobUsers = 0;
// A soft shadow pool for an actor that does not cast a real shadow (rivals, crowds). Dispose with disposeContact().
export function makeContact(w = 1, d = 1) {
  if (!BLOB) BLOB = { tex: blobTex(), geo: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2) };
  blobUsers++;
  const m = new THREE.Mesh(BLOB.geo, new THREE.MeshBasicMaterial({ map: BLOB.tex, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  m.scale.set(w, 1, d); m.position.y = 0.004; m.renderOrder = 1; m.userData.contact = true;
  return m;
}
export function disposeContact(m) {
  if (!m) return; m.removeFromParent(); m.material.dispose();
  if (--blobUsers <= 0) { blobUsers = 0; if (BLOB) { BLOB.tex.dispose(); BLOB.geo.dispose(); BLOB = null; } }
}
// Many soft shadow pools in ONE draw call: pools.set(i, x, z, w, d) (w = 0 hides one). Dispose with pools.dispose().
export function makeContacts(n) {
  if (!BLOB) BLOB = { tex: blobTex(), geo: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2) };
  blobUsers++;
  const mesh = new THREE.InstancedMesh(BLOB.geo, new THREE.MeshBasicMaterial({ map: BLOB.tex, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), n);
  mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.userData.contact = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const pools = {
    mesh,
    set(i, x, z, w, d = w) { mesh.setMatrixAt(i, m4.compose(p.set(x, 0.004, z), q, sc.set(w || 1e-5, 1, d || 1e-5))); mesh.instanceMatrix.needsUpdate = true; },
    dispose() {
      mesh.removeFromParent(); mesh.material.dispose(); mesh.dispose?.();
      if (--blobUsers <= 0) { blobUsers = 0; if (BLOB) { BLOB.tex.dispose(); BLOB.geo.dispose(); BLOB = null; } }
    },
  };
  for (let i = 0; i < n; i++) pools.set(i, 0, 0, 0, 0);
  return pools;
}

// ---------------------------------------------------------------- lights
export function addLights(scene, { indoor = false } = {}) {
  const hemi = new THREE.HemisphereLight(indoor ? '#ffe6c8' : '#fff6e6', indoor ? '#7a5240' : '#86b86a', indoor ? 1.15 : 1.25);
  const sun = new THREE.DirectionalLight(indoor ? '#ffe4bd' : '#fff0d6', indoor ? 2.4 : 2.3);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
  const rim = new THREE.DirectionalLight(indoor ? '#ffd9e6' : '#eef6ff', indoor ? 1.0 : 1.3);
  scene.add(hemi, sun, sun.target, rim, rim.target);
  return {
    hemi, sun, rim,
    focus(p, r) {
      sun.target.position.copy(p); rim.target.position.copy(p); rim.position.set(p.x - 1.5 * r, p.y + 2.2 * r, p.z - 3.2 * r);
      sun.position.set(p.x + r * 2.2, p.y + r * 4.5, p.z + r * 3.2);
      const sc = sun.shadow.camera; sc.left = -r * 1.6; sc.right = r * 1.6; sc.top = r * 1.6; sc.bottom = -r * 1.6; sc.near = r * 0.5; sc.far = r * 12;
      sc.updateProjectionMatrix();
    },
    dispose() { sun.dispose(); hemi.dispose(); rim.dispose(); },
  };
}

// ---------------------------------------------------------------- shared kit parts
const FLAGS = ['#f4a3a8', '#ffd97a', '#a9d6f0', '#b8e0b0', '#d7b8f0', '#ffbf8a'];
function triGeo(a, b, c) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...b], 3));
  g.computeVertexNormals(); return g;
}
// A sagging bunting string from a to b (world [x,y,z]) into kit k.
export function bunting(k, a, b, { sag = 0.3, flags = 12, size = 0.22, cord = '#8a6a55', fi = 0 } = {}) {
  const P = (u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - Math.sin(u * Math.PI) * sag, a[2] + (b[2] - a[2]) * u];
  const segs = 14;
  for (let i = 0; i < segs; i++) {
    const p0 = P(i / segs), p1 = P((i + 1) / segs), len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    const g = cyl(size * 0.025, size * 0.025, len, 3);
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(...p0), new THREE.Vector3(...p1), new THREE.Vector3(0, 1, 0));
    g.rotateX(Math.PI / 2); g.applyMatrix4(m); g.translate((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2);
    k.add(g, cord);
  }
  const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
  for (let i = 1; i < flags; i++) {
    const p = P(i / flags), s = size * 0.5;
    k.add(triGeo([p[0] - ux * s, p[1], p[2] - uz * s], [p[0] + ux * s, p[1], p[2] + uz * s], [p[0], p[1] - size * 1.15, p[2]]), FLAGS[(fi + i) % FLAGS.length]);
  }
}
// Striped marquee tent (round), base at (x, 0, z).
function tent(k, x, z, s, cols, R) {
  const n = 12, r = 1.2 * s, h = 1.1 * s;
  for (let i = 0; i < n; i++) {
    const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, am = (a0 + a1) / 2;
    const g = new THREE.PlaneGeometry(2 * r * Math.sin(Math.PI / n) * 1.02, h);
    g.rotateY(-am + Math.PI / 2); g.translate(x + Math.cos(am) * r * Math.cos(Math.PI / n), h / 2, z + Math.sin(am) * r * Math.cos(Math.PI / n));
    k.add(g, cols[i % 2]);
  }
  const roof = new THREE.ConeGeometry(r * 1.12, h * 0.85, n, 1, true); roof.translate(x, h + h * 0.42, z);
  k.add(roof, cols[0]);
  for (let i = 0; i < n; i++) { const a = i / n * TAU; k.add(blob(0.11 * s, 0.09 * s, 0.05 * s, 6, 4), cols[1], { p: [x + Math.cos(a) * r * 1.1, h + 0.02, z + Math.sin(a) * r * 1.1], r: [0, -a, 0] }); }
  k.add(cyl(0.025 * s, 0.025 * s, 0.5 * s, 5), '#8a6a55', { p: [x, h * 1.85 + 0.2 * s, z] });
  k.add(triGeo([x, h * 1.85 + 0.42 * s, z], [x + 0.3 * s, h * 1.85 + 0.34 * s, z], [x, h * 1.85 + 0.24 * s, z]), cols[0] === '#fff6ea' ? cols[1] : cols[0]);
  void R;
}
function tree(k, x, z, s, R) {
  k.add(cyl(0.07 * s, 0.1 * s, 1.3 * s, 6), '#8a6249', { p: [x, 0.65 * s, z] });
  for (const [ox, oy, r] of [[0, 1.55, 0.6], [-0.4, 1.25, 0.45], [0.42, 1.28, 0.48], [0.05, 1.05, 0.4]]) k.add(blob(r * s, r * s * 0.92, r * s, 12, 8), R() < 0.5 ? '#86bb84' : '#7cb27a', { p: [x + ox * s, oy * s, z], vary: 0.05 });
}
function hayBale(k, x, z, r = 0) {
  k.add(roundedBox(0.9, 0.42, 0.5, 0.08, 8, 6), '#e8c76a', { p: [x, 0.21, z], r: [0, r, 0], vary: 0.06 });
  for (const o of [-0.2, 0.2]) k.add(roundedBox(0.03, 0.44, 0.52, 0.01, 4, 3), '#b98a3c', { p: [x + Math.cos(r) * o, 0.21, z - Math.sin(r) * o], r: [0, r, 0] });
}
function ropeLine(k, x0, x1, z, h = 0.55, post = '#f6ead6', rope = '#d9785a') {
  for (let x = x0; x <= x1 + 1e-3; x += 1.6) k.add(cyl(0.035, 0.04, h, 6), post, { p: [x, h / 2, z] });
  k.add(cyl(0.015, 0.015, x1 - x0, 4).rotateZ(Math.PI / 2), rope, { p: [(x0 + x1) / 2, h * 0.88, z] });
}

// ---------------------------------------------------------------- crowd
// Rows of plush spectators: ALL bodies in one mesh, all raised arms (shown while cheering) in another. The two hop
// phases are a per-vertex flag read by a tiny vertex-shader offset, so the crowd costs 1 draw call (2 while cheering).
const SKINS = ['#f2c9a6', '#e6b48f', '#c98e68', '#8d5a3b', '#f6d2b8', '#a8714f'];
const HAIRS = ['#2b2421', '#7a4a2b', '#d27a3a', '#e2b155', '#5a3d31', '#ece8e4', '#1f1a18'];
const COATS = ['#f4a7b9', '#7fb6d9', '#ffd97a', '#9cc5a1', '#c7b6e8', '#ef8a6a', '#fff6ea', '#e9b26a', '#6f8fc9'];
// non-indexed kit geometries (position / normal / color) -> one geometry + a float attribute aGrp = the part's index
function concatGeos(geos) {
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), G = new Float32Array(n);
  let o = 0;
  geos.forEach((g, i) => {
    const c = g.attributes.position.count;
    P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3);
    G.fill(i, o, o + c); o += c; g.dispose();
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.BufferAttribute(C, 3));
  out.setAttribute('aGrp', new THREE.BufferAttribute(G, 1));
  out.computeBoundingSphere();
  return out;
}
function hopMat() {
  const u = { uHop0: { value: 0 }, uHop1: { value: 0 } };
  const m = vcMat({ roughness: 0.9 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'attribute float aGrp;\nuniform float uHop0;\nuniform float uHop1;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += mix(uHop0, uHop1, aGrp);');
  };
  m.customProgramCacheKey = () => 'crowdHop';
  m.userData.u = u;
  return m;
}
export function makeCrowd(spots, { seed = 7, scale = 1 } = {}) {
  const R = seeded(seed);
  const kb = [kit(), kit()], ka = [kit(), kit()];
  spots.forEach((s, i) => {
    const g = i % 2, sc = (s.s || 1) * scale * (0.9 + R() * 0.2), x = s.x, y = s.y || 0, z = s.z;
    const coat = COATS[Math.floor(R() * COATS.length)], skin = SKINS[Math.floor(R() * SKINS.length)], hair = HAIRS[Math.floor(R() * HAIRS.length)];
    const sit = s.sit ? 0.55 : 1;
    kb[g].add(blob(0.24 * sc, 0.32 * sc * sit, 0.2 * sc, 7, 5), coat, { p: [x, y + 0.3 * sc * sit + (s.sit ? 0.05 : 0.45) * sc, z] });
    const hy = y + (s.sit ? 0.78 : 1.2) * sc;
    kb[g].add(blob(0.17 * sc, 0.17 * sc, 0.16 * sc, 8, 5), skin, { p: [x, hy, z] });
    kb[g].add(blob(0.18 * sc, 0.12 * sc, 0.17 * sc, 7, 4), hair, { p: [x, hy + 0.07 * sc, z - 0.02 * sc] });
    kb[g].add(blob(0.03 * sc, 0.03 * sc, 0.01 * sc, 4, 3), '#2b2421', { p: [x - 0.05 * sc, hy + 0.01 * sc, z + 0.155 * sc] });
    kb[g].add(blob(0.03 * sc, 0.03 * sc, 0.01 * sc, 4, 3), '#2b2421', { p: [x + 0.05 * sc, hy + 0.01 * sc, z + 0.155 * sc] });
    for (const sx of [-1, 1]) ka[g].add(blob(0.045 * sc, 0.19 * sc, 0.045 * sc, 5, 4), coat, { p: [x + sx * 0.25 * sc, hy + 0.12 * sc, z + 0.02 * sc], r: [0, 0, sx * -0.35] });
  });
  const geoOf = (ks) => concatGeos(ks.map(k => (k.parts.length ? k.geometry() : new THREE.BoxGeometry(0, 0, 0).toNonIndexed())));
  const bm = hopMat(), am = hopMat();
  const bodies = new THREE.Mesh(geoOf(kb), bm), arms = new THREE.Mesh(geoOf(ka), am);
  for (const m of [bodies, arms]) { m.castShadow = false; m.receiveShadow = false; }
  const group = new THREE.Group(); group.add(bodies, arms);
  let t = 0, ex = 0;
  return {
    group,
    update(dt, excite = 0) {
      t += dt; ex += (excite - ex) * Math.min(1, dt * 4);
      for (let g = 0; g < 2; g++) {
        const hop = Math.max(0, Math.sin(t * (6 + ex * 4) + g * 1.7)) * 0.06 * ex + Math.sin(t * 1.3 + g) * 0.008;
        bm.userData.u['uHop' + g].value = hop;
        am.userData.u['uHop' + g].value = hop + Math.sin(t * 10 + g) * 0.02 * ex;
      }
      arms.visible = ex > 0.25;
    },
    dispose() { disposeTree(group); group.removeFromParent(); },
  };
}

// ---------------------------------------------------------------- props: rosette, trophy, stand, confetti
const PLACE_COL = [['#f2c14e', '#d9a12e'], ['#a9d6f0', '#6f9fc9'], ['#ef8a6a', '#c9604a'], ['#c7b6e8', '#9b86c9']];
// rosette / trophy parts into a kit k under matrix M (so several props can share one merged mesh)
const _mm = new THREE.Matrix4();
const under = (M, o) => (M ? { m: _mm.multiplyMatrices(M, matrixOf(o)).clone() } : o);
export function rosetteInto(k, place = 1, M = null) {
  const [c0, c1] = PLACE_COL[Math.max(0, Math.min(3, place - 1))];
  for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; k.add(blob(0.05, 0.028, 0.012, 5, 3), i % 2 ? c0 : c1, under(M, { p: [Math.cos(a) * 0.075, Math.sin(a) * 0.075, 0], r: [0, 0, a] })); }
  k.add(cyl(0.062, 0.062, 0.02, 16).rotateX(Math.PI / 2), c1, under(M, { p: [0, 0, 0.005] }));
  k.add(cyl(0.045, 0.045, 0.024, 16).rotateX(Math.PI / 2), '#fff6ea', under(M, { p: [0, 0, 0.01] }));
  for (const sx of [-1, 1]) k.add(roundedBox(0.045, 0.16, 0.008, 0.004, 4, 3), c0, under(M, { p: [sx * 0.03, -0.14, -0.005], r: [0, 0, sx * 0.22] }));
  return k;
}
export function trophyInto(k, M = null) {
  k.add(lathe([[0, 0], [0.11, 0], [0.11, 0.04], [0.08, 0.05], [0.08, 0.09], [0.03, 0.11], [0.025, 0.17], [0.05, 0.2], [0.12, 0.24], [0.14, 0.34], [0.13, 0.36], [0.0, 0.36]], 20), '#ffd45a', under(M, {}));
  for (const sx of [-1, 1]) k.add(new THREE.TorusGeometry(0.05, 0.012, 6, 12, Math.PI * 1.2).rotateZ(sx > 0 ? -Math.PI * 0.6 : Math.PI * 0.4 + Math.PI * 0.2), '#f6c445', under(M, { p: [sx * 0.135, 0.3, 0] }));
  k.add(roundedBox(0.2, 0.06, 0.2, 0.015, 6, 4), '#7a4a2b', under(M, { p: [0, -0.03, 0] }));
  k.add(blob(0.04, 0.04, 0.012, 8, 6), '#fff6ea', under(M, { p: [0, 0.28, 0.13] }));
  return k;
}
export const trophyMat = () => vcMat({ roughness: 0.32, metalness: 0.12, emissive: new THREE.Color('#4a3200'), emissiveIntensity: 0.35 });
export function makeRosette(place = 1, s = 1) {
  const m = rosetteInto(kit(), place).mesh(vcMat({ roughness: 0.6 }), { cast: true, receive: false });
  m.scale.setScalar(s);
  return m;
}
export function makeTrophy(s = 1) {
  const m = trophyInto(kit()).mesh(trophyMat(), { cast: true, receive: false });
  m.scale.setScalar(s);
  return m;
}
// A round show stand (a little drum with a ribbon band), top at y = h.
export function makeStand(col = '#f6ead6', band = '#ef8a6a', r = 0.5, h = 0.18) {
  const k = kit();
  k.add(cyl(r, r * 1.04, h, 28), col, { p: [0, h / 2, 0] });
  k.add(cyl(r * 1.05, r * 1.06, h * 0.32, 28, true), band, { p: [0, h * 0.5, 0] });
  k.add(cyl(r * 0.96, r * 0.96, 0.01, 28), '#fffaf0', { p: [0, h + 0.004, 0] });
  const m = k.mesh(vcMat({ roughness: 0.75 }), { cast: false, receive: true });
  m.userData.top = h;
  return m;
}
export function makeConfetti(n = 160) {
  const geo = new THREE.PlaneGeometry(0.05, 0.08);
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false });
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.frustumCulled = false;
  const col = new THREE.Color(), P = [];
  const cols = ['#f4a3a8', '#ffd97a', '#a9d6f0', '#b8e0b0', '#d7b8f0', '#ffbf8a', '#ffffff', '#ef6a5a'];
  for (let i = 0; i < n; i++) { mesh.setColorAt(i, col.set(cols[i % cols.length])); P.push({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), life: 0 }); }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), zero = new THREE.Vector3(0, 0, 0);
  let k = 0, size = 1;
  const hideAll = () => { m4.compose(zero, q.identity(), sc.set(0, 0, 0)); for (let i = 0; i < n; i++) mesh.setMatrixAt(i, m4); mesh.instanceMatrix.needsUpdate = true; };
  hideAll();
  return {
    mesh,
    burst(c, spread = 1, count = 60, scale = 1) {
      size = scale;
      for (let j = 0; j < count; j++) {
        const p = P[k++ % n]; p.on = true; p.life = 3 + Math.random() * 1.5;
        p.p.set(c.x + (Math.random() - 0.5) * spread * 0.4, c.y, c.z + (Math.random() - 0.5) * spread * 0.3);
        const a = Math.random() * TAU, sp = (0.8 + Math.random() * 1.6) * spread;
        p.v.set(Math.cos(a) * sp, (2.2 + Math.random() * 2.2) * spread, Math.sin(a) * sp * 0.5);
        p.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); p.w.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
      }
    },
    update(dt) {
      for (let i = 0; i < n; i++) {
        const p = P[i];
        if (!p.on) continue;
        p.life -= dt; if (p.life <= 0) { p.on = false; m4.compose(zero, q.identity(), sc.set(0, 0, 0)); mesh.setMatrixAt(i, m4); continue; }
        p.v.y -= 4.5 * dt * size; p.v.multiplyScalar(1 - Math.min(1, dt * 1.8));
        p.p.addScaledVector(p.v, dt);
        if (p.p.y < 0.01) { p.p.y = 0.01; p.v.set(0, 0, 0); p.w.multiplyScalar(0.9); }
        p.r.x += p.w.x * dt; p.r.y += p.w.y * dt; p.r.z += p.w.z * dt;
        q.setFromEuler(p.r); const s = size * Math.min(1, p.life * 2);
        m4.compose(p.p, q, sc.set(s, s, s)); mesh.setMatrixAt(i, m4);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { geo.dispose(); mat.dispose(); mesh.dispose?.(); mesh.removeFromParent(); },
  };
}

// contest people looks (2D data) -> 3D person spec
export function personSpec(look = {}) {
  return {
    skin: look.skin || '#f2c9a6', hair: look.hair || '#5a3d31', coat: look.shirt || '#7fb6d9', pants: look.pants || '#5a4a5e',
    style: look.hat === 'bun' ? 'bun' : look.hat === 'cap' || look.hat === 'visor' ? 'cap' : 'short',
    capCol: look.hat === 'visor' ? '#ffffff' : undefined, glasses: !!look.glasses,
  };
}

// One draw call per person: a people3d person's parts (torso + head, thighs, shins, arms: seven meshes) merged into ONE
// skinned mesh whose "bones" are the person's own joint groups, so person.update() (lean, crouch, wave, reach, pat) and
// head() / hand() keep working. The original part meshes stay in the tree, hidden. Call once, right after makePerson.
const _mi = new THREE.Matrix4(), _mr = new THREE.Matrix4();
export function mergePerson(p) {
  if (p._merged) return p;
  const root = p.root;
  root.updateMatrixWorld(true);
  _mi.copy(root.matrixWorld).invert();
  const parts = [];
  root.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && o.visible) parts.push(o); });
  if (!parts.length) return p;
  // the arm groups (found the same way the contest code finds them), cached before the meshes are hidden
  const arms = [];
  root.traverse(o => { if (o.isGroup && o !== root && o.children.length === 1 && o.children[0].isMesh && o.position.y > 1.2) arms.push(o); });
  p._arms = arms.length >= 2 ? { L: arms[arms.length - 2], R: arms[arms.length - 1] } : null;
  p._armR = arms.length ? arms[arms.length - 1] : null;
  const bones = [], inv = [];
  let nv = 0, ni = 0;
  for (const m of parts) { nv += m.geometry.attributes.position.count; ni += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), SI = new Uint16Array(nv * 4), SW = new Float32Array(nv * 4);
  const I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const m of parts) {
    const b = m.parent; let bi = bones.indexOf(b);
    if (bi < 0) { bi = bones.length; bones.push(b); inv.push(_mr.multiplyMatrices(_mi, b.matrixWorld).clone().invert()); }
    const g = m.geometry.clone(); g.applyMatrix4(_mr.multiplyMatrices(_mi, m.matrixWorld));
    const c = g.attributes.position.count;
    P.set(g.attributes.position.array, vo * 3); N.set(g.attributes.normal.array, vo * 3);
    if (g.attributes.color) C.set(g.attributes.color.array, vo * 3); else C.fill(1, vo * 3, (vo + c) * 3);
    for (let i = 0; i < c; i++) { SI[(vo + i) * 4] = bi; SW[(vo + i) * 4] = 1; }
    if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) I[io + i] = a[i] + vo; io += a.length; }
    else { for (let i = 0; i < c; i++) I[io + i] = vo + i; io += c; }
    vo += c; g.dispose();
    m.visible = false;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  geo.setIndex(new THREE.BufferAttribute(I, 1));
  const sk = new THREE.SkinnedMesh(geo, parts[0].material);
  sk.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4());
  sk.frustumCulled = false; sk.castShadow = false; sk.receiveShadow = false;
  root.add(sk);
  p._merged = sk;
  const d0 = p.dispose;
  p.dispose = function () { sk.removeFromParent(); sk.skeleton.dispose?.(); geo.dispose(); return d0.call(p); };
  return p;
}

// ---------------------------------------------------------------- venues
export function buildVenue(kind = 'grounds', opts = {}) {
  const scene = new THREE.Scene();
  const indoor = kind === 'obedience';
  scene.background = new THREE.Color(indoor ? '#4a2c40' : '#cfe9f3');
  scene.fog = indoor ? new THREE.Fog('#5b3a52', 14, 34) : new THREE.Fog('#e6f1e4', 18, 48);
  const R = seeded(kind.length * 31 + 5);
  const FOG0 = [scene.fog.near, scene.fog.far];
  const lights = addLights(scene, { indoor });
  const root = new THREE.Group(); scene.add(root); // everything the venue builds (disposed with it; actors are not)
  const owned = [];   // textures to dispose
  const k = kit();
  let crowdSpots = [];
  const anim = [];    // per-frame callbacks (windmill sails, lantern sway)

  if (!indoor) {
    const lt = kind === 'agility' ? lawnTex('#93cf7c', 13) : lawnTex(kind === 'disc' ? '#95c975' : '#8fc471'); lt.repeat.set(40, 40); owned.push(lt);
    const lawn = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: lt, roughness: 1 }));
    lawn.receiveShadow = true; root.add(lawn);
    const bt = backdropTex(kind); owned.push(bt);
    const back = new THREE.Mesh(new THREE.CylinderGeometry(36, 36, 16, 40, 1, true, Math.PI * 0.5, Math.PI), new THREE.MeshBasicMaterial({ map: bt, side: THREE.BackSide, fog: false }));
    back.position.set(0, 5.2, 0); root.add(back);
  }

  if (kind === 'grounds') {
    // a cosy show ground seen across the lawn: marquees, bunting between flag poles, hay bales, trees, a ring rope with
    // a crowd behind it (all well back: the hub camera looks from far, the dogs stand on their stands up front)
    const tc = [['#f4a3a8', '#fff6ea'], ['#a9d6f0', '#fff6ea'], ['#ffd97a', '#fff6ea'], ['#b8e0b0', '#fff6ea'], ['#d7b8f0', '#fff6ea']];
    [[-13, -32, 2.2], [-4, -38, 2.4], [6, -34, 2.3], [16, -30, 2.0], [1, -46, 2.6], [-22, -42, 2.4], [22, -44, 2.5]].forEach(([x, z, s], i) => tent(k, x, z, s, tc[i % tc.length], R));
    const poles = [[-9, -11], [-3.2, -12], [3.2, -12], [9, -11]];
    for (const [x, z] of poles) { k.add(cyl(0.06, 0.07, 3.0, 6), '#f6ead6', { p: [x, 1.5, z] }); k.add(blob(0.12, 0.12, 0.12, 8, 6), '#f2c14e', { p: [x, 3.05, z] }); }
    for (let i = 0; i < poles.length - 1; i++) bunting(k, [poles[i][0], 2.9, poles[i][1]], [poles[i + 1][0], 2.9, poles[i + 1][1]], { sag: 0.6, size: 0.36, fi: i * 2 });
    bunting(k, [-15, 2.7, -8], [-9, 2.9, -11], { sag: 0.5, size: 0.36, fi: 1 });
    bunting(k, [9, 2.9, -11], [15, 2.7, -8], { sag: 0.5, size: 0.36, fi: 3 });
    for (const [x, z, r] of [[-6.5, -7.5, 0.3], [6.8, -7.2, -0.4], [-8.4, -6.4, 1.2], [8.8, -12.5, 0.2]]) hayBale(k, x, z, r);
    for (const [x, z, s] of [[-19, -22, 2.0], [-11, -30, 1.8], [19, -21, 1.9], [10, -26, 2.0], [-24, -10, 1.7], [24, -9, 1.8]]) tree(k, x, z, s, R);
    if (!opts.noCrowd) ropeLine(k, -14, 14, -9.2, 0.6);
    // a little show sign
    k.add(roundedBox(2.2, 0.66, 0.08, 0.05), '#7a4a2b', { p: [-6.6, 1.5, -18.6] });
    k.add(roundedBox(2.0, 0.5, 0.085, 0.04), '#f6e3c8', { p: [-6.6, 1.5, -18.58] });
    for (const sx of [-0.9, 0.9]) k.add(cyl(0.04, 0.04, 1.3, 5), '#7a4a2b', { p: [-6.6 + sx, 0.65, -18.62] });
    crowdSpots = [];
    for (let i = 0; i < 20; i++) crowdSpots.push({ x: -13 + i * 1.35 + R() * 0.3, z: -10.2 - R() * 0.9, s: 1 });
    if (opts.noCrowd) crowdSpots = [];
  } else if (kind === 'disc') {
    // Windmill Hill Meadow: a white field line, flags, a windmill, picnic crowd on the slope
    const wx = 7, wz = -14;
    k.add(lathe([[1.1, 0], [1.0, 2.2], [0.75, 4.2], [0.0, 4.25]], 12), '#f6ead6', { p: [wx, 0, wz] });
    k.add(new THREE.ConeGeometry(0.95, 1.1, 12), '#d9785a', { p: [wx, 4.7, wz] });
    k.add(roundedBox(0.5, 0.8, 0.1, 0.05), '#a9d6f0', { p: [wx, 0.4, wz + 1.05] });
    for (const [x, z, s] of [[-9, -12, 1.6], [-5, -16, 1.3], [-12, -6, 1.5], [11, -6, 1.4], [3, -19, 1.4]]) tree(k, x, z, s, R);
    for (let x = -10; x <= 10; x += 0.5) k.add(roundedBox(0.36, 0.01, 0.08, 0.004, 3, 2), '#fffaf0', { p: [x, 0.006, -5.4] });
    for (const [x, c] of [[-10, '#ef6a5a'], [-4, '#ffd97a'], [4, '#a9d6f0'], [10, '#b8e0b0']]) { k.add(cyl(0.025, 0.025, 1.6, 5), '#fff6ea', { p: [x, 0.8, -8.4] }); k.add(triGeo([x, 1.6, -8.4], [x + 0.5, 1.45, -8.4], [x, 1.3, -8.4]), c); }
    bunting(k, [-10, 1.55, -8.4], [10, 1.55, -8.4], { sag: 0.25, size: 0.26, flags: 30 });
    for (const [x, z, c] of [[-5.5, -9.6, '#f4a3a8'], [4.6, -9.8, '#a9d6f0']]) { k.add(roundedBox(1.6, 0.02, 1.2, 0.01, 4, 3), c, { p: [x, 0.01, z] }); }
    hayBale(k, -2.6, -6.6, 0.2); hayBale(k, 2.6, -7, -0.3);
    crowdSpots = [];
    for (let i = 0; i < 14; i++) crowdSpots.push({ x: -9 + i * 1.35 + R() * 0.4, z: -9.3 - R() * 0.9, s: 0.95, sit: R() < 0.5 });
    // turning sails (own mesh: they rotate)
    const sk = kit();
    for (let i = 0; i < 4; i++) { const a = i * TAU / 4; sk.add(roundedBox(0.36, 2.0, 0.03, 0.015, 4, 3).translate(0, 1.05, 0).rotateZ(a), '#fff6ea'); sk.add(roundedBox(0.06, 2.1, 0.05, 0.02, 3, 3).translate(0, 1.05, 0).rotateZ(a), '#8a6a55'); }
    sk.add(cyl(0.12, 0.12, 0.2, 8).rotateX(Math.PI / 2), '#8a6a55');
    const sails = sk.mesh(vcMat(), { cast: false, receive: false }); sails.position.set(wx, 4.0, wz + 1.0); root.add(sails);
    anim.push((dt) => { sails.rotation.z -= dt * 0.5; });
  } else if (kind === 'agility') {
    // Cloverbrook Arena: sand ring with jumps, a tunnel and weave poles; boards and stands with a crowd
    const st = sandTex(); st.repeat.set(10, 10); owned.push(st);
    const ring = new THREE.Mesh(new THREE.CircleGeometry(7, 40).rotateX(-Math.PI / 2).scale(1.4, 1, 0.8), new THREE.MeshStandardMaterial({ map: st, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    ring.position.set(0, 0.003, -3); ring.receiveShadow = true; root.add(ring);
    const jump = (x, z, r = 0) => {
      for (const sx of [-0.55, 0.55]) k.add(roundedBox(0.08, 0.7, 0.08, 0.02, 4, 3), '#fff6ea', { p: [x + Math.cos(r) * sx, 0.35, z - Math.sin(r) * sx] });
      for (let i = 0; i < 5; i++) k.add(cyl(0.022, 0.022, 0.22, 6).rotateZ(Math.PI / 2), i % 2 ? '#ef6a5a' : '#fff6ea', { p: [x + Math.cos(r) * (-0.44 + i * 0.22), 0.42, z - Math.sin(r) * (-0.44 + i * 0.22)], r: [0, r, 0] });
    };
    jump(-3.5, -4, 0.3); jump(3.4, -5, -0.2); jump(0.2, -8, 0);
    // tunnel: an open tube arc
    const tun = new THREE.TorusGeometry(1.6, 0.36, 10, 16, Math.PI * 0.6); tun.rotateX(Math.PI / 2); tun.translate(-5.6, 0.34, -7.2);
    k.add(tun, '#6f8fc9');
    for (let i = 0; i < 4; i++) { const a = i / 3 * Math.PI * 0.6; const g = new THREE.TorusGeometry(1.6, 0.375, 10, 2, 0.05).rotateX(Math.PI / 2); g.rotateY(-a); g.translate(-5.6, 0.34, -7.2); k.add(g, '#f2c14e'); }
    for (let i = 0; i < 8; i++) k.add(cyl(0.025, 0.025, 0.9, 6), i % 2 ? '#f2c14e' : '#fff6ea', { p: [4.4 + i * 0.45, 0.45, -8.8] });
    k.add(roundedBox(3.6, 0.04, 0.12, 0.02), '#fff6ea', { p: [5.97, 0.02, -8.8] });
    // seesaw
    k.add(roundedBox(3.2, 0.06, 0.3, 0.02), '#ef8a6a', { p: [-1.5, 0.35, -10.5], r: [0, 0, 0.18] });
    k.add(new THREE.ConeGeometry(0.25, 0.4, 4), '#fff6ea', { p: [-1.5, 0.2, -10.5] });
    // boards round the ring + stands behind
    for (let i = 0; i < 16; i++) { const x = -11 + i * 1.47; k.add(roundedBox(1.4, 0.5, 0.06, 0.02), i % 2 ? '#9cc5a1' : '#fff6ea', { p: [x, 0.25, -12.2] }); }
    for (let r = 0; r < 3; r++) k.add(roundedBox(22, 0.2, 0.8, 0.04), r % 2 ? '#c98b55' : '#b97a46', { p: [0, 0.6 + r * 0.45, -13.2 - r * 0.8] });
    crowdSpots = [];
    for (let r = 0; r < 3; r++) for (let i = 0; i < 12; i++) crowdSpots.push({ x: -9.5 + i * 1.7 + (r % 2) * 0.8 + R() * 0.3, y: 0.7 + r * 0.45, z: -13.2 - r * 0.8, s: 1.05, sit: true });
    bunting(k, [-11, 3.5, -12.4], [11, 3.5, -12.4], { sag: 0.7, size: 0.35, flags: 26 });
    for (const x of [-11, 11]) k.add(cyl(0.06, 0.07, 3.6, 6), '#f6ead6', { p: [x, 1.8, -12.4] });
    for (const [x, z, s] of [[-14, -6, 1.6], [14, -7, 1.5], [-15, -16, 1.6], [15, -17, 1.4]]) tree(k, x, z, s, R);
  } else if (indoor) {
    // Lantern Hall, built for a tall phone view: a warm plank floor with a patterned rug, tiered velvet seats packed
    // with a cheering crowd, a panelled back wall with the venue sign, velvet curtains that frame whatever the camera
    // sees (v.fitWings) and strings of paper lanterns and fairy lights overhead. All merged: a handful of draw calls.
    const pt = planksTex(); pt.repeat.set(10, 10); owned.push(pt);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: pt, roughness: 0.7 }));
    floor.receiveShadow = true; root.add(floor);
    const BZ = HALL.wallZ;
    // back wall: panels, a wainscot, a picture rail
    k.add(roundedBox(30, 10, 0.3, 0.05), '#8e5a74', { p: [0, 5, BZ - 0.2] });
    for (let x = -12; x <= 12; x += 1.6) k.add(roundedBox(1.25, 1.2, 0.05, 0.04), '#9a6682', { p: [x, 2.5, BZ] });
    k.add(roundedBox(30, 0.12, 0.12, 0.04), '#f2c14e', { p: [0, 3.3, BZ + 0.05] });
    k.add(roundedBox(30, 0.12, 0.12, 0.04), '#6b3e57', { p: [0, 1.75, BZ + 0.05] });
    // side walls (far out: only a wide view sees them)
    for (const sx of [-1, 1]) k.add(roundedBox(0.3, 10, 24, 0.05), '#7d4b66', { p: [sx * 11, 5, BZ + 12] });
    // tiered seats: velvet risers with gold trim, the crowd sits on them
    crowdSpots = [];
    const T = HALL.tiers;
    for (let i = 0; i < T.n; i++) {
      const z = T.z0 - i * T.d, y = (i + 1) * T.h;
      k.add(roundedBox(T.w, y, T.d + 0.02, 0.03, 4, 4), i % 2 ? '#7a2836' : '#8e2f3c', { p: [0, y / 2, z - T.d / 2] });
      k.add(roundedBox(T.w + 0.02, 0.05, 0.05, 0.02, 3, 3), '#f2c14e', { p: [0, y - 0.03, z + 0.01] });
      const nn = 18 - (i % 2), sp = (T.w - 0.8) / 17;
      for (let j = 0; j < nn; j++) crowdSpots.push({ x: -T.w / 2 + 0.4 + (j + (i % 2) * 0.5) * sp + (R() - 0.5) * 0.08, y: y - 0.03, z: z - T.d * 0.55, s: 0.6, sit: true });
    }
    // a gold-balled rail in front of the seats
    k.add(roundedBox(T.w, 0.05, 0.05, 0.02, 3, 3), '#c99a3a', { p: [0, 0.46, T.z0 + 0.2] });
    for (let x = -T.w / 2; x <= T.w / 2 + 1e-3; x += 0.7) { k.add(cyl(0.02, 0.02, 0.46, 5), '#c99a3a', { p: [x, 0.23, T.z0 + 0.2] }); k.add(blob(0.05, 0.05, 0.05, 6, 4), '#f2c14e', { p: [x, 0.49, T.z0 + 0.2] }); }
    // a scalloped valance across the top of the stage opening
    for (let i = 0; i < 24; i++) k.add(blob(0.55, 0.36, 0.18, 7, 5), i % 2 ? '#8e2f3c' : '#a83a4b', { p: [-11.5 + i, HALL.valY, HALL.curtZ - 0.1] });
    k.add(roundedBox(24, 0.12, 0.12, 0.04), '#f2c14e', { p: [0, HALL.valY - 0.3, HALL.curtZ + 0.02] });
    // little potted palms either side of the rug
    for (const sx of [-1, 1]) {
      k.add(cyl(0.22, 0.17, 0.4, 10), '#c46a4a', { p: [sx * 3.1, 0.2, -2.6] });
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; k.add(blob(0.36, 0.08, 0.14, 6, 4), i % 2 ? '#6fa86a' : '#86bb84', { p: [sx * 3.1 + Math.cos(a) * 0.22, 0.62, -2.6 + Math.sin(a) * 0.22], r: [0, -a, -0.5] }); }
    }
  }
  // static dressing: one mesh (cast none, receive shadows)
  const staticMesh = k.mesh(vcMat({ roughness: 0.88 }), { cast: false, receive: true });
  root.add(staticMesh);
  // hall extras: lanterns (unlit glow material), mat recolour, the name board text
  const hall = indoor ? fixHall(root, owned, anim, R) : null;

  const crowd = crowdSpots.length ? makeCrowd(crowdSpots, { seed: kind.length * 13 }) : null;
  if (crowd) root.add(crowd.group);

  const v = {
    kind, scene, root, lights, crowd, staticMesh, hall,
    // the hall's curtains frame the view: their inner edges sit `edge` px in from the screen sides (the camera must be
    // aimed first; venue scale / offset included)
    fitWings(cam, edge = 56) {
      if (!hall) return;
      const zc = root.position.z + HALL.curtZ * root.scale.x;
      const pl = new THREE.Plane(new THREE.Vector3(0, 0, 1), -zc), xs = [];
      for (const nx of [1 - 2 * edge / W, -1 + 2 * edge / W]) {
        _ray.setFromCamera(_ndc.set(nx, 0), cam);
        const hit = _ray.ray.intersectPlane(pl, _v);
        xs.push(hit ? (hit.x - root.position.x) / root.scale.x : nx * 3);
      }
      hall.setWings(Math.max(0.6, xs[0]), Math.min(-0.6, xs[1]));
    },
    update(dt, excite = 0) { if (crowd) crowd.update(dt, excite); for (const f of anim) f(dt); },
    // shrink / grow the whole venue about the origin (a miniature fair behind dogs that are framed big), keeping the
    // fog where it was relative to a camera camD from the origin
    setScale(k, camD = 0, fogK = 1) {
      root.scale.setScalar(k);
      if (scene.fog) { scene.fog.near = camD + FOG0[0] * k * fogK; scene.fog.far = camD + FOG0[1] * k * fogK; }
    },
    dispose() {
      if (crowd) crowd.dispose();
      disposeTree(root); root.removeFromParent(); lights.dispose();
      for (const t of owned) t.dispose();
    },
  };
  return v;
}
// Lantern Hall layout (hall units; the whole hall is scaled with the camera so every dog sees the same composition)
export const HALL = { wallZ: -7.0, tiers: { n: 5, z0: -4.3, d: 0.46, h: 0.3, w: 8.4 }, curtZ: -3.3, valY: 4.0, signY: 2.55 };
function rugTex() {
  return canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#d9a441'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#7a3a52'; c.fillRect(8, 8, w - 16, h - 16);
    c.fillStyle = '#f6e3c8'; c.fillRect(18, 18, w - 36, h - 36);
    c.fillStyle = '#9b6fb0'; c.fillRect(24, 24, w - 48, h - 48);
    c.save(); c.beginPath(); c.rect(24, 24, w - 48, h - 48); c.clip();
    for (let y = 0; y <= 8; y++) for (let x = 0; x <= 8; x++) {
      const cx = 24 + x * (w - 48) / 8, cy = 24 + y * (h - 48) / 8, r = (w - 48) / 16;
      c.fillStyle = (x + y) % 2 ? '#b48ac6' : '#8a5fa0';
      c.beginPath(); c.moveTo(cx, cy - r); c.lineTo(cx + r, cy); c.lineTo(cx, cy + r); c.lineTo(cx - r, cy); c.fill();
      c.fillStyle = '#f2c14e'; c.beginPath(); c.arc(cx, cy, 2.2, 0, TAU); c.fill();
    }
    c.restore();
    c.strokeStyle = '#f2c14e'; c.lineWidth = 3; c.strokeRect(13, 13, w - 26, h - 26);
  });
}
// Lantern Hall details that need their own materials: the rug and show mat, glowing lanterns and fairy lights (sway),
// the venue sign, and the two curtains (one instanced mesh, moved by fitWings to frame the view).
function fixHall(scene, owned, anim, R) {
  const BZ = HALL.wallZ;
  const rt = rugTex(); owned.push(rt);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 4.6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: rt, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  rug.position.set(0, 0.004, -1.5); rug.receiveShadow = true; rug.name = 'rug'; scene.add(rug);
  const mk = kit();
  mk.add(cyl(2.6, 2.6, 0.012, 40), '#b9a6dc', { p: [0, 0.006, 0] });
  mk.add(cyl(2.35, 2.35, 0.014, 40), '#ece3f7', { p: [0, 0.008, 0] });
  for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; mk.add(blob(0.05, 0.01, 0.025, 4, 3), '#9b86c9', { p: [Math.cos(a) * 2.48, 0.016, Math.sin(a) * 2.48], r: [0, -a, 0] }); }
  const mat = mk.mesh(vcMat({ roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { cast: false, receive: true });
  mat.name = 'showMat'; mat.position.z = -1.2; scene.add(mat);
  // lanterns + fairy lights + their cords (unlit: they glow)
  const lk = kit();
  const cols = ['#ffd97a', '#f7b98b', '#f4a7b9', '#ffe9a8'];
  const strings = [[-4.2, 2.85, -2.6, 4.2, 2.85, -2.6, 8], [-5.2, 3.0, -4.0, 5.2, 3.0, -4.0, 10]];
  strings.forEach(([x0, y0, z0, x1, y1, z1, n], s) => {
    const P = (u) => [x0 + (x1 - x0) * u, y0 - Math.sin(u * Math.PI) * 0.45, z0 + (z1 - z0) * u];
    for (let i = 0; i < 16; i++) { const a = P(i / 16), b = P((i + 1) / 16); if (Math.abs(a[0] + b[0]) / 2 < 1.4) continue; const len = Math.hypot(b[0] - a[0], b[1] - a[1]); lk.add(cyl(0.012, 0.012, len, 3).rotateZ(Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2), '#3b2a22', { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]] }); }
    for (let i = 0; i < n; i++) {
      const [x, y, z] = P((i + 0.5) / n);
      if (Math.abs(x) < 1.5) continue; // (the venue sign hangs between them)
      lk.add(blob(0.2, 0.25, 0.2, 9, 7), cols[(i + s) % 4], { p: [x, y - 0.3, z] });
      lk.add(cyl(0.1, 0.1, 0.05, 7), '#5a3d31', { p: [x, y - 0.04, z] });
      lk.add(cyl(0.075, 0.075, 0.04, 7), '#5a3d31', { p: [x, y - 0.56, z] });
    }
  });
  // fairy lights looping along the wall above the seats
  for (const [y0, sag, z] of [[2.05, 0.22, BZ + 0.15], [3.2, 0.2, BZ + 0.15]]) {
    for (let i = 0; i <= 36; i++) {
      const u = i / 36, x = -7 + 14 * u, y = y0 - Math.abs(Math.sin(u * Math.PI * 4)) * sag;
      lk.add(blob(0.05, 0.05, 0.05, 5, 4), i % 3 ? '#fff1c2' : '#ffd0a0', { p: [x, y, z] });
    }
  }
  const lmat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const lanterns = lk.mesh(lmat, { cast: false, receive: false }); scene.add(lanterns);
  let t = R() * 10;
  anim.push((dt) => { t += dt; lanterns.position.y = Math.sin(t * 1.1) * 0.025; });
  // the venue sign on the back wall, above the crowd
  const bt = canvasTex(512, 128, (c, w, h) => {
    c.fillStyle = '#7a4a2b'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f6e3c8'; c.fillRect(10, 10, w - 20, h - 20);
    c.font = '800 62px "Baloo 2", "Nunito", system-ui, sans-serif'; c.fillStyle = '#7a62a8'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('Lantern Hall', w / 2, h / 2 + 5);
    c.fillStyle = '#f2c14e'; for (const x of [44, w - 44]) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 8 : 18; c.lineTo(x + Math.cos(a) * r, h / 2 + Math.sin(a) * r); } c.fill(); }
  });
  owned.push(bt);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: bt, fog: false }));
  sign.position.set(0, HALL.signY, BZ + 0.12); sign.name = 'sign'; scene.add(sign);
  // curtains: a pleated velvet drape with a gold tie-back; two instances (left / right)
  const ck = kit();
  for (let i = 0; i < 6; i++) ck.add(cyl(0.17, 0.2, 4.6, 7), i % 2 ? '#a83a4b' : '#c0485a', { p: [0.17 + i * 0.3, 2.3, (i % 2) * 0.08] });
  ck.add(new THREE.TorusGeometry(0.5, 0.05, 5, 12, Math.PI), '#f2c14e', { p: [0.5, 1.35, 0.1], r: [0, 0, Math.PI] });
  ck.add(blob(0.1, 0.12, 0.08, 6, 4), '#f2c14e', { p: [0.04, 1.3, 0.2] });
  const cg = ck.geometry();
  const curtains = new THREE.InstancedMesh(cg, vcMat({ roughness: 0.85 }), 2);
  curtains.frustumCulled = false; curtains.receiveShadow = true;
  scene.add(curtains);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
  const setWings = (x, xl = -x) => {
    curtains.setMatrixAt(0, m4.compose(pos.set(x, 0, HALL.curtZ), q.identity(), one));
    curtains.setMatrixAt(1, m4.compose(pos.set(xl, 0, HALL.curtZ), q.setFromAxisAngle(_v.set(0, 1, 0), Math.PI), one));
    curtains.instanceMatrix.needsUpdate = true;
  };
  setWings(3.2);
  return { sign, curtains, setWings, rug, showMat: mat };
}

// ---------------------------------------------------------------- venue intro / practice view
// The venue, its announcer (intro only) and the player's dog, framed for the 2D intro card:
//   opts.mode 'intro': YOUR dog is the star: framed big (dogPx tall) in screen column dx on ground row gy; the announcer
//     stands a few steps behind it in column ax (same world scale: a puppy really is that small beside a person), head
//     just under the speech bubble (headTop); a short establishing dolly-in.
//   opts.mode 'practice': the dog alone at (W/2, gy), celebrating.
//   view.layout({ gy, ax, dx, dogPx, headTop })   view.setRivals(field) (kept for the contract: the field is listed in 2D)
//   view.headPx() / view.announcerHeadPx()
const PERSON_H = 1.35;   // the announcer's height (a toy-like show: people a little small beside the dogs)
export function createVenueView(type, dog, opts = {}) {
  const C = CONTESTS[type] || CONTESTS.disc;
  const v = buildVenue(type);
  const camera = new THREE.PerspectiveCamera(type === 'obedience' ? 36 : 30, gfx.aspect || W / H, 0.05, 120);
  const mode = opts.mode || 'intro';
  const d3 = createDog3D(dog, { idle: false });
  d3.setAction('sit'); d3.setExpression('excited'); d3.setWag(1);
  v.scene.add(d3.root);
  const hh = d3.restAnchor('head', new THREE.Vector3()).y, len = d3.length || 0.6;
  // (the hall's sign would sit behind the 2D title; the show mat belongs to the event)
  if (v.hall) { v.hall.sign.visible = false; v.hall.showMat.visible = false; }
  const pools = makeContacts(2); v.scene.add(pools.mesh); // dog + announcer: one draw call
  let person = null;
  if (mode === 'intro') { person = mergePerson(makePerson(personSpec(C.announcer.look))); v.scene.add(person.root); }
  let L = null, t = 0, jumpT = 0;
  const st = { D: 2, p: mode === 'intro' ? 0.1 : 0.16, start: 1 };
  // outdoor venues are built for a camera this far away; they scale with the real camera distance
  const VD = type === 'obedience' ? 7.2 : 7.7;
  const dp = new THREE.Vector3();
  const view = {
    scene: v.scene, camera, d3, venue: v,
    update(dt) { view.tick(dt); },
    layout(o) {
      const key = JSON.stringify(o) + H + '|' + (gfx.aspect || 0);
      if (L && L.key === key) return;
      L = { ...o, key };
      // the dog's sitting head height -> dogPx (a puppy a little smaller on screen, a big dog a little bigger)
      const sizeK = 0.86 + 0.14 * clamp((hh - 0.32) / 0.4, 0, 1);
      const tv = Math.tan(camera.fov * Math.PI / 360);
      st.D = hh * H / (2 * tv * o.dogPx * sizeK);
      st.start = mode === 'intro' ? 1.45 : 1.15;
      aim(camera, { D: st.D, p: st.p, gy: o.gy, cx: 0 });
      groundAt(camera, mode === 'intro' ? o.dx : W / 2, o.gy, dp) || dp.set(0, 0, 0);
      d3.root.position.copy(dp);
      d3.root.rotation.y = mode === 'intro' ? -0.28 : 0.3; // facing the camera, a touch toward the announcer
      pools.set(0, dp.x, dp.z, len * 0.8, len * 1.0);
      let k = st.D / VD, focus = dp, r = Math.max(len, hh * 1.3) * 1.2 + 0.2;
      if (person) {
        // the announcer a few steps behind your dog, life size beside it: the ground row whose standing person has
        // the head just below the bubble
        const want = (o.headTop || 268) + 34, sp = new THREE.Vector3();
        let lo = o.gy - 420, hi = o.gy - 6;
        for (let i = 0; i < 24; i++) {
          const mid = (lo + hi) / 2;
          if (!groundAt(camera, o.ax, mid, sp)) { lo = mid; continue; }
          const head = mid - pxPerM(camera, sp) * PERSON_H;
          if (head > want) lo = mid; else hi = mid; // head too low: the person is too small, step closer (lower row)
        }
        if (!groundAt(camera, o.ax, (lo + hi) / 2, sp)) sp.set(-1, 0, dp.z - 1.5);
        sp.z = Math.min(sp.z, dp.z - len * 0.6 - 0.25);
        const ps = PERSON_H / 1.85;
        person.root.scale.setScalar(ps);
        person.root.position.copy(sp);
        st.pRot = Math.atan2(dp.x - sp.x, dp.z - sp.z) * 0.45 + Math.atan2(camera.position.x - sp.x, camera.position.z - sp.z) * 0.55;
        person.root.rotation.y = st.pRot;
        pools.set(1, sp.x, sp.z, 0.7 * ps, 0.5 * ps);
        // the hall at (about) life size, the seats a step behind the announcer
        if (v.hall) k = Math.max(k, (-sp.z + 1.0) / -HALL.tiers.z0, 0.7);
        focus = _v2.copy(dp).lerp(sp, 0.4);
        r = Math.max(r, dp.distanceTo(sp) * 0.7 + 0.4);
      }
      v.setScale(k, 0);
      v.lights.focus(focus, r);
      view.place();
    },
    place() {
      aim(camera, { D: st.D * (L._k || 1), p: st.p, gy: L.gy, cx: 0 });
      v.fitWings(camera, 24);
      d3.lookAt(camera.position);
    },
    setRivals() {},
    tick(dt) {
      t += dt;
      if (!L) return;
      // establishing shot: ease in from a little wider
      const u = clamp(t / 1.4, 0, 1), e = 1 - Math.pow(1 - u, 3);
      const k = st.start + (1 - st.start) * e;
      if (Math.abs((L._k || 1) - k) > 1e-4 || u < 1) { L._k = k; }
      if (person) {
        // a little show: wave to the crowd, then an open-armed "here they are!" toward the dog, a nod while talking
        const cyc = t % 5.2;
        const present = cyc > 2.4 && cyc < 4.6 ? Math.min(1, (cyc - 2.4) * 3, (4.6 - cyc) * 3) : 0;
        person.wave = 0; person.leashArm = 0; person.pet = 0;
        person.lean = 0.05 * Math.sin(t * 5.5) * (1 - present) + 0.08 * present;
        person.root.rotation.y = (st.pRot || 0) + 0.2 * present + Math.sin(t * 0.8) * 0.06;
        person.update(dt, 0);
        const arms = personArms(person);
        if (arms) {
          const w = 1 - present, wv = Math.sin(t * 9) * 0.32;
          arms.R.rotation.set(-0.15 * w - 0.75 * present, 0, (2.45 + wv) * w + 1.05 * present);
          arms.L.rotation.set(-0.7 * present, 0, 0.1 * w - 0.55 * present);
        }
      }
      view.place();
      if (mode === 'practice') {
        jumpT -= dt;
        if (t > 0.3 && jumpT <= 0 && t < 4) { d3.setAction('jump', { loop: false }); jumpT = 2.2; }
        if (d3.actionDone && d3.action === 'jump') d3.setAction('sit');
      } else if (t > 2.4 && Math.floor(t / 3) !== Math.floor((t - dt) / 3)) d3.bark();
      d3.update(dt, Date.now());
      v.update(dt, mode === 'practice' ? 0.6 : 0.2);
    },
    headPx() { return proj(camera, d3.anchor('head', _v)); },
    announcerHeadPx() { return person ? proj(camera, person.head(_v)) : { x: W / 2, y: H / 3 }; },
    dispose() {
      d3.dispose(); pools.dispose();
      if (person) person.dispose();
      v.dispose();
    },
  };
  return view;
}

// a person's two arm groups (people3d builds torso, legs, then the left and the right arm: one mesh each, hung at
// shoulder height), found once
function personArms(p) {
  if (p._arms !== undefined) return p._arms;
  const arms = [];
  p.root.traverse(o => { if (o.isGroup && o !== p.root && o.children.length === 1 && o.children[0].isMesh && o.position.y > 1.2) arms.push(o); });
  p._arms = arms.length >= 2 ? { L: arms[arms.length - 2], R: arms[arms.length - 1] } : null;
  return p._arms;
}
