// Pose rigs. Each pose fills a flat Float32Array "rig" (local units, facing right, ground y=0,
// y up is negative). Rigs are plain numbers so two poses can be blended for smooth transitions.
import { clamp, lerp, fract, TAU } from './util.js';

let n = 0;
export const SX = n++, SY = n++, HX = n++, HY = n++, FLIP = n++,
  HDX = n++, HDY = n++, HANG = n++, YAW = n++, HFLIP = n++,
  FNX = n++, FNY = n++, FFX = n++, FFY = n++, BNX = n++, BNY = n++, BFX = n++, BFY = n++,
  TANG = n++, TAMP = n++, LIFT = n++, ROT = n++, ROTY = n++, HAUNCH = n++, EYES = n++, MOUTH = n++, TONGUE = n++,
  EAR = n++, EARSWING = n++, FRONTOVER = n++, BREATH = n++, DIG = n++, ZZZ = n++, STIFF = n++, SQY = n++,
  PEEK = n++, CHEW = n++, LAP = n++, TAILGROUND = n++, HEADSIDE = n++,
  BEND = n++, EARLAG = n++, TAILLAG = n++, EARB = n++, BACKV = n++; // BACKV: rolled away from the camera (near legs hidden behind the body) // EARB: ear/jowl bounce (gait impacts) // spine arch (local units, + = arched up), gait-driven ear / tail follow-through (rad)
export const RIG_N = n;

export const POSES = ['stand', 'sit', 'lie', 'sleep', 'walk', 'run', 'beg', 'roll', 'belly', 'jump', 'eat', 'drink', 'shake', 'spin', 'playdead', 'bow', 'dig'];

// Body-frame point (bx,by) relative to (ox,oy) for the rig's body angle/flip.
const _pt = { x: 0, y: 0 }, _pt2 = { x: 0, y: 0 };
export function bodyAngle(r) { return Math.atan2(r[SY] - r[HY], r[SX] - r[HX]); }
export function bodyPt(r, ox, oy, bx, by, out = _pt) {
  const a = bodyAngle(r), c = Math.cos(a), s = Math.sin(a), fl = r[FLIP];
  const yy = by * fl;
  out.x = ox + bx * c - yy * s; out.y = oy + bx * s + yy * c;
  return out;
}
export function frontRoot(r, P, out) { return bodyPt(r, r[SX], r[SY], P.chestRx * 0.12, P.chestRy * 0.42, out); }
export function hindRoot(r, P, out) { return bodyPt(r, r[HX], r[HY], -P.hipRx * 0.12, P.hipRy * 0.38, out); }
export function neckBase(r, P, out) { return bodyPt(r, r[SX], r[SY], P.chestRx * 0.42, -P.chestRy * 0.42, out); }

function base(r, P) {
  r.fill(0);
  r[FLIP] = 1; r[HFLIP] = 1; r[YAW] = 0.92; r[TAMP] = 1; r[SQY] = 1;
}
const chestY = (P) => -(P.legLen + P.chestRy * 0.42);
const hipY = (P) => -(P.legLen * 1.02 + P.hipRy * 0.38);

// Head on an upright neck rising from the chest.
function headUp(r, P, fwd = 0, up = 0) {
  const nb = neckBase(r, P, _pt);
  // the head sits up and forward on a visible neck (shorter on puppies: neckLen shrinks with pp)
  r[HDX] = nb.x + P.neckLen * (0.56 + fwd) + P.headR * 0.16;
  r[HDY] = nb.y - P.neckLen * (0.98 + up) - P.headR * 0.5;
}
function standLegs(r, P, spread = 1) {
  const py = -P.pawRy * 0.95;
  r[FNX] = r[SX] + P.chestRx * 0.16 + 3 * spread; r[FNY] = py;
  r[FFX] = r[SX] + P.chestRx * 0.12 - 8 * spread; r[FFY] = py;
  r[BNX] = r[HX] - P.hipRx * 0.12 - 3 * spread; r[BNY] = py;
  r[BFX] = r[HX] - P.hipRx * 0.12 + 8 * spread; r[BFY] = py;
}

const P_ = {};
P_.stand = (r, P, t) => {
  base(r, P);
  const br = Math.sin(t * 2.3);
  r[SX] = P.bodyLen * 0.5; r[SY] = chestY(P) + br * 0.5;
  r[HX] = -P.bodyLen * 0.5; r[HY] = hipY(P);
  headUp(r, P);
  r[HDY] += br * 0.7;
  r[BREATH] = br * 0.025;
  standLegs(r, P);
};

// Gallop keyframes per leg: [phase, dx (x legLen, + = forward of the leg root), lift (x legLen), stance?]
// One stride: gathered suspension (all four feet tucked under the arched body, ph ~0.9) -> hind feet land
// and push (0.08-0.37) -> extended suspension (forelegs reaching, hind legs stretched back, ~0.4) ->
// forefeet land and pull the body over them (0.44-0.72) -> gathered again.
const GAL = [
  // front near (leading fore)
  [[0.0, -0.05, 0.42], [0.2, 0.5, 0.36], [0.36, 0.78, 0.2], [0.5, 0.62, 0, 1], [0.72, -0.5, 0, 1], [0.86, -0.32, 0.5], [1.0, -0.05, 0.42]],
  // front far (trailing fore, lands first)
  [[0.0, 0.02, 0.4], [0.2, 0.6, 0.3], [0.34, 0.74, 0.16], [0.44, 0.6, 0, 1], [0.66, -0.48, 0, 1], [0.82, -0.36, 0.48], [1.0, 0.02, 0.4]],
  // hind near (leading hind)
  [[0.0, 0.42, 0.32], [0.13, 0.42, 0, 1], [0.37, -0.62, 0, 1], [0.48, -0.8, 0.3], [0.7, -0.15, 0.4], [0.9, 0.45, 0.32], [1.0, 0.42, 0.32]],
  // hind far (trailing hind, lands first)
  [[0.0, 0.48, 0.28], [0.08, 0.46, 0, 1], [0.32, -0.6, 0, 1], [0.44, -0.84, 0.28], [0.66, -0.2, 0.42], [0.88, 0.5, 0.3], [1.0, 0.48, 0.28]],
];
function galKey(keys, p, out) {
  let i = 0;
  while (i < keys.length - 2 && p >= keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1];
  const u = clamp((p - a[0]) / (b[0] - a[0]), 0, 1);
  const stance = a[3] && b[3];
  const e = stance ? u : u * u * (3 - 2 * u); // planted feet slide linearly (constant ground speed)
  out[0] = lerp(a[1], b[1], e); out[1] = stance ? 0 : lerp(a[2], b[2], e); out[2] = stance ? 1 : 0;
  return out;
}
const _gk = [0, 0, 0];
const bump = (p, a, b) => (p <= a || p >= b ? 0 : Math.sin(Math.PI * (p - a) / (b - a)));

function gallop(r, P, t) {
  const ph = fract(t * P.walkHz * 1.5);
  const short = P.build === 'long' || P.build === 'stocky' ? 1 : 0;
  const L = P.legLen, BL = Math.min(P.bodyLen, 72); // long dogs flex like normal ones (no stretchy sausage)
  const reach = L * (1 + 0.5 * short) * (1 - 0.25 * P.sen); // short legs reach further (relative) so they stay visible
  const liftL = Math.max(L, 44) * (1 - 0.35 * P.sen);
  // spine: stretched at the extended phase (0.4), bunched + arched at the gathered phase (0.9)
  const s = Math.cos(TAU * (ph - 0.4));
  r[SX] += s * BL * 0.085; r[HX] -= s * BL * 0.075;
  r[BEND] = (0.5 - 0.5 * s) * BL * 0.16 - BL * 0.025;
  // airborne: big gathered suspension, small extended one. Planted feet stay on the floor (y = LIFT in rig space).
  const lift = bump(fract(ph + 0.28), 0.0, 0.36) * liftL * 0.3 + bump(ph, 0.37, 0.44) * liftL * 0.08;
  r[LIFT] = lift;
  // weight: hips sink as the hind feet load, the chest dips as the forefeet take the landing
  r[HY] += bump(ph, 0.08, 0.37) * L * 0.12 - bump(fract(ph + 0.2), 0.0, 0.4) * L * 0.08;
  r[SY] += bump(ph, 0.44, 0.72) * L * 0.16 - bump(ph, 0.2, 0.44) * L * 0.1;
  const idx = [FNX, FFX, BNX, BFX];
  for (let i = 0; i < 4; i++) {
    galKey(GAL[i], ph, _gk);
    const front = i < 2;
    const rx = front ? r[SX] + P.chestRx * 0.14 + (i === 0 ? 2 : -3) : r[HX] - P.hipRx * 0.12 + (i === 2 ? -2 : 3);
    r[idx[i]] = rx + _gk[0] * reach;
    r[idx[i] + 1] = -P.pawRy * 0.95 + (_gk[2] ? lift : -_gk[1] * liftL);
  }
  r[EARSWING] = 0.2; r[MOUTH] = 0.75 + 0.2 * Math.sin(TAU * (ph - 0.55)); r[TONGUE] = 1; r[TAMP] = 0.5; r[TANG] = 0.05 - s * 0.25;
  r[EARLAG] = 0.45 + 0.45 * Math.sin(TAU * (ph - 0.62));  // ears stream back, flip up on the landing
  r[EARB] = Math.sin(TAU * (ph - 0.5));                   // ears / jowls bounce on impacts
  r[TAILLAG] = Math.sin(TAU * (ph - 0.6)) * 0.4;
  return ph;
}

function gait(r, P, t, run) {
  if (run) return gallop(r, P, t);
  const hz = P.walkHz;
  const ph = t * hz;
  const duty = 0.62;
  const short = P.build === 'long' || P.build === 'stocky' ? 1 : 0; // short legs: longer reach, flatter swing so they stay visible
  const old = 1 - 0.5 * P.sen; // seniors: shorter, shuffling, stiffer steps
  const stride = (P.legLen * (0.62 + 0.22 * short) + 4) * old;
  const lift = (P.legLen * 0.26 + 2) * (1 - 0.6 * P.sen);
  const offs = [0.25, 0.75, 0.0, 0.5];
  const idx = [FNX, FFX, BNX, BFX];
  const clumsy = P.pp;
  for (let i = 0; i < 4; i++) {
    const p = fract(ph + offs[i]);
    let x, y;
    if (p < duty) { const s = p / duty; x = stride * (0.5 - s); y = 0; }
    else { const s = (p - duty) / (1 - duty); x = stride * (-0.5 + (1 - Math.cos(Math.PI * s)) / 2); y = -lift * Math.sin(Math.PI * s); }
    const front = i < 2;
    const rx = front ? r[SX] + P.chestRx * 0.14 + (i === 0 ? 2 : -4) : r[HX] - P.hipRx * 0.12 + (i === 2 ? -2 : 4);
    r[idx[i]] = rx + x; r[idx[i] + 1] = -P.pawRy * 0.95 + y;
  }
  // walk: the chest dips as each forefoot takes weight, the hips roll a beat later, the spine sways.
  // Amplitudes scale with leg length so the bob reads at any size.
  const bobA = Math.max(P.legLen, 36) * 0.09 * (1 + 0.6 * clumsy) * (1 + 0.3 * P.sen);
  const w1 = Math.sin(ph * TAU * 2), w2 = Math.sin(ph * TAU * 2 + 1.6);
  r[SY] += (w1 * 0.5 + 0.5) * bobA;
  r[HY] += (w2 * 0.5 + 0.5) * bobA * 0.85;
  r[SX] += Math.sin(ph * TAU) * 1.2;
  r[BEND] = Math.sin(ph * TAU * 2 + 2.4) * (3.2 + 1.2 * clumsy) + 0.8;
  r[EARSWING] = 0;
  r[EARLAG] = 0.16 + Math.sin(ph * TAU * 2 - 1.1) * (0.34 + 0.15 * clumsy);
  r[EARB] = Math.sin(ph * TAU * 2 - 0.4) * 0.5;
  r[TAILLAG] = Math.sin(ph * TAU * 2 - 1.3) * 0.32 + Math.sin(ph * TAU) * 0.18;
  r[ROT] = Math.sin(ph * TAU) * (0.035 * clumsy + 0.02 * P.sen); // puppy waddle / senior hip sway
  return ph;
}
P_.walk = (r, P, t) => {
  P_.stand(r, P, 0);
  const ph = gait(r, P, t, false);
  headUp(r, P, 0.08, -0.05);
  // head counters the stride: it rises as the chest drops, nodding slightly behind
  // the head nods with the stride: it dips a beat after the chest and lifts as the forefoot pushes off
  const hb = Math.max(P.legLen, 36) * 0.07 * (1 + 0.5 * P.pp);
  r[HDY] += Math.sin(ph * TAU * 2 - 0.9) * hb;
  r[HDX] += Math.sin(ph * TAU) * 1.2;
  r[HANG] = Math.sin(ph * TAU * 2 - 1.4) * 0.08 * (1 + P.pp);
};
P_.run = (r, P, t) => {
  P_.stand(r, P, 0);
  const ph = gait(r, P, t, true);
  headUp(r, P, 0.35, -0.3);
  // head stays fairly level (eyes on the target) while the body pitches: it lags the chest a little
  r[HDY] -= Math.sin(TAU * (ph - 0.58)) * P.legLen * 0.05;
  r[HANG] = 0.06 + Math.sin(TAU * (ph - 0.35)) * 0.1;
};

function sitBody(r, P, steep = 1) {
  const L = P.bodyLen * 0.8;
  r[HX] = -P.bodyLen * 0.22; r[HY] = -P.hipRy * 0.88;
  const wantY = -(P.legLen * 0.97 + P.chestRy * 0.42);
  let dy = clamp((r[HY] - wantY) * steep, 0, L * 0.97);
  r[SY] = r[HY] - dy; r[SX] = r[HX] + Math.sqrt(Math.max(0, L * L - dy * dy));
}
P_.sit = (r, P, t) => {
  base(r, P);
  sitBody(r, P);
  const br = Math.sin(t * 2.1);
  r[SY] += br * 0.5; r[BREATH] = br * 0.025;
  headUp(r, P, -0.05, 0.05);
  r[HDY] += br * 0.6;
  const py = -P.pawRy * 0.95;
  r[FNX] = r[SX] + P.chestRx * 0.3 + 3; r[FNY] = py;
  r[FFX] = r[SX] + P.chestRx * 0.3 - 5; r[FFY] = py;
  r[BNX] = r[HX] + P.hipRx * 0.95; r[BNY] = py;
  r[BFX] = r[HX] + P.hipRx * 0.7; r[BFY] = py;
  r[HAUNCH] = 1; r[TAILGROUND] = 1; r[TANG] = 0.9;
};
P_.beg = (r, P, t) => {
  base(r, P);
  sitBody(r, P, 1.6);
  const bob = Math.sin(t * 3.2);
  r[SY] += bob * 1.2 - 2;
  headUp(r, P, -0.1, 0.1);
  r[HDY] += bob * 1.4;
  const fr = frontRoot(r, P, _pt);
  r[FNX] = fr.x + P.legLen * 0.42; r[FNY] = fr.y + P.legLen * 0.12 + bob * 2;
  r[FFX] = fr.x + P.legLen * 0.36; r[FFY] = fr.y + P.legLen * 0.18 + bob * 2;
  r[BNX] = r[HX] + P.hipRx * 0.95; r[BNY] = -P.pawRy * 0.95;
  r[BFX] = r[HX] + P.hipRx * 0.7; r[BFY] = -P.pawRy * 0.95;
  r[HAUNCH] = 1; r[FRONTOVER] = 1; r[TAILGROUND] = 1; r[TANG] = 0.9; r[EAR] = 0.4;
};
P_.shake = (r, P, t) => {
  P_.sit(r, P, t);
  const fr = frontRoot(r, P, _pt);
  const w = Math.sin(t * 7) * 2.5;
  r[FNX] = fr.x + P.legLen * 0.62 + 3; r[FNY] = fr.y + P.legLen * 0.28 + w;
  r[FRONTOVER] = 1; r[HANG] = -0.12; r[EAR] = 0.4;
};
function lieBody(r, P) {
  r[SX] = P.bodyLen * 0.45; r[SY] = -P.chestRy * 0.92;
  r[HX] = -P.bodyLen * 0.48; r[HY] = -P.hipRy * 0.86;
}
P_.lie = (r, P, t) => {
  base(r, P);
  lieBody(r, P);
  const br = Math.sin(t * 1.9);
  r[SY] += br * 0.4; r[BREATH] = br * 0.03;
  headUp(r, P, 0.05, -0.25);
  const fr = frontRoot(r, P, _pt);
  const py = -P.pawRy * 0.95;
  r[FNX] = fr.x + P.legLen * 0.78 + 6; r[FNY] = py;
  r[FFX] = fr.x + P.legLen * 0.7; r[FFY] = py;
  r[BNX] = r[HX] + P.hipRx * 1.05; r[BNY] = py;
  r[BFX] = r[HX] + P.hipRx * 0.8; r[BFY] = py;
  r[HAUNCH] = 1; r[TAILGROUND] = 1; r[TANG] = 0.7;
};
P_.sleep = (r, P, t) => {
  P_.lie(r, P, t * 0.45);
  const br = Math.sin(t * 1.1);
  r[SY] += br * 0.8; r[BREATH] = br * 0.045;
  const fr = frontRoot(r, P, _pt);
  r[FNX] = fr.x + P.legLen * 0.62 + 4; r[FFX] = fr.x + P.legLen * 0.55;
  r[HDX] = r[FNX] + P.headR * 0.05; r[HDY] = -P.headR * 0.78 - P.pawRy * 0.6 + br * 0.4;
  r[HANG] = 0.12; r[EYES] = 1; r[ZZZ] = 1; r[TAMP] = 0.1; r[TANG] = 0.9; r[EAR] = -0.5;
};
P_.belly = (r, P, t) => {
  // flat on its back: belly to the sky, all four legs folded up in the air, head upside down on the floor
  base(r, P);
  r[FLIP] = -1; r[HFLIP] = -1;
  r[SX] = P.bodyLen * 0.42; r[SY] = -P.chestRy * 0.95;
  r[HX] = -P.bodyLen * 0.45; r[HY] = -P.hipRy * 0.92;
  const wig = Math.sin(t * 4.2);
  r[SY] += wig * 0.8; r[HY] -= wig * 0.5; r[BREATH] = Math.sin(t * 2.4) * 0.03;
  r[HDX] = r[SX] + P.chestRx * 0.62 + P.headR * 0.62; r[HDY] = -P.headR * 0.9;
  r[HANG] = 0.3 + wig * 0.06; r[YAW] = 0.6;
  const fr = frontRoot(r, P, _pt), hr = hindRoot(r, P, _pt2);
  const pd = Math.sin(t * 5.5), L = P.legLen;
  // forelegs: elbows up, wrists flopped toward the chest; hind legs: knees up, feet paddling
  r[FNX] = fr.x + L * 0.36 + pd * 3; r[FNY] = fr.y - L * 0.86;
  r[FFX] = fr.x + L * 0.12 - pd * 3; r[FFY] = fr.y - L * 0.8;
  r[BNX] = hr.x + L * 0.3 - pd * 4; r[BNY] = hr.y - L * 0.92;
  r[BFX] = hr.x + L * 0.04 + pd * 4; r[BFY] = hr.y - L * 0.86;
  r[TAILGROUND] = 1; r[TANG] = 0.5; r[MOUTH] = 0.7; r[TONGUE] = 0.8; r[EAR] = -0.2;
};
P_.playdead = (r, P, t) => {
  P_.belly(r, P, 0);
  const fr = frontRoot(r, P, _pt), hr = hindRoot(r, P, _pt2);
  const tw = Math.max(0, Math.sin(t * 1.3) - 0.9) * 10;
  // stiff "dead bug": all four legs straight up, splayed so each one reads
  const L = P.legLen;
  r[FNX] = fr.x - L * 0.1; r[FNY] = fr.y - L * 0.98;
  r[FFX] = fr.x + L * 0.38; r[FFY] = fr.y - L * 0.86;
  r[BNX] = hr.x + L * 0.12 + tw; r[BNY] = hr.y - L * 1.0;
  r[BFX] = hr.x - L * 0.36; r[BFY] = hr.y - L * 0.88;
  r[HFLIP] = 1; r[HANG] = 0.3; r[HDY] = -P.headR * 0.98; r[HDX] += P.headR * (0.2 + 0.35 * P.pp); r[EYES] = 1; r[MOUTH] = 0.5; r[TONGUE] = 0.75; r[TAMP] = 0; r[STIFF] = 1;
  r[PEEK] = fract(t / 4.2) > 0.78 ? 1 : 0; r[BREATH] = 0;
};
P_.jump = (r, P, t) => {
  P_.stand(r, P, 0);
  const u = fract(t * 0.85);
  const fr = frontRoot(r, P, _pt);
  let lift = 0, pitch = 0, crouch = 0, tuck = 0;
  if (u < 0.18) { crouch = Math.sin(u / 0.18 * Math.PI); }
  else if (u < 0.82) { const a = (u - 0.18) / 0.64; lift = Math.sin(a * Math.PI) * (P.legLen * 1.3 + 20); pitch = Math.cos(a * Math.PI) * 0.28; tuck = Math.sin(a * Math.PI); }
  else { crouch = Math.sin((u - 0.82) / 0.18 * Math.PI) * 0.8; }
  r[SY] += crouch * P.legLen * 0.25 - pitch * P.bodyLen * 0.5;
  r[HY] += crouch * P.legLen * 0.3 + pitch * P.bodyLen * 0.3;
  r[LIFT] = lift; r[SQY] = 1 - crouch * 0.06 + tuck * 0.04;
  headUp(r, P, 0.1, 0);
  if (tuck > 0) {
    const f2 = frontRoot(r, P, _pt);
    r[FNX] = lerp(r[FNX], f2.x + P.legLen * 0.5, tuck); r[FNY] = lerp(r[FNY], f2.y + P.legLen * 0.45, tuck);
    r[FFX] = lerp(r[FFX], f2.x + P.legLen * 0.38, tuck); r[FFY] = lerp(r[FFY], f2.y + P.legLen * 0.55, tuck);
    const h2 = hindRoot(r, P, _pt2);
    r[BNX] = lerp(r[BNX], h2.x - P.legLen * 0.6, tuck); r[BNY] = lerp(r[BNY], h2.y + P.legLen * 0.7, tuck);
    r[BFX] = lerp(r[BFX], h2.x - P.legLen * 0.48, tuck); r[BFY] = lerp(r[BFY], h2.y + P.legLen * 0.78, tuck);
  }
  r[MOUTH] = 0.9; r[TONGUE] = 0.6; r[EAR] = 0.3; r[EARSWING] = 0.8 * tuck; r[TANG] = -0.2;
  void fr;
};
// Head lowered toward the floor. At depth 1 the muzzle tip dips just inside a bowl (rim ~11 units high):
// the head height is solved from the snout geometry so long and flat muzzles both reach in without
// poking through the floor.
function headDown(r, P, depth = 1) {
  const nb = neckBase(r, P, _pt);
  const R = P.headR, h = 0.5 * depth;
  const tipDrop = Math.sin(h) * (R * 0.7 + P.snoutLen) + Math.cos(h) * R * 0.5;
  r[HDX] = nb.x + P.neckLen * 0.6 + R * 0.55;
  r[HDY] = lerp(nb.y - R * 0.3, -tipDrop - 5, depth);
  r[HANG] = h;
}
P_.eat = (r, P, t) => {
  P_.stand(r, P, t);
  r[SY] += 3; headDown(r, P);
  const c = Math.sin(t * 9);
  r[HDY] += Math.max(0, c) * 2; r[CHEW] = 1; r[MOUTH] = Math.max(0, c) * 0.6; r[TAMP] = 1.2;
};
P_.drink = (r, P, t) => {
  P_.stand(r, P, t);
  r[SY] += 3; headDown(r, P, 1.05);
  const c = Math.sin(t * 11);
  r[HDY] += c * 0.8; r[LAP] = 1; r[MOUTH] = 0.35; r[TONGUE] = 0.35 + 0.25 * Math.max(0, c);
};
P_.bow = (r, P, t) => {
  base(r, P);
  const b = Math.sin(t * 5.5);
  r[SX] = P.bodyLen * 0.4; r[SY] = -P.chestRy * 0.75 - P.legLen * 0.12 + b * 1.2;
  r[HX] = -P.bodyLen * 0.48; r[HY] = hipY(P) - 2 - Math.abs(b) * 2;
  const fr = frontRoot(r, P, _pt);
  const py = -P.pawRy * 0.95;
  r[FNX] = fr.x + P.legLen * 0.75 + 6; r[FNY] = py;
  r[FFX] = fr.x + P.legLen * 0.65; r[FFY] = py;
  r[BNX] = r[HX] - P.hipRx * 0.05 - 4; r[BNY] = py;
  r[BFX] = r[HX] - P.hipRx * 0.05 + 4; r[BFY] = py;
  const nb = neckBase(r, P, _pt);
  r[HDX] = nb.x + P.neckLen * 0.5 + P.headR * 0.4; r[HDY] = nb.y - P.neckLen * 0.4 - P.headR * 0.25;
  r[TANG] = -0.55; r[TAMP] = 1.5; r[EAR] = 0.7; r[MOUTH] = 0.8; r[TONGUE] = 0.7;
};
P_.dig = (r, P, t) => {
  P_.stand(r, P, 0);
  r[SY] += P.legLen * 0.25; r[HY] -= 2;
  headDown(r, P, 0.65);
  r[HANG] = 0.4;
  const f = t * 13;
  const fr = frontRoot(r, P, _pt);
  const a = Math.sin(f), b = Math.sin(f + Math.PI);
  r[FNX] = fr.x + P.legLen * 0.25 + a * P.legLen * 0.32; r[FNY] = -P.pawRy * 0.95 - Math.max(0, Math.cos(f)) * P.legLen * 0.25;
  r[FFX] = fr.x + P.legLen * 0.18 + b * P.legLen * 0.32; r[FFY] = -P.pawRy * 0.95 - Math.max(0, Math.cos(f + Math.PI)) * P.legLen * 0.25;
  r[DIG] = 1; r[TANG] = -0.3; r[TAMP] = 1.3; r[EAR] = 0.5;
};
P_.roll = (r, P, t) => {
  // A full roll along the spine: lying -> over onto the side (legs tucked, swinging toward the camera) -> flat on
  // the back (legs up) -> on over to the far side (back to the camera, legs hidden) -> up into the lie again.
  const u = fract(t / 3.0);
  let e = clamp((u - 0.1) / 0.78, 0, 1);
  e = e * e * (3 - 2 * e);
  const phi = e * TAU, c = Math.cos(phi), sn = Math.sin(phi);
  const w = (1 - c) / 2; // 0 lying, 1 on the back
  P_.lie(r, P, t);
  P_.belly(_tmpB, P, t * 1.6);
  for (let i = 0; i < RIG_N; i++) r[i] = lerp(r[i], _tmpB[i], w);
  const toCam = sn > 0, away = sn < 0;
  r[FLIP] = c > 0 ? Math.max(0.55, c) : Math.min(-0.55, c); // the body stays round: it swaps sides edge-on
  r[HFLIP] = c < -0.05 ? -1 : 1;
  r[HAUNCH] = c > 0.3 && toCam ? 1 : (c > 0.3 && away ? 1 : 0);
  // tuck the paws in to the body while rolling over (less when on the back: legs up)
  const fr = frontRoot(r, P, _pt), hr = hindRoot(r, P, _pt2);
  const k = Math.min(1, Math.abs(sn) * 1.3), tk = P.legLen * 0.3, sg = r[FLIP] > 0 ? 1 : -1;
  r[FNX] = lerp(r[FNX], fr.x + tk, k); r[FNY] = lerp(r[FNY], fr.y + tk * 0.5 * sg, k);
  r[FFX] = lerp(r[FFX], fr.x + tk * 0.7, k); r[FFY] = lerp(r[FFY], fr.y + tk * 0.6 * sg, k);
  r[BNX] = lerp(r[BNX], hr.x + tk, k); r[BNY] = lerp(r[BNY], hr.y + tk * 0.4 * sg, k);
  r[BFX] = lerp(r[BFX], hr.x + tk * 0.7, k); r[BFY] = lerp(r[BFY], hr.y + tk * 0.5 * sg, k);
  r[FRONTOVER] = toCam && Math.abs(sn) > 0.2 ? 1 : r[FRONTOVER];
  r[BACKV] = away && Math.abs(sn) > 0.25 ? 1 : 0;
  // the face turns toward the camera on the way over and away on the way back
  r[YAW] = toCam ? lerp(r[YAW], 0.15, Math.abs(sn)) : lerp(r[YAW], 1.35, Math.abs(sn));
  r[ROT] = -sn * 0.16; r[ROTY] = -P.chestRy;
  r[LIFT] = Math.abs(sn) * P.chestRy * 0.1; r[SQY] = 1 - Math.abs(sn) * 0.06;
  r[TAMP] = 1.4; r[TAILGROUND] = 1;
  // keep every paw and the body above the floor: drawn y = SQY * (y rotated by ROT about the body centre) - LIFT
  const pcx = (r[SX] + r[HX]) / 2, pcy = r[ROTY], cr = Math.cos(r[ROT]), sr = Math.sin(r[ROT]);
  let low = -1e9;
  for (const [x, y, rad] of [[r[SX], r[SY], P.chestRy * 0.9], [r[HX], r[HY], P.hipRy * 0.9], [r[HDX], r[HDY], P.headR * 0.9]]) low = Math.max(low, pcy + (x - pcx) * sr + (y - pcy) * cr + rad);
  if (low * r[SQY] > r[LIFT]) r[LIFT] = low * r[SQY];
  const gy = (r[LIFT] - P.pawRy * 1.1) / r[SQY];
  for (const i of PAWS) {
    const yr = pcy + (r[i] - pcx) * sr + (r[i + 1] - pcy) * cr;
    if (yr > gy) r[i + 1] -= (yr - gy) / cr;
  }
  r[EAR] = -0.3 * Math.abs(sn); r[EARSWING] = Math.abs(sn); r[EARLAG] = sn * 0.6;
};
P_.spin = (r, P, t) => { P_.walk(r, P, t * 1.4); r[MOUTH] = 0.8; r[TONGUE] = 0.8; r[TAMP] = 1.5; };
const _tmpB = new Float32Array(RIG_N);
const PAWS = [FNX, FFX, BNX, BFX];

// Mood drives the whole body, not just the face. Applied on top of a pose rig (side view).
// Returns extra state for the renderer through MOOD (ear asymmetry, ear pin, wag speed factor).
export const MOOD = { earAsym: 0, earPin: 0, wagHz: 1, tuck: 0 };
const _bow = new Float32Array(64);
const IDLE = { stand: 1, sit: 1, beg: 1, lie: 1 };
export function moodTimeScale(exp, pose) {
  if (!IDLE[pose] && pose !== 'walk') return 1;
  return exp === 'sad' ? 0.62 : exp === 'sleepy' ? 0.5 : exp === 'excited' ? 1.3 : exp === 'blissful' ? 0.75 : 1;
}
export function moodLayer(r, P, t, exp, pose) {
  MOOD.earAsym = 0; MOOD.earPin = 0; MOOD.wagHz = 1; MOOD.tuck = 0;
  const stand = pose === 'stand', sit = pose === 'sit' || pose === 'beg', walk = pose === 'walk', run = pose === 'run';
  const lie = pose === 'lie';
  const upright = stand || sit || walk || run;
  const L = Math.max(P.legLen, 36), R = P.headR;
  if (exp === 'sad') {
    // head hangs low, ears pinned flat back, tail clamped between the legs, hips dropped, weight back
    if (upright) {
      r[HDY] += R * (sit ? 0.42 : 0.55); r[HDX] -= R * (sit ? 0.12 : 0.05); r[HANG] += 0.32;
      if (!sit) { r[HY] += L * 0.19; r[SY] += L * 0.06; r[BEND] -= 3.5; r[SX] -= 2; r[HX] += 2; }
      else r[SY] += L * 0.05;
      r[TANG] += sit ? 0.2 : 1.05;
    } else if (lie) { r[HDY] = Math.max(r[HDY], -R * 0.95 - P.pawRy * 0.4); r[HDX] += R * 0.15; r[HANG] += 0.2; r[TANG] += 0.3; }
    MOOD.earPin = 1; MOOD.tuck = sit || lie ? 0 : 1;
  } else if (exp === 'excited') {
    MOOD.wagHz = 1.45;
    r[TANG] -= stand || walk ? 0.95 : 0.55; // tail flagged high over the back
    if (stand || sit) {
      // bouncy weight shifts: front end bounces, rump wiggles side to side with the wag
      const b1 = Math.abs(Math.sin(t * 6.5)), b2 = Math.abs(Math.sin(t * 6.5 + 1.2));
      r[SY] -= b1 * L * (sit ? 0.05 : 0.09); r[HDY] -= b1 * L * 0.1;
      if (stand) {
        r[HY] -= b2 * L * 0.05;
        const wig = Math.sin(t * 13);
        r[HX] += wig * P.hipRx * 0.07; r[HY] += Math.abs(wig) * 1.5; r[TAILLAG] += wig * 0.35;
        // forepaws dance: alternate little taps
        r[FNY] -= Math.max(0, Math.sin(t * 6.5)) * L * 0.16; r[FFY] -= Math.max(0, -Math.sin(t * 6.5)) * L * 0.12;
        // every few seconds: a quick play-bow and a hop out of it
        const c = fract(t / 3.4 + 0.55);
        if (c < 0.34) {
          const w = Math.sin(c / 0.34 * Math.PI);
          P_.bow(_bow, P, t);
          for (let i = 0; i < RIG_N; i++) if (i !== EYES && i !== MOUTH && i !== TONGUE && i !== EAR) r[i] = lerp(r[i], _bow[i], w * w * (3 - 2 * w));
          const h = c > 0.24 ? Math.sin((c - 0.24) / 0.1 * Math.PI) : 0;
          r[LIFT] += h * L * 0.35; r[FNY] -= h * L * 0.25; r[FFY] -= h * L * 0.2;
        }
      } else {
        r[FNY] -= Math.max(0, Math.sin(t * 6.5)) * L * 0.12; // sit: forepaws paddle
      }
      r[HANG] -= 0.08;
    }
    if (walk) { r[SY] -= Math.abs(Math.sin(t * 7)) * L * 0.06; r[HDY] -= L * 0.06; }
  } else if (exp === 'happy') {
    // relaxed, open, loose: a gentle sway and a soft bounce
    if (stand || sit) { const sw = Math.sin(t * 2.4); r[HDX] += sw * 1.5; r[HANG] += sw * 0.04; r[HX] += Math.sin(t * 9) * P.hipRx * 0.03; }
    if (stand) r[TANG] -= 0.1;
  } else if (exp === 'sleepy') {
    if (stand || walk) { r[SY] += L * 0.09; r[HY] += L * 0.07; r[BEND] -= 3; }
    if (sit) { r[SY] += L * 0.07; r[SX] -= 2; }
    if (upright) { r[HDY] += R * 0.32; r[HDX] -= R * 0.05; r[HANG] += 0.18; r[TANG] += 0.45; }
    MOOD.earPin = 0.4; MOOD.wagHz = 0.5;
  } else if (exp === 'curious') {
    // leaning in: weight forward over the front feet, neck stretched toward the interesting thing
    if (stand) { r[SX] += 5; r[SY] += L * 0.04; r[HX] += 3; r[HY] -= L * 0.03; }
    if (stand || sit) { r[HDX] += R * 0.32; r[HDY] -= R * 0.04; }
    r[TANG] -= 0.15;
    MOOD.earAsym = 0.9; MOOD.wagHz = 0.6;
  } else if (exp === 'blissful') {
    if (stand || sit) { r[SY] += L * 0.03; r[HDY] += R * 0.06; r[HANG] -= 0.12; }
    MOOD.wagHz = 0.7;
  }
}

export function poseRig(pose, r, P, t) {
  (P_[pose] || P_.stand)(r, P, t);
  return r;
}
