// The welcome at Hazelbrook Rescue in 3D: Mari behind her desk, and three kennels with the dogs who hope for a foster.
//   const s = createReception({ now, dogs })     dogs = the three candidates (left to right)
//   gfx.use(s);  each frame (from the scene's update):
//     s.view('desk' | 'name' | 'desk+dog' | 'all' | 'pick' | 'close', { top, bottom, sel })    what fills the screen rows top..bottom
//     s.mari.setTalk(bool), s.mari.setMood('idle' | 'wave' | 'happy')
//     s.pup(i, { pose, expression, wag, near 0..1, away 0..1, look: {x,y} | null, ptr: {x,y} | null })   how dog i behaves
//     s.sign(i, name)     the board over kennel i
//   s.photo(ctx, 'mari' | i, x, y, w, h, radius)   a small still portrait, drawn on the 2D page
//   s.act(i, 'jump' | 'bark' | 'beg')   s.hit(p, i) -> true on that dog   s.head(i), s.at(vec3) -> { x, y }   s.dispose()
// The desk and the kennels are two sets on one spot; view() shows one of them (the scene covers the change with a fade).
import { gfx, THREE } from '../gfx/gfx.js';
import { W, H } from '../config.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { kit, roundedBox, blob, cyl, lathe, vcMat, canvasTex, disposeTree } from '../room3d/kit.js';
import { makeContacts } from '../contest3d/venue3d.js';
import { makeKeeper } from '../shop3d/keepers3d.js';
import { paw } from '../shop3d/items3d-kit.js';

const PI = Math.PI, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, u) => a + (b - a) * u, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _e = new THREE.Vector3(), _o = new THREE.Object3D(), _c = new THREE.Color();
const F = 1150, BAY = 1.36, MS = 1.32, DESK = 0.74;        // focal length in screen pixels; kennel width; Mari's scale; desk height
const FONT = "'Baloo 2', Nunito, sans-serif", FLAG = ['#f27f62', '#ffd25e', '#7cc3ea', '#8fd39a', '#f49ab4', '#b9a4ec'];

function boards() {
  return canvasTex(512, 512, (c, w, h) => { let s = 5; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 6; i++) { const y = i * h / 6; c.fillStyle = ['#ecc79b', '#e8c092', '#f0cda5', '#e6bc8c', '#edc9a0', '#e9c296'][i]; c.fillRect(0, y, w, h / 6); c.strokeStyle = 'rgba(140,85,45,0.16)'; c.lineWidth = 2; for (let j = 0; j < 5; j++) { const q = y + 12 + R() * 62; c.beginPath(); c.moveTo(0, q); c.bezierCurveTo(w * 0.3, q + R() * 10 - 5, w * 0.6, q + R() * 10 - 5, w, q); c.stroke(); } c.fillStyle = 'rgba(110,62,32,0.4)'; c.fillRect(0, y, w, 3); c.fillRect(R() * w, y, 3, h / 6); } }, { repeat: true });
}
function paper(a, b) {
  return canvasTex(256, 256, (c, w, h) => { c.fillStyle = a; c.fillRect(0, 0, w, h); c.fillStyle = b; for (const [x, y] of [[64, 70], [192, 198]]) { c.beginPath(); c.ellipse(x, y + 8, 14, 11, 0, 0, 7); c.fill(); for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(x - 16 + i * 10.7, y - 9 - (i % 3 ? 6 : 0), 5.4, 0, 7); c.fill(); } } }, { repeat: true });
}
function outside() { // the garden through the window
  return canvasTex(256, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#86ccf3'); g.addColorStop(0.7, '#e6f5f7'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#ffffff'; for (const [x, y, r] of [[60, 60, 17], [82, 52, 22], [106, 62, 16], [190, 92, 13], [207, 86, 17]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } for (const [y, col, a] of [[168, '#a8d8b4', 14], [196, '#84c878', 10]]) { c.fillStyle = col; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 8) c.lineTo(x, y - Math.sin(x * 0.021 + y) * a); c.lineTo(w, h); c.fill(); } for (const x of [44, 206]) { c.fillStyle = '#8a6249'; c.fillRect(x - 4, 160, 8, 40); c.fillStyle = '#5fae62'; for (const [a, b, r] of [[0, -8, 24], [-15, 6, 16], [15, 6, 16]]) { c.beginPath(); c.arc(x + a, 152 + b, r, 0, 7); c.fill(); } } });
}

function plate(c, w, h, name, bg, fg = '#ffffff', heart = true) {
  c.fillStyle = bg; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 5; c.beginPath(); c.roundRect(12, 12, w - 24, h - 24, 22); c.stroke(); let px = Math.round(h * 0.56); do { c.font = `800 ${px}px ${FONT}`; px -= 2; } while (c.measureText(name).width > w - (heart ? 150 : 70)); c.textAlign = 'center'; c.textBaseline = 'middle'; const x = w / 2 + (heart ? 30 : 0); c.fillStyle = 'rgba(50,30,20,0.28)'; c.fillText(name, x, h / 2 + 8); c.fillStyle = fg; c.fillText(name, x, h / 2 + 4);
  if (heart) { const X = x - c.measureText(name).width / 2 - 38, Y = h / 2 - 2, q = h * 0.13; c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(X, Y + q * 1.6); c.bezierCurveTo(X - q * 2.6, Y - q * 0.2, X - q * 1.3, Y - q * 2, X, Y - q * 0.7); c.bezierCurveTo(X + q * 1.3, Y - q * 2, X + q * 2.6, Y - q * 0.2, X, Y + q * 1.6); c.fill(); }
}
function bunting(parent, a, b, sag, n, owned) { // a string of flags that sway
  const pt = u => new THREE.Vector3(lerp(a[0], b[0], u), lerp(a[1], b[1], u) - Math.sin(u * PI) * sag, lerp(a[2], b[2], u)), k = kit(); k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.2, 0.4, 0.6, 0.8, 1].map(pt)), 22, 0.005, 5), '#8a6a58'); parent.add(k.mesh(vcMat(), { cast: false, receive: false }));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.062, 0, 0, 0, -0.135, 0, 0.062, 0, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }), n); m.frustumCulled = false; for (let i = 0; i < n; i++) m.setColorAt(i, _c.set(FLAG[i % 6])); parent.add(m); owned.push(m);
  return t => { for (let i = 0; i < n; i++) { _o.position.copy(pt((i + 0.5) / n)); _o.rotation.set(Math.sin(t * 2.2 + i * 0.7) * 0.12 + 0.05, 0, Math.sin(t * 1.7 + i) * 0.05); _o.scale.setScalar(1); _o.updateMatrix(); m.setMatrixAt(i, _o.matrix); } m.instanceMatrix.needsUpdate = true; };
}
function pot(k, x, y, z, s) { k.add(lathe([[0.001, 0], [0.07, 0], [0.095, 0.13], [0.105, 0.13], [0.105, 0.165], [0.09, 0.165], [0.085, 0.14], [0.001, 0.14]], 20), '#d2694a', { p: [x, y, z], s: [s, s, s] }); for (let i = 0; i < 9; i++) { const a = i * 2.4, l = 0.13 + (i % 3) * 0.03, t = i < 3 ? 0.18 : 0.62; k.add(blob(0.032, l, 0.013, 9, 8).translate(0, l * 0.9, 0), i % 2 ? '#5fae62' : '#7cc470', { p: [x, y + 0.14 * s, z], r: [Math.cos(a) * t, -a * 0.2, Math.sin(a) * t], s: [s, s, s] }); } }

export function createReception({ now = Date.now, dogs = [] } = {}) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 30), owned = []; scene.background = new THREE.Color('#fbe3c6');
  const hemi = new THREE.HemisphereLight('#fffaf4', '#e8c9ac', 2.15), sun = new THREE.DirectionalLight('#fff3e2', 2.2), rim = new THREE.DirectionalLight('#ffdcae', 0.7); rim.position.set(2.5, 2.6, -1.5); sun.position.set(-2.2, 4.4, 3.8); const fill = new THREE.DirectionalLight('#fff1e2', 0.75); fill.position.set(0.5, 0.9, 4); scene.add(hemi, sun, sun.target, rim, fill); // fill: from the front and low, so dark faces read
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.022; sun.shadow.radius = 3; const box = (l, r, t, b) => { Object.assign(sun.shadow.camera, { left: l, right: r, top: t, bottom: b, near: 0.5, far: 12 }); sun.shadow.camera.updateProjectionMatrix(); };
  const ft = boards(); ft.repeat.set(3.2, 3.2); owned.push(ft); const floorM = new THREE.MeshStandardMaterial({ map: ft, roughness: 0.75 }), vm = vcMat({ roughness: 0.86 });
  const floor = p => { const m = new THREE.Mesh(new THREE.PlaneGeometry(9, 7).rotateX(-PI / 2), floorM); m.receiveShadow = true; m.position.z = 1.6; p.add(m); }, wall = (p, z, a, b) => { const t = paper(a, b); t.repeat.set(20, 7); owned.push(t); const m = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.3), new THREE.MeshStandardMaterial({ map: t, roughness: 1 })); m.position.set(0, 1.65, z); m.receiveShadow = true; p.add(m); };
  const sways = [];

  // ================================================================ the reception desk
  const desk = new THREE.Group(); scene.add(desk); const WZ = -1.15; floor(desk); wall(desk, WZ, '#fde8cb', '#f8d3ac');
  { const k = kit();
    // panelled lower wall with a rail
    k.add(new THREE.BoxGeometry(9, 0.92, 0.05), '#9fcbb0', { p: [0, 0.46, WZ + 0.02] }); k.add(roundedBox(9, 0.07, 0.09, 0.03, 6, 5), '#fff6ea', { p: [0, 0.94, WZ + 0.05] }); for (let i = -9; i <= 9; i++) k.add(roundedBox(0.3, 0.6, 0.03, 0.014, 6, 5), '#b4dac2', { p: [i * 0.36, 0.52, WZ + 0.045] });
    // window: frame, sill with a little cactus, curtains
    const wx = -0.62, wy = 1.5, ww = 0.62, wh = 0.72; for (const [x, y, a, b] of [[0, wh / 2, ww + 0.13, 0.065], [0, -wh / 2, ww + 0.13, 0.065], [-ww / 2, 0, 0.065, wh], [ww / 2, 0, 0.065, wh], [0, 0, 0.035, wh], [0, 0, ww, 0.035]]) k.add(roundedBox(a, b, 0.07, 0.018, 6, 5), '#fffaf0', { p: [wx + x, wy + y, WZ + 0.05] }); k.add(roundedBox(ww + 0.24, 0.045, 0.17, 0.018, 8, 5), '#fffaf0', { p: [wx, wy - wh / 2 - 0.05, WZ + 0.1] });
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.add(new THREE.CapsuleGeometry(0.042, wh - 0.04, 4, 9), i % 2 ? '#f08c70' : '#f59f85', { p: [wx + s * (ww / 2 + 0.05 + i * 0.045 - 0.04), wy, WZ + 0.11 + (i % 2) * 0.012] }); k.add(cyl(0.016, 0.016, ww + 0.5, 8).rotateZ(PI / 2), '#b5824f', { p: [wx, wy + wh / 2 + 0.05, WZ + 0.13] });
    // notice board with snapshots of dogs who went home
    const bx = 0.66, by = 1.52; k.add(roundedBox(0.76, 0.64, 0.05, 0.022, 8, 6), '#b57a48', { p: [bx, by, WZ + 0.03] }); k.add(new THREE.BoxGeometry(0.67, 0.55, 0.05), '#e8c290', { p: [bx, by, WZ + 0.036] });
    // a shelf of folded blankets and jars over the board, leads on hooks beside it
    k.add(roundedBox(0.78, 0.04, 0.2, 0.015, 8, 5), '#c98d58', { p: [bx, 1.98, WZ + 0.11] }); [['#f4a3a8', 0], ['#7fb6d9', 1], ['#f6cf6a', 2]].forEach(([c, i]) => k.add(roundedBox(0.24, 0.055, 0.15, 0.025, 8, 6), c, { p: [bx - 0.22, 2.03 + i * 0.054, WZ + 0.12] })); for (const [x, c] of [[0.02, '#ef8a6a'], [0.17, '#8fcf9a'], [0.3, '#b9a4ec']]) { k.add(cyl(0.052, 0.055, 0.13, 14), c, { p: [bx + x, 2.065, WZ + 0.12] }); k.add(cyl(0.045, 0.045, 0.03, 14), '#fff6ea', { p: [bx + x, 2.145, WZ + 0.12] }); }
    [['#ef6f5f', 0], ['#5a9fd0', 1], ['#f2b84a', 2]].forEach(([c, i]) => { const x = 0.02 + i * 0.085; k.add(blob(0.014, 0.014, 0.02, 8, 6), '#8a6249', { p: [x, 1.32, WZ + 0.04] }); k.add(new THREE.TorusGeometry(0.032, 0.0065, 6, 16).scale(1, 2.6, 1), c, { p: [x, 1.24, WZ + 0.045] }); });
    desk.add(k.mesh(vm, { cast: false }));
    const gt = outside(); owned.push(gt); const g = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshBasicMaterial({ map: gt, toneMapped: false })); g.position.set(wx, wy, WZ + 0.02); desk.add(g);
    const pt = canvasTex(512, 256, c => { c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 256); [['#9fd3f2', '#c98a4a'], ['#f7b4c0', '#fff6ea'], ['#aee0c0', '#4a3a34'], ['#ffdf8a', '#8a5a34']].forEach(([a, b], i) => { const x = i * 128; c.fillStyle = a; c.fillRect(x + 10, 10, 108, 96); c.fillStyle = b; c.beginPath(); c.ellipse(x + 64, 78, 27, 25, 0, 0, 7); c.fill(); for (const s of [-1, 1]) { c.beginPath(); c.ellipse(x + 64 + s * 27, 68, 10, 20, s * -0.4, 0, 7); c.fill(); } c.fillStyle = i === 2 ? '#fff' : '#2b2018'; for (const s of [-1, 1]) { c.beginPath(); c.arc(x + 64 + s * 10, 73, 3.6, 0, 7); c.fill(); } c.beginPath(); c.ellipse(x + 64, 84, 6, 4.4, 0, 0, 7); c.fill(); c.strokeStyle = c.fillStyle; c.lineWidth = 2.4; c.beginPath(); c.arc(x + 64, 86, 7, 0.5, 2.6); c.stroke(); }); }); owned.push(pt);
    const pk = kit(); [[-0.2, 0.1, 0.1, 0], [0.03, 0.13, -0.06, 1], [0.22, 0.02, 0.09, 2], [-0.08, -0.14, -0.1, 3]].forEach(([x, y, a, i]) => { const q = new THREE.PlaneGeometry(0.17, 0.17), uv = q.attributes.uv; for (let j = 0; j < 4; j++) uv.setXY(j, (i + uv.getX(j)) / 4, 0.5 + uv.getY(j) * 0.5); pk.add(q, '#ffffff', { p: [bx + x, by + y, WZ + 0.066 + i * 0.001], r: [0, 0, a] }); }); desk.add(pk.mesh(new THREE.MeshStandardMaterial({ map: pt, vertexColors: true, roughness: 0.7 }), { cast: false }));
    const nk = kit(); [[-0.2, 0.175, '#ef6f5f'], [0.02, 0.205, '#5a9fd0'], [0.21, 0.095, '#f2b84a'], [-0.09, -0.065, '#8fcf9a']].forEach(([x, y, c]) => nk.add(blob(0.013, 0.013, 0.011, 8, 6), c, { p: [bx + x, by + y, WZ + 0.075] })); nk.add(roundedBox(0.16, 0.13, 0.006, 0.002, 5, 4), '#ffe48a', { p: [bx + 0.18, by - 0.16, WZ + 0.066], r: [0, 0, 0.05] }); for (const y of [0.03, 0, -0.03]) nk.add(new THREE.BoxGeometry(0.1, 0.006, 0.004), '#b98a4a', { p: [bx + 0.18, by - 0.16 + y, WZ + 0.071], r: [0, 0, 0.05] }); desk.add(nk.mesh(vm, { cast: false }));
  }
  // the counter: panels with a carved paw, a rounded top with her things on it
  { const k = kit(), z = 0.36; k.add(roundedBox(3.4, DESK - 0.05, 0.5, 0.05, 10, 8), '#d9a06a', { p: [0, (DESK - 0.05) / 2, z - 0.05] }); k.add(roundedBox(3.5, 0.075, 0.66, 0.035, 12, 7), '#f0c898', { p: [0, DESK - 0.03, z] }); k.add(new THREE.BoxGeometry(3.42, 0.09, 0.04), '#a96d3e', { p: [0, 0.045, z + 0.2] });
    for (let i = -2; i <= 2; i++) { k.add(roundedBox(0.58, 0.44, 0.03, 0.014, 8, 6), '#e9b984', { p: [i * 0.66, 0.36, z + 0.2] }); paw(k, i % 2 ? '#d9a06a' : '#f0855f', 0.17, i * 0.66, 0.36, z + 0.216, 0.1); }
    pot(k, -0.44, DESK, z - 0.14, 0.72);
    k.add(cyl(0.05, 0.056, 0.02, 18), '#8a5a34', { p: [-0.5, DESK + 0.018, z + 0.1] }); k.add(new THREE.SphereGeometry(0.047, 18, 9, 0, PI * 2, 0, PI / 2), '#f2c14e', { p: [-0.5, DESK + 0.028, z + 0.1] }); k.add(blob(0.011, 0.011, 0.011, 8, 6), '#c98d2a', { p: [-0.5, DESK + 0.083, z + 0.1] });
    k.add(roundedBox(0.26, 0.03, 0.2, 0.012, 8, 5), '#7fb6d9', { p: [0.44, DESK + 0.022, z - 0.1] }); for (let i = 0; i < 3; i++) k.add(new THREE.BoxGeometry(0.22, 0.008, 0.16), i % 2 ? '#fff3df' : '#ffffff', { p: [0.44, DESK + 0.044 + i * 0.009, z - 0.1], r: [0, 0.08 * (i - 1), 0] });
    const m = k.mesh(vm); desk.add(m); }
  // the hanging sign, and flags across the room
  const st = canvasTex(768, 150, c => plate(c, 768, 150, 'Hazelbrook Rescue', '#5fa57a')); owned.push(st);
  const sg = new THREE.Group(), sb = kit(); sb.add(roundedBox(0.98, 0.225, 0.05, 0.022, 10, 6), '#3f7f5a', {}); for (const s of [-1, 1]) sb.add(cyl(0.006, 0.006, 0.7, 6), '#8a6a58', { p: [s * 0.36, 0.44, 0] }); sg.add(sb.mesh(vm)); const sf = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.184), new THREE.MeshStandardMaterial({ map: st, roughness: 0.7 })); sf.position.z = 0.0262; sg.add(sf); desk.add(sg);
  sways.push(bunting(desk, [-1.4, 2.16, WZ + 0.35], [1.4, 2.16, WZ + 0.35], 0.16, 15, owned));
  const mari = makeKeeper('mari'); mari.root.scale.setScalar(MS); mari.root.position.set(0, 0.33, -0.16); desk.add(mari.root);
  // a padded bench in front of the desk, for the dog you chose
  const bench = new THREE.Group(); { const k = kit(); k.add(roundedBox(0.4, 1, 0.38, 0.04, 8, 8), '#e2ad78', { p: [0, -0.56, 0] }); k.add(roundedBox(0.46, 0.1, 0.44, 0.048, 12, 8), '#8fc9ec', { p: [0, -0.04, 0] }); bench.add(k.mesh(vm)); } bench.visible = false; desk.add(bench);

  // ================================================================ the three kennels
  const ken = new THREE.Group(); scene.add(ken); floor(ken); const KZ = -0.95, TOP = 1.3, HUE = [['#e3f1fb', '#cbe4f5', '#6aa9d8'], ['#e6f5e6', '#cfeacf', '#67b07c'], ['#fdeaea', '#f9d6d8', '#e58493']], signs = [];
  { const k = kit();
    k.add(new THREE.BoxGeometry(9, 1.4, 0.05), '#f8dcb8', { p: [0, 2.2, KZ - 0.05] });
    for (let i = 0; i < 4; i++) { const x = (i - 1.5) * BAY; k.add(roundedBox(0.09, 0.86, 1.5, 0.035, 6, 6), '#e6b47e', { p: [x, 0.43, KZ + 0.75] }); k.add(roundedBox(0.13, 0.06, 1.56, 0.025, 6, 5), '#fff3df', { p: [x, 0.88, KZ + 0.75] }); k.add(roundedBox(0.12, TOP + 0.34, 0.12, 0.035, 7, 6), '#d79a63', { p: [x, (TOP + 0.34) / 2, KZ + 1.46] }); }
    k.add(roundedBox(BAY * 3 + 0.3, 0.1, 0.16, 0.04, 8, 6), '#d79a63', { p: [0, TOP + 0.36, KZ + 1.46] });
    for (let i = 0; i < 3; i++) { const x = (i - 1) * BAY, c = HUE[i];
      k.add(new THREE.BoxGeometry(BAY, TOP + 0.5, 0.05), c[0], { p: [x, (TOP + 0.5) / 2, KZ - 0.02] }); for (let j = -3; j <= 3; j++) k.add(roundedBox(0.16, 0.7, 0.03, 0.014, 5, 5), c[1], { p: [x + j * 0.19, 0.36, KZ + 0.015] }); k.add(roundedBox(BAY - 0.1, 0.05, 0.06, 0.02, 6, 5), '#fffaf0', { p: [x, 0.74, KZ + 0.03] }); k.add(new THREE.BoxGeometry(BAY - 0.1, 0.07, 0.04), '#fffaf0', { p: [x, 0.035, KZ + 0.03] });
      // a window high in the wall with a heart, a round rug, a cushion bed at the back, a full bowl, a toy
      k.add(cyl(0.21, 0.21, 0.05, 28).rotateX(PI / 2), '#fffaf0', { p: [x + 0.28, 1.12, KZ + 0.02] }); k.add(cyl(0.17, 0.17, 0.052, 28).rotateX(PI / 2), '#9fdcf5', { p: [x + 0.28, 1.12, KZ + 0.022] }); k.add(roundedBox(0.03, 0.34, 0.06, 0.01, 5, 4), '#fffaf0', { p: [x + 0.28, 1.12, KZ + 0.024] }); k.add(roundedBox(0.34, 0.03, 0.06, 0.01, 5, 4), '#fffaf0', { p: [x + 0.28, 1.12, KZ + 0.024] });
      k.add(roundedBox(0.4, 0.32, 0.03, 0.014, 8, 6), '#fffaf0', { p: [x - 0.24, 1.1, KZ + 0.02] }); k.add(roundedBox(0.33, 0.25, 0.03, 0.01, 6, 5), c[1], { p: [x - 0.24, 1.1, KZ + 0.024] }); paw(k, c[2], 0.075, x - 0.24, 1.1, KZ + 0.041, 0.1); // a framed paw print
      k.add(cyl(0.54, 0.54, 0.014, 44), c[2], { p: [x, 0.007, 0.2] }); k.add(cyl(0.5, 0.5, 0.016, 44), '#fffaf0', { p: [x, 0.008, 0.2] }); k.add(cyl(0.43, 0.43, 0.017, 44), c[1], { p: [x, 0.0085, 0.2] }); for (let j = 0; j < 14; j++) { const a = j / 14 * PI * 2; k.add(cyl(0.017, 0.017, 0.003, 10), c[2], { p: [x + Math.cos(a) * 0.465, 0.0165, 0.2 + Math.sin(a) * 0.465] }); }
      k.add(new THREE.TorusGeometry(0.235, 0.075, 12, 30).rotateX(PI / 2).scale(1.12, 1, 0.8), new THREE.Color(c[2]).offsetHSL(0, 0, 0.06), { p: [x - 0.26, 0.07, KZ + 0.3] }); k.add(cyl(0.22, 0.22, 0.06, 26).scale(1.12, 1, 0.8), '#fff3df', { p: [x - 0.26, 0.045, KZ + 0.3] });
      k.add(lathe([[0.001, 0], [0.115, 0], [0.092, 0.065], [0.08, 0.065], [0.076, 0.035], [0.001, 0.035]], 24), '#6fb3dd', { p: [x + 0.43, 0, -0.32] }); k.add(blob(0.075, 0.018, 0.075, 14, 7), '#a86a3c', { p: [x + 0.43, 0.045, -0.32] });
      if (i === 0) k.add(blob(0.058, 0.058, 0.058, 16, 12), '#d6e85a', { p: [x + 0.4, 0.058, 0.32] }); else if (i === 1) { k.add(new THREE.CapsuleGeometry(0.02, 0.1, 5, 10).rotateZ(PI / 2), '#fff1d8', { p: [x + 0.42, 0.028, 0.34], r: [0, 0.5, 0] }); for (const s of [-1, 1]) for (const u of [-1, 1]) k.add(blob(0.028, 0.026, 0.026, 9, 7), '#fff1d8', { p: [x + 0.42 + s * 0.06 + u * 0.012, 0.028, 0.34 - s * 0.033 + u * 0.02] }); } else k.add(new THREE.TorusGeometry(0.052, 0.022, 9, 20).rotateX(PI / 2), '#ef6f5f', { p: [x + 0.41, 0.022, 0.32] });
      const t = canvasTex(512, 128, c2 => plate(c2, 512, 128, ' ', c[2], '#ffffff', false)); owned.push(t); const f = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.155), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 })); f.position.set(x, TOP + 0.1, KZ + 1.5 + 0.02); k.add(roundedBox(0.68, 0.205, 0.045, 0.02, 8, 6), new THREE.Color(c[2]).offsetHSL(0, 0, -0.12), { p: [x, TOP + 0.1, KZ + 1.495] }); for (const s of [-1, 1]) k.add(cyl(0.006, 0.006, 0.12, 6), '#8a6a58', { p: [x + s * 0.24, TOP + 0.25, KZ + 1.49] }); ken.add(f); signs.push({ t, bg: c[2], name: '' }); }
    ken.add(k.mesh(vm, { cast: false })); } // (only the dogs cast shadows here: posts and boards made the walls gloomy)

  // ---- the dogs
  // a dark coat gets a soft warm lift, so legs, chest and face read apart: by how much of the skin is very dark
  function liftDark(d3) {
    d3.root.traverse(o => { const c = o.isSkinnedMesh && o.geometry.attributes.color; if (!c || !o.material.emissive) return; let n = 0, k = 0; for (let i = 0; i < c.count; i += 7) { n++; if (c.getX(i) * 0.3 + c.getY(i) * 0.6 + c.getZ(i) * 0.1 < 0.09) k++; }
      const u = clamp((k / n - 0.25) / 0.5, 0, 1); o.material.emissive.set('#6b4634'); o.material.emissiveIntensity = u * 0.34; });
  }
  const pools = makeContacts(4); pools.mesh.position.y = 0.0145; scene.add(pools.mesh); // (on top of the rugs)
  const pups = dogs.map((dog, i) => { const d3 = createDog3D(dog, { now: now(), lod: 0, idle: false, gear: true }); ken.add(d3.root); liftDark(d3); const hh = d3.restAnchor('head', _v).y; return { d3, dog, i, x: (i - 1) * BAY, hh, z: 0.2, face: 0, o: { pose: 'sit', expression: 'happy', wag: 0.6, near: 1, away: 0 }, shot: 0, sx: 0 }; });
  // below the lens, where a smile shows
  const toEye = p => { const c = camera.position, q = p.d3.root.getWorldPosition(_w); return _e.set(c.x, c.y - Math.hypot(c.x - q.x, c.z - q.z) * 0.3, c.z); };
  const ahead = (p, d) => _e.set((p.x / W) * 2 - 1, -(p.y / H) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(d).add(camera.position);
  let mode = '', V = {}, cur = null, t = 0, since = 0, chosen = 0;
  function goal() { // what must fit between two screen rows -> camera
    const top = V.top ?? 90, bot = V.bottom ?? H * 0.6, rows = Math.max(120, bot - top); let y0, y1, wide, x = 0, z = 0, pitch = 0.07, yaw = 0;
    if (mode === 'desk') { y0 = 0.46; y1 = 2.2; wide = 1.16; z = -0.05; } else if (mode === 'name') { y0 = DESK + 0.02; y1 = 1.95; wide = 1.06; z = -0.1; }
    else if (mode === 'desk+dog') { // (the dog sits on a padded bench at the front)
      y0 = 0.34; y1 = 2.2; wide = 1.32; z = 0.1; x = 0.12; }
    else if (mode === 'all') { const u = clamp((t - since) / 2.3, 0, 1); x = lerp(BAY, -BAY, u * u * (3 - 2 * u)); y0 = -0.08; y1 = 1.5; wide = BAY * 0.86; z = 0.25; pitch = 0.12; } // a glide past all three, to the first
    else { const p = pups[chosen], a = p.d3.anchor('nose', _v).x, b = p.x - Math.sin(p.face) * p.d3.length * 0.5, lo = Math.min(a, b), hi = Math.max(a, b); x = (lo + hi) / 2; const s = p.hh * 1.3 + 0.04; y0 = -0.05; y1 = mode === 'pick' ? Math.max(s, 0.27) : s; wide = Math.max(p.d3.height * 1.2, hi - lo + p.d3.height * 0.7); z = p.z; pitch = mode === 'pick' ? 0.15 : 0.11; } // the whole dog, nose to tail, whatever its pose
    const d = F * Math.max((y1 - y0) / rows, wide / W) + (mode === 'pick' || mode === 'close' ? pups[chosen].d3.length * 0.3 : 0), cy = (y0 + y1) / 2; return { x, y: cy + Math.sin(pitch) * d, z: z + Math.cos(pitch) * d, lx: x, ly: cy, lz: z, shift: (top + bot) / 2 - H / 2 };
  }
  function lens(dt) {
    const g = goal(); if (!cur || !dt) cur = g; else { const k = 1 - Math.exp(-dt * (mode === 'all' ? 9 : 4.2)); for (const q in g) cur[q] = lerp(cur[q], g[q], k); }
    camera.aspect = W / H; camera.fov = 2 * Math.atan(H / 2 / F) * 180 / PI; camera.position.set(cur.x, cur.y, cur.z); camera.lookAt(cur.lx, cur.ly, cur.lz); camera.setViewOffset(W, H, 0, -cur.shift, W, H); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }
  const screen = v => { _w.copy(v).project(camera); return { x: (_w.x + 1) / 2 * W, y: (1 - _w.y) / 2 * H }; };
  // what a finger touches on a pup; just over its head still counts as the head
  function touch(p, at) { for (const lower of [0, 24, 48, 72]) { const h = gfx.pick({ x: at.x, y: at.y + lower }, p.d3.hitMeshes); if (h.length) return h; } return []; }
  function pup(p, dt) {
    const { d3, o } = p, r = d3.root, onBench = mode === 'desk+dog' && p.i === chosen; p.shot = Math.max(0, p.shot - dt);
    if (onBench) { r.position.copy(bench.position); r.rotation.y = -0.35; d3.setSpeed(0); if (d3.action !== 'sit') d3.setAction('sit'); d3.setExpression('happy'); d3.setWag(1); d3.pet(null); d3.lookAt(toEye(p)); d3.update(dt, now()); pools.set(p.i, 0, 0, 0, 0); return; }
    // it comes forward as it learns to trust you, and shrinks back when it is startled
    const z = lerp(-0.3, 0.24, o.near), nz = lerp(p.z, z, 1 - Math.exp(-dt * 3.2)), v = dt ? (nz - p.z) / dt : 0; p.z = nz; const f = o.away * 0.6, w = wrap(f - p.face); p.face += clamp(w * Math.min(1, dt * 5), -4 * dt, 4 * dt);
    r.position.set(p.x, 0.012, p.z); r.rotation.y = p.face; const moving = Math.abs(v) > 0.06; d3.setSpeed(moving ? v : 0); if (!p.shot) { const a = moving && v > 0 ? 'stand' : o.pose; if (d3.action !== a) d3.setAction(a); }
    d3.setExpression(o.expression); d3.setWag(o.wag); d3.setPosture(o.low ? { crouch: 0.4 * o.low, up: -0.5 * o.low } : null); const h = o.ptr ? touch(p, o.ptr) : []; d3.pet(h.length ? { point: h[0].point, region: d3.regionAt(h[0]), roll: true } : null);
    if (o.look) { const q = ahead(o.look, camera.position.z - p.z - d3.length * 0.7), e = _v.copy(q); toEye(p); e.y = Math.min(e.y, _e.y + 0.12); d3.lookAt(e); } else if (o.away > 0.4) d3.lookAt(_v.set(p.x + 0.8, 0.05, p.z + 0.5)); else d3.lookAt(toEye(p)); d3.update(dt, now()); pools.set(p.i, p.x, p.z, d3.length * 0.95, d3.length * 0.8);
  }

  // little portraits (Mari, or dog 0 1 2), taken once in a corner of the canvas and copied off it at once
  const shots = {}, want = new Set();
  function portrait(r, key) {
    want.delete(key); let shot; const p = pups[key], c = new THREE.PerspectiveCamera(22, 100 / 96, 0.1, 20), was = [desk.visible, ken.visible], pr = r.getPixelRatio(), w = 100, h = 96, ch = r.domElement.height / pr; desk.visible = !p; ken.visible = !!p; if (p) { const h = p.d3.anchor('head', new THREE.Vector3()), n = p.d3.anchor('nose', _v), q = p.d3.height, y = h.y - q * 0.2; h.lerp(n, 0.4); c.position.set(h.x + p.face * q * 1.2, y + q * 0.5, h.z + q * 3.3); c.lookAt(h.x, y, h.z); } else { c.position.set(0.1, 1.5, 2.6); c.lookAt(0, 1.4, -0.1); mari.update(0); } c.updateMatrixWorld();
    r.setScissorTest(true); r.setViewport(0, ch - h, w, h); r.setScissor(0, ch - h, w, h); gfx.photograph(() => r.render(scene, c)); shot = document.createElement('canvas'); shot.width = Math.round(w * pr); shot.height = Math.round(h * pr); shot.getContext('2d').drawImage(r.domElement, 0, 0, shot.width, shot.height, 0, 0, shot.width, shot.height); shots[key] = shot;
    const css = gfx._css; r.setScissorTest(false); r.setViewport(0, 0, css ? css.cssW : W, css ? css.cssH : H); [desk.visible, ken.visible] = was;
  }

  const s = {
    photo(ctx, key, x, y, w, h, rad = 16) { const shot = shots[key]; ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, rad); if (shot) { ctx.clip(); ctx.drawImage(shot, x, y, w, h); } else { want.add(key); ctx.fillStyle = '#fbe3c6'; ctx.fill(); } ctx.restore(); },
    scene, camera, mari, pups, get mode() { return mode; },
    view(m, o = {}) {
      const cut = !cur || (m.startsWith('desk') || m === 'name') !== (mode.startsWith('desk') || mode === 'name'); if (m !== mode) since = t; mode = m; V = o; if (o.sel != null) chosen = o.sel; const atDesk = m.startsWith('desk') || m === 'name'; desk.visible = atDesk; ken.visible = !atDesk;
      if (cut) { cur = null; if (atDesk) { box(-1.5, 1.5, 1.9, -1.1); sun.target.position.set(0, 0.7, 0); } else { box(-2.6, 2.6, 1.9, -1.4); sun.target.position.set(0, 0.4, 0); } }
      const p = pups[chosen], on = m === 'desk+dog'; bench.visible = on; if (p) { if (on && p.d3.root.parent !== desk) { bench.scale.setScalar(clamp(p.d3.length * 1.5, 0.85, 1.5)); bench.position.set(0.4, clamp(DESK + 0.12 - p.hh * 0.62, 0.12, 0.62), 0.92); desk.add(p.d3.root); } else if (!on && p.d3.root.parent !== ken) ken.add(p.d3.root); }
      lens(cut ? 0 : 1e-4);
    },
    sign(i, name) { const g = signs[i]; if (g.name === name) return; g.name = name; plate(g.t.image.getContext('2d'), 512, 128, name || ' ', g.bg, '#ffffff', false); g.t.needsUpdate = true; },
    pup(i, o) { Object.assign(pups[i].o, o); },
    act(i, a) { const p = pups[i]; if (a === 'bark') { p.d3.bark(); return; } p.d3.setAction(a, { loop: false }); p.shot = a === 'jump' ? 1.1 : 1.5; },
    hit(p, i) { const q = pups[i]; if (touch(q, p).length) return true; const c = screen(_v.copy(q.d3.root.position).setY(q.hh * 0.6)); return Math.hypot(p.x - c.x, p.y - c.y) < 60; },
    head(i) { return screen(pups[i].d3.anchor('head', _v)); }, at(v) { return screen(v); },
    update(dt) {
      t += dt; lens(dt); sg.visible = mode !== 'name'; sg.position.set(0, 2.14, -0.5); sg.rotation.x = Math.sin(t * 1.1) * 0.02; if (desk.visible) { mari.update(dt); for (const f of sways) f(t); }
      for (const p of pups) if (p.d3.root.parent === ken ? ken.visible : desk.visible) pup(p, dt); else pools.set(p.i, 0, 0, 0, 0);
    },
    render(r) { const a = r.toneMapping, b = r.toneMappingExposure; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1; try { for (const k of want) { portrait(r, k); break; } r.render(scene, camera); } finally { r.toneMapping = a; r.toneMappingExposure = b; } },
    dispose() { if (gfx.view === s) gfx.use(null); mari.dispose(); for (const p of pups) { p.d3.root.removeFromParent(); p.d3.dispose(); } pups.length = 0; pools.dispose(); disposeTree(scene); for (const o of owned) o.dispose(); for (const l of [hemi, sun, rim, fill]) l.dispose(); scene.clear(); },
  };
  return s;
}
