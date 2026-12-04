// Audio: every sound is synthesized with WebAudio (original, no samples). See js/audio/sfx.js and
// js/audio/music.js for the synths.
//
// API (stable):
//   audio.unlock()                 call from a user gesture (main.js does it on pointerdown)
//   audio.play(name, opts)         one-shot SFX. opts: { size 0..1 (dog size: 0 tiny yips high,
//                                  1 big deep woof), vol 0..1+, pitch (multiplier), count, variant, pan -1..1 }
//   audio.music(track | null)      background loop: 'title' | 'home' | 'walk' | 'contest'
//                                  (aliases: intro, gallery -> title; foster, shop -> home; training, park -> walk)
//   audio.muted (get/set)          persisted in localStorage; audio.toggleMute() returns the new value
//   audio.volume (get/set) 0..1    master volume, persisted
//   audio.musicVolume (get/set)    music level relative to master, persisted
//
// SFX names:
//   UI:     tap (click), pop, open, close, toggle, tick, buzz (wrong/error), unlock, camera (photo)
//   Dog:    bark (woof; opts.size, opts.count, opts.variant 'woof'|'arf'|'ruff'|'yip'), yip, whine,
//           growl, tug, pant, lick, sniff, snore, eat (crunch), drink (lap), dig
//   Care:   brush, bubble (shampoo), splash (wash), squeak (toy), whoosh (throw), thud (land), hop (jump), step, rustle
//   Reward: sparkle, coin (buy), success (win), levelup, heart (chime), cheer (applause), fail (lose),
//           doorbell (arrive: a new foster), mail (letter), whistle
import { SFX } from './audio/sfx.js';
import { MusicPlayer, resolveTrack } from './audio/music.js';

const KEY = 'doggame.audio.v1';
function loadPrefs() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
const prefs = Object.assign({ muted: false, volume: 0.8, musicVolume: 0.55 }, loadPrefs());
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
        this.musicBus = c.createGain(); this.musicBus.connect(this.master);
        this.player = new MusicPlayer(c, this.musicBus);
        this._apply();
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
    this.musicBus.gain.setValueAtTime(0.5 * prefs.musicVolume, t);
    // don't keep the sequencer running while muted (battery); resume the wanted track on unmute
    if (this.player) { if (prefs.muted) this.player.stop(); else if (this.track) this.player.play(this.track); }
  },

  play(name, opts = {}) {
    if (prefs.muted || !this.ctx || this.ctx.state === 'closed') return;
    const fn = SFX[name]; if (!fn) return;
    const c = this.ctx, now = c.currentTime;
    // gentle rate limit so per-frame callers cannot pile up identical sounds
    if (lastPlayed[name] && now - lastPlayed[name] < 0.035) return;
    lastPlayed[name] = now;
    try {
      let out = this.sfxBus;
      if (opts.pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, opts.pan)); p.connect(this.sfxBus); out = p; }
      fn(c, out, now + 0.005 + (opts.delay || 0), opts);
    } catch (e) { console.warn('sfx failed', name, e); }
  },

  music(track) {
    this.track = track ? resolveTrack(track) : null;
    if (!this.player) return;
    if (this.track && !prefs.muted) this.player.play(this.track); else this.player.stop();
  },

  // Names available to audio.play (for tests / debug).
  get names() { return Object.keys(SFX); },
};
