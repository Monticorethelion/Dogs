// The four shopkeepers of Market Lane as soft 3D toys: Bramble (hedgehog), Clementine (cat), Hazel (rabbit), Mags (magpie),
// and Mari, who runs Hazelbrook Rescue (the only person among them).
//   const k = makeKeeper('bramble' | 'clementine' | 'hazel' | 'mags' | 'mari')
//     -> { root, h, top, who, update(dt), setMood('idle' | 'wave' | 'happy' | 'sad'), setGlow(0..1), setLook(yaw | null), setTalk(bool), dispose() }
// Feet at y = 0, facing +Z, h = height in metres without ears (top = with ears). A bust behind a counter: hide everything
// under y = 0.3. setGlow lights a keeper from within its own colours (a lit shop at night, without another light).
// makeKeeper(who, { detail: 0.55 }) is a lighter one for a keeper seen small.
// Each keeper is two draw calls: every part rides on a bone of one small skeleton (matte mesh + glossy eyes and beads).
//   glowMat(options) -> { mat, u }   vertex-colour material with that same glow (u.value), shared with street3d.js
import { THREE } from '../gfx/gfx.js';
import { kit, roundedBox as roundedBox0, blob as blob0, lathe as lathe0, vcMat, matrixOf, canvasTex } from '../room3d/kit.js';

const PI = Math.PI, INK = '#3b2a22';
const ease = (a, b, dt, r) => a + (b - a) * (1 - Math.exp(-dt * r));

export function glowMat(o = {}) {
  const mat = vcMat(o), u = { value: 0 };
  mat.onBeforeCompile = s => {
    s.uniforms.uGlow = u;
    s.fragmentShader = 'uniform float uGlow;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uGlow;');
  };
  mat.customProgramCacheKey = () => 'vcglow';
  return { mat, u };
}

// detail: 1 for close-ups, less for keepers seen small in a window (set while a keeper is being built)
let Q = 1; const seg = (n, lo) => Math.max(lo, Math.round(n * Q));
const blob = (x, y, z, a = 14, b = 10) => blob0(x, y, z, seg(a, 5), seg(b, 4)), roundedBox = (w, h, d, r2, a = 12, b = 9) => roundedBox0(w, h, d, r2, seg(a, 6), seg(b, 4)), lathe = (p, n = 24) => lathe0(p, seg(n, 10));
// a bent round bar in the XY plane; mid = direction its middle points to (-PI/2 = a smile, PI/2 = a hill)
const arc = (r, t, len, mid) => new THREE.TorusGeometry(r, t, seg(6, 4), seg(14, 7), len).rotateZ(mid - len / 2);
const cone = (r, h, n = 6) => new THREE.ConeGeometry(r, h, n, 1).translate(0, h / 2, 0);
const tube = (pts, r, n = 20) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), seg(n, 4), r, seg(7, 4), false);

// parts that ride on named bones, merged into two skinned meshes
function puppet() {
  const bones = {}, order = [], at = {}, sets = [{ k: kit(), idx: [] }, { k: kit(), idx: [] }];
  return {
    bones,
    bone(name, parent, x, y, z) {
      const b = new THREE.Bone(); b.position.set(x, y, z); b.name = name; bones[name] = b; order.push(b);
      const p = parent ? at[parent] : [0, 0, 0]; at[name] = [p[0] + x, p[1] + y, p[2] + z]; if (parent) bones[parent].add(b);
    },
    add(name, geo, color, o = {}, gloss = false) {
      const s = sets[gloss ? 1 : 0], m = matrixOf(o).premultiply(new THREE.Matrix4().makeTranslation(...at[name]));
      s.k.add(geo, color, { m, vary: o.vary }); s.idx.push([order.indexOf(bones[name]), s.k.parts.at(-1).attributes.position.count]);
    },
    build() {
      const root = new THREE.Group(), u = [], mats = [], base = order[0]; root.add(base); root.updateMatrixWorld(true);
      const skel = new THREE.Skeleton(order);
      sets.forEach((s, i) => {
        const g = s.k.geometry(); g.deleteAttribute('uv');
        const n = g.attributes.position.count, si = new Uint8Array(n * 4), sw = new Float32Array(n * 4); let o = 0;
        for (const [b, c] of s.idx) for (let j = 0; j < c; j++, o++) { si[o * 4] = b; sw[o * 4] = 1; }
        g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
        const gm = glowMat(i ? { roughness: 0.22 } : { roughness: 0.86 }), m = new THREE.SkinnedMesh(g, gm.mat);
        m.frustumCulled = false; m.bind(skel, new THREE.Matrix4()); m.castShadow = !i; m.receiveShadow = !i; root.add(m); u.push(gm.u); mats.push(gm.mat);
      });
      return { root, u, dispose() { root.removeFromParent(); root.traverse(o => { if (o.geometry) o.geometry.dispose(); }); mats.forEach(m => m.dispose()); skel.dispose(); } };
    },
  };
}

export function makeKeeper(who = 'bramble', { detail = 1, tail = 1 } = {}) {
  Q = detail;
  const P = puppet(), B = P.bones;
  const HR = who === 'mags' ? [0.235, 0.215, 0.215] : [0.265, 0.232, 0.225], HY = 0.2;
  P.bone('hips', null, 0, 0, 0); P.bone('body', 'hips', 0, 0, 0); P.bone('head', 'body', 0, 0.5, 0.01);
  P.bone('armR', 'body', 0.175, 0.43, 0.03); P.bone('armL', 'body', -0.175, 0.43, 0.03);
  // front of the head at (x, y from the head's middle)
  const hz = (x, y) => HR[2] * Math.sqrt(Math.max(0.05, 1 - (x / HR[0]) ** 2 - (y / HR[1]) ** 2));
  const face = ({ smile = false, ex = 0.098, ey = 0.02, r = 0.034, mz, my, mw = 0.04, eye = null, happyCol = INK, ez = 0 }) => {
    for (const [n, s] of [['L', -1], ['R', 1]]) {
      const z = hz(ex, ey) + ez;
      P.bone('eye' + n, 'head', s * ex, HY + ey, z); P.bone('smile' + n, 'head', s * ex, HY + ey - 0.012, z + 0.012); P.bone('brow' + n, 'head', s * ex, HY + ey + r * 1.75, hz(ex, ey + r * 1.75) + ez + 0.004);
      if (eye) eye('eye' + n, s); else {
        P.add('eye' + n, blob(r * 0.86, r * 1.08, r * 0.5, 14, 10), '#2c1d18', {}, true);
        P.add('eye' + n, blob(r * 0.3, r * 0.33, r * 0.16, 8, 6), '#ffffff', { p: [-r * 0.26, r * 0.4, r * 0.42] }, true); P.add('eye' + n, blob(r * 0.15, r * 0.15, r * 0.1, 6, 5), '#ffffff', { p: [r * 0.28, -r * 0.4, r * 0.44] }, true);
      }
      P.add('smile' + n, arc(r * 1.02, r * 0.2, 2.3, PI / 2), happyCol);
      P.add('brow' + n, tube([[-0.03, s * 0.014, 0], [0, 0.004, 0.004], [0.03, -s * 0.014, 0]], 0.0075, 6), happyCol);
    }
    if (mz == null) return;
    P.bone('mIdle', 'head', 0, HY + my, mz); P.bone('mOpen', 'head', 0, HY + my, mz - 0.004); P.bone('mSad', 'head', 0, HY + my - 0.014, mz);
    if (smile) P.add('mIdle', arc(mw * 1.05, 0.0068, 1.9, -PI / 2), '#8f3f32', { p: [0, mw * 0.72, -0.002] }); else P.add('mIdle', arc(mw * 0.62, 0.0062, 2.3, -PI / 2), INK, { p: [-mw * 0.56, 0.012, 0] }); if (!smile) P.add('mIdle', arc(mw * 0.62, 0.0062, 2.3, -PI / 2), INK, { p: [mw * 0.56, 0.012, 0] });
    P.add('mOpen', new THREE.SphereGeometry(1, 14, 6, 0, PI * 2, PI / 2, PI / 2), '#8f3a34', { p: [0, 0.012, 0], s: [mw * 1.05, mw * 1.3, 0.018] }); P.add('mOpen', blob(mw * 0.6, mw * 0.42, 0.014, 10, 6), '#f08a86', { p: [0, -mw * 0.72, 0.01] });
    P.add('mSad', arc(mw * 0.8, 0.0062, 1.9, PI / 2), INK, { p: [0, -mw * 0.3, 0] });
  };
  const cheeks = (col, x, y) => { for (const s of [-1, 1]) P.add('head', blob(0.036, 0.024, 0.012, 10, 7), col, { p: [s * x, HY + y, hz(x, y) + 0.001], r: [0, s * 0.75, 0] }); };
  const arm = (sleeve, paw, len = 0.17, rr = 0.052) => { for (const n of ['armR', 'armL']) { P.add(n, new THREE.CapsuleGeometry(rr, len, seg(4, 2), seg(10, 7)), sleeve, { p: [0, -len / 2, 0] }); P.add(n, blob(rr * 1.12, rr * 1.12, rr * 1.05, 12, 8), paw, { p: [0, -len - 0.045, 0.005] }); } };
  const feet = col => { for (const s of [-1, 1]) P.add('hips', blob(0.085, 0.045, 0.12, 12, 8), col, { p: [s * 0.1, 0.042, 0.06] }); };
  const torso = (col, wide = 1, bone = 'body') => P.add(bone, lathe(new THREE.SplineCurve([[0.001, 0.05], [0.17, 0.055], [0.235, 0.12], [0.245, 0.2], [0.225, 0.31], [0.185, 0.41], [0.13, 0.485], [0.07, 0.52], [0.001, 0.525]].map(p => new THREE.Vector2(...p))).getPoints(seg(18, 9)).map(p => [p.x, p.y]), 26), col, { s: [wide, 1, wide * 0.9] });
  // radius of the torso at height y (to lay clothes and buttons on it)
  const tr = y => { const L = [[0.12, 0.235], [0.2, 0.245], [0.31, 0.225], [0.41, 0.185], [0.485, 0.13], [0.52, 0.07]]; for (let i = 1; i < L.length; i++) if (y <= L[i][0]) { const u = (y - L[i - 1][0]) / (L[i][0] - L[i - 1][0]); return L[i - 1][1] + (L[i][1] - L[i - 1][1]) * u; } return 0.07; };
  const on = (x, y, out = 0.004) => { const r = tr(y); return [x, y, Math.sqrt(Math.max(0, r * r - x * x)) * 0.9 + out]; };
  const whiskers = (col, y) => { for (const s of [-1, 1]) for (const k of [-1, 1]) P.add('head', new THREE.CylinderGeometry(0.0022, 0.0034, 0.17, 4).rotateZ(PI / 2), col, { p: [s * 0.205, HY + y - k * 0.02, 0.165], r: [0, s * 0.35, s * k * -0.13] }); };
  let h = 1.0, top = 1.0, restY = 0, badge = null;

  if (who === 'bramble') {
    const skin = '#f3dfc0', arms = '#e8cfa8', spine = '#6e4a31', tip = '#a67a57';
    feet(arms); torso(skin, 1.06);
    // the spiny coat: a shell behind head and back, with two-tone quills
    P.add('body', blob(0.27, 0.3, 0.2, 18, 12), spine, { p: [0, 0.32, -0.1] });
    P.add('head', blob(0.305, 0.285, 0.24, 20, 14), spine, { p: [0, HY + 0.01, -0.075] });
    const up = new THREE.Vector3(0, 1, 0), quill = (bone, c, R, n, zmax, s) => {
      for (let i = 0; i < n; i++) {
        const y = 1 - (i + 0.5) / n * 2, a = i * 2.39996, q = Math.sqrt(1 - y * y), d = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q);
        if (d.z > zmax || (bone === 'head' && y < -0.55) || (bone === 'body' && (y > 0.5 || y < -0.62))) continue;
        const p = d.clone().multiply(new THREE.Vector3(...R)), dir = d.clone().add(new THREE.Vector3(0, 0.18, -0.12)).normalize(), m = q2 => new THREE.Euler().setFromQuaternion(q2), e = m(new THREE.Quaternion().setFromUnitVectors(up, dir));
        const o = k => ({ p: [c[0] + p.x + dir.x * k, c[1] + p.y + dir.y * k, c[2] + p.z + dir.z * k], r: [e.x, e.y, e.z] });
        P.add(bone, cone(0.043 * s, 0.13 * s, seg(6, 4)), i % 3 ? spine : '#7d563a', o(-0.02)); if (Q > 0.8 || i % 2) P.add(bone, cone(0.0165 * s, 0.05 * s, 5), tip, o(-0.02 + 0.083 * s));
      }
    };
    quill('head', [0, HY + 0.01, -0.075], [0.3, 0.28, 0.235], 120, 0.42, 1); quill('body', [0, 0.32, -0.1], [0.265, 0.295, 0.195], 80, 0.05, 0.95);
    P.add('head', blob(...HR, 24, 16), skin, { p: [0, HY, 0] });
    for (const s of [-1, 1]) { P.bone(s < 0 ? 'earL' : 'earR', 'head', s * 0.215, HY + 0.13, 0.06); const e = s < 0 ? 'earL' : 'earR'; P.add(e, blob(0.058, 0.062, 0.032, 12, 8), '#b98a63', { p: [s * 0.012, 0.018, 0] }); P.add(e, blob(0.036, 0.04, 0.02, 10, 7), '#f0b7a4', { p: [s * 0.012, 0.016, 0.02] }); }
    // a long little snout
    P.add('head', blob(0.105, 0.078, 0.1, 16, 12), skin, { p: [0, HY - 0.055, 0.2] }); P.add('head', blob(0.062, 0.05, 0.07, 14, 10), '#f8e9d0', { p: [0, HY - 0.05, 0.268] });
    P.add('head', blob(0.034, 0.027, 0.026, 12, 9), '#33231d', { p: [0, HY - 0.024, 0.333] }, true); P.add('head', blob(0.009, 0.006, 0.005, 6, 5), '#ffffff', { p: [-0.01, HY - 0.011, 0.353] }, true);
    face({ ex: 0.108, ey: 0.036, r: 0.036, mz: 0.262, my: -0.098, mw: 0.05 }); cheeks('#f2a58c', 0.176, -0.045);
    // flat cap
    const cap = '#cf6248'; P.add('head', blob(0.215, 0.085, 0.2, 20, 12), cap, { p: [0.0, HY + 0.215, 0.015], r: [0.12, 0, -0.06] }); P.add('head', blob(0.15, 0.02, 0.1, 16, 8), '#a84f39', { p: [0, HY + 0.185, 0.185], r: [0.28, 0, -0.03] }); P.add('head', blob(0.024, 0.018, 0.024, 8, 6), '#a84f39', { p: [0.006, HY + 0.3, 0.0] });
    // green apron with a pocket and a biscuit in it
    const ap = '#5fae5a'; P.add('body', new THREE.SphereGeometry(1, 20, 10, 0.62, PI - 1.24, 0.72, 1.55), ap, { p: [0, 0.26, 0.0], s: [0.276, 0.27, 0.25] });
    P.add('body', roundedBox(0.16, 0.085, 0.02, 0.009, 8, 5), '#4b9447', { p: [0, 0.185, 0.246], r: [0.1, 0, 0] }); P.add('body', new THREE.CylinderGeometry(0.034, 0.034, 0.014, 14).rotateX(PI / 2), '#d79a55', { p: [0.03, 0.238, 0.242] });
    for (const s of [-1, 1]) P.add('body', tube([[s * 0.09, 0.42, 0.166], [s * 0.115, 0.475, 0.09], [s * 0.1, 0.5, -0.02]], 0.014, 8), '#fff6ea');
    arm(arms, skin); h = 1.02; top = 1.12;
  } else if (who === 'clementine') {
    const fur = '#b8b0c8', pale = '#ece6f2', dress = '#7d3a62';
    feet(fur); torso(dress, 1.04);
    for (let j = 0; j < 5; j++) for (let i = 0; i < 9; i++) { const y = 0.12 + j * 0.072, a = (i + (j % 2) / 2 - 4) * 0.36, r = tr(y) * 1.04; P.add('body', blob(0.0105, 0.0105, 0.004, 6, 4), '#fff3f8', { p: [Math.sin(a) * r, y, Math.cos(a) * r * 0.9 + 0.001], r: [0, a, 0] }); }
    // tail: four links that curl over each other
    let par = 'body', len = 0; for (let i = 0; i < 5; i++) { P.bone('tail' + i, par, i ? 0 : 0.17 * tail, i ? len : 0.13, i ? 0 : -0.12); par = 'tail' + i; len = 0.115; P.add(par, new THREE.CapsuleGeometry(0.041 - i * 0.002, len, 4, 9), i > 3 ? pale : fur, { p: [0, len / 2, 0] }); }
    P.add('head', blob(...HR, 24, 16), fur, { p: [0, HY, 0] });
    for (const s of [-1, 1]) {
      const e = s < 0 ? 'earL' : 'earR'; P.bone(e, 'head', s * 0.15, HY + 0.145, 0.0);
      P.add(e, new THREE.ConeGeometry(0.098, 0.2, seg(14, 9), 1), fur, { p: [s * 0.02, 0.07, 0], r: [0, 0, -s * 0.22], s: [1, 1, 0.55] }); P.add(e, new THREE.ConeGeometry(0.062, 0.145, 12, 1), '#f2a9b8', { p: [s * 0.018, 0.064, 0.031], r: [0.06, 0, -s * 0.22], s: [1, 1, 0.4] });
      P.add('head', blob(0.062, 0.05, 0.045, 14, 10), pale, { p: [s * 0.042, HY - 0.075, 0.196] });
    }
    P.add('head', blob(0.04, 0.032, 0.035, 10, 8), pale, { p: [0, HY - 0.115, 0.185] });
    P.add('head', blob(0.022, 0.015, 0.014, 10, 7), '#e98576', { p: [0, HY - 0.044, 0.238] }, true);
    for (const x of [-0.045, 0, 0.045]) P.add('head', blob(0.011, 0.045, 0.01, 8, 6), '#978dac', { p: [x, HY + 0.16 - Math.abs(x) * 0.3, hz(x, 0.16) + 0.001], r: [-0.75, 0, 0] });
    face({ ex: 0.104, ey: 0.018, r: 0.044, mz: 0.236, my: -0.093, mw: 0.034, eye: (n, s) => {
      P.add(n, blob(0.045, 0.045, 0.02, 16, 12), '#a9d182', {}, true); P.add(n, blob(0.019, 0.037, 0.01, 12, 10), '#2c1d18', { p: [0, -0.003, 0.0135] }, true); P.add(n, blob(0.012, 0.013, 0.006, 8, 6), '#ffffff', { p: [-0.014, 0.015, 0.0205] }, true);
      // a heavy, elegant lid with a flick of lashes
      P.bone('lid' + n.at(-1), n, 0, 0.012, 0.001); const l = 'lid' + n.at(-1);
      P.add(l, new THREE.SphereGeometry(1, 16, 6, 0, PI * 2, 0, PI / 2), '#a79dbb', { s: [0.05, 0.03, 0.026] }); P.add(l, tube([[-s * 0.046, -0.006, 0.014], [-s * 0.024, 0.0065, 0.0235], [s * 0.006, 0.0095, 0.026], [s * 0.034, 0.004, 0.02], [s * 0.05, 0.001, 0.01]], 0.0062, 12), INK); P.add(l, tube([[s * 0.044, 0.002, 0.015], [s * 0.06, 0.009, 0.004], [s * 0.071, 0.024, -0.008]], 0.006, 6), INK);
    } }); cheeks('#e3a0b4', 0.17, -0.05); whiskers('#8f86a3', -0.065);
    // pearls, and a tape measure round the shoulders
    for (let i = -6; i <= 6; i++) { const a = i * 0.27; P.add('body', blob(0.0185, 0.0185, 0.0185, 9, 7), '#fffaf4', { p: [Math.sin(a) * 0.143, 0.468 - Math.cos(a) * 0.028, Math.cos(a) * 0.14] }, true); }
    for (const s of [-1, 1]) { P.add('body', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[s * 0.06, 0.49, -0.07], [s * 0.125, 0.475, 0.03], [s * 0.115, 0.4, 0.15], [s * 0.1, 0.29, 0.196], [s * 0.095, s < 0 ? 0.14 : 0.22, 0.212]].map(p => new THREE.Vector3(...p))), seg(18, 8), 0.019, seg(5, 4)), '#f2c14e'); for (let k = 0; k < 4; k++) P.add('body', new THREE.BoxGeometry(0.02, 0.004, 0.004), '#7a5a30', { p: [s * 0.1, 0.38 - k * 0.04 + (s > 0 ? 0.01 : 0), 0.183 + k * 0.0125] }); }
    arm(fur, pale); for (const n of ['armR', 'armL']) P.add(n, blob(0.072, 0.066, 0.07, 14, 9), '#93496f', { p: [0, -0.01, 0] });
    h = 0.97; top = 1.1;
  } else if (who === 'hazel') {
    const fur = '#efe4d6', cardi = '#7fae8a', rib = '#6d9c79';
    feet(fur); torso(cardi, 1.06);
    for (let i = -9; i <= 9; i++) { const a = i * 0.2; if (Math.abs(a) < 0.3) continue; P.add('body', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0.1, 0.2, 0.31, 0.41, 0.47].map(y => new THREE.Vector3(Math.sin(a) * tr(y) * 1.06, y, Math.cos(a) * tr(y) * 0.955))), seg(8, 4), 0.007, seg(4, 3)), rib); }
    P.add('body', lathe([[0.248, -0.02], [0.262, 0.0], [0.248, 0.022]], 26), rib, { p: [0, 0.115, 0], s: [1, 1, 0.92] });
    // cream shirt in the V of the cardigan
    const V = new THREE.Shape(); V.moveTo(-0.085, 0); V.lineTo(0.085, 0); V.lineTo(0, -0.21); V.closePath();
    P.add('body', new THREE.ExtrudeGeometry(V, { depth: 0.012, bevelEnabled: false }), '#fff6ea', { p: [0, 0.475, 0.128], r: [-0.33, 0, 0] }); for (const s of [-1, 1]) P.add('body', blob(0.045, 0.02, 0.018, 10, 7), '#ffffff', { p: [s * 0.045, 0.462, 0.142], r: [0.2, 0, s * 0.5] });
    for (const y of [0.245, 0.19, 0.135]) P.add('body', blob(0.0135, 0.0135, 0.008, 10, 7), '#f2c14e', { p: on(0.012, y, 0.014) }, true);
    const br = on(-0.12, 0.335, 0.02); for (let k = 0; k < 5; k++) P.add('body', blob(0.021, 0.021, 0.011, 9, 6), '#f4a3b3', { p: [br[0] + Math.cos(k * 1.257 + 0.3) * 0.025, br[1] + Math.sin(k * 1.257 + 0.3) * 0.025, br[2]], r: [0, -0.5, 0] }); P.add('body', blob(0.015, 0.015, 0.012, 8, 6), '#ffd97a', { p: [br[0] + 0.002, br[1], br[2] + 0.009] });
    P.add('head', blob(...HR, 24, 16), fur, { p: [0, HY, 0] });
    // one ear up, one ear flopped over at the fold
    P.bone('earL', 'head', -0.095, HY + 0.19, -0.02); P.bone('earR', 'head', 0.105, HY + 0.185, -0.02); P.bone('earR2', 'earR', 0.02, 0.12, 0);
    P.add('earL', blob(0.064, 0.19, 0.04, 14, 12), fur, { p: [-0.012, 0.145, 0], r: [0, 0, 0.09] }); P.add('earL', blob(0.036, 0.145, 0.02, 12, 10), '#f4b3ba', { p: [-0.012, 0.145, 0.0275], r: [0, 0, 0.09] });
    P.add('earR', blob(0.06, 0.095, 0.04, 14, 10), fur, { p: [0.008, 0.062, 0], r: [0, 0, -0.18] }); P.add('earR', blob(0.034, 0.07, 0.02, 10, 8), '#f4b3ba', { p: [0.008, 0.062, 0.0265], r: [0, 0, -0.18] });
    P.add('earR2', blob(0.062, 0.125, 0.038, 14, 10), fur, { p: [0, 0.075, 0] }); P.add('earR2', blob(0.036, 0.09, 0.02, 10, 8), '#f4b3ba', { p: [0, 0.08, 0.025] });
    P.add('head', cone(0.05, 0.07, 8), fur, { p: [0.005, HY + 0.195, 0.05], r: [0.7, 0, 0.3] });
    for (const s of [-1, 1]) P.add('head', blob(0.058, 0.047, 0.042, 14, 10), '#fffaf2', { p: [s * 0.038, HY - 0.072, 0.196] });
    P.add('head', blob(0.021, 0.015, 0.014, 10, 7), '#ec8f8a', { p: [0, HY - 0.04, 0.236] }, true);
    for (const s of [-1, 1]) P.add('head', roundedBox(0.019, 0.034, 0.012, 0.004, 6, 4), '#ffffff', { p: [s * 0.0102, HY - 0.121, 0.228], r: [0.1, 0, 0] });
    face({ ex: 0.108, ey: 0.018, r: 0.04, mz: 0.236, my: -0.09, mw: 0.032 }); cheeks('#f3b0a6', 0.176, -0.05); whiskers('#c6b6a2', -0.065);
    // round spectacles pushed up on the forehead
    for (const s of [-1, 1]) P.add('head', new THREE.TorusGeometry(0.047, 0.0075, seg(6, 4), seg(20, 12)), '#8a5230', { p: [s * 0.058, HY + 0.158, 0.166], r: [-0.72, s * 0.18, 0] }); P.add('head', arc(0.016, 0.006, 2.6, PI / 2), '#8a5230', { p: [0, HY + 0.155, 0.178], r: [-0.7, 0, 0] });
    arm(cardi, fur); for (const n of ['armR', 'armL']) P.add(n, new THREE.TorusGeometry(0.05, 0.014, 6, 14).rotateX(PI / 2), rib, { p: [0, -0.165, 0] });
    P.add('armR', roundedBox(0.026, 0.08, 0.026, 0.01, 6, 5), '#c98b55', { p: [0.0, -0.235, 0.05] }); P.add('armR', blob(0.032, 0.055, 0.009, 10, 7), '#9fb0bd', { p: [0, -0.315, 0.05] }, true);
    h = 0.97; top = 1.25;
  } else if (who === 'mari') {
    const skin = '#fbd8ba', hair = '#c25c34', hair2 = '#d4703f', cardi = '#f0bd45', rib = '#d59f2c', band = '#57a878';
    for (const s of [-1, 1]) P.add('hips', blob(0.08, 0.05, 0.115, 12, 8), '#8a5a44', { p: [s * 0.09, 0.045, 0.05] });
    torso(cardi, 1.0);
    for (let i = -10; i <= 10; i++) { const a = i * 0.19; if (Math.abs(a) < 0.36) continue; P.add('body', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0.1, 0.2, 0.31, 0.41, 0.47].map(y => new THREE.Vector3(Math.sin(a) * tr(y) * 1.003, y, Math.cos(a) * tr(y) * 0.905))), seg(8, 4), 0.0065, seg(4, 3)), rib); }
    // white shirt in the V of the cardigan, a mint collar, a button band
    const V = new THREE.Shape(); V.moveTo(-0.082, 0); V.lineTo(0.082, 0); V.lineTo(0, -0.17); V.closePath(); P.add('body', new THREE.ExtrudeGeometry(V, { depth: 0.012, bevelEnabled: false }), '#fffaf2', { p: [0, 0.478, 0.123], r: [-0.36, 0, 0] });
    for (const s of [-1, 1]) { P.add('body', tube([[s * 0.09, 0.482, 0.105], [s * 0.052, 0.395, 0.17], [s * 0.004, 0.305, 0.203]], 0.0125, 10), rib); P.add('body', blob(0.052, 0.018, 0.024, 12, 8), '#86cfae', { p: [s * 0.043, 0.474, 0.13], r: [0.3, 0, s * 0.62] }); }
    P.add('body', tube([[0, 0.3, 0.206], [0, 0.2, 0.224], [0, 0.11, 0.212]], 0.012, 8), rib); for (const y of [0.262, 0.2, 0.138]) P.add('body', blob(0.0135, 0.0135, 0.008, 10, 7), '#c8523a', { p: on(0.0, y, 0.016) }, true);
    // head, ears, a button nose, freckles
    P.add('head', blob(...HR, 28, 20), skin, { p: [0, HY, 0] }); for (const s of [-1, 1]) P.add('head', blob(0.035, 0.045, 0.026, 10, 8), '#efbd97', { p: [s * 0.262, HY - 0.02, 0.0] });
    P.add('head', blob(0.021, 0.0165, 0.02, 12, 9), '#ee9f80', { p: [0, HY - 0.035, 0.228] });
    for (const [x, y] of [[0.115, -0.062], [0.142, -0.05], [0.135, -0.077], [0.166, -0.066]]) for (const s of [-1, 1]) P.add('head', blob(0.0052, 0.0045, 0.003, 6, 4), '#cf8258', { p: [s * x, HY + y, hz(x, y) + 0.0015], r: [0, s * 0.6, 0] });
    face({ ex: 0.092, ey: 0.026, r: 0.037, mz: 0.217, my: -0.094, mw: 0.05, smile: true }); cheeks('#f5a893', 0.16, -0.07);
    // eyebrows and the round blue spectacles
    for (const s of [-1, 1]) { P.add('head', tube([[s * 0.058, HY + 0.108, hz(0.058, 0.108) + 0.003], [s * 0.092, HY + 0.12, hz(0.092, 0.12) + 0.004], [s * 0.126, HY + 0.108, hz(0.126, 0.108) + 0.003]], 0.0068, 8), '#a2461f'); P.add('head', new THREE.TorusGeometry(0.064, 0.0082, seg(8, 5), seg(30, 16)), '#3f78b5', { p: [s * 0.092, HY + 0.026, hz(0.092, 0.026) + 0.021], r: [0, s * 0.3, 0] }, true); }
    P.add('head', arc(0.028, 0.0075, 2.4, PI / 2), '#3f78b5', { p: [0, HY + 0.012, 0.238] }, true);
    // big red curls: a cap, ringlets down both sides, a fringe; a dotted green scarf holds them, tied in a bow
    P.add('head', blob(0.285, 0.255, 0.235, 20, 14), hair, { p: [0, HY + 0.02, -0.055] });
    const curl = (x, y, z, r2, c) => P.add('head', blob(r2, r2 * 0.94, r2 * 0.94, 12, 9), c, { p: [x, HY + y, z] });
    for (let i = 0; i < 13; i++) { const a = PI * (-0.12 + i * 1.24 / 12); curl(Math.cos(a) * 0.268, 0.03 + Math.sin(a) * 0.24, -0.035 - (i % 2) * 0.03, 0.082, i % 2 ? hair : hair2); }
    for (const s of [-1, 1]) for (const [x, y, z, r2, i] of [[0.272, -0.045, 0.04, 0.066, 0], [0.284, -0.125, 0.03, 0.068, 1], [0.27, -0.205, 0.035, 0.066, 0], [0.235, -0.27, 0.04, 0.056, 1], [0.225, -0.1, -0.08, 0.08, 1], [0.2, -0.2, -0.09, 0.085, 0]]) curl(s * x, y, z, r2, i ? hair : hair2);
    for (let i = 0; i < 7; i++) { const x = (i - 3) * 0.058; curl(x, 0.165 - Math.abs(x) * 0.28 + (i % 2) * 0.008, hz(x, 0.15) * 0.95 + 0.012, 0.043, i % 2 ? hair : hair2); }
    const bp = a => [Math.sin(a) * 0.288, HY + 0.05 + Math.cos(a) * 0.182, 0.045 + Math.cos(a) * 0.075]; for (let i = 0; i < 3; i++) P.add('head', tube([-1.75, -1.3, -0.85, -0.4, 0, 0.4, 0.85, 1.3, 1.75].map(a => { const q = bp(a); return [q[0], q[1] - i * 0.014, q[2] + i * 0.019 * Math.max(0.2, Math.cos(a))]; }), 0.0185, 30), band);
    for (let i = -4; i <= 4; i++) { const a = i * 0.3, q = bp(a); P.add('head', blob(0.0085, 0.0085, 0.005, 7, 5), '#fff8ea', { p: [q[0] + Math.sin(a) * 0.012, q[1] + 0.0, q[2] + 0.036 * Math.cos(a)], r: [-0.5, a, 0] }); }
    P.bone('earR', 'head', 0.262, HY + 0.125, 0.075); for (const [a, l] of [[0.5, 0.075], [-0.7, 0.07]]) P.add('earR', blob(l, 0.034, 0.024, 12, 8), band, { p: [Math.cos(a) * 0.066, Math.sin(a) * 0.066, 0.01], r: [0, 0, a] }); P.add('earR', blob(0.026, 0.026, 0.026, 9, 7), '#478f64', { p: [0, 0, 0.018] });
    arm(cardi, skin, 0.18, 0.05); for (const n of ['armR', 'armL']) { P.add(n, new THREE.TorusGeometry(0.047, 0.014, 6, 14).rotateX(PI / 2), rib, { p: [0, -0.172, 0] }); P.add(n, blob(0.018, 0.03, 0.018, 8, 6), skin, { p: [n === 'armR' ? -0.04 : 0.04, -0.215, 0.022], r: [0, 0, n === 'armR' ? 0.5 : -0.5] }); }
    // her clipboard
    P.add('armL', roundedBox(0.19, 0.25, 0.016, 0.007, 8, 5), '#b98350', { p: [0.09, -0.235, 0.075], r: [0.62, -0.1, 0.14] }); P.add('armL', roundedBox(0.16, 0.205, 0.008, 0.003, 6, 4), '#fffdf6', { p: [0.0895, -0.236, 0.087], r: [0.62, -0.1, 0.14] }); P.add('armL', roundedBox(0.07, 0.032, 0.02, 0.008, 6, 4), '#9aa6b2', { p: [0.108, -0.142, 0.144], r: [0.62, -0.1, 0.14] }, true);
    h = 1.0; top = 1.03; badge = [0.105, 0.345];
  } else {
    const ink = '#41414f', blue = '#4a78bd', beak = '#5b5a66';
    for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) P.add('hips', blob(0.02, 0.018, 0.07, 8, 6), '#6a5f5a', { p: [s * 0.09 + i * 0.028, 0.02, 0.1], r: [0, i * 0.4, 0] });
    torso(ink, 1.08); P.add('body', blob(0.195, 0.19, 0.1, 18, 12), '#ffffff', { p: [0, 0.24, 0.145] });
    P.bone('tail0', 'body', 0, 0.15, -0.18); for (const [x, l, c] of [[-0.045, 0.34, '#2d3a5a'], [0.045, 0.34, '#2d3a5a'], [0, 0.44, blue]]) P.add('tail0', roundedBox(0.085, 0.025, l, 0.012, 8, 5), c, { p: [x, x ? 0 : 0.012, -l / 2], r: [0, x * -1.6, 0] });
    P.add('head', blob(...HR, 24, 16), ink, { p: [0, HY, 0] });
    P.bone('jaw', 'head', 0, HY - 0.05, 0.18);
    P.add('head', new THREE.ConeGeometry(0.062, 0.21, 14, 3).rotateX(PI / 2), beak, { p: [0, HY - 0.032, 0.275], r: [0.1, 0, 0], s: [1, 0.72, 1] }); P.add('jaw', new THREE.ConeGeometry(0.046, 0.15, 12, 1).rotateX(PI / 2), '#48474f', { p: [0, -0.012, 0.07], r: [0.08, 0, 0], s: [1, 0.5, 1] }); P.add('jaw', blob(0.022, 0.01, 0.05, 8, 6), '#ef8f86', { p: [0, 0.006, 0.05] });
    face({ ex: 0.092, ey: 0.04, r: 0.05, ez: -0.004, happyCol: '#ffffff', eye: (n, s) => {
      P.add(n, blob(0.056, 0.058, 0.022, 16, 12), '#ffffff', {}, true); P.add(n, blob(0.032, 0.035, 0.012, 14, 10), '#20171a', { p: [-s * 0.01, -0.002, 0.0145] }, true); P.add(n, blob(0.012, 0.013, 0.006, 8, 6), '#ffffff', { p: [-s * 0.01 - 0.01, 0.015, 0.025] }, true);
    } }); cheeks('#a5636b', 0.165, -0.045);
    // the gold monocle and its chain
    P.add('head', new THREE.TorusGeometry(0.067, 0.0095, 8, 26), '#f2c14e', { p: [0.094, HY + 0.04, hz(0.092, 0.04) + 0.018], r: [0, 0.18, 0] }, true); P.add('head', tube([[0.15, HY + 0.005, 0.185], [0.2, HY - 0.08, 0.15], [0.19, HY - 0.16, 0.11], [0.13, HY - 0.2, 0.12]], 0.0045, 14), '#f2c14e', {}, true);
    // coral beret, worn at a tilt
    P.add('head', blob(0.205, 0.07, 0.185, 20, 12), '#cf6248', { p: [-0.035, HY + 0.2, -0.01], r: [0.05, 0, 0.2] }); P.add('head', lathe([[0.15, -0.02], [0.166, 0], [0.15, 0.02]], 22), '#a84f39', { p: [-0.012, HY + 0.158, 0.0], r: [0.05, 0, 0.12] }); P.add('head', blob(0.011, 0.028, 0.011, 6, 6), '#a84f39', { p: [-0.05, HY + 0.278, -0.01], r: [0, 0, 0.3] });
    // red neckerchief with white dots
    P.add('body', new THREE.TorusGeometry(0.125, 0.036, 8, 22).rotateX(PI / 2), '#e05d5d', { p: [0, 0.482, 0.012] }); const K = new THREE.Shape(); K.moveTo(-0.095, 0); K.quadraticCurveTo(0, -0.03, 0.095, 0); K.lineTo(0, -0.155); K.closePath(); P.add('body', new THREE.ExtrudeGeometry(K, { depth: 0.012, bevelEnabled: false }), '#e05d5d', { p: [0, 0.478, 0.155], r: [-0.42, 0, 0] });
    for (const [x, y] of [[-0.035, -0.035], [0.035, -0.035], [0, -0.08]]) P.add('body', blob(0.0085, 0.0085, 0.004, 6, 5), '#fff6ea', { p: [x, 0.478 + y * 0.91, 0.168 - y * 0.42], r: [-0.42, 0, 0] });
    // wings: blue with white feather tips
    for (const [n, s] of [['armR', 1], ['armL', -1]]) { P.add(n, blob(0.05, 0.175, 0.095, 14, 10), '#2d3a5a', { p: [s * 0.03, -0.12, -0.01] }); P.add(n, blob(0.03, 0.11, 0.07, 12, 8), blue, { p: [s * 0.056, -0.09, 0.0] }); for (let i = -1; i <= 1; i++) P.add(n, blob(0.022, 0.055, 0.026, 8, 7), i ? '#ffffff' : '#dfe8f4', { p: [s * 0.032, -0.262 + Math.abs(i) * 0.022, -0.01 + i * 0.042], r: [-i * 0.25, 0, 0] }); }
    h = 0.98; top = 1.0; restY = -0.2;
  }

  const built = P.build(), S0 = { bramble: 0, clementine: 1.3, hazel: 2.1, mags: 0.7, mari: 0.4 }[who] || 0;
  if (badge) { // her name badge: the one thing here with writing on it
    const t2 = canvasTex(192, 84, c => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, 192, 84); c.fillStyle = '#ef7f62'; c.beginPath(); c.ellipse(36, 52, 15, 12, 0, 0, 7); c.fill(); for (const [x, y] of [[19, 37], [30, 27], [43, 27], [54, 37]]) { c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill(); } c.fillStyle = INK; c.font = "800 44px 'Baloo 2', Nunito, sans-serif"; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('MARI', 68, 46); });
    const [x, y] = badge, r = tr(y), g = new THREE.Group(), pin = new THREE.Mesh(roundedBox(0.135, 0.064, 0.014, 0.006, 8, 5), new THREE.MeshStandardMaterial({ color: '#c8523a', roughness: 0.6 })), m = new THREE.Mesh(new THREE.PlaneGeometry(0.122, 0.0534), new THREE.MeshStandardMaterial({ map: t2, roughness: 0.6 }));
    m.position.z = 0.0076; g.add(pin, m); g.position.set(x, y, Math.sqrt(r * r - x * x) * 0.9 + 0.014); g.rotation.set(-0.28, 0.42, 0.03); B.body.add(g); built.root.userData.badge = [t2, pin.material, m.material];
  }
  let t = S0 * 3, mood = 'idle', talk = false, tk = 0, w = 0, hp = 0, sd = 0, bl = 1.5 + S0, blT = -1, look = null, ly = 0, dip = 0;
  const vis = (b, u) => { if (b) b.scale.setScalar(Math.max(0.0001, u)); };
  const restZ = who === 'mags' ? 0.16 : 0.34, restX = who === 'mags' ? 0 : -0.62;
  const k = {
    root: built.root, h, top, who,
    get mood() { return mood; },
    setMood(m) { if (m !== mood) { mood = m; dip = 1; } },
    setGlow(v) { for (const u of built.u) u.value = v; },
    // turn the head towards something (radians, + = its left, the viewer's right); null = look about by itself
    setLook(v) { look = v; },
    setTalk(on) { talk = !!on; },
    update(dt) {
      t += dt; const ph = t + S0;
      w = ease(w, mood === 'wave' ? 1 : 0, dt, 9); hp = ease(hp, mood === 'happy' ? 1 : 0, dt, 11); sd = ease(sd, mood === 'sad' ? 1 : 0, dt, 7); dip = ease(dip, 0, dt, 9);
      const br = Math.sin(ph * 2.2) * 0.013, hop = Math.abs(Math.sin(ph * 7.2)), sq = hp * (hop - 0.45) * 0.09 - dip * 0.05;
      B.hips.position.y = hp * hop * 0.075; B.hips.rotation.z = hp * Math.sin(ph * 7.2) * 0.035; B.hips.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
      B.body.scale.set(1 + br * 0.8, 1 + br, 1 + br * 0.8); B.body.rotation.x = sd * 0.07; B.body.rotation.z = Math.sin(ph * 0.8) * 0.015;
      const lk = look != null ? look : Math.sin(ph * 0.43) * 0.16 + Math.sin(ph * 0.97 + 1) * 0.08; ly = ease(ly, (lk + restY * (1 - w * 0.6)) * (1 - 0.6 * Math.max(hp, sd)), dt, 5);
      B.head.rotation.set(sd * 0.2 - hp * 0.05 + Math.sin(ph * 1.1) * 0.015, ly, Math.sin(ph * 0.9) * 0.028 - w * 0.1 + sd * 0.07 + hp * Math.sin(ph * 7.2) * 0.05);
      // blinking, sometimes twice
      bl -= dt; if (bl < 0) { blT = 0; bl = Math.random() < 0.2 ? 0.28 : 2.2 + Math.random() * 3; }
      if (blT >= 0) { blT += dt; if (blT > 0.17) blT = -1; }
      const open = blT >= 0 ? Math.max(0.07, Math.abs(blT - 0.085) / 0.085) : 1, eh = Math.max(0.0001, 1 - hp * 1.02);
      for (const n of ['L', 'R']) {
        const lid = B['lid' + n]; B['eye' + n].scale.set(eh, eh * open * (1 - (lid ? 0 : sd * 0.12)), eh); vis(B['smile' + n], hp); vis(B['brow' + n], sd);
        if (lid) { lid.position.y = 0.022 + w * 0.008 - sd * 0.004; lid.rotation.z = (n === 'L' ? 1 : -1) * (0.04 + sd * 0.24); }
      }
      tk = ease(tk, talk ? 1 : 0, dt, 14); const say = tk * (0.5 + 0.5 * Math.abs(Math.sin(ph * 8.3) * Math.sin(ph * 5.1 + 1))); B.head.rotation.x += tk * Math.sin(ph * 5.1) * 0.025;
      const op = talk || tk > 0.1 ? Math.max(hp, say) : Math.max(hp, w * 0.92); vis(B.mOpen, op > 0.35 ? (op - 0.35) / 0.65 * (0.92 + Math.sin(ph * 11) * 0.06) : 0); vis(B.mSad, sd > 0.5 ? sd : 0); vis(B.mIdle, op > 0.35 || sd > 0.5 ? 0 : 1);
      if (B.jaw) B.jaw.rotation.x = 0.04 + op * (0.4 + Math.sin(ph * 12) * 0.12) - sd * 0.03;
      const up = Math.max(w, hp), wav = Math.sin(ph * 9.5);
      B.armR.rotation.set(restX * (1 - up) + sd * 0.3, 0, restZ * (1 - up) + up * ((who === 'mari' ? 1.98 : 2.45) + wav * (who === 'mari' ? 0.24 : 0.32)) - sd * 0.12);
      B.armL.rotation.set(restX * (1 - hp) + sd * 0.3 + Math.sin(ph * 1.3) * 0.03, 0, -restZ * (1 - hp) - hp * (2.3 - wav * 0.3) + sd * 0.12);
      const tw = Math.max(0, Math.sin(ph * 0.71) - 0.93) * 8 * Math.sin(ph * 30);
      if (B.earL) {
        const b = hp * hop, e = who === 'hazel' ? 1 : 0.5;
        B.earL.rotation.set(-sd * 0.35 * e, 0, 0.06 + Math.sin(ph * 1.7) * 0.045 * e + tw * 0.08 + sd * (who === 'hazel' ? 0.95 : 0.45) + b * 0.12 * e); B.earR.rotation.set(-sd * 0.2 * e, 0, -0.06 - Math.sin(ph * 1.3 + 1) * 0.045 * e - sd * 0.45 - b * 0.12 * e);
        if (B.earR2) B.earR2.rotation.set(0.25, 0, -2.0 + Math.sin(ph * 1.3 + 0.4) * 0.07 + b * 0.7 + w * 0.2);
      }
      if (B.tail1) for (let i = 0; i < 5; i++) B['tail' + i].rotation.z = tail * ([-1.15, 0.5, 0.45, 0.12, -0.5][i] + Math.sin(ph * (1.6 + hp * 5) - i * 0.7) * (0.09 + hp * 0.07) * (i ? 1 : 0.5) - sd * (i ? 0.12 : 0.2));
      else if (B.tail0) B.tail0.rotation.set(-0.25 + Math.sin(ph * 2) * 0.05 + hp * Math.sin(ph * 14) * 0.16 + w * 0.1, 0, Math.sin(ph * 1.1) * 0.06);
    },
    dispose() { for (const o of built.root.userData.badge || []) o.dispose(); built.dispose(); },
  };
  k.update(0); return k;
}
