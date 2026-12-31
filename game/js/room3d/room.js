// The cosy 3D room: a toy-like diorama on a rounded plinth. Back and side walls with the shop decor
// (wallpaper, floor, rug, bed), a window whose sky follows the real clock, curtains, a floor lamp,
// plants, shelf, clock, bunting, toy basket and the dining mat with food and water bowls.
// Walls between the camera and the room fold down to low stubs (dollhouse cutaway).
//
//   const room = buildRoom(decor, { toys })      room.group -> add to the scene
//   room.update(dt, now, camera, { closeup })    sky, sun/lamp by hour, wall cutaways (closeup: hide the stubs too), clock hands
//   room.setDecor(decor)  room.setToys(ids)      rebuild the parts that changed
//   room.setBowls(food01, water01, foodColor)    bowl fill levels
//   room.dispose()
import { THREE } from '../gfx/gfx.js';
import { DECOR, hourOf, daylight } from '../room.js';
import { ROOM, HX, HZ, WALL_H } from './layout.js';
import { kit, vcMat, roundedBox, blob, lathe, cyl, canvasTex, disposeTree } from './kit.js';
import { wallpaperTex, floorTex, rugTex, paintSky, pictureTex, glowTex } from './textures.js';
import { toyMesh } from './props.js';
import { TAU } from '../maths.js';

const pick = (slot, id, def) => DECOR[slot][id] || DECOR[slot][def];

export function buildRoom(decor = {}, { toys = [] } = {}) {
  const group = new THREE.Group(); group.name = 'room';
  const room = { group, decor: {}, walls: [], toysKey: null };
  const shared = vcMat();

  // ------------------------------------------------------------ lights
  const hemi = new THREE.HemisphereLight('#fff1dc', '#c79a74', 1.5);
  const sun = new THREE.DirectionalLight('#fff0d6', 2.0);
  sun.position.set(2.9, 5.6, 3.9); sun.target.position.set(0, 0, -0.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -3.2, right: 3.2, top: 3.0, bottom: -3.0, near: 0.5, far: 14 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025; sun.shadow.radius = 3;
  const lamp = new THREE.PointLight('#ffc98a', 2, 7.5, 1.5);
  lamp.position.set(ROOM.lamp.x + 0.05, 1.28, ROOM.lamp.z + 0.05);
  group.add(hemi, sun, sun.target, lamp);
  room.lights = { hemi, sun, lamp };

  // ------------------------------------------------------------ plinth + floor
  const base = kit();
  base.add(roundedBox(HX * 2 + 0.34, 0.26, HZ * 2 + 0.34, 0.1), '#e3b98f', { p: [0, -0.13, 0] });
  base.add(roundedBox(HX * 2 + 0.42, 0.08, HZ * 2 + 0.42, 0.04), '#c98f62', { p: [0, -0.27, 0] });
  const plinth = base.mesh(shared, { cast: false, receive: true }); group.add(plinth);

  const floorGeo = new THREE.PlaneGeometry(HX * 2, HZ * 2); floorGeo.rotateX(-Math.PI / 2);
  { const uv = floorGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * HX * 2 / 1.2, uv.getY(i) * HZ * 2 / 1.2); }
  const floor = new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial({ roughness: 0.75 }));
  floor.receiveShadow = true; floor.name = 'floor'; floor.position.y = 0.001;
  group.add(floor); room.floor = floor;

  // ------------------------------------------------------------ walls
  const wallMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  room.wallMat = wallMat;
  const W2 = HX * 2, D2 = HZ * 2, win = ROOM.window;
  function wallUV(g) { const uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 0.6, p.getY(i) / 0.6); }
  function makeWall(name, len, { hole = null, pos, rotY, normal, mounted }) {
    const g = new THREE.Group(); g.name = 'wall_' + name;
    g.position.set(pos[0], 0, pos[2]); g.rotation.y = rotY;
    // low stub that stays when the wall folds away
    const stub = kit();
    stub.add(roundedBox(len + 0.1, 0.16, 0.1, 0.035), '#f4e3cf', { p: [0, 0.08, -0.05] });
    stub.add(roundedBox(len + 0.02, 0.1, 0.03, 0.012), '#fffaf2', { p: [0, 0.05, 0.005] });
    const stubM = stub.mesh(shared, { cast: false }); g.add(stubM);
    const upper = new THREE.Group(); g.add(upper);
    let wg;
    if (hole) {
      const s = new THREE.Shape(); s.moveTo(-len / 2, 0); s.lineTo(len / 2, 0); s.lineTo(len / 2, WALL_H); s.lineTo(-len / 2, WALL_H); s.closePath();
      const hp = new THREE.Path(); hp.moveTo(hole.x - hole.w / 2, hole.y - hole.h / 2); hp.lineTo(hole.x - hole.w / 2, hole.y + hole.h / 2); hp.lineTo(hole.x + hole.w / 2, hole.y + hole.h / 2); hp.lineTo(hole.x + hole.w / 2, hole.y - hole.h / 2); hp.closePath();
      s.holes.push(hp); wg = new THREE.ShapeGeometry(s);
    } else { wg = new THREE.PlaneGeometry(len, WALL_H); wg.translate(0, WALL_H / 2, 0); }
    wallUV(wg);
    const paper = new THREE.Mesh(wg, wallMat); paper.receiveShadow = true; upper.add(paper);
    const trim = kit();
    trim.add(roundedBox(len + 0.1, 0.07, 0.12, 0.03), '#fffaf2', { p: [0, WALL_H + 0.02, -0.05] });            // top cap
    trim.add(roundedBox(len, 0.12, 0.035, 0.015), '#fffaf2', { p: [0, 0.06, 0.012] });                         // skirting board
    trim.add(roundedBox(len, 0.035, 0.025, 0.012), '#fffaf2', { p: [0, 0.92, 0.01] });                         // dado rail
    if (mounted) mounted(trim, upper);
    const trimM = trim.mesh(shared, { cast: false }); upper.add(trimM);
    group.add(g);
    const w = { name, g, upper, trim: trimM, stub: stubM, normal: new THREE.Vector3(...normal), point: new THREE.Vector3(pos[0], 0, pos[2]), k: 1, kids: upper.children.filter(c => c !== paper && c !== trimM) };
    room.walls.push(w);
    return w;
  }

  // back wall: window, curtains, clock, bunting
  const curtainMat = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide });
  room.curtainMat = curtainMat;
  const back = makeWall('back', W2, {
    hole: win, pos: [0, 0, -HZ], rotY: 0, normal: [0, 0, 1],
    mounted(k, upper) {
      const x = win.x, y = win.y, w = win.w, h = win.h, fc = '#fffaf2';
      for (const sx of [-1, 1]) k.add(roundedBox(0.07, h + 0.1, 0.16, 0.025), fc, { p: [x + sx * (w / 2 + 0.01), y, 0.01] });
      for (const sy of [-1, 1]) k.add(roundedBox(w + 0.1, 0.07, 0.16, 0.025), fc, { p: [x, y + sy * (h / 2 + 0.01), 0.01] });
      k.add(roundedBox(0.035, h, 0.05, 0.012), fc, { p: [x, y, -0.03] });
      k.add(roundedBox(w, 0.035, 0.05, 0.012), fc, { p: [x, y + 0.05, -0.03] });
      k.add(roundedBox(w + 0.3, 0.05, 0.2, 0.02), '#f6e6d2', { p: [x, y - h / 2 - 0.06, 0.06] });            // sill
      // a little pot of flowers on the sill
      k.add(lathe([[0, 0], [0.05, 0], [0.065, 0.08], [0.07, 0.085], [0, 0.085]], 14), '#ef8a6a', { p: [x + w * 0.32, y - h / 2 - 0.035, 0.07] });
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; k.add(blob(0.03, 0.03, 0.03, 8, 6), ['#f4a7b9', '#ffd97a', '#ffffff'][i % 3], { p: [x + w * 0.32 + Math.cos(a) * 0.04, y - h / 2 + 0.09 + (i % 2) * 0.03, 0.07 + Math.sin(a) * 0.04] }); }
      k.add(blob(0.06, 0.04, 0.06, 8, 6), '#6fae6a', { p: [x + w * 0.32, y - h / 2 + 0.06, 0.07] });
      // curtain rod
      k.add(cyl(0.015, 0.015, w + 0.84, 10).rotateZ(Math.PI / 2), '#b57d4a', { p: [x, y + h / 2 + 0.16, 0.1] });
      for (const sx of [-1, 1]) k.add(blob(0.035, 0.035, 0.035, 10, 8), '#b57d4a', { p: [x + sx * (w / 2 + 0.43), y + h / 2 + 0.16, 0.1] });
      // bunting garland
      const cols = ['#ef8a6a', '#ffd97a', '#9cc5a1', '#a9d6f0', '#f4a7b9'];
      for (let i = 0; i < 21; i++) {
        const u = i / 20, bx = -W2 / 2 + 0.2 + u * (W2 - 0.4), by = WALL_H - 0.16 - Math.sin(u * Math.PI) * 0.16;
        const tri = new THREE.ConeGeometry(0.045, 0.1, 3); tri.rotateX(Math.PI); tri.scale(1, 1, 0.25);
        k.add(tri, cols[i % 5], { p: [bx, by - 0.05, 0.03] });
      }
      // dog-face clock (hands are separate meshes)
      const cx = 1.62, cy = 1.72;
      k.add(cyl(0.16, 0.16, 0.04, 28).rotateX(Math.PI / 2), '#ef8a6a', { p: [cx, cy, 0.03] });
      k.add(cyl(0.135, 0.135, 0.02, 28).rotateX(Math.PI / 2), '#fff6ea', { p: [cx, cy, 0.05] });
      for (const sx of [-1, 1]) k.add(blob(0.06, 0.12, 0.03, 10, 8), '#8a5a39', { p: [cx + sx * 0.16, cy + 0.05, 0.04], r: [0, 0, sx * 0.5] });
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; k.add(blob(0.01, 0.01, 0.006, 6, 4), '#5a3d31', { p: [cx + Math.cos(a) * 0.11, cy + Math.sin(a) * 0.11, 0.062] }); }
      k.add(blob(0.022, 0.016, 0.01, 8, 6), '#3b2a22', { p: [cx, cy - 0.06, 0.062] });
      const handMat = new THREE.MeshStandardMaterial({ color: '#3b2a22', roughness: 0.6 });
      const hg = roundedBox(0.016, 0.07, 0.008, 0.004); hg.translate(0, 0.03, 0);
      const mg = roundedBox(0.012, 0.105, 0.008, 0.004); mg.translate(0, 0.045, 0);
      room.hourHand = new THREE.Mesh(hg, handMat); room.minHand = new THREE.Mesh(mg, handMat);
      room.hourHand.position.set(cx, cy, 0.068); room.minHand.position.set(cx, cy, 0.074);
      upper.add(room.hourHand, room.minHand);
      // curtains: soft wavy drapes, tied back
      for (const sx of [-1, 1]) {
        const cg = new THREE.PlaneGeometry(0.42, h + 0.42, 12, 8), p = cg.attributes.position;
        for (let i = 0; i < p.count; i++) { const px = p.getX(i), py = p.getY(i), v = (py + (h + 0.42) / 2) / (h + 0.42); const pinch = 1 - 0.45 * Math.exp(-Math.pow((v - 0.38) / 0.12, 2)); p.setXYZ(i, px * pinch + sx * 0.02 * (1 - pinch), py, Math.sin(px * 40 + 1) * 0.018 + 0.02); }
        cg.computeVertexNormals();
        const cm = new THREE.Mesh(cg, curtainMat); cm.position.set(x + sx * (w / 2 + 0.2), y - 0.04, 0.09); cm.castShadow = false;
        upper.add(cm);
      }
    },
  });
  // the sky behind the window
  const skyCanvas = document.createElement('canvas'); skyCanvas.width = 256; skyCanvas.height = 256;
  const skyTex = new THREE.CanvasTexture(skyCanvas); skyTex.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(win.w + 0.9, win.h + 0.7), new THREE.MeshBasicMaterial({ map: skyTex, toneMapped: false }));
  sky.position.set(win.x, win.y, -0.35); back.upper.add(sky); back.kids.push(sky);
  room.sky = { canvas: skyCanvas, tex: skyTex, hour: -1 };

  // left wall: shelf with books, a little cactus, a framed dog painting
  const picMats = [];
  const framed = (upper, k, kind, x, y, w, h) => {
    k.add(roundedBox(w + 0.06, h + 0.06, 0.03, 0.012), '#c98b55', { p: [x, y, 0.015] });
    const m = new THREE.MeshStandardMaterial({ map: pictureTex(kind), roughness: 0.8 }); picMats.push(m);
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); pic.position.set(x, y, 0.032); upper.add(pic);
  };
  makeWall('left', D2, {
    pos: [-HX, 0, 0], rotY: Math.PI / 2, normal: [1, 0, 0],
    mounted(k, upper) {
      // (local x runs from front (-) to back (+) along the left wall)
      const sx = 0.95, sy = 1.35;
      k.add(roundedBox(0.7, 0.035, 0.2, 0.012), '#d39d65', { p: [sx, sy, 0.1] });
      for (const bx of [-0.25, 0.25]) k.add(roundedBox(0.03, 0.12, 0.12, 0.01), '#b57d4a', { p: [sx + bx, sy - 0.07, 0.07] });
      const books = [['#ef8a6a', 0.17], ['#9cc5a1', 0.2], ['#ffd97a', 0.16], ['#a9d6f0', 0.19], ['#c7b6e8', 0.15]];
      books.forEach(([c, h], i) => k.add(roundedBox(0.04, h, 0.14, 0.008), c, { p: [sx - 0.26 + i * 0.045, sy + 0.018 + h / 2, 0.1], r: [0, 0, i === 4 ? -0.3 : 0] }));
      k.add(lathe([[0, 0], [0.045, 0], [0.055, 0.07], [0, 0.07]], 12), '#f4a7b9', { p: [sx + 0.12, sy + 0.018, 0.1] });
      k.add(blob(0.03, 0.06, 0.03, 8, 6), '#7fb279', { p: [sx + 0.12, sy + 0.12, 0.1] });
      k.add(blob(0.012, 0.03, 0.012, 6, 4), '#7fb279', { p: [sx + 0.15, sy + 0.12, 0.1], r: [0, 0, -0.8] });
      k.add(blob(0.04, 0.04, 0.04, 10, 8), '#f2c14e', { p: [sx + 0.25, sy + 0.058, 0.1] });                     // a trophy ball
      framed(upper, k, 'dog', sx, 1.86, 0.36, 0.44);
      framed(upper, k, 'paw', -0.35, 1.5, 0.3, 0.37);
      framed(upper, k, 'heart', -0.8, 1.66, 0.22, 0.27);
    },
  });
  makeWall('right', D2, {
    pos: [HX, 0, 0], rotY: -Math.PI / 2, normal: [-1, 0, 0],
    mounted(k, upper) {
      framed(upper, k, 'heart', -0.5, 1.6, 0.36, 0.44);
      framed(upper, k, 'dog', -1.05, 1.5, 0.26, 0.32);
      // a hook with a leash hanging, ready for walks
      k.add(roundedBox(0.16, 0.05, 0.03, 0.012), '#b57d4a', { p: [0.95, 1.3, 0.015] });
      k.add(cyl(0.008, 0.008, 0.05, 8).rotateX(Math.PI / 2), '#e6c27a', { p: [0.95, 1.3, 0.04] });
      const leash = new THREE.TorusGeometry(0.09, 0.009, 6, 24, Math.PI * 1.6); leash.rotateZ(Math.PI * 1.2);
      k.add(leash, '#e05d5d', { p: [0.95, 1.2, 0.05] });
      k.add(cyl(0.009, 0.009, 0.3, 6), '#e05d5d', { p: [0.92, 1.04, 0.05] });
    },
  });
  makeWall('front', W2, { pos: [0, 0, HZ], rotY: Math.PI, normal: [0, 0, -1] });

  // ------------------------------------------------------------ furniture (merged, one draw call)
  const f = kit();
  // floor lamp
  { const L = ROOM.lamp;
    f.add(cyl(0.13, 0.15, 0.04, 20), '#b57d4a', { p: [L.x, 0.02, L.z] });
    f.add(cyl(0.015, 0.015, 1.2, 8), '#b57d4a', { p: [L.x, 0.62, L.z] });
    f.add(blob(0.03, 0.03, 0.03, 8, 6), '#e6c27a', { p: [L.x, 1.22, L.z] }); }
  // big leafy plant by the window
  { const P = ROOM.plant, first = f.parts.length, S = P.r / 0.2; // modelled at r = 0.2, scaled to its floor spot
    f.add(lathe([[0, 0], [0.13, 0], [0.17, 0.3], [0.19, 0.32], [0.18, 0.34], [0, 0.34]], 18), '#e08a5f', { p: [P.x, 0, P.z] });
    f.add(cyl(0.16, 0.16, 0.02, 16), '#6a4630', { p: [P.x, 0.33, P.z] });
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * TAU + 0.3, up = 0.55 + (i % 3) * 0.17, out = 0.12 + (i % 2) * 0.06;
      f.add(cyl(0.008, 0.01, up, 5), '#5f9a6a', { p: [P.x + Math.cos(a) * out * 0.4, 0.34 + up / 2, P.z + Math.sin(a) * out * 0.4], r: [Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25] });
      f.add(blob(0.15, 0.022, 0.09, 12, 6), i % 2 ? '#6fae6a' : '#5f9a6a', { p: [P.x + Math.cos(a) * (out + 0.1), 0.34 + up, P.z + Math.sin(a) * (out + 0.1)], r: [0, -a, 0.45], order: 'YXZ', vary: 0.05 });
    }
    const grow = new THREE.Matrix4().makeTranslation(P.x, 0, P.z).scale(new THREE.Vector3(S, S, S)).multiply(new THREE.Matrix4().makeTranslation(-P.x, 0, -P.z));
    for (const g of f.parts.slice(first)) g.applyMatrix4(grow); }
  // dining mat + bowls (contents are separate meshes)
  { const fo = ROOM.food, wa = ROOM.water, mx = (fo.x + wa.x) / 2, mz = (fo.z + wa.z) / 2, ml = Math.abs(wa.z - fo.z) + 0.42;
    f.add(roundedBox(0.42, 0.012, ml, 0.006), '#9cc5a1', { p: [mx, 0.006, mz] });
    f.add(roundedBox(0.36, 0.014, ml - 0.06, 0.006), '#cfe8d0', { p: [mx, 0.008, mz] });
    const prof = [[0, 0], [0.095, 0], [0.12, 0.012], [0.135, 0.06], [0.128, 0.07], [0.11, 0.035], [0.0, 0.028]];
    f.add(lathe(prof, 26), '#ef8a6a', { p: [fo.x, 0.014, fo.z] });
    f.add(lathe(prof, 26), '#6fa9d6', { p: [wa.x, 0.014, wa.z] });
  }
  // toy basket (wicker)
  { const B = ROOM.basket;
    const wk = lathe([[0, 0.01], [0.19, 0], [0.22, 0.02], [0.25, 0.2], [0.27, 0.215], [0.255, 0.225], [0.23, 0.205], [0.2, 0.035], [0, 0.03]], 28);
    f.add(wk, '#c99a5b', { p: [B.x, 0, B.z], vary: 0.12 });
    for (let i = 0; i < 4; i++) f.add(new THREE.TorusGeometry(0.2 + i * 0.016, 0.008, 5, 28).rotateX(Math.PI / 2), '#a87a42', { p: [B.x, 0.045 + i * 0.045, B.z] });
    f.add(blob(0.05, 0.045, 0.02, 10, 8), '#ef8a6a', { p: [B.x - 0.02, 0.12, B.z + 0.245], r: [0, 0, 0] }); }
  // floor cushions (extra nap spots, so dogs never pile up on one bed)
  ROOM.cushions.forEach((C, i) => {
    const [ca, cb] = i ? ['#f2c14e', '#ffe7a6'] : ['#9cc5a1', '#d8eed6'];
    f.add(blob(C.r, 0.055, C.r * 0.92, 18, 9), ca, { p: [C.x, 0.05, C.z], vary: 0.04 });
    f.add(blob(C.r * 0.78, 0.03, C.r * 0.7, 16, 8), cb, { p: [C.x, 0.085, C.z] });
    f.add(new THREE.TorusGeometry(C.r * 0.98, 0.012, 5, 30).rotateX(Math.PI / 2), cb, { p: [C.x, 0.05, C.z], s: [1, 1, 0.92] });
    for (const a of [0.8, 2.4, 3.9, 5.5]) f.add(blob(0.03, 0.02, 0.03, 6, 4), ca, { p: [C.x + Math.cos(a) * C.r * 1.02, 0.05, C.z + Math.sin(a) * C.r * 0.94] });
  });
  // the side table on the right wall: wooden top, a vase of flowers (its skirted cloth is a separate double-sided mesh)
  { const T = ROOM.table;
    f.add(cyl(T.r + 0.03, T.r + 0.03, 0.03, 26), '#c8935e', { p: [T.x, T.h + 0.015, T.z] });
    f.add(lathe([[0, 0], [0.04, 0], [0.055, 0.05], [0.03, 0.11], [0.035, 0.13], [0, 0.13]], 14), '#8fd0f2', { p: [T.x + 0.05, T.h + 0.03, T.z - 0.05] });
    for (let i = 0; i < 3; i++) { const a = i * 2.1;
      f.add(cyl(0.004, 0.004, 0.14, 4), '#5f9a6a', { p: [T.x + 0.05 + Math.cos(a) * 0.02, T.h + 0.22, T.z - 0.05 + Math.sin(a) * 0.02], r: [Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2] });
      f.add(blob(0.028, 0.02, 0.028, 8, 6), ['#ef8a6a', '#ffd97a', '#f4a7b9'][i], { p: [T.x + 0.05 + Math.cos(a) * 0.04, T.h + 0.3, T.z - 0.05 + Math.sin(a) * 0.04] }); }
    f.add(roundedBox(0.12, 0.012, 0.09, 0.005), '#fff6ea', { p: [T.x - 0.1, T.h + 0.036, T.z + 0.08], r: [0, 0.4, 0] }); }
  const furniture = f.mesh(shared); furniture.name = 'furniture'; group.add(furniture);
  { // tablecloth: a skirt down to the floor, open at the front (a cosy hidey hole), lace hem, tie-back bows
    const T = ROOM.table, ck = kit(), gap = 0.62;
    const skirt = new THREE.LatheGeometry([[T.r + 0.04, T.h + 0.03], [T.r + 0.06, T.h - 0.04], [T.r + 0.075, T.h * 0.5], [T.r + 0.09, 0.012], [T.r + 0.08, 0.0]].map(([r, y]) => new THREE.Vector2(r, y)), 64, gap, TAU - gap * 2);
    { // soft folds that deepen toward the hem
      const P = skirt.attributes.position;
      for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ph = Math.atan2(x, z), k = 1 + 0.05 * Math.sin(ph * 18) * (1 - y / T.h); P.setXYZ(i, x * k, y, z * k); }
      skirt.computeVertexNormals();
    }
    ck.add(skirt, '#ffffff');
    ck.add(new THREE.CylinderGeometry(T.r + 0.045, T.r + 0.045, 0.012, 34), '#ffffff', { p: [0, T.h + 0.036, 0] });
    ck.add(new THREE.TorusGeometry(T.r + 0.088, 0.01, 5, 34, TAU - gap * 2).rotateX(Math.PI / 2).rotateY(-(Math.PI / 2 + gap)), '#fff6ea', { p: [0, 0.03, 0] });
    for (const sx of [-1, 1]) { const a = sx * gap; ck.add(blob(0.03, 0.022, 0.016, 8, 6), '#ef8a6a', { p: [Math.sin(a) * (T.r + 0.08), T.h * 0.55, Math.cos(a) * (T.r + 0.08)], r: [0, a, 0] }); }
    ck.add(new THREE.CircleGeometry(T.r + 0.06, 24).rotateX(-Math.PI / 2), '#6b4a3c', { p: [0, 0.004, 0] }); // shade on the floor inside
    const gingham = canvasTex(64, 64, (c, w, h) => { // cream and coral gingham
      c.fillStyle = '#fff3df'; c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(239,138,106,0.45)'; c.fillRect(0, 0, w / 2, h); c.fillRect(0, 0, w, h / 2);
      c.fillStyle = 'rgba(239,138,106,0.35)'; c.fillRect(0, 0, w / 2, h / 2);
    }, { repeat: true });
    gingham.repeat.set(14, 3);
    const cloth = ck.mesh(vcMat({ map: gingham, side: THREE.DoubleSide, roughness: 0.95, emissive: '#5a3a28', emissiveIntensity: 0.3 }), { cast: true, receive: true });
    cloth.position.set(T.x, 0, T.z); cloth.name = 'tablecloth'; group.add(cloth); room.cloth = cloth;
  }


  // lamp shade glows at night
  const shadeMat = new THREE.MeshStandardMaterial({ color: '#fbe3c4', emissive: '#ffb866', emissiveIntensity: 0.2, roughness: 0.8, side: THREE.DoubleSide });
  const shade = new THREE.Mesh(cyl(0.11, 0.2, 0.26, 24, true), shadeMat); shade.position.set(ROOM.lamp.x, 1.3, ROOM.lamp.z); shade.castShadow = true;
  group.add(shade); room.shade = shade;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('rgba(255,214,150,1)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }));
  halo.scale.set(1.1, 1.1, 1); halo.position.copy(shade.position); group.add(halo); room.halo = halo;
  // sunbeam from the window across the floor (fake light, additive)
  const beamTex = canvasTex(128, 128, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,240,200,0.9)'); g.addColorStop(1, 'rgba(255,240,200,0)');
    c.fillStyle = g; c.fillRect(8, 0, w - 16, h);
    c.fillStyle = 'rgba(0,0,0,1)'; c.globalCompositeOperation = 'destination-out'; c.fillRect(w / 2 - 4, 0, 8, h); c.fillRect(0, h * 0.4, w, 7);
  });
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.0), new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.3, toneMapped: false }));
  beam.rotation.set(-Math.PI / 2, 0, 0.35); beam.position.set(win.x + 0.25, 0.006, -HZ + 1.15); group.add(beam); room.beam = beam;

  // ------------------------------------------------------------ bowl contents
  const foodGeo = (() => { const k = kit(); k.add(blob(0.1, 0.03, 0.1, 16, 8), '#ffffff'); for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.025 + (i % 5) * 0.017; k.add(blob(0.018, 0.012, 0.018, 6, 4), '#ffffff', { p: [Math.cos(a) * r, 0.022 + (i % 3) * 0.005, Math.sin(a) * r], vary: 0.25 }); } return k.geometry(); })();
  const foodMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: '#a8683a', roughness: 0.7 });
  const food = new THREE.Mesh(foodGeo, foodMat); food.position.set(ROOM.food.x, 0.04, ROOM.food.z); food.castShadow = false; group.add(food);
  const waterMat = new THREE.MeshStandardMaterial({ color: '#8fd0f2', roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.85, emissive: '#2a6a8a', emissiveIntensity: 0.15 });
  const water = new THREE.Mesh(cyl(0.118, 0.1, 0.01, 26), waterMat); water.position.set(ROOM.water.x, 0.05, ROOM.water.z); group.add(water);
  room.bowls = { food, water, foodMat };
  room.setBowls = (fl, wl, color) => {
    food.visible = fl > 0.01; food.scale.set(0.7 + 0.3 * Math.min(1, fl * 2), Math.max(0.2, fl), 0.7 + 0.3 * Math.min(1, fl * 2)); food.position.y = 0.038 + fl * 0.022;
    if (color) foodMat.color.set(color);
    water.visible = wl > 0.01; water.position.y = 0.035 + wl * 0.038; const s = 0.82 + 0.18 * wl; water.scale.set(s, 1, s);
  };

  // ------------------------------------------------------------ decor parts that the shop changes
  room.setDecor = (d = {}) => {
    const cur = room.decor;
    if (d.wallpaper !== cur.wallpaper || !wallMat.map) {
      if (wallMat.map) wallMat.map.dispose();
      wallMat.map = wallpaperTex(d.wallpaper); wallMat.needsUpdate = true;
      const wp = pick('wallpaper', d.wallpaper, 'cream'); curtainMat.color.set(wp.curtain || '#ef8a6a');
    }
    if (d.floor !== cur.floor || !floor.material.map) { if (floor.material.map) floor.material.map.dispose(); floor.material.map = floorTex(d.floor); floor.material.needsUpdate = true; }
    if (d.rug !== cur.rug || room.rug === undefined) {
      if (room.rug) { group.remove(room.rug); disposeTree(room.rug); }
      room.rug = null;
      const r = d.rug ? rugTex(d.rug) : null;
      if (r) {
        const g = new THREE.PlaneGeometry(r.w, r.d); g.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: r.tex, transparent: true, alphaTest: 0.4, roughness: 1 }));
        m.position.set(ROOM.rug.x, 0.008, ROOM.rug.z); m.receiveShadow = true; m.name = 'rug';
        group.add(m); room.rug = m;
      }
    }
    if (d.bed !== cur.bed || !room.bed) {
      if (room.bed) { group.remove(room.bed); disposeTree(room.bed); }
      const b = bedMesh(d.bed || 'basic'); b.position.set(ROOM.bed.x, 0, ROOM.bed.z); b.rotation.y = 0.45; b.name = 'bed';
      group.add(b); room.bed = b; room.bedSeat = b.userData.seat * (room.bedScale || 1); b.scale.setScalar(room.bedScale || 1);
    }
    room.decor = { ...d };
  };
  room.setDecor(decor);

  // toys peeking out of the basket
  room.setToys = (ids) => {
    const key = ids.slice(0, 4).join(',');
    if (key === room.toysKey) return;
    room.toysKey = key;
    if (room.basketToys) { group.remove(room.basketToys); disposeTree(room.basketToys); }
    const g = new THREE.Group(), B = ROOM.basket;
    ids.slice(0, 4).forEach((id, i) => {
      const m = toyMesh(id); const a = i * 1.7 + 0.4;
      m.position.set(B.x + Math.cos(a) * 0.09, 0.2 + (i % 2) * 0.03, B.z + Math.sin(a) * 0.09); m.rotation.set(0.4 * (i % 2 ? 1 : -1), a, 0.3);
      g.add(m);
    });
    group.add(g); room.basketToys = g;
  };
  room.setToys(toys);

  // ------------------------------------------------------------ per frame
  const _cam = new THREE.Vector3(), _d = new THREE.Vector3();
  room.update = (dt, now, camera, { closeup = false } = {}) => {
    const h = hourOf(now), day = daylight(h);
    // sky: repaint about once a game-minute
    if (Math.abs(h - room.sky.hour) > 0.02) { room.sky.hour = h; paintSky(room.sky.canvas.getContext('2d'), 256, 256, h, day); room.sky.tex.needsUpdate = true; }
    const night = 1 - day;
    hemi.intensity = 0.75 + 0.85 * day; hemi.color.set(day > 0.5 ? '#fff1dc' : '#c9cff5').lerp(new THREE.Color('#fff1dc'), day);
    hemi.groundColor.set('#c79a74').multiplyScalar(0.6 + 0.4 * day);
    sun.intensity = 0.55 + 1.65 * day; sun.color.set('#b9c6ff').lerp(new THREE.Color('#fff0d6'), day);
    lamp.intensity = 0.6 + 4.2 * night;
    shadeMat.emissiveIntensity = 0.15 + 0.9 * night; halo.material.opacity = 0.12 + 0.55 * night;
    beam.material.opacity = 0.28 * day; beam.visible = day > 0.05 && !closeup; // no light wedges cutting through close-ups
    halo.visible = !closeup;
    // clock
    const d = new Date(now), mins = d.getMinutes() + d.getSeconds() / 60, hrs = (d.getHours() % 12) + mins / 60;
    room.minHand.rotation.z = -mins / 60 * TAU; room.hourHand.rotation.z = -hrs / 12 * TAU;
    // dollhouse cutaway: a wall that stands between the camera and the room folds down
    if (camera) {
      _cam.copy(camera.position);
      for (const w of room.walls) {
        const side = _d.copy(_cam).sub(w.point).dot(w.normal);
        const up = side > 0.25 ? 1 : 0;
        w.k += (up - w.k) * Math.min(1, dt * 7);
        if (Math.abs(w.k - up) < 0.002) w.k = up;
        w.upper.scale.y = Math.max(0.001, w.k);
        w.upper.visible = w.k > 0.02;
        const mountedOn = w.k > 0.97; w.trim.visible = mountedOn; // pictures, shelf and rails never hang in mid-air while a wall folds
        for (const c of w.kids) c.visible = mountedOn;
        w.stub.visible = !(closeup && up === 0); // close-ups: no grey stub slab across the foreground
      }
    }
  };
  // big dogs get a roomier bed (scaled 0.85..1.25 around the bed spot)
  room.setBedScale = (k) => { k = Math.round(k * 20) / 20; if (k === room.bedScale) return; room.bedScale = k; if (room.bed) { room.bed.scale.setScalar(k); room.bedSeat = room.bed.userData.seat * k; } };
  room.dispose = () => { group.traverse(o => { if (o.isLight && o.shadow && o.shadow.map) o.shadow.dispose(); }); disposeTree(group); for (const m of picMats) { if (m.map) m.map.dispose(); } };
  return room;
}

// ---------------------------------------------------------------- beds
// Each bed is one vertex-coloured mesh; userData.seat = height of the sleeping surface.
export function bedMesh(id) {
  const c = DECOR.bed[id] || DECOR.bed.basic, k = kit(), g = new THREE.Group();
  let seat = 0.09;
  switch (DECOR.bed[id] ? id : 'basic') {
    case 'cushion':
      k.add(blob(0.42, 0.1, 0.36, 22, 12), c.a, { p: [0, 0.09, 0], vary: 0.03 });
      k.add(blob(0.36, 0.06, 0.3, 22, 10), c.b, { p: [0, 0.15, 0] });
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; k.add(blob(0.022, 0.012, 0.022, 8, 6), c.c, { p: [Math.cos(a) * 0.18, 0.2, Math.sin(a) * 0.15] }); }
      seat = 0.17; break;
    case 'donut':
      k.add(new THREE.TorusGeometry(0.3, 0.14, 14, 30).rotateX(Math.PI / 2), c.a, { p: [0, 0.12, 0], s: [1, 0.85, 0.9], vary: 0.08 });
      k.add(blob(0.3, 0.06, 0.26, 18, 8), c.b, { p: [0, 0.06, 0] });
      seat = 0.1; break;
    case 'basket':
      k.add(lathe([[0, 0.01], [0.36, 0], [0.4, 0.03], [0.43, 0.18], [0.45, 0.2], [0.42, 0.21], [0.39, 0.06], [0, 0.05]], 30), c.a, { vary: 0.14 });
      for (let i = 0; i < 4; i++) k.add(new THREE.TorusGeometry(0.4 + i * 0.012, 0.01, 5, 30).rotateX(Math.PI / 2), c.c, { p: [0, 0.05 + i * 0.045, 0] });
      k.add(blob(0.36, 0.06, 0.32, 18, 8), c.b, { p: [0, 0.08, 0], vary: 0.04 });
      k.add(blob(0.16, 0.06, 0.2, 12, 8), '#fff6ea', { p: [0.12, 0.12, -0.08], r: [0, 0.5, 0.2] });
      seat = 0.11; break;
    case 'tent': {
      const cone = new THREE.ConeGeometry(0.46, 0.95, 6, 1, true, Math.PI * 0.35, Math.PI * 1.65);
      k.add(cone, c.a, { p: [0, 0.475, 0] });
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.2; k.add(cyl(0.012, 0.012, 1.2, 6), c.c, { p: [Math.sin(a) * 0.12, 0.6, Math.cos(a) * 0.12], r: [Math.cos(a) * 0.42, 0, -Math.sin(a) * 0.42] }); }
      const cols = ['#ef8a6a', '#ffd97a', '#9cc5a1', '#a9d6f0'];
      for (let i = 0; i < 6; i++) { const tri = new THREE.ConeGeometry(0.035, 0.07, 3); tri.rotateX(Math.PI); tri.scale(1, 1, 0.3); const a = -0.6 + i * 0.24; k.add(tri, cols[i % 4], { p: [Math.sin(a) * 0.3, 0.56 - Math.abs(i - 2.5) * 0.02, Math.cos(a) * 0.3 + 0.03], r: [0, a, 0] }); }
      k.add(blob(0.34, 0.05, 0.34, 16, 8), c.b, { p: [0, 0.04, 0] });
      k.add(blob(0.3, 0.04, 0.3, 16, 8), '#f4a7b9', { p: [0, 0.07, 0] });
      seat = 0.08; break; }
    case 'sofa':
      k.add(roundedBox(0.84, 0.16, 0.52, 0.06), c.a, { p: [0, 0.15, 0] });
      k.add(roundedBox(0.72, 0.09, 0.44, 0.04), c.b, { p: [0, 0.26, 0.03] });
      k.add(roundedBox(0.84, 0.36, 0.14, 0.06), c.a, { p: [0, 0.36, -0.21] });
      for (const sx of [-1, 1]) { k.add(roundedBox(0.13, 0.26, 0.52, 0.05), c.a, { p: [sx * 0.39, 0.27, 0] }); k.add(cyl(0.025, 0.018, 0.08, 8), c.c, { p: [sx * 0.34, 0.04, 0.18] }); k.add(cyl(0.025, 0.018, 0.08, 8), c.c, { p: [sx * 0.34, 0.04, -0.18] }); }
      k.add(roundedBox(0.19, 0.19, 0.06, 0.028, 8, 6), c.c, { p: [0.255, 0.4, -0.11], r: [-0.28, -0.35, 0.12] }); // a square cushion in the corner (a round one read as the sleeper's tail)
      seat = 0.3; break;
    case 'royal':
      k.add(blob(0.44, 0.11, 0.38, 22, 12), c.a, { p: [0, 0.1, 0] });
      k.add(new THREE.TorusGeometry(0.4, 0.028, 8, 36).rotateX(Math.PI / 2), c.c, { p: [0, 0.12, 0], s: [1, 1, 0.86] });
      k.add(blob(0.36, 0.06, 0.3, 18, 8), c.b, { p: [0, 0.16, 0] });
      k.add(roundedBox(0.7, 0.5, 0.07, 0.05), c.a, { p: [0, 0.3, -0.36] });
      k.add(roundedBox(0.74, 0.04, 0.09, 0.02), c.c, { p: [0, 0.56, -0.36] });
      for (let i = 0; i < 5; i++) { const x = -0.1 + i * 0.05; k.add(new THREE.ConeGeometry(0.02, 0.07, 6), c.c, { p: [x, 0.62 + (i === 2 ? 0.02 : 0), -0.36] }); k.add(blob(0.012, 0.012, 0.012, 6, 4), '#e05d5d', { p: [x, 0.66 + (i === 2 ? 0.02 : 0), -0.36] }); }
      seat = 0.18; break;
    default: // basic comfy cushion
      k.add(new THREE.TorusGeometry(0.31, 0.11, 14, 30).rotateX(Math.PI / 2), c.a, { p: [0, 0.1, 0], s: [1, 0.9, 0.84] });
      k.add(blob(0.32, 0.05, 0.27, 18, 8), c.b, { p: [0, 0.06, 0] });
      k.add(new THREE.TorusGeometry(0.22, 0.006, 4, 30).rotateX(Math.PI / 2), c.c, { p: [0, 0.105, 0], s: [1, 1, 0.84] });
      seat = 0.09;
  }
  const m = k.mesh(vcMat({ roughness: 0.9 })); g.add(m);
  g.userData.seat = seat;
  return g;
}
