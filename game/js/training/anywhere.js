// Trick signs anywhere: draw one of a dog's signs at home or on a walk and the dog performs it.
//   isSignStroke(points, opts?) -> true when a stroke is long/big enough to be a sign (not a tap or a short pet).
//     opts.overDog: the dog's box {x,y,w,h} (or true when the stroke is known to cross the dog). A stroke that
//     crosses the dog only counts when looksLikeSign() says it is clearly a sign, so petting stays petting.
//   looksLikeSign(points, dog?) -> true when a stroke is clearly sign-shaped: long, quick (when points carry
//     t, in seconds or ms), not a back-and-forth rub, and (given a dog) a clean match for one of its signs.
//     Builders: call it before treating a stroke that crosses the dog as petting; true means "cast it".
//   castSign(dog, points, opts?) -> null | { trickId, ok, pose, quality, fail, did?, name, line, gain, milestones, motion, act?, sound? }
//     null: bad input, a tap/short stroke, or the stroke isn't one of this dog's signs (or the dog has never
//     learnt that trick). Otherwise the dog tries the trick (performTrick, with sign clarity) and, on success,
//     gains a little practice mastery (no treat, like Practice). Mutates the dog; the caller should game.save().
//     opts: { rng = Math.random, now = game.now(), state = game.state, tire = true, overDog }
//     act: extra movement for the done trick ('lift' | 'crawl' | 'backup', see data/tricks.js); sound: SFX it makes.
//     pose: renderer pose to play; motion: true for spin/roll/jump (play once, then settle back to stand).
//     line: a short, ready-to-show line ("Biscuit did Sit! Crisp!").
//   unknownReaction(dog, points?, rng?) -> { kind: 'guess'|'sniff'|'bow'|'tilt', pose, trickId?, line, sound }
//     Personality for a stroke that isn't a sign: guess a known trick, sniff your finger, play-bow, head tilt.
// Never throws: everything is wrapped and bad input returns null.
import { game } from '../game.js';
import { TRICKS, TRICK_IDS } from '../data/tricks.js';
import { recognizeForDog, recognizeGesture, SIGN_MATCH } from './gestures.js';
import { performTrick } from './perform.js';
import { gainFor, applyLearning, tireDog, RELIABLE } from './learn.js';

const MIN_LEN = 60, MIN_SIZE = 42;
// "Clearly a sign" (may cross the dog): longer, bigger and quicker than a rub, with few reversals.
const SURE_LEN = 120, SURE_SIZE = 70, SURE_SPEED = 380; // px, px, px/s
const MOTION_POSES = { spin: 1, roll: 1, jump: 1 };

function cleanPoints(points) {
  if (!Array.isArray(points) || points.length < 3) return null;
  const out = [];
  for (const p of points) {
    if (!p) continue;
    const x = Array.isArray(p) ? p[0] : p.x, y = Array.isArray(p) ? p[1] : p.y;
    if (Number.isFinite(x) && Number.isFinite(y)) out.push({ x, y });
  }
  return out.length >= 3 ? out : null;
}

function measure(pts) {
  let len = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i) len += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
  }
  return { len, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, size: Math.max(x1 - x0, y1 - y0) };
}
const crosses = (pts, b) => b === true || (b && typeof b === 'object' && pts.some(p => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h));

// Reversals along one axis bigger than th (a rub goes back and forth many times).
function reversals(vals, th) {
  let n = 0, dir = 0, ext = vals[0];
  for (const v of vals) {
    if (!dir) { if (Math.abs(v - ext) > th) { dir = Math.sign(v - ext); ext = v; } }
    else if ((v - ext) * dir > 0) ext = v;
    else if (Math.abs(v - ext) > th) { n++; dir = -dir; ext = v; }
  }
  return n;
}

export function looksLikeSign(points, dog) {
  try {
    const raw = Array.isArray(points) ? points : null; const pts = cleanPoints(raw); if (!pts) return false;
    const m = measure(pts);
    if (m.len < SURE_LEN || m.size < SURE_SIZE) return false;
    // speed, when the points carry time (home: game.time seconds; others may use ms)
    const t0 = raw.find(p => p && Number.isFinite(p.t)), t1 = [...raw].reverse().find(p => p && Number.isFinite(p.t));
    if (t0 && t1 && t1.t > t0.t) {
      let dt = t1.t - t0.t; if (dt > 50) dt /= 1000; // ms -> s
      if (m.len / dt < SURE_SPEED) return false;  // slow and lingering: that's a stroke of the fur
    }
    const th = Math.max(16, 0.18 * m.size);
    const rev = Math.max(reversals(pts.map(p => p.x), th), reversals(pts.map(p => p.y), th));
    if (dog && typeof dog === 'object') {
      const r = recognizeForDog(dog, pts);
      if (!r || !r.trick || r.tap || !(dog.tricks?.[r.trick] > 0)) return false;
      if (rev > 4 && !(r.dist <= SIGN_MATCH * 0.6)) return false; // rub-like unless it is a very close match
      return (r.score ?? 0) >= 0.45;
    }
    if (rev > 3) return false;
    const g = recognizeGesture(pts);
    return !!(g && g.id && !g.tap);
  } catch (e) { return false; }
}

export function isSignStroke(points, opts = {}) {
  try {
    const pts = cleanPoints(points); if (!pts) return false;
    const m = measure(pts);
    if (!(m.len >= MIN_LEN && m.size >= MIN_SIZE)) return false;
    if (opts && opts.overDog && crosses(pts, opts.overDog)) return looksLikeSign(points, opts.dog);
    return true;
  } catch (e) { return false; }
}

const pick = (a, rng) => a[Math.floor(rng() * a.length) % a.length];
const fill = (s, dog) => {
  const girl = dog.sex === 'girl';
  return s.replace(/\{name\}/g, dog.name || 'Your pup').replace(/\{his\}/g, girl ? 'her' : 'his').replace(/\{him\}/g, girl ? 'her' : 'him')
    .replace(/\{she\}/g, girl ? 'she' : 'he');
};

export function castSign(dog, points, opts = {}) {
  try {
    if (!dog || typeof dog !== 'object' || !dog.tricks) return null;
    const pts = cleanPoints(points); if (!pts || !isSignStroke(points, { overDog: opts.overDog, dog })) return null;
    const r = recognizeForDog(dog, pts);
    const id = r && r.trick;
    if (!id || !TRICKS[id] || r.tap) return null;
    const m = dog.tricks[id] || 0;
    if (m <= 0) return null;
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    let now = opts.now; if (!Number.isFinite(now)) { try { now = game.now(); } catch (e) { now = Date.now(); } }
    const state = opts.state || game.state || {};
    const out = performTrick(dog, id, rng, { clarity: r.score ?? 0.7 });
    const t = TRICKS[id];
    const res = { trickId: id, ok: !!out.ok, pose: out.pose || 'stand', quality: out.quality || 0, fail: out.fail || null,
      did: out.did || null, name: t.name, gain: 0, milestones: [], motion: !!MOTION_POSES[out.pose], clarity: r.score ?? 0.7 };
    const doneT = TRICKS[out.ok ? id : out.did] || null;
    if (doneT && doneT.act) { res.act = doneT.act; if (doneT.act !== 'lift') res.motion = true; }
    if (doneT && doneT.sound) res.sound = doneT.sound;
    if (dog.needs && opts.tire !== false) { try { tireDog(dog, { energy: 0.5, fun: 1 }); } catch (e) { /* ignore */ } }
    if (out.ok) {
      try {
        const lr = applyLearning(state, dog, id, gainFor(dog, id, now, { reward: 'pet', practice: true }), now, { practice: true });
        res.gain = lr.gain; res.milestones = lr.milestones || [];
      } catch (e) { /* learning is a bonus; never block the trick */ }
      const word = qualityWord(res.quality, rng);
      res.line = fill(`{name} did ${t.name}! ${word}`, dog);
    } else if (out.fail === 'wrong' && out.did && TRICKS[out.did]) {
      res.line = fill(`{name} did ${TRICKS[out.did].name} instead of ${t.name}. Close!`, dog);
    } else if (out.fail === 'wander') {
      res.line = fill(m >= RELIABLE ? `{name} got distracted by a smell. Try again!` : `{name} wandered off to sniff around. ${t.name} needs more practice.`, dog);
    } else {
      res.line = fill(m >= RELIABLE ? `{name} blinked. Draw ${t.name} once more!` : `{name} looks puzzled. ${t.name} needs more lessons.`, dog);
    }
    return res;
  } catch (e) {
    try { console.warn('castSign failed', e); } catch (_) { /* ignore */ }
    return null;
  }
}

// One consistent verdict for how well a trick was done (shared with the training scene).
export function qualityWord(q, rng = Math.random) {
  return q > 0.85 ? pick(['Crisp!', 'Perfect!', 'Nailed it!'], rng) : q > 0.62 ? pick(['Nice!', 'Good job!', 'Lovely!'], rng) : pick(['A bit wobbly!', 'Nearly there!'], rng);
}

// ---- personality for strokes the dog doesn't understand ----
const GUESS = [
  '{name} has a guess: {trick}? Not quite!',
  '{name} tries {trick}, just in case.',
  '"Is it {trick}?" {name} offers hopefully.',
  '{name} panics a little and does {trick}!',
];
const SNIFF = [
  '{name} sniffs your finger. No treat there!',
  '{name} snuffles at the shape. Smells like a mystery.',
  '{name} pokes {his} nose at your hand, checking for snacks.',
];
const BOW = [
  '{name} play-bows: "Is this a game? I love games!"',
  '{name} drops into a bouncy play bow. Wanna play?',
  'Wiggle wiggle! {name} thinks you want to play.',
];
const TILT = [
  '{name} tilts {his} head. That isn\'t a sign {she} knows.',
  '{name} looks at your finger, then at you. Hmm?',
  'One ear up, one ear down. {name} is baffled.',
];

export function unknownReaction(dog, points, rng = Math.random) {
  try {
    if (!dog || typeof dog !== 'object') return { kind: 'tilt', pose: 'stand', line: 'Hmm?', sound: 'whine' };
    if (typeof rng !== 'function') rng = Math.random;
    const known = TRICK_IDS.filter(id => (dog.tricks?.[id] || 0) >= 30);
    const r = rng();
    let kind = r < 0.3 && known.length ? 'guess' : r < 0.55 ? 'sniff' : r < 0.8 ? 'bow' : 'tilt';
    if (kind === 'bow' && (dog.needs?.energy ?? 80) < 25) kind = 'tilt'; // too sleepy to play
    if (kind === 'guess') {
      const id = pick(known, rng);
      return { kind, pose: TRICKS[id].pose, trickId: id, line: fill(pick(GUESS, rng), dog).replace('{trick}', TRICKS[id].name), sound: 'yip' };
    }
    if (kind === 'sniff') return { kind, pose: 'stand', line: fill(pick(SNIFF, rng), dog), sound: 'sniff' };
    if (kind === 'bow') return { kind, pose: 'bow', line: fill(pick(BOW, rng), dog), sound: 'bark' };
    return { kind: 'tilt', pose: 'stand', line: fill(pick(TILT, rng), dog), sound: 'whine' };
  } catch (e) { return { kind: 'tilt', pose: 'stand', line: 'Hmm?', sound: 'whine' }; }
}
