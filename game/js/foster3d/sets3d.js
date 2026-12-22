// Little 3D sets for the foster centre: where portraits, family photos and ceremonies happen.
//   const set = makeSet(kind, { home, shadows, warm, fence })  kind: garden park field beach canal snow (outdoors) | kennel sofa (indoors)
//     -> { scene, indoor, sun, update(dt), dispose() }     the actors stand round the origin, the camera looks along -Z
//   home: a family home kind; outdoors it stands in the background, indoors it picks the wallpaper and sofa colours
import { THREE } from '../gfx/gfx.js';
import { kit, roundedBox, blob, cyl, vcMat, canvasTex, disposeTree } from '../room3d/kit.js';
import { makeHome } from './homes3d.js';

const TAU = Math.PI * 2;
const rng = s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const OUT = {
  garden: { sky: '#bfe3f5', low: '#f3f4e2', ground: '#93cc7c', hill: '#b7dca4' }, park: { sky: '#b9e2f4', low: '#eef6e4', ground: '#8cc877', hill: '#a5d298' },
  field: { sky: '#c6e4f2', low: '#fbf0cf', ground: '#c9cf7c', hill: '#b4cf86' }, beach: { sky: '#aedcf3', low: '#eaf6f8', ground: '#eed7a5', hill: '#7cc3e0' },
  canal: { sky: '#bfe0f0', low: '#f2efdf', ground: '#9ccb82', hill: '#b7d3a0' }, snow: { sky: '#c5d9ec', low: '#f3f6fb', ground: '#f4f8fc', hill: '#dfeaf4' },
};
const IN = {
  house: { wall: '#f8e2c4', alt: '#f1cfa6', floor: '#d6a878', sofa: '#7fb0a8', rug: '#e98f7a' }, flat: { wall: '#ece6f6', alt: '#dcd2ee', floor: '#c9a27a', sofa: '#e9846f', rug: '#b9a6e0' },
  loft: { wall: '#e0a083', alt: '#d18d6d', floor: '#a98b6b', sofa: '#8b90aa', rug: '#3f4a66' }, cottage: { wall: '#eaf4fa', alt: '#d0e4f1', floor: '#e3c9a2', sofa: '#5f86b3', rug: '#6cb7e6' },
  boat: { wall: '#deb185', alt: '#cd9a68', floor: '#8a5a34', sofa: '#c8644a', rug: '#5f86b3' }, farm: { wall: '#f6e6c8', alt: '#e6cc9c', floor: '#b5824f', sofa: '#9c6b4a', rug: '#6b8f3a' },
  bungalow: { wall: '#fdeee0', alt: '#f5d3bd', floor: '#d6a878', sofa: '#e5b94e', rug: '#9cc5a1' }, kennel: { wall: '#ffe9d0', alt: '#fbd3ae', floor: '#cf9d6d', sofa: '#ef8a6a', rug: '#e98f7a' },
};
function skyTex(a, b) { return canvasTex(8, 128, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, 0, w, h); }); }
function groundTex(col, dark, light) {
  return canvasTex(256, 256, (c, w, h) => {
    const R = rng(11); c.fillStyle = col; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) { const x = R() * w, y = R() * h; c.strokeStyle = R() < 0.5 ? dark : light; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (R() - 0.5) * 2, y - 2 - R() * 4); c.stroke(); }
  }, { repeat: true });
}
function boardsTex(col) {
  return canvasTex(256, 256, (c, w, h) => {
    const R = rng(5), base = new THREE.Color(col), t = new THREE.Color();
    for (let i = 0; i < 6; i++) { const y = i * h / 6; c.fillStyle = '#' + t.copy(base).offsetHSL(0, 0, (R() - 0.5) * 0.05).getHexString(); c.fillRect(0, y, w, h / 6); c.fillStyle = 'rgba(90,50,30,0.3)'; c.fillRect(0, y, w, 2); c.fillRect(R() * w, y, 2, h / 6); }
  }, { repeat: true });
}
function paperTex(wall, alt, paws) {
  return canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = wall; c.fillRect(0, 0, w, h); c.fillStyle = alt;
    if (!paws) { for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 12, h); return; }
    for (const [x, y] of [[32, 36], [96, 100]]) { c.beginPath(); c.ellipse(x, y + 5, 10, 8, 0, 0, TAU); c.fill(); for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(x - 12 + i * 8, y - 8 - (i % 3 ? 4 : 0), 4, 0, TAU); c.fill(); } }
  }, { repeat: true });
}
function treeInto(k, x, z, s, snow) {
  k.add(cyl(0.08 * s, 0.12 * s, 1.3 * s, 7), '#8a6249', { p: [x, 0.6 * s, z] });
  for (const [ox, oy, oz, r] of [[0, 1.75, 0, 0.72], [-0.45, 1.35, 0.1, 0.52], [0.46, 1.38, 0, 0.54], [0.05, 1.2, 0.35, 0.46]]) k.add(blob(r * s, r * s * 0.92, r * s, 12, 8), snow ? '#e9f1f7' : ox ? '#86bb84' : '#79b077', { p: [x + ox * s, oy * s, z + oz * s], vary: 0.05 });
}

export function makeSet(kind = 'garden', { home = null, shadows = false, warm = false, fence = true } = {}) {
  const scene = new THREE.Scene(), root = new THREE.Group(); scene.add(root);
  const indoor = kind === 'sofa' || kind === 'kennel', owned = [], anim = [], k = kit(), R = rng(kind.length * 31 + 7);
  const hemi = new THREE.HemisphereLight(warm ? '#ffe2c0' : '#fff4e2', indoor ? '#b98a68' : kind === 'snow' ? '#dfeaf6' : '#8fb872', indoor ? 1.8 : 1.75);
  const sun = new THREE.DirectionalLight(warm ? '#ffc58c' : '#fff0d6', warm ? 2.5 : indoor ? 1.8 : 2.2); sun.position.set(warm ? -3.2 : 2.6, warm ? 3.6 : 5, warm ? 3.6 : 4.2);
  const rim = new THREE.DirectionalLight(warm ? '#ffb27a' : '#eef6ff', warm ? 1.6 : 0.9); rim.position.set(-2, 3, -4);
  if (shadows) { sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025; sun.shadow.radius = 3; Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.3, far: 18 }); }
  scene.add(hemi, sun, sun.target, rim);
  let h3 = null;
  if (indoor) {
    const P = IN[kind === 'kennel' ? 'kennel' : home] || IN.house;
    scene.background = new THREE.Color(P.wall);
    const ft = boardsTex(P.floor), wt = paperTex(P.wall, P.alt, kind === 'kennel'); ft.repeat.set(5, 5); wt.repeat.set(14, 5); owned.push(ft, wt);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 7).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: ft, roughness: 0.8 })); floor.receiveShadow = true; floor.position.z = 1.4;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.4), new THREE.MeshStandardMaterial({ map: wt, roughness: 1 })); wall.position.set(0, 1.7, -2.05); wall.receiveShadow = true;
    root.add(floor, wall);
    k.add(new THREE.BoxGeometry(9, 0.16, 0.06), '#fff6ea', { p: [0, 0.08, -2.0] });
    k.add(new THREE.CylinderGeometry(1.15, 1.15, 0.025, 40), P.rug, { p: [0, 0.012, 0.05] }); k.add(new THREE.CylinderGeometry(0.88, 0.88, 0.03, 40), '#fbe3c6', { p: [0, 0.013, 0.05] }); k.add(new THREE.CylinderGeometry(0.62, 0.62, 0.035, 40), P.rug, { p: [0, 0.014, 0.05] });
    if (kind === 'sofa') {
      const s = P.sofa, x = 0.35, z = -1.45;
      k.add(roundedBox(1.9, 0.4, 0.8, 0.12), s, { p: [x, 0.28, z] }); k.add(roundedBox(1.9, 0.62, 0.28, 0.13), s, { p: [x, 0.68, z - 0.3] });
      for (const sx of [-1, 1]) { k.add(roundedBox(0.28, 0.58, 0.82, 0.12), s, { p: [x + sx * 0.98, 0.38, z] }); k.add(roundedBox(0.8, 0.18, 0.6, 0.08), new THREE.Color(s).offsetHSL(0, 0, 0.05), { p: [x + sx * 0.42, 0.53, z + 0.06] }); }
      k.add(roundedBox(0.36, 0.34, 0.14, 0.07), '#ffe08a', { p: [x - 0.6, 0.75, z - 0.02], r: [-0.25, 0.2, 0.15] });
      k.add(cyl(0.025, 0.025, 1.4, 8), '#8a6249', { p: [-1.25, 0.7, -1.55] }); k.add(cyl(0.14, 0.24, 0.3, 18, true), '#ffe6b0', { p: [-1.25, 1.5, -1.55] }); k.add(cyl(0.18, 0.2, 0.05, 16), '#8a6249', { p: [-1.25, 0.03, -1.55] });
      k.add(new THREE.BoxGeometry(0.62, 0.48, 0.04), '#b5824f', { p: [-0.35, 1.72, -2.02] }); k.add(new THREE.BoxGeometry(0.5, 0.36, 0.05), '#a9d6f0', { p: [-0.35, 1.72, -2.01] }); k.add(blob(0.12, 0.09, 0.02, 10, 8), '#9cc5a1', { p: [-0.35, 1.64, -1.985] });
    } else {
      for (let i = 0; i < 9; i++) k.add(new THREE.BoxGeometry(0.16, 0.008, 1.0), i % 2 ? '#fff1dc' : '#ef8a6a', { p: [(i - 4) * 0.16, 0.03, 0] }); // a striped blanket
      k.add(new THREE.BoxGeometry(1.5, 0.05, 0.24), '#b5824f', { p: [-1.1, 1.3, -1.9] });
      for (const [x, c, hh] of [[-1.6, '#7fb6d9', 0.24], [-1.3, '#f2c14e', 0.18], [-1.0, '#9cc5a1', 0.26], [-0.65, '#f4a3a8', 0.2]]) k.add(roundedBox(0.22, hh, 0.18, 0.04), c, { p: [x, 1.325 + hh / 2, -1.9] });
    }
  } else {
    const P = OUT[kind] || OUT.garden, sky = warm ? ['#ffb98a', '#ffe9c4'] : [P.sky, P.low];
    const st = skyTex(sky[0], sky[1]); owned.push(st); scene.fog = new THREE.Fog(sky[1], 14, 42);
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(38, 38, 30, 24, 1, true), new THREE.MeshBasicMaterial({ map: st, side: THREE.BackSide, fog: false })); dome.position.y = 11; root.add(dome);
    const sandy = kind === 'beach', snow = kind === 'snow';
    const gt = groundTex(P.ground, sandy ? 'rgba(180,140,90,0.25)' : snow ? 'rgba(180,200,225,0.3)' : 'rgba(80,140,60,0.32)', 'rgba(255,255,230,0.35)'); gt.repeat.set(22, 22); owned.push(gt);
    const lawn = new THREE.Mesh(new THREE.CircleGeometry(38, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: gt, roughness: 1 })); lawn.receiveShadow = true; root.add(lawn);
    const cl = kit(); for (const [x, y, z, s] of [[-7, 9, -24, 1.4], [6, 11, -26, 1.8], [14, 8, -22, 1.1], [-15, 11, -20, 1.5]]) for (const [ox, oy, r] of [[0, 0, 1], [1.1, 0.35, 1.2], [2.2, 0, 0.9]]) cl.add(blob(r * s, r * s * 0.62, r * s * 0.6, 12, 8), '#ffffff', { p: [x + ox * s, y + oy * s, z] });
    const clouds = cl.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: warm ? 0.7 : 0.92 }), { cast: false, receive: false }); root.add(clouds); let ct = 0; anim.push(dt => { ct += dt; clouds.position.x = Math.sin(ct * 0.05) * 1.5; });
    if (sandy) {
      k.add(new THREE.BoxGeometry(80, 0.05, 20), '#6cbbe0', { p: [0, 0.03, -17] }); k.add(new THREE.BoxGeometry(80, 0.055, 0.5), '#eefaff', { p: [0, 0.035, -7] });
      for (const [x, z] of [[-2.4, -3], [2.9, -3.6]]) for (let i = 0; i < 6; i++) k.add(new THREE.ConeGeometry(0.03, 0.55, 4), '#a9b56a', { p: [x + (i - 3) * 0.07, 0.24, z], r: [0, 0, (i - 2.5) * 0.12] });
    } else {
      for (const [x, z, r, h] of [[-13, -27, 12, 4], [3, -31, 15, 5.4], [17, -26, 11, 3.6]]) k.add(blob(r, h, 7, 18, 10), P.hill, { p: [x, -0.4, z] });
      for (const [x, z, s] of kind === 'field' ? [[-5.4, -11, 1.4], [6.5, -13, 1.6]] : [[-3.6, -6.5, 1.25], [-5.7, -8.4, 1.6], [4.6, -8.8, 1.5], [7.2, -7, 1.3]]) treeInto(k, x, z, s, snow);
    }
    if (kind === 'canal') { k.add(new THREE.BoxGeometry(60, 0.05, 2.6), '#6fb8dc', { p: [0, 0.03, -4.4] }); k.add(new THREE.BoxGeometry(60, 0.14, 0.22), '#cdbfae', { p: [0, 0.07, -3.0] }); }
    if (kind === 'garden' && fence) for (let i = -16; i <= 16; i++) k.add(roundedBox(0.26, 0.95, 0.06, 0.03, 6, 4), '#fff3df', { p: [i * 0.31, 0.47, -4.6 - Math.abs(i % 2) * 0.01] });
    if (kind === 'garden' && fence) for (const y of [0.3, 0.68]) k.add(new THREE.BoxGeometry(10.2, 0.08, 0.05), '#f0dfc4', { p: [0, y, -4.66] });
    if (kind === 'field') for (const x of [-3.2, 3.6]) k.add(cyl(0.5, 0.5, 0.9, 18).rotateZ(Math.PI / 2), '#e8c76a', { p: [x, 0.5, -5.2], r: [0, 0.3 * x, 0], vary: 0.06 });
    if (!sandy && !snow) for (let i = 0; i < 26; i++) { const a = R() * TAU, d = 1.2 + R() * 3.4, x = Math.cos(a) * d, z = -Math.abs(Math.sin(a)) * d - 0.2; k.add(blob(0.04, 0.025, 0.04, 6, 4), ['#ffffff', '#ffd97a', '#f4a3a8', '#c7b6e8'][i % 4], { p: [x, 0.05, z] }); }
    // half size and near, so a whole house shows even in a narrow card
    if (home) { h3 = makeHome(home, { live: false }); h3.group.scale.setScalar(0.52); h3.group.position.set(-0.75, 0, -7.4); h3.group.rotation.y = 0.2; root.add(h3.group); }
  }
  const deco = k.mesh(vcMat({ roughness: 0.92 }), { cast: false, receive: true }); root.add(deco);
  return {
    scene, root, indoor, kind, sun, hemi, home: h3,
    update(dt) { for (const f of anim) f(dt); },
    dispose() { if (h3) h3.dispose(); disposeTree(root); for (const t of owned) t.dispose(); sun.dispose(); hemi.dispose(); rim.dispose(); scene.clear(); },
  };
}
