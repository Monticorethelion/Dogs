// 3D dog: model, rig, animation, petting reactions, growth. CONTRACT (other scenes code against this;
// keep signatures stable).
//
//   import { createDog3D, ACTIONS } from '../dog3d/dog3d.js';
//   const d3 = createDog3D(dog, { now: game.now() });   // dog = save object from state.js
//   scene.add(d3.root);                                  // root sits on the ground; the dog faces local +Z
//
// Each frame:  d3.update(dt, game.now())   (re-checks growth stage, coat, accessory, dirt and rebuilds if needed)
// Movement is owned by the scene: move/rotate d3.root yourself and tell the dog how fast it is going:
//   d3.setSpeed(metresPerSecond)   blends idle -> walk -> trot -> gallop (legs never skate if you pass the real speed)
//   d3.setTurn(radPerSecond)       optional: body/spine leans into turns
// Behaviour:
//   d3.setAction(name, { loop = true, speed = 1, hold = false })  name in ACTIONS:
//      stand sit lie sleep beg roll belly jump eat drink shake spin playdead bow dig sniff scratch shakeoff paw
//      'roll','spin','jump','shakeoff','scratch' are one-shots (d3.actionDone becomes true; then returns to the base pose)
//   d3.action, d3.actionDone
//   d3.lookAt(worldVec3 | null)    head + eyes track a point (finger, toy, person, camera)
//   d3.setExpression(name)         happy neutral sad excited sleepy curious blissful
//   d3.setWag(0..1) d3.setPanting(0..1) d3.setDirty(0..1)
//   d3.pet(hit | null)             hit = { point: worldVec3, region } while a finger strokes the dog; null when it lifts.
//                                  The dog leans into the hand, closes its eyes, ears soften, tail goes, leg kicks on belly rubs.
//                                  It stays on its feet. hit.roll = true: after a while of petting, a dog that isn't going
//                                  anywhere may roll over for its belly by itself (the home room decides that on its own).
//   d3.tipped, d3.onBack          on its side or back right now (it can't walk like that); settled belly up
//   d3.bark() d3.yawn() d3.sneeze() small overlay reactions (no sound: the scene plays audio)
// Picking:
//   d3.hitMeshes                   array to pass to gfx.pick(p, d3.hitMeshes)
//   d3.regionAt(intersection)      -> 'head' | 'chin' | 'ears' | 'back' | 'belly' | 'chest' | 'tail' | 'body'
// Anchors (world space, live): d3.anchor('head'|'mouth'|'nose'|'tail'|'back'|'collar'|'pawL'|'pawR', outVec3) -> outVec3
//   ('leash': the back of the collar, where a lead clips on; also 'belly' 'chin' 'chest' 'pawHL' 'pawHR' 'rump': they ride on the bones, so after a roll 'belly' is on the upturned belly)
//   d3.holdItem(object3D | null)   attach a toy/ball/disc to the mouth
// Size: d3.height (shoulder height in metres, grows puppy -> adult, seniors stoop a little), d3.length
// d3.dispose()
//
// Scale: 1 unit = 1 m. Adult retriever ~0.58 m at the shoulder; a corgi puppy ~0.15 m.
//
// ADDITIONS (optional, backwards compatible):
//   createDog3D(dog, { now, lod = 0 | 1, idle = true, accessory, headwear, shadows = true })
//      lod 1 = lighter mesh (~60% triangles) for crowds / far dogs. accessory/headwear override the dog's worn items
//      (null = none). gear = true also shows special-needs gear (glasses, patch, cone, wheel cart). idle = personality-driven idle fidgets while standing still (glance, sniff, sit, scratch, yawn...).
//   d3.setIdle(bool)               turn idle fidgets on/off (e.g. during scripted moments)
//   d3.setLod(0|1)                 rebuild at another detail level
//   d3.chew(0..1)                  jaw chewing amount (eating from the hand)
//   d3.meshes                      visible meshes (body, eyes, highlights, accessories) e.g. for outlines/layers
//   d3.info                        { tris, buildMs, bones, lod } for debugging budgets
//   d3.expression, d3.petting      current expression name; current pet weight 0..1 (eased)
//   d3.headLocal(outVec3)          head position in dog (root) space
//   d3.bowlReach()                 how far (m) ahead of its paws' centre the mouth is while it eats or drinks
//   d3.restAnchor(name, outVec3)   an anchor's position in the rest (bind) pose, dog space: stable, for framing
// Notes: the dog keeps itself out of the floor (root y = floor) and rests rump + chest on it when lying / on its back;
// fast wags draw a soft motion-blur fan (one extra small draw call per dog, only while wagging hard).
//   ACTIONS, EXPRESSIONS, REGIONS  lists
// ADDITIONS (training, optional, backwards compatible):
//   ACTIONS also has 'highfive' (sits tall, one paw held up high) and 'crawl' (belly crawl: lie low and shuffle; move
//      the root yourself and pass the speed to setSpeed). Walking backwards needs no action: setSpeed(-v) on 'stand'.
//   d3.setAction('shake'|'paw'|'highfive', { side: 'L' | 'R' })   which front paw comes up (default left)
//   d3.setAction('playdead'|'roll', { side: 'R' })  mirrored: flops onto / rolls over the other side (default as before)
//   d3.setMix(name | null, u)      hold the current pose part-way (u 0..1) toward another action's pose (lures: the rear
//                                  sinks as the treat rises). Cleared with null; setAction blends on from wherever it was.
//   d3.setPosture({ fwd, up, crouch, tilt, side } | null)   small additive body offsets on top of any action:
//      fwd -1..1 weight shifts forward / back over planted feet, up -1..1 neck stretches up / dips, crouch 0..1 body
//      sinks and hind legs coil (before a jump), tilt head tilt (rad), side body roll (rad).
// Files: params.js (breed + age -> dimensions/palette), sdf.js (smooth body surface), model.js (geometry + skeleton),
// rig.js (FK/IK), anim.js (actions, gaits, blending), face.js (expressions), petting.js, accessories.js, materials.js.
import { gfx, THREE } from '../gfx/gfx.js';
import { params3 } from './params.js';
import { buildModel, makeBones, TAIL_NT } from './model.js';
import { Rig } from './rig.js';
import { Animator, ONE_SHOTS } from './anim.js';
import { Face, EXPR } from './face.js';
import { Petting, REGIONS } from './petting.js';
import { buildAccessories } from './accessories.js';
import { fitNeck } from './neckfit.js';
import { hasSculpt, buildSculpt } from './sculpt.js';
import { createContact } from './contact.js';
import { coatUniforms, coatMaterial, ballMaterial } from './coat3d.js';
import { makeFurMaterial, eyeMaterial, eyeUniforms, highlightMaterial, proxyMaterial } from './materials.js';

export const ACTIONS = ['stand', 'sit', 'lie', 'sleep', 'beg', 'roll', 'belly', 'jump', 'eat', 'drink', 'shake', 'spin',
  'playdead', 'bow', 'dig', 'sniff', 'scratch', 'shakeoff', 'paw', 'highfive', 'crawl'];
export const EXPRESSIONS = ['happy', 'neutral', 'sad', 'excited', 'sleepy', 'curious', 'blissful'];
export { REGIONS };

const TAU = Math.PI * 2;
const BOWL_NOSE_Y = 0.08; // eat / drink: nose height (m) the head-down pose settles at (bowls are ~8 cm tall)
// ease the head-down amount until the nose (now at height ny) sits just inside the rim
const toBowl = (as, ny, L, dt) => { as.bowlK = clamp((as.bowlK ?? 0.95) + (ny - BOWL_NOSE_Y) / L.withers * Math.min(dt, 0.1) * 5, 0.3, 1.6); };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------- geometry cache (shared between dogs with the same look; ref-counted) ----------
const cache = new Map();
function getModel(D, sculpt) {
  const key = (sculpt ? 'sculpt|' : '') + D.key;
  let e = cache.get(key);
  if (!e) { e = { m: sculpt ? buildSculpt(D) : buildModel(D), refs: 0 }; cache.set(key, e); }
  e.refs++;
  return e;
}
function releaseModel(e) {
  if (--e.refs > 0) return;
  // keep a few unused models around (gallery flips back and forth)
  e.idle = performance.now();
  const unused = [...cache.entries()].filter(([, v]) => v.refs <= 0).sort((a, b) => a[1].idle - b[1].idle);
  while (unused.length > 6) { const [k, v] = unused.shift(); v.m.geo.dispose(); v.m.eyeGeo.dispose(); if (v.m.hlGeo) v.m.hlGeo.dispose(); if (v.m.shell) v.m.shell.dispose(); cache.delete(k); }
}

// Sculpted dogs draw as much as their size on screen deserves: fewer triangles and fewer fur layers when small or when
// the phone is struggling. Each dog has its own view of the shared arrays, so two dogs of one litter can differ.
function ownGeo(g) { const o = g.isInstancedBufferGeometry ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setIndex(g.index); o.boundingSphere = g.boundingSphere; o.boundingBox = g.boundingBox; return o; }
const _dp = new THREE.Vector3();
// (frees what belongs to this dog alone: the arrays it shares with others of its breed stay on the graphics chip)
function freeOwn(g, fur) { for (const k in g.attributes) if (g.attributes[k] !== fur) g.deleteAttribute(k); g.setIndex(null); g.dispose(); }
// All dogs of a frame share one triangle allowance: what the rest of the picture leaves free. The smallest give way first.
const herd = { frame: -1, seen: [], drawn: 0 }, MOST = 110000, _vp = new THREE.Vector4();
const furCost = (h) => h.n * h.M.furIdx[h.lv].count / 3, skinCost = (h) => h.passes * h.M.idx[h.lv].count / 3;
function shareOut() {
  const all = herd.seen, free = Math.max(24000, MOST - Math.max(0, gfx.stats.tris - herd.drawn)); let fit = 1; herd.drawn = 0; herd.seen = [];
  for (;;) {
    let skin = 0, fur = 0; for (const h of all) { skin += skinCost(h); fur += furCost(h); }
    fit = Math.min(1, Math.max(0.1, (free - skin) / Math.max(1, fur))); if (fit > 0.55) break;
    const least = all.reduce((m, h) => (h.lv < 2 && (!m || h.lv < m.lv || (h.lv === m.lv && h.f < m.f)) ? h : m), null); if (!least) break; least.lv++;
  }
  for (const h of all) { h.n = Math.max(2, Math.floor(h.n * fit)); h.got = herd.frame; }
}
function detail(body, hair, M, U, D) {
  const thick = D.fur !== 'short', gb = body.geometry, gh = hair.geometry, me = { M, f: 0, n: 2, lv: 1, passes: body.castShadow ? 2 : 1, got: -9 }; let lv = 0;
  if (M.idx[1]) { gb.setIndex(M.idx[1]); gh.setIndex(M.furIdx[1]); }                                      // (its very first frame is drawn before it knows its size)
  hair.onBeforeRender = (r, s, cam) => {
    if (!cam.isPerspectiveCamera) return;
    if (herd.frame !== gfx.frame) { shareOut(); herd.frame = gfx.frame; }
    const d = _dp.setFromMatrixPosition(body.matrixWorld).distanceTo(cam.getWorldPosition(_dp2)), part = r.getCurrentViewport(_vp).w / Math.max(1, r.domElement.height); // (part: a small window shows a small dog)
    const f = M.L.withers * cam.projectionMatrix.elements[5] / Math.max(0.05, d) * 0.5 * Math.min(1, part);                                                             // height on screen, 1 = full
    const q = gfx.quality < 1 && !gfx.still ? 0.6 : 1, hairs = Math.max(2, Math.round((thick ? 10 : 6) * Math.min(1, 0.12 + f * 1.6) * q));
    lv = D.lod ? 1 : f * q > (lv ? 0.24 : 0.20) ? 0 : 1; if (f * q < 0.07) lv = 2;
    const known = me.got >= herd.frame - 1, n = gfx.still ? hairs : known ? me.n : 3, now = gfx.still ? lv : known ? me.lv : 2; // (new in the picture: starts light; a photograph is right at once)
    gh.instanceCount = n; U.uLayers.value = n;
    if (gb.index !== M.idx[now]) { gb.setIndex(M.idx[now]); gh.setIndex(M.furIdx[now]); }                 // (used from the next frame on)
    if (gfx.still || herd.seen.includes(me)) return;                                                      // (drawn in a second window: the first one counts)
    herd.drawn += me.passes * M.idx[now].count / 3 + n * M.furIdx[now].count / 3;
    me.f = f; me.lv = lv; me.n = hairs; herd.seen.push(me);
  };
}
const _dp2 = new THREE.Vector3();

let proxyGeo = null;
function proxySphere() { if (!proxyGeo) proxyGeo = new THREE.SphereGeometry(1, 10, 8); return proxyGeo; }

const _v = new THREE.Vector3(), _u = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const sm = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

// ---------- ground contact helpers ----------
const FLOOR_POSES = { belly: 1, playdead: 1, roll: 1, sleep: 1, lie: 1, crawl: 1 };
const FLOOR_TAGS = { rump: 0, waist: 0, thigh: 0, chest: 1, brisket: 1, shoulder: 1, neck: 1, ruff: 1, head: 2, cheek: 2, muzzle: 2, topknot: 2, chin: 2 };
// A sparse sample of body vertices (skin data copied) used to keep the dog out of the floor.
function floorSamples(M) {
  const G = M.geo, Lb = M.L.body, P = G.attributes.position.array, SI = G.attributes.skinIndex.array, SW = G.attributes.skinWeight.array;
  const pick = [], L = M.L, mid = L.sculpt ? (L.zC + L.zR) / 2 : 0;
  for (let i = 0; i < Lb.vcount; i++) {
    let g = FLOOR_TAGS[Lb.TAGS[Lb.vtag[i]]];
    if (L.sculpt && g < 2) g = P[i * 3 + 2] > L.N0[2] + 0.02 * L.H || Lb.TAGS[Lb.vtag[i]] === 'neck' ? 2 : P[i * 3 + 2] > mid ? 1 : 0; // (one skin runs from nape to tail here, so the halves go by place)
    if (L.sculpt && g === 2 && /head|cheek|muzzle|chin/.test(Lb.TAGS[Lb.vtag[i]])) g = 3; // (the head itself, without the neck)
    if (g !== undefined) pick.push(i, g);
  }
  const n = pick.length / 2, step = Math.max(1, Math.floor(n / 420)), cnt = Math.ceil(n / step);
  const out = { n: 0, p: new Float32Array(cnt * 3), b: new Uint16Array(cnt * 4), w: new Float32Array(cnt * 4), g: new Uint8Array(cnt), rest: M.rest, B: M.boneDefs.map(d => M.rest[d.name]) };
  for (let k = 0; k < n; k += step) {
    const i = pick[k * 2], j = out.n++;
    out.g[j] = pick[k * 2 + 1];
    for (let a = 0; a < 3; a++) out.p[j * 3 + a] = P[i * 3 + a];
    for (let a = 0; a < 4; a++) { out.b[j * 4 + a] = SI[i * 4 + a]; out.w[j * 4 + a] = SW[i * 4 + a]; }
  }
  let zm = 0; for (let j = 0; j < out.n; j++) if (out.g[j] === 3) zm = Math.max(zm, out.p[j * 3 + 2]);
  out.tipZ = L.sculpt ? L.N1[2] + 0.6 * (zm - L.N1[2]) : 1e9; // (the front of the muzzle)
  // the lowest point of each hanging ear, seen from the joint that carries it
  if (L.sculpt && !/prick|tipped|fold/.test(L.earType)) out.ears = ['earL1', 'earR1'].map(name => {
    const b = M.boneDefs.findIndex(d => d.name === name), r = M.rest[name], tip = [0, 0, 0];
    for (let i = 0; i < P.length / 3; i++) for (let a = 0; a < 4; a++) if (SI[i * 4 + a] === b && SW[i * 4 + a] > 0.5 && P[i * 3 + 1] - r[1] < tip[1]) for (let e = 0; e < 3; e++) tip[e] = P[i * 3 + e] - r[e];
    return { b, tip };
  });
  out.res = { all: 0, head: 0, front: 0, rear: 0, zf: 0, zr: 0 };
  return out;
}
function floorMeasure(F, rig, under = null) { // (under: the height of whatever lies beneath a point of the head, such as a front leg)
  const mm = rig.mm, R = F.res;
  let all = 1e9, hd = 1e9, tip = 1e9, fr = 1e9, re = 1e9, zf = 0, zr = 0;
  for (let j = 0; j < F.n; j++) {
    const px = F.p[j * 3], py = F.p[j * 3 + 1], pz = F.p[j * 3 + 2];
    let y = 0, z = 0;
    for (let a = 0; a < 4; a++) {
      const w = F.w[j * 4 + a]; if (w <= 0) continue;
      const bi = F.b[j * 4 + a], e = mm[bi].elements, r = F.B[bi];
      const lx = px - r[0], ly = py - r[1], lz = pz - r[2];
      y += w * (e[1] * lx + e[5] * ly + e[9] * lz + e[13]);
      z += w * (e[2] * lx + e[6] * ly + e[10] * lz + e[14]);
    }
    if (y < all) all = y;
    const g = F.g[j];
    if (g === 0) { if (y < re) { re = y; zr = z; } }
    else if (g === 1) { if (y < fr) { fr = y; zf = z; } } else if (g === 3) {
      if (under) {
        let x = 0; for (let a = 0; a < 4; a++) { const w = F.w[j * 4 + a]; if (w <= 0) continue; const bi = F.b[j * 4 + a], e = mm[bi].elements, r = F.B[bi]; x += w * (e[0] * (px - r[0]) + e[4] * (py - r[1]) + e[8] * (pz - r[2]) + e[12]); }
        y -= under(_u.set(x, y, z)); if (pz > F.tipZ && y < tip) tip = y;
      }
      if (y < hd) hd = y;
    }
  }
  R.all = all; R.head = hd; R.tip = tip; R.front = fr; R.rear = re; R.zf = zf; R.zr = zr;
  return R;
}

// ---------- tail vs body / floor ----------
// A simple collision model for the tail: ellipsoids for rump, waist and chest, capsules for the legs (all riding on
// their bones) and the floor plane. After the carriage, wag and springs are applied, the tail chain is walked from the
// root: each joint's child (and the middle of the segment) is pushed out of every collider by the tail's own radius,
// and the bone is turned toward the pushed point, so the tail slides over the back, hangs along the thighs and lies
// on the floor instead of passing through them. The root itself stays buried in the rump.
function tailColliders(M, D, rig) {
  const L = M.L, B = M.B, sc = D.sc, lr = D.legR * sc, pw = D.paw * sc;
  const fur = D.fur === 'long' ? 1.1 : D.fur === 'plush' ? 1.07 : D.fur === 'curly' ? 1.06 : 1.03;
  const E = [], C = [];
  const lerp = (a, b, t) => a + (b - a) * t;
  // (radii a touch over the SDF primitives: the smooth union bulges between them, and fur stands off the skin)
  E.push({ b: B.pelvis, c: [0, L.yR, L.zR], r: [L.rRx * fur, L.rRy * fur, L.rRz], root: 1 });
  E.push({ b: B.spine1, c: [0, lerp(L.yR, L.yc, 0.5) + 0.004 * sc, (L.zR + L.zC) / 2], r: [(L.rRx + L.cRx) / 2 * 0.9 * fur * 1.06, (L.rRy + L.cRy) / 2 * 0.88 * fur * 1.06, Math.max(0.06 * sc, (L.zC - L.zR) * 0.42) * 1.05] });
  E.push({ b: B.spine2, c: [0, L.yc, L.zC], r: [L.cRx * fur * 1.04, L.cRy * fur * 1.04, L.cRz * fur * 1.04] });
  if (D.look.fluffBum) E.push({ b: B.pelvis, c: [0, L.yR + 0.005 * sc, L.zR - L.rRz * 0.55], r: [L.rRx * 0.9, L.rRy * 0.85, L.rRz * 0.62], root: 1 });
  for (const [i, s] of ['L', 'R'].entries()) {
    const h = L.hind[i], f = L.front[i];
    C.push({ b: B['thigh' + s], a: h.H, e: h.K, r: lr * 1.8 * fur, thigh: 1 });
    C.push({ b: B['shin' + s], a: h.K, e: h.Hk, r: lr * 1.12 * fur });
    C.push({ b: B['meta' + s], a: h.Hk, e: h.A, r: lr * 0.88 * fur });
    C.push({ b: B['pawH' + s], a: h.Pc, e: h.Pc, r: pw * 0.85 });
    C.push({ b: B['arm' + s], a: f.S, e: f.E, r: lr * 1.4 * fur });
    C.push({ b: B['fore' + s], a: f.E, e: f.W, r: lr * 1.02 * fur });
    C.push({ b: B['paw' + s], a: f.Pc, e: f.Pc, r: pw * 0.85 });
  }
  const bonesUsed = [...new Set([...E.map(e => e.b), ...C.map(c => c.b)])];
  const inv = {}; for (const b of bonesUsed) inv[b] = new THREE.Matrix4();
  for (const c of C) { c.A = new THREE.Vector3(); c.Bv = new THREE.Vector3(); }
  const NT = L.NT, rs = L.tailR ? L.tailR.r : null, rm = L.tailR ? L.tailR.rMax : null;
  // (a feathered plume's long fringe is soft hair: it may brush the thighs, so its core radius counts for less there,
  // and the plume hangs low behind the hocks instead of being shoved up over the rump)
  const kR = (D.tailType === 'plume' && D.fur === 'long' && !L.tailCurly) || L.sculpt ? 0.5 : 1; // (sculpted dogs: the root swells into the croup, so only the core counts)
  const rad = [], radF = []; for (let i = 0; i <= NT; i++) { rad.push((rs ? rs[i] : D.tailR0) * sc * kR); radF.push((rm ? rm[i] : D.tailR0 * 1.2) * sc); }
  const tip = new THREE.Vector3(...L.tailDir).multiplyScalar(L.tLen / NT);
  return { E, C, bonesUsed, inv, rad, radF, tip, rest: M.rest, B, n: NT, ids: rig.tail, stub: D.tailType === 'stub', curly: !!(L.tailCurly || L.tailTight) };
}
const _tp = new THREE.Vector3(), _tq = new THREE.Vector3(), _tj = new THREE.Vector3(), _tc = new THREE.Vector3(), _td0 = new THREE.Vector3(), _td = new THREE.Vector3();
const _tcp = new THREE.Vector3(), _tqa = new THREE.Quaternion(), _tqb = new THREE.Quaternion(), _tm = new THREE.Matrix4();
// push point p (model space) out of the colliders; r = tail radius there; g = 0..1 how far from the root (the
// buried root is allowed inside the rump). Returns true if p moved.
// soft contact: distances below lim + e ease onto lim (never below it) with matching slope, so a tail sweeping into
// a thigh or onto the floor bends smoothly instead of kinking / popping
const SOFT_E = 0.22;
const softOut = (d, lim, e) => (d >= lim + e ? d : lim + e * Math.exp((d - lim) / e - 1));
function tailPush(T, mm, p, r, g, skipRoot, rf) {
  let moved = false;
  for (const e of T.E) {
    if (e.root && skipRoot) continue;
    const rr = r * (e.root ? g : 1);
    const rest = T.rest_[e.b];
    _tq.copy(p).applyMatrix4(T.inv[e.b]);
    const dx = _tq.x + rest[0] - e.c[0], dy = _tq.y + rest[1] - e.c[1], dz = _tq.z + rest[2] - e.c[2];
    const ax = e.r[0] + rr, ay = e.r[1] + rr, az = e.r[2] + rr;
    const f = Math.sqrt(dx * dx / (ax * ax) + dy * dy / (ay * ay) + dz * dz / (az * az));
    if (f >= 1 + SOFT_E || f < 1e-6) continue;
    const k = softOut(f, 1, SOFT_E) / f;
    _tq.set(e.c[0] + dx * k - rest[0], e.c[1] + dy * k - rest[1], e.c[2] + dz * k - rest[2]).applyMatrix4(mm[e.b]);
    p.copy(_tq); moved = true;
  }
  for (const c of T.C) {
    const R = c.r + r * (c.thigh ? 0.85 + 0.15 * g : 1);
    _tcp.copy(c.Bv).sub(c.A);
    const l2 = _tcp.lengthSq();
    const t = l2 > 1e-10 ? clamp(_tq.copy(p).sub(c.A).dot(_tcp) / l2, 0, 1) : 0;
    _tcp.multiplyScalar(t).add(c.A);
    _tq.copy(p).sub(_tcp);
    const d = _tq.length(), eps = r * 0.6;
    if (d >= R + eps) continue;
    if (d < 1e-6) _tq.set(0, 1, 0); else _tq.multiplyScalar(1 / d);
    p.copy(_tcp).addScaledVector(_tq, softOut(d, R, eps)); moved = true;
  }
  const fe = r * 0.5;
  if (p.y < rf + fe) { p.y = softOut(p.y, rf, fe); moved = true; }
  return moved;
}
// A closed curl is kept closed: instead of unrolling joint by joint where it meets the back, the whole curl is
// turned at the root (a rigid rotation) until it rests on the coat; the per-joint pass then only mops up leftovers.
const _cs = new THREE.Vector3(), _cr = new THREE.Vector3(), _cc = new THREE.Vector3(), _ca = new THREE.Vector3(), _cq = new THREE.Quaternion();
function refreshChain(rig, mm, bs, ids, from, n) {
  for (let k = from; k < n; k++) {
    const b = bs[ids[k]];
    _tm.compose(b.position, b.quaternion, b.scale);
    mm[ids[k]].multiplyMatrices(mm[rig.parent[ids[k]]], _tm);
  }
}
function curlClear(T, rig, mm, bs, ids, n) {
  const b0 = ids[0];
  for (let it = 0; it < 10; it++) {
    _cr.setFromMatrixPosition(mm[b0]);
    _ca.set(0, 0, 0); let wsum = 0;
    for (let h = 2; h <= 2 * n; h++) {
      // joints and segment middles from the second joint on (the root stays buried in the rump: it must not
      // count as a contact, or the coil would be swung away from the body forever)
      const i = h >> 1, f = (h & 1) * 0.5;
      if (i < n) _tp.setFromMatrixPosition(mm[ids[i]]); else _tp.copy(T.tip).applyMatrix4(mm[ids[n - 1]]);
      if (f) { if (i + 1 < n) _cs.setFromMatrixPosition(mm[ids[i + 1]]); else _cs.copy(T.tip).applyMatrix4(mm[ids[n - 1]]); if (i >= n) continue; _tp.lerp(_cs, f); }
      _cs.copy(_tp);
      const ri = Math.min(n, i + f), r = (T.rad[Math.floor(ri)] + (T.rad[Math.ceil(ri)] - T.rad[Math.floor(ri)]) * f) * 0.95, rf = T.radF[Math.floor(ri)] + 0.002;
      if (!tailPush(T, mm, _tp, r, ri >= 2 ? 1 : 0.5, false, rf)) continue;
      // rotation (about the root) that carries this joint toward its pushed-out spot
      _cc.copy(_cs).sub(_cr); const l2 = _cc.lengthSq(); if (l2 < 1e-8) continue;
      _tq.copy(_tp).sub(_cs);
      _ca.addScaledVector(_cc.cross(_tq), 1 / l2); wsum++;
    }
    if (!wsum) break;
    _ca.multiplyScalar(1 / wsum); // (average rotation vector: small steps, so it settles at the nearest resting place)
    const ang = Math.min(0.25, _ca.length()); if (ang < 1e-4) break;
    _cq.setFromAxisAngle(_ca.normalize(), ang);
    // model-space delta -> bone 0's local rotation (same as the per-joint pass)
    rig.modelQuat(rig.parent[b0], _tqb);
    _cq.premultiply(_tqb.clone().invert()).multiply(_tqb);
    bs[b0].quaternion.premultiply(_cq);
    refreshChain(rig, mm, bs, ids, 0, n);
  }
}
function tailSolve(I) {
  const T = I.tcol, rig = I.rig, mm = rig.mm, bs = rig.bones, ids = T && T.ids, n = ids ? ids.length : 0;
  if (!T || !n || T.stub) return; // (a stub is part of the rump surface: nothing to collide)
  T.rest_ = T.rest_ || T.bonesUsed.reduce((o, b) => (o[b] = I.M.rest[I.M.boneDefs[b].name], o), {});
  for (const b of T.bonesUsed) T.inv[b].copy(mm[b]).invert();
  for (const c of T.C) {
    const r = T.rest_[c.b];
    c.A.set(c.a[0] - r[0], c.a[1] - r[1], c.a[2] - r[2]).applyMatrix4(mm[c.b]);
    c.Bv.set(c.e[0] - r[0], c.e[1] - r[1], c.e[2] - r[2]).applyMatrix4(mm[c.b]);
  }
  if (T.curly) curlClear(T, rig, mm, bs, ids, n);
  for (let i = 0; i < n; i++) {
    // (a coil turns as a whole, in curlClear: its own shape is never unrolled; only the root joints may still flex a
    // little where the coil leaves the rump, which turns the rest of the coil rigidly with them)
    if (T.curly && i > 2) { curlClear(T, rig, mm, bs, ids, n); break; }
    const bi = ids[i];
    _tj.setFromMatrixPosition(mm[bi]);
    if (i < n - 1) _tc.copy(bs[ids[i + 1]].position).applyMatrix4(mm[bi]); else _tc.copy(T.tip).applyMatrix4(mm[bi]);
    _td0.copy(_tc).sub(_tj); const len = _td0.length(); if (len < 1e-6) continue;
    _td0.multiplyScalar(1 / len); _td.copy(_td0);
    let any = false;
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const s of [0.5, 1]) {
        const g = sm((i + s) / 3);
        _tp.copy(_tj).addScaledVector(_td, len * s);
        const r = (T.rad[i] + (T.rad[i + 1] - T.rad[i]) * s) * 0.8; // (the fluffy outside may press into the coat a little)
        const rf = T.radF[i] + (T.radF[i + 1] - T.radF[i]) * s + 0.002 + (T.lift || 0) * sm((i + s) / (n * 0.5));
        if (tailPush(T, mm, _tp, r, g, i === 0 && s < 1, rf)) {
          _tp.sub(_tj); const l = _tp.length();
          if (l > 1e-6) { _td.copy(_tp).multiplyScalar(1 / l); moved = true; any = true; }
        }
      }
      if (!moved) break;
    }
    if (!any) continue;
    // turn bone i (in model space) from the old to the new direction; then refresh the chain below it
    _tqa.setFromUnitVectors(_td0, _td);
    const pi = rig.parent[bi];
    rig.modelQuat(pi, _tqb);                         // parent model rotation
    const ql = bs[bi].quaternion;
    // local' = Pq^-1 * delta * Pq * local
    _tqa.premultiply(_tqb.clone().invert()).multiply(_tqb);
    ql.premultiply(_tqa);
    for (let k = i; k < n; k++) {
      const b = bs[ids[k]];
      _tm.compose(b.position, b.quaternion, b.scale);
      mm[ids[k]].multiplyMatrices(mm[rig.parent[ids[k]]], _tm);
    }
  }
}

const WAG_RANGE = { stub: 0.55, curl: 0.55, pom: 0.75, otter: 1.15, thin: 1.15, plume: 0.5 };
const TAIL_SIT = { sit: 1, beg: 1, shake: 1, paw: 1, scratch: 1, highfive: 1 }, TAIL_LIE = { lie: 1, sleep: 1, playdead: 1, crawl: 1 };
// Calm-motion tuning: tail wag speed cap, slow hip sway, body smoothing time constant.
const WAG_HZ_MAX = 4.2, SWAY_HZ = 1.1, BODY_TAU = 0.075;
// lighter smoothing where liveliness matters: head/neck (petting nuzzles) and the gait bob (stays in step with the legs)
const BODY_TAU_CH = { headY: 0.04, headP: 0.04, headR: 0.04, neckY: 0.045, neckP: 0.045, py: 0.025, pitch: 0.03 };
const BODY_CH = ['pitch', 'roll', 'yaw', 'px', 'py', 'pz', 'bend', 'arch', 'headY', 'headP', 'headR', 'neckY', 'neckP'];
const ANG_CH = new Set(['roll', 'yaw']);

export function createDog3D(dog, opts = {}) {
  const root = new THREE.Group();
  root.name = 'dog3d';
  // the sculpted model (sculpt.js) wherever its file is loaded; opts.sculpt = false asks for the older code-built one
  const sculpt = opts.sculpt !== false && hasSculpt(dog.breed), coatU = sculpt ? coatUniforms() : null;
  const furMat = sculpt ? coatMaterial(coatU, false) : makeFurMaterial(), hairMat = sculpt ? coatMaterial(coatU, true) : null;
  if (sculpt) furMat.userData.u = coatU;
  const contact = sculpt && opts.shadows !== false ? createContact(root) : null;
  const eyeU = eyeUniforms(), hlMat = highlightMaterial(eyeU);
  const st = {
    lod: opts.lod || 0, idle: opts.idle !== false, now: opts.now ?? Date.now(),
    speed: 0, turn: 0, wagSet: null, dirtSet: null, look: null, lookV: new THREE.Vector3(), held: null, chew: 0,
    headY: 0, headP: 0, wagPh: Math.random() * 6, checkT: 0, acc: opts,
    glance: null, idleT: 2 + Math.random() * 3,
  };
  let inst = null;
  const anim0 = { pers: dog.personality };
  // tail motion-blur ribbon: rows = recent frames, columns = tail joints (dynamic, one small draw call)
  const tailBlur = (() => {
    const H = 5, n = TAIL_NT, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(H * n * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(H * n * 4), 4));
    const idx = [];
    for (let r = 0; r < H - 1; r++) for (let j = 0; j < n - 1; j++) { const a = r * n + j; idx.push(a, a + 1, a + n + 1, a, a + n + 1, a + n); }
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat); mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 2;
    root.add(mesh);
    return { geo, mat, mesh, w: 0, hist: Array.from({ length: H }, () => new Float32Array(n * 3)) };
  })();
  let animator = null, face = null;
  const pet = new Petting();
  const sec = { ear: [{ x: 0, z: 0, vx: 0, vz: 0 }, { x: 0, z: 0, vx: 0, vz: 0 }], tail: [], hp: null, hv: new THREE.Vector3(), ha: new THREE.Vector3(),
    pp: null, pv: new THREE.Vector3(), pa: new THREE.Vector3() };

  function wornKey() { return String(opts.headwear !== undefined ? opts.headwear : dog.headwear) + '|' + String(opts.accessory !== undefined ? opts.accessory : dog.accessory); }

  function build(now) {
    const t0 = performance.now();
    const D0 = params3(dog, now, st.lod);
    const entry = getModel(D0, sculpt);
    const M = entry.m, D = M.D || D0;
    const bones = makeBones(M);
    const body = new THREE.SkinnedMesh(sculpt ? ownGeo(M.geo) : M.geo, furMat);
    body.add(bones[0]);
    body.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(bones);
    body.bind(skeleton, new THREE.Matrix4());
    body.castShadow = opts.shadows !== false; body.receiveShadow = false; body.frustumCulled = false;
    body.userData.region = 'body';
    const eyeM = sculpt ? ballMaterial(D.eyeColor, D.sen) : eyeMaterial(D.eyeColor, D.sen, eyeU);
    for (let i = 0; i < 2; i++) { eyeU.uLidUp.value[i].fromArray(M.L.lidCol[i][0]); eyeU.uLidDn.value[i].fromArray(M.L.lidCol[i][1]); }
    const eyes = new THREE.SkinnedMesh(M.eyeGeo, eyeM.material); eyes.bind(skeleton, body.bindMatrix); eyes.frustumCulled = false;
    const hl = new THREE.SkinnedMesh(sculpt ? ownGeo(M.shell) : M.hlGeo, sculpt ? hairMat : hlMat); hl.bind(skeleton, body.bindMatrix); hl.frustumCulled = false; // (sculpted dogs: the fur layers)
    if (sculpt) detail(body, hl, M, coatU, D);
    root.add(body, eyes, hl);
    furMat.userData.u.uScale.value = D.sc;
    if (sculpt) furMat.userData.u.uPhil.value.fromArray(M.L.phil), furMat.userData.u.uNose.value.fromArray(M.L.noseP), furMat.userData.u.uNoseC.value.setRGB(...M.L.noseC, THREE.LinearSRGBColorSpace), furMat.userData.u.uCurl.value = M.L.curl, furMat.userData.u.uLidK.value = M.L.lidK, furMat.userData.u.uBlaze.value = M.L.blaze, furMat.userData.u.uSadC.value.setRGB(...M.L.sadC, THREE.LinearSRGBColorSpace), furMat.userData.u.uSheen.value = M.L.sheen, furMat.userData.u.uSmile.value.set(M.L.smile[0], M.L.smile[1], M.L.smile[2] - M.L.smile[0], M.L.smile[3]), furMat.userData.u.uSmileB.value = M.L.smile[4], furMat.userData.u.uJaw.value = M.B.jaw, furMat.userData.u.uHead.value.fromArray(M.L.headP), furMat.userData.u.uEyeP.value.fromArray(M.L.eyeP), furMat.userData.u.uCell.value = 185 / M.L.withers, coatU.uLidB.value.set(M.B.lidUL, M.B.lidUR, 0, 0), coatU.uEyeF.value.set(...M.L.eyes[0].f, M.B.head);
    if (sculpt) furMat.userData.u.uMud.value.set(M.L.front[0].E[1] / D.sc * 1.1, M.L.yc / D.sc, M.L.cRy / D.sc, 0);
    else { const fu = furMat.userData.u; M.L.eyes.forEach((e, i) => { fu.uEyeC.value[i].fromArray(e.c); fu.uEyeX.value[i].fromArray(e.x); fu.uEyeY.value[i].fromArray(e.y); fu.uEyeF.value[i].fromArray(e.f); }); fu.uRe.value = M.L.re; fu.uMud.value.set(M.L.front[0].E[1] / D.sc * 1.1, M.L.yc / D.sc, M.L.cRy / D.sc, 0); }
    const rig = new Rig(M, bones, D.pp);
    // picking proxies (invisible, cheap)
    const L = M.L, rest = M.rest, B = M.B;
    const proxies = [];
    const prox = (boneName, c, r, kind, region) => {
      const m = new THREE.Mesh(proxySphere(), proxyMaterial());
      m.visible = false; m.scale.set(r[0], r[1], r[2]);
      const rp = rest[boneName]; m.position.set(c[0] - rp[0], c[1] - rp[1], c[2] - rp[2]);
      m.userData = { kind, region };
      bones[B[boneName]].add(m); proxies.push(m); return m;
    };
    const hR = L.hR;
    prox('head', L.Hc, [hR * 1.05, Math.max(hR, (L.headTop[1] - L.Hc[1]) * 1.06), hR * 1.05], 'head', 'head');
    prox('head', [(L.Mb[0] + L.Mt[0]) / 2, (L.Mb[1] + L.Mt[1]) / 2 - L.sR * 0.3, (L.Mb[2] + L.Mt[2]) / 2], [L.sR * 1.25, L.sR * 1.2, Math.max(L.sR, (L.Mt[2] - L.Mb[2]) / 2 + L.sR)], 'muzzle', 'head');
    for (const [i, e] of L.ears.entries()) { const mid = e.pts[Math.floor(e.pts.length / 2)]; prox('ear' + e.n + '0', mid, [hR * 0.35, hR * 0.45, hR * 0.35], 'ear', 'ears'); void i; }
    prox('ribs', [0, L.yc, L.zC], [L.cRx * 1.08, L.cRy * 1.08, L.cRz * 1.15], 'torso', 'back');
    prox('pelvis', [0, L.yR, (L.zR + L.zC) / 2 - (L.zC - L.zR) * 0.2], [L.rRx * 1.08, L.rRy * 1.08, (L.zC - L.zR) * 0.5 + L.rRz * 0.4], 'torso', 'back');
    { const nk = fitNeck(M), c = [0, 1, 2].map(k => (nk.at(0, nk.d0)[k] + nk.at(Math.PI, nk.d0)[k]) / 2); prox('neck1', c, [nk.R * 1.08, nk.R * 1.3, nk.R * 1.12], 'neck', 'chest'); }
    const tm = Math.floor(L.NT / 2);
    prox('tail' + tm, rest['tail' + tm], [L.tLen * 0.3 + 0.02, L.tLen * 0.3 + 0.02, L.tLen * 0.3 + 0.02], 'tail', 'tail');
    for (const s of ['L', 'R']) {
      prox('fore' + s, rest['fore' + s], [L.hR * 0.35, (rest['fore' + s][1] - rest['paw' + s][1]) * 0.6 + 0.01, L.hR * 0.35], 'leg', 'body');
      prox('shin' + s, rest['shin' + s], [L.hR * 0.38, (rest['shin' + s][1] - rest['pawH' + s][1]) * 0.6 + 0.01, L.hR * 0.38], 'leg', 'body');
    }
    // anchors
    const anchors = {}, anchorRest = {};
    const anc = (name, boneName, p) => { anchorRest[name] = [p[0], p[1], p[2]]; const o = new THREE.Object3D(); const rp = rest[boneName]; o.position.set(p[0] - rp[0], p[1] - rp[1], p[2] - rp[2]); bones[B[boneName]].add(o); anchors[name] = o; };
    anc('head', 'head', L.headTop);
    anc('mouth', 'jaw', [0, L.chin[1] + L.chinR[1] * 0.9, L.Mt[2] - L.sR * 0.05]);
    anc('nose', 'nose', L.noseTip);
    const tl = 'tail' + (L.NT - 1); const tr = rest[tl];
    anc('tail', tl, [tr[0] + L.tailDir[0] * L.tLen / L.NT, tr[1] + L.tailDir[1] * L.tLen / L.NT, tr[2] + L.tailDir[2] * L.tLen / L.NT]);
    anc('back', 'spine2', [0, L.yc + L.cRy * 0.98, (L.zC + L.zR) / 2]);
    { const nk = fitNeck(M), p = nk.at(0, nk.d0, 0.015 * L.withers); anc('collar', nk.boneAt(p, M.boneDefs), p); const q = nk.at(Math.PI, nk.d0, 0.02 * L.withers); anc('leash', nk.boneAt(q, M.boneDefs), q); }
    anc('belly', 'belly', [0, (L.yR + L.yc) / 2 - (L.rRy + L.cRy) / 2 * 0.9, (L.zR + L.zC) / 2 + (L.zC - L.zR) * 0.1]);
    anc('chin', 'jaw', [0, L.chin[1] - L.sR * 0.7, L.chin[2] - L.sR * 0.3]);
    anc('chest', 'spine3', L.chestFront);
    anc('rump', 'pelvis', [0, L.yR, L.zR - L.rRz]); // back end of the body (no tail): with the nose tip, the body's extent
    anc('pawL', 'pawL', L.front[0].Pc); anc('pawR', 'pawR', L.front[1].Pc);
    anc('pawHL', 'pawHL', L.hind[0].Pc); anc('pawHR', 'pawHR', L.hind[1].Pc);
    // accessories
    const acc = buildAccessories(dog, M, bones, skeleton, body.bindMatrix, { accessory: opts.accessory, headwear: opts.headwear, gear: opts.gear, parent: root });
    if (acc.fur) { body.geometry.setAttribute('furD', acc.fur); hl.geometry.setAttribute('furD', acc.fur); }
    inst = { D, entry, M, bones, skeleton, body, eyes, hl, eyeM, rig, proxies, anchors, anchorRest, acc, worn: wornKey(), coatKey: D.key, floor: floorSamples(M), tcol: tailColliders(M, D, rig) };
    if (!animator) { animator = new Animator(D, L, rest, dog.personality); face = new Face(animator.pers, D); }
    else { animator.setLayout(D, L, rest); face.D = D; }
    for (let i = sec.tail.length; i < L.NT; i++) sec.tail.push({ x: 0, y: 0, vx: 0, vy: 0 });
    { // blur colour follows the coat (tip colour for tipped tails)
      const c = tailBlur.geo.attributes.color.array, n = TAIL_NT, base = D.pal.base, tip = D.look.tailTip ? D.pal.acc : base;
      for (let q = 0; q < c.length / 4; q++) { const j = q % n, cc = j >= n - 2 ? tip : base; c[q * 4] = lin(cc[0] * 0.9); c[q * 4 + 1] = lin(cc[1] * 0.9); c[q * 4 + 2] = lin(cc[2] * 0.9); }
      tailBlur.geo.attributes.color.needsUpdate = true;
    }
    d3.height = L.withers * (1 - 0.04 * D.sen); d3.length = L.length;
    d3.hitMeshes.length = 0; d3.hitMeshes.push(...proxies);
    d3.meshes = [body, eyes, hl, ...acc.meshes];
    d3.info = { tris: L.tris, furTris: L.furTris || 0, buildMs: Math.round((performance.now() - t0) * 10) / 10, modelMs: Math.round(L.buildMs * 10) / 10, bones: bones.length, lod: st.lod, key: D.key };
    if (st.held) anchors.mouth.add(st.held);
    rig.fk();
  }
  function teardown() {
    if (!inst) return;
    if (st.held && st.held.parent) st.held.parent.remove(st.held);
    inst.acc.dispose();
    root.remove(inst.body, inst.eyes, inst.hl);
    inst.skeleton.dispose();
    if (sculpt) for (const m of [inst.body, inst.hl]) freeOwn(m.geometry, inst.acc.fur);
    inst.eyeM.release();
    releaseModel(inst.entry);
    inst = null;
  }

  const d3 = {
    root, dog, height: 0, length: 0, hitMeshes: [], meshes: [], info: null,
    get action() { return animator.action; },
    get actionDone() { return animator.done; },
    get expression() { return face.expr; },
    get petting() { return pet.w; },
    get tipped() { return Math.cos(animator.clean.roll) < 0.75; },
    get onBack() { return animator.eff === 'belly' && animator.blendK >= 1; },
    get onFloor() { return !!FLOOR_POSES[animator.eff]; },

    update(dt, now) {
      dt = Math.min(0.1, Math.max(0, dt || 0));
      if (now !== undefined) st.now = now;
      st.checkT -= dt;
      if (st.checkT <= 0) {
        st.checkT = 1;
        const D = params3(dog, st.now, st.lod);
        if (D.key !== inst.coatKey || wornKey() !== inst.worn) { teardown(); build(st.now); }
      }
      const I = inst, L = I.M.L, rig = I.rig;
      // dirt: explicit, or from the coat cleanliness need
      const dirt = st.dirtSet ?? (dog.needs ? clamp((62 - dog.needs.clean) / 50, 0, 1) : 0);
      furMat.userData.u.uDirt.value += (dirt - furMat.userData.u.uDirt.value) * Math.min(1, dt * 4);
      // idle personality
      if (this._bind) return; // debug: show the bind pose
      this._idle(dt);
      const P = animator.update(dt, st.speed, st.turn);
      if (st.posture) { // additive posture offsets (setPosture)
        const o = st.posture, h = L.withers, fw = o.fwd || 0, up = o.up || 0, cr = o.crouch || 0;
        P.pz += fw * 0.07 * h; P.pitch -= fw * 0.05; P.neckP -= fw * 0.08;
        P.neckP += up * 0.32; P.headP += up * 0.14; P.py += Math.max(0, up) * 0.025 * h; P.pitch += Math.max(0, up) * 0.06;
        P.py -= cr * 0.13 * h; P.pitch += cr * 0.05; P.earUp += 0.3 * cr; P.legs[2].hk += 0.5 * cr; P.legs[3].hk += 0.5 * cr;
        P.headR += o.tilt || 0; P.roll += o.side || 0;
      }
      // look target (scene lookAt, or idle glance)
      const hp = rig.modelPos(I.M.B.head, _v2);
      let ty = 0, tp = 0, has = false;
      if (st.look) {
        _v.copy(st.look); root.worldToLocal(_v); _v.sub(hp);
        ty = Math.atan2(_v.x, _v.z) - P.yaw; tp = Math.atan2(_v.y, Math.hypot(_v.x, _v.z)); has = true;
        ty = Math.atan2(Math.sin(ty), Math.cos(ty));
        if (Math.abs(ty) > 1.9) ty = Math.sign(ty) * 0.9; // (a point behind it: a glance over the shoulder, never a twist round)
      } else if (st.glance) { ty = st.glance.y; tp = st.glance.p; has = true; }
      const lookW = has ? (animator.eff === 'sleep' || animator.eff === 'playdead' ? 0 : animator.eff === 'belly' || animator.eff === 'roll' ? 0.3 : 1) : 0;
      const kh = 1 - Math.exp(-dt * 5);
      const wantY = clamp(ty, -1.1, 1.1) * lookW, wantP = clamp(tp, -0.6, 0.65) * lookW * (tp > 0 ? 1 - 0.45 * inst.D.sen : 1); // old dogs barely lift the head
      st.headY += (wantY - st.headY) * kh; st.headP += (wantP - st.headP) * kh;
      P.neckY += st.headY * 0.4; P.headY += st.headY * 0.6;
      P.neckP += st.headP * 0.35; P.headP += st.headP * 0.65;
      { // the head never turns more than ~80 degrees from the body, whatever adds up (pose, look, turning, spin)
        const tot = P.neckY + P.headY + 0.5 * P.bend, lim = animator.eff === 'spin' ? 2.2 : 1.4; // (chasing its tail: the head comes round with the curl)
        if (Math.abs(tot) > lim) { const ex = tot - Math.sign(tot) * lim, nh = Math.abs(P.neckY) + Math.abs(P.headY) || 1;
          P.neckY -= ex * Math.abs(P.neckY) / nh; P.headY -= ex * Math.abs(P.headY) / nh; }
      }
      // petting
      const pw = pet.update(dt, P, animator, { T: animator.T, L, rest: I.M.rest, headPos: [hp.x, hp.y, hp.z] }) || 0;
      // face
      face.update(dt, P, { T: animator.T, h: L.withers, petW: pw, eyeYaw: has ? clamp((wantY - st.headY) * 1.3, -0.5, 0.5) : 0, eyePitch: has ? clamp((wantP - st.headP) * 1.3, -0.35, 0.4) : 0, chew: st.chew * (0.2 + 0.2 * Math.sin(animator.T * TAU * 2.5)) });
      // holding a toy: jaw closes around it and the tongue stays inside the mouth (never pokes through the toy)
      if (st.held) { P.jaw = st.heldJaw || 0.28; if ("pant" in P) P.pant = 0; P.tongue = 0; if ('lap' in P) P.lap = 0; }
      { // eyelids + gaze (eye shader)
        const U = eyeU.uLid.value, G = eyeU.uGaze.value;
        if (sculpt) { const e = I.eyeM.uniforms; e.uGazeP.value = P.eyeP; coatU.uLidB.value.z = rig.eyes[0].shut; coatU.uLidB.value.w = rig.eyes[1].shut; coatU.uGrin.value = clamp((P.lipUp || 0) * 1.3, 0, 1); e.uLidEdge.value.set(rig.lidEdge(P.lidUL, P.lidDL), rig.lidEdge(P.lidUR, P.lidDR)); }
        U[0].set(P.lidUL, P.lidDL, P.browIn, 0); U[1].set(P.lidUR, P.lidDR, P.browIn, 0);
        G[0].set(P.eyeY, P.eyeP); G[1].set(P.eyeY, P.eyeP);
      }
      // while petted upright, never tip the head back so far that the face turns away from the person
      if (pw > 0.01 && !FLOOR_POSES[animator.eff]) {
        const up = P.pitch + P.neckP + P.headP, cap = sculpt ? 0.2 : 0.45; // world-ish nose-up angle (a sitting body is pitched up too)
        if (up > cap) { const ex = (up - cap) * pw; P.headP -= ex * 0.7; P.neckP -= ex * 0.3; }
      }
      // senior: lower head carriage
      const sen = I.D.sen;
      // senior: lower head carriage, a slight sag in the back, ears and tail carried lower
      if (sen) { P.neckP -= (sculpt ? 0.07 : 0.5) * sen; P.headP += (sculpt ? 0.01 : 0.14) * sen; P.arch -= (sculpt ? 0.06 : 0.42) * sen; P.py -= (sculpt ? 0.035 : 0.02) * L.withers * sen; P.earUp -= 0.3 * sen; P.tailUp -= (sculpt ? (I.D.look.tailCurl > 1.5 ? 1.5 : 0.3) : 0.45) * sen; P.tailCurl *= 1 - 0.4 * sen; }
      this._tailCarriage(dt, P);
      // wag
      let wagT = Math.max(st.wagSet ?? 0, face.wagExpr || 0, pw * 0.95);
      if (P.wag <= 0) wagT *= 0.05; else wagT = Math.max(wagT, P.wag > 0.35 ? P.wag : 0);
      // Wag strength and speed ease toward their targets (no sudden jumps), and the speed is capped well below
      // the old 8+ Hz so a happy wag reads as a sweep, not a buzz.
      const hzT = Math.min(I.D.tailType === 'plume' && !I.M.L.tailCurly ? 2.0 : WAG_HZ_MAX, // (a long heavy plume swings slower)
         (1.3 + 2.4 * wagT + 0.8 * pw * pw) * (P.wagHz > 2.3 ? Math.min(1.25, P.wagHz / 2.3) : 1) * (1 - 0.25 * sen));
      const kw = 1 - Math.exp(-dt * 2.5);
      st.wagS = (st.wagS ?? wagT) + (wagT - (st.wagS ?? wagT)) * kw;
      st.wagHzS = (st.wagHzS ?? hzT) + (hzT - (st.wagHzS ?? hzT)) * kw;
      const wag = st.wagS, wagHz = st.wagHzS;
      st.wagPh += wagHz * TAU * dt;
      st.swayPh = (st.swayPh || 0) + SWAY_HZ * TAU * dt;
      const amp = (0.08 + 0.6 * wag) * (1 + 0.45 * pw) * this._wagRange(P);
      // happy whole-body wiggle with the wag (strong while petted, reads from play distance)
      // A slow, gentle hip sway on its own clock (not locked to the tail), so the body never buzzes with the wag.
      // Hips go with the tail, but at half the wag rate (about 1-2 Hz) and only gently, so the dog reads as one happy
      // animal without the old buzz.
      const wig = wag * wag * (0.6 + 0.5 * pw), hip = Math.sin(st.wagPh * 0.5);
      P.bend += 0.06 * wig * hip; P.roll += 0.03 * wig * hip; P.yaw += 0.03 * wig * Math.sin(st.swayPh + Math.PI);
      // Low-pass the body channels so nothing can shake at high frequency (fast stroking, hand jitter, spring kicks).
      this._smoothBody(dt, P);
      // secondary motion
      this._secondary(dt, P, amp);
      for (let i = 0; i < 4; i++) { const g = (i < 2 ? L.front[i].W : L.hind[i - 2].A)[1] * 0.8, l = P.legs[i]; if (l.y < g) l.y = g; } // paws stay on top of the floor
      rig.frame(dt);
      rig.apply(P, sec);
      this._ground(P, rig, dt);
      if (!this._noTailSolve) tailSolve(inst);
      if (contact) contact.update(rig);
      if (animator.eff === 'eat' || animator.eff === 'drink') {
        // muzzle into the bowl, not the head
        const na = I.anchors.nose; na.updateWorldMatrix(true, false); root.updateWorldMatrix(true, false);
        toBowl(animator.st, root.worldToLocal(_v3.setFromMatrixPosition(na.matrixWorld)).y, L, dt);
      }
      this._eyesShut(P);
      // fast wags leave a soft motion-blur fan behind the tail
      this._blur(amp * wagHz * TAU * (P.wag <= 0 ? 0 : 1), rig);
      // charms
      I.acc.update(dt, sec.na);
    },

    // Pose-aware tail carriage (eased, so switching poses never pops): sitting, the tail comes out from under the
    // rump and lies along the floor beside the dog (a wag sweeps it there); lying, it rests curved round beside the
    // body; belly-up, it lies out behind between the hind legs. Tight curls stay curled (they rest on the back).
    // The collision pass (tailSolve) then keeps whatever carriage results out of the body and the floor.
    // Wag range by tail type: stubs and curls small (a closed curl only rocks; a pug's corkscrew just twitches), poms
    // small-medium, otter / thin / plume tails sweep wide. Sitting, a long tail sweeps a little less.
    _wagRange(P) {
      const D = inst.D, c = Math.abs(D.look.tailCurl || 0);
      let k = WAG_RANGE[D.tailType] ?? 1;
      if (inst.M.L.tailCurly || inst.M.L.tailTight) k = clamp(0.36 - 0.06 * (c - 2), 0.16, 0.36); // husky ~0.35, shiba ~0.23, pug ~0.2
      const w = st.tailW; if (w && k > 0.9) k *= 1 - 0.25 * w.sit;
      return k;
    },
    _tailCarriage(dt, P) {
      const A = animator, name = A.eff, D = inst.D;
      const w = st.tailW || (st.tailW = { sit: 0, lie: 0, belly: 0 });
      const k = 1 - Math.exp(-dt / 0.22);
      w.sit += ((TAIL_SIT[name] ? 1 : 0) - w.sit) * k;
      w.lie += ((TAIL_LIE[name] ? 1 : 0) - w.lie) * k;
      w.belly += ((name === 'belly' ? 1 : 0) - w.belly) * k;
      if (D.tailType === 'stub') return;
      // a long plume sitting is carried just off the floor (a soft lift toward the tip), not swept flat like a broom
      inst.tcol.lift = D.tailType === 'plume' && !inst.M.L.tailCurly ? w.sit * 0.035 * D.sc : 0;
      if (inst.M.L.tailCurly) return this._curlCarriage(P, name);
      if (D.tailType === 'plume') {
        // a sheepdog carries its plume low, with a gentle upward sweep at the tip: mood and play (bow, a happy
        // wag) lift it only a little, never up into a spike (sitting keeps the lift that follows the pitched body)
        const lk = D.look, cap = (lk.tailUp ?? 0) + 0.4 + (P.pitch > 0 ? 0.85 : 1) * P.pitch; // (rump up in a bow: lowered to match)
        if (P.tailUp > cap) P.tailUp = cap + 0.3 * Math.tanh((P.tailUp - cap) / 0.3) * 0.5;
        P.tailCurl = Math.min(P.tailCurl, (lk.tailCurl ?? 1) * (1.05 + 0.6 * Math.min(0, P.pitch)));
      }
      const curl = Math.min(1, Math.max(0, (Math.abs(D.look.tailCurl || 0) - 1.5) / 1.5)); // 0 = loose tail, 1 = tight curl
      const loose = 1 - curl;
      if (w.sit > 0.001) {
        const s = w.sit * loose;
        P.tailSide += 0.5 * s; P.tailCurl *= 1 - 0.55 * s; P.tailUp -= 0.15 * s;
      }
      if (w.lie > 0.001) { const s = w.lie * loose; P.tailSide += 0.25 * s; P.tailCurl *= 1 - 0.3 * s; P.tailUp -= 0.6 * w.lie * (1 - 0.6 * curl); }
      if (w.belly > 0.001) {
        // (rolled ~150 deg: body 'up' is world down, so a tail lifted in the body frame lies back along the floor)
        const s = w.belly;
        P.tailUp += (0.15 - P.tailUp) * s * loose; P.tailSide += (0.35 - P.tailSide) * s; P.tailCurl *= 1 - 0.5 * s * loose;
      }
    },

    // Tight curls (shiba, husky, pug) never uncurl: whatever the pose or mood asked of the tail, the coil keeps its
    // breed curl and is only turned as a unit at the root. The pose's own tail lift is not followed (that would swing
    // the coil into a post or a brush); instead the coil keeps riding on the back in the body frame (sitting, begging,
    // lying, on its side) and, belly-up or flopped, is laid over to one side so it rests pressed against the hip and
    // the floor. The collision pass then turns the whole coil (curlClear) until it rests on the coat / floor.
    _curlCarriage(P, name) {
      const D = inst.D, lk = D.look, w = st.tailW, sen = D.sen || 0;
      P.tailCurl = Math.max(Math.abs(P.tailCurl), Math.abs(lk.tailCurl) * (1 - 0.12 * sen)) * Math.sign(lk.tailCurl || 1);
      const base = (lk.tailUp ?? 0.8) - 0.25 * sen, s0 = lk.tailSide ?? 0.8;
      const fl = w.belly, lie = w.lie * (1 - fl), sit = w.sit * (1 - fl);
      // standing / moving: mood and action lift the coil a little (a happy shiba's curl sits higher), never to a post
      let up = base + clamp(P.tailUp - base, -0.35, 0.18) * (1 - Math.max(sit, lie, fl)), side = s0;
      // sitting / begging: the body is pitched up, so the coil is turned back by part of that pitch and stays on
      // the rump (resting against it) instead of rolling down behind onto the floor
      up += (base - 0.1 + 0.6 * Math.max(0, P.pitch) - up) * sit; side += 0.8 * sit;
      up += (base - 0.15 - up) * lie; side += 0.3 * lie;
      // belly-up: the back is on the floor, so the coil is turned down and over to lie flat on the floor by the hip
      up += (base - 0.8 - up) * fl; side += (s0 + 0.3 - side) * fl;
      P.tailUp = up; P.tailSide = side;
    },

    _smoothBody(dt, P) {
      const F = st.bodyF || (st.bodyF = {});
      for (const k of BODY_CH) {
        const a = 1 - Math.exp(-dt / (BODY_TAU_CH[k] || BODY_TAU));
        const v = P[k]; if (typeof v !== 'number' || !isFinite(v)) continue;
        if (F[k] === undefined || st.bodyReset) { F[k] = v; continue; }
        let d = v - F[k];
        if (ANG_CH.has(k)) d = Math.atan2(Math.sin(d), Math.cos(d)); // full spins/rolls wrap without unwinding
        F[k] += d * a; P[k] = ANG_CH.has(k) ? v - Math.atan2(Math.sin(v - F[k]), Math.cos(v - F[k])) : F[k];
      }
      st.bodyReset = false;
    },

    // Ground contact: CPU-skin a sparse set of torso/head vertices; nothing may sink below the floor, and in floor
    // poses (lying, on the back, rolling) the body is pitched and lowered so rump and chest both rest on the floor.
    _ground(P, rig, dt) {
      const A = animator, F = inst.floor, name = A.eff;
      // eased in and out on its own clock, so going from one floor pose to another, or getting up, never drops the hold at once
      const fT = FLOOR_POSES[name] || 0; st.floorW = clamp((st.floorW ?? fT) + clamp(fT - (st.floorW ?? fT), -dt / 0.5, dt / 0.5), 0, 1);
      const fw = sm(st.floorW);
      // on its back the neck tucks just far enough for the head to clear the floor, or a puppy's big skull would prop its body up in the air
      if (st.nape > 1e-3) { P.neckP -= st.nape; P.headP += 0.5 * st.nape; rig.apply(P, sec); }
      let m = floorMeasure(F, rig);
      // both corrections run through soft springs: which point of the coat happens to touch first can change from one
      // frame to the next, and following that at once made the whole body jump
      const G = st.floorG || (st.floorG = { p: 0, vp: 0, y: 0, vy: 0 });
      const ease = (k, target, w) => { const vk = 'v' + k, n = Math.max(1, Math.ceil(dt * 120)), h = dt / n; for (let q = 0; q < n; q++) { G[vk] += ((target - G[k]) * w * w - 2 * w * G[vk]) * h; G[k] += G[vk] * h; } return G[k]; };
      const pr = inst.M.rest.pelvis;
      const piv = _v.set(pr[0] + P.px, pr[1] + P.py, pr[2] + P.pz);
      // tilt so the lowest points of the front and rear halves meet the floor together
      // (a sculpted dog lying on its chest keeps its hips up on the folded thighs, so its back stays level: the pose sets that tilt)
      const level = rig.L.sculpt && (name === 'sleep' || name === 'lie' || name === 'crawl');
      const dp = ease('p', fw > 0.01 && !level && m.zf - m.zr > 1e-3 ? clamp(Math.atan2(m.front - m.rear, m.zf - m.zr), -0.35, 0.35) * fw : 0, 14);
      if (Math.abs(dp) > 1e-3) {
        P.pitch -= dp;
        _q.setFromAxisAngle(_v2.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw)), dp);
        for (const l of P.legs) if ((l.flat ?? 1) < 0.5) { _v3.set(l.x, l.y, l.z).sub(piv).applyQuaternion(_q).add(piv); l.x = _v3.x; l.y = _v3.y; l.z = _v3.z; }
        rig.apply(P, sec); m = floorMeasure(F, rig);
      }
      // lift out of the floor; in floor poses also settle down onto it (but never push the head through)
      const torso = Math.min(m.front, m.rear);
      const sink = rig.L.sculpt && (name === 'sleep' || name === 'belly' || name === 'playdead' || name === 'lie') ? (name === 'belly' || name === 'playdead' ? 0.015 : name === 'lie' ? 0.035 : 0.06) * rig.L.withers * fw : 0; // (a sleeping body is soft: it presses into the floor a little and rests on its side, not on one point)
      const dy = ease('y', (fw > 0.01 ? Math.max(-m.all, -torso * fw) : Math.max(0, -m.all)) - sink, -m.all > G.y ? 34 : 16); // up out of the floor quickly, down onto it softly
      if (Math.abs(dy) >= 1e-5) {
        P.py += dy;
        for (const l of P.legs) if ((l.flat ?? 1) < 0.5) l.y += dy;
        rig.apply(P, sec);
      }
      if (!sculpt) return;
      if (name === 'belly' || name === 'playdead') {
        const L = rig.L, gap = Math.min(m.front, m.rear) - m.head - 0.004 * L.withers; // (how much lower than the body the head lies)
        st.nape = clamp((st.nape || 0) + gap / (Math.hypot(L.N1[1] - L.N0[1], L.N1[2] - L.N0[2]) + 0.1 * L.withers) * Math.min(1, dt * 5), 0, 0.7);
      } else st.nape = (st.nape || 0) * Math.exp(-dt * 6);
      // asleep, the chin comes to rest on the floor whatever the length of the neck: the neck is lowered (or raised) a little until it does
      const L = rig.L, on = name === 'sleep' ? fw : 0, chinTo = () => { if (Math.abs(st.chin) > 1e-3 || st.nod > 1e-3) { P.neckP += st.chin; P.headP -= st.chin + st.nod; rig.apply(P, sec); } };
      if (on > 0.5) {
        st.chin = st.chin || 0; st.nod = st.nod || 0; chinTo();
        const m = floorMeasure(F, rig, p => Math.max(rig.overForeleg(0, p), rig.overForeleg(1, p)) * 0.82), up = m.head + 0.004 * L.withers; // (measured on the skin itself: the head lies on top of a front paw, or on the floor beside it, and never sinks in)
        st.chin = clamp(st.chin - (up / (Math.hypot(L.N1[1] - L.N0[1], L.N1[2] - L.N0[2]) + 0.1 * L.withers)) * Math.min(1, dt * 5), -0.6, 1.2);
        st.nod = clamp(st.nod + ((m.tip - m.head) / (F.tipZ - L.N1[2]) - 0.02) * Math.min(1, dt * 4), 0, 0.5); // (the nose sinks until the chin itself lies down, not only the throat)
      } else { st.chin = (st.chin || 0) * Math.exp(-dt * 6); st.nod = (st.nod || 0) * Math.exp(-dt * 6); chinTo(); }
      // with the head on the floor a long ear lies down on it, turned outward from its middle, instead of hanging through
      if (F.ears) F.ears.forEach((E, k) => {
        const tip = _v.fromArray(E.tip).applyMatrix4(rig.mm[E.b]), y = tip.y - Math.max(0.012 * L.withers, rig.overForeleg(k, tip)), len = Math.hypot(...E.tip); // (or on the front leg beside it)
        rig.earLay[k] = on > 0.5 ? clamp(rig.earLay[k] - (y / len) * Math.min(1, dt * 6), 0, 1.7) : rig.earLay[k] * Math.exp(-dt * 6);
      });
    },

    // Closed eyes are part of the face, not lids painted on a ball: as the lids close the eyeball sinks under the skin
    // and the coat itself shows a soft lid dome, a curved lash line and a crease (fur shader), lit like the fur around.
    _eyesShut(P) {
      if (sculpt) return; // (real eyelids: rig.js)
      const fu = furMat.userData.u, I = inst, rig = I.rig, L = I.M.L;
      for (let k = 0; k < 2; k++) {
        const lu = clamp(k ? P.lidUR : P.lidUL, -0.2, 1), ld = clamp(k ? P.lidDR : P.lidDL, 0, 1);
        const sink = sm((lu - 0.55) / 0.36), e = L.eyes[k], bi = I.M.B[k ? 'eyeR' : 'eyeL'];
        if (!Number.isFinite(sink)) continue;
        rig.bones[bi].position.copy(rig.restPos[bi]).addScaledVector(_v.fromArray(e.f), -L.re * 0.5 * sink);
        fu.uShut.value[k].set(sm((lu - 0.7) / 0.24), 0.3 - 0.85 * ld, -0.1 + 0.2 * ld, 0);
      }
    },

    _blur(speed, rig) {
      const k = clamp((speed - 12) / 10, 0, 1), TB = tailBlur;
      const B = inst.M.B, n = inst.M.L.NT;
      // newest sample first: tail joints 1..n-1 plus the tip
      TB.hist.unshift(TB.hist.pop());
      const row = TB.hist[0];
      for (let j = 1; j < n; j++) rig.modelPos(B['tail' + j], _v).toArray(row, (j - 1) * 3);
      inst.anchors.tail.updateWorldMatrix(true, false);
      _v.setFromMatrixPosition(inst.anchors.tail.matrixWorld); root.worldToLocal(_v); _v.toArray(row, (n - 1) * 3);
      TB.w += (k - TB.w) * 0.25;
      TB.mesh.visible = TB.w > 0.02;
      if (!TB.mesh.visible) return;
      const pos = TB.geo.attributes.position.array, col = TB.geo.attributes.color.array, H = TB.hist.length;
      for (let r = 0; r < H; r++) for (let j = 0; j < n; j++) {
        const o = (r * n + j) * 3, src = TB.hist[r];
        pos[o] = src[j * 3]; pos[o + 1] = src[j * 3 + 1]; pos[o + 2] = src[j * 3 + 2];
        // only a faint smear near the tip, close behind the tail (never a translucent sail across the whole arc)
        col[(r * n + j) * 4 + 3] = TB.w * 0.22 * sm((j - n * 0.4) / (n * 0.6)) * Math.pow(1 - r / H, 2) * (r ? 1 : 0.5);
      }
      TB.geo.attributes.position.needsUpdate = true; TB.geo.attributes.color.needsUpdate = true;
      TB.geo.computeBoundingSphere();
    },

    _secondary(dt, P, amp) {
      const I = inst, rig = I.rig, B = I.M.B;
      if (dt <= 0) return;
      root.updateWorldMatrix(true, false);
      // head acceleration (world) -> head local
      const hw = rig.modelPos(B.head, _v).applyMatrix4(root.matrixWorld);
      if (!sec.hp) { sec.hp = hw.clone(); }
      const v = hw.clone().sub(sec.hp).divideScalar(dt); sec.hp.copy(hw);
      const a = v.clone().sub(sec.hv).divideScalar(dt); sec.hv.copy(v);
      sec.ha.lerp(a.clampLength(0, 60), 1 - Math.exp(-Math.min(dt, 0.1) * 26)); // (0.35 per 1/60 s frame, at any frame rate)
      rig.modelQuat(B.head, _q);
      const qInv = root.getWorldQuaternion(new THREE.Quaternion()).multiply(_q).invert();
      const al = sec.ha.clone().applyQuaternion(qInv);
      sec.na = al;
      const et = I.M.L.earType, hang = !(et === 'prick' || et === 'tipped' || et === 'fold');
      const k = hang ? 380 : 1300, c = hang ? 7.5 : 24, g = hang ? 0.045 : 0.012;
      // Springs are integrated in fixed small substeps (<= 1/120 s) so they stay stable and look the same at any frame
      // rate (semi-implicit Euler with these stiff prick-ear springs diverges above ~1/22 s per step).
      const nSub = Math.min(12, Math.ceil(Math.min(dt, 0.1) / (1 / 120))), h = Math.min(dt, 0.1) / nSub;
      for (let e = 0; e < 2; e++) {
        const s = sec.ear[e], side = e ? -1 : 1;
        const fx = al.z * g * 1.0, fz = -al.y * g * 0.9 - side * al.x * g * 0.7;
        for (let j = 0; j < nSub; j++) {
          s.vx += (-k * s.x - c * s.vx + fx) * h;
          s.vz += (-k * s.z - c * s.vz + fz) * h;
          s.x = clamp(s.x + s.vx * h, -0.8, 0.8); s.z = clamp(s.z + s.vz * h, -0.6, 0.9);
        }
      }
      // pelvis acceleration drives the tail; wag is a travelling wave down the chain
      const pw = rig.modelPos(B.pelvis, _v).applyMatrix4(root.matrixWorld);
      if (!sec.pp) sec.pp = pw.clone();
      const pv = pw.clone().sub(sec.pp).divideScalar(dt); sec.pp.copy(pw);
      const pa = pv.clone().sub(sec.pv).divideScalar(dt); sec.pv.copy(pv);
      sec.pa.lerp(pa.clampLength(0, 60), 1 - Math.exp(-Math.min(dt, 0.1) * 21));
      const n = sec.tail.length, kn = 5 / Math.max(1, n - 1); // (tuned for 6 bones: same sweep with more joints)
      // a curled tail moves as one closed curl: the wag only rocks it at the root (no travelling wave that would
      // unroll it), and bounce barely flexes it
      const curly = I.M.L.tailCurly || I.M.L.tailTight;
      for (let i = 0; i < n; i++) {
        const s = sec.tail[i];
        const ft = -sec.pa.y * 0.03 * (i ? 0.5 * kn : 1) * (curly ? 0.25 : 1);
        for (let j = 0; j < nSub; j++) { s.vx += (-300 * s.x - 9 * s.vx + ft) * h; s.x = clamp(s.x + s.vx * h, -0.6, 0.6); }
        s.y = curly ? (i === 0 ? amp * Math.sin(st.wagPh) : 0) : amp * Math.sin(st.wagPh - i * 0.75 * kn) * (i === 0 ? 1 : 0.42 * kn);
      }
    },

    _idle(dt) {
      const A = animator;
      const still = st.idle && st.speed < 0.05 && A.action === 'stand' && pet.w < 0.05 && !st.held && (!A.override || A.override.idle);
      if (st.glance) { st.glance.t -= dt; if (st.glance.t <= 0) st.glance = null; }
      if (!still) { if (A.override && A.override.idle) A.setOverride(null); st.idleT = Math.max(st.idleT, 1.5); return; }
      if (A.override) return;
      st.idleT -= dt;
      if (st.idleT > 0) return;
      const p = A.pers, en = p.energy ?? 0.5, shy = p.shy ?? 0.3, cud = p.cuddly ?? 0.5;
      st.idleT = (2.5 + Math.random() * 4.5) * (1.25 - 0.5 * en);
      const opts = [
        ['glance', 3 + 3 * shy], ['sniff', 1.5 + en], ['sit', 1.2 + 1.5 * (1 - en)], ['lie', 0.4 * (1 - en)], ['scratch', 0.6],
        ['yawn', 0.6 + 0.8 * (1 - en)], ['shakeoff', 0.25], ['bow', 0.7 * en], ['tilt', 1 + cud * 0.5], ['spin', 0.3 * en * en],
      ];
      let tot = opts.reduce((s, o) => s + o[1], 0), r = Math.random() * tot, pick = 'glance';
      for (const [n, w] of opts) { r -= w; if (r <= 0) { pick = n; break; } }
      const setO = (n, dur) => { A.setOverride(n, dur); if (A.override) A.override.idle = true; };
      switch (pick) {
        case 'glance': st.glance = { y: (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.7) * (1 + 0.3 * shy), p: (Math.random() - 0.5) * 0.4 - 0.2 * shy, t: 1 + Math.random() * 1.6 }; break;
        case 'sniff': setO('sniff', 2 + Math.random() * 1.5); break;
        case 'sit': setO('sit', 4 + Math.random() * 5 * (1.3 - en)); st.idleT += 2; break;
        case 'lie': setO('lie', 6 + Math.random() * 6); st.idleT += 4; break;
        case 'scratch': setO('scratch', ONE_SHOTS.scratch); break;
        case 'shakeoff': setO('shakeoff', ONE_SHOTS.shakeoff); break;
        case 'spin': setO('spin', ONE_SHOTS.spin); break;
        case 'bow': setO('bow', 1.6); break;
        case 'yawn': face.play('yawn'); break;
        case 'tilt': st.glance = { y: 0.1, p: 0.1, t: 1.4 }; face.play('tilt'); break;
      }
    },

    setSpeed(v) { st.speed = Math.abs(v) < 1e-4 ? 0 : v; },
    setTurn(w) { st.turn = w || 0; },
    setMix(name, u = 1) { animator.mix = name && ACTIONS.includes(name) ? { name, u: clamp(u, 0, 1) } : null; },
    setPosture(o) { st.posture = o || null; },
    setAction(name, o = {}) { if (animator.override) animator.setOverride(null); animator.setAction(ACTIONS.includes(name) ? name : 'stand', o); },
    lookAt(p) { if (p) { st.lookV.copy(p); st.look = st.lookV; } else st.look = null; },
    setExpression(n) { face.setExpression(EXPR[n] ? n : 'happy'); },
    setWag(w) { st.wagSet = w == null ? null : clamp(w, 0, 1); },
    setPanting(p) { face.pantSet = clamp(p || 0, 0, 1); },
    setDirty(d) { st.dirtSet = d == null ? null : clamp(d, 0, 1); },
    setIdle(b) { st.idle = !!b; if (!b && animator.override && animator.override.idle) animator.setOverride(null); },
    setLod(l) { l = l ? 1 : 0; if (l !== st.lod) { st.lod = l; teardown(); build(st.now); } },
    chew(v) { st.chew = clamp(v || 0, 0, 1); },
    pet(hit) {
      if (!hit || !hit.point) { pet.set(null); return; }
      _v.copy(hit.point); root.worldToLocal(_v);
      pet.set(_v, hit.region || 'body', !!hit.roll);
    },
    bark() { face.play('bark'); },
    yawn() { face.play('yawn'); },
    sneeze() { face.play('sneeze'); },
    regionAt(hit) {
      if (!hit || !hit.object) return 'body';
      const o = hit.object, k = o.userData.kind;
      if (!k) return o.userData.region || 'body';
      _v.copy(hit.point); o.worldToLocal(_v); // unit-sphere coords
      if (k === 'torso') {
        // proxy-local, so it follows the body: on its back the belly faces up and is still 'belly'
        if (_v.y < -0.22) return 'belly';
        if (o.userData.region === 'back' && _v.z > 0.45 && _v.y < 0.25 && o.parent && o.parent.name === 'ribs') return 'chest';
        if (_v.y > 0.3) return 'back';
        return 'body';
      }
      // the crown is 'head'; the lower front of the face and the underside of the muzzle are 'chin'
      if (k === 'head') return (_v.y < -0.3 && _v.z > 0.05) || (_v.y < -0.05 && _v.z > 0.55) ? 'chin' : 'head';
      if (k === 'muzzle') return _v.y < 0.25 ? 'chin' : 'head';
      if (k === 'neck') return _v.y < 0 ? 'chin' : 'chest';
      return o.userData.region || 'body';
    },
    anchor(name, out = new THREE.Vector3()) {
      const a = inst.anchors[name] || inst.anchors.head;
      a.updateWorldMatrix(true, false);
      return out.setFromMatrixPosition(a.matrixWorld);
    },
    // The eat pose settled on a spare skeleton, so the answer is the same whatever the dog itself is doing.
    bowlReach() {
      if (inst.bowlReach) return inst.bowlReach;
      const { M, D, bones, anchors } = inst, rig = new Rig(M, makeBones(M), D.pp), A = new Animator(D, M.L, M.rest);
      const at = n => _v.copy(anchors[n].position).applyMatrix4(rig.mm[bones.indexOf(anchors[n].parent)]);
      A.setAction('eat');
      for (let i = 0; i < 40; i++) { rig.apply(A.update(0.1, 0, 0), null); toBowl(A.st, at('nose').y, M.L, 0.1); }
      return inst.bowlReach = at('mouth').z;
    },
    // rest-pose anchor in dog (root) space: deterministic (no animation, wag or look), for stable camera framing
    restAnchor(name, out = new THREE.Vector3()) { const p = inst.anchorRest[name] || inst.anchorRest.head; return out.set(p[0], p[1], p[2]); },
    _rig() { return inst.rig; },
    _anim() { return animator; },
    _look() { return inst.D.look; }, // (debug: live tail look tuning)
    _tcol() { return inst.tcol; },
    // Debug: tail clipping probe. CPU-skins the visible tail vertices and a sample of the torso / leg skin, and
    // reports tail vertices that are behind the body surface (nearest skin point's normal) or under the floor.
    // -> { body: count, bodyMax: metres, floor: count, floorMax: metres, n: tail verts tested } (stub: n 0, stub: true)
    // World-space points sampled over the whole posed skin (ears, tail, paws included), CPU-skinned
    // from the rig's current bone matrices. -> Float32Array [x, y, z, ...] (about n points)
    _surfacePts(n = 600) {
      const I = inst, M = I.M, G = M.geo, mm = I.rig.mm;
      const P = G.attributes.position.array, SI = G.attributes.skinIndex.array, SW = G.attributes.skinWeight.array;
      const RB = I.RB || (I.RB = M.boneDefs.map(d => M.rest[d.name]));
      const nv = P.length / 3, step = Math.max(1, Math.floor(nv / n)), out = new Float32Array(Math.ceil(nv / step) * 3);
      root.updateWorldMatrix(true, false);
      const e2 = root.matrixWorld.elements; let k = 0;
      for (let i = 0; i < nv; i += step) {
        let x = 0, y = 0, z = 0;
        for (let a = 0; a < 4; a++) {
          const w = SW[i * 4 + a]; if (w <= 0) continue;
          const bi = SI[i * 4 + a], e = mm[bi].elements, r = RB[bi];
          const lx = P[i * 3] - r[0], ly = P[i * 3 + 1] - r[1], lz = P[i * 3 + 2] - r[2];
          x += w * (e[0] * lx + e[4] * ly + e[8] * lz + e[12]); y += w * (e[1] * lx + e[5] * ly + e[9] * lz + e[13]); z += w * (e[2] * lx + e[6] * ly + e[10] * lz + e[14]);
        }
        out[k++] = e2[0] * x + e2[4] * y + e2[8] * z + e2[12]; out[k++] = e2[1] * x + e2[5] * y + e2[9] * z + e2[13]; out[k++] = e2[2] * x + e2[6] * y + e2[10] * z + e2[14];
      }
      return out.subarray(0, k);
    },
    _tailProbe(minT, eps = 0.003) {
      const I = inst, M = I.M, G = M.geo, Lb = M.L.body, TV = M.L.tailV, mm = I.rig.mm;
      // (a stub has no tail mesh of its own: it is part of the body's SDF surface, blended into the rump, so it can
      // never clip the body or poke through it; the probe reports that instead of returning nothing)
      if (!TV) return { body: 0, bodyMax: 0, floor: 0, floorMax: 0, n: 0, stub: true, note: 'stub tail is part of the body surface' };
      if (minT === undefined) minT = Math.max(0.12, TV.tf || 0); // (from where the root flare has blended into the rump)
      const P = G.attributes.position.array, N = G.attributes.normal.array, SI = G.attributes.skinIndex.array, SW = G.attributes.skinWeight.array;
      const RB = M.boneDefs.map(d => M.rest[d.name]);
      const skin = (i, out, nrm) => {
        let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0;
        for (let a = 0; a < 4; a++) {
          const w = SW[i * 4 + a]; if (w <= 0) continue;
          const bi = SI[i * 4 + a], e = mm[bi].elements, r = RB[bi];
          const lx = P[i * 3] - r[0], ly = P[i * 3 + 1] - r[1], lz = P[i * 3 + 2] - r[2];
          x += w * (e[0] * lx + e[4] * ly + e[8] * lz + e[12]); y += w * (e[1] * lx + e[5] * ly + e[9] * lz + e[13]); z += w * (e[2] * lx + e[6] * ly + e[10] * lz + e[14]);
          if (nrm) { const qx = N[i * 3], qy = N[i * 3 + 1], qz = N[i * 3 + 2]; nx += w * (e[0] * qx + e[4] * qy + e[8] * qz); ny += w * (e[1] * qx + e[5] * qy + e[9] * qz); nz += w * (e[2] * qx + e[6] * qy + e[10] * qz); }
        }
        out[0] = x; out[1] = y; out[2] = z;
        if (nrm) { const l = Math.hypot(nx, ny, nz) || 1; nrm[0] = nx / l; nrm[1] = ny / l; nrm[2] = nz / l; }
      };
      if (!I.probeB) {
        const OKT = { rump: 1, waist: 1, chest: 1, brisket: 1, thigh: 1, legH: 1, legF: 1, shoulder: 1, paw: 1, toe: 1, feather: 1, pom: 1, neck: 1, ruff: 1, body: 1 };
        const ids = []; for (let i = 0; i < Lb.vcount; i++) if (OKT[Lb.TAGS[Lb.vtag[i]]]) ids.push(i);
        const step = Math.max(1, Math.floor(ids.length / 3000));
        I.probeB = ids.filter((_, k) => k % step === 0);
      }
      const B = I.probeB, nb = B.length, bp = new Float32Array(nb * 3), bn = new Float32Array(nb * 3), o = [0, 0, 0], on = [0, 0, 0];
      for (let k = 0; k < nb; k++) { skin(B[k], o, on); bp.set(o, k * 3); bn.set(on, k * 3); }
      const R = { body: 0, bodyMax: 0, floor: 0, floorMax: 0, n: 0 };
      // (root check, confirmed by rays: the nearest-skin test alone is fooled where a flexed leg's skin dips inside the
      // rump, so a root vertex only counts as out when a share of rays from it escapes the whole posed body skin)
      let SK = null;
      const escapes = (p) => {
        if (!SK) {
          const nv = Lb.vcount; SK = new Float32Array(nv * 3); const t = [0, 0, 0];
          for (let i = 0; i < nv; i++) { skin(i, t); SK[i * 3] = t[0]; SK[i * 3 + 1] = t[1]; SK[i * 3 + 2] = t[2]; }
        }
        const ID = G.index.array, ni = Lb.icount, nv = Lb.vcount;
        let esc = 0, nd = 0;
        for (let a = 0; a < 26; a++) {
          const z = 1 - 2 * (a + 0.5) / 26, rr = Math.sqrt(1 - z * z), ph = a * 2.39996;
          const dx = rr * Math.cos(ph), dy = z, dz = rr * Math.sin(ph); nd++;
          let hit = false;
          for (let f = 0; f < ni && !hit; f += 3) {
            const i0 = ID[f], i1 = ID[f + 1], i2 = ID[f + 2]; if (i0 >= nv || i1 >= nv || i2 >= nv) continue;
            const ax = SK[i0 * 3], ay = SK[i0 * 3 + 1], az = SK[i0 * 3 + 2];
            const e1x = SK[i1 * 3] - ax, e1y = SK[i1 * 3 + 1] - ay, e1z = SK[i1 * 3 + 2] - az, e2x = SK[i2 * 3] - ax, e2y = SK[i2 * 3 + 1] - ay, e2z = SK[i2 * 3 + 2] - az;
            const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
            if (Math.abs(det) < 1e-12) continue;
            const inv = 1 / det, tx = p[0] - ax, ty = p[1] - ay, tz = p[2] - az, u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
            const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
            if ((e2x * qx + e2y * qy + e2z * qz) * inv > 1e-4) hit = true;
          }
          if (!hit) esc++;
        }
        return esc / nd;
      };
      for (let j = 0; j < TV.t.length; j++) {
        if (TV.t[j] < minT) {
          // the buried root must stay inside the body (no root cap poking out of the rump / belly)
          if (TV.t[j] > -0.1) continue;
          skin(TV.v0 + j, o);
          let bd = 1e9, bk = -1;
          for (let k = 0; k < nb; k++) { const dx = o[0] - bp[k * 3], dy = o[1] - bp[k * 3 + 1], dz = o[2] - bp[k * 3 + 2], d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; bk = k; } }
          const dp = (o[0] - bp[bk * 3]) * bn[bk * 3] + (o[1] - bp[bk * 3 + 1]) * bn[bk * 3 + 1] + (o[2] - bp[bk * 3 + 2]) * bn[bk * 3 + 2];
          if (dp > eps && escapes(o) > 0.2) { R.rootOut = (R.rootOut || 0) + 1; if (dp > (R.rootOutMax || 0)) { R.rootOutMax = dp; R.tRoot = TV.t[j]; R.rootTag = Lb.TAGS[Lb.vtag[B[bk]]]; R.rootP = o.map(v => +v.toFixed(3)); R.rootNear = [bp[bk * 3], bp[bk * 3 + 1], bp[bk * 3 + 2]].map(v => +v.toFixed(3)); } }
          continue;
        }
        R.n++; skin(TV.v0 + j, o);
        if (o[1] < -eps) { R.floor++; if (-o[1] > R.floorMax) { R.floorMax = -o[1]; R.tFloor = TV.t[j]; } }
        let bd = 1e9, bk = -1;
        for (let k = 0; k < nb; k++) { const dx = o[0] - bp[k * 3], dy = o[1] - bp[k * 3 + 1], dz = o[2] - bp[k * 3 + 2], d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; bk = k; } }
        const dp = (o[0] - bp[bk * 3]) * bn[bk * 3] + (o[1] - bp[bk * 3 + 1]) * bn[bk * 3 + 1] + (o[2] - bp[bk * 3 + 2]) * bn[bk * 3 + 2];
        if (dp < -eps) { R.body++; if (-dp > R.bodyMax) { R.bodyMax = -dp; R.tBody = TV.t[j]; R.tag = Lb.TAGS[Lb.vtag[B[bk]]]; } }
      }
      return R;
    },
    _eyeU: eyeU,
    headLocal(out = new THREE.Vector3()) { return inst.rig.modelPos(inst.M.B.head, out); },
    // holdItem(obj, grip?) attaches obj at the mouth. With grip = { kind: 'ball'|'plush'|'disc'|'stick'|'ring', r } the
    // dog sizes and places the toy itself so it sits between the teeth with the mouth closed around it:
    // r = the toy's own radius (unscaled). obj should be an unparented group with identity transform.
    holdItem(obj, grip) {
      if (st.held && st.held !== obj && st.held.parent === inst.anchors.mouth) inst.anchors.mouth.remove(st.held);
      st.held = obj || null;
      st.heldJaw = 0.28;
      if (!obj) return;
      if (grip) {
        const L = inst.M.L, sR = L.sR;
        obj.position.set(0, 0, 0); obj.rotation.set(0, 0, 0); obj.scale.setScalar(1); obj.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3());
        const r = grip.r || box.getBoundingSphere(new THREE.Sphere()).radius || 0.04;
        const kind = grip.kind || 'ball';
        // target size (as a radius) relative to the muzzle, where the centre sits above the lower jaw, jaw opening
        const G = {
          ball:  { size: 0.74, up: 0.7, fwd: 0.3, jaw: 0.3, rot: [0, 0, 0] },
          plush: { size: 0.95, up: 0.55, fwd: 0.55, jaw: 0.3, rot: [0, Math.PI / 2, 0] },
          disc:  { size: 2.3, up: 0.2, fwd: 0.9, jaw: 0.22, rot: [-0.25, 0, 0] },
          ring:  { size: 1.4, up: 0.3, fwd: 0.8, jaw: 0.24, rot: [-0.25, 0, 0] },
          stick: { size: 2.4, up: 0.45, fwd: -0.15, jaw: 0.2, rot: [0, 0, 0] },
        }[kind] || { size: 0.85, up: 0.8, fwd: 0.4, jaw: 0.3, rot: [0, 0, 0] };
        const k = (G.size * sR) / r, R = r * k;
        obj.scale.setScalar(k);
        obj.rotation.set(G.rot[0], G.rot[1], G.rot[2]);
        // offset so the toy's own centre (c, rotated + scaled) lands at the grip point
        const cc = c.clone().multiplyScalar(k).applyEuler(obj.rotation);
        const fwd = kind === 'disc' || kind === 'ring' ? G.fwd * R : G.fwd * sR;
        const up = kind === 'stick' ? Math.max(G.up * sR, 0.012) : G.up * (kind === 'disc' || kind === 'ring' ? sR : R);
        obj.position.set(-cc.x, up - cc.y, fwd - cc.z);
        st.heldJaw = G.jaw;
        inst.anchors.mouth.add(obj);
        return;
      }
      inst.anchors.mouth.add(obj);
      obj.position.set(0, 0, 0);
    },
    dispose() { teardown(); if (contact) contact.dispose(); furMat.dispose(); if (hairMat) hairMat.dispose(); hlMat.dispose(); tailBlur.geo.dispose(); tailBlur.mat.dispose(); if (root.parent) root.parent.remove(root); },
  };
  build(st.now);
  void anim0;
  return d3;
}
