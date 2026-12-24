// Shop checks on a stepped clock: the street's taps, every page and tab, buying, wearing, placing, swapping and selling by their
// real buttons, and the item card of every item. Fails on console errors, dead ends, an over-budget frame or leaked 3D memory.
// Usage: node tools/shopcheck.mjs [--part flow|cards|leak|deal|keys|earn|title] [--shots <folder>] [--of 1/2]   (--of splits the item cards, so parts can run side by side)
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
  window.__ready = () => { for (let i = 0; i < 60; i++) { __go(1); if (i > 1 && !__game.scene.host.busy) return true; } return false; };
  window.__press = id => window.__game.debug.pressButton(id);
};
async function open() {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 }), errors = [];
  page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); }); page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(clock); await page.goto(`http://localhost:${server.address().port}/index.html?demo=ready&scene=shop`);
  await page.waitForFunction(() => window.__game && window.__game.scene, null, { polling: 50 });
  await page.evaluate(() => { __go(2); });
  const ev = (f, a) => page.evaluate(f, a);
  return { page, ev, errors, async done(what) {
    const m = await ev(() => window.__max); ok(!errors.length, `${what}: no console errors ${errors.slice(0, 2).join(' | ')}`);
    ok(m.calls <= MAX_CALLS && m.tris <= MAX_TRIS, `${what}: heaviest frame ${m.calls} calls, ${m.tris} triangles`); await page.close();
  } };
}
const parts = {
  async flow() {
    const p = await open();
    // each target on the street opens its page; Back returns
    for (const [t, want] of [['pantry', 'store:pantry'], ['boutique', 'store:boutique'], ['home', 'store:home'], ['sell', 'sell'], ['deal', 'store+card'], ['dog', 'street+happy']]) {
      const got = await p.ev(t => {
        __game.go('shop'); __ready(); const S = __game.scene, b = S.host.street(__game.state.dogs[0]).box(t); let x = b.x + b.w / 2, y = b.y + b.h / 2;
        if (S.streetTarget({ x, y }) !== t) y = b.y + b.h * 0.2; // (its middle is behind the cart)
        __game.debug.tap(x, y); __go(1, 0.2); const happy = S.dogTap > 0; __go(1, 1); __ready();
        const m = S.mode + (S.mode === 'store' && !S.detail ? ':' + S.shopId : '') + (S.detail ? '+card' : '') + (happy ? '+happy' : ''); if (S.detail) S.closeDetail(); if (S.mode !== 'street') { S.onBack(); __go(1, 1); } return m + (S.mode === 'street' ? '' : ' (stuck)');
      }, t); ok(got === want, `street: tapping ${t} -> ${got}`);
    }
    const r = await p.ev(async () => {
      const { SHOPS } = await import('./js/shop/street.js'), S = __game.scene, s = __game.state, out = [], has = id => s.inventory[id] || 0, card = id => { __game.go('shop', { item: id }); __ready(); };
      s.money = 9000; s.pawPoints = 2000;
      for (const shop of ['pantry', 'boutique', 'home']) { __game.go('shop', { shop }); __ready(); for (const [tab] of SHOPS[shop].tabs) { __press('tab_' + tab); __ready(); S.scroll = S.maxScroll; __ready(); } } out.push(['every shop tab scrolled to its end', !S.host.busy]);
      for (const id of ['all', 'eat', 'care', 'toy', 'style', 'home', 'found']) { __game.go('shop', { mode: 'bag' }); __press('btab_' + id); out.push(['bag tab ' + id, __ready()]); }
      const n = has('kibble'), m = s.money; card('kibble'); __press('d_buy'); __go(3, 2); out.push(['buying kibble', has('kibble') === n + 1 && s.money < m]);
      card('bow_pink'); __press('d_buy'); __go(3, 2); out.push(['buying a hair bow', has('bow_pink') === 1]);
      const d0 = S.detail.dogIdx; __press('d_nextdog'); __ready(); out.push(['the mirror shows the next dog', S.detail.dogIdx !== d0 && S.host.wins.get('card').drawn]);
      __press('d_equip'); __ready(); out.push(['wearing it', s.dogs.some(d => d.headwear === 'bow_pink')]);
      card('rug_paw'); __press('d_buy'); __go(3, 2); __press('d_place'); __ready(); out.push(['buying and placing a rug', s.decor.rug === 'paw']);
      const { swapOffers, swapNeeds } = await import('./js/shop/economy.js'), rare = swapOffers(__game.now())[0]; for (const q of swapNeeds(s, rare)) s.inventory[q.id] = q.need + 2;
      __game.go('shop', { mode: 'sell', tab: 'swap' }); __ready(); const b = S.sellCells.find(c => c.swap === rare); __game.debug.tap(b.x + b.w / 2, b.y + b.h / 2); __go(3, 2); out.push(['swapping finds for ' + rare, has(rare) === 1]);
      __press('stab_found'); __ready(); const m2 = s.money, c = S.sellCells.find(c => c.id && c.ok); __game.debug.tap(c.x + c.w / 2, c.y + c.h / 2); __go(3, 2); out.push(['selling a find', s.money > m2]);
      return out;
    });
    for (const [what, good] of r) ok(good, what);
    await p.done('flow');
  },
  async cards() {
    const p = await open(), [k, n] = (args.of || '1/1').split('/').map(Number);
    const ids = await p.ev(async () => Object.keys((await import('./js/data/items.js')).ITEMS)), mine = ids.filter((_, i) => i % n === k - 1);
    for (let i = 0; i < mine.length; i += 8) {
      const bad = await p.ev(async list => {
        const bad = [];
        for (const id of list) {
          __game.go('shop', { item: id }); const S = __game.scene; if (!__ready()) bad.push(id + ' never ready'); __go(2);
          const w = S.host.wins.get('card'); if (!S.detail || S.detail.id !== id || !w || !w.drawn) { bad.push(id + ' no picture'); continue; }
          // the picture is really there: many different colours inside the window
          const c = document.createElement('canvas'); c.width = 48; c.height = 32; const g = c.getContext('2d'), k2 = __game.gfx.canvas.width / 540; __game.gfx.render(0); g.drawImage(__game.gfx.canvas, w.q.x * k2, w.q.y * k2, w.q.w * k2, w.q.h * k2, 0, 0, 48, 32);
          const d = g.getImageData(0, 0, 48, 32).data, set = new Set(); for (let j = 0; j < d.length; j += 4) set.add((d[j] >> 4) << 8 | (d[j + 1] >> 4) << 4 | d[j + 2] >> 4); if (set.size < 14) bad.push(`${id} looks empty (${set.size} colours)`);
        }
        return bad;
      }, mine.slice(i, i + 8));
      ok(!bad.length, `cards ${mine[i]} … ${mine[Math.min(mine.length, i + 8) - 1]} ${bad.join(', ')}`);
    }
    await p.done('cards');
  },
  async leak() {
    const p = await open(), mem = await p.ev(() => {
      const r = __game.gfx.renderer.info, one = () => { __game.go('shop'); __ready(); for (const q of [{ shop: 'boutique' }, { item: 'hat_party' }, { item: 'bed_royal' }, { item: 'ball' }, { mode: 'sell' }, { mode: 'bag' }]) { __game.go('shop', q); __ready(); } __game.go('title'); __go(2); return `${r.memory.geometries}/${r.memory.textures}/${r.programs.length}`; };
      const a = [one(), one()]; for (let i = 0; i < 4; i++) one(); a.push(one()); return a;
    });
    const [a, b] = [mem[1], mem[2]].map(x => x.split('/').map(Number)); ok(b.every((v, i) => v <= a[i] + 2), `3D memory (shapes/pictures/programs) after leaving 1, 2 and 7 times: ${mem.join(' -> ')}`);
    await p.done('leak');
  },
  async deal() { // one deal a day: what the board says is sold out is what was bought, also when new paw points open up more deals
    const p = await open();
    const r = await p.ev(async () => {
      const g = __game, s = g.state, S = g.scene, { ITEMS } = await import('./js/data/items.js'), { dailyDeal } = await import('./js/shop/economy.js'), out = [], c = document.getElementById('game').getContext('2d'), o = c.fillText; let said = [];
      c.fillText = function (t, ...a) { said.push(String(t)); return o.call(this, t, ...a); };
      const board = () => { g.go('shop'); __ready(); said = []; __go(2); const i = said.indexOf("Today's Deal"); return said[i + 1] + (said[i + 2] === 'Sold out!' ? ', sold out' : ''); };
      const id = pp => dailyDeal(g.now(), { pawPoints: pp }).id; s.money = 9000; s.inventory = {};
      for (let i = 0; i < 20 && (id(20) === id(35) || id(35) === id(125)); i++) g.debug.advanceHours(24); g.ui.dialogStack.length = 0;
      s.pawPoints = 20; const name = ITEMS[id(20)].name; out.push(['the deal', board(), name]);
      g.go('shop', { item: id(20) }); __ready(); const m = s.money; __press('d_buy'); __go(3, 2); out.push(['bought at its price', String(m - s.money), String(dailyDeal(g.now(), { pawPoints: 20 }).price)]);
      for (const pp of [20, 35, 125]) { s.pawPoints = pp; out.push([`the board at ${pp} paw points`, board(), name + ', sold out']); }
      g.debug.advanceHours(24); g.ui.dialogStack.length = 0; out.push(['the board the next day', board(), ITEMS[id(125)].name]);
      return out;
    });
    for (const [what, got, want] of r) ok(got === want, `deal: ${what} -> ${got}`);
    await p.done('deal');
  },
  async keys() { // by keyboard: Tab goes to every item of a list, also the ones further down, and shows where you are
    const p = await open(), { ev } = p;
    for (const [what, go, want] of [
      ['Burrow & Bloom', () => __game.go('shop', { shop: 'home' }), async () => (await import('./js/shop/economy.js')).shopItems('home').map(id => 'item_' + id)],
      ['the bag', async () => { const { ITEMS } = await import('./js/data/items.js'); Object.keys(ITEMS).slice(0, 24).forEach(id => { __game.state.inventory[id] = 2; }); __game.go('shop', { mode: 'bag' }); }, () => Object.keys(__game.state.inventory).filter(id => __game.state.inventory[id] > 0).map(id => 'item_' + id)],
      ['Mags\' "Sell finds"', async () => { const { ITEMS } = await import('./js/data/items.js'); Object.keys(ITEMS).filter(id => ITEMS[id].kind === 'found').forEach(id => { __game.state.inventory[id] = 2; }); __game.go('shop', { mode: 'sell', tab: 'found' }); }, () => __found.map(id => 'sell_one_' + id)],
    ]) {
      await ev(async () => { const { ITEMS } = await import('./js/data/items.js'); window.__found = Object.keys(ITEMS).filter(id => ITEMS[id].kind === 'found'); document.activeElement.blur(); });
      await ev(go); await ev(() => __ready()); await p.page.waitForTimeout(400); const list = await ev(want), seen = new Set(), hidden = [];
      for (let i = 0; i < list.length + 25; i++) {
        await p.page.keyboard.press('Tab'); await ev(() => __go(0, 0.1)); await p.page.waitForTimeout(270);
        const at = await ev(() => { const id = (document.activeElement || {})._id, z = id && __game.ui.zones.find(z => z.id === id), a = __game.scene.listArea(); return { id, out: !!z && !!a && (z.y + z.h / 2 < a.y0 || z.y + z.h / 2 > a.y1) }; });
        if (seen.has(at.id)) break; if (at.id) seen.add(at.id); if (at.out && list.includes(at.id)) hidden.push(at.id);
      }
      const miss = list.filter(id => !seen.has(id)); ok(!miss.length, `keys: Tab reaches all ${list.length} of ${what}${miss.length ? ', not ' + miss.join(' ') : ''}`); ok(!hidden.length, `keys: ${what} scrolls along with the focus ${hidden.join(' ')}`);
    }
    await p.done('keys');
  },
  async title() { // a shop's name and the line under it keep apart, whatever is in the purse
    const p = await open();
    for (const [w, h] of [[360, 640], [412, 915], [915, 412]]) for (const size of ['normal', 'large']) {
      await p.page.setViewportSize({ width: w, height: h }); await p.page.waitForFunction(([w, h]) => innerWidth === w && Math.abs(__game.scale - Math.min(w / 540, h / __game.H)) < 1e-6, [w, h], { polling: 50 });
      const r = await p.ev(async size => {
        const g = __game, c = g.canvas.getContext('2d'), draw = c.fillText, bad = [], { SHOPS } = await import('./js/shop/street.js'); let seen = 0; g.ui.setPref('textSize', size);
        for (const [coins, paw] of [[5, 0], [320, 40]]) for (const shop of ['pantry', 'boutique', 'home']) {
          g.state.money = coins; g.state.pawPoints = paw; g.go('shop', { shop }); __ready(); __go(0, 2); let l = [];
          c.fillText = function (s, x, y) { const m = this.getTransform(), k = g.pixelRatio, q = this.measureText(s); l.push({ s: String(s), y0: (m.d * (y - q.actualBoundingBoxAscent) + m.f) / k, y1: (m.d * (y + q.actualBoundingBoxDescent) + m.f) / k }); return draw.apply(this, arguments); };
          __go(1); c.fillText = draw; const name = l.filter(q => q.s === SHOPS[shop].name).at(-1), sub = l.filter(q => q.y0 < 100 && SHOPS[shop].sub.includes(q.s) && /[a-z]{3}/.test(q.s)); seen += sub.length;
          if (!name || sub.some(q => q.y0 < name.y1 - 4)) bad.push(`${shop} with ${coins} coins: ${sub.map(q => q.s).join(' / ')} runs ${name && Math.round(name.y1 - sub[0].y0)} into the name`);
        }
        return { bad, seen };
      }, size);
      ok(!r.bad.length, `title: ${w}x${h} ${size}, ${r.seen} lines under the name ${r.bad.join('; ')}`); if (size === 'normal' && h > w) ok(r.seen > 0, `title: ${w}x${h} ${size}: the line is still there with a small purse`);
    }
    await p.done('title');
  },
  async earn() { // short of coins or paw points: each "Earn them" button has its name and one line under it, side by side with nothing over it
    const p = await open(); if (args.shots) fs.mkdirSync(args.shots, { recursive: true });
    for (const [w, h] of [[360, 640], [412, 915], [884, 1104], [915, 412]]) for (const size of ['normal', 'large']) for (const id of ['kibble', 'hat_party', 'bed_royal']) {
      await p.page.setViewportSize({ width: w, height: h }); await p.page.waitForFunction(([w, h]) => innerWidth === w && Math.abs(__game.scale - Math.min(w / 540, h / __game.H)) < 1e-6, [w, h], { polling: 50 });
      const bad = await p.ev(async ([size, id]) => {
        const g = __game, c = g.canvas.getContext('2d'), draw = c.fillText; g.ui.setPref('textSize', size); g.state.money = 3; g.state.pawPoints = 10; g.go('shop', { item: id }); __ready(); __go(4); let l = [];
        c.fillText = function (s, x, y, mw) { const m = this.getTransform(), k = g.pixelRatio, q = this.measureText(s), wd = Math.min(mw || 1e9, q.width), a = this.textAlign === 'center' ? wd / 2 : 0; l.push({ s, x0: (m.a * (x - a) + m.e) / k, x1: (m.a * (x - a + wd) + m.e) / k, y0: (m.d * (y - q.actualBoundingBoxAscent) + m.f) / k, y1: (m.d * (y + q.actualBoundingBoxDescent) + m.f) / k }); return draw.apply(this, arguments); };
        __go(1); c.fillText = draw; l = l.slice(l.findIndex(w => /Earn them:/.test(w.s)) + 1).filter(w => w.s); const bs = g.ui.buttons.filter(b => /^earn_/.test(b.id)), out = bs.length === 3 ? [] : [bs.length + ' buttons'];
        for (const b of bs) { const t = l.filter(w => (w.x0 + w.x1) / 2 > b.x && (w.x0 + w.x1) / 2 < b.x + b.w && (w.y0 + w.y1) / 2 > b.y - 4 && (w.y0 + w.y1) / 2 < b.y + b.h + 4); if (t.length !== 2 || t[1].y0 < t[0].y1 - 2 || t.some(w => w.x0 < b.x || w.x1 > b.x + b.w || w.y1 > b.y + b.h)) out.push(t.map(w => w.s).join(' | ')); }
        return out;
      }, [size, id]);
      if (args.shots && id === 'kibble') await p.page.screenshot({ path: path.join(args.shots, `earn_${w}x${h}_${size}.png`) });
      ok(!bad.length, `earn: ${id} ${w}x${h} ${size} ${bad.join('; ')}`);
    }
    await p.done('earn');
  },
};
for (const k of args.part ? [args.part] : Object.keys(parts)) await parts[k]();
console.log(fails ? `${fails} FAILED` : 'ALL GOOD'); await browser.close(); server.close(); process.exit(fails ? 1 : 0);
