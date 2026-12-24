// Scene: training ("Trick School"). Touch-only trick teaching in the backyard.
// Modes: 'list'  - trick cards with mastery meters / locks, dog picker, the dog on the mat.
//        'teach' - (1) coax the pose with a treat lure, (2) draw the trick's sign, (3) reward.
//        'practice' - draw any learnt sign; the dog performs it according to mastery.
// Params: game.go('training', { dogId, mode: 'teach'|'practice', trick }).
// 3D: the yard and the dog are a Three.js stage (training/stage3d.js, training/yard3d.js) under the 2D canvas; the
// game logic still keeps the dog's place as a logical x / facing / pose, and every overlay (signs, sparkles, bubbles,
// lure rings, tap tests) is placed from projected 3D anchors.
import { game } from '../game.js';
import { ui, PAL, text, panel, roundRect, icon, font, tpx } from '../ui.js';
import { drawNav, NAV_H } from '../nav.js';
import { W, H } from '../config.js';
import { stageOf, growthOf, activeDog, hasItem, useItem, clamp } from '../state.js';
import { TRICKS, TRICK_IDS, GESTURES, LURE_TIPS } from '../data/tricks.js';
import { ITEMS } from '../data/items.js';
import { recognizeGesture, recognizeForDog, gestureHint, drawGestureGlyph, drawSignGlyph, gestureShape, signShape, shapeAt, makeSign, signClash, signFor, signProgress, isTapStroke } from '../training/gestures.js';
import { createStage } from '../training/stage3d.js';
import { gfx } from '../gfx/gfx.js';
import { FX, Trail, drawSparkle } from '../training/fx.js';
import { drawYard, drawButterfly, drawTreat, drawHandLure, drawRosette } from '../training/yard.js';
import { trickLock, masteryLabel, learnFactors, gainFor, applyLearning, tireDog, learnLeft, trainingDay, DAILY_CAP, KNOWN, RELIABLE } from '../training/learn.js';
import { performTrick } from '../training/perform.js';
import { lureGeom, newLure, lureMove, lureMiss, lureUp, lureUpdate, lureGuide } from '../training/teach.js';
import { unknownReaction, qualityWord } from '../training/anywhere.js';

const play = (n) => game.audio && game.audio.play(n);
const rand = (a, b) => a + Math.random() * (b - a);
const ease = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const PRAISE = ['Good {pet}!', 'Clever {pet}!', 'Yes! Brilliant!', 'What a star!', 'So smart!', 'Wonderful!'];

let S = null;
let R3 = null; // the 3D stage (yard + dog + camera), alive while the scene is
function fresh() {
  return { mode: 'list', dogId: null, fx: new FX(), trail: new Trail(), a: null, T: null, P: null, cele: null, celeQ: [], cards: [], press: null, coach: '', coachT: 0, idleT: 0 };
}

// ---------- helpers ----------
function dog() { const st = game.state; return st.dogs.find(d => d.id === S.dogId) || activeDog(st); }
// Tokens: {name}, {she} (subject), {She}, {him} (object: "win him back"), {his} (possessive: "his head"), {pet}.
function nameFill(str, d) {
  const girl = d.sex === 'girl';
  const she = girl ? 'she' : 'he', him = girl ? 'her' : 'him', his = girl ? 'her' : 'his';
  return str.replace(/\{name\}/g, d.name).replace(/\{she\}/g, she).replace(/\{She\}/g, girl ? 'She' : 'He')
    .replace(/\{him\}/g, him).replace(/\{his\}/g, his).replace(/\{pet\}/g, girl ? 'girl' : 'boy');
}
function treats() { return game.state.inventory.treat || 0; }
function say(msg, short) { S.coach = short && compact() ? short : msg; S.coachT = 0; ui.announce(msg); }
// Short coaching line for a trick's lure (compact chip).
// the words for luring with an empty hand, when there are no treats
const byHand = str => treats() ? str : str.replace(/the treat/g, 'your hand').replace(/^Treat/, 'Hand');
function coaxShort(t, d) { return nameFill(byHand((LURE_TIPS[t.lure] || 'Coax with the treat').replace(/ around$/, ' around {name}') + '.'), d); }
function stageId(d) { return stageOf(d, game.now()).id; }

function newAnim(x) { return { x, tx: x, facing: 1, pose: 'stand', poseT: 0, expr: 'happy', wag: 0.6, look: null, sqT: 9, tilt: 0, tiltT: 0, bubble: null, bubbleT: 0, motion: null, crouch: 0, flash: 0, perkT: 9, lean: 0, reach: 0, spinT: null, act: null, mix: null, clickT: 9, freezeT: null }; }
// Tricks that are a movement, not a held pose: play once, then settle into `after`.
export const MOTION = { spin: { dur: 1.2, after: 'stand' }, roll: { dur: 1.5, after: 'lie' }, jump: { dur: 1.18, after: 'stand' } };
export const isMotionTrick = id => !!MOTION[TRICKS[id]?.pose] || ['crawl', 'backup'].includes(TRICKS[id]?.act);
function setPose(pose) {
  const a = S.a; if (a.pose === pose && !MOTION[pose]) return;
  a.pose = pose; a.poseT = 0; a.sqT = 0; a.spinT = null; a.act = null;
  a.motion = MOTION[pose] ? { kind: pose, t: 0, ...MOTION[pose] } : null;
}
// Perform a trick: its pose plus any flavour (data/tricks.js act/sound): high five rears up a little,
// crawl shuffles forward on the belly, back up walks backwards, speak barks.
const ACT_DUR = { crawl: 1.7, backup: 2.6 };
function doTrick(id, { sound = true } = {}) {
  const t = TRICKS[id], a = S.a; if (!t) return;
  setPose(t.pose); a.act = null; a.sqT = 0;
  if (t.act === 'lift') a.act = { kind: 'lift', t: 0, dur: Infinity };
  else if (ACT_DUR[t.act]) a.act = { kind: t.act, t: 0, dur: ACT_DUR[t.act], x0: a.x, gait: game.time };
  if (t.act === 'backup') { a.pose = 'walk'; a.tx = a.x; }
  if (t.sound === 'bark') {
    a.expr = 'excited'; a.wag = 1; a.barkT = 0;
    if (sound && game.audio) { game.audio.play('bark', { count: 2 }); }
    const d = dog(); if (d && R3) { const p = wordSpot('beside'); S.fx.text('Woof!', p.x, p.y, { size: 30, color: PAL.white }); }
  }
}
const smoothstep = u => u * u * (3 - 2 * u);
// Where a floating word goes so it never sits on the dog's face: beside the muzzle (bark) or above the head (ears
// included), kept on screen and below the top HUD. If beside would run off screen it goes above instead.
function wordSpot(kind = 'above', w = 120) {
  const L = layout(); frame3(L);
  const top = (L.uiBot ?? L.yardTop ?? 120) + 26;
  if (kind === 'beside') {
    const p = R3.besidePx(w * 0.5);
    if (p.x > w / 2 + 8 && p.x < W - w / 2 - 8) return { x: p.x, y: Math.max(top, p.y) };
  }
  const p = R3.abovePx();
  return { x: clamp(p.x, w / 2 + 10, W - w / 2 - 10), y: Math.max(top, p.y) };
}

// Layout per mode, from the live H.
function layout() {
  const bottom = H - NAV_H;
  if (S.mode === 'list') {
    const rows = Math.ceil(TRICK_IDS.length / 4), ch = H < 1000 ? 70 : 80, gridH = rows * ch + (rows - 1) * 8, gridTop = bottom - 10 - gridH;
    const yardTop = 144, ground = gridTop - 44;
    return { yardTop, yardBot: gridTop - 12, ground, gridTop, ch, dogH: Math.min(250, (ground - yardTop) * 0.62), freeTop: yardTop - 30, freeBot: gridTop - 8 };
  }
  // Teach / practice: the dog is big and high on the lawn; you draw your sign right over it.
  if (S.mode === 'teach') {
    const c = compact(), ground = bottom - 150;
    const uiBot = c ? 134 : 222;
    return { yardTop: 0, yardBot: bottom, ground, uiBot, dogH: Math.min(c ? 440 : 400, (ground - uiBot - 20) * 0.78), freeTop: uiBot + 4, freeBot: bottom - 78 };
  }
  const sheet = practiceSheet(), ground = bottom - sheet.h - 34;
  return { yardTop: 0, yardBot: bottom, ground, uiBot: 140, sheet, dogH: Math.min(430, (ground - 160) * 0.8), freeTop: 144, freeBot: ground + 24 };
}
// After the first trick is learnt (by any dog) the tutorial chrome folds away into one compact chip.
function compact() { return (game.state.dogs || []).some(dd => TRICK_IDS.some(id => (dd.tricks?.[id] || 0) >= KNOWN)); }
// Practice: only tricks this dog has been taught (4 per row).
function practiceSheet() {
  const d = dog(); const ids = d ? TRICK_IDS.filter(id => (d.tricks[id] || 0) > 0) : [];
  const rows = Math.max(1, Math.ceil(ids.length / 4)), rh = H < 1000 ? 50 : 58;
  return { ids, rows, rh, h: 18 + rows * rh + (rows - 1) * 6 };
}
// The 3D stage frames the dog for the current layout (ground row, size); call before using its projections.
function frame3(L = layout()) {
  const d = dog(); if (!R3 || !d) return null;
  R3.ensureDog(d);
  const g = d && growthOf(d, game.now());
  R3.setLayout({ ground: L.ground, dogH: L.dogH * (0.8 + 0.2 * (g ?? 1)), maxW: S.mode === 'list' ? W * 0.62 : W * 0.78, pitch: S.mode === 'list' ? 0.24 : 0.3,
    top: L.freeTop, bottom: L.freeBot, fill: S.mode !== 'list' });
  L.ground = R3.groundY; // the stage may lift the ground row so every trick stays clear of the panels
  return R3;
}
// Projected box around the dog as it is right now (taps, pets, bubbles).
function dogBox() { return R3 ? R3.liveBox() : { x: W / 2 - 80, y: H / 2, w: 160, h: 160 }; }
// The sign zone: around and over the dog, down to the action strip (that's where you draw).
function signZone(d, L) {
  frame3(L); const b = R3.standBox(), env = R3.envBox((S.a && S.a.facing) || 1);
  // tall enough for the head in every pose (beg, high five, the top of a jump): the envelope of all tricks
  const top = Math.max(L.uiBot + 8, Math.min(b.y - 70, env.y - 16, L.ground - (L.ground - L.uiBot) * 0.62));
  const bot = S.mode === 'teach' ? H - NAV_H - 88 : L.freeBot - 2;
  return { x: 14, y: top, w: W - 28, h: bot - top, dog: b };
}
// Layout x that centres the dog's whole body (head included) on the lawn.
function homeX(facing) {
  const d = dog(); if (!d || !S || !R3) return W / 2;
  const f = facing || (S.a && S.a.facing) || 1;
  frame3(); return R3.homeX(f);
}
// Lure geometry from the 3D dog: standing size on screen, live head (eye level), the paw that lifts, the body centre.
function geom(d, L, pose) {
  frame3(L);
  const a = S.a, b = R3.standBox(), root = R3.rootPx();
  const g = lureGeom(b.x + b.w / 2, root.y, b.w, b.h, a.facing, pose || a.pose);
  g.head = R3.headPx(); g.center = R3.centerPx();
  g.paw = R3.pawPx(a.facing, !!(a.mix && a.mix.u > 0.02)); g.pawHigh = R3.pawHighPx(a.facing);
  g.reach = Math.max(80, Math.min(g.bw * 0.95, a.facing > 0 ? g.head.x - 40 : W - 40 - g.head.x));
  return g;
}

// ---------- the scene ----------
export const training = {
  enter(params = {}) {
    const keep = S && S.dogId;
    S = fresh();
    const st = game.state;
    S.dogId = params.dogId || (keep && st.dogs.some(d => d.id === keep) ? keep : (activeDog(st) || {}).id);
    if (R3) R3.dispose();
    R3 = createStage();
    S.a = newAnim(homeX(1));
    const d = dog();
    if (d) { d.tricks ??= {}; d.signs ??= {}; trainingDay(d, game.now()); }
    if (d && params.mode === 'teach' && params.trick) startTeach(params.trick);
    else if (d && params.mode === 'practice') startPractice();
    else toList();
  },
  exit() { S.trail = new Trail(); if (R3) { R3.dispose(); R3 = null; } },
  onBack() {
    if (S.cele) { dismissCele(); return true; }
    if (S.mode !== 'list') { toList(); return true; }
    return false;
  },
  update(dt) { if (S) update(dt); },
  draw(ctx) { draw(ctx); },
  onDown(p) { onDown(p); },
  onMove(p) { onMove(p); },
  onUp(p) { onUp(p); },
  onCancel() { S.press = null; if (S.T && S.T.lure) lureUp(S.T.lure); if (S.trail.down) S.trail.end(game.time); },
  get debugState() { return S; },
  debugGeom() { const d = dog(); return d && geom(d, layout()); },
  debugPose(p) { setPose(p); return S.a.motion && S.a.motion.dur; }, // harness: play a pose / motion trick
  debugTrick(id) { doTrick(id); return S.a.pose; },                    // harness: perform a trick (pose + act/sound)
  get stage() { return R3; },                                           // harness: 3D stage (d3, camera, projections)
  debug3() { const d3 = R3 && R3.d3; return d3 && { info: d3.info, action: d3.action, calls: gfx.stats.calls, tris: gfx.stats.tris, box: R3.liveBox(), stand: R3.standBox(), head: R3.headPx(), surf: R3.surfaceBox(), base: R3.st.base, env: R3.envBox(S.a && S.a.facing || 1) }; },
  debugFit() { return R3 && { in: R3.st.dbgIn, it: R3.st.dbgFit }; },
};

function toList() {
  S.mode = 'list'; S.T = null; S.P = null; S.trail = new Trail();
  S.a = newAnim(homeX(1)); S.a.facing = 1;
  const d = dog(); if (d) say(nameFill(idleLine(d), d));
}
function idleLine(d) {
  if (learnLeft(d, game.now()) <= 0) return '{name} learnt plenty today. Practise for fun, new lessons tomorrow!';
  if ((d.needs.energy ?? 80) < 25) return '{name} looks sleepy. Short lessons today, or let {him} nap first.';
  const known = TRICK_IDS.filter(id => (d.tricks[id] || 0) >= KNOWN).length;
  if (!known) return 'Tap a trick to start {name}\'s first lesson!';
  return 'Tap a trick to teach it, or Practice to show off.';
}

function startTeach(id) {
  const d = dog(); if (!d) return;
  const lock = trickLock(d, id, game.now());
  if (lock) {
    const need = lock.needs && !trickLock(d, lock.needs, game.now()) ? lock.needs : null; // the trick that opens this one
    ui.dialog({ title: 'Not yet!', body: lock.long, h: 1, buttons: need ? [{ label: 'Not now' }, { id: 'teach_first', label: `Teach ${TRICKS[need].name}`, onTap: () => startTeach(need) }] : undefined });
    play('fail'); return;
  }
  if (learnLeft(d, game.now()) <= 0) {
    ui.dialog({ title: 'Head full of tricks', body: `${d.name} has learnt lots today! New learning sinks in overnight, so lessons resume tomorrow. Practising known tricks is still fun.`, h: 340,
      buttons: [{ label: 'OK', style: 'secondary' }, { label: 'Practice', onTap: () => startPractice() }] });
    return;
  }
  const t = TRICKS[id];
  S.mode = 'teach'; S.P = null; S.trail = new Trail(); S.fx.clear();
  S.a = newAnim(homeX(1));
  d.signs ??= {};
  S.T = { id, phase: 'lure', t: 0, lure: newLure(), nameLeft: 0, nameMax: 6, reps: 0, gained: 0, meter: d.tricks[id] || 0, butterfly: null, distracted: false, fly: null, petDist: 0, fails: 0,
    newSign: !d.signs[id] && !(d.tricks[id] > 0), cue: null, clicked: false, clicks: 0 };
  setPose(t.start || 'stand'); S.a.sqT = 9;
  if (canCue(d, id)) { startCue(d); return; }
  const f = learnFactors(d, game.now());
  let msg = nameFill(byHand(t.coax), d);
  if (!treats()) msg = 'You have no treats, so use an empty hand (slower). ' + msg;
  else if (f.energy < 1) msg = nameFill('{name} is sleepy, so learning is slow. ', d) + msg;
  say(msg, (treats() ? '' : 'No treats: use your hand. ') + coaxShort(t, d));
}

// ---- "It clicked": past CLICK_AT mastery, a rep starts with the sign. The dog watches the fingertip and,
// sometimes, recognises the sign before it's finished and does the trick by itself (no coaxing).
const CLICK_AT = 30;
function canCue(d, id) { return (d.tricks[id] || 0) >= CLICK_AT && !S.T.newSign; }
function clickChance(d, id) {
  const m = d.tricks[id] || 0;
  let p = clamp(0.32 + (m - CLICK_AT) / (100 - CLICK_AT) * 0.55, 0.32, 0.88);
  if ((d.bond ?? 50) < 25) p *= 0.7;
  if ((d.needs.energy ?? 80) < 25) p *= 0.7;
  return p;
}
function startCue(d) {
  const T = S.T, t = TRICKS[T.id];
  T.phase = 'cue'; T.t = 0; T.lure = newLure(); T.cue = { clicked: false, fired: false }; T.cueRep = false;
  setPose(t.start || 'stand');
  say(nameFill(T.reps ? `Sign first again! Draw ${t.name}'s sign and see if {name} gets it on {his} own.` : `{name} is getting ${t.name}! Try the sign first: draw it and watch {him} closely.`, d),
    nameFill(`Sign first: draw ${t.name} over {name}. Will {she} get it alone?`, d));
}
// "It clicked": a thread of light runs from your sign into the dog's eyes; everything holds still for 0.3 s
// (ears perk, head tilts: the penny drops), then the dog does the trick by itself.
function eyePoint(d, L) { frame3(L); return R3.eyePx(); }
function fireClick(d) {
  const T = S.T, t = TRICKS[T.id], a = S.a, L = layout();
  if (!T.cue || T.cue.fired) return;
  T.cue.fired = true; T.clicked = true; T.clicks++;
  const eye = eyePoint(d, L), pts = S.trail.pts;
  const step = Math.max(1, Math.floor(pts.length / 40)), path = pts.filter((_, i) => i % step === 0).map(p => ({ x: p.x, y: p.y }));
  if (pts.length) path.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y });
  S.thread = { t: 0, path, eye };
  a.expr = 'curious'; a.wag = 0.2; a.clickT = 0; a.perkT = 0; a.tiltT = 0; a.freezeT = game.time; a.look = { x: path[path.length - 1].x, y: path[path.length - 1].y };
  play('sparkle'); setTimeout(() => play('heart'), 130);
  S.freeze = { t: 0, dur: 0.3, then: () => {
    doTrick(T.id); a.flash = 0.75; a.expr = 'excited'; a.wag = 1;
    play('yip'); play('success');
    S.beat = { t: 0, dur: 0.9 }; // gentle camera push-in on the dog
    const g = geom(d, layout(), t.pose);
    S.fx.burst('sparkle', eye.x, eye.y, 16, { speed: [60, 240], life: [0.5, 1], size: [7, 14], color: '#fff3a8' });
    S.fx.text('It clicked!', clamp(g.head.x, 130, W - 130), Math.max(L.uiBot + 40, g.head.y - 150), { size: 36, color: PAL.butter });
  } };
  say(nameFill(`It clicked! {name} read your sign and did ${t.name} before you even finished!`, d));
}
function judgeCue(d) {
  const T = S.T, t = TRICKS[T.id], cue = T.cue, a = S.a;
  const r = recognizeForDog(d, S.trail.pts);
  let ok = r.trick === T.id;
  if (ok && r.tap) ok = inBox(r, dogBox(), 40);
  if (ok) {
    S.trail.setResult(true, game.time); sparkleTrail();
    if (cue.clicked && !cue.fired) fireClick(d);
    if (cue.fired) {
      T.phase = 'reward'; T.t = 0; T.cueRep = true; play('success');
      say(nameFill(`It clicked! {name} knew ${t.name} from the sign alone. Reward {him}, quick!`, d));
      return;
    }
    // understood the shape but not sure yet: watch, think, then coax as usual
    a.bubble = '…'; a.bubbleT = 0; a.tiltT = 0.4; a.expr = 'curious';
    T.phase = 'lure'; T.lure = newLure(); T.cue = null;
    say(nameFill(`{name} watched closely... almost! Coax ${t.name} this time, it'll click soon.`, d));
    return;
  }
  S.trail.setResult(false, game.time); play('fail'); a.bubble = '?'; a.bubbleT = 0; a.tiltT = 0;
  if (cue.fired) { S.freeze = null; a.freezeT = null; S.thread = null; setPose(t.start || 'stand'); cue.fired = false; }
  cue.clicked = false;
  say(nameFill(r.trick ? `Oops, that's your ${TRICKS[r.trick].name} sign! Draw ${t.name}'s sign from the card.` : `{name} tilts {his} head. That isn't ${t.name}'s sign, copy the card.`, d));
}

function startPractice() {
  const d = dog(); if (!d) return;
  S.mode = 'practice'; S.T = null; S.trail = new Trail(); S.fx.clear();
  S.a = newAnim(homeX(1));
  S.P = { busy: 0, last: null, streak: 0 };
  const any = TRICK_IDS.some(id => (d.tricks[id] || 0) > 0);
  say(nameFill(any ? 'Draw one of {name}\'s signs right over {him} and see if {she} remembers!' : '{name} doesn\'t know any tricks yet. Teach one first!', d));
}

// ---------- update ----------
function update(dt) {
  updateLogic(dt);
  sync3(S.freeze ? 0 : S.beat && S.beat.t < 0.5 ? dt * 0.45 : dt);
}
// Drive the 3D dog, the lure treat and the camera from the 2D state.
function sync3(dt) {
  const d = dog(), a = S.a; if (!R3 || !d || !a) return;
  const L = layout(); frame3(L);
  const T = S.T, t = T && TRICKS[T.id], luring = S.mode === 'teach' && T && T.phase === 'lure';
  const watching = S.trail.down && S.trail.pts.length && a.look;
  const tall = a.pose === 'beg' || (a.motion && a.motion.kind === 'jump') || (luring && (t.lure === 'flick' || t.lure === 'high') && T.lure.down);
  const long = (a.act && (a.act.kind === 'crawl' || a.act.kind === 'backup')) || (luring && (t.lure === 'drag' || t.lure === 'push') && T.lure.progress > 0.05);
  R3.sync(dt, a, { now: game.now(), tall, long, beat: beatZoom() / 0.08, list: S.mode === 'list',
    spinU: a.pose === 'spin' && !a.motion && a.spinT != null ? a.spinT * 0.85 : 0,
    overU: luring && t.lure === 'over' ? T.lure.progress : 0, lookToward: watching ? 0.4 : 0.12,
    longPan: a.act && (a.act.kind === 'crawl' || a.act.kind === 'backup') ? a.act.pan : null });
  // the treat in your fingers, in the world, right where the lure is
  R3.setTreat(luring && T.lure.down && treats() && !T.butterfly ? { x: T.lure.x, y: T.lure.y } : null);
}
function updateLogic(dt) {
  const d = dog(); const a = S.a; if (!a) return;
  if (S.thread) { S.thread.t += dt; if (S.thread.t > 2.2) S.thread = null; }
  a.clickT += dt; if (a.barkT != null) { const b0 = a.barkT; a.barkT += dt; if (b0 < 0.32 && a.barkT >= 0.32) a.sqT = 0; if (a.barkT > 0.9) a.barkT = null; }
  // "It clicked": a held 0.3 s freeze (the dog and the world stop; only the thread of light moves), then the trick
  if (S.freeze) {
    S.freeze.t += dt; S.fx.update(dt * 0.12);
    if (S.freeze.t >= S.freeze.dur) { const f = S.freeze; S.freeze = null; a.freezeT = null; f.then && f.then(); }
    return;
  }
  if (S.beat) { S.beat.t += dt; if (S.beat.t >= S.beat.dur) S.beat = null; else if (S.beat.t < 0.5) dt *= 0.45; }
  S.fx.update(dt); S.coachT += dt;
  a.poseT += dt; a.sqT += dt; a.bubbleT += dt; a.tiltT += dt; a.perkT += dt; a.flash = Math.max(0, a.flash - dt);
  if (a.act && a.act.dur !== Infinity && d) {
    const ac = a.act; ac.t += dt; const L = layout();
    const hw = dogBox().w / 2, dir = ac.kind === 'crawl' ? a.facing : -a.facing;
    if (ac.room == null) ac.room = roomFor(d, ac.x0, dir);
    // a clear run (most of half a body length, whatever the dog's size), measured against the room left on screen:
    // the camera holds back and only pans by the share of the run that would not fit (ac.pan, see sync3 / stage3d), so
    // the dog visibly travels over the lawn and never leaves the frame
    const run = (k0, mx) => {
      if (ac.dist == null) {
        const spare = Math.max(0, ac.room - hw * (ac.kind === 'crawl' ? 0.35 : 0.3)); // (lying / backing the dog is longer than standing)
        const cap = ac.kind === 'crawl' ? 0.7 : 1; // (the crawl always shows some travel on screen: a shorter run when there is little room)
        ac.dist = clamp(Math.min(hw * k0, cap < 1 ? Math.max(hw * 0.4, spare / (1 - cap)) : 1e9), 30, mx);
        ac.pan = clamp(1 - spare / ac.dist, 0.12, cap);
      }
      return ac.dist;
    };
    if (ac.kind === 'backup') {
      // back up, a beat, then trot forward home again
      const dist = run(0.9, 170), u = ac.t / ac.dur;
      const k = u < 0.55 ? smoothstep(u / 0.55) : u < 0.68 ? 1 : 1 - smoothstep((u - 0.68) / 0.32);
      a.x = ac.x0 + dir * dist * k; a.tx = a.x;
    } else {
      const dist = run(0.9, 170);
      a.x = ac.x0 + dir * dist * smoothstep(clamp(ac.t / ac.dur, 0, 1)); a.tx = a.x;
    }
    if (ac.kind === 'crawl' && Math.random() < dt * 9) S.fx.spawn('crumb', a.x + a.facing * hw * 0.5, L.ground - 4, { vx: -a.facing * rand(20, 60), vy: rand(-60, -20), g: 300, life: 0.5, size: 9, color: '#9cc77f' });
    if (ac.t >= ac.dur) { a.act = null; if (a.pose === 'walk') setPose('stand'); }
  }
  if (a.motion) {
    const m = a.motion; m.t += dt;
    if (m.kind === 'roll' && m.t - dt < m.dur * 0.36 && m.t >= m.dur * 0.36 && d) { const L = layout(); S.fx.burst('sparkle', a.x, L.ground - 6, 8, { speed: [40, 120], up: -40, life: [0.4, 0.7], size: [5, 9], color: '#f3e6c8' }); }
    if (m.kind === 'jump' && m.t - dt < m.dur * 0.82 && m.t >= m.dur * 0.82) { a.sqT = 0; }
    if (m.t >= m.dur) { a.motion = null; a.pose = m.after; a.poseT = 0; a.sqT = 0.05; }
  }
  if (a.bubble && a.bubbleT > 2.2) a.bubble = null;
  a.tilt += ((a.tiltT < 1.6 && a.bubble === '?' ? 0.12 : 0) - a.tilt) * Math.min(1, dt * 8);
  // walking toward target x
  const dx = a.tx - a.x;
  if (Math.abs(dx) > 3) { a.x += Math.sign(dx) * Math.min(Math.abs(dx), 150 * dt); a.facing = Math.sign(dx); if (a.pose !== 'walk') setPose('walk'); }
  else if (a.pose === 'walk' && !(S.P && S.P.wander) && !a.act) setPose(S.mode === 'teach' && S.T && S.T.phase === 'lure' ? TRICKS[S.T.id].start || 'stand' : 'stand');
  if (S.cele) S.cele.t += dt;
  if (!d) return;
  // sleepy z's
  if (d.needs.energy < 25 && Math.random() < dt * 0.6) S.fx.spawn('z', a.x + 40, layout().ground - layout().dogH * 0.9, { vx: 12, vy: -30, life: 1.6, size: 18 + Math.random() * 8, drag: 0 });
  if (S.mode === 'teach') updateTeach(dt, d);
  else if (S.mode === 'practice') updatePractice(dt, d);
  else updateList(dt, d);
}

function updateList(dt, d) {
  const a = S.a; S.idleT += dt; a.lean *= Math.max(0, 1 - dt * 5);
  a.look = null; a.wag = 0.55 + 0.25 * Math.sin(game.time);
  a.expr = d.needs.energy < 25 ? 'sleepy' : 'happy';
  if (a.pose !== 'stand' && a.pose !== 'walk' && a.poseT > 1.8 && !(a.act && a.act.dur !== Infinity)) { setPose('stand'); a.tx = homeX(); }
}

function updateTeach(dt, d) {
  const T = S.T, a = S.a, t = TRICKS[T.id], L = layout();
  T.t += dt;
  T.meter += ((d.tricks[T.id] || 0) - T.meter) * Math.min(1, dt * 3);
  const g = geom(d, L);
  if (T.phase !== 'lure') { a.mix = null; if (!watchTip(dt, g, 0.6)) { a.lean *= Math.max(0, 1 - dt * 5); a.reach *= Math.max(0, 1 - dt * 5); } }
  if (T.phase === 'cue') {
    if (S.trail.down && S.trail.pts.length) {
      if (!T.cue.fired) { a.expr = 'curious'; a.wag = 0.45 + 0.2 * Math.sin(game.time * 5); }
    } else if (!T.cue.fired && a.clickT > 1.2) { a.look = null; a.expr = 'happy'; a.wag = 0.6; }
    return;
  }
  if (T.phase === 'lure') {
    const lure = T.lure;
    // puppy distraction: a butterfly drifts by
    if (!T.butterfly && !T.distracted && stageId(d) === 'puppy' && lure.down && lure.progress > 0.2 && a.pose === (t.start || 'stand') && !a.motion && Math.random() < dt * 0.5) { // (never mid-trick: not while it turns in a lured spin)
      const fromLeft = Math.random() < 0.5;
      T.butterfly = { x: fromLeft ? -20 : W + 20, y: g.head.y - 70, vx: fromLeft ? 150 : -150, t: 0 }; T.distracted = true;
      say(nameFill(byHand('Ooh, a butterfly! Puppies get distracted. Keep the treat close to win {him} back.'), d));
      play('yip');
    }
    if (T.butterfly) {
      const b = T.butterfly; b.t += dt; b.x += b.vx * dt; b.y += Math.sin(b.t * 5) * 40 * dt;
      a.look = { x: b.x, y: b.y }; a.expr = 'curious'; a.wag = 0.9;
      lure.progress = Math.max(0, lure.progress - dt * 0.45);
      if (b.x < -40 || b.x > W + 40) { T.butterfly = null; say(nameFill(byHand(t.coax), d), coaxShort(t, d)); }
      return;
    }
    const f = learnFactors(d, game.now());
    let rate = (treats() ? 1 : 0.7) * (0.75 + 0.25 * f.bond) * (0.7 + 0.3 * f.energy) * ((d.tricks[T.id] || 0) >= KNOWN ? 1.6 : 1);
    const orbiting = t.lure === 'orbit' && a.pose === 'spin' && !a.motion;
    if (lure.down) {
      a.look = { x: lure.x, y: lure.y };
      a.expr = treats() ? 'excited' : 'curious'; a.wag = treats() ? 1 : 0.7;
      if (!['over', 'paw', 'pawhigh', 'still', 'orbit', 'drag', 'push', 'wiggle'].includes(t.lure) && Math.abs(lure.x - a.x) > 40 && a.pose !== 'walk') a.facing = Math.sign(lure.x - a.x);
      // feet follow the treat: a standing dog takes a step or two toward it (stays near the mat)
      if ((t.start || 'stand') === 'stand' && !['orbit', 'push', 'wiggle'].includes(t.lure) && !a.motion) {
        const reachX = Math.max(0, Math.min(g.bw * 0.14, W / 2 - g.bw * 0.62)), off = lure.x - (a.x + a.facing * g.bw * 0.3);
        if (Math.abs(off) > g.bw * 0.4) a.tx = homeX() + clamp(lure.x - W / 2, -reachX, reachX);
      }
    } else {
      a.look = null; a.expr = d.needs.energy < 25 ? 'sleepy' : 'happy'; a.wag = 0.5;
      if ((t.start || 'stand') === 'stand') a.tx = homeX();
    }
    const prev = lure.progress;
    if (lureUpdate(t.lure, lure, geom(d, L), dt, rate)) { enterPose(d); return; }
    else if (lure.progress > 0.25 && Math.floor(prev * 4) !== Math.floor(lure.progress * 4)) S.fx.spawn('sparkle', lure.x + rand(-14, 14), lure.y + rand(-14, 14), { size: 8, life: 0.6 });
    lureBody(d, t, lure, g, prev);
    // Spin: the body turns with the treat as it circles; the turn is the lure's progress around the dog
    if (t.lure === 'orbit') {
      if (lure.progress > 0.06 && !orbiting) { a.pose = 'spin'; a.motion = null; a.poseT = 0; }
      if (a.pose === 'spin' && !a.motion) {
        a.spinT = lure.progress / 0.85;
        if (lure.progress <= 0.02 && !lure.down) setPose(t.start || 'stand');
      }
    }
    // head and shoulders lean toward the treat; reaching up stretches, the nose follows (lookAt)
    let leanT = 0, reachT = 0;
    if (lure.down && !(a.pose === 'spin')) {
      const hx = g.head.x, hy = g.head.y;
      leanT = clamp((lure.x - hx) / (g.bw * 0.7), -1, 1);
      reachT = clamp((hy - lure.y) / g.bh, -0.6, 1);
    }
    a.lean += (leanT - a.lean) * Math.min(1, dt * 7); a.reach += (reachT - a.reach) * Math.min(1, dt * 6);
  } else if (T.phase === 'name') {
    if (!S.trail.down) a.look = null;
    a.expr = S.trail.down ? 'curious' : 'happy'; a.wag = S.trail.down ? 0.45 : 0.75;
    if (!S.trail.down) T.nameLeft -= dt;
    if (T.nameLeft <= 0) {
      play('whine'); setPose(t.start || 'stand'); T.phase = 'lure'; T.lure = newLure();
      say(nameFill(`{name} got up. Coax ${t.name} again, then draw the sign a little sooner.`, d));
    }
  } else if (T.phase === 'reward') {
    a.expr = 'excited'; a.wag = 1;
    if (T.fly) {
      T.fly.t += dt;
      if (T.fly.t >= 0.45) { T.fly = null; finishReward(d, 'treat'); }
    }
  } else if (T.phase === 'after') {
    a.expr = 'blissful'; a.wag = 1;
    if (T.t > 1.7 && !S.cele) {
      if (learnLeft(d, game.now()) <= 0) {
        T.phase = 'done'; setPose('stand');
        say(nameFill('{name}\'s head is full of new things today! Let it sink in overnight. Practise or come back tomorrow.', d));
      } else {
        T.phase = 'lure'; T.lure = newLure(); T.distracted = false; setPose(t.start || 'stand'); a.tx = homeX();
        const m = d.tricks[T.id] || 0;
        if (canCue(d, T.id)) { startCue(d); return; }
        say(nameFill(m >= RELIABLE ? `${t.name} is rock-solid! Keep practising, or try another trick.` : m >= KNOWN ? `{name} knows ${t.name}! More repetitions make it reliable. Again!` : `Again! Coax ${t.name}, sign it, reward. Repetition is the secret.`, d),
          nameFill(m >= RELIABLE ? `${t.name} is rock-solid!` : `Again! ${LURE_TIPS[t.lure] || 'Coax'}.`, d));
      }
    }
  } else if (T.phase === 'done') { a.expr = 'happy'; a.wag = 0.6; }
}

// The body follows the lure as it goes: the dog melts into the trick's pose as progress grows (sit: the rear
// sinks while the head lifts to follow the treat; down: the front folds to the floor...), crawls after a low
// treat, backs away from one pushed at its chest, and gets wound up by a wiggled one.
const MIX_LURES = { above: 1, high: 1, floor: 1, paw: 1, pawhigh: 1, still: 1 };
function lureBody(d, t, lure, g, prev) {
  const a = S.a;
  a.mix = MIX_LURES[t.lure] && a.pose === (t.start || 'stand') && !a.motion ? { pose: t.pose, u: lure.progress, act: t.act } : null;
  a.crouch = t.lure === 'flick' || t.lure === 'over' ? lure.progress * 0.8 : 0;
  if (t.lure === 'drag' || t.lure === 'push') {
    const dir = t.lure === 'drag' ? a.facing : -a.facing, k = t.lure === 'drag' ? 0.28 : 0.2, hx = homeX();
    a.x = hx + dir * Math.min(clamp(g.bw * k, 0, 110), roomFor(d, hx, dir)) * lure.progress; a.tx = a.x;
  }
  if (t.lure === 'wiggle' && lure.progress > prev + 0.05) {
    a.sqT = 0; a.wag = 1; a.expr = 'excited';
    if (lure.progress > 0.55) { S.fx.spawn('sparkle', g.head.x + a.facing * 30, g.head.y - 10, { vx: a.facing * 60, vy: -60, size: 9, life: 0.5 }); if (lure.progress > 0.75) play('whine'); }
  }
}
// How far the dog can move from x in direction dir (in its current pose) and stay on screen.
function roomFor(d, x, dir) { frame3(); return R3 ? R3.roomFor(x, dir) : 0; }
// While a sign is being drawn the dog watches the fingertip: head and eyes track it, the shoulders lean
// toward it and the neck stretches up when it goes high. Returns true while watching.
function watchTip(dt, g, k = 1) {
  const a = S.a; if (!S.trail.down || !S.trail.pts.length) return false;
  const tip = S.trail.pts[S.trail.pts.length - 1];
  a.look = { x: tip.x, y: tip.y };
  const leanT = clamp((tip.x - g.head.x) / (g.bw * 0.8), -1, 1) * 0.6 * k, reachT = clamp((g.head.y - tip.y) / g.bh, -0.5, 0.8) * k;
  a.lean += (leanT - a.lean) * Math.min(1, dt * 7); a.reach += (reachT - a.reach) * Math.min(1, dt * 6);
  return true;
}

function enterPose(d) {
  const T = S.T, t = TRICKS[T.id], L = layout();
  S.a.mix = null;
  if (S.a.pose === 'spin' && !S.a.motion) setPose('stand'); // the lured turn is complete: land facing the same way
  else doTrick(T.id);
  S.a.flash = 0.5; S.a.tx = S.a.x;
  play('yip'); play('sparkle');
  const g = geom(d, L, t.pose);
  S.fx.spawn('ring', g.center.x, g.center.y, { vx: 0, vy: 0, life: 0.7, size: 30, color: '#fff3a8', drag: 0 });
  S.fx.burst('sparkle', g.center.x, g.center.y, 16, { speed: [80, 260], life: [0.5, 1] });
  const puppy = stageId(d) === 'puppy';
  T.nameMax = (T.newSign ? 14 : puppy ? 5 : 6.5) * (d.needs.energy < 25 ? 0.8 : 1); T.nameLeft = T.nameMax;
  T.phase = 'name'; T.t = 0; T.lure = newLure(); T.fails = 0; T.cueRep = false;
  const motion = isMotionTrick(T.id);
  if (T.newSign) say(nameFill(`{name} did it! Now invent a sign for ${t.name}: draw any shape you like over {him}. From now on it means ${t.name}.`, d),
    nameFill(`{name} did it! Draw any shape over {him}: it becomes ${t.name}'s sign.`, d));
  else say(nameFill(motion ? `{name} did it! Draw ${t.name}'s sign over {him} now, while it's fresh in {his} mind.` : `{name} did it! Now draw ${t.name}'s sign over {him} while {she} holds the pose.`, d),
    nameFill(`{name} did it! Now draw ${t.name}'s sign over {him}.`, d));
}

function finishReward(d, kind) {
  const T = S.T, t = TRICKS[T.id], L = layout(), now = game.now();
  const g = geom(d, L, S.a.pose);
  const mouth = R3.mouthPx();
  if (kind === 'treat') {
    play('eat'); S.fx.burst('crumb', mouth.x, mouth.y, 10, { speed: [40, 140], g: 500, life: [0.4, 0.8], color: '#d39a5c' });
    const it = ITEMS.treat; d.needs.hunger = clamp(d.needs.hunger + (it.fill || 4)); d.needs.fun = clamp(d.needs.fun + (it.happy || 4));
  } else { play('lick'); d.bond = clamp(d.bond + 1); }
  for (let i = 0; i < 5; i++) S.fx.spawn('heart', g.head.x + rand(-30, 30), g.head.y - 20, { vx: rand(-20, 20), vy: rand(-90, -50), life: 1.3, size: rand(8, 13), delay: i * 0.08 });
  let amount = gainFor(d, T.id, now, { reward: kind });
  const clicked = T.clicked; T.clicked = false;
  if (clicked) amount = Math.round(amount * 1.3); // understanding the sign on its own is the big step
  const res = applyLearning(game.state, d, T.id, amount, now);
  tireDog(d); d.bond = clamp(d.bond + 0.5);
  T.reps++; T.gained += res.gain;
  const wp = wordSpot('above', 150), known = res.before >= RELIABLE;
  if (res.milestones.length) { /* the celebration says it */ }
  else if (res.gain > 0) S.fx.text('+' + res.gain, wp.x, wp.y, { size: 34, color: PAL.butter });
  else S.fx.text(known ? 'Rock-solid!' : 'Brain full!', wp.x, wp.y, { size: 26, color: PAL.rose });
  const praise = nameFill(PRAISE[Math.floor(Math.random() * PRAISE.length)], d);
  say(res.gain > 0 ? `${praise} ${t.name} +${res.gain}.${clicked ? ' Sign-only bonus!' : ''} ${kind === 'pet' ? 'Pets help, treats work faster.' : ''}`.trim() : nameFill(known ? `${praise} {name} knows ${t.name} by heart.` : `${praise} {name}'s head is full for today, new learning resumes tomorrow.`, d));
  for (const ms of res.milestones) queueCele(d, T.id, ms);
  T.phase = 'after'; T.t = 0;
  game.save();
}

// Why a treat would teach nothing now: the trick is at 100% already, or today's learning is used up.
const noLearning = (d, id) => (d.tricks[id] || 0) >= RELIABLE ? 'reliable' : learnLeft(d, game.now()) <= 0 ? 'full' : null;
function giveReward(kind) {
  const d = dog(), T = S.T; if (!T || T.phase !== 'reward' || T.fly) return;
  const no = noLearning(d, T.id);
  if (kind === 'treat' && no) { // a treat would be wasted
    ui.toast(no === 'full' ? `${d.name}'s head is full today. Save the treat!` : `${d.name} knows this by heart. Save the treat!`, { icon: 'bone' }); kind = 'pet';
  }
  if (kind === 'treat') {
    if (!useItem(game.state, 'treat')) { ui.toast('No treats left', { icon: 'bone' }); return; }
    const L = layout(), g = geom(d, L, S.a.pose);
    const m = R3.mouthPx(); void g;
    T.fly = { t: 0, from: { x: 150, y: H - NAV_H - 50 }, to: { x: m.x, y: m.y } };
    play('pop');
  } else finishReward(d, 'pet');
}

function updatePractice(dt, d) {
  const P = S.P, a = S.a;
  if (P.busy > 0) {
    P.busy -= dt;
    if (P.sniff) {
      const sn = P.sniff; sn.t += dt; a.look = { x: sn.x, y: sn.y }; a.expr = 'curious';
      a.lean += (clamp((sn.x - a.x) / 200, -1, 1) * 0.7 - a.lean) * Math.min(1, dt * 6);
      if (Math.abs(a.x - a.tx) < 4 && Math.random() < dt * 5) {
        const L = layout(), nose = geom(d, L, 'stand').head;
        S.fx.spawn('sparkle', nose.x + a.facing * 26, nose.y + 6, { vx: a.facing * rand(20, 50), vy: rand(-30, -10), life: 0.5, size: 5, color: '#f1f6ff' });
      }
      if (sn.t > 1.2 && !sn.snuffed) { sn.snuffed = true; play('sniff'); a.wag = 1; }
    }
    const w = P.wander;
    if (w) {
      w.t += dt;
      const arrived = Math.abs(a.x - a.tx) < 4;
      if (w.t > 1.6 && !w.back) { w.back = true; a.tx = homeX(); setPose('walk'); }
      else if (w.back && arrived) { P.wander = null; setPose('stand'); a.facing = 1; }
      else if (!w.back && arrived) {
        if (a.pose === 'walk') { setPose('stand'); a.expr = 'curious'; }
        if (Math.random() < dt * 6) { const L = layout(); S.fx.spawn('sparkle', a.x + a.facing * dogBox().w * 0.45, L.ground - 10, { vx: a.facing * 30, vy: -20, life: 0.5, size: 6, color: '#e8f5d0' }); }
      }
    }
    if (P.busy <= 0) { if (!P.wander) { setPose('stand'); a.tx = homeX(); } else { P.wander = null; a.tx = homeX(); } a.bubble = null; P.sniff = null; }
  } else if (S.trail.down && S.trail.pts.length) {
    // watching the fingertip: ears up, head tilted, tail slowing as it concentrates
    a.expr = 'curious'; a.wag = 0.35 + 0.15 * Math.sin(game.time * 4);
    if (a.pose !== 'stand' && !a.motion && a.pose !== 'walk') setPose('stand');
    watchTip(dt, geom(d, layout(), 'stand'));
    return;
  } else if (!P.sniff) { a.look = null; a.expr = d.needs.energy < 25 ? 'sleepy' : 'happy'; a.wag = 0.6; }
  a.lean *= Math.max(0, 1 - dt * 5); a.reach *= Math.max(0, 1 - dt * 5);
}

// ---------- celebrations ----------
function queueCele(d, id, ms) {
  S.celeQ.push({ t: 0, tier: ms.tier, pts: ms.pts, title: ms.tier === 'known' ? `${d.name} learnt ${TRICKS[id].name}!` : `${TRICKS[id].name} is rock-solid!`,
    sub: ms.tier === 'known' ? 'Keep practising to make it reliable.' : `${d.name} will nail it every time now.`, id });
  if (!S.cele) nextCele();
}
function nextCele() {
  S.cele = S.celeQ.shift() || null;
  if (S.cele) { play('success'); setTimeout(() => play('coin'), 350); S.fx.confettiRain(W, 110); }
}
function dismissCele() { if (S.cele && S.cele.t > 0.6) { play('tap'); nextCele(); } }

// ---------- input ----------
function onDown(p) {
  if (S.cele) { dismissCele(); return; }
  const d = dog(); if (!d) return;
  S.press = { x: p.x, y: p.y, moved: 0 };
  const L = layout();
  if (S.mode === 'teach') {
    const T = S.T;
    if (T.phase === 'lure') lureMove(T.lure, p, performance.now());
    else if (T.phase === 'name') { S.trail.start(p, game.time); }
    else if (T.phase === 'cue') {
      S.trail.start(p, game.time);
      if (!T.cue.fired) { T.cue.clicked = Math.random() < clickChance(d, T.id); S.a.perkT = 0; }
    }
    else if (T.phase === 'reward') { T.petDist = 0; }
  } else if (S.mode === 'practice') {
    S.trail.start(p, game.time);
    if (S.P.busy <= 0) S.a.perkT = 0;
  }
}
function onMove(p) {
  if (!S.press) return;
  S.press.moved += Math.hypot(p.x - S.press.x, p.y - S.press.y); S.press.x = p.x; S.press.y = p.y;
  const d = dog(); if (!d) return;
  if (S.mode === 'teach') {
    const T = S.T;
    if (T.phase === 'lure' && T.lure.down) {
      lureMove(T.lure, p, performance.now());
      lureUpdate(TRICKS[T.id].lure, T.lure, geom(d, layout()), 0, 1); // instant checks (flick/orbit/over)
      if (T.lure.progress >= 1) enterPose(d);
    }
    else if (T.phase === 'name' && S.trail.down) S.trail.add(p, S.fx);
    else if (T.phase === 'cue' && S.trail.down) {
      S.trail.add(p, S.fx);
      const c = T.cue;
      if (c.clicked && !c.fired) { const pr = signProgress(signFor(d, T.id), S.trail.pts); if (pr.frac >= 0.36 && pr.d < 0.24) fireClick(d); }
    }
    else if (T.phase === 'reward') {
      T.petDist += 1; const b = dogBox();
      if (inBox(p, b, 20) && S.press.moved > 90) { S.press = null; giveReward('pet'); }
    }
  } else if (S.mode === 'practice' && S.trail.down) S.trail.add(p, S.fx);
}
function onUp(p) {
  const press = S.press; S.press = null;
  const d = dog(); if (!d) return;
  const tap = press && press.moved < 14;
  if (S.mode === 'list') { if (tap) listTap(p, d); return; }
  if (S.mode === 'teach') {
    const T = S.T;
    if (T.phase === 'lure') { const m = T.lure.down && !T.butterfly && !T.distracted && lureMiss(TRICKS[T.id].lure, T.lure, geom(d, layout())); if (m) say(nameFill(m, d)); lureUp(T.lure); }
    else if (T.phase === 'name' && S.trail.down) { S.trail.add(p, S.fx); S.trail.end(game.time); judgeName(d); }
    else if (T.phase === 'cue' && S.trail.down) { S.trail.add(p, S.fx); S.trail.end(game.time); judgeCue(d); }
    else if (T.phase === 'reward' && tap && press) { const b = dogBox(); if (inBox(p, b, 20)) giveReward('pet'); }
    return;
  }
  if (S.mode === 'practice' && S.trail.down) { S.trail.add(p, S.fx); S.trail.end(game.time); judgePractice(d); }
}
// ---------- the same steps without a gesture (screen reader, keyboard) ----------
// The trick's sign as a finished stroke over the dog: the player's own one, else the trick's idea (or, for a brand
// new sign, the first shape that is not taken yet).
function signStroke(d, id) {
  const own = d.signs?.[id], fresh = !own && !(d.tricks[id] > 0), b = dogBox(), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const shapes = own ? [own.tap ? [] : signShape(own)] : [TRICKS[id].gesture, ...(fresh ? Object.keys(GESTURES) : [])].map(g => g === 'tap-paw' ? [] : gestureShape(g));
  let pts = null;
  for (const sh of shapes) for (const r of sh.length > 1 ? [110, 150, 190, 80] : [0]) {
    pts = sh.length > 1 ? Array.from({ length: 41 }, (_, i) => { const q = shapeAt(sh, i / 40); return { x: cx + q.x * r, y: cy + q.y * r }; }) : [{ x: cx, y: cy }, { x: cx, y: cy }];
    if (fresh ? !signClash(d, id, pts) : recognizeForDog(d, pts).trick === id) return pts;
  }
  return pts;
}
function drawSign(d, id) { const [q0, ...qs] = signStroke(d, id); S.trail.start(q0, game.time); for (const q of qs) S.trail.add(q, S.fx); S.trail.end(game.time); }
function doStep() {
  const d = dog(), T = S.T; if (S.cele) return dismissCele(); if (!d || !T || T.fly) return;
  if (T.phase === 'lure') { T.butterfly = null; enterPose(d); T.nameMax = T.nameLeft = 60; } // (no hurry: finding the button takes longer)
  else if (T.phase === 'name') { drawSign(d, T.id); judgeName(d); }
  else if (T.phase === 'cue' && !T.cue.fired) { T.cue.clicked = Math.random() < clickChance(d, T.id); drawSign(d, T.id); judgeCue(d); }
  else if (T.phase === 'reward') giveReward(treats() && !noLearning(d, T.id) ? 'treat' : 'pet');
}
function stepZone(d) { // one button that stays put and always holds the next step
  const T = S.T, t = TRICKS[T.id], b = dogBox(); if (T.phase === 'done') return;
  ui.zone('do_step', b.x, b.y, b.w, b.h, S.cele ? 'Continue' : { lure: `Coax ${d.name} into ${t.name}`, name: T.newSign ? `Give ${t.name} a sign` : `Show ${t.name}'s sign`, cue: `Show ${t.name}'s sign`, reward: `Reward ${d.name}` }[T.phase] || 'Good dog!', doStep);
}
function inBox(p, b, pad = 0) { return p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad; }

function sparkleTrail(n = 14) {
  const pts = S.trail.pts; if (pts.length < 2) return;
  for (let i = 0; i < n; i++) { const q = pts[Math.floor(i / n * pts.length)]; S.fx.burst('sparkle', q.x, q.y, 2, { speed: [30, 120], life: [0.5, 1], size: [7, 14], delay: i * 0.02 }); }
}

function judgeName(d) {
  const T = S.T, t = TRICKS[T.id], L = layout();
  const pts = S.trail.pts;
  if (T.newSign) return judgeNewSign(d, pts);
  const r = recognizeForDog(d, pts);
  let ok = r.trick === T.id;
  if (ok && r.tap) { const b = dogBox(); ok = inBox(r, b, 40); }
  if (ok) {
    S.trail.setResult(true, game.time); play('success'); sparkleTrail();
    { const p = wordSpot('above', 160); S.fx.text(t.name + '!', p.x, p.y, { size: 40, color: PAL.butter }); }
    T.phase = 'reward'; T.t = 0;
    say(nameFill(`Yes! That's ${t.name}'s sign. Reward {name}: a treat, or rub {him} for a loving pet.`, d), nameFill('Yes! Reward {name}: treat, or rub {him}.', d));
  } else if (r.trick) {
    S.trail.setResult(false, game.time); play('fail'); T.fails++;
    say(nameFill(`That's your ${TRICKS[r.trick].name} sign! Draw ${t.name}'s sign, it's on the card.`, d));
    S.a.bubble = '?'; S.a.bubbleT = 1.2; S.a.tiltT = 0.8;
  } else if (d.signs[T.id]) {
    S.trail.setResult(false, game.time); play('fail'); T.fails++;
    say(r.reason === 'small' && !r.tap ? 'Draw it a little bigger.' : `Hmm, that doesn't look like ${t.name}'s sign. Copy the shape on the card.`);
    S.a.bubble = '?'; S.a.bubbleT = 1.2; S.a.tiltT = 0.8;
  } else {
    S.trail.setResult(false, game.time); play('fail'); T.fails++;
    const hint = gestureHint(r, t.gesture);
    const saw = r.id ? (r.id === 'tap-paw' && t.gesture === 'tap-paw' ? 'That missed the paw.' : `That looked like ${GESTURES[r.id].tip}.`) : 'Hmm, that sign was hard to read.';
    say(`${saw} ${hint || `${t.name}'s sign is ${GESTURES[t.gesture].tip}.`}`);
    S.a.bubble = '?'; S.a.bubbleT = 1.2; S.a.tiltT = 0.8;
  }
}

// First rep of a new trick: whatever the player draws becomes this dog's sign for it.
function judgeNewSign(d, pts) {
  const T = S.T, t = TRICKS[T.id], L = layout(), a = S.a;
  const bad = (msg) => { S.trail.setResult(false, game.time); play('fail'); T.nameLeft = Math.max(T.nameLeft, 5); say(nameFill(msg, d)); a.bubble = '?'; a.bubbleT = 1.2; a.tiltT = 0.8; };
  const tap = isTapStroke(pts);
  if (tap) {
    const q = pts[pts.length - 1];
    if (!inBox(q, dogBox(), 30)) return bad(`To use a tap as ${t.name}'s sign, tap right on {name}. Or draw a shape!`);
  } else {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    if (Math.max(x1 - x0, y1 - y0) < 50) return bad('Draw it a little bigger so {name} can see it.');
  }
  const clash = signClash(d, T.id, pts);
  if (clash) return bad(`That looks like your ${TRICKS[clash].name} sign. Try a different shape so {name} can tell them apart.`);
  d.signs[T.id] = makeSign(pts); T.newSign = false;
  S.trail.setResult(true, game.time); play('success'); play('sparkle'); sparkleTrail(20);
  const r = recognizeGesture(pts);
  { const p = wordSpot('above', 160); S.fx.text(`${t.name}!`, p.x, p.y, { size: 40, color: PAL.butter }); }
  T.phase = 'reward'; T.t = 0; T.signMade = 0;
  say(nameFill(`That's ${t.name}'s sign now, made by you! Reward {name}: a treat, or rub {him} for a loving pet.`, d), nameFill(`${t.name}'s new sign! Reward {name}: treat, or rub {him}.`, d));
  game.save();
}

function judgePractice(d) {
  const P = S.P, L = layout(), a = S.a;
  if (P.busy > 0) { S.trail.setResult(false, game.time); return; }
  a.look = null;
  const r = recognizeForDog(d, S.trail.pts);
  let id = r.trick || null;
  if (r.tap) {
    const b = dogBox();
    if (!inBox(r, b, 30)) { S.trail.pts = []; return; } // stray tap: ignore quietly
    if (!id) { play('yip'); S.fx.burst('heart', a.x, L.ground - L.dogH * 0.8, 3, { speed: [30, 80], up: -60 }); return; }
  }
  P.busy = 2.0; P.last = { r, id };
  const confused = (msg) => {
    S.trail.setResult(false, game.time); play('whine'); setPose('stand');
    a.bubble = '?'; a.bubbleT = 0; a.tiltT = 0; a.expr = 'curious'; a.wag = 0.2; say(msg);
  };
  if (!id && (r.near || r.reason === 'small')) return confused(nameFill(r.near ? `{name} tilts {his} head. Was that ${TRICKS[r.near].name}? Draw it a bit more like the card.`
    : 'Hmm, {name} couldn\'t see that. Draw it bigger.', d));
  if (!id) return reactUnknown(d, S.trail.pts);
  const t = TRICKS[id], m = d.tricks[id] || 0;
  if (m <= 0) return confused(nameFill(`{name} has no idea what that means yet. Teach ${t.name} first!`, d));
  const clarity = r.score ?? 0.7;
  const out = performTrick(d, id, Math.random, { clarity });
  tireDog(d, { energy: 0.6, fun: 1 });
  if (out.ok) {
    S.trail.setResult(true, game.time); doTrick(id); a.flash = 0.4; play('success'); sparkleTrail(10);
    // one verdict, shown the same way in the float and the coach line (crisp / nice / wobbly)
    const crisp = out.quality > 0.85, ok = out.quality > 0.62, word = qualityWord(out.quality);
    const signNote = crisp ? (clarity < 0.45 ? ' Even with a scruffy sign!' : '') : ok ? (clarity > 0.75 ? ' Clean sign, too.' : '')
      : clarity < 0.45 ? ' A neater sign helps.' : ' More practice makes it crisper.';
    const g = geom(d, L, out.pose);
    { const p = wordSpot('above', 240); S.fx.text(`${t.name}! ${word}`, p.x, p.y - 10, { size: 32, color: crisp ? PAL.butter : PAL.white }); }
    if (out.quality > 0.85) S.fx.burst('star', g.center.x, g.center.y - 30, 8, { speed: [100, 240], life: [0.6, 1.1], size: [6, 10] });
    P.streak++;
    const res = applyLearning(game.state, d, id, gainFor(d, id, game.now(), { reward: 'pet', practice: true }), game.now(), { practice: true });
    if (res.gain > 0) { const p = wordSpot('beside', 60); S.fx.text('+' + res.gain, p.x, p.y + 20, { size: 24, color: PAL.mint }); }
    for (const ms of res.milestones) queueCele(d, id, ms);
    for (let i = 0; i < 3; i++) S.fx.spawn('heart', g.head.x + rand(-20, 20), g.head.y - 10, { vx: rand(-20, 20), vy: -70, life: 1.1, size: 10, delay: 0.3 + i * 0.1 });
    say(nameFill((crisp ? `${t.name}, ${word.toLowerCase()} ${PRAISE[P.streak % PRAISE.length]}` : `{name} did ${t.name}. ${word}`) + signNote, d));
    P.busy = 2.0;
  } else if (out.fail === 'wrong') {
    S.trail.setResult(false, game.time); doTrick(out.did); play('fail');
    a.bubble = '?'; a.bubbleT = -0.6; a.tiltT = 0.6; a.expr = 'curious';
    say(nameFill(`Oops! {name} did ${TRICKS[out.did].name} instead of ${t.name}. Teach ${t.name} a few more times.`, d));
    P.busy = 2.4;
  } else if (out.fail === 'wander') {
    S.trail.setResult(false, game.time); play('fail');
    P.wander = { t: 0, back: false }; const hb = dogBox().w / 2;
    a.tx = homeX() + (Math.random() < 0.5 ? -1 : 1) * clamp(W / 2 - hb - 6, 50, 170); a.expr = 'curious';
    say(nameFill(m >= RELIABLE ? `{name} caught a whiff of something and wandered off! Even stars get distracted.` : m >= KNOWN ? `{name} wandered off to sniff the grass... more practice makes ${t.name} reliable.` : `{name} wandered off to sniff the grass... ${t.name} isn't reliable yet.`, d));
    P.busy = 4.2;
  } else confused(nameFill(m >= RELIABLE ? `{name} blinked and missed it. Draw ${t.name} once more!` : clarity < 0.45 ? `{name} looks puzzled. Was that ${t.name}? Try drawing the sign more cleanly.` : `{name} looks puzzled. ${t.name} needs more lessons.`, d));
  game.save();
}

// A stroke that isn't any sign: the dog has a go anyway (guess a trick, sniff your finger, play-bow, tilt).
function reactUnknown(d, pts) {
  const P = S.P, a = S.a, L = layout();
  const re = unknownReaction(d, pts);
  S.trail.setResult(false, game.time); play(re.sound);
  a.bubble = null; P.busy = 2.2; P.last = { id: null };
  if (re.kind === 'guess') {
    if (re.trickId) doTrick(re.trickId); else setPose(re.pose);
    a.expr = 'excited'; a.wag = 0.9;
    a.bubble = '?'; a.bubbleT = -0.9; a.tiltT = -0.9; // the "?" comes after the hopeful guess
    P.busy = 2.6;
  } else if (re.kind === 'sniff') {
    const end = pts[pts.length - 1] || { x: W / 2, y: L.ground - 100 };
    const hb = dogBox().w * 0.5;
    const dir = Math.sign(end.x - a.x) || a.facing, tx = clamp(end.x - dir * hb * 0.8, hb + 6, W - hb - 6);
    if (Math.sign(tx - a.x) === dir && Math.abs(tx - a.x) > 20) a.tx = tx; // trot over, nose first
    else { a.tx = a.x; a.facing = dir; } // already close: just turn and stretch the nose out
    P.sniff = { x: end.x, y: Math.min(end.y, L.ground - 20), t: 0 }; P.wander = { t: 0, back: false };
    a.expr = 'curious'; a.wag = 0.7; P.busy = 3.2;
  } else if (re.kind === 'bow') {
    setPose('bow'); a.expr = 'excited'; a.wag = 1; a.sqT = 0;
    S.fx.burst('heart', a.x, L.ground - L.dogH * 0.7, 4, { speed: [40, 100], up: -70, life: [0.8, 1.2] });
    setTimeout(() => play('bark'), 380);
  } else {
    setPose('stand'); a.bubble = '?'; a.bubbleT = 0; a.tiltT = 0; a.expr = 'curious'; a.wag = 0.25;
  }
  say(re.line);
}

function listTap(p, d) {
  for (const c of S.cards) {
    if (p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h) { play('tap'); startTeach(c.id); return; }
  }
  // tap the dog: it shows off a known trick or just wiggles
  const L = layout(); const b = dogBox();
  if (inBox(p, b, 10)) {
    const known = TRICK_IDS.filter(id => (d.tricks[id] || 0) >= KNOWN);
    if (known.length && Math.random() < 0.7) { const id = known[Math.floor(Math.random() * known.length)]; doTrick(id); play('yip'); }
    else { play('bark'); S.a.sqT = 0; }
    S.fx.burst('heart', S.a.x, L.ground - L.dogH * 0.8, 3, { speed: [40, 90], up: -60, life: [0.8, 1.2] });
  }
}

// ---------- drawing ----------
function draw(ctx) {
  const d = dog();
  // the 3D yard shows through: teach / practice are full-screen lawn; the list is a paper page with a yard window
  if (!d) { ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, W, H); drawEmpty(ctx); drawNav(ctx, 'training'); return; }
  const z = beatZoom();
  if (S.mode === 'list') drawList(ctx, d);
  else if (S.mode === 'teach') drawTeach(ctx, d);
  else drawPractice(ctx, d);
  if (!S.cele) S.fx.draw(ctx);
  if (z) {
    ctx.save(); ctx.globalAlpha = Math.min(1, z * 9) * 0.5; // soft vignette while time slows
    const vg = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.25, W / 2, H * 0.45, H * 0.75);
    vg.addColorStop(0, 'rgba(255,240,190,0)'); vg.addColorStop(1, 'rgba(90,61,49,0.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H); ctx.restore();
  }
  drawNav(ctx, 'training');
  if (S.cele) { ui._frame.length = 0; if (S.mode !== 'teach') { ui._zones.length = 0; ui.zone('cele_ok', 0, 0, W, H, 'Continue', dismissCele); } drawCele(ctx, d); S.fx.draw(ctx, { overlay: true }); }
}

// "It clicked!" held beat: the camera pushes in gently on the dog (world only; UI stays put).
function beatZoom() { return S.beat ? Math.sin(Math.PI * clamp(S.beat.t / S.beat.dur, 0, 1)) * 0.08 : 0; }

function drawEmpty(ctx) {
  drawYard(ctx, { top: 0, bottom: H - NAV_H, ground: H - NAV_H - 200, time: game.time });
  panel(ctx, 40, H / 2 - 150, W - 80, 220, { fill: PAL.cream });
  text(ctx, 'Trick School', W / 2, H / 2 - 105, { size: 32, color: PAL.terracotta });
  text(ctx, 'No pups to teach yet.', W / 2, H / 2 - 60, { size: 22 });
  ui.button(ctx, { id: 'go_foster', x: W / 2 - 120, y: H / 2 - 20, w: 240, h: 62, label: 'Find a foster', icon: 'heart', onTap: () => game.go('foster') });
}

// Overlays that ride on the 3D dog: the glow when a pose lands, ear-perk flicks, the thought bubble.
function drawDogFx(ctx, d, L) {
  const a = S.a; if (!R3 || !R3.d3) return;
  if (a.flash > 0) { // magic glow when a pose lands
    const c = R3.centerPx(), r = Math.max(80, dogBox().h * 0.75);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(c.x, c.y, 10, c.x, c.y, r);
    g.addColorStop(0, `rgba(255,236,170,${a.flash * 0.55})`); g.addColorStop(1, 'rgba(255,236,170,0)');
    ctx.fillStyle = g; ctx.fillRect(c.x - r, c.y - r, r * 2, r * 2); ctx.restore();
  }
  if (a.perkT < 0.6 || a.clickT < 0.9) {
    const hp = R3.px('head');
    drawPerk(ctx, hp.x, hp.y - 6, a.clickT < 0.9 ? a.clickT * 0.6 : a.perkT, a.clickT < 0.9);
  }
  if (a.bubble && a.bubbleT >= 0) {
    const b = dogBox(), hp = R3.px('head');
    const bx = clamp(hp.x + a.facing * 30, 50, W - 50), by = Math.max(60, Math.min(b.y, hp.y - 40) - 34) + Math.sin(game.time * 4) * 4;
    const s = ease(a.bubbleT * 4);
    ctx.save(); ctx.translate(bx, by); ctx.scale(s, s);
    panel(ctx, -28, -30, 56, 56, { fill: PAL.white, r: 28 });
    ctx.fillStyle = PAL.white; ctx.beginPath(); ctx.moveTo(-8, 22); ctx.lineTo(-a.facing * 4, 40); ctx.lineTo(8, 22); ctx.fill();
    text(ctx, a.bubble, 0, -1, { size: 38, color: PAL.terracotta });
    ctx.restore();
  }
}

// The dog's own sign for a trick (or the catalogue sign for tricks learnt before personal signs).
// Untaught tricks have no sign yet: a dashed "?" says "you'll make this one up".
function signGlyph(ctx, d, id, x, y, s, opts = {}) {
  const own = d.signs?.[id];
  if (own) return drawSignGlyph(ctx, own, x, y, s, opts);
  if ((d.tricks[id] || 0) > 0) return drawGestureGlyph(ctx, TRICKS[id].gesture, x, y, s, opts);
  ctx.save(); ctx.globalAlpha *= opts.alpha ?? 1;
  ctx.setLineDash([4, 5]); ctx.lineWidth = 2.5; ctx.strokeStyle = opts.color || PAL.terracotta;
  ctx.beginPath(); ctx.arc(x, y, s * 0.95, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  text(ctx, '?', x, y + 1, { size: Math.round(s * 1.25), color: opts.color || PAL.terracotta });
  ctx.restore();
}

function drawPerk(ctx, x, y, k, big = false) { // flick lines when the ears prick up (big: the penny drops)
  if (k > 0.6) return; const a = 1 - k / 0.6, len = big ? 18 : 12;
  ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = big ? '#fff3a8' : PAL.cocoa; ctx.lineWidth = big ? 5 : 3.5; ctx.lineCap = 'round';
  if (big) { ctx.shadowColor = 'rgba(255,200,80,0.9)'; ctx.shadowBlur = 10; }
  for (const an of big ? [-2.6, -2.05, -1.57, -1.09, -0.54] : [-2.3, -1.57, -0.84]) { const r0 = (big ? 26 : 10) + k * 20; ctx.beginPath(); ctx.moveTo(x + Math.cos(an) * r0, y + Math.sin(an) * r0); ctx.lineTo(x + Math.cos(an) * (r0 + len), y + Math.sin(an) * (r0 + len)); ctx.stroke(); }
  ctx.restore();
}

// The thread of light: your sign lights up along its length, then a filament leaps from its end into the
// dog's eyes, and a star-glint flares there. (Our own "it clicked" motif.)
function drawThread(ctx) {
  const th = S.thread; if (!th || th.path.length < 2) return;
  const k = th.t, path = th.path, n = path.length, end = path[n - 1], eye = th.eye;
  const fade = clamp((2.2 - k) / 0.6, 0, 1);
  const cx = (end.x + eye.x) / 2 + (eye.x > end.x ? 1 : -1) * 30, cy = Math.min(end.y, eye.y) - 70;
  const bez = u => ({ x: (1 - u) * (1 - u) * end.x + 2 * (1 - u) * u * cx + u * u * eye.x, y: (1 - u) * (1 - u) * end.y + 2 * (1 - u) * u * cy + u * u * eye.y });
  const uSign = clamp(k / 0.16, 0, 1), uLink = clamp((k - 0.12) / 0.2, 0, 1);
  ctx.save(); ctx.globalAlpha = fade; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const stroke = (fn, w, col) => { ctx.beginPath(); fn(); ctx.lineWidth = w; ctx.strokeStyle = col; ctx.stroke(); };
  const signPath = () => { const m = Math.max(2, Math.ceil(n * uSign)); for (let i = 0; i < m; i++) i ? ctx.lineTo(path[i].x, path[i].y) : ctx.moveTo(path[i].x, path[i].y); };
  const linkPath = () => { for (let i = 0; i <= 24; i++) { const q = bez(i / 24 * uLink); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); } };
  stroke(signPath, 22, 'rgba(255,214,90,0.35)'); stroke(signPath, 6, '#fff6c0');
  if (uLink > 0) {
    const wob = Math.sin(game.time * 30) * 1.5;
    stroke(linkPath, 16, 'rgba(255,214,90,0.32)'); stroke(linkPath, 4 + wob * 0.3, '#fffbe0');
    const b = bez(uLink);
    const gl = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 26); gl.addColorStop(0, 'rgba(255,255,235,1)'); gl.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(b.x, b.y, 26, 0, 7); ctx.fill();
  }
  if (uLink >= 1) { // the glint in the eye
    const g = clamp((k - 0.32) / 0.5, 0, 1), r = 16 + 26 * Math.sin(Math.min(1, g * 1.6) * Math.PI * 0.5) * (1 - g * 0.5);
    const gl = ctx.createRadialGradient(eye.x, eye.y, 0, eye.x, eye.y, r * 2.2); gl.addColorStop(0, 'rgba(255,255,240,0.95)'); gl.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(eye.x, eye.y, r * 2.2, 0, 7); ctx.fill();
    drawSparkle(ctx, eye.x, eye.y, r, '#ffffff', k * 1.5);
    drawSparkle(ctx, eye.x, eye.y, r * 0.55, '#ffe27a', -k * 2 + 0.78);
  }
  ctx.restore();
}

// The sign zone: a soft lit patch of lawn around the dog, with a ghost of the sign tracing itself over the dog.
function drawZone(ctx, d, L, { ghost = null, label = null } = {}) {
  const z = signZone(d, L), drawing = S.trail.down, pulse = 0.5 + 0.5 * Math.sin(game.time * 2.4);
  ctx.save();
  ctx.fillStyle = `rgba(255,252,235,${drawing ? 0.16 : 0.1 + pulse * 0.05})`; roundRect(ctx, z.x, z.y, z.w, z.h, 30); ctx.fill();
  ctx.setLineDash([3, 13]); ctx.lineCap = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = `rgba(255,255,255,${drawing ? 0.5 : 0.65 + pulse * 0.3})`;
  roundRect(ctx, z.x, z.y, z.w, z.h, 30); ctx.stroke(); ctx.setLineDash([]);
  ctx.restore();
  if (label && !drawing) {
    ctx.font = font(16); const w = ctx.measureText(label).width + 52;
    // on the zone's edge where it never covers the dog's face: top middle, else top left / right (away from the
    // head), else the bottom edge. The choice is sticky so the chip does not hop about.
    const hr = R3 ? R3.headRect() : null;
    const spots = [[W / 2 - w / 2, z.y - 17], [24, z.y - 17], [W - 24 - w, z.y - 17], [W / 2 - w / 2, z.y + z.h - 17]];
    if (hr && (hr.x0 + hr.x1) / 2 < W / 2) [spots[1], spots[2]] = [spots[2], spots[1]];
    const hits = ([x, y], m = 6) => hr && x < hr.x1 + m && x + w > hr.x0 - m && y < hr.y1 + m && y + 34 > hr.y0 - m;
    const cur = S.chipSpot || 0;
    let pick = !hits(spots[0], cur ? 18 : 6) ? 0 : cur && !hits(spots[cur]) ? cur : spots.findIndex(sp => !hits(sp));
    if (pick < 0) pick = 3;
    S.chipSpot = pick;
    const [x, y] = spots[pick];
    ctx.fillStyle = 'rgba(255,250,240,0.96)'; roundRect(ctx, x, y, w, 34, 17); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(90,61,49,0.55)'; ctx.stroke();
    drawSparkle(ctx, x + 20, y + 17, 9, '#f0b429', game.time * 2);
    text(ctx, label, x + 34, y + 18, { size: 16, align: 'left', color: PAL.ink });
  }
}
// A ghost finger tracing the sign right across the dog's body (drawn over the dog).
function drawGhostSign(ctx, d, L, ghost) {
  if (ghost && !S.trail.down && !S.trail.visible(game.time)) {
    const b = signZone(d, L).dog, s = Math.min(b.w, b.h) * 0.42, cx = b.x + b.w / 2, cy = b.y + b.h * 0.52;
    const per = 2.6, k = (game.time % per) / per, u = ease(Math.min(1, k * 1.35)), al = Math.min(1, (1 - k) * 5) * 0.8;
    const shape = ghost.shape, glyph = o => ghost.own ? drawSignGlyph(ctx, ghost.own, cx, cy, s, o) : drawGestureGlyph(ctx, ghost.gesture, cx, cy, s, o);
    if (ghost.tap) { pulseRing(ctx, cx, cy, 0); return; }
    ctx.save(); ctx.globalAlpha = al;
    glyph({ color: 'rgba(255,255,255,0.55)', width: 14, upto: Math.max(0.02, u) });
    glyph({ color: 'rgba(255,240,170,0.95)', width: 5, upto: Math.max(0.02, u) });
    const q = shapeAt(shape, u); const fx = cx + q.x * s, fy = cy + q.y * s;
    const gl = ctx.createRadialGradient(fx, fy, 0, fx, fy, 26); gl.addColorStop(0, 'rgba(255,255,240,0.95)'); gl.addColorStop(1, 'rgba(255,230,150,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(fx, fy, 26, 0, 7); ctx.fill();
    ctx.restore();
  }
}

function meter(ctx, x, y, w, h, v, { glow = false } = {}) {
  ctx.fillStyle = 'rgba(90,61,49,0.16)'; roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
  const col = v >= RELIABLE ? '#ffc23d' : v >= KNOWN ? PAL.sage : PAL.peach;
  if (v > 0) { ctx.fillStyle = col; roundRect(ctx, x, y, Math.max(h, w * v / 100), h, h / 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; roundRect(ctx, x + 3, y + 2, Math.max(0, w * v / 100 - 6), h * 0.35, h / 4); ctx.fill(); }
  ctx.fillStyle = 'rgba(90,61,49,0.5)'; ctx.fillRect(x + w / 2 - 1, y + 2, 2, h - 4); // "known" notch
  ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, x, y, w, h, h / 2); ctx.stroke();
  if (glow && v >= RELIABLE) drawSparkle(ctx, x + w - 4, y + h / 2, 7 + Math.sin(game.time * 6) * 2, '#fff', game.time);
}

function lines(ctx, str, maxW, size) {
  ctx.font = font(size, 700); const out = []; let line = '';
  for (const word of String(str).split(' ')) { const t = line ? line + ' ' + word : word; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = word; } else line = t; }
  if (line) out.push(line); return out;
}
function coachBubble(ctx, x, y, w, str, { size = 19, maxLines = 3 } = {}) {
  let ls = lines(ctx, str, w - 76, size); if (ls.length > maxLines) { size -= 2; ls = lines(ctx, str, w - 76, size); }
  const h = Math.max(62, ls.length * size * 1.28 + 22);
  const pop = ease(S.coachT * 5); ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.scale(0.96 + 0.04 * pop, 0.96 + 0.04 * pop); ctx.translate(-x - w / 2, -y - h / 2);
  panel(ctx, x, y, w, h, { fill: 'rgba(255,250,240,0.96)', r: 20 });
  ctx.fillStyle = PAL.butter; ctx.beginPath(); ctx.arc(x + 32, y + h / 2, 21, 0, 7); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  icon(ctx, 'paw', x + 32, y + h / 2 + 1, 24, PAL.cocoa);
  ctx.fillStyle = PAL.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = font(size, 700);
  ls.forEach((l, i) => ctx.fillText(l, x + 62, y + h / 2 + (i - (ls.length - 1) / 2) * size * 1.28));
  ctx.restore();
  return h;
}

function chip(ctx, x, y, label, { fill = PAL.cream, color = PAL.ink, ic, size = 15 } = {}) {
  ctx.font = font(size); const w = ctx.measureText(label).width + (ic ? 44 : 24);
  ctx.fillStyle = fill; roundRect(ctx, x, y, w, size + 16, (size + 16) / 2); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(90,61,49,0.55)'; ctx.stroke();
  if (ic) icon(ctx, ic, x + 17, y + (size + 16) / 2, size + 4);
  text(ctx, label, x + (ic ? 32 : 12), y + (size + 16) / 2 + 1, { size, color, align: 'left' });
  return w;
}

function dogPicker(ctx, d, y) {
  const dogs = game.state.dogs; const n = dogs.length; const gap = 10;
  const w = Math.min(160, (W - 32 - gap * (n - 1)) / n); let x = (W - (n * w + (n - 1) * gap)) / 2;
  dogs.forEach((dd, i) => {
    const sel = dd.id === d.id;
    ui.button(ctx, { id: 'dog_' + i, x, y, w, h: 48, label: dd.name, on: sel, style: sel ? 'primary' : 'secondary', color: sel ? PAL.butter : undefined, size: 20,
      onTap: () => { if (sel) return; S.dogId = dd.id; game.state.activeDogId = dd.id; trainingDay(dd, game.now()); dd.tricks ??= {}; dd.signs ??= {}; toList(); play('yip'); game.save(); } });
    x += w + gap;
  });
}

function drawList(ctx, d) {
  const L = layout(), now = game.now();
  // header (shared style) + wallet
  const nKnown = TRICK_IDS.filter(id => (d.tricks[id] || 0) >= KNOWN).length;
  // yard window: the page is paper, with a rounded window onto the 3D yard
  ctx.save(); ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000'; roundRect(ctx, 12, L.yardTop, W - 24, L.yardBot - L.yardTop, 24); ctx.fill(); ctx.restore();
  ui.header(ctx, 'Trick School', { subtitle: `${d.name} knows ${nKnown} trick${nKnown === 1 ? '' : 's'}`, wallet: { money: game.state.money, pawPoints: game.state.pawPoints || 0 } });
  dogPicker(ctx, d, 86);
  ctx.save(); roundRect(ctx, 12, L.yardTop, W - 24, L.yardBot - L.yardTop, 24); ctx.clip();
  drawDogFx(ctx, d, L);
  // today's learning
  const left = learnLeft(d, now), used = DAILY_CAP - left;
  panel(ctx, 24, L.yardTop + 12, 200, 50, { fill: 'rgba(255,250,240,0.93)', r: 16, shadow: false, border: 'rgba(90,61,49,0.5)' });
  text(ctx, left > 0 ? "Today's lessons" : 'Head full today!', 38, L.yardTop + 27, { size: 15, align: 'left', color: PAL.cocoa });
  ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, 38, L.yardTop + 40, 172, 12, 6); ctx.fill();
  ctx.fillStyle = left > 0 ? PAL.sky : PAL.rose; roundRect(ctx, 38, L.yardTop + 40, Math.max(12, 172 * used / DAILY_CAP), 12, 6); ctx.fill();
  // learning factors
  let fy = L.yardTop + 70;
  for (const c of learnFactors(d, now).chips.slice(0, 3)) { chip(ctx, 24, fy, c.label, { fill: c.good ? PAL.mint : '#fde1d6', size: 14 }); fy += 36; }
  ctx.restore();
  ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, 12, L.yardTop, W - 24, L.yardBot - L.yardTop, 24); ctx.stroke();
  // practice (top-right of the yard, clear of the dog and the treat jar) + treat count
  const anyKnown = TRICK_IDS.some(id => (d.tricks[id] || 0) > 0);
  ui.button(ctx, { id: 'practice', x: W - 182, y: L.yardTop + 12, w: 158, h: 52, label: 'Practice', icon: 'star', style: anyKnown ? 'primary' : 'secondary', onTap: anyKnown ? startPractice : () => ui.toast(`Teach ${d.name} a trick first.`, { icon: 'star' }) });
  ctx.font = font(16); const tw = ctx.measureText(`${treats()} treats`).width + 44;
  chip(ctx, W - 24 - tw, L.yardTop + 74, `${treats()} treats`, { ic: 'bone', size: 16, fill: 'rgba(255,250,240,0.93)' });
  // trick cards
  S.cards = [];
  const cols = 4, gap = 8, cw = (W - 24 - gap * (cols - 1)) / cols, ch = L.ch;
  TRICK_IDS.forEach((id, i) => {
    const x = 12 + (i % cols) * (cw + gap), y = L.gridTop + Math.floor(i / cols) * (ch + gap);
    trickCard(ctx, d, id, x, y, cw, ch); S.cards.push({ id, x, y, w: cw, h: ch });
  });
}

function trickCard(ctx, d, id, x, y, w, h) {
  const t = TRICKS[id], m = d.tricks[id] || 0, lock = trickLock(d, id, game.now());
  const resting = !lock && learnLeft(d, game.now()) <= 0; // daily cap reached: lessons tomorrow (no treats spent)
  ui.zone('trick_' + id, x, y, w, h, `${t.name}, ${lock ? 'locked: ' + lock.short : resting ? 'tomorrow' : masteryLabel(m)}`, () => startTeach(id));
  const pressed = S.press && S.mode === 'list' && S.press.moved < 14 && S.press.x >= x && S.press.x <= x + w && S.press.y >= y && S.press.y <= y + h;
  const dy = pressed ? 3 : 0;
  const fill = lock || resting ? '#eee3d8' : m >= RELIABLE ? '#fff1c2' : m >= KNOWN ? '#e6f4e3' : PAL.cream;
  panel(ctx, x, y + dy, w, h, { fill, r: 16, shadow: !pressed });
  const gy = y + dy + 19;
  ctx.save(); if (lock) ctx.globalAlpha = 0.55; else if (resting) ctx.globalAlpha = 0.7;
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.arc(x + 20, gy, 14, 0, 7); ctx.fill();
  if (lock) drawLock(ctx, x + 20, gy + 1);
  else signGlyph(ctx, d, id, x + 20, gy, 10, { width: 3, color: PAL.terracotta });
  ctx.globalAlpha = 1; // (the name stays readable on a locked card)
  text(ctx, t.name, x + 38, gy, { color: lock || resting ? '#6d5a4e' : PAL.ink, size: 15, align: 'left', maxWidth: w - 42, oneLine: ui.prefs.textSize === 'large' || !t.name.includes(' ') });
  ctx.restore();
  if (lock) {
    text(ctx, lock.short, x + w / 2, y + dy + h - 22, { size: 12, color: PAL.terracotta, maxWidth: w - 12, weight: 800, oneLine: true });
  } else {
    text(ctx, resting ? 'Tomorrow' : masteryLabel(m) + (m > 0 && m < 100 ? ` ${Math.round(m)}%` : ''), x + 10, y + dy + h - 28, { size: 12, align: 'left', color: m >= KNOWN ? PAL.good : PAL.cocoa, weight: 800, maxWidth: w - 20, oneLine: true });
    meter(ctx, x + 9, y + dy + h - 17, w - 18, 11, m, { glow: true });
    if (m >= RELIABLE) icon(ctx, 'star', x + w - 14, y + dy + h - 30, 18, '#ffb938');
  }
}
function drawLock(ctx, x, y) {
  ctx.save(); ctx.translate(x, y); ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa;
  ctx.beginPath(); ctx.arc(0, -6, 6, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = PAL.cocoa; roundRect(ctx, -9, -6, 18, 14, 4); ctx.fill();
  ctx.fillStyle = PAL.cream; ctx.beginPath(); ctx.arc(0, 0, 2.2, 0, 7); ctx.fill();
  ctx.restore();
}

function topBar(ctx, title, sub, d, wallet = false) {
  ui.button(ctx, { id: 'back', x: 14, y: 14, w: 56, h: 56, icon: 'back', style: 'round', color: PAL.cream, onTap: toList });
  ui.header(ctx, title, { x: 82, y: 10, size: 28, subtitle: sub, maxWidth: wallet ? undefined : W - 82 - 196,
    wallet: wallet ? { money: game.state.money, pawPoints: game.state.pawPoints || 0 } : undefined });
}

function stepper(ctx, phase, y, cueMode = false) {
  const steps = cueMode ? [['Coax', 'skip'], ['Sign', 'cue'], ['Reward', 'reward']] : [['Coax', 'lure'], ['Sign', 'name'], ['Reward', 'reward']];
  const idx = phase === 'lure' ? 0 : phase === 'name' || phase === 'cue' ? 1 : 2;
  const w = 150, gap = 18, x0 = (W - (3 * w + 2 * gap)) / 2;
  steps.forEach(([lab], i) => {
    const x = x0 + i * (w + gap), act = i === idx, done = i < idx || (phase === 'after' && i === 2);
    if (i) { ctx.fillStyle = done || act ? PAL.cocoa : 'rgba(90,61,49,0.3)'; ctx.fillRect(x - gap, y + 17, gap, 3); }
    const skipped = cueMode && i === 0;
    ctx.save(); if (skipped) ctx.globalAlpha = 0.55;
    ctx.fillStyle = act ? PAL.butter : skipped ? 'rgba(255,250,240,0.85)' : done ? PAL.mint : 'rgba(255,250,240,0.85)';
    roundRect(ctx, x, y, w, 36, 18); ctx.fill(); ctx.lineWidth = act ? 3 : 2; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
    ctx.fillStyle = act ? PAL.coral : done ? PAL.sage : '#e8dccd'; ctx.beginPath(); ctx.arc(x + 18, y + 18, 12, 0, 7); ctx.fill();
    text(ctx, done && !skipped ? '✓' : String(i + 1), x + 18, y + 19, { size: 15, color: PAL.white });
    text(ctx, lab, x + 36, y + 19, { size: 17, align: 'left', color: act ? PAL.ink : PAL.cocoa });
    if (skipped) { ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x + 34, y + 19); ctx.lineTo(x + 36 + 46, y + 19); ctx.stroke(); }
    ctx.restore();
  });
}

// Compact coach: three step dots + the current line, in one slim chip (after the first trick is learnt).
function coachChip(ctx, x, y, w, phase, cueMode, str) {
  const idx = phase === 'lure' ? 0 : phase === 'name' || phase === 'cue' ? 1 : 2;
  let size = 16, ls = lines(ctx, str, w - 92, size); if (ls.length > 2) { size = 14; ls = lines(ctx, str, w - 92, size).slice(0, 3); }
  const lh = tpx(size) * 1.25, h = Math.max(46, ls.length * lh + 18), pop = ease(S.coachT * 5);
  ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.scale(0.97 + 0.03 * pop, 0.97 + 0.03 * pop); ctx.translate(-x - w / 2, -y - h / 2);
  ctx.fillStyle = 'rgba(255,250,240,0.94)'; roundRect(ctx, x, y, w, h, Math.min(28, h / 2)); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(90,61,49,0.5)'; ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const dx = x + 22 + i * 18, act = i === idx, done = i < idx || phase === 'after', skip = cueMode && i === 0;
    ctx.fillStyle = act ? PAL.coral : done && !skip ? PAL.sage : 'rgba(90,61,49,0.22)';
    ctx.beginPath(); ctx.arc(dx, y + h / 2, act ? 7 : 5, 0, 7); ctx.fill();
  }
  ctx.fillStyle = PAL.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = font(size, 700);
  ls.forEach((l, i) => ctx.fillText(l, x + 76, y + h / 2 + (i - (ls.length - 1) / 2) * lh + 1));
  ctx.restore();
  return h;
}

function drawTeach(ctx, d) {
  const T = S.T, t = TRICKS[T.id], L = layout();
  // top: title + mastery
  const m = T.meter;
  topBar(ctx, t.name, `${masteryLabel(d.tricks[T.id] || 0)} · ${d.name}${T.reps ? ` · done ${T.reps}x` : ''}`, d);
  panel(ctx, W - 186, 16, 170, 54, { fill: 'rgba(255,250,240,0.94)', r: 16, shadow: false, border: 'rgba(90,61,49,0.5)' });
  text(ctx, `Mastery ${Math.round(m)}%`, W - 101, 32, { size: 15, color: PAL.cocoa });
  meter(ctx, W - 176, 46, 150, 14, m, { glow: true });
  const cueMode = T.phase === 'cue' || ((T.phase === 'reward' || T.phase === 'after') && T.cueRep);
  const signing = T.phase === 'name' || T.phase === 'cue', c = compact();
  let cardY;
  if (c) { const y = Math.max(84, ui._headerBottom || 0); cardY = y + 10 + coachChip(ctx, 14, y, W - 28, T.phase === 'done' ? 'after' : T.phase, cueMode, S.coach); }
  else {
    stepper(ctx, T.phase === 'done' ? 'after' : T.phase, 82, cueMode);
    cardY = 128 + coachBubble(ctx, 14, 128, W - 28, S.coach) + 12;
  }
  const g = geom(d, L);
  let ghost = null;
  if (signing) {
    const own = d.signs?.[T.id];
    ghost = T.newSign || (T.phase === 'cue' && T.cue && T.cue.fired) ? null
      : { own, gesture: t.gesture, shape: own ? signShape(own) : gestureShape(t.gesture), tap: own ? !!own.tap : t.gesture === 'tap-paw' };
    drawZone(ctx, d, L, { ghost, label: T.newSign ? `Draw any shape over ${d.name}` : `Draw the sign over ${d.name}` });
  }
  // lure guide (ghost hand showing the motion)
  if (T.phase === 'lure' && !T.lure.down && !T.butterfly) drawLureGuide(ctx, t, g);
  drawDogFx(ctx, d, L);
  if (signing && ghost) drawGhostSign(ctx, d, L, ghost);
  stepZone(d);
  if (T.phase === 'lure' && t.lure === 'paw') pulseRing(ctx, g.paw.x, g.paw.y, T.lure.progress);
  if (T.phase === 'lure' && t.lure === 'pawhigh') pulseRing(ctx, g.pawHigh.x, g.pawHigh.y, T.lure.progress);
  if (T.butterfly) drawButterfly(ctx, T.butterfly.x, T.butterfly.y, game.time);
  // the lure itself
  if (T.phase === 'lure' && T.lure.down) drawLure(ctx, T.lure);
  // sign hint card (up in the sky, clear of the zone where you draw)
  if (signing) { const cs = c ? (H < 1000 ? 100 : 116) : H < 1000 ? 120 : 140; drawSignCard(ctx, d, T, S.a.facing > 0 ? 14 : W - cs - 14, cardY, cs); }
  drawTrail(ctx);
  drawThread(ctx);
  if (T.fly) {
    const u = ease(T.fly.t / 0.45), f = T.fly;
    const x = f.from.x + (f.to.x - f.from.x) * u, y = f.from.y + (f.to.y - f.from.y) * u - Math.sin(u * Math.PI) * 120;
    drawTreat(ctx, x, y, 1.1, u * 8);
  }
  // bottom action strip
  const by = H - NAV_H - 84;
  if (T.phase === 'lure') {
    chip(ctx, 16, by + 22, treats() ? `Lure: treat (${treats()} left)` : 'Lure: hand (no treats)', { ic: treats() ? 'bone' : 'paw', size: 16, fill: 'rgba(255,250,240,0.95)' });
    if (T.lure.progress > 0) { meter(ctx, W - 180, by + 30, 160, 16, T.lure.progress * 100); text(ctx, 'Coaxing...', W - 100, by + 16, { size: 15, color: PAL.ink, stroke: { color: PAL.white, width: 4 } }); }
  } else if (T.phase === 'name') {
    const u = clamp(T.nameLeft / T.nameMax, 0, 1);
    panel(ctx, 16, by + 12, W - 32, 52, { fill: 'rgba(255,250,240,0.95)', r: 18 });
    const label = T.newSign ? `Draw any shape: it becomes ${t.name}'s sign` : isMotionTrick(T.id) ? `Sign it while it's fresh in ${d.name}'s mind!` : `${d.name} is holding the pose`;
    text(ctx, label, 34, by + 31, { size: 16, align: 'left', color: PAL.cocoa, maxWidth: W - 68 });
    ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, 34, by + 44, W - 68, 10, 5); ctx.fill();
    ctx.fillStyle = u < 0.3 ? PAL.coral : PAL.sage; roundRect(ctx, 34, by + 44, Math.max(10, (W - 68) * u), 10, 5); ctx.fill();
  } else if (T.phase === 'cue') {
    chip(ctx, 16, by + 22, T.cue.fired ? 'It clicked!' : S.trail.down ? `${d.name} is watching your finger` : `${d.name} is watching you`, { ic: 'star', size: 16, fill: T.cue.fired ? PAL.butter : 'rgba(255,250,240,0.95)' });
    if (!T.cue.fired && !S.trail.down) ui.button(ctx, { id: 'cue_coax', x: W - 196, y: by + 12, w: 180, h: 56, label: 'Coax instead', icon: 'bone', style: 'secondary', size: 18,
      onTap: () => { T.phase = 'lure'; T.lure = newLure(); T.cue = null; say(nameFill(byHand(t.coax), d), coaxShort(t, d)); } });
  } else if (T.phase === 'reward') {
    const pulse = 1 + Math.sin(game.time * 6) * 0.03;
    ctx.save(); ctx.translate(W / 2, by + 40); ctx.scale(pulse, pulse); ctx.translate(-W / 2, -by - 40);
    const left = learnLeft(d, game.now()), no = noLearning(d, T.id), est = gainFor(d, T.id, game.now(), { reward: 'treat' });
    ui.button(ctx, { id: 'reward_treat', x: 24, y: by + 8, w: W / 2 - 36, h: 64, label: no === 'full' ? 'Brain full' : `Treat ×${treats()}`, icon: 'bone', disabled: !treats() || !!no, onTap: () => giveReward('treat') });
    if (!no && left < est) text(ctx, `Only +${left} more today`, 24 + (W / 2 - 36) / 2, by - 6, { size: 14, color: PAL.terracotta, stroke: { color: PAL.white, width: 4 } });
    else if (no) text(ctx, no === 'full' ? 'Pets only: no learning left today' : `Pets only: ${d.name} knows this by heart`, W / 2, by - 6, { size: 14, color: PAL.terracotta, stroke: { color: PAL.white, width: 4 } });
    ui.button(ctx, { id: 'reward_pet', x: W / 2 + 12, y: by + 8, w: W / 2 - 36, h: 64, label: 'Praise pet', icon: 'heart', style: 'secondary', color: PAL.rose, onTap: () => giveReward('pet') });
    ctx.restore();
  } else if (T.phase === 'done') {
    ui.button(ctx, { id: 'done_practice', x: 24, y: by + 8, w: W / 2 - 36, h: 64, label: 'Practice', icon: 'star', onTap: startPractice });
    ui.button(ctx, { id: 'done_list', x: W / 2 + 12, y: by + 8, w: W / 2 - 36, h: 64, label: 'All tricks', style: 'secondary', onTap: toList });
  }
}

function pulseRing(ctx, x, y, prog) {
  const k = (game.time * 1.4) % 1;
  ctx.save(); ctx.strokeStyle = `rgba(255,236,150,${1 - k})`; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, 24 + k * 30, 0, 7); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.arc(x, y, 30, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  if (prog > 0) { ctx.strokeStyle = PAL.butter; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(x, y, 30, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2); ctx.stroke(); }
  ctx.restore();
}

function drawLureGuide(ctx, t, g) {
  const guide = lureGuide(t.lure, g); const pts = guide.pts;
  if (t.lure === 'paw') return;
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.setLineDash([2, 12]); ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); ctx.setLineDash([]);
  // arrowhead at the end
  const [ex, ey] = pts[pts.length - 1], [px, py] = pts[pts.length - 2]; const an = Math.atan2(ey - py, ex - px);
  ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.beginPath(); ctx.moveTo(ex + Math.cos(an) * 10, ey + Math.sin(an) * 10);
  ctx.lineTo(ex + Math.cos(an + 2.4) * 14, ey + Math.sin(an + 2.4) * 14); ctx.lineTo(ex + Math.cos(an - 2.4) * 14, ey + Math.sin(an - 2.4) * 14); ctx.fill();
  // moving ghost lure
  const period = guide.fast ? 1.3 : 2.4, k = (game.time % period) / period;
  const u = guide.fast ? ease(Math.min(1, k * 2.2)) : ease(Math.min(1, k * 1.25));
  const shape = pts.map(([x, y]) => [x, y]); const q = shapeAt(shape, u);
  ctx.globalAlpha = Math.min(1, (1 - k) * 4) * 0.85;
  if (treats()) drawTreat(ctx, q.x, q.y, 0.9); else drawHandLure(ctx, q.x, q.y, 0.9);
  ctx.globalAlpha *= 0.7; ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(q.x + 6, q.y + 30, 16, 0, 7); ctx.fill();
  ctx.restore();
  if (guide.ring && t.lure === 'still') pulseRing(ctx, guide.ring.x, guide.ring.y, S.T.lure.progress);
}

function drawLure(ctx, L) {
  const x = L.x, y = L.y, bob = Math.sin(game.time * 8) * 2;
  const has3D = treats() && R3 && R3.yard.treat.visible; // the treat itself is a 3D biscuit in the yard
  const g = ctx.createRadialGradient(x, y, 4, x, y, 44); g.addColorStop(0, `rgba(255,245,200,${has3D ? 0.3 : 0.9})`); g.addColorStop(1, 'rgba(255,245,200,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 44, 0, 7); ctx.fill();
  if (L.progress > 0) {
    ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(x, y, 30, 0, 7); ctx.stroke();
    ctx.strokeStyle = '#ffc23d'; ctx.beginPath(); ctx.arc(x, y, 30, -Math.PI / 2, -Math.PI / 2 + L.progress * Math.PI * 2); ctx.stroke();
  }
  if (!has3D) { if (treats()) drawTreat(ctx, x, y + bob, 1.15, Math.sin(game.time * 3) * 0.2); else drawHandLure(ctx, x, y + bob, 1.2); }
  // fingertip
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.arc(x, y + 26, 13, 0, 7); ctx.fill();
}

function drawSignCard(ctx, d, T, x, y, s) {
  const t = TRICKS[T.id], own = d.signs?.[T.id];
  panel(ctx, x, y, s, s + 28, { fill: 'rgba(255,250,240,0.95)', r: 20 });
  const cx = x + s / 2, cy = y + 28 + s / 2 - 6, r = s * 0.32;
  if (T.newSign) { // inventing a sign: any shape; the catalogue sign is only an idea
    text(ctx, 'Your sign!', cx, y + 20, { size: 16, color: PAL.terracotta });
    ctx.save(); ctx.setLineDash([5, 7]); ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(200,100,74,0.45)';
    roundRect(ctx, x + 14, y + 34, s - 28, s * 0.42, 14); ctx.stroke(); ctx.restore();
    text(ctx, 'Draw any', cx, y + 34 + s * 0.13, { size: 15, color: PAL.cocoa });
    text(ctx, 'shape', cx, y + 34 + s * 0.29, { size: 15, color: PAL.cocoa });
    const iy = y + 34 + s * 0.42 + s * 0.17;
    text(ctx, 'Idea:', cx - 6, iy, { size: 14, color: PAL.cocoa, align: 'right' });
    drawGestureGlyph(ctx, t.gesture, cx + s * 0.16, iy, s * 0.11, { color: 'rgba(200,100,74,0.75)', width: 3 });
    text(ctx, s < 130 ? 'or anything!' : 'or anything you like', cx, y + s + 12, { size: 12, color: PAL.terracotta, maxWidth: s - 12, weight: 700 });
    return;
  }
  text(ctx, `${t.name}'s sign`, cx, y + 20, { size: 15, color: PAL.cocoa, maxWidth: s - 16 });
  const shape = own ? signShape(own) : gestureShape(t.gesture);
  const isTap = own ? !!own.tap : t.gesture === 'tap-paw';
  const glyph = (o) => own ? drawSignGlyph(ctx, own, cx, cy, r * (o.k || 1), o) : drawGestureGlyph(ctx, t.gesture, cx, cy, r * (o.k || 1), o);
  glyph({ color: 'rgba(200,100,74,0.25)', width: 6 });
  const k = (game.time % 1.8) / 1.5;
  if (isTap) glyph({ color: PAL.terracotta, width: 5, k: 0.8 + 0.2 * Math.sin(game.time * 6) });
  else {
    const u = ease(Math.min(1, k));
    glyph({ color: PAL.terracotta, width: 6, upto: Math.max(0.02, u) });
    const q = shapeAt(shape, u);
    drawSparkle(ctx, cx + q.x * r, cy + q.y * r, 11, '#ffd23f', game.time * 3);
  }
  text(ctx, own ? (isTap ? 'Tap on ' + d.name : 'Your sign') : GESTURES[t.gesture].name, cx, y + s + 12, { size: 14, color: PAL.terracotta, maxWidth: s - 12 });
}

// The sign trail, dimmed where it crosses the dog's head (so the glow never hides the face). The trail draws itself
// with absolute alphas, so the dim pass goes through a context view that scales every alpha it sets.
const dimView = (ctx, k) => new Proxy(ctx, {
  get(t, p) { const v = t[p]; return typeof v === 'function' ? v.bind(t) : v; },
  set(t, p, v) { t[p] = p === 'globalAlpha' ? v * k : v; return true; },
});
function drawTrail(ctx) {
  const tr = S.trail;
  if (!R3 || !R3.d3 || !tr.visible(game.time)) { tr.draw(ctx, game.time); return; }
  const r = R3.headRect(), cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2, rx = (r.x1 - r.x0) / 2, ry = (r.y1 - r.y0) / 2;
  const oval = () => ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
  ctx.save(); ctx.beginPath(); ctx.rect(-10, -10, W + 20, H + 20); oval(); ctx.clip('evenodd'); tr.draw(ctx, game.time); ctx.restore();
  ctx.save(); ctx.beginPath(); oval(); ctx.clip(); tr.draw(dimView(ctx, 0.3), game.time); ctx.restore();
}

function drawPractice(ctx, d) {
  const L = layout();
  topBar(ctx, 'Practice', `${d.name} · draw a sign`, d, true);
  coachChip(ctx, 14, Math.max(84, ui._headerBottom || 0), W - 28, 'name', false, S.coach);
  if (L.sheet.ids.length) drawZone(ctx, d, L, { label: S.P && S.P.busy > 0 ? null : `Draw a sign over ${d.name}` });
  drawDogFx(ctx, d, L);
  drawTrail(ctx);
  // sign sheet: the tricks this dog has been taught, each with its sign and mastery
  const sh = L.sheet, top = L.freeBot + 6;
  panel(ctx, 10, top, W - 20, sh.h, { fill: 'rgba(255,250,240,0.95)', r: 20 });
  if (!sh.ids.length) { text(ctx, `No tricks taught yet. Teach ${d.name} one first!`, W / 2, top + sh.h / 2, { size: 17, color: PAL.cocoa }); return; }
  const cols = 4, gap = 6, cw = (W - 36 - gap * (cols - 1)) / cols, rh = sh.rh;
  sh.ids.forEach((id, i) => {
    const t = TRICKS[id], m = d.tricks[id] || 0;
    const x = 18 + (i % cols) * (cw + gap), y = top + 9 + Math.floor(i / cols) * (rh + 6);
    const last = S.P && S.P.last && S.P.last.id === id && S.P.busy > 0;
    ctx.fillStyle = last ? '#fff1c2' : 'rgba(255,255,255,0.85)'; roundRect(ctx, x, y, cw, rh, 12); ctx.fill();
    if (last) { ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.coral; ctx.stroke(); }
    ui.zone('sign_' + id, x, y, cw, rh, `Show ${t.name}'s sign`, () => { if (S.P && S.P.busy <= 0) { drawSign(d, id); judgePractice(d); } });
    signGlyph(ctx, d, id, x + 20, y + rh / 2, Math.min(12, rh * 0.24), { width: 3, color: PAL.terracotta });
    text(ctx, t.name, x + 38, y + rh * 0.36, { size: 14, align: 'left', maxWidth: cw - 42 });
    meter(ctx, x + 38, y + rh * 0.62, cw - 46, 9, m);
  });
}

function drawCele(ctx, d) {
  const c = S.cele, k = ease(c.t * 2.2);
  ctx.save();
  ctx.fillStyle = `rgba(40,25,18,${0.5 * k})`; ctx.fillRect(0, 0, W, H);
  const cx = W / 2, cy = H * 0.4;
  // sunburst
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(game.time * 0.3); ctx.globalAlpha = 0.35 * k;
  for (let i = 0; i < 16; i++) { ctx.fillStyle = i % 2 ? '#ffe9a8' : '#fff7dc'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 1000, i / 16 * Math.PI * 2, (i + 1) / 16 * Math.PI * 2); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  const s = 0.4 + 0.6 * ease(c.t * 2.5) + Math.sin(c.t * 9) * 0.04 * Math.max(0, 1 - c.t);
  ctx.save(); ctx.translate(cx, cy - 70); ctx.scale(s, s);
  drawRosette(ctx, 0, 0, 74, game.time, c.tier === 'reliable' ? '#ffb938' : PAL.coral);
  ctx.restore();
  panel(ctx, 30, cy + 70, W - 60, 190, { fill: PAL.cream });
  text(ctx, c.tier === 'reliable' ? 'Reliable!' : 'New trick!', cx, cy + 104, { size: 20, color: PAL.terracotta });
  text(ctx, c.title, cx, cy + 142, { size: 30, maxWidth: W - 90 });
  text(ctx, c.sub, cx, cy + 180, { size: 17, color: PAL.cocoa, maxWidth: W - 90, weight: 700 });
  chip(ctx, cx - 80, cy + 204, `+${c.pts} Paw Points`, { ic: 'paw', size: 18, fill: PAL.butter });
  if (c.t > 0.8) text(ctx, 'Tap to continue', cx, cy + 290, { size: 17, color: PAL.cream });
  ctx.restore();
}
