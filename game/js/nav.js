// Bottom navigation bar shared by the main scenes. Call drawNav(ctx, 'home') at the end of draw().
// Tabs register themselves in the ui button registry (ids 'nav_<scene>'), so taps, pressButton and
// dialogs behave exactly like ui.button. A red dot appears on Foster when there is unread mail or a
// waiting foster offer. "Settings" is the last tab, styled exactly like the others (id 'nav_settings'), and
// opens openSettings(): sound on/off, music and effects volume (audio.js), vibration and text size (ui.prefs),
// replay intro, credits (font and sound licences), save info, Back up save (copy a code), Restore save
// (paste a code) and Reset game (double confirm; the old save is kept as a local backup copy).
import { game } from './game.js';
import { ui, PAL, text, icon, roundRect, shade } from './ui.js';
import { W, H } from './config.js';
import { migrate, newGame, simulateTime } from './state.js';

export const NAV_H = 104;
const ITEMS = [
  { id: 'home', label: 'Home', icon: 'house', color: PAL.peach },
  { id: 'walk', label: 'Walk', icon: 'paw', color: PAL.sage },
  { id: 'training', label: 'Tricks', icon: 'star', color: PAL.butter },
  { id: 'contest', label: 'Contests', icon: 'trophy', color: PAL.sky },
  { id: 'shop', label: 'Shop', icon: 'bag', color: PAL.rose },
  { id: 'foster', label: 'Foster', icon: 'heart', color: PAL.lilac },
  { id: 'settings', label: 'Settings', icon: 'gear', color: PAL.cream, action: () => openSettings() },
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

  const bw = W / ITEMS.length, badgeN = fosterBadge();
  ITEMS.forEach((it, i) => {
    const sel = it.id === current;
    const cx = i * bw + bw / 2;
    const a = anim[it.id] = (anim[it.id] ?? (sel ? 1 : 0)) + ((sel ? 1 : 0) - (anim[it.id] ?? 0)) * 0.25;
    const b = { id: 'nav_' + it.id, x: i * bw + 3, y: top + 6, w: bw - 6, h: NAV_H - 8, label: it.label, on: it.action ? undefined : sel, onTap: it.action || (() => { if (!sel) game.go(it.id); }) };
    ui._frame.push(b);
    const down = ui.pressed && ui.pressed.id === b.id && ui.pressedInside;
    const cy = top + 44 - a * 14 + (down ? 3 : 0);
    const r = 24 + a * 6 - (down ? 2 : 0);
    // bubble
    ctx.fillStyle = 'rgba(59,42,34,0.16)'; ctx.beginPath(); ctx.arc(cx, cy + 4, r, 0, Math.PI * 2); ctx.fill();
    const bg = ctx.createLinearGradient(0, cy - r, 0, cy + r);
    const base = sel ? it.color : PAL.cream;
    bg.addColorStop(0, shade(base, 0.3)); bg.addColorStop(1, base);
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = sel ? PAL.cocoa : 'rgba(90,61,49,0.55)'; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(cx - r * 0.2, cy - r * 0.45, r * 0.5, r * 0.22, -0.2, 0, Math.PI * 2); ctx.fill();
    const wob = sel && !ui.reduceMotion ? Math.sin(t * 3) * 0.06 : 0;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(wob);
    icon(ctx, it.icon, 0, 0, 28 + a * 6);
    ctx.restore();
    text(ctx, it.label, cx, H - 15, { size: 16.5, color: sel ? PAL.terracotta : PAL.cocoa, weight: sel ? 900 : 800, maxWidth: bw - 4 });
    if (it.id === 'settings' && game.audio && game.audio.muted) { // small muted mark
      const bx = cx + r * 0.72, by = cy - r * 0.72;
      ctx.beginPath(); ctx.arc(bx, by, 11, 0, Math.PI * 2); ctx.fillStyle = PAL.cream; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
      icon(ctx, 'soundOff', bx, by, 15);
    }
    if (it.id === 'foster' && badgeN > 0) {
      const bx = cx + r * 0.72, by = cy - r * 0.72, p = ui.reduceMotion ? 1 : 1 + Math.sin(t * 5) * 0.1;
      ctx.beginPath(); ctx.arc(bx, by, 11 * p, 0, Math.PI * 2); ctx.fillStyle = PAL.badge; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.white; ctx.stroke();
      text(ctx, badgeN > 9 ? '9+' : String(badgeN), bx, by + 1, { size: 13, color: PAL.white, weight: 900 });
    }
  });
  ctx.restore();
}

// ---- Sound settings dialog (also opened from the title screen) ----
function slider(ctx, id, x, y, w, value, onSet) {
  const h = 26, steps = 10;
  ui.button(ctx, { id: id + '_minus', x: x - 6, y: y - 9, w: 44, h: 44, style: 'round', icon: 'minus', color: PAL.cream, sound: false, onTap: () => onSet(Math.max(0, Math.round(value * 10 - 1) / 10)) });
  ui.button(ctx, { id: id + '_plus', x: x + w - 38, y: y - 9, w: 44, h: 44, style: 'round', icon: 'plus', color: PAL.cream, sound: false, onTap: () => onSet(Math.min(1, Math.round(value * 10 + 1) / 10)) });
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
  // touch or drag anywhere on the track to set the level
  const track = { id: id + '_track', x: tx - 4, y: y - 6, w: tw + 8, h: h + 12, sound: false, onTap() { },
    onDrag(p) { const v = Math.round(Math.max(0, Math.min(1, (p.x - tx) / tw)) * steps) / steps; if (v !== track.v) { track.v = v; onSet(v); } } };
  ui._frame.push(track);
}

// On/off pill switch with a sliding knob.
function toggleSwitch(ctx, id, x, y, on, onTap) {
  const w = 92, h = 44;
  ui._frame.push({ id, x: x - 6, y: y - 4, w: w + 12, h: h + 8, sound: false, on, onTap });
  const k = (toggleSwitch[id] = (toggleSwitch[id] ?? (on ? 1 : 0)) + ((on ? 1 : 0) - (toggleSwitch[id] ?? 0)) * 0.3);
  ctx.save();
  ctx.fillStyle = 'rgba(59,42,34,0.16)'; roundRect(ctx, x + 1, y + 4, w, h, h / 2); ctx.fill();
  ctx.fillStyle = k > 0.5 ? PAL.sage : '#e3d8cc'; roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  text(ctx, on ? 'On' : 'Off', on ? x + 30 : x + w - 30, y + h / 2 + 1, { size: 16, weight: 900, color: on ? PAL.ink : PAL.cocoa });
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
    ui._frame.push({ id: id + '_' + v, x: sx, y: y - 4, w: sw, h: h + 8, sound: false, on: sel, onTap: () => onSet(v) });
    if (sel) { ctx.fillStyle = PAL.butter; roundRect(ctx, sx + 4, y + 4, sw - 8, h - 8, (h - 8) / 2); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; ctx.stroke(); }
    text(ctx, label, sx + sw / 2, y + h / 2 + 1, { size: sz || 16, weight: 900, color: sel ? PAL.ink : PAL.cocoa, maxWidth: sw - 14 });
  });
  ctx.restore();
}
function rowLabel(ctx, ic, label, x, y, color) {
  icon(ctx, ic, x + 14, y, 26, color);
  text(ctx, label, x + 38, y + 1, { size: 20, align: 'left', weight: 900, color: PAL.ink });
}

const CREDITS = 'Fonts: Nunito (The Nunito Project Authors) and Baloo 2 (The Baloo 2 Project Authors, Ek Type), SIL Open Font License 1.1.\n\n' +
  'Dog barks: real recordings dedicated to the public domain (CC0) on Freesound by nfrae, LittleBigSounds, fabiopx, magnus589, ' +
  'UnderlinedDesigns, felix.blume, esperri, ahill86, davidmenke, zeshoog, MisterTood and Mewsel, via the ESC-50 dataset ' +
  '(K. J. Piczak, CC BY 3.0). Sources and links: sounds/LICENSES.md.\n\n' +
  'Music and all other sounds are made live by the game with Web Audio. Original to DogGame.\n\n' +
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
  const days = st.createdAt ? Math.max(1, Math.ceil((now - st.createdAt) / 86400e3)) : 1;
  const dogs = Array.isArray(st.dogs) ? st.dogs.length : 0;
  return `Your game saves itself on this phone every few seconds and whenever you leave.\n\n` +
    `Last saved: ${st.savedAt ? ago(now - st.savedAt) : 'not yet'}\n` +
    `Dogs at home: ${dogs}\n` +
    `Fostering for: ${days} day${days === 1 ? '' : 's'}\n\n` +
    `App updates install over the top and keep your dogs and progress (older saves upgrade automatically). ` +
    `Uninstalling or clearing the app's data deletes it, so use Back up to keep a copy.`;
}

export function openSettings() {
  const au = game.audio;
  au && au.unlock && au.unlock();
  ui.dialog({
    title: 'Settings', icon: 'gear', w: 480, h: 768, dismissable: true,
    buttons: [{ id: 'settings_done', label: 'Done' }],
    draw(ctx, x, y, w, h) {
      const lx = x + 30, rx = x + w - 30, rw = w - 60;
      const gap = 58;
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
        ry += 82;
        rowLabel(ctx, 'paw', 'Dog & effects', lx, ry + 4, PAL.terracotta);
        text(ctx, Math.round(au.sfxVolume * 100) + '%', rx, ry + 4, { size: 17, align: 'right', weight: 800, color: PAL.cocoa });
        slider(ctx, 'settings_sfx', lx, ry + 28, rw, au.sfxVolume, v => { au.sfxVolume = v; au.play('bark', { count: 1 }); });
        ry += 78;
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
        ['settings_intro', 'Help', 'info', () => openHelp()],
        ['settings_credits', 'Credits', 'star', () => ui.dialog({ title: 'Credits', icon: 'heart', body: CREDITS, w: 470, buttons: [{ id: 'credits_ok', label: 'Lovely!' }], dismissable: true })],
        ['settings_save', 'My save', 'house', () => ui.dialog({ title: 'Your save', icon: 'house', body: saveInfoText(), w: 470, buttons: [{ id: 'saveinfo_ok', label: 'OK' }], dismissable: true })],
      ];
      pages.forEach(([id, label, ic, fn], i) => ui.button(ctx, { id, x: lx + i * (bw + 10), y: ry, w: bw, h: bh, label, icon: ic, style: 'secondary', size: 18, onTap: fn }));
      ry += bh + 12;
      const saves = [
        ['settings_backup', 'Back up', 'mail', () => backupSave()],
        ['settings_restore', 'Restore', 'dog', () => restoreSave()],
        ['settings_reset', 'Reset', 'close', () => confirmReset()],
      ];
      saves.forEach(([id, label, ic, fn], i) => ui.button(ctx, { id, x: lx + i * (bw + 10), y: ry, w: bw, h: bh, label, icon: ic, style: 'secondary', size: 18,
        color: id === 'settings_reset' ? '#f6d6cf' : undefined, iconColor: id === 'settings_reset' ? PAL.terracotta : undefined, onTap: fn }));
      ry += bh + 12;
      ui.button(ctx, { id: 'settings_newdogs', x: lx, y: ry, w: rw, h: bh, label: 'Compare new and old dogs', icon: 'paw', style: 'secondary', size: 18, onTap: () => { ui.dialogStack.length = 0; game.go('newdogs'); } });
    },
  });
}

// Two short pages, so the text also fits a small phone with Large text.
const HELP = [`Care: fill the lowest bar first. The buttons under your dog feed, wash and play with them. Stroke them to build Bond.

Tricks: lift, circle or drag the treat as shown. Later you draw a sign instead. At home, hold a finger on the empty floor, then draw it.`,
`Walks: trace a loop on the map that starts and ends at Home. You can sell what you find at the Swap cart.

Contests: bring a rested dog and win coins. Practice first: it uses no entry.

Foster Centre: when all five ticks are done, families ask to meet your dog.`];
function openHelp(page = 0) {
  ui.dialog({ title: 'How to play', icon: 'paw', body: HELP[page], w: 490, dismissable: true,
    buttons: page ? [{ id: 'help_intro', label: 'Replay intro', style: 'secondary', onTap: () => confirmReplayIntro() }, { id: 'help_ok', label: 'Got it' }]
      : [{ id: 'help_close', label: 'Close', style: 'secondary' }, { id: 'help_next', label: 'Next', onTap: () => openHelp(1) }] });
}

function confirmReplayIntro() {
  ui.dialog({
    title: 'Replay the intro?', icon: 'play', dismissable: true, w: 470,
    body: 'Meet Mari at the rescue again and see how fostering works. Your dogs, coins and progress stay just as they are.',
    buttons: [{ id: 'replay_no', label: 'Not now' }, { id: 'replay_yes', label: 'Replay', icon: 'play',
      onTap: () => {
        ui.dialogStack.length = 0; // close the settings dialog underneath too
        game.go('intro', { replay: true });
      } }],
  });
}

// ---- Save backup / restore / reset ----
const SAVE_PREFIX = 'DOGGAME-SAVE-1:';
const LOCAL_KEY = 'doggame.save.v1';
export function saveCode(state = game.state) {
  const json = JSON.stringify(state);
  return SAVE_PREFIX + btoa(unescape(encodeURIComponent(json)));
}
export function parseSaveCode(code) {
  code = String(code || '').trim();
  let json = code;
  if (code.startsWith(SAVE_PREFIX)) json = decodeURIComponent(escape(atob(code.slice(SAVE_PREFIX.length).replace(/\s+/g, ''))));
  const s = JSON.parse(json);
  if (!s || typeof s !== 'object' || !Array.isArray(s.dogs)) throw new Error('not a DogGame save');
  return s;
}
// What only playing changes. Time alone changes the rest (needs, offers, letters), and lets a bond fall but never rise.
const madeBy = s => JSON.stringify([s.money, s.pawPoints, s.fosterStars, s.inventory, s.decor, s.alumni?.length,
  s.dogs.map(d => d && [d.id, d.name, d.tricks, { ...d.stats, daysCared: 0 }, d.headwear || 0, d.accessory || 0, Object.values(d.skills || {}).filter(Boolean)])]);
const bondSum = s => s.dogs.reduce((n, d) => n + (d?.bond || 0), 0);
const isNew = s => !s.dogs.length && !s.flags?.introDone;
const unplayed = s => isNew(s) || (!!s.restored && s.restored.made === madeBy(s) && bondSum(s) <= s.restored.bond);
// A game nobody played since it was started or restored must not hide the real one. Undo does keep it, so an undo can be undone.
function keepLocalCopy(undo) {
  const kept = lastCopy();
  if (!undo && kept && !isNew(parseSaveCode(kept)) && unplayed(game.state)) return;
  try { localStorage.setItem(LOCAL_KEY + '.backup.' + Date.now(), JSON.stringify(game.state)); } catch { }
}
function closeAllDialogs() { ui.dialogStack.length = 0; ui.pressed = null; }

// A small DOM sheet over the canvas: canvas text cannot be selected, copied or pasted into.
function domSheet({ title, note, value = '', placeholder = '', readOnly = false, buttons }) {
  const old = document.getElementById('dg-sheet'); if (old) old.remove();
  const wrap = document.createElement('div'); wrap.id = 'dg-sheet'; wrap.className = 'dg-sheet';
  wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'dg-title');
  const card = document.createElement('div'); card.className = 'dg-card';
  const h = document.createElement('h2'); h.id = 'dg-title'; h.textContent = title; card.appendChild(h);
  if (note) { const p = document.createElement('p'); p.textContent = note; card.appendChild(p); }
  const ta = document.createElement('textarea'); ta.value = value; ta.placeholder = placeholder; ta.readOnly = readOnly; ta.spellcheck = false; ta.rows = 7; ta.setAttribute('aria-label', title);
  card.appendChild(ta);
  // messages show inside the sheet: a toast would sit under its dark layer
  const msg = document.createElement('p'); msg.className = 'dg-msg'; msg.setAttribute('role', 'status'); card.appendChild(msg);
  const say = (str, bad = false) => { msg.textContent = str; msg.classList.toggle('bad', bad); };
  ta.addEventListener('input', () => say(''));
  const row = document.createElement('div'); row.className = 'dg-row';
  const close = () => { wrap.remove(); };
  for (const b of buttons) {
    const el = document.createElement('button'); el.textContent = b.label; if (b.primary) el.className = 'primary';
    el.onclick = () => { game.audio && game.audio.play(b.sound || 'tap'); if (b.onTap(ta, say) !== false) close(); };
    row.appendChild(el);
  }
  card.appendChild(row); wrap.appendChild(card);
  wrap.addEventListener('pointerdown', e => e.stopPropagation());
  if (!readOnly) addCopyButton(card, ta);
  document.body.appendChild(wrap);
  if (readOnly) { ta.focus(); ta.select(); } else ta.focus();
  return { ta, say };
}
// Closes the sheet if it is open (back button, Escape).
export function closeSheet() { const el = document.getElementById('dg-sheet'); if (el) el.remove(); return !!el; }
async function copyText(str, ta) {
  try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(str); return true; } } catch { }
  try { if (ta) { ta.focus(); ta.select(); return document.execCommand('copy'); } } catch { }
  return false;
}
export function backupSave() {
  game.save();
  const code = saveCode();
  const sheet = domSheet({ title: 'Back up your save', readOnly: true, value: code,
    note: 'This code is your whole game. Keep it somewhere safe (a note or an email to yourself). Paste it into Restore on any phone to get your dogs back.',
    buttons: [{ label: 'Copy code', primary: true, onTap: (ta, say) => { copyText(code, ta).then(ok => say(ok ? 'Save code copied!' : 'Select the code and copy it')); return false; } },
      { label: 'Done', sound: 'close', onTap: () => { } }] });
  copyText(code, sheet.ta).then(ok => { if (ok) sheet.say('Save code copied!'); });
}
export function restoreSave(value = '') {
  domSheet({ title: 'Restore a save', value, placeholder: 'Paste your backup code here', note: 'Paste the code you saved with Back up.',
    buttons: [{ label: 'Cancel', sound: 'close', onTap: () => { } },
      { label: 'Restore', primary: true, onTap: (ta, say) => {
        let s; try { s = parseSaveCode(ta.value); } catch { say(ta.value.trim() ? "That code doesn't look like a DogGame save. Check that you copied all of it." : 'Paste your backup code first.', true); game.audio && game.audio.play('buzz'); return false; }
        const names = s.dogs.map(d => d && d.name).filter(Boolean).slice(0, 3).join(', ');
        ui.dialog({ title: 'Restore this save?', icon: 'house', w: 470, dismissable: true,
          body: `Found ${s.dogs.length} dog${s.dogs.length === 1 ? '' : 's'}${names ? ' (' + names + ')' : ''} and ${s.money ?? 0} coins. Your current game will be replaced (a copy of it is kept on this phone).`,
          buttons: [{ id: 'restore_no', label: 'Cancel', onTap: () => restoreSave(ta.value) }, { id: 'restore_yes', label: 'Restore', icon: 'check', onTap: () => applySave(s, ta.value === lastCopy()) }] });
      } }] });
}
function applySave(s, undo) {
  keepLocalCopy(undo);
  const now = game.now();
  game.state = migrate(s, now);
  try { simulateTime(game.state, now); } catch { }
  if (!undo) game.state.restored = { made: madeBy(game.state), bond: bondSum(game.state) };
  game.save(); closeAllDialogs();
  game.go('title');
  ui.toast('Save restored. Welcome back!', { icon: 'heart', important: true });
}
// Restoring and resetting keep a copy of the game they replace. The Restore box can bring the latest one back.
// The latest that can be read, as a code: loadState also keeps saves here that it couldn't read.
function lastCopy() {
  try {
    for (const k of Object.keys(localStorage).filter(k => k.startsWith(LOCAL_KEY + '.backup.')).sort().reverse()) {
      const raw = localStorage.getItem(k); try { parseSaveCode(raw); } catch { continue; }
      return SAVE_PREFIX + btoa(unescape(encodeURIComponent(raw)));
    }
  } catch { }
  return null;
}
function addCopyButton(card, ta) {
  const code = lastCopy(); if (!code) return;
  const el = document.createElement('button'); el.textContent = 'Use the copy kept on this phone';
  el.style.cssText = 'width:100%;min-height:44px;margin-top:8px;border:2px solid #5a3d31;border-radius:12px;background:#fff;color:#3b2a22;font:800 15px Nunito,sans-serif';
  el.onclick = () => { game.audio && game.audio.play('tap'); ta.value = code; ta.dispatchEvent(new Event('input')); el.textContent = 'Copy added. Now tap Restore.'; };
  card.insertBefore(el, card.lastChild);
}
export function confirmReset() {
  ui.dialog({ title: 'Reset the whole game?', icon: 'info', w: 470, dismissable: true,
    body: 'This starts over from the very beginning: your dogs, coins and progress will be gone. Back up first if you might want them again.',
    buttons: [{ id: 'reset_no', label: 'Cancel' }, { id: 'reset_next', label: 'Reset...', color: '#f6d6cf', onTap: () => {
      ui.dialog({ title: 'Are you really sure?', icon: 'heart', w: 470, dismissable: true,
        body: 'Last check: "Yes, reset" starts a brand-new game right away. (One copy of the old game stays on this phone: Settings, then Restore.)',
        // swapped order on purpose: a double tap lands on "Keep my game"
        buttons: [{ id: 'reset_yes', label: 'Yes, reset', style: 'secondary', color: '#f6d6cf', onTap: () => {
          keepLocalCopy();
          game.state = newGame(game.now()); game.save(); closeAllDialogs(); game.go('title');
          ui.toast('A fresh start!', { icon: 'sparkle' });
        } }, { id: 'reset_keep', label: 'Keep my game', style: 'primary' }] });
    } }] });
}
