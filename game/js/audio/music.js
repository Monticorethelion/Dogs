// Procedural background music: original gentle loops composed at runtime from a seeded generator
// (chord progression + rule-based melody), played by small synth instruments. No samples, no
// existing melodies. Tracks: 'title' (music box lullaby), 'home' (cosy kalimba), 'walk' (bouncy),
// 'contest' (upbeat). Unknown names fall back through ALIASES.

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
const INST = {
  // music box: bright sine + high partial, long ring
  musicbox(c, out, t, m, dur, v) { const f = mtof(m); tone(c, out, t, 'sine', f, 0.003, v, 1.4); tone(c, out, t, 'sine', f * 4, 0.002, v * 0.18, 0.25); tone(c, out, t, 'sine', f * 3, 0.002, v * 0.08, 0.4); },
  // kalimba / soft mallet
  kalimba(c, out, t, m, dur, v) { const f = mtof(m); tone(c, out, t, 'triangle', f, 0.004, v, Math.min(1.1, 0.35 + dur)); tone(c, out, t, 'sine', f * 5.4, 0.002, v * 0.12, 0.08); },
  // plucky lead for bouncy tracks
  pluck(c, out, t, m, dur, v) { const f = mtof(m); tone(c, out, t, 'square', f, 0.005, v * 0.45, Math.min(0.5, 0.12 + dur * 0.6), 0, 1800); tone(c, out, t, 'triangle', f, 0.005, v * 0.6, Math.min(0.6, 0.15 + dur * 0.6)); },
  // brighter lead (contest)
  lead(c, out, t, m, dur, v) { const f = mtof(m); tone(c, out, t, 'sawtooth', f, 0.01, v * 0.35, 0.12, dur * 0.6, 2400); tone(c, out, t, 'triangle', f * 2, 0.01, v * 0.2, 0.1, dur * 0.5); },
  bass(c, out, t, m, dur, v) { const f = mtof(m); tone(c, out, t, 'triangle', f, 0.01, v, 0.15, dur * 0.55, 700); tone(c, out, t, 'sine', f / 2, 0.01, v * 0.5, 0.15, dur * 0.5); },
  // warm pad: detuned saws through a soft lowpass, slow attack
  pad(c, out, t, m, dur, v) {
    const f = mtof(m); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.5;
    const g = c.createGain(); const p = g.gain; const a = Math.min(0.6, dur * 0.3);
    p.setValueAtTime(0.0001, t); p.linearRampToValueAtTime(v, t + a); p.setValueAtTime(v, t + dur - 0.05); p.linearRampToValueAtTime(0.0001, t + dur + 0.5);
    lp.connect(g).connect(out);
    for (const det of [-6, 5]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + dur + 0.6); }
  },
  keys(c, out, t, m, dur, v) { const f = mtof(m); tone(c, out, t, 'triangle', f, 0.005, v, 0.18, Math.min(0.15, dur * 0.4), 2200); },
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
};
export const ALIASES = { intro: 'title', gallery: 'title', foster: 'home', shop: 'home', training: 'walk', park: 'walk', menu: 'title', cozy: 'home', cosy: 'home' };
export const TRACK_NAMES = Object.keys(TRACKS);
export function resolveTrack(name) { return TRACKS[name] ? name : (ALIASES[name] && TRACKS[ALIASES[name]] ? ALIASES[name] : (name ? 'home' : null)); }

// Compose one 8-bar loop. variation (0..) changes the B phrase and adds/removes layers.
function compose(def, variation) {
  const ev = []; // [beat, dur, midi, inst, vel]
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
  const A = phrase(def.seed, 2, 0, false);
  const A2 = phrase(def.seed, 1, 0, false).concat(phrase(def.seed * 7 + 1, 1, 3, false).map(([b, d, g]) => [b + 4, d, g]));
  const B = phrase(def.seed * 13 + 5 + variation * 101, 2, 4, false);
  const C = phrase(def.seed, 1, 0, false).concat(phrase(def.seed * 3 + 2, 1, 7, true).map(([b, d, g]) => [b + 4, d, g]));
  const mel = [...A, ...A2.map(([b, d, g]) => [b + 8, d, g]), ...B.map(([b, d, g]) => [b + 16, d, g]), ...C.map(([b, d, g]) => [b + 24, d, g])];
  const leadOn = variation % 4 !== 3; // every 4th loop the melody rests (breathing room)
  if (leadOn) for (const [b, d, g] of mel) ev.push([b, d, degToMidi(def.root + (def.leadShift || 0), g - 7), def.lead, def.leadVel * (b % 4 === 0 ? 1 : 0.82)]);

  for (let bar = 0; bar < 8; bar++) {
    const cd = def.chords[bar];
    const B0 = bar * 4;
    const bassRoot = degToMidi(def.root - 24, cd);
    // pad chord
    if (def.pad) for (const d of chordTones(bar)) ev.push([B0, 4, degToMidi(def.root - 12, d), 'pad', def.pad]);
    // bass
    if (def.bass === 'halves') { ev.push([B0, 2, bassRoot, 'bass', def.bassVel]); ev.push([B0 + 2, 2, degToMidi(def.root - 24, cd + 4), 'bass', def.bassVel * 0.8]); }
    else if (def.bass === 'walking') { [0, 2, 4, 5].forEach((d, i) => ev.push([B0 + i, 1, degToMidi(def.root - 24, cd + d), 'bass', def.bassVel * (i ? 0.8 : 1)])); }
    else if (def.bass === 'eighths') { for (let i = 0; i < 8; i++) ev.push([B0 + i / 2, 0.5, bassRoot + (i === 6 ? 7 : 0), 'bass', def.bassVel * (i % 2 ? 0.7 : 1)]); }
    // arpeggio / comping
    if (def.arp && (variation % 2 === 1 || !leadOn)) {
      const ct = chordTones(bar); const n = Math.round(4 / def.arp.step);
      for (let i = 0; i < n; i++) ev.push([B0 + i * def.arp.step, def.arp.step, degToMidi(def.root + 12 * def.arp.oct, ct[i % ct.length]), def.arp.inst, def.arp.vel]);
    }
    if (def.comp) for (const bt of def.comp.beats) for (const d of chordTones(bar).slice(0, 3)) ev.push([B0 + bt, 0.5, degToMidi(def.root - 12, d), def.comp.inst, def.comp.vel]);
    if (def.drums) for (const [k, pat] of Object.entries(def.drums)) {
      if (k === 'vel') continue;
      for (let i = 0; i < 16; i++) if (pat[i] === 'x') ev.push([B0 + i / 4, 0.25, 0, k, def.drums.vel[k]]);
    }
  }
  ev.sort((a, b) => a[0] - b[0]);
  return ev;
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
    const spb = 60 / def.bpm;
    this.cur = { name: tn, def, g, spb, start: c.currentTime + 0.1, loop: 0, ev: compose(def, 0), i: 0 };
    this.timer = setInterval(() => this.tick(), 60);
    this.tick();
  }
  stop() {
    if (!this.cur) return;
    const c = this.c, g = this.cur.g;
    try { g.gain.cancelScheduledValues(c.currentTime); g.gain.setValueAtTime(g.gain.value, c.currentTime); g.gain.linearRampToValueAtTime(0.0001, c.currentTime + 0.6); } catch { }
    setTimeout(() => { try { g.disconnect(); } catch { } }, 1500);
    clearInterval(this.timer); this.timer = null; this.cur = null;
  }
  tick() {
    const s = this.cur; if (!s) return;
    const c = this.c, horizon = c.currentTime + 0.3, loopBeats = 32;
    // if the context stalled (tab hidden), skip ahead rather than bursting notes
    if (s.start + (s.ev[s.i]?.[0] ?? loopBeats) * s.spb < c.currentTime - 0.5) { s.start = c.currentTime + 0.05; s.i = 0; }
    let guard = 0;
    while (guard++ < 400) {
      if (s.i >= s.ev.length) { s.loop++; s.start += loopBeats * s.spb; s.ev = compose(s.def, s.loop); s.i = 0; }
      const [beat, dur, midi, inst, vel] = s.ev[s.i];
      let b = beat; if (s.def.swing && (beat * 2) % 2 === 1) b += s.def.swing; // swing off-beat eighths
      const t = s.start + b * s.spb;
      if (t > horizon) break;
      if (t >= c.currentTime - 0.02) { try { INST[inst](c, s.g, Math.max(t, c.currentTime), midi, dur * s.spb, vel); } catch { } }
      s.i++;
    }
  }
}
