// The seven kinds of forever home in 3D, soft toy style. Front faces +Z, ground at y = 0, door sill at the front wall.
//   const h = makeHome(kind)  -> { group, door: {x,y,w,h,z}, win: {x,y,w,h,z}, width, height, setDoor(0..1), setLit(0..1), dispose() }
// The door swings on a hinge onto a warm hallway and the windows light up, so a farewell can play out on the doorstep.
// makeHome(kind, { live: false }) is one static mesh (photos, far backgrounds).
import { THREE } from '../gfx/gfx.js';
import { kit, roundedBox, blob, cyl, vcMat, disposeTree } from '../room3d/kit.js';

const LOOK = {
  flat: { wall: '#d9a383', roof: '#8c5a46', door: '#5f86b3', w: 5.4, floors: 3 }, loft: { wall: '#b9b5c8', roof: '#5a5670', door: '#d9775a', w: 5.4, floors: 3 },
  house: { wall: '#f3dfb8', roof: '#c8644a', door: '#5a8f7b', w: 5.6, rise: 2.0 }, cottage: { wall: '#fbf7ee', roof: '#6a8fb5', door: '#4f7fae', w: 5.0, rise: 2.1 },
  farm: { wall: '#d9644a', roof: '#7a3b2b', door: '#fbf0dc', w: 6.6, rise: 1.9 }, bungalow: { wall: '#f0c98a', roof: '#9c5b3a', door: '#7a9a5a', w: 6.6, rise: 1.3 },
  boat: { wall: '#5b84c9', roof: '#f2c14e', door: '#c8644a', w: 7.2 },
};
const TRIM = '#fff6ea', WOOD = '#b5824f';
const D = 3.0, WH = 2.7, DW = 1.05, DH = 2.0;

function gable(w, rise, d, t = 0.16) { // two soft roof slabs
  const half = w / 2 + 0.35, len = Math.hypot(half, rise), a = Math.atan2(rise, half);
  return [-1, 1].map(s => ({ g: roundedBox(len + 0.12, t, d + 0.6, 0.07, 10, 6), o: { p: [s * half / 2, rise / 2, 0], r: [0, 0, -s * a] } }));
}
function prism(w, h, d) { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2); return g; }
// a front wall with real openings (the doorway, and the one window a dog can look out of)
function frontWall(k, w, y0, y1, z, holes, col) {
  const cut = (a, b, vs) => [...new Set([a, b, ...vs.filter(v => v > a && v < b)])].sort((p, q) => p - q);
  const xs = cut(-w / 2, w / 2, holes.flatMap(h => [h.x0, h.x1])), ys = cut(y0, y1, holes.flatMap(h => [h.y0, h.y1]));
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
    if (!holes.some(h => cx > h.x0 && cx < h.x1 && cy > h.y0 && cy < h.y1)) k.add(new THREE.BoxGeometry(xs[i + 1] - xs[i], ys[j + 1] - ys[j], 0.14), col, { p: [cx, cy, z] });
  }
}

export function makeHome(kind = 'house', { live = true } = {}) {
  const L = LOOK[kind] || LOOK.house, boat = kind === 'boat', tall = !!L.floors;
  const group = new THREE.Group(), k = kit(), glass = kit();
  const y0 = boat ? 0.42 : 0.14, dx = boat ? -1.0 : 0, w = L.w, zf = D / 2;
  // the window the dog's face pops up in after a farewell: a real opening with a lit room behind it
  const key = boat ? { x: 2.15, y: y0 + 1.35, w: 0.8, h: 0.85 } : tall ? { x: -1.65, y: y0 + 1.45, w: 1.15, h: 1.1 } : { x: -(w / 2 - 1.05), y: y0 + 1.45, w: 0.95, h: 0.85 };
  const holes = [{ x0: dx - DW / 2, x1: dx + DW / 2, y0: y0 - 0.01, y1: y0 + DH }, { x0: key.x - key.w / 2, x1: key.x + key.w / 2, y0: key.y - key.h / 2, y1: key.y + key.h / 2 }];
  const window3 = (x, y, ww = 0.95, hh = 0.85) => {
    const isKey = Math.abs(x - key.x) < 0.01 && Math.abs(y - key.y) < 0.01;
    if (!isKey) glass.add(new THREE.PlaneGeometry(ww, hh), '#ffffff', { p: [x, y, zf + 0.085] });
    for (const [px, py, sx, sy] of [[0, hh / 2, ww + 0.16, 0.09], [0, -hh / 2, ww + 0.16, 0.09], [-ww / 2, 0, 0.09, hh], [ww / 2, 0, 0.09, hh], ...(isKey ? [] : [[0, 0, 0.045, hh], [0, 0, ww, 0.045]])]) k.add(new THREE.BoxGeometry(sx, sy, 0.08), TRIM, { p: [x + px, y + py, zf + 0.12] });
    k.add(roundedBox(ww + 0.3, 0.16, 0.24, 0.05, 8, 6), WOOD, { p: [x, y - hh / 2 - 0.13, zf + 0.2] }); // flower box
    for (let i = 0; i < 5; i++) { const fx = x - ww / 2 + 0.08 + i * (ww - 0.16) / 4; k.add(blob(0.11, 0.1, 0.1, 8, 6), '#7cb27a', { p: [fx, y - hh / 2, zf + 0.2] }); k.add(blob(0.055, 0.055, 0.055, 7, 5), ['#f4a3a8', '#ffd97a', '#ffffff', '#ef8a6a', '#c7b6e8'][i], { p: [fx, y - hh / 2 + 0.1, zf + 0.24] }); }
  };
  let top;
  if (boat) {
    k.add(new THREE.BoxGeometry(16, 0.04, 7), '#7cc3e6', { p: [0, 0.02, -1.2] });               // canal
    k.add(roundedBox(w + 1.4, 0.75, D, 0.3, 14, 8), L.wall, { p: [0, 0.2, 0] });               // hull
    k.add(roundedBox(w + 1.45, 0.12, D + 0.06, 0.05, 10, 5), '#f6ead6', { p: [0, 0.44, 0] });
    frontWall(k, w - 0.8, y0, y0 + 2.35, zf - 0.02, holes, '#e8f0f6');
    for (const s of [-1, 1]) k.add(new THREE.BoxGeometry(0.14, 2.35, D - 0.3), '#e8f0f6', { p: [s * (w / 2 - 0.4), y0 + 1.17, 0] });
    k.add(roundedBox(w - 0.3, 0.24, D + 0.3, 0.1, 12, 6), L.roof, { p: [0, y0 + 2.42, 0] });
    k.add(cyl(0.13, 0.15, 0.7, 10), '#4a4f5a', { p: [w * 0.3, y0 + 2.8, -0.4] });
    window3(0.75, y0 + 1.35, 1.0, 0.85); window3(2.15, y0 + 1.35, 0.8, 0.85);
    k.add(roundedBox(1.5, 0.12, 1.7, 0.04, 8, 5), WOOD, { p: [dx, 0.36, zf + 0.75] });         // gangplank landing
    top = y0 + 2.6;
  } else {
    const H = tall ? L.floors * 2.6 : WH;
    k.add(roundedBox(w + 0.3, 0.22, D + 0.3, 0.06, 10, 5), '#cdbfae', { p: [0, 0.05, 0] });    // plinth
    frontWall(k, w, y0, y0 + H, zf, holes, L.wall);
    for (const s of [-1, 1]) k.add(new THREE.BoxGeometry(0.14, H, D), L.wall, { p: [s * (w / 2 - 0.07), y0 + H / 2, 0] });
    k.add(new THREE.BoxGeometry(w, H, 0.14), L.wall, { p: [0, y0 + H / 2, -zf] });
    if (tall) {
      k.add(roundedBox(w + 0.36, 0.3, D + 0.36, 0.1, 12, 6), L.roof, { p: [0, y0 + H + 0.08, 0] });
      for (let f = 0; f < L.floors; f++) for (const s of [-1, 1]) window3(s * 1.65, y0 + 1.45 + f * 2.6, 1.15, 1.1);
      for (let f = 1; f < L.floors; f++) { window3(0, y0 + 1.45 + f * 2.6, 0.9, 1.1); k.add(new THREE.BoxGeometry(w + 0.08, 0.1, 0.2), TRIM, { p: [0, y0 + f * 2.6, zf] }); }
      top = y0 + H;
    } else {
      k.add(prism(w, L.rise, D), L.wall, { p: [0, y0 + H, 0] });
      for (const { g, o } of gable(w, L.rise, D)) k.add(g, L.roof, { ...o, p: [o.p[0], o.p[1] + y0 + H + 0.06, 0] });
      k.add(new THREE.BoxGeometry(0.5, 1.1, 0.5), '#c98f72', { p: [w * 0.27, y0 + H + L.rise * 0.75, -0.4] });
      const wx = w / 2 - 1.05; window3(-wx, y0 + 1.45); window3(wx, y0 + 1.45);
      if (L.rise > 1.6) { k.add(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 20), TRIM, { p: [0, y0 + H + 0.75, zf + 0.04], r: [Math.PI / 2, 0, 0] }); k.add(new THREE.CylinderGeometry(0.25, 0.25, 0.1, 20), '#a9d6f0', { p: [0, y0 + H + 0.75, zf + 0.07], r: [Math.PI / 2, 0, 0] }); }
      if (kind === 'farm') for (const s of [-1, 1]) k.add(new THREE.BoxGeometry(0.1, H, 0.18), TRIM, { p: [s * (w / 2 - 0.05), y0 + H / 2, zf] });
      top = y0 + H + L.rise;
    }
    k.add(roundedBox(DW + 0.7, 0.16, 0.8, 0.05, 8, 5), '#cdbfae', { p: [dx, 0.07, zf + 0.42] }); // doorstep
    for (const s of [-1, 1]) { const bx = s * (w / 2 - 0.45); for (const [ox, r] of [[0, 0.42], [-0.38, 0.32], [0.36, 0.3]]) k.add(blob(r, r * 0.85, r, 10, 8), '#86bb84', { p: [bx + ox, r * 0.7, zf + 0.5], vary: 0.05 }); }
  }
  // door frame + the warm hallway behind it
  for (const s of [-1, 1]) k.add(new THREE.BoxGeometry(0.12, DH + 0.1, 0.22), TRIM, { p: [dx + s * (DW / 2 + 0.05), y0 + DH / 2, zf] });
  k.add(new THREE.BoxGeometry(DW + 0.24, 0.13, 0.24), TRIM, { p: [dx, y0 + DH + 0.05, zf] });
  const hall = kit();
  hall.add(new THREE.BoxGeometry(DW + 0.5, 0.05, 1.7), '#d9a066', { p: [dx, y0 - 0.02, zf - 0.85] });
  hall.add(new THREE.PlaneGeometry(DW + 0.6, DH + 0.3), '#ffdf9e', { p: [dx, y0 + DH / 2, zf - 1.65] });
  for (const s of [-1, 1]) hall.add(new THREE.PlaneGeometry(1.7, DH + 0.3), '#f7c97f', { p: [dx + s * (DW / 2 + 0.24), y0 + DH / 2, zf - 0.85], r: [0, -s * Math.PI / 2, 0] });
  hall.add(new THREE.BoxGeometry(0.46, 0.36, 0.03), '#b5653f', { p: [dx - 0.1, y0 + 1.4, zf - 1.62] }); hall.add(new THREE.BoxGeometry(0.36, 0.26, 0.03), '#a9d6f0', { p: [dx - 0.1, y0 + 1.4, zf - 1.6] });
  // a coat stand with a scarf and a lead, a little table with a lamp, and a runner on the floor: somebody lives here
  const hx = dx - 0.42, tx = dx + 0.42, hz = zf - 1.45;
  hall.add(new THREE.CylinderGeometry(0.018, 0.022, 1.5, 8), '#8a5a3c', { p: [hx, y0 + 0.75, hz] }); hall.add(roundedBox(0.2, 0.62, 0.1, 0.04, 6, 5), '#d9705a', { p: [hx + 0.02, y0 + 1.1, hz + 0.06] }); hall.add(roundedBox(0.07, 0.5, 0.05, 0.02, 6, 5), '#6fa5c9', { p: [hx + 0.14, y0 + 1.18, hz + 0.1] });
  hall.add(roundedBox(0.34, 0.05, 0.26, 0.02, 6, 5), '#9c6740', { p: [tx, y0 + 0.62, hz] }); for (const s of [-1, 1]) hall.add(new THREE.CylinderGeometry(0.018, 0.014, 0.6, 8), '#8a5a3c', { p: [tx + s * 0.13, y0 + 0.3, hz + 0.05] });
  hall.add(new THREE.CylinderGeometry(0.03, 0.045, 0.16, 12), '#5fa39a', { p: [tx, y0 + 0.72, hz] }); hall.add(new THREE.CylinderGeometry(0.07, 0.12, 0.17, 16), '#fff3c4', { p: [tx, y0 + 0.88, hz] });
  hall.add(new THREE.BoxGeometry(DW * 0.66, 0.012, 1.3), '#c9604c', { p: [dx, y0 + 0.008, zf - 0.8] }); hall.add(new THREE.BoxGeometry(DW * 0.5, 0.014, 1.2), '#e79a72', { p: [dx, y0 + 0.009, zf - 0.8] });
  // the lit room behind the key window
  hall.add(new THREE.PlaneGeometry(key.w + 1.4, key.h + 1.2), '#eda24e', { p: [key.x, key.y, zf - 1.3] });
  hall.add(new THREE.BoxGeometry(0.4, 0.3, 0.03), '#e58f6a', { p: [key.x + 0.12, key.y + 0.22, zf - 1.27] });
  const shell = k.mesh(vcMat({ roughness: 0.9 })); shell.name = 'home'; group.add(shell);
  const hallMesh = hall.mesh(new THREE.MeshBasicMaterial({ vertexColors: true }), { cast: false, receive: false }); group.add(hallMesh);
  const glassMat = new THREE.MeshStandardMaterial({ color: '#7f9cc0', roughness: 0.25, emissive: new THREE.Color('#ffc766'), emissiveIntensity: 0 });
  const panes = new THREE.Mesh(glass.geometry(), glassMat); panes.geometry.deleteAttribute('color'); group.add(panes);
  const paneMat = glassMat.clone(); paneMat.transparent = true;
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(key.w, key.h), paneMat); pane.position.set(key.x, key.y, zf + 0.06); group.add(pane);
  // the door: hinged on its left edge, swings inwards
  const dk = kit(); dk.add(roundedBox(DW - 0.02, DH, 0.09, 0.03, 8, 6), L.door, { p: [DW / 2, DH / 2, 0] });
  for (const yy of [0.55, 1.4]) dk.add(roundedBox(DW * 0.62, 0.6, 0.03, 0.02, 6, 4), new THREE.Color(L.door).offsetHSL(0, 0, -0.07), { p: [DW / 2, yy, 0.045] });
  dk.add(blob(0.05, 0.05, 0.05, 10, 8), '#f2c14e', { p: [DW - 0.14, 0.98, 0.09] });
  const hinge = new THREE.Group(); hinge.position.set(dx - DW / 2, y0, zf); hinge.add(dk.mesh(vcMat({ roughness: 0.7 }))); group.add(hinge);
  const out = {
    group, kind, door: { x: dx, y: y0, w: DW, h: DH, z: zf }, win: { ...key, z: zf }, width: w, height: top, panes, glassMat,
    setDoor(u) { hinge.rotation.y = u * 1.75; }, // inwards, against the hallway wall
    setLit(u) { glassMat.emissiveIntensity = u * 1.1; glassMat.color.set('#7f9cc0').lerp(new THREE.Color('#ffe2a0'), u);
      paneMat.color.copy(glassMat.color); paneMat.emissiveIntensity = u * 0.4; paneMat.opacity = 1 - 0.8 * u; },
    dispose() { group.removeFromParent(); disposeTree(group); },
  };
  if (!live) out.setDoor(0);
  return out;
}
