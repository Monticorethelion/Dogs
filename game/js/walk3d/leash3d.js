// A physical leash: a verlet rope between your hand and the dog's collar. It sags and swings while slack,
// snaps straight and blushes red as it goes taut. One draw call (a tube whose vertices are rewritten each frame).
//   const L = makeLeash({ length: 1.7 }); scene.add(L.mesh);
//   L.update(dt, handVec3, collarVec3, groundY(x,z)) -> tension 0..1 ;  L.snapTo(hand, collar) ; L.dispose()
import { THREE } from '../gfx/gfx.js';

export function makeLeash({ length = 1.7, n = 18, radius = 0.017, color = '#ef8a6a', sides = 5 } = {}) {
  const pts = Array.from({ length: n }, () => new THREE.Vector3()), prev = pts.map(p => p.clone());
  const seg = length / (n - 1);
  const pos = new Float32Array(n * sides * 3), nor = new Float32Array(n * sides * 3), idx = [];
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) {
    const a = i * sides + j, b = i * sides + (j + 1) % sides, c = a + sides, d = b + sides;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setIndex(idx);
  const base = new THREE.Color(color), red = new THREE.Color('#e0412a');
  const mat = new THREE.MeshStandardMaterial({ color: base.clone(), roughness: 0.55, emissive: base.clone().multiplyScalar(0.25) });
  const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.frustumCulled = false;
  const clip = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 5, 10), new THREE.MeshStandardMaterial({ color: '#c9c4bd', metalness: 0.6, roughness: 0.3 }));
  mesh.add(clip);
  const t = new THREE.Vector3(), nA = new THREE.Vector3(), nB = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3();
  let tension = 0, buzz = 0, time = 0;
  const L = {
    mesh, get tension() { return tension; }, length,
    snapTo(a, b) { for (let i = 0; i < n; i++) { pts[i].lerpVectors(a, b, i / (n - 1)); pts[i].y -= Math.sin(i / (n - 1) * Math.PI) * 0.3; prev[i].copy(pts[i]); } },
    update(dt, a, b, gy) {
      time += dt;
      const h = Math.min(dt, 1 / 30);
      for (let i = 1; i < n - 1; i++) { // verlet with damping and gravity
        const p = pts[i], q = prev[i];
        tmp.copy(p).sub(q).multiplyScalar(0.96); q.copy(p); p.add(tmp); p.y -= 9.8 * h * h;
      }
      pts[0].copy(a); pts[n - 1].copy(b);
      for (let it = 0; it < 14; it++) {
        for (let i = 0; i < n - 1; i++) {
          const p = pts[i], q = pts[i + 1]; tmp.copy(q).sub(p); const d = tmp.length() || 1e-6, diff = (d - seg) / d;
          const wa = i === 0 ? 0 : 0.5, wb = i + 1 === n - 1 ? 0 : 0.5, s = wa + wb || 1;
          if (wa) p.addScaledVector(tmp, diff * wa / s); if (wb) q.addScaledVector(tmp, -diff * wb / s);
        }
        for (let i = 1; i < n - 1; i++) { const g = gy ? gy(pts[i].x, pts[i].z) + 0.015 : 0.015; if (pts[i].y < g) pts[i].y = g; }
      }
      const span = a.distanceTo(b);
      tension = Math.max(0, Math.min(1, (span - length * 0.86) / (length * 0.14)));
      if (span > length * 0.995) for (let i = 1; i < n - 1; i++) pts[i].lerpVectors(a, b, i / (n - 1)); // fully taut: dead straight
      buzz = tension > 0.6 ? (tension - 0.6) * 0.012 : 0;
      // rebuild tube
      for (let i = 0; i < n; i++) {
        const p = pts[i];
        t.copy(pts[Math.min(n - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize();
        nA.crossVectors(t, up); if (nA.lengthSq() < 1e-6) nA.set(1, 0, 0); nA.normalize(); nB.crossVectors(t, nA).normalize();
        const wob = buzz * Math.sin(time * 70 + i);
        for (let j = 0; j < sides; j++) {
          const ang = j / sides * Math.PI * 2, c = Math.cos(ang), s = Math.sin(ang), k = (i * sides + j) * 3;
          const nx = nA.x * c + nB.x * s, ny = nA.y * c + nB.y * s, nz = nA.z * c + nB.z * s;
          pos[k] = p.x + nx * radius + nB.x * wob; pos[k + 1] = p.y + ny * radius + nB.y * wob; pos[k + 2] = p.z + nz * radius + nB.z * wob;
          nor[k] = nx; nor[k + 1] = ny; nor[k + 2] = nz;
        }
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
      mat.color.copy(base).lerp(red, tension * 0.55);
      clip.position.copy(b); clip.lookAt(pts[n - 2]);
      return tension;
    },
    point(i) { return pts[Math.max(0, Math.min(n - 1, i))]; },
    dispose() { geo.dispose(); mat.dispose(); clip.geometry.dispose(); clip.material.dispose(); mesh.removeFromParent(); },
  };
  return L;
}
