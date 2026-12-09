// Performing a trick on cue. Shared by the training scene (practice) and contests (obedience).
//   performTrick(dog, trickId, rng = Math.random, { clarity } = {}) -> { ok, pose, quality, fail?, did? }
//     clarity: optional 0..1, how cleanly the sign was drawn (recognizeForDog().score). A clean sign makes
//              the dog likelier to get it and crisper; a sloppy one costs both. Omitted = neutral.
//     ok:      the dog did the asked trick
//     pose:    renderer pose the dog actually ends up in (the trick's pose, a wrong trick's pose,
//              'stand' when confused, 'walk' when it wanders off)
//     quality: 0..1 how crisp it was (0 when not ok)
//     fail:    'confused' | 'wrong' | 'wander' (only when !ok); did: trick id done by mistake
// Pure: does not change the dog. rng is a () => [0,1) function so contests can seed it.
import { TRICKS, TRICK_IDS } from '../data/tricks.js';

const clamp01 = v => Math.max(0, Math.min(1, v));

// Chance 0..~0.98 that the dog does the trick when asked.
export function successChance(dog, trickId) {
  const m = dog.tricks?.[trickId] || 0;
  if (!TRICKS[trickId] || m <= 0) return 0;
  let p = m < 50 ? 0.08 + 0.57 * Math.pow(m / 50, 1.3) : 0.65 + 0.33 * ((m - 50) / 50);
  const e = dog.needs?.energy ?? 80, b = dog.bond ?? 50, fun = dog.needs?.fun ?? 60;
  if (e < 20) p *= 0.75; else if (e < 40) p *= 0.9;
  if (b < 25) p *= 0.85;
  if (fun < 15) p *= 0.9;
  // Reliable means reliable: a 100% trick almost never fails, however tired or bored the dog is.
  if (m >= 100) return Math.max(0.985, Math.min(0.995, p + 0.02));
  if (m >= 90) p = Math.max(p, 0.9);
  return clamp01(Math.min(0.98, p));
}

export function performTrick(dog, trickId, rng = Math.random, { clarity } = {}) {
  const t = TRICKS[trickId];
  const m = dog.tricks?.[trickId] || 0;
  if (!t) return { ok: false, pose: 'stand', quality: 0, fail: 'confused' };
  const c = clarity == null ? null : clamp01(clarity);
  let p = successChance(dog, trickId);
  if (c != null) p = m >= 100 ? Math.min(0.995, p * (0.985 + 0.015 * c)) : clamp01(Math.min(0.98, p * (0.78 + 0.3 * c)));
  if (rng() < p) {
    let q = 0.3 + 0.62 * (m / 100) + (rng() - 0.5) * 0.24 * (1.15 - m / 100);
    if (c != null) q += (c - 0.6) * 0.3;
    const e = dog.needs?.energy ?? 80;
    return { ok: true, pose: t.pose, quality: clamp01(q * (e < 25 ? 0.85 : 1)), trick: trickId };
  }
  const others = TRICK_IDS.filter(id => id !== trickId && (dog.tricks?.[id] || 0) >= 30);
  const r = rng();
  if (others.length && r < 0.45) {
    const did = others[Math.floor(rng() * others.length) % others.length];
    return { ok: false, pose: TRICKS[did].pose, quality: 0, fail: 'wrong', did };
  }
  if (r < 0.78 || m < 10 || m >= 90) return { ok: false, pose: 'stand', quality: 0, fail: 'confused' };
  return { ok: false, pose: 'walk', quality: 0, fail: 'wander' };
}
