// Steady walk camera probe: walks whole loops (auto-led along the lane, moments switched off) and measures how much the
// view moves frame to frame, then plays interactive moments and checks their target and the dog are in shot.
// Usage: node tools/steadycam.mjs [--root /path/to/game] [--out /tmp/sc] [--tag new] [--shots 1] [--dpr 1]
//        [--routes AEHLKGEA,ACFIHEA] [--types puddle,poop,friend,pull,find,water,gift,ambient-wave]
// Per loop: yaw jerk per frame (deg at 15 fps: max / p95 / mean, frames over 3 deg), pitch and distance jitter,
// "pulls" (the view swinging >20 deg away from where it was looking within 1.5 s while nothing interactive happened),
// the dog whole in the clear area, your body's share of the screen and how often it is hidden.
// Per moment: target inside the clear area (whole box), dog whole, max yaw jerk in its first 3 s.
// Off the path: dropped across the road near a junction, the view's distance vs its walking distance (zoom out).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') && a.push([v.slice(2), arr[i + 1]]), a), []));
const root = path.resolve(args.root || path.join(new URL('..', import.meta.url).pathname, 'game'));
const out = args.out || '/tmp/steadycam'; fs.mkdirSync(out, { recursive: true });
const tag = args.tag || 'now';
const ROUTES = args.routes === 'none' ? [] : (args.routes || 'AEHLKGEA,ACFIHEA').split(',');
const TYPES = args.types === 'none' ? [] : (args.types || 'puddle,poop,friend,pull,find,water,gift,ambient-wave').split(',');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const f = path.join(root, u === '/' ? 'index.html' : u);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: Number(args.dpr || 1), hasTouch: true });
const errors = [];
page.on('console', m => { if (m.text().startsWith('dbg')) console.log(m.text()); });
page.on('pageerror', e => errors.push(String(e)));
await page.goto(`http://localhost:${server.address().port}/index.html?demo=basic&scene=walk`);
await page.waitForTimeout(2500);
await page.evaluate(async () => {
  const g = window.__game; g.timeScale = 1e-4;
  const run = await import('/js/walk3d/run.js'), core = await import('/js/walk3d/core.js'), W = await import('/js/walk3d/world.js');
  const { THREE, gfx } = await import('/js/gfx/gfx.js'), cfg = await import('/js/config.js');
  const D = () => g.scene.debug;
  const deg = (r) => r * 180 / Math.PI, ang = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  const _d = new THREE.Vector3(), _p = new THREE.Vector3();
  const SAFE = { x0: cfg.W * 0.03, x1: cfg.W * 0.97, y0: 200, y1: cfg.H - 222 };
  function look(w) { const c = w.rig.camera; c.updateMatrixWorld(); c.getWorldDirection(_d); return { yaw: Math.atan2(_d.x, _d.z), pitch: Math.asin(-_d.y), dist: c.position.distanceTo(w.rig.state.target) }; }
  function inSafe(v) { const s = gfx.toLogical(v, { x: 0, y: 0, behind: false }); return !s.behind && s.x >= SAFE.x0 && s.x <= SAFE.x1 && s.y >= SAFE.y0 && s.y <= SAFE.y1; }
  function dogWhole(w) { const H = w.d3.height || 0.4, a = [w.d3.anchor('head', new THREE.Vector3()), w.d3.anchor('tail', new THREE.Vector3()), w.d3.anchor('nose', new THREE.Vector3()), w.dpos.clone()]; a[0].y += H * 0.2; return a.every(inSafe); }
  function target(w, e) {
    if (!e || w.active !== e) return null;
    const P = (p, up = 0, r = 0.1) => p ? [p.clone().setY(p.y + up), p.clone().setY(p.y + up + r)] : null;
    if (e.obj && !e.obj.got && !e.obj.lost) return P(e.obj.m.position, 0, 0.15);
    switch (e.type) {
      case 'puddle': return P(e.pos, 0, 0.05);
      case 'poop': return e.poop ? P(e.poop.position, 0, 0.1) : e.spot ? P(e.spot, 0, 0.05) : null;
      case 'friend': return e.k ? P(e.k.dpos, 0, e.k.d3 ? e.k.d3.height : 0.4) : null;
      case 'pull': return e.c ? P(e.c.position, -0.05, 0.4) : null;
      case 'find': case 'gross': case 'water': return P(e.pos, 0, 0.15);
      case 'gift': return e.npc ? P(e.npc.pos, 0.2, 1.4) : null;
      case 'ambient': return e.who ? P(e.who.p.head(new THREE.Vector3()), -0.6, 0.8) : e.c ? P(e.c.position, -0.1, 0.4) : null;
      default: return null;
    }
  }
  function stats(a) { if (!a.length) return { max: 0, p95: 0, mean: 0 }; const s = a.slice().sort((x, y) => x - y); return { max: +s[s.length - 1].toFixed(2), p95: +s[Math.floor(s.length * 0.95)].toFixed(2), mean: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2) }; }
  window.__sc = {
    // a whole loop, led along the lane, moments off: how steady is the view?
    loop(route, maxSec = 260) {
      D().start(route.split('')); const w = D().w; w.forks = 99; w.flopCD = 1e9; if (window.__tune) w.steadyTune = window.__tune;
      for (const ev of w.events) { ev.started = ev.done = ev.skipped = true; } w.evI = w.events.length;
      const dy = [], dp = [], dd = [], hist = []; let n = 0, whole = 0, hidden = 0, cover = 0, pulls = 0, lastPull = -9, prev = null;
      for (let t = 0; t < maxSec && !w.ending && !w.done; t += 1 / 15) {
        run.simulate(w, 1 / 15, { lead: true, step: 1 / 15 });
        const L = look(w); n++;
        if (prev) { dy.push(Math.abs(deg(ang(prev.yaw, L.yaw)))); dp.push(Math.abs(deg(L.pitch - prev.pitch))); dd.push(Math.abs(L.dist - prev.dist)); }
        prev = L; hist.push(L.yaw); if (hist.length > 23) hist.shift();
        if (hist.length === 23 && Math.abs(deg(ang(hist[0], L.yaw))) > 20 && t - lastPull > 1.5) {
          // (a corner of the loop turns the view too: only count it if the route itself did not turn as much)
          const f0 = core.frameAt(w, w.prog - 2.4), f1 = core.frameAt(w, w.prog);
          const rt = Math.abs(deg(ang(Math.atan2(f0.tx, f0.tz), Math.atan2(f1.tx, f1.tz))));
          if (Math.abs(deg(ang(hist[0], L.yaw))) > rt + 20) { pulls++; lastPull = t; }
        }
        if (dogWhole(w)) whole++;
        if (w.ownerHidden) hidden++;
        cover += w.ownerCover || 0;
      }
      return { route, frames: n, yawJerk: stats(dy), over3: dy.filter(x => x > 3).length, pitchJerk: stats(dp), distJerk: stats(dd), pulls, dogWhole: +(whole / n).toFixed(3), ownerHidden: +(hidden / n).toFixed(3), ownerCover: +(cover / n).toFixed(3), finished: !!w.ending };
    },
    // an interactive moment
    moment(type, kind, secs = 7) {
      D().start(); const w0 = D().w; w0.forks = 99; w0.flopCD = 1e9;
      D().jump(type, kind); const w = D().w, e = w.active;
      if (!e || e.type !== type) return { type: type + (kind ? '-' + kind : ''), started: false };
      let n = 0, tin = 0, whole = 0, both = 0, prev = null, early = [], sawT = 0;
      for (let t = 0; t < secs && w.active === e; t += 1 / 15) {
        run.simulate(w, 1 / 15, { lead: true, step: 1 / 15 });
        if (w.active !== e) break;
        const L = look(w); if (prev && t < 3) early.push(Math.abs(deg(ang(prev.yaw, L.yaw)))); prev = L;
        const tg = target(w, e); if (!tg) continue; sawT++;
        n++; const ti = tg.every(inSafe), dw = dogWhole(w); if (ti) tin++; if (dw) whole++; if (ti && dw) both++;
        if (window.__dbg && n % 5 === 1) console.log('dbg', t.toFixed(1), w.steadyOn, JSON.stringify(w.camDbg), JSON.stringify(gfx.toLogical(tg[0], {})), JSON.stringify(gfx.toLogical(w.dpos.clone(), {})), w.prog.toFixed(1), e.s.toFixed(1));
      }
      return { type: type + (kind ? '-' + kind : ''), started: true, samples: n, targetIn: n ? +(tin / n).toFixed(2) : null, dogWhole: n ? +(whole / n).toFixed(2) : null, both: n ? +(both / n).toFixed(2) : null, earlyJerk: stats(early) };
    },
    // dropped across the road near a junction, hands off: does the view pull back to show the way?
    offPath() {
      D().start('AEHLKGEA'.split('')); const w = D().w; w.forks = 99; w.flopCD = 1e9;
      for (const ev of w.events) { ev.started = ev.done = ev.skipped = true; } w.evI = w.events.length;
      run.simulate(w, 6, { lead: true, step: 1 / 15 });
      const walkD = look(w).dist, walkP = look(w).pitch;
      // the far pavement 8 m before the next junction
      let s = w.prog + 6; for (let k = 0; k < 300; k++, s += 1) { const p = core.wp(w, s + 8, 0); if (W.nearJunction(p.x, p.z, 3)) break; }
      core.wp(w, s, -W.WALK_U, w.opos); core.wp(w, s + 0.6, -W.WALK_U + 0.5, w.dpos);
      w.prog = w.lastProg = Math.max(w.prog, w.path.project(w.opos.x, w.opos.z).s - 2); w.leadTo = null; w.fingerLead = false;
      w.owner.hand(w.hand); w.leash.snapTo(w.hand, core.collarPt(w.d3, new THREE.Vector3()));
      const ds = [], ps = []; let maxJ = 0, prev = null;
      for (let t = 0; t < 14; t += 1 / 15) { run.simulate(w, 1 / 15, { lead: false, step: 1 / 15 }); const L = look(w); if (window.__dbg && Math.round(t * 15) % 15 === 0) console.log('dbg off', t.toFixed(1), w.steadyOn, JSON.stringify(w.camDbg), w.stray, !!w.rejoin, w.active && w.active.type, L.dist.toFixed(2)); ds.push(L.dist); ps.push(L.pitch); if (prev) maxJ = Math.max(maxJ, Math.abs(deg(ang(prev.yaw, L.yaw)))); prev = L; }
      return { walkDist: +walkD.toFixed(2), offDistMax: +Math.max(...ds).toFixed(2), walkPitch: +deg(walkP).toFixed(1), offPitchMax: +deg(Math.max(...ps)).toFixed(1), maxYawJerk: +maxJ.toFixed(2), rejoined: !!w.rejoin || !w.stray };
    },
  };
});
const shot = async (name) => { if (!args.shots) return; await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.screenshot({ path: path.join(out, `${tag}_${name}.png`) }); };
if (args.dbg) await page.evaluate(() => { window.__dbg = 1; });
if (args.tune) await page.evaluate((t) => { window.__tune = JSON.parse(t); }, args.tune);
const res = { tag, loops: [], moments: [], offPath: null };
for (const r of ROUTES) { const x = await page.evaluate(([r, m]) => window.__sc.loop(r, m), [r, Number(args.maxsec || 260)]); res.loops.push(x); console.log('loop', JSON.stringify(x)); await shot('loop_' + r); }
for (const t of TYPES) {
  const [type, kind] = t.split('-');
  const x = await page.evaluate(([a, b]) => { try { return window.__sc.moment(a, b); } catch (err) { return { type: a, error: String(err) }; } }, [type, kind]);
  res.moments.push(x); console.log('moment', JSON.stringify(x)); await shot('moment_' + t);
}
if (args.off !== '0') res.offPath = await page.evaluate(() => window.__sc.offPath()); console.log('offPath', JSON.stringify(res.offPath)); await shot('offpath');
fs.writeFileSync(path.join(out, tag + '.json'), JSON.stringify(res, null, 1));
if (errors.length) console.log('PAGE ERRORS:\n' + errors.slice(0, 5).join('\n'));
await browser.close(); server.close();
