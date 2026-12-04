// Dev scene: dog gallery for the renderer piece and critics. ?demo=basic&scene=gallery
import { game } from '../game.js';
import { PAL, text } from '../ui.js';
import { W, H } from '../config.js';
export const gallery = {
  enter() { }, update() { },
  draw(ctx) { ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, W, H); text(ctx, 'gallery', W / 2, 40); },
};
