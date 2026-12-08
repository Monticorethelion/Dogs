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
import { buildVenue, aim, proj, groundAt, pxPerM, spotFor, personSpec, makeContact, disposeContact } from './venue3d.js';
import { makePerson } from '../walk3d/people3d.js';
import { kit, vcMat, roundedBox, cyl } from '../room3d/kit.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
// how far the dog turns from profile (toward the judge, on the right) to the camera, per pose (as in Trick School)
const TURN = { still: 0.62, flat: 0.45, paw: 0.5, high: 0.62, beg: 0.5, move: 0.3 };

export function createObedienceStage(dog, judgeLook = {}) {
  const v = buildVenue('obedience');
  const camera = new THREE.PerspectiveCamera(32, gfx.aspect || W / H, 0.03, 80);
  const showMat = v.root.getObjectByName('showMat');
  // ---- the dog
  const d3 = createDog3D(dog, { idle: false });
  d3.setAction('stand'); d3.setWag(0.6);
  v.scene.add(d3.root);
  const hh = d3.restAnchor('head', new THREE.Vector3()).y, len = d3.length || 0.6;
  const cz = (d3.restAnchor('nose', new THREE.Vector3()).z + d3.restAnchor('rump', new THREE.Vector3()).z) / 2;
  // ---- the judge behind a little desk (one group, scaled to suit the framing)
  const judge = makePerson(personSpec(judgeLook));
  judge.root.traverse(o => { if (o.isMesh) o.castShadow = false; });
  const dk = kit();
  dk.add(roundedBox(1.25, 0.82, 0.55, 0.05), '#8a5432', { p: [0, 0.41, 0] });
  dk.add(roundedBox(1.35, 0.06, 0.62, 0.03), '#6e3f24', { p: [0, 0.84, 0] });
  dk.add(roundedBox(0.82, 0.24, 0.03, 0.02), '#f6e3c8', { p: [0, 0.56, 0.285] });
  dk.add(roundedBox(0.2, 0.02, 0.28, 0.01), '#fff6ea', { p: [0.32, 0.88, 0.05], r: [0, 0.3, 0] });
  dk.add(cyl(0.03, 0.03, 0.12, 8), '#c0485a', { p: [-0.4, 0.93, 0.08] });
  const desk = dk.mesh(vcMat({ roughness: 0.7 }), { cast: false, receive: true });
  const jg = new THREE.Group(); jg.add(judge.root, desk);
  judge.root.position.set(0, 0, -0.38);
  desk.position.set(0, 0, 0.05);
  const jsh = makeContact(1.7, 1.2); jg.add(jsh);
  v.scene.add(jg);

  const st = {
    L: null, heading: Math.PI / 2 - TURN.still, act: 'stand', motion: null, pending: null, cueN: -1, pose: null,
    walk: 0, off: 0, wobT: 0, expr: 'happy', home: new THREE.Vector3(), t: 0,
  };
  const stage = {
    scene: v.scene, camera, d3, venue: v,
    layout(o) {
      const key = [o.top, o.bottom, o.dogX, o.judgeX, H].map(Math.round).join('|');
      if (st.L && st.L.key === key) return;
      st.L = { ...o, key };
      const tv = Math.tan(camera.fov * Math.PI / 360);
      // one framing per dog for every trick: the standing dog fills ~45% of the band (a puppy a bit less), the jump
      // (~1.5 head heights) and a roll (about a body length across) always fit
      const band = o.bottom - o.top;
      v.setScale(clamp(Math.sqrt(hh / 0.8), 0.5, 1.1), 0); // (a small dog gets a cosier hall)
      const gy = o.bottom - Math.max(26, band * 0.07);
      const sizeK = 1 - 0.3 * clamp((0.45 - hh) / 0.25, 0, 1);
      let want = Math.min(band * 0.44, (gy - o.top - 18) / 1.55) * sizeK;
      const p = 0.17;
      let D = hh * H / (2 * tv * want);
      for (let i = 0; i < 8; i++) { // keep a rolling / spinning dog inside the screen width
        aim(camera, { D, p, gy });
        const g = groundAt(camera, o.dogX, gy, _v) || _v.set(0, 0, 0);
        const pxm = pxPerM(camera, g), half = (len * 0.62 + hh * 0.4) * pxm;
        if (o.dogX - half < 8 || o.dogX + half > W - 8) D *= 1.08; else break;
      }
      aim(camera, { D, p, gy });
      const g = groundAt(camera, o.dogX, gy, new THREE.Vector3()) || new THREE.Vector3();
      st.home.copy(g);
      d3.root.position.copy(g);
      // the show mat under the dog
      if (showMat) { const r = Math.max(len * 1.15, hh * 1.5) / 2.6; showMat.scale.set(r, 1, r); showMat.position.set(g.x, 0, g.z + 1.2 * r); }
      // the judge: a little behind the dog at the judge column, scaled so the head sits ~130 px under the band top
      // (room for the speech bubble above it) and the figure is never taller than ~half the band
      const sp = spotFor(camera, o.judgeX, 1.85 * 0.6, band * 0.42, gy - band * 0.3, gy + 6, new THREE.Vector3());
      if (sp.z > g.z - len * 0.3) sp.z = g.z - len * 0.3;
      const feetY = proj(camera, sp).y, jWant = clamp(feetY - (o.top + 130), 120, band * 0.5);
      const pxm = pxPerM(camera, sp);
      const js = clamp(jWant / (1.85 * pxm), 0.15, 1.1);
      jg.position.copy(sp); jg.scale.setScalar(js); jg.rotation.y = -0.5;
      // keep the judge's column: slide him sideways so his centre projects on judgeX
      for (let i = 0; i < 3; i++) { const q = proj(camera, jg.position); jg.position.x += (o.judgeX - q.x) / Math.max(1, pxm); }
      st.js = js;
      const span = Math.max(len, hh * 1.6) * 1.2 + 0.2;
      v.lights.focus(_v.copy(g).setY(hh * 0.4), span);
    },
    sync(dt, S) {
      st.t += dt;
      const t = st.t;
      // ---- new performance or pose change -> action
      const trick = S.lastTrick && TRICKS[S.lastTrick];
      const newCue = S.cueN !== st.cueN;
      if (newCue || S.pose !== st.pose) {
        st.cueN = S.cueN; const prev = st.pose; st.pose = S.pose;
        if (st.motion && !newCue) st.pending = S.pose;   // let a spin / roll / jump finish before settling
        else start(S.pose, trick, newCue || prev == null);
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
      d3.setPosture(sh > 0 ? { side: Math.sin(t * 19) * 0.12 * sh, tilt: 0.15 * sh } : null);
      // ---- face, tail, gaze
      const ex = S.expression || 'happy';
      if (ex !== st.expr) { st.expr = ex; d3.setExpression(ex); }
      d3.setWag(ex === 'excited' ? 1 : ex === 'neutral' ? 0.3 : 0.55);
      d3.lookAt(S.phase === 'input' || S.phase === 'free' ? camera.position : judge.head(_v));
      d3.update(dt, Date.now());
      // ---- judge: holds up the score card, otherwise idles
      st.cardUp = S.card && S.card.t < 1.8 ? Math.min(1, S.card.t * 5) : Math.max(0, (st.cardUp || 0) - dt * 4);
      judge.update(dt, 0);
      if (st.cardUp > 0) { // the right arm goes up holding the card
        const arm = findArm(judge); if (arm) arm.rotation.set(-0.15 * st.cardUp, 0, -2.5 * st.cardUp);
      }
      v.update(dt, clamp(S.applause || 0, 0, 1));
    },
    // ---- projected anchors (logical px)
    centerPx() { const a = d3.anchor('back', new THREE.Vector3()), b = d3.anchor('belly', _v); return proj(camera, a.lerp(b, 0.5)); },
    headPx() { return proj(camera, d3.anchor('head', _v)); },
    abovePx() { d3.anchor('head', _v); _v.y += hh * 0.35; return proj(camera, _v); },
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
