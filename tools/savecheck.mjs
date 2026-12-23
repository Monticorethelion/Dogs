// Save checks on a stepped clock: resets and restores by their real buttons, then Settings, Restore, "Use the copy kept on this phone".
// Fails if that doesn't bring back the game that was really played, and on console errors.
// Usage: node tools/savecheck.mjs [--part reset|restore|look|again|played|reload|damaged|sheet]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') && a.push([v.slice(2), arr[i + 1]]), a), []));
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)), 'game');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const browser = await chromium.launch();
let fails = 0; const ok = (good, what) => { if (!good) fails++; console.log((good ? 'ok    ' : 'FAIL  ') + what); };
const clock = () => {
  let t = 0, cb = null; performance.now = () => t; window.requestAnimationFrame = f => { cb = f; return 1; };
  // s seconds, with nothing drawn in 3D (Date keeps the real time: copies are sorted by it)
  window.__go = s => { const r = __game.gfx.renderer, d = r.render; r.render = () => {}; for (let i = 0; i < s / 0.05; i++) { t += 50; const f = cb; cb = null; if (f) f(t); } r.render = d; };
  window.__press = id => { if (!__game.debug.pressButton(id)) throw new Error('no button ' + id); __go(0.4); };
  window.__sheet = label => { const b = [...document.querySelectorAll('#dg-sheet button')].find(b => b.textContent === label); if (!b) throw new Error('no button ' + label); b.click(); __go(0.4); };
  window.__settings = id => { __press(__game.sceneName === 'title' ? 'sound' : 'nav_settings'); __press(id); };
  window.__reset = () => { __settings('settings_reset'); __press('dlg_reset_next'); __press('dlg_reset_yes'); };
  window.__restore = code => { __settings('settings_restore'); document.querySelector('#dg-sheet textarea').value = code; __sheet('Restore'); __press('dlg_restore_yes'); };
  window.__undo = () => { __settings('settings_restore'); __sheet('Use the copy kept on this phone'); __sheet('Restore'); __press('dlg_restore_yes'); return __now(); };
  window.__now = () => `${__game.state.dogs.map(d => d.name).join('+') || 'no dogs'} ${__game.state.money}c`;
};
const REAL = 'Biscuit+Maple+Otis 1200c';
async function open() {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 }), errors = [], url = `http://localhost:${server.address().port}/`;
  page.on('console', m => { if (m.type() === 'error' && !/404|save load failed/.test(m.text())) errors.push(m.text()); }); page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(clock);
  const load = async q => { await page.goto(url + 'index.html' + q); await page.waitForFunction(() => window.__game && window.__game.scene, null, { polling: 50 }); await page.evaluate(() => __go(0.4)); };
  await load('?demo=basic&scene=home');
  // the backup codes of two small games
  const codes = await page.evaluate(async () => { const { saveCode } = await import('./js/nav.js'); return ['Old', 'Other'].map(name => { const s = JSON.parse(JSON.stringify(__game.state)); s.dogs.splice(1); s.dogs[0].name = name; s.money = 500; return saveCode(s); }); });
  const ev = (f, a) => page.evaluate(f, a);
  return { ev, codes, load, url, page, async is(want, what, f = () => __undo()) { const got = await ev(f); ok(got === want, `${what} -> ${got}`); },
    async done(what) { ok(!errors.length, `${what}: no console errors ${errors.slice(0, 2).join(' | ')}`); await page.close(); } };
}
const parts = {
  async reset(p) {
    await p.ev(() => { __reset(); __reset(); }); await p.is(REAL, 'reset twice, undo');
  },
  async restore(p) {
    await p.ev(c => { __restore(c); __restore(c); }, p.codes[0]); await p.is(REAL, 'the same code twice, undo');
    await p.ev(c => { __restore(c[0]); __restore(c[1]); __reset(); }, p.codes); await p.is(REAL, 'two codes and a reset, undo');
  },
  async look(p) {
    await p.ev(c => { __restore(c); for (const s of ['home', 'walk', 'training', 'contest', 'shop', 'foster', 'home']) { __game.go(s); __go(2.5); } __game.debug.advanceHours(5); __go(2.5); __game.ui.dialogStack.length = 0; __go(0.2); __restore(c); }, p.codes[0]);
    await p.is(REAL, 'looking around the old game for some hours, the code again, undo');
  },
  async again(p) {
    await p.ev(c => __restore(c), p.codes[0]);
    for (const [want, what] of [[REAL, 'undo'], ['Old 500c', 'undo the undo'], [REAL, 'and once more'], ['Old 500c', 'and back']]) await p.is(want, what);
    await p.ev(() => __reset()); await p.is(REAL, 'a reset there, undo'); await p.is('no dogs 400c', 'undo that'); await p.is(REAL, 'and once more');
  },
  async played(p) {
    await p.ev(c => { __restore(c); __game.go('shop', { item: 'kibble' }); __go(2); __press('d_buy'); __go(2); __game.go('home'); __go(1); }, p.codes[0]);
    const bought = await p.ev(() => __now()); ok(/^Old (?!500c)/.test(bought), `playing the old game: buying kibble -> ${bought}`);
    await p.ev(c => __restore(c), p.codes[1]); await p.is(bought, 'another code, undo');
    await p.is('Other 500c', 'undo that'); await p.ev(() => { __game.state.dogs[0].bond += 3; }); // (a game of fetch)
    await p.ev(() => __reset()); await p.is('Other 500c', 'only played fetch, then a reset, undo');
  },
  async reload(p) {
    await p.ev(() => __reset()); await p.load(''); await p.ev(c => __restore(c), p.codes[0]); await p.load(''); await p.ev(c => __restore(c), p.codes[0]); await p.load('');
    await p.is(REAL, 'the app closed between a reset and two restores, undo'); await p.load(''); await p.is('Old 500c', 'closed again, undo the undo');
  },
  async damaged(p) {
    await p.ev(() => __reset()); await p.page.goto(p.url + 'fonts/OFL-Nunito.txt'); await p.page.evaluate(() => { localStorage['doggame.save.v1'] = '{"dogs":[{"na'; }); await p.load('');
    await p.is(REAL, 'a damaged save kept after the real game, undo');
  },
  async sheet(p) {
    const says = () => { const m = document.querySelector('#dg-sheet .dg-msg'); return m.textContent + (m.classList.contains('bad') ? ' (red)' : ''); };
    await p.ev(() => { __reset(); __settings('settings_restore'); __sheet('Restore'); }); await p.is('Paste your backup code first. (red)', 'Restore with nothing in the box', says);
    await p.ev(() => __sheet('Use the copy kept on this phone')); await p.is('', 'then "Use the copy": nothing is asked for any more', says);
    await p.ev(() => { __sheet('Restore'); __press('dlg_restore_yes'); }); await p.is(REAL, 'and Restore', () => __now());
  },
};
await Promise.all((args.part ? [args.part] : Object.keys(parts)).map(async k => { try { const p = await open(); await parts[k](p); await p.done(k); } catch (e) { ok(false, `${k}: ${e.message.split('\n')[0]}`); } }));
await browser.close(); server.close(); console.log(fails ? `${fails} FAILED` : 'ALL GOOD'); process.exit(fails ? 1 : 0);
