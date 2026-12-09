// Fallback for training/perform.js performTrick(dog, trickId, rng) -> { ok, pose, quality }.
// Used only when the training piece's module cannot be imported.
import { TRICKS } from '../data/tricks.js';

export function performTrick(dog, trickId, rng = Math.random) {
  const tr = TRICKS[trickId];
  if (!tr) return { ok: false, pose: 'stand', quality: 0 };
  const m = (dog.tricks && dog.tricks[trickId]) || 0;
  const bond = (dog.bond ?? 30) / 100;
  const p = m >= 50 ? 0.55 + 0.4 * (m / 100) + 0.05 * bond : (m / 100) * 0.5 + 0.03;
  const ok = rng() < p;
  const quality = ok ? Math.max(0, Math.min(1, 0.35 + 0.55 * m / 100 + 0.1 * bond + (rng() - 0.5) * 0.15)) : 0;
  return { ok, pose: ok ? tr.pose : (rng() < 0.5 ? 'sit' : 'stand'), quality };
}
