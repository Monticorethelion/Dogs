// Pose check: puts every breed at every age into every pose, without drawing, and measures dog parts that get lost:
// sunk into the floor, hidden inside the body, or pinched thin where a leg bends too far for the skin around it.
// Usage: node tools/posecheck.mjs [--root path/to/repo] [--of 1/3] [--breeds husky,lab] [--poses sleep,lie] [--ages 2.5,30] [--all 1]
//   --root measures another checkout with the same checks; --of splits the breeds so parts can run side by side.
// Numbers: clip = share of a front leg inside the head and muzzle, for dogs lying or asleep; sunk = share of the part below the floor (depth in dog heights); hidden = share of the paw inside the body; pinched = how
// thick the leg is at a joint against its thickness when standing (1 = the same); wide = hindquarters against the chest.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') && a.push([v.slice(2), arr[i + 1]]), a), []));
const root = path.join(path.resolve(args.root || fileURLToPath(new URL('..', import.meta.url))), 'game');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]), f = path.join(root, u === '/' ? 'index.html' : u);
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const BREEDS = ['husky', 'lab', 'corgi', 'beagle', 'pug', 'poodle', 'dachshund', 'collie', 'shiba', 'mutt'], [k, n] = (args.of || '1/1').split('/').map(Number);
const breeds = (args.breeds ? args.breeds.split(',') : BREEDS).filter((_, i) => i % n === k - 1), ages = (args.ages || '2.5,7,30,118').split(',').map(Number);
// pose: [seconds at which to look, ...]; the last number of a pose with speed is that speed in dog heights a second
const POSES = { stand: [2], walk: [2, 2.1, 2.2, 2.3, 2.4, 2.5], run: [2, 2.05, 2.1, 2.15, 2.2, 2.25, 2.3], sit: [2.5], lie: [2.5, 4], sleep: [2, 4, 8], belly: [2.5, 3.6, 5.2], beg: [2.5, 2.9], bow: [2], shake: [2], paw: [2, 2.3], highfive: [2], playdead: [2.5], dig: [2, 2.1, 2.2, 2.3], crawl: [2], scratch: [1.0, 1.2], jump: [0.3, 0.6, 0.8], roll: [0.4, 0.7, 0.9, 1.2], eat: [2], sniff: [2, 3] };
const poses = args.poses ? args.poses.split(',') : Object.keys(POSES);

const browser = await chromium.launch(), page = await browser.newPage(); page.on('pageerror', e => console.log('page error', e.message));
await page.goto(`http://localhost:${server.address().port}/index.html?demo=basic&scene=dog3d`);
await page.waitForFunction(() => window.__game && window.__game.scene, null, { polling: 100 });
await page.evaluate(() => { window.requestAnimationFrame = () => 1; });
let bad = 0, count = 0; const worst = {};
for (const breed of breeds) for (const months of ages) {
  const rows = await page.evaluate(async ({ breed, months, poses, POSES }) => {
    const { createDog3D } = await import('./js/dog3d/dog3d.js'), { loadSculpts } = await import('./js/dog3d/sculpt.js'), { MS_PER_DOG_MONTH } = await import('./js/state.js').then(m => m.MS_PER_DOG_MONTH ? m : import('./js/data/breeds.js')).catch(() => ({}));
    const { THREE } = await import('./js/gfx/gfx.js'); await loadSculpts([breed]);
    const now = Date.now(), v = new THREE.Vector3(), q = new THREE.Vector3(), out = [];
    for (const pose of poses) {
      let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      const d = createDog3D({ id: 'p', name: 'P', breed, birthAt: now - months * (MS_PER_DOG_MONTH || window.__mpm || 86400000), coat: null, personality: {}, needs: { clean: 100, hunger: 80, thirst: 80, energy: 80, fun: 70 }, accessory: null, headwear: null }, { now, idle: false });
      const rig = d._rig(), L = rig.L, B = rig.B, h = L.withers, body = d.meshes.find ? d.meshes.find(m => m.geometry && m.geometry.attributes.furD) : d.meshes.body, G = body.geometry.attributes;
      const names = Object.keys(B), P = G.position.array, SI = G.skinIndex.array, SW = G.skinWeight.array, nv = L.body.vcount, R = names.map(k => rig.rest[k]);
      const main = new Uint8Array(nv); for (let i = 0; i < nv; i++) { let m = 0; for (let a = 1; a < 4; a++) if (SW[i * 4 + a] > SW[i * 4 + m]) m = a; main[i] = SI[i * 4 + m]; }
      const byName = Object.fromEntries(names.map(k => [k, B[k]])), set = (...ks) => new Set(ks.map(k => byName[k]).filter(x => x !== undefined));
      const groups = { head: set('head', 'jaw', 'nose', 'lipL', 'lipR'), pawL: set('pawL', 'toeL'), pawR: set('pawR', 'toeR'), pawHL: set('pawHL', 'toeHL'), pawHR: set('pawHR', 'toeHR'), foreL: set('armL', 'foreL', 'carpL'), foreR: set('armR', 'foreR', 'carpR'), haunchL: set('hipL', 'thighL', 'shinL', 'metaL'), haunchR: set('hipR', 'thighR', 'shinR', 'metaR') };
      const verts = Object.fromEntries(Object.entries(groups).map(([k, s]) => [k, [...Array(nv).keys()].filter(i => s.has(main[i]))]));
      // rings of skin around the leg joints
      const rings = {};
      for (const s of ['L', 'R']) for (const [nm, a, b, c, rr] of [['elbow', 'arm', 'fore', 'carp', 0.045], ['wrist', 'fore', 'carp', 'paw', 0.045], ['fetlock', 'carp', 'paw', 'toe', 0.045], ['hock', 'shin', 'meta', 'pawH', 0.05], ['ankle', 'meta', 'pawH', 'toeH', 0.045]]) {
        const A = R[byName[a + s]], J = R[byName[b + s]], C = R[byName[c + s]]; if (!A || !J || !C) continue;
        const ax = [0, 1, 2].map(i => (C[i] - J[i]) + (J[i] - A[i])), l = Math.hypot(...ax), ok = set(a + s, b + s, c + s), r = [];
        for (let i = 0; i < nv; i++) { if (!ok.has(main[i])) continue; const w = [0, 1, 2].map(e => P[i * 3 + e] - J[e]), t = (w[0] * ax[0] + w[1] * ax[1] + w[2] * ax[2]) / l; if (Math.abs(t) < 0.014 * h && Math.hypot(...w) < 0.11 * h) r.push(i); }
        if (r.length > 7) rings[nm + s] = r;
      }
      const skin = (i, o) => { let x = 0, y = 0, z = 0; for (let a = 0; a < 4; a++) { const w = SW[i * 4 + a]; if (!w) continue; const b = SI[i * 4 + a], e = rig.mm[b].elements, r = R[b], lx = P[i * 3] - r[0], ly = P[i * 3 + 1] - r[1], lz = P[i * 3 + 2] - r[2]; x += w * (e[0] * lx + e[4] * ly + e[8] * lz + e[12]); y += w * (e[1] * lx + e[5] * ly + e[9] * lz + e[13]); z += w * (e[2] * lx + e[6] * ly + e[10] * lz + e[14]); } return o.set(x, y, z); };
      // second widest spread of a ring: its thinner diameter, once the ring's own plane is taken out
      const thin = (pts) => {
        const m = [0, 0, 0]; for (const p of pts) for (let e = 0; e < 3; e++) m[e] += p[e] / pts.length; const c = [0, 0, 0, 0, 0, 0];
        for (const p of pts) { const [x, y, z] = [p[0] - m[0], p[1] - m[1], p[2] - m[2]]; c[0] += x * x; c[1] += y * y; c[2] += z * z; c[3] += x * y; c[4] += x * z; c[5] += y * z; }
        const [a, b, d2, e, f, g] = c.map(x => x / pts.length), t = (a + b + d2) / 3, p1 = e * e + f * f + g * g, p = Math.sqrt(((a - t) ** 2 + (b - t) ** 2 + (d2 - t) ** 2 + 2 * p1) / 6) || 1e-9;
        const A = [(a - t) / p, (b - t) / p, (d2 - t) / p, e / p, f / p, g / p], r = Math.max(-1, Math.min(1, (A[0] * (A[1] * A[2] - A[5] ** 2) - A[3] * (A[3] * A[2] - A[5] * A[4]) + A[4] * (A[3] * A[5] - A[1] * A[4])) / 2)), ph = Math.acos(r) / 3;
        const l1 = t + 2 * p * Math.cos(ph), l3 = t + 2 * p * Math.cos(ph + 2 * Math.PI / 3); return Math.sqrt(Math.max(0, 3 * t - l1 - l3));
      };
      const rest = Object.fromEntries(Object.entries(rings).map(([k, r]) => [k, thin(r.map(i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]))]));
      const balls = [['ribs', [0, L.yc, L.zC], [L.cRx, L.cRy, L.cRz * 1.2]], ['belly', [0, (L.yR + L.yc) / 2, (L.zR + L.zC) / 2], [(L.rRx + L.cRx) / 2, (L.rRy + L.cRy) / 2 * 0.95, (L.zC - L.zR) * 0.5]], ['pelvis', [0, L.yR, L.zR], [L.rRx, L.rRy, L.rRz]], ['head', rig.rest.head, [L.hR * 0.8, L.hR * 0.8, L.hR * 0.8]]].map(([b, c, r]) => ({ b: byName[b], c, r }));
      // the head and muzzle as balls, sized from the skin that follows the head bone: the leg beside it may touch, not enter
      const hv = [...Array(nv).keys()].filter(i => names[main[i]] === 'head' || names[main[i]] === 'jaw'), hz = hv.map(i => P[i * 3 + 2]), z0 = Math.min(...hz), z1 = Math.max(...hz), headBalls = [];
      for (let e = 0; e < 5; e++) { const a = z0 + (z1 - z0) * e / 5, b = z0 + (z1 - z0) * (e + 1) / 5, l = hv.filter(i => P[i * 3 + 2] >= a && P[i * 3 + 2] <= b); if (l.length < 8) continue; const q = (k, f) => { const x = l.map(i => P[i * 3 + k]).sort((m, n) => m - n); return x[Math.floor((x.length - 1) * f)]; }; const y0 = q(1, 0.05), y1 = q(1, 0.95); headBalls.push({ b: byName.head, c: [0, (y0 + y1) / 2, (a + b) / 2], r: [q(0, 0.95) * 0.9, (y1 - y0) / 2 * 0.9, (b - a) * 0.8] }); }
      const inv = new THREE.Matrix4(), speed = pose === 'walk' ? 0.32 : pose === 'run' ? 1.7 : 0;
      d.setAction(speed ? 'stand' : pose, { loop: true }); d.setSpeed(speed * Math.sqrt(9.8 * d.height * 0.8));
      let t = 0;
      for (const at of POSES[pose]) {
        while (t < at) { d.update(1 / 60, now + t * 1000); t += 1 / 60; }
        const row = { breed, months, pose, at, sunk: {}, hidden: {}, pinch: {}, clip: {} };
        for (const [g, list] of Object.entries(verts)) {
          let below = 0, low = 0; const pts = list.map(i => { skin(i, v); if (v.y < -0.006 * h) below++; low = Math.min(low, v.y); return [v.x, v.y, v.z]; });
          row.sunk[g] = [below / list.length, -low / h];
          if (/^(fore|paw[LR]$)/.test(g) && (pose === 'sleep' || pose === 'lie')) { const seen = new Set(); for (const b of headBalls) { inv.copy(rig.mm[b.b]).invert(); const r = R[b.b]; pts.forEach((p, j) => { q.set(...p).applyMatrix4(inv); if (((q.x + r[0] - b.c[0]) / b.r[0]) ** 2 + ((q.y + r[1] - b.c[1]) / b.r[1]) ** 2 + ((q.z + r[2] - b.c[2]) / b.r[2]) ** 2 < 1) seen.add(j); }); } row.clip[g] = seen.size / list.length; }
          if (g.startsWith('paw')) { let inside = 0; const seen = pts.map(() => 0); for (const b of balls) { inv.copy(rig.mm[b.b]).invert(); pts.forEach((p, j) => { if (seen[j]) return; q.set(...p).applyMatrix4(inv); const r = R[b.b]; if (((q.x + r[0] - b.c[0]) / b.r[0]) ** 2 + ((q.y + r[1] - b.c[1]) / b.r[1]) ** 2 + ((q.z + r[2] - b.c[2]) / b.r[2]) ** 2 < 0.95) { seen[j] = 1; inside++; } }); } row.hidden[g] = inside / list.length; }
        }
        for (const [k, r] of Object.entries(rings)) row.pinch[k] = thin(r.map(i => { skin(i, v); return [v.x, v.y, v.z]; })) / rest[k];
        // width of the hindquarters against the chest (seen from above)
        let hw = 0; for (let i = 0; i < nv; i += 3) { const b = names[main[i]]; if (/^(thigh|hip|shin|pelvis)/.test(b)) { skin(i, v); hw = Math.max(hw, Math.abs(v.x)); } } row.wide = hw / L.cRx;
        out.push(row);
      }
      d.dispose();
    }
    return out;
  }, { breed, months, poses, POSES });
  for (const r of rows) {
    count++; const f = [], note = (kind, part, val, txt) => { f.push(txt); const key = `${r.pose} ${kind} ${part}`, w = worst[key] || (worst[key] = { n: 0, val: -1 }); w.n++; if (val > w.val) { w.val = val; w.txt = `${breed} ${months}m at ${r.at}s: ${txt}`; } };
    const pct = x => Math.round(x * 100) + '%';
    for (const [g, [share, deep]] of Object.entries(r.sunk)) if (g === 'head' ? share > 0.04 || deep > 0.03 : g.startsWith('paw') ? share > 0.3 && deep > 0.02 || deep > 0.05 : share > 0.12 && deep > 0.05) note('sunk', g.replace(/[LR]$/, ''), deep, `${g} ${pct(share)} under the floor, ${deep.toFixed(3)} deep`);
    for (const [g, share] of Object.entries(r.hidden)) if (share > 0.35) note('hidden', g.replace(/[LR]$/, ''), share, `${g} ${pct(share)} inside the body`);
    for (const [g, share] of Object.entries(r.clip)) if (share > 0.05) note('clip', g.replace(/[LR]$/, ''), share, `${g} ${pct(share)} inside the head`);
    for (const [g, k2] of Object.entries(r.pinch)) if (k2 < 0.6) note('pinched', g.replace(/[LR]$/, ''), 1 - k2, `${g} pinched to ${pct(k2)}`);
    if (['lie', 'sleep', 'sit'].includes(r.pose) && r.wide > 1.6) note('wide', 'hindquarters', r.wide, `hindquarters ${r.wide.toFixed(2)} times the chest`);
    if (f.length) bad++; if (args.all && f.length) console.log(breed, months, r.pose, r.at, f.join('; '));
  }
}
for (const [key, w] of Object.entries(worst).sort((a, b) => b[1].n - a[1].n)) console.log(`${String(w.n).padStart(4)}  ${key.padEnd(28)} worst ${w.txt}`);
console.log(bad ? `${bad} of ${count} looks have a lost part` : `ALL GOOD (${count} looks)`);
await browser.close(); server.close(); process.exit(bad ? 1 : 0);
