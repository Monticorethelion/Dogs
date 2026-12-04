// Audio: all sounds are synthesized with WebAudio (original, no samples needed).
// API: audio.play(name, opts) for SFX; audio.music(trackName|null) for background loops.
// Known SFX names (implementations may add more): tap, bark, yip, whine, pant, lick, eat, drink,
// squeak, sparkle, coin, success, fail, whistle, splash, brush, step, pop.
export const audio = {
  ctx: null, muted: false, volume: 0.8,
  unlock() {
    if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { } }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  play(name, opts = {}) {
    if (this.muted || !this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(name === 'bark' ? 420 : 660, t);
    o.frequency.exponentialRampToValueAtTime(name === 'bark' ? 220 : 880, t + 0.08);
    g.gain.setValueAtTime(0.15 * this.volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.13);
  },
  music(track) { /* placeholder: implemented by audio piece */ },
};
