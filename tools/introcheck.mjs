// Title and intro checks on a stepped clock: the title with 1, 2 and 3 of your own dogs of any size, tapping them, Continue; a new
// game from Start through Mari's welcome, your name, meeting, tapping and stroking the three dogs, naming one, to home; Skip at every
// step. Fails on console errors, a pup off the screen, an over-budget frame or leaked 3D memory.
// Usage: node tools/introcheck.mjs [--part title|story|skip|leak]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') && a.push([v.slice(2), arr[i + 1]]), a), []));
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)), 'game'), MAX_CALLS = 150, MAX_TRIS = 120000;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const server = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const browser = await chromium.launch();
let fails = 0; const ok = (good, what) => { if (!good) fails++; console.log((good ? 'ok    ' : 'FAIL  ') + what); };
const clock = () => {
  let t = 0, cb = null; const t0 = Date.now();
  performance.now = () => t; Date.now = () => t0 + t; window.requestAnimationFrame = f => { cb = f; return 1; };
  window.__f = () => { t += 50; const f = cb; cb = null; if (f) f(t); };
  window.__max = { calls: 0, tris: 0 };
  // n drawn frames, then s seconds without drawing
  window.__go = (n, s = 0) => {
    const g = window.__game, r = g.gfx.renderer;
    for (let i = 0; i < n; i++) { __f(); const q = g.gfx.stats; __max.calls = Math.max(__max.calls, q.calls); __max.tris = Math.max(__max.tris, q.tris); }
    const d = r.render; r.render = () => {}; for (let i = 0; i < s / 0.05; i++) __f(); r.render = d;
  };
  window.__press = id => window.__game.debug.pressButton(id);
};
async function open(height = 915) {
  const page = await browser.newPage({ viewport: { width: 412, height }, deviceScaleFactor: 1 }), errors = [];
  page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); }); page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(clock); await page.goto(`http://localhost:${server.address().port}/index.html?demo=basic&scene=home`);
  await page.waitForFunction(() => window.__game && window.__game.scene, null, { polling: 50 });
  await page.evaluate(() => { __go(2); __max.calls = __max.tris = 0; });
  const ev = (f, a) => page.evaluate(f, a);
  return { page, ev, errors, async done(what) {
    const m = await ev(() => window.__max); ok(!errors.length, `${what}: no console errors ${errors.slice(0, 2).join(' | ')}`);
    ok(m.calls <= MAX_CALLS && m.tris <= MAX_TRIS, `${what}: heaviest frame ${m.calls} calls, ${m.tris} triangles`); await page.close();
  } };
}
// a brand-new player: nobody at home, the welcome not seen yet
const fresh = () => { const s = __game.state; s.flags.introDone = false; s.dogs = []; s.playerName = ''; if (s.foster) delete s.foster.introCands; __game.go('title'); __go(3, 1); };
const parts = {
  async title() {
    for (const height of [660, 915]) {
      const p = await open(height);
      for (const set of [['husky'], ['lab', 'husky'], ['corgi', 'collie'], ['corgi', 'beagle', 'lab'], ['lab', 'husky', 'collie']]) {
        const r = await p.ev(async set => {
          const { makeDog } = await import('./js/state.js'), { W, H } = await import('./js/config.js'), s = __game.state; s.flags.introDone = true;
          s.dogs = set.map((breed, i) => makeDog({ name: 'Dog' + i, breed, ageMonths: i ? 40 : breed === 'corgi' ? 3 : 40 }, __game.now())); __game.go('title'); const T = __game.scene; let off = 0, hop = 0;
          for (let i = 0; i < 24; i++) { __go(1, 0.7); set.forEach((_, j) => { const f = T.hill.foot(j), h = T.hill.head(j); if (f.x < 24 || f.x > W - 24 || f.y > H - 200 || h.y < 300 - (915 - innerHeight) * 0.35 || h.x < 0 || h.x > W) off++; }); }
          __go(2); for (let j = 0; j < set.length; j++) { const m = T.hill.head(j); __game.debug.tap(m.x, m.y + 6); __go(1); if (T.hill.pups.some(q => q.hop >= 0)) hop++; __go(0, 1.6); }
          const n = __game.state.dogs.length; __press('start'); __go(2, 1); return { off, hop, scene: __game.sceneName, n };
        }, set);
        ok(!r.off, `${height}: ${set.join(' + ')} stay in the picture${r.off ? ` (${r.off} times out)` : ''}`); ok(r.hop === set.length && r.scene === 'home' && r.n === set.length, `${height}: each jumps when tapped (${r.hop}/${set.length}), Continue goes ${r.scene}`);
      }
      await p.done('title ' + height);
    }
  },
  async story() {
    for (const height of [660, 915]) {
      const p = await open(height); await p.ev(fresh);
      const r = await p.ev(() => {
        const out = [], g = __game, type = () => g.scene.cur && g.scene.cur.type; __press('start'); __go(2, 1); out.push(['Start opens the welcome', g.sceneName === 'intro']);
        const I = g.scene, talk = () => { let n = 0; while (g.sceneName === 'intro' && type() === 'talk' && n++ < 30) { __go(2, 0.4); g.debug.tap(200, 500); } return n; };
        talk(); out.push(['the welcome leads to your name', type() === 'name']); __go(3, 0.5); for (const k of 'MONA') __press('key_' + k); __go(1); __press('name_ok'); __go(2, 0.3); talk(); out.push(['your name leads to the kennels', type() === 'pick']);
        __go(3, 3); const st = I.stage; let warm = 0, stroke = 0, react = 0;
        for (let i = 0; i < 3; i++) {
          if (i) __press('cand_next'); __go(2, 1.2); const spot = () => { const h = st.head(i); return { x: h.x, y: h.y + 14 }; }, z0 = st.pups[i].z;
          for (let q = 0; q < 6; q++) { const h = spot(); g.debug.tap(h.x, h.y); __go(2, 0.9); } if (st.pups[i].z > 0.15) react++; if (z0 < 0 && st.pups[i].z > 0.15) warm++; // (then a moment to land from the last hop)
          // (the last frame is drawn: a touch lands on the dog as it was last drawn, and a dog that begs or sits down has moved)
          __go(2, 2.4); __go(1); const h = spot(); I.onDown(h); let pet = 0; for (let q = 0; q < 24; q++) { I.onMove({ x: h.x + Math.sin(q) * 26, y: h.y + 8 }); __go(1); pet = Math.max(pet, st.pups[i].d3.petting); } I.onUp(h); if (pet > 0.4) stroke++; __go(1, 0.5);
        }
        out.push([`all three come close when you tap them (${react}/3), the shy one learned to (${warm})`, react === 3 && warm >= 1], [`all three can be stroked (${stroke}/3)`, stroke === 3]);
        __press('cand_prev'); __go(2, 1); __press('cand_choose'); __go(3, 1); out.push(['choosing leads to naming', type() === 'dogname']); __press('dname_type'); __go(3, 1); for (const k of 'OTTO') __press('key_' + k); __go(3, 0.5); __press('name_ok'); __go(3, 1); talk(); __go(2, 0.5);
        const s = g.state, d = s.dogs[0]; out.push([`home with ${d && d.name}, played by ${s.playerName}`, g.sceneName === 'home' && s.flags.introDone && s.dogs.length === 1 && d.name === 'Otto' && s.playerName === 'Mona']); return out;
      });
      for (const [what, good] of r) ok(good, `${height}: ${what}`); await p.done('story ' + height);
    }
  },
  async skip() {
    const p = await open();
    for (let k = 0; k < 10; k++) { await p.ev(fresh); const r = await p.ev(k => { __game.go('intro'); __go(2); const I = __game.scene; for (let i = 0; i < k; i++) { if (i === 5) I.typeKey('A'); I.next(); __go(1, 0.1); } __go(3, 0.5); __press('intro_skip'); __go(2, 0.5); return __game.sceneName + __game.state.dogs.length; }, k); ok(r === 'home1', `Skip at step ${k + 1} -> ${r}`); }
    await p.done('skip');
  },
  async leak() {
    const p = await open(); await p.ev(fresh);
    const mem = await p.ev(() => { const out = [], r = __game.gfx.renderer; for (let i = 0; i < 5; i++) { __game.go('title'); __go(3, 0.5); __game.go('intro'); __go(2); const I = __game.scene; for (let q = 0; q < 9; q++) { if (q === 5) I.typeKey('A'); I.next(); __go(2, 0.3); } __game.go('shop'); __go(4); out.push([r.info.memory.geometries, r.info.memory.textures, r.info.programs.length].join('/')); } return out; });
    ok(mem[4] === mem[2], `leak: five rounds of title and intro leave the same 3D memory (${mem.join('  ')})`); await p.done('leak');
  },
};
for (const k of args.part ? [args.part] : Object.keys(parts)) { try { await parts[k](); } catch (e) { ok(false, `${k}: ${e.message.split('\n')[0]}`); } }
await browser.close(); server.close(); console.log(fails ? `${fails} FAILED` : 'ALL GOOD'); process.exit(fails ? 1 : 0);
