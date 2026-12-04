// Scene: title (stub - to be implemented by its piece)
import { game } from '../game.js';
import { ui, PAL, text } from '../ui.js';
import { drawNav } from '../nav.js';
import { W, H } from '../config.js';

export const title = {
  enter(params) { },
  update(dt) { },
  draw(ctx) {
    ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, W, H);
    text(ctx, 'title (coming soon)', W / 2, H / 2, { size: 30 });
    ui.button(ctx, { id: 'start', x: W / 2 - 120, y: H * 0.7, w: 240, h: 70, label: 'Start', onTap: () => game.go(game.state.flags.introDone ? 'home' : 'intro') });
  },
};
