// The shop's little live pictures: the "try it on" mirror, "see it in your room" and round dog portraits.
//   const pic = composeTryOn({ dog, itemId, now, aspect })          the dog in the boutique, wearing the item
//   const pic = composeRoom({ dog, itemId, now, aspect, home })     your own room with this wallpaper, floor, rug or bed
//   const pic = composePortrait({ dog, now, aspect })               head and neck in its real outfit, for small circles
// A picture is { scene, cam, d3, update(dt), dispose() }. The host sets cam.aspect, calls update and renders it into its
// own little viewport (like foster3d/studio3d.js). Nothing here changes the save.
//   now    milliseconds, or a function returning them (default Date.now)
//   home   the game state, or { decor: { wallpaper, floor, rug, bed }, toys: [ids] }
//   dog    may be null: the mirror and the portrait are then empty, the room has nobody in it
import { THREE } from '../gfx/gfx.js';
import { ITEMS, wearSlot } from '../data/items.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { makeContacts } from '../contest3d/venue3d.js';
import { kit, roundedBox, blob, cyl, lathe, vcMat, canvasTex, disposeTree } from '../room3d/kit.js';
import { buildRoom } from '../room3d/room.js';
import { ROOM, HZ } from '../room3d/layout.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clock = now => (typeof now === 'function' ? now : () => now ?? Date.now());

// ---------------------------------------------------------------- framing
// Points on the skin of a mesh in world space (posed), every `step`-th vertex.
function skinPoints(mesh, step, out) {
  const p = mesh.geometry.attributes.position;
  for (let i = 0; i < p.count; i += step) out.push(mesh.getVertexPosition(i, V()).applyMatrix4(mesh.matrixWorld));
  return out;
}
function dogPoints(d3) {
  d3.root.updateMatrixWorld(true);
  const body = [], worn = [];
  d3.root.traverse(o => {
    if (!o.isMesh || !o.visible || !o.geometry.attributes.position || d3.hitMeshes.includes(o) && !d3.meshes.includes(o)) return;
    const n = o.geometry.attributes.position.count;
    skinPoints(o, Math.max(1, Math.round(n / 1600)), o.userData.region === 'collar' ? worn : body);
  });
  return { body, worn };
}
// Puts the camera at the nearest place, looking down by `pitch`, from which every point falls inside the box
// { l, r, t, b } (shares of the half picture from its middle, 1 = the edge).
function fit(cam, pts, pitch, { l = 0.9, r = 0.9, t = 0.9, b = 0.9 } = {}, yaw = 0) {
  const back = V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const right = V(Math.cos(yaw), 0, -Math.sin(yaw)), up = V().crossVectors(back, right);
  const T = Math.tan(cam.fov * Math.PI / 360), S = T * cam.aspect;
  let A = -1e9, B = -1e9, C = -1e9, D = -1e9;
  for (const p of pts) {
    const x = p.dot(right), y = p.dot(up), d = p.dot(back);
    A = Math.max(A, y + T * t * d); B = Math.max(B, -y + T * b * d); C = Math.max(C, x + S * r * d); D = Math.max(D, -x + S * l * d);
  }
  const dv = (A + B) / (T * (t + b)), dh = (C + D) / (S * (l + r)), dist = Math.max(dv, dh);
  // the slack of the looser direction is shared between its two sides
  const cy = ((A - T * t * dist) + (T * b * dist - B)) / 2, cx = ((C - S * r * dist) + (S * l * dist - D)) / 2;
  cam.position.set(0, 0, 0).addScaledVector(right, cx).addScaledVector(up, cy).addScaledVector(back, dist);
  cam.lookAt(V().copy(cam.position).sub(back)); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  return { right, up, back, dist };
}
// Where the dog looks to face you: below the lens, so the mouth smiles (a chin tipped up at the lens reads as a frown).
const eyeLine = (cam, head, drop) => V(cam.position.x, cam.position.y - cam.position.distanceTo(head) * drop, cam.position.z);

// ---------------------------------------------------------------- sparkles (one draw call)
function starTex() {
  return canvasTex(64, 64, (c, w) => {
    const m = w / 2, g = c.createRadialGradient(m, m, 0, m, m, m); g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.45, 'rgba(255,240,190,0.12)'); g.addColorStop(1, 'rgba(255,240,190,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, w); c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(m, 2);
    for (let i = 1; i <= 4; i++) { const a = -Math.PI / 2 + i * TAU / 4, h = a - TAU / 8; c.quadraticCurveTo(m + Math.cos(h) * 3, m + Math.sin(h) * 3, m + Math.cos(a) * (m - 2), m + Math.sin(a) * (m - 2)); }
    c.fill();
  });
}
function makeSparkles(spots, cam, size, color = '#fff6cf') {
  const tex = starTex(), mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, depthWrite: false, toneMapped: false }), spots.length);
  mesh.frustumCulled = false; mesh.renderOrder = 5;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), z = V(0, 0, 1), s = V(); let t = 0;
  return {
    mesh,
    update(dt) {
      t += dt;
      spots.forEach((p, i) => { const k = Math.max(0, Math.sin(t * (1.1 + (i % 3) * 0.25) + i * 2.1)) ** 1.6 * size * (0.65 + (i % 3) * 0.3); q.setFromAxisAngle(z, Math.sin(t * 0.5 + i) * 0.3).premultiply(cam.quaternion); mesh.setMatrixAt(i, m4.compose(p, q, s.setScalar(k || 1e-5))); });
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); tex.dispose(); mesh.dispose(); },
  };
}

// Polished metal (the crown) needs something to reflect or it renders almost black: a soft little studio, only for it.
// Returns the texture to dispose, or null if nothing is metal.
function gildMetal(d3) {
  const ms = []; d3.root.traverse(o => { if (o.isMesh && o.userData.region === 'collar' && o.material.metalness > 0.5) ms.push(o.material); });
  if (!ms.length) return null;
  const t = canvasTex(64, 32, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#fff0d8'); g.addColorStop(0.6, '#e9b9a4'); g.addColorStop(1, '#c98f86'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#ffffff'; c.fillRect(20, 6, 9, 11); });
  t.mapping = THREE.EquirectangularReflectionMapping;
  for (const m of ms) { m.envMap = t; m.envMapIntensity = 1.1; m.needsUpdate = true; }
  return t;
}

// ---------------------------------------------------------------- try it on
const PINK = { wall: '#f8cfdb', alt: '#fbe1e8', drape: '#d9688f', deep: '#b34a74', gold: '#e8b54a', pale: '#ffe39a', floor: '#e9b3c3' };
function stripesTex() {
  return canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = PINK.wall; c.fillRect(0, 0, w, h); c.fillStyle = PINK.alt; for (let x = 0; x < w; x += 64) c.fillRect(x, 0, 32, h);
    c.fillStyle = 'rgba(217,104,143,0.28)'; for (const [x, y] of [[48, 32], [112, 96]]) { c.beginPath(); c.arc(x, y, 4, 0, TAU); c.fill(); }
  }, { repeat: true });
}
function glassTex() {
  return canvasTex(256, 256, (c, w, h) => {
    const g = c.createRadialGradient(w * 0.38, h * 0.3, 8, w / 2, h / 2, w * 0.62); g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#f3e8fa'); g.addColorStop(1, '#d9c3ea');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,0.55)'; c.save(); c.translate(w * 0.2, h * 0.3); c.rotate(0.42); c.beginPath(); c.ellipse(0, 0, 9, 46, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(20, 8, 4, 28, 0, 0, TAU); c.fill(); c.restore();
  });
}
export function composeTryOn({ dog, itemId, now, aspect = 1 }) {
  const at = clock(now), it = ITEMS[itemId] || {}, knit = it.style === 'sweater', head = it.slot === 'head';
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, aspect, 0.05, 40); scene.background = new THREE.Color(PINK.wall);
  const root = new THREE.Group(); scene.add(root);
  scene.add(new THREE.HemisphereLight('#fff6f0', '#e8b0bf', 1.75));
  const key = new THREE.DirectionalLight('#fff0dc', 2.0); key.position.set(1.6, 2.6, 3.2); scene.add(key);
  const rim = new THREE.DirectionalLight('#ffd9ea', 1.5); rim.position.set(-2.2, 2.2, -2.4); scene.add(rim);
  const slot = wearSlot(itemId), worn = { [slot]: itemId };
  const d3 = dog ? createDog3D(dog, { now: at(), lod: 0, idle: false, shadows: false, ...worn }) : null;
  // a hair bow lies on top of the head, so it is seen from higher up; a collar sits under the chin, so from lower down
  const bow = head && it.style === 'bow', pitch = bow ? 0.42 : head ? 0.14 : knit ? 0.1 : 0.05, drop = bow ? 0.47 : head ? 0.3 : knit ? 0.26 : 0.17, L = d3 ? d3.length : 0.5, Ht = d3 ? d3.height : 0.35, pools = makeContacts(2);
  let eye = null, F, shine = null;
  if (d3) {
    // the pouf it sits on
    const seat = kit(), R = Math.max(L * 0.62, Ht * 0.8), hh = Ht * 0.3;
    seat.add(lathe([[0, -hh], [R * 1.0, -hh], [R * 1.05, -hh * 0.75], [R * 1.05, -hh * 0.3], [R * 0.99, -hh * 0.06], [R * 0.9, 0], [0, 0]], 40), PINK.drape);
    for (const y of [-0.3, -0.92]) seat.add(new THREE.TorusGeometry(R * 1.05, hh * 0.06, 6, 44).rotateX(Math.PI / 2), PINK.gold, { p: [0, hh * y, 0] });
    root.add(seat.mesh(vcMat({ roughness: 0.75 }), { cast: false, receive: false }));
    pools.set(0, 0, 0, L * 1.1, L * 1.1); root.add(pools.mesh);
    root.add(d3.root); d3.root.rotation.y = knit ? 0.42 : head ? 0.16 : 0.34;
    d3.setAction('sit'); d3.setExpression('happy'); d3.setWag(0.8);
    const settle = n => { for (let i = 0; i < n; i++) d3.update(1 / 20, at()); };
    // settle, frame, look at that camera, frame again
    d3.lookAt(V(0, Ht * 1.2, 4)); settle(24);
    for (let pass = 0; pass < 2; pass++) {
      const P = dogPoints(d3), col = d3.anchor('collar', V());
      let pts;
      if (knit) pts = P.body.concat(P.worn);
      else {
        const low = col.y - Ht * (head ? 0.04 : 0.16);
        pts = P.body.filter(p => p.y > low && p.z > col.z - Ht * 0.5).concat(P.worn.filter(p => p.y > col.y - Ht * 0.5));
      }
      F = fit(cam, pts, pitch, knit ? { l: 0.62, r: 0.62, t: 0.84, b: 0.86 } : { l: 0.6, r: 0.6, t: 0.8, b: 0.74 });
      eye = eyeLine(cam, d3.anchor('head', V()), drop); d3.lookAt(eye); settle(pass ? 4 : 24);
    }
    shine = gildMetal(d3);
  } else { F = fit(cam, [V(-0.3, 0, 0), V(0.3, 0.6, 0)], pitch); }
  // the mirror stands behind it, square to the lens and as large as the picture allows at any dog size
  const gap = Math.max(L * 0.9, 0.22), mz = F.dist + gap, T = Math.tan(cam.fov * Math.PI / 360);
  const corner = new THREE.Group(); corner.quaternion.copy(cam.quaternion); corner.position.copy(cam.position).addScaledVector(F.back, -mz); root.add(corner);
  const hv = T * mz, hw = hv * aspect, ry = hv * 0.86, rx = Math.min(ry * 0.98, hw * 0.74), g = hv * 0.055;
  const glT = glassTex(), stT = stripesTex(); stT.repeat.set(Math.max(3, Math.round(4.5 * aspect)), 4.5);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(hw * 3, hv * 3), new THREE.MeshStandardMaterial({ map: stT, roughness: 1 })); wall.position.z = -g * 2.2; corner.add(wall);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(1, 56), new THREE.MeshBasicMaterial({ map: glT, toneMapped: false })); glass.scale.set(rx, ry, 1); corner.add(glass);
  const k = kit();
  const oval = (off, w, c, z) => { const curve = new THREE.EllipseCurve(0, 0, rx + off, ry + off), pts = curve.getPoints(72).slice(0, 72).map(p => V(p.x, p.y, 0)); k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 88, w, 8, true), c, { p: [0, 0, z] }); };
  oval(g * 0.45, g * 0.62, PINK.gold, 0); oval(-g * 0.12, g * 0.2, PINK.pale, g * 0.34); oval(g * 1.02, g * 0.2, PINK.pale, g * 0.12);
  // a bow of gold on top, and curtains at both sides
  for (const sx of [-1, 1]) k.add(blob(g * 1.5, g * 0.8, g * 0.6, 14, 10), PINK.deep, { p: [sx * g * 1.35, ry + g * 0.7, g * 0.7], r: [0, 0, sx * 0.3] });
  k.add(blob(g * 0.62, g * 0.62, g * 0.6, 12, 10), PINK.pale, { p: [0, ry + g * 0.6, g * 1.0] });
  corner.add(k.mesh(vcMat({ roughness: 0.38, metalness: 0.12, emissive: '#6a4300', emissiveIntensity: 0.25 }), { cast: false, receive: false }));
  // little lamps set in the frame
  const n = 16, lk = kit(); for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU; lk.add(blob(g * 0.24, g * 0.24, g * 0.2, 10, 8), '#fff8dc', { p: [Math.cos(a) * (rx + g * 0.45), Math.sin(a) * (ry + g * 0.45), g * 0.62] }); }
  corner.add(lk.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), { cast: false, receive: false }));
  const inner = rx + g * 1.6, room = Math.max(g * 2.5, hw * 1.12 - inner * 0.93);
  { // drapes with soft folds, drawn from the frame outwards
    const dk = kit();
    for (const sx of [-1, 1]) {
      const pg = new THREE.PlaneGeometry(room * 1.25, hv * 2.5, 40, 14), p = pg.attributes.position;
      for (let i = 0; i < p.count; i++) { const u = p.getX(i) / (room * 1.25) + 0.5, v = p.getY(i) / (hv * 2.5) + 0.5, tie = Math.exp(-(((v - 0.36) / 0.13) ** 2)), q = (sx > 0 ? 1 - u : u); p.setX(i, sx * (hw * 1.16 - room * 1.0 * (1 - q) * (1 - 0.5 * tie)) * 1); p.setZ(i, Math.sin(q * 30) * g * 0.55 + g * 0.8); }
      pg.computeVertexNormals(); dk.add(pg, PINK.drape);
      dk.add(roundedBox(room * 0.62, g * 0.7, g * 1.2, g * 0.3), PINK.gold, { p: [sx * (hw * 1.16 - room * 0.25), hv * -0.35, g * 1.2] });
    }
    corner.add(dk.mesh(vcMat({ roughness: 0.9, side: THREE.DoubleSide }), { cast: false, receive: false }));
  }
  const spots = [[-0.66, 0.5, 0.5], [0.62, 0.62, 0.3], [0.74, -0.12, 0.6], [-0.78, -0.2, 0.35], [0.36, 0.86, 0.5], [-0.42, 0.84, 0.2], [0.55, -0.6, 0.8]].map(([x, y, z]) => corner.localToWorld(V(x * rx, y * ry, g + gap * z)));
  root.updateMatrixWorld(true);
  const spark = makeSparkles(spots, cam, hv * 0.17); scene.add(spark.mesh);
  let t = 0;
  const pic = {
    scene, cam, d3,
    update(dt) {
      t += dt; spark.update(dt); if (!d3) return;
      // now and then a cute head tilt, held for a moment, to one side and then the other
      const c = t % 9, tl = c > 2.2 && c < 4.4 ? 1 : c > 6.4 && c < 8 ? -0.8 : 0; pic.tilt = (pic.tilt || 0) + (tl - (pic.tilt || 0)) * Math.min(1, dt * 5);
      d3.setPosture({ tilt: pic.tilt * 0.2 }); d3.lookAt(eye); d3.update(dt, at());
    },
    dispose() { if (d3) { d3.root.removeFromParent(); d3.dispose(); } if (shine) shine.dispose(); spark.dispose(); pools.dispose(); disposeTree(root); key.dispose(); rim.dispose(); scene.clear(); },
  };
  pic.update(1 / 30); return pic;
}

// ---------------------------------------------------------------- round portrait
export function composePortrait({ dog, now, aspect = 1 }) {
  const at = clock(now), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(22, aspect, 0.05, 30);
  const bg = canvasTex(64, 64, (c, w) => { const g = c.createRadialGradient(w * 0.4, w * 0.34, 2, w / 2, w / 2, w * 0.7); g.addColorStop(0, '#fffaf0'); g.addColorStop(1, '#f0d5b4'); c.fillStyle = g; c.fillRect(0, 0, w, w); });
  scene.background = bg; let shine = null;
  scene.add(new THREE.HemisphereLight('#fff8ee', '#d8a986', 1.9));
  const key = new THREE.DirectionalLight('#fff0dc', 2.0); key.position.set(1.4, 2.6, 3); scene.add(key);
  const d3 = dog ? createDog3D(dog, { now: at(), lod: 1, idle: false, gear: true, shadows: false }) : null; let eye = null;
  if (d3) {
    scene.add(d3.root); d3.root.rotation.y = 0.2; d3.setAction('sit'); d3.setExpression('happy'); d3.setWag(0.3); d3.lookAt(V(0, d3.height * 1.2, 3));
    const settle = n => { for (let i = 0; i < n; i++) d3.update(1 / 20, at()); }; settle(24);
    for (let pass = 0; pass < 2; pass++) {
      const P = dogPoints(d3), col = d3.anchor('collar', V()), H = d3.height;
      const pts = P.body.filter(p => p.y > col.y + H * 0.02 && p.z > col.z - H * 0.4).concat(P.worn.filter(p => p.y > col.y - H * 0.12));
      fit(cam, pts, 0.12, { l: 0.86, r: 0.86, t: 0.88, b: 0.78 });
      // it is shown in a circle: step back until the ears and hat are inside it
      let far = 0; const q = V(); for (const p of pts) { q.copy(p).project(cam); if (q.y > 0) far = Math.max(far, Math.hypot(q.x * Math.max(1, aspect), q.y * Math.max(1, 1 / aspect))); }
      if (far > 0.95) { const back = V(0, 0, 1).applyQuaternion(cam.quaternion); cam.position.addScaledVector(back, cam.position.distanceTo(d3.anchor('head', V())) * (far / 0.95 - 1)); cam.updateMatrixWorld(true); }
      eye = eyeLine(cam, d3.anchor('head', V()), 0.28); d3.lookAt(eye); settle(pass ? 4 : 24);
    }
    shine = gildMetal(d3);
  }
  return {
    scene, cam, d3,
    update(dt) { if (d3) { d3.lookAt(eye); d3.update(dt, at()); } },
    dispose() { if (d3) { d3.root.removeFromParent(); d3.dispose(); } if (shine) shine.dispose(); bg.dispose(); key.dispose(); scene.clear(); },
  };
}

// ---------------------------------------------------------------- see it in your room
export function composeRoom({ dog, itemId, now, aspect = 1, home = null }) {
  const at = clock(now), it = ITEMS[itemId] || {}, slot = it.slot, h = home || {};
  const decor = { wallpaper: 'cream', floor: 'wood', rug: null, bed: 'basic', ...(h.decor || (h.wallpaper ? h : null)) };
  if (slot) decor[slot] = it.decor === 'none' ? null : it.decor;
  const toys = h.toys || Object.keys(h.inventory || {}).filter(id => ITEMS[id] && ITEMS[id].kind === 'toy' && h.inventory[id] > 0);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, aspect, 0.05, 40); scene.background = new THREE.Color('#f8dfc6');
  const room = buildRoom(decor, { toys }); scene.add(room.group);
  const bowl = h.home || {}; room.setBowls(clamp(((bowl.food || {}).amount ?? 40) / 60, 0, 1), clamp((bowl.water ?? 80) / 100, 0, 1));
  room.lights.sun.castShadow = false;
  const pools = makeContacts(2); scene.add(pools.mesh);
  const d3 = dog ? createDog3D(dog, { now: at(), lod: slot === 'bed' || slot === 'rug' ? 0 : 1, idle: false, shadows: false }) : null;
  const settle = n => { for (let i = 0; i < n; i++) d3.update(1 / 20, at()); };
  let eye = null, spots;
  if (d3) { scene.add(d3.root); room.setBedScale(clamp(Math.max(0.3, d3.height) / 0.42, 1, 1.35)); }
  if (slot === 'bed') {
    // the tent is looked into through its door
    const B = ROOM.bed, tent = decor.bed === 'tent', yaw = tent ? 0.95 : 0.42;
    if (d3) { const plump = decor.bed === 'cushion' || decor.bed === 'royal' ? 0.036 : 0.02, rim = decor.bed === 'basic' || decor.bed === 'donut' ? clamp((d3.length / (room.bedScale || 1) - 0.4) * 0.3, 0, 0.08) : 0; d3.root.position.set(B.x, room.bedSeat + plump + rim, B.z); d3.root.rotation.y = yaw - (tent ? 0.15 : 0.85); d3.setAction('sleep'); d3.setExpression('sleepy'); d3.setWag(0);
      // chin up on its paws: with the head tucked right down, the fluffier breeds end up with the rump in the air
      d3.setPosture({ up: 0.6 }); settle(40);
      // the middle of the sleeping body, not its hips, goes in the middle of the bed
      const m = new THREE.Box3().setFromPoints(dogPoints(d3).body).getCenter(V()); d3.root.position.x += B.x - m.x; d3.root.position.z += B.z - m.z; settle(2); }
    room.group.updateMatrixWorld(true);
    const pts = []; room.bed.traverse(o => { if (o.isMesh) skinPoints(o, 5, pts); }); if (d3) pts.push(...dogPoints(d3).body);
    fit(cam, pts, tent ? 0.3 : 0.7, { l: 0.84, r: 0.84, t: 0.84, b: 0.72 }, yaw);
    spots = [[-0.5, 0.45, 0.2], [0.45, 0.55, -0.1], [0.6, 0.3, -0.15], [-0.35, 0.6, -0.2], [0.05, 0.75, 0]].map(([x, y, z]) => V(B.x + x, y, B.z + z));
  } else if (slot === 'rug') {
    const R = ROOM.rug;
    if (d3) { const z = R.z + (decor.rug === 'paw' ? 0.3 : -0.1); d3.root.position.set(R.x, 0.01, z); d3.root.rotation.y = 0.75; d3.setAction('lie'); d3.setExpression('happy'); d3.setWag(0.5); settle(30); pools.set(0, R.x + d3.length * 0.1, z + d3.length * 0.1, d3.length * 0.95, d3.length * 0.75); }
    room.group.updateMatrixWorld(true);
    const pts = [], g = room.rug && room.rug.geometry.parameters, w = g ? g.width / 2 : 1, d = g ? (g.depth || g.height) / 2 : 0.8, sq = decor.rug === 'stripe' || decor.rug === 'bone', k = decor.rug === 'paw' ? 0.86 : 0.95;
    for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, c = Math.cos(a), s = Math.sin(a), u = sq ? 1 / Math.max(Math.abs(c), Math.abs(s)) : 1; pts.push(V(R.x + c * u * w * k, 0, R.z + s * u * d * k)); }
    if (d3) pts.push(...dogPoints(d3).body);
    fit(cam, pts, 0.72, { l: 0.92, r: 0.92, t: 0.88, b: 0.84 });
    spots = [[-0.8, 0.12, 0.4], [0.85, 0.15, 0.2], [0.6, 0.12, 0.7], [-0.6, 0.2, -0.5], [0.7, 0.25, -0.5]].map(([x, y, z]) => V(R.x + x, y, R.z + z));
  } else {
    const wallish = slot !== 'floor';
    if (d3) { const x = wallish ? 0.5 : 0.4, z = wallish ? 0 : 0.35; d3.root.position.set(x, 0.01, z); d3.root.rotation.y = 0.35; d3.setAction('sit'); d3.setExpression('happy'); d3.setWag(0.7); settle(24); pools.set(0, x, z, d3.length * 0.75, d3.length * 0.65); }
    if (wallish) { cam.position.set(1.05, 1.5, 3.95); cam.lookAt(-0.3, 0.92, -HZ); } else { cam.position.set(0.7, 2.7, 3.6); cam.lookAt(-0.05, 0.12, -0.45); }
    cam.updateMatrixWorld(true);
    spots = (wallish ? [[-1.5, 1.9, -1.9], [0.95, 1.9, -1.9], [1.3, 1.2, -1.9], [-1.4, 1.1, -1.9], [0.2, 2.35, -1.9]] : [[-0.9, 0.06, 0.4], [0.9, 0.06, 0.5], [-0.3, 0.06, 0.9], [1.0, 0.06, -0.8], [-0.6, 0.06, -0.7]]).map(p => V(...p));
  }
  if (d3 && slot !== 'bed') { eye = eyeLine(cam, d3.anchor('head', V()), 0.3); d3.lookAt(eye); settle(16); }
  const spark = makeSparkles(spots, cam, cam.position.distanceTo(spots[0]) * 0.05); scene.add(spark.mesh);
  for (let i = 0; i < 3; i++) room.update(1, at(), cam, { closeup: true });
  const L = room.lights;
  const pic = {
    scene, cam, d3, room,
    update(dt) {
      room.update(dt, at(), cam, { closeup: true });
      // a shop window is never dark: late in the evening the new piece still shows its colours
      L.hemi.intensity = Math.max(1.25, L.hemi.intensity); L.sun.intensity = Math.max(1.0, L.sun.intensity);
      spark.update(dt); if (d3) { if (eye) d3.lookAt(eye); d3.update(dt, at()); }
    },
    dispose() { if (d3) { d3.root.removeFromParent(); d3.dispose(); } spark.dispose(); pools.dispose(); room.dispose(); L.sun.dispose(); L.lamp.dispose(); L.hemi.dispose(); scene.clear(); },
  };
  pic.update(1 / 30); return pic;
}
