// Sound effects. All synthesized (original, pure WebAudio) except dog barks / yips, which use CC0
// recordings via voice.js when they are loaded (synthesis fallback otherwise).
// Each entry: (c, out, t, o) => void. c = AudioContext (or OfflineAudioContext), out = destination node,
// t = start time, o = options ({ size, vol, pitch, count, ... }). Kept context-agnostic so tests can
// render them offline.

import { bark, yip, whine, whimper, growl, growlPlay, howl, yawn, sniff, huff, sneeze, pant, snore } from './voice.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, k) => a + (b - a) * k;
const pick = a => a[Math.floor(Math.random() * a.length)];

const noiseCache = new WeakMap();
function noiseBuffer(c) {
  let b = noiseCache.get(c);
  if (!b) {
    const len = Math.floor(c.sampleRate * 2);
    b = c.createBuffer(1, len, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(c, b);
  }
  return b;
}
function noise(c, t, dur) {
  const s = c.createBufferSource();
  s.buffer = noiseBuffer(c); s.loop = true;
  s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  return s;
}
function osc(c, type, f, t, dur) {
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  o.start(t); o.stop(t + dur + 0.05);
  return o;
}
function gain(c, v = 1) { const g = c.createGain(); g.gain.value = v; return g; }
function filt(c, type, f, q = 1) { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
// Attack / decay envelope on a GainNode (exponential tail, never reaches 0 exactly).
function env(g, t, a, peak, d, hold = 0) {
  const p = g.gain;
  p.setValueAtTime(0.0001, t);
  p.linearRampToValueAtTime(peak, t + a);
  if (hold) p.setValueAtTime(peak, t + a + hold);
  p.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
}
// Bell-ish tone: sine + soft inharmonic partial.
function bell(c, out, t, f, v, d = 0.6, type = 'sine') {
  const g = gain(c, 0); env(g, t, 0.004, v, d); g.connect(out);
  osc(c, type, f, t, d).connect(g);
  const g2 = gain(c, 0); env(g2, t, 0.002, v * 0.3, d * 0.4); g2.connect(out);
  osc(c, 'sine', f * 2.76, t, d * 0.4).connect(g2);
}
function blip(c, out, t, f0, f1, dur, v, type = 'sine') {
  const o = osc(c, type, f0, t, dur); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = gain(c, 0); env(g, t, 0.003, v, dur); o.connect(g).connect(out);
}
function noiseBurst(c, out, t, dur, v, type, f, q = 1, a = 0.003) {
  const n = noise(c, t, dur + a); const fl = filt(c, type, f, q); const g = gain(c, 0);
  env(g, t, a, v, dur); n.connect(fl).connect(g).connect(out);
  return fl;
}

function lick(c, out, t, o) {
  const v = 0.3 * (o.vol ?? 1), n = o.count || 2;
  for (let i = 0; i < n; i++) {
    const tt = t + i * rnd(0.12, 0.16);
    const fl = noiseBurst(c, out, tt, 0.09, v, 'bandpass', 3200, 3, 0.01);
    fl.frequency.setValueAtTime(3600, tt); fl.frequency.exponentialRampToValueAtTime(900, tt + 0.09);
    blip(c, out, tt + 0.05, 500, 1400, 0.04, v * 0.35);
  }
}

function eat(c, out, t, o) {
  const v = 0.32 * (o.vol ?? 1), n = o.count || 5;
  let tt = t;
  for (let i = 0; i < n; i++) {
    noiseBurst(c, out, tt, rnd(0.03, 0.06), v * rnd(0.7, 1), 'highpass', rnd(1400, 2600), 0.8, 0.001);
    noiseBurst(c, out, tt, 0.04, v * 0.5, 'lowpass', 500, 1, 0.001);
    if (Math.random() < 0.6) noiseBurst(c, out, tt + 0.02, 0.025, v * 0.5, 'bandpass', rnd(3000, 5000), 2, 0.001);
    tt += rnd(0.09, 0.15);
  }
}

function drink(c, out, t, o) {
  const v = 0.3 * (o.vol ?? 1), n = o.count || 4;
  for (let i = 0; i < n; i++) {
    const tt = t + i * rnd(0.17, 0.21), f = rnd(260, 340);
    blip(c, out, tt, f, f * 4.2, 0.05, v);
    noiseBurst(c, out, tt + 0.01, 0.05, v * 0.25, 'bandpass', 2500, 2, 0.005);
  }
}

function squeak(c, out, t, o) {
  const v = 0.22 * (o.vol ?? 1), f = 1300 * (o.pitch || 1) * rnd(0.92, 1.08), d = rnd(0.16, 0.24);
  const o1 = osc(c, 'square', f, t, d);
  o1.frequency.setValueAtTime(f * 0.85, t); o1.frequency.linearRampToValueAtTime(f * 1.35, t + d * 0.4); o1.frequency.linearRampToValueAtTime(f * 1.1, t + d);
  const vib = osc(c, 'sine', 32, t, d), vg = gain(c, f * 0.04); vib.connect(vg).connect(o1.frequency);
  const bp = filt(c, 'bandpass', f * 1.5, 2); const g = gain(c, 0); env(g, t, 0.01, v, d, d * 0.4);
  o1.connect(bp).connect(g).connect(out);
}

const PENTA = [0, 2, 4, 7, 9];
function sparkle(c, out, t, o) {
  const v = 0.11 * (o.vol ?? 1), n = o.count || 6;
  for (let i = 0; i < n; i++) {
    const semi = PENTA[Math.floor(Math.random() * 5)] + 12 * Math.floor(rnd(0, 2));
    bell(c, out, t + i * rnd(0.035, 0.06), 1760 * Math.pow(2, semi / 12), v * rnd(0.6, 1), 0.35);
  }
}

function coin(c, out, t, o) {
  const v = 0.14 * (o.vol ?? 1);
  bell(c, out, t, 1568, v, 0.12, 'triangle');
  bell(c, out, t + 0.07, 2349, v, 0.45, 'triangle');
  bell(c, out, t + 0.07, 3136, v * 0.3, 0.3);
}

function success(c, out, t, o) {
  const v = 0.13 * (o.vol ?? 1);
  const notes = [0, 4, 7, 12, 16];
  notes.forEach((s, i) => bell(c, out, t + i * 0.085, 784 * Math.pow(2, s / 12), v * (i === notes.length - 1 ? 1.2 : 1), i === notes.length - 1 ? 0.9 : 0.35, 'triangle'));
  sparkle(c, out, t + 0.4, { count: 5, vol: 0.7 * (o.vol ?? 1) });
}

function fail(c, out, t, o) {
  const v = 0.14 * (o.vol ?? 1);
  [[523, 0], [440, 0.16]].forEach(([f, dt]) => {
    const oo = osc(c, 'triangle', f, t + dt, 0.3); oo.frequency.linearRampToValueAtTime(f * 0.94, t + dt + 0.3);
    const g = gain(c, 0); env(g, t + dt, 0.01, v, 0.3); oo.connect(filt(c, 'lowpass', 1400)).connect(g).connect(out);
  });
}

function whistle(c, out, t, o) {
  const v = 0.12 * (o.vol ?? 1);
  const seg = (t0, f0, f1, d) => {
    const oo = osc(c, 'sine', f0, t0, d); oo.frequency.setValueAtTime(f0, t0); oo.frequency.exponentialRampToValueAtTime(f1, t0 + d * 0.8);
    const vib = osc(c, 'sine', 6, t0, d), vg = gain(c, 18); vib.connect(vg).connect(oo.frequency);
    const g = gain(c, 0); env(g, t0, 0.04, v, d * 0.5, d * 0.45); oo.connect(g).connect(out);
    const n = noise(c, t0, d), ng = gain(c, 0); env(ng, t0, 0.04, v * 0.12, d * 0.5, d * 0.45); n.connect(filt(c, 'bandpass', f1, 8)).connect(ng).connect(out);
  };
  seg(t, 1500, 2300, 0.22); seg(t + 0.26, 2300, 1700, 0.3);
}

function splash(c, out, t, o) {
  const v = 0.3 * (o.vol ?? 1);
  const fl = noiseBurst(c, out, t, 0.5, v, 'lowpass', 4000, 0.7, 0.01);
  fl.frequency.setValueAtTime(5000, t); fl.frequency.exponentialRampToValueAtTime(500, t + 0.5);
  for (let i = 0; i < 6; i++) { const f = rnd(500, 1100); blip(c, out, t + 0.05 + i * rnd(0.04, 0.08), f, f * 2.2, 0.05, v * 0.35); }
}

function brush(c, out, t, o) {
  const v = 0.3 * (o.vol ?? 1);
  const fl = noiseBurst(c, out, t, 0.22, v, 'bandpass', 2000, 1.5, 0.06);
  fl.frequency.setValueAtTime(1600, t); fl.frequency.linearRampToValueAtTime(4200, t + 0.22);
}

function step(c, out, t, o) {
  const v = 0.18 * (o.vol ?? 1);
  noiseBurst(c, out, t, 0.06, v, 'lowpass', rnd(500, 800), 1, 0.002);
  blip(c, out, t, 140, 70, 0.06, v * 0.6);
}

function pop(c, out, t, o) { blip(c, out, t, 900 * (o.pitch || 1), 220, 0.075, 0.3 * (o.vol ?? 1)); }

// UI tap: a soft wooden "tok" + bright pluck. (+6 dB and a little longer than before so it reads on phone speakers.)
function tap(c, out, t, o) {
  const v = 0.26 * (o.vol ?? 1), f = 880 * (o.pitch || 1);
  blip(c, out, t, f, f * 1.5, 0.075, v, 'sine');
  blip(c, out, t, f * 2, f * 2.4, 0.04, v * 0.25, 'triangle');
  blip(c, out, t, f * 0.5, f * 0.42, 0.05, v * 0.35, 'sine'); // body so small speakers still hear it
}





function heart(c, out, t, o) { const v = 0.1 * (o.vol ?? 1); bell(c, out, t, 1047, v, 0.4); bell(c, out, t + 0.09, 1319, v, 0.6); }

function whoosh(c, out, t, o) {
  const v = 0.4 * (o.vol ?? 1), d = o.dur || 0.32;
  const fl = noiseBurst(c, out, t, d, v, 'bandpass', 600, 2, d * 0.45);
  fl.frequency.setValueAtTime(400, t); fl.frequency.exponentialRampToValueAtTime(2800, t + d);
}

function thud(c, out, t, o) { const v = 0.3 * (o.vol ?? 1); blip(c, out, t, 160, 50, 0.14, v); noiseBurst(c, out, t, 0.05, v * 0.4, 'lowpass', 900); }

function bubble(c, out, t, o) {
  const v = 0.16 * (o.vol ?? 1), n = o.count || 3;
  for (let i = 0; i < n; i++) { const f = rnd(400, 900); blip(c, out, t + i * rnd(0.05, 0.11), f, f * 2.6, 0.06, v); }
}

function open(c, out, t, o) { const v = 0.12 * (o.vol ?? 1); blip(c, out, t, 420, 880, 0.09, v, 'triangle'); bell(c, out, t + 0.06, 1320, v * 0.6, 0.25); }
// UI ticks / close / hop sit ~5 dB hotter than before so they read on a phone speaker over the music.
function close(c, out, t, o) { blip(c, out, t, 760, 380, 0.08, 0.18 * (o.vol ?? 1), 'triangle'); blip(c, out, t + 0.03, 520, 300, 0.06, 0.07 * (o.vol ?? 1), 'sine'); }
function toggle(c, out, t, o) { blip(c, out, t, 660, 990, 0.055, 0.2 * (o.vol ?? 1), 'triangle'); blip(c, out, t + 0.045, 990, 1320, 0.05, 0.12 * (o.vol ?? 1), 'sine'); }
function tick(c, out, t, o) { blip(c, out, t, 1800, 1500, 0.03, 0.29 * (o.vol ?? 1), 'triangle'); }
function camera(c, out, t, o) {
  const v = 0.25 * (o.vol ?? 1);
  noiseBurst(c, out, t, 0.03, v, 'highpass', 2500, 1, 0.001);
  noiseBurst(c, out, t + 0.07, 0.05, v * 0.7, 'bandpass', 1800, 2, 0.001);
}
function doorbell(c, out, t, o) { const v = 0.14 * (o.vol ?? 1); bell(c, out, t, 1319, v, 0.8); bell(c, out, t + 0.32, 1047, v, 1.1); }
function mail(c, out, t, o) { const v = 0.12 * (o.vol ?? 1); bell(c, out, t, 1175, v, 0.3, 'triangle'); bell(c, out, t + 0.1, 1568, v, 0.5, 'triangle'); }
function buzz(c, out, t, o) {
  const v = 0.08 * (o.vol ?? 1); const oo = osc(c, 'square', 160, t, 0.2); const g = gain(c, 0); env(g, t, 0.01, v, 0.2, 0.05);
  oo.connect(filt(c, 'lowpass', 900)).connect(g).connect(out);
}
function levelup(c, out, t, o) {
  const v = 0.12 * (o.vol ?? 1);
  [0, 4, 7, 11, 12, 16, 19, 24].forEach((s, i) => bell(c, out, t + i * 0.06, 523 * Math.pow(2, s / 12), v, i === 7 ? 1.1 : 0.3, 'triangle'));
  sparkle(c, out, t + 0.5, { count: 8, vol: o.vol });
}
function cheer(c, out, t, o) { // crowd applause: dense claps that swell and fade, plus a few happy "woo"s and whistles
  const v = 0.26 * (o.vol ?? 1), d = o.dur || 2.2, n = Math.round(d * 70);
  for (let i = 0; i < n; i++) {
    const k = Math.random(), tt = t + k * d, sw = Math.min(1, k * 5) * (1 - Math.pow(k, 2) * 0.8);
    const f = rnd(900, 3200);
    noiseBurst(c, out, tt, rnd(0.012, 0.03), v * rnd(0.35, 1) * sw, 'bandpass', f, rnd(0.8, 2), 0.001);
    if (Math.random() < 0.35) noiseBurst(c, out, tt, 0.04, v * 0.35 * sw, 'lowpass', 700, 0.8, 0.001); // palm body
  }
  // crowd bed: soft filtered noise swell
  const bed = noise(c, t, d), bg = gain(c, 0), bf = filt(c, 'bandpass', 1500, 0.5);
  bg.gain.setValueAtTime(0.0001, t); bg.gain.linearRampToValueAtTime(v * 0.35, t + 0.25); bg.gain.setTargetAtTime(0.0001, t + d * 0.55, d * 0.18);
  bed.connect(bf).connect(bg).connect(out);
  for (let i = 0; i < 3; i++) { // "woo!" voices and a whistle
    const tt = t + rnd(0.1, d * 0.5), f = rnd(330, 520), oo = osc(c, 'triangle', f, tt, 0.4);
    oo.frequency.setValueAtTime(f * 0.8, tt); oo.frequency.linearRampToValueAtTime(f * 1.35, tt + 0.18); oo.frequency.linearRampToValueAtTime(f * 1.2, tt + 0.4);
    const g = gain(c, 0); env(g, tt, 0.06, v * 0.16, 0.34); oo.connect(filt(c, 'bandpass', f * 2.4, 1.5)).connect(g).connect(out);
  }
  if (Math.random() < 0.7) whistle(c, out, t + rnd(0.2, 0.6), { vol: 0.6 * (o.vol ?? 1) });
}
function hop(c, out, t, o) { blip(c, out, t, 300 * (o.pitch || 1), 700 * (o.pitch || 1), 0.1, 0.24 * (o.vol ?? 1), 'triangle'); }
function rustle(c, out, t, o) { const v = 0.12 * (o.vol ?? 1); for (let i = 0; i < 4; i++) noiseBurst(c, out, t + i * 0.05, 0.05, v, 'highpass', 3000, 0.7, 0.01); }
function dig(c, out, t, o) { const v = 0.35 * (o.vol ?? 1); for (let i = 0; i < 4; i++) noiseBurst(c, out, t + i * 0.11, 0.07, v, 'bandpass', rnd(700, 1200), 1, 0.005); }
function unlock(c, out, t, o) { const v = 0.12 * (o.vol ?? 1); blip(c, out, t, 1200, 600, 0.05, v, 'square'); bell(c, out, t + 0.08, 1760, v, 0.6); }

export const SFX = {
  tap, bark, whimper, growlPlay, howl, yawn, huff, sneeze, yip, whine, pant, lick, eat, drink, squeak, sparkle, coin, success, fail, whistle, splash,
  brush, step, pop, growl, sniff, snore, heart, whoosh, thud, bubble, open, close, toggle, tick,
  camera, doorbell, mail, buzz, levelup, cheer, hop, tug: growlPlay, rustle, dig, unlock,
};
// Aliases so other pieces can use natural names.
Object.assign(SFX, { woof: bark, click: tap, chime: heart, throw: whoosh, shampoo: bubble, wash: splash, crunch: eat, lap: drink, buy: coin, win: success, lose: fail, photo: camera, arrive: doorbell, letter: mail, wrong: buzz, error: buzz, jump: hop, land: thud, playgrowl: growlPlay, happy: whimper, achoo: sneeze, snort: huff, applause: cheer });
