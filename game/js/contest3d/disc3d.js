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
//   st.wMouth() st.wHead() st.wHand() st.wDogGround() st.wGround(x2d)   world anchors (fresh Vector3) for pinned fx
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
const FOV = 50, TANV = Math.tan(FOV * Math.PI / 360);
const CAM_YAW = 1.2;           // camera bearing: 0 = square side-on, PI/2 = straight down the field from behind
const HAND_Z = -0.85;          // handler stands off the lane on the far side: a step further from the camera than the dog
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
  // (held a touch bigger than the grip's fit so the bold red disc reads in the mouth)
  const HELD_K = 1.3;
  d3.holdItem(discG, { kind: 'disc' }); const heldScale = discG.scale.x * HELD_K; d3.holdItem(null); scene.add(discG);
  const flyScale = Math.max(heldScale, 0.105 * SF / S_FIELD / F.discR);

  measure();
  gfx.use({ scene, camera });

  const st = {
    heading: -Math.PI / 2 + 0.5, x: dim.homeRoot, lift: 0, vS: 0, act: 'stand', jumpWas: false, jumpT: 0,
    holding: false, held: null, catchOff: null, phase: null, cam: null, discMode: 'hand', missT: 0, sq: 0,
    camPos: new THREE.Vector3(), camD: 6, camYaw: CAM_YAW, camPitch: 0.3, fxT: 0, throwT: -1, trail: [],
    hc: 0, lunge: new THREE.Vector2(), mouthRel: new THREE.Vector3(), dOff: new THREE.Vector3(), meet: 0, approach: 0,
    bend: new THREE.Vector3(), discNear: 0, shift: 0, prox: 0,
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
  // the near-home shift dogX applies to a dog whose mouth is at 2D x (the camera aims flight points with it)
  const offAt = (x2d) => dim.off0 * (1 - sm((gx(x2d) - gx(G.HOME_X + G.mouthDX)) / dim.L));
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
    camera.position.copy(st.camPos);
    camera.lookAt(_v.copy(st.camPos).add(B.fwd));
    camera.updateMatrixWorld();
  }
  // Exact perspective fit. Each point p must land inside its own screen box [x0,x1] x [y0,y1] (logical px) and at least
  // `near` in front of the camera. For a fixed bearing those are linear in the camera position (right, up, forward
  // coordinates), so the closest camera that fits them all has a closed form: the forward coordinate is capped by every
  // pair of opposing bounds, then right/up each get an interval.
  function fitter(B, pts) {
    const asp = gfx.aspect || W / H, tx = TANV * asp;
    const P = pts.map(o => ({
      R: o.p.dot(B.right), U: o.p.dot(B.up), F: o.p.dot(B.fwd), near: o.near || 0.4,
      alo: ((o.x0 ?? 0) / W * 2 - 1) * tx, ahi: ((o.x1 ?? W) / W * 2 - 1) * tx,
      bhi: (1 - 2 * (o.y0 ?? 0) / H) * TANV, blo: (1 - 2 * (o.y1 ?? H) / H) * TANV,
    }));
    let cf = Infinity;
    for (const i of P) {
      cf = Math.min(cf, i.F - i.near);
      for (const j of P) {
        if (j.ahi - i.alo > 1e-6) cf = Math.min(cf, ((i.R - i.alo * i.F) - (j.R - j.ahi * j.F)) / (j.ahi - i.alo));
        if (j.bhi - i.blo > 1e-6) cf = Math.min(cf, ((i.U - i.blo * i.F) - (j.U - j.bhi * j.F)) / (j.bhi - i.blo));
      }
    }
    const iv = (f) => {
      let Lr = -Infinity, Ur = Infinity, Lu = -Infinity, Uu = Infinity;
      for (const i of P) {
        const z = i.F - f;
        Lr = Math.max(Lr, i.R - i.ahi * z); Ur = Math.min(Ur, i.R - i.alo * z);
        Lu = Math.max(Lu, i.U - i.bhi * z); Uu = Math.min(Uu, i.U - i.blo * z);
      }
      return { Lr, Ur, Lu, Uu };
    };
    return { cf, iv };
  }
  const box = (p, x0, x1, y0, y1, near) => ({ p, x0, x1, y0, y1, near });
  const mid = (a, b) => (a <= b ? (a + b) / 2 : (a + b) / 2);
  const clampIv = (v, a, b) => (a > b ? (a + b) / 2 : clamp(v, a, b));

  // ---- disc pose helpers
  function discToHand(hand = 'L') {
    const p = hand === 'L' ? handler.hand(_v) : handler.handR(_v);
    discG.position.copy(p); discG.position.y -= 0.02;
    discG.rotation.set(0.2, 0, -0.5); discG.scale.setScalar(flyScale);
    discM.position.set(0, 0, 0); discM.rotation.set(0, 0, 0);
  }
  // a disc far from the camera is drawn a little bigger (never under ~11 px across... radius) so it always reads; near
  // the dog's mouth (near = 1) it eases back to its true size for the catch
  // (radius never under ~13 px in the sky, easing to ~8 px at the mouth: the disc always reads as a bold red dot)
  function readable(p, near) {
    near = clamp(near, 0, 1);
    const depth = Math.max(0.3, _v3.copy(p).sub(camera.position).dot(camera.getWorldDirection(_v2)));
    const perPx = depth * 2 * TANV / H / F.discR;
    return Math.min(Math.max(flyScale + (heldScale - flyScale) * near, perPx * (13 - 5 * near)), Math.max(perPx * 19, heldScale * near));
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
    // the free disc's radius on screen (logical px)
    discRpx() { discG.getWorldPosition(_v2); const depth = Math.max(0.3, _v2.sub(camera.position).dot(camera.getWorldDirection(_v3))); return discG.scale.x * F.discR * H / (depth * 2 * TANV); },
    groundPx(x2d) { return project(_v2.set(gx(x2d), 0, 0)); },
    // world anchors (fresh vectors) for effects that must stay pinned to the scene while the camera moves
    wMouth() { return d3.anchor('mouth', new THREE.Vector3()); },
    wHead() { return d3.anchor('head', new THREE.Vector3()); },
    wHand() { return handler.hand(new THREE.Vector3()); },
    wDogGround() { const p = d3.root.position; return new THREE.Vector3(p.x + dim.m3f * 0.2 * Math.sin(st.heading), 0.02, p.z); },
    wGround(x2d) { return new THREE.Vector3(gx(x2d), 0.02, 0); },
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
      let meet = 0, prox = 0;
      if (flightNow && G.reach) {
        const mx = d.x + (d.facing >= 0 ? 1 : -1) * G.mouthDX, my = opt.gy - G.mouthH - d.jumpY;
        // (as the game's own test: a disc below the mouth inside the reach is swept or scooped up, so only the
        // horizontal gap counts there)
        const e = Math.hypot((dc.x - mx) / G.reach, Math.min(0, dc.y - my) / (G.reach * 1.15));
        meet = (1 - sm((e - 1) / 3)) * sm((S.t - 0.3) / 0.2);
        prox = (1 - sm((e - 1) / 7)) * sm((S.t - 0.2) / 0.4);   // (a wider, earlier ramp than meet)
      }
      st.meet = meet; st.prox = prox;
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
      { const hy = ready && !S.aim ? 0.75 : Math.PI / 2 + 0.18; handler.root.rotation.y += wrapA(hy - handler.root.rotation.y) * (dt > 0 ? Math.min(1, dt * 6) : 1); }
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
        d3.holdItem(discG, { kind: 'disc' }); st.holding = true; discG.scale.multiplyScalar(HELD_K);
        discG.updateMatrixWorld(true);
        const loc = discG.worldToLocal(was.clone());
        st.catchOff = { p: loc, t: 0, dur: (ph === 'caught' ? 0.16 : 0.2) + clamp(loc.length() * discG.scale.x / dim.len - 0.5, 0, 1) * 0.14 }; // (a longer reach: a slower, smooth pull)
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
        // closing in on the mouth: a smoothed, gradual pull toward it (the dog lunges for half the gap and the catch
        // snap eases the last bit), so the path stays one smooth curve with no hook at the end
        if (enter) { st.bend.set(0, 0, 0); st.shift = 0; }
        // near home the dog stands a step off its 2D spot (dogX): as the disc comes to it, the disc slides over by the
        // same amount, early and slowly, so the dog and the disc meet without a late bend
        const offD = dogX(d.x) - (gx(d.x + G.mouthDX) - dim.m3f);
        st.shift += (offD * st.prox - st.shift) * (dt > 0 ? Math.min(1, dt * 6) : 1);
        p.x += st.shift;
        const mo = d3.anchor('mouth', new THREE.Vector3());
        _v3.subVectors(mo, p).multiplyScalar(0.85 * sm(st.meet));
        st.bend.lerp(_v3, dt > 0 ? Math.min(1, dt * 18) : 1);
        p.add(st.bend); st.dOff.copy(st.bend); st.dOff.x += st.shift;
        discG.position.copy(p); st.discNear = 1 - sm((p.distanceTo(mo) - dim.len * 0.3) / (dim.len * 2.2));
        // its face turned mostly toward the camera (a bold red dot, never a thin edge-on sliver), nose up a touch along
        // the path, spinning about its own axis
        const vx = SF * dc.vx / G.M, vy = -dc.vy * (opt.gy - dc.y > dim.hz ? dim.a : dim.k1);
        _v2.subVectors(camera.position, p).normalize().multiplyScalar(0.8);
        _v2.y += 0.35; _v2.x -= clamp(vy / Math.max(0.5, Math.abs(vx) + Math.abs(vy)), -1, 1) * 0.2; _v2.normalize();
        discG.quaternion.setFromUnitVectors(_v3.set(0, 1, 0), _v2);
        discM.rotation.set(0, -dc.spin, 0); discM.position.set(0, 0, 0);
        st.discMode = 'fly';
      } else if (dc && dc.landed && !dc.caught) {
        // missed: it lands, skids along the grass and wobbles flat
        if (st.discMode !== 'ground') { st.discMode = 'ground'; st.missT = 0; }
        st.missT += dt;
        const wob = Math.exp(-st.missT * 3) * 0.35;
        st.dOff.multiplyScalar(Math.exp(-dt * 8)); st.dOff.y = Math.max(0, st.dOff.y);
        discG.position.set(gx(dc.x) + st.dOff.x, F.discH * flyScale * 0.5 + 0.004 + st.dOff.y, st.dOff.z);
        st.discNear = 0;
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
      if (st.discMode === 'fly') { st.trail.push(discG.position.clone()); while (st.trail.length > 9) st.trail.shift(); } else st.trail.length = 0;


      // ---------- camera
      s.camera3(dt, S, opt);
      // shadow box follows the dog
      F.focus(d3.root.position, Math.max(2.2, dim.len * 3));
      // the free disc: screen-readable size (now that the camera is placed), a soft glow behind it, a shadow dot below
      const free = !st.holding && (st.discMode === 'fly' || st.discMode === 'ground');
      if (free) discG.scale.setScalar(readable(discG.position, st.discNear));
      const gl = F.discGlow; gl.visible = free;
      if (free) {
        const r = discG.scale.x * F.discR;
        gl.position.copy(discG.position).addScaledVector(camera.getWorldDirection(_v2), r * 1.2);
        gl.scale.setScalar(r * (st.discMode === 'fly' ? 3.6 : 3.0) * (1 - 0.3 * st.discNear));
        gl.material.opacity = st.discMode === 'fly' ? 0.7 : 0.5;
      }
      F.setDiscShadow(free ? discG.position : null, free ? discG.scale.x : flyScale);
    },

    camera3(dt, S, opt) {
      // Every phase is a list of points, each with the screen box it must stay inside; fitter() finds the closest camera
      // on the phase's bearing that shows them all (exact perspective), the camera eases there, and then a hard guard
      // re-fits the must-see points (the dog, and the flying disc) on the eased camera, so they are never off-screen.
      // In flight the points are the disc, where it will be over the next ~0.6 s (its path is known at the throw), the
      // dog and the spot it is running to: the camera leads the throw and the sprint instead of chasing them.
      const ph = S.phase, dc = S.disc, gy = opt.gy;
      const dp = d3.root.position, hh = dim.head, L = dim.len;
      const big = (px) => Math.max(dim.h, dim.len * 0.75) * H / (2 * TANV * px); // camera distance: the dog ~px big
      const TOP = 150, BOT = H - 250;                   // play area: under the HUD, over the throw cards
      const dogBox = (x0, x1, y0, y1, maxPx) => [
        box(new THREE.Vector3(dp.x, dp.y + hh * 1.15, 0), x0, x1, y0, y1, big(maxPx)),
        box(new THREE.Vector3(dp.x - L * 0.62, dp.y + hh * 0.4, 0), x0, x1, y0, y1, big(maxPx)),
        box(new THREE.Vector3(dp.x + L * 0.62, dp.y + hh * 0.4, 0), x0, x1, y0, y1, big(maxPx)),
        box(new THREE.Vector3(dp.x, dp.y - 0.01, L * 0.3), x0, x1, y0, y1, big(maxPx)),
        box(new THREE.Vector3(dp.x, dp.y - 0.01, -L * 0.3), x0, x1, y0, y1, big(maxPx)),
      ];
      // the live body (nose, head, tail, paws): the hard guard keeps the whole dog in frame whatever the pose
      const liveBox = (x0, x1, y0, y1) => {
        const b = ['nose', 'head', 'tail', 'pawL', 'pawR', 'back'].map(n => {
          const a = d3.anchor(n, new THREE.Vector3()); if (n === 'head') a.y += dim.h * 0.25; return box(a, x0, x1, y0, y1, 0.3);
        });
        if (st.holding) b.push(box(discG.getWorldPosition(new THREE.Vector3()), x0 + 14, x1 - 14, y0, y1, 0.3)); // (and the disc it carries)
        return b;
      };
      const hp = handler.root.position, headY = handler.head(_v).y + 0.22;
      const handlerBox = (x0, x1, y0, y1) => [
        box(new THREE.Vector3(hp.x - 0.25, headY, hp.z), x0, x1, y0, y1), box(new THREE.Vector3(hp.x + 0.25, headY, hp.z), x0, x1, y0, y1),
        box(new THREE.Vector3(hp.x - 0.2, 0, hp.z + 0.2), x0, x1, y0, y1), box(new THREE.Vector3(hp.x + 0.25, 0, hp.z - 0.2), x0, x1, y0, y1),
      ];
      let yaw, pitch, k = 3, pts, guard, low = 0.6;
      const flying = ph === 'flight' && dc && !dc.caught;
      if (ph === 'ready' || ph === 'intro') {
        // the handler whole on the left, the dog big in front, the reach band running away up the field to its flag;
        // while aiming the landing spot and the top of the arc join in
        yaw = ph === 'intro' ? 0.9 : S.aim ? 0.75 : -0.12; pitch = ph === 'intro' ? 0.2 : S.aim ? 0.08 : 0.1; k = 2.6; low = 0.7;
        const xr = gx(G.X0 + S.reachM * G.M);
        // (the intro is the overview out to the reach flag; ready comes in close and nearly side-on: the dog big in front,
        // the handler only partly in shot on the left (his throwing hand and the disc always); aiming pulls back)
        pts = ph === 'intro' ? [...handlerBox(14, W * 0.5, TOP + 20, BOT), ...dogBox(W * 0.3, W - 18, TOP + 60, BOT, 210)]
          : [box(handler.hand(new THREE.Vector3()), 14, W * 0.27, TOP + 60, BOT - 60), ...dogBox(W * 0.26, W - 24, TOP + 80, BOT, 280)];
        if (ph === 'intro') pts.push(box(new THREE.Vector3(xr, F.flagH, F.laneHW), 30, W - 30, TOP + 30, BOT), box(new THREE.Vector3(xr, 0, -F.laneHW), 30, W - 30, TOP + 30, BOT));
        if (S.aim && S.preview) {
          pts.push(box(new THREE.Vector3(gx(S.preview.x), 0, 0), 30, W - 30, TOP + 20, BOT));
          const ap = S.preview.arc && S.preview.arc.apex;
          if (ap) { const ax = S.preview.arc.reduce((m, q) => (gy - q.y > gy - m.y ? q : m), S.preview.arc[0]); pts.push(box(w(ax.x, ap, new THREE.Vector3()), 30, W - 30, TOP, BOT)); }
        }
        guard = [...dogBox(8, W - 8, 112, H - 205, 1e3), ...liveBox(8, W - 8, 112, H - 205), box(handler.hand(new THREE.Vector3()), 10, W - 10, 112, H - 205)];
      } else if (flying) {
        // early: from behind the handler (the throw flies away up the screen); as it comes down, swing side-on
        const tl = S.landing ? Math.max(0, S.landing.t - S.t) : 1;
        const ap = sm(1 - (tl - 0.15) / 0.9);
        st.approach = Math.max(st.approach, ap);
        // from behind and to the side of the handler at the release (the throw flies away up the screen), swinging
        // side-on as it comes down; the camera looks a touch up so most of the flight is against the sky. The path
        // ahead is known, so the camera leads it from the first frame (the disc never rides the screen edge) and the
        // handler is free to drop out of the shot
        yaw = 0.92 - 0.37 * st.approach; pitch = 0.07 + 0.09 * st.approach; low = 0.9;
        k = st.phaseT < 0.8 ? 8 : 4.5;
        const dBox = [40, W - 70, TOP + 10, BOT - 60];
        pts = [box(discG.position.clone(), ...dBox), ...dogBox(24, W - 24, TOP + 30, BOT, 230)];
        if (S.path) for (const q of S.path) if (q.t > S.t && q.t < S.t + 0.6) { const v = w(q.x, gy - q.y, new THREE.Vector3()); v.x += offAt(q.x) * st.prox; pts.push(box(v, ...dBox)); }
        if (S.landing && tl < 1.1) {
          // the catch spot: where the dog's mouth meets the disc (lead the sprint so the catch is never at the edge)
          const lx = gx(S.landing.x) + offAt(S.landing.x);
          pts.push(box(new THREE.Vector3(lx + L * 0.3, dim.m3 + dim.h * 0.3, 0), 40, W - 40, TOP + 20, BOT),
            box(new THREE.Vector3(lx - L * 0.9, 0, 0), 40, W - 40, TOP + 20, BOT));
        }
        guard = [box(discG.position.clone(), 30, W - 30, 116, H - 215), ...dogBox(10, W - 10, 116, H - 205, 1e3), ...liveBox(6, W - 6, 112, H - 200)];
      } else if (ph === 'caught' || (ph === 'flight' && dc && dc.caught)) {
        yaw = 0.55; pitch = 0.16; k = 2.4;
        pts = dogBox(50, W - 50, 240, BOT, 190);
        guard = [...dogBox(12, W - 12, 190, H - 205, 1e3), ...liveBox(8, W - 8, 150, H - 200)];
      } else if (ph === 'missed' || ph === 'fetch') {
        yaw = 0.9; pitch = 0.22; k = 2.6;
        pts = dogBox(40, W - 40, TOP + 60, BOT, 150);
        if (dc && !dc.caught) pts.push(box(discG.position.clone(), 40, W - 40, TOP + 60, BOT));
        guard = [...dogBox(10, W - 10, 116, H - 205, 1e3), ...liveBox(8, W - 8, 112, H - 200), ...(dc && !dc.caught ? [box(discG.position.clone(), 20, W - 20, 116, H - 205)] : [])];
      } else {
        // the run home and the hand-over: side-on, dog and handler both whole
        const dl = ph === 'deliver' || ph === 'done';
        yaw = dl ? 0.4 : 0.6; pitch = 0.2; k = 2.4;
        // (on the long trot back the camera stays with the dog; the handler joins the shot as it gets close)
        pts = dogBox(dl ? W * 0.3 : 40, W - 40, TOP + 60, BOT, dl ? 200 : 120);
        // (room ahead of the trotting dog: the camera leads it home, the nose and the disc never at the edge)
        if (!dl && Math.abs(st.vS) > 0.25) pts.push(box(new THREE.Vector3(dp.x + Math.sign(st.vS) * L * 1.3, dim.m3, 0), 40, W - 40, TOP + 60, BOT));
        if (dl || Math.abs(dp.x - handler.root.position.x) < 2.2 + dim.len * 2) pts.push(...handlerBox(14, dl ? W * 0.55 : W - 14, TOP + 30, BOT));
        guard = [...dogBox(10, W - 10, 116, H - 205, 1e3), ...liveBox(8, W - 8, 112, H - 200)];
      }
      // the target camera for this frame
      const B = camBasis(yaw, pitch), fit = fitter(B, pts), iv = fit.iv(fit.cf);
      const cr = mid(iv.Lr, iv.Ur), cu = iv.Lu <= iv.Uu ? iv.Lu + (iv.Uu - iv.Lu) * low : mid(iv.Lu, iv.Uu);
      const T = new THREE.Vector3().addScaledVector(B.right, cr).addScaledVector(B.up, cu).addScaledVector(B.fwd, fit.cf);
      if (!st.cam) { st.camPos.copy(T); st.camYaw = yaw; st.camPitch = pitch; st.cam = true; }
      else if (dt > 0) {
        st.camPos.lerp(T, 1 - Math.exp(-dt * k));
        const ka = 1 - Math.exp(-dt * (flying && st.phaseT < 0.8 ? 5 : 2.2));
        st.camYaw += (yaw - st.camYaw) * ka; st.camPitch += (pitch - st.camPitch) * ka;
      }
      // hard guard on the eased camera: pull back / slide just enough that the must-see points are inside
      const Bc = camBasis(st.camYaw, st.camPitch), g = fitter(Bc, guard);
      let fr = st.camPos.dot(Bc.right), fu = st.camPos.dot(Bc.up), ff = st.camPos.dot(Bc.fwd);
      ff = Math.min(ff, g.cf, dp.dot(Bc.fwd) - big(300));
      const gi = g.iv(ff);
      fr = clampIv(fr, gi.Lr, gi.Ur); fu = clampIv(fu, gi.Lu, gi.Uu);
      st.camPos.set(0, 0, 0).addScaledVector(Bc.right, fr).addScaledVector(Bc.up, fu).addScaledVector(Bc.fwd, ff);
      placeCam();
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
