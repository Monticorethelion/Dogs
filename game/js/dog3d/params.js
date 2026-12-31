// Breed + age -> 3D body dimensions (metres), look flags and coat palette. Continuous with age:
// puppy-ness (pp), teen lankiness and senior-ness blend smoothly; the key changes in small quantised steps
// so the mesh is rebuilt only every so often.
import { BREEDS } from '../data/breeds.js';
import { ageMonths } from '../state.js';
import { STAGES } from '../config.js';
import { coatOf, TWEAK } from '../dog/proportions.js';
import { clamp, lerp } from '../maths.js';

const SENIOR_FROM = (STAGES.find(s => s.id === 'senior') || { fromMonths: 96 }).fromMonths;

// Build multipliers (relative to a medium dog).
const BUILD = {
  medium: {},
  sturdy: { chest: 1.1, rump: 1.06, legR: 1.14, body: 1.04, head: 1.04, neckR: 1.1 },
  long:   { body: 1.6, leg: 0.52, legR: 1.12, chest: 1.0, rump: 0.95, neck: 0.8, paw: 1.05, head: 1.0 },
  slim:   { chest: 0.84, rump: 0.82, leg: 1.18, legR: 0.78, body: 0.9, neck: 1.3, head: 0.9, neckR: 0.8, paw: 0.85 },
  stocky: { body: 0.74, chest: 1.14, rump: 1.02, leg: 0.66, legR: 1.25, head: 1.22, neck: 0.5, neckR: 1.2 },
};
// snout: [length, radius, droop]
const SNOUT = { flat: [0.18, 1.25, 0], medium: [1, 1, 0], long: [1.4, 0.9, 0.2] };

// Per-breed 3D look extras.
const LOOK = {   // tailUp / tailCurl / tailSide: tail carriage in radians (base lift, total curl along the chain, sideways lay)
  mutt:      { earLen: 0.85, earW: 0.7, earThick: 1.3, tailUp: 0.35, tailCurl: 1.3 },
  lab:       { earLen: 0.95, earW: 0.86, earThick: 1.7, tailUp: -0.3, tailCurl: 0.35, headW: 1.1, tailRK: 1.45, snoutRK: 1.12 },
  corgi:     { earLen: 1.28, earW: 0.92, fluffBum: true, tailUp: 0.2, tailCurl: 0, headW: 1.04 },
  shiba:     { resK: 0.95, earLen: 0.56, earW: 0.7, earThick: 1.5, cheekFluff: 1.3, browSpots: true, tailUp: 1.6, tailCurl: 5.0, tailSide: 1.0, curlTilt: 1.5, tailRK: 1.5, tailLK: 1.3, snoutK: 1.15, snoutRK: 0.88, headW: 0.98 },
  dachshund: { earLen: 1.25, earW: 0.72, earThick: 1.3, tailUp: -0.1, tailCurl: 0.5, bodyK: 1.24, legK: 0.78, chestK: 1.1, neckK: 1.15 },
  poodle:    { earLen: 1.0, earW: 0.66, topknot: true, poms: true, mane: true, tailUp: 0.85, tailCurl: 0.2, curly: true },
  husky:     { resK: 0.95, earLen: 0.72, earW: 0.64, cheekFluff: 1.2, browSpots: true, cap: true, tailUp: 1.4, tailCurl: 3.8, tailSide: 0.7, curlTilt: 1.5, eyeColor: '#5ea6d6' },
  beagle:    { resK: 0.97, earLen: 1.08, earW: 0.74, earThick: 1.35, tailUp: 0.85, tailCurl: 0.7, tailTip: true },
  pug:       { earLen: 0.5, earW: 0.55, tailUp: 0.4, tailCurl: 6.2, tailLK: 1.05, wrinkles: true, darkEars: true, tailSide: 0.9 },
  collie:    { resK: 0.9, earLen: 0.98, earW: 0.6, ruff: true, ruffK: 1.18, snoutK: 1.3, snoutRK: 0.9, cheekFluff: 0.8, tailUp: -1.1, tailCurl: 1.2, tailTip: true },
};
// tailLK: tail length factor (tight curls need the length to form a real ring over the back)
// Tail: [length (m, size-1 dog), base radius, tip radius, bushy]
const TAIL = { curl: [0.26, 0.035, 0.022, 0.4], otter: [0.34, 0.042, 0.014, 0], stub: [0.05, 0.035, 0.03, 0.6], thin: [0.3, 0.02, 0.008, 0],
  pom: [0.2, 0.016, 0.012, 0], plume: [0.36, 0.045, 0.03, 1] };

function hexRGB(h) { h = h.replace('#', ''); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; const n = parseInt(h, 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
// sRGB channel -> linear
export const lin = (c) => { c = clamp(c, 0, 1); return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
export const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const lumc = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

export function palette3(coat, sen, breedId) {
  const base = hexRGB(coat.base), acc = hexRGB(coat.accent);
  const L = lumc(base);
  const warmDark = [0.23, 0.16, 0.13];
  const P = {
    base, acc,
    light: mixc(base, [1, 0.97, 0.92], L < 0.25 ? 0.1 : 0.22),
    shade: mixc(base, warmDark, L < 0.25 ? 0.25 : 0.3),
    brow: mixc(base, warmDark, L < 0.25 ? -0.25 : 0.35),
    inner: mixc([0.96, 0.66, 0.62], base, L < 0.25 ? 0.5 : 0.25),
    lip: [0.24, 0.14, 0.13],
    mouth: [0.78, 0.34, 0.36],
    tongue: [0.95, 0.5, 0.55],
    nose: [0.13, 0.1, 0.1],
    grey: L > 0.55 ? mixc([0.95, 0.95, 0.94], base, 0.04) : mixc([0.84, 0.83, 0.82], base, L < 0.25 ? 0.06 : 0.1),
    saddle: hexRGB('#2f2622'),
    tan: hexRGB('#c8823e'),
    dark: L < 0.25, lightCoat: L > 0.7,
    sen,
  };
  if (L < 0.25) P.brow = mixc(base, [1, 1, 1], 0.12);
  if (breedId === 'pug') { P.mask = acc; }
  return P;
}

// Returns the 3D parameter set for a dog at `now`. Quantised for rebuild keys.
export function params3(dog, now, lod = 0) {
  const breedId = BREEDS[dog.breed] ? dog.breed : 'mutt';
  const b = BREEDS[breedId];
  const months = Math.max(0, ageMonths(dog, now));
  const g = Math.round(clamp(months / 12, 0, 1) * 100) / 100;
  const sen = Math.round(clamp((months - SENIOR_FROM) / 18, 0, 1) * 20) / 20;
  const coat = coatOf(dog);
  const key = [breedId, g, sen, coat.base, coat.accent, coat.pattern, lod].join('|');
  const L = LOOK[breedId] || LOOK.mutt;
  const T = TWEAK[breedId] || {};
  const pp = Math.pow(1 - g, 1.3);                        // puppy-ness 1..0
  const lanky = Math.exp(-Math.pow((g - 0.6) / 0.17, 2));  // teen legginess bump
  const gg = 1 - Math.pow(1 - g, 1.6);
  const B = BUILD[b.build] || {};
  const bm = (n) => 1 + ((B[n] ?? 1) - 1) * (1 - 0.35 * pp);
  // overall scale: newborns ~40% of adult size (relative to breed), adults = breed size
  const sc = lerp(0.34 * (0.6 + 0.4 * b.size), b.size, gg);
  const sn = SNOUT[b.snout] || SNOUT.medium;
  const tl = TAIL[b.tail] || TAIL.thin;
  const fur = b.fur;

  const D = {
    key, breed: breedId, b, look: L, T, g, pp, lanky, sen, sc, fur, lod,
    build: b.build, earType: b.ear, tailType: b.tail, snout: b.snout, pattern: coat.pattern,
    // teen (lanky): gangly long legs, big paws, narrow chest, slightly oversized ears
    legF: 0.25 * bm('leg') * (1 - 0.36 * pp + 0.38 * lanky) * (L.legK || 1),
    body: 0.3 * bm('body') * (1 - 0.3 * pp + 0.1 * lanky + 0.04 * sen) * (L.bodyK || 1),
    chestRy: 0.152 * bm('chest') * (1 + 0.1 * pp - 0.2 * lanky + 0.03 * sen) * (L.chestK || 1),
    chestRx: 0.128 * bm('chest') * (1 + 0.12 * pp - 0.22 * lanky + 0.05 * sen),
    rumpRy: 0.13 * bm('rump') * (1 + 0.1 * pp - 0.15 * lanky),
    rumpRx: 0.12 * bm('rump') * (1 + 0.12 * pp - 0.17 * lanky),
    neckLen: 0.115 * bm('neck') * (1 - 0.5 * pp + 0.16 * lanky) * (L.neckK || 1),
    neckR: 0.075 * bm('neckR') * (1 + 0.1 * pp),
    headR: 0.118 * bm('head') * (1 + 0.55 * pp + 0.04 * lanky - 0.03 * sen) * (T.head || 1),
    snoutLen: 0.085 * sn[0] * (1 - 0.72 * pp + 0.08 * lanky + 0.06 * sen) * (b.snout === 'long' ? bm('head') : 1) * (L.snoutK || 1),
    snoutR: 0.05 * sn[1] * (1 + 0.1 * pp) * (L.snoutRK || 1),
    legR: 0.044 * bm('legR') * (1 + 0.12 * pp - 0.12 * lanky),
    paw: 0.045 * bm('paw') * (1 + 0.55 * pp + 0.32 * lanky),
    tailLen: tl[0] * (1 - 0.35 * pp) * (L.tailLK || 1), tailR0: tl[1] * (1 + 0.1 * pp) * (L.tailRK || 1), tailR1: tl[2] * (L.tailRK || 1), tailBushy: tl[3],
    earLen: L.earLen * (1 + 0.12 * pp + 0.26 * lanky), earW: L.earW * (1 + 0.14 * pp + 0.18 * lanky), earThick: L.earThick || 1,
    eyeR: 0.235 * (1 + 0.24 * pp - 0.08 * sen) * (T.eye || 1),            // relative to headR
    stiff: b.ear === 'prick' ? 1 - 0.75 * pp : b.ear === 'tipped' ? 1 - 0.5 * pp : 1,  // puppy prick ears are floppy
  };
  if (fur === 'long') { D.tailR0 *= 1.2; D.tailR1 *= 1.3; }
  if (fur === 'plush') { D.chestRx *= 1.04; D.neckR *= 1.12; }
  D.eyeColor = L.eyeColor ? hexRGB(L.eyeColor) : [0.29, 0.17, 0.1];
  D.pal = palette3(coat, sen, breedId);
  D.walkHz = 1 - 0.3 * sen;
  return D;
}
