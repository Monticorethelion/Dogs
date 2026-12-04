// Scene: title. Sunny hillside with parallax layers, a hand-lettered bouncing "DogGame" logo,
// three playful pups (on Continue: the player's OWN dogs, with name tags and their own voices; tap them:
// they bark / whimper / huff and hop), bunting, a kite, drifting clouds and birds, hearts and butterflies,
// Start / Continue, and a gear Settings button (opens the shared settings). Plays the 'title' music loop.
import { game } from '../game.js';
import { ui, PAL, text, icon, roundRect, shade, DISPLAY_FONT, font } from '../ui.js';
import { W, H } from '../config.js';
import { makeDog } from '../state.js';
import { drawDog, dogBounds } from '../dog/render.js';
import { audio } from '../audio.js';
import { openSettings } from '../nav.js';

const LOGO = 'DogGame';
const LETTER_COLORS = ['#ef8a6a', '#ffc65c', '#8fc79a', '#7fc3ea', '#f4a7b9', '#c7a5e8', '#ef8a6a'];
const TAGLINE = 'Foster a pup, love them big, and help them home.';

let dogs = [], birds = [], hearts = [], flies = [], clouds = [], t0 = 0, leaving = -1, leaveTo = null, drawErr = false;

function easeOutBack(k) { const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); }
const clamp01 = v => Math.max(0, Math.min(1, v));

const SLOTS = [
  { x: 150, facing: 1, pose: 'run', mode: 'run', timer: 3, speed: 120, scale: 1.05, xmin: 70, xmax: 300, layer: 1 },
  { x: 420, facing: -1, pose: 'sit', mode: 'sit', timer: 99, speed: 0, scale: 1.08, layer: 0 },
  { x: 255, facing: 1, pose: 'lie', mode: 'lie', timer: 5, speed: 0, scale: 1.0, layer: 0 },
];
// On Continue the title shows the player's own dogs (read-only: nothing is changed or saved).
function ownCast(st) {
  const list = (st && Array.isArray(st.dogs) ? st.dogs : []).slice(0, 3);
  if (!list.length) return null;
  // biggest voice sits calmly on the right, the smallest zooms about
  const withV = list.map(d => ({ d, v: audio.voiceFor(d) })).sort((a, b) => a.v.size - b.v.size);
  const order = withV.length === 3 ? [withV[0], withV[2], withV[1]] : withV.length === 2 ? [withV[0], withV[1]] : [withV[0]];
  const slots = withV.length === 1 ? [SLOTS[2]] : withV.length === 2 ? [SLOTS[0], SLOTS[1]] : SLOTS;
  return order.map((e, i) => ({ ...slots[i], x: withV.length === 1 ? W / 2 : slots[i].x, dog: e.d, own: true, size: e.v.size, voice: e.v.voice, hop: -1 }));
}

function makeCast(now) {
  // Made-up title pups (not saved): a corgi puppy who zooms about, a calm retriever, a curious beagle.
  const mk = (seed) => { const d = makeDog(seed, now); d.needs = { hunger: 100, thirst: 100, clean: 100, energy: 100, fun: 100 }; return d; };
  return [
    { dog: mk({ name: 'Pip', breed: 'corgi', ageMonths: 3 }), x: 150, fx: 0.3, facing: 1, pose: 'run', mode: 'run', timer: 3, speed: 120, size: 0.25, scale: 1.05, xmin: 70, xmax: 300, hop: -1, layer: 1 },
    { dog: mk({ name: 'Juniper', breed: 'lab', ageMonths: 30 }), x: 410, fx: 0.76, facing: -1, pose: 'sit', mode: 'sit', timer: 99, speed: 0, size: 0.9, scale: 1.08, hop: -1, layer: 0 },
    { dog: mk({ name: 'Clover', breed: 'beagle', ageMonths: 8 }), x: 270, fx: 0.5, facing: 1, pose: 'lie', mode: 'lie', timer: 5, speed: 0, size: 0.5, scale: 1.0, hop: -1, layer: 0 },
  ];
}

// Layout adapts to the phone height (H 860..1240): taller phones get a higher meadow, bigger pups and
// more sky between the logo and the hills (kite), instead of one big empty band.
const tallK = () => Math.max(0, Math.min(1, (H - 860) / 380));
function groundY() { return Math.round(H - 335 - tallK() * 85); }
function logoY() { return Math.round(160 + tallK() * 50); }
const ribbonY = () => logoY() + 112;
const stageScale = () => 1 + tallK() * 0.26;
// clouds live in two bands: high (behind the logo) and a lower, bigger band in the middle of the sky
function cloudAt(x, i) {
  const low = i % 2 === 1, top = logoY() + 230, bot = groundY() - 260;
  return { x, y: low ? top + Math.random() * Math.max(40, bot - top) : 40 + Math.random() * 150, s: low ? 0.9 + Math.random() * 0.5 : 0.55 + Math.random() * 0.45, v: low ? 9 + Math.random() * 6 : 5 + Math.random() * 5 };
}

export const title = {
  enter() {
    t0 = game.time; leaving = -1; leaveTo = null; hearts = [];
    const cont = !!(game.state && game.state.flags && game.state.flags.introDone);
    dogs = (cont && ownCast(game.state)) || makeCast(game.now());
    clouds = Array.from({ length: 7 }, (_, i) => cloudAt(i * 110 + Math.random() * 60, i));
    birds = Array.from({ length: 3 }, (_, i) => ({ x: -60 - i * 26, y: 0, ph: i * 0.7, v: 34 + i * 3 }));
    flies = Array.from({ length: 2 }, (_, i) => ({ x: 100 + i * 300, y: 0, ph: Math.random() * 9, c: i ? PAL.lilac : PAL.butter }));
    audio.music('title');
  },
  exit() { },

  update(dt) {
    const gy = groundY();
    for (const c of clouds) { c.x += c.v * dt; if (c.x > W + 140) Object.assign(c, cloudAt(-170, Math.floor(Math.random() * 7))); }
    for (const b of birds) { b.x += b.v * dt; if (b.x > W + 80) b.x = -80 - Math.random() * 300; }
    for (const d of dogs) {
      d.timer -= dt;
      if (d.hop >= 0) { d.hop += dt; if (d.hop > 0.55) d.hop = -1; }
      if (d.mode === 'run') {
        d.x += d.facing * d.speed * dt;
        if (d.x > d.xmax) { d.x = d.xmax; d.facing = -1; }
        if (d.x < d.xmin) { d.x = d.xmin; d.facing = 1; }
        if (d.timer < 0) { d.mode = 'sit'; d.pose = 'sit'; d.timer = 1.6 + Math.random() * 1.5; }
      } else if (d.speed && d.timer < 0) { d.mode = 'run'; d.pose = 'run'; d.timer = 2.5 + Math.random() * 2; if (Math.random() < 0.5) d.facing *= -1; }
      if (d.mode === 'lie' || d.mode === 'beg') if (d.timer < 0) { // beagle alternates lying and begging
        if (d.mode === 'lie') { d.mode = 'beg'; d.pose = 'beg'; d.timer = 1.8; } else { d.mode = 'lie'; d.pose = 'lie'; d.timer = 4 + Math.random() * 3; }
      }
    }
    // ambient hearts drift up from the pups
    if (Math.random() < dt * 0.9) { const d = dogs[Math.floor(Math.random() * dogs.length)]; hearts.push({ x: d.x + (Math.random() - 0.5) * 30, y: gy - 90, vy: -30 - Math.random() * 20, t: 0, s: 14 + Math.random() * 8, ph: Math.random() * 6 }); }
    for (const h of hearts) { h.t += dt; h.y += h.vy * dt; h.vy -= 10 * dt; }
    hearts = hearts.filter(h => h.t < 3);
    if (leaving >= 0) { leaving += dt; if (leaving > 0.45 && leaveTo) { const to = leaveTo; leaveTo = null; game.go(to); } }
  },

  draw(ctx) {
    const t = game.time - t0, tt = game.time, gy = groundY();
    const px = ((game.pointer && game.pointer.x) || W / 2) / W - 0.5; // pointer parallax -0.5..0.5
    drawSky(ctx, tt, px);
    for (const c of clouds) drawCloud(ctx, c.x - px * 14 * c.s, c.y, c.s);
    if (gy - ribbonY() > 330) drawKite(ctx, tt, px);
    for (const b of birds) drawBird(ctx, b, tt);
    drawHills(ctx, tt, px, gy);
    // garlands hang behind the pups (a big dog's head can poke in front of them)
    drawBunting(ctx, tt, ribbonY() + 52, clamp01((t - 0.8) / 0.6));

    // pups (back layer first, then front)
    const sorted = [...dogs].sort((a, b) => a.layer - b.layer);
    for (const d of sorted) {
      const jump = d.hop >= 0 ? Math.sin(Math.PI * d.hop / 0.55) * 46 : 0;
      const o = {
        x: d.x - px * 8, y: gy + 14 + d.layer * 22 - jump, scale: d.scale * stageScale(), facing: d.facing, pose: d.hop >= 0 ? 'jump' : d.pose, t: tt + d.x * 0.01,
        expression: d.hop >= 0 ? 'excited' : d.pose === 'lie' ? 'blissful' : 'happy', tailWag: d.pose === 'run' ? 1 : 0.8,
        lookAt: d.mode === 'sit' ? { x: game.pointer.x || W / 2, y: game.pointer.y || gy - 200 } : null, now: game.now(),
      };
      d._o = o;
      try { drawDog(ctx, d.dog, o); } catch (e) { if (!drawErr) { drawErr = true; console.warn('drawDog failed on title', e); } }
    }
    for (const d of dogs) if (d.own && d._o) nameTag(ctx, d);
    drawFlowers(ctx, tt, gy, px);
    for (const f of flies) drawButterfly(ctx, f, tt);
    for (const h of hearts) {
      ctx.save(); ctx.globalAlpha = clamp01(Math.min(h.t * 3, (3 - h.t) * 1.2)) * 0.9;
      icon(ctx, 'heart', h.x + Math.sin(h.t * 3 + h.ph) * 8, h.y, h.s, h.ph > 3 ? PAL.rose : PAL.coral); ctx.restore();
    }

    drawLogo(ctx, t, tt);
    // tagline ribbon + bunting garlands filling the sky
    drawRibbon(ctx, W / 2, ribbonY(), 440, clamp01((t - 0.6) / 0.5));

    // Start / Continue
    const cont = !!(game.state && game.state.flags && game.state.flags.introDone);
    const bk = clamp01((t - 0.9) / 0.5), bs = easeOutBack(bk);
    const bw = 316 + tallK() * 24, bh = 86 + tallK() * 6;
    const by = H - 214 - tallK() * 12 + (1 - bs) * 60, breathe = 1 + Math.sin(tt * 2.6) * 0.025;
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
    if (gk < 1 && bk >= 1) {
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
    { const hy = H - 38, hw = 250; ctx.save(); ctx.globalAlpha = bk * (0.85 + Math.sin(tt * 2) * 0.15);
      ctx.fillStyle = 'rgba(255,246,234,0.92)'; roundRect(ctx, W / 2 - hw / 2, hy - 19, hw, 38, 19); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.stroke();
      icon(ctx, 'paw', W / 2 - hw / 2 + 24, hy, 20, PAL.terracotta);
      text(ctx, dogs.some(d => d.own) ? 'Tap your pups to say hi' : 'Tap a pup to say hi', W / 2 + 12, hy + 1, { size: 18, color: PAL.ink, weight: 800, maxWidth: hw - 50 });
      ctx.restore(); }

    // fade in / out
    const fadeIn = 1 - clamp01(t / 0.6), fadeOut = leaving >= 0 ? clamp01(leaving / 0.45) : 0;
    const f = Math.max(fadeIn, fadeOut);
    if (f > 0) { ctx.fillStyle = `rgba(255,246,234,${f})`; ctx.fillRect(0, 0, W, H); }
  },

  start(cont) {
    if (leaving >= 0) return;
    audio.unlock();
    const lead = dogs.find(d => d.own) || dogs[0];
    audio.play('bark', { size: lead.size, voice: lead.voice || 'pip', count: 2 });
    for (const d of dogs) d.hop = 0;
    leaving = 0; leaveTo = cont ? 'home' : 'intro';
  },

  onDown(p) {
    audio.unlock();
    // tap a pup: bark + hop + hearts
    for (const d of [...dogs].reverse()) {
      if (!d._o) continue;
      let b; try { b = dogBounds(d.dog, d._o); } catch { continue; }
      if (p.x >= b.x - 10 && p.x <= b.x + b.w + 10 && p.y >= b.y - 10 && p.y <= b.y + b.h + 10) {
        if (d.hop < 0) d.hop = 0;
        const v = { size: d.size, voice: d.voice || d.dog.name };
        const r = Math.random(), snd = r < 0.55 ? 'bark' : r < 0.75 ? 'whimper' : r < 0.88 ? 'huff' : 'sneeze';
        audio.play(snd, { ...v, count: snd === 'bark' ? 1 + (Math.random() < 0.4 ? 1 : 0) : undefined });
        for (let i = 0; i < 4; i++) hearts.push({ x: p.x + (Math.random() - 0.5) * 50, y: p.y - 20, vy: -60 - Math.random() * 50, t: 0, s: 16 + Math.random() * 10, ph: Math.random() * 6 });
        return;
      }
    }
    // tap the sky/grass: a few sparkles
    audio.play('pop', { pitch: 0.8 + Math.random() * 0.6 });
    hearts.push({ x: p.x, y: p.y, vy: -50, t: 0, s: 18, ph: 1 });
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

// ---- background ----
function drawSky(ctx, tt, px) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.7);
  g.addColorStop(0, '#9fd3ee'); g.addColorStop(0.45, '#cfe8ef'); g.addColorStop(0.8, '#ffe9cf'); g.addColorStop(1, '#ffd9b0');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // sun with slowly turning soft rays
  const sx = W * 0.76 - px * 6, sy = groundY() - 330;
  ctx.save(); ctx.translate(sx, sy); ctx.rotate(tt * 0.05);
  ctx.fillStyle = 'rgba(255,240,190,0.35)';
  for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-22, 260); ctx.lineTo(22, 260); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  const sg = ctx.createRadialGradient(sx, sy, 10, sx, sy, 120);
  sg.addColorStop(0, 'rgba(255,246,200,0.95)'); sg.addColorStop(0.45, 'rgba(255,226,150,0.55)'); sg.addColorStop(1, 'rgba(255,226,150,0)');
  ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, 120, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe7a3'; ctx.beginPath(); ctx.arc(sx, sy, 44, 0, Math.PI * 2); ctx.fill();
}

function drawCloud(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.beginPath(); ctx.arc(0, 0, 26, 0, 7); ctx.arc(30, -12, 32, 0, 7); ctx.arc(64, 0, 24, 0, 7); ctx.arc(32, 10, 26, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(180,210,230,0.35)'; ctx.beginPath(); ctx.ellipse(32, 20, 50, 8, 0, 0, 7); ctx.fill();
  ctx.restore();
}

function hillPath(ctx, base, amp, freq, phase, off) {
  ctx.beginPath(); ctx.moveTo(-10, H);
  for (let x = -10; x <= W + 10; x += 10) ctx.lineTo(x, base - amp * (Math.sin((x + off) * freq + phase) * 0.6 + Math.sin((x + off) * freq * 2.3 + phase * 1.7) * 0.4));
  ctx.lineTo(W + 10, H); ctx.closePath();
}
const hillY = (x, base, amp, freq, phase, off) => base - amp * (Math.sin((x + off) * freq + phase) * 0.6 + Math.sin((x + off) * freq * 2.3 + phase * 1.7) * 0.4);

function drawHills(ctx, tt, px, gy) {
  // distant ridge
  hillPath(ctx, gy - 250, 40, 0.006, 4.0, -px * 5); ctx.fillStyle = '#d9d3ee'; ctx.fill();
  // far hills (lilac haze) with tiny forever-homes
  const o1 = -px * 10, o2 = -px * 22, o3 = -px * 36;
  hillPath(ctx, gy - 170, 34, 0.009, 1.2, o1); ctx.fillStyle = '#c9c3e6'; ctx.fill();
  const houses = [[70, '#f7b98b'], [190, '#f4a7b9'], [330, '#ffd97a'], [460, '#a9d6f0']];
  for (const [hx, c] of houses) {
    const x = hx + o1, y = hillY(hx, gy - 170, 34, 0.009, 1.2, o1) + 6;
    drawHouse(ctx, x, y, 0.8, c, tt);
  }
  // mid hills (sage) with round trees
  hillPath(ctx, gy - 90, 26, 0.012, 3.1, o2); ctx.fillStyle = '#a9d1a4'; ctx.fill();
  for (const tx of [40, 150, 395, 505]) {
    const x = tx + o2, y = hillY(tx, gy - 90, 26, 0.012, 3.1, o2) + 4;
    ctx.fillStyle = '#8a5d44'; ctx.fillRect(x - 3, y - 18, 6, 20);
    ctx.fillStyle = '#7fbf86'; ctx.beginPath(); ctx.arc(x, y - 30, 18 + Math.sin(tt + tx) * 0.8, 0, 7); ctx.arc(x - 11, y - 20, 12, 0, 7); ctx.arc(x + 11, y - 21, 12, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.arc(x - 6, y - 37, 6, 0, 7); ctx.fill();
  }
  // near meadow
  hillPath(ctx, gy - 20, 12, 0.008, 0.4, o3);
  const g = ctx.createLinearGradient(0, gy - 40, 0, H); g.addColorStop(0, '#b8de9a'); g.addColorStop(1, '#8cc27a');
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(90,120,70,0.35)'; ctx.stroke();
  // little path
  ctx.fillStyle = 'rgba(247,214,170,0.75)';
  ctx.beginPath(); ctx.moveTo(W * 0.48 + o3 * 0.5, gy - 16); ctx.quadraticCurveTo(W * 0.3, gy + 60, W * 0.18, H); ctx.lineTo(W * 0.62, H); ctx.quadraticCurveTo(W * 0.52, gy + 60, W * 0.54 + o3 * 0.5, gy - 16); ctx.closePath(); ctx.fill();
}

function drawHouse(ctx, x, y, s, c, tt) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = PAL.cream; ctx.fillRect(-16, -24, 32, 24);
  ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(-21, -22); ctx.lineTo(0, -40); ctx.lineTo(21, -22); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd97a'; ctx.globalAlpha = 0.75 + Math.sin(tt * 2 + x) * 0.2; ctx.fillRect(-11, -18, 8, 8); ctx.globalAlpha = 1;
  ctx.fillStyle = shade(c, -0.25); roundRect(ctx, 3, -16, 8, 16, 3); ctx.fill();
  ctx.restore();
  // chimney smoke puff
  const k = (tt * 0.4 + x * 0.01) % 1;
  ctx.fillStyle = `rgba(255,255,255,${0.5 * (1 - k)})`; ctx.beginPath(); ctx.arc(x + 9 + k * 8, y - 36 * s - k * 30, 4 + k * 6, 0, 7); ctx.fill();
}

function drawFlowers(ctx, tt, gy, px) {
  const cols = [PAL.coral, PAL.butter, PAL.white, PAL.rose, PAL.lilac];
  for (let i = 0; i < 16; i++) {
    const x = ((i * 97) % W) + 10 - px * 40, y = gy + 60 + ((i * 53) % Math.max(40, H - gy - 300));
    if (y > H - 240 && Math.abs(x - W / 2) < 170) continue; // keep clear around the button
    const sw = Math.sin(tt * 1.6 + i) * 3;
    ctx.strokeStyle = '#6aa565'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y + 10); ctx.quadraticCurveTo(x, y + 4, x + sw, y); ctx.stroke();
    ctx.fillStyle = cols[i % cols.length];
    for (let k = 0; k < 5; k++) { const a = k * Math.PI * 0.4; ctx.beginPath(); ctx.arc(x + sw + Math.cos(a) * 4, y + Math.sin(a) * 4, 3.2, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#e7a93a'; ctx.beginPath(); ctx.arc(x + sw, y, 2.4, 0, 7); ctx.fill();
  }
}

function drawButterfly(ctx, f, tt) {
  const x = f.x + Math.sin(tt * 0.5 + f.ph) * 140 + Math.sin(tt * 1.7 + f.ph) * 20;
  const y = groundY() - 160 + Math.sin(tt * 0.8 + f.ph * 2) * 60 + Math.sin(tt * 3 + f.ph) * 8;
  const flap = Math.abs(Math.sin(tt * 12 + f.ph));
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(tt * 0.5 + f.ph) * 0.3);
  ctx.fillStyle = f.c; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.5;
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * 6 * flap, -3, 7 * flap + 1, 8, sx * 0.4, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.ellipse(sx * 4 * flap, 5, 4.5 * flap + 1, 5, -sx * 0.3, 0, 7); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = PAL.cocoa; ctx.fillRect(-1.2, -7, 2.4, 14);
  ctx.restore();
}

// ---- logo ----
// Die-cut sticker lettering: "Dog" (coral) + "Game" (butter), each glyph bouncing in on its own, a cream
// sticker margin with a cocoa cut line around the whole word, a paw print in the "o" and a bone underline. Everything sits on one shared sticker backing.
const DOG_C = ['#f39a7b', '#e0704f'], GAME_C = ['#ffd77e', '#f2a93b'];
function boneShape(ctx, x0, x1, y, r) { // bone from x0 to x1 (knob radius r), gentle smile curve
  const mid = (x0 + x1) / 2, sag = 4;
  ctx.beginPath();
  ctx.moveTo(x0 + r * 0.9, y - r * 0.55); ctx.quadraticCurveTo(mid, y - r * 0.55 + sag, x1 - r * 0.9, y - r * 0.55);
  ctx.arc(x1 - r * 0.5, y - r * 0.75, r * 0.78, Math.PI * 0.85, Math.PI * 2.25);
  ctx.arc(x1 - r * 0.5, y + r * 0.75, r * 0.78, Math.PI * 1.75, Math.PI * 3.15);
  ctx.quadraticCurveTo(mid, y + r * 0.55 + sag, x0 + r * 0.9, y + r * 0.55);
  ctx.arc(x0 + r * 0.5, y + r * 0.75, r * 0.78, -Math.PI * 0.15, Math.PI * 1.25);
  ctx.arc(x0 + r * 0.5, y - r * 0.75, r * 0.78, Math.PI * 0.75, Math.PI * 2.15);
  ctx.closePath();
}
function drawLogo(ctx, t, tt) {
  const cx = W / 2, cy = logoY();
  ctx.save();
  let fs = 112; ctx.font = `800 ${fs}px ${DISPLAY_FONT}`;
  const kern = -3, gapDG = 6;
  let widths = [...LOGO].map(ch => ctx.measureText(ch).width);
  let total = widths.reduce((a, b) => a + b, 0) + kern * (LOGO.length - 2) + gapDG;
  if (total > W - 90) { fs = Math.floor(fs * (W - 90) / total); ctx.font = `800 ${fs}px ${DISPLAY_FONT}`; widths = [...LOGO].map(ch => ctx.measureText(ch).width); total = widths.reduce((a, b) => a + b, 0) + kern * (LOGO.length - 2) + gapDG; }
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // per-glyph placement (bounce in, gentle wave)
  let x = cx - total / 2;
  const G = [...LOGO].map((ch, i) => {
    const k = clamp01((t - 0.08 * i) / 0.55), e = easeOutBack(k), w = widths[i];
    const big = i < 3; // "Dog" sits a touch higher and bigger
    const g = { ch, i, w, x: x + w / 2, y: cy + Math.sin(tt * 2.4 - i * 0.55) * 4 - (1 - e) * 90 - (big ? 4 : 0),
      rot: Math.sin(tt * 1.6 - i * 0.7) * 0.04 + (i % 2 ? 0.035 : -0.035), sc: e * (big ? 1.04 : 0.97), a: Math.min(1, k * 4), col: big ? DOG_C : GAME_C };
    x += w + (i === 2 ? gapDG : kern);
    return g;
  });
  const at = (g, fn) => { ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.rot); ctx.scale(g.sc, g.sc); ctx.globalAlpha = g.a; fn(); ctx.restore(); };
  // the "o" of Dog is drawn as a ring holding a paw print (the logo's "paw dot")
  const oR = fs * 0.255, oY = -fs * 0.25, oIn = fs * 0.165;
  const glyph = (g, mode) => at(g, () => {
    if (g.i === 1) { ctx.beginPath(); ctx.arc(0, oY, oR, 0, Math.PI * 2); if (mode === 'fill') ctx.fill(); else { ctx.fillStyle = ctx.strokeStyle; ctx.fill(); ctx.stroke(); } return; }
    mode === 'fill' ? ctx.fillText(g.ch, -g.w / 2, 0) : ctx.strokeText(g.ch, -g.w / 2, 0);
  });
  // bone underline geometry (pops in after the letters)
  const bk = easeOutBack(clamp01((t - 0.65) / 0.45));
  const bx0 = cx - total * 0.34, bx1 = cx + total * 0.34, by = cy + 24, br = 18;
  const bone = (lw, col, fill) => {
    if (bk <= 0) return;
    ctx.save(); ctx.translate(cx, by); ctx.rotate(-0.015); ctx.scale(bk, bk); ctx.translate(-cx, -by);
    boneShape(ctx, bx0, bx1, by, br);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.stroke(); }
    ctx.restore();
  };
  // 1) soft shadow of the whole sticker
  ctx.save(); ctx.translate(3, 8); ctx.font = `800 ${fs}px ${DISPLAY_FONT}`;
  ctx.lineWidth = 36; ctx.strokeStyle = 'rgba(59,42,34,0.22)'; ctx.fillStyle = 'rgba(59,42,34,0.22)';
  for (const g of G) glyph(g, 'stroke'); bone(20, 'rgba(59,42,34,0.22)', 'rgba(59,42,34,0.22)');
  ctx.restore();
  // 2) sticker cut line + cream margin around everything
  ctx.lineWidth = 36; ctx.strokeStyle = PAL.cocoa; for (const g of G) glyph(g, 'stroke'); bone(20, PAL.cocoa, PAL.cocoa);
  ctx.lineWidth = 30; ctx.strokeStyle = '#fffaf0'; for (const g of G) glyph(g, 'stroke'); bone(14, '#fffaf0', '#fffaf0');
  // 3) bone underline face
  bone(0, null, '#fff0d6'); bone(3.5, PAL.cocoa, null);
  if (bk > 0) { ctx.save(); ctx.globalAlpha = 0.6 * Math.min(1, bk); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(bx0 + 30, by - 6); ctx.quadraticCurveTo(cx, by, bx1 - 30, by - 6); ctx.stroke(); ctx.restore(); }
  // 4) letters with their own ink outline, gradient fill and gloss
  for (const g of G) at(g, () => {
    const gr = ctx.createLinearGradient(0, -fs * 0.72, 0, 4); gr.addColorStop(0, g.col[0]); gr.addColorStop(1, g.col[1]);
    if (g.i === 1) { // paw ring
      ctx.beginPath(); ctx.arc(0, oY, oR, 0, Math.PI * 2); ctx.fillStyle = gr; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, oY, oR * 0.98, Math.PI * 1.05, Math.PI * 1.6); ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, oY, oIn, 0, Math.PI * 2); ctx.fillStyle = '#fffaf0'; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
      icon(ctx, 'paw', 0, oY + 1, oIn * 1.75, PAL.terracotta);
      return;
    }
    ctx.lineWidth = 10; ctx.strokeStyle = PAL.cocoa; ctx.strokeText(g.ch, -g.w / 2, 0);
    ctx.fillStyle = gr; ctx.fillText(g.ch, -g.w / 2, 0);
    ctx.save(); ctx.beginPath(); ctx.rect(-g.w / 2 - 4, -fs * 0.75, g.w + 8, fs * 0.3); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.32)'; ctx.fillText(g.ch, -g.w / 2, 0); ctx.restore();
  });
  // sparkle accents
  const pk = easeOutBack(clamp01((t - 0.8) / 0.4));
  for (const [sx, sy, ss, ph] of [[cx - total / 2 - 18, cy - fs * 0.78, 26, 0], [cx + total / 2 + 10, cy - fs * 0.86, 20, 1.7], [cx + total / 2 - 30, cy - fs * 1.02, 14, 3.1]]) {
    const tw = 0.75 + Math.sin(tt * 3 + ph) * 0.25;
    ctx.save(); ctx.translate(sx, sy); ctx.scale(pk * tw, pk * tw); icon(ctx, 'sparkle', 0, 0, ss, '#ffffff'); ctx.restore();
  }
  ctx.restore();
}

function drawRibbon(ctx, cx, cy, w, k) {
  if (k <= 0) return;
  const e = easeOutBack(k);
  ctx.save(); ctx.globalAlpha = k; ctx.translate(cx, cy); ctx.scale(e, 1);
  const h = 46;
  // tails
  for (const s of [-1, 1]) {
    ctx.fillStyle = shade(PAL.coral, -0.2);
    ctx.beginPath(); ctx.moveTo(s * (w / 2 - 20), -h / 2 + 10); ctx.lineTo(s * (w / 2 + 26), -h / 2 + 10); ctx.lineTo(s * (w / 2 + 12), 8); ctx.lineTo(s * (w / 2 + 26), h / 2 + 8); ctx.lineTo(s * (w / 2 - 20), h / 2 + 8); ctx.closePath(); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  }
  ctx.fillStyle = PAL.coral; roundRect(ctx, -w / 2, -h / 2, w, h, 12); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  ctx.setLineDash([5, 5]); ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; roundRect(ctx, -w / 2 + 6, -h / 2 + 6, w - 12, h - 12, 8); ctx.stroke(); ctx.setLineDash([]);
  text(ctx, TAGLINE, 0, 1, { size: 20, weight: 800, color: PAL.white, maxWidth: w - 30 });
  ctx.restore();
}

// Name tag under each of the player's own dogs.
function nameTag(ctx, d) {
  let b; try { b = dogBounds(d.dog, d._o); } catch { return; }
  const name = d.dog.name || 'Pup', x = b.x + b.w / 2, y = Math.min(H - 250, b.y + b.h + 16);
  ctx.save(); ctx.font = font(17, 900); const w = ctx.measureText(name).width + 28;
  ctx.fillStyle = 'rgba(59,42,34,0.18)'; roundRect(ctx, x - w / 2 + 1, y - 13 + 3, w, 26, 13); ctx.fill();
  ctx.fillStyle = PAL.cream; roundRect(ctx, x - w / 2, y - 13, w, 26, 13); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  text(ctx, name, x, y + 1, { size: 17, weight: 900, color: PAL.terracotta });
  ctx.restore();
}

// Two draped garlands of little pennants, gently swaying.
function drawBunting(ctx, tt, y0, k) {
  if (k <= 0) return;
  const cols = [PAL.coral, PAL.butter, PAL.sage, PAL.sky, PAL.rose, PAL.lilac];
  ctx.save(); ctx.globalAlpha = k;
  const sg = 46 + tallK() * 34;
  const swags = [[-20, y0, W * 0.52, y0 + 18, sg], [W * 0.48, y0 + 18, W + 20, y0, sg]];
  swags.forEach(([x1, y1, x2, y2, sag], si) => {
    const sway = Math.sin(tt * 1.1 + si) * 4;
    const pt = u => { const x = x1 + (x2 - x1) * u, y = y1 + (y2 - y1) * u + Math.sin(Math.PI * u) * (sag + sway); return [x, y]; };
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath();
    for (let i = 0; i <= 30; i++) { const [x, y] = pt(i / 30); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
    const n = si === 2 ? 13 : 7;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n, [x, y] = pt(u), [xa, ya] = pt(u - 0.02), [xb, yb] = pt(u + 0.02);
      const a = Math.atan2(yb - ya, xb - xa), flut = Math.sin(tt * 3 + i * 1.3 + si) * 0.08;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a + flut);
      ctx.fillStyle = cols[(i + si * 2) % cols.length];
      ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(12, 0); ctx.lineTo(0, 26); ctx.closePath(); ctx.fill();
      ctx.lineWidth = 1.6; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.moveTo(-8, 2); ctx.lineTo(0, 2); ctx.lineTo(-3, 10); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  });
  ctx.restore();
}

// A bone-shaped kite bobbing on the breeze, string running down to the hills.
function drawKite(ctx, tt, px) {
  const kx = W * 0.24 + Math.sin(tt * 0.6) * 26 - px * 10, ky = (ribbonY() + groundY() - 150) / 2 + Math.sin(tt * 0.9) * 16;
  ctx.save();
  ctx.strokeStyle = 'rgba(90,61,49,0.55)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(kx, ky + 30);
  ctx.quadraticCurveTo(kx + 60, groundY() - 140, W * 0.34, groundY() - 40); ctx.stroke();
  // tail with bows
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(kx, ky + 30);
  const tail = []; for (let i = 1; i <= 6; i++) tail.push([kx - i * 9 + Math.sin(tt * 4 + i) * 6, ky + 30 + i * 14]);
  for (const [x, y] of tail) ctx.lineTo(x, y); ctx.stroke();
  tail.forEach(([x, y], i) => { if (i % 2) return; ctx.fillStyle = [PAL.coral, PAL.sky, PAL.butter][i / 2 % 3]; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 7, y - 5); ctx.lineTo(x - 7, y + 5); ctx.closePath(); ctx.moveTo(x, y); ctx.lineTo(x + 7, y - 5); ctx.lineTo(x + 7, y + 5); ctx.closePath(); ctx.fill(); });
  ctx.translate(kx, ky); ctx.rotate(Math.sin(tt * 0.9) * 0.15);
  ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(24, 0); ctx.lineTo(0, 30); ctx.lineTo(-24, 0); ctx.closePath();
  ctx.fillStyle = PAL.butter; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(24, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fillStyle = PAL.coral; ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, 30); ctx.lineTo(-24, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fillStyle = PAL.coral; ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(24, 0); ctx.lineTo(0, 30); ctx.lineTo(-24, 0); ctx.closePath(); ctx.stroke();
  icon(ctx, 'paw', 0, 0, 18, PAL.cream);
  ctx.restore();
}

function drawBird(ctx, b, tt) {
  const y = logoY() + 300 + Math.sin(tt * 0.7 + b.ph) * 20 + b.ph * 18, f = Math.sin(tt * 9 + b.ph * 3) * 5;
  ctx.save(); ctx.strokeStyle = 'rgba(90,61,49,0.7)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(b.x - 9, y - f); ctx.quadraticCurveTo(b.x - 4, y - 4, b.x, y); ctx.quadraticCurveTo(b.x + 4, y - 4, b.x + 9, y - f); ctx.stroke();
  ctx.restore();
}
