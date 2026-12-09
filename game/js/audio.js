// Audio: barks and yips are real CC0 dog recordings (js/audio/dogsamples.js, sources in game/sounds/LICENSES.md),
// pitch/rate-shifted per dog voice and decoded on unlock; everything else (and the bark fallback) is
// synthesized with WebAudio. See js/audio/sfx.js, js/audio/voice.js and js/audio/music.js.
// Mix: dog sounds go through their own bus (DOG_GAIN, about -4 dB) so they sit under the music and UI.
// Haptics: key moments (rewards, errors, arrivals) also call ui.haptic(), even when muted.
//
// API (stable):
//   audio.unlock()                 call from a user gesture (main.js does it on pointerdown)
//   audio.play(name, opts)         one-shot SFX. opts: { size 0..1 (dog size: 0 tiny yips high,
//                                  1 big deep woof), vol 0..1+, pitch (multiplier), count, variant, pan -1..1 }
//   audio.music(track | null)      background loop: 'title' | 'home' | 'walk' | 'contest' | 'training' | 'shop'
//                                  | 'foster' | 'calm' (aliases: intro, gallery -> title; park -> walk)
//                                  Every track has an intro and quieter / busier sections that vary per loop.
//   audio.muted (get/set)          persisted in localStorage; audio.toggleMute() returns the new value
//   audio.volume (get/set) 0..1    master volume, persisted
//   audio.musicVolume (get/set)    music level relative to master, persisted
//   audio.sfxVolume (get/set)      sound-effect level relative to master, persisted
//   audio.voiceFor(dog)            -> { size, voice } for a saved dog (stable per-dog voice)
//   Dog sounds called without opts.size / opts.voice automatically use the active dog's voice.
//   All SFX pass through a soft room reverb (generated impulse response).
//
// SFX names:
//   UI:     tap (click), pop, open, close, toggle, tick, buzz (wrong/error), unlock, camera (photo)
//   Dog:    (all take opts.size 0..1 and opts.voice = dog id seed; see audio.voiceFor)
//           bark (woof; opts.count, opts.variant 'woof'|'arf'|'ruff'|'yip'), yip, whine, whimper (happy),
//           growl, growlPlay (tug), howl, yawn, sniff, huff (snort), sneeze (achoo), pant, snore,
//           lick, eat (crunch), drink (lap), dig
//   Care:   brush, bubble (shampoo), splash (wash), squeak (toy), whoosh (throw), thud (land), hop (jump), step, rustle
//   Reward: sparkle, coin (buy), success (win), levelup, heart (chime), cheer (applause), fail (lose),
//           doorbell (arrive: a new foster), mail (letter), whistle
import { SFX } from './audio/sfx.js';
import { MusicPlayer, resolveTrack } from './audio/music.js';
import { loadSamples, samplesReady } from './audio/voice.js';
import { game } from './game.js';
import { growthOf } from './state.js';
import { BREEDS } from './data/breeds.js';
import { ui } from './ui.js';

const DOG_GAIN = 0.63; // -4 dB: dogs sit just under the music bed
// Vibration patterns (ms) for key moments, keyed by sfx name.
const HAPTIC = { success: [18, 40, 28], win: [18, 40, 28], levelup: [20, 50, 20, 50, 40], unlock: 24, coin: 10, buy: 10,
  fail: [40, 60, 40], lose: [40, 60, 40], buzz: 30, wrong: 30, error: 30, doorbell: [15, 70, 25], arrive: [15, 70, 25], mail: 14, letter: 14,
  cheer: 30, camera: 16, photo: 16 };

const DOG_SFX = new Set(['bark', 'woof', 'yip', 'whine', 'whimper', 'happy', 'growl', 'growlPlay', 'playgrowl', 'tug', 'howl', 'yawn',
  'sniff', 'huff', 'snort', 'sneeze', 'achoo', 'pant', 'snore']);

// Soft room impulse: stereo decaying noise with early reflections, darkening as it decays.
function makeImpulse(c, secs = 1.5) {
  const sr = c.sampleRate, len = Math.floor(sr * secs), b = c.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let lp = 0;
    for (let i = 0; i < len; i++) {
      const k = i / len, coef = 0.25 + 0.7 * k; // one-pole lowpass gets darker over time
      lp += (Math.random() * 2 - 1 - lp) * (1 - coef);
      d[i] = lp * Math.pow(1 - k, 2.6) * (i < sr * 0.008 ? i / (sr * 0.008) : 1);
    }
    for (const [ms, a] of [[11, 0.5], [19, 0.35], [31, 0.25], [47, 0.18]]) { const j = Math.floor(sr * (ms + ch * 3) / 1000); if (j < len) d[j] += a * (ch ? -1 : 1); }
  }
  return b;
}

const KEY = 'doggame.audio.v1';
function loadPrefs() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
const prefs = Object.assign({ muted: false, volume: 0.8, musicVolume: 0.55, sfxVolume: 0.9 }, loadPrefs());
function savePrefs() { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { } }

const lastPlayed = {};

export const audio = {
  ctx: null,
  master: null, sfxBus: null, musicBus: null,
  player: null,
  track: null,           // requested music track (kept while locked/muted so it starts later)
  get muted() { return prefs.muted; },
  set muted(v) { prefs.muted = !!v; savePrefs(); this._apply(); },
  get volume() { return prefs.volume; },
  set volume(v) { prefs.volume = Math.max(0, Math.min(1, +v || 0)); savePrefs(); this._apply(); },
  get musicVolume() { return prefs.musicVolume; },
  set musicVolume(v) { prefs.musicVolume = Math.max(0, Math.min(1, +v || 0)); savePrefs(); this._apply(); },
  get sfxVolume() { return prefs.sfxVolume; },
  set sfxVolume(v) { prefs.sfxVolume = Math.max(0, Math.min(1, +v || 0)); savePrefs(); this._apply(); },
  toggleMute() { this.muted = !this.muted; if (!this.muted) this.play('toggle'); return this.muted; },
  get unlocked() { return !!this.ctx && this.ctx.state === 'running'; },

  unlock() {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
        const c = this.ctx = new AC();
        this.master = c.createGain();
        const comp = c.createDynamicsCompressor();
        comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
        this.master.connect(comp).connect(c.destination);
        this.sfxBus = c.createGain(); this.sfxBus.connect(this.master);
        this.dogBus = c.createGain(); this.dogBus.gain.value = DOG_GAIN; this.dogBus.connect(this.sfxBus);
        try { // reverb send: every SFX gets a little room around it
          const verb = c.createConvolver(); verb.buffer = makeImpulse(c);
          const send = c.createGain(); send.gain.value = 0.2;
          const pre = c.createDelay(0.1); pre.delayTime.value = 0.018;
          this.sfxBus.connect(pre).connect(send).connect(verb).connect(this.master);
          this.verbSend = send;
        } catch (e) { /* convolver unsupported: dry only */ }
        this.musicBus = c.createGain(); this.musicBus.connect(this.master);
        this.player = new MusicPlayer(c, this.musicBus);
        this._apply();
        loadSamples(c); // recorded barks: decode in the background (synthesis is used until they are ready)
        document.addEventListener('visibilitychange', () => {
          if (!this.ctx) return;
          if (document.hidden) this.ctx.suspend().catch(() => { }); else this.ctx.resume().catch(() => { });
        });
      } catch (e) { console.warn('audio unavailable', e); this.ctx = null; return; }
    }
    if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume().catch(() => { });
  },
  _apply() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, m = prefs.muted ? 0 : prefs.volume;
    this.master.gain.cancelScheduledValues(t); this.master.gain.setTargetAtTime(m, t, 0.05);
    this.musicBus.gain.setTargetAtTime(0.5 * prefs.musicVolume, t, 0.03);
    this.sfxBus.gain.setTargetAtTime(prefs.sfxVolume, t, 0.03);
    // don't keep the sequencer running while muted (battery); resume the wanted track on unmute
    if (this.player) { if (prefs.muted) this.player.stop(); else if (this.track) this.player.play(this.track); }
  },

  play(name, opts = {}) {
    if (HAPTIC[name] && opts.haptic !== false) { try { ui.haptic(HAPTIC[name]); } catch { } }
    if (prefs.muted || !this.ctx || this.ctx.state === 'closed') return;
    const fn = SFX[name]; if (!fn) return;
    const c = this.ctx, now = c.currentTime;
    // gentle rate limit so per-frame callers cannot pile up identical sounds
    if (lastPlayed[name] && now - lastPlayed[name] < 0.035) return;
    lastPlayed[name] = now;
    if (DOG_SFX.has(name) && opts.size == null && opts.voice == null) {
      try { const st = game.state, d = st && st.dogs && (st.dogs.find(x => x.id === st.activeDogId) || st.dogs[0]); if (d) opts = { ...this.voiceFor(d), ...opts }; } catch { }
    }
    try {
      const bus = DOG_SFX.has(name) ? this.dogBus : this.sfxBus;
      let out = bus;
      if (opts.pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, opts.pan)); p.connect(bus); out = p; }
      fn(c, out, now + 0.005 + (opts.delay || 0), opts);
    } catch (e) { console.warn('sfx failed', name, e); }
  },

  music(track) {
    this.track = track ? resolveTrack(track) : null;
    if (!this.player) return;
    if (this.track && !prefs.muted) this.player.play(this.track); else this.player.stop();
  },

  // Stable voice for a saved dog: size from breed size and growth, timbre seeded by the dog id.
  voiceFor(dog) {
    if (!dog) return {};
    const b = BREEDS[dog.breed] || BREEDS.mutt || { size: 0.8 };
    let g = 1; try { g = growthOf(dog, game.now()); } catch { }
    const size = Math.max(0, Math.min(1, (b.size - 0.45) / 0.55 * (0.35 + 0.65 * g)));
    return { size, voice: dog.id || dog.name || 'dog' };
  },

  get samplesReady() { return !!this.ctx && samplesReady(this.ctx); },
  // Names available to audio.play (for tests / debug).
  get names() { return Object.keys(SFX); },
};
