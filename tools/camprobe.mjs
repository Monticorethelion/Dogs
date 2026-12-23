// Walk camera probe (loop 3): records EVERY frame of a real auto-walk with its moments on (no lead scripting: the game's
// own auto-walk drives), and measures what a player feels: dives, swings, aim wobble, the dog zigzagging on screen.
// Usage: node tools/camprobe.mjs --root <repo> --tag new --scen loop:AEHLKGEA [--sec 180] [--out /tmp/camprobe]
//        [--shots 2.0,14.5] [--dpr 2] [--shotdir dir] [--prefix loop3_]
// Scenarios: loop:<route> (whole loop, events on), mom:<type>[:<kind>] (jump to a moment, then walk on),
//            off:<route> (dropped across the road near a junction and left to the walk-back).
// Writes <out>/<tag>_<scen>.json (every frame) and prints a one-line summary; tools/camprobe_sum.py tabulates them.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') && a.push([v.slice(2), arr[i + 1]]), a), []));
const root = path.resolve(args.root || path.join(fileURLToPath(new URL('..', import.meta.url))), 'game');
const out = args.out || '/tmp/camprobe'; fs.mkdirSync(out, { recursive: true });
const tag = args.tag || 'now', scen = args.scen || 'loop:AEHLKGEA', maxSec = Number(args.sec || 180);
const shots = (args.shots || '').split(',').filter(Boolean).map(Number).sort((a, b) => a - b);
const shotDir = args.shotdir || out;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]); const f = path.join(root, u === '/' ? 'index.html' : u);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: Number(args.dpr || 1), hasTouch: true });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error' || /Shader|WebGLProgram/.test(m.text())) errs.push(m.text().slice(0, 300)); });
await page.goto(`http://localhost:${server.address().port}/index.html?demo=basic&scene=walk`); await page.waitForTimeout(2500);
await page.evaluate(async (scen) => {
  const g = window.__game; g.timeScale = 1e-4;
  const run = await import('/js/walk3d/run.js'), core = await import('/js/walk3d/core.js'), Wd = await import('/js/walk3d/world.js');
  const { THREE, gfx } = await import('/js/gfx/gfx.js'), cfg = await import('/js/config.js');
  const D = () => g.scene.debug, deg = r => r * 180 / Math.PI;
  const ang = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  const _d = new THREE.Vector3();
  const S = window.__p = { t: 0 };
  const [kind, a1, a2] = scen.split(':');
  S.setup = () => {
    if (kind === 'loop' || kind === 'off') D().start((a1 || 'AEHLKGEA').split(''));
    else { D().start(); const w0 = D().w; if (a1 !== 'fork') w0.forks = 99; D().jump(a1, a2); }
    const w = D().w; w.flopCD = 1e9; if (S.tune) w.steadyTune = S.tune;
    run.walkUpdate(w, 1 / 30);
    if (kind === 'off') {
      run.simulate(w, 6, { step: 1 / 15 });
      let s = w.prog + 6; for (let k = 0; k < 300; k++, s += 1) { const p = core.wp(w, s + 8, 0); if (Wd.nearJunction(p.x, p.z, 3)) break; }
      core.wp(w, s, -Wd.WALK_U, w.opos); core.wp(w, s + 0.6, -Wd.WALK_U + 0.5, w.dpos);
      w.prog = w.lastProg = Math.max(w.prog, w.path.project(w.opos.x, w.opos.z).s - 2); w.leadTo = null; w.fingerLead = false;
      w.owner.hand(w.hand); w.leash.snapTo(w.hand, core.collarPt(w.d3, new THREE.Vector3())); w.roamEnd = w.t; w.roamBack = true;
    }
    return { events: D().info().events, auto: 'autoWalk' in w, W: cfg.W, H: cfg.H };
  };
  S.step = (n) => {
    const w = D().w, rows = [];
    for (let i = 0; i < n && !w.done; i++) {
      w.dbgG = [];
      run.simulate(w, 1 / 15, { step: 1 / 15 });
      S.t += 1 / 15;
      const c = w.rig.camera; c.updateMatrixWorld(); c.getWorldDirection(_d);
      const yaw = Math.atan2(_d.x, _d.z), pitch = Math.asin(-_d.y), dist = c.position.distanceTo(w.dpos);
      const H0 = w.d3.height || 0.4, ds = gfx.toLogical(new THREE.Vector3(w.dpos.x, w.dpos.y + H0 * 0.6, w.dpos.z), { x: 0, y: 0 });
      const P = S.prev;
      rows.push({ t: +S.t.toFixed(3), yaw: +deg(yaw).toFixed(2), pitch: +deg(pitch).toFixed(2), dist: +dist.toFixed(3),
        dy: P ? +deg(ang(P.yaw, yaw)).toFixed(3) : 0, dp: P ? +deg(pitch - P.pitch).toFixed(3) : 0,
        act: w.active ? w.active.type + (w.active.kind ? ':' + w.active.kind : '') + '/' + (w.active.phase || '') : '',
        st: !!w.steadyOn, off: !!w.steadyOff, aw: !!w.autoWalk, rj: !!w.rejoin, x: +ds.x.toFixed(1), y: +ds.y.toFixed(1), beh: !!ds.behind,
        g: w.dbgG.filter(s => /rescue|sclamp|zoomin|pullin|ease/.test(s)).map(s => s.replace(/[0-9.]+$/, '')).join(','),
        rh: core.frameAt ? +deg(Math.atan2(core.frameAt(w, w.prog).tx, core.frameAt(w, w.prog).tz)).toFixed(1) : 0,
        hid: !!w.ownerHidden, arm: !!w.armHidden, lf: +(w.leashFade ?? 1).toFixed(2), done: !!(w.done || w.ending) });
      S.prev = { yaw, pitch };
    }
    return { rows, done: !!(w.done || w.ending) };
  };
}, scen);
if (args.tune) await page.evaluate((t) => { window.__p.tune = JSON.parse(t); }, args.tune);
const info = await page.evaluate(() => window.__p.setup());
const all = []; const N = Math.round(maxSec * 15); let si = 0;
while (all.length < N) {
  let n = 30; if (si < shots.length) n = Math.max(1, Math.min(n, Math.round(shots[si] * 15) - all.length));
  const r = await page.evaluate((n) => window.__p.step(n), n); all.push(...r.rows);
  if (si < shots.length && all.length >= Math.round(shots[si] * 15)) {
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const nm = path.join(shotDir, (args.prefix || tag + '_') + scen.replace(/:/g, '-') + '_' + shots[si].toFixed(1) + 's.png');
    await page.screenshot({ path: nm }); si++;
  }
  if (r.done) break;
}
const fn = path.join(out, `${tag}_${scen.replace(/:/g, '-')}.json`);
fs.writeFileSync(fn, JSON.stringify({ info, rows: all, errs }));
console.log(fn, 'frames', all.length, 'errors', errs.slice(0, 3));
await browser.close(); server.close();
