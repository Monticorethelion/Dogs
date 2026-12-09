// A physical leash between your hand and the dog's collar: a real hanging curve (catenary) of fixed length that
// sags from hand height when slack, swings when your hand or the dog moves, pulls straight and blushes red as it
// goes taut, and lies along the pavement only where it really reaches the ground. One draw call (a tube whose
// vertices are rewritten each frame) plus the little clip.
//   const L = makeLeash({ length: 1.6 }); scene.add(L.mesh);
//   L.update(dt, handVec3, collarVec3, groundY(x,z), realSpan?) -> tension 0..1 (realSpan: tension from the true hand when the drawn end differs) ;  L.snapTo(hand, collar) ; L.dispose()
import { THREE } from '../gfx/gfx.js';

// catenary parameter a for horizontal span h and "effective length" s = sqrt(L^2 - v^2): s = 2a sinh(h / 2a)
function solveA(h, s) {
  if (s <= h * 1.0001) return 1e6;
  let lo = 1e-4, hi = 1e4;
  for (let i = 0; i < 60; i++) { const m = Math.sqrt(lo * hi), f = 2 * m * Math.sinh(h / (2 * m)); if (f > s) lo = m; else hi = m; }
  return Math.sqrt(lo * hi);
}

export function makeLeash({ length = 1.7, n = 22, radius = 0.016, color = '#ef8a6a', sides = 6 } = {}) {
  const pts = Array.from({ length: n }, () => new THREE.Vector3());
  const pos = new Float32Array(n * sides * 3), nor = new Float32Array(n * sides * 3), idx = [];
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) {
    const a = i * sides + j, b = i * sides + (j + 1) % sides, c = a + sides, d = b + sides;
    idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setIndex(idx);
  const base = new THREE.Color(color), red = new THREE.Color('#e0412a');
  const mat = new THREE.MeshStandardMaterial({ color: base.clone(), roughness: 0.55, emissive: base.clone().multiplyScalar(0.3), side: THREE.FrontSide });
  const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.frustumCulled = false; mesh.userData.noCam = true;
  const clip = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 5, 10), new THREE.MeshStandardMaterial({ color: '#c9c4bd', metalness: 0.6, roughness: 0.3 }));
  mesh.add(clip);
  const t = new THREE.Vector3(), nA = new THREE.Vector3(), nB = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  // swing: a damped pendulum offset of the curve's belly (sideways + along), driven by how the ends move
  const sw = { x: 0, z: 0, vx: 0, vz: 0 }, pa = new THREE.Vector3(), pb = new THREE.Vector3();
  let tension = 0, time = 0, first = true, sag = 0;
  function shape(a, b, gy) {
    const dx = b.x - a.x, dz = b.z - a.z, h = Math.hypot(dx, dz), v = b.y - a.y;
    const span = Math.hypot(h, v);
    // you gather up spare lead in your hand: it hangs in a soft curve from hand to collar, never in a heap on the ground
    const L = Math.min(L_.length, span * 1.14 + 0.08);
    const ux = h > 1e-5 ? dx / h : 1, uz = h > 1e-5 ? dz / h : 0;
    if (span >= L * 0.999 || h < 1e-4) {
      // taut (straight), or hanging straight down (rare): a simple drape
      for (let i = 0; i < n; i++) { const k = i / (n - 1); pts[i].lerpVectors(a, b, k); if (span < L) pts[i].y -= Math.sin(k * Math.PI) * (L - span) * 0.5; }
      sag = 0;
    } else {
      const s = Math.sqrt(L * L - v * v), A = solveA(h, s);
      // vertex offset so the curve passes through both ends: y(x) = A cosh((x - x0)/A) + c
      const x0 = h / 2 - A * Math.asinh(v / (2 * A * Math.sinh(h / (2 * A))));
      const c = -A * Math.cosh(-x0 / A);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const k = i / (n - 1), x = h * k, y = A * Math.cosh((x - x0) / A) + c;
        pts[i].set(a.x + ux * x, a.y + y, a.z + uz * x);
        const lin = v * k; if (lin - y > low) low = lin - y;
      }
      sag = low;
    }
    // swing the belly (more swing the more it sags)
    const amp = Math.min(1, sag / 0.25);
    for (let i = 1; i < n - 1; i++) { const k = i / (n - 1), b4 = 4 * k * (1 - k) * amp; pts[i].x += sw.x * b4; pts[i].z += sw.z * b4; }
    // the ground: the rope lies on the pavement where it reaches it
    if (gy) for (let i = 1; i < n - 1; i++) { const g = gy(pts[i].x, pts[i].z) + 0.018; if (pts[i].y < g) pts[i].y = g; }
  }
  const L_ = {
    mesh, get tension() { return tension; }, length,
    snapTo(a, b) { pa.copy(a); pb.copy(b); sw.x = sw.z = sw.vx = sw.vz = 0; first = false; shape(a, b, null); },
    update(dt, a, b, gy, realSpan) {
      time += dt;
      const h = Math.max(1e-4, Math.min(dt, 1 / 20));
      if (first) { pa.copy(a); pb.copy(b); first = false; }
      // end velocities kick the pendulum the other way (inertia), gravity pulls it back
      const mx = ((a.x - pa.x) + (b.x - pb.x)) * 0.5 / h, mz = ((a.z - pa.z) + (b.z - pb.z)) * 0.5 / h;
      pa.copy(a); pb.copy(b);
      const kk = 26, damp = 4.2;
      sw.vx += (-kk * sw.x - damp * sw.vx - mx * 3.2) * h; sw.vz += (-kk * sw.z - damp * sw.vz - mz * 3.2) * h;
      sw.x += sw.vx * h; sw.z += sw.vz * h;
      const lim = 0.22; sw.x = Math.max(-lim, Math.min(lim, sw.x)); sw.z = Math.max(-lim, Math.min(lim, sw.z));
      shape(a, b, gy);
      const span = realSpan != null ? realSpan : a.distanceTo(b);
      tension = Math.max(0, Math.min(1, (span - L_.length * 0.86) / (L_.length * 0.14)));
      const buzz = tension > 0.6 ? (tension - 0.6) * 0.012 : 0;
      // rebuild tube
      for (let i = 0; i < n; i++) {
        const p = pts[i];
        t.copy(pts[Math.min(n - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]); if (t.lengthSq() < 1e-10) t.set(0, 0, 1); t.normalize();
        // parallel-transported frame: no twisting or flipped faces where the rope hangs straight down
        if (i === 0) { nA.crossVectors(t, up); if (nA.lengthSq() < 1e-4) nA.set(1, 0, 0).addScaledVector(t, -t.x); }
        else nA.addScaledVector(t, -nA.dot(t));
        if (nA.lengthSq() < 1e-8) nA.set(t.y, -t.x, 0).lengthSq() < 1e-8 && nA.set(0, t.z, -t.y);
        nA.normalize(); nB.crossVectors(t, nA).normalize();
        const wob = buzz * Math.sin(time * 70) * Math.sin(Math.PI * i / (n - 1));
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
  return L_;
}
