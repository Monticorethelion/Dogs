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
import { proxyMaterial } from '../dog3d/materials.js';
import * as town from '../walk/town.js';
import { drawSpotIcon } from '../walk/town.js';
import { buildTrack } from '../walk/events.js';
import { drawItemArt, NEIGHBOURS, neighbourDog } from '../walk/people.js';
import { timeOfDay } from '../walk/street.js';
import { buildWorld, routePath, PXM, toWorld, toMap, WALK_U, ROAD_HW, PAVE_HW, CROSS_D, KERB_U, JUNCTION_R } from './world.js';
import { makePerson, YOU, PASSERS } from './people3d.js';
import { makeLeash } from './leash3d.js';
import { Props } from './props3d.js';
import { Npc } from './npc.js';
import { navPath, lineClear as footClear, navBlock, navUnblockAll } from './nav.js';
import { EV } from './events3d.js';
import { makeCamBrain, camPos } from './cam3d.js';
import { laneGoal, laneHint, laneDist, followPath, walkTo, collarPt, PACE, DISP, V, wp, frameAt, scr, floater, hearts, attract, holdOwner, setAct, oneShot, markSpot, collectItem, curNeeds, nameOf, itemName, dogHead, flat, ease } from './core.js';

const HURRY_S = 2.6, MAX_FORKS = 2, FORK_MIN_T = 10;
const SHORT = { bakery: 'Bakery', pond: 'Pond', park: 'Park', cafe: 'Café', shop: 'Market Lane', foster: 'Foster Centre', hill: 'Lookout Hill', beach: 'Beach', garden: 'Daisy Row', home: 'Home' };
const _v = new THREE.Vector3(), _u = new THREE.Vector3(), _h = new THREE.Vector3(), _c = new THREE.Vector3();
// which street the loop runs along at route distance s
function keyAt(w, s) { const a = w.path.at(s, {}); return w.world.nearestStreet(a.x, a.z, {}).key; }
const angTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
// yaw: how far the lens swings off "right behind" toward the road side (rad); pitch; k: distance factor
const CAMS = [{ name: 'Follow', yaw: 1.7, pitch: 0.5, k: 1, auto: true }, { name: 'Side', yaw: 1.45, pitch: 0.32, k: 0.95 }, { name: 'High', yaw: 0.75, pitch: 0.92, k: 1.25 }, { name: 'Face', yaw: 2.45, pitch: 0.2, k: 0.8 }];
const _T = new THREE.Vector3(), _CH = new THREE.Vector3(); const _CHm = new THREE.Vector3(), _T2 = new THREE.Vector3();
const DOG_FRAC = 0.32; // the dog's share of the screen height in Follow
const _hip = new THREE.Vector3(), _feet = new THREE.Vector3();

// ===================================================================== create / dispose
export function createWalk({ dog, P, stage, seed, track, route, routeM, hooks }) {
  navUnblockAll(); // spots a past walk-back got stuck at don't carry over
  const now = game.now();
  const world = buildWorld({ tod: timeOfDay(now), seed });
  const props = new Props(world.scene);
  const d3 = createDog3D(dog, { now });
  world.scene.add(d3.root);
  const owner = makePerson(YOU); world.scene.add(owner.root);
  const leash = makeLeash({ length: 1.05 + (d3.height || 0.4) * 1.3, color: PAL.coral }); world.scene.add(leash.mesh);
  const path = routePath(route, track.nodeX);
  const pace = PACE[stage] || PACE.adult;
  const base = 1.55 + (d3.height || 0.4) * 5;
  const rig = createCameraRig({ target: [0, 0.4, 0], yaw: 0, pitch: 0.36, dist: base, fov: 55, minPitch: 0.08, maxPitch: 1.3, minDist: 0.45, maxDist: 22, far: 260 });
  rig.camera.near = 0.08; rig.camera.updateProjectionMatrix();
  // paw prints on the pavement showing the loop ahead
  const pawTex = props.texOf('paw', 64, 64, (ctx) => { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(32, 40, 13, 11, 0, 0, 7); ctx.fill(); for (const [x, y] of [[16, 26], [26, 17], [38, 17], [48, 26]]) { ctx.beginPath(); ctx.ellipse(x, y, 6, 7.5, 0, 0, 7); ctx.fill(); } });
  const pawMat = props.keep(new THREE.MeshBasicMaterial({ map: pawTex, color: '#ef8a6a', transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
  const trail = new THREE.InstancedMesh(props.geo(new THREE.PlaneGeometry(0.34, 0.34).rotateX(-Math.PI / 2)), pawMat, 14); trail.frustumCulled = false; world.scene.add(trail);
  const ringM = new THREE.Mesh(props.geo(new THREE.RingGeometry(0.3, 0.42, 24).rotateX(-Math.PI / 2)), props.keep(new THREE.MeshBasicMaterial({ color: PAL.coral, transparent: true, depthWrite: false, toneMapped: false })));
  ringM.visible = false; world.scene.add(ringM);
  // a soft glow laid over the zebra crossing to use when you've strayed across the road
  const crossGlow = new THREE.Mesh(props.geo(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), props.keep(new THREE.MeshBasicMaterial({ color: '#ffb066', transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3 })));
  crossGlow.visible = false; world.scene.add(crossGlow);
  // ... a line of big chevrons on the ground from you to it, and two soft light pillars at its kerbs (seen from low down)
  const chevGeo = (() => { const sh = new THREE.Shape(); sh.moveTo(-0.42, -0.18); sh.lineTo(0, 0.22); sh.lineTo(0.42, -0.18); sh.lineTo(0.42, -0.42); sh.lineTo(0, -0.02); sh.lineTo(-0.42, -0.42); sh.closePath(); return new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).rotateY(Math.PI); })(); // points along +z (the way to go)
  const chevrons = new THREE.InstancedMesh(props.geo(chevGeo), props.keep(new THREE.MeshBasicMaterial({ color: '#ff9a4d', transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, fog: false })), 18);
  chevrons.frustumCulled = false; chevrons.count = 0; world.scene.add(chevrons);
  const pillarMat = props.keep(new THREE.MeshBasicMaterial({ color: '#ffc27a', transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide }));
  const pillars = [0, 1].map(() => { const m = new THREE.Mesh(props.geo(new THREE.CylinderGeometry(0.32, 0.45, 2.6, 14, 1, true).translate(0, 1.3, 0)), pillarMat); m.visible = false; world.scene.add(m); return m; });

  const w = {
    dog, P, stage, seed, track, street: track.street, route: route.slice(), routeM, hooks, pace,
    world, props, d3, owner, leash, path, rig, trail, ringM, crossGlow, chevrons, pillars, camBase: base,
    events: [], evI: 0, active: null, forks: 0, forkS: 0,
    t: 0, prog: 0, lastProg: 0, total: path.total,
    opos: wp({ path, world }, 3.4, WALK_U + 0.5), ovel: V(), oyaw: 0,
    dpos: wp({ path, world }, 4.8, WALK_U - 0.3), dvel: V(), dyaw: 0, dspeed: 0,
    fingerLead: false, leadTo: null, finger: null, ptrs: new Map(),
    tens: 0, strain: 0, brace: false, hand: V(), yank: 0, shake: 0, hurry: 0,
    act: 'stand', curAct: 'stand', expr: 'happy', curExpr: '', wag: 0.7, look: null,
    floats: [], parts: [], items: [], trophies: [], npcs: [], passers: [], prompt: null, banner: null, visited: new Set(),
    res: { finds: [], friends: [], places: [], nose: 0, bond: 0, fun: 0, energy: 0, thirst: 0, clean: 0, pp: 0, scooped: 0, missed: 0, heel: 0, dragged: 0, splashes: 0, lost: 0, tags: 0, sniffs: 0, eaten: 0, petted: 0 },
    dirt: clamp(1 - dog.needs.clean / 100, 0, 1) * 0.6, chipBump: 0, interacted: false, moved: 0,
    camMode: 0, yawOff: 0, pitch: CAMS[0].pitch, cam: makeCamBrain(world), distK: 1, camHead: 0, camUser: -9,
    flopCD: 10, whiffT: 7 + Math.random() * 4, idleT: 0, ending: 0, shopAfter: false, startedAt: now, offLeash: false, pantT: 0,
  };
  // the walking lane of the loop (pavement, and the short hops where it crosses a side street) is always fine
  // (the lane is the loop's centreline pushed over onto the pavement; where two streets meet at a tight angle one
  // street's lane runs over the other's road, so this is measured from the lane line itself, not from the nearest
  // point of the loop, which there can be on the other street)
  w.laneOK = (x, z) => laneDist(w, x, z, w.prog - 15, w.prog + 25) < 1.3;
  w.clampW = (v) => w.world.clampWalk(v, w.laneOK);
  w.groundAt = (p) => { const g = gfx.view ? gfx.groundPoint(p, w.dpos.y) : null; if (!g || g.distanceTo(w.dpos) > 45) return null; return g; };
  w.takeFork = (e, k, walked, auto) => takeFork(w, e, k, walked, auto);
  // face along the route
  const f0 = frameAt(w, 1); w.oyaw = w.dyaw = w.camHead = Math.atan2(f0.tx, f0.tz);
  for (const e of track.events) w.events.push(conv(w, e));
  // camera starts behind and above, then settles in
  rig.goal.yaw = w.camHead + Math.PI - CAMS[0].yaw; rig.goal.pitch = 0.5; rig.goal.dist = base * 1.4; rig.goal.target.copy(w.dpos); rig.snap();
  syncBodies(w, 0);
  w.owner.hand(w.hand); collarPt(d3, _c); leash.snapTo(w.hand, _c);
  gfx.use({ scene: world.scene, camera: rig.camera, update: (dt) => { rig.update(dt); camGuard(w); } });
  camSnap(w);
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
  if (e.type === 'water' && w.world.places.cafe && w.world.places.cafe.door) {
    // the bowl sits on the pavement right outside the café's door (awning, tables and parasols behind it)
    const door = w.world.places.cafe.door, pr = w.path.project(door.x, door.z, e.s - 30, e.s + 30);
    if (pr.d < 14) {
      // on our pavement as close to the café door as it gets, clear of the junction and the road: café frontage behind
      let best = null;
      for (let ds = -12; ds <= 12; ds += 0.5) for (const side of [-1, 1]) {
        const s = pr.s + ds, p = wp(w, s, side * 4.4), ns = w.world.nearestStreet(p.x, p.z, {});
        if (ns.d < ROAD_HW + 0.8 || ns.d > PAVE_HW - 0.3 || w.world.nearJunction(p.x, p.z, CROSS_D + 2.5)) continue;
        if (side < 0 && w.world.nearJunction(p.x, p.z, 11.5)) continue; // across the road: room for its own straight crossing, clear of the junction's
        const d = flat(p, door); if (!best || d < best.d) best = { d, p, s, side };
      }
      if (best && best.d < 12) {
        e.s = Math.max(2, best.s); e.bowlAt = best.p; e.cafe = true;
        // across the road: a zebra crossing right there, so you go over on it and come back on it
        if (best.side < 0) e.crossS = best.s;
      }
    }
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
  w.attr = null; w.ownerHold = false; w.ownerGoto = null; w.noClamp = false; w.act = 'stand'; w.look = null; w.petHit = null; w.pullBoost = 0;
  w.expr = curNeeds(w).energy < 15 ? 'sleepy' : 'happy'; w.wag = 0.7;
  if (w.hurry > 0) w.hurry -= dt;
  if (w.yank > 0) w.yank = Math.max(0, w.yank - dt * 2);
  if (w.shake > 0) w.shake = Math.max(0, w.shake - dt);
  if (w.chipBump > 0) w.chipBump = Math.max(0, w.chipBump - dt * 3);
  if (w.petT > 0) { w.petT -= dt; w.petHit = { point: dogHead(w, V()), region: 'head' }; w.expr = 'blissful'; w.wag = 1; }
  if (w.ownerWaveT > 0) { w.ownerWaveT -= dt; if (w.ownerWaveT <= 0) w.owner.wave = 0; }
  // where your finger is leading (re-read every frame: holding still keeps walking as the camera follows)
  // a held finger is a direction: you keep walking that way at a steady pace for as long as it stays down
  // The direction is read from the ground under your finger when you press, and again only when the finger moves a
  // real distance on the screen: a finger held still walks a straight line (re-reading it every frame while the
  // view turns with you made you walk in circles). w.roamDir is that direction (the camera may use it).
  if (w.fingerLead && w.finger) {
    const fa = w.roamAnchor;
    if (!w.roamDir || !fa || Math.hypot(w.finger.x - fa.x, w.finger.y - fa.y) > 28) {
      const g = w.groundAt(w.finger);
      if (g) { const dx = g.x - w.opos.x, dz = g.z - w.opos.z, d = Math.hypot(dx, dz); if (d > 0.6) { w.roamDir = { x: dx / d, z: dz / d }; w.roamAnchor = { x: w.finger.x, y: w.finger.y }; w.roamPoint = g.clone(); } }
    }
    if (w.roamDir) { w.leadTo = w.clampW(V(w.opos.x + w.roamDir.x * 3, 0, w.opos.z + w.roamDir.z * 3)); w.leadByPlayer = true; w.autoLead = false; }
  } else if (!w.fingerLead) { w.roamDir = null; w.roamAnchor = null; w.roamPoint = null; }

  autoWalk(w, dt);
  leadVia(w);

  // ---- moments ---- (never starting one while you stand out on the road on a crossing)
  const onRoad = w.world.nearestStreet(w.opos.x, w.opos.z, {}).d < w.world.KERB_U - 0.3 && !w.laneOK(w.opos.x, w.opos.z);
  if (!w.active && !w.ending && !w.flop && !w.rejoin && !onRoad) {
    if (!maybeFork(w)) {
      const e = w.events[w.evI];
      if (e && w.prog >= e.s - (EV[e.type].pre || 0) && (w.prog >= (w.evGapS ?? -1) || w.t - (w.evGapT ?? -99) > 8)) {
        w.evI++;
        if (w.prog > e.s + 18 && !e.spotId && !e.fixed && e.type !== 'poop') { e.done = true; e.skipped = true; }
        // one chance meeting with a friend at a time: a random one soon after another is passed by (the sparkle spots you
        // drew your route through and the regulars at places always happen)
        else if (e.type === 'friend' && !e.spotId && !e.fixed && !e.cafe && w.t - (w.lastFriendT ?? -999) < 120) { e.done = true; e.skipped = true; }
        else { w.active = e; e.t = 0; e.started = true; if (e.type === 'friend') w.lastFriendT = w.t; if (!e.prepped) prep(w, e); EV[e.type].start && EV[e.type].start(w, e); }
      }
    }
  }
  for (const e of w.events) if (!e.prepped && !e.done && e.s - w.prog < 45 && e.s - w.prog > -5) prep(w, e);
  const e = w.active;
  if (e) {
    e.t += dt;
    // a moment that somehow never ends lets you go on your walk (the park has its own clock)
    if (e.t > (EV[e.type].maxT || 40) + (e.late || 0) && !e.finish) { e.finish = true; w.prompt = null; floater(w, 'On we go!', null, PAL.cocoa); }
    choiceTimeout(w, e, dt);
    const done = e.finish || EV[e.type].update(w, e, dt);
    if (done) endEvent(w, e);
  }
  for (const ev of w.events) if (ev.done && !ev.cleared && w.prog - ev.s > 35) { ev.cleared = true; for (const k of ['m', 'spot', 'prop', 'stink', 'c', 'sign']) if (ev[k] && ev[k].isObject3D) w.props.remove(ev[k]); }
  // ---- home! ----
  if (!w.ending && !w.active && w.prog >= w.total - 5) { w.ending = 0.001; audio.play('success'); hearts(w, 4); w.prompt = null; }
  if (w.ending) {
    w.ending += dt; holdOwner(w);
    // home: your dog races up the garden path, sits on the doorstep and looks up at you for a cuddle
    const home = w.world.places.home, door = home.door, step = door.clone().add(V(Math.sin(home.ry) * 0.9, 0, Math.cos(home.ry) * 0.9));
    const doorAt = door.clone().add(V(Math.sin(home.ry + 0.9) * 0.6, 0, Math.cos(home.ry + 0.9) * 0.6));
    walkTo(w, w, 'homePath', doorAt, { r: 0.5, timeout: 8, goalR: 4.5 }); // (the doorstep is in the front garden: get near on foot) if (!w.ownerGoto) w.ownerGoto = doorAt; // the legal way up to your door
    w.dogPin = step; w.dogPinSpeed = w.pace.trot; w.wag = 1; w.expr = 'excited';
    if (flat(w.dpos, step) < 0.3) {
      w.dogPin = null; setAct(w, 'sit'); w.expr = 'blissful'; w.look = w.owner.head(_v); w.dogFace = w.opos;
      if (!w.homeAt) { w.homeAt = w.ending; hearts(w, 4); audio.play('heart'); }
      if (flat(w.opos, doorAt) < 0.6) { w.owner.pet = 1; w.owner.petTarget = dogHead(w, V()); w.petHit = { point: dogHead(w, V()), region: 'head' }; }
    }
    if (w.ending > 6 || (w.homeAt && w.ending - w.homeAt > 2.2)) { w.hooks.finish(false); return; }
  }
  strayCheck(w, dt); glowUpdate(w, dt);
  bodyUpdate(w, dt);
  moveOwner(w, dt);
  moveDog(w, dt);
  syncBodies(w, dt);
  // ---- progress along the loop, distance costs ----
  const pr = w.path.project(w.dpos.x, w.dpos.z, w.prog - 10, w.prog + 22);
  w.offRoute = pr.d > 11 ? (w.offRoute || 0) + dt : 0; w.prD = pr.d;
  // progress goes by your lane (the pavement line you walk), not the street's centre line: on an out-and-back loop both
  // legs share a centre line, so the centre line alone can leap you onto the way back (then you'd seem off your lane)
  { const o = { s: w.prog }, ld = laneDist(w, w.dpos.x, w.dpos.z, w.prog - 10, w.prog + 22, o);
    if (ld < 3.2) w.prog = Math.max(w.prog, Math.min(w.total, o.s)); }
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
  w.evGapS = w.prog + 4; w.evGapT = w.t; // a few steps of plain walking before the next moment
  e.done = true; w.active = null; w.prompt = null;
  if (EV[e.type].cleanup) EV[e.type].cleanup(w, e);
  if (e.spotId && e.type !== 'friend' && e.type !== 'find') markSpot(e.spotId);
  if (e.k) e.k.leaving = true; if (e.npc && e.npc.goto) e.npc.done = true; if (e.who && e.who.goto) e.who.done = true;
  w.dogPin = null; w.dogPinSpeed = 0; w.ownerSit = null; w.dogFace = null; w.leashSlack = 0; w.squat = 0; w.spin = 0; w.offLeash = false;
}

// ===================================================================== walking the route on your own
// Once you set off you both walk the loop you drew without any input: along your pavement, over the crossings, at a
// steady pace. Moments still happen as you reach them; the ones you need to stop for (a great smell, a dig spot, a
// friend, a choice) pause the walk where they hold you, and the rest you walk on through. Your finger always wins:
// drag, hold or tap to explore (free roam); let go and, after a short breather, you're walked back to the route and on.
const ROAM_GRACE = 2.5;  // s after reaching where you tapped (or dragged you on to) before the route takes over again
export const CHOICE_T = 9; // s a choice waits (park, bench, market, friend chat, which way) before it carries on for you
const askT = (e, w) => { const c = EV[e.type] && EV[e.type].choiceT; return (typeof c === 'function' ? c(w, e) : c) || CHOICE_T; }; // a moment can ask for less (a follow-up offer)
const choiceT = (e, w) => askT(e, w) * (e.slow ? 4 : 1);
function autoWalk(w, dt) {
  const e = w.active;
  if (w.leadByPlayer && !w.leadTo) { w.leadByPlayer = false; w.roamEnd = w.t; } // got where you tapped
  // (a touch on its own, petting the dog, tapping a find, a pinch, never pauses the walk: only leading does)
  const roaming = w.fingerLead || (w.leadByPlayer && w.leadTo) || w.t - (w.roamEnd ?? -99) < ROAM_GRACE;
  w.freeRoam = !!roaming;
  w.autoWalk = false;
  const autoLead = () => { if (w.autoLead) { w.autoLead = false; if (!w.leadByPlayer) w.leadTo = null; } };
  if (roaming || w.ending || w.flop || w.ownerSit || w.offLeash || w.disposed) { if (!roaming) autoLead(); else w.roamBack = true; return; }
  if (e && !e.finish && (EV[e.type].autoStop ? EV[e.type].autoStop(w, e) : true)) { autoLead(); w.autoPaused = true; w.autoProgT = w.t; return; }
  w.autoPaused = false;
  if (w.rejoin) { autoLead(); w.autoWalk = true; w.autoProgT = w.t; return; } // the walk-back is taking you to the route
  if (w.prog > (w.autoProg ?? -1) + 0.3) { w.autoProg = w.prog; w.autoProgT = w.t; }
  // off the route (across the road, in the park...): walked back to it, straight after you let go, or if following
  // the lane has got nowhere for a while. Not otherwise: crossing over to your lane at a sharp corner or at the end
  // of an out-and-back takes you off it for a few seconds, and that's the lane walk doing its job.
  const check = w.roamBack || w.t - (w.autoProgT ?? w.t) > 6;
  w.roamBack = false;
  if (!e && check && strayWhere(w)) {
    autoLead(); w.autoProgT = w.t;
    if (!(w.rejoinRetry > 0) && startRejoin(w)) { w.autoWalk = true; return; }
  }
  // a point a couple of metres on along your lane (measured along the lane line from where you are on it, so it
  // never flips between two streets at a tight corner; stepped in small bits so it follows the lane round corners
  // rather than cutting them)
  const o = { s: w.prog }; if (laneDist(w, w.opos.x, w.opos.z, w.prog - 10, w.prog + 30, o) > 3) o.s = w.prog;
  const s0 = Math.max(o.s, w.prog);
  // a puddle on the way: you both go round it on its dry side (the dog led along that line too)
  const pd = w.events.find(v => v.type === 'puddle' && v.prepped && !v.hit && !v.dodged && v.dryU != null && v.s - s0 < 6 && v.s - s0 > -3);
  const uAt = (s) => (pd && Math.abs(s - pd.s) < 4 ? pd.dryU : WALK_U);
  if (pd) {
    const dp = w.path.project(w.dpos.x, w.dpos.z, w.prog - 6, w.prog + 12).s;
    if (dp > pd.s - 4.5 && dp < pd.s + 2.5) { attract(w, wp(w, dp + 1.3, pd.dryU), 0.3, 0.05); pd.autoDodge = true; }
  }
  let to = null;
  for (let a = 1; a < 30; a += 0.5) { const f = frameAt(w, s0 + a), u = uAt(s0 + a); to = w.clampW(V(f.x + f.nx * u, 0, f.z + f.nz * u)); if (flat(to, w.opos) > 2.2) break; }
  if (s0 >= w.total - 2) to = null;
  w.leadTo = to; w.autoLead = !!to; w.autoWalk = !!to;
}
// a choice on screen (buttons) that nobody answers carries on by itself after CHOICE_T (one steady clock, touched or not)
export function choiceOpen(e) {
  return !!e && !e.finish && ((e.type === 'friend' && e.phase === 'chat') || (e.type === 'park' && e.phase === 'ask') || (e.type === 'bench' && e.phase === 'ask') || e.type === 'fork' || (e.type === 'gift' && e.phase === 'ask'));
}
function choiceTimeout(w, e, dt) {
  if (!choiceOpen(e)) { e.chT = 0; e.slow = false; return; }
  if (!e.chT) ui.announce({ friend: 'A dog to meet! Play, or wave bye?', park: 'The park! Off-leash, or keep walking?', bench: 'A bench. Rest, or keep walking?', fork: 'Which way?', gift: 'The market! Visit after the walk?' }[e.type]);
  e.chT = (e.chT || 0) + dt; // one steady clock: a finger on the screen doesn't freeze it
  if (ui.assist) e.slow = true; // by screen reader or keyboard: more time, and a finger on the screen doesn't take it back
  if (e.slow) e.late = Math.max(0, e.chT - askT(e, w)); // the extra time to choose is added to the moment's own limits
  if (e.chT < choiceT(e, w)) return;
  e.timedOut = true;
  if (e.type === 'friend') { e.phase = 'bye'; e.at = e.t; }
  else if (e.type === 'fork') { if (takeFork(w, e, e.planned, false, true)) e.finish = true; } // left to itself: no nose bonus
  else e.finish = true; // park, bench, market: keep going
}

// Never stranded: if you end up across the road from your loop (or off it, in a park or on the sand) and stop making
// headway, the hint and the prompt point you to the nearest zebra crossing (which glows); leave it a while with your
// hands off (or come out of the café's bowl across the road) and you both walk back over a crossing to your pavement.
// Touching the screen hands control straight back to you, and nothing builds up while you're steering.
function laneU(w) { const pr = w.path.project(w.opos.x, w.opos.z, w.prog - 15, w.prog + 25), f = w.path.at(pr.s, {}); return (w.opos.x - f.x) * f.nx + (w.opos.z - f.z) * f.nz; }
// where you are relative to your lane (the stretch of the loop you're on now): null = on it (or close enough),
// 'across' = over the road from it (or out on the road, in a junction, on a crossing), 'lost' = off it the other way
// (the hill, the park, a side street). No blanket "near a junction" pass: a far corner needs help too.
function strayWhere(w) {
  const x = w.opos.x, z = w.opos.z, dl = laneDist(w, x, z);
  if (dl < 1.7) return null;
  const pr = w.path.project(x, z, w.prog - 15, w.prog + 25), f = w.path.at(pr.s, {}), u = (x - f.x) * f.nx + (z - f.z) * f.nz;
  if (pr.d < 9 && u < ROAD_HW + 0.2) return 'across';
  if (w.world.nearestStreet(x, z, {}).d < KERB_U) return 'across'; // out on some road
  return dl > 3 ? 'lost' : null;
}
// the way back to your lane, legal all the way (same rules as clampWalk); null if there is none (then we just keep
// pointing at the crossing and try again a little later: never a straight line through gardens)
export function startRejoin(w) {
  // a walk-back that got nowhere (twice) looks further along the loop for your lane; after four, it stops trying on
  // its own for a while and just keeps pointing (it never loops on the spot)
  const fails = w.rejoinFails || 0;
  const pts = navPath(w.opos, laneGoal(w, fails >= 2 ? 40 : undefined), { hint: laneHint(w) });
  w.strayT = 0; w.leadTo = null; w.leadPath = null;
  let len = 0, a = w.opos; for (const p of pts || []) { len += flat(a, p); a = p; }
  if (!pts || !pts.length || len < 0.6) { w.rejoin = null; w.rejoinFails = fails + 1; w.rejoinRetry = fails + 1 >= 4 ? 25 : 3; return null; }
  w.rejoin = { pts: pts.map(p => V(p.x, 0, p.z)), i: 0, t: 0 };
  if (!w.strayPlan || w.t - w.strayPlan.at > 1) planStray(w);
  return w.rejoin;
}
export function cancelRejoin(w) { w.rejoin = null; w.strayT = 0; w.touchT = w.t; }
function strayCheck(w, dt) {
  if (w.ending || w.offLeash || w.ownerSit) { w.rejoin = null; w.strayT = 0; w.stray = null; w.rejoinNow = false; return; }
  if (w.fingerLead) w.touchT = w.t;
  if (w.rejoinRetry > 0) w.rejoinRetry -= dt;
  if (w.rejoinNow && !w.active) { w.rejoinNow = false; if (!w.fingerLead && strayWhere(w)) { if (startRejoin(w)) floater(w, 'Back over the crossing!', null, '#3c7a46'); } }
  if (w.rejoin) {
    const r = w.rejoin; r.t += dt;
    if (w.fingerLead) { cancelRejoin(w); return; } // you're steering: your call
    const p = followPath(r, w.opos, 0.55);
    if (!p) { w.rejoin = null; w.stray = strayWhere(w); if (w.stray) { w.rejoinFails = (w.rejoinFails || 0) + 1; w.rejoinRetry = w.rejoinFails >= 4 ? 25 : 2; } else w.rejoinFails = 0; return; }
    w.ownerGoto = p;
    // no headway for 3 s: whatever is in the way, mark the spot ahead as blocked, count it and plan again (the next
    // search goes round it; after a few it stops and just points). Never the same stuck path over and over.
    if (!r.chk) r.chk = { x: w.opos.x, z: w.opos.z, t: r.t };
    if (flat(w.opos, r.chk) > 0.35) r.chk = { x: w.opos.x, z: w.opos.z, t: r.t };
    else if (r.t - r.chk.t > 3) {
      const dx = p.x - w.opos.x, dz = p.z - w.opos.z, d = Math.hypot(dx, dz) || 1, k = Math.min(d, 1.1);
      navBlock(w.opos.x + dx / d * k, w.opos.z + dz / d * k, 0.6);
      w.rejoin = null; w.rejoinFails = (w.rejoinFails || 0) + 1;
      if (w.rejoinFails < 4) startRejoin(w); else w.rejoinRetry = 25;
      return;
    }
    if (r.t > 45) { w.rejoin = null; w.rejoinFails = (w.rejoinFails || 0) + 1; w.rejoinRetry = 2; } // got blocked somehow: look again
    return;
  }
  if (w.active) { w.strayT = 0; w.stray = null; return; } // a moment is steering; its own ending brings you back
  w.stray = strayWhere(w);
  if (!w.stray) { w.strayT = 0; w.strayPlan = null; w.strayCross = null; w.rejoinFails = 0; return; }
  // only time with your hands off counts, and not the first few seconds after you let go
  const handsOff = !w.fingerLead && !(w.leadTo && flat(w.leadTo, w.opos) > 0.4) && w.t - (w.touchT ?? -99) > 3;
  w.strayT = (w.strayT || 0) + (handsOff ? dt : 0);
  if (!handsOff && w.strayT > 1.3) w.strayT = 1.3; // keep the hint up while you steer, but no walk-back
  // just chose a street at a junction but ended up on its far side: a short hop over the junction, as soon as you let go
  const wait = w.stray === 'across' && w.t - (w.forkAt ?? -99) < 15 && w.world.nearJunction(w.opos.x, w.opos.z, 16) ? 0.5 : w.stray === 'lost' ? 10 : 7;
  if (w.strayT > 1.2 && (!w.strayPlan || w.t - w.strayPlan.at > 2.5)) planStray(w);
  if (w.strayT > wait && !(w.rejoinRetry > 0)) { if (startRejoin(w)) floater(w, 'This way, back to our route!', null, '#3c7a46'); }
}
// which crossing (or junction) the way back uses: the hint points at it and it glows
function planStray(w) {
  const pts = navPath(w.opos, laneGoal(w), { hint: laneHint(w) });
  w.strayPlan = { at: w.t }; w.strayTo = null; w.strayCross = null; w.strayPath = pts ? pts.map(p => V(p.x, 0, p.z)) : null;
  if (!pts || !pts.length) return;
  let a = w.opos;
  for (const p of pts) {
    const n = Math.max(1, Math.ceil(flat(a, p) / 0.5));
    for (let k = 1; k <= n; k++) {
      const x = a.x + (p.x - a.x) * k / n, z = a.z + (p.z - a.z) * k / n;
      if (w.world.nearestStreet(x, z, {}).d < ROAD_HW) {
        w.strayTo = V(x, 0, z);
        w.strayCross = w.world.crossings.find(c => { const dx = x - c.x, dz = z - c.z; return Math.abs(dx * c.ax + dz * c.az) < c.hw + 1.6 && Math.abs(dx * c.az - dz * c.ax) < c.hl; }) || { x, z, ax: 1, az: 0, hw: 2.5, paintHalf: 2.5, junction: true };
        return;
      }
    }
    a = p;
  }
  const L = pts[pts.length - 1]; w.strayTo = V(L.x, 0, L.z);
}
const _cm = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _cs = new THREE.Vector3(1, 1, 1), _cy = new THREE.Vector3(0, 1, 0);
function glowUpdate(w, dt) {
  const g = w.crossGlow, c = w.strayCross, on = !w.active && ((w.stray && w.strayT > 1.2) || w.rejoin);
  // chevrons along the way back (from just ahead of you, ~14 m), sliding toward where you need to go
  const ch = w.chevrons; let n = 0;
  const way = on ? (w.rejoin ? w.rejoin.pts.slice(w.rejoin.i) : w.strayPath) : null;
  if (way && way.length) {
    let a = w.opos, acc = 0; const step = 0.95, off = (w.t * 1.4) % step; let want = 1.1 + off;
    for (const p of way) {
      const L = flat(a, p), dx = (p.x - a.x) / (L || 1), dz = (p.z - a.z) / (L || 1);
      while (want <= acc + L && n < ch.instanceMatrix.count && acc + L > 0) {
        const k = want - acc, x = a.x + dx * k, z = a.z + dz * k;
        _cq.setFromAxisAngle(_cy, Math.atan2(dx, dz)); _cm.compose(_v.set(x, w.world.groundY(x, z) + 0.09, z), _cq, _cs); ch.setMatrixAt(n++, _cm);
        want += step; if (want > 15) break;
      }
      if (want > 15) break;
      acc += L; a = p;
    }
  }
  ch.count = n; ch.instanceMatrix.needsUpdate = true; ch.material.opacity = 0.65 + 0.25 * Math.sin(w.t * 5);
  if (!on || !c) { g.visible = false; g.material.opacity = 0; for (const p of w.pillars) p.visible = false; return; }
  g.visible = true; g.position.set(c.x, w.world.groundY(c.x, c.z) + 0.075, c.z);
  g.rotation.y = Math.atan2(c.ax, c.az); g.scale.set((c.paintHalf + 0.5) * 2, 1, (c.hw + 0.5) * 2);
  g.material.opacity = 0.38 + 0.22 * Math.sin(w.t * 4);
  // light pillars at both kerbs of the crossing: you can see where to go even from a low camera
  const nx = -c.az, nz = c.ax, L = (c.paintHalf || 2.8) + 0.4;
  w.pillars.forEach((p, i) => { const sg = i ? -1 : 1, x = c.x + nx * L * sg, z = c.z + nz * L * sg; p.visible = true; p.position.set(x, w.world.groundY(x, z), z); });
  w.pillars[0].material.opacity = 0.22 + 0.12 * Math.sin(w.t * 4);
}
// Leading with a finger toward somewhere you can't reach in a straight line (over a road away from a crossing): you
// walk there the legal way, over the nearest crossing, instead of grinding along the kerb.
function leadVia(w) {
  w.via = null;
  const to = w.leadTo;
  if (!to || w.ownerGoto || w.ownerHold || w.ownerSit || w.rejoin) { if (!to) w.leadPath = null; return; }
  if (footClear(w.opos, to, w.laneOK)) { w.leadPath = null; return; }
  let lp = w.leadPath;
  if (!lp || flat(lp.to, to) > 1.5 || w.t - lp.at > 1.5) {
    const pts = navPath(w.opos, (x, z) => Math.hypot(x - to.x, z - to.z) < 1.0, { hint: to, maxCells: 20000 });
    lp = w.leadPath = pts ? { to: to.clone(), at: w.t, pts: pts.map(p => V(p.x, 0, p.z)), i: 0 } : { to: to.clone(), at: w.t, pts: [], i: 0 };
  }
  const nx = followPath(lp, w.opos, 0.5);
  if (nx && lp.i < lp.pts.length - 1) w.via = nx;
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
  // trotting along, every so often a happy glance back up at you (dogs check in with their person)
  if (!ae && !w.ending && !w.offLeash && w.dspeed > 0.5 && !w.whiff) {
    w.glanceT = (w.glanceT ?? 3) - dt;
    if (w.glanceT < 0) { if (!w.look) { w.look = w.owner.head(_v); w.expr = 'happy'; w.wag = 1; } if (w.glanceT < -0.9) w.glanceT = 3.5 + Math.random() * 4; }
  }
  // standing still together: a nose around the nearby ground
  const still = !w.leadTo && w.ovel.length() < 0.1 && !ae && !w.ending && !w.whiff;
  w.idleT = still ? w.idleT + dt : 0;
  if (still && w.idleT > 1.8) {
    if (!w.idleSpot || w.idleT > w.idleSpot.until) { const a = w.oyaw + (Math.random() - 0.5) * 2.2, r = 0.8 + Math.random() * 0.6; w.idleSpot = { p: w.clampW(V(w.opos.x + Math.sin(a) * r, 0, w.opos.z + Math.cos(a) * r)), until: w.idleT + 3.5 + Math.random() * 2 }; }
    attract(w, w.idleSpot.p, 0.15, 0.1);
    if (flat(w.d3.anchor('nose', _v), w.idleSpot.p) < 0.35) { setAct(w, 'sniff'); w.expr = 'curious'; if ((w.res.noseFun || 0) < 5) { w.res.noseFun = (w.res.noseFun || 0) + dt * 0.4; w.res.fun += dt * 0.4; } }
  } else if (!still) w.idleSpot = null;
}

// ===================================================================== movement
function moveOwner(w, dt) {
  const nd = curNeeds(w), slow = (nd.energy < 12 ? 0.65 : w.tired ? 0.8 : 1) * (w.thirsty ? 0.9 : 1);
  let vx = 0, vz = 0;
  const goal = w.ownerGoto || (!w.ownerHold ? (w.via || w.leadTo) : null);
  if (goal && !w.ownerSit) {
    const dx = goal.x - w.opos.x, dz = goal.z - w.opos.z, d = Math.hypot(dx, dz);
    const sp = (w.hurry > 0 ? w.pace.walk * 1.7 : w.pace.walk) * slow * (w.ownerGoto ? 0.8 : 1);
    if (d > (w.ownerGoto ? 0.1 : 0.3)) { const s = w.fingerLead ? sp * Math.min(1, 0.55 + d * 0.5) : Math.min(sp, 0.45 + d * 1.2); vx = dx / d * s; vz = dz / d * s; }
    else if (!w.fingerLead && !w.ownerGoto && goal === w.leadTo) w.leadTo = null;
    // a dog sitting tight behind you slows you down
    if (w.tens > 0.6 && !w.ownerGoto) { const bx = w.dpos.x - w.opos.x, bz = w.dpos.z - w.opos.z; if (bx * vx + bz * vz < 0) { vx *= 0.55; vz *= 0.55; } }
  }
  // brace: you're holding the leash and not leading toward the dog
  const lt = w.leadTo;
  w.brace = w.fingerLead && !w.offLeash && (!lt || flat(lt, w.opos) < 0.9 || ((lt.x - w.opos.x) * (w.dpos.x - w.opos.x) + (lt.z - w.opos.z) * (w.dpos.z - w.opos.z)) / (flat(lt, w.opos) * flat(w.dpos, w.opos) + 1e-6) < 0.25);
  // a dog on the trail of something leads you to it (you go along unless you are steering or bracing)
  if (w.attr && w.attr.k > 0.3 && w.tens > 0.45 && !w.brace && !w.ownerHold && !w.ownerSit && !w.offLeash && !w.fingerLead) {
    const dx = w.dpos.x - w.opos.x, dz = w.dpos.z - w.opos.z, d = Math.hypot(dx, dz) || 1, s = w.attr.k * w.pace.walk * 1.2 * Math.min(1, (w.tens - 0.45) * 4);
    vx += dx / d * s; vz += dz / d * s;
  }
  // a pulling dog tows you along unless you brace
  if (w.strain > 0.2 && !w.brace && !w.ownerSit && !w.offLeash) { const dx = w.dpos.x - w.opos.x, dz = w.dpos.z - w.opos.z, d = Math.hypot(dx, dz) || 1, s = w.strain * (w.pullBoost ? 1.7 : 1.3) + w.yank * 1.5; vx += dx / d * s; vz += dz / d * s; }
  const k = Math.min(1, dt * 5);
  w.ovel.x += (vx - w.ovel.x) * k; w.ovel.z += (vz - w.ovel.z) * k;
  if (w.ownerSit) { w.opos.lerp(w.ownerSit.at, Math.min(1, dt * 4)); w.oyaw += angTo(w.oyaw, w.ownerSit.yaw) * Math.min(1, dt * 5); w.ovel.set(0, 0, 0); }
  else { w.opos.x += w.ovel.x * dt; w.opos.z += w.ovel.z * dt; if (!w.noClamp) w.clampW(w.opos); }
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
  if (!w.offLeash && !w.noClamp) w.clampW(w.dpos);
  // the leash: the collar can't get further from your hand than the leash allows
  w.strain = 0;
  if (!w.offLeash) {
    w.owner.hand(_h); collarPt(d3, _c);
    const L = w.leash.length * 0.97 + (w.leashSlack || 0), dy = _h.y - _c.y, R = Math.sqrt(Math.max(0.04, L * L - dy * dy));
    const cx = _c.x - _h.x, cz = _c.z - _h.z, cd = Math.hypot(cx, cz);
    if (cd > R) {
      const ex = cx / cd * (cd - R), ez = cz / cd * (cd - R);
      w.dpos.x -= ex; w.dpos.z -= ez;
      const vr = (w.dvel.x * cx + w.dvel.z * cz) / cd; if (vr > 0) { w.dvel.x -= cx / cd * vr; w.dvel.z -= cz / cd * vr; }
      const want = w.attr ? w.attr.k : w.hurry > 0 ? 0.4 : 0;
      w.strain = clamp(want * (0.5 + Math.min(1, (cd - R) * 6)), 0, 1);
      if (!w.noClamp) w.clampW(w.dpos); // the lead's pull never drags the dog out onto the road off a crossing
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
  o.pose = w.ownerSit && !w.ownerSit.stand ? 'sit' : w.brace && w.tens > 0.3 ? 'brace' : 'stand';
  o.lean = w.ownerSit ? 0 : w.strain > 0.3 && !w.brace ? 0.18 * w.strain : 0;
  o.leashArm = w.offLeash ? 0 : 1; o.leashTarget = collarPt(d3, _c).clone();
  if (o.pet > 0 && ((w.active && w.active.type === 'bench') || w.ending)) { o.pet = Math.max(0, o.pet - dt * 0.8); o.petTarget = dogHead(w, V()); } else if (!(w.active && w.active.type === 'bench')) o.pet = 0;
  o.update(dt, w.ownerSit ? 0 : Math.hypot(w.ovel.x, w.ovel.z));
  // the leash
  o.hand(w.hand);
  w.leash.mesh.visible = !w.offLeash;
  // the leash always runs from your real hand (you are always in shot) to the collar
  if (!w.offLeash) w.tens = w.leash.update(dt, w.hand, collarPt(d3, _c), gy);
  else w.tens = 0;
}

// ===================================================================== camera
// The camera: a 3/4 view from the road side (never through a garden, tree or wall), the dog always whole and in the
// clear middle of the screen; during moments it frames your dog together with whoever or whatever it is meeting.
// (loop 3: the top HUD (bar, Follow, counters) reaches ~300 px down a tall phone; a head under it is no framing)
const SAFE = () => ({ x0: W * 0.14, x1: W * 0.86, y0: 300, y1: H - 222 });
function camSubjects(w, e) {
  // -> { pts: [Vector3], kind: 'person'|'dog'|'thing'|'wide', yaw? }
  const out = [], add = (v, up = 0) => { if (v) out.push(v.clone().setY(v.y + up)); };
  let kind = 'thing', yaw = null;
  w.ownerStar = !!w.ending || !!(e && ((e.type === 'bench' && e.phase === 'rest') || (e.type === 'park' && (e.phase === 'enter' || e.phase === 'free' || e.phase === 'return'))));
  for (const o of w.items) if (!o.got && !o.lost) add(o.m.position, 0.1);
  // home: the front door (and its doorstep) with your dog racing up to it, a wider shot that ends the walk
  if (w.ending) { const d = w.world.places.home.door; add(d, 0.2); add(d, 1.6); return { pts: out, kind: 'thing', yaw: w.world.places.home.ry + 0.45, fixed: true, far: 7 }; }
  if (!e) return out.length ? { pts: out, kind } : null;
  switch (e.type) {
    case 'friend': if (e.k) { add(e.k.dpos, 0.05); add(e.k.d3 ? e.k.d3.anchor('head', V()) : null, 0.1); if (e.phase === 'chat' || e.phase === 'sniff') add(e.k.p.head(V()), w.autoWalk || CAMS[w.camMode].auto ? -0.45 : 0.7); kind = e.phase === 'approach' ? 'person' : 'dog'; } break; // (loop 3: the two dogs big, their walker from the chest down)
    case 'gift': if (e.npc) { add(e.npc.pos, 0); add(e.npc.p.head(V()), 0.2); kind = 'person'; } break;
    case 'find': case 'sniff': case 'water': case 'gross': case 'puddle': if (e.pos && !(e.type === 'sniff' && !e.prop && e.phase !== 'pop')) { add(e.pos, 0.05); if (e.type === 'water') add(e.pos, 0.25); }
      if (e.type === 'find' && e.spot && e.spot.visible) add(e.pos, 0.45 + (w.d3.height || 0.4) * 1.6); // the "?" pin over the spot
      if (e.type === 'water' && e.phase === 'go' && e.pos && flat(e.pos, w.dpos) > 2.5) kind = 'person'; // the bowl steers the view from afar (over the road too)
      break;
    case 'poop': {
      // framed from the first circling on (the spot, then where it lands behind the tail, then the poop as the dog steps
      // away); never a whip round to find it once you walk on: past 3 m it is left to the pointer
      const H = w.d3.height || 0.4;
      // (once you have walked on past it, it stays behind for good: no flapping back and forth at the 3 m line)
      if (e.poop) { if (flat(e.poop.position, w.dpos) > 3) e.camLeft = true; if (!e.camLeft) { add(e.poop.position, 0.05); add(e.poop.position, 0.05 + H * 0.5); } }
      else if (e.phase === 'squat') { const bx = -Math.sin(w.dyaw), bz = -Math.cos(w.dyaw); add(V(w.dpos.x + bx * (H * 1.2 + 0.1), w.dpos.y, w.dpos.z + bz * (H * 1.2 + 0.1)), 0.05); }
      else if (e.spot) add(e.spot, 0.05);
      break;
    }
    case 'pull': if (e.c) { add(e.c.position, 0.35); add(e.c.position, -0.05); add(e.c.position, 0.15); } break; // its whole body (tail up), not just its middle
    case 'bench': if (e.m) {
      // from the street, a little to the side: the bench, your knees and hands, and your dog curled at your feet
      add(e.m.position, 0.75); if (e.feet) add(e.feet, 0.05);
      // swing to the side the dog lies on, so your knees never sit between the lens and your dog
      const ry = e.m.rotation.y, fx = e.feet ? e.feet.x - e.m.position.x : 0, fz = e.feet ? e.feet.z - e.m.position.z : 0;
      const sd = Math.sin(ry + 0.6) * fx + Math.cos(ry + 0.6) * fz >= Math.sin(ry - 0.6) * fx + Math.cos(ry - 0.6) * fz ? 1 : -1;
      return { pts: out, kind: 'thing', yaw: ry + 1.0 * sd, fixed: true, far: 3.4 };
    } break;
    case 'fork': if (e.sign) {
      add(e.sign.position, 1.95); add(e.sign.position, 0.8); kind = 'person';
      // (loop 4: a set view from behind you both, looking into the junction: the signpost and the arrow painted down each
      // street all in frame, stepped back as far as that takes)
      if (e.arrows) {
        let mx = e.sign.position.x, mz = e.sign.position.z; for (const m of e.arrows) { add(m.position, 0); mx += m.position.x; mz += m.position.z; }
        mx /= e.arrows.length + 1; mz /= e.arrows.length + 1;
        if (e.camYaw == null) e.camYaw = Math.atan2(w.dpos.x - mx, w.dpos.z - mz);
        return { pts: out, kind, yaw: e.camYaw, fixed: true, far: 8 };
      }
    } break; // the arms of the signpost, low lens (kept clear of the top bar)
    case 'ambient':
      if (e.kind === 'wave' && e.who) { add(e.who.p.head(V()), 0.2); add(e.who.p.head(V()), -0.6); kind = 'person'; } // (their feet are behind the wall)
      else if (e.kind === 'cat' && e.c) { add(e.c.position, 0.35); add(e.c.position, -0.1); kind = 'person'; }
      else if ((e.kind === 'lamp' || e.kind === 'bird') && e.m) add(e.m.position, e.kind === 'lamp' ? 0.6 : 0.1);
      break;
    case 'park': {
      kind = 'wide';
      if (e.phase === 'ask' && e.field) { add(e.field, 0); add(e.field, 0.8); yaw = Math.atan2(w.dpos.x - e.field.x, w.dpos.z - e.field.z) + 0.5; return { pts: out, kind, yaw, far: 5.5 }; } // (far enough back that your dog's back never fills the screen)
      else if (e.phase === 'enter' && e.gate) { // through the gate together: you, your dog, the gate and the grass beyond, side-on
        add(e.gate, 0.4); add(e.field, 0); add(w.opos, 1.2); add(w.opos, 0.1);
        if (e.camYaw == null) { const a = Math.atan2(e.field.x - w.dpos.x, e.field.z - w.dpos.z), ox = w.opos.x - w.dpos.x, oz = w.opos.z - w.dpos.z; e.camYaw = a + Math.PI + ((Math.sin(a + 1.2) * ox + Math.cos(a + 1.2) * oz) > 0 ? 1.2 : -1.2); } // (the lens on the far side from you: you stand beyond your dog, in shot)
        yaw = e.camYaw;
        return { pts: out, kind, yaw, far: 4.5 }; // far enough back for the gate, the grass and you both
      }
      else if (e.pals && e.field && e.phase !== 'leave') {
        // the dog plus the nearest (or chased) pal; the view looks across the field from your side
        const b = e.ball;
        if (b && (b.state === 'flying' || b.state === 'ground')) add(b.state === 'flying' ? b.to : b.m.position, 0.05);
        else if (b && b.state === 'hand' && flat(w.opos, w.dpos) < 6) add(w.opos, 1.0);
        const tgt = e.chase || e.pals.reduce((bb, p) => (!bb || flat(p.n.dpos, w.dpos) < flat(bb.n.dpos, w.dpos) ? p : bb), null);
        if (tgt && flat(tgt.n.dpos, w.dpos) < 9 && !(b && b.state !== 'hand' && b.state !== 'mouth')) add(tgt.n.dpos, 0.1);
        yaw = Math.atan2(w.opos.x - e.field.x, w.opos.z - e.field.z);
      }
      break;
    }
  }
  // small things on the pavement (a dig spot, a puddle, a bowl, a smell): look from the open road side, down past the dog
  // onto the thing, never from over a garden fence
  // (the café's bowl used to be a set piece from the café door's side; the bowl was cut off or hidden while the dog
  // drank. It is now framed like any small thing under the nose: from the side, off the leash line.)
  // (small things on the pavement used to be shot side-on from the road; a portrait screen is narrow, so anything a few
  // steps ahead fell off its edge. They now get the over-the-shoulder framing in camera(): dog low, the thing above it.)
  return out.length || yaw != null ? { pts: out, kind, yaw } : null;
}
// STEADY CAMERA (Monti, 12/16: "certain things would pull it around and make it difficult to continue in a line"):
// walking, the lens is a fixed follow view behind and above you both, looking along the route. Only moments that want
// something from you (a tap, a choice, a thing to watch for) move it, easing in and back out; whiffs, sniffs, glances,
// lamp posts, birds and passers-by never do. Off the main path near a junction it pulls back a little to show the way.
// (loop 3: a lower lens, ~24 degrees, so the road ahead shows above your dog; off the path it pulls back to ~5-6 m at a
// still-low tilt, aimed between your dog and the crossing / the way back)
const STEADY = { off: 0.45, pitch: 0.42, k: 1.75, minD: 2.9, yawRate: 0.75, pitchRate: 0.35, zoomK: 0.8, zoomMax: 6, zoomP: 0.06, lead: 1.1, drop: 0.9, ff: 0.25, aimK: 2.5, minK: 0.8, maxP: 0.87, peek: 0.26 };
const MOMENT_YAW = 0.45; // how far (rad, ~26 degrees) a moment may turn the view from the steady walking view
// (loop 4: a thing you must tap or choose may take the view further round, so it is actually on screen: the poop once it
// is down, a waving neighbour, a puddle you are leading round, the signpost and both streets at a fork)
function momentBand(w, e) {
  if (!e) return MOMENT_YAW;
  if (e.type === 'fork' || e.type === 'puddle' || (e.type === 'ambient' && e.kind === 'wave')) return 1.1;
  if (e.type === 'poop' && e.poop && !e.got && !e.camLeft) return 1.1;
  return MOMENT_YAW;
}
// does this moment want the player (and so the lens)?
function interactive(w, e) {
  if (w.items.some(o => !o.got && !o.lost && o.landed)) return true; // something to tap up
  if (!e) return !!w.ending;
  // (loop 3: on the auto-walk a wave, a cat, a puddle on the way never take the lens: the steady view only peeks ~15
  // degrees toward a wave or a cat, and walks you round a puddle in the same shot. The bowl only once you are at it.)
  if (e.type === 'ambient') return !w.autoWalk && (e.kind === 'wave' || e.kind === 'cat');
  if (e.type === 'puddle' && w.autoWalk) return false;
  if (e.type === 'water' && e.pos && e.phase === 'go' && flat(e.pos, w.dpos) > 4.5) return false;
  if (e.type === 'poop' && e.camLeft) return false; // walked on past it: back to the steady view
  if (e.type === 'sniff') return !!(e.prop || e.phase === 'pop'); // only once there is something to see (a find pops up)
  return true; // friend, park, bench, gift, fork, find, poop, puddle, pull, gross, water
}
// the route's heading, smoothed over the stretch ahead (corners turn the view gently, before you reach them)
function routeHead(w) {
  let sx = 0, sz = 0;
  for (const a of [0, 2, 4, 6, 8, 10]) { const f = frameAt(w, w.prog + a); const k = a <= 4 ? 1 : 0.6; sx += f.tx * k; sz += f.tz * k; }
  return Math.atan2(sx, sz);
}
function steadyHead(w, dt) {
  // walked back to the loop: along that path; steering off the path yourself: the way you are walking (smoothed); else the route
  let head = null;
  const mv = Math.hypot(w.ovel.x, w.ovel.z);
  // (a short way back to the lane, a few steps after a moment, keeps the route's heading: no swing round and back)
  const rjLeft = w.rejoin && w.rejoin.pts ? w.rejoin.pts.slice(w.rejoin.i || 0).reduce((a2, p, i, arr) => a2 + (i ? flat(p, arr[i - 1]) : flat(p, w.opos)), 0) : 0;
  if (w.rejoin && w.rejoin.pts && w.rejoin.pts.length && rjLeft > 9) {
    const r = w.rejoin, P0 = r.pts[Math.min(r.i, r.pts.length - 1)]; let px = P0.x, pz = P0.z;
    if (flat(P0, w.opos) < 2.5 && r.pts[r.i + 1]) { px = r.pts[r.i + 1].x; pz = r.pts[r.i + 1].z; }
    if (Math.hypot(px - w.opos.x, pz - w.opos.z) > 0.6) head = Math.atan2(px - w.opos.x, pz - w.opos.z);
  } else if (w.steadyOff && !w.rejoin) { if (mv > 0.5) head = Math.atan2(w.ovel.x, w.ovel.z); }
  else head = routeHead(w);
  if (head != null) { const d = angTo(w.camHead, head); w.camHead += clamp(d * Math.min(1, dt * 1.2), -STEADY.yawRate * dt, STEADY.yawRate * dt); }
}
function camera(w, dt) {
  const rig = w.rig, mode = CAMS[w.camMode], e = w.active, cc = w.cam;
  if (mode.auto && !w.offLeash && !interactive(w, e) && !(e && w.ownerSit)) { steadyCam(w, dt); return; }
  if (w.steadyOn) { w.steadyOn = false; w.steadyOut = w.t; } // leaving the steady view for a moment: ease in
  w.evFraming = false; w.camTgt = null; (e || w).camNose = null;
  const recent = w.t - w.camUser < 4;
  const needView = w.t < (w.needViewUntil || 0); // the real visibility check says the dog is hidden: look again
  // heading: along the loop; a deliberate lead somewhere else turns the view
  const mv = Math.hypot(w.ovel.x, w.ovel.z) > 0.3;
  let head = null;
  if (w.prD < 9) { const f = frameAt(w, w.prog + 2); head = Math.atan2(f.tx, f.tz); }
  if (w.leadTo && (w.fingerLead || mv)) { const ly = Math.atan2(w.leadTo.x - w.opos.x, w.leadTo.z - w.opos.z); if (head == null || Math.abs(angTo(head, ly)) > 1.1) head = ly; }
  if (head == null && mv) head = Math.atan2(w.ovel.x, w.ovel.z);
  // being walked back to the loop (over a zebra crossing): the view looks the way you are going, along that path, from
  // behind your shoulder, so the crossing ahead is in shot (not the loop's own heading, side-on to where you walk)
  // (a short way back to the lane, a few steps after a moment, keeps the route's heading: no swing round and back)
  const rjLeft = w.rejoin && w.rejoin.pts ? w.rejoin.pts.slice(w.rejoin.i || 0).reduce((a2, p, i, arr) => a2 + (i ? flat(p, arr[i - 1]) : flat(p, w.opos)), 0) : 0;
  if (w.rejoin && w.rejoin.pts && w.rejoin.pts.length && rjLeft > 9) {
    const r = w.rejoin, P0 = r.pts[Math.min(r.i, r.pts.length - 1)]; let px = P0.x, pz = P0.z;
    if (flat(P0, w.opos) < 2.5 && r.pts[r.i + 1]) { px = r.pts[r.i + 1].x; pz = r.pts[r.i + 1].z; }
    if (Math.hypot(px - w.opos.x, pz - w.opos.z) > 0.6) head = Math.atan2(px - w.opos.x, pz - w.opos.z);
  }
  // (steady camera: a moment keeps the walking view's own heading, so the view it eases back to is where it already is)
  if (mode.auto && !w.offLeash) steadyHead(w, dt);
  else if (head != null && !w.offLeash) w.camHead += angTo(w.camHead, head) * Math.min(1, dt * 1.6);
  // the road side of the dog (open sky, no gardens): + when the dog walks the pavement the loop runs along
  const pr = frameAt(w, w.path.project(w.dpos.x, w.dpos.z, w.prog - 6, w.prog + 12).s), u = (w.dpos.x - pr.x) * pr.nx + (w.dpos.z - pr.z) * pr.nz;
  const roadSide = u >= 0 ? -1 : 1; // sign for a yaw offset that swings the lens over the road
  // stopped for a while: swing round to see your dog's face
  const idle = !mode.auto && !w.ending && !w.rejoin && !(w.stray && !e) && w.dspeed < 0.25 && Math.hypot(w.ovel.x, w.ovel.z) < 0.2 && (e ? w.ownerHold || w.ownerSit : w.idleT > 1.6) && mode.auto;
  w.faceK = clamp((w.faceK || 0) + (idle ? dt * 0.5 : -dt * 1.2), 0, 1);
  const H0 = w.d3.height || 0.4;
  // the dog's body points (whole dog must be in the clear part of the screen)
  const d3 = w.d3, chest = _CH.set(w.dpos.x, w.dpos.y + H0 * 0.75, w.dpos.z);
  const dogPts = w.camPts || (w.camPts = [V(), V(), V(), V()]);
  d3.anchor('head', dogPts[0]).y += H0 * 0.35; d3.anchor('nose', dogPts[1]); d3.anchor('tail', dogPts[2]); dogPts[3].copy(w.dpos);
  const safe = SAFE();
  if (w.items.some(o => !o.got && !o.lost)) safe.y1 = H - 300; // (a find to tap: well clear of the bottom panel)
  // DOG FIRST: every distance is scaled to the dog's own size. `base` is where the dog fills ~27% of the screen height
  // (a corgi puppy gets a lens a metre away, a retriever three); you are never framed, only glimpsed at the edge.
  const base = cc.distFor(dogPts, chest, rig.goal.yaw, clamp(rig.goal.pitch, 0.2, 1.1), DOG_FRAC, rig.camera.fov);
  w.camBase = base;
  (cc.focus || (cc.focus = V())).copy(chest);
  // you: your legs and the hand holding the leash share the frame with your dog (you are walking it, not watching it)
  const youPts = [];
  let T, yaw, pitch, dist, searched = false;
  // other dogs and people near the lens are solid to it
  const bodies = cc.bodies || (cc.bodies = []); bodies.length = 0;
  const addBody = (n) => { if (n.d3 && n.dpos && flat(n.dpos, w.dpos) < 14) { const h = n.d3.height || 0.4; bodies.push({ x: n.dpos.x, y: n.dpos.y + h * 0.6, z: n.dpos.z, r: (n.d3.length || 0.6) * 0.75 + 0.35 }); } if (n.p && n.pos && flat(n.pos, w.dpos) < 14) bodies.push({ x: n.pos.x, y: n.pos.y + 1.0, z: n.pos.z, r: 0.85 }); };
  for (const n of w.npcs.concat(w.passers)) addBody(n);
  if (e && e.pals) for (const p of e.pals) addBody(p.n);
  { const h = w.d3.height || 0.4; bodies.push({ x: w.dpos.x, y: w.dpos.y + h * 0.6, z: w.dpos.z, r: (w.d3.length || 0.6) * 0.6 + 0.3 }); }
  const sub = !recent || e ? camSubjects(w, e) : null;
  if (sub && (sub.pts.length || sub.yaw != null)) {
    // frame the dog with its subject(s)
    // near subjects are framed together with the dog; far ones only steer the view (over the dog's shoulder)
    const others = sub.pts.filter(p => flat(p, w.dpos) < (sub.far ? 30 : sub.kind === 'person' ? 13 : sub.kind === 'wide' ? 9 : 7.5));
    w.camTgt = others.length ? others.slice(0, 3) : null;
    let mx = 0, mz = 0, my = 0; for (const p of others) { mx += p.x; my += p.y; mz += p.z; }
    const n = others.length;
    // EVENT FRAMING (portrait screen): look over the dog's shoulder at what it is meeting, so the dog sits low in the frame
    // and the puddle / squirrel / pal / person stands above it, both whole. The lens sits on the side away from you (your
    // legs and the leash stay out of the way) and as high as still holds both; it drops lower only for far subjects.
    const evFrame = sub.yaw == null && !sub.fixed && sub.kind !== 'wide' && n > 0;
    if (evFrame) {
      const tx = mx / n, ty = my / n, tz = mz / n, sd = Math.hypot(tx - w.dpos.x, tz - w.dpos.z), key = e || w, fov = rig.camera.fov;
      const a = sd > 0.35 ? Math.atan2(tx - w.dpos.x, tz - w.dpos.z) : (key.evA ?? w.camHead);
      // follow the subject round smoothly; a big swing (a pal circling behind) re-aims at once
      // (a subject right under the nose, like a dig spot or a poop, barely steers: the dog circling it must not spin the view)
      if (key.evA == null) key.evA = a; else key.evA += angTo(key.evA, a) * Math.min(1, dt * 1.4 * clamp((sd - 0.4) / 1.6, 0, 1));
      const A = key.evA, rx = Math.cos(A), rz = -Math.sin(A), lat = (w.opos.x - w.dpos.x) * rx + (w.opos.z - w.dpos.z) * rz;
      // the lens goes to the side away from you (sticky: only swaps when you have clearly crossed over)
      if (key.evSide == null || (Math.abs(lat) > 0.5 && Math.sign(lat) !== key.evSide && w.t - (key.evSideT || -9) > 2)) { key.evSide = Math.abs(lat) > 0.15 ? Math.sign(lat) : roadSide; key.evSideT = w.t; }
      // further subjects need a straighter look down the line (the portrait frame is only ~26 degrees wide)
      const off = (sub.kind === 'person' ? 0.32 : sub.kind === 'dog' ? 0.38 : 0.28) * clamp(1.5 / Math.max(sd, 0.1), 0.35, 1.4);
      yaw = A + Math.PI + key.evSide * off + w.yawOff;
      // something right under the nose (a sniff, a poop, a dig spot, a bowl): look from the side, square to the lead, so
      // the leash never runs up the screen through your dog (the lens keeps off the you-dog line either way)
      if (sd < 1.3 && !w.offLeash && flat(w.opos, w.dpos) > 0.3) { key.camNose = Math.atan2(w.opos.x - w.dpos.x, w.opos.z - w.dpos.z); yaw = key.camNose + key.evSide * Math.PI / 2 + w.yawOff; }
      // aim between them; for a far subject aim nearer the dog (it stays low and whole, the subject sits up the frame)
      const kT = clamp(1.4 / Math.max(sd, 0.1), 0.25, 0.5);
      T = _T.set(chest.x + (tx - chest.x) * kT, Math.max(chest.y, chest.y + (ty - chest.y) * kT), chest.z + (tz - chest.z) * kT);
      const pts = dogPts.concat(others);
      // the dog may shrink to ~11% of the screen height to keep its subject in shot (8% for a whole standing person or a
      // far thing, who need the room), never smaller
      const dMinE = base * 0.9 * w.distK, dMaxE = Math.max(base * DOG_FRAC / (sub.kind === 'person' || sd > 4 ? 0.08 : 0.11), sub.kind === 'person' || sd > 4 ? 4.2 : 3.2) * Math.max(1, w.distK);
      // (loop 3, the auto-walk: a moment is a small turn of the walking view, so no look straight down on a poop either)
      const PITCH = (sub.kind === 'person' ? [0.5, 0.4, 0.3, 0.22] : sub.kind === 'dog' ? [0.72, 0.58, 0.44, 0.34, 0.26] : mode.auto ? [0.7, 0.55, 0.42, 0.32, 0.24] : [0.86, 0.7, 0.55, 0.42, 0.32, 0.24]).concat(w.t < (w.lowUntil || 0) ? [0.16] : []);
      const pn = w.pitch - CAMS[0].pitch; // your own tilt still counts
      const fitAt = (p) => cc.fit(pts, T, yaw0, p, dMinE, dMaxE, safe, fov);
      // try each tilt (high first) that holds both, find its clearest lens position around the line, and take the best:
      // a high lens under a tree crown or behind a hedge loses to a lower, clear one (no lens shoved up against a fence)
      let yaw0 = yaw, pk = null, tried = 0;
      const keepBV = key.bvYaw;
      const search = () => PITCH.forEach((p0, i) => {
        if ((tried >= 3 && pk && pk.sc > -1.5) || (pk && pk.sc > -0.35)) return; // (all high views blocked, e.g. under a crown: keep going lower)
        const p = clamp(p0 + pn, 0.2, 1.2), d = fitAt(p); if (d >= dMaxE * 0.99) return;
        tried++;
        key.bvYaw = keepBV;
        const bv = recent ? { yaw: yaw0, dist: d, sc: 0 } : bestView(w, T, pts, yaw0, p, dMinE, dMaxE, safe, key, EV_OFF);
        // sticky: the view only moves for a clearly better one (no hopping between near-equal framings)
        let sc = bv.sc - i * 0.1 + (key.evP != null && Math.abs(p - key.evP) < 0.01 ? 0.3 : 0) + (key.evYaw != null && Math.abs(angTo(key.evYaw, bv.yaw)) < 0.2 ? 0.3 : 0);
        camPos(T, bv.yaw, p, bv.dist, _ec);
        if (!lineClear(w, chest, _ec)) sc -= 1.5; // a real wall / hedge / trunk between the dog and the lens
        if (!pk || sc > pk.sc) pk = { p, d: bv.dist, yaw: bv.yaw, sc };
      });
      // already framing this moment and the current view still holds both, clear: keep it (no chasing a dog that circles
      // its poop or a squirrel that darts; the lens only moves when the shot breaks)
      if (key.evYaw != null && !recent && !needView) {
        const hy = rig.goal.yaw, young = w.t - (key.evYawT || -9) < 1.0; // a view just chosen is held a full second
        for (const p of [key.evP, ...PITCH.map(p0 => clamp(p0 + pn, 0.2, 1.2))]) {
          const d = cc.fit(pts, T, hy, p, dMinE, dMaxE, safe, fov); if (d >= dMaxE * 0.99) continue;
          camPos(T, hy, p, d, _ec); cc.gather(T);
          if (!lineClear(w, chest, _ec) || seeFrac(w, _ec, dogSee(w)) < 0.66) continue;
          if (!young && (cc.clear(T, _ec) < 0.95 || cc.crowd(_ec) > 0.3)) continue;
          if (key.camNose != null && Math.abs(Math.sin(angTo(hy, key.camNose))) < 0.6) continue; // drifted onto the lead line
          pk = { p, d: Math.min(d, dMaxE), yaw: hy, sc: 0.5 }; break;
        }
      }
      if (!pk) search();
      // every view around the line is cramped (a squirrel by a hedge-lined garden): look down from overhead instead
      if (!recent && !mode.auto && sub.kind === 'thing' && (!pk || pk.sc < -2.6)) for (const p of [1.1, 1.25]) {
        const d = fitAt(p); if (d >= dMaxE * 0.99) continue;
        key.bvYaw = keepBV; const bv = bestView(w, T, pts, yaw0, p, dMinE, dMaxE, safe, key, EV_OFF);
        camPos(T, bv.yaw, p, bv.dist, _ec); const sc = bv.sc - 0.5 - (lineClear(w, chest, _ec) ? 0 : 1.5);
        if (!pk || sc > pk.sc) pk = { p, d: bv.dist, yaw: bv.yaw, sc };
      }
      // nothing holds both because the eased heading lags a subject that moved (the dog stepped round its poop): re-aim now
      if (!pk && Math.abs(angTo(A, a)) > 0.12) { key.evA = a; yaw = yaw0 = a + Math.PI + key.evSide * off + w.yawOff; tried = 0; search(); }
      if (!pk) { // nothing holds both: the dog wins, from the clearest low view
        T.lerp(chest, 0.6); key.bvYaw = keepBV; // a mid tilt: clear of hedges, the dog whole, the subject at the top if it fits
        let p = clamp(0.62 + pn, 0.2, 1.2);
        for (const q of [p, 0.36, 0.16]) { camPos(T, yaw0, q, fitAt(q), _ec); if (lineClear(w, chest, _ec) && seeFrac(w, _ec, dogSee(w)) >= 0.66) { p = q; break; } } // (lower, to see in under leaves)
        const bv = recent ? { yaw: yaw0, dist: fitAt(p) } : bestView(w, T, pts, yaw0, p, dMinE, dMaxE, safe, key, EV_OFF);
        pk = { p, d: bv.dist, yaw: bv.yaw };
      }
      if (key.evYaw == null || Math.abs(angTo(key.evYaw, pk.yaw)) > 0.2) key.evYawT = w.t;
      key.bvYaw = pk.yaw; key.evYaw = pk.yaw;
      if (Math.abs(pk.p - (key.evP ?? -9)) > 0.01) { key.evP = pk.p; key.evPT = w.t; }
      pitch = pk.p; dist = pk.d; yaw = pk.yaw;
      if (w.dbgCam) w.evDbg = { A: +A.toFixed(2), y0: +yaw0.toFixed(2), y: +yaw.toFixed(2), p: pitch, d: +dist.toFixed(2), dMax: +dMaxE.toFixed(2), n, sd: +sd.toFixed(1), sc: pk.sc != null ? +pk.sc.toFixed(2) : null };
      searched = true;
      dist = Math.max(dist, base * (mode.auto ? 1.25 : 0.95) * Math.min(1, w.distK));
      // the dog not whole: first step back (keeps its subject in shot too), only then slide the aim onto the dog
      for (let i = 0; i < 8 && cc.outside(dogPts, T, yaw, pitch, dist, safe) > 0; i++) { if (i < 4 && dist < dMaxE) dist = Math.min(dMaxE, dist * 1.18); else T.lerp(chest, 0.4); }
      w.evFraming = true;
    } else {
    T = _T.copy(chest);
    if (n) { T.x = chest.x * 0.62 + mx / n * 0.38; T.z = chest.z * 0.62 + mz / n * 0.38; T.y = Math.max(chest.y, (chest.y * 0.62 + my / n * 0.38)); }
    pitch = sub.kind === 'wide' ? clamp(w.pitch - 0.08, 0.36, 0.7) : clamp(w.pitch, 0.3, 0.75) + (sub.kind === 'thing' ? 0.16 : 0.04);
    if (e && e.type === 'park' && e.phase === 'ask') pitch = 0.24; // (loop 3: low, looking out over the field you are asked about)
    if (sub.yaw != null) yaw = sub.yaw + (w.camMode ? (mode.yaw - CAMS[0].yaw) * 0.5 : 0) + w.yawOff;
    else {
      const all = sub.pts, an = all.length;
      let ax = 0, az = 0; for (const p of all) { ax += p.x; az += p.z; }
      const sx = an ? ax / an : w.dpos.x, sz = an ? az / an : w.dpos.z, sd = Math.hypot(sx - w.dpos.x, sz - w.dpos.z);
      const a = sd > 0.2 ? Math.atan2(sx - w.dpos.x, sz - w.dpos.z) : w.camHead;
      const off = sd > 3.4 ? clamp(0.6 - (sd - 3.4) * 0.06, 0.16, 0.5) : sub.kind === 'person' ? 1.15 : sub.kind === 'dog' ? 1.45 : sd > 2.2 ? 1.0 : 0.8;
      const key = e || w;
      if (key.camSide == null || (n && Math.abs(angTo(key.camA ?? a, a)) > 1.2)) {
        // pick the side with the clearer, road-side view (and stick with it for this moment)
        cc.gather(T);
        // ...and where you (holding the leash) stand beyond your dog, not in front of the lens
        const tryS = (s) => { const y = a + Math.PI + s * off, p = cc.pick(T, y, pitch, base * 1.2, { spread: 0, avoid: null }); const ox = w.opos.x - w.dpos.x, oz = w.opos.z - w.dpos.z, ol = Math.hypot(ox, oz) || 1; return p.dist + (s === roadSide ? 0.25 : 0) - (ox * Math.sin(y) + oz * Math.cos(y)) / ol * 0.6; };
        key.camSide = tryS(1) >= tryS(-1) ? 1 : -1; key.camA = a;
      }
      yaw = a + Math.PI + key.camSide * off + w.yawOff;
      if (!n && sd > 0.5) { const k = Math.min(0.6, sd * 0.2) / sd; T.x += (sx - w.dpos.x) * k; T.z += (sz - w.dpos.z) * k; }
    }
    const dMax = Math.max(8.5, base * 1.9 + 1.2) * (sub.kind === 'wide' ? 1.25 : 1) * Math.max(1, w.distK);
    const youIn = sub.kind !== 'wide' && !w.ownerStar ? youPts : [];
    if (sub.fixed) { // a set composition: the dog and the thing, from the open side; just far enough to hold both
      T.copy(chest).lerp(others[0] || chest, 0.45); T.y = Math.max(T.y, chest.y * 0.8);
      if (w.ending) pitch = 0.3; // home: low enough to see the front door and the roof over it
      else if (e && (e.type === 'water' || e.type === 'pull')) pitch = clamp(w.pitch - 0.14, 0.25, 0.6); // low: the café frontage behind the bowl, the critter under the leaves
      dist = cc.fit(dogPts.concat(others), T, yaw, pitch, base, base * (sub.far || 2.6) * Math.max(1, w.distK), safe, rig.camera.fov); searched = true;
      w.camFit = { base: +base.toFixed(2), fit: +dist.toFixed(2) };
    } else if (!recent) { const bv = bestView(w, T, dogPts.concat(others, youIn), yaw, pitch, base * (sub.kind === 'wide' ? 1.5 : 0.85) * w.distK, dMax, safe, e || w, sub.yaw != null && !needView ? [0, 0.3, -0.3] : BV_OFF); yaw = bv.yaw; dist = bv.dist; searched = true; }
    else dist = cc.fit(dogPts.concat(others, youIn), T, yaw, pitch, base * 0.85 * w.distK, dMax, safe, rig.camera.fov);
    if (dist >= dMax * 0.99 && youIn.length) dist = cc.fit(dogPts.concat(others), T, yaw, pitch, base * 0.85 * w.distK, dMax, safe, rig.camera.fov);
    // can't fit everyone: the dog wins (slide the aim toward it until it is whole in the shot)
    // (and hold the current distance: no pumping in and out as a pal or the ball drifts out of reach)
    if (dist >= dMax * 0.99) { T.lerp(chest, 0.7); dist = cc.fit(dogPts, T, yaw, pitch, clamp(rig.goal.dist, base * 0.85 * w.distK, dMax * 0.8), dMax, safe, rig.camera.fov); }
    // the dog never shrinks to a speck: past this distance the others are cropped (people below the waist) instead
    const dHi = sub.far ? base * sub.far : base * (DOG_FRAC / (sub.kind === 'wide' ? 0.14 : sub.fixed ? 0.1 : sub.kind === 'person' ? 0.15 : 0.19)) * Math.max(1, w.distK), dLo = base * 0.95 * Math.min(1, w.distK);
    if (dist > dHi) { T.lerp(chest, clamp((dist - dHi) / dist * 1.6, 0, 0.85)); dist = dHi; }
    if (dist < dLo) dist = dLo;
    // and whole: slide the aim toward the dog until all of it is inside the clear part of the screen
    for (let i = 0; i < 6 && cc.outside(dogPts, T, yaw, pitch, dist, safe) > 0; i++) T.lerp(chest, 0.4);
    }
  } else {
    w.camSide = null;
    const modeYaw = mode.yaw + (2.35 - mode.yaw) * ease(w.faceK);
    // which side of the walk the lens sits: over the road if it can, but never with you between it and your dog
    const ox = w.opos.x - w.dpos.x, oz = w.opos.z - w.dpos.z, ol = Math.hypot(ox, oz) || 1;
    const sideScore = (sd) => { const y = w.camHead + Math.PI + sd * modeYaw; return (sd === roadSide ? 0.3 : 0) - (ox * Math.sin(y) + oz * Math.cos(y)) / ol * Math.min(1, ol); };
    if (w.followSide == null) w.followSide = roadSide;
    if (sideScore(-w.followSide) > sideScore(w.followSide) + 0.45 && w.t - (w.followSwapT || -9) > 2.5) { w.followSide = -w.followSide; w.followSwapT = w.t; }
    yaw = w.camHead + Math.PI + w.followSide * modeYaw + w.yawOff;
    pitch = w.pitch - 0.12 * ease(w.faceK);
    T = _T.copy(chest);
    // aim between your dog and your leash hand (a little more on the dog), leading slightly into the walk
    // lead a little into the walk (scaled to the dog: a puppy's frame is only a metre wide)
    if (!w.offLeash) { const lk = clamp(H0 / 0.5, 0.3, 1); T.x += (Math.sin(w.camHead) * 0.3 + w.dvel.x * 0.12) * lk; T.z += (Math.cos(w.camHead) * 0.3 + w.dvel.z * 0.12) * lk; }
    dist = Math.max(base * mode.k * w.distK * (1 - 0.15 * ease(w.faceK)), cc.fit(dogPts.concat(youPts), T, yaw, pitch, base * 0.5 * w.distK, Math.max(base * 3.2, 7) * Math.max(1, w.distK), safe, rig.camera.fov));
    // never straight up your dog's tail: keep at least a 3/4 view of it
    if (!recent && w.dspeed > 0.3) { const o = angTo(w.dyaw + Math.PI, yaw); if (Math.abs(o) < 0.6) yaw += (o >= 0 ? 1 : -1) * (0.6 - Math.abs(o)); }
    // standing together (a sniff, a poop, a chat): look for the best clear view with both of you in it
    if (!recent && (w.faceK > 0.2 || needView)) { const bv = bestView(w, T, dogPts.concat(youPts), yaw, pitch, base * 0.5 * w.distK, Math.max(base * 3.2, 7), safe, w); yaw = bv.yaw; dist = Math.max(dist * 0.8, bv.dist); searched = true; }
  }
  // STEADY: a moment is a small turn of the walking view, never a different camera. The lens stays within ~35 degrees of
  // where the steady view sits (same side of the walk), steps back to hold both if it must, and so eases back out in a
  // second when the moment ends (Monti 12/16: big swings in and out of every moment read as "pulled around").
  // (set pieces keep their own composition: the park field, the bench, the front door at home)
  const clampM = mode.auto && !w.offLeash && !(sub && (sub.fixed || sub.kind === 'wide')) && !w.ending && !recent;
  const MB = momentBand(w, e);
  if (clampM) {
    if (w.steadySide == null) w.steadySide = roadSide;
    const ref = w.camHead + Math.PI + w.steadySide * STEADY.off + w.yawOff, dd = angTo(ref, yaw);
    if (Math.abs(dd) > MB) {
      yaw = ref + Math.sign(dd) * MB;
      const fp = dogPts.concat(w.camTgt || []);
      const dMx = Math.max(dist * 1.7, base * 3.2);
      dist = Math.max(dist, cc.fit(fp, T, yaw, pitch, dist, dMx, safe, rig.camera.fov));
      for (let i = 0; i < 6 && cc.outside(dogPts, T, yaw, pitch, dist, safe) > 0; i++) T.lerp(chest, 0.4);
      searched = true;
    }
    w.momentRef = ref;
  } else w.momentRef = null;
  if (w.shake > 0 && !ui.reduceMotion) { T.x += (Math.random() - 0.5) * w.shake * 0.08; T.z += (Math.random() - 0.5) * w.shake * 0.08; }
  // clearance: swing to the nearest clear viewpoint (only a little while the player is steering the camera)
  cc.gather(T);
  const pk = cc.pick(T, yaw, pitch, dist, { spread: recent || searched ? 0 : 1.3, avoid: w.opos, prev: w.camPick ?? null });
  if (sub && (sub.fixed || w.evFraming)) pk.dist = Math.max(pk.dist, dist * 0.97); // set pieces and moments keep their framing (the ray guard still stops real blockers)
  w.camDbg = { want: +yaw.toFixed(2), got: +pk.yaw.toFixed(2), off: pk.off, dist: +pk.dist.toFixed(2), sub: sub ? sub.kind + ':' + sub.pts.length : null, head: +w.camHead.toFixed(2) };
  w.camPick = pk.off; yaw = pk.yaw; dist = pk.dist;
  if (w.momentRef != null) {
    const dd = angTo(w.momentRef, yaw);
    if (Math.abs(dd) > MB) {
      // the pick wanted further round (a blocker): the clear yaw inside the band nearest to it, a person or hedge never
      // between the lens and your dog; else the band's edge
      const ch = _CHm.set(w.dpos.x, w.dpos.y + H0 * 0.7, w.dpos.z); let best = null;
      for (const f of [1, 0.66, 0.33, 0, -0.33, -0.66, -1]) {
        const y2 = w.momentRef + Math.sign(dd) * MB * f; camPos(T, y2, pitch, dist, _ec);
        if (_ec.y > w.world.groundY(_ec.x, _ec.z) + 0.3 && lineClear(w, ch, _ec) && !personAt(w, _ec) && !personBetween(w, ch, _ec)) { best = y2; break; }
      }
      yaw = best ?? w.momentRef + Math.sign(dd) * MB;
    }
  }
  // (a moment whose framing broke swings round briskly, so the subject is not off screen for a whole second)
  // (steady camera: moments ease in gently too, never a whip; a moment just begun eases in slower still)
  const easeIn = w.t - (w.steadyOut ?? -9) < 1.5;
  const kk = Math.min(1, dt * (easeIn ? 1.8 : 2.6));
  // never a cut: the view turns at most ~2.4 rad/s (about 2.3 degrees a frame), a little faster only to catch a dog
  // that has bolted out of the frame; your own orbiting is never slowed
  // (no faster whip for a moment re-aiming right round: 2.4 rad/s at most, unless the dog itself is leaving the frame)
  const capY = recent ? 99 : dt * (w.t < (w.dogLostUntil || 0) ? 2.2 : easeIn ? 1.1 : 1.5), capP = recent ? 99 : dt * 0.7;
  // the swing itself must not sweep the lens through you (a giant leg wiping across the screen): if the short way round
  // passes you, go the long way if that is clear, else cut straight to the new view
  let dY = angTo(rig.goal.yaw, yaw);
  if (!recent && w.swingPlan && w.t - w.swingPlan.t < 3 && Math.abs(angTo(w.swingPlan.yaw, yaw)) < 0.5 && Math.abs(dY) > 0.08) { if (Math.sign(dY) !== w.swingPlan.dir) dY -= Math.sign(dY) * 2 * Math.PI; } // keep going the long way
  else w.swingPlan = null;
  if (!recent && !w.swingPlan && Math.abs(dY) > 0.9 && !w.offLeash && !w.ownerStar) { // (a short swing past you: your body steps out of the way for it, see ownerFadeUpdate)
    const through = (d) => { for (let k = 1; k <= 5; k++) { camPos(rig.goal.target, rig.goal.yaw + d * k / 6, rig.goal.pitch, rig.goal.dist, _sw); if (ownerBlocks(w, _sw)) return true; } return false; };
    if (through(dY)) {
      const alt = dY - Math.sign(dY) * 2 * Math.PI;
      if (Math.abs(alt) < 3.6 && !through(alt)) { w.swingPlan = { yaw, dir: Math.sign(alt), t: w.t }; dY = alt; if (w.dbgG) w.dbgG.push('long'); }
      // (both ways round pass you: sweep the short way; your body steps aside for it (only the leash arm stays, no
      // see-through giant) and is back a second after. A hard cut at the start of every moment read worse.)
      else { w.sweepHideUntil = w.t + Math.abs(dY) / 2.4 + 0.3; if (w.dbgG) w.dbgG.push('sweep'); }
    }
  }
  rig.goal.yaw += clamp(dY * kk, -capY, capY);
  // (loop 3, the auto-walk: a moment never looks steeper than ~50 degrees nor comes in closer than ~1.2 dog-distances,
  // and its distance eases at walking pace: no dive in and pump back out)
  const autoM = mode.auto && !w.offLeash && !recent && !(sub && sub.fixed) && !w.ending;
  if (autoM) { pitch = Math.min(pitch, STEADY.maxP); dist = Math.max(dist, base * 1.2); }
  rig.goal.pitch += clamp((clamp(pitch, 0.06, 1.3) - rig.goal.pitch) * kk, -capP, capP);
  if (autoM) rig.goal.dist += clamp((clamp(dist, 0.5, 22) - rig.goal.dist) * Math.min(1, dt * 2), -dt * 1.2, dt * 1.2);
  else rig.goal.dist += (clamp(dist, 0.5, 22) - rig.goal.dist) * Math.min(1, dt * (dist < rig.goal.dist ? 6 : 2.5));
  const g = rig.goal.target, kt = Math.min(1, dt * 10);
  g.x += (T.x - g.x) * kt; g.y += (T.y - g.y) * kt; g.z += (T.z - g.z) * kt;
  leashFadeUpdate(w, dt);
}
// the leash right in front of the lens (your hand close by) thins to a see-through ribbon instead of a red wall
function leashFadeUpdate(w, dt) {
  const rig = w.rig;
  if (!w.offLeash) {
    // (distance from the lens to the lead itself: hand to collar, as the line it roughly runs along)
    const cp2 = rig.camera.position, a = w.hand, b = collarPt(w.d3, _lc), abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const tl = clamp(((cp2.x - a.x) * abx + (cp2.y - a.y) * aby + (cp2.z - a.z) * abz) / (abx * abx + aby * aby + abz * abz || 1), 0, 1);
    const hd = Math.hypot(a.x + abx * tl - cp2.x, a.y + aby * tl - cp2.y, a.z + abz * tl - cp2.z), lf = clamp((hd - 0.3) / 0.35, 0, 1);
    // (loop 3: no see-through ghost of a lead standing up the middle of the picture: solid, or gone while it is right at
    // the lens; the lead from a hidden hand simply comes in from the edge of the screen)
    w.leashFade = (w.leashFade ?? 1) + (lf - (w.leashFade ?? 1)) * Math.min(1, dt * 6);
    const lm = w.leash.mesh.material, see = w.leashFade < 0.98;
    if (lm.transparent !== see) { lm.transparent = see; lm.depthWrite = !see; lm.needsUpdate = true; }
    lm.opacity = see ? w.leashFade : 1;
    w.leash.mesh.visible = w.leashFade > 0.06;
  }
}
function steadyCam(w, dt) {
  const ST = w.steadyTune ? Object.assign({}, STEADY, w.steadyTune) : STEADY;
  const rig = w.rig, cc = w.cam, H0 = w.d3.height || 0.4, recent = w.t - w.camUser < 4 || w.snapping;
  w.evFraming = false; w.camTgt = null; w.faceK = 0; w.swingPlan = null;
  if (!w.steadyOn) { w.steadyOn = true; w.steadyIn = w.t; }
  // off the main path: steering away from the lane yourself, being walked back, or across the road / off the loop
  const pr = w.path.project(w.opos.x, w.opos.z, w.prog - 12, w.prog + 25), f = frameAt(w, pr.s), u = (w.opos.x - f.x) * f.nx + (w.opos.z - f.z) * f.nz;
  // (loop 3: smoothed. A corner, a puddle dodge or the dog tugging you a step aside never flips the view: off the lane
  // only once you have been off it for over a second, back on after most of one. The auto-walk itself is never 'off'.)
  const offRaw = pr.d > 9 || Math.abs(u - WALK_U) > 2.2;
  w.offLaneK = clamp((w.offLaneK || 0) + (offRaw ? dt / 1.2 : -dt / 0.8), 0, 1);
  if (w.offLaneK >= 1) w.offLaneOn = true; else if (w.offLaneK <= 0) w.offLaneOn = false;
  const offLane = !!w.offLaneOn && !(w.autoWalk && !w.rejoin);
  w.steadyOff = !!(w.freeRoam || w.rejoin || w.stray || offLane);
  steadyHead(w, dt);
  // which side the lens sits: the road side of your pavement (open sky, no gardens); sticky, only on the lane
  if (w.steadySide == null) w.steadySide = -1;
  // (loop 3: ...and never your side of the dog: the lens looks past your dog with you beyond it, so you and the lead from
  // your hand are in the picture the natural way round, never a body or a pillar of lead right at the lens)
  const Rx = Math.cos(w.camHead), Rz = -Math.sin(w.camHead), oLat = (w.opos.x - w.dpos.x) * Rx + (w.opos.z - w.dpos.z) * Rz;
  if (ST.ownerSide && Math.abs(oLat) > 0.35) { const sd = oLat > 0 ? 1 : -1; if (sd !== w.steadySide && w.t - (w.steadySideT ?? -9) > 5) { w.steadySide = sd; w.steadySideT = w.t; } }
  else if (!ST.ownerSide && !w.steadyOff && pr.d < 9) { const sd = u >= 0 ? -1 : 1; if (sd !== w.steadySide && w.t - (w.steadySideT ?? -9) > 4) { w.steadySide = sd; w.steadySideT = w.t; } }
  // near a junction while off the main path: pull back and up a little so the crossings and your way back show
  const nearJ = w.world.nearJunction(w.opos.x, w.opos.z, 16) || w.world.nearJunction(w.dpos.x, w.dpos.z, 16);
  const zoomWant = w.steadyOff && (nearJ || w.rejoin) ? 1 : 0;
  w.steadyZoom = (w.steadyZoom || 0) + clamp(zoomWant - (w.steadyZoom || 0), -dt * 0.6, dt * 0.6);
  const zk = ease(clamp(w.steadyZoom, 0, 1));
  // a constant distance for this dog (its size never changes on a walk)
  const chest = _CH.set(w.dpos.x, w.dpos.y + H0 * 0.7, w.dpos.z);
  if (!w.steadyBase) {
    const dogPts = [V(), V(), V(), V()]; w.d3.anchor('head', dogPts[0]).y += H0 * 0.35; w.d3.anchor('nose', dogPts[1]); w.d3.anchor('tail', dogPts[2]); dogPts[3].copy(w.dpos);
    w.steadyBase = cc.distFor(dogPts, chest, rig.goal.yaw, STEADY.pitch, DOG_FRAC, rig.camera.fov);
  }
  w.camBase = w.steadyBase;
  (cc.focus || (cc.focus = V())).copy(chest);
  // a wave from a window, a cat on a wall: the walking view only peeks toward them (~15 degrees at most), never a new shot
  const ev = w.active; let peekW = 0;
  const pv = ev && ev.type === 'ambient' ? (ev.kind === 'wave' && ev.who ? ev.who.pos : ev.kind === 'cat' && ev.c ? ev.c.position : null) : null;
  if (pv && flat(pv, w.dpos) < 14) { const pk = ev.kind === 'wave' ? 0.6 : ST.peek; peekW = clamp(angTo(w.camHead, Math.atan2(pv.x - w.dpos.x, pv.z - w.dpos.z)) * (ev.kind === 'wave' ? 0.6 : 0.35), -pk, pk); } // (loop 4: a wave you can wave back to turns the view enough to show them)
  w.steadyPeek = (w.steadyPeek || 0) + clamp(peekW - (w.steadyPeek || 0), -dt * 0.25, dt * 0.25);
  const yaw = w.camHead + Math.PI + w.steadySide * (ST.flip ? -1 : 1) * ST.off + w.yawOff + w.steadyPeek;
  const pitch = clamp(w.pitch - CAMS[0].pitch + ST.pitch + (w.steadyLift || 0) + ST.zoomP * zk, 0.12, 1.3);
  const d0 = Math.max(w.steadyBase * ST.k, ST.minD) * w.distK;
  const dist = clamp(d0 + Math.max(0, Math.min(d0 * (1 + ST.zoomK), ST.zoomMax) - d0) * zk, 0.8, 14);
  w.steadyDist = dist;
  // aim: the dog, led a little into the walk (along the view's heading, not the dog's twitchy steps)
  // (loop 3: the dog's own position low-passed, so its trot, sniffs and leash tugs never wobble the whole view)
  // (carried along at the dog's smoothed walking velocity, so a steady walk has no lag and turning a corner no swing)
  const A = w.steadyAim || (w.steadyAim = V().copy(chest)), Vs = w.steadyVel || (w.steadyVel = V());
  if (recent || A.distanceTo(chest) > 3) { A.copy(chest); Vs.set(0, 0, 0); }
  else {
    const kv = Math.min(1, dt * 1.5); Vs.x += (w.dvel.x - Vs.x) * kv; Vs.z += (w.dvel.z - Vs.z) * kv;
    A.x += Vs.x * dt; A.z += Vs.z * dt; A.lerp(chest, Math.min(1, dt * ST.aimK)); A.y = chest.y;
  }
  const lk = clamp(H0 / 0.5, 0.3, 1), T = _T.copy(A);
  // (led well into the walk: the road ahead shows above your dog, who sits in the lower third)
  // (loop 3: led along the view's own line, so your dog sits in the middle of the picture, low, with the way ahead above)
  const lk2 = clamp(lk, 0.85, 1), ly = yaw + Math.PI; T.x += Math.sin(ly) * ST.lead * lk2; T.z += Math.cos(ly) * ST.lead * lk2; T.y -= H0 * ST.drop;
  T.x += Vs.x * ST.ff; T.z += Vs.z * ST.ff; // (the rig eases after the aim: aim that much ahead, so a walking dog sits where a standing one does)
  // pulled back off the path: the aim slides toward where you are heading back to (the crossing, the way back)
  if (zk > 0.01) {
    const r = w.rejoin, P = r && r.pts && r.pts.length ? r.pts[Math.min((r.i || 0) + 1, r.pts.length - 1)] : null;
    if (P) { const dx = P.x - A.x, dz = P.z - A.z, L = Math.hypot(dx, dz), m = Math.min(L, 3.5) * 0.3 * zk / (L || 1); T.x += dx * m; T.z += dz * m; }
  }
  // (loop 4: your dog's whole body stays inside the safe area, walking or being walked back: if the led / slid aim would
  // put any of it past an edge, the aim eases back toward the dog just enough; quick to rescue, slow to let go)
  {
    const dp = w.steadyPts || (w.steadyPts = [V(), V(), V(), V()]);
    w.d3.anchor('head', dp[0]).y += H0 * 0.35; w.d3.anchor('nose', dp[1]); w.d3.anchor('tail', dp[2]); dp[3].copy(w.dpos);
    const sf = SAFE(), dd2 = dist * (w.steadyDolly ?? 1);
    let need = 0; const T0 = _T2.copy(T);
    // (checked from where the view is going and from where it is now: the lens is still turning toward it)
    const gy = rig.goal.yaw, gp = rig.goal.pitch, gd = rig.goal.dist;
    for (const f of [0, 0.2, 0.4, 0.6, 0.8, 1]) { T0.copy(T).lerp(chest, f); need = f; if (cc.outside(dp, T0, yaw, pitch, dd2, sf) <= 0 && cc.outside(dp, T0, gy, gp, gd, sf) <= 0) break; }
    const cur = w.steadyRescue || 0;
    w.steadyRescue = recent ? need : cur + clamp(need - cur, -dt * 0.4, dt * 6);
    if (w.steadyRescue > 0.001) T.lerp(chest, w.steadyRescue);
  }
  // a hedge, wall, trunk or person between the lens and the dog: rise over it at once (checked ahead, 5 times a second,
  // from where the view is heading), and settle back slowly once clear. Never a swing round it.
  if (w.t - (w._sbT ?? -9) > 0.2 || recent) {
    w._sbT = w.t; let want = 0.7, dk = 0.5;
    const p0 = clamp(w.pitch - CAMS[0].pitch + ST.pitch + ST.zoomP * zk, 0.12, 1.3);
    // (the same tests the hard guard makes: meshes, tree crowns, hedges and gardens, people; so it never has to shove
    // the lens in at the last moment. Rising first, then also stepping in a little, both eased)
    // (loop 3: only a small rise and step in, never a dive: leaves, crowns and hedges between the lens and the dog are cut
    // away by the see-through instead (seeThroughUpdate), so the lens itself needs only to stay out of solid things)
    const ok = (C) => C.y > w.world.groundY(C.x, C.z) + 0.3 && !personAt(w, C) && !overGarden(w, C) && !inCrown(w, C);
    want = 0.3; dk = 1;
    search: for (const f of [1, 0.9, ST.minK]) for (const lift of [0, 0.1, 0.2, 0.3]) {
      camPos(T, yaw, Math.min(1.3, p0 + lift), dist * f, _ec);
      if (ok(_ec)) { want = lift; dk = f; break search; }
    }
    w.steadyLiftWant = Math.max(want, w.t - (w.steadyLiftT ?? -9) < 0.6 ? (w.steadyLift || 0) : 0);
    w.steadyDollyWant = dk;
  }
  { const cur = w.steadyLift || 0, wl = w.steadyLiftWant || 0; w.steadyLift = cur + clamp(wl - cur, -dt * 0.2, dt * 1.6); }
  { const cur = w.steadyDolly ?? 1, wl = w.steadyDollyWant ?? 1; w.steadyDolly = cur + clamp(wl - cur, -dt * 0.9, dt * 0.25); }
  w.camDbg = { steady: true, want: +yaw.toFixed(2), head: +w.camHead.toFixed(2), off: w.steadyOff, zoom: +zk.toFixed(2), lift: +(w.steadyLift || 0).toFixed(2), dist: +dist.toFixed(2), peek: +(w.steadyPeek || 0).toFixed(2) };
  // ease the rig there: gentle, rate-capped (coming back from a moment eases out the same way)
  const back = w.t - w.steadyIn < 2.5; // just back from a moment: a slower, softer return
  // (back from a moment the view is at most ~35 degrees off: a short blend, a second or so)
  const capY = recent ? 99 : dt * (back ? 0.75 : 0.9), capP = recent ? 99 : dt * (w.steadyLiftWant > (w.steadyLift || 0) + 0.05 ? 1.6 : STEADY.pitchRate);
  const kk = Math.min(1, dt * (back ? 2.0 : 2.2));
  rig.goal.yaw += clamp(angTo(rig.goal.yaw, yaw) * kk, -capY, capY);
  rig.goal.pitch += clamp((pitch - rig.goal.pitch) * kk, -capP, capP);
  const dist2 = dist * (w.steadyDolly ?? 1), din = dist2 < rig.goal.dist - 0.05 && (w.steadyDollyWant ?? 1) < 1;
  rig.goal.dist += clamp((dist2 - rig.goal.dist) * Math.min(1, dt * (din ? 3 : 1.2)), -dt * (din ? 2.2 : 0.8), dt * 0.8);
  // (the lead runs along the view's line as the lens is now, not as it will be: turning a corner the lens pivots about
  // your dog, which stays put on screen, instead of the dog sweeping across it)
  const lyNow = rig.goal.yaw + Math.PI, lyW = yaw + Math.PI, ldk = ST.lead * lk2;
  T.x += (Math.sin(lyNow) - Math.sin(lyW)) * ldk; T.z += (Math.cos(lyNow) - Math.cos(lyW)) * ldk;
  const g = rig.goal.target, kt = Math.min(1, dt * 4);
  g.x += (T.x - g.x) * kt; g.y += (T.y - g.y) * kt; g.z += (T.z - g.z) * kt;
  leashFadeUpdate(w, dt);
}
// is a lens at C inside a tree's crown (the leaves would fill the screen even with the cutout)?
function inCrown(w, C) {
  for (const tr of w.world.trees) {
    if (Math.abs(tr.x - C.x) > 4 || Math.abs(tr.z - C.z) > 4) continue;
    const s2 = tr.s, cy = (tr.y ?? 0) + (tr.kind === 1 ? 2.4 : 2.75) * s2, R = (tr.kind === 1 ? 1.35 : 1.75) * s2 + 0.3;
    if (Math.hypot(C.x - tr.x, C.y - cy, C.z - tr.z) < R) return true;
  }
  return false;
}
// ---- what the lens can actually see ----
// your body: the world boxes of its parts (arms, legs, coat, head), refreshed once a frame
const _ob = new THREE.Box3(), _lc = new THREE.Vector3(), _oc = new THREE.Vector3();
function ownerBoxes(w) {
  if (w._obT === w.t && w._ob) return w._ob;
  const out = w._ob || (w._ob = []); out.length = 0;
  w.owner.root.updateMatrixWorld();
  // (each part's own box corners, carried into the world: an arm swung forward stays a slim arm, not a fat world box)
  w.owner.root.traverse(o => { if (o.isMesh && o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox; for (let k = 0; k < 8; k++) out.push(new THREE.Vector3(k & 1 ? bb.max.x : bb.min.x, k & 2 ? bb.max.y : bb.min.y, k & 4 ? bb.max.z : bb.min.z).applyMatrix4(o.matrixWorld)); } });
  w._obT = w.t; return out;
}
// share of the screen your body covers (0..1) seen from `cam` (any camera: the real one, or a candidate view): each
// part's box is projected and rasterised onto a coarse grid, so arms and legs count but the gaps between them don't
const OC_GX = 18, OC_GY = 40, _ocGrid = new Uint8Array(OC_GX * OC_GY);
function ownerCover(w, cam) {
  cam.updateMatrixWorld(); if (cam.matrixWorldInverse) cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  const bx = ownerBoxes(w); _ocGrid.fill(0); let n = 0;
  for (let b = 0; b < bx.length; b += 8) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, behind = 0;
    for (let k = 0; k < 8; k++) {
      _oc.copy(bx[b + k]).project(cam);
      if (_oc.z > 1 || _oc.z < -1) { behind++; continue; }
      const x = (_oc.x + 1) / 2, y = (1 - _oc.y) / 2; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (behind) { if (behind < 8 && cam.position.distanceTo(bx[b]) < 1.2) return 1; continue; } // a part straddling the lens: it fills the screen
    const gx0 = Math.max(0, Math.floor(x0 * OC_GX)), gx1 = Math.min(OC_GX - 1, Math.floor(x1 * OC_GX)), gy0 = Math.max(0, Math.floor(y0 * OC_GY)), gy1 = Math.min(OC_GY - 1, Math.floor(y1 * OC_GY));
    for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) { const k = gy * OC_GX + gx; if (!_ocGrid[k]) { _ocGrid[k] = 1; n++; } }
  }
  return n / (OC_GX * OC_GY);
}
const _ocCam = new THREE.PerspectiveCamera(55, W / H, 0.08, 100);
function ownerCoverAt(w, T, C) { const r = w.rig.camera; if (_ocCam.fov !== r.fov) { _ocCam.fov = r.fov; _ocCam.updateProjectionMatrix(); } _ocCam.position.copy(C); _ocCam.lookAt(T); return ownerCover(w, _ocCam); }
// the dog's body points a view must see (head, chest, rump/tail) and the cheap check of how many it does: the camera
// brain's model of houses, garden walls, hedges, tree crowns and trunks and lamps (gathered round the aim)
function dogSee(w) { const H0 = w.d3.height || 0.4, a = w._dsee || (w._dsee = [V(), V(), V()]); w.d3.anchor('head', a[0]); a[1].set(w.dpos.x, w.dpos.y + H0 * 0.6, w.dpos.z); w.d3.anchor('tail', a[2]); a[2].y = Math.max(a[2].y, w.dpos.y + H0 * 0.4); return a; }
function seeFrac(w, C, pts) { if (!pts || !pts.length) return 1; let k = 0; for (const p of pts) if (w.cam.clear(p, C) > 0.97) k++; return k / pts.length; }
// ...and the real thing: rays against every visible mesh in the town (props, flower beds, people, other dogs too).
// Other dogs count by their simple hit shapes: a ray at a skinned body bends every triangle first, tens of ms each.
function viewBlockers(w) {
  if (w._vb && w.t - w._vbT < 0.5) return w._vb;
  const out = [], skip = new Set([w.d3.root, w.owner.root, w.leash.mesh]);
  const visit = (o) => {
    if (skip.has(o)) return;
    if (o.material === proxyMaterial()) { out.push(o); return; } // (never drawn, so before the next line)
    if (!o.visible) return;
    if ((o.isMesh || o.isInstancedMesh) && !o.isSkinnedMesh) { const m = o.material; if (m && !Array.isArray(m) && !m.transparent && m.side !== THREE.BackSide && m.colorWrite !== false && m.fog !== false) out.push(o); }
    for (const c of o.children) visit(c);
  };
  visit(w.world.scene);
  w._vb = out; w._vbT = w.t; return out;
}
const _vr = new THREE.Raycaster(), _vd = new THREE.Vector3();
function rayFrac(w, C, pts) {
  if (!pts || !pts.length) return 1; const bl = viewBlockers(w); let k = 0;
  for (const p of pts) { _vd.copy(C).sub(p); const L = _vd.length(); if (!(L > 0.1)) { k++; continue; } _vd.divideScalar(L); _vr.set(p, _vd); _vr.near = 0.06; _vr.far = L - 0.05; if (!_vr.intersectObjects(bl, false).length) k++; }
  return k / pts.length;
}
// Score a ring of viewpoints around the nominal one and take the best: everyone in shot (dog, you, the subject),
// nothing in the way, not crammed in a tree, you not blocking your dog, never straight up its tail; sticky.
const BV_OFF = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.75, -1.75, 2.1, -2.1];
const _bc = new THREE.Vector3(), _nsb = {};
const EV_OFF = [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.25, -1.25]; // event framing: stay near the over-the-shoulder line
function bestView(w, T, pts, yaw0, pitch, dMin, dMax, safe, key, ring = BV_OFF) {
  const cc = w.cam, fov = w.rig.camera.fov; cc.gather(T);
  const cands = [];
  const offs = key.bvYaw != null && Math.abs(angTo(yaw0, key.bvYaw)) <= ring[ring.length - 1] + 0.01 ? ring.concat([angTo(yaw0, key.bvYaw)]) : ring;
  for (const o of offs) {
    const yaw = yaw0 + o, d = cc.fit(pts, T, yaw, pitch, dMin, dMax, safe, fov), ok = d < dMax * 0.99;
    camPos(T, yaw, pitch, d, _bc);
    const clr = Math.min(cc.clear(T, _bc), cc.clear(cc.focus || T, _bc));
    let sc = -Math.abs(o) * 0.22 - (ok ? d * 0.04 : 0.5 + 0.45 * cc.outside(pts, T, yaw, pitch, d, safe)) - (1 - clr) * 2.2 - cc.crowd(_bc);
    // you between the lens and your dog
    const ax = T.x - _bc.x, az = T.z - _bc.z, L2 = ax * ax + az * az || 1, bx = w.opos.x - _bc.x, bz = w.opos.z - _bc.z, k = (bx * ax + bz * az) / L2;
    // (in a moment you turn see-through when you block the view, so you only count against a lens right at your head)
    const evR = ring === EV_OFF;
    if (k > 0.05 && k < 0.95 && Math.abs(bx * az - bz * ax) / Math.sqrt(L2) < 0.5) sc -= evR ? 0.3 : 0.9;
    { const od = Math.hypot(bx, bz), R = evR ? 1.3 : 2.4; if (od < R && _bc.y - w.opos.y < 2.4) sc -= (evR ? 1.5 : 1.2) * (R - od); }
    // nor anyone else (a gift-giver, a neighbour) standing in front of the lens
    for (const b of cc.bodies || []) if (b.r >= 0.85) { const px = b.x - _bc.x, pz = b.z - _bc.z, kb = (px * ax + pz * az) / L2; if (kb > 0.02 && kb < 0.92 && Math.abs(px * az - pz * ax) / Math.sqrt(L2) < 0.55) sc -= 0.9; }
    if (!w.offLeash && !evR) sc -= clamp((Math.hypot(ax, az) - Math.hypot(bx, bz)) * 0.45, 0, 0.7); // you looming nearer the lens than your dog
    if (Math.abs(angTo(w.dyaw + Math.PI, yaw)) < 0.5) sc -= 0.45;
    // moments: the lens stays over the street (pavement, road) or the park, never out over a garden, behind its fence
    if (ring === EV_OFF && w.world.nearestStreet(_bc.x, _bc.z, _nsb).d > PAVE_HW + 0.6 && !w.world.inPark(_bc.x, _bc.z)) sc -= 0.9;
    if (key.bvYaw != null && Math.abs(angTo(key.bvYaw, yaw)) < 0.05) sc += 0.35; // sticky: only move for a clearly better view
    // can it actually SEE your dog (head, chest, rump) and the thing it is meeting? hedges, crowns and walls in the way
    // of the dog itself (not just of the aim point) sink a view; under 60% of the dog visible is no view at all
    const dv = seeFrac(w, _bc, dogSee(w)), tv = seeFrac(w, _bc, w.camTgt);
    sc -= (1 - dv) * 3 + (dv < 0.6 ? 2 : 0) + (1 - tv) * 1.2;
    // your own body filling the frame (measured from this very view, arms and legs and all)
    if (!w.offLeash && !w.ownerStar) sc -= Math.max(0, ownerCoverAt(w, T, _bc) - 0.14) * 4;
    // something right under the nose: stay well off the leash line (never looking along the lead, either way)
    if (key.camNose != null) sc -= 2.5 * Math.max(0, 0.94 - Math.abs(Math.sin(angTo(yaw, key.camNose))));
    // a view the real check (rays against every mesh) found blocked a moment ago
    if (key.badYaws) for (const b of key.badYaws) if (w.t - b.t < 3 && Math.abs(angTo(b.yaw, yaw)) < 0.3) sc -= 2;
    cands.push({ sc, yaw, dist: d, ok, x: _bc.x, y: _bc.y, z: _bc.z });
    if (w.dbgBV) w.dbgBV.push([o, +sc.toFixed(2), +d.toFixed(1), ok, +clr.toFixed(2), dv, tv]);
  }
  // the best few by that score are checked for real, against every mesh in the town (props, flower beds, people too)
  cands.sort((a, b) => b.sc - a.sc);
  let best = cands[0];
  for (let i = 0; i < Math.min(3, cands.length); i++) {
    const c = cands[i]; _bc.set(c.x, c.y, c.z);
    if (rayFrac(w, _bc, dogSee(w)) >= 0.66 && rayFrac(w, _bc, w.camTgt) >= 0.5) { best = c; break; }
  }
  key.bvYaw = best.yaw;
  return best;
}
// settle the follow camera on its real framing at once (no swoop through your legs)
export function camSnap(w) { w.snapping = true; for (let i = 0; i < 4; i++) { camera(w, 0.5); if (w.camDbg) w.rig.goal.dist = w.camDbg.dist; w.rig.snap(); camGuard(w); } w.snapping = false; }
// after the rig moved this frame: nothing may sit between the lens and the dog
function camGuard(w) {
  if (w.disposed || !w.cam) return;
  const rig = w.rig, st = rig.state;
  // never a broken lens: a NaN anywhere (a degenerate fit, a zero-length leash...) snaps back to a sane view of the dog
  if (!(Number.isFinite(st.yaw) && Number.isFinite(st.pitch) && Number.isFinite(st.dist) && Number.isFinite(st.target.x + st.target.y + st.target.z))) {
    rig.goal.target.copy(w.dpos).setY(w.dpos.y + (w.d3.height || 0.4) * 0.75); rig.goal.yaw = Number.isFinite(w.camHead) ? w.camHead + Math.PI - 1.1 : 0; rig.goal.pitch = 0.5; rig.goal.dist = Number.isFinite(w.camBase) ? w.camBase : 2; rig.snap();
  }
  // the dog never leaves the frame: if it bolts (a squirrel!) faster than the lens eases, slide the aim onto it at once
  if (w.d3 && !w.done) {
    const H0 = w.d3.height || 0.4;
    _keep.set(w.dpos.x, w.dpos.y + H0 * 0.75, w.dpos.z);
    rig.camera.updateMatrixWorld();
    const p = gfx.toLogical(_keep, _kp);
    // (while a moment is framed the dog sits low with its subject above it: only rescue it once it leaves the clear area)
    // (loop 3: the steady view has its own box, around its own composition (dog low, road above): it only steps in when
    // the dog really leaves the picture, never every few frames as it trots in the lower third)
    const sOn = w.steadyOn && !w.evFraming;
    const x0 = W * (sOn ? 0.05 : w.evFraming ? 0.12 : 0.2), x1 = W * (sOn ? 0.95 : w.evFraming ? 0.88 : 0.8), y0 = sOn ? 170 : w.evFraming ? 200 : 260, y1 = sOn ? H - 200 : w.evFraming ? H - 218 : H - 300;
    let over = p.behind ? 999 : Math.max(x0 - p.x, p.x - x1, y0 - p.y, p.y - y1);
    // ...and its whole body (head, rump, paws), not just its chest: no paws under the bottom panel, no nose off the edge
    if (!p.behind && w.evFraming) {
      const bx0 = W * 0.03, bx1 = W * 0.97, by0 = 200, by1 = H - 222, pts = dogSee(w);
      for (const q of [pts[0], pts[2], _kq.copy(w.dpos)]) { const s2 = gfx.toLogical(q, _kp2); if (!s2.behind) over = Math.max(over, bx0 - s2.x, s2.x - bx1, by0 - s2.y, s2.y - by1); }
    }
    if (over > 0) {
      // (eased: a bolting dog is caught over a few frames, never in one jump of the whole view)
      const k = p.behind ? 0.5 : clamp(over / 120, 0.08, 0.32);
      st.target.lerp(_keep, k); rig.goal.target.lerp(_keep, Math.min(1, k * 2)); rig.update(0);
      w.dogLostUntil = w.t + 0.6; if (w.dbgG) w.dbgG.push('rescue' + k.toFixed(2));
    }
  }
  _pre.copy(rig.camera.position);
  // (loop 3: the steady view is never shoved in by a crown, hedge or trunk between it and the dog: those are cut away by
  // the see-through. The guard only keeps the lens out of the ground, out of a crown, out of a body, over gardens)
  // (the same for a moment on the auto-walk: it is a turn of the walking view, so it does not dive either)
  const steadyG = CAMS[w.camMode].auto && !w.offLeash && !w.ending && !(w.t - w.camUser < 4);
  w.cam.guard(rig.camera, st.target, w.world.groundY, undefined, steadyG ? { noPull: true } : null);
  if (steadyG) steadyClamp(w);
  // the guard shoved the lens right up against the dog (a hedge or a crown in the way): a giant furry wall is no view.
  // Lift it over the blocker, or swing round it, at the normal distance instead.
  if (w.d3 && !w.done) {
    const H0 = w.d3.height || 0.4; _keep.set(w.dpos.x, w.dpos.y + H0 * 0.7, w.dpos.z);
    const near = Math.max(0.8, (w.camBase || 1.5) * 0.6), now = rig.camera.position.distanceTo(_keep);
    if (steadyG) { /* (nothing: see above) */ }
    else if (now < near && _pre.distanceTo(_keep) > now * 1.4 && w.steadyOn) { steadyLiftUp(w); }
    else if (now < near && _pre.distanceTo(_keep) > now * 1.4) {
      let found = false;
      for (const [dy, dp] of LIFTS) {
        camPos(st.target, st.yaw + dy, Math.min(1.4, st.pitch + dp), st.dist, _oc2);
        if (_oc2.y < w.world.groundY(_oc2.x, _oc2.z) + 0.35 || w.cam.clear(_keep, _oc2) < 0.98 || w.cam.crowd(_oc2) > 0.3 || !lineClear(w, _keep, _oc2)) continue;
        easeTo(w, st.yaw + dy, Math.min(1.4, st.pitch + dp)); found = true; break;
      }
      // nothing over the top (your dog is under a tree's crown): get down low and look in under the leaves
      if (!found) for (const dy of LOW_YAWS) for (const p of [0.18, 0.1]) {
        if (found) break;
        camPos(st.target, st.yaw + dy, p, Math.max(st.dist, (w.camBase || 1.5) * 1.1), _oc2);
        if (_oc2.y < w.world.groundY(_oc2.x, _oc2.z) + 0.22 || w.cam.clear(_keep, _oc2) < 0.98 || !lineClear(w, _keep, _oc2)) continue;
        easeTo(w, st.yaw + dy, p); w.lowUntil = w.t + 2; found = true;
      }
    }
  }
  if (!steadyG) occlusionGuard(w);
  personGuard(w);
  if (steadyG) steadyClamp(w);
  viewWatch(w);
  ownerFadeUpdate(w);
  seeThroughUpdate(w);
}
// SEE-THROUGH (loop 3): leaves, crowns, trunks, lamp posts, hedges and walls between the lens and your dog are cut away
// (a soft dithered tube along the line of sight, and anything right at the lens) instead of the lens diving in front of
// them. Ground, streets and anything at your dog's own end of the line stay. Patched into the town's own materials.
const _stU = { uCam: { value: new THREE.Vector3() }, uDog: { value: new THREE.Vector3() }, uGy: { value: new THREE.Vector2() }, uOn: { value: 0 } };
function seeThroughInstall(w) {
  if (w._stDone) return; w._stDone = true;
  const mats = new Set();
  w.world.scene.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && o.material && !Array.isArray(o.material) && o.material.vertexColors && !o.material.transparent && (o.material.isMeshStandardMaterial || o.material.isMeshBasicMaterial) && o.material.depthWrite !== false && o.material.fog !== false) mats.add(o.material); });
  for (const m of mats) {
    if (m.userData.seeThrough) continue; m.userData.seeThrough = true;
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      if (prev) prev(sh, r);
      Object.assign(sh.uniforms, _stU);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSeeWP;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvSeeWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSeeWP;\nuniform vec3 uCam; uniform vec3 uDog; uniform vec2 uGy; uniform float uOn;')
        .replace('void main() {', `void main() {
  if (uOn > 0.5) {
    vec3 ab = uDog - uCam; float L = length(ab); vec3 dir = ab / max(L, 1e-3);
    vec3 rel = vSeeWP - uCam; float t = dot(rel, dir); float k = clamp(t / max(L, 1e-3), 0.0, 1.0);
    float gy = mix(uGy.x, uGy.y, k) + 0.15;
    if (vSeeWP.y > gy) {
      float r = length(rel - dir * t), R = mix(1.05, 0.42, k);
      float cut = 0.0;
      if (t > 0.0 && t < L - 0.55) cut = 1.0 - smoothstep(R * 0.75, R, r);
      cut = max(cut, 1.0 - smoothstep(1.1, 1.5, length(rel)));
      float dith = mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0);
      if (cut > 0.99 || (cut > 0.35 && dith < 0.5)) discard;
    }
  }`);
    };
    m.customProgramCacheKey = () => 'seeThrough1';
    m.needsUpdate = true;
  }
}
function seeThroughUpdate(w) {
  if (w.disposed || !w.d3) return;
  seeThroughInstall(w);
  const C = w.rig.camera.position, H0 = w.d3.height || 0.4;
  _stU.uCam.value.copy(C); _stU.uDog.value.set(w.dpos.x, w.dpos.y + H0 * 0.6, w.dpos.z);
  _stU.uGy.value.set(w.world.groundY(C.x, C.z), w.dpos.y); _stU.uOn.value = w.noSeeThrough ? 0 : 1;
}
// the steady view never dives: at least ~0.8 of its own distance from its aim, never steeper than ~50 degrees
function steadyClamp(w) {
  const cam = w.rig.camera, T = w.rig.state.target, C = cam.position, sd = w.steadyOn ? Math.min(w.steadyDist || w.rig.goal.dist, w.rig.goal.dist) : Math.min(w.rig.goal.dist, w.rig.state.dist); // (of where the rig is heading now: a zoom out eases, never a jump)
  const dx = C.x - T.x, dy = C.y - T.y, dz = C.z - T.z, L = Math.hypot(dx, dy, dz) || 1e-3, h = Math.hypot(dx, dz);
  let p = Math.atan2(dy, h), d = L; const yaw = Math.atan2(dx, dz);
  const dMin = sd * STEADY.minK, pMax = STEADY.maxP;
  if (d >= dMin - 1e-3 && p <= pMax + 1e-3) return;
  if (w.dbgG) w.dbgG.push('sclamp');
  d = Math.max(d, dMin); p = Math.min(p, pMax);
  camPos(T, yaw, p, d, C);
  const gy = w.world.groundY(C.x, C.z) + 0.3; if (C.y < gy) C.y = gy;
  cam.lookAt(T); cam.updateMatrixWorld();
}
// a guard found a clear view: the rig heads there over ~0.3 s (goal set, the lens itself steps a bounded amount now)
function easeTo(w, yaw, pitch) {
  if (w.dbgG) w.dbgG.push('ease');
  const rig = w.rig, st = rig.state, key = w.active || w;
  if (w.momentRef != null && !w.steadyOn) { const MB = momentBand(w, w.active), dd = angTo(w.momentRef, yaw); if (Math.abs(dd) > MB) yaw = w.momentRef + Math.sign(dd) * MB; } // (a guard dodging a blocker stays inside the moment's band too)
  (key.badYaws || (key.badYaws = [])).push({ yaw: st.yaw, t: w.t }); if (key.badYaws.length > 8) key.badYaws.shift();
  // (the goal moves only as far as the lens does: the rig must not then rush the rest of the way in a few frames)
  const dy = clamp(angTo(st.yaw, yaw), -0.1, 0.1), dp = clamp(pitch - st.pitch, -0.06, 0.06);
  st.yaw += dy; st.pitch += dp; rig.goal.yaw = st.yaw; rig.goal.pitch = st.pitch;
  key.evYaw = null; key.bvYaw = null; w.needViewUntil = w.t + 0.6; // the moment's framing looks again, steering clear of the blocked yaw
  rig.update(0); rig.camera.updateMatrixWorld();
}
// every 0.2 s: can the lens really see the dog (rays against every mesh)? hidden for a third of a second: look again
function viewWatch(w) {
  if (w.done || w.disposed) return;
  if (w.t - (w._vwT ?? -9) < 0.2) return;
  const dt = Math.min(0.5, w.t - (w._vwT ?? w.t)); w._vwT = w.t;
  const cam = w.rig.camera; cam.updateMatrixWorld();
  w.dogVisR = rayFrac(w, cam.position, dogSee(w));
  w.hidT = w.dogVisR < 0.6 ? (w.hidT || 0) + dt : 0;
  if (w.hidT > 0.3) {
    const key = w.active || w; (key.badYaws || (key.badYaws = [])).push({ yaw: w.rig.state.yaw, t: w.t }); if (key.badYaws.length > 8) key.badYaws.shift();
    key.evYaw = null; key.bvYaw = null; w.needViewUntil = w.t + 1.2; w.hidT = 0;
  }
}
// you: solid, unless your body would fill the screen or you stand between the lens and your dog. Then you are hidden
// (quickly, completely: a giant see-through ghost is worse than no legs at all); the view search avoids both anyway.
function ownerFadeUpdate(w) {
  const dt = clamp(w.t - (w._ofT ?? w.t), 0, 0.2); w._ofT = w.t;
  const cam = w.rig.camera, cp = cam.position, o = w.owner;
  // what the view wants: hide your body when it stands between the lens and your dog, sits right at the lens, or would
  // fill a big part of the screen. With hysteresis (hide over 30% of the screen, show again only under 10%) and held for
  // at least a second either way, so you never blink in and out
  let want = false;
  if (!w.ownerStar && !w.ending) {
    if (ownerBlocks(w, cp) || w.t < (w.sweepHideUntil || 0)) want = true;
    else {
      w.ownerCover = ownerCover(w, cam); // (all of your body's parts, shown or not)
      // (the steady walking view keeps you in it, legs at the top edge, unless you'd really fill the screen)
      const hi = w.steadyOn ? 0.3 : 0.3, lo = w.steadyOn ? 0.18 : 0.1; // (loop 3: no big back of a coat filling the walking view either)
      want = w.ownerHidden ? w.ownerCover > lo : w.ownerCover > hi;
    }
  }
  if (want !== !!w.ownerHidden && w.t - (w.ownerHideT ?? -9) > (want ? 0.25 : 1.0)) { w.ownerHidden = want; w.ownerHideT = w.t; }
  else if (want && !w.ownerHidden && w.t - (w.ownerHideT ?? -9) <= 0.25) { w.ownerHidden = true; w.ownerHideT = w.t; } // (hiding is never delayed)
  // hidden: your body goes at once (no see-through ghost), but the arm holding the leash stays, so the lead never rises
  // out of thin air; only when that hand is right at the lens does it go too (the lead fades near the lens anyway)
  if (w.ownerHidden) {
    w.ownerFade = 0; o.fade(1); o.armOnly(true);
    const hd = w.hand ? cp.distanceTo(w.hand) : 9;
    // ...but a lone arm over your dog or over what it is meeting (a poop, a cat) is worse than a lead from the edge: then
    // the arm goes too and the lead fades a little instead
    let over = false;
    if (w.hand) {
      cam.updateMatrixWorld(); const hs = gfx.toLogical(w.hand, _kp2);
      if (!hs.behind) {
        const near = (v) => { const q = gfx.toLogical(v, _kp3); return !q.behind && Math.hypot(q.x - hs.x, q.y - hs.y) < 120; };
        over = near(_kq.set(w.dpos.x, w.dpos.y + (w.d3.height || 0.4) * 0.6, w.dpos.z)) || (w.camTgt || []).some(near);
        // (an arm reads as yours only when it comes in from the edge of the screen; a hand floating in the middle goes too)
        const m = 70; if (hs.x > m && hs.x < W - m && hs.y > m && hs.y < H - m) over = true;
        // (loop 3: nor a sleeve hanging down from the top edge, under the HUD: the lead alone comes in from there)
        if (hs.y < 330) over = true;
      }
    }
    o.root.visible = hd > 0.55 && !over; w.armHidden = !o.root.visible;
  } else {
    o.armOnly(false); o.root.visible = true; w.armHidden = false;
    w.ownerFade = clamp((w.ownerFade == null ? 1 : w.ownerFade) + dt * 5, 0, 1); // back in over 0.2 s (only when small on screen)
    o.fade(w.ownerFade);
  }
}
const _kq = new THREE.Vector3(), _kp2 = { x: 0, y: 0, behind: false }, _kp3 = { x: 0, y: 0, behind: false };
const _CH2 = new THREE.Vector3(), _sw = new THREE.Vector3();
// would you (your body) stand right in the way from a lens at C: between it and your dog, or right up against it?
function ownerBlocks(w, C) {
  const H0 = w.d3.height || 0.4, cx = w.dpos.x, cy = w.dpos.y + H0 * 0.6, cz = w.dpos.z;
  const ax = cx - C.x, az = cz - C.z, L2 = ax * ax + az * az || 1, bx = w.opos.x - C.x, bz = w.opos.z - C.z;
  const k = (bx * ax + bz * az) / L2, off = Math.abs(bx * az - bz * ax) / Math.sqrt(L2), ly = C.y + (cy - C.y) * k - w.opos.y;
  if (k > 0.04 && k < 0.92 && off < 0.45 && ly < 1.75) return true;
  return Math.hypot(bx, bz) < 1.0 && C.y - w.opos.y < 2.1;
}
// Last line of defence against a lens buried in a hedge, bench, trunk or wall (a full-screen wash of one colour): cast a
// ray from the dog to the lens against the real solid meshes and pull the lens in front of the first thing it meets.
const _ray = new THREE.Raycaster(), _od = new THREE.Vector3(), _of = new THREE.Vector3();
function solidsOf(w) {
  if (w._solids && w.t - w._solidsT < 0.75) return w._solids;
  const out = [];
  const visit = (o) => {
    if (!o.visible || o.name === 'dog3d' || o.userData.noCam) return;
    if (o.isMesh && !o.isSkinnedMesh) { const m = o.material; if (m && !Array.isArray(m) && !m.transparent && m.depthWrite !== false && m.colorWrite !== false) out.push(o); }
    for (const c of o.children) visit(c);
  };
  visit(w.world.scene);
  w._solids = out; w._solidsT = w.t;
  return out;
}
const _ec = new THREE.Vector3(), _oc2 = new THREE.Vector3(), _lr = new THREE.Raycaster(), _ld = new THREE.Vector3();
// is the straight line from a to b free of real solid meshes (walls, hedges, trunks, benches)?
function lineClear(w, a, b) {
  _ld.copy(b).sub(a); const L = _ld.length(); if (!(L > 0.05)) return true;
  _ld.divideScalar(L); _lr.set(a, _ld); _lr.near = Math.min(0.2, L * 0.3); _lr.far = L; // (not the skin of a hedge the dog brushes against)
  return _lr.intersectObjects(solidsOf(w), false).length === 0;
}
export function occlusionGuard(w) {
  const cam = w.rig.camera, H0 = w.d3.height || 0.4;
  _of.set(w.dpos.x, w.dpos.y + H0 * 0.7, w.dpos.z);
  _od.copy(cam.position).sub(_of); const L = _od.length();
  if (!(L > 0.2) || !Number.isFinite(L)) return;
  _od.divideScalar(L);
  _ray.set(_of, _od); _ray.near = 0.2; _ray.far = L + cam.near * 2; // (a hedge the dog brushes against, right at its chest, hides nothing)
  const hits = _ray.intersectObjects(solidsOf(w), false);
  if (!hits.length) return;
  // first try lifting the lens up and over the blocker (looking down on your dog beats a lens shoved against its back)
  const st = w.rig.state, tgt = st.target;
  if (w.steadyOn) steadyLiftUp(w); // the steady view never swings round a blocker: it rises over it (and steps in meanwhile)
  else
  // ...or swinging round it (while the lens eases between two views it can pass behind a hedge for a moment)
  for (const [dy, dp] of LIFTS) {
    const p = Math.min(1.4, st.pitch + dp);
    camPos(tgt, st.yaw + dy, p, st.dist, _oc2);
    if (_oc2.y < w.world.groundY(_oc2.x, _oc2.z) + 0.35) continue;
    if (lineClear(w, _of, _oc2) && lineClear(w, tgt, _oc2)) {
      // head there smoothly; if the lens is still blocked on the way this frame, it steps in front of the blocker below
      easeTo(w, st.yaw + dy, p);
      _od.copy(cam.position).sub(_of); const L2 = _od.length(); _od.divideScalar(L2); _ray.set(_of, _od); _ray.far = L2 + cam.near * 2;
      if (!_ray.intersectObjects(solidsOf(w), false).length) return;
      break;
    }
  }
  // step in along the view's own line (a zoom, never a swing) until nothing is between the lens and the dog
  _pre.copy(cam.position);
  for (const f of [0.8, 0.62, 0.48, 0.36]) {
    _oc2.copy(tgt).addScaledVector(_pre.clone().sub(tgt), f);
    if (_oc2.y > w.world.groundY(_oc2.x, _oc2.z) + 0.15 && lineClear(w, _of, _oc2) && _oc2.distanceTo(_of) > (w.camBase || 1.5) * 0.45) { cam.position.copy(_oc2); cam.lookAt(tgt); cam.updateMatrixWorld(); if (w.dbgG) w.dbgG.push('zoomin'); return; }
  }
  _od.copy(cam.position).sub(_of); const L3 = _od.length(); _od.divideScalar(L3); _ray.set(_of, _od); _ray.far = L3 + cam.near * 2;
  const hits3 = _ray.intersectObjects(solidsOf(w), false); if (!hits3.length) return;
  const d = Math.max(Math.min(0.35, L3), hits3[0].distance - 0.15);
  if (d >= L3) return;
  cam.position.copy(_of).addScaledVector(_od, d); if (w.dbgG) w.dbgG.push('pullin' + (L3 - d).toFixed(2));
  cam.lookAt(tgt); cam.updateMatrixWorld(); // (same aim: the view steps in along its line, it doesn't swing)
}
const _keep = new THREE.Vector3(), _kp = { x: 0, y: 0, behind: false }, _pre = new THREE.Vector3();
// a lens over a front garden below the hedge tops (the hard guard would shove it up)
const _gns = {};
function overGarden(w, C) {
  const wd = w.world; if (!wd.nearestStreet || wd.inPark(C.x, C.z)) return false;
  const ns = wd.nearestStreet(C.x, C.z, _gns); if (ns.d <= wd.PAVE_HW - 0.1) return false;
  return C.y < wd.groundY(C.x, C.z) + 1.55 + Math.min(1.2, (ns.d - wd.PAVE_HW) * 0.5);
}
function steadyLiftUp(w) { w.steadyLiftWant = Math.min(0.3, Math.max(w.steadyLiftWant || 0, (w.steadyLift || 0) + 0.15)); w.steadyLiftT = w.t; }
// is a lens at C inside (or right against) a person: a neighbour, a passer-by, the baker?
function personAt(w, C) {
  for (const n of w.npcs.concat(w.passers)) { const P = n.pos; if (P && Math.abs(P.x - C.x) < 0.7 && Math.abs(P.z - C.z) < 0.7 && Math.hypot(P.x - C.x, P.z - C.z) < 0.62 && C.y < P.y + 1.95) return true; }
  return false;
}
// a person (neighbour, passer-by) standing on the line from the lens to your dog
function personBetween(w, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
  for (const n of w.npcs.concat(w.passers)) {
    const P = n.pos; if (!P) continue; const t = ((P.x - a.x) * dx + (P.z - a.z) * dz) / L2; if (t < 0.15 || t > 1) continue;
    const y = a.y + (b.y - a.y) * t; if (y > P.y + 1.8) continue;
    if (Math.hypot(a.x + dx * t - P.x, a.z + dz * t - P.z) < 0.35) return true;
  }
  return false;
}
// the lens inside a person: step in along the view's own line until it is clear of them (a zoom, never a swing)
function personGuard(w) {
  const cam = w.rig.camera; if (!personAt(w, cam.position)) return;
  const tgt = w.rig.state.target; _pre.copy(cam.position);
  for (const f of [0.82, 0.66, 0.52, 0.4]) {
    _oc2.copy(tgt).addScaledVector(_pre.clone().sub(tgt), f);
    if (!personAt(w, _oc2)) { cam.position.copy(_oc2); cam.lookAt(tgt); cam.updateMatrixWorld(); const key = w.active || w; key.evYaw = null; key.bvYaw = null; w.needViewUntil = w.t + 0.6; return; }
  }
}
const LOW_YAWS = [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.3, -2.3, 3.14];
const LIFTS = [[0, 0.25], [0, 0.5], [0, 0.75], [0.5, 0.2], [-0.5, 0.2], [1.0, 0.3], [-1.0, 0.3]]; // (yaw, tilt) steps to get a lens up over / round a blocker
export function camOrbit(w, dx, dy) { w.yawOff -= dx * 0.008; w.pitch = clamp(w.pitch + dy * 0.005, 0.08, 1.25); w.camUser = w.t; }
export function camZoom(w, f) { w.distK = clamp(w.distK / f, 0.45, 2.5); w.camUser = w.t; }
export function camCycle(w) { w.camMode = (w.camMode + 1) % CAMS.length; const m = CAMS[w.camMode]; w.yawOff = 0; w.pitch = m.pitch; w.distK = 1; w.camUser = -9; audio.play('tap'); }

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
      const s = 1 + Math.sin(w.t * 6) * 0.08; const z = o.m.userData.size || 0.38; o.m.userData.spr.scale.set(z * s, z * s, 1);
      o.m.userData.glow.material.opacity = 0.6 + Math.sin(w.t * 5) * 0.3;
    }
  }
  w.items = w.items.filter(o => !o.got);
}
function passersBy(w, dt) {
  w.passT = (w.passT ?? 6) - dt;
  if (w.passT <= 0 && w.passers.length < 3 && !w.active && w.prog + 35 < w.total) {
    w.passT = 9 + Math.random() * 8;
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
    if (s - w.prog > 13) return false;
    if (!force && nextE && nextE.s - (EV[nextE.type].pre || 0) < s - JUNCTION_R) /* (a moment that starts before the kerb goes first; one just past the junction waits for the question) */ return false;
    // ask before the kerb, never once you're out on the crossing or in the junction (too late: just carry on as planned)
    const os = w.path.project(w.opos.x, w.opos.z, w.prog - 10, w.prog + 20).s;
    const tooLate = s - Math.max(w.prog, os) < JUNCTION_R + 0.5 || s > w.total - 50;
    const onRoad = w.world.nearestStreet(w.opos.x, w.opos.z, {}).d < KERB_U || w.world.nearestStreet(w.dpos.x, w.dpos.z, {}).d < KERB_U;
    if (!tooLate && onRoad) return false; // (still crossing the street before it: ask once you are both up on the pavement)
    w.forkS = s;
    if (tooLate) continue;
    const f = forkAt(w, i); if (!f) continue;
    const n = town.NODES[w.route[i]], c = toWorld(n.x, n.y);
    f.node = V(c.x, w.world.groundY(c.x, c.z), c.z); f.s = s;
    f.dirs = f.opts.map(o => { const q = town.edgePoint(o.path[0], o.path[1], 0.2), p = toWorld(q.x, q.y), dx = p.x - c.x, dz = p.z - c.z, l = Math.hypot(dx, dz) || 1; return { x: dx / l, z: dz / l }; });
    const sp = wp(w, s - JUNCTION_R - 0.4, PAVE_HW - 0.55); sp.y = w.world.groundY(sp.x, sp.z); // (loop 4: on your corner of the pavement, just ahead of where you wait)
    f.sign = w.props.signpost(f.opts.map(o => o.label), f.dirs.map(d => Math.atan2(d.x, d.z))); f.sign.position.copy(sp);
    // (loop 4: and an arrow painted on the ground down each street, just ahead of where you wait, so both ways show on
    // a narrow screen even where the streets go off to the sides)
    // (side by side at the mouth of the junction, a couple of steps in front of your dog: the left-hand way on the left)
    { const fa = frameAt(w, s), side = f.dirs.map(d => d.x * fa.nx + d.z * fa.nz), ord = side[0] <= side[1] ? [0, 1] : [1, 0];
      f.arrows = []; ord.forEach((i, k) => { const d = f.dirs[i], m = w.props.groundArrow(f.opts[i].label, Math.atan2(d.x, d.z), i === f.planned), p = wp(w, s - JUNCTION_R + 0.5, WALK_U - 0.9 + k * 1.3); m.position.set(p.x, w.world.groundY(p.x, p.z) + 0.03, p.z); f.arrows[i] = m; }); }
    Object.assign(f, { type: 'fork', t: 0, t0: w.t, started: true });
    w.active = f; w.forks++; audio.play('whistle');
    return true;
  }
  return false;
}
function takeFork(w, e, k, walked, auto = false) {
  if (e.finish) return true;
  e.finish = true; e.choice = k;
  const opt = e.opts[k];
  if (k === e.nose && !auto) { w.res.fun += 3; w.res.bond += 0.5; w.res.nose++; hearts(w, 2); floater(w, `Following ${nameOf(w)}'s nose!`, null, '#3c7a46'); audio.play('success'); }
  else { floater(w, `This way: ${opt.label}!`, null, PAL.cocoa); audio.play('tap'); }
  if (k !== e.planned) reroute(w, e.idx, opt.path);
  w.forkAt = w.t; // picked a street by walking off down it, maybe on its far pavement: hop over at the junction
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
  w.interacted = true; if (w.rejoin) cancelRejoin(w); w.touchT = w.t;
  if (tapThings(w, p)) { w.ptrs.get(id).used = true; return; }
  const g = w.groundAt(p);
  if (!g) { w.ptrs.get(id).cam = true; w.camGesture = snap(w); return; }
  if (w.ownerSit || w.offLeash || w.ending) { w.ptrs.get(id).used = true; return; }
  w.fingerLead = true; w.finger = { x: p.x, y: p.y }; w.leadTo = w.clampW(g); w.leadByPlayer = true; w.autoLead = false;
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
  if (w.fingerLead) w.finger = { x: p.x, y: p.y };
}
export function walkUp(w, p) {
  const id = p.id ?? 1, ptr = w.ptrs.get(id); w.ptrs.delete(id);
  if (w.ptrs.size) { w.camGesture = snap(w); return; }
  w.camGesture = null;
  if (!ptr || ptr.used || ptr.cam) { w.fingerLead = false; w.finger = null; return; }
  const held = w.t - ptr.t0, dx = p.x - ptr.x0, dy = p.y - ptr.y0, moved = Math.hypot(dx, dy);
  const lastG = w.fingerLead ? w.leadTo : null;
  w.fingerLead = false; w.finger = null;
  // a quick flick (released at once): back toward you = a gentle tug ("Leave it!"), ahead = hurry along
  if (held < 0.28 && moved > 90) {
    const d = scr(w.dpos), o = scr(w.opos), bx = o.x - d.x, by = o.y - d.y, bl = Math.hypot(bx, by) || 1;
    const back = (dx * bx + dy * by) / (moved * bl);
    if (back > 0.35 || dy > 60) { w.leadTo = null; tug(w); return; }
    const rt = ptr.hist.length > 1 ? ptr.hist[ptr.hist.length - 1].t - ptr.hist[0].t : 0;
    if (rt > 25 && moved / rt > 1.4) { hurry(w); return; } // a real, fast flick (not a slow drag)
  }
  w.touchT = w.t;
  if (held < 0.3 && moved < 18) { const g = w.groundAt(p); if (g) { w.leadTo = w.clampW(g); w.leadByPlayer = true; w.autoLead = false; w.ring = { at: w.leadTo.clone(), t: 0 }; } return; }
  // let go after holding a finger down a while: you stop where you are (and after a breather the walk carries on);
  // a short drag toward somewhere carries you on to where your finger was
  if (held > 0.8) { w.leadTo = null; w.leadByPlayer = false; w.leadPath = null; return; }
  const g = w.groundAt(p) || lastG;
  if (!g) { w.leadTo = null; return; }
  const gx = g.x - w.opos.x, gz = g.z - w.opos.z, gd = Math.hypot(gx, gz) || 1, L = clamp(gd, 3, 9);
  w.leadTo = w.clampW(V(w.opos.x + gx / gd * L, 0, w.opos.z + gz / gd * L)); w.leadByPlayer = true; w.autoLead = false; w.ring = { at: w.leadTo.clone(), t: 0 };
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
  const f = frameAt(w, w.prog + 6); w.leadTo = w.clampW(V(f.x + f.nx * WALK_U, 0, f.z + f.nz * WALK_U));
}

// ===================================================================== debug: walk the route for N seconds (no rendering)
export function simulate(w, seconds, { lead = true, step = 1 / 30 } = {}) {
  for (let t = 0; t < seconds && !w.disposed && !w.done; t += step) {
    if (lead && (!w.active || !w.ownerHold) && !w.ending && !w.rejoin) {
      // lead 7 m on along the lane (further if that lands under your feet: where two streets meet at a tight angle
      // one street's pavement runs over the other's road, and the nearest point of the loop can lag behind)
      // (measured along the lane line from where you are on it, so it never flips between two streets)
      const o = { s: w.prog }; if (laneDist(w, w.opos.x, w.opos.z, w.prog - 10, w.prog + 30, o) > 3) o.s = w.prog;
      for (let a = 7; a < 30; a += 3) { const f = frameAt(w, Math.max(o.s, w.prog) + a); w.leadTo = w.clampW(V(f.x + f.nx * WALK_U, 0, f.z + f.nz * WALK_U)); if (flat(w.leadTo, w.opos) > 2) break; }
    }
    walkUpdate(w, step);
    if (!w.disposed) { w.rig.update(step); camGuard(w); }
  }
}

// ===================================================================== drawing (2D on top of the 3D view)
export function walkDraw(ctx, w) {
  const e = w.active;
  // tap targets: soft rings + labels on the things that want a finger
  const targets = e && EV[e.type].tapTargets ? EV[e.type].tapTargets(w, e) : [];
  const edge = [];
  for (const tg of targets) {
    const s = scr(tg.v);
    if (s.behind || s.x < 24 || s.x > W - 24 || s.y < 180 || s.y > H - 200) { if (!tg.onlyOn) edge.push({ tg, s }); continue; }
    const pr = (w.t * 1.3) % 1;
    ctx.save(); ctx.strokeStyle = `rgba(255,217,122,${0.9 * (1 - pr)})`; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(s.x, s.y, 26 + pr * 30, 0, 7); ctx.stroke(); ctx.restore();
    if (tg.label) label(ctx, tg.label, s.x, tg.onlyOn ? s.y - 34 : clamp(s.y - 62, 230, H - 240)); // keep clear of the HUD
  }
  // off-screen targets: a little arrow on the edge of the view pointing at them (stacked, never piled up)
  const used = [];
  for (const { tg, s } of edge) {
    const cx = W / 2, cy = (180 + H - 200) / 2; let dx = s.x - cx, dy = s.y - cy; if (s.behind) { dx = -dx; dy = Math.abs(dy) + 200; }
    const kx = (W / 2 - 44) / Math.max(1e-3, Math.abs(dx)), ky = ((H - 380) / 2 - 30) / Math.max(1e-3, Math.abs(dy)), k = Math.min(kx, ky);
    let ex = cx + dx * k, ey = cy + dy * k;
    for (const u of used) if (Math.abs(u.x - ex) < 120 && Math.abs(u.y - ey) < 44) ey = u.y + (ey >= cy ? -46 : 46);
    used.push({ x: ex, y: ey });
    const a = Math.atan2(dy, dx), bob = Math.sin(w.t * 6) * 3;
    ctx.save(); ctx.translate(ex + Math.cos(a) * bob, ey + Math.sin(a) * bob); ctx.rotate(a);
    ctx.fillStyle = PAL.coral; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(-4, -16); ctx.lineTo(-4, 16); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    if (tg.label) label(ctx, tg.short || tg.label, clamp(ex - Math.cos(a) * 64, 70, W - 70), ey + (Math.abs(Math.cos(a)) > 0.7 ? 0 : -Math.sin(a) * 34));
  }
  // items: countdown ring
  for (const o of w.items) if (!o.got && !o.lost && o.landed) {
    const s = scr(_v.copy(o.m.position).setY(o.m.position.y + 0.2)), k = clamp(1 - (w.t - o.landAt) / (o.effLife || o.life), 0, 1);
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
  const choice = choiceOpen(e);
  const pad = drawPad(ctx, w, choice);
  if (choice) {
    // how long until it carries on by itself
    const left = Math.max(0, choiceT(e, w) - (e.chT || 0)), cy = pad.chY + pad.chH + 12, cw = pad.x1 - pad.x0;
    {
      // name the very button the countdown will pick (it's the bright one)
      const what = e.type === 'fork' ? e.opts[e.planned].label : e.type === 'friend' ? 'Wave bye' : e.type === 'gift' ? 'Not today' : 'Keep walking';
      text(ctx, left > 0.5 ? `${what} in ${Math.ceil(left)}...` : `${what}...`, pad.x0 + cw / 2, cy + 10, { size: 15, color: PAL.cocoa });
      ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, pad.x0 + 20, cy + 26, cw - 40, 8, 4); ctx.fill();
      ctx.fillStyle = PAL.sky; roundRect(ctx, pad.x0 + 20, cy + 26, Math.max(8, (cw - 40) * left / choiceT(e, w)), 8, 4); ctx.fill();
    }
    const bw = (pad.x1 - pad.x0 - 10) / 2, bhh = pad.chH, y1 = pad.chY, xA = pad.x0, xB = pad.x0 + bw + 10;
    // a: the thing to do; b: what happens if nobody chooses (bright, as the countdown names it)
    const two = (a, b) => { ui.button(ctx, { x: xA, y: y1, w: bw, h: bhh, size: 18, style: 'secondary', ...a }); ui.button(ctx, { x: xB, y: y1, w: bw, h: bhh, size: 18, ...b }); };
    if (e.type === 'friend') two({ id: 'walk_play', label: 'Play!', icon: 'heart', onTap: () => { e.phase = 'play'; e.at = e.t; audio.play('bark'); countFriend2(w, e); } }, { id: 'walk_bye', label: 'Wave bye', onTap: () => { e.phase = 'bye'; w.owner.wave = 1; w.ownerWaveT = 1.2; } });
    else if (e.type === 'park') two({ id: 'walk_offleash', label: 'Off-leash!', icon: 'bolt', onTap: () => { e.phase = 'enter'; e.at = e.t; w.prompt = `Into the park with ${nameOf(w)}...`; audio.play('bark'); } }, { id: 'walk_skip', label: 'Keep walking', onTap: () => { e.finish = true; } });
    else if (e.type === 'bench') two({ id: 'walk_rest', label: 'Rest', icon: 'star', onTap: () => { e.phase = 'rest'; e.at = e.t; w.prompt = `Tap ${nameOf(w)} for a cuddle`; audio.play('pant'); } }, { id: 'walk_skip', label: 'Keep walking', onTap: () => { e.finish = true; } });
    else if (e.type === 'fork') e.opts.forEach((o, i) => ui.button(ctx, { id: 'walk_fork' + i, x: i ? xB : xA, y: y1, w: bw, h: bhh, size: 18, label: o.label, icon: e.nose === i ? 'paw' : 'map', style: e.planned === i ? undefined : 'secondary' /* the way it'll take is the bright one */, onTap: () => { if (takeFork(w, e, i)) endEvent(w, e); } }));
    else if (e.type === 'gift') two({ id: 'walk_market', label: 'After the walk!', icon: 'bag', onTap: () => { w.shopAfter = true; e.finish = true; floater(w, 'See you soon!', e.npc.p.head(_v), '#3c7a46'); audio.play('coin'); } }, { id: 'walk_nomarket', label: 'Not today', onTap: () => { e.finish = true; } });
  }
  if (e && e.type === 'park' && e.phase === 'free' && e.t - e.at > 3 && !e.done2) ui.button(ctx, { id: 'walk_parkdone', x: pad.x1 - 150, y: pad.chY - 66, w: 150, h: 48, size: 16, label: 'Clip lead on', icon: 'paw', style: 'secondary', onTap: () => { e.done2 = true; audio.play('tap'); } });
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
    for (let k = 0; k < 3; k++) for (const b of boxes) if (Math.abs(b.x - x) < b.hw + hw - 6 && Math.abs(y - b.y) < 32) y = b.y - 34;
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
// a pulsing arrow on the edge of the clear area, pointing at an off-screen spot
function edgeArrow(ctx, tx, ty, t) {
  const cx = W / 2, cy = (230 + H - 300) / 2, dx = tx - cx, dy = ty - cy, k = Math.min((W / 2 - 34) / (Math.abs(dx) || 1), ((H - 300 - 230) / 2 - 20) / (Math.abs(dy) || 1));
  const x = cx + dx * k, y = cy + dy * k, a = Math.atan2(dy, dx), s = 1 + 0.12 * Math.sin(t * 6);
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(s, s);
  ctx.fillStyle = PAL.terracotta; ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(-14, -18); ctx.lineTo(-6, 0); ctx.lineTo(-14, 18); ctx.closePath(); ctx.stroke(); ctx.fill();
  ctx.restore();
}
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
  if (!w.interacted && !w.autoWalk && w.t > 1.2 && !e && w.prog < 12 && w.moved < 6) {
    const f = frameAt(w, w.prog + 7), ah = scr(V(f.x + f.nx * WALK_U, w.dpos.y, f.z + f.nz * WALK_U));
    ghostFinger(ctx, clamp(ah.x, 80, W - 80), clamp(ah.y + 40, 260, H - 330), t, 'drag', 'Drag ahead to lead the way', { x: (ah.x - dg.x) / (Math.hypot(ah.x - dg.x, ah.y - dg.y) || 1) * 0.6, y: -0.8 });
    return;
  }
  if (w.flop && w.flop.pep === 0 && w.flop.t > 0.8) { ghostFinger(ctx, dg.x, dg.y, t, 'tap', 'Pep talk!'); return; }
  if (!e && w.stray && w.strayT > 1.2 && !w.rejoin && w.strayTo) {
    // a ghost finger dragging from you toward the glowing crossing (or back to the loop), with an edge arrow if it's off screen
    const c = w.strayTo, s = scr(V(c.x, w.world.groundY(c.x, c.z) + 0.1, c.z));
    let dx = s.x - ow.x, dy = s.y - ow.y; if (s.behind) { dx = -dx; dy = -dy; } const l = Math.hypot(dx, dy) || 1;
    const off = s.behind || s.x < 30 || s.x > W - 30 || s.y < 230 || s.y > H - 300;
    if (off) edgeArrow(ctx, ow.x + dx / l * 2000, ow.y + dy / l * 2000, t); // under the finger and its label
    // the finger (and its label, ~260 px wide, centred under it) kept well in from the edges so nothing is cut off
    ghostFinger(ctx, clamp(ow.x, 150, W - 150), clamp(ow.y, 280, H - 330), t, 'drag', w.stray === 'across' ? 'Lead over the zebra crossing' : 'Lead back to your loop', { x: dx / l, y: dy / l });
  }
  if (w.offRoute > 3 && !e && !(w.stray && w.strayT > 1.2) && !w.rejoin) { const f = frameAt(w, w.path.project(w.dpos.x, w.dpos.z).s + 3), ah = scr(V(f.x, w.dpos.y, f.z)); label(ctx, 'Your loop is this way', clamp(ah.x, 100, W - 100), clamp(ah.y - 30, 240, H - 260), PAL.terracotta); }
  if (!e) { if (w.strain > 0.45 && !w.brace && w.t - (w.lastBraceHint || -9) > 0) { ghostFinger(ctx, ow.x, ow.y, t, 'hold', 'Press and hold to brace'); } return; }
  const since = e.t || 0;
  if (want === 'brace' && !w.brace && since > 0.3) { const dx = ow.x - dg.x, dy = ow.y - dg.y, l = Math.hypot(dx, dy) || 1; ghostFinger(ctx, ow.x, ow.y, t, 'drag', 'Press & drag back!', { x: dx / l, y: dy / l }); return; }
  if (want === 'tug' && since > 0.25 && !e.finish) { const dx = ow.x - dg.x, dy = ow.y - dg.y, l = Math.hypot(dx, dy) || 1; ghostFinger(ctx, (dg.x + ow.x) / 2, (dg.y + ow.y) / 2, t * 1.6, 'drag', 'Flick back: Leave it!', { x: dx / l, y: dy / l }); return; }
  if (want === 'throw' && since > 0.6) { const f = e.field ? scr(e.field) : null; if (f && !f.behind) ghostFinger(ctx, clamp(f.x, 90, W - 90), clamp(f.y, 300, H - 330), t, 'tap', 'Tap the grass to throw!'); return; }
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
  for (const [i, [ic, v, col]] of [['bolt', n.energy, PAL.butter], ['ball', n.fun, PAL.rose]].entries()) {
    const yy = y + 22, xx = mx + i * 96;
    icon(ctx, ic, xx, yy + 8, 18);
    ctx.fillStyle = 'rgba(90,61,49,0.18)'; roundRect(ctx, xx + 12, yy + 3, 64, 11, 5); ctx.fill();
    ctx.fillStyle = v < 20 ? PAL.coral : col; roundRect(ctx, xx + 12, yy + 3, Math.max(10, 64 * v / 100), 11, 5); ctx.fill();
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.6; roundRect(ctx, xx + 12, yy + 3, 64, 11, 5); ctx.stroke();
  }
  const cy = 136, inFlight = w.trophies.filter(tr => !tr.hit).reduce((a, tr) => a + tr.n, 0);
  [['sparkle', w.res.finds.length - inFlight, PAL.lilac], ['dog', w.res.friends.length, undefined]].forEach(([ic, v, c], i) => {
    const cx = CHIP_X() + i * 72, sc = i === 0 ? 1 + w.chipBump * 0.35 : 1;
    ctx.save(); ctx.translate(cx + 31, cy); ctx.scale(sc, sc); ctx.translate(-cx - 31, -cy);
    panel(ctx, cx, cy - 18, 62, 36, { fill: i === 0 && w.chipBump > 0 ? PAL.butter : 'rgba(255,255,255,0.9)', r: 18, shadow: false });
    icon(ctx, ic, cx + 18, cy, 20, c); text(ctx, String(v), cx + 44, cy + 1, { size: 19 });
    ctx.restore();
  });
  ui.button(ctx, { id: 'walk_end', x: 22, y: 26, w: 60, h: 60, icon: 'back', style: 'secondary', onTap: () => w.hooks.confirmEnd() });
  ui.button(ctx, { id: 'walk_cam', x: 20, y: 120, w: 112, h: 40, label: CAMS[w.camMode].name, name: `Change the camera, now ${CAMS[w.camMode].name}`, icon: 'camera', size: 16, style: 'secondary', onTap: () => camCycle(w) });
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
  const soft = w.ending ? 'Home sweet home!' : w.offLeash ? '' : w.rejoin ? 'Heading back over the zebra crossing. Drag to take over'
    : w.stray === 'across' && w.strayT > 1.2 ? 'Across the road! Lead back over the zebra crossing' : w.stray === 'lost' && w.strayT > 1.2 ? 'Off your loop: lead back to the paw prints' : w.hurry > 0 ? 'Hurrying along!' : w.strain > 0.4 && !w.brace ? `${nm} is pulling you along! Press and hold to brace`
    : w.brace && w.strain > 0.2 ? `Holding steady... ${nm} eases off` : w.thirsty ? `${nm} is panting. ${w.events.some(v => v.type === 'water' && !v.started) ? 'Water bowl at the Waggle Café ahead!' : 'A drink at home soon!'}`
    : w.tired ? `${nm} is tired: nice and easy now` : w.freeRoam && !w.fingerLead && !(w.leadByPlayer && w.leadTo) ? `Back to your route in a moment...` : w.freeRoam ? `Exploring! Let go to carry on along your route` : w.autoWalk ? `Walking your route. Drag to explore` : w.idleT > 1.8 ? `Stopped for a sniff` : `Walking ${nm} around ${town.TOWN_NAME}`;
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
export { CAMS, maybeFork, camGuard };
