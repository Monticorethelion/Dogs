// Walk "never stranded" check: proves every bit of the 3D town you can stand on links back to your loop.
// Usage: node tools/walkcheck.mjs [--out /tmp/wcheck] [--live 1] [--shots 1]
//  static:  - every junction arm has a painted zebra crossing (arms at a tight angle share one)
//           - every crossing can be walked across (kerb to kerb) under the same rules as the game (clampWalk)
//           - both pavements of every street are linked to each other on foot
//           - flood fill of everything you can stand on: any island that is cut off from the streets is listed
//  map:     - real touches: "Last walk" takes every loop this dog could draw, and refuses one that is too long for it;
//             a double tap on "Last walk" or "Surprise" leaves the loop alone;
//             a finished walk leaves no textures behind
//  meet:    - while your dog meets a neighbour's, the camera's sight lines never test a skinned (bone-bent) body: each
//             one costs tens of milliseconds. The other dog and its person must still count as in the way
//  live:    - a loop past the Waggle Café with its bowl across the road: you go over on a zebra crossing, drink, and
//             walk back over it on your own; then the walk carries on to home
//           - dropped on the far pavement mid-street, or in the middle of the park, standing still: you're walked back
//             to your loop over a crossing
//           - auto-walk: hands off from the door on several loops (out-and-back, café, park), you're walked home with
//             every moment over by itself, never on the road off a crossing; free roam by real touches (drag, tap) then
//             back to the route after a short pause; every choice gives up and carries on after ~9 s
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') && a.push([v.slice(2), arr[i + 1]]), a), []));
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)), 'game');
const out = args.out || '/tmp/wcheck'; fs.mkdirSync(out, { recursive: true });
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
await page.goto(`http://localhost:${port}/index.html?demo=basic&scene=walk`);
await page.waitForTimeout(2500);
let fails = 0;
const report = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };

// ------------------------------------------------------------------ static
const st = args.static === '0' ? null : await page.evaluate(async () => {
  const W = await import('/js/walk3d/world.js'), N = await import('/js/walk3d/nav.js'), town = await import('/js/walk/town.js');
  const r = { arms: 0, armsCovered: 0, armsOldPainted: 0, crossings: W.CROSSINGS.length, crossFail: [], edgeFail: [], edges: 0 };
  // 1) every street that meets a junction has its own crossing there (the old rule painted none on either of two
  //    streets meeting at a tight angle), both ends of it on clear pavement, and no two crossings' paint touching
  r.overlaps = []; r.badEnds = [];
  for (const [id, n] of Object.entries(town.NODES)) {
    const w = W.toWorld(n.x, n.y);
    const dirs = (town.ADJ[id] || []).map(m => { const q = town.edgePoint(id, m, 0.05), qw = W.toWorld(q.x, q.y); return Math.atan2(qw.x - w.x, qw.z - w.z); });
    for (const [k, m] of (town.ADJ[id] || []).entries()) {
      r.arms++;
      const da = dirs[k]; if (!dirs.some(db => db !== da && Math.abs(Math.atan2(Math.sin(db - da), Math.cos(db - da))) < 0.95)) r.armsOldPainted++;
      if (W.CROSSINGS.some(c => c.node === id && c.edge === town.edgeKey(id, m))) r.armsCovered++;
    }
  }
  const seg = (c) => { const nx = -c.az, nz = c.ax, L = c.paintHalf + 0.3; return [{ x: c.x + nx * L, z: c.z + nz * L }, { x: c.x - nx * L, z: c.z - nz * L }]; };
  const sd = (a, b, c, d) => { const pd = (p, q, r2) => { const dx = r2.x - q.x, dz = r2.z - q.z, l2 = dx * dx + dz * dz || 1; let t = ((p.x - q.x) * dx + (p.z - q.z) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t; return Math.hypot(p.x - q.x - dx * t, p.z - q.z - dz * t); }; const o = (p, q, r2) => (q.x - p.x) * (r2.z - p.z) - (q.z - p.z) * (r2.x - p.x); if (o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) return 0; return Math.min(pd(a, c, d), pd(b, c, d), pd(c, a, b), pd(d, a, b)); };
  for (let i = 0; i < W.CROSSINGS.length; i++) {
    const c = W.CROSSINGS[i], [A, B] = seg(c);
    for (const e of [A, B]) { const nx = -c.az, nz = c.ax, sg = Math.sign((e.x - c.x) * nx + (e.z - c.z) * nz), q = { x: c.x + nx * sg * (W.KERB_U + 0.6), z: c.z + nz * sg * (W.KERB_U + 0.6) }; if (W.nearestStreet(q.x, q.z, {}).d < W.KERB_U || !W.walkable(q.x, q.z)) r.badEnds.push(c.node || 'mid'); }
    for (let j = i + 1; j < W.CROSSINGS.length; j++) { const [C2, D2] = seg(W.CROSSINGS[j]); if (sd(A, B, C2, D2) < 1.2) r.overlaps.push((c.node || 'mid') + '/' + (W.CROSSINGS[j].node || 'mid')); }
  }
  // 2) each crossing: kerb to kerb on foot
  for (const c of W.CROSSINGS) {
    const nx = -c.az, nz = c.ax, L = c.paintHalf + 1.2;
    const A = { x: c.x + nx * L, z: c.z + nz * L }, B = { x: c.x - nx * L, z: c.z - nz * L };
    const p = N.navPath(A, (x, z) => Math.hypot(x - B.x, z - B.z) < 0.9, { radius: 14, step: 0.4 });
    if (!p) r.crossFail.push({ node: c.node, x: +c.x.toFixed(1), z: +c.z.toFixed(1) });
  }
  // 3) both pavements of every street link up, and never by a silly detour: from points every 5 m along every street
  //    (both sides), the legal way straight across is at most twice the walk to the nearest crossing + 10 m
  r.detours = []; r.samples = 0; r.worst = 0;
  const crossPts = W.CROSSINGS.map(c => ({ x: c.x, z: c.z })).concat(Object.values(town.NODES).map(n => W.toWorld(n.x, n.y)));
  for (const [a, b] of town.EDGES) {
    r.edges++;
    const L = town.edgeLen(a, b) * W.S;
    for (let d = 3; d < L - 3; d += 5) for (const side of [1, -1]) {
      const t = d / L, q0 = town.edgePoint(a, b, t), q1 = town.edgePoint(a, b, Math.min(1, t + 0.01)), p0 = W.toWorld(q0.x, q0.y), p1 = W.toWorld(q1.x, q1.y);
      const dx = p1.x - p0.x, dz = p1.z - p0.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l * side, nz = dx / l * side;
      const A = { x: p0.x + nx * W.WALK_U, z: p0.z + nz * W.WALK_U }, B = { x: p0.x - nx * W.WALK_U, z: p0.z - nz * W.WALK_U };
      if (!N.passable(A.x, A.z) || !N.passable(B.x, B.z) || W.nearestStreet(A.x, A.z, {}).d < W.KERB_U || W.nearestStreet(B.x, B.z, {}).d < W.KERB_U) continue;
      r.samples++;
      const p = N.navPath(A, (x, z) => Math.hypot(x - B.x, z - B.z) < 1.0, { hint: B });
      if (!p) { r.edgeFail.push(a + b + '@' + Math.round(d)); continue; }
      let len = 0, prev = A; for (const q of p) { len += Math.hypot(q.x - prev.x, q.z - prev.z); prev = q; }
      const dc = Math.min(...crossPts.map(c => Math.hypot(c.x - A.x, c.z - A.z))), allow = 2 * dc + 10 + Math.hypot(B.x - A.x, B.z - A.z);
      r.worst = Math.max(r.worst, len / allow);
      if (len > allow) r.detours.push(`${a}${b}@${Math.round(d)}${side > 0 ? '+' : '-'}: ${Math.round(len)} m (crossing ${Math.round(dc)} m away)`);
      r.maxDetour = Math.max(r.maxDetour || 0, len);
    }
  }
  // 3b) one rule set: from every open path-search cell within 16 m of a junction, the walking code (clampWalk, in
  //     small steps) really reaches each open neighbour. A mismatch is a spot the search plans through but you get
  //     pinned at (the old blocked sliver between a junction and a zebra set a few metres out)
  {
    const ST = 0.5, X0 = -125, Z0 = -145; let pairs = 0; r.mismatch = []; r.mismatchN = 0;
    for (const [id, n] of Object.entries(town.NODES)) {
      const c = W.toWorld(n.x, n.y), op = (i, j) => N.navOpenAt(X0 + i * ST, Z0 + j * ST);
      const i0 = Math.round((c.x - 16 - X0) / ST), i1 = Math.round((c.x + 16 - X0) / ST), j0 = Math.round((c.z - 16 - Z0) / ST), j1 = Math.round((c.z + 16 - Z0) / ST);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        if (!op(i, j)) continue;
        for (const [di, dj] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
          if (!op(i + di, j + dj) || (di && dj && (!op(i + di, j) || !op(i, j + dj)))) continue;
          pairs++;
          const a = { x: X0 + i * ST, z: Z0 + j * ST }, b = { x: X0 + (i + di) * ST, z: Z0 + (j + dj) * ST };
          for (const [p, q] of [[a, b], [b, a]]) {
            const v = { x: p.x, z: p.z };
            for (let k = 0; k < 12; k++) { const dx = q.x - v.x, dz = q.z - v.z, d = Math.hypot(dx, dz); if (d < 0.02) break; const sp = Math.min(d, 0.1); v.x += dx / d * sp; v.z += dz / d * sp; W.clampWalk(v); }
            if (Math.hypot(v.x - q.x, v.z - q.z) > 0.15) { r.mismatchN++; if (r.mismatch.length < 6) r.mismatch.push(`${id}(${p.x},${p.z})`); }
          }
        }
      }
    }
    r.pairs = pairs;
  }
  // 4) islands: flood fill the whole town
  const step = 0.8, X0 = -110, Z0 = -130, NX = Math.ceil(220 / step), NZ = Math.ceil(260 / step);
  const open = new Uint8Array(NX * NZ), comp = new Int32Array(NX * NZ).fill(-1);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) open[j * NX + i] = N.passable(X0 + i * step, Z0 + j * step) ? 1 : 0;
  const sizes = [], cents = [];
  for (let k0 = 0; k0 < open.length; k0++) {
    if (!open[k0] || comp[k0] >= 0) continue;
    const id = sizes.length, q = [k0]; comp[k0] = id; let n = 0, sx = 0, sz = 0;
    while (q.length) {
      const k = q.pop(), i = k % NX, j = (k - i) / NX; n++; sx += X0 + i * step; sz += Z0 + j * step;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue; const kk = b * NX + a; if (open[kk] && comp[kk] < 0) { comp[kk] = id; q.push(kk); } }
    }
    sizes.push(n * step * step); cents.push({ x: +(sx / n).toFixed(1), z: +(sz / n).toFixed(1) });
  }
  const main = sizes.indexOf(Math.max(...sizes));
  r.islands = sizes.map((a, i) => ({ a: +a.toFixed(1), ...cents[i] })).filter((c, i) => i !== main && c.a >= 3);
  r.mainArea = Math.round(sizes[main]);
  return r;
});
if (st) {
report('every street at every junction has its own zebra crossing', st.armsCovered === st.arms, `${st.armsCovered}/${st.arms} arms (old rule painted ${st.armsOldPainted}/${st.arms}); ${st.crossings} crossings`);
report('no crossings painted over each other, both ends on clear pavement', !st.overlaps.length && !st.badEnds.length, `${st.overlaps.length ? 'overlaps ' + st.overlaps.join(' ') : ''} ${st.badEnds.length ? 'bad ends ' + st.badEnds.join(' ') : ''}`);
report('one rule set: every step the path search plans near a junction, the walking code allows', !st.mismatchN, `${st.pairs} cell pairs near junctions${st.mismatchN ? '; ' + st.mismatchN + ' blocked, e.g. ' + st.mismatch.join(' ') : ''}`);
report('every crossing can be walked kerb to kerb', !st.crossFail.length, st.crossFail.length ? JSON.stringify(st.crossFail) : '');
report('across any street from anywhere: linked, and no silly detours', !st.edgeFail.length && !st.detours.length, `${st.samples} spots; ${st.edgeFail.length ? 'cut off: ' + st.edgeFail.join(' ') + '; ' : ''}${st.detours.length ? 'detours: ' + st.detours.slice(0, 6).join('; ') : 'worst ' + (st.worst * 100 | 0) + '% of the allowance'}`);
// an island is only a trap if something can put you on it: every event spot sits on your own pavement or in the park
// (checked live below), and clampWalk never lets you step onto one, so islands are listed for information
console.log(`INFO  ground you can stand on: main area ${st.mainArea} m²${st.islands.length ? '; cut-off islands nothing can take you to (the sand past the grass verge of Shore Road): ' + JSON.stringify(st.islands) : ', no islands'}`);
}

// ------------------------------------------------------------------ the map, with real touches (with --only: letter M)
if (!args.only || args.only.includes('M')) {
  const q = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true });
  q.on('pageerror', e => errors.push(String(e))); await q.goto(`http://localhost:${port}/index.html?demo=basic&scene=walk`);
  await q.waitForFunction(() => window.__game && window.__game.scene);
  const loops = await q.evaluate(async () => {
    const T = window.__town = await import('/js/walk/town.js'), { makeDog } = await import('/js/state.js'), g = window.__game, H = T.HOME;
    g.state.dogs = [['Pip', 2], ['Rex', 30]].map(([name, ageMonths]) => makeDog({ name, breed: 'mutt', ageMonths }, g.now())); g.state.activeDogId = g.state.dogs[0].id; g.go('walk');
    // loops a finger can draw for the puppy (1520 m at most) that only pass the limit on the way home: by the last street, or by the
    // last two when a quick finger skips the corner; and a loop that is over the limit well before the way home
    const r = {}, far = q => T.routeMetres(q) > 1520;
    const grow = q => {
      const last = q.at(-1), home = T.hasEdge(last, H) ? [H] : T.shortestPath(last, H).slice(1), all = [...q, ...home];
      if (q.length > 3 && !far(q) && home.length < 3 && far(all)) { if (home.length < 2) r.street ??= all; else if (far([...q, home[0]])) r.corner ??= all; }
      if (q.length > 4 && far(q.slice(0, -1)) && T.routeMetres(all) < 3000 && home.length < 2) r.long ??= all;
      if (q.length < 9 && T.routeMetres(q) < 2600) for (const n of T.ADJ[last]) if (!q.includes(n)) grow([...q, n]);
    };
    grow([H]); return r;
  });
  const css = p => q.evaluate(([x, y]) => { const g = window.__game, c = g.canvas.getBoundingClientRect(); return { x: c.left + x / 540 * c.width, y: c.top + y / g.H * c.height }; }, p);
  const frames = () => q.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const tapAt = async p => { const c = await css(p); await q.touchscreen.tap(c.x, c.y); await frames(); };
  const spot = async id => { await q.waitForFunction(id => window.__game.ui.buttons.some(b => b.id === id && !b.disabled), id, { timeout: 9000 }); return q.evaluate(id => { const b = window.__game.ui.buttons.find(b => b.id === id); return [b.x + b.w / 2, b.y + b.h / 2]; }, id); };
  const tap = async id => tapAt(await spot(id)), dog = i => q.evaluate(i => { const c = window.__game.scene._s.chips[i]; return [c.x + c.w / 2, c.y + c.h / 2]; }, i).then(tapAt);
  const route = () => q.evaluate(() => window.__game.scene._s.route.join('')), said = () => q.evaluate(() => (window.__game.scene._s.note || {}).msg || '');
  const cdp = await q.context().newCDPSession(q), send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const draw = async ids => { // from corner to corner on the map (the same place as mapRect() in scenes/walk.js)
    const pts = await q.evaluate(ids => { const T = window.__town, top = 190, room = window.__game.H - 104 - 132 - top, s = Math.min(520 / T.MAP_W, room / T.MAP_H); return ids.map(id => [(540 - T.MAP_W * s) / 2 + T.NODES[id].x * s, top + (room - T.MAP_H * s) / 2 + T.NODES[id].y * s]); }, ids);
    for (const [i, p] of pts.entries()) { await send(i ? 'touchMove' : 'touchStart', [await css(p)]); await frames(); }
    await send('touchEnd', []); await frames();
  };
  // set off on the loop just drawn, turn back at the door (the map still shows the loop) and clear the map
  const setOff = async () => { await tap('walk_go'); await tap('walk_end'); await tap('dlg_home'); await tap('walk_clear'); };
  for (const [how, ids] of [['by the last street', loops.street], ['past a skipped corner', loops.corner]]) {
    await dog(0); await draw(how.includes('skipped') ? [...ids.slice(0, -2), ids.at(-1)] : ids); const drawn = await route(); await setOff(); await tap('walk_last'); const again = await route();
    report(`"Last walk" takes the loop this dog has just set off on (over the limit only on the way home, ${how})`, drawn === ids.join('') && again === drawn, JSON.stringify({ drawn, again, said: await said() }));
    if (again) await tap('walk_clear');
  }
  await dog(1); await draw(loops.long); const long = await route(); await setOff(); await dog(0); await tap('walk_last');
  report('"Last walk" still refuses a loop that is too long for a younger dog', long === loops.long.join('') && !await route() && /too long for Pip/.test(await said()), JSON.stringify({ long, said: await said() }));
  // a double tap: the first tap fills the map, and the button that takes its place must not get the second one
  await dog(1);
  for (const [id, name, next] of [['walk_last', 'Last walk', 'walk_undo'], ['walk_clear', 'Surprise', 'walk_clear']]) {
    const c = await css(await spot(id)); await q.touchscreen.tap(c.x, c.y); await frames(); const once = await route(); await q.waitForTimeout(80); await q.touchscreen.tap(c.x, c.y); await frames(); const twice = await route();
    await q.waitForTimeout(700); await tap(next); const later = await route();
    report(`a double tap on "${name}" keeps the whole loop, and ${next === 'walk_undo' ? 'Undo' : 'Clear'} works a moment later`, once.length > 3 && twice === once && later === (next === 'walk_undo' ? once.slice(0, -1) : ''), JSON.stringify({ once, twice, later }));
    if (later) await tap('walk_clear');
    await q.waitForTimeout(700);
  }
  // a walk that is over gives its graphics memory back: the same short walk three times, really drawn
  const kept = [];
  for (let k = 0; k < 3; k++) {
    await tap('walk_last'); await tap('walk_go'); await spot('walk_end'); await q.waitForTimeout(1000); await tap('walk_end'); await tap('dlg_home'); await tap('walk_clear');
    kept.push(await q.evaluate(() => { const m = window.__game.gfx.renderer.info.memory; return { textures: m.textures, geometries: m.geometries }; }));
  }
  report('a finished walk leaves no textures behind (after the first and the third walk)', kept[2].textures <= kept[0].textures, JSON.stringify(kept));
  await q.close();
}
// ------------------------------------------------------------------ meet
if (args.meet !== '0') {
  const q = await browser.newPage({ viewport: { width: 412, height: 915 }, hasTouch: true });
  await q.goto(`http://localhost:${port}/index.html?demo=basic&scene=walk`); await q.waitForTimeout(2500);
  const r = await q.evaluate(async () => {
    const g = window.__game; g.timeScale = 1e-4;
    const THREE = await import('/vendor/three/three.module.min.js'), run = await import('/js/walk3d/run.js'), D = g.scene.debug, real = THREE.SkinnedMesh.prototype.raycast;
    let skinned = 0; THREE.SkinnedMesh.prototype.raycast = function (...a) { skinned++; return real.apply(this, a); };
    D.start(); D.jump('friend'); const w = D.w, e = w.active, seen = new Set();
    for (let t = 0; t < 25 && !(e.phase === 'chat' && e.t - e.at > 2); t += 1 / 15) { run.simulate(w, 1 / 15, { step: 1 / 15 }); seen.add(e.phase); }
    const during = skinned, k = e.k; w.world.scene.updateMatrixWorld();
    // is it on the line from your dog's chest to a lens just behind it, by the camera's own list of things in the way?
    const inWay = (root, at) => {
      const from = w.dpos.clone(); from.y += w.d3.height * 0.6; const dir = at.clone().sub(from), L = dir.length() + 0.5;
      const hits = new THREE.Raycaster(from, dir.normalize(), 0.06, L).intersectObjects(w._vb, false);
      return hits.some(h => { for (let o = h.object; o; o = o.parent) if (o === root) return true; return false; });
    };
    const chest = k.dpos.clone(); chest.y += k.d3.height * 0.5; const head = k.p.head(chest.clone());
    return { phases: [...seen].join(), skinned: during, dog: inWay(k.d3.root, chest), person: inWay(k.p.root, head) };
  });
  report("meeting a neighbour's dog: no sight line tests a skinned body", /chat/.test(r.phases) && r.skinned === 0, JSON.stringify(r));
  report('meeting a neighbour\'s dog: the other dog and its person still count as in the way', r.dog && r.person);
  await q.close();
}
// ------------------------------------------------------------------ live
if (args.live !== '0') {
  await page.evaluate(async () => {
    const g = window.__game; g.timeScale = 1e-4;
    const run = await import('/js/walk3d/run.js'), core = await import('/js/walk3d/core.js'), W = await import('/js/walk3d/world.js'), town = await import('/js/walk/town.js');
    const D = () => g.scene.debug;
    window.__lc = {
      // a loop past the café, both ways round: use the one whose bowl is across the road
      cafeAcross() {
        const cn = town.PLACES.cafe.node, there = town.shortestPath(town.HOME, cn), back = town.shortestPath(cn, town.HOME);
        const loops = [there.concat(back.slice(1)), there.concat(back.slice(1)).reverse()];
        for (const nb of Object.keys(town.NODES)) { const a = town.shortestPath(town.HOME, nb), b = a && town.shortestPath(nb, cn); if (a && b) { const r = a.concat(b.slice(1)).concat(back.slice(1)); if (new Set(r.slice(0, -1)).size === r.length - 1) loops.push(r, r.slice().reverse()); } }
        for (const r of loops) { D().start(r); const w = D().w; const e = w.events.find(ev => ev.type === 'water' && ev.cafe); if (e && e.crossS != null) return r.join(''); }
        return null;
      },
      info() {
        const w = D().w; const pr = w.path.project(w.opos.x, w.opos.z, w.prog - 15, w.prog + 25), f = w.path.at(pr.s, {});
        let lane = 1e9; for (let s = Math.max(0, w.prog - 10); s < Math.min(w.total, w.prog + 30); s += 0.4) { const q = core.wp(w, s, W.WALK_U); lane = Math.min(lane, Math.hypot(q.x - w.opos.x, q.z - w.opos.z)); }
        return { lane: +lane.toFixed(2), prog: +w.prog.toFixed(1), total: +w.total.toFixed(1), u: +((w.opos.x - f.x) * f.nx + (w.opos.z - f.z) * f.nz).toFixed(2), d: +pr.d.toFixed(1), act: w.active ? w.active.type + ':' + (w.active.phase || '') : '', rejoin: !!w.rejoin, stray: w.stray || '', ending: !!w.ending };
      },
      // simulate, counting frames where you stand on the road away from any crossing or junction
      sim(sec, lead) {
        // jay: frames on the road away from any crossing, junction or your own lane; off: frames on ground you can't
        // stand on (gardens, houses, sea); snaps: frames where you jumped more than 0.5 m in one 1/15 s step (a pop back to a kerb; walking is ~0.1 m)
        const w = D().w; let jay = 0, n = 0, off = 0, snaps = 0;
        for (let t = 0; t < sec && !w.disposed && !w.done; t += 1 / 15) {
          const px = w.opos.x, pz = w.opos.z;
          run.simulate(w, 1 / 15, { lead, step: 1 / 15 }); n++;
          const ns = W.nearestStreet(w.opos.x, w.opos.z, {});
          if (ns.d < W.ROAD_HW - 0.2 && !W.canCross(w.opos.x, w.opos.z) && !w.laneOK(w.opos.x, w.opos.z)) jay++;
          if (!W.walkable(w.opos.x, w.opos.z)) off++;
          if (Math.hypot(w.opos.x - px, w.opos.z - pz) > 0.5) { snaps++; if (!window.__snapLog) window.__snapLog = []; window.__snapLog.push([+px.toFixed(2), +pz.toFixed(2), +w.opos.x.toFixed(2), +w.opos.z.toFixed(2), w.active ? w.active.type + ':' + (w.active.phase || '') : '-', !!w.rejoin, !!w.ownerSit, +W.nearestStreet(px, pz, {}).d.toFixed(2)]); }
        }
        return { jay, n, off, snaps };
      },
      dropAt(kind) {
        const w = D().w;
        if (w.active) { w.active.finish = true; run.walkUpdate(w, 1 / 30); }
        for (const ev of w.events) if (!ev.started) { ev.started = ev.done = ev.skipped = true; } w.evI = w.events.length;
        let s = w.prog + 10;
        if (kind === 'across') { // mid-street, well away from junctions
          for (let k = 0; k < 400; k++, s += 1) { const p = core.wp(w, s, -W.WALK_U); if (!W.nearJunction(p.x, p.z, 14)) break; }
          core.wp(w, s, -W.WALK_U, w.opos); core.wp(w, s + 0.6, -W.WALK_U + 0.6, w.dpos);
        } else { // in the park
          const P = W.toWorld ? w.world.park : null; w.opos.set(P.x, 0, P.z); w.dpos.set(P.x + 0.8, 0, P.z);
        }
        w.prog = w.lastProg = Math.max(w.prog, w.path.project(w.opos.x, w.opos.z).s - 2);
        w.leadTo = null; w.fingerLead = false; w.strayT = 0; w.rejoin = null;
        w.owner.hand(w.hand); w.leash.snapTo(w.hand, core.collarPt(w.d3, new THREE.Vector3())); run.camSnap(w);
        return this.info();
      },
    };
    const { THREE } = await import('/js/gfx/gfx.js'); window.THREE = THREE; window.__run = run; Object.assign(window, { W, town, core });
  });
  const shot = async (name) => { if (args.shots) { await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.screenshot({ path: path.join(out, name + '.png') }); } };

  // A) the café across the road
  const loop = await page.evaluate(() => window.__lc.cafeAcross());
  report('found a loop with the café bowl across the road', !!loop, loop || '');
  if (loop) {
    await page.evaluate(() => { const w = window.__game.scene.debug.w; w.dog.needs.thirst = 25; w.flopCD = 1e9; w.whiffT = 1e9; window.__game.scene.debug.jump('water'); });
    let jay = 0, n = 0, crossedOver = false, sawBack = false, info;
    const t0 = Date.now();
    for (let i = 0; i < 30; i++) { // 30 x 2 s
      // once the drink is over, hands off: you must be walked back without any leading
      const handsOff = crossedOver && info && !info.act.startsWith('water');
      const r = await page.evaluate((lead) => window.__lc.sim(2, lead), !handsOff); jay += r.jay; n += r.n;
      info = await page.evaluate(() => window.__lc.info());
      if (args.v) console.log('   ', JSON.stringify(info), JSON.stringify(await page.evaluate(() => { const w = window.__game.scene.debug.w, f = (v) => v ? [+v.x.toFixed(2), +v.z.toFixed(2)] : null; return { o: f(w.opos), d: f(w.dpos), lead: f(w.leadTo), ov: f(w.ovel), rj: w.rejoin ? w.rejoin.pts.map(f).concat([w.rejoin.i]) : null, hold: w.ownerHold, raw: (() => { const a = w.path.at(w.prog + 7, {}); const v = new THREE.Vector3(a.x + a.nx * 3.9, 0, a.z + a.nz * 3.9); const r = [+v.x.toFixed(2), +v.z.toFixed(2)]; w.clampW(v); return r.concat([+v.x.toFixed(2), +v.z.toFixed(2), w.world.walkable(r[0], r[1])]); })(), goto: f(w.ownerGoto), tens: +w.tens.toFixed(2), strain: +w.strain.toFixed(2), brace: w.brace, sim1: (() => { const run = window.__run; const a = w.opos.clone(); const g0 = w.leadTo && w.leadTo.clone(); window.__run.simulate(w, 1/15, {lead: true, step: 1/15}); return [a.x, a.z, w.opos.x, w.opos.z, g0 && g0.x, g0 && g0.z, w.ovel.x, w.ovel.z, w.via && w.via.x, !!w.rejoin, w.ownerHold, !!w.ownerGoto].map(v => typeof v === 'number' ? +v.toFixed(2) : v); })(), probe: (() => { const o = w.opos, L = w.leadTo; if (!L) return null; const dx = L.x - o.x, dz = L.z - o.z, d = Math.hypot(dx, dz); const r = []; for (const k of [0.05, 0.1, 0.2, 0.4]) { const v = new THREE.Vector3(o.x + dx / d * k, 0, o.z + dz / d * k); const ok = w.laneOK(v.x, v.z), cc = w.world.canCross(v.x, v.z), ns = w.world.nearestStreet(v.x, v.z, {}).d; const vx = v.x, vz = v.z; w.clampW(v); r.push([k, ok, cc, +ns.toFixed(2), +vx.toFixed(2), +vz.toFixed(2), +v.x.toFixed(2), +v.z.toFixed(2)]); } return r; })() }; })));
      if (info.u < -3) crossedOver = true;
      if (i === 3) await shot('cafe_over');
      if (crossedOver && !info.act.startsWith('water') && info.lane < 1.5 && !info.rejoin) { sawBack = true; await shot('cafe_back'); break; }
    }
    report('café across the road: over on the crossing, back on your own', crossedOver && sawBack, `crossed=${crossedOver} back=${sawBack} road frames off a crossing ${jay}/${n} (${((Date.now() - t0) / 1000) | 0}s) ${JSON.stringify(info)}`);
    // and the walk carries on to home
    let end = null;
    for (let i = 0; i < 90 && !end; i++) { await page.evaluate(() => { const w = window.__game.scene.debug.w; if (w.active && w.active.type !== 'water') { w.active.finish = true; } }); await page.evaluate(() => window.__lc.sim(3, true)); const s = await page.evaluate(() => window.__lc.info()); if (args.v && i % 3 === 0) console.log('  home', JSON.stringify(s), JSON.stringify(await page.evaluate(() => { const w = window.__game.scene.debug.w, f = (v) => v ? [+v.x.toFixed(2), +v.z.toFixed(2)] : null; const L = w.leadTo; return { o: f(w.opos), d: f(w.dpos), lead: f(L), via: f(w.via), lp: w.leadPath ? w.leadPath.pts.map(f) : null, ov: f(w.ovel), laneOKo: w.laneOK(w.opos.x, w.opos.z), walk: w.world.walkable(w.opos.x,w.opos.z), ns: +w.world.nearestStreet(w.opos.x, w.opos.z, {}).d.toFixed(2), cc: w.world.canCross(w.opos.x, w.opos.z), tens: +w.tens.toFixed(2), strain: +w.strain.toFixed(2), attr: w.attr ? f(w.attr.p) : null, hold: w.ownerHold, goto: f(w.ownerGoto), brace: w.brace, sim1: (() => { const run = window.__run; const a = w.opos.clone(); const g0 = w.leadTo && w.leadTo.clone(); window.__run.simulate(w, 1/15, {lead: true, step: 1/15}); return [a.x, a.z, w.opos.x, w.opos.z, g0 && g0.x, g0 && g0.z, w.ovel.x, w.ovel.z, w.via && w.via.x, !!w.rejoin, w.ownerHold, !!w.ownerGoto].map(v => typeof v === 'number' ? +v.toFixed(2) : v); })(), probe: (() => { const o = w.opos, L = w.leadTo; if (!L) return null; const dx = L.x - o.x, dz = L.z - o.z, d = Math.hypot(dx, dz); const r = []; for (const k of [0.05, 0.1, 0.2, 0.4]) { const v = new THREE.Vector3(o.x + dx / d * k, 0, o.z + dz / d * k); const ok = w.laneOK(v.x, v.z), cc = w.world.canCross(v.x, v.z), ns = w.world.nearestStreet(v.x, v.z, {}).d; const vx = v.x, vz = v.z; w.clampW(v); r.push([k, ok, cc, +ns.toFixed(2), +vx.toFixed(2), +vz.toFixed(2), +v.x.toFixed(2), +v.z.toFixed(2)]); } return r; })() }; }))); if (s.ending || s.prog >= s.total - 6) end = s; }
    report('…and the walk still reaches home', !!end, end ? JSON.stringify(end) : JSON.stringify(await page.evaluate(() => window.__lc.info())));
  }
  const add = (a, r) => { for (const k of ['jay', 'n', 'off', 'snaps']) a[k] = (a[k] || 0) + r[k]; return a; };
  const tally = (a) => `road off a crossing ${a.jay}/${a.n}, unwalkable ${a.off}, snaps ${a.snaps}`;
  const clean = (a) => !a.jay && !a.off && !a.snaps;
  // A2) the café again, hands off the whole time (no leading at all)
  if (loop) {
    await page.evaluate(() => { const D = window.__game.scene.debug; window.__lc.cafeAcross(); const w = D.w; w.dog.needs.thirst = 25; w.flopCD = 1e9; w.whiffT = 1e9; D.jump('water'); });
    const a = {}; let crossed = false, back = false, info, drank = 0;
    for (let i = 0; i < 40 && !back; i++) {
      add(a, await page.evaluate(() => window.__lc.sim(2, false)));
      info = await page.evaluate(() => window.__lc.info()); drank = await page.evaluate(() => window.__game.scene.debug.w.res.drank || 0);
      if (info.u < -3) crossed = true;
      if (crossed && !info.act.startsWith('water') && info.lane < 1.5 && !info.rejoin) back = true;
    }
    report('café across the road, hands off: over, drinks, back', crossed && back && drank > 0 && clean(a), `crossed=${crossed} drank=${drank} back=${back} ${tally(a)}`);
  }
  // C) the park, hands off: in through the gate and out again, never over the road away from a crossing
  {
    await page.evaluate(() => { const D = window.__game.scene.debug; D.start(); const w = D.w; w.flopCD = 1e9; w.whiffT = 1e9; D.jump('park'); const w2 = D.w; w2.flopCD = 1e9; w2.whiffT = 1e9; const e = w2.active; if (e && e.type === 'park') { e.phase = 'enter'; e.at = e.t; } });
    const a = {}; let phases = new Set(), done = false, info;
    for (let i = 0; i < 45 && !done; i++) {
      add(a, await page.evaluate(() => window.__lc.sim(2, false)));
      const ph = await page.evaluate(() => { const w = window.__game.scene.debug.w, e = w.active; if (e && e.type === 'park' && e.phase === 'free' && e.t - e.at > 4) e.done2 = true; return e && e.type === 'park' ? e.phase : ''; });
      if (ph) phases.add(ph);
      info = await page.evaluate(() => window.__lc.info());
      if (phases.has('leave') && !ph && !info.rejoin && info.lane < 1.5) done = true;
    }
    report('park, hands off: in and back out to your pavement legally', done && clean(a), `phases ${[...phases].join('>')} ${tally(a)} end ${JSON.stringify(info)}`);
  }
  // D) a diagonal over a mid-street zebra crossing: tap on the far pavement, then hold a finger there
  for (const held of [false, true]) {
    const r = await page.evaluate((held) => {
      const D = window.__game.scene.debug; D.start(); const w = D.w; w.flopCD = 1e9; w.whiffT = 1e9;
      for (const ev of w.events) ev.started = ev.done = ev.skipped = true; w.evI = w.events.length;
      const c = W.CROSSINGS.find(k => k.mid), nx = -c.az, nz = c.ax, U = W.ROAD_HW + 1.5;
      w.opos.set(c.x + nx * U - c.ax * 3, 0, c.z + nz * U - c.az * 3); w.dpos.set(w.opos.x + c.ax * 0.8, 0, w.opos.z + c.az * 0.8);
      const to = new THREE.Vector3(c.x - nx * U + c.ax * 3, 0, c.z - nz * U + c.az * 3);
      w.leadTo = to.clone(); w.fingerLead = held; w.finger = null; w.touchT = w.t; w.leadByPlayer = true; // (as a tap does)
      w.owner.hand(w.hand); w.leash.snapTo(w.hand, core.collarPt(w.d3, new THREE.Vector3()));
      window.__to = to; return { to: [to.x, to.z] };
    }, held);
    const a = {}; let got = false, t = 0;
    for (let i = 0; i < 12 && !got; i++) { add(a, await page.evaluate((held) => { const w = window.__game.scene.debug.w; if (held) { w.fingerLead = true; w.leadTo = window.__to.clone(); } return window.__lc.sim(2, false); }, held)); t += 2; got = await page.evaluate(() => { const w = window.__game.scene.debug.w; return Math.hypot(w.opos.x - window.__to.x, w.opos.z - window.__to.z) < 1.2; }); }
    await page.evaluate(() => { window.__game.scene.debug.w.fingerLead = false; });
    report(`diagonal ${held ? 'held finger' : 'tap'} over a zebra crossing reaches the far pavement`, got && clean(a), `in ${t}s ${tally(a)}`);
  }
  // E) far off the loop (a pavement 50+ m away), hands off: walked all the way back, legally
  {
    const at = await page.evaluate(() => {
      const D = window.__game.scene.debug; D.start(); const w = D.w; w.flopCD = 1e9; w.whiffT = 1e9;
      for (const ev of w.events) ev.started = ev.done = ev.skipped = true; w.evI = w.events.length;
      let pick = null;
      for (const [a, b] of town.EDGES) for (const side of [1, -1]) {
        const p0 = W.toWorld(town.edgePoint(a, b, 0.5).x, town.edgePoint(a, b, 0.5).y), p1 = W.toWorld(town.edgePoint(a, b, 0.52).x, town.edgePoint(a, b, 0.52).y);
        const dx = p1.x - p0.x, dz = p1.z - p0.z, l = Math.hypot(dx, dz) || 1, x = p0.x - dz / l * W.WALK_U * side, z = p0.z + dx / l * W.WALK_U * side;
        const d = w.path.project(x, z).d; if (d > 50 && d < 90 && W.walkable(x, z) && (!pick || d < pick.d)) pick = { x, z, d };
      }
      w.opos.set(pick.x, 0, pick.z); w.dpos.set(pick.x + 0.7, 0, pick.z);
      w.prog = w.lastProg = Math.max(w.prog, w.path.project(pick.x, pick.z).s - 2); w.leadTo = null; w.fingerLead = false; w.strayT = 0; w.touchT = -99;
      w.owner.hand(w.hand); w.leash.snapTo(w.hand, core.collarPt(w.d3, new THREE.Vector3()));
      return pick;
    });
    const a = {}; let back = null, t = 0, info;
    for (let i = 0; i < 70 && !back; i++) { add(a, await page.evaluate(() => window.__lc.sim(2, false))); t += 2; info = await page.evaluate(() => window.__lc.info()); if (info.lane < 1.5 && !info.rejoin) back = info; }
    report('far off the loop (' + Math.round(at.d) + ' m), hands off: walked back legally', !!back && clean(a), `in ${t}s ${tally(a)} ${JSON.stringify(back || info)}`);
  }
  // F) out-and-back loop (A-E-H-E-A): standing on the far pavement short of the turnaround, hands off. The pavement you
  //    come back along later is not where you should be now: you're walked over once (or it's fine where you are),
  //    and the walk-back never fires over and over without moving you
  for (const before of [25, 12, 4]) {
    const r = await page.evaluate((before) => {
      const D = window.__game.scene.debug; D.start(['A', 'E', 'H', 'E', 'A']); const w = D.w; w.flopCD = 1e9; w.whiffT = 1e9;
      for (const ev of w.events) ev.started = ev.done = ev.skipped = true; w.evI = w.events.length;
      const sH = w.track.nodeX[2] * W.PXM, s0 = sH - before, o = core.wp(w, s0, -W.WALK_U);
      w.prog = w.lastProg = s0; w.opos.copy(o); w.dpos.set(o.x + 0.5, 0, o.z); w.leadTo = null; w.fingerLead = false; w.strayT = 0; w.rejoin = null; w.touchT = -99;
      w.owner.hand(w.hand); w.leash.snapTo(w.hand, core.collarPt(w.d3, new THREE.Vector3()));
      let starts = 0, was = false; const a = { jay: 0, n: 0, off: 0, snaps: 0 };
      for (let k = 0; k < 40; k++) { const q = window.__lc.sim(1, false); for (const kk in a) a[kk] += q[kk]; if (w.rejoin && !was) starts++; was = !!w.rejoin; }
      // ...then lead on: the walk carries on round the turnaround and home
      const p0 = w.prog; for (let k = 0; k < 60 && !w.ending; k++) window.__lc.sim(1, true);
      return { a, starts, laneNow: +core.laneDist(w, w.opos.x, w.opos.z).toFixed(2), gain: +(w.prog - p0).toFixed(1), ending: !!w.ending };
    }, before);
    report(`out-and-back, far pavement ${before} m before the turn, hands off: no walk-back loop, walk carries on`, r.starts <= 2 && clean(r.a) && (r.ending || r.gain > 40), `walk-backs ${r.starts}, ${tally(r.a)}, then +${r.gain} m${r.ending ? ' (home)' : ''}`);
  }
  // G) a bench offered while you stand across the road: you get to the seat over a crossing, or it lets you go;
  //    never frozen on the kerb
  {
    const r = await page.evaluate(() => {
      const D = window.__game.scene.debug; D.start(['A', 'C', 'E', 'B', 'A']); D.jump('bench'); const w = D.w; w.flopCD = 1e9; w.whiffT = 1e9;
      const e = w.active, s = w.prog, o = core.wp(w, s - 1.3, -W.WALK_U), d = core.wp(w, s, -W.WALK_U + 0.3);
      w.opos.copy(o); w.dpos.copy(d); w.leadTo = null; w.fingerLead = false;
      w.owner.hand(w.hand); w.leash.snapTo(w.hand, core.collarPt(w.d3, new THREE.Vector3()));
      e.phase = 'rest'; e.at = e.t; // you pressed "Rest"
      const a = { jay: 0, n: 0, off: 0, snaps: 0 }; let t = 0;
      for (; t < 60 && w.active === e; t += 1) { const q = window.__lc.sim(1, false); for (const kk in a) a[kk] += q[kk]; }
      return { a, t, seated: !!e.seated, over: w.active !== e };
    });
    report('bench from across the road: over to the seat (or let go), never frozen', r.over && clean(r.a), `${r.seated ? 'sat down' : 'gave up'}, moment over in ${r.t}s, ${tally(r.a)}`);
  }
  // H) "which way?" at a junction, picked with real touches (finger down on the screen and held down a street), from
  //    either pavement: the street you point down is the one you get
  {
    const rows = []; let bad = 0;
    for (const trial of [0, 1, 2, 3, 0, 1]) for (const k of [0, 1]) for (const side of [1, -1]) { /* (two loops tried twice: a fork is asked only before the kerb, so fewer runs reach one) */
      const r = await page.evaluate(({ trial, k, side }) => {
        const ROUTES = [['A', 'C', 'F', 'I', 'H', 'E', 'A'], ['A', 'B', 'D', 'G', 'H', 'E', 'A'], ['A', 'E', 'G', 'K', 'L', 'H', 'E', 'A'], ['A', 'C', 'E', 'H', 'I', 'F', 'C', 'A']];
        const D = window.__game.scene.debug; D.start(ROUTES[trial]);
        D.jump('fork'); const w = D.w; const e = w.active;
        if (!e || e.type !== 'fork') return { skip: true };
        __run.camSnap(w);
        const opt = e.opts[k], E = town.edgePoint, L = town.edgeLen(opt.path[0], opt.path[1]) * W.S;
        const at = (m) => { const t = Math.min(0.8, m / L), p = E(opt.path[0], opt.path[1], t), q = E(opt.path[0], opt.path[1], Math.min(0.85, t + 0.02)), a = W.toWorld(p.x, p.y), b = W.toWorld(q.x, q.y), tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1; return new THREE.Vector3(a.x - tz / l * W.WALK_U * side, 0, a.z + tx / l * W.WALK_U * side); };
        // the finger goes on that street's pavement where it shows on screen (7-16 m down it); if none of it is on
        // screen from here, the finger is put on the ground there directly (as a drag that ended there would)
        // a grid search of the screen: ground on that street's pavements (either side), 7.5-24 m out from the corner,
        // not on the other street, not over you or your dog; nearest to 12 m out
        const key = town.edgeKey(opt.path[0], opt.path[1]), others = e.opts.filter((o, i) => i !== k).map(o => town.edgeKey(o.path[0], o.path[1]));
        const onScreen = () => {
          let best = null, bs = 1e9;
          for (let y = 250; y <= 1080; y += 26) for (let x = 20; x <= 520; x += 26) {
            const p = { x, y }; if (onYou(p)) continue;
            const g = w.groundAt(p); if (!g) continue;
            const dn = Math.hypot(g.x - e.node.x, g.z - e.node.z); if (dn < 7.5 || dn > 24) continue;
            if (W.streetDist(g.x, g.z, key) > W.PAVE_HW - 0.4 || others.some(o => W.streetDist(g.x, g.z, o) < W.PAVE_HW + 0.8)) continue;
            const sc = Math.abs(dn - 12); if (sc < bs) { bs = sc; best = p; }
          }
          return best;
        };
        // (never a point over you or your dog: a finger there pats the dog instead of pointing down a street)
        // (the same reach as the game's pat: run.js tapThings, plus a finger's width)
        function onYou(p) { const h = core.scr(core.dogHead(w)), b = core.scr(w.dpos.clone().setY(w.dpos.y + (w.d3.height || 0.4) * 0.6)), r = Math.max(55, Math.abs(b.y - h.y) * 1.4 + 30) + 20; return Math.hypot(p.x - h.x, p.y - h.y) < r * 0.8 || Math.hypot(p.x - b.x, p.y - b.y) < r; }
        let p = onScreen(), touch = !!p, picked = null;
        if (touch) __run.walkDown(w, { x: p.x, y: p.y, id: 1 });
        for (let i = 0; i < 40 && picked == null; i++) {
          if (touch) { const q = onScreen(); if (q) { p = q; __run.walkMove(w, { x: p.x, y: p.y, id: 1 }); } }
          else { w.fingerLead = true; w.finger = null; w.leadTo = at(16); w.touchT = w.t; }
          window.__lc.sim(0.25, false); if (e.finish) picked = e.choice;
        }
        if (touch) __run.walkUp(w, { x: p.x, y: p.y, id: 1 }); else w.fingerLead = false;
        return { labels: e.opts.map(o => o.label), want: k, picked, side, touch };
      }, { trial, k, side });
      if (r.skip) { rows.push('skip'); continue; }
      if (r.picked !== r.want) bad++;
      rows.push(`${r.labels[r.want]}(${r.side > 0 ? 'near' : 'far'}${r.touch ? ', touch' : ''})→${r.picked == null ? 'none' : r.labels[r.picked]}`);
    }
    report('which way? the street you point down (either pavement, real touches) is the one you get', !bad && rows.filter(x => x !== 'skip').length >= 8, rows.join(', '));
  }
  // I) a moment comes up while you're on the far pavement (hands off): it plays out and you end up back on your lane
  {
    const rows = []; let bad = 0;
    for (const ty of ['find', 'friend', 'poop', 'sniff', 'puddle', 'gift', 'water']) {
      const r = await page.evaluate((ty) => {
        const D = window.__game.scene.debug; D.start(); D.w.dog.needs.thirst = 25; D.jump(ty); const w = D.w; w.flopCD = 1e9; w.whiffT = 1e9;
        const s = w.prog, o = core.wp(w, s - 1.3, -W.WALK_U), d = core.wp(w, s, -W.WALK_U + 0.3);
        w.opos.copy(o); w.dpos.copy(d); w.leadTo = null; w.fingerLead = false; w.touchT = -99;
        w.owner.hand(w.hand); w.leash.snapTo(w.hand, core.collarPt(w.d3, new THREE.Vector3()));
        const e = w.active, a = { jay: 0, n: 0, off: 0, snaps: 0 }; let t = 0, endT = null;
        for (; t < 120; t += 1) { const q = window.__lc.sim(1, false); for (const kk in a) a[kk] += q[kk]; if (endT == null && w.active !== e) endT = t; if (endT != null && !w.rejoin && core.laneDist(w, w.opos.x, w.opos.z) < 1.7) break; }
        return { a, endT, t, laneNow: core.laneDist(w, w.opos.x, w.opos.z) }; // (unrounded: 1.69 m is on the lane)
      }, ty);
      const ok = r.endT != null && r.laneNow < 1.7 && !r.a.jay && !r.a.off; if (!ok) bad++;
      rows.push(`${ty}: ${ok ? 'ok' : 'FAIL'} (ends ${r.endT ?? '-'}s, on lane by ${r.t}s${r.a.jay || r.a.off ? ', ' + tally(r.a) : ''})`);
    }
    report('moments that start while you are across the road play out and you get back', !bad, rows.join('; '));
  }
  // J) every loop through the café's junction whose bowl ends up across the road, hands off the whole time: the dog
  //    gets over the crossing, drinks, and you're both walked back (the old waypoint rule cut a corner over a strip of
  //    road and left the dog straining at the kerb on most of these)
  {
    const loops = await page.evaluate(() => {
      const H = town.PLACES.cafe.node, out = new Set(['AEHLHEA', 'ACFIHLHEA', 'AEHLHIFCA', 'AEHLHGEA', 'AEHLMIFCA']);
      for (const a of town.ADJ[H]) for (const b of town.ADJ[H]) { if (a === b) continue; const p1 = town.shortestPath(town.HOME, a), p2 = town.shortestPath(b, town.HOME); if (p1 && p2) { const r = p1.concat([H]).concat(p2); if (r.length <= 12) out.add(r.join('')); } }
      return [...out];
    });
    const rows = []; let bad = 0, tested = 0;
    for (const R of loops) {
      const q = await page.evaluate((R) => {
        const D = window.__game.scene.debug; D.start(R.split('')); const w = D.w; w.dog.needs.thirst = 25; w.flopCD = 1e9; w.whiffT = 1e9;
        const pre = w.events.find(ev => ev.type === 'water' && ev.cafe); if (!pre) return { R, skip: 'no café bowl' };
        D.jump('water'); const e = w.active; if (!e || e.type !== 'water') return { R, skip: 'no water moment' };
        if (!e.across) { e.finish = true; return { R, skip: 'bowl on our side' }; }
        const th0 = w.res.thirst; let a = { jay: 0, off: 0, snaps: 0, n: 0 }, endT = null, back = null;
        for (let t = 0; t < 80; t++) { const r = window.__lc.sim(1, false); for (const k in a) a[k] += r[k]; if (endT == null && w.active !== e) endT = t + 1; if (endT != null && !w.rejoin && core.laneDist(w, w.opos.x, w.opos.z) < 1.7) { back = t + 1; break; } }
        return { R, drank: Math.round(w.res.thirst - th0), endT, back, a };
      }, R);
      if (q.skip) { rows.push(`${R}: skip (${q.skip})`); continue; }
      tested++;
      const ok = q.drank > 0 && q.back != null && clean(q.a); if (!ok) bad++;
      rows.push(`${R}: ${ok ? 'ok' : 'FAIL'} drank +${q.drank}, over in ${q.endT}s, back by ${q.back}s, ${tally(q.a)}`);
    }
    report('café across the road on every loop through its junction, hands off: drinks and gets back', !bad && tested >= 4, `${tested} loops with the bowl across; ` + rows.join('; '));
  }
  // K) the critic's pin at the café junction: hold a finger from the corner toward the far side of the junction, then
  //    hands off. You must get there (no blocked sliver between the junction and its zebras), and get back after
  {
    const rows = []; let bad = 0;
    for (const R of ['AEHEA', 'ACFIHEA', 'AEGKGEA']) {
      const q = await page.evaluate((R) => {
        const D = window.__game.scene.debug; D.start(R.split('')); const w = D.w; w.flopCD = 1e9; w.whiffT = 1e9; w.forks = 99;
        for (const ev of w.events) ev.started = ev.done = ev.skipped = true; w.evI = w.events.length;
        const A = { x: 11.9, z: 8.0 }, B = { x: -1.8, z: 10.5 };
        w.opos.set(A.x, 0, A.z); w.dpos.set(A.x + 0.5, 0, A.z); w.prog = w.lastProg = Math.max(0, w.path.project(A.x, A.z).s - 2);
        w.owner.hand(w.hand); w.leash.snapTo(w.hand, core.collarPt(w.d3, new THREE.Vector3())); __run.camSnap(w);
        const to = new THREE.Vector3(B.x, 0, B.z); let a = { jay: 0, off: 0, snaps: 0, n: 0 };
        for (let t = 0; t < 15; t += 1 / 15) { w.fingerLead = true; w.leadTo = w.clampW(to.clone()); w.touchT = w.t; const r = window.__lc.sim(1 / 15, false); for (const k in a) a[k] += r[k]; }
        const reach = Math.hypot(w.opos.x - B.x, w.opos.z - B.z);
        w.fingerLead = false; w.leadTo = null; w.touchT = w.t; let back = null;
        for (let t = 0; t < 110; t++) { const r = window.__lc.sim(1, false); for (const k in a) a[k] += r[k]; if (!w.rejoin && !w.stray && core.laneDist(w, w.opos.x, w.opos.z) < 1.7) { back = t + 1; break; } }
        return { R, reach: +reach.toFixed(1), back, a };
      }, R);
      const ok = q.reach < 1.5 && q.back != null && clean(q.a); if (!ok) bad++;
      rows.push(`${R}: ${ok ? 'ok' : 'FAIL'} finger got within ${q.reach} m, back on the loop by ${q.back}s, ${tally(q.a)}`);
    }
    report('café corner: a held finger across the junction gets there, and hands off you get back (no pinned spot)', !bad, rows.join('; '));
  }
  // L) auto-walk: hands off from the front door, the walk follows the route on its own, every moment that waits
  //    for you times out and the walk carries on, and you get home: never on the road away from a crossing, never
  //    on ground you can't stand on, never stalled for long
  if (!args.only || args.only.includes('L')) {
    const cafe = await page.evaluate(() => window.__lc.cafeAcross());
    const rows = []; let bad = 0;
    for (const R of (args.routes ? args.routes.split(',') : ['AEHLHEA', 'AEHEA', cafe, 'AEGKGEA', 'ACFIHLHEA', null])) {
      await page.evaluate((R) => {
        const D = window.__game.scene.debug; const r = D.start(R ? R.split('') : undefined); const w = D.w;
        window.__hw = { R: r, t: 0, jay: 0, off: 0, n: 0, lastProg: 0, lastT: 0, stall: 0, maxEv: {}, log: [], last: null };
      }, R);
      let q;
      for (let k = 0; k < 40; k++) { // 40 x 20 s
        q = await page.evaluate(() => {
          const w = window.__game.scene.debug.w, h = window.__hw;
          for (let i = 0; i < 300 && !w.disposed && !w.done && !w.ending; i++) {
            const r = window.__lc.sim(1 / 15, false); h.jay += r.jay; h.off += r.off; h.n += r.n; h.t += 1 / 15;
            // the dog too: never out on the road away from a crossing (or your lane's own hop over a side street)
            if (W.nearestStreet(w.dpos.x, w.dpos.z, {}).d < W.ROAD_HW - 0.2 && !W.canCross(w.dpos.x, w.dpos.z) && !w.laneOK(w.dpos.x, w.dpos.z)) h.djay = (h.djay || 0) + 1;
            const a = w.active, key = a ? a.type + (a.kind ? '/' + a.kind : '') : null;
            if (a) h.maxEv[key] = Math.max(h.maxEv[key] || 0, a.t);
            // walk-backs (and the "cross back" hint) on a hands-off walk: only ever after the café's bowl over the road
            if (w.active && w.active.across) h.acrossT = h.t; // the café's bowl over the road: the walk back from it is the plan
            if (w.rejoin && !h.inRj && h.t - (h.acrossT ?? -99) < 3) h.cafeRj = (h.cafeRj || 0) + 1;
            else if (w.rejoin && !h.inRj) { h.rj = (h.rj || 0) + 1; h.rjAt = (h.rjAt || []).concat(Math.round(w.prog) + ' m'); } h.inRj = !!w.rejoin;
            if (w.stray && w.strayT > 1.2 && !w.rejoin) h.hint = (h.hint || 0) + 1;
            if (key !== h.last) { if (key) h.log.push(key + '@' + h.t.toFixed(0)); h.last = key; }
            // headway: further along the route, or (when the route's mark jumped ahead to a moment's spot) walking on with no moment on
            const walked = !a && Math.hypot(w.opos.x - (h.hx ?? 1e9), w.opos.z - (h.hz ?? 1e9)) > 0.5;
            if (w.prog > h.lastProg + 0.5 || walked) { h.lastProg = Math.max(h.lastProg, w.prog); h.lastT = h.t; h.cur = []; h.hx = w.opos.x; h.hz = w.opos.z; }
            if (key && !(h.cur || (h.cur = [])).includes(key)) h.cur.push(key);
            // standing still with no moment on (stepping less than 1.5 cm a frame)
            const st = Math.hypot(w.opos.x - (h.ox ?? 1e9), w.opos.z - (h.oz ?? 1e9)) < 0.015; h.ox = w.opos.x; h.oz = w.opos.z;
            h.idleT = a || !st ? 0 : (h.idleT || 0) + 1 / 15; h.idle = Math.max(h.idle || 0, h.idleT);
            if (Math.floor(h.t) !== Math.floor(h.t - 1 / 15)) { (h.tr || (h.tr = [])).push(Math.floor(h.t) + ':' + w.prog.toFixed(1) + ':' + (key || '-') + (a && a.phase ? '.' + a.phase : '') + ':' + Math.hypot(w.opos.x - w.dpos.x, w.opos.z - w.dpos.z).toFixed(1)); if (h.tr.length > 30) h.tr.shift(); }
            if (h.t - h.lastT > h.stall) { h.stall = h.t - h.lastT; h.stallAt = Math.round(w.prog) + ' m' + (h.cur.length ? ' (' + h.cur.join(', ') + ')' : ''); h.stallTr = (h.tr || []).slice(-24).join(' '); }
          }
          const open = w.events.filter(ev => ev.started && !ev.done && ev !== w.active).length;
          const unstarted = w.events.filter(ev => !ev.started && ev.s < w.total - 3).length;
          const rs = w.res;
          return { cafeRj: h.cafeRj || 0, rj: h.rj || 0, rjAt: (h.rjAt || []).join(' '), hint: h.hint || 0, djay: h.djay || 0, splash: rs.splashes, lost: rs.lost, missed: rs.missed, R: h.R, t: Math.round(h.t), home: !!(w.ending || w.done), prog: Math.round(w.prog), total: Math.round(w.total), jay: h.jay, off: h.off, stall: +h.stall.toFixed(1), stallAt: h.stallAt, stallTr: h.stallTr, idle: +(h.idle || 0).toFixed(1), longest: Math.max(0, ...Object.values(h.maxEv)), open, unstarted, ev: Object.entries(h.maxEv).map(([k, v]) => k + ' ' + v.toFixed(0) + 's').join(', ') };
        });
        if (q.home || q.t - 0 > 2.5 * q.total + 200) break;
      }
      const okRj = !q.rj && !q.hint; // out-and-back turns, the park: plain route; the only walk-back is back from the café's bowl over the road
      const ok = okRj && q.home && !q.jay && !q.djay && !q.off && q.idle < 4 && q.longest < 23 && q.stall < 22 /* (loop 4: a tap or a choice waits a generous 8-10 s, the same touched or not) */ && !q.open && !q.unstarted && !q.splash && !q.lost && !q.missed && q.t < 2 * q.total + 120; if (!ok) bad++;
      rows.push(`${q.R}: ${ok ? 'ok' : 'FAIL'} ${q.home ? 'home' : 'NOT home (' + q.prog + '/' + q.total + ' m)'} in ${q.t}s for ${q.total} m, no headway for ${q.stall}s at most (at ${q.stallAt}), standing about with no moment on ${q.idle}s at most, you/dog on the road off a crossing ${q.jay}/${q.djay}, off ${q.off}, splashes ${q.splash}, finds lost ${q.lost}, poops missed ${q.missed}, unresolved ${q.open + q.unstarted}, walk-backs ${q.rj} (+${q.cafeRj} from the café over the road)${q.rjAt ? ' (' + q.rjAt + ')' : ''}, lost-way hint frames ${q.hint} [${q.ev}]` + (ok ? '' : '\n        trace before the longest stall: ' + q.stallTr));
    }
    report('auto-walk, hands off from the door: follows the route, every moment over in < 23 s, no stall over 22 s, no splashes, lost finds or missed poops, home with nothing left hanging', !bad, '\n      ' + rows.join('\n      '));
  }
  // M) free roam with real touches: put a finger down behind you and drag about; you go where it points (auto-walk is
  //    off). Let go: you stay put a moment, then auto-walk takes you back to the route and on along it. A quick tap
  //    walks you to the spot, then the same.
  for (const how of ['drag', 'tap']) {
    const q = await page.evaluate((how) => {
      const D = window.__game.scene.debug; D.start(['A', 'E', 'H', 'E', 'A']); const w = D.w; w.forks = 99;
      for (const ev of w.events) ev.started = ev.done = ev.skipped = true; w.evI = w.events.length;
      const a = { jay: 0, off: 0, snaps: 0, n: 0 }, sim = (s) => { const r = window.__lc.sim(s, false); for (const k in a) a[k] += r[k]; };
      sim(12); const p0 = w.prog, auto0 = w.autoWalk;
      // a spot 7 m back along the lane (behind you): walking there is plainly the player's doing
      const tgt = () => { const v = core.wp(w, Math.max(0, p0 - 7), W.WALK_U - 0.6); return new THREE.Vector3(v.x, w.world.groundY(v.x, v.z), v.z); };
      let p = core.scr(tgt());
      if (p.behind || p.x < 60 || p.x > 480 || p.y < 260 || p.y > 900) { // off screen: open ground on screen, clear of you two and anything tappable
        const dv = core.scr(w.dpos.clone()), ov = core.scr(w.opos.clone());
        const cands = []; for (let y = 300; y <= 880; y += 40) for (let x = 60; x <= 480; x += 40) cands.push({ x, y });
        // ...and about as far off as the spot 7 m back would be (a tap walks you all the way there)
        const gd = (c) => { const g = w.groundAt(c); return g ? Math.hypot(g.x - w.opos.x, g.z - w.opos.z) : 1e9; };
        const ok = (c) => Math.hypot(c.x - dv.x, c.y - dv.y) > 170 && Math.hypot(c.x - ov.x, c.y - ov.y) > 170 && gd(c) > 4 && gd(c) < 9;
        p = cands.filter(ok).sort((a, b) => Math.abs(gd(a) - 7) - Math.abs(gd(b) - 7))[0] || { x: 270, y: 500 };
      }
      __run.walkDown(w, { x: p.x, y: p.y, id: 1 });
      let roamDuring = true, autoDuring = false;
      if (how === 'drag') {
        for (let i = 0; i < 45; i++) { __run.walkMove(w, { x: p.x + (i % 2), y: p.y, id: 1 }); sim(1 / 15); if (!w.freeRoam) roamDuring = false; if (w.autoWalk) autoDuring = true; }
      } else sim(1 / 15);
      const pHeld = w.prog, oHeld = w.opos.clone();
      __run.walkUp(w, { x: p.x, y: p.y, id: 1 });
      // straight after letting go: a drag hands straight back to the route; a tap walks you there, then a short breather
      let roamAfter = 0, movingAt = null;
      for (let i = 0; i < 120; i++) { sim(1 / 15); if (w.freeRoam && movingAt == null) roamAfter += 1 / 15; const sp = Math.hypot(w.ovel.x, w.ovel.z); if (movingAt == null && !w.freeRoam && sp > 0.5) movingAt = (i + 1) / 15; if (movingAt != null && !w.freeRoam) break; }
      const moved = Math.hypot(w.opos.x - oHeld.x, w.opos.z - oHeld.z);
      let back = null; for (let t = 0; t < 40; t += 0.5) { sim(0.5); if (w.autoWalk && !w.rejoin && core.laneDist(w, w.opos.x, w.opos.z) < 1.7 && w.prog > Math.max(p0, pHeld) + 3) { back = +(t + 0.5).toFixed(1); break; } }
      return { auto0, roamDuring, autoDuring, wentBack: +(p0 - pHeld).toFixed(1), roamAfter: +roamAfter.toFixed(1), movingAt: movingAt == null ? null : +movingAt.toFixed(1), moved: +moved.toFixed(1), back, a, prompt: w.prompt };
    }, how);
    const ok = q.auto0 && q.roamDuring && !q.autoDuring && (how === 'drag' ? q.roamAfter <= 0.2 : q.roamAfter <= 8) && q.movingAt != null && q.movingAt - q.roamAfter <= (how === 'drag' ? 0.8 : 1.4) && q.back != null && clean(q.a);
    report(`free roam by ${how === 'drag' ? 'a held, dragged finger' : 'a quick tap'}: you go where you point; let go and auto-walk picks up at once (a tap: after a breath)`, ok,
      `auto-walking before ${q.auto0}, roaming while held ${q.roamDuring} (auto-walk on while held: ${q.autoDuring}), still yours ${q.roamAfter}s after letting go, walking again (> 0.5 m/s) at ${q.movingAt}s, back on the route and walking on ${q.back}s after that, ${tally(q.a)}`);
  }
  // M2) a finger held still on the screen walks a straight line (the view turning with you must not curl it round);
  //     a tap on the dog (a pet) or a pinch never pauses the auto-walk
  {
    const q = await page.evaluate(() => {
      const D = window.__game.scene.debug; D.start(['A', 'C', 'F', 'I', 'H', 'E', 'A']); const w = D.w; w.forks = 99;
      for (const ev of w.events) ev.started = ev.done = ev.skipped = true; w.evI = w.events.length;
      window.__lc.sim(6, false);
      const p = { x: 330, y: 560 };
      __run.walkDown(w, { x: p.x, y: p.y, id: 1 });
      let turn = 0, len = 0, y0 = w.oyaw; const o0 = w.opos.clone(); let prev = w.opos.clone(), py = w.oyaw;
      for (let i = 0; i < 90; i++) { __run.walkMove(w, { x: p.x, y: p.y, id: 1 }); window.__lc.sim(1 / 15, false); turn += Math.abs(Math.atan2(Math.sin(w.oyaw - py), Math.cos(w.oyaw - py))); py = w.oyaw; len += Math.hypot(w.opos.x - prev.x, w.opos.z - prev.z); prev = w.opos.clone(); }
      const disp = Math.hypot(w.opos.x - o0.x, w.opos.z - o0.z);
      __run.walkUp(w, { x: p.x, y: p.y, id: 1 });
      window.__lc.sim(3, false);
      // a pet: tap the dog while walking
      const dv = core.scr(w.d3.anchor('head', new THREE.Vector3())); let minSp = 9, roamed = false;
      __run.walkDown(w, { x: dv.x, y: dv.y, id: 1 }); __run.walkUp(w, { x: dv.x, y: dv.y, id: 1 });
      for (let i = 0; i < 20; i++) { window.__lc.sim(1 / 15, false); if (i > 3) minSp = Math.min(minSp, Math.hypot(w.ovel.x, w.ovel.z)); if (w.freeRoam) roamed = true; }
      return { turn: +turn.toFixed(2), len: +len.toFixed(1), straight: +(disp / Math.max(0.01, len)).toFixed(2), petMinSpeed: +minSp.toFixed(2), petRoamed: roamed };
    });
    report('a held finger walks a straight line, and petting the dog never pauses the walk', q.len > 2 && q.straight > 0.85 && q.turn < 1.2 && q.petMinSpeed > 0.6 && !q.petRoamed,
      `held 6 s: walked ${q.len} m, straightness ${q.straight}, total turning ${q.turn} rad; after a pet: slowest ${q.petMinSpeed} m/s, roaming ${q.petRoamed}`);
  }
  // N) every moment that waits for a choice or a tap moves on by itself after about 9 s (no input at all), and the
  //    auto-walk carries on along the route afterwards
  {
    const rows = []; let bad = 0;
    for (const [type, kind] of [['park'], ['bench'], ['gift'], ['friend'], ['fork'], ['poop'], ['puddle'], ['find'], ['gross'], ['sniff'], ['pull'], ['ambient', 'cat']]) {
      const q = await page.evaluate(({ type, kind }) => {
        // (a junction with a choice comes up at random: try a few loops for one)
        const D = window.__game.scene.debug; let w, e = null;
        for (const R of type === 'fork' ? ['ACFIHEA', 'ABDGHEA', 'ACEHIFCA', 'ACFIHEA'] : ['AEHLHEA']) { D.start(R.split('')); D.jump(type, kind); w = D.w; e = w.active && w.active.type === type ? w.active : null; if (e) break; }
        if (!e) return { type, skip: (w.active && w.active.type) || 'none' };
        const a = { jay: 0, off: 0, snaps: 0, n: 0 }; let t = 0, open = null, shut = null, gone = null, road = 0;
        const bond0 = w.res.bond, drag0 = w.res.dragged || 0, eat0 = w.res.eaten || 0;
        for (; t < 60 && gone == null; t += 1 / 15) {
          const r = window.__lc.sim(1 / 15, false); for (const k in a) a[k] += r[k];
          // waiting at a junction ("which way?"): you and your dog stand on the pavement, not out in the junction
          if (type === 'fork' && t > 4 && w.active === e) for (const p of [w.opos, w.dpos]) if (W.nearestStreet(p.x, p.z, {}).d < W.ROAD_HW) road++;
          const c = __run.choiceOpen(e); if (c && open == null) open = t; if (!c && open != null && shut == null) shut = t;
          if (w.active !== e) gone = t;
        }
        const p1 = w.prog; let moved = false; for (let i = 0; i < 20 && !moved; i++) { window.__lc.sim(1, false); if (w.prog > p1 + 4) moved = true; }
        return { type, open, choice: open == null ? null : +((shut ?? t) - open).toFixed(1), total: +(gone ?? t).toFixed(1), timedOut: !!e.timedOut, moved, a, splash: w.res.splashes, lost: w.res.lost, missed: w.res.missed,
          road, bondLoss: +Math.max(0, bond0 - w.res.bond).toFixed(2), dragged: (w.res.dragged || 0) - drag0, gobbled: type === 'gift' ? (w.res.eaten || 0) - eat0 : 0 };
      }, { type, kind });
      if (q.skip) { rows.push(`${type}: no moment (${q.skip})`); bad++; continue; }
      const waits = q.open != null, ok = q.total < 59 && q.moved && clean(q.a) && (!waits || (q.choice <= 10 && q.timedOut)) && q.total <= 23 /* (loop 4: taps wait a generous 8 s too) */ && !q.splash && !q.lost && !q.missed && !q.road && !q.bondLoss && !q.dragged && !q.gobbled;
      if (!ok) bad++;
      rows.push(`${type}: ${ok ? 'ok' : 'FAIL'} ${waits ? `asks, gives up after ${q.choice}s,` : 'no question,'} moment over in ${q.total}s, walking on ${q.moved}${q.splash ? ', SPLASH' : ''}${q.lost ? ', find LOST' : ''}${q.missed ? ', poop MISSED' : ''}${q.road ? ', waited ON THE ROAD ' + q.road : ''}${q.bondLoss ? ', bond -' + q.bondLoss : ''}${q.dragged ? ', DRAGGED' : ''}${q.gobbled ? ', treat GOBBLED' : ''}`);
    }
    report('every moment moves on by itself hands off within 23 s (choices give up after 8-10 s, the same with or without a touch), nothing punished, and the walk carries on', !bad, rows.join('; '));
  }
  // O) a real kid: touches the screen once (a tap on the pavement just ahead) as the moment starts, then leaves it.
  //    Nothing is ever taken off them for what the auto-walk did (no missed poop, lost find, splash, bond or pawprint
  //    loss), and a choice waits the same generous time as hands off (8-10 s); while it waits the bright button is the
  //    one the countdown names and picks. At a fork the signpost and both streets are on screen.
  if (!args.only || args.only.includes('O')) {
    const rows = []; let bad = 0;
    for (const [type, kind] of [['friend'], ['park'], ['bench'], ['gift'], ['fork'], ['poop'], ['find'], ['puddle'], ['gross'], ['sniff'], ['ambient', 'wave']]) {
      const q = await page.evaluate(async ({ type, kind }) => {
        const { ui } = await import('/js/ui.js'), cfg = await import('/js/config.js');
        const D = window.__game.scene.debug; let w, e = null;
        for (const R of type === 'fork' ? ['ACFIHEA', 'ABDGHEA', 'ACEHIFCA', 'ACFIHEA'] : ['AEHLHEA']) { D.start(R.split('')); D.jump(type, kind); w = D.w; e = w.active && w.active.type === type ? w.active : null; if (e) break; }
        if (!e) return { type, skip: (w.active && w.active.type) || 'none' };
        const a = { jay: 0, off: 0, snaps: 0, n: 0 }; let t = 0, open = null, shut = null, gone = null, tapped = false, btnBad = 0, btnSeen = 0, signOff = 0, signN = 0;
        const bond0 = w.res.bond, pp0 = w.res.pp, cv = document.createElement('canvas'); cv.width = cfg.W; cv.height = cfg.H; const ctx = cv.getContext('2d');
        const onScr = (p) => { const s = core.scr(p); return !s.behind && s.x > 10 && s.x < cfg.W - 10 && s.y > 120 && s.y < cfg.H - 60; };
        for (; t < 60 && gone == null; t += 1 / 15) {
          if (!tapped && t > 0.6) { tapped = true; const p = core.scr(core.wp(w, w.prog + (type === 'fork' ? -1.5 : 2.5), W.WALK_U)); /* (at a fork, a step back: a tap down a street picks it) */ __run.walkDown(w, { x: p.x, y: p.y, id: 1 }); __run.walkUp(w, { x: p.x, y: p.y, id: 1 }); }
          const r = window.__lc.sim(1 / 15, false); for (const k in a) a[k] += r[k];
          const c = __run.choiceOpen(e); if (c && open == null) open = t; if (!c && open != null && shut == null) shut = t;
          if (c && w.active === e && Math.floor(t * 3) !== Math.floor((t - 1 / 15) * 3)) { // the bright button = what the countdown names
            const seen = []; const orig = ui.button; ui.button = function (cx, o) { seen.push(o); return orig.call(this, cx, o); };
            const ft = ui.fillText; try { __run.walkDraw(ctx, w); } catch (err) { } ui.button = orig;
            const bright = seen.filter(o => (o.id || '').startsWith('walk_') && o.id !== 'walk_end' && o.id !== 'walk_cam' && o.id !== 'walk_parkdone' && (o.style || 'primary') === 'primary');
            const want = e.type === 'fork' ? e.opts[e.planned].label : e.type === 'friend' ? 'Wave bye' : e.type === 'gift' ? 'Not today' : 'Keep walking';
            btnSeen++; if (bright.length !== 1 || bright[0].label !== want) btnBad++;
          }
          if (type === 'fork' && w.active === e && e.sign && open != null && t - open > 2.5) { // signpost and both street mouths on screen
            signN++; const ok = onScr(e.sign.position.clone().setY(e.sign.position.y + 1.2)) && (e.arrows || []).length === 2 && e.arrows.every(m => onScr(m.position));
            if (!ok) signOff++;
          }
          if (w.active !== e) gone = t;
        }
        return { type, open, choice: open == null ? null : +((shut ?? t) - open).toFixed(1), total: +(gone ?? t).toFixed(1), timedOut: !!e.timedOut, a, splash: w.res.splashes, lost: w.res.lost, missed: w.res.missed,
          bondLoss: +Math.max(0, bond0 - w.res.bond).toFixed(2), ppLoss: Math.max(0, pp0 - w.res.pp), btnBad, btnSeen, signOff, signN };
      }, { type, kind });
      if (q.skip) { rows.push(`${type}: no moment (${q.skip})`); bad++; continue; }
      const waits = q.open != null, ok = clean(q.a) && (!waits || !q.timedOut || (q.choice >= 8 && q.choice <= 10.5)) && q.total < 40 && !q.splash && !q.lost && !q.missed && !q.bondLoss && !q.ppLoss && !q.btnBad && (q.type !== 'fork' || (q.signN > 0 && q.signOff <= q.signN * 0.1));
      if (!ok) bad++;
      rows.push(`${type}: ${ok ? 'ok' : 'FAIL'} ${waits ? `asked, ${q.timedOut ? 'gave up after' : 'answered after'} ${q.choice}s,` : 'no question,'} over in ${q.total}s${q.btnSeen ? `, bright button wrong ${q.btnBad}/${q.btnSeen}` : ''}${q.signN ? `, signpost/streets off screen ${q.signOff}/${q.signN}` : ''}${q.splash ? ', SPLASH' : ''}${q.lost ? ', find LOST' : ''}${q.missed ? ', poop MISSED' : ''}${q.bondLoss ? ', bond -' + q.bondLoss : ''}${q.ppLoss ? ', pawprints -' + q.ppLoss : ''} ${tally(q.a)}`);
    }
    report('touched once, then left alone: nothing punished, choices wait 8-10 s, the bright button is the one the countdown picks, a fork shows its signpost and the arrow down each street', !bad, '\n      ' + rows.join('\n      '));
  }
  // P) walked back to the route (dropped across the road / far off): your dog's whole body stays inside the safe area
  if (!args.only || args.only.includes('P')) {
    const rows = []; let bad = 0;
    for (const [kind, R] of [['across', null], ['across', 'AEHLHEA'], ['across', 'ACFIHEA'], ['across', 'ABDGHEA'], ['park', null], ['park', null], ['park', null]]) {
      await page.evaluate((R) => window.__game.scene.debug.start(R ? R.split('') : undefined), R);
      if (kind === 'park') await page.evaluate(() => window.__game.scene.debug.jump('park'));
      await page.evaluate((k) => window.__lc.dropAt(k), kind);
      const q = await page.evaluate(async () => {
        const cfg = await import('/js/config.js'), w = window.__game.scene.debug.w; window.__pd = null;
        const sf = { x0: cfg.W * 0.14, x1: cfg.W * 0.86, y0: 300, y1: cfg.H - 222 }, tol = 24;
        let n = 0, out = 0, worst = 0, rjT = 0, back = false;
        for (let i = 0; i < 15 * 50 && !back; i++) {
          window.__lc.sim(1 / 15, false);
          if (!w.rejoin) { if (rjT > 0) back = true; continue; }
          rjT += 1 / 15; if (rjT < 1.5) continue; n++;
          const H0 = w.d3.height || 0.4, pts = [w.d3.anchor('head', new THREE.Vector3()), w.d3.anchor('nose', new THREE.Vector3()), w.d3.anchor('tail', new THREE.Vector3()), w.dpos.clone()];
          let o = 0; for (const p of pts) { const s = core.scr(p); if (s.behind) { o = 999; break; } o = Math.max(o, sf.x0 - s.x, s.x - sf.x1, sf.y0 - s.y, s.y - sf.y1); }
          worst = Math.max(worst, o); if (o > tol) out++;
        }
        return { n, out, worst: Math.round(worst), back, rjT: +rjT.toFixed(1) };
      });
      const ok = q.n > 15 && q.out <= q.n * 0.03; if (!ok) bad++;
      rows.push(`${kind}${R ? ' ' + R : ''}: ${ok ? 'ok' : 'FAIL'} walked back for ${q.rjT}s, dog past the safe area by > 24 px in ${q.out}/${q.n} frames (worst ${q.worst} px)`);
    }
    report('walked back: your dog stays whole inside the safe area', !bad, rows.join('; '));
  }
  // B) dropped on the far pavement / in the park, standing still
  for (const kind of ['across', 'park']) {
    await page.evaluate(() => window.__game.scene.debug.start());
    if (kind === 'park') await page.evaluate(() => window.__game.scene.debug.jump('park'));
    const at = await page.evaluate((k) => window.__lc.dropAt(k), kind);
    await shot('stray_' + kind + '_0');
    let back = null, info, jay = 0, n = 0, t = 0;
    for (let i = 0; i < 25 && !back; i++) { const r = await page.evaluate(() => window.__lc.sim(2, false)); jay += r.jay; n += r.n; t += 2; info = await page.evaluate(() => window.__lc.info()); if (i === 1) await shot('stray_' + kind + '_hint'); if (info.lane < 1.5 && !info.rejoin) back = { t, ...info }; }
    report(`dropped ${kind === 'across' ? 'across the road mid-street' : 'in the park'}, standing still: walked back`, !!back && !jay, `start ${JSON.stringify(at)} -> ${JSON.stringify(back || info)} road frames off a crossing ${jay}/${n}`);
  }
}
// ---- the pages around the walk, and the choices for people who play by keyboard or screen reader (on their own: --static 0 --live 0 --only QRSTU) ----
const SCREENS = [[360, 640], [412, 915], [884, 1104], [915, 412]], pages = k => !args.only || args.only.includes(k);
// the words of one drawn frame, each with its box in the game's own units
const words = () => page.evaluate(async () => {
  const g = window.__game, c = g.canvas.getContext('2d'), draw = c.fillText, out = [], frame = () => new Promise(r => requestAnimationFrame(r)); await frame(); await frame();
  c.fillText = function (s, x, y, mw) {
    const m = this.getTransform(), k = g.pixelRatio, q = this.measureText(s), w = Math.min(mw || 1e9, q.width), x0 = x - (this.textAlign === 'center' ? w / 2 : this.textAlign === 'right' ? w : 0);
    out.push({ s: String(s), x0: (m.a * x0 + m.e) / k, x1: (m.a * (x0 + w) + m.e) / k, y0: (m.d * (y - q.actualBoundingBoxAscent) + m.f) / k, y1: (m.d * (y + q.actualBoundingBoxDescent) + m.f) / k }); return draw.apply(this, arguments);
  };
  // (words scrolled out of sight don't count: follow the clipped areas)
  const old = { save: c.save, restore: c.restore, rect: c.rect, clip: c.clip }, stack = []; let cut = [-1e9, 1e9], last = null;
  c.save = function () { stack.push(cut); old.save.call(this); }; c.restore = function () { cut = stack.pop() || cut; old.restore.call(this); };
  c.rect = function (x, y, w, h) { const m = this.getTransform(), k = g.pixelRatio; last = [(m.d * y + m.f) / k, (m.d * (y + h) + m.f) / k]; old.rect.call(this, x, y, w, h); };
  c.clip = function () { if (last) cut = [Math.max(cut[0], last[0]), Math.min(cut[1], last[1])]; last = null; old.clip.apply(this, arguments); };
  const note = out.push.bind(out); out.push = w => { const y0 = Math.max(w.y0, cut[0]), y1 = Math.min(w.y1, cut[1]); if (y1 > y0) note({ ...w, y0, y1, whole: w.y0 >= cut[0] && w.y1 <= cut[1] }); };
  await frame(); out.length = 0; await frame(); c.fillText = draw; for (const k in old) delete c[k]; return out.slice();
});
const onScreen = async (name, wh, size) => { await page.setViewportSize({ width: wh[0], height: wh[1] }); await page.waitForFunction(([w, h]) => innerWidth === w && Math.abs(__game.scale - Math.min(w / 540, h / __game.H)) < 1e-6, [wh[0], wh[1]], { polling: 50 }); await page.evaluate(s => window.__game.ui.setPref('textSize', s), size); const l = await words(); if (args.shots) await page.screenshot({ path: path.join(out, `${name}_${wh.join('x')}_${size}.png`) }); return l; };
const normal = async () => { await page.setViewportSize({ width: 412, height: 915 }); await page.evaluate(() => { window.__game.ui.setPref('textSize', 'normal'); window.__game.ui.assist = false; }); };
if (pages('Q')) { // Q) by screen reader a choice waits four times as long, and an answer late in that time still counts; by touch it is over after about 9 s (on a loop with junctions that passes Market Lane first)
  await page.evaluate(async () => { window.__run = await import('/js/walk3d/run.js'); window.__game.timeScale = 1e-4; });
  const BTN = { friend: ['walk_play', 26], fork: ['walk_fork0', 33], gift: ['walk_market', 29], bench: ['walk_rest', 33] };
  for (const [type, [btn, wait]] of Object.entries(BTN)) for (const reader of [true, false]) {
    const asked = await page.evaluate(([type, reader]) => {
      const g = window.__game, D = g.scenes.walk.debug, S = g.scenes.walk._s; g.ui.assist = false; if (g.sceneName !== 'walk') g.go('walk'); const d = g.state.dogs.at(-1); S.dogId = d.id; d.needs.energy = d.needs.thirst = 100; g.state.walk.rest = {};
      D.start([...'ACFIMPOLHEA']); S.w.forks = type === 'fork' ? 0 : 9; S.w.flopCD = 1e9; D.jump(type); g.ui.assist = reader; const e = S.w.active; if (!e || e.type !== type) return false;
      window.__q = { w: S.w, e, t: 0, said: new Set(), res: { ...S.w.res } }; window.__qs = (sec) => { const q = window.__q; for (let t = 0; t < sec && q.w.active === q.e; t += 1 / 15) { window.__run.simulate(q.w, 1 / 15, { lead: false, step: 1 / 15 }); if (window.__run.choiceOpen(q.e)) q.t += 1 / 15; for (const f of q.w.floats) q.said.add(f.msg); } return q.w.active === q.e; };
      for (let i = 0; i < 60 && !window.__run.choiceOpen(e); i++) window.__qs(0.5); return window.__run.choiceOpen(e);
    }, [type, reader]);
    if (!asked) { report(`choice ${type}: it is asked`, false); continue; }
    if (!reader) { const t = await page.evaluate(() => { window.__qs(60); return window.__q.t; }); report(`choice ${type}, by touch, not answered: over by itself`, t > 7 && t < 9.5, `after ${t.toFixed(1)} s`); continue; }
    const open = await page.evaluate(s => window.__qs(s), wait); await words();
    const r = await page.evaluate(btn => { const g = window.__game, q = window.__q, w = q.w, there = g.ui.buttons.some(b => b.id === btn), t = q.t; if (there) g.ui.press(btn); window.__qs(60); return { asked: +t.toFixed(1), there, fun: +(w.res.fun - q.res.fun).toFixed(1), bond: +(w.res.bond - q.res.bond).toFixed(1), shop: !!w.shopAfter, picked: q.e.choice, said: [...q.said].join(' / ') }; }, btn);
    const paid = { friend: r.fun >= 10, fork: r.picked === 0, gift: r.shop, bench: r.bond >= 2 }[type];
    report(`choice ${type}, by screen reader, answered after ${wait} s: it still counts`, open && r.there && paid && !/On we go/.test(r.said), JSON.stringify(r));
  }
  // asked by keyboard, answered by finger later than touch alone would allow: the touch must not end the choice before the finger lifts
  const at = await page.evaluate(() => {
    const g = window.__game, D = g.scenes.walk.debug, S = g.scenes.walk._s, d = g.state.dogs.at(-1); g.ui.assist = false; S.dogId = d.id; d.needs.energy = d.needs.thirst = 100; g.state.walk.rest = {}; D.start([...'ACFIMPOLHEA']); S.w.forks = 9; S.w.flopCD = 1e9; D.jump('bench');
    const w = S.w, e = w.active; window.__q = { w, e, t: 0, said: new Set(), res: { ...w.res } }; for (let i = 0; i < 60 && !window.__run.choiceOpen(e); i++) window.__qs(0.5); g.ui.assist = true; window.__qs(15); return window.__run.choiceOpen(e);
  }); await words();
  const b = await page.evaluate(() => { const g = window.__game, b = g.ui.buttons.find(b => b.id === 'walk_rest'), k = g.canvas.clientWidth / 540; return b && [g.offX + (b.x + b.w / 2) * k, g.offY + (b.y + b.h / 2) * k]; });
  if (b) { await page.mouse.move(...b); await page.mouse.down(); await page.evaluate(() => window.__qs(0.3)); await words(); await page.mouse.up(); await words(); }
  const got = await page.evaluate(() => { const q = window.__q; window.__qs(60); return { late: !!q.e.timedOut, bond: +(q.w.res.bond - q.res.bond).toFixed(1) }; });
  report('choice bench, by keyboard, answered by finger after 15 s: it still counts', at && !!b && !got.late && got.bond >= 2, JSON.stringify({ at, b: !!b, ...got }));
  await normal(); await page.evaluate(() => { window.__game.timeScale = 1; });
}
const clash = l => { const o = []; l.forEach((a, i) => l.slice(i + 1).forEach(b => { if (a.s !== b.s && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 2 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 4) o.push(`"${a.s}" on "${b.s}"`); })); return o; };
// the results card of one short walk, filled with these results (a new walk for every screen would take the browser's memory)
const results = (name, r) => page.evaluate(([name, r]) => {
  const g = window.__game, W = g.scenes.walk, S = W._s; if (g.sceneName !== 'walk') g.go('walk');
  if (!window.__sum) { S.dogId = g.state.dogs.at(-1).id; g.state.walk.rest = {}; W.debug.start(); W.debug.finish(); window.__sum = S.sum; }
  S.mode = 'summary'; S.sum = { ...window.__sum, scroll: 0, maxScroll: 0, t: 9, dog: { ...window.__sum.dog, name }, ...r };
}, [name, r]);
if (pages('R')) { // R) the results card: no words over each other, also with a long name in large text
  for (const wh of SCREENS.slice(0, 3)) for (const size of ['normal', 'large']) {
    await results('Butterscotch', { nose: 1, heel: 2, dragged: 1, scooped: 1, tags: 1, finds: ['pinecone', 'shell', 'stick'] });
    const l = await onScreen('results', wh, size), bad = clash(l); report(`results card ${wh.join('x')} ${size}: no words over each other`, l.some(w => /good heels/.test(w.s)) && !bad.length, bad.join('; '));
  }
  await normal();
}
if (pages('U')) { // U) the results card after a long, eventful walk: every word can be read (dragging the card where it is too full) and nothing is over anything
  for (const wh of SCREENS) for (const size of ['normal', 'large']) {
    await results('Otis', {
      scooped: 2, nose: 2, heel: 2, dragged: 1, tags: 1, finds: ['treat', 'treat', 'marble', 'shell', 'shell', 'feather'], friends: ['Dumpling', 'Scout', 'Duchess', 'Noodle', 'Mochi'], places: ['Market Lane', 'Crumb Lane Bakery', 'Daisy Row', 'Seaglass Beach', 'Clover Park', 'Puddleby Pond', 'Foster Centre'], shopAfter: true, d: { bond: 10, fun: 41, energy: -61, thirst: -51, clean: -11 }, alerts: [['water', 'Thirsty after the walk: water bowl!', '#3d7fae'], ['bed', 'Tired paws from the walk: nap time', '#7a62a8']],
    });
    const read = new Set(), bad = new Set(); let l = await onScreen('long_results', wh, size), k = 0;
    for (; k < 12; k++) {
      l.filter(w => w.whole).forEach(w => read.add(w.s)); clash(l).forEach(b => bad.add(b)); const was = l.map(w => w.s + Math.round(w.y0)).join();
      const at = await page.evaluate(() => { const g = window.__game, r = g.canvas.getBoundingClientRect(), b = g.ui.buttons.find(b => b.id === 'walk_to_market'); return [r.left + r.width / 2, r.top + b.y / g.H * r.height - 12, r.height]; });
      await page.mouse.move(at[0], at[1]); await page.mouse.down(); await page.mouse.move(at[0], at[1] - at[2] * 0.08, { steps: 4 }); await page.mouse.up(); l = await words(); if (l.map(w => w.s + Math.round(w.y0)).join() === was) break;
    }
    if (args.shots) await page.screenshot({ path: path.join(out, `long_results_${wh.join('x')}_${size}_end.png`) });
    const said = [...read].join(' '), miss = ['Finds (', 'Dumpling', 'Mochi', 'Market Lane', 'Foster Centre', '2 junctions', '2 scooped!', 'good heels', 'Bond', '+10', 'Energy', '-61', 'Clean', '-11', 'Thirsty after', 'nap time', 'next walk.', 'Lovely!'].filter(w => !said.includes(w));
    const b = await page.evaluate(() => { const g = window.__game, b = g.ui.buttons.find(b => b.id === 'walk_done'), r = g.canvas.getBoundingClientRect(); return b.y + b.h < g.H && [r.left + (b.x + b.w / 2) / 540 * r.width, r.top + (b.y + b.h / 2) / g.H * r.height]; });
    if (b) await page.mouse.click(...b); const left = await page.evaluate(() => window.__game.scenes.walk._s.mode);
    report(`full results card ${wh.join('x')} ${size}: all of it can be read, "Lovely!" closes it`, !bad.size && !miss.length && left === 'map', `${k} drags${miss.length ? ', never seen: ' + miss.join(', ') : ''}${bad.size ? ', ' + bad.size + ' overlaps: ' + [...bad].slice(0, 6).join('; ') : ''}${left === 'map' ? '' : ', still open'}`);
  }
  await normal();
}
if (pages('S')) { // S) the map's forecast is told to its end, whatever the dog is called
  for (const name of ['Biscuit', 'Marshmallow', 'Sir Barksalot', 'Mwmwmwmwmwmw']) for (const wh of SCREENS) for (const size of ['normal', 'large']) {
    await page.evaluate(name => { const g = window.__game, d = g.state.dogs.at(-1); d.name = name; d.needs.energy = 100; g.state.walk.rest = {}; g.go('walk', { dogId: d.id, route: [...'AEHEA'] }); }, name);
    const l = await onScreen('forecast_' + name.replace(' ', ''), wh, size), H = await page.evaluate(async () => window.__game.H - (await import('/js/nav.js')).NAV_H), i = l.findIndex(w => /^Uses \d/.test(w.s)), f = i < 0 ? [] : l.slice(i, i + 4).filter(w => w.x0 < 40 && w.y0 > H - 72), said = f.map(w => w.s).join(' ');
    report(`forecast for ${name} ${wh.join('x')} ${size}`, /rests? .*\d+ min$|\d+ min rest$/.test(said) && f.every(w => w.x1 < 260 && w.y1 < H - 8), said);
  }
  // ...and every dog's card says its name in letters you can read, cut short where it is too wide
  for (const name of ['Pip', 'Butterscotch', 'Wwwwwwwwwwww']) for (const wh of SCREENS) for (const size of ['normal', 'large']) {
    await page.evaluate(name => { const g = window.__game; g.state.dogs.at(-1).name = name; g.go('walk', { dogId: g.state.dogs[0].id }); }, name);
    const l = await onScreen('card_' + name, wh, size), k = await page.evaluate(() => window.__game.scale), w = l.filter(w => w.s.startsWith(name.slice(0, 3)) && w.x0 > 270)[0], px = w ? (w.y1 - w.y0) * k : 0;
    report(`card of ${name} ${wh.join('x')} ${size}`, !!w && px >= 5.5 && w.x1 <= 540 - 12 && (name === 'Pip' ? w.s === name : true), w ? `"${w.s}" ${px.toFixed(1)} px high` : 'no name');
  }
  await normal();
}
if (pages('T')) { // T) by keyboard: when the button you pressed goes away, the next Enter must not open the earnings page
  const key = async k => { await page.keyboard.press(k); await page.waitForTimeout(700); return page.evaluate(() => (document.activeElement || {})._id || ''); };
  await page.evaluate(() => { const g = window.__game; g.state.walk.lastRoute = [...'AEHEA']; g.state.dogs[0].needs.energy = 100; g.state.walk.rest = {}; g.go('walk', { dogId: g.state.dogs[0].id }); document.activeElement.blur(); });
  let at = ''; for (let i = 0; i < 20 && at !== 'walk_last'; i++) at = await key('Tab');
  const next = at === 'walk_last' ? await key('Enter') : 'never got to Last walk', route = await page.evaluate(() => window.__game.scenes.walk._s.route.join('')); await key('Enter');
  const after = await page.evaluate(() => ({ scene: window.__game.sceneName, dialog: window.__game.ui.dialogStack.map(d => d.title).join() }));
  report('Enter on "Last walk" keeps you among the walk\'s own buttons', route === 'AEHEA' && /^walk_/.test(next) && after.scene === 'walk' && !after.dialog, `then on ${next}, Enter again -> ${JSON.stringify(after)}`);
  // a page that takes a moment to draw its first buttons: the focus is still there afterwards
  const kept = await page.evaluate(async () => {
    const g = window.__game, u = g.ui, wait = ms => new Promise(r => setTimeout(r, ms)), id = () => (document.activeElement || {})._id || 'nowhere'; g.go('walk'); await wait(700); [...document.querySelectorAll('#dg-a11y button')].find(b => b._id === 'nav_shop').focus(); const from = id();
    g.go('shop'); for (const k of ['buttons', 'zones']) Object.defineProperty(u, k, { get: () => [], set() {}, configurable: true }); await wait(600); for (const k of ['buttons', 'zones']) { delete u[k]; u[k] = []; } await wait(900); return [from, id()];
  });
  report('to a page that is slow to draw: the keyboard keeps its place', kept[0] === 'nav_shop' && kept[1] === 'nav_shop', kept.join(' -> '));
  await normal();
}
// overhead views of the paint, for people to look at: the café's junction (two streets at a tight angle) and the café's
// own mid-street crossing, from a loop whose bowl is across the road
if (args.shots && args.live !== '0') {
  const views = await page.evaluate(async () => {
    const { gfx, THREE } = await import('/js/gfx/gfx.js'), W = await import('/js/walk3d/world.js'), town = await import('/js/walk/town.js');
    const g = window.__game; window.__lc.cafeAcross(); g.scene.debug.jump('water');
    const w = g.scene.debug.w, e = w.active && w.active.type === 'water' ? w.active : w.events.find(ev => ev.type === 'water');
    const shots = [];
    const at = (x, z, h, name) => {
      const r = gfx.renderer, cam = new THREE.PerspectiveCamera(50, r.domElement.width / r.domElement.height, 0.5, 400);
      cam.position.set(x, h, z + h * 0.35); cam.lookAt(x, 0, z); r.render(w.world.scene, cam); shots.push([name, r.domElement.toDataURL('image/png')]);
    };
    const H = W.toWorld(town.NODES[town.PLACES.cafe.node].x, town.NODES[town.PLACES.cafe.node].y); at(H.x, H.z, 30, 'overhead_cafe_junction');
    if (e && e.crossing) at(e.crossing.x, e.crossing.z, 18, 'overhead_cafe_crossing');
    const mid = W.CROSSINGS.find(c => c.mid); if (mid) at(mid.x, mid.z, 18, 'overhead_mid_street');
    return shots;
  });
  for (const [name, url] of views) fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
  console.log('overhead shots:', views.map(v => v[0]).join(', '));
}
if (args.live !== '0') {
  const ns = await page.evaluate(async () => (await import('/js/walk3d/nav.js')).navStats);
  report('path searches are cheap', ns.maxMs < 60, `${ns.calls} searches, mean ${(ns.ms / Math.max(1, ns.calls)).toFixed(1)} ms, max ${ns.maxMs.toFixed(1)}${ns.slowest ? ' ' + JSON.stringify(ns.slowest) : ''} ms (headless desktop)`);
}
if (errors.length) { console.log('CONSOLE ERRORS:\n' + errors.slice(0, 10).join('\n')); fails++; }
if (args.v) console.log('snaps', JSON.stringify(await page.evaluate(() => window.__snapLog || [])));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close(); server.close();
process.exit(fails ? 1 : 0);
