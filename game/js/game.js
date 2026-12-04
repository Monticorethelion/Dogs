// Shared game singleton. Import this from any module: `import { game } from './game.js'`.
// Wired up by main.js (ctx, canvas, scenes, ui, saveState). Scenes switch with game.go(name, params).
import { W, H } from './config.js';

export const game = {
  W, H, ctx: null, canvas: null,
  state: null,
  scene: null,
  sceneName: null,
  time: 0,          // seconds since boot (animation clock)
  timeScale: 1,     // debug: speed up animation clock
  clockOffsetMs: 0, // debug: shifts the "real world" clock forward (for testing growth/needs)
  now() { return Date.now() + this.clockOffsetMs; },
  scale: 1, offX: 0, offY: 0,
  pointer: { x: 0, y: 0, down: false },

  go(name, params = {}) {
    const scenes = this.scenes;
    if (!scenes[name]) { console.warn('unknown scene', name); return; }
    if (this.scene && this.scene.exit) this.scene.exit();
    this.sceneName = name;
    this.scene = scenes[name];
    this.ui.resetButtons();
    if (this.scene.enter) this.scene.enter(params);
    this.save();
  },
  save() { if (this.state && this.saveState) this.saveState(this.state, this.now()); },
};
