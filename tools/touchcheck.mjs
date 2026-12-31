// Touch checks: real fingers on the real game, on a stepped clock. A finger that a scene saw go down must also leave it,
// whatever happens meanwhile: a card opens under it, or a second finger taps a button. Exits 1 if a finger stays stuck.
// Usage: node tools/touchcheck.mjs [--root path/to/repo] [--part test]
//   home: stroke a dog, get interrupted, lift; then petting, brushing and throwing the ball must work as they always do
//   card: a finger that lifts after a card opened does nothing: no throw, no call, and the card stays
//   walk: steer the dog, get interrupted, lift; then one finger must steer again
//   test: the page that compares old and new dogs: one finger turns the view, also after the phone took a touch away; Coat keeps the close-up
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') && a.push([v.slice(2), arr[i + 1]]), a), []));
const root = path.join(path.resolve(args.root || fileURLToPath(new URL('..', import.meta.url))), 'game');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]), f = path.join(root, u === '/' ? 'index.html' : u);
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const browser = await chromium.launch();

// The page's clock only moves when we step it, and random numbers are seeded, so runs repeat.
const clock = () => {
  let t = 0, cb = null, seed = 7; const t0 = Date.now();
  performance.now = () => t; Date.now = () => t0 + t;
  Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  window.requestAnimationFrame = f => { cb = f; return 1; };
  window.__frame = () => { t += 50; const f = cb; cb = null; if (f) f(t); };
  window.__step = secs => { for (let n = Math.ceil(secs / 0.05); n > 0; n--) window.__frame(); };
};
let bad = 0;
const report = (who, name, value, ok) => { if (!ok) bad++; console.log(`${ok ? '  ok ' : ' BAD '} ${who.padEnd(24)} ${name.padEnd(34)} ${JSON.stringify(value)}`); };

async function open(scene) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true }), page = await ctx.newPage();
  const errors = []; page.on('console', m => m.type() === 'error' && errors.push(m.text())); page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(`(${clock})()`); await page.goto(`http://localhost:${server.address().port}/index.html?demo=basic&scene=${scene}`);
  await page.waitForFunction(() => window.__game && window.__game.scene, null, { polling: 100 });
  await page.evaluate(async () => {
    const { makeDog } = await import('./js/state.js'), g = window.g = window.__game, home = g.sceneName === 'home';
    g.gfx.renderer.render = (scene, cam) => { scene.updateMatrixWorld(); if (!cam.parent) cam.updateMatrixWorld(); }; // nobody looks at the 3D picture: only move things into place
    g.state.dogs = [['Pip', 'corgi'], ['Otis', 'lab']].map(([name, breed]) => makeDog({ name, breed, ageMonths: 3, bond: 60, personality: { energy: 0.7, cuddly: 0.6, smart: 0.6, shy: 0.2 } }, g.now()));
    g.state.activeDogId = g.state.dogs[0].id; g.state.home.poops = []; g.go(g.sceneName); window.__step(home ? 5 : 1);
  });
  const cdp = await ctx.newCDPSession(page), pts = new Map();
  const css = p => page.evaluate(([x, y]) => { const r = g.canvas.getBoundingClientRect(); return { x: r.left + x / 540 * r.width, y: r.top + y / g.H * r.height }; }, p);
  const send = type => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...pts].map(([id, q]) => ({ id, ...q })) });
  const G = {
    page, errors, ev: (f, a) => page.evaluate(f, a), step: s => page.evaluate(s => window.__step(s), s), close: () => ctx.close(),
    down: async (id, p) => { pts.set(id, await css(p)); await send('touchStart'); },
    move: async (id, p) => { pts.set(id, await css(p)); await send('touchMove'); await page.evaluate(() => window.__frame()); },
    up: async id => { const q = pts.get(id); pts.delete(id); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: pts.size ? [{ id, ...q }] : [] }); await page.evaluate(() => window.__frame()); },
    cancel: async () => { pts.clear(); await send('touchCancel'); await page.evaluate(() => window.__frame()); },
    btn: id => page.evaluate(id => { const b = g.ui.buttons.find(b => b.id === id); if (!b) throw new Error('no button ' + id); return [b.x + b.w / 2, b.y + b.h / 2]; }, id),
    press: async id => { await G.step(0.1); await G.down(1, await G.btn(id)); await G.up(1); await G.step(0.1); },
    // the middle of what a finger can touch of the first dog
    dog: () => page.evaluate(() => {
      const h = g.scene, on = []; for (let y = 210; y < g.H - 210; y += 12) for (let x = 12; x < 530; x += 12) { const p = h.pickDog({ x, y }); if (p && p.a === h.list[0]) on.push([x, y]); }
      if (!on.length) throw new Error('the dog is out of sight');
      const c = [0, 1].map(k => on.reduce((s, q) => s + q[k], 0) / on.length), far = q => Math.hypot(q[0] - c[0], q[1] - c[1]);
      return on.reduce((m, q) => far(q) < far(m) ? q : m);
    }),
    grow: async () => { await page.evaluate(() => { g.state.dogs[0].birthAt = g.now() - 6 * 24 * 3600e3 + 1000; }); await G.step(4); if (!await G.card()) throw new Error('no "Grew up!" card'); }, // (a birthday, one second from now)
    card: () => page.evaluate(() => g.ui.dialogStack.length),
  };
  return G;
}
// hold a finger on the dog until it has come over, then rub; the finger stays down
async function rub(G) {
  await G.down(1, await G.dog()); await G.step(2.5); const q = await G.dog();
  for (let j = 0; j < 16; j++) await G.move(1, [q[0] + (j % 4 < 2 ? 14 : -14), q[1]]);
}
const flick = async (G, lift = true) => {
  const [x, y] = await G.ev(() => { const q = g.scene.ctrl.screen(); return [q.x, q.y]; });
  await G.down(1, [x, y]); for (let i = 1; i <= 5; i++) await G.move(1, [x + i * 12, y - i * 45]); if (lift) await G.up(1);
  return G.ev(() => g.scene.ctrl.state);
};
const takeBall = async G => { await G.press('act_play'); await G.press('toy_ball'); await G.step(2); };

async function home(how) {
  const G = await open('home'), who = 'home, ' + how;
  await rub(G);
  if (how === 'grew-up card') { await G.grow(); await G.up(1); await G.press('dlg_grewup_ok'); }
  else if (how === 'nothing else') await G.up(1);
  else { // a second finger goes down on a button, the first one lifts, then the second one
    await G.down(2, await G.btn({ button: 'act_play', portrait: 'dog_1' }[how])); await G.up(1); await G.up(2);
    const got = await G.ev(() => ({ menu: g.scene.menu, dog: g.state.dogs.find(d => d.id === g.state.activeDogId).name })); report(who, 'the second finger still taps', got, how === 'button' ? got.menu === 'toys' : got.dog === 'Otis');
    if (got.menu) await G.press('menu_close');
  }
  await G.step(2); await G.ev(() => g.scene.overview()); await G.step(3);
  await rub(G); const pet = await G.ev(() => !!g.scene.info().pet); await G.up(1); report(who, 'petting', { pet }, pet);
  await G.press('act_brush'); for (let k = 0; k < 15 && !await G.ev(() => g.scene.ctrl.ready()); k++) await G.step(1); // (it comes over and sits down)
  await G.step(1);
  for (let k = -2; k <= 2; k++) { const q = await G.dog(), y = q[1] + k * 35; await G.down(1, [q[0] - 70, y]); for (let j = -70; j <= 70; j += 10) await G.move(1, [q[0] + j, y + j / 4]); await G.up(1); } // (all over the body: one line can miss the coat)
  const brushed = await G.ev(() => +g.scene.ctrl.progress.toFixed(4)); report(who, 'brushing', { brushed }, brushed > 0);
  await G.press('done'); await G.step(1); await takeBall(G); const ball = await flick(G); report(who, 'throwing the ball', { ball }, ball === 'air');
  report(who, 'console errors', G.errors, !G.errors.length); await G.close();
}
async function card() {
  const G = await open('home'), who = 'card over a finger';
  const spot = await G.ev(() => { for (let y = g.H - 260; y > 300; y -= 20) for (const x of [40, 500, 270]) if (!g.scene.pickDog({ x, y }) && g.gfx.groundPoint({ x, y })) return [x, y]; });
  await G.down(1, spot); await G.grow(); await G.up(1);
  const floor = await G.ev(() => ({ card: g.ui.dialogStack.length, called: g.scene.ripples.length })); report(who, 'lifting off the floor', floor, floor.card === 1 && !floor.called);
  await G.press('dlg_grewup_ok'); await takeBall(G); await flick(G, false);
  await G.ev(() => g.ui.dialog({ title: 'A card', buttons: [{ id: 'fine', label: 'OK' }] })); await G.step(0.5); await G.up(1);
  const ball = await G.ev(() => g.scene.ctrl.state); report(who, 'lifting off the ball', { ball }, ball === 'hand');
  await G.press('dlg_fine'); const next = await flick(G); report(who, 'the next flick', { ball: next }, next === 'air');
  report(who, 'console errors', G.errors, !G.errors.length); await G.close();
}
async function walk(how) {
  const G = await open('walk'), who = 'walk, ' + how;
  await G.ev(() => { g.scenes.walk.debug.start(); window.__step(1); });
  // a finger on the pavement beside the dog, clear of everything that can be tapped
  const steer = async () => {
    const p = await G.ev(() => { const b = g.scenes.walk.debug.dogBox(); return [b.x0 > 540 - b.x1 ? b.x0 / 3 : (b.x1 * 1 + 1080) / 3, Math.min(g.H - 260, b.y1 + 40)]; });
    await G.down(1, p); await G.move(1, [p[0], p[1] - 6]); return G.ev(() => g.scene._s.w.fingerLead);
  };
  const first = await steer(); report(who, 'one finger steers', { steers: first }, first);
  if (how === 'back key') await G.ev(() => window.doggameBack());
  else { await G.down(2, await G.btn('walk_end')); await G.up(2); }
  await G.step(0.5); const asks = await G.card(); await G.up(1); const left = await G.ev(() => ({ card: g.ui.dialogStack.length, steers: g.scene._s.w.fingerLead, sent: !!g.scene._s.w.ring }));
  report(who, 'lifting under "Head home early?"', left, asks === 1 && left.card === 1 && !left.steers && !left.sent);
  await G.press('dlg_Keep walking'); await G.step(1);
  const again = await steer(); await G.up(1); report(who, 'one finger steers again', { steers: again }, again);
  report(who, 'console errors', G.errors, !G.errors.length); await G.close();
}
async function test() {
  const G = await open('newdogs'), who = 'dog test page', ready = async () => { for (let k = 0; k < 60 && !await G.ev(() => { window.__step(0.1); return g.scene.s.ready; }); k++) await G.page.waitForTimeout(250); };
  await ready(); const cam = () => G.ev(() => { window.__step(1); const q = g.scene.s.rig.goal; return { yaw: +q.yaw.toFixed(2), dist: +q.dist.toFixed(2) }; });
  const drag = async () => { const a = await cam(); await G.down(1, [40, 200]); for (let i = 1; i <= 5; i++) await G.move(1, [40 + i * 20, 200]); await G.up(1); const b = await cam(); return { turned: +(b.yaw - a.yaw).toFixed(2), zoomed: +(b.dist - a.dist).toFixed(2) }; };
  const first = await drag(); report(who, 'one finger turns', first, Math.abs(first.turned) > 0.1 && !first.zoomed);
  await G.down(1, [40, 200]); await G.move(1, [60, 200]); await G.cancel(); const next = await drag(); report(who, 'and after a cancelled touch', next, next.turned === first.turned && !next.zoomed);
  const head = () => G.ev(() => { const d = g.scene.s.dogs[1], q = g.gfx.toLogical(d.anchor('head')); return [q.x, q.y]; });
  await G.down(1, await head()); await G.step(0.3); await G.cancel(); await G.step(0.3); const held = await G.ev(() => !!g.scene.s.finger); report(who, 'a cancelled stroke lets go', { held }, !held);
  const seen = () => G.ev(() => g.scene.s.dogs.map(d => d.root.visible)); await G.press('nd_face'); const face = await seen(); await G.press('nd_coat'); const coat = await seen(); await G.press('nd_face'); const whole = await seen();
  report(who, 'Coat in the close-up', { face, coat, whole }, face.join() === 'false,true' && coat.join() === 'false,true' && whole.join() === 'true,true');
  report(who, 'console errors', G.errors, !G.errors.length); await G.close();
}
if (args.part === 'test') await test(); else await Promise.all([test(), ...['nothing else', 'grew-up card', 'button', 'portrait'].map(home), card(), ...['back key', 'second finger'].map(walk)]);
await browser.close(); server.close();
console.log(bad ? `\n${bad} problem(s)` : '\nall good'); process.exit(bad ? 1 : 0);
