// Home HUD: dog switcher portraits, name/age/stage/tag, need bars, coins, action-bar icons.
import { game } from '../game.js';
import { W } from '../config.js';
import { ui, PAL, text, panel, roundRect, needBar, icon, font, tpx } from '../ui.js';
import { drawDog, dogBounds } from '../dog/render.js';
import { ageLabel, stageOf, moodOf } from '../state.js';
import { drawBowl, drawToy } from '../room.js';

export const HUD_H = 192;

// An invisible tap target that behaves like a ui.button (swallows taps, debug-pressable by id).
export function hitZone(id, x, y, w, h, onTap, name, on) { ui._frame.push({ id, x, y, w, h, label: '', onTap, disabled: false, name, on }); }

export function drawPortrait(ctx, dog, cx, cy, r, { active = false, t = 0, now } = {}) {
  ctx.save();
  ctx.fillStyle = 'rgba(59,42,34,0.2)'; ctx.beginPath(); ctx.arc(cx, cy + 3, r + 3, 0, 7); ctx.fill();
  ctx.fillStyle = active ? PAL.butter : PAL.paper; ctx.beginPath(); ctx.arc(cx, cy, r + 3, 0, 7); ctx.fill();
  ctx.fillStyle = active ? '#fff3cf' : '#f6ebe0'; ctx.beginPath(); ctx.arc(cx, cy, r - 1, 0, 7); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r - 1, 0, 7); ctx.clip();
  // a fixed sitting portrait with its own blend key: it never shares (or inherits) the live dog's pose
  const o = { x: 0, y: 0, scale: 1, view: 'front', pose: 'sit', t, expression: moodOf(dog) < 32 ? 'sad' : 'happy', tailWag: 0.6, now, key: 'portrait:' + dog.id, blend: false, shadow: false };
  const b = dogBounds(dog, o);
  const s = (r * 3.1) / Math.max(1, b.h);
  o.scale = s; o.x = cx; o.y = cy + r * 2.25;
  drawDog(ctx, dog, o);
  ctx.restore();
  ctx.lineWidth = 3; ctx.strokeStyle = active ? PAL.terracotta : PAL.cocoa; ctx.beginPath(); ctx.arc(cx, cy, r + 2, 0, 7); ctx.stroke();
  // alert if a need is low
  const n = dog.needs;
  if (Math.min(n.hunger, n.thirst, n.clean, n.energy, n.fun) < 25) {
    const ax = cx + r * 0.72, ay = cy - r * 0.72, pulse = 1 + 0.12 * Math.sin(t * 6);
    ctx.fillStyle = PAL.badge; ctx.beginPath(); ctx.arc(ax, ay, 9 * pulse, 0, 7); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = PAL.white; ctx.stroke();
    text(ctx, '!', ax, ay + 1, { size: 14, color: PAL.white });
  }
  ctx.restore();
}

export function drawHud(ctx, scene) {
  const st = game.state, now = game.now(), t = game.time;
  const dog = scene.activeDog(); if (!dog) return;
  panel(ctx, 10, 8, W - 20, HUD_H - 14, { fill: 'rgba(255,246,234,0.97)', r: 24 });
  // wallet: top right, the same pill and spot as every other scene's header
  const wr = ui.wallet(ctx, W - 14, 18, { money: st.money, pawPoints: st.pawPoints ?? 0, align: 'right', h: 40 }); ui.walletTap(wr);
  // portraits (right, under the wallet), tap to switch
  const dogs = st.dogs.slice(0, 3);
  dogs.forEach((d, i) => {
    const r = 21, cx = W - 42 - (dogs.length - 1 - i) * 54, cy = 84;
    hitZone('dog_' + i, cx - r - 6, cy - r - 6, 2 * r + 12, 2 * r + 12, () => scene.selectDog(d.id), d.name, d.id === dog.id);
    drawPortrait(ctx, d, cx, cy + (d.id === dog.id ? -2 : 0), r, { active: d.id === dog.id, t, now });
  });
  // name, tag, age/stage. The tag stands beside the name; where the coins leave no room for both, it starts the line below
  const nameX = 28, room = wr.x - nameX - 10;
  const adopted = dog.status === 'adopted';
  const tag = adopted ? 'Family' : 'Foster'; // (words and colours as in the Foster Centre)
  ctx.font = font(15, 900); const tw = ctx.measureText(tag).width + 22 + (adopted ? 10 : 0);
  ctx.font = font(30, 900); const nw = ctx.measureText(dog.name).width, below = nw > (room - tw - 10) * 1.5; // (beside the tag a name shrinks by a third at most)
  const maxName = below ? room : room - tw - 10, tx = below ? nameX : nameX + Math.min(nw, maxName) + 10, ty = below ? 78.5 : 38.5, th = Math.max(25, tpx(15) * 1.15);
  text(ctx, dog.name, nameX, 38, { size: 30, align: 'left', color: PAL.ink, weight: 900, maxWidth: maxName });
  ctx.fillStyle = adopted ? PAL.rose : PAL.mint; roundRect(ctx, tx, ty - th / 2, tw, th, th / 2); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  if (adopted) icon(ctx, 'heart', tx + 13, ty, 12, PAL.coral);
  text(ctx, tag, tx + tw / 2 + (adopted ? 5 : 0), ty + 1, { size: 15, color: PAL.ink });
  const sex = dog.sex === 'girl' ? '♀' : '♂';
  // (always one line; beside the tag a hiding dog's stage of life is left out, so it stays readable)
  const sub = [`${sex} ${ageLabel(dog, now)}`, !(below && dog.hiding) && stageOf(dog, now).label, dog.hiding && 'hiding'].filter(Boolean).join(' · ');
  const subX = below ? tx + tw + 10 : nameX;
  text(ctx, sub, subX, 79, { size: 18, align: 'left', color: dog.hiding ? '#6a7fb0' : PAL.cocoa, weight: 800, maxWidth: W - 42 - (dogs.length - 1) * 54 - 36 - subX, oneLine: true });
  // need bars, 3 x 2: icon, a readable label above (never on the coloured fill), then the bar.
  const n = dog.needs;
  const bars = [
    ['hunger', n.hunger, 'bone', '#e8b25a', 'Food'], ['thirst', n.thirst, 'drop', '#6cb7e6', 'Water'], ['clean', n.clean, 'sparkle', '#8fd0f2', 'Clean'],
    ['energy', n.energy, 'bolt', '#ffd34d', 'Energy'], ['fun', n.fun, 'ball', '#a6cf5a', 'Fun'], ['bond', dog.bond, 'heart', '#f27a96', 'Bond'],
  ];
  const hf = rewardState(scene, dog, bars, t);
  const cw = (W - 44) / 3;
  bars.forEach(([key, v, ic, c, label], i) => {
    const x = 20 + (i % 3) * cw, y = 112 + Math.floor(i / 3) * 37, bw = cw - 12;
    const pu = hf.pulse[key] || 0;
    if (pu > 0.01) { // warm glow + a little swell when the bar grows
      ctx.save(); ctx.globalAlpha = pu * 0.75; ctx.fillStyle = PAL.butter;
      roundRect(ctx, x + 22, y - 3, bw - 18, 34, 12); ctx.fill(); ctx.restore();
    }
    ctx.save();
    const sc = 1 + pu * 0.06, cx = x + bw / 2, cy = y + 16;
    ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
    statBar(ctx, x, y, bw, hf.disp[key], v, ic, c, label, t);
    ctx.restore();
  });
  // One combined chip per action ("+5 Food  +6 Fun"), set beside the dog's face (never over it, nor over the words
  // floating off the dog), rising a little as it appears.
  const ticks = hf.ticks.filter(tk => tk.t < 1.8);
  if (ticks.length) {
    const order = ['hunger', 'thirst', 'clean', 'energy', 'fun', 'bond'];
    ticks.sort((p, q) => order.indexOf(p.key) - order.indexOf(q.key));
    ctx.save(); ctx.font = font(19, 900);
    const parts = ticks.map(tk => ({ tk, w: ctx.measureText(tk.txt).width + 26 }));
    const cw = parts.reduce((s2, q) => s2 + q.w, 0) + (parts.length - 1) * 8 + 22, ch = 38;
    const faces = scene.faceCircles ? scene.faceCircles() : [], an = scene.tickAnchor ? scene.tickAnchor() : null;
    const yTop = HUD_H + 56, yBot = (scene.bottomY ? scene.bottomY() : 900) - 12;
    const f0 = faces.find(f => f.active) || (an ? { x: an.x, y: an.y, r: 50 } : null);
    const cands = f0 ? [[f0.x + f0.r + cw / 2 + 10, f0.y - f0.r * 0.4], [f0.x - f0.r - cw / 2 - 10, f0.y - f0.r * 0.4], [f0.x, f0.y - f0.r - ch / 2 - 14], [f0.x + f0.r * 0.6 + cw / 2, f0.y - f0.r - ch / 2 - 6], [f0.x, f0.y + f0.r + ch / 2 + 14], [W / 2, yTop + ch / 2 + 4]] : [[W / 2, yTop + ch / 2 + 40]];
    const rects = (scene.fx && scene.fx.rects) || [];
    const bad = (x, y) => x - cw / 2 < 8 || x + cw / 2 > W - 8 || y - ch / 2 < yTop || y + ch / 2 > yBot
      || faces.some(f => Math.abs(x - f.x) < cw / 2 + f.r * 0.85 && Math.abs(y - f.y) < ch / 2 + f.r * 0.85)
      || rects.some(r => x + cw / 2 > r.x0 && x - cw / 2 < r.x1 && y + ch / 2 > r.y0 && y - ch / 2 < r.y1);
    let pick = cands.find(([x, y]) => !bad(x, y)) || cands.find(([x, y]) => !bad(clampN(x, cw / 2 + 8, W - cw / 2 - 8), clampN(y, yTop + ch / 2, yBot - ch / 2))) || cands[cands.length - 1];
    let [x, y] = pick; x = clampN(x, cw / 2 + 8, W - cw / 2 - 8); y = clampN(y, yTop + ch / 2, yBot - ch / 2);
    // stay put once placed, unless the spot goes bad (no jitter as the dog moves a little)
    const prev = scene._chip;
    if (prev && ticks.some(tk => tk.t > 0.05) && !bad(prev.x, prev.y)) { x = prev.x; y = prev.y; }
    scene._chip = { x, y };
    const age = Math.min(...ticks.map(tk => tk.t)), oldest = Math.max(...ticks.map(tk => tk.t));
    const k = Math.min(1, age * 8 + 0.4, (1.8 - oldest) * 3), pop = 1 + Math.max(0, 0.25 - age) * 0.9;
    rects.push({ x0: x - cw / 2, x1: x + cw / 2, y0: y - ch / 2, y1: y + ch / 2 });
    ctx.globalAlpha = Math.max(0, k); ctx.translate(x, y - Math.min(1, oldest * 2) * 6); ctx.scale(pop, pop);
    ctx.fillStyle = 'rgba(59,42,34,0.18)'; roundRect(ctx, -cw / 2 + 2, -ch / 2 + 3, cw, ch, ch / 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,250,240,0.96)'; roundRect(ctx, -cw / 2, -ch / 2, cw, ch, ch / 2); ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    let px = -cw / 2 + 11;
    for (const { tk, w } of parts) {
      const bi = bars.find(b => b[0] === tk.key);
      if (bi) icon(ctx, bi[2], px + 10, 1, 19, bi[2] === 'heart' ? PAL.coral : undefined);
      ctx.fillStyle = tk.color; ctx.fillText(tk.txt, px + 22, 1);
      px += w + 8;
    }
    ctx.restore();
  } else scene._chip = null;
}
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

// One need: icon, label in ink on the cream panel, then a chunky bar underneath.
function statBar(ctx, x, y, w, disp, v, ic, color, label, t) {
  const value = Math.max(0, Math.min(100, +disp || 0)), low = v < 25;
  icon(ctx, ic, x + 12, y + 17 + (low && !ui.reduceMotion ? Math.sin(t * 8) * 1.5 : 0), 25);
  text(ctx, label, x + 30, y + 4, { size: 16.5, align: 'left', color: low ? '#c0392b' : PAL.ink, weight: 900 });
  const bx = x + 30, by = y + 17, bw = w - 30, bh = 13;
  ctx.save();
  ctx.fillStyle = 'rgba(90,61,49,0.14)'; roundRect(ctx, bx, by, bw, bh, bh / 2); ctx.fill();
  const fw = Math.max(bh, bw * value / 100), c = low ? PAL.coral : color;
  ctx.fillStyle = c; roundRect(ctx, bx, by, fw, bh, bh / 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; roundRect(ctx, bx + 4, by + 2.5, Math.max(4, fw - 8), 3.5, 1.75); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, bx, by, bw, bh, bh / 2); ctx.stroke();
  ctx.restore();
}

// Track gains per stat: displayed values ease up, gains collect into ticks and bar pulses.
function rewardState(scene, dog, bars, t) {
  const hf = scene.hudFx ??= { id: null };
  if (hf.id !== dog.id) {
    Object.assign(hf, { id: dog.id, t, last: {}, disp: {}, acc: {}, accT: {}, lastTick: {}, pulse: {}, ticks: [] });
    for (const [k, v] of bars) { hf.last[k] = v; hf.disp[k] = v; hf.acc[k] = 0; hf.lastTick[k] = -9; }
  }
  const dt = Math.max(0, Math.min(0.1, t - hf.t)); hf.t = t;
  for (const [k, v, , c, label] of bars) {
    const d = v - hf.last[k]; hf.last[k] = v;
    if (d > 0.0005) { hf.acc[k] += d; hf.accT[k] = t; }
    hf.disp[k] += (v - hf.disp[k]) * Math.min(1, dt * (v > hf.disp[k] ? 3 : 8));
    const acc = hf.acc[k];
    if ((acc >= 1 && t - hf.lastTick[k] > 0.5) || (acc >= 0.25 && t - hf.accT[k] > 0.6)) {
      const prev = hf.ticks.find(tk => tk.key === k && tk.t < 1.2); // keep adding to a fresh tick instead of stacking
      if (prev) { prev.n += acc; prev.t = Math.min(prev.t, 0.15); prev.txt = `+${Math.max(1, Math.round(prev.n))} ${label}`; }
      else hf.ticks.push({ key: k, t: 0, n: acc, txt: `+${Math.max(1, Math.round(acc))} ${label}`, color: shadeDark(c) });
      hf.pulse[k] = 1; hf.acc[k] = 0; hf.lastTick[k] = t;
    }
    hf.pulse[k] = Math.max(0, (hf.pulse[k] || 0) - dt * 1.6);
  }
  for (const tk of hf.ticks) tk.t += dt;
  hf.ticks = hf.ticks.filter(tk => tk.t < 1.8);
  return hf;
}
const shadeDark = c => ({ '#e8b25a': '#825610', '#6cb7e6': '#1f5f8e', '#8fd0f2': '#22678c', '#ffd34d': '#785c00', '#a6cf5a': '#436e17', '#f27a96': '#a82f4f' }[c] || PAL.terracotta);

// ---- action icons (drawn on top of ui.button) ----
export function actionIcon(ctx, name, x, y, s = 1, t = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  switch (name) {
    case 'feed': drawBowl(ctx, 0, 12, 'food', 1); break;
    case 'water': drawBowl(ctx, 0, 12, 'water', 1, { t }); break;
    case 'brush':
      ctx.rotate(-0.6);
      ctx.fillStyle = '#c8935e'; roundRect(ctx, -4, -2, 8, 24, 4); ctx.fill();
      ctx.fillStyle = PAL.coral; roundRect(ctx, -14, -16, 28, 14, 6); ctx.fill();
      ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2;
      for (let i = -10; i <= 10; i += 4) { ctx.beginPath(); ctx.moveTo(i, -16); ctx.lineTo(i, -22); ctx.stroke(); }
      break;
    case 'bath':
      ctx.fillStyle = '#8fd0f2'; roundRect(ctx, -9, -12, 18, 26, 6); ctx.fill();
      ctx.fillStyle = '#fff'; roundRect(ctx, -6, -2, 12, 9, 3); ctx.fill();
      ctx.fillStyle = PAL.coral; ctx.fillRect(-4, -18, 8, 7);
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.strokeStyle = '#6cb7e6'; ctx.lineWidth = 1.5;
      for (const [bx, by, br] of [[12, -14, 5], [16, -4, 3.5], [-14, -16, 4]]) { ctx.beginPath(); ctx.arc(bx, by + Math.sin(t * 3 + bx) * 1.5, br, 0, 7); ctx.fill(); ctx.stroke(); }
      break;
    case 'play': drawToy(ctx, 'ball', -6, 4, 1); drawToy(ctx, 'squeaky', 10, -6, 0.75); break;
    case 'cuddle':
      icon(ctx, 'heart', 0, 2, 30, PAL.coral);
      ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(-5, -3, 3, 0, 7); ctx.fill();
      break;
    case 'call': // whistle
      ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.arc(-2, 4, 10, 0, 7); ctx.fill(); ctx.fillRect(-2, -6, 18, 9);
      ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(-2, 4, 10, 0, 7); ctx.stroke(); ctx.strokeRect(-2, -6, 18, 9);
      ctx.fillStyle = PAL.cocoa; ctx.beginPath(); ctx.arc(-2, 4, 3, 0, 7); ctx.fill();
      ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(14, -8, 8 + i * 5, -1.2, -0.4); ctx.stroke(); }
      break;
    case 'treat': icon(ctx, 'bone', 0, 0, 30, '#e8c08c'); break;
  }
  ctx.restore();
}
