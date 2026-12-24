// Petting reactions. d3.pet({ point, region }) every frame while a finger strokes the dog, d3.pet(null) on lift.
// Every region has its own eased weight so moving the finger from head to back blends instead of popping.
//   head / ears : head turns and pushes into the hand, nuzzles, eyes close, ears soften back (touched ear most)
//   chin        : chin lifts, neck stretches, eyes close, mouth relaxes open
//   back        : back arches up into the stroke, rump lifts, leans toward the hand, tail high and fast
//   body/chest  : leans into the hand, chest pushes forward, head turns to look
//   belly       : on its feet it leans in like for a flank rub; on its back it kicks a hind leg in a scratch reflex
// A touch never flips the dog. With { roll: true } it may roll over by itself, once it has been petted for a while.
//   tail        : looks back over its shoulder, wiggles
const TAU = Math.PI * 2;
const WARM = 4, ASK = 0.5; // s of petting before a belly rub is on the cards, then s of the hand on its belly
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const REGIONS = ['head', 'chin', 'ears', 'back', 'belly', 'chest', 'tail', 'body'];

export class Petting {
  constructor() {
    this.active = false; this.region = null; this.w = 0;
    this.rw = Object.fromEntries(REGIONS.map(r => [r, 0]));
    this.p = [0, 0, 0]; this.prev = null; this.vel = [0, 0, 0]; this.strokes = 0; this.dur = 0; this.bellyHold = 0;
    this.grace = 0; this.lickT = 1.2; this.lick = -1; this.bellyT = 0; this.warm = 0; this.roll = false; this.backW = 0;
  }
  set(localPoint, region, roll = false) {
    // a finger that slips off the coat for a moment (or a missed pick) must not break the moment: keep going briefly
    if (!localPoint) { if (this.active) this.grace = 0.45; this.prev = null; return; }
    this.grace = 0;
    this.active = true; this.roll = roll; this.region = REGIONS.includes(region) ? region : 'body';
    // once on its back, a hand anywhere on the torso is still a belly rub (the dog does not flip back for a flank)
    if (this.backW > 0.5 && (this.region === 'body' || this.region === 'back' || this.region === 'chest')) this.region = 'belly';
    this.p[0] = localPoint.x; this.p[1] = localPoint.y; this.p[2] = localPoint.z;
  }
  // P: pose to modify; A: animator; ctx: { T, L, rest, headPos (model) }
  update(dt, P, A, ctx) {
    if (this.grace > 0) { this.grace -= dt; if (this.grace <= 0) { this.grace = 0; this.active = false; } }
    const k = 1 - Math.exp(-dt * (this.active ? 4.5 : 1.6));
    this.w += ((this.active ? 1 : 0) - this.w) * k;
    for (const r of REGIONS) this.rw[r] += ((this.active && this.region === r ? 1 : 0) - this.rw[r]) * (1 - Math.exp(-dt * 3));
    // stroke velocity (for sway)
    if (this.active) {
      if (this.prev) for (let i = 0; i < 3; i++) this.vel[i] += ((this.p[i] - this.prev[i]) / Math.max(dt, 1e-3) - this.vel[i]) * 0.2;
      this.prev = this.p.slice(); this.dur += dt;
    } else { this.dur = 0; for (let i = 0; i < 3; i++) this.vel[i] *= 0.9; }
    // belly: petted long enough and standing still, it rolls over while rubbed there and stays a moment after
    const over = !!A.override && A.override.name === 'belly', still = Math.abs(A.ctx.sp) < 0.02;
    this.warm = clamp(this.warm + (this.active ? dt : -dt * 0.5), 0, WARM + 2);
    this.bellyT = this.active && this.region === 'belly' ? this.bellyT + dt : 0;
    if (over && !still) A.setOverride(null);
    else if (this.bellyT > (over ? 0 : ASK) && this.roll && still && (over || this.warm >= WARM && ['stand', 'sit', 'lie'].includes(A.eff))) { if (!over) A.setOverride('belly', 0); this.bellyHold = 1.6; }
    else if (over && !A.via) { this.bellyHold -= dt; if (this.bellyHold <= 0) A.setOverride(null); }
    this.backW += ((A.eff === 'belly' ? 1 : 0) - this.backW) * (1 - Math.exp(-dt * 5));
    if (this.w < 0.002) return 0;
    const T = ctx.T, h = ctx.L.withers, rw = this.rw, w = this.w;
    // smoothed hand side (-1..1) so stroking across the middle doesn't flip the lean from one frame to the next
    this.sideS = (this.sideS ?? 0) + (clamp(this.p[0] / (0.06 * ctx.L.withers), -1, 1) - (this.sideS ?? 0)) * (1 - Math.exp(-dt * 4));
    const side = this.sideS;
    // direction from head to the hand -> yaw/pitch
    const hp = ctx.headPos;
    const dx = this.p[0] - hp[0], dy = this.p[1] - hp[1], dz = this.p[2] - hp[2];
    // a hand right above the head must not swing it round: the turn only grows with real sideways offset
    const yawTo = clamp(Math.atan2(dx, Math.max(0.3 * h, dz)), -0.9, 0.9);
    const pitchTo = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.6, 0.8);
    const nuz = Math.sin(T * TAU * 0.75);
    const headish = rw.head + rw.ears;
    if (headish > 0.001) {
      // lean the whole head (and a little of the body) into the hand, rubbing against it
      // lean (tilt) into the hand rather than turning the face away from the person
      P.headY += (yawTo * 0.22 + 0.16 * nuz) * headish;
      P.neckY += yawTo * 0.1 * headish;
      P.headP += (0.16 + pitchTo * 0.35) * headish;
      const sd = clamp(dx / (0.12 * h), -1, 1) * 0.6 + side * 0.4; // tilt toward the hand (gently when it is centred)
      P.headR += (sd * 0.36 + 0.16 * nuz) * headish;
      P.neckP += 0.08 * headish;
      P.headPush += 0.04 * h * headish;
      P.roll += side * 0.05 * headish; P.px += side * 0.012 * h * headish;
      P.earUp -= 0.55 * headish;
      if (rw.ears > 0.01) { if (side > 0) P.earL -= 0.5 * rw.ears; else P.earR -= 0.5 * rw.ears; }
    }
    if (rw.chin > 0.001) {
      const c = rw.chin;
      P.headP += 0.38 * c; P.neckP += 0.22 * c; P.headPush += 0.03 * h * c; P.headY += 0.1 * nuz * c; P.headR += 0.12 * nuz * c;
      P.jaw = Math.max(P.jaw, 0.08 * c); P.earUp -= 0.35 * c;
    }
    if (rw.back > 0.001) {
      const b = rw.back;
      P.arch += 0.22 * b; P.py += 0.018 * h * b; P.pitch -= 0.05 * b; P.roll += side * 0.07 * b;
      P.px += clamp(this.vel[2], -0.5, 0.5) * 0.01 * b; P.bend += side * 0.18 * b;
      P.headY += side * 0.18 * b; P.neckY += side * 0.12 * b; P.tailUp += 0.35 * b; P.earUp -= 0.35 * b;
    }
    const flank = rw.body + rw.belly * (1 - this.backW); // (a tummy rub on its feet is a flank rub)
    if (flank > 0.001 || rw.chest > 0.001) {
      const b = flank + rw.chest;
      P.roll += side * 0.1 * flank; P.px += side * 0.02 * h * flank; P.bend += side * 0.12 * flank;
      P.headY += side * 0.3 * flank;
      P.headP += 0.22 * rw.chest; P.neckP += 0.15 * rw.chest; P.pz += 0.02 * h * rw.chest; P.pitch += 0.05 * rw.chest;
      P.earUp -= 0.3 * b;
    }
    if (rw.belly * this.backW > 0.001) {
      const b = rw.belly * this.backW;
      // scratch-reflex kick of the hind leg nearest the hand
      const li = side > 0 ? 2 : 3;
      const kick = Math.max(0, Math.sin(T * TAU * 2.6)) * (0.6 + 0.4 * Math.sin(T * 1.3));
      const l = P.legs[li];
      l.z += 0.18 * h * kick * b; l.y += 0.08 * h * kick * b; l.pt -= 0.3 * kick * b;
      P.jaw = Math.max(P.jaw, 0.35 * b); P.tongue = Math.max(P.tongue, 0.7 * b);
      P.headR -= 0.15 * b; P.roll -= side * 0.15 * b;
    }
    // happy licks now and then (head, chin, chest rubs): tongue flicks out toward the hand
    const lickW = (rw.head + rw.ears + rw.chin + rw.chest) * w;
    if (this.lick >= 0) {
      this.lick += dt;
      const q = this.lick / 0.55, e = Math.sin(Math.PI * clamp(q, 0, 1));
      P.jaw = Math.max(P.jaw, 0.42 * e * lickW); P.tongue = Math.max(P.tongue, 1.0 * e * lickW); P.droop = Math.max(P.droop, 0.2);
      P.lap += Math.sin(q * Math.PI * 2) * 0.9 * e * lickW; P.headP += 0.08 * e * lickW;
      if (q >= 1) { this.lick = -1; this.lickT = 1.3 + Math.random() * 1.8; }
    } else if (lickW > 0.5) { this.lickT -= dt; if (this.lickT <= 0) this.lick = 0; }
    if (rw.tail > 0.001) {
      const t = rw.tail;
      P.headY += side * 0.7 * t; P.neckY += side * 0.5 * t; P.bend += side * 0.35 * t; P.tailUp += 0.2 * t;
    }
    return w;
  }
}
