// Scene: walk. Step 1: trace a loop on the hand-drawn map of Bramblewick. Step 2: the walk itself, in 3D
// (walk3d/run.js): you lead your dog around the real streets of the loop on a physical leash, with moments
// (walk3d/events3d.js) along the way. Step 3: a summary card over the dog sitting at your front door.
import { game } from '../game.js';
import { ui, PAL, text, panel, roundRect, wrapText, measureWrap, icon, font, tpx, FONT } from '../ui.js';
import { drawNav, NAV_H } from '../nav.js';
import { W, H } from '../config.js';
import { stageOf, activeDog, clamp } from '../state.js';
import { drawDog } from '../dog/render.js';
import { audio } from '../audio.js';
import { ITEMS } from '../data/items.js';
import { gfx } from '../gfx/gfx.js';
import * as town from '../walk/town.js';
import { drawSpotIcon } from '../walk/town.js';
import { buildTrack } from '../walk/events.js';
import { drawItemArt } from '../walk/people.js';
import { createWalk, disposeWalk, walkUpdate, walkDraw, walkDown, walkMove, walkUp, simulate, camOrbit, camZoom, camCycle, CAMS, maybeFork, camGuard, camSnap } from '../walk3d/run.js';
import { DISP, wp, frameAt, V, collarPt } from '../walk3d/core.js';
import { EV } from '../walk3d/events3d.js';
import { PXM, WALK_U } from '../walk3d/world.js';

// Per growth stage: comfortable range (m), energy per 100 m, rest minutes after a walk.
// (a full comfy walk costs an adult ~30 energy and ~30 thirst: 2.4 km)
const STAGE = {
  puppy: { range: 950, speed: 96, cost: 2.5, rest: 40, label: 'Little legs' },
  young: { range: 1600, speed: 106, cost: 1.75, rest: 30, label: 'Bouncy' },
  adult: { range: 2400, speed: 114, cost: 1.25, rest: 30, label: 'Long strider' },
  senior: { range: 1100, speed: 82, cost: 1.9, rest: 40, label: 'Gentle pace' },
};

const S = { mode: 'map', route: [], trace: [], drawing: false, dogId: null, fx: [], t: 0, w: null, sum: null, warned: false, note: null, filledT: 0 };
// one-line note on the map (replaces stacking toasts that covered the dog cards)
function note(msg) { S.note = { msg, t: 0 }; }

function ensureWalkState(st) {
  st.walk ??= { lastWalkAt: 0, found: [] };
  const wk = st.walk;
  wk.lastWalkAt ??= 0; wk.found ??= []; wk.rest ??= {}; wk.friends ??= {}; wk.used ??= []; wk.day ??= '';
  const today = town.dayKey(game.now());
  if (wk.day !== today) { wk.day = today; wk.used = []; }
  return wk;
}
const stageId = (dog) => stageOf(dog, game.now()).id;
const params = (dog) => STAGE[stageId(dog)] || STAGE.adult;
const selDog = () => game.state.dogs.find(d => d.id === S.dogId) || activeDog(game.state);
const restLeft = (dog) => Math.max(0, (game.state.walk.rest[dog.id] || 0) - game.now());
const fmtTime = (ms) => { const s = Math.ceil(ms / 1000), m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, '0')}`; };
const fmtDist = (m) => (m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 0 : 1) + ' km' : Math.round(m) + ' m');
const itemName = (id) => (ITEMS[id] && ITEMS[id].name) || id;
const pxToM = (px) => px / PX_PER_UNIT * town.M_PER_UNIT;

// ===================================================================== MAP (step 1)
const CHIP_Y = 84; // dog cards sit under the shared header
function mapRect() {
  const top = CHIP_Y + 94 + 12, bottom = H - NAV_H - 132, avail = bottom - top;
  const s = Math.min((W - 20) / town.MAP_W, avail / town.MAP_H), w = town.MAP_W * s, h = town.MAP_H * s;
  return { x: (W - w) / 2, y: top + (avail - h) / 2, s, w, h };
}
const toMap = (p, R = mapRect()) => ({ x: (p.x - R.x) / R.s, y: (p.y - R.y) / R.s });
const routeComplete = () => S.route.length > 2 && S.route[S.route.length - 1] === town.HOME;
function routeEdges() { const s = new Set(); for (let i = 1; i < S.route.length; i++) s.add(town.edgeKey(S.route[i - 1], S.route[i])); return s; }
function todaySpots() { return town.dailySpots(town.dayKey(game.now())); }
function routeSpots() { const used = new Set(game.state.walk.used), edges = routeEdges(); return todaySpots().filter(s => !s.hidden && !used.has(s.id) && edges.has(town.edgeKey(s.a, s.b))).length; }

const restMinutes = (P, m) => Math.max(10, P.rest * Math.min(1.2, 0.5 + m / Math.max(600, P.range)));
function forecast(dog) {
  const m = town.routeMetres(S.route), P = params(dog);
  const over = Math.max(0, m - P.range);
  const cost = P.cost * (m - over) / 100 + P.cost * 2 * over / 100;
  return { m, cost, after: clamp(dog.needs.energy - cost), over: over > 0, P };
}

// How long a loop may get for this dog. Only the way home, by one street or two, may go past it.
const longest = (dog) => dog ? params(dog).range * 1.6 : 3000;
const pathTo = (a, b) => town.hasEdge(a, b) ? [a, b] : town.shortestPath(a, b);
function tooLong(loop, dog) { // could this dog's loop not have been drawn?
  const home = pathTo(loop.at(-3), town.HOME).join() === loop.slice(-3).join() ? 2 : 1;
  return town.routeMetres(loop.slice(0, -home)) > longest(dog);
}

function extendTo(id) {
  const r = S.route, last = r[r.length - 1];
  if (id === last) return;
  if (r.length > 1 && id === r[r.length - 2]) { r.pop(); audio.play('step'); return; }
  const path = pathTo(last, id);
  if (!path || path.length > 3) return;
  const next = r.concat(path.slice(1));
  if (town.routeMetres(next) > longest(selDog()) && id !== town.HOME) {
    if (!S.warned) { note('That is far enough for one walk!'); S.warned = true; }
    return;
  }
  for (const n of path.slice(1)) r.push(n);
  audio.play(id === town.HOME && routeComplete() ? 'success' : 'tap');
  if (id === town.HOME && routeComplete()) {
    const R = mapRect(), n = town.NODES[town.HOME];
    burst(S.fx, R.x + n.x * R.s, R.y + n.y * R.s, 14, 'sparkle');
  }
}
function mapPoint(p) {
  const R = mapRect(), mp = toMap(p, R);
  S.trace.push(mp); if (S.trace.length > 60) S.trace.shift();
  const nn = town.nearestNode(mp.x, mp.y);
  if (nn.d < 30) extendTo(nn.id);
}


function startWalk() {
  const dog = selDog(); if (!dog || !routeComplete()) return;
  const wk = ensureWalkState(game.state);
  const st = stageId(dog), P = params(dog);
  const seed = 'walk:' + game.now() + ':' + Math.random();
  const track = buildTrack(S.route, todaySpots(), new Set(wk.used), st, seed);
  game.state.activeDogId = dog.id; wk.lastRoute = S.route.slice();
  if (S.w) { disposeWalk(S.w); S.w = null; }
  S.mode = 'walk';
  S.w = createWalk({ dog, P, stage: st, seed, track, route: S.route.slice(), routeM: town.routeMetres(S.route), hooks: { finish: finishWalk, confirmEnd } });
  audio.play('bark');
  audio.music && audio.music('walk');
}

// A walk makes thirst worse: say so before setting off with a hungry or parched dog.
function tryStartWalk() {
  const dog = selDog(); if (!dog || !routeComplete()) return;
  const n = dog.needs, parched = n.thirst < 15, starving = n.hunger < 15;
  if (!parched && !starving) { startWalk(); return; }
  const what = parched && starving ? 'hungry and very thirsty' : parched ? 'very thirsty' : 'very hungry';
  ui.dialog({ title: `${dog.name} is ${what}!`, body: `Walks use up water and energy. ${parched ? 'A drink' : 'A meal'} at home first would make this walk much happier.`, h: 320,
    buttons: [{ id: 'walk_care', label: parched ? 'Give water first' : 'Feed first', onTap: () => game.go('home') }, { id: 'walk_anyway', label: 'Walk anyway', style: 'secondary', onTap: () => startWalk() }] });
}

function finishWalk(early) {
  const w = S.w; if (!w || S.mode !== 'walk') return;
  const st = game.state, dog = w.dog, r = w.res, now = game.now();
  // the distance shown is the route you drew (same number as on the map) unless you head home early
  const walkedM = Math.round(Math.min(w.prog, w.total) * DISP / 10) * 10;
  const dist = early || w.prog < w.total - 12 ? walkedM : w.routeM;
  if (early && dist < 150) { S.mode = 'map'; disposeWalk(w); S.w = null; game.save(); note('Walk cancelled. Maybe later!'); return; }
  if (!early) r.fun += 4;
  if (r.scooped > 0 && r.missed === 0) r.bond += 1;
  const pp = Math.max(0, Math.round(dist / 160 + r.pp));
  const before = { bond: dog.bond, ...dog.needs };
  dog.needs.energy = clamp(dog.needs.energy + r.energy);
  dog.needs.fun = clamp(dog.needs.fun + r.fun);
  dog.needs.thirst = clamp(dog.needs.thirst + r.thirst);
  dog.needs.clean = clamp(dog.needs.clean + r.clean - 3 * dist / 1000);
  dog.bond = clamp(dog.bond + r.bond + (early ? 0 : 2));
  dog.stats.walks = (dog.stats.walks || 0) + 1;
  st.pawPoints = (st.pawPoints || 0) + pp;
  const wk = ensureWalkState(st);
  const restMin = restMinutes(w.P, dist);
  wk.lastWalkAt = now; wk.rest[dog.id] = now + restMin * 60e3;
  wk.lastSummary = { dogId: dog.id, at: now, dist: Math.round(dist), finds: r.finds.slice(), friends: r.friends.slice(), pp };
  game.save();
  S.sum = {
    dog, early, dist, pp, finds: r.finds.slice(), friends: r.friends.slice(), places: r.places.slice(), scooped: r.scooped, missed: r.missed,
    heel: r.heel, dragged: r.dragged, splashes: r.splashes, lost: r.lost, tags: r.tags,
    d: { bond: dog.bond - before.bond, fun: dog.needs.fun - before.fun, energy: dog.needs.energy - before.energy, thirst: dog.needs.thirst - before.thirst, clean: dog.needs.clean - before.clean },
    t: 0, restMin, shopAfter: w.shopAfter, nose: r.nose, hearts: [], win: null,
    alerts: walkAlerts(dog, { thirst: dog.needs.thirst - before.thirst, energy: dog.needs.energy - before.energy, clean: dog.needs.clean - before.clean }, r),
  };
  w.done = true; w.sumT = 0;
  S.mode = 'summary'; S.route = []; S.trace = [];
  audio.play('success');
}
// After the walk the 3D street stays behind the summary card: your dog sits at the front door, the camera drifts round.
function summaryIdle(w, dt) {
  w.sumT = (w.sumT || 0) + dt;
  const home = w.world.places.home, door = home.door, d3 = w.d3, H0 = d3.height || 0.4;
  // your dog sits on the doorstep, you stand just behind with a hand on its head
  let first = false;
  const spot = w.sumSpot || (first = true, w.sumSpot = door.clone().add(V(Math.sin(home.ry) * 0.9, 0, Math.cos(home.ry) * 0.9)));
  if (first && flat3(w.dpos, spot) > 3) { w.dpos.copy(spot); w.opos.copy(door); } // walked home off-screen
  w.dpos.lerp(spot, Math.min(1, dt * 2)); w.dpos.y = w.world.groundY(w.dpos.x, w.dpos.z);
  const cam = w.rig.camera;
  // frame the dog inside the card's round window (S.sum.win), sized to fill it
  const win = S.sum && S.sum.win;
  const g = w.rig.goal; g.target.set(w.dpos.x, w.dpos.y + H0 * 0.95, w.dpos.z); if (w.cam) (w.cam.focus || (w.cam.focus = V())).copy(g.target);
  g.yaw = home.ry + 0.35 + Math.sin(w.sumT * 0.35) * 0.25; g.pitch = 0.22;
  const px = win ? win.r * 2.5 : 220;
  g.dist = Math.max(0.9, (H0 * 1.75 + 0.1) * H / (2 * Math.tan(cam.fov * Math.PI / 360) * px));
  if (win) cam.setViewOffset(W, H, W / 2 - win.x, H / 2 - win.y, W, H); else cam.clearViewOffset();
  if (first) { if (w.cam) w.cam.gather(spot); w.rig.snap(); }
  // your dog faces the lens (after the lens has settled, so the very first frame is its face, not its back)
  d3.root.position.copy(w.dpos); d3.root.rotation.y = Math.atan2(cam.position.x - w.dpos.x, cam.position.z - w.dpos.z);
  if (w.curAct !== 'sit') { d3.setAction('sit'); w.curAct = 'sit'; }
  d3.setSpeed(0); d3.setExpression('blissful'); d3.setWag(1); d3.lookAt(cam.position); d3.update(dt, game.now());
  // you stand back on the garden path behind your dog (never between it and the lens), waving
  const cy = w.rig.goal.yaw, o = w.owner, op = spot.clone().add(V(-Math.sin(cy) * 2.1 + Math.cos(cy) * 1.0, 0, -Math.cos(cy) * 2.1 - Math.sin(cy) * 1.0));
  if (first) w.opos.copy(op);
  w.opos.lerp(op, Math.min(1, dt * 2)); o.root.position.copy(w.opos); o.root.rotation.y = Math.atan2(w.dpos.x - w.opos.x, w.dpos.z - w.opos.z);
  o.armOnly(false); o.leashArm = 0; o.pose = 'stand'; o.pet = 0; o.wave = 0.35 + Math.sin(w.sumT * 2) * 0.15; o.fade(1); o.root.visible = true;
  o.update(dt, 0); w.leash.mesh.visible = false;
  // little hearts drift up beside the dog's face, never over its eyes
  if (Math.random() < dt * 1.5) { const r = win ? win.r : 90, sd = Math.random() < 0.5 ? -1 : 1; S.sum.hearts.push({ x: (win ? win.x : W / 2) + sd * r * (0.55 + Math.random() * 0.3), y: (win ? win.y : H / 2) + r * 0.25, vy: -40 - Math.random() * 30, life: 1.6 }); }
  w.world.update(dt, w.dpos, cam);
}
const flat3 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function leaveSummary(to) { S.mode = 'map'; S.sum = null; if (S.w) { S.w.rig.camera.clearViewOffset(); disposeWalk(S.w); S.w = null; } if (to) game.go(to); }


function confirmEnd() {
  if (S.mode !== 'walk' || ui.dialogStack.length) return;
  ui.dialog({ title: 'Head home early?', body: `${S.w.dog.name} will be a little disappointed, but you keep everything found so far.`, h: 300,
    buttons: [{ label: 'Keep walking' }, { id: 'home', label: 'Head home', onTap: () => finishWalk(true) }] });
}

// Honest care reminders, but only about what this walk did (d = change in each need during the walk).
function walkAlerts(dog, d, r) {
  const n = dog.needs, out = [];
  if (n.thirst < 30 && d.thirst < -3) out.push(['water', r.drank ? 'Still thirsty after the walk: water bowl!' : 'Thirsty after the walk: water bowl!', '#3d7fae']);
  if (n.energy < 20 && d.energy < -3) out.push(['bed', 'Tired paws from the walk: nap time', '#7a62a8']);
  if (n.clean < 40 && (r.splashes > 0 || r.eaten > 0) && d.clean < (r.splashes ? -4 : -8)) out.push(['bath', r.splashes ? 'Muddy from the puddles: bath time' : 'Grubby snout from street snacks: bath time', '#8a6040']);
  return out;
}
function lineWrap(ctx, str, maxW) {
  const lines = []; let line = '';
  for (const wd of str.split(' ')) { const t = line ? line + ' ' + wd : wd; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = wd; } else line = t; }
  if (line) lines.push(line);
  return lines;
}
function drawSummary(ctx) {
  const s = S.sum; s.t += 1 / 60;
  ctx.fillStyle = S.w ? 'rgba(59,42,34,0.28)' : PAL.paper; ctx.fillRect(0, 0, W, H);
  const k = Math.min(1, s.t * 3), ease = 1 - Math.pow(1 - k, 3);
  const counts = {}; for (const f of s.finds) counts[f] = (counts[f] || 0) + 1;
  const findList = Object.entries(counts), findRows = Math.max(1, Math.ceil(findList.length / 2)) + (s.lost ? 1 : 0);
  const cw = 500, valW = cw - 200;
  ctx.font = font(18);
  const visited = s.places.length ? lineWrap(ctx, s.places.join(', '), valW) : [];
  const friendsL = lineWrap(ctx, s.friends.length ? s.friends.join(', ') : 'none this time', valW);
  const rows = [['Friends met', friendsL]];
  if (visited.length) rows.push(['Visited', visited]);
  if (s.nose) rows.push([`Let ${s.dog.name} pick the way`, `${s.nose} junction${s.nose === 1 ? '' : 's'}`, PAL.good]);
  if (s.scooped || s.missed) rows.push(['Good citizen', s.missed ? `${s.scooped} scooped, ${s.missed} missed` : `${s.scooped} scooped!`, s.missed ? PAL.terracotta : PAL.good]);
  if (s.tags) rows.push(['Park chase', `${s.tags} tag${s.tags === 1 ? '' : 's'} with new pals`, PAL.good]);
  if (s.heel || s.dragged) rows.push(['Leash manners', [s.heel ? `${s.heel} good heel${s.heel === 1 ? '' : 's'}` : '', s.dragged ? `pulled ahead ${s.dragged}x` : ''].filter(Boolean).join(', '), s.dragged > s.heel ? PAL.terracotta : PAL.good]);
  let extraLines = 0;
  for (const r of rows) { // long ones take a second line, so a label and its value never meet
    ctx.font = font(18); if (!Array.isArray(r[1])) r[1] = lineWrap(ctx, r[1], valW); const vw = Math.min(valW, Math.max(...r[1].map(l => ctx.measureText(l).width)));
    ctx.font = font(19); r[0] = lineWrap(ctx, r[0], cw - 68 - vw - 12); extraLines += Math.max(r[0].length, r[1].length) - 1;
  }
  const nRows = rows.length, nD = 4 + (s.d.clean < -4 ? 1 : 0);
  const extras = [];
  if (s.shopAfter) extras.push({ id: 'walk_to_market', label: 'Market Lane', icon: 'bag', onTap: () => leaveSummary('shop') });
  if (s.alerts.length) extras.push({ id: 'walk_to_care', label: 'Care at home', icon: 'house', onTap: () => leaveSummary('home') });
  const rest = `${s.dog.name} needs about ${Math.round(s.restMin)} minutes of rest before the next walk.`;
  const lh = Math.max(24, tpx(18) * 1.12), rowFull = Math.max(34, lh + 8); // a line of a row, and a whole row, as high as their words
  const full = 236 + 34 + findRows * 50 + nRows * rowFull + extraLines * lh + 6 + nD * 32 + s.alerts.length * 40 + measureWrap(ctx, rest, cw - 68, 16) + 8 + 100 + (extras.length ? 66 : 0);
  const ch = Math.min(H - 30, full), cx = (W - cw) / 2, cy = (H - ch) / 2 + 10 + (1 - ease) * 80;
  // tall summaries tighten up on short phones, but never closer than their words; what still doesn't fit is scrolled
  const squeeze = full > H - 30 ? Math.max(lh + 1 - rowFull, (H - 30 - full) / Math.max(1, nRows + nD + s.alerts.length)) : 0;
  ctx.save(); ctx.globalAlpha = ease;
  panel(ctx, cx, cy, cw, ch, { fill: PAL.cream, r: 28 });
  // ribbon header
  ctx.fillStyle = PAL.primary; roundRect(ctx, cx + 40, cy - 22, cw - 80, 58, 18); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.stroke();
  text(ctx, s.early ? 'Home a bit early' : 'Back home!', W / 2, cy + 8, { size: 30, color: '#fff' });
  // the dog itself, live in 3D on your doorstep, seen through a round window in the card
  const wr = 76, wx = cx + 104, wy = cy + 130; // ring clears the Finds header below
  if (S.w) {
    s.win = { x: wx, y: wy, r: wr };
    ctx.save(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(wx, wy, wr, 0, 7); ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(wx, wy, wr + 2, 0, 7); ctx.stroke();
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(wx, wy, wr + 6, 0, 7); ctx.stroke();
    for (const h of s.hearts) { h.life -= 1 / 60; h.y += h.vy / 60; ctx.save(); ctx.globalAlpha = ease * Math.max(0, Math.min(1, h.life)); icon(ctx, 'heart', h.x, h.y, 20); ctx.restore(); }
    s.hearts = s.hearts.filter(h => h.life > 0);
  } else {
    ctx.fillStyle = '#fde9cf'; ctx.beginPath(); ctx.arc(wx, wy, 78, 0, 7); ctx.fill();
    drawDog(ctx, s.dog, { x: cx + 100, y: cy + 206, scale: 1.0, facing: 1, pose: 'sit', t: game.time, expression: s.alerts.length ? 'sleepy' : 'blissful', tailWag: 1, now: game.now() });
  }
  for (let i = 0; i < 3; i++) icon(ctx, 'heart', cx + 186 + i * 4, cy + 112 - i * 26 + Math.sin(game.time * 3 + i) * 5, 16 + i * 3);
  text(ctx, s.dog.name, cx + 290, cy + 70, { size: 28, color: PAL.terracotta });
  text(ctx, `walked ${fmtDist(s.dist)}`, cx + 290, cy + 104, { size: 22, color: PAL.ink });
  text(ctx, `Walk #${s.dog.stats.walks}`, cx + 290, cy + 134, { size: 17, color: PAL.cocoa, weight: 700 });
  panel(ctx, cx + 200, cy + 154, 180, 48, { fill: PAL.butter, r: 24, shadow: false });
  icon(ctx, 'paw', cx + 224, cy + 178, 22); text(ctx, `+${s.pp} Paw Points`, cx + 304, cy + 179, { size: 19, maxWidth: 140 });

  const by = cy + ch - 86, top = cy + 212, room = by - (extras.length ? 72 : 8) - top;
  s.scroll = clamp(s.scroll || 0, 0, s.maxScroll || 0); s.area = { y0: top, y1: top + room };
  ctx.save(); ctx.beginPath(); ctx.rect(cx + 4, top, cw - 8, room); ctx.clip();
  let y = cy + 236 - s.scroll;
  const rowH = rowFull + squeeze;
  const row = ([label, lines, col]) => {
    label.forEach((l, i) => text(ctx, l, cx + 34, y + i * lh, { size: 19, align: 'left', color: PAL.cocoa }));
    lines.forEach((l, i) => text(ctx, l, cx + cw - 34, y + i * lh, { size: 18, align: 'right', color: col || PAL.ink, maxWidth: valW }));
    y += rowH + (Math.max(label.length, lines.length) - 1) * lh;
  };
  text(ctx, `Finds (${s.finds.length})`, cx + 34, y, { size: 19, align: 'left', color: PAL.cocoa });
  y += 34;
  if (findList.length) {
    findList.forEach(([id, n], i) => {
      const col = i % 2, fx = cx + 24 + col * (cw - 48) / 2, fy = y + Math.floor(i / 2) * 50, cwid = (cw - 48) / 2 - 8;
      ctx.fillStyle = 'rgba(199,182,232,0.28)'; roundRect(ctx, fx, fy - 22, cwid, 44, 14); ctx.fill();
      drawItemArt(ctx, id, fx + 26, fy, 0.95);
      text(ctx, itemName(id) + (n > 1 ? ` x${n}` : ''), fx + 50, fy + 1, { size: 17, align: 'left', color: PAL.ink, maxWidth: cwid - 56, oneLine: true });
    });
    y += Math.ceil(findList.length / 2) * 50;
  } else { text(ctx, 'Nothing picked up this time', cx + 34, y, { size: 17, align: 'left', color: PAL.cocoa }); y += 50; }
  if (s.lost) { text(ctx, `${s.lost} find${s.lost === 1 ? '' : 's'} rolled away (tap faster!)`, cx + 34, y - 8, { size: 16, align: 'left', color: PAL.terracotta }); y += 42; }
  rows.forEach(row);
  y += 6;
  const deltas = [['Bond', 'heart', s.d.bond, PAL.coral], ['Fun', 'ball', s.d.fun, undefined], ['Energy', 'bolt', s.d.energy, '#f2c14e'], ['Water', 'drop', s.d.thirst, '#6cb7e6']];
  if (s.d.clean < -4) deltas.push(['Clean', 'sparkle', s.d.clean, PAL.sky]);
  for (const [lab, ic, v, col] of deltas) {
    icon(ctx, ic, cx + 46, y, 22, col);
    text(ctx, lab, cx + 66, y, { size: 18, align: 'left', color: PAL.cocoa });
    const bx = cx + 170, bw = 200, mid = bx + bw / 2;
    ctx.fillStyle = 'rgba(90,61,49,0.12)'; roundRect(ctx, bx, y - 7, bw, 14, 7); ctx.fill();
    const len = clamp(Math.abs(v) / 40, 0, 1) * bw / 2 * ease;
    ctx.fillStyle = v >= 0 ? '#7fc28a' : PAL.coral; if (v >= 0) ctx.fillRect(mid, y - 7, len, 14); else ctx.fillRect(mid - len, y - 7, len, 14);
    ctx.fillStyle = PAL.cocoa; ctx.fillRect(mid - 1, y - 10, 2, 20);
    const r = Math.round(v);
    text(ctx, (r > 0 ? '+' : '') + r, cx + cw - 34, y, { size: 19, align: 'right', color: v >= 0 ? PAL.good : PAL.terracotta });
    y += Math.max(lh + 1, 32 + squeeze);
  }
  // care alerts: never pretend everything is fine
  for (const [ic, msg, col] of s.alerts) {
    const pulse = 1 + Math.sin(game.time * 5) * 0.02;
    ctx.save(); ctx.translate(W / 2, y + 4); ctx.scale(pulse, pulse); ctx.translate(-W / 2, -y - 4);
    panel(ctx, cx + 30, y - 14, cw - 60, 36, { fill: '#fde3d8', r: 18, border: PAL.terracotta, shadow: false });
    icon(ctx, ic, cx + 54, y + 4, 24, col);
    text(ctx, msg, cx + 74, y + 5, { size: 18, align: 'left', color: PAL.terracotta, maxWidth: cw - 120, oneLine: true });
    ctx.restore();
    y += Math.max(39, 40 + squeeze);
  }
  y += 2 + wrapText(ctx, rest, cx + 34, y + 2, cw - 68, { size: 16, color: PAL.cocoa, weight: 700 });
  s.maxScroll = Math.max(0, y + s.scroll - top - room);
  if (s.maxScroll > 0) { // more below (or above): the shop's scroll bar and fade
    const bh = Math.max(40, room * room / (room + s.maxScroll));
    ctx.fillStyle = 'rgba(90,61,49,0.3)'; roundRect(ctx, cx + cw - 14, top + (room - bh) * s.scroll / s.maxScroll, 5, bh, 3); ctx.fill();
    if (s.scroll < s.maxScroll - 4) { const g = ctx.createLinearGradient(0, top + room - 26, 0, top + room); g.addColorStop(0, 'rgba(59,42,34,0)'); g.addColorStop(1, 'rgba(59,42,34,0.16)'); ctx.fillStyle = g; ctx.fillRect(cx + 4, top + room - 26, cw - 8, 26); }
    ui.zone('walk_more', cx, top, cw, room, 'Show the rest of the walk', () => { s.scroll = s.scroll >= s.maxScroll ? 0 : s.scroll + room * 0.8; });
  }
  ctx.restore(); ctx.restore();
  if (extras.length) {
    const ew = (cw - 80 - (extras.length - 1) * 10) / extras.length;
    extras.forEach((b, i) => ui.button(ctx, { ...b, x: cx + 40 + i * (ew + 10), y: by - 64, w: ew, h: 56, size: 19, style: 'secondary' }));
  }
  ui.button(ctx, { id: 'walk_done', x: cx + 40, y: by, w: cw - 80, h: 66, label: 'Lovely!', icon: 'paw', onTap: () => { leaveSummary(); const fresh = game.state.dogs.find(d => !restLeft(d) && d.needs.energy >= 15); if (fresh) S.dogId = fresh.id; } });
}

// ===================================================================== MAP drawing
function drawDogChips(ctx) {
  const dogs = game.state.dogs;
  S.chips = [];
  if (!dogs.length) return;
  const n = Math.min(dogs.length, 4), gap = 10, cw = (W - 24 - gap * (n - 1)) / n, y = CHIP_Y, h = 94;
  dogs.slice(0, 4).forEach((d, i) => {
    const x = 12 + i * (cw + gap), sel = d.id === selDog().id, rest = restLeft(d), P = params(d);
    ui.zone('walk_dog_' + d.id, x, y, cw, h, `Walk with ${d.name}, energy ${Math.round(d.needs.energy)}%${rest ? ', resting' : ''}`, () => { S.dogId = d.id; audio.play('yip'); }, sel);
    panel(ctx, x, y, cw, h, { fill: sel ? '#fff3c4' : PAL.cream, r: 20, border: sel ? PAL.terracotta : PAL.cocoa });
    if (sel) { ctx.lineWidth = 2; ctx.strokeStyle = PAL.terracotta; roundRect(ctx, x + 4, y + 4, cw - 8, h - 8, 16); ctx.stroke(); }
    ctx.save(); roundRect(ctx, x + 3, y + 3, cw - 6, h - 6, 18); ctx.clip();
    drawDog(ctx, d, { x: x + 44, y: y + h - 14, scale: 0.36, facing: 1, pose: rest ? 'sleep' : 'sit', t: S.t + i, expression: rest ? 'sleepy' : 'happy', tailWag: sel ? 1 : 0.4, now: game.now() });
    ctx.restore();
    // a wide name is cut short before it gets too small to read (the card below has all of it)
    let nm = d.name; ctx.font = `800 ${tpx(11) * 0.75}px ${FONT}`; while (nm.length > 3 && ctx.measureText(nm).width > cw - 92) nm = nm.slice(0, nm.endsWith('…') ? -2 : -1) + '…';
    text(ctx, nm, x + 82, y + 22, { size: 19, align: 'left', maxWidth: cw - 92, oneLine: true });
    text(ctx, stageOf(d, game.now()).label, x + 82, y + 44, { size: 14, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: cw - 87, oneLine: true });
    if (rest) {
      ctx.fillStyle = PAL.lilac; roundRect(ctx, x + 84, y + 58, cw - 92, 24, 12); ctx.fill();
      text(ctx, 'zZ ' + fmtTime(rest), x + 84 + (cw - 92) / 2, y + 71, { size: 14, color: PAL.ink });
    } else {
      const e = d.needs.energy;
      icon(ctx, 'bolt', x + 94, y + 70, 16);
      ctx.fillStyle = 'rgba(90,61,49,0.18)'; roundRect(ctx, x + 104, y + 64, cw - 116, 12, 6); ctx.fill();
      ctx.fillStyle = e < 25 ? PAL.coral : '#f2c14e'; roundRect(ctx, x + 104, y + 64, Math.max(8, (cw - 116) * e / 100), 12, 6); ctx.fill();
    }
    S.chips.push({ x, y, w: cw, h, id: d.id });
  });
}

function drawMapScene(ctx) {
  const st = game.state;
  ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, W, H);
  // header
  ctx.font = font(16); const sub = `Trace a loop around ${town.TOWN_NAME}`;
  ui.header(ctx, 'Walkies!', { subtitle: ctx.measureText(sub).width > 300 ? 'Trace a loop' : sub, wallet: { money: st.money || 0, pawPoints: st.pawPoints || 0 } });
  if (!st.dogs.length) {
    panel(ctx, 40, 260, W - 80, 230);
    wrapText(ctx, 'No dogs to walk yet. Visit the Foster Centre to welcome your first pup!', 70, 290, W - 140, { size: 22, align: 'left' });
    ui.button(ctx, { id: 'go_foster', x: W / 2 - 130, y: 406, w: 260, h: 60, label: 'Find a foster', icon: 'heart', onTap: () => game.go('foster') });
    drawNav(ctx, 'walk'); return;
  }
  drawDogChips(ctx);

  // map sheet
  const R = mapRect();
  ctx.save();
  ctx.fillStyle = PAL.shadow; roundRect(ctx, R.x - 4, R.y + 4, R.w + 8, R.h + 8, 14); ctx.fill();
  ctx.translate(R.x, R.y); ctx.scale(R.s, R.s);
  ctx.save(); roundRect(ctx, 0, 0, town.MAP_W, town.MAP_H, 12); ctx.clip();
  const spots = todaySpots(), used = new Set(st.walk.used);
  town.drawTownMap(ctx, { t: S.t, scale: R.s, route: S.route, spots, usedSpots: used, highlightEdges: routeEdges(), routeColor: routeComplete() ? '#e0573c' : PAL.coral });
  // pencil line from the route end to the finger while drawing
  if (S.drawing && S.trace.length && S.route.length) {
    const last = town.NODES[S.route[S.route.length - 1]], f = S.trace[S.trace.length - 1];
    ctx.strokeStyle = 'rgba(90,61,49,0.45)'; ctx.lineWidth = 3; ctx.setLineDash([3, 6]); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(f.x, f.y); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(239,138,106,0.35)'; ctx.beginPath(); ctx.arc(f.x, f.y, 16, 0, 7); ctx.fill();
  }
  // walker marker at the end of the route
  const endN = town.NODES[S.route.length ? S.route[S.route.length - 1] : town.HOME];
  ctx.save(); ctx.translate(endN.x, endN.y - 4 + Math.sin(S.t * 5) * 2);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, -16, 13, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(0, 2); ctx.lineTo(6, -6); ctx.fill(); icon(ctx, 'paw', 0, -16, 16, PAL.terracotta);
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3 / R.s; roundRect(ctx, 0, 0, town.MAP_W, town.MAP_H, 12); ctx.stroke();
  ctx.restore();

  // hint bubble when empty
  if (S.route.length < 2) {
    const hn = town.NODES[town.HOME], hx = R.x + hn.x * R.s, hy = R.y + hn.y * R.s;
    // narrow, between the Foster Centre and Market Lane labels, so no place name is covered (small maps: the panel below says it)
    if (R.s > 0.9) bubble(ctx, 'Trace a loop from Home and back again!', hx, hy - 64, 250, hx);
    const fp = (S.t * 0.6) % 1, fx = hx + Math.sin(fp * Math.PI * 2) * 40, fy = hy - fp * 70;
    ctx.save(); ctx.globalAlpha = 0.85; ctx.fillStyle = '#f2c9a6'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(fx + 6, fy + 18, 12, 18, -0.3, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(fx, fy, 6, 12, -0.2, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
  }

  // bottom panel
  const dog = selDog(), y0 = H - NAV_H - 124;
  panel(ctx, 12, y0, W - 24, 116, { fill: PAL.cream, r: 22 });
  const rest = restLeft(dog), f = forecast(dog), done = routeComplete();
  if (S.route.length > 1) {
    text(ctx, fmtDist(f.m), 30, y0 + 26, { size: 24, align: 'left', color: done ? PAL.terracotta : PAL.ink });
    const onRoute = routeSpots();
    // a little sparkle-paw badge + plain words
    drawSpotIcon(ctx, 140, y0 + 27, 11, S.t, { pin: false, lit: !!onRoute, alpha: onRoute ? 1 : 0.5 });
    text(ctx, done ? (onRoute ? `x${onRoute} to explore` : 'none on this loop') : 'finish at Home', 158, y0 + 27, { size: 15, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: 98 });
    // energy forecast
    const bx = 30, bw = 200, by = y0 + 50;
    icon(ctx, 'bolt', bx + 8, by + 7, 18);
    ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, bx + 22, by, bw, 14, 7); ctx.fill();
    ctx.fillStyle = '#f2c14e'; roundRect(ctx, bx + 22, by, Math.max(10, bw * dog.needs.energy / 100), 14, 7); ctx.fill();
    ctx.fillStyle = f.after < 15 ? PAL.coral : '#e6a93a'; ctx.fillRect(bx + 22 + bw * f.after / 100, by, bw * (dog.needs.energy - f.after) / 100, 14);
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.6; roundRect(ctx, bx + 22, by, bw, 14, 7); ctx.stroke();
    {
      ctx.font = font(15, 700); const lh = Math.max(18, tpx(14));
      const uses = `Uses ${Math.round(f.cost)} energy, then`, mins = `${Math.round(restMinutes(f.P, f.m))} min`;
      let ln = f.over ? [`Long for a ${stageId(dog)}!`, `Comfy walk: ${fmtDist(f.P.range)}`] : lineWrap(ctx, `${uses} ${dog.name} rests ${mins}`, 226);
      if (ln.length > 2) ln = lineWrap(ctx, `${uses} ${mins} rest`, 226); // (no room for a long name; the dog is chosen above)
      ln.forEach((l, i) => text(ctx, l, 30, y0 + (ln.length > 1 ? 97 - (ln.length - 1 - i) * lh : 86), { size: ln.length > 1 ? 14 : 15, align: 'left', color: f.over ? PAL.terracotta : PAL.cocoa, weight: 700, maxWidth: 226 }));
    }
  } else {
    text(ctx, `${dog.name} · ${STAGE[stageId(dog)] ? STAGE[stageId(dog)].label : ''}`, 30, y0 + 30, { size: 20, align: 'left', maxWidth: 222 });
    text(ctx, `Comfy walk: up to ${fmtDist(params(dog).range)}`, 30, y0 + 58, { size: 16, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: 222, oneLine: true });
    if (mapRect().s > 0.9) { // what the marks on the map mean
      drawSpotIcon(ctx, 40, y0 + 85, 11, S.t, { pin: false });
      text(ctx, 'marks things to find', 58, y0 + 85, { size: 15, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: 194, oneLine: true });
    } else text(ctx, 'Trace a loop from Home!', 30, y0 + 84, { size: 15, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: 222, oneLine: true });
  }
  // "Surprise" and "Last walk" fill in a loop and turn into Clear and Undo: a double tap must not take it apart again
  const twice = () => S.t - S.filledT < 0.5;
  ui.button(ctx, { id: 'walk_clear', x: 262, y: y0 + 14, w: 116, h: 40, label: S.route.length > 1 ? 'Clear' : 'Surprise', size: 18, style: 'secondary',
    onTap: () => {
      if (S.route.length > 1) { if (!twice()) { S.route = []; S.warned = false; } return; }
      S.filledT = S.t;
      S.route = town.suggestLoop(params(dog).range * 0.85 / town.M_PER_UNIT, 'sug' + Math.floor(game.now() / 1000) + ':' + (S.sugN = (S.sugN || 0) + 1), todaySpots(), new Set(game.state.walk.used));
      const n = routeSpots(), places = S.route.slice(1, -1).filter(id => town.placeAt[id]).map(id => town.placeAt[id].name);
      note(places.length ? `Surprise loop via ${places.slice(0, 2).join(' & ')}${n ? ` · ${n} sparkle spot${n === 1 ? '' : 's'}` : ''}` : `Surprise loop${n ? ` with ${n} sparkle spot${n === 1 ? '' : 's'}` : ''}!`);
      audio.play('success');
    } });
  const sleepy = dog.needs.energy < 15;
  const label = rest ? `Resting ${fmtTime(rest)}` : sleepy ? 'Too sleepy' : "Let's go!";
  ui.button(ctx, { id: 'walk_go', x: 262, y: y0 + 60, w: W - 286, h: 48, label, icon: rest || sleepy ? undefined : 'paw', disabled: !done || !!rest || sleepy, size: rest ? 17 : 22, onTap: tryStartWalk });
  const last = (st.walk && st.walk.lastRoute || []).filter(id => town.NODES[id]);
  if (S.route.length < 2 && last.length > 2 && last[0] === town.HOME) ui.button(ctx, { id: 'walk_last', x: 390, y: y0 + 14, w: W - 414, h: 40, label: 'Last walk', size: 18, style: 'secondary', // the same loop again
    onTap: () => { if (tooLong(last, dog)) return note(`That loop is too long for ${dog.name}`); S.route = last; S.filledT = S.t; audio.play('success'); } });
  else ui.button(ctx, { id: 'walk_undo', x: 390, y: y0 + 14, w: W - 414, h: 40, label: 'Undo', size: 18, style: 'secondary', disabled: S.route.length < 2, onTap: () => { if (twice()) return; S.route.pop(); if (S.route.length === 1) S.route = []; } });

  // one note at a time, just above the bottom panel (never stacks over the dog cards)
  if (S.note) {
    const a = Math.max(0, Math.min(1, S.note.t * 5, (3 - S.note.t) * 3));
    ctx.save(); ctx.globalAlpha = a; ctx.font = font(18); const tw = Math.min(W - 40, ctx.measureText(S.note.msg).width + 44), ny = y0 - 34 - (1 - Math.min(1, S.note.t * 5)) * 10;
    panel(ctx, W / 2 - tw / 2, ny - 21, tw, 42, { fill: PAL.butter, r: 21 });
    text(ctx, S.note.msg, W / 2, ny + 1, { size: 18, color: PAL.ink, maxWidth: tw - 24 });
    ctx.restore();
  }
  // map sparkle fx
  for (const p of S.fx) { ctx.save(); ctx.globalAlpha = Math.max(0, p.life / p.max); icon(ctx, p.kind === 'sparkle' ? 'sparkle' : 'heart', p.x, p.y, 18, PAL.butter); ctx.restore(); }
  drawNav(ctx, 'walk');
}

// ===================================================================== scene
function bubble(ctx, msg, x, y, maxW = 300, tailX) {
  ctx.font = font(19, 800);
  const words = msg.split(' '); const lines = []; let line = '';
  for (const wd of words) { const t = line ? line + ' ' + wd : wd; if (ctx.measureText(t).width > maxW - 32 && line) { lines.push(line); line = wd; } else line = t; }
  lines.push(line);
  const bw = Math.min(maxW, Math.max(...lines.map(l => ctx.measureText(l).width)) + 34), bh = lines.length * 25 + 20;
  const bx = clamp(x - bw / 2, 10, W - bw - 10), by = y - bh;
  ctx.fillStyle = PAL.shadow; roundRect(ctx, bx, by + 5, bw, bh, 18); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; roundRect(ctx, bx, by, bw, bh, 18); ctx.fill(); ctx.stroke();
  const tx = clamp(tailX ?? x, bx + 20, bx + bw - 20);
  ctx.beginPath(); ctx.moveTo(tx - 10, by + bh - 1); ctx.lineTo(tx, by + bh + 14); ctx.lineTo(tx + 10, by + bh - 1); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(tx - 10, by + bh); ctx.lineTo(tx, by + bh + 14); ctx.lineTo(tx + 10, by + bh); ctx.stroke();
  lines.forEach((l, i) => text(ctx, l, bx + bw / 2, by + 22 + i * 25, { size: 19, color: PAL.ink }));
  return { x: bx, y: by, w: bw, h: bh };
}
function burst(list, x, y, n, kind) {
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 160; list.push({ kind, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80, life: 0.8 + Math.random() * 0.6, max: 1.4 }); }
}

// ===================================================================== scene
export const walk = {
  _s: S,
  enter(params = {}) {
    ensureWalkState(game.state);
    if (S.w) { disposeWalk(S.w); S.w = null; }
    S.mode = 'map'; S.route = []; S.trace = []; S.drawing = false; S.fx = []; S.sum = null; S.warned = false;
    const a = activeDog(game.state); S.dogId = params.dogId || (a && a.id) || null;
    if (params.route) S.route = params.route.slice();
  },
  exit() { S.drawing = false; if (S.w) { disposeWalk(S.w); S.w = null; } if (S.mode !== 'map') { S.mode = 'map'; S.sum = null; } },
  update(dt) {
    S.t += dt;
    for (const p of S.fx) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; }
    S.fx = S.fx.filter(p => p.life > 0);
    if (S.note) { S.note.t += dt; if (S.note.t > 3) S.note = null; }
    if (S.mode === 'walk' && S.w && !ui.dialogStack.length) walkUpdate(S.w, dt);
    else if (S.mode === 'summary' && S.w) summaryIdle(S.w, dt);
  },
  draw(ctx) {
    if (S.mode === 'walk' && S.w) walkDraw(ctx, S.w);
    else if (S.mode === 'summary' && S.sum) drawSummary(ctx);
    else drawMapScene(ctx);
  },
  onDown(p) {
    if (S.mode === 'map') {
      for (const c of S.chips || []) if (p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h) {
        if (S.dogId !== c.id) { S.dogId = c.id; audio.play('yip'); }
        return;
      }
      const R = mapRect();
      if (p.x < R.x || p.x > R.x + R.w || p.y < R.y || p.y > R.y + R.h || !game.state.dogs.length) return;
      const mp = toMap(p, R), nh = town.NODES[town.HOME];
      if (!S.route.length || (routeComplete() && Math.hypot(mp.x - nh.x, mp.y - nh.y) < 30)) S.route = [town.HOME];
      S.drawing = true; S.trace = []; S.warned = false;
      mapPoint(p);
      return;
    }
    if (S.mode === 'walk' && S.w) walkDown(S.w, p);
    const m = S.mode === 'summary' && S.sum; if (m && m.maxScroll > 0 && p.y > m.area.y0 && p.y < m.area.y1) m.drag = { id: p.id, y: p.y + m.scroll };
  },
  onMove(p) {
    if (S.mode === 'map' && S.drawing) { mapPoint(p); return; }
    if (S.mode === 'walk' && S.w) walkMove(S.w, p);
    const m = S.mode === 'summary' && S.sum; if (m && m.drag && m.drag.id === p.id) m.scroll = clamp(m.drag.y - p.y, 0, m.maxScroll);
  },
  onUp(p) {
    if (S.mode === 'map') { S.drawing = false; S.trace = []; if (routeComplete()) { const n = routeSpots(); note(`Route ready! ${n ? n + ' sparkle spot' + (n === 1 ? '' : 's') + ' on the way' : 'Tap "Let\'s go!"'}`); } return; }
    if (S.mode === 'walk' && S.w) walkUp(S.w, p);
    if (S.sum) S.sum.drag = null;
  },
  onCancel(p) {
    if (S.sum) S.sum.drag = null;
    if (S.mode === 'map') { S.drawing = false; S.trace = []; }
    const f = S.mode === 'walk' && S.w && S.w.ptrs.get(p.id ?? 1);
    if (f) { f.used = true; walkUp(S.w, p); } // (a used finger lifts without flicking, tugging or leading)
  },
  onBack() {
    if (S.mode === 'walk') { confirmEnd(); return true; }
    if (S.mode === 'summary') { leaveSummary(); return true; }
    return false;
  },
};

// ===================================================================== debug helpers (critics / harness)
// g.scenes.walk.debug.start()            surprise loop for the selected dog and set off (or start(['A','E','H','E','A']))
// .walk(seconds)                          lead the dog along the loop for N seconds (simulated, fast)
// .jump(type, kind?)                      skip to just before the next event of that type ('find','friend','park','bench',
//                                         'gift','poop','puddle','sniff','pull','gross','water','ambient','fork') and start it;
//                                         if the loop has none, one is made up right there
// .cam(yawOff, pitch, distK) / .camMode(i) / .orbit(dx, dy) / .zoom(f)   camera
// .tod('morning'|'day'|'evening'|'night')  lighting;   .finish()  end the walk;  .info()  state summary;  .tap(world xyz)
const DEBUG_EVENT = {
  find: () => ({ type: 'find', item: 'shell', spotId: null }), friend: () => ({ type: 'friend', npc: NEIGHBOURS_[0] }),
  park: () => ({ type: 'park', place: 'Clover Park' }), bench: () => ({ type: 'bench', place: 'Lookout Hill' }),
  gift: () => ({ type: 'gift', who: 'bramble', market: true, item: 'treat', n: 1, text: 'One for the road, sweetie!' }),
  poop: () => ({ type: 'poop' }), puddle: () => ({ type: 'puddle', lane: 0 }), sniff: () => ({ type: 'sniff' }), pull: () => ({ type: 'pull', critter: 'squirrel' }),
  gross: () => ({ type: 'gross' }), water: () => ({ type: 'water' }), ambient: (k) => ({ type: 'ambient', kind: k || 'wave' }),
};
import { NEIGHBOURS as NEIGHBOURS_ } from '../walk/people.js';
// draw one frame off-screen so the buttons of whatever is now on screen are pressable at once (pressButton reads the
// buttons registered by the last drawn frame; without this a choice that a jump/settle just opened is a frame late)
let _offCtx = null;
function syncButtons() {
  try {
    if (!_offCtx) { const c = document.createElement('canvas'); c.width = W; c.height = 1300; _offCtx = c.getContext('2d'); }
    ui._frame = []; walk.draw(_offCtx); ui.buttons = ui._frame; ui._frame = ui.buttons.slice(); // survives the next real beginFrame too
  } catch (err) { /* harness convenience only */ }
}
walk.debug = {
  get w() { return S.w; },
  start(route) {
    if (game.sceneName !== 'walk') game.go('walk');
    const dog = selDog(); if (!dog) return 'no dog';
    game.state.walk.rest[dog.id] = 0; dog.needs.energy = Math.max(dog.needs.energy, 60);
    S.route = route ? route.slice() : town.suggestLoop(params(dog).range * 0.85 / town.M_PER_UNIT, 'dbg' + Math.random(), todaySpots(), new Set(game.state.walk.used));
    startWalk(); return S.route.join('');
  },
  walk(sec = 5) { if (S.w) simulate(S.w, sec); return this.info(); },
  jump(type, kind) {
    let w = S.w; if (!w) return 'no walk';
    // the park lives in one place: if this loop never passes it, set off on a loop that does
    if (type === 'park' && !w.events.some(ev => ev.type === 'park' && !ev.started)) {
      const there = town.shortestPath(town.HOME, 'K'), back = town.shortestPath('K', town.HOME);
      if (there && back) { const tod = w.todLock ? w.world.tod : null; this.start(there.concat(back.slice(1))); w = S.w; if (tod) this.tod(tod); }
    }
    // the café's water bowl too: set off on a loop past the café if this one never goes by it
    if (type === 'water' && !w.events.some(ev => ev.type === 'water' && !ev.started && ev.cafe) && town.PLACES.cafe) {
      const cn = town.PLACES.cafe.node, there = town.shortestPath(town.HOME, cn), back = town.shortestPath(cn, town.HOME);
      if (there && back) { const tod = w.todLock ? w.world.tod : null; this.start(there.concat(back.slice(1))); w = S.w; if (tod) this.tod(tod); }
    }
    if (w.active) { w.active.finish = true; walkUpdate(w, 1 / 30); }
    if (type === 'fork') { // walk on to the next junction with a choice
      for (let i = 0; i < 900 && !(w.active && w.active.type === 'fork'); i++) { simulate(w, 0.2); if (w.active && w.active.type !== 'fork') { w.active.finish = true; walkUpdate(w, 1 / 30); } if (w.ending) break; }
      return this.info();
    }
    let e = w.events.find(ev => !ev.started && ev.type === type && (!kind || ev.kind === kind) && (type !== 'water' || ev.cafe));
    if (!e) e = w.events.find(ev => !ev.started && ev.type === type && (!kind || ev.kind === kind));
    if (!e) { e = Object.assign(DEBUG_EVENT[type](kind), { x: (w.prog + 8) / PXM, done: false, rand: true }); if (type === 'gift') e.door = e.x; w.events.splice(w.evI, 0, e); e.s = w.prog + 8; if (type === 'gift') { e.place3 = 'shop'; } if (type === 'park') { const P = w.world.park, pr = w.path.project(P.x, P.z); if (pr.s > w.prog + 6) { e.s = pr.s; e.x = pr.s / PXM; w.events.splice(w.events.indexOf(e), 1); const i = w.events.findIndex(ev => ev.s > e.s && !ev.started); w.events.splice(i < 0 ? w.events.length : i, 0, e); } } }
    // set pieces that pick a clear spot (bench, dig spot) settle where they are first, so you arrive right at them
    if ((type === 'bench' || type === 'find') && !e.prepped && EV[type].prep) { e.prepped = true; EV[type].prep(w, e); }
    // skip what comes before it
    for (const ev of w.events) if (!ev.started && ev !== e && ev.s < e.s) { ev.started = true; ev.done = true; ev.skipped = true; }
    w.evI = w.events.indexOf(e);
    const s0 = Math.max(0, e.s - (EV[e.type] && EV[e.type].pre || 0) + 0.2);
    w.prog = w.lastProg = s0; w.forkS = s0 + 1;
    w.dpos.copy(wp(w, s0, WALK_U - 0.3)); w.opos.copy(wp(w, s0 - 1.3, WALK_U + 0.5)); w.dvel.set(0, 0, 0); w.ovel.set(0, 0, 0); w.leadTo = null;
    const f = frameAt(w, s0); w.dyaw = w.oyaw = w.camHead = Math.atan2(f.tx, f.tz);
    w.rig.goal.target.copy(w.dpos); w.rig.goal.yaw = w.camHead + Math.PI - CAMS[0].yaw; w.rig.snap();
    w.leash.snapTo(w.owner.hand(V()), collarPt(w.d3, V()));
    simulate(w, 0.6, { lead: false }); camSnap(w); syncButtons();
    return this.info();
  },
  // lead toward a world point for N seconds (to make the dog walk somewhere specific)
  lead(x, z, sec = 2) { const w = S.w; if (!w) return; for (let t = 0; t < sec; t += 1 / 30) { w.leadTo = V(x, 0, z); walkUpdate(w, 1 / 30); } return this.info(); },
  tap(x, y, z) { const w = S.w; if (!w) return; const s = gfx.toLogical(V(x, y, z)); game.debug.tap(s.x, s.y); return s; },
  // the dog's on-screen box (logical px) and its share of the screen height: the dog must stay big and in shot
  dogBox() { const w = S.w; if (!w) return; const pts = ['head', 'nose', 'tail', 'pawL', 'pawR', 'back', 'collar'].map(n => w.d3.anchor(n, V())); pts.push(w.dpos.clone()); const hd = w.d3.anchor('head', V()); hd.y += (w.d3.height || 0.4) * 0.35; pts.push(hd);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of pts) { const s = gfx.toLogical(p); x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y); }
    return { x0: Math.round(x0), y0: Math.round(y0), x1: Math.round(x1), y1: Math.round(y1), hFrac: +((y1 - y0) / H).toFixed(3), onScreen: x0 > 0 && x1 < W && y0 > 0 && y1 < H, H }; },
  tapDog() { const w = S.w; if (!w) return; const s = gfx.toLogical(w.d3.anchor('head', V())); game.debug.tap(s.x, s.y); return s; },
  tapItem() { const w = S.w; const o = w && w.items.find(i => !i.got); if (!o) return 'none'; const s = gfx.toLogical(o.m.position.clone().setY(o.m.position.y + 0.2)); game.debug.tap(s.x, s.y); return s; },
  cam(yawOff, pitch, distK) { const w = S.w; if (!w) return; if (yawOff != null) w.yawOff = yawOff; if (pitch != null) w.pitch = pitch; if (distK != null) w.distK = distK; for (let i = 0; i < 40; i++) { walkUpdate(w, 1 / 60); w.rig.update(1 / 20); camGuard(w); } return { yawOff: w.yawOff, pitch: w.pitch, distK: w.distK }; },
  camMode(i) { const w = S.w; if (!w) return; w.camMode = ((i % CAMS.length) + CAMS.length) % CAMS.length - 1; camCycle(w); return CAMS[w.camMode].name; },
  orbit(dx, dy) { if (S.w) camOrbit(S.w, dx, dy); }, zoom(f) { if (S.w) camZoom(S.w, f); },
  tod(t) { if (S.w) { S.w.world.setTod(t); S.w.todLock = true; } return t; },
  finish(early = false) { if (S.w) finishWalk(early); return S.mode; },
  settle(sec = 1) { const w = S.w; if (!w) return; for (let t = 0; t < sec; t += 1 / 30) { if (S.mode === 'walk') walkUpdate(w, 1 / 30); else summaryIdle(w, 1 / 30); w.rig.update(1 / 30); } syncButtons(); return this.info(); },
  info() {
    const w = S.w; if (!w) return { mode: S.mode };
    const e = w.active;
    return { mode: S.mode, prog: +w.prog.toFixed(1), total: +w.total.toFixed(1), active: e ? e.type + (e.kind ? ':' + e.kind : '') + (e.phase ? '/' + e.phase : '') : null, next: (w.events[w.evI] || {}).type,
      events: w.events.map(ev => ev.type + (ev.kind ? ':' + ev.kind : '') + '@' + Math.round(ev.s) + (ev.done ? '✓' : '')).join(' '), tens: +w.tens.toFixed(2), gfx: { ...gfx.stats }, tod: w.world.tod,
      cam: w.rig ? w.rig.camera.position.toArray().map(v => +v.toFixed(2)) : null, dog: w.dpos.toArray().map(v => +v.toFixed(2)), camDbg: w.camDbg };
  },
};
