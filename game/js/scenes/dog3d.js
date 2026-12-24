// Dev scene: 3D dog gallery / turntable (?demo=basic&scene=dog3d). Owned by the dog piece.
// Drag empty space = orbit camera, pinch = zoom, drag ON the dog = pet it (region under the finger).
// Buttons: breed, age stage, action, expression, gait speed, view mode (one / breeds lineup / ages), accessory.
// Debug helpers (harness: {"eval":"g.scenes.dog3d.show({...})"}):
//   show({ breed, months, coat, action, expression, yaw, pitch, dist, pet: region|null, speed, wag, panting, dirty,
//          accessory, headwear, mode: 'one'|'breeds'|'ages', lod, look: 'camera'|null, t: seconds to simulate, freeze,
//          frame: n (whole dog), face: n (close-up on the head, after simulating t), showHand })
//   A yaw further than ~20 deg from the front keeps the dog looking along its body (true profiles) unless look:'camera';
//   lineup modes re-fit the whole group at the asked yaw / pitch.
//   step(seconds)  simulate deterministically (60 Hz) e.g. before a screenshot; freeze(true|false) stops real time
//   info()         { tris, calls, buildMs, height, length, ... } for the current dog(s)
import { game } from '../game.js';
import { gfx, THREE } from '../gfx/gfx.js';
import { createCameraRig } from '../gfx/camera.js';
import { createDog3D, ACTIONS, EXPRESSIONS } from '../dog3d/dog3d.js';
import { loadSculpts } from '../dog3d/sculpt.js';
import { BREED_IDS, BREEDS } from '../data/breeds.js';
import { MS_PER_DOG_MONTH } from '../config.js';
import { ui, text, PAL } from '../ui.js';

const STAGE_MONTHS = { puppy: 2.5, young: 8, adult: 30, senior: 118 };
const SPEEDS = [0, 'walk', 'trot', 'gallop'];
const ACCS = [[null, null], ['collar_red', null], ['bandana_picnic', 'bow_pink'], ['sweater_stripe', 'hat_beanie'], ['rare_shell_collar', 'hat_party'], ['bow_tie', 'hat_straw'], ['collar_star', 'hat_crown'], ['rare_moon_bandana', 'rare_jay_hat']];

function fakeDog(breed, months, coat = 0, i = 0) {
  const b = BREEDS[breed] || BREEDS.mutt;
  return {
    id: 'g_' + breed + i, name: b.name, breed, birthAt: game.now() - months * MS_PER_DOG_MONTH,
    coat: b.coats[coat % b.coats.length], personality: { energy: 0.6, cuddly: 0.7, shy: 0.2, smart: 0.5 },
    needs: { clean: 100, hunger: 80, thirst: 80, energy: 80, fun: 70 }, accessory: null, headwear: null,
  };
}

let floorTex = null;
function makeFloorTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#efd9bd'; x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#e6caa6'; x.fillRect(0, 0, 64, 64); x.fillRect(64, 64, 64, 64);
  x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(0, 0, 128, 3);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(12, 12);
  return t;
}

export const dog3d = {
  s: null, loadSculpts,
  enter(params = {}) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf4e3cc);
    scene.fog = new THREE.Fog(0xf4e3cc, 7, 16);
    const hemi = new THREE.HemisphereLight(0xfff4e6, 0x9a7a5c, 1.25);
    const sun = new THREE.DirectionalLight(0xfff0dc, 2.1);
    sun.position.set(-1.6, 3.2, 2.4); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
    const sc = sun.shadow.camera; sc.left = -2.2; sc.right = 2.2; sc.top = 2.2; sc.bottom = -2.2; sc.near = 0.5; sc.far = 8;
    const fill = new THREE.DirectionalLight(0xd8e6ff, 0.45); fill.position.set(2, 1.2, -1.5);
    scene.add(hemi, sun, sun.target, fill);
    floorTex = floorTex || makeFloorTex();
    const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 48), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    const rig = createCameraRig({ target: [0, 0.25, 0], yaw: 0.75, pitch: 0.3, dist: 1.6, fov: 38, minDist: 0.35, maxDist: 9, minPitch: -0.05, maxPitch: 1.5 });
    this.s = {
      scene, rig, sun, floor, dogs: [], mode: params.mode || 'one', breed: params.breed || 'corgi', stage: 'puppy', months: null, coat: 0,
      action: 0, expr: 0, speed: 0, acc: 0, petRegion: null, finger: null, fingerHit: null, paused: false, spin: false, lod: 0, look: 'camera',
      scroll: 0, extra: {},
    };
    this.rebuild();
    gfx.use({ scene, camera: rig.camera, update: (dt) => { if (!this.s.paused) this.tick(dt); rig.update(dt); } });
  },
  exit() {
    const s = this.s; if (!s) return;
    for (const d of s.dogs) d.dispose();
    s.floor.geometry.dispose(); s.floor.material.dispose();
    this.s = null;
  },

  monthsNow() { const s = this.s; return s.months ?? STAGE_MONTHS[s.stage]; },
  rebuild() {
    const s = this.s;
    for (const d of s.dogs) d.dispose();
    s.dogs = [];
    const [acc, head] = ACCS[s.acc];
    const add = (breed, months, x, z = 0, rot = 0) => {
      const dog = fakeDog(breed, months, s.coat, s.dogs.length);
      dog.accessory = s.extra.accessory !== undefined ? s.extra.accessory : acc;
      dog.headwear = s.extra.headwear !== undefined ? s.extra.headwear : head;
      if (s.extra.need) dog.need = s.extra.need;
      const lod = s.lodSet ? s.lod : s.mode === 'one' ? s.lod : 1; // lineups: the crowd LOD (as the game uses for groups)
      const d = createDog3D(dog, { now: game.now(), lod, idle: s.mode === 'one' && !s.extra.noIdle, sculpt: s.extra.sculpt !== false, gear: !!s.extra.need });
      d.root.position.set(x, 0, z); d.root.rotation.y = rot;
      s.scene.add(d.root); s.dogs.push(d);
      d.setAction(ACTIONS[s.action]); d.setExpression(EXPRESSIONS[s.expr]);
      return d;
    };
    if (s.mode === 'breeds') {
      // two staggered columns suit the portrait viewport; the camera is fitted to the whole group
      [...BREED_IDS].sort((a, b) => (BREEDS[a].size || 1) - (BREEDS[b].size || 1)).forEach((b, i) => { const col = i % 2, row = Math.floor(i / 2); add(b, this.monthsNow(), (col - 0.5) * 0.72, 2.2 - row * 1.0 + col * 0.5, col ? -0.35 : 0.35); });
      this.fit(0, 0.6);
    } else if (s.mode === 'ages') {
      const sz = (BREEDS[s.breed] || BREEDS.mutt).size;
      // a diagonal row (puppy front-left -> senior back-right): every dog stays visible from the front and the side
      const gx = 0.36 * sz + 0.1, gz = 0.42 * sz + 0.1;
      ['puppy', 'young', 'adult', 'senior'].forEach((st, i) => add(s.breed, STAGE_MONTHS[st], (i - 1.5) * gx, (1.5 - i) * gz, 0.4));
      this.fit(0.1, 0.42);
    } else {
      add(s.breed, this.monthsNow(), 0, 0, 0);
      const d = s.dogs[0];
      s.rig.goal.target.set(0, d.height * 0.65, 0.05);
    }
    s.rig.snap && s.rig.snap();
  },

  // Fit the camera (at yaw/pitch) so every dog is inside the free part of the screen (below the header, above the buttons).
  fit(yaw, pitch, top = 1.45) {
    const s = this.s, cam = s.rig.camera, pts = [];
    if (s.mode === 'one' && s.dogs[0]) { // a single dog: its real extents (nose, tail tip, head, paws) plus a margin
      // every anchor is padded by a rough body-part radius (head, ears, chest, paws), so nothing pokes out of frame
      const d = s.dogs[0], h = d.height, R = { nose: 0.16, tail: 0.12, head: 0.34, back: 0.28, collar: 0.26, pawL: 0.1, pawR: 0.1, pawHL: 0.1, pawHR: 0.1 };
      const act = d.action;
      for (const n of Object.keys(R)) {
        const v = d.anchor(n, new THREE.Vector3()), r = R[n] * h;
        for (const o of [[r, 0, 0], [-r, 0, 0], [0, r, 0], [0, -r, 0], [0, 0, r], [0, 0, -r]]) pts.push(new THREE.Vector3(v.x + o[0], Math.max(0, v.y + o[1]), v.z + o[2]));
        // one-shot leaps and digs travel: leave room for the whole move
        if (n === 'head' && (act === 'jump' || act === 'beg' || act === 'shakeoff')) pts.push(v.clone().add(new THREE.Vector3(0, h * (act === 'jump' ? 1.1 : 0.5), 0)));
        if (n === 'nose' && (act === 'dig' || act === 'sniff' || act === 'eat' || act === 'bow')) pts.push(v.clone().add(new THREE.Vector3(0, -h * 0.3, 0)), v.clone().add(new THREE.Vector3(0, h * 0.25, 0)));
      }
    } else for (const d of s.dogs) {
      const p = d.root.position, r = d.root.rotation.y, c = Math.cos(r), sn = Math.sin(r);
      for (const [lz, ly] of [[0.62, 0], [0.62, top], [-0.6, 0], [-0.6, top * 0.9]]) for (const lx of [-0.25, 0.25]) {
        const x = lx * d.length * 0.6, z = lz * d.length;
        pts.push(new THREE.Vector3(p.x + x * c + z * sn, ly * d.height, p.z - x * sn + z * c));
      }
    }
    const ctr = pts.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / pts.length);
    const H = game.H || 915, yTop = 1 - 2 * 80 / H, yBot = -1 + 2 * 150 / H;
    let dist = 4, target = ctr.clone(), v = new THREE.Vector3();
    for (let it = 0; it < 6; it++) {
      s.rig.focus({ target: target.toArray(), yaw, pitch, dist }, 0); s.rig.snap();
      cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      let mx = 0, y0 = 9, y1 = -9;
      for (const q of pts) { v.copy(q).project(cam); mx = Math.max(mx, Math.abs(v.x)); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      const k = Math.max(mx / 0.9, (y1 - y0) / (yTop - yBot));
      // re-centre vertically in the free band
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
      target.addScaledVector(up, ((y1 + y0) / 2 - (yTop + yBot) / 2) * dist * Math.tan(cam.fov * Math.PI / 360));
      dist *= k;
    }
    s.rig.focus({ target: target.toArray(), yaw, pitch, dist }, 0); s.rig.snap();
  },

  tick(dt) {
    const s = this.s;
    const sp = this.speedValue();
    s.scroll += sp * dt;
    // the floor scrolls under a running dog so planted feet can be checked against the grid
    if (floorTex) floorTex.offset.y = -s.scroll * 12 / 18 * (s.dogs[0] ? Math.cos(s.dogs[0].root.rotation.y) : 1) / 1;
    const cam = s.rig.camera.position;
    for (const d of s.dogs) {
      d.setSpeed(sp);
      if (s.look === 'camera' && !s.finger) d.lookAt(cam); else if (!s.finger) d.lookAt(null); // (keeps facing you while petted, as at home)
      if (s.petRegion) { // the hand stays where it first touched (in the dog's space), it does not chase the leaning head
        if (!d._petLocal || d._petRegion !== s.petRegion) { d._petLocal = d.root.worldToLocal(this.regionPoint(d, s.petRegion)); d._petRegion = s.petRegion; }
        d.pet({ point: d.root.localToWorld(d._petLocal.clone()), region: s.petRegion, roll: true });
      } else d._petLocal = null;
      d.update(dt, game.now());
    }
    if (s.spin) s.rig.goal.yaw += dt * 0.5;
    if (s.frame && s.dogs[0]) { // framed: keep a jumping dog's head in view
      const d = s.dogs[0], v = d.anchor('back', new THREE.Vector3());
      const want = s.frame.y + Math.max(0, v.y - s.frame.h * 1.02) * 0.85;
      s.rig.goal.target.y += (want - s.rig.goal.target.y) * Math.min(1, dt * 8);
    }
    if (s.mode === 'one' && s.dogs[0] && !s.lockCam) { const d = s.dogs[0]; s.rig.goal.target.y += (d.height * 0.62 - s.rig.goal.target.y) * Math.min(1, dt * 2); }
  },
  speedValue() {
    const s = this.s, d = s.dogs[0]; if (!d) return 0;
    const v = SPEEDS[s.speed]; if (typeof v === 'number') return v;
    const lg = d.height * 0.8;
    const fr = Math.sqrt(9.8 * lg);
    return { walk: 0.32, trot: 0.9, gallop: 1.9 }[v] * fr;
  },
  regionPoint(d, region) {
    const v = new THREE.Vector3();
    const h = d.height;
    if (region === 'head' || region === 'ears') { d.anchor('head', v); if (region === 'ears') v.x += h * 0.18; v.y += h * 0.02; }
    else if (region === 'chin') { d.anchor('mouth', v); v.y -= h * 0.08; v.z -= h * 0.06; }
    else if (region === 'back') { d.anchor('back', v); v.y += h * 0.02; }
    else if (region === 'belly') { d.anchor('back', v); v.y -= h * 0.5; v.x += h * 0.15; }
    else if (region === 'chest') { d.anchor('collar', v); v.z += h * 0.05; v.y -= h * 0.1; }
    else if (region === 'tail') d.anchor('tail', v);
    else { d.anchor('back', v); v.x += h * 0.3; v.y -= h * 0.25; }
    return v;
  },

  // ---------- debug helpers ----------
  show(o = {}) {
    const s = this.s; if (!s) return 'not in scene';
    let re = false;
    if (o.breed && o.breed !== s.breed) { s.breed = o.breed; re = true; }
    if (o.months !== undefined) { s.months = o.months; re = true; }
    if (o.stage) { s.stage = o.stage; s.months = null; re = true; }
    if (o.coat !== undefined) { s.coat = o.coat; re = true; }
    // the view mode is per call: lineups only when asked for ('one' otherwise, so a later single-dog call never stays in a lineup)
    const mode = o.mode || 'one';
    if (mode !== s.mode) { s.mode = mode; re = true; }
    if (o.lod !== undefined) { if (o.lod !== s.lod) re = true; s.lod = o.lod; s.lodSet = true; }
    if (o.acc !== undefined) { s.acc = o.acc; re = true; }
    if ('accessory' in o) { s.extra.accessory = o.accessory; re = true; }
    if ('headwear' in o) { s.extra.headwear = o.headwear; re = true; }
    if ('need' in o) { s.extra.need = o.need; re = true; }   // glasses, patch, cone, cart (special-needs gear)
    if ('sculpt' in o && !!o.sculpt !== (s.extra.sculpt !== false)) { s.extra.sculpt = !!o.sculpt; re = true; }  // false: the older code-built model
    if ('idle' in o) { s.extra.noIdle = !o.idle; re = true; }
    if (re) this.rebuild();
    for (const d of s.dogs) {
      if (o.action) d.setAction(o.action, { loop: o.loop ?? true, hold: !!o.hold });
      if (o.expression) d.setExpression(o.expression);
      if (o.wag !== undefined) d.setWag(o.wag);
      if (o.panting !== undefined) d.setPanting(o.panting);
      if (o.dirty !== undefined) d.setDirty(o.dirty);
    }
    const overlays = () => { for (const d of s.dogs) { if (o.bark) d.bark(); if (o.yawn) d.yawn(); if (o.sneeze) d.sneeze(); } };
    if (o.action) s.action = Math.max(0, ACTIONS.indexOf(o.action));
    if (o.expression) s.expr = Math.max(0, EXPRESSIONS.indexOf(o.expression));
    if (o.speed !== undefined) s.speed = typeof o.speed === 'number' ? (SPEEDS.indexOf(o.speed) >= 0 ? SPEEDS.indexOf(o.speed) : 0) : Math.max(0, SPEEDS.indexOf(o.speed));
    if ('pet' in o) { s.petRegion = o.pet || null; if (!o.pet) for (const d of s.dogs) d.pet(null); }
    // an explicit camera angle is respected: the dog keeps looking along its body (a profile stays a profile)
    // unless look: 'camera' is asked for; without a yaw it looks at the camera as before
    if ('look' in o) s.look = o.look;
    else if (o.yaw !== undefined) s.look = Math.abs(Math.atan2(Math.sin(o.yaw), Math.cos(o.yaw))) > 0.35 ? null : 'camera';
    else if (o.breed || o.stage || o.action) s.look = 'camera';
    const f = {};
    if (o.yaw !== undefined) f.yaw = o.yaw; if (o.pitch !== undefined) f.pitch = o.pitch; if (o.dist !== undefined) f.dist = o.dist;
    if (o.target) f.target = o.target;
    if (o.target) s.lockCam = true;
    s.frame = null;
    if (o.face && s.dogs[0]) { // close-up: aim at the head, let the dog turn toward the camera first (before bark / yawn
      const d = s.dogs[0];      // overlays and the simulated t), then simulate and aim again at the settled head
      const aim = () => { const v = d.anchor('head', new THREE.Vector3()), w = d.anchor('nose', new THREE.Vector3()); f.target = [(v.x + w.x) / 2, (v.y + w.y) / 2 - d._rig().L.hR * 0.55, (v.z + w.z) / 2]; };
      aim(); f.dist = (o.face === true ? 1 : o.face) * d._rig().L.hR * 8.5; s.lockCam = true;
      s.rig.focus(f, 0); s.rig.snap(); this.step(0.6); aim();
      overlays();
      if (o.t) { this.step(o.t); o = { ...o, t: 0 }; aim(); }
    } else overlays();
    if (o.frame && s.dogs[0]) {
      // fit the whole dog (any length, any yaw) into the free part of the screen, then follow it up into jumps
      if (o.t) { this.step(o.t); o = { ...o, t: 0 }; }
      const st = s.rig.state || {}, yaw = o.yaw ?? s.rig.goal.yaw ?? st.yaw ?? 0.75, pitch = o.pitch ?? s.rig.goal.pitch ?? st.pitch ?? 0.3;
      this.fit(yaw, pitch, 1.3);
      const k = o.frame === true ? 1 : o.frame;
      if (k !== 1) { s.rig.goal.dist *= k; s.rig.snap && s.rig.snap(); }
      s.lockCam = true; s.frame = { y: s.rig.goal.target.y, h: s.dogs[0].height };
      delete f.yaw; delete f.pitch; delete f.dist;
    }
    if (s.mode !== 'one' && (f.yaw !== undefined || f.pitch !== undefined) && f.dist === undefined && !f.target) {
      // lineups: re-fit the whole group at the asked angle (a side view of the ages grid must not cut dogs off)
      this.fit(f.yaw ?? s.rig.goal.yaw, f.pitch ?? s.rig.goal.pitch, s.mode === 'ages' ? 1.45 : 1.45);
      delete f.yaw; delete f.pitch;
    }
    if (Object.keys(f).length) { s.rig.focus(f, 0); s.rig.snap(); }
    if (o.spin !== undefined) s.spin = !!o.spin;
    if ('bind' in o) for (const d of s.dogs) d._bind = !!o.bind;
    if ('showHand' in o) s.showHand = !!o.showHand;
    if (o.t) this.step(o.t);
    if (o.freeze !== undefined) s.paused = !!o.freeze;
    return this.info();
  },
  step(sec) { const s = this.s; const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { this.tick(1 / 60); s.rig.update(1 / 60); } return true; },
  freeze(b = true) { this.s.paused = b; return b; },
  info() {
    const s = this.s, d = s.dogs[0];
    return { mode: s.mode, breed: s.breed, months: this.monthsNow(), action: d && d.action, expr: d && d.expression, dogs: s.dogs.length,
      tris: s.dogs.reduce((a, x) => a + x.info.tris, 0), calls: gfx.stats.calls, frameTris: gfx.stats.tris, buildMs: d && d.info.buildMs, modelMs: d && d.info.modelMs,
      height: d && +d.height.toFixed(3), length: d && +d.length.toFixed(3), petting: d && +d.petting.toFixed(2) };
  },

  // ---------- input ----------
  onDown(p) {
    const s = this.s;
    const hits = gfx.pick(p, s.dogs.flatMap(d => d.hitMeshes));
    if (hits.length) {
      const h = hits[0]; const d = s.dogs.find(x => x.hitMeshes.includes(h.object));
      s.finger = { d, id: p.id }; s.petRegion = null;
      d.pet({ point: h.point, region: d.regionAt(h), roll: true }); s.fingerHit = { p: { x: p.x, y: p.y }, region: d.regionAt(h) }; s.lastRegion = s.fingerHit.region;
      return;
    }
    s.rig.gesture.down(p);
  },
  onMove(p) {
    const s = this.s;
    if (s.finger) {
      const d = s.finger.d;
      const hits = gfx.pick(p, d.hitMeshes);
      if (hits.length) { const r = d.regionAt(hits[0]); d.pet({ point: hits[0].point, region: r, roll: true }); s.fingerHit = { p: { x: p.x, y: p.y }, region: r }; s.lastRegion = r; }
      d.lookAt(hits.length ? hits[0].point : null);
      return;
    }
    s.rig.gesture.move(p);
  },
  onUp(p) {
    const s = this.s;
    if (s.finger) { s.finger.d.pet(null); s.finger = null; s.fingerHit = null; return; }
    s.rig.gesture.up(p);
  },

  draw(ctx) {
    const s = this.s; if (!s) return;
    const W = game.W, H = game.H || 960;
    const d = s.dogs[0];
    ctx.save();
    ctx.fillStyle = 'rgba(255,250,242,0.82)'; ctx.fillRect(0, 0, W, 64);
    const name = s.mode === 'breeds' ? 'All breeds' : (BREEDS[s.breed] || BREEDS.mutt).name;
    text(ctx, `${name} · ${s.mode === 'ages' ? 'puppy → senior' : s.months != null ? s.months + ' mo' : s.stage}`, W / 2, 22, { size: 22, color: PAL.ink });
    const inf = d ? `${ACTIONS[s.action]} · ${EXPRESSIONS[s.expr]} · ${SPEEDS[s.speed] || 'idle'} · ${s.dogs.reduce((a, x) => a + x.info.tris, 0)} tris · ${gfx.stats.calls} calls` : '';
    text(ctx, inf, W / 2, 48, { size: 15, color: PAL.cocoa || '#6b4a3a', weight: 700 });
    if (s.fingerHit) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.strokeStyle = 'rgba(90,61,49,0.6)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(s.fingerHit.p.x, s.fingerHit.p.y, 18, 0, 7); ctx.fill(); ctx.stroke();
      text(ctx, s.fingerHit.region, s.fingerHit.p.x, s.fingerHit.p.y - 32, { size: 15 });
    }
    if (s.petRegion && d && s.showHand) { // (debug) where the scripted pet touches; off by default so it never covers the face
      const v = d._petLocal ? d.root.localToWorld(d._petLocal.clone()) : this.regionPoint(d, s.petRegion); const q = gfx.toLogical(v);
      ctx.strokeStyle = 'rgba(90,61,49,0.5)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(q.x, q.y, 6, 0, 7); ctx.stroke();
    }
    ctx.restore();
    // controls
    const bw = 124, bh = 46, gap = 8, y0 = H - 2 * (bh + gap) - 14;
    const row = (y, items) => { const tw = items.length * bw + (items.length - 1) * gap; let x = (W - tw) / 2; for (const it of items) { ui.button(ctx, { id: 'd3_' + it.id, x, y, w: bw, h: bh, label: it.label, style: it.style || 'secondary', size: 17, onTap: it.onTap, sound: false }); x += bw + gap; } };
    const S = this;
    row(y0, [
      { id: 'breed', label: s.mode === 'breeds' ? 'Lineup' : (BREEDS[s.breed] || {}).name?.split(' ')[0] || s.breed, onTap() { const i = BREED_IDS.indexOf(s.breed); s.breed = BREED_IDS[(i + 1) % BREED_IDS.length]; s.coat = 0; S.rebuild(); } },
      { id: 'age', label: s.mode === 'ages' ? 'All ages' : s.stage, onTap() { const k = Object.keys(STAGE_MONTHS); s.stage = k[(k.indexOf(s.stage) + 1) % k.length]; s.months = null; S.rebuild(); } },
      { id: 'act', label: ACTIONS[s.action], onTap() { s.action = (s.action + 1) % ACTIONS.length; s.dogs.forEach(d => d.setAction(ACTIONS[s.action])); } },
      { id: 'expr', label: EXPRESSIONS[s.expr], onTap() { s.expr = (s.expr + 1) % EXPRESSIONS.length; s.dogs.forEach(d => d.setExpression(EXPRESSIONS[s.expr])); } },
    ]);
    row(y0 + bh + gap, [
      { id: 'speed', label: SPEEDS[s.speed] || 'idle', onTap() { s.speed = (s.speed + 1) % SPEEDS.length; } },
      { id: 'mode', label: s.mode, onTap() { const m = ['one', 'breeds', 'ages']; s.mode = m[(m.indexOf(s.mode) + 1) % 3]; S.rebuild(); } },
      { id: 'acc', label: s.acc ? 'outfit ' + s.acc : 'no outfit', onTap() { s.acc = (s.acc + 1) % ACCS.length; s.extra = {}; S.rebuild(); } },
      { id: 'coat', label: 'coat ' + (s.coat + 1), onTap() { s.coat++; S.rebuild(); } },
    ]);
  },
  onBack() { game.go('home'); return true; },
};
