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
  return { uDirt: { value: 0 }, uScale: { value: 1 }, uSheen: { value: 0.5 }, uMud: { value: new THREE.Vector4() }, uStrand: { value: strandTexture() }, uCell: { value: 270 }, uLayers: { value: 8 }, uFluff: { value: 1 }, uPhil: { value: new THREE.Vector4(0, 0, 0, 0) }, uSmile: { value: new THREE.Vector4() }, uSmileB: { value: 0 }, uJaw: { value: -1 }, uNose: { value: new THREE.Vector3() }, uNoseC: { value: new THREE.Color(0, 0, 0) },
    uCurl: { value: 0 }, uLidK: { value: 0.1 }, uBlaze: { value: 0.03 }, uSadC: { value: new THREE.Color(0, 0, 0) }, uHead: { value: new THREE.Vector4(1, 0, 0, 0) }, uEyeP: { value: new THREE.Vector3() }, uGrin: { value: 0 }, uLidB: { value: new THREE.Vector4(-9, -9, 0, 0) }, uEyeF: { value: new THREE.Vector4(0, 0, 1, 0) } };
}

const COMMON = `
uniform float uCurl, uBlaze, uLidK; uniform vec3 uSadC;
uniform float uDirt, uScale, uSheen, uCell, uLayers; uniform vec4 uMud, uPhil; uniform vec4 uSmile; uniform float uSmileB; uniform vec3 uNose, uNoseC, uEyeP; uniform vec4 uHead; uniform float uGrin; uniform mediump sampler3D uStrand;
varying vec3 vAux2; varying vec3 vRest; varying vec4 vColB; varying vec4 vFur; varying float vH; varying float vJaw, vLid; varying vec3 vMask;
#define vAux vAux2.x
float n3(vec3 p) { return texture(uStrand, p / 48.0).r; }
// the other breeds' faces, > 0 where the second colour shows
float faceMark(vec3 q, float x, float ex, float ey, float lid) {
  float f = smoothstep(0.04, 0.12, q.z), low = -0.17 - q.y;
  vec2 b = vec2(x - ex * 0.80, q.y - ey - uEyeP.z); b = mat2(0.94, 0.34, -0.34, 0.94) * b;
  if (uHead.w < 2.5) {                                                       // shiba: cream cheeks and sides of the muzzle, a soft dot over each eye
    float edge = ey - 0.075 + 0.035 * smoothstep(0.0, 0.06, x - ex) - 0.30 * max(0.0, 0.10 - q.z) - 0.045 * smoothstep(0.16, 0.26, q.z) * smoothstep(0.075, 0.03, x) * smoothstep(0.50, 0.34, q.z);
    return max(max(low, edge - q.y), mix(-0.2, 0.026 - length(b * vec2(0.85, 1.15)), f));
  }
  if (uHead.w < 3.5) {                                                       // a white blaze that opens into a white muzzle
    float up = q.y - ey, w = uBlaze * mix(1.0, 0.55, smoothstep(0.02, 0.13, up)) + 0.05 * smoothstep(0.02, -0.10, up);
    float bl = mix(-0.2, w - x - 1.2 * max(0.0, up - 0.17), f);
    float mz = q.z - 0.235 - 0.55 * max(0.0, x - 0.10) - 0.25 * max(0.0, q.y + 0.10);
    return max(max(low, bl), mz);
  }
  if (uHead.w < 4.5) {                                                       // tan points: sides of the muzzle, a cheek patch, a dot over each eye
    float mz = min(-0.075 - q.y - 0.16 * smoothstep(0.42, 0.62, q.z) * smoothstep(0.10, 0.0, x), q.z - 0.13);
    return max(max(low - 0.02, mz), mix(-0.2, 0.027 - length(b * vec2(0.85, 1.2)), f));
  }
  if (uHead.w < 5.5) {                                                       // pug: black muzzle, dark round the eyes, creases on the forehead
    float d = 0.200 - length(vec3(x * 0.95, (q.y + 0.155) * 1.05, (q.z - 0.33) * 0.9)) - 0.6 * max(0.0, -0.285 - q.y), e = 0.094 - length(vec2((x - ex + 0.010) * 0.95, q.y - ey + 0.016));
    return max(d, mix(-0.2, e, f));
  }
  float edge = -0.085 - 0.10 * smoothstep(0.12, 0.0, x) * smoothstep(0.45, 0.30, q.z);        // mixed breed: a cream lower face
  return max(low - 0.02, mix(-0.2, edge - q.y, smoothstep(0.10, 0.20, q.z)));
}
// soft folds of skin over a pug's brow: how dark, 0..1
float creases(vec3 q) {
  float x = abs(q.x), up = q.y - uEyeP.y, w = 0.012;
  float c1 = abs(up - 0.118 - 0.60 * x + 2.2 * x * x), c2 = abs(up - 0.172 - 0.35 * x + 1.7 * x * x), c3 = max(abs(x - 0.020 - 0.08 * max(0.0, up - 0.05)), abs(up - 0.085) - 0.055), c4 = abs(up - 0.222 - 0.10 * x + 1.2 * x * x);
  float c = max(max(1.0 - smoothstep(0.0, w, c1), 0.75 * (1.0 - smoothstep(0.0, w, c2))), max(0.8 * (1.0 - smoothstep(0.0, w, c3)), 0.5 * (1.0 - smoothstep(0.0, w, c4))));
  return c * smoothstep(0.19, 0.11, x) * smoothstep(0.02, 0.08, q.z);
}
// the masked face (husky): a dark cap that comes to a point between the eyes, white cheeks and muzzle, two pale brows.
// Worked out per pixel, so the edges stay clean on any mesh. f > 0 is the pale side; q in head lengths from the skull.
float faceMask(vec3 q, float lid) {
  if (lid > 0.5) q.z = min(q.z, 0.17);   // (a shut lid stands forward like the muzzle, but belongs to the cap)
  float x = abs(q.x), ex = uEyeP.x, ey = uEyeP.y;
  if (uHead.w > 1.5) return faceMark(q, x, ex, ey, lid);
  float edge = ey - 0.012 + 0.055 * smoothstep(-0.01, 0.05, x - ex) - 0.40 * max(0.0, x - ex - 0.06 - 0.25 * max(0.0, 0.10 - q.z)) - 0.55 * clamp(0.02 - q.z, 0.0, 0.3);
  float white = edge - q.y - (lid > 0.5 ? 0.05 : 0.0);
  float f = smoothstep(0.06, 0.14, q.z), stripe = (0.012 + 0.70 * clamp(q.y - ey + 0.085, 0.0, 0.2)) * clamp((0.46 - q.z) / 0.20, 0.0, 1.2) - x;
  white = mix(white, max(white, mix(-0.2, 0.05, smoothstep(0.20, 0.26, q.z))), f);
  white = mix(white, min(white, -stripe), smoothstep(0.05, 0.10, q.z));
  white = max(white, -0.16 - q.y);
  vec2 b = vec2(x - ex * 0.78, q.y - ey - uEyeP.z); b = mat2(0.94, 0.34, -0.34, 0.94) * b;
  float brow = 0.030 - length(b * vec2(0.80, 1.35));
  float gog = 0.082 - length(vec2(x - ex, q.y - ey + 0.018));
  return max(max(white, mix(-0.2, brow, f)), mix(-0.2, q.y < ey + 0.01 && lid < 0.5 ? gog : -0.2, f));
}
`;
const VARY = 'attribute vec3 aux; attribute vec4 colB; attribute vec4 furD;\nvarying vec3 vAux2; varying vec3 vRest; varying vec4 vColB; varying vec4 vFur; varying float vH; varying float vJaw, vLid; varying vec3 vMask; uniform float uJaw; uniform vec4 uLidB, uEyeF;\n';

export function coatMaterial(u, shell) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = VARY + (shell ? 'attribute float aShell; uniform float uLayers; uniform float uFluff;\n' : '') + sh.vertexShader.replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
  { // a shut lid is pressed level with the face: it should catch the light like the face too, not like a ball
    vec4 si = skinIndex; vec2 lw = vec2(dot(skinWeight, step(uLidB.x - 0.5, si) * step(si, vec4(uLidB.x + 2.5))), dot(skinWeight, step(uLidB.y - 0.5, si) * step(si, vec4(uLidB.y + 2.5))));
    vLid = dot(skinWeight, step(uLidB.x - 0.5, si) * step(si, vec4(uLidB.x + 1.5))) + dot(skinWeight, step(uLidB.y - 0.5, si) * step(si, vec4(uLidB.y + 1.5)));
    float shut = lw.x * uLidB.z + lw.y * uLidB.w;
    if (shut > 0.01) objectNormal = normalize(mix(normalize(objectNormal), normalize((bindMatrixInverse * getBoneMatrix(uEyeF.w) * bindMatrix * vec4(uEyeF.x * (lw.x > lw.y ? 1.0 : -1.0), uEyeF.y + 0.5, uEyeF.z, 0.0)).xyz), shut * 0.88));
  }`).replace('#include <skinning_vertex>', `#include <skinning_vertex>
  // the masked face is painted over whatever lies there: a lid takes the colour of the spot it is drawn over
  vMask = position; if (vLid > 0.01) vMask = (inverse(bindMatrixInverse * getBoneMatrix(uEyeF.w) * bindMatrix) * vec4(transformed, 1.0)).xyz;`).replace('#include <begin_vertex>', `#include <begin_vertex>
  vRest = position; vAux2 = aux; vColB = colB; vFur = furD; vH = 0.0; vJaw = dot(skinWeight, vec4(equal(skinIndex, vec4(uJaw))));` + (shell ? `
  vH = (aShell + 1.0) / uLayers;
  // hair rises from the skin and bends over the way it is combed
  transformed += (normal * (vH * 0.62 - vH * vH * 0.12) + furD.xyz * vH * vH * 0.62) * furD.w * uFluff;` : ''));
    sh.fragmentShader = COMMON + sh.fragmentShader
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  vec3 rq = vRest * uCell * mix(1.0, 0.55, uCurl), rk = vRest / uScale * 26.0;
  vec3 cw = normalize(vec3(n3(rk + 3.3), n3(rk + 17.1), n3(rk + 31.7)) - 0.5 + 1e-4);                 // (wool: every lock turns its own way)
  ${shell ? `vec3 cl = normalize(mix(normalize(vFur.xyz + 1e-5), cw * 1.3, uCurl) + 1e-5);
  float lock = 0.5 + ((n3(rq) + n3(rq - cl * 1.5)) * 0.41 + n3(rq * 0.31 + 7.0) * 0.18 - 0.5) * 1.2;   // (each hair is longer than it is wide)
  float cut = mix(0.34, 0.74, vH);
  if (lock < cut || vFur.w < 0.0008 * uScale) discard;` : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 rp = vRest / uScale;
  // streaks: the same locks smeared along the way the hair lies
  vec3 cd = normalize(mix(normalize(vFur.xyz + 1e-5), cw * 1.3, uCurl) + 1e-5);
  float streak = (n3(rq * 0.8) + n3(rq * 0.8 + cd * 1.6) + n3(rq * 0.8 + cd * 3.2) + n3(rq * 0.8 + cd * 4.8)) * 0.25;
  float hairy = smoothstep(0.001, 0.004, vFur.w / uScale) * (1.0 - vAux);
  float tuft = n3(rp * 26.0);
  {
    float thr = 0.5 + (streak - 0.5) * 0.70 * hairy + (tuft - 0.5) * 0.26 * hairy, aw = min(fwidth(vColB.a), 0.1) + 0.11, pal = vColB.a;
    if (uHead.w > 0.5) { vec3 hq = (vMask / uScale - vec3(0.0, uHead.yz)) / uHead.x;
      float on = smoothstep(-0.10, -0.02, hq.z) * smoothstep(-0.42, -0.34, hq.y) * smoothstep(0.42, 0.36, hq.y) * (1.0 - vJaw) * vAux2.z;
      if (on > 0.0) { float fm = faceMask(hq, smoothstep(0.0, 0.05, vLid)); pal = mix(pal, clamp(0.5 + fm / 0.05, 0.0, 1.0), on); aw = mix(aw, min(fwidth(fm) * 14.0, 0.2) + 0.12, on); thr = mix(thr, 0.5 + (streak - 0.5) * 0.7 * hairy, on); } }
    diffuseColor.rgb = mix(diffuseColor.rgb, vColB.rgb, smoothstep(thr - aw, thr + aw, pal));
  }
  if (uHead.w > 4.5 && uHead.w < 5.5 && vAux2.z > 0.5) diffuseColor.rgb *= 1.0 - 0.62 * creases((vMask / uScale - vec3(0.0, uHead.yz)) / uHead.x) * (1.0 - vAux);
  if (vAux2.y > 0.0) { float st = 0.5 + (streak - 0.5) * 0.9 * hairy + (tuft - 0.5) * 0.3; diffuseColor.rgb = mix(diffuseColor.rgb, uSadC, smoothstep(st - 0.12, st + 0.12, vAux2.y) * (1.0 - smoothstep(0.35, 0.65, vColB.a))); }
  if (uCurl > 0.5) { float cu = n3(rp * 62.0) * 0.6 + n3(rp * 34.0) * 0.4; diffuseColor.rgb *= 1.0 + hairy * (cu - 0.36) * 0.62; }
  diffuseColor.rgb *= 1.0 + hairy * ((streak - 0.5) * 0.80 + (tuft - 0.5) * 0.05);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(1.02, 0.98, 0.94), hairy * clamp(1.1 - streak * 1.6, 0.0, 1.0));   // warm in the depth of the coat
  ${shell ? 'diffuseColor.rgb *= mix(0.80, 1.12, vH);' : 'diffuseColor.rgb *= 1.0 - 0.08 * hairy;'}
  // nose leather: a rounded triangle with a crisp edge, whatever the mesh does
  vec2 nq = vec2(abs(rp.x), rp.y - uNose.x) / uNose.z;
  float n1 = length((nq - vec2(0.0, 0.004)) / vec2(0.066, 0.043)) - 1.0, n2 = length((nq + vec2(0.0, 0.026)) / vec2(0.030, 0.034)) - 1.0, nh = max(0.7 - abs(n1 - n2), 0.0) / 0.7;
  float nd = min(n1, n2) - nh * nh * 0.175, na = fwidth(nd) + 0.05;
  float leather = (1.0 - smoothstep(-na, na, nd)) * smoothstep(uNose.y - 0.022, uNose.y - 0.016, rp.z);
  // nostrils: a round opening that trails off in a slit toward the side
  float ns = length((nq - vec2(0.029, -0.005)) / vec2(0.0155, 0.0125)) - 1.0, nt = length((mat2(0.90, 0.44, -0.44, 0.90) * (nq - vec2(0.047, -0.015))) / vec2(0.019, 0.0062)) - 1.0;
  float hole = (1.0 - smoothstep(-0.35, 0.25, min(ns, nt))) * leather;
  diffuseColor.rgb = mix(diffuseColor.rgb, uNoseC * (0.85 + 0.35 * n3(rp * 520.0)) * mix(1.0 + 0.9 * (1.0 - smoothstep(0.05, 0.45, abs(min(ns, nt) - 0.35))), 0.06, hole) * (1.0 - 0.35 * (1.0 - smoothstep(0.001, 0.0035, nq.x)) * (1.0 - smoothstep(-0.012, 0.0, nq.y))), leather);
  // the fine line from the nose down to the mouth
  { float ph = (1.0 - smoothstep(uPhil.x * 0.45, uPhil.x, abs(rp.x))) * smoothstep(uPhil.y, mix(uPhil.y, uPhil.z, 0.7), rp.y) * (1.0 - smoothstep(uPhil.z - uPhil.x, uPhil.z, rp.y)) * smoothstep(uPhil.w - 0.01, uPhil.w, rp.z) * (1.0 - smoothstep(0.2, 0.5, vJaw));
    diffuseColor.rgb *= 1.0 - 0.55 * ph * (1.0 - vAux); }
  // the mouth line: along the lower edge of the upper lip, ending in a small upward curl on the cheek
  { float t = (rp.z - uSmile.x) / uSmile.z, y = t > 0.0 ? uSmile.y + uSmile.w * t + uSmileB * t * t : uSmile.y + uPhil.x * 60.0 * t * t;
    float w = uPhil.x * mix(0.5, 1.15, smoothstep(-0.32, 0.1, t))${shell ? ' * 2.0' : ''}, sl = (1.0 - smoothstep(w * 0.5, w, abs(rp.y - y - w * 0.6))) * smoothstep(mix(-0.17, -0.34, uGrin), mix(-0.05, -0.24, uGrin), t) * (1.0 - smoothstep(0.75, 1.0, t)) * step(uPhil.x * 4.0, abs(rp.x)) * (1.0 - smoothstep(0.35, 0.6, vJaw) * smoothstep(-0.05, 0.08, t));
    ${shell ? 'if (sl > 0.06) discard;' : ''}                                                               // (no hair over the line, or it frays)
    diffuseColor.rgb = mix(diffuseColor.rgb, uNoseC * 1.6, 0.85 * sl * (1.0 - smoothstep(0.22, 0.4, vAux))); }
  diffuseColor.rgb *= 1.0 + uLidK * smoothstep(0.1, 0.6, vLid) * (1.0 - vAux);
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
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(mix(roughnessFactor, 0.55, mudK * 0.7), mix(0.24, 0.40 + 0.4 * hole, leather), max(vAux, leather));')
      .replace('#include <opaque_fragment>', `{
  // light catching the soft tips along the outline
  float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.4);
  outgoingLight += (uSheen + 1.2 * vAux2.y * (1.0 - vColB.a)) * fres * (diffuseColor.rgb * 0.7 + vec3(0.05, 0.043, 0.035)) * hairy;
  outgoingLight += diffuseColor.rgb * 0.06;
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'coat3d-' + (shell ? 'hair' : 'skin') + '-22';
  return m;
}

// Eyes: a real ball that turns; iris, pupil and the ring round the iris are drawn from the direction on the ball, and a
// window-shaped light sits high on the side the light comes from, however the eye turns.
export function ballMaterial(iris, cloud) {
  if (iris[2] > iris[0]) iris = [iris[0] + (0.80 - iris[0]) * 0.30, iris[1] + (0.90 - iris[1]) * 0.30, iris[2] + (0.97 - iris[2]) * 0.30];   // (icy rather than deep blue)
  const lin = iris.map(c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  const u = { uIris: { value: new THREE.Vector3(...lin) }, uIrisK: { value: iris[2] > iris[0] ? 0.80 : 1.5 }, uCloud: { value: cloud || 0 }, uGazeP: { value: 0 }, uLidEdge: { value: new THREE.Vector2(0.8, 0.8) } };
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
  vec3 white = mix(vec3(0.46, 0.41, 0.38), vec3(0.12, 0.07, 0.06), smoothstep(1.22, 1.5, r));
  vec3 c = mix(ir, white, smoothstep(1.08 - aa, 1.08 + aa, r));
  c = mix(vec3(0.004), c, smoothstep(0.45 - aa, 0.47 + aa, r));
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
  m.customProgramCacheKey = () => 'coat3d-eye-5';
  return { material: m, uniforms: u, release() { m.dispose(); } };
}
