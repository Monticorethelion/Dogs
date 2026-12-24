// Scene: home, in 3D. A cosy toy-like room (room3d/room.js) where up to three dogs live (room3d/actor3d.js +
// the dog3d.js contract). Petting, feeding, water, treats, brushing, baths, toys (fetch with a thrown ball/disc
// flying in 3D, tug, squeaky), naps, poop clean-up, dog switcher, needs HUD (2D on top), neglect hiding/coaxing.
//
// Camera: 1-finger drag on empty floor/walls orbits (yaw limited: it is a room; walls between the camera and the
// room fold down, dollhouse style), pinch zooms. Tapping a dog focuses it; touching it brings the camera close,
// the dog steps over and turns to you, and stroking it pets it (d3.pet with the finger's 3D hit point).
// Double tap empty space or the "Room" button returns to the overview.
// Press and hold on empty floor, then draw: trick sign. Hold still longer: the dog follows your finger.
//
// Debug helpers (screenshots / critics), all on `home` (window.__game.scenes.home or g.scene):
//   home.cam(yaw, pitch, dist, [x,y,z]?)  home.overview()  home.focusDog(i, 'dog'|'near')  home.info()
//   home.debugPet(i, region, ms)  home.regionPoint(i, region)  home.slowDrag(points, ms)  home.setMode(mode, arg)
//   home.debugScrub(ms, rows)  home.debugThrow(power, side)  home.setHour(h)  home.debugShot() (live care-shot framing)
// Care moments (meal, drink, treat, fetch return, tug, brush, bath, a hiding dog) use a live "director" shot:
// setShot() re-solves the camera every frame from the dog's real body (its picking proxies) plus the bowl / toy,
// so the head and the thing it is busy with stay in the middle of the screen; other dogs are parked out of the
// shot and fade if they still overlap it. Slow frames are caught up in sub-steps, so the room runs in real time.
import { game } from '../game.js';
import { W, H, MAX_DOGS_AT_HOME } from '../config.js';
import { ui, PAL, font, text, panel, roundRect, icon, wrapText } from '../ui.js';
import { drawNav, NAV_H } from '../nav.js';
import { audio } from '../audio.js';
import { activeDog, clamp, useItem, hasItem, simHooks } from '../state.js';
import { TRICKS } from '../data/tricks.js';
import { ITEMS } from '../data/items.js';
import { gfx, THREE } from '../gfx/gfx.js';
import { createCameraRig } from '../gfx/camera.js';
import { ACTIONS } from '../dog3d/dog3d.js';
import { buildRoom } from '../room3d/room.js';
import { ROOM, randomSpot, legacyToFloor, pushOut, freeSpot, nearestFree, standSpot, bodyPush, noseOut, furniture, onStage } from '../room3d/layout.js';
import { Actor3D, solidSkip } from '../room3d/actor3d.js';
import { poopMesh, animatePoop, glowSprite, ringMesh, gloomMesh } from '../room3d/props.js';
import { disposeTree, canvasTex } from '../room3d/kit.js';
import { createFx } from '../home/fx.js';
import { homeBrain, poopDelay, releaseLocks, goNap, spotFor, foodColor, leaveBed, parkTasks, inCorridor, hideTasks, bowlSpot, hideSpot, onItsWay } from '../home/brain.js';
import { createPetting } from '../home/petting.js';
import { drawHud, actionIcon, HUD_H } from '../home/hud.js';
import { SHOPS } from '../shop/street.js';
import { drawToy } from '../room.js';
import { createThrow, createTug } from '../home/toys.js';
import { createPour, giveTreat, createBrush, createBath } from '../home/care.js';
import { drawPetTouch, drawSoftVignette } from '../home/closeup.js';

const R = (a, b) => a + Math.random() * (b - a);
const THROWABLE = new Set(['ball', 'disc', 'squeaky']);
const HIDE_AFTER_H = 10;
const FOV = 40;
// Fit the whole room across the (portrait) screen width, whatever the phone's aspect.
const OVERVIEW = { target: [0.0, 0.1, 0.02], yaw: 0.42, pitch: 0.62, dist: 6 };
const fitDist = (halfW = 1.78) => { const hf = Math.atan(Math.tan(FOV * Math.PI / 360) * (gfx.aspect || 0.45)); return clamp(halfW / Math.tan(hf), 0.6, 16); };
const overviewSpec = () => ({ ...OVERVIEW, dist: fitDist(1.68) }); // the floor fills the screen down to the action bar (the sides crop a little; drag to look around)
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _inv = new THREE.Matrix4();
const CUSHIONS = ROOM.cushions.map(c => ({ x: c.x, z: c.z, r: c.r }));
const KINDS_HEAD = new Set(['head', 'muzzle', 'ear']), KINDS_FRONT = new Set(['head', 'muzzle', 'ear', 'neck', 'torso']);
const _pc = new THREE.Vector3(), _ps = new THREE.Vector3(), _sb = new THREE.Vector3(), _sr = new THREE.Vector3(), _su = new THREE.Vector3(), _st = new THREE.Vector3();
const wrapA = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const bottomY = () => H - NAV_H - 96;

// Long absences leave a mark: accidents on the floor and a "we missed you" note for the home scene.
simHooks.push((state, now, dtH) => {
  if (dtH < 4 || !state.dogs || !state.dogs.length) return;
  state.home ??= {}; state.home.poops ??= [];
  const n = Math.min(3 - state.home.poops.length, Math.floor(dtH / 4));
  for (let i = 0; i < n; i++) { const p = randomSpot(20, { others: state.home.poops.filter(q => q.w) }); state.home.poops.push({ x: p.x, z: p.z, w: 1, at: now, seed: Math.random() }); }
  state.home.neglect = { at: now, hours: Math.round(dtH) };
});
// Neglect end point (dogs are never deleted): a dog left hungry or thirsty for many hours hides in a corner
// and won't play until it has been fed, watered and gently coaxed out (see coaxTap / onPetUnit).
simHooks.push((state, now) => {
  for (const d of state.dogs || []) if (!d.hiding && d.lowH >= HIDE_AFTER_H) d.hiding = { at: now, coax: 0 }; // lowH is counted in state.js
});

export const home = {
  actors: new Map(), list: [], mode: 'room', ctrl: null, pour: null, treat: null, press: null, finger: null, menu: null,
  fx: null, locks: { food: null, water: null, bed: null, cush0: null, cush1: null }, near: null, spot: null, focusK: { kind: 'overview', actor: null },

  enter(params = {}) {
    const st = game.state;
    st.home ??= {}; st.home.food ??= { item: null, amount: 0, happy: 0 }; st.home.water ??= 60; st.home.poops ??= [];
    st.decor ??= { wallpaper: 'cream', floor: 'wood', rug: null, bed: 'basic' };
    st.home.poops = st.home.poops.map(q => q.w ? q : { ...legacyToFloor(q, H), w: 1, at: q.at, seed: q.seed ?? Math.random() });
    for (const q of st.home.poops) if (!freeSpot(q.x, q.z, 0.06)) Object.assign(q, nearestFree(q.x, q.z)); // furniture may have moved since it was saved
    // ---- 3D world
    const scene = new THREE.Scene();
    scene.background = canvasTex(4, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#fbe9d6'); g.addColorStop(0.55, '#f6d9c0'); g.addColorStop(1, '#e9bfa0'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
    this.scene3 = scene;
    this.world3 = new THREE.Group(); scene.add(this.world3);
    this.room = buildRoom(st.decor, { toys: this.ownedToys() });
    scene.add(this.room.group);
    this.rig = createCameraRig({ ...overviewSpec(), fov: FOV, minPitch: 0.1, maxPitch: 1.25, minDist: 0.5, maxDist: 16, yawLimit: [-1.1, 1.1], bounds: { minX: -ROOM.HX + 0.15, maxX: ROOM.HX - 0.15, minZ: -ROOM.HZ + 0.15, maxZ: ROOM.HZ - 0.05 } });
    this.glow = glowSprite('rgba(255,236,190,1)', 0.1); this.glow.visible = false; scene.add(this.glow);
    this.selRing = ringMesh(0.3); this.selRing.visible = false; scene.add(this.selRing);
    this.poopMeshes = new Map(); this.gloom = new Map(); this.ripples = [];
    gfx.use({ scene, camera: this.rig.camera, update: dt => this.render3(dt) });
    // ---- logic
    this.fx = createFx(v => { const q = gfx.toLogical(v); return { x: q.x, y: q.y, behind: q.behind, dist: this.rig.camera.position.distanceTo(_v2.set(v.x, v.y, v.z)) }; });
    this.fx.avoid = () => this.faceCircles(); this.fx.top = HUD_H;
    this.actors = new Map(); this.list = [];
    this.locks = { food: null, water: null, bed: null, cush0: null, cush1: null };
    this.mode = 'room'; this.ctrl = null; this.pour = null; this.treat = null; this.press = null; this.finger = null; this.menu = null;
    this.near = null; this.focusK = { kind: 'overview', actor: null }; this.trail = null; this.lastTap = null; this.touches = new Map();
    this.maxOverlap = 0; this.hudFx = null; this.shot = null; this._chip = null; this._realT = 0;
    this.pet = createPetting(this.env());
    this.syncActors(true);
    { // start with your dog, close enough to touch, the room around it (not the far-off dollhouse view)
      const a = this.activeActor();
      if (a && !a.dog.hiding) {
        if (a.pose !== 'sleep' && !a.noFloorClamp) { // it comes to say hello on open floor, the room behind it
          const sp = this.nearSpot(a, { x: 0.15, z: 0.55 }); a.x = sp.x; a.z = sp.z; a.heading = 0.3;
          a.plan([{ type: 'pose', pose: 'sit', dur: 3.5, expression: 'happy', tailWag: 1, lookAt: 'camera', face: 'camera', onStart: x => { x.emote('heart', 1.4); x.squashImpulse(0.2); } }]);
        }
        this.focusK = { kind: 'dog', actor: a }; const f = this.midFrame(a); this.rig.focus({ target: f.target, dist: f.dist, pitch: f.pitch, yaw: f.yaw }, 0);
        this.focusK.at = { x: a.x, z: a.z };
      }
    }
    this.rig.snap();
    if (params.mode) this.setMode(params.mode, params.arg);
  },
  exit() {
    try {
      if (this.pet && this.pet.active) this.pet.end(true);
      for (const c of [this.ctrl, this.pour, this.treat]) if (c && c.dispose) c.dispose();
      this.ctrl = this.pour = this.treat = null;
      for (const a of this.list) { a.baseT = 0; a.dispose(); }
      this.actors = new Map(); this.list = [];
      if (this.room) this.room.dispose();
      if (this.scene3) { disposeTree(this.scene3); if (this.scene3.background && this.scene3.background.dispose) this.scene3.background.dispose(); }
    } catch (e) { console.error('home exit', e); }
    this.scene3 = null; this.room = null;
    game.save();
  },
  onBack() {
    if (this.menu) { this.menu = null; return true; }
    if (this.mode !== 'room') { this.setMode('room'); return true; }
    if (this.focusK.kind !== 'overview') { this.overview(); return true; }
    return false;
  },

  // ------------------------------------------------------------ helpers
  activeDog() { return activeDog(game.state); },
  activeActor() { const d = this.activeDog(); return d ? this.actors.get(d.id) : null; },
  env() {
    const self = this;
    return {
      get scene() { return self.scene3; }, get camera() { return self.rig.camera; },
      fx: self.fx, sfx: n => audio.play(n), now: () => game.now(), time: () => game.time,
      actors: () => self.list, active: () => self.activeActor(), toast: (m, ic) => ui.toast(m, { icon: ic }), save: () => game.save(), use: id => useItem(game.state, id),
      home: () => game.state.home, world: () => self.makeWorld(),
      camPos: () => self.rig.camera.position, camYaw: () => self.rig.state.yaw,
      focus: (f, s = 0.8) => { self.focusK = { kind: 'stage', actor: self.activeActor() }; self.rig.focus(f, s); },
      followDog: (a, kind, at) => self.setFocus(kind, a, at),
      shot: (kind, a, o) => self.setShot(kind, a, o), shotEnd: (kind) => self.endShot(kind), playView: () => self.playView(),
      rayPoint: (p, d) => { const c = this.rig.camera; c.updateMatrixWorld(); const v = new THREE.Vector3((p.x / W) * 2 - 1, -(p.y / H) * 2 + 1, 0.5).unproject(c); return v.sub(c.position).normalize().multiplyScalar(d).add(c.position); },
      planePoint: (p, y) => gfx.groundPoint(p, y),
      bottom: bottomY, fit: halfW => fitDist(halfW),
      nearUp: (a, o) => self.summon(a, { ...o, keep: true }), nearDown: (a, quick) => { if (self.near && (!a || self.near.actor === a)) self.dismissNear(quick); },
      onPetUnit: (a, info) => self.onPetUnit(a, info), onRough: (a) => self.onRough(a),
      nearSpot: (a, base) => self.nearSpot(a, base), onRoll: (a, on) => self.onBellyRoll(a, on), onRegion: (a, r) => self.onPetRegion(a, r), onGoOn: a => self.onGoOn(a),
    };
  },
  ownedToys() { const inv = game.state.inventory; return Object.keys(inv).filter(id => ITEMS[id] && ITEMS[id].kind === 'toy' && inv[id] > 0); },
  ownedFood() { const inv = game.state.inventory; return Object.keys(inv).filter(id => ITEMS[id] && (ITEMS[id].kind === 'food' || ITEMS[id].kind === 'treat') && inv[id] > 0); },

  syncActors(initial = false) {
    const dogs = game.state.dogs.slice(0, MAX_DOGS_AT_HOME);
    const ids = new Set(dogs.map(d => d.id));
    for (const [id, a] of [...this.actors]) if (!ids.has(id)) { a.dispose(); this.actors.delete(id); }
    dogs.forEach((d, i) => {
      let a = this.actors.get(d.id);
      if (!a) {
        const others = [...this.actors.values()].map(o => ({ x: o.x, z: o.z })).concat((game.state.home.poops || []).map(q => ({ x: q.x, z: q.z })));
        const sp = initial ? randomSpot(24, { others, front: i === 0 }) : { x: ROOM.HX - 0.3, z: ROOM.walk.z1 };
        a = new Actor3D(d, { x: sp.x, z: sp.z, heading: R(-0.6, 0.6) + 0.4, brain: homeBrain, now: game.now(), parent: this.world3 });
        Object.assign(a, standSpot(a.x, a.z, a.len));
        this.world3.add(a.holder);
        a.memo.poopIn = poopDelay(a, { now: game.now() }) * (initial ? R(0.5, 1) : 1);
        a.memo.emoteIn = R(2, 6); a.memo.pause = R(0.2, 2.5);
        this.actors.set(d.id, a);
        this.list = [...this.actors.values()];
        if (initial && d.needs.energy < 30 && !this.locks.bed) { goNap(a, this.makeWorld()); const B = ROOM.bed; a.x = B.x; a.z = B.z + B.r + 0.05; }
      } else a.dog = d;
    });
    this.list = [...this.actors.values()];
    if (initial) for (const a of this.list) if (a.dog.hiding) { // they have been hiding for a while: already tucked away
      const sp = hideSpot(a, this.list); a.x = sp.x; a.z = sp.z; a.heading = sp.face; a.memo.hid = true; a.memo.pause = 0;
      a.plan(hideTasks(a, this.makeWorld()));
    }
  },
  makeWorld() {
    const self = this, st = game.state;
    this.world = this.world || {};
    const fp = this.finger && this.mode === 'room' && !this.pet.active && this.press && this.press.kind === 'empty' ? gfx.groundPoint(this.finger) : null;
    Object.assign(this.world, {
      now: game.now(), actors: this.list, finger: fp ? { x: fp.x, z: fp.z } : null, fx: this.fx, sfx: n => audio.play(n),
      home: st.home, locks: this.locks, toys: this.ownedToys().filter(id => id !== (this.ctrl && this.ctrl.id)), save: () => game.save(),
      onPoop: (x, z, a) => self.addPoop(x, z, a), selected: this.activeActor(), bedSeat: this.room ? this.room.bedSeat : 0.09,
      camPos: this.rig ? this.rig.camera.position : null, rugSpot: !!st.decor.rug,
      extra: this.mode === 'bath' ? [{ x: ROOM.tub.x, z: ROOM.tub.z, r: 0.6 }] : null, spot: this.spot,
    });
    return this.world;
  },
  addPoop(x, z, a) {
    const st = game.state; if (st.home.poops.length >= 3) return;
    const w = ROOM.walk;
    for (let k = 0; k < 6; k++) { // never under anyone's paws
      const o = this.list.find(o => Math.hypot(o.x - x, o.z - z) < o.rad * 0.9 + 0.05 || Math.hypot(o.x - Math.sin(o.heading) * o.len * 0.3 - x, o.z - Math.cos(o.heading) * o.len * 0.3 - z) < 0.1);
      if (!o) break;
      const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz) || 1; x = o.x + dx / d * (o.rad + 0.1); z = o.z + dz / d * (o.rad + 0.1);
    }
    if (!freeSpot(clamp(x, w.x0, w.x1), clamp(z, w.z0, w.z1), 0.06)) { const p = nearestFree(x, z); x = p.x; z = p.z; }
    st.home.poops.push({ x: clamp(x, w.x0, w.x1), z: clamp(z, w.z0, w.z1), w: 1, at: game.now(), seed: Math.random() });
    this.fx.burst3('poof', _v.set(x, 0.05, z), 3, { speed: [0.05, 0.2], size: 26, life: 0.6, color: 'rgba(255,255,255,0.8)' });
    audio.play('pop');
    if (a.stage(game.now()) === 'puppy' && !this._toldPoop) { this._toldPoop = true; ui.toast(`Oops! ${a.dog.name} had a little accident. Tap to tidy.`); }
    game.save();
  },

  // ------------------------------------------------------------ camera
  setFocus(kind, a = null, at = null) {
    const rig = this.rig; if (!rig) return;
    this.focusK = { kind, actor: a };
    if (kind === 'overview') { this._ovHold = this.overviewFit(); this._ovT = 0; rig.focus(this._ovHold, 0.9); return; }
    if (!a) return;
    a.chest(_v);
    const yaw = clamp(rig.state.yaw, -0.95, 0.95);
    if (kind === 'dog' && a.dog.hiding && !a.memo.near) { this.setShot('hide', a, { until: x => !x.dog.hiding || !!x.memo.near, body: 'whole', fill: 0.42, fillW: 0.5, pitch: 0.36, hide: hideSpot(a, this.list), secs: 0.9 }); return; }
    if (kind === 'belly' || kind === 'petside') { const f = this.petFrame(a, kind); this.focusK.yaw = f.yaw; this.focusK.pitch = f.pitch; rig.focus({ target: f.target, dist: f.dist, pitch: f.pitch, yaw: f.yaw }, 1.0); }
    else if (kind === 'near') { const f = this.nearFrame(a, { at }); rig.focus({ target: [f.x, f.y, f.z], dist: f.dist, pitch: f.pitch, yaw: f.yaw }, 0.85); }
    else if (kind === 'meal') { const B = a.isDoing('drink') ? ROOM.water : ROOM.food; this.setShot('meal', a, { bowl: B }); }
    else { const f = this.midFrame(a); rig.focus({ target: f.target, dist: f.dist, pitch: f.pitch, yaw: f.yaw }, 0.8); this.focusK.at = { x: a.x, z: a.z }; }
  },
  // The everyday "with your dog" shot: the dog large in the lower middle of the screen, standing on the floor
  // and rug, with the room around and behind it (the overview is one tap away on the Room button).
  //   midFrame(a, { keep }) -> { target:[x,y,z], dist, pitch, yaw }   keep: hold the current yaw / distance
  midFrame(a, { keep = false } = {}) {
    const tanV = Math.tan(FOV * Math.PI / 360), tanH = tanV * (gfx.aspect || 0.45);
    const halfW = clamp(a.len * 0.62 + 0.08, 0.26, 0.85); // the dog spans roughly half the screen width
    a.chest(_v); const cx = _v.x, cz = _v.z, cy = a.base + a.h * 0.55;
    const ys = HUD_H + (bottomY() - HUD_H) * 0.6; // the dog sits a little below the middle of the free band
    const frame = (yaw, pitch, dist) => {
      const off = (ys - H / 2) / H * 2 * dist * tanV, cp = Math.cos(pitch), sp = Math.sin(pitch);
      // camera up vector for this yaw / pitch: moving the target along it moves the dog down the screen
      return { target: [cx - Math.sin(yaw) * sp * off, cy + cp * off, cz - Math.cos(yaw) * sp * off], dist, pitch, yaw };
    };
    if (keep) return frame(this.rig.goal.yaw, this.rig.goal.pitch, this.rig.goal.dist);
    // how well a view works: floor (not the void outside the room) right down to the action bar, room depth behind
    // the dog, nothing tall and no other dog between the lens and it, and not a big swing from where we look now
    const ndcB = 1 - 2 * bottomY() / H, cur = clamp(this.rig ? this.rig.goal.yaw : 0.4, -1.05, 1.05);
    const score = f => {
      const { yaw, pitch, dist } = f, cp = Math.cos(pitch), sp = Math.sin(pitch), T = f.target;
      const bx = Math.sin(yaw) * cp, by = sp, bz = Math.cos(yaw) * cp, rx = Math.cos(yaw), rz = -Math.sin(yaw), ux = -Math.sin(yaw) * sp, uy = cp, uz = -Math.cos(yaw) * sp;
      const Cx = T[0] + bx * dist, Cy = T[1] + by * dist, Cz = T[2] + bz * dist;
      let s = -Math.abs(yaw - cur) * 0.5;
      for (const nx of [-1, 0, 1]) { // the bottom edge of the view: on the floor, inside the room
        const dx = -bx + rx * nx * tanH + ux * ndcB * tanV, dy = -by + uy * ndcB * tanV, dz = -bz + rz * nx * tanH + uz * ndcB * tanV;
        if (dy >= -1e-3) { s -= 3; continue; }
        const t = -Cy / dy, gx = Cx + dx * t, gz = Cz + dz * t;
        s -= Math.max(0, Math.abs(gx) - (ROOM.HX - 0.05)) * 6 + Math.max(0, gz - (ROOM.HZ - 0.05)) * 6 + Math.max(0, -ROOM.HZ - gz) * 6;
      }
      const sp2 = { x: cx, z: cz, cam: { x: Cx, z: Cz } };
      for (const fu of furniture()) if (fu.h > 0.3 && inCorridor(fu.x, fu.z, sp2, fu.r + 0.15)) s -= 4;
      for (const o of this.list) if (o !== a && inCorridor(o.x, o.z, sp2, o.rad + 0.15)) s -= o.pose === 'sleep' || o.isDoing('eat') || o.isDoing('drink') ? 2 : 1;
      // room behind the dog (not a wall right behind it)
      const vx = -Math.sin(yaw), vz = -Math.cos(yaw); let tb = 9;
      if (vx < -1e-3) tb = Math.min(tb, (-ROOM.HX - cx) / vx); if (vx > 1e-3) tb = Math.min(tb, (ROOM.HX - cx) / vx); if (vz < -1e-3) tb = Math.min(tb, (-ROOM.HZ - cz) / vz);
      return s + Math.min(tb, 2) * 0.6;
    };
    let best = null, bs = -1e9;
    for (const zoom of [1, 0.85, 0.72]) {
      const dist = clamp(halfW / tanH * zoom, 1.2, 5.2);
      for (const pitch of [0.36, 0.46, 0.56]) for (let yaw = -1.05; yaw <= 1.0501; yaw += 0.075) {
        const f = frame(yaw, pitch, dist), sc = score(f) - (1 - zoom) * 2 - (pitch - 0.36) * 2;
        if (sc > bs) { bs = sc; best = f; }
      }
      if (bs > -0.6) break;
    }
    return best;
  },
  // The overview slides (and backs off a little if it must) so that every dog fits across a tall phone screen.
  overviewFit() {
    const T = OVERVIEW.target, base = overviewSpec(), n = this.list.length; if (!n) return base;
    const c = Math.cos(base.yaw), s = Math.sin(base.yaw); let r0 = 1e9, r1 = -1e9, f = 0, reach = 0;
    for (const a of this.list) { const r = a.x * c - a.z * s; r0 = Math.min(r0, r - a.len * 0.5); r1 = Math.max(r1, r + a.len * 0.5); const d = a.x * s + a.z * c; f += d / n; reach = Math.max(reach, d); }
    const near = 1 - Math.max(0, reach) * Math.cos(base.pitch) / base.dist; // a dog nearer the lens needs more room
    const halfW = clamp((r1 - r0) / 2 / near + 0.1, n === 1 && this.list[0].h < 0.3 ? 1.35 : 1.68, 2.35), slack = Math.max(0, halfW - (r1 - r0) / 2 / near);
    const mid = (r0 + r1) / 2, r = clamp(mid * 0.5, mid - slack, mid + slack), d = clamp(f * 0.3, -0.35, 0.35);
    return { ...base, target: [T[0] + r * c + d * s, T[1], T[2] - r * s + d * c], dist: fitDist(halfW) };
  },
  overview() { this.dismissNear(true); this.setFocus('overview'); },
  playView() { if (this.mode !== 'throw') return; this.shot = null; this.focusK = { kind: 'play', actor: null }; this.rig.focus({ target: [0.05, 0.22, 0.05], dist: fitDist(1.85), pitch: 0.55, yaw: clamp(this.rig.goal.yaw, -0.6, 0.6) }, 0.8); },
  mealDist(a, sep) { const tanV = Math.tan(FOV * Math.PI / 360), tanH = tanV * (gfx.aspect || 0.45); return clamp(Math.max((a.len + 0.25 + sep * 0.5) / (0.85 * 2 * tanH), (a.h * 1.3 + 0.1) / (0.5 * 2 * tanV)), 0.8, 4.5); },
  updateCam(dt) {
    const rig = this.rig, f = this.focusK, a = f.actor;
    if (rig.gesture.active && this.press && this.press.kind === 'camera') return;
    if (f.kind === 'overview') { // hold still until the dogs have really moved, then settle on a new view
      const now = this.overviewFit(); let o = this._ovHold;
      if (!o || Math.hypot(now.target[0] - o.target[0], now.target[2] - o.target[2]) > 0.4 || now.dist > o.dist * 1.06 || (now.dist < o.dist * 0.88 && (this._ovT += dt) > 4)) { o = this._ovHold = now; this._ovT = 0; }
      const k = Math.min(1, dt * 0.9); rig.goal.target.lerp(_v.fromArray(o.target), k); rig.goal.dist += (o.dist - rig.goal.dist) * k; return; }
    if (!a || !this.list.includes(a)) return;
    if (f.kind === 'shot') { this.updateShot(dt); return; }
    a.chest(_v);
    if (f.kind === 'belly' || f.kind === 'petside') { // the whole dog (legs, paws, face) stays framed as it rolls / leans
      const fr = this.petFrame(a, f.kind, f), k = Math.min(1, dt * 2.2);
      rig.goal.target.lerp(_v.copy(fr.target), k); rig.goal.dist += (fr.dist - rig.goal.dist) * k;
      rig.goal.yaw += (fr.yaw - rig.goal.yaw) * k; rig.goal.pitch += (fr.pitch - rig.goal.pitch) * k;
    }
    else if (f.kind === 'near') { // keep the dog's face and body filling the middle of the screen
      const fr = this.nearFrame(a, { keepYaw: true, live: true });
      rig.goal.target.lerp(_v.set(fr.x, fr.y, fr.z), Math.min(1, dt * 3));
    }
    else if (f.kind === 'meal') { // frame the bowl and the dog together (it may still be trotting over)
      const B = a.isDoing('drink') ? ROOM.water : ROOM.food, dx = _v.x - B.x, dz = _v.z - B.z, sep = Math.hypot(dx, dz);
      if (sep > 0.9) _v.y = a.h * 0.55; // still trotting over: stay on the dog, the bowl comes into frame as it arrives
      else _v.set((B.x + _v.x) / 2, a.h * 0.45, (B.z + _v.z) / 2);
      rig.goal.target.lerp(_v, Math.min(1, dt * 2.5));
      rig.goal.dist += (this.mealDist(a, sep > 0.9 ? 0.3 : sep) - rig.goal.dist) * Math.min(1, dt * 2);
    }
    else if (f.kind === 'dog') {
      // the dog settled somewhere else: pick a fresh angle for it there (floor to the bottom, room behind it)
      if (!a.moving && !rig.gesture.active && f.at && Math.hypot(a.x - f.at.x, a.z - f.at.z) > 0.6 && !a.dog.hiding) { f.at = { x: a.x, z: a.z }; const fr = this.midFrame(a); rig.focus({ target: fr.target, dist: fr.dist, pitch: fr.pitch, yaw: fr.yaw }, 1.1); return; }
      const fr = this.midFrame(a, { keep: true }); rig.goal.target.lerp(_v.set(fr.target[0], fr.target[1], fr.target[2]), Math.min(1, dt * 2.5)); }
    else if (f.kind === 'stage' && (this.mode === 'tug' || this.mode === 'brush' || this.mode === 'bath')) { _v.y = a.base + a.h * 0.72; rig.goal.target.lerp(_v, Math.min(1, dt * 2)); }
  },
  // ------------------------------------------------------------ live "director" shots for care moments
  // The shot is solved every frame from the dog's live head / mouth / body anchors plus the thing it is busy with
  // (bowl, biscuit, toy, rope), so the whole head and that thing stay in the middle of the screen until it ends.
  //   setShot(kind, a, { bowl, item: () => [Vector3], body: 'head'|'front'|'whole', yaw, pitch, fill, fillW, until, onEnd })
  setShot(kind, a, o = {}) {
    if (!a || !this.rig) return;
    const s = { kind, actor: a, t: 0, bowl: o.bowl || null, item: o.item || null, body: o.body || 'front', fill: o.fill ?? 0.56, fillW: o.fillW ?? 0.74,
      pitch: o.pitch ?? 0.42, hide: o.hide || null, minD: o.minD ?? 0.55 + a.h * 1.3, until: o.until || null, onEnd: o.onEnd || null, freeze: o.freeze || null, center: o.center || null };
    if (s.bowl) s.pitch = 0.3; // low, at the dog's eye level
    s.yaw = o.yaw ?? this.shotYaw(a, s);
    this.shot = s; this.focusK = { kind: 'shot', actor: a };
    const f = this.solveShot(s);
    this.rig.focus({ target: f.target, dist: f.dist, yaw: s.yaw, pitch: s.pitch }, o.secs ?? 0.75);
  },
  endShot(kind) { const s = this.shot; if (!s || (kind && s.kind !== kind)) return; this.shot = null; if (this.focusK.kind === 'shot') { const a = s.actor; if (s.onEnd) s.onEnd(a); else this.setFocus(this.list.includes(a) ? 'dog' : 'overview', a); } },
  // A side that shows the dog's face (3/4 view) with the bowl beside it, from inside the room.
  shotYaw(a, s) {
    const lim = 1.05, cur = clamp(this.rig.goal.yaw, -lim, lim);
    if (s.hide) { // look at its face from the open room: nothing tall (but its own hidey place) between the lens and the dog
      const H0 = s.hide; let best = cur, bs = -1e9;
      for (let y = -lim; y <= lim + 1e-6; y += 0.075) {
        const cam = { x: a.x + Math.sin(y) * 3.2, z: a.z + Math.cos(y) * 3.2 }, sp = { x: a.x, z: a.z, cam };
        let sc = -Math.abs(wrapA(y - H0.face)) * 1.2 - Math.abs(y - cur) * 0.2;
        for (const f of furniture()) if (f.h > 0.3 && f.k !== H0.under && inCorridor(f.x, f.z, sp, f.r + 0.3)) sc -= 4;
        if (sc > bs) { bs = sc; best = y; }
      }
      return best;
    }
    if (s.bowl) {
      const B = s.bowl, sp = bowlSpot(a, B), fa = Math.atan2(B.x - sp.x, B.z - sp.z);
      let best = cur, bs = -1e9;
      // low and nearly in profile, a touch from the front: the muzzle in the bowl, the eye and ear all show (from the
      // front or above, the head dipped into the bowl shows only the top of the skull)
      for (const side of [-1, 1]) for (const off of [0.6, 0.75, 0.9, 1.05, 1.2]) { const y = wrapA(fa + side * off); if (Math.abs(y) > 1.1) continue; const sc = -Math.abs(off - 0.8) - Math.abs(y - cur) * 0.05; if (sc > bs) { bs = sc; best = y; } }
      return best;
    }
    return cur;
  },
  // The dog's real silhouette: its picking proxies (head, muzzle, ears, neck, torso, legs, tail) as spheres, each
  // pushed as a centre and six extreme points. kinds: Set of proxy kinds or null for all.
  proxyPoints(a, kinds, out, n0 = 0) {
    let n = n0; const P = out;
    for (const m of a.d3.hitMeshes) {
      const k = m.userData.kind; if (kinds && !kinds.has(k)) continue;
      m.getWorldPosition(_pc); m.getWorldScale(_ps); const r = Math.max(_ps.x, _ps.y, _ps.z) * 0.92;
      if (n + 7 > P.length) for (let i = 0; i < 7; i++) P.push(new THREE.Vector3());
      P[n++].copy(_pc); P[n++].set(_pc.x + r, _pc.y, _pc.z); P[n++].set(_pc.x - r, _pc.y, _pc.z); P[n++].set(_pc.x, _pc.y + r, _pc.z);
      P[n++].set(_pc.x, Math.max(a.base, _pc.y - r), _pc.z); P[n++].set(_pc.x, _pc.y, _pc.z + r); P[n++].set(_pc.x, _pc.y, _pc.z - r);
    }
    return n;
  },
  shotPoints(s) {
    const a = s.actor, P = this._shotP ??= [];
    if (s.bowl) { // still crossing the room to its bowl: hold a calm view of the bowl being filled, with floor for the dog to walk in on
      const B = s.bowl, dx = a.x - B.x, dz = a.z - B.z, d = Math.hypot(dx, dz);
      if (d > 0.9 + a.len) {
        const q = [], u = (0.45 + a.len) / d, add = (x, y, z) => q.push(new THREE.Vector3(x, y, z));
        add(B.x - B.r, 0.02, B.z); add(B.x + B.r, 0.02, B.z); add(B.x, 0.08, B.z - B.r); add(B.x, 0.08, B.z + B.r);
        add(B.x + dx * u, 0, B.z + dz * u); add(B.x + dx * u, a.h, B.z + dz * u);
        if (s.item) for (const m of s.item(a) || []) if (m) add(m.x, m.y, m.z);
        return q;
      }
    }
    let n = this.proxyPoints(a, s.body === 'whole' ? null : s.body === 'front' ? KINDS_FRONT : KINDS_HEAD, P);
    const put = (x, y, z) => { if (n >= P.length) P.push(new THREE.Vector3()); P[n++].set(x, y, z); };
    a.mouth(_v); put(_v.x, _v.y, _v.z);
    if (s.body !== 'head') { a.chest(_v); put(_v.x, a.base + 0.005, _v.z); }
    if (s.bowl) { const B = s.bowl; put(B.x - B.r, 0.02, B.z); put(B.x + B.r, 0.02, B.z); put(B.x, 0.08, B.z - B.r); put(B.x, 0.08, B.z + B.r); }
    if (s.item) for (const q of s.item(a) || []) if (q) put(q.x, q.y, q.z);
    return P.slice(0, n);
  },
  solveShot(s) {
    const pts = this.shotPoints(s), yaw = s.yaw, pitch = s.pitch;
    const tanV = Math.tan(FOV * Math.PI / 360), tanH = tanV * (gfx.aspect || 0.45);
    const y0 = HUD_H + 26, y1 = bottomY() - 18, yc = (y0 + y1) / 2, tyc = (1 - 2 * yc / H) * tanV, half = (y1 - y0) / H * tanV;
    const cp = Math.cos(pitch), b = _sb.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp), r = _sr.set(Math.cos(yaw), 0, -Math.sin(yaw)), u = _su.crossVectors(b, r);
    const T = _st.set(0, 0, 0); for (const q of pts) T.add(q); T.multiplyScalar(1 / pts.length);
    let D = 1.5;
    for (let it = 0; it < 5; it++) {
      let x0 = 1e9, x1 = -1e9, yy0 = 1e9, yy1 = -1e9;
      for (const q of pts) { _v2.copy(q).sub(T); const x = _v2.dot(r), y = _v2.dot(u); x0 = Math.min(x0, x); x1 = Math.max(x1, x); yy0 = Math.min(yy0, y); yy1 = Math.max(yy1, y); }
      const cx = (x0 + x1) / 2, cy = (yy0 + yy1) / 2;
      let need = s.minD;
      for (const q of pts) { _v2.copy(q).sub(T); const x = _v2.dot(r) - cx, y = _v2.dot(u) - cy, z = _v2.dot(b); need = Math.max(need, Math.abs(x) / (s.fillW * tanH) + z, Math.abs(y) / (s.fill * half) + z); }
      D = clamp(need, s.minD, 4.5);
      let sx0 = 1e9, sx1 = -1e9, sy0 = 1e9, sy1 = -1e9;
      for (const q of pts) { _v2.copy(q).sub(T); const z = D - _v2.dot(b), sx = _v2.dot(r) / z, sy = _v2.dot(u) / z; sx0 = Math.min(sx0, sx); sx1 = Math.max(sx1, sx); sy0 = Math.min(sy0, sy); sy1 = Math.max(sy1, sy); }
      T.addScaledVector(r, (sx0 + sx1) / 2 * D).addScaledVector(u, ((sy0 + sy1) / 2 - tyc) * D);
    }
    return { target: T, dist: D };
  },
  debugShot() { const s = this.shot; if (!s) return null; const f = this.solveShot(s); const pts = this.shotPoints(s).map(q => gfx.toLogical(q)).map(q => [Math.round(q.x), Math.round(q.y)]); return { kind: s.kind, yaw: s.yaw, goal: { t: this.rig.goal.target.toArray().map(v => +v.toFixed(2)), d: +this.rig.goal.dist.toFixed(2), yaw: +this.rig.goal.yaw.toFixed(2) }, solved: { t: f.target.toArray().map(v => +v.toFixed(2)), d: +f.dist.toFixed(2) }, pts, H, aspect: gfx.aspect }; },
  updateShot(dt) {
    const s = this.shot, rig = this.rig;
    if (!s || !this.list.includes(s.actor)) { this.shot = null; this.focusK = { kind: 'overview', actor: null }; return; }
    s.t += dt;
    if (s.until && s.t > 0.3 && s.until(s.actor)) { this.endShot(); return; }
    if (s.freeze && s.t > 0.8 && s.freeze(s.actor)) return; // hold still while your finger works on the coat
    const f = this.solveShot(s), k = Math.min(1, dt * (s.actor.moving ? 7 : 3.2)); // keep up with a dog running at you
    rig.goal.target.lerp(f.target, k); rig.goal.dist += (f.dist - rig.goal.dist) * k;
    rig.goal.yaw += (s.yaw - rig.goal.yaw) * k; rig.goal.pitch += (s.pitch - rig.goal.pitch) * k;
  },
  cam(yaw, pitch, dist, target) {
    this.focusK = { kind: 'free', actor: null };
    this.rig.focus({ yaw, pitch, dist, ...(target ? { target } : {}) }, 0); this.rig.snap();
    return this.rig.state;
  },
  focusDog(i = 0, kind = 'dog') {
    const a = this.list[i]; if (!a) return 'no dog';
    game.state.activeDogId = a.dog.id;
    if (kind === 'near') this.summon(a, { keep: true }); else this.setFocus(kind, a);
    return a.dog.name;
  },

  selectDog(id) {
    const st = game.state; const was = st.activeDogId;
    st.activeDogId = id; const a = this.actors.get(id);
    if (this.near && this.near.actor !== a) this.dismissNear(true);
    if (a && was !== id && a.dog.hiding) { this.mariNote(a.dog); this.setFocus('dog', a); game.save(); }
    else if (a) {
      if (was !== id) { audio.play('yip'); a.emote('heart', 1.5); }
      if (this.mode === 'room') {
        this.setFocus('dog', a);
        if (!a.busy() || a.isDoing(undefined)) a.plan([{ type: 'pose', pose: a.pose === 'sleep' ? 'lie' : 'sit', dur: 2.5, expression: 'happy', tailWag: 1, lookAt: 'camera', face: 'camera', onStart: x => x.squashImpulse(0.2) }]);
      }
      game.save();
    }
  },
  callDogs() {
    audio.play('whistle');
    this.dismissNear(true); this.setFocus('overview');
    const n = this.list.length;
    this.list.forEach((a, i) => {
      if (a.isDoing('bath') || a.isDoing('held') || a.isDoing('groom')) return;
      if (a.dog.hiding) { a.emote('?', 1.5); return; }
      const x = ROOM.front.x + (i - (n - 1) / 2) * 0.72, z = ROOM.front.z - (i % 2) * 0.12;
      const asleep = a.pose === 'sleep', delay = (asleep ? 0.9 : 0.15) + i * 0.15;
      a.plan([
        { type: 'pose', pose: asleep ? 'lie' : 'stand', dur: delay, expression: asleep ? 'sleepy' : 'excited', tailWag: 1, onStart: x => { x.emote('!', 1.2); x.squashImpulse(0.2); } },
        { type: 'do', fn: x => leaveBed(x) },
        { type: 'goto', x, z, run: true, stop: 0.06, expression: 'excited', tailWag: 1, tag: 'come', face: 'camera' },
        { type: 'pose', pose: 'sit', dur: 6, expression: 'happy', tailWag: 1, lookAt: 'camera', face: 'camera', tag: 'come', onStart: x => { x.squashImpulse(0.25); audio.play(i % 2 ? 'yip' : 'bark'); x.dog.bond = clamp(x.dog.bond + 0.2); } },
      ]);
    });
  },

  setMode(mode, arg) {
    const prev = this.mode, a = this.activeActor();
    this.menu = null;
    if (mode === 'closeup') { // cuddle: the dog comes right up to you and the camera moves in
      if (!a) return;
      if (this.mode !== 'room') this.setMode('room');
      if (a.dog.hiding) { this.coaxTap(a); return; }
      this.summon(a, { keep: true }); audio.play('pant');
      const fl = (game.state.flags ??= {}); // the first few times, say what to do now
      if ((fl.cuddleTip || 0) < 2) { fl.cuddleTip = (fl.cuddleTip || 0) + 1; ui.toast(`Stroke ${a.dog.name} gently with your finger`, { icon: 'heart' }); }
      return;
    }
    if (mode !== 'room' && mode !== prev && ['throw', 'tug', 'brush', 'bath'].includes(mode) && this.hidingBlock()) return;
    if (this.pet.active) this.pet.end(true);
    const c = this.ctrl;
    if (c) {
      const done = c.done, w = c.actor; // (the dog it was with: another one may have been picked since)
      if (prev === 'bath' && c.leave) c.leave();
      c.dispose(); this.ctrl = null;
      if (prev === 'brush' || prev === 'bath') {
        w.release(); w.lean = w.leanT = 0;
        if (done) w.plan([{ type: 'do', fn: x => { x.hop(130); audio.play('bark'); } },
          { type: 'pose', pose: 'sit', dur: 2.2, expression: 'excited', tailWag: 1, lookAt: 'camera', face: 'camera', onStart: x => {
            x.chest(_v); this.fx.burst3('sparkle', _v, 12, { speed: [0.4, 1], size: 22, jitter: 0.1 });
            this.fx.text3(_v.clone().setY(_v.y + x.h * 0.9), prev === 'bath' ? 'Squeaky clean!' : 'Silky soft!', prev === 'bath' ? '#4a7fd8' : '#c8644a', 28);
          } }]);
      }
      if (prev === 'tug') { w.leanT = 0; if (w.isDoing('tug')) w.release(); }
      for (const o of this.list) if (o.isDoing('fetch') || o.isDoing('groom') || o.isDoing('bath')) o.release();
    }
    this.mode = mode; this.press = null;
    if (mode !== 'room' && a) a.bubble = null;
    if (!a && mode !== 'room') { this.mode = 'room'; return; }
    const env = this.env();
    if (['tug', 'brush', 'bath', 'throw'].includes(mode)) {
      this.dismissNear(true);
      if (mode !== 'throw') for (const o of this.list) if (o !== a && !o.isDoing('nap') && !o.isDoing('eat') && !o.isDoing('drink')) { o.release(); o.idleFor = 0; }
    }
    if (mode === 'throw') {
      this.ctrl = createThrow(env, arg || 'ball');
      this.playView();
      a.emote('!', 1.2); audio.play('yip');
      if (a.noFloorClamp && a.baseT) leaveBed(a);
      a.plan([{ type: 'pose', pose: 'bow', dur: 1, expression: 'excited', tailWag: 1, face: 'camera', lookAt: () => this.ctrl && this.ctrl.pos }]);
    } else if (mode === 'tug') { if (a.noFloorClamp && a.baseT) leaveBed(a); this.ctrl = createTug(env); this.ctrl.start(); }
    else if (mode === 'brush') { if (a.noFloorClamp && a.baseT) leaveBed(a); this.ctrl = createBrush(env); this.ctrl.start(); }
    else if (mode === 'bath') { if (a.noFloorClamp && a.baseT) leaveBed(a); this.ctrl = createBath(env); this.ctrl.start(); }
    else if (mode === 'room' && prev !== 'room' && a) this.setFocus('dog', a);
  },

  // ------------------------------------------------------------ close-up with one dog
  // Touch a dog: it steps toward you, turns to face the camera and sits; the camera moves in close.
  //   summon(a, { speedMul, expression, keep, coax, fetch, onArrive })   dismissNear(quick)
  summon(a, { speedMul = 1, expression = 'excited', keep = false, coax = false, fetch = false, onArrive = null } = {}) {
    if (!a) return;
    if (this.near && this.near.actor !== a) this.dismissNear(true);
    if (a.noFloorClamp && a.baseT && a.pose !== 'sleep' && a.pose !== 'lie') leaveBed(a);
    const cam = this.rig.camera.position;
    let tgt;
    if (fetch) { // bring the toy right to the front, near you
      const g = gfx.groundPoint({ x: W / 2 + 40, y: bottomY() - 150 }) || _v.set(0, 0, 1);
      tgt = pushOut(g.x, g.z, a.rad);
    } else {
      const dx = cam.x - a.x, dz = cam.z - a.z, d = Math.hypot(dx, dz) || 1, step = coax ? 0.5 : Math.min(0.32, d * 0.2);
      tgt = pushOut(a.x + dx / d * step, a.z + dz / d * step, a.rad);
    }
    // the close-up happens on open floor, away from walls, furniture and the other dogs, with room depth behind
    tgt = fetch ? onStage(tgt.x, tgt.z) : this.nearSpot(a, tgt);
    const n = this.near && this.near.actor === a ? this.near : { actor: a, t: 0 };
    Object.assign(n, { phase: 'come', idle: 0, keep, coax, onArrive, tx: tgt.x, tz: tgt.z, yaw: null });
    this.near = n; a.memo.near = n;
    game.state.activeDogId = a.dog.id;
    const self = this;
    const asleep = a.pose === 'sleep' || (a.noFloorClamp && a.baseT);
    if (asleep) { n.tx = a.x; n.tz = a.z; a.memo.near = n; this.arriveNear(a, true); }
    else a.plan([
      { type: 'goto', x: tgt.x, z: tgt.z, run: speedMul >= 1 && fetch, speedMul, stop: 0.05, tag: 'near', toy: fetch, ignoreFinger: true, noAvoid: true, expression, tailWag: coax ? 0.2 : 1, face: 'camera', until: x => x.cur && x.cur.age > (coax ? 8 : fetch ? 7 : 3),
        onStart: x => { if (!coax) { x.emote('!', 0.9); x.squashImpulse(0.2); } } },
      { type: 'do', tag: 'near', fn: x => self.arriveNear(x) },
    ]);
    this.setFocus('near', a);
  },
  arriveNear(a, inPlace = false) {
    const n = this.near; if (!n || n.actor !== a) return;
    n.phase = 'close'; n.idle = 0; n.t = 0;
    a.speed = 0; a.squashImpulse(0.25);
    audio.play(n.coax ? 'whine' : 'pant');
    const pose = inPlace ? 'lie' : 'sit';
    const needy = Math.min(a.dog.needs.hunger, a.dog.needs.thirst) < 25;
    a.hold(pose, { tag: 'near', toy: !!n.onArrive, ignoreFinger: true, expression: n.coax || needy ? 'sad' : 'happy', tailWag: n.coax ? 0.3 : needy ? 0.35 : 1, lookAt: 'camera', face: inPlace ? null : 'camera' });
    if (needy && !n.coax) { a.emote(a.dog.needs.hunger < a.dog.needs.thirst ? 'food' : 'water', 2.2); }
    if (n.onArrive) { const f = n.onArrive; n.onArrive = null; f(a); }
    n.reframe = 0.4; // re-frame once it has sat down
  },
  dismissNear(quick = false) {
    const n = this.near; if (!n) return;
    const a = n.actor;
    this.near = null; a.memo.near = null;
    if (this.pet.active && this.pet.actor === a) this.pet.end(true);
    if ((this.focusK.kind === 'near' || this.focusK.kind === 'belly' || this.focusK.kind === 'petside') && this.focusK.actor === a) this.setFocus('dog', a);
    if (!quick && (a.isDoing('near') || !a.busy())) {
      if (a.dog.hiding) this.goHide(a);
      else a.plan([{ type: 'pose', pose: 'stand', dur: 0.3, expression: 'happy', tailWag: 0.9 }, { type: 'goto', ...spotFor(a, this.makeWorld(), true), stop: 0.06 },
        { type: 'pose', pose: 'sit', dur: 2, expression: 'happy', tailWag: 0.8, lookAt: 'camera' }]);
    } else if (a.isDoing('near')) a.release();
  },
  updateNear(dt) {
    const n = this.near; if (!n) return;
    const a = n.actor;
    if (!this.list.includes(a)) { this.near = null; return; }
    n.t += dt;
    if (n.reframe > 0 && (n.reframe -= dt) <= 0 && this.focusK.kind === 'near' && this.focusK.actor === a && !this.pet.rolled) this.setFocus('near', a);
    if (n.phase === 'come') { if (!a.isDoing('near')) { this.near = null; a.memo.near = null; } return; }
    const busy = (this.pet.active && this.pet.actor === a) || (this.press && this.press.actor === a) || a.carry;
    n.idle = busy || n.keep && n.t < 20 ? 0 : n.idle + dt;
    if (a.moving && !a.isDoing('near') && !a.isDoing('held')) { this.near = null; a.memo.near = null; }
    else if (n.idle > (n.coax ? 10 : 8)) this.dismissNear(false);
  },
  // Petting camera per body region: head / chin / ears from the front (the near shot), a back rub from the dog's
  // side (back, legs and paws on the floor in view), belly rubs from the side and above the rolled dog (spine across
  // the screen, legs up, face visible, never upside-down).
  //   petFrame(a, 'petside'|'belly', keep?) -> { target: Vector3, dist, yaw, pitch }
  petFrame(a, kind, keep = null) {
    let yaw = keep && keep.yaw != null ? keep.yaw : null, pitch = keep && keep.pitch != null ? keep.pitch : kind === 'belly' ? 0.72 : 0.42;
    if (yaw == null) {
      const cur = this.rig.goal.yaw, lim = 1.1, h = a.heading;
      if (kind === 'belly') yaw = clamp(cur, -lim, lim); // the dog turns its spine across our view as it rolls (see petting.js)
      else { // look at its flank, a little from the front so the face still shows
        let best = cur, bs = -1e9;
        for (const side of [-1, 1]) for (const off of [1.15, 1.3, 1.0, 1.5]) {
          const y = wrapA(h + side * off); if (Math.abs(y) > lim) continue;
          const sc = -Math.abs(wrapA(y - cur)) * 0.5 - Math.abs(off - 1.15);
          if (sc > bs) { bs = sc; best = y; }
        }
        yaw = best;
      }
    }
    const s = { actor: a, body: 'whole', bowl: null, item: null, yaw, pitch, fill: kind === 'belly' ? 0.6 : 0.66, fillW: 0.86, minD: 0.45 + a.h * 0.9 };
    const f = this.solveShot(s);
    return { target: f.target.clone(), dist: f.dist, yaw, pitch };
  },
  // the dog goes on to its bowl, its bed or its toy after a pet on the way: the camera goes along
  onGoOn(a) { if (this.focusK.kind === 'petside' && this.focusK.actor === a) this.setFocus(a.isDoing('eat') || a.isDoing('drink') ? 'meal' : 'dog', a); },
  onPetRegion(a, region) {
    const fk = this.focusK, pet = this.pet; if (!pet.active || pet.actor !== a || pet.rolled || pet.standing || fk.actor !== a) return;
    const now = game.time; if (now - (this._regionCamT || 0) < 1.2) return;
    if ((region === 'back' || region === 'body') && fk.kind === 'near') { // it stands up into a long back rub
      this._regionCamT = now; if (pet.task && pet.base === 'sit') pet.task.pose = 'stand'; this.setFocus('petside', a); }
    else if ((region === 'head' || region === 'chin' || region === 'ears') && fk.kind === 'petside') { this._regionCamT = now; if (pet.task && pet.base === 'sit') pet.task.pose = 'sit'; this.setFocus('near', a); }
  },
  onBellyRoll(a, on) {
    if (on) { this.setFocus('belly', a); this.fx.list.forEach(p => { if (p.kind === 'text') p.life = Math.min(p.life, p.age + 0.3); }); }
    else if ((this.focusK.kind === 'belly' || this.focusK.kind === 'petside') && this.focusK.actor === a) this.setFocus(this.near && this.near.actor === a ? 'near' : 'dog', a);
  },
  bottomY() { return bottomY(); },
  // Screen circles around the dogs' faces (head with ears), for keeping floating words and stat chips off them.
  faceCircles() {
    if (this._facesT === game.time && this._faces) return this._faces;
    const tanV = Math.tan(FOV * Math.PI / 360), cam = this.rig.camera.position, a0 = (this.spot && this.spot.actor) || this.activeActor(), out = [];
    for (const a of this.list) {
      if (a.fade < 0.5) continue;
      const hp = a.d3.hitMeshes.find(m => m.userData.kind === 'head'); if (!hp) continue;
      hp.getWorldPosition(_v); hp.getWorldScale(_ps); const q = gfx.toLogical(_v); if (q.behind) continue;
      const r = (Math.max(_ps.x, _ps.y) * 1.45 / Math.max(0.1, cam.distanceTo(_v) * tanV)) * H / 2; // skull, ears and muzzle
      if (r < 12) continue;
      out.push({ x: q.x, y: q.y, r, active: a === a0 });
    }
    this._facesT = game.time; this._faces = out;
    return out;
  },
  isNear(a) { const n = this.near; return !!(n && n.actor === a && n.phase === 'close'); },
  tickAnchor() { const a = this.activeActor(); if (!a) return null; const q = a.headScreen(); return q.behind ? null : q; },

  // Close-up framing: the dog (sitting up, or lying) fills the middle band of the screen between the HUD and the
  // action bar; the camera picks a yaw that keeps the room's depth (not a wall) behind the dog.
  //   nearFrame(a, { belly, keepYaw, live }) -> { x, y, z, dist, pitch, yaw }
  nearFrame(a, { belly = false, keepYaw = false, live = false, at = null } = {}) {
    const n = this.near && this.near.actor === a ? this.near : null;
    const x0 = at ? at.x : live || !n ? a.x : n.tx, z0 = at ? at.z : live || !n ? a.z : n.tz;
    a.head(_v2);
    const lying = belly || a.pose === 'lie' || a.pose === 'sleep' || a.pose === 'belly';
    const top = Math.max(a.base + a.h * (lying ? 0.75 : 1.25), _v2.y + a.h * 0.3), hb = top - a.base;
    const tanV = Math.tan(FOV * Math.PI / 360), tanH = tanV * (gfx.aspect || 0.45);
    const band = (bottomY() - HUD_H - 40) / H, yc = (HUD_H + 40 + bottomY()) / 2;
    const fill = belly ? 0.52 : 0.7;
    const pitch = belly ? 0.62 : lying ? 0.42 : 0.26;
    const dV = hb / (fill * band * 2 * tanV) / Math.max(0.6, Math.cos(pitch) + (lying ? 0.25 : 0));
    const dH = (lying ? a.len * 0.75 : a.len * 0.5 + 0.04) / (0.92 * 2 * tanH);
    const keep = live && this.rig && this.focusK.kind === (belly ? 'belly' : 'near');
    const dist = keep ? this.rig.goal.dist : clamp(Math.max(dV, dH), 0.5, 3.4);
    const shift = (yc - H / 2) / H * 2 * dist * tanV;
    let yaw = (keepYaw || belly) && this.rig ? this.rig.goal.yaw : n && n.yaw != null && !belly ? n.yaw : this.nearYaw(a, x0, z0, dist, pitch);
    if (n && !belly && !keepYaw) n.yaw = yaw;
    // aim at the dog's middle, a touch toward its head (it faces the camera)
    const hx = (x0 * 2 + _v2.x) / 3, hz = (z0 * 2 + _v2.z) / 3;
    const mx = live ? hx : x0 + Math.sin(yaw) * a.len * 0.12, mz = live ? hz : z0 + Math.cos(yaw) * a.len * 0.12;
    return { x: mx, y: a.base + hb * (belly ? 0.35 : 0.5) + shift, z: mz, dist, pitch, yaw };
  },
  nearYaw(a, x, z, dist, pitch) {
    const cur = clamp(this.rig ? this.rig.state.yaw : 0.4, -1, 1), cp = Math.cos(pitch) * dist;
    let best = cur, bs = -1e9;
    for (let y = -1.0; y <= 1.0001; y += 0.1) {
      const sx = Math.sin(y), cz = Math.cos(y), camx = x + sx * cp, camz = z + cz * cp;
      const dx = -sx, dz = -cz; let t = 9; // how much room lies behind the dog, seen from this side
      if (dx < -1e-3) t = Math.min(t, (-ROOM.HX - x) / dx); if (dx > 1e-3) t = Math.min(t, (ROOM.HX - x) / dx); if (dz < -1e-3) t = Math.min(t, (-ROOM.HZ - z) / dz);
      let s = Math.min(t, 2.4) * 1.2 - Math.abs(y - cur) * 0.7;
      if (Math.abs(camx) > ROOM.HX - 0.15) s -= 1.5;
      for (const f of furniture()) if (Math.hypot(camx - f.x, camz - f.z) < f.r + 0.2 && cp * Math.tan(pitch) < f.h + 0.1) s -= 3;
      const sp = { x, z, cam: { x: camx, z: camz } };
      // the dog should walk up into the shot, not past the lens
      if (Math.hypot(a.x - x, a.z - z) > 0.3 && inCorridor(a.x, a.z, { x, z, cam: { x: x + (camx - x) * 1.6, z: z + (camz - z) * 1.6 } }, a.rad + 0.25)) s -= 2.5;
      for (const f of furniture()) if (f.h > 0.3 && inCorridor(f.x, f.z, sp, f.r + 0.12)) s -= 3; // nothing tall between lens and dog
      for (const o of this.list) if (o !== a && (o.pose === 'sleep' || o.isDoing('eat') || o.isDoing('drink') || o.dog.hiding)) {
        if (inCorridor(o.x, o.z, sp, o.rad + 0.25)) s -= 2.5;
        else { const ox = o.x - x, oz = o.z - z, ol = Math.hypot(ox, oz) || 1, cosA = (ox * dx + oz * dz) / ol; if (cosA > 0.93 && ol < 2.6) s -= 1.5; } // stuck right behind it, in the shot
      }
      if (s > bs) { bs = s; best = y; }
    }
    return best;
  },
  // A good place for a close-up near `base`: open floor, off the walls, away from dogs that are busy or asleep.
  nearSpot(a, base) {
    let best = onStage(base.x, base.z), bs = -1e9;
    for (let i = 0; i < 48; i++) {
      const r = i ? 0.1 + (i % 6) * 0.13 : 0, an = i * 2.39996;
      const { x, z } = onStage(base.x + Math.cos(an) * r, base.z + Math.sin(an) * r);
      if (!freeSpot(x, z, a.rad * 0.6 + 0.18, CUSHIONS)) continue; // open floor (not on a cushion either)
      let s = -Math.hypot(x - base.x, z - base.z) * 1.1;
      for (const f of furniture()) { const d = Math.hypot(x - f.x, z - f.z) - f.r; if (d < 0.75) s -= (0.75 - d) * (f.h > 0.3 ? 1.6 : 0.6); }
      s -= Math.max(0, Math.abs(x) - 0.95) * 1.2;
      for (const o of this.list) if (o !== a) {
        const d = Math.hypot(o.x - x, o.z - z), stuck = o.pose === 'sleep' || o.isDoing('eat') || o.isDoing('drink') || o.isDoing('nap') || o.dog.hiding;
        if (d < 1.2) s -= (1.2 - d) * (stuck ? 4 : 1.2);
      }
      if (s > bs) { bs = s; best = { x, z }; }
    }
    return best;
  },

  // ------------------------------------------------------------ the spotlight: room for the dog you are busy with
  // While you pet, feed, treat, brush or bathe a dog, the others trot to a spot outside that moment (out of the
  // camera's view if they can) and watch. Anything still between the camera and the dog fades out.
  spotlight() {
    const n = this.near, fk = this.focusK, a0 = this.activeActor();
    let a = null, x, z, r, kind;
    if (n && this.list.includes(n.actor)) { a = n.actor; kind = 'near'; x = n.phase === 'come' ? n.tx : a.x; z = n.phase === 'come' ? n.tz : a.z; }
    else if (a0 && ['tug', 'brush', 'bath'].includes(this.mode)) { a = a0; kind = this.mode; const c = this.ctrl; x = c && c.spot ? c.spot.x : a.x; z = c && c.spot ? c.spot.z : a.z; }
    else if (a0 && this.treat && !this.treat.done) { a = a0; kind = 'treat'; x = this.treat.spot ? this.treat.spot.x : a.x; z = this.treat.spot ? this.treat.spot.z : a.z; }
    else if (fk.kind === 'shot' && this.shot && this.list.includes(this.shot.actor)) { const sh = this.shot; a = sh.actor; kind = sh.kind; const B = sh.bowl; x = B ? (a.x + B.x) / 2 : a.x; z = B ? (a.z + B.z) / 2 : a.z; }
    else if (fk.kind === 'dog' && fk.actor && fk.actor.dog.hiding && this.list.includes(fk.actor)) { a = fk.actor; kind = 'hide'; x = a.x; z = a.z; }
    else if (a0 && this.pour) { a = a0; kind = 'pour'; const B = this.pour.kind === 'water' ? ROOM.water : ROOM.food; x = B.x; z = B.z; }
    if (!a) return null;
    r = clamp(0.7 + a.h * 1.4, 0.95, 1.55) + (kind === 'bath' ? 0.25 : kind === 'meal' || kind === 'pour' ? 0.1 : 0);
    const g = this.rig.goal, cp = Math.cos(g.pitch);
    const cam = { x: g.target.x + Math.sin(g.yaw) * cp * g.dist, z: g.target.z + Math.cos(g.yaw) * cp * g.dist };
    const vc = this._vcam ??= this.rig.camera.clone();
    vc.aspect = this.rig.camera.aspect; vc.fov = this.rig.camera.fov; vc.updateProjectionMatrix();
    vc.position.set(cam.x, g.target.y + Math.sin(g.pitch) * g.dist, cam.z); vc.lookAt(g.target); vc.updateMatrixWorld(true);
    const y0 = HUD_H - 20, y1 = bottomY() + 20;
    const inView = (px, pz, h) => { _v2.set(px, h * 0.6, pz).project(vc); if (_v2.z > 1 || Math.abs(_v2.x) > 1.12) return false; const sy = (1 - _v2.y) / 2 * H; return sy > y0 && sy < y1; };
    return { actor: a, kind, x, z, r, cam, inView };
  },
  enforceSpot(dt) {
    const sp = this.spot; if (!sp) return;
    this._spotT = (this._spotT || 0) - dt; if (this._spotT > 0) return; this._spotT = 0.3;
    const world = this.makeWorld();
    for (const o of this.list) {
      if (o === sp.actor || o.isDoing('held') || o.isDoing('bath') || o.isDoing('groom') || o.isDoing('tug') || o.isDoing('near')) continue;
      if (o.dog.hiding && !o.memo.near) continue; // hidden away already
      const bad = (x, z) => Math.hypot(x - sp.x, z - sp.z) < sp.r + o.rad * 0.4 || inCorridor(x, z, sp, o.rad + 0.3);
      const c = o.cur, park = c && c.park;
      if (park) { // re-think the spot if the moment moved onto it or the camera now sees it
        if ((bad(park.x, park.z) || (sp.inView(park.x, park.z, o.h) && game.time - (o.memo.parkT || 0) > 2.5)) && game.time - (o.memo.parkT || 0) > 1.5) {
          const np = parkTasks(o, world); if (Math.hypot(np[0].x - park.x, np[0].z - park.z) > 0.2) { o.memo.parkT = game.time; o.plan(np); } else o.memo.parkT = game.time;
        }
        continue;
      }
      const asleep = o.pose === 'sleep' || (o.noFloorClamp && o.baseT);
      if (asleep) { // a sleeping dog is only woken if it is right in the shot
        if (Math.hypot(o.x - sp.x, o.z - sp.z) < sp.r * 0.5 || inCorridor(o.x, o.z, sp, o.rad + 0.1)) { leaveBed(o); o.memo.parkT = game.time; o.plan(parkTasks(o, world)); }
        continue;
      }
      const goal = c && (c.type === 'goto' || c.type === 'follow') ? (c.type === 'goto' ? c : null) : null;
      const busy = o.isDoing('eat') || o.isDoing('drink') || o.isDoing('fetch');
      // walking about in the shot is a distraction too: take a seat out of view instead
      const roaming = !busy && (o.moving || !c) && (sp.inView(o.x, o.z, o.h) || (goal && sp.inView(goal.x, goal.z, o.h)));
      if (bad(o.x, o.z) || (goal && bad(goal.x, goal.z)) || c && c.type === 'follow' || roaming) {
        if (game.time - (o.memo.parkT || 0) < 0.8) continue;
        o.memo.parkT = game.time; if (o.carry && o.isDoing('fetch')) continue;
        o.plan(parkTasks(o, world));
      }
    }
  },
  // A dog's silhouette as a handful of world points (head with ears, muzzle, chest, rump, tail, paws).
  bodyPoints(o) { const P = []; const n = this.proxyPoints(o, null, P); o.anchor('tail', _v); P.push(_v.clone()); return P.slice(0, n + 1); },
  // Never look out from inside a dog or a piece of furniture; fade any dog that stands between you and the one
  // you are busy with.
  cameraGuard(dt) {
    const cam = this.rig.camera, cp = cam.position, sp = this.spot;
    let moved = false;
    for (const f of furniture()) { const d = Math.hypot(cp.x - f.x, cp.z - f.z); if (d < f.r + 0.1 && cp.y < f.h + 0.1) { cp.y = f.h + 0.1; moved = true; } }
    if (cp.y < 0.08) { cp.y = 0.08; moved = true; }
    // close shots: nothing solid between the dog and the lens (the camera slides in front of a table, plant or bed
    // instead of looking out from inside it)
    const fk = this.focusK.kind;
    if ((fk === 'near' || fk === 'belly' || fk === 'petside' || fk === 'shot' || fk === 'dog') && this.room) {
      const T = this.rig.state.target, dir = _v.copy(cp).sub(T), D = dir.length();
      if (D > 0.05) {
        dir.multiplyScalar(1 / D);
        const rc = this._rc ??= new THREE.Raycaster(); rc.set(T, dir); rc.far = D; rc.near = Math.min(0.4, D * 0.4); // (the bowl or toy right at the subject is part of the shot)
        const R3 = this.room, blockers = this._blk ??= [];
        blockers.length = 0; for (const o of [R3.group.getObjectByName('furniture'), R3.cloth, R3.bed, R3.shade]) if (o) blockers.push(o);
        const hit = rc.intersectObjects(blockers, true)[0];
        if (hit && hit.distance < D - 0.02) {
          // look over the bed / table / plant from a little higher first (keeps the shot's size); only if that fails,
          // slide in front of it
          let ok = false;
          for (let k = 0.12; k <= 0.85 && !ok; k += 0.12) {
            _v2.copy(cp); _v2.y += k; const d2 = _v2.clone().sub(T), L2 = d2.length(); rc.set(T, d2.multiplyScalar(1 / L2)); rc.far = L2;
            const h2 = rc.intersectObjects(blockers, true)[0];
            if (!h2 || h2.distance > L2 - 0.02) { cp.copy(_v2); ok = true; }
          }
          if (!ok) cp.copy(T).addScaledVector(dir, Math.max(0.4, hit.distance - 0.06));
          moved = true;
        }
      }
    }
    if (moved) cam.lookAt(this.rig.state.target);
    const subA = sp ? sp.actor : fk === 'dog' && this.focusK.actor && this.list.includes(this.focusK.actor) ? this.focusK.actor : null;
    let sub = null, box = null; if (subA) { sub = subA.chest(new THREE.Vector3()); }
    if (subA && (!sp || sp.kind !== 'pour')) { // the subject's screen box (and what it is busy with): nobody else may overlap it (they fade out)
      const S = subA, src = this.shot && this.shot.actor === S ? this.shotPoints(this.shot) : this.bodyPoints(S);
      const pts = src.map(q => gfx.toLogical(q)).filter(q => !q.behind);
      if (pts.length) { const xs = pts.map(q => q.x), ys = pts.map(q => q.y), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys), pad = Math.max(36, (w + h) * 0.18);
        box = { x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, y0: Math.min(...ys) - pad, y1: Math.max(...ys) + pad * 0.6 }; }
    }
    for (const o of this.list) {
      o.chest(_v); const R = Math.max(o.h * 0.85, o.len * 0.55) + 0.06;
      let want = 1;
      if (cp.distanceTo(_v) < R + 0.12) want = 0;
      else if (cp.distanceTo(_v) < R + 0.6) { // close: test the lens against the dog's real body volumes
        for (const m of o.d3.hitMeshes) { _inv.copy(m.matrixWorld).invert(); if (_v2.copy(cp).applyMatrix4(_inv).length() < 1.7) { want = 0; break; } }
      }
      else if (sub && o !== subA) {
        const dx = sub.x - cp.x, dy = sub.y - cp.y, dz = sub.z - cp.z, L2 = dx * dx + dy * dy + dz * dz || 1;
        const u = ((_v.x - cp.x) * dx + (_v.y - cp.y) * dy + (_v.z - cp.z) * dz) / L2;
        if (u > 0 && u < 0.95) { const ex = cp.x + dx * u - _v.x, ey = cp.y + dy * u - _v.y, ez = cp.z + dz * u - _v.z; if (Math.hypot(ex, ey, ez) < R + subA.h * 0.35) want = sp ? 0.12 : 0; }
        if (want > 0.5 && box) { // overlapping the dog you are busy with (or its bowl / toy) on screen: fade away
          const qs = this.bodyPoints(o).map(q => gfx.toLogical(q)).filter(q => !q.behind);
          if (qs.length) { const x0 = Math.min(...qs.map(q => q.x)) - 8, x1 = Math.max(...qs.map(q => q.x)) + 8, y0 = Math.min(...qs.map(q => q.y)) - 8, y1 = Math.max(...qs.map(q => q.y)) + 8;
            const nearer = cp.distanceTo(_v) < cp.distanceTo(sub) && x1 > 0 && x0 < W && y1 > HUD_H && y0 < bottomY(); // in front of the subject, anywhere in the shot
            const over = x1 > box.x0 && x0 < box.x1 && y1 > box.y0 && y0 < box.y1;
            if (sp ? over || (nearer && o.pose !== 'sleep') : over && nearer) want = 0; }
        }
      }
      const f = o.fade + (want - o.fade) * Math.min(1, dt * (want < o.fade ? 14 : 5));
      o.setFade(Math.abs(f - want) < 0.01 ? want : f);
    }
  },

  // ------------------------------------------------------------ neglect: hiding and coaxing
  goHide(a, { first = false } = {}) { a.plan(hideTasks(a, this.makeWorld(), { first })); },
  hidingReady(d) { const n = d.needs; return n.hunger >= 50 && n.thirst >= 50; },
  // Mari's advice says what is still missing (not a stale "fill both bowls" once they are full)
  mariNote(d) {
    this.clearMari(d);
    const n = d.needs, st = game.state, food = (st.home.food && st.home.food.amount) || 0, water = st.home.water || 0;
    let msg;
    if (this.hidingReady(d)) msg = `Mari: ${d.name} has eaten and drunk. Sit close and stroke slowly to coax them out.`;
    else {
      const needF = n.hunger < 50, needW = n.thirst < 50, full = (!needF || food > 1) && (!needW || water > 5);
      const parts = [needF ? `food ${Math.round(n.hunger)}/50` : '', needW ? `water ${Math.round(n.thirst)}/50` : ''].filter(Boolean).join(', ');
      msg = full ? `Mari: ${d.name} is hiding. Let them eat and drink: ${parts}.` : `Mari: ${d.name} is hiding, hungry. Fill the bowls: ${parts}.`;
    }
    ui.toast(msg, { icon: 'heart', important: true });
  },
  clearMari(d) { const re = new RegExp(`^(Mari: ${d.name} (went hungry|has eaten|is hiding)|Slowly\\.\\.\\. ${d.name})`); ui.toasts = ui.toasts.filter(t => !re.test(t.msg)); ui.toastQueue = ui.toastQueue.filter(t => !re.test(t.msg)); },
  // The coax checklist for a hiding dog, under the HUD: food, water, then trust (slow strokes).
  drawCoax(ctx, t) {
    const a = this.activeActor(); if (!a || !a.dog.hiding || this.mode !== 'room') return;
    const d = a.dog, n = d.needs, k = d.hiding.coax || 0;
    const x = W - 254, y = HUD_H + 4, w = 240, h = 92;
    panel(ctx, x, y, w, h, { fill: 'rgba(255,246,234,0.96)', r: 18, shadow: false });
    text(ctx, `Help ${d.name} feel safe`, x + 14, y + 17, { size: 15, align: 'left', color: PAL.terracotta, weight: 900, maxWidth: w - 28 });
    const row = (i, label, v, ic) => {
      const ry = y + 40 + i * 18, done = v >= 1;
      text(ctx, done ? '✓' : '•', x + 18, ry, { size: 15, color: done ? '#4f9a5a' : PAL.cocoa, weight: 900 });
      text(ctx, label, x + 32, ry, { size: 13, align: 'left', color: PAL.cocoa, weight: 800 });
      ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, x + 104, ry - 5, w - 120, 10, 5); ctx.fill();
      ctx.fillStyle = done ? '#7cc58a' : ic; roundRect(ctx, x + 104, ry - 5, Math.max(8, (w - 120) * clamp(v, 0, 1)), 10, 5); ctx.fill();
    };
    row(0, 'Food', n.hunger / 50, '#e8a95c'); row(1, 'Water', n.thirst / 50, '#6cb6e6'); row(2, 'Trust', k, PAL.coral);
  },
  coaxTap(a) {
    const d = a.dog;
    game.state.activeDogId = d.id;
    if (!this.hidingReady(d)) { a.emote(d.needs.hunger < d.needs.thirst ? 'food' : 'water', 2.2); a.wiggle = 0.25; audio.play('whine'); this.mariNote(d); this.setFocus('dog', a); return; }
    this.summon(a, { speedMul: 0.45, expression: 'sad', coax: true });
    ui.toast(`Slowly... ${d.name} is creeping out. Stroke gently.`, { icon: 'heart' });
  },
  hidingBlock() {
    const a = this.activeActor(); if (!a || !a.dog.hiding) return false;
    a.emote('?', 1.5); audio.play('whine'); this.mariNote(a.dog); return true;
  },
  onPetUnit(a, { speed }) {
    const h = a.dog.hiding; if (!h) return;
    if (!this.hidingReady(a.dog)) return;
    if (speed > 650) { if (game.time - (this._slowT || 0) > 1.5) { this._slowT = game.time; a.head(_v); this.fx.text3(_v.clone().setY(_v.y + 0.1), 'Slower...', '#6a7fb0', 24); } return; }
    h.coax = Math.min(1, (h.coax || 0) + 0.125);
    if (h.coax >= 1) {
      a.dog.hiding = null; a.dog.lowH = 0; a.dog.bond = clamp(a.dog.bond + 3);
      a.head(_v);
      this.fx.hearts3(_v, 8, true); this.fx.burst3('sparkle', _v, 14, { speed: [0.4, 1.1], size: 26 });
      this.fx.text3(_v.clone().setY(_v.y + 0.18), 'Trust regained!', '#c8644a', 32);
      audio.play('success'); audio.play('yip'); a.hop(90);
      if (this.near && this.near.actor === a) { this.near.coax = false; this.near.keep = true; this.near.t = 0; }
      this.clearMari(a.dog); ui.toasts = ui.toasts.filter(t => !/hiding|hungry too long/.test(t.msg)); ui.toastQueue = ui.toastQueue.filter(t => !/hiding|hungry too long/.test(t.msg));
      ui.toast(`Mari: Well done! ${a.dog.name} feels safe again.`, { icon: 'heart', important: true });
      game.save();
    }
  },
  onRough(a) {
    if (!a.dog.hiding) return false;
    a.dog.hiding.coax = Math.max(0, (a.dog.hiding.coax || 0) - 0.3);
    audio.play('whine'); a.emote('angry', 1.4);
    ui.toast(`Too rough! ${a.dog.name} scurried back to the corner.`);
    this.pet.end(true); this.dismissNear(false);
    return true;
  },

  // ------------------------------------------------------------ trick signs drawn in the room
  async castTrick(pts) {
    const a = this.activeActor(); if (!a) return;
    if (this._anywhere === undefined) { try { this._anywhere = await import('../training/anywhere.js'); } catch (e) { this._anywhere = null; } }
    const mod = this._anywhere;
    if (mod && mod.isSignStroke && !mod.isSignStroke(pts)) return;
    if (this.mode !== 'room' || this.activeActor() !== a) return;
    if (a.pose === 'sleep' || a.isDoing('bath') || a.isDoing('held') || a.isDoing('eat') || a.isDoing('drink')) { a.emote(a.pose === 'sleep' ? 'sleep' : '?', 1.2); return; }
    let r = null, u = null;
    if (mod && mod.castSign) { try { r = mod.castSign(a.dog, pts); } catch (e) { r = null; } }
    if (!r) { try { u = mod && mod.unknownReaction ? mod.unknownReaction(a.dog, pts) : null; } catch (e) { u = null; } u = u || { kind: 'tilt', pose: 'stand', line: 'Hmm?', sound: 'whine' }; }
    const ok = !!(r && r.ok), name = r ? (r.name || TRICKS[r.trickId]?.name) : null;
    let pose = r ? (ok ? (r.pose || TRICKS[r.trickId]?.pose || 'sit') : (r.pose || 'sit')) : (u.pose || 'stand');
    if (!ACTIONS.includes(pose)) pose = pose === 'down' ? 'lie' : 'sit';
    const motion = ['spin', 'roll', 'jump'].includes(pose) || (r && r.motion);
    const line = r ? (r.line || (ok ? `${name}!` : 'Not quite...')) : u.line;
    const self = this;
    if (a.noFloorClamp && a.baseT) leaveBed(a);
    this.setFocus('dog', a);
    a.plan([
      { type: 'pose', pose: a.pose === 'lie' ? 'lie' : 'stand', dur: 0.35, expression: 'curious', tailWag: 0.8, tag: 'trick', lookAt: 'camera', face: 'camera', onStart: x => { x.emote(ok ? '!' : '?', 0.8); x.squashImpulse(0.12); } },
      { type: 'pose', pose, dur: motion ? 1.2 : 2, tag: 'trick', expression: ok ? 'excited' : 'curious', tailWag: ok ? 1 : 0.5, lookAt: 'camera', face: 'camera',
        onStart: x => {
          x.head(_v);
          if (ok) {
            if (pose === 'jump') x.hop(170); else x.squashImpulse(0.25);
            self.fx.hearts3(_v, 4, true); self.fx.burst3('sparkle', _v, 6, { speed: [0.3, 0.7], size: 18 });
            x.dog.bond = clamp(x.dog.bond + 1.5 * (1 - x.dog.bond / 130)); x.dog.needs.fun = clamp(x.dog.needs.fun + 3);
            audio.play('success'); audio.play('bark');
          } else { x.emote('?', 2); audio.play(r ? 'whine' : (u.sound || 'whine')); if (!r && u.kind === 'bow') x.hop(60); }
          self.fx.text3(_v.clone().setY(_v.y + 0.16), ok ? `${name || 'Good dog'}!` : r ? 'Almost!' : '?', ok ? '#c8644a' : '#8a6a5a', ok ? 30 : 26);
          if (line) ui.toast(line, { icon: ok ? 'star' : undefined });
          game.save();
        } },
      { type: 'pose', pose: motion || !ok ? 'sit' : pose, dur: motion ? 1 : 0.6, expression: ok ? 'happy' : 'neutral', tailWag: ok ? 1 : 0.5, tag: 'trick', lookAt: 'camera' },
      { type: 'pose', pose: 'sit', dur: 1, expression: ok ? 'happy' : 'neutral', tailWag: ok ? 1 : 0.6, lookAt: 'camera' },
    ]);
  },

  // ------------------------------------------------------------ actions
  doFeed(itemId) {
    const st = game.state, it = ITEMS[itemId]; if (!it || !hasItem(st, itemId)) return;
    this.menu = null;
    if (this.mode !== 'room') this.setMode('room');
    if (it.kind === 'treat') {
      if (this.treat && !this.treat.done) return;
      if (this.activeActor() && this.activeActor().dog.hiding && !this.hidingReady(this.activeActor().dog)) { /* a treat is food: allowed */ }
      this.dismissNear(true);
      this.treat = giveTreat(this.env(), itemId); return;
    }
    if (this.pour && !this.pour.done) return;
    this.dismissNear(true);
    this.pour = createPour(this.env(), 'food', itemId);
  },
  doWater() { if (this.pour && !this.pour.done) return; if (this.mode !== 'room') this.setMode('room'); this.dismissNear(true); this.pour = createPour(this.env(), 'water', 'water'); },

  // ------------------------------------------------------------ update
  // Slow frames (a busy phone, or a software-rendered screenshot run) would otherwise play the room in slow motion,
  // because the game loop clamps dt to 50 ms: catch up in small sub-steps so dogs walk, eat and play in real time.
  update(dt) {
    const nowR = performance.now(), real = this._realT ? (nowR - this._realT) / 1000 : dt; this._realT = nowR;
    const ts = game.timeScale || 1;
    let total = dt;
    if (dt >= 0.0495 * ts && real > 0.06) total = Math.min(real, 0.3) * ts;
    const n = Math.max(1, Math.ceil(total / (0.05 * ts) - 1e-6)), sub = total / n;
    game.time += total - dt; // keep the animation clock in step with the catch-up
    this._frameDt = total;
    for (let i = 0; i < n; i++) this.step(sub, i === n - 1);
  },
  step(dt, last = true) {
    const st = game.state;
    if (!this.scene3) return;
    this.syncActors();
    const act0 = this.activeActor();
    const staged = act0 && ['tug', 'brush', 'bath'].includes(this.mode);
    this.spot = this.spotlight();
    const world = this.makeWorld();
    releaseLocks(this.locks);
    for (const a of this.list) {
      a.memo.poopIn -= dt; a.memo.emoteIn -= dt;
      if (a.memo.emoteIn <= 0) {
        a.memo.emoteIn = R(7, 12);
        const n = a.dog.needs;
        const kind = n.hunger < 30 ? 'food' : n.thirst < 30 ? 'water' : (n.energy < 20 && a.pose !== 'sleep') ? 'sleep' : n.clean < 25 ? 'bath' : n.fun < 25 ? 'ball' : (a.dog.bond > 70 && Math.random() < 0.25 ? 'heart' : null);
        if (kind && !a.bubble && a.pose !== 'sleep' && !a.memo.near && !this.spot) { a.emote(kind, 2.6); if (kind !== 'heart' && Math.random() < 0.5) audio.play('whine'); }
      }
      a.update(dt, world);
      if (a.moving && a.noFloorClamp && a.baseT && !a.isDoing('bath') && !a.isDoing('nap')) leaveBed(a);
    }
    this.updateNear(dt);
    this.enforceSpot(dt);
    this.steer(dt, staged ? act0 : null);
    // a dog that has just tipped over into hiding (live, while you watch) slinks off to the corner
    for (const a of this.list) {
      if (a.dog.hiding && !a.memo.hid && !a.memo.near && !a.isDoing('eat') && !a.isDoing('drink') && this.mode === 'room') {
        a.memo.hid = true; this.goHide(a, { first: true });
        if (!this._toldHide) { this._toldHide = true; this.mariNote(a.dog); }
      }
      if (!a.dog.hiding) a.memo.hid = false;
      // fed and watered while hiding: Mari's next step (coax) replaces the old advice
      const rdy = !!a.dog.hiding && this.hidingReady(a.dog);
      if (rdy && !a.memo.readyTold && !a.isDoing('eat') && !a.isDoing('drink')) { a.memo.readyTold = true; this.mariNote(a.dog); }
      if (!rdy) a.memo.readyTold = false;
      // finished a meal or a drink while hiding, still not enough: say what is still missing
      const busyEat = a.isDoing('eat') || a.isDoing('drink');
      if (a.dog.hiding && !rdy && a.memo.wasEating && !busyEat && a === this.activeActor()) this.mariNote(a.dog);
      a.memo.wasEating = busyEat;
    }
    // came back after a long time away: the dogs let you know (the welcome-back note)
    if (st.home.neglect && st.dogs.length) {
      const nm = st.dogs.slice(0, 3).map(d => d.name);
      ui.toast(`${nm.length > 1 ? nm.slice(0, -1).join(', ') + ' and ' + nm[nm.length - 1] : nm[0]} missed you! They need food, water and cuddles.`, { icon: 'heart' });
      for (const a of this.list) if (a.pose !== 'sleep') { a.emote(a.dog.needs.hunger < a.dog.needs.thirst ? 'food' : 'water', 3); a.memo.emoteIn = R(4, 8); }
      audio.play('whine');
      delete st.home.neglect; game.save();
    }
    const pr = this.press;
    // a held finger on empty floor: after a beat it becomes a sign stroke (if it moves) or a "follow me" (if still)
    if (pr && pr.kind === 'empty' && !pr.camera) {
      const held = game.time - pr.t0;
      if (!pr.armed && held > 0.3 && pr.len < 12) { pr.armed = true; audio.play('pop'); }
      if (pr.armed && !pr.sign && !pr.following && held > 0.95 && pr.len < 16 && this.mode === 'room') {
        const a = this.activeActor();
        if (a && !a.isDoing('bath') && !a.isDoing('held')) {
          pr.following = true; this.dismissNear(true);
          if (a.noFloorClamp && a.baseT) leaveBed(a);
          a.plan([{ type: 'follow', target: () => { const g = this.finger && gfx.groundPoint(this.finger); return g ? { x: g.x, z: g.z } : null; }, run: x => { const g = this.finger && gfx.groundPoint(this.finger); return g && Math.hypot(g.x - x.x, g.z - x.z) > 0.6; },
            dur: 30, stop: 0.15, expression: 'excited', tailWag: 1, tag: 'follow', waitPose: 'sit', lookAt: () => { const g = this.finger && gfx.groundPoint(this.finger); return g ? { x: g.x, y: 0.4, z: g.z } : 'camera'; } }]);
          audio.play('yip');
        }
      }
    }
    // the finger stayed on a dog while it came up close: start petting right away
    if (pr && pr.kind === 'dog' && pr.pendingPet && this.isNear(pr.actor) && this.finger && !this.pet.active) {
      const hit = pr.actor.pick(this.finger);
      if (hit) { this.pet.begin(pr.actor, this.finger, hit); pr.petting = true; pr.pendingPet = false; }
    }
    this.pet.update(dt);
    if (this.pet.active && this.finger && last) this.pet.refresh(this.pet.actor.pick(this.finger));
    if (this.pet.active && !this.pet.actor.isDoing('held')) { this.pet.active = false; this.pet.actor.d3.pet(null); }
    this.fx.update(dt);
    if (this.ctrl && this.ctrl.update) this.ctrl.update(dt);
    if (this.pour) { this.pour.update(dt); if (this.pour.done && this.pour.t > this.pour.dur + 0.1) { this.pour.dispose(); this.pour = null; } }
    if (this.treat) { this.treat.update(dt); if (this.treat.done) { this.treat.dispose(); this.treat = null; } }
    if (this.mode === 'brush' && this.ctrl && this.ctrl.done && this.ctrl.finishT > 2.6) this.setMode('room');
    // the shampoo goes with the first scrub: opening the tub and stopping again costs nothing
    if (this.mode === 'bath' && this.ctrl && this.ctrl.phase === 'scrub' && this.ctrl.progress > 0 && !this.ctrl.soaped) { this.ctrl.soaped = true; useItem(game.state, 'shampoo'); game.save(); }
    if (this.mode === 'bath' && this.ctrl && this.ctrl.done) this.setMode('room');
    if (this.mode === 'tug' && this.ctrl && this.ctrl.over) { this.ctrl.overT = (this.ctrl.overT || 0) + dt; if (this.ctrl.overT > 3) this.setMode('room'); }
    if (this.trail && !this.trail.live) this.trail.t += dt;
    this.updateCam(dt);
    if (last) this.sync3(this._frameDt || dt);
  },

  // keep the 3D props in step with the save state
  sync3(dt) {
    const st = game.state, room = this.room, t = game.time;
    room.setBedScale(clamp(Math.max(0.3, ...this.list.map(a => a.h)) / 0.42, 1, 1.35));
    room.setDecor(st.decor);
    const f = st.home.food || {};
    room.setBowls(clamp((f.amount || 0) / 60, 0, 1), clamp(st.home.water / 100, 0, 1), foodColor(f.item));
    const inUse = this.ctrl && this.ctrl.id ? this.ctrl.id : (this.mode === 'tug' ? 'rope' : null);
    const carried = new Set(this.list.map(a => a.carry).filter(Boolean));
    room.setToys(this.ownedToys().filter(id => id !== inUse && !carried.has(id)));
    // poops
    const live = new Set(st.home.poops);
    for (const [q, m] of this.poopMeshes) if (!live.has(q)) { this.world3.remove(m); disposeTree(m); this.poopMeshes.delete(q); }
    for (const q of st.home.poops) {
      let m = this.poopMeshes.get(q);
      if (!m) { m = poopMesh(q.seed ?? 0.5); m.position.set(q.x, 0, q.z); m.rotation.y = (q.seed || 0) * 6; this.world3.add(m); this.poopMeshes.set(q, m); }
      animatePoop(m, t);
    }
    // the selected dog's ring
    const a = this.activeActor();
    const ringOn = a && this.list.length > 1 && !this.near && !this.spot && this.mode === 'room' && a.pose !== 'sleep' && !a.noFloorClamp;
    this.selRing.visible = !!ringOn;
    if (ringOn) { this.selRing.position.set(a.x, 0.012, a.z); const s = Math.max(0.7, a.rad / 0.3 * 1.2); this.selRing.scale.set(s, 1, s); this.selRing.rotation.y = t * 0.6; this.selRing.material.opacity = 0.65 + 0.2 * Math.sin(t * 3); }
    // gloomy corners for hiding dogs
    for (const x of this.list) {
      const on = !!x.dog.hiding && !x.memo.near;
      let g = this.gloom.get(x);
      if (on && !g) { g = gloomMesh(0.55); this.world3.add(g); this.gloom.set(x, g); }
      if (g) { g.visible = on; if (on) g.position.set(x.x, 0.011, x.z); }
    }
    // tap ripples
    for (const r of this.ripples) { r.t += dt; const s = 0.3 + r.t * 1.2; r.m.scale.set(s, 1, s); r.m.material.opacity = Math.max(0, 0.9 - r.t / 0.7); }
    for (const r of this.ripples.filter(r => r.t > 0.7)) { this.world3.remove(r.m); disposeTree(r.m); }
    this.ripples = this.ripples.filter(r => r.t <= 0.7);
    // soft glow under the petting finger
    this.glow.visible = false; // the touch is drawn in 2D right at the contact point (drawPetTouch)
  },
  render3(dt) {
    dt = Math.max(dt, this._frameDt || 0);
    this.rig.update(dt);
    this.cameraGuard(dt);
    if (this.treat && this.treat.late) this.treat.late();
    const close = !!this.spot && this.spot.kind !== 'pour' || ['near', 'belly', 'petside', 'shot', 'dog'].includes(this.focusK.kind);
    this.room.update(dt, game.now(), this.rig.camera, { closeup: close });
  },

  // Personal space in metres: dogs never walk through each other or the furniture, never step on a sleeping dog or a
  // poop, steer around each other ahead of time, and nobody stands in the moment you are sharing with one dog.
  steer(dt, hidden) {
    const list = this.list.filter(a => a !== hidden);
    const pinned = a => a.pose === 'sleep' || a.isDoing('held') || a.isDoing('near') || a.isDoing('eat') || a.isDoing('drink') || a.isDoing('tug') || a.isDoing('groom') || a.isDoing('bath') || a.noFloorClamp || (a.cur && a.cur.noAvoid);
    let worst = 0;
    // 1) look ahead: a walking dog curves around anyone in its path (sleepers get a wider berth)
    const passing = this._passing ??= new Map(); // which way two dogs agreed to pass, kept until they are past each other
    for (const [k, v] of passing) if ((v.t -= dt) <= 0) passing.delete(k);
    for (const p of list) {
      p.swerveT = 0; p.yielding = false;
      if (!p.moving || p.noFloorClamp) continue;
      const hx = Math.sin(p.heading), hz = Math.cos(p.heading);
      for (const q of this.list) {
        if (q === p) continue;
        const dx = q.x - p.x, dz = q.z - p.z, ahead = dx * hx + dz * hz;
        const headOn = q.moving && hx * Math.sin(q.heading) + hz * Math.cos(q.heading) < -0.3;
        const look = p.rad + q.rad + 0.35 + p.speed * 0.4 + (headOn ? 0.4 : 0);
        if (ahead <= 0 || ahead > look) continue;
        const side = dx * hz - dz * hx, clear = p.rad + q.rad + (q.pose === 'sleep' ? 0.12 : 0.04);
        if (Math.abs(side) >= clear) continue;
        const goal = p.cur && p.cur.type === 'goto' ? p.cur : null;
        if (goal && Math.hypot(goal.x - q.x, goal.z - q.z) < q.rad * 0.5) continue; // walking up to that dog on purpose
        // the free side, unless furniture or a wall is there for either of them; both keep to the side once chosen
        const key = headOn ? [p.dog.id, q.dog.id].sort().join() : p.dog.id + '>' + q.dog.id; let pass = passing.get(key);
        if (!pass) {
          const shut = (a, sd) => { const h = a.heading + sd * 0.8, o = bodyPush(a.x + Math.sin(h) * 0.35, a.z + Math.cos(h) * 0.35, h, a.len, { skip: solidSkip(a) }); return Math.hypot(o.x, o.z) > 0.03; };
          const blocked = sd => shut(p, sd) + (headOn ? shut(q, sd) : 0), free = side > 0 ? -1 : 1, l = blocked(free), r = blocked(-free);
          passing.set(key, pass = { dir: r < l ? -free : free, tight: headOn && l + r > 0, t: 0.5, wait: 0 });
        }
        if (p.stuck > 0.5 && (pass.tried = (pass.tried || 0) + dt) > 0.9) { pass.tried = 0; pass.dir = -pass.dir; } // no way through on this side: try the other
        pass.t = 0.5; const dir = pass.dir;
        // boxed in by a dog that is just standing there: that one gets up and makes room
        if (p.stuck > 0.6 && !q.moving && !pinned(q) && !q.isDoing('aside')) {
          const c = ROOM.center; q.plan([{ type: 'goto', ...standSpot(q.x + (c.x - q.x) * 0.7, q.z + (c.z - q.z) * 0.7, q.len), tag: 'aside' }]);
        }
        // in a tight place one of them waits for the other to come through
        if (pass.tight && pass.wait < 1.5 && !pinned(p) && (pinned(q) || this.list.indexOf(p) > this.list.indexOf(q))) { p.yielding = true; pass.wait += dt; }
        const near = 1 - ahead / look, over = clear - Math.abs(side);
        p.swerveT = clamp(p.swerveT + dir * Math.atan2(over, Math.max(0.15, ahead - q.rad)) * Math.min(1, near * 3), -1.2, 1.2); // it turns to go round, it does not slide
        if (ahead < p.rad + q.rad && over > clear * 0.4) p.speed *= Math.exp(-9 * dt); // about to bump: slow down
        const k = Math.min(over, near * 0.3 * dt); p.x += hz * dir * k; p.z -= hx * dir * k;
      }
    }
    // 2) hard separation
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const p = list[i], q = list[j], fp = !pinned(p), fq = !pinned(q);
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 0.001, need = (p.rad + q.rad) * (Math.max(p.stuck, q.stuck) > 1 ? 0.75 : 1);
      if (d >= need) continue;
      worst = Math.max(worst, 1 - d / need);
      let wp = fp && fq ? 0.5 : fp ? 1 : fq ? 0 : 0.5; if (fp && fq && p.moving !== q.moving) wp = p.moving ? 0.8 : 0.2;
      if (!fp && !fq) { // two busy dogs overlapping (e.g. both at the bowls): the one that is not asleep/held gives way
        const pk = p.pose === 'sleep' || p.isDoing('held') || p.isDoing('near') ? 3 : p.noFloorClamp ? 2 : 1, qk = q.pose === 'sleep' || q.isDoing('held') || q.isDoing('near') ? 3 : q.noFloorClamp ? 2 : 1;
        wp = pk > qk ? 0 : pk < qk ? 1 : 0.5; if (p.noFloorClamp && q.noFloorClamp) continue;
      }
      const amt = Math.min(need - d, Math.min(0.25 + (need - d) * 7, 1.3) * dt); // eased apart at a walking pace, never in one jerk
      p.x -= dx / d * amt * wp; p.z -= dz / d * amt * wp; q.x += dx / d * amt * (1 - wp); q.z += dz / d * amt * (1 - wp);
    }
    this.overlapNow = worst; if (this.mode === 'room') this.maxOverlap = Math.max(this.maxOverlap, worst);
    // 3) keep out of the spotlight (the moment with one dog) and of the line between it and the camera
    const sp = this.spot;
    for (const a of list) {
      if (sp && sp.actor !== a && !a.isDoing('held') && a.pose !== 'sleep' && !a.noFloorClamp && !(a.dog.hiding && !a.memo.near)) {
        const dx = a.x - sp.x, dz = a.z - sp.z, d = Math.hypot(dx, dz) || 0.001, need = sp.r * 0.9 + a.rad * 0.5;
        if (d < need) { const k = Math.min(need - d, (need - d) * dt * 3 + 0.5 * dt); a.x += dx / d * k; a.z += dz / d * k; }
        const vx = sp.cam.x - sp.x, vz = sp.cam.z - sp.z, L2 = vx * vx + vz * vz || 1;
        const u = clamp(((a.x - sp.x) * vx + (a.z - sp.z) * vz) / L2, 0, 1), px = sp.x + vx * u, pz = sp.z + vz * u;
        const dd = Math.hypot(a.x - px, a.z - pz), nd = a.rad + sp.actor.rad * 0.6 + 0.15;
        if (u > 0.02 && dd < nd) {
          let ox = a.x - px, oz = a.z - pz; if (dd < 0.01) { ox = -vz; oz = vx; }
          const l = Math.hypot(ox, oz) || 1, k = Math.min(nd - dd, (nd - dd) * dt * 6 + 0.9 * dt);
          a.x += ox / l * k; a.z += oz / l * k;
        }
      }
      // the whole body, nose to hips, stays out of the furniture and the walls (also on the way to a bowl or to you)
      if (!a.noFloorClamp && !a.isDoing('held') && (!pinned(a) || (a.moving && a.cur && a.cur.noAvoid))) {
        const p = bodyPush(a.x, a.z, a.heading, a.len, { skip: solidSkip(a) }), d = Math.hypot(p.x, p.z);
        if (d > 1e-4) { const k = Math.min(1, (Math.min(d * 14, 2.6) + 0.3) * dt / d); a.x += p.x * k; a.z += p.z * k;
          const against = -(p.x * Math.sin(a.heading) + p.z * Math.cos(a.heading)) / d; // running into something slows it down
          if (a.moving && against > 0.2) a.speed *= 1 - Math.min(0.8, against * d * 14);
        }
        // the muzzle reaches past the body and turns with the head: keep it out too (a walking dog only moves aside, so it is never held back)
        a.anchor('nose', _v); const n = noseOut(_v.x, _v.z, a.len, solidSkip(a)), s = Math.sin(a.heading), c = Math.cos(a.heading), ahead = a.moving ? n.x * s + n.z * c : 0, ease = Math.min(1, dt * 8);
        a.x += (n.x - ahead * s) * ease; a.z += (n.z - ahead * c) * ease;
      }
      if (pinned(a)) continue;
      if (this.mode === 'bath') { const T = ROOM.tub, dx = a.x - T.x, dz = a.z - T.z, d = Math.hypot(dx, dz), need = 0.55 + a.rad; if (d < need) { a.x = T.x + dx / (d || 1) * need; a.z = T.z + dz / (d || 1) * need; } }
      for (const pp of game.state.home.poops) {
        const dx = a.x - pp.x, dz = a.z - pp.z, d = Math.hypot(dx, dz), need = a.rad * 0.8 + 0.06;
        if (d < need) { const k = Math.min(need - d, 1.2 * dt) / Math.max(0.01, d); a.x += (dx || 0.01) * k; a.z += dz * k; }
      }
    }
    // being nudged aside never pushes a dog through a wall
    for (const a of list) { a.x = clamp(a.x, -ROOM.HX + 0.12, ROOM.HX - 0.12); a.z = clamp(a.z, -ROOM.HZ + 0.12, ROOM.HZ - 0.12); }
  },

  // ------------------------------------------------------------ input
  pickDog(p) {
    let best = null;
    for (const a of this.list) { const h = a.pick(p); if (h && (!best || h.dist < best.hit.dist)) best = { a, hit: h }; }
    return best;
  },
  onDown(p) {
    const id = p.id ?? 1;
    this.touches.set(id, { x: p.x, y: p.y });
    if (this.touches.size >= 2) { // second finger: pinch / pan the camera (unless you are busy petting or with a tool)
      const pr = this.press;
      if (!pr || pr.kind === 'empty' || pr.kind === 'camera') {
        if (pr && pr.kind === 'empty' && !pr.camera) { this.rig.gesture.down({ ...pr.p0, id: pr.id }); }
        this.press = { kind: 'camera', id: pr ? pr.id : id };
        this.rig.gesture.down(p); this.trail = null;
      }
      return;
    }
    this.finger = { x: p.x, y: p.y };
    if (this.menu) { this.menu = null; return; }
    const a = this.activeActor();
    if (this.mode === 'throw' && this.ctrl && this.ctrl.down(p)) { this.press = { kind: 'toy', id }; return; }
    if (this.mode === 'tug' && this.ctrl && this.ctrl.down(p)) { this.press = { kind: 'tug', id }; return; }
    if ((this.mode === 'brush' || this.mode === 'bath') && this.ctrl) {
      // the tool owns every one-finger press while grooming (strokes may start off the coat); two fingers still pinch
      this.ctrl.pdown(p); this.ctrl.pmove && this.ctrl.pmove(p); this.press = { kind: 'tool', id }; return;
    }
    // poop: tap to tidy (forgiving screen distance)
    const poops = game.state.home.poops;
    for (let i = poops.length - 1; i >= 0; i--) {
      const q = poops[i], s = gfx.toLogical(_v.set(q.x, 0.05, q.z));
      if (!s.behind && Math.hypot(p.x - s.x, p.y - s.y) < 44) { this.cleanPoop(i); this.press = null; return; }
    }
    const pick = (this.mode === 'room' || this.mode === 'throw') ? this.pickDog(p) : null;
    if (pick) {
      const d = pick.a, hit = pick.hit;
      this.press = { kind: 'dog', id, actor: d, p0: { x: p.x, y: p.y }, t0: game.time, moved: 0 };
      if (this.mode === 'throw') return;
      if (d.dog.hiding && !this.isNear(d)) { this.press.coax = true; this.coaxTap(d); return; }
      game.state.activeDogId = d.dog.id;
      if (onItsWay(d)) { // off to its bowl, its bed or a toy: it stops for you, on its feet, and goes on when you let go
        if (this.near) this.dismissNear(true);
        const n = d.dog.needs; if (d.isDoing('drink') && n.thirst < 50) d.emote('water', 2); else if (d.isDoing('eat') && n.hunger < 50) d.emote('food', 2);
        this.pet.begin(d, p, hit, { standing: true }); this.press.petting = true; if (this.focusK.kind !== 'petside' || this.focusK.actor !== d) this.setFocus('petside', d);
        return;
      }
      const busy = ['bath', 'groom', 'tug', 'fetch', 'eat', 'drink', 'treat'].some(t => d.isDoing(t));
      if (busy) { this.setFocus(d.isDoing('eat') || d.isDoing('drink') ? 'meal' : 'dog', d); d.d3.pet({ point: hit.point, region: hit.region }); this.press.inPlace = true; d.head(_v); this.fx.hearts3(_v, 1); return; }
      if (this.isNear(d)) { this.pet.begin(d, p, hit); this.press.petting = true; return; }
      this.summon(d); this.press.pendingPet = true; d.d3.pet({ point: hit.point, region: hit.region });
      return;
    }
    this.press = { kind: 'empty', id, p0: { x: p.x, y: p.y }, t0: game.time, pts: [{ x: p.x, y: p.y, t: game.time }], len: 0 };
  },
  onMove(p) {
    const id = p.id ?? 1;
    if (this.touches.has(id)) this.touches.set(id, { x: p.x, y: p.y });
    const pr = this.press;
    if (pr && pr.kind === 'camera') { this.rig.gesture.move(p); return; }
    if (!game.pointer.down && !pr) return;
    if (pr && pr.id !== id) return;
    this.finger = { x: p.x, y: p.y };
    if (!pr) return;
    if (pr.kind === 'empty') {
      const l = pr.pts[pr.pts.length - 1]; const d = Math.hypot(p.x - l.x, p.y - l.y); pr.len += d;
      pr.pts.push({ x: p.x, y: p.y, t: game.time });
      if (pr.camera) { this.rig.gesture.move(p); return; }
      if (pr.following) return;
      if (!pr.armed && pr.len > 10) { // a plain drag: orbit the camera
        pr.camera = true; this.focusK = { kind: 'free', actor: null }; this.rig.gesture.down({ ...pr.p0, id }); this.rig.gesture.move(p); return;
      }
      if (pr.armed && pr.len > 16 && this.mode === 'room') { pr.sign = true; this.trail = { pts: pr.pts, t: 0, live: true }; }
      return;
    }
    if (pr.kind === 'toy' || pr.kind === 'tug') { if (this.ctrl) this.ctrl.move(p); else this.press = null; return; }
    if (pr.kind === 'tool') { if (this.ctrl) this.ctrl.pmove(p); else this.press = null; return; }
    if (pr.kind === 'dog') {
      pr.moved += 1;
      if (pr.petting && this.pet.active) this.pet.move(p, pr.actor.pick(p));
      else if (pr.inPlace || pr.pendingPet) { const h = pr.actor.pick(p); pr.actor.d3.pet(h ? { point: h.point, region: h.region } : null); }
    }
  },
  onUp(p) {
    const id = p.id ?? 1;
    this.touches.delete(id);
    const pr = this.press;
    if (pr && pr.kind === 'camera') { this.rig.gesture.up(p); if (!this.touches.size) { this.rig.gesture.cancel(); this.press = null; this.finger = null; } return; }
    if (pr && pr.id !== id) return;
    this.press = null; this.finger = null;
    if (this.trail) this.trail.live = false;
    if (!pr) return;
    if (pr.kind === 'empty') {
      if (pr.camera) { this.rig.gesture.up({ ...p, id }); this.rig.gesture.cancel(); return; }
      if (pr.sign && pr.len > 60) { this.castTrick(pr.pts); return; }
      if (pr.following) { const a = this.activeActor(); if (a && a.isDoing('follow')) a.plan([{ type: 'pose', pose: 'sit', dur: 2.5, expression: 'happy', tailWag: 1, lookAt: 'camera', face: 'camera' }]); return; }
      if (pr.len > 24) return;
      // double tap empty space: back to the overview
      const now = game.time;
      if (this.lastTap && now - this.lastTap.t < 0.4 && Math.hypot(p.x - this.lastTap.x, p.y - this.lastTap.y) < 50) { this.lastTap = null; this.overview(); return; }
      this.lastTap = { t: now, x: p.x, y: p.y };
      this.tapFloor(p);
      return;
    }
    if (pr.kind === 'toy') { if (this.ctrl) this.ctrl.up(p); return; }
    if (pr.kind === 'tug') { if (this.ctrl) this.ctrl.up(p); return; }
    if (pr.kind === 'tool') { if (this.ctrl) this.ctrl.pup(p); return; }
    if (pr.kind === 'dog') {
      const a = pr.actor;
      if (pr.petting) { if (this.pet.active) this.pet.end(); return; }
      a.d3.pet(null);
      if (pr.coax || this.mode !== 'room') return;
      if (pr.inPlace) return;
      if (a.pose === 'sleep') { a.emote('sleep', 1.5); audio.play('pant'); return; }
      if (this.isNear(a) && !pr.pendingPet) { a.hop(90); audio.play('bark'); a.emote('heart', 1.3); }
    }
  },
  // The system took the finger away: let go gently, nothing is thrown, cast, tapped or called.
  onCancel(p) {
    const pr = this.press;
    if (pr && pr.id === (p.id ?? 1)) {
      if (pr.kind === 'toy') { if (this.ctrl && this.ctrl.state === 'held') this.ctrl.state = 'hand'; pr.kind = 'dropped'; }
      else if (pr.kind === 'empty' && !pr.camera && !pr.following) pr.kind = 'dropped';
      else if (pr.kind === 'dog' && !pr.petting) { pr.actor.d3.pet(null); pr.kind = 'dropped'; }
    }
    this.onUp(p);
  },
  // tap the floor: the selected dog trots over to that spot
  tapFloor(p) {
    const g = gfx.groundPoint(p); if (!g) return;
    const w = ROOM.walk; if (g.x < w.x0 - 0.2 || g.x > w.x1 + 0.2 || g.z < w.z0 - 0.3 || g.z > w.z1 + 0.3) return;
    const a = this.activeActor(); if (!a || (this.mode !== 'room' && this.mode !== 'throw')) return;
    if (a.isDoing('bath') || a.isDoing('held') || a.isDoing('fetch') || a.isDoing('groom')) return;
    const r = ringMesh(0.12); r.position.set(g.x, 0.014, g.z); this.world3.add(r); this.ripples.push({ m: r, t: 0 });
    if (this.near && this.near.actor === a) this.dismissNear(true);
    const tz = clamp(g.z, w.z0, w.z1), tx = clamp(g.x, w.x0, w.x1);
    const far = Math.hypot(tx - a.x, tz - a.z) > 1.0;
    a.plan([
      { type: 'pose', pose: a.pose === 'sleep' ? 'lie' : 'stand', dur: a.pose === 'sleep' ? 0.8 : 0.1, expression: 'curious', onStart: x => x.emote('!', 1) },
      { type: 'do', fn: x => leaveBed(x) },
      { type: 'goto', x: tx, z: tz, run: far, stop: 0.08, expression: 'excited', tailWag: 1, tag: 'come', face: 'camera' },
      { type: 'pose', pose: 'sit', dur: 3, expression: 'happy', tailWag: 1, lookAt: 'camera', face: 'camera', onStart: x => { x.squashImpulse(0.2); audio.play('yip'); } },
    ]);
  },
  cleanPoop(i) {
    const st = game.state, q = st.home.poops[i];
    st.home.poops.splice(i, 1);
    _v.set(q.x, 0.06, q.z);
    this.fx.burst3('poof', _v, 5, { speed: [0.1, 0.35], size: 30, life: 0.7 });
    this.fx.burst3('sparkle', _v, 6, { speed: [0.3, 0.7], size: 18 });
    st.money += 3; this.fx.text3(_v.clone().setY(0.25), '+3', '#b8862b', 26);
    audio.play('pop'); audio.play('coin');
    if (!st.home.poops.length) ui.toasts = ui.toasts.filter(t => !/accident|missed you/.test(t.msg));
    if (!this._toldTidy) { this._toldTidy = true; ui.toast('All tidy! +3 coins', { icon: 'coin' }); }
    game.save();
  },

  // ------------------------------------------------------------ draw (2D on top of the 3D room)
  draw(ctx) {
    const st = game.state, t = game.time;
    if (!this.scene3) return;
    if (this.trail && this.mode === 'room') this.drawTrail(ctx, t);
    if (this.ctrl && this.ctrl.draw2d) this.ctrl.draw2d(ctx);
    if (this.treat && this.treat.draw2d) this.treat.draw2d(ctx);
    for (const a of this.list) if (a.dog.hiding && !a.memo.near) drawRainCloud(ctx, a, t, this.hidingReady(a.dog));
    const intimate = this.pet.active || (this.near && this.near.phase === 'close') || ['brush', 'bath', 'tug'].includes(this.mode) || (this.treat && !this.treat.done);
    if (intimate) drawSoftVignette(ctx, HUD_H, bottomY(), this.pet.active ? 1 : 0.6);
    if (this.focusK.kind === 'overview' && this.mode === 'room') this.drawNames(ctx);
    this.fx.draw(ctx);
    // thought bubbles never cover a care moment: the dog you are busy with keeps its face clear of them
    const quiet = this.pet.active || ['brush', 'bath', 'tug'].includes(this.mode) || (this.treat && !this.treat.done) || (this.spot && this.spot.kind === 'meal');
    for (const a of this.list) if (!(quiet && (!this.spot || a === this.spot.actor || this.mode !== 'room'))) a.drawBubble(ctx);
    if (this.pet.active && this.finger) drawPetTouch(ctx, this.pet, this.finger, t);
    const pr = this.press;
    if (pr && pr.kind === 'empty' && pr.armed && !pr.sign && !pr.following && this.finger) { // "keep holding / draw a sign" cue
      const k = clamp((t - pr.t0 - 0.3) / 0.65, 0, 1);
      ctx.save(); ctx.strokeStyle = PAL.butter; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(this.finger.x, this.finger.y, 34, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke();
      icon(ctx, 'sparkle', this.finger.x, this.finger.y - 46, 20 + Math.sin(t * 10) * 3, '#fffbe0'); ctx.restore();
    }
    if (!st.dogs.length) { this.drawEmpty(ctx, t); drawNav(ctx, 'home'); return; }
    drawHud(ctx, this);
    if (this.focusK.kind !== 'overview' && this.mode === 'room') {
      const b = ui.button(ctx, { id: 'cam_overview', x: 14, y: HUD_H + 4, w: 112, h: 44, label: '', style: 'secondary', color: 'rgba(255,246,234,0.95)', onTap: () => this.overview() });
      icon(ctx, 'house', b.x + 26, b.y + b.h / 2, 24, PAL.terracotta);
      text(ctx, 'Room', b.x + 70, b.y + b.h / 2 + 1, { size: 17, color: PAL.cocoa, weight: 900 });
    }
    this.drawCoax(ctx, t);
    this.drawBar(ctx, t);
    if (this.menu) this.drawMenu(ctx, t);
    drawNav(ctx, 'home');
  },
  // Seen from across the room a puppy is tiny: a little name tag over each small dog (and the chosen one) finds it.
  drawNames(ctx) {
    for (const a of this.list) {
      if (a.bubble || a.dog.hiding || a.fade < 0.5) continue;
      a.head(_v); _v.y += a.h * 0.45; const q = gfx.toLogical(_v); if (q.behind || q.x < 8 || q.x > W - 8) continue;
      _v.y = a.base; const foot = gfx.toLogical(_v), sel = a === this.activeActor() && this.list.length > 1;
      if (!sel && Math.abs(foot.y - q.y) > 70) continue;
      ctx.font = font(15, 800); const w = ctx.measureText(a.dog.name).width + 20, x = clamp(q.x, w / 2 + 6, W - w / 2 - 6), y = q.y - 20;
      if (y < HUD_H + 14 || y > bottomY() - 14) continue;
      ctx.fillStyle = sel ? PAL.butter : 'rgba(255,246,234,0.92)'; roundRect(ctx, x - w / 2, y - 13, w, 26, 13); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
      text(ctx, a.dog.name, x, y + 1, { size: 15, color: PAL.cocoa, weight: 800 });
    }
  },
  drawTrail(ctx, t) {
    const tr = this.trail, pts = tr.pts; if (pts.length < 2) return;
    const k = tr.live ? 1 : Math.max(0, 1 - tr.t / 0.6);
    if (k <= 0) { this.trail = null; return; }
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.35 * k; ctx.strokeStyle = PAL.terracotta; ctx.lineWidth = 16;
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
    ctx.globalAlpha = 0.9 * k; ctx.strokeStyle = PAL.butter; ctx.lineWidth = 6; ctx.stroke();
    ctx.restore();
    const e = pts[pts.length - 1];
    if (tr.live) icon(ctx, 'sparkle', e.x, e.y, 22 + Math.sin(t * 12) * 3, '#fffbe0');
  },

  drawBar(ctx, t) {
    const y0 = bottomY(), h = H - NAV_H - y0;
    ctx.fillStyle = '#f3dcc0'; ctx.fillRect(0, y0, W, h);
    ctx.fillStyle = PAL.cocoa; ctx.fillRect(0, y0, W, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(0, y0 + 3, W, 4);
    const st = game.state, a = this.activeActor();
    const c = this.ctrl;
    const hint = () => {
      switch (this.mode) {
        case 'throw': return c && c.offering ? `Take the ${ITEMS[c.id]?.name || 'toy'} from ${c.offering.dog.name}'s mouth!` : c && c.state === 'hand' ? `Flick the ${ITEMS[c.id]?.name || 'toy'} into the room!` : 'Fetch!';
        case 'tug': return c && c.over ? (c.winner === 'you' ? 'You won the tug!' : 'Rematch soon!') : c && c.ready && c.ready() ? (c.started ? (c.m < -0.4 ? 'Nearly! Keep pulling!' : c.m > 0.4 ? 'Hold on tight! Pull!' : 'Pull away from the dog!') : 'Grab the knot and pull. Tug, tug!') : 'Get ready...';
        case 'brush': return !c ? '' : c.done ? 'So fluffy!' : !c.ready() && !c.cells ? 'Getting comfy...' : `${['Brush the chest and ears', 'Now brush the back', 'Brush the tummy'][c.si || 0]}  ${Math.round(c.pct * 100)}%`;
        case 'bath': return !c ? '' : c.phase === 'scrub' ? `Scrub with the sponge! ${Math.round(c.progress * 100)}%` : c.phase === 'rinseReady' ? 'All soapy! Touch the dog to rinse.' : c.phase === 'enter' ? 'Into the tub...' : c.phase === 'hopOut' ? 'Out of the tub!' : c.phase === 'rinse' ? `Hold your finger on the suds! ${Math.round(c.progress * 100)}%` : c.phase === 'towel' ? `Rub dry with the towel! ${Math.round(c.progress * 100)}%` : c.phase === 'sparkle' || c.phase === 'out' ? 'Squeaky clean!' : 'Shake shake!';
      }
      return '';
    };
    if (this.mode !== 'room') {
      panel(ctx, 14, y0 + 14, W - 28, h - 26, { fill: PAL.cream, r: 20, shadow: false });
      const rinseBtn = this.mode === 'bath' && c && c.phase === 'rinseReady';
      text(ctx, rinseBtn ? 'All soapy!' : hint(), 30, y0 + h / 2 + 1, { size: 20, align: 'left', color: PAL.ink, maxWidth: rinseBtn ? W - 340 : W - 210 });
      if (this.mode === 'brush' || this.mode === 'bath') {
        const pg = !c ? 0 : this.mode === 'brush' ? c.pct : c.progress;
        ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, 30, y0 + h - 34, W - 230, 10, 5); ctx.fill();
        ctx.fillStyle = this.mode === 'bath' ? '#8fd0f2' : PAL.coral; roundRect(ctx, 30, y0 + h - 34, Math.max(10, (W - 230) * pg), 10, 5); ctx.fill();
      }
      if (rinseBtn) ui.button(ctx, { id: 'rinse', x: W - 300, y: y0 + 18, w: 120, h: h - 36, label: 'Rinse', color: '#8fd0f2', onTap: () => this.ctrl.rinse() });
      ui.button(ctx, { id: 'done', x: W - 168, y: y0 + 18, w: 140, h: h - 36, label: c && (this.mode === 'bath' ? !['out', 'sparkle', 'towel'].includes(c.phase) : this.mode === 'brush' && !c.done) ? 'Stop' : 'Done', style: 'primary', onTap: () => this.setMode('room') });
      return;
    }
    const acts = [
      ['feed', 'Feed', () => { this.menu = this.menu === 'food' ? null : 'food'; }, this.ownedFood().length > 0],
      ['water', 'Water', () => this.doWater(), true],
      ['brush', 'Brush', () => hasItem(st, 'brush') ? this.setMode('brush') : ui.toast('You need a brush. Find one in the Shop!'), hasItem(st, 'brush')],
      ['bath', 'Bath', () => { if (!hasItem(st, 'shampoo')) return ui.dialog({ title: 'Out of shampoo', body: `${SHOPS.pantry.name} on Market Lane sells more.`, h: 1, buttons: [{ label: 'Later' }, { id: 'buy_shampoo', label: 'Buy some', icon: 'bag', onTap: () => game.go('shop', { shop: 'pantry', tab: 'grooming' }) }] }); this.setMode('bath'); }, hasItem(st, 'shampoo')],
      ['play', 'Play', () => { this.menu = this.menu === 'toys' ? null : 'toys'; }, this.ownedToys().length > 0],
      ['cuddle', 'Cuddle', () => this.setMode('closeup'), true],
      ['call', 'Call', () => this.callDogs(), true],
    ];
    const gap = 6, bw = (W - 20 - gap * (acts.length - 1)) / acts.length, bh = h - 22;
    acts.forEach(([id, label, fn, ok], i) => {
      const x = 10 + i * (bw + gap), y = y0 + 12;
      const busy = (id === 'feed' || id === 'water') && this.pour && !this.pour.done;
      const b = ui.button(ctx, { id: 'act_' + id, x, y, w: bw, h: bh, style: 'secondary', color: this.menu && (this.menu === 'food' && id === 'feed' || this.menu === 'toys' && id === 'play') ? PAL.butter : ok ? PAL.cream : '#e6dbd0', onTap: fn, disabled: busy || !a });
      const dy = ui.pressed && ui.pressed.id === b.id ? 4 : 0;
      ctx.save(); if (!ok) ctx.globalAlpha = 0.45;
      actionIcon(ctx, id, x + bw / 2, y + bh * 0.4 + dy, 0.9, t);
      ctx.restore();
      text(ctx, label, x + bw / 2, y + bh - 13 + dy, { size: 16, color: ok ? PAL.cocoa : 'rgba(90,61,49,0.5)', weight: 900, maxWidth: bw - 8, oneLine: true });
      if (id === 'bath' && ok) badge(ctx, x + bw - 10, y + 8, st.inventory.shampoo);
    });
  },

  drawMenu(ctx, t) {
    const st = game.state, isFood = this.menu === 'food';
    const ids = isFood ? this.ownedFood() : this.ownedToys();
    const rowH = Math.min(66, (bottomY() - 80) / ids.length - 8), w = W - 40, h = ids.length ? ids.length * (rowH + 8) + 64 : 172; // (a full larder on a short screen: lower rows, so all of them fit)
    const x = 20, y = bottomY() - h - 8;
    ui.toastY = Math.max(HUD_H + 40, y - 40); // messages float above the menu, never over it
    panel(ctx, x, y, w, h, { fill: PAL.cream, r: 22 });
    text(ctx, isFood ? 'Pick a meal' : 'Pick a toy', x + 24, y + 30, { size: 22, align: 'left', color: PAL.terracotta });
    ui.button(ctx, { id: 'menu_close', x: x + w - 62, y: y + 7, w: 50, h: 42, label: '×', style: 'secondary', onTap: () => { this.menu = null; } });
    if (!ids.length) {
      text(ctx, isFood ? 'No food left!' : 'No toys yet!', W / 2, y + 74, { size: 20 });
      ui.button(ctx, { id: 'menu_shop', x: W / 2 - 120, y: y + 98, w: 240, h: 56, label: isFood ? 'Buy food' : 'Buy toys', icon: 'bag', onTap: () => game.go('shop', { shop: 'pantry', tab: isFood ? 'food' : 'toy' }) });
      return;
    }
    ids.forEach((id, i) => {
      const it = ITEMS[id], ry = y + 54 + i * (rowH + 8);
      ui.button(ctx, { id: (isFood ? 'food_' : 'toy_') + id, x: x + 14, y: ry, w: w - 28, h: rowH, style: 'secondary', color: PAL.white, name: it.name + (isFood ? `, ${st.inventory[id]} left` : ''), onTap: () => {
        this.menu = null;
        if (isFood) this.doFeed(id);
        else if (id === 'rope') this.setMode('tug');
        else this.setMode('throw', THROWABLE.has(id) ? id : 'ball');
      } });
      if (isFood) { if (it.kind === 'treat') icon(ctx, 'bone', x + 52, ry + rowH / 2, 32, '#e8c08c'); else { ctx.save(); ctx.translate(x + 52, ry + rowH / 2); ctx.scale(0.85, 0.85); actionIcon(ctx, 'feed', 0, 0, 1, t); ctx.restore(); } }
      else drawToy(ctx, id, x + 52, ry + rowH / 2, 1.45, id === 'disc' ? -0.15 : id === 'rope' ? -0.2 : 0);
      text(ctx, it.name, x + 96, ry + rowH / 2 - (rowH < 50 ? 6 : 9), { size: 20, align: 'left', color: PAL.ink });
      const sub = isFood ? (it.kind === 'treat' ? `Hand-feed  ·  +${it.fill} food  +${it.happy || 0} fun` : `Into the bowl  ·  +${it.fill} food${it.happy ? `  +${it.happy} fun` : ''}`) : (id === 'rope' ? 'Tug of war!' : id === 'squeaky' ? 'Throw it. Squeak squeak!' : 'Throw and fetch');
      text(ctx, sub, x + 96, ry + rowH / 2 + 14, { size: 14, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: w - 166, oneLine: true });
      if (isFood) text(ctx, '×' + st.inventory[id], x + w - 44, ry + rowH / 2, { size: 20, color: PAL.cocoa });
    });
  },

  drawEmpty(ctx, t) {
    const y = H * 0.48, w = W - 70, h = 250, x = 35;
    panel(ctx, x, y - 160, w, h, { fill: 'rgba(255,246,234,0.97)', r: 28 });
    icon(ctx, 'heart', W / 2, y - 120 + Math.sin(t * 3) * 3, 40, PAL.coral);
    text(ctx, 'A cosy home, ready for a pup', W / 2, y - 76, { size: 25, color: PAL.terracotta });
    wrapText(ctx, 'The bed is fluffed and the bowls are shiny. Little ones at the shelter are waiting for a foster home.', x + 30, y - 52, w - 60, { size: 18, align: 'left', color: PAL.cocoa });
    ui.button(ctx, { id: 'go_foster', x: W / 2 - 130, y: y + 18, w: 260, h: 60, label: 'Meet the pups', icon: 'paw', onTap: () => game.go('foster') });
    const y0 = bottomY(), h2 = H - NAV_H - y0;
    ctx.fillStyle = '#f3dcc0'; ctx.fillRect(0, y0, W, h2); ctx.fillStyle = PAL.cocoa; ctx.fillRect(0, y0, W, 3);
    text(ctx, 'Your foster dogs will live here.', W / 2, y0 + h2 / 2, { size: 18, color: PAL.cocoa });
  },

  // ------------------------------------------------------------ debug helpers (screenshots / critics)
  slowDrag(points, ms = 1200) {
    const pts = points.map(([x, y]) => ({ x, y }));
    const segs = []; let total = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); segs.push(d); total += d; }
    const at = k => { let d = k * total; for (let i = 0; i < segs.length; i++) { if (d <= segs[i] || i === segs.length - 1) { const u = segs[i] ? Math.min(1, d / segs[i]) : 1; return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * u, y: pts[i].y + (pts[i + 1].y - pts[i].y) * u, id: 1 }; } d -= segs[i]; } return { ...pts[pts.length - 1], id: 1 }; };
    const p0 = { ...pts[0], id: 1 };
    game.pointer.down = true;
    if (!ui.pointerDown(p0)) this.onDown(p0);
    const start = performance.now();
    return new Promise(res => {
      const iv = setInterval(() => {
        const k = Math.min(1, (performance.now() - start) / ms), p = pts.length > 1 ? at(k) : p0;
        Object.assign(game.pointer, p); ui.pointerMove(p); this.onMove(p);
        if (k >= 1) { clearInterval(iv); game.pointer.down = false; if (!ui.pointerUp(p)) this.onUp(p); res('done'); }
      }, 16);
    });
  },
  // Where on screen is a region of dog i? (sampled by picking the real 3D body)
  regionPoint(i, region) {
    const a = this.list[i] ?? this.activeActor(); if (!a) return null;
    const pts = [a.head(new THREE.Vector3()), a.anchor('tail', new THREE.Vector3()), new THREE.Vector3(a.x, a.base, a.z), a.chest(new THREE.Vector3())].map(v => gfx.toLogical(v));
    const x0 = Math.min(...pts.map(q => q.x)) - 50, x1 = Math.max(...pts.map(q => q.x)) + 50, y0 = Math.min(...pts.map(q => q.y)) - 60, y1 = Math.max(...pts.map(q => q.y)) + 20;
    const hits = [], any = [];
    for (let gx = 0; gx <= 24; gx++) for (let gy = 0; gy <= 24; gy++) {
      const p = { x: x0 + (x1 - x0) * gx / 24, y: y0 + (y1 - y0) * gy / 24 };
      const h = a.pick(p); if (!h) continue;
      any.push(p); if (h.region === region) hits.push(p);
    }
    const use = hits.length ? hits : null;
    if (!use) return null;
    const cx = use.reduce((s, p) => s + p.x, 0) / use.length, cy = use.reduce((s, p) => s + p.y, 0) / use.length;
    const best = use.reduce((m, p) => Math.hypot(p.x - cx, p.y - cy) < Math.hypot(m.x - cx, m.y - cy) ? p : m, use[0]);
    return [Math.round(best.x), Math.round(best.y)];
  },
  // Bring dog i close (camera in) and gently rub a region back and forth for ms milliseconds. The finger follows the
  // region as the dog (and the camera) move, like a player's would.
  async debugPet(i = 0, region = 'head', ms = 2000, amp = 22) {
    const a = this.list[i] ?? this.activeActor(); if (!a) return 'no dog';
    if (!this.isNear(a)) { this.summon(a, { keep: true }); for (let k = 0; k < 40 && !this.isNear(a); k++) await new Promise(r => setTimeout(r, 100)); await new Promise(r => setTimeout(r, 700)); }
    const ix = this.list.indexOf(a), find = () => this.regionPoint(ix, region) || this.regionPoint(ix, 'back') || this.regionPoint(ix, 'body') || this.regionPoint(ix, 'head');
    let c = find(); if (!c) return 'no region';
    const p0 = { x: c[0] - amp, y: c[1], id: 1 };
    game.pointer.down = true; Object.assign(game.pointer, p0);
    if (!ui.pointerDown(p0)) this.onDown(p0);
    const start = performance.now(); let lastFind = start;
    await new Promise(res => {
      const iv = setInterval(() => {
        const now = performance.now(), k = (now - start) / 160;
        if (now - lastFind > 500) { lastFind = now; c = this.regionPoint(ix, region) || c; }
        const p = { x: c[0] + Math.sin(k * Math.PI) * amp, y: c[1] + Math.sin(k * 0.7) * 4, id: 1 };
        Object.assign(game.pointer, p); ui.pointerMove(p); this.onMove(p);
        if (now - start >= ms) { clearInterval(iv); game.pointer.down = false; if (!ui.pointerUp(p)) this.onUp(p); res(); }
      }, 16);
    });
    return this.pet.region || region;
  },
  // Zigzag the brush / sponge / shower / towel over the whole coat.
  async debugScrub(ms = 3000, rows = 10) {
    const c = this.ctrl; if (!c || !c.debugCells) return 'no tool';
    for (let k = 0; k < 40 && this.ctrl === c && (c.phase === 'enter' || (c.ready && !c.ready() && !c.done)); k++) await new Promise(r => setTimeout(r, 100));
    const cells = c.debugCells(); if (!cells.length) return 'no cells';
    const x0 = Math.min(...cells.map(q => q.x)), x1 = Math.max(...cells.map(q => q.x)), y0 = Math.min(...cells.map(q => q.y)), y1 = Math.max(...cells.map(q => q.y));
    const pts = [];
    for (let i = 0; i <= rows; i++) { const y = y0 + (y1 - y0) * i / rows; pts.push([i % 2 ? x1 : x0, y], [i % 2 ? x0 : x1, y + (y1 - y0) / rows / 2]); }
    return this.slowDrag(pts, ms);
  },
  // Keep scrubbing until the tool's phase changes (or n tries). Returns the new phase.
  async debugScrubPhase(n = 6, ms = 2500) {
    const c = this.ctrl; if (!c) return 'no tool';
    for (let k = 0; k < 40 && this.ctrl === c && c.phase === 'enter'; k++) await new Promise(r => setTimeout(r, 100));
    const ph = c.phase, si = c.si;
    for (let i = 0; i < n && this.ctrl === c && c.phase === ph && c.si === si && !c.done; i++) await this.debugScrub(ms);
    return this.ctrl === c ? (c.phase || c.si) : 'closed';
  },
  debugThrow(power = 0.7, side = 0, id = 'ball') {
    if (this.mode !== 'throw') this.setMode('throw', id);
    const c = this.ctrl; if (!c || c.state !== 'hand') return 'busy';
    c.state = 'held'; c.launch(power, side); return 'thrown';
  },
  setHour(h) { const now = new Date(game.now()), cur = now.getHours() + now.getMinutes() / 60; let d = h - cur; if (d < 0) d += 24; game.debug.advanceHours(d); return d; },
  info() {
    const r = this.rig.state;
    return {
      mode: this.mode, focus: this.focusK.kind, cam: { yaw: +r.yaw.toFixed(2), pitch: +r.pitch.toFixed(2), dist: +r.dist.toFixed(2) }, stats: { ...gfx.stats },
      near: this.near ? { dog: this.near.actor.dog.name, phase: this.near.phase } : null, pet: this.pet.active ? { region: this.pet.region, units: this.pet.units, rolled: this.pet.rolled } : null,
      dogs: this.list.map(a => ({ name: a.dog.name, x: +a.x.toFixed(2), z: +a.z.toFixed(2), pose: a.pose, task: a.cur && (a.cur.tag || a.cur.type), h: +a.h.toFixed(2), bond: Math.round(a.dog.bond), hiding: !!a.dog.hiding })),
      ctrl: this.ctrl ? { kind: this.ctrl.kind || this.mode, phase: this.ctrl.phase, stage: this.ctrl.si, progress: +(this.ctrl.progress ?? this.ctrl.pct ?? 0).toFixed(2), state: this.ctrl.state, done: !!this.ctrl.done } : null,
      poops: game.state.home.poops.length, maxOverlap: +this.maxOverlap.toFixed(2),
    };
  },
};

function badge(ctx, x, y, n) {
  ctx.fillStyle = PAL.cocoa; ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.fill(); // (how many are left: a count, not an alert)
  ctx.lineWidth = 2; ctx.strokeStyle = PAL.white; ctx.stroke();
  text(ctx, String(n), x, y + 1, { size: 13, color: PAL.white });
}

// A little grey rain cloud over a dog hiding from neglect (it brightens once the dog has eaten and drunk).
function drawRainCloud(ctx, a, t, ready) {
  a.head(_v); _v.y += Math.max(0.15, a.h * 0.7);
  const q = gfx.toLogical(_v); if (q.behind) return;
  const x = q.x, y = q.y + Math.sin(t * 1.6) * 3;
  ctx.save();
  ctx.fillStyle = ready ? 'rgba(200,210,230,0.95)' : 'rgba(130,140,165,0.95)'; ctx.strokeStyle = 'rgba(70,75,100,0.9)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(x - 20, y, 14, Math.PI * 0.5, Math.PI * 1.5); ctx.arc(x - 4, y - 10, 16, Math.PI, Math.PI * 1.9); ctx.arc(x + 16, y - 2, 13, Math.PI * 1.3, Math.PI * 0.5); ctx.closePath(); ctx.fill(); ctx.stroke();
  if (!ready) {
    ctx.strokeStyle = '#7fb0e0'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) { const u = (t * 1.4 + i * 0.27) % 1, dx = -20 + i * 12; ctx.globalAlpha = 1 - u; ctx.beginPath(); ctx.moveTo(x + dx, y + 16 + u * 30); ctx.lineTo(x + dx - 2, y + 24 + u * 30); ctx.stroke(); }
  } else { ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 3); icon(ctx, 'heart', x + 30, y - 18, 16, PAL.coral); }
  ctx.restore();
}
