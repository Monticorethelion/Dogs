// Trick signs anywhere: draw one of a dog's signs at home or on a walk and the dog performs it.
//   isSignStroke(points) -> true when a stroke is long/big enough to be a sign (not a tap or a short pet).
//   castSign(dog, points, opts?) -> null | { trickId, ok, pose, quality, fail, did?, name, line, gain, milestones, motion }
//     null: bad input, a tap/short stroke, or the stroke isn't one of this dog's signs (or the dog has never
//     learnt that trick). Otherwise the dog tries the trick (performTrick, with sign clarity) and, on success,
//     gains a little practice mastery (no treat, like Practice). Mutates the dog; the caller should game.save().
//     opts: { rng = Math.random, now = game.now(), state = game.state, tire = true }
//     pose: renderer pose to play; motion: true for spin/roll/jump (play once, then settle back to stand).
//     line: a short, ready-to-show line ("Biscuit did Sit! Crisp!").
//   unknownReaction(dog, points?, rng?) -> { kind: 'guess'|'sniff'|'bow'|'tilt', pose, trickId?, line, sound }
//     Personality for a stroke that isn't a sign: guess a known trick, sniff your finger, play-bow, head tilt.
// Never throws: everything is wrapped and bad input returns null.
import { game } from '../game.js';
import { TRICKS, TRICK_IDS } from '../data/tricks.js';
import { recognizeForDog } from './gestures.js';
import { performTrick } from './perform.js';
import { gainFor, applyLearning, tireDog, RELIABLE } from './learn.js';

const MIN_LEN = 60, MIN_SIZE = 42;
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

export function isSignStroke(points) {
  try {
    const pts = cleanPoints(points); if (!pts) return false;
    let len = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (i) len += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
      x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
    }
    return len >= MIN_LEN && Math.max(x1 - x0, y1 - y0) >= MIN_SIZE;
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
    const pts = cleanPoints(points); if (!pts || !isSignStroke(pts)) return null;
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
    if (dog.needs && opts.tire !== false) { try { tireDog(dog, { energy: 0.5, fun: 1 }); } catch (e) { /* ignore */ } }
    if (out.ok) {
      try {
        const lr = applyLearning(state, dog, id, gainFor(dog, id, now, { reward: 'pet', practice: true }), now, { practice: true });
        res.gain = lr.gain; res.milestones = lr.milestones || [];
      } catch (e) { /* learning is a bonus; never block the trick */ }
      const word = res.quality > 0.85 ? pick(['Crisp!', 'Perfect!', 'Nailed it!'], rng) : res.quality > 0.62 ? pick(['Nice!', 'Good job!', 'Lovely!'], rng) : pick(['A bit wobbly!', 'Nearly crisp!'], rng);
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
