// Breed + growth -> body proportions and colour palette for the dog renderer.
// All lengths are in "local units": an adult size-1.0 dog; the whole dog is then scaled by P.k.
// Proportions blend continuously with growth (no snapping between stages).
import { BREEDS, defaultCoat } from '../data/breeds.js';
import { ageMonths } from '../state.js';
import { STAGES } from '../config.js';
import { clamp, lerp, mix, lum } from './util.js';

const SENIOR_FROM = (STAGES.find(s => s.id === 'senior') || { fromMonths: 96 }).fromMonths;

// Build multipliers (applied less strongly to puppies: all puppies are roundish).
const BUILD = {
  medium: {},
  sturdy: { chest: 1.1, hip: 1.06, legW: 1.14, body: 1.06, head: 1.04, neck: 1.0 },
  long:   { body: 1.62, leg: 0.6, legW: 1.18, chest: 0.98, hip: 0.92, neck: 0.75, paw: 1.08, chestY: 0.86, hipY: 0.88 }, // long + low, but legs still read below the belly
  slim:   { chest: 0.86, hip: 0.82, leg: 1.2, legW: 0.8, body: 0.88, neck: 1.25, head: 0.92 },
  stocky: { body: 0.74, chest: 1.12, hip: 1.04, leg: 0.68, legW: 1.25, head: 1.2, neck: 0.5 },
};
// Snout: [length, radius relative to head]
const SNOUT = { flat: [4, 0.4], medium: [17, 0.35], long: [26, 0.32] };
// Tail: [length, width]
const TAIL = { curl: [36, 12], otter: [44, 16], stub: [10, 12], thin: [40, 8], pom: [34, 6], plume: [54, 18] };

// Per-breed character tweaks (renderer only; breeds.js stays the data contract).
export const TWEAK = {
  mutt:      { eye: 1.0 },
  lab:       { head: 1.02, earLen: 1.0 },
  corgi:     { ear: 1.22, eye: 1.02, fluffBum: true },
  shiba:     { browSpots: true, cheekFluff: 1, ear: 0.92 },
  dachshund: { head: 0.96, earLen: 1.15 },
  poodle:    { topknot: true, eye: 1.0 },
  husky:     { browSpots: true, cap: true, eye: 0.96, tailUp: true, cheekFluff: 1.2, eyeColor: '#4f8fc0' },
  beagle:    { earLen: 1.05, tailTip: true, saddle: '#2f2622' },
  pug:       { eye: 1.28, wrinkles: true, darkEars: true, head: 1.06 },
  collie:    { ruff: true, tailLow: true, cheekFluff: 1.1, ear: 0.9 },
};

const OUTLINE = '#5a3d31';
const pCache = new Map();

export function coatOf(dog) { return dog.coat || defaultCoat(BREEDS[dog.breed] ? dog.breed : 'mutt'); }

export function palette(coat, sen) {
  const base = coat.base, acc = coat.accent;
  const L = lum(base);
  const dark = L < 0.28;
  const grey = '#f7f4ef';
  return {
    base,
    accent: acc,
    shade: mix(base, '#3b2a22', dark ? 0.35 : 0.22),
    far: mix(base, '#3b2a22', dark ? 0.3 : 0.3),
    light: mix(base, '#ffffff', dark ? 0.14 : 0.3),
    accShade: mix(acc, '#3b2a22', 0.14),
    outline: dark ? mix(base, '#000000', 0.55) : L > 0.66 ? '#4d3328' : OUTLINE,
    line: dark ? mix(base, '#ffffff', 0.12) : mix(base, OUTLINE, 0.45), // inner fur lines
    inner: mix('#f2a9a0', base, dark ? 0.55 : 0.25), // inner ear
    grey: mix(grey, base, dark ? 0.06 : 0.1), // senior frosting: near-white so it reads on light coats too
    sen,
    dark,
    // light coats (cream, white, pale gold) vanish on the tan floor: darker inner rim + slightly bolder outline
    lightCoat: L > 0.66,
    rim: mix(base, '#7a5236', L > 0.8 ? 0.42 : 0.34),
    accDark: lum(acc) < L,
  };
}

// Returns a cached proportions object for this dog at time `now`.
export function proportions(dog, now) {
  const breedId = BREEDS[dog.breed] ? dog.breed : 'mutt';
  const b = BREEDS[breedId];
  const months = Math.max(0, ageMonths(dog, now));
  const g = clamp(months / 12, 0, 1);
  const sen = clamp((months - SENIOR_FROM) / 18, 0, 1);
  const coat = coatOf(dog);
  const gq = Math.round(g * 400) / 400, sq = Math.round(sen * 40) / 40;
  const key = breedId + gq + '|' + sq + coat.base + coat.accent + coat.pattern;
  let P = pCache.get(key);
  if (P) return P;

  const pp = Math.pow(1 - gq, 1.35);                       // puppy-ness 1..0
  const lanky = Math.exp(-Math.pow((gq - 0.6) / 0.17, 2));  // teen legginess bump
  const gg = 1 - Math.pow(1 - gq, 1.5);
  const k = lerp(0.46 * (0.65 + 0.35 * b.size), b.size, gg);
  const B = BUILD[b.build] || {};
  const T = TWEAK[breedId] || {};
  const bm = (n) => 1 + ((B[n] ?? 1) - 1) * (1 - 0.4 * pp);
  const sn = SNOUT[b.snout] || SNOUT.medium;
  const tl = TAIL[b.tail] || TAIL.thin;

  P = {
    key, breed: breedId, g: gq, pp, lanky, sen, k,
    build: b.build, ear: b.ear, tail: b.tail, snout: b.snout, fur: b.fur, pattern: coat.pattern, T,
    headR: 33 * bm('head') * (1 + 0.6 * pp) * (T.head || 1),
    bodyLen: 68 * bm('body') * (1 - 0.32 * pp + 0.05 * lanky),
    chestRx: 33 * bm('chest') * (1 - 0.06 * pp - 0.06 * lanky),
    chestRy: 33 * bm('chest') * bm('chestY') * (1 + 0.05 * pp - 0.08 * lanky),
    hipRx: 28 * bm('hip') * (1 - 0.04 * pp - 0.05 * lanky),
    hipRy: 27.5 * bm('hip') * bm('hipY') * (1 + 0.06 * pp - 0.07 * lanky),
    legLen: 60 * bm('leg') * (1 - 0.36 * pp + 0.1 * lanky),
    legW: 13.5 * bm('legW') * (1 + 0.14 * pp - 0.1 * lanky),
    pawRx: 9.5 * bm('paw') * (1 + 0.62 * pp),          // puppies: big clumsy paws
    pawRy: 6.2 * bm('paw') * (1 + 0.5 * pp),
    neckLen: 30 * bm('neck') * (1 - 0.4 * pp),
    snoutLen: sn[0] * (1 - 0.62 * pp) * (b.snout === 'long' ? bm('head') : 1),
    tailLen: tl[0] * (1 - 0.3 * pp),
    tailW: tl[1] * (1 + 0.1 * pp),
    ow: 2.4 / Math.pow(k, 0.62), owBase: 2.4 / Math.pow(k, 0.62),        // outline width in local units (~2.4px for an adult at scale 1)
    walkHz: (1.6 + 0.6 * pp) * (1 - 0.28 * sen),
    pal: palette(coat, sen),
  };
  P.snoutR = P.headR * sn[1] * (1 - 0.12 * pp);
  P.eyeR = P.headR * (0.17 + 0.065 * pp) * (T.eye || 1);
  P.earS = P.headR * (T.ear || 1) * (1 + 0.06 * pp);
  P.earLen = (T.earLen || 1);
  if (b.fur === 'long') P.tailW *= 1.15;
  if (pCache.size > 300) pCache.clear();
  pCache.set(key, P);
  return P;
}

export const dogScale = (P) => P.k;
