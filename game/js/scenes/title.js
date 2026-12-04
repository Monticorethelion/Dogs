// Scene: title. Sunny hillside with parallax layers, a hand-lettered bouncing "DogGame" logo,
// three playful pups (tap them: they bark and hop), drifting hearts and butterflies,
// Start / Continue, and a sound toggle. Plays the 'title' music loop.
import { game } from '../game.js';
import { ui, PAL, text, icon, roundRect, shade, DISPLAY_FONT, font } from '../ui.js';
import { W, H } from '../config.js';
import { makeDog } from '../state.js';
import { drawDog, dogBounds } from '../dog/render.js';
import { audio } from '../audio.js';

const LOGO = 'DogGame';
const LETTER_COLORS = ['#ef8a6a', '#ffc65c', '#8fc79a', '#7fc3ea', '#f4a7b9', '#c7a5e8', '#ef8a6a'];
const TAGLINE = 'Foster a pup, love them big, and help them home.';

let dogs = [], hearts = [], flies = [], clouds = [], t0 = 0, leaving = -1, leaveTo = null, drawErr = false;

function easeOutBack(k) { const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); }
const clamp01 = v => Math.max(0, Math.min(1, v));

function makeCast(now) {
  // Made-up title pups (not saved): a corgi puppy who zooms about, a calm retriever, a curious beagle.
  const mk = (seed) => { const d = makeDog(seed, now); d.needs = { hunger: 100, thirst: 100, clean: 100, energy: 100, fun: 100 }; return d; };
  return [
    { dog: mk({ name: 'Pip', breed: 'corgi', ageMonths: 3 }), x: 150, fx: 0.3, facing: 1, pose: 'run', mode: 'run', timer: 3, speed: 120, size: 0.25, scale: 1.05, xmin: 70, xmax: 300, hop: -1, layer: 1 },
    { dog: mk({ name: 'Juniper', breed: 'lab', ageMonths: 30 }), x: 410, fx: 0.76, facing: -1, pose: 'sit', mode: 'sit', timer: 99, speed: 0, size: 0.9, scale: 1.08, hop: -1, layer: 0 },
    { dog: mk({ name: 'Clover', breed: 'beagle', ageMonths: 8 }), x: 270, fx: 0.5, facing: 1, pose: 'lie', mode: 'lie', timer: 5, speed: 0, size: 0.5, scale: 1.0, hop: -1, layer: 0 },
  ];
}

function groundY() { return Math.round(H - 335); }
function logoY() { return Math.round(Math.min(H * 0.2, 150 + (H - 860) * 0.25)); }

export const title = {
  enter() {
    t0 = game.time; leaving = -1; leaveTo = null; hearts = [];
    dogs = makeCast(game.now());
    clouds = Array.from({ length: 5 }, (_, i) => ({ x: i * 140 + Math.random() * 60, y: 70 + Math.random() * 180, s: 0.6 + Math.random() * 0.6, v: 6 + Math.random() * 8 }));
    flies = Array.from({ length: 2 }, (_, i) => ({ x: 100 + i * 300, y: 0, ph: Math.random() * 9, c: i ? PAL.lilac : PAL.butter }));
    audio.music('title');
  },
  exit() { },

  update(dt) {
    const gy = groundY();
    for (const c of clouds) { c.x += c.v * dt; if (c.x > W + 120) { c.x = -140; c.y = 60 + Math.random() * 200; } }
    for (const d of dogs) {
      d.timer -= dt;
      if (d.hop >= 0) { d.hop += dt; if (d.hop > 0.55) d.hop = -1; }
      if (d.mode === 'run') {
        d.x += d.facing * d.speed * dt;
        if (d.x > d.xmax) { d.x = d.xmax; d.facing = -1; }
        if (d.x < d.xmin) { d.x = d.xmin; d.facing = 1; }
        if (d.timer < 0) { d.mode = 'sit'; d.pose = 'sit'; d.timer = 1.6 + Math.random() * 1.5; }
      } else if (d === dogs[0] && d.timer < 0) { d.mode = 'run'; d.pose = 'run'; d.timer = 2.5 + Math.random() * 2; if (Math.random() < 0.5) d.facing *= -1; }
      if (d === dogs[2] && d.timer < 0) { // beagle alternates lying and begging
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
    drawHills(ctx, tt, px, gy);

    // pups (back layer first, then front)
    const sorted = [...dogs].sort((a, b) => a.layer - b.layer);
    for (const d of sorted) {
      const jump = d.hop >= 0 ? Math.sin(Math.PI * d.hop / 0.55) * 46 : 0;
      const o = {
        x: d.x - px * 8, y: gy + 14 + d.layer * 22 - jump, scale: d.scale, facing: d.facing, pose: d.hop >= 0 ? 'jump' : d.pose, t: tt + d.x * 0.01,
        expression: d.hop >= 0 ? 'excited' : d.pose === 'lie' ? 'blissful' : 'happy', tailWag: d.pose === 'run' ? 1 : 0.8,
        lookAt: d === dogs[1] ? { x: game.pointer.x || W / 2, y: game.pointer.y || gy - 200 } : null, now: game.now(),
      };
      d._o = o;
      try { drawDog(ctx, d.dog, o); } catch (e) { if (!drawErr) { drawErr = true; console.warn('drawDog failed on title', e); } }
    }
    drawFlowers(ctx, tt, gy, px);
    for (const f of flies) drawButterfly(ctx, f, tt);
    for (const h of hearts) {
      ctx.save(); ctx.globalAlpha = clamp01(Math.min(h.t * 3, (3 - h.t) * 1.2)) * 0.9;
      icon(ctx, 'heart', h.x + Math.sin(h.t * 3 + h.ph) * 8, h.y, h.s, h.ph > 3 ? PAL.rose : PAL.coral); ctx.restore();
    }

    drawLogo(ctx, t, tt);
    // tagline ribbon
    const ry = logoY() + 108;
    drawRibbon(ctx, W / 2, ry, 440, clamp01((t - 0.6) / 0.5));

    // Start / Continue
    const cont = !!(game.state && game.state.flags && game.state.flags.introDone);
    const bk = clamp01((t - 0.9) / 0.5), bs = easeOutBack(bk);
    const by = H - 210 + (1 - bs) * 60, breathe = 1 + Math.sin(tt * 2.6) * 0.025;
    ctx.save(); ctx.globalAlpha = bk; ctx.translate(W / 2, by + 42); ctx.scale(breathe, breathe); ctx.translate(-W / 2, -(by + 42));
    ui.button(ctx, { id: 'start', x: W / 2 - 150, y: by, w: 300, h: 84, label: cont ? 'Continue' : 'Start', icon: 'paw', size: 34, sound: false,
      onTap: () => this.start(cont) });
    ctx.restore();
    const sub = cont ? continueLine() : 'A new foster pup is on the way!';
    ctx.globalAlpha = bk; text(ctx, sub, W / 2, by + 122, { size: 19, color: PAL.cocoa, weight: 700, maxWidth: W - 60 }); ctx.globalAlpha = 1;

    // sound toggle
    ui.button(ctx, { id: 'sound', x: W - 78, y: 22, w: 58, h: 58, style: 'round', icon: audio.muted ? 'soundOff' : 'soundOn', color: PAL.cream, sound: false,
      onTap: () => { audio.unlock(); audio.toggleMute(); if (!audio.muted) audio.music('title'); } });

    text(ctx, 'Tap a pup to say hi', W / 2, H - 34, { size: 15, color: 'rgba(90,61,49,0.6)', weight: 700 });

    // fade in / out
    const fadeIn = 1 - clamp01(t / 0.6), fadeOut = leaving >= 0 ? clamp01(leaving / 0.45) : 0;
    const f = Math.max(fadeIn, fadeOut);
    if (f > 0) { ctx.fillStyle = `rgba(255,246,234,${f})`; ctx.fillRect(0, 0, W, H); }
  },

  start(cont) {
    if (leaving >= 0) return;
    audio.unlock();
    audio.play('bark', { size: 0.25, count: 2 });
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
        audio.play('bark', { size: d.size, count: 1 + (Math.random() < 0.4 ? 1 : 0) });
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
function drawLogo(ctx, t, tt) {
  const cx = W / 2, cy = logoY();
  ctx.save();
  ctx.font = `800 104px ${DISPLAY_FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const widths = [...LOGO].map(ch => ctx.measureText(ch).width);
  const kern = -4, total = widths.reduce((a, b) => a + b, 0) + kern * (LOGO.length - 1);
  // paw-print badge behind
  const bk = easeOutBack(clamp01(t / 0.7));
  ctx.save(); ctx.translate(cx, cy - 34); ctx.scale(bk, bk); ctx.rotate(-0.06);
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; roundRect(ctx, -total / 2 - 30, -78, total + 60, 132, 60); ctx.fill();
  ctx.restore();
  let x = cx - total / 2;
  [...LOGO].forEach((ch, i) => {
    const k = clamp01((t - 0.08 * i) / 0.55), e = easeOutBack(k);
    const wave = Math.sin(tt * 2.4 - i * 0.55) * 5;
    const y = cy + wave - (1 - e) * 90, rot = Math.sin(tt * 1.6 - i * 0.7) * 0.05 + (i % 2 ? 0.04 : -0.04);
    const w = widths[i];
    ctx.save(); ctx.translate(x + w / 2, y); ctx.rotate(rot); ctx.scale(e, e); ctx.globalAlpha = Math.min(1, k * 4);
    ctx.lineJoin = 'round';
    // drop shadow
    ctx.fillStyle = 'rgba(59,42,34,0.25)'; ctx.fillText(ch, -w / 2 + 3, 9);
    ctx.lineWidth = 16; ctx.strokeStyle = PAL.cocoa; ctx.strokeText(ch, -w / 2, 0);
    const g = ctx.createLinearGradient(0, -78, 0, 6); g.addColorStop(0, shade(LETTER_COLORS[i], 0.35)); g.addColorStop(1, LETTER_COLORS[i]);
    ctx.fillStyle = g; ctx.fillText(ch, -w / 2, 0);
    // glossy highlight clipped to the glyph's top
    ctx.save(); ctx.beginPath(); ctx.rect(-w / 2 - 4, -80, w + 8, 34); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillText(ch, -w / 2, 0); ctx.restore();
    ctx.restore();
    x += w + kern;
  });
  // little paw stamp and heart accents
  const pk = easeOutBack(clamp01((t - 0.7) / 0.4));
  ctx.save(); ctx.translate(cx + total / 2 + 4, cy - 82); ctx.rotate(0.35 + Math.sin(tt * 2) * 0.1); ctx.scale(pk, pk);
  icon(ctx, 'paw', 0, 0, 38, PAL.terracotta); ctx.restore();
  ctx.save(); ctx.translate(cx - total / 2 - 2, cy - 86 + Math.sin(tt * 2.2) * 4); ctx.rotate(-0.3); ctx.scale(pk, pk);
  icon(ctx, 'heart', 0, 0, 30, PAL.rose); ctx.restore();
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
  ctx.font = font(20, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = PAL.white; ctx.fillText(TAGLINE, 0, 1, w - 30);
  ctx.restore();
}
