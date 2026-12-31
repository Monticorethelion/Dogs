// Home room checks: runs the real home scene on a stepped clock (no waiting for frames) and reports how the room
// works for one puppy and for three big dogs. Exits 1 if something is broken.
// Usage: node tools/roomcheck.mjs [--root path/to/repo] [--mins 4] [--seed 7] [--shots /tmp/dir]
//        [--part feed|header|bowls|menu|life|care|corners|passing]
//   --root lets you measure another checkout (e.g. the old room) with the same checks; --shots saves key moments.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') && a.push([v.slice(2), arr[i + 1]]), a), []));
const repo = path.resolve(args.root || fileURLToPath(new URL('..', import.meta.url))), root = path.join(repo, 'game');
const mins = Number(args.mins || 4), shots = args.shots;
if (shots) fs.mkdirSync(shots, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]), f = path.join(root, u === '/' ? 'index.html' : u);
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const url = `http://localhost:${server.address().port}/index.html?demo=basic&scene=home`;
const browser = await chromium.launch();

// The page's clock only moves when we step it, and random numbers are seeded, so runs repeat.
const clock = () => {
  let t = 0, cb = null, seed = SEED; const t0 = Date.now();
  performance.now = () => t; Date.now = () => t0 + t;
  Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  window.requestAnimationFrame = f => { cb = f; return 1; };
  window.__step = (secs, each) => {
    const g = window.__game, r = g.gfx.renderer, draw = r.render, d2 = g.scene.draw; r.render = () => {}; g.scene.draw = () => {};
    let out; for (let n = Math.ceil(secs / 0.05); n > 0 && !out; n--) { t += 50; const f = cb; cb = null; if (f) f(t); out = each && each(); }
    r.render = draw; g.scene.draw = d2; return out;
  };
  window.__frame = () => { t += 50; const f = cb; cb = null; if (f) f(t); };
};
// How deep a dog's real body (its picking proxies, each a stretched sphere) reaches into furniture or walls, in metres.
const probe = () => {
  const g = window.__game;
  window.__deep = a => {
    let worst = 0, what = null; const tag = a.cur && a.cur.tag;
    a.holder.updateWorldMatrix(true, true);
    for (const m of a.d3.hitMeshes) {
      if (m.userData.kind === 'tail') continue; // a wagging tail may brush things
      const e = m.matrixWorld.elements, x = e[12], y = e[13], z = e[14], up = Math.hypot(e[1], e[5], e[9]);
      const reach = (nx, nz) => Math.hypot(e[0] * nx + e[2] * nz, e[4] * nx + e[6] * nz, e[8] * nx + e[10] * nz);
      for (const f of L.furniture()) {
        if (f.h < 0.12 || y - up > f.h) continue; // bowls are stepped over; above it is not in it
        if ((tag === 'nap' && f.k === 'bed') || (a.dog.hiding && f.k === 'table')) continue; // meant to be inside
        const dx = f.x - x, dz = f.z - z, d = Math.hypot(dx, dz) || 1e-6, deep = f.solid ?? f.r, p = Math.min(deep, reach(dx / d, dz / d) + deep - d);
        if (p > worst) { worst = p; what = f.k; }
      }
      const w = Math.max(Math.abs(x) + reach(1, 0) - L.HX, Math.abs(z) + reach(0, 1) - L.HZ);
      if (w > worst) { worst = w; what = 'wall'; }
    }
    return { worst, what, tag: tag || (a.cur ? a.cur.type : 'idle') };
  };
};
const PACKS = {
  puppy: [{ name: 'Pip', breed: 'corgi', ageMonths: 2 }],
  big3: [{ name: 'Otis', breed: 'lab', ageMonths: 30 }, { name: 'Kai', breed: 'husky', ageMonths: 40 }, { name: 'Shep', breed: 'collie', ageMonths: 36 }],
};
let bad = 0;
async function open(pack) {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true });
  const errors = []; page.on('console', m => m.type() === 'error' && errors.push(m.text())); page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(`(${clock.toString().replace('SEED', Number(args.seed || 7))})()`); await page.goto(url); await page.waitForFunction(() => window.__game && window.__game.scene, null, { polling: 100 });
  await page.evaluate(async pack => {
    const { makeDog } = await import('./js/state.js'), g = window.__game;
    window.L = await import('./js/room3d/layout.js'); window.B = await import('./js/home/brain.js');
    g.state.dogs = pack.map(d => makeDog({ ...d, bond: 60, personality: { energy: 0.7, cuddly: 0.6, smart: 0.6, shy: 0.2 } }, g.now()));
    g.state.activeDogId = g.state.dogs[0].id; g.state.home.poops = []; g.go('home'); window.__step(1);
  }, pack);
  await page.evaluate(probe);
  return { page, errors };
}
async function shot(page, name) { if (!shots) return; await page.evaluate(() => window.__frame()); await page.screenshot({ path: path.join(shots, name + '.png') }); }
function report(pack, name, value, ok = true) { if (!ok) bad++; console.log(`${ok ? '  ok ' : ' BAD '} ${pack.padEnd(6)} ${name.padEnd(30)} ${typeof value === 'string' ? value : JSON.stringify(value)}`); }

// everyday life: how crowded is it, does anything end up inside something solid, do walks finish?
async function life(id) {
  const { page, errors } = await open(PACKS[id]);
  const r = await page.evaluate(mins => {
    const h = window.__game.scene; h.overview(); const S = { n: 0, close: 0, overlap: 0, near: 0, inFurniture: {}, outside: 0, gaveUp: 0, stuck: [], hidden: 0, frames: 0, clip: 0, deepest: 0, by: {} }, seen = new Set();
    window.__step(mins * 60, () => {
      S.n++;
      for (const d of h.list) { d.dog.needs.hunger = Math.max(40, d.dog.needs.hunger); d.dog.needs.thirst = Math.max(40, d.dog.needs.thirst); }
      if (h.focusK.kind === 'overview' && h.list.some(a => { const q = window.__game.gfx.toLogical(a.chest()); return q.x < 0 || q.x > 540; })) S.hidden++;
      for (const a of h.list) {
        const c = a.cur; if (c && c.type === 'goto' && c.age > (c.giveUp || 12) - 0.06 && !seen.has(c)) { seen.add(c); S.gaveUp++; S.stuck.push({ dog: a.dog.name, tag: c.tag, at: [+a.x.toFixed(2), +a.z.toFixed(2)], to: [+c.x.toFixed(2), +c.z.toFixed(2)] }); }
        if (Math.abs(a.x) > L.HX || Math.abs(a.z) > L.HZ) S.outside++;
        if (!a.noFloorClamp && !a.isDoing('nap')) for (const f of L.furniture()) if (f.h > 0.1 && Math.hypot(a.x - f.x, a.z - f.z) < f.r) S.inFurniture[f.k] = (S.inFurniture[f.k] || 0) + 1;
      }
      if (S.n % 4 === 0) for (const a of h.list) {
        const p = window.__deep(a); S.frames++; S.deepest = Math.max(S.deepest, p.worst);
        if (p.worst > 0.03) { S.clip++; const k = p.what + '/' + p.tag; S.by[k] = (S.by[k] || 0) + 1; }
      }
      const l = h.list; if (l.length < 2) return;
      let m = 9; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const d = Math.hypot(l[i].x - l[j].x, l[i].z - l[j].z), need = l[i].rad + l[j].rad; m = Math.min(m, d); if (d < need + 0.15) S.close++; if (d < need * 0.9) S.overlap++; }
      S.near += m;
    });
    const w = L.ROOM.walk;
    return { floor: +(L.HX * L.HZ * 4).toFixed(1), dogLen: +Math.max(...h.list.map(a => a.len)).toFixed(2), walkable: +((w.x1 - w.x0) * (w.z1 - w.z0)).toFixed(1), closestPairAvg: +(S.near / S.n).toFixed(2), shoulderToShoulderPct: +(S.close / S.n * 100).toFixed(1), dogOffScreenPct: +(S.hidden / S.n * 100).toFixed(1), overlapPct: +(S.overlap / S.n * 100).toFixed(1), outside: S.outside, gaveUp: S.gaveUp, stuck: S.stuck, inFurniture: S.inFurniture, body: { clipPct: +(S.clip / S.frames * 100).toFixed(1), deepestCm: Math.round(S.deepest * 100), by: Object.fromEntries(Object.entries(S.by).sort((a, b) => b[1] - a[1]).slice(0, 12)) } };
  }, mins);
  const { outside, gaveUp, stuck, inFurniture, body, ...info } = r;
  report(id, 'room and crowding', info);
  report(id, 'dogs outside the walls (frames)', outside, !outside); report(id, 'walks given up', gaveUp ? stuck : 0, gaveUp <= 2);
  report(id, 'standing in furniture (frames)', inFurniture, !Object.keys(inFurniture).length); report(id, 'body through solid things', body, body.clipPct < 3 && body.deepestCm < 20);
  await shot(page, id + '_life');
  report(id, 'console errors', errors, !errors.length); await page.close();
}
// everything the player can start, from the far corner of the room
async function care(id) {
  const { page, errors } = await open(PACKS[id]);
  const far = () => page.evaluate(() => { const g = window.__game, h = g.scene, a = h.activeActor(), w = L.ROOM.walk; h.setMode('room'); h.overview(); h.list.forEach(o => { o.release(); o.dog.needs.energy = 90; o.dog.needs.hunger = 30; o.dog.needs.thirst = 30; o.dog.needs.clean = 40; }); a.x = w.x1 - 0.1; a.z = w.z1 - 0.15; });
  for (const kind of ['food', 'water']) {
    await far();
    const r = await page.evaluate(kind => {
      const g = window.__game, h = g.scene, a = h.activeActor(), b = L.ROOM[kind], tag = kind === 'food' ? 'eat' : 'drink'; let t = 0;
      g.state.home.food = { item: 'kibble', amount: 100, happy: 0 }; g.state.home.water = 100;
      (kind === 'food' ? B.goEat : B.goDrink)(a, h.makeWorld(), { fromPlayer: true }); h.setFocus('meal', a);
      const hit = window.__step(30, () => { t += 0.05; return a.pose === tag; }); window.__step(1.2); // (its head is down by then)
      const v = a.mouth(); return { reached: !!hit, secs: +t.toFixed(1), muzzleFromBowl: +Math.hypot(v.x - b.x, v.z - b.z).toFixed(2) };
    }, kind);
    await shot(page, `${id}_${kind}`);
    report(id, kind + ' bowl', r, r.reached && r.muzzleFromBowl < 0.15);
  }
  for (const mode of ['tug', 'brush', 'bath']) {
    await far();
    const r = await page.evaluate(mode => {
      const h = window.__game.scene, a = h.activeActor(); let t = 0; h.setMode(mode);
      const tag = { tug: 'tug', brush: 'groom', bath: 'bath' }[mode];
      const hit = window.__step(20, () => { t += 0.05; return a.isDoing(tag) && a.cur && a.cur.type === 'pose' && a.cur.dur === Infinity; });
      window.__step(1.5); const w = L.ROOM.walk; return { started: !!hit, secs: +t.toFixed(1), at: [+a.x.toFixed(2), +a.z.toFixed(2)], onFloor: a.x > w.x0 && a.x < w.x1 && a.z > w.z0 && a.z < w.z1 };
    }, mode);
    await shot(page, `${id}_${mode}`); report(id, mode, r, r.started && r.onFloor);
  }
  for (const [power, side] of [[0.3, 0], [1, 0], [0.8, 0.8]]) {
    await far();
    const r = await page.evaluate(([power, side]) => {
      const h = window.__game.scene; h.setMode('throw', 'ball'); window.__step(1.5); h.debugThrow(power, side); const c = h.ctrl, z0 = c.pos.z, x0 = c.pos.x; let far = 0, t = 0, caught = 0;
      const back = window.__step(35, () => { t += 0.05; if (c.state === 'air' || c.state === 'ground') far = Math.max(far, Math.hypot(c.pos.x - x0, c.pos.z - z0)); else if (!caught) caught = t; return !!c.offering; });
      return { flew: +far.toFixed(2), caught: +caught.toFixed(1), broughtBack: !!back, secs: +t.toFixed(1) };
    }, [power, side]);
    if (power === 1) await shot(page, id + '_fetch');
    report(id, `fetch power ${power} side ${side}`, r, r.broughtBack);
  }
  await far();
  const nap = await page.evaluate(() => { // everyone naps: each on its own spot, nobody through a wall
    const h = window.__game.scene; h.list.forEach(a => { a.dog.needs.energy = 5; B.goNap(a, h.makeWorld()); });
    window.__step(25, () => h.list.every(a => a.pose === 'sleep')); window.__step(1);
    return h.list.map(a => ({ pose: a.pose, x: +a.x.toFixed(2), z: +a.z.toFixed(2), wall: +Math.min(L.HX - Math.abs(a.x), L.HZ - Math.abs(a.z)).toFixed(2), inCm: Math.round(window.__deep(a).worst * 100), what: window.__deep(a).what }));
  });
  await page.evaluate(() => { const h = window.__game.scene; h.overview(); window.__step(1.5); }); await shot(page, id + '_nap');
  report(id, 'naps', nap, nap.every(n => n.pose === 'sleep'));
  const hide = await page.evaluate(() => {
    const h = window.__game.scene, g = window.__game; g.state.home.food = { item: null, amount: 0, happy: 0 }; g.state.home.water = 0; h.list.forEach(a => { a.release(); a.noFloorClamp = false; a.baseT = 0; a.dog.needs.energy = 90; a.dog.hiding = { at: g.now(), coax: 0 }; a.dog.needs.hunger = a.dog.needs.thirst = 5; });
    window.__step(40); return h.list.map(a => { const s = B.hideSpot(a, h.list); const p = window.__deep(a); return { id: s.id, off: +Math.hypot(a.x - s.x, a.z - s.z).toFixed(2), at: [+a.x.toFixed(2), +a.z.toFixed(2)], want: [+s.x.toFixed(2), +s.z.toFixed(2)], doing: a.cur && a.cur.type, inCm: Math.round(p.worst * 100), what: p.what }; });
  });
  await shot(page, id + '_hide'); report(id, 'hiding places', hide, hide.every(x => x.off < 0.4) && new Set(hide.map(x => x.id)).size === hide.length);
  const old = await page.evaluate(() => { // messes saved before the furniture moved must never end up under it
    const g = window.__game, R = L.ROOM; g.state.dogs.forEach(d => { d.hiding = null; });
    g.state.home.poops = [R.table, R.plant, R.bed].map(p => ({ x: p.x, z: p.z, w: 1, at: g.now(), seed: 0.4 })); g.go('home'); window.__step(0.5);
    return g.state.home.poops.map(q => +Math.min(...L.furniture().map(f => Math.hypot(q.x - f.x, q.z - f.z) - f.r)).toFixed(2));
  });
  report(id, 'saved messes clear of furniture', old, old.every(d => d > 0));
  report(id, 'console errors', errors, !errors.length); await page.close();
}
// a ball that rolls into an awkward corner, with everybody chasing: caught without diving through things or being yanked about
async function corners(id) {
  const { page, errors } = await open(PACKS[id]);
  for (const [name, x, z] of [['behind the basket', 2.15, -2], ['plant and basket gap', 1.5, -1.95], ['beside the bed', -1.05, -1.95], ['lamp corner', -1.9, -1.05], ['behind the table', 2.2, 1.1], ['front corner', -2.1, 2]]) {
    const r = await page.evaluate(([x, z]) => {
      const h = window.__game.scene; h.setMode('room'); h.overview(); h.list.forEach((o, i) => { o.release(); o.dog.needs.energy = 90; o.x = -0.6 + i * 0.8; o.z = 0.4; }); window.__step(1);
      h.setMode('throw', 'ball'); window.__step(1); h.debugThrow(0.5, 0); const c = h.ctrl; c.pos.set(x, 0.3, z); c.vel.set(0, 0, 0);
      let t = 0, deep = 0, what = null, yank = 0, was = null, skid = 0, caught = 0;
      const back = window.__step(30, () => {
        t += 0.05; if (!caught && c.state === 'carried') caught = t;
        for (const a of h.list) { const p = window.__deep(a); if (p.worst > deep) { deep = p.worst; what = p.what; } }
        const now = h.list.map(a => [a.x, a.z, a.heading]);
        if (was) now.forEach((n, i) => { const s = Math.abs((n[0] - was[i][0]) * Math.cos(n[2]) - (n[1] - was[i][1]) * Math.sin(n[2])) / 0.05; yank = Math.max(yank, s); if (s > 0.3) skid += 0.05; });
        was = now; return !!c.offering;
      });
      return { caught: +caught.toFixed(1), back: !!back, inCm: Math.round(deep * 100), what, sidewaysMax: +yank.toFixed(2), sidewaysSecs: +skid.toFixed(1) };
    }, [x, z]);
    report(id, 'fetch ' + name, r, r.back && r.inCm < 12);
  }
  report(id, 'console errors', errors, !errors.length); await page.close();
}
// two big dogs walking at each other through a narrow place: they pass without walking through each other or getting stuck
async function passing(id) {
  const { page, errors } = await open(PACKS[id]);
  for (const [name, p, q] of [['open floor', [-1, 0.3], [1, 0.3]], ['by the bed', [-1.7, -0.7], [-0.2, -0.9]], ['by the table', [1.3, -0.7], [1.2, 1.7]], ['by the plant', [0.3, -1.4], [1.7, -1.05]]]) for (const run of [false, true]) {
    const r = await page.evaluate(([p, q, run]) => {
      const h = window.__game.scene, l = h.list; h.setMode('room'); h.overview(); l.forEach(a => { a.release(); a.brain = () => null; a.dog.needs.energy = 90; });
      const put = (a, s, e) => { a.x = s[0]; a.z = s[1]; a.heading = Math.atan2(e[0] - s[0], e[1] - s[1]); a.plan([{ type: 'goto', x: e[0], z: e[1], run, tag: 'test' }]); };
      l[2].x = p[0] < 0 ? 1.4 : -1; l[2].z = 1.6; put(l[0], p, q); put(l[1], q, p);
      let t = 0, into = 0, still = 0, turns = 0; const was = [], sw = [];
      window.__step(12, () => {
        t += 0.05;
        const pts = a => [0.4, 0, -0.34].map(o => [a.x + Math.sin(a.heading) * o * a.len, a.z + Math.cos(a.heading) * o * a.len]);
        for (const u of pts(l[0])) for (const v of pts(l[1])) into = Math.max(into, (l[0].len + l[1].len) * 0.14 - Math.hypot(u[0] - v[0], u[1] - v[1]));
        l.slice(0, 2).forEach((a, i) => { if (was[i]) { if (a.moving && Math.hypot(a.x - was[i][0], a.z - was[i][1]) < 0.004) still += 0.05; const dh = a.heading - was[i][2]; if (Math.abs(dh) > 0.02 && sw[i] * dh < 0) turns++; if (Math.abs(dh) > 0.02) sw[i] = dh; } was[i] = [a.x, a.z, a.heading]; });
        return !l[0].cur && !l[1].cur;
      });
      return { secs: +t.toFixed(1), intoEachOtherCm: Math.round(into * 100), standingStillSecs: +still.toFixed(1), turnFlips: turns };
    }, [p, q, run]);
    report(id, `passing ${name}${run ? ' (run)' : ''}`, r, r.secs < 9 && r.intoEachOtherCm < (run ? 22 : 15)); // a brush at a run is fine;
  }
  report(id, 'console errors', errors, !errors.length); await page.close();
}
// every breed, small and grown, eats and drinks with its mouth over the bowl, whatever it was doing when it was called
async function bowls(breeds) {
  const { page, errors } = await open(PACKS.puppy);
  for (const breed of breeds) for (const age of [2, 30]) {
    const r = await page.evaluate(async ([breed, age]) => {
      const { makeDog } = await import('./js/state.js'), g = window.__game, out = {};
      for (const [kind, was] of [['food', 'just loaded'], ['food', 'sit'], ['water', 'just loaded'], ['water', 'lie']]) {
        const eat = kind === 'food', b = L.ROOM[kind], d = makeDog({ name: 'Pip', breed, ageMonths: age, bond: 60 }, g.now()); Object.assign(d.needs, { hunger: 30, thirst: 30, energy: 90 });
        g.state.dogs = [d]; g.state.activeDogId = d.id; g.state.home.poops = []; g.state.home.food = { item: 'kibble', amount: 100, happy: 0 }; g.state.home.water = 100; g.go('home');
        const h = g.scene, a = h.activeActor(), off = []; if (was !== 'just loaded') { a.hold(was); window.__step(2); }
        (eat ? B.goEat : B.goDrink)(a, h.makeWorld(), { fromPlayer: true });
        window.__step(20, () => { if (a.pose === (eat ? 'eat' : 'drink') && a.cur && a.cur.age > 1.2) { const m = a.mouth(); off.push(Math.hypot(m.x - b.x, m.z - b.z)); } return off.length > 20; });
        out[`${kind}, ${was}`] = off.length ? Math.round(off.sort((p, q) => p - q)[off.length >> 1] * 100) : null;
      }
      return out;
    }, [breed, age]);
    report(breed, `mouth to bowl middle, ${age} mo (cm)`, r, Object.values(r).every(cm => cm != null && cm <= 13)); // (the bowl is 13 cm from middle to rim)
  }
  report(breeds[0], 'console errors', errors, !errors.length); await page.close();
}
// Feed with every food in stock: the close button and all the foods are on the screen, on every kind of phone
async function menu(id) {
  const { page, errors } = await open(PACKS[id]);
  for (const [w, h] of [[360, 640], [412, 915], [884, 1104], [915, 412]]) for (const size of ['normal', 'large']) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForFunction(([w, h]) => innerWidth === w && Math.abs(__game.scale - Math.min(w / 540, h / __game.H)) < 1e-6, [w, h], { polling: 50 });
    const r = await page.evaluate(async size => {
      const g = window.__game, { ITEMS } = await import('./js/data/items.js'), foods = Object.keys(ITEMS).filter(k => ['food', 'treat'].includes(ITEMS[k].kind));
      g.ui.setPref('textSize', size); foods.forEach(k => { g.state.inventory[k] = 3; }); g.scene.menu = null; window.__frame(); window.__frame(); g.debug.pressButton('act_feed'); window.__frame(); window.__frame();
      const b = g.ui.buttons.filter(b => /^food_|^menu_close$/.test(b.id)), low = g.ui.buttons.find(b => b.id === 'act_feed').y;
      return { foods: foods.length, shown: b.length - 1, off: b.filter(b => b.y < 0 || b.y + b.h > low).map(b => b.id), covered: b.filter((b, i, l) => l.some((c, j) => j > i && c.y < b.y + b.h && c.y + c.h > b.y && c.x < b.x + b.w && c.x + c.w > b.x)).map(b => b.id) };
    }, size);
    await shot(page, `${id}_menu_${w}x${h}_${size}`); report(id, `food menu ${w}x${h} ${size}`, r, r.shown === r.foods && !r.off.length && !r.covered.length);
  }
  report(id, 'console errors', errors, !errors.length); await page.close();
}
// a treat or a meal leaves the larder only when a dog really gets it, whatever you do in between, and never pays twice
async function feed(half) { // (two pages share the work)
  const { page, errors } = await open([PACKS.big3[0], { name: 'Pip', breed: 'corgi', ageMonths: 20 }]);
  await page.evaluate(() => { window.__game.gfx.renderer.render = () => {}; }); // (the buttons are enough here: the 3D picture is the slow part)
  const setup = (item, stock) => page.evaluate(([item, stock]) => {
    const g = window.__game, s = g.state; g.ui.closeDialog(); s.home.food = { item: null, amount: 0, happy: 0 }; s.home.water = 0; s.activeDogId = s.dogs[0].id; Object.assign(s.inventory, { treat: 0, feast_tin: 0, kibble: 0, brush: 1, shampoo: 1, [item]: stock });
    s.dogs.forEach(d => Object.assign(d.needs, { hunger: 60, thirst: 95, energy: 90, clean: 40, fun: 60 })); g.go('home'); window.__step(1.5);
    window.__do = id => { window.__frame(); window.__frame(); if (!g.debug.pressButton(id)) throw new Error('no button ' + id); };
    window.__feed = id => { window.__do('act_feed'); window.__do('food_' + id); };
    window.__got = id => ({ used: stock - s.inventory[id], got: Math.round(s.dogs.reduce((n, d) => n + d.needs.hunger - 60, 0) + s.home.food.amount) });
  }, [item, stock]);
  // [what, item, stock, seconds until you do the next thing, that thing, helpings the dogs must get (null: 0 or 1)]
  const cases = [
    ['treat, left alone', 'treat', 3, 0, '', 1], ['the last treat, left alone', 'treat', 1, 0, '', 1],
    ...['act_call', 'act_water', 'act_brush', 'act_bath', 'act_cuddle', 'floor', 'nav_shop', 'dog_1'].map(b => [`treat, ${b} after 1 s`, 'treat', 3, 1, b, null]),
    ...[2, 2.6, 4].map(s => [`treat, act_call after ${s} s`, 'treat', 3, s, 'act_call', s > 3 ? 1 : null]),
    ...[1, 2.5, 6].map(s => [`two treats, ${s} s apart`, 'treat', 3, s, 'again', s > 5 ? 2 : null]), ['the last treat twice', 'treat', 1, 2.5, 'again', 1],
    ['kibble, left alone', 'kibble', 3, 0, '', 1], ['roast tin, left alone', 'feast_tin', 1, 0, '', 1], ['kibble, Shop after 0.3 s', 'kibble', 3, 0.3, 'nav_shop', 0], ['roast tin, Shop after 0.5 s', 'feast_tin', 1, 0.5, 'nav_shop', 0],
    ['roast tin, Shop after 1.2 s', 'feast_tin', 1, 1.2, 'nav_shop', 1], ['kibble, act_call after 0.3 s', 'kibble', 3, 0.3, 'act_call', 1], ['kibble, Android Back after 0.3 s', 'kibble', 3, 0.3, 'back', 1],
  ];
  const fill = { treat: 5, kibble: 35, feast_tin: 80 };
  for (const [what, item, stock, secs, next, want] of cases.filter((c, i) => i % 2 === half)) {
    await setup(item, stock);
    const r = await page.evaluate(([item, secs, next]) => {
      const g = window.__game, h = g.scene; window.__feed(item); window.__step(secs);
      if (next === 'again') { window.__do('act_feed'); window.__frame(); window.__frame(); const b = g.ui.buttons.find(b => b.id === 'food_' + item); if (b) b.onTap(); else h.menu = null; } // (no row: that was the last one)
      else if (next === 'back') window.doggameBack();
      else if (next === 'floor') { window.__frame(); const [x, y] = [[100, 700], [440, 700], [270, 850], [80, 500], [460, 500]].find(([x, y]) => { const q = g.gfx.groundPoint({ x, y }); return !h.pickDog({ x, y }) && q && Math.abs(q.x) < 1.9 && Math.abs(q.z) < 1.8; }); g.debug.tap(x, y); }
      else if (next) window.__do(next);
      window.__step(20, () => !h.treat && !h.pour && !h.list.some(a => a.isDoing('treat'))); window.__step(0.5); return window.__got(item);
    }, [item, secs, next]);
    report('feed', what, r, Math.abs(r.got - r.used * fill[item]) <= 2 && (want == null ? r.used <= (next === 'again' ? 2 : 1) : r.used === want));
  }
  // the app is closed while your hand still holds the treat, or while the bag is over the bowl: after the restart nothing is missing
  for (const [item, secs] of [['treat', 1], ['treat', 6], ['kibble', 0.3], ['kibble', 1.2]].filter((c, i) => i % 2 === half)) {
    await setup(item, 3); await page.evaluate(([item, secs]) => { window.__feed(item); window.__step(secs); window.__game.save(); }, [item, secs]);
    const saved = await page.evaluate(async item => { const { loadState } = await import('./js/state.js'), s = loadState(); return { used: 3 - s.inventory[item], got: Math.round(s.dogs.reduce((n, d) => n + d.needs.hunger - 60, 0) + s.home.food.amount) }; }, item);
    report('feed', `${item}, app closed after ${secs} s`, saved, Math.abs(saved.got - saved.used * fill[item]) <= 2 && saved.used === (secs > 1 ? 1 : 0));
  }
  report('feed', 'console errors', errors, !errors.length); await page.close();
}
// the top of the page: the dog's name, the Family or Foster tag, the age line, the portraits and the coins keep apart, on every kind of phone
async function header() {
  const { page, errors } = await open(PACKS.big3);
  await page.evaluate(() => { // what one frame draws: every word with its box, every filled shape with its box
    const P = __game.ctx, keep = {}, pts = []; let on = null; // (the game's own canvas: portraits are drawn on others)
    const box = (c, x0, y0, x1, y1) => { const m = c.getTransform(), k = __game.pixelRatio; return [(m.a * x0 + m.e) / k, (m.d * y0 + m.f) / k, (m.a * x1 + m.e) / k, (m.d * y1 + m.f) / k]; };
    const wrap = (n, f) => { keep[n] = P[n]; P[n] = function (...a) { if (on) f(this, a); return keep[n].apply(this, a); }; };
    wrap('beginPath', () => { pts.length = 0; }); wrap('moveTo', (c, a) => pts.push([a[0], a[1]])); wrap('lineTo', (c, a) => pts.push([a[0], a[1]])); wrap('arcTo', (c, a) => pts.push([a[0], a[1]], [a[2], a[3]]));
    wrap('arc', (c, a) => pts.push([a[0] - a[2], a[1] - a[2]], [a[0] + a[2], a[1] + a[2]]));
    wrap('fill', c => { if (pts.length) on.shapes.push(box(c, Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1])))); });
    wrap('fillText', (c, [s, x, y, mw]) => { const m = c.measureText(s), k = mw && m.width > mw ? mw / m.width : 1; on.words.push({ s: String(s), squeezed: k, px: parseFloat(c.font.match(/([\d.]+)px/)[1]) * c.getTransform().a / __game.pixelRatio, box: box(c, x - m.actualBoundingBoxLeft * k, y - m.actualBoundingBoxAscent, x + m.actualBoundingBoxRight * k, y + m.actualBoundingBoxDescent) }); });
    window.__draws = () => { on = { words: [], shapes: [] }; const g = __game, r = g.gfx.renderer, d = r.render; r.render = () => {}; __frame(); r.render = d; const o = on; on = null; return o; };
  });
  for (const [w, h] of [[360, 640], [412, 915], [884, 1104], [915, 412]]) for (const size of ['normal', 'large']) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForFunction(([w, h]) => innerWidth === w && Math.abs(__game.scale - Math.min(w / 540, h / __game.H)) < 1e-6, [w, h], { polling: 50 });
    const r = await page.evaluate(size => {
      const g = window.__game, s = g.state, d = s.dogs[0], bad = [], out = { looks: 0, tightestGap: 99, smallestNamePx: 99, narrowestName: 1, smallestAgePx: 99 }; g.ui.setPref('textSize', size); s.activeDogId = d.id; window.__frame();
      const inside = (a, b) => a[0] >= b[0] - 1 && a[1] >= b[1] - 1 && a[2] <= b[2] + 1 && a[3] <= b[3] + 1, area = b => (b[2] - b[0]) * (b[3] - b[1]);
      for (const name of ['Pip', 'Crumpet', 'Butterscotch', 'Marshmallow', 'Wwwwwwwwwwww', 'Mmmmmmmmmmmm']) for (const status of ['foster', 'adopted']) for (const [m, p] of [[85, 5], [12650, 1840], [888888, 88888]]) for (const hiding of [null, { at: g.now(), coax: 0 }]) for (const months of [11, 130]) {
        Object.assign(d, { name, status, hiding, birthAt: g.now() - (months + 0.5) * 24 * 3600e3 }); s.money = m; s.pawPoints = p; const { words, shapes } = window.__draws(), tag = status === 'adopted' ? 'Family' : 'Foster', what = `${name} ${tag} ${m}, ${months} months${hiding ? ', hiding' : ''}`;
        const word = t => words.find(q => q.s === t && q.box[1] < 110), pill = q => shapes.filter(b => inside(q.box, b)).reverse().sort((a, b) => area(a) - area(b))[0]; // (the last one drawn: the first is its shadow)
        const nm = word(name), tg = word(tag), coins = word(g.ui.fmt(m)); if (!nm || !tg || !coins) { bad.push(what + ': not all drawn'); continue; }
        const parts = { name: nm.box, tag: pill(tg), coins: pill(coins) }; if (!parts.tag || area(parts.tag) > 9000) { bad.push(what + ': the tag sticks out of its pill'); continue; }
        const sub = words.filter(q => q.box[1] > 40 && q.box[3] < 118 && q.box[0] < 300 && q !== nm && q !== tg && /[♀♂·]|mo|yr|year|puppy|young|adult|senior|hiding/i.test(q.s)); sub.forEach((q, i) => { out.smallestAgePx = Math.min(out.smallestAgePx, +(q.px * g.scale).toFixed(1)); parts['age line ' + (i + 1)] = q.box; }); if (!sub.length) bad.push(what + ': no age line');
        s.dogs.forEach((_, i) => { const x = 540 - 42 - (s.dogs.length - 1 - i) * 54; parts['portrait ' + (i + 1)] = [x - 24, 58, x + 24, 108]; }); parts['need bars'] = words.find(q => q.s === 'Food').box.with(2, 520);
        const l = Object.entries(parts); out.looks++; out.smallestNamePx = Math.min(out.smallestNamePx, nm.px * g.scale); out.narrowestName = Math.min(out.narrowestName, +nm.squeezed.toFixed(2));
        for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const [[k, a], [n, b]] = [l[i], l[j]]; if (k.slice(0, 4) === n.slice(0, 4) || /coins|portrait/.test(k) && /portrait|bars/.test(n)) continue; const gap = Math.max(a[0] - b[2], b[0] - a[2], a[1] - b[3], b[1] - a[3]); if (/name|tag|coins/.test(k + n)) out.tightestGap = Math.min(out.tightestGap, gap); if (gap < 1) bad.push(`${what}: ${k} on ${n} by ${Math.round(-gap)}`); }
      }
      out.tightestGap = +out.tightestGap.toFixed(1); out.smallestNamePx = +out.smallestNamePx.toFixed(1); return { ...out, bad: bad.length, first: [...new Set(bad.map(b => b.replace(/^(\S+ \S+) \d+/, '$1')))].slice(0, 12) };
    }, size);
    await page.evaluate(() => { const d = window.__game.state.dogs[0]; Object.assign(d, { name: 'Butterscotch', status: 'adopted', hiding: null }); Object.assign(window.__game.state, { money: 128400, pawPoints: 12650 }); });
    await shot(page, `header_${w}x${h}_${size}`); report('header', `name, tag and coins ${w}x${h} ${size}`, r, !r.bad && r.smallestNamePx >= 10 && r.narrowestName >= 0.7);
  }
  report('header', 'console errors', errors, !errors.length); await page.close();
}
const parts = {
  feed: () => [feed(0), feed(1)], header: () => [header()],
  menu: () => [menu('puppy')],
  bowls: () => [['mutt', 'lab', 'corgi'], ['shiba', 'dachshund', 'poodle'], ['husky', 'beagle'], ['pug', 'collie']].map(bowls),
  passing: () => [passing('big3')], life: () => Object.keys(PACKS).map(life), care: () => Object.keys(PACKS).map(care), corners: () => [corners('big3')],
};
await Promise.all((args.part ? [args.part] : Object.keys(parts)).flatMap(k => parts[k]()));
await browser.close(); server.close();
console.log(bad ? `\n${bad} problem(s)` : '\nall good'); process.exit(bad ? 1 : 0);
