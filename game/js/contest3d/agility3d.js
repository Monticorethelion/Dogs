// Clover Dash (agility) in 3D: an outdoor show ring with a grandstand, the numbered course (jumps, tunnels, weave
// poles, seesaw, fork decoys), the player's dog3d running it, and a smooth 3/4 follow camera. agility.js keeps ALL the
// gameplay (timing, cues, forks, faults, score) in its 2D course units (px along the course); this module maps that
// progress into the 3D world every frame and draws nothing in 2D. The camera tracks from the near side, a little behind
// (a 3/4 side view: the dog runs across the screen with the next obstacles ahead of it and the crowd behind). Overlays (number chips, sparkles, prompts) are placed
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
import { chunkKit } from './agility-kit.js';
import { buildAgilityRing } from './agility-ring.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const FOV = 36;
const JUMP_H = 0.42;     // root lift over a bar (h), on top of the jump pose's own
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
// extra: an optional non-indexed geometry (position / normal / color: rims, sandbags) merged into the same mesh, so the
// whole tunnel is one draw call and fades as one piece
function tubeGeo(len, r, extra) {
  const NR = 18, NS = 18, cy = r * 0.9;
  const cols = ['#6f8fc9', '#f2c14e', '#ef8a6a'].map(c => new THREE.Color(c)), dark = new THREE.Color('#2b3150');
  const P = [], C = [], I = [], base = [];
  // shell 0: the fabric outside; shell 1: the dark lining (slightly smaller, faces inward), one draw call
  for (const sh of [0, 1]) {
    const o0 = P.length / 3;
    for (let i = 0; i <= NR; i++) {
      const u = i / NR, rib = (1 + 0.035 * Math.cos(u * NR * Math.PI)) * (sh ? 0.95 : 1);
      const col = sh ? dark : cols[Math.min(8, Math.floor(u * 9)) % 3];
      for (let j = 0; j <= NS; j++) {
        const a = j / NS * TAU;
        const y = Math.max(0.004, cy + Math.cos(a) * r * rib), z = Math.sin(a) * r * rib;
        P.push(u * len, y, z); base.push(u, a, rib);
        const k = sh ? 0.8 + 0.25 * Math.min(u, 1 - u) * 2 : 0.94 + 0.06 * Math.cos(u * NR * Math.PI);
        C.push(col.r * k, col.g * k, col.b * k);
      }
    }
    for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) {
      const a = o0 + i * (NS + 1) + j, b = a + NS + 1;
      if (sh) I.push(a, b, a + 1, b, b + 1, a + 1); else I.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const nT = P.length / 3;
  let eN = null;
  if (extra) {
    const ep = extra.attributes.position.array, ec = extra.attributes.color.array, n = ep.length / 3;
    for (let i = 0; i < ep.length; i++) P.push(ep[i]);
    for (let i = 0; i < ec.length; i++) C.push(ec[i]);
    for (let i = 0; i < n; i++) I.push(nT + i);
    eN = extra.attributes.normal.array.slice();
    extra.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setIndex(I); g.computeVertexNormals();
  if (eN) g.attributes.normal.array.set(eN, nT * 3);
  g.userData = { base: new Float32Array(base), len, r, cy, eN, nT };
  return g;
}
// push a bulge ring along the tube (b 0..1, or < 0 for none)
function bulgeTube(g, b) {
  const { base, len, r, cy } = g.userData, p = g.attributes.position.array;
  for (let k = 0, n = base.length / 3; k < n; k++) {
    const u = base[k * 3], a = base[k * 3 + 1], rib = base[k * 3 + 2];
    const bl = b < 0 ? 0 : 0.16 * Math.exp(-Math.pow((u - b) / 0.09, 2)) * sm(b / 0.18) * sm((1 - b) / 0.18); // (never past the end rims)
    const rr = r * rib * (1 + bl);
    p[k * 3] = u * len; p[k * 3 + 1] = Math.max(0.004, cy + Math.cos(a) * rr); p[k * 3 + 2] = Math.sin(a) * rr;
  }
  g.attributes.position.needsUpdate = true;
  g.computeVertexNormals();
  if (g.userData.eN) g.attributes.normal.array.set(g.userData.eN, g.userData.nT * 3);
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

// merge a fork's two side pieces (indexed, position + uv) into one mesh with an RGBA vertex colour per side, so both
// sides are one draw call and each side's tint / alpha is set by paintSide()
function mergeSides(geos) {
  let n = 0, ni = 0; for (const g of geos) { n += g.attributes.position.count; ni += g.index.count; }
  const P = new Float32Array(n * 3), Uv = new Float32Array(n * 2), Cl = new Float32Array(n * 4).fill(1), I = [];
  const ranges = [];
  let o = 0;
  for (const g of geos) {
    const c = g.attributes.position.count;
    P.set(g.attributes.position.array, o * 3); Uv.set(g.attributes.uv.array, o * 2);
    for (const k of g.index.array) I.push(k + o);
    ranges.push([o, c]); o += c; g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('uv', new THREE.BufferAttribute(Uv, 2));
  out.setAttribute('color', new THREE.BufferAttribute(Cl, 4)); out.setIndex(I);
  out.computeBoundingSphere();
  out.userData.ranges = ranges;
  return out;
}
function paintSide(g, k, col, a) {
  const [o, c] = g.userData.ranges[k], arr = g.attributes.color.array;
  if (arr[o * 4] === col.r && arr[o * 4 + 1] === col.g && arr[o * 4 + 2] === col.b && arr[o * 4 + 3] === a) return;
  for (let i = o; i < o + c; i++) { arr[i * 4] = col.r; arr[i * 4 + 1] = col.g; arr[i * 4 + 2] = col.b; arr[i * 4 + 3] = a; }
  g.attributes.color.needsUpdate = true;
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
  // stay in proportion to the dog (obstacles ~4.5..8 dog lengths apart, like a real ring)
  const vWant = 1.45 * Math.sqrt(9.8 * lg);
  const xM = clamp(vWant / Math.max(60, S.v), Ld / 140, Ld / 52); // (a slow puppy: obstacles <= ~6.3 lengths apart)
  const zK = 1.3 * h / 27;            // m per px of lane offset (far line ~ -1.15 h, near line ~ +1.45 h)
  const yM = h / 58;                  // m per px of height (sparkles, dust)
  const E = clamp(Math.sqrt(h / 0.58), 0.5, 1.05); // ring / crowd scale (softened real metres)
  // body half width (rest pose), for clearing the weave poles
  let halfW = 0.3 * h;
  if (d3.meshes && d3.meshes[0] && d3.meshes[0].geometry) { const g = d3.meshes[0].geometry; g.computeBoundingBox(); halfW = Math.min(0.42 * h, g.boundingBox.max.x * 0.9); }
  // course px -> metres along the run, with the weave stretched (visual only) so its poles are at least ~1.1 dog
  // lengths apart: the dog never spans two poles, so it can thread them on a gentle S without touching one
  const WG = C.WEAVE_GAP, WEAVE_LEN = (C.WEAVE_N - 1) * WG;
  const fW = clamp(1.45 * Ld / (WG * xM), 1, 2.0);
  const zones = obs.filter(o => o.type === 'weave').map(o => [o.x - 25, o.x + WEAVE_LEN + 25]);
  const endPx = C.finishX + 500;
  const TX0 = -900, TSTEP = 2, TN = Math.ceil((endPx + 900 - TX0) / TSTEP);
  const dens = (px) => { let d = 0; for (const [a, b] of zones) d = Math.max(d, sm((px - a + 45) / 45) * sm((b + 45 - px) / 45)); return 1 + (fW - 1) * d; };
  const cum = new Float32Array(TN + 1);
  for (let i = 0; i < TN; i++) cum[i + 1] = cum[i] + dens(TX0 + (i + 0.5) * TSTEP) * TSTEP;
  const U = (px) => { const f = (px - TX0) / TSTEP; if (f <= 0) return px - TX0; if (f >= TN) return cum[TN] + (px - TX0 - TN * TSTEP); const i = Math.floor(f); return cum[i] + (cum[i + 1] - cum[i]) * (f - i); };
  const U0 = U(C.START_X);
  const X = (px) => (U(px) - U0) * xM;
  const laneZ = (line) => (C.LANE_OFF[line] ?? 0) * zK;
  const BAR_Y = 0.8 * h, POST_H = 1.3 * h, HW = 0.85 * h; // jump bar height, upright height, half width
  const BAR_R = 0.045 * h;
  // tunnel radius: sized to the dog so even tall puppy ears (a corgi's stand ~1.7 shoulder heights up) clear the lining
  // (the tube's inner top is ~1.8 r; the dog also ducks its head inside, see updateDog)
  let topY = 1.3 * h;
  if (d3._surfacePts) { const sp = d3._surfacePts(1500); topY = 0; for (let i = 1; i < sp.length; i += 3) topY = Math.max(topY, sp[i]); }
  const TUN_R = Math.max(0.74 * h, (topY + 0.1 * h) / 1.8), TUN0 = 14;  // tunnel radius, the tube starts 14 px after the obstacle x
  const POLE_R = 0.075 * h;
  const WEAVE_AMP = halfW + POLE_R + 0.3 * h; // the body's side clears each pole
  const PIV = 0.5 * h, PLANK = C.SEE_L * xM, SEE_MAX = Math.asin(clamp(PIV / (PLANK / 2), 0.05, 0.9)), SEE_2D = Math.atan2(40, 130);
  const dims = { h, Ld, xM, zK, E, len: X(endPx) + 10 };

  // ---- the ring: ground, stands, crowd, trees, backdrop, lights
  const ring = buildAgilityRing(scene, { E, x0: X(-500), x1: X(endPx + 400), courseW: 7 * h, h });

  // ---- course props (merged static meshes in chunks along the run + live parts)
  const ck = chunkKit(X(-500), Math.max(2.5, X(C.FIRST + C.SPACING * 3) - X(C.FIRST)));
  const flagPts = [];                  // [obstacle, decoy?, Vector3 pole top]
  const bars = [];                     // { o, decoy, x, z, k }
  const tunnels = [];                  // { o, decoy, x0, len, z, mesh, geo, last, mat, fade }
  const poles = [];                    // { x, z } weave poles
  let seesaw = null;
  const WOOD = '#d9a066', POST = '#fff6ea';
  function hurdleAt(x, z, wing) {
    for (const s of [-1, 1]) {
      const pz = z + s * HW;
      ck.add(cyl(0.05 * h, 0.06 * h, POST_H, 8), POST, { p: [x, POST_H / 2, pz] });
      for (let k = 0; k < 4; k++) ck.add(cyl(0.056 * h, 0.056 * h, 0.12 * h, 8, true), '#ef8a6a', { p: [x, 0.18 * h + k * 0.3 * h, pz] });
      ck.add(blob(0.075 * h, 0.06 * h, 0.075 * h, 8, 5), '#f2c14e', { p: [x, POST_H + 0.03 * h, pz] });
      ck.add(roundedBox(0.36 * h, 0.05 * h, 0.2 * h, 0.02 * h, 4, 3), POST, { p: [x, 0.025 * h, pz] });
      // little bar cups
      ck.add(roundedBox(0.09 * h, 0.04 * h, 0.06 * h, 0.015 * h, 4, 3), '#5a3d31', { p: [x - 0.03 * h, BAR_Y - 0.06 * h, pz - s * 0.04 * h] });
      if (wing) { // a rounded wing panel with a clover cut-out look (two colour boards)
        const wz = pz + s * 0.28 * h;
        ck.add(roundedBox(0.06 * h, 0.95 * h, 0.42 * h, 0.05 * h, 6, 4), '#9ed08a', { p: [x, 0.5 * h, wz] });
        ck.add(blob(0.1 * h, 0.1 * h, 0.03 * h, 10, 6).rotateY(Math.PI / 2), '#fff6ea', { p: [x - 0.035 * h, 0.62 * h, wz] });
        ck.add(cyl(0.035 * h, 0.035 * h, 1.05 * h, 8), POST, { p: [x, 0.52 * h, wz + s * 0.22 * h] });
      }
    }
  }
  const tunMat = vcMat({ roughness: 0.75, side: THREE.FrontSide });
  function tunnelAt(o, x, z, decoy) {
    const x0 = X(o.x + (decoy ? C.decoyDX(o.fork) : 0) + TUN0), len = X(o.x + (decoy ? C.decoyDX(o.fork) : 0) + C.TUN_W) - x0;
    // entry rim + exit ring, sandbags: merged into the tube's own mesh (local to its start), so a tunnel that fades
    // (see fadeOccluders) fades all of a piece
    const pk = kit();
    for (const rx of [0, len]) pk.add(new THREE.TorusGeometry(TUN_R * 1.02, 0.07 * h, 6, 18).rotateY(Math.PI / 2), '#4f6db0', { p: [rx, TUN_R * 0.9, 0] });
    for (const u of [0.3, 0.72]) for (const s of [-1, 1]) pk.add(blob(0.16 * h, 0.1 * h, 0.22 * h, 8, 5), '#c9a27a', { p: [u * len, 0.08 * h, s * TUN_R * 0.98], vary: 0.05 });
    const geo = tubeGeo(len, TUN_R, pk.geometry());
    // every tunnel has its own material so it can fade out when it stands between the camera and the dog
    const mat = tunMat.clone(); mat.transparent = true;
    const mesh = new THREE.Mesh(geo, mat); mesh.position.set(x0, 0, z); mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    tunnels.push({ o, decoy, x0, len, z, mesh, geo, mat, last: -2, fade: 1 });
  }
  for (const o of obs) {
    const z = o.fork ? laneZ(o.fork.line) : 0, x = X(o.x);
    if (o.type === 'hurdle') { hurdleAt(x, z, true); bars.push({ o, decoy: false, x, z, k: 0 }); }
    else if (o.type === 'tunnel') tunnelAt(o, x, z, false);
    else if (o.type === 'weave') {
      const n = C.WEAVE_N, xe = X(o.x + WEAVE_LEN);
      ck.add(roundedBox(xe - x + 0.4 * h, 0.05 * h, 0.16 * h, 0.02 * h, 4, 3), WOOD, { p: [(x + xe) / 2, 0.025 * h, z] });
      for (let i = 0; i < n; i++) {
        // chunky white poles with bold red bands (they read against the pale grass and the dog's coat)
        const px = X(o.x + i * WG), PH = 1.7 * h;
        ck.add(cyl(POLE_R, POLE_R, PH, 10), '#ffffff', { p: [px, PH / 2, z] });
        for (let k = 0; k < 4; k++) ck.add(cyl(POLE_R * 1.04, POLE_R * 1.04, 0.2 * h, 10, true), '#e0453a', { p: [px, (0.2 + k * 0.4) * h, z] });
        ck.add(blob(POLE_R * 1.5, POLE_R * 1.1, POLE_R * 1.5, 8, 5), '#e0453a', { p: [px, PH, z] });
        ck.add(cyl(POLE_R * 1.5, POLE_R * 1.8, 0.06 * h, 10), '#5a3d31', { p: [px, 0.03 * h, z] });
        poles.push({ x: px, z });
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
      seesaw = { o, plank, px: pxp, z, T, Wd };
    }
    // number pole on the far side of the line
    const fx = X(o.x - 46), fz = z - 1.25 * h;
    ck.add(cyl(0.02 * h, 0.025 * h, 1.15 * h, 6), '#8a6249', { p: [fx, 0.575 * h, fz] });
    flagPts.push([o, false, new THREE.Vector3(fx, 1.2 * h, fz)]);
    if (o.fork) {
      const dx = X(o.x + C.decoyDX(o.fork)), dz = laneZ(o.fork.line === 'far' ? 'near' : 'far');
      if (o.fork.decoy === 'tunnel') tunnelAt(o, dx, dz, true);
      else { hurdleAt(dx, dz, false); bars.push({ o, decoy: true, x: dx, z: dz, k: 0 }); }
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
  // marker cones along the far side of the course (the near side would only block the view)
  for (let px = C.START_X; px <= C.finishX; px += 165) {
    const z = gateZ0 - 0.25 * h;
    ck.add(lathe([[0.0, 0.34 * h], [0.03 * h, 0.33 * h], [0.11 * h, 0.02 * h], [0.15 * h, 0]], 8), '#ff9459', { p: [X(px), 0, z] });
    ck.add(cyl(0.08 * h, 0.095 * h, 0.06 * h, 8, true), '#fff6ea', { p: [X(px), 0.15 * h, z] });
  }
  const courseMeshes = ck.meshes(vcMat({ roughness: 0.7 }), { cast: true, receive: true });
  for (const m of courseMeshes) scene.add(m);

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
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), Uv = new Float32Array(n * 2);
    let o = 0;
    for (const g of parts) { const ng = g.toNonIndexed(); P.set(ng.attributes.position.array, o * 3); N.set(ng.attributes.normal.array, o * 3); Uv.set(ng.attributes.uv.array, o * 2); o += ng.attributes.position.count; ng.dispose(); g.dispose(); }
    merged.setAttribute('position', new THREE.BufferAttribute(P, 3)); merged.setAttribute('normal', new THREE.BufferAttribute(N, 3)); merged.setAttribute('uv', new THREE.BufferAttribute(Uv, 2));
    const ban = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ map: banTex, roughness: 0.9, }));
    scene.add(ban);
  }

  // hurdle bars: one instanced mesh (each can be knocked down)
  const barMesh = new THREE.InstancedMesh(barGeo(BAR_R), vcMat({ roughness: 0.55 }), Math.max(1, bars.length));
  barMesh.castShadow = true; barMesh.receiveShadow = true; barMesh.frustumCulled = false;
  barMesh.count = bars.length;
  scene.add(barMesh);
  const BAR_L = 2 * HW + 0.12 * h;
  function placeBars(dt) {
    const dx = L.vx;
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      // a missed jump: the bar is down (bumped by the dog's chest as it barges in) before any leg gets to it, then the
      // dog skips over it lying in the grass
      if (!b.decoy && b.o.knock > 0 && (dx + 1.7 * Ld >= b.x || b.k > 0)) b.k = Math.min(1, b.k + dt * 7);
      const e = sm(b.k);
      // the bar pops out of its cups, one end drops first, then it lies on the grass just past the wings
      _e.set(e * 0.55 * Math.sin(i * 1.7 + 1) + e * 0.25, e * 0.3, 0);
      _q.setFromEuler(_e);
      _v.set(b.x + e * 0.35 * h, BAR_Y + (0.06 * h - BAR_Y) * e - Math.sin(e * Math.PI) * 0.05 * h, b.z + e * 0.1 * h);
      _m.compose(_v, _q, _s.set(1, 1, BAR_L));
      barMesh.setMatrixAt(i, _m);
    }
    barMesh.instanceMatrix.needsUpdate = true;
  }

  // fork chalk lines: a dashed ribbon from the run line to each side's obstacle
  // (bold chevrons pointing along the line, white with a cocoa edge so they read on the pale grass)
  const chalkTex = canvasTex(64, 32, (c, w, hh) => {
    c.clearRect(0, 0, w, hh); c.lineJoin = 'round'; c.lineCap = 'round';
    const path = () => { c.beginPath(); c.moveTo(14, 5); c.lineTo(40, hh / 2); c.lineTo(14, hh - 5); };
    c.strokeStyle = 'rgba(90,61,49,0.9)'; c.lineWidth = 15; path(); c.stroke();
    c.strokeStyle = '#fff'; c.lineWidth = 9; path(); c.stroke();
  }, { repeat: true });
  chalkTex.repeat.set(1 / (0.6 * h), 1);
  const chalkMat = new THREE.MeshBasicMaterial({ map: chalkTex, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const COL_ON = new THREE.Color('#e9ffd8'), COL_W = new THREE.Color('#ffffff'), COL_G = new THREE.Color('#9ff07f');
  // a glowing outline on the grass around each fork option while the fork is open (the chosen one turns green)
  const haloTex = canvasTex(128, 64, (c, w, hh) => {
    c.clearRect(0, 0, w, hh);
    const rr = (i) => { c.beginPath(); c.roundRect ? c.roundRect(i, i, w - 2 * i, hh - 2 * i, 22 - i / 2) : c.rect(i, i, w - 2 * i, hh - 2 * i); };
    c.lineWidth = 15; c.strokeStyle = 'rgba(90,61,49,0.75)'; rr(9); c.stroke();
    c.lineWidth = 9; c.strokeStyle = '#fff'; rr(8); c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.16)'; rr(12); c.fill();
  });
  const haloMat = new THREE.MeshBasicMaterial({ map: haloTex, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const SIDES = ['far', 'near'];
  const halos = [];                    // { o, m } one mesh per fork, both sides (far, near)
  const chalk = [];                    // { o, m } one mesh per fork, both sides (far, near)
  for (const o of obs) if (o.fork) {
    const gs = SIDES.map(side => {
      const tx = side === o.fork.line ? o.x : o.x + C.decoyDX(o.fork);
      return ribbonGeo(X(tx - C.FORK_AHEAD + 40), 0, X(tx - 40), laneZ(side), 0.36 * h);
    });
    const m = new THREE.Mesh(mergeSides(gs), chalkMat); m.renderOrder = 2; scene.add(m);
    chalk.push({ o, m });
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
    dispX: S.dogX, y: 0, z: 0, yaw: Math.PI / 2, aside: 0, asideSide: 1, tilt: 0, jumpRef: null, jp: null, act: 'stand',
    cam: { x: 0, y: 0, z: 0, init: false }, leadM: 0, vx: 0, vS: 0, prevX: 0, prevZ: 0, disposed: false, look: new THREE.Vector3(),
    see: { off: false, y: 0, vy: 0 }, dbg: { bar: 9, pole: 9 },
  };

  function seesawTilt(o) { return -o.ang / SEE_2D * SEE_MAX; }

  function updateProps(dt) {
    placeBars(dt);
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
      const f = c.o.fork, pick = f.taken || f.pick;
      c.m.visible = !c.o.done;
      SIDES.forEach((side, k) => { const chosen = pick === side; paintSide(c.m.geometry, k, chosen ? COL_ON : COL_W, f.taken && !chosen ? 0 : chosen ? 1 : 0.8); });
    }
    chalkTex.offset.x -= dt * 1.2;
    const fo = S.phase === 'run' ? forkOpen() : null, pulse = Math.round((0.75 + 0.25 * Math.sin(game.time * 7)) * 20) / 20;
    for (const q of halos) {
      const f = q.o.fork, pick = f.taken || f.pick;
      let any = false;
      SIDES.forEach((side, k) => {
        const on = q.o === fo || (!!f.taken && pick === side && S.dogX < q.o.x + 40 && !q.o.done);
        any = any || on;
        paintSide(q.m.geometry, k, pick === side ? COL_G : COL_W, on ? (pick === side ? 1 : pulse) : 0);
      });
      q.m.visible = any;
    }
  }

  // a tunnel standing between the camera and the dog (a fork decoy on the near line) fades to a ghost
  const _r = { x0: 0, x1: 0, y0: 0, y1: 0 };
  function screenRect(pts) {
    _r.x0 = _r.y0 = 1e9; _r.x1 = _r.y1 = -1e9;
    for (const p of pts) { _v.copy(p).project(camera); _r.x0 = Math.min(_r.x0, _v.x); _r.x1 = Math.max(_r.x1, _v.x); _r.y0 = Math.min(_r.y0, _v.y); _r.y1 = Math.max(_r.y1, _v.y); }
    return _r;
  }
  const _pts = [0, 1, 2, 3, 4, 5, 6, 7].map(() => new THREE.Vector3());
  // the tunnel the dog runs through at its obstacle (the real one, or the decoy after a wrong-course pick)
  function mine(t) { const wrong = !!(t.o.fork && t.o.fork.wrong); return t.decoy ? wrong : !wrong; }
  function fadeOccluders(dt) {
    const dx = L.vx;
    // the dog's screen box (generous)
    _pts[0].set(dx - 0.6 * Ld, L.y, L.z); _pts[1].set(dx + 0.6 * Ld, L.y, L.z); _pts[2].set(dx - 0.6 * Ld, L.y + 1.25 * h, L.z); _pts[3].set(dx + 0.6 * Ld, L.y + 1.25 * h, L.z);
    const d = screenRect(_pts.slice(0, 4)); const dr = { ...d };
    const camD = camera.position.distanceTo(_v2.set(dx, L.y + 0.5 * h, L.z));
    for (const t of tunnels) {
      let want = 1;
      if (!(mine(t) && Math.abs(t.z - L.z) < TUN_R) && t.z - L.z > TUN_R * 1.2 && camera.position.distanceTo(_v.set(t.x0 + t.len / 2, TUN_R, t.z)) < camD) {
        for (let i = 0; i < 8; i++) _pts[i].set(t.x0 + (i & 1) * t.len, (i & 2 ? 1.9 : 0) * TUN_R, t.z + (i & 4 ? 1 : -1) * TUN_R);
        const r = screenRect(_pts);
        if (r.x0 < dr.x1 && r.x1 > dr.x0 && r.y0 < dr.y1 && r.y1 > dr.y0) want = 0.28;
      }
      t.fade += (want - t.fade) * Math.min(1, dt * 8 || 1);
      t.mat.opacity = t.fade; t.mat.depthWrite = t.fade > 0.98;
      t.mesh.castShadow = t.fade > 0.6;
    }
  }

  // jump: a cued leap takes off the moment the cue lands (the tap), and its ballistic arc lands past the bar (peaking just
  // beyond it, so the tucked paws clear it); a missed cue is a low skip centred on the knocked bar lying in the grass
  function startJump(j, x) {
    let bar = null, best = 1e9;
    const cx2 = X(j.x0 + 105);           // agility.js: the take-off cue is 105 px before the bar
    for (const b of bars) { const d = Math.abs(b.x - cx2); if (d < best) { best = d; bar = b; } }
    const clear = j.h >= 30;
    const v = Math.max(60, S.v * (1 + S.boost)) * xM * dens(S.dogX);
    const Hp = clear ? 0.5 * h : 0.3 * h;            // the pose's own lift (anim jump: 0.5 h at full)
    let Hr = clear ? JUMP_H * h : 0.07 * h;            // extra root lift
    const Tph = Math.sqrt(8 * (Hp + Hr) / 9.8) * (clear ? 1 : 0.8);
    const Fn = Math.max((clear ? 1.55 : 1.0) * Ld, v * Tph);
    let x0, F;
    if (clear) {
      x0 = x;
      const cx = bar && best < 3 * Ld ? bar.x + 0.12 * Ld : cx2;
      F = Math.max(2 * (cx - x0), Fn, 1.1 * Ld);
      Hr *= Math.min(1.35, Math.sqrt(F / Fn));        // a long leap (early cue) flies a little higher
      // the leap is timed, not tied to the game's progress: a slow dog cued a couple of lengths out bounds forward
      // (up to ~2.6x its run speed) and the shown dog runs a little ahead of the game's until it settles after landing
      const Tf = clamp(F / (2.6 * v), Math.sqrt(8 * (Hp + Hr) / 9.8) * 1.15, Math.max(0.3, F / v));
      L.jp = { x0, x1: x0 + F, H: Hr, clear, T: Tf, t: 0, started: false, poseK: Hp / (0.5 * h) };
      return;
    } else {
      const cx = bar && best < 3 * Ld ? bar.x + 0.35 * h : cx2; // (over the fallen bar)
      F = Fn; x0 = cx - F / 2;
      if (x0 < x) { F = Math.max(0.6 * Ld, cx + F / 2 - x); x0 = x; }
    }
    L.jp = { x0, x1: x0 + F, H: Hr, clear, T: F / v, started: false, poseK: Hp / (0.5 * h) };
  }
  const J = ONE_SHOTS.jump, J_TO = 0.34, J_LD = 0.8, J_PRE = 0.08;
  function jumpY(x, dt) {
    const jp = L.jp; L.jumpTilt = 0;
    if (!jp || !jp.clear) {
      // (settled before the weave: its S-line is laid out on the game's progress)
      const nearW = obs.some(o => o.type === 'weave' && L.dispX > o.x - W_IN - 90 && L.dispX < o.x + W_OUT);
      L.leadM *= Math.exp(-dt * (nearW ? 12 : 3.5));
    }
    if (!jp) return 0;
    const v = Math.max(1e-3, Math.max(60, S.v * (1 + S.boost)) * xM * dens(S.dogX));
    const sp = clamp(((J_LD - J_TO) * J) / Math.max(0.15, jp.T), 0.5, 2.6);
    if (jp.clear) {
      // a cued leap: off the ground at once (straight into the push-off), along a timed arc
      if (!jp.started) { jp.started = true; d3.setAction('jump', { loop: false, speed: sp }); if (anim) anim.t = (J_TO - 0.02) * J; L.act = 'jump'; }
      jp.t += dt;
      const u = Math.min(1, jp.t / jp.T);
      L.leadM = Math.max(0, jp.x0 + (jp.x1 - jp.x0) * u - x);
      if (u >= 1) { L.jp = null; return 0; }
      L.jumpTilt = 0.85 * Math.atan((jp.H + 0.5 * h) * Math.PI / (jp.x1 - jp.x0) * Math.cos(u * Math.PI));
      return Math.sin(u * Math.PI) * jp.H;
    }
    if (!jp.started && x >= jp.x0 - v * (J_PRE * J / sp)) jp.started = true; // a missed cue: a little skip, no leap
    const u = (x - jp.x0) / (jp.x1 - jp.x0);
    if (u > 1.4) { L.jp = null; return 0; }
    if (!(u > 0 && u < 1)) return 0;
    return Math.sin(u * Math.PI) * jp.H;
  }

  // the weave line (z at rel course px from the first pole): already out beside the first pole when the nose gets
  // there, a cosine S between the poles, out beside the last one until the tail is past, then back to the line
  const Lp = Ld / (xM * fW), W_IN = 1.8 * Lp, W_OUT = WEAVE_LEN + 1.5 * Lp;
  const weaveAt = (o, rel) => {
    if (rel < 0) return WEAVE_AMP * sm((rel + W_IN) / (1.2 * Lp));
    if (rel > WEAVE_LEN) return -WEAVE_AMP * (1 - sm((rel - WEAVE_LEN - 0.5 * Lp) / (1.0 * Lp)));
    return Math.cos(Math.PI * rel / WG) * WEAVE_AMP;
  };

  const _a = new THREE.Vector3(), _b = new THREE.Vector3();
  function updateDog(dt) {
    const P = place();
    const run = S.phase === 'run', fin = S.phase === 'finish';
    // course x: follow the game exactly going forward; a step back (tunnel refusal) is walked backwards
    let back = false;
    if (S.dogX >= L.dispX) L.dispX = S.dogX;
    else { L.dispX = Math.max(S.dogX, L.dispX - Math.max(0.4, (L.dispX - S.dogX) * 4) * 60 * dt); back = true; }
    // (a cued leap can carry the shown dog a little ahead of the game's progress: L.leadM, settling after landing)
    if (S.jump && S.jump !== L.jumpRef) { L.jumpRef = S.jump; startJump(S.jump, X(L.dispX) + L.leadM); }
    const yJ = jumpY(X(L.dispX), dt);
    const x = X(L.dispX) + L.leadM;
    L.vx = x;
    // lane / weave / stepping aside an obstacle it faulted on
    let wz = 0, aside = 0, weave = null, wrel = 0, seeOff = false;
    // (the weave line follows the dog as shown: a leap cued right off the last pole carries it on along the line)
    const leadPx = L.leadM / (xM * dens(L.dispX));
    for (const o of obs) {
      const rel = L.dispX - o.x;
      if (o.type === 'weave' && rel + leadPx > -W_IN && rel + leadPx < W_OUT) {
        weave = o; wrel = rel + leadPx; wz = weaveAt(o, wrel);
        if (o.faulted && (S.pause > 0 || rel > 200)) aside = 1; // (a fault: it steps out on the side it is on, never across a pole)
      }
      if (o.type === 'seesaw' && o.faulted && rel > -40 && rel < C.SEE_L + 30) { aside = 1; seeOff = true; }
    }
    L.aside += (aside - L.aside) * Math.min(1, dt * (seeOff || weave ? 16 : 3.5)); // (out of the weave at once: never across a pole)
    // (off the seesaw: well clear of the plank's near edge, legs and all, all the way past it)
    if (L.aside < 0.02) L.asideSide = weave && !seeOff && wz < 0 ? -1 : 1;
    const sideD = (seeOff ? (seesaw ? seesaw.Wd / 2 : 0.25 * h) + halfW + 0.45 * h : Math.max(0.75 * h, WEAVE_AMP + 0.3 * h)) * (seeOff ? 1 : L.asideSide);
    // (through the weave the line is the poles' own: any lane drift left over from a fork just before is held off)
    const wW = weave ? sm((wrel + W_IN + 0.6 * Lp) / (0.6 * Lp)) * sm((W_OUT + 0.6 * Lp - wrel) / (0.6 * Lp)) : 0;
    const zLane = S.laneOff * zK * (1 - wW);
    let zl = zLane;
    // inside (and just around) the tunnel it is taking, the dog stays on the tube's line even if the 2D lane is already
    // drifting towards the next fork's line
    for (const t of tunnels) {
      if (!mine(t)) continue;
      const w = sm((x - (t.x0 - 1.4 * Ld)) / (0.8 * Ld)) * sm((t.x0 + t.len + 1.4 * Ld - x) / (0.8 * Ld));
      if (w > 0) zl += (t.z - zl) * w;
    }
    const z = zl + wz * (1 - L.aside) + L.aside * sideD;
    // height: jump arc / seesaw plank (hopping off it sideways after a fault)
    let y = yJ, tilt = 0;
    if (seesaw) {
      const rel = L.dispX - seesaw.o.x;
      const on = rel > -6 && rel < C.SEE_L + 4;
      if (on && !seesaw.o.faulted) {
        const tz = seesawTilt(seesaw.o); tilt = tz;
        y = Math.max(y, PIV + seesaw.T + (x - seesaw.px) * Math.tan(tz));
        L.see.y = y; L.see.vy = 0;
      } else if (seesaw.o.faulted && (L.see.y > 0 || L.see.off)) {
        // the fault: it hops straight off sideways (a small hop, no more climbing) and runs on beside the plank; while
        // any of it is still over the plank it stays above the plank's surface, so no leg ever passes through it
        if (!L.see.off) { L.see.off = true; L.see.vy = 0.5 * Math.sqrt(9.8 * h * 0.3); }
        L.see.vy -= 9.8 * dt; L.see.y = Math.max(0, L.see.y + L.see.vy * dt);
        y = Math.max(y, L.see.y);
        const over = Math.abs(z - seesaw.z) - (seesaw.Wd / 2 + halfW + 0.12 * h);
        if (over < 0 && rel > -6 && rel < C.SEE_L + 4) {
          const tz = seesawTilt(seesaw.o), top = PIV + seesaw.T + (x - seesaw.px) * Math.tan(tz);
          y = Math.max(y, top * clamp(-over / (0.15 * h), 0, 1));
          L.see.y = Math.max(L.see.y, y * 0.98);
        }
      }
    }
    if (L.jumpTilt) tilt = L.jumpTilt;
    L.tilt += (tilt - L.tilt) * Math.min(1, dt * (L.jumpTilt ? 20 : 10));
    // speed + heading from the real motion
    const vx = dt > 0 ? (x - L.prevX) / dt : 0, vz = dt > 0 ? (z - L.prevZ) / dt : 0;
    L.prevX = x; L.prevZ = z;
    const sp = Math.hypot(vx, vz) * (back ? -1 : 1);
    L.vS += (sp - L.vS) * Math.min(1, dt * 14);
    let want = Math.hypot(vx, vz) > 0.05 * h && !back ? Math.atan2(vx, vz) : Math.PI / 2;
    let bend = null;
    if (weave && L.aside < 0.5 && !back) {
      // through the weave the spine bends around the poles: the rear half follows the line behind the middle, the
      // front half the line ahead (a gentle yaw on the body, the rest is the bend)
      // (the body is never longer than a pole gap, so half the line's slope is enough to keep it clear of the poles)
      const pxPerM = 1 / (xM * dens(L.dispX)), hL = 0.5 * Ld * pxPerM;
      const zr = weaveAt(weave, wrel - hL), zf = weaveAt(weave, wrel + hL);
      const yr = Math.atan2(0.5 * Ld, z - (zLane + zr)), yf = Math.atan2(0.5 * Ld, (zLane + zf) - z);
      const slope = (weaveAt(weave, wrel + 1) - weaveAt(weave, wrel - 1)) / 2 * pxPerM * (1 - L.aside);
      want = Math.PI / 2 - 0.5 * Math.atan(slope); bend = 0.8 * wrapA(yf - yr);
    }
    const dy = wrapA(want - L.yaw), k = Math.min(1, dt * (weave ? 18 : 12));
    L.yaw += dy * k;
    const turnRate = dt > 0 ? dy * k / dt * 0.5 : 0;
    d3.setTurn(bend != null ? clamp(bend / 0.14, -3, 3) : turnRate);
    // gait: a run is always at least an easy gallop (a puppy bounds along rather than trotting)
    const vg = Math.sqrt(9.8 * lg);
    const running = run && S.pause <= 0 && !back && !(seesaw && L.y > 0.2 * h && Math.abs(L.tilt) > 0.01);
    d3.setSpeed(running ? Math.max(L.vS, Math.min(1.3 * vg, 1.5 * L.vS)) : L.vS);
    // action: run (stand + gait), the jump one-shot, a sit at the end
    if (L.act === 'jump' && d3.actionDone) L.act = 'stand';
    let act = L.act === 'jump' ? 'jump' : 'stand';
    if (fin && S.t > 0.8) act = 'sit';
    if (act !== L.act && act !== 'jump') { d3.setAction(act); L.act = act; }
    d3.setExpression(S.pause > 0 ? 'curious' : fin ? 'blissful' : run ? 'excited' : 'happy');
    d3.setPanting(run || fin ? 0.8 : 0.3);
    d3.setWag(S.pause > 0 ? 0.3 : 0.9);
    // in a tunnel the dog ducks its head (neck low, weight forward) so the ears stay well inside the lining
    let duck = 0;
    for (const t of tunnels) if (mine(t) && Math.abs(z - t.z) < TUN_R) duck = Math.max(duck, sm((x + 0.9 * Ld - t.x0) / (0.6 * Ld)) * sm((t.x0 + t.len + 0.3 * Ld - x) / (0.6 * Ld)));
    d3.setPosture(S.phase === 'count' ? { crouch: 0.25 * sm(S.t / 2), fwd: 0.4 } : duck > 0.01 ? { up: -0.7 * duck, fwd: 0.3 * duck } : null);
    // place the root so the body's middle sits on the course x
    L.y = y; L.z = z;
    d3.root.rotation.set(0, L.yaw, L.tilt);
    _v.set(0, 0, midZ).applyEuler(d3.root.rotation);
    d3.root.position.set(x - _v.x, y, z - _v.z);
    // look ahead along the course (at the starting line: the camera, i.e. you)
    if (S.phase === 'count' || (fin && S.t > 0.9)) d3.lookAt(camera.position);
    else d3.lookAt(L.look.set(x + 2.5 * Ld, 0.4 * h, weave ? z : z * 0.5));
    // contact shadow: shrinks and fades as the dog leaves the ground; gone inside a tunnel (the tube itself hides
    // the dog as it goes in, a bit at a time, and shows it again as it comes out)
    const inside = !!P.hidden && tunnels.some(t => Math.abs(z - t.z) < TUN_R && x > t.x0 + 0.2 * Ld && x < t.x0 + t.len - 0.2 * Ld);
    const gyy = seesaw && tilt ? y : 0;
    const air = clamp((y - gyy) / (0.6 * h), 0, 1);
    contact.visible = !inside;
    contact.position.set(x, gyy + 0.006, z);
    contact.rotation.y = L.yaw;
    contact.scale.set(0.75 * h * (1 - 0.4 * air), 1, Ld * 1.05 * (1 - 0.4 * air));
    contact.material.opacity = 0.9 * (1 - 0.7 * air);
    d3.update(dt, game.now());
    if (DEBUG) measure(x);
  }

  // (debug) clearance of the body to the weave poles and of the paws/belly to the bars, in h
  const DEBUG = typeof window !== 'undefined' && window.__agiDebug;
  function measure(x) {
    const names = ['rump', 'belly', 'chest', 'nose'];
    const pts = names.map(n => d3.anchor(n, new THREE.Vector3()));
    for (const p of poles) {
      if (Math.abs(p.x - x) > Ld) continue;
      let dmin = 9;
      const RW = [0.8, 1, 0.85, 0.3];
      for (let i = 0; i < 3; i++) {
        _a.set(pts[i].x, 0, pts[i].z); _b.set(pts[i + 1].x, 0, pts[i + 1].z);
        const ab = _b.clone().sub(_a), t = clamp(_v.set(p.x, 0, p.z).sub(_a).dot(ab) / Math.max(1e-9, ab.lengthSq()), 0, 1);
        dmin = Math.min(dmin, _v.set(p.x, 0, p.z).distanceTo(_a.clone().addScaledVector(ab, t)) - halfW * (RW[i] + (RW[i + 1] - RW[i]) * t) + halfW);
      }
      if ((dmin - halfW - POLE_R) / h < L.dbg.pole) { L.dbg.pole = (dmin - halfW - POLE_R) / h; L.dbg.poleN = Math.round(L.dispX) + ' yaw' + (L.yaw - Math.PI / 2).toFixed(2) + ' z' + (L.z / h).toFixed(2) + ' A' + (WEAVE_AMP / h).toFixed(2) + ' hw' + (halfW / h).toFixed(2); }
    }
    for (const b of bars) {
      if (b.k > 0 || Math.abs(L.z - b.z) > HW) continue;
      for (const n of ['pawL', 'pawR', 'pawHL', 'pawHR', 'belly', 'rump', 'chest']) {
        const a = d3.anchor(n, _a);
        if (Math.abs(a.x - b.x) < 0.06 * h && (a.y - BAR_Y - BAR_R) / h < L.dbg.bar) { L.dbg.bar = (a.y - BAR_Y - BAR_R) / h; L.dbg.barN = n + '@' + Math.round(L.dispX) + ' y' + (L.y / h).toFixed(2) + (L.jp ? ' u' + ((x - L.jp.x0) / (L.jp.x1 - L.jp.x0)).toFixed(2) + ' F' + ((L.jp.x1 - L.jp.x0) / Ld).toFixed(2) + ' T' + L.jp.T.toFixed(2) : ''); }
      }
    }
  }

  // ---- obstacle boxes (corner points) for framing: the real obstacle and a fork's decoy
  const boxes = [];
  {
    const box = (o, decoy, x0, x1, y1, z, hz) => {
      const pts = [];
      for (let i = 0; i < 8; i++) pts.push(new THREE.Vector3(i & 1 ? x1 : x0, i & 2 ? y1 : 0, z + (i & 4 ? hz : -hz)));
      boxes.push({ o, decoy, x0, x1, pts });
    };
    for (const b of bars) box(b.o, b.decoy, b.x - 0.2 * h, b.x + 0.2 * h, POST_H, b.z, HW + (b.decoy ? 0.15 * h : 0.55 * h));
    for (const t of tunnels) box(t.o, t.decoy, t.x0, t.x0 + t.len, 1.9 * TUN_R, t.z, TUN_R);
    for (const o of obs) {
      if (o.type === 'weave') box(o, false, X(o.x), X(o.x + WEAVE_LEN), 1.8 * h, 0, 0.3 * h);
      if (o.type === 'seesaw') box(o, false, X(o.x), X(o.x) + PLANK, 2 * PIV, seesaw ? seesaw.z : 0, 0.35 * h);
    }
    for (const o of obs) if (o.fork) {
      const gs = SIDES.map(side => {
        const q = boxes.find(b => b.o === o && b.decoy === (side !== o.fork.line));
        const zc = (q.pts[0].z + q.pts[4].z) / 2, wz = Math.abs(q.pts[4].z - q.pts[0].z) + 0.5 * h, wx = q.x1 - q.x0 + 0.7 * h;
        return new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).scale(wx, 1, wz).translate((q.x0 + q.x1) / 2, 0.008, zc);
      });
      const m = new THREE.Mesh(mergeSides(gs), haloMat);
      m.renderOrder = 2; m.visible = false; scene.add(m);
      halos.push({ o, m });
    }
    for (const [o, decoy, p] of flagPts) { const q = boxes.find(b => b.o === o && b.decoy === decoy); if (q) q.pts.push(p.clone().setY(p.y + 0.15 * h)); }
  }
  // a fork's steering window (agility.js forkAhead + FORK_LOCK): both options must be on screen all through it
  const forkOpen = () => obs.find(o => o.fork && !o.fork.taken && o.x - S.dogX < C.FORK_AHEAD + 40 && o.x - S.dogX > C.FORK_LOCK - 25);
  // ... and the camera starts rising to the fork view a little before it opens (its angle moves slowly)
  const forkSoon = () => obs.find(o => o.fork && !o.fork.taken && o.x - S.dogX < C.FORK_AHEAD + 0.9 * Math.max(60, S.v) + 40 && o.x - S.dogX > C.FORK_LOCK - 25);

  // ---- camera: one steady 3/4 side bearing. Every frame the view is fitted (closed form, per axis) so a set of points
  // sits inside the free band of the screen between the course strip / fork prompt and the rhythm lane: the dog
  // (always), the next obstacle ahead, and while a fork's steering window is open both options with their number
  // poles (top priority: those are guaranteed on screen every frame). The angle only drifts gently: a little higher
  // and more side-on at a fork (so the far line sits higher on screen than the near one: swipe up = far), a little
  // more side-on through the weave, a front view at the finish; its angular speed is capped (MAX_W rad/s).
  const MAX_W = 0.38;
  const CAMS = {
    run: { yaw: 0.5, pitch: 0.5, dmin: 7 * Ld, dmax: 15 * Ld },
    weave: { yaw: 0.34, pitch: 0.46, dmin: 7 * Ld, dmax: 13 * Ld },
    fork: { yaw: 0.36, pitch: 0.72, dmin: 8 * Ld, dmax: 26 * Ld },
    fin: { yaw: 0.05, pitch: 0.34, dmin: 6 * Ld, dmax: 9 * Ld },
  };
  const cam = { yaw: CAMS.run.yaw, pitch: CAMS.run.pitch, dmin: 7 * Ld, dmax: 13 * Ld, off: new THREE.Vector3(), az: 0, ay: 0.5 * h, init: false, top: 0, w: 0 };
  const _r3 = new THREE.Vector3(), _u3 = new THREE.Vector3(), _b3 = new THREE.Vector3(), _f3 = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  const _lead = new THREE.Vector3(), _cd = new THREE.Vector3(), _cf = new THREE.Vector3(), _anc = new THREE.Vector3(), _cs = new THREE.Vector3(), _ct = new THREE.Vector3();
  const dogPts = [0, 1, 2, 3, 4, 5, 6, 7].map(() => new THREE.Vector3());
  const tV = () => Math.tan(FOV * Math.PI / 360);
  // fit: camera position (world) so all pts are inside the NDC band [xl, xr] x [yb, yt], at least dmin from the anchor
  function fit(pts, n, xl, xr, yb, yt, anc, dmin, out) {
    const tv = tV(), tH = tv * camera.aspect;
    const kR = xr * tH, kL = -xl * tH, kT = yt * tv, kB = -yb * tv;
    let A = -1e9, B = 1e9, A2 = -1e9, B2 = 1e9;
    for (let i = 0; i < n; i++) {
      const p = pts[i], pr = p.dot(_r3), pu = p.dot(_u3), pb = p.dot(_b3);
      A = Math.max(A, pr + kR * pb); B = Math.min(B, pr - kL * pb);
      A2 = Math.max(A2, pu + kT * pb); B2 = Math.min(B2, pu - kB * pb);
    }
    const cb = Math.max((A - B) / (kR + kL), (A2 - B2) / (kT + kB), anc.dot(_b3) + dmin);
    const cr = ((A - kR * cb) + (B + kL * cb)) / 2, cu = ((A2 - kT * cb) + (B2 + kB * cb)) / 2;
    return out.copy(_r3).multiplyScalar(cr).addScaledVector(_u3, cu).addScaledVector(_b3, cb);
  }
  // are all pts inside the band, seen from camera position c (in the current bearing)?
  function inside(pts, n, c, xl, xr, yb, yt) {
    const tv = tV(), tH = tv * camera.aspect;
    for (let i = 0; i < n; i++) {
      _v.copy(pts[i]).sub(c);
      const d = -_v.dot(_b3); if (d <= 0.01) return false;
      const sx = _v.dot(_r3) / (d * tH), sy = _v.dot(_u3) / (d * tv);
      if (sx < xl || sx > xr || sy < yb || sy > yt) return false;
    }
    return true;
  }
  const fpts = [], must = [];
  function updateCam(dt) {
    const x = L.vx, fin = S.phase === 'finish';
    const run = S.phase === 'run';
    const fo = run ? forkOpen() : null, fs = run ? (fo || forkSoon()) : null;
    const inWeave = obs.some(o => o.type === 'weave' && L.dispX > o.x - W_IN - 120 && L.dispX < o.x + W_OUT);
    const want = fin ? CAMS.fin : fs ? CAMS.fork : inWeave ? CAMS.weave : CAMS.run;
    if (!cam.init) Object.assign(cam, { yaw: want.yaw, pitch: want.pitch, dmin: want.dmin, dmax: want.dmax });
    // the bearing eases towards the wanted one, its angular speed capped (no swings)
    {
      const kA = 1 - Math.exp(-dt * 2.2);
      let dyw = (want.yaw - cam.yaw) * kA, dp = (want.pitch - cam.pitch) * kA;
      const w = Math.hypot(dyw, dp), wMax = MAX_W * dt;
      if (w > wMax) { dyw *= wMax / w; dp *= wMax / w; }
      cam.yaw += dyw; cam.pitch += dp; cam.w = dt > 0 ? Math.min(w, wMax) / dt : 0;
      const kD = 1 - Math.exp(-dt * 2);
      cam.dmin += (want.dmin - cam.dmin) * kD; cam.dmax += (want.dmax - cam.dmax) * kD;
    }
    // basis
    _b3.set(-Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
    _f3.copy(_b3).negate(); _r3.crossVectors(_f3, _up).normalize(); _u3.crossVectors(_r3, _f3).normalize();
    // the dog's box (a sitting / jumping dog included) and the anchor the camera keeps its offset to
    const top = L.y + topY + 0.05 * h;
    for (let i = 0; i < 8; i++) dogPts[i].set(x + (i & 1 ? 0.62 : -0.62) * Ld, i & 2 ? top : Math.min(L.y, 0), L.z + (i & 4 ? 0.45 : -0.45) * h);
    const kz = 1 - Math.exp(-dt * 3);
    if (!cam.init) { cam.az = L.z; cam.ay = L.y; }
    cam.az += (L.z - cam.az) * kz; cam.ay += (L.y - cam.ay) * kz;
    _anc.set(x, cam.ay + 0.5 * h, cam.az);
    // the free band of the screen (NDC): below the course strip (and the fork prompt while one is up), above the lane
    const V = C.view ? C.view() : { top: H * 0.26, bottom: H * 0.73 };
    const prompt = !!obs.find(o => o.fork && o.x - S.dogX < C.FORK_AHEAD && o.x - S.dogX > -40 && !(o.fork.taken && o.x - S.dogX < -20));
    const kT = 1 - Math.exp(-dt * 4);
    cam.top += ((prompt || fs ? 134 : 26) - cam.top) * kT;
    const yt = 1 - 2 * (V.top + cam.top) / H, yb = 1 - 2 * (V.bottom - 22) / H;
    const xl = -0.86, xr = 0.86;
    // dog-only fit
    fit(dogPts, 8, xl, xr, yb, yt, _anc, cam.dmin, _cd);
    // with the context
    fpts.length = 0; must.length = 0;
    for (const p of dogPts) { fpts.push(p); must.push(p); }
    const lead = fin ? 0 : 2.2 * Ld;
    if (lead) fpts.push(_lead.set(x + lead, 0.3 * h, L.z));
    if (fs) { for (const bx of boxes) if (bx.o === fs) for (const p of bx.pts) { fpts.push(p); if (fo) must.push(p); } }
    else if (run || S.phase === 'count') {
      // the next obstacle(s) ahead: the first one whose start is within reach (its first few dog lengths)
      let best = null;
      for (const bx of boxes) {
        if (bx.x1 < x - 0.3 * Ld || bx.x0 - x > 9 * Ld) continue;
        if (bx.decoy && !(bx.o.fork && bx.o.fork.wrong)) continue;
        if (!bx.decoy && bx.o.fork && bx.o.fork.wrong) continue;
        if (!best || bx.x0 < best.x0) best = bx;
      }
      if (best) for (const p of best.pts) if (p.x < Math.max(x, best.x0) + 3.5 * Ld) fpts.push(p);
    }
    fit(fpts, fpts.length, xl, xr, yb, yt, _anc, cam.dmin, _cf);
    // cap the distance: blend from the dog-only view towards the full one only as far as dmax allows (a convex blend of
    // two views that both hold the dog keeps it on screen); an open fork is never capped
    const dB = _cd.dot(_b3), fB = _cf.dot(_b3), cap = _anc.dot(_b3) + (fo ? 1e6 : cam.dmax);
    const lam = fB > dB + 1e-6 ? clamp((cap - dB) / (fB - dB), 0, 1) : 1;
    _cf.sub(_cd).multiplyScalar(lam).add(_cd);
    _ct.copy(_cf);                       // the target position (world): holds every `must` point
    _cf.sub(_anc);                       // offset from the anchor
    // (smoothed in the view's own frame: across / up / back, so a change of bearing orbits round the dog rather than
    // cutting in towards it)
    _v.set(_cf.dot(_r3), _cf.dot(_u3), _cf.dot(_b3));
    const ko = 1 - Math.exp(-dt * 3.2);
    if (!cam.init) cam.off.copy(_v); else cam.off.lerp(_v, ko);
    cam.init = true;
    _cs.copy(_anc).addScaledVector(_r3, cam.off.x).addScaledVector(_u3, cam.off.y).addScaledVector(_b3, cam.off.z);
    // the must-see points (the dog; an open fork's two options and number poles) are kept inside the band: the set of
    // camera positions (in this bearing) that hold a point is convex, so moving the smoothed position towards the target
    // (which holds them all) as little as needed always works
    if (!inside(must, must.length, _cs, xl, xr, yb, yt)) {
      let lo = 0, hi = 1;
      for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; _v2.copy(_cs).lerp(_ct, m); if (inside(must, must.length, _v2, xl, xr, yb, yt)) hi = m; else lo = m; }
      _cs.lerp(_ct, hi);
      _v.copy(_cs).sub(_anc); cam.off.set(_v.dot(_r3), _v.dot(_u3), _v.dot(_b3));
    }
    camera.position.copy(_cs);
    camera.lookAt(_v.copy(camera.position).add(_f3));
    camera.updateMatrixWorld();
    ring.follow(camera.position, _v2.set(x, 0, L.z), Math.max(2.2 * Ld, 1.6 * h));
  }

  function update(dt) {
    if (L.disposed) return;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    updateProps(dt);
    updateDog(dt);
    updateCam(dt);
    fadeOccluders(dt);
    ring.update(dt, S.excite + (S.combo >= 3 ? 0.3 : 0), game.time);
  }

  // (the 3D course is stepped by agility.js's update(dt), in the same tick as the game state it mirrors, so it also
  // runs right under a test clock; the renderer only draws it)
  gfx.use({ scene, camera });
  // place everything once so the first frame (and projections before it) is right
  L.prevX = X(S.dogX); update(0);

  function project(v) {
    _v.copy(v).project(camera);
    return { x: (_v.x + 1) / 2 * W, y: (1 - _v.y) / 2 * H, behind: _v.z > 1 };
  }
  const v3 = {
    scene, camera, d3, dims, update,
    toScreen(px, hpx = 0, zpx = null) { return project(_v2.set(X(px), hpx * yM, zpx == null ? L.z : zpx * zK)); },
    flagPx(o, decoy) { const f = flagPts.find(q => q[0] === o && q[1] === !!decoy); return f ? project(f[2]) : { x: -999, y: -999, behind: true }; },
    dogPx(name = 'head') { return project(d3.anchor(name, _v2)); },
    dogZpx() { return L.z / zK; },
    // the dog's screen box (logical px; its framing box, a jump's height included)
    dogRect() {
      const r = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
      for (const p of dogPts) { const q = project(p); r.x0 = Math.min(r.x0, q.x); r.x1 = Math.max(r.x1, q.x); r.y0 = Math.min(r.y0, q.y); r.y1 = Math.max(r.y1, q.y); }
      return r;
    },
    stats() { return { cam: { yaw: +cam.yaw.toFixed(3), pitch: +cam.pitch.toFixed(3), w: +cam.w.toFixed(3), off: cam.off.toArray().map(v => +v.toFixed(2)), top: cam.top }, ...gfx.stats, xM, h, Ld, lg, vWant, fW, vn: +(L.vS / Math.sqrt(9.8 * lg)).toFixed(2), dogTris: d3.info && d3.info.tris, clr: { ...L.dbg } }; },
    dispose() {
      if (L.disposed) return;
      L.disposed = true;
      d3.dispose(); scene.remove(d3.root);
      ring.dispose();
      for (const t of tunnels) { t.geo.dispose(); t.mat.dispose(); }
      disposeTree(scene);
      tunMat.dispose(); chalkTex.dispose(); blobT.dispose(); banTex.dispose(); chalkMat.dispose(); haloTex.dispose(); haloMat.dispose();
    },
  };
  return v3;
}
