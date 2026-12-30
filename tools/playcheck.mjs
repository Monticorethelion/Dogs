// Toy checks on a stepped clock: a dog with a toy in its mouth is interrupted by the buttons and taps a player uses. The
// toy must be free again at once and the dog must do what it was asked. Exits 1 if something is broken.
// Usage: node tools/playcheck.mjs [--root path/to/repo] [--part fetch|own|other|invite] [--seed 7]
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
let bad = 0; const ok = (good, what) => { if (!good) bad++; console.log((good ? 'ok    ' : 'FAIL  ') + what); };

// The page's clock only moves when we step it, and random numbers are seeded, so runs repeat.
const clock = () => {
  let t = 0, cb = null, seed = SEED; const t0 = Date.now();
  performance.now = () => t; Date.now = () => t0 + t; window.requestAnimationFrame = f => { cb = f; return 1; };
  Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  window.__frame = () => { t += 50; const f = cb; cb = null; if (f) f(t); };
  // until(f, max): play on until f() holds, -> the seconds that took, or null (nothing is drawn meanwhile: that is the slow part)
  window.__until = (f, max) => {
    const g = window.__game, r = g.gfx.renderer, d = r.render, s = g.scene, d2 = s.draw; r.render = () => {}; s.draw = () => {};
    let n = 0; while (!f() && n < max * 20) { __frame(); n++; } r.render = d; s.draw = d2; return f() ? n / 20 : null;
  };
  window.__go = secs => { __until(() => false, secs); };
  window.__press = id => { __frame(); __frame(); if (!window.__game.debug.pressButton(id)) throw new Error('no button ' + id); __frame(); };
  // flick the toy up the screen from where it is now
  window.__flick = () => { const q = window.__game.scene.ctrl.screen(); window.__game.debug.drag([0, 1, 2, 3, 4, 5].map(i => [q.x + i * 12, q.y - i * 45])); };
  // a tap on open floor, away from the dogs and from the toy
  window.__tapFloor = () => {
    const g = window.__game, h = g.scene;
    for (const [x, y] of [[100, 700], [440, 700], [270, 850], [80, 500], [460, 500], [270, 400]]) {
      const p = g.gfx.groundPoint({ x, y }); if (h.pickDog({ x, y }) || !p || Math.abs(p.x) > 1.9 || Math.abs(p.z) > 1.8) continue;
      g.debug.tap(x, y); return;
    }
    throw new Error('no open floor on screen');
  };
};
const DOGS = [{ name: 'Otis', breed: 'lab', ageMonths: 30 }, { name: 'Pip', breed: 'corgi', ageMonths: 20 }];
async function open(dogs, inv) {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true }), errors = [];
  page.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text())); page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(`(${clock.toString().replace('SEED', Number(args.seed || 7))})()`);
  await page.goto(`http://localhost:${server.address().port}/index.html?demo=basic&scene=home`); await page.waitForFunction(() => window.__game && window.__game.scene, null, { polling: 100 });
  await page.evaluate(async ([dogs, inv]) => {
    const { makeDog } = await import('./js/state.js'), g = window.__game, s = g.state;
    s.dogs = dogs.map(d => makeDog({ ...d, bond: 60, personality: { energy: 0.7, cuddly: 0.6, smart: 0.6, shy: 0.2 } }, g.now()));
    for (const d of s.dogs) Object.assign(d.needs, { hunger: 60, thirst: 90, fun: 60, energy: 90, clean: 90 });
    s.activeDogId = s.dogs[0].id; s.home.poops = []; s.home.food = null; Object.assign(s.inventory, { ball: 0, disc: 0, squeaky: 0, rope: 0 }, inv); g.go('home'); __go(2);
  }, [dogs, inv]);
  return { ev: (f, a) => page.evaluate(f, a), async done(what) { ok(!errors.length, `${what}: no console errors ${errors.slice(0, 2).join(' | ')}`); await page.close(); } };
}

const parts = {
  // you throw the ball and do something else while the dog brings it back
  async fetch() {
    await Promise.all(['nothing', 'floor', 'portrait'].map(async how => {
      const p = await open(DOGS, { ball: 1 });
      const r = await p.ev(how => {
        const g = window.__game, h = g.scene;
        __press('act_play'); __press('toy_ball'); __go(2); __flick();
        if (__until(() => h.ctrl.state === 'carried' && h.near, 30) == null) return { failed: 'no dog fetched the ball' };
        __go(0.3); const a = h.ctrl.carrier, at = [a.x, a.z], out = { by: a.dog.name };
        if (how === 'nothing') {
          out.offered = __until(() => h.ctrl.offering, 15); const m = h.ctrl.mouthScreen(a); g.debug.tap(m.x, m.y);
          __frame(); out.free = h.ctrl.state === 'hand' ? 0 : null;
        } else {
          if (how === 'floor') __tapFloor(); else __press('dog_' + g.state.dogs.findIndex(d => d !== a.dog));
          out.free = __until(() => h.ctrl.state === 'ground' || h.ctrl.state === 'hand', 60);
          __go(0.6); out.toyFromDog = +Math.hypot(h.ctrl.pos.x - at[0], h.ctrl.pos.z - at[1]).toFixed(2);
          if (how === 'floor') { out.came = __until(() => !a.isDoing('come'), 12); out.lies = h.ctrl.state; }
          const q = h.ctrl.screen(); out.onScreen = q.x > 0 && q.x < 540 && q.y > 100 && q.y < g.H - 100;
        }
        out.mouth = a.carry; __flick(); __frame(); out.thrownAgain = h.ctrl.state === 'air';
        out.backAgain = __until(() => h.ctrl.offering, 40);
        return out;
      }, how);
      const s = JSON.stringify(r);
      if (how === 'nothing') ok(r.offered != null && r.free === 0 && r.mouth == null && r.thrownAgain, `fetch, left alone: brings the ball, you take it and throw again ${s}`);
      else ok(r.free != null && r.free <= 0.5 && r.mouth == null && r.toyFromDog < 1 && r.onScreen && r.thrownAgain && r.backAgain != null && (how !== 'floor' || r.came != null && r.lies === 'ground'),
        `fetch, ${how} tapped: the ball is put down at once and can be thrown again ${s}`);
      await p.done('fetch, ' + how);
    }));
  },
  // the dog has taken a toy from the basket by itself, and you ask it for something
  async own() {
    await Promise.all(['nothing', 'call', 'feed', 'cuddle'].map(async how => {
      const p = await open(DOGS.slice(0, 1), { squeaky: 1, kibble: 3 });
      const r = await p.ev(how => {
        const h = window.__game.scene, a = h.list[0], n = a.dog.needs, out = {};
        if (__until(() => { n.fun = 60; n.energy = 90; n.hunger = 60; n.thirst = 90; return a.carry && a.moving; }, 900) == null) return { failed: 'the dog never took a toy' };
        if (how === 'nothing') { out.playedFor = __until(() => !a.carry, 30); return out; }
        __press('act_' + how); if (how === 'feed') __press('food_kibble');
        out.did = __until(() => how === 'call' ? a.isDoing('come') && a.pose === 'sit' : how === 'feed' ? a.pose === 'eat' : h.isNear(a), 15);
        out.mouth = a.carry; __frame(); out.inBasket = h.room.toysKey === 'squeaky';
        if (how === 'cuddle') out.closeUpEnds = __until(() => !h.near, 60);
        return out;
      }, how);
      const s = JSON.stringify(r);
      if (how === 'nothing') ok(r.playedFor > 1, `own toy, left alone: plays with it, then puts it away ${s}`);
      else ok(r.did != null && r.mouth == null && r.inBasket && (how !== 'cuddle' || r.closeUpEnds != null), `own toy, ${how}: does it without the toy in its mouth ${s}`);
      await p.done('own toy, ' + how);
    }));
  },
  // you pick another dog while one is playing or being groomed, then press Done: the first dog must get on with its life,
  // and a finished grooming is cheered by the dog that was groomed
  async other() {
    await Promise.all(['tug', 'brush'].map(async how => {
      const p = await open(DOGS, { rope: 1, brush: 1 });
      const r = await p.ev(how => {
        const h = window.__game.scene, [a, b] = h.list, out = {};
        if (how === 'tug') { __press('act_play'); __press('toy_rope'); } else __press('act_brush');
        if (__until(() => h.ctrl.ready(), 20) == null) return { failed: 'the dog never got ready' };
        __go(1); __press('dog_1'); out.picked = h.activeDog().name; __go(1);
        if (how === 'brush') { const s = []; h.fx.text3 = (at, t) => s.push([t, Math.hypot(at.x - a.x, at.z - a.z) < Math.hypot(at.x - b.x, at.z - b.z) ? a.dog.name : b.dog.name]); h.ctrl.progress = 1; h.ctrl.done = true; __press('done'); __go(4); out.cheers = s; return out; }
        __press('done'); out.pose = a.pose; out.free = __until(() => !a.isDoing('tug') && a.pose !== 'bow', 60); out.upright = __until(() => Math.abs(a.lean) < 0.01, 5) != null; out.moves = __until(() => a.moving, 60);
        return out;
      }, how);
      const s = JSON.stringify(r);
      if (how === 'tug') ok(r.picked === 'Pip' && r.free != null && r.free <= 1 && r.upright && r.moves != null, `tug, another dog picked, Done: the first dog stops tugging at once ${s}`);
      else ok(r.picked === 'Pip' && r.cheers && r.cheers.some(c => c[0] === 'Silky soft!' && c[1] === 'Otis') && !r.cheers.some(c => c[1] === 'Pip'), `brush, another dog picked, Done: the brushed dog is the one that cheers ${s}`);
      await p.done(how + ', another dog picked');
    }));
  },
  // the other dog is restless and thinks of something new all the time: the dog that is busy with you, or hiding, is not talked into a game
  async invite() {
    const p = await open(DOGS, { ball: 1, rope: 1, kibble: 3, brush: 1, shampoo: 3 });
    for (const how of ['fetch', 'call', 'floor', 'finger', 'trick', 'feed', 'water', 'brush', 'bath', 'tug', 'hide']) {
      const r = await p.ev(async how => {
        const g = window.__game, s = g.state; for (const d of s.dogs) Object.assign(d.needs, { hunger: 60, thirst: 60, fun: 60, energy: 90, clean: 50 }); s.home.food = null; s.home.water = 0; s.activeDogId = s.dogs[0].id; g.go('home'); __go(2);
        const h = g.scene, [a, o] = h.list, tag = { fetch: 'fetch', call: 'come', floor: 'come', finger: 'follow', trick: 'trick', feed: 'eat', water: 'drink', brush: 'groom', bath: 'bath', tug: 'tug', hide: 'hide' }[how], out = { asked: false, calledOff: false, thoughts: 0 }; let n = 0;
        a.release(); a.x = 0.9; a.z = -1.1; h.overview(); __go(0.5);
        if (how === 'fetch') { __press('act_play'); __press('toy_ball'); __go(2); __flick(); } else if (how === 'floor') __tapFloor(); else if (how === 'feed') { __press('act_feed'); __press('food_kibble'); } else if (how === 'tug') { __press('act_play'); __press('toy_rope'); }
        else if (how === 'hide') { a.dog.hiding = { at: g.now(), coax: 0 }; __go(6); } else if (how === 'finger') h.onDown({ x: 100, y: 700, id: 1 }); else if (how === 'trick') await h.castTrick([0, 1, 2, 3, 4, 5].map(i => ({ x: 200 + i * 25, y: 500 }))); else __press('act_' + how);
        if (['brush', 'bath', 'tug'].includes(how)) { __go(0.5); __press('dog_1'); } // you pick another dog meanwhile
        out.done = __until(() => {
          const busy = a.isDoing(tag) || a.isDoing('near'); out.asked ||= busy;
          if (o.busy()) out.thoughts++; o.release(); o.idleFor = 9; o.dog.needs.energy = 90;
          __frame(); if (busy && a.isDoing('play')) out.calledOff = true;
          return out.calledOff || (how === 'fetch' ? h.ctrl.offering : ['brush', 'bath', 'tug', 'hide'].includes(how) ? n++ > 160 : how === 'finger' ? out.asked && n++ > 60 : out.asked && !a.isDoing(tag) && !a.isDoing('near'));
        }, 40);
        if (how === 'fetch') out.ball = h.ctrl.state; if (how === 'finger') h.onUp({ x: 100, y: 700, id: 1 }); return out;
      }, how);
      ok(r.asked && !r.calledOff && r.done != null, `invite, ${how}: the dog is not called off ${JSON.stringify(r)}`);
    }
    await p.done('invite');
  },
};
for (const k of args.part ? [args.part] : Object.keys(parts)) { try { await parts[k](); } catch (e) { ok(false, `${k}: ${e.message.split('\n')[0]}`); } }
await browser.close(); server.close();
console.log(bad ? `${bad} FAILED` : 'ALL GOOD'); process.exit(bad ? 1 : 0);
