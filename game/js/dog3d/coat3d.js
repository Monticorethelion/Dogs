// Materials of the sculpted dogs: skin with combed fur, the fur layers standing on it, and the eyes.
import { THREE } from '../gfx/gfx.js';

// A small block of random dots that tiles in all directions: every dot is one lock of hair, wherever the skin passes through it.
let strands = null;
function strandTexture() {
  if (strands) return strands;
  const N = 48, d = new Uint8Array(N * N * N); let s = 12345;
  for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; d[i] = s >>> 24; }
  strands = new THREE.Data3DTexture(d, N, N, N); strands.format = THREE.RedFormat; strands.minFilter = THREE.LinearMipmapLinearFilter; strands.magFilter = THREE.LinearFilter;
  strands.wrapS = strands.wrapT = strands.wrapR = THREE.RepeatWrapping; strands.generateMipmaps = true; strands.unpackAlignment = 1; strands.needsUpdate = true;
  return strands;
}

export function coatUniforms() {
  return { uDirt: { value: 0 }, uScale: { value: 1 }, uSheen: { value: 0.5 }, uMud: { value: new THREE.Vector4() }, uStrand: { value: strandTexture() }, uCell: { value: 270 }, uLayers: { value: 8 }, uFluff: { value: 1 }, uPhil: { value: new THREE.Vector4(0, 0, 0, 0) }, uSmile: { value: new THREE.Vector4() }, uSmileB: { value: 0 }, uJaw: { value: -1 }, uNose: { value: new THREE.Vector3() }, uNoseC: { value: new THREE.Color(0, 0, 0) } };
}

const COMMON = `
uniform float uDirt, uScale, uSheen, uCell, uLayers; uniform vec4 uMud, uPhil; uniform vec4 uSmile; uniform float uSmileB; uniform vec3 uNose, uNoseC; uniform mediump sampler3D uStrand;
varying float vAux; varying vec3 vRest; varying vec4 vColB; varying vec4 vFur; varying float vH; varying float vJaw;
float n3(vec3 p) { return texture(uStrand, p / 48.0).r; }
`;
const VARY = 'attribute float aux; attribute vec4 colB; attribute vec4 furD;\nvarying float vAux; varying vec3 vRest; varying vec4 vColB; varying vec4 vFur; varying float vH; varying float vJaw; uniform float uJaw;\n';

export function coatMaterial(u, shell) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = VARY + (shell ? 'attribute float aShell; uniform float uLayers; uniform float uFluff;\n' : '') + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  vRest = position; vAux = aux; vColB = colB; vFur = furD; vH = 0.0; vJaw = dot(skinWeight, vec4(equal(skinIndex, vec4(uJaw))));` + (shell ? `
  vH = (aShell + 1.0) / uLayers;
  // hair rises from the skin and bends over the way it is combed
  transformed += (normal * (vH * 0.62 - vH * vH * 0.12) + furD.xyz * vH * vH * 0.62) * furD.w * uFluff;` : ''));
    sh.fragmentShader = COMMON + sh.fragmentShader
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  vec3 rq = vRest * uCell;
  ${shell ? `float lock = n3(rq) * 0.72 + n3(rq * 0.31 + 7.0) * 0.28;
  float cut = mix(0.34, 0.74, vH);
  if (lock < cut || vFur.w < 0.0008 * uScale) discard;` : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 rp = vRest / uScale;
  // streaks: the same locks smeared along the way the hair lies
  vec3 cd = normalize(vFur.xyz + 1e-5);
  float streak = (n3(rq * 0.7) + n3(rq * 0.7 + cd * 1.2) + n3(rq * 0.7 + cd * 2.4) + n3(rq * 0.7 + cd * 3.6)) * 0.25;
  float hairy = smoothstep(0.001, 0.004, vFur.w / uScale) * (1.0 - vAux);
  float tuft = n3(rp * 26.0);
  {
    float thr = 0.5 + (streak - 0.5) * 0.85 * hairy + (tuft - 0.5) * 0.34 * hairy, aw = min(fwidth(vColB.a), 0.1) + 0.05;
    diffuseColor.rgb = mix(diffuseColor.rgb, vColB.rgb, smoothstep(thr - aw, thr + aw, vColB.a));
  }
  diffuseColor.rgb *= 1.0 + hairy * ((streak - 0.5) * 0.75 + (tuft - 0.5) * 0.12);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(1.02, 0.98, 0.94), hairy * clamp(1.1 - streak * 1.6, 0.0, 1.0));   // warm in the depth of the coat
  ${shell ? 'diffuseColor.rgb *= mix(0.90, 1.12, vH);' : 'diffuseColor.rgb *= 1.0 - 0.08 * hairy;'}
  // nose leather: a rounded triangle with a crisp edge, whatever the mesh does
  vec2 nq = vec2(abs(rp.x), rp.y - uNose.x) / uNose.z;
  float nd = min(length(nq / vec2(0.068, 0.047)) - 1.0, length((nq + vec2(0.0, 0.030)) / vec2(0.036, 0.038)) - 1.0), na = fwidth(nd) + 0.05;
  float leather = (1.0 - smoothstep(-na, na, nd)) * smoothstep(uNose.y - 0.006, uNose.y, rp.z);
  diffuseColor.rgb = mix(diffuseColor.rgb, uNoseC * (0.75 + 0.5 * n3(rp * 420.0)), leather);
  // the fine line from the nose down to the mouth
  { float ph = (1.0 - smoothstep(uPhil.x * 0.45, uPhil.x, abs(rp.x))) * smoothstep(uPhil.y, mix(uPhil.y, uPhil.z, 0.7), rp.y) * (1.0 - smoothstep(uPhil.z - uPhil.x, uPhil.z, rp.y)) * smoothstep(uPhil.w - 0.01, uPhil.w, rp.z) * (1.0 - smoothstep(0.2, 0.5, vJaw));
    diffuseColor.rgb *= 1.0 - 0.55 * ph * (1.0 - vAux); }
  // the mouth line: along the lower edge of the upper lip, ending in a small upward curl on the cheek
  { float t = (rp.z - uSmile.x) / uSmile.z, y = t > 0.0 ? uSmile.y + uSmile.w * t + uSmileB * t * t : uSmile.y + uPhil.x * 60.0 * t * t;
    float w = uPhil.x * mix(0.5, 1.15, smoothstep(-0.32, 0.1, t)), sl = (1.0 - smoothstep(w * 0.5, w, abs(rp.y - y - w * 0.6))) * smoothstep(-0.36, -0.26, t) * (1.0 - smoothstep(0.75, 1.0, t)) * step(uPhil.x * 4.0, abs(rp.x)) * (1.0 - smoothstep(0.35, 0.6, vJaw) * smoothstep(-0.05, 0.08, t));
    diffuseColor.rgb = mix(diffuseColor.rgb, uNoseC * 1.6, 0.85 * sl * (1.0 - smoothstep(0.22, 0.4, vAux))); }
  float mudK = 0.0;
  if (uDirt > 0.001) {
    // mud: paws and lower legs first, then the underside, then splashes on the flanks; dark and wet inside, paler at the rim
    float dn = n3(rp * 22.0) * 0.6 + n3(rp * 60.0) * 0.4;
    float legs = 1.0 - smoothstep(uMud.x * (0.25 + 0.55 * uDirt), uMud.x * (0.45 + 0.6 * uDirt), rp.y + (dn - 0.5) * uMud.x * 0.5);
    float under = (1.0 - smoothstep(uMud.y - uMud.z * 0.95, uMud.y - uMud.z * (0.75 - 0.35 * uDirt), rp.y + (dn - 0.5) * uMud.z * 0.6)) * smoothstep(0.15, 0.55, uDirt);
    float splash = smoothstep(0.80 - 0.22 * uDirt, 0.86 - 0.22 * uDirt, n3(rp * 13.0 + 3.1) * 0.75 + n3(rp * 50.0) * 0.25) * smoothstep(0.3, 0.7, uDirt);
    float mm = max(max(legs * smoothstep(0.0, 0.25, uDirt), under), splash) * (1.0 - vAux);
    mudK = smoothstep(0.35, 0.55, mm); float rim = mudK * (1.0 - smoothstep(0.55, 0.85, mm));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05, 0.022, 0.010), vec3(0.19, 0.11, 0.055), rim * 0.8 + 0.25 * streak) * (0.8 + 0.5 * streak), mudK * 0.92);
  }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(mix(roughnessFactor, 0.55, mudK * 0.7), 0.24, max(vAux, leather));')
      .replace('#include <opaque_fragment>', `{
  // light catching the soft tips along the outline
  float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.4);
  outgoingLight += uSheen * fres * (diffuseColor.rgb * 0.7 + vec3(0.05, 0.043, 0.035)) * hairy;
  outgoingLight += diffuseColor.rgb * 0.06;
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'coat3d-' + (shell ? 'hair' : 'skin') + '-5';
  return m;
}

// Eyes: a real ball that turns; iris, pupil and the ring round the iris are drawn from the direction on the ball, and a
// window-shaped light sits high on the side the light comes from, however the eye turns.
export function ballMaterial(iris, cloud) {
  const lin = iris.map(c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  const u = { uIris: { value: new THREE.Vector3(...lin) }, uIrisK: { value: iris[2] > iris[0] ? 0.62 : 1.5 }, uCloud: { value: cloud || 0 }, uGazeP: { value: 0 }, uLidEdge: { value: new THREE.Vector2(0.8, 0.8) } };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0 });
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'attribute vec4 eyeL; varying vec4 vE;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vE = eyeL;');
    sh.fragmentShader = 'uniform vec3 uIris; uniform float uIrisK, uCloud, uGazeP; uniform vec2 uLidEdge; varying vec4 vE;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `
  vec3 d = normalize(vE.xyz); float r = acos(clamp(d.z, -1.0, 1.0)), an = atan(d.y, d.x);
  float aa = fwidth(r) + 0.015;
  float fib = 0.5 + 0.5 * sin(an * 23.0 + sin(an * 9.0) * 2.0);
  vec3 ir = uIris * (0.65 + 0.35 * fib * smoothstep(0.35, 0.6, r)) * mix(0.8, 2.3, smoothstep(0.45, -0.75, d.y)) * uIrisK;   // brighter below, as light falls through
  ir = mix(ir, uIris * 0.12, smoothstep(0.86, 1.06, r));
  vec3 white = mix(vec3(0.34, 0.27, 0.23), vec3(0.12, 0.07, 0.06), smoothstep(1.08, 1.3, r));
  vec3 c = mix(ir, white, smoothstep(1.08 - aa, 1.08 + aa, r));
  c = mix(vec3(0.004), c, smoothstep(0.47 - aa, 0.49 + aa, r));
  c = mix(c, vec3(0.45, 0.52, 0.58), uCloud * 0.35 * smoothstep(0.7, 0.1, r));
  float y = sin(asin(clamp(d.y, -1.0, 1.0)) + uGazeP), edge = vE.w > 0.5 ? uLidEdge.y : uLidEdge.x;
  c *= mix(1.0, 0.35, smoothstep(edge - 0.55, edge, y));                                                             // the upper lid's shadow
  diffuseColor.rgb = c;`)
      .replace('#include <opaque_fragment>', `
  vec3 vn = normalize(normal); vec3 k1 = normalize(vec3(-0.30, 0.42, 0.86)), k2 = normalize(vec3(0.34, -0.30, 0.89));
  float s1 = smoothstep(0.972, 0.982, dot(vn, k1)), s2 = smoothstep(0.984, 0.994, dot(vn, k2));
  float opn = smoothstep(-0.45, 0.05, vE.w > 0.5 ? uLidEdge.y : uLidEdge.x); s1 *= opn; s2 *= opn;                                  // a nearly shut eye does not sparkle
  outgoingLight = outgoingLight * 0.9 + vec3(1.0, 0.98, 0.95) * s1 * 0.95 + vec3(0.8, 0.85, 0.9) * s2 * 0.35;
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'coat3d-eye-3';
  return { material: m, uniforms: u, release() { m.dispose(); } };
}
