// Manners Showcase in 3D: Lantern Hall (plank stage, velvet curtains, paper lanterns, a balcony crowd that applauds),
// the judge at his desk and your dog on the lilac show mat performing the called tricks. The poses and one-shot motions
// come from the Trick School mapping (training/stage3d.js POSE_ACT, scenes/training.js MOTION), so a trick looks the
// same at a show as at home. Signs, timers, the cue mat, judge lines and score cards stay 2D overlays (obedience.js),
// placed from the projected anchors below.
//   const st = createObedienceStage(dog, judgeLook)     (gfx.use is done by the event)
//   st.layout({ top, bottom, dogX, judgeX })            logical px: free band for the 3D, dog / judge columns
//   st.sync(dt, S)                                      S = obedience state: pose, expression, phase, applause, hold,
//                                                       card, lastTrick, cueN (a new performance), judging
//   st.centerPx() st.headPx() st.abovePx() st.judgeHeadPx() st.judgeHandPx() st.deskPx()
//   st.dispose()                                        (does not touch gfx)
import { gfx, THREE } from '../gfx/gfx.js';
import { W, H } from '../config.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { ONE_SHOTS } from '../dog3d/anim.js';
import { POSE_ACT } from '../training/stage3d.js';
import { MOTION } from '../scenes/training.js';
import { TRICKS } from '../data/tricks.js';
import { buildVenue, aim, proj, groundAt, pxPerM, personSpec, makeContact, disposeContact, mergePerson } from './venue3d.js';
import { makePerson } from '../walk3d/people3d.js';
import { kit, vcMat, roundedBox, cyl } from '../room3d/kit.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
// how far the dog turns from profile (toward the judge, on the right) to the camera, per pose (as in Trick School)
// (mostly to the camera: the tricks read 3/4 front; the head turns to the judge on the call)
const TURN = { still: 1.22, flat: 0.95, paw: 1.12, high: 1.2, beg: 1.25, move: 0.78 };
// the hall is designed for a camera this far from the dog (hall units); the whole hall scales with the real distance
const HALL_D = 8;

export function createObedienceStage(dog, judgeLook = {}) {
  const v = buildVenue('obedience');
  const camera = new THREE.PerspectiveCamera(40, gfx.aspect || W / H, 0.03, 80);
  const showMat = v.hall && v.hall.showMat, rug = v.hall && v.hall.rug;
  // ---- the dog
  const d3 = createDog3D(dog, { idle: false });
  d3.setAction('stand'); d3.setWag(0.6);
  v.scene.add(d3.root);
  const hh = d3.restAnchor('head', new THREE.Vector3()).y, len = d3.length || 0.6;
  const noseZ = d3.restAnchor('nose', new THREE.Vector3()).z, rumpZ = d3.restAnchor('rump', new THREE.Vector3()).z;
  const cz = (noseZ + rumpZ) / 2;
  // projected screen box of the standing dog at ground point g, turned to heading (logical px)
  const _c = new THREE.Vector3();
  function dogBox(g, heading) {
    const wd = Math.max(0.12, len * 0.2), sn = Math.sin(heading), cs = Math.cos(heading);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const z of [rumpZ - 0.06 * len, noseZ + 0.04 * len]) for (const x of [-wd, wd]) for (const y of [0, hh * 1.18]) {
      const q = proj(camera, _c.set(g.x + x * cs + z * sn, y, g.z - x * sn + z * cs));
      x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
    }
    return { x0, x1, y0, y1 };
  }
  // ---- the judge behind a little desk (one group, scaled to suit the framing)
  const judge = mergePerson(makePerson(personSpec(judgeLook))); // (one draw call)
  const dk = kit();
  dk.add(roundedBox(1.25, 0.82, 0.55, 0.05), '#8a5432', { p: [0, 0.41, 0] });
  dk.add(roundedBox(1.35, 0.06, 0.62, 0.03), '#6e3f24', { p: [0, 0.84, 0] });
  dk.add(roundedBox(0.82, 0.24, 0.03, 0.02), '#f6e3c8', { p: [0, 0.56, 0.285] });
  dk.add(roundedBox(0.2, 0.02, 0.28, 0.01), '#fff6ea', { p: [0.32, 0.88, 0.05], r: [0, 0.3, 0] });
  dk.add(cyl(0.03, 0.03, 0.12, 8), '#c0485a', { p: [-0.4, 0.93, 0.08] });
  const desk = dk.mesh(vcMat({ roughness: 0.7 }), { cast: false, receive: true });
  const jg = new THREE.Group(); jg.add(judge.root, desk);
  judge.root.position.set(0, 0, -0.32);
  desk.position.set(0, 0, 0.05); desk.scale.setScalar(0.8);
  const jsh = makeContact(1.7, 1.2); jg.add(jsh);
  v.scene.add(jg);

  const st = {
    L: null, heading: Math.PI / 2 - TURN.still, act: 'stand', motion: null, pending: null, cueN: -1, pose: null,
    walk: 0, off: 0, wobT: 0, expr: 'happy', home: new THREE.Vector3(), t: 0, conf: -1, reactN: -1,
  };
  const stage = {
    scene: v.scene, camera, d3, venue: v,
    layout(o) {
      const key = [o.top, o.bottom, o.dogX, o.judgeX, H].map(Math.round).join('|');
      if (st.L && st.L.key === key) return;
      st.L = { ...o, key };
      const tv = Math.tan(camera.fov * Math.PI / 360);
      // ONE composition for every dog: the dog stands at the same spot and (nearly) the same size on screen, 3/4 to the
      // camera; the hall, judge and crowd scale with the camera so the background reads the same for every breed.
      // A puppy reads a little smaller, a big dog a little bigger, never wildly. The jump (~1.5 head heights) fits.
      const band = o.bottom - o.top;
      const gy = o.bottom - Math.max(26, band * 0.08);
      const sizeK = 0.86 + 0.14 * clamp((hh - 0.32) / 0.4, 0, 1);
      const want = Math.min(band * 0.47, (gy - o.top - 24) / 1.6) * sizeK;
      const p = 0.2;
      const heading = Math.PI / 2 - TURN.still;
      let D = hh * H / (2 * tv * want), g = new THREE.Vector3(), box = null;
      for (let i = 0; i < 12; i++) { // a long dog: back off until it fits left of the judge's desk
        aim(camera, { D, p, gy });
        g = groundAt(camera, o.dogX, gy, g) || g.set(0, 0, 0);
        box = dogBox(g, heading);
        if (box.x0 < 10 || box.x1 > W * 0.6) D *= 1.06; else break;
      }
      const s = D / HALL_D;
      v.setScale(s, 0);
      v.fitWings(camera, 40);
      st.home.copy(g);
      d3.root.position.copy(g);
      st.s = s;
      // the show mat and the rug under the dog
      const lx = g.x / s, lz = g.z / s;
      if (showMat) { const r = Math.max(len * 1.2, hh * 1.6) / 2 / (2.6 * s); showMat.scale.set(r, 1, r); showMat.position.set(lx, 0, lz + cz / s); }
      if (rug) rug.position.set(lx * 0.5, 0.004, lz - 1.2);
      // the judge behind his desk, a little behind the dog and to the right, clear of the dog (desk never overlaps)
      const jz = g.z - 0.35 * s;
      const fp = new THREE.Vector3(0, 0, jz), pxm = pxPerM(camera, fp);
      const feetY = proj(camera, fp).y, jWant = clamp(feetY - (o.top + 150), 110, band * 0.52);
      const js = clamp(jWant / (1.85 * pxm), 0.1, 2);
      const halfDesk = 0.7 * js * pxm;
      const jx = Math.max(o.judgeX, box.x1 + halfDesk + 4);
      jg.position.set(0, 0, jz); jg.scale.setScalar(js); jg.rotation.y = -0.8; st.jRot = -0.8;
      for (let i = 0; i < 4; i++) { const q = proj(camera, jg.position); jg.position.x += (jx - q.x) / Math.max(1, pxPerM(camera, jg.position)); }
      st.js = js; st.cam = { D, p, gy };
      const span = Math.max(len, hh * 1.6) * 1.2 + 0.2;
      v.lights.focus(_v.copy(g).setY(hh * 0.4), span);
    },
    sync(dt, S) {
      st.t += dt;
      const t = st.t;
      // the first moments: the camera eases in from a little wider (out of the venue intro)
      if (st.cam && st.t < 1.0 + dt) { const u = clamp(st.t / 1.0, 0, 1), e = 1 - Math.pow(1 - u, 3); aim(camera, { ...st.cam, D: st.cam.D * (1.22 - 0.22 * e) }); }
      // ---- new performance or pose change -> action
      const trick = S.lastTrick && TRICKS[S.lastTrick];
      const newCue = S.cueN !== st.cueN;
      if (newCue || S.pose !== st.pose) {
        st.cueN = S.cueN; const prev = st.pose; st.pose = S.pose;
        if (st.motion && !newCue) st.pending = S.pose;   // let a spin / roll / jump finish before settling
        else start(S.pose, trick, newCue || prev == null);
      }
      // ---- a missed cue with nothing performed: head tilt, then sit and stare (puzzled)
      const rx = S.react;
      if (rx && rx.n !== st.reactN) {
        st.reactN = rx.n;
        st.conf = !rx.ok && !st.motion && (S.pose === 'stand' || S.pose === 'sit' || S.pose == null) ? 0 : -1;
        st.happy = rx.ok ? 0 : -1;
      }
      if (st.conf >= 0) {
        if (S.phase !== 'perform') { st.conf = -1; start(S.pose, null, false); }
        else {
          const c0 = st.conf; st.conf += dt;
          if (c0 < 0.55 && st.conf >= 0.55) setAct('sit');
          if (c0 < 0.05 && st.conf >= 0.05) d3.setExpression('curious');
        }
      }
      if (st.motion) {
        const m = st.motion; m.t += dt;
        if (m.t >= m.dur) { st.motion = null; const after = st.pending || m.after; st.pending = null; start(after, null, false); }
      }
      // ---- moving tricks: crawl forward, back up / wander, then home
      let speed = 0;
      if (st.walk > 0) {
        st.walk -= dt;
        const dir = st.act === 'crawl' ? 1 : -1, sp = (st.act === 'crawl' ? 0.16 : 0.22) * Math.max(0.5, hh / 0.5);
        st.off += dir * sp * dt; speed = dir * sp;
        if (st.walk <= 0 && st.act === 'crawl') setAct('lie');
      } else if (Math.abs(st.off) > 1e-3) { const sp = 0.25 * Math.max(0.5, hh / 0.5), step = Math.min(Math.abs(st.off), sp * dt); speed = -Math.sign(st.off) * step / Math.max(dt, 1e-4); st.off -= Math.sign(st.off) * step; }
      // ---- heading: 3/4 to the camera, turned toward the judge
      const flat = st.act === 'playdead' || (st.motion && st.motion.kind === 'roll');
      const tgt = Math.PI / 2 - (st.walk > 0 || Math.abs(speed) > 0.01 ? TURN.move : flat ? TURN.flat : st.act === 'highfive' ? TURN.high : st.act === 'shake' ? TURN.paw : st.act === 'beg' ? TURN.beg : TURN.still);
      const prevH = st.heading;
      st.heading += wrapA(tgt - st.heading) * Math.min(1, dt * 5);
      d3.setTurn(dt > 0 ? (st.heading - prevH) / dt : 0);
      d3.setSpeed(st.act === 'crawl' ? Math.abs(speed) : speed);
      // wobbling in a Stay: a nervous shuffle on the spot
      const sh = S.hold && S.hold.shake > 0 ? S.hold.shake : 0;
      const jx = Math.sin(t * 38) * 0.035 * hh * sh;
      const fx = Math.sin(st.heading), fz = Math.cos(st.heading);
      d3.root.position.set(st.home.x + fx * st.off + jx + cz * (Math.sin(tgt) - Math.sin(st.heading)), 0, st.home.z + fz * st.off + cz * (Math.cos(tgt) - Math.cos(st.heading)));
      d3.root.rotation.set(0, st.heading, 0);
      const cf = st.conf >= 0 ? st.conf : -1;
      d3.setPosture(sh > 0 ? { side: Math.sin(t * 19) * 0.12 * sh, tilt: 0.15 * sh }
        : cf >= 0 ? { tilt: (cf < 0.55 ? 0.45 : -0.42) * clamp(cf * 4, 0, 1) + Math.sin(t * 2.2) * 0.05, up: cf < 0.55 ? 0.1 : -0.15, fwd: -0.15 } : null);
      // ---- face, tail, gaze
      const ex = S.expression || 'happy';
      if (ex !== st.expr) { st.expr = ex; d3.setExpression(ex); }
      d3.setWag(cf >= 0 ? 0.05 : ex === 'excited' ? 1 : ex === 'neutral' ? 0.3 : 0.55);
      // gaze: to the judge on the call (a head turn, never a craned chin: the point is kept near head height), to the
      // camera while you cue and while it performs; a puzzled stare straight out of the screen when it missed
      const headY = d3.root.position.y + hh;
      if (S.phase === 'call' || (S.phase === 'perform' && S.t > 1.2 && cf < 0)) { judge.head(_v).lerp(camera.position, 0.45); _v.y = Math.min(_v.y, headY + hh * 0.5); d3.lookAt(_v); }
      else { _v.copy(camera.position); _v.y = Math.min(_v.y, headY + Math.max(0.15, hh * 0.6)); d3.lookAt(_v); }
      d3.update(dt, Date.now());
      // ---- judge: holds up the score card, otherwise idles
      st.cardUp = S.card && S.card.t < 1.8 ? Math.min(1, S.card.t * 5) : Math.max(0, (st.cardUp || 0) - dt * 4);
      // judge body language: leans in and points at the dog on the call, nods at a good trick, a slow head shake at a
      // miss, a little sway the rest of the time
      const good = S.phase === 'perform' && S.react && S.react.ok, bad = S.phase === 'perform' && S.react && !S.react.ok;
      judge.lean = S.phase === 'call' ? 0.12 * Math.min(1, S.t * 4) : good && S.t > 0.3 && S.t < 1.6 ? Math.max(0, Math.sin((S.t - 0.3) * 9.6)) * 0.13 : 0.02 * Math.sin(t * 1.1);
      judge.leashArm = S.phase === 'call' ? Math.min(1, S.t * 3) * 0.9 : Math.max(0, (judge.leashArm || 0) - dt * 3);
      if (judge.leashArm > 0) judge.leashTarget = d3.anchor('head', _v2);
      const shakeH = bad && S.t > 0.4 && S.t < 1.8 ? Math.sin((S.t - 0.4) * 11) * 0.22 : 0;
      jg.rotation.y = (st.jRot ?? -0.8) + shakeH + Math.sin(t * 0.7) * 0.04;
      judge.update(dt, 0);
      if (st.cardUp > 0) { // the right arm goes up holding the card
        const arm = findArm(judge); if (arm) arm.rotation.set(-0.15 * st.cardUp, 0, -2.5 * st.cardUp);
      }
      v.update(dt, clamp(S.applause || 0, 0, 1));
    },
    // ---- projected anchors (logical px)
    confused() { return st.conf >= 0; },
    centerPx() { const a = d3.anchor('back', new THREE.Vector3()), b = d3.anchor('belly', _v); return proj(camera, a.lerp(b, 0.5)); },
    headPx() { return proj(camera, d3.anchor('head', _v)); },
    abovePx() { d3.anchor('head', _v); return proj(camera, _v); }, // the top of the head, where it is now
    rootPx() { return proj(camera, d3.root.position); },
    judgeHeadPx() { return proj(camera, judge.head(_v)); },
    judgeHandPx() { const a = findArm(judge); if (a) { a.updateWorldMatrix(true, false); _v.set(0, -0.62, 0).applyMatrix4(a.matrixWorld); return proj(camera, _v); } return stage.judgeHeadPx(); },
    deskPx() { desk.updateWorldMatrix(true, false); _v.set(0, 0.56, 0.3).applyMatrix4(desk.matrixWorld); return proj(camera, _v); },
    dispose() {
      d3.dispose(); judge.dispose(); disposeContact(jsh);
      desk.geometry.dispose(); desk.material.dispose(); jg.removeFromParent();
      v.dispose();
    },
  };

  function setAct(a, o = {}) { d3.setAction(a, o); st.act = a; }
  // pose (+ the trick that caused it) -> dog3d action, as in Trick School
  function start(pose, trick, fresh) {
    st.walk = 0;
    if (MOTION[pose] && fresh !== false) {
      const m = MOTION[pose], k = pose, dur = ONE_SHOTS[k] || m.dur;
      d3.setAction(k, { loop: false, hold: true, speed: dur / Math.max(0.3, m.dur) });
      st.act = k; st.motion = { kind: k, t: 0, dur: m.dur, after: m.after };
      return;
    }
    if (MOTION[pose]) pose = MOTION[pose].after;
    let act = POSE_ACT[pose] || 'stand';
    if (trick && trick.act === 'lift' && pose === 'shake') act = 'highfive';
    if (trick && trick.act === 'crawl' && pose === 'lie' && fresh) { act = 'crawl'; st.walk = 1.6; }
    if (pose === 'walk' && fresh) st.walk = trick && trick.act === 'backup' ? 2.0 : 1.2;
    if (trick && trick.sound === 'bark' && fresh) d3.bark();
    // (high five: the far paw goes up, so it rises clear of the face; shake: the near paw)
    setAct(act, { side: act === 'highfive' ? 'L' : 'R' });
  }
  return stage;
}

// the person's right arm group (people3d builds: torso, thighs, shins, then the two arms; armR is the last)
function findArm(p) {
  if (p._armR !== undefined) return p._armR;
  let arms = [];
  p.root.traverse(o => { if (o.isGroup && o !== p.root && o.children.length === 1 && o.children[0].isMesh && o.position.y > 1.2) arms.push(o); });
  p._armR = arms.length ? arms[arms.length - 1] : null;
  return p._armR;
}
