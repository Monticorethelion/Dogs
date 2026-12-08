// Clover Dash (agility) in 3D: an outdoor show ring with a grandstand, the numbered course (jumps, tunnels, weave
// poles, seesaw, fork decoys), the player's dog3d running it, and a smooth 3/4 follow camera. agility.js keeps ALL the
// gameplay (timing, cues, forks, faults, score) in its 2D course units (px along the course); this module maps that
// progress into the 3D world every frame and draws nothing in 2D. Overlays (number chips, sparkles, prompts) are placed
// by agility.js from the projections below.
//
//   const v = createAgility3D({ dog, S, obs, C, place })   // builds the ring, calls gfx.use()
//      S: agility state (phase, dogX, pause, jump, laneOff, t, v, boost, excite, combo)   obs: obstacles (2D units)
//      C: course constants { START_X, FIRST, SPACING, TUN_W, WEAVE_N, WEAVE_GAP, SEE_L, LANE_OFF, FORK_AHEAD, finishX,
//         decoyDX(fork) }      place(): agility.js dogPlacement() (dy, depth, rot, hidden, pose)
//   v.toScreen(px, hpx, zpx)  course point (px along, px above ground, px lane offset) -> logical {x, y, behind}
//   v.flagPx(o, decoy)        top of an obstacle's number pole (decoy: the fork decoy's pole) -> {x, y, behind}
//   v.dogPx(name)             projected dog anchor ('head', 'back', ...)   v.dogZpx() lane offset (px) the dog runs on
//   v.dispose()               frees everything (does not call gfx.use(null))
// Scale: the course is built in dog units (jump bars ~0.8 shoulder heights, ...) so every dog gets the same framing;
// the stands, trees and crowd are in (softened) real metres so a puppy runs a toy-sized course in a full-size ring.
import { gfx, THREE } from '../gfx/gfx.js';
import { W, H } from '../config.js';
import { game } from '../game.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { ONE_SHOTS } from '../dog3d/anim.js';
import { kit, vcMat, roundedBox, blob, lathe, cyl, canvasTex, disposeTree } from '../room3d/kit.js';
import { buildAgilityRing } from './agility-ring.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const FOV = 34;
const CAM_YAW = 0.98;   // camera bearing from the side (0 = side-on, PI/2 = straight behind): a 3/4 view from behind
const CAM_PITCH = 0.36; // looking down
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();

// striped hurdle bar (across the lane, along z), unit length 1
function barGeo(r) {
  const k = kit();
  const n = 5;
  for (let i = 0; i < n; i++) k.add(cyl(r, r, 1 / n, 10, true).rotateX(Math.PI / 2), i % 2 ? '#fff6ea' : '#ef8a6a', { p: [0, 0, -0.5 + (i + 0.5) / n] });
  k.add(blob(r, r, r * 0.5, 10, 6), '#ef8a6a', { p: [0, 0, -0.5] });
  k.add(blob(r, r, r * 0.5, 10, 6), '#ef8a6a', { p: [0, 0, 0.5] });
  return k.geometry();
}

// fabric tunnel tube along +x from 0 to len, radius r (bottom flattened onto the ground); ribs and colour bands
function tubeGeo(len, r) {
  const NR = 22, NS = 20, cy = r * 0.9;
  const cols = ['#6f8fc9', '#f2c14e', '#ef8a6a'].map(c => new THREE.Color(c));
  const P = [], C = [], I = [], base = [];
  for (let i = 0; i <= NR; i++) {
    const u = i / NR, rib = 1 + 0.035 * Math.cos(u * NR * Math.PI);
    const col = cols[Math.floor(u * 9 - 1e-6 < 0 ? 0 : Math.min(8, Math.floor(u * 9))) % 3];
    for (let j = 0; j <= NS; j++) {
      const a = j / NS * TAU;
      const y = Math.max(0.004, cy + Math.cos(a) * r * rib), z = Math.sin(a) * r * rib;
      P.push(u * len, y, z); base.push(u, a, rib);
      const sh = 0.94 + 0.06 * Math.cos(u * NR * Math.PI);
      C.push(col.r * sh, col.g * sh, col.b * sh);
    }
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) {
    const a = i * (NS + 1) + j, b = a + NS + 1;
    I.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setIndex(I); g.computeVertexNormals();
  g.userData = { base: new Float32Array(base), len, r, cy };
  return g;
}
// push a bulge ring along the tube (b 0..1, or < 0 for none)
function bulgeTube(g, b) {
  const { base, len, r, cy } = g.userData, p = g.attributes.position.array;
  for (let k = 0, n = base.length / 3; k < n; k++) {
    const u = base[k * 3], a = base[k * 3 + 1], rib = base[k * 3 + 2];
    const bl = b < 0 ? 0 : 0.16 * Math.exp(-Math.pow((u - b) / 0.09, 2));
    const rr = r * rib * (1 + bl);
    p[k * 3] = u * len; p[k * 3 + 1] = Math.max(0.004, cy + Math.cos(a) * rr); p[k * 3 + 2] = Math.sin(a) * rr;
  }
  g.attributes.position.needsUpdate = true;
  g.computeVertexNormals();
}

// a curved chalk ribbon on the grass (fork lines): points along a cubic from (x0, z0) to (x1, z1), width w
function ribbonGeo(x0, z0, x1, z1, w) {
  const N = 28, P = [], U = [], I = [];
  let acc = 0, prev = null;
  for (let i = 0; i <= N; i++) {
    const t = i / N, e = t * t * (3 - 2 * t);
    const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * e;
    const dz = (z1 - z0) * 6 * t * (1 - t) / N, dx = (x1 - x0) / N, l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l * w / 2, nz = dx / l * w / 2;
    if (prev) acc += Math.hypot(x - prev[0], z - prev[1]);
    prev = [x, z];
    P.push(x + nx, 0.006, z + nz, x - nx, 0.006, z - nz);
    U.push(acc, 0, acc, 1);
  }
  for (let i = 0; i < N; i++) { const a = i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I); g.computeVertexNormals();
  return g;
}

export function createAgility3D({ dog, S, obs, C, place }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, gfx.aspect || W / H, 0.05, 400);
  const d3 = createDog3D(dog, { idle: false, now: game.now() });
  d3.setAction('stand'); d3.setExpression('excited'); d3.setWag(0.8);
  d3.root.rotation.order = 'ZYX';
  scene.add(d3.root);
  d3.update(0, game.now());
  const anim = d3._anim ? d3._anim() : null;

  // ---- scales: the course is built in dog units
  const h = d3.height || 0.4, Ld = d3.length || h * 1.5;
  const lg = anim && anim.ctx ? anim.ctx.lg : h * 0.6;
  // m per course px along the run: the base speed should read as an easy gallop (Froude ~1.45) but the course must
  // stay in proportion to the dog (a jump arc of ~1.4..2.6 dog lengths)
  const vWant = 1.45 * Math.sqrt(9.8 * lg);
  const xM = clamp(vWant / Math.max(60, S.v), Ld / 140, Ld / 72);
  const zK = 1.3 * h / 27;            // m per px of lane offset (far line ~ -1.15 h, near line ~ +1.45 h)
  const yM = h / 58;                  // m per px of height (sparkles, dust)
  const E = clamp(Math.sqrt(h / 0.58), 0.5, 1.05); // ring / crowd scale (softened real metres)
  const X = (px) => (px - C.START_X) * xM;
  const laneZ = (line) => (C.LANE_OFF[line] ?? 0) * zK;
  const BAR_Y = 0.8 * h, POST_H = 1.3 * h, HW = 0.85 * h; // jump bar height, upright height, half width
  const TUN_R = 0.74 * h, TUN0 = 14;  // tunnel radius, the tube starts 14 px after the obstacle x
  const WEAVE_AMP = 0.3 * h;
  const PIV = 0.5 * h, PLANK = C.SEE_L * xM, SEE_MAX = Math.asin(clamp(PIV / (PLANK / 2), 0.05, 0.9)), SEE_2D = Math.atan2(40, 130);
  const endPx = C.finishX + 500;
  const dims = { h, Ld, xM, zK, E, len: X(endPx) + 10 };

  // ---- the ring: ground, stands, crowd, trees, backdrop, lights
  const ring = buildAgilityRing(scene, { E, x0: X(-500), x1: X(endPx + 400), courseW: 7 * h, h });

  // ---- course props (one merged static mesh + live parts)
  const ck = kit();
  const flagPts = [];                  // [obstacle, decoy?, Vector3 pole top]
  const bars = [];                     // { o, decoy, x, z }
  const tunnels = [];                  // { o, decoy, x, z, mesh, inner, geo, last }
  let seesaw = null;
  const WOOD = '#d9a066', POST = '#fff6ea';
  function hurdleAt(x, z, wing) {
    for (const s of [-1, 1]) {
      const pz = z + s * HW;
      ck.add(cyl(0.05 * h, 0.06 * h, POST_H, 10), POST, { p: [x, POST_H / 2, pz] });
      for (let k = 0; k < 4; k++) ck.add(cyl(0.056 * h, 0.056 * h, 0.12 * h, 10, true), '#ef8a6a', { p: [x, 0.18 * h + k * 0.3 * h, pz] });
      ck.add(blob(0.075 * h, 0.06 * h, 0.075 * h, 10, 6), '#f2c14e', { p: [x, POST_H + 0.03 * h, pz] });
      ck.add(roundedBox(0.36 * h, 0.05 * h, 0.2 * h, 0.02 * h, 6, 4), POST, { p: [x, 0.025 * h, pz] });
      // little bar cups
      ck.add(roundedBox(0.09 * h, 0.04 * h, 0.06 * h, 0.015 * h, 6, 4), '#5a3d31', { p: [x - 0.03 * h, BAR_Y - 0.06 * h, pz - s * 0.04 * h] });
      if (wing) { // a rounded wing panel with a clover cut-out look (two colour boards)
        const wz = pz + s * 0.28 * h;
        ck.add(roundedBox(0.06 * h, 0.95 * h, 0.42 * h, 0.05 * h, 8, 6), '#9ed08a', { p: [x, 0.5 * h, wz] });
        ck.add(blob(0.1 * h, 0.1 * h, 0.03 * h, 10, 6).rotateY(Math.PI / 2), '#fff6ea', { p: [x - 0.035 * h, 0.62 * h, wz] });
        ck.add(cyl(0.035 * h, 0.035 * h, 1.05 * h, 8), POST, { p: [x, 0.52 * h, wz + s * 0.22 * h] });
      }
    }
  }
  function tunnelAt(o, x, z, decoy) {
    const len = (C.TUN_W - TUN0) * xM, x0 = x + TUN0 * xM;
    const geo = tubeGeo(len, TUN_R);
    const mesh = new THREE.Mesh(geo, tunMat); mesh.position.set(x0, 0, z); mesh.castShadow = true; mesh.receiveShadow = true;
    const inner = new THREE.Mesh(geo, tunIn); inner.position.copy(mesh.position);
    scene.add(mesh, inner);
    // entry rim + exit ring, sandbags
    for (const [rx, c] of [[x0, '#4f6db0'], [x0 + len, '#4f6db0']]) {
      ck.add(new THREE.TorusGeometry(TUN_R * 1.02, 0.07 * h, 8, 22).rotateY(Math.PI / 2), c, { p: [rx, TUN_R * 0.9, z] });
    }
    for (const u of [0.3, 0.72]) for (const s of [-1, 1]) ck.add(blob(0.16 * h, 0.1 * h, 0.22 * h, 9, 6), '#c9a27a', { p: [x0 + u * len, 0.08 * h, z + s * TUN_R * 0.98], vary: 0.05 });
    tunnels.push({ o, decoy, x0, len, z, mesh, inner, geo, last: -2 });
  }
  const tunMat = vcMat({ roughness: 0.75, side: THREE.FrontSide });
  const tunIn = new THREE.MeshStandardMaterial({ color: '#2b3150', roughness: 1, side: THREE.BackSide });
  for (const o of obs) {
    const z = o.fork ? laneZ(o.fork.line) : 0, x = X(o.x);
    if (o.type === 'hurdle') { hurdleAt(x, z, true); bars.push({ o, decoy: false, x, z }); }
    else if (o.type === 'tunnel') tunnelAt(o, x, z, false);
    else if (o.type === 'weave') {
      const n = C.WEAVE_N, gap = C.WEAVE_GAP * xM;
      ck.add(roundedBox((n - 1) * gap + 0.4 * h, 0.05 * h, 0.16 * h, 0.02 * h, 6, 4), WOOD, { p: [x + (n - 1) * gap / 2, 0.025 * h, z] });
      for (let i = 0; i < n; i++) {
        const px = x + i * gap, PH = 1.55 * h;
        ck.add(cyl(0.035 * h, 0.04 * h, PH, 8), i % 2 ? '#fff6ea' : '#b49ad8', { p: [px, PH / 2, z] });
        for (const yy of [0.45, 0.95]) ck.add(cyl(0.042 * h, 0.042 * h, 0.16 * h, 8, true), i % 2 ? '#b49ad8' : '#fff6ea', { p: [px, yy * h, z] });
        ck.add(blob(0.05 * h, 0.04 * h, 0.05 * h, 8, 5), '#f2c14e', { p: [px, PH, z] });
      }
    } else if (o.type === 'seesaw') {
      const pxp = x + PLANK / 2;
      ck.add(lathe([[0.0, PIV], [0.06 * h, PIV - 0.02 * h], [0.28 * h, 0]], 4).rotateY(Math.PI / 4).scale(1, 1, 1.6), '#d9785a', { p: [pxp, 0, z] });
      ck.add(cyl(0.05 * h, 0.05 * h, 0.7 * h, 10).rotateX(Math.PI / 2), '#5a3d31', { p: [pxp, PIV, z] });
      const pk = kit(), T = 0.06 * h, Wd = 0.5 * h;
      pk.add(roundedBox(PLANK, T, Wd, T * 0.45, 8, 4), '#f2c14e', {});
      for (const s of [-1, 1]) pk.add(roundedBox(PLANK * 0.16, T * 1.08, Wd * 1.02, T * 0.45, 8, 4), '#ef8a6a', { p: [s * PLANK * 0.42, 0, 0] });
      for (let k = -5; k <= 5; k++) pk.add(roundedBox(0.03 * h, T * 0.5, Wd * 0.9, 0.01 * h, 4, 3), '#c98b55', { p: [k * PLANK * 0.07, T * 0.5, 0] });
      const plank = pk.mesh(vcMat({ roughness: 0.7 }), { cast: true, receive: true });
      plank.position.set(pxp, PIV + T / 2, z);
      scene.add(plank);
      seesaw = { o, plank, px: pxp, z, T };
    }
    // number pole on the far side of the line
    const fx = X(o.x - 46), fz = z - 1.25 * h;
    ck.add(cyl(0.02 * h, 0.025 * h, 1.15 * h, 6), '#8a6249', { p: [fx, 0.575 * h, fz] });
    flagPts.push([o, false, new THREE.Vector3(fx, 1.2 * h, fz)]);
    if (o.fork) {
      const dx = X(o.x + C.decoyDX(o.fork)), dz = laneZ(o.fork.line === 'far' ? 'near' : 'far');
      if (o.fork.decoy === 'tunnel') tunnelAt(o, dx, dz, true);
      else { hurdleAt(dx, dz, false); bars.push({ o, decoy: true, x: dx, z: dz }); }
      const qx = X(o.x + C.decoyDX(o.fork) - 46), qz = dz - 1.25 * h;
      ck.add(cyl(0.02 * h, 0.025 * h, 1.15 * h, 6), '#8a6249', { p: [qx, 0.575 * h, qz] });
      flagPts.push([o, true, new THREE.Vector3(qx, 1.2 * h, qz)]);
    }
  }
  // start / finish arches across the lanes
  const gateZ0 = -2.1 * h, gateZ1 = 2.4 * h, GH = 2.3 * h;
  for (const [px, col] of [[C.START_X, '#8fcbe8'], [C.finishX, '#f2c14e']]) {
    const x = X(px);
    for (const gz of [gateZ0, gateZ1]) {
      ck.add(cyl(0.07 * h, 0.08 * h, GH, 10), POST, { p: [x, GH / 2, gz] });
      ck.add(blob(0.12 * h, 0.1 * h, 0.12 * h, 10, 6), col, { p: [x, GH + 0.05 * h, gz] });
      ck.add(roundedBox(0.4 * h, 0.08 * h, 0.4 * h, 0.03 * h, 6, 4), POST, { p: [x, 0.04 * h, gz] });
    }
    ck.add(roundedBox(0.09 * h, 0.5 * h, gateZ1 - gateZ0 - 0.1 * h, 0.04 * h, 6, 4), col, { p: [x, GH - 0.25 * h, (gateZ0 + gateZ1) / 2] });
    // little pennants along the gate's foot line
    for (let k = 0; k < 7; k++) ck.add(blob(0.03 * h, 0.015 * h, 0.15 * h, 6, 4), '#fff6ea', { p: [x, 0.005, gateZ0 + 0.4 * h + k * (gateZ1 - gateZ0 - 0.8 * h) / 6] });
  }
  // marker cones along both sides of the course
  for (let px = C.START_X; px <= C.finishX; px += 165) {
    for (const z of [gateZ0 - 0.25 * h, gateZ1 + 0.25 * h]) {
      ck.add(lathe([[0.0, 0.34 * h], [0.03 * h, 0.33 * h], [0.11 * h, 0.02 * h], [0.15 * h, 0]], 10), '#ff9459', { p: [X(px), 0, z] });
      ck.add(cyl(0.08 * h, 0.095 * h, 0.06 * h, 10, true), '#fff6ea', { p: [X(px), 0.15 * h, z] });
    }
  }
  const course = ck.mesh(vcMat({ roughness: 0.7 }), { cast: true, receive: true });
  scene.add(course);

  // gate banners (START / FINISH lettering on a canvas texture: one mesh, two quads)
  const banTex = canvasTex(256, 128, (c, w, hh) => {
    for (const [i, label, col] of [[0, 'START', '#8fcbe8'], [1, 'FINISH', '#f2c14e']]) {
      const y = i * hh / 2;
      c.fillStyle = col; c.fillRect(0, y, w, hh / 2);
      c.fillStyle = '#fff6ea'; c.fillRect(6, y + 6, w - 12, hh / 2 - 12);
      c.fillStyle = '#5a3d31'; c.font = '800 40px "Baloo 2", "Nunito", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(label, w / 2, y + hh / 4 + 2);
    }
  });
  {
    const bw = gateZ1 - gateZ0 - 0.3 * h, bh = 0.42 * h;
    const setV = (g, v0, v1) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) > 0.5 ? v1 : v0); };
    // a printed face on both sides of each gate board (the finish is seen from the front at the end)
    const parts = [];
    for (const [px, v0, v1] of [[C.START_X, 0.5, 1], [C.finishX, 0, 0.5]]) for (const sd of [-1, 1]) {
      const g = new THREE.PlaneGeometry(bw, bh); setV(g, v0, v1);
      g.rotateY(sd * Math.PI / 2); g.translate(X(px) + sd * 0.06 * h, GH - 0.25 * h, (gateZ0 + gateZ1) / 2);
      parts.push(g);
    }
    const merged = new THREE.BufferGeometry();
    const n = parts.reduce((a, g) => a + g.index.count, 0);
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2);
    let o = 0;
    for (const g of parts) { const ng = g.toNonIndexed(); P.set(ng.attributes.position.array, o * 3); N.set(ng.attributes.normal.array, o * 3); U.set(ng.attributes.uv.array, o * 2); o += ng.attributes.position.count; ng.dispose(); g.dispose(); }
    merged.setAttribute('position', new THREE.BufferAttribute(P, 3)); merged.setAttribute('normal', new THREE.BufferAttribute(N, 3)); merged.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    const ban = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ map: banTex, roughness: 0.9, }));
    scene.add(ban);
  }

  // hurdle bars: one instanced mesh (each can be knocked down)
  const barMesh = new THREE.InstancedMesh(barGeo(0.045 * h), vcMat({ roughness: 0.55 }), Math.max(1, bars.length));
  barMesh.castShadow = true; barMesh.receiveShadow = true; barMesh.frustumCulled = false;
  barMesh.count = bars.length;
  scene.add(barMesh);
  const BAR_L = 2 * HW + 0.12 * h;
  function placeBars() {
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i], k = b.decoy ? 0 : b.o.knock;
      const e = sm(k);
      // the bar pops out of its cups, one end drops first, then it lies on the grass just past the wings
      _e.set(e * 0.55 * Math.sin(i * 1.7 + 1) + e * 0.25, e * 0.3, 0);
      _q.setFromEuler(_e);
      _v.set(b.x + e * 0.35 * h, BAR_Y + (0.06 * h - BAR_Y) * e - Math.sin(e * Math.PI) * 0.05 * h, b.z + e * 0.1 * h);
      _m.compose(_v, _q, _s.set(1, 1, BAR_L));
      barMesh.setMatrixAt(i, _m);
    }
    barMesh.instanceMatrix.needsUpdate = true;
  }
  placeBars();

  // fork chalk lines: a dashed ribbon from the run line to each side's obstacle
  const chalkTex = canvasTex(64, 16, (c, w, hh) => { c.clearRect(0, 0, w, hh); c.fillStyle = '#fff'; c.beginPath(); c.roundRect ? c.roundRect(4, 2, 30, hh - 4, 6) : c.fillRect(4, 2, 30, hh - 4); c.fill(); }, { repeat: true });
  chalkTex.repeat.set(1 / (0.5 * h), 1);
  const chalkOn = new THREE.MeshBasicMaterial({ map: chalkTex, transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const chalkOff = chalkOn.clone(); chalkOff.opacity = 0.38;
  const chalk = [];
  for (const o of obs) if (o.fork) {
    for (const side of ['far', 'near']) {
      const real = side === o.fork.line;
      const tx = real ? o.x : o.x + C.decoyDX(o.fork) - (o.fork.decoy === 'tunnel' ? 0 : 0);
      const g = ribbonGeo(X(tx - C.FORK_AHEAD + 60), 0, X(tx - 60), laneZ(side), 0.09 * h);
      const m = new THREE.Mesh(g, chalkOff); m.renderOrder = 2; scene.add(m);
      chalk.push({ o, side, m });
    }
  }

  // contact shadow
  const blobT = canvasTex(64, 64, (c, w, hh) => {
    const g = c.createRadialGradient(w / 2, hh / 2, 0, w / 2, hh / 2, w / 2);
    g.addColorStop(0, 'rgba(36,50,28,0.6)'); g.addColorStop(0.55, 'rgba(36,50,28,0.3)'); g.addColorStop(1, 'rgba(36,50,28,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, hh);
  });
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  contact.renderOrder = 1; scene.add(contact);

  // ---- dog measures (rest pose): the root sits under the body; centre the whole dog (rump..nose) on the course x
  const nose = d3.restAnchor('nose', new THREE.Vector3()), rump = d3.restAnchor('rump', new THREE.Vector3());
  const midZ = (nose.z + rump.z) / 2;

  // ---- live state
  const L = {
    dispX: S.dogX, y: 0, z: 0, yaw: Math.PI / 2, aside: 0, tilt: 0, jumpRef: null, jumpH: 0, act: 'stand',
    cam: { x: 0, y: 0, z: 0, init: false }, vS: 0, prevX: 0, prevZ: 0, disposed: false, look: new THREE.Vector3(),
  };

  function seesawTilt(o) { return -o.ang / SEE_2D * SEE_MAX; }

  function updateProps(dt) {
    placeBars();
    for (const t of tunnels) {
      const o = t.o, wrong = o.fork && o.fork.wrong;
      let b = -1;
      if (!t.decoy) b = o.bulge;
      else if (wrong) { const rel = S.dogX - (o.x + C.decoyDX(o.fork)); b = rel > 0 && rel < C.TUN_W ? rel / C.TUN_W : -1; }
      if (b >= 0) b = clamp((b * C.TUN_W - TUN0) / (C.TUN_W - TUN0), 0, 1);
      if (b !== t.last && !(b < 0 && t.last < 0)) { bulgeTube(t.geo, b); t.last = b; }
    }
    if (seesaw) seesaw.plank.rotation.z = seesawTilt(seesaw.o);
    // chalk: the chosen side glows, the other fades out once the line is locked
    for (const c of chalk) {
      const f = c.o.fork, pick = f.taken || f.pick, chosen = pick === c.side;
      c.m.visible = !(f.taken && !chosen) && !c.o.done;
      c.m.material = chosen ? chalkOn : chalkOff;
    }
    chalkTex.offset.x -= dt * 1.2;
  }

  function updateDog(dt) {
    const P = place();
    const run = S.phase === 'run', fin = S.phase === 'finish';
    // course x: follow the game exactly going forward; a step back (tunnel refusal) is walked backwards
    let back = false;
    if (S.dogX >= L.dispX) L.dispX = S.dogX;
    else { L.dispX = Math.max(S.dogX, L.dispX - Math.max(0.4, (L.dispX - S.dogX) * 4) * 60 * dt); back = true; }
    const x = X(L.dispX);
    // lane / weave / stepping aside an obstacle it faulted on
    let wz = 0, aside = 0;
    for (const o of obs) {
      const rel = L.dispX - o.x;
      if (o.type === 'weave' && rel > -25 && rel < (C.WEAVE_N - 1) * C.WEAVE_GAP + 25) {
        if (o.faulted && S.pause <= 0 && rel > 200) aside = 1; else wz = P.depth * WEAVE_AMP;
      }
      if (o.type === 'seesaw' && o.faulted && rel > -40 && rel < C.SEE_L + 30) aside = 1;
    }
    L.aside += (aside - L.aside) * Math.min(1, dt * 3.5);
    const z = S.laneOff * zK + wz + L.aside * 0.75 * h;
    // height: jump arc / seesaw plank
    let y = 0, tilt = 0;
    if (S.jump) {
      if (S.jump !== L.jumpRef) {
        L.jumpRef = S.jump; const clear = S.jump.h >= 30;
        L.jumpH = clear ? 0.22 * h : 0.08 * h;
        // the jump pose's airborne part (take-off .. landing) spans the arc; skip most of its crouch (the dog is at full run)
        const v = Math.max(60, S.v * (1 + S.boost));
        const Ta = 0.76 * (S.jump.x1 - S.jump.x0) / v, J = ONE_SHOTS.jump;
        d3.setAction('jump', { loop: false, speed: clamp((0.46 * J) / Math.max(0.2, Ta), 0.6, 2.4) });
        if (anim) anim.t = 0.2 * J;
        L.act = 'jump';
      }
      // (the flight itself is the middle of the 2D arc: a springy leap, not a float)
      const u = clamp(((L.dispX - S.jump.x0) / (S.jump.x1 - S.jump.x0) - 0.12) / 0.76, 0, 1);
      y = Math.sin(u * Math.PI) * L.jumpH;
    }
    if (seesaw && !seesaw.o.faulted) {
      const rel = L.dispX - seesaw.o.x;
      if (rel > -6 && rel < C.SEE_L + 4) {
        const tz = seesawTilt(seesaw.o); tilt = tz;
        y = Math.max(y, PIV + seesaw.T + (x - seesaw.px) * Math.tan(tz));
      }
    }
    L.tilt += (tilt - L.tilt) * Math.min(1, dt * 10);
    // speed + heading from the real motion
    const vx = dt > 0 ? (x - L.prevX) / dt : 0, vz = dt > 0 ? (z - L.prevZ) / dt : 0;
    L.prevX = x; L.prevZ = z;
    const sp = Math.hypot(vx, vz) * (back ? -1 : 1);
    L.vS += (sp - L.vS) * Math.min(1, dt * 14);
    const want = Math.hypot(vx, vz) > 0.05 * h && !back ? Math.atan2(vx, vz) : Math.PI / 2;
    const dy = wrapA(want - L.yaw), k = Math.min(1, dt * 12);
    L.yaw += dy * k;
    d3.setTurn(dt > 0 ? dy * k / dt * 0.5 : 0);
    d3.setSpeed(L.vS);
    // action: run (stand + gait), the jump one-shot, a sit at the end
    if (L.act === 'jump' && d3.actionDone) L.act = 'stand';
    let act = L.act === 'jump' ? 'jump' : 'stand';
    if (fin && S.t > 0.8) act = 'sit';
    if (act !== L.act && act !== 'jump') { d3.setAction(act); L.act = act; }
    d3.setExpression(S.pause > 0 ? 'curious' : fin ? 'blissful' : run ? 'excited' : 'happy');
    d3.setPanting(run || fin ? 0.8 : 0.3);
    d3.setWag(S.pause > 0 ? 0.3 : 0.9);
    d3.setPosture(S.phase === 'count' ? { crouch: 0.25 * sm(S.t / 2), fwd: 0.4 } : null);
    // place the root so the body's middle sits on the course x
    L.y = y; L.z = z;
    d3.root.rotation.set(0, L.yaw, L.tilt);
    _v.set(0, 0, midZ).applyEuler(d3.root.rotation);
    d3.root.position.set(x - _v.x, y, z - _v.z);
    // look ahead along the course (at the starting line: the camera, i.e. you)
    if (S.phase === 'count' || (fin && S.t > 0.9)) d3.lookAt(camera.position);
    else d3.lookAt(L.look.set(x + 2.5 * Ld, 0.4 * h, z * 0.5));
    // contact shadow: shrinks and fades as the dog leaves the ground; gone inside a tunnel
    const inside = !!P.hidden;
    // deep inside a tube the dog is out of sight (the bulge in the fabric shows where it is)
    let deep = false;
    for (const t of tunnels) { const dx = x - t.x0; if (Math.abs(z - t.z) < TUN_R && dx > 0.55 * Ld && dx < t.len - 0.55 * Ld) deep = true; }
    d3.root.visible = !deep;
    const gyy = seesaw && tilt ? y : 0;
    const air = clamp((y - gyy) / (0.6 * h), 0, 1);
    contact.visible = !inside;
    contact.position.set(x, gyy + 0.006, z);
    contact.rotation.y = L.yaw;
    contact.scale.set(0.75 * h * (1 - 0.4 * air), 1, Ld * 1.05 * (1 - 0.4 * air));
    contact.material.opacity = 0.9 * (1 - 0.7 * air);
    d3.update(dt, game.now());
  }

  // ---- camera: a steady 3/4 follow from behind the near side, leading the dog so upcoming obstacles show
  const DIST = 13.5 * h + 2.6 * Ld;
  function updateCam(dt) {
    const c = L.cam, x = X(L.dispX);
    // the finish: swing round in front of the dog as it pulls up and sits (a little bow to the camera)
    const swing = S.phase === 'finish' ? sm((S.t - 0.15) / 1.3) : 0;
    const lead = (0.85 * Ld + 0.7 * h) * (1 - swing);
    const tx = x + lead, tz = (L.z * 0.45 - 0.25 * h) * (1 - swing) + L.z * swing, ty = 0.55 * h + Math.max(0, L.y - 0.3 * h) * 0.35;
    if (!c.init) { c.x = tx; c.y = ty; c.z = tz; c.init = true; }
    const k = 1 - Math.exp(-dt * 3.2), kz = 1 - Math.exp(-dt * 1.6);
    c.x += (tx - c.x) * k; c.y += (ty - c.y) * k; c.z += (tz - c.z) * kz;
    const yaw = CAM_YAW + swing * (-0.8 - CAM_YAW), pit = CAM_PITCH - swing * 0.1, D = DIST * (1 - swing * 0.22);
    camera.position.set(c.x - Math.sin(yaw) * Math.cos(pit) * D, c.y + Math.sin(pit) * D, c.z + Math.cos(yaw) * Math.cos(pit) * D);
    camera.lookAt(c.x, c.y, c.z);
    camera.updateMatrixWorld();
    ring.follow(camera.position, _v2.set(x, 0, L.z), Math.max(2.2 * Ld, 1.6 * h));
  }

  function update(dt) {
    if (L.disposed) return;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    updateProps(dt);
    updateDog(dt);
    updateCam(dt);
    ring.update(dt, S.excite + (S.combo >= 3 ? 0.3 : 0), game.time);
  }

  gfx.use({ scene, camera, update });
  // place everything once so the first frame (and projections before it) is right
  L.prevX = X(S.dogX); update(0);

  const out = { x: 0, y: 0, behind: false };
  function project(v) {
    _v.copy(v).project(camera);
    return { x: (_v.x + 1) / 2 * W, y: (1 - _v.y) / 2 * H, behind: _v.z > 1 };
  }
  const v3 = {
    scene, camera, d3, dims,
    toScreen(px, hpx = 0, zpx = null) { return project(_v2.set(X(px), hpx * yM, zpx == null ? L.z : zpx * zK)); },
    flagPx(o, decoy) { const f = flagPts.find(q => q[0] === o && q[1] === !!decoy); return f ? project(f[2]) : { x: -999, y: -999, behind: true }; },
    dogPx(name = 'head') { return project(d3.anchor(name, _v2)); },
    dogZpx() { return L.z / zK; },
    stats() { return { ...gfx.stats, xM, h, Ld, lg, vWant, dogTris: d3.info && d3.info.tris }; },
    dispose() {
      if (L.disposed) return;
      L.disposed = true;
      d3.dispose(); scene.remove(d3.root);
      ring.dispose();
      for (const t of tunnels) t.geo.dispose();
      disposeTree(scene);
      chalkTex.dispose(); blobT.dispose(); banTex.dispose(); chalkOff.dispose();
    },
  };
  void out;
  return v3;
}
