// The walk itself, in 3D: you lead the way by dragging (or tapping) on the ground; your dog trots ahead on a real,
// swinging leash, pulls toward smells, other dogs and critters, stops to sniff when you stop. Moments from
// walk/events.js happen in the street around you (events3d.js). The camera follows behind and can be orbited
// (one finger on the sky, two fingers anywhere) and pinched. 2D HUD on top: progress, needs, prompts, mini-map.
import { THREE, gfx } from '../gfx/gfx.js';
import { createCameraRig } from '../gfx/camera.js';
import { game } from '../game.js';
import { ui, PAL, text, panel, roundRect, icon, font } from '../ui.js';
import { W, H } from '../config.js';
import { clamp } from '../state.js';
import { audio } from '../audio.js';
import { createDog3D } from '../dog3d/dog3d.js';
import * as town from '../walk/town.js';
import { drawSpotIcon } from '../walk/town.js';
import { buildTrack } from '../walk/events.js';
import { drawItemArt, NEIGHBOURS, neighbourDog } from '../walk/people.js';
import { timeOfDay } from '../walk/street.js';
import { buildWorld, routePath, PXM, toWorld, toMap, WALK_U } from './world.js';
import { makePerson, YOU, PASSERS } from './people3d.js';
import { makeLeash } from './leash3d.js';
import { Props } from './props3d.js';
import { Npc } from './npc.js';
import { EV } from './events3d.js';
import { PACE, DISP, V, wp, frameAt, scr, floater, hearts, attract, holdOwner, setAct, oneShot, markSpot, collectItem, curNeeds, nameOf, itemName, dogHead, flat } from './core.js';

const HURRY_S = 2.6, MAX_FORKS = 2, FORK_MIN_T = 10;
const SHORT = { bakery: 'Bakery', pond: 'Pond', park: 'Park', cafe: 'Café', shop: 'Market Lane', foster: 'Foster Centre', hill: 'Lookout Hill', beach: 'Beach', garden: 'Daisy Row', home: 'Home' };
const _v = new THREE.Vector3(), _u = new THREE.Vector3(), _h = new THREE.Vector3(), _c = new THREE.Vector3();
const angTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
const CAMS = [{ name: 'Follow', yaw: -0.18, pitch: 0.42, k: 1, ahead: 1.6 }, { name: 'Side', yaw: -1.4, pitch: 0.26, k: 0.8, ahead: 0.3 }, { name: 'High', yaw: -0.15, pitch: 0.95, k: 1.6, ahead: 1.2 }, { name: 'Close', yaw: -0.9, pitch: 0.2, k: 0.6, ahead: 0.4 }];

// ===================================================================== create / dispose
export function createWalk({ dog, P, stage, seed, track, route, routeM, hooks }) {
  const now = game.now();
  const world = buildWorld({ tod: timeOfDay(now), seed });
  const props = new Props(world.scene);
  const d3 = createDog3D(dog, { now });
  world.scene.add(d3.root);
  const owner = makePerson(YOU); world.scene.add(owner.root);
  const leash = makeLeash({ length: 1.75, color: PAL.coral }); world.scene.add(leash.mesh);
  const path = routePath(route, track.nodeX);
  const pace = PACE[stage] || PACE.adult;
  const base = 2.6 + (d3.height || 0.4) * 6;
  const rig = createCameraRig({ target: [0, 0.4, 0], yaw: 0, pitch: 0.36, dist: base, fov: 62, minPitch: 0.08, maxPitch: 1.3, minDist: 1.2, maxDist: 22, far: 260 });
  rig.camera.near = 0.08; rig.camera.updateProjectionMatrix();
  // paw prints on the pavement showing the loop ahead
  const pawTex = props.texOf('paw', 64, 64, (ctx) => { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(32, 40, 13, 11, 0, 0, 7); ctx.fill(); for (const [x, y] of [[16, 26], [26, 17], [38, 17], [48, 26]]) { ctx.beginPath(); ctx.ellipse(x, y, 6, 7.5, 0, 0, 7); ctx.fill(); } });
  const pawMat = props.keep(new THREE.MeshBasicMaterial({ map: pawTex, color: '#ef8a6a', transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
  const trail = new THREE.InstancedMesh(props.geo(new THREE.PlaneGeometry(0.34, 0.34).rotateX(-Math.PI / 2)), pawMat, 14); trail.frustumCulled = false; world.scene.add(trail);
  const ringM = new THREE.Mesh(props.geo(new THREE.RingGeometry(0.3, 0.42, 24).rotateX(-Math.PI / 2)), props.keep(new THREE.MeshBasicMaterial({ color: PAL.coral, transparent: true, depthWrite: false, toneMapped: false })));
  ringM.visible = false; world.scene.add(ringM);

  const w = {
    dog, P, stage, seed, track, street: track.street, route: route.slice(), routeM, hooks, pace,
    world, props, d3, owner, leash, path, rig, trail, ringM, camBase: base,
    events: [], evI: 0, active: null, forks: 0, forkS: 0,
    t: 0, prog: 0, lastProg: 0, total: path.total,
    opos: wp({ path, world }, 0.2, WALK_U + 0.5), ovel: V(), oyaw: 0,
    dpos: wp({ path, world }, 1.6, WALK_U - 0.3), dvel: V(), dyaw: 0, dspeed: 0,
    fingerLead: false, leadTo: null, finger: null, ptrs: new Map(),
    tens: 0, strain: 0, brace: false, hand: V(), yank: 0, shake: 0, hurry: 0,
    act: 'stand', curAct: 'stand', expr: 'happy', curExpr: '', wag: 0.7, look: null,
    floats: [], parts: [], items: [], trophies: [], npcs: [], passers: [], prompt: null, banner: null, visited: new Set(),
    res: { finds: [], friends: [], places: [], nose: 0, bond: 0, fun: 0, energy: 0, thirst: 0, clean: 0, pp: 0, scooped: 0, missed: 0, heel: 0, dragged: 0, splashes: 0, lost: 0, tags: 0, sniffs: 0, eaten: 0, petted: 0 },
    dirt: clamp(1 - dog.needs.clean / 100, 0, 1) * 0.6, chipBump: 0, interacted: false, moved: 0,
    camMode: 0, yawOff: CAMS[0].yaw, pitch: CAMS[0].pitch, distK: 1, camHead: 0, camUser: -9,
    flopCD: 10, whiffT: 7 + Math.random() * 4, idleT: 0, ending: 0, shopAfter: false, startedAt: now, offLeash: false, pantT: 0,
  };
  w.groundAt = (p) => { const g = gfx.view ? gfx.groundPoint(p, w.dpos.y) : null; if (!g || g.distanceTo(w.dpos) > 45) return null; return g; };
  w.takeFork = (e, k, walked) => takeFork(w, e, k, walked);
  // face along the route
  const f0 = frameAt(w, 1); w.oyaw = w.dyaw = w.camHead = Math.atan2(f0.tx, f0.tz);
  for (const e of track.events) w.events.push(conv(w, e));
  // camera starts behind and above, then settles in
  rig.goal.yaw = w.camHead + Math.PI + w.yawOff; rig.goal.pitch = 0.5; rig.goal.dist = base * 1.4; rig.goal.target.copy(w.dpos); rig.snap();
  syncBodies(w, 0);
  w.owner.hand(w.hand); d3.anchor('collar', _c); leash.snapTo(w.hand, _c);
  gfx.use({ scene: world.scene, camera: rig.camera, update: (dt) => { rig.update(dt); } });
  return w;
}
// walk/events.js positions are track px: give each event its route distance (m) and 3D bits
function conv(w, e) {
  e.s = e.x * PXM;
  if (e.type === 'gift') {
    e.place3 = e.who === 'baker' ? 'bakery' : 'shop';
    const door = w.world.places[e.place3].door, guess = (e.door ?? e.x) * PXM;
    e.s = Math.max(2, w.path.project(door.x, door.z, guess - 25, guess + 25).s - 4);
  }
  return e;
}
export function disposeWalk(w) {
  if (!w || w.disposed) return;
  w.disposed = true;
  for (const n of w.npcs.concat(w.passers)) n.dispose && !n.dead && n.dispose();
  for (const e of w.events) if (e.pals) for (const p of e.pals) p.n.dispose();
  w.d3.root.removeFromParent(); w.d3.dispose(); w.owner.dispose(); w.leash.dispose();
  w.props.dispose(); w.world.dispose();
  if (gfx.view && gfx.view.scene === w.world.scene) gfx.use(null);
}

// ===================================================================== update
export function walkUpdate(w, dt) {
  w.t += dt;
  // per-frame wishes, set by events and the body below
  w.attr = null; w.ownerHold = false; w.ownerGoto = null; w.act = 'stand'; w.look = null; w.petHit = null; w.pullBoost = 0;
  w.expr = curNeeds(w).energy < 15 ? 'sleepy' : 'happy'; w.wag = 0.7;
  if (w.hurry > 0) w.hurry -= dt;
  if (w.yank > 0) w.yank = Math.max(0, w.yank - dt * 2);
  if (w.shake > 0) w.shake = Math.max(0, w.shake - dt);
  if (w.chipBump > 0) w.chipBump = Math.max(0, w.chipBump - dt * 3);
  if (w.petT > 0) { w.petT -= dt; w.petHit = { point: dogHead(w, V()), region: 'head' }; w.expr = 'blissful'; w.wag = 1; }
  if (w.ownerWaveT > 0) { w.ownerWaveT -= dt; if (w.ownerWaveT <= 0) w.owner.wave = 0; }
  // where your finger is leading (re-read every frame: holding still keeps walking as the camera follows)
  if (w.fingerLead && w.finger) { const g = w.groundAt(w.finger); if (g) w.leadTo = w.world.clampWalk(g); }

  // ---- moments ----
  if (!w.active && !w.ending && !w.flop) {
    if (!maybeFork(w)) {
      const e = w.events[w.evI];
      if (e && w.prog >= e.s - (EV[e.type].pre || 0)) {
        w.evI++;
        if (w.prog > e.s + 18 && !e.spotId && !e.fixed && e.type !== 'poop') { e.done = true; e.skipped = true; }
        else { w.active = e; e.t = 0; e.started = true; if (!e.prepped) prep(w, e); EV[e.type].start && EV[e.type].start(w, e); }
      }
    }
  }
  for (const e of w.events) if (!e.prepped && !e.done && e.s - w.prog < 45 && e.s - w.prog > -5) prep(w, e);
  const e = w.active;
  if (e) {
    e.t += dt;
    const done = e.finish || EV[e.type].update(w, e, dt);
    if (done) endEvent(w, e);
  }
  for (const ev of w.events) if (ev.done && !ev.cleared && w.prog - ev.s > 35) { ev.cleared = true; for (const k of ['m', 'spot', 'prop', 'stink', 'c', 'sign']) if (ev[k] && ev[k].isObject3D) w.props.remove(ev[k]); }
  // ---- home! ----
  if (!w.ending && !w.active && w.prog >= w.total - 5) { w.ending = 0.001; audio.play('success'); hearts(w, 4); w.prompt = null; }
  if (w.ending) {
    w.ending += dt; holdOwner(w);
    const door = w.world.places.home.door; w.ownerGoto = door.clone().lerp(w.opos, 0.5); w.dogPin = door.clone(); w.dogPinSpeed = w.pace.walk * 1.3;
    if (flat(w.dpos, door) < 0.5) { w.dogPin = null; setAct(w, 'sit'); w.expr = 'blissful'; w.wag = 1; w.look = w.owner.head(_v); }
    if (w.ending > 3.2) { w.hooks.finish(false); return; }
  }
  bodyUpdate(w, dt);
  moveOwner(w, dt);
  moveDog(w, dt);
  syncBodies(w, dt);
  // ---- progress along the loop, distance costs ----
  const pr = w.path.project(w.dpos.x, w.dpos.z, w.prog - 10, w.prog + 22);
  w.offRoute = pr.d > 11 ? (w.offRoute || 0) + dt : 0; w.prD = pr.d;
  if (pr.d < 9) w.prog = Math.max(w.prog, Math.min(w.total, pr.s));
  const dm = Math.max(0, w.prog - w.lastProg) * DISP; w.lastProg = w.prog;
  const over = w.prog * DISP > w.P.range ? 2 : 1;
  w.res.energy -= w.P.cost * over * (w.hurry > 0 ? 1.5 : 1) * dm / 100; w.res.thirst -= 1.25 * dm / 100; w.res.fun += 1.4 * dm / 100;
  for (const l of w.street.landmarks) if (l.place !== 'home' && !w.visited.has(l.name) && w.prog >= l.x * PXM - 9) { w.visited.add(l.name); w.res.places.push(l.name); w.banner = { text: l.name, t: 0 }; audio.play('sparkle'); }
  if (w.banner) { w.banner.t += dt; if (w.banner.t > 3) w.banner = null; }
  // ---- things in the world ----
  updateItems(w, dt);
  for (const n of w.npcs) n.update(dt);
  for (const n of w.npcs) if (!n.dead && (n.leaving || n.done) && flat(n.pos, w.dpos) > 24) n.dispose();
  w.npcs = w.npcs.filter(n => !n.dead);
  passersBy(w, dt);
  // ---- camera ----
  camera(w, dt);
  w.world.update(dt, w.dpos, w.rig.camera);
  if (Math.floor(w.t / 20) !== Math.floor((w.t - dt) / 20)) { const tod = timeOfDay(game.now()); if (tod !== w.world.tod && !w.todLock) w.world.setTod(tod); }
  w.props.fx.update(dt);
  trailUpdate(w);
  if (w.ring) { w.ring.t += dt; w.ringM.visible = w.ring.t < 0.6; w.ringM.position.copy(w.ring.at).setY(w.ring.at.y + 0.06); w.ringM.scale.setScalar(1 + w.ring.t * 2); w.ringM.material.opacity = 1 - w.ring.t / 0.6; }
  // 2D bits
  for (const p of w.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.grav) p.vy += 500 * dt; }
  w.parts = w.parts.filter(p => p.life > 0);
  for (const f of w.floats) { if (f.delay > 0) { f.delay -= dt; continue; } f.life -= dt; }
  w.floats = w.floats.filter(f => f.life > 0);
  for (const tr of w.trophies) { tr.t += dt; if (tr.t >= 1.45 && !tr.hit) { tr.hit = true; w.chipBump = 1; audio.play('coin'); } }
  w.trophies = w.trophies.filter(tr => tr.t < 1.5);
}
function prep(w, e) { e.prepped = true; const d = EV[e.type]; if (d.prep) d.prep(w, e); }
function endEvent(w, e) {
  e.done = true; w.active = null; w.prompt = null;
  if (EV[e.type].cleanup) EV[e.type].cleanup(w, e);
  if (e.spotId && e.type !== 'friend' && e.type !== 'find') markSpot(e.spotId);
  if (e.k) e.k.leaving = true; if (e.npc && e.npc.goto) e.npc.done = true; if (e.who && e.who.goto) e.who.done = true;
  w.dogPin = null; w.dogPinSpeed = 0; w.ownerSit = null; w.dogFace = null; w.leashSlack = 0; w.squat = 0; w.spin = 0; w.offLeash = false;
}

// Thirst, tiredness and the nose: how the dog's body shapes the walk.
function bodyUpdate(w, dt) {
  const nd = curNeeds(w), name = nameOf(w), ae = w.active;
  w.thirsty = nd.thirst < 30 && !w.offLeash; w.tired = nd.energy < 18 && !w.offLeash;
  if (w.thirsty && !w.thirstSaid && !w.ending) { w.thirstSaid = true; const bowl = w.events.some(v => v.type === 'water' && !v.started); floater(w, bowl ? `${name} is panting... water at the café!` : `${name} is panting... so thirsty!`, null, '#3d7fae'); audio.play('pant'); }
  if (w.thirsty) { w.pantT += dt; if (w.pantT > 4.5) { w.pantT = 0; audio.play('pant'); } }
  if (w.tired && !w.tiredSaid && !w.ending) { w.tiredSaid = true; floater(w, `${name}'s paws are getting tired...`, null, '#7a62a8'); }
  if (w.flop) {
    w.flop.t += dt; holdOwner(w); setAct(w, 'lie'); w.expr = 'sleepy'; w.wag = 0.15; w.look = w.owner.head(_v);
    if (w.flop.t > w.flop.dur) { w.flop = null; w.prompt = null; floater(w, 'Up we get!', null, '#3c7a46'); oneShot(w, 'shakeoff'); }
    return;
  } else if (nd.energy < 15 && !ae && !w.ending && !w.offLeash) {
    w.flopCD -= dt;
    if (w.flopCD <= 0) { w.flop = { t: 0, dur: 5, pep: 0 }; w.flopCD = 15 + Math.random() * 6; w.prompt = `${name} flopped down, worn out. Tap them for a pep talk!`; audio.play('whine'); floater(w, 'Paws need a rest...', null, '#7a62a8'); }
  }
  // the nose: every so often a whiff on the verge ahead tugs the dog sideways; stop, and it gets a proper sniff
  if (!ae && !w.ending && w.t > 5) {
    if (!w.whiff) { w.whiffT -= dt; if (w.whiffT <= 0) { w.whiff = { p: wp(w, w.prog + 3.5, 5.0), t: 0, sniffed: 0 }; w.whiffT = 10 + Math.random() * 8; } }
  }
  if (w.whiff) {
    const wf = w.whiff; wf.t += dt;
    if (ae || wf.t > 7 || flat(w.dpos, wf.p) > 6) w.whiff = null;
    else {
      attract(w, wf.p, w.tired ? 0.3 : 0.5, 0.15); w.expr = 'curious'; w.look = wf.p;
      if (flat(w.d3.anchor('nose', _v), wf.p) < 0.4) {
        setAct(w, 'sniff');
        if (!(w.fingerLead && w.tens > 0.35)) { wf.sniffed += dt; w.wag = 1; if (Math.floor(wf.sniffed * 1.2) !== Math.floor((wf.sniffed - dt) * 1.2)) floater(w, 'sniff sniff', wf.p, PAL.cocoa); }
        if (wf.sniffed > 1.6) { if ((w.res.noseFun || 0) < 6) { w.res.noseFun = (w.res.noseFun || 0) + 1; w.res.fun += 1; } w.whiff = null; }
      }
    }
  }
  // standing still together: a nose around the nearby ground
  const still = !w.leadTo && w.ovel.length() < 0.1 && !ae && !w.ending && !w.whiff;
  w.idleT = still ? w.idleT + dt : 0;
  if (still && w.idleT > 1.8) {
    if (!w.idleSpot || w.idleT > w.idleSpot.until) { const a = w.oyaw + (Math.random() - 0.5) * 2.2, r = 0.8 + Math.random() * 0.6; w.idleSpot = { p: w.world.clampWalk(V(w.opos.x + Math.sin(a) * r, 0, w.opos.z + Math.cos(a) * r)), until: w.idleT + 3.5 + Math.random() * 2 }; }
    attract(w, w.idleSpot.p, 0.15, 0.1);
    if (flat(w.d3.anchor('nose', _v), w.idleSpot.p) < 0.35) { setAct(w, 'sniff'); w.expr = 'curious'; if ((w.res.noseFun || 0) < 5) { w.res.noseFun = (w.res.noseFun || 0) + dt * 0.4; w.res.fun += dt * 0.4; } }
  } else if (!still) w.idleSpot = null;
}

// ===================================================================== movement
function moveOwner(w, dt) {
  const nd = curNeeds(w), slow = (nd.energy < 12 ? 0.65 : w.tired ? 0.8 : 1) * (w.thirsty ? 0.9 : 1);
  let vx = 0, vz = 0;
  const goal = w.ownerGoto || (!w.ownerHold ? w.leadTo : null);
  if (goal && !w.ownerSit) {
    const dx = goal.x - w.opos.x, dz = goal.z - w.opos.z, d = Math.hypot(dx, dz);
    const sp = (w.hurry > 0 ? w.pace.walk * 1.7 : w.pace.walk) * slow * (w.ownerGoto ? 0.8 : 1);
    if (d > 0.3) { const s = Math.min(sp, d * 1.6); vx = dx / d * s; vz = dz / d * s; }
    else if (!w.fingerLead && !w.ownerGoto) w.leadTo = null;
    // a dog sitting tight behind you slows you down
    if (w.tens > 0.6 && !w.ownerGoto) { const bx = w.dpos.x - w.opos.x, bz = w.dpos.z - w.opos.z; if (bx * vx + bz * vz < 0) { vx *= 0.55; vz *= 0.55; } }
  }
  // brace: you're holding the leash and not leading toward the dog
  const lt = w.leadTo;
  w.brace = w.fingerLead && !w.offLeash && (!lt || flat(lt, w.opos) < 0.9 || ((lt.x - w.opos.x) * (w.dpos.x - w.opos.x) + (lt.z - w.opos.z) * (w.dpos.z - w.opos.z)) / (flat(lt, w.opos) * flat(w.dpos, w.opos) + 1e-6) < 0.25);
  // a pulling dog tows you along unless you brace
  if (w.strain > 0.2 && !w.brace && !w.ownerSit && !w.offLeash) { const dx = w.dpos.x - w.opos.x, dz = w.dpos.z - w.opos.z, d = Math.hypot(dx, dz) || 1, s = w.strain * (w.pullBoost ? 1.7 : 1.3) + w.yank * 1.5; vx += dx / d * s; vz += dz / d * s; }
  const k = Math.min(1, dt * 5);
  w.ovel.x += (vx - w.ovel.x) * k; w.ovel.z += (vz - w.ovel.z) * k;
  if (w.ownerSit) { w.opos.lerp(w.ownerSit.at, Math.min(1, dt * 4)); w.oyaw += angTo(w.oyaw, w.ownerSit.yaw) * Math.min(1, dt * 5); w.ovel.set(0, 0, 0); }
  else { w.opos.x += w.ovel.x * dt; w.opos.z += w.ovel.z * dt; w.world.clampWalk(w.opos); }
  const sp = Math.hypot(w.ovel.x, w.ovel.z);
  if (sp > 0.25 && !w.ownerSit) w.oyaw += angTo(w.oyaw, Math.atan2(w.ovel.x, w.ovel.z)) * Math.min(1, dt * 7);
  else if (!w.ownerSit) w.oyaw += angTo(w.oyaw, Math.atan2(w.dpos.x - w.opos.x, w.dpos.z - w.opos.z)) * Math.min(1, dt * 2.5);
  if (sp > 0.3) { w.moved += sp * dt; }
}
function moveDog(w, dt) {
  const d3 = w.d3, pace = w.pace;
  let goal = null, sp = 0, stopR = 0.06;
  const noseOff = Math.max(0.12, flat(d3.anchor('nose', _v), w.dpos));
  const oMoving = Math.hypot(w.ovel.x, w.ovel.z) > 0.25;
  if (w.dogPin) { goal = w.dogPin; sp = w.dogPinSpeed || pace.trot; stopR = 0.05; }
  else if (w.flop || w.ending > 0 && !w.dogPin) { goal = null; }
  else if (w.attr && w.attr.k > 0.05) {
    const a = w.attr.p, dx = a.x - w.dpos.x, dz = a.z - w.dpos.z, d = Math.hypot(dx, dz) || 1, back = noseOff + w.attr.stop;
    goal = _u.set(a.x - dx / d * back, 0, a.z - dz / d * back);
    sp = pace.walk * 1.2 + (pace.trot - pace.walk * 1.2) * w.attr.k;
    if (flat(goal, w.dpos) < 0.06) goal = null;
  } else if (oMoving) {
    const fx = Math.sin(w.oyaw), fz = Math.cos(w.oyaw), side = -0.5; // the dog trots on the road side of you
    goal = _u.set(w.opos.x + fx * (0.75 + (d3.length || 0.5) * 0.7) - fz * side, 0, w.opos.z + fz * (0.75 + (d3.length || 0.5) * 0.7) + fx * side);
    const os = Math.hypot(w.ovel.x, w.ovel.z); sp = Math.min(pace.trot, os * 1.25 + flat(goal, w.dpos) * 1.2);
  }
  let vx = 0, vz = 0;
  if (goal) {
    const dx = goal.x - w.dpos.x, dz = goal.z - w.dpos.z, d = Math.hypot(dx, dz);
    if (d > stopR) { const s = Math.min(sp, d * 2.6); vx = dx / d * s; vz = dz / d * s; }
  }
  const k = Math.min(1, dt * (Math.hypot(vx, vz) > Math.hypot(w.dvel.x, w.dvel.z) ? 6 : 9));
  w.dvel.x += (vx - w.dvel.x) * k; w.dvel.z += (vz - w.dvel.z) * k;
  const px = w.dpos.x, pz = w.dpos.z;
  w.dpos.x += w.dvel.x * dt; w.dpos.z += w.dvel.z * dt;
  if (!w.offLeash) w.world.clampWalk(w.dpos);
  // the leash: the collar can't get further from your hand than the leash allows
  w.strain = 0;
  if (!w.offLeash) {
    w.owner.hand(_h); d3.anchor('collar', _c);
    const L = w.leash.length * 0.97 + (w.leashSlack || 0), dy = _h.y - _c.y, R = Math.sqrt(Math.max(0.04, L * L - dy * dy));
    const cx = _c.x - _h.x, cz = _c.z - _h.z, cd = Math.hypot(cx, cz);
    if (cd > R) {
      const ex = cx / cd * (cd - R), ez = cz / cd * (cd - R);
      w.dpos.x -= ex; w.dpos.z -= ez;
      const vr = (w.dvel.x * cx + w.dvel.z * cz) / cd; if (vr > 0) { w.dvel.x -= cx / cd * vr; w.dvel.z -= cz / cd * vr; }
      const want = w.attr ? w.attr.k : w.hurry > 0 ? 0.4 : 0;
      w.strain = clamp(want * (0.5 + Math.min(1, (cd - R) * 6)), 0, 1);
    }
  }
  // the real ground speed goes to the dog's gait so its feet never skate
  const real = Math.hypot(w.dpos.x - px, w.dpos.z - pz) / Math.max(dt, 1e-4);
  w.dspeed += (real - w.dspeed) * Math.min(1, dt * 10);
  // facing
  let ty = null;
  if (w.spin) ty = w.dyaw + w.spin * dt * 3;
  else if (w.dspeed > 0.15) ty = Math.atan2(w.dvel.x, w.dvel.z);
  else if (w.dogFace) ty = Math.atan2(w.dogFace.x - w.dpos.x, w.dogFace.z - w.dpos.z);
  else if (w.attr) ty = Math.atan2(w.attr.p.x - w.dpos.x, w.attr.p.z - w.dpos.z);
  let turn = 0;
  if (ty != null) { const da = angTo(w.dyaw, ty), mx = (w.spin ? 4 : 7) * dt; turn = clamp(da, -mx, mx); w.dyaw += turn; }
  d3.setTurn(turn / Math.max(dt, 1e-4));
}
function syncBodies(w, dt) {
  const gy = w.world.groundY, d3 = w.d3;
  w.dpos.y = gy(w.dpos.x, w.dpos.z); w.opos.y = gy(w.opos.x, w.opos.z);
  d3.root.position.copy(w.dpos); d3.root.rotation.y = w.dyaw;
  if (w.squat) d3.root.position.y += Math.sin(w.t * 40) * 0.004;
  // actions / face / tail
  const busy = w.oneShot && w.oneShotT < 1.6;
  if (w.oneShot) { w.oneShotT += dt; if (d3.actionDone || w.oneShotT > 1.6) { w.oneShot = null; w.curAct = ''; } }
  if (!busy && w.act !== w.curAct) { d3.setAction(w.act, { loop: true }); w.curAct = w.act; }
  d3.setSpeed(w.act === 'stand' && !busy ? w.dspeed : 0);
  if (w.expr !== w.curExpr) { d3.setExpression(w.expr); w.curExpr = w.expr; }
  d3.setWag(w.wag); d3.setPanting && d3.setPanting(w.thirsty ? 1 : w.dspeed > 2 ? 0.6 : 0); d3.setDirty && d3.setDirty(w.dirt);
  d3.lookAt(w.look || null);
  d3.pet(w.petHit || null);
  d3.update(dt, game.now());
  // you
  const o = w.owner;
  o.root.position.copy(w.opos); o.root.rotation.y = w.oyaw;
  o.pose = w.ownerSit ? 'sit' : w.brace && w.tens > 0.3 ? 'brace' : 'stand';
  o.lean = w.ownerSit ? 0 : w.strain > 0.3 && !w.brace ? 0.18 * w.strain : 0;
  o.leashArm = w.offLeash ? 0 : 1; o.leashTarget = d3.anchor('collar', _c).clone();
  if (o.pet > 0 && w.active && w.active.type === 'bench') { o.pet = Math.max(0, o.pet - dt * 0.8); o.petTarget = dogHead(w, V()); } else if (!(w.active && w.active.type === 'bench')) o.pet = 0;
  o.update(dt, w.ownerSit ? 0 : Math.hypot(w.ovel.x, w.ovel.z));
  // the leash
  o.hand(w.hand);
  w.leash.mesh.visible = !w.offLeash;
  if (!w.offLeash) w.tens = w.leash.update(dt, w.hand, d3.anchor('collar', _c), gy); else w.tens = 0;
}

// ===================================================================== camera
function camera(w, dt) {
  const rig = w.rig, mode = CAMS[w.camMode], e = w.active;
  // look along the loop; only a deliberate lead somewhere else (or wandering off the loop) turns the view
  const mv = Math.hypot(w.ovel.x, w.ovel.z) > 0.3;
  let head = null;
  if (w.prD < 9) { const f = frameAt(w, w.prog + 2); head = Math.atan2(f.tx, f.tz); }
  if (w.leadTo && (w.fingerLead || mv)) { const ly = Math.atan2(w.leadTo.x - w.opos.x, w.leadTo.z - w.opos.z); if (head == null || Math.abs(angTo(head, ly)) > 1.1) head = ly; }
  if (head == null && mv) head = Math.atan2(w.ovel.x, w.ovel.z);
  if (head != null && !w.offLeash) w.camHead += angTo(w.camHead, head) * Math.min(1, dt * 1.1);
  let yaw = w.camHead + Math.PI + w.yawOff, pitch = w.pitch, dist = w.camBase * w.distK * mode.k;
  // events frame themselves
  if (e && e.type === 'park' && e.phase !== 'ask') { pitch = Math.max(pitch, 0.55); dist *= 1.6; if (e.field) yaw = Math.atan2(w.opos.x - e.field.x, w.opos.z - e.field.z); }
  else if (e && e.type === 'friend' && e.phase !== 'approach') { yaw = Math.atan2(e.k.dpos.x - w.dpos.x, e.k.dpos.z - w.dpos.z) + Math.PI / 2 + (w.yawOff - CAMS[0].yaw) * 0.5; dist *= 1.15; }
  else if (e && e.type === 'bench' && e.seated) { yaw = e.m.rotation.y + 0.5; pitch = 0.3; dist *= 1.2; }
  else if (e && (e.type === 'gift' && e.npc)) {
    // over the dog's shoulder toward the giver, from whichever side keeps you (the owner) out of the lens
    const base = Math.atan2(e.npc.pos.x - w.dpos.x, e.npc.pos.z - w.dpos.z) + Math.PI, oy = Math.atan2(w.opos.x - w.dpos.x, w.opos.z - w.dpos.z);
    if (e.camSide == null) e.camSide = Math.abs(angTo(base + 0.9, oy)) > Math.abs(angTo(base - 0.9, oy)) ? 1 : -1;
    yaw = base + 0.9 * e.camSide; dist *= 1.35;
  }
  else if (e && e.type === 'find' && e.phase) { dist *= 0.8; pitch = Math.max(pitch, 0.5); }
  else if (w.ending) { dist *= 1.3; }
  // never film from inside a garden: off the street, lift the camera over the hedges
  const cp = rig.camera.position, ns = w.world.nearestStreet(cp.x, cp.z), inside = ns.d > 6.2 && !w.world.walkable(cp.x, cp.z);
  w.camBlock = clamp((w.camBlock || 0) + (inside ? dt * 1.5 : -dt * 0.8), 0, 1);
  pitch += 0.5 * w.camBlock; dist *= 1 - 0.25 * w.camBlock;
  // if you stand between lens and pup for a while, swing round a little (fading alone looks odd up close)
  yaw += w.dodge || 0;
  rig.goal.yaw += angTo(rig.goal.yaw, yaw) * Math.min(1, dt * 3);
  rig.goal.pitch += (clamp(pitch, 0.08, 1.3) - rig.goal.pitch) * Math.min(1, dt * 3);
  rig.goal.dist += (clamp(dist, 1.2, 22) - rig.goal.dist) * Math.min(1, dt * 3);
  // look a little ahead of the dog, at chest height (between you two while you're close)
  const free = w.offLeash, ahead = free ? 0 : (mode.ahead ?? 1.6), toOwn = free ? 0 : 0.25;
  const tx = w.dpos.x + (w.opos.x - w.dpos.x) * toOwn + Math.sin(w.camHead) * ahead, tz = w.dpos.z + (w.opos.z - w.dpos.z) * toOwn + Math.cos(w.camHead) * ahead;
  const g = rig.goal.target, kk = Math.min(1, dt * 6);
  g.x += (tx - g.x) * kk; g.z += (tz - g.z) * kk; g.y += (w.dpos.y + (w.d3.height || 0.4) * 1.1 + 0.15 - g.y) * kk;
  if (w.shake > 0) { g.x += (Math.random() - 0.5) * w.shake * 0.08; g.z += (Math.random() - 0.5) * w.shake * 0.08; }
  // you're never allowed to hide the dog: fade the owner when they stand between the lens and the pup
  const ax = w.dpos.x - cp.x, az = w.dpos.z - cp.z, bx = w.opos.x - cp.x, bz = w.opos.z - cp.z, L2 = ax * ax + az * az || 1;
  const k = (bx * ax + bz * az) / L2, off = Math.abs(bx * az - bz * ax) / Math.sqrt(L2);
  const block = k > 0.05 && k < 1.05 && off < 0.75 && cp.y - w.opos.y < 2.6;
  const cross = bx * az - bz * ax, recent = w.camUser != null && w.t - w.camUser < 4;
  w.blockT = block ? (w.blockT || 0) + dt : 0;
  const want = w.blockT > 0.4 && !recent ? clamp((w.dodge || 0) + (cross > 0 ? 1 : -1) * 0.9 * dt, -0.55, 0.55) : (w.dodge || 0) * (1 - Math.min(1, dt * 0.3));
  w.dodge = want;
  const near = Math.hypot(bx, bz) < 1.1 && block; // right against the lens: fade out completely
  w.ownerFade = clamp((w.ownerFade == null ? 1 : w.ownerFade) + (block ? -dt * 4 : dt * 3), near ? 0 : 0.28, 1);
  w.owner.fade(w.ownerFade); w.owner.root.visible = w.ownerFade > 0.02;
}
export function camOrbit(w, dx, dy) { w.yawOff -= dx * 0.008; w.pitch = clamp(w.pitch + dy * 0.005, 0.08, 1.25); w.camUser = w.t; }
export function camZoom(w, f) { w.distK = clamp(w.distK / f, 0.4, 3); w.camUser = w.t; }
export function camCycle(w) { w.camMode = (w.camMode + 1) % CAMS.length; const m = CAMS[w.camMode]; w.yawOff = m.yaw; w.pitch = m.pitch; w.distK = 1; audio.play('tap'); }

// ===================================================================== items, passers-by, trail
function updateItems(w, dt) {
  for (const o of w.items) {
    if (o.got) continue;
    if (o.lost) { o.lostT += dt; o.m.position.x += dt * 1.2; o.m.scale.setScalar(Math.max(0.01, 1 - o.lostT / 1.2)); if (o.lostT > 1.2) { w.props.remove(o.m); o.got = true; } continue; }
    if (!o.landed) {
      o.k = Math.min(1, o.k + dt / 0.65);
      o.m.position.lerpVectors(o.from, o.to, o.k); o.m.position.y += Math.sin(o.k * Math.PI) * o.arc;
      if (o.k >= 1) { o.landed = true; o.landAt = w.t; o.m.position.y = w.world.groundY(o.to.x, o.to.z) + 0.02; audio.play('tap'); }
    } else {
      const s = 1 + Math.sin(w.t * 6) * 0.08; o.m.userData.spr.scale.set(0.38 * s, 0.38 * s, 1);
      o.m.userData.glow.material.opacity = 0.6 + Math.sin(w.t * 5) * 0.3;
    }
  }
  w.items = w.items.filter(o => !o.got);
}
function passersBy(w, dt) {
  w.passT = (w.passT ?? 6) - dt;
  if (w.passT <= 0 && w.passers.length < 2 && !w.active && w.prog + 35 < w.total) {
    w.passT = 14 + Math.random() * 10;
    const s = w.prog + 30 + Math.random() * 8, f = frameAt(w, s), withDog = Math.random() < 0.5;
    const spec = withDog ? NEIGHBOURS[Math.floor(Math.random() * NEIGHBOURS.length)] : PASSERS[Math.floor(Math.random() * PASSERS.length)];
    if (!w.npcs.some(n => n.spec === spec)) {
      const at = wp(w, s, -3.9), n = new Npc(w, spec, { at, yaw: Math.atan2(-f.tx, -f.tz), dog: withDog ? neighbourDog(spec, game.now()) : null });
      n.s = s; n.goto(wp(w, Math.max(0, s - 60), -3.9), 1.05); w.passers.push(n);
    }
  }
  for (const n of w.passers) {
    if (n.target && flat(n.pos, n.target) < 1) n.goto(null);
    n.update(dt);
    if (flat(n.pos, w.dpos) < 6 && !n.waved) { n.waved = true; n.p.wave = 1; setTimeout(() => { if (n.p) n.p.wave = 0; }, 1600); if (n.d3) { w.look = n.dpos; } }
    if (flat(n.pos, w.dpos) > 50 || (!n.target && flat(n.pos, w.dpos) > 20)) n.dispose();
  }
  w.passers = w.passers.filter(n => !n.dead);
}
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _sc = new THREE.Vector3(), _e = new THREE.Euler();
function trailUpdate(w) {
  const tr = w.trail; let k = 0;
  const fork = w.active && w.active.type === 'fork' ? w.active : null;
  const startS = Math.max(w.prog, w.path.project(w.dpos.x, w.dpos.z, w.prog - 5, w.prog + 15).s) + 1.6;
  for (let i = 0; i < tr.count; i++) {
    const s = startS + i * 1.15 - ((w.t * 0.6) % 1.15);
    if (s > w.total - 1 || (fork && s > fork.s + 1)) break;
    const f = frameAt(w, s), u = WALK_U - 0.4 + (i % 2 ? 0.16 : -0.16);
    _v.set(f.x + f.nx * u, 0, f.z + f.nz * u); _v.y = w.world.groundY(_v.x, _v.z) + 0.055;
    const fade = Math.min(1, (i + 1) / 3) * Math.min(1, (tr.count - i) / 4);
    _q.setFromEuler(_e.set(0, Math.atan2(f.tx, f.tz) + Math.PI, 0)); _sc.setScalar(0.6 + 0.4 * fade);
    _m4.compose(_v, _q, _sc); tr.setMatrixAt(k++, _m4);
  }
  tr.count = k; tr.instanceMatrix.needsUpdate = true; tr.count = Math.max(0, k);
  tr.material.opacity = w.fingerLead ? 0.45 : 0.8;
  tr.userData.k = k;
}

// ===================================================================== forks
function firstPlace(path) { for (const n of path) { const p = town.placeAt[n]; if (p && p.id !== 'home') return p; } return null; }
function branchLabel(path) { const p = firstPlace(path.slice(1)); return p ? (SHORT[p.id] || p.name) : 'Home'; }
function forkAt(w, i) {
  const route = w.route, node = route[i], prev = route[i - 1], next = route[i + 1];
  if (!next || town.ADJ[node].length < 3) return null;
  const planned = route.slice(i), plannedU = town.routeUnits(planned), doneU = town.routeUnits(route.slice(0, i + 1));
  const alts = [];
  const tryPath = (path) => {
    if (new Set(path).size !== path.length && path[path.length - 1] !== path[0]) return;
    if (path.slice(1).includes(node)) return;
    const u = town.routeUnits(path);
    if (u > plannedU * 1.8 + 120 || (doneU + u) * town.M_PER_UNIT > w.P.range * 1.8) return;
    const pl = firstPlace(path.slice(1)), seen = pl && route.slice(0, i).some(r => town.placeAt[r] && town.placeAt[r].id === pl.id);
    alts.push({ path, score: (pl && !seen ? 3 : 0) - Math.abs(u - plannedU) / Math.max(60, plannedU) + Math.random() });
  };
  for (const n of town.ADJ[node]) {
    if (n === prev || n === next) continue;
    const back = town.shortestPath(n, town.HOME); if (back) tryPath([node].concat(back));
    for (const m of town.ADJ[n]) { if (m === node) continue; const b2 = town.shortestPath(m, town.HOME); if (b2) tryPath([node, n].concat(b2)); }
  }
  if (!alts.length) return null;
  alts.sort((a, b) => b.score - a.score);
  const A = { path: planned, label: branchLabel(planned) }, B = { path: alts[0].path, label: branchLabel(alts[0].path) };
  if (A.label === B.label) { A.label = town.streetName(planned[0], planned[1]); B.label = town.streetName(B.path[0], B.path[1]); if (A.label === B.label) return null; }
  for (const o of A.label === 'Home' || B.label === 'Home' ? [A, B] : []) if (o.label === 'Home') o.label = 'Short way home';
  return { opts: [A, B], planned: 0, nose: Math.random() < 0.5 ? 0 : 1, idx: i };
}
function maybeFork(w, force = false) {
  if (!force && (w.forks >= MAX_FORKS || w.t < FORK_MIN_T)) return false;
  const nx = w.track.nodeX, nextE = w.events[w.evI];
  for (let i = 1; i < w.route.length - 1; i++) {
    const s = nx[i] * PXM;
    if (s <= w.forkS) continue;
    if (s - w.prog > 8) return false;
    if (!force && nextE && nextE.s - (EV[nextE.type].pre || 0) < s + 8) return false;
    w.forkS = s;
    if (s - w.prog < 1 || s > w.total - 50) continue;
    const f = forkAt(w, i); if (!f) continue;
    const n = town.NODES[w.route[i]], c = toWorld(n.x, n.y);
    f.node = V(c.x, w.world.groundY(c.x, c.z), c.z); f.s = s;
    f.dirs = f.opts.map(o => { const q = town.edgePoint(o.path[0], o.path[1], 0.2), p = toWorld(q.x, q.y), dx = p.x - c.x, dz = p.z - c.z, l = Math.hypot(dx, dz) || 1; return { x: dx / l, z: dz / l }; });
    const fr = frameAt(w, s - 3), sp = V(c.x + fr.nx * 4.7, 0, c.z + fr.nz * 4.7); sp.y = w.world.groundY(sp.x, sp.z);
    f.sign = w.props.signpost(f.opts.map(o => o.label), f.dirs.map(d => Math.atan2(d.x, d.z))); f.sign.position.copy(sp);
    Object.assign(f, { type: 'fork', t: 0, started: true });
    w.active = f; w.forks++; audio.play('whistle');
    return true;
  }
  return false;
}
function takeFork(w, e, k, walked) {
  if (e.finish) return true;
  e.finish = true; e.choice = k;
  const opt = e.opts[k];
  if (k === e.nose) { w.res.fun += 3; w.res.bond += 0.5; w.res.nose++; hearts(w, 2); floater(w, `Following ${nameOf(w)}'s nose!`, null, '#3c7a46'); audio.play('success'); }
  else { floater(w, `This way: ${opt.label}!`, null, PAL.cocoa); audio.play('tap'); }
  if (k !== e.planned) reroute(w, e.idx, opt.path);
  return true;
}
function reroute(w, i, path) {
  const route = w.route.slice(0, i + 1).concat(path.slice(1));
  const nodeXi = w.track.nodeX[i], cut = nodeXi + 230;
  const keep = w.events.filter(ev => ev.started || (ev.x <= cut && !(ev.spotId && ev.x > nodeXi)));
  for (const ev of w.events) if (!keep.includes(ev)) { for (const kk of ['m', 'spot', 'prop', 'stink', 'c']) if (ev[kk] && ev[kk].isObject3D) w.props.remove(ev[kk]); if (ev.k) ev.k.dispose(); if (ev.who && ev.who.dispose) ev.who.dispose(); if (ev.npc && ev.npc.dispose) ev.npc.dispose(); }
  const used = new Set(game.state.walk.used.concat(keep.filter(ev => ev.spotId).map(ev => ev.spotId)));
  const tr = buildTrack(route, town.dailySpots(town.dayKey(game.now())), used, w.stage, w.seed + ':fork' + w.forks, { from: cut + 60, prior: keep });
  w.track = tr; w.street = tr.street; w.route = route; w.routeM = town.routeMetres(route);
  w.path = routePath(route, tr.nodeX); w.total = w.path.total;
  w.events = keep.concat(tr.events.filter(ev => ev.x > cut + 60).map(ev => conv(w, ev))).sort((a, b) => a.s - b.s);
  w.evI = w.events.findIndex(ev => !ev.started); if (w.evI < 0) w.evI = w.events.length;
  w.mm = null; w.mmBox = null;
}

// ===================================================================== input
// Pointer: 1 finger on the ground = lead the way (tap = walk there); quick flick back = tug ("Leave it!"),
// flick ahead = hurry; 1 finger on the sky or 2 fingers = orbit + pinch the camera. Taps on things first.
export function walkDown(w, p) {
  const id = p.id ?? 1;
  w.ptrs.set(id, { x: p.x, y: p.y, x0: p.x, y0: p.y, t0: w.t, hist: [{ x: p.x, y: p.y, t: performance.now() }] });
  if (w.ptrs.size >= 2) { w.fingerLead = false; w.finger = null; w.camGesture = snap(w); return; }
  w.interacted = true;
  if (tapThings(w, p)) { w.ptrs.get(id).used = true; return; }
  const g = w.groundAt(p);
  if (!g) { w.ptrs.get(id).cam = true; w.camGesture = snap(w); return; }
  if (w.ownerSit || w.offLeash || w.ending) { w.ptrs.get(id).used = true; return; }
  w.fingerLead = true; w.finger = { x: p.x, y: p.y }; w.leadTo = w.world.clampWalk(g);
}
export function walkMove(w, p) {
  const id = p.id ?? 1, ptr = w.ptrs.get(id); if (!ptr) return;
  ptr.x = p.x; ptr.y = p.y; ptr.hist.push({ x: p.x, y: p.y, t: performance.now() }); if (ptr.hist.length > 12) ptr.hist.shift();
  if (w.ptrs.size >= 2 || ptr.cam) {
    const s = snap(w), l = w.camGesture;
    if (l && s.n === l.n) { if (s.n === 1) camOrbit(w, s.cx - l.cx, s.cy - l.cy); else { if (l.d > 0) camZoom(w, s.d / l.d); camOrbit(w, (s.cx - l.cx) * 0.6, (s.cy - l.cy) * 0.6); } }
    w.camGesture = s; return;
  }
  if (ptr.used) return;
  // flick detection (fast short swipe)
  const h = ptr.hist, a = h[0], b = h[h.length - 1], dtm = b.t - a.t, dx = b.x - ptr.x0, dy = b.y - ptr.y0;
  if (!ptr.flicked && w.t - ptr.t0 < 0.3 && Math.hypot(dx, dy) > 70 && dtm > 0) {
    ptr.flicked = true; ptr.used = true; w.fingerLead = false; w.finger = null; w.leadTo = null;
    const d = scr(w.dpos), o = scr(w.opos), bx = o.x - d.x, by = o.y - d.y, bl = Math.hypot(bx, by) || 1;
    const back = (dx * bx + dy * by) / (Math.hypot(dx, dy) * bl);
    if (back > 0.2 || dy > 40) tug(w); else hurry(w);
    return;
  }
  if (w.fingerLead) w.finger = { x: p.x, y: p.y };
}
export function walkUp(w, p) {
  const id = p.id ?? 1, ptr = w.ptrs.get(id); w.ptrs.delete(id);
  if (w.ptrs.size) { w.camGesture = snap(w); return; }
  w.camGesture = null;
  if (!ptr || ptr.used || ptr.cam) { w.fingerLead = false; w.finger = null; return; }
  const short = w.t - ptr.t0 < 0.3 && Math.hypot(p.x - ptr.x0, p.y - ptr.y0) < 18;
  w.fingerLead = false; w.finger = null;
  if (short) { const g = w.groundAt(p); if (g) { w.leadTo = w.world.clampWalk(g); w.ring = { at: w.leadTo.clone(), t: 0 }; } }
  else w.leadTo = null;
}
function snap(w) {
  const a = [...w.ptrs.values()], n = a.length; if (!n) return null;
  const cx = a.reduce((s, q) => s + q.x, 0) / n, cy = a.reduce((s, q) => s + q.y, 0) / n;
  return { n, cx, cy, d: n > 1 ? Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) : 0 };
}
function tapThings(w, p) {
  // items waiting on the ground or in flight
  for (const o of w.items) if (!o.got && !o.lost) { const s = scr(_v.copy(o.m.position).setY(o.m.position.y + 0.2)); if (Math.hypot(p.x - s.x, p.y - s.y) < 80) { collectItem(w, o); return true; } }
  const e = w.active;
  if (e && EV[e.type].onTap && EV[e.type].onTap(w, e, p)) return true;
  // the dog: pep talk when it flops, a pat otherwise
  const hd = scr(dogHead(w, _v)), bd = scr(_u.copy(w.dpos).setY(w.dpos.y + (w.d3.height || 0.4) * 0.6));
  const r = Math.max(55, Math.abs(bd.y - hd.y) * 1.4 + 30);
  if (Math.hypot(p.x - hd.x, p.y - hd.y) < r * 0.8 || Math.hypot(p.x - bd.x, p.y - bd.y) < r) {
    if (w.flop) {
      w.flop.pep++; hearts(w, 2); audio.play('heart'); w.wag = 1; if (w.flop.pep === 1) w.res.bond += 0.5;
      floater(w, ['You can do it!', 'Nearly home!', 'Good dog!'][Math.min(2, w.flop.pep - 1)], null, '#3c7a46'); w.flop.dur = Math.min(w.flop.dur, w.flop.t + 0.7); return true;
    }
    if (w.offLeash) return false;
    w.petT = 0.9; hearts(w, 2); audio.play('heart');
    if (w.res.petted < 4) { w.res.petted++; w.res.bond += 0.4; }
    if (Math.random() < 0.5) floater(w, ['Good dog!', 'Who\'s a good walker?', 'Love you!'][Math.floor(Math.random() * 3)], null, PAL.terracotta);
    return true;
  }
  return false;
}
function tug(w) {
  w.interacted = true; audio.play('pop'); w.tugAt = w.t;
  const e = w.active;
  if (e && EV[e.type].onTug && EV[e.type].onTug(w, e)) return;
  // nobody needed it: a gentle check toward you
  w.tugs = (w.tugs || []).filter(x => w.t - x < 5); w.tugs.push(w.t);
  w.dvel.x += (w.opos.x - w.dpos.x) * 1.2; w.dvel.z += (w.opos.z - w.dpos.z) * 1.2;
  if (w.tugs.length >= 5) { w.res.bond -= 1; floater(w, 'Gentle with the leash!', null, PAL.terracotta); w.tugs = []; }
}
function hurry(w) {
  if (w.offLeash || w.ending || w.ownerSit) return;
  w.hurry = HURRY_S; audio.play('whistle'); oneShot(w, 'jump');
  floater(w, 'Come on, quick!', null, PAL.terracotta);
  const f = frameAt(w, w.prog + 6); w.leadTo = w.world.clampWalk(V(f.x + f.nx * WALK_U, 0, f.z + f.nz * WALK_U));
}

// ===================================================================== debug: walk the route for N seconds (no rendering)
export function simulate(w, seconds, { lead = true, step = 1 / 30 } = {}) {
  for (let t = 0; t < seconds && !w.disposed && !w.done; t += step) {
    if (lead && (!w.active || !w.ownerHold) && !w.ending) { const f = frameAt(w, w.prog + 7); w.leadTo = w.world.clampWalk(V(f.x + f.nx * WALK_U, 0, f.z + f.nz * WALK_U)); }
    walkUpdate(w, step);
  }
}

// ===================================================================== drawing (2D on top of the 3D view)
export function walkDraw(ctx, w) {
  const e = w.active;
  // tap targets: soft rings + labels on the things that want a finger
  const targets = e && EV[e.type].tapTargets ? EV[e.type].tapTargets(w, e) : [];
  for (const tg of targets) {
    const s = scr(tg.v); if (s.behind) continue;
    const pr = (w.t * 1.3) % 1;
    ctx.save(); ctx.strokeStyle = `rgba(255,217,122,${0.9 * (1 - pr)})`; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(s.x, s.y, 26 + pr * 30, 0, 7); ctx.stroke(); ctx.restore();
    if (tg.label) label(ctx, tg.label, s.x, clamp(s.y - 62, 270, H - 240)); // keep clear of the HUD
  }
  // items: countdown ring
  for (const o of w.items) if (!o.got && !o.lost && o.landed) {
    const s = scr(_v.copy(o.m.position).setY(o.m.position.y + 0.2)), k = clamp(1 - (w.t - o.landAt) / o.life, 0, 1);
    ctx.save(); ctx.strokeStyle = k < 0.35 ? PAL.terracotta : '#fff'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(s.x, s.y, 46, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  // bubbles from the moment (neighbour lines, offers)
  const bub = e && EV[e.type].bubble ? EV[e.type].bubble(w, e) : null;
  if (bub) { const s = scr(bub.at); if (!s.behind) bubble(ctx, bub.msg, s.x, Math.max(bub.small ? 230 : 300, s.y - 40), bub.small ? 300 : 400, s.x); }
  if (e && e.type === 'gift' && e.phase === 'ask') { const s = scr(e.npc.p.head(_v)); bubble(ctx, `Pop into Market Lane after the walk? We've got treats, toys and comfy beds!`, W / 2, Math.max(300, s.y - 40), 420, s.x); }
  // 2D particles
  for (const p of w.parts) {
    const a = Math.max(0, Math.min(1, p.life / p.max * 1.6));
    ctx.save(); ctx.globalAlpha = a;
    if (p.kind === 'heart') icon(ctx, 'heart', p.x, p.y, 26); else icon(ctx, 'sparkle', p.x, p.y, 20, PAL.butter);
    ctx.restore();
  }
  drawFloaters(ctx, w);
  drawHints(ctx, w);
  drawHud(ctx, w);
  const choice = e && ((e.type === 'friend' && e.phase === 'chat') || (e.type === 'park' && e.phase === 'ask') || (e.type === 'bench' && e.phase === 'ask') || (e.type === 'fork' && !e.finish) || (e.type === 'gift' && e.phase === 'ask'));
  const pad = drawPad(ctx, w, choice);
  if (choice) {
    const bw = (pad.x1 - pad.x0 - 10) / 2, bhh = pad.chH, y1 = pad.chY, xA = pad.x0, xB = pad.x0 + bw + 10;
    const two = (a, b) => { ui.button(ctx, { x: xA, y: y1, w: bw, h: bhh, size: 18, ...a }); ui.button(ctx, { x: xB, y: y1, w: bw, h: bhh, size: 18, style: 'secondary', ...b }); };
    if (e.type === 'friend') two({ id: 'walk_play', label: 'Play!', icon: 'heart', onTap: () => { e.phase = 'play'; e.at = e.t; audio.play('bark'); countFriend2(w, e); } }, { id: 'walk_bye', label: 'Wave bye', onTap: () => { e.phase = 'bye'; w.owner.wave = 1; w.ownerWaveT = 1.2; } });
    else if (e.type === 'park') two({ id: 'walk_offleash', label: 'Off-leash!', icon: 'bolt', onTap: () => { e.phase = 'free'; e.at = e.t; w.prompt = 'Tap a dog to chase it, or tap the grass to zoom!'; audio.play('bark'); } }, { id: 'walk_skip', label: 'Keep going', onTap: () => { e.finish = true; } });
    else if (e.type === 'bench') two({ id: 'walk_rest', label: 'Rest', icon: 'star', onTap: () => { e.phase = 'rest'; e.at = e.t; w.prompt = `Tap ${nameOf(w)} for a cuddle`; audio.play('pant'); } }, { id: 'walk_skip', label: 'Keep going', onTap: () => { e.finish = true; } });
    else if (e.type === 'fork') e.opts.forEach((o, i) => ui.button(ctx, { id: 'walk_fork' + i, x: i ? xB : xA, y: y1, w: bw, h: bhh, size: 18, label: o.label, icon: e.nose === i ? 'paw' : 'map', style: e.nose === i ? undefined : 'secondary', onTap: () => { if (takeFork(w, e, i)) endEvent(w, e); } }));
    else if (e.type === 'gift') two({ id: 'walk_market', label: 'After the walk!', icon: 'bag', onTap: () => { w.shopAfter = true; e.finish = true; floater(w, 'See you soon!', e.npc.p.head(_v), '#3c7a46'); audio.play('coin'); } }, { id: 'walk_nomarket', label: 'Not today', onTap: () => { e.finish = true; } });
  }
  drawTrophies(ctx, w);
}
function countFriend2(w, e) { if (!e.counted) { e.counted = true; const wk = game.state.walk; wk.friends[e.npc.id] = (wk.friends[e.npc.id] || 0) + 1; if (!w.res.friends.includes(e.npc.dog.name)) w.res.friends.push(e.npc.dog.name); w.res.fun += 3; w.res.pp += 1; if (e.spotId) markSpot(e.spotId); } }
function label(ctx, msg, x, y, fill = PAL.coral) {
  ctx.font = font(16); const tw = ctx.measureText(msg).width + 22, lx = clamp(x, tw / 2 + 6, W - tw / 2 - 6);
  panel(ctx, lx - tw / 2, y - 15, tw, 30, { fill, r: 15, shadow: false });
  text(ctx, msg, lx, y + 1, { size: 16, color: '#fff', stroke: { color: PAL.cocoa, width: 3 } });
}
function drawFloaters(ctx, w) {
  const live = w.floats.filter(p => !(p.delay > 0)).sort((a, b) => b.at - a.at).slice(0, 4);
  ctx.font = font(22);
  const boxes = [];
  for (const p of live) {
    const s = scr(p.wpos); if (s.behind) continue;
    const rise = (p.max - p.life) * 22, hw = ctx.measureText(p.msg).width / 2 + 12;
    const x = clamp(s.x, hw, W - hw); let y = Math.max(170, s.y - rise);
    for (const b of boxes) if (Math.abs(b.x - x) < b.hw + hw - 10 && y > b.y - 30) y = b.y - 30;
    boxes.push({ x, y, hw, p });
  }
  for (const b of boxes.reverse()) {
    const p = b.p, a = Math.max(0, Math.min(1, p.life / p.max * 1.6, (p.max - p.life) * 8));
    ctx.save(); ctx.globalAlpha = a; p.sy = p.sy == null ? b.y : p.sy + (b.y - p.sy) * 0.3;
    text(ctx, p.msg, b.x, p.sy, { size: 22, color: p.color, stroke: { color: '#fff', width: 6 } });
    ctx.restore();
  }
}
// ghost finger: shows what this moment wants, on the thing itself, only until you do it
export function ghostFinger(ctx, x, y, t, mode = 'tap', lab = null, dir = null) {
  let ox = 0, oy = 0, press = 0;
  if (mode === 'tap') { const k = (t * 1.3) % 1; press = k < 0.3 ? Math.sin(k / 0.3 * Math.PI) : 0; oy = 10 - press * 10; }
  else if (mode === 'hold') press = 0.75 + 0.25 * Math.sin(t * 5);
  else if (mode === 'drag') { const k = (t * 0.8) % 1; ox = (dir ? dir.x : 0) * Math.min(1, k / 0.75) * 90; oy = (dir ? dir.y : -1) * Math.min(1, k / 0.75) * 90; press = k < 0.85 ? 1 : 0; }
  const fx = x + ox, fy = y + oy;
  ctx.save();
  if (press > 0) {
    ctx.fillStyle = `rgba(239,138,106,${0.28 * press})`; ctx.beginPath(); ctx.arc(fx, fy, 30, 0, 7); ctx.fill();
    ctx.strokeStyle = `rgba(239,138,106,${0.8 * press})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(fx, fy, 16 + (1 - press) * 16, 0, 7); ctx.stroke();
  }
  if (mode === 'drag') { ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 5; ctx.setLineDash([6, 8]); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (dir ? dir.x : 0) * 90, y + (dir ? dir.y : -1) * 90); ctx.stroke(); ctx.setLineDash([]); }
  const s = 1 - press * 0.08;
  ctx.translate(fx, fy); ctx.scale(s, s); ctx.globalAlpha = 0.92;
  ctx.fillStyle = '#f2c9a6'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(10, 34, 15, 22, -0.25, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(1, 10, 7.5, 15, -0.15, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.ellipse(0, 1, 3.5, 2.4, 0, 0, 7); ctx.fill();
  ctx.restore();
  if (lab) label(ctx, lab, x + 4, y + 76);
}
function drawHints(ctx, w) {
  const e = w.active, t = w.t, want = e && EV[e.type].hint ? EV[e.type].hint(w, e) : null;
  const dg = scr(_v.copy(w.dpos).setY(w.dpos.y + (w.d3.height || 0.4) * 0.7)), ow = scr(_u.copy(w.opos).setY(w.opos.y + 0.2));
  // first steps: how to lead
  if (!w.interacted && w.t > 1.2 && !e) {
    const f = frameAt(w, w.prog + 7), ah = scr(V(f.x + f.nx * WALK_U, w.dpos.y, f.z + f.nz * WALK_U));
    ghostFinger(ctx, clamp(ah.x, 80, W - 80), clamp(ah.y + 40, 260, H - 330), t, 'drag', 'Drag ahead to lead the way', { x: (ah.x - dg.x) / (Math.hypot(ah.x - dg.x, ah.y - dg.y) || 1) * 0.6, y: -0.8 });
    return;
  }
  if (w.flop && w.flop.pep === 0 && w.flop.t > 0.8) { ghostFinger(ctx, dg.x, dg.y, t, 'tap', 'Pep talk!'); return; }
  if (w.offRoute > 3 && !e) { const f = frameAt(w, w.path.project(w.dpos.x, w.dpos.z).s + 3), ah = scr(V(f.x, w.dpos.y, f.z)); label(ctx, 'Your loop is this way', clamp(ah.x, 100, W - 100), clamp(ah.y - 30, 240, H - 260), PAL.terracotta); }
  if (!e) { if (w.strain > 0.45 && !w.brace && w.t - (w.lastBraceHint || -9) > 0) { ghostFinger(ctx, ow.x, ow.y, t, 'hold', 'Press and hold to brace'); } return; }
  const since = e.t || 0;
  if (want === 'brace' && !w.brace && since > 0.3) { const dx = ow.x - dg.x, dy = ow.y - dg.y, l = Math.hypot(dx, dy) || 1; ghostFinger(ctx, ow.x, ow.y, t, 'drag', 'Press & drag back!', { x: dx / l, y: dy / l }); return; }
  if (want === 'tug' && since > 0.25 && !e.finish) { const dx = ow.x - dg.x, dy = ow.y - dg.y, l = Math.hypot(dx, dy) || 1; ghostFinger(ctx, (dg.x + ow.x) / 2, (dg.y + ow.y) / 2, t * 1.6, 'drag', 'Flick back: Leave it!', { x: dx / l, y: dy / l }); return; }
  if (want === 'lead' && e.dry && !w.fingerLead) { const s = scr(e.dry); ghostFinger(ctx, s.x, s.y, t, 'tap', 'Lead round the dry side'); return; }
  if (want === 'wait' && w.fingerLead) { label(ctx, 'Stop and let them sniff!', dg.x, dg.y - 80, '#5f9e54'); return; }
  if (want !== 'tap') return;
  const it = w.items.find(o => !o.got && !o.lost && o.landed);
  if (it) { const s = scr(it.m.position); ghostFinger(ctx, s.x + 22, s.y, t, 'tap'); return; }
  if (e.type === 'poop' && e.poop) { const s = scr(e.poop.position); ghostFinger(ctx, s.x + 6, s.y, t, 'tap', 'Scoop it!'); return; }
  if (e.type === 'park' && e.pals) { let best = null; for (const p of e.pals) if (p.flee <= 0 && (!best || flat(p.n.dpos, w.dpos) > flat(best.n.dpos, w.dpos))) best = p; if (best) { const s = scr(best.n.dpos); ghostFinger(ctx, s.x, s.y - 10, t, 'tap'); } return; }
  const tg = EV[e.type].tapTargets ? EV[e.type].tapTargets(w, e)[0] : null;
  if (tg) { const s = scr(tg.v); ghostFinger(ctx, s.x + 6, s.y + 6, t, 'tap'); }
}
function bubble(ctx, msg, x, y, maxW = 300, tailX) {
  ctx.font = font(19, 800);
  const words = msg.split(' '); const lines = []; let line = '';
  for (const wd of words) { const tt = line ? line + ' ' + wd : wd; if (ctx.measureText(tt).width > maxW - 32 && line) { lines.push(line); line = wd; } else line = tt; }
  lines.push(line);
  const bw = Math.min(maxW, Math.max(...lines.map(l => ctx.measureText(l).width)) + 34), bh = lines.length * 25 + 20;
  const bx = clamp(x - bw / 2, 10, W - bw - 10), by = clamp(y - bh, 172, H - 260 - bh);
  ctx.fillStyle = PAL.shadow; roundRect(ctx, bx, by + 5, bw, bh, 18); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; roundRect(ctx, bx, by, bw, bh, 18); ctx.fill(); ctx.stroke();
  const tx = clamp(tailX ?? x, bx + 20, bx + bw - 20);
  ctx.beginPath(); ctx.moveTo(tx - 10, by + bh - 1); ctx.lineTo(tx, by + bh + 14); ctx.lineTo(tx + 10, by + bh - 1); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(tx - 10, by + bh); ctx.lineTo(tx, by + bh + 14); ctx.lineTo(tx + 10, by + bh); ctx.stroke();
  lines.forEach((l, i) => text(ctx, l, bx + bw / 2, by + 22 + i * 25, { size: 19, color: PAL.ink }));
}
const CHIP_X = () => W - 150;
const fmtDist = (m) => (m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 0 : 1) + ' km' : Math.round(m) + ' m');
function drawHud(ctx, w) {
  panel(ctx, 12, 14, W - 24, 96, { fill: 'rgba(255,246,234,0.94)', r: 22 });
  const x0 = 96, x1 = W - 40, y = 48, total = w.total;
  ctx.strokeStyle = 'rgba(90,61,49,0.25)'; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
  const prog = clamp(w.prog / total, 0, 1);
  ctx.strokeStyle = PAL.coral; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + (x1 - x0) * prog, y); ctx.stroke();
  for (const l of w.street.landmarks) {
    const lx = x0 + (x1 - x0) * clamp(l.x * PXM / total, 0, 1);
    ctx.fillStyle = l.place === 'home' ? PAL.terracotta : w.prog >= l.x * PXM ? PAL.sage : '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(lx, y, 7, 0, 7); ctx.fill(); ctx.stroke();
  }
  for (const e of w.events) if (e.spotId && !e.hiddenSpot && !e.done && e.s > w.prog) drawSpotIcon(ctx, x0 + (x1 - x0) * clamp(e.s / total, 0, 1), y - 4, 8, w.t + e.s, { lit: false });
  icon(ctx, 'paw', x0 + (x1 - x0) * prog, y - 1 + Math.sin(w.t * 8) * 1.5, 22, PAL.cocoa);
  icon(ctx, 'house', x1 + 2, y - 18, 16);
  text(ctx, `${fmtDist(Math.round(prog * w.routeM / 10) * 10)} of ${fmtDist(w.routeM)}`, x0, y + 30, { size: 16, align: 'left', color: PAL.cocoa });
  const n = curNeeds(w), mx = W - 210;
  for (const [i, [ic, v, col]] of [['bolt', n.energy, PAL.butter], ['heart', n.fun, PAL.rose]].entries()) {
    const yy = y + 22, xx = mx + i * 96;
    icon(ctx, ic, xx, yy + 8, 18);
    ctx.fillStyle = 'rgba(90,61,49,0.18)'; roundRect(ctx, xx + 12, yy + 3, 64, 11, 5); ctx.fill();
    ctx.fillStyle = v < 20 ? PAL.coral : col; roundRect(ctx, xx + 12, yy + 3, Math.max(10, 64 * v / 100), 11, 5); ctx.fill();
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.6; roundRect(ctx, xx + 12, yy + 3, 64, 11, 5); ctx.stroke();
  }
  const cy = 136, inFlight = w.trophies.filter(tr => !tr.hit).reduce((a, tr) => a + tr.n, 0);
  [['sparkle', w.res.finds.length - inFlight, PAL.lilac], ['heart', w.res.friends.length, PAL.coral]].forEach(([ic, v, c], i) => {
    const cx = CHIP_X() + i * 72, sc = i === 0 ? 1 + w.chipBump * 0.35 : 1;
    ctx.save(); ctx.translate(cx + 31, cy); ctx.scale(sc, sc); ctx.translate(-cx - 31, -cy);
    panel(ctx, cx, cy - 18, 62, 36, { fill: i === 0 && w.chipBump > 0 ? PAL.butter : 'rgba(255,255,255,0.9)', r: 18, shadow: false });
    icon(ctx, ic, cx + 18, cy, 20, c); text(ctx, String(v), cx + 44, cy + 1, { size: 19 });
    ctx.restore();
  });
  ui.button(ctx, { id: 'walk_end', x: 22, y: 26, w: 60, h: 60, icon: 'back', style: 'secondary', onTap: () => w.hooks.confirmEnd() });
  ui.button(ctx, { id: 'walk_cam', x: 20, y: 120, w: 112, h: 40, label: CAMS[w.camMode].name, icon: 'camera', size: 16, style: 'secondary', onTap: () => camCycle(w) });
  if (w.banner) {
    const a = Math.min(1, w.banner.t * 4, (3 - w.banner.t) * 2);
    ctx.save(); ctx.globalAlpha = a; ctx.font = font(26); const bw = ctx.measureText(w.banner.text).width + 60, by = 196 - (1 - Math.min(1, w.banner.t * 4)) * 20;
    panel(ctx, W / 2 - bw / 2, by - 26, bw, 52, { fill: PAL.butter, r: 26 }); text(ctx, w.banner.text, W / 2, by + 1, { size: 26, color: PAL.ink });
    ctx.restore();
  }
}
function drawTrophies(ctx, w) {
  for (const tr of w.trophies) {
    const t = tr.t, cx = W / 2, cy = 300;
    let x, y, s, a = 1;
    if (t < 0.35) { const k = t / 0.35, e = 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2); x = tr.x0 + (cx - tr.x0) * k; y = tr.y0 + (cy - tr.y0) * k - Math.sin(k * Math.PI) * 60; s = 1.4 + 2.2 * e; }
    else if (t < 0.95) { x = cx; y = cy + Math.sin((t - 0.35) * 8) * 4; s = 3.6 + Math.sin((t - 0.35) * 10) * 0.1; }
    else { const k = Math.min(1, (t - 0.95) / 0.5), e = k * k; x = cx + (CHIP_X() + 18 - cx) * e; y = cy + (136 - cy) * e - Math.sin(k * Math.PI) * 40; s = 3.6 - 3.0 * e; a = 1 - Math.max(0, k - 0.85) * 6; }
    ctx.save(); ctx.globalAlpha = Math.max(0, a);
    if (t > 0.2 && t < 1.05) {
      const ga = Math.min(1, (t - 0.2) * 6, (1.05 - t) * 8);
      ctx.save(); ctx.globalAlpha = ga * 0.9; ctx.translate(cx, cy); ctx.rotate(t * 1.5);
      ctx.fillStyle = 'rgba(255,217,122,0.55)'; for (let i = 0; i < 10; i++) { ctx.rotate(Math.PI / 5); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-14, -130); ctx.lineTo(14, -130); ctx.closePath(); ctx.fill(); }
      ctx.restore();
      ctx.fillStyle = `rgba(255,246,234,${0.95 * ga})`; ctx.beginPath(); ctx.arc(cx, cy, 70, 0, 7); ctx.fill();
    }
    drawItemArt(ctx, tr.id, x, y, s);
    if (t > 0.3 && t < 1.0) {
      ctx.globalAlpha = Math.min(1, (t - 0.3) * 6, (1.0 - t) * 8);
      const lab = `${itemName(tr.id)}${tr.n > 1 ? ' x' + tr.n : ''}!`; ctx.font = font(30); const tw = ctx.measureText(lab).width + 50;
      panel(ctx, cx - tw / 2, cy + 82, tw, 52, { fill: PAL.butter, r: 26 }); text(ctx, lab, cx, cy + 109, { size: 30, color: PAL.ink });
    }
    ctx.restore();
  }
}
// Bottom pad: what's happening (prompt), the event meter / leash gauge, and a mini-map of the loop.
function drawPad(ctx, w, choice) {
  const bh = 168, top = H - bh - 10;
  const mh = bh - 20, mw = Math.round(mh * 0.78), mx = W - 20 - mw, my = top + 10;
  panel(ctx, 10, top, W - 20, bh, { fill: 'rgba(255,246,234,0.95)', r: 24 });
  drawMiniMap(ctx, w, mx, my, mw, mh);
  const x0 = 26, x1 = mx - 12, pw = x1 - x0, chH = 50, chY = top + 12;
  const e = w.active, def = e ? EV[e.type] : null, nm = nameOf(w);
  const soft = w.ending ? 'Home sweet home!' : w.offLeash ? '' : w.hurry > 0 ? 'Hurrying along!' : w.strain > 0.4 && !w.brace ? `${nm} is pulling you along! Press and hold to brace`
    : w.brace && w.strain > 0.2 ? `Holding steady... ${nm} eases off` : w.thirsty ? `${nm} is panting. ${w.events.some(v => v.type === 'water' && !v.started) ? 'Water bowl at the Waggle Café ahead!' : 'A drink at home soon!'}`
    : w.tired ? `${nm} is tired: nice and easy now` : w.moved < 4 ? `Drag ahead on the street to lead ${nm}. Follow the paw prints!` : w.idleT > 1.8 ? `Stopped for a sniff. Lead on when you're ready` : `Walking ${nm} around ${town.TOWN_NAME}`;
  const msg = choice ? '' : (w.prompt || soft), strong = !!w.prompt && !choice;
  if (msg) {
    ctx.font = font(strong ? 19 : 17);
    const lines = []; let line = '';
    for (const wd of msg.split(' ')) { const tt = line ? line + ' ' + wd : wd; if (ctx.measureText(tt).width > pw - 16 && line) { lines.push(line); line = wd; } else line = tt; }
    lines.push(line);
    const lh = strong ? 24 : 21, ph = Math.min(3, lines.length) * lh + 14, py = top + 10;
    if (strong) { const pulse = 1 + Math.sin(w.t * 6) * 0.02; ctx.save(); ctx.translate(x0 + pw / 2, py + ph / 2); ctx.scale(pulse, pulse); ctx.translate(-x0 - pw / 2, -py - ph / 2); panel(ctx, x0, py, pw, ph, { fill: PAL.butter, r: 16, shadow: false }); }
    lines.slice(0, 3).forEach((l, i) => text(ctx, l, x0 + pw / 2, py + 7 + lh / 2 + i * lh, { size: strong ? 19 : 17, color: strong ? PAL.ink : PAL.cocoa, maxWidth: pw - 12 }));
    if (strong) ctx.restore();
  }
  const m = def && def.meter ? def.meter(w, e) : null;
  if (m) {
    const my2 = top + bh - 40, v = clamp(m.v, 0, 1);
    text(ctx, m.label, x0 + 4, my2 - 2, { size: 15, align: 'left', color: PAL.cocoa, maxWidth: pw - 8 });
    ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, x0 + 4, my2 + 10, pw - 8, 16, 8); ctx.fill();
    ctx.fillStyle = m.col; roundRect(ctx, x0 + 4, my2 + 10, Math.max(16, (pw - 8) * v), 16, 8); ctx.fill();
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.6; roundRect(ctx, x0 + 4, my2 + 10, pw - 8, 16, 8); ctx.stroke();
  } else if (!choice && !w.offLeash && !w.ownerSit) {
    const gy = top + bh - 30, gw = pw - 8, k = clamp(w.tens * 0.5 + w.strain * 0.5, 0, 1);
    text(ctx, w.brace && w.strain > 0.1 ? 'Bracing!' : w.strain > 0.4 ? 'Leash: pulling!' : k > 0.25 ? 'Leash: tight' : 'Leash: slack', x0 + 4, gy - 14, { size: 15, align: 'left', color: w.brace ? '#3c7a46' : k > 0.6 ? PAL.terracotta : PAL.cocoa });
    ctx.fillStyle = 'rgba(90,61,49,0.12)'; roundRect(ctx, x0 + 4, gy, gw, 12, 6); ctx.fill();
    const grad = ctx.createLinearGradient(x0, 0, x0 + gw, 0); grad.addColorStop(0, '#9cc5a1'); grad.addColorStop(0.6, PAL.butter); grad.addColorStop(1, '#e0573c');
    ctx.fillStyle = grad; roundRect(ctx, x0 + 4, gy, Math.max(12, gw * k), 12, 6); ctx.fill();
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.5; roundRect(ctx, x0 + 4, gy, gw, 12, 6); ctx.stroke();
  }
  if (w.finger) { ctx.save(); ctx.globalAlpha = 0.45; ctx.fillStyle = w.brace ? PAL.coral : PAL.butter; ctx.beginPath(); ctx.arc(w.finger.x, w.finger.y, 26 + Math.sin(w.t * 10) * 2, 0, 7); ctx.fill(); ctx.restore(); }
  return { x0, x1, top, bh, chY, chH };
}
function drawMiniMap(ctx, w, x, y, mw, mh) {
  if (!w.mm) { w.mm = []; for (let i = 1; i < w.route.length; i++) for (let k = i === 1 ? 0 : 1; k <= 10; k++) { const p = town.edgePoint(w.route[i - 1], w.route[i], k / 10); w.mm.push(p); } }
  const pts = w.mm;
  if (!w.mmBox) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const pad = 40, bw = Math.max(x1 - x0 + pad * 2, (y1 - y0 + pad * 2) * mw / mh), bh = Math.max(y1 - y0 + pad * 2, bw * mh / mw);
    w.mmBox = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, s: Math.min(mw / bw, mh / bh) };
  }
  const B = w.mmBox, s = B.s, ox = x + mw / 2 - B.cx * s, oy = y + mh / 2 - B.cy * s;
  const P = (p) => ({ x: ox + p.x * s, y: oy + p.y * s });
  ctx.save();
  ctx.fillStyle = '#fbf1dd'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; roundRect(ctx, x, y, mw, mh, 12); ctx.fill(); ctx.stroke();
  ctx.save(); roundRect(ctx, x, y, mw, mh, 12); ctx.clip();
  ctx.save(); ctx.translate(ox, oy); ctx.scale(s, s);
  ctx.fillStyle = '#bfe3f2'; ctx.beginPath(); ctx.moveTo(town.MAP_W + 200, -100); for (let yy = -100; yy <= town.MAP_H + 100; yy += 20) ctx.lineTo(town.coastX(yy) + 10, yy); ctx.lineTo(town.MAP_W + 200, town.MAP_H + 100); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(156,197,161,0.55)'; ctx.beginPath(); ctx.ellipse(128, 318, 92, 62, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(90,61,49,0.18)'; ctx.lineWidth = 6 / s; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [a, b] of town.EDGES) { ctx.beginPath(); for (let k = 0; k <= 8; k++) { const p = town.edgePoint(a, b, k / 8); k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); } ctx.stroke(); }
  const lw = 7 / s;
  ctx.strokeStyle = 'rgba(239,138,106,0.6)'; ctx.lineWidth = lw; ctx.setLineDash([lw * 1.2, lw * 0.9]); ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke(); ctx.setLineDash([]);
  const fk = w.active && w.active.type === 'fork' && !w.active.finish ? w.active : null;
  if (fk) fk.opts.forEach((o, i) => {
    ctx.strokeStyle = i === 0 ? PAL.coral : '#5f9e54'; ctx.lineWidth = lw * 1.4; ctx.beginPath();
    for (let k = 1; k < o.path.length; k++) for (let j = 0; j <= 10; j++) { const q = town.edgePoint(o.path[k - 1], o.path[k], j / 10); (k === 1 && j === 0) ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y); }
    ctx.stroke();
  });
  ctx.restore();
  for (const l of w.street.landmarks) { if (l.place === 'home') continue; const n = town.NODES[w.route[l.idx]]; if (!n) continue; const p = P(n); ctx.fillStyle = w.prog >= l.x * PXM ? PAL.sage : '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, 7); ctx.fill(); ctx.stroke(); }
  const hp = P(town.NODES[town.HOME]); icon(ctx, 'house', hp.x, hp.y - 4, 18);
  for (const e of w.events) if (e.spotId && !e.hiddenSpot && !e.done && e.s > w.prog) { const a = w.path.at(e.s, {}), m = toMap(a.x, a.z), p = P(m); drawSpotIcon(ctx, p.x, p.y, 9, w.t + e.s, { bob: Math.sin(w.t * 4 + e.s) * 2 }); }
  // you are here (the dog's real position, so wandering shows too), with a little heading wedge
  const dm = toMap(w.dpos.x, w.dpos.z), d = P(dm), pr = 1 + Math.sin(w.t * 6) * 0.12;
  ctx.fillStyle = 'rgba(239,138,106,0.35)'; ctx.beginPath(); ctx.arc(d.x, d.y, 15 * pr, 0, 7); ctx.fill();
  const cy = w.rig.state.yaw + Math.PI; ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.arc(d.x, d.y, 26, Math.atan2(Math.cos(cy), Math.sin(cy)) - 0.5, Math.atan2(Math.cos(cy), Math.sin(cy)) + 0.5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(d.x, d.y, 9, 0, 7); ctx.fill(); ctx.stroke();
  icon(ctx, 'paw', d.x, d.y, 12, PAL.terracotta);
  ctx.restore();
  panel(ctx, x + 6, y + 6, 66, 22, { fill: 'rgba(255,255,255,0.92)', r: 11, shadow: false });
  text(ctx, 'My loop', x + 39, y + 17, { size: 12, color: PAL.cocoa });
  ctx.restore();
}
export { CAMS, maybeFork };
