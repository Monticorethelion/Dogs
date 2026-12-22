// The inside of a shop: the keeper behind the counter (top of every shop page) and the little turning stage in an item card.
//   composeCounter({ shop, items, aspect })   shop = 'pantry' | 'boutique' | 'home' | 'sell' (Mags' cart); items = ids on the wall shelf
//       -> { scene, cam, keeper, setMoney(n), update(dt), dispose() }
//   composeStage({ itemId, color, aspect })   the item on a turntable, swaying round to show its sides
//   plankMesh()                               one long shelf board with brackets (host3d.js photographs it once)
// Measured in the keeper's units: a keeper is about 1 tall and stands with y < CY behind the counter.
import { THREE } from '../gfx/gfx.js';
import { kit, roundedBox, blob, cyl, lathe, vcMat, canvasTex, disposeTree } from '../room3d/kit.js';
import { SHOPS } from '../shop/street.js';
import { makeKeeper } from './keepers3d.js';
import { itemMesh, itemView, disposeItem } from './items3d.js';

const CY = 0.32, WOOD = '#b97c45', WOOD_TOP = '#dba66b', WOOD_DARK = '#8f5b31';
const KEEPER = { pantry: 'bramble', boutique: 'clementine', home: 'hazel', sell: 'mags' };
const WAIN = { pantry: '#c7924f', boutique: '#c98099', home: '#7fa3bf', sell: '#b98448' };

// wallpaper in the shop's own colours: checks, stripes, little ovals, or the cart's planks
function wallTex(shop) {
  const s = SHOPS[shop], t = canvasTex(256, 256, (c, w) => {
    c.fillStyle = s.interior; c.fillRect(0, 0, w, w); c.fillStyle = s.interior2;
    if (shop === 'pantry') for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { if ((i + j) % 2) c.fillRect(i * 64, j * 64, 64, 64); }
    else if (shop === 'boutique') for (let i = 0; i < 4; i++) c.fillRect(i * 64, 0, 29, w);
    else if (shop === 'home') for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { c.beginPath(); c.ellipse(i * 64 + 16 + (j % 2) * 32, j * 64 + 32, 13, 8, 0, 0, 7); c.fill(); }
    else for (let j = 0; j < 4; j++) { c.fillStyle = j % 2 ? '#ecd3a8' : '#e6ca9b'; c.fillRect(0, j * 64, w, 64); c.fillStyle = '#c9a674'; c.fillRect(0, j * 64, w, 4); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function plateTex(str, bg) {
  return canvasTex(256, 64, (c, w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 3; c.strokeRect(6, 6, w - 12, h - 12);
    c.font = '800 38px "Baloo 2", "Nunito", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ffffff'; c.fillText(str, w / 2, h / 2 + 3, w - 30);
  });
}

export function composeCounter({ shop = 'pantry', items = [], aspect = 2.7 }) {
  const s = SHOPS[shop], cart = shop === 'sell', scene = new THREE.Scene(), root = new THREE.Group(); scene.add(root);
  scene.background = new THREE.Color(s.interior);
  // the picture is 1.2 units tall; its width follows from the aspect
  const VH = 1.2, VW = VH * aspect, D = 4.2, cam = new THREE.PerspectiveCamera(2 * Math.atan(VH / 2 / D) * 180 / Math.PI, aspect, 0.5, 12);
  cam.position.set(0, 1.0, D); cam.lookAt(0, 0.66, 0); cam.updateMatrixWorld(true);
  const px = x => (x / 540 - 0.5) * VW;            // from the page's 540-wide layout to world x
  scene.add(new THREE.HemisphereLight('#fff8ee', '#e6bd97', 2.3));
  const key = new THREE.DirectionalLight('#fff0d8', 2.2); key.position.set(-1.6, 3.2, 3.4); key.castShadow = true; key.shadow.mapSize.set(1024, 512); key.shadow.radius = 4; key.shadow.normalBias = 0.02; key.shadow.bias = -0.0006;
  Object.assign(key.shadow.camera, { left: -2.1, right: 2.1, top: 1.5, bottom: -0.9, near: 0.5, far: 9 }); key.target.position.set(0, 0.5, 0); scene.add(key, key.target);

  // wall and its lower panelling
  const wt = wallTex(shop); wt.repeat.set(VW * 1.4 / 0.85, 2.4 / 0.85);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(VW * 1.4, 2.4), new THREE.MeshStandardMaterial({ map: wt, roughness: 1, emissive: '#ffffff', emissiveMap: wt, emissiveIntensity: 0.22 })); wall.position.set(0, 0.9, -0.62); wall.receiveShadow = !cart; root.add(wall);
  const k = kit();
  k.add(roundedBox(VW * 1.4, 0.05, 0.05, 0.015, 6, 4), WAIN[shop], { p: [0, 0.4, -0.6] });
  // the counter: a thick top with a rounded lip over boarded fronts
  k.add(roundedBox(VW * 1.3, 0.07, 0.5, 0.03, 8, 6), WOOD_TOP, { p: [0, CY - 0.035, 0.42] });
  k.add(roundedBox(VW * 1.3, 0.05, 0.04, 0.015, 6, 4), WOOD_DARK, { p: [0, CY - 0.09, 0.62] });
  for (let i = -9; i <= 9; i++) k.add(roundedBox(0.275, 0.6, 0.05, 0.02, 6, 4), i % 2 ? WOOD : '#b0743e', { p: [i * 0.28, CY - 0.4, 0.6] });
  // shelf on the wall, right of the keeper, with its brackets
  const sx0 = px(cart ? 262 : 288), sx1 = px(534), sy = 0.46, sw = sx1 - sx0;
  k.add(roundedBox(sw, 0.045, 0.3, 0.018, 8, 5), WOOD, { p: [(sx0 + sx1) / 2, sy, -0.45] });
  for (const u of [0.12, 0.88]) k.add(roundedBox(0.04, 0.13, 0.2, 0.015, 6, 4), WOOD_DARK, { p: [sx0 + sw * u, sy - 0.08, -0.5] });
  if (cart) {
    // the edge of the big umbrella, in scallops
    const n = 11, w = VW * 1.24 / n;
    for (let i = 0; i < n; i++) k.add(new THREE.CylinderGeometry(w * 0.5, w * 0.5, 0.05, 20, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2), i % 2 ? '#fff6ea' : '#e2a33b', { p: [(i - (n - 1) / 2) * w, 1.17, 0.5] });
    k.add(roundedBox(VW * 1.3, 0.09, 0.09, 0.03, 6, 5), '#c98b2e', { p: [0, 1.2, 0.5] });
  } else {
    // a string of little pennants under the ceiling
    const C = [s.awning[0], '#ffd97a', '#fff6ea'];
    for (let i = 0; i < 17; i++) { const x = (i - 8) * VW / 15, u = ((i + 0.5) % 8.5) / 8.5, y = 1.33 - Math.sin(u * Math.PI) * 0.07; k.add(new THREE.ConeGeometry(0.062, 0.13, 3, 1).rotateX(Math.PI), C[i % 3], { p: [x, y - 0.065, -0.5], s: [1, 1, 0.18] }); }
  }
  // the till: body, sloped keys, a paper slip
  const tx = px(cart ? 214 : 226), TZ = 0.4;
  if (!cart) {
    k.add(roundedBox(0.36, 0.2, 0.26, 0.035, 10, 7), '#e2a33b', { p: [tx, CY + 0.1, TZ] }); k.add(roundedBox(0.36, 0.12, 0.12, 0.03, 8, 6), '#f0b954', { p: [tx, CY + 0.24, TZ - 0.07] });
    k.add(roundedBox(0.32, 0.145, 0.09, 0.025, 8, 6), '#c4842a', { p: [tx, CY + 0.355, TZ - 0.06] });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) k.add(roundedBox(0.052, 0.045, 0.03, 0.012, 6, 5), i === 3 ? '#f27f62' : '#fff6ea', { p: [tx - 0.111 + i * 0.074, CY + 0.075 + j * 0.065, TZ + 0.13] });
  } else {
    // Mags keeps a dish of curios and a brass bell instead
    k.add(lathe([[0, 0], [0.1, 0], [0.15, 0.05], [0.165, 0.055], [0.12, 0.014], [0, 0.012]], 26), '#9b4a72', { p: [tx, CY, TZ] });
    for (const [x, z, c, r] of [[-0.05, 0.02, '#86c9b0', 0.034], [0.04, 0.03, '#e05d5d', 0.03], [0.0, -0.04, '#f2c14e', 0.036], [0.07, -0.03, '#8aa6e6', 0.028]]) k.add(blob(r, r * 0.8, r, 12, 9), c, { p: [tx + x, CY + 0.045, TZ + z] });
  }
  const bx = px(462); k.add(lathe([[0, 0.075], [0.03, 0.072], [0.058, 0.045], [0.066, 0.014], [0.08, 0.008], [0.08, 0], [0, 0]], 24), '#f2c14e', { p: [bx, CY, 0.44] }); k.add(blob(0.013, 0.013, 0.013, 8, 6), '#fff1c4', { p: [bx, CY + 0.084, 0.44] });
  root.add(k.mesh(vcMat({ roughness: 0.7 })));

  // the name plate, standing on the counter in front of the keeper
  const nt = plateTex(s.keeperName || 'Mags', s.sign || '#a8662c'), plate = new THREE.Mesh(roundedBox(0.44, 0.115, 0.03, 0.012, 6, 4), new THREE.MeshStandardMaterial({ color: '#8a5230', roughness: 0.7 }));
  plate.position.set(px(112), CY + 0.052, 0.56); plate.rotation.x = -0.12; const face = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.097), new THREE.MeshStandardMaterial({ map: nt, roughness: 0.7 })); face.position.z = 0.0165; plate.add(face); root.add(plate);

  // the till's little green display
  let money = null, dc = null, dt3 = null;
  if (!cart) {
    dc = document.createElement('canvas'); dc.width = 128; dc.height = 48; dt3 = new THREE.CanvasTexture(dc); dt3.colorSpace = THREE.SRGBColorSpace;
    const d = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.1), new THREE.MeshBasicMaterial({ map: dt3, toneMapped: false })); d.position.set(tx, CY + 0.357, TZ - 0.0135); root.add(d);
  }
  // goods on the shelf
  const goods = items.slice(0, 5).map((id, i, a) => { const g = itemMesh(id), v = itemView(id), sz = 0.23; g.scale.setScalar(sz); g.rotation.y = v.yaw; g.position.set(sx0 + sw * (i + 0.5) / a.length, sy + 0.023, -0.43); if (v.pitch > 0.5) { g.rotation.x = 0.75; g.position.y += 0.07; } g.traverse(o => { if (o.isMesh) o.castShadow = true; }); root.add(g); return g; });

  const keeper = makeKeeper(KEEPER[shop]); keeper.root.position.set(px(112), 0, 0); keeper.root.scale.setScalar(cart ? 1 : 0.97); keeper.root.rotation.y = 0.12; scene.add(keeper.root);
  let look = 0, t = 0;
  const pic = {
    scene, cam, keeper,
    setMoney(n) {
      if (!dc || n === money) return; money = n; const c = dc.getContext('2d'); c.fillStyle = '#2c3a33'; c.fillRect(0, 0, 128, 48); c.font = '900 34px "Nunito", system-ui, sans-serif'; c.textAlign = 'right'; c.textBaseline = 'middle'; c.fillStyle = '#9cf5b0'; c.fillText(String(n).slice(-6), 118, 26); dt3.needsUpdate = true;
    },
    // mostly at you, now and then along the shelf
    update(dt) { t += dt; const c = t % 11; look = c > 7.6 && c < 9.4 ? 0.55 : -0.02; keeper.setLook(look); keeper.update(dt); },
    dispose() { keeper.dispose(); for (const g of goods) disposeItem(g); wt.dispose(); nt.dispose(); if (dt3) dt3.dispose(); disposeTree(root); key.dispose(); scene.clear(); },
  };
  pic.setMoney(0); pic.update(1 / 30); return pic;
}

export function composeStage({ itemId, color = '#ecd0a8', aspect = 1.5 }) {
  const scene = new THREE.Scene(), root = new THREE.Group(), cam = new THREE.PerspectiveCamera(22, aspect, 0.1, 30); scene.add(root);
  const bg = canvasTex(512, 360, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h * 0.45, 8, w / 2, h * 0.45, w * 0.62); g.addColorStop(0, '#fffaf0'); g.addColorStop(1, color); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.translate(w / 2, h * 0.45); c.fillStyle = 'rgba(255,255,255,0.3)'; for (let i = 0; i < 12; i++) { c.rotate(Math.PI / 6); c.beginPath(); c.moveTo(0, 0); c.lineTo(w, -44); c.lineTo(w, 44); c.closePath(); c.fill(); }
  });
  scene.background = bg;
  scene.add(new THREE.HemisphereLight('#fffaf2', '#dcb48c', 1.45));
  const key = new THREE.DirectionalLight('#fff2de', 2.2); key.position.set(-1.4, 3.4, 2.4); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.normalBias = 0.015; key.shadow.bias = -0.0005; Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 1.3, bottom: -1.1, near: 0.5, far: 7 }); scene.add(key);
  const rim = new THREE.DirectionalLight('#ffe3f0', 1.1); rim.position.set(2, 1.6, -2.4); scene.add(rim);
  const k = kit(); k.add(cyl(0.8, 0.84, 0.1, 56), '#c98b55', { p: [0, -0.05, 0] }); k.add(cyl(0.77, 0.77, 0.02, 56), '#eabd85', { p: [0, -0.004, 0] }); k.add(new THREE.TorusGeometry(0.785, 0.02, 8, 64).rotateX(Math.PI / 2), '#f0c893', { p: [0, 0, 0] });
  k.add(cyl(0.62, 0.7, 0.09, 40), WOOD_DARK, { p: [0, -0.14, 0] }); root.add(k.mesh(vcMat({ roughness: 0.6 })));
  const turn = new THREE.Group(), g = itemMesh(itemId), v = itemView(itemId); g.position.y = 0.008; g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); turn.add(g); root.add(turn);
  const top = new THREE.Box3().setFromObject(g).max.y, pitch = Math.max(0.24, Math.min(0.62, v.pitch)), mid = top * 0.42 - 0.09, dist = 4.9;
  cam.position.set(0, mid + Math.sin(pitch) * dist, Math.cos(pitch) * dist); cam.lookAt(0, mid, 0); cam.updateMatrixWorld(true);
  let t = 0;
  const pic = {
    scene, cam,
    update(dt) { t += dt; const u = 1 - Math.pow(1 - Math.min(1, t / 0.7), 3); turn.rotation.y = v.yaw + Math.sin(t * 0.8) * 0.75 - (1 - u) * 3.2; turn.position.y = (1 - u) * 0.35; },
    dispose() { disposeItem(g); disposeTree(root); bg.dispose(); key.dispose(); scene.clear(); },
  };
  pic.update(1 / 30); return pic;
}

// one shelf board, 1 wide, as thick as the grid draws it
export function plankMesh() {
  const k = kit(), g = new THREE.Group();
  k.add(roundedBox(1, 0.022, 0.09, 0.008, 10, 6), '#cf935a', { p: [0, 0, 0] }); for (const [x, w] of [[-0.31, 0.2], [0.06, 0.3], [0.33, 0.16]]) k.add(roundedBox(w, 0.002, 0.004, 0.0008, 4, 3), '#b97c45', { p: [x, 0.0112, 0.012 + x * 0.05] });
  for (const s of [-1, 1]) { k.add(roundedBox(0.02, 0.03, 0.05, 0.007, 6, 4), '#8f5b31', { p: [s * 0.44, -0.02, 0.005] }); k.add(blob(0.0045, 0.0045, 0.003, 8, 6), '#f2c14e', { p: [s * 0.44, -0.02, 0.031] }); }
  g.add(k.mesh(vcMat({ roughness: 0.75 }))); return g;
}
