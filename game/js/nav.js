// Bottom navigation bar shared by the main scenes. Call drawNav(ctx, 'home') at the end of draw().
// Tabs register themselves in the ui button registry (ids 'nav_<scene>'), so taps, pressButton and
// dialogs behave exactly like ui.button. A red dot appears on Foster when there is unread mail or a
// waiting foster offer. A gear "Settings" button sits at the bar's right end on every main scene and opens
// openSettings(): sound on/off, music and effects volume (audio.js), vibration and text size (ui.prefs),
// replay intro, credits (font and sound licences) and save info.
import { game } from './game.js';
import { ui, PAL, text, icon, roundRect, shade } from './ui.js';
import { W, H } from './config.js';

export const NAV_H = 104;
const GEAR_W = 60; // right-hand column of the bar for the Settings button
const ITEMS = [
  { id: 'home', label: 'Home', icon: 'house', color: PAL.peach },
  { id: 'walk', label: 'Walk', icon: 'paw', color: PAL.sage },
  { id: 'training', label: 'Tricks', icon: 'star', color: PAL.butter },
  { id: 'contest', label: 'Contests', icon: 'trophy', color: PAL.sky },
  { id: 'shop', label: 'Shop', icon: 'bag', color: PAL.rose },
  { id: 'foster', label: 'Foster', icon: 'heart', color: PAL.lilac },
];
const anim = {}; // id -> selection amount 0..1 (smooth)

function fosterBadge() {
  try {
    const s = game.state || {};
    const unread = Array.isArray(s.mail) ? s.mail.filter(m => m && !m.read).length : 0;
    const offers = s.foster && Array.isArray(s.foster.offers) ? s.foster.offers.length : 0;
    return unread + offers;
  } catch { return 0; }
}

export function drawNav(ctx, current) {
  const top = H - NAV_H, t = ui.time || 0;
  ctx.save();
  // bar: soft shadow, paper fill with a scalloped top edge
  ctx.fillStyle = 'rgba(59,42,34,0.14)'; ctx.fillRect(0, top - 6, W, 8);
  ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, top + 6);
  const sc = 30; for (let x = 0; x < W; x += sc) ctx.quadraticCurveTo(x + sc / 2, top - 4, x + sc, top + 6);
  ctx.lineTo(W, H); ctx.closePath();
  const g = ctx.createLinearGradient(0, top, 0, H); g.addColorStop(0, '#fff3e2'); g.addColorStop(1, PAL.paper);
  ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  // stitched line
  ctx.setLineDash([6, 6]); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(90,61,49,0.25)';
  ctx.beginPath(); ctx.moveTo(10, top + 16); ctx.lineTo(W - 10, top + 16); ctx.stroke(); ctx.setLineDash([]);

  const bw = (W - GEAR_W) / ITEMS.length, badgeN = fosterBadge();
  ITEMS.forEach((it, i) => {
    const sel = it.id === current;
    const cx = i * bw + bw / 2;
    const a = anim[it.id] = (anim[it.id] ?? (sel ? 1 : 0)) + ((sel ? 1 : 0) - (anim[it.id] ?? 0)) * 0.25;
    const b = { id: 'nav_' + it.id, x: i * bw + 3, y: top + 6, w: bw - 6, h: NAV_H - 8, label: it.label, onTap: () => { if (!sel) game.go(it.id); } };
    ui._frame.push(b);
    const down = ui.pressed && ui.pressed.id === b.id && ui.pressedInside;
    const cy = top + 44 - a * 14 + (down ? 3 : 0);
    const r = 25 + a * 6 - (down ? 2 : 0);
    // bubble
    ctx.fillStyle = 'rgba(59,42,34,0.16)'; ctx.beginPath(); ctx.arc(cx, cy + 4, r, 0, Math.PI * 2); ctx.fill();
    const bg = ctx.createLinearGradient(0, cy - r, 0, cy + r);
    const base = sel ? it.color : PAL.cream;
    bg.addColorStop(0, shade(base, 0.3)); bg.addColorStop(1, base);
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = sel ? PAL.cocoa : 'rgba(90,61,49,0.55)'; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(cx - r * 0.2, cy - r * 0.45, r * 0.5, r * 0.22, -0.2, 0, Math.PI * 2); ctx.fill();
    const wob = sel ? Math.sin(t * 3) * 0.06 : 0;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(wob);
    icon(ctx, it.icon, 0, 0, 28 + a * 6);
    ctx.restore();
    text(ctx, it.label, cx, H - 15, { size: sel ? 16 : 15, color: sel ? PAL.terracotta : PAL.cocoa, weight: sel ? 900 : 800, maxWidth: bw - 4 });
    if (it.id === 'foster' && badgeN > 0) {
      const bx = cx + r * 0.72, by = cy - r * 0.72, p = 1 + Math.sin(t * 5) * 0.1;
      ctx.beginPath(); ctx.arc(bx, by, 11 * p, 0, Math.PI * 2); ctx.fillStyle = '#e8563f'; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.white; ctx.stroke();
      text(ctx, badgeN > 9 ? '9+' : String(badgeN), bx, by + 1, { size: 13, color: PAL.white, weight: 900 });
    }
  });
  // Settings button (right end of the bar): a gear, labelled "Settings"; a small muted mark when sound is off
  const gx = W - GEAR_W + 7, gy = top + 26;
  ctx.fillStyle = 'rgba(90,61,49,0.18)'; ctx.fillRect(W - GEAR_W - 1, top + 26, 2, NAV_H - 44);
  const au = game.audio;
  ui.button(ctx, { id: 'nav_settings', x: gx, y: gy, w: 44, h: 44, style: 'round', icon: 'gear', color: PAL.cream, onTap: () => openSettings() });
  if (au && au.muted) { ctx.save(); ctx.beginPath(); ctx.arc(gx + 40, gy + 6, 11, 0, Math.PI * 2); ctx.fillStyle = PAL.cream; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; ctx.stroke(); icon(ctx, 'soundOff', gx + 40, gy + 6, 15); ctx.restore(); }
  text(ctx, 'Settings', gx + 22, H - 15, { size: 13, color: PAL.cocoa, weight: 800, maxWidth: GEAR_W - 4 });
  ctx.restore();
}

// ---- Sound settings dialog (also opened from the title screen) ----
function slider(ctx, id, x, y, w, value, onSet) {
  const h = 26, steps = 10;
  ui.button(ctx, { id: id + '_minus', x: x, y: y - 6, w: 38, h: 38, style: 'round', icon: 'minus', color: PAL.cream, sound: false, onTap: () => onSet(Math.max(0, Math.round(value * 10 - 1) / 10)) });
  ui.button(ctx, { id: id + '_plus', x: x + w - 38, y: y - 6, w: 38, h: 38, style: 'round', icon: 'plus', color: PAL.cream, sound: false, onTap: () => onSet(Math.min(1, Math.round(value * 10 + 1) / 10)) });
  const tx = x + 50, tw = w - 100;
  ctx.save();
  ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, tx, y + 2, tw, h - 4, (h - 4) / 2); ctx.fill();
  const fw = Math.max(h - 4, tw * value);
  const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, shade(PAL.coral, 0.25)); g.addColorStop(1, PAL.coral);
  if (value > 0) { ctx.fillStyle = g; roundRect(ctx, tx, y + 2, fw, h - 4, (h - 4) / 2); ctx.fill(); }
  ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, tx, y + 2, tw, h - 4, (h - 4) / 2); ctx.stroke();
  for (let i = 1; i < steps; i++) { ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(tx + tw * i / steps - 1, y + 8, 2, h - 16); }
  // knob
  const kx = tx + tw * value;
  ctx.beginPath(); ctx.arc(kx, y + h / 2, 15, 0, Math.PI * 2); ctx.fillStyle = PAL.white; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  icon(ctx, 'paw', kx, y + h / 2 + 1, 16, PAL.terracotta);
  ctx.restore();
  for (let i = 0; i <= steps; i++) { // tap anywhere on the track to set the level
    const sx = tx + tw * (i - 0.5) / steps;
    ui._frame.push({ id: id + '_seg' + i, x: Math.max(tx - 8, sx), y: y - 6, w: tw / steps + (i === 0 || i === steps ? 8 : 0), h: h + 12, sound: false, onTap: () => onSet(i / steps) });
  }
}

// On/off pill switch with a sliding knob.
function toggleSwitch(ctx, id, x, y, on, onTap) {
  const w = 92, h = 44;
  ui._frame.push({ id, x: x - 6, y: y - 4, w: w + 12, h: h + 8, sound: false, onTap });
  const k = (toggleSwitch[id] = (toggleSwitch[id] ?? (on ? 1 : 0)) + ((on ? 1 : 0) - (toggleSwitch[id] ?? 0)) * 0.3);
  ctx.save();
  ctx.fillStyle = 'rgba(59,42,34,0.16)'; roundRect(ctx, x + 1, y + 4, w, h, h / 2); ctx.fill();
  ctx.fillStyle = k > 0.5 ? PAL.sage : '#e3d8cc'; roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  text(ctx, on ? 'On' : 'Off', on ? x + 30 : x + w - 30, y + h / 2 + 1, { size: 16, weight: 900, color: on ? '#2f5d36' : PAL.cocoa });
  const kx = x + h / 2 + k * (w - h);
  ctx.beginPath(); ctx.arc(kx, y + h / 2, h / 2 - 5, 0, Math.PI * 2); ctx.fillStyle = PAL.white; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  icon(ctx, 'paw', kx, y + h / 2 + 1, 15, on ? PAL.terracotta : '#b8aca0');
  ctx.restore();
}
// Two-option segmented control. opts: [[value, label], ...]
function segmented(ctx, id, x, y, w, value, opts, onSet) {
  const h = 44, sw = w / opts.length;
  ctx.save();
  ctx.fillStyle = 'rgba(59,42,34,0.16)'; roundRect(ctx, x + 1, y + 4, w, h, h / 2); ctx.fill();
  ctx.fillStyle = '#efe4d8'; roundRect(ctx, x, y, w, h, h / 2); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  opts.forEach(([v, label, sz], i) => {
    const sx = x + i * sw, sel = v === value;
    ui._frame.push({ id: id + '_' + v, x: sx, y: y - 4, w: sw, h: h + 8, sound: false, onTap: () => onSet(v) });
    if (sel) { ctx.fillStyle = PAL.butter; roundRect(ctx, sx + 4, y + 4, sw - 8, h - 8, (h - 8) / 2); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; ctx.stroke(); }
    text(ctx, label, sx + sw / 2, y + h / 2 + 1, { size: sz || 16, weight: 900, color: sel ? PAL.ink : PAL.cocoa, maxWidth: sw - 14 });
  });
  ctx.restore();
}
function rowLabel(ctx, ic, label, x, y, color) {
  icon(ctx, ic, x + 14, y, 26, color);
  text(ctx, label, x + 38, y + 1, { size: 20, align: 'left', weight: 900, color: PAL.ink });
}

const CREDITS = 'Fonts: Nunito (The Nunito Project Authors) and Baloo 2 (The Baloo 2 Project Authors, Ek Type), both under the SIL Open Font License 1.1.\n\n' +
  'Sounds and music: every bark, whine, chime and tune is made live by the game itself with Web Audio (no recordings). Original to DogGame.\n\n' +
  'Art: every dog, room and icon is drawn by code. Thank you for fostering!';

function ago(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  return Math.round(s / 86400) + ' days ago';
}
function saveInfoText() {
  const st = game.state || {}, now = game.now ? game.now() : Date.now();
  let kb = 0; try { kb = Math.max(1, Math.round(JSON.stringify(st).length / 1024)); } catch { }
  const days = st.createdAt ? Math.max(1, Math.ceil((now - st.createdAt) / 86400e3)) : 1;
  const dogs = Array.isArray(st.dogs) ? st.dogs.length : 0;
  return `Your game saves itself on this phone every few seconds and whenever you leave.\n\n` +
    `Last saved: ${st.savedAt ? ago(now - st.savedAt) : 'not yet'}\n` +
    `Dogs at home: ${dogs}\n` +
    `Fostering for: ${days} day${days === 1 ? '' : 's'}\n` +
    `Save: ${kb} KB, format v${st.version || 1}\n\n` +
    `App updates keep your dogs and progress (older saves upgrade automatically). Uninstalling or clearing the app's data deletes it.`;
}

export function openSettings() {
  const au = game.audio;
  au && au.unlock && au.unlock();
  ui.dialog({
    title: 'Settings', icon: 'gear', w: 480, h: 652, dismissable: true,
    buttons: [{ id: 'settings_done', label: 'Done' }],
    draw(ctx, x, y, w, h) {
      const lx = x + 30, rx = x + w - 30, rw = w - 60;
      const compact = h < 700; // short phones: tighter rows
      const gap = compact ? 58 : 64;
      let ry = y + 128;
      // sound on / off
      rowLabel(ctx, au && au.muted ? 'soundOff' : 'soundOn', 'Sound', lx, ry + 22);
      if (au) toggleSwitch(ctx, 'settings_mute', rx - 92, ry, !au.muted, () => { au.toggleMute(); ui.haptic(8); });
      ry += gap;
      ctx.save(); if (!au || au.muted) ctx.globalAlpha *= 0.45;
      if (au) {
        rowLabel(ctx, 'musicOn', 'Music', lx, ry + 4);
        text(ctx, Math.round(au.musicVolume * 100) + '%', rx, ry + 4, { size: 17, align: 'right', weight: 800, color: PAL.cocoa });
        slider(ctx, 'settings_music', lx, ry + 28, rw, au.musicVolume, v => { au.musicVolume = v; au.play('tick'); });
        ry += compact ? 74 : 80;
        rowLabel(ctx, 'paw', 'Dog & effects', lx, ry + 4, PAL.terracotta);
        text(ctx, Math.round(au.sfxVolume * 100) + '%', rx, ry + 4, { size: 17, align: 'right', weight: 800, color: PAL.cocoa });
        slider(ctx, 'settings_sfx', lx, ry + 28, rw, au.sfxVolume, v => { au.sfxVolume = v; au.play('bark', { count: 1 }); });
        ry += compact ? 70 : 76;
      }
      ctx.restore();
      // divider
      ctx.fillStyle = 'rgba(90,61,49,0.16)'; ctx.fillRect(lx, ry - 6, rw, 2);
      ry += 8;
      rowLabel(ctx, 'bolt', 'Vibration', lx, ry + 22);
      toggleSwitch(ctx, 'settings_vibrate', rx - 92, ry, !!ui.prefs.vibrate, () => { ui.setPref('vibrate', !ui.prefs.vibrate); au && au.play('toggle'); ui.haptic(30); });
      ry += gap;
      rowLabel(ctx, 'info', 'Text size', lx, ry + 22);
      segmented(ctx, 'settings_text', rx - 200, ry, 200, ui.prefs.textSize === 'large' ? 'large' : 'normal', [['normal', 'Normal', 16], ['large', 'Large', 19]],
        v => { ui.setPref('textSize', v); au && au.play('toggle'); });
      ry += gap + 4;
      // extra pages
      const bw = (rw - 20) / 3, bh = 50;
      const pages = [
        ['settings_intro', 'Intro', 'play', () => confirmReplayIntro()],
        ['settings_credits', 'Credits', 'star', () => ui.dialog({ title: 'Credits', icon: 'heart', body: CREDITS, w: 470, buttons: [{ id: 'credits_ok', label: 'Lovely!' }], dismissable: true })],
        ['settings_save', 'Save', 'check', () => ui.dialog({ title: 'Your save', icon: 'house', body: saveInfoText(), w: 470, buttons: [{ id: 'saveinfo_ok', label: 'OK' }], dismissable: true })],
      ];
      pages.forEach(([id, label, ic, fn], i) => ui.button(ctx, { id, x: lx + i * (bw + 10), y: ry, w: bw, h: bh, label, icon: ic, style: 'secondary', size: 18, onTap: fn }));
    },
  });
}

function confirmReplayIntro() {
  const st = game.state;
  ui.dialog({
    title: 'Replay the intro?', icon: 'play', dismissable: true, w: 470,
    body: 'Meet Mari at the rescue again and see how fostering works. Your dogs, coins and progress stay just as they are.',
    buttons: [{ id: 'replay_no', label: 'Not now' }, { id: 'replay_yes', label: 'Replay', icon: 'play',
      onTap: () => {
        ui.dialogStack.length = 0; // close the settings dialog underneath too
        if (st) { st.flags ??= {}; st.flags.introReplay = true; st.flags.introSeen = true; game.save(); }
        game.go('intro', { replay: true });
      } }],
  });
}
