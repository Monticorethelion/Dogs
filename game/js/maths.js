// Small pure helpers shared by the whole game: ranges, easing, angles, seeded random numbers.
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const fract = (x) => x - Math.floor(x);

// 0..1 in, 0..1 out
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
export const plateau = (t, a, b) => smooth((t - a) / ((b - a) * 0.3)) * smooth((b - t) / ((b - a) * 0.3)); // up at a, flat, down at b
// Move a towards b at the given rate, the same at any frame rate.
export const approach = (a, b, dt, rate) => a + (b - a) * (1 - Math.exp(-dt * rate));

// Angles into -PI..PI. The two forms differ in the last bits, so a caller keeps the one its motion was tuned with.
export const wrapAngle = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
export const wrapAngleTrig = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const angleTo = (a, b) => wrapAngle(b - a);

export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (arr, rnd = Math.random) => arr[Math.floor(rnd() * arr.length) % arr.length];
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
// Seeded generators, 0..1. Their sequences lay out scenery, dogs and contests: never swap one for the other.
export function mulberry32(a) {
  a |= 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function lehmer(s) { return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
