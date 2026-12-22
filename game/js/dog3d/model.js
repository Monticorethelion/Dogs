// Builds one dog's geometry + skeleton from params3(): a single smooth skinned body (signed-distance modelled, so
// legs/neck/head flow into the torso without seams) plus ears, tail, jaw, mouth, tongue, eyelids, brows and nose in
// the SAME geometry (one draw call, all skinned to the same skeleton), and a separate eye mesh (glossy, textured)
// and highlight mesh. Built in "size-1" units, then scaled by D.sc into metres. All bones have identity rest
// rotation, so pose rotations are plain model-axis rotations (x = pitch, y = yaw, z = roll; dog faces +Z, left = +X).
import { THREE } from '../gfx/gfx.js';
import { SDF } from './sdf.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mirror = (p, side) => [p[0] * side, p[1], p[2]];

export const SIDES = [1, -1]; // L (+X), R (-X)
export const TAIL_NT = 8; // tail bones

export function buildModel(D) {
  const t0 = performance.now();
  const lod = D.lod || 0;
  const pp = D.pp, sen = D.sen, look = D.look;
  const pal = D.pal;

  // ---------------- layout (size-1 units) ----------------
  const L = { earType: D.earType };
  const legF = D.legF, cRy = D.chestRy, cRx = D.chestRx, cRz = 0.145 * (1 + 0.08 * pp);
  const rRy = D.rumpRy, rRx = D.rumpRx, rRz = 0.118 * (1 + 0.05 * pp);
  const body = D.body;
  const yc = legF + cRy, zC = body / 2, zR = -body / 2;
  const yR = legF * 0.97 + rRy * 0.93;
  L.yc = yc; L.zC = zC; L.zR = zR; L.yR = yR; L.cRy = cRy; L.cRx = cRx; L.cRz = cRz; L.rRy = rRy; L.rRx = rRx; L.rRz = rRz;
  const neckA = (0.86 + 0.22 * pp - 0.12 * sen) * (D.build === 'stocky' ? 0.9 : 1);
  const nDir = [0, Math.sin(neckA), Math.cos(neckA)];
  const N0 = [0, yc + cRy * 0.42, zC + cRz * 0.42];
  const N1 = add(N0, mul(nDir, D.neckLen));
  const Nm = add(N0, mul(nDir, D.neckLen * 0.5));
  const hR = D.headR;
  const Hc = add(N1, [0, hR * 0.3, hR * 0.38]);
  const flat = D.snout === 'flat';
  const sR = D.snoutR;
  const Mb = add(Hc, [0, -hR * (flat ? 0.26 : 0.3), hR * (flat ? 0.62 : 0.5)]);
  const Mt = [0, Mb[1] - D.snoutLen * 0.12 * (D.snout === 'long' ? 1 : 0.5), Hc[2] + hR * (flat ? 0.78 : 0.72) + D.snoutLen * (flat ? 0.3 : 0.85)];
  const J = add(Hc, [0, -hR * 0.52, hR * 0.12]);
  L.N0 = N0; L.N1 = N1; L.Hc = Hc; L.hR = hR; L.Mb = Mb; L.Mt = Mt; L.J = J; L.nDir = nDir; L.sR = sR;

  // legs
  const xF = cRx * 0.56, xH = rRx * 0.6;
  const pw = D.paw, lr = D.legR;
  // Narrow-chested dogs with big paws: left and right paws must not touch (the smooth union would web them into one
  // surface that tears into a blade when a paw lifts). Splay the lower legs a little and slim the paws just enough.
  const PAW_CLEAR = 0.0205; // half the paw blend radius + a small gap (model units)
  const needF = Math.max(0, pw * 0.92 + PAW_CLEAR - xF * 1.02), needH = Math.max(0, pw * 0.9 + PAW_CLEAR - xH * 1.04);
  const pwxF = 1 - needF * 0.4 / (pw * 0.92), pwxH = 1 - needH * 0.4 / (pw * 0.9);
  L.pawX = [pwxF, pwxH];
  const front = SIDES.map(s => {
    const S = [xF * s, yc - cRy * 0.2, zC + cRz * 0.05];
    const xw = xF * 1.02 + needF * 0.6;
    const E = [(xF * 1.02 + needF * 0.3) * s, legF + lr * 0.4, zC - cRz * 0.22];
    const W = [xw * s, pw * 0.85, zC + cRz * 0.02];
    const Pc = [xw * s, pw * 0.5, W[2] + pw * 0.5];
    const Sc = [xF * s * 0.55, yc + cRy * 0.45, zC - cRz * 0.12];
    return { S, E, W, Pc, Sc };
  });
  const hind = SIDES.map(s => {
    const H = [xH * s, yR - rRy * 0.2, zR + rRz * 0.05];
    const hl = H[1];
    const K = [xH * s * 1.04, H[1] - hl * 0.4, H[2] + hl * 0.2];
    const Hk = [xH * s * 1.04, hl * 0.3, H[2] - hl * 0.16];
    const xa = xH * 1.04 + needH * 0.6;
    Hk[0] = (xH * 1.04 + needH * 0.3) * s;
    const A = [xa * s, pw * 0.85, Hk[2] + hl * 0.04];
    const Pc = [xa * s, pw * 0.5, A[2] + pw * 0.45];
    return { H, K, Hk, A, Pc };
  });
  L.front = front; L.hind = hind;
  const Tb = [0, yR + rRy * 0.5, zR - rRz * 0.82];
  L.Tb = Tb;

  // ---------------- bones ----------------
  const bones = [], B = {}, rest = {};   // bones = definitions { name, parent }; THREE.Bones are made per dog (makeBones)
  function bone(name, parent, pos) {
    B[name] = bones.length; bones.push({ name, parent }); rest[name] = pos.slice();
    return B[name];
  }
  bone('root', null, [0, 0, 0]);
  bone('pelvis', 'root', [0, yR + 0.01, zR + 0.03]);
  bone('spine1', 'pelvis', [0, lerp(yR, yc, 0.33) + 0.012, lerp(zR, zC, 0.33)]);
  bone('belly', 'spine1', rest.spine1);
  bone('spine2', 'spine1', [0, lerp(yR, yc, 0.66) + 0.012, lerp(zR, zC, 0.66)]);
  bone('ribs', 'spine2', [0, yc, lerp(zR, zC, 0.75)]);
  bone('spine3', 'spine2', [0, yc + 0.01, zC]);
  bone('neck1', 'spine3', N0);
  bone('neck2', 'neck1', Nm);
  bone('head', 'neck2', N1);
  bone('jaw', 'head', J);
  bone('nose', 'head', Mt);
  // mouth: the upper lips (flews) run from under the nose back to the corners; corner bones let it smile / droop
  const mLen = Math.max(sR * 0.45, (Mt[2] - Mb[2]) * 0.62);
  const lipY = Mt[1] - sR * (flat ? 0.5 : 0.55);
  L.lipY = lipY; L.jawK = flat ? 1.0 : 0.72; // short jaws swing further to show the mouth
  // the corners sit a little higher than the front of the lips: a shut mouth is a soft upturned smile line, never a frown
  const lipC = SIDES.map(s => [s * sR * (flat ? 0.98 : 0.84), lipY + sR * (flat ? 0.3 : 0.2), Mt[2] - mLen - sR * 0.05]);
  bone('lipL', 'head', lipC[0]); bone('lipR', 'head', lipC[1]);
  for (const [i, s] of SIDES.entries()) {
    const n = i ? 'R' : 'L';
    const f = front[i];
    bone('scap' + n, 'spine3', f.Sc);
    bone('arm' + n, 'scap' + n, f.S);
    bone('fore' + n, 'arm' + n, f.E);
    bone('paw' + n, 'fore' + n, f.W);
    const h = hind[i];
    bone('thigh' + n, 'pelvis', h.H);
    bone('shin' + n, 'thigh' + n, h.K);
    bone('meta' + n, 'shin' + n, h.Hk);
    bone('pawH' + n, 'meta' + n, h.A);
  }
  // tail chain
  const NT = TAIL_NT;
  const tailDir = norm([0, 0.45, -1]);
  const tLen = D.tailLen;
  for (let i = 0; i < NT; i++) bone('tail' + i, i ? 'tail' + (i - 1) : 'pelvis', add(Tb, mul(tailDir, tLen * i / NT)));
  L.tailDir = tailDir; L.tLen = tLen; L.NT = NT;

  // ---------------- SDF body ----------------
  const S = new SDF();
  const curl = look.curly ? 0.0065 : 0, curlF = 190;
  const kT = 0.09; // torso blend
  // torso
  S.ell([0, yR, zR], [rRx, rRy, rRz], { k: kT, tag: 'rump', bones: [B.pelvis], curl, curlF });
  S.ell([0, lerp(yR, yc, 0.5) + 0.004, (zR + zC) / 2], [(rRx + cRx) / 2 * 0.9, (rRy + cRy) / 2 * 0.88, Math.max(0.06, (zC - zR) * 0.42)], { k: kT, tag: 'waist', bones: [B.belly], curl, curlF });
  S.ell([0, yc, zC], [cRx, cRy, cRz], { k: kT, tag: 'chest', bones: [B.ribs], curl, curlF });
  S.ell([0, yc - cRy * 0.05, zC + cRz * 0.5], [cRx * 0.8, cRy * 0.82, cRz * 0.62], { k: 0.05, tag: 'brisket', bones: [B.spine3], curl, curlF });
  // a stub tail is part of the body surface itself (smooth-blended into the rump, so no rim or knob), skinned from
  // the pelvis out to the first tail bone so it still wiggles with the wag
  if (D.tailType === 'stub') S.cone(sub(Tb, mul(tailDir, D.tailLen * 0.35)), add(Tb, mul(tailDir, D.tailLen * 0.75)), D.tailR0 * 1.1, D.tailR0 * 0.85,
    { k: 0.04, tag: 'rump', bones: [B.pelvis, B.tail0], t0: 0.35, t1: 0.95, curl: look.curly ? 0.0065 : 0.003, curlF: 160 });
  if (look.fluffBum) S.ell([0, yR + 0.005, zR - rRz * 0.55], [rRx * 0.85, rRy * 0.8, rRz * 0.55], { k: 0.04, tag: 'rump', bones: [B.pelvis], curl: 0.004, curlF: 150 });
  // neck
  const nR = D.neckR;
  S.cone(N0, Nm, nR * 1.12, nR * 0.98, { k: 0.06, tag: 'neck', bones: [B.neck1, B.neck2], t0: 0.4, t1: 1.4, curl, curlF });
  S.cone(Nm, N1, nR * 1.02, nR * 0.92, { k: 0.05, tag: 'neck', bones: [B.neck2, B.head], t0: 0.45, t1: 1.3, curl, curlF });
  if (look.ruff) {
    // sheepdog mane: a full ruff round the neck flowing down over the chest
    const rk = look.ruffK || 1;
    S.ell(add(N0, mul(nDir, D.neckLen * 0.3)), [nR * 2.0 * rk, nR * 1.9 * rk, nR * 1.65 * rk], { k: 0.05, tag: 'ruff', bones: [B.neck1], curl: 0.007, curlF: 130, rot: [-(Math.PI / 2 - neckA) * 0.6, 0, 0] });
    S.ell([0, yc + cRy * 0.05, zC + cRz * 0.75], [cRx * 0.85 * rk, cRy * 0.95 * rk, cRz * 0.7], { k: 0.05, tag: 'ruff', bones: [B.spine3], curl: 0.008, curlF: 120 });
  }
  if (look.mane) S.ell([0, yc + cRy * 0.12, zC + cRz * 0.1], [cRx * 1.12, cRy * 1.1, cRz * 1.15], { k: 0.04, tag: 'chest', bones: [B.ribs], curl: 0.01, curlF: 140 });
  if (D.fur === 'plush') S.ell(add(N0, mul(nDir, D.neckLen * 0.15)), [nR * 1.45, nR * 1.4, nR * 1.35], { k: 0.05, tag: 'ruff', bones: [B.neck1], curl: 0.003, curlF: 170 });
  // head
  const hw = look.headW || (D.breed === 'pug' ? 1.1 : D.breed === 'poodle' ? 0.92 : 1);
  S.ell(Hc, [hR * hw, hR * 0.93, hR * 0.98], { k: 0.04, tag: 'head', bones: [B.head], curl: curl * 0.5, curlF });
  const chF = 0.5 + 0.08 * (look.cheekFluff || 0);
  for (const s of SIDES) S.ell([hR * 0.44 * s * hw, Hc[1] - hR * 0.36, Hc[2] + hR * 0.3], [hR * chF, hR * 0.44, hR * 0.46], { k: 0.05, tag: 'cheek', bones: [B.head] });
  if (look.cheekFluff) for (const s of SIDES) for (let i = 0; i < 3; i++) {
    const a = -0.4 - i * 0.45;
    S.ell([s * hR * (0.82 + 0.1 * look.cheekFluff), Hc[1] - hR * 0.25 + Math.sin(a) * hR * 0.32, Hc[2] - hR * 0.05 + Math.cos(a) * hR * 0.1],
      [hR * 0.2, hR * 0.15, hR * 0.22], { k: 0.025, tag: 'cheek', bones: [B.head], rot: [0, 0, s * 0.6] });
  }
  // muzzle (upper) + stop
  S.cone(Mb, Mt, sR * (flat ? 1.12 : 1.18), sR * (flat ? 1.0 : 0.9), { k: flat ? 0.03 : 0.045, tag: 'muzzle', bones: [B.head] });
  if (flat) S.ell(add(Mt, [0, -sR * 0.1, -sR * 0.2]), [sR * 1.25, sR * 0.85, sR * 0.7], { k: 0.02, tag: 'muzzle', bones: [B.head] });
  // flews: soft puffy upper lips, a small notch between them under the nose; their dark underside is the mouth line
  const flewsF = SIDES.map(s => [s * sR * 0.3, lipY + sR * 0.12, Mt[2] + sR * (flat ? 0.45 : 0.38)]);
  for (const [i, s] of SIDES.entries()) {
    const fr = flewsF[i];
    S.cone(fr, lipC[i], sR * (flat ? 0.5 : 0.48), sR * 0.3, { k: 0.035, tag: 'muzzle', bones: [B.head, B[i ? 'lipR' : 'lipL']], t0: 0.3, t1: 1.05 });
  }
  // mouth line: along the underside of the flews, corner to corner (found BEFORE the lower jaw joins the field)
  S._prep(0.012);
  const lipPts = SIDES.map((s, i) => {
    const pts = [], NL = 7, fr = flewsF[i], lc = lipC[i];
    for (let k = 0; k <= NL; k++) {
      const u = k / NL;
      const A = u < 0.2 ? lerpv([0, fr[1], fr[2] + sR * 0.05], fr, u / 0.2) : lerpv(fr, lc, (u - 0.2) / 0.8 * 1.02);
      const dir = norm([s * 0.25 * u, -1, 0.35 * (1 - u)]);
      const q = S.surfaceFrom(A, dir, sR * 1.1);
      pts.push(add(q, mul(dir, -sR * 0.03)));
    }
    // a soft smile: from the middle of the lip back to the corner the line never sags below a gently rising curve
    // (where it would, it is lifted onto the side of the flews), so a shut mouth never reads as a frown, from any angle
    const y0 = pts[0][1];
    for (let k = 2; k <= NL; k++) {
      const u = k / NL, yS = y0 + sR * (flat ? 0.4 : 0.34) * u * u;
      if (pts[k][1] >= yS) continue;
      // first exit from the muzzle going sideways (not the outermost hit); where the lifted line would leave the muzzle
      // for a wide cheek it is lifted less, so the line always hugs the lips
      const z = pts[k][2], lim = Math.abs(pts[k][0]) + sR * 0.18;
      const exitX = (y) => {
        let x = 0, st = sR * 0.02;
        while (x < sR * 3 && S.sample(s * x, y, z) < 0) x += st;
        for (let r = 0; r < 6; r++) { st *= 0.5; x += S.sample(s * x, y, z) < 0 ? st : -st; }
        return x;
      };
      let lo = pts[k][1], hi = yS, y = yS, x = exitX(y);
      if (x > lim) { for (let r = 0; r < 5; r++) { y = (lo + hi) / 2; x = exitX(y); if (x > lim) hi = y; else lo = y; } y = lo; x = exitX(y); }
      if (y > pts[k][1] + 1e-6 && x <= lim) pts[k] = [s * (x - sR * 0.03), y, z];
    }
    return pts;
  });
  // mouth-line height as a function of z (both sides averaged), and the corners where the lips part
  const lineZ = lipPts[0].map((p, k) => [(p[2] + lipPts[1][k][2]) / 2, (p[1] + lipPts[1][k][1]) / 2]);
  const zFront = lineZ[0][0], zCorner = lineZ[lineZ.length - 1][0];
  const lineYAt = (z) => {
    if (z >= lineZ[0][0]) return lineZ[0][1];
    for (let k = 1; k < lineZ.length; k++) if (z >= lineZ[k][0]) { const [z0, y0] = lineZ[k - 1], [z1, y1] = lineZ[k]; return lerp(y1, y0, (z - z1) / ((z0 - z1) || 1)); }
    return lineZ[lineZ.length - 1][1];
  };
  L.lineFront = [0, lineZ[0][1], zFront]; L.zCorner = zCorner;
  // jaw share of a point below the mouth line (skin, and the mouth cavity next to it, use the same weights)
  const jawWp = (x, y, z) => {
    const zBack = J[2] - hR * 0.25;
    if (z < zBack || y > Hc[1]) return 0;
    const ly = lineYAt(z); if (y >= ly) return 0;
    // the whole underside of the head in front of the jaw hinge rides on the jaw (chin, lower cheeks, the skin of
    // the throat up to the hinge); behind it the skin stretches toward the neck
    const along = sm((z - zBack) / (Math.max(hR * 0.2, Math.min(zCorner, J[2] + hR * 0.15) - zBack)));
    const below = sm((y - (J[1] - hR * 1.15)) / (hR * 0.35));
    const side = sm((hR * 0.95 - Math.abs(x)) / (hR * 0.3));
    // near the lip corners the lower lip opens less (a soft almond-shaped mouth, no square corners)
    const taper = lerp(0.3 + 0.7 * sm((z - zCorner) / (0.5 * (zFront - zCorner))), 1, sm((ly - y) / (sR * 0.9)));
    return along * below * side * taper; // (no extra fade at the line: the lower lip edge moves as one, no spikes)
  };
  // lower jaw (mandible): a soft tapered wedge under the muzzle, split from the upper lip along the mouth line after
  // meshing and skinned to the jaw bone, so the mouth really opens (bark, yawn, pant) and the muzzle keeps its shape
  {
    const yF = lineYAt(zFront - sR * 0.3), yB = lineYAt(zCorner);
    // (a soft, tucked-in chin: shallow and set back a little under the upper lip, so a shut mouth reads as a gentle
    // smile line over a small chin, never a hanging jowl or a strap under the muzzle)
    const rf = sR * (flat ? 0.56 : 0.52), rb = sR * (flat ? 0.84 : 0.78);
    const jf = [0, yF - rf * 0.82, zFront - sR * (flat ? 0.36 : 0.38) - rf * 0.3];
    const jb = [0, Math.min(yB, J[1] + sR * 0.6) - rb * 0.75, Math.min(zCorner - sR * 0.2, lerp(J[2], zCorner, 0.45))];
    S.cone(jb, jf, rb, rf, { k: 0.05, tag: 'chin', bones: [B.jaw] });
    L.jawF = jf;
  }
  // brow ridge
  for (const s of SIDES) S.ell([hR * 0.36 * s, Hc[1] + hR * 0.22, Hc[2] + hR * 0.62], [hR * 0.3, hR * 0.16, hR * 0.22], { k: 0.04, tag: 'head', bones: [B.head] });
  if (look.topknot) {
    S.ell([0, Hc[1] + hR * 0.72, Hc[2] - hR * 0.05], [hR * 0.86, hR * 0.72, hR * 0.88], { k: 0.04, tag: 'topknot', bones: [B.head], curl: 0.012, curlF: 120 });
    S.ell([0, Hc[1] + hR * 1.12, Hc[2] - hR * 0.12], [hR * 0.55, hR * 0.42, hR * 0.55], { k: 0.05, tag: 'topknot', bones: [B.head], curl: 0.012, curlF: 120 });
  }
  // front legs
  for (const [i, s] of SIDES.entries()) {
    const n = i ? 'R' : 'L', f = front[i];
    S.cone(f.Sc, f.S, lr * 1.5, lr * 1.45, { k: 0.05, tag: 'shoulder', bones: [B['scap' + n], B['arm' + n]], t0: 0.3, t1: 1.2, curl, curlF });
    const lc = look.poms ? 0 : curl, lk = look.poms ? 0.8 : 1; // poodle clip: shaved slim legs between body and pompoms
    S.cone(f.S, f.E, lr * 1.4 * lk, lr * 1.05 * lk, { k: 0.04, tag: 'legF', bones: [B['arm' + n], B['fore' + n]], t0: 0.55, t1: 1.45, curl: lc, curlF });
    S.cone(f.E, f.W, lr * 1.02 * lk, lr * 0.88 * lk, { k: 0.03, tag: 'legF', bones: [B['fore' + n], B['paw' + n]], t0: 0.6, t1: 1.4, curl: lc, curlF });
    const qF = L.pawX[0];
    S.ell(f.Pc, [pw * 0.92 * qF, pw * 0.58, pw * 1.12], { k: 0.025, tag: 'paw', bones: [B['paw' + n]], curl: look.poms ? 0 : curl, curlF });
    for (let t = -1; t <= 1; t++) S.ell(add(f.Pc, [t * pw * 0.42 * qF, -pw * 0.1, pw * 0.78 - Math.abs(t) * pw * 0.12]), [pw * 0.33 * qF, pw * 0.36, pw * 0.34], { k: 0.012, tag: 'toe', bones: [B['paw' + n]] });
    if (D.fur === 'long') S.ell(add(lerpv(f.E, f.W, 0.3), [0, 0, -lr * 1.2]), [lr * 0.7, lr * 2.3, lr * 1.05], { k: 0.03, tag: 'feather', bones: [B['fore' + n]], rot: [0.2, 0, 0], curl: 0.003, curlF: 160 });
    if (look.poms) S.ell(lerpv(f.E, f.W, 0.72), [lr * 1.75, lr * 1.6, lr * 1.75], { k: 0.015, tag: 'pom', bones: [B['fore' + n]], curl: 0.011, curlF: 140 });
  }
  // hind legs
  for (const [i, s] of SIDES.entries()) {
    const n = i ? 'R' : 'L', h = hind[i];
    const thc = lerpv(h.H, h.K, 0.42);
    const ang = Math.atan2(h.K[2] - h.H[2], h.H[1] - h.K[1]);
    S.ell(thc, [lr * 1.62 * (D.fur === 'long' ? 1.12 : 1), len(sub(h.K, h.H)) * 0.72, lr * 2.05], { k: 0.05, tag: 'thigh', bones: [B['thigh' + n]], rot: [-ang, 0, 0], curl, curlF });
    const lc = look.poms ? 0 : curl, lk = look.poms ? 0.82 : 1;
    S.cone(h.K, h.Hk, lr * 1.12 * lk, lr * 0.82 * lk, { k: 0.035, tag: 'legH', bones: [B['shin' + n], B['meta' + n]], t0: 0.6, t1: 1.4, curl: lc, curlF });
    S.cone(h.Hk, h.A, lr * 0.8 * lk, lr * 0.82 * lk, { k: 0.025, tag: 'legH', bones: [B['meta' + n], B['pawH' + n]], t0: 0.6, t1: 1.4, curl: lc, curlF });
    const qH = L.pawX[1];
    S.ell(h.Pc, [pw * 0.9 * qH, pw * 0.56, pw * 1.08], { k: 0.025, tag: 'paw', bones: [B['pawH' + n]], curl: look.poms ? 0 : curl, curlF });
    for (let t = -1; t <= 1; t++) S.ell(add(h.Pc, [t * pw * 0.4 * qH, -pw * 0.1, pw * 0.74 - Math.abs(t) * pw * 0.12]), [pw * 0.32 * qH, pw * 0.34, pw * 0.33], { k: 0.012, tag: 'toe', bones: [B['pawH' + n]] });
    if (look.poms) S.ell(lerpv(h.Hk, h.A, 0.55), [lr * 1.7, lr * 1.55, lr * 1.7], { k: 0.015, tag: 'pom', bones: [B['meta' + n]], curl: 0.011, curlF: 140 });
  }

  // extents -> grid
  const M = S.mesh((lod ? 58 : 72) * (look.resK || 1)); // resK trims busy breeds (ruffs, feathering) to the triangle budget
  const h = S.h;
  const tMesh = performance.now();

  // ---------------- geometry assembly ----------------
  const G = { pos: [], nrm: [], col: [], colB: [], si: [], sw: [], aux: [], idx: [] };
  const vcount = () => G.pos.length / 3;
  // c = colour; cB / a = second colour and a smooth field: the shader shows cB where a > 0.5 (crisp, fur-fuzzed
  // pattern edges that do not follow the triangles)
  function pushV(p, n, c, bonesW, aux = 0, cB = null, a = 0) {
    G.pos.push(p[0], p[1], p[2]); G.nrm.push(n[0], n[1], n[2]); G.col.push(lin(c[0]), lin(c[1]), lin(c[2])); G.aux.push(aux);
    const b2 = cB || c; G.colB.push(lin(b2[0]), lin(b2[1]), lin(b2[2]), a);
    const b = bonesW;
    for (let i = 0; i < 4; i++) { G.si.push(b[i] ? b[i][0] : 0); G.sw.push(b[i] ? b[i][1] : 0); }
  }

  // --- colour helpers ---
  const torsoY = (z) => lerp(yR, yc, sm((z - zR) / (zC - zR)));
  const torsoRy = (z) => lerp(rRy, cRy, sm((z - zR) / (zC - zR)));
  const eyeY = Hc[1] + hR * 0.18;
  const segDist = (p, a, b) => { const ab = sub(b, a); const t = clamp(dot(sub(p, a), ab) / (dot(ab, ab) || 1), 0, 1); return len(sub(p, add(a, mul(ab, t)))); };
  const fd = [0, -nDir[2], nDir[1]]; // neck forward-down normal
  const fdn = [0, -fd[1] * -1, -fd[2] * -1];
  // pattern fields are wide linear ramps (several triangles across) centred where a crisp edge should be; the
  // shader thresholds the interpolated field, so edges are smooth curves instead of triangle stair-steps
  const RW = h * 2.6;
  const ed = (x, w) => clamp(0.5 + (x - w * 0.5) / Math.max(w, RW), 0, 1);
  const masks = (p, n, tag) => {
    const [x, y, z] = p, ax = Math.abs(x);
    const torso = tag === 'rump' || tag === 'waist' || tag === 'chest' || tag === 'brisket';
    const legs = tag === 'legF' || tag === 'legH' || tag === 'paw' || tag === 'toe' || tag === 'feather' || tag === 'pom' || tag === 'thigh' || tag === 'shoulder';
    const headish = tag === 'head' || tag === 'cheek' || tag === 'muzzle' || tag === 'topknot' || tag === 'chin';
    const m = {};
    m.belly = torso ? ed((torsoY(z) - y) / torsoRy(z) - 0.3, 0.5) : 0;
    const dm = segDist(p, Mb, Mt) - sR * (flat ? 1.05 : 0.95);
    m.muzzle = headish ? ed(-dm + sR * 0.42, sR * 0.5) * ed(z - (Mb[2] - sR * 0.6), sR * 0.6) : 0;
    if (headish) { // the flews belong to the muzzle patch too
      const dl = Math.min(segDist(p, flewsF[0], lipC[0]), segDist(p, flewsF[1], lipC[1])) - sR * 0.4;
      m.muzzle = Math.max(m.muzzle, ed(-dl + sR * 0.5, sR * 0.4));
    }
    if (tag === 'chin') m.muzzle = Math.max(m.muzzle, 0.85);
    m.cheekLow = headish ? ed(Hc[1] - hR * 0.12 - y, hR * 0.25) * ed(z - Hc[2] + hR * 0.2, hR * 0.3) : 0;
    const neckRel = dot(sub(p, N0), fdn);
    m.throat = tag === 'neck' || tag === 'ruff' ? ed(neckRel + nR * 0.25, nR * 0.6) : 0;
    m.bib = (tag === 'brisket' || tag === 'chest' || tag === 'neck' || tag === 'ruff' || tag === 'shoulder') ? ed(z - zC + cRz * 0.05, cRz * 0.55) * ed(N0[1] + nR - y, cRy * 0.8) * ed(cRx * 0.75 - ax + cRx * 0.09, cRx * 0.45) : 0;
    m.bib = Math.max(m.bib, m.throat * 0.95);
    m.socks = legs ? ed(legF * 0.42 + pw - y, legF * 0.22 + 0.015) : 0;
    m.socksHigh = legs ? ed(legF * 0.85 + pw - y, legF * 0.2 + 0.01) : 0;
    m.blaze = headish ? ed(hR * (0.17 + 0.12 * sm((eyeY - y) / hR)) - ax, hR * 0.06) * ed(z - Hc[2] - hR * 0.1, hR * 0.25) * ed(Hc[1] + hR * 1.0 - y, hR * 0.2) : 0;
    const es = [hR * 0.3, eyeY + hR * 0.3, Hc[2] + hR * 0.78];
    m.browSpot = headish ? ed(hR * 0.12 - len(sub([ax, y, z], es)), hR * 0.05) : 0;
    m.collar = tag === 'neck' || tag === 'ruff' ? ed(dot(sub(p, N0), nDir) + nR, 0.02) * ed(D.neckLen * 0.7 - dot(sub(p, N0), nDir), 0.03) : 0;
    m.saddle = torso ? sm(((y - torsoY(z)) / torsoRy(z) + 0.05) / 0.3) * sm((zC - z) / 0.04) : 0;
    // husky style face: white below the eye line, dark cap above, with goggles and a dark peak between the eyes
    if (headish) {
      const capLine = eyeY + hR * 0.08;
      const above = ed(y - capLine, hR * 0.12);
      const goggle = ed(hR * 0.26 - len(sub([ax, y, z], [hR * 0.4, eyeY, Hc[2] + hR * 0.7])), hR * 0.1);
      const peak = ed(hR * 0.09 - ax, hR * 0.05) * ed(y - eyeY + hR * 0.15, hR * 0.1);
      m.face = clamp((1 - above) * (1 - peak) + goggle * (1 - peak), 0, 1) * ed(z - Hc[2] + hR * 0.25, hR * 0.3);
    } else m.face = 0;
    m.eyeArea = headish ? sm((hR * 0.34 - len(sub([ax, y, z], [hR * 0.4, eyeY, Hc[2] + hR * 0.7]))) / (hR * 0.12)) : 0;
    return m;
  };

  // coat colour at a point: returns colour A (field below 0.5); coatOut.b = colour B, coatOut.a = field
  const coatOut = { b: null, a: 0 };
  const headish = (tag) => tag === 'head' || tag === 'cheek' || tag === 'muzzle' || tag === 'topknot' || tag === 'chin';
  function coat(p, n, tag) {
    const m = masks(p, n, tag);
    let a = 0, soft = 0, sad = 0, light = 0;
    const pat = D.pattern, br = D.breed;
    switch (pat) {
      case 'socks': a = Math.max(m.socks, m.bib); break;
      case 'chest': a = Math.max(m.bib, m.socks * m.socks); break;
      case 'blaze': a = Math.max(m.muzzle, m.blaze, m.bib, m.belly, m.socksHigh, m.cheekLow * m.muzzle); break;
      case 'mask':
        if (br === 'pug') {
          // a rounded black muzzle mask reaching up between the eyes
          // front-view shape (x, y) so the edge crosses the face surface cleanly; everything below the nose is dark
          const qx = p[0] / 1.3, qy = (p[1] - (Mt[1] - sR * 0.1)) / (p[1] > Mt[1] ? 1.2 : 1.75);
          a = headish(tag) ? ed(sR * 1.12 - Math.hypot(qx, qy), sR * 0.4) * ed(p[2] - Hc[2] - hR * 0.15, hR * 0.3) : 0; soft = m.eyeArea * 0.18;
        }
        else if (br === 'husky') a = Math.max(m.face, m.bib, m.belly, m.socksHigh, m.throat);
        else a = Math.max(m.muzzle, m.cheekLow, m.bib, m.belly, m.socks, m.browSpot);
        break;
      case 'tan': a = Math.max(m.muzzle, m.browSpot, m.bib, m.socks); break;
      case 'tricolor': a = Math.max(m.muzzle, m.blaze, m.bib, m.belly, m.socksHigh); sad = m.saddle * sm((0.5 - a) / 0.25); break;
      case 'collar': a = Math.max(m.collar, m.bib, m.belly, m.socks, m.muzzle, m.blaze); break;
      default: light = Math.max(m.belly * 0.5, m.muzzle * 0.35, m.bib * 0.25);
    }
    let c = soft ? mixc(pal.base, pal.acc, soft) : pal.base, cb = pal.acc;
    if (light) c = mixc(c, pal.light, light);
    if (sad) c = mixc(c, pal.saddle, sad);
    if (sen > 0) {
      // grey muzzle: frosted chin, lips and muzzle, rings round the eyes, grey brows; a little grizzle on the head
      const gm = Math.min(1, Math.max(m.muzzle * 1.15, m.eyeArea * 0.95, m.browSpot, m.cheekLow * 0.8, tag === 'chin' ? 1 : 0, headish(tag) ? 0.25 : 0, m.throat * 0.3)) * sen;
      c = mixc(c, pal.grey, gm); cb = mixc(cb, pal.grey, gm);
    }
    coatOut.b = cb; coatOut.a = a;
    return c;
  }
  // plain blended colour (for parts without their own field, e.g. eyelids)
  const coatMix = (p, n, tag) => { const c = coat(p, n, tag); return mixc(c, coatOut.b, sm((coatOut.a - 0.35) / 0.3)); };

  // --- measurements for accessories (collar ring, head top, chest front) ---
  {
    const Cn = add(N0, mul(nDir, D.neckLen * 0.32));
    const u = [1, 0, 0], v = norm(cross(nDir, u));
    let rs = [];
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; const d = norm(add(mul(u, Math.cos(a)), mul(v, Math.sin(a)))); rs.push(len(sub(S.surfaceFrom(Cn, d, nR * 4), Cn))); }
    L.collar = { c: Cn, axis: nDir, r: Math.max(...rs), ravg: rs.reduce((a, b) => a + b, 0) / rs.length, front: v };
    L.headTop = S.surfaceFrom(Hc, norm([0, 1, -0.05]), hR * 3);
    L.chestFront = S.surfaceFrom([0, yc, zC], norm([0, -0.2, 1]), cRz * 3);
  }
  const TAGS = ['body', 'rump', 'waist', 'chest', 'brisket', 'neck', 'ruff', 'head', 'cheek', 'muzzle', 'topknot', 'shoulder', 'legF', 'paw', 'toe', 'feather', 'pom', 'thigh', 'legH', 'chin'];
  const vtagA = [];
  // --- SDF body vertices ---
  const wtmp = {};
  const aoD = [0.012, 0.03, 0.06];
  const fieldA = [];
  function bodyVert(p, n) {
    const own = S.weights(p[0], p[1], p[2], wtmp);
    const tag = own ? own.tag : 'body';
    vtagA.push(Math.max(0, TAGS.indexOf(tag)));
    let c = coat(p, n, tag), cb = coatOut.b;
    const fa = coatOut.a;
    // soft ambient occlusion from the distance field
    let occ = 0;
    for (let k = 0; k < 3; k++) { const d = aoD[k]; occ += Math.max(0, d - S.sample(p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d)) / d * (0.5 / (k + 1)); }
    const ao = clamp(1 - occ * 0.9, 0.55, 1);
    c = mul(c, ao); cb = mul(cb, ao);
    // lip: the underside of the upper muzzle darkens into the mouth line
    if (tag === 'muzzle') {
      // only the hidden underside of the flews darkens (the visible lip line is its own clean stroke)
      const under = sm((-n[1] - 0.72) / 0.2) * sm((p[2] - J[2] - sR * 0.2) / (sR * 0.6)) * sm((sR * 1.05 - Math.abs(p[0])) / (sR * 0.3)) * sm((lipY - sR * 0.2 - p[1]) / (sR * 0.1));
      if (under > 0) { c = mixc(c, pal.lip, under * 0.25); cb = mixc(cb, pal.lip, under * 0.25); }
    }
    fieldA.push(fa);
    pushV(p, n, c, wtmp.bones.map((b, k) => [b, wtmp.w[k]]), 0, cb, fa);
    return vcount() - 1;
  }
  for (let i = 0; i < M.vcount; i++) bodyVert([M.pos[i * 3], M.pos[i * 3 + 1], M.pos[i * 3 + 2]], [M.nrm[i * 3], M.nrm[i * 3 + 1], M.nrm[i * 3 + 2]]);
  let tris = [];
  for (let i = 0; i < M.idx.length; i += 3) {
    const a = M.idx[i], b = M.idx[i + 1], c = M.idx[i + 2];
    // orient by the field gradient
    const pa = [M.pos[a * 3], M.pos[a * 3 + 1], M.pos[a * 3 + 2]], pb = [M.pos[b * 3], M.pos[b * 3 + 1], M.pos[b * 3 + 2]], pc = [M.pos[c * 3], M.pos[c * 3 + 1], M.pos[c * 3 + 2]];
    const fn = cross(sub(pb, pa), sub(pc, pa));
    const nn = [M.nrm[a * 3] + M.nrm[b * 3] + M.nrm[c * 3], M.nrm[a * 3 + 1] + M.nrm[b * 3 + 1] + M.nrm[c * 3 + 1], M.nrm[a * 3 + 2] + M.nrm[b * 3 + 2] + M.nrm[c * 3 + 2]];
    if (dot(fn, nn) >= 0) tris.push(a, b, c); else tris.push(a, c, b);
  }
  // --- adaptive refinement: split triangles that a pattern edge crosses, and the muzzle / mouth (finer
  // silhouette and lip line). Red-green splitting keeps the surface crack-free; new vertices sit on the SDF surface.
  {
    const faceTag = new Set(['muzzle', 'chin'].map(t => TAGS.indexOf(t)));
    const ekey = (u, v) => u < v ? u * 1048576 + v : v * 1048576 + u;
    const marked = new Map();
    const fa = fieldA;
    const nT = tris.length / 3;
    for (let t = 0; t < nT; t++) {
      const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
      const lo = Math.min(fa[a], fa[b], fa[c]), hi = Math.max(fa[a], fa[b], fa[c]);
      const need = (lo < 0.55 && hi > 0.45) || (!lod && (faceTag.has(vtagA[a]) || faceTag.has(vtagA[b]) || faceTag.has(vtagA[c])));
      if (need) { marked.set(ekey(a, b), -1); marked.set(ekey(b, c), -1); marked.set(ekey(c, a), -1); }
    }
    // promote triangles with two split edges to a full split (better shapes)
    for (let it = 0; it < 4; it++) {
      let ch = 0;
      for (let t = 0; t < nT; t++) {
        const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
        const k1 = ekey(a, b), k2 = ekey(b, c), k3 = ekey(c, a);
        const n = marked.has(k1) + marked.has(k2) + marked.has(k3);
        if (n === 2) { marked.set(k1, -1); marked.set(k2, -1); marked.set(k3, -1); ch++; }
      }
      if (!ch) break;
    }
    const g = [0, 0, 0], e = h * 0.15;
    const mid = (u, v) => {
      const k = ekey(u, v); let m = marked.get(k);
      if (m >= 0) return m;
      let q = [(G.pos[u * 3] + G.pos[v * 3]) / 2, (G.pos[u * 3 + 1] + G.pos[v * 3 + 1]) / 2, (G.pos[u * 3 + 2] + G.pos[v * 3 + 2]) / 2];
      for (let r = 0; r < 3; r++) { const d = S.grad(q[0], q[1], q[2], e, g); q = [q[0] - g[0] * d, q[1] - g[1] * d, q[2] - g[2] * d]; if (Math.abs(d) < 1e-5) break; }
      S.grad(q[0], q[1], q[2], e, g);
      m = bodyVert(q, g.slice());
      marked.set(k, m); return m;
    };
    const out = [];
    for (let t = 0; t < nT; t++) {
      let a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
      const mab = marked.has(ekey(a, b)), mbc = marked.has(ekey(b, c)), mca = marked.has(ekey(c, a));
      const n = mab + mbc + mca;
      if (n === 0) { out.push(a, b, c); continue; }
      if (n === 3) {
        const x = mid(a, b), y = mid(b, c), z = mid(c, a);
        out.push(a, x, z, b, y, x, c, z, y, x, y, z); continue;
      }
      // one split edge: rotate so it is a-b
      if (mbc) { const t0 = a; a = b; b = c; c = t0; } else if (mca) { const t0 = a; a = c; c = b; b = t0; }
      const x = mid(a, b);
      out.push(a, x, c, x, b, c);
    }
    tris = out;
  }
  // --- mouth split: in front of the lip corners the surface is cut exactly along the mouth line (each crossing
  // triangle is split at the line and the cut edge gets two vertices, one riding on the head, one on the jaw), so
  // the lips part with clean edges. Below the line the skin rides on the jaw bone, fading to the head toward the
  // cheeks and throat, so the mouth corners stretch like skin.
  {
    const xMax = sR * 1.45, zBack = J[2] - hR * 0.25;
    const fOf = (i) => G.pos[i * 3 + 1] - lineYAt(G.pos[i * 3 + 2]);
    const inZone = (i) => G.pos[i * 3 + 2] > zCorner && Math.abs(G.pos[i * 3]) < xMax && G.pos[i * 3 + 1] < Hc[1];
    const wj = [];
    const jawW = (i) => jawWp(G.pos[i * 3], G.pos[i * 3 + 1], G.pos[i * 3 + 2]);
    const nv0 = vcount();
    for (let i = 0; i < nv0; i++) wj[i] = jawW(i);
    const lipDark = (i, k) => { for (let a = 0; a < 3; a++) { G.col[i * 3 + a] = lerp(G.col[i * 3 + a], lin(pal.lip[a]), k); G.colB[i * 4 + a] = lerp(G.colB[i * 4 + a], lin(pal.lip[a]), k); } };
    const cut = new Map();
    // a vertex on edge a-b at the line: [upperCopy, lowerCopy]
    const cutV = (a, b) => {
      const k = a < b ? a * 1048576 + b : b * 1048576 + a;
      let r = cut.get(k); if (r) return r;
      const fa = fOf(a), fb = fOf(b), t = clamp(fa / ((fa - fb) || 1e-9), 0, 1);
      const P3 = (i) => [G.pos[i * 3], G.pos[i * 3 + 1], G.pos[i * 3 + 2]];
      let q = lerpv(P3(a), P3(b), t);
      // back onto the true surface, then exactly onto the line
      const g = [0, 0, 0];
      for (let it = 0; it < 2; it++) { const d = S.grad(q[0], q[1], q[2], h * 0.15, g); q = [q[0] - g[0] * d, q[1] - g[1] * d, q[2] - g[2] * d]; }
      q[1] = lineYAt(q[2]);
      S.grad(q[0], q[1], q[2], h * 0.15, g);
      const col = [0, 1, 2].map(c => lin2(lerp(G.col[a * 3 + c], G.col[b * 3 + c], t)));
      const cB = [0, 1, 2].map(c => lin2(lerp(G.colB[a * 4 + c], G.colB[b * 4 + c], t))), fa2 = lerp(G.colB[a * 4 + 3], G.colB[b * 4 + 3], t);
      const up = fa > 0 ? a : b;
      const wUp = [0, 1, 2, 3].map(c => [G.si[up * 4 + c], G.sw[up * 4 + c]]).filter(x => x[1] > 0);
      pushV(q, g.slice(), col, wUp, 0, cB, fa2); vtagA.push(vtagA[up]); wj.push(0);
      const iu = vcount() - 1;
      pushV(q, g.slice(), col, wUp, 0, cB, fa2); vtagA.push(TAGS.indexOf('chin')); wj.push(0.3 + 0.7 * sm((q[2] - zCorner) / (0.5 * (zFront - zCorner))));
      const il = vcount() - 1;
      lipDark(iu, 0.3); lipDark(il, 0.4); // the clean rim strokes (lip-line tubes) carry the dark edge
      r = [iu, il]; cut.set(k, r); return r;
    };
    const out = [], outside = [];
    for (let t = 0; t < tris.length; t += 3) {
      const v = [tris[t], tris[t + 1], tris[t + 2]];
      if (!(inZone(v[0]) && inZone(v[1]) && inZone(v[2]))) { outside.push(v[0], v[1], v[2]); continue; }
      const f = v.map(fOf), up = f.map(x => x >= 0);
      const nUp = up[0] + up[1] + up[2];
      if (nUp === 0 || nUp === 3) { out.push(v[0], v[1], v[2]); continue; }
      // rotate so v[0] is the lone vertex (the one on the minority side)
      let r = 0; for (let k = 0; k < 3; k++) if (up[k] === (nUp === 1)) r = k;
      const a = v[r], b = v[(r + 1) % 3], c = v[(r + 2) % 3];
      const ab = cutV(a, b), ac = cutV(a, c);
      const loneUp = nUp === 1, s0 = loneUp ? 0 : 1, s1 = loneUp ? 1 : 0; // copy index for the lone side / other side
      out.push(a, ab[s0], ac[s0]);
      out.push(ab[s1], b, c, ab[s1], c, ac[s1]);
    }
    // Triangles just outside the cut zone (behind the lip corners, round the cheeks) that share a cut edge with a
    // split neighbour are split the same way, with a stretchy skin web bridging the two copies: the surface stays
    // watertight (no T-junction slivers you can see through when the jaw drops), and the corners seal like skin.
    const cutOf = (a, b) => cut.get(a < b ? a * 1048576 + b : b * 1048576 + a);
    for (let t = 0; t < outside.length; t += 3) {
      const v = [outside[t], outside[t + 1], outside[t + 2]];
      const ce = [cutOf(v[0], v[1]), cutOf(v[1], v[2]), cutOf(v[2], v[0])];
      const n = !!ce[0] + !!ce[1] + !!ce[2];
      if (!n) { out.push(v[0], v[1], v[2]); continue; }
      // copy of a cut vertex on the side of vertex i (index 0 = upper copy, 1 = lower copy)
      const side = (pair, i) => pair[fOf(i) >= 0 ? 0 : 1];
      if (n === 1) {
        let r = ce[0] ? 0 : ce[1] ? 1 : 2;
        const a = v[r], b = v[(r + 1) % 3], c = v[(r + 2) % 3], e = ce[r];
        const xa = side(e, a), xb = side(e, b);
        out.push(a, xa, c, xa, xb, c, xb, b, c);
      } else {
        // the lone vertex a sits between the two cut edges a-b and c-a
        let r = 0; for (let k = 0; k < 3; k++) if (ce[k] && ce[(k + 2) % 3]) r = k;
        const a = v[r], b = v[(r + 1) % 3], c = v[(r + 2) % 3], eab = ce[r], eca = ce[(r + 2) % 3];
        if (!eab || !eca) { out.push(v[0], v[1], v[2]); continue; }
        const abA = side(eab, a), abB = side(eab, b), acA = side(eca, a), acC = side(eca, c);
        out.push(a, abA, acA, abA, abB, acC, abA, acC, acA, abB, b, c, abB, c, acC);
      }
    }
    tris = out;
    // the skin web at the mouth corners (it stretches as the jaw drops) is lip-dark like the inside of the lips, never
    // a pale flap of fur: every vertex near the mouth line around the corner, cut copies included
    for (let i = 0; i < vcount(); i++) {
      const x = G.pos[i * 3], y = G.pos[i * 3 + 1], z = G.pos[i * 3 + 2];
      if (Math.abs(x) > xMax * 1.2 || z < zCorner - sR * 1.0 || z > zCorner + sR * 0.7) continue;
      const k = sm(1 - Math.abs(y - lineYAt(z)) / (sR * 0.22)) * sm(1 - Math.abs(z - zCorner + sR * 0.2) / (sR * 0.7));
      if (k > 0) lipDark(i, Math.min(1, k));
    }
    // the top of the lower lip (hidden under the flews while shut, looked down on when the mouth opens) is the dark
    // lip rim, a soft band that fades out down the chin; the outward / downward-facing chin fur stays fur
    for (let i = 0; i < vcount(); i++) {
      if (!(wj[i] > 0)) continue;
      const y = G.pos[i * 3 + 1], z = G.pos[i * 3 + 2], ny = G.nrm[i * 3 + 1];
      const dy = lineYAt(z) - y, k = Math.max(sm(1 - dy / (sR * 0.28)) * sm((ny + 0.15) / 0.45), 0.9 * sm(1 - dy / (sR * 0.07)));
      if (k > 0) lipDark(i, 0.9 * k);
    }
    for (let i = 0; i < vcount(); i++) {
      const w = wj[i];
      if (!(w > 0)) { for (let a = 0; a < 4; a++) if (G.si[i * 4 + a] === B.jaw) G.si[i * 4 + a] = B.head; continue; } // the upper lip never follows the jaw
      const bw = []; for (let a = 0; a < 4; a++) if (G.sw[i * 4 + a] > 0 && G.si[i * 4 + a] !== B.jaw) bw.push([G.si[i * 4 + a], G.sw[i * 4 + a] * (1 - w)]);
      bw.push([B.jaw, w]); bw.sort((p, q) => q[1] - p[1]);
      let sum = 0; for (let a = 0; a < 4; a++) sum += bw[a] ? bw[a][1] : 0;
      for (let a = 0; a < 4; a++) { G.si[i * 4 + a] = bw[a] ? bw[a][0] : 0; G.sw[i * 4 + a] = bw[a] ? bw[a][1] / sum : 0; }
    }
  }
  for (const i of tris) G.idx.push(i);
  { // smooth the pattern field over the surface (a few Laplacian passes): patch edges become soft organic curves
    // instead of following triangle edges (no stair-steps / torn-paper outlines)
    const nv = vcount(), nb = Array.from({ length: nv }, () => []);
    for (let i = 0; i < tris.length; i += 3) { const a = tris[i], b = tris[i + 1], c = tris[i + 2]; nb[a].push(b, c); nb[b].push(a, c); nb[c].push(a, b); }
    let f = new Float32Array(nv), g2 = new Float32Array(nv);
    for (let i = 0; i < nv; i++) f[i] = G.colB[i * 4 + 3];
    for (let it = 0; it < 3; it++) {
      for (let i = 0; i < nv; i++) { const n = nb[i]; if (!n.length) { g2[i] = f[i]; continue; } let sum = 0; for (const j of n) sum += f[j]; g2[i] = f[i] * 0.5 + 0.5 * sum / n.length; }
      [f, g2] = [g2, f];
    }
    for (let i = 0; i < nv; i++) G.colB[i * 4 + 3] = f[i];
  }
  const vtag = Uint8Array.from(vtagA);
  const bodyTris = G.idx.length / 3;
  L.body = { vcount: vtag.length, icount: G.idx.length, vtag, TAGS };
  const tVerts = performance.now();

  // ---------------- parametric parts ----------------
  // generic grid surface: fn(u, v) -> point; u wraps (closed) if wrapU. Normals by face accumulation.
  function grid(nu, nv, fn, colFn, skinFn, o = {}) {
    const start = vcount(), i0 = G.idx.length;
    const cols = o.wrapU ? nu : nu + 1;
    const cent = o.centerFn ? [] : null;
    for (let j = 0; j <= nv; j++) for (let i = 0; i < cols; i++) {
      const u = i / nu, v = j / nv;
      const p = fn(u, v);
      if (cent) cent.push(o.centerFn(u, v));
      pushV(p, [0, 1, 0], colFn(p, u, v), skinFn(p, u, v), o.aux ? o.aux(u, v) : 0);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const i1 = o.wrapU ? (i + 1) % nu : i + 1;
      const a = start + j * cols + i, b = start + j * cols + i1, c = start + (j + 1) * cols + i1, d = start + (j + 1) * cols + i;
      if (o.flip) G.idx.push(a, c, b, a, d, c); else G.idx.push(a, b, c, a, c, d);
    }
    if (cent) orientLocal(start, i0, G.idx.length, cent); else orient(start, vcount(), i0, G.idx.length, o.center);
    if (o.inward) for (let i = i0; i < G.idx.length; i += 3) { const t = G.idx[i + 1]; G.idx[i + 1] = G.idx[i + 2]; G.idx[i + 2] = t; }
    faceNormals(start, vcount(), i0, G.idx.length, o.flipN);
    return start;
  }
  // make triangles face away from the part's centre (or a given centre)
  function orient(v0, v1, i0, i1, center) {
    let c = center;
    if (!c) { c = [0, 0, 0]; for (let q = v0; q < v1; q++) { c[0] += G.pos[q * 3]; c[1] += G.pos[q * 3 + 1]; c[2] += G.pos[q * 3 + 2]; } c = mul(c, 1 / Math.max(1, v1 - v0)); }
    let score = 0;
    for (let i = i0; i < i1; i += 3) {
      const a = G.idx[i], b = G.idx[i + 1], cc = G.idx[i + 2];
      const pa = [G.pos[a * 3], G.pos[a * 3 + 1], G.pos[a * 3 + 2]], pb = [G.pos[b * 3], G.pos[b * 3 + 1], G.pos[b * 3 + 2]], pc = [G.pos[cc * 3], G.pos[cc * 3 + 1], G.pos[cc * 3 + 2]];
      const f = cross(sub(pb, pa), sub(pc, pa));
      const m = [(pa[0] + pb[0] + pc[0]) / 3 - c[0], (pa[1] + pb[1] + pc[1]) / 3 - c[1], (pa[2] + pb[2] + pc[2]) / 3 - c[2]];
      score += Math.sign(dot(f, m));
    }
    if (score < 0) for (let i = i0; i < i1; i += 3) { const t = G.idx[i + 1]; G.idx[i + 1] = G.idx[i + 2]; G.idx[i + 2] = t; }
  }
  // per-triangle orientation against a local centre (thin folded parts such as ears, where one centroid is not enough)
  // (the grid's own winding is the same all over, so the part is turned as a whole: one by one, triangles in a tight
  // bend were turned the wrong way and left slits)
  function orientLocal(v0, i0, i1, cent) {
    let score = 0;
    for (let i = i0; i < i1; i += 3) {
      const [pa, pb, pc] = [0, 1, 2].map(j => { const q = G.idx[i + j] * 3; return [G.pos[q], G.pos[q + 1], G.pos[q + 2]]; });
      const c = mul(add(add(cent[G.idx[i] - v0], cent[G.idx[i + 1] - v0]), cent[G.idx[i + 2] - v0]), 1 / 3);
      score += dot(cross(sub(pb, pa), sub(pc, pa)), sub(mul(add(add(pa, pb), pc), 1 / 3), c));
    }
    if (score < 0) for (let i = i0; i < i1; i += 3) { const t = G.idx[i + 1]; G.idx[i + 1] = G.idx[i + 2]; G.idx[i + 2] = t; }
  }
  function faceNormals(v0, v1, i0, i1, flip) {
    const acc = new Float32Array((v1 - v0) * 3);
    for (let i = i0; i < i1; i += 3) {
      const a = G.idx[i], b = G.idx[i + 1], c = G.idx[i + 2];
      const pa = [G.pos[a * 3], G.pos[a * 3 + 1], G.pos[a * 3 + 2]], pb = [G.pos[b * 3], G.pos[b * 3 + 1], G.pos[b * 3 + 2]], pc = [G.pos[c * 3], G.pos[c * 3 + 1], G.pos[c * 3 + 2]];
      const f = cross(sub(pb, pa), sub(pc, pa));
      for (const q of [a, b, c]) { if (q < v0 || q >= v1) continue; const o = (q - v0) * 3; acc[o] += f[0]; acc[o + 1] += f[1]; acc[o + 2] += f[2]; }
    }
    // merge normals of coincident seam vertices (poles / seams)
    for (let q = v0; q < v1; q++) {
      const o = (q - v0) * 3; const n = norm([acc[o], acc[o + 1], acc[o + 2]]);
      const s = flip ? -1 : 1;
      G.nrm[q * 3] = n[0] * s; G.nrm[q * 3 + 1] = n[1] * s; G.nrm[q * 3 + 2] = n[2] * s;
    }
  }
  // ellipsoid blob in a frame (X, Y, Z axes already scaled by radii); pole along Z.
  function blob(c, X, Y, Z, nu, nv, colFn, skinFn, o = {}) {
    return grid(nu, nv, (u, v) => {
      const th = v * Math.PI, ph = u * Math.PI * 2;
      let lx = Math.sin(th) * Math.cos(ph), ly = Math.sin(th) * Math.sin(ph), lz = Math.cos(th);
      if (o.deform) [lx, ly, lz] = o.deform(lx, ly, lz, u, v);
      return [c[0] + X[0] * lx + Y[0] * ly + Z[0] * lz, c[1] + X[1] * lx + Y[1] * ly + Z[1] * lz, c[2] + X[2] * lx + Y[2] * ly + Z[2] * lz];
    }, colFn, skinFn, { ...o, wrapU: true });
  }
  const one = (b) => () => [[b, 1]];
  const lod1 = lod ? 0.65 : 1;
  const seg = (n) => Math.max(4, Math.round(n * lod1));

  // ---- eyes / lids / brows (positions found on the SDF head) ----
  const re = D.eyeR * hR;
  const eyes = SIDES.map((s, i) => {
    const dir = norm([0.42 * s, 0.17, 0.9]);
    const ps = S.surfaceFrom(Hc, dir, hR * 2);
    const c = sub(ps, mul(dir, re * 0.7));
    const f = norm([0.3 * s, 0.04, 1]);
    const xAx = norm(cross([0, 1, 0], f)); // points to the dog's left for both
    const yAx = cross(f, xAx);
    return { c, f, x: xAx, y: yAx, s };
  });
  L.eyes = eyes; L.re = re;
  for (const [i, e] of eyes.entries()) {
    const n = i ? 'R' : 'L';
    bone('eye' + n, 'head', e.c);
    bone('lidU' + n, 'head', e.c);
    bone('lidD' + n, 'head', e.c);
  }
  // eyelids are drawn by the eye shader (materials.js); here only their colours (coat just above / below each eye)
  // (both lids mostly take the colour above the eye: a mask or patch below the eye must not make dark "bags")
  L.lidCol = eyes.map(e => {
    const [cu, cd] = [1, -1].map(up => coatMix(add(e.c, add(mul(e.f, re * 0.75), mul(e.y, up * re * 0.95))), e.f, 'head'));
    return [mul(cu, 0.9).map(lin), mul(mixc(cu, cd, 0.2), 0.88).map(lin)];
  });
  // brows
  for (const [i, e] of eyes.entries()) {
    const n = i ? 'R' : 'L', s = e.s;
    const dir = norm([0.36 * s, 0.5, 0.8]);
    const ps = S.surfaceFrom(Hc, dir, hR * 2);
    const c = sub(ps, mul(dir, re * 0.16));
    bone('brow' + n, 'head', c);
    const fwd = dir, xa = norm(cross([0, 1, 0], fwd)), ya = cross(fwd, xa);
    const tint = look.browSpots || D.pattern === 'tan' ? (D.pattern === 'tan' ? pal.acc : mixc(pal.acc, pal.base, 0.1)) : pal.brow;
    const bc = sen ? mixc(tint, pal.grey, sen * 0.6) : tint;
    blob(c, mul(xa, re * 0.58), mul(ya, re * 0.15), mul(fwd, re * 0.17), seg(10), seg(6), () => bc, one(B['brow' + n]), {
      deform: (x, y, z) => [x, y + 0.5 * (1 - x * x) * 0.9, z] });
  }
  // nose: rounded triangle, glossy
  {
    const fwd = norm(sub(Mt, Mb));
    const tip = S.surfaceFrom(Mt, norm(add(fwd, [0, 0.25, 0])), sR * 3);
    const nr = sR * (flat ? 0.72 : 0.68) * (1 + 0.1 * pp);
    const c = add(tip, mul(fwd, -nr * 0.15));
    L.noseTip = add(c, mul(fwd, nr * 0.5));
    blob(c, [nr, 0, 0], [0, nr * 0.62, 0], mul(fwd, nr * 0.5), seg(20), seg(12), (p) => {
      const ny = (p[1] - c[1]) / (nr * 0.62);
      return mixc(pal.nose, [0.32, 0.25, 0.24], sm(ny) * 0.4);
    }, one(B.nose), { aux: () => 1, deform: (x, y, z) => [x * (1 + 0.28 * y) * (1 - 0.15 * Math.max(0, -y)), y, z * (1 - 0.25 * Math.max(0, -y)) + 0.15 * (1 - x * x)] });
  }
  // tube along a polyline; colFn(p, u, v, dir) gets the outward direction from the centreline
  function tube(pts, r, colFn, skinFn, nu = 6, nvMul = 1) {
    const n = pts.length;
    const T = pts.map((p, i) => norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])));
    let ref = Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const frames = T.map(t => { const x = norm(cross(ref, t)); const y = cross(t, x); ref = y; return [x, y]; });
    const at = (v) => { const f = v * (n - 1), i = Math.min(n - 2, Math.floor(f)), k = f - i; return [lerpv(pts[i], pts[i + 1], k), frames[Math.round(f)]]; };
    const dirOf = (u, v) => { const [, [x, y]] = at(v); const a = u * Math.PI * 2; return add(mul(x, Math.cos(a)), mul(y, Math.sin(a))); };
    return grid(nu, (n - 1) * nvMul, (u, v) => {
      const [c] = at(v); const rr = typeof r === 'function' ? r(v) : r;
      return add(c, mul(dirOf(u, v), rr));
    }, (p, u, v) => colFn(p, u, v, dirOf(u, v)), skinFn, { wrapU: true, flip: true });
  }
  const onSurf = (p, toward, sink = 0) => { const d = norm(sub(p, toward)); const s = S.surfaceFrom(toward, d, sR * 4); return add(s, mul(d, -sink)); };
  // ---- mouth details: the lips themselves are SDF flews (see the SDF body); here only the lip-line strokes ----
  // (no philtrum stroke: a thin dark line under the nose read as a stray scratch in close-ups)
  {
    // lip line: one clean dark stroke along the lower edge of the flews, corner to corner (a soft "w" smile that
    // follows the mouth-corner bones), so a closed mouth reads as a line, never a smudge or a torn cut edge
    for (const [i, s] of SIDES.entries()) {
      const pts = lipPts[i];
      tube(pts, (v) => sR * (0.06 - 0.025 * v) * (v > 0.9 ? 0.6 + 0.4 * (1 - v) / 0.1 : 1), () => pal.lip,
        (p, u, v) => { const w = sm((v - 0.25) / 0.6); return [[B.head, 1 - w], [B[i ? 'lipR' : 'lipL'], w]]; }, 5);
    }
    // lower lip rim: a soft rounded lip-coloured roll along the top of the lower jaw, corner to corner in one piece
    // (hidden under the upper stroke while shut); when the mouth opens it rides down with the jaw, so the lower lip
    // has a thick round edge (never a paper-thin cut) and the jaw keeps its volume. It follows the cut edge of the
    // jaw skin itself, set in by its own radius so it sits flush with the skin.
    const rimT = (t) => sR * (0.1 - 0.04 * t) * (t > 0.85 ? 0.35 + 0.65 * (1 - t) / 0.15 : 1);
    const NR = 10, z0r = zFront - sR * 0.03, half = [];
    for (const s of SIDES) {
      const ex = [];
      for (let k = 0; k <= NR; k++) {
        const z = lerp(z0r, zCorner, k / NR), y = lineYAt(z);
        ex.push(Math.abs(S.surfaceFrom([0, y - sR * 0.03, z], [s, 0, 0], sR * 3)[0]));
      }
      const exS = ex.map((x, k) => k === 0 || k === NR ? x : (ex[k - 1] + 2 * x + ex[k + 1]) / 4);
      half.push(exS.map((x, k) => {
        const z = lerp(z0r, zCorner, k / NR), y = lineYAt(z), r = rimT(k / NR);
        return [s * Math.max(sR * 0.02, x - r * 0.75) * (k ? 1 : 0.3), y - r * 0.15, z];
      }));
    }
    const rimPts = [...half[0].slice().reverse(), ...half[1].slice(1)];
    tube(rimPts, (v) => rimT(Math.abs(2 * v - 1)), () => pal.lip, (p) => {
      const t = clamp((zFront - p[2]) / (zFront - zCorner), 0, 1), w2 = sm((t - 0.25) / 0.6);
      const wj = 0.3 + 0.7 * sm((p[2] - zCorner) / (0.5 * (zFront - zCorner)));
      return [[B.jaw, wj], [B.head, (1 - wj) * (1 - w2)], [B[p[0] * SIDES[0] > 0 ? 'lipL' : 'lipR'], (1 - wj) * w2]];
    }, 5);
  }
  if (look.wrinkles) {
    // soft forehead folds: fur-coloured rolls half sunk into the skin, a little darker in the crease below
    for (const k of [0, 1]) {
      const pts = [];
      for (let j = 0; j <= 8; j++) {
        const q = j / 8 - 0.5;
        const p = [q * hR * (0.62 - 0.12 * k), Hc[1] + hR * (0.42 + 0.15 * k) - q * q * hR * 0.5, Hc[2] + hR];
        pts.push(onSurf(p, add(Hc, [0, hR * 0.2 * k, 0]), hR * 0.03));
      }
      tube(pts, (v) => hR * 0.05 * Math.sin(Math.PI * clamp(v * 1.1 - 0.05, 0.08, 0.92)), (p, u, v, d) => mixc(mixc(pal.base, pal.acc, 0.22), pal.acc, 0.5 * sm((-d[1] - 0.2) / 0.5)), one(B.head), 6, 2);
    }
  }
  // ---- mouth: cavity (seen from the inside), tongue on the jaw floor, little teeth ----
  {
    const yF = lineYAt(zFront), yC = lineYAt(zCorner), yM = (yF + yC) / 2;
    const zB = J[2] - sR * 0.3, zFr = zFront + sR * 0.05;
    L.chin = [0, yF - sR * 0.1, zFront - sR * 0.3]; L.chinR = [sR * 0.5, sR * 0.1, sR * 0.4];
    // The cavity follows the mouth itself: at the lip line it is exactly as wide as the muzzle (measured on the skin),
    // all the way back past the lip corners, so every line of sight through the parted lips, corners included, ends
    // on its walls (never on the culled inside of the head skin, which would show the background through the mouth).
    const zBk = Math.min(zB, zCorner - sR * 0.8), NW = 16, wTab = [];
    // (measured on the skin at and just above / below the line, all the way back past the corners, and kept a hair
    // inside it: the cavity never pokes through the cheeks behind the corners as red ticks)
    const wz0 = zBk, wz1 = zFront - sR * 0.05;
    for (let k = 0; k <= NW; k++) {
      const z = lerp(wz0, wz1, k / NW), y = lineYAt(z);
      let w = Infinity;
      for (const dy of [-0.12, 0, 0.12]) w = Math.min(w, Math.abs(S.surfaceFrom([0, y + dy * sR, z], [1, 0, 0], sR * 3)[0]));
      wTab.push(Math.max(sR * 0.3, w * (0.97 - 0.12 * sm((zCorner - z) / (sR * 0.5))))); // (narrower behind the corners, where the skin web stretches)
    }
    const wAt = (z) => { const f = clamp((z - wz0) / (wz1 - wz0), 0, 1) * NW, k = Math.min(NW - 1, Math.floor(f)); return lerp(wTab[k], wTab[k + 1], f - k); };
    const zMidC = (zBk + zFr) / 2, hzC = (zFr - zBk) / 2, hUp = sR * 0.55, hDn = sR * (flat ? 0.6 : 0.52);
    grid(seg(18), seg(12), (u, v) => {
      const th = v * Math.PI, ph = u * Math.PI * 2 - 0.15 * Math.sin(u * Math.PI * 4), lz = Math.cos(th); // (denser on the side walls)
      const r = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(lz), 4)), 0.25), z = zMidC + lz * hzC;
      const cx = Math.cos(ph), sy = Math.sin(ph);
      // flat at the lip line (full width there), rounded roof and floor
      const wx = wAt(z) * r * Math.pow(Math.abs(cx), 0.7) * Math.sign(cx) * (sy < 0 ? 1 - 0.3 * sm((-sy - 0.3) / 0.6) : 1); // the floor narrows inside the slim jaw
      return [wx, lineYAt(z) + r * sy * (sy > 0 ? hUp : hDn), z];
    }, (p, u) => {
      // graded like a real mouth: warm rose just inside the lips, deepening to a dark maroon throat; the roof is a
      // little darker than the floor and carries soft palate ridges, so an open mouth never reads as a flat red fill
      const deep = sm((zFr - p[2]) / (zFr - zBk)) * (flat ? 0.7 : 1), roof = sm((p[1] - lineYAt(p[2]) + sR * 0.05) / (sR * 0.25));
      let c = mixc(mixc(pal.mouth, [0.86, 0.46, 0.46], 0.35), [0.52, 0.16, 0.19], sm(deep * 1.3) * (1 - 0.35 * roof));
      c = mixc(c, [0.16, 0.04, 0.06], 0.9 * sm((deep - 0.5) / 0.45) * (1 - 0.3 * roof));
      const ridge = roof * (1 - sm((deep - 0.2) / 0.6)) * Math.pow(0.5 + 0.5 * Math.cos((zFr - p[2]) / sR * 16), 3);
      c = mixc(c, [0.8, 0.42, 0.44], 0.35 * ridge);
      c = mixc(c, [0.9, 0.52, 0.55], 0.5 * roof * (1 - 0.7 * deep)); // (a soft pink palate, never a dark box over the tongue)
      // inner cheeks: a soft shadow toward the back of the side walls (they read as rounded pockets, not flat planes)
      const phS = u * Math.PI * 2 - 0.15 * Math.sin(u * Math.PI * 4), side = Math.pow(Math.abs(Math.cos(phS)), 3);
      c = mixc(c, [0.36, 0.1, 0.13], 0.45 * side * sm((deep - 0.15) / 0.6));
      // the side walls at the lip line (where they meet the lips) carry the dark lip colour, so the lip edges read
      // as one soft rim
      const ph = phS, rim = sm((0.4 - Math.abs(Math.sin(ph))) / 0.3) * sm((Math.abs(Math.cos(ph)) - 0.6) / 0.3);
      return mixc(c, mixc(pal.lip, pal.mouth, 0.25), 0.85 * rim);
    }, (p, u) => {
      // roof on the head; the floor rides on the jaw with exactly the weights of the skin around it (less toward the
      // corners, fully deeper down), so the walls stay glued to the lips as the mouth opens (no slivers between them)
      const sy = Math.sin(u * Math.PI * 2 - 0.15 * Math.sin(u * Math.PI * 4)), z = p[2];
      const w = sm((0.12 - sy) / 0.24) * jawWp(p[0], Math.min(p[1], lineYAt(z) - sR * 0.04), z);
      return [[B.head, 1 - w], [B.jaw, w]];
    }, { aux: () => 0.55, inward: true, wrapU: true, center: [0, yM, zMidC] });
    // tongue (two bones so it can loll and droop): lies on the floor of the lower jaw
    const tz0 = J[2] + sR * 0.15, tl = Math.max(sR * 0.8, zFront - sR * 0.2 - tz0), tw = sR * (flat ? 0.52 : 0.5), tt = sR * 0.17;
    const ty = yM - sR * 0.2;
    bone('tongue0', 'jaw', [0, ty, tz0]);
    bone('tongue1', 'tongue0', [0, ty, tz0 + tl * 0.55]);
    bone('tongue2', 'tongue1', [0, ty, tz0 + tl * 0.8]); // a third joint: the tongue curves over the lip, never kinks
    // when it comes out it slides forward until its bend (tongue1) sits just past the front of the lower lip and lifts
    // so its underside clears the lip: it drapes OVER the lower lip, never out through the chin
    const slide = Math.max(tl * 0.3, zFront + sR * 0.12 - (tz0 + tl * 0.55)), lift = Math.max(0, yF + tt * 1.15 - ty);
    L.tongue = { tl, tw, tt, ty, tz0, slide, lift };
    // (the root runs on back and down into the throat and closes there, so a tongue slid forward never shows an end)
    const bk = 0.3, fOf = (v0) => -bk + (1 + bk) * Math.sin(v0 * Math.PI / 2);
    grid(seg(16), seg(14), (u, v0) => {
      const v = fOf(v0); // rows bunch up toward the round tip
      const a = u * Math.PI * 2, z = tz0 + v * tl, back = v < 0 ? Math.sqrt(Math.max(0, 1 - Math.pow(v / bk, 2))) : 1;
      const wv = back * tw * (0.75 + 0.25 * Math.sin(clamp(v * 1.4, 0, 1) * Math.PI / 2)) * (v > 0.7 ? Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.7) / 0.3, 2))) : 1);
      const groove = 1 - 0.35 * Math.pow(Math.max(0, Math.sin(a)), 8);
      return [Math.cos(a) * wv, ty + Math.min(0, v) * tl * 0.2 + Math.sin(a) * tt * groove * (v > 0.7 ? Math.max(0.25, Math.sqrt(wv / tw)) : Math.max(0.3, back)), z];
    }, (p, u, v0) => mixc(pal.tongue, [0.85, 0.36, 0.42], 0.3 * (1 - clamp(fOf(v0), 0, 1))), (p, u, v0) => {
      const q = fOf(v0), a = sm((q - 0.38) / 0.32), b = sm((q - 0.66) / 0.26);
      return [[B.tongue0, 1 - a], [B.tongue1, a * (1 - b)], [B.tongue2, a * b]];
    }, { wrapU: true, aux: () => 0.8, flip: true });
    // teeth: four small rounded canines only (no incisor row), set outside the tongue so they never cover it. Each
    // sits on its own bone, which the rig grows from zero as the jaw opens: shut / smiling mouths show no teeth at all,
    // a bark, pant or yawn shows four soft little canines.
    const toothC = [0.97, 0.95, 0.9];
    const tooth = (base, tip, r, bn) => {
      const ax = norm(sub(tip, base)), xa = norm(cross(ax, [1, 0, 0.001])), ya = cross(ax, xa), ln = len(sub(tip, base));
      grid(8, 4, (u, v) => {
        // a soft bullet: full width most of the way, a round blunt tip
        const a = u * Math.PI * 2, rr = r * Math.sqrt(Math.max(0, 1 - Math.pow(v, 3))) * (1 - 0.25 * v);
        return add(add(base, mul(ax, ln * v)), add(mul(xa, Math.cos(a) * rr), mul(ya, Math.sin(a) * rr * 0.85)));
      }, () => toothC, one(bn), { wrapU: true, aux: () => 0.7 });
    };
    const zc = zFront - sR * (flat ? 0.45 : 0.6), tx = tw + sR * 0.1;
    for (const [i, s] of SIDES.entries()) {
      const n = i ? 'R' : 'L';
      const yl = lineYAt(zc);
      const bu = [s * tx, yl + sR * 0.14, zc];
      bone('fangU' + n, 'head', bu);
      tooth(bu, [s * tx * 0.97, yl - sR * 0.1, zc + sR * 0.02], sR * 0.065, B['fangU' + n]);
      const zl = zc + sR * 0.12, yl2 = lineYAt(zl);
      const bl = [s * tx * 0.92, yl2 - sR * 0.2, zl];
      bone('fangL' + n, 'jaw', bl);
      tooth(bl, [s * tx * 0.93, yl2 + sR * 0.01, zl - sR * 0.02], sR * 0.06, B['fangL' + n]);
    }
  }

  // ---- ears ----
  const earT = D.earType;
  const eL = D.earLen * hR, eW = D.earW * hR;
  const earBase = {
    prick: [0.48, 0.84, -0.18], tipped: [0.42, 0.86, -0.22], flop: [0.74, 0.58, -0.2], long: [0.86, 0.36, -0.15],
    fluffy: [0.84, 0.4, -0.12], button: [0.7, 0.66, -0.06],
  }[earT] || [0.74, 0.58, -0.2];
  L.ears = [];
  const hangEar = !(earT === 'prick' || earT === 'tipped');
  for (const [i, s] of SIDES.entries()) {
    const n = i ? 'R' : 'L';
    const dir = norm([earBase[0] * s * hw, earBase[1], earBase[2]]);
    const ps = S.surfaceFrom(Hc, dir, hR * 2);
    const base = sub(ps, mul(dir, hR * 0.2));
    // centreline + width axis per type (rest shape)
    let pts = [], wAx;
    const N = 8;
    const out = [s, 0, 0];
    if (earT === 'prick' || earT === 'tipped') {
      const up = norm([0.32 * s, 1, -0.12]);
      wAx = norm(cross([0, 0, 1], up)); // across the ear
      for (let k = 0; k <= N; k++) pts.push(add(base, mul(up, eL * k / N)));
    } else if (earT === 'button-old') {
      const o1 = norm([s, 0.55, 0.15]);
      for (let k = 0; k <= N; k++) { const t = k / N; const a = t * 2.0; pts.push(add(base, add(mul(o1, eL * 0.5 * Math.sin(Math.min(a, 1.4)) / 1.0), [0, -eL * 0.55 * sm((t - 0.35) / 0.65), eL * 0.45 * sm((t - 0.3) / 0.7)]))); }
      wAx = [0, 0, 1];
    } else {
      // hanging ears: go outward a little, then fold down
      // hanging ears: rise a little out of the skull, then hang down hugging the side of the head
      const lift = earT === 'flop' ? 0.2 : earT === 'button' ? 0.55 : 0.1;
      const gap = eW * (earT === 'fluffy' ? 0.16 : 0.05);
      let px = Math.abs(base[0]);
      for (let k = 0; k <= N; k++) {
        const t = k / N;
        const y = base[1] + eL * lift * Math.sin(Math.min(1, t * 3) * Math.PI) * 0.35 - eL * sm(t * 1.05) * 0.95;
        const z = base[2] + eL * (earT === 'flop' ? 0.1 : 0.04) * t;
        const hit = S.surfaceFrom([0, y, z], [s, 0, 0], hR * 2.5);
        const sx = Math.abs(hit[0]);
        px = k === 0 ? px : Math.max(px * 0.97, sx + gap * (1 + 1.1 * t * t));
        pts.push([s * px, y, z]);
      }
      wAx = [0, 0, 1];
    }
    const b1 = bone('ear' + n + '0', 'head', base);
    bone('ear' + n + '1', 'ear' + n + '0', pts[Math.round(N * 0.5)]);
    L.ears.push({ base, pts, wAx, s, n });
    // plush ears: real thickness, rounded rims, a soft round tip (no paper triangles / cardboard flaps)
    const thick = (look.curly ? 0.85 : earT === 'fluffy' ? 0.46 : earT === 'prick' || earT === 'tipped' ? 0.44 : earT === 'button' ? 0.42 : 0.3) * Math.max(1, D.earThick || 1);
    const cup = earT === 'prick' || earT === 'tipped' ? 0.26 : earT === 'fluffy' ? 0 : 0.04;
    const prof = (v) => {
      if (earT === 'prick' || earT === 'tipped') return (1 - 0.8 * Math.pow(v, 1.1)) * (v > 0.8 ? Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.8) / 0.2, 2))) : 1);
      // soft leaf: narrow at the root, widest low down, a round tip
      return (0.5 + 0.55 * Math.sin(Math.min(v / 0.62, 1) * Math.PI / 2)) * (v > 0.62 ? Math.sqrt(Math.max(0.0, 1 - Math.pow((v - 0.62) / 0.38, 2))) : 1);
    };
    // frames along the centreline
    const NN = pts.length;
    const Ts = pts.map((p, k) => norm(sub(pts[Math.min(NN - 1, k + 1)], pts[Math.max(0, k - 1)])));
    const nAx = Ts.map(t => { const w = norm(sub(wAx, mul(t, dot(wAx, t)))); return [w, norm(cross(t, w))]; });
    // front normal of the ear (inner face) should face forward(+z) for prick / outward for hanging
    const innerDir = earT === 'prick' || earT === 'tipped' ? [0, 0, 1] : [s, 0, 0];
    const outerCol = D.look.darkEars ? mixc(pal.acc, pal.base, 0.1) : (D.breed === 'husky' ? mixc(pal.base, [0.1, 0.1, 0.1], 0.25) : mixc(pal.base, pal.shade, hangEar ? 0.35 : 0));
    const outerColSen = sen ? mixc(outerCol, pal.grey, sen * 0.25) : outerCol;
    const innerFur = mixc(D.breed === 'husky' || D.breed === 'shiba' ? mixc(pal.acc, pal.inner, 0.45) : pal.inner, [1, 0.93, 0.9], 0.18);
    // which side is the inner one, decided once for the whole ear (per ring it flipped near a hanging tip and tore a slit there)
    const sgn = nAx.reduce((q, [, n2]) => q + dot(n2, innerDir), 0) >= 0 ? 1 : -1;
    const nu = seg(12), nv = NN - 1;
    const earPt = (u, v, mid) => {
      const kf = v * (NN - 1), k = Math.min(NN - 2, Math.floor(kf)), f = kf - k;
      const c = lerpv(pts[k], pts[k + 1], f);
      const w = norm(lerpv(nAx[k][0], nAx[k + 1][0], f)), nn = norm(lerpv(nAx[k][1], nAx[k + 1][1], f));
      const rootK = 0.3 + 0.7 * sm(v / 0.14); // the root is pinched and buried in the skull: no open tube end
      const a = u * Math.PI * 2, wv = eW * 0.5 * prof(v) * rootK, th = rootK * (eW * thick * 0.5 * (1 - 0.4 * v) + eW * 0.04) * Math.min(1, prof(v) * 1.8 + 0.3);
      const ca = Math.cos(a), sa = Math.sin(a);
      const cw = Math.sign(ca) * Math.pow(Math.abs(ca), 0.9), sw = Math.sign(sa) * Math.pow(Math.abs(sa), 0.85);
      // a hint of fur along the rim: small soft tufts
      const tuft = 1 + 0.045 * Math.pow(Math.abs(ca), 6) * Math.sin(v * 46 + (ca > 0 ? 0 : 1.7)) * Math.min(1, v * 4);
      const curlB = (look.curly ? 1 + 0.16 * Math.sin(u * 23) * Math.sin(v * 17) + 0.25 * Math.sin(Math.PI * Math.min(1, v * 1.2)) : earT === 'fluffy' ? 1 + 0.12 * Math.sin(u * 40) * Math.sin(v * 25) : 1) * tuft;
      if (mid) return add(c, mul(nn, sgn * cup * wv * (1 - ca * ca) * 0.5)); // the cupped mid-surface (for orientation)
      return add(c, add(mul(w, cw * wv * curlB), mul(nn, sgn * (sw * th * curlB + cup * wv * (1 - ca * ca) * 0.5))));
    };
    grid(nu, nv * 2, (u, v) => earPt(u, v, false), (p, u, v) => {
      const a = u * Math.PI * 2, sw = Math.sin(a), cw = Math.abs(Math.cos(a));
      // soft pink inner ear: strongest deep in the cup, fading to fur toward the rim, the tip and the root
      if ((earT === 'prick' || earT === 'tipped') && sw > 0) {
        const k = sm((0.78 - cw) / 0.45) * sm((sw - 0.05) / 0.4) * sm((0.88 - v) / 0.3) * sm((v - 0.04) / 0.15);
        return mixc(outerColSen, innerFur, 0.85 * k);
      }
      if (earT === 'tipped' && v > 0.7) return outerColSen;
      return outerColSen;
    }, (p, u, v) => { const w = sm((v - 0.25) / 0.5); return [[B['ear' + n + '0'], 1 - w], [B['ear' + n + '1'], w]]; }, { wrapU: true, centerFn: (u, v) => earPt(u, v, true) });
  }

  // ---- tail ----
  // One tube along the tail bones. Rings are spaced by need: a few for the closed root buried deep in the rump, many
  // across the seam where the tail leaves the body (the tube flares into the rump there, and its normals and colour
  // blend into the body surface, so there is no hard rim or polygon step), even spacing along the tail, and a dense,
  // rounded cap at the tip. Stubs are a soft dome. Plush / long coats get a softly lumpy, fluffy cross-section.
  let tailInfo = null;
  {
    const ROOT_IN = 0.28; // share of the tail length buried inside the rump
    const bushy = D.tailBushy, furry = D.fur === 'long' || D.fur === 'plush';
    const tb = Tb, td = tailDir;
    const side = norm(cross(td, [0, 1, 0])), upv = cross(side, td);
    const isStub = D.tailType === 'stub', isPom = D.tailType === 'pom';
    // curled tails (shiba, husky, pug): carried as a closed curl over the back. Their cross-section is deeper in the
    // curl plane than it is wide (a round, plump curl seen from behind, not a flat strap), and the pale underside
    // fur is on the inside of the curl (against the back) while the coat colour is on top.
    const curlT = Math.abs(look.tailCurl || 0) >= 2;
    // feathered plume (long coats): tapers to a fine tip, with a fringe of feathering hanging from the underside
    const feather = D.tailType === 'plume' && D.fur === 'long';
    const r0 = D.tailR0, r1 = D.tailR1 * (feather ? 0.72 : 1);
    const tipCol = look.tailTip ? pal.acc : null;
    const tc = (D.pattern === 'mask' && D.breed !== 'pug') || D.pattern === 'tan' ? pal.acc : null;
    const tf = clamp(2.2 * r0 / tLen, 0.12, isStub ? 0.7 : 0.45); // flare zone (share of the length)
    const flareK = isStub ? 0.7 : 0.42;
    // ring positions (t = share of the tail length from the base; < 0 buried)
    const TT = [];
    const span = (a, b, n) => { for (let k = 0; k < n; k++) TT.push(a + (b - a) * k / n); };
    // (bushy plumes and curls round off over a longer cap: a soft rounded tip, never a blunt, flat-cut end)
    const capT = isStub ? 0.25 : feather ? 0.76 : curlT || D.tailType === 'plume' ? 0.68 : 0.84;
    const NU = seg(feather || (curlT && bushy >= 1) ? 18 : 14), nSeam = seg(6), nCap = seg(feather || curlT ? 6 : 4); // (big plumes: more sides, a smooth tip)
    // (rings along the tail: as many as wanted, but the whole dog stays inside its ~12k triangle budget)
    const room = Math.floor((11960 - (G.idx.length / 3 + 2 * seg(20) * seg(12) * 2 + 70 + (isPom ? 2 * seg(14) * seg(10) : 0))) / (2 * NU)) - (2 + nSeam + nCap);
    const nMid = Math.max(3, Math.min(seg(Math.round(9 * Math.min(1.35, tLen / 0.3))), room));
    span(-ROOT_IN, -0.08, 2);
    span(-0.08, tf, nSeam);
    span(tf, capT, nMid);
    span(capT, 1.02, nCap);
    TT.push(1.02);
    const NTv = TT.length - 1;
    // radius profile (size-1 units)
    const radAt = (t) => {
      const vt = clamp(t, 0, 1.02);
      let r;
      if (isStub) {
        // a soft dome: widest at the body, round on top (no knob, no flat cap)
        const q = clamp(vt / 1.02, 0, 1);
        r = r0 * 0.95 * Math.sqrt(Math.max(0, 1 - q * q));
      } else {
        r = lerp(r0, r1, Math.pow(Math.min(1, vt), 0.8));
        r *= 1 + bushy * 0.55 * Math.sin(clamp((vt + 0.12) / 1.12, 0, 1) * Math.PI) * (furry ? 1 : 0.5);
        if (vt > capT) { const q = (vt - capT) / (1.02 - capT); r *= capT < 0.75 ? Math.pow(Math.max(0, 1 - q * q), 0.5) * (1 - 0.25 * q * q) : Math.sqrt(Math.max(0, 1 - q * q)); }
      }
      // flare into the rump (smooth: zero slope where it meets the plain tube)
      const f = t <= 0 ? 1 : 1 - sm(t / tf);
      r *= 1 + flareK * f * f;
      if (t < 0) r *= 1 - 0.45 * sm(-t / ROOT_IN); // the buried part tapers inward (stays well inside the rump)
      // closed, rounded root deep inside the body
      const rc = clamp((t + ROOT_IN) / 0.09, 0, 1);
      return r * Math.sqrt(rc * (2 - rc));
    };
    const tubePt = (u, v) => {
      const j = Math.round(v * NTv), t = TT[j], vt = Math.max(0, t), a = u * Math.PI * 2;
      const c = add(tb, mul(td, t * tLen));
      const r = radAt(t);
      const grow = sm((t - tf * 0.5) / Math.max(0.05, tf)); // fur detail only away from the seam
      const dn = Math.max(0, -Math.sin(a));
      let fluffB = bushy ? 1 + bushy * (D.fur === 'long' ? 0.45 * Math.min(1, vt * 2.5) : 0.12) * dn * grow : 1;
      let fz = furry || D.fur === 'curly' ? 1 + 0.07 * grow * Math.sin(a * 7 + t * 31) * (0.6 + 0.4 * Math.sin(a * 3 - t * 17)) : 1;
      let kS = 1, kU = 1;
      if (feather) {
        // the fringe: longest mid-tail, gone at the root and the tip; strands break its edge into soft points
        const env = Math.pow(Math.sin(Math.PI * clamp((vt - 0.05) / 0.9, 0, 1)), 0.8) * grow;
        const strands = 0.9 + 0.1 * Math.sin(a * 6 + vt * 5); // (soft, wavy fringe edge: no jagged facets)
        fluffB = 1 + 1.1 * env * Math.pow(dn, 1.6) * strands;
        kS = 0.86; // (a little narrower side to side: a plume, not a bottle brush)
      }
      if (curlT) { const g = sm((t - tf * 0.5) / Math.max(0.05, tf)); kS = 1 - 0.1 * g; kU = 1 + 0.3 * g; }
      return add(c, add(mul(side, Math.cos(a) * r * fz * kS), mul(upv, Math.sin(a) * r * fluffB * fz * kU)));
    };
    const tv0 = vcount();
    const gB = [0, 0, 0];
    if (!isStub) grid(NU, NTv, tubePt, (p, u, v) => {
      const t = TT[Math.round(v * NTv)];
      let c = pal.base;
      const a = u * Math.PI * 2;
      if (tc) {
        // pale underside (for a curl: it faces backward on the rising root and rims the outside of the loop)
        const sa = curlT ? -Math.sin(a) - 0.5 : -Math.sin(a) - 0.1;
        if (sa > 0) c = mixc(c, tc, sm(sa / 0.45) * (curlT ? sm((t - tf * 0.4) / tf) : 1));
      }
      if (tipCol) { const t0 = feather ? 0.74 + 0.015 * Math.sin(a * 3 + 1) : 0.72; if (t > t0 - 0.02) c = mixc(c, tipCol, sm((t - t0) / (feather ? 0.16 : 0.14))); }
      if (D.pattern === 'tricolor' && t < 0.6) c = mixc(c, pal.saddle, sm((0.6 - t) / 0.1) * 0.85);
      // at the seam the tail takes the colour of the coat it grows out of
      if (t < tf * 1.6) {
        const d = S.grad(p[0], p[1], p[2], h * 0.3, gB), w = (1 - sm(d / (r0 * 0.9))) * (1 - sm((t - tf * 0.6) / tf));
        if (w > 0) c = mixc(c, coatMix(p, gB, 'rump'), w * 0.85);
      }
      return c;
    }, (p, u, v) => {
      const t = TT[Math.round(v * NTv)];
      // the buried root and the flare ride partly on the pelvis, so the seam stays glued to the rump as the tail moves
      if (t < tf) {
        const wp = t < 0 ? 0.45 + 0.55 * sm(-t / 0.1) : 0.45 * (1 - sm(t / tf));
        const f = clamp(Math.max(0, t) * (NT - 1), 0, 1);
        return [[B.pelvis, wp], [B.tail0, (1 - wp) * (1 - f)], [B.tail1, (1 - wp) * f]].filter(x => x[1] > 0);
      }
      const f = clamp(t * (NT - 1), 0, NT - 1), k = Math.min(NT - 2, Math.floor(f)), w = sm(f - k);
      return [[B['tail' + k], 1 - w], [B['tail' + (k + 1)], w]];
    }, { wrapU: true, flip: true });
    // soften the seam: near the body surface the tube's normals turn toward the body's, so the light (and the
    // velvet rim) flows across the join instead of outlining it
    const tv1 = vcount(), tt = new Float32Array(tv1 - tv0);
    for (let q = tv0; q < tv1; q++) {
      const t = TT[Math.floor((q - tv0) / NU)]; tt[q - tv0] = t;
      if (t > tf * 1.6 && !isStub) continue;
      const p = [G.pos[q * 3], G.pos[q * 3 + 1], G.pos[q * 3 + 2]];
      const d = S.grad(p[0], p[1], p[2], h * 0.3, gB);
      // (a stub is all seam: its whole dome leans its shading toward the rump, so it reads as a soft fluffy mound)
      const w = isStub ? 0.7 * (1 - sm(t / 0.95)) : (1 - sm(d / (r0 * 1.1))) * (1 - sm((t - tf * 0.7) / tf)) * 0.9;
      if (w <= 0) continue;
      const n = norm(lerpv([G.nrm[q * 3], G.nrm[q * 3 + 1], G.nrm[q * 3 + 2]], gB, w));
      G.nrm[q * 3] = n[0]; G.nrm[q * 3 + 1] = n[1]; G.nrm[q * 3 + 2] = n[2];
    }
    // radii at the joints (+ tip) for the runtime collision model (size-1 units, bushy coat included)
    // (r: core radius for the body colliders, rMax: furthest the fluffy outside reaches, for the floor)
    const jr = [], jm = [];
    for (let i = 0; i <= NT; i++) {
      const t = Math.max(Math.min(1, i / NT), tf);
      jr.push(radAt(t) * (1 + bushy * (D.fur === 'long' ? 0.3 : 0.08)));
      let m = 0; for (let k = 0; k < NU; k++) { const q = sub(tubePt(k / NU, (TT.findIndex(x => x >= t - 1e-9) / NTv)), add(tb, mul(td, (TT.find(x => x >= t - 1e-9)) * tLen))); m = Math.max(m, len(q)); }
      jm.push(m);
    }
    L.tailV = isStub ? null : { v0: tv0, v1: tv1, t: tt, tf };
    L.tailR = { r: jr, rMax: jm }; L.tailCurly = curlT; L.curlTilt = look.curlTilt ?? 0.75;
    tailInfo = isStub ? null : { tv0, tv1, tt, tf, td };
    if (isPom) {
      const pc = add(tb, mul(td, tLen * 1.02));
      const pr = 0.045 * (1 + 0.2 * pp);
      blob(pc, [pr, 0, 0], [0, pr, 0], [0, 0, pr], seg(14), seg(10), () => pal.base, one(B['tail' + (NT - 1)]), {
        deform: (x, y, z, u, v) => { const k = 1 + 0.13 * Math.sin(u * 37) * Math.sin(v * 23); return [x * k, y * k, z * k]; } });
      L.tailR.r[NT] = Math.max(L.tailR.r[NT], pr); L.tailR.rMax[NT] = Math.max(L.tailR.rMax[NT], pr * 1.1);
    }
  }

  // fur tufts (plush / long / curly coats, full detail only): small tapered wedges lying along the hair flow, in the
  // coat colour and skinned like the skin under them; they break up the smooth silhouette into soft fur.
  if (!lod && (D.fur === 'plush' || D.fur === 'long')) {
    const OK = { rump: 1, waist: 1, chest: 1, brisket: 1, neck: 1, ruff: 1.4, thigh: 1, shoulder: 0.8, cheek: 1.2, head: 0.5, topknot: 1.5, pom: 1.5, feather: 1.3 };
    const curlyF = D.fur === 'curly';
    const tl = (curlyF ? 0.014 : D.fur === 'long' ? 0.026 : 0.02) * (1 + 0.15 * pp), tw = curlyF ? 0.011 : 0.008;
    const eyeTris = 2 * seg(20) * seg(12) * 2 + 70; // eye + highlight meshes (built below)
    const budget = Math.min(curlyF ? 200 : 300, Math.floor((11800 - (G.idx.length / 3 + eyeTris)) / 3));
    const cand = [];
    // (none right round the tail root: there the tail lies on / sweeps over the coat, and tufts would poke through it)
    const tR = D.tailR0 * 2.4 + 0.02, tR2 = tR * tR;
    for (let i = 0; i < vtag.length; i++) {
      const w = OK[TAGS[vtag[i]]]; if (!w) continue;
      const dx = G.pos[i * 3] - Tb[0], dy = G.pos[i * 3 + 1] - Tb[1], dz = G.pos[i * 3 + 2] - Tb[2];
      if (dx * dx + dy * dy + dz * dz < tR2) continue;
      cand.push(i, w);
    }
    // the tail's own fluff (plush / long coats): tufts lying along the tail toward the tip
    if (tailInfo && D.tailType !== 'stub') for (let q = tailInfo.tv0; q < tailInfo.tv1; q++) { const t = tailInfo.tt[q - tailInfo.tv0]; if (t > tailInfo.tf * 1.3 && t < (D.tailType === 'plume' && D.fur === 'long' ? 0.7 : 0.93)) cand.push(q, 1.15); }
    const nC = cand.length / 2, step = Math.max(1, nC / Math.max(1, budget));
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let q = 0; q < nC && budget > 0; q += step) {
      const k = Math.floor(q + rnd() * step * 0.9) % nC, i = cand[k * 2], wgt = cand[k * 2 + 1];
      const p = [G.pos[i * 3], G.pos[i * 3 + 1], G.pos[i * 3 + 2]], n = [G.nrm[i * 3], G.nrm[i * 3 + 1], G.nrm[i * 3 + 2]];
      // hair flow: back along the body and down, mostly lying on the coat
      let fl = tailInfo && i >= tailInfo.tv0 && i < tailInfo.tv1 ? tailInfo.td : [0, -0.55, -0.85]; fl = norm(sub(fl, mul(n, dot(fl, n))));
      // tufts lie almost flat along the coat (soft scallops on the silhouette, never spikes)
      const dir = norm(add(mul(n, curlyF ? 0.6 : 0.2), mul(fl, curlyF ? 0.5 : 1)));
      const L1 = tl * wgt * (0.55 + 0.4 * rnd()), sideA = norm(cross(n, fl));
      const c = [lin2(G.col[i * 3]), lin2(G.col[i * 3 + 1]), lin2(G.col[i * 3 + 2])];
      const cB = [lin2(G.colB[i * 4]), lin2(G.colB[i * 4 + 1]), lin2(G.colB[i * 4 + 2])], fa = G.colB[i * 4 + 3];
      const bw = [0, 1, 2, 3].map(a => [G.si[i * 4 + a], G.sw[i * 4 + a]]).filter(x => x[1] > 0);
      const base = add(p, mul(n, -tw * 0.6));
      const v0 = vcount();
      const tip = add(base, mul(dir, L1 + tw * 0.6));
      for (let a = 0; a < 3; a++) {
        const ang = a / 3 * Math.PI * 2;
        const off = add(mul(sideA, Math.cos(ang) * tw * 1.6), mul(norm(cross(dir, sideA)), Math.sin(ang) * tw * 0.6));
        pushV(add(base, off), n, c, bw, 0, cB, fa); // shaded exactly like the coat under it
      }
      pushV(tip, n, c, bw, 0, cB, fa);
      const P3 = (j) => [G.pos[j * 3], G.pos[j * 3 + 1], G.pos[j * 3 + 2]];
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
        const A = P3(v0 + a), Bp = P3(v0 + b), f = cross(sub(Bp, A), sub(tip, A));
        if (dot(f, sub(lerpv(A, Bp, 0.5), base)) >= 0) G.idx.push(v0 + a, v0 + b, v0 + 3); else G.idx.push(v0 + b, v0 + a, v0 + 3);
      }
    }
  }
  // ---------------- scale to metres & create geometry ----------------
  const sc = D.sc;
  const pos = new Float32Array(G.pos); for (let i = 0; i < pos.length; i++) pos[i] *= sc;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(G.nrm), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(G.col), 3));
  geo.setAttribute('aux', new THREE.BufferAttribute(new Float32Array(G.aux), 1));
  geo.setAttribute('colB', new THREE.BufferAttribute(new Float32Array(G.colB), 4));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(G.si), 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(G.sw), 4));
  geo.setIndex(G.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(G.idx, 1) : new THREE.Uint16BufferAttribute(G.idx, 1));
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  for (const k in rest) rest[k] = mul(rest[k], sc);

  // ---- eye geometry (both eyes, skinned to the eye bones) + highlights (skinned to head) ----
  const eyeGeo = eyeGeometry(eyes, re, sc, B, seg);
  const hlGeo = highlightGeometry(eyes, re, sc, B);

  // scaled layout for the runtime
  const Ls = scaleLayout(L, sc);
  Ls.bodyTris = bodyTris; Ls.tris = G.idx.length / 3 + eyeGeo.index.count / 3 + hlGeo.index.count / 3;
  Ls.buildMs = performance.now() - t0; Ls.prof = [tMesh - t0, tVerts - tMesh, performance.now() - tVerts];
  Ls.withers = (yc + cRy) * sc;
  Ls.length = ((Mt[2] + sR) - (zR - rRz)) * sc;
  return { geo, eyeGeo, hlGeo, boneDefs: bones, B, rest, L: Ls };
}

// Fresh THREE.Bone hierarchy for one dog instance (geometry may be shared through the cache).
export function makeBones(model) {
  const out = [];
  for (const d of model.boneDefs) {
    const b = new THREE.Bone(); b.name = d.name;
    const p = model.rest[d.name];
    if (d.parent != null) { const pp = model.rest[d.parent]; out[model.B[d.parent]].add(b); b.position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]); }
    else b.position.set(p[0], p[1], p[2]);
    out.push(b);
  }
  return out;
}

function z_(p) { return p[2]; }
function lin2(c) { return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; }
function lin(c) { c = c < 0 ? 0 : c > 1 ? 1 : c; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function lerpv(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

function scaleLayout(L, s) {
  const o = {};
  for (const k in L) {
    const v = L[k];
    if (Array.isArray(v) && v.length === 3 && typeof v[0] === 'number') o[k] = mul(v, s);
    else if (typeof v === 'number') o[k] = /^(NT|jawK)$/.test(k) ? v : v * s;
    else o[k] = v;
  }
  o.eyes = L.eyes.map(e => ({ ...e, c: mul(e.c, s) }));
  o.ears = L.ears.map(e => ({ ...e, base: mul(e.base, s), pts: e.pts.map(p => mul(p, s)) }));
  o.front = L.front.map(f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, mul(v, s)])));
  o.hind = L.hind.map(f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, mul(v, s)])));
  o.tailDir = L.tailDir; o.nDir = L.nDir; o.NT = L.NT; o.body = L.body;
  o.collar = { ...L.collar, c: mul(L.collar.c, s), r: L.collar.r * s, ravg: L.collar.ravg * s };
  o.tongue = Object.fromEntries(Object.entries(L.tongue).map(([k, v]) => [k, v * s]));
  o.chinR = L.chinR.map(v => v * s);
  return o;
}

function eyeGeometry(eyes, re, sc, B, seg) {
  const pos = [], nrm = [], uv = [], si = [], sw = [], idx = [], el = [], ef = [];
  const nu = seg(20), nv = seg(12);
  for (const [i, e] of eyes.entries()) {
    const b = B[i ? 'eyeR' : 'eyeL'];
    const v0 = pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let k = 0; k <= nu; k++) {
      const th = j / nv * Math.PI, ph = k / nu * Math.PI * 2;
      const lx = Math.sin(th) * Math.cos(ph), ly = Math.sin(th) * Math.sin(ph), lz = Math.cos(th);
      const n = add(add(mul(e.x, lx), mul(e.y, ly)), mul(e.f, lz));
      const p = add(e.c, mul(n, re));
      pos.push(p[0] * sc, p[1] * sc, p[2] * sc); nrm.push(n[0], n[1], n[2]);
      // planar front projection of the iris texture
      uv.push(lz > 0 ? 0.5 + lx * 0.5 : 0.02, lz > 0 ? 0.5 + ly * 0.5 : 0.02);
      el.push(lx, ly, lz, i); ef.push(e.f[0], e.f[1], e.f[2]);
      si.push(b, 0, 0, 0); sw.push(1, 0, 0, 0);
    }
    for (let j = 0; j < nv; j++) for (let k = 0; k < nu; k++) {
      const a = v0 + j * (nu + 1) + k, bb = a + 1, c = a + nu + 2, d = a + nu + 1;
      idx.push(a, d, c, a, c, bb);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('eyeL', new THREE.Float32BufferAttribute(el, 4));
  g.setAttribute('eyeF', new THREE.Float32BufferAttribute(ef, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx); g.computeBoundingSphere();
  return g;
}

function highlightGeometry(eyes, re, sc, B) {
  const pos = [], nrm = [], si = [], sw = [], idx = [], el = [];
  for (const [ei, e] of eyes.entries()) {
    const toE = (p) => { const q = sub(p, e.c); el.push(dot(q, e.x) / re, dot(q, e.y) / re, dot(q, e.f) / re, ei); };
    const spots = [[norm(add(add(mul(e.f, 0.78), mul(e.y, 0.5)), mul(e.x, 0.3))), 0.2], [norm(add(add(mul(e.f, 0.9), mul(e.y, -0.32)), mul(e.x, -0.22))), 0.09]];
    for (const [d, r] of spots) {
      const c = add(e.c, mul(d, re * 1.005));
      const v0 = pos.length / 3, nu = 16;
      const xa = norm(cross(d, [0, 1, 0])), ya = cross(xa, d);
      const eb = B[ei ? 'eyeR' : 'eyeL'];
      pos.push(c[0] * sc, c[1] * sc, c[2] * sc); nrm.push(d[0], d[1], d[2]); si.push(eb, 0, 0, 0); sw.push(1, 0, 0, 0); toE(c);
      for (let k = 0; k < nu; k++) {
        const a = k / nu * Math.PI * 2;
        const p = add(add(c, mul(xa, Math.cos(a) * re * r * 1.15)), mul(ya, Math.sin(a) * re * r));
        const pin = add(p, mul(d, -re * r * r * 0.5));
        pos.push(pin[0] * sc, pin[1] * sc, pin[2] * sc); nrm.push(d[0], d[1], d[2]); si.push(eb, 0, 0, 0); sw.push(1, 0, 0, 0); toE(pin);
        idx.push(v0, v0 + 1 + (k + 1) % nu, v0 + 1 + k);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setAttribute('eyeL', new THREE.Float32BufferAttribute(el, 4));
  g.setIndex(idx); g.computeBoundingSphere();
  return g;
}
