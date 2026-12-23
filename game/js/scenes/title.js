// Scene: title. A sunny 3D hilltop (title3d/hill3d.js) with the toy DogGame logo and three playful pups (on Continue: the
// player's OWN dogs, with name tags and their own voices; tap them: they bark / whimper / huff and jump).
// This file owns the words, buttons, hearts and sounds: Start / Continue, a gear Settings button, the 'title' music loop.
import { game } from '../game.js';
import { ui, PAL, text, icon, roundRect, font } from '../ui.js';
import { W, H } from '../config.js';
import { makeDog } from '../state.js';
import { audio } from '../audio.js';
import { openSettings } from '../nav.js';
import { gfx } from '../gfx/gfx.js';
import { createHill } from '../title3d/hill3d.js';

const TAGLINE = 'Foster a pup, love them big, and help them home.';
let hill = null, cast = [], hearts = [], t0 = 0, leaving = -1, leaveTo = null;

function easeOutBack(k) { const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); }
const clamp01 = v => Math.max(0, Math.min(1, v));

// On Continue the title shows the player's own dogs (read-only: nothing is changed or saved). The smallest voice runs about.
function ownCast(st) {
  const list = (st && Array.isArray(st.dogs) ? st.dogs : []).slice(0, 3);
  if (!list.length) return null;
  return list.map(d => ({ dog: d, own: true, ...audio.voiceFor(d) })).sort((a, b) => a.size - b.size);
}
function newCast(now) {
  // Made-up title pups (not saved): a corgi puppy who zooms about, a curious beagle, a calm retriever.
  const mk = (seed) => { const d = makeDog(seed, now); d.needs = { hunger: 100, thirst: 100, clean: 100, energy: 100, fun: 100 }; return d; };
  return [
    { dog: mk({ name: 'Pip', breed: 'corgi', ageMonths: 3 }), size: 0.25, voice: 'pip' },
    { dog: mk({ name: 'Clover', breed: 'beagle', ageMonths: 8 }), size: 0.5, voice: 'Clover' },
    { dog: mk({ name: 'Juniper', breed: 'lab', ageMonths: 30 }), size: 0.9, voice: 'Juniper' },
  ];
}

// Layout adapts to the phone height (H 860..1240): taller phones get a higher meadow and more sky round the logo.
const tallK = () => Math.max(0, Math.min(1, (H - 860) / 380));
function groundY() { return Math.round(H - 335 - tallK() * 85); }
function logoY() { return Math.round(160 + tallK() * 50); }
const ribbonY = () => logoY() + 112;
function sync() { hill.sync({ t: game.time - t0, tt: game.time, logoY: logoY(), ribbonY: ribbonY(), groundY: groundY(), pointer: game.pointer && (game.pointer.x || game.pointer.y) ? game.pointer : null }); }
function heart(x, y, vy, s) { hearts.push({ x, y, vy, t: 0, s, ph: Math.random() * 6 }); }

export const title = {
  enter() {
    t0 = game.time; leaving = -1; leaveTo = null; hearts = [];
    const cont = !!(game.state && game.state.flags && game.state.flags.introDone);
    cast = (cont && ownCast(game.state)) || newCast(game.now());
    hill = createHill({ now: () => game.now(), cast, tagline: TAGLINE }); sync(); gfx.use(hill);
    audio.music('title');
  },
  exit() { if (hill) { hill.dispose(); hill = null; } },
  get hill() { return hill; },

  update(dt) {
    sync();
    // ambient hearts drift up from the pups
    if (!ui.reduceMotion && Math.random() < dt * 0.8) { const h = hill.head(Math.floor(Math.random() * cast.length)); heart(h.x + (Math.random() - 0.5) * 30, h.y - 24, -30 - Math.random() * 20, 14 + Math.random() * 8); }
    for (const h of hearts) { h.t += dt; h.y += h.vy * dt; h.vy -= 10 * dt; }
    hearts = hearts.filter(h => h.t < 3);
    if (leaving >= 0) { leaving += dt; if (leaving > 0.6 && leaveTo) { const to = leaveTo; leaveTo = null; game.go(to); } }
  },

  draw(ctx) {
    const t = game.time - t0, tt = game.time;
    for (const h of hearts) {
      ctx.save(); ctx.globalAlpha = clamp01(Math.min(h.t * 3, (3 - h.t) * 1.2)) * 0.9;
      icon(ctx, 'heart', h.x + Math.sin(h.t * 3 + h.ph) * 8, h.y, h.s, h.ph > 3 ? PAL.rose : PAL.coral); ctx.restore();
    }
    cast.forEach((c, i) => { // (a tag steps aside while another pup runs through it)
      if (!c.own) return; const h = hill.head(i), up = !hill.pups[i].runs && h.y - 52 > ribbonY() + 34, sits = !hill.pups[i].runs, p = up ? { x: h.x, y: h.y - 52 } : sits ? { x: Math.max(56, Math.min(W - 56, h.x + (h.x > W / 2 ? 92 : -92))), y: h.y + 14 } : hill.foot(i), near = !sits && cast.some((o, j) => { const q = hill.foot(j); return j !== i && q.y > p.y + 6 && Math.abs(q.x - p.x) < 84 && q.y - p.y < 120; });
      c.tag = (c.tag ?? 1) + ((near ? 0 : 1) - (c.tag ?? 1)) * 0.16; if (c.tag > 0.03) nameTag(ctx, c.dog.name || 'Pup', p, c.tag);
    });

    // Start / Continue
    const cont = !!(game.state && game.state.flags && game.state.flags.introDone);
    const bk = clamp01((t - 0.9) / 0.5), bs = easeOutBack(bk);
    const bw = 316 + tallK() * 24, bh = 86 + tallK() * 6;
    const by = H - 214 - tallK() * 12 + (1 - bs) * 60, breathe = ui.reduceMotion ? 1 : 1 + Math.sin(tt * 2.6) * 0.025;
    ctx.save(); ctx.globalAlpha = bk; ctx.translate(W / 2, by + bh / 2); ctx.scale(breathe, breathe); ctx.translate(-W / 2, -(by + bh / 2));
    // warm glow under the button so it pops off the meadow
    ctx.save(); ctx.translate(W / 2, by + bh / 2 + 8); ctx.scale(1, 0.42);
    const gl = ctx.createRadialGradient(0, 0, 10, 0, 0, bw * 0.78);
    gl.addColorStop(0, 'rgba(255,240,200,0.8)'); gl.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, 0, bw * 0.78, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ui.button(ctx, { id: 'start', x: W / 2 - bw / 2, y: by, w: bw, h: bh, label: cont ? 'Continue' : 'Start', icon: 'paw', iconColor: PAL.cream, center: true, size: 36, sound: false,
      onTap: () => this.start(cont) });
    // a glint sweeps across the button every few seconds
    const gk = (tt % 3.6) / 0.7;
    if (gk < 1 && bk >= 1 && !ui.reduceMotion) {
      ctx.save(); roundRect(ctx, W / 2 - bw / 2, by, bw, bh, 18); ctx.clip();
      const gx = W / 2 - bw / 2 - 60 + gk * (bw + 120);
      ctx.translate(gx, by); ctx.rotate(0.35);
      const sg = ctx.createLinearGradient(-26, 0, 26, 0); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.42)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg; ctx.fillRect(-26, -40, 52, bh + 80);
      ctx.restore();
    }
    ctx.restore();
    const sub = cont ? continueLine() : 'A new foster pup is on the way!';
    ctx.globalAlpha = bk; text(ctx, sub, W / 2, by + bh + 34, { size: 19, color: PAL.cocoa, weight: 700, maxWidth: W - 60 }); ctx.globalAlpha = 1;

    // settings (same dialog as the gear in the bottom bar); a small muted mark when sound is off
    ui.button(ctx, { id: 'sound', x: W - 72, y: 16, w: 56, h: 56, style: 'round', icon: 'gear', color: PAL.cream,
      onTap: () => { audio.unlock(); openSettings(); } });
    if (audio.muted) { ctx.beginPath(); ctx.arc(W - 22, 22, 13, 0, Math.PI * 2); ctx.fillStyle = PAL.cream; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; ctx.stroke(); icon(ctx, 'soundOff', W - 22, 22, 17); }

    // hint pill, readable on the path
    { const hy = H - 38, hw = 250; ctx.save(); ctx.globalAlpha = bk * (ui.reduceMotion ? 1 : 0.85 + Math.sin(tt * 2) * 0.15);
      ctx.fillStyle = 'rgba(255,246,234,0.92)'; roundRect(ctx, W / 2 - hw / 2, hy - 19, hw, 38, 19); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.stroke();
      icon(ctx, 'paw', W / 2 - hw / 2 + 24, hy, 20, PAL.terracotta);
      text(ctx, cast.some(d => d.own) ? 'Tap your pups to say hi' : 'Tap a pup to say hi', W / 2 + 12, hy + 1, { size: 18, color: PAL.ink, weight: 800, maxWidth: hw - 50 });
      ctx.restore(); }

    // fade in / out
    const fadeIn = 1 - clamp01(t / 0.6), fadeOut = leaving >= 0 ? clamp01((leaving - 0.12) / 0.45) : 0;
    const f = Math.max(fadeIn, fadeOut);
    if (f > 0) { ctx.fillStyle = `rgba(255,246,234,${f})`; ctx.fillRect(0, 0, W, H); }
  },

  start(cont) {
    if (leaving >= 0) return;
    audio.unlock();
    const lead = cast[0];
    audio.play('bark', { size: lead.size, voice: lead.voice, count: 2 });
    cast.forEach((c, i) => hill.hop(i));
    leaving = 0; leaveTo = cont ? 'home' : 'intro';
  },

  onDown(p) {
    audio.unlock();
    // tap a pup: bark + jump + hearts
    const i = hill ? hill.hit(p) : -1;
    if (i >= 0) {
      const c = cast[i], v = { size: c.size, voice: c.voice }; hill.hop(i);
      const r = Math.random(), snd = r < 0.55 ? 'bark' : r < 0.75 ? 'whimper' : r < 0.88 ? 'huff' : 'sneeze';
      audio.play(snd, { ...v, count: snd === 'bark' ? 1 + (Math.random() < 0.4 ? 1 : 0) : undefined });
      for (let q = 0; q < 4; q++) heart(p.x + (Math.random() - 0.5) * 50, p.y - 20, -60 - Math.random() * 50, 16 + Math.random() * 10);
      return;
    }
    // tap the sky/grass: a few sparkles
    audio.play('pop', { pitch: 0.8 + Math.random() * 0.6 });
    heart(p.x, p.y, -50, 18);
  },
};

function continueLine() {
  const s = game.state || {};
  const n = Array.isArray(s.dogs) ? s.dogs.length : 0;
  if (!n) return 'Welcome back!';
  const names = s.dogs.slice(0, 3).map(d => d.name).filter(Boolean);
  if (names.length === 1) return `${names[0]} missed you!`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} missed you!`;
}

// Name tag under each of the player's own dogs.
function nameTag(ctx, name, p, a = 1) {
  const x = p.x, y = Math.min(H - 246, p.y + 20);
  ctx.save(); ctx.globalAlpha = a; ctx.font = font(17, 900); const w = ctx.measureText(name).width + 28;
  ctx.fillStyle = 'rgba(59,42,34,0.18)'; roundRect(ctx, x - w / 2 + 1, y - 13 + 3, w, 26, 13); ctx.fill();
  ctx.fillStyle = PAL.cream; roundRect(ctx, x - w / 2, y - 13, w, 26, 13); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  text(ctx, name, x, y + 1, { size: 17, weight: 900, color: PAL.terracotta });
  ctx.restore();
}
