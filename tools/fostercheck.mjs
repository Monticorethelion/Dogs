// Foster centre checks on a stepped clock: every tab, card and letter, plus the arrival, the farewell (every family) and the
// adoption, played through by their real buttons. Fails on console errors, dead ends, an over-budget frame or leaked 3D memory.
// Usage: node tools/fostercheck.mjs [--part views|arrive|farewell|cuddle|adopt|ready|offers|family|order|letters|full|grew|keys] [--of 1/2] [--demo ready|alumni]
//   (--of splits the farewell's families, --demo the views, so parts can run side by side)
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
  // step: only the last frame is really drawn (drawing is what is slow here)
  window.__go = (s, draw = 1) => {
    const g = window.__game, r = g.gfx.renderer, d = r.render, n = Math.max(draw, Math.round(s / 0.05)); r.render = () => {};
    for (let i = 0; i < n; i++) { if (i === n - draw) { r.render = d; r.info.autoReset = false; } r.info.reset(); __f(); }
    r.info.autoReset = true; __max.calls = Math.max(__max.calls, r.info.render.calls); __max.tris = Math.max(__max.tris, r.info.render.triangles);
  };
  window.__until = (f, max = 20) => { for (let s = 0; s < max; s += 0.1) { if (f()) return true; __go(0.1, 0); } return !!f(); };
  window.__press = id => window.__game.debug.pressButton(id);
};
async function open(demo) {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 }), errors = [];
  page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); }); page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(clock); await page.goto(`http://localhost:${server.address().port}/index.html?demo=${demo}&scene=foster`);
  await page.waitForFunction(() => window.__game && window.__game.scene, null, { polling: 50 });
  await page.evaluate(() => { __go(0.3); });
  const ev = (f, a) => page.evaluate(f, a);
  return { page, ev, errors, async done(what) {
    const m = await ev(() => window.__max); ok(!errors.length, `${what}: no console errors ${errors.slice(0, 2).join(' | ')}`);
    ok(m.calls <= MAX_CALLS && m.tris <= MAX_TRIS, `${what}: heaviest frame ${m.calls} calls, ${m.tris} triangles`); await page.close();
  } };
}
const parts = {
  async views() {
    for (const demo of args.demo ? [args.demo] : ['ready', 'alumni']) {
      const p = await open(demo);
      await p.ev(() => { // give the dogs every kind of special-needs gear, and a senior
        const d = __game.state.dogs, n = ['cone', 'patch', 'cart']; d.forEach((x, i) => { x.need = n[i % 3]; });
        for (const tab of ['dogs', 'offers', 'mail', 'alumni']) { __game.go('foster', { tab }); __go(0.5, 6); if (tab === 'alumni') { __game.scene._S.scroll.alumni = 600; __go(0.5, 6); } }
        for (const x of d) for (const view of ['dog', 'apply']) { __game.go('foster', { view, dogId: x.id }); __go(0.4, 5); }
        for (const m of __game.state.mail.slice(0, 8)) { __game.go('foster', { view: 'letter', mailId: m.id }); __go(0.3, 5); }
        const s = __game.state; s.alumni = []; s.foster.offers = []; s.mail = []; s.dogs = s.dogs.slice(0, 1); // empty states
        for (const tab of ['dogs', 'offers', 'mail', 'alumni']) { __game.go('foster', { tab }); __go(0.3, 4); }
      });
      const mem = await p.ev(() => { const r = __game.gfx.renderer.info.memory, one = () => { __game.go('foster', { tab: 'dogs' }); __go(0.3, 4); __game.go('foster', { tab: 'alumni' }); __go(0.3, 4); __game.go('title'); __go(0.2); return r.geometries + r.textures; }; one(); const a = one(); for (let i = 0; i < 4; i++) one(); return [a, one()]; });
      ok(mem[1] <= mem[0] + 2, `views (${demo}): 3D memory after leaving 5 more times ${mem.join(' -> ')}`);
      await p.done(`views (${demo})`);
    }
  },
  async arrive() {
    const breeds = [['corgi', 2, null, 0.2], ['lab', 40, 'cart', 0.2], ['chihuahua', 30, 'cone', 0.9], ['husky', 60, 'patch', 0.7]];
    const p = await open('alumni');
    for (const [breed, age, need, shy] of breeds) {
      const r = await p.ev(([breed, age, need, shy]) => {
        const g = __game, s = g.state; s.dogs.length = 1; const o = s.foster.offers[0] || window.__offer; window.__offer = JSON.parse(JSON.stringify(o)); if (!s.foster.offers.length) s.foster.offers.push(JSON.parse(JSON.stringify(window.__offer)));
        g.scene.doAccept(s.foster.offers[0]); const d = s.dogs.at(-1); Object.assign(d, { breed, need }); d.personality.shy = shy; d.birthAt = g.now() - age * 86400000; d.lastStageSeen = 'senior'; __go(1.6);
        const S = g.scene._S, m = S.stage.v.mouth(); g.scene.onDown({ x: m.x, y: m.y });
        const out = __until(() => { g.scene.onMove({ x: m.x + (g.time * 20 % 2 | 0) * 14, y: m.y }); return S.arr.outT != null; }, 30); g.scene.onUp({ x: m.x, y: m.y });
        __go(1); __go(2.6, 2); const home = __press('arrive_list'); __go(0.2); return { out, home, view: S.view, stage: !!S.stage };
      }, [breed, age, need, shy]);
      ok(r.out && r.home && r.view === 'dog' && !r.stage, `arrival: ${breed}${need ? ' with ' + need : ''}, shy ${shy} ${JSON.stringify(r)}`);
    }
    await p.done('arrival');
  },
  async farewell() {
    const p = await open('ready'), [k, n] = (args.of || '1/1').split('/').map(Number);
    const ids = (await p.ev(async () => (await import('/js/data/families.js')).FAMILIES.map(f => f.id))).filter((_, i) => i % n === k - 1);
    await p.ev(() => { window.__keep = JSON.stringify(__game.state); });
    let first = 0, mem = 0;
    for (let i = 0; i < ids.length; i++) {
      const r = await p.ev(([id, i]) => {
        const g = __game, F = g.scene, keep = JSON.parse(window.__keep); g.state.dogs = keep.dogs; g.state.alumni = keep.alumni;
        const dog = g.state.dogs[i % 3]; F.doSend(dog, { id }); __go(0.5); const S = F._S, fw = S.fw, log = [];
        const h = S.stage.v.at('head'); F.onDown(h); log.push(fw.petting);
        __until(() => { F.onMove({ x: h.x + Math.sin(g.time * 9) * 50, y: h.y }); return fw.full; }, 12); F.onUp({ x: 0, y: 0 }); log.push(fw.full); __go(0.1);
        const step = (b, w) => { log.push(__until(() => __press(b), 25)); __go(w); };
        step('farewell_wave', 2.4); __go(1);
        log.push(__until(() => fw.tl > S.stage.v.T.dogAt + 0.8, 25)); __go(0.1); step('farewell_wave2', 0.5);
        step('farewell_window', 1.2); step('farewell_next', 1); __go(0.5, 4); step('farewell_ok', 0.3);
        const m = g.gfx.renderer.info.memory; return { log, end: S.view, mem: m.geometries + m.textures };
      }, [ids[i], i]);
      ok(r.log.every(Boolean) && r.end === 'hub', `farewell: ${ids[i]} ${r.log.every(Boolean) ? '' : JSON.stringify(r)}`); if (i === 1) first = r.mem; mem = r.mem;
    }
    ok(mem <= first + 60, `farewell: 3D memory ${first} -> ${mem}`); await p.done('farewell');
  },
  async cuddle() { // the last cuddle: the dog's face stays above the hearts, sitting and rolled over for a belly rub, and it doesn't flip to and fro
    const p = await open('ready'); await p.ev(() => { window.__keep = JSON.stringify(__game.state); });
    for (const [w, h] of [[360, 640], [412, 915], [884, 1104]]) {
      await p.page.setViewportSize({ width: w, height: h }); await p.page.waitForFunction(([w, h]) => innerWidth === w && Math.abs(__game.scale - Math.min(w / 540, h / __game.H)) < 1e-6, [w, h], { polling: 50 });
      for (const where of ['head', 'chest']) for (let i = 0; i < 3; i++) {
        const r = await p.ev(async ([where, i]) => {
          const g = __game, F = g.scene, keep = JSON.parse(window.__keep); g.state.dogs = keep.dogs; g.state.alumni = keep.alumni; const { FAMILIES } = await import('/js/data/families.js'), dog = g.state.dogs[i]; F.doSend(dog, { id: FAMILIES[0].id }); __go(1.5);
          const v = F._S.stage.v, face = () => Math.max(v.at('head').y, v.at('mouth').y), top = g.H - 226, m = v.at('mouth').y;
          const sitChest = { x: 270, y: Math.min(top - 12, m + (top - m) * 0.6) };
          const spot = () => where === 'head' ? v.at('head') : (v.d3.onFloor ? v.at('belly') : sitChest);
          let q = spot(), was = v.d3.onBack, flips = 0, worst = 0; F.onDown({ x: q.x, y: q.y });
          for (let k = 0; k < 120; k++) { if (k % 5 === 0) q = spot(); F.onMove({ x: q.x + (k % 2 ? 22 : -22), y: Math.min(top - 12, q.y + (k % 3) * 6) }); __go(0.1, 0); if (v.d3.onBack !== was) { was = !was; flips++; } if (k > 25) worst = Math.max(worst, face()); }
          const over = was; F.onUp({ x: 0, y: 0 }); __go(0.8, 1); worst = Math.max(worst, face()); return { breed: dog.breed, over, flips, room: Math.round(top - worst) };
        }, [where, i]);
        ok(r.room > 30 && r.flips === (where === 'chest' ? 1 : 0) && r.over === (where === 'chest'), `cuddle: ${w}x${h} ${r.breed}, stroking the ${where}: ${r.over ? 'on its back' : 'sitting'}, face ${r.room} above the hearts, turned over ${r.flips} times`);
      }
    }
    await p.done('cuddle');
  },
  async adopt() {
    const p = await open('ready');
    for (let i = 0; i < 2; i++) {
      const r = await p.ev(i => {
        const g = __game, F = g.scene, d = g.state.dogs[i]; d.accessory = null; F.doAdopt(d); __go(0.6); const S = F._S, ad = S.ad;
        F.onDown({ x: 270, y: 500 }); F.onUp({ x: 270, y: 500 }); __go(2); const arms = ad.phase, b = ad.collarBox; F.onDown({ x: b.x + 90, y: b.y + 50 }); F.onUp({ x: b.x + 90, y: b.y + 50 }); __go(2.2);
        const r = { arms, phase: ad.phase, worn: d.accessory }; if (i === 0) { F.onBack(); __go(0.2); r.end = S.view; } else { r.end = __press('adopt_ok') ? 'hub' : 'stuck'; __go(0.5); } return r;
      }, i);
      ok(r.arms === 'arms' && r.phase === 'cert' && r.worn === 'collar_red' && r.end === 'hub', `adoption ${i + 1} ${JSON.stringify(r)}`);
    }
    await p.done('adoption');
  },
  async ready() { // a dog that is ready, then hungry, then ready again: one letter, and its button follows the dog
    const p = await open('ready');
    const r = await p.ev(() => {
      const g = __game, s = g.state, m = s.dogs[1], out = [], fill = v => { for (const k of ['hunger', 'thirst', 'clean', 'fun']) m.needs[k] = v; g.debug.advanceHours(0.01); g.ui.dialogStack.length = 0; };
      const letters = () => s.mail.filter(x => x.title === `Families want to meet ${m.name}!`), read = () => { g.go('foster', { view: 'letter', mailId: letters().at(-1).id }); __go(0.3); };
      const taps = id => { const had = __press(id); __go(0.6); return `${had ? '' : 'no button, '}${g.scene._S.view}, ${g.ui.buttons.filter(b => /^choose_/.test(b.id)).length} families to choose`; };
      fill(95); read(); out.push(['ready: the letter leads to the families', taps('mail_meet'), 'apply, 3 families to choose']);
      fill(20); out.push(['then hungry: not ready', String(m.readyForHome), 'false']);
      read(); const id = g.ui.buttons.find(b => /^mail_/.test(b.id))?.id; out.push(['its letter leads to what the dog still needs', taps(id), 'dog, 0 families to choose']);
      for (let i = 0; i < 4; i++) { fill(20); fill(95); } out.push(['ready again', String(m.readyForHome), 'true']);
      out.push(['letters about it after five times ready', String(letters().length), '1']); read(); out.push(['the letter leads to the families again', taps('mail_meet'), 'apply, 3 families to choose']);
      return out;
    });
    for (const [what, got, want] of r) ok(got === want, `ready: ${what} -> ${got}`);
    await p.done('ready');
  },
  async offers() { // several dogs in one letter: its button stays as long as one of them waits
    const p = await open('alumni');
    const r = await p.ev(() => {
      const g = __game, s = g.state, f = s.foster, out = []; s.dogs.length = 1; s.mail = []; f.offers = [];
      while (f.offers.length < 3) { f.nextArrivalAt = g.now(); g.debug.advanceHours(0.01); g.ui.dialogStack.length = 0; }
      const m = s.mail.find(x => x.kind === 'offer'), read = () => { g.go('foster', { view: 'letter', mailId: m.id }); __go(0.3); }, taps = () => { const b = g.ui.buttons.find(b => /^mail_/.test(b.id)); b.onTap(); __go(0.3); return `${b.label}: ${g.scene._S.tab}`; };
      out.push(['letters for three dogs', `${s.mail.filter(x => x.kind === 'offer').length}, ${m.title}`, '1, 3 dogs need a foster']);
      const welcome = i => { g.go('foster', { tab: 'offers' }); __go(0.3); if (!__press('offer_' + i)) throw new Error('no offer ' + i); __go(0.5); g.scene.onBack(); };
      read(); out.push(['all three wait', taps(), 'See foster offers: offers']);
      welcome(2); read(); out.push(['the newest one is home, two wait', taps(), 'See foster offers: offers']);
      welcome(0); s.dogs.pop(); read(); out.push(['one waits', taps(), 'See foster offers: offers']);
      welcome(0); read(); out.push(['none waits', taps(), 'Back to mail: mail']);
      return out;
    });
    for (const [what, got, want] of r) ok(got === want, `offers: ${what} -> ${got}`);
    await p.done('offers');
  },
  async family() { // a family that takes one dog home isn't offered for the next one
    const p = await open('ready');
    const r = await p.ev(async () => {
      const g = __game, s = g.state, { FAMILIES } = await import('./js/data/families.js'), [a, b, c] = s.dogs, now = g.now(), out = [];
      const ids = FAMILIES.map(f => f.id).filter(id => !s.alumni.some(x => x.family === id)), list = (...n) => n.map(i => ({ family: ids[i], at: now })), name = FAMILIES.find(f => f.id === ids[0]).name;
      for (const d of [a, b, c]) { Object.assign(d, { status: 'foster', bond: 90, birthAt: now - 10 * 864e5, arrivedAt: now - 5 * 864e5, careScore: 95, readyForHome: true, tricks: { sit: 100 } }); for (const k of ['hunger', 'thirst', 'clean', 'fun']) d.needs[k] = 95; }
      a.applicants = list(0, 1, 2); b.applicants = list(3, 0, 4); c.applicants = list(5, 6, 7);
      const see = d => { g.go('foster', { view: 'apply', dogId: d.id }); __go(0.6); return g.ui.buttons.filter(q => /^choose_/.test(q.id)); };
      see(a).find(q => q.name.startsWith(`Choose ${name},`)).onTap(); __go(0.4); __press('dlg_send_yes'); __go(0.3); out.push(['the first dog goes home with a family both could choose', String(s.alumni.at(-1).family === ids[0]), 'true']);
      const l = see(b); out.push(['that family is still offered for the second dog', String(l.some(q => q.name.startsWith(`Choose ${name},`))), 'false']);
      out.push(['different families for the second dog', String(new Set(b.applicants.map(q => q.family)).size) + '/' + l.length, '3/3']);
      out.push(['the others stay', String(b.applicants[0].family === ids[3] && b.applicants[2].family === ids[4] && c.applicants.map(q => q.family).join() === ids.slice(5, 8).join()), 'true']);
      return out;
    });
    for (const [what, got, want] of r) ok(got === want, `family: ${what} -> ${got}`);
    await p.done('family');
  },
  async order() { // six days away: a letter written in between lies under the mail that came later
    const p = await open('alumni');
    const r = await p.ev(() => {
      const g = __game, s = g.state, day = 864e5, now = g.now(); s.mail = []; s.foster.offers = []; s.alumni.length = 1;
      Object.assign(s.alumni[0], { homedAt: now - 14 * day, letterIdx: 3, nextLetterAt: now + 2 * day }); // (written on days 16 and 26)
      g.debug.advanceHours(144); g.ui.dialogStack.length = 0; g.go('foster', { tab: 'mail' }); __go(0.3);
      return s.mail.map(m => [m.kind, Math.round((g.now() - m.at) / 36e5)]);
    });
    ok(r.some(m => m[0] === 'letter' && m[1] === 96) && r.some(m => m[1] === 0), `order: there is new mail and a letter from 4 days ago`);
    ok(r.every((m, i) => !i || r[i - 1][1] <= m[1]), `order: from the top ${r.map(m => `${m[0]} ${m[1]} h ago`).join(', ')}`);
    await p.done('order');
  },
  async letters() { // three dogs go home on one day: each of them writes, at most two letters a day, and no gift is lost
    const p = await open('ready');
    const r = await p.ev(async () => {
      const { FAMILIES } = await import('./js/data/families.js'), g = __game, s = g.state, day = 864e5, out = [], start = g.now(), L = () => s.mail.filter(m => m.kind === 'letter'); s.alumni = []; s.mail = [];
      s.dogs.slice(0, 3).forEach((d, i) => { Object.assign(d, { applicants: [{ family: FAMILIES[i].id, at: g.now() }], status: 'foster', bond: 90, birthAt: g.now() - 10 * day, arrivedAt: g.now() - 5 * day, careScore: 95, readyForHome: true, tricks: { sit: 100 } }); for (const k of ['hunger', 'thirst', 'clean', 'fun']) d.needs[k] = 95;
        g.go('foster', { view: 'apply', dogId: d.id }); __go(0.6); if (!__press('choose_0')) throw new Error('no family for ' + d.name); __go(0.4); __press('dlg_send_yes'); __go(0.3); });
      const names = s.alumni.map(a => a.dog.name), sent = JSON.stringify(s.alumni);
      // reading the mail every day
      const n = {}, gifts = {}; let most = 0;
      for (let d = 0; d < 42; d++) { g.debug.advanceHours(24); g.ui.dialogStack.length = 0; const l = L().filter(m => !m.read); most = Math.max(most, l.length); for (const m of l) { m.read = true; const a = s.alumni.find(a => a.dog.id === m.dogId).dog.name; n[a] = (n[a] || 0) + 1; gifts[a] = (gifts[a] || 0) + (m.gift || 0); } }
      out.push(['letters from each dog in 42 days', names.map(x => n[x] || 0).join(), '6,6,6']); out.push(['coins in them', names.map(x => gifts[x] || 0).join(), names.map(() => Math.max(...Object.values(gifts))).join()]);
      out.push(['at most two on one day', String(most), '2']);
      g.go('foster', { tab: 'alumni' }); __go(0.3); g.scene._S.rows.find(q => q.name.startsWith(names[2] + ',')).onTap(); __go(0.3); out.push([`${names[2]}'s card on the wall opens a letter`, g.scene._S.view, 'letter']);
      // the same three, away for all of that time: one letter each, the latest
      s.mail = []; s.alumni = JSON.parse(sent); for (const a of s.alumni) { const k = g.now() - start; a.homedAt += k; a.nextLetterAt += k; } g.debug.advanceHours(42 * 24); g.ui.dialogStack.length = 0;
      out.push(['away for 42 days: letters from each dog', s.alumni.map(a => L().filter(m => m.dogId === a.dog.id).length).join(), '1,1,1']); out.push(['and photos in the album', s.alumni.map(a => a.letters.length).join(), '6,6,6']);
      return out;
    });
    for (const [what, got, want] of r) ok(got === want, `letters: ${what} -> ${got}`);
    await p.done('letters');
  },
  async full() { // a full house: "rehome" only where a dog can still leave
    const p = await open('ready');
    const r = await p.ev(() => {
      const g = __game, s = g.state, c = g.canvas.getContext('2d'), o = c.fillText, out = []; let said = []; c.fillText = function (t, ...a) { said.push(String(t)); return o.call(this, t, ...a); };
      for (const [what, n, want] of [['two adopted, one foster', 2, 'true'], ['three adopted', 3, 'false']]) { s.dogs.forEach((d, i) => { d.status = i < n ? 'adopted' : 'foster'; }); g.go('foster', { tab: 'offers' }); said = []; __go(0.3); const l = said.find(t => /full|room/i.test(t)); out.push([`${what}: "${l}" speaks of rehoming`, String(/rehome/i.test(l)), want]); }
      return out;
    });
    for (const [what, got, want] of r) ok(got === want, `full: ${what} -> ${got}`);
    await p.done('full');
  },
  async grew() { // the letter's small old photo says what the dog was before
    const p = await open('alumni');
    const r = await p.ev(() => {
      const g = __game, s = g.state, d = s.dogs[0], day = 864e5, out = [], c = document.getElementById('game').getContext('2d'), o = c.fillText; let said = [];
      c.fillText = function (t, ...a) { said.push(String(t)); return o.call(this, t, ...a); };
      const old = m => { g.go('foster', { view: 'letter', mailId: m.id }); said = []; __go(0.4, 3); return [...new Set(said.filter(t => /^(Puppy|Young dog|Adult|Senior)$/.test(t)))].join(); };
      const grow = (was, from, to) => { s.mail = []; d.status = 'foster'; d.arrivedAt = g.now() - day; d.lastStageSeen = was; d.birthAt = g.now() - from * day; g.debug.advanceHours((to - from) * 24); s.foster.pendingCards = []; g.ui.dialogStack.length = 0; return s.mail.find(m => m.kind === 'growth'); };
      const m = grow('young', 11.5, 12.5); out.push(['young dog to adult', old(m), 'Young dog']);
      for (const k in m) if (!['id', 'at', 'read', 'kind', 'from', 'dogId', 'to', 'title', 'body'].includes(k)) delete m[k]; out.push(['the same letter in an older save', old(m), 'Young dog']);
      out.push(['puppy to young dog', old(grow('puppy', 5.5, 6.5)), 'Puppy']); out.push(['puppy to adult while you were away', old(grow('puppy', 5.5, 13)), 'Puppy']); out.push(['adult to senior', old(grow('adult', 95.5, 96.5)), 'Adult']);
      return out;
    });
    for (const [what, got, want] of r) ok(got === want, `grew: ${what} -> ${got}`);
    await p.done('grew');
  },
  async keys() { // by keyboard: Tab goes to every letter and every dog on the wall, also further down, and Enter opens it
    const p = await open('alumni'), { page, ev } = p;
    for (const [tab, n] of [['mail', 20], ['alumni', 9]]) {
      await ev(([tab, n]) => {
        const s = __game.state, m = s.mail[0], a = s.alumni[0]; document.activeElement.blur(); s.dogs.forEach(d => { d.readyForHome = false; });
        s.mail = Array.from({ length: 20 }, (_, i) => ({ ...m, id: 'k' + i, title: 'Letter ' + i, at: __game.now() - i * 1000 })); s.alumni = Array.from({ length: 9 }, (_, i) => ({ ...a, dog: { ...a.dog, name: 'Dog ' + i } })); __game.go('foster', { tab }); __go(0.3, 2);
      }, [tab, n]);
      await page.waitForTimeout(500); const seen = new Set(), hidden = []; let last = '';
      for (let i = 0; i < n + 25 && seen.size < n; i++) {
        await page.keyboard.press('Tab'); await ev(() => __go(0.1)); await page.waitForTimeout(280);
        const at = await ev(() => { const e = document.activeElement || {}, z = __game.ui.zones.find(z => z.id === e._id); return { name: e.textContent, id: e._id, row: /^row_/.test(e._id || ''), out: !!z && (z.y + 40 < 226 || z.y + 40 > __game.H - 116) }; });
        if (at.row) { seen.add(at.id); last = at.name; if (at.out) hidden.push(at.name); }
      }
      ok(seen.size === n, `keys: Tab reaches ${seen.size} of ${n} in ${tab}, last "${last}"`); ok(!hidden.length, `keys: ${tab} scrolls along with the focus ${hidden.join(', ')}`);
      if (tab === 'mail') { await page.keyboard.press('Enter'); await ev(() => __go(0.3, 2)); const got = await ev(() => { const S = __game.scene._S || { view: __game.sceneName }, m = __game.state.mail.find(m => m.read && m.id === S.mailId); return S.view + (m ? ' ' + m.title : ''); }); ok(got === 'letter ' + last.replace(/^Unread\. /, '').split(',')[0], `keys: Enter opens it -> ${got}`); }
    }
    await p.done('keys');
  },
};
for (const k of args.part ? [args.part] : Object.keys(parts)) await parts[k]();
await browser.close(); server.close();
console.log(fails ? `${fails} FAILED` : 'ALL GOOD'); process.exit(fails ? 1 : 0);
