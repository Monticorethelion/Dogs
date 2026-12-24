// Screen readers and keyboards. The game is one canvas, so every ui button and ui.zone also exists as an invisible HTML
// button in the same place: TalkBack can find and press it, Tab moves between them and the focused one gets a ring.
// They never take touches (pointer-events: none), so play is unchanged. ui.announce() is spoken from #dg-live.
import { game } from './game.js';
import { ui } from './ui.js';
import { W, H } from './config.js';
import { activeDog } from './state.js';

// Spoken names for buttons drawn with only an icon (anything else falls back to its label, then its id).
const NAMES = {
  cam_overview: 'See the whole room', act_feed: 'Feed', act_water: 'Water', act_brush: 'Brush', act_bath: 'Bath', act_play: 'Play', act_cuddle: 'Cuddle', act_call: 'Call the dogs',
  menu_close: 'Close', d_close: 'Close', sound: 'Settings', key_back: 'Delete letter', event_leave: 'Leave the event', walk_end: 'End the walk',
  intro_back: 'Back', arrive_back: 'Back', wallet: 'Ways to earn coins and paw points', shop_back: 'Back', shop_wallet: 'Ways to earn coins and paw points', shop_bag: 'My bag', talk_next: 'Continue',
  settings_mute: 'Sound on or off', settings_vibrate: 'Vibration on or off', settings_music_minus: 'Music quieter', settings_music_plus: 'Music louder',
  settings_sfx_minus: 'Effects quieter', settings_sfx_plus: 'Effects louder', settings_text_normal: 'Normal text', settings_text_large: 'Large text',
};
const SCENES = { title: 'Title', home: 'Home', walk: 'Walk', training: 'Trick School', contest: 'Contests', shop: 'Market Lane', foster: 'Foster Centre' }; // (the intro reads out its own first line)
const nameOf = b => b.name || NAMES[b.id] || (/[a-z0-9]/i.test(b.label || '') ? String(b.label) : b.icon === 'back' ? 'Back' : String(b.id).replace(/^[a-z]+_/, '').replace(/_/g, ' '));

export function initA11y(canvas) {
  const box = document.getElementById('dg-a11y'), live = document.getElementById('dg-live');
  if (!box || !live) return;
  const status = document.createElement('p'); box.appendChild(status);
  const words = document.createElement('div'); box.appendChild(words);
  const els = new Map(); // button id -> element
  let scene = null, said = null, dlg = null, opener = null, lost = null;
  ui.announce = str => { live.textContent = ''; clearTimeout(said); said = setTimeout(() => { live.textContent = str; }, 60); };
  // Playing through these buttons gives more time in the contests (ui.assist); a finger on the canvas ends that.
  box.addEventListener('focusin', () => { ui.assist = true; });
  canvas.addEventListener('pointerdown', () => { ui.assist = false; lost = null; });
  // Enter / Space belong to the focused button, not to the scene's own key handling
  box.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });

  // The words on the screen: once a second one frame's fillText calls are noted and copied to #dg-a11y, so checklists,
  // lessons, rules and scores can be read too. With a dialog open only the dialog's own words count.
  const ctx = canvas.getContext('2d'), draw = ctx.fillText, begin = ui.beginFrame;
  let rec = null, want = false, old = '';
  ctx.fillText = function (s, x, y, mw) {
    if (rec && this.globalAlpha > 0.3) { const m = this.getTransform(), k = game.pixelRatio; rec.push({ s: String(s).trim(), x: (m.a * x + m.c * y + m.e) / k, y: (m.b * x + m.d * y + m.f) / k }); }
    return mw === undefined ? draw.call(this, s, x, y) : draw.call(this, s, x, y, mw);
  };
  ui.beginFrame = function () { begin.call(this); if (rec) { show(rec); rec = null; } else if (want) { rec = []; want = false; } };
  ui.onDialogDraw = () => { if (rec) rec.length = 0; };
  setInterval(() => { want = true; }, 1000);
  function show(list) {
    const spoken = new Set([...ui.buttons, ...ui.zones].flatMap(b => [b.label, nameOf(b)])), lines = [];
    let last = null;
    for (const t of list.filter(t => /[a-z0-9]/i.test(t.s) && !spoken.has(t.s) && t.x > -20 && t.x < W + 20 && t.y > 0 && t.y < H).sort((a, b) => a.y - b.y)) {
      if (last && t.y - last.y < 7) { if (!last.w.some(o => o.s === t.s)) last.w.push(t); } else lines.push(last = { y: t.y, w: [t] });
    }
    const str = lines.map(l => l.w.sort((a, b) => a.x - b.x).map(o => o.s).join(' ')).join('\n');
    if (str === old) return;
    old = str; words.replaceChildren(...str.split('\n').map(l => { const p = document.createElement('p'); p.textContent = l; return p; }));
  }

  const sync = () => {
    if (game.sceneName !== scene) { scene = game.sceneName; if (SCENES[scene]) ui.announce(SCENES[scene]); }
    box.inert = !!document.getElementById('dg-sheet'); // the backup sheet is open: only its own buttons count
    const s = canvas.clientWidth / W, seen = new Set(), held = box.contains(document.activeElement) && document.activeElement._id, focused = held || lost; // (lost: the page had no buttons yet to move the focus to)
    // an open dialog is a dialog here too; when it closes, the focus goes back to what opened it
    const sheet = ui.dialogStack.length ? null : ui.sheetNow, from = sheet || { b: 0, z: 0 }; // (a card over the page counts as one: only what was drawn after it)
    const top = ui.dialogStack[ui.dialogStack.length - 1] || (sheet ? (dlg && dlg.key === sheet.key ? dlg : sheet) : null);
    let back = null;
    if (top !== dlg) {
      if (top && !dlg) opener = focused || null; else if (!top) { back = opener; opener = null; }
      dlg = top; box.setAttribute('role', top ? 'dialog' : 'group'); box.setAttribute('aria-label', top ? String(top.title || 'Message') : 'Game controls');
      if (top) box.setAttribute('aria-modal', 'true'); else box.removeAttribute('aria-modal');
    }
    let at = words;
    const tab = b => /^nav_/.test(b.id); // the tab bar comes last, after everything on the page
    const btns = ui.buttons.slice(from.b);
    for (const b of [...btns.filter(b => !tab(b)), ...ui.zones.slice(from.z), ...btns.filter(tab)]) {
      if (/_track$|^detail_/.test(b.id) || seen.has(b.id) || !b.show && (b.y > H || b.y + b.h < 0)) continue; // (volume tracks have − and + buttons; detail_* only catch stray taps)
      seen.add(b.id);
      let el = els.get(b.id);
      if (!el) {
        el = document.createElement('button'); el.type = 'button'; el._id = b.id; els.set(b.id, el);
        el.addEventListener('click', () => { ui.assist = true; ui.press(b.id); });
        el.addEventListener('focus', () => { const z = ui.zones.find(z => z.id === b.id); if (z && z.show) z.show(); });
      }
      if (at.nextSibling !== el) { const f = document.activeElement === el; box.insertBefore(el, at.nextSibling); if (f) el.focus(); }
      at = el;
      const label = nameOf(b); if (el.textContent !== label) el.textContent = label;
      const y = b.show ? Math.max(0, Math.min(H - b.h, b.y)) : b.y; // (scrolled out of sight: waits at the edge of the screen)
      const css = `left:${Math.round(game.offX + b.x * s)}px;top:${Math.round(game.offY + y * s)}px;width:${Math.round(b.w * s)}px;height:${Math.round(b.h * s)}px`;
      if (el._css !== css) { el._css = css; el.style.cssText = css; }
      if (el._on !== b.on) { el._on = b.on; if (b.on == null) el.removeAttribute('aria-pressed'); else el.setAttribute('aria-pressed', String(!!b.on)); }
      if (el._off !== !!b.disabled) { el._off = !!b.disabled; el.setAttribute('aria-disabled', String(el._off)); }
    }
    for (const [id, el] of els) if (!seen.has(id)) { el.remove(); els.delete(id); }
    // whoever moves by keyboard or screen reader never loses their place when the page changes
    lost = null;
    if (focused && (back || !held || !els.has(focused))) {
      const all = [...box.querySelectorAll('button')], el = els.get(back) || els.get(focused) || all.find(e => !/^nav_|(^|_)(end|leave|back|wallet)$/.test(e._id)) || all.find(e => !/_(end|leave)$|(^|_)wallet$/.test(e._id)); // (the first thing to do here, never a way out or the coins)
      if (el) el.focus(); else lost = focused;
    }
    const d = game.state && activeDog(game.state), n = d && d.needs;
    const now = !d ? 'No dogs at home yet.' : `${d.name}: ` + (n ? ['hunger', 'thirst', 'clean', 'energy', 'fun'].filter(k => k in n).map(k => `${{ hunger: 'food', thirst: 'water' }[k] || k} ${Math.round(n[k] / 10) * 10}%`).join(', ') : '') + `, bond ${Math.round(d.bond || 0)}%. ${game.state.money || 0} coins.`;
    if (status.textContent !== now) status.textContent = now;
  };
  setInterval(sync, 250);
}
