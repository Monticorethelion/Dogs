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
  BEND = n++, EARLAG = n++, TAILLAG = n++; // spine arch (local units, + = arched up), gait-driven ear / tail follow-through (rad)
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
  r[HDX] = nb.x + P.neckLen * (0.42 + fwd) + P.headR * 0.12;
  r[HDY] = nb.y - P.neckLen * (0.8 + up) - P.headR * 0.42;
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

function gait(r, P, t, run) {
  const hz = run ? P.walkHz * 1.55 : P.walkHz;
  const ph = t * hz;
  const duty = run ? 0.38 : 0.62;
  const short = P.build === 'long' || P.build === 'stocky' ? 1 : 0; // short legs: longer reach, flatter swing so they stay visible
  const stride = P.legLen * (run ? 1.05 + 0.55 * short : 0.6 + 0.2 * short) + (run ? 8 : 4);
  const lift = P.legLen * (run ? 0.42 - 0.12 * short : 0.24) + 2;
  const offs = run ? [0.0, 0.1, 0.52, 0.62] : [0.25, 0.75, 0.0, 0.5];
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
  const c2 = Math.sin(ph * TAU * 2);
  if (run) {
    // rotary gallop: the spine gathers (arches) as the hind legs swing under, then stretches out flat
    const c = Math.sin(ph * TAU), co = Math.cos(ph * TAU);
    const long = P.build === 'long' ? 1 : 0;
    r[SX] += co * P.bodyLen * 0.06;
    r[HX] -= co * P.bodyLen * 0.05;
    r[SY] += -c * P.legLen * 0.12; r[HY] += c * P.legLen * (0.12 + 0.12 * long);
    r[HY] -= Math.max(0, Math.sin(ph * TAU + 2.2)) * P.hipRy * 0.14 * (1 + long); // rump bounce
    r[BEND] = -co * P.bodyLen * 0.075 + P.bodyLen * 0.01;
    r[LIFT] = Math.abs(Math.sin(ph * TAU)) * P.legLen * (0.16 + 0.2 * short);
    r[EARSWING] = 0.25; r[MOUTH] = 0.8; r[TONGUE] = 1; r[TAMP] = 0.6; r[TANG] = -0.1;
    r[EARLAG] = 0.55 + Math.sin(ph * TAU - 1.9) * 0.4;   // ears stream back and flap a beat behind the body
    r[TAILLAG] = Math.sin(ph * TAU - 1.7) * 0.35;
  } else {
    // walk: the chest dips as each forefoot takes weight, the hips roll a beat later, the spine sways
    const w1 = Math.sin(ph * TAU * 2), w2 = Math.sin(ph * TAU * 2 + 1.6);
    r[SY] += (w1 * 0.5 + 0.5) * 2.4 * (1 + clumsy);
    r[HY] += (w2 * 0.5 + 0.5) * 2.0 * (1 + clumsy);
    r[SX] += Math.sin(ph * TAU) * 1.2;
    r[BEND] = Math.sin(ph * TAU * 2 + 2.4) * (3.2 + 1.2 * clumsy) + 0.8;
    r[EARSWING] = 0;
    r[EARLAG] = 0.16 + Math.sin(ph * TAU * 2 - 1.1) * (0.3 + 0.15 * clumsy);
    r[TAILLAG] = Math.sin(ph * TAU * 2 - 1.3) * 0.2;
    r[ROT] = Math.sin(ph * TAU) * 0.035 * clumsy; // puppy waddle
  }
  return ph;
}
P_.walk = (r, P, t) => {
  P_.stand(r, P, 0);
  const ph = gait(r, P, t, false);
  headUp(r, P, 0.08, -0.05);
  // head counters the stride: it rises as the chest drops, nodding slightly behind
  r[HDY] += -Math.sin(ph * TAU * 2 + 0.3) * (2.2 + 2.4 * P.pp);
  r[HDX] += Math.sin(ph * TAU) * 1.2;
  r[HANG] = Math.sin(ph * TAU * 2 - 0.6) * 0.05 * (1 + P.pp);
};
P_.run = (r, P, t) => {
  P_.stand(r, P, 0);
  const ph = gait(r, P, t, true);
  headUp(r, P, 0.3, -0.25);
  r[HDY] += Math.sin(ph * TAU + 1) * 2.5 - Math.sin(ph * TAU) * P.legLen * 0.06;
  r[HANG] = Math.sin(ph * TAU - 0.5) * 0.09;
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
  base(r, P);
  r[FLIP] = -1; r[HFLIP] = 1;
  r[SX] = P.bodyLen * 0.42; r[SY] = -P.chestRy * 0.92;
  r[HX] = -P.bodyLen * 0.45; r[HY] = -P.hipRy * 0.9;
  const wig = Math.sin(t * 4.2);
  r[SY] += wig * 0.6; r[BREATH] = Math.sin(t * 2.4) * 0.03;
  r[HDX] = r[SX] + P.chestRx * 0.55 + P.headR * 0.7; r[HDY] = -P.headR * 0.95;
  r[HANG] = -0.55 + wig * 0.06; r[YAW] = 0.45; r[HDY] = -P.headR * 0.85;
  const fr = frontRoot(r, P, _pt), hr = hindRoot(r, P, _pt2);
  const pd = Math.sin(t * 5.5);
  r[FNX] = fr.x + P.legLen * 0.32 + pd * 3; r[FNY] = fr.y - P.legLen * 0.5;
  r[FFX] = fr.x + P.legLen * 0.18 - pd * 3; r[FFY] = fr.y - P.legLen * 0.45;
  r[BNX] = hr.x + P.legLen * 0.2 - pd * 3; r[BNY] = hr.y - P.legLen * 0.62;
  r[BFX] = hr.x + P.legLen * 0.05 + pd * 3; r[BFY] = hr.y - P.legLen * 0.58;
  r[TAILGROUND] = 1; r[TANG] = 0.5; r[MOUTH] = 0.7; r[TONGUE] = 0.8;
};
P_.playdead = (r, P, t) => {
  P_.belly(r, P, 0);
  const fr = frontRoot(r, P, _pt), hr = hindRoot(r, P, _pt2);
  const tw = Math.max(0, Math.sin(t * 1.3) - 0.9) * 10;
  r[FNX] = fr.x + 4; r[FNY] = fr.y - P.legLen * 0.98;
  r[FFX] = fr.x - 3; r[FFY] = fr.y - P.legLen * 0.95;
  r[BNX] = hr.x - 4 + tw; r[BNY] = hr.y - P.legLen * 1.0;
  r[BFX] = hr.x + 3; r[BFY] = hr.y - P.legLen * 0.97;
  r[HFLIP] = 1; r[HANG] = 0.35; r[HDY] = -P.headR * 0.85; r[HDX] += P.headR * 0.1; r[EYES] = 1; r[MOUTH] = 0.5; r[TONGUE] = 1; r[TAMP] = 0; r[STIFF] = 1;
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
  // lie -> roll onto the back (legs tucked) -> wiggle belly-up -> roll back. The body flip swaps sides
  // mid-roll while the body stays round, so it reads as rolling over rather than squashing.
  const u = fract(t / 2.6);
  let w;
  if (u < 0.18) w = 0; else if (u < 0.36) w = (u - 0.18) / 0.18; else if (u < 0.72) w = 1; else if (u < 0.9) w = 1 - (u - 0.72) / 0.18; else w = 0;
  w = w * w * (3 - 2 * w);
  P_.lie(r, P, t);
  P_.belly(_tmpB, P, t * 1.6);
  for (let i = 0; i < RIG_N; i++) r[i] = lerp(r[i], _tmpB[i], w);
  const m = Math.sin(w * Math.PI); // 1 mid-roll
  const sgn = w < 0.5 ? 1 : -1;
  r[FLIP] = sgn; r[HFLIP] = 1;
  r[HAUNCH] = w < 0.5 ? 1 - m : 0;
  // tuck the paws in toward the body mid-roll
  const fr = frontRoot(r, P, _pt), hr = hindRoot(r, P, _pt2);
  const k = Math.min(1, m * 1.4), tk = P.legLen * 0.32;
  r[FNX] = lerp(r[FNX], fr.x + tk, k); r[FNY] = lerp(r[FNY], fr.y + tk * 0.5 * sgn, k);
  r[FFX] = lerp(r[FFX], fr.x + tk * 0.7, k); r[FFY] = lerp(r[FFY], fr.y + tk * 0.6 * sgn, k);
  r[BNX] = lerp(r[BNX], hr.x + tk, k); r[BNY] = lerp(r[BNY], hr.y + tk * 0.4 * sgn, k);
  r[BFX] = lerp(r[BFX], hr.x + tk * 0.7, k); r[BFY] = lerp(r[BFY], hr.y + tk * 0.5 * sgn, k);
  r[ROT] = m * -0.12; r[ROTY] = -P.chestRy;
  r[LIFT] = m * 5; r[SQY] = 1 - m * 0.08;
  // keep every paw above the floor: drawn y = SQY * (y rotated by ROT about the body centre) - LIFT
  const gy = (r[LIFT] - P.pawRy * 1.1) / r[SQY];
  const pcx = (r[SX] + r[HX]) / 2, pcy = r[ROTY], cr = Math.cos(r[ROT]), sr = Math.sin(r[ROT]);
  for (const i of PAWS) {
    const yr = pcy + (r[i] - pcx) * sr + (r[i + 1] - pcy) * cr;
    if (yr > gy) r[i + 1] -= (yr - gy) / cr;
  }
  r[EAR] = -0.3 * m; r[EARSWING] = m;
};
P_.spin = (r, P, t) => { P_.walk(r, P, t * 1.4); r[MOUTH] = 0.8; r[TONGUE] = 0.8; r[TAMP] = 1.5; };
const _tmpB = new Float32Array(RIG_N);
const PAWS = [FNX, FFX, BNX, BFX];

export function poseRig(pose, r, P, t) {
  (P_[pose] || P_.stand)(r, P, t);
  return r;
}
