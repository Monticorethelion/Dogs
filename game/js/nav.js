// Bottom navigation bar shared by the main scenes. Call drawNav(ctx, 'home') at the end of draw().
import { game } from './game.js';
import { ui, PAL, text } from './ui.js';
import { W, H } from './config.js';

export const NAV_H = 104;
const ITEMS = [
  { id: 'home', label: 'Home', icon: 'house' },
  { id: 'walk', label: 'Walk', icon: 'paw' },
  { id: 'training', label: 'Tricks', icon: 'star' },
  { id: 'contest', label: 'Contests', icon: 'bolt' },
  { id: 'shop', label: 'Shop', icon: 'coin' },
  { id: 'foster', label: 'Foster', icon: 'heart' },
];
export function drawNav(ctx, current) {
  ctx.fillStyle = PAL.paper; ctx.fillRect(0, H - NAV_H, W, NAV_H);
  ctx.fillStyle = PAL.cocoa; ctx.fillRect(0, H - NAV_H, W, 3);
  const bw = W / ITEMS.length;
  ITEMS.forEach((it, i) => {
    const sel = it.id === current;
    ui.button(ctx, { id: 'nav_' + it.id, x: i * bw + 5, y: H - NAV_H + 12, w: bw - 10, h: 62, icon: it.icon,
      style: sel ? 'primary' : 'secondary', color: sel ? PAL.butter : undefined, onTap: () => { if (!sel) game.go(it.id); } });
    text(ctx, it.label, i * bw + bw / 2, H - 16, { size: 15, color: PAL.cocoa });
  });
}
