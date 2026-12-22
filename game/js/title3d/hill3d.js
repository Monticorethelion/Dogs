// The title's sunny hilltop in 3D: your pups on the grass, homes on the hills behind, a kite, bunting, and the toy logo.
//   const s = createHill({ now, cast, tagline })     cast: [{ dog, size, voice, own }] smallest voice first (it runs about)
//   gfx.use(s);  each frame s.sync({ t, tt, logoY, ribbonY, groundY, pointer })   rows in logical pixels
//   s.hit(p) -> index in cast or -1    s.hop(i)  that pup jumps    s.foot(i), s.head(i) -> { x, y } on screen    s.dispose()
// The camera is fitted so the pups stand on groundY whatever the phone's height.
import { gfx, THREE } from '../gfx/gfx.js';
import { W, H } from '../config.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { kit, roundedBox, blob, cyl, vcMat, canvasTex, disposeTree } from '../room3d/kit.js';
import { makeContacts } from '../contest3d/venue3d.js';
import { grid } from '../shop3d/items3d-kit.js';
import { makeLogo } from './logo3d.js';

const PI = Math.PI, TAU = PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, u) => a + (b - a) * u, sm = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), rng = s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _o = new THREE.Object3D(), _c = new THREE.Color();
const TH = 0.178;                                       // tan of half the picture's width
const PETAL = ['#ff8d73', '#ffd45c', '#ffffff', '#f79ab4', '#c3aef0'];

// the lawn: level where the pups play, then it falls away behind them so you look out over the valley
const lawnY = (x, z) => -0.13 * Math.pow(Math.max(0, -z - 0.75), 1.45) - 0.05 * Math.pow(Math.max(0, Math.abs(x) - 1.1), 1.6) + (Math.sin(x * 2.1 + z) + Math.sin(z * 1.7 - x)) * 0.008;
const hill = (x, a, f, p) => a * (Math.sin(x * f + p) * 0.6 + Math.sin(x * f * 2.3 + p * 1.7) * 0.4);

function skyTex() {
  return canvasTex(270, 600, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h * 0.5); g.addColorStop(0, '#6fc0f0'); g.addColorStop(0.55, '#b9e4f6'); g.addColorStop(1, '#fff1d6'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    const x = w * 0.76, y = h * 0.335; c.save(); c.translate(x, y); for (let i = 0; i < 14; i++) { c.rotate(TAU / 14); const q = c.createLinearGradient(0, 0, 0, 150); q.addColorStop(0, 'rgba(255,248,205,0.6)'); q.addColorStop(1, 'rgba(255,248,205,0)'); c.fillStyle = q; c.beginPath(); c.moveTo(0, 0); c.lineTo(-13, 150); c.lineTo(13, 150); c.fill(); } c.restore();
    const s = c.createRadialGradient(x, y, 8, x, y, 70); s.addColorStop(0, 'rgba(255,240,180,0.95)'); s.addColorStop(1, 'rgba(255,240,180,0)'); c.fillStyle = s; c.fillRect(0, 0, w, h); c.fillStyle = '#ffe484'; c.beginPath(); c.arc(x, y, 19, 0, 7); c.fill();
  });
}
function lawnTex() {
  return canvasTex(512, 512, (c, w, h) => {
    const R = rng(7); c.fillStyle = '#8fd06c'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { c.fillStyle = R() < 0.5 ? 'rgba(160,222,120,0.28)' : 'rgba(110,185,90,0.2)'; const x = R() * w, y = R() * h, r = 20 + R() * 50; for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { c.beginPath(); c.arc(x + ox, y + oy, r, 0, 7); c.fill(); } }
    for (let i = 0; i < 2600; i++) { const x = R() * w, y = R() * h; c.strokeStyle = R() < 0.5 ? 'rgba(84,158,72,0.35)' : 'rgba(208,246,160,0.4)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (R() - 0.5) * 4, y - 5 - R() * 7); c.stroke(); }
  }, { repeat: true });
}
function tree(k, x, y, z, s, col, bloom, R, q = 1) { // q < 1: a plainer one for far away
  const sg = q < 1 ? [9, 6] : [14, 9], B = [[0, 1.0, 0, 0.42, 0], [-0.28, 0.8, 0.06, 0.3, -0.03], [0.29, 0.82, 0.03, 0.31, 0.03], [0.04, 0.74, 0.22, 0.28, 0.05], [0.02, 1.25, 0.02, 0.27, 0.05]]; if (q === 1) B.push([-0.3, 1.1, 0.12, 0.2, 0.03], [0.32, 1.12, 0.1, 0.19, 0.0], [-0.12, 0.92, 0.33, 0.17, 0.06], [0.2, 1.02, 0.31, 0.16, 0.04]);
  k.add(cyl(0.045 * s, 0.075 * s, 0.8 * s, 9), '#9a6d4f', { p: [x, y + 0.38 * s, z] });
  for (const [a, b, c, r, d] of B) k.add(blob(r * s, r * s * 0.92, r * s, ...sg), new THREE.Color(col).offsetHSL(0, 0, d), { p: [x + a * s, y + b * s, z + c * s] });
  if (bloom) for (let i = 0; i < 62; i++) { // blossoms sit on the leaves: never inside another clump
    const [bx, by, bz, r] = B[i % B.length], a = R() * TAU, e = R() * 1.9 - 0.6, p = [bx + Math.cos(a) * Math.cos(e) * r, by + Math.sin(e) * r * 0.92, bz + Math.abs(Math.sin(a) * Math.cos(e)) * r];
    if (B.some((o, j) => j !== i % B.length && Math.hypot(p[0] - o[0], (p[1] - o[1]) / 0.92, p[2] - o[2]) < o[3] * 0.98)) continue;
    for (let q2 = 0; q2 < 2; q2++) k.add(blob(0.017 * s, 0.017 * s, 0.012 * s, 5, 4), i % 3 ? bloom : '#fff6f0', { p: [x + (p[0] + Math.cos(q2 * 2.1) * 0.016) * s, y + (p[1] + Math.sin(q2 * 2.1) * 0.014) * s, z + p[2] * s] });
  }
}
function cottage(k, glow, x, y, z, s, wall, roof, a = 0) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a), new THREE.Vector3(s, s, s)), at = (geo, c, p, r) => { _o.position.set(...p); _o.rotation.set(...(r || [0, 0, 0])); _o.scale.setScalar(1); _o.updateMatrix(); k.add(geo, c, { m: m.clone().multiply(_o.matrix) }); };
  at(new THREE.BoxGeometry(1.5, 1.1, 1.1), wall, [0, 0.5, 0]); const g = new THREE.CylinderGeometry(0.86, 0.86, 1.3, 3).rotateZ(PI / 2).rotateX(PI); g.scale(1.28, 0.72, 0.86); at(g, roof, [0, 1.32, 0]);
  at(new THREE.BoxGeometry(0.2, 0.55, 0.2), '#c98a6a', [0.42, 1.75, 0]); at(new THREE.BoxGeometry(0.3, 0.6, 0.06), new THREE.Color(roof).offsetHSL(0, 0, -0.1), [0.05, 0.3, 0.55]); for (const sx of [-0.45, 0.5]) at(new THREE.BoxGeometry(0.32, 0.34, 0.06), '#ffe59a', [sx, 0.62, 0.55]);
}

export function createHill({ now = Date.now, cast = [], tagline = '' } = {}) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, W / H, 0.3, 90), owned = [], sky = skyTex(), R = rng(23); scene.background = sky; owned.push(sky); scene.fog = new THREE.Fog('#d9ecf8', 12, 70);
  const add = (o, p = scene) => { p.add(o); return o; };
  const hemi = add(new THREE.HemisphereLight('#fff9ec', '#a9cf8a', 2.0)), sun = new THREE.DirectionalLight('#fff0cf', 2.7), rim = add(new THREE.DirectionalLight('#ffe9b8', 0.9)); rim.position.set(3.5, 3, -4); scene.add(sun, sun.target); sun.position.set(-2.6, 5.2, 4.2);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.022; sun.shadow.radius = 3; Object.assign(sun.shadow.camera, { left: -1.9, right: 1.9, top: 2.1, bottom: -1.9, near: 0.5, far: 14 });

  // ---- the lawn, with a trodden path that leads down to the houses
  const lt = lawnTex(); lt.repeat.set(3, 4); owned.push(lt); const pathX = z => 0.16 + Math.sin(z * 0.55 + 0.4) * 0.16 - Math.max(0, z - 0.6) * 0.16;
  const lawn = grid(40, 44, (u, v) => { const x = (u - 0.5) * 7, z = lerp(3.6, -4.6, v); return [x, lawnY(x, z), z]; }), LP = lawn.attributes.position, LC = new Float32Array(LP.count * 3);
  for (let i = 0; i < LP.count; i++) { const x = LP.getX(i), z = LP.getZ(i), d = Math.abs(x - pathX(z)), u = sm((0.3 + z * 0.045 - d) / 0.13); _c.set('#ffffff').lerp(new THREE.Color(2.7, 1.05, 2.3), u); LC.set([_c.r, _c.g, _c.b], i * 3); }
  lawn.setAttribute('color', new THREE.BufferAttribute(LC, 3)); const lawnM = add(new THREE.Mesh(lawn, new THREE.MeshStandardMaterial({ map: lt, vertexColors: true, roughness: 1 }))); lawnM.receiveShadow = true;

  // ---- hills in soft layers, homes and trees on them
  const far = kit(), strip = (z, y0, amp, f, p, col, col2) => { const g = grid(48, 5, (u, v) => { const x = (u - 0.5) * 46, top = y0 + hill(x, amp, f, p); return [x, lerp(top, top - 7, v * v), z + v * 5]; }, false, true); far.add(g, col); return x => y0 + hill(x, amp, f, p); };
  strip(-34, 5.2, 1.5, 0.2, 4.0, '#a99fe0'); const h1 = strip(-25, 2.7, 1.1, 0.3, 1.2, '#7fb7d8'), h2 = strip(-17, 0.75, 0.8, 0.4, 3.1, '#79c98c'), h3 = strip(-9.5, -0.75, 0.42, 0.6, 0.4, '#74c266');
  const HOMES = [[-1.45, -16.4, h2, 0.5, '#fff3df', '#ee7f63', 0.35], [0.1, -16.4, h2, 0.44, '#ffe7ea', '#8d7fd0', -0.1], [1.65, -16.4, h2, 0.52, '#fff6e4', '#f0b03f', -0.35], [-0.72, -9.2, h3, 0.27, '#fff6ea', '#4f9fcb', 0.4], [0.92, -9.2, h3, 0.29, '#fff0dc', '#e8705a', -0.4]];
  for (const [x, z, f, s, a, b, r] of HOMES) cottage(far, null, x, f(x) - 0.05, z, s, a, b, r);
  for (const [x, z, f, s] of [[-0.75, -16.5, h2, 0.6], [0.7, -16.5, h2, 0.7], [1.0, -16.6, h2, 0.5], [2.4, -16.5, h2, 0.8], [-2.2, -16.5, h2, 0.8], [-0.35, -9.3, h3, 0.36], [-1.15, -9.3, h3, 0.44], [1.35, -9.3, h3, 0.4], [0.5, -9.2, h3, 0.3], [0.2, -24, h1, 0.8], [0.6, -24, h1, 0.65], [-2.0, -24, h1, 0.9]]) tree(far, x, f(x) - 0.03, z, s, f === h1 ? '#6fb3b0' : f === h2 ? '#56ac66' : '#4fa552', null, R, 0.6);
  add(far.mesh(vcMat({ roughness: 1 }), { cast: false, receive: false }));

  // ---- two blossom trees frame the view, with bunting between them; a low fence runs along the edge
  const k = kit(), TX = 1.16, TZ = -1.0; for (const s of [-1, 1]) tree(k, s * TX, lawnY(s * TX, TZ), TZ, 1.26, s < 0 ? '#8dcf7c' : '#7fc678', s < 0 ? '#ffb3c4' : '#ffc27a', R);
  for (let i = -9; i <= 9; i++) { const x = i * 0.24, z = -1.75, y = lawnY(x, z); if (Math.abs(x - pathX(z)) < 0.3) continue; k.add(roundedBox(0.09, 0.44, 0.04, 0.018, 6, 5), '#fffaf0', { p: [x, y + 0.2, z] }); k.add(roundedBox(0.25, 0.045, 0.03, 0.01, 5, 4), '#f3e4cb', { p: [x, y + 0.28, z - 0.02] }); k.add(roundedBox(0.25, 0.045, 0.03, 0.01, 5, 4), '#f3e4cb', { p: [x, y + 0.13, z - 0.02] }); }
  const pt = u => new THREE.Vector3(lerp(-0.92, 0.92, u), 1.36 - Math.sin(u * PI) * 0.19, TZ + 0.5); k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.2, 0.4, 0.6, 0.8, 1].map(pt)), 24, 0.006, 5), '#8a6a58');
  add(k.mesh(vcMat({ roughness: 0.9 }), { cast: false }));
  const NF = 13, fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute([-0.062, 0, 0, 0, -0.14, 0, 0.062, 0, 0], 3)); fg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  const flags = add(new THREE.InstancedMesh(fg, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }), NF)); flags.frustumCulled = false; for (let i = 0; i < NF; i++) flags.setColorAt(i, _c.set(['#f27f62', '#ffd25e', '#7cc3ea', '#8fd39a', '#f49ab4', '#b9a4ec'][i % 6]));

  // ---- flowers and grass tufts (instanced, they nod in the breeze)
  const fk = kit(); fk.add(cyl(0.004, 0.005, 0.1, 5), '#6db25e', { p: [0, 0.05, 0] }); const stem = fk.geometry(), hk = kit(); for (let i = 0; i < 5; i++) { const a = i * TAU / 5; hk.add(new THREE.CircleGeometry(0.017, 6).scale(1, 0.75, 1).rotateX(-PI / 2), '#ffffff', { p: [Math.cos(a) * 0.018, 0.1, Math.sin(a) * 0.018], r: [0, -a, 0.25] }); } const petals = hk.geometry(), ck = kit(); ck.add(blob(0.0115, 0.01, 0.0115, 6, 4), '#f5b52e', { p: [0, 0.106, 0] }); const heart = ck.geometry();
  const NFL = 64, spots = []; while (spots.length < NFL) { const z = lerp(-1.3, 3.0, R()), x = (R() - 0.5) * 2.2 * (0.55 + (3 - z) * 0.14); if (Math.abs(x - pathX(z)) < 0.24 + z * 0.045 || (z > -0.5 && z < 0.95 && Math.abs(x) < 0.85)) continue; spots.push([x, z, 0.75 + R() * 0.6, R() * 9, spots.length % 5]); }
  const fmat = vcMat({ roughness: 0.9, side: THREE.DoubleSide }), FM = [stem, petals, heart].map(g => { const m = add(new THREE.InstancedMesh(g, fmat, NFL)); m.frustumCulled = false; return m; }); spots.forEach((s, i) => FM[1].setColorAt(i, _c.set(PETAL[s[4]])));
  const gk = kit(); for (let i = 0; i < 6; i++) { const a = i * 1.9; gk.add(new THREE.ConeGeometry(0.008, 0.08 + (i % 3) * 0.02, 3, 1, true), i % 2 ? '#79c25c' : '#9ddb74', { p: [Math.cos(a) * 0.018, 0.04, Math.sin(a) * 0.018], r: [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35] }); }
  const NT = 90, tuft = add(new THREE.InstancedMesh(gk.geometry(), fmat, NT)); tuft.frustumCulled = false; for (let i = 0; i < NT; i++) { let x, z; do { z = lerp(-1.5, 3.1, R()); x = (R() - 0.5) * 2.4 * (0.55 + (3 - z) * 0.14); } while (Math.abs(x - pathX(z)) < 0.22 + z * 0.045); _o.position.set(x, lawnY(x, z), z); _o.rotation.set(0, R() * 6, 0); _o.scale.setScalar(0.7 + R() * 0.8); _o.updateMatrix(); tuft.setMatrixAt(i, _o.matrix); }

  // ---- clouds, birds, butterflies, the bone kite
  const ball = new THREE.SphereGeometry(1, 12, 8), CL = [[-3.4, 9.4, -28, 1.0], [2.8, 11.6, -30, 1.25], [6.4, 7.2, -27, 0.8], [-7, 13.4, -31, 1.3], [0.4, 14.9, -32, 1.0]], PF = [[0, 0, 1], [1.0, 0.1, 0.8], [-1.0, 0.0, 0.74], [0.4, 0.5, 0.78], [-0.45, 0.4, 0.62]]; owned.push(ball);
  const cloudM = add(new THREE.InstancedMesh(ball, new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#cfe3f0', emissiveIntensity: 0.55, fog: false }), CL.length * PF.length)); cloudM.frustumCulled = false;
  const wg = new THREE.CircleGeometry(0.03, 9); wg.scale(1, 1.25, 1); wg.translate(0.028, 0, 0); const flyM = add(new THREE.InstancedMesh(wg, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 6)); flyM.frustumCulled = false; for (let i = 0; i < 6; i++) flyM.setColorAt(i, _c.set(['#ffcf4d', '#b99cf0', '#ff9a86'][i >> 1]));
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.05, 0, 0, -0.05, 0.3, 0.03, 0], 3)); const birdM = add(new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ color: '#7d7f9e', side: THREE.DoubleSide, fog: false }), 6)); birdM.frustumCulled = false;
  const kite = new THREE.Group(), kk = kit(), ks = new THREE.Shape(); ks.moveTo(0, 0.42); ks.lineTo(0.28, 0.06); ks.lineTo(0, -0.42); ks.lineTo(-0.28, 0.06); ks.closePath(); kk.add(new THREE.ExtrudeGeometry(ks, { depth: 0.02, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.012, bevelSegments: 2 }), '#ffc84a'); for (const [a, b, c] of [[1, 1, '#ff8a6a'], [-1, -1, '#ff8a6a']]) { const q = new THREE.Shape(); q.moveTo(0, 0.04); q.lineTo(a * 0.26, 0.06); q.lineTo(0, b * 0.39); q.closePath(); kk.add(new THREE.ExtrudeGeometry(q, { depth: 0.012, bevelEnabled: false }), c, { p: [0, 0, 0.03] }); } kk.add(blob(0.055, 0.045, 0.02, 10, 7), '#fffaf0', { p: [0, 0.02, 0.055] }); for (const x of [-0.055, -0.02, 0.02, 0.055]) kk.add(blob(0.018, 0.022, 0.014, 7, 5), '#fffaf0', { p: [x, 0.08 + (Math.abs(x) < 0.03 ? 0.02 : 0), 0.055] });
  kite.add(kk.mesh(vcMat({ side: THREE.DoubleSide }), { cast: false, receive: false })); add(kite); const bows = []; const bw = new THREE.OctahedronGeometry(0.06, 0); bw.scale(1.3, 0.6, 0.5); owned.push(bw); for (let i = 0; i < 4; i++) bows.push(add(new THREE.Mesh(bw, new THREE.MeshStandardMaterial({ color: ['#ff8a6a', '#7cc3ea', '#8fd39a', '#f49ab4'][i] }))));
  const line = add(new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3)), new THREE.LineBasicMaterial({ color: '#a07b66' }))), tail = add(new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9 * 3), 3)), new THREE.LineBasicMaterial({ color: '#8a6a58' }))); line.frustumCulled = tail.frustumCulled = false;

  // ---- the pups
  const pools = makeContacts(3); add(pools.mesh); const n = cast.length, eye = new THREE.Vector3();
  const pups = cast.slice(0, 3).map((c, i) => {
    const d3 = createDog3D(c.dog, { now: now(), lod: i === 0 && cast.length > 1 ? 1 : 0, idle: false, gear: true }), runs = i === 0 && d3.height < 0.46; add(d3.root); // (a big dog can't circle on so small a stage)
    return { d3, c, i, runs, head: 0, mode: 'sit', t: 1 + i * 1.7, hop: -1, a: 0, run: 0, gap: 0, x: 0, z: 0 };
  });
  const by = [...pups].sort((a, b) => a.d3.height - b.d3.height), big = by[by.length - 1];
  // seats: the runner's own corner at the front left, the biggest at the back right
  const sits = pups.filter(p => !p.runs), hx = sits.length > 1 ? 0.36 : 0;
  sits.sort((a, b) => a.d3.height - b.d3.height).forEach((p, j) => { p.sx = sits.length > 1 ? (j ? hx : -hx) : pups.length > 1 ? 0.3 : 0; p.sz = p === big ? -0.42 : -0.2; p.face = clamp(-p.sx * 0.75, -0.35, 0.35); });
  for (const p of pups) { if (p.runs) { p.sx = pups.length > 1 ? -0.3 : 0; p.sz = pups.length > 1 ? 0.62 : 0.2; p.face = 0.3; p.mode = 'run'; p.t = 5; } p.x = p.sx; p.z = p.sz; p.head = p.face; p.d3.root.position.set(p.x, lawnY(p.x, p.z), p.z); p.d3.root.rotation.y = p.head; p.d3.setExpression('happy'); p.d3.setWag(0.7); p.d3.setAction(p.runs ? 'stand' : 'sit'); }
  // where a pup looks to face you: below the lens, so its smile shows
  const toEye = (p, drop = 0.36) => { const c = camera.position, q = p.d3.root.position; return eye.set(c.x, c.y - Math.hypot(c.x - q.x, c.z - q.z) * drop, c.z); };
  const MOODS = ['sit', 'sit', 'lie', 'paw', 'beg', 'sit', 'bow'];
  function pup(p, dt, ptr) {
    const { d3 } = p, r = d3.root; p.t -= dt; let look = toEye(p), exp = 'happy', wag = 0.65;
    if (p.hop >= 0) { p.hop += dt; if (p.hop > 1.15) { p.hop = -1; d3.setAction(p.mode === 'run' ? 'stand' : 'sit'); } exp = 'excited'; wag = 1; d3.setSpeed(0); }
    else if (p.mode === 'run') { // round and round the grass in front of the others
      const cx = 0, cz = pups.length > 1 ? 0.62 : 0.3, rx = 0.52, rz = 0.3 + d3.length * 0.18, v = 0.95 + d3.height * 0.9, dir = 1; p.a += dt * v / Math.hypot(rx * Math.sin(p.a), rz * Math.cos(p.a)) * dir;
      const tx = cx + Math.cos(p.a) * rx, tz = cz + Math.sin(p.a) * rz, u = 1 - Math.exp(-dt * 5), nx = lerp(p.x, tx, u), nz = lerp(p.z, tz, u), sp = Math.hypot(nx - p.x, nz - p.z) / Math.max(dt, 1e-3);
      if (sp > 0.1) { const w = wrap(Math.atan2(nx - p.x, nz - p.z) - p.head), st = clamp(w * Math.min(1, dt * 9), -7 * dt, 7 * dt); p.head += st; d3.setTurn(dt ? st / dt : 0); } p.x = nx; p.z = nz; d3.setSpeed(Math.min(sp, 2.6)); exp = 'excited'; wag = 1; look = null;
      if (p.t < 0 && tz > cz) { p.mode = 'rest'; p.t = 4 + Math.random() * 3; p.sx = clamp(p.x, -0.36, 0.36); p.sz = p.z; d3.setSpeed(0); d3.setTurn(0); d3.setAction(Math.random() < 0.35 ? 'bow' : 'sit'); }
    } else {
      const w = wrap(p.face - p.head); p.head += clamp(w * Math.min(1, dt * 5), -4 * dt, 4 * dt); d3.setSpeed(0);
      if (p.mode === 'rest') { exp = p.t > 2 ? 'happy' : 'excited'; if (p.t < 0) { p.mode = 'run'; p.t = 5 + Math.random() * 3; p.a = Math.atan2((p.z - 0.62) / 0.35, p.x / 0.52); d3.setAction('stand'); } }
      else if (p.t < 0) { const m = MOODS[Math.floor(Math.random() * MOODS.length)]; d3.setAction(m === 'bow' && d3.height > 0.4 ? 'sit' : m); p.t = m === 'sit' ? 4 + Math.random() * 3 : 2.6 + Math.random() * 2; p.gl = Math.random() < 0.4 ? 1.8 : 0; }
      if (d3.action === 'lie') exp = 'blissful'; p.gl = Math.max(0, (p.gl || 0) - dt); const run = pups.find(q => q.runs && q !== p);
      if (p.gl > 0 && run) look = _v.copy(run.d3.root.position).setY(0.25); else if (ptr) look = _v.copy(ptr);
    }
    p.x = clamp(p.x, -0.75, 0.75); r.position.set(p.x, lawnY(p.x, p.z) + 0.002, p.z); r.rotation.y = p.head; d3.setExpression(exp); d3.setWag(wag); d3.lookAt(look); d3.update(dt, now()); pools.set(p.i, p.x, p.z, d3.length * 0.95, d3.length * 0.8);
  }

  // ---- the logo is drawn over the view by its own camera, whose z = 0 plane is the screen
  const over = new THREE.Scene(), oc = new THREE.PerspectiveCamera(24, W / H, 50, 6000), logo = makeLogo(tagline); over.add(logo.group); const oh = new THREE.HemisphereLight('#ffffff', '#f3c9a4', 1.9), od = new THREE.DirectionalLight('#fff6e4', 2.3); od.position.set(-500, 900, 900); over.add(oh, od);
  let tt = 0, fit = '', S = { t: 0, tt: 0, logoY: 200, ribbonY: 310, groundY: 780, pointer: null };
  let EYE = 0.94, DIST = 4.55; // lens height and distance; on short phones lower and further off, so the hills stay under the logo
  function frameView() {
    const key = [W, H, S.logoY, S.ribbonY, S.groundY].join(); if (key === fit) return; fit = key; const f = W / 2 / TH, tall = clamp((H - 860) / 300, 0, 1); EYE = lerp(0.56, 0.94, tall); DIST = lerp(5.15, 4.55, tall); // f: pixels per unit of slope
    camera.aspect = W / H; camera.fov = 2 * Math.atan(H / 2 / f) * 180 / PI; camera.position.set(0, EYE, DIST); camera.rotation.set(0, 0, 0);
    const horizon = S.groundY + 14 - EYE / DIST * f; camera.setViewOffset(W, H, 0, H / 2 - horizon, W, H); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    oc.aspect = W / H; oc.position.set(0, 0, H / 2 / Math.tan(oc.fov * PI / 360)); oc.updateProjectionMatrix(); oc.updateMatrixWorld(); logo.layout(H / 2 - S.logoY, H / 2 - S.ribbonY);
  }
  const screen = v => { _w.copy(v).project(camera); return { x: (_w.x + 1) / 2 * W, y: (1 - _w.y) / 2 * H }; };
  function air() {
    CL.forEach(([x, y, z, s], i) => PF.forEach(([a, b, r], j) => { const X = ((x + tt * (0.1 + i * 0.02) + 11) % 22 + 22) % 22 - 11; _o.position.set(X + a * s, y + b * s, z); _o.rotation.set(0, 0, 0); _o.scale.set(r * s, r * s * 0.7, r * s * 0.6); _o.updateMatrix(); cloudM.setMatrixAt(i * PF.length + j, _o.matrix); })); cloudM.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < NF; i++) { _o.position.copy(pt((i + 0.5) / NF)); _o.rotation.set(Math.sin(tt * 2.6 + i * 0.7) * 0.22 + 0.06, 0, Math.sin(tt * 1.9 + i) * 0.07); _o.scale.setScalar(1); _o.updateMatrix(); flags.setMatrixAt(i, _o.matrix); } flags.instanceMatrix.needsUpdate = true;
    spots.forEach(([x, z, s, ph], i) => { _o.position.set(x, lawnY(x, z) - 0.004, z); _o.rotation.set(0.12 + Math.sin(tt * 1.6 + ph) * 0.1, ph, Math.sin(tt * 1.3 + ph) * 0.12); _o.scale.setScalar(s); _o.updateMatrix(); for (const m of FM) m.setMatrixAt(i, _o.matrix); }); for (const m of FM) m.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 6; i++) { const j = i >> 1, s = i % 2 ? -1 : 1, q = tt * 0.45 + j * 2.4; _o.position.set(Math.sin(q) * 0.75 + Math.sin(q * 2.7) * 0.12, 0.7 + Math.sin(q * 1.9) * 0.2 + j * 0.1, -0.5 + Math.cos(q * 0.8) * 0.6); _o.rotation.set(-0.7, Math.cos(q) * 0.8 + (s < 0 ? PI : 0) + s * Math.sin(tt * 15 + j), 0, 'YXZ'); _o.scale.setScalar(1); _o.updateMatrix(); flyM.setMatrixAt(i, _o.matrix); } _o.rotation.order = 'XYZ'; flyM.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 6; i++) { const j = i >> 1, s = i % 2 ? -1 : 1, X = ((tt * 0.55 + j * 0.8) % 12) - 5; _o.position.set(X, 5.6 + Math.sin(tt * 0.6 + j) * 0.2 + j * 0.35, -20 - j); _o.rotation.set(0.5, s < 0 ? PI : 0, Math.sin(tt * 7 + j) * 0.5); _o.scale.setScalar(1); _o.updateMatrix(); birdM.setMatrixAt(i, _o.matrix); } birdM.instanceMatrix.needsUpdate = true;
    // the kite, its string down to a fence post, its tail of bows
    const on = H > 1000, kz = -3.4; kite.visible = line.visible = tail.visible = on; for (const b of bows) b.visible = on; // (short phones have no open sky)
    _w.set((74 + Math.sin(tt * 0.6) * 9) / W * 2 - 1, 1 - (62 + Math.sin(tt * 0.9) * 6) / H * 2, 0.5).unproject(camera).sub(camera.position); _w.multiplyScalar((kz - camera.position.z) / _w.z).add(camera.position); const kx = _w.x, ky = _w.y; kite.position.set(kx, ky, kz); kite.scale.setScalar(0.66); kite.rotation.set(-0.15, Math.sin(tt * 0.7) * 0.4, 0.25 + Math.sin(tt * 0.9) * 0.16);
    const L = line.geometry.attributes.position; for (let i = 0; i < 24; i++) { const u = i / 23; L.setXYZ(i, lerp(kx, -0.48, u) - Math.sin(u * PI) * 0.1, lerp(ky, 0.36, u) - Math.sin(u * PI) * 0.12, lerp(kz, -1.75, u)); } L.needsUpdate = true;
    const Q = tail.geometry.attributes.position; for (let i = 0; i < 9; i++) { const x = kx - 0.07 - i * 0.035 + Math.sin(tt * 4 + i * 0.8) * 0.02 * i * 0.6, y = ky - 0.25 - i * 0.062; Q.setXYZ(i, x, y, kz); if (i % 2 && bows[i >> 1]) { bows[i >> 1].position.set(x, y, kz); bows[i >> 1].rotation.z = Math.sin(tt * 4 + i) * 0.4; bows[i >> 1].scale.setScalar(0.62); } } Q.needsUpdate = true;
  }
  const ptrV = new THREE.Vector3();
  const s = {
    scene, camera, pups, logo,
    sync(o) { Object.assign(S, o); frameView(); },
    update(dt) {
      tt = S.tt; frameView(); let ptr = null;
      if (S.pointer && S.pointer.y > S.ribbonY) { ptrV.set((S.pointer.x / W) * 2 - 1, -(S.pointer.y / H) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(2.6).add(camera.position); ptrV.y = Math.min(ptrV.y, 0.55); ptr = ptrV; }
      for (const p of pups) pup(p, dt, ptr); air(); logo.update(S.t, S.tt);
    },
    render(r) {
      const tone = r.toneMapping, expo = r.toneMappingExposure, auto = r.info.autoReset; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1; r.info.autoReset = false; r.info.reset();
      try { r.render(scene, camera); r.autoClear = false; r.clearDepth(); r.render(over, oc); } finally { r.autoClear = true; r.toneMapping = tone; r.toneMappingExposure = expo; r.info.autoReset = auto; }
    },
    hit(p) { let best = -1, bz = 1e9; for (const q of pups) { const h = gfx.pick(p, q.d3.hitMeshes); if (h.length && h[0].distance < bz) { bz = h[0].distance; best = q.i; } } if (best >= 0) return best; for (const q of pups) { for (const c of [s.mid(q.i), s.head(q.i)]) if (Math.hypot(p.x - c.x, p.y - c.y) < 54) return q.i; } return -1; }, // (little ones get a generous tap area)
    hop(i) { const p = pups[i]; if (!p || p.hop >= 0) return false; p.hop = 0; p.d3.setSpeed(0); p.d3.setAction('jump', { loop: false }); p.d3.bark(); return true; },
    foot(i) { const p = pups[i].d3.root.position; return screen(_v.set(p.x, p.y, p.z + pups[i].d3.length * 0.2)); }, mid(i) { return screen(_v.copy(pups[i].d3.root.position).add(_w.set(0, pups[i].d3.height * 0.7, 0))); }, head(i) { return screen(pups[i].d3.anchor('head', _v)); },
    dispose() {
      if (gfx.view === s) gfx.use(null); for (const p of pups) { p.d3.root.removeFromParent(); p.d3.dispose(); } pups.length = 0; pools.dispose(); logo.dispose(); for (const m of [flags, ...FM, tuft, cloudM, flyM, birdM]) m.dispose(); disposeTree(scene); scene.background = null; for (const o of owned) o.dispose(); for (const l of [hemi, sun, rim, oh, od]) l.dispose(); scene.clear(); over.clear();
    },
  };
  frameView(); return s;
}
