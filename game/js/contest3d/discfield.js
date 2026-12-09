// Disc Dash field (3D): Windmill Hill's throwing meadow. Striped lawn, distance lines every 5 m with number boards and
// pennants every 10 m, side lines, a low painted barrier with a cheering crowd on three wooden steps, bunting, round
// trees, a painted sky with hills, a windmill and a balloon, kites, a windsock that shows the wind, plus the live
// markers (the dog's reach band + flag, the bonus zone, the target ring, the landing preview) and the disc.
// Budget: the static field is a handful of merged vertex-colour meshes (~10 draw calls, ~45k triangles).
//   const F = buildDiscField({ S, M })   S = world metres per game metre, M = 2D px per game metre
//   F.scene F.discMesh F.discR F.discH  F.update(dt, T, S, stage, gy)  F.crowdHop(excite, T)
//   F.focus(vec3, r)  F.setDiscShadow(vec3 | null, scale)  F.dispose()
import { THREE } from '../gfx/gfx.js';
import { kit, vcMat, roundedBox, blob, lathe, cyl, canvasTex, disposeTree } from '../room3d/kit.js';
import { drawCrowd } from '../contest/common.js';

const TAU = Math.PI * 2;
const FENCE_Z = -6.2;
function seeded(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function lawnTex() {
  return canvasTex(256, 256, (c, w, h) => {
    const R = seeded(7);
    c.fillStyle = '#93c977'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,235,0.11)'; c.fillRect(0, 0, w / 2, h); // mowing stripe (one light + one dark per tile)
    for (let i = 0; i < 2400; i++) {
      const x = R() * w, y = R() * h, l = 2 + R() * 4;
      c.strokeStyle = R() < 0.5 ? 'rgba(80,140,60,0.32)' : 'rgba(205,238,165,0.32)';
      c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (R() - 0.5) * 2, y - l); c.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const x = R() * w, y = R() * h;
      c.fillStyle = '#fffaf0'; for (let k = 0; k < 6; k++) { c.beginPath(); c.arc(x + Math.cos(k / 6 * TAU) * 2.4, y + Math.sin(k / 6 * TAU) * 2.4, 1.6, 0, TAU); c.fill(); }
      c.fillStyle = '#ffd34d'; c.beginPath(); c.arc(x, y, 1.4, 0, TAU); c.fill();
    }
  }, { repeat: true });
}
function skyTex() {
  return canvasTex(2048, 512, (c, w, h) => {
    const R = seeded(5);
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#7fc0e6'); g.addColorStop(0.55, '#bfe2f2'); g.addColorStop(0.8, '#f4ecd6'); g.addColorStop(1, '#eef3dc');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 9; i++) { const x = R() * w, y = 60 + R() * 170, s = 0.8 + R() * 0.9; for (const [ox, oy, r] of [[0, 0, 26], [28, -12, 30], [58, 0, 24], [28, 8, 26]]) { c.beginPath(); c.arc(x + ox * s, y + oy * s, r * s, 0, TAU); c.fill(); } }
    // far hills, near hills
    c.fillStyle = '#c3e0b5'; c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w; x += 16) c.lineTo(x, h * 0.74 - Math.sin(x / 150) * 26 - Math.sin(x / 61 + 1) * 9);
    c.lineTo(w, h); c.fill();
    c.fillStyle = '#a8d39c'; c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w; x += 16) c.lineTo(x, h * 0.84 - Math.sin(x / 110 + 2) * 14);
    c.lineTo(w, h); c.fill();
    // the windmill on its hill (Windmill Hill) and a hot-air balloon
    const wx = w * 0.3, wy = h * 0.7;
    c.fillStyle = '#f3e3cf'; c.strokeStyle = '#5a3d31'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(wx - 22, wy + 40); c.lineTo(wx - 13, wy - 40); c.lineTo(wx + 13, wy - 40); c.lineTo(wx + 22, wy + 40); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#c8644a'; c.beginPath(); c.moveTo(wx - 18, wy - 38); c.lineTo(wx, wy - 58); c.lineTo(wx + 18, wy - 38); c.closePath(); c.fill(); c.stroke();
    c.save(); c.translate(wx, wy - 44); c.rotate(0.4);
    for (let i = 0; i < 4; i++) { c.rotate(Math.PI / 2); c.fillStyle = '#fff'; c.fillRect(4, -6, 58, 12); c.strokeRect(4, -6, 58, 12); }
    c.restore();
    const bx = w * 0.62, by = h * 0.28;
    c.globalAlpha = 0.9; c.fillStyle = '#f4a7b9'; c.beginPath(); c.ellipse(bx, by, 30, 35, 0, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = '#ffe9a8'; c.beginPath(); c.ellipse(bx, by, 10, 35, 0, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(bx - 16, by + 29); c.lineTo(bx - 8, by + 50); c.moveTo(bx + 16, by + 29); c.lineTo(bx + 8, by + 50); c.stroke();
    c.fillStyle = '#9b6234'; c.fillRect(bx - 9, by + 50, 18, 12); c.strokeRect(bx - 9, by + 50, 18, 12); c.globalAlpha = 1;
    // a soft line of trees along the hills
    for (let i = 0; i < 70; i++) {
      const x = R() * w, r = 10 + R() * 16, y = h * (0.82 + R() * 0.06);
      c.fillStyle = ['#86bb84', '#7cb27a', '#93c48d', '#76ab75'][i % 4];
      c.beginPath(); c.arc(x, y - r * 0.6, r, 0, TAU); c.arc(x - r * 0.6, y - r * 0.2, r * 0.75, 0, TAU); c.arc(x + r * 0.6, y - r * 0.2, r * 0.75, 0, TAU); c.fill();
    }
  });
}
function crowdTex(seed) {
  return canvasTex(1024, 112, (c, w) => { drawCrowd(c, -10, w + 10, 70, seed * 1.7, 0, seed); }, { repeat: true });
}
function bandTex(rgb) { // the reach band: a bright mint carpet with white edges, strongest toward the far end
  return canvasTex(256, 64, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, `rgba(${rgb},0.4)`); g.addColorStop(0.8, `rgba(${rgb},0.7)`); g.addColorStop(1, `rgba(${rgb},0.85)`);
    c.fillStyle = g; c.fillRect(0, 3, w, h - 6);
    c.fillStyle = 'rgba(255,255,255,0.9)'; c.fillRect(0, 3, w, 3); c.fillRect(0, h - 6, w, 3);
  });
}
function zoneTex() {
  return canvasTex(128, 128, (c, w, h) => {
    // soft golden band: brighter at both ends (where the bonus starts / stops), faded at the lane's edges
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,217,122,0)'); g.addColorStop(0.15, 'rgba(255,217,122,0.55)'); g.addColorStop(0.85, 'rgba(255,217,122,0.55)'); g.addColorStop(1, 'rgba(255,217,122,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(240,180,70,0.9)'; c.fillRect(0, 0, 6, h); c.fillRect(w - 6, 0, 6, h);
  });
}
function blobTex() {
  return canvasTex(64, 64, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(30,45,20,0.75)'); g.addColorStop(0.5, 'rgba(30,45,20,0.45)'); g.addColorStop(1, 'rgba(40,60,30,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
}
const BOARDS = [10, 20, 30, 40, 50, 60, 70];
function boardsTex() {
  return canvasTex(1024, 128, (c) => {
    BOARDS.forEach((m, i) => {
      const x = i * 128 + 64;
      c.fillStyle = m >= 40 ? '#ef8a6a' : m >= 20 ? '#ffd97a' : '#fff6ea';
      c.strokeStyle = '#5a3d31'; c.lineWidth = 6;
      c.beginPath(); c.roundRect(x - 58, 14, 116, 100, 22); c.fill(); c.stroke();
      c.fillStyle = '#5a3d31'; c.font = '800 54px "Baloo 2", "Nunito", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(`${m}`, x - 6, 62); c.font = '800 30px "Nunito", sans-serif'; c.fillText('m', x + 40, 76);
    });
  });
}

export function buildDiscField({ S, M }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#bfe2f2');
  scene.fog = new THREE.Fog('#e9f0dc', 60, 170);
  const R = seeded(41);
  const X = (m) => S * m; // game metres -> world x
  // the lane, its lines and boards scale with the dog's field (a puppy's 10 m are a few world metres: a 6 m wide lane
  // and big boards would dwarf them and the far-side boards would read as the wrong distance)
  const K = S / 0.6, LANE_HW = Math.max(1.25, 3.0 * K), BK = Math.max(0.6, K);

  // ---- lawn
  const lawnT = lawnTex(); lawnT.repeat.set(260 / 6, 180 / 6);
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(260, 180).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: lawnT, roughness: 1 }));
  lawn.position.set(40, 0, -10); lawn.receiveShadow = true; scene.add(lawn);
  // (the stripes tile every 6 m: one light + one dark stripe = 10 game metres, lined up with the distance lines)

  // ---- sky dome with painted hills
  const skyT = skyTex();
  const sky = new THREE.Mesh(new THREE.CylinderGeometry(150, 150, 70, 40, 1, true), new THREE.MeshBasicMaterial({ map: skyT, side: THREE.BackSide, fog: false }));
  sky.position.set(30, 22, -10); scene.add(sky);

  // ---- field markings (one mesh): distance lines, side lines, pennants, board frames
  const mk = kit();
  for (let m = 5; m <= 70; m += 5) {
    const big = m % 10 === 0;
    mk.add(roundedBox(big ? 0.13 : 0.07, 0.012, LANE_HW * 2, 0.005, 4, 2), '#fbfbf2', { p: [X(m), 0.006, 0] });
  }
  for (const z of [-LANE_HW, LANE_HW]) mk.add(roundedBox(X(72) + 2, 0.012, 0.08, 0.005, 4, 2), '#f4f4e6', { p: [X(72) / 2 - 1, 0.006, z] });
  for (const m of BOARDS) {
    const c = m >= 40 ? '#ef8a6a' : m >= 20 ? '#ffd97a' : '#ffffff';
    mk.add(cyl(0.025, 0.025, 1.2, 6).scale(BK, BK, BK), '#5a3d31', { p: [X(m), 0.6 * BK, -LANE_HW - 0.2 * BK] });
    mk.add(new THREE.ConeGeometry(0.16, 0.42, 3).rotateZ(-Math.PI / 2).scale(BK, BK, 0.25 * BK), c, { p: [X(m) + 0.2 * BK, 1.08 * BK, -LANE_HW - 0.2 * BK] });
    // the board's legs
    for (const dx of [-0.32, 0.32]) mk.add(cyl(0.025, 0.03, 0.5, 5).scale(BK, BK, BK), '#8a6249', { p: [X(m) + dx * BK, 0.25 * BK, -LANE_HW - 0.45 * BK] });
  }
  const marks = mk.mesh(vcMat({ roughness: 0.8 }), { cast: false, receive: true }); scene.add(marks);
  // number boards (one textured mesh: 7 quads into one atlas), turned to the camera's bearing
  const bT = boardsTex();
  { const pos = [], uv = [], idx = []; const bw = 0.95 * BK, bh = 0.82 * BK;
    BOARDS.forEach((m, i) => {
      const cx = X(m), cz = -LANE_HW - 0.43 * BK, y0 = 0.32 * BK, a = -0.85, ux = Math.cos(a), uz = -Math.sin(a), b = pos.length / 3;
      for (const [sx, sy] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { pos.push(cx + sx * bw / 2 * ux, y0 + sy * bh, cz + sx * bw / 2 * uz); }
      uv.push(i / 7, 0, (i + 1) / 7, 0, (i + 1) / 7, 1, i / 7, 1);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    var boards = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: bT, roughness: 0.8, side: THREE.DoubleSide, alphaTest: 0.5 }));
    scene.add(boards);
  }

  // ---- surroundings (one mesh): barrier, crowd steps, bunting, trees, kites, near-side flowers, windsock pole
  const sk = kit();
  const XA = -24, XB = 78;
  const panelC = ['#fff6ea', '#cfe9d2', '#ffe7a8', '#f8d3c8', '#d9cff0'];
  let pi = 0;
  for (let x = XA; x < XB; x += 2.4) {
    sk.add(roundedBox(2.36, 0.72, 0.08, 0.03, 6, 4), panelC[pi++ % panelC.length], { p: [x + 1.2, 0.4, FENCE_Z] });
    sk.add(roundedBox(0.1, 0.9, 0.12, 0.03, 4, 4), '#c98b55', { p: [x, 0.45, FENCE_Z] });
  }
  sk.add(roundedBox(XB - XA, 0.06, 0.16, 0.02, 4, 3), '#c98b55', { p: [(XA + XB) / 2, 0.82, FENCE_Z] });
  // wooden steps for the crowd
  for (let i = 0; i < 3; i++) sk.add(roundedBox(XB - XA, 0.32 + i * 0.42, 0.95, 0.04, 6, 4), i % 2 ? '#d9a877' : '#c99363', { p: [(XA + XB) / 2, (0.32 + i * 0.42) / 2, FENCE_Z - 1.1 - i * 0.95] });
  // bunting on tall poles behind the steps
  const flagC = ['#ef8a6a', '#ffd97a', '#a9d6f0', '#9cc5a1', '#f4a7b9', '#c7b6e8'];
  let fi = 0;
  const BZ = FENCE_Z - 3.9, BY = 3.4;
  for (let x0 = XA; x0 < XB - 1; x0 += 8) {
    sk.add(cyl(0.05, 0.06, BY + 0.1, 6), '#8a6249', { p: [x0, (BY + 0.1) / 2, BZ] });
    const sag = (u) => BY - Math.sin(u * Math.PI) * 0.55;
    for (let i = 1; i < 12; i++) {
      const u = i / 12, x = x0 + u * 8, y = sag(u);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([x - 0.2, y, BZ, x + 0.2, y, BZ, x, y - 0.42, BZ + 0.01, x - 0.2, y, BZ, x, y - 0.42, BZ + 0.01, x + 0.2, y, BZ], 3)); g.computeVertexNormals();
      sk.add(g, flagC[fi++ % flagC.length]);
    }
    for (let i = 0; i < 8; i++) { const u0 = i / 8, u1 = (i + 1) / 8; sk.add(cyl(0.012, 0.012, 1.02, 3).rotateZ(Math.PI / 2 + Math.atan2(sag(u1) - sag(u0), 1)), '#7a5a45', { p: [x0 + (u0 + u1) / 2 * 8, (sag(u0) + sag(u1)) / 2, BZ] }); }
  }
  // round trees behind the crowd
  for (let x = XA - 6; x < XB + 10; x += 5 + R() * 4) {
    const z = FENCE_Z - 8 - R() * 7, s = 1.6 + R() * 1.2;
    sk.add(cyl(0.12 * s, 0.17 * s, 1.4 * s, 6), '#8a6249', { p: [x, 0.7 * s, z] });
    for (const [ox, oy, r] of [[0, 1.75, 0.75], [-0.5, 1.35, 0.55], [0.55, 1.4, 0.58]]) sk.add(blob(r * s, r * s * 0.9, r * s, 10, 7), R() < 0.5 ? '#86bb84' : '#7cb27a', { p: [x + ox * s, oy * s, z], vary: 0.05 });
  }
  // a few trees and hedges on the near side and behind the handler, so the field feels enclosed
  for (const [x, z, s] of [[-27, 9, 2.2], [-31, -1, 2.6], [-24, 19, 2.4], [34, 22, 2.8], [52, 18, 2.4]]) {
    sk.add(cyl(0.12 * s, 0.17 * s, 1.4 * s, 6), '#8a6249', { p: [x, 0.7 * s, z] });
    for (const [ox, oy, r] of [[0, 1.75, 0.75], [-0.5, 1.35, 0.55], [0.55, 1.4, 0.58]]) sk.add(blob(r * s, r * s * 0.9, r * s, 10, 7), R() < 0.5 ? '#86bb84' : '#7cb27a', { p: [x + ox * s, oy * s, z], vary: 0.05 });
  }
  // kites drifting high over the crowd (their tails show it's breezy)
  for (const [x, y, z, c] of [[8, 13, -26, '#ef8a6a'], [26, 16, -32, '#9cc5a1'], [44, 12, -24, '#c7b6e8'], [60, 15, -30, '#ffd97a']]) {
    const g = new THREE.BufferGeometry(); const s = 1.1;
    g.setAttribute('position', new THREE.Float32BufferAttribute([x, y + s, z, x - 0.7 * s, y, z, x, y - s, z, x, y + s, z, x, y - s, z, x + 0.7 * s, y, z, x, y + s, z, x - 0.7 * s, y, z, x + 0.7 * s, y, z], 3)); g.computeVertexNormals();
    const g2 = g.clone(); g2.scale(1, 1, 1);
    sk.add(g, c);
    for (let k = 1; k <= 5; k++) sk.add(blob(0.12, 0.12, 0.05, 6, 4), k % 2 ? '#ffffff' : c, { p: [x - k * 0.35, y - s - k * 0.55, z] });
    g2.dispose();
  }
  // near-side meadow: tufts and flowers between the camera and the lane
  for (let i = 0; i < 120; i++) {
    const x = -8 + R() * 50, z = LANE_HW + 1.2 + R() * 9;
    sk.add(new THREE.ConeGeometry(0.06, 0.13 + R() * 0.07, 4), R() < 0.5 ? '#6fae5c' : '#5f9f4e', { p: [x, 0.07, z], r: [0, R() * 3, (R() - 0.5) * 0.4] });
    if (i % 3 === 0) sk.add(blob(0.05, 0.035, 0.05, 6, 4), ['#fff6ea', '#ffd97a', '#f4a7b9', '#ffffff', '#c7b6e8'][i % 5], { p: [x + 0.06, 0.15, z] });
  }
  // windsock pole (the sock itself moves: separate mesh)
  const WS = { x: X(34), z: -LANE_HW - 1.2, y: 2.6 };
  sk.add(cyl(0.035, 0.045, WS.y + 0.1, 6), '#5a3d31', { p: [WS.x, (WS.y + 0.1) / 2, WS.z] });
  sk.add(blob(0.07, 0.07, 0.07, 6, 4), '#ffd97a', { p: [WS.x, WS.y + 0.12, WS.z] });
  const surround = sk.mesh(vcMat({ roughness: 0.88 }), { cast: false, receive: true }); scene.add(surround);

  // ---- crowd: three painted rows on the steps (they hop when the crowd gets excited)
  const crowd = [];
  for (let i = 0; i < 3; i++) {
    const t = crowdTex(3 + i * 5), len = XB - XA; t.repeat.set(len / 18.6, 1); t.offset.x = i * 0.31;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.0), new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, roughness: 1, side: THREE.DoubleSide, color: '#d6cfc6' }));
    const baseY = 0.32 + i * 0.42 + 0.55;
    m.position.set((XA + XB) / 2, baseY, FENCE_Z - 1.1 - i * 0.95 + 0.1); m.userData.baseY = baseY;
    scene.add(m); crowd.push(m);
  }

  // ---- windsock
  const wk = kit();
  for (let i = 0; i < 4; i++) wk.add(cyl(0.2 - i * 0.03, 0.2 - (i + 1) * 0.03, 0.32, 10, true).rotateZ(-Math.PI / 2), i % 2 ? '#ffffff' : '#ef8a6a', { p: [0.16 + i * 0.32, 0, 0] });
  const sock = wk.mesh(vcMat({ roughness: 0.8, side: THREE.DoubleSide }), { cast: false, receive: false });
  sock.position.set(WS.x, WS.y, WS.z); scene.add(sock);

  // ---- live markers
  const reachT = bandTex('222,255,176');
  const reach = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0), new THREE.MeshBasicMaterial({ map: reachT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  reach.position.y = 0.012; reach.renderOrder = 2; scene.add(reach);
  const ek = kit();
  // the reach edge: a bold white-and-green line across the lane and a tall green flag on the near side (by the camera)
  ek.add(roundedBox(0.16 * BK, 0.018, LANE_HW * 2 - 0.2, 0.006, 4, 2), '#ffffff', { p: [0, 0.011, 0] });
  ek.add(roundedBox(0.09 * BK, 0.02, LANE_HW * 2 - 0.2, 0.006, 4, 2), '#2f7a45', { p: [0.1 * BK, 0.012, 0] });
  const reachEdge = ek.mesh(vcMat({ roughness: 0.7 }), { cast: false, receive: false }); scene.add(reachEdge);
  const fk = kit();   // (the flag is its own mesh: it stands only while you aim, never in the chase camera's face)
  fk.add(cyl(0.035, 0.035, 1.5, 6).scale(BK, BK, BK), '#5a3d31', { p: [0, 0.75 * BK, LANE_HW - 0.15] });
  fk.add(new THREE.ConeGeometry(0.26, 0.7, 3).rotateZ(-Math.PI / 2).scale(BK, BK, 0.25 * BK), '#3f9a54', { p: [0.35 * BK, 1.3 * BK, LANE_HW - 0.15] });
  fk.add(blob(0.07, 0.07, 0.07, 6, 4).scale(BK, BK, BK), '#ffd97a', { p: [0, 1.52 * BK, LANE_HW - 0.15] });
  const reachFlag = fk.mesh(vcMat({ roughness: 0.7 }), { cast: false, receive: false }); scene.add(reachFlag);
  const zoneT = zoneTex();
  const zone = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0), new THREE.MeshBasicMaterial({ map: zoneT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  zone.position.y = 0.014; zone.scale.z = LANE_HW * 2 - 0.4; zone.renderOrder = 3; zone.visible = false; scene.add(zone);
  // target ring (a hoop on a pole across the lane: the disc flies through it)
  const hoopMat = new THREE.MeshStandardMaterial({ color: '#c7b6e8', roughness: 0.5, emissive: '#3a2a50', emissiveIntensity: 0.25, transparent: true });
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(1, 0.08, 8, 28).rotateY(Math.PI / 2), hoopMat); hoop.castShadow = false;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#5a3d31', roughness: 0.8, transparent: true }));
  const ringG = new THREE.Group(); ringG.add(hoop, pole); ringG.visible = false; scene.add(ringG);
  // landing preview: a ring on the grass
  const prevMat = new THREE.MeshBasicMaterial({ color: '#2f7a45', transparent: true, opacity: 0.85, depthWrite: false });
  const preview = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 32).rotateX(-Math.PI / 2), prevMat); preview.position.y = 0.02; preview.visible = false; preview.renderOrder = 4; scene.add(preview);

  // ---- the disc: a bold red-orange flyer with a thick white rim and a butter star (reads against sky, lawn and crowd)
  const dk = kit();
  dk.add(lathe([[0, 0.17], [0.55, 0.165], [0.86, 0.13], [0.98, 0.07], [1.0, 0.0], [0.93, -0.035], [0.86, 0.0]], 28), '#ff3d1f');
  dk.add(new THREE.TorusGeometry(0.58, 0.05, 4, 28).rotateX(Math.PI / 2), '#ffffff', { p: [0, 0.168, 0] });
  dk.add(new THREE.TorusGeometry(0.96, 0.085, 5, 28).rotateX(Math.PI / 2), '#ffffff', { p: [0, 0.05, 0] });
  dk.add(blob(0.22, 0.035, 0.14, 8, 4), '#ffd23a', { p: [0.3, 0.17, 0.05] });
  const discMesh = dk.mesh(vcMat({ roughness: 0.4, emissive: '#7a1806', emissiveIntensity: 0.55, side: THREE.DoubleSide }), { cast: true, receive: false });
  // a soft warm-white glow behind the flying disc (a sprite, pushed a little behind it by the stage)
  const glowT = canvasTex(64, 64, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,245,0.95)'); g.addColorStop(0.45, 'rgba(255,248,225,0.7)'); g.addColorStop(1, 'rgba(255,240,200,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  const discGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
  discGlow.visible = false; scene.add(discGlow);
  const discShadowT = blobTex();
  const discShadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: discShadowT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  discShadow.position.y = 0.016; discShadow.renderOrder = 5; discShadow.visible = false; scene.add(discShadow);

  // ---- light: warm sun with a shadow box that follows the dog + sky fill + cool rim
  const hemi = new THREE.HemisphereLight('#fff6e6', '#86b86a', 1.3); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0d6', 2.2);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight('#eef6ff', 1.1); rim.position.set(30, 6, -30); scene.add(rim, rim.target);

  const F = {
    scene, discMesh, discGlow, discR: 1.0, discH: 0.21, laneHW: LANE_HW, flagH: 1.6 * BK,
    crowdHop(ex, T) {
      crowd.forEach((m, i) => { m.position.y = m.userData.baseY + (ex > 0.02 ? Math.max(0, Math.sin(T * 9 + i * 2.1)) * 0.12 * ex : Math.sin(T * 1.5 + i) * 0.01); });
    },
    update(dt, T, S, st, gy) {
      // windsock: points downwind, fills with the wind, flutters
      const wind = S.wind || 0, l = Math.min(1, Math.abs(wind) / 2.5), dir = wind >= 0 ? 0 : Math.PI;
      sock.rotation.set(0, dir + Math.sin(T * 1.7) * 0.15 * (0.3 + l), -(1 - l) * 1.1 - Math.sin(T * 5) * 0.05, 'YXZ');
      const gust = S.gust && S.gust.t >= 0 && S.gust.t < S.gust.dur;
      if (gust) sock.rotation.z = -0.05 + Math.sin(T * 14) * 0.08;
      // reach band (ready: bright, pulsing; later: faint)
      const done = S.phase === 'done';
      reach.visible = reachEdge.visible = !done;
      if (!done) {
        const x0 = st.dim.homeRoot - 0.4, x1 = st.gx(st.G.X0 + S.reachM * st.G.M);
        const live = S.phase === 'ready' || S.phase === 'intro';
        reach.position.x = x0; reach.scale.set(Math.max(0.1, x1 - x0), 1, LANE_HW * 2 - 0.2);
        reach.material.opacity = live ? 0.88 + 0.12 * Math.sin(T * 3) : 0.6;
        reachEdge.position.x = reachFlag.position.x = x1; reachFlag.visible = live;
      }
      zone.visible = !!S.zone && !done;
      if (S.zone) { zone.position.x = st.gx(S.zone.x0); zone.scale.x = st.gx(S.zone.x0 + S.zone.w) - st.gx(S.zone.x0); zone.material.opacity = 0.75 + 0.25 * Math.sin(T * 4); }
      ringG.visible = !!S.ring && !done;
      if (S.ring) {
        const p = st.w(S.ring.x, gy - S.ring.y), r = Math.max(0.25, S.ring.r * st.dim.a * 1.1);
        hoop.position.copy(p); hoop.scale.setScalar(r);
        pole.position.set(p.x, 0, p.z - r - 0.05); pole.scale.set(0.028, Math.max(0.1, p.y), 0.028);
        hoopMat.color.set(S.ring.hit ? '#9cf0a8' : (Math.sin(T * 6) > 0 ? '#c7b6e8' : '#f4a7b9'));
        hoop.rotation.x = Math.sin(T * 1.3) * 0.06;
        // fade out when the following camera passes close by (never a pole across the screen)
        const cd = Math.min(st.camera.position.distanceTo(p), Math.hypot(st.camera.position.x - pole.position.x, st.camera.position.z - pole.position.z));
        const op = clamp((cd - 2.5) / 4, 0, 1);
        hoopMat.opacity = op; pole.material.opacity = op; ringG.visible = op > 0.02; hoopMat.depthWrite = pole.material.depthWrite = op > 0.98;
      }
      // landing preview while aiming
      preview.visible = !!(S.aim && S.preview);
      if (preview.visible) {
        preview.position.x = st.gx(S.preview.x); preview.scale.setScalar(0.42 + Math.sin(T * 8) * 0.03);
        prevMat.color.set(S.preview.ok ? '#2f7a45' : '#ef8a6a');
      }
    },
    focus(p, r) {
      sun.target.position.set(p.x, 0, p.z); rim.target.position.copy(p);
      sun.position.set(p.x - r * 1.2, r * 4.5, p.z + r * 2.4);
      const sc = sun.shadow.camera; sc.left = -r * 1.5; sc.right = r * 1.5; sc.top = r * 1.5; sc.bottom = -r * 1.5; sc.near = r * 0.5; sc.far = r * 12;
      sc.updateProjectionMatrix();
    },
    setDiscShadow(p, scale) {
      discShadow.visible = !!p;
      if (!p) return;
      const h = Math.max(0, p.y), k = clamp(1 - h / 7, 0.15, 1);
      discShadow.position.x = p.x; discShadow.position.z = p.z;
      discShadow.scale.setScalar(scale * 2.4 * (1 + h * 0.05)); discShadow.material.opacity = Math.max(0.55, k);
    },
    dispose() {
      scene.remove(discGlow); discGlow.material.dispose(); // (the sprite geometry is shared by three.js: never disposed)
      disposeTree(scene);
      sun.dispose(); hemi.dispose(); rim.dispose();
      for (const t of [lawnT, skyT, bT, reachT, zoneT, discShadowT, glowT]) t.dispose();
      crowd.forEach(m => m.material.map && m.material.map.dispose());
    },
  };
  return F;
}
