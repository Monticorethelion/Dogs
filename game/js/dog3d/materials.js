// Materials for the 3D dog. The coat is vertex-coloured (patterns baked per vertex at build time); the fur shader
// adds a soft velvet rim (sheen), a fine fur-grain mottling in rest space (does not swim when the dog moves),
// mud (setDirty) and a per-vertex gloss channel (nose, tongue, mouth are shiny; fur is matte).
import { THREE } from '../gfx/gfx.js';

export function makeFurMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 });
  const u = { uDirt: { value: 0 }, uScale: { value: 1 }, uSheen: { value: 0.55 }, uWet: { value: 0 } };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'attribute float aux;\nattribute vec4 colB;\nvarying float vAux;\nvarying vec3 vRest;\nvarying vec4 vColB;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vRest = position; vAux = aux; vColB = colB;');
    sh.fragmentShader = `uniform float uDirt; uniform float uScale; uniform float uSheen; uniform float uWet;
varying float vAux; varying vec3 vRest; varying vec4 vColB;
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
    float aw = fwidth(vColB.a);
    float thr = 0.5 + (n3(rp * vec3(120.0, 50.0, 120.0)) - 0.5) * 0.06;
    float kk = smoothstep(thr - aw * 0.8 - 0.012, thr + aw * 0.8 + 0.012, vColB.a);
    diffuseColor.rgb = mix(diffuseColor.rgb, vColB.rgb, kk);
  }
  diffuseColor.rgb *= mix(0.9 + 0.17 * furN, 1.0, vAux);
  if (uDirt > 0.001) {
    float dn = n3(rp * 14.0) * 0.65 + n3(rp * 41.0) * 0.35;
    float low = 1.0 - smoothstep(0.05, 0.5, rp.y);
    float dm = smoothstep(0.62 - 0.5 * uDirt - 0.35 * low * uDirt, 0.8 - 0.4 * uDirt, dn) * min(1.0, uDirt * 1.6) * (1.0 - vAux);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.25, 0.16) * (0.8 + 0.4 * furN), dm * 0.82);
  }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.28, vAux);')
      .replace('#include <opaque_fragment>', `{
  float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.6);
  outgoingLight += uSheen * fres * (diffuseColor.rgb * 0.55 + vec3(0.12, 0.1, 0.08)) * (1.0 - vAux);
  outgoingLight += diffuseColor.rgb * 0.05;
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'dog3d-fur-v2';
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
export function eyeMaterial(iris, cloud = 0) {
  const k = iris.map(v => v.toFixed(2)).join(',') + '|' + cloud.toFixed(1);
  let e = eyeCache.get(k);
  if (!e) {
    const m = new THREE.MeshStandardMaterial({ map: eyeTexture(iris, cloud), roughness: 0.14, metalness: 0, emissive: 0x150d0a });
    e = { m, refs: 0 }; eyeCache.set(k, e);
  }
  e.refs++;
  return { material: e.m, release() { if (--e.refs <= 0) { e.m.map.dispose(); e.m.dispose(); eyeCache.delete(k); } } };
}

let hl = null;
export function highlightMaterial() {
  if (!hl) hl = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  return hl;
}

// Shared invisible material for picking proxies.
let pm = null;
export function proxyMaterial() { if (!pm) pm = new THREE.MeshBasicMaterial({ visible: false }); return pm; }
