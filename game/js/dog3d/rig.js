// Skeleton driver: applies a pose (channels from anim.js) to the bones. Spine/neck/head/tail/ears by forward
// kinematics, legs by analytic 2-bone IK toward paw targets in dog space (root bone space), so feet stay planted.
// All bones have identity rest rotation, so channel angles are model-axis rotations.
import { THREE } from '../gfx/gfx.js';
import { smooth } from '../maths.js';

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
const _q = Q(), _q2 = Q(), _q3 = Q();
const _bw = V(), _bx = V(), _bq = Q();
const _a = V(), _b = V(), _c = V(), _d = V(), _t = V(), _p = V(), _x = V(), _y = V();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const LEGS = ['L', 'R', 'L', 'R']; // FL FR HL HR

const HIP = { r: 1, x: 0.04, sx: 0.4, sy: 0.1 }; // (the muscle over the hip: turn with the thigh, move outward, swell)
export class Rig {
  constructor(model, bones, pp = 0) {
    this.pp = pp;                                                         // (how much of a puppy: 1 = youngest, 0 = grown)
    this.hips = model.B.hipL === undefined ? null : [model.B.hipL, model.B.hipR];
    this.knees = model.B.kneeL === undefined ? null : [model.B.kneeL, model.B.kneeR];
    this.flanks = model.B.flankL === undefined ? null : [model.B.flankL, model.B.flankR];
    this.bones = bones; this.B = model.B; this.rest = model.rest; this.L = model.L;
    const n = this.bones.length;
    this.mm = Array.from({ length: n }, () => new THREE.Matrix4());   // model matrices
    this.parent = this.bones.map(b => b.parent && b.parent.isBone ? this.bones.indexOf(b.parent) : -1);
    this.restPos = this.bones.map(b => b.position.clone());
    const r = (k) => new THREE.Vector3(...this.rest[k]);
    // leg rest data
    this.legs = [0, 1, 2, 3].map(i => {
      const s = LEGS[i], front = i < 2;
      const names = front ? ['arm' + s, 'fore' + s, ...(this.B['carp' + s] === undefined ? [] : ['carp' + s]), 'paw' + s] : ['thigh' + s, 'shin' + s, 'meta' + s, 'pawH' + s];
      const P = names.map(r);
      const d0 = names.slice(0, -1).map((_, k) => P[k + 1].clone().sub(P[k]).normalize());
      const l = names.slice(0, -1).map((_, k) => P[k + 1].distanceTo(P[k]));
      return { front, names, idx: names.map(k => this.B[k]), P, d0, l, side: s === 'L' ? 1 : -1, basis: d0.map(d => restBasis(d, X)), bend: null, bendNow: V(), turn: null, turnNow: names.map(Q), solved: false };
    });
    this.spine = [[this.B.spine1, 0.3], [this.B.spine2, 0.35], [this.B.spine3, 0.35]];
    this.fangs = ['fangUL', 'fangUR', 'fangLL', 'fangLR'].map(k => this.B[k]).filter(i => i !== undefined);
    // the bones each leg hangs from: the legs are solved on these, and solving them leaves these alone
    const chain = new Set(); for (const R of this.legs) for (let i = this.parent[R.idx[0]]; i >= 0; i = this.parent[i]) chain.add(i);
    const all = this.bones.map((_, i) => i);
    this.trunk = all.filter(i => chain.has(i) || this.legs.some(R => R.idx[0] === i)); this.limbs = all.filter(i => !chain.has(i));
    this.ear = ['L', 'R'].map(s => ({ i0: this.B['ear' + s + '0'], i1: this.B['ear' + s + '1'], side: s === 'L' ? 1 : -1 }));
    this.earLay = [0, 0]; // (how far a long ear is turned out to lie on the floor)
    this.tail = []; for (let i = 0; i < model.L.NT; i++) this.tail.push(this.B['tail' + i]);
    this.eyes = ['L', 'R'].map((s, i) => ({ eye: this.B['eye' + s], up: this.B['lidU' + s], dn: this.B['lidD' + s], mid: this.B['lidM' + s], brow: this.B['brow' + s], e: model.L.eyes[i] }));
  }

  // model matrices for the given bones, all of them by default (parents first: creation order)
  fk(list = null) {
    const bs = this.bones, mm = this.mm, n = list ? list.length : bs.length;
    for (let k = 0; k < n; k++) {
      const i = list ? list[k] : k, b = bs[i], p = this.parent[i];
      _m.compose(b.position, b.quaternion, b.scale);
      if (b.unscale) { _m.premultiply(_m2.makeScale(1 / b.unscale.x, 1 / b.unscale.y, 1 / b.unscale.z)); b.matrix.copy(_m); b.matrixWorldNeedsUpdate = true; } // (the haunch swells, the shin and foot under it keep their size)
      if (p < 0) mm[i].copy(_m); else mulAffine(mm[p].elements, _m.elements, mm[i].elements);
    }
  }
  modelPos(i, out) { return out.setFromMatrixPosition(this.mm[i]); }
  modelQuat(i, out) { _m2.extractRotation(this.mm[i]); return out.setFromRotationMatrix(_m2); }

  // ---------------- apply a pose ----------------
  apply(P, S) {
    this.applyTrunk(P); this.applyFeatures(P);
    if (this.L.sculpt) this.applyLids(P);
    this.applyEars(P, S); this.applyTail(P, S); this.applyLegs(P);
  }
  // after apply(): the same pose with only the body's place, the neck, the head's pitch and the legs changed (floor contact)
  settle(P) { this.applyTrunk(P); this.applyLegs(P); }

  applyTrunk(P) {
    const bs = this.bones, B = this.B, rp = this.restPos;
    // pelvis
    const pel = bs[B.pelvis];
    pel.position.copy(rp[B.pelvis]).add(_t.set(P.px, P.py, P.pz));
    _e.set(-P.pitch, P.yaw, P.roll, 'YXZ'); pel.quaternion.setFromEuler(_e);
    // spine: arch (+ = hump), bend (+ = curve left), twist
    for (let k = 0; k < 3; k++) { const w = this.spine[k][1]; _e.set(P.arch * w, P.bend * w, P.twist * w, 'YXZ'); bs[this.spine[k][0]].quaternion.setFromEuler(_e); }
    // neck + head
    const ns1 = 0.5 - (P.neckS || 0);                                        // (neckS: less of the bend at the root of the neck, more half way up)
    _e.set(-P.neckP * ns1, P.neckY * 0.5, 0, 'YXZ'); bs[B.neck1].quaternion.setFromEuler(_e);
    _e.set(-P.neckP * (1 - ns1), P.neckY * 0.5, 0, 'YXZ'); bs[B.neck2].quaternion.setFromEuler(_e);
    const nx = 1 + (P.neckX || 0);                                       // (a neck reaching down to the floor gets longer)
    bs[B.neck2].position.copy(rp[B.neck2]).multiplyScalar(nx);
    bs[B.head].position.copy(rp[B.head]).multiplyScalar(nx).addScaledVector(_t.set(0, 0, 1), P.headPush || 0);
    _e.set(-P.headP, P.headY, P.headR, 'YXZ'); bs[B.head].quaternion.setFromEuler(_e);
    // scapulae (gait reach)
    _e.set(P.scapL, 0, 0, 'YXZ'); bs[B.scapL].quaternion.setFromEuler(_e);
    _e.set(P.scapR, 0, 0, 'YXZ'); bs[B.scapR].quaternion.setFromEuler(_e);
  }

  applyFeatures(P) {
    const bs = this.bones, B = this.B, rp = this.restPos;
    // breathing (leaf bones)
    const br = P.breath * (P.breathK || 1);
    bs[B.ribs].scale.set(1 + br * 0.035, 1 + br * 0.05, 1 + br * 0.02);
    bs[B.belly].scale.set(1 + br * 0.03, 1 + br * 0.045, 1);
    // jaw + tongue + nose
    // (sculpted dogs smile with parted lips)
    const smile = this.L.sculpt ? 0.06 * clamp01(P.lipUp || 0) * (1 - clamp01((P.jaw || 0) * 2)) : 0;
    _e.set((P.jaw + smile) * (this.L.jawK || 0.62), 0, 0, 'YXZ'); bs[B.jaw].quaternion.setFromEuler(_e);
    // The tongue lies on the jaw floor and rides with the jaw. It only slides out over the lower lip once the mouth
    // is open enough to let it through (a smile or a barely parted mouth keeps it inside: never poking through the
    // chin), and it only droops once it is past the lip.
    const T = this.L.tongue, jw = P.jaw || 0;
    const tOut = (P.tongue || 0) * Math.min(1, Math.max(0, (jw - 0.12) / 0.26));
    const lap = (P.lap || 0) * Math.min(1, Math.max(0, (jw - 0.08) / 0.2));
    // (out: it slides forward and rises onto the lower lip, then bends down over the lip's front edge)
    // (the root mostly tips up rather than rising, so it stays down on the floor of the mouth)
    const lift = T.lift || T.tt * 0.25, tilt = Math.atan2(lift * 0.65, T.tl * 0.6);
    bs[B.tongue0].position.copy(rp[B.tongue0]).add(_t.set(0, lift * (this.L.sculpt ? (0.62 * Math.sqrt(tOut) + 1.6 * tOut * (1 - tOut)) : 0.4 * tOut), (T.slide || T.tl * 0.52) * tOut));
    _e.set(-tilt * tOut + lap * 0.3, 0, 0, 'YXZ'); bs[B.tongue0].quaternion.setFromEuler(_e);
    // (once it is out past the lip it always lolls down over it a little: a tongue never sticks straight out)
    const dr = tOut * (this.L.sculpt ? 1.4 : 1.05) * Math.max(P.droop || 0, 0.6 - 0.6 * lap) * Math.min(1, tOut * 1.6);
    _e.set(dr * 0.55 - lap * 0.4, 0, 0, 'YXZ'); bs[B.tongue1].quaternion.setFromEuler(_e);
    if (B.tongue2 !== undefined) { _e.set(dr * 0.45 - lap * 0.3, 0, 0, 'YXZ'); bs[B.tongue2].quaternion.setFromEuler(_e); }
    // canines grow out of the gums only when the mouth is fairly open (no teeth in a smile, never a grimace)
    const tk = Math.min(1, Math.max(0, (jw - 0.3) / 0.3)), ts = 0.001 + tk * tk * (3 - 2 * tk);
    for (const i of this.fangs) bs[i].scale.setScalar(ts);
    const ns = 1 + P.sniff * 0.08; bs[B.nose].scale.set(ns, 1 - P.sniff * 0.04, 1);
    // mouth corners: smile pulls them up and back, a frown drops them; they follow the jaw a little
    // (a frown only droops the corners a little: the lips are split from the jaw there and must stay closed)
    const sR = this.L.sR, lu0 = (P.lipUp || 0), lu = (lu0 < 0 ? lu0 * 0.35 : lu0) - P.jaw * 0.25;
    const lipX = (P.lipW || 0) * 0.12 + (this.L.sculpt ? 0.10 * Math.max(0, lu) : 0), lipY = lu * sR * (this.L.sculpt ? 0.50 : 0.28), lipZ = -Math.abs(lu) * sR * 0.1 - P.jaw * sR * 0.1;
    bs[B.lipL].position.copy(rp[B.lipL]).add(_t.set(lipX * sR, lipY, lipZ));
    bs[B.lipR].position.copy(rp[B.lipR]).add(_t.set(-lipX * sR, lipY, lipZ));
    // face
    for (let k = 0; k < 2; k++) {
      const E = this.eyes[k], e = E.e, side = k ? -1 : 1;
      // gaze and eyelids are drawn by the eye shader (dog3d.js sets its uniforms from P)
      const bu = k ? P.browR : P.browL;
      bs[E.brow].position.copy(rp[E.brow]).add(_t.set(0, bu * this.L.re * 0.32, 0));
      bs[E.brow].quaternion.setFromAxisAngle(_y.fromArray(e.f), -side * P.browIn * 0.42);
    }
  }

  applyLegs(P) {
    const bs = this.bones, rp = this.restPos;
    this.fk(this.trunk); // the legs are solved (IK) in the frames of the bones they hang from
    // (sculpted dogs: a folded hind leg carries its thigh out beside the flank, the round haunch of a sitting dog)
    const tuck = (this.L.tuckIn || 0) / 0.55;                              // (a lying dog with wide haunches draws them in against its body)
    if (this.L.sculpt) for (let i = 2; i < 4; i++) {
      const l = P.legs[i], b = this.legs[i].idx[0], f = clamp01(((l.hk || 0) + Math.max(0, P.pitch) - 0.6) / 0.8), k = f * f * (3 - 2 * f) * clamp01(Math.cos(P.roll) * 2 - 1) * clamp01(l.flat ?? 1), h = this.L.withers, e = k * Math.min(0.55, 1 - clamp01(P.pitch / 0.6)); // (e: lying, not sitting)
      bs[b].position.copy(rp[b]).add(_t.set((i === 2 ? 1 : -1) * ((0.035 * k - 0.05 * e) * h - tuck * e), (0.03 * k + 0.02 * e - 0.02 * (k - e) * this.pp) * h, 0.05 * k * h)); 
      const sy = 1 - 0.35 * e; bs[b].scale.set(1 + 0.15 * k + 0.4 * e, sy, 1 + 1.0 * k + 0.2 * e);                                          // (lying, thigh and shin are a little shorter, so the knee stays back against the haunch)
      this.legs[i].fold = k; this.legs[i].rest = e; this.legs[i].spread = 0.5 * (k - e) * this.pp; this.legs[i].low = 2.4 * (k - e) * this.pp; // (at rest the knees fall outward)
      const shin = bs[this.legs[i].idx[1]], meta = this.legs[i].idx[2]; shin.matrixAutoUpdate = false; shin.unscale = bs[b].scale; this.legs[i].sy = sy;
      shin.position.copy(rp[this.legs[i].idx[1]]).multiplyScalar(sy); bs[meta].position.copy(rp[meta]).multiplyScalar(sy);
      this.mm[b].multiplyMatrices(this.mm[this.parent[b]], _m.compose(bs[b].position, bs[b].quaternion, bs[b].scale));
    }
    for (let i = 0; i < 4; i++) this.solveLeg(i, P.legs[i], P);
    // (the muscle over the hip turns half way with a folded thigh and swells, so the haunch is one broad oval)
    if (this.hips) for (let i = 2; i < 4; i++) {
      const b = bs[this.hips[i - 2]], k = this.legs[i].fold, e = this.legs[i].rest; b.quaternion.identity().slerp(bs[this.legs[i].idx[0]].quaternion, HIP.r * k);
      b.position.copy(rp[this.hips[i - 2]]).add(_t.set((i === 2 ? 1 : -1) * (HIP.x * k - 0.12 * e - tuck / this.L.withers * e), 0.03 * k, 0.03 * k + 0.08 * e).multiplyScalar(this.L.withers)); b.scale.set(1 + HIP.sx * k - 0.3 * e, 1 + HIP.sy * k, 1 + 0.3 * k);
    }
    // (lying, the flank in front of the thigh swells out beside it: hip and knee join in one round haunch, with no dip between)
    if (this.flanks) for (let i = 2; i < 4; i++) {
      const e = this.legs[i].rest || 0;
      bs[this.flanks[i - 2]].position.copy(rp[this.flanks[i - 2]]).add(_t.set((i === 2 ? 1 : -1) * (0.22 - 0.08 * this.pp) * e, 0, -0.06 * e).multiplyScalar(this.L.withers));
    }
    // (the skin round the knee turns half way between thigh and shin, so a folded knee stays round)
    if (this.knees) for (let i = 2; i < 4; i++) {
      const b = bs[this.knees[i - 2]], t = bs[this.legs[i].idx[0]], e = this.legs[i].rest || 0;
      b.quaternion.identity().slerp(bs[this.legs[i].idx[1]].quaternion, 0.5); b.matrixAutoUpdate = false; b.unscale = t.scale;
      b.position.copy(rp[this.knees[i - 2]]).multiplyScalar((this.legs[i].sy ?? 1) * (1 - 0.15 * e));
    }
    this.fk(this.limbs); // keep the other model matrices current (ground contact, anchors)
  }

  // Sculpted dogs have real eyelids: shells that turn about the line through the corners of the eye.
  // up 0 open .. 1 shut, down 0 .. 1 raised (a happy squint); returns the two turns in radians
  lidTurn(up, down) {
    const off = (1 - (this.L.lidOpen ?? 1)) * 0.5, lo = -0.80 + off + 1.24 * Math.pow(clamp01(down), 1.6) + 0.32 * clamp01(up) * clamp01(up) * (1 - clamp01(down)), hi = 1.0 - off;  // (shut and happy: the lids meet high, in a smiling arch; asleep they meet low)
    return [hi + (lo - 0.05 - hi) * Math.max(-0.12, Math.min(1, up)) - 1.0, lo + 0.80];
  }
  lidEdge(up, down) { return Math.sin(1.0 + this.lidTurn(up, down)[0]); }
  applyLids(P) {
    for (let k = 0; k < 2; k++) {
      const E = this.eyes[k], [u, d] = this.lidTurn((k ? P.lidUR : P.lidUL) - 0.14 * clamp01(P.browIn), k ? P.lidDR : P.lidDL);
      _x.fromArray(E.e.x);
      this.bones[E.up].quaternion.setFromAxisAngle(_x, -u); this.bones[E.dn].quaternion.setFromAxisAngle(_x, -d);
      // worried or sad: the lid slopes down toward the outer corner
      _q3.setFromAxisAngle(_y.fromArray(E.e.f), (k ? 1 : -1) * 0.62 * P.browIn); this.bones[E.up].quaternion.premultiply(_q3); this.bones[E.mid].quaternion.setFromAxisAngle(_x, -u * 0.5);
      _e.set(-P.eyeP, P.eyeY, 0, 'YXZ'); this.bones[E.eye].quaternion.setFromEuler(_e);
      // a shut eye lies level with the face around it: the dome of the ball is pressed in and the folds of the lid come forward
      const s = clamp01(((k ? P.lidUR : P.lidUL) - 0.25) / 0.5), shut = E.shut = s * s * (3 - 2 * s), flat = -0.08 - 0.54 * shut;
      for (const i of [E.up, E.mid, E.dn, E.eye]) this.bones[i].position.copy(this.restPos[i]).addScaledVector(_y.fromArray(E.e.f), this.L.re * (0.36 * shut - (i === E.eye ? 0.42 * shut + 0.08 * clamp01((k ? P.lidUR : P.lidUL) / 0.3) : 0)));
      // ball and lids are pressed flat toward the face (a stretch along the way the eye looks, on top of each bone's turn)
      const f = E.e.f; _m2.set(1 + flat * f[0] * f[0], flat * f[0] * f[1], flat * f[0] * f[2], 0, flat * f[1] * f[0], 1 + flat * f[1] * f[1], flat * f[1] * f[2], 0, flat * f[2] * f[0], flat * f[2] * f[1], 1 + flat * f[2] * f[2], 0, 0, 0, 0, 1);
      for (const i of [E.up, E.mid, E.dn, E.eye]) { const b = this.bones[i]; b.matrixAutoUpdate = false; b.matrix.makeRotationFromQuaternion(b.quaternion).premultiply(_m2).setPosition(b.position); b.matrixWorldNeedsUpdate = true; }
    }
  }

  applyEars(P, S) {
    const bs = this.bones, t = this.L.earType;
    const hang = !(t === 'prick' || t === 'tipped' || t === 'fold'), hk = this.L.sculpt ? 0.6 : 1;
    for (let k = 0; k < 2; k++) {
      const E = this.ear[k], s = E.side;
      const up = P.earUp + (k ? P.earR : P.earL);
      const sx = S ? S.ear[k].x : 0, sz = S ? S.ear[k].z : 0;
      let rx, rz, fold;
      if (hang) {
        // perk: lift outward/up + forward; down/back: tuck back against the head
        rx = (up > 0 ? -up * 0.35 * hk : -up * (this.L.sculpt ? 0.08 : 0.55)) + sx;
        rz = s * (up > 0 ? up * 0.55 * (this.L.sculpt ? 0.2 : 1) : up * 0.12) * hk + sz * s;
        fold = 0;
      } else {
        rx = (up > 0 ? up * 0.25 : up * 0.9) + sx;   // forward / pinned back
        rz = s * (up < 0 ? up * 0.55 : 0) + sz * s * 0.5;
        fold = P.earFold;
      }
      if (hang) rx += 0.4 * this.earLay[k]; // (an ear on the floor also sweeps back)
      _e.set(rx, 0, rz, 'YXZ'); bs[E.i0].quaternion.setFromEuler(_e);
      _e.set((hang ? sx * 0.8 : fold), 0, hang ? s * (sz * 0.8 + this.earLay[k]) : -s * fold * 0.15, 'YXZ'); bs[E.i1].quaternion.setFromEuler(_e);
    }
  }

  applyTail(P, S) {
    const bs = this.bones, n = this.tail.length, L = this.L;
    if (L.tailCurly) {
      // A curl is one closed, planar ring: every joint after the first turns by the same share of the curl about
      // the same local axis, so the coil keeps its shape whatever the pose does (poses and the collision pass only
      // turn it as a unit at the root). The axis is tilted from the side axis toward the tail's 'up', which lays the
      // ring over to one side of the back: from behind it reads as a loop lying on the back (coat on the outside,
      // the pale underside showing inside the loop), not as an upright column seen edge-on.
      if (!this._cax) {
        const td = _a.fromArray(L.tailDir).normalize(), side = _b.set(1, 0, 0), up = _c.crossVectors(side, td).normalize();
        this._cax = { side: side.clone(), up: up.clone() };
      }
      const sgn = P.tailSide < 0 ? -1 : 1, tilt = L.curlTilt ?? 0.75;
      _x.copy(this._cax.side).multiplyScalar(Math.cos(tilt)).addScaledVector(this._cax.up, -sgn * Math.sin(tilt)).normalize();
      const sx0 = S ? S.tail[0].x : 0, sy0 = S ? S.tail[0].y : 0;
      _e.set(P.tailUp + sx0, sy0 + 0.4 * P.tailSide, 0, 'XYZ'); bs[this.tail[0]].quaternion.setFromEuler(_e);
      // (joint 1 rises a little straight out of the rump first, so the closed curl sits on the hip, not in it; after
      // that the curl tightens toward the tip, so it reads as a spiral / snail curl rather than a flat closed ring)
      let wsum = 0; for (let i = 2; i < n; i++) wsum += 0.55 + 0.9 * (i - 2) / (n - 3);
      for (let i = 1; i < n; i++) {
        const k = i === 1 ? 0.15 : 0.85 * (0.55 + 0.9 * (i - 2) / (n - 3)) / wsum;
        bs[this.tail[i]].quaternion.setFromAxisAngle(_x, P.tailCurl * k);
      }
      return;
    }
    // Loose tails: lift / curl about the side axis, and the wag (and sideways lay) about the tail's own 'up' normal
    // (perpendicular to the tail, not the vertical): a hanging tail then sweeps side to side at its own height,
    // instead of swinging up and over the rump like a wiper.
    if (!this._tU) this._tU = _c.crossVectors(X, _a.fromArray(L.tailDir)).normalize().clone();
    for (let i = 0; i < n; i++) {
      const sx = S ? S.tail[i].x : 0, sy = S ? S.tail[i].y : 0;
      const rx = (i === 0 ? P.tailUp : P.tailCurl / (n - 1)) + sx, ry = (i === 0 ? 0 : P.tailSide / (n - 1)) + sy;
      _q.setFromAxisAngle(X, rx); _q2.setFromAxisAngle(this._tU, ry);
      bs[this.tail[i]].quaternion.multiplyQuaternions(_q, _q2);
    }
  }

  // once per frame, before the first apply(): how far a knee or an elbow may swing round in this frame
  frame(dt) {
    this.bendStep = dt > 0 ? 9 * dt : 0;
    for (const R of this.legs) if (R.solved) {
      (R.bend || (R.bend = V())).copy(R.bendNow);
      if (!R.turn) R.turn = R.idx.map(Q);
      for (let k = 0; k < R.turn.length; k++) R.turn[k].copy(R.turnNow[k]);
    }
  }

  // how high the top of front leg i is right under a point (0 when the point is not over it)
  overForeleg(i, p) {
    const n = this.legs[i].idx, a = this.modelPos(n[1], _a), b = this.modelPos(n[n.length - 1], _b), R = this.L.paw * 1.1;
    const dx = b.x - a.x, dz = b.z - a.z, t = clamp01(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)), d = Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
    return d < R * 1.6 ? (a.y + (b.y - a.y) * t + R) * smooth((1.6 - d / R) / 0.6) : 0;
  }

  // the two long bones of a leg from A toward goal, the middle joint on the pole's side. Fills _leg: joints K and G, the hinge,
  // the bend direction and the second bone's rotation (the first bone's is worked out once, when the leg has settled).
  reach(R, A, goal, pole, pq) {
    const sy = R.sy ?? 1, l1 = R.l[0] * sy, l2 = R.l[1] * sy, { K, G, pperp, dir } = _leg;
    const AT = _b.copy(goal).sub(A);
    let dist = AT.length();
    const dmax = (l1 + l2) * 0.999, dmin = Math.abs(l1 - l2) * 1.05 + 1e-4;
    if (dist > dmax) { AT.multiplyScalar(dmax / dist); dist = dmax; }
    if (dist < dmin) { AT.multiplyScalar(dmin / Math.max(dist, 1e-6)); dist = dmin; }
    dir.copy(AT).normalize();
    const ca = Math.max(-1, Math.min(1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)));
    const sa = Math.sqrt(1 - ca * ca);
    pperp.copy(pole).addScaledVector(dir, -pole.dot(dir));
    if (pperp.lengthSq() < 1e-8) pperp.set(0, 0, R.front ? -1 : 1);
    pperp.normalize();
    // knees and elbows swing round, they never flip: when the leg passes close to the line it bends along, the bend
    // direction could jump by half a turn from one frame to the next, so it only turns at a limited speed
    if (this.bendStep && R.bend) {
      const was = _bw.copy(R.bend).applyQuaternion(pq); was.addScaledVector(dir, -was.dot(dir));
      if (was.lengthSq() > 1e-4) {
        was.normalize(); const an = Math.atan2(_bx.crossVectors(was, pperp).dot(dir), was.dot(pperp));
        if (Math.abs(an) > this.bendStep) pperp.copy(was).applyAxisAngle(dir, Math.sign(an) * this.bendStep);
      }
    }
    K.copy(A).addScaledVector(dir, l1 * ca).addScaledVector(pperp, l1 * sa);
    G.copy(A).add(AT);
    // hinge: perpendicular to the leg plane, oriented like the body x axis
    _leg.hinge.crossVectors(pperp, dir).normalize();
    if (R.front) _leg.hinge.negate(); // (elbows point back, knees forward)
    basisRot(R.basis[1], _along.copy(G).sub(K).normalize(), _leg.hinge, _leg.q2);
  }

  // Analytic IK. target = wrist / ankle position in dog space. Front: arm->fore (elbow points back);
  // hind: thigh->shin to the hock (knee points forward), metatarsal set by leg.hk.
  solveLeg(i, leg, P) {
    const R = this.legs[i], bs = this.bones;
    const rootIdx = R.idx[0];
    const parentIdx = this.parent[rootIdx];
    const S = _leg, A = this.modelPos(rootIdx, _a), upright = Math.cos(P.roll), flat = leg.flat ?? 1;
    const T = _t.set(leg.x, leg.y, leg.z);
    // body frame (yaw/pitch/roll of the parent) for poles and hinge
    const pq = this.modelQuat(parentIdx, _q3);
    const pole = _p.set(R.side * (R.spread || 0), -0.25 + 0.2 * (R.rest || 0) - (R.low || 0), R.front ? -1 : 1).applyQuaternion(pq); if (R.front && leg.elb) pole.y -= 3 * leg.elb;
    if (leg.kx || leg.ky) pole.add(_hint.set(R.side * leg.kx, leg.ky, 0).applyQuaternion(pq)); // (a leg carried in the air says itself which way it bends)
    let goal = T;
    if (!R.front) {
      // hock position: ankle + rest metatarsal vector rotated by hk about the body side axis
      _c.copy(R.P[2]).sub(R.P[3]); // ankle -> hock (rest)
      _q.setFromAxisAngle(X, -(leg.hk || 0));
      goal = _d.copy(T).add(_c.applyQuaternion(_q).applyQuaternion(pq));
    }
    // a bent wrist bends over its whole length: half of the turn is taken above the paw, or the skin there would fold flat
    const wrist = R.front && R.idx.length > 3;
    this.reach(R, A, goal, pole, pq);
    if (wrist) for (let n = 0; n < 4; n++) {
      if (upright > 0.8) pole.x += 5 * R.side * Math.max(0, 0.075 - S.K.y / this.L.withers); // (an elbow that meets the floor slides outward along it, it does not go through)
      const paw = pawTurn(P.yaw, S.q2, flat, leg.pt, _q);
      _qw.copy(S.q2).slerp(paw, 0.5 * (1 - (leg.str || 0)) * smooth((S.q2.angleTo(paw) - 0.3) / 0.7));
      goal = _d.copy(T).sub(_c.copy(R.P[3]).sub(R.P[2]).applyQuaternion(_qw));
      this.reach(R, A, goal, pole, pq);
    }
    basisRot(R.basis[0], _along.copy(S.K).sub(A).normalize(), S.hinge, S.q1);
    R.solved = true; R.bendNow.copy(S.pperp).applyQuaternion(_bq.copy(pq).invert());
    bs[R.idx[0]].quaternion.copy(pq).invert().multiply(S.q1);
    bs[R.idx[1]].quaternion.copy(S.q1).invert().multiply(S.q2);
    let qlast = S.q2;
    if (!R.front) {
      basisRot(R.basis[2], _along.copy(T).sub(S.G).normalize(), S.hinge, _qm);
      bs[R.idx[2]].quaternion.copy(S.q2).invert().multiply(_qm);
      qlast = _qm;
    }
    pawTurn(P.yaw, qlast, flat, leg.pt, _q);
    if (wrist) { bs[R.idx[2]].quaternion.copy(S.q2).invert().multiply(_qw); qlast = _qw; }
    bs[R.idx[R.idx.length - 1]].quaternion.copy(qlast).invert().multiply(_q);
    // on its side or its back the legs are carried, not stood on: no joint may snap round faster than a limb can move
    const n = R.idx.length, now = R.turnNow;
    for (let k = 0; k < n; k++) {
      const q = bs[R.idx[k]].quaternion, last = k === n - 1;
      if (this.bendStep && R.turn && (last || upright < 0.9)) {
        const lim = this.bendStep * (last ? 2.2 : 1.8), an = R.turn[k].angleTo(q);
        if (an > lim) { _q2.copy(q); q.copy(R.turn[k]).slerp(_q2, lim / an); }
      }
      now[k].copy(q);
    }
  }
}

const _hint = new THREE.Vector3();
const _leg = { q1: Q(), q2: Q(), K: V(), G: V(), hinge: V(), pperp: V(), dir: V() }, _along = V(), _qw = Q(), _qm = Q();
// paw: flat on the ground (body yaw only) blended with following the lower leg, plus curl
function pawTurn(yaw, lower, flat, curl, out) { return out.setFromAxisAngle(Y, yaw).slerp(lower, 1 - flat).multiply(_q2.setFromAxisAngle(X, curl || 0)); }
// The rotation that takes a bone's rest direction d0 and hinge h0 to a direction d and hinge h: M1 * M0^T.
// restBasis gives M0^T, which never changes for a bone; basisRot does the rest.
const _m1 = new THREE.Matrix4(), _u1 = V(), _w1 = V();
function restBasis(d0, h0) {
  const h = h0.clone().addScaledVector(d0, -h0.dot(d0)).normalize();
  return new THREE.Matrix4().makeBasis(h, d0, V().crossVectors(h, d0)).transpose();
}
function basisRot(basis, d, h, out) {
  _u1.copy(h).addScaledVector(d, -h.dot(d)).normalize();
  _w1.crossVectors(_u1, d);
  return out.setFromRotationMatrix(_m1.makeBasis(_u1, d, _w1).multiply(basis));
}
// out = a * b for matrices whose last row is 0 0 0 1 (element arrays; out must be neither a nor b)
function mulAffine(a, b, out) {
  const a0 = a[0], a1 = a[1], a2 = a[2], a4 = a[4], a5 = a[5], a6 = a[6], a8 = a[8], a9 = a[9], a10 = a[10];
  for (let c = 0; c < 16; c += 4) {
    const x = b[c], y = b[c + 1], z = b[c + 2];
    out[c] = a0 * x + a4 * y + a8 * z; out[c + 1] = a1 * x + a5 * y + a9 * z; out[c + 2] = a2 * x + a6 * y + a10 * z;
  }
  out[12] += a[12]; out[13] += a[13]; out[14] += a[14]; // (the last row is already 0 0 0 1)
}
