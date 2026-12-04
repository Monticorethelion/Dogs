// Home HUD: dog switcher portraits, name/age/stage/tag, need bars, coins, action-bar icons.
import { game } from '../game.js';
import { W } from '../config.js';
import { ui, PAL, text, panel, roundRect, needBar, icon, font } from '../ui.js';
import { drawDog, dogBounds } from '../dog/render.js';
import { ageLabel, stageOf, moodOf } from '../state.js';
import { drawBowl, drawToy } from '../room.js';

export const HUD_H = 150;

// An invisible tap target that behaves like a ui.button (swallows taps, debug-pressable by id).
export function hitZone(id, x, y, w, h, onTap) { ui._frame.push({ id, x, y, w, h, label: '', onTap, disabled: false }); }

export function drawPortrait(ctx, dog, cx, cy, r, { active = false, t = 0, now } = {}) {
  ctx.save();
  ctx.fillStyle = 'rgba(59,42,34,0.2)'; ctx.beginPath(); ctx.arc(cx, cy + 3, r + 3, 0, 7); ctx.fill();
  ctx.fillStyle = active ? PAL.butter : PAL.paper; ctx.beginPath(); ctx.arc(cx, cy, r + 3, 0, 7); ctx.fill();
  ctx.fillStyle = active ? '#fff3cf' : '#f6ebe0'; ctx.beginPath(); ctx.arc(cx, cy, r - 1, 0, 7); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r - 1, 0, 7); ctx.clip();
  const o = { x: 0, y: 0, scale: 1, view: 'front', pose: 'sit', t, expression: moodOf(dog) < 32 ? 'sad' : 'happy', tailWag: 0.6, now };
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
    ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.arc(ax, ay, 9 * pulse, 0, 7); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = PAL.white; ctx.stroke();
    text(ctx, '!', ax, ay + 1, { size: 14, color: PAL.white });
  }
  ctx.restore();
}

export function drawHud(ctx, scene) {
  const st = game.state, now = game.now(), t = game.time;
  const dog = scene.activeDog(); if (!dog) return;
  panel(ctx, 10, 8, W - 20, HUD_H - 14, { fill: 'rgba(255,246,234,0.96)', r: 24 });
  // portraits (right side), tap to switch
  const dogs = st.dogs.slice(0, 3);
  dogs.forEach((d, i) => {
    const cx = W - 46 - (dogs.length - 1 - i) * 62, cy = 44, r = 25;
    hitZone('dog_' + i, cx - r - 6, cy - r - 6, 2 * r + 12, 2 * r + 12, () => scene.selectDog(d.id));
    drawPortrait(ctx, d, cx, cy + (d.id === dog.id ? -2 : 0), r, { active: d.id === dog.id, t, now });
  });
  // name, tag, age/stage
  const nameX = 28;
  ctx.font = font(30, 900); const nw = ctx.measureText(dog.name).width;
  text(ctx, dog.name, nameX, 34, { size: 30, align: 'left', color: PAL.ink, weight: 900 });
  const adopted = dog.status === 'adopted';
  const tag = adopted ? 'Adopted' : 'Foster';
  ctx.font = font(15, 900); const tw = ctx.measureText(tag).width + 22;
  const tx = nameX + nw + 10;
  ctx.fillStyle = adopted ? PAL.sage : PAL.rose; roundRect(ctx, tx, 22, tw, 24, 12); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  if (adopted) icon(ctx, 'heart', tx + 12, 34, 12, PAL.white);
  text(ctx, tag, tx + tw / 2 + (adopted ? 5 : 0), 35, { size: 15, color: PAL.ink });
  const sex = dog.sex === 'girl' ? '♀' : '♂';
  text(ctx, `${sex} ${ageLabel(dog, now)} · ${stageOf(dog, now).label}`, nameX, 62, { size: 18, align: 'left', color: PAL.cocoa, weight: 800 });
  // need bars, 3 x 2
  const n = dog.needs;
  const bars = [
    [n.hunger, 'bone', '#e8b25a', 'Food'], [n.thirst, 'drop', '#6cb7e6', 'Water'], [n.clean, 'sparkle', '#8fd0f2', 'Clean'],
    [n.energy, 'bolt', '#ffd34d', 'Energy'], [n.fun, 'ball', '#a6cf5a', 'Fun'], [dog.bond, 'heart', '#f27a96', 'Bond'],
  ];
  const cw = (W - 48) / 3;
  bars.forEach(([v, ic, c, label], i) => {
    const x = 22 + (i % 3) * cw, y = 82 + Math.floor(i / 3) * 30;
    needBar(ctx, x, y, cw - 14, v, ic, c);
    text(ctx, label, x + 40, y + 12.5, { size: 11, align: 'left', color: 'rgba(59,42,34,0.75)', weight: 900 });
  });
  // coins chip
  const coins = String(st.money);
  ctx.font = font(18, 900); const cwid = ctx.measureText(coins).width + 46;
  panel(ctx, 12, HUD_H + 2, cwid, 34, { fill: 'rgba(255,246,234,0.92)', r: 17, shadow: false });
  icon(ctx, 'coin', 30, HUD_H + 19, 20);
  text(ctx, coins, 44, HUD_H + 20, { size: 18, align: 'left', color: PAL.ink });
}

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
