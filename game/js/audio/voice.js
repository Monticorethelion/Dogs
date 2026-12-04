// Dog vocal synthesis (original, pure WebAudio; no recordings: no CC0 dog recording could be verified).
// A source-filter model of a dog's voice, layered with generated "sampled" noise to avoid an electronic feel:
//   glottal pulse source (band-limited PeriodicWave with a natural spectral tilt, jittered pitch
//   contour, optional sub-harmonic for rough big-dog voices) + pitch-synchronous breath noise
//   -> moving formant bank (the mouth opening and closing) -> amplitude envelope,
//   framed by a noisy breath onset and an exhaled tail. Extra organic layers (generated once per context
//   into buffers): turbulent pink breath, random jitter/shimmer wobble on pitch and loudness, throat-catch
//   impulses at bark onsets, a wet mouth release, and a nasal anti-formant notch.
// Identity: voiceOf({ size, voice }) gives a stable pitch / timbre per dog (voice = dog id seed),
// so every dog keeps "its" voice; each call still varies slightly so repeats never sound copied.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const rnd = (a, b) => a + Math.random() * (b - a);

function hash(str) { let h = 2166136261; str = String(str); for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// Stable voice parameters for a dog. size 0 (tiny) .. 1 (big). voice: any seed (dog id).
const voiceCache = new Map();
export function voiceOf(o = {}) {
  const s = clamp(o.size ?? 0.5, 0, 1);
  const key = (o.voice ?? 'default') + '|' + s.toFixed(2);
  let v = voiceCache.get(key);
  if (v) return v;
  const r = rng(hash(o.voice ?? 'default'));
  v = {
    size: s,
    f0: lerp(780, 150, Math.pow(s, 0.75)) * lerp(0.86, 1.14, r()),   // fundamental
    formK: lerp(0.92, 1.09, r()) * lerp(1.25, 0.8, s),               // vocal tract length
    rough: clamp(lerp(0.04, 0.5, s) + lerp(-0.08, 0.14, r()), 0, 0.8), // sub-harmonic / growl
    breath: lerp(0.18, 0.42, r()),                                   // breathiness
    tilt: lerp(1.25, 1.75, s) + lerp(-0.12, 0.12, r()),              // spectral tilt (dark vs bright)
    nasal: lerp(0.15, 0.5, r()),
  };
  if (voiceCache.size > 200) voiceCache.clear();
  voiceCache.set(key, v);
  return v;
}

// ---- primitives ----
const noiseCache = new WeakMap();
function noiseBuffer(c) {
  let b = noiseCache.get(c);
  if (!b) {
    const len = Math.floor(c.sampleRate * 2); b = c.createBuffer(1, len, c.sampleRate);
    const d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(c, b);
  }
  return b;
}
function noise(c, t, dur) { const s = c.createBufferSource(); s.buffer = noiseBuffer(c); s.loop = true; s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05); return s; }

// Sampled-noise layers (generated once per context, then played like recordings):
//  - breath: pink-ish turbulent noise with a ragged, fluttering envelope (real airflow is never steady)
//  - wobble: smooth band-limited random signal (~3..40 Hz) used for pitch jitter and amplitude shimmer
//  - catch: a few short throat "catch" impulses (glottal onset clicks + a puff), each a little different
const layerCache = new WeakMap();
function layers(c) {
  let L = layerCache.get(c); if (L) return L;
  const sr = c.sampleRate;
  const mk = (secs, fill) => { const b = c.createBuffer(1, Math.floor(sr * secs), sr); fill(b.getChannelData(0), sr); return b; };
  const breathB = mk(2.5, (d) => {
    let b0 = 0, b1 = 0, b2 = 0, env = 1, tgt = 1;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; // pink-ish
      if (i % 220 === 0) tgt = 0.55 + Math.random() * 0.9;                                          // turbulence flutter
      env += (tgt - env) * 0.004;
      d[i] = (b0 + b1 + b2 + w * 0.18) * 0.22 * env;
    }
  });
  const wobbleB = mk(4, (d, r) => { // sum of slow random-phase sines + smoothed noise, normalised to about +-1
    const parts = Array.from({ length: 6 }, () => ({ f: 3 + Math.random() * 30, p: Math.random() * 6.28, a: Math.random() }));
    let lp = 0;
    for (let i = 0; i < d.length; i++) {
      const tt = i / r; let v = 0; for (const q of parts) v += Math.sin(6.283 * q.f * tt + q.p) * q.a;
      lp += ((Math.random() * 2 - 1) - lp) * 0.02;
      d[i] = v / 3 * 0.7 + lp * 1.2;
    }
  });
  const catches = Array.from({ length: 4 }, () => mk(0.05, (d, r) => {
    const n = 2 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) { // glottal clicks: tiny decaying pulses a few ms apart
      const at = Math.floor(r * (0.001 + k * (0.004 + Math.random() * 0.004))), a = (k ? 0.55 : 1) * (0.7 + Math.random() * 0.3);
      for (let i = 0; i < r * 0.006 && at + i < d.length; i++) d[at + i] += a * Math.exp(-i / (r * 0.0011)) * (i % 2 ? -1 : 1) * (0.6 + Math.random() * 0.4);
    }
    for (let i = 0; i < d.length; i++) d[i] += (Math.random() * 2 - 1) * 0.35 * Math.exp(-i / (r * 0.012)); // puff of air
  }));
  L = { breathB, wobbleB, catches };
  layerCache.set(c, L);
  return L;
}
function play(c, buf, t, dur, { loop = false, rate = 1, offset } = {}) {
  const s = c.createBufferSource(); s.buffer = buf; s.loop = loop; s.playbackRate.value = rate;
  s.start(t, offset ?? (loop ? Math.random() * Math.max(0, buf.duration - 0.2) : 0)); if (dur != null) s.stop(t + dur + 0.05);
  return s;
}
function gain(c, v = 1) { const g = c.createGain(); g.gain.value = v; return g; }
function filt(c, type, f, q = 1) { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }

// Glottal pulse wave: harmonics fall off as 1/n^tilt with a gentle notch pattern (open quotient),
// which sounds like a throat rather than a buzzy sawtooth.
const waveCache = new WeakMap();
function glottalWave(c, tilt) {
  let m = waveCache.get(c); if (!m) { m = new Map(); waveCache.set(c, m); }
  const k = Math.round(tilt * 10) / 10;
  let w = m.get(k);
  if (!w) {
    const N = 48, re = new Float32Array(N), im = new Float32Array(N), oq = 0.62;
    for (let n = 1; n < N; n++) {
      const env = Math.abs(Math.sin(Math.PI * n * oq) / (Math.PI * n * oq)) * 0.6 + 0.4; // open-quotient ripple
      im[n] = env / Math.pow(n, k); re[n] = (env / Math.pow(n, k)) * 0.35 * (n % 2 ? 1 : -1);
    }
    w = c.createPeriodicWave(re, im, { disableNormalization: false });
    m.set(k, w);
  }
  return w;
}

// Pitch contour curve (multipliers over 0..1) with natural jitter.
function curve(shape, n, jit) {
  const a = new Float32Array(n);
  let drift = 0;
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1); drift += (Math.random() - 0.5) * jit; drift *= 0.7;
    a[i] = Math.max(0.2, shape(k) * (1 + drift));
  }
  return a;
}
const seg = (pts) => k => { // piecewise-linear [[k, v], ...]
  for (let i = 1; i < pts.length; i++) if (k <= pts[i][0]) { const [k0, v0] = pts[i - 1], [k1, v1] = pts[i]; return v0 + (v1 - v0) * (k - k0) / (k1 - k0 || 1); }
  return pts[pts.length - 1][1];
};
export const CONTOURS = {
  woof: seg([[0, 0.78], [0.22, 1.12], [0.5, 1.0], [1, 0.66]]),
  arf: seg([[0, 0.88], [0.38, 1.3], [0.7, 1.15], [1, 0.9]]),
  ruff: seg([[0, 1.08], [0.15, 1.12], [1, 0.62]]),
  yip: seg([[0, 0.95], [0.3, 1.45], [0.6, 1.3], [1, 1.02]]),
  flat: seg([[0, 1], [1, 0.92]]),
};

// One voiced vocalisation. p: { f0, dur, contour (fn or name), v, open (mouth-open amount 0..1),
// rough, breath, formK, tilt, onset (breath before), tail (exhale after), vib, am }
export function vocal(c, out, t, p) {
  const dur = p.dur, f0 = p.f0;
  const v = (p.v ?? 0.5) * clamp(Math.sqrt(260 / f0), 0.5, 1.1); // small high voices resonate louder: even out
  const shape = typeof p.contour === 'function' ? p.contour : (CONTOURS[p.contour] || CONTOURS.woof);
  const n = Math.max(8, Math.round(dur * 60));
  const fc = curve(shape, n, p.jitter ?? 0.05);
  for (let i = 0; i < n; i++) fc[i] *= f0;

  // source
  const L = layers(c);
  const src = gain(c, 1);
  const o = c.createOscillator(); o.setPeriodicWave(glottalWave(c, p.tilt ?? 1.5));
  o.frequency.setValueCurveAtTime(fc, t, dur); o.start(t); o.stop(t + dur + 0.05);
  o.connect(src);
  // organic instability: random pitch jitter and amplitude shimmer from a sampled wobble signal
  const jit = p.jitter ?? 0.05, wob = play(c, L.wobbleB, t, dur, { loop: true, rate: rnd(0.8, 1.3) });
  wob.connect(gain(c, f0 * (0.012 + jit * 0.12))).connect(o.frequency);
  wob.connect(gain(c, 0.16 + jit * 0.6)).connect(src.gain);
  if (p.vib) { const l = c.createOscillator(); l.frequency.value = p.vib.rate; const lg = gain(c, p.vib.depth * f0); l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + dur + 0.05); }
  const rough = p.rough ?? 0.2;
  if (rough > 0.05) { // sub-harmonic: period doubling = gravelly, chesty voice
    const sub = c.createOscillator(); sub.setPeriodicWave(glottalWave(c, (p.tilt ?? 1.5) + 0.3));
    const sc = fc.map(f => f * 0.5); sub.frequency.setValueCurveAtTime(sc, t, dur); sub.start(t); sub.stop(t + dur + 0.05);
    wob.connect(gain(c, f0 * 0.02)).connect(sub.frequency);
    sub.connect(gain(c, rough * 0.55)).connect(src);
  }
  // pitch-synchronous breath noise (noise gated by a pulse at f0)
  const br = p.breath ?? 0.3;
  const nz = noise(c, t, dur); const ng = gain(c, 0);
  const gate = c.createOscillator(); gate.type = 'square'; gate.frequency.setValueCurveAtTime(fc, t, dur); gate.start(t); gate.stop(t + dur + 0.05);
  gate.connect(gain(c, br * 0.5)).connect(ng.gain); ng.gain.value = br * 0.6;
  nz.connect(filt(c, 'highpass', 700, 0.6)).connect(ng).connect(src);
  // tremolo / growl flutter
  let body = src;
  if (p.am) { const amg = gain(c, 1 - p.am.depth * 0.5); const l = c.createOscillator(); l.type = 'triangle'; l.frequency.value = p.am.rate; l.connect(gain(c, p.am.depth * 0.5)).connect(amg.gain); l.start(t); l.stop(t + dur + 0.05); src.connect(amg); body = amg; }

  // formant bank: F1 tracks mouth opening ("w-AH-f"), F2/F3 shift a little with it
  const fk = p.formK ?? 1, open = p.open ?? 1;
  const F = [[640 * fk, 5, 1.0, 0.5], [1450 * fk, 7, 0.55, 0.25], [2700 * fk, 9, 0.22, 0.1], [3900 * fk, 10, 0.08, 0.05]];
  const vg = gain(c, 0); const lp = filt(c, 'lowpass', 5200 * Math.min(1.3, fk), 0.6);
  // nasal anti-formant: a notch around 1 kHz takes the buzzy "synth" edge off the middle of the voice
  const notch = filt(c, 'peaking', 1050 * fk * rnd(0.94, 1.06), 2.2); notch.gain.value = -5 - 9 * (p.nasal ?? 0.3);
  vg.connect(notch).connect(lp).connect(out);
  const mouth = p.mouth || seg([[0, 0.45], [0.25, 1], [0.6, 0.85], [1, 0.4]]);
  F.forEach(([f, q, a, sw]) => {
    const bp = filt(c, 'bandpass', f, q);
    const fcv = new Float32Array(12); for (let i = 0; i < 12; i++) fcv[i] = f * (1 - sw + sw * mouth(i / 11) * open + sw * (1 - open) * 0.5);
    bp.frequency.setValueCurveAtTime(fcv, t, dur);
    body.connect(bp).connect(gain(c, a * 3)).connect(vg);
  });
  body.connect(filt(c, 'lowpass', 500 * fk, 0.7)).connect(gain(c, 0.55 + (p.nasal ?? 0.3) * 0.5)).connect(vg); // chest / nasal body

  // amplitude envelope
  const g = vg.gain, att = p.attack ?? Math.min(0.025, dur * 0.12);
  g.setValueAtTime(0.0001, t); g.linearRampToValueAtTime(v, t + att);
  if (p.sustain) { g.setValueAtTime(v * 0.9, t + dur * 0.7); g.linearRampToValueAtTime(0.0001, t + dur); }
  else { g.setTargetAtTime(v * 0.75, t + att, dur * 0.25); g.setTargetAtTime(0.0001, t + dur * 0.62, dur * 0.12); }

  // throat catch: a sampled glottal click + air puff, shaped by the same mouth (so it sounds like the voice)
  if (p.onset || p.catch) {
    const cb = play(c, L.catches[Math.floor(Math.random() * L.catches.length)], t - 0.004, null, { rate: rnd(0.85, 1.2) * clamp(Math.sqrt(f0 / 300), 0.7, 1.4) });
    const cg = gain(c, v * (p.catch ?? 0.9) * 2.2); cb.connect(cg);
    F.slice(0, 3).forEach(([f, q, a]) => cg.connect(filt(c, 'bandpass', f * 0.9, q * 0.6)).connect(gain(c, a)).connect(out));
    cg.connect(filt(c, 'highpass', 2500, 0.7)).connect(gain(c, 0.12)).connect(out); // a little dry snap
  }
  // wet mouth / jaw release at the end of short, open sounds (barks)
  if (p.onset && dur < 0.45 && Math.random() < 0.75) {
    const sm = play(c, L.catches[Math.floor(Math.random() * L.catches.length)], t + dur * rnd(0.8, 0.95), null, { rate: rnd(1.6, 2.4) });
    sm.connect(filt(c, 'bandpass', rnd(1800, 3200) * fk, 1.4)).connect(gain(c, v * 0.35)).connect(out);
  }
  // breath onset (the "h" before a bark) and exhaled tail
  if (p.onset) breath(c, out, t - p.onset * 0.6, p.onset, v * 0.35, 1800 * fk, 'up');
  if (p.tail) breath(c, out, t + dur * 0.75, p.tail, v * 0.22 * (0.6 + br), 1300 * fk, 'down');
}

// Filtered breath noise burst. dir: 'up' (inhale-ish brighten) | 'down' (exhale darken)
export function breath(c, out, t, dur, v, f, dir = 'down', q = 0.9) {
  const n = play(c, layers(c).breathB, t, dur, { loop: true, rate: rnd(0.85, 1.15) }); v *= 1.6; // pink buffer is quieter than white
  const bp = filt(c, 'bandpass', f, q); const g = gain(c, 0);
  bp.frequency.setValueAtTime(dir === 'up' ? f * 0.7 : f * 1.2, t); bp.frequency.exponentialRampToValueAtTime(dir === 'up' ? f * 1.3 : f * 0.6, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(bp).connect(g).connect(out);
}

// ---- vocalisations ----
const pick = a => a[Math.floor(Math.random() * a.length)];

export function bark(c, out, t, o) {
  const V = voiceOf(o), s = V.size;
  const count = o.count || (Math.random() < 0.3 ? 2 : 1);
  const variant = o.variant || pick(s < 0.3 ? ['yip', 'arf', 'arf'] : s > 0.7 ? ['woof', 'woof', 'ruff'] : ['woof', 'arf', 'ruff']);
  const vol = 0.5 * (o.vol ?? 1);
  let tt = t;
  for (let i = 0; i < count; i++) {
    const cont = i && variant === 'woof' ? 'ruff' : variant;
    const dur = lerp(0.17, 0.3, s) * rnd(0.88, 1.15) * (cont === 'yip' ? 0.8 : 1) * (i ? 0.92 : 1);
    vocal(c, out, tt, {
      f0: V.f0 * (o.pitch || 1) * rnd(0.95, 1.05) * (i ? 0.97 : 1), dur, contour: cont, v: vol * (i ? 0.86 : 1),
      rough: V.rough * rnd(0.85, 1.15), breath: V.breath, formK: V.formK * rnd(0.97, 1.03), tilt: V.tilt, nasal: V.nasal * 0.6,
      onset: rnd(0.025, 0.045), tail: lerp(0.07, 0.14, s), jitter: 0.06 + V.rough * 0.08,
    });
    tt += dur + lerp(0.1, 0.2, s) * rnd(0.8, 1.3);
  }
}

export function yip(c, out, t, o) {
  const V = voiceOf({ ...o, size: Math.min(0.3, o.size ?? 0.15) });
  vocal(c, out, t, { f0: V.f0 * 1.15 * rnd(0.95, 1.06), dur: rnd(0.12, 0.17), contour: 'yip', v: 0.42 * (o.vol ?? 1), rough: 0.02, breath: V.breath, formK: V.formK * 1.1, tilt: V.tilt - 0.15, onset: 0.02, tail: 0.05 });
}

export function whine(c, out, t, o) {
  const V = voiceOf(o), d = rnd(0.6, 0.9);
  vocal(c, out, t, {
    f0: V.f0 * 1.55 * rnd(0.95, 1.05), dur: d, contour: seg([[0, 0.9], [0.3, 1.18], [0.55, 1.08], [0.75, 1.14], [1, 0.78]]),
    v: 0.2 * (o.vol ?? 1), rough: 0, breath: V.breath * 1.3, formK: V.formK * 1.15, tilt: V.tilt + 0.1, open: 0.25, nasal: 0.9,
    vib: { rate: rnd(6, 8), depth: 0.02 }, attack: 0.08, sustain: true, jitter: 0.03,
  });
}

// Happy whimper: 2-3 short nasal rising "mm-hm!" glides.
export function whimper(c, out, t, o) {
  const V = voiceOf(o), n = o.count || (2 + (Math.random() < 0.5 ? 1 : 0));
  let tt = t;
  for (let i = 0; i < n; i++) {
    const d = rnd(0.13, 0.2);
    vocal(c, out, tt, { f0: V.f0 * 1.4 * (1 + i * 0.06) * rnd(0.96, 1.04), dur: d, contour: seg([[0, 0.85], [0.6, 1.2], [1, 1.1]]), v: 0.17 * (o.vol ?? 1),
      rough: 0, breath: V.breath, formK: V.formK * 1.1, tilt: V.tilt, open: 0.2, nasal: 1, attack: 0.03, jitter: 0.02 });
    tt += d + rnd(0.05, 0.09);
  }
}

export function growl(c, out, t, o) {
  const V = voiceOf({ ...o, size: o.size ?? 0.6 }), d = o.dur || rnd(0.6, 0.9);
  vocal(c, out, t, { f0: V.f0 * 0.48 * rnd(0.95, 1.05), dur: d, contour: seg([[0, 0.9], [0.3, 1.05], [0.8, 1], [1, 0.85]]), v: 0.3 * (o.vol ?? 1),
    rough: Math.max(0.6, V.rough + 0.4), breath: 0.55, formK: V.formK * 0.85, tilt: V.tilt + 0.2, open: 0.2, attack: 0.1, sustain: true,
    am: { rate: rnd(24, 34), depth: 0.7 }, jitter: 0.12 });
}

// Playful tug-of-war growl: pulsing, with little bark accents.
export function growlPlay(c, out, t, o) {
  const V = voiceOf(o), d = rnd(0.8, 1.1);
  vocal(c, out, t, { f0: V.f0 * 0.6, dur: d, contour: seg([[0, 0.9], [0.25, 1.1], [0.5, 0.95], [0.75, 1.12], [1, 0.9]]), v: 0.26 * (o.vol ?? 1),
    rough: Math.max(0.45, V.rough + 0.3), breath: 0.5, formK: V.formK, tilt: V.tilt, open: 0.35, attack: 0.05, sustain: true,
    am: { rate: rnd(20, 28), depth: 0.6 }, jitter: 0.14, mouth: seg([[0, 0.3], [0.3, 0.7], [0.5, 0.4], [0.8, 0.8], [1, 0.3]]) });
  if (Math.random() < 0.7) bark(c, out, t + d * rnd(0.55, 0.8), { ...o, count: 1, variant: 'ruff', vol: 0.5 * (o.vol ?? 1) });
}

export function howl(c, out, t, o) {
  const V = voiceOf(o), d = o.dur || rnd(1.6, 2.3);
  vocal(c, out, t, { f0: V.f0 * 1.05, dur: d, contour: seg([[0, 0.72], [0.18, 1.0], [0.3, 1.22], [0.75, 1.18], [1, 0.8]]), v: 0.24 * (o.vol ?? 1),
    rough: V.rough * 0.4, breath: V.breath * 0.6, formK: V.formK * 0.95, tilt: V.tilt - 0.1, open: 0.7, attack: 0.25, sustain: true,
    vib: { rate: 5.2, depth: 0.025 }, jitter: 0.02, mouth: seg([[0, 0.2], [0.3, 0.9], [0.8, 1], [1, 0.3]]), tail: 0.25 });
}

export function yawn(c, out, t, o) {
  const V = voiceOf(o), d = rnd(1.0, 1.3);
  breath(c, out, t, 0.45, 0.12 * (o.vol ?? 1), 1100, 'up', 0.7);
  vocal(c, out, t + 0.25, { f0: V.f0 * 1.3, dur: d, contour: seg([[0, 1.0], [0.25, 1.35], [0.6, 0.9], [0.85, 0.75], [1, 1.1]]), v: 0.16 * (o.vol ?? 1),
    rough: 0.05, breath: 0.7, formK: V.formK, tilt: V.tilt + 0.1, open: 1, attack: 0.15, sustain: true, jitter: 0.03,
    mouth: seg([[0, 0.2], [0.35, 1.2], [0.75, 1], [1, 0.2]]) });
  // jaw snap at the end
  breath(c, out, t + 0.25 + d, 0.05, 0.08 * (o.vol ?? 1), 2500, 'down', 2);
}

// Nasal sniffs: quick inhales, slightly different each time; sometimes a snort at the end.
export function sniff(c, out, t, o) {
  const V = voiceOf(o), n = o.count || (3 + Math.floor(Math.random() * 3)), v = 0.3 * (o.vol ?? 1);
  let tt = t;
  for (let i = 0; i < n; i++) {
    const d = rnd(0.045, 0.08);
    breath(c, out, tt, d, v * rnd(0.7, 1), lerp(4200, 2600, V.size) * rnd(0.85, 1.15), 'up', 2.2);
    tt += d + rnd(0.03, 0.07);
  }
  if (Math.random() < 0.35) huff(c, out, tt + 0.08, { ...o, vol: 0.6 * (o.vol ?? 1) });
}

// Nasal exhale "hmph" with a faint voiced grunt.
export function huff(c, out, t, o) {
  const V = voiceOf(o), v = 0.3 * (o.vol ?? 1);
  breath(c, out, t, rnd(0.16, 0.24), v, lerp(1800, 900, V.size), 'down', 1.4);
  vocal(c, out, t + 0.01, { f0: V.f0 * 0.55, dur: 0.12, contour: 'ruff', v: v * 0.3, rough: 0.5, breath: 0.6, formK: V.formK * 0.8, tilt: V.tilt + 0.3, open: 0.1, nasal: 1 });
}

export function sneeze(c, out, t, o) {
  const V = voiceOf(o), v = 0.36 * (o.vol ?? 1);
  breath(c, out, t, 0.18, v * 0.4, 2200, 'up', 1.5);                // "hh-"
  breath(c, out, t + 0.22, 0.03, v * 0.3, 1200, 'down', 1);          // catch
  const tt = t + 0.27;
  breath(c, out, tt, 0.13, v, lerp(5200, 3300, V.size), 'down', 0.8); // "-TCHOO" spray
  vocal(c, out, tt + 0.01, { f0: V.f0 * 1.2, dur: 0.1, contour: 'ruff', v: v * 0.35, rough: 0.2, breath: 0.8, formK: V.formK, tilt: V.tilt, open: 0.6 });
  if (Math.random() < 0.6) breath(c, out, tt + 0.25, 0.08, v * 0.25, 3000, 'down', 2); // little snort after
}

export function pant(c, out, t, o) {
  const V = voiceOf(o), v = 0.24 * (o.vol ?? 1), n = o.count || 6;
  const per = lerp(0.15, 0.26, V.size) * rnd(0.92, 1.08);
  for (let i = 0; i < n; i++) {
    const tt = t + i * per * rnd(0.95, 1.05), ex = i % 2 === 0;
    breath(c, out, tt, per * (ex ? 0.7 : 0.5), v * (ex ? 1 : 0.55) * rnd(0.85, 1.1), lerp(2000, 1050, V.size) * V.formK * (ex ? 1 : 1.35), ex ? 'down' : 'up', 2);
    if (ex && Math.random() < 0.3) vocal(c, out, tt, { f0: V.f0 * 1.1, dur: per * 0.5, contour: 'flat', v: v * 0.12, rough: 0, breath: 0.9, formK: V.formK, tilt: V.tilt + 0.3, open: 0.8 });
  }
}

export function snore(c, out, t, o) {
  const V = voiceOf(o), v = 0.16 * (o.vol ?? 1), d = 1.0;
  vocal(c, out, t, { f0: lerp(70, 38, V.size), dur: d * 0.55, contour: seg([[0, 0.9], [0.5, 1.05], [1, 0.9]]), v, rough: 0.8, breath: 0.9, formK: V.formK * 0.7, tilt: 1.2, open: 0.15, attack: 0.25, sustain: true, jitter: 0.2 });
  breath(c, out, t + d * 0.6, d * 0.45, v * 0.5, 900, 'down', 1.2);
}
