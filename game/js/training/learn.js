// Learning model for tricks: locks, gain per repetition, daily learning cap, milestones.
// Save data: dog.tricks[id] (0..100), dog.training = { day: 'YYYY-M-D', learned, reps }.
import { TRICKS, TRICK_IDS } from '../data/tricks.js';
import { STAGES } from '../config.js';
import { stageOf, clamp } from '../state.js';

// Mastery points a dog can absorb per real day from lessons. A puppy gains ~8-10 per treat rep, so
// this is roughly three tricks taken from New to Known in one sitting. Practising tricks the dog already
// knows (mastery >= KNOWN) never uses the cap: showing off is always allowed and always helps.
export const DAILY_CAP = 150;
export const KNOWN = 50, RELIABLE = 100;

export function dayKey(now) { const d = new Date(now); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }

export function trainingDay(dog, now) {
  dog.tricks ??= {};
  const k = dayKey(now);
  if (!dog.training || dog.training.day !== k) dog.training = { day: k, learned: 0, reps: 0 };
  return dog.training;
}
export function learnLeft(dog, now) { return Math.max(0, DAILY_CAP - trainingDay(dog, now).learned); }

const stageIdx = id => Math.max(0, STAGES.findIndex(s => s.id === id));

// null when the dog can learn the trick, otherwise { short, long } reason.
export function trickLock(dog, id, now) {
  const t = TRICKS[id]; if (!t) return { short: 'Unknown', long: 'Unknown trick.' };
  const st = stageOf(dog, now);
  if (stageIdx(st.id) < stageIdx(t.minStage)) {
    const need = STAGES.find(s => s.id === t.minStage);
    return { short: `${need.label}+`, long: `${dog.name} is still a little ${st.label.toLowerCase()}. ${t.name} can be learnt once ${dog.name} is a ${need.label.toLowerCase()}.` };
  }
  if (t.requires && (dog.tricks?.[t.requires] || 0) < KNOWN)
    return { short: `Learn ${TRICKS[t.requires].name}`, long: `${dog.name} needs to know ${TRICKS[t.requires].name} first.`, needs: t.requires };
  return null;
}

export function masteryLabel(m) {
  if (m >= RELIABLE) return 'Reliable';
  if (m >= KNOWN) return 'Known';
  if (m > 0) return 'Learning';
  return 'New';
}

// Multipliers that colour how fast a dog learns right now (also shown as chips in the UI).
export function learnFactors(dog, now) {
  const p = dog.personality || {};
  const out = [];
  const smart = 0.7 + 0.6 * (p.smart ?? 0.5);
  if ((p.smart ?? 0.5) > 0.7) out.push({ label: 'Quick learner', good: true });
  const b = dog.bond ?? 30;
  const bond = b < 25 ? 0.6 : b < 70 ? 0.6 + 0.4 * (b - 25) / 45 : 1 + Math.min(0.15, (b - 70) / 200);
  if (b < 30) out.push({ label: 'Still shy of you', good: false });
  else if (b >= 80) out.push({ label: 'Adores you', good: true });
  const e = dog.needs?.energy ?? 80;
  const energy = e < 20 ? 0.5 : e < 40 ? 0.75 : 1;
  if (e < 40) out.push({ label: e < 20 ? 'Exhausted' : 'Sleepy', good: false });
  const puppy = stageOf(dog, now).id === 'puppy';
  if (puppy) out.push({ label: 'Easily distracted', good: false });
  const hungry = (dog.needs?.hunger ?? 80) < 20;
  if (hungry) out.push({ label: 'Too hungry to focus', good: false });
  return { smart, bond, energy, puppy: puppy ? 0.85 : 1, hunger: hungry ? 0.7 : 1, chips: out };
}

// Mastery gain for one repetition. reward: 'treat' | 'pet'. practice: performing on cue.
export function gainFor(dog, id, now, { reward = 'treat', practice = false } = {}) {
  const t = TRICKS[id]; const m = dog.tricks?.[id] || 0;
  const f = learnFactors(dog, now);
  let g = (18 - 3 * t.difficulty) * f.smart * f.bond * f.energy * f.puppy * f.hunger;
  g *= reward === 'treat' ? 1 : 0.6;
  g *= 1 - 0.3 * (m / 100);           // the last bit of reliability takes repetition
  if (practice) g *= 0.35;
  return Math.max(1, Math.round(g));
}

// Apply learning, respecting the daily cap. Returns { gain, capped, milestones: [{tier:'known'|'reliable', pts}] }.
// practice: true for performing on cue; practice of a known trick is exempt from the daily cap.
export function applyLearning(state, dog, id, amount, now, { practice = false } = {}) {
  const day = trainingDay(dog, now);
  const before = dog.tricks[id] || 0;
  const free = practice && before >= KNOWN;
  const left = free ? Infinity : Math.max(0, DAILY_CAP - day.learned);
  const gain = Math.max(0, Math.min(amount, left, 100 - before));
  const after = before + gain;
  dog.tricks[id] = after; if (!free) day.learned += gain; day.reps++;
  const t = TRICKS[id]; const milestones = [];
  if (before < KNOWN && after >= KNOWN) milestones.push({ tier: 'known', pts: 4 + 2 * t.difficulty });
  if (before < RELIABLE && after >= RELIABLE) milestones.push({ tier: 'reliable', pts: 10 + 4 * t.difficulty });
  for (const ms of milestones) state.pawPoints = (state.pawPoints || 0) + ms.pts;
  return { gain, before, after, free, capped: !free && gain < amount && left - gain <= 0, milestones };
}

// Training is tiring but fun.
export function tireDog(dog, { energy = 1.5, fun = 2 } = {}) {
  dog.needs.energy = clamp(dog.needs.energy - energy);
  dog.needs.fun = clamp(dog.needs.fun + fun);
}

export function knownTricks(dog, min = 1) { return TRICK_IDS.filter(id => (dog.tricks?.[id] || 0) >= min); }
