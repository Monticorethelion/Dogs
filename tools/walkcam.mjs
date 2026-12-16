// Walk camera check: jumps a 3D walk to each kind of moment, lets it play, and measures what the lens shows.
// Usage: node tools/walkcam.mjs --out /tmp/wc [--tag now] [--dpr 1] [--types walk,idle,puddle,poop,friend,pull,find,sniff,gross]
//        [--stage puppy|adult] [--tries 12]
// For every sampled frame it prints: is the event target inside the clear middle of the screen (below the top HUD,
// above the bottom panel), the target's height as a share of the screen, whether you (the owner) cover it, the share
// of the screen covered by your body and by the leash, and whether the whole dog is in the clear area.
// It also saves <tag>_<type>.png (the middle sample) and <tag>_<type>_<n>.png for every sample, plus <tag>.json.
// Run it on old and new code (e.g. a git worktree of main) to compare. Headless is slow: the game clock is slowed to
// a crawl and the walk is stepped by hand at 1/15 s.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') && a.push([v.slice(2), arr[i + 1]]), a), []));
const root = path.resolve(new URL('..', import.meta.url).pathname, 'game');
const out = args.out || '/tmp/walkcam'; fs.mkdirSync(out, { recursive: true });
const tag = args.tag || 'now';
const TYPES = (args.types || 'walk,idle,puddle,poop,friend,pull,find,sniff,gross').split(',');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const f = path.join(root, u === '/' ? 'index.html' : u);
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const port = server.address().port;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: Number(args.dpr || 1), hasTouch: true });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));
await page.addInitScript((d) => { window.__wcDbg = d; }, !!args.dbg);
await page.goto(`http://localhost:${port}/index.html?demo=basic&scene=walk`);
await page.waitForTimeout(2500);

// ---- in-page helpers
await page.evaluate(async ({ stage }) => {
  const g = window.__game;
  const run = await import('/js/walk3d/run.js'), core = await import('/js/walk3d/core.js'), ev = await import('/js/walk3d/events3d.js');
  const { gfx, THREE } = await import('/js/gfx/gfx.js'), cfg = await import('/js/config.js'), world = await import('/js/walk3d/world.js');
  g.timeScale = 1e-4; // the live loop barely moves; we step the walk ourselves
  if (stage) g.debug.setState(s => { for (const d of s.dogs) { const months = { puppy: 2, young: 8, adult: 30, senior: 110 }[stage]; d.born = g.now() - months * 24 * 3600e3; } });
  const S = () => g.scene._s;
  const wc = window.__wc = {};
  wc.start = () => { const D = g.scene.debug; D.start(); const w = S().w; if (!w) return null; w.forks = 99; w.flopCD = 1e9; w.whiffT = 1e9; w.dbgCam = !!window.__wcDbg; return true; };
  wc.w = () => S().w;
  wc.jump = (type) => { const D = g.scene.debug; D.jump(type); const w = S().w; w.forks = 99; wc.cur = w.active || w.events[w.evI]; return !!wc.cur; };
  wc.step = (sec, lead = true) => { const w = S().w; run.simulate(w, sec, { lead, step: 1 / 15 }); return w.active ? w.active.type + ':' + (w.active.phase || '') + ':' + w.active.t.toFixed(1) : 'none'; };
  wc.walkTo = (frac) => { const w = S().w; const s0 = w.total * frac; w.events.forEach(e => { if (e.s < s0 + 60) { e.done = e.started = e.prepped = true; } }); w.evI = w.events.length; w.active = null; w.prog = w.lastProg = s0; core.wp(w, s0, world.WALK_U + 0.5, w.opos); core.wp(w, s0 + 1.4, world.WALK_U - 0.3, w.dpos); const f = core.frameAt(w, s0); w.oyaw = w.dyaw = w.camHead = Math.atan2(f.tx, f.tz); run.walkUpdate(w, 1 / 30); w.owner.hand(w.hand); w.leash.snapTo(w.hand, core.collarPt(w.d3, new THREE.Vector3())); run.camSnap(w); };
  // what the moment is about
  wc.target = (e) => {
    if (!e || S().w.active !== e) return null;
    if (e.obj && !e.obj.got && !e.obj.lost) return { p: e.obj.m.position.clone(), r: 0.12 };
    const V = (p, r) => p ? { p: p.clone(), r } : null;
    switch (e.type) {
      case 'puddle': return V(e.pos, 0.45);
      case 'poop': return e.poop ? V(e.poop.position, 0.1) : null;
      case 'friend': return e.k ? V(e.k.dpos.clone().setY(e.k.dpos.y + (e.k.d3 ? e.k.d3.height * 0.5 : 0.2)), e.k.d3 ? e.k.d3.height * 0.5 : 0.25) : null;
      case 'pull': return e.c ? V(e.c.position, 0.15) : null;
      case 'find': case 'sniff': case 'gross': return e.pos ? V(e.pos, 0.15) : null;
      case 'water': return e.pos ? V(e.pos, 0.2) : null;
      case 'gift': return e.npc ? V(e.npc.pos.clone().setY(e.npc.pos.y + 0.9), 0.9) : null;
      case 'ambient': return e.who ? V(e.who.pos.clone().setY(e.who.pos.y + 0.9), 0.9) : e.c ? V(e.c.position, 0.15) : e.m ? V(e.m.position, 0.2) : null;
      default: return null;
    }
  };
  const rt = { t: null };
  function mask(objs, cam) {
    const r = gfx.renderer, scene = S().w.world.scene, H = cfg.H, W = cfg.W;
    const rw = Math.round(240 * W / H), rh = 240;
    if (!rt.t || rt.t.width !== rw) rt.t = new THREE.WebGLRenderTarget(rw, rh);
    const keep = new Set(); for (const o of objs) o.traverse(c => keep.add(c));
    const saved = []; scene.traverse(o => { if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && !keep.has(o)) { saved.push([o, o.visible]); o.visible = false; } });
    const bg = scene.background, fog = scene.fog, ov = scene.overrideMaterial;
    scene.background = new THREE.Color(0); scene.fog = null; scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    r.setRenderTarget(rt.t); r.clear(); r.render(scene, cam); const buf = new Uint8Array(rw * rh * 4); r.readRenderTargetPixels(rt.t, 0, 0, rw, rh, buf); r.setRenderTarget(null);
    scene.overrideMaterial.dispose(); scene.background = bg; scene.fog = fog; scene.overrideMaterial = ov;
    for (const [o, v] of saved) o.visible = v;
    return { buf, rw, rh, frac: (() => { let n = 0; for (let i = 0; i < buf.length; i += 4) if (buf[i] > 127) n++; return n / (rw * rh); })(), at(x, y) { const px = Math.floor(x / W * rw), py = rh - 1 - Math.floor(y / H * rh); if (px < 0 || py < 0 || px >= rw || py >= rh) return false; return buf[(py * rw + px) * 4] > 127; } };
  }
  wc.measure = () => {
    const w = S().w, cam = w.rig.camera; cam.updateMatrixWorld();
    const W = cfg.W, H = cfg.H, safe = { x0: W * 0.14, x1: W * 0.86, y0: 205, y1: H - 222 };
    const P = (v) => gfx.toLogical(v, { x: 0, y: 0, behind: false });
    const ins = (p) => !p.behind && p.x >= safe.x0 && p.x <= safe.x1 && p.y >= safe.y0 && p.y <= safe.y1;
    const fade = w.owner.root.visible ? (w.ownerFade ?? 1) : 0;
    const om = mask([w.owner.root], cam), lm = w.leash.mesh.visible ? mask([w.leash.mesh], cam) : { frac: 0, at: () => false };
    const H0 = w.d3.height || 0.4, dpts = [core.dogHead(w, new THREE.Vector3()), core.dogNose(w, new THREE.Vector3()), w.d3.anchor('tail', new THREE.Vector3()), w.dpos.clone()];
    const dogIn = dpts.every(p => ins(P(p)));
    const e = w.active || wc.cur, tg = wc.target(e);
    const res = { cover: +(w.ownerCover || 0).toFixed(3), fade: +(w.ownerFade ?? 1).toFixed(2), ev: e ? e.type + ':' + (e.phase || '') : 'none', owner: +(om.frac * (fade > 0.5 ? 1 : fade)).toFixed(3), ownerRaw: +om.frac.toFixed(3), leash: +lm.frac.toFixed(3), dogIn, camDist: +cam.position.distanceTo(w.dpos).toFixed(2), ownerToLens: +cam.position.distanceTo(w.opos.clone().setY(w.opos.y + 0.9)).toFixed(2) };
    if (tg) {
      const c = P(tg.p), up = tg.p.clone(); up.y += tg.r * 2; const u = P(up);
      res.tgtIn = ins(c); res.tgtSize = +(Math.abs(c.y - u.y) / H).toFixed(3); res.tgtXY = [Math.round(c.x), Math.round(c.y)];
      res.tgtCovered = (om.at(c.x, c.y) && fade > 0.5) || lm.at(c.x, c.y);
    }
    if (window.__wcDbg) { res.cs = w.evFraming; res.dbg = w.camDbg; res.act = w.active ? w.active.type : null; res.evDbg = w.evDbg; res.bv = w.dbgBV; w.dbgBV = window.__wcDbg ? [] : null; const st = w.rig.state; res.rig = { y: +st.yaw.toFixed(2), p: +st.pitch.toFixed(2), d: +st.dist.toFixed(2), gy: +w.rig.goal.yaw.toFixed(2), gp: +w.rig.goal.pitch.toFixed(2), gd: +w.rig.goal.dist.toFixed(2), real: +cam.position.distanceTo(st.target).toFixed(2), tgt: [st.target.x, st.target.y, st.target.z].map(v => +v.toFixed(2)) }; res.dTgt = tg ? +Math.hypot(tg.p.x - w.dpos.x, tg.p.z - w.dpos.z).toFixed(2) : null; }
    return res;
  };
}, { stage: args.stage || null });

const report = {};
const N = Number(args.tries || 12);
const plan = { walk: [3, 6, 9], idle: [2, 4, 6], puddle: [1.5, 3, 5], poop: [2, 5, 6, 7, 8], friend: [2, 5, 8], pull: [1, 2.5, 4], find: [1.5, 3.5, 6], sniff: [1.5, 3.5, 6], gross: [1.5, 3, 5] };
for (const type of TYPES) {
  let ok = !!(await page.evaluate(() => window.__wc.start()));
  if (ok) ok = type === 'walk' || type === 'idle' ? (await page.evaluate(() => window.__wc.walkTo(0.3)), true) : await page.evaluate(t => window.__wc.jump(t), type);
  if (!ok) { console.log(type, ': could not set up'); continue; }
  // run up to the moment
  if (type !== 'walk' && type !== 'idle') {
    let st = '';
    for (let i = 0; i < 40; i++) { st = await page.evaluate(() => window.__wc.step(0.5)); if (!st.startsWith('none')) break; }
    if (st.startsWith('none')) { console.log(type, ': never started'); continue; }
  }
  const samples = []; let tPrev = 0;
  for (const [k, ts] of (plan[type] || [1.5, 3, 5]).entries()) {
    await page.evaluate(([dt, lead]) => window.__wc.step(dt, lead), [ts - tPrev, type !== 'idle']); tPrev = ts;
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const m = await page.evaluate(() => window.__wc.measure()); m.t = ts; samples.push(m);
    const f = path.join(out, `${tag}_${type}_${k}.png`); await page.screenshot({ path: f });
    if (k === 1) fs.copyFileSync(f, path.join(out, `${tag}_${type}.png`));
  }
  report[type] = samples;
  for (const s of samples) console.log(type.padEnd(7), 't' + s.t, JSON.stringify(s));
}
fs.writeFileSync(path.join(out, `${tag}.json`), JSON.stringify(report, null, 1));
if (errors.length) console.log('CONSOLE ERRORS:\n' + errors.slice(0, 10).join('\n'));
await browser.close(); server.close();
