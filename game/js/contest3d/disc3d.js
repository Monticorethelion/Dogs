// Disc Dash in 3D: Windmill Hill's throwing field (striped lawn, distance lines and number boards, a picket fence with
// a cheering crowd on low stands, bunting, kites, a windsock), the handler (plush person), the flying disc and the
// player's dog (dog3d). The game logic stays in contest/disc.js (2D bookkeeping in logical px); this stage maps it to
// the world and frames it with a smooth follow camera made for a portrait phone.
//
//   const st = createDiscStage({ dog, geom: { X0, M, HOME_X, mouthDX, mouthH, maxJump } })   // builds + gfx.use()
//   st.sync(dt, S)            drive everything from the event state S (disc.js) each update
//   st.at(x2d, y2d, gy)       a 2D world point (x px, screen y with ground at gy) -> logical px on screen now
//   st.w(x2d, h)              2D world x (px) and height above ground (px) -> world Vector3
//   st.px(vec3)               world -> logical px { x, y, behind }
//   st.mouthPx() st.handPx() st.dogPx() st.discPx() st.headPx()   projected anchors for overlays
//   st.dispose()              frees everything (does NOT call gfx.use(null): contest.js switches the view)
//
// World: +X runs downfield (the 2D x axis), the dog lane is z = 0, the crowd is on the far side (z < 0) and the camera
// looks from the near side, behind the handler, so a throw flies up and to the right just like the swipe.
import { gfx, THREE } from '../gfx/gfx.js';
import { W, H } from '../config.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { makePerson } from '../walk3d/people3d.js';
import { buildDiscField } from './discfield.js';

const S_FIELD = 0.6;           // world metres per game metre for a big dog (keeps sprint speeds believable)
// Smaller dogs get a smaller field (world metres per game metre ~ the dog's length): the 2D catch reach then maps to a
// lunge that dog can make, the vertical map (anchored to the dog's own mouth height) and the horizontal one agree, and a
// puppy's throws still read as a long run for a little dog.
const fieldScale = (len) => clamp(0.8 * len, 0.26, S_FIELD);
const FOV = 40, TANV = Math.tan(FOV * Math.PI / 360);
const CAM_YAW = 1.2;           // camera bearing: 0 = square side-on, PI/2 = straight down the field from behind
const HAND_Z = -0.42;          // handler stands just off the lane (far side), throwing arm toward the camera
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q = new THREE.Quaternion();

export function createDiscStage({ dog, geom }) {
  const G = { ...geom };
  // ---- dog (first: its size sets the field scale)
  const d3 = createDog3D(dog, { idle: false });
  d3.setAction('stand');
  const SF = fieldScale(d3.length || 0.6);
  const F = buildDiscField({ S: SF, M: G.M });
  const scene = F.scene;
  const camera = new THREE.PerspectiveCamera(FOV, gfx.aspect || W / H, 0.05, 400);
  scene.add(d3.root);
  const dim = {};
  function measure() {
    dim.m3 = Math.max(0.05, d3.restAnchor('mouth', _v).y);
    dim.m3f = d3.restAnchor('mouth', _v).z;
    dim.head = Math.max(...['head', 'nose', 'chin'].map(n => d3.restAnchor(n, _v).y)) + 0.04;
    dim.h = d3.height || 0.4; dim.len = d3.length || 0.6;
    dim.key = d3.info && d3.info.key;
    // vertical map: up to the top of the dog's leap the 2D px scale to this dog's own size, above it the sky gets a
    // steady scale (so a puppy's lob and a lab's long bomb both arc high and readable)
    dim.k1 = dim.m3 / Math.max(8, G.mouthH);
    dim.hz = G.mouthH + G.maxJump * 1.05;
    dim.a = Math.max(dim.k1, 0.0135 * SF / S_FIELD);
    // home: the dog waits (and delivers) a short step in front of the handler; further out the 2D x maps 1:1
    dim.homeRoot = 0.62 + Math.max(0.12, dim.m3f) + dim.len * 0.15;
    dim.off0 = dim.homeRoot - (gx(G.HOME_X + G.mouthDX) - dim.m3f);
    dim.L = 7;
  }
  // ---- handler (a plush person in the contest colours), the disc, markers
  const handler = makePerson({ skin: '#f1c9a5', hair: '#7a4a2b', style: 'short', coat: '#ef8a6a', pants: '#5d6f8f', shoes: '#c8644a' });
  handler.root.position.set(0, 0, HAND_Z); handler.root.rotation.y = Math.PI / 2 + 0.18;
  scene.add(handler.root);
  // (phone budget: only the handler's body casts a shadow, not each limb)
  handler.root.traverse(o => { if (o.isMesh && o !== handler.hitMeshes[0]) o.castShadow = false; });

  const discG = new THREE.Group(), discM = F.discMesh; discG.add(discM); scene.add(discG);
  // the disc's flight size matches the held size (no pop at the catch), with a floor so it reads in the sky
  d3.holdItem(discG, { kind: 'disc' }); const heldScale = discG.scale.x; d3.holdItem(null); scene.add(discG);
  const flyScale = Math.max(heldScale, 0.105 / F.discR);

  measure();
  gfx.use({ scene, camera });

  const st = {
    heading: -Math.PI / 2 + 0.5, x: dim.homeRoot, lift: 0, vS: 0, act: 'stand', jumpWas: false, jumpT: 0,
    holding: false, held: null, catchOff: null, phase: null, cam: null, discMode: 'hand', missT: 0, sq: 0,
    camT: new THREE.Vector3(), camD: 6, camYaw: CAM_YAW, camPitch: 0.3, fxT: 0, throwT: -1, trail: [],
    hc: 0, lunge: new THREE.Vector2(), mouthRel: new THREE.Vector3(), dOff: new THREE.Vector3(), meet: 0, approach: 0,
  };

  // ---- mapping
  function gx(x2d) { return SF * (x2d - G.X0) / G.M; }
  function fy(h) {
    if (h <= dim.hz) return Math.max(0, dim.k1 * h);
    return dim.k1 * dim.hz + (h - dim.hz) * dim.a;
  }
  const w = (x2d, h, out = new THREE.Vector3()) => out.set(gx(x2d), fy(h), 0);
  // dog root x from the 2D dog centre: its 3D mouth sits where the 2D mouth is (so catches line up), eased in to a
  // short step in front of the handler near home
  function dogX(x2d) {
    const mx = gx(x2d + G.mouthDX), u = (mx - gx(G.HOME_X + G.mouthDX)) / dim.L;
    return mx - dim.m3f + dim.off0 * (1 - sm(u));
  }
  function project(v, out = {}) {
    _v3.copy(v).project(camera);
    out.x = (_v3.x + 1) / 2 * W; out.y = (1 - _v3.y) / 2 * H; out.behind = _v3.z > 1;
    return out;
  }

  // ---- jump: the action's own spring is folded into the 2D height so the mouth rises exactly as the game says
  const JUMP_SPEED = 1.8, JD = 1.15;
  function actionLift(t) {
    const k = t * JUMP_SPEED / JD, TO = 0.34, LD = 0.8, air = clamp((k - TO) / (LD - TO), 0, 1);
    return k > TO && k < LD ? Math.sin(Math.PI * air) * 0.5 * dim.h : 0;
  }

  function setAct(name, o) { if (st.act !== name) { d3.setAction(name, o); st.act = name; } }

  // ---- camera basis (yaw = bearing, pitch = tilt down)
  function camBasis(yaw, pitch) {
    const back = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const fwd = back.clone().negate();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
    return { back, fwd, right, up };
  }
  function placeCam() {
    const B = camBasis(st.camYaw, st.camPitch);
    camera.aspect = gfx.aspect || W / H; camera.updateProjectionMatrix();
    camera.position.copy(st.camT).addScaledVector(B.back, st.camD);
    camera.lookAt(st.camT);
    camera.updateMatrixWorld();
  }

  // ---- disc pose helpers
  function discToHand(hand = 'L') {
    const p = hand === 'L' ? handler.hand(_v) : handler.handR(_v);
    discG.position.copy(p); discG.position.y -= 0.02;
    discG.rotation.set(0.2, 0, -0.5); discG.scale.setScalar(flyScale);
    discM.position.set(0, 0, 0); discM.rotation.set(0, 0, 0);
  }
  // a disc far from the camera is drawn a little bigger (never under ~11 px across... radius) so it always reads; near
  // the dog's mouth (near = 1) it eases back to its true size for the catch
  function readable(p, near) {
    near = clamp(near, 0, 1);
    const depth = Math.max(0.5, _v3.copy(p).sub(camera.position).dot(camera.getWorldDirection(_v2)));
    const rMin = 15 * depth * 2 * TANV / H / F.discR;
    return Math.max(flyScale + (heldScale - flyScale) * near, rMin * (1 - near));
  }
  function release() {
    if (!st.holding) return;
    d3.holdItem(null); st.holding = false; scene.add(discG);
  }

  const s = {
    scene, camera, d3, handler, dim, field: F, st, G,
    w, gx, fy, dogX,
    px: (v, out) => project(v, out),
    wpx: (x, y, z) => project(_v2.set(x, y, z)),
    at(x2d, y2d, gy) { return project(w(x2d, gy - y2d, _v2)); },
    mouthPx() { return project(d3.anchor('mouth', _v2)); },
    headPx() { return project(d3.anchor('head', _v2)); },
    dogPx() { return project(d3.root.position); },
    handPx() { return project(handler.hand(_v2)); },
    discPx() { discG.getWorldPosition(_v2); return project(_v2); },
    groundPx(x2d) { return project(_v2.set(gx(x2d), 0, 0)); },
    // world width of 1 px of 2D height at height h (for sizes on screen)
    snapCam() { st.cam = null; },

    sync(dt, S, opt = {}) {
      if (d3.info && d3.info.key !== dim.key) measure();
      const d = S.dg, ph = S.phase, T = opt.time || 0;
      const enter = ph !== st.phase; if (enter) { st.phase = ph; st.phaseT = 0; if (ph === 'flight') st.approach = 0; } st.phaseT = (st.phaseT || 0) + dt;

      // ---------- dog place, heading, speed, leap
      const dc = S.disc;
      const flightNow = ph === 'flight' && dc && !dc.caught;
      // meet (0..1): how close the disc is to the mouth in the game's own catch metric (1 = inside the catch reach).
      // As it closes in, the dog lunges half the remaining gap and the disc bends onto the mouth for the rest, so the
      // catch the game scores is the catch you see (no magnet: the disc is in the mouth on the frame it counts).
      let meet = 0;
      if (flightNow && G.reach) {
        const mx = d.x + (d.facing >= 0 ? 1 : -1) * G.mouthDX, my = opt.gy - G.mouthH - d.jumpY;
        const e = Math.hypot((dc.x - mx) / G.reach, (dc.y - my) / (G.reach * 1.15));
        meet = (1 - sm((e - 1) / 3)) * sm((S.t - 0.3) / 0.2);
      }
      st.meet = meet;
      const tx = dogX(d.x);
      const v = dt > 0 ? (tx - st.x) / dt : 0;
      st.x = tx;
      st.vS += (v - st.vS) * (dt > 0 ? Math.min(1, dt * 14) : 0);
      if (Math.abs(v) > 60) st.vS = 0; // (a reset: never a gait burst)
      const moving = Math.abs(st.vS) > 0.25;
      const ready = ph === 'ready' || ph === 'intro';
      let want;
      const discDir = dc ? Math.sign(gx(dc.x) - st.x) || 1 : 1;
      if (moving && d.jumpT < 0) want = st.vS > 0 ? Math.PI / 2 - 0.08 : -Math.PI / 2 + 0.12;
      else if (ph === 'missed') want = st.phaseT < 0.55 ? (discDir > 0 ? 0.75 : -0.9) : -0.35;  // stare at it, then look back
      else if (ph === 'flight' || ph === 'caught') want = d.facing > 0 ? 0.62 : -Math.PI / 2 + 0.35; // 3/4 to the camera
      else if (d.facing > 0) want = Math.PI / 2 - 0.35;
      else want = -Math.PI / 2 + (ready || ph === 'deliver' ? 0.55 : 0.35);
      const prevH = st.heading, turnK = dt > 0 ? Math.min(1, dt * (moving ? 7 : 5)) : 0;
      st.heading += wrapA(want - st.heading) * turnK;
      d3.setTurn(dt > 0 ? wrapA(st.heading - prevH) / dt : 0);
      // the 2D mouth offset assumes the dog faces straight downfield: turned toward the camera its mouth is further back
      const hcT = flightNow && d.facing > 0 ? dim.m3f * (1 - Math.sin(st.heading)) : 0;
      st.hc += (hcT - st.hc) * (dt > 0 ? Math.min(1, dt * 5) : 1);
      // leap
      const jumping = d.jumpT >= 0;
      if (jumping && !st.jumpWas) { d3.setAction('jump', { loop: false, speed: JUMP_SPEED }); st.act = 'jump'; st.jumpT = 0; }
      if (jumping) st.jumpT += dt;
      if (!jumping && st.jumpWas) { st.sq = 1; st.act = 'jumpdone'; }
      st.jumpWas = jumping;
      const lift = jumping ? Math.max(0, dim.k1 * d.jumpY - actionLift(st.jumpT)) : 0;
      st.sq = Math.max(0, st.sq - dt * 3.5);
      // the lunge toward the disc (eases in fast, back out slowly after the catch: never a jump in the dog's place)
      let lx = 0, ly = 0;
      if (meet > 0) {
        const P = w(dc.x, opt.gy - dc.y, _v);
        const mo = _v2.set(tx + st.hc + st.lunge.x + st.mouthRel.x, lift + st.lunge.y + st.mouthRel.y, 0);
        lx = clamp(meet * 0.5 * (P.x - mo.x + st.lunge.x), -dim.len * 0.6, dim.len * 0.6);
        if (d.jumpY > 6) ly = clamp(meet * 0.5 * (P.y - mo.y + st.lunge.y), 0, dim.h * 0.5);
      }
      const lk = dt > 0 ? Math.min(1, dt * (meet > 0 ? 9 : 3)) : 1;
      st.lunge.x += (lx - st.lunge.x) * lk; st.lunge.y += (ly - st.lunge.y) * lk;
      // pose for the phase (the jump one-shot runs its course first)
      if (!jumping) {
        let a = 'stand';
        if (ready && S.aim) a = 'bow';
        else if (ph === 'deliver') a = 'sit';
        else if (ph === 'done') a = 'sit';
        if (st.act === 'jumpdone' && a === 'stand') { st.act = 'stand'; } // (the one-shot already returns to stand)
        setAct(a);
      }
      d3.setSpeed(jumping ? Math.abs(st.vS) * 0.4 : Math.abs(st.vS));
      d3.root.position.set(st.x + st.hc + st.lunge.x, lift + st.lunge.y, 0);
      d3.root.rotation.set(0, st.heading, 0);
      const sq = 0.07 * st.sq * Math.sin(st.sq * 9);
      d3.root.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
      // crouch while the handler winds up; lean into the sprint; nose down to sniff out a dropped disc
      let posture = null;
      if (ready && S.aim) posture = { crouch: 0.25 + 0.35 * Math.min(1, S.aim.len / 300), up: 0.3 };
      else if (ph === 'fetch' && dc && Math.abs(gx(dc.x) - (st.x + dim.m3f)) < dim.len * 1.2) posture = { up: -0.85, fwd: 0.35 };
      else if (ph === 'missed' && st.phaseT < 0.55) posture = { up: -0.3, tilt: 0.25 };
      else if (meet > 0.2 && !jumping) posture = { up: 0.6 * meet };
      else if (moving && !jumping) posture = { fwd: 0.35 };
      d3.setPosture(posture);

      // ---------- face, tail, eyes
      let expr = 'happy', look = null, wag = 1;
      if (ready) { expr = 'excited'; look = handler.hand(_v); }
      else if (ph === 'flight') { expr = 'excited'; look = discG.getWorldPosition(_v); }
      else if (ph === 'caught') expr = 'blissful';
      else if (ph === 'fetch' || ph === 'return') { expr = ph === 'return' && S.scores[S.scores.length - 1]?.pts ? 'blissful' : 'happy'; look = ph === 'fetch' ? discG.getWorldPosition(_v) : (st.phaseT < 0.5 ? handler.head(_v) : null); }
      else if (ph === 'deliver') { expr = 'excited'; look = handler.head(_v); }
      else if (ph === 'missed') { expr = st.phaseT < 0.55 ? 'sad' : 'curious'; wag = st.phaseT < 0.55 ? 0.1 : 0.4; look = st.phaseT < 0.55 ? discG.getWorldPosition(_v) : handler.head(_v); }
      d3.setExpression(expr); d3.setWag(wag); d3.lookAt(look);
      d3.setPanting(ph === 'return' || ph === 'deliver' || ph === 'fetch' ? 0.8 : ph === 'flight' ? 0.4 : 0.2);

      // ---------- handler: wind-up while aiming, the throw, a cheer on a catch, a pat on delivery
      handler.update(dt, 0);
      handler.pose = 'stand'; handler.lean = 0;
      const hp = handler.root.position;
      if (S.aim) {
        const p = Math.min(1, S.aim.len / 300);
        handler.leashArm = 1; handler.leashTarget = _v.set(hp.x - 0.35 - 0.3 * p, 1.05 + 0.15 * p, hp.z + 0.75);
        handler.lean = -0.08 * p;
      } else if (ph === 'flight' && S.t < 0.6) {
        const k = sm(S.t / 0.18);
        handler.leashArm = 1 - sm((S.t - 0.3) / 0.3);
        handler.leashTarget = _v.set(hp.x - 0.6 + 1.6 * k, 1.0 + 0.55 * k, hp.z + 0.6 - 0.2 * k);
        handler.lean = 0.12 * k * (1 - sm((S.t - 0.25) / 0.35));
      } else if (ready) {
        handler.leashArm = 0.75; handler.leashTarget = _v.set(hp.x + 0.5, 1.15, hp.z + 0.5);
      } else handler.leashArm = 0;
      handler.wave = ph === 'caught' ? Math.min(1, S.t * 4) : ph === 'done' ? 1 : 0;
      if (ph === 'deliver') {
        handler.pose = 'crouch'; handler.pet = Math.min(1, st.phaseT * 3); handler.petTarget = d3.anchor('head', _v2);
      } else handler.pet = 0;
      // crowd: hop when excited
      F.crowdHop(S.excite || 0, T);
      F.update(dt, T, S, s, opt.gy);

      d3.update(dt, opt.now);
      st.mouthRel.copy(d3.anchor('mouth', _v)).sub(d3.root.position);

      // ---------- the disc
      if (dc && dc.caught && d.holding && !st.holding) {
        // caught (or picked up): into the mouth, easing in from where it really was so the snap never pops
        discG.updateMatrixWorld(true); const was = discG.getWorldPosition(new THREE.Vector3());
        d3.holdItem(discG, { kind: 'disc' }); st.holding = true;
        discG.updateMatrixWorld(true);
        const loc = discG.worldToLocal(was.clone());
        st.catchOff = { p: loc, t: 0, dur: ph === 'caught' ? 0.16 : 0.2 };
        discM.rotation.set(0, 0, 0);
      }
      if (st.holding && !d.holding) {
        // delivered: the handler takes it
        release(); st.discMode = 'given';
      }
      if (st.holding) {
        const c = st.catchOff;
        if (c) { c.t += dt; const k = 1 - sm(c.t / c.dur); discM.position.copy(c.p).multiplyScalar(k); if (c.t >= c.dur) { st.catchOff = null; discM.position.set(0, 0, 0); } }
      } else if (ph === 'flight' && dc && !dc.caught) {
        if (enter) { st.throwT = 0; st.trail.length = 0; }
        st.throwT += dt;
        const p = w(dc.x, opt.gy - dc.y, _v);
        // released from the hand: the first moments blend from the hand to the flight path
        const k = sm(st.throwT / 0.16);
        if (k < 1) { handler.hand(_v2); p.lerpVectors(_v2, p, k); }
        // closing in on the mouth: bend onto it (the dog has lunged for the other half)
        const mo = d3.anchor('mouth', new THREE.Vector3());
        st.dOff.copy(p);
        if (st.meet > 0) p.lerp(mo, st.meet);
        st.dOff.subVectors(p, st.dOff);
        discG.position.copy(p); discG.scale.setScalar(readable(p, 1 - sm((p.distanceTo(mo) - dim.len * 0.3) / (dim.len * 2.2))));
        // nose up along the path, banked a touch, spinning about its own axis
        const vx = SF * dc.vx / G.M, vy = -dc.vy * (opt.gy - dc.y > dim.hz ? dim.a : dim.k1);
        const pitch = clamp(Math.atan2(vy, Math.max(0.5, vx)) * 0.5 + 0.12, -0.5, 0.6);
        discG.rotation.set(0.45, 0, pitch, 'YXZ'); // (banked toward the camera so its face reads)
        discM.rotation.set(0, -dc.spin, 0); discM.position.set(0, 0, 0);
        st.discMode = 'fly';
      } else if (dc && dc.landed && !dc.caught) {
        // missed: it lands, skids along the grass and wobbles flat
        if (st.discMode !== 'ground') { st.discMode = 'ground'; st.missT = 0; }
        st.missT += dt;
        const wob = Math.exp(-st.missT * 3) * 0.35;
        st.dOff.multiplyScalar(Math.exp(-dt * 8)); st.dOff.y = Math.max(0, st.dOff.y);
        discG.position.set(gx(dc.x) + st.dOff.x, F.discH * flyScale * 0.5 + 0.004 + st.dOff.y, st.dOff.z);
        discG.scale.setScalar(readable(discG.position, 0));
        discG.rotation.set(wob * Math.sin(st.missT * 22), 0, wob * Math.cos(st.missT * 22), 'YXZ');
        discM.rotation.y -= dt * 18 * Math.exp(-st.missT * 2);
      } else if (st.discMode === 'given' || ph === 'deliver') {
        discToHand('R');
      } else {
        discToHand('L');
        if (ready) discG.rotation.set(0.5, 0, -0.9);
        st.discMode = 'hand';
      }
      // disc trail (world points; drawn in 2D by the event)
      if (st.discMode === 'fly') { st.trail.push(discG.position.clone()); if (st.trail.length > (st.meet > 0.2 ? 4 : 14)) st.trail.shift(); if (st.meet > 0.2 && st.trail.length > 4) st.trail.shift(); } else st.trail.length = 0;


      // ---------- camera
      s.camera3(dt, S, opt);
      // shadow box follows the dog
      F.focus(d3.root.position, Math.max(2.2, dim.len * 3));
      F.setDiscShadow(st.discMode === 'fly' || st.discMode === 'ground' ? discG.position : null, flyScale);
    },

    camera3(dt, S, opt) {
      // Look at a weighted middle of what matters, pull back until the points marked "fit" are in the play band (within
      // limits that keep the dog a readable size), then a screen-space guard keeps the dog itself inside the band.
      // The bearing swings from "behind the handler" (the throw flies away from us) to a side-on 3/4 view as the disc
      // comes down to the dog, so the leap and the snap are seen from the side. Everything eases.
      const ph = S.phase, dc = S.disc;
      const dp = d3.root.position, hh = dim.head;
      const dogC = new THREE.Vector3(dp.x, dp.y + hh * 0.55, 0);
      const pts = [[dogC, 3, true]];
      const big = (px) => dim.h * H / (2 * TANV * px); // camera distance that shows the dog px tall
      let yaw = 0.95, pitch = 0.26, k = 2.4, band = [215, H - 240], lead = 0, Dmin = big(150), Dmax = big(70), feetY = 0, feetX = 0;
      const chest = new THREE.Vector3(0, 1.15, HAND_Z), hFeet = new THREE.Vector3(0, 0, HAND_Z);
      if (ph === 'ready' || ph === 'intro') {
        // the dog big and close, the handler's throwing arm beside it; while aiming, pull back to show the landing spot
        pts[0][1] = 3;
        pts.push([handler.hand(new THREE.Vector3()), 1.0, false], [new THREE.Vector3(0.1, 0.55, HAND_Z), 0.8, true]);
        if (S.aim && S.preview) pts.push([new THREE.Vector3(gx(S.preview.x), 0, 0), 0.5, true]);
        yaw = 0.72; pitch = 0.2; Dmin = big(150); Dmax = S.aim && S.preview ? big(60) : big(Math.min(120, 48 + 150 * dim.h));
        feetY = H - 262; feetX = W * 0.66;
      } else if (ph === 'flight' && dc) {
        // follow the disc and the dog; pull back (not past a small dog) so a high throw stays in the frame
        const mx = d3.root.position.x, gxD = gx(dc.x);
        const tl = Math.abs(gxD - mx) / Math.max(0.6, Math.abs(SF * dc.vx / G.M));
        const ap = dc.vy > 0 || S.t > 0.6 ? 1 - sm((tl - 0.25) / 0.9) : 0;
        st.approach = Math.max(st.approach * Math.exp(-dt * 1), ap);
        pts.push([discG.position.clone(), 1.4 * (1 - 0.5 * st.approach), true], [new THREE.Vector3(gxD, 0, 0), 0.5, false]);
        yaw = 0.8 - 0.25 * st.approach; pitch = 0.22; k = 3.2; Dmax = big(44); band = [200, H - 230]; lead = 0.12 * (1 - st.approach);
      } else if (ph === 'caught') {
        yaw = 0.55; pitch = 0.2; k = 2.2; Dmin = big(160); Dmax = big(110); band = [230, H - 250];
      } else if (ph === 'missed' || ph === 'fetch') {
        // keep the dropped disc and the dog in frame (the disc may be far past the dog)
        // (from a little behind: the dog-to-disc line then runs up the tall screen instead of across the narrow one)
        if (dc && !dc.caught) pts.push([discG.position.clone(), 2.2, true]);
        yaw = 0.95; pitch = 0.26; k = 2.6; Dmin = big(140); Dmax = big(34); band = [240, H - 250];
      } else {
        // the run home and the hand-over: side-on, dog and handler both inside the play area
        const dl = ph === 'deliver' || ph === 'done';
        pts.push([chest, dl ? 1.6 : 0.8, true], [hFeet, 0.6, true]);
        yaw = dl ? 0.62 : 0.6; pitch = 0.22; k = 2.2; Dmax = big(dl ? Math.min(90, 40 + 90 * dim.h) : 50); Dmin = big(140); band = [225, H - 250];
      }
      Dmin = Math.min(Dmin, Dmax);
      const B = camBasis(yaw, pitch), asp = gfx.aspect || W / H;
      // weighted centre
      const T = new THREE.Vector3(); let ws = 0;
      for (const [p, wgt] of pts) { T.addScaledVector(p, wgt); ws += wgt; } T.multiplyScalar(1 / ws);
      // lead the sprint a little (the camera looks where the dog is going)
      if (lead) T.x += st.vS * lead;
      // distance that fits the spread (in screen axes) of the "fit" points
      let sx = 0, sy = 0;
      const bandH = (band[1] - band[0]) / H;
      for (const [p, , fit] of pts) { if (!fit) continue; _v.copy(p).sub(T); sx = Math.max(sx, Math.abs(_v.dot(B.right))); sy = Math.max(sy, Math.abs(_v.dot(B.up))); }
      let D = Math.max(sx / (TANV * asp * 0.8), sy / (TANV * bandH * 0.92)) * 1.1;
      D = clamp(D, Dmin, Dmax);
      // the play area is not centred on screen (HUD on top, cards below): shift the aim so its middle is the band's
      const off = (1 - (band[0] + band[1]) / H) * TANV * D; // ndc y of the band centre * half height at depth D
      T.addScaledVector(B.up, -off);
      if (!st.cam) { st.camT.copy(T); st.camD = D; st.camYaw = yaw; st.camPitch = pitch; st.cam = true; }
      else if (dt > 0) {
        const kk = 1 - Math.exp(-dt * k), ka = 1 - Math.exp(-dt * 1.8);
        st.camT.lerp(T, kk); st.camD += (D - st.camD) * (1 - Math.exp(-dt * k * 0.7));
        st.camYaw += (yaw - st.camYaw) * ka; st.camPitch += (pitch - st.camPitch) * ka;
      }
      placeCam();
      const Bc = camBasis(st.camYaw, st.camPitch);
      const nudge = (p, nx, ny, g) => {
        const depth = _v.copy(p).sub(camera.position).dot(Bc.fwd);
        st.camT.addScaledVector(Bc.right, g * nx / W * 2 * depth * TANV * asp);
        st.camT.addScaledVector(Bc.up, -g * ny / H * 2 * depth * TANV);
        placeCam();
      };
      // composition: the waiting dog stands low in the frame (the sky above is for the throw)
      if (feetY) { const p = new THREE.Vector3(dp.x, 0, 0), q = project(p); nudge(p, feetX ? q.x - feetX : 0, q.y - feetY, dt > 0 ? Math.min(1, dt * 3) : 1); }
      // guard: keep the whole dog (and a dropped disc) inside the play area (fast sprints and leaps can outrun the easing)
      const gpts = [];
      if ((ph === 'missed' || ph === 'fetch') && dc && !dc.caught) gpts.push(discG.position.clone());
      for (const p of [...gpts, new THREE.Vector3(dp.x, dp.y + hh * 1.2, 0), new THREE.Vector3(dp.x - dim.len * 0.6, dp.y, 0), new THREE.Vector3(dp.x + dim.len * 0.6, dp.y, 0)]) {
        const q = project(p), m = 24;
        const nx = q.x < m ? q.x - m : q.x > W - m ? q.x - (W - m) : 0;
        const ny = q.y < band[0] ? q.y - band[0] : q.y > band[1] ? q.y - band[1] : 0;
        if (!nx && !ny) continue;
        nudge(p, nx, ny, dt > 0 ? Math.min(1, dt * 8) : 1);
      }
    },

    dispose() {
      if (st.holding) d3.holdItem(null);
      d3.dispose(); handler.dispose();
      scene.add(discG); // (so the field's disposeTree frees the disc too)
      F.dispose();
    },
  };
  return s;
}

export { S_FIELD };
