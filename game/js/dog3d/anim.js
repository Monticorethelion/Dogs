// Procedural animation: pose channels, action poses, speed-driven gaits with planted feet, smooth snapshot
// blending between actions, and personality-driven idle behaviour. Output is a Pose consumed by rig.js.
// Space: dog space (root bone space): metres, Y up, dog faces +Z, left = +X. Leg targets = wrist / ankle points.

export const ONE_SHOTS = { roll: 1.7, spin: 1.5, jump: 1.15, shakeoff: 1.6, scratch: 2.4 };
export const DURATION = { eat: 3, drink: 3, shake: 2.2, dig: 2.6, sniff: 2.6, paw: 2.2, bow: 2, beg: 2.6, stand: 0.6, sit: 0.8, lie: 1,
  sleep: 1, belly: 1.2, playdead: 1.4 };
// Getting onto its back is never a flip, whoever asks for 'belly': it lies down, rolls over slowly, then settles.
// lie: s lying first; rate: speed of the 'roll' pose; from, at: that pose's time (s) when it starts to tip over, and when
// the dog is as far over as in 'belly' (so the roll takes 2 s)
const OVER = { lie: 0.9, rate: 0.32, from: 0.1, at: 0.74 };
const MOVERS = { stand: 1, sniff: 1 };
const SPIN_PIV = 0.5, SPIN_EX = 0.8; // spin pivot: how far it moves back / sideways with the curl (measured, see spin)

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const fract = (x) => x - Math.floor(x);
const wrapA = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const bump = (t, a, b) => sm((t - a) / ((b - a) * 0.3)) * sm((b - t) / ((b - a) * 0.3)); // 0..1 plateau between a..b

export const CH = ['px', 'py', 'pz', 'pitch', 'yaw', 'roll', 'arch', 'bend', 'twist', 'breath', 'neckP', 'neckY', 'headP', 'headY', 'headR', 'headPush', 'neckX', 'neckS',
  'jaw', 'tongue', 'droop', 'lap', 'sniff', 'scapL', 'scapR', 'eyeY', 'eyeP', 'lidUL', 'lidUR', 'lidDL', 'lidDR', 'browL', 'browR', 'browIn',
  'earUp', 'earL', 'earR', 'earFold', 'tailUp', 'tailCurl', 'tailSide', 'wag', 'wagHz', 'quiet', 'breathK', 'lipUp', 'lipW'];
const ANGLES = { yaw: 1, roll: 1 };
const LCH = ['x', 'y', 'z', 'flat', 'pt', 'hk', 'elb', 'str', 'kx', 'ky']; // (elb: elbows drop to the floor instead of pointing back; str: the wrist stays in line with the forearm)

export function newPose() {
  const P = {}; for (const k of CH) P[k] = 0;
  P.legs = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, flat: 1, pt: 0, hk: 0, elb: 0, str: 0, kx: 0, ky: 0 }));
  return P;
}
export function copyPose(a, b) { for (const k of CH) b[k] = a[k]; for (let i = 0; i < 4; i++) for (const k of LCH) b.legs[i][k] = a.legs[i][k]; return b; }
// out = (b - a) / dt, and a += v * dt: a pose's speed, and a pose carried on at that speed
export function poseSpeed(a, b, dt, out) {
  for (const k of CH) out[k] = (ANGLES[k] ? wrapA(b[k] - a[k]) : b[k] - a[k]) / dt;
  for (let i = 0; i < 4; i++) for (const k of LCH) out.legs[i][k] = (b.legs[i][k] - a.legs[i][k]) / dt;
  return out;
}
export function driftPose(a, v, dt) { for (const k of CH) a[k] += v[k] * dt; for (let i = 0; i < 4; i++) for (const k of LCH) a.legs[i][k] += v.legs[i][k] * dt; }
export function blendPose(a, b, t, out) {
  for (const k of CH) out[k] = ANGLES[k] ? a[k] + wrapA(b[k] - a[k]) * t : a[k] + (b[k] - a[k]) * t;
  for (let i = 0; i < 4; i++) { const A = a.legs[i], B = b.legs[i], O = out.legs[i]; for (const k of LCH) O[k] = A[k] + (B[k] - A[k]) * t; }
  return out;
}

// --------- context helpers ---------
// c: { L, D, rest, t (action time), T (global), sp, turn, st (persistent state), h (withers), lg (leg length) }
function restLeg(c, i) { const R = i < 2 ? c.L.front[i].W : c.L.hind[i - 2].A; return R; }
function neutral(c, P) {
  for (const k of CH) P[k] = 0;
  const lk = c.D.look;
  P.tailUp = lk.tailUp ?? 0.3; P.tailCurl = lk.tailCurl ?? 0.3; P.tailSide = lk.tailSide ?? 0;
  P.earFold = c.foldBase;
  P.breath = 0.5 + 0.5 * Math.sin(c.T * TAU * 0.33);
  P.wag = 0.3; P.wagHz = 2.2; P.breathK = 1;
  for (let i = 0; i < 4; i++) { const r = restLeg(c, i), l = P.legs[i]; l.x = r[0]; l.y = r[1]; l.z = r[2]; l.flat = 1; l.pt = 0; l.hk = 0; l.elb = 0; l.str = 0; l.kx = 0; l.ky = 0; }
}
// rotate a rest-space point by the pose's pelvis transform (approximation that ignores spine bends)
function bodyPt(c, P, p, out = [0, 0, 0]) {
  const pr = c.rest.pelvis;
  let x = p[0] - pr[0], y = p[1] - pr[1], z = p[2] - pr[2];
  // R = Ry(yaw) Rx(-pitch) Rz(roll), applied right to left
  const cr = Math.cos(P.roll), sr = Math.sin(P.roll);
  let x1 = x * cr - y * sr, y1 = x * sr + y * cr, z1 = z;
  const cp = Math.cos(-P.pitch), sp = Math.sin(-P.pitch);
  let y2 = y1 * cp - z1 * sp, z2 = y1 * sp + z1 * cp, x2 = x1;
  const cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
  out[0] = x2 * cy + z2 * sy + pr[0] + P.px; out[1] = y2 + pr[1] + P.py; out[2] = -x2 * sy + z2 * cy + pr[2] + P.pz;
  return out;
}
// occasional paw twitches / kicks (0..1) for leg i: mostly still, now and then a quick flick
function kick(T, i) {
  const a = Math.sin(T * 0.83 + i * 2.1) * Math.sin(T * 0.37 + i * 1.3 + 0.5);
  const e = Math.max(0, a - 0.55) / 0.45;
  return e * (0.6 + 0.4 * Math.sin(T * 13 + i)) + 0.12 * Math.sin(T * 1.7 + i * 1.9);
}
// upside down, a sculpted dog lays its neck out along the floor; a puppy's big skull needs it tucked further, or it would prop the body up
function backNeck(c) { const L = c.L; return -Math.min(Math.atan2(L.N1[1] - L.N0[1], L.N1[2] - L.N0[2]) * 1.32, 1.36) - 0.62 * c.D.pp; }
// where a front paw goes, measured from its own shoulder in leg lengths (out to its side, up toward the back, forward), as an offset for setLegBody
function fromShoulder(c, i, x, y, z) {
  const F = c.L.front[i], n = Math.hypot(...F.S.map((v, k) => v - F.E[k])) + Math.hypot(...F.E.map((v, k) => v - F.W[k]));
  return [F.S[0] - F.W[0] + (i ? -x : x) * n, F.S[1] - F.W[1] + y * n, F.S[2] - F.W[2] + z * n];
}
function setLegBody(c, P, i, off, o = {}) {
  const r = restLeg(c, i), l = P.legs[i];
  const p = bodyPt(c, P, [r[0] + off[0], r[1] + off[1], r[2] + off[2]]);
  l.x = p[0]; l.y = p[1]; l.z = p[2];
  l.flat = o.flat ?? 0; l.pt = o.pt ?? 0; l.hk = o.hk ?? l.hk;
}
// a leg carried in the air (a dog on its back), given by the way each of its bones points, seen from the body:
// [outward, toward the back, toward the head]. Upper bone, lower bone, and for a hind leg the foot below the hock.
// pt folds the paw over, str keeps that fold at the wrist; w blends it in from the leg's pose so far.
function setLimb(c, P, i, up, low, foot, pt, str = 0, w = 1) {
  const sd = i % 2 ? -1 : 1, F = i < 2 ? c.L.front[i] : c.L.hind[i - 2], l = P.legs[i], J = i < 2 ? [F.S, F.E, F.W] : [F.H, F.K, F.Hk, F.A];
  const n = v => { const q = Math.hypot(...v); return v.map(x => x / q); }, len = k => Math.hypot(...J[k].map((v, e) => v - J[k + 1][e]));
  const at = [...J[0]], ds = [n(up), n(low), foot && n(foot)], go = (d, q) => { at[0] += sd * d[0] * q; at[1] += d[1] * q; at[2] += d[2] * q; };
  go(ds[0], len(0)); const K = [...at]; go(ds[1], len(1));
  // (the middle joint lies off the line from the first to the last: that side is where it must bend to)
  const v = at.map((x, e) => x - J[0][e]), k = K.map((x, e) => x - J[0][e]), t = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) / (v[0] ** 2 + v[1] ** 2 + v[2] ** 2), b = k.map((x, e) => x - v[e] * t);
  const bz = Math.max(0.15 * Math.hypot(...b), (i < 2 ? -1 : 1) * b[2]), to = { flat: 0, pt, str, elb: 0, kx: clamp(sd * b[0] / bz, -4, 4), ky: clamp(b[1] / bz + 0.25, -4, 4) };
  if (foot) { go(ds[2], len(2)); const r = J[2].map((x, e) => x - J[3][e]); to.hk = Math.atan2(r[2], r[1]) - Math.atan2(-ds[2][2], -ds[2][1]); }
  [to.x, to.y, to.z] = bodyPt(c, P, at);
  for (const k in to) l[k] = lerp(l[k], to[k], w);
}
// pitch (nose up) that brings rest point q to height yq after the pelvis drops to height yp
function pitchFor(c, q, yp, yq) {
  const pr = c.rest.pelvis;
  const vy = q[1] - pr[1], vz = q[2] - pr[2];
  const r = Math.hypot(vy, vz), a0 = Math.atan2(vy, vz);
  return Math.asin(clamp((yq - yp) / r, -1, 1)) - a0;
}
function zAfter(c, q, pitch, pz = 0) {
  const pr = c.rest.pelvis;
  const vy = q[1] - pr[1], vz = q[2] - pr[2];
  return pr[2] + pz + vy * Math.sin(-pitch) * -1 * 0 + (vz * Math.cos(pitch) - vy * Math.sin(pitch));
}

// --------- gait ---------
// leg order FL FR HL HR
const OFF = { walk: [0.25, 0.75, 0, 0.5], trot: [0.5, 0, 0, 0.5], gallop: [0.55, 0.65, 0.05, 0.15] };
const sp0 = (c) => c.sp || 0;
function mixPhase(a, b, t) { let d = b - a; d -= Math.round(d); return a + d * t; }
export function gait(c, P, dt, w = 1) {
  const st = c.st, L = c.L;
  const lg = c.lg, v = Math.abs(c.sp) * w, dirS = c.sp < 0 ? -1 : 1;
  const vn = v / Math.sqrt(9.8 * lg);
  const gt = sm((vn - 0.42) / 0.3), gg = sm((vn - 1.15) / 0.35); // walk->trot, trot->gallop
  const duty = lerp(lerp(0.64, 0.44, gt), 0.32, gg);
  let sw = lg * clamp(0.5 + 0.28 * vn, 0.45, 0.78) * (1 - 0.15 * c.D.pp) * (1 - 0.25 * c.D.sen); // seniors: short, stiff steps
  const fmin = 0.75 * Math.sqrt(0.32 / lg) * c.D.walkHz;
  const vt = Math.min(Math.abs(c.turn || 0) * w, 5) * lg * 0.22; // turning on the spot: small steps, so the feet do not swivel on the floor
  let f = v > 1e-4 ? v * duty / sw : 0;
  if (f < fmin) { f = fmin; sw = v * duty / f; }
  st.gph = fract((st.gph || 0) + f * dt);
  const gw = sm(Math.max(v, vt) / (lg * 0.35)); // 0 = standing still
  st.gw = gw;
  const ph = st.gph;
  const lift = lg * (0.17 + 0.08 * gt + 0.12 * gg) * gw * (1 + 0.25 * c.D.pp) * (1 - 0.4 * c.D.sen) * (L.sculpt ? clamp((L.yc - L.cRy) / (0.42 * c.h), 0.45, 1) : 1); // seniors shuffle; under a deep, low chest there is little room to lift a paw
  for (let i = 0; i < 4; i++) {
    const o = mixPhase(mixPhase(OFF.walk[i], OFF.trot[i], gt), OFF.gallop[i], gg);
    const phi = fract(ph + o);
    let dz, dy = 0, pt = 0, flat = 1;
    if (phi < duty) { const s = phi / duty; dz = sw * (0.5 - s); }
    else {
      const s = (phi - duty) / (1 - duty), e = s * s * (3 - 2 * s);
      dz = sw * (-0.5 + e);
      const sn = Math.sin(Math.PI * s);
      dy = lift * sn * (i < 2 ? 1 : 0.85);
      pt = (i < 2 ? 1.1 : 0.6) * sn * gw * (1 - 0.55 * c.D.sen); flat = 1 - 0.9 * sn * gw * (1 - 0.4 * c.D.sen);
    }
    const l = P.legs[i];
    const front = i < 2;
    const reach = front ? 0.12 * gg * lg : -0.05 * gg * lg;
    l.z += (dz * dirS + reach) * Math.cos(P.yaw); l.x += (dz * dirS + reach) * Math.sin(P.yaw);
    l.y += dy; l.pt = lerp(l.pt, pt, gw); l.flat = lerp(l.flat, flat, gw);
    if (!front) l.hk += -0.25 * Math.sin(Math.PI * clamp((phi - duty) / (1 - duty), 0, 1)) * gw;
    if (front) { const sc = -0.32 * (dz / Math.max(sw, 1e-4)) * gw * (0.5 + gg); if (i === 0) P.scapL += sc; else P.scapR += sc; }
  }
  // body motion
  // (small dogs take quick steps: the bounce shrinks with the step rate, so a puppy trots along instead of buzzing)
  const calm = Math.min(1, (2.1 / f) ** 2), bob = lg * (0.022 * (1 - gg) + 0.012 * c.D.pp) * gw * Math.min(1, vn * 2) * calm;
  P.py += -bob * Math.cos(ph * TAU * 2) - 0.03 * lg * gg * gw;
  P.roll += (0.035 + 0.04 * c.D.sen) * (1 - gt) * gw * Math.sin(ph * TAU);
  P.neckP -= 0.07 * c.D.sen * gw * (0.5 - 0.5 * Math.cos(ph * TAU * 2)); // old dogs nod with each step
  P.headY += 0.05 * (1 - gt) * gw * Math.sin(ph * TAU);
  P.neckP += 0.06 * calm * gw * Math.cos(ph * TAU * 2) * (1 - gg) - 0.12 * gt * gw - 0.1 * gg * gw;
  if (gg > 0) {
    P.arch += 0.5 * gg * Math.sin(ph * TAU + 0.6) * gw;
    P.pitch += 0.1 * gg * Math.sin(ph * TAU - 0.4) * gw - 0.06 * gg;
    P.py += 0.05 * lg * gg * Math.sin(ph * TAU * 1 + 1.4) * gw;
    P.neckP += 0.18 * gg * Math.sin(ph * TAU - 1.0) * gw;
  }
  P.pitch -= 0.04 * gt * gw;
  P.tailUp += (0.1 * gt - 0.25 * gg) * gw;
  P.earUp += (-0.15 * gt - 0.5 * gg) * gw;
  P.breath = lerp(P.breath, 0.5 + 0.5 * Math.sin(c.T * TAU * 2.6), gw);
  // turning: lean into the turn and bend the spine
  const tr = clamp(c.turn || 0, -3, 3);
  P.roll += -tr * 0.04 * clamp(v / lg, 0, 3) * 0.4; P.bend += tr * 0.14; P.headY += tr * 0.12;
}

// --------- action poses ---------
const POSES = {
  stand(c, P) {
    // weight shift + breathing; idle fidgets add on top
    const T = c.T, lg = c.lg;
    P.px += 0.012 * lg * Math.sin(T * 0.45);
    P.roll += 0.012 * Math.sin(T * 0.45);
    P.neckP += 0.04 * Math.sin(T * 0.3);
    if (c.L.sculpt) { const s = (1 - (c.st.gw || 0)) * c.h; P.legs[0].z += 0.018 * s; P.legs[1].z -= 0.026 * s; P.legs[2].z -= 0.025 * s; P.legs[3].z += 0.065 * s; } // (nobody stands with all feet in line)
  },
  sit(c, P) {
    const L = c.L, pr = c.rest.pelvis;
    const yp = L.rRy * 0.86;
    const S = L.front[0].S;
    const { E, W } = L.front[0], arm = Math.hypot(S[0] - E[0], S[1] - E[1], S[2] - E[2]) + Math.hypot(E[0] - W[0], E[1] - W[1], E[2] - W[2]);
    const top = L.sculpt ? Math.min(S[1] + 0.05 * c.h, W[1] + arm * 0.985 - 0.035 * c.h) : S[1] + 0.02 * c.h; // (the chest rises no higher than the front legs can reach the floor from)
    const th = clamp(pitchFor(c, S, yp, top), L.sculpt ? 0.2 : 0.3, L.sculpt ? 1.0 : 0.78);
    P.py = yp - pr[1]; P.pitch = th; P.pz = 0.03 * c.h;
    P.arch = 0.05;
    P.neckP = -th * 0.45 + 0.05; P.headP = -th * 0.45 + 0.08;
    P.tailUp += th * 0.85 - 0.25;
    const sc = L.sculpt ? 1 : 0;
    if (sc) { const bl = Math.max(1, (L.zC - L.zR) / c.h / 0.72); P.arch = 0.32 / bl; P.neckP += 0.22 / bl; }                         // (a rounded back, so the chest does not jut out)
    const sz = zAfter(c, S, th, P.pz);
    for (const i of [0, 1]) { const l = P.legs[i]; l.z = sz + (sc ? -0.02 : 0.06) * c.h; }
    for (const i of [2, 3]) {
      const l = P.legs[i]; const r = restLeg(c, i);
      l.z = r[2] + (sc ? 0.55 - 0.08 * c.D.pp : 0.3) * L.hind[0].H[1] + P.pz; l.x = r[0] * (sc ? 1.7 + 0.15 * c.D.pp : 1.25); l.hk = sc ? 1.50 + 0.05 * c.D.pp - th : 1.3; if (sc) l.y = r[1] * 0.8; l.pt = sc ? 0 : 0.1;
    }
  },
  // on the chest: the back stays level, because the hips rest high on the folded hind legs instead of sinking to the
  // floor; thigh and shin fold flat against the flank, the foot lies under the knee, the front legs along the floor
  lie(c, P) {
    const L = c.L, pr = c.rest.pelvis;
    const yp = L.rRy * 0.82;
    const C = [0, L.yc, L.zC];
    const th = L.sculpt ? 0.03 : clamp(pitchFor(c, C, yp, L.cRy * 1.02), -0.2, 0.5);
    P.py = yp - pr[1]; P.pitch = th;
    if (L.sculpt) P.py += L.cRy * 1.02 - bodyPt(c, P, C)[1];
    const S = L.front[0].S;
    const sz = zAfter(c, S, th);
    for (const i of [0, 1]) {
      const l = P.legs[i]; l.x *= 1.05; l.z = sz + c.lgF * 0.95;
      if (L.sculpt) { l.y = restLeg(c, i)[1] * 0.25; l.pt = 0.1; l.str = 1; } else { l.y = restLeg(c, i)[1] * 0.9; l.pt = 0.15; }
    }
    for (const i of [2, 3]) {
      const l = P.legs[i], r = restLeg(c, i), H = L.hind[0];
      if (L.sculpt) { l.z = H.H[2] + 0.16 * c.h + Math.hypot(...H.Hk.map((v, k) => v - H.A[k])); l.x = r[0] * 1.35 - Math.sign(r[0]) * L.tuckIn; l.y = r[1] * 0.75; l.hk = 1.45 - th; } // (the hock right under the hip, the thighs upright, not flaring out at the floor)
      else { l.z = r[2] + 0.5 * H.H[1]; l.x = r[0] * 1.75; l.y = r[1] * 1.1; l.hk = 1.45; l.pt = 0.3; }
    }
    P.neckP = -th * 0.4 + 0.08; P.headP = -0.05;
    P.tailUp += th - 0.35; P.tailSide += 0.5;
  },
  sleep(c, P) {
    POSES.lie(c, P);
    P.roll += 0.22; P.px -= 0.02 * c.h;
    P.neckP -= 0.75; P.headP -= 0.25; P.neckY = 0.35; P.headR = 0.25;
    if (c.L.sculpt) {
      // the chest sinks into the bed and the back runs down over the shoulders into the neck in one line (no hump), because
      // the head does not hang to the floor: it is turned a little aside and its chin lies on top of that front paw
      const L = c.L, low = L.tailDir[1] < 0.2, bl = Math.max(1, (L.zC - L.zR) / c.h / 0.72), dn = 0.12 / bl ** 2; P.pitch -= dn; for (const i of [2, 3]) P.legs[i].hk += dn; P.arch = 0.22 / bl; // (less in a long dog, or its rump stands up)
      // (long dogs have short legs: the neck draws in so the nose does not reach past the paw; in the longest the chin lies beside it)
      const lo = clamp((bl - 1) / 0.5, 0, 1), vl = clamp((bl - 1.55) / 0.4, 0, 1); P.neckX = -0.3 * lo + 0.1 * vl;
      const a = bodyPt(c, P, L.N0), vy = L.N1[1] - L.N0[1], vz = L.N1[2] - L.N0[2], r = Math.hypot(vy, vz);
      P.neckS = 0.1; // (less of the bend at the root of the neck; it is shared by two joints, so the neck as a whole turns by (1 + 0.4) / 2 of it)
      P.neckP = (Math.asin(clamp((L.hR * 0.66 + L.paw * 0.5 + (0.06 + 0.075 * (1 - c.D.pp)) * c.h - a[1]) / r, -0.95, 0.95)) - Math.atan2(vy, vz) - P.pitch + P.arch) / 0.7;
      P.headP = -(P.neckP + P.pitch - P.arch) - 0.3; P.roll = 0.05; P.bend = 0.2; P.neckY = 0.22 - 0.12 * vl; P.headY = 0.12 - 0.07 * vl; P.headR = -0.06;
      // (the left paw under the chin, the right one stretched out beside the head, never crossed under it: a crossed leg twists its wrist thin)
      for (const i of [0, 1]) { const l = P.legs[i]; l.z += (i ? 0 : 0.02) * c.h; l.x += (i ? -0.05 : 0.06 + 0.07 * lo + 0.03 * vl) * c.h; l.str = 0.3; l.elb = 0.15; }
      P.tailUp = low ? -0.1 : -0.75; P.tailCurl = low ? 0.2 : L.tailTight ? 4.5 : 1.0;
    } else {
      for (const i of [2, 3]) P.legs[i].x += 0.12 * c.h;
      P.legs[1].x += 0.04 * c.h; P.legs[0].z -= 0.03 * c.h; P.tailUp -= 0.25;
    }
    P.tailSide = 1.3;
    P.lidUL = P.lidUR = 1; P.earUp = c.L.sculpt ? (c.L.earType === 'fold' ? 0.5 : c.L.earType === 'prick' ? -0.15 : -0.2) : -0.6; P.quiet = 1;
    P.breath = 0.5 + 0.5 * Math.sin(c.T * TAU * 0.22);
    P.wag = 0;
  },
  // sit up / beg: up on the haunches (rump on the floor, hind legs folded under), the back rounded in a soft C so the
  // chest leans a little forward over the hips (never a stretched, bolt-upright column), forepaws tucked and paddling
  // at the chest, head level and looking at you. Bones keep their rest lengths: the height comes from the fold only.
  beg(c, P) {
    const L = c.L, pr = c.rest.pelvis;
    const yp = L.rRy * (L.sculpt ? 1.0 : 0.8);
    const th = 1.22 - 0.08 * c.D.pp, ar = 0.42; // hips nearly upright, the spine curls forward: chest pitch th - ar
    P.py = yp - pr[1]; P.pitch = th; P.pz = 0.02 * c.h; P.arch = ar;
    const ch = th - ar; // chest pitch
    // head level (a touch nose-down toward you): the neck takes most of it, the head the rest
    P.neckP = -ch * 0.6 - 0.05; P.headP = -ch * 0.4 + 0.02;
    // forelegs folded at the elbows, wrists limp: the paws hang curled in front of the chest and paddle softly, one
    // then the other (offsets in the chest frame: +y toward the spine, +z toward the head)
    const pt0 = P.pitch; P.pitch = ch; // (shoulders ride on the curled chest, not the hips)
    for (const i of [0, 1]) {
      const pd = Math.sin(c.T * TAU * 1.3 + (i ? Math.PI : 0));
      setLegBody(c, P, i, [i ? 0.02 * c.h : -0.02 * c.h, c.lgF * (0.62 + 0.06 * pd), c.lgF * (0.18 + 0.08 * Math.max(0, pd))], { flat: 0, pt: 1.7 + 0.25 * pd });
    }
    P.pitch = pt0;
    for (const i of [2, 3]) { const l = P.legs[i], r = restLeg(c, i); l.z = r[2] + (L.sculpt ? 0.6 : 0.45) * L.hind[0].H[1]; l.x = r[0] * (L.sculpt ? 1.7 : 1.3); l.hk = L.sculpt ? 1.25 - th : 1.4; l.pt = L.sculpt ? 0 : 0.1; }
    P.tailUp += th - 0.45;
    P.roll += 0.025 * Math.sin(c.T * 1.7); P.py += 0.008 * c.h * Math.sin(c.T * TAU * 0.65);
    P.earUp += 0.3; P.jaw = Math.max(P.jaw, 0.14); P.tongue = 0.2; P.wag = Math.max(P.wag, 0.7);
  },
  belly(c, P) {
    // relaxed belly-up: slightly to one side, spine in a soft C, elbows and wrists bent with curled paws,
    // frog-legged hind legs, head turned to look at the person; paws twitch and kick, chest heaves
    const L = c.L, pr = c.rest.pelvis, T = c.T;
    P.roll = Math.PI * 0.84 + 0.04 * Math.sin(T * 0.7); P.py = L.rRy * (L.sculpt ? 0.72 : 0.9) - pr[1]; P.pitch = 0.05; P.bend = L.sculpt ? 0.2 : 0.3; P.arch = L.sculpt ? 0.06 : -0.12;
    // elbows folded so the front paws flop over the chest, knees fallen open, hind feet trailing toward the tail; one leg of each pair hangs looser than the other
    for (const i of [0, 1]) {
      const tw = kick(T, i), o = i ? 0.12 : -0.08;
      setLimb(c, P, i, [0.38, -0.15, -0.9 - o], [-0.4, -0.9 + o, 0.18 + o - 0.2 * tw], null, 2.4 + o - 0.6 * tw);
    }
    for (const i of [2, 3]) {
      const tw = kick(T, i), o = i === 2 ? 0.25 : -0.1;
      setLimb(c, P, i, [0.65, -0.45 + o, 0.8 - 1.2 * o - 0.25 * tw], [0.2, -0.5 + o, -0.85], [0.05, -0.8 + o + 0.2 * tw, -0.55], 0.4 - 0.2 * tw);
    }
    // head rolls toward the side the belly faces, so face and belly are seen together (upside-down grin)
    // (a sculpted dog lays its neck out along the floor, however high it carries its head when it stands)
    P.neckP = L.sculpt ? backNeck(c) : -0.2; P.headP = L.sculpt ? -0.7 - P.neckP : -0.25; P.neckY = -0.35; P.headY = -0.3; P.headR = 0.6;
    P.tailUp = -0.35; P.tailCurl *= 0.25; P.tailSide = 0.7;
    P.earUp = -0.35;
    P.jaw = 0.3; P.tongue = 0.45; P.droop = -0.35;
    P.breath = 0.5 + 0.5 * Math.sin(T * TAU * 1.6); P.breathK = 2.4;
  },
  playdead(c, P) {
    // "bang!": flopped over onto its side and most of the way onto its back, legs stuck up stiffly in the air, head
    // lolled back, tongue out, eyes shut (one peeks now and then)
    // (side 'R' flops the other way: mirrored, so a scene can keep the belly toward its camera)
    const L = c.L, pr = c.rest.pelvis, m = c.st.side ? -1 : 1;
    P.roll = m * Math.PI * 0.74; P.py = lerp(L.rRx, L.rRy, 0.45) * 0.95 - pr[1]; P.pitch = 0.02; P.bend = -0.08 * m;
    const tw = (i) => 0.04 * Math.sin(c.T * 1.1 + i * 1.7); // the faintest limp sway
    for (const i of [0, 1]) setLimb(c, P, i, [0.2, -0.4, -0.8 + 0.3 * i], [-0.25, -0.9, 0.25 + 0.2 * i + tw(i)], null, 2.4);
    for (const i of [2, 3]) setLimb(c, P, i, [0.25, -0.6, 0.75 - 0.2 * (i - 2)], [0.05, -0.7, -0.65 + tw(i)], [0, -0.9, -0.4 + tw(i)], 0.6);
    P.neckP = 0.12; P.neckY = -0.3 * m; P.headY = -0.25 * m; P.headR = 0.45 * m; P.headP = 0.18;
    if (L.sculpt) { P.neckP = backNeck(c); P.headP = -0.45 - P.neckP; P.arch = 0.06; } // (neck and head laid back along the floor, as in the belly-up pose)
    P.lidUL = P.lidUR = 1; P.tongue = 0.9; P.droop = 1; P.jaw = 0.35; P.quiet = 1;
    P.tailUp = -0.5; P.tailCurl *= 0.1; P.wag = 0; P.earUp = -0.45;
    P.breath *= 0.3;
    // a peek: one eye opens for a moment now and then
    const pk = bump(fract(c.T / 5.5), 0.55, 0.7);
    P.lidUR = 1 - 0.75 * pk;
  },
  // roll over, one continuous roll: from the sphinx lie it flops onto one side, goes over its back (paws up, tucked),
  // onto the other side and comes back up into the same lie (the end pose IS the lie pose: no pop when it settles).
  // The head stays low and turns to keep looking out; it never plunges into the floor while upside down.
  roll(c, P) {
    const k = c.t / ONE_SHOTS.roll, m = c.st.side ? -1 : 1;
    POSES.lie(c, P);
    const L = c.L, pr = c.rest.pelvis;
    const yLie = P.py, e = sm((k - 0.06) / 0.84), a = TAU * e;
    const fl = sm(Math.min(k / 0.18, (1 - k) / 0.16)); // 0 in the lie at both ends, 1 through the roll
    P.roll = m * a;
    const sn = Math.sin(a), cs = Math.cos(a), side = sn * sn, back = Math.max(0, -cs);
    P.pitch = lerp(P.pitch, 0.03, fl);
    // pelvis height: sphinx lie -> on its side (half the body's width) -> on its back
    const ySide = L.rRx * 1.0 - pr[1], yBack = L.rRy * 0.95 - pr[1];
    P.py = cs >= 0 ? lerp(yLie, lerp(yLie, ySide, fl), side) : lerp(yBack, ySide, side);
    const tuck = fl;
    // on its back the legs hang as in the belly-up pose; on the way there and back they are folded, clear of the floor
    const hang = tuck * sm((0.3 - cs) / 0.7);
    for (const i of [0, 1]) { const o = fromShoulder(c, i, -0.06, -0.6, 0.2); setLegBodyBlend(c, P, i, o, tuck, { pt: 1.3 }); setLimb(c, P, i, [0.25, -0.45, -0.65 - 0.15 * i], [-0.1, -0.85 + 0.2 * i, 0.4 + 0.2 * i], null, 2.4, 0, hang); }
    for (const i of [2, 3]) { setLegBodyBlend(c, P, i, [0, c.lgF * 0.55, c.lgF * 0.2], tuck, { pt: 0.6, hk: 0.9 }); setLimb(c, P, i, [0.35, -0.4 - 0.15 * (i - 2), 0.85 - 0.2 * (i - 2)], [0.1, -0.5, -0.85], [0, -0.85, -0.45], 0.5, 0, hang); }
    if (L.sculpt) for (const l of P.legs) l.y = Math.max(l.y, 0.09 * c.h * tuck); // (the lower legs are carried over the floor, not through it)
    // head low and level with the body; on its back it turns its head to the side and grins (like the belly-up pose)
    P.neckP = lerp(P.neckP, -0.12, fl); P.headP = lerp(P.headP, -0.12, fl);
    P.neckY = m * -0.4 * back; P.headY = m * -0.3 * back; P.headR = m * (0.6 * back - sn * (cs > 0 ? (sn > 0 ? 0.35 : 0.7) : 0.25));
    // coming up off the far side the head lifts first (it never drags nose-down along the mat)
    const late = sn < 0 && cs > -0.2 ? Math.min(1, -sn * 1.5) : 0;
    P.neckP += 0.45 * late * fl; P.headP += 0.15 * late * fl;
    // on its side the head is wider than the body is half-thick: curl the neck toward the upper side (and ride a
    // touch higher) so the head stays up off the mat instead of sinking into it
    const sr = Math.sin(P.roll);
    P.neckY += 0.6 * sr * fl; P.headY += 0.35 * sr * fl; P.headR += -0.25 * sr * fl;
    // upside down the chin tucks toward the chest, which lifts the head up off the mat (it never rests on its crown)
    const ud = Math.max(0, -Math.cos(P.roll)) * fl, UD = 1.1;
    P.neckP -= UD * ud; P.headP -= UD * 0.45 * ud;
    P.py += 0.06 * c.h * side * fl;
    P.tailUp = lerp(P.tailUp, -0.3, fl); P.tailSide = lerp(P.tailSide, 0.6, fl);
    P.earUp = lerp(P.earUp, -0.35, fl) - 0.7 * ud; // (upside down the ears fold back flat)
    P.jaw = 0.28 * fl; P.tongue = 0.35 * fl; P.lidUL = P.lidUR = 0.35 * fl; P.wag = 0.6;
  },
  jump(c, P) {
    // a clear crouch first (rump and chest sink, hind legs coil, head dips, ears up), then the spring: the hind legs
    // push the body up and forward, front paws tuck in the air, and it lands into a soft crouch
    const k = c.t / ONE_SHOTS.jump, h = c.h;
    const TO = 0.34, LD = 0.8; // take-off / landing (fractions of the jump)
    const pre = k < TO ? sm(k / (TO * 0.75)) * (1 - sm((k - TO * 0.85) / (TO * 0.15))) : 0;
    const crouch = pre + bump(k, LD, 1.0) * 0.55;
    const air = clamp((k - TO) / (LD - TO), 0, 1);
    const hgt = Math.sin(Math.PI * air) * 0.5 * h * (k > TO && k < LD ? 1 : 0);
    P.py = -0.25 * h * crouch + hgt;
    // (the crouch loads the hind legs: rump sinks lower than the chest, weight rocks back, head dips and eyes on the goal)
    P.pitch = 0.25 * Math.sin(Math.PI * air) * (k < LD ? 1 : 0) - 0.15 * bump(k, 0.62, 0.85) + 0.12 * pre;
    P.pz = -0.07 * h * pre; P.headP -= 0.1 * pre; P.neckP -= 0.1 * pre; P.tailUp -= 0.3 * pre;
    const inAir = sm(Math.sin(Math.PI * air) * 2);
    for (const i of [0, 1]) {
      const l = P.legs[i], b = bodyPt(c, P, [restLeg(c, i)[0], restLeg(c, i)[1] + c.lgF * 0.25, restLeg(c, i)[2] + c.lgF * 0.2]);
      l.x = lerp(l.x, b[0], inAir); l.y = lerp(l.y, b[1], inAir); l.z = lerp(l.z, b[2], inAir); l.flat = 1 - inAir; l.pt = 1.1 * inAir;
    }
    for (const i of [2, 3]) {
      const l = P.legs[i], b = bodyPt(c, P, [restLeg(c, i)[0], restLeg(c, i)[1] + 0.05 * c.lgF, restLeg(c, i)[2] - c.lgF * 0.35]);
      l.x = lerp(l.x, b[0], inAir); l.y = lerp(l.y, b[1], inAir); l.z = lerp(l.z, b[2], inAir); l.flat = 1 - inAir; l.pt = 0.6 * inAir;
      l.hk += 0.75 * crouch; if (crouch > 0) l.z -= 0.08 * c.lgF * crouch;
    }
    for (const i of [0, 1]) if (crouch > 0) { P.legs[i].z += 0.04 * c.lgF * crouch; }
    P.neckP = 0.2 * inAir - 0.25 * crouch; P.earUp = -0.6 * inAir + 0.5 * crouch; P.tailUp += 0.4 * inAir;
    P.jaw = 0.3 * inAir;
  },
  eat(c, P) {
    // (how far the head goes down is tuned live by the dog (st.bowlK) so the muzzle ends just inside a bowl rim
    // whatever the size of the dog: big dogs reach right down, small ones keep their eyes above the rim)
    POSES._headDown(c, P, c.st.bowlK ?? 0.95);
    const ch = Math.sin(c.T * TAU * 2.6);
    P.jaw = 0.12 + 0.16 * (0.5 + 0.5 * ch); P.headP += 0.05 * ch; P.earUp = 0.15; P.wag = 0.6;
    P.headY = 0.08 * Math.sin(c.T * 1.3);
  },
  drink(c, P) {
    POSES._headDown(c, P, c.st.bowlK ?? 0.95);
    const lp = Math.sin(c.T * TAU * 3.2);
    P.jaw = 0.3; P.tongue = 0.55 + 0.25 * lp; P.lap = 0.5 + 0.5 * lp; P.droop = 0.4; P.headP += 0.03 * lp;
  },
  _headDown(c, P, k) {
    // past the usual reach the neck and shoulders go lower but the head keeps its nose-down angle (never curls under)
    P.neckP = -0.62 * k; P.pitch = -0.2 * k; P.headP = -1.51 * Math.min(1, k / 0.95) - P.pitch - P.neckP; P.py = -0.06 * c.h * k; P.arch = -0.05 * k; P.pz = -0.04 * c.h * k;
    for (const i of [0, 1]) { P.legs[i].x *= 1.2; P.legs[i].z -= 0.02 * c.h; }
    P.legs[2].z -= 0.02 * c.h; P.legs[3].z -= 0.02 * c.h;
  },
  // shake / paw / highfive lift the left front paw, or the right one after setAction(name, { side: 'R' })
  shake(c, P) {
    POSES.sit(c, P);
    const k = sm(c.t / 0.5), i = c.st.side ? 1 : 0, s = i ? -1 : 1;
    // paw offered: the arm reaches straight out from the shoulder at chest height, forward and a little out to its own
    // side (the side nearer the camera), so the paw is held out toward you, clear of the chest
    armTo(c, P, i, [s * 0.5, -0.02 + 0.03 * Math.sin(c.T * 3), 0.86], 1.0, k, 1.3);
    // the head draws back a touch and looks at you over the offered paw (so the chin never hides it)
    P.roll -= s * 0.06 * k; P.headR = s * 0.14 * k; P.headY += s * 0.12 * k; P.neckP += 0.12 * k; P.headP += 0.08 * k; P.pz -= 0.03 * c.h * k; P.earUp = 0.4;
  },
  paw(c, P) {
    POSES.sit(c, P);
    const k = sm(c.t / 0.4), i = c.st.side ? 1 : 0, s = i ? -1 : 1;
    const ph = fract(c.T * 1.4);
    const up = Math.sin(Math.PI * clamp(ph / 0.6, 0, 1));
    setLegBodyBlend(c, P, i, [0, c.lgF * (0.15 + 0.5 * up), c.lgF * (0.25 + 0.3 * up)], k, { pt: 0.9 * up });
    P.headR = s * 0.12 * k; P.earUp = 0.6; P.browL = 0.3;
  },
  // high five: stays SITTING (rump down, the sit pose), leans a little away and holds ONE front paw up high and
  // forward, out to its own side so the head never hides it, pad turned toward you; the other paw stays planted
  highfive(c, P) {
    POSES.sit(c, P);
    const k = sm(c.t / 0.45), i = c.st.side ? 1 : 0, s = i ? -1 : 1;
    P.pitch += 0.12 * k; P.pz -= 0.02 * c.h * k;
    // the arm swings up and forward from the shoulder, nearly straight, the paw a little out to its own side and
    // above the muzzle; the wrist bends back only a touch so the pad faces forward (toward your hand)
    armTo(c, P, i, [s * 0.6, 1.0, 0.8], 1.0, k, -0.2, 0.02 * Math.sin(c.T * 2.4));
    const o = P.legs[1 - i]; o.x -= s * 0.04 * c.h * k; // weight onto the planted paw
    // lean away from the raised paw, head level and drawn back a little (so the paw stands clear in front of the
    // face), looking at your hand, mouth open in a grin
    P.roll -= s * 0.12 * k; P.headR = -s * 0.1 * k; P.neckY -= s * 0.3 * k; P.headY -= s * 0.15 * k; P.neckP -= 0.22 * k; P.headP -= 0.05 * k; P.pz -= 0.03 * c.h * k;
    P.earUp = 0.5; P.jaw = 0.22 * k; P.tongue = 0.35 * k; P.wag = 1;
  },
  // belly crawl (commando crawl): belly skimming the floor, head low and forward, legs working in diagonal pairs
  // (front left with hind right): a front paw lifts, reaches forward and plants, then pulls back under the elbow as
  // the body slides over it; the opposite hind leg pushes back with the knee out. Planted paws move back in dog space
  // at the root's speed (st.crawlS = stride per cycle, set from setSpeed), so the paws grip and do not skate.
  crawl(c, P) {
    POSES.lie(c, P);
    const ph = c.st.crawlPh || 0, mv = c.st.crawlW ?? 0.15, h = c.h, lgF = c.lgF;
    const S = Math.max(c.st.crawlS || 0, 0.28 * lgF * mv), duty = 0.62;
    P.py -= 0.035 * h; P.pitch -= 0.04; P.neckP -= 0.22; P.headP += 0.12; P.earUp -= 0.15; P.tailSide *= 0.3; P.tailUp -= 0.1;
    const OFFC = [0, 0.5, 0.5, 0];
    let lean = 0;
    for (let i = 0; i < 4; i++) {
      const phi = fract(ph + OFFC[i]), l = P.legs[i], front = i < 2;
      let dz, up = 0;
      if (phi < duty) dz = S * (0.5 - phi / duty);
      else { const u = (phi - duty) / (1 - duty); dz = S * (-0.5 + sm(u)); up = Math.sin(Math.PI * u); }
      if (front) {
        l.z += dz - 0.25 * lgF; l.y += up * 0.16 * lgF * mv; l.x *= 1.15; l.pt = 0.7 * up * mv; l.flat = 1 - 0.8 * up * mv;
        if (i === 0) lean += dz / Math.max(S, 1e-4); else lean -= dz / Math.max(S, 1e-4);
      } else {
        l.z += dz * 0.9; l.y += up * 0.08 * lgF * mv; l.x *= 1.1 + 0.15 * up * mv; l.hk += 0.25 * up * mv; l.pt = 0.4 * up * mv;
      }
    }
    // shoulders roll and the spine snakes with the reaching paw, head counter-sways
    const sw = Math.sin(ph * TAU);
    P.roll += 0.09 * sw * mv; P.bend += 0.22 * sw * mv; P.px += 0.015 * h * sw * mv; P.neckY -= 0.12 * sw * mv;
    P.scapL += 0.35 * lean * 0.5 * mv; P.scapR -= 0.35 * lean * 0.5 * mv;
    P.py += 0.01 * h * Math.abs(Math.sin(ph * TAU * 2)) * mv;
    P.wag = 0.7; P.earUp += 0.2 * mv;
  },
  spin(c, P) {
    const k = c.t / ONE_SHOTS.spin;
    const e = sm(k);
    P.yaw = TAU * e;
    // turn in place about the middle of the whole dog (halfway from the rump to the nose tip), not about the pelvis
    // (that swings the head wide) nor the root (the head end is heavier: the dog would wander toward its tail side)
    // (curled up, the head comes round toward the tail, so the middle of the curled dog sits back toward the hips and
    // out to the side it curls to: the pivot follows the curl; tuned on corgi puppy / lab so the swept area is smallest)
    const cu = sm(k / 0.16) * sm((1 - k) / 0.16); // (curls up before it has turned far: never a long dog swinging round)
    const L = c.L, dz = (((L.noseTip ? L.noseTip[2] : L.zC) + (L.zR - (L.rRz || 0))) / 2 - c.rest.pelvis[2]) * (1 - SPIN_PIV * cu), ex = SPIN_EX * cu * L.zC;
    P.px = ex * (1 - Math.cos(P.yaw)) - dz * Math.sin(P.yaw); P.pz = dz * (1 - Math.cos(P.yaw)) + ex * Math.sin(P.yaw);
    const step = Math.sin(c.T * TAU * 4.5);
    for (let i = 0; i < 4; i++) {
      const up = Math.max(0, (i === 0 || i === 3 ? 1 : -1) * step) * bump(k, 0.05, 0.95);
      setLegBody(c, P, i, [0, up * 0.15 * c.lgF, 0], { flat: 1 - up, pt: 0.5 * up, hk: 0 });
    }
    // chasing its tail: the spine curls hard into the turn, head and neck come round toward the tail and the tail
    // sweeps round toward the head, so the whole dog turns inside a tight circle (not a long dog swinging round)
    P.bend = 1.75 * cu; P.neckY = 0.7 * cu; P.headY = 0.35 * cu; P.roll = -0.12 * cu;
    P.tailSide = -1.3 * cu; P.tailUp = lerp(P.tailUp, -0.8, cu); P.tailCurl = (P.tailCurl || 0) * (1 - cu); P.wag = 1 - 0.6 * cu; P.earUp = -0.4 * bump(k, 0.1, 0.9);
  },
  bow(c, P) {
    const L = c.L, pr = c.rest.pelvis;
    const k = sm(c.t / 0.45);
    const S = L.front[0].S;
    const yp = pr[1] + 0.02 * c.h;
    const sc = L.sculpt ? 1 : 0, th = clamp(pitchFor(c, S, yp, sc ? L.front[0].S[1] - L.front[0].E[1] + 0.035 * c.h : L.cRy * 0.9), -0.75, 0);   // (sculpted dogs go down until the elbows and forearms lie on the floor)
    P.py = (yp - pr[1]) * k; P.pitch = th * k;
    const sz = zAfter(c, S, th);
    for (const i of [0, 1]) { const l = P.legs[i]; l.z = lerp(l.z, sz + (sc ? (L.front[0].E[1] - L.front[0].W[1]) * 0.98 : c.lgF * 0.9), k); l.x *= 1.1; l.pt = sc ? 0 : 0.1; l.elb = sc * k; }
    P.neckP = -th * 0.75 * k; P.headP = -th * 0.3 * k + 0.1;
    P.tailUp += 0.5 * k; P.wag = 1; P.wagHz = 4; P.earUp = 0.6; P.jaw = 0.35; P.tongue = 0.4;
    P.px += 0.01 * c.h * Math.sin(c.T * 7);
  },
  dig(c, P) {
    const room = c.L.sculpt ? clamp((c.L.yc - c.L.cRy) / (0.42 * c.h), 0.45, 1) : 1;                    // (a low chest leaves less room to bow down and to swing a paw)
    POSES._headDown(c, P, 0.6 * room * room); P.neckP -= 0.5 * (1 - room); P.headP -= 0.9 * (1 - room);
    const ph = c.T * TAU * 2.4;
    for (const i of [0, 1]) {
      const p = ph + (i ? Math.PI : 0);
      const s = fract(p / TAU);
      const z = s < 0.5 ? lerp(0.35, -0.25, s * 2) : lerp(-0.25, 0.35, (s - 0.5) * 2);
      const y = s < 0.5 ? 0 : Math.sin((s - 0.5) * 2 * Math.PI) * 0.35;
      const l = P.legs[i]; l.z += z * c.lgF * room; l.y += y * c.lgF * room; l.flat = 1 - y * 2; l.pt = y * 2;
    }
    P.pitch -= 0.1 * room; P.tailUp += 0.35; P.wag = 0.8; P.earUp = 0.3; P.scapL = 0.2 * Math.sin(ph); P.scapR = -0.2 * Math.sin(ph);
  },
  sniff(c, P) {
    const T = c.T;
    P.neckP = -0.85; P.headP = -0.4; P.pitch = -0.05;
    if (c.L.sculpt) { // the whole front leans down: back, withers and neck make one long slope to the nose
      const L = c.L, up = Math.atan2(L.N1[1] - L.N0[1], L.N1[2] - L.N0[2]);
      P.pitch = -0.18; P.arch = 0.04; P.neckX = 0.50; P.py -= 0.03 * c.h; P.pz += 0.13 * c.h; P.neckP = (-0.80 - up - P.pitch + P.arch) / 0.75; P.headP = -1.05 + 0.25 * c.D.pp - (P.pitch - P.arch + P.neckP);
    }
    P.headY = 0.35 * Math.sin(T * 1.2) + 0.1 * Math.sin(T * 3.1); P.neckY = 0.2 * Math.sin(T * 1.2);
    const burst = Math.max(0, Math.sin(T * 1.7));
    P.sniff = burst * (0.5 + 0.5 * Math.sin(T * TAU * 7));
    P.earUp = 0.35; P.wag = 0.4; P.tailUp += 0.15;
  },
  scratch(c, P) {
    POSES.sit(c, P);
    const k = c.t / ONE_SHOTS.scratch, w = bump(k, 0.12, 0.92);
    const sc = Math.sin(c.T * TAU * 7.5);
    // left hind leg reaches up to behind the left ear
    const ear = c.rest.head;
    const tgt = bodyPt(c, P, [ear[0] + 0.25 * c.h, ear[1] - 0.12 * c.h + 0.04 * c.h * sc, ear[2] - 0.15 * c.h]);
    const l = P.legs[2];
    l.x = lerp(l.x, tgt[0], w); l.y = lerp(l.y, tgt[1], w); l.z = lerp(l.z, tgt[2], w); l.flat *= 1 - w; l.hk = lerp(l.hk, 0.4, w); l.pt = 0.4 * w;
    P.roll -= 0.18 * w; P.headR = 0.45 * w; P.headY = 0.4 * w; P.neckY = 0.2 * w; P.neckP -= 0.1 * w;
    P.lidUL = P.lidUR = 0.75 * w; P.jaw = 0.25 * w; P.tongue = 0.3 * w; P.earUp = -0.3 * w;
  },
  shakeoff(c, P) {
    const k = c.t / ONE_SHOTS.shakeoff, env = bump(k, 0.05, 0.9);
    const f = TAU * 6.5;
    P.headR = 0.55 * env * Math.sin(c.T * f);
    P.twist = 0.5 * env * Math.sin(c.T * f - 1.0);
    P.roll = 0.18 * env * Math.sin(c.T * f - 2.0);
    P.tailSide = 0.6 * env * Math.sin(c.T * f - 2.6);
    P.lidUL = P.lidUR = 0.8 * env; P.jaw = 0.15 * env;
    for (let i = 0; i < 4; i++) P.legs[i].x *= 1 + 0.1 * env;
    P.earUp = 0.2 * env;
  },
};
// front leg i: the wrist goes `reach` (x leg length) from the posed shoulder along dir (dog space, normalised here),
// blended in by k; pt = paw tilt
function armTo(c, P, i, dir, reach, k, pt, bob = 0) {
  const S = c.L.front[i].S, sh = bodyPt(c, P, S), n = Math.hypot(dir[0], dir[1], dir[2]) || 1, r = reach * c.lgF;
  const l = P.legs[i];
  l.x = lerp(l.x, sh[0] + dir[0] / n * r, k); l.y = lerp(l.y, sh[1] + dir[1] / n * r + bob * c.lgF, k); l.z = lerp(l.z, sh[2] + dir[2] / n * r, k);
  l.flat = lerp(l.flat, 0, k); l.pt = lerp(l.pt, pt, k);
}
function setLegBodyBlend(c, P, i, off, k, o) {
  const l = P.legs[i], r = restLeg(c, i);
  const p = bodyPt(c, P, [r[0] + off[0], r[1] + off[1], r[2] + off[2]]);
  l.x = lerp(l.x, p[0], k); l.y = lerp(l.y, p[1], k); l.z = lerp(l.z, p[2], k); l.flat = lerp(l.flat, 0, k); l.pt = lerp(l.pt, o.pt || 0, k); if (o.hk != null) l.hk = lerp(l.hk, o.hk, k);
}

// --------- animator: actions + blending + idle ---------
export class Animator {
  constructor(D, L, rest, pers) {
    this.D = D; this.L = L; this.rest = rest;
    this.pers = { energy: 0.5, cuddly: 0.5, shy: 0.3, smart: 0.5, ...(pers || {}) };
    this.st = {};
    this.out = newPose(); this.live = newPose(); this.snap = newPose(); this.tmp = newPose(); this.prev = newPose(); this.vel = newPose(); this.drift = newPose(); this.driftK = 0; this.turnS = 0;
    this.clean = newPose(); // the blended pose alone: the dog adds looks, breathing room and floor contact to `out` afterwards
    this.action = 'stand'; this.base = 'stand'; this.eff = 'stand';
    this.t = 0; this.T = Math.random() * 10; this.blendK = 1; this.blendDur = 0.5;
    this.speed = 1; this.loop = true; this.hold = false; this.done = true;
    this.via = null; // 'lie' | 'roll' while on the way to 'belly' (see OVER)
    this.override = null; // { name, t, dur } internal (idle sit, petting belly...)
    this.idle = { next: 2 + Math.random() * 3, kind: null, t: 0, dur: 0, look: null };
    this.ctx = { L, D, rest, st: this.st, h: L.withers, lg: L.front[0].S[1], lgF: L.front[0].S[1] - L.front[0].W[1], sp: 0, turn: 0, T: 0, t: 0,
      foldBase: L.earType === 'fold' ? 0 : D.earType === 'tipped' ? 1.05 * D.stiff + 0.6 * (1 - D.stiff) : D.earType === 'prick' ? (1 - D.stiff) * 1.5 : 0 };
    this.first = true;
  }
  setLayout(D, L, rest) {
    this.D = D; this.L = L; this.rest = rest;
    Object.assign(this.ctx, { L, D, rest, h: L.withers, lg: L.front[0].S[1], lgF: L.front[0].S[1] - L.front[0].W[1],
      foldBase: L.earType === 'fold' ? 0 : D.earType === 'tipped' ? 1.05 * D.stiff + 0.6 * (1 - D.stiff) : D.earType === 'prick' ? (1 - D.stiff) * 1.5 : 0 });
  }
  setAction(name, o = {}) {
    if (!POSES[name] || name[0] === '_') name = 'stand';
    if (o.side !== undefined) this.st.side = o.side === 'R' ? 1 : 0;
    const oneShot = name in ONE_SHOTS;
    if (name === this.action && !oneShot && !this.done) { this.speed = o.speed ?? 1; return; }
    if (name === this.action && !oneShot && this.loop === (o.loop ?? true)) { this.speed = o.speed ?? 1; return; }
    this.action = name; this.speed = o.speed ?? 1; this.loop = o.loop ?? true; this.hold = !!o.hold;
    if (!oneShot && this.loop) this.base = name;
    this.done = false;
    this._go(name);
  }
  _go(name, dur) {
    const via = this.via;
    if (name === 'belly') {
      if (via) return;
      if (!this.first && this.eff !== 'belly' && this.eff !== 'playdead') { this._over(this.eff === 'lie' && this.t > 0.5 ? 'roll' : 'lie'); return; }
    }
    this.via = null;
    if (this.eff === name && !(name in ONE_SHOTS)) return;
    this._play(name, dur);
  }
  _over(step) { this.via = step; if (step !== this.eff) this._play(step, 0.6); if (step === 'roll') { this.st.side = 0; this.t = OVER.from; } }
  _play(name, dur) {
    copyPose(this.clean, this.snap); copyPose(this.vel, this.drift); this.driftK = 1; // the old pose keeps its momentum for a moment
    this.eff = name; this.t = 0; this.blendK = 0;
    this.blendDur = dur ?? (name === 'roll' ? 0.45 : name in ONE_SHOTS ? 0.3 : this.prevEff === 'belly' ? 1.1 : name === 'belly' || name === 'playdead' ? 0.75 : 0.5);
    this.prevEff = name;
  }
  setOverride(name, dur) { // internal behaviour (idle sit, belly while petted); null to clear
    if (name) { if (!this.override || this.override.name !== name) { this.override = { name, t: 0, dur }; this._go(name, 0.6); } else this.override.dur = dur; }
    else if (this.override) { this.override = null; this._go(this.done && this.action in ONE_SHOTS ? this.base : this.action, this.eff === 'belly' ? undefined : 0.6); }
  }

  update(dt, sp, turn) {
    const c = this.ctx;
    this.T += dt; this.t += dt * (this.via === 'roll' ? OVER.rate : this.via ? 1 : this.speed);
    if (this.via === 'lie' && this.t >= OVER.lie) this._over('roll');
    else if (this.via === 'roll' && this.t >= OVER.at) { this.via = null; this._play('belly'); }
    c.T = this.T; c.t = this.t; c.sp = sp; c.turn = this.turnS += (turn - this.turnS) * (1 - Math.exp(-dt / 0.12)); // the spine follows a turn, it does not snap into it
    // one-shot completion
    const cur = this.eff;
    if (!this.override && !this.via && cur in ONE_SHOTS && this.t >= ONE_SHOTS[cur]) {
      this.done = true;
      if (!this.hold) this._go(this.base === cur ? 'stand' : this.base, 0.45);
      else this.t = ONE_SHOTS[cur] - 1e-3;
    } else if (!this.override && !this.via && !this.loop && !this.done && !(cur in ONE_SHOTS) && this.t >= (DURATION[cur] || 1)) { // (one-shots run their full length above)
      this.done = true; this._go(this.base === cur ? 'stand' : this.base, 0.5);
    } else if (this.loop && !(cur in ONE_SHOTS) && this.t > (DURATION[cur] || 0.6) * 0.5) this.done = true;
    if (this.override) { this.override.t += dt; if (this.override.dur && this.override.t > this.override.dur) this.setOverride(null); }
    // live pose
    const name = this.eff;
    c.t = this.t;
    const P = this.live;
    neutral(c, P);
    POSES[name](c, P);
    if (MOVERS[name] || this.blendK < 1) gait(c, P, dt, MOVERS[name] ? 1 : 0);
    if (name === 'crawl') { // shuffle rate follows the scene's speed
      const sp = Math.abs(sp0(c)), st = this.st;
      st.crawlW = (st.crawlW ?? 0.15) + ((sp > 0.004 ? 1 : 0.15) - (st.crawlW ?? 0.15)) * Math.min(1, dt * 6);
      // cycle rate from the speed (a stride of ~0.55 foreleg lengths), stride = distance covered per stance
      const f = clamp(sp / Math.max(0.02, c.lgF * 0.55), 0.3, 2.6);
      st.crawlS = sp / f * 0.62;
      st.crawlPh = fract((st.crawlPh || 0) + dt * f);
    }
    // partial pose (setMix): the live pose melts toward another action's pose by u (lures, coaxing)
    const mx = this.mix;
    if (mx && mx.u > 0.001 && POSES[mx.name] && mx.name !== name) {
      const Q = this.tmp, t0 = c.t; neutral(c, Q); c.t = 10; POSES[mx.name](c, Q); c.t = t0;
      blendPose(P, Q, clamp(mx.u, 0, 1), P);
    }
    // blend from snapshot
    const first = this.first;
    if (first) { copyPose(P, this.snap); this.first = false; this.blendK = 1; }
    if (this.blendK < 1 && this.driftK > 0.01) { driftPose(this.snap, this.drift, dt * this.driftK); this.driftK *= Math.exp(-dt / 0.1); }
    if (dt > 0) copyPose(this.clean, this.prev);
    this.blendK = Math.min(1, this.blendK + dt / this.blendDur);
    blendPose(this.snap, P, sm(this.blendK), this.clean);
    if (dt > 0 && !first) poseSpeed(this.prev, this.clean, dt, this.vel);
    copyPose(this.clean, this.out);
    return this.out;
  }
}
export { POSES, bump, sm, clamp, lerp };
