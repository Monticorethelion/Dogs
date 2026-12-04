// Dog renderer: procedural, soft, hand-drawn-feeling vector dogs (side view, 3/4 view, front view).
// Contract (keep the signatures stable; other scenes rely on them):
//
// drawDog(ctx, dog, opts)
//   dog:  a dog object from state.js (uses breed, coat, birthAt, accessory, needs, etc.)
//   opts: { x, y,            // ground point under the dog's feet (logical px)
//           scale = 1,        // extra scale (1 = normal on-screen size in the home room)
//           facing = 1,       // 1 = facing right, -1 = facing left
//           view = 'side',    // 'side' | 'three4' | 'front' (front = facing the camera, used for petting close-ups)
//           turn,             // optional 0..1: continuous turn toward the camera (0 side, 0.5 = 'three4', 1 front);
//                             //   overrides view. Animate it to turn smoothly. >= 0.72 uses the front rig (front poses only;
//                             //   other poses stop at 3/4). With lookAt the dog also turns toward a target below / behind it.
//           pose = 'stand',   // stand | sit | lie | sleep | walk | run | beg | roll | belly | jump | eat | drink | shake | spin | playdead | bow | dig
//           t = 0,            // animation time in seconds (drive gaits, breathing, tail)
//           expression = 'happy', // happy | neutral | sad | excited | sleepy | curious | blissful
//           tailWag = 0.5,    // 0..1 wag intensity
//           lookAt = null,    // {x,y} point the head/eyes turn toward
//           dirty = 0,        // 0..1 dirt overlay
//           now = Date.now() }// clock used for growth (puppy/young/adult/senior proportions)
//   Extra optional opts: blend (default true: smooth pose changes, keyed by `key` or dog.id),
//           shadow (default true), accessory / headwear (override dog.accessory / dog.headwear; null = none).
//   petting = { x, y, region } while a finger touches the dog (same coordinate space as x/y and lookAt; region from
//           dogHitTest: head | chin | ears | back | belly | chest | tail | body). The dog pushes its head up toward the
//           touch (chin lifts for 'chin'), closes its eyes blissfully, flattens its ears softly, wags fast with a motion
//           blur, leans / arches into back strokes and paddles a hind leg on belly / chest rubs. Eases in and out per
//           `key`, so just stop passing it when the finger lifts.
//   panting = 0..1     warm / just played: mouth open, tongue out. Otherwise idle faces vary by dog.personality
//           (energy -> how often it pants in bouts, shy -> smaller smile / glances away, cuddly -> blush); a closed-mouth
//           smile is the default resting face.
//   Worn items: dog.accessory (neck slot: collar | bandana | bow tie | sweater | charm; a head item here still works)
//           + dog.headwear (head slot: hat | bow). Items with `charm` (shell | key | feather | moon | acorn | seaglass |
//           fossil) or style 'charm' hang a swinging charm; Fossil Tiara (hat crown + charm fossil) draws a shell tiara.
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
import { neckSide, neckFront, sweaterSide, sweaterFront, sleeveFront, headItem, setAccTime } from './accessory.js';

const {
  SX, SY, HX, HY, FLIP, HDX, HDY, HANG, YAW, HFLIP, FNX, FNY, FFX, FFY, BNX, BNY, BFX, BFY,
  TANG, TAMP, LIFT, ROT, ROTY, HAUNCH, EYES, MOUTH, TONGUE, EAR, EARSWING, FRONTOVER, BREATH, DIG, ZZZ, STIFF, SQY,
  PEEK, CHEW, LAP, TAILGROUND, BEND, EARLAG, TAILLAG, EARB, BACKV, RIG_N, poseRig, bodyAngle, bodyPt, frontRoot, hindRoot, neckBase,
  moodLayer, moodTimeScale, MOOD,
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

let gBody = null, gFront = null, gLight = null;
function grads(ctx) {
  if (gBody) return;
  gLight = ctx.createLinearGradient(0, -1, 0, 1);
  gLight.addColorStop(0, 'rgba(110,75,50,0.1)'); gLight.addColorStop(0.3, 'rgba(110,75,50,0)');
  gLight.addColorStop(0.55, 'rgba(110,75,50,0.05)'); gLight.addColorStop(1, 'rgba(110,75,50,0.32)');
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
  ST.earLag = r[EARLAG]; ST.tailLag = r[TAILLAG]; ST.earStretch = 1; ST.earFlap = 0; ST.tear = 0;
  // body language layered on the pose: mood drives posture, tail, ears and weight (see pose.js moodLayer)
  const upright = pose === 'stand' || pose === 'sit' || pose === 'walk' || pose === 'run';
  if (o.view !== 'front') moodLayer(r, P, t, exp, pose);
  else { MOOD.earAsym = exp === 'curious' ? 0.9 : 0; MOOD.earPin = exp === 'sad' ? 1 : exp === 'sleepy' ? 0.4 : 0; MOOD.wagHz = exp === 'excited' ? 1.35 : exp === 'curious' ? 0.6 : exp === 'sleepy' ? 0.5 : 1; MOOD.tuck = 0; }
  ST.earAsym = MOOD.earAsym; ST.earPin = MOOD.earPin; ST.wagHz = MOOD.wagHz; ST.tuck = MOOD.tuck;
  ST.earLag += MOOD.earPin * 0.55; // pinned back
  if (exp === 'sad') ST.tear = upright ? 0.6 + 0.4 * Math.sin(t * 1.7) : 0.6;
  if (exp === 'sleepy') {
    // slow heavy nods and an occasional big yawn
    const nod = Math.max(0, Math.sin(t * 0.9 + seed * 5));
    if (upright) { r[HDY] += P.headR * (0.1 + 0.06 * nod); r[HANG] += 0.1 + 0.08 * nod; }
    const yp = fract(t / 6.5 + seed);
    if (yp < 0.16 && !sleeping) {
      const y = Math.sin(yp / 0.16 * Math.PI);
      ST.mouth = Math.max(ST.mouth, y); ST.tongue = 0.25 * y; ST.eyesClosed = Math.max(ST.eyesClosed, y * 0.95);
      if (upright) { r[HANG] -= 0.25 * y; r[HDY] -= P.headR * 0.06 * y; }
    }
  }
  // seniors: lower head carriage, a softly sagging back, lower tail
  if (P.sen > 0 && (upright || pose === 'eat' || pose === 'drink' || pose === 'beg')) {
    const sn = P.sen;
    if (pose !== 'eat' && pose !== 'drink') { r[HDY] += P.headR * 0.55 * sn; r[HDX] += P.headR * 0.06 * sn; r[HANG] += 0.26 * sn; }
    if (pose !== 'sit' && pose !== 'beg') { r[BEND] -= P.chestRy * 0.34 * sn; r[HY] += P.legLen * 0.05 * sn; } // sagging back, lower rump
    r[TANG] += 0.5 * sn;
  }
  // seniors wag lower, slower and narrower
  ST.wagHz *= 1 - 0.45 * P.sen; ST.wagAmp = 1 - 0.5 * P.sen;
  // ---- idle faces vary by personality and mood: a closed-mouth smile most of the time, panting in bouts
  // (energetic dogs pant more; opts.panting 0..1 = warm / just played -> panting) ----
  ST.smile = 0; ST.tongueRot = 0; ST.tongueSwing = 0;
  const pers = dog.personality || null;
  const energy = pers && pers.energy != null ? pers.energy : seed, cuddly = pers && pers.cuddly != null ? pers.cuddly : 0.5;
  const shy = pers && pers.shy != null ? pers.shy : 0.3;
  if ((exp === 'happy' || exp === 'neutral' || exp === 'curious') && !sleeping && r[MOUTH] < 0.3 && !r[CHEW]) {
    const warm = clamp(o.panting ?? 0, 0, 1);
    let open = 0;
    if (exp === 'happy') {
      const duty = clamp(0.1 + 0.32 * energy + warm, 0, 1);
      const u = fract(t / (6 + 6 * seed) + seed * 3.1);
      open = duty >= 1 ? 1 : clamp(Math.min(u / 0.08, (duty - u) / 0.08), 0, 1); // soft ramps in and out of a bout
      open = Math.max(open, warm);
    } else open = warm * 0.8;
    open = open * open * (3 - 2 * open);
    ST.mouth = (exp === 'happy' ? 0.62 : 0.45) * open + r[MOUTH] * (1 - open);
    ST.tongue = (0.35 + 0.35 * energy + 0.3 * warm) * open;
    ST.smile = exp === 'happy' ? (1 - open) * (0.6 + 0.4 * (1 - shy)) : 0;
  }
  ST.blush += 0.12 * (cuddly - 0.5);
  if (shy > 0.6 && !o.lookAt) ST.lookX += Math.sin(t * 0.31 + seed * 4) > 0.4 ? -0.45 : 0; // shy dogs glance away
  // panting tongue bounces with the gallop and streams back
  if (pose === 'run') { const ph = fract(t * P.walkHz * 1.5); ST.tongueSwing = Math.sin(TAU * (ph - 0.5)); }
  // upside down: the tongue flops toward the floor instead of sticking up
  if (r[HFLIP] < 0) ST.tongueRot = Math.PI - 0.35; // flops out over the lips, toward the floor
  else if (pose === 'playdead') ST.tongueRot = -0.55; // lying on its side: lolls out sideways onto the floor
  ST.petW = 0; ST.blur = exp === 'excited' ? 1 : 0;
}

// ---------- petting response ----------
// opts.petting = { x, y, region } while a finger is on the dog (same coordinate space as opts.x/y and lookAt).
// The dog pushes its head up into the hand, closes its eyes, flattens its ears softly and wags fast.
// Eased in and out per dog (keyed like the pose blend), so lifting the finger relaxes smoothly.
const petMem = new Map();
const PETP = { x: 0, y: 0, region: '' };
function petWeight(dog, o) {
  const key = o.key ?? dog.id ?? 'dog';
  const now = performance.now() / 1000;
  let m = petMem.get(key);
  if (!m) { m = { w: 0, x: 0, y: 0, region: '', at: now }; petMem.set(key, m); if (petMem.size > 64) petMem.clear(); }
  const dt = clamp(now - m.at, 0, 0.1); m.at = now;
  const p = o.petting;
  if (p) { m.x = p.x; m.y = p.y; m.region = p.region || 'head'; }
  const target = p ? 1 : 0;
  if (o.blend === false) m.w = target;
  else m.w += (target - m.w) * (1 - Math.exp(-dt * (p ? 9 : 4)));
  if (m.w < 0.01 && !p) return 0;
  PETP.x = m.x; PETP.y = m.y; PETP.region = m.region;
  return m.w;
}
// Face + tail + ears while petted (both views).
function petFace(w, t) {
  if (w <= 0) return;
  ST.petW = w;
  ST.eyesClosed = Math.max(ST.eyesClosed, clamp(w * 1.4 - 0.2, 0, 1));
  if (w > 0.5 && ST.exp !== 'sad') ST.exp = 'blissful';
  ST.blink = 0;
  ST.wag = lerp(ST.wag, 1, w); ST.wagHz = lerp(ST.wagHz, 1.55, w); ST.wagAmp = lerp(ST.wagAmp ?? 1, 1, w * 0.5);
  ST.blur = Math.max(ST.blur, w);
  ST.earPerk = lerp(ST.earPerk, -0.45, w); ST.earPin = Math.max(ST.earPin, 0.5 * w); ST.earAsym *= 1 - w;
  ST.mouth = lerp(ST.mouth, 0.42, w); ST.tongue = lerp(ST.tongue, 0.45, w); ST.smile *= 1 - w;
  ST.blush += 0.3 * w; ST.tear *= 1 - w;
  ST.lookX *= 1 - w; ST.lookY *= 1 - w;
  void t;
}

// ---------- secondary motion (follow-through) ----------
// A tiny under-damped spring per dog (keyed like the pose blend) trails the head and the rump in screen space.
// Its lag swings the ears and the tail, so starts, stops, hops and pose changes overshoot and settle.
// Periodic gait motion is also baked into the rig (EARLAG/TAILLAG), so film strips show it too.
const springMem = new Map();
function secondary(dog, o, P, K, F, hx, hy, tx, ty) {
  const key = o.key ?? dog.id ?? 'dog';
  const now = performance.now() / 1000;
  let m = springMem.get(key);
  if (!m || now - m.at > 0.3 || o.blend === false) {
    m = { ex: hx, ey: hy, evx: 0, evy: 0, tx, ty, tvx: 0, tvy: 0, at: now };
    springMem.set(key, m); if (springMem.size > 64) springMem.clear();
    return;
  }
  const dt = Math.min(0.05, now - m.at); m.at = now;
  if (dt <= 0) return;
  const k = 150, c = 9, h = dt / 2;
  for (let i = 0; i < 2; i++) {
    m.evx += (k * (hx - m.ex) - c * m.evx) * h; m.evy += (k * (hy - m.ey) - c * m.evy) * h;
    m.ex += m.evx * h; m.ey += m.evy * h;
    m.tvx += (k * 0.8 * (tx - m.tx) - c * 0.8 * m.tvx) * h; m.tvy += (k * 0.8 * (ty - m.ty) - c * 0.8 * m.tvy) * h;
    m.tx += m.tvx * h; m.ty += m.tvy * h;
  }
  const u = 1 / Math.max(1, P.headR * K);
  const lx = (m.ex - hx) * u * F, ly = (m.ey - hy) * u;
  ST.earLag += clamp(-lx * 1.8, -0.5, 0.9);
  ST.earStretch = clamp(1 + ly * 0.9, 0.72, 1.25);
  ST.earFlap = clamp(-ly * 1.6, -0.3, 0.7);
  const tly = (m.ty - ty) * u, tlx = (m.tx - tx) * u * F;
  ST.tailLag += clamp(-tly * 1.6 + tlx * 0.6, -0.7, 0.7);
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
  if (view === 'front') { ST.yaw = clamp(dx / (ax + 150), -1, 1) * 0.7; return clamp(dy / (ax + Math.abs(dy) + 80), -1, 1) * 0.18; }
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
  else {
    const dir = (front ? -1 : 1) * flipDir;
    ik(rx, ry, px, py, l1, l2, dir, J);
    const floor = RIG[LIFT] - P.legW * 0.6;
    if (J.y > floor) { // a tucked leg's knee would poke through the floor: bend it the other way
      const jx = J.x, jy = J.y;
      ik(rx, ry, px, py, l1, l2, -dir, J);
      if (J.y > jy) { J.x = jx; J.y = jy; }
      if (J.y > floor) J.y = floor;
    }
  }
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
    // soft taper: full near the root, thinning faster toward the tip; a slightly pinched root blends into the rump
    let w = lerp(w0, w1, Math.pow(u, 0.75)) * (u < 0.12 ? 0.86 + 0.14 * (u / 0.12) : 1) + bulge * Math.sin(Math.PI * u) * w0;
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
    if (pass === 1 && u0 === 0) { // round root cap (no hard cut edge where the tail meets the body)
      let tx = TB[2] - TB[0], ty = TB[3] - TB[1];
      const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const w = wAt(0, 0, 0);
      ctx.quadraticCurveTo(TB[0] - tx * w * 1.5, TB[1] - ty * w * 1.5, TB[0] - ty * w, TB[1] + tx * w);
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
function tail(ctx, P, wagA, far, droop = false) {
  ARC = null;
  const pal = P.pal, ow = P.ow, L = P.tailLen, W = P.tailW / 2 * (1 - 0.25 * P.sen), T = P.T;
  // a sad / sleepy dog lets a curled or sickle tail uncurl and hang
  const kind = droop && (P.tail === 'curl' || (P.tail === 'plume' && T.tailUp)) ? 'droop' : P.tail;
  const lag = -wagA * L * 0.35;
  let c1x, c1y, c2x, c2y, x1, y1, w1 = 0.3, bulge = 0, wave = 0, n = 10;
  switch (kind) {
    case 'otter': c1x = L * 0.38; c1y = -L * 0.08; c2x = L * 0.72; c2y = -L * 0.04 + lag * 0.5; x1 = L * 0.97; y1 = L * 0.18 + lag; w1 = 0.2; break;
    case 'droop': c1x = L * 0.35; c1y = -L * 0.05; c2x = L * 0.7; c2y = L * 0.05 + lag * 0.4; x1 = L * 0.88; y1 = L * 0.3 + lag * 0.6; w1 = 0.25; bulge = T.tailUp ? 0.5 : 0; wave = T.tailUp ? 0.08 : 0; n = 12; break;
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
    default: c1x = L * 0.3; c1y = -L * 0.05; c2x = L * 0.6; c2y = 0; x1 = L; y1 = L * 0.15;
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
  if (r[TAILGROUND] > 0.5) ta = Math.PI - 0.12 + (P.tail === 'curl' || (P.tail === 'plume' && P.T.tailUp) ? 0.9 : 0);
  const tl = Math.max(P.tailLen, 14) * (P.tail === 'curl' ? 0.7 : P.tail === 'plume' ? 0.9 : 1.0);
  TT.a = ta; TT.x = TT.rx + Math.cos(ta) * tl; TT.y = TT.ry + Math.sin(ta) * tl;
  return TT;
}

// ---------- side view ----------
function bodyPath(ctx, P, r, L, crx, cry, hrx, hry, ccw, nbx, nby, hbx, hby) {
  const fur = P.fur;
  const bend = r[BEND] || 0; // spine arch: + = roached up, - = sway/sag
  const br = clamp(bend / L * 1.6, -0.3, 0.3);
  const fluff = fur === 'curly' ? 0.05 : fur === 'long' ? 0.07 : fur === 'plush' ? 0.035 : 0.016; // short coats get a hint of chest tufts
  const nf = fur === 'curly' ? 16 : 12;
  // chest (fluffy at the front/bottom) and hip
  if (fluff) fluffEll(ctx, 0, 0, crx, cry, br, nf, fluff, ccw, fur === 'curly' ? 0 : 5.8, fur === 'curly' ? TAU : 2.6);
  else ell(ctx, 0, 0, crx, cry, br, ccw);
  if (fluff) fluffEll(ctx, -L, 0, hrx, hry, -br, nf, fur === 'curly' ? fluff : fluff * 0.6, ccw, fur === 'curly' ? 0 : 1.2, fur === 'curly' ? TAU : 3.4);
  else ell(ctx, -L, 0, hrx, hry, -br, ccw);
  if (P.T.fluffBum && !fluff) fluffEll(ctx, -L - hrx * 0.1, -hry * 0.05, hrx * 0.95, hry * 0.9, -br, 9, 0.05, ccw, 2.2, 4.0);
  // connector: back line + belly (belly tuck; puppies get a round tummy)
  const tuck = lerp(0.55, 1.12, P.pp) * Math.min(cry, hry); // puppies: round pot belly
  const sag = fur === 'long' ? 0.18 * cry : 0;
  const by0 = cry * 0.86, by1 = hry * 0.82, ty0 = -cry * 0.97, ty1 = -hry * 0.92;
  const dip = (P.pp > 0.4 ? -2 : 2) - bend * 1.33, bdip = -bend * 1.1;
  if (!ccw) {
    ctx.moveTo(0, by0);
    if (sag) { // feathered belly fringe
      const n = 5;
      for (let i = 1; i <= n; i++) { const u = i / n, x = -L * u, y = lerp(by0, by1, u) + sag;
        const bb = -bend * Math.sin(Math.PI * u) * 0.8;
        ctx.quadraticCurveTo(x + L / n * 0.5, y + sag * 0.9 + bb, x, lerp(by0, by1, u) + (i === n ? 0 : sag * 0.3) + bb); }
    } else ctx.bezierCurveTo(-L * 0.3, tuck + (by0 - tuck) * 0.4 + bdip, -L * 0.7, tuck + (by1 - tuck) * 0.4 + bdip, -L, by1);
    ctx.lineTo(-L, ty1);
    ctx.bezierCurveTo(-L * 0.65, ty1 + dip, -L * 0.35, ty0 + dip, 0, ty0);
  } else {
    ctx.moveTo(0, ty0);
    ctx.bezierCurveTo(-L * 0.35, ty0 + dip, -L * 0.65, ty1 + dip, -L, ty1);
    ctx.lineTo(-L, by1);
    if (sag) {
      const n = 5;
      for (let i = n - 1; i >= 0; i--) { const u = i / n, x = -L * u, y = lerp(by0, by1, u) + sag;
        const bb = -bend * Math.sin(Math.PI * u) * 0.8;
        ctx.quadraticCurveTo(x - L / n * 0.5, y + sag * 0.9 + bb, x, lerp(by0, by1, u) + (i === 0 ? 0 : sag * 0.3) + bb); }
    } else ctx.bezierCurveTo(-L * 0.7, tuck + (by1 - tuck) * 0.4 + bdip, -L * 0.3, tuck + (by0 - tuck) * 0.4 + bdip, 0, by0);
  }
  ctx.closePath();
  // neck: a crest that rises from the withers into the back of the skull, and a throat line from the
  // chest up under the jaw, so the head grows out of the body instead of sitting on it
  neckShape(ctx, P, crx, cry, hbx, hby, ccw);
}
const NK = { bx: 0, by: 0, hx: 0, hy: 0, tx: 0, ty: 0, cx: 0, cy: 0, nx: 0, ny: 0, dx: 0, dy: 0 };
function neckGeom(P, crx, cry, hbx, hby) {
  const R = P.headR;
  const wx = -crx * 0.05, wy = -cry * 0.93;            // withers (top of the shoulders)
  const fx = crx * 0.9, fy = cry * 0.02;               // front of the chest
  let dx = hbx - crx * 0.3, dy = hby + cry * 0.4;      // neck direction (base -> head)
  const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
  const nx = dy, ny = -dx;                             // dorsal side normal
  NK.dx = dx; NK.dy = dy; NK.nx = nx; NK.ny = ny;
  NK.bx = wx; NK.by = wy; NK.cx = fx; NK.cy = fy;
  NK.hx = hbx - dx * R * 0.45 + nx * R * 0.5; NK.hy = hby - dy * R * 0.45 + ny * R * 0.5;   // nape (back of skull)
  NK.tx = hbx - dx * R * 0.05 - nx * R * 0.62; NK.ty = hby - dy * R * 0.05 - ny * R * 0.62; // under the jaw
  return NK;
}
function neckShape(ctx, P, crx, cry, hbx, hby, ccw) {
  const k = neckGeom(P, crx, cry, hbx, hby);
  // crest control: rises steeply off the withers, then flattens into the nape (a gently arched neck)
  const qx = lerp(k.bx, k.hx, 0.28), qy = lerp(k.by, k.hy, 0.78);
  // throat control: slightly concave
  const tx = lerp(k.cx, k.tx, 0.55) - k.nx * P.headR * 0.12, ty = lerp(k.cy, k.ty, 0.55) - k.ny * P.headR * 0.12;
  if (!ccw) {
    ctx.moveTo(k.bx, k.by); ctx.quadraticCurveTo(qx, qy, k.hx, k.hy);
    ctx.lineTo(k.tx, k.ty); ctx.quadraticCurveTo(tx, ty, k.cx, k.cy);
    ctx.lineTo(0, 0);
  } else {
    ctx.moveTo(0, 0); ctx.lineTo(k.cx, k.cy);
    ctx.quadraticCurveTo(tx, ty, k.tx, k.ty); ctx.lineTo(k.hx, k.hy);
    ctx.quadraticCurveTo(qx, qy, k.bx, k.by);
  }
  ctx.closePath();
}


// Body + neck silhouette as the current path (shared by the body and the 3/4 far-flank copy).
function bodySilhouette(ctx, P, r) {
  const a = bodyAngle(r), c = Math.cos(a), s = Math.sin(a);
  const fs = r[FLIP] < 0 ? -1 : 1, fl = fs * Math.max(0.1, Math.abs(r[FLIP]));
  const L = Math.hypot(r[SX] - r[HX], r[SY] - r[HY]);
  const crx = P.chestRx, cry = P.chestRy * (1 + r[BREATH]), hrx = P.hipRx, hry = P.hipRy;
  const nbx = crx * 0.3, nby = -cry * 0.38;
  const dx = r[HDX] - r[SX], dy = r[HDY] - r[SY];
  const hbx = dx * c + dy * s, hby = (-dx * s + dy * c) / fl;
  ctx.save();
  ctx.translate(r[SX], r[SY]); ctx.rotate(a); ctx.scale(1, fl);
  ctx.beginPath();
  bodyPath(ctx, P, r, L, crx, cry, hrx, hry, fl < 0, nbx, nby, hbx, hby);
  ctx.restore();
}
function drawBody(ctx, P, r, o, ow) {
  const pal = P.pal;
  const a = bodyAngle(r);
  const fs = r[FLIP] < 0 ? -1 : 1, fl = fs * Math.max(0.1, Math.abs(r[FLIP]));
  const L = Math.hypot(r[SX] - r[HX], r[SY] - r[HY]);
  const crx = P.chestRx, cry = P.chestRy * (1 + r[BREATH]), hrx = P.hipRx, hry = P.hipRy;
  const nbx = crx * 0.3, nby = -cry * 0.38;
  const c0 = Math.cos(a), s0 = Math.sin(a), dx0 = r[HDX] - r[SX], dy0 = r[HDY] - r[SY];
  const hbx = dx0 * c0 + dy0 * s0, hby = (-dx0 * s0 + dy0 * c0) / fl;
  bodySilhouette(ctx, P, r);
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
  const sweater = CUR_ITEM && CUR_ITEM.style === 'sweater';
  // fur lines: elbow + thigh crease
  ctx.strokeStyle = pal.line; ctx.lineWidth = ow * 0.9; ctx.lineCap = 'round'; ctx.globalAlpha = 0.55;
  ctx.beginPath();
  if (r[HAUNCH] < 0.5) ctx.arc(-L + hrx * 0.05, hry * 0.12, hry * 0.7, -1.25, 0.9);
  ctx.moveTo(crx * 0.2, cry * 0.85); ctx.quadraticCurveTo(crx * 0.05, cry * 0.45, crx * 0.25, cry * 0.15);
  { // scruff + throat fur lines: the neck reads as a furry column joining head and shoulders
    const k = NK, R = P.headR;
    const sx = lerp(k.bx, k.hx, 0.45) - k.nx * R * 0.14, sy = lerp(k.by, k.hy, 0.45) - k.ny * R * 0.14;
    ctx.moveTo(k.bx + crx * 0.18, k.by + cry * 0.22); ctx.quadraticCurveTo(sx, sy, k.hx - k.nx * R * 0.2 + k.dx * R * 0.1, k.hy - k.ny * R * 0.2 + k.dy * R * 0.1);
    const ux = lerp(k.cx, k.tx, 0.45) + k.nx * R * 0.12, uy = lerp(k.cy, k.ty, 0.45) + k.ny * R * 0.12;
    ctx.moveTo(ux - k.dx * 3, uy - k.dy * 3); ctx.lineTo(ux + k.nx * 4, uy + k.ny * 4);
    ctx.moveTo(ux + k.dx * 5, uy + k.dy * 5); ctx.lineTo(ux + k.dx * 5 + k.nx * 4, uy + k.dy * 5 + k.ny * 4);
  }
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
  if (sweater) sweaterSide(ctx, P, CUR_ITEM, L, crx, cry, hry, nbx, nby, hbx, hby, ow);
  ctx.restore();
  // volume shading (unflipped body frame, light from above)
  ctx.save();
  ctx.translate(r[SX], r[SY]); ctx.rotate(a); ctx.translate(-L / 2, 0);
  ctx.scale(L / 2 + crx * 1.2, Math.max(cry, hry) * 1.05);
  ctx.fillStyle = gBody; ctx.fillRect(-2.5, -1.6, 5, 3.2);
  if (pal.lightCoat) { ctx.fillStyle = gLight; ctx.fillRect(-2.5, -1.6, 5, 3.2); } // light coats: deeper underside so they hold up on a pale floor
  ctx.restore();
  ctx.restore(); // clip
}

// Folded hind leg (sit / lie): thigh angled forward from the hip to the knee, shin tucked back under the
// rump to the hock, and the long hind foot lying forward along the floor to the paw.
function drawHaunch(ctx, P, r, dirty) {
  const pal = P.pal, ow = P.ow;
  const a = bodyAngle(r);
  const hx = r[HX] - P.hipRx * 0.05, hy = r[HY] - P.hipRy * 0.2;  // hip joint (high on the rump)
  const px = r[BNX], py = r[BNY];
  const sm = socksMode(P);
  let pc = sm ? pal.accent : pal.base;
  if (dirty > 0.3) pc = mix(pc, '#7a5a3c', Math.min(0.6, dirty * 0.6));
  const low = sm === 2 ? pal.accent : pal.base;
  const lw = P.legW;
  const floorY = -P.pawRy * 0.9;
  // knee forward and low, hock (heel) on the floor under the back of the rump
  const kx = hx + P.hipRx * 1.15, ky = Math.min(floorY - lw * 0.7, hy + P.hipRy * 0.8);
  const ckx = Math.min(kx, px - P.pawRx * 0.6);
  const hkx = hx - P.hipRx * 0.2, hky = floorY - lw * 0.15;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // shin (knee -> hock), mostly under the thigh
  ctx.strokeStyle = pal.outline; ctx.lineWidth = lw * 0.95 + ow * 2; strokeSeg(ctx, ckx, ky, hkx, hky);
  // hind foot along the floor (hock -> paw)
  ctx.lineWidth = lw * 0.78 + ow * 2; strokeSeg(ctx, hkx, hky, px - P.pawRx * 0.2, py);
  ctx.strokeStyle = pal.base; ctx.lineWidth = lw * 0.95; strokeSeg(ctx, ckx, ky, hkx, hky);
  ctx.strokeStyle = low; ctx.lineWidth = lw * 0.78; strokeSeg(ctx, hkx, hky, px - P.pawRx * 0.2, py);
  paw(ctx, P, px, py, 0, pc, pal.outline, false, true);
  // heel bump
  ctx.beginPath(); ell(ctx, hkx - lw * 0.1, hky - lw * 0.05, lw * 0.5, lw * 0.45);
  ctx.fillStyle = low; ctx.fill();
  // thigh: a long soft oval from the hip to the knee, fuller at the top
  const dx = ckx - hx, dy = ky - hy, d = Math.hypot(dx, dy) || 1, ang = Math.atan2(dy, dx);
  const mx = hx + dx * 0.42, my = hy + dy * 0.42;
  const trx = d * 0.5 + P.hipRx * 0.38, try_ = Math.min(P.hipRy * 0.78, trx * 0.8);
  ctx.save(); ctx.translate(mx, my); ctx.rotate(ang);
  ctx.beginPath();
  // egg shape: round haunch at the back, tapering toward the knee
  ctx.moveTo(-trx, 0);
  ctx.bezierCurveTo(-trx, -try_ * 1.35, trx * 0.55, -try_ * 0.95, trx, -try_ * 0.1);
  ctx.bezierCurveTo(trx * 1.05, try_ * 0.45, trx * 0.4, try_ * 0.95, -trx * 0.2, try_ * 1.0);
  ctx.bezierCurveTo(-trx * 0.75, try_ * 1.0, -trx, try_ * 0.6, -trx, 0);
  ctx.closePath();
  ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke();
  ctx.fillStyle = pal.base; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.scale(trx, try_ * 1.2); ctx.fillStyle = gBody; ctx.fillRect(-1.4, -1.4, 2.8, 2.8);
  ctx.restore();
  // fur crease along the top of the thigh + knee tuft
  ctx.strokeStyle = pal.line; ctx.globalAlpha = 0.5; ctx.lineWidth = ow * 0.9;
  ctx.beginPath(); ctx.moveTo(-trx * 0.55, -try_ * 0.55); ctx.quadraticCurveTo(trx * 0.1, -try_ * 0.75, trx * 0.65, -try_ * 0.25);
  ctx.moveTo(trx * 0.72, try_ * 0.35); ctx.lineTo(trx * 0.55, try_ * 0.62);
  ctx.stroke(); ctx.globalAlpha = 1;
  ctx.restore();
  void a;
}

function neckPoint(r, P, u, out) {
  const nb = neckBase(r, P, A3);
  out.x = lerp(nb.x, r[HDX], u); out.y = lerp(nb.y, r[HDY], u);
  return out;
}

// Worn items of the dog being drawn (set per drawDog call). Two slots: CUR_ITEM = neck / body (collar, bandana,
// bow tie, sweater, charm), CUR_HEAD = head (hat, hair bow). dog.accessory may hold either slot (old saves);
// dog.headwear holds a head item. opts.accessory / opts.headwear override them (null = none).
let CUR_ITEM = null, CUR_HEAD = null;
const accItem = (id) => { const it = id ? ITEMS[id] : null; return it && it.kind === 'accessory' ? it : null; };
function itemsOf(dog, o) {
  const a = accItem(o.accessory !== undefined ? o.accessory : dog.accessory);
  const h = accItem(o.headwear !== undefined ? o.headwear : dog.headwear);
  CUR_ITEM = a && a.slot !== 'head' ? a : (h && h.slot !== 'head' ? h : null);
  CUR_HEAD = h && h.slot === 'head' ? h : (a && a.slot === 'head' ? a : null);
}
function headOf(dog, o) {
  const a = accItem(o.accessory !== undefined ? o.accessory : dog.accessory);
  const h = accItem(o.headwear !== undefined ? o.headwear : dog.headwear);
  return h && h.slot === 'head' ? h : (a && a.slot === 'head' ? a : null);
}

// Neck-slot accessories in the side view: sits on the visible part of the neck, just below the jaw.
function drawAccessory(ctx, P, r, item) {
  const R = P.headR;
  const nb = neckBase(r, P, A3);
  const dx = r[HDX] - nb.x, dy = r[HDY] - nb.y, d = Math.hypot(dx, dy) || 1;
  const na = Math.atan2(dy, dx);
  // just clear of the jaw; on big-headed pups that can sit on the top of the chest (u < 0)
  const u = clamp((d - R * 1.0) / d, -0.35, 0.38);
  const px = nb.x + dx * u, py = nb.y + dy * u;
  const nw = lerp(Math.min(P.chestRy * 0.8, R * 0.7), R * 0.52, Math.max(0, u)) * 1.0;
  ctx.save(); ctx.translate(px, py); ctx.rotate(na);
  if (r[FLIP] < 0) ctx.scale(1, -1);
  neckSide(ctx, P, item, nw, P.ow);
  ctx.restore();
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

// 3/4 view: the side rig seen turned toward the camera by th = turn * 90deg. The ground plane is sheared
// (x -> x cos th, y -> y + E3 x sin th: the head end comes forward and down, the rump recedes up), the far side
// of the body and the far legs shift toward the head side, the near legs the other way, and the head is drawn
// unsheared with its face turned toward the camera.
const E3 = 0.36;
const TV = { tc: 1, ts: 0, zw: 0 };
function sideOffset(ctx, sign, k) { // translate so the screen offset is the near (-1) / far (+1) side of the body
  if (TV.ts < 0.01) return;
  const D = sign * TV.zw * TV.ts * k, V = -sign * 0.3 * TV.zw * TV.ts * k;
  const a = D / TV.tc; ctx.translate(a, V - E3 * TV.ts * a);
}
function drawSide(ctx, dog, o, P, r, t, K, F, scx) {
  const pal = P.pal, ow = P.ow;
  const th = clamp(o._turn || 0, 0, 0.95) * Math.PI / 2;
  TV.tc = Math.cos(th); TV.ts = Math.sin(th); TV.zw = P.chestRy * 0.72;
  ctx.save();
  ctx.translate(o.x, o.y);
  // ground shadow
  if (o.shadow !== false) {
    const mx = (r[SX] + r[HX]) / 2;
    const cx = mx * K * F * scx * TV.tc;
    const len = (Math.abs(r[SX] - r[HX]) + P.chestRx + P.hipRx);
    const sl = Math.hypot(TV.tc, E3 * TV.ts); // projected length of the spine on the floor
    const w = (len * 0.6 * sl + TV.zw * TV.ts * 0.5) * K * Math.max(0.35, Math.abs(scx));
    const f = 1 / (1 + r[LIFT] / 60);
    ctx.fillStyle = 'rgba(59,42,34,' + (0.2 * f).toFixed(3) + ')';
    ctx.beginPath(); ctx.ellipse(cx, mx * E3 * TV.ts * K, w * f + 4, ((6 + 4 * K) + TV.zw * TV.ts * K * 0.5) * f, F * Math.atan2(E3 * TV.ts, TV.tc), 0, TAU); ctx.fill();
  }
  ctx.scale(F * K * scx, K);
  if (TV.ts > 0.01) ctx.transform(TV.tc, E3 * TV.ts, 0, 1, 0, 0);
  ctx.translate(0, -r[LIFT]);
  if (r[SQY] !== 1) ctx.scale(1 / Math.sqrt(r[SQY]), r[SQY]);
  if (r[ROT]) { const px = (r[SX] + r[HX]) / 2, py = r[ROTY] || (r[SY] + r[HY]) / 2; ctx.translate(px, py); ctx.rotate(r[ROT]); ctx.translate(-px, -py); }

  const dirty = o.dirty || 0;
  const look = applyLook(o, r, K, F * Math.sign(scx || 1), 'side');
  const turnU = clamp((o._turn || 0) / TURN_FRONT, 0, 1);
  if (turnU > 0) ST.yaw = lerp(ST.yaw, ST.yaw - r[YAW] + 0.3, turnU); // the face turns toward the camera
  let petTilt = 0;
  const pw = petWeight(dog, o);
  if (pw > 0) { // petting: push the head up into the hand, lean in, kick when the belly is scratched
    petFace(pw, t);
    const R = P.headR, L = Math.max(P.legLen, 30), reg = PETP.region;
    const lx = (PETP.x - o.x) / (K * F * (scx || 1)), ly = (PETP.y - o.y) / K + r[LIFT];
    const onHead = reg === 'head' || reg === 'ears' || reg === 'chin';
    if (r[FLIP] > 0) {
      const k = onHead ? 1 : 0.5;
      r[HDX] += clamp(lx - r[HDX], -R * 1.5, R * 1.5) * 0.16 * pw * k;
      r[HDY] += (clamp(ly - r[HDY], -R * 1.2, 0) * 0.12 - R * 0.08) * pw * k; // a short push up, mostly a chin lift
      r[HANG] -= (reg === 'chin' ? 0.5 : onHead ? 0.28 : 0.1) * pw;
      r[HANG] += Math.sin(t * 3.1) * 0.05 * pw; // nuzzling against the hand
      petTilt = Math.sin(t * 2.3) * 0.07 * pw;
      if (reg === 'back' || reg === 'body' || reg === 'tail') { r[BEND] += P.chestRy * 0.14 * pw; r[HY] -= L * 0.03 * pw; }
    }
    if (reg === 'belly' || reg === 'chest') { // scratch reflex: the near hind leg paddles
      const k = Math.sin(t * 17);
      if (r[FLIP] < 0) { r[BNY] += k * L * 0.16 * pw; r[BNX] += k * L * 0.08 * pw; }
      else if (r[HAUNCH] < 0.5) { r[BNY] -= (0.55 + 0.45 * k) * L * 0.22 * pw; r[BNX] += k * L * 0.12 * pw; }
    }
  }
  secondary(dog, o, P, K, F * scx, o.x + r[HDX] * K * F * scx, o.y + (r[HDY] - r[LIFT]) * K, o.x + r[HX] * K * F * scx, o.y + (r[HY] - r[LIFT]) * K);
  if (r[EARB]) { ST.earStretch *= 1 + r[EARB] * 0.12; ST.earLag -= r[EARB] * 0.18; ST.earFlap += Math.max(0, r[EARB]) * 0.2; }
  const stiff = r[STIFF] > 0.5;
  const fr = frontRoot(r, P, A1), hr = hindRoot(r, P, A2);
  const frx = fr.x, fry = fr.y, hrx = hr.x, hry = hr.y;
  // far legs
  ctx.save(); sideOffset(ctx, 1, 1);
  leg(ctx, P, frx - 3, fry, r[FFX], r[FFY], true, true, stiff, dirty);
  if (r[HAUNCH] < 0.5) leg(ctx, P, hrx + 3, hry, r[BFX], r[BFY], false, true, stiff, dirty);
  else { // far hind foot peeks out
    paw(ctx, P, r[BFX], r[BFY], 0, pal.far, pal.outline, false, false);
  }
  if (TV.ts > 0.05) { // 3/4: the far flank shows beside the near one, so the body has width
    sideOffset(ctx, 1, -0.5);
    bodySilhouette(ctx, P, r); ctx.lineJoin = 'round'; ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = pal.shade; ctx.fill();
  }
  ctx.restore();
  // tail
  const a = bodyAngle(r), fs = r[FLIP] < 0 ? -1 : 1;
  const wagHz = (6 + 12 * ST.wag) * ST.wagHz;
  const ex = EXP[ST.exp];
  const wagAmp = (0.08 + 0.5 * ST.wag) * r[TAMP] * (ST.wagAmp ?? 1);
  const wagA = Math.sin(t * wagHz) * wagAmp;
  const droop = ST.tuck > 0 || ST.exp === 'sleepy' || ST.exp === 'sad';
  let tAng = (droop && (P.tail === 'curl' || P.T.tailUp) ? Math.PI + 0.35 : tailCarriage(P)) - r[TANG] - ex.tail * 0.8;
  if (ST.tuck) tAng = Math.PI * 0.6; // clamped down against the back of the thighs
  const tr = bodyPt(r, r[HX], r[HY], -P.hipRx * 0.85, -P.hipRy * 0.35, A3);
  let worldA = a + fs * tAng;
  if (r[TAILGROUND] > 0) {
    const ground = Math.PI - 0.12 + (P.tail === 'curl' || (P.tail === 'plume' && P.T.tailUp) ? 0.9 : 0);
    worldA = lerp(worldA, ground, clamp(r[TAILGROUND], 0, 1) * (P.tail === 'stub' ? 0 : 1));
  }
  const tailFront = (P.tail === 'curl' || (P.tail === 'plume' && P.T.tailUp)) && r[TAILGROUND] < 0.5 && !droop;
  const tLag = r[TAILGROUND] > 0.5 ? 0 : ST.tailLag;
  const drawT = (wa = wagA) => {
    ctx.save(); ctx.translate(tr.x, tr.y); ctx.rotate(worldA + (wa + tLag) * fs); ctx.scale(1, ST.tuck ? -fs : fs); // tucked: curls forward under the belly
    tail(ctx, P, wa - tLag * 0.8, false, droop); ctx.restore();
  };
  // a fast, happy wag blurs: faint ghost tails at the ends of the swing
  if (ST.blur > 0.2 && wagHz * wagAmp > 4 && P.tail !== 'stub') {
    ctx.globalAlpha = 0.22 * ST.blur; drawT(wagAmp * 0.95); drawT(-wagAmp * 0.95);
    ctx.globalAlpha = 0.35 * ST.blur; drawT(wagAmp * 0.5); drawT(-wagAmp * 0.5); ctx.globalAlpha = 1;
  }
  drawT(); // tails over the back are drawn twice: here (root hidden by the body) and again in front, minus the root
  // near legs behind the body
  const onBack = r[FLIP] < -0.5; // belly up: the near legs stick up in front of the belly
  const behind = r[BACKV] > 0.5;  // rolled away from the camera: legs hidden behind the body
  const frontOver = !behind && (r[FRONTOVER] >= 0.5 || onBack), hindOver = !behind && onBack && r[HAUNCH] < 0.5;
  ctx.save(); sideOffset(ctx, -1, 0.55);
  if (!frontOver) leg(ctx, P, frx, fry, r[FNX], r[FNY], true, false, stiff, dirty);
  if (r[HAUNCH] < 0.5 && !hindOver) leg(ctx, P, hrx, hry, r[BNX], r[BNY], false, false, stiff, dirty);
  ctx.restore();
  drawBody(ctx, P, r, o, ow);
  ctx.save(); sideOffset(ctx, -1, 0.55);
  if (r[HAUNCH] >= 0.5) drawHaunch(ctx, P, r, dirty);
  if (hindOver) leg(ctx, P, hrx, hry, r[BNX], r[BNY], false, false, stiff, dirty);
  if (frontOver) leg(ctx, P, frx, fry, r[FNX], r[FNY], true, false, stiff, dirty);
  ctx.restore();
  if (tailFront) {
    ctx.save(); ctx.beginPath(); ctx.rect(tr.x - 400, tr.y - 400, 800, 800); ctx.arc(tr.x, tr.y, P.tailW * 0.95, 0, TAU); ctx.clip('evenodd');
    drawT(); ctx.restore();
  }
  if (P.T.ruff || P.fur === 'long') drawRuff(ctx, P, r);
  const item = CUR_ITEM;
  if (item) drawAccessory(ctx, P, r, item);
  // head
  ctx.save();
  ctx.translate(r[HDX], r[HDY]);
  if (TV.ts > 0.01) ctx.transform(1 / TV.tc, -E3 * TV.ts / TV.tc, 0, 1, 0, 0); // the head is not sheared
  ctx.rotate(r[HANG] * (1 - 0.5 * turnU) + ST.tilt * fs + look + petTilt);
  if (r[HFLIP] < 0) ctx.scale(1, -1);
  drawHead(ctx, P, ST);
  if (CUR_HEAD) headItem(ctx, P, CUR_HEAD, ST);
  ctx.restore();
  effects(ctx, P, r, t, o);
  ctx.restore();
}

// ---------- front view ----------
const FV = { kick: 0, neckY: 0, neckW: 0, headX: 0, headY: 0, chestY: 0, chestW: 0, chestH: 0, tumY: 0, earY: 0, bodyRx: 0, bodyRy: 0, hop: 0, tap: 0, lean: 0 };
const FRONT_POSES = { stand: 1, sit: 1, lie: 1, sleep: 1, beg: 1, shake: 1, belly: 1, roll: 1 };
const frontMem = new Map();
const FRONT_HEAD = 1.1;
const isBelly = (pose) => pose === 'belly' || pose === 'roll';

function frontLayout(P, pose, t, exp, F = 1) {
  const cw = P.chestRy * 0.92 * (P.build === 'stocky' ? 1.15 : P.build === 'slim' ? 0.9 : 1);
  const ch = P.chestRy * 1.12;
  const br = Math.sin(t * (pose === 'sleep' ? 1.1 : 2.2));
  FV.chestW = cw; FV.chestH = ch * (1 + br * 0.015);
  FV.headX = 0; FV.kick = 0; FV.lean = 0; FV.hop = 0; FV.tap = 0;
  if (isBelly(pose)) { // flat on its back, spine across the screen, seen from above: head on the floor at one end
    FV.bodyRx = Math.max(P.bodyLen * 0.5 + P.chestRx * 0.8, P.headR * 1.55); FV.bodyRy = cw * 1.08;
    FV.chestY = -FV.bodyRy - P.pawRy * 0.2 + br * 0.6;
    FV.headX = F * (FV.bodyRx + P.headR * 0.72);
    FV.headY = -P.headR * (P.ear === 'flop' || P.ear === 'long' || P.ear === 'fluffy' ? 1.4 * P.earLen : 1.0); // hanging ears splay below the head
    FV.neckY = FV.headY; FV.neckW = Math.min(cw * 0.8, P.headR * 0.75);
    FV.tumY = FV.chestY;
    return;
  }
  if (pose === 'stand') FV.chestY = -(P.legLen * 1.02 + ch * 0.5);
  else if (pose === 'lie' || pose === 'sleep') FV.chestY = -ch * 0.66;
  else FV.chestY = -(P.legLen * 0.62 + ch * 0.62 + P.hipRy * 0.35);
  if (pose === 'beg') FV.chestY -= P.legLen * 0.12;
  FV.chestY += br * 0.4;
  FV.neckY = FV.chestY - ch * 0.78;
  FV.neckW = Math.min(cw * 0.78, P.headR * 0.72);
  FV.headY = FV.neckY - P.headR * (pose === 'sleep' ? 0.15 : pose === 'lie' ? 0.3 : pose === 'stand' ? 0.86 : 0.8) + br * 0.5;
  if (pose === 'sleep') FV.headY = -P.headR * 0.95 - P.pawRy;
  else { // mood and age in the head carriage
    FV.headY += P.sen * P.headR * 0.2;
  }
  FV.tumY = pose === 'stand' ? FV.chestY + ch * 0.55 : -P.hipRy * 0.85;
  // whole-body mood in the front view: posture, bounce, lean
  FV.hop = 0; FV.tap = 0; FV.lean = 0;
  if (pose === 'sleep' || lieLike(pose)) { if (exp === 'sad') FV.headY += P.headR * 0.12; return; }
  const L = Math.max(P.legLen, 36), R = P.headR;
  if (exp === 'sad') { // slumped: chest sinks, head hangs low between the shoulders
    FV.chestY += L * 0.06; FV.headY += R * 0.48; FV.neckY += L * 0.06;
  } else if (exp === 'sleepy') {
    FV.chestY += L * 0.05; FV.headY += R * 0.3; FV.neckY += L * 0.05; FV.lean = Math.sin(t * 0.7) * 0.06;
  } else if (exp === 'excited') { // bouncing on the spot, forepaws tapping, now and then a little hop
    const b = Math.abs(Math.sin(t * 6.5));
    FV.chestY -= b * L * 0.06; FV.headY -= b * L * 0.1; FV.neckY -= b * L * 0.06;
    FV.tap = Math.sin(t * 6.5);
    const c = fract(t / 2.9 + 0.3);
    if (c < 0.14) FV.hop = Math.sin(c / 0.14 * Math.PI) * L * 0.4;
  } else if (exp === 'curious') { // leans in and cocks the head
    FV.headX = F * R * 0.14; FV.headY -= R * 0.04; FV.lean = F * 0.07;
  } else if (exp === 'happy') {
    FV.headX = Math.sin(t * 2.2) * R * 0.05; FV.lean = Math.sin(t * 2.2) * 0.03;
  }
}
const lieLike = (pose) => pose === 'lie';

function frontLimb(ctx, P, x0, y0, x1, y1, w, col, low) {
  const pal = P.pal, ow = P.ow;
  ctx.lineCap = 'round';
  ctx.strokeStyle = pal.outline; ctx.lineWidth = w + ow * 2; strokeSeg(ctx, x0, y0, x1, y1);
  ctx.strokeStyle = col; ctx.lineWidth = w; strokeSeg(ctx, x0, y0, x1, y1);
  if (low) { ctx.strokeStyle = low; strokeSeg(ctx, lerp(x0, x1, 0.5), lerp(y0, y1, 0.5), x1, y1); }
}

// Front-view tail (behind the body): wagging over one side; curled tails show over the back.
function drawFrontTail(ctx, P, F, lie, stand, wagA) {
  const cw = FV.chestW, ch = FV.chestH, side = F;
  const up = P.tail === 'curl' || (P.tail === 'plume' && P.T.tailUp);
  const sad = ST.exp === 'sad' ? 0.9 : ST.exp === 'sleepy' ? 0.35 : ST.exp === 'excited' ? -0.5 : 0; // tucked low / held high
  let tx = side * cw * 0.55, ty = lie ? -P.hipRy * 0.9 : stand ? FV.chestY + ch * 0.1 : -P.hipRy * 0.7, rel;
  if (up && !lie) { tx = side * cw * 0.45; ty = FV.chestY - ch * 0.1; rel = 0.35 + sad + wagA * 0.35; }
  else rel = clamp((lie ? 1.2 : 0.8) + sad + wagA, 0.2, lie ? 1.45 : 1.3); // never sweeps below the floor
  ctx.save(); ctx.translate(tx, ty);
  ctx.rotate(-Math.PI / 2 + side * rel);
  if (side < 0) ctx.scale(1, -1);
  tail(ctx, P, wagA * 0.5, false);
  ctx.restore();
}

function drawFront(ctx, dog, o, P, t, K, F, sx) {
  const pal = P.pal, ow = P.ow;
  const pose = FRONT_POSES[o.pose] ? o.pose : 'sit';
  frontLayout(P, pose, t, ST.exp, F);
  if (o.blend !== false) { // ease layout changes between front poses
    const key = o.key ?? dog.id ?? 'dog', now = performance.now() / 1000;
    let m = frontMem.get(key);
    if (!m || now - m.at > 0.5) { m = { c: FV.chestY, h: FV.headY, u: FV.tumY, at: now }; frontMem.set(key, m); if (frontMem.size > 64) frontMem.clear(); }
    const k = 1 - Math.exp(-(now - m.at) * 11); m.at = now;
    m.c = lerp(m.c, FV.chestY, k); m.h = lerp(m.h, FV.headY, k); m.u = lerp(m.u, FV.tumY, k);
    const belly = isBelly(pose);
    FV.chestY = m.c; FV.headY = m.h; FV.tumY = m.u;
    FV.neckY = belly ? FV.headY + P.headR * 0.98 : FV.chestY - FV.chestH * 0.78;
  }
  const cw = FV.chestW, ch = FV.chestH;
  ctx.save();
  ctx.translate(o.x, o.y);
  if (o.shadow !== false) {
    ctx.fillStyle = 'rgba(59,42,34,0.2)';
    const sw = isBelly(pose) ? FV.bodyRx * 1.45 + P.hipRy : pose === 'lie' || pose === 'sleep' ? cw * 1.75 : cw * 1.5;
    ctx.beginPath(); ctx.ellipse(0, 0, (sw + 10) * K * sx, (7 + 5 * K), 0, 0, TAU); ctx.fill();
  }
  ctx.scale(K * sx, K);
  if (FV.hop) ctx.translate(0, -FV.hop);
  FRIG[HDY] = FV.headY; FRIG[HDX] = FV.headX;
  let tilt = applyLook(o, FRIG, K, 1, 'front');
  const belly0 = isBelly(pose);
  if (o.lookAt && !belly0) { // the whole dog turns a little toward what it looks at: head swings over, chest leans
    FV.headX += ST.yaw * P.headR * 0.5; FV.lean += ST.yaw * 0.11;
  }
  // 3/4 turn (opts.turn 0.72..1): the face keeps turning toward the side the dog faces
  const side34 = clamp((1 - (o._turn ?? 1)) / (1 - TURN_FRONT), 0, 1);
  if (side34 > 0 && !belly0) { ST.yaw += F * side34 * 0.32; FV.headX += F * side34 * P.headR * 0.28; FV.lean += F * side34 * 0.07; }
  // petting: push up into the hand, lean the cheek into it, nuzzle
  const pw = petWeight(dog, o);
  if (pw > 0) {
    petFace(pw, t);
    const R = P.headR, reg = PETP.region;
    const lx = (PETP.x - o.x) / (K * sx), ly = (PETP.y - o.y) / K;
    if (!belly0) {
      const onHead = reg === 'head' || reg === 'ears' || reg === 'chin', k = onHead ? 1 : 0.5;
      const dx = clamp((lx - FV.headX) / R, -1, 1);
      FV.headX += dx * R * 0.18 * pw * k;
      FV.headY -= R * (0.2 + (reg === 'chin' ? 0.12 : 0)) * pw * k + Math.max(0, Math.min(R, FV.headY - R - ly)) * 0.12 * pw * k;
      FV.neckY -= R * 0.08 * pw * k;
      tilt += (dx * 0.22 + Math.sin(t * 2.4) * 0.07) * pw * k + (reg === 'chin' ? 0 : 0);
      if (!onHead) FV.lean += clamp((lx) / (FV.chestW * 3), -1, 1) * 0.08 * pw;
    } else FV.kick = pw * (reg === 'belly' || reg === 'chest' ? 1 : 0.3);
    void ly;
  }
  if (FV.lean) { ctx.translate(0, FV.chestY); ctx.rotate(FV.lean); ctx.translate(0, -FV.chestY); }
  secondary(dog, o, P, K, 1, o.x + FV.headX * K * sx, o.y + FV.headY * K, o.x, o.y + FV.chestY * K);
  if (isBelly(pose)) { drawFrontBelly(ctx, o, P, t, F, pose, tilt); ctx.restore(); return; }
  const dirty = o.dirty || 0;
  const sm = socksMode(P);
  const lie = pose === 'lie' || pose === 'sleep', stand = pose === 'stand';
  const item = CUR_ITEM;
  const pcol = (c) => (dirty > 0.3 ? mix(c, '#7a5a3c', Math.min(0.6, dirty * 0.6)) : c);
  const pawCol = pcol(sm ? pal.accent : pal.base), farPaw = pcol(sm ? mix(pal.accent, pal.far, 0.35) : pal.far);
  // tail behind (wagging over one side; curled tails show over the back)
  const wagHz = (6 + 12 * ST.wag) * ST.wagHz;
  const wagAmp = (0.15 + 0.6 * ST.wag) * (pose === 'sleep' ? 0.1 : 1) * (ST.wagAmp ?? 1);
  const wagA = Math.sin(t * wagHz) * wagAmp;
  if (ST.blur > 0.2 && wagHz * wagAmp > 4) { // blurred fast wag: ghost tails across the swing
    ctx.globalAlpha = 0.2 * ST.blur;
    drawFrontTail(ctx, P, F, lie, stand, wagAmp * 0.95); drawFrontTail(ctx, P, F, lie, stand, -wagAmp * 0.95);
    ctx.globalAlpha = 0.32 * ST.blur;
    drawFrontTail(ctx, P, F, lie, stand, wagAmp * 0.5); drawFrontTail(ctx, P, F, lie, stand, -wagAmp * 0.5);
    ctx.globalAlpha = 1;
  }
  drawFrontTail(ctx, P, F, lie, stand, wagA);
  // hind quarters
  const hipW = cw * 0.92;
  if (stand) {
    // receding tummy and the hind legs further back (smaller, higher, in shade)
    ctx.beginPath(); ell(ctx, 0, FV.chestY + ch * 0.9, cw * 0.62, ch * 0.42);
    ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = pal.shade; ctx.fill();
    for (const s of SIDES) {
      const x0 = s * cw * 0.55, y0 = FV.chestY + ch * 0.9, x1 = s * cw * 0.8, y1 = -P.pawRy * 2.0 - P.legLen * 0.05;
      frontLimb(ctx, P, x0, y0, x1, y1, P.legW * 0.95, pal.far, sm === 2 ? mix(pal.accent, pal.far, 0.35) : null);
      paw(ctx, P, x1 - P.pawRx * 0.25, y1, 0, farPaw, pal.outline, false, false, 0.85);
    }
  } else if (lie) {
    // the loaf of the body behind the chest, hind feet tucked at its sides
    const lw = Math.max(cw * 1.6, P.headR * 1.3);
    for (const s of SIDES) paw(ctx, P, s * lw * 0.93 - P.pawRx * 0.28, -P.pawRy * 0.95, s * 0.35, farPaw, pal.outline, false, true, 0.85);
    ctx.beginPath(); fluffEll(ctx, 0, -P.hipRy * 1.1, lw, P.hipRy * 1.15, 0, 12, P.fur === 'short' ? 0 : 0.04, false, 3.3, 6.1);
    ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = pal.base; ctx.fill();
    ctx.save(); ctx.clip(); ctx.translate(0, -P.hipRy); ctx.scale(cw * 1.5, P.hipRy * 1.1); ctx.fillStyle = gFront; ctx.fillRect(-2, -2, 4, 4); ctx.restore();
  } else {
    // sitting: haunches, hind feet peeking out sideways from under them
    for (const s of SIDES) paw(ctx, P, s * (hipW + P.hipRy * 0.42) - P.pawRx * 0.28, -P.pawRy * 1.15, s * 0.55, farPaw, pal.outline, false, true, 0.82);
    for (const s of SIDES) {
      ctx.beginPath(); ell(ctx, s * hipW, -P.hipRy * 0.78, P.hipRy * 0.74, P.hipRy * 0.84, s * 0.15);
      ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = pal.base; ctx.fill();
      ctx.save(); ctx.clip(); ctx.translate(s * hipW, -P.hipRy * 0.78); ctx.scale(P.hipRy, P.hipRy); ctx.fillStyle = gBody; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
      ctx.strokeStyle = pal.line; ctx.globalAlpha = 0.5; ctx.lineWidth = ow * 0.9; // thigh crease
      ctx.beginPath(); ctx.ellipse(s * hipW, -P.hipRy * 0.78, P.hipRy * 0.5, P.hipRy * 0.55, 0, s > 0 ? -2.4 : -0.75, s > 0 ? -1.6 + 0.1 : 0.05); ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
  // body (chest + tummy + neck) union
  ctx.beginPath();
  const fur = P.fur, fluff = fur === 'curly' ? 0.05 : fur === 'long' ? 0.07 : fur === 'plush' ? 0.035 : 0;
  if (fluff) fluffEll(ctx, 0, FV.chestY, cw, ch, 0, 14, fluff, false, fur === 'curly' ? 0 : 0.3, fur === 'curly' ? TAU : 2.8);
  else ell(ctx, 0, FV.chestY, cw, ch);
  if (!stand && !lie) ell(ctx, 0, FV.tumY, cw * 0.9, P.hipRy * 0.85);
  capsule(ctx, 0, FV.chestY - ch * 0.4, FV.neckW, FV.headX, FV.headY, P.headR * 0.55);
  ctx.lineJoin = 'round';
  ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke();
  ctx.fillStyle = pal.base; ctx.fill();
  ctx.save(); ctx.clip();
  const pat = P.pattern;
  if (pat !== 'solid' && pat !== 'socks' && !(pat === 'mask' && pal.accDark)) {
    ctx.fillStyle = pal.accent; ctx.beginPath();
    ell(ctx, 0, FV.chestY + ch * 0.15, cw * (pat === 'tan' ? 0.4 : 0.62), ch * 0.95);
    if (!stand && !lie) ell(ctx, 0, FV.tumY, cw * 0.55, P.hipRy * 0.7);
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
  const sweater = item && item.style === 'sweater';
  if (sweater) sweaterFront(ctx, P, item, cw, ch, FV.chestY, ow);
  ctx.translate(0, FV.chestY); ctx.scale(cw * 1.3, ch * 1.3); ctx.fillStyle = gFront; ctx.fillRect(-2, -2, 4, 4);
  ctx.restore();
  // front legs
  const legTop = FV.chestY + ch * 0.25;
  for (const s of SIDES) {
    const lx = s * cw * (stand ? 0.42 : 0.38);
    if (lie) { // forearms reaching toward the camera, big paws in front
      const px = s * cw * 0.58, py = -P.pawRy * 0.2 + 2;
      frontLimb(ctx, P, s * cw * 0.45, legTop, px, py - P.pawRy * 0.6, P.legW * 1.15, pal.base, sm === 2 ? pal.accent : null);
      paw(ctx, P, px - P.pawRx * 0.35, py, 0, pawCol, pal.outline, false, true, 1.28);
      continue;
    }
    const raised = (pose === 'beg') || (pose === 'shake' && s === -F);
    if (raised) continue;
    const by = -P.pawRy * 0.72 - (FV.tap ? Math.max(0, FV.tap * s) * P.legLen * 0.14 : 0); // excited: forepaws tap
    frontLimb(ctx, P, lx, legTop, lx * 1.04, by, P.legW * (stand ? 1.15 : 1.05), pal.base, sm === 2 ? pal.accent : null);
    if (sweater) sleeveFront(ctx, item, lx, legTop, lx * 1.04, by, P.legW * 1.15, ow);
    paw(ctx, P, lx * 1.04 - P.pawRx * 0.3, by, 0, pawCol, pal.outline, false, true, 1.14);
  }
  if (P.T.ruff || P.fur === 'long') {
    ctx.beginPath(); fluffEll(ctx, 0, FV.neckY + P.headR * 0.35, FV.neckW * 1.45, P.headR * 0.8, 0, 12, 0.09);
    ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = P.pattern === 'collar' ? pal.accent : pal.base; ctx.fill();
  }
  // neck item: drawn BEFORE the head so the chin and muzzle always overlap it (never a collar across the mouth),
  // and placed at the throat just under the jaw (follows the head when it bobs, hangs low or pushes up).
  if (item && pose !== 'sleep') {
    const jaw = FV.headY + P.headR * FRONT_HEAD * (P.snout === 'long' ? 1.02 : P.snout === 'medium' ? 0.94 : 0.86);
    const cy = Math.max(FV.neckY + FV.chestH * 0.1, jaw);
    ctx.save(); ctx.translate(FV.headX * 0.6, 0); neckFront(ctx, P, item, cy, FV.neckW * 1.06, ow); ctx.restore();
  }
  // head
  ctx.save();
  ctx.translate(FV.headX, FV.headY);
  ctx.rotate(ST.tilt + tilt + (pose === 'sleep' ? 0.15 : 0));
  ctx.scale(FRONT_HEAD, FRONT_HEAD); // close-ups read better with a slightly bigger face
  drawHead(ctx, P, ST);
  if (CUR_HEAD) headItem(ctx, P, CUR_HEAD, ST);
  ctx.restore();
  // raised paws in front of the chest
  for (const s of SIDES) {
    const raised = (pose === 'beg') || (pose === 'shake' && s === -F);
    if (!raised) continue;
    const bob = Math.sin(t * (pose === 'beg' ? 3.2 : 7)) * 2;
    const px = s * cw * (pose === 'shake' ? 0.55 : 0.4), py = pose === 'shake' ? FV.chestY + ch * 0.35 + bob : FV.chestY + ch * 0.05 + bob;
    const sx0 = s * cw * 0.45, sy0 = legTop - ch * 0.2;
    frontLimb(ctx, P, sx0, sy0, px, py, P.legW, pal.base, null);
    paw(ctx, P, px - P.pawRx * 0.3, py, Math.PI, pawCol, pal.outline, pose === 'shake', pose !== 'shake', pose === 'shake' ? 1.35 : 1.1);
  }
  if (pose === 'sleep') effects(ctx, P, ZR(FV.headX, FV.headY), t, o);
  ctx.restore();
}

// Front view, lying on its back for belly rubs: the dog lies across the floor, spine horizontal, seen from
// above-front. Belly to the camera, all four paws flopped up in the air, head upside down at one end with
// the ears splayed on the floor, tail sweeping the floor at the other end.
function drawFrontBelly(ctx, o, P, t, F, pose, tilt) {
  const pal = P.pal, ow = P.ow;
  const bx = FV.bodyRx, by = FV.bodyRy, cy = FV.chestY;
  const roll = pose === 'roll';
  const rock = roll ? Math.sin(t * 3.1) : Math.sin(t * 1.3) * 0.25; // roll: wriggles side to side on its back
  const kick = Math.sin(t * ((roll ? 7 : 4.2) + 11 * FV.kick)) * (1 + 2.2 * FV.kick); // belly scratch: legs paddle
  const sm = socksMode(P), dirty = o.dirty || 0;
  const pcol = (c) => (dirty > 0.3 ? mix(c, '#7a5a3c', Math.min(0.6, dirty * 0.6)) : c);
  const pawCol = pcol(sm ? pal.accent : pal.base), farPaw = pcol(sm ? mix(pal.accent, pal.far, 0.35) : pal.far);
  const lowCol = sm === 2 ? pal.accent : null, farLow = sm === 2 ? mix(pal.accent, pal.far, 0.35) : null;
  const L = P.legLen, lw = P.legW;
  ST.earFlap = Math.max(ST.earFlap, 0.5 + 0.1 * Math.sin(t * 2)); // ears splay out on the floor
  ctx.save();
  // rocking on the spine: the body tips a little toward the near / far side
  ctx.translate(0, cy); ctx.rotate(rock * 0.07); ctx.translate(rock * by * 0.12, -cy);
  const hx = -F * bx, fx = F * bx; // hip end / chest end
  // tail sweeping the floor out of the hip end
  {
    const wagA = Math.sin(t * (6 + 12 * ST.wag) * ST.wagHz) * (0.25 + 0.5 * ST.wag);
    ctx.save(); ctx.translate(hx + F * bx * 0.08, cy + by * 0.35);
    const ta = 0.2 + wagA * 0.45; // along the floor, fanning
    ctx.rotate(F > 0 ? Math.PI + ta : -ta);
    if (F > 0) ctx.scale(1, -1);
    tail(ctx, P, wagA * 0.4, false, true); ctx.restore();
  }
  // far-side legs (attached along the top edge of the torso), behind the body: paws up in the air
  const legUp = (rx, ry, kx, ky, px, py, w, col, low, pc, pads, sc) => {
    frontLimb(ctx, P, rx, ry, kx, ky, w * 1.08, col, null);
    frontLimb(ctx, P, kx, ky, px, py, w * 0.92, col, low);
    paw(ctx, P, px - P.pawRx * 0.28, py, Math.PI + (px > kx ? -0.5 : 0.5), pc, pal.outline, pads, !pads, sc);
  };
  {
    const r1 = fx * 0.62, r2 = hx * 0.6, top = cy - by * 0.55;
    // far foreleg: elbow up, wrist flopped toward the head
    legUp(r1, top, r1 + F * L * 0.08, top - L * 0.5, r1 + F * L * 0.3, top - L * 0.68 - kick * 2, lw, pal.far, farLow, farPaw, true, 0.95);
    // far hind leg: knee up and out, foot dangling
    legUp(r2, top, r2 - F * L * 0.12, top - L * 0.55, r2 + F * L * 0.12, top - L * 0.8 + kick * 3, lw * 1.1, pal.far, farLow, farPaw, true, 0.95);
  }
  // neck to the head on the floor
  ctx.beginPath(); capsule(ctx, fx * 0.7, cy, by * 0.7, FV.headX, FV.headY, P.headR * 0.55);
  ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = pal.base; ctx.fill();
  // torso (seen from above: a long soft oval, chest end a little fuller)
  ctx.beginPath();
  const fur = P.fur, fluff = fur === 'curly' ? 0.05 : fur === 'long' ? 0.06 : fur === 'plush' ? 0.035 : 0;
  if (fluff) fluffEll(ctx, 0, cy, bx, by, 0, 18, fluff); else ell(ctx, 0, cy, bx, by);
  ell(ctx, fx * 0.45, cy - by * 0.02, bx * 0.55, by * 1.06);
  ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = pal.base; ctx.fill();
  ctx.save(); ctx.clip();
  // pale, soft belly with a pink tummy, running along the body
  const lightAcc = !pal.accDark && P.pattern !== 'solid' && P.pattern !== 'socks';
  const belly = lightAcc ? pal.accent : mix(pal.base, '#fff3ea', pal.dark ? 0.35 : 0.5);
  ctx.fillStyle = belly; ctx.beginPath(); ell(ctx, fx * 0.05, cy + by * 0.12, bx * 0.86, by * 0.62); ctx.fill();
  ctx.fillStyle = 'rgba(244,160,165,0.45)'; ctx.beginPath(); ell(ctx, hx * 0.3, cy + by * 0.16, bx * 0.4, by * 0.38); ctx.fill();
  ctx.fillStyle = 'rgba(228,143,154,0.7)'; ctx.beginPath();
  for (let i = 0; i < 4; i++) for (const s of SIDES) { const x = F * bx * (0.42 - i * 0.24), y = cy + by * 0.12 + s * by * 0.22; ctx.moveTo(x + 1.3, y); ctx.arc(x, y, 1.3, 0, TAU); }
  ctx.fill();
  // fur tufts on the chest and rib lines
  ctx.strokeStyle = pal.line; ctx.globalAlpha = 0.45; ctx.lineWidth = ow * 0.8; ctx.beginPath();
  for (let i = -2; i <= 2; i++) { const x = fx * 0.62 + F * Math.abs(i) * 2, y = cy + i * by * 0.17; ctx.moveTo(x, y - 2); ctx.lineTo(x + F * 4, y); ctx.lineTo(x, y + 2); }
  for (const s of SIDES) { ctx.moveTo(fx * 0.15, cy + s * by * 0.72); ctx.quadraticCurveTo(0, cy + s * by * 0.55, hx * 0.2, cy + s * by * 0.72); }
  ctx.stroke(); ctx.globalAlpha = 1;
  if (dirty > 0.05) {
    ctx.fillStyle = 'rgba(112,80,52,' + (0.3 + 0.4 * dirty).toFixed(2) + ')'; ctx.beginPath();
    for (let i = 0; i < 2 + dirty * 6; i++) { const u = fract(ST.seed * 3.1 + i * 0.618), v = fract(ST.seed * 1.7 + i * 0.41); ell(ctx, (u - 0.5) * bx * 1.6, cy + (v - 0.5) * by * 1.5, 4 + 5 * dirty, 3 + 3 * dirty, u * 3); }
    ctx.fill();
  }
  if (CUR_ITEM && CUR_ITEM.style === 'sweater') sweaterFront(ctx, P, CUR_ITEM, bx * 0.55, by * 0.9, cy, ow);
  ctx.translate(0, cy); ctx.scale(bx * 1.2, by * 1.4); ctx.fillStyle = gFront; ctx.fillRect(-2, -2, 4, 4);
  ctx.restore();
  // near-side legs, in front: a chunky thigh at the hip end and a foreleg at the chest end, paws up
  {
    const r1 = fx * 0.55, r2 = hx * 0.55, low = cy + by * 0.35;
    legUp(r2, low, r2 - F * L * 0.22, cy - by * 0.75, r2 - F * L * 0.02, cy - by - L * 0.42 - kick * 3, lw * 1.15, pal.base, lowCol, pawCol, true, 1.05);
    ctx.beginPath(); ell(ctx, r2 - F * L * 0.05, cy + by * 0.05, P.hipRy * 0.62, P.hipRy * 0.78, F * 0.5);
    ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = pal.base; ctx.fill();
    ctx.strokeStyle = pal.line; ctx.globalAlpha = 0.5; ctx.lineWidth = ow * 0.9; ctx.beginPath();
    ctx.ellipse(r2 - F * L * 0.05, cy + by * 0.05, P.hipRy * 0.4, P.hipRy * 0.5, F * 0.5, -2.2, -0.9); ctx.stroke(); ctx.globalAlpha = 1;
    legUp(r1, low - by * 0.2, r1 + F * L * 0.12, cy - by * 0.8, r1 + F * L * 0.42, cy - by - L * 0.28 + kick * 2, lw * 1.05, pal.base, lowCol, pawCol, true, 1.05);
  }
  ctx.restore();
  // head lolling on the floor at the chest end: crown toward the outside, ears splayed
  ctx.save();
  ctx.translate(FV.headX + rock * by * 0.1, FV.headY);
  const hr = F * 1.12 + tilt * 0.4 + ST.tilt * 0.5 + rock * 0.1;
  ctx.rotate(hr); // lolling sideways: crown out, cheek on the floor
  ST.tongueRot = -hr * 0.85; // the tongue flops out toward the floor
  drawHead(ctx, P, ST);
  if (CUR_HEAD) headItem(ctx, P, CUR_HEAD, ST);
  ctx.restore();
  if (CUR_ITEM && CUR_ITEM.style !== 'sweater') {
    ctx.save(); ctx.translate(fx * 0.95 + F * P.headR * 0.1, cy - by * 0.1); ctx.rotate(F * Math.PI / 2);
    neckFront(ctx, P, CUR_ITEM, 0, FV.neckW, ow); ctx.restore();
  }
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
  P.ow = P.owBase * Math.pow(Math.max(0.2, sc), -0.4) * (P.pal.lightCoat ? 1.15 : 1); // outlines grow gently, not linearly, when zoomed in
  return { P, t, K, F };
}

// Continuous turn toward the camera: 0 = side profile, 1 = facing the camera. view 'three4' = 0.5 by default,
// 'front' = 1, 'side' = 0; opts.turn overrides. lookAt below / above the dog nudges the turn (it turns to look at you).
const TURN_FRONT = 0.72; // turn >= this: drawn with the front rig (the face keeps turning until 1)
function turnOf(o, K) {
  let tu = o.turn != null ? o.turn : o.view === 'three4' ? 0.5 : o.view === 'front' ? 1 : 0;
  if (tu > 0 && tu < 1 && o.lookAt) { // turns toward the camera to look down at you or back over its shoulder
    const fx = (o.lookAt.x - o.x) * (o.facing === -1 ? -1 : 1);
    tu += clamp((o.lookAt.y - o.y) / (260 * K), -1, 1) * 0.12 + clamp(-fx / (220 * K), -1, 1) * 0.16;
  }
  return clamp(tu, 0, 1);
}
function drawView(ctx, dog, o, P, t, K, F, pose, front) {
  if (front) {
    const r = rigFor(dog, o, P, 'stand', t * moodTimeScale(o.expression, 'stand'));
    setupState(dog, o, P, r, t);
    ST.mouth = (pose === 'sleep') ? 0 : ST.mouth;
    ST.eyesClosed = pose === 'sleep' ? 1 : 0;
    ST.earSwing = 0;
    drawFront(ctx, dog, o, P, t, K, F, 1);
  } else {
    const r = rigFor(dog, o, P, pose, t * moodTimeScale(o.expression, pose));
    setupState(dog, o, P, r, t);
    drawSide(ctx, dog, o, P, r, t, K, F, 1);
  }
}
export function drawDog(ctx, dog, o) {
  grads(ctx);
  itemsOf(dog, o);
  const { P, t, K, F } = prep(dog, o);
  setAccTime(t);
  const pose = o.pose || 'stand';
  const canFront = !!FRONT_POSES[pose];
  let turn = turnOf(o, K);
  if (!canFront && pose !== 'spin') turn = Math.min(turn, TURN_FRONT - 0.02); // side-only poses: at most 3/4
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (pose === 'spin') {
    const ang = t * TAU * 0.85, c = Math.cos(ang);
    poseRig('spin', RIG, P, t);
    const r = RIG;
    setupState(dog, o, P, r, t);
    if (Math.abs(c) < 0.3 && Math.sin(ang) > 0) { // facing the camera mid-turn
      const oo = Object.assign({}, o); oo.pose = 'stand'; oo.view = 'front'; oo._turn = 1;
      drawFront(ctx, dog, oo, P, t, K, F, 0.75 + Math.abs(c));
    } else {
      const oo = Object.assign({}, o); oo._turn = 0;
      drawSide(ctx, dog, oo, P, r, t, K, F * (c < 0 ? -1 : 1), 0.3 + 0.7 * Math.abs(c));
    }
    ctx.restore();
    return;
  }
  const oo = Object.assign({}, o); oo._turn = turn;
  drawView(ctx, dog, oo, P, t, K, F, pose, turn >= TURN_FRONT);
  ctx.restore();
}

// ----- geometry queries (bounds, anchors, hit testing) -----
// Turn of a query (same rules as drawDog). Sets QT.tc / QT.ts for the 3/4 shear; returns true if drawn front-on.
const QT = { tc: 1, ts: 0, turn: 0 };
function queryTurn(o, K) {
  const pose = o.pose || 'stand';
  let tu = turnOf(o, K);
  if (!FRONT_POSES[pose] && pose !== 'spin') tu = Math.min(tu, TURN_FRONT - 0.02);
  QT.turn = tu;
  const front = tu >= TURN_FRONT && !!FRONT_POSES[pose];
  const th = front ? 0 : clamp(tu, 0, 0.95) * Math.PI / 2;
  QT.tc = Math.cos(th); QT.ts = Math.sin(th);
  return front;
}
function toLocal(o, r, K, F, p, out) {
  out.x = (p.x - o.x) / (K * F * QT.tc);
  out.y = (p.y - o.y) / K - E3 * QT.ts * out.x + (r ? r[LIFT] : 0);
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
function sideView(o, K) { return !queryTurn(o, K); }

export function dogBounds(dog, o) {
  const { P, t, K, F } = prep(dog, o);
  if (!sideView(o, K)) {
    const pose = FRONT_POSES[o.pose] ? o.pose : 'sit';
    frontLayout(P, pose, t, o.expression, F);
    const it = headOf(dog, o);
    if (isBelly(pose)) {
      const bx = FV.bodyRx, x0 = -bx - P.tailLen * 0.95 - 6, x1 = FV.headX * F + P.headR * 1.6 + 6;
      const top = Math.min(FV.chestY - FV.bodyRy - P.legLen * 0.85 - P.pawRy * 2.2, FV.headY - P.headR * 1.5) * K;
      const ax = F > 0 ? o.x + x0 * K : o.x - x1 * K;
      return { x: ax, y: o.y + top, w: (x1 - x0) * K, h: -top + 4 * K };
    }
    const body = isBelly(pose) ? FV.bodyRx * 2.1 + P.pawRx * 2 + P.legW : pose === 'lie' || pose === 'sleep' ? FV.chestW * 3.2 : FV.chestW * 1.9 + P.headR * 0.6;
    const w = Math.max(body, P.headR * (P.ear === 'prick' || P.ear === 'tipped' ? 2.4 : 3.0)) * K;
    const top = (FV.headY - P.headR * (2.0 + (it && it.style === 'hat' ? 0.9 : 0))) * K;
    const bot = (pose === 'lie' ? 6 : 4) * K;
    return { x: o.x - w / 2 - 4, y: o.y + top, w: w + 8, h: -top + bot };
  }
  const r = queryRig(dog, o, P, t);
  const tg = tailGeom(r, P);
  let x0 = Math.min(r[HX] - P.hipRx, tg.x - P.tailW, r[FNX] - P.pawRx, r[BNX] - P.pawRx, r[HDX] - P.headR * 1.1) - 4;
  const x1 = Math.max(r[SX] + P.chestRx, r[HDX] + P.headR * 0.9 + P.snoutLen + P.snoutR, r[FNX] + P.pawRx * 1.4, tg.x + P.tailW) + 4;
  let y0 = Math.min(r[SY] - P.chestRy, r[HY] - P.hipRy, r[HDY] - P.headR * (P.ear === 'prick' || P.ear === 'tipped' ? 1.75 : 1.25), r[FNY] - P.pawRy, r[BNY] - P.pawRy, tg.y - P.tailW * 1.5) - r[LIFT] - 4;
  const it = headOf(dog, o);
  if (it) y0 -= P.headR * (it.style === 'hat' ? 0.9 : 0.4);
  let y1 = 2;
  if (QT.ts > 0.01) { // 3/4: foreshortened, wider, head end lower / rump end higher
    const zw = P.chestRy * 0.72 * QT.ts;
    y0 += Math.min(x0, x1) * E3 * QT.ts - zw * 0.3; y1 += Math.max(x0, x1) * E3 * QT.ts + zw * 0.3;
    x0 = x0 * QT.tc - zw; const x1b = x1 * QT.tc + zw + P.headR * 0.4 * QT.ts;
    const ax = F > 0 ? o.x + x0 * K : o.x - x1b * K;
    return { x: ax, y: o.y + y0 * K, w: (x1b - x0) * K, h: (y1 - y0) * K };
  }
  const ax = F > 0 ? o.x + x0 * K : o.x - x1 * K;
  return { x: ax, y: o.y + y0 * K, w: (x1 - x0) * K, h: (y1 - y0) * K };
}

const LP = { x: 0, y: 0 };
export function dogAnchors(dog, o) {
  const { P, t, K, F } = prep(dog, o);
  if (!sideView(o, K)) {
    const pose = FRONT_POSES[o.pose] ? o.pose : 'sit';
    frontLayout(P, pose, t, o.expression, F);
    const hy = o.y + FV.headY * K;
    if (isBelly(pose)) { const hx = o.x + FV.headX * K; return { head: { x: hx + F * P.headR * K * 0.5, y: hy }, mouth: { x: hx, y: hy - P.headR * K * 0.5 }, tail: { x: o.x - F * FV.bodyRx * K, y: o.y }, back: { x: o.x, y: o.y + FV.tumY * K }, belly: { x: o.x, y: o.y + FV.tumY * K } }; }
    return { head: { x: o.x, y: hy - P.headR * K * 0.6 }, mouth: { x: o.x, y: hy + P.headR * K * 0.55 }, tail: { x: o.x + F * FV.chestW * K, y: o.y - P.hipRy * K }, back: { x: o.x, y: o.y + (FV.chestY - FV.chestH) * K } };
  }
  const r = queryRig(dog, o, P, t);
  const X = (lx) => o.x + lx * K * F * QT.tc;
  const Y = (ly, lx = 0) => o.y + (ly - r[LIFT] + E3 * QT.ts * lx) * K;
  const sl = P.snoutLen + P.headR * 0.6;
  const ha = r[HANG];
  const mx = r[HDX] + Math.cos(ha) * sl - Math.sin(ha) * P.headR * 0.45, my = r[HDY] + Math.sin(ha) * sl + Math.cos(ha) * P.headR * 0.45;
  const tr = bodyPt(r, r[HX], r[HY], -P.hipRx * 0.85, -P.hipRy * 0.35, LP);
  return {
    head: { x: X(r[HDX]), y: Y(r[HDY] - P.headR * 0.9, r[HDX]) },
    mouth: { x: X(mx), y: Y(my, r[HDX]) },
    tail: { x: X(tr.x), y: Y(tr.y, tr.x) },
    back: { x: X((r[SX] + r[HX]) / 2), y: Y(Math.min(r[SY] - P.chestRy, r[HY] - P.hipRy), (r[SX] + r[HX]) / 2) },
  };
}

const HP = { x: 0, y: 0 };
export function dogHitTest(dog, o, p) {
  const { P, t, K, F } = prep(dog, o);
  const tol = 8 / K; // finger tolerance (local units)
  if (!sideView(o, K)) {
    const pose = FRONT_POSES[o.pose] ? o.pose : 'sit';
    frontLayout(P, pose, t, o.expression, F);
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
    if (isBelly(pose)) { // on its back: almost everything you can reach is tummy
      const bx = FV.bodyRx, by = FV.bodyRy, dx = x / (bx + tol), dy = (y - FV.chestY) / (by + tol);
      if (dx * dx + dy * dy <= 1) return Math.abs(x) < bx * 0.72 && y > FV.chestY - by * 0.55 ? 'belly' : 'body';
      if (Math.abs(x) < bx * 1.25 + P.pawRx + tol && y > FV.chestY - by * 1.15 && y < 4) return 'body';
      return null;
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
