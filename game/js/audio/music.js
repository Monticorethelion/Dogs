// Procedural background music: original gentle loops composed at runtime from a seeded generator
// (chord progression + rule-based melody), played by small synth instruments. No samples, no
// existing melodies. Tracks: 'title' (music box lullaby), 'home' (cosy kalimba), 'walk' (bouncy),
// 'contest' (upbeat), 'training' (focused marimba groove), 'shop' (breezy vibraphone bossa),
// 'foster' (tender flute ballad). Unknown names fall back through ALIASES.
// Dynamics: every track plays as sections, never one flat loop: a soft 4-bar intro, then a cycle of
// A (melody, light groove) -> B (busier: arpeggio, comping, full drums, counter-melody, drum fill)
// -> A' (new melodic variation) -> breakdown (quiet: pad, sparse melody, no drums). Each pass
// re-seeds the B phrase so the music keeps changing. A per-section gain bus makes the dynamics audible:
// breakdowns sit about 8.5-12 dB under the A/B sections (SECTION_GAIN), the intro swells in.
// Timbres: plucked strings are physically modelled (Karplus-Strong: kalimba, nylon guitar), keys are a
// two-operator FM electric piano, pads are soft detuned triangles through a slowly breathing lowpass.

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
function rng(seed) { // mulberry32
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const degToMidi = (root, deg) => root + 12 * Math.floor(deg / 7) + MAJOR[((deg % 7) + 7) % 7];

// ---- instruments: (c, out, t, midi, dur, vel) ----
const noiseCache = new WeakMap();
function noiseBuf(c) {
  let b = noiseCache.get(c); if (b) return b;
  b = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; noiseCache.set(c, b); return b;
}
function tone(c, out, t, type, f, a, peak, d, hold = 0, lp) {
  const o = c.createOscillator(); o.type = type; o.frequency.value = f;
  const g = c.createGain(); const p = g.gain;
  p.setValueAtTime(0.0001, t); p.linearRampToValueAtTime(peak, t + a); if (hold) p.setValueAtTime(peak, t + a + hold);
  p.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
  let n = o; if (lp) { const f2 = c.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = lp; o.connect(f2); n = f2; }
  n.connect(g).connect(out); o.start(t); o.stop(t + a + hold + d + 0.05);
  return o;
}
// Karplus-Strong plucked string, rendered once per (instrument, note) into a small buffer (24 kHz mono).
// bright: excitation brightness 0..1, t60: seconds to fade 60 dB, body: extra lowpass on the loop.
const ksCache = new WeakMap();
function ksNote(c, key, m, { bright = 0.5, t60 = 1.2, dur = 1.3, stretch = 0.5 } = {}) {
  let map = ksCache.get(c); if (!map) { map = new Map(); ksCache.set(c, map); }
  const id = key + m; let e = map.get(id); if (e) return e;
  const sr = 24000, f = Math.min(mtof(m), sr / 6), N = Math.max(4, Math.floor(sr / f - (1 - stretch)));
  const len = Math.floor(sr * dur), b = c.createBuffer(1, len, sr), d = b.getChannelData(0);
  const ring = new Float32Array(N); let lp = 0, mean = 0;
  for (let i = 0; i < N; i++) { lp += ((Math.random() * 2 - 1) - lp) * bright; ring[i] = lp; mean += lp; }
  mean /= N; for (let i = 0; i < N; i++) ring[i] -= mean;
  const g = Math.pow(10, -3 / (t60 * f)); // per-period loss for the requested decay time
  let idx = 0, peak = 1e-6;
  for (let i = 0; i < len; i++) {
    const a = ring[idx], nx = ring[(idx + 1) % N];
    d[i] = a; ring[idx] = g * (stretch * a + (1 - stretch) * nx); idx = (idx + 1) % N;
    const v = Math.abs(a); if (v > peak) peak = v;
  }
  for (let i = 0; i < len; i++) d[i] /= peak;
  const fl = Math.min(4000, len); for (let i = 0; i < fl; i++) d[len - 1 - i] *= i / fl; // no click at the end
  e = { b, rate: f / (sr / (N + (1 - stretch))) };
  map.set(id, e); return e;
}
function pluckString(c, out, t, m, v, opts, key, lpF) {
  const e = ksNote(c, key, m, opts);
  const s = c.createBufferSource(); s.buffer = e.b; s.playbackRate.value = e.rate;
  const g = c.createGain(); g.gain.value = v;
  let n = s; if (lpF) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lpF; f.Q.value = 0.6; s.connect(f); n = f; }
  n.connect(g).connect(out); s.start(t); s.stop(t + e.b.duration / e.rate + 0.02);
}
// Two-operator FM voice: modulator (ratio r) with a decaying index gives a struck, bell-like attack.
function fm(c, out, t, f, v, { ratio = 1, index = 2.5, indexEnd = 0.3, idxDecay = 0.35, a = 0.004, d = 0.8, hold = 0 } = {}) {
  const car = c.createOscillator(); car.frequency.value = f;
  const mod = c.createOscillator(); mod.frequency.value = f * ratio;
  const mg = c.createGain(); mg.gain.setValueAtTime(index * f, t); mg.gain.exponentialRampToValueAtTime(Math.max(1, indexEnd * f), t + idxDecay);
  mod.connect(mg).connect(car.frequency);
  const g = c.createGain(); const p = g.gain;
  p.setValueAtTime(0.0001, t); p.linearRampToValueAtTime(v, t + a); if (hold) p.setValueAtTime(v, t + a + hold);
  p.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
  car.connect(g).connect(out);
  for (const o of [car, mod]) { o.start(t); o.stop(t + a + hold + d + 0.05); }
}
const INST = {
  // music box: bright sine + high partial, long ring
  musicbox(c, out, t, m, dur, v) { const f = mtof(m); tone(c, out, t, 'sine', f, 0.003, v, 1.4); tone(c, out, t, 'sine', f * 4, 0.002, v * 0.18, 0.25); tone(c, out, t, 'sine', f * 3, 0.002, v * 0.08, 0.4); },
  // kalimba / soft mallet
  // kalimba: soft-plucked metal tine (Karplus-Strong, mellow excitation) + its bright inharmonic overtone
  kalimba(c, out, t, m, dur, v) { const f = mtof(m); pluckString(c, out, t, m, v * 1.25, { bright: 0.22, t60: 0.9, dur: 1.1, stretch: 0.5 }, 'kal', 3200); tone(c, out, t, 'sine', f * 5.4, 0.002, v * 0.1, 0.07); tone(c, out, t, 'sine', f, 0.003, v * 0.3, 0.5); },
  // plucky lead for bouncy tracks
  // nylon-string guitar (Karplus-Strong) with a touch of body
  pluck(c, out, t, m, dur, v) { pluckString(c, out, t, m, v * 1.1, { bright: 0.55, t60: 1.4, dur: 1.3, stretch: 0.45 }, 'gtr', 3400); tone(c, out, t, 'sine', mtof(m) / 2, 0.004, v * 0.12, 0.25); },
  guitar(c, out, t, m, dur, v) { pluckString(c, out, t, m, v * 1.1, { bright: 0.45, t60: 1.6, dur: 1.4, stretch: 0.5 }, 'gtr2', 2800); },
  // brighter lead (contest)
  lead(c, out, t, m, dur, v) { const f = mtof(m); tone(c, out, t, 'sawtooth', f, 0.01, v * 0.35, 0.12, dur * 0.6, 2400); tone(c, out, t, 'triangle', f * 2, 0.01, v * 0.2, 0.1, dur * 0.5); },
  bass(c, out, t, m, dur, v) { const f = mtof(m); tone(c, out, t, 'triangle', f, 0.01, v, 0.15, dur * 0.55, 700); tone(c, out, t, 'sine', f / 2, 0.01, v * 0.5, 0.15, dur * 0.5); },
  // warm pad: detuned saws through a soft lowpass, slow attack
  // soft pad: three detuned triangles + a sine an octave down, through a lowpass that slowly breathes
  pad(c, out, t, m, dur, v) {
    const f = mtof(m); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100; lp.Q.value = 0.4;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.18 + Math.random() * 0.08; const lg = c.createGain(); lg.gain.value = 380; lfo.connect(lg).connect(lp.frequency);
    const g = c.createGain(); const p = g.gain; const a = Math.min(0.9, dur * 0.35);
    p.setValueAtTime(0.0001, t); p.linearRampToValueAtTime(v * 1.7, t + a); p.setValueAtTime(v * 1.7, t + dur - 0.05); p.linearRampToValueAtTime(0.0001, t + dur + 0.8);
    lp.connect(g).connect(out);
    const end = t + dur + 0.9;
    for (const det of [-9, 0, 8]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = det; o.connect(lp); o.start(t); o.stop(end); }
    const sub = c.createOscillator(); sub.frequency.value = f / 2; const sg = c.createGain(); sg.gain.value = 0.35; sub.connect(sg).connect(lp); sub.start(t); sub.stop(end);
    lfo.start(t); lfo.stop(end);
  },
  // FM electric piano: soft tine attack that mellows as the index falls
  keys(c, out, t, m, dur, v) { const f = mtof(m); fm(c, out, t, f, v * 1.1, { ratio: 1, index: 1.8, indexEnd: 0.25, idxDecay: 0.4, d: 0.35, hold: Math.min(0.2, dur * 0.4) }); fm(c, out, t, f, v * 0.12, { ratio: 14, index: 0.6, indexEnd: 0.1, idxDecay: 0.05, d: 0.06 }); },
  // wooden marimba: fundamental + 4th partial, quick decay
  marimba(c, out, t, m, dur, v) { const f = mtof(m); tone(c, out, t, 'sine', f, 0.002, v, Math.min(0.6, 0.25 + dur * 0.3)); tone(c, out, t, 'sine', f * 3.93, 0.001, v * 0.22, 0.07); tone(c, out, t, 'sine', f * 2, 0.002, v * 0.12, 0.15); },
  // vibraphone: soft bell with tremolo
  vibes(c, out, t, m, dur, v) {
    const f = mtof(m), g = c.createGain(); g.gain.value = 0.75; g.connect(out);
    const l = c.createOscillator(); l.frequency.value = 5.5; const lg = c.createGain(); lg.gain.value = 0.25; l.connect(lg).connect(g.gain); l.start(t); l.stop(t + 1.8);
    tone(c, g, t, 'sine', f, 0.004, v, Math.min(1.6, 0.6 + dur)); tone(c, g, t, 'sine', f * 4, 0.002, v * 0.1, 0.2);
  },
  // breathy flute with delayed vibrato
  flute(c, out, t, m, dur, v) {
    const f = mtof(m), d = Math.max(0.25, dur * 0.95);
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const vib = c.createOscillator(); vib.frequency.value = 5; const vg = c.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.012, t + Math.min(0.4, d)); vib.connect(vg).connect(o.frequency);
    const o2 = c.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f * 2; const g2 = c.createGain(); g2.gain.value = 0.12; o2.connect(g2);
    const g = c.createGain(); const p = g.gain; p.setValueAtTime(0.0001, t); p.linearRampToValueAtTime(v, t + 0.07); p.setValueAtTime(v * 0.85, t + d * 0.7); p.linearRampToValueAtTime(0.0001, t + d + 0.12);
    o.connect(g); g2.connect(g); g.connect(out);
    for (const x of [o, o2, vib]) { x.start(t); x.stop(t + d + 0.2); }
    const s = c.createBufferSource(); s.buffer = noiseBuf(c); const bf = c.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = f * 2; bf.Q.value = 3;
    const ng = c.createGain(); ng.gain.setValueAtTime(0.0001, t); ng.gain.linearRampToValueAtTime(v * 0.25, t + 0.04); ng.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(bf).connect(ng).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + d + 0.1);
  },
  // glockenspiel sparkle for counter-melodies
  glock(c, out, t, m, dur, v) { const f = mtof(m); tone(c, out, t, 'sine', f, 0.001, v, 0.9); tone(c, out, t, 'sine', f * 2.76, 0.001, v * 0.25, 0.3); },
  hat(c, out, t, m, dur, v) { hit(c, out, t, v, 'highpass', 8000, 0.03); },
  rim(c, out, t, m, dur, v) { hit(c, out, t, v, 'bandpass', 2600, 0.035, 4); },
  clap(c, out, t, m, dur, v) { for (let i = 0; i < 3; i++) hit(c, out, t + i * 0.011, v * (i === 2 ? 1 : 0.6), 'bandpass', 1400, i === 2 ? 0.12 : 0.02, 1.4); },
  kick(c, out, t, m, dur, v) {
    const o = c.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const g = c.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.2);
  },
  shaker(c, out, t, m, dur, v) { hit(c, out, t, v, 'highpass', 6000, 0.035); },
  snap(c, out, t, m, dur, v) { hit(c, out, t, v, 'bandpass', 1800, 0.07, 1.2); },
};
function hit(c, out, t, v, type, f, d, q = 0.7) {
  const s = c.createBufferSource(); s.buffer = noiseBuf(c);
  const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const g = c.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(fl).connect(g).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + d + 0.02);
}

// ---- track definitions ----
// chords: one per bar, scale degree of the chord root (0 = I). sev adds the 7th.
// rhythm cells: per bar lists of [beatOffset, durationBeats].
const TRACKS = {
  title: {
    bpm: 80, root: 65 /* F4 */, seed: 11, lead: 'musicbox', leadShift: 12, leadVel: 0.16, oct: 7,
    chords: [0, 5, 3, 4, 0, 2, 3, 4], sev: true, pad: 0.035, bassVel: 0.12, bass: 'halves',
    cells: [[[0, 1.5], [1.5, 0.5], [2, 2]], [[0, 1], [1, 1], [2, 1], [3, 1]], [[0, 2], [2, 1], [3, 1]], [[0.5, 1], [1.5, 0.5], [2, 2]]],
    arp: { inst: 'musicbox', vel: 0.05, step: 1, oct: 0 },
  },
  home: {
    bpm: 74, root: 60 /* C4 */, seed: 23, lead: 'kalimba', leadVel: 0.2, oct: 7,
    chords: [0, 3, 2, 5, 1, 4, 0, 4], sev: true, pad: 0.03, bassVel: 0.15, bass: 'halves', swing: 0.12,
    cells: [[[0, 1], [1, 0.5], [1.5, 1.5], [3, 1]], [[0, 2], [2, 0.5], [2.5, 1.5]], [[0.5, 0.5], [1, 1], [2, 1], [3, 1]], [[0, 3], [3, 1]]],
    arp: { inst: 'kalimba', vel: 0.06, step: 0.5, oct: 0 },
    drums: { shaker: 'x.x.x.x.x.x.x.x.', vel: { shaker: 0.03 } },
  },
  walk: {
    bpm: 112, root: 67 /* G4 */, seed: 37, lead: 'pluck', leadVel: 0.2, oct: 7,
    chords: [0, 0, 3, 4, 0, 5, 1, 4], sev: false, pad: 0.018, bassVel: 0.2, bass: 'walking', swing: 0.18,
    cells: [[[0, 0.5], [0.5, 0.5], [1, 1], [2, 0.5], [2.5, 0.5], [3, 1]], [[0, 1], [1.5, 0.5], [2, 1], [3, 0.5], [3.5, 0.5]], [[0, 0.5], [1, 0.5], [1.5, 0.5], [2, 2]], [[0, 1.5], [1.5, 0.5], [2, 1], [3, 1]]],
    comp: { inst: 'keys', vel: 0.05, beats: [1, 3] },
    drums: { kick: 'x.......x.......', shaker: '..x...x...x...x.', snap: '....x.......x...', vel: { kick: 0.22, shaker: 0.04, snap: 0.05 } },
  },
  contest: {
    bpm: 128, root: 62 /* D4 */, seed: 53, lead: 'lead', leadVel: 0.17, oct: 7,
    chords: [0, 4, 5, 3, 0, 4, 3, 4], sev: false, pad: 0.02, bassVel: 0.2, bass: 'eighths',
    cells: [[[0, 0.5], [0.5, 0.5], [1, 0.5], [1.5, 0.5], [2, 1], [3, 1]], [[0, 1], [1, 0.5], [1.5, 1.5], [3, 0.5], [3.5, 0.5]], [[0, 1.5], [1.5, 1], [2.5, 0.5], [3, 1]], [[0, 0.5], [0.5, 1], [1.5, 0.5], [2, 2]]],
    comp: { inst: 'keys', vel: 0.045, beats: [0.5, 1.5, 2.5, 3.5] },
    drums: { kick: 'x...x...x...x...', shaker: 'x.x.x.x.x.x.x.x.', snap: '....x.......x...', vel: { kick: 0.25, shaker: 0.035, snap: 0.07 } },
  },
  training: {
    bpm: 100, root: 64 /* E4 */, seed: 71, lead: 'marimba', leadVel: 0.22, oct: 7,
    chords: [0, 3, 4, 0, 5, 3, 1, 4], sev: false, pad: 0.016, bassVel: 0.2, bass: 'walking', swing: 0.1,
    cells: [[[0, 0.5], [0.5, 0.5], [1.5, 0.5], [2, 1], [3, 0.5], [3.5, 0.5]], [[0, 1], [1, 0.5], [1.5, 0.5], [2.5, 1.5]], [[0.5, 0.5], [1, 0.5], [2, 0.5], [2.5, 0.5], [3, 1]], [[0, 1.5], [2, 0.5], [2.5, 0.5], [3, 1]]],
    arp: { inst: 'glock', vel: 0.035, step: 1, oct: 1 }, counter: { inst: 'glock', vel: 0.05 },
    comp: { inst: 'keys', vel: 0.04, beats: [1.5, 3.5] },
    drums: { kick: 'x.....x...x.....', hat: 'x.x.x.x.x.x.x.x.', clap: '....x.......x...', vel: { kick: 0.2, hat: 0.03, clap: 0.06 } },
  },
  shop: {
    bpm: 108, root: 65 /* F4 */, seed: 89, lead: 'vibes', leadVel: 0.17, oct: 7,
    chords: [0, 1, 4, 0, 3, 2, 1, 4], sev: true, pad: 0.018, bassVel: 0.18, bass: 'bossa',
    cells: [[[0, 1.5], [1.5, 1], [2.5, 1.5]], [[0, 0.5], [0.5, 1], [1.5, 0.5], [2, 2]], [[1, 0.5], [1.5, 0.5], [2, 1], [3, 1]], [[0, 1], [1.5, 0.5], [2, 0.5], [2.5, 1.5]]],
    arp: { inst: 'kalimba', vel: 0.04, step: 0.5, oct: 0 }, counter: { inst: 'glock', vel: 0.04 },
    comp: { inst: 'guitar', vel: 0.07, beats: [0.5, 1.5, 2.5, 3] },
    drums: { kick: 'x.......x.......', shaker: 'xxxxxxxxxxxxxxxx', rim: 'x..x..x...x..x..', vel: { kick: 0.16, shaker: 0.018, rim: 0.05 } },
  },
  foster: {
    bpm: 66, root: 70 /* Bb4 */, seed: 97, lead: 'flute', leadShift: -12, leadVel: 0.13, oct: 7,
    chords: [5, 3, 0, 4, 5, 3, 1, 4], sev: true, pad: 0.04, bassVel: 0.13, bass: 'halves',
    cells: [[[0, 2], [2, 1], [3, 1]], [[0, 1.5], [1.5, 0.5], [2, 2]], [[0, 3], [3, 1]], [[0.5, 1.5], [2, 2]]],
    arp: { inst: 'kalimba', vel: 0.05, step: 0.5, oct: 0 }, counter: { inst: 'musicbox', vel: 0.04 },
    drums: { shaker: '..x...x...x...x.', vel: { shaker: 0.02 } },
  },
};
export const ALIASES = { intro: 'title', gallery: 'title', park: 'walk', menu: 'title', cozy: 'home', cosy: 'home', calm: 'foster', tricks: 'training', market: 'shop' };
export const TRACK_NAMES = Object.keys(TRACKS);
export function resolveTrack(name) { return TRACKS[name] ? name : (ALIASES[name] && TRACKS[ALIASES[name]] ? ALIASES[name] : (name ? 'home' : null)); }

// Section plan: loop 0 = intro (4 bars), then A, B, A', breakdown, repeating with new seeds.
const SECTIONS = ['A', 'B', 'A2', 'break'];
export function sectionOf(loop) { return loop === 0 ? 'intro' : SECTIONS[(loop - 1) % 4]; }
const LIGHT_DRUMS = new Set(['shaker', 'hat']);
const LEVEL = { intro: 0.8, A: 0.85, B: 1, A2: 0.9, break: 0.9 };
// Section bus gains (on top of LEVEL): measured offline, breaks land ~8.5-10 dB under A and ~10-12 dB under B.
export const SECTION_GAIN = { intro: 0.62, A: 0.9, B: 1, A2: 0.94, break: 0.27 };

// Compose one section. Returns { ev: [[beat, dur, midi, inst, vel]], beats }.
function compose(def, loop) {
  const sec = sectionOf(loop), pass = Math.floor(Math.max(0, loop - 1) / 4), lvl = LEVEL[sec];
  const r = rng(def.seed * 31 + loop * 977);
  const ev = [];
  const chordTones = bar => { const d = def.chords[bar % def.chords.length]; return def.sev ? [d, d + 2, d + 4, d + 6] : [d, d + 2, d + 4]; };
  const lo = def.oct + 0, hi = def.oct + 9;
  const phrase = (seed, bars, startBar, endOnTonic) => {
    const r = rng(seed); const out = []; let deg = def.oct + 2 + Math.floor(r() * 3);
    for (let b = 0; b < bars; b++) {
      const cell = def.cells[Math.floor(r() * def.cells.length)];
      const ct = chordTones(startBar + b);
      cell.forEach(([off, dur], i) => {
        const last = endOnTonic && b === bars - 1 && i === cell.length - 1;
        if (last) { deg = def.oct + (deg > def.oct + 4 ? 7 : 0); out.push([b * 4 + off, Math.max(dur, 1.5), deg]); return; }
        const strong = off % 1 === 0 && (off % 2 === 0 || dur >= 1);
        if (strong) { // nearest chord tone (any octave) to a small random move
          const target = deg + Math.round((r() - 0.5) * 4);
          let best = deg, bd = 99;
          for (const c of ct) for (let o = -14; o <= 14; o += 7) { const d = c + o; if (d < lo || d > hi) continue; const dist = Math.abs(d - target) + r() * 0.5; if (dist < bd) { bd = dist; best = d; } }
          deg = best;
        } else { // stepwise passing tone, avoid the 4th/7th degrees
          let d = deg + (r() < 0.5 ? -1 : 1) * (r() < 0.75 ? 1 : 2);
          if ([3, 6].includes(((d % 7) + 7) % 7)) d += d > deg ? 1 : -1;
          deg = Math.max(lo, Math.min(hi, d));
        }
        out.push([b * 4 + off, dur, deg]);
      });
    }
    return out;
  };
  const sh = (p, by) => p.map(([b, d, g]) => [b + by, d, g]);
  const bars = sec === 'intro' ? 4 : 8, bar0 = sec === 'intro' ? 4 : 0; // intro uses the turnaround half
  // melody: A keeps the track's signature phrase, A2 varies its answer, B is new each pass
  let mel = [];
  if (sec === 'A' || sec === 'A2') {
    const ans = sec === 'A' ? def.seed * 7 + 1 : def.seed * 7 + 1 + 50 + pass * 13;
    mel = [...phrase(def.seed, 2, 0, false), ...sh(phrase(def.seed, 1, 0, false).concat(sh(phrase(ans, 1, 3, false), 4)), 8),
      ...sh(phrase(def.seed * 5 + 3 + (sec === 'A2' ? pass * 17 + 9 : 0), 2, 4, false), 16), ...sh(phrase(def.seed, 1, 0, false).concat(sh(phrase(def.seed * 3 + 2, 1, 7, true), 4)), 24)];
  } else if (sec === 'B') {
    const sd = def.seed * 13 + 5 + pass * 101;
    mel = [...phrase(sd, 2, 0, false), ...sh(phrase(sd + 1, 2, 2, false), 8), ...sh(phrase(sd + 2, 2, 4, false), 16), ...sh(phrase(sd + 3, 1, 6, false).concat(sh(phrase(sd + 4, 1, 7, true), 4)), 24)];
  } else if (sec === 'break') { // sparse: only the long, strong notes of the signature phrase
    mel = phrase(def.seed, 8, 0, true).filter(([b, d]) => b % 2 === 0 && d >= 1).map(([b, d, g]) => [b, Math.max(d, 2), g]);
  }
  const hum = () => 0.9 + r() * 0.15;
  for (const [b, d, g] of mel) ev.push([b, d, degToMidi(def.root + (def.leadShift || 0), g - 7), def.lead, def.leadVel * lvl * (b % 4 === 0 ? 1 : 0.82) * hum()]);

  for (let i = 0; i < bars; i++) {
    const bar = bar0 + i, cd = def.chords[bar], B0 = i * 4;
    const bassRoot = degToMidi(def.root - 24, cd);
    if (def.pad) for (const d of chordTones(bar)) ev.push([B0, 4, degToMidi(def.root - 12, d), 'pad', def.pad * (sec === 'break' || sec === 'intro' ? 1.3 : 1)]);
    // bass (whole notes in the quiet sections)
    const bv = def.bassVel * lvl;
    if (sec === 'intro' || sec === 'break') { if (sec === 'break' || i >= 2) ev.push([B0, 4, bassRoot, 'bass', bv * 0.8]); }
    else if (def.bass === 'halves') { ev.push([B0, 2, bassRoot, 'bass', bv]); ev.push([B0 + 2, 2, degToMidi(def.root - 24, cd + 4), 'bass', bv * 0.8]); }
    else if (def.bass === 'walking') { [0, 2, 4, 5].forEach((d, k) => ev.push([B0 + k, 1, degToMidi(def.root - 24, cd + d), 'bass', bv * (k ? 0.8 : 1)])); }
    else if (def.bass === 'eighths') { for (let k = 0; k < 8; k++) ev.push([B0 + k / 2, 0.5, bassRoot + (k === 6 ? 7 : 0), 'bass', bv * (k % 2 ? 0.7 : 1)]); }
    else if (def.bass === 'bossa') { const f5 = degToMidi(def.root - 24, cd + 4); ev.push([B0, 1.5, bassRoot, 'bass', bv]); ev.push([B0 + 1.5, 0.5, f5, 'bass', bv * 0.7]); ev.push([B0 + 2, 1.5, f5, 'bass', bv * 0.85]); ev.push([B0 + 3.5, 0.5, bassRoot, 'bass', bv * 0.7]); }
    // arpeggio: intro, B, breakdown (half speed)
    const arp = def.arp || (sec === 'intro' || sec === 'break' ? { inst: def.lead, vel: def.leadVel * 0.3, step: 1, oct: 0 } : null);
    if (arp && (sec === 'intro' || sec === 'B' || sec === 'break' || sec === 'A2')) {
      const ct = chordTones(bar), step = arp.step * (sec === 'break' || sec === 'A2' ? 2 : 1), n = Math.round(4 / step);
      for (let k = 0; k < n; k++) ev.push([B0 + k * step, step, degToMidi(def.root + 12 * arp.oct, ct[(k + (i % 2)) % ct.length]), arp.inst, arp.vel * (sec === 'B' ? 1 : 0.8) * hum()]);
    }
    if (def.comp && (sec === 'B' || sec === 'A2' || (sec === 'A' && i % 2 === 1))) for (const bt of def.comp.beats) for (const d of chordTones(bar).slice(0, 3)) ev.push([B0 + bt, 0.5, degToMidi(def.root - 12, d), def.comp.inst, def.comp.vel * lvl]);
    // counter-melody in B: a high chord tone answering on beat 3
    if (sec === 'B') { const ct = chordTones(bar); const cinst = def.counter ? def.counter.inst : def.arp ? def.arp.inst : def.lead; ev.push([B0 + 2.5, 1, degToMidi(def.root + 12, ct[(i + pass) % ct.length] + 2), cinst, (def.counter ? def.counter.vel : 0.04) * hum()]); }
    if (def.drums && sec !== 'intro' && sec !== 'break') for (const [k, pat] of Object.entries(def.drums)) {
      if (k === 'vel') continue;
      if (sec !== 'B' && !LIGHT_DRUMS.has(k) && !(sec === 'A2' && k === 'kick')) continue;
      const fill = sec === 'B' && i === bars - 1 && !LIGHT_DRUMS.has(k) && k !== 'kick';
      for (let s = 0; s < 16; s++) if (pat[s] === 'x' || (fill && s >= 8 && s % 2 === 0 && r() < 0.8)) ev.push([B0 + s / 4, 0.25, 0, k, def.drums.vel[k] * (fill && s >= 8 ? 0.6 + s / 40 : 1) * hum()]);
    }
    if (def.drums && sec === 'break' && def.drums.kick && i % 2 === 0) ev.push([B0, 0.25, 0, 'kick', def.drums.vel.kick * 0.5]);
  }
  ev.sort((a, b) => a[0] - b[0]);
  return { ev, beats: bars * 4 };
}

// ---- player ----
export class MusicPlayer {
  constructor(ctx, dest) { this.c = ctx; this.dest = dest; this.cur = null; this.timer = null; }
  play(name) {
    const tn = resolveTrack(name);
    if (this.cur && this.cur.name === tn) return;
    this.stop();
    if (!tn) return;
    const c = this.c, def = TRACKS[tn];
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.linearRampToValueAtTime(1, c.currentTime + 1.2); g.connect(this.dest);
    const sg = c.createGain(); sg.gain.setValueAtTime(SECTION_GAIN.intro, c.currentTime); sg.connect(g); // section dynamics bus
    const spb = 60 / def.bpm;
    const first = compose(def, 0);
    this.cur = { name: tn, def, g, sg, spb, start: c.currentTime + 0.1, loop: 0, ev: first.ev, beats: first.beats, i: 0 };
    this.timer = setInterval(() => this.tick(), 60);
    this.tick();
  }
  get section() { return this.cur ? sectionOf(this.cur.loop) : null; }
  stop() {
    if (!this.cur) return;
    const c = this.c, g = this.cur.g;
    try { g.gain.cancelScheduledValues(c.currentTime); g.gain.setValueAtTime(g.gain.value, c.currentTime); g.gain.linearRampToValueAtTime(0.0001, c.currentTime + 0.6); } catch { }
    setTimeout(() => { try { g.disconnect(); } catch { } }, 1500);
    clearInterval(this.timer); this.timer = null; this.cur = null;
  }
  tick() {
    const s = this.cur; if (!s) return;
    const c = this.c, horizon = c.currentTime + 0.3;
    // if the context stalled (tab hidden), skip ahead rather than bursting notes
    if (s.start + (s.ev[s.i]?.[0] ?? s.beats) * s.spb < c.currentTime - 0.5) { s.start = c.currentTime + 0.05; s.i = 0; }
    let guard = 0;
    while (guard++ < 400) {
      if (s.i >= s.ev.length) {
        s.loop++; s.start += s.beats * s.spb; const nx = compose(s.def, s.loop); s.ev = nx.ev; s.beats = nx.beats; s.i = 0;
        const sec = sectionOf(s.loop), at = Math.max(c.currentTime, s.start - 0.15);
        try { s.sg.gain.setTargetAtTime(SECTION_GAIN[sec], at, sec === 'break' ? 0.35 : 0.2); } catch { }
      }
      const [beat, dur, midi, inst, vel] = s.ev[s.i];
      let b = beat; if (s.def.swing && (beat * 2) % 2 === 1) b += s.def.swing; // swing off-beat eighths
      const t = s.start + b * s.spb;
      if (t > horizon) break;
      if (t >= c.currentTime - 0.02) { try { INST[inst](c, s.sg, Math.max(t, c.currentTime), midi, dur * s.spb, vel); } catch { } }
      s.i++;
    }
  }
}
export { compose as _compose, INST as _INST, TRACKS as _TRACKS }; // for tests / debug
