// The foster centre's big moments as full-screen 3D scenes. foster.js owns the story (phases, timing, words, 2D hands and
// buttons); these stages own the set, the dog and the camera. All are gfx views: gfx.use(stage), stage.dispose().
//   createCuddle(dog, now)            golden-hour garden, your dog sits close: stage.pet(p, on), stage.sync({...})
//   createArrive(dog, now)            living room with a carrier: stage.sync({ gate, along, out, ... })
//   createAdopt(dog, now)             living room: the dog waits on the rug, runs to you, sits in your arms
//   createGoHome(dog, family, now)    the family's own home: hug, walk in one by one, the look back, the lit window
// Common: stage.hit(p) -> body region under a screen point or null; stage.at(name) -> { x, y } on screen; stage.d3
import { gfx, THREE } from '../gfx/gfx.js';
import { W, H } from '../config.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { kit, roundedBox, vcMat, disposeTree } from '../room3d/kit.js';
import { makeSet } from './sets3d.js';
import { makeHome } from './homes3d.js';
import { makeMember, makePet } from './family3d.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, u) => a + (b - a) * u, sm = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _w2 = new THREE.Vector3(), _e = new THREE.Vector3();
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

function base(setKind, dog, now, { home = 'house', warm = false, fov = 32, accessory, fence = true } = {}) {
  const set = makeSet(setKind, { home, warm, fence, shadows: true });
  const camera = new THREE.PerspectiveCamera(fov, gfx.aspect || W / H, 0.05, 90);
  const dopt = { now: now(), lod: 0, idle: false, gear: true }; if (accessory !== undefined) dopt.accessory = accessory;
  const d3 = createDog3D(dog, dopt); set.scene.add(d3.root);
  const goal = { pos: new THREE.Vector3(0, 1, 3), look: new THREE.Vector3() }, cur = { pos: null, look: null };
  const s = {
    scene: set.scene, camera, set, d3, dopt, goal, t: 0, rate: 2.6, drop: 0.34, ticks: [], heading: 0, extra: [],
    hh: d3.restAnchor('head', new THREE.Vector3()).y,
    // the camera glides to its goal; snap() puts it there at once
    snap() { cur.pos = null; },
    aim(px, py, pz, lx, ly, lz) { goal.pos.set(px, py, pz); goal.look.set(lx, ly, lz); },
    // tan of half the visible width / height one metre away
    get tv() { return Math.tan(camera.fov * Math.PI / 360); }, get th() { return this.tv * (gfx.aspect || W / H); },
    // move the dog this frame: real speed drives the gait, the body turns towards where it goes
    place(x, y, z, dt, face = null, turn = 7) {
      const r = d3.root, dx = x - r.position.x, dz = z - r.position.z, d = Math.hypot(dx, dz), v = dt > 0 ? Math.min(3.2, d / dt) : 0;
      const want = v > 0.12 && face == null ? Math.atan2(dx, dz) : face ?? s.heading, diff = wrap(want - s.heading), step = clamp(diff * Math.min(1, dt * turn), -6 * dt, 6 * dt);
      s.heading += step; r.position.set(x, y, z); r.rotation.y = s.heading; d3.setSpeed(v); d3.setTurn(dt > 0 ? step / dt : 0);
    },
    put(x, z, face = 0) { d3.root.position.set(x, 0, z); s.heading = face; d3.root.rotation.y = face; },
    act(a) { if (d3.action !== a) d3.setAction(a); },
    hit(p) { d3.root.updateMatrixWorld(true); const h = gfx.pick(p, d3.hitMeshes); return h.length ? d3.regionAt(h[0]) : null; },
    stroke(p) { const h = p ? gfx.pick(p, d3.hitMeshes) : []; d3.pet(h.length ? { point: h[0].point, region: d3.regionAt(h[0]), roll: true } : null); },
    screen(v) { _w.copy(v).project(camera); return { x: (_w.x + 1) / 2 * W, y: (1 - _w.y) / 2 * H }; },
    at(name) { return s.screen(name === 'base' ? _v.copy(d3.root.position) : d3.anchor(name, _v)); },
    // screen span of the dog's flanks (your hands go there)
    side() { const p = d3.root.position, w = d3.height * 0.42, y = p.y + s.hh * 0.3, a = s.screen(_v.set(p.x - w, y, p.z + 0.05)), b = s.screen(_v.set(p.x + w, y, p.z + 0.05)); return { l: a.x, r: b.x, y: a.y }; },
    // where the dog looks to face you: below the lens, so you see its face a little from above, where the mouth smiles
    // (a chin tipped up at the camera makes the same lips read as a frown)
    eye() { const p = d3.root.position, c = camera.position; return _e.set(c.x, c.y - Math.hypot(c.x - p.x, c.z - p.z) * s.drop, c.z); },
    // the same, turned towards a finger or treat on screen (the chin follows it down, never up)
    toward(p, d = 0.8, drop = 0) {
      const v = s.ahead(p, d), h = d3.anchor('head', _w2), e = s.eye(), u = clamp((v.z - h.z) / (e.z - h.z || 1), 0, 1), y = lerp(h.y, e.y, u);
      v.y = clamp(v.y, y - 0.3, y) - drop; return v;
    },
    // a world point in front of the lens under a screen point (what the dog looks at when it watches your finger)
    ahead(p, d = 0.8) { return new THREE.Vector3((p.x / W) * 2 - 1, -(p.y / H) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(d).add(camera.position); },
    update(dt) {
      s.t += dt; for (const f of s.ticks) f(dt);
      d3.update(dt, now()); set.update(dt);
      camera.aspect = gfx.aspect || W / H; camera.updateProjectionMatrix();
      if (!cur.pos) { cur.pos = goal.pos.clone(); cur.look = goal.look.clone(); }
      const k = 1 - Math.exp(-dt * s.rate); cur.pos.lerp(goal.pos, k); cur.look.lerp(goal.look, k);
      camera.position.copy(cur.pos); camera.lookAt(cur.look); camera.updateMatrixWorld();
    },
    dispose() { if (gfx.view === s) gfx.use(null); d3.root.removeFromParent(); d3.dispose(); for (const e of s.extra) e.dispose(); set.dispose(); },
  };
  return s;
}
// camera distance that fits a sitting dog between two screen rows, for its width too
function closeUp(s, x, z, { top = 0.2, bottom = 0.76, wide = 1.15 } = {}) {
  const tall = s.hh * 1.42, frac = bottom - top, dist = Math.max(tall / (2 * s.tv * frac), s.d3.height * wide / (2 * s.th)) + s.d3.length * 0.3;
  const midRow = (top + bottom) / 2, cy = tall * 0.47 + (midRow - 0.5) * 2 * s.tv * dist; // shift so the dog sits in its band
  s.aim(x, cy + dist * 0.2, z + dist, x, cy, z);
}

// ---------------------------------------------------------------- one last cuddle
export function createCuddle(dog, now) {
  const s = base('garden', dog, now, { home: null, warm: true });
  const frame = bottom => closeUp(s, 0, 0, { top: 0.17, bottom, wide: 1 });
  s.put(0, 0, 0); s.act('sit'); frame(0.9); s.snap();
  s.sync = o => { // { petting, ptr, expression, wag, look, lean }
    // (rolled over for a belly rub, its head lies towards you: step back, so its face stays above the hearts)
    frame(s.d3.anchor('head', _v).y < s.hh * 0.5 ? (H - 226) / H - 0.05 : 0.9);
    s.stroke(o.petting ? o.ptr : null); s.d3.setExpression(o.expression); s.d3.setWag(o.wag);
    s.d3.lookAt(o.look ? s.toward(o.look, 0.8, o.petting ? 0.55 : 0.4) : s.eye()); s.d3.setPosture({ side: clamp(-o.lean * 0.12, -0.14, 0.14), tilt: clamp(o.lean * 0.16, -0.2, 0.2) });
  };
  return s;
}

// ---------------------------------------------------------------- a new foster arrives
export function createArrive(dog, now) {
  const s = base('sofa', dog, now, {}), d3 = s.d3, L = d3.length, hh = s.hh;
  // the carrier: sized to this dog, its opening faces the camera's right
  const cw = Math.max(0.3, d3.height * 0.95), ch = hh * 1.5, cl = L * 1.25, ang = 0.62, k = kit(), blue = '#8fc0d8', dark = '#6aa3bf', t = 0.03;
  k.add(roundedBox(cw, t, cl, 0.012, 8, 5), dark, { p: [0, t / 2, 0] }); k.add(roundedBox(cw, 0.05, cl, 0.02, 10, 6), blue, { p: [0, ch, 0] });
  for (const sx of [-1, 1]) {
    k.add(roundedBox(t, ch * 0.5, cl, 0.012, 6, 5), blue, { p: [sx * cw / 2, ch * 0.25, 0] }); k.add(roundedBox(t, ch * 0.16, cl, 0.012, 6, 5), blue, { p: [sx * cw / 2, ch * 0.93, 0] });
    for (let i = 0; i < 5; i++) k.add(roundedBox(t, ch * 0.4, cl * 0.1, 0.01, 6, 4), blue, { p: [sx * cw / 2, ch * 0.67, (i - 2) * cl * 0.225] }); // air slots between the bars
    k.add(roundedBox(0.04, ch, 0.05, 0.015, 6, 5), dark, { p: [sx * cw / 2, ch / 2, cl / 2] });
  }
  k.add(roundedBox(cw, ch, t, 0.012, 8, 6), blue, { p: [0, ch / 2, -cl / 2] }); k.add(roundedBox(cw + 0.03, 0.045, 0.05, 0.015, 8, 5), dark, { p: [0, ch, cl / 2] });
  k.add(new THREE.TorusGeometry(cw * 0.26, 0.018, 8, 18, Math.PI), dark, { p: [0, ch + 0.02, 0], r: [0, Math.PI / 2, 0] });
  const box = new THREE.Group(), shell = k.mesh(vcMat({ roughness: 0.6 })); box.add(shell);
  const gk = kit(); for (let i = 0; i < 7; i++) gk.add(new THREE.CylinderGeometry(0.006, 0.006, ch * 0.94, 5), '#8d98a5', { p: [(i / 6 - 0.5) * cw * 0.9, ch * 0.47, 0] });
  for (const y of [0.02, 0.33, 0.66, 0.94]) gk.add(new THREE.CylinderGeometry(0.007, 0.007, cw * 0.92, 5).rotateZ(Math.PI / 2), '#8d98a5', { p: [0, ch * y, 0] });
  const gate = new THREE.Group(); gate.position.set(0, 0.02, cl / 2 + 0.02); gate.add(gk.mesh(vcMat({ roughness: 0.4, metalness: 0.3 }))); box.add(gate);
  const bx = -L * 0.3, bz = 0.55; // well clear of the sofa
  box.position.set(bx, 0, bz); box.rotation.y = ang; s.scene.add(box); s.extra.push({ dispose: () => disposeTree(box) });
  // a new bed and a full bowl wait on the floor
  const wk = kit(); wk.add(new THREE.CylinderGeometry(0.12, 0.15, 0.07, 22), '#9fc5e8', { p: [0.44, 0.035, 0.05] }); wk.add(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 18), '#8a5a34', { p: [0.44, 0.066, 0.05] });
  const bowl = wk.mesh(vcMat()); s.scene.add(bowl); s.extra.push({ dispose: () => disposeTree(bowl) });
  const ux = Math.sin(ang), uz = Math.cos(ang), front = cl / 2;
  const alongIn = -cl * 0.02, alongPeek = front + L * 0.02, outX = 0.08, outZ = bz + front * uz + L * 1.35;
  const tk = kit(); tk.add(roundedBox(0.075, 0.03, 0.045, 0.012, 6, 5), '#c98a4a', {}); for (const sx of [-1, 1]) for (const sz of [-1, 1]) tk.add(new THREE.SphereGeometry(0.021, 8, 6), '#c98a4a', { p: [sx * 0.04, 0, sz * 0.017] });
  const treat = tk.mesh(vcMat()); treat.scale.setScalar(0.55 + d3.height); treat.visible = false; s.scene.add(treat); s.extra.push({ dispose: () => disposeTree(treat) });
  s.put(bx + ux * alongIn, bz + uz * alongIn, ang); d3.root.visible = false;
  const span = Math.max(L * 2.5, ch * 1.7), dist = span / (2 * s.th) * 1.08;
  const wide = () => s.aim(0.1, ch * 0.9 + dist * 0.26, bz + dist, 0.02, ch * 0.4, bz);
  wide(); s.snap();
  s.sync = (o, dt) => { // { t, gate 0..1, wob, peek 0..1, out (seconds since it stepped out, or -1), expression, wag, look }
    gate.rotation.x = o.gate * 1.52; box.rotation.z = o.wob; d3.root.visible = o.t > 0.5;
    if (o.out < 0) { const a = lerp(alongIn, alongPeek, o.peek); s.act(o.crouch ? 'crawl' : 'stand'); d3.setPosture({ up: 0.25 * o.peek, crouch: 0.15 }); s.place(bx + ux * a, 0.02, bz + uz * a, dt, ang); wide(); }
    else {
      const u = sm(o.out / 1.15), a0x = bx + ux * alongPeek, a0z = bz + uz * alongPeek; d3.setPosture(null);
      s.place(lerp(a0x, outX, u), 0.02 * (1 - u), lerp(a0z, outZ, u), dt, u > 0.92 ? (o.out < 1.95 ? 0.95 : 0) : null, 8);
      treat.visible = o.out > 0.3 && o.out < 1.8; treat.position.set(outX + Math.sin(0.95) * L * 0.56, 0.015, outZ + Math.cos(0.95) * L * 0.56);
      s.act(o.out < 1.15 ? 'stand' : o.out < 1.95 ? 'eat' : o.out < 2.5 ? 'stand' : 'sit');
      if (o.out > 0.5) closeUp(s, outX, outZ, { top: 0.17, bottom: 0.62, wide: 1.5 });
    }
    d3.setExpression(o.expression); d3.setWag(o.wag); d3.lookAt(o.look ? s.toward(o.look, dist * 0.55) : s.eye());
  };
  s.mouth = () => s.screen(_v.set(bx + ux * (front + L * 0.16), ch * 0.45, bz + uz * (front + L * 0.16)));
  s.label = () => s.screen(_v.set(bx, ch * 1.02, bz));
  return s;
}

// ---------------------------------------------------------------- adopt-myself
export function createAdopt(dog, now) {
  const s = base('sofa', dog, now, { accessory: null }), d3 = s.d3, z0 = -0.55, z1 = 1.15;
  s.put(0, z0, 0); s.act('sit'); s.drop = 0.22; // bright open eyes
  const far = () => { const d = 2.9; s.aim(0, 1.0, z0 + d, 0, 0.42, z0); }; far(); s.snap();
  s.sync = (o, dt) => { // { phase, pt, petting, ptr, expression, wag, look, lean, cert 0..1 }
    if (o.phase === 'call') { s.place(0, 0, z0, dt, 0); s.act('sit'); far(); }
    else if (o.phase === 'run') { const u = clamp(o.pt / 0.95, 0, 1); s.act('stand'); s.place(0, 0, lerp(z0, z1, u * u * (2 - u)), dt, 0); closeUp(s, 0, z1, { top: 0.27, bottom: 0.92, wide: 1 }); s.rate = 3.4; }
    else {
      s.place(0, o.pt < 0.35 && o.phase === 'arms' ? Math.sin(o.pt / 0.35 * Math.PI) * d3.height * 0.25 : 0, z1, dt, 0); s.act('sit');
      closeUp(s, 0, z1, o.cert > 0 ? { top: 0.12, bottom: 0.6 } : { top: 0.27, bottom: 0.92, wide: 1 });
      d3.setPosture({ side: clamp(-o.lean * 0.12, -0.14, 0.14), tilt: clamp(o.lean * 0.16, -0.2, 0.2) });
    }
    s.stroke(o.petting ? o.ptr : null); d3.setExpression(o.expression); d3.setWag(o.wag); d3.lookAt(o.look ? s.toward(o.look, 0.8, o.petting ? 0.55 : 0.4) : s.eye());
  };
  // the new collar floats above it until you tap it, then settles round its neck: s.collar({ show, x, y, u: 0 floating .. 1 on })
  const R = d3.height * 0.21, ck = kit(); ck.add(new THREE.TorusGeometry(R, R * 0.14, 12, 36), '#d84a3a', { r: [Math.PI / 2, 0, 0] });
  ck.add(new THREE.CylinderGeometry(R * 0.3, R * 0.3, R * 0.08, 20), '#f2c14e', { p: [0, -R * 0.42, R * 1.12], r: [Math.PI / 2, 0, 0] });
  const band = ck.mesh(vcMat({ roughness: 0.5 })); band.visible = false; s.scene.add(band); s.extra.push({ dispose: () => disposeTree(band) });
  s.collar = o => {
    band.visible = o.show; if (!o.show) return;
    const f = s.ahead(o, s.camera.position.distanceTo(d3.anchor('collar', _w2))), nk = d3.anchor('collar', _w2); nk.z -= R * 0.9;
    band.position.lerpVectors(f, nk, o.u); band.rotation.set(lerp(0.5, 0.25, o.u), Math.sin(s.t * 1.6) * 0.35 * (1 - o.u), 0); band.scale.setScalar(lerp(0.95, 0.9, o.u));
  };
  s.wearCollar = () => { delete s.dopt.accessory; }; // from now on it wears what the save says (the red collar)
  return s;
}

// ---------------------------------------------------------------- going home
export function createGoHome(dog, fam, now) {
  const s = base('garden', dog, now, { home: null, warm: true, fov: 36, fence: false }), d3 = s.d3, L = d3.length;
  s.set.scene.traverse(o => { if (o.isLight && o.castShadow) { Object.assign(o.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, far: 26 }); o.shadow.camera.updateProjectionMatrix(); } });
  const home = makeHome(fam.home); const HZ = -5.2; home.group.position.set(0.35, 0, HZ); s.scene.add(home.group); s.extra.push(home);
  const door = { x: 0.35 + home.door.x, y: home.door.y, z: HZ + home.door.z }, win = { x: 0.35 + home.win.x, y: home.win.y, z: HZ + home.win.z, w: home.win.w, h: home.win.h };
  // a path of stepping stones from the lawn to the door
  const pk = kit(); for (let i = 0; i < 11; i++) { const u = i / 10; pk.add(roundedBox(0.7, 0.03, 0.42, 0.014, 10, 5), i % 2 ? '#ecd6b0' : '#e3c99e', { p: [lerp(0.25, door.x, sm(u * 1.2)) + (i % 2 ? 0.05 : -0.05), 0.012, lerp(2.7, door.z + 0.95, u)], r: [0, (i % 3 - 1) * 0.12, 0] }); }
  const path = pk.mesh(vcMat({ roughness: 1 }), { cast: false }); s.scene.add(path); s.extra.push({ dispose: () => disposeTree(path) });
  // bunting along the wall over the door, to welcome the dog
  const bk = kit(), bz = door.z + 0.16, bh = door.y + home.door.h + 0.62;
  for (let i = 0; i < 11; i++) {
    const u = (i + 0.5) / 11, y = bh - Math.sin(u * Math.PI) * 0.3, f = new THREE.ConeGeometry(0.11, 0.2, 3, 1); f.scale(1, 1, 0.08);
    bk.add(f, ['#f08a6a', '#f6cf6a', '#8fc3e6', '#9ccf9a'][i % 4], { p: [door.x + (u - 0.5) * 2.9, y - 0.1, bz], r: [Math.PI, 0, 0] });
    bk.add(new THREE.CylinderGeometry(0.007, 0.007, 0.28, 4).rotateZ(Math.PI / 2 + Math.cos(u * Math.PI) * -0.3), '#7a5a48', { p: [door.x + (u - 0.5) * 2.9, y, bz] });
  }
  const bunt = bk.mesh(vcMat({ side: THREE.DoubleSide })); s.scene.add(bunt); s.extra.push({ dispose: () => disposeTree(bunt) });
  // the family, waiting in a row; the youngest gets the first hug
  const n = fam.members.length; let hi = fam.members.findIndex(m => m.age === 'kid'); if (hi < 0) hi = 0;
  const ppl = fam.members.map(makeMember), gap = Math.min(0.62, 2.0 / Math.max(1, n));
  const others = ppl.map((_, i) => i).filter(i => i !== hi);
  const hug = { x: 0.02, z: 1.35 }, tiny = s.hh < 0.4 && ppl[hi].s > 0.8, dogHug = { x: hug.x + 0.3 * Math.min(1, ppl[hi].s * 1.05) + L * 0.17 + (tiny ? 0.06 : 0), z: hug.z + (tiny ? 0.42 : 0.2) }; // side by side, half turned to you: both faces show
  const spot = ppl.map((_, i) => i === hi ? { x: hug.x - 0.1, z: 0.95 } : { x: (others.indexOf(i) - (others.length - 1) / 2) * gap - 0.1, z: 0.35 });
  ppl.forEach((p, i) => { p.root.position.set(spot[i].x, 0, spot[i].z); p.yaw = 0; p.root.traverse(o => { if (o.isSkinnedMesh) o.castShadow = true; }); s.scene.add(p.root); s.extra.push(p); });
  const pets = fam.pets.slice(0, 2).map((kind, i) => { const p = makePet(kind, i); p.root.position.set(win.x + 0.6 + i * 0.35, 0, door.z + 0.9); s.scene.add(p.root); s.extra.push(p); return p; });
  const order = [...others, hi], T = { HUG: 1.9, IN: 3.9, STEP: 0.85, DUR: 2.6 }, starts = {}; order.forEach((i, j) => { starts[i] = T.IN + j * T.STEP; });
  T.first = starts[order[0]] + T.DUR - 0.5; T.dogStart = starts[hi] + 0.35; T.dogAt = T.dogStart + 2.9; s.T = T; s.hi = hi; s.starts = starts;
  const stepY = z => home.door.y * sm((door.z + 1.05 - z) / 0.5), run0 = { x: 0.5, z: 3.5 };
  s.put(run0.x, run0.z, -2.8);
  const doorstep = { x: door.x, z: door.z + 0.42 + L * 0.2 };
  const walk = (p, x, z, dt) => { const dx = x - p.root.position.x, dz = z - p.root.position.z, d = Math.hypot(dx, dz); if (d > 1e-4) p.yaw += clamp(wrap(Math.atan2(dx, dz) - p.yaw), -5 * dt, 5 * dt); p.root.position.set(x, stepY(z), z); p.root.rotation.y = p.yaw; return dt > 0 ? d / dt : 0; };
  // lamplight on its face at the window
  const lamp = new THREE.PointLight('#ffd9a0', 0, 1.6, 1.2); lamp.position.set(win.x + 0.2, win.y + 0.12, win.z + 0.26); s.scene.add(lamp);
  const sun0 = s.set.sun.intensity, hemi0 = s.set.hemi.intensity;
  let inside = false;
  s.sync = (o, dt) => { // { t, waveAt, closedAt, winAt, lookBack }
    const t = o.t, hugger = ppl[hi];
    // ---- people
    ppl.forEach((p, i) => {
      const st = starts[i], u = clamp((t - st) / T.DUR, 0, 1), past = t - st - T.DUR;
      if (past > 0.7) { p.root.visible = false; return; }
      let v = 0; p.pose = 'stand'; p.pet = 0; p.leashArm = 0;
      const step = i === hi ? sm((t - T.HUG + 0.9) / 0.6) : 1, sx = i === hi ? lerp(spot[i].x, hug.x - 0.12, step) : spot[i].x, sz = i === hi ? lerp(spot[i].z, hug.z, step) : spot[i].z;
      if (t < st) {
        v = walk(p, sx, sz, dt);
        const face = i === hi && t > T.HUG - 0.9 ? 0.85 : 0; p.yaw += clamp(wrap(face - p.yaw), -5 * dt, 5 * dt); p.root.rotation.y = p.yaw;
        if (i === hi && t > T.HUG - 0.25 && t < st - 0.1) { // kneels and wraps both arms round the dog
          p.pose = 'crouch'; p.bow = p.s > 0.8 ? clamp(0.45 - s.hh * 0.6, 0, 0.14) : 0; const k = sm((t - T.HUG + 0.25) / 0.35); p.pet = k; p.leashArm = k; p.petTarget = d3.anchor('back', p._a ||= new THREE.Vector3()); p.leashTarget = d3.anchor('collar', p._b ||= new THREE.Vector3());
        }
      } else { // up the path, through the door
        const uu = sm(u), tx = lerp(sx, door.x, Math.min(1, uu * 1.35)), tz = lerp(sz, door.z + 0.1, uu); v = walk(p, tx, past > 0 ? door.z + 0.1 - past * 1.6 : tz, dt);
      }
      p.wave = i !== hi && t > 0.4 && t < st - 0.3 && others.indexOf(i) % 2 === 0 ? 0.8 : 0;
      p.update(dt, v);
    });
    for (const p of pets) { p.update(dt); if (o.closedAt != null) p.root.visible = true; }
    // ---- door + windows
    const open = o.closedAt != null ? 1 - sm((t - o.closedAt) / 0.5) : sm((t - T.first) / 0.5); home.setDoor(open);
    home.setLit(o.closedAt != null ? sm((t - o.closedAt) / 0.7) : 0);
    // dusk falls a little as the lights come on
    const dusk = o.closedAt != null ? sm((t - o.closedAt - 0.2) / 1.4) : 0; s.set.sun.intensity = sun0 * (1 - 0.75 * dusk); s.set.hemi.intensity = hemi0 * (1 - 0.42 * dusk); lamp.intensity = o.winAt != null ? 1.5 * sm((t - o.winAt) / 0.6) : 0;
    // ---- the dog
    let look = s.eye(), exp = 'excited', wag = 1;
    if (t < T.HUG) { const u = clamp(t / T.HUG, 0, 1), e = 1 - Math.pow(1 - u, 1.7); s.act('stand'); s.place(lerp(run0.x, dogHug.x, e), 0, lerp(run0.z, dogHug.z, e), dt, u > 0.8 ? -0.35 : null, 9); look = hugger.head(_v); }
    else if (t < T.dogStart) { s.place(dogHug.x, 0, dogHug.z, dt, -0.35); s.act(t > T.HUG + 0.1 && t < T.dogStart - 0.4 ? 'sit' : 'stand'); exp = o.lookBack || t < T.HUG + 0.7 ? 'excited' : 'blissful'; }
    else if (t < T.dogAt) { const u = sm((t - T.dogStart) / (T.dogAt - T.dogStart)), z = lerp(dogHug.z, doorstep.z, u); s.act('stand'); s.place(lerp(dogHug.x, doorstep.x, Math.min(1, u * 1.3)), stepY(z), z, dt, null, 5); look = null; }
    else if (o.waveAt == null) { s.place(doorstep.x, stepY(doorstep.z), doorstep.z, dt, 0, 4); s.act(t > T.dogAt + 0.7 ? 'sit' : 'stand'); exp = (t - T.dogAt) % 4 < 2.6 ? 'curious' : 'happy'; wag = 0.55; d3.setPosture({ tilt: Math.sin((t - T.dogAt) * 1.1) * 0.2 }); }
    else {
      const w = t - o.waveAt;
      if (w < 1.9) { d3.setPosture(null); s.place(doorstep.x, stepY(doorstep.z), doorstep.z, dt, 0); s.act(w > 0.15 && w < 1.45 ? 'highfive' : 'sit'); }
      else if (!inside) { const u = clamp((w - 1.9) / 1.5, 0, 1), z = lerp(doorstep.z, door.z - 0.95, sm(u)); s.act('stand'); s.place(door.x, stepY(z), z, dt, w < 2.5 ? Math.PI : null, 6); look = null; if (u >= 1) inside = true; }
      else if (o.winAt == null) { d3.root.visible = false; }
      else { // up at the window, front paws on the sill
        const p = t - o.winAt, up = 1 - Math.pow(1 - clamp(p / 0.5, 0, 1), 3); d3.root.visible = true; s.act('sit'); d3.setPosture({ up: 0.3 });
        const k = clamp(win.w * 0.62 / (d3.height * 0.62), 1, 2.6); d3.root.scale.setScalar(k); // a big happy face, like it is pressed to the glass
        const y = win.y + win.h * 0.02 - s.hh * k; s.heading = 0; d3.root.rotation.y = 0; d3.setSpeed(0);
        d3.root.position.set(win.x, y - (1 - up) * win.h * 1.2 + Math.abs(Math.sin(p * 5)) * 0.03, win.z - 0.1 - L * 0.5 * k);
      }
    }
    if (o.winAt != null) look = _w2.copy(s.camera.position).setY(win.y - 1.5); // chin down, over the sill
    s.dogIn = inside; d3.setExpression(exp); d3.setWag(wag); d3.lookAt(look);
    // ---- camera: wide for the hug, along behind them, close on the doorstep, then the house, then the window
    if (o.winAt != null) { s.rate = 2.4; const d = (win.w * 0.5 + 0.2) / s.th; s.aim(win.x + 0.15, win.y + 0.15, win.z + d, win.x, win.y - 0.05, win.z); }
    else if (o.closedAt != null && t > o.closedAt + 0.5) { const mx = (win.x + door.x) / 2, d = (Math.abs(win.x - door.x) / 2 + 1.05) / s.th; s.rate = 1.7; s.aim(mx + 0.2, 1.8, door.z + d, mx, Math.max(1.5, win.y), door.z); }
    else if (o.waveAt != null && t - o.waveAt > 2.7) { s.rate = 2; s.aim(door.x - 0.1, 1.4, door.z + 5.4, door.x, home.door.y + 0.95, door.z); }
    else if (t > T.dogAt - 1.1) { s.rate = 2.2; { const d = 2.3 + s.hh * 2.1; s.aim(door.x + 0.42, home.door.y + 0.45 + s.hh, door.z + d, door.x + 0.05, home.door.y + s.hh * 0.5 + 0.12, door.z + 0.3); } }
    else if (t > T.HUG - 0.3 && t < T.IN) { s.rate = 2.0; const c = 0.42 + Math.max(s.hh, hugger.h * 0.42) * 0.35; s.aim(0.4, c + 0.55, 3.4 + hugger.h * 0.85 + s.hh * 0.6, 0.2, c - 0.08, hug.z); }
    else { s.rate = 1.7; s.aim(0.2, 1.75, 7.4, 0.15, 1.12, 0); }
  };
  s.win = () => s.screen(_v.set(win.x + win.w / 2, win.y + win.h / 2, win.z)); s.roof = () => s.screen(_v.set(0.35, home.height * 0.7, HZ + 1.5));
  s.aim(0.2, 1.75, 7.4, 0.15, 1.12, 0); s.snap();
  return s;
}
