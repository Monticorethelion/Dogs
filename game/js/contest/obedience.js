// Manners Showcase: the judge calls tricks; the player draws each trick's gesture on the mat
// before the timer runs out. The dog's performance comes from training/perform.js.
import { game } from '../game.js';
import { W, H } from '../config.js';
import { ui, PAL, text, panel, roundRect, wrapText } from '../ui.js';
import { drawDog, dogAnchors } from '../dog/render.js';
import { audio } from '../audio.js';
import { TRICKS, GESTURES } from '../data/tricks.js';
import { CONTESTS } from './data.js';
import { Particles, drawPerson, drawCrowd, makeRng, DISPLAY_FONT, obedienceTrickCount, FREESTYLE_MAX, star } from './common.js';
import { recognizeLocal, gesturePath, GESTURE_LABEL } from './gestures.js';
import { performTrick as performFallback } from './perform-fallback.js';
import { gfx } from '../gfx/gfx.js';
import { createObedienceStage } from '../contest3d/obedience3d.js';

// Prefer the training piece's modules when they exist (loaded once, lazily).
let performImpl = null, recognizeImpl = null, shapeImpl = null, signImpl = null;
const ready = (async () => {
  try { const m = await import('../training/perform.js'); if (typeof m.performTrick === 'function') performImpl = m.performTrick; } catch { }
  try {
    const g = await import('../training/gestures.js');
    recognizeImpl = g.recognizeGesture || g.recognize || g.classifyGesture || g.classify || null;
    if (typeof g.gestureShape === 'function') shapeImpl = g.gestureShape;
    if (typeof g.signShape === 'function') signImpl = g.signShape;
  } catch { }
})();

// live: tricks added to the catalogue later are recognised too
const KNOWN_GESTURES = { has: (g) => !!g && Object.values(TRICKS).some(t => t.gesture === g) };
// want: the trick the judge is asking for. Without an own sign for it, its standard gesture (the guide on the mat) counts,
// also when it looks like the dog's own sign for another trick.
function recognize(pts, dog, want) {
  if (want && !dog.signs?.[want] && recognize(pts, { ...dog, signs: {} }) === TRICKS[want].gesture) return TRICKS[want].gesture;
  if (recognizeImpl) {
    try {
      let r = recognizeImpl(pts, dog);
      // Personal (per-dog) signs: trust the training recogniser, never fall back (it would misread them).
      if (dog && dog.signs && Object.keys(dog.signs).length) {
        if (r && typeof r === 'object') r = r.gesture || r.id || r.name;
        return typeof r === 'string' && KNOWN_GESTURES.has(r) ? r : null;
      }
      if (r && typeof r === 'object') r = r.gesture || r.name || r.id;
      if (typeof r === 'string' && KNOWN_GESTURES.has(r)) return r;
    } catch { }
  }
  return recognizeLocal(pts);
}
function perform(dog, id, rng) {
  try { if (performImpl) { const r = performImpl(dog, id, rng); if (r && typeof r.ok === 'boolean') return r; } } catch (e) { console.warn(e); }
  return performFallback(dog, id, rng);
}

// Hand-tuned class lists; tricks the training piece adds to data/tricks.js later join by difficulty.
const BASE_POOL = [
  ['sit', 'down', 'shake', 'spin'],
  ['sit', 'down', 'shake', 'spin', 'jump'],
  ['sit', 'down', 'shake', 'spin', 'jump', 'beg', 'bow'],
  ['down', 'shake', 'spin', 'jump', 'beg', 'bow', 'rollover'],
  ['down', 'shake', 'spin', 'jump', 'beg', 'bow', 'rollover', 'playdead'],
];
const IN_BASE = new Set(BASE_POOL.flat());
// Gestures the local recogniser can read. Labels exist for newer gestures too (hints), but those must pass the self-test.
const LOCAL_GESTURES = new Set(['tap-paw', 'swipe-down', 'swipe-down-long', 'swipe-up', 'swipe-up-long', 'circle', 'loop', 'zigzag', 'swipe-down-up']);
// A trick can be called only if its gesture can be recognised and shown (local recogniser, or the
// training piece's shape table once it has loaded).
function cueable(id) {
  const g = TRICKS[id]?.gesture; if (!g) return false;
  if (LOCAL_GESTURES.has(g)) return true;
  if (!shapeImpl || shapeImpl(g) === shapeImpl('\u0000')) return false;
  // self-test once: the canonical shape must read back as this gesture, or the judge can't fairly call it
  if (!(g in SELF_TEST)) {
    let ok = false;
    try { const pts = cuePathOf(g).map(p => ({ x: 270 + p.x * 130, y: 900 + p.y * 130 })); let r = recognizeImpl ? recognizeImpl(pts) : recognizeLocal(pts); if (r && typeof r === 'object') r = r.id; ok = r === g; } catch { }
    SELF_TEST[g] = ok;
  }
  return SELF_TEST[g];
}
const SELF_TEST = {};
const minClassFor = (id) => { const d = TRICKS[id].difficulty ?? 3; return d <= 1 ? 0 : d === 2 ? 1 : d === 3 ? 2 : 3; };
// Read live each call so new catalogue entries appear without a reload of this module.
export function classPool(cls) {
  const c = Math.max(0, Math.min(4, cls | 0));
  const base = BASE_POOL[c].filter(cueable);
  const extra = Object.keys(TRICKS).filter(id => !IN_BASE.has(id) && cueable(id) && c >= minClassFor(id) && !(c >= 3 && (TRICKS[id].difficulty ?? 3) <= 1));
  return base.concat(extra);
}
export const POOL = BASE_POOL;   // legacy export (static lists); use classPool() for the live list
const LIMIT = [8, 7, 6, 5.2, 4.6];
const CALLS = ['{t}, please!', 'And now... {t}!', "Let's see {t}!", '{t}, if you would!', 'Next: {t}!'];
export const KNOWN_MASTERY = 50;
// Which tricks a class can call, and which of them this dog knows.
export function classTricks(cls) { return classPool(cls); }
export function knownForClass(dog, cls) { return classTricks(cls).filter(id => (dog.tricks?.[id] || 0) >= KNOWN_MASTERY); }
// Where the dog rests after a trick (so the judge never calls the pose the dog is already in).
export const REST_POSE = { sit: 'sit', down: 'lie', shake: 'sit', spin: 'stand', beg: 'sit', bow: 'stand', jump: 'stand', rollover: 'lie', playdead: 'lie' };
export function restPose(id) { const p = TRICKS[id]?.pose; return REST_POSE[id] || (p === 'sit' || p === 'lie' ? p : 'stand'); }
// Gesture path for hints: local canonical path, else the training piece's shape (densified).
function cuePathOf(g) {
  if (LOCAL_GESTURES.has(g) || !shapeImpl) return gesturePath(g);
  const sh = shapeImpl(g), out = [];
  if (sh.length < 2) return [{ x: 0, y: 0 }, { x: 0.01, y: 0.01 }];
  for (let i = 1; i < sh.length; i++) for (let k = 0; k < 8; k++) { const u = k / 8; out.push({ x: sh[i - 1][0] + (sh[i][0] - sh[i - 1][0]) * u, y: sh[i - 1][1] + (sh[i][1] - sh[i - 1][1]) * u }); }
  const e = sh[sh.length - 1]; out.push({ x: e[0], y: e[1] });
  return out;
}
const gestureLabel = (g) => GESTURE_LABEL[g] || GESTURES[g]?.name || g;
// What the mat shows for a trick: the dog's own sign for it, else the standard gesture.
function signPath(dog, id) {
  const own = signImpl && dog.signs?.[id];
  return !own ? cuePathOf(TRICKS[id].gesture) : own.tap ? gesturePath('tap-paw') : signImpl(own).map(([x, y]) => ({ x, y }));
}
const signLabel = (dog, id) => signImpl && dog.signs?.[id] ? 'Your sign' : gestureLabel(TRICKS[id].gesture);
// Routine for a class: plain tricks, plus "Stay" holds and two-trick chains from the 3rd class up.
// Rules: the opener is a plain trick; no cue repeats the one just before it (chains count by their
// last link); the judge never calls the pose the dog is already resting in.
function buildRoutine(cls, rng, dog) {
  const n = obedienceTrickCount(cls);
  const holds = cls >= 4 ? 2 : cls >= 2 ? 1 : 0, chains = cls >= 3 ? 2 : cls >= 2 ? 1 : 0;
  const POOLC = classPool(cls);
  const known = knownForClass(dog, cls);
  // every trick in the class first; repeats (early classes) favour tricks the dog knows
  const pool = POOLC.slice();
  const pick = (avoid) => {
    if (!pool.length) pool.push(...(cls <= 1 && known.length ? known : POOLC));
    let k = Math.floor(rng() * pool.length);
    if (avoid && pool[k] === avoid && pool.length > 1) k = (k + 1) % pool.length;
    return pool.splice(k, 1)[0];
  };
  const items = [];
  for (let i = 0; i < n - holds - chains; i++) items.push({ kind: 'trick', ids: [pick()] });
  const kpool = known.slice();   // chains lean on tricks the dog knows so they stay fair (no repeats)
  const chainPairs = new Set();
  for (let i = 0; i < chains; i++) {
    if (known.length && !kpool.length) kpool.push(...known);
    const a = known.length ? kpool.splice(Math.floor(rng() * kpool.length), 1)[0] : pick();
    let b = pick(a);
    for (let k = 0; k < 8 && (b === a || TRICKS[b].pose === restPose(a) || chainPairs.has(a + b)); k++) b = POOLC[Math.floor(rng() * POOLC.length)];
    chainPairs.add(a + b);
    items.push({ kind: 'chain', ids: [a, b] });
  }
  for (let i = 0; i < holds; i++) items.push({ kind: 'hold', ids: [], secs: 3 + (i && cls >= 4 ? 1 : 0) });
  // shuffle but keep the opener a plain trick
  for (let i = items.length - 1; i > 1; i--) { const j = 1 + Math.floor(rng() * i); [items[i], items[j]] = [items[j], items[i]]; }
  const lastId = (it) => it && it.kind !== 'hold' ? it.ids[it.ids.length - 1] : null;
  const restAfter = (it) => it.kind === 'hold' ? 'sit' : restPose(lastId(it));
  const fits = (l) => l.every((it, k) => it.kind === 'hold' || (TRICKS[it.ids[0]].pose !== (k ? restAfter(l[k - 1]) : 'stand') && !(k && it.ids[0] === lastId(l[k - 1]))));
  let rest = 'stand';
  for (let i = 0; i < items.length; i++) {
    const prev = i ? lastId(items[i - 1]) : null;
    const bad = (it) => it.kind !== 'hold' && (TRICKS[it.ids[0]].pose === rest || it.ids[0] === prev);
    if (bad(items[i])) {
      // swap with a later item (keeping the opener a plain trick) ...
      const j = items.findIndex((it, k) => k > i && !bad(it) && (i || it.kind === 'trick'));
      if (j > 0) [items[i], items[j]] = [items[j], items[i]];
      // ... or, at the end of the list, move it to an earlier place where it fits (so every cue is still called once) ...
      else {
        const moved = items.map((_, k) => k).filter(k => k < i && (k || items[i].kind === 'trick')).map(k => { const l = items.slice(0, i); l.splice(k, 0, items[i]); return l; }).filter(fits);
        if (moved.length) { items.splice(0, i + 1, ...moved[Math.floor(rng() * moved.length)]); rest = restAfter(items[i]); continue; }
        // ... or re-pick its first cue so it can never repeat
        const it = items[i], next = items[i + 1] ? items[i + 1].ids[0] : null;
        const alts = POOLC.filter(id => id !== prev && TRICKS[id].pose !== rest && id !== next && !(it.kind === 'chain' && id === it.ids[1]));
        if (alts.length) it.ids[0] = alts[Math.floor(rng() * alts.length)];
      }
    }
    rest = restAfter(items[i]);
  }
  return items;
}
const itemName = (it) => it.kind === 'hold' ? `Stay ${it.secs} s` : it.ids.map(id => TRICKS[id].name).join(' + ');

export function createObedience({ dog, cls, onFinish, practice = false }) {
  const C = CONTESTS.obedience;
  const rng = makeRng('ob' + game.now());
  const n = obedienceTrickCount(cls);
  const routine = buildRoutine(cls, rng, dog);
  const seq = routine.map(it => it.ids[0] || 'sit');   // first trick of each item (legacy/test helper)
  const S = {
    phase: 'intro', t: 0, i: 0, total: 0, marks: [], stroke: null, trail: [], fx: new Particles(),
    pose: 'stand', rest: 'stand', expression: 'happy', judgeLine: 'Welcome to Lantern Hall!', card: null, retry: 0, applause: 0,
    step: 0, part: [], hold: null, free: null, lastTrick: null, cueN: 0,
  };
  // Freestyle finale: every trick this dog knows (any class), cued in any order against the clock.
  const freeTricks = Object.keys(TRICKS).filter(id => cueable(id) && (dog.tricks?.[id] || 0) >= KNOWN_MASTERY);
  const slow = () => (ui.assist ? 3 : 1);   // playing by screen reader or keyboard: more time per cue
  const FREE_SECS = (12 + Math.min(4, cls)) * (ui.assist ? 2 : 1);
  const limit = LIMIT[cls];
  const matY = () => H * 0.6, matH = () => H - matY() - 26;
  // 3D show ring (Lantern Hall): the dog, the judge and the crowd; everything on this card stays a 2D overlay.
  // (contest.js switches the view after dispose(); without WebGL the painted 2D hall below is used)
  let stage = null;
  if (gfx.renderer) { try { stage = createObedienceStage(dog, C.judge.look); } catch (e) { console.warn('obedience 3D', e); stage = null; } }
  const band3 = () => ({ top: 112, bottom: matY(), dogX: W * 0.36, judgeX: W - 100 });
  if (stage) { stage.layout(band3()); stage.sync(0, S); gfx.use(stage); }
  // where sparkles and "+n" pop: on the dog (projected), or the 2D dog's spot
  const dogFx = (dy = 0) => { if (stage) { const c = stage.centerPx(); return { x: c.x, y: c.y + dy }; } return { x: W * 0.36, y: H * (0.42 + dy / H) }; };
  const showGhost = cls <= 2;          // Beginner..Open: animated gesture guide
  const showLabel = cls <= 3;          // Championship is memory mode: no guide, no hint line

  const item = () => routine[Math.min(S.i, routine.length - 1)];
  const limitFor = (it) => (it.kind === 'chain' ? limit * 1.7 : it.kind === 'hold' ? limit + it.secs : limit) * slow();
  const startHold = (p) => { S.hold = { id: p.id, x: p.x, y: p.y, t: 0, wob: planWobbles(item().secs), wobbled: 0, shake: 0 }; S.judgeLine = 'Stay... stay...'; S.pose = 'sit'; audio.play('tap'); };
  function callTrick() {
    const it = item();
    S.phase = 'call'; S.t = 0; S.expression = 'curious';
    S.pose = S.rest || 'stand';
    if (it.kind !== 'hold' && TRICKS[it.ids[0]].pose === S.pose) S.pose = 'stand';   // up and ready, never "sit" while sitting
    S.card = null; S.trail = []; S.step = 0; S.part = []; S.hold = null; S.stroke = null;
    S.judgeLine = it.kind === 'hold' ? `Stay... for ${it.secs} seconds!` : it.kind === 'chain' ? `${TRICKS[it.ids[0]].name}, then ${TRICKS[it.ids[1]].name}!`
      : CALLS[S.i % CALLS.length].replace('{t}', TRICKS[it.ids[0]].name);
    audio.play('whistle');
  }
  // Score one trick cue. Returns { pts, line, ok }.
  function scoreTrick(id, gesture, elapsed, lim) {
    const tr = TRICKS[id];
    let pts = 0, line, ok = false;
    if (gesture === tr.gesture) {
      const res = perform(dog, id, rng);
      S.pose = res.pose || (res.ok ? tr.pose : 'stand');
      S.lastTrick = res.ok ? id : res.did || null; S.cueN++;
      if (res.ok) {
        ok = true;
        pts = 6 + 3 * Math.max(0, Math.min(1, res.quality ?? 0.6)) + Math.max(0, 1 - elapsed / lim);
        line = pts >= 9 ? 'Exquisite!' : pts >= 7.5 ? 'Lovely form!' : 'Very good.';
        S.expression = 'excited';
      } else { pts = 2; line = 'A brave try!'; S.expression = 'curious'; }
    } else {
      const other = Object.keys(TRICKS).find(k => TRICKS[k].gesture === gesture);
      if (other) {
        const res = perform(dog, other, rng);
        S.pose = res.ok ? TRICKS[other].pose : 'stand';
        S.lastTrick = res.ok ? other : null; S.cueN++;
        line = res.ok ? `That was ${TRICKS[other].name}!` : 'Hmm, not quite.';
      } else { S.pose = 'stand'; line = 'Hmm, not quite.'; }
      pts = 1; S.expression = 'neutral';
    }
    return { pts, line, ok };
  }
  function judge(gesture, elapsed) {
    const it = item();
    const r = scoreTrick(it.ids[S.step], gesture, elapsed, limitFor(it));
    if (it.kind === 'chain') {
      S.part.push(r);
      if (S.step === 0) { // first link done: dog holds the pose briefly, then wants the next cue
        S.step = 1; S.judgeLine = r.ok ? `Good! Now ${TRICKS[it.ids[1]].name}!` : `And ${TRICKS[it.ids[1]].name}?`;
        S.trail = []; audio.play(r.ok ? 'pop' : 'whine'); { const q = dogFx(); S.fx.burst(q.x, q.y, 'star', r.ok ? 6 : 0); }
        return;
      }
      const both = S.part.every(p => p.ok);
      const pts = Math.min(10, (S.part[0].pts + S.part[1].pts) / 2 + (both ? 1 : 0));
      finishTrick(Math.round(pts * 2) / 2, both ? 'A flawless chain!' : S.part.some(p => p.ok) ? 'Half the chain!' : r.line, both);
      return;
    }
    finishTrick(Math.round(r.pts * 2) / 2, r.line, r.ok);
  }
  // How settled this dog is in a Stay: sit mastery, bond, and a little temperament (shy dogs fidget).
  const steadiness = () => Math.max(0, Math.min(1, ((dog.tricks?.sit || 0) / 100) * 0.6 + ((dog.bond ?? 40) / 100) * 0.3 + (1 - (dog.personality?.shy ?? 0.3)) * 0.1));
  // At the start of a hold, plan the dog's wobbles: a nervous / low-bond dog fidgets more, and each
  // wobble may turn into a full break. Your still finger is the anchor: wobbles that pass cost a mark.
  function planWobbles(secs) {
    const st = steadiness(), w = [];
    const rate = Math.max(0, 1 - st) * 0.75;               // wobbles per second
    for (let t = 0.6; t < secs - 0.3; t += 0.5) if (rng() < rate * 0.5) { w.push({ at: t, breaks: rng() < (1 - st) * 0.45, done: false }); t += 0.7; }
    return w;
  }
  function holdResult(heldFor, broke, dogBroke = false) {
    const it = item(), steady = steadiness(), wob = S.hold?.wobbled || 0;
    if (!broke && heldFor >= it.secs) {
      S.pose = 'sit'; S.expression = 'happy';
      const pts = Math.max(5, 7 + 3 * steady - 1.5 * wob);
      finishTrick(Math.round(pts * 2) / 2, wob ? (wob > 1 ? 'Wobbly, but held!' : 'One wobble, then steady.') : steady > 0.7 ? 'Rock steady!' : 'Nicely held.', true);
    } else {
      S.pose = 'stand'; S.expression = 'curious';
      finishTrick(Math.round(5 * Math.min(1, heldFor / it.secs) * (dogBroke ? 0.6 : 1) * 2) / 2,
        dogBroke ? `${dog.name} couldn't hold it!` : broke ? 'Oh! The stay broke.' : 'Released too soon!', false);
    }
  }
  function finishTrick(pts, line, ok) {
    const it0 = item();
    S.rest = !ok ? 'stand' : it0.kind === 'hold' ? 'sit' : restPose(it0.ids[it0.ids.length - 1]);
    S.marks.push({ id: seq[S.i], name: itemName(item()), kind: item().kind, pts, ok }); S.total += pts; S.hold = null;
    S.card = { pts, t: 0 }; S.judgeLine = line;
    S.react = { ok, n: S.marks.length };   // (3D: the dog / judge react; a missed cue reads as a confused dog)
    S.phase = 'perform'; S.t = 0;
    if (ok) {
      { const q = dogFx(); S.fx.burst(q.x, q.y, 'star', pts >= 9 ? 18 : 10); } S.applause = pts >= 8 ? 1 : 0.5;
      audio.play('success'); if (pts >= 9) setTimeout(() => audio.play('sparkle'), 200);
    } else audio.play(pts > 0 ? 'whine' : 'fail');
  }

  function startFree() {
    S.phase = 'freecall'; S.t = 0; S.pose = 'stand'; S.expression = 'excited'; S.card = null; S.trail = [];
    S.free = { pts: 0, log: [], busy: 0, posing: false, seen: {} };
    S.judgeLine = freeTricks.length ? 'Freestyle! Show me anything!' : 'A bow to finish, perhaps?';
    S.applause = 0.6; audio.play('whistle');
  }
  // One freestyle cue: new tricks score 3, repeats 1, a slip scores nothing. Capped at FREESTYLE_MAX.
  function freeCue(gesture) {
    const f = S.free; if (!f || f.busy > 0 || S.phase !== 'free') return;
    const id = Object.keys(TRICKS).find(k => TRICKS[k].gesture === gesture);
    if (!id) { S.judgeLine = 'Hmm?'; return; }
    const res = perform(dog, id, rng);
    f.busy = 0.8; f.posing = true;
    S.lastTrick = res.ok ? id : res.did || null; S.cueN++;
    if (res.ok) {
      const fresh = !f.seen[id]; f.seen[id] = true;
      const add = Math.min(FREESTYLE_MAX - f.pts, fresh ? 3 : 1);
      f.pts += add; f.log.push({ id, add });
      S.pose = res.pose || TRICKS[id].pose; S.expression = 'excited'; S.applause = Math.min(1, S.applause + 0.4);
      S.judgeLine = fresh ? `${TRICKS[id].name}! Bravo!` : `${TRICKS[id].name} again!`;
      { const q = dogFx(), q2 = dogFx(-H * 0.06); S.fx.burst(q.x, q.y, 'star', fresh ? 10 : 4); S.fx.text(q2.x, q2.y, `+${add}`, PAL.good, 30); }
      audio.play(fresh ? 'success' : 'pop');
    } else {
      f.log.push({ id, add: 0 }); S.pose = res.pose || 'stand'; S.expression = 'curious';
      S.judgeLine = 'Not that one today!'; audio.play('whine');
    }
  }
  function endFree() {
    const f = S.free;
    S.marks.push({ id: 'free', name: 'Freestyle', kind: 'free', pts: f.pts, ok: f.pts > 0 }); S.total += f.pts;
    S.card = { pts: f.pts, t: 0 };
    S.phase = 'done'; S.t = 0; S.pose = 'sit'; S.expression = 'happy';
    S.judgeLine = f.pts >= 9 ? 'What a finale!' : 'Thank you!'; S.applause = 1; audio.play('success');
  }

  const ev = {
    hideNav: true,
    update(dt) {
      S.t += dt; S.fx.update(dt); S.applause = Math.max(0, S.applause - dt * 0.5);
      if (S.judgeLine !== S.said) { S.said = S.judgeLine; ui.announce(S.judgeLine); }
      if (stage) { stage.layout(band3()); stage.sync(dt, S); }
      if (S.card) S.card.t += dt;
      if (S.phase === 'intro' && S.t > 1.8) callTrick();
      else if (S.phase === 'call' && S.t > 1.0) { S.phase = 'input'; S.t = 0; }
      else if (S.phase === 'input') {
        const it = item();
        if (S.hold) {
          const h = S.hold; h.t += dt; h.shake = Math.max(0, (h.shake || 0) - dt);
          // a nervous dog may wobble: each planned wobble shakes the sit; some become a full break
          const wb = h.wob && h.wob.find(w => !w.done && h.t >= w.at);
          if (wb) {
            wb.done = true;
            if (wb.breaks) { audio.play('whine'); { const q = dogFx(-H * 0.04); S.fx.burst(q.x, q.y, 'star', 4, PAL.coral); } holdResult(h.t, true, true); return; }
            h.wobbled = (h.wobbled || 0) + 1; h.shake = 0.7; S.expression = 'curious'; S.judgeLine = 'Steady... steady...'; audio.play('pop');
          } else if (h.shake <= 0 && S.expression === 'curious') S.expression = 'neutral';
          if (S.hold && h.t >= it.secs) { audio.play('sparkle'); holdResult(h.t, false); }
        } else if (S.t >= limitFor(it)) {
          S.pose = 'stand'; S.expression = 'curious';
          if (it.kind === 'chain' && S.part.length) { const p0 = S.part[0]; finishTrick(Math.round(p0.pts / 2 * 2) / 2, "Time's up for the second cue!", false); }
          else finishTrick(0, "Time's up!", false);
        }
      } else if (S.phase === 'perform' && S.t > 2.0) {
        S.i++;
        if (S.i >= seq.length) startFree();
        else callTrick();
      } else if (S.phase === 'freecall' && S.t > 1.6) { S.phase = 'free'; S.t = 0; }
      else if (S.phase === 'free') {
        const f = S.free; f.busy = Math.max(0, f.busy - dt);
        if (f.busy <= 0 && f.posing) { f.posing = false; S.pose = 'stand'; }
        if (S.auto && f.busy <= 0 && freeTricks.length && f.log.length < 3) freeCue(TRICKS[freeTricks[f.log.length % freeTricks.length]].gesture); // test autopilot
        if (S.t >= FREE_SECS || f.pts >= FREESTYLE_MAX || (!freeTricks.length && S.t > 2)) endFree();
      } else if (S.phase === 'done' && S.t > 1.6 && !S.finished) {
        S.finished = true;
        const max = n * 10 + FREESTYLE_MAX, score = Math.round(S.total * 2) / 2;
        const tops = S.marks.filter(m => m.pts >= 9 && m.kind !== 'free').length;
        onFinish({ score, label: `${score.toFixed(1)} / ${max}`, tb: tops, tbLabel: 'more top marks', quality: score / max,
          successes: S.marks.filter(m => m.ok && m.kind !== 'hold' && m.kind !== 'free').map(m => m.id),
          detail: S.marks.map(m => `${m.name} ${m.pts}`).join(' · ') });
      }
    },
    draw(ctx) {
      const t = game.time, mY = matY();
      cueZones(mY);
      if (stage) { draw3D(ctx, t, mY); hud(ctx, t); mat(ctx, t); return; }
      hall(ctx, mY, t, S.applause);
      audience(ctx, mY, t, S.applause);
      // judge at the desk (right), big enough to read
      const jx = W - 100, jy = mY - 40;
      drawPerson(ctx, jx, jy, { s: 1.45, look: C.judge.look, facing: -1, t, mouth: S.phase === 'call' ? 'open' : 'smile',
        arm: S.card && S.card.t < 1.8 ? -2.6 : 0.2, arm2: 0.2 });
      // desk
      ctx.fillStyle = '#8a5432'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
      roundRect(ctx, jx - 84, jy - 62, 168, 80, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f6e3c8'; roundRect(ctx, jx - 60, jy - 46, 120, 28, 6); ctx.fill(); ctx.stroke();
      text(ctx, 'JUDGE', jx, jy - 32, { size: 16, color: PAL.cocoa });
      // scorecard
      if (S.card && S.card.t < 1.8) scoreCard(ctx, jx + 26, jy - 290);
      // dog on the stage
      const sh = S.hold && S.hold.shake > 0 ? S.hold.shake : 0;
      const dx = W * 0.36 + Math.sin(t * 38) * 5 * sh, dy = mY - 44 - Math.abs(Math.sin(t * 19)) * 6 * sh;
      const dOpts = { x: dx, y: dy, scale: 1.1, facing: 1, pose: S.pose, t, now: game.now(),
        expression: S.expression, tailWag: S.expression === 'excited' ? 1 : 0.5, lookAt: S.phase === 'input' ? { x: W / 2, y: mY + 80 } : { x: jx, y: jy - 100 } };
      drawDog(ctx, dog, dOpts);
      S.fx.draw(ctx);
      if (sh > 0) {   // wobble: little shake marks either side of the dog
        let hd = { x: dx + 20, y: dy - 150 };
        try { const a = dogAnchors(dog, dOpts); if (a && a.head && isFinite(a.head.y)) hd = a.head; } catch { }
        wobbleMarks(ctx, sh, dx, dy - 58, 70, hd);
      }
      // judge speech
      if (S.judgeLine) speechBubble(ctx, W - 230, jy - 250, S.judgeLine, S.phase === 'call');
      hud(ctx, t);
      mat(ctx, t);
    },
    // (a Stay or a sign belongs to the finger that started it: any other one changes nothing)
    onDown(p) {
      if (S.stroke) return;
      if (S.phase === 'free' && p.y >= matY()) { S.finger = p.id; S.stroke = [{ x: p.x, y: p.y, t: game.time }]; S.trail = S.stroke; return; }
      if (S.phase !== 'input' || p.y < matY()) return;
      if (item().kind === 'hold') { if (!S.hold) startHold(p); return; }
      S.finger = p.id; S.stroke = [{ x: p.x, y: p.y, t: game.time }]; S.trail = S.stroke;
    },
    onMove(p) {
      if (S.hold) { if (p.id === S.hold.id && Math.hypot(p.x - S.hold.x, p.y - S.hold.y) > 22) { audio.play('whine'); holdResult(S.hold.t, true); } return; }
      if (S.stroke && p.id === S.finger) { S.stroke.push({ x: p.x, y: p.y, t: game.time }); if (Math.random() < 0.3) S.fx.burst(p.x, p.y, 'star', 1, PAL.butter); }
    },
    onUp(p) {
      if (S.hold) { if (p.id === S.hold.id) holdResult(S.hold.t, false); return; }
      if (!S.stroke || p.id !== S.finger) return;
      const pts = S.stroke; S.stroke = null;
      if (S.phase === 'free') { const g = recognize(pts, dog); if (KNOWN_GESTURES.has(g)) freeCue(g); else { S.judgeLine = 'Try that cue again?'; audio.play('pop'); } return; }
      if (S.phase !== 'input') return;
      const g = recognize(pts, dog, item().ids[S.step]);
      if (!KNOWN_GESTURES.has(g)) {
        S.retry++; S.judgeLine = 'Try that cue again?'; audio.play('pop');
        return;
      }
      judge(g, S.t);
    },
    onCancel(p) { if (p && (S.hold ? p.id !== S.hold.id : S.stroke && p.id !== S.finger)) return; S.hold = null; S.stroke = null; },
    state: S, seq, freeCue, freeTricks, stage,
    // EVENT CONTRACT: free the 3D (contest.js switches the view afterwards)
    dispose() { if (stage) { stage.dispose(); stage = null; } },
    // Test helper: the correct cue path for the current trick, in logical coords on the mat.
    routine, item,
    cuePath(id = (item().ids[S.step] || seq[S.i])) {
      const cx = W / 2, cy = matY() + matH() / 2 + 40, sc = Math.min(150, matH() * 0.3);
      return signPath(dog, id).map(p => [cx + p.x * sc, cy + p.y * sc]);
    },
  };

  // Every trick (and the stay) as a button for screen readers and keyboards: the same cue as drawing its sign.
  function cueZones(mY) {
    const w = W / 4, h = matH() / 6, free = S.phase === 'free' || S.phase === 'freecall';
    ui.zone('ob_stay', 0, mY, W, h, 'Stay: hold still', () => { if (S.phase === 'input' && item().kind === 'hold' && !S.hold) startHold({ x: W / 2, y: mY + 100 }); });
    (free ? freeTricks : classPool(cls)).slice(0, 20).forEach((id, i) => ui.zone('ob_' + id, (i % 4) * w, mY + h * (1 + (i >> 2)), w, h, TRICKS[id].name, () => {
      if (S.phase === 'free') freeCue(TRICKS[id].gesture); else if (S.phase === 'input' && item().kind !== 'hold') judge(TRICKS[id].gesture, S.t);
    }));
  }

  // 3D ring: only overlays here (the hall, the judge and the dog are in the 3D view under this canvas)
  function draw3D(ctx, t, mY) {
    const jd = stage.deskPx(), jh = stage.judgeHeadPx();
    // desk plaque
    if (!jd.behind && jd.y < mY - 10) text(ctx, 'JUDGE', jd.x, jd.y, { size: Math.max(11, Math.min(16, (mY - jh.y) * 0.06)), color: PAL.cocoa });
    S.fx.draw(ctx);
    // a missed cue: a puzzled "?" pops over the dog's head
    if (S.phase === 'perform' && S.react && !S.react.ok && stage.confused()) {
      const a = stage.abovePx(), k = Math.min(1, (S.t - 0.25) * 5);
      if (k > 0) { // (just above-right of the head top, wherever the head is)
        ctx.save(); ctx.translate(a.x + 20, a.y - 24 + Math.sin(t * 5) * 3); ctx.rotate(0.15 + Math.sin(t * 3) * 0.08); ctx.scale(k, k);
        panel(ctx, -17, -19, 34, 38, { fill: '#fff', r: 14, shadow: false });
        text(ctx, '?', 0, 1, { size: 28, color: PAL.terracotta });
        ctx.restore();
      }
    }
    const sh = S.hold && S.hold.shake > 0 ? S.hold.shake : 0;
    if (sh > 0) {
      const c = stage.centerPx(), hd = stage.headPx(), r = stage.rootPx(), half = Math.max(40, Math.abs(r.y - hd.y) * 0.6);
      wobbleMarks(ctx, sh, c.x, c.y, half, hd);
    }
    // judge speech: above the judge's head, tail toward it, below the HUD
    const by = Math.max(118, Math.min(mY - 140, jh.y - 112));
    const bub = S.judgeLine ? speechBubble(ctx, jh.x - 130, by, S.judgeLine, S.phase === 'call') : null;
    // the judge's score card: up by the raised hand, but never under the speech bubble (it drops below it)
    if (S.card && S.card.t < 1.8) {
      const hp = stage.judgeHandPx();
      const cx = Math.max(54, Math.min(W - 54, hp.x + 8));
      let cy = Math.max(150, hp.y - 50);
      if (bub && cx + 44 > bub.x && cx - 44 < bub.x + bub.w && cy - 52 < bub.y + bub.h + 24 && cy + 36 > bub.y) cy = bub.y + bub.h + 24 + 52 + 4;
      scoreCard(ctx, cx, cy);
    }
  }
  function scoreCard(ctx, cx, cy0) {
    // pops in from 70% size while fading up (no speck of a card on the first frame)
    const k = Math.min(1, S.card.t * 6), e = 1 - Math.pow(1 - k, 2), cy = cy0 - 16 * e, sc = 0.7 + 0.3 * e;
    ctx.save(); ctx.globalAlpha = e; ctx.translate(cx, cy); ctx.rotate(-0.08); ctx.scale(sc, sc);
    panel(ctx, -44, -36, 88, 72, { fill: '#fff', r: 10 });
    text(ctx, S.card.pts.toFixed(1), 0, 2, { size: 34, color: S.card.pts >= 8 ? PAL.good : S.card.pts >= 5 ? PAL.terracotta : '#8f6a5a' });
    ctx.restore();
  }
  // wobble in a Stay: little shake marks either side of the dog and a "!" by its head
  function wobbleMarks(ctx, sh, x, y, half, hd) {
    ctx.save(); ctx.globalAlpha = Math.min(1, sh * 2); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + sx * half, y - 12); ctx.quadraticCurveTo(x + sx * (half + 12), y, x + sx * half, y + 12); ctx.moveTo(x + sx * (half + 14), y - 18); ctx.quadraticCurveTo(x + sx * (half + 28), y, x + sx * (half + 14), y + 18); ctx.stroke(); }
    text(ctx, '!', hd.x - 60, hd.y + 4, { size: 34, color: PAL.coral, stroke: { color: '#fff', width: 6 } });
    ctx.restore();
  }

  function hud(ctx, t) {
    panel(ctx, 14, 14, W - 28, 92, { fill: PAL.cream, r: 22 });
    ctx.font = DISPLAY_FONT(24); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(practice ? 'Rehearsal' : 'Manners', 82, 42, 112);
    text(ctx, C.classes[cls], 82, 76, { size: 16, color: PAL.cocoa, align: 'left', maxWidth: 118 });
    // cue pips (one per cue, plus a star for the freestyle finale), in the band between title and score
    const x0 = 204, x1 = W - 128, cnt = n + 1, sp = Math.min(30, (x1 - x0) / cnt), r = Math.min(12, sp * 0.42);
    const pipX = (i) => x0 + (x1 - x0 - sp * (cnt - 1)) / 2 + i * sp;
    for (let i = 0; i < n; i++) {
      const m = S.marks[i], x = pipX(i);
      ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa;
      ctx.fillStyle = m ? (m.ok ? PAL.sage : '#e2c9b8') : (i === S.i && !S.free ? PAL.butter : '#f2e6da');
      ctx.beginPath(); ctx.arc(x, 42, r, 0, 7); ctx.fill(); ctx.stroke();
      if (m) text(ctx, m.ok ? '✓' : '·', x, 43, { size: Math.round(r * 1.2) });
    }
    const fm = S.marks[n];
    star(ctx, pipX(n), 42, r + 3, fm ? (fm.ok ? PAL.butter : '#e2c9b8') : S.free ? PAL.butter : '#f2e6da');
    const lbl = S.free ? (S.phase === 'done' ? 'All done!' : 'Freestyle finale') : `Cue ${Math.min(S.i + 1, n)} of ${n}` + (practice ? ' · practice' : '');
    text(ctx, lbl, (x0 + x1) / 2, 77, { size: 14, color: PAL.cocoa, maxWidth: x1 - x0 });
    text(ctx, S.total.toFixed(1), W - 66, 46, { size: 32, color: PAL.terracotta });
    text(ctx, `of ${n * 10 + FREESTYLE_MAX}`, W - 66, 77, { size: 14, color: PAL.cocoa });
  }

  function mat(ctx, t) {
    const y = matY(), h = matH(), x = 22, w = W - 44;
    const active = S.phase === 'input' || S.phase === 'free';
    ctx.save();
    panel(ctx, x, y, w, h, { fill: active ? '#fff8ee' : '#f3e7da', r: 26 });
    // stitched border
    ctx.setLineDash([8, 8]); ctx.strokeStyle = 'rgba(122,98,168,0.5)'; ctx.lineWidth = 2.5; roundRect(ctx, x + 12, y + 12, w - 24, h - 24, 18); ctx.stroke(); ctx.setLineDash([]);
    const it = item();
    if (S.phase === 'input' || S.phase === 'call') {
      const lim = limitFor(it);
      if (it.kind === 'hold') {
        ctx.font = DISPLAY_FONT(34); ctx.fillStyle = C.dark; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(`Stay ${it.secs} s`, W / 2, y + 44);
        text(ctx, 'Press and keep your finger perfectly still', W / 2, y + 78, { size: 18, color: PAL.cocoa });
        const cx = W / 2, cy = y + h / 2 + 40, R = Math.min(90, h * 0.22);
        const u = S.hold ? Math.min(1, S.hold.t / it.secs) : 0;
        ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(122,98,168,0.15)'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
        ctx.strokeStyle = PAL.sage; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + u * Math.PI * 2); ctx.stroke();
        if (S.hold) { ctx.fillStyle = 'rgba(122,98,168,0.25)'; ctx.beginPath(); ctx.arc(S.hold.x, S.hold.y, 34 + Math.sin(t * 6) * 3, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(122,98,168,0.5)'; ctx.lineWidth = 2; ctx.setLineDash([4, 6]); ctx.beginPath(); ctx.arc(S.hold.x, S.hold.y, 22, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
        ctx.font = DISPLAY_FONT(44); ctx.fillStyle = S.hold ? PAL.good : 'rgba(90,61,49,0.35)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(S.hold ? Math.max(0, it.secs - S.hold.t).toFixed(1) : 'Hold', cx, cy);
        if (S.hold && S.hold.wobbled) text(ctx, S.hold.wobbled > 1 ? `${S.hold.wobbled} wobbles: keep still!` : 'A wobble! Keep still...', cx, cy + R + 30, { size: 17, color: PAL.coral });
        else if (!S.hold) text(ctx, `${dog.name}'s steadiness: ${['shaky', 'wobbly', 'steady', 'rock solid'][Math.min(3, Math.floor(steadiness() * 4))]}`, cx, cy + R + 30, { size: 16, color: 'rgba(90,61,49,0.6)' });
      } else {
        const id = it.ids[S.step], tr = TRICKS[id];
        ctx.font = DISPLAY_FONT(it.kind === 'chain' ? 28 : 34); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (it.kind === 'chain') {
          // two-link chain: show both, highlight the current one
          const names = it.ids.map(k => TRICKS[k].name), gap = 46;
          ctx.font = DISPLAY_FONT(28); const w0 = ctx.measureText(names[0]).width, w1 = ctx.measureText(names[1]).width;
          const x0 = W / 2 - (w0 + w1 + gap) / 2;
          ctx.fillStyle = S.step === 0 ? C.dark : 'rgba(122,98,168,0.4)'; ctx.textAlign = 'left'; ctx.fillText(names[0], x0, y + 44);
          ctx.fillStyle = S.step === 1 ? C.dark : 'rgba(122,98,168,0.4)'; ctx.fillText(names[1], x0 + w0 + gap, y + 44);
          text(ctx, '→', x0 + w0 + gap / 2, y + 44, { size: 24, color: PAL.cocoa });
          if (S.part[0]) text(ctx, S.part[0].ok ? '✓' : '×', x0 + w0 / 2, y + 16, { size: 18, color: S.part[0].ok ? PAL.good : PAL.coral });
          text(ctx, `Chain, cue ${S.step + 1} of 2` + (showLabel ? ' · ' + signLabel(dog, id) : ''), W / 2, y + 78, { size: 18, color: PAL.cocoa });
        } else {
          ctx.fillStyle = C.dark; ctx.fillText(tr.name, W / 2, y + 44);
          if (showLabel) text(ctx, signLabel(dog, id), W / 2, y + 78, { size: 18, color: PAL.cocoa });
          else text(ctx, 'Memory round: no hints', W / 2, y + 78, { size: 16, color: 'rgba(122,98,168,0.75)' });
        }
        const cx = W / 2, cy = y + h / 2 + 40, sc = Math.min(150, h * 0.3);
        if (showGhost) ghost(ctx, signPath(dog, id), cx, cy, sc, t);
        else { text(ctx, showLabel ? 'No guide at this level' : 'Draw the cue from memory!', W / 2, cy, { size: 18, color: 'rgba(90,61,49,0.45)' }); }
      }
      // timer
      if (active) {
        const u = Math.max(0, 1 - S.t / lim), bx = x + 30, bw = w - 60, by = y + h - 40;
        ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, bx, by, bw, 16, 8); ctx.fill();
        ctx.fillStyle = u < 0.3 ? PAL.coral : u < 0.6 ? PAL.butter : PAL.sage; roundRect(ctx, bx, by, Math.max(16, bw * u), 16, 8); ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, bx, by, bw, 16, 8); ctx.stroke();
      }
    } else if (S.phase === 'free' || S.phase === 'freecall') {
      const f = S.free, left = S.phase === 'free' ? Math.max(0, FREE_SECS - S.t) : FREE_SECS;
      ctx.font = DISPLAY_FONT(34); ctx.fillStyle = C.dark; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Freestyle finale!', W / 2, y + 42);
      text(ctx, `Cue any tricks ${dog.name} knows. New ones score +3, repeats +1`, W / 2, y + 76, { size: 16, color: PAL.cocoa, maxWidth: w - 40 });
      // known-trick chips, ticked as they are shown off
      const cols = 3, cw = (w - 60 - (cols - 1) * 8) / cols;
      const chH = showLabel ? 46 : 32;
      let lastY = y + 98;
      freeTricks.forEach((id, i) => {
        const cx = x + 30 + (i % cols) * (cw + 8), cy = y + 98 + Math.floor(i / cols) * (chH + 8);
        if (cy + chH > y + h - 80) return;
        const done = f && f.seen[id];
        panel(ctx, cx, cy, cw, chH, { fill: done ? '#eaf6e4' : '#fff', r: 16, shadow: false, border: done ? '#5fae6e' : 'rgba(122,98,168,0.5)' });
        text(ctx, (done ? '✓ ' : '') + TRICKS[id].name, cx + cw / 2, cy + (showLabel ? 15 : 16), { size: 15, color: done ? PAL.good : PAL.ink, maxWidth: cw - 12 });
        if (showLabel) text(ctx, signLabel(dog, id), cx + cw / 2, cy + 33, { size: 11, color: PAL.cocoa, maxWidth: cw - 12 });
        lastY = cy + chH;
      });
      if (S.phase === 'free' && !S.stroke && y + h - 80 - lastY > 60) {
        const my = (lastY + y + h - 80) / 2, pulse = (t * 1.2) % 1;
        ctx.strokeStyle = `rgba(122,98,168,${0.5 * (1 - pulse)})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(W / 2, my, 20 + pulse * 40, 0, 7); ctx.stroke();
        text(ctx, 'Draw cues here, as fast as you like!', W / 2, my, { size: 17, color: 'rgba(90,61,49,0.5)' });
      }
      text(ctx, `+${f ? f.pts : 0} bonus`, x + 40, y + h - 62, { size: 20, color: PAL.good, align: 'left' });
      text(ctx, `${left.toFixed(1)} s`, x + w - 40, y + h - 62, { size: 20, color: left < 3 ? PAL.coral : PAL.cocoa, align: 'right' });
      const u = left / FREE_SECS, bx = x + 30, bw = w - 60, by = y + h - 40;
      ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, bx, by, bw, 16, 8); ctx.fill();
      ctx.fillStyle = u < 0.25 ? PAL.coral : PAL.lilac || '#c7b6e8'; roundRect(ctx, bx, by, Math.max(16, bw * u), 16, 8); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, bx, by, bw, 16, 8); ctx.stroke();
    } else if (S.phase === 'perform') {
      const m = S.marks[S.marks.length - 1];
      ctx.font = DISPLAY_FONT(40); ctx.fillStyle = m.ok ? PAL.good : PAL.terracotta; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`+${m.pts.toFixed(1)}`, W / 2, y + h / 2 - 10);
      text(ctx, m.ok ? `${m.name} done!` : 'Keep practising at home', W / 2, y + h / 2 + 34, { size: 20, color: PAL.cocoa });
    } else if (S.phase === 'intro') {
      ctx.font = DISPLAY_FONT(32); ctx.fillStyle = C.dark; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Your cue mat', W / 2, y + 50);
      wrapText(ctx, 'When the judge calls a trick, draw its gesture here before the timer runs out.', x + 40, y + 90, w - 80, { size: 20, align: 'left', color: PAL.cocoa });
    } else if (S.phase === 'done') {
      ctx.font = DISPLAY_FONT(40); ctx.fillStyle = C.dark; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(`${S.total.toFixed(1)} points`, W / 2, y + h / 2);
    }
    // stroke trail
    if (S.trail.length > 1 && !(S.phase === 'perform' && S.t > 0.25) && S.phase !== 'done') {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(199,182,232,0.6)'; ctx.lineWidth = 22; ctx.beginPath(); S.trail.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
      ctx.strokeStyle = '#7a62a8'; ctx.lineWidth = 8; ctx.stroke();
    }
    ctx.restore();
  }
  return ev;
}

function ghost(ctx, path, cx, cy, sc, t) {
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (path.length <= 2) {
    const pulse = (t * 1.4) % 1;
    ctx.strokeStyle = `rgba(122,98,168,${0.6 * (1 - pulse)})`; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(cx, cy, 16 + pulse * 40, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(122,98,168,0.35)'; ctx.beginPath(); ctx.arc(cx, cy, 18, 0, 7); ctx.fill();
    ctx.restore(); return;
  }
  ctx.setLineDash([2, 16]); ctx.strokeStyle = 'rgba(122,98,168,0.45)'; ctx.lineWidth = 10;
  ctx.beginPath(); path.forEach((p, i) => i ? ctx.lineTo(cx + p.x * sc, cy + p.y * sc) : ctx.moveTo(cx + p.x * sc, cy + p.y * sc)); ctx.stroke();
  ctx.setLineDash([]);
  // start dot + travelling finger
  const s = path[0]; ctx.fillStyle = 'rgba(122,98,168,0.7)'; ctx.beginPath(); ctx.arc(cx + s.x * sc, cy + s.y * sc, 9, 0, 7); ctx.fill();
  const u = (t * 0.7) % 1, k = Math.min(path.length - 1, Math.floor(u * path.length)), q = path[k];
  ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.strokeStyle = '#7a62a8'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx + q.x * sc, cy + q.y * sc, 12, 0, 7); ctx.fill(); ctx.stroke();
  // arrow at end
  const e = path[path.length - 1], e2 = path[path.length - 3];
  const a = Math.atan2(e.y - e2.y, e.x - e2.x);
  ctx.save(); ctx.translate(cx + e.x * sc, cy + e.y * sc); ctx.rotate(a);
  ctx.fillStyle = 'rgba(122,98,168,0.6)'; ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -11); ctx.lineTo(-8, 11); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
}

function speechBubble(ctx, x, y, str, loud) {
  ctx.save();
  ctx.font = DISPLAY_FONT(loud ? 28 : 24);
  const w = Math.min(300, ctx.measureText(str).width + 40), h = 56;
  const bx = Math.max(16, Math.min(W - w - 16, x - w / 2));
  ctx.fillStyle = 'rgba(59,42,34,0.18)'; roundRect(ctx, bx, y + 5, w, h, 22); ctx.fill();
  ctx.fillStyle = '#fff'; roundRect(ctx, bx, y, w, h, 22); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 50, y + h - 2); ctx.lineTo(x + 92, y + h + 22); ctx.lineTo(x + 76, y + h - 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke();
  ctx.fillRect(x + 52, y + h - 5, 22, 5);
  ctx.fillStyle = PAL.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(str, bx + w / 2, y + h / 2 + 2, w - 24);
  ctx.restore();
  return { x: bx, y, w, h: h + 22 };
}

// Lantern Hall: warm wooden stage, paper lanterns, velvet curtains, a row of spectators.
function hall(ctx, floorY, t, applause) {
  const g = ctx.createLinearGradient(0, 0, 0, floorY); g.addColorStop(0, '#5b3a52'); g.addColorStop(1, '#a8708a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, floorY);
  // wall panels
  ctx.fillStyle = 'rgba(255,255,255,0.05)'; for (let x = 0; x < W; x += 90) ctx.fillRect(x + 10, 150, 70, floorY - 230);
  // lanterns string
  ctx.strokeStyle = 'rgba(40,20,30,0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 128); ctx.quadraticCurveTo(W / 2, 175, W, 128); ctx.stroke();
  const cols = ['#ffd97a', '#f7b98b', '#f4a7b9', '#ffe9a8'];
  for (let i = 0; i < 6; i++) {
    const u = (i + 0.5) / 6, x = W * u, y = 128 + 47 * 4 * u * (1 - u) / 1 * 0.5 + 10, sw = Math.sin(t * 1.3 + i) * 0.06;
    ctx.save(); ctx.translate(x, y); ctx.rotate(sw);
    const rg = ctx.createRadialGradient(0, 18, 4, 0, 18, 60); rg.addColorStop(0, 'rgba(255,220,140,0.45)'); rg.addColorStop(1, 'rgba(255,220,140,0)');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(0, 18, 60, 0, 7); ctx.fill();
    ctx.fillStyle = cols[i % 4]; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(0, 18, 17, 21, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-15, 12); ctx.quadraticCurveTo(0, 16, 15, 12); ctx.moveTo(-15, 24); ctx.quadraticCurveTo(0, 28, 15, 24); ctx.stroke();
    ctx.fillStyle = PAL.cocoa; ctx.fillRect(-7, -5, 14, 5); ctx.fillRect(-5, 38, 10, 4);
    ctx.restore();
  }
  // hanging sign
  if (floorY > 640) {
  const sy = 250 + Math.max(0, (floorY - 560) * 0.35);
  ctx.save(); ctx.translate(W / 2, sy); ctx.rotate(Math.sin(t * 0.9) * 0.015);
  ctx.strokeStyle = 'rgba(40,20,30,0.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-110, -sy + 140); ctx.lineTo(-90, -10); ctx.moveTo(110, -sy + 140); ctx.lineTo(90, -10); ctx.stroke();
  ctx.fillStyle = '#7a4a2b'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; roundRect(ctx, -150, -12, 300, 64, 14); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f6e3c8'; roundRect(ctx, -140, -4, 280, 48, 10); ctx.fill();
  ctx.font = DISPLAY_FONT(26); ctx.fillStyle = '#7a62a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Lantern Hall', 0, 21);
  star(ctx, -118, 20, 8, '#f2c14e'); star(ctx, 118, 20, 8, '#f2c14e');
  ctx.restore();
  }
  // curtains
  for (const side of [0, 1]) {
    ctx.save(); if (side) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    const cg = ctx.createLinearGradient(0, 0, 70, 0); cg.addColorStop(0, '#8e2f3c'); cg.addColorStop(1, '#c0485a');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(80, 0); ctx.quadraticCurveTo(40, floorY * 0.5, 62, floorY); ctx.lineTo(0, floorY); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 3; for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(k * 18, 0); ctx.quadraticCurveTo(k * 12, floorY * 0.5, k * 15, floorY); ctx.stroke(); }
    ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.ellipse(52, floorY * 0.55, 10, 6, 0.4, 0, 7); ctx.fill();
    ctx.restore();
  }
  // valance
  ctx.fillStyle = '#8e2f3c'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(W, 118);
  for (let x = W; x >= 0; x -= 45) ctx.quadraticCurveTo(x - 22, 140, x - 45, 118);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2c14e'; for (let x = 22; x < W; x += 45) { ctx.beginPath(); ctx.arc(x, 132, 4, 0, 7); ctx.fill(); }
  // stage floor
  const fg = ctx.createLinearGradient(0, floorY - 120, 0, floorY); fg.addColorStop(0, '#c98a55'); fg.addColorStop(1, '#a96c3f');
  ctx.fillStyle = fg; ctx.beginPath(); ctx.moveTo(40, floorY - 110); ctx.lineTo(W - 40, floorY - 110); ctx.lineTo(W, floorY); ctx.lineTo(0, floorY); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,50,30,0.25)'; ctx.lineWidth = 2;
  for (let i = 1; i < 5; i++) { const y = floorY - 110 + i * 22; ctx.beginPath(); ctx.moveTo(40 - i * 8, y); ctx.lineTo(W - 40 + i * 8, y); ctx.stroke(); }
  // spotlight
  const sg = ctx.createRadialGradient(W * 0.36, floorY - 50, 10, W * 0.36, floorY - 50, 150);
  sg.addColorStop(0, 'rgba(255,245,210,0.55)'); sg.addColorStop(1, 'rgba(255,245,210,0)');
  ctx.fillStyle = sg; ctx.beginPath(); ctx.ellipse(W * 0.36, floorY - 50, 160, 60, 0, 0, 7); ctx.fill();
  // applause sparkles
  if (applause > 0.05) for (let i = 0; i < 6; i++) { const a = t * 2 + i; ctx.globalAlpha = applause; star(ctx, 100 + i * 70, 200 + Math.sin(a) * 20, 8, '#ffe9a8'); ctx.globalAlpha = 1; }
}

// A balcony of spectators filling the upper hall; they cheer with the applause level.
function audience(ctx, floorY, t, applause) {
  const top = floorY > 640 ? 250 + Math.max(0, (floorY - 560) * 0.35) + 74 : 150;
  const bottom = floorY - 128;
  if (bottom - top < 90) return;
  const h = Math.min(190, bottom - top), y0 = bottom - h;
  ctx.save();
  // balcony box
  ctx.fillStyle = '#4a2c40'; roundRect(ctx, 70, y0, W - 140, h, 12); ctx.fill();
  ctx.fillStyle = 'rgba(255,220,140,0.08)'; roundRect(ctx, 76, y0 + 6, W - 152, h - 40, 10); ctx.fill();
  ctx.beginPath(); ctx.rect(70, y0, W - 140, h); ctx.clip();
  const rows = h > 150 ? 3 : 2;
  for (let r = 0; r < rows; r++) {
    const ry = y0 + 34 + r * ((h - 50) / rows);
    ctx.fillStyle = r % 2 ? '#6b3e57' : '#5d3550'; ctx.fillRect(70, ry + 14, W - 140, 22);
    drawCrowd(ctx, 70 + (r % 2) * 14, W - 70, ry, t + r, applause > 0.2 ? applause : 0, 21 + r);
  }
  ctx.restore();
  // railing
  ctx.fillStyle = '#8e2f3c'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  roundRect(ctx, 60, bottom - 30, W - 120, 30, 8); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f2c14e'; for (let x = 84; x < W - 70; x += 30) { ctx.beginPath(); ctx.arc(x, bottom - 15, 4, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#c0485a'; roundRect(ctx, 56, bottom - 36, W - 112, 10, 5); ctx.fill(); ctx.stroke();
}
export { buildRoutine as _buildRoutine };   // test hook
