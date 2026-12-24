// Trick lessons on a stepped clock, played with a real pointer: what a treat does and what the words say on a trick that is
// still being learnt, on the treat that teaches it, on one that is at 100% and on a day whose learning is used up.
// Usage: node tools/traincheck.mjs [--part full|words|cele]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') && a.push([v.slice(2), arr[i + 1]]), a), []));
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)), 'game');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const server = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const browser = await chromium.launch();
let fails = 0; const ok = (good, what) => { if (!good) fails++; console.log((good ? 'ok    ' : 'FAIL  ') + what); };
const clock = () => {
  let t = 0, cb = null; const t0 = Date.now(); window.__said = [];
  performance.now = () => t; Date.now = () => t0 + t; window.requestAnimationFrame = f => { cb = f; return 1; };
  // step: only the last frame is really drawn in 3D (drawing is what is slow here); __said keeps the words of every frame
  window.__go = s => {
    const r = window.__game.gfx.renderer, d = r.render, c = __game.canvas.getContext('2d'), o = c.fillText, n = Math.max(1, Math.round(s / 0.05)); r.render = () => {};
    c.fillText = function (w, ...a) { window.__said.push(String(w)); return o.call(this, w, ...a); };
    for (let i = 0; i < n; i++) { if (i === n - 1) r.render = d; t += 50; const f = cb; cb = null; if (f) f(t); }
    r.render = d; c.fillText = o;
  };
};
const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 }), errors = [];
page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); }); page.on('pageerror', e => errors.push(e.message));
await page.addInitScript(clock); await page.goto(`http://localhost:${server.address().port}/index.html?demo=basic&scene=home`);
await page.waitForFunction(() => window.__game && window.__game.scene, null, { polling: 50 });
const ev = (f, a) => page.evaluate(f, a), go = s => ev(s => __go(s), s);
const box = await ev(() => { const r = __game.canvas.getBoundingClientRect(); return { x: r.left, y: r.top, k: r.width / 540 }; });
const at = ([x, y]) => [box.x + x * box.k, box.y + y * box.k];
async function draw(pts) { await page.mouse.move(...at(pts[0])); await page.mouse.down(); for (const p of pts.slice(1)) await page.mouse.move(...at(p)); await page.mouse.up(); await go(0.05); }
const tap = p => draw([p, p]), swipe = () => draw(Array.from({ length: 16 }, (_, i) => [270, 420 + i * 12]));
const tapButton = async id => { const b = await ev(id => { const b = __game.ui.buttons.find(b => b.id === id); return b && [b.x + b.w / 2, b.y + b.h / 2]; }, id); if (!b) throw new Error('no button ' + id); await tap(b); };
const state = () => ev(() => { const S = __game.scene.debugState, d = __game.state.dogs[0]; return { phase: S?.T && S.T.phase, cele: S?.cele?.title || '', coach: S?.coach, sit: d.tricks.sit, treats: __game.state.inventory.treat, geom: S?.T && __game.scene.debugGeom() }; });

// One dog with Sit at this mastery, in the lesson, up to the reward.
async function lesson(sit) {
  await ev(sit => { const s = __game.state, d = s.dogs.at(-1); s.dogs = [d]; s.activeDogId = d.id; s.inventory.treat = 10; d.tricks = { sit }; d.signs = {}; for (const k in d.needs) d.needs[k] = 90; delete d.training; __game.go('training', { dogId: d.id }); __go(0.3); }, sit);
  await tap(await ev(() => { const c = __game.scene.debugState.cards[0]; return [c.x + c.w / 2, c.y + c.h / 2]; })); await go(0.3); if (await ev(() => __game.debug.pressButton('OK'))) await go(0.3);
  await reward();
}
async function reward() {
  for (let k = 0; k < 60; k++) {
    const s = await state(); if (s.phase === 'reward') { await go(0.1); return; }
    if (s.phase === 'cue' || s.phase === 'name') { await swipe(); await go(0.3); }
    else if (s.phase === 'lure') { const { head, gy, bh, bw, cx, f } = s.geom; await page.mouse.move(...at([head.x, head.y + 26])); await page.mouse.down(); await go(0.05); await page.mouse.move(...at([cx + f * bw * 0.12, gy - bh * 1.2 + 26])); await go(1.6); await page.mouse.up(); await go(0.1); }
    else await go(0.4);
  }
  throw new Error('no reward');
}
// Gives a reward by its button and reads what is said in the next moments.
async function give(id) { await ev(() => { window.__said = []; }); await tapButton(id); await go(1); return { ...await state(), said: [...new Set(await ev(() => window.__said))] }; }
const full = r => [r.coach, ...r.said].filter(w => /\bfull\b/i.test(w)).join(' | ');

const parts = {
  async full() {
    await lesson(100); let r = await give('reward_treat'); ok(r.treats === 10, `full: a treat for a trick at 100%: ${r.treats} of 10 treats left`); ok(!full(r), `full: nothing says the head is full "${full(r)}"`);
    if (r.phase !== 'reward') await reward();
    r = await give('reward_pet'); ok(r.treats === 10 && r.phase === 'after' && !full(r), `full: praise still works "${r.coach}"`);
    await reward(); ok((await state()).phase === 'reward', 'full: and the lesson goes on');
    await lesson(99); r = await give('reward_treat'); ok(r.treats === 9 && r.sit === 100 && /rock-solid/.test(r.cele), `full: the treat from 99% to 100% is used: "${r.cele}"`);
    await lesson(60); await ev(() => { __game.state.dogs[0].training.learned = 150; }); await go(0.1); r = await give('reward_treat'); ok(r.treats === 10 && !!full(r), `full: a day's learning used up: ${r.treats} of 10 treats left "${full(r)}"`);
  },
  async words() {
    await lesson(46); const r = await give('reward_treat'); ok(r.treats === 9 && r.sit >= 50 && /learnt Sit/.test(r.cele), `words: the treat that teaches Sit: "${r.cele}"`);
    await go(0.3); await ev(() => { window.__said = []; }); await tap([270, 500]); await go(0.5); const after = { ...await state(), said: await ev(() => window.__said) }; ok(!after.cele && !full(r) && !full(after), `words: nothing says "Brain full!" behind or after the celebration "${full(r) || full(after)}"`);
  },
  async cele() { // under the celebration nothing reacts: the first tap closes it, the next one is for the button
    for (const id of ['nav_home', 'back']) {
      await lesson(46); const b = await ev(id => { const b = __game.ui.buttons.find(b => b.id === id); return b && [b.x + b.w / 2, b.y + b.h / 2]; }, id); await give('reward_treat'); await go(0.5); const was = (await state()).cele;
      const where = () => ev(() => [__game.sceneName, __game.scene.debugState?.mode, __game.scene.debugState?.cele ? 'celebration' : ''].filter(Boolean).join(' ')); await tap(b); await go(0.2); const one = await where(); await go(0.5); await tap(b); await go(0.2); const two = await where();
      ok(!!was && one === 'training teach' && two === (id === 'back' ? 'training list' : 'home'), `cele: ${id} tapped once: ${one}, twice: ${two}`);
    }
    await lesson(46); await give('reward_treat'); await go(0.5); const names = await ev(() => [...__game.ui.buttons.map(b => b.id), ...__game.ui.zones.map(z => z.name)]); await ev(() => __game.ui.press('do_step')); await go(0.2); ok(names.join() === 'Continue' && !(await state()).cele, `cele: by keyboard there is ${names.join()}`);
  },
};
for (const k of args.part ? [args.part] : Object.keys(parts)) await parts[k]();
ok(!errors.length, `no console errors ${errors.slice(0, 2).join(' | ')}`);
await browser.close(); server.close();
console.log(fails ? `${fails} FAILED` : 'ALL GOOD'); process.exit(fails ? 1 : 0);
