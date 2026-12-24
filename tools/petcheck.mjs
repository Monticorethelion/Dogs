// Petting checks at home, on a stepped clock: a touch never flips a dog, a belly rub is earned and the roll is slow, and a
// dog on its way to something stands still for its pets and then goes on. Exits 1 if something is broken.
// Usage: node tools/petcheck.mjs [--root path/to/repo] [--part tummy|earned|goals|away|brush] [--seed 7]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') && a.push([v.slice(2), arr[i + 1]]), a), []));
const root = path.resolve(args.root || fileURLToPath(new URL('..', import.meta.url)), 'game');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]), f = path.join(root, u === '/' ? 'index.html' : u);
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const browser = await chromium.launch();
let bad = 0; const ok = (good, what, r) => { if (!good) bad++; console.log((good ? 'ok    ' : 'FAIL  ') + what + '  ' + JSON.stringify(r)); };

// The page's clock only moves when we step it, and random numbers are seeded, so runs repeat.
const clock = () => {
  let t = 0, cb = null, seed = SEED; const t0 = Date.now();
  performance.now = () => t; Date.now = () => t0 + t; window.requestAnimationFrame = f => { cb = f; return 1; };
  Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  // what the first dog does, frame by frame: how far it has rolled over (degrees) and how far it slid along while it was tipped over
  const log = window.__log = { on: false };
  window.__tilt = a => { const o = a.d3.hitMeshes.find(m => m.userData.kind === 'torso').matrixWorld.elements; return Math.atan2(Math.abs(o[1]) / Math.hypot(o[0], o[1], o[2]), o[5] / Math.hypot(o[4], o[5], o[6])) * 180 / Math.PI; }; // (sitting up tips the body back, which is not rolling over)
  window.__watch = () => Object.assign(log, { on: true, t: 0, tilt: 0, slid: 0, walked: 0, up20: null, up120: null, at: null });
  window.__frame = () => {
    t += 1000 / 30; const f = cb; cb = null; if (f) f(t);
    const h = window.__game && window.__game.scene, a = h && h.list && h.list[0]; if (!log.on || !a) return;
    const k = __tilt(a), d = log.at ? Math.hypot(a.x - log.at[0], a.z - log.at[1]) : 0; log.at = [a.x, a.z]; log.t += 1 / 30; log.tilt = Math.max(log.tilt, k); log.walked += d;
    if (k > 45) log.slid += d; if (k > 20) log.up20 ??= log.t; if (k > 120) log.up120 ??= log.t;
  };
  window.__until = (f, max) => {
    const g = window.__game, r = g.gfx.renderer, d = r.render, s = g.scene, d2 = s.draw; r.render = (sc, cam) => { sc.updateMatrixWorld(); if (!cam.parent) cam.updateMatrixWorld(); }; s.draw = () => {};
    let n = 0; while (!f() && n < max * 30) { __frame(); n++; } r.render = d; s.draw = d2; return f() ? +(n / 30).toFixed(2) : null;
  };
  window.__go = secs => { __until(() => false, secs); };
  window.__got = () => ({ tilt: Math.round(log.tilt), slid: +log.slid.toFixed(2), walked: +log.walked.toFixed(2) });
  // a point on the first dog that is one of these regions (the middle of them), or anywhere on it
  window.__spot = (...regions) => {
    const h = window.__game.scene, a = h.list[0], on = [], any = [];
    for (let y = 130; y < window.__game.H - 150; y += 9) for (let x = 8; x < 534; x += 9) { const k = a.pick({ x, y }); if (k) { any.push({ x, y }); if (regions.includes(k.region)) on.push({ x, y }); } }
    const q = on.length ? on : any; if (!q.length) throw new Error('the dog is out of sight');
    const c = { x: q.reduce((s, p) => s + p.x, 0) / q.length, y: q.reduce((s, p) => s + p.y, 0) / q.length }, far = p => Math.hypot(p.x - c.x, p.y - c.y);
    return { ...q.reduce((m, p) => far(p) < far(m) ? p : m), hit: !!on.length };
  };
  window.__down = p => window.__game.scene.onDown({ x: p.x, y: p.y, id: 1 });
  window.__up = p => window.__game.scene.onUp({ x: p.x, y: p.y, id: 1 });
  // gentle strokes to and fro, following the dog, for some seconds (or until stop() holds) -> the seconds it took
  window.__rub = (secs, regions, stop) => {
    let q = __spot(...regions), n = 0, g = window.__game;
    __until(() => { if (stop && stop()) return true; if (n % 15 === 14) q = __spot(...regions); n++; g.scene.onMove({ x: q.x + Math.sin(n * 0.35) * 22, y: q.y + 3 * Math.cos(n * 0.35), id: 1 }); return false; }, secs);
    window.__last = q; return +(n / 30).toFixed(1);
  };
};
const LAB = { name: 'Otis', breed: 'lab', ageMonths: 30 }, PUP = { name: 'Pip', breed: 'corgi', ageMonths: 3 };
async function open(dog) {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true }), errors = [];
  page.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text())); page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(`(${clock.toString().replace('SEED', Number(args.seed || 7))})()`);
  await page.goto(`http://localhost:${server.address().port}/index.html?demo=basic&scene=home`); await page.waitForFunction(() => window.__game && window.__game.scene, null, { polling: 100 });
  await page.evaluate(async dog => {
    const { makeDog } = await import('./js/state.js'), g = window.__game, s = g.state; window.brain_ = await import('./js/home/brain.js');
    s.dogs = [makeDog({ ...dog, bond: 60, personality: { energy: 0.7, cuddly: 0.6, smart: 0.6, shy: 0.2 } }, g.now())];
    Object.assign(s.dogs[0].needs, { hunger: 90, thirst: 90, fun: 60, energy: 90, clean: 90 });
    s.activeDogId = s.dogs[0].id; s.home.poops = []; s.home.food = null; s.home.water = 100; Object.assign(s.inventory, { ball: 1, brush: 1 }); g.go('home'); __go(1);
    const a = g.scene.list[0]; a.brain = () => null; a.release(); a.x = 0.3; a.z = 0.3; __go(1.5); // (it has no ideas of its own until a check gives it one)
  }, dog);
  return { ev: (f, a) => page.evaluate(f, a), async done(what) { ok(!errors.length, `${what}: no console errors`, errors.slice(0, 2)); await page.close(); } };
}

const parts = {
  // a finger straight on the tummy of a dog that nobody has petted yet
  async tummy(dog) {
    const p = await open(dog), r = await p.ev(() => {
      __watch(); __down(__spot('belly', 'body')); __go(3); __rub(1.5, ['belly', 'body']); __up(__last); __go(1.5); return __got();
    });
    ok(r.tilt < 35, `${dog.name}, first touch on the tummy: stays the right way up`, r); await p.done(dog.name + ', tummy');
  },
  // petted for a good while: it asks for a belly rub, slowly, stays there as long as you rub, and gets up again
  async earned(dog) {
    const p = await open(dog), r = await p.ev(() => {
      const h = window.__game.scene, a = h.list[0], out = {};
      __down(__spot('back', 'body')); __until(() => h.pet.active, 6); __go(0.5); __watch();
      out.asksAfter = __rub(20, ['back', 'body', 'chest'], () => h.pet.rolled); __until(() => __log.up120 != null, 6);
      out.rollTakes = __log.up120 && +(__log.up120 - __log.up20).toFixed(2); __go(1);
      __rub(5, ['belly', 'body']); out.stillOver = Math.round(__tilt(a));
      __up(__last); __go(1); out.waitsForMore = Math.round(__tilt(a)); __down(__spot('belly', 'body')); __rub(4, ['belly', 'body']); out.secondRub = Math.round(__tilt(a));
      __up(__last); __go(7); out.after = Math.round(__tilt(a)); return { ...out, ...__got() };
    });
    ok(r.asksAfter >= 3.5 && r.asksAfter < 15, `${dog.name}, asks for a belly rub after a good while`, r.asksAfter); ok(r.rollTakes >= 0.9, `${dog.name}, rolls over slowly`, r.rollTakes);
    ok(r.stillOver > 100 && r.waitsForMore > 100 && r.secondRub > 100 && r.after < 35, `${dog.name}, stays over while you rub, then gets up`, r); ok(r.slid < 0.05, `${dog.name}, never slides on its back`, r.slid); await p.done(dog.name + ', earned');
  },
  // thirsty, hungry, tired, after a toy, or off to a corner, and you stroke its tummy on the way
  async goals(dog) {
    for (const goal of ['drink', 'eat', 'nap', 'toy']) {
      const p = await open(dog), r = await p.ev(goal => {
        const g = window.__game, h = g.scene, a = h.list[0], n = a.dog.needs, B = brain_, w = h.makeWorld(), out = {};
        a.x = goal === 'drink' || goal === 'eat' ? -a.x : 0; a.z = 0.9; __go(0.5);
        const want = { drink: () => n.thirst, eat: () => n.hunger, nap: () => a.pose === 'sleep' ? 1 : 0, toy: () => a.carry ? 1 : 0 }[goal];
        if (goal === 'drink') { n.thirst = 40; B.goDrink(a, w); } else if (goal === 'eat') { n.hunger = 40; g.state.home.food = { item: 'kibble', amount: 60, happy: 0 }; B.goEat(a, w); }
        else if (goal === 'nap') { n.energy = 20; B.goNap(a, w); }
        else { const m = Math.random; for (let i = 0; i < 400 && !(a.tasks[0] && a.tasks[0].type === 'goto' && a.tasks[1] && a.tasks[1].pose === 'dig'); i++) { a.idleFor = 9; a.tasks = B.homeBrain(a, { ...w, toys: ['ball'] }) || []; } Math.random = m; }
        __go(0.4); const before = want(); out.walking = a.moving;
        __watch(); __down(__spot('belly', 'body')); __go(0.4); const x = a.x, z = a.z; __rub(9, ['belly', 'body', 'back']); out.movedWhilePetted = +Math.hypot(a.x - x, a.z - z).toFixed(2); out.tiltPetted = Math.round(__log.tilt);
        const had = want(); __up(__last); out.goesOnAfter = __until(() => a.moving, 4); out.gotIt = __until(() => want() > Math.max(before, had), 20); return { ...out, ...__got() };
      }, goal);
      ok(r.walking && r.tiltPetted < 35 && r.tilt < 35 && r.movedWhilePetted < 0.05, `${dog.name}, petted on the way to ${goal}: stands still, the right way up`, r);
      ok(r.goesOnAfter != null && r.goesOnAfter > 0.4 && r.gotIt != null, `${dog.name}, ... and then goes on to ${goal}`, { after: r.goesOnAfter, got: r.gotIt }); await p.done(`${dog.name}, ${goal}`);
    }
  },
  // belly up when you call it away: it gets up before it walks
  async away(dog) {
    const p = await open(dog), r = await p.ev(() => {
      const h = window.__game.scene, a = h.list[0]; __down(__spot('back', 'body')); __until(() => h.pet.active, 6); __rub(20, ['back', 'body', 'chest'], () => h.pet.rolled); __until(() => __tilt(a) > 120, 6); __go(1); __up(__last);
      __watch(); a.dog.needs.thirst = 40; brain_.goDrink(a, h.makeWorld()); const drinks = __until(() => a.pose === 'drink' && a.dog.needs.thirst > 45, 15); return { drinks, rolled: h.pet.rolled, ...__got() };
    });
    ok(r.drinks != null && r.slid < 0.05 && !r.rolled, `${dog.name}, called away while belly up: on its feet first`, r); await p.done(dog.name + ', away');
  },
  // brushing ends belly up: the brush only starts once it lies there
  async brush(dog) {
    const p = await open(dog), r = await p.ev(() => {
      const h = window.__game.scene, a = h.list[0]; h.setMode('brush'); const c = h.ctrl; __until(() => c.ready(), 12); c.si = 1; c.nextStage(); __watch();
      const ready = __until(() => c.ready(), 10); return { ready, over: Math.round(__tilt(a)), rollTakes: __log.up120 && +(__log.up120 - __log.up20).toFixed(2) };
    });
    ok(r.ready != null && r.over > 100 && r.rollTakes >= 0.9, `${dog.name}, rolls over slowly for the brush`, r); await p.done(dog.name + ', brush');
  },
};
await Promise.all([LAB, PUP].map(async dog => { for (const k of args.part ? [args.part] : Object.keys(parts)) try { await parts[k](dog); } catch (e) { ok(false, `${dog.name}, ${k}`, String(e).slice(0, 300)); } }));
await browser.close(); server.close(); console.log(bad ? `\n${bad} problem(s)` : '\nall good'); process.exit(bad ? 1 : 0);
