// Walk camera probe (based on the camera critic's probe). Jumps a 3D walk to each kind of moment with a fixed random
// seed, lets it play, and measures what the lens shows, from pixels:
//   dogVis / tgtVis  share of the dog / the moment's target that is actually visible (rendered alone vs in the scene;
//                    a see-through owner does not count as blocking), dogBox, tgtIn (target centre in the clear area),
//   ownerScr         share of the screen your body covers (whatever its fade), leashScr,
//   jerk             over 12 consecutive 1/15 s frames: biggest view-direction swing per frame (deg), dog/target px jumps,
//   nearHit          the lens inside a mesh.
// Usage: node tools/walkcam.mjs --out DIR --tag new [--root /path/to/repo] [--seed 1] [--tod day|night]
//        [--types walk,idle,puddle,poop,friend,pull,find,sniff,gross,water,gift,ambient:cat,ambient:wave,park,bench,fork]
// Summarise / compare runs: python3 tools/walkcam_sum.py old=DIR1/old.json,DIR2/old.json new=DIR1/new.json,...
// Run it with --root pointing at a worktree of the old code to compare (the script itself needs nothing from the tree).
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') && a.push([v.slice(2), arr[i + 1]]), a), []));
const root = path.join(args.root || path.resolve(fileURLToPath(new URL('..', import.meta.url))), 'game'); const out = args.out; fs.mkdirSync(out, { recursive: true });
const tag = args.tag, seed = Number(args.seed || 1), TYPES = (args.types || 'walk,idle,puddle,poop,friend,pull,find,sniff,gross,water,gift,ambient:cat,ambient:wave,park,bench,fork').split(',');
const ct = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => { const u = decodeURIComponent(req.url.split('?')[0]); const f = path.join(root, u === '/' ? 'index.html' : u); if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': ct[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }).listen(0);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: Number(args.dpr || 1), hasTouch: true });
const errors = []; page.on('pageerror', e => errors.push(String(e)));
await page.addInitScript((d) => { window.__wcDbg = d; }, !!args.dbg);
await page.addInitScript((s) => { let a = s >>> 0; Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }, seed);
await page.goto(`http://localhost:${server.address().port}/index.html?demo=basic&scene=walk`);
await page.waitForTimeout(2500);
await page.evaluate(async () => {
  const g = window.__game;
  const run = await import('/js/walk3d/run.js'), core = await import('/js/walk3d/core.js');
  const { gfx, THREE } = await import('/js/gfx/gfx.js'), cfg = await import('/js/config.js'), world = await import('/js/walk3d/world.js');
  g.timeScale = 1e-4;
  const S = () => g.scene._s; const wc = window.__wc = {};
  wc.start = (keepForks) => { g.scene.debug.start(); const w = S().w; if (!keepForks) w.forks = 99; w.flopCD = 1e9; w.whiffT = 1e9; w.dbgCam = !!window.__wcDbg; return true; };
  wc.tod = (t) => t && g.scene.debug.tod(t);
  wc.jump = (type, kind) => { try { g.scene.debug.jump(type, kind); } catch (err) { const a = S().w.active; throw new Error(err.message + ' | active ' + (a && a.type) + ' keys ' + Object.keys(a || {}).join(',') + ' nose ' + (a && a.nose) + ' dirs ' + JSON.stringify(a && a.dirs) + ' | ' + String(err.stack).split('\n').slice(1, 3).join(' ')); } const w = S().w; if (type !== 'fork') w.forks = 99; wc.cur = w.active || w.events[w.evI]; return !!wc.cur; };
  wc.force = () => { const e = S().w.active; if (!e) return; if (e.type === 'park' && e.phase === 'ask') { e.phase = 'enter'; e.at = e.t; } if (e.type === 'bench' && e.phase === 'ask') { e.phase = 'rest'; e.at = e.t; } if (e.type === 'gift' && e.phase === 'ask') {} };
  wc.step = (sec, lead = true) => { const w = S().w; if (window.__wcDbg && !w.dbgG) w.dbgG = []; run.simulate(w, sec, { lead, step: 1 / 15 }); return w.active ? w.active.type + ':' + (w.active.phase || '') : 'none'; };
  wc.walkTo = (frac) => { const w = S().w; const s0 = w.total * frac; w.events.forEach(e => { if (e.s < s0 + 60) { e.done = e.started = e.prepped = true; } }); w.evI = w.events.length; w.active = null; w.prog = w.lastProg = s0; core.wp(w, s0, world.WALK_U + 0.5, w.opos); core.wp(w, s0 + 1.4, world.WALK_U - 0.3, w.dpos); const f = core.frameAt(w, s0); w.oyaw = w.dyaw = w.camHead = Math.atan2(f.tx, f.tz); run.walkUpdate(w, 1 / 30); w.owner.hand(w.hand); w.leash.snapTo(w.hand, core.collarPt(w.d3, new THREE.Vector3())); run.camSnap(w); };
  wc.target = () => {
    const w = S().w, e = w.active; if (!e) return null;
    const V = (p, r, obj) => p ? { p: p.clone(), r, obj } : null;
    if (e.obj && !e.obj.got && !e.obj.lost) return V(e.obj.m.position, 0.12, e.obj.m);
    switch (e.type) {
      case 'puddle': return V(e.pos, 0.45, e.m || e.mesh);
      case 'poop': return e.poop ? V(e.poop.position, 0.1, e.poop) : null;
      case 'friend': return e.k ? V(e.k.dpos.clone().setY(e.k.dpos.y + (e.k.d3 ? e.k.d3.height * 0.5 : 0.2)), e.k.d3 ? e.k.d3.height * 0.5 : 0.25, e.k.d3 && e.k.d3.root) : null;
      case 'pull': return e.c ? V(e.c.position, 0.15, e.c) : null;
      case 'find': return e.pos ? V(e.pos, 0.15, e.spot && e.spot.visible ? e.spot : null) : null;
      case 'sniff': case 'gross': return e.pos ? V(e.pos, 0.15, e.prop || e.m || e.stink || null) : null;
      case 'water': return e.m ? V(e.m.position, 0.15, e.m) : e.pos ? V(e.pos, 0.15) : null;
      case 'gift': return e.npc ? V(e.npc.pos.clone().setY(e.npc.pos.y + 0.9), 0.9, e.npc.p && e.npc.p.root) : null;
      case 'ambient': return e.who ? V(e.who.pos.clone().setY(e.who.pos.y + 0.9), 0.9, e.who.p && e.who.p.root) : e.c ? V(e.c.position, 0.15, e.c) : e.m ? V(e.m.position, 0.2, e.m) : null;
      case 'park': { const b = e.ball; if (b && b.m && (b.state === 'flying' || b.state === 'ground')) return V(b.m.position, 0.08, b.m); const p = e.pals && e.pals[0]; return p ? V(p.n.dpos.clone().setY(p.n.dpos.y + 0.2), 0.2, p.n.d3 && p.n.d3.root) : e.gate ? V(e.gate, 0.2) : null; }
      case 'bench': return e.m ? V(e.m.position.clone().setY(e.m.position.y + 0.4), 0.4, e.m) : null;
      case 'fork': return e.sign ? V(e.sign.position.clone().setY(e.sign.position.y + 1.6), 0.6, e.sign) : null;
      default: return null;
    }
  };
  const rt = {};
  // fraction of `obj` pixels visible (front-most) vs drawn alone; ghosted owner counts as not blocking
  function vis(obj, cam) {
    const r = gfx.renderer, scene = S().w.world.scene, w = S().w;
    const rw = Math.round(240 * cfg.W / cfg.H), rh = 240; if (!rt.t) rt.t = new THREE.WebGLRenderTarget(rw, rh);
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), black = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide });
    const keep = new Set(); obj.traverse(c => keep.add(c));
    const ghost = new Set(); if ((w.ownerFade ?? 1) < 0.5) w.owner.root.traverse(c => ghost.add(c));
    const saved = []; scene.traverse(o => { if (o.isMesh || o.isLine || o.isPoints || o.isSprite) saved.push([o, o.material, o.visible]); });
    const bg = scene.background, fog = scene.fog; scene.background = new THREE.Color(0); scene.fog = null;
    const count = (solo) => { for (const [o] of saved) { if (keep.has(o)) { o.material = white; } else { o.material = black; if (solo || ghost.has(o) || o.isSprite || o.isPoints) o.visible = false; } }
      r.setRenderTarget(rt.t); r.clear(); r.render(scene, cam); const buf = new Uint8Array(rw * rh * 4); r.readRenderTargetPixels(rt.t, 0, 0, rw, rh, buf); r.setRenderTarget(null);
      let n = 0, ys = 1e9, ye = -1, xs = 1e9, xe = -1; for (let i = 0; i < rw * rh; i++) if (buf[i * 4] > 127) { n++; const y = rh - 1 - Math.floor(i / rw), x = i % rw; ys = Math.min(ys, y); ye = Math.max(ye, y); xs = Math.min(xs, x); xe = Math.max(xe, x); }
      for (const [o, m, v] of saved) { o.material = m; o.visible = v; } return { n, box: n ? [xs / rw * cfg.W, ys / rh * cfg.H, xe / rw * cfg.W, ye / rh * cfg.H].map(Math.round) : null }; };
    const solo = count(true), all = count(false);
    scene.background = bg; scene.fog = fog; white.dispose(); black.dispose();
    return { visFrac: solo.n ? +(all.n / solo.n).toFixed(2) : 0, scrFrac: +(solo.n / (rw * rh)).toFixed(3), box: solo.box };
  }
  wc.camState = () => { const w = S().w, c = w.rig.camera; c.updateMatrixWorld(); const d = new THREE.Vector3(); c.getWorldDirection(d); const tg = wc.target(); const P = v => gfx.toLogical(v, { x: 0, y: 0 }); const dp = P(new THREE.Vector3(w.dpos.x, w.dpos.y + (w.d3.height || 0.4) * 0.6, w.dpos.z)); const tp = tg ? P(tg.p) : null; return { pos: c.position.toArray(), dir: d.toArray(), dog: [dp.x, dp.y], tgt: tp ? [tp.x, tp.y] : null, fade: w.ownerFade ?? 1, leash: w.leashFade ?? 1 }; };
  wc.measure = () => {
    const w = S().w, cam = w.rig.camera; cam.updateMatrixWorld();
    const W = cfg.W, H = cfg.H, safe = { x0: 0, x1: W, y0: 205, y1: H - 222 };
    const P = (v) => gfx.toLogical(v, { x: 0, y: 0, behind: false });
    const ins = (p) => !p.behind && p.x >= safe.x0 && p.x <= safe.x1 && p.y >= safe.y0 && p.y <= safe.y1;
    const e = w.active, tg = wc.target();
    const dv = vis(w.d3.root, cam);
    const hp = w.hand ? P(w.hand) : { behind: true }, handOn = !hp.behind && hp.x > 0 && hp.x < W && hp.y > 0 && hp.y < H;
    const res = { ev: e ? e.type + ':' + (e.kind || '') + ':' + (e.phase || '') : 'none', evOK: !wc.want || (!!e && e.type === wc.want),
      ownerHidden: !!w.ownerHidden || !w.owner.root.visible, leashAir: !w.owner.root.visible && w.leash.mesh.visible && handOn, rejoin: !!w.rejoin, fade: +(w.ownerFade ?? 1).toFixed(2), leashF: +(w.leashFade ?? 1).toFixed(2), camDist: +cam.position.distanceTo(w.dpos).toFixed(2), dogVis: dv.visFrac, dogScr: dv.scrFrac, dogBox: dv.box };
    const ov = vis(w.owner.root, cam); res.ownerScr = ov.scrFrac; const lv = w.leash.mesh.visible ? vis(w.leash.mesh, cam) : { scrFrac: 0 }; res.leashScr = lv.scrFrac;
    if (tg) { const c = P(tg.p); res.tgtIn = ins(c); res.tgtXY = [Math.round(c.x), Math.round(c.y)]; if (tg.obj) { const tv = vis(tg.obj, cam); res.tgtVis = tv.visFrac; res.tgtScr = tv.scrFrac; res.tgtBox = tv.box;
      // the target's whole drawn box inside the clear area (not just its middle): under the top bar or the panel is out
      res.tgtBoxIn = !!tv.box && tv.box[0] >= safe.x0 && tv.box[2] <= safe.x1 && tv.box[1] >= safe.y0 && tv.box[3] <= safe.y1; } }
    // the dog cut by a screen edge, the top bar or the bottom panel
    res.dogEdge = !dv.box || dv.box[0] <= 2 || dv.box[2] >= W - 2 || dv.box[1] <= safe.y0 || dv.box[3] >= safe.y1;
    // inside geometry? ray from camera along view hits something within 0.3
    const rc = new THREE.Raycaster(); const dir = new THREE.Vector3(); cam.getWorldDirection(dir); rc.set(cam.position, dir); rc.near = 0; rc.far = 0.25; rc.camera = cam; const hits = rc.intersectObjects(w.world.scene.children.filter(o => !o.isSprite), true).filter(h => h.object.isMesh && !h.object.isSkinnedMesh && h.object.visible && !w.owner.root.getObjectById(h.object.id) && h.object !== w.leash.mesh); res.nearHit = hits.length ? (hits[0].object.name || hits[0].object.type) : null;
    if (w.dbgG) { res.guards = [...new Set(w.dbgG.map(g => g.replace(/[0-9.]+$/, '')))].join(','); res.ev2 = w.evDbg; res.cd = w.camDbg; const st = w.rig.state; res.st = [st.yaw, st.pitch, st.dist, st.target.x - w.dpos.x, st.target.y - w.dpos.y, st.target.z - w.dpos.z].map(v => +v.toFixed(2)); res.gl = [w.rig.goal.dist, w.rig.goal.target.y - w.dpos.y].map(v => +v.toFixed(2)); w.dbgG = []; }
    return res;
  };
}, {});
// ---- the zebra-crossing walk-back: put on the far pavement mid-street, hands off, and watch the camera bring you back
if (args.zebra) {
  const rep2 = [];
  await page.evaluate(() => window.__wc.start(false)); await page.evaluate(t => window.__wc.tod(t), args.tod || null);
  await page.evaluate(() => window.__wc.walkTo(0.3));
  await page.evaluate(async () => { const w = window.__game.scene._s.w; const core = await import('/js/walk3d/core.js'), world = await import('/js/walk3d/world.js'), run = await import('/js/walk3d/run.js'); let s0 = w.prog + 6; for (let k = 0; k < 300; k++, s0 += 1) { const q = core.wp(w, s0, -world.WALK_U); if (!world.nearJunction(q.x, q.z, 14)) break; } core.wp(w, s0, -world.WALK_U - 0.3, w.opos); core.wp(w, s0 + 1.2, -world.WALK_U - 0.6, w.dpos); w.prog = w.lastProg = Math.max(w.prog, s0 - 2); w.leadTo = null; w.touchT = -99; run.walkUpdate(w, 1 / 30); w.owner.hand(w.hand); run.camSnap(w); });
  let prev = null, maxDeg = 0, k = 0;
  for (let i = 0; i < 40 * 15 && k < 40; i++) {
    await page.evaluate(() => window.__wc.step(1 / 15, false));
    const cs = await page.evaluate(() => window.__wc.camState()); if (prev) maxDeg = Math.max(maxDeg, Math.acos(Math.min(1, prev.dir[0] * cs.dir[0] + prev.dir[1] * cs.dir[1] + prev.dir[2] * cs.dir[2])) * 180 / Math.PI); prev = cs;
    if (i % 15 === 14) {
      const rj = await page.evaluate(() => !!window.__game.scene._s.w.rejoin);
      if (!rj && k > 0 && rep2.some(r => r.rejoin)) break;
      if (!rj && i < 20 * 15) continue; // (waiting for the walk-back to start)
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const m = await page.evaluate(() => window.__wc.measure()); m.t = +(i / 15).toFixed(1); m.jerk = { degPerFrame: +maxDeg.toFixed(1), mPerFrame: 0, dogPx: 0, tgtPx: 0 }; maxDeg = 0;
      rep2.push(m); if (k % 3 === 0) await page.screenshot({ path: path.join(out, `${tag}_zebra_${k}.png`) }); k++;
      console.log('zebra'.padEnd(12), 't' + m.t, JSON.stringify(m));
    }
  }
  fs.writeFileSync(path.join(out, `${tag}_zebra.json`), JSON.stringify({ zebra: rep2 }, null, 1));
  await browser.close(); server.close(); process.exit(0);
}
const plan = { walk: [3, 6, 9], idle: [3, 4.5, 6], puddle: [2.5, 3.5, 5], poop: [2.5, 5, 6, 7, 8], friend: [2.5, 5, 8, 11], pull: [2.5, 3.5, 4.5], find: [2.5, 3.5, 6], sniff: [2.5, 3.5, 6], gross: [2.5, 3.5, 5], water: [2.5, 3.5, 6], gift: [2.5, 3.5, 6], ambient: [2.5, 3.5, 4.5], park: [2.5, 5, 9, 13, 18], bench: [2.5, 5, 8], fork: [2.5, 3.5, 4.5] };
const report = {};
for (const T of TYPES) try {
  const [type, kind] = T.split(':'); const nm = T.replace(':', '-');
  await page.evaluate(k => window.__wc.start(k), type === 'fork'); await page.evaluate(t => window.__wc.tod(t), args.tod || null);
  if (type === 'walk' || type === 'idle') await page.evaluate(() => window.__wc.walkTo(0.3));
  else { await page.evaluate(([t, k]) => window.__wc.jump(t, k), [type, kind]); await page.evaluate(t => window.__wc.tod(t), args.tod || null);
    let st = ''; for (let i = 0; i < 40; i++) { st = await page.evaluate(() => window.__wc.step(0.5, true)); if (!st.startsWith('none')) break; }
    if (st.startsWith('none')) { console.log(nm, 'never started'); continue; } await page.evaluate(() => window.__wc.force()); }
  await page.evaluate(t => { window.__wc.want = t === 'walk' || t === 'idle' ? null : t; }, type);
  const samples = []; let tPrev = 0;
  // the first 2 s of the moment, every frame: the biggest swing of the view (the start of a moment is where cuts hide)
  { let prev = null, mx = 0; for (let i = 0; i < 30; i++) { await page.evaluate(([lead]) => window.__wc.step(1 / 15, lead), [type !== 'idle' && type !== 'bench']); const cs = await page.evaluate(() => window.__wc.camState()); if (prev) mx = Math.max(mx, Math.acos(Math.min(1, prev.dir[0] * cs.dir[0] + prev.dir[1] * cs.dir[1] + prev.dir[2] * cs.dir[2])) * 180 / Math.PI); prev = cs; } tPrev = 2; samples.first2 = +mx.toFixed(1); const gd = await page.evaluate(() => { const w = window.__game.scene._s.w, g = (w.dbgG || []).join(' '); w.dbgG = window.__wcDbg ? [] : null; return g; }); console.log(nm.padEnd(12), 'first 2 s: max swing', mx.toFixed(1), 'deg/frame', gd ? 'guards: ' + gd.slice(0, 300) : ''); }
  for (const [k, ts] of (plan[type] || [1.5, 3, 5]).entries()) {
    await page.evaluate(([dt, lead]) => window.__wc.step(dt, lead), [ts - tPrev, type !== 'idle' && type !== 'bench']); tPrev = ts;
    // burst: 12 consecutive 1/15 s frames, track camera + screen positions
    const burst = []; for (let i = 0; i < 12; i++) { await page.evaluate(([lead]) => window.__wc.step(1 / 15, lead), [type !== 'idle' && type !== 'bench']); burst.push(await page.evaluate(() => window.__wc.camState())); if (args.bs && args.bs.split(',').includes(nm + '@' + k)) { await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.screenshot({ path: path.join(out, `${tag}_${nm}_${k}_b${String(i).padStart(2,'0')}.png`) }); } }
    tPrev += 12 / 15;
    let maxAng = 0, maxMove = 0, maxDogJ = 0, maxTgtJ = 0;
    for (let i = 1; i < burst.length; i++) { const a = burst[i - 1], b = burst[i]; const dot = a.dir[0] * b.dir[0] + a.dir[1] * b.dir[1] + a.dir[2] * b.dir[2]; maxAng = Math.max(maxAng, Math.acos(Math.min(1, dot)) * 180 / Math.PI); maxMove = Math.max(maxMove, Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2])); maxDogJ = Math.max(maxDogJ, Math.hypot(a.dog[0] - b.dog[0], a.dog[1] - b.dog[1])); if (a.tgt && b.tgt) maxTgtJ = Math.max(maxTgtJ, Math.hypot(a.tgt[0] - b.tgt[0], a.tgt[1] - b.tgt[1])); }
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const m = await page.evaluate(() => window.__wc.measure()); m.t = ts; m.jerk = { degPerFrame: +maxAng.toFixed(1), mPerFrame: +maxMove.toFixed(2), dogPx: Math.round(maxDogJ), tgtPx: Math.round(maxTgtJ), fades: burst.map(b => +b.fade.toFixed(2)).join(',') };
    samples.push(m); await page.screenshot({ path: path.join(out, `${tag}_${nm}_${k}.png`) });
    console.log(nm.padEnd(12), 't' + ts, JSON.stringify(m));
  }
  report[nm] = samples; report[nm + '#first2'] = [{ first2: samples.first2 }];
  fs.writeFileSync(path.join(out, `${tag}.json`), JSON.stringify(report, null, 1));
} catch (err) { console.log(T, 'FAILED:', String(err).split('\n')[0]); errors.push(T + ': ' + String(err).split('\n')[0]); }
fs.writeFileSync(path.join(out, `${tag}.json`), JSON.stringify(report, null, 1));
if (errors.length) console.log('ERRORS', errors.slice(0, 5));
await browser.close(); server.close();
