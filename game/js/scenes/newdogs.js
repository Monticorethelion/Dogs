// Test screen for the sculpted dogs (Settings > Compare new and old dogs): the old dog next to the new one, or three new dogs
// of the breed together (young and old, both colours), with the frame rate shown. Nothing here touches the save. Drag empty space to look around, pinch to zoom,
// stroke a dog to pet it.
import { game } from '../game.js';
import { gfx, THREE } from '../gfx/gfx.js';
import { createCameraRig } from '../gfx/camera.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { loadSculpts, hasSculpt } from '../dog3d/sculpt.js';
import { BREEDS } from '../data/breeds.js';
import { MS_PER_DOG_MONTH } from '../config.js';
import { ui, text, panel, PAL } from '../ui.js';

const AGES = [['Puppy', 2.5], ['Young', 7], ['Adult', 30], ['Senior', 118]];
const POSES = [['Stand', 'stand'], ['Walk', 'stand', 0.32], ['Run', 'stand', 1.7], ['Sit', 'sit'], ['Lie down', 'lie'], ['Sleep', 'sleep'], ['Belly up', 'belly'], ['Bow', 'bow'], ['Beg', 'beg'], ['Shake', 'shake'], ['Dig', 'dig']];
const MOODS = [['Calm', 'neutral'], ['Happy', 'happy'], ['Excited', 'excited'], ['Curious', 'curious'], ['Sad', 'sad'], ['Sleepy', 'sleepy'], ['Blissful', 'blissful']];
const DOGS = ['husky', 'lab', 'mutt', 'corgi', 'shiba', 'dachshund', 'poodle', 'beagle', 'pug', 'collie'];

export const newdogs = {
  s: null,
  enter(params = {}) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf4e3cc); scene.fog = new THREE.Fog(0xf4e3cc, 6, 14);
    const sun = new THREE.DirectionalLight(0xfff0dc, 2.1); sun.position.set(-1.6, 3.2, 2.4); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 0.5, far: 8 });
    const fill = new THREE.DirectionalLight(0xd8e6ff, 0.45); fill.position.set(2, 1.2, -1.5);
    scene.add(new THREE.HemisphereLight(0xfff4e6, 0x9a7a5c, 1.25), sun, sun.target, fill);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 40), new THREE.MeshStandardMaterial({ color: 0xe9cfae, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    const rig = createCameraRig({ target: [0, 0.3, 0], yaw: 0.25, pitch: 0.2, dist: 2.4, fov: 38, minDist: 0.4, maxDist: 6, minPitch: -0.05, maxPitch: 1.4 });
    this.s = { scene, rig, floor, dogs: [], ready: false, trio: !!params.trio, breed: 0, age: 2, coat: 0, pose: 0, mood: 1, finger: null };
    gfx.use({ scene, camera: rig.camera, update: (dt) => { this.tick(dt); rig.update(dt); } });
    const s = this.s;
    this.pick(0);
  },
  exit() {
    const s = this.s; if (!s) return;
    for (const d of s.dogs) d.dispose();
    s.floor.geometry.dispose(); s.floor.material.dispose(); this.s = null;
  },

  // show another breed: its model is fetched the first time it is asked for, and its neighbours right after
  pick(step) {
    const s = this.s, n = DOGS.length, b = s.breed = (s.breed + step + n) % n; s.coat = 0; s.ready = false;
    loadSculpts([DOGS[b]]).then(() => { if (this.s !== s || s.breed !== b) return; s.ready = true; this.rebuild(true); loadSculpts([DOGS[(b + 1) % n], DOGS[(b + n - 1) % n]]); });
  },

  rebuild(aim) {
    const s = this.s; if (!s.ready) return;
    for (const d of s.dogs) d.dispose();
    s.dogs = [];
    const add = (breed, months, coat, sculpt, name) => {
      const b = BREEDS[breed];
      const d = createDog3D({ id: 't' + s.dogs.length, name: b.name, breed, birthAt: game.now() - months * MS_PER_DOG_MONTH, coat: b.coats[coat % b.coats.length],
        personality: { energy: 0.6, cuddly: 0.7, shy: 0.2, smart: 0.5 }, needs: { clean: 100, hunger: 80, thirst: 80, energy: 80, fun: 70 }, accessory: null, headwear: null }, { now: game.now(), idle: false, sculpt });
      d.tag = name; d.isNew = sculpt && hasSculpt(breed); s.scene.add(d.root); s.dogs.push(d); return d;
    };
    const br = DOGS[s.breed], mo = AGES[s.age][1];
    if (s.trio) { add(br, mo, s.coat, true, 'New'); add(br, mo < 6 ? 30 : 2.5, s.coat, true, 'New'); add(br, mo, s.coat + 1, true, 'New'); }
    else { add(br, mo, s.coat, false, 'Old'); add(br, mo, s.coat, true, 'New'); }
    const h = Math.max(...s.dogs.map(d => d.height));
    s.dogs.forEach((d, i) => { const n = s.dogs.length, u = i - (n - 1) / 2; d.root.position.set(u * h * (n > 2 ? 0.86 : 1.05) * (mo < 6 ? 1.2 : 1), 0, n > 2 && i === 1 ? h * 0.75 : 0); d.root.rotation.y = -u * 0.25 + 0.25; });
    this.applyPose();
    if (aim) this.aim(); else if (s.face && !s.trio) s.dogs[0].root.visible = false; // (still the close-up of the new dog)
  },
  aim() { const s = this.s, h = Math.max(...s.dogs.map(d => d.height)); s.rig.focus({ target: [0, h * 0.60, h * 0.1], yaw: 0.25, pitch: 0.16, dist: h * (s.trio ? 8.2 : 6.1) * (AGES[s.age][1] < 6 ? 1.25 : 1) }, 0); s.rig.snap(); s.face = false; for (const d of s.dogs) d.root.visible = true; },
  // close-up on the new dog's face and back again
  toggleFace() {
    const s = this.s; if (s.face) return this.aim();
    if (!s.trio) s.dogs[0].root.visible = false;
    const d = s.dogs[s.dogs.length > 2 ? 0 : 1], a = d.anchor('head', new THREE.Vector3()), b = d.anchor('nose', new THREE.Vector3());
    s.rig.focus({ target: [(a.x + b.x) / 2, (a.y + b.y) / 2 - a.distanceTo(b) * 0.4, (a.z + b.z) / 2], yaw: 0.3, pitch: 0.08, dist: a.distanceTo(b) * 6.6 }, 0.6); s.face = true;
  },
  applyPose() { const s = this.s; for (const d of s.dogs) { d.setAction(POSES[s.pose][1]); d.setExpression(MOODS[s.mood][1]); d.setPanting(s.mood === 2 ? 0.8 : 0); } },

  tick(dt) {
    const s = this.s, v = POSES[s.pose][2] || 0;
    for (const d of s.dogs) {
      d.setSpeed(v * Math.sqrt(9.8 * d.height * 0.8));
      if (!s.finger) d.lookAt(v ? null : s.rig.camera.position);
      d.update(dt, game.now());
    }
  },

  onDown(p) {
    const s = this.s, hits = gfx.pick(p, s.dogs.flatMap(d => d.hitMeshes));
    if (hits.length) { const d = s.dogs.find(x => x.hitMeshes.includes(hits[0].object)); s.finger = d; d.pet({ point: hits[0].point, region: d.regionAt(hits[0]), roll: true }); return; }
    s.rig.gesture.down(p);
  },
  onMove(p) {
    const s = this.s; if (!s.finger) return s.rig.gesture.move(p);
    const hits = gfx.pick(p, s.finger.hitMeshes); if (hits.length) s.finger.pet({ point: hits[0].point, region: s.finger.regionAt(hits[0]), roll: true });
  },
  onUp(p) { const s = this.s; if (s.finger) { s.finger.pet(null); s.finger = null; } else s.rig.gesture.up(p); },
  onCancel(p) { if (this.s.finger) this.onUp(p); else this.s.rig.gesture.cancel(); }, // the phone took the touch away: no finger is left on the screen

  draw(ctx) {
    const s = this.s; if (!s) return;
    const W = game.W, H = game.H || 960, S = this;
    panel(ctx, 70, 12, W - 140, 70, { r: 20 });
    text(ctx, s.ready ? `${BREEDS[DOGS[s.breed]].name}${s.trio ? ' family' : ''} · ${AGES[s.age][0]}` : 'Fetching the dog...', W / 2, 36, { size: 21, maxWidth: W - 170 });
    text(ctx, `${gfx.stats.fps} frames a second · sharpness ${Math.round(gfx.quality * 100)}%`, W / 2, 62, { size: 15, weight: 700, color: PAL.cocoa, maxWidth: W - 170 });
    ui.button(ctx, { id: 'nd_back', x: 10, y: 18, w: 52, h: 52, icon: 'back', style: 'secondary', onTap: () => S.onBack() });
    if (!s.trio && !s.face) for (const d of s.dogs) { // a name under each dog
      const q = gfx.toLogical(new THREE.Vector3(d.root.position.x, 0, d.root.position.z + d.height * 0.35)); if (q.behind) continue;
      text(ctx, d.isNew || d.tag === 'Old' ? d.tag : 'New (not loaded)', q.x, q.y + 34, { size: 22, color: PAL.ink, stroke: '#fff7ea' });
    }
    if (!s.ready) return;
    const bw = 124, bh = 50, g = 8, x0 = (W - bw * 4 - g * 3) / 2, y0 = H - 2 * (bh + g) - 14;
    const row = (y, items) => items.forEach((it, i) => { if (!it) return; const [id, label, fn] = it; ui.button(ctx, { id: 'nd_' + id, x: x0 + i * (bw + g), y, w: bw, h: bh, label, style: 'secondary', size: 17, onTap: fn }); });
    const next = (k, list, then) => () => { s[k] = (s[k] + 1) % list.length; then(); };
    for (const [i, id, icon, d] of [[0, 'prev', 'Prev', -1], [1, 'next', 'Next', 1]]) ui.button(ctx, { id: 'nd_' + id, x: x0 + i * (bw + 4) / 2, y: y0, w: bw / 2 - 2, h: bh, label: icon, style: 'secondary', size: 15, onTap: () => S.pick(d) }); // the breed before and after
    row(y0, [
      null,
      ['age', AGES[s.age][0], next('age', AGES, () => S.rebuild(true))],
      ['coat', 'Coat', () => { s.coat++; S.rebuild(); }],
      ['trio', s.trio ? 'Compare' : 'Three dogs', () => { s.trio = !s.trio; S.rebuild(true); }],
    ]);
    row(y0 + bh + g, [
      ['pose', POSES[s.pose][0], next('pose', POSES, () => S.applyPose())],
      ['mood', MOODS[s.mood][0], next('mood', MOODS, () => S.applyPose())],
      ['face', s.face ? 'Whole dog' : 'Face', () => S.toggleFace()],
      ['yawn', 'Yawn', () => s.dogs.forEach(d => d.yawn())],
    ]);
  },
  onBack() { game.go(game.state && game.state.dogs && game.state.dogs.length ? 'home' : 'title'); return true; },
};
