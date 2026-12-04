// Shared UI kit: palette, fonts, immediate-mode buttons, panels, icons, toasts, dialogs.
// Usage inside a scene's draw(ctx): `ui.button(ctx, { id, x, y, w, h, label, icon, onTap })`.
// Buttons are registered each frame while drawn; taps hit-test against the latest frame.
import { W, H } from './config.js';

export const PAL = {
  cream: '#fff6ea', paper: '#fbe8d3', peach: '#f7b98b', coral: '#ef8a6a', terracotta: '#c8644a',
  cocoa: '#5a3d31', ink: '#3b2a22', sage: '#9cc5a1', mint: '#cfe9d2', sky: '#a9d6f0', butter: '#ffd97a',
  rose: '#f4a7b9', lilac: '#c7b6e8', white: '#ffffff', shadow: 'rgba(59,42,34,0.18)',
};
export const FONT = '"Nunito", "Varela Round", "Quicksand", "Trebuchet MS", system-ui, sans-serif';
export const font = (px, weight = 800) => `${weight} ${px}px ${FONT}`;

export function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export function text(ctx, str, x, y, { size = 22, color = PAL.ink, align = 'center', baseline = 'middle', weight = 800, maxWidth, stroke } = {}) {
  ctx.font = font(size, weight); ctx.textAlign = align; ctx.textBaseline = baseline;
  if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = stroke.width || 5; ctx.strokeStyle = stroke.color || PAL.white; ctx.strokeText(str, x, y, maxWidth); }
  ctx.fillStyle = color; ctx.fillText(str, x, y, maxWidth);
}

// Word-wrap text into lines within maxWidth. Returns the height used.
export function wrapText(ctx, str, x, y, maxWidth, { size = 20, lineH = 1.3, color = PAL.ink, align = 'left', weight = 700 } = {}) {
  ctx.font = font(size, weight); ctx.textAlign = align; ctx.textBaseline = 'top'; ctx.fillStyle = color;
  let yy = y;
  for (const para of String(str).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (ctx.measureText(t).width > maxWidth && line) { ctx.fillText(line, x, yy); yy += size * lineH; line = word; }
      else line = t;
    }
    ctx.fillText(line, x, yy); yy += size * lineH;
  }
  return yy - y;
}

export function panel(ctx, x, y, w, h, { fill = PAL.cream, r = 22, border = PAL.cocoa, shadow = true } = {}) {
  if (shadow) { ctx.fillStyle = PAL.shadow; roundRect(ctx, x, y + 6, w, h, r); ctx.fill(); }
  ctx.fillStyle = fill; roundRect(ctx, x, y, w, h, r); ctx.fill();
  if (border) { ctx.lineWidth = 3; ctx.strokeStyle = border; ctx.stroke(); }
}

// ---- Icons (procedural, original) ----
export function icon(ctx, name, x, y, s = 28, color) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 28, s / 28);
  const f = (c) => { ctx.fillStyle = c; ctx.fill(); };
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  switch (name) {
    case 'heart':
      ctx.beginPath(); ctx.moveTo(0, 10); ctx.bezierCurveTo(-16, -2, -10, -16, 0, -7); ctx.bezierCurveTo(10, -16, 16, -2, 0, 10); f(color || PAL.coral); break;
    case 'coin':
      ctx.beginPath(); ctx.arc(0, 0, 12, 0, 7); f(color || '#f2c14e'); ctx.lineWidth = 2.5; ctx.strokeStyle = '#b8862b'; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, 7); ctx.stroke(); break;
    case 'paw': {
      const c = color || PAL.cocoa;
      ctx.beginPath(); ctx.ellipse(0, 5, 8, 7, 0, 0, 7); f(c);
      for (const [px, py] of [[-9, -4], [-3.5, -10], [3.5, -10], [9, -4]]) { ctx.beginPath(); ctx.ellipse(px, py, 3.6, 4.5, 0, 0, 7); f(c); }
      break; }
    case 'bone':
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-9, -3.5, 18, 7, 3) : ctx.rect(-9, -3.5, 18, 7); f(color || PAL.cream);
      for (const [px, py] of [[-10, -4], [-10, 4], [10, -4], [10, 4]]) { ctx.beginPath(); ctx.arc(px, py, 4.5, 0, 7); f(color || PAL.cream); }
      break;
    case 'drop':
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.bezierCurveTo(8, -2, 10, 3, 10, 5); ctx.arc(0, 5, 10, 0, Math.PI); ctx.bezierCurveTo(-10, 3, -8, -2, 0, -12); f(color || '#6cb7e6'); break;
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 5.5 : 13, a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); f(color || PAL.butter); break; }
    case 'sparkle':
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.quadraticCurveTo(2, -2, 12, 0); ctx.quadraticCurveTo(2, 2, 0, 12); ctx.quadraticCurveTo(-2, 2, -12, 0); ctx.quadraticCurveTo(-2, -2, 0, -12); f(color || PAL.sky); break;
    case 'bolt':
      ctx.beginPath(); ctx.moveTo(3, -13); ctx.lineTo(-7, 2); ctx.lineTo(0, 2); ctx.lineTo(-3, 13); ctx.lineTo(8, -3); ctx.lineTo(1, -3); ctx.closePath(); f(color || PAL.butter); break;
    case 'ball':
      ctx.beginPath(); ctx.arc(0, 0, 11, 0, 7); f(color || '#d6e85a'); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(-14, 0, 11, -0.8, 0.8); ctx.stroke(); ctx.beginPath(); ctx.arc(14, 0, 11, Math.PI - 0.8, Math.PI + 0.8); ctx.stroke(); break;
    case 'house':
      ctx.beginPath(); ctx.moveTo(-12, -1); ctx.lineTo(0, -12); ctx.lineTo(12, -1); ctx.lineTo(9, -1); ctx.lineTo(9, 11); ctx.lineTo(-9, 11); ctx.lineTo(-9, -1); ctx.closePath(); f(color || PAL.terracotta); break;
    case 'back':
      ctx.strokeStyle = color || PAL.ink; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(6, -10); ctx.lineTo(-5, 0); ctx.lineTo(6, 10); ctx.stroke(); break;
    default:
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); f(color || PAL.peach);
  }
  ctx.restore();
}

// ---- Immediate-mode button registry ----
export const ui = {
  buttons: [],      // buttons drawn last frame (hit-test targets)
  _frame: [],
  pressed: null,
  toasts: [],
  dialogStack: [],
  resetButtons() { this.buttons = []; this._frame = []; this.pressed = null; },
  beginFrame() { this.buttons = this._frame; this._frame = []; },

  // Draws and registers a button. style: 'primary' | 'secondary' | 'round' | 'ghost'
  button(ctx, { id, x, y, w, h, label = '', icon: ic, onTap, style = 'primary', disabled = false, color, size }) {
    const b = { id: id || label, x, y, w, h, label, onTap, disabled };
    this._frame.push(b);
    const isDown = this.pressed && this.pressed.id === b.id && !disabled;
    const dy = isDown ? 4 : 0;
    const base = disabled ? '#d9cfc5' : (color || (style === 'secondary' ? PAL.cream : style === 'ghost' ? 'rgba(255,255,255,0.7)' : PAL.coral));
    const r = style === 'round' ? Math.min(w, h) / 2 : 18;
    ctx.save();
    if (!isDown) { ctx.fillStyle = 'rgba(59,42,34,0.25)'; roundRect(ctx, x, y + 5, w, h, r); ctx.fill(); }
    ctx.fillStyle = base; roundRect(ctx, x, y + dy, w, h, r); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
    // highlight
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; roundRect(ctx, x + 6, y + dy + 4, w - 12, h * 0.36, r * 0.7); ctx.fill();
    const tc = style === 'primary' && !disabled && !color ? PAL.white : PAL.ink;
    if (ic && label) {
      icon(ctx, ic, x + 26, y + h / 2 + dy, Math.min(30, h * 0.55));
      text(ctx, label, x + w / 2 + 14, y + h / 2 + dy + 1, { size: size || Math.min(24, h * 0.42), color: tc, maxWidth: w - 56 });
    } else if (ic) {
      icon(ctx, ic, x + w / 2, y + h / 2 + dy, Math.min(w, h) * 0.55);
    } else {
      text(ctx, label, x + w / 2, y + h / 2 + dy + 1, { size: size || Math.min(26, h * 0.44), color: tc, maxWidth: w - 20 });
    }
    ctx.restore();
    return b;
  },

  hit(p) {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y - 4 && p.y <= b.y + b.h + 6) return b;
    }
    return null;
  },
  pointerDown(p) {
    if (this.dialogStack.length) { this.pressed = this.hit(p); return true; }
    const b = this.hit(p); if (b && !b.disabled) { this.pressed = b; return true; } return false;
  },
  pointerMove(p) { },
  pointerUp(p) {
    const pressed = this.pressed; this.pressed = null;
    if (pressed) {
      const b = this.hit(p);
      if (b && b.id === pressed.id && !b.disabled && b.onTap) { this.audio && this.audio.play('tap'); b.onTap(); }
      return true;
    }
    return this.dialogStack.length > 0;
  },

  // ---- Toasts: short floating messages ----
  toast(msg, { icon: ic, color } = {}) { this.toasts.push({ msg, ic, color, t: 0 }); if (this.toasts.length > 3) this.toasts.shift(); },

  // ---- Modal dialog: { title, body, buttons: [{label, onTap, style}], draw?(ctx, x, y, w, h) } ----
  dialog(d) { this.dialogStack.push(d); },
  closeDialog() { this.dialogStack.pop(); },

  update(dt) { for (const t of this.toasts) t.t += dt; this.toasts = this.toasts.filter(t => t.t < 2.6); },

  drawOverlay(ctx) {
    // dialogs are drawn after the scene so their buttons sit on top
    if (this.dialogStack.length) {
      // only the top dialog's buttons are active
      this._frame = [];
      const d = this.dialogStack[this.dialogStack.length - 1];
      ctx.fillStyle = 'rgba(40,25,18,0.45)'; ctx.fillRect(0, 0, W, H);
      const w = d.w || 460, h = d.h || 360, x = (W - w) / 2, y = (H - h) / 2;
      panel(ctx, x, y, w, h, { fill: PAL.cream });
      if (d.title) text(ctx, d.title, W / 2, y + 42, { size: 30, color: PAL.terracotta });
      if (d.draw) d.draw(ctx, x, y, w, h);
      if (d.body) wrapText(ctx, d.body, x + 30, y + (d.title ? 80 : 30), w - 60, { size: 21 });
      const bs = d.buttons || [{ label: 'OK' }];
      const bw = Math.min(200, (w - 40 - (bs.length - 1) * 14) / bs.length);
      bs.forEach((bb, i) => {
        const bx = W / 2 - (bs.length * bw + (bs.length - 1) * 14) / 2 + i * (bw + 14);
        this.button(ctx, { id: 'dlg_' + (bb.id || bb.label), x: bx, y: y + h - 86, w: bw, h: 62, label: bb.label, style: bb.style || (i === bs.length - 1 ? 'primary' : 'secondary'),
          onTap: () => { this.closeDialog(); bb.onTap && bb.onTap(); } });
      });
    }
    let ty = 120;
    for (const t of this.toasts) {
      const a = Math.min(1, t.t * 5, (2.6 - t.t) * 3);
      ctx.save(); ctx.globalAlpha = a;
      ctx.font = font(22); const tw = ctx.measureText(t.msg).width + (t.ic ? 70 : 44);
      panel(ctx, W / 2 - tw / 2, ty - 24 - (1 - Math.min(1, t.t * 5)) * 20, tw, 50, { fill: t.color || PAL.white, r: 25 });
      if (t.ic) icon(ctx, t.ic, W / 2 - tw / 2 + 30, ty + 1, 26);
      text(ctx, t.msg, W / 2 + (t.ic ? 14 : 0), ty + 1, { size: 22 });
      ctx.restore(); ty += 60;
    }
  },
};

// Need bar with icon, used by HUDs. value 0..100
export function needBar(ctx, x, y, w, value, ic, color) {
  icon(ctx, ic, x + 14, y + 12, 24);
  ctx.fillStyle = 'rgba(90,61,49,0.18)'; roundRect(ctx, x + 32, y + 4, w - 32, 16, 8); ctx.fill();
  ctx.fillStyle = value < 25 ? PAL.coral : color; roundRect(ctx, x + 32, y + 4, Math.max(16, (w - 32) * value / 100), 16, 8); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, x + 32, y + 4, w - 32, 16, 8); ctx.stroke();
}
