// DogGame engine: canvas setup, fixed logical resolution, scene manager, input, debug hooks.
// Logical canvas is W x H (portrait). All scene code draws in logical units.
import { W, H, setH } from './config.js';
import { game } from './game.js';
import { loadState, saveState, simulateTime, newGame } from './state.js';
import { ui } from './ui.js';
import { closeSheet } from './nav.js';
import { audio } from './audio.js';
import { scenes } from './scenes/index.js';
import { earnDialog } from './scenes/shop.js';
import './foster-sim.js';
import { gfx } from './gfx/gfx.js';
import { initA11y } from './a11y.js';
import { loadSculpts } from './dog3d/sculpt.js';

const canvas = document.getElementById('game');
gfx.init(canvas);
const ctx = canvas.getContext('2d');
Object.assign(game, { ctx, canvas, scenes, ui, audio, saveState, gfx });
// Default background music per scene (scenes may override in enter()).
const SCENE_MUSIC = { home: 'home', training: 'training', foster: 'foster', shop: 'shop', walk: 'walk', gallery: null, contest: 'contest' };
const goRaw = game.go.bind(game);
game.go = (name, params) => { if (name in SCENE_MUSIC) audio.music(SCENE_MUSIC[name]); gfx.use(null); goRaw(name, params); };
ui.audio = audio; ui.onWallet = earnDialog;

window.__game = game; // debug + test harness hook

function resize() {
  const dpr = Math.min(3, window.devicePixelRatio || 1); // (past 3 nobody sees more detail, but the canvas costs a third more)
  // the strip beside a camera hole stays empty, so the hole never covers a title
  const cut = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cutout')) || 0;
  const vw = window.innerWidth, vh = window.innerHeight - cut;
  setH(Math.round(Math.max(860, Math.min(1240, W * vh / vw))));
  game.H = H;
  const s = Math.min(vw / W, vh / H);
  game.scale = s;
  const cw = Math.round(W * s), ch = Math.round(H * s);
  game.offX = Math.round((vw - cw) / 2); game.offY = cut + Math.round((vh - ch) / 2);
  canvas.style.left = game.offX + 'px'; canvas.style.top = game.offY + 'px';
  canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
  canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
  game.pixelRatio = (cw * dpr) / W;
  ui.fit(cw / W);
  gfx.resize(game.offX, game.offY, cw, ch, dpr);
}
window.addEventListener('resize', resize);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
ui.reduceMotion = calm.matches; calm.addEventListener('change', () => { ui.reduceMotion = calm.matches; });
resize();

function toLogical(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H, id: e.pointerId };
}
// A finger belongs to whoever took its press, the kit (a button, a dialog) or the scene, until it lifts.
const sceneFingers = new Set();
function fingerDown(p) {
  if (ui.pointerDown(p)) return;
  sceneFingers.add(p.id);
  game.scene && game.scene.onDown && game.scene.onDown(p);
}
function fingerUp(p) {
  if (!sceneFingers.delete(p.id)) { ui.pointerUp(p); return; }
  if (ui.dialogStack.length) { game.scene && game.scene.onCancel && game.scene.onCancel(p); return; } // a dialog opened over it: let go, do nothing
  game.scene && game.scene.onUp && game.scene.onUp(p);
}
canvas.addEventListener('pointerdown', e => {
  audio.unlock();
  canvas.setPointerCapture(e.pointerId);
  const p = toLogical(e); Object.assign(game.pointer, p, { down: true });
  fingerDown(p);
});
canvas.addEventListener('pointermove', e => {
  const p = toLogical(e); Object.assign(game.pointer, p);
  ui.pointerMove(p);
  game.scene && game.scene.onMove && game.scene.onMove(p);
});
const up = e => {
  const p = toLogical(e); Object.assign(game.pointer, p, { down: false });
  fingerUp(p);
};
canvas.addEventListener('pointerup', up);
// The system took the touch away (an edge swipe, a call): let go without pressing anything.
canvas.addEventListener('pointercancel', e => {
  const p = toLogical(e); Object.assign(game.pointer, p, { down: false });
  if (!sceneFingers.delete(p.id)) { ui.pointerCancel(); return; }
  game.scene && game.scene.onCancel && game.scene.onCancel(p);
});
// Android back button (sent by the native shell) and Escape key
window.addEventListener('keydown', e => { if (e.key === 'Escape') onBack(); });
// Returns false when there is nothing left to go back from: the native shell then leaves the app.
function onBack() {
  if (closeSheet()) return true;
  if (ui.dialogStack.length) { ui.closeDialog(); return true; }
  if (game.scene && game.scene.onBack && game.scene.onBack()) return true;
  if (game.sceneName !== 'home' && game.sceneName !== 'title') { game.go('home'); return true; }
  return false;
}
window.doggameBack = onBack;

// Real-time simulation (needs decay, growth, fosters arriving) runs every few seconds.
let simAcc = 0;
function tickSim(force) {
  if (!game.state) return;
  simulateTime(game.state, game.now());
  if (force) game.save();
}

let last = performance.now();
let saveAcc = 0;
function frame(t) {
  let dt = Math.min(0.05, (t - last) / 1000); last = t;
  dt *= game.timeScale;
  game.time += dt;
  simAcc += dt; saveAcc += dt;
  if (simAcc > 2) { simAcc = 0; tickSim(false); }
  if (saveAcc > 10) { saveAcc = 0; game.save(); }
  // One bad frame must never stop the game loop: log and keep going.
  try {
    if (game.scene && game.scene.update) game.scene.update(dt);
    ui.update(dt);
    gfx.render(dt);
    ui.beginFrame();
    ctx.setTransform(game.pixelRatio, 0, 0, game.pixelRatio, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (game.scene && game.scene.draw) game.scene.draw(ctx);
    ui.drawOverlay(ctx);
  } catch (e) {
    if (!frame.errs) frame.errs = 0;
    if (frame.errs++ < 5) console.error('frame error', e);
    ctx.restore && ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) game.save(); else { tickSim(true); }
});

// ---- Debug / test API (used by tools/shot.mjs and critics) ----
game.debug = {
  reset() { game.state = newGame(game.now()); game.save(); },
  advanceHours(h) { game.clockOffsetMs += h * 3600e3; tickSim(true); },
  setState(fn) { fn(game.state); game.save(); },
  tap(x, y) {
    const p = { x, y, id: 1 };
    fingerDown(p); fingerUp(p);
  },
  drag(points) { // [[x,y],...]
    const [x0, y0] = points[0];
    const p0 = { x: x0, y: y0, id: 1 };
    fingerDown(p0);
    for (const [x, y] of points.slice(1)) { const p = { x, y, id: 1 }; ui.pointerMove(p); game.scene.onMove && game.scene.onMove(p); }
    const [xl, yl] = points[points.length - 1];
    const pl = { x: xl, y: yl, id: 1 };
    fingerUp(pl);
  },
  buttons() { return ui.buttons.map(b => ({ id: b.id, label: b.label, x: b.x + b.w / 2, y: b.y + b.h / 2 })); },
  pressButton(id) { const b = ui.buttons.find(b => b.id === id || b.label === id); if (b) { b.onTap(); return true; } return false; },
};

// ---- Boot ----
const params = new URLSearchParams(location.search);
game.state = params.has('fresh') ? null : loadState();
if (!game.state) game.state = newGame(game.now());
simulateTime(game.state, game.now());
if (params.has('demo')) {
  const { applyDemo } = await import('./demo.js');
  applyDemo(game.state, params.get('demo'), game.now());
}
initA11y(canvas);
await Promise.race([loadSculpts(), new Promise(r => setTimeout(r, 6000))]); // the dog models: read once, before any scene builds a dog
game.go(params.get('scene') || 'title');
requestAnimationFrame(frame);
