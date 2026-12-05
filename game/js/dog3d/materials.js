// Materials for the 3D dog. The coat is vertex-coloured (patterns baked per vertex at build time); the fur shader
// adds a soft velvet rim (sheen), a fine fur-grain mottling in rest space (does not swim when the dog moves),
// mud (setDirty) and a per-vertex gloss channel (nose, tongue, mouth are shiny; fur is matte).
import { THREE } from '../gfx/gfx.js';

export function makeFurMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 });
  const u = { uDirt: { value: 0 }, uScale: { value: 1 }, uSheen: { value: 0.55 }, uWet: { value: 0 },
    // closed eyes are sculpted INTO the coat (the eyeball sinks under the skin): per eye centre, frame (rest space,
    // metres), radius and shut state (amount, lid-line curve, line height, -)
    uEyeC: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uEyeX: { value: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(1, 0, 0)] },
    uEyeY: { value: [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0)] }, uEyeF: { value: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 1)] },
    uRe: { value: 0.01 }, uShut: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uLash: { value: new THREE.Color(0.06, 0.045, 0.04) },
    uMud: { value: new THREE.Vector4(0, 0, 0, 0) } };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'attribute float aux;\nattribute vec4 colB;\nvarying float vAux;\nvarying vec3 vRest;\nvarying vec4 vColB;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vRest = position; vAux = aux; vColB = colB;');
    sh.fragmentShader = `uniform float uDirt; uniform float uScale; uniform float uSheen; uniform float uWet;
uniform vec3 uEyeC[2]; uniform vec3 uEyeX[2]; uniform vec3 uEyeY[2]; uniform vec3 uEyeF[2]; uniform float uRe; uniform vec4 uShut[2];
uniform vec3 uLash; uniform vec4 uMud;
varying float vAux; varying vec3 vRest; varying vec4 vColB;
// closed eye: x = height (metres, for the bump), y = lash-line darkness, z = crease shadow
vec3 eyeShut(vec3 p) {
  vec3 o = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    vec4 S = uShut[i];
    if (S.x < 0.01) continue;
    vec3 q = (p - uEyeC[i]) / uRe;
    float x = dot(q, uEyeX[i]), y = dot(q, uEyeY[i]), z = dot(q, uEyeF[i]);
    if (z < 0.0 || abs(x) > 1.5 || abs(y) > 1.5) continue;
    float xo = x * (i == 0 ? 1.0 : -1.0);          // + toward the outer corner
    float r = length(vec2(x * 0.92, y * 1.08));
    // the lid: a soft rounded dome over the sunken eyeball, flowing into the brow and cheek
    float dome = (1.0 - smoothstep(0.15, 1.3, r)) * 0.17;
    // the closed lid line: curved across the eye (S.y > 0 = a soft smile of sleep, < 0 = the arch of a happy squint),
    // slightly lower toward the outer corner, tapered at both ends
    float yl = S.z + S.y * x * x - 0.08 * xo;
    float d = y - yl;
    float span = 1.0 - smoothstep(0.62, 0.92, abs(x) + 0.08 * max(xo, 0.0));
    float wl = 0.045 + 0.03 * (1.0 - span);
    float line = exp(-d * d / (wl * wl)) * span;
    // the upper lid rolls over the lower one: a fold just above the line, a shadowed crease just below it
    float fold = exp(-(d - 0.1) * (d - 0.1) / 0.012) * span;
    float crease = exp(-(d + 0.05) * (d + 0.05) / 0.01) * span;
    o.x += S.x * (dome + 0.05 * fold - 0.07 * line - 0.03 * crease) * uRe;
    o.y += S.x * line;
    o.z += S.x * crease * 0.6;
  }
  return o;
}
float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 rp = vRest / uScale;
  float furN = n3(rp * vec3(90.0, 38.0, 90.0)) * 0.6 + n3(rp * 210.0) * 0.4;
  {
    // coat pattern: threshold the interpolated field (smooth curves), fuzzed by the fur grain like real patch edges
    // soft, slightly feathered patch edges (fur overlapping the boundary), never a hard cut-paper line
    float aw = fwidth(vColB.a);
    float thr = 0.5 + (n3(rp * vec3(34.0, 20.0, 34.0)) - 0.5) * 0.09 + (furN - 0.5) * 0.08;
    aw = min(aw, 0.08);
    float kk = smoothstep(thr - aw - 0.045, thr + aw + 0.045, vColB.a);
    diffuseColor.rgb = mix(diffuseColor.rgb, vColB.rgb, kk);
  }
  diffuseColor.rgb *= mix(0.9 + 0.17 * furN, 1.0, vAux);
  vec3 eyeS = (uShut[0].x + uShut[1].x) > 0.01 ? eyeShut(vRest) : vec3(0.0);
  diffuseColor.rgb *= 1.0 - 0.35 * eyeS.z;
  diffuseColor.rgb = mix(diffuseColor.rgb, uLash, clamp(eyeS.y * 0.92, 0.0, 1.0));
  // mud (setDirty): real patches, not a tint. Paws and lower legs get muddy first, then the belly / underside and
  // the chest front, then splotches and splashes on flanks, cheeks and tail; wet dark centres, drier lighter rims.
  // uMud = (leg height, chest centre y, chest radius y) in size-1 units
  float mudK = 0.0;
  if (uDirt > 0.001) {
    float dn = n3(rp * 13.0) * 0.6 + n3(rp * 37.0) * 0.3 + n3(rp * 90.0) * 0.1;
    float legs = 1.0 - smoothstep(uMud.x * (0.25 + 0.55 * uDirt), uMud.x * (0.45 + 0.6 * uDirt), rp.y + (dn - 0.5) * uMud.x * 0.5);
    float under = (1.0 - smoothstep(uMud.y - uMud.z * 0.95, uMud.y - uMud.z * (0.75 - 0.35 * uDirt), rp.y + (dn - 0.5) * uMud.z * 0.6)) * smoothstep(0.15, 0.55, uDirt);
    float splash = smoothstep(0.83 - 0.22 * uDirt, 0.86 - 0.22 * uDirt, n3(rp * 9.0 + 3.1) * 0.75 + n3(rp * 31.0) * 0.25) * smoothstep(0.3, 0.7, uDirt);
    float m = max(max(legs * smoothstep(0.0, 0.25, uDirt), under), splash) * (1.0 - vAux);
    mudK = smoothstep(0.35, 0.55, m);
    float rim = mudK * (1.0 - smoothstep(0.55, 0.85, m));
    vec3 wet = vec3(0.23, 0.15, 0.09) * (0.85 + 0.3 * furN), dry = vec3(0.47, 0.36, 0.25) * (0.9 + 0.2 * furN);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(wet, dry, rim * 0.8 + 0.25 * smoothstep(0.6, 0.9, n3(rp * 120.0))), mudK * 0.94);
  }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(mix(roughnessFactor, 0.55, mudK * 0.7), 0.28, vAux);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    // procedural fur grain as a bump (hair strands run mostly vertically / along the body); fades out when the grain
    // gets smaller than a pixel so far dogs do not sparkle
    vec3 rq = vRest / uScale;
    float fp = length(fwidth(rq)) * 260.0;
    float fade = (1.0 - smoothstep(0.35, 1.2, fp)) * (1.0 - vAux);
    if (fade > 0.01 || eyeS.x != 0.0) {
      float bh = (n3(rq * vec3(300.0, 110.0, 300.0)) * 0.7 + n3(rq * 150.0) * 0.3) * 0.0006 * uScale * fade + eyeS.x;
      vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
      float dhx = dFdx(bh), dhy = dFdy(bh);
      vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
      float det = dot(dpx, r1);
      vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
      normal = normalize(abs(det) * normal - grad);
    }
  }`)
      .replace('#include <opaque_fragment>', `{
  float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.6);
  outgoingLight += uSheen * fres * (diffuseColor.rgb * 0.55 + vec3(0.12, 0.1, 0.08)) * (1.0 - vAux);
  outgoingLight += diffuseColor.rgb * 0.05;
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'dog3d-fur-v6';
  return m;
}

// ---------- eyes ----------
const eyeCache = new Map();
function eyeTexture(iris, cloud) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#f6efe6'; x.fillRect(0, 0, 128, 128);
  const ir = [iris[0] * 255, iris[1] * 255, iris[2] * 255].map(Math.round);
  const col = (k, a = 1) => `rgba(${Math.min(255, ir[0] * k) | 0},${Math.min(255, ir[1] * k) | 0},${Math.min(255, ir[2] * k) | 0},${a})`;
  // iris (big, film-style), darker rim, lighter lower crescent
  const R = 57;
  let g = x.createRadialGradient(64, 70, 4, 64, 64, R);
  g.addColorStop(0, col(1.5)); g.addColorStop(0.55, col(1.05)); g.addColorStop(0.86, col(0.7)); g.addColorStop(1, col(0.35));
  x.fillStyle = g; x.beginPath(); x.arc(64, 64, R, 0, Math.PI * 2); x.fill();
  // fibres
  x.strokeStyle = col(1.7, 0.18); x.lineWidth = 1.2;
  for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; x.beginPath(); x.moveTo(64 + Math.cos(a) * 30, 64 + Math.sin(a) * 30); x.lineTo(64 + Math.cos(a) * 52, 64 + Math.sin(a) * 52); x.stroke(); }
  // pupil
  g = x.createRadialGradient(64, 62, 2, 64, 64, 30);
  g.addColorStop(0, '#0b0807'); g.addColorStop(0.85, '#140e0c'); g.addColorStop(1, 'rgba(20,14,12,0)');
  x.fillStyle = g; x.beginPath(); x.arc(64, 64, 30, 0, Math.PI * 2); x.fill();
  // lower glow
  g = x.createRadialGradient(64, 98, 2, 64, 96, 30);
  g.addColorStop(0, col(2.2, 0.55)); g.addColorStop(1, col(2, 0));
  x.fillStyle = g; x.beginPath(); x.arc(64, 64, R - 2, 0, Math.PI * 2); x.fill();
  if (cloud > 0) {
    g = x.createRadialGradient(60, 60, 2, 64, 64, R);
    g.addColorStop(0, `rgba(205,220,235,${0.55 * cloud})`); g.addColorStop(1, `rgba(190,205,225,${0.25 * cloud})`);
    x.fillStyle = g; x.beginPath(); x.arc(64, 64, R, 0, Math.PI * 2); x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2;
  return t;
}
// Eyelids are painted on the eyeball in the shader (no separate lid shells): the eye mesh stays still in the head and
// the iris is rotated in the shader for gaze, so the upper / lower lid edges are exact curves in head space. Closed
// lids are coat coloured with a thin dark crease (a "^" when the lower lid pushes up in a happy squint, a soft "‿"
// in a blink or sleep), never a gap. Uniforms are per dog (eyeUniforms) and shared by the eye + highlight materials.
export function eyeUniforms() {
  return {
    uLid: { value: [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)] },   // lidU, lidD, slant, -
    uGaze: { value: [new THREE.Vector2(), new THREE.Vector2()] },                    // yaw, pitch
    uLidUp: { value: [new THREE.Color(), new THREE.Color()] },
    uLidDn: { value: [new THREE.Color(), new THREE.Color()] },
  };
}
const LID_GLSL = `
uniform vec4 uLid[2]; uniform vec2 uGaze[2]; uniform vec3 uLidUp[2]; uniform vec3 uLidDn[2];
varying vec4 vEyeL;
// eye-frame direction d (x = dog's left, y = up, z = out of the eye); side 0 = left eye, 1 = right
// returns (yUpperEdge, yLowerEdge) at d.x
vec2 lidEdges(vec3 d, vec4 L, float sideS) {
  float xo = d.x * sideS;                 // + = outer corner
  float x2 = xo * xo;
  float ld = clamp(L.y, 0.0, 1.0);
  float lu = clamp(L.x * 1.12, -0.2, 1.0);
  lu = lu > 0.0 ? pow(lu, 1.4) : lu;
  float yD = mix(-0.74 + 0.4 * x2, 0.18 - 1.25 * x2, ld);
  float yUo = 0.8 - 0.1 * x2 - L.z * 0.22 * xo;
  float yU = mix(yUo, yD - 0.03, lu);
  return vec2(yU, yD);
}
`;
export function eyeMaterial(iris, cloud = 0, U = eyeUniforms()) {
  const k = iris.map(v => v.toFixed(2)).join(',') + '|' + cloud.toFixed(1);
  let e = eyeCache.get(k);
  if (!e) { e = { tex: eyeTexture(iris, cloud), refs: 0 }; eyeCache.set(k, e); }
  e.refs++;
  const m = new THREE.MeshStandardMaterial({ map: e.tex, roughness: 0.14, metalness: 0, emissive: 0x150d0a });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'attribute vec4 eyeL;\nattribute vec3 eyeF;\nvarying vec4 vEyeL;\nvarying vec3 vEyeF;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vEyeL = eyeL;')
      .replace('#include <skinnormal_vertex>', '#include <skinnormal_vertex>\n vEyeF = normalMatrix * (skinMatrix * vec4(eyeF, 0.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vEyeF;\n' + LID_GLSL + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(mix(normal, normalize(vEyeF), lidK * 0.25)); // lids follow the eyeball curve (shaded like the face)')
      .replace('#include <map_fragment>', `
  float lidK = 0.0;
  {
    bool R = vEyeL.w > 0.5;
    vec4 L = R ? uLid[1] : uLid[0]; vec2 G = R ? uGaze[1] : uGaze[0];
    vec3 d = normalize(vEyeL.xyz);
    // iris follows the gaze: rotate the surface direction back by yaw, then pitch
    float cy = cos(G.x), sy = sin(G.x), cp = cos(G.y), sp = sin(G.y);
    vec3 r = vec3(cy * d.x - sy * d.z, d.y, sy * d.x + cy * d.z);
    r = vec3(r.x, cp * r.y - sp * r.z, sp * r.y + cp * r.z);
    vec2 euv = r.z > 0.0 ? 0.5 + r.xy * 0.5 : vec2(0.02);
    vec4 sampledDiffuseColor = texture2D(map, euv);
    diffuseColor *= sampledDiffuseColor;
    vec2 E = lidEdges(d, L, R ? -1.0 : 1.0);
    float aa = max(fwidth(d.y) * 1.2, 0.006);
    // soft shadow of the upper lid on the eyeball
    diffuseColor.rgb *= 1.0 - 0.38 * smoothstep(0.2, 0.0, E.x - d.y);
    float up = smoothstep(E.x - aa, E.x + aa, d.y);
    float dn = 1.0 - smoothstep(E.y - aa, E.y + aa, d.y);
    lidK = max(up, dn);
    vec3 cU = R ? uLidUp[1] : uLidUp[0], cD = R ? uLidDn[1] : uLidDn[0];
    // lid colour: upper above, lower below (the crease sits on the lower lid's edge when closed)
    vec3 lc = mix(cD, cU, smoothstep(E.y - 0.05, E.y + 0.12, d.y));
    // thin dark lash line along the upper lid edge, fainter rim on the lower lid
    float lash = smoothstep(E.x + 0.075 + aa, E.x + 0.02, d.y) * up;
    float rimD = smoothstep(E.y - 0.05 - aa, E.y - 0.005, d.y) * dn * 0.45;
    lc = mix(lc, vec3(0.045, 0.03, 0.025), max(lash * 0.92, rimD));
    // lids are skin + fur: a little fur grain, and a soft crease shadow where the lid tucks under the brow / cheek
    float lg = fract(sin(dot(floor(d.xy * 90.0), vec2(12.9898, 78.233))) * 43758.5453);
    lc *= (0.93 + 0.08 * lg) * (1.0 - 0.3 * smoothstep(0.55, 0.15, d.z));
    diffuseColor.rgb = mix(diffuseColor.rgb, lc, lidK);
  }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.82, lidK);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= 1.0 - lidK;')
      .replace('#include <opaque_fragment>', `{
  // lids are lit like the coat around them (same velvet rim + lift), so a closed eye blends into the face
  float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.6);
  outgoingLight += lidK * (0.55 * fres * (diffuseColor.rgb * 0.55 + vec3(0.12, 0.1, 0.08)) + diffuseColor.rgb * 0.05);
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'dog3d-eye-v6';
  return { material: m, uniforms: U, release() { m.dispose(); if (--e.refs <= 0) { e.tex.dispose(); eyeCache.delete(k); } } };
}

// Catch-light spots: hidden where a lid covers them.
export function highlightMaterial(U) {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'attribute vec4 eyeL;\nvarying vec4 vEyeL;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vEyeL = eyeL;');
    sh.fragmentShader = LID_GLSL + sh.fragmentShader.replace('void main() {', `void main() {
  {
    bool R = vEyeL.w > 0.5;
    vec3 d = normalize(vEyeL.xyz);
    vec2 E = lidEdges(d, R ? uLid[1] : uLid[0], R ? -1.0 : 1.0);
    if (d.y > E.x - 0.04 || d.y < E.y + 0.03) discard;
  }`);
  };
  m.customProgramCacheKey = () => 'dog3d-hl-v3';
  return m;
}

// Shared invisible material for picking proxies.
let pm = null;
export function proxyMaterial() { if (!pm) pm = new THREE.MeshBasicMaterial({ visible: false }); return pm; }
