// Animation smoothness checks: runs dogs on a stepped 60 fps clock without drawing and looks for pops (sudden changes of
// speed of the head, hips and tail tip), feet that skate over the floor, and jerky starts, stops and turns.
// Usage: node tools/smoothcheck.mjs [--root path/to/repo] [--secs 60] [--seed 7] [--all 1]
//   --root measures another checkout with the same checks; --all 1 lists every pose change instead of the worst ten.
// Speeds are in dog heights per second (h/s), so a puppy and a big dog compare fairly.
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
const url = `http://localhost:${server.address().port}/index.html?demo=basic&scene=home`;
const browser = await chromium.launch();
const clock = () => {
  let t = 0, cb = null, seed = SEED; const t0 = Date.now(), ms = 1000 / 60;
  performance.now = () => t; Date.now = () => t0 + t;
  Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  window.requestAnimationFrame = f => { cb = f; return 1; };
  window.__step = (secs, each) => {
    const g = window.__game, r = g.gfx.renderer, draw = r.render, d2 = g.scene.draw; r.render = () => {}; g.scene.draw = () => {};
    for (let n = Math.ceil(secs * 60); n > 0; n--) { t += ms; const f = cb; cb = null; if (f) f(t); each && each(); }
    r.render = draw; g.scene.draw = d2;
  };
};
async function open(dogs) {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 } });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(`(${clock.toString().replace('SEED', Number(args.seed || 7))})()`); await page.goto(url);
  await page.waitForFunction(() => window.__game && window.__game.scene, null, { polling: 100 });
  await page.evaluate(async dogs => {
    const { makeDog } = await import('./js/state.js'), { Animator } = await import('./js/dog3d/anim.js'), g = window.__game; window.THREE_ = (await import('./js/gfx/gfx.js')).THREE;
    window.makeD = async d => (await import('./js/dog3d/dog3d.js')).createDog3D(makeDog({ ...d, personality: { energy: 0.6, cuddly: 0.6, smart: 0.6, shy: 0.2 } }, g.now()), { now: g.now() });
    g.state.dogs = dogs.map(d => makeDog({ ...d, bond: 60, personality: { energy: 0.7, cuddly: 0.6, smart: 0.6, shy: 0.2 } }, g.now()));
    g.state.activeDogId = g.state.dogs[0].id; g.state.home.poops = []; g.go('home'); window.__step(1);
    // which pose each followed dog is really in, its own fidgets included
    let now = null; const step = Animator.prototype.update; Animator.prototype.update = function (...a) { if (now) now.pose = this.override ? this.override.name : this.eff; return step.apply(this, a); };
    // follows one dog: feed it once per frame, read the worst sudden changes back
    window.Track = class {
      constructor(d3) { const up = d3.update; d3.update = (...a) => { now = this; up.apply(d3, a); now = null; }; this.d3 = d3; this.rest = {}; this.p = {}; this.v = {}; this.reset(); }
      reset() { this.pop = 0; this.where = null; this.skate = 0; this.planted = 0; this.pops = 0; this.jolts = 0; this.shakes = 0; this.flips = 0; this.sunk = 0; this.n = 0; }
      frame(dt = 1 / 60) {
        const { d3 } = this, h = d3.height; d3.root.updateWorldMatrix(true, true); this.n++;
        this.shaking = this.pose === 'shakeoff' ? 0.5 : Math.max(0, (this.shaking || 0) - dt); // (and half a second to settle)
        for (const b of d3.meshes[0].skeleton.bones) { // a leg bone that turns more than 35 degrees in one frame has flipped over
          if (!/^(arm|fore|shin|thigh|meta|hock)/.test(b.name)) continue;
          const q = this.q ??= {}, w = b.getWorldQuaternion(new THREE_.Quaternion()); if (q[b.name] && q[b.name].angleTo(w) > 0.6) this.flips++; q[b.name] = w;
        }
        this.sunk = Math.max(this.sunk, -d3.anchor('head', new THREE_.Vector3()).y / h, -d3.anchor('nose', new THREE_.Vector3()).y / h);
        for (const k of ['head', 'rump', 'chest', 'tail', 'pawL', 'pawR', 'pawHL', 'pawHR']) {
          const p = d3.anchor(k, new THREE_.Vector3()), q = this.p[k]; this.p[k] = p; if (!q) continue;
          const v = p.clone().sub(q).divideScalar(dt * h), u = this.v[k]; this.v[k] = v;
          if (k.startsWith('paw')) { // on the floor in this frame and the last: it should stay put
            const lo = this.rest[k] = Math.min(this.rest[k] ?? 1e9, Math.max(p.y, 0)); if (Math.max(p.y, q.y) < lo + h * 0.006) { this.planted++; if (Math.hypot(v.x, v.z) > 0.35) this.skate++; }
          } else if (u && k !== 'tail') { const j = v.distanceTo(u); if (j > 0.45) this.pops++; if (j > 1.5) this.shaking ? this.shakes++ : this.jolts++; if (j > this.pop) { this.pop = j; this.where = k; } }
        }
      }
    };
  }, dogs);
  return { page, errors };
}
const LAB = { name: 'Otis', breed: 'lab', ageMonths: 30 }, PUP = { name: 'Pip', breed: 'corgi', ageMonths: 2 }, HUSKY = { name: 'Kai', breed: 'husky', ageMonths: 40 }, COLLIE = { name: 'Shep', breed: 'collie', ageMonths: 36 };
let bad = 0;
const report = (ok, name, r) => { if (!ok) bad++; console.log(`${ok ? '  ok ' : ' BAD '} ${name.padEnd(26)} ${JSON.stringify(r)}`); };

// every pose change a player sees, on a dog that stands on the spot
async function poses(id, dog) {
  const { page } = await open([dog]);
  const r = await page.evaluate(async dog => {
    const d3 = await makeD(dog), T = new Track(d3), out = [], seq = ['stand', 'sit', 'lie', 'sleep', 'lie', 'stand', 'lie', 'belly', 'stand', 'sit', 'paw', 'sit', 'shake', 'stand', 'bow', 'stand', 'sit', 'beg', 'stand', 'eat', 'stand', 'drink', 'stand', 'sniff', 'stand', 'dig', 'stand', 'playdead', 'stand', 'crawl', 'stand', 'roll', 'stand', 'spin', 'stand', 'jump', 'stand', 'shakeoff', 'stand', 'scratch', 'stand'];
    const one = { roll: 1.7, spin: 1.5, jump: 1.15, shakeoff: 1.6, scratch: 2.4 };
    d3.setIdle(false); for (let i = 0; i < 90; i++) { d3.update(1 / 60); T.frame(); }
    for (let i = 1; i < seq.length; i++) {
      T.reset(); d3.setAction(seq[i], { loop: !one[seq[i]] }); const n = Math.round((one[seq[i]] ? one[seq[i]] + 0.6 : seq[i] === 'belly' ? 4 : 1.3) * 60);
      for (let k = 0; k < n; k++) { d3.update(1 / 60); T.frame(); }
      out.push({ move: seq[i - 1] + ' > ' + seq[i], pop: +T.pop.toFixed(2), at: T.where, pops: T.pops, flips: T.flips, sunk: +Math.max(0, T.sunk).toFixed(2), skate: +(T.skate / 60).toFixed(2) });
    }
    return out;
  }, dog);
  r.sort((a, b) => b.pop - a.pop); const show = args.all ? r : r.slice(0, 10);
  report(true, id + ' pose changes', { popFrames: r.reduce((s, x) => s + x.pops, 0), legFlips: r.reduce((s, x) => s + x.flips, 0), flipping: r.filter(x => x.flips).map(x => x.move + ' ' + x.flips).join(', '), headUnderFloor: r.filter(x => x.sunk > 0.04).map(x => x.move + ' ' + x.sunk).join(', '), worst: r[0].pop, skateSecs: +r.reduce((s, x) => s + x.skate, 0).toFixed(1) });
  for (const x of show) console.log('        ' + `${x.move}`.padEnd(20) + ` pop ${x.pop} (${x.at}), ${x.pops} pop frames, skating ${x.skate}s`);
  await page.close();
}
// walking and stopping, as the home scene drives it
async function walks(id, dog) {
  const { page } = await open([dog]);
  const r = await page.evaluate(() => {
    const h = window.__game.scene, a = h.list[0]; a.brain = () => null; a.release(); a.dog.needs.energy = 90; a.x = -0.9; a.z = 0.4; window.__step(2); const T = new Track(a.d3), out = {};
    for (const [name, x, z, run] of [['walk', 1, 0.4], ['walk, about turn', -0.9, 0.5], ['run', 1, 0.4, true], ['run, about turn', -0.9, 0.5, true]]) {
      T.reset(); a.plan([{ type: 'goto', x, z, run, tag: 'test' }]); let was = 0, wasT = 0, sp = 0, tr = 0;
      window.__step(run ? 3.5 : 8, () => { T.frame(); const v = a.d3.speedNow ?? (a.moving ? a.speed : 0); sp = Math.max(sp, Math.abs(v - was)); was = v; tr = Math.max(tr, Math.abs(a.turnRate - wasT)); wasT = a.turnRate; });
      out[name] = { pop: +T.pop.toFixed(2), at: T.where, pops: T.pops, skatePct: Math.round(T.skate / Math.max(1, T.planted) * 100), speedStep: +sp.toFixed(2), turnStep: +tr.toFixed(1) };
    }
    return out;
  });
  for (const [k, v] of Object.entries(r)) report(true, `${id} ${k}`, v);
  await page.close();
}
// a minute of normal life at home
async function life(id, dogs) {
  const { page, errors } = await open(dogs);
  const r = await page.evaluate(secs => {
    const h = window.__game.scene, T = h.list.map(a => new Track(a.d3)), by = {}; h.overview(); window.__step(1, () => T.forEach(x => x.frame())); T.forEach(x => x.reset());
    window.__step(secs, () => T.forEach((x, i) => { const n = x.pops; x.frame(); if (x.pops > n) { const a = h.list[i], k = `${a._lastA || ''}>${a.d3.action}${a.moving ? ' moving' : ''}`; by[k] = (by[k] || 0) + 1; } h.list[i]._lastA = h.list[i].d3.action; }));
    return { legFlipsPerMin: +(T.reduce((s, x) => s + x.flips, 0) / T.length / secs * 60).toFixed(1), joltsPerMin: +(T.reduce((s, x) => s + x.jolts, 0) / T.length / secs * 60).toFixed(1), shakeOffJolts: T.reduce((s, x) => s + x.shakes, 0), popFramesPerMin: Math.round(T.reduce((s, x) => s + x.pops, 0) / T.length / secs * 60), worst: +Math.max(...T.map(x => x.pop)).toFixed(2), skatePct: Math.round(T.reduce((s, x) => s + x.skate, 0) / T.reduce((s, x) => s + x.planted, 0) * 100), by: Object.fromEntries(Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6)) };
  }, Number(args.secs || 60));
  // (one shake-off jolts the head about 65 times on purpose, so those are counted apart)
  report(!errors.length && r.joltsPerMin < 10, id + ' a minute at home', r); // (it was about 80 to 100 before the smoothing pass) if (errors.length) console.log(errors);
  await page.close();
}
const job = async f => f();
await Promise.all([job(async () => { await poses('lab', LAB); await walks('lab', LAB); }), job(async () => { await poses('puppy', PUP); await walks('puppy', PUP); }), life('big3', [LAB, HUSKY, COLLIE]), life('puppy', [PUP])]);
await browser.close(); server.close();
console.log(bad ? `\n${bad} problem(s)` : '\nall good'); process.exit(bad ? 1 : 0);
