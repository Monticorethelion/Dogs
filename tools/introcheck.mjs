// Title and intro checks on a stepped clock: the title with 1, 2 and 3 of your own dogs of any size, tapping them, Continue; a new
// game from Start through Mari's welcome, your name, meeting, tapping and stroking the three dogs, naming one, to home; Skip at every
// step. Fails on console errors, a pup off the screen, an over-budget frame or leaked 3D memory.
// Usage: node tools/introcheck.mjs [--part title|story|skip|leak|names] [--shots <folder>]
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
  async names() { // naming the dog: the name stays on its tag and Mari's tip on its card, however long and wide the name is
    const p = await open(); if (args.shots) fs.mkdirSync(args.shots, { recursive: true });
    for (const [w, h] of [[360, 640], [412, 915], [884, 1104], [915, 412]]) for (const size of ['normal', 'large']) for (const name of ['', 'Mwmwmwmwmwmw']) {
      await p.page.setViewportSize({ width: w, height: h }); await p.page.waitForFunction(([w, h]) => innerWidth === w && Math.abs(__game.scale - Math.min(w / 540, h / __game.H)) < 1e-6, [w, h], { polling: 50 }); await p.ev(fresh);
      const r = await p.ev(([size, name]) => {
        const g = __game; g.ui.setPref('textSize', size); g.go('intro'); const I = g.scene; for (let i = 0; i < 20 && I.cur.type !== 'dogname'; i++) { if (I.cur.type === 'name') for (const k of 'Mona') I.typeKey(k); I.next(); }
        __go(2); if (name) { __press('dname_type'); __go(1); for (const k of name) I.typeKey(k); __go(1); I.onBack(); } __go(3, 0.5);
        const c = g.canvas.getContext('2d'), draw = c.fillText, l = [];
        c.fillText = function (s, x, y, mw) { const m = this.getTransform(), k = g.pixelRatio, q = this.measureText(s), wd = Math.min(mw || 1e9, q.width), a = this.textAlign === 'center' ? wd / 2 : 0; l.push({ s, x0: (m.a * (x - a) + m.e) / k, x1: (m.a * (x - a + wd) + m.e) / k, y1: (m.d * (y + q.actualBoundingBoxDescent) + m.f) / k }); return draw.apply(this, arguments); };
        __go(1); c.fillText = draw; const at = l.findIndex(t => t.s === 'Tip from Mari'), tag = l.filter(t => !/:|Keep|Hello/.test(t.s))[1];
        return { tag, tip: at < 0 ? null : l.slice(at).filter(t => Math.abs(t.x0 - 150) < 3).map(t => ({ s: t.s, x1: t.x1, y1: t.y1 })), H: g.H };
      }, [size, name]);
      if (args.shots) await p.page.screenshot({ path: path.join(args.shots, `name_${name.slice(0, 3)}_${w}x${h}_${size}.png`) });
      const tag = r.tag && (!name || r.tag.s.trim().toLowerCase() === name.toLowerCase()) && r.tag.x0 > 104 && r.tag.x1 < 416, tip = !r.tip || r.tip.length > 1 && r.tip.every(t => t.y1 < r.H - 14 && t.x1 < 514) && /two!$/.test(r.tip.at(-1).s);
      ok(tag, `names: ${name || 'the shelter name'} on the tag ${w}x${h} ${size}: ${r.tag && [r.tag.s, Math.round(r.tag.x0), Math.round(r.tag.x1)]} (tag 100..420)`); if (r.tip) ok(tip, `names: Mari's tip ${w}x${h} ${size}: ends at ${Math.round(r.tip.at(-1).y1)} of ${r.H - 8}`);
    }
    await p.done('names');
  },
};
for (const k of args.part ? [args.part] : Object.keys(parts)) { try { await parts[k](); } catch (e) { ok(false, `${k}: ${e.message.split('\n')[0]}`); } }
await browser.close(); server.close(); console.log(fails ? `${fails} FAILED` : 'ALL GOOD'); process.exit(fails ? 1 : 0);
