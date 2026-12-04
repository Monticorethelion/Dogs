// Dog renderer: procedural, soft, hand-drawn-feeling vector dogs (side view + front view).
// Contract (keep the signatures stable; other scenes rely on them):
//
// drawDog(ctx, dog, opts)
//   dog:  a dog object from state.js (uses breed, coat, birthAt, accessory, needs, etc.)
//   opts: { x, y,            // ground point under the dog's feet (logical px)
//           scale = 1,        // extra scale (1 = normal on-screen size in the home room)
//           facing = 1,       // 1 = facing right, -1 = facing left
//           view = 'side',    // 'side' | 'front' (front = facing the camera, used for petting close-ups)
//           pose = 'stand',   // stand | sit | lie | sleep | walk | run | beg | roll | belly | jump | eat | drink | shake | spin | playdead | bow | dig
//           t = 0,            // animation time in seconds (drive gaits, breathing, tail)
//           expression = 'happy', // happy | neutral | sad | excited | sleepy | curious | blissful
//           tailWag = 0.5,    // 0..1 wag intensity
//           lookAt = null,    // {x,y} point the head/eyes turn toward
//           dirty = 0,        // 0..1 dirt overlay
//           now = Date.now() }// clock used for growth (puppy/young/adult/senior proportions)
//   Extra optional opts: blend (default true: smooth pose changes, keyed by `key` or dog.id),
//           shadow (default true), accessory (override dog.accessory).
//   Front view supports: stand, sit, lie, sleep, beg, shake (other poses fall back to the side view).
//
// dogHitTest(dog, opts, p) -> null | 'head' | 'chin' | 'ears' | 'back' | 'belly' | 'tail' | 'body'
//   Same opts as drawDog; p = {x,y}. Used for petting.
//
// dogBounds(dog, opts) -> { x, y, w, h } bounding box (logical px).
// dogSize(dog, now) -> overall size factor (1 = adult retriever).
// dogAnchors(dog, opts) -> { head:{x,y}, mouth:{x,y}, tail:{x,y}, back:{x,y} } screen points (for hearts, toys, leash).
// resetPoseBlend(key)  forget the remembered pose so the next change snaps; poseBlendConfig.seconds = blend length.
// POSES, EXPRESSIONS   lists of supported names.
// Files: proportions.js (breed + growth -> proportions, palette), pose.js (pose rigs), head.js (3/4 head, ears,
// eyes, mouth), util.js (math/colour/path helpers). Dev gallery: scenes/gallery.js (?demo=basic&scene=gallery).
import { ITEMS } from '../data/items.js';
import { TAU, clamp, lerp, fract, ik, ell, fluffEll, capsule, mix, hash01 } from './util.js';
import { proportions } from './proportions.js';
import * as R_ from './pose.js';
import { drawHead } from './head.js';

const {
  SX, SY, HX, HY, FLIP, HDX, HDY, HANG, YAW, HFLIP, FNX, FNY, FFX, FFY, BNX, BNY, BFX, BFY,
  TANG, TAMP, LIFT, ROT, ROTY, HAUNCH, EYES, MOUTH, TONGUE, EAR, EARSWING, FRONTOVER, BREATH, DIG, ZZZ, STIFF, SQY,
  PEEK, CHEW, LAP, TAILGROUND, RIG_N, poseRig, bodyAngle, bodyPt, frontRoot, hindRoot, neckBase,
} = R_;
export { POSES } from './pose.js';
export const EXPRESSIONS = ['happy', 'neutral', 'sad', 'excited', 'sleepy', 'curious', 'blissful'];

// ---------- scratch (no per-frame allocation) ----------
const RIG = new Float32Array(RIG_N);
const SIDES = [-1, 1];
const J = { x: 0, y: 0 }, A1 = { x: 0, y: 0 }, A2 = { x: 0, y: 0 }, A3 = { x: 0, y: 0 }, A4 = { x: 0, y: 0 };
const ST = { yaw: 0.78, t: 0, exp: 'happy', mouth: 0, tongue: 0, eyesClosed: 0, blink: 0, peek: 0, earPerk: 0, earSwing: 0,
  lookX: 0, lookY: 0, chew: 0, lap: 0, dirty: 0, seed: 0, blush: 0.3, tilt: 0, wag: 0.5, wagA: 0 };
const TB = new Float32Array(64); // tube sample buffer

const EXP = {
  happy:    { ear: 0.35, mouth: 0.6, tongue: 0.55, blush: 0.38, wag: 0.65, tilt: 0, tail: 0 },
  neutral:  { ear: 0.1, mouth: 0, tongue: 0, blush: 0.22, wag: 0.25, tilt: 0, tail: 0.1 },
  sad:      { ear: -1, mouth: 0, tongue: 0, blush: 0.1, wag: 0.05, tilt: 0.05, tail: 1.3 },
  excited:  { ear: 1, mouth: 0.95, tongue: 1, blush: 0.48, wag: 1, tilt: -0.05, tail: -0.2 },
  sleepy:   { ear: -0.5, mouth: 0, tongue: 0, blush: 0.25, wag: 0.1, tilt: 0.08, tail: 0.4 },
  curious:  { ear: 0.8, mouth: 0, tongue: 0, blush: 0.25, wag: 0.4, tilt: -0.22, tail: -0.05 },
  blissful: { ear: -0.15, mouth: 0.55, tongue: 0.7, blush: 0.65, wag: 0.55, tilt: 0.05, tail: 0.1 },
};

let gBody = null, gFront = null;
function grads(ctx) {
  if (gBody) return;
  gBody = ctx.createLinearGradient(0, -1, 0, 1);
  gBody.addColorStop(0, 'rgba(255,255,255,0.26)'); gBody.addColorStop(0.38, 'rgba(255,255,255,0)');
  gBody.addColorStop(0.6, 'rgba(60,35,25,0)'); gBody.addColorStop(1, 'rgba(60,35,25,0.2)');
  gFront = ctx.createRadialGradient(-0.3, -0.45, 0.05, 0, 0, 1.2);
  gFront.addColorStop(0, 'rgba(255,255,255,0.24)'); gFront.addColorStop(0.5, 'rgba(255,255,255,0)');
  gFront.addColorStop(0.8, 'rgba(60,35,25,0)'); gFront.addColorStop(1, 'rgba(60,35,25,0.25)');
}

// ---------- pose transitions ----------
const blendMem = new Map();
export const poseBlendConfig = { seconds: 0.3 }; // transition length (s); tweakable
function rigFor(dog, o, P, pose, t) {
  poseRig(pose, RIG, P, t);
  if (o.blend === false) return RIG;
  const key = o.key ?? dog.id ?? 'dog';
  let m = blendMem.get(key);
  const now = performance.now() / 1000;
  if (!m) { m = { pose, view: o.view, from: new Float32Array(RIG_N), last: new Float32Array(RIG_N), start: -9, seen: now }; blendMem.set(key, m); m.last.set(RIG); }
  if (m.pose !== pose) {
    if (m.view === (o.view || 'side') && now - m.seen < 0.5) { m.from.set(m.last); m.start = now; }
    m.pose = pose;
  }
  m.view = o.view || 'side';
  m.seen = now;
  const u = (now - m.start) / poseBlendConfig.seconds;
  if (u < 1) {
    const w = u * u * (3 - 2 * u);
    for (let i = 0; i < RIG_N; i++) RIG[i] = lerp(m.from[i], RIG[i], w);
    if (m.from[FLIP] * RIG[FLIP] < 0 && Math.abs(RIG[FLIP]) < 0.1) RIG[FLIP] = RIG[FLIP] < 0 ? -0.1 : 0.1;
  }
  m.last.set(RIG);
  if (blendMem.size > 64) blendMem.clear();
  return RIG;
}
// Forget the remembered pose for a dog so the next pose change snaps (e.g. after teleporting).
export function resetPoseBlend(key) { blendMem.delete(key); }

// ---------- shared state from opts ----------
function setupState(dog, o, P, r, t) {
  const ex = EXP[o.expression] || EXP.happy;
  const exp = EXP[o.expression] ? o.expression : 'happy';
  const seed = hash01(dog.id || dog.name || 'x');
  ST.t = t; ST.exp = exp; ST.seed = seed;
  ST.wag = o.tailWag ?? ex.wag;
  const pose = o.pose || 'stand';
  const sleeping = pose === 'sleep' || pose === 'playdead';
  ST.mouth = sleeping ? r[MOUTH] : Math.max(r[MOUTH], ex.mouth);
  if (r[CHEW]) ST.mouth = r[MOUTH];
  ST.tongue = sleeping ? r[TONGUE] : Math.max(r[TONGUE], ex.tongue * (ST.mouth > 0.3 ? 1 : 0));
  ST.eyesClosed = r[EYES];
  ST.peek = r[PEEK];
  const bl = fract(t / (exp === 'sleepy' ? 2.6 : 3.9) + seed * 7);
  ST.blink = bl < 0.035 ? 1 : (exp === 'sleepy' && bl < 0.25 ? 0.35 : 0);
  ST.earPerk = clamp(ex.ear + r[EAR] - P.sen * 0.25, -1, 1);
  ST.earSwing = r[EARSWING];
  ST.chew = r[CHEW]; ST.lap = r[LAP]; ST.hflip = r[HFLIP];
  ST.dirty = o.dirty || 0;
  ST.blush = ex.blush + 0.1 * P.pp;
  ST.tilt = ex.tilt + (exp === 'curious' ? Math.sin(t * 1.3) * 0.05 : 0);
  ST.lookX = Math.sin(t * 0.47 + seed * 9) * 0.25; ST.lookY = 0.05;
  // body language layered on the pose
  const upright = pose === 'stand' || pose === 'sit' || pose === 'walk';
  if (exp === 'sad' && upright) { r[HDY] += P.headR * 0.14; r[HANG] += 0.14; }
  if (exp === 'sleepy' && upright) { r[HDY] += P.headR * 0.08; r[HANG] += 0.08; }
  if (exp === 'excited' && (pose === 'stand' || pose === 'sit')) {
    const b = Math.abs(Math.sin(t * 8)) * 2.2;
    r[SY] -= b; r[HY] -= b * 0.6; r[HDY] -= b * 1.2;
  }
}

function applyLook(o, r, K, F, view) {
  ST.yaw = view === 'front' ? 0 : r[YAW];
  if (!o.lookAt) return 0;
  // look target in the dog's local units
  const lx = (o.lookAt.x - o.x) / (K * F), ly = (o.lookAt.y - o.y) / K + r[LIFT];
  const dx = lx - r[HDX], dy = ly - r[HDY];
  const ax = Math.abs(dx);
  ST.lookX = clamp(dx / 110, -1, 1); ST.lookY = clamp(dy / 110, -1, 1);
  if (r[HFLIP] < 0) ST.lookY = -ST.lookY;
  if (view === 'front') { ST.yaw = clamp(dx / (ax + 170), -1, 1) * 0.55; return clamp(dy / (ax + Math.abs(dy) + 80), -1, 1) * 0.18; }
  ST.yaw = r[YAW] + clamp(dx / (ax + 120), -1, 1) * 0.3;
  return clamp(dy / (ax + Math.abs(dy) + 60), -1, 1) * 0.4;
}

// ---------- primitives ----------
function strokeSeg(ctx, ax, ay, bx, by) { ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }

function paw(ctx, P, x, y, rot, col, outline, pads, toes, scale = 1) {
  const rx = P.pawRx * scale, ry = P.pawRy * scale;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.beginPath(); ell(ctx, rx * 0.28, 0, rx, ry);
  ctx.lineWidth = P.ow * 2; ctx.strokeStyle = outline; ctx.stroke();
  ctx.fillStyle = col; ctx.fill();
  if (pads) {
    ctx.fillStyle = '#f3a3a8';
    ctx.beginPath(); ell(ctx, rx * 0.28, -ry * 0.25, rx * 0.42, ry * 0.42);
    for (let i = -1; i <= 1; i++) ell(ctx, rx * 0.28 + i * rx * 0.48, -ry * 0.82, rx * 0.17, ry * 0.2);
    ctx.fill();
  } else if (toes) {
    ctx.strokeStyle = P.pal.dark ? 'rgba(255,255,255,0.3)' : 'rgba(90,61,49,0.55)'; ctx.lineWidth = P.ow * 0.8; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(rx * 0.75, -ry * 0.1); ctx.lineTo(rx * 0.92, ry * 0.45);
    ctx.moveTo(rx * 0.35, -ry * 0.05); ctx.lineTo(rx * 0.45, ry * 0.55);
    ctx.stroke();
  }
  ctx.restore();
}

function socksMode(P) {
  const p = P.pattern;
  if (p === 'socks' || p === 'tricolor' || p === 'tan') return 2;
  if (p === 'mask' && !P.pal.accDark) return 2;
  if (p === 'blaze' || p === 'collar' || p === 'chest') return 1;
  return 0;
}

// A leg: root -> joint -> paw (2-bone IK).
function leg(ctx, P, rx, ry, px, py, front, far, stiff, dirty) {
  const pal = P.pal, ow = P.ow;
  const L = P.legLen;
  const l1 = front ? (L - P.pawRy * 0.6) * 0.51 : (L * 1.02 - P.pawRy * 0.9) * 0.54, l2 = l1;
  const flipDir = RIG[FLIP] < 0 ? -1 : 1;
  if (stiff) { J.x = (rx + px) / 2; J.y = (ry + py) / 2; }
  else ik(rx, ry, px, py, l1, l2, (front ? -1 : 1) * flipDir, J);
  const w1 = P.legW * (front ? 1.05 : 1.3), w2 = P.legW * (front ? 0.9 : 0.85);
  const sm = socksMode(P);
  const up = far ? pal.far : pal.base;
  const acc = far ? mix(pal.accent, pal.far, 0.35) : pal.accent;
  const low = sm === 2 ? acc : up;
  let pc = sm >= 1 ? acc : up;
  if (dirty > 0.3) pc = mix(pc, '#7a5a3c', Math.min(0.6, dirty * 0.6));
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = w1 + ow * 2; strokeSeg(ctx, rx, ry, J.x, J.y);
  ctx.lineWidth = w2 + ow * 2; strokeSeg(ctx, J.x, J.y, px, py);
  ctx.strokeStyle = up; ctx.lineWidth = w1; strokeSeg(ctx, rx, ry, J.x, J.y);
  ctx.strokeStyle = low; ctx.lineWidth = w2; strokeSeg(ctx, J.x, J.y, px, py);
  if (P.fur === 'long' && !far) { // feathering behind the leg
    ctx.strokeStyle = up; ctx.lineWidth = w2 * 0.5;
    const bx = (front ? -1 : 1) * 0 - w2 * 0.45;
    ctx.beginPath(); ctx.moveTo(lerp(rx, J.x, 0.4) + bx, lerp(ry, J.y, 0.4)); ctx.lineTo(lerp(J.x, px, 0.3) + bx - 3, lerp(J.y, py, 0.3)); ctx.stroke();
  }
  if (P.fur === 'curly') { // poodle pom cuffs
    const cx = lerp(J.x, px, 0.72), cy = lerp(J.y, py, 0.72);
    ctx.beginPath(); fluffEll(ctx, cx, cy, w2 * 0.95, w2 * 1.05, 0, 8, 0.1);
    ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = low; ctx.fill();
  }
  const ang = Math.atan2(py - J.y, px - J.x) - Math.PI / 2;
  const pads = py < J.y - 2; // paw pointing up: show toe beans
  const rot = pads ? ang : clamp(ang, -0.9, 0.9) * 0.6;
  paw(ctx, P, px, py, rot, pc, pal.outline, pads && !far, !far);
}

// Tapered tube along a cubic bezier (tail). Points sampled into TB.
let ARC = null; // when set: { cx, cy, r0, r1, a0, a1 } -> sample a spiral arc instead of the cubic
function tubePath(ctx, x0, y0, c1x, c1y, c2x, c2y, x1, y1, w0, w1, n, u0, u1, wave, bulge) {
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const u = u0 + (u1 - u0) * i / n, v = 1 - u;
    if (ARC) {
      const a = lerp(ARC.a0, ARC.a1, u), rr = lerp(ARC.r0, ARC.r1, u);
      TB[k++] = ARC.cx + Math.cos(a) * rr; TB[k++] = ARC.cy + Math.sin(a) * rr;
    } else {
      TB[k++] = v * v * v * x0 + 3 * v * v * u * c1x + 3 * v * u * u * c2x + u * u * u * x1;
      TB[k++] = v * v * v * y0 + 3 * v * v * u * c1y + 3 * v * u * u * c2y + u * u * u * y1;
    }
  }
  const wAt = (u, i, side) => {
    let w = lerp(w0, w1, u) + bulge * Math.sin(Math.PI * u) * w0;
    if (wave) w *= 1 + wave * Math.sin(i * 2.4 + side);
    return Math.max(0.3, w);
  };
  ctx.beginPath();
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j <= n; j++) {
      const i = pass === 0 ? j : n - j;
      const ia = Math.max(0, i - 1), ib = Math.min(n, i + 1);
      let tx = TB[ib * 2] - TB[ia * 2], ty = TB[ib * 2 + 1] - TB[ia * 2 + 1];
      const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const u = u0 + (u1 - u0) * i / n;
      const w = wAt(u, i, pass * 1.3) * (pass === 0 ? 1 : -1);
      const x = TB[i * 2] - ty * w, y = TB[i * 2 + 1] + tx * w;
      if (pass === 0 && j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    if (pass === 0) { // round tip
      const i = n; let tx = TB[i * 2] - TB[i * 2 - 2], ty = TB[i * 2 + 1] - TB[i * 2 - 1];
      const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const w = wAt(u1, n, 0);
      ctx.quadraticCurveTo(TB[i * 2] + tx * w * 1.6, TB[i * 2 + 1] + ty * w * 1.6, TB[i * 2] + ty * w, TB[i * 2 + 1] - tx * w);
    }
  }
  ctx.closePath();
}
const ARC_CURL = { cx: 0, cy: 0, r0: 0, r1: 0, a0: 0, a1: 0 };

// Tail in its own frame: origin = root, +x = carriage direction, +y = toward the dog's back.
function tail(ctx, P, wagA, far) {
  ARC = null;
  const pal = P.pal, ow = P.ow, L = P.tailLen, W = P.tailW / 2, kind = P.tail, T = P.T;
  const lag = -wagA * L * 0.35;
  let c1x, c1y, c2x, c2y, x1, y1, w1 = 0.3, bulge = 0, wave = 0, n = 10;
  switch (kind) {
    case 'otter': c1x = L * 0.35; c1y = 0; c2x = L * 0.7; c2y = lag * 0.5; x1 = L; y1 = L * 0.08 + lag; w1 = 0.28; break;
    case 'thin': c1x = L * 0.4; c1y = L * 0.02; c2x = L * 0.75; c2y = L * 0.12 + lag * 0.6; x1 = L * 0.92; y1 = L * 0.42 + lag; w1 = 0.15; break;
    case 'pom': c1x = L * 0.35; c1y = 0; c2x = L * 0.7; c2y = L * 0.05 + lag * 0.4; x1 = L; y1 = L * 0.12 + lag * 0.6; w1 = 0.7; break;
    case 'curl': { // a round spiral curl lying over the back
      const rc = L * 0.36;
      ARC = ARC_CURL; ARC.cx = 0; ARC.cy = rc; ARC.r0 = rc; ARC.r1 = rc * 0.62; ARC.a0 = -Math.PI / 2; ARC.a1 = Math.PI * 0.95 + wagA * 0.5;
      c1x = c1y = c2x = c2y = x1 = y1 = 0; w1 = 0.6; wave = P.fur === 'plush' ? 0.1 : 0; n = 14; break; }
    case 'plume':
      if (T.tailUp) { // sickle over the back
        const rc = L * 0.5; ARC = ARC_CURL; ARC.cx = 0; ARC.cy = rc; ARC.r0 = rc; ARC.r1 = rc * 0.85; ARC.a0 = -Math.PI / 2; ARC.a1 = Math.PI * 0.22 + wagA * 0.4;
        c1x = c1y = c2x = c2y = x1 = y1 = 0; }
      else { c1x = L * 0.45; c1y = -L * 0.02; c2x = L * 0.8; c2y = lag * 0.4; x1 = L * 0.95; y1 = L * 0.28 + lag * 0.6; }
      w1 = 0.3; bulge = T.tailUp ? 0.6 : 0.7; wave = 0.1; n = 14; break;
    default: c1x = L * 0.3; c1y = 0; c2x = L * 0.6; c2y = 0; x1 = L; y1 = 0;
  }
  const col = far ? pal.far : (P.pattern === 'mask' && !pal.accDark && kind === 'curl' ? pal.base : pal.base);
  ctx.lineJoin = 'round';
  if (kind === 'stub') {
    ctx.beginPath();
    fluffEll(ctx, W * 0.5, 0, W * 1.25, W * 1.0, wagA * 0.6, 7, P.fur === 'short' ? 0.05 : 0.1);
    ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = col; ctx.fill();
    return;
  }
  tubePath(ctx, 0, 0, c1x, c1y, c2x, c2y, x1, y1, W, W * w1, n, 0, 1, wave, bulge);
  ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke();
  ctx.fillStyle = col; ctx.fill();
  if (kind === 'plume' || P.fur === 'plush') { // fur strokes along the centre line (TB holds the samples)
    ctx.strokeStyle = pal.dark ? pal.light : pal.shade; ctx.lineWidth = ow * 0.8; ctx.globalAlpha = 0.6;
    ctx.beginPath();
    for (let i = 2; i < n - 1; i += 3) { const x = TB[i * 2], y = TB[i * 2 + 1]; ctx.moveTo(x - 3, y - 1); ctx.lineTo(x + 2, y + 1.5); }
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  // underside / tip colouring
  const tip = T.tailTip || P.pattern === 'collar' || P.pattern === 'tricolor';
  if (tip || (kind === 'curl' && P.pattern === 'mask' && !pal.accDark)) {
    if (tip) { tubePath(ctx, 0, 0, c1x, c1y, c2x, c2y, x1, y1, W, W * w1, n, 0.72, 1, wave, bulge); ctx.fillStyle = pal.accent; ctx.fill(); }
    else { tubePath(ctx, 0, 0, c1x, c1y, c2x, c2y, x1, y1, W * 0.45, W * w1 * 0.4, n, 0.15, 1, 0, bulge * 0.5); ctx.fillStyle = mix(pal.accent, pal.base, 0.25); ctx.fill(); }
  }
  if (kind === 'pom') {
    ctx.beginPath(); fluffEll(ctx, x1, y1, W * 3.2, W * 3.0, 0, 9, 0.1);
    ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = col; ctx.fill();
  }
}

// Base carriage angle of each tail type, in the body frame (0 = forward, PI = straight back; y down).
function tailCarriage(P) {
  switch (P.tail) {
    case 'curl': return Math.PI + 1.25;
    case 'otter': return Math.PI + 0.3;
    case 'thin': return Math.PI + 0.55;
    case 'pom': return Math.PI + 1.0;
    case 'stub': return Math.PI + 0.5;
    case 'plume': return P.T.tailUp ? Math.PI + 1.05 : Math.PI - 0.55;
  }
  return Math.PI + 0.5;
}

// Approximate tail tip (local units) for bounds / hit tests.
const TT = { x: 0, y: 0, rx: 0, ry: 0, a: 0 };
function tailGeom(r, P) {
  const tr = bodyPt(r, r[HX], r[HY], -P.hipRx * 0.85, -P.hipRy * 0.35, TT);
  TT.rx = tr.x; TT.ry = tr.y;
  const a = bodyAngle(r), fs = r[FLIP] < 0 ? -1 : 1;
  let ta = a + fs * (tailCarriage(P) - r[TANG]);
  if (r[TAILGROUND] > 0.5) ta = Math.PI - 0.12 + (P.tail === 'curl' ? 0.9 : 0);
  const tl = Math.max(P.tailLen, 14) * (P.tail === 'curl' ? 0.7 : P.tail === 'plume' ? 0.9 : 1.0);
  TT.a = ta; TT.x = TT.rx + Math.cos(ta) * tl; TT.y = TT.ry + Math.sin(ta) * tl;
  return TT;
}

// ---------- side view ----------
function bodyPath(ctx, P, r, L, crx, cry, hrx, hry, ccw, nbx, nby, hbx, hby) {
  const fur = P.fur;
  const fluff = fur === 'curly' ? 0.05 : fur === 'long' ? 0.07 : fur === 'plush' ? 0.035 : 0.016; // short coats get a hint of chest tufts
  const nf = fur === 'curly' ? 16 : 12;
  // chest (fluffy at the front/bottom) and hip
  if (fluff) fluffEll(ctx, 0, 0, crx, cry, 0, nf, fluff, ccw, fur === 'curly' ? 0 : 5.8, fur === 'curly' ? TAU : 2.6);
  else ell(ctx, 0, 0, crx, cry, 0, ccw);
  if (fluff) fluffEll(ctx, -L, 0, hrx, hry, 0, nf, fur === 'curly' ? fluff : fluff * 0.6, ccw, fur === 'curly' ? 0 : 1.2, fur === 'curly' ? TAU : 3.4);
  else ell(ctx, -L, 0, hrx, hry, 0, ccw);
  if (P.T.fluffBum && !fluff) fluffEll(ctx, -L - hrx * 0.1, -hry * 0.05, hrx * 0.95, hry * 0.9, 0, 9, 0.05, ccw, 2.2, 4.0);
  // connector: back line + belly (belly tuck; puppies get a round tummy)
  const tuck = lerp(0.55, 0.98, P.pp) * Math.min(cry, hry);
  const sag = fur === 'long' ? 0.18 * cry : 0;
  const by0 = cry * 0.86, by1 = hry * 0.82, ty0 = -cry * 0.97, ty1 = -hry * 0.92;
  const dip = P.pp > 0.4 ? -2 : 2;
  if (!ccw) {
    ctx.moveTo(0, by0);
    if (sag) { // feathered belly fringe
      const n = 5;
      for (let i = 1; i <= n; i++) { const u = i / n, x = -L * u, y = lerp(by0, by1, u) + sag;
        ctx.quadraticCurveTo(x + L / n * 0.5, y + sag * 0.9, x, lerp(by0, by1, u) + (i === n ? 0 : sag * 0.3)); }
    } else ctx.bezierCurveTo(-L * 0.3, tuck + (by0 - tuck) * 0.4, -L * 0.7, tuck + (by1 - tuck) * 0.4, -L, by1);
    ctx.lineTo(-L, ty1);
    ctx.bezierCurveTo(-L * 0.65, ty1 + dip, -L * 0.35, ty0 + dip, 0, ty0);
  } else {
    ctx.moveTo(0, ty0);
    ctx.bezierCurveTo(-L * 0.35, ty0 + dip, -L * 0.65, ty1 + dip, -L, ty1);
    ctx.lineTo(-L, by1);
    if (sag) {
      const n = 5;
      for (let i = n - 1; i >= 0; i--) { const u = i / n, x = -L * u, y = lerp(by0, by1, u) + sag;
        ctx.quadraticCurveTo(x - L / n * 0.5, y + sag * 0.9, x, lerp(by0, by1, u) + (i === 0 ? 0 : sag * 0.3)); }
    } else ctx.bezierCurveTo(-L * 0.7, tuck + (by1 - tuck) * 0.4, -L * 0.3, tuck + (by0 - tuck) * 0.4, 0, by0);
  }
  ctx.closePath();
  // neck
  capsule(ctx, nbx, nby, Math.min(cry * 0.8, P.headR * 0.7), hbx, hby, P.headR * 0.52, ccw);
}

function drawBody(ctx, P, r, o, ow) {
  const pal = P.pal;
  const a = bodyAngle(r), c = Math.cos(a), s = Math.sin(a);
  const fs = r[FLIP] < 0 ? -1 : 1, fl = fs * Math.max(0.1, Math.abs(r[FLIP]));
  const L = Math.hypot(r[SX] - r[HX], r[SY] - r[HY]);
  const crx = P.chestRx, cry = P.chestRy * (1 + r[BREATH]), hrx = P.hipRx, hry = P.hipRy;
  // neck in body frame
  const nbx = crx * 0.3, nby = -cry * 0.38;
  const dx = r[HDX] - r[SX], dy = r[HDY] - r[SY];
  const hbx = dx * c + dy * s, hby = (-dx * s + dy * c) / fl;
  ctx.save();
  ctx.translate(r[SX], r[SY]); ctx.rotate(a); ctx.scale(1, fl);
  ctx.beginPath();
  bodyPath(ctx, P, r, L, crx, cry, hrx, hry, fl < 0, nbx, nby, hbx, hby);
  ctx.restore();
  ctx.lineJoin = 'round';
  ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke();
  ctx.fillStyle = pal.base; ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.save();
  ctx.translate(r[SX], r[SY]); ctx.rotate(a); ctx.scale(1, fl);
  const pat = P.pattern, acc = pal.accent, lightAcc = !pal.accDark;
  ctx.beginPath();
  let any = false;
  if (pat === 'tricolor' || P.T.saddle) {
    ctx.fillStyle = P.T.saddle || '#2f2622';
    ctx.beginPath(); ell(ctx, -L * 0.55, -cry * 0.82, L * 0.68 + hrx * 0.2, cry * 0.62, 0.05); ctx.fill();
  }
  if (pat === 'chest' || pat === 'blaze' || pat === 'collar' || pat === 'tricolor' || pat === 'tan' || (pat === 'mask' && lightAcc)) {
    ctx.fillStyle = acc; ctx.beginPath();
    ell(ctx, crx * 0.5, cry * 0.3, crx * 0.62, cry * 0.85, 0.2);
    ell(ctx, nbx + crx * 0.1, nby + cry * 0.2, crx * 0.4, cry * 0.5, 0.6);
    if (pat !== 'tan' && pat !== 'chest') ell(ctx, -L * 0.45, Math.max(cry, hry) * 0.98, L * 0.62, Math.min(cry, hry) * 0.42);
    ctx.fill(); any = true;
  }
  if (pat === 'solid' || pat === 'socks') {
    ctx.fillStyle = mix(pal.base, acc, 0.55); ctx.globalAlpha = 0.55; ctx.beginPath();
    ell(ctx, -L * 0.45, Math.max(cry, hry) * 1.0, L * 0.6, Math.min(cry, hry) * 0.38);
    ell(ctx, crx * 0.55, cry * 0.45, crx * 0.45, cry * 0.6, 0.2);
    ctx.fill(); ctx.globalAlpha = 1;
  }
  void any;
  // fur lines: elbow + thigh crease
  ctx.strokeStyle = pal.line; ctx.lineWidth = ow * 0.9; ctx.lineCap = 'round'; ctx.globalAlpha = 0.55;
  ctx.beginPath();
  if (r[HAUNCH] < 0.5) ctx.arc(-L + hrx * 0.05, hry * 0.12, hry * 0.7, -1.25, 0.9);
  ctx.moveTo(crx * 0.2, cry * 0.85); ctx.quadraticCurveTo(crx * 0.05, cry * 0.45, crx * 0.25, cry * 0.15);
  if (P.fur === 'curly') { // little curls all over
    for (let i = 0; i < 9; i++) { const u = fract(i * 0.618 + 0.1), v = fract(i * 0.414 + 0.3);
      const x = lerp(crx * 0.6, -L - hrx * 0.5, u), y = lerp(-cry * 0.7, cry * 0.6, v);
      ctx.moveTo(x + 3, y); ctx.arc(x, y, 3, 0, Math.PI * 1.3); }
  } else if (P.fur !== 'short') { // fluffy ticks along the back
    for (let i = 1; i < 5; i++) { const x = -L * i / 5, y = -lerp(cry, hry, i / 5) * 0.78; ctx.moveTo(x - 3, y + 1); ctx.lineTo(x + 2, y + 4); }
  }
  ctx.stroke(); ctx.globalAlpha = 1;
  // mud
  if (o.dirty > 0.05) {
    const d = o.dirty, seed = ST.seed;
    ctx.fillStyle = 'rgba(112,80,52,' + (0.3 + 0.4 * d).toFixed(2) + ')';
    ctx.beginPath();
    const n = Math.round(2 + d * 7);
    for (let i = 0; i < n; i++) {
      const u = fract(seed * 3.7 + i * 0.618), v = fract(seed * 5.3 + i * 0.414);
      const x = lerp(crx * 0.6, -L - hrx * 0.6, u), y = lerp(-cry * 0.6, cry * 0.95, v * v * 0.6 + 0.4 * v);
      ell(ctx, x, y, 4 + 6 * d * fract(u * 7), 3 + 4 * d * fract(v * 5), u * 3);
    }
    ctx.fill();
    if (d > 0.4) { // dusty speckles
      ctx.fillStyle = 'rgba(90,64,40,0.45)'; ctx.beginPath();
      for (let i = 0; i < 10; i++) { const u = fract(seed * 9.1 + i * 0.37), v = fract(seed * 2.9 + i * 0.73); const x = lerp(crx, -L - hrx, u), y = lerp(-cry, cry, v); ctx.moveTo(x + 1.2, y); ctx.arc(x, y, 1.2, 0, TAU); }
      ctx.fill();
    }
  }
  ctx.restore();
  // volume shading (unflipped body frame, light from above)
  ctx.save();
  ctx.translate(r[SX], r[SY]); ctx.rotate(a); ctx.translate(-L / 2, 0);
  ctx.scale(L / 2 + crx * 1.2, Math.max(cry, hry) * 1.05);
  ctx.fillStyle = gBody; ctx.fillRect(-2.5, -1.6, 5, 3.2);
  ctx.restore();
  ctx.restore(); // clip
}

function drawHaunch(ctx, P, r, dirty) {
  const pal = P.pal, ow = P.ow;
  const a = bodyAngle(r);
  const hx = r[HX] + P.hipRx * 0.15, hy = r[HY] + P.hipRy * 0.08;
  const rot = clamp(a, -1.2, 0.3) * 0.35;
  // hind foot lying forward on the ground
  const px = r[BNX], py = r[BNY];
  const sm = socksMode(P);
  let pc = sm ? pal.accent : pal.base;
  if (dirty > 0.3) pc = mix(pc, '#7a5a3c', Math.min(0.6, dirty * 0.6));
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const fx = Math.min(px - P.pawRx * 1.6, hx + P.hipRx * 0.2);
  ctx.beginPath(); capsule(ctx, fx, py + 0.5, P.pawRy * 0.95, px, py, P.pawRy * 1.0);
  ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = sm === 2 ? pal.accent : pal.base; ctx.fill();
  paw(ctx, P, px, py, 0, pc, pal.outline, false, true);
  ctx.beginPath(); ell(ctx, hx, hy, P.hipRx * 0.9, P.hipRy * 0.78, rot);
  ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke();
  ctx.fillStyle = pal.base; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.translate(hx, hy); ctx.scale(P.hipRx, P.hipRy);
  ctx.fillStyle = gBody; ctx.fillRect(-1.2, -1.2, 2.4, 2.4);
  ctx.restore();
  ctx.strokeStyle = pal.line; ctx.globalAlpha = 0.5; ctx.lineWidth = ow * 0.9;
  ctx.beginPath(); ctx.ellipse(hx, hy, P.hipRx * 0.6, P.hipRy * 0.5, rot, -2.6, -0.9); ctx.stroke(); ctx.globalAlpha = 1;
}

function neckPoint(r, P, u, out) {
  const nb = neckBase(r, P, A3);
  out.x = lerp(nb.x, r[HDX], u); out.y = lerp(nb.y, r[HDY], u);
  return out;
}

function drawAccessory(ctx, P, r, item, front) {
  const ow = P.ow, R = P.headR;
  const col = item.color || '#d84a3a', dark = mix(col, '#2b1d18', 0.35);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (front) {
    // front view: band across the neck under the chin
    const y = FV.neckY, w = FV.neckW;
    if (item.style === 'bandana') {
      ctx.beginPath(); ctx.moveTo(-w * 1.05, y - 3); ctx.quadraticCurveTo(0, y + 6, w * 1.05, y - 3);
      ctx.lineTo(0, y + R * 0.95); ctx.closePath();
      ctx.lineWidth = ow * 2; ctx.strokeStyle = P.pal.outline; ctx.stroke(); ctx.fillStyle = col; ctx.fill();
      dots(ctx, 0, y + R * 0.3, R * 0.5, R * 0.35);
    } else {
      ctx.beginPath(); ctx.moveTo(-w, y - 4); ctx.quadraticCurveTo(0, y + 6, w, y - 4);
      ctx.lineWidth = 7 + ow * 2; ctx.strokeStyle = P.pal.outline; ctx.stroke();
      ctx.lineWidth = 7; ctx.strokeStyle = col; ctx.stroke();
      tag(ctx, 0, y + 7, ow);
    }
    return;
  }
  const nb = neckBase(r, P, A3);
  const na = Math.atan2(r[HDY] - nb.y, r[HDX] - nb.x);
  const p = neckPoint(r, P, 0.42, A4);
  const nw = Math.min(P.chestRy * 0.72, R * 0.62) * 0.98;
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(na);
  if (r[FLIP] < 0) ctx.scale(1, -1);
  if (item.style === 'bandana') {
    ctx.beginPath();
    ctx.moveTo(-3, -nw * 0.7); ctx.lineTo(4, nw * 1.0);
    ctx.quadraticCurveTo(-nw * 0.4, nw * 2.0, -nw * 1.1, nw * 2.05);
    ctx.quadraticCurveTo(-nw * 0.3, nw * 0.9, -7, -nw * 0.6); ctx.closePath();
    ctx.lineWidth = ow * 2; ctx.strokeStyle = P.pal.outline; ctx.stroke(); ctx.fillStyle = col; ctx.fill();
    dots(ctx, -nw * 0.3, nw * 1.0, nw * 0.4, nw * 0.6);
    ctx.beginPath(); ell(ctx, -2, -nw * 0.8, 4, 3.5); ctx.fillStyle = dark; ctx.fill(); ctx.lineWidth = ow; ctx.stroke();
  } else {
    ctx.beginPath(); ctx.moveTo(0, -nw * 1.02); ctx.quadraticCurveTo(-3, 0, 0, nw * 1.02);
    ctx.lineWidth = 7 + ow * 2; ctx.strokeStyle = P.pal.outline; ctx.stroke();
    ctx.lineWidth = 7; ctx.strokeStyle = col; ctx.stroke();
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath(); ctx.moveTo(1.5, -nw * 0.8); ctx.quadraticCurveTo(-1, 0, 1.5, nw * 0.5); ctx.stroke();
    tag(ctx, 0, nw * 1.02 + 5, ow);
  }
  ctx.restore();
}
function dots(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath();
  for (let i = 0; i < 5; i++) { const px = x + ((i * 0.618) % 1 - 0.5) * w, py = y + ((i * 0.37) % 1 - 0.5) * h; ctx.moveTo(px + 1.6, py); ctx.arc(px, py, 1.6, 0, TAU); }
  ctx.fill();
}
function tag(ctx, x, y, ow) {
  ctx.beginPath(); ctx.arc(x, y, 4.5, 0, TAU);
  ctx.lineWidth = ow * 1.5; ctx.strokeStyle = '#8a5a1c'; ctx.stroke(); ctx.fillStyle = '#f2c14e'; ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(x - 1.4, y - 1.4, 1.3, 0, TAU); ctx.fill();
}

function drawRuff(ctx, P, r) {
  // big neck ruff for long-coated / collar dogs
  const pal = P.pal;
  const p = neckPoint(r, P, 0.25, A4);
  const col = P.pattern === 'collar' ? pal.accent : pal.base;
  const rr = Math.min(P.chestRy, P.headR) * 0.95;
  ctx.beginPath(); fluffEll(ctx, p.x + 2, p.y + rr * 0.25, rr * 0.95, rr * 1.15, -0.3, 11, 0.09);
  ctx.lineWidth = P.ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = col; ctx.fill();
}

function effects(ctx, P, r, t, o) {
  if (r[ZZZ] > 0.5) {
    ctx.save();
    ctx.translate(r[HDX] + P.headR * 0.4, r[HDY] - P.headR * 1.1);
    const F = o.facing === -1 ? -1 : 1;
    ctx.scale(F, 1); // keep letters readable when mirrored
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) {
      const u = fract(t * 0.35 + i / 3);
      const a = Math.sin(u * Math.PI);
      ctx.globalAlpha = a;
      ctx.font = `900 ${Math.round(10 + u * 12)}px Nunito, sans-serif`;
      ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff'; ctx.fillStyle = '#7b6ca8';
      const x = F * (u * 26 + Math.sin(u * 7 + i) * 4), y = -u * 42;
      ctx.strokeText('z', x, y); ctx.fillText('z', x, y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }
  if (r[DIG] > 0.5) { // flying dirt
    const ox = (r[FNX] + r[FFX]) / 2, oy = 0;
    ctx.fillStyle = '#8a6440';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const u = fract(t * 1.6 + i / 8);
      const vx = -(40 + (i * 37) % 50), vy = -(50 + (i * 23) % 40);
      const x = ox + vx * u, y = oy + vy * u + 120 * u * u;
      const rr = 2 + (i % 3);
      if (y < 2) { ctx.moveTo(x + rr, y); ctx.arc(x, y, rr, 0, TAU); }
    }
    ctx.fill();
    ctx.fillStyle = 'rgba(138,100,64,0.6)';
    ctx.beginPath(); ell(ctx, ox - 6, -1, 16, 4); ctx.fill();
  }
  if (o.dirty > 0.6) { // stink wiggles
    ctx.strokeStyle = 'rgba(140,150,90,0.6)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const bx = lerp(r[HX], r[SX], i / 2) - 4, by = Math.min(r[SY] - P.chestRy, r[HY] - P.hipRy) - 8 - fract(t * 0.5 + i * 0.3) * 14;
      ctx.moveTo(bx, by);
      for (let k = 1; k <= 4; k++) ctx.lineTo(bx + Math.sin(t * 4 + k + i) * 3, by - k * 4);
    }
    ctx.stroke();
  }
}

function drawSide(ctx, dog, o, P, r, t, K, F, scx) {
  const pal = P.pal, ow = P.ow;
  ctx.save();
  ctx.translate(o.x, o.y);
  // ground shadow
  if (o.shadow !== false) {
    const cx = (r[SX] + r[HX]) / 2 * K * F * scx;
    const w = (Math.abs(r[SX] - r[HX]) + P.chestRx + P.hipRx) * K * 0.6 * Math.max(0.35, Math.abs(scx));
    const f = 1 / (1 + r[LIFT] / 60);
    ctx.fillStyle = 'rgba(59,42,34,' + (0.2 * f).toFixed(3) + ')';
    ctx.beginPath(); ctx.ellipse(cx, 0, w * f + 4, (6 + 4 * K) * f, 0, 0, TAU); ctx.fill();
  }
  ctx.scale(F * K * scx, K);
  ctx.translate(0, -r[LIFT]);
  if (r[SQY] !== 1) ctx.scale(1 / Math.sqrt(r[SQY]), r[SQY]);
  if (r[ROT]) { const px = (r[SX] + r[HX]) / 2, py = r[ROTY] || (r[SY] + r[HY]) / 2; ctx.translate(px, py); ctx.rotate(r[ROT]); ctx.translate(-px, -py); }

  const dirty = o.dirty || 0;
  const look = applyLook(o, r, K, F * Math.sign(scx || 1), 'side');
  const stiff = r[STIFF] > 0.5;
  const fr = frontRoot(r, P, A1), hr = hindRoot(r, P, A2);
  const frx = fr.x, fry = fr.y, hrx = hr.x, hry = hr.y;
  // far legs
  leg(ctx, P, frx - 3, fry, r[FFX], r[FFY], true, true, stiff, dirty);
  if (r[HAUNCH] < 0.5) leg(ctx, P, hrx + 3, hry, r[BFX], r[BFY], false, true, stiff, dirty);
  else { // far hind foot peeks out
    paw(ctx, P, r[BFX], r[BFY], 0, pal.far, pal.outline, false, false);
  }
  // tail
  const a = bodyAngle(r), fs = r[FLIP] < 0 ? -1 : 1;
  const wagHz = 6 + 12 * ST.wag;
  const ex = EXP[ST.exp];
  const wagA = Math.sin(t * wagHz) * (0.08 + 0.5 * ST.wag) * r[TAMP];
  let tAng = tailCarriage(P) - r[TANG] - ex.tail * 0.8;
  const tr = bodyPt(r, r[HX], r[HY], -P.hipRx * 0.85, -P.hipRy * 0.35, A3);
  let worldA = a + fs * tAng;
  if (r[TAILGROUND] > 0) {
    const ground = Math.PI - 0.12 + (P.tail === 'curl' ? 0.9 : 0);
    worldA = lerp(worldA, ground, clamp(r[TAILGROUND], 0, 1) * (P.tail === 'stub' ? 0 : 1));
  }
  const tailFront = (P.tail === 'curl' || (P.tail === 'plume' && P.T.tailUp)) && r[TAILGROUND] < 0.5;
  const drawT = () => {
    ctx.save(); ctx.translate(tr.x, tr.y); ctx.rotate(worldA + wagA * fs); ctx.scale(1, fs);
    tail(ctx, P, wagA, false); ctx.restore();
  };
  if (!tailFront) drawT();
  // near legs behind the body
  if (r[FRONTOVER] < 0.5) leg(ctx, P, frx, fry, r[FNX], r[FNY], true, false, stiff, dirty);
  if (r[HAUNCH] < 0.5) leg(ctx, P, hrx, hry, r[BNX], r[BNY], false, false, stiff, dirty);
  drawBody(ctx, P, r, o, ow);
  if (r[HAUNCH] >= 0.5) drawHaunch(ctx, P, r, dirty);
  if (r[FRONTOVER] >= 0.5) leg(ctx, P, frx, fry, r[FNX], r[FNY], true, false, stiff, dirty);
  if (tailFront) drawT();
  if (P.T.ruff || P.fur === 'long') drawRuff(ctx, P, r);
  const accId = o.accessory !== undefined ? o.accessory : dog.accessory;
  const item = accId && ITEMS[accId];
  if (item) drawAccessory(ctx, P, r, item, false);
  // head
  ctx.save();
  ctx.translate(r[HDX], r[HDY]);
  ctx.rotate(r[HANG] + ST.tilt * fs + look);
  if (r[HFLIP] < 0) ctx.scale(1, -1);
  drawHead(ctx, P, ST);
  ctx.restore();
  effects(ctx, P, r, t, o);
  ctx.restore();
}

// ---------- front view ----------
const FV = { neckY: 0, neckW: 0, headX: 0, headY: 0, chestY: 0, chestW: 0, chestH: 0, tumY: 0, earY: 0 };
const FRONT_POSES = { stand: 1, sit: 1, lie: 1, sleep: 1, beg: 1, shake: 1 };
const frontMem = new Map();
const FRONT_HEAD = 1.1;

function frontLayout(P, pose, t) {
  const cw = P.chestRy * 0.92 * (P.build === 'stocky' ? 1.15 : P.build === 'slim' ? 0.9 : 1);
  const ch = P.chestRy * 1.12;
  const br = Math.sin(t * (pose === 'sleep' ? 1.1 : 2.2));
  FV.chestW = cw; FV.chestH = ch * (1 + br * 0.015);
  if (pose === 'stand') FV.chestY = -(P.legLen * 0.92 + ch * 0.55);
  else if (pose === 'lie' || pose === 'sleep') FV.chestY = -ch * 0.72;
  else FV.chestY = -(P.legLen * 0.62 + ch * 0.62 + P.hipRy * 0.35);
  if (pose === 'beg') FV.chestY -= P.legLen * 0.12;
  FV.chestY += br * 0.4;
  FV.neckY = FV.chestY - ch * 0.78;
  FV.neckW = Math.min(cw * 0.78, P.headR * 0.72);
  FV.headX = 0;
  FV.headY = FV.neckY - P.headR * (pose === 'sleep' ? 0.15 : pose === 'lie' ? 0.6 : 0.8) + br * 0.5;
  if (pose === 'sleep') FV.headY = -P.headR * 0.95 - P.pawRy;
  FV.tumY = pose === 'stand' ? FV.chestY + ch * 0.55 : -P.hipRy * 0.85;
}

function drawFront(ctx, dog, o, P, t, K, F, sx) {
  const pal = P.pal, ow = P.ow;
  const pose = FRONT_POSES[o.pose] ? o.pose : 'sit';
  frontLayout(P, pose, t);
  if (o.blend !== false) { // ease layout changes between front poses
    const key = o.key ?? dog.id ?? 'dog', now = performance.now() / 1000;
    let m = frontMem.get(key);
    if (!m || now - m.at > 0.5) { m = { c: FV.chestY, h: FV.headY, u: FV.tumY, at: now }; frontMem.set(key, m); if (frontMem.size > 64) frontMem.clear(); }
    const k = 1 - Math.exp(-(now - m.at) * 11); m.at = now;
    m.c = lerp(m.c, FV.chestY, k); m.h = lerp(m.h, FV.headY, k); m.u = lerp(m.u, FV.tumY, k);
    FV.chestY = m.c; FV.headY = m.h; FV.tumY = m.u; FV.neckY = FV.chestY - FV.chestH * 0.78;
  }
  const cw = FV.chestW, ch = FV.chestH;
  ctx.save();
  ctx.translate(o.x, o.y);
  if (o.shadow !== false) {
    ctx.fillStyle = 'rgba(59,42,34,0.2)';
    ctx.beginPath(); ctx.ellipse(0, 0, (cw * 1.5 + 10) * K * sx, (7 + 5 * K), 0, 0, TAU); ctx.fill();
  }
  ctx.scale(K * sx, K);
  const dirty = o.dirty || 0;
  FRIG[HDY] = FV.headY;
  const tilt = applyLook(o, FRIG, K, 1, 'front');
  const sm = socksMode(P);
  const lie = pose === 'lie' || pose === 'sleep', stand = pose === 'stand';
  // tail behind (wagging over one side)
  const wagHz = 6 + 12 * ST.wag;
  const wagA = Math.sin(t * wagHz) * (0.15 + 0.6 * ST.wag) * (pose === 'sleep' ? 0.1 : 1);
  {
    const side = F;
    const tx = side * cw * 0.55, ty = lie ? -P.hipRy * 0.9 : stand ? FV.chestY + ch * 0.1 : -P.hipRy * 0.7;
    const sad = ST.exp === 'sad' ? 0.9 : 0;
    ctx.save(); ctx.translate(tx, ty);
    ctx.rotate(-Math.PI / 2 + side * (lie ? 1.2 : 0.75 + sad) + wagA);
    if (side < 0) ctx.scale(1, -1);
    tail(ctx, P, wagA, false);
    ctx.restore();
  }
  // hind legs / haunches
  const hipW = cw * (lie ? 1.05 : 0.92);
  const pcol = (c) => (dirty > 0.3 ? mix(c, '#7a5a3c', Math.min(0.6, dirty * 0.6)) : c);
  if (stand) {
    for (const s of SIDES) leg(ctx, P, s * cw * 0.5, FV.chestY + ch * 0.4, s * cw * 0.62, -P.pawRy, false, true, false, dirty);
  } else {
    for (const s of SIDES) {
      ctx.beginPath(); ell(ctx, s * hipW, -P.hipRy * 0.72, P.hipRy * 0.72, P.hipRy * 0.82, s * 0.15);
      ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = pal.base; ctx.fill();
      ctx.save(); ctx.clip(); ctx.translate(s * hipW, -P.hipRy * 0.72); ctx.scale(P.hipRy, P.hipRy); ctx.fillStyle = gBody; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
      paw(ctx, P, s * (hipW + P.hipRy * 0.35) - P.pawRx * 0.3, -P.pawRy * 0.95, 0, pcol(sm ? pal.accent : pal.base), pal.outline, false, true);
    }
  }
  // body (chest + tummy + neck) union
  ctx.beginPath();
  const fur = P.fur, fluff = fur === 'curly' ? 0.05 : fur === 'long' ? 0.07 : fur === 'plush' ? 0.035 : 0;
  if (fluff) fluffEll(ctx, 0, FV.chestY, cw, ch, 0, 14, fluff, false, fur === 'curly' ? 0 : 0.3, fur === 'curly' ? TAU : 2.8);
  else ell(ctx, 0, FV.chestY, cw, ch);
  if (!stand) ell(ctx, 0, lie ? -ch * 0.5 : FV.tumY, cw * (lie ? 1.15 : 0.9), lie ? ch * 0.5 : P.hipRy * 0.85);
  capsule(ctx, 0, FV.chestY - ch * 0.4, FV.neckW, 0, FV.headY, P.headR * 0.55);
  ctx.lineJoin = 'round';
  ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke();
  ctx.fillStyle = pal.base; ctx.fill();
  ctx.save(); ctx.clip();
  const pat = P.pattern;
  if (pat !== 'solid' && pat !== 'socks' && !(pat === 'mask' && pal.accDark)) {
    ctx.fillStyle = pal.accent; ctx.beginPath();
    ell(ctx, 0, FV.chestY + ch * 0.15, cw * (pat === 'tan' ? 0.4 : 0.62), ch * 0.95);
    if (!stand) ell(ctx, 0, FV.tumY, cw * 0.55, P.hipRy * 0.7);
    ctx.fill();
  } else {
    ctx.fillStyle = pal.accDark ? mix(pal.base, '#ffffff', 0.25) : mix(pal.base, pal.accent, 0.5); ctx.beginPath(); ell(ctx, 0, FV.chestY + ch * 0.3, cw * 0.5, ch * 0.7); ctx.fill();
  }
  if (dirty > 0.05) {
    ctx.fillStyle = 'rgba(112,80,52,' + (0.3 + 0.4 * dirty).toFixed(2) + ')'; ctx.beginPath();
    for (let i = 0; i < 2 + dirty * 6; i++) { const u = fract(ST.seed * 3.1 + i * 0.618), v = fract(ST.seed * 1.7 + i * 0.41); ell(ctx, (u - 0.5) * cw * 1.6, FV.chestY + (v - 0.3) * ch * 1.4, 4 + 5 * dirty, 3 + 3 * dirty, u * 3); }
    ctx.fill();
  }
  // fur ticks on the chest
  ctx.strokeStyle = pal.line; ctx.globalAlpha = 0.5; ctx.lineWidth = ow * 0.9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-cw * 0.15, FV.chestY + ch * 0.2); ctx.lineTo(-cw * 0.05, FV.chestY + ch * 0.38);
  ctx.moveTo(cw * 0.15, FV.chestY + ch * 0.2); ctx.lineTo(cw * 0.05, FV.chestY + ch * 0.38); ctx.stroke(); ctx.globalAlpha = 1;
  ctx.translate(0, FV.chestY); ctx.scale(cw * 1.3, ch * 1.3); ctx.fillStyle = gFront; ctx.fillRect(-2, -2, 4, 4);
  ctx.restore();
  // front legs
  const legTop = FV.chestY + ch * 0.25;
  for (const s of SIDES) {
    const lx = s * cw * 0.45;
    if (lie) {
      // forearms reaching toward the camera
      paw(ctx, P, lx - P.pawRx * 0.3, -P.pawRy * 0.6, 0, pcol(sm ? pal.accent : pal.base), pal.outline, false, true, 1.2);
      continue;
    }
    const raised = (pose === 'beg') || (pose === 'shake' && s === -F);
    if (raised) continue;
    ctx.lineCap = 'round';
    const by = -P.pawRy * 0.9;
    ctx.strokeStyle = pal.outline; ctx.lineWidth = P.legW * 1.05 + ow * 2; strokeSeg(ctx, lx, legTop, lx * 1.04, by);
    ctx.strokeStyle = pal.base; ctx.lineWidth = P.legW * 1.05; strokeSeg(ctx, lx, legTop, lx * 1.04, by);
    if (sm === 2) { ctx.strokeStyle = pal.accent; ctx.lineWidth = P.legW * 1.05; strokeSeg(ctx, lx * 1.02, lerp(legTop, by, 0.5), lx * 1.04, by); }
    paw(ctx, P, lx * 1.04 - P.pawRx * 0.28, by, 0, pcol(sm ? pal.accent : pal.base), pal.outline, false, true, 1.05);
  }
  if (P.T.ruff || P.fur === 'long') {
    ctx.beginPath(); fluffEll(ctx, 0, FV.neckY + P.headR * 0.35, FV.neckW * 1.45, P.headR * 0.8, 0, 12, 0.09);
    ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = P.pattern === 'collar' ? pal.accent : pal.base; ctx.fill();
  }
  // head
  ctx.save();
  ctx.translate(FV.headX, FV.headY);
  ctx.rotate(ST.tilt + tilt + (pose === 'sleep' ? 0.15 : 0));
  ctx.scale(FRONT_HEAD, FRONT_HEAD); // close-ups read better with a slightly bigger face
  drawHead(ctx, P, ST);
  ctx.restore();
  const accId = o.accessory !== undefined ? o.accessory : dog.accessory;
  const item = accId && ITEMS[accId];
  if (item && pose !== 'sleep') { FV.neckY = Math.max(FV.neckY, FV.headY + P.headR * 0.95); drawAccessory(ctx, P, null, item, true); }
  // raised paws in front of the chest
  for (const s of SIDES) {
    const raised = (pose === 'beg') || (pose === 'shake' && s === -F);
    if (!raised) continue;
    const bob = Math.sin(t * (pose === 'beg' ? 3.2 : 7)) * 2;
    const px = s * cw * (pose === 'shake' ? 0.55 : 0.4), py = pose === 'shake' ? FV.chestY + ch * 0.35 + bob : FV.chestY + ch * 0.05 + bob;
    ctx.lineCap = 'round';
    const sx0 = s * cw * 0.45, sy0 = legTop - ch * 0.2;
    ctx.strokeStyle = pal.outline; ctx.lineWidth = P.legW + ow * 2; strokeSeg(ctx, sx0, sy0, px, py);
    ctx.strokeStyle = pal.base; ctx.lineWidth = P.legW; strokeSeg(ctx, sx0, sy0, px, py);
    paw(ctx, P, px - P.pawRx * 0.3, py, Math.PI, pcol(sm ? pal.accent : pal.base), pal.outline, pose === 'shake', pose !== 'shake', pose === 'shake' ? 1.35 : 1.1);
  }
  if (pose === 'sleep') effects(ctx, P, ZR(FV.headX, FV.headY), t, o);
  ctx.restore();
}
const ZRIG = new Float32Array(RIG_N);
const FRIG = new Float32Array(RIG_N); FRIG[HFLIP] = 1;
function ZR(x, y) { ZRIG.fill(0); ZRIG[ZZZ] = 1; ZRIG[HDX] = x; ZRIG[HDY] = y; ZRIG[SX] = 10; ZRIG[HX] = -10; return ZRIG; }

// ---------- public API ----------
const WORLD = 0.92; // global art scale: an adult retriever is ~235px long (nose to tail tip) at scale 1
export function dogSize(dog, now) {
  return proportions(dog, now ?? Date.now()).k;
}

function prep(dog, o) {
  const now = o.now ?? Date.now();
  const P = proportions(dog, now);
  const t = (o.t || 0) * (1 - 0.22 * P.sen);
  const sc = o.scale ?? 1;
  const K = sc * P.k * WORLD;
  const F = o.facing === -1 ? -1 : 1;
  P.ow = P.owBase * Math.pow(Math.max(0.2, sc), -0.4); // outlines grow gently, not linearly, when zoomed in
  return { P, t, K, F };
}

export function drawDog(ctx, dog, o) {
  grads(ctx);
  const { P, t, K, F } = prep(dog, o);
  let view = o.view === 'front' ? 'front' : 'side';
  let pose = o.pose || 'stand';
  if (view === 'front' && !FRONT_POSES[pose] && pose !== 'spin') view = 'side';
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (pose === 'spin') {
    const ang = t * TAU * 0.85, c = Math.cos(ang);
    poseRig('spin', RIG, P, t);
    const r = RIG;
    setupState(dog, o, P, r, t);
    if (Math.abs(c) < 0.3 && Math.sin(ang) > 0) { // facing the camera mid-turn
      const oo = SPIN_O; Object.assign(oo, o); oo.pose = 'stand'; oo.view = 'front';
      drawFront(ctx, dog, oo, P, t, K, F, 0.75 + Math.abs(c));
    } else {
      drawSide(ctx, dog, o, P, r, t, K, F * (c < 0 ? -1 : 1), 0.3 + 0.7 * Math.abs(c));
    }
    ctx.restore();
    return;
  }
  const r = rigFor(dog, o, P, view === 'front' ? 'stand' : pose, t);
  setupState(dog, o, P, r, t);
  if (view === 'front') {
    ST.mouth = (pose === 'sleep') ? 0 : ST.mouth;
    ST.eyesClosed = pose === 'sleep' ? 1 : 0;
    ST.earSwing = 0;
    drawFront(ctx, dog, o, P, t, K, F, 1);
  } else drawSide(ctx, dog, o, P, r, t, K, F, 1);
  ctx.restore();
}
const SPIN_O = {};

// ----- geometry queries (bounds, anchors, hit testing) -----
function toLocal(o, r, K, F, p, out) {
  out.x = (p.x - o.x) / (K * F);
  out.y = (p.y - o.y) / K + (r ? r[LIFT] : 0);
  return out;
}
const QR = new Float32Array(RIG_N);
function queryRig(dog, o, P, t) {
  const pose = o.pose || 'stand';
  poseRig(pose === 'spin' ? 'walk' : pose, QR, P, t);
  const key = o.key ?? dog.id ?? 'dog';
  const m = blendMem.get(key);
  if (m && o.blend !== false && m.pose === pose) QR.set(m.last); // match what was drawn
  return QR;
}
function sideView(o) { return !(o.view === 'front' && FRONT_POSES[o.pose || 'stand']); }

export function dogBounds(dog, o) {
  const { P, t, K, F } = prep(dog, o);
  if (!sideView(o)) {
    frontLayout(P, FRONT_POSES[o.pose] ? o.pose : 'sit', t);
    const w = (FV.chestW * 1.9 + P.headR * 0.6) * K;
    const top = (FV.headY - P.headR * 1.9) * K;
    return { x: o.x - w / 2 - 4, y: o.y + top, w: w + 8, h: -top + 4 };
  }
  const r = queryRig(dog, o, P, t);
  const tg = tailGeom(r, P);
  let x0 = Math.min(r[HX] - P.hipRx, tg.x - P.tailW, r[FNX] - P.pawRx, r[BNX] - P.pawRx, r[HDX] - P.headR * 1.1) - 4;
  const x1 = Math.max(r[SX] + P.chestRx, r[HDX] + P.headR * 0.9 + P.snoutLen + P.snoutR, r[FNX] + P.pawRx * 1.4, tg.x + P.tailW) + 4;
  const y0 = Math.min(r[SY] - P.chestRy, r[HY] - P.hipRy, r[HDY] - P.headR * (P.ear === 'prick' || P.ear === 'tipped' ? 1.75 : 1.25), r[FNY] - P.pawRy, r[BNY] - P.pawRy, tg.y - P.tailW * 1.5) - r[LIFT] - 4;
  const y1 = 2;
  const ax = F > 0 ? o.x + x0 * K : o.x - x1 * K;
  return { x: ax, y: o.y + y0 * K, w: (x1 - x0) * K, h: (y1 - y0) * K };
}

const LP = { x: 0, y: 0 };
export function dogAnchors(dog, o) {
  const { P, t, K, F } = prep(dog, o);
  if (!sideView(o)) {
    frontLayout(P, FRONT_POSES[o.pose] ? o.pose : 'sit', t);
    const hy = o.y + FV.headY * K;
    return { head: { x: o.x, y: hy - P.headR * K * 0.6 }, mouth: { x: o.x, y: hy + P.headR * K * 0.55 }, tail: { x: o.x + F * FV.chestW * K, y: o.y - P.hipRy * K }, back: { x: o.x, y: o.y + (FV.chestY - FV.chestH) * K } };
  }
  const r = queryRig(dog, o, P, t);
  const X = (lx) => o.x + lx * K * F, Y = (ly) => o.y + (ly - r[LIFT]) * K;
  const sl = P.snoutLen + P.headR * 0.6;
  const ha = r[HANG];
  const mx = r[HDX] + Math.cos(ha) * sl - Math.sin(ha) * P.headR * 0.45, my = r[HDY] + Math.sin(ha) * sl + Math.cos(ha) * P.headR * 0.45;
  const tr = bodyPt(r, r[HX], r[HY], -P.hipRx * 0.85, -P.hipRy * 0.35, LP);
  return {
    head: { x: X(r[HDX]), y: Y(r[HDY] - P.headR * 0.9) },
    mouth: { x: X(mx), y: Y(my) },
    tail: { x: X(tr.x), y: Y(tr.y) },
    back: { x: X((r[SX] + r[HX]) / 2), y: Y(Math.min(r[SY] - P.chestRy, r[HY] - P.hipRy)) },
  };
}

const HP = { x: 0, y: 0 };
export function dogHitTest(dog, o, p) {
  const { P, t, K, F } = prep(dog, o);
  const tol = 8 / K; // finger tolerance (local units)
  if (!sideView(o)) {
    const pose = FRONT_POSES[o.pose] ? o.pose : 'sit';
    frontLayout(P, pose, t);
    const x = (p.x - o.x) / K, y = (p.y - o.y) / K;
    const R = P.headR * FRONT_HEAD;
    const hx = x - FV.headX, hy = y - FV.headY;
    // ears: upper sides of the head
    const earY = P.ear === 'prick' || P.ear === 'tipped' ? -R * 0.95 : -R * 0.2;
    const earX = P.ear === 'prick' || P.ear === 'tipped' ? R * 0.6 : R * 1.0;
    for (const s of SIDES) if (Math.hypot(hx - s * earX, hy - earY) < R * 0.5 + tol) return 'ears';
    if ((hx * hx) / ((R * 1.05 + tol) ** 2) + (hy * hy) / ((R * 1.0 + tol) ** 2) <= 1 || (Math.abs(hx) < R * 0.6 && hy > 0 && hy < R * 1.15)) {
      return hy > R * 0.42 ? 'chin' : 'head';
    }
    const cw = FV.chestW, ch = FV.chestH;
    const dxs = x / (cw + tol), dys = (y - FV.chestY) / (ch + tol);
    if (dxs * dxs + dys * dys <= 1) return y < FV.chestY - ch * 0.45 ? 'back' : 'belly';
    const tx = F * cw * 0.55 + F * P.tailLen * 0.5, ty = -P.hipRy - P.tailLen * 0.4;
    if (Math.hypot(x - tx, y - ty) < P.tailLen * 0.45 + tol) return 'tail';
    if (Math.abs(x) < cw * 1.6 + tol && y < 4 && y > FV.chestY - tol) return y > FV.tumY - P.hipRy * 0.5 && Math.abs(x) < cw * 0.7 ? 'belly' : 'body';
    return null;
  }
  const r = queryRig(dog, o, P, t);
  const lp = toLocal(o, r, K, F, p, HP);
  const x = lp.x, y = lp.y;
  const R = P.headR;
  // head frame
  const ha = r[HANG];
  const dx = x - r[HDX], dy = y - r[HDY];
  const c = Math.cos(-ha), s = Math.sin(-ha);
  const hx = dx * c - dy * s, hy = (dx * s + dy * c) * (r[HFLIP] < 0 ? -1 : 1);
  // ears
  const prick = P.ear === 'prick' || P.ear === 'tipped';
  if (prick ? (hy < -R * 0.6 && hy > -R * 1.75 && Math.abs(hx) < R * 0.95) : (Math.hypot(hx + R * 0.55, hy - R * 0.3) < R * 0.5 + tol)) return 'ears';
  const sl = P.snoutLen + R * 0.6;
  const inHead = (hx * hx) / ((R + tol) ** 2) + (hy * hy) / ((R * 0.95 + tol) ** 2) <= 1;
  const inSnout = hx > 0 && hx < sl + R * 0.35 + tol && hy > -P.snoutR * 0.6 && hy < R * 0.75 + tol;
  if (inHead || inSnout) return hy > R * 0.4 || (inSnout && !inHead && hy > R * 0.3) ? 'chin' : 'head';
  // tail (approx straight segment from root)
  const tg = tailGeom(r, P);
  if (distSeg(x, y, tg.rx, tg.ry, tg.x, tg.y) < P.tailW * 0.8 + tol) return 'tail';
  const a = bodyAngle(r), fs = r[FLIP] < 0 ? -1 : 1;
  // body (body frame)
  const L = Math.hypot(r[SX] - r[HX], r[SY] - r[HY]);
  const bc = Math.cos(-a), bs = Math.sin(-a);
  const bx0 = x - r[SX], by0 = y - r[SY];
  const bx = bx0 * bc - by0 * bs, by = (bx0 * bs + by0 * bc) * fs;
  const rad = lerp(P.chestRy, P.hipRy, clamp(-bx / L, 0, 1));
  if (bx < P.chestRx + tol && bx > -L - P.hipRx - tol && Math.abs(by) < rad + tol) {
    const inEnd = bx > 0 ? (bx * bx) / ((P.chestRx + tol) ** 2) + (by * by) / ((P.chestRy + tol) ** 2) <= 1
      : bx < -L ? ((bx + L) ** 2) / ((P.hipRx + tol) ** 2) + (by * by) / ((P.hipRy + tol) ** 2) <= 1 : true;
    if (inEnd) return by > rad * 0.3 ? 'belly' : 'back';
  }
  // neck counts as back
  const nb = neckBase(r, P, LP);
  if (distSeg(x, y, nb.x, nb.y, r[HDX], r[HDY]) < R * 0.55 + tol) return 'back';
  // legs
  const fr = frontRoot(r, P, A1), hr = hindRoot(r, P, A2);
  if (distSeg(x, y, fr.x, fr.y, r[FNX], r[FNY]) < P.legW + tol || distSeg(x, y, hr.x, hr.y, r[BNX], r[BNY]) < P.legW + tol ||
      distSeg(x, y, fr.x, fr.y, r[FFX], r[FFY]) < P.legW + tol || distSeg(x, y, hr.x, hr.y, r[BFX], r[BFY]) < P.legW + tol) return 'body';
  return null;
}
function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const u = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
  return Math.hypot(px - ax - dx * u, py - ay - dy * u);
}
