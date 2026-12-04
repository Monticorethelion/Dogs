// Bottom navigation bar shared by the main scenes. Call drawNav(ctx, 'home') at the end of draw().
// Tabs register themselves in the ui button registry (ids 'nav_<scene>'), so taps, pressButton and
// dialogs behave exactly like ui.button. A red dot appears on Foster when there is unread mail or a
// waiting foster offer.
import { game } from './game.js';
import { ui, PAL, text, icon, roundRect, shade } from './ui.js';
import { W, H } from './config.js';

export const NAV_H = 104;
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

  const bw = W / ITEMS.length, badgeN = fosterBadge();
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
  ctx.restore();
}
