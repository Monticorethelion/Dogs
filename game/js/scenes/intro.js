// Scene: intro (stub - to be implemented by its piece)
import { game } from '../game.js';
import { ui, PAL, text } from '../ui.js';
import { drawNav } from '../nav.js';
import { W, H } from '../config.js';

export const intro = {
  enter(params) { },
  update(dt) { },
  draw(ctx) {
    ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, W, H);
    text(ctx, 'intro (coming soon)', W / 2, H / 2, { size: 30 });
    drawNav(ctx, 'intro');
  },
};
