// Manners Showcase checks on a stepped clock: enters by the real buttons and follows the guide drawn on the cue mat with a real
// pointer. Whatever signs a dog has learnt, copying the guide must be read as the trick the judge called, at the first try.
// Also: a full trophy shelf leaves its own title and count readable on every kind of phone.
// Usage: node tools/contestcheck.mjs [--shots <folder>] [--part shelf|fold|stay|skill|cues|prize|podium|signs]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') && a.push([v.slice(2), arr[i + 1]]), a), []));
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)), 'game');
if (args.shots) fs.mkdirSync(args.shots, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const server = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const browser = await chromium.launch();
let fails = 0; const ok = (good, what) => { if (!good) fails++; console.log((good ? 'ok    ' : 'FAIL  ') + what); };
const clock = () => {
  let t = 0, cb = null; const t0 = Date.now();
  performance.now = () => t; Date.now = () => t0 + t; window.requestAnimationFrame = f => { cb = f; return 1; };
  // step: only the last frame is really drawn (drawing is what is slow here)
  window.__go = (s, draw = 1) => {
    const r = window.__game.gfx.renderer, d = r.render, n = Math.max(1, Math.round(s / 0.05)); r.render = () => {};
    for (let i = 0; i < n; i++) { if (i === n - draw) r.render = d; t += 50; const f = cb; cb = null; if (f) f(t); }
    r.render = d;
  };
  // what the player sees on the mat: the guide (its dotted line; none = the tap mark) and the words on the screen
  window.__mat = () => {
    const c = __game.canvas.getContext('2d'), { moveTo, lineTo, fillText } = c, line = [], words = [];
    const dot = (f) => function (x, y) { if (c.getLineDash().join() === '2,16') line.push([x, y]); return f.call(c, x, y); };
    c.moveTo = dot(moveTo); c.lineTo = dot(lineTo); c.fillText = (s, ...a) => { words.push(String(s)); return fillText.call(c, s, ...a); };
    __go(0.05); Object.assign(c, { moveTo, lineTo, fillText }); return { line, words };
  };
};
const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 }), errors = [];
page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); }); page.on('pageerror', e => errors.push(e.message));
await page.addInitScript(clock); await page.goto(`http://localhost:${server.address().port}/index.html?demo=basic&scene=home`);
await page.waitForFunction(() => window.__game && window.__game.scene, null, { polling: 50 });
const ev = (f, a) => page.evaluate(f, a), go = s => ev(s => __go(s), s);
const box = await ev(() => { const r = __game.canvas.getBoundingClientRect(); return { x: r.left, y: r.top, k: r.width / 540 }; });
const at = ([x, y]) => [box.x + x * box.k, box.y + y * box.k];
async function draw(pts) { await page.mouse.move(...at(pts[0])); await page.mouse.down(); for (const p of pts.slice(1)) await page.mouse.move(...at(p)); await page.mouse.up(); await go(0.05); }
const press = async id => { if (!await ev(id => __game.debug.pressButton(id), id)) throw new Error('no button ' + id); await go(0.3); };
const circle = (cx, cy, r) => Array.from({ length: 25 }, (_, i) => { const a = -Math.PI / 2 + i / 24 * Math.PI * 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });

// One dog, fresh for the show. signs: trick -> the catalogue gesture whose shape is this dog's own sign for it.
const newDog = (tricks, signs = {}) => ev(async ([tricks, signs]) => {
  const { makeSign, gestureShape, resample } = await import('/js/training/gestures.js'), s = __game.state, d = s.dogs.at(-1);
  s.dogs = [d]; s.activeDogId = d.id; s.inventory.treat = 40; d.tricks = tricks; d.needs.energy = 100; d.signs = {};
  for (const [id, g] of Object.entries(signs)) d.signs[id] = makeSign(resample(gestureShape(g).map(([x, y]) => ({ x: x * 110, y: y * 110 })), 40));
}, [tricks, signs]);
// Teach Sit by playing the lesson, with a circle as the player's own sign.
async function teachSit() {
  await ev(() => { __game.go('training'); __go(0.5); }); const c = await ev(() => { const c = __game.scene.debugState.cards[0]; return [c.x + c.w / 2, c.y + c.h / 2]; });
  await draw([c, c]); await go(0.3);
  for (let k = 0; k < 60; k++) {
    const s = await ev(() => { const S = __game.scene.debugState, d = __game.state.dogs[0]; return { phase: S.T && S.T.phase, cele: !!S.cele, m: d.tricks.sit || 0, g: __game.scene.debugGeom() }; });
    if (s.cele) { await go(1); await draw([[270, 500], [270, 500]]); await go(0.2); if (s.m >= 50) return; }
    else if (s.phase === 'lure') { const { head, gy, bh, bw, cx, f } = s.g; await page.mouse.move(...at([head.x, head.y + 26])); await page.mouse.down(); await go(0.05); await page.mouse.move(...at([cx + f * bw * 0.12, gy - bh * 1.2 + 26])); await go(1.6); await page.mouse.up(); await go(0.1); }
    else if (s.phase === 'name' || s.phase === 'cue') { await draw(circle(270, 480, 90)); await go(0.4); }
    else if (s.phase === 'reward') { await press('reward_treat'); await go(0.8); }
    else await go(0.4);
  }
  throw new Error('Sit was not learnt');
}
// Plays one Novice round. stroke(cue) may draw something else than the guide; look(cue, mat) sees each cue first.
async function show(name, { stroke = () => null, look = () => {} } = {}) {
  await ev(() => { delete __game.state.contest; __game.state.dogs[0].needs.energy = 100; __game.go('contest'); __go(0.5); }); // (a new day's entries)
  await press('enter_obedience'); await press('contest_start');
  const res = {};
  for (let k = 0; k < 9; k++) {
    // on to the next cue (one that wasn't read runs out of time)
    const e = await ev(k => { const E = __game.scene._S.event, s = E.state; for (let n = 0; n < 400 && !/free/.test(s.phase) && !(s.phase === 'input' && s.marks.length === k); n++) __go(0.05, 0); return { phase: s.phase, id: E.item().ids[s.step] }; }, k);
    if (e.phase !== 'input') break;
    const mat = await ev(() => __mat()); look(e.id, mat);
    if (args.shots) await page.screenshot({ path: path.join(args.shots, `${name}-${e.id}.png`) });
    await draw(stroke(e.id) || (mat.line.length ? mat.line : [[270, 1000], [270, 1000]]));
    res[e.id] = await ev(() => { const s = __game.scene._S.event.state; return { read: s.phase === 'perform', line: s.judgeLine, pts: s.phase === 'perform' ? s.marks.at(-1).pts : null }; });
  }
  return res;
}
// Read as the trick that was called: done (6 and up) or "A brave try!" (2). Any other trick is 1, a stroke that isn't read gets nothing.
const fair = (name, res) => { ok(Object.keys(res).length === 5, `${name}: five cues ${Object.keys(res).join(', ')}`); for (const [id, r] of Object.entries(res)) ok(r.read && r.pts >= 2, `${name}: the guide for ${id} is read as ${id} "${r.line}"`); };

const want = part => !args.part || args.part === part;
const done = async () => { ok(!errors.length, `no console errors ${errors.slice(0, 2).join(' | ')}`); await browser.close(); server.close(); console.log(fails ? `${fails} FAILED` : 'ALL GOOD'); process.exit(fails ? 1 : 0); };
const resize = async (w, h) => { await page.setViewportSize({ width: w, height: h }); await page.waitForFunction(([w, h]) => innerWidth === w && Math.abs(__game.scale - Math.min(w / 540, h / __game.H)) < 1e-6, [w, h], { polling: 50 }); };
// Into an event by its buttons. cls: the class of the show, prac: practice.
async function enter(type, { cls = 0, prac = false } = {}) {
  await ev(([type, cls]) => { const s = __game.state, d = s.dogs[0]; delete s.contest; d.needs.energy = 100; s.inventory.disc = 1; (s.flags ??= {}).rulesSeen = { disc: 1, agility: 1, obedience: 1 }; __game.go('contest'); __go(0.3); s.contest.dogClasses = { [d.id]: { disc: 0, obedience: 0, agility: 0, [type]: cls } }; __go(0.1); }, [type, cls]);
  await press((prac ? 'practice_' : 'enter_') + type); if (!prac) await press('contest_start');
}
const until = (phases, max = 40) => ev(([ph, max]) => { const at = () => __game.scene._S.event ? __game.scene._S.event.state.phase : 'over'; for (let s = 0; s < max && !ph.includes(at()) && at() !== 'over'; s += 0.05) __go(0.05, 0); return at(); }, [phases, max]);

if (want('fold')) { // folding or unfolding the phone moves the ground: the ring and the flying disc go with it
  await newDog({ sit: 100 }); await ev(() => { __game.state.dogs[0].skills = { disc: 60 }; }); const small = [412, 915], big = [884, 1104];
  const swipe = async () => { const b = await ev(() => { const r = __game.canvas.getBoundingClientRect(); return { x: r.left, y: r.top, k: r.width / 540, H: __game.H }; }); Object.assign(box, b); await draw(Array.from({ length: 12 }, (_, i) => [180 + i * 13, b.H * 0.75 - i * 8.5])); };
  await enter('disc', { cls: 2 }); await until(['ready']); const up = []; for (const s of [small, big, small]) { await resize(...s); up.push(await ev(() => { __go(0.1); const s = __game.scene._S.event.state; return Math.round(s.idleArc[0].y - s.ring.y); })); }
  ok(up.every(h => Math.abs(h - up[0]) < 2), `fold: the ring's height above the hand stays the same: ${up.join()}`);
  let plain = 0;
  for (const [name, from, ...sizes] of [['no fold', small], ['unfolded in flight', small, big], ['unfolded and folded in flight', small, big, small], ['folded in flight', big, small]]) {
    await resize(...from); await enter('disc'); await until(['ready']); await ev(() => { __game.scene._S.event.state.wind = 0; }); await swipe(); await go(0.9); const fly = await ev(() => __game.scene._S.event.state.phase);
    for (const s of sizes) { await resize(...s); await go(0.1); }
    const end = await until(['caught', 'missed']), pts = await ev(() => __game.scene._S.event.state.scores[0]?.pts); plain ||= pts; ok(fly === 'flight' && end === 'caught' && Math.abs(pts - plain) < 0.5, `fold: ${name}: a throw within reach is ${end}, ${pts} points`);
  }
  await resize(...small); const r = await ev(() => { const r = __game.canvas.getBoundingClientRect(); return { x: r.left, y: r.top, k: r.width / 540 }; }); Object.assign(box, r);
}
if (want('stay')) { // only the finger that holds the Stay can end it
  const cdp = await page.context().newCDPSession(page), A = { id: 0, p: [270, 950] }, B = { id: 1, p: [420, 1000] }, C = { id: 1, p: [420, 930] };
  // (touchEnd names the fingers that lift)
  const touch = async (type, ...l) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: l.map(({ id, p }) => { const [x, y] = at(p); return { x, y, id }; }) }); await go(0.05); }; await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  await newDog({ sit: 100, down: 100, shake: 100, spin: 100, jump: 100, beg: 100, bow: 100 }); await ev(() => { __game.state.dogs[0].bond = 100; });
  for (const [name, held, play] of [['one finger', true, async s => { await go(s); await touch('touchEnd', A); }],
    ['a second finger comes, moves and goes', true, async s => { await touch('touchStart', A, B); await touch('touchMove', A, C); await touch('touchEnd', C); await go(s - 1); await touch('touchEnd', A); }],
    ['the holding finger goes, the second stays', false, async () => { await touch('touchStart', A, B); await touch('touchEnd', A); await touch('touchEnd', B); }]]) {
    await enter('obedience', { cls: 2 }); await ev(() => { const r = __game.scene._S.event.routine; r.unshift(r.splice(r.findIndex(k => k.kind === 'hold'), 1)[0]); }); await until(['input']); // (the Stay comes first)
    await touch('touchStart', A); await go(1); await play(await ev(() => __game.scene._S.event.item().secs)); const m = await ev(() => { const s = __game.scene._S.event.state; return { line: s.judgeLine, pts: s.marks.at(-1)?.pts }; });
    ok(held ? m.pts >= 5 : m.pts < 5 && /too soon/.test(m.line), `stay: ${name}: "${m.line}" ${m.pts}`);
  }
  // the same for a trick's sign: a palm that comes and goes while you draw changes nothing, and a cancelled palm neither
  for (const [name, off] of [['one finger', ''], ['a second finger comes and goes', 'lift'], ['the phone takes a second finger away', 'cancel']]) {
    await enter('obedience', { cls: 2 }); await ev(() => { const r = __game.scene._S.event.routine; r.unshift(r.splice(r.findIndex(k => k.kind === 'trick'), 1)[0]); }); await until(['input']);
    const cue = await ev(() => { const l = __game.scene._S.event.cuePath(); return l.length > 2 ? l : [l[0], [(l[0][0] + l.at(-1)[0]) / 2, (l[0][1] + l.at(-1)[1]) / 2], l.at(-1)]; }), half = Math.floor(cue.length / 2);
    await touch('touchStart', { id: 0, p: cue[0] });
    for (let i = 1; i < cue.length; i++) {
      if (i === half && off === 'lift') { await touch('touchStart', { id: 0, p: cue[i - 1] }, B); await touch('touchMove', { id: 0, p: cue[i - 1] }, C); await touch('touchEnd', C); }
      if (i === half && off === 'cancel') await ev(() => { const e = __game.scene._S.event, p = { id: 99, x: 420, y: 930 }; e.onDown(p); e.onCancel(p); });
      await touch('touchMove', { id: 0, p: cue[i] });
    }
    await touch('touchEnd', { id: 0, p: cue.at(-1) }); const m = await ev(() => { const s = __game.scene._S.event.state; return { line: s.judgeLine, m: s.marks[0] }; });
    ok(m.m?.ok && m.m.pts >= 7, `sign: ${name}: "${m.line}" ${JSON.stringify(m.m)}`);
  }
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
}
if (want('skill')) { // the results name the skill the dog really gained
  await newDog({ sit: 100 });
  for (const skill of [100, 99.8, 60]) for (const prac of [true, false]) {
    await ev(v => { const d = __game.state.dogs[0]; d.skills = { disc: v }; delete d.practiceDay; }, skill); await enter('disc', { prac }); await ev(() => { __game.scene._S.event.state.auto = true; }); const end = await until([], 90);
    const r = await ev(() => { __go(4); return { words: __mat().words.filter(w => /[+(]\+?[\d.]+( skill|\))$|best/.test(w)).join(' | '), now: __game.state.dogs[0].skills.disc }; }), said = +(r.words.match(/\+([\d.]+)/)?.[1] || 0), real = Math.round((r.now - skill) * 10) / 10;
    ok(end === 'over' && said === real && (skill < 100 ? said > 0 : !/\+/.test(r.words)), `skill: ${prac ? 'practice' : 'contest'}, ${skill} to ${r.now}, says "${r.words}"`);
  }
}
if (want('cues')) { // the judge calls every trick of a Novice round once
  await newDog({ sit: 100, down: 100, shake: 100, spin: 100, speak: 100 });
  const r = await ev(async () => {
    const { createObedience, restPose } = await import('/js/contest/obedience.js'), { TRICKS } = await import('/js/data/tricks.js'), d = __game.state.dogs[0], out = []; await new Promise(r => setTimeout(r, 300));
    for (let cls = 0; cls < 5; cls++) {
      const o = { n: cls ? 40 : 160, twice: 0, bad: 0 }; out.push(o);
      for (let i = 0; i < o.n; i++) {
        __game.clockOffsetMs = (__game.clockOffsetMs || 0) + 977; const E = createObedience({ dog: d, cls, onFinish() {} }), ids = E.routine.map(x => x.ids[0]); let rest = 'stand', prev = null; E.dispose();
        if (new Set(ids).size < ids.length) o.twice++;
        if (E.routine[0].kind !== 'trick' || E.routine.some(it => { const bad = it.kind !== 'hold' && (TRICKS[it.ids[0]].pose === rest || it.ids[0] === prev); prev = it.ids.at(-1); rest = it.kind === 'hold' ? 'sit' : restPose(prev); return bad; })) o.bad++;
      }
    }
    return out;
  });
  ok(!r[0].twice, `cues: Novice rounds that call one trick twice and leave another out: ${r[0].twice} of ${r[0].n}`);
  ok(!r.some(o => o.bad), `cues: rounds that call the pose the dog rests in, or the last trick again, by class: ${r.map(o => o.bad).join()}`);
}
if (want('prize')) { // the 1st prize line stands out from what is behind it (4.5:1)
  await newDog({ sit: 100 });
  for (const type of ['obedience', 'disc', 'agility']) for (const [w, h] of [[360, 640], [412, 915]]) {
    await resize(w, h);
    const r = await ev(type => {
      const g = __game, s = g.state; delete s.contest; s.inventory.disc = 1; g.go('contest'); __go(0.3); g.debug.pressButton('rules_ok'); __go(0.2); g.debug.pressButton('enter_' + type); __go(2);
      const c = g.canvas.getContext('2d'), draw = c.fillText, k = g.pixelRatio; let b = null, ink = true;
      c.fillText = function (t, x, y) { if (/^1st prize/.test(t)) { const q = this.measureText(t); b = [x - q.width / 2, y - q.actualBoundingBoxAscent, q.width, q.actualBoundingBoxAscent + q.actualBoundingBoxDescent].map(v => Math.round(v * k)); if (!ink) return; } return draw.apply(this, arguments); };
      const shot = on => { ink = on; __go(0.05); const p = document.createElement('canvas'); [p.width, p.height] = [b[2], b[3]]; const q = p.getContext('2d'), u = g.gfx.canvas.width / g.canvas.width; g.gfx.render(0); q.drawImage(g.gfx.canvas, b[0] * u, b[1] * u, b[2] * u, b[3] * u, 0, 0, b[2], b[3]); q.drawImage(g.canvas, ...b, 0, 0, b[2], b[3]); return q.getImageData(0, 0, b[2], b[3]).data; };
      const A = shot(true), B = shot(false); c.fillText = draw; const lum = (d, i) => [0, 1, 2].reduce((n, j) => { const v = d[i + j] / 255; return n + [0.2126, 0.7152, 0.0722][j] * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
      const diff = []; for (let i = 0; i < A.length; i += 4) diff.push([Math.abs(lum(A, i) - lum(B, i)), i]); diff.sort((a, b) => b[0] - a[0]); const top = diff.slice(0, Math.ceil(diff.length * 0.08)), mean = d => top.reduce((n, [, i]) => n + lum(d, i), 0) / top.length, a = mean(A), z = mean(B); return (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05);
    }, type);
    ok(r >= 4.5, `prize: ${type} ${w}x${h}: contrast ${r.toFixed(1)} to 1`);
  }
  await resize(412, 915);
}
if (want('podium')) { // each score on the podium stays on one line on its pill, below the dog's name
  await newDog({ sit: 100 }); await ev(() => { __game.state.dogs[0].skills = { disc: 60 }; }); await enter('disc'); await ev(() => { __game.scene._S.event.state.auto = true; }); await until([], 90); await ev(() => __go(5));
  for (const [w, h] of [[360, 640], [412, 915], [884, 1104], [915, 412]]) for (const size of ['normal', 'large']) {
    await resize(w, h);
    const r = await ev(size => {
      const g = __game, E = g.scene._S.summary.entrants, c = g.canvas.getContext('2d'), draw = c.fillText, said = []; g.ui.setPref('textSize', size);
      E.slice(0, 3).forEach((e, i) => { e.result.label = ['27.9s clear', '34.0s clear', '45.2s (2F)'][i]; }); __go(0.2);
      c.fillText = function (t, x, y) { if (this.textAlign === 'center') said.push([String(t), x, y, parseFloat(this.font.match(/([\d.]+)px/)[1])]); return draw.apply(this, arguments); }; __go(0.05); c.fillText = draw;
      return E.slice(0, 3).map(e => { const at = s => said.filter(t => t[0] === s).sort((a, b) => a[2] - b[2])[0], score = at(e.result.label), name = at(e.dog); return { score: e.result.label, px: score && score[3] * g.scale, gap: score && name && score[2] - name[2] - (score[3] + name[3]) * 0.36 }; });
    }, size);
    if (args.shots) await page.screenshot({ path: path.join(args.shots, `podium_${w}x${h}_${size}.png`) });
    ok(r.every(o => o.px && o.gap > 0), `podium ${w}x${h} ${size}: ${r.map(o => o.px ? `"${o.score}" ${o.px.toFixed(1)} px high, ${o.gap?.toFixed(0)} below the name` : `"${o.score}" is broken up`).join(', ')}`);
  }
  await ev(() => __game.ui.setPref('textSize', 'normal')); await resize(412, 915);
}
// The words on the shelf look the same whatever stands on it: rosettes of another colour, cups of another size.
for (const [w, h] of want('shelf') ? [[360, 640], [412, 915], [884, 1104], [915, 412]] : []) for (const size of ['normal', 'large']) {
  await resize(w, h);
  const r = await ev(async size => {
    const g = __game, c = g.canvas.getContext('2d', { willReadFrequently: true }), draw = c.fillText, k = () => g.pixelRatio; g.ui.setPref('textSize', size); let box = [], cup = false;
    const show = (place, cls) => {
      g.state.trophies = Array.from({ length: 9 }, (_, i) => ({ type: 'disc', cls, place, dog: 'Pip', kind: place === 1 ? 'cup' : 'rosette', at: i })); g.go('contest'); __go(0.4); box = [];
      c.fillText = function (s, x, y) { if (s === 'Dandelion Cup') cup = true; if (/Trophy shelf|rosettes? /.test(s)) { const q = this.measureText(s), w = q.width; box.push([this.textAlign === 'right' ? x - w : x, y - q.actualBoundingBoxAscent, w, q.actualBoundingBoxAscent + q.actualBoundingBoxDescent]); } return draw.apply(this, arguments); };
      __go(0.05); c.fillText = draw; return box.map(b => c.getImageData(...b.map(v => Math.round(v * k()))).data);
    };
    const diff = (a, b) => a.map((d, i) => { let n = 0; for (let j = 0; j < d.length; j += 4) if (Math.abs(d[j] - b[i][j]) + Math.abs(d[j + 1] - b[i][j + 1]) + Math.abs(d[j + 2] - b[i][j + 2]) > 30) n++; return n; });
    return { rosettes: diff(show(2, 0), show(3, 0)), cups: diff(show(1, 0), show(1, 4)), box: box.map(b => b.map(Math.round)), cup };
  }, size);
  if (args.shots) await page.screenshot({ path: path.join(args.shots, `shelf_${w}x${h}_${size}.png`) });
  ok(r.box.length === 2 && ![...r.rosettes, ...r.cups].some(n => n), `shelf ${w}x${h} ${size}: nothing stands in front of its words (covered pixels: rosettes ${r.rosettes}, cups ${r.cups})`); if (h === 640) ok(r.cup, `shelf ${w}x${h} ${size}: the cards above it keep the name of their cup`);
}
await ev(() => { __game.ui.setPref('textSize', 'normal'); __game.state.trophies = []; }); await page.setViewportSize({ width: 412, height: 915 });
if (!want('signs')) await done();

await newDog({ sit: 100, shake: 60 });
fair('no own signs', await show('plain'));

await newDog({}); await teachSit();
let label = '';
fair('Sit taught with a circle', await show('taught', { look: (id, m) => { if (id === 'sit') label = m.words.filter(w => /swipe|sign|circle/i.test(w)).join(); } }));
ok(label && !/swipe/i.test(label), `Sit taught with a circle: the line under Sit doesn't name the standard gesture "${label}"`);
await ev(() => { __game.state.dogs[0].tricks.sit = 100; });
const other = await show('other', { stroke: id => id === 'sit' ? null : circle(270, 960, 100) });
ok(other.down.pts === 1 && /That was Sit/.test(other.down.line), `Sit's circle when Lie Down is called is still Sit "${other.down.line}"`);

// each sign is the standard gesture of another trick; Speak was learnt before dogs had own signs, so it keeps its standard one
await newDog({ sit: 100, down: 100, shake: 100, spin: 100, speak: 100 }, { sit: 'tap-paw', down: 'zigzag', shake: 'circle', spin: 'swipe-down-long' });
fair('signs swapped around', await show('swapped'));

await done();
