// The soft shade a sculpted dog leaves on the floor right under it (the sun's shadow falls beside it): each big part of
// the body is treated as a ball above the floor, and the shade is how much of the sky that ball hides. One flat square,
// one draw call; it sits still while the balls follow the bones.
import { THREE } from '../gfx/gfx.js';

const N = 12, _v = new THREE.Vector3();
let geo = null;

export function createContact(root) {
  geo = geo || new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const ball = Array.from({ length: N }, () => new THREE.Vector4(0, 9, 0, 0));
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { uBall: { value: ball }, uSize: { value: 1 } },
    vertexShader: 'uniform float uSize; varying vec2 vP; void main() { vec3 p = position * uSize; vP = p.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
    fragmentShader: `uniform vec4 uBall[${N}]; uniform float uSize; varying vec2 vP;
void main() {
  float open = 1.0;
  for (int i = 0; i < ${N}; i++) { vec4 b = uBall[i]; vec2 d = vP - b.xz; float h = max(b.y, b.w * 0.8), l2 = dot(d, d) + h * h; open *= 1.0 - min(0.9, b.w * b.w * h / (l2 * sqrt(l2))); }
  gl_FragColor = vec4(0.16, 0.09, 0.05, (1.0 - open) * 0.85 * (1.0 - smoothstep(0.36, 0.5, length(vP) / uSize)));
}` });
  const mesh = new THREE.Mesh(geo, mat); mesh.position.y = 0.0015; mesh.renderOrder = -1; mesh.raycast = () => {}; root.add(mesh);
  return {
    mesh,
    update(rig) {
      const L = rig.L, B = rig.B, H = L.withers; mat.uniforms.uSize.value = H * 3.6;
      const put = (i, bone, r) => { rig.modelPos(B[bone], _v); ball[i].set(_v.x, _v.y, _v.z, r); };
      put(0, 'ribs', L.cRx * 0.95); put(1, 'belly', L.rRx * 0.8); put(2, 'pelvis', L.rRx); put(3, 'head', L.hR * 0.9);
      ['pawL', 'pawR', 'pawHL', 'pawHR'].forEach((k, j) => put(4 + j, k, L.paw * 0.95)); put(8, 'neck1', L.cRx * 0.6); put(9, 'shinL', L.rRx * 0.7); put(10, 'shinR', L.rRx * 0.7);
      if (B.nose !== undefined) put(11, 'nose', L.hR * 0.45);
    },
    dispose() { mat.dispose(); root.remove(mesh); },
  };
}
