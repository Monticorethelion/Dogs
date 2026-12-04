// Scene: contest. Hub (venues, dog picker, trophy shelf) -> venue intro -> event -> results podium.
// Events live in js/contest/: disc.js (Disc Dash), obedience.js (Manners Showcase), agility.js (Clover Dash).
import { game } from '../game.js';
import { ui, PAL, text, panel, roundRect, wrapText, icon, font } from '../ui.js';
import { drawNav, NAV_H } from '../nav.js';
import { W, H } from '../config.js';
import { drawDog, dogBounds } from '../dog/render.js';
import { audio } from '../audio.js';
import { hasItem, stageOf, clamp } from '../state.js';
import { CONTESTS, CONTEST_TYPES, CLASS_SHORT, ENTRIES_PER_DAY, ENTRY_ENERGY, PRIZE_MONEY, PRIZE_PAW } from '../contest/data.js';
import {
  ensureContestState, entriesLeft, entryClass, dogClass, isPuppy, makeField, settleContest, ordinal,
  Particles, drawTrophy, drawRosette, drawPerson, venueIcon, drawBunting, DISPLAY_FONT, makeRng, star, drawCrowd,
  dogSkills, skillOf, gainSkill, practiceFullLeft, PRACTICE_FULL,
} from '../contest/common.js';
import { createDisc } from '../contest/disc.js';
import { createObedience, classTricks, knownForClass, KNOWN_MASTERY } from '../contest/obedience.js';
import { TRICKS } from '../data/tricks.js';
import { createAgility } from '../contest/agility.js';

// Rehearsals feed the training piece's mastery (respecting its daily cap) when its module is present.
let applyLearningImpl = null;
import('../training/learn.js').then(m => { if (typeof m.applyLearning === 'function') applyLearningImpl = m.applyLearning; }).catch(() => { });
function rehearse(state, dog, ids, now) {
  const out = [];
  for (const id of ids) {
    if (!TRICKS[id]) continue;
    try {
      if (applyLearningImpl) { const r = applyLearningImpl(state, dog, id, 2, now); if (r && r.gain) out.push({ id, gain: r.gain }); }
      else { dog.tricks ??= {}; const b = dog.tricks[id] || 0; dog.tricks[id] = Math.min(100, b + 1); if (dog.tricks[id] > b) out.push({ id, gain: dog.tricks[id] - b }); }
    } catch (e) { console.warn(e); }
  }
  return out;
}

const CREATE = { disc: createDisc, obedience: createObedience, agility: createAgility };

const S = {
  mode: 'hub', t: 0, dogId: null, type: null, cls: 0, field: null, event: null, summary: null, practice: false, skillShown: 0,
  fx: new Particles(), cards: [], shelfRect: null, shown: { money: 0, paw: 0 }, cheered: {},
};

function st() { return game.state; }
function selDog() { const s = st(); return s.dogs.find(d => d.id === S.dogId) || s.dogs[0] || null; }
function display(px) { return DISPLAY_FONT(px); }

export const contest = {
  enter(params = {}) {
    ensureContestState(st(), game.now());
    S.mode = 'hub'; S.t = 0; S.event = null; S.summary = null; S.fx = new Particles();
    S.dogId = params.dogId || (S.dogId && st().dogs.some(d => d.id === S.dogId) ? S.dogId : st().activeDogId) || st().dogs[0]?.id || null;
    if (params.type && CONTESTS[params.type]) tryEnter(params.type);
  },
  exit() { S.event = null; },
  update(dt) {
    S.t += dt; S.fx.update(dt);
    if (S.mode === 'event' && S.event) S.event.update(dt);
    if (S.mode === 'results') resultsUpdate(dt);
    if (S.mode === 'practice') practiceUpdate(dt);
  },
  draw(ctx) {
    if (S.mode === 'hub') drawHub(ctx);
    else if (S.mode === 'intro') drawIntro(ctx);
    else if (S.mode === 'event' && S.event) S.event.draw(ctx);
    else if (S.mode === 'results') drawResults(ctx);
    else if (S.mode === 'practice') drawPractice(ctx);
    S.fx.draw(ctx);
  },
  onDown(p) {
    if (S.mode === 'event' && S.event) return S.event.onDown(p);
    S.downAt = p;
  },
  onMove(p) { if (S.mode === 'event' && S.event) S.event.onMove(p); },
  onUp(p) {
    if (S.mode === 'event' && S.event) return S.event.onUp(p);
    if (S.mode !== 'hub' || !S.downAt) return;
    if (Math.hypot(p.x - S.downAt.x, p.y - S.downAt.y) > 20) return;
    for (const c of S.cards) if (p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h) { S.dogId = c.id; audio.play('tap'); audio.play('yip'); return; }
    const r = S.shelfRect; if (r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) showTrophyCase();
  },
  onBack() {
    if (S.mode === 'event') {
      ui.dialog({ title: S.practice ? 'Stop practising?' : 'Leave the contest?', h: 1,
        body: S.practice ? 'This practice run will not count.' : 'Your entry for today is already used. Your dog will be a little disappointed!',
        buttons: [{ label: 'Stay' }, { label: 'Leave', onTap: () => { S.mode = 'hub'; S.event = null; } }] });
      return true;
    }
    if (S.mode === 'intro' || S.mode === 'results' || S.mode === 'practice') { toHub(); return true; }
    return false;
  },
  // test hooks
  _S: S, _finish: (r) => finish(r),
};

function toHub() { S.mode = 'hub'; S.t = 0; S.event = null; S.fx = new Particles(); }

// ---------------- Entering ----------------
function tryEnter(type, practice = false) {
  const s = st(), dog = selDog(), now = game.now();
  ensureContestState(s, now);
  if (!dog) { ui.toast('You need a dog to enter!', { icon: 'paw' }); return; }
  if (!practice && entriesLeft(s, now) <= 0) {
    ui.dialog({ title: 'See you tomorrow!', h: 1,
      body: `That's all ${ENTRIES_PER_DAY} contest entries for today. The grounds open fresh tomorrow, so rest up, play, and practise tricks at home!`,
      buttons: [{ label: 'OK' }] });
    return;
  }
  if (type === 'disc' && !hasItem(s, 'disc')) {
    ui.dialog({ title: 'You need a disc', h: 1,
      body: 'Disc Dash needs a Flying Disc. You can pick one up at the Shop (Pet Supplies, 50 coins).',
      buttons: [{ label: 'Later' }, { label: 'Go to Shop', onTap: () => game.go('shop') }] });
    return;
  }
  const cls0 = entryClass(s, dog, type, now);
  if (type === 'obedience' && !knownForClass(dog, cls0).length) { showTrickNeeds(dog, cls0); return; }
  if ((dog.needs?.energy ?? 100) < (practice ? PRACTICE_ENERGY + 3 : ENTRY_ENERGY + 3)) {
    ui.dialog({ title: `${dog.name} is sleepy`, h: 1, body: `${dog.name} is too tired to compete right now. Let them nap at home for a while and come back!`, buttons: [{ label: 'OK' }] });
    return;
  }
  S.type = type; S.cls = cls0; S.practice = practice;
  if (practice) { S.field = []; startEvent(); return; }
  S.field = makeField(type, S.cls, now, s.contest.entriesToday);
  S.mode = 'intro'; S.t = 0;
  audio.play('whistle');
}

const PRACTICE_ENERGY = 4;
// Obedience needs at least one of the class's tricks. Show the list, ticking the ones the dog knows.
function showTrickNeeds(dog, cls) {
  const ids = classTricks(cls);
  ui.dialog({
    title: `${dog.name} needs a trick`, w: 470, h: 256 + Math.ceil(ids.length / 2) * 44, buttons: [{ label: 'Later' }, { label: 'Go train', onTap: () => game.go('training') }],
    draw(ctx, x, y, w) {
      wrapText(ctx, `${CONTESTS.obedience.classes[cls]} calls these tricks. Teach ${dog.name} at least one (to "known") to enter:`, x + 30, y + 86, w - 60, { size: 18, color: PAL.cocoa });
      trickChips(ctx, dog, ids, x + 24, y + 150, w - 48);
    },
  });
}
function trickChips(ctx, dog, ids, x, y, w, cols = 2) {
  const cw = (w - (cols - 1) * 10) / cols;
  ids.forEach((id, i) => {
    const cx = x + (i % cols) * (cw + 10), cy = y + Math.floor(i / cols) * 44;
    const m = dog.tricks?.[id] || 0, ok = m >= KNOWN_MASTERY;
    panel(ctx, cx, cy, cw, 36, { fill: ok ? '#eaf6e4' : '#f6ece4', r: 18, shadow: false, border: ok ? '#5fae6e' : 'rgba(90,61,49,0.35)' });
    text(ctx, ok ? '✓' : '·', cx + 20, cy + 18, { size: 18, color: ok ? '#2f7a45' : PAL.cocoa });
    text(ctx, TRICKS[id].name, cx + 38, cy + 18, { size: 17, align: 'left', color: ok ? PAL.ink : 'rgba(59,42,34,0.6)', maxWidth: cw - (ok && cols >= 3 ? 50 : 90) });
    if (!ok || cols < 3) text(ctx, ok ? 'known' : `${Math.round(m)}%`, cx + cw - 14, cy + 18, { size: 13, align: 'right', color: ok ? '#2f7a45' : PAL.coral });
  });
}

function startEvent() {
  const s = st(), dog = selDog(), now = game.now();
  const c = ensureContestState(s, now);
  if (!S.practice) c.entriesToday++;
  if (dog.needs) dog.needs.energy = clamp(dog.needs.energy - (S.practice ? PRACTICE_ENERGY : ENTRY_ENERGY));
  game.save();
  S.event = CREATE[S.type]({ dog, cls: S.cls, practice: S.practice, onFinish: (res) => finish(res) });
  S.mode = 'event'; S.t = 0;
}

function finish(result) {
  const s = st(), dog = selDog(), now = game.now();
  if (S.practice) {
    const gain = gainSkill(dog, S.type, result.quality, now, { practice: true });
    if (S.type === 'obedience') gain.tricks = rehearse(s, dog, result.successes || [], now);
    if (dog.needs) dog.needs.fun = clamp(dog.needs.fun + 6);
    S.summary = { practice: true, type: S.type, cls: S.cls, result, gain };
    game.save();
    S.mode = 'practice'; S.t = 0; S.event = null; S.skillShown = gain.before;
    return;
  }
  S.summary = settleContest(s, dog, S.type, S.cls, result, S.field, now);
  S.summary.detail = result.detail;
  S.summary.gain = gainSkill(dog, S.type, result.quality, now);
  S.skillShown = S.summary.gain.before;
  game.save();
  S.mode = 'results'; S.t = 0; S.event = null; S.shown = { money: 0, paw: 0 }; S.cheered = {};
}

// ---------------- Hub ----------------
function drawHub(ctx) {
  const s = st(), now = game.now(), t = game.time;
  // backdrop: warm paper with soft stripes and pennants
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#fde9cf'); g.addColorStop(1, '#f7d9bb');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; for (let x = -40; x < W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 30, 0); ctx.lineTo(x + 30 + H * 0.3, H); ctx.lineTo(x + H * 0.3, H); ctx.fill(); }
  drawBunting(ctx, -10, W + 10, 4, 14, t);

  // header
  ctx.font = display(40); ctx.fillStyle = PAL.terracotta; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 7; ctx.strokeStyle = '#fff'; ctx.lineJoin = 'round';
  ctx.strokeText('Contest Grounds', 24, 66); ctx.fillText('Contest Grounds', 24, 66);
  // currency chips
  chip(ctx, W - 150, 34, 128, 'coin', String(s.money));
  chip(ctx, W - 150, 78, 128, 'paw', String(s.pawPoints || 0));
  // entries
  const left = entriesLeft(s, now);
  text(ctx, 'Entries today', 24, 112, { size: 17, color: PAL.cocoa, align: 'left' });
  for (let i = 0; i < ENTRIES_PER_DAY; i++) {
    const x = 148 + i * 30, on = i < left;
    ctx.save(); ctx.globalAlpha = on ? 1 : 0.3; icon(ctx, 'bolt', x, 112, 24, on ? PAL.butter : '#bbb'); ctx.restore();
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(90,61,49,0.4)'; ctx.beginPath(); ctx.arc(x, 112, 13, 0, 7); ctx.stroke();
  }
  if (!left) text(ctx, 'Back tomorrow!', 250, 112, { size: 16, color: PAL.coral, align: 'left' });

  // dog picker
  const dogs = s.dogs; S.cards = [];
  const py = 136, ph = 184;
  if (!dogs.length) {
    panel(ctx, 20, py, W - 40, ph, { fill: PAL.cream });
    text(ctx, 'No dogs yet - foster a pup first!', W / 2, py + ph / 2, { size: 20 });
  }
  const n = Math.max(1, dogs.length), gap = 10, cw = Math.min(170, (W - 40 - gap * (n - 1)) / n);
  const x0 = (W - (cw * n + gap * (n - 1))) / 2;
  dogs.forEach((d, i) => {
    const x = x0 + i * (cw + gap), sel = d.id === (selDog() && selDog().id);
    S.cards.push({ id: d.id, x, y: py, w: cw, h: ph });
    panel(ctx, x, py + (sel ? -4 : 0), cw, ph, { fill: sel ? '#fff4d1' : PAL.cream, border: sel ? PAL.terracotta : PAL.cocoa, r: 20 });
    if (sel) { ctx.lineWidth = 5; ctx.strokeStyle = PAL.butter; roundRect(ctx, x + 4, py, cw - 8, ph - 8, 16); ctx.stroke(); }
    const sy = py + (sel ? -4 : 0);
    const art = ph - 80;
    ctx.save(); roundRect(ctx, x + 3, sy + 3, cw - 6, art, 18); ctx.clip();
    const fitO = { x: 0, y: 0, scale: 1, pose: 'sit', now, t: 0, blend: false };
    let fs = 0.46; try { const b = dogBounds(d, fitO); fs = Math.min(0.9, (cw - 30) / b.w, (art - 14) / b.h); } catch { }
    drawDog(ctx, d, { x: x + cw / 2, y: sy + art - 4, scale: fs, facing: i % 2 ? -1 : 1, pose: sel ? 'stand' : 'sit', t: t + i, now,
      expression: sel ? 'excited' : 'happy', tailWag: sel ? 1 : 0.4 });
    ctx.restore();
    text(ctx, d.name, x + cw / 2, sy + art + 10, { size: 19, maxWidth: cw - 12 });
    const pup = isPuppy(d, now);
    text(ctx, pup ? 'Puppy · Beginner only' : stageOf(d, now).label, x + cw / 2, sy + art + 29, { size: 13, color: pup ? PAL.coral : PAL.cocoa, maxWidth: cw - 10 });
    skillBar(ctx, 'disc', skillOf(d, 'disc'), x + 10, sy + art + 46, cw - 20, t);
    skillBar(ctx, 'agility', skillOf(d, 'agility'), x + 10, sy + art + 64, cw - 20, t);
    const e = d.needs?.energy ?? 100;
    if (e < ENTRY_ENERGY + 3) text(ctx, 'Sleepy', x + cw - 30, sy + 18, { size: 13, color: PAL.coral });
  });

  // venues
  const shelfH = 118;
  const dog = selDog();
  let vy0 = py + ph + 16;
  if (H > 950 && dog) { recordStrip(ctx, dog, 20, vy0, W - 40, 46); vy0 += 60; }
  const avail = H - NAV_H - vy0 - shelfH - 18;
  const vh = Math.min(186, (avail - 2 * 12) / 3);
  CONTEST_TYPES.forEach((type, i) => venueCard(ctx, type, 20, vy0 + i * (vh + 12), W - 40, vh, dog, left));

  // trophy shelf
  shelf(ctx, 20, H - NAV_H - shelfH - 6, W - 40, shelfH);
  drawNav(ctx, 'contest');
}

// Compact skill meter: icon, bar, number.
function skillBar(ctx, type, v, x, y, w, t) {
  const C = CONTESTS[type];
  ctx.save(); venueIcon(ctx, type, x + 9, y, 0.42, t); ctx.restore();
  const bx = x + 22, bw = w - 50;
  ctx.fillStyle = 'rgba(90,61,49,0.13)'; roundRect(ctx, bx, y - 5, bw, 10, 5); ctx.fill();
  if (v > 0) { ctx.fillStyle = C.color; roundRect(ctx, bx, y - 5, Math.max(10, bw * v / 100), 10, 5); ctx.fill(); }
  ctx.lineWidth = 1.5; ctx.strokeStyle = C.dark; roundRect(ctx, bx, y - 5, bw, 10, 5); ctx.stroke();
  text(ctx, String(Math.round(v)), x + w - 12, y + 1, { size: 13, color: C.dark });
}

function recordStrip(ctx, dog, x, y, w, h) {
  panel(ctx, x, y, w, h, { fill: 'rgba(255,255,255,0.7)', r: 23, shadow: false, border: 'rgba(90,61,49,0.35)' });
  const st0 = dog.stats || {};
  icon(ctx, 'star', x + 26, y + h / 2, 24);
  text(ctx, `${dog.name}: ${st0.wins || 0} win${st0.wins === 1 ? '' : 's'} from ${st0.contests || 0} contest${st0.contests === 1 ? '' : 's'}`, x + 46, y + h / 2 + 1, { size: 17, align: 'left', maxWidth: w - 220 });
  const e = Math.round(dog.needs?.energy ?? 100);
  icon(ctx, 'bolt', x + w - 160, y + h / 2, 22);
  ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, x + w - 142, y + h / 2 - 8, 120, 16, 8); ctx.fill();
  ctx.fillStyle = e < ENTRY_ENERGY + 3 ? PAL.coral : PAL.sage; roundRect(ctx, x + w - 142, y + h / 2 - 8, Math.max(16, 120 * e / 100), 16, 8); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, x + w - 142, y + h / 2 - 8, 120, 16, 8); ctx.stroke();
}

function chip(ctx, x, y, w, ic, val) {
  panel(ctx, x, y - 18, w, 36, { fill: '#fff', r: 18, shadow: false });
  icon(ctx, ic, x + 20, y, 24);
  text(ctx, val, x + w / 2 + 12, y + 1, { size: 20 });
}

function venueCard(ctx, type, x, y, w, h, dog, left) {
  const C = CONTESTS[type], t = game.time, now = game.now();
  panel(ctx, x, y, w, h, { fill: PAL.cream, r: 22 });
  // painted vignette
  const vw = Math.min(150, h * 1.05);
  ctx.save(); roundRect(ctx, x + 8, y + 8, vw, h - 16, 16); ctx.clip();
  vignette(ctx, type, x + 8, y + 8, vw, h - 16, t);
  ctx.restore();
  ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, x + 8, y + 8, vw, h - 16, 16); ctx.stroke();
  // text
  const tx = x + vw + 22;
  ctx.font = display(Math.min(28, h * 0.22)); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(C.name, tx, y + h * 0.2, x + w - 120 - tx);
  text(ctx, C.venue, tx, y + h * 0.39, { size: Math.min(16, h * 0.13), color: PAL.cocoa, align: 'left', weight: 700 });
  if (dog) {
    const cur = dogClass(st(), dog, type), ent = entryClass(st(), dog, type, now);
    text(ctx, `${C.classes[ent]}`, tx, y + h * 0.58, { size: Math.min(19, h * 0.15), color: PAL.ink, align: 'left' });
    // class pips
    for (let k = 0; k < 5; k++) {
      const px = tx + 8 + k * 22, pyy = y + h * 0.78;
      ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa;
      ctx.fillStyle = k <= cur ? (k === 4 ? PAL.butter : C.color) : '#efe3d6';
      ctx.beginPath(); ctx.arc(px, pyy, 8, 0, 7); ctx.fill(); ctx.stroke();
      if (k === ent) { ctx.strokeStyle = PAL.terracotta; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(px, pyy, 11.5, 0, 7); ctx.stroke(); }
    }
    text(ctx, CLASS_SHORT[ent], tx + 124, y + h * 0.78, { size: 13, color: PAL.cocoa, align: 'left' });
  }
  const needDisc = type === 'disc' && !hasItem(st(), 'disc');
  const bh = Math.min(54, (h - 30) / 2);
  ui.button(ctx, { id: 'enter_' + type, x: x + w - 112, y: y + h / 2 - bh - 4, w: 100, h: bh, label: needDisc ? 'Need disc' : 'Enter', size: needDisc ? 16 : 21,
    disabled: !dog, color: !left ? '#e7d6c6' : needDisc ? PAL.cream : undefined, style: needDisc || !left ? 'secondary' : 'primary', onTap: () => tryEnter(type) });
  ui.button(ctx, { id: 'practice_' + type, x: x + w - 112, y: y + h / 2 + 4, w: 100, h: bh, label: 'Practice', size: 18,
    disabled: !dog || needDisc, style: 'secondary', onTap: () => tryEnter(type, true) });
  if (dog && type !== 'obedience') {
    const fl = practiceFullLeft(dog, type, now);
    text(ctx, fl ? `${fl} full practice${fl === 1 ? '' : 's'} left` : 'Practice gains small', x + w - 62, y + h - 10, { size: 11, color: fl ? PAL.cocoa : PAL.coral, maxWidth: 112 });
  } else if (dog) {
    const k = knownForClass(dog, entryClass(st(), dog, type, now)).length, need = classTricks(entryClass(st(), dog, type, now)).length;
    text(ctx, `Knows ${k} of ${need} tricks`, x + w - 62, y + h - 10, { size: 11, color: k ? PAL.cocoa : PAL.coral, maxWidth: 112 });
  }
}

function vignette(ctx, type, x, y, w, h, t) {
  const C = CONTESTS[type];
  if (type === 'disc') {
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#8fcbe8'); g.addColorStop(1, '#e7f4fa');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#9ed27f'; ctx.beginPath(); ctx.ellipse(x + w * 0.5, y + h * 1.05, w * 0.9, h * 0.35, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + 30, y + 26, 10, 0, 7); ctx.arc(x + 44, y + 22, 13, 0, 7); ctx.arc(x + 58, y + 27, 9, 0, 7); ctx.fill();
    const u = (t * 0.4) % 1, dx = x + 14 + u * (w - 28), dy = y + h * 0.6 - Math.sin(u * Math.PI) * h * 0.35;
    venueIcon(ctx, 'disc', dx, dy, 0.8, t);
  } else if (type === 'obedience') {
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#5b3a52'); g.addColorStop(1, '#a8708a');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#c98a55'; ctx.fillRect(x, y + h * 0.72, w, h);
    for (let i = 0; i < 3; i++) { ctx.fillStyle = ['#ffd97a', '#f7b98b', '#f4a7b9'][i]; ctx.beginPath(); ctx.ellipse(x + w * (0.22 + i * 0.28), y + 22 + Math.sin(t * 1.5 + i) * 2, 10, 12, 0, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#8e2f3c'; ctx.fillRect(x, y, 14, h); ctx.fillRect(x + w - 14, y, 14, h);
    drawRosette(ctx, x + w / 2, y + h * 0.55, 0.9, 1, t);
  } else {
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#a6d8ef'); g.addColorStop(1, '#e9f6ee');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#93cf7c'; ctx.fillRect(x, y + h * 0.66, w, h);
    // little hurdle + tunnel
    ctx.fillStyle = '#6f8fc9'; roundRect(ctx, x + w * 0.52, y + h * 0.44, w * 0.42, h * 0.26, 14); ctx.fill();
    ctx.fillStyle = '#f2c14e'; for (let k = 0; k < 3; k++) ctx.fillRect(x + w * 0.56 + k * w * 0.12, y + h * 0.44, w * 0.04, h * 0.26);
    venueIcon(ctx, 'agility', x + w * 0.27, y + h * 0.6, 1, t);
  }
  void C;
}

function shelf(ctx, x, y, w, h) {
  const tr = st().trophies || [];
  S.shelfRect = { x, y, w, h };
  panel(ctx, x, y, w, h, { fill: '#f3dcc0', r: 20 });
  ctx.font = display(22); ctx.fillStyle = PAL.cocoa; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('Trophy shelf', x + 18, y + 22);
  const cups = tr.filter(r => r.place === 1).length;
  text(ctx, tr.length ? `${cups} cup${cups === 1 ? '' : 's'} · ${tr.length - cups} rosette${tr.length - cups === 1 ? '' : 's'}  ›` : 'Win a top-3 place to fill it!', x + w - 18, y + 22, { size: 15, color: PAL.cocoa, align: 'right' });
  // plank
  const sy = y + h - 22;
  ctx.fillStyle = '#9b6234'; roundRect(ctx, x + 10, sy, w - 20, 12, 5); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  ctx.fillStyle = '#7a4a2b'; ctx.fillRect(x + 30, sy + 12, 10, 8); ctx.fillRect(x + w - 40, sy + 12, 10, 8);
  if (!tr.length) {
    ctx.save(); ctx.globalAlpha = 0.18; drawTrophy(ctx, x + w / 2, sy, 0.75, 1, 0); ctx.restore();
    return;
  }
  const show = tr.slice(-9);
  const step = Math.min(56, (w - 40) / show.length);
  show.forEach((r, i) => {
    const tx = x + 30 + step * i + step / 2 - 6;
    if (r.kind === 'cup' || r.place === 1) drawTrophy(ctx, tx, sy, 0.62 + r.cls * 0.04, 1, game.time + i);
    else drawRosette(ctx, tx, sy - 36, 0.68, r.place, game.time + i);
  });
}

function showTrophyCase() {
  const tr = st().trophies || [];
  if (!tr.length) { ui.toast('No trophies yet. Place top 3 to win one!', { icon: 'star' }); return; }
  ui.dialog({
    title: 'Trophy case', h: 470, buttons: [{ label: 'Close' }],
    draw(ctx, x, y, w, h) {
      CONTEST_TYPES.forEach((type, i) => {
        const yy = y + 86 + i * 100, C = CONTESTS[type];
        const mine = tr.filter(r => r.type === type);
        venueIcon(ctx, type, x + 52, yy + 26, 1, game.time);
        ctx.font = display(22); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(C.name, x + 92, yy + 10);
        const best = mine.reduce((m, r) => Math.max(m, r.place === 1 ? r.cls : -1), -1);
        text(ctx, `${mine.filter(r => r.place === 1).length} wins · ${mine.length} podiums`, x + 92, yy + 38, { size: 16, color: PAL.cocoa, align: 'left' });
        text(ctx, best >= 0 ? `Best win: ${C.classes[best]}` : 'No wins yet', x + 92, yy + 60, { size: 15, color: PAL.terracotta, align: 'left' });
      });
    },
  });
}

// ---------------- Intro (venue splash) ----------------
function drawIntro(ctx) {
  const C = CONTESTS[S.type], dog = selDog(), t = game.time, now = game.now();
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, C.color); g.addColorStop(1, '#fdf0dc');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // sunburst
  ctx.save(); ctx.translate(W / 2, 250); ctx.rotate(t * 0.1); ctx.fillStyle = 'rgba(255,255,255,0.18)';
  for (let i = 0; i < 14; i++) { ctx.rotate(Math.PI / 7); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-40, -600); ctx.lineTo(40, -600); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  drawBunting(ctx, -10, W + 10, 4, 14, t);
  const k = Math.min(1, S.t * 3);
  ctx.save(); ctx.translate(W / 2, 92); ctx.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k);
  ctx.font = display(46); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 9; ctx.strokeStyle = '#fff'; ctx.lineJoin = 'round';
  ctx.strokeText(C.name, 0, 0); ctx.fillStyle = C.dark; ctx.fillText(C.name, 0, 0);
  ctx.restore();
  text(ctx, `${C.venue}  ·  ${C.classes[S.cls]} (${CLASS_SHORT[S.cls]})`, W / 2, 140, { size: 18, color: PAL.cocoa });
  // announcer + dog
  const ay = 400;
  drawPerson(ctx, 110, ay, { s: 1.15, look: C.announcer.look, t, arm: -2.4 + Math.sin(t * 4) * 0.2, arm2: 0.3, mouth: Math.sin(t * 9) > 0 ? 'open' : 'smile' });
  drawDog(ctx, dog, { x: 380, y: ay, scale: 0.8, facing: -1, pose: 'sit', t, now, expression: 'excited', tailWag: 1, lookAt: { x: 110, y: ay - 120 } });
  const lines = [
    `Welcome, everyone! Next up: ${dog.name}!`,
    `${C.tagline}`,
  ];
  speechBubbleWrap(ctx, 40, 168, W - 80, lines[Math.floor(S.t / 2.6) % 2], `${C.announcer.name} · announcer`);
  // rules + field
  const py = ay + 24, ph = H - py - 120;
  panel(ctx, 20, py, W - 40, ph, { fill: PAL.cream });
  wrapText(ctx, C.rules, 40, py + 18, W - 80, { size: 17, color: PAL.cocoa, lineH: 1.3 });
  let fy = py + 118;
  if (S.type === 'obedience') {
    ctx.font = display(20); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('Tricks this class may call', 40, fy - 6);
    const ids = classTricks(S.cls);
    trickChips(ctx, dog, ids, 34, fy + 12, W - 68, 3);
    fy += 30 + Math.ceil(ids.length / 3) * 44;
    if (S.cls >= 2) { text(ctx, 'Plus "Stay" holds' + (S.cls >= 2 ? ' and two-trick chains' : ''), 40, fy - 6, { size: 15, color: PAL.terracotta, align: 'left' }); fy += 26; }
  }
  ctx.font = display(22); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText("Today's field", 40, fy);
  text(ctx, `Judge: ${C.judge.name}`, W - 40, fy, { size: 14, color: PAL.cocoa, align: 'right' });
  const rowH = Math.min(30, (ph - 140) / (S.field.length + 1));
  [{ dog: dog.name, owner: 'You', you: true }, ...S.field].forEach((f, i) => {
    const yy = fy + 26 + i * rowH;
    if (yy > py + ph - 10) return;
    if (f.you) { ctx.fillStyle = 'rgba(255,217,122,0.55)'; roundRect(ctx, 32, yy - rowH / 2 + 2, W - 64, rowH - 2, 10); ctx.fill(); }
    icon(ctx, 'paw', 52, yy, 18, f.you ? PAL.terracotta : PAL.cocoa);
    text(ctx, f.dog, 72, yy, { size: 17, align: 'left' });
    text(ctx, f.you ? 'with you' : `with ${f.owner}`, W - 44, yy, { size: 15, color: PAL.cocoa, align: 'right', weight: 700 });
  });
  // prizes line
  text(ctx, `1st prize: ${PRIZE_MONEY[S.cls]} coins + ${PRIZE_PAW[S.cls]} paw points`, W / 2, H - 100, { size: 16, color: PAL.cocoa });
  ui.button(ctx, { id: 'contest_back', x: 24, y: H - 82, w: 150, h: 62, label: 'Back', style: 'secondary', onTap: () => { S.mode = 'hub'; } });
  ui.button(ctx, { id: 'contest_start', x: 190, y: H - 82, w: W - 214, h: 62, label: "Let's go!", onTap: startEvent });
}

function speechBubbleWrap(ctx, x, y, w, str, who) {
  panel(ctx, x, y, w, 84, { fill: '#fff', r: 24 });
  ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x + 60, y + 82); ctx.lineTo(x + 70, y + 106); ctx.lineTo(x + 94, y + 82); ctx.fill(); ctx.stroke();
  ctx.fillRect(x + 62, y + 78, 30, 5);
  text(ctx, str, x + w / 2, y + 34, { size: 21, maxWidth: w - 30 });
  text(ctx, who, x + w / 2, y + 63, { size: 14, color: PAL.cocoa, weight: 700 });
}

// ---------------- Results ----------------
function resultsUpdate(dt) {
  const sm = S.summary; if (!sm) return;
  const T = S.t;
  const cheer = (key, at, fn) => { if (T >= at && !S.cheered[key]) { S.cheered[key] = true; fn(); } };
  cheer('drum', 0.1, () => audio.play('whistle'));
  cheer('p3', 0.5, () => audio.play('pop'));
  cheer('p2', 0.9, () => audio.play('pop'));
  cheer('p1', 1.3, () => { audio.play('pop'); });
  cheer('place', 1.8, () => {
    if (sm.place <= 3) {
      audio.play('success');
      S.fx.confetti(W / 2, 260, sm.place === 1 ? 140 : 70, 1.1);
      if (sm.place === 1) { S.fx.confetti(60, 320, 50, 0.6); S.fx.confetti(W - 60, 320, 50, 0.6); }
      audio.play('bark');
    } else audio.play('pant');
  });
  if (T > 2.2) {
    const k = Math.min(1, (T - 2.2) / 1.2);
    const prev = Math.floor(S.shown.money);
    S.shown.money = sm.money * k; S.shown.paw = sm.paw * k;
    if (Math.floor(S.shown.money / 10) !== Math.floor(prev / 10) && k < 1) audio.play('coin');
  }
  cheer('promo', 3.6, () => { if (sm.promoted) { audio.play('sparkle'); S.fx.burst(W / 2, H - 230, 'star', 20); } });
}

function drawResults(ctx) {
  const sm = S.summary, C = CONTESTS[sm.type], t = game.time, T = S.t, now = game.now();
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, C.color); g.addColorStop(0.55, '#fdf0dc'); g.addColorStop(1, '#f7d9bb');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(W / 2, 300); ctx.rotate(t * 0.12); ctx.fillStyle = 'rgba(255,255,255,0.2)';
  for (let i = 0; i < 16; i++) { ctx.rotate(Math.PI / 8); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-36, -560); ctx.lineTo(36, -560); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  drawBunting(ctx, -10, W + 10, 4, 14, t);
  ctx.font = display(40); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 8; ctx.strokeStyle = '#fff'; ctx.lineJoin = 'round';
  ctx.strokeText('Results', W / 2, 62); ctx.fillStyle = C.dark; ctx.fillText('Results', W / 2, 62);
  text(ctx, `${C.name} · ${C.classes[sm.cls]}`, W / 2, 100, { size: 18, color: PAL.cocoa });

  // layout from the bottom up: buttons, prizes, leaderboard, banner, podium
  const compact = H < 1000;
  const rows = sm.entrants.length, rowH = compact ? 27 : 32;
  const by = H - 84, ph = 88, prizeY = by - ph - 16;
  const boardY = prizeY - 14 - (rows * rowH + 18);
  const bannerY = boardY - 74;
  const baseY = bannerY - 10;
  const crowdY = baseY + 8;
  const ps = Math.max(0.8, Math.min(1.5, (baseY - 200) / 300));
  const sc = 0.42 * ps + 0.08;
  // showcase prize art floating above the podium
  const room = baseY - 150 * ps - sc * 220 - 130;
  if (room > 120 && T > 1.8) {
    const k = easeOut(Math.min(1, (T - 1.8) * 3)), cy = 130 + room * 0.62 + Math.sin(t * 2) * 6;
    ctx.save(); ctx.globalAlpha = k;
    const glow = ctx.createRadialGradient(W / 2, cy - 40, 10, W / 2, cy - 40, 140);
    glow.addColorStop(0, 'rgba(255,240,180,0.9)'); glow.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(W / 2, cy - 40, 140, 0, 7); ctx.fill();
    const big = Math.min(1.7, room / 110) * k;
    if (sm.place === 1) drawTrophy(ctx, W / 2, cy + 30, big, 1, t);
    else if (sm.place <= 3) drawRosette(ctx, W / 2, cy - 20, big * 1.3, sm.place, t);
    else { ctx.globalAlpha = 0.9 * k; participationRibbon(ctx, W / 2, cy - 30, big, t); }
    ctx.restore();
  }
  drawCrowd(ctx, -10, W + 10, crowdY + 40, t, T > 1.8 && sm.place <= 3 ? 1 : 0.2, 11);
  const order = [1, 0, 2]; // 2nd, 1st, 3rd
  const stepH = [150 * ps, 108 * ps, 78 * ps];
  const sw = 146;
  order.forEach((rank, i) => {
    const e = sm.entrants[rank]; if (!e) return;
    const x = W / 2 + (i - 1) * (sw + 8);
    const appear = Math.min(1, Math.max(0, (T - [0.9, 1.3, 0.5][i]) * 4));
    const h = stepH[rank] * (0.2 + 0.8 * easeOut(appear));
    const top = baseY - h;
    ctx.fillStyle = ['#f2c14e', '#dfe6ea', '#e2a873'][rank]; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
    roundRect(ctx, x - sw / 2, top, sw, h + 40, 14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.3)'; roundRect(ctx, x - sw / 2 + 8, top + 6, sw - 16, 12, 6); ctx.fill();
    if (h > 90) { ctx.font = display(Math.min(64, h * 0.45)); ctx.fillStyle = 'rgba(90,61,49,0.16)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(rank + 1), x, top + 62 + (h - 62) * 0.45); }
    if (appear > 0) {
      const drop = (1 - easeOut(appear)) * -120;
      const hop = e.you && T > 1.8 ? Math.abs(Math.sin(t * 6)) * 12 : 0;
      ctx.save(); ctx.globalAlpha = appear;
      drawDog(ctx, e.dogObj, { x, y: top + drop - hop, scale: sc, facing: i === 2 ? -1 : 1, pose: e.you && T > 1.8 ? 'jump' : 'sit', t: t + i, now,
        expression: rank === 0 || e.you ? 'excited' : 'happy', tailWag: 1 });
      ctx.restore();
      const yy = top - sc * 230 - hop;
      if (e.you) { ctx.fillStyle = PAL.terracotta; ctx.beginPath(); ctx.moveTo(x - 12, yy + 12); ctx.lineTo(x + 12, yy + 12); ctx.lineTo(x, yy + 28); ctx.fill(); text(ctx, 'YOU', x, yy, { size: 16, color: PAL.terracotta, stroke: { color: '#fff', width: 5 } }); }
      // medal badge + name plate
      ctx.fillStyle = PLACE_FILL[rank]; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x - sw / 2 + 4, top + 4, 17, 0, 7); ctx.fill(); ctx.stroke();
      text(ctx, String(rank + 1), x - sw / 2 + 4, top + 5, { size: 18, color: PAL.cocoa });
      text(ctx, e.dog, x, top + 32, { size: 18, maxWidth: sw - 16 });
      text(ctx, e.result.label, x, top + 54, { size: 14, color: PAL.cocoa, maxWidth: sw - 10, weight: 700 });
      if (rank === 0) drawTrophy(ctx, x + 52, top - 2, 0.42, 1, t);
      else drawRosette(ctx, x + 52, top - 26, 0.5, rank + 1, t);
    }
  });

  // your placing banner
  let y = bannerY;
  if (T > 1.8) {
    const k = easeOut(Math.min(1, (T - 1.8) * 4));
    ctx.save(); ctx.translate(W / 2, y + 30); ctx.scale(k, k);
    panel(ctx, -230, -32, 460, 64, { fill: sm.place <= 3 ? '#fff4d1' : PAL.cream, border: sm.place <= 3 ? PAL.terracotta : PAL.cocoa });
    const msg = sm.place === 1 ? `${selDog().name} won!` : sm.place <= 3 ? `${selDog().name} placed ${ordinal(sm.place)}!` : `${selDog().name} placed ${ordinal(sm.place)} of ${sm.n}`;
    ctx.font = display(32); ctx.fillStyle = sm.place <= 3 ? PAL.terracotta : PAL.cocoa; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(msg, 0, 2);
    if (sm.place === 1) { star(ctx, -205, -4, 14, PAL.butter); star(ctx, 205, -4, 14, PAL.butter); }
    ctx.restore();
  }
  y = boardY;
  // leaderboard
  panel(ctx, 20, y, W - 40, rows * rowH + 18, { fill: 'rgba(255,246,234,0.95)', r: 18 });
  sm.entrants.forEach((e, i) => {
    const ry = y + 9 + i * rowH + rowH / 2;
    if (e.you) { ctx.fillStyle = 'rgba(255,217,122,0.6)'; roundRect(ctx, 28, ry - rowH / 2 + 1, W - 56, rowH - 2, 10); ctx.fill(); }
    text(ctx, ordinal(i + 1), 58, ry, { size: 16, color: i < 3 ? PAL.terracotta : PAL.cocoa });
    text(ctx, e.dog, 96, ry, { size: 17, align: 'left', maxWidth: 150 });
    text(ctx, e.you ? 'you' : e.owner, 250, ry, { size: 14, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: 110 });
    text(ctx, e.result.label, W - 40, ry - (e.tie ? 6 : 0), { size: 16, align: 'right' });
    if (e.tieNote) text(ctx, e.tieNote, W - 40, ry + 9, { size: 10, align: 'right', color: PAL.terracotta, weight: 700, maxWidth: 200 });
    else if (e.tie) text(ctx, 'tied, lost tie-break', W - 40, ry + 9, { size: 10, align: 'right', color: PAL.cocoa, weight: 700 });
  });
  y = prizeY;
  // prizes
  panel(ctx, 20, y, W - 40, ph, { fill: '#fff', r: 18 });
  icon(ctx, 'coin', 50, y + 28, 28); text(ctx, `+${Math.round(S.shown.money)}`, 72, y + 29, { size: 24, align: 'left' });
  icon(ctx, 'paw', 190, y + 28, 26); text(ctx, `+${Math.round(S.shown.paw)}`, 210, y + 29, { size: 24, align: 'left' });
  let note = '';
  const top = sm.cls === 4;
  if (sm.promoted) note = isPuppy(selDog(), now) ? `Promoted! ${C.classes[sm.newClass]} opens once grown` : sm.newClass === 4 ? `Into the Championship: ${C.classes[4]}!` : `Promoted to ${C.classes[sm.newClass]}!`;
  else if (top && sm.place === 1) note = 'Champion! Defend the crown tomorrow';
  else if (top && sm.place <= 3) note = 'Championship podium! Win it next time';
  else if (sm.heldBack) note = 'Next class opens once grown up';
  else if (sm.demoted) note = `Back to ${C.classes[sm.newClass]} to regroup`;
  else if (sm.warning) note = 'Tough day. One more and you drop a class';
  else if (top) note = sm.type === 'obedience' ? 'Polish tricks in Training to reach the podium' : 'Practise to build skill, then challenge again';
  else if (sm.place <= 3) note = 'Great run!';
  else note = sm.type === 'obedience' ? 'Top 3 moves up. Train tricks to score higher' : 'Top 3 moves up. Practice builds skill!';
  if (T > 3.4 || !sm.promoted) {
    const promoK = sm.promoted ? easeOut(Math.min(1, (T - 3.4) * 3)) : 1;
    ctx.save(); ctx.translate(W - 40, y + 29); ctx.scale(promoK, promoK);
    text(ctx, note, 0, 0, { size: sm.promoted ? 18 : 15, color: sm.promoted ? '#2f7a45' : sm.demoted || sm.warning ? PAL.coral : PAL.cocoa, align: 'right', maxWidth: 205 });
    ctx.restore();
  }
  if (sm.gain && sm.gain.gain > 0) {
    const g = sm.gain; S.skillShown = Math.min(g.after, S.skillShown + 0.016 * 6 * Math.max(1, g.gain));
    const lbl = `${g.type === 'disc' ? 'Disc' : 'Agility'} skill`;
    text(ctx, lbl, 40, y + 66, { size: 13, color: CONTESTS[g.type].dark, align: 'left' });
    const bx = 128, bw = 200;
    ctx.fillStyle = 'rgba(90,61,49,0.13)'; roundRect(ctx, bx, y + 60, bw, 12, 6); ctx.fill();
    ctx.fillStyle = CONTESTS[g.type].color; roundRect(ctx, bx, y + 60, Math.max(12, bw * S.skillShown / 100), 12, 6); ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = CONTESTS[g.type].dark; roundRect(ctx, bx, y + 60, bw, 12, 6); ctx.stroke();
    text(ctx, `${Math.round(S.skillShown)} (+${g.gain.toFixed(1)})`, W - 40, y + 66, { size: 13, color: '#2f7a45', align: 'right' });
  } else if (sm.detail) text(ctx, sm.detail, W / 2, y + 66, { size: 13, color: PAL.cocoa, weight: 700, maxWidth: W - 70 });
  // buttons
  const left = entriesLeft(st(), now);
  ui.button(ctx, { id: 'results_done', x: 24, y: by, w: left ? 240 : W - 48, h: 60, label: 'Back to grounds', style: left ? 'secondary' : 'primary', onTap: toHub });
  if (left) ui.button(ctx, { id: 'results_again', x: 278, y: by, w: W - 302, h: 60, label: `Enter again (${left})`, size: 20, onTap: () => { toHub(); tryEnter(sm.type); } });
}

// ---------------- Practice summary ----------------
function practiceUpdate(dt) {
  const sm = S.summary; if (!sm) return;
  if (S.t > 0.6 && !S.cheered.p) { S.cheered = { p: true }; audio.play(sm.gain.gain > 0 ? 'sparkle' : 'pop'); S.fx.burst(W / 2, 470, 'star', 14); }
  if (S.t > 0.6) S.skillShown = Math.min(sm.gain.after, S.skillShown + dt * Math.max(2, sm.gain.gain * 1.5));
}
function drawPractice(ctx) {
  const sm = S.summary, C = CONTESTS[sm.type], dog = selDog(), t = game.time, now = game.now();
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, C.color); g.addColorStop(1, '#fdf0dc');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  drawBunting(ctx, -10, W + 10, 4, 14, t);
  ctx.font = display(40); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 8; ctx.strokeStyle = '#fff'; ctx.lineJoin = 'round';
  ctx.strokeText('Practice done!', W / 2, 70); ctx.fillStyle = C.dark; ctx.fillText('Practice done!', W / 2, 70);
  text(ctx, `${C.name} · ${C.classes[sm.cls]} course`, W / 2, 110, { size: 18, color: PAL.cocoa });
  const py = Math.max(400, H * 0.47), ph = 330;
  const glow = ctx.createRadialGradient(W / 2, py - 90, 10, W / 2, py - 90, 190); glow.addColorStop(0, 'rgba(255,255,255,0.7)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(W / 2, py - 90, 190, 0, 7); ctx.fill();
  drawDog(ctx, dog, { x: W / 2, y: py - 22, scale: Math.min(1.4, (py - 150) / 220), facing: 1, pose: S.t < 1.5 ? 'jump' : 'sit', t, now, expression: 'excited', tailWag: 1 });
  panel(ctx, 30, py, W - 60, ph, { fill: PAL.cream });
  text(ctx, 'This run', 60, py + 34, { size: 18, color: PAL.cocoa, align: 'left' });
  text(ctx, sm.result.label, W - 60, py + 34, { size: 24, align: 'right' });
  if (sm.result.detail) text(ctx, sm.result.detail, W / 2, py + 68, { size: 14, color: PAL.cocoa, weight: 700, maxWidth: W - 100 });
  if (sm.type !== 'obedience') {
    const gn = sm.gain, bx = 60, bw = W - 120, by = py + 120;
    text(ctx, `${sm.type === 'disc' ? 'Disc' : 'Agility'} skill`, bx, by - 16, { size: 18, color: C.dark, align: 'left' });
    text(ctx, `${Math.round(S.skillShown)} / 100`, bx + bw, by - 16, { size: 18, align: 'right' });
    ctx.fillStyle = 'rgba(90,61,49,0.13)'; roundRect(ctx, bx, by, bw, 22, 11); ctx.fill();
    ctx.fillStyle = C.color; roundRect(ctx, bx, by, Math.max(22, bw * S.skillShown / 100), 22, 11); ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = C.dark; roundRect(ctx, bx, by, bw, 22, 11); ctx.stroke();
    text(ctx, `+${gn.gain.toFixed(1)} skill`, W / 2, by + 52, { size: 24, color: '#2f7a45' });
    const fl = practiceFullLeft(dog, sm.type, now);
    text(ctx, gn.tapered ? `${dog.name} is getting tired of drills: gains are small until tomorrow.` : fl ? `${fl} more full-value practice${fl === 1 ? '' : 's'} today. Contests teach the most!` : 'That was the last full-value practice today.',
      W / 2, by + 92, { size: 14, color: gn.tapered ? PAL.coral : PAL.cocoa, maxWidth: W - 90 });
    ctx.strokeStyle = 'rgba(90,61,49,0.2)'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.moveTo(60, by + 118); ctx.lineTo(W - 60, by + 118); ctx.stroke(); ctx.setLineDash([]);
    const perks = sm.type === 'disc' ? ['Faster sprint to the disc', 'Higher, surer leaps', 'Quicker off the mark'] : ['Faster around the course', 'Wider timing window', 'Bigger Championship chances'];
    perks.forEach((p, i) => { icon(ctx, 'star', 76, by + 142 + i * 26, 16); text(ctx, p, 94, by + 142 + i * 26, { size: 15, align: 'left', color: PAL.cocoa }); });
  } else {
    const tr = sm.gain.tricks || [];
    text(ctx, tr.length ? 'Rehearsing sharpened:' : 'No trick gains this time.', W / 2, py + 112, { size: 18, color: C.dark });
    text(ctx, tr.length ? tr.map(r => `${TRICKS[r.id].name} +${r.gain}`).join('  ·  ') : 'Train tricks at home to score higher at shows.', W / 2, py + 146, { size: 16, color: '#2f7a45', maxWidth: W - 90 });
  }
  const by = H - 90;
  ui.button(ctx, { id: 'practice_done', x: 24, y: by, w: 240, h: 62, label: 'Back to grounds', style: 'secondary', onTap: toHub });
  ui.button(ctx, { id: 'practice_again', x: 278, y: by, w: W - 302, h: 62, label: 'Again', onTap: () => { toHub(); tryEnter(sm.type, true); } });
}

const PLACE_FILL = ['#f2c14e', '#e8eef1', '#e7a467'];
function participationRibbon(ctx, x, y, s, t) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(Math.sin(t * 1.5) * 0.04);
  ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa;
  for (const sx of [-1, 1]) { ctx.fillStyle = PAL.lilac; ctx.beginPath(); ctx.moveTo(sx * 4, 4); ctx.lineTo(sx * 16, 44); ctx.lineTo(sx * 9, 38); ctx.lineTo(sx * 4, 46); ctx.lineTo(sx * -4, 8); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = PAL.lilac; ctx.beginPath(); for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI * 2, r = i % 2 ? 19 : 23; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r - 8); } ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff6ea'; ctx.beginPath(); ctx.arc(0, -8, 13, 0, 7); ctx.fill(); ctx.stroke();
  icon(ctx, 'heart', 0, -7, 15, PAL.coral);
  ctx.restore();
}

function easeOut(u) { return 1 - Math.pow(1 - u, 3); }
void font; void makeRng; void ui;
