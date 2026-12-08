// 3D backyard for Trick School: a sunny lawn with a picket fence, bunting, a hedge, round trees, flower beds,
// a painted backdrop of hills, a training mat, a cone and a treat jar. Built for phones: the static yard is one
// vertex-coloured mesh, the lawn, backdrop and mat are one textured mesh each (~6 draw calls + the dog).
//   const y = buildYard3D();  scene = y.scene; y.setScale(s) (whole yard scale, so tiny puppies get a cosy yard)
//   y.mat (training mat, place it under the dog), y.treat (3D treat that follows the lure), y.focus(vec3, r) (sun
//   shadow box around the dog), y.dispose()
import { THREE } from '../gfx/gfx.js';
import { kit, vcMat, roundedBox, blob, lathe, cyl, canvasTex, disposeTree } from '../room3d/kit.js';
import { boneMesh } from '../room3d/props.js';

const TAU = Math.PI * 2;
function seeded(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

// Lawn: soft green with mowing stripes, blade flecks, clover and a few daisies (tiles).
function lawnTex() {
  const t = canvasTex(256, 256, (c, w, h) => {
    const R = seeded(11);
    c.fillStyle = '#8fc471'; c.fillRect(0, 0, w, h); // (a touch deeper than before: a pale coat stands out against it)
    c.fillStyle = 'rgba(255,255,240,0.09)'; c.fillRect(0, 0, w / 2, h); // mowing stripe (repeats)
    for (let i = 0; i < 2600; i++) {
      const x = R() * w, y = R() * h, l = 2 + R() * 4;
      c.strokeStyle = R() < 0.5 ? 'rgba(80,140,60,0.35)' : 'rgba(200,235,160,0.35)';
      c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (R() - 0.5) * 2, y - l); c.stroke();
    }
    for (let i = 0; i < 18; i++) { c.fillStyle = 'rgba(120,175,90,0.35)'; const x = R() * w, y = R() * h; for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(x + Math.cos(k * 2.1) * 3, y + Math.sin(k * 2.1) * 3, 3, 0, TAU); c.fill(); } }
    for (let i = 0; i < 7; i++) {
      const x = R() * w, y = R() * h;
      c.fillStyle = '#fffaf0'; for (let k = 0; k < 6; k++) { c.beginPath(); c.arc(x + Math.cos(k / 6 * TAU) * 2.6, y + Math.sin(k / 6 * TAU) * 2.6, 1.8, 0, TAU); c.fill(); }
      c.fillStyle = '#ffd34d'; c.beginPath(); c.arc(x, y, 1.6, 0, TAU); c.fill();
    }
  }, { repeat: true });
  return t;
}
// Painted backdrop: sky, clouds, far hills, rows of round trees and a roof peeking over (wrapped on a curved wall).
function backdropTex() {
  return canvasTex(1024, 256, (c, w, h) => {
    const R = seeded(3);
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#9fd3ef'); g.addColorStop(0.62, '#d4ecf5'); g.addColorStop(1, '#f1f6e6');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,0.92)';
    for (const [x, y, s] of [[110, 60, 1.2], [420, 38, 0.9], [700, 70, 1.1], [930, 46, 0.8]]) for (const [ox, oy, r] of [[0, 0, 22], [24, -10, 26], [50, 0, 20], [24, 6, 22]]) { c.beginPath(); c.arc(x + ox * s, y + oy * s, r * s, 0, TAU); c.fill(); }
    c.fillStyle = '#bfe0b6'; c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w; x += 16) c.lineTo(x, h * 0.62 - Math.sin(x / 120) * 16 - Math.sin(x / 47 + 1) * 6);
    c.lineTo(w, h); c.fill();
    c.fillStyle = '#a5d29c'; c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w; x += 16) c.lineTo(x, h * 0.74 - Math.sin(x / 90 + 2) * 10);
    c.lineTo(w, h); c.fill();
    // a cottage roof with a chimney
    c.fillStyle = '#f3dcc0'; c.fillRect(560, h * 0.56, 70, 40); c.fillStyle = '#d9785a'; c.beginPath(); c.moveTo(550, h * 0.57); c.lineTo(595, h * 0.42); c.lineTo(640, h * 0.57); c.fill();
    c.fillStyle = '#8fd0f2'; c.fillRect(585, h * 0.6, 16, 12);
    for (let i = 0; i < 26; i++) {
      const x = R() * w, r = 14 + R() * 20, y = h * (0.74 + R() * 0.08);
      c.fillStyle = ['#86bb84', '#7cb27a', '#93c48d', '#76ab75'][i % 4];
      c.beginPath(); c.arc(x, y - r * 0.6, r, 0, TAU); c.arc(x - r * 0.6, y - r * 0.2, r * 0.75, 0, TAU); c.arc(x + r * 0.6, y - r * 0.2, r * 0.75, 0, TAU); c.fill();
    }
  });
}
// Training mat: round peach mat with a stitched border and a paw print (2D game's mat, now on the lawn).
function matTex() {
  return canvasTex(256, 256, (c, w) => {
    const r = w / 2;
    c.fillStyle = '#f6c9a6'; c.beginPath(); c.arc(r, r, r - 2, 0, TAU); c.fill();
    c.fillStyle = '#f9dcc2'; c.beginPath(); c.arc(r, r, r * 0.8, 0, TAU); c.fill();
    c.strokeStyle = '#e07a5f'; c.lineWidth = 6; c.setLineDash([14, 10]); c.beginPath(); c.arc(r, r, r * 0.9, 0, TAU); c.stroke(); c.setLineDash([]);
    c.fillStyle = 'rgba(224,122,95,0.35)';
    const px = r + r * 0.48, py = r + r * 0.28;
    c.beginPath(); c.ellipse(px, py, 15, 12, 0, 0, TAU); c.fill();
    for (const [dx, dy] of [[-16, -15], [-5, -22], [7, -22], [17, -14]]) { c.beginPath(); c.arc(px + dx, py + dy, 5.5, 0, TAU); c.fill(); }
  });
}

function picketGeo(w, h, d) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h * 0.84); s.quadraticCurveTo(w * 0.3, h * 0.95, 0, h); s.quadraticCurveTo(-w * 0.3, h * 0.95, -w / 2, h * 0.84); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 3 });
  g.translate(0, 0, -d / 2); g.deleteAttribute('uv');
  return g;
}
function triGeo(a, b, c) { // a double-sided bunting flag
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...b], 3));
  g.computeVertexNormals(); return g;
}

export function buildYard3D() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#cfe9f3');
  scene.fog = new THREE.Fog('#e6f1e4', 6, 22);
  const world = new THREE.Group(); scene.add(world);
  const R = seeded(29);

  // ---- static yard: one merged vertex-colour mesh
  const k = kit();
  const FZ = -3.3, FH = 0.78; // fence line (z) and picket height
  const cream = '#fbf3e3';
  for (let x = -5.2; x <= 5.2; x += 0.17) k.add(picketGeo(0.11, FH * (0.97 + R() * 0.05), 0.025), cream, { p: [x, 0, FZ], vary: 0.03 });
  for (const y of [0.2, 0.58]) k.add(roundedBox(10.6, 0.06, 0.035, 0.012, 6, 4), '#efe2cc', { p: [0, y, FZ - 0.03] });
  for (let x = -4.8; x <= 4.8; x += 1.6) k.add(roundedBox(0.12, FH + 0.1, 0.12, 0.03, 6, 4), '#f6ead6', { p: [x, (FH + 0.1) / 2, FZ - 0.02] });
  // bunting between the posts
  const flagC = ['#f4a3a8', '#ffd97a', '#a9d6f0', '#b8e0b0', '#d7b8f0', '#ffbf8a'];
  let fi = 0;
  for (let x0 = -4.8; x0 < 4.8; x0 += 1.6) {
    const x1 = x0 + 1.6, y0 = FH + 0.12;
    const sag = (u) => y0 - Math.sin(u * Math.PI) * 0.14;
    for (let i = 0; i < 10; i++) { const u0 = i / 10, u1 = (i + 1) / 10; k.add(cyl(0.004, 0.004, 0.17, 3).rotateZ(Math.PI / 2 + Math.atan2(sag(u1) - sag(u0), 0.16)), '#8a6a55', { p: [x0 + (u0 + u1) / 2 * 1.6, (sag(u0) + sag(u1)) / 2, FZ + 0.02] }); }
    for (let i = 1; i < 8; i++) {
      const u = i / 8, x = x0 + u * 1.6, y = sag(u);
      k.add(triGeo([x - 0.055, y, FZ + 0.03], [x + 0.055, y, FZ + 0.03], [x, y - 0.13, FZ + 0.035]), flagC[fi++ % flagC.length]);
    }
  }
  // hedge behind the fence, flower bed in front of it
  for (let x = -5.4; x <= 5.4; x += 0.42) k.add(blob(0.36, 0.42 + R() * 0.12, 0.3, 10, 7), R() < 0.5 ? '#6fa96a' : '#7ab474', { p: [x, 0.42, FZ - 0.4 - R() * 0.1], vary: 0.06 });
  for (let x = -5; x <= 5; x += 0.22) {
    if (Math.abs(x) < 0.3) continue;
    k.add(blob(0.12, 0.08, 0.09, 7, 5), '#7fb873', { p: [x + R() * 0.08, 0.05, FZ + 0.22 + R() * 0.1] });
    k.add(blob(0.035, 0.03, 0.035, 6, 4), ['#ffd34d', '#f49ab0', '#fffaf0', '#c9a5ef', '#ff9a6b'][Math.floor(R() * 5)], { p: [x + R() * 0.1 - 0.05, 0.12 + R() * 0.04, FZ + 0.2 + R() * 0.12] });
  }
  // round trees over the fence
  for (const [x, z, s] of [[-3.3, -4.4, 1.15], [-1.4, -5.4, 0.9], [2.3, -4.7, 1.25], [4.4, -4.0, 0.95], [0.6, -6.2, 0.8]]) {
    k.add(cyl(0.07 * s, 0.1 * s, 1.3 * s, 7), '#8a6249', { p: [x, 0.65 * s, z] });
    for (const [ox, oy, r] of [[0, 1.55, 0.6], [-0.4, 1.25, 0.45], [0.42, 1.28, 0.48], [0.05, 1.05, 0.4]]) k.add(blob(r * s, r * s * 0.92, r * s, 18, 12), R() < 0.5 ? '#86bb84' : '#7cb27a', { p: [x + ox * s, oy * s, z], vary: 0.05 });
  }
  // a little garden shed corner on the left and a bench on the right, far back by the fence
  k.add(roundedBox(1.1, 1.0, 0.8, 0.04), '#a9d6f0', { p: [-3.9, 0.5, FZ + 0.6] });
  k.add(roundedBox(1.25, 0.08, 0.95, 0.03), '#d9785a', { p: [-3.9, 1.04, FZ + 0.6], r: [0, 0, 0.05] });
  k.add(roundedBox(0.36, 0.62, 0.04, 0.02), '#fff6ea', { p: [-3.75, 0.36, FZ + 1.01] });
  k.add(roundedBox(1.0, 0.06, 0.32, 0.02), '#c98b55', { p: [3.3, 0.36, FZ + 0.5] });
  k.add(roundedBox(1.0, 0.24, 0.05, 0.02), '#c98b55', { p: [3.3, 0.55, FZ + 0.36] });
  for (const sx of [-0.42, 0.42]) k.add(roundedBox(0.06, 0.33, 0.28, 0.015), '#9a6a46', { p: [3.3 + sx, 0.17, FZ + 0.5] });
  // stepping stones along the lawn
  for (const [x, z] of [[-2.2, -1.2], [-1.7, -1.7], [-1.15, -2.1], [2.1, -0.9], [2.6, -1.5]]) k.add(blob(0.16, 0.02, 0.12, 9, 4), '#e7dccb', { p: [x, 0.005, z], r: [0, R() * 3, 0] });
  const yardMesh = k.mesh(vcMat({ roughness: 0.9 }), { cast: false, receive: true });
  world.add(yardMesh);

  // ---- props near the mat (cast shadows; separate so they can sit close to the dog)
  const pk = kit();
  // agility cone
  pk.add(lathe([[0.0, 0.36], [0.03, 0.35], [0.12, 0.02], [0.16, 0.0]], 14), '#ff9459', { p: [0, 0, 0] });
  pk.add(cyl(0.085, 0.1, 0.06, 14, true), '#fff6ea', { p: [0, 0.16, 0] });
  pk.add(roundedBox(0.3, 0.025, 0.3, 0.01), '#ff9459', { p: [0, 0.012, 0] });
  const cone = pk.mesh(vcMat({ roughness: 0.6 }), { cast: true, receive: true });
  const jk = kit();
  // treat jar: glassy body, cream lid, biscuits inside
  jk.add(lathe([[0.0, 0], [0.11, 0], [0.13, 0.04], [0.13, 0.22], [0.1, 0.27], [0.0, 0.27]], 16), '#dff0f2', {});
  jk.add(cyl(0.105, 0.105, 0.045, 16), '#ef8a6a', { p: [0, 0.29, 0] });
  jk.add(blob(0.03, 0.02, 0.03, 6, 4), '#fff6ea', { p: [0, 0.33, 0] });
  for (let i = 0; i < 9; i++) jk.add(roundedBox(0.07, 0.025, 0.035, 0.01, 6, 4), '#d39a5c', { p: [(R() - 0.5) * 0.14, 0.03 + i * 0.022, (R() - 0.5) * 0.12], r: [R(), R() * 3, R()] });
  const jar = jk.mesh(vcMat({ roughness: 0.35 }), { cast: true, receive: true });
  // a ball on the lawn
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), new THREE.MeshStandardMaterial({ color: '#d6e85a', roughness: 0.8 }));
  ball.castShadow = true; ball.position.y = 0.05;
  const props = new THREE.Group(); props.add(cone, jar, ball); scene.add(props);

  // ---- lawn + backdrop
  const lawnT = lawnTex(); lawnT.repeat.set(26, 26);
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(16, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: lawnT, roughness: 1, color: '#ffffff' }));
  lawn.receiveShadow = true; world.add(lawn);
  const back = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 7, 32, 1, true, Math.PI * 0.5, Math.PI), new THREE.MeshBasicMaterial({ map: backdropTex(), side: THREE.BackSide, fog: false }));
  back.position.set(0, 2.6, 0); world.add(back);

  // ---- mat (scaled to the dog) and the lure treat
  const mat = new THREE.Mesh(new THREE.CircleGeometry(0.5, 36).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: matTex(), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  mat.receiveShadow = true; mat.position.y = 0.003; scene.add(mat);
  // contact shadow: a soft dark pool right under the dog (grounds it, and outlines a pale coat against the mat / lawn)
  const blobT = canvasTex(128, 128, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(40,52,30,0.62)'); g.addColorStop(0.5, 'rgba(40,52,30,0.38)'); g.addColorStop(1, 'rgba(40,52,30,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobT, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  contact.position.y = 0.004; contact.renderOrder = 1; scene.add(contact);
  const treat = boneMesh('#e3b07a'); treat.visible = false; treat.castShadow = false; scene.add(treat);

  // ---- light: warm sun with one tight shadow box around the dog + soft sky fill
  const hemi = new THREE.HemisphereLight('#fff6e6', '#86b86a', 1.25); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0d6', 2.3);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  // rim: a cool back light (no shadow) that traces the dog's outline, so a cream coat never melts into the lawn
  const rim = new THREE.DirectionalLight('#eef6ff', 1.35); rim.position.set(-1.5, 2.2, -3.2); scene.add(rim, rim.target);

  const y = {
    scene, world, mat, treat, sun, contact, props: { cone, jar, ball }, scale: 1,
    setScale(s) {
      if (Math.abs(s - y.scale) < 1e-3) return;
      y.scale = s; world.scale.setScalar(s);
      scene.fog.near = 6 * s; scene.fog.far = 22 * s;
    },
    // place the props around the mat centre (world x) at a radius that suits the dog
    placeProps(cx, r) {
      const s = Math.max(0.35, Math.min(1.1, r / 0.55));
      cone.scale.setScalar(s * 0.9); cone.position.set(cx - r * 1.55, 0, -r * 0.45);
      jar.scale.setScalar(s * 0.85); jar.position.set(cx + r * 1.5, 0, -r * 0.75);
      ball.scale.setScalar(s); ball.position.set(cx - r * 1.0, 0.05 * s, r * 0.85); ball.rotation.set(0.3, 0.6, 0);
    },
    // the contact shadow under the dog: ground point (x, z), size (w across, d along the dog, m), strength 0..1, heading
    setContact(x, z, w, d, k, yaw = 0) {
      contact.visible = k > 0.02; contact.position.x = x; contact.position.z = z; contact.rotation.y = yaw;
      contact.scale.set(Math.max(0.01, w), 1, Math.max(0.01, d)); contact.material.opacity = k;
    },
    // aim the sun's shadow box at the dog
    focus(p, r) {
      sun.target.position.copy(p); rim.target.position.copy(p); rim.position.set(p.x - 1.5, p.y + 2.2, p.z - 3.2);
      sun.position.set(p.x + r * 2.2, p.y + r * 4.5, p.z + r * 3.2);
      const sc = sun.shadow.camera; sc.left = -r * 1.6; sc.right = r * 1.6; sc.top = r * 1.6; sc.bottom = -r * 1.6; sc.near = r * 0.5; sc.far = r * 12;
      sc.updateProjectionMatrix();
    },
    dispose() {
      disposeTree(scene);
      sun.dispose(); hemi.dispose(); // (frees the shadow map render target)
      lawnT.dispose(); blobT.dispose(); rim.dispose();
      if (back.material.map) back.material.map.dispose();
    },
  };
  return y;
}
