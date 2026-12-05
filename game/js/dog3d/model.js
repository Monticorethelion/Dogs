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
  const front = SIDES.map(s => {
    const S = [xF * s, yc - cRy * 0.2, zC + cRz * 0.05];
    const E = [xF * s * 1.02, legF + lr * 0.4, zC - cRz * 0.22];
    const W = [xF * s * 1.02, pw * 0.85, zC + cRz * 0.02];
    const Pc = [xF * s * 1.02, pw * 0.5, W[2] + pw * 0.5];
    const Sc = [xF * s * 0.55, yc + cRy * 0.45, zC - cRz * 0.12];
    return { S, E, W, Pc, Sc };
  });
  const hind = SIDES.map(s => {
    const H = [xH * s, yR - rRy * 0.2, zR + rRz * 0.05];
    const hl = H[1];
    const K = [xH * s * 1.04, H[1] - hl * 0.4, H[2] + hl * 0.2];
    const Hk = [xH * s * 1.04, hl * 0.3, H[2] - hl * 0.16];
    const A = [xH * s * 1.04, pw * 0.85, Hk[2] + hl * 0.04];
    const Pc = [xH * s * 1.04, pw * 0.5, A[2] + pw * 0.45];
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
  L.lipY = lipY; L.jawK = flat ? 1.0 : 0.62; // short jaws swing further to show the mouth
  const lipC = SIDES.map(s => [s * sR * (flat ? 0.98 : 0.84), lipY + sR * 0.04, Mt[2] - mLen - sR * 0.05]);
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
  const NT = 6;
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
  if (look.fluffBum) S.ell([0, yR + 0.005, zR - rRz * 0.55], [rRx * 0.85, rRy * 0.8, rRz * 0.55], { k: 0.04, tag: 'rump', bones: [B.pelvis], curl: 0.004, curlF: 150 });
  // neck
  const nR = D.neckR;
  S.cone(N0, Nm, nR * 1.12, nR * 0.98, { k: 0.06, tag: 'neck', bones: [B.neck1, B.neck2], t0: 0.4, t1: 1.4, curl, curlF });
  S.cone(Nm, N1, nR * 1.02, nR * 0.92, { k: 0.05, tag: 'neck', bones: [B.neck2, B.head], t0: 0.45, t1: 1.3, curl, curlF });
  if (look.ruff) S.ell(add(N0, mul(nDir, D.neckLen * 0.25)), [nR * 1.95, nR * 1.85, nR * 1.6], { k: 0.05, tag: 'ruff', bones: [B.neck1], curl: 0.006, curlF: 150, rot: [-(Math.PI / 2 - neckA) * 0.6, 0, 0] });
  if (D.fur === 'plush') S.ell(add(N0, mul(nDir, D.neckLen * 0.15)), [nR * 1.45, nR * 1.4, nR * 1.35], { k: 0.05, tag: 'ruff', bones: [B.neck1], curl: 0.003, curlF: 170 });
  // head
  const hw = D.breed === 'pug' ? 1.1 : D.breed === 'poodle' ? 0.92 : 1;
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
  // brow ridge
  for (const s of SIDES) S.ell([hR * 0.36 * s, Hc[1] + hR * 0.22, Hc[2] + hR * 0.62], [hR * 0.3, hR * 0.16, hR * 0.22], { k: 0.04, tag: 'head', bones: [B.head] });
  if (look.topknot) S.ell([0, Hc[1] + hR * 0.62, Hc[2] - hR * 0.02], [hR * 0.82, hR * 0.6, hR * 0.85], { k: 0.04, tag: 'topknot', bones: [B.head], curl: 0.009, curlF: 150 });
  // front legs
  for (const [i, s] of SIDES.entries()) {
    const n = i ? 'R' : 'L', f = front[i];
    S.cone(f.Sc, f.S, lr * 1.5, lr * 1.45, { k: 0.05, tag: 'shoulder', bones: [B['scap' + n], B['arm' + n]], t0: 0.3, t1: 1.2, curl, curlF });
    S.cone(f.S, f.E, lr * 1.4, lr * 1.05, { k: 0.04, tag: 'legF', bones: [B['arm' + n], B['fore' + n]], t0: 0.55, t1: 1.45, curl, curlF });
    S.cone(f.E, f.W, lr * 1.02, lr * 0.88, { k: 0.03, tag: 'legF', bones: [B['fore' + n], B['paw' + n]], t0: 0.6, t1: 1.4, curl, curlF });
    S.ell(f.Pc, [pw * 0.92, pw * 0.58, pw * 1.12], { k: 0.025, tag: 'paw', bones: [B['paw' + n]], curl, curlF });
    for (let t = -1; t <= 1; t++) S.ell(add(f.Pc, [t * pw * 0.42, -pw * 0.1, pw * 0.78 - Math.abs(t) * pw * 0.12]), [pw * 0.33, pw * 0.36, pw * 0.34], { k: 0.012, tag: 'toe', bones: [B['paw' + n]] });
    if (D.fur === 'long') S.ell(add(lerpv(f.E, f.W, 0.3), [0, 0, -lr * 1.2]), [lr * 0.7, lr * 2.3, lr * 1.05], { k: 0.03, tag: 'feather', bones: [B['fore' + n]], rot: [0.2, 0, 0], curl: 0.003, curlF: 160 });
    if (look.poms) S.ell(lerpv(f.E, f.W, 0.78), [lr * 1.8, lr * 1.8, lr * 1.8], { k: 0.02, tag: 'pom', bones: [B['fore' + n]], curl: 0.008, curlF: 170 });
  }
  // hind legs
  for (const [i, s] of SIDES.entries()) {
    const n = i ? 'R' : 'L', h = hind[i];
    const thc = lerpv(h.H, h.K, 0.42);
    const ang = Math.atan2(h.K[2] - h.H[2], h.H[1] - h.K[1]);
    S.ell(thc, [lr * 1.62 * (D.fur === 'long' ? 1.12 : 1), len(sub(h.K, h.H)) * 0.72, lr * 2.05], { k: 0.05, tag: 'thigh', bones: [B['thigh' + n]], rot: [-ang, 0, 0], curl, curlF });
    S.cone(h.K, h.Hk, lr * 1.12, lr * 0.82, { k: 0.035, tag: 'legH', bones: [B['shin' + n], B['meta' + n]], t0: 0.6, t1: 1.4, curl, curlF });
    S.cone(h.Hk, h.A, lr * 0.8, lr * 0.82, { k: 0.025, tag: 'legH', bones: [B['meta' + n], B['pawH' + n]], t0: 0.6, t1: 1.4, curl, curlF });
    S.ell(h.Pc, [pw * 0.9, pw * 0.56, pw * 1.08], { k: 0.025, tag: 'paw', bones: [B['pawH' + n]], curl, curlF });
    for (let t = -1; t <= 1; t++) S.ell(add(h.Pc, [t * pw * 0.4, -pw * 0.1, pw * 0.74 - Math.abs(t) * pw * 0.12]), [pw * 0.32, pw * 0.34, pw * 0.33], { k: 0.012, tag: 'toe', bones: [B['pawH' + n]] });
    if (look.poms) S.ell(lerpv(h.Hk, h.A, 0.6), [lr * 1.7, lr * 1.7, lr * 1.7], { k: 0.02, tag: 'pom', bones: [B['meta' + n]], curl: 0.008, curlF: 170 });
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
      m.muzzle = Math.max(m.muzzle, ed(-dl + sR * 0.2, sR * 0.4));
    }
    if (tag === 'chin') m.muzzle = Math.max(m.muzzle, 0.85);
    m.cheekLow = headish ? ed(Hc[1] - hR * 0.12 - y, hR * 0.25) * ed(z - Hc[2] + hR * 0.2, hR * 0.3) : 0;
    const neckRel = dot(sub(p, N0), fdn);
    m.throat = tag === 'neck' || tag === 'ruff' ? ed(neckRel + nR * 0.25, nR * 0.6) : 0;
    m.bib = (tag === 'brisket' || tag === 'chest' || tag === 'neck' || tag === 'ruff' || tag === 'shoulder') ? ed(z - zC + cRz * 0.05, cRz * 0.55) * ed(N0[1] + nR - y, cRy * 0.8) * ed(cRx * 0.75 - ax + cRx * 0.09, cRx * 0.45) : 0;
    m.bib = Math.max(m.bib, m.throat * 0.95);
    m.socks = legs ? ed(legF * 0.42 + pw - y, legF * 0.22 + 0.015) : 0;
    m.socksHigh = legs ? ed(legF * 0.85 + pw - y, legF * 0.2 + 0.01) : 0;
    m.blaze = headish ? ed(hR * (0.13 + 0.12 * sm((eyeY - y) / hR)) - ax, hR * 0.06) * ed(z - Hc[2] - hR * 0.1, hR * 0.25) * ed(Hc[1] + hR * 1.0 - y, hR * 0.2) : 0;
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
          a = tag === "chin" ? 1 : headish(tag) ? ed(sR * 1.12 - Math.hypot(qx, qy), sR * 0.4) * ed(p[2] - Hc[2] - hR * 0.15, hR * 0.3) : 0; soft = m.eyeArea * 0.5;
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
      const gm = Math.max(m.muzzle, m.eyeArea * 0.8, m.browSpot, m.cheekLow * 0.6, headish(tag) ? 0.2 : 0) * sen * 0.92;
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
  const TAGS = ['body', 'rump', 'waist', 'chest', 'brisket', 'neck', 'ruff', 'head', 'cheek', 'muzzle', 'topknot', 'shoulder', 'legF', 'paw', 'toe', 'feather', 'pom', 'thigh', 'legH'];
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
      const under = sm((-n[1] - 0.45) / 0.3) * sm((p[2] - J[2] - sR * 0.2) / (sR * 0.6)) * sm((sR * 1.05 - Math.abs(p[0])) / (sR * 0.3)) * sm((lipY - sR * 0.12 - p[1]) / (sR * 0.14));
      if (under > 0) { c = mixc(c, pal.lip, under * 0.8); cb = mixc(cb, pal.lip, under * 0.8); }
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
    const faceTag = new Set(['muzzle'].map(t => TAGS.indexOf(t)));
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
  for (const i of tris) G.idx.push(i);
  const vtag = Uint8Array.from(vtagA);
  const bodyTris = G.idx.length / 3;
  L.body = { vcount: vtag.length, icount: G.idx.length, vtag, TAGS };
  const tVerts = performance.now();

  // ---------------- parametric parts ----------------
  // generic grid surface: fn(u, v) -> point; u wraps (closed) if wrapU. Normals by face accumulation.
  function grid(nu, nv, fn, colFn, skinFn, o = {}) {
    const start = vcount(), i0 = G.idx.length;
    const cols = o.wrapU ? nu : nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i < cols; i++) {
      const u = i / nu, v = j / nv;
      const p = fn(u, v);
      pushV(p, [0, 1, 0], colFn(p, u, v), skinFn(p, u, v), o.aux ? o.aux(u, v) : 0);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const i1 = o.wrapU ? (i + 1) % nu : i + 1;
      const a = start + j * cols + i, b = start + j * cols + i1, c = start + (j + 1) * cols + i1, d = start + (j + 1) * cols + i;
      if (o.flip) G.idx.push(a, c, b, a, d, c); else G.idx.push(a, b, c, a, c, d);
    }
    orient(start, vcount(), i0, G.idx.length, o.center);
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
  // eyelid shells: partial spheres (rl) around the eye; the lid edge is a rolled rim with a dark lash line
  const lidCol = (p) => coatMix(p, [0, 0, 1], 'head');
  for (const [i, e] of eyes.entries()) {
    const n = i ? 'R' : 'L';
    for (const up of [1, -1]) {
      const b = B[(up > 0 ? 'lidU' : 'lidD') + n];
      const rl = re * (up > 0 ? 1.045 : 1.028), edge = up > 0 ? 1.12 : 0.95; // polar extent from the pole (rad)
      const ax = mul(e.y, up);
      grid(seg(11), seg(6), (u, v) => {
        const ph = (u - 0.5) * Math.PI * 1.3;
        let th = v * edge, r = rl;
        if (v > 0.84) { const k = (v - 0.84) / 0.16; th = edge + Math.sin(k * Math.PI) * 0.07; r = rl + Math.sin(k * Math.PI) * re * 0.025 - k * k * re * 0.08; }
        const lx = Math.sin(th) * Math.sin(ph), lz = Math.sin(th) * Math.cos(ph), ly = Math.cos(th);
        return add(e.c, add(add(mul(e.x, lx * r), mul(ax, ly * r)), mul(e.f, lz * r)));
      }, (p, u, v) => { const lc = mixc(lidCol(p), pal.shade, 0.25); return v > 0.6 ? mixc(lc, [0.1, 0.06, 0.05], sm((v - 0.6) / 0.14) * (up > 0 ? 1 : 0.35)) : lc; }, one(b), { center: e.c });
    }
  }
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
  // ---- mouth details: the lips themselves are SDF flews (see the SDF body); here only the philtrum ----
  {
    const lipY = L.lipY, nb = L.noseTip;
    // philtrum: a short soft groove from the nose to the lip
    const phil = [];
    for (let k = 0; k <= 3; k++) { const q = k / 3; const p = [0, lerp(nb[1] - sR * 0.3, lipY + sR * 0.05, q), Mt[2] + sR * 0.5]; phil.push(onSurf(p, [0, p[1], Mt[2] - sR * 0.6], sR * 0.02)); }
    tube(phil, (v) => sR * 0.04 * (1 - 0.3 * v), (p) => mixc(pal.lip, coatMix(p, [0, 0, 1], 'muzzle'), 0.25), one(B.head), 4);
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
  // ---- jaw: chin + mouth bag + tongue ----
  const jawLen = Math.max(sR * 1.1, Mt[2] - J[2]);
  {
    // the chin tucks in under the upper lip (no ledge): set back from the muzzle front, top hidden by the lip roll
    const cz = flat ? Mt[2] - sR * 0.5 : lerp(J[2], Mt[2], 0.5) - sR * 0.22, cy = Mt[1] - sR * (flat ? 0.72 : 0.6);
    const cr = [sR * (flat ? 0.7 : 0.62), sR * 0.4, (Mt[2] - J[2]) * 0.42 + sR * 0.04];
    L.chin = [0, cy, cz]; L.chinR = cr;
    const chinTop = (p) => (p[1] - cy) / cr[1];
    blob([0, cy, cz], [cr[0], 0, 0], [0, cr[1], 0], [0, 0, cr[2]], seg(14), seg(9), (p) => {
      const t = chinTop(p);
      if (t > 0.55) return pal.mouth;
      const c = coatMix(p, [0, -1, 0], 'chin');
      return t > 0.25 ? mixc(c, pal.lip, sm((t - 0.25) / 0.2)) : c;
    }, one(B.jaw), { deform: (x, y, z) => [x * (1 - 0.15 * Math.max(0, z)), y < 0 ? y * (1 + 0.2 * (1 - z * z)) : y * 0.6, z] });
    // mouth bag: upper half rides with the head, lower half with the jaw (stretches when the mouth opens)
    const bc = [0, lerp(cy, Mb[1], 0.42), lerp(J[2], Mt[2], 0.45)];
    const bh = (Mb[1] - cy) * 0.55;
    blob(bc, [sR * 0.82, 0, 0], [0, bh, 0], [0, 0, (Mt[2] - J[2]) * 0.55], seg(12), seg(8), (p) => mixc(pal.mouth, [0.5, 0.17, 0.2], sm((bc[2] - p[2]) / (jawLen * 0.5))),
      (p) => { const w = sm((p[1] - bc[1] + bh * 0.4) / (bh * 0.8)); return [[B.head, w], [B.jaw, 1 - w]]; }, { aux: () => 0.6 });
    // tongue (two bones so it can loll and droop)
    const tl = (Mt[2] - J[2]) * 0.92 + sR * 0.2, tw = sR * 0.6, tt = sR * 0.26;
    const tz0 = J[2] + sR * 0.1, ty = cy + cr[1] * 0.45;
    bone('tongue0', 'jaw', [0, ty, tz0]);
    bone('tongue1', 'tongue0', [0, ty, tz0 + tl * 0.55]);
    L.tongue = { tl, tw, tt, ty, tz0 };
    grid(seg(16), seg(14), (u, v0) => {
      const v = Math.sin(v0 * Math.PI / 2); // rows bunch up toward the round tip
      const a = u * Math.PI * 2, z = tz0 + v * tl;
      const wv = tw * (0.75 + 0.25 * Math.sin(Math.min(1, v * 1.4) * Math.PI / 2)) * (v > 0.7 ? Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.7) / 0.3, 2))) : 1);
      const groove = 1 - 0.35 * Math.pow(Math.max(0, Math.sin(a)), 8);
      return [Math.cos(a) * wv, ty + Math.sin(a) * tt * groove * (v > 0.7 ? Math.max(0.25, Math.sqrt(wv / tw)) : 1), z];
    }, (p, u, v) => mixc(pal.tongue, [0.85, 0.36, 0.42], 0.3 * (1 - v)), (p, u, v) => {
      const w = sm((Math.sin(v * Math.PI / 2) - 0.35) / 0.35); return [[B.tongue0, 1 - w], [B.tongue1, w]];
    }, { wrapU: true, aux: () => 0.8, flip: true });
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
    const base = sub(ps, mul(dir, hR * 0.14));
    // centreline + width axis per type (rest shape)
    let pts = [], wAx;
    const N = 8;
    const out = [s, 0, 0];
    if (earT === 'prick' || earT === 'tipped') {
      const up = norm([0.32 * s, 1, -0.12]);
      wAx = norm(cross([0, 0, 1], up)); // across the ear
      for (let k = 0; k <= N; k++) pts.push(add(base, mul(up, eL * k / N)));
    } else if (earT === 'button') {
      const o1 = norm([s, 0.55, 0.15]);
      for (let k = 0; k <= N; k++) { const t = k / N; const a = t * 2.0; pts.push(add(base, add(mul(o1, eL * 0.5 * Math.sin(Math.min(a, 1.4)) / 1.0), [0, -eL * 0.55 * sm((t - 0.35) / 0.65), eL * 0.45 * sm((t - 0.3) / 0.7)]))); }
      wAx = [0, 0, 1];
    } else {
      // hanging ears: go outward a little, then fold down
      // hanging ears: rise a little out of the skull, then hang down hugging the side of the head
      const lift = earT === 'flop' ? 0.22 : 0.12;
      const gap = eW * (earT === 'fluffy' ? 0.2 : 0.09);
      let px = Math.abs(base[0]);
      for (let k = 0; k <= N; k++) {
        const t = k / N;
        const y = base[1] + eL * lift * Math.sin(Math.min(1, t * 3) * Math.PI) * 0.35 - eL * sm(t * 1.05) * 0.95;
        const z = base[2] + eL * (earT === 'flop' ? 0.1 : 0.04) * t;
        const hit = S.surfaceFrom([0, y, z], [s, 0, 0], hR * 2.5);
        const sx = Math.abs(hit[0]);
        px = k === 0 ? px : Math.max(px * 0.97, sx + gap * (1 + 2.2 * t * t));
        pts.push([s * px, y, z]);
      }
      wAx = [0, 0, 1];
    }
    const b1 = bone('ear' + n + '0', 'head', base);
    bone('ear' + n + '1', 'ear' + n + '0', pts[Math.round(N * 0.5)]);
    L.ears.push({ base, pts, wAx, s, n });
    const thick = (earT === 'fluffy' ? 0.42 : earT === 'prick' || earT === 'tipped' ? 0.3 : earT === 'button' ? 0.22 : 0.22) * (D.earThick || 1);
    const cup = earT === 'prick' || earT === 'tipped' ? 0.45 : earT === 'fluffy' ? 0 : 0.05;
    const prof = (v) => {
      if (earT === 'prick' || earT === 'tipped') return Math.pow(1 - v, 0.85) * (1 - 0.15 * v) + 0.06 * Math.sin(v * Math.PI);
      if (earT === 'button') return 0.75 + 0.35 * Math.sin(v * Math.PI) - 0.5 * Math.max(0, v - 0.75) / 0.25 * (v > 0.75 ? 1 : 0);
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
    const innerFur = D.breed === 'husky' || D.breed === 'shiba' ? mixc(pal.acc, pal.inner, 0.35) : pal.inner;
    const nu = seg(12), nv = NN - 1;
    grid(nu, nv * 2, (u, v) => {
      const kf = v * (NN - 1), k = Math.min(NN - 2, Math.floor(kf)), f = kf - k;
      const c = lerpv(pts[k], pts[k + 1], f);
      const [w, nn] = nAx[Math.round(kf)];
      const sgn = dot(nn, innerDir) >= 0 ? 1 : -1;
      const a = u * Math.PI * 2, wv = eW * 0.5 * prof(v), th = (eW * thick * 0.5 * (1 - 0.45 * v) + eW * 0.03) * Math.min(1, prof(v) * 1.6 + 0.2);
      const ca = Math.cos(a), sa = Math.sin(a);
      const cw = Math.sign(ca) * Math.pow(Math.abs(ca), hangEar ? 0.8 : 0.65), sw = Math.sign(sa) * Math.pow(Math.abs(sa), hangEar ? 1 : 0.8);
      const curlB = earT === 'fluffy' ? 1 + 0.12 * Math.sin(u * 40) * Math.sin(v * 25) : 1;
      return add(c, add(mul(w, cw * wv * curlB), mul(nn, sgn * (sw * th * curlB + cup * wv * (1 - ca * ca) * 0.5))));
    }, (p, u, v) => {
      const a = u * Math.PI * 2, sw = Math.sin(a), cw = Math.abs(Math.cos(a));
      if ((earT === 'prick' || earT === 'tipped') && sw > 0.15 && cw < 0.82 && v < 0.9) return mixc(innerFur, outerColSen, sm((cw - 0.55) / 0.27) + 0.1);
      if (earT === 'tipped' && v > 0.7) return outerColSen;
      return outerColSen;
    }, (p, u, v) => { const w = sm((v - 0.25) / 0.5); return [[B['ear' + n + '0'], 1 - w], [B['ear' + n + '1'], w]]; }, { wrapU: true });
  }

  // ---- tail ----
  {
    const NTv = seg(18), bushy = D.tailBushy;
    const tb = Tb, td = tailDir;
    const side = norm(cross(td, [0, 1, 0])), upv = cross(side, td);
    const r0 = D.tailR0, r1 = D.tailR1;
    const isStub = D.tailType === 'stub', isPom = D.tailType === 'pom';
    const tipCol = look.tailTip ? pal.acc : null;
    const tc = (D.pattern === 'mask' && D.breed !== 'pug') || D.pattern === 'tan' ? pal.acc : null;
    grid(seg(12), NTv, (u, v) => {
      const a = u * Math.PI * 2;
      const c = add(tb, mul(td, (v * 1.02 - 0.06) * tLen));
      let r = lerp(r0, r1, Math.pow(v, 0.8)) * (1 + bushy * 0.7 * Math.sin(Math.min(1, v * 1.3) * Math.PI) * (D.fur === 'long' || D.fur === 'plush' ? 1 : 0.5));
      if (isStub) r = r0 * (1.1 - 0.2 * v);
      // rounded tip
      if (v > 0.84) r *= Math.sqrt(Math.max(0.0, 1 - Math.pow((v - 0.84) / 0.16, 2)));
      if (v < 0.01) r *= 0.9;
      const fluffB = bushy ? 1 + bushy * 0.35 * Math.max(0, -Math.sin(a)) : 1;
      const fz = D.fur === 'plush' || D.fur === 'long' ? 1 + 0.06 * Math.sin(a * 7 + v * 30) : 1;
      return add(c, add(mul(side, Math.cos(a) * r * fz), mul(upv, Math.sin(a) * r * fluffB * fz)));
    }, (p, u, v) => {
      let c = pal.base;
      const a = u * Math.PI * 2;
      if (tc && Math.sin(a) < 0.1) c = mixc(c, tc, sm((-Math.sin(a) + 0.1) / 0.4));
      if (tipCol && v > 0.78) c = mixc(c, tipCol, sm((v - 0.78) / 0.07));
      if (D.pattern === 'tricolor' && v < 0.6 && !(v > 0.78)) c = mixc(c, pal.saddle, sm((0.6 - v) / 0.1) * 0.85);
      return c;
    }, (p, u, v) => {
      const f = clamp(v * (NT - 1), 0, NT - 1), k = Math.min(NT - 2, Math.floor(f)), w = sm(f - k);
      return [[B['tail' + k], 1 - w], [B['tail' + (k + 1)], w]];
    }, { wrapU: true, flip: true });
    if (isPom) {
      const pc = add(tb, mul(td, tLen * 1.02));
      const pr = 0.045 * (1 + 0.2 * pp);
      blob(pc, [pr, 0, 0], [0, pr, 0], [0, 0, pr], seg(14), seg(10), () => pal.base, one(B['tail' + (NT - 1)]), {
        deform: (x, y, z, u, v) => { const k = 1 + 0.13 * Math.sin(u * 37) * Math.sin(v * 23); return [x * k, y * k, z * k]; } });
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
function lin(c) { c = c < 0 ? 0 : c > 1 ? 1 : c; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function lerpv(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

function scaleLayout(L, s) {
  const o = {};
  for (const k in L) {
    const v = L[k];
    if (Array.isArray(v) && v.length === 3 && typeof v[0] === 'number') o[k] = mul(v, s);
    else if (typeof v === 'number') o[k] = /^(NT)$/.test(k) ? v : v * s;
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
  const pos = [], nrm = [], uv = [], si = [], sw = [], idx = [];
  const nu = seg(16), nv = seg(10);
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
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx); g.computeBoundingSphere();
  return g;
}

function highlightGeometry(eyes, re, sc, B) {
  const pos = [], nrm = [], si = [], sw = [], idx = [];
  for (const e of eyes) {
    const spots = [[norm(add(add(mul(e.f, 0.78), mul(e.y, 0.5)), mul(e.x, 0.3))), 0.2], [norm(add(add(mul(e.f, 0.9), mul(e.y, -0.32)), mul(e.x, -0.22))), 0.09]];
    for (const [d, r] of spots) {
      const c = add(e.c, mul(d, re * 1.005));
      const v0 = pos.length / 3, nu = 16;
      const xa = norm(cross(d, [0, 1, 0])), ya = cross(xa, d);
      pos.push(c[0] * sc, c[1] * sc, c[2] * sc); nrm.push(d[0], d[1], d[2]); si.push(B.head, 0, 0, 0); sw.push(1, 0, 0, 0);
      for (let k = 0; k < nu; k++) {
        const a = k / nu * Math.PI * 2;
        const p = add(add(c, mul(xa, Math.cos(a) * re * r * 1.15)), mul(ya, Math.sin(a) * re * r));
        const pin = add(p, mul(d, -re * r * r * 0.5));
        pos.push(pin[0] * sc, pin[1] * sc, pin[2] * sc); nrm.push(d[0], d[1], d[2]); si.push(B.head, 0, 0, 0); sw.push(1, 0, 0, 0);
        idx.push(v0, v0 + 1 + (k + 1) % nu, v0 + 1 + k);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx); g.computeBoundingSphere();
  return g;
}
