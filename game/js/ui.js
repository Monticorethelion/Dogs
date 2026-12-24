// Shared UI kit: palette, fonts, immediate-mode buttons, panels, icons, toasts, dialogs.
// Usage inside a scene's draw(ctx): `ui.button(ctx, { id, x, y, w, h, label, icon, onTap })`.
// Buttons are registered each frame while drawn; taps hit-test against the latest frame.
//
// Exports (stable): PAL, FONT, DISPLAY_FONT, font, displayFont, tpx, roundRect, text, wrapText, panel,
// icon, ICONS, ui, needBar, shade, measureWrap.
// ui.button styles: 'primary' | 'secondary' | 'round' | 'ghost'. Optional: color, size, disabled, badge
// (true or a number: draws a notification dot), sound (sfx name on tap, default 'tap'; false = silent).
// ui.dialog({ title, body, icon?, buttons: [{label, onTap, style, id}], draw?(ctx,x,y,w,h), w?, h?, dismissable? })
// ui.toast(msg, { icon, color }): shown low on screen (just above the bottom nav / action row), at most 2
//   at once (the rest queue), identical messages are merged. Scenes may set ui.toastY (centre y of the newest toast).
// ui.header(ctx, title, { subtitle, x, y, color, wallet: {money, pawPoints} }) -> bottom y. One shared
//   scene-title style (display font, terracotta, cream outline) + optional wallet at the top right.
// ui.wallet(ctx, x, y, { money, pawPoints, align: 'left'|'right' }) -> {x, y, w, h}: one pill with coins
//   then paw points, numbers formatted 1,200. ui.fmt(n) formats a number the same way.
// ui.button extras: iconColor (tint the icon), center: true (icon + label centred as one group, hero buttons).
// ui.toast(msg, { icon, color, important }): extra toasts wait in a queue (never dropped); important ones jump it.
//   Long messages wrap onto two lines.
// ui.header: ONE title style everywhere: fixed size and top line (scene overrides of size / y are ignored),
//   the wallet always anchored top-right; long titles wrap to two lines at the same size (never shrink).
//   x is honoured (to clear a back button); optional { icon } badge before the title.
// ui.dialog titles keep one size for every line and wrap to two lines (custom draw() content shifts down).
// text() / button labels never squash text horizontally: with maxWidth they shrink (to 14px at least),
//   then wrap onto more lines. ui.haptic(ms | pattern): short vibration if the Vibration setting is on.
//   ui.prefs { vibrate, textSize }, ui.setPref(k, v).
// Text size: Settings > Text size 'large' scales EVERY font()/text()/wrapText()/header size by 1.3
//   (ui.textScale). tpx(px) gives the scaled pixel size for line spacing.
// Toasts are drawn beneath a dialog's dim layer, so floating messages never sit on top of a dialog.
// Small screens: no text is drawn under 11 CSS px and small buttons react to a 44 CSS px area (ui.fit, called on resize).
// ui.button extras: sub (a small second line under the label), name (spoken instead of the label), on (chosen or not). ui.reduceMotion follows the phone's setting.
// PAL.primary is the default primary-button fill (white label passes WCAG AA, 5.4:1).
import { W, H } from './config.js';

export const PAL = {
  cream: '#fff6ea', paper: '#fbe8d3', peach: '#f7b98b', coral: '#ef8a6a', terracotta: '#c8644a',
  cocoa: '#5a3d31', ink: '#3b2a22', sage: '#9cc5a1', mint: '#cfe9d2', sky: '#a9d6f0', butter: '#ffd97a',
  rose: '#f4a7b9', lilac: '#c7b6e8', white: '#ffffff', shadow: 'rgba(59,42,34,0.18)', primary: '#b04a33',
  badge: '#c8402c', // red dot behind white numbers (5:1)
  good: '#2f7a45', // success: gains, "yes", ready (4.9:1 on cream, 5.3:1 behind white)
};
// Accent colours too pale for small words on cream (under 4.5:1): text() swaps in the darker twin below 28px.
const SMALL_INK = { '#c8644a': '#a3432d', '#ef8a6a': '#a3432d', '#3f8f5f': '#2f7349', '#b8862b': '#8a5f14' };
const inkFor = (c, px, stroke) => (px < 28 && !stroke && SMALL_INK[c]) || c;
// Nunito and Baloo 2 are bundled in game/fonts (OFL) and loaded by index.html before boot.
export const FONT = '"Nunito", "Varela Round", "Quicksand", "Trebuchet MS", system-ui, sans-serif';
export const DISPLAY_FONT = '"Baloo 2", "Nunito", "Trebuchet MS", system-ui, sans-serif';
// Text size setting (Settings > Text size): every size scales by the same ratio (1.3 for 'large'). Applies to
// font(), so measuring and drawing always agree; text() shrinks / wraps anything that would overflow.
// Nothing is ever drawn smaller than textFloor: 11 CSS px on this screen, 13 with large text (main.js calls ui.fit on every resize).
let textFloor = 0, cssScale = 0;
const setFloor = () => { textFloor = cssScale ? Math.round((textScale > 1 ? 13 : 11) / cssScale * 2) / 2 : 0; fitCache.clear(); };
export const tpx = (px) => Math.max(textFloor, textScale === 1 ? px : Math.round(px * textScale * 2) / 2);
export const font = (px, weight = 800) => `${weight} ${tpx(px)}px ${FONT}`;
export const displayFont = (px) => `800 ${px}px ${DISPLAY_FONT}`;

// Lighten (amt > 0) or darken (amt < 0) a #rrggbb colour. Non-hex colours are returned unchanged.
export function shade(hex, amt) {
  if (typeof hex !== 'string' || hex[0] !== '#' || (hex.length !== 7 && hex.length !== 4)) return hex;
  let h = hex.slice(1); if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
  return '#' + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}
const easeOutBack = k => { const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };

export function roundRect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---- Player display prefs (persisted on the device, separate from the save) ----
const PREF_KEY = 'doggame.prefs.v1';
const prefs = (() => { let p = {}; try { p = JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch { } return { vibrate: true, textSize: 'normal', ...p }; })();
const TEXT_SCALES = { normal: 1, large: 1.3 };
let textScale = TEXT_SCALES[prefs.textSize] || 1;

const MIN_TEXT = 14; // smallest size text() will shrink to before wrapping (or a little under the floor, if that is larger)
const fitCache = new Map();
// Fit str into maxWidth: shrink the font (down to 14px), then wrap. Never condenses glyphs horizontally,
// except a single unbreakable word that is wider than maxWidth even at 14px.
function fitText(ctx, str, px, weight, mw) {
  const key = px + '|' + weight + '|' + mw + '|' + str;
  let r = fitCache.get(key); if (r) return r;
  ctx.font = `${weight} ${px}px ${FONT}`;
  const w = ctx.measureText(str).width, floor = Math.min(px, Math.max(MIN_TEXT, textFloor * 0.92));
  if (w <= mw) r = { px, lines: [str] };
  else {
    const fit = Math.floor(px * mw / w * 2) / 2;
    if (fit >= floor) r = { px: fit, lines: [str] };
    else { // wrap: largest size (>= 14) at which it fits on two lines; else 14px on as many lines as needed
      for (let p = Math.min(px, Math.floor(fit * 2)); p >= floor; p -= 0.5) {
        ctx.font = `${weight} ${p}px ${FONT}`; const ls = splitLines(ctx, str, mw);
        if (ls.length <= 2 && ls.every(l => ctx.measureText(l).width <= mw)) { r = { px: p, lines: ls }; break; }
      }
      if (!r) { ctx.font = `${weight} ${floor}px ${FONT}`; r = { px: floor, lines: splitLines(ctx, str, mw) }; }
    }
  }
  if (fitCache.size > 600) fitCache.clear();
  fitCache.set(key, r); return r;
}
export function text(ctx, str, x, y, { size = 22, color = PAL.ink, align = 'center', baseline = 'middle', weight = 800, maxWidth, stroke, oneLine } = {}) {
  str = String(str ?? '');
  let px = tpx(size), lines = [str];
  if (maxWidth > 0 && oneLine) { // tight spots: always one line, shrunk as far as it takes
    ctx.font = `${weight} ${px}px ${FONT}`; px = Math.min(px, Math.floor(px * maxWidth / ctx.measureText(str).width * 2) / 2);
  } else if (maxWidth > 0) ({ px, lines } = fitText(ctx, str, px, weight, maxWidth));
  ctx.font = `${weight} ${px}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = baseline; color = inkFor(color, px, stroke);
  const lh = px * 1.08, n = lines.length;
  const y0 = n === 1 ? y : baseline === 'top' || baseline === 'hanging' ? y : baseline === 'middle' ? y - (n - 1) * lh / 2 : y - (n - 1) * lh;
  lines.forEach((l, i) => {
    const ly = y0 + i * lh;
    const squash = maxWidth > 0 && ctx.measureText(l).width > maxWidth ? maxWidth : undefined; // single over-long word only
    if (stroke) {
      ctx.lineJoin = 'round'; ctx.lineWidth = stroke.width || 5; ctx.strokeStyle = stroke.color || PAL.white;
      squash ? ctx.strokeText(l, x, ly, squash) : ctx.strokeText(l, x, ly);
    }
    ctx.fillStyle = color; squash ? ctx.fillText(l, x, ly, squash) : ctx.fillText(l, x, ly);
  });
}

// Word-wrap text into lines within maxWidth. Returns the height used.
export function wrapText(ctx, str, x, y, maxWidth, { size = 20, lineH = 1.3, color = PAL.ink, align = 'left', weight = 700 } = {}) {
  ctx.font = font(size, weight); ctx.textAlign = align; ctx.textBaseline = 'top'; ctx.fillStyle = inkFor(color, tpx(size));
  let yy = y;
  for (const para of String(str ?? '').split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (ctx.measureText(t).width > maxWidth && line) { ctx.fillText(line, x, yy); yy += tpx(size) * lineH; line = word; }
      else line = t;
    }
    ctx.fillText(line, x, yy); yy += tpx(size) * lineH;
  }
  return yy - y;
}
// Split text into lines that fit maxWidth with the current ctx.font (words longer than a line stay whole).
function splitLines(ctx, str, maxWidth) {
  const out = [];
  for (const para of String(str ?? '').split('\n')) {
    let line = '';
    for (const word of para.split(' ')) { const t = line ? line + ' ' + word : word; if (ctx.measureText(t).width > maxWidth && line) { out.push(line); line = word; } else line = t; }
    out.push(line);
  }
  return out;
}
// Height wrapText would use, without drawing.
export function measureWrap(ctx, str, maxWidth, size = 20, lineH = 1.3, weight = 700) {
  ctx.font = font(size, weight); let n = 0;
  for (const para of String(str ?? '').split('\n')) {
    let line = ''; n++;
    for (const word of para.split(' ')) { const t = line ? line + ' ' + word : word; if (ctx.measureText(t).width > maxWidth && line) { n++; line = word; } else line = t; }
  }
  return n * tpx(size) * lineH;
}

export function panel(ctx, x, y, w, h, { fill = PAL.cream, r = 22, border = PAL.cocoa, shadow = true } = {}) {
  ctx.save();
  if (shadow) { ctx.fillStyle = PAL.shadow; roundRect(ctx, x + 1, y + 6, w, h, r); ctx.fill(); }
  ctx.fillStyle = fill; roundRect(ctx, x, y, w, h, r); ctx.fill();
  // soft inner top highlight for a paper-card feel
  if (typeof fill === 'string' && fill[0] === '#' && h > 30) {
    ctx.save(); roundRect(ctx, x, y, w, h, r); ctx.clip();
    const g = ctx.createLinearGradient(0, y, 0, y + Math.min(h, 80));
    g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, Math.min(h, 80));
    ctx.restore();
  }
  if (border) { ctx.lineWidth = 3; ctx.strokeStyle = border; roundRect(ctx, x, y, w, h, r); ctx.stroke(); }
  ctx.restore();
}

// ---- Icons (procedural, original; drawn in a 28x28 box centred on x,y) ----
const OUT = '#5a3d31';
export const ICONS = ['heart', 'coin', 'paw', 'bone', 'drop', 'star', 'sparkle', 'bolt', 'ball', 'house', 'back', 'bowl', 'water',
  'soap', 'shampoo', 'brush', 'leash', 'trophy', 'medal', 'mail', 'gear', 'soundOn', 'soundOff', 'musicOn', 'lock', 'unlock', 'clock',
  'camera', 'family', 'check', 'close', 'plus', 'minus', 'info', 'gift', 'bag', 'map', 'bed', 'treat', 'rope', 'disc', 'sun', 'moon',
  'play', 'next', 'calendar', 'dog', 'bath', 'collar', 'help', 'whistle', 'tag', 'pin'];
export function icon(ctx, name, x, y, s = 28, color) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 28, s / 28);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const f = (c) => { ctx.fillStyle = c; ctx.fill(); };
  const fo = (c, lw = 2) => { ctx.fillStyle = c; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke(); };
  const st = (c = OUT, lw = 2.4) => { ctx.lineWidth = lw; ctx.strokeStyle = c; ctx.stroke(); };
  const circ = (cx, cy, r) => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); };
  const rr = (x0, y0, w, h, r) => roundRect(ctx, x0, y0, w, h, r);
  const shine = (cx, cy, rx, ry) => { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, -0.5, 0, 7); f('rgba(255,255,255,0.55)'); };
  switch (name) {
    case 'heart':
      ctx.beginPath(); ctx.moveTo(0, 11); ctx.bezierCurveTo(-17, -1, -11, -17, 0, -7); ctx.bezierCurveTo(11, -17, 17, -1, 0, 11); fo(color || PAL.coral);
      shine(-6, -5, 3, 2); break;
    case 'coin':
      circ(0, 0, 12); fo(color || '#f2c14e', 2.2); circ(0, 0, 7.5); st('#c8932f', 2);
      ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0, 4); st('#c8932f', 2.4); shine(-5, -6, 3, 1.8); break;
    case 'paw': {
      const c = color || PAL.cocoa;
      ctx.beginPath(); ctx.moveTo(-8, 7); ctx.bezierCurveTo(-9, -2, 9, -2, 8, 7); ctx.bezierCurveTo(7, 11, -7, 11, -8, 7); f(c);
      for (const [px, py, a] of [[-9.5, -3, -0.3], [-3.6, -9, -0.1], [3.6, -9, 0.1], [9.5, -3, 0.3]]) { ctx.beginPath(); ctx.ellipse(px, py, 3.4, 4.4, a, 0, 7); f(c); }
      break; }
    case 'bone':
      ctx.beginPath(); rr(-9, -3.5, 18, 7, 3);
      for (const [px, py] of [[-10, -4], [-10, 4], [10, -4], [10, 4]]) { ctx.moveTo(px + 4.5, py); ctx.arc(px, py, 4.5, 0, 7); }
      st(OUT, 4); f(color || PAL.cream); break;
    case 'drop':
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.bezierCurveTo(7, -3, 10, 2, 10, 5); ctx.arc(0, 5, 10, 0, Math.PI); ctx.bezierCurveTo(-10, 2, -7, -3, 0, -12); fo(color || '#6cb7e6');
      shine(-4, 3, 2, 3.5); break;
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 5.8 : 13, a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r + 1); }
      ctx.closePath(); fo(color || PAL.butter, 2); shine(-3, -3, 2.5, 1.6); break; }
    case 'sparkle':
      ctx.beginPath(); ctx.moveTo(0, -13); ctx.quadraticCurveTo(2, -2, 13, 0); ctx.quadraticCurveTo(2, 2, 0, 13); ctx.quadraticCurveTo(-2, 2, -13, 0); ctx.quadraticCurveTo(-2, -2, 0, -13); f(color || PAL.sky);
      ctx.beginPath(); ctx.moveTo(8, -12); ctx.quadraticCurveTo(9, -9, 12, -8); ctx.quadraticCurveTo(9, -7, 8, -4); ctx.quadraticCurveTo(7, -7, 4, -8); ctx.quadraticCurveTo(7, -9, 8, -12); f(color || PAL.sky); break;
    case 'bolt':
      ctx.beginPath(); ctx.moveTo(3, -13); ctx.lineTo(-8, 2); ctx.lineTo(-1, 2); ctx.lineTo(-4, 13); ctx.lineTo(8, -3); ctx.lineTo(1, -3); ctx.closePath(); fo(color || PAL.butter, 2); break;
    case 'ball':
      circ(0, 0, 11); fo(color || '#d6e85a', 2); ctx.save(); circ(0, 0, 10); ctx.clip();
      ctx.beginPath(); ctx.arc(-15, 0, 11, -0.8, 0.8); st('#fff', 2.2); ctx.beginPath(); ctx.arc(15, 0, 11, Math.PI - 0.8, Math.PI + 0.8); st('#fff', 2.2); ctx.restore(); break;
    case 'house':
      ctx.beginPath(); ctx.moveTo(-9, -1); ctx.lineTo(-9, 11); ctx.lineTo(9, 11); ctx.lineTo(9, -1); fo(color ? shade(color, 0.35) : PAL.cream);
      ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(0, -12); ctx.lineTo(13, 0); ctx.closePath(); fo(color || PAL.terracotta);
      rr(-3, 3, 6, 8, 2); fo(PAL.peach, 1.6); break;
    case 'back':
      ctx.beginPath(); ctx.moveTo(6, -10); ctx.lineTo(-5, 0); ctx.lineTo(6, 10); st(color || PAL.ink, 4); break;
    case 'next':
      ctx.beginPath(); ctx.moveTo(-5, -10); ctx.lineTo(6, 0); ctx.lineTo(-5, 10); st(color || PAL.ink, 4); break;
    case 'bowl':
      ctx.beginPath(); ctx.ellipse(0, -1, 12, 3.5, 0, Math.PI, 0); f('#b9783f');
      for (const [px, py] of [[-6, -3], [-1, -4.5], [4, -3.5], [7, -2], [-3, -1.5]]) { circ(px, py, 2.6); fo('#c98a4f', 1.2); }
      ctx.beginPath(); ctx.moveTo(-13, -1); ctx.lineTo(13, -1); ctx.lineTo(9, 9); ctx.lineTo(-9, 9); ctx.closePath(); fo(color || PAL.coral);
      ctx.beginPath(); ctx.moveTo(-8, 4); ctx.lineTo(8, 4); st('rgba(255,255,255,0.6)', 2); break;
    case 'water':
      ctx.beginPath(); ctx.moveTo(0, -13); ctx.bezierCurveTo(4, -8, 5, -6, 5, -4.5); ctx.arc(0, -4.5, 5, 0, Math.PI); ctx.bezierCurveTo(-5, -6, -4, -8, 0, -13); fo('#6cb7e6', 1.6);
      ctx.beginPath(); ctx.moveTo(-13, 1); ctx.lineTo(13, 1); ctx.lineTo(9, 10); ctx.lineTo(-9, 10); ctx.closePath(); fo(color || PAL.sky);
      ctx.beginPath(); ctx.moveTo(-8, 5); ctx.lineTo(8, 5); st('rgba(255,255,255,0.7)', 2); break;
    case 'soap':
      for (const [bx, by, br] of [[7, -9, 3.5], [11, -3, 2.2], [3, -12, 2]]) { circ(bx, by, br); fo('rgba(255,255,255,0.7)', 1.2); }
      rr(-12, -4, 22, 14, 5); fo(color || PAL.rose); rr(-8, -1, 13, 4, 2); f('rgba(255,255,255,0.5)'); break;
    case 'shampoo':
      rr(-3, -14, 6, 5, 1.5); fo(PAL.cocoa, 1.2); rr(-8, -10, 16, 22, 5); fo(color || PAL.lilac);
      rr(-5, -3, 10, 8, 2); fo(PAL.cream, 1.4); shine(-5, -6, 1.5, 3); break;
    case 'brush':
      ctx.save(); ctx.rotate(-0.6);
      rr(-3, 2, 6, 13, 3); fo('#c8864e'); rr(-10, -10, 20, 12, 4); fo(color || PAL.sky);
      for (let i = -7; i <= 7; i += 3.5) { ctx.beginPath(); ctx.moveTo(i, -10); ctx.lineTo(i, -14); st(OUT, 1.8); }
      ctx.restore(); break;
    case 'leash':
      ctx.beginPath(); ctx.moveTo(-9, -6); ctx.bezierCurveTo(-2, 14, 8, -4, 10, 9); st(color || PAL.coral, 4);
      ctx.beginPath(); ctx.ellipse(-9, -9, 4.5, 5.5, 0, 0, 7); st(color || PAL.coral, 3.5);
      circ(10, 10, 2.8); fo('#d9d9d9', 1.4); break;
    case 'trophy':
      ctx.beginPath(); ctx.arc(-9, -6, 5, Math.PI * 0.5, Math.PI * 1.5); st(OUT, 2.2); ctx.beginPath(); ctx.arc(9, -6, 5, -Math.PI * 0.5, Math.PI * 0.5); st(OUT, 2.2);
      ctx.beginPath(); ctx.moveTo(-9, -12); ctx.lineTo(9, -12); ctx.lineTo(8, -3); ctx.quadraticCurveTo(0, 6, -8, -3); ctx.closePath(); fo(color || '#f2c14e');
      rr(-2.5, 2, 5, 5, 1); fo(color || '#f2c14e', 1.6); rr(-8, 7, 16, 5, 2); fo(PAL.cocoa, 1.4); shine(-4, -8, 1.6, 2.6); break;
    case 'medal':
      ctx.beginPath(); ctx.moveTo(-7, -13); ctx.lineTo(-2, -2); ctx.lineTo(2, -2); ctx.lineTo(-3, -13); ctx.closePath(); fo(PAL.sky, 1.4);
      ctx.beginPath(); ctx.moveTo(7, -13); ctx.lineTo(2, -2); ctx.lineTo(-2, -2); ctx.lineTo(3, -13); ctx.closePath(); fo(PAL.coral, 1.4);
      circ(0, 4, 8.5); fo(color || '#f2c14e'); circ(0, 4, 4.5); st('#c8932f', 1.6); break;
    case 'mail':
      rr(-13, -9, 26, 18, 3); fo(color || PAL.cream);
      ctx.beginPath(); ctx.moveTo(-12, -8); ctx.lineTo(0, 2); ctx.lineTo(12, -8); st(OUT, 2);
      ctx.beginPath(); ctx.moveTo(0, 7); ctx.bezierCurveTo(-6, 2, -3, -2, 0, 1); ctx.bezierCurveTo(3, -2, 6, 2, 0, 7); f(PAL.coral); break;
    case 'gear': {
      ctx.beginPath();
      for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, r = i % 2 ? 9 : 13; ctx.lineTo(Math.cos(a - 0.18) * r, Math.sin(a - 0.18) * r); ctx.lineTo(Math.cos(a + 0.18) * r, Math.sin(a + 0.18) * r); }
      ctx.closePath(); fo(color || '#b7a79a'); circ(0, 0, 4.5); fo(PAL.cream, 2); break; }
    case 'soundOn': case 'soundOff': case 'musicOn': {
      if (name === 'musicOn') {
        ctx.beginPath(); ctx.moveTo(-4, 8); ctx.lineTo(-4, -10); ctx.lineTo(9, -13); ctx.lineTo(9, 5); st(OUT, 2.6);
        ctx.beginPath(); ctx.ellipse(-8, 8, 4.5, 3.6, -0.4, 0, 7); fo(color || PAL.coral); ctx.beginPath(); ctx.ellipse(5, 5, 4.5, 3.6, -0.4, 0, 7); fo(color || PAL.coral); break;
      }
      ctx.beginPath(); ctx.moveTo(-12, -4); ctx.lineTo(-6, -4); ctx.lineTo(1, -11); ctx.lineTo(1, 11); ctx.lineTo(-6, 4); ctx.lineTo(-12, 4); ctx.closePath(); fo(color || PAL.cream);
      if (name === 'soundOn') { ctx.beginPath(); ctx.arc(2, 0, 6, -0.8, 0.8); st(OUT, 2.4); ctx.beginPath(); ctx.arc(2, 0, 11, -0.8, 0.8); st(OUT, 2.4); }
      else { ctx.beginPath(); ctx.moveTo(5, -5); ctx.lineTo(13, 5); ctx.moveTo(13, -5); ctx.lineTo(5, 5); st(PAL.terracotta, 3); }
      break; }
    case 'lock': case 'unlock':
      ctx.beginPath(); if (name === 'lock') ctx.arc(0, -3, 6.5, Math.PI, 0); else ctx.arc(6, -6, 6.5, Math.PI * 1.05, 0.1);
      if (name === 'lock') { ctx.moveTo(-6.5, -3); ctx.lineTo(-6.5, 0); ctx.moveTo(6.5, -3); ctx.lineTo(6.5, 0); }
      st(OUT, 3); rr(-10, -1, 20, 14, 4); fo(color || PAL.butter); circ(0, 5, 2.2); f(OUT); ctx.beginPath(); ctx.moveTo(0, 5); ctx.lineTo(0, 9); st(OUT, 2); break;
    case 'clock':
      circ(0, 0, 12); fo(color || PAL.cream, 2.4);
      for (let i = 0; i < 12; i += 3) { const a = i * Math.PI / 6; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 8.5, Math.sin(a) * 8.5); ctx.lineTo(Math.cos(a) * 10, Math.sin(a) * 10); st(OUT, 1.6); }
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -7); ctx.moveTo(0, 0); ctx.lineTo(5, 3); st(OUT, 2.4); break;
    case 'camera':
      rr(-6, -12, 10, 5, 2); fo(PAL.cocoa, 1.4); rr(-13, -8, 26, 18, 4); fo(color || '#8fb3c9');
      circ(0, 1, 6.5); fo(PAL.cream); circ(0, 1, 3.5); f('#3f5f75'); circ(8.5, -4, 1.6); f(PAL.butter); shine(-1.5, -1, 1.2, 1); break;
    case 'family':
      circ(-6, -6, 4.5); fo(PAL.peach, 1.6); circ(6, -6, 4.5); fo('#e0a77c', 1.6);
      ctx.beginPath(); ctx.ellipse(-6, 7, 6.5, 6, 0, Math.PI, 0); ctx.closePath(); fo(color || PAL.coral, 1.6);
      ctx.beginPath(); ctx.ellipse(6, 7, 6.5, 6, 0, Math.PI, 0); ctx.closePath(); fo(PAL.sage, 1.6);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-3.6, -3, -2, -6, 0, -4); ctx.bezierCurveTo(2, -6, 3.6, -3, 0, 0); f(PAL.coral); break;
    case 'check':
      ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-3, 8); ctx.lineTo(11, -8); st(color || '#4f9a5a', 5); break;
    case 'close':
      ctx.beginPath(); ctx.moveTo(-8, -8); ctx.lineTo(8, 8); ctx.moveTo(8, -8); ctx.lineTo(-8, 8); st(color || PAL.ink, 4.5); break;
    case 'plus': case 'minus':
      ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); if (name === 'plus') { ctx.moveTo(0, -9); ctx.lineTo(0, 9); } st(color || PAL.ink, 4.5); break;
    case 'info': case 'help':
      circ(0, 0, 12); fo(color || PAL.sky, 2.2);
      if (name === 'info') { circ(0, -6, 1.9); f(OUT); ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(0, 7); st(OUT, 3); }
      else { ctx.beginPath(); ctx.arc(0, -3, 4, Math.PI * 1.1, Math.PI * 0.4); ctx.lineTo(0, 3); st(OUT, 2.8); circ(0, 7.5, 1.7); f(OUT); }
      break;
    case 'gift':
      rr(-11, -3, 22, 15, 2); fo(color || PAL.rose); rr(-13, -8, 26, 6, 2); fo(color ? shade(color, -0.1) : PAL.coral);
      ctx.fillStyle = PAL.butter; ctx.fillRect(-2.5, -8, 5, 20); ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.strokeRect(-2.5, -8, 5, 20);
      ctx.beginPath(); ctx.ellipse(-5, -11, 5, 3, 0.5, 0, 7); fo(PAL.butter, 1.6); ctx.beginPath(); ctx.ellipse(5, -11, 5, 3, -0.5, 0, 7); fo(PAL.butter, 1.6); break;
    case 'bag':
      ctx.beginPath(); ctx.arc(0, -5, 5.5, Math.PI, 0); st(OUT, 2.6);
      ctx.beginPath(); ctx.moveTo(-11, -5); ctx.lineTo(11, -5); ctx.lineTo(12, 12); ctx.lineTo(-12, 12); ctx.closePath(); fo(color || PAL.butter);
      icon(ctx, 'paw', 0, 4, 11, PAL.terracotta); break;
    case 'map':
      ctx.beginPath(); ctx.moveTo(-13, -9); ctx.lineTo(-5, -12); ctx.lineTo(5, -9); ctx.lineTo(13, -12); ctx.lineTo(13, 9); ctx.lineTo(5, 12); ctx.lineTo(-5, 9); ctx.lineTo(-13, 12); ctx.closePath(); fo(color || PAL.mint);
      ctx.beginPath(); ctx.moveTo(-5, -12); ctx.lineTo(-5, 9); ctx.moveTo(5, -9); ctx.lineTo(5, 12); st('rgba(90,61,49,0.4)', 1.4);
      ctx.setLineDash([2.5, 2.5]); ctx.beginPath(); ctx.moveTo(-10, 6); ctx.quadraticCurveTo(-2, -6, 8, -3); st(PAL.terracotta, 2); ctx.setLineDash([]); break;
    case 'bed':
      rr(-13, -2, 26, 12, 6); fo(color || PAL.lilac); rr(-10, -5, 20, 9, 4.5); fo(PAL.cream, 1.6); break;
    case 'treat':
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(11, 9); ctx.lineTo(-11, 9); ctx.closePath(); fo(color || '#d99b5a');
      for (const [px, py] of [[0, -3], [-4, 4], [4, 4]]) { circ(px, py, 1.6); f('#8a5a2e'); } break;
    case 'rope':
      ctx.beginPath(); ctx.moveTo(-10, -6); ctx.bezierCurveTo(-2, -14, 2, 14, 10, 6); st(color || PAL.coral, 6);
      ctx.beginPath(); ctx.moveTo(-10, -6); ctx.bezierCurveTo(-2, -14, 2, 14, 10, 6); ctx.setLineDash([2, 3]); st(PAL.cream, 3); ctx.setLineDash([]);
      circ(-11, -7, 3.4); fo(PAL.sky, 1.4); circ(11, 7, 3.4); fo(PAL.sky, 1.4); break;
    case 'disc':
      ctx.beginPath(); ctx.ellipse(0, 0, 13, 7, -0.2, 0, 7); fo(color || PAL.sky); ctx.beginPath(); ctx.ellipse(0, -1, 7, 3.4, -0.2, 0, 7); st('rgba(255,255,255,0.8)', 1.8); break;
    case 'sun':
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10); ctx.lineTo(Math.cos(a) * 13, Math.sin(a) * 13); st('#e7a93a', 2.6); }
      circ(0, 0, 7.5); fo(color || PAL.butter); break;
    case 'moon':
      ctx.beginPath(); ctx.arc(0, 0, 11, Math.PI * 0.3, Math.PI * 1.7); ctx.arc(5, -3, 8.5, Math.PI * 1.45, Math.PI * 0.6, true); ctx.closePath(); fo(color || PAL.butter);
      circ(8, 8, 1.3); f(PAL.butter); break;
    case 'play':
      ctx.beginPath(); ctx.moveTo(-6, -10); ctx.lineTo(10, 0); ctx.lineTo(-6, 10); ctx.closePath(); fo(color || PAL.cream); break;
    case 'calendar':
      rr(-12, -10, 24, 22, 4); fo(color || PAL.cream); ctx.save(); rr(-12, -10, 24, 8, 4); ctx.clip(); ctx.fillStyle = PAL.coral; ctx.fillRect(-12, -10, 24, 8); ctx.restore();
      rr(-12, -10, 24, 22, 4); st(OUT, 2);
      for (const [px, py] of [[-6, 3], [0, 3], [6, 3], [-6, 8], [0, 8]]) { circ(px, py, 1.5); f(OUT); }
      ctx.beginPath(); ctx.moveTo(-6, -13); ctx.lineTo(-6, -8); ctx.moveTo(6, -13); ctx.lineTo(6, -8); st(OUT, 2.4); break;
    case 'dog': {
      const c = color || '#d9874a';
      ctx.beginPath(); ctx.ellipse(-10, -2, 4.5, 8, 0.35, 0, 7); fo(shade(c, -0.25), 1.6); ctx.beginPath(); ctx.ellipse(10, -2, 4.5, 8, -0.35, 0, 7); fo(shade(c, -0.25), 1.6);
      circ(0, 1, 10.5); fo(c, 2); ctx.beginPath(); ctx.ellipse(0, 6, 6.5, 4.6, 0, 0, 7); f(PAL.cream);
      circ(-4, -1, 1.7); f(OUT); circ(4, -1, 1.7); f(OUT); ctx.beginPath(); ctx.ellipse(0, 4, 2.3, 1.6, 0, 0, 7); f(OUT);
      ctx.beginPath(); ctx.moveTo(0, 5.5); ctx.lineTo(0, 7); ctx.moveTo(-2.5, 8); ctx.quadraticCurveTo(0, 9.5, 2.5, 8); st(OUT, 1.2); break; }
    case 'bath':
      ctx.beginPath(); ctx.moveTo(-9, -4); ctx.lineTo(-9, -11); ctx.quadraticCurveTo(-9, -13, -6, -13); st(OUT, 2.2);
      for (const [bx, by, br] of [[-3, -6, 3], [3, -7, 3.6], [8, -5, 2.6]]) { circ(bx, by, br); fo('#ffffff', 1.3); }
      ctx.beginPath(); ctx.moveTo(-13, -2); ctx.lineTo(13, -2); ctx.lineTo(11, 7); ctx.quadraticCurveTo(10, 9, 7, 9); ctx.lineTo(-7, 9); ctx.quadraticCurveTo(-10, 9, -11, 7); ctx.closePath(); fo(color || PAL.sky);
      ctx.beginPath(); ctx.moveTo(-8, 9); ctx.lineTo(-9, 12); ctx.moveTo(8, 9); ctx.lineTo(9, 12); st(OUT, 2.2); break;
    case 'collar':
      ctx.beginPath(); ctx.ellipse(0, -2, 11, 7, 0, 0, 7); st(OUT, 6.2); ctx.beginPath(); ctx.ellipse(0, -2, 11, 7, 0, 0, 7); st(color || PAL.coral, 4);
      circ(0, 8, 4); fo(PAL.butter, 1.6); break;
    case 'whistle':
      rr(-12, -5, 18, 11, 5.5); fo(color || '#c9d3db'); rr(4, -5, 9, 5, 1.5); fo(color || '#c9d3db', 1.6); circ(-5, 0.5, 2.5); f(OUT); break;
    case 'tag':
      ctx.beginPath(); ctx.moveTo(-12, -6); ctx.lineTo(4, -6); ctx.lineTo(12, 0); ctx.lineTo(4, 6); ctx.lineTo(-12, 6); ctx.closePath(); fo(color || PAL.butter); circ(4, 0, 1.8); f(OUT); break;
    case 'pin':
      ctx.beginPath(); ctx.arc(0, -4, 8.5, Math.PI * 0.8, Math.PI * 0.2); ctx.lineTo(0, 12); ctx.closePath(); fo(color || PAL.coral); circ(0, -4, 3.4); f(PAL.cream); break;
    default:
      circ(0, 0, 10); fo(color || PAL.peach);
  }
  ctx.restore();
}

// ---- Immediate-mode button registry ----
export const ui = {
  buttons: [],      // buttons drawn last frame (hit-test targets)
  _frame: [], zones: [], _zones: [],
  pressed: null,
  pressedInside: true,
  toasts: [],
  dialogStack: [],
  time: 0,
  _anim: new Map(),   // per-button animation state: id -> { p (press 0..1), pop (time of last tap), seen }
  resetButtons() { this.buttons = []; this._frame = []; this.zones = []; this._zones = []; this.pressed = null; this.toastY = null; },
  beginFrame() { this.buttons = this._frame; this._frame = []; this.zones = this._zones; this._zones = []; this.sheetNow = this._sheet; this._sheet = null; },
  // Something a scene hit-tests itself (a card, a shelf item, a shop door): tells screen readers and keyboards
  // (a11y.js) it can be pressed. Touches never use it. on = true/false marks the chosen one of a set.
  // show = scrolls a list to it: such a zone can be reached while it is scrolled out of sight.
  sheet(key, title) { this.onDialogDraw && this.onDialogDraw(); this._sheet = { key, title, b: this._frame.length, z: this._zones.length }; }, // what a scene draws after this is a card over the page
  assist: false, // playing by screen reader or keyboard right now (a11y.js)
  zone(id, x, y, w, h, name, onTap, on, show) { this._zones.push({ id, x, y, w, h, name, onTap, on, show }); },

  // Draws and registers a button. style: 'primary' | 'secondary' | 'round' | 'ghost'
  button(ctx, { id, x, y, w, h, label = '', icon: ic, onTap, style = 'primary', disabled = false, color, size, badge, sound, iconColor, center = false, sub, name, on }) {
    const b = { id: id || label, x, y, w, h, label, onTap, disabled, sound, icon: ic, name, on };
    this._frame.push(b);
    const isDown = !!(this.pressed && this.pressed.id === b.id && !disabled && this.pressedInside);
    // smooth press amount + release bounce
    let a = this._anim.get(b.id);
    if (!a) { a = { p: 0, pop: -9, seen: this.time }; this._anim.set(b.id, a); }
    const dt = Math.min(0.1, Math.max(0, this.time - a.seen)); a.seen = this.time;
    a.p += ((isDown ? 1 : 0) - a.p) * Math.min(1, dt * 28 || (isDown ? 1 : 0));
    if (isDown) a.p = Math.max(a.p, 0.6);
    const since = this.time - a.pop;
    const bounce = since < 0.45 && !this.reduceMotion ? Math.sin(since * 22) * Math.exp(-since * 9) * 0.07 : 0;
    const sc = 1 - a.p * 0.05 + bounce;
    const lift = 5, dy = a.p * (lift - 1);

    const base = disabled ? '#ddd3c9' : (color || (style === 'secondary' ? PAL.cream : style === 'ghost' ? 'rgba(255,255,255,0.72)' : PAL.primary));
    const r = style === 'round' ? Math.min(w, h) / 2 : Math.min(18, h / 2);
    const solid = typeof base === 'string' && base[0] === '#';
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2); ctx.scale(sc, sc); ctx.translate(-(x + w / 2), -(y + h / 2));
    if (disabled) ctx.globalAlpha *= 0.85;
    // drop shadow + darker lip (3D candy look)
    ctx.fillStyle = 'rgba(59,42,34,0.18)'; roundRect(ctx, x + 1, y + lift + 3, w, h, r); ctx.fill();
    ctx.fillStyle = solid ? shade(base, -0.22) : 'rgba(90,61,49,0.35)'; roundRect(ctx, x, y + lift, w, h, r); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
    // face
    if (solid) { const g = ctx.createLinearGradient(0, y + dy, 0, y + dy + h); g.addColorStop(0, shade(base, base === PAL.primary ? 0.08 : 0.16)); g.addColorStop(1, base); ctx.fillStyle = g; }
    else ctx.fillStyle = base;
    roundRect(ctx, x, y + dy, w, h, r); ctx.fill(); ctx.stroke();
    // gloss
    ctx.fillStyle = base === PAL.primary ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.3)'; roundRect(ctx, x + 7, y + dy + 4, w - 14, Math.max(4, h * 0.22), Math.max(2, r * 0.6)); ctx.fill();
    const tc = style === 'primary' && !disabled && !color ? PAL.white : PAL.ink;
    const shadowC = tc === PAL.white ? 'rgba(70,22,12,0.5)' : null;
    const label_ = (lx, ly, opts) => { if (shadowC) text(ctx, label, lx, ly + 2, { ...opts, color: shadowC }); text(ctx, label, lx, ly, opts); };
    const cy = y + h / 2 + dy;
    if (ic && label && center) { // icon + label centred together as one group (hero buttons)
      const is = Math.min(40, h * 0.5), ls = size || Math.min(24, h * 0.42);
      ctx.font = font(ls, 800); const lw = Math.min(ctx.measureText(label).width, w - is - 44);
      const gx = x + w / 2 - (is + 12 + lw) / 2;
      icon(ctx, ic, gx + is / 2, cy, is, disabled ? '#b8aca0' : iconColor);
      label_(gx + is + 12, cy + 1, { size: ls, color: tc, align: 'left', maxWidth: w - is - 44 });
    } else if (ic && label) {
      const is = Math.min(30, h * 0.55);
      icon(ctx, ic, x + 12 + is / 2, cy, is, disabled ? '#b8aca0' : iconColor);
      label_(x + (12 + is) + (w - 12 - is) / 2, cy + 1, { size: size || Math.min(24, h * 0.42), color: tc, maxWidth: w - is - 28 });
    } else if (ic) {
      icon(ctx, ic, x + w / 2, cy, Math.min(w, h) * 0.55, disabled ? '#b8aca0' : iconColor);
    } else {
      label_(x + w / 2, cy + 1 - (sub ? 10 : 0), { size: size || Math.min(26, h * 0.44), color: tc, maxWidth: w - 20 });
      if (sub) text(ctx, sub, x + w / 2, cy + 14, { size: 14, color: tc, weight: 700, maxWidth: w - 10, oneLine: true }); // a small second line
    }
    if (badge) {
      const bx = x + w - 6, by = y + dy + 6, pulse = this.reduceMotion ? 1 : 1 + Math.sin(this.time * 5) * 0.08;
      ctx.beginPath(); ctx.arc(bx, by, (typeof badge === 'number' ? 12 : 9) * pulse, 0, Math.PI * 2);
      ctx.fillStyle = PAL.badge; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.white; ctx.stroke();
      if (typeof badge === 'number') text(ctx, badge > 9 ? '9+' : String(badge), bx, by + 1, { size: 14, color: PAL.white, weight: 900 });
    }
    ctx.restore();
    return b;
  },

  hit(p) {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return b;
    }
    // a near miss: small buttons reach out to a finger-sized area (minTouch), the closest one wins
    let best = null, bd = 1e9;
    for (const b of this.buttons) {
      if (b.disabled || !b.onTap) continue;
      const mx = Math.max(0, (this.minTouch - b.w) / 2), my = Math.max(0, (this.minTouch - b.h) / 2, 6);
      const dx = Math.max(b.x - p.x, 0, p.x - b.x - b.w), dy = Math.max(b.y - p.y, 0, p.y - b.y - b.h);
      if (dx <= mx && dy <= my && dx + dy < bd) { best = b; bd = dx + dy; }
    }
    return best;
  },
  pointerDown(p) {
    this.pressedInside = true;
    const b = this.hit(p); this.pressed = b && !b.disabled ? b : null;
    if (this.pressed && b.onDrag) b.onDrag(p); // (a slider follows the finger from the first touch)
    return !!this.pressed || this.dialogStack.length > 0;
  },
  pointerMove(p) {
    if (!this.pressed) return;
    if (this.pressed.onDrag) return this.pressed.onDrag(p);
    const b = this.hit(p); this.pressedInside = !!(b && b.id === this.pressed.id);
  },
  // Press a button by id without a finger (screen reader, keyboard).
  press(id) {
    const b = [...this.buttons, ...this.zones].find(q => q.id === id); if (!b || b.disabled || !b.onTap) return;
    if (b.sound !== false) this.audio && this.audio.play(b.sound || 'tap');
    b.onTap();
  },
  announce() { }, // speaks a line to screen readers (a11y.js)
  // Fits the kit to the screen: cssPx = CSS pixels per logical pixel. Text stays 11 CSS px or larger, touch areas 44.
  minTouch: 0,
  fit(cssPx) { cssScale = cssPx; this.minTouch = 44 / cssPx; setFloor(); },
  // The phone's "remove animations" setting: no bounces, pulses, confetti or gliding cameras.
  reduceMotion: false,
  pointerUp(p) {
    const pressed = this.pressed; this.pressed = null; this.pressedInside = true;
    if (pressed) {
      const b = this.hit(p);
      if (b && b.id === pressed.id && !b.disabled && b.onTap) {
        const a = this._anim.get(b.id); if (a) a.pop = this.time;
        if (b.sound !== false) this.audio && this.audio.play(b.sound || 'tap');
        this.haptic(6);
        b.onTap();
      }
      return true;
    }
    if (this.dialogStack.length) {
      const d = this.dialogStack[this.dialogStack.length - 1];
      if (d.dismissable && d._rect) { const r = d._rect; if (p.x < r.x || p.x > r.x + r.w || p.y < r.y || p.y > r.y + r.h) { this.closeDialog(); } }
      return true;
    }
    return false;
  },
  // The touch was taken away by the system: forget the press, tap nothing. True if the kit was holding it.
  pointerCancel() {
    const had = !!this.pressed || this.dialogStack.length > 0;
    this.pressed = null; this.pressedInside = true; return had;
  },

  // ---- Player prefs: vibration and text size (persisted on the device) ----
  get prefs() { return prefs; },
  setPref(k, v) {
    prefs[k] = v; try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch { }
    if (k === 'textSize') { textScale = TEXT_SCALES[v] || 1; setFloor(); }
  },
  get textScale() { return textScale; },
  // Short vibration for tactile moments (ms or a pattern array). Respects the Vibration setting.
  _lastHaptic: -1,
  haptic(ms = 12) {
    if (!prefs.vibrate) return false;
    if (typeof ms === 'number' && ms < 15 && this.time - this._lastHaptic < 0.06) return false; // no buzz storms
    this._lastHaptic = this.time;
    try { if (typeof navigator !== "undefined" && navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) return navigator.vibrate(ms); } catch { }
    return false;
  },

  // ---- Toasts: short floating messages ----
  // At most 2 are on screen; the rest wait in a queue (nothing is dropped). { important: true } jumps
  // the queue and nudges the oldest visible toast off sooner.
  toastY: null,
  toastQueue: [],
  toast(msg, { icon: ic, color, important = false } = {}) {
    msg = String(msg ?? '');
    const dup = this.toasts.find(t => t.msg === msg && t.t < (t.end || 2.6) - 0.4);
    if (dup) { dup.t = Math.min(dup.t, 0.4); dup.end = Math.max(dup.end || 0, dup.important ? 3.4 : 2.6); dup.n = (dup.n || 1) + 1; dup.bump = this.time; return; } // merge repeats
    const q = this.toastQueue.find(t => t.msg === msg);
    if (q) { q.n = (q.n || 1) + 1; if (important) q.important = true; return; }
    const t = { msg, ic, color, t: 0, important }; this.announce(msg);
    if (this.toasts.length < 2 && !this.toastQueue.length) { this.toasts.push(t); return; }
    if (important) {
      const i = this.toastQueue.findIndex(x => !x.important);
      this.toastQueue.splice(i < 0 ? this.toastQueue.length : i, 0, t);
      const old = this.toasts.find(x => !x.important); if (old) old.end = Math.min(old.end || 2.6, Math.max(old.t + 0.35, 1.1)); // make room soon
    } else this.toastQueue.push(t);
  },
  fmt(n) { n = Math.round(+n || 0); return (n < 0 ? '-' : '') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); },

  // Scene title in the shared style: ONE size and top line for every scene (size / y options are ignored so
  // all headers line up), wallet always anchored at the top-right corner. Long titles wrap to two lines at
  // the same size. x is honoured (scenes with a back button start the title after it). Returns the y below.
  HEADER_SIZE: 34, HEADER_Y: 14, WALLET_Y: 18,
  header(ctx, title, { subtitle, x = 20, color = PAL.terracotta, wallet, maxWidth, icon: hic } = {}) {
    title = String(title ?? '');
    const y = this.HEADER_Y, size = Math.min(40, tpx(this.HEADER_SIZE));
    x = Math.max(14, x);
    let ww = 0;
    if (wallet) { const r = this.wallet(ctx, W - 14, this.WALLET_Y, { ...wallet, align: 'right' }); this.walletTap(r); ww = r.w + 12; }
    ctx.save();
    let tx = x;
    if (hic) { // round badge with the scene icon
      const r = Math.round(size * 0.62), cx = x + r, cy = y + size * 0.56;
      ctx.fillStyle = 'rgba(59,42,34,0.18)'; ctx.beginPath(); ctx.arc(cx + 1, cy + 3, r, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createLinearGradient(0, cy - r, 0, cy + r); g.addColorStop(0, '#fffaf2'); g.addColorStop(1, PAL.butter);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
      icon(ctx, hic, cx, cy, r * 1.25);
      tx = x + r * 2 + 10;
    }
    const mw = Math.max(120, Math.min(maxWidth || 9999, W - tx - 14 - ww));
    let fs = size;
    ctx.font = displayFont(fs);
    let lines = ctx.measureText(title).width > mw ? splitLines(ctx, title, mw) : [title];
    if (lines.length > 2) lines = [lines[0], lines.slice(1).join(' ')];
    // only an unbreakable word that cannot fit even on its own line makes the title smaller
    while (fs > 22 && lines.some(l => ctx.measureText(l).width > mw)) { fs -= 1; ctx.font = displayFont(fs); }
    ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
    const lh = fs * 1.0;
    lines.forEach((l, i) => {
      const ly = y + i * lh;
      ctx.fillStyle = 'rgba(90,61,49,0.28)'; ctx.fillText(l, tx + 1, ly + 3);          // soft drop shadow
      ctx.lineWidth = Math.max(5, fs * 0.2); ctx.strokeStyle = PAL.cream; ctx.strokeText(l, tx, ly);
      ctx.fillStyle = color; ctx.fillText(l, tx, ly);
    });
    let by = y + (lines.length - 1) * lh + size * 1.05;
    if (subtitle) {
      text(ctx, subtitle, tx + 2, by + 2, { size: 16, weight: 800, color: PAL.cocoa, align: 'left', baseline: 'top', maxWidth: mw, stroke: { color: 'rgba(255,246,234,0.9)', width: 5 } }); // (reads over a 3D scene too)
      const fitted = fitText(ctx, String(subtitle), tpx(16), 800, mw);
      by += 6 + fitted.px * 1.08 * fitted.lines.length;
    }
    ctx.restore();
    this._headerBottom = by + 6;
    return by + 6;
  },

  // Wallet pill: coins then paw points. x,y = top-left (align 'right': x is the right edge).
  wallet(ctx, x, y, { money, pawPoints, align = 'left', h = 40 } = {}) {
    const parts = [];
    if (money != null) parts.push(['coin', this.fmt(money)]);
    if (pawPoints != null) parts.push(['paw', this.fmt(pawPoints)]);
    ctx.save(); ctx.font = font(19, 900);
    const ws = parts.map(([, s]) => 30 + ctx.measureText(s).width);
    const w = 16 + ws.reduce((a, b) => a + b, 0) + (parts.length - 1) * 14;
    const x0 = align === 'right' ? x - w : x;
    panel(ctx, x0, y, w, h, { fill: PAL.cream, r: h / 2, shadow: true });
    let cx = x0 + 10;
    parts.forEach(([ic, s], i) => {
      if (i) { ctx.fillStyle = 'rgba(90,61,49,0.25)'; ctx.fillRect(cx - 8, y + 9, 2, h - 18); }
      icon(ctx, ic, cx + 12, y + h / 2, 24, ic === 'paw' ? PAL.terracotta : undefined);
      text(ctx, s, cx + 28, y + h / 2 + 1, { size: 19, weight: 900, color: PAL.ink, align: 'left' });
      cx += ws[i] + 14;
    });
    ctx.restore();
    return { x: x0, y, w, h };
  },

  // Tapping the wallet opens the ways to earn, on every page (main.js sets onWallet).
  walletTap(r) { if (this.onWallet) this._frame.push({ id: 'wallet', x: r.x, y: r.y, w: r.w, h: r.h, onTap: this.onWallet }); },

  // ---- Modal dialog: { title, body, buttons: [{label, onTap, style}], draw?(ctx, x, y, w, h) } ----
  dialog(d) { this.announce([d.title, d.body].filter(Boolean).join('. ')); d._t = 0; this.dialogStack.push(d); this.pressed = null; this.audio && this.audio.play('open'); },
  closeDialog() { this.dialogStack.pop(); this.pressed = null; },

  update(dt) {
    this.time += dt;
    // toasts: a waiting queue makes the visible ones move on a little sooner (but still readable)
    for (const t of this.toasts) {
      t.t += dt; t.end ??= t.important ? 3.4 : 2.6;
      if (this.toastQueue.length && !t.important) t.end = Math.min(t.end, Math.max(1.9, t.t + 0.35));
    }
    this.toasts = this.toasts.filter(t => t.t < t.end);
    while (this.toasts.length < 2 && this.toastQueue.length) this.toasts.push(this.toastQueue.shift());
    for (const d of this.dialogStack) d._t = (d._t || 0) + dt;
    if (this._anim.size > 300) for (const [k, a] of this._anim) if (this.time - a.seen > 5) this._anim.delete(k);
  },

  drawOverlay(ctx) {
    // toasts first: a dialog's dim layer then covers them (floating messages never sit on top of a dialog)
    // toasts sit low (above the bottom nav and action row), newest at the bottom; older ones slide up
    const baseY = this.toastY ?? (H - 104 - 132);
    // measure first (long messages wrap to two lines), then stack upwards from the newest
    const pad = t => (t.ic ? 78 : 48);
    for (const t of this.toasts) {
      const label = t.n > 1 ? `${t.msg}  x${t.n}` : t.msg;
      if (t._label !== label || t._ts !== textScale) {
        t._label = label; t._ts = textScale;
        ctx.font = font(22); const one = ctx.measureText(label).width;
        if (one + pad(t) <= W - 30) { t._lines = [label]; t._w = one + pad(t); t._fs = 22; }
        else {
          ctx.font = font(20); t._lines = splitLines(ctx, label, W - 30 - pad(t)).slice(0, 2); t._fs = 20;
          t._w = Math.min(W - 30, Math.max(...t._lines.map(l => ctx.measureText(l).width)) + pad(t));
        }
        t._h = t._lines.length > 1 ? 50 + tpx(20) * 1.2 : 54;
      }
    }
    let acc = 0;
    for (let i = this.toasts.length - 1; i >= 0; i--) { const t = this.toasts[i]; t._target = baseY - acc - (t._h - 54) / 2; acc += t._h + 8; }
    this.toasts.forEach(t => {
      const target = t._target;
      t._y = t._y == null ? target : t._y + (target - t._y) * 0.25;
      const kin = this.reduceMotion ? 1 : Math.min(1, t.t / 0.35), a = Math.min(1, t.t * 6, ((t.end || 2.6) - t.t) * 3);
      ctx.save(); ctx.globalAlpha = Math.max(0, a);
      const tw = t._w, th = t._h;
      const yy = t._y + (1 - easeOutBack(kin)) * 26;
      const bump = t.bump ? Math.max(0, 1 - (this.time - t.bump) / 0.25) * 0.06 : 0;
      const sc = 0.9 + 0.1 * easeOutBack(kin) + bump;
      ctx.translate(W / 2, yy); ctx.scale(sc, sc); ctx.translate(-W / 2, -yy);
      panel(ctx, W / 2 - tw / 2, yy - th / 2 + 1, tw, th, { fill: t.color || PAL.white, r: Math.min(27, th / 2), border: t.important ? PAL.terracotta : PAL.cocoa });
      if (t.ic) {
        ctx.beginPath(); ctx.arc(W / 2 - tw / 2 + 30, yy + 1, 19, 0, Math.PI * 2); ctx.fillStyle = t.important ? 'rgba(244,167,185,0.6)' : 'rgba(255,217,122,0.55)'; ctx.fill();
        icon(ctx, t.ic, W / 2 - tw / 2 + 30, yy + 1, 26);
      }
      const tx = W / 2 + (t.ic ? 15 : 0), mw = tw - (t.ic ? 78 : 40), n = t._lines.length, lh = tpx(t._fs) * 1.18;
      t._lines.forEach((l, k) => text(ctx, l, tx, yy + 1 + (k - (n - 1) / 2) * lh, { size: t._fs, maxWidth: mw }));
      ctx.restore();
    });
    // dialogs are drawn after the scene so their buttons sit on top
    if (this.dialogStack.length) {
      // only the top dialog's buttons are active
      this._frame = []; this._zones = []; this.onDialogDraw && this.onDialogDraw();
      const d = this.dialogStack[this.dialogStack.length - 1];
      const age = d._t || 0, k = this.reduceMotion ? 1 : Math.min(1, age / 0.28);
      ctx.save();
      ctx.fillStyle = `rgba(40,25,18,${0.5 * Math.min(1, age / 0.18)})`; ctx.fillRect(0, 0, W, H);
      const w = d.w || 460;
      // titles wrap onto two lines instead of being squashed
      let tl = [], tfs = 30;
      if (d.title) { // every title line uses the same size: wrap first, shrink all lines together only if needed
        const tw = w - 48;
        ctx.font = font(tfs); tl = splitLines(ctx, String(d.title), tw);
        while (tfs > 20 && (tl.length > 2 || tl.some(l => ctx.measureText(l).width > tw))) { tfs -= 1; ctx.font = font(tfs); tl = splitLines(ctx, String(d.title), tw); }
      }
      const tlh = tpx(tfs) * 1.12, extraT = Math.max(0, tl.length - 1) * tlh;
      const top = (d.icon ? 36 : 0) + (d.title ? 80 + extraT : 30);
      d._top = top;
      let h = d.h || 360;
      if (d.body && !d.draw) { // fit height to the text (never a big empty band); d.h acts as a minimum
        // long texts get smaller words before they could run under the buttons
        d._fs = 21; while (d._fs > 11 && top + 116 + measureWrap(ctx, d.body, w - 60, d._fs) > H - 80) d._fs -= 0.5;
        const fit = top + (d.icon ? 6 : 0) + measureWrap(ctx, d.body, w - 60, d._fs) + 22 + 88;
        h = Math.min(H - 80, d.h ? Math.max(d.h, fit) : Math.max(220, fit));
      } else if (!d.body && !d.draw && !d.h) h = top + 100;
      else if (d.draw) h = Math.min(H - 40, h + extraT); // custom content is shifted below a wrapped title
      const x = (W - w) / 2, y = Math.max(20, (H - h) / 2);
      d._rect = { x, y, w, h };
      const sc = 0.82 + 0.18 * easeOutBack(k);
      ctx.translate(W / 2, y + h / 2); ctx.scale(sc, sc); ctx.translate(-W / 2, -(y + h / 2));
      ctx.globalAlpha = Math.min(1, age / 0.12);
      panel(ctx, x, y, w, h, { fill: PAL.cream, r: 28 });
      // scalloped header band
      ctx.save(); roundRect(ctx, x, y, w, h, 28); ctx.clip();
      ctx.fillStyle = 'rgba(247,185,139,0.28)'; ctx.fillRect(x, y, w, 14);
      for (let i = 0; i < w / 28 + 1; i++) { ctx.beginPath(); ctx.arc(x + 14 + i * 28, y + 14, 14, 0, Math.PI); ctx.fill(); }
      ctx.restore();
      let ty = y + 46;
      if (d.icon) {
        const bob = this.reduceMotion ? 0 : Math.sin(this.time * 3) * 2;
        ctx.beginPath(); ctx.arc(W / 2, y + 2 + bob, 34, 0, Math.PI * 2); ctx.fillStyle = PAL.butter; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
        icon(ctx, d.icon, W / 2, y + 2 + bob, 40);
        ty += 30;
      }
      tl.forEach((l, i) => text(ctx, l, W / 2, ty + i * tlh, { size: tfs, color: PAL.terracotta }));
      if (d.closeX) this.button(ctx, { id: 'dlg_close', x: x + w - 60, y: y + 12, w: 48, h: 48, label: '×', name: 'Close', size: 30, style: 'round', color: PAL.cream, onTap: () => this.closeDialog() });
      if (d.draw) d.draw(ctx, x, y + extraT, w, h - extraT);
      if (d.body) wrapText(ctx, d.body, x + 30, y + top + (d.icon ? 6 : 0), w - 60, { size: d._fs || 21 });
      const bs = d.buttons || [{ label: 'OK' }];
      const bw = Math.min(200, (w - 40 - (bs.length - 1) * 14) / bs.length);
      bs.forEach((bb, i) => {
        const bx = W / 2 - (bs.length * bw + (bs.length - 1) * 14) / 2 + i * (bw + 14);
        this.button(ctx, { id: 'dlg_' + (bb.id || bb.label), x: bx, y: y + h - 88, w: bw, h: 62, label: bb.label, icon: bb.icon, center: !!bb.icon, iconColor: bb.iconColor, disabled: bb.disabled, color: bb.color,
          style: bb.style || (i === bs.length - 1 ? 'primary' : 'secondary'),
          onTap: () => { this.closeDialog(); bb.onTap && bb.onTap(); } });
      });
      ctx.restore();
    }
  },
};

// Need bar with icon, used by HUDs. value 0..100
export function needBar(ctx, x, y, w, value, ic, color) {
  value = Math.max(0, Math.min(100, +value || 0));
  const low = value < 25;
  const t = ui.time;
  icon(ctx, ic, x + 14, y + 12 + (low ? Math.sin(t * 8) * 1.5 : 0), 24);
  ctx.save();
  ctx.fillStyle = 'rgba(90,61,49,0.16)'; roundRect(ctx, x + 32, y + 4, w - 32, 16, 8); ctx.fill();
  const fw = Math.max(16, (w - 32) * value / 100), c = low ? PAL.coral : (color || PAL.sage);
  const g = ctx.createLinearGradient(0, y + 4, 0, y + 20);
  g.addColorStop(0, shade(c, 0.25)); g.addColorStop(1, c);
  ctx.fillStyle = g; roundRect(ctx, x + 32, y + 4, fw, 16, 8); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; roundRect(ctx, x + 37, y + 6.5, Math.max(4, fw - 10), 4, 2); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, x + 32, y + 4, w - 32, 16, 8); ctx.stroke();
  ctx.restore();
}
