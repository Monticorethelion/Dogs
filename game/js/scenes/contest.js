// Scene: contest. Hub (venues, dog picker, trophy shelf) -> venue intro -> event -> results podium.
// Events live in js/contest/: disc.js (Disc Dash), obedience.js (Manners Showcase), agility.js (Clover Dash).
import { game } from '../game.js';
import { ui, PAL, text, panel, roundRect, wrapText, measureWrap, icon, font, tpx } from '../ui.js';
import { drawNav, NAV_H } from '../nav.js';
import { W, H } from '../config.js';
import { drawDog, dogBounds } from '../dog/render.js';
import { audio } from '../audio.js';
import { SHOPS } from '../shop/street.js';
import { hasItem, stageOf, clamp } from '../state.js';
import { CONTESTS, CONTEST_TYPES, CLASS_SHORT, ENTRIES_PER_DAY, ENTRY_ENERGY, PRIZE_MONEY, PRIZE_PAW } from '../contest/data.js';
import {
  ensureContestState, entriesLeft, entriesUsed, useEntry, classProgress, PROMOTE_PODIUMS, entryClass, dogClass, isPuppy, makeField, settleContest, ordinal, rivalLine,
  Particles, drawTrophy, drawRosette, drawPerson, venueIcon, drawBunting, DISPLAY_FONT, makeRng, star, drawCrowd,
  dogSkills, skillOf, gainSkill, practiceFullLeft, PRACTICE_FULL,
} from '../contest/common.js';
import { createDisc } from '../contest/disc.js';
import { createObedience, classTricks, knownForClass, KNOWN_MASTERY } from '../contest/obedience.js';
import { TRICKS } from '../data/tricks.js';
import { createAgility } from '../contest/agility.js';
import { gfx } from '../gfx/gfx.js';
import { createHub3D } from '../contest3d/hub3d.js';
import { createVenueView } from '../contest3d/venue3d.js';
import { createPodium3D } from '../contest3d/podium3d.js';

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
  mode: 'hub', t: 0, sumN: 0, dogId: null, type: null, cls: 0, field: null, event: null, summary: null, practice: false, skillShown: 0,
  fx: new Particles(), cards: [], shelfRect: null, shown: { money: 0, paw: 0 }, cheered: {},
};

function st() { return game.state; }

// ---------------- 3D view ----------------
// One 3D view at a time under the 2D canvas: the hub's show ground, the venue intro / practice view, the podium, or the
// running event's own scene (the event builds it and calls gfx.use; contest.js disposes it and switches the view after).
// Synced at the start and end of every update, so an event is never disposed in the middle of its own update.
const V = { kind: null, obj: null, event: null, n: 0 };
const has3D = () => !!gfx.renderer;
function viewKind() {
  if (S.mode === 'event') return 'event';
  if (S.mode === 'hub') return 'hub';
  if (S.mode === 'intro') return `intro|${S.type}|${S.dogId}`;
  if (S.mode === 'results') return `results|${S.sumN}`;
  if (S.mode === 'practice') return `practice|${S.type}|${S.sumN}`;
  return 'none';
}
function disposeEvent(ev) {
  try { if (typeof ev.dispose === 'function') ev.dispose(); } catch (e) { console.warn('event dispose', e); }
  gfx.use(null); // (an event without dispose, or a 2D one: never leave its scene on screen)
}
function dropView() {
  const o = V.obj; V.obj = null;
  if (!o) return;
  if (gfx.view && gfx.view.scene === o.scene) gfx.use(null);
  try { o.dispose(); } catch (e) { console.warn('view dispose', e); }
}
function syncView() {
  if (V.event && V.event !== S.event) { const ev = V.event; V.event = null; disposeEvent(ev); }
  if (S.mode === 'event' && S.event && V.event !== S.event) V.event = S.event;
  const want = has3D() ? viewKind() : 'none';
  if (want === V.kind && (V.obj || want === 'event' || want === 'none')) return;
  dropView();
  V.kind = want;
  if (want === 'event' || want === 'none') { if (want === 'none') gfx.use(null); return; }
  try {
    const dog = selDog();
    if (want === 'hub') { V.obj = createHub3D(); V.obj.layout(hubCards(), S.dogId); }
    else if (want.startsWith('intro')) { V.obj = createVenueView(S.type, dog, { mode: 'intro' }); V.obj.setRivals(S.field || []); V.obj.layout(introLayout()); }
    else if (want.startsWith('results')) { V.obj = createPodium3D(S.summary); V.obj.layout(resultsLayout()); V.obj.setTime(S.t); }
    else if (want.startsWith('practice')) { V.obj = createVenueView(S.type, dog, { mode: 'practice' }); V.obj.layout(practiceLayout()); }
    V.n++;
    if (V.obj) gfx.use({ scene: V.obj.scene, camera: V.obj.camera }); // (animated from contest.update, below)
  } catch (e) { console.error('contest 3D view', e); dropView(); gfx.use(null); }
}
function dropAll() {
  if (V.event) { const ev = V.event; V.event = null; disposeEvent(ev); }
  else if (S.event && typeof S.event.dispose === 'function') { try { S.event.dispose(); } catch (e) { console.warn(e); } }
  dropView(); V.kind = null;
}
const view = (kind) => (V.obj && V.kind && V.kind.startsWith(kind) ? V.obj : null);
function selDog() { const s = st(); return s.dogs.find(d => d.id === S.dogId) || s.dogs[0] || null; }
function display(px) { return DISPLAY_FONT(px); }

export const contest = {
  enter(params = {}) {
    ensureContestState(st(), game.now());
    dropAll();
    S.mode = 'hub'; S.t = 0; S.event = null; S.summary = null; S.fx = new Particles();
    S.dogId = params.dogId || (S.dogId && st().dogs.some(d => d.id === S.dogId) ? S.dogId : st().activeDogId) || st().dogs[0]?.id || null;
    if (params.type && CONTESTS[params.type]) tryEnter(params.type);
  },
  exit() { dropAll(); S.event = null; gfx.use(null); },
  update(dt) {
    S.t += dt; S.fx.update(dt);
    syncView();
    if (S.mode === 'event' && S.event && !ui.dialogStack.length) S.event.update(dt); // (the event waits while "Leave?" is open)
    if (S.mode === 'results') resultsUpdate(dt);
    if (S.mode === 'practice') practiceUpdate(dt);
    syncView();
    if (S.fadeIn > 0) S.fadeIn = Math.max(0, S.fadeIn - dt);
    const h = view('hub'); if (h) h.layout(hubCards(), S.dogId);
    const r = view('results'); if (r) { r.layout(resultsLayout()); r.setTime(S.t); }
    if (V.obj && V.obj.update) V.obj.update(dt);
  },
  draw(ctx) {
    if (S.mode === 'hub') drawHub(ctx);
    else if (S.mode === 'intro') drawIntro(ctx);
    else if (S.mode === 'event' && S.event) {
      S.event.draw(ctx);
      ui.button(ctx, { id: 'event_leave', x: 24, y: 32, w: 46, h: 54, icon: 'back', style: 'secondary', onTap: () => this.onBack() }); // (on the score bar)
      if (S.fadeIn > 0) { ctx.save(); ctx.globalAlpha = 0.9 * Math.pow(S.fadeIn / FADE_IN, 1.5); ctx.fillStyle = '#fdf0dc'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    }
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
  onCancel(p) { if (S.mode === 'event' && S.event) S.event.onCancel(p); S.downAt = null; },
  onBack() {
    if (S.mode === 'event') {
      ui.dialog({ title: S.practice ? 'Stop practising?' : 'Leave the contest?', h: 1,
        body: S.practice ? 'This practice run will not count.' : 'This entry is already used up. Your dog will be a little disappointed!',
        buttons: [{ label: 'Stay' }, { label: 'Leave', onTap: () => { S.mode = 'hub'; S.event = null; } }] });
      return true;
    }
    if (S.mode === 'intro' || S.mode === 'results' || S.mode === 'practice') { toHub(); return true; }
    return false;
  },
  // test hooks
  _S: S, _finish: (r) => finish(r), _V: V,
};

function toHub() { S.mode = 'hub'; S.t = 0; S.event = null; S.fx = new Particles(); }

// ---------------- Entering ----------------
function tryEnter(type, practice = false) {
  const s = st(), dog = selDog(), now = game.now();
  ensureContestState(s, now);
  if (!dog) { ui.toast('You need a dog to enter!', { icon: 'paw' }); return; }
  if (!practice && entriesLeft(s, now, dog) <= 0) {
    const others = s.dogs.filter(d => d.id !== dog.id && entriesLeft(s, now, d) > 0);
    ui.dialog({ title: `${dog.name} is done for today`, h: 1,
      body: `${dog.name} has used all ${ENTRIES_PER_DAY} contest entries today.` + (others.length ? ` ${others.map(d => d.name).join(' and ')} still ${others.length > 1 ? 'have' : 'has'} entries left!` : ' The grounds open fresh tomorrow, so rest up and practise at home!'),
      buttons: [{ label: 'OK' }] });
    return;
  }
  if (type === 'disc' && !hasItem(s, 'disc')) {
    ui.dialog({ title: 'You need a disc', h: 1,
      body: `Disc Dash needs a Flying Disc. ${SHOPS.pantry.name} on Market Lane sells one (25 coins for your first).`,
      buttons: [{ label: 'Later' }, { label: 'Go to Shop', onTap: () => game.go('shop', { shop: 'pantry', item: 'disc' }) }] });
    return;
  }
  const cls0 = entryClass(s, dog, type, now);
  if (type === 'obedience' && !knownForClass(dog, cls0).length) { showTrickNeeds(dog, cls0); return; }
  if ((dog.needs?.energy ?? 100) < (practice ? PRACTICE_ENERGY + 3 : ENTRY_ENERGY + 3)) {
    ui.dialog({ title: `${dog.name} is sleepy`, h: 1, body: `${dog.name} is too tired to compete right now. Let them nap at home for a while and come back!`, buttons: [{ label: 'OK' }, { id: 'sleepy_home', label: 'Go home', icon: 'house', onTap: () => game.go('home') }] });
    return;
  }
  S.type = type; S.cls = cls0; S.practice = practice;
  if (practice) {
    S.field = [];
    // practice goes straight to the field, so the first time the controls are explained before the clock starts
    const seen = ((s.flags ??= {}).rulesSeen ??= {});
    if (seen[type]) { startEvent(); return; }
    ui.dialog({ title: CONTESTS[type].name, h: 1, body: CONTESTS[type].rules, buttons: [{ id: 'rules_ok', label: "Let's go!", onTap: () => { seen[type] = 1; game.save(); startEvent(); } }] });
    return;
  }
  S.field = makeField(type, S.cls, now, `${dog.id}|${entriesUsed(s, now, dog)}`);
  S.mode = 'intro'; S.t = 0; S.introSpare = null; ui.announce(`${CONTESTS[type].name}. ${CONTESTS[type].rules}`);
  audio.play('whistle');
}

const PRACTICE_ENERGY = 4;
// Obedience needs at least one of the class's tricks. Show the list, ticking the ones the dog knows.
function showTrickNeeds(dog, cls) {
  const ids = classTricks(cls);
  const words = `${CONTESTS.obedience.classes[cls]} calls these tricks. Teach ${dog.name} at least one (to "known") to enter:`;
  const wh = Math.max(64, measureWrap(game.ctx, words, 410, 18) + 12);
  ui.dialog({
    title: `${dog.name} needs a trick`, w: 470, h: 192 + wh + Math.ceil(ids.length / 2) * 44, buttons: [{ label: 'Later' }, { label: 'Go train', onTap: () => game.go('training') }],
    draw(ctx, x, y, w) {
      wrapText(ctx, words, x + 30, y + 86, w - 60, { size: 18, color: PAL.cocoa });
      trickChips(ctx, dog, ids, x + 24, y + 86 + wh, w - 48);
    },
  });
}
function trickChips(ctx, dog, ids, x, y, w, cols = 2) {
  const cw = (w - (cols - 1) * 10) / cols;
  ids.forEach((id, i) => {
    const cx = x + (i % cols) * (cw + 10), cy = y + Math.floor(i / cols) * 44;
    const m = dog.tricks?.[id] || 0, ok = m >= KNOWN_MASTERY;
    panel(ctx, cx, cy, cw, 36, { fill: ok ? '#eaf6e4' : '#f6ece4', r: 18, shadow: false, border: ok ? '#5fae6e' : 'rgba(90,61,49,0.35)' });
    text(ctx, ok ? '✓' : '·', cx + 20, cy + 18, { size: 18, color: ok ? PAL.good : PAL.cocoa });
    text(ctx, TRICKS[id].name, cx + 38, cy + 18, { size: 17, align: 'left', color: ok ? PAL.ink : '#6d5a4e', maxWidth: cw - (ok && cols >= 3 ? 50 : 90) });
    if (!ok || cols < 3) text(ctx, ok ? 'known' : `${Math.round(m)}%`, cx + cw - 14, cy + 18, { size: 13, align: 'right', color: ok ? PAL.good : PAL.coral });
  });
}

function startEvent() {
  const s = st(), dog = selDog(), now = game.now();
  const c = ensureContestState(s, now);
  if (!S.practice) useEntry(s, dog, now);
  void c;
  if (dog.needs) dog.needs.energy = clamp(dog.needs.energy - (S.practice ? PRACTICE_ENERGY : ENTRY_ENERGY));
  game.save();
  S.event = CREATE[S.type]({ dog, cls: S.cls, practice: S.practice, onFinish: (res) => finish(res) });
  S.mode = 'event'; S.t = 0; S.fadeIn = FADE_IN;
}
// intro -> event: the new view fades up from a warm cream wash (the event's camera also eases in)
const FADE_IN = 0.45;

function finish(result) {
  const s = st(), dog = selDog(), now = game.now();
  if (S.practice) {
    const gain = gainSkill(dog, S.type, result.quality, now, { practice: true });
    if (S.type === 'obedience') gain.tricks = rehearse(s, dog, result.successes || [], now);
    if (dog.needs) dog.needs.fun = clamp(dog.needs.fun + 6);
    S.summary = { practice: true, type: S.type, cls: S.cls, result, gain }; S.sumN++;
    game.save();
    S.mode = 'practice'; S.t = 0; S.event = null; S.skillShown = gain.before;
    return;
  }
  S.summary = settleContest(s, dog, S.type, S.cls, result, S.field, now); S.sumN++;
  S.summary.detail = result.detail;
  S.summary.gain = gainSkill(dog, S.type, result.quality, now);
  S.skillShown = S.summary.gain.before;
  game.save();
  S.mode = 'results'; S.t = 0; S.event = null; S.shown = { money: 0, paw: 0 }; S.cheered = {};
}

// ---------------- Hub ----------------
function drawHub(ctx) {
  const s = st(), now = game.now(), t = game.time;
  const is3 = !!view('hub');
  if (!is3) { // (no WebGL) backdrop: warm paper with soft stripes and pennants
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#fde9cf'); g.addColorStop(1, '#f7d9bb');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; for (let x = -40; x < W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 30, 0); ctx.lineTo(x + 30 + H * 0.3, H); ctx.lineTo(x + H * 0.3, H); ctx.fill(); }
    drawBunting(ctx, -10, W + 10, 4, 14, t);
  } else { // a soft light band behind the entries line so it reads over the show ground
    ctx.fillStyle = 'rgba(255,248,236,0.78)'; roundRect(ctx, 12, 98, Math.min(W - 24, 420), 36, 18); ctx.fill();
  }

  // header (shared style) + wallet
  ui.header(ctx, 'Contest Grounds', { x: 22, y: 42, wallet: { money: s.money || 0, pawPoints: s.pawPoints || 0 } });
  // entries: per dog, per day
  const cur = selDog();
  const left = cur ? entriesLeft(s, now, cur) : 0;
  ctx.font = font(17); const lbl = cur ? `${cur.name}'s entries today` : 'Entries today';
  const lw = Math.min(250, ctx.measureText(lbl).width);
  text(ctx, lbl, 24, 116, { size: 17, color: PAL.cocoa, align: 'left', maxWidth: 250 });
  for (let i = 0; i < ENTRIES_PER_DAY; i++) {
    const x = 24 + lw + 20 + i * 26, on = i < left; // (the same dots as on the dog cards; the bolt is Energy)
    ctx.fillStyle = on ? PAL.butter : 'rgba(90,61,49,0.15)'; ctx.strokeStyle = on ? PAL.cocoa : 'rgba(90,61,49,0.4)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, 116, 9, 0, 7); ctx.fill(); ctx.stroke();
  }
  if (cur && !left) text(ctx, 'Back tomorrow!', 24 + lw + 22 + ENTRIES_PER_DAY * 30, 116, { size: 15, color: PAL.coral, align: 'left' });

  // dog picker
  const dogs = s.dogs; S.cards = [];
  const { py, ph } = HUB_CARDS;
  if (!dogs.length) {
    panel(ctx, 20, py, W - 40, ph, { fill: PAL.cream });
    text(ctx, 'No dogs yet. Foster a pup first!', W / 2, py + ph / 2 - 36, { size: 20 });
    ui.button(ctx, { id: 'go_foster', x: W / 2 - 130, y: py + ph / 2, w: 260, h: 60, label: 'Find a foster', icon: 'heart', onTap: () => game.go('foster') });
  }
  const cardsL = hubCards();
  dogs.forEach((d, i) => {
    const { x, w: cw } = cardsL[i], sel = d.id === (selDog() && selDog().id);
    S.cards.push({ id: d.id, x, y: py, w: cw, h: ph });
    ui.zone('pick_' + d.id, x, py, cw, ph, `${d.name}: ${entriesLeft(s, now, d)} entries left`, () => { S.dogId = d.id; }, sel);
    const sy = py + (sel ? -4 : 0);
    const art = ph - 80;
    if (is3) {
      // the art area is a window onto the 3D show ground (the dog stands there on its little stand)
      ctx.save(); ctx.fillStyle = 'rgba(59,42,34,0.16)'; roundRect(ctx, x + 2, sy + art + 6, cw, ph - art, 20); ctx.fill(); ctx.restore();
      ctx.save(); roundRect(ctx, x, sy, cw, ph, 20); ctx.clip();
      ctx.fillStyle = sel ? '#fff4d1' : PAL.cream; ctx.fillRect(x, sy + art - 3, cw, ph - art + 6);
      if (sel) { const gl = ctx.createLinearGradient(0, sy, 0, sy + art); gl.addColorStop(0, 'rgba(255,233,168,0)'); gl.addColorStop(1, 'rgba(255,233,168,0.28)'); ctx.fillStyle = gl; ctx.fillRect(x, sy, cw, art + 3); }
      ctx.restore();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.beginPath(); ctx.moveTo(x + 10, sy + art - 3); ctx.lineTo(x + cw - 10, sy + art - 3); ctx.stroke();
      ctx.lineWidth = 3; ctx.strokeStyle = sel ? PAL.terracotta : PAL.cocoa; roundRect(ctx, x, sy, cw, ph, 20); ctx.stroke();
      if (sel) { ctx.lineWidth = 5; ctx.strokeStyle = PAL.butter; roundRect(ctx, x + 4, py, cw - 8, ph - 8, 16); ctx.stroke(); }
    } else {
      panel(ctx, x, sy, cw, ph, { fill: sel ? '#fff4d1' : PAL.cream, border: sel ? PAL.terracotta : PAL.cocoa, r: 20 });
      if (sel) { ctx.lineWidth = 5; ctx.strokeStyle = PAL.butter; roundRect(ctx, x + 4, py, cw - 8, ph - 8, 16); ctx.stroke(); }
      ctx.save(); roundRect(ctx, x + 3, sy + 3, cw - 6, art, 18); ctx.clip();
      const fitO = { x: 0, y: 0, scale: 1, pose: 'sit', now, t: 0, blend: false };
      let fs = 0.46; try { const b = dogBounds(d, fitO); fs = Math.min(0.9, (cw - 30) / b.w, (art - 14) / b.h); } catch { }
      drawDog(ctx, d, { x: x + cw / 2, y: sy + art - 4, scale: fs, facing: i % 2 ? -1 : 1, pose: sel ? 'stand' : 'sit', t: t + i, now,
        expression: sel ? 'excited' : 'happy', tailWag: sel ? 1 : 0.4 });
      ctx.restore();
    }
    text(ctx, d.name, x + cw / 2, sy + art + 10, { size: 19, maxWidth: cw - 12 });
    const pup = isPuppy(d, now);
    text(ctx, pup ? (tpx(13) > 14.5 ? 'Beginner only' : 'Puppy · Beginner only') : stageOf(d, now).label, x + cw / 2, sy + art + 29, { size: 13, color: pup ? PAL.coral : PAL.cocoa, maxWidth: cw - 10 });
    skillBar(ctx, 'disc', skillOf(d, 'disc'), x + 10, sy + art + 46, cw - 20, t);
    skillBar(ctx, 'agility', skillOf(d, 'agility'), x + 10, sy + art + 64, cw - 20, t);
    const e = d.needs?.energy ?? 100;
    if (e < ENTRY_ENERGY + 3) text(ctx, 'Sleepy', x + cw - 30, sy + 18, { size: 13, color: PAL.coral });
    // this dog's own entries left today
    const dl = entriesLeft(s, now, d);
    for (let k = 0; k < ENTRIES_PER_DAY; k++) {
      const bx = x + 16 + k * 15, on = k < dl;
      ctx.fillStyle = on ? PAL.butter : 'rgba(90,61,49,0.15)'; ctx.strokeStyle = on ? '#b8862b' : 'rgba(90,61,49,0.3)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(bx, sy + 16, 5.5, 0, 7); ctx.fill(); ctx.stroke();
    }
  });

  // venues
  const shelfH = H < 1000 ? 84 : 118;
  const dog = selDog();
  let vy0 = py + ph + 16;
  if (is3 && H > 1200) { // the tallest phones see past the end of the 3D lawn: carry the grass on down
    const gy = H - NAV_H - shelfH - 50, g = ctx.createLinearGradient(0, gy, 0, gy + 26); g.addColorStop(0, 'rgba(181,206,142,0)'); g.addColorStop(1, '#b5ce8e');
    ctx.fillStyle = g; ctx.fillRect(0, gy, W, H - gy);
  }
  if (H > 1040 && dog) { recordStrip(ctx, dog, 20, vy0, W - 40, 46); vy0 += 60; }
  const avail = H - NAV_H - vy0 - shelfH - 18;
  const vh = Math.min(186, (avail - 2 * 12) / 3);
  CONTEST_TYPES.forEach((type, i) => venueCard(ctx, type, 20, vy0 + i * (vh + 12), W - 40, vh, dog, dog ? entriesLeft(s, now, dog) : 0));

  // trophy shelf
  shelf(ctx, 20, H - NAV_H - shelfH - 6, W - 40, shelfH);
  drawNav(ctx, 'contest');
}

// Picker card geometry (shared by the 2D cards and the 3D dogs standing behind their windows).
const HUB_CARDS = { py: 142, ph: 180 };
function hubCards() {
  const dogs = st().dogs, { py, ph } = HUB_CARDS;
  const n = Math.max(1, dogs.length), gap = 10, cw = Math.min(170, (W - 40 - gap * (n - 1)) / n);
  const x0 = (W - (cw * n + gap * (n - 1))) / 2;
  return dogs.map((d, i) => ({ id: d.id, dog: d, x: x0 + i * (cw + gap), y: py, w: cw, art: ph - 80 }));
}

// Compact skill meter: icon, bar, number.
function skillBar(ctx, type, v, x, y, w, t) {
  const C = CONTESTS[type];
  ctx.save(); venueIcon(ctx, type, x + 9, y, 0.42, t); ctx.restore();
  const bx = x + 22, bw = w - 50;
  ctx.fillStyle = 'rgba(90,61,49,0.13)'; roundRect(ctx, bx, y - 5, bw, 10, 5); ctx.fill();
  if (v > 0) { ctx.fillStyle = C.color; roundRect(ctx, bx, y - 5, Math.max(10, bw * v / 100), 10, 5); ctx.fill(); }
  ctx.lineWidth = 1.5; ctx.strokeStyle = C.dark; roundRect(ctx, bx, y - 5, bw, 10, 5); ctx.stroke();
  text(ctx, String(Math.round(v)), x + w - 12, y + 1, { size: 13, color: PAL.cocoa });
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
  const short = h < 150; // short phones and folds: no venue line, Enter and Practice side by side so both stay finger-sized
  const vw = short ? 76 : 146, colW = short ? 202 : 122, tw = w - vw - (short ? 44 : 34) - colW;
  ctx.save(); roundRect(ctx, x + 8, y + 8, vw, h - 16, 16); ctx.clip();
  vignette(ctx, type, x + 8, y + 8, vw, h - 16, ui.reduceMotion ? 1 : t);
  ctx.restore();
  ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, x + 8, y + 8, vw, h - 16, 16); ctx.stroke();
  // text
  const tx = x + vw + 22;
  ctx.font = display(short ? 23 : 28); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(C.name, tx, y + h * (short ? 0.24 : 0.2), tw);
  if (!short) text(ctx, C.venue, tx, y + h * 0.39, { size: 16, color: PAL.cocoa, align: 'left', weight: 700, maxWidth: tw });
  if (dog) {
    const cur = dogClass(st(), dog, type), ent = entryClass(st(), dog, type, now);
    const cs = short ? 16 : 19, cy = y + h * (short ? 0.52 : 0.58);
    text(ctx, `${C.classes[ent]}`, tx, cy, { size: cs, color: PAL.ink, align: 'left', maxWidth: tw });
    ctx.font = font(cs); const cnw = Math.min(tw, ctx.measureText(C.classes[ent]).width);
    ctx.font = font(12); const shw = ctx.measureText(`· ${CLASS_SHORT[ent]}`).width;
    if (cnw + 8 + shw < tw) text(ctx, `· ${CLASS_SHORT[ent]}`, tx + cnw + 8, cy + 1, { size: 12, color: PAL.cocoa, align: 'left' });
    // class pips
    for (let k = 0; k < 5; k++) {
      const px = tx + 8 + k * 22, pyy = y + h * 0.78;
      ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa;
      ctx.fillStyle = k <= cur ? (k === 4 ? PAL.butter : C.color) : '#efe3d6';
      ctx.beginPath(); ctx.arc(px, pyy, 8, 0, 7); ctx.fill(); ctx.stroke();
      if (k === ent) { ctx.strokeStyle = PAL.terracotta; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(px, pyy, 11.5, 0, 7); ctx.stroke(); }
    }
    // promotion progress: podium finishes in the current class
    if (cur < 4) {
      const pr = classProgress(st(), dog, type), sx = tx + 128, sy = y + h * 0.78;
      for (let k = 0; k < PROMOTE_PODIUMS; k++) {
        const on = k < pr;
        star(ctx, sx + k * 19, sy, 9, on ? PAL.butter : 'rgba(90,61,49,0.16)');
        if (on) { ctx.lineWidth = 1.2; ctx.strokeStyle = '#b8862b'; ctx.stroke(); }
      }
      if (!short) text(ctx, isPuppy(dog, now) && cur >= 1 ? 'next class opens when grown' : `${pr}/${PROMOTE_PODIUMS} podiums to move up`, tx, y + h * 0.93, { size: 11, color: PAL.cocoa, align: 'left', maxWidth: tw });
    } else text(ctx, 'Top class!', tx + 124, y + h * 0.78, { size: 13, color: PAL.terracotta, align: 'left' });
  }
  const needDisc = type === 'disc' && !hasItem(st(), 'disc');
  // the small line under each label: what practice is still worth today, and the tricks this class calls
  const fl = dog && type !== 'obedience' ? practiceFullLeft(dog, type, now) : null;
  const need = dog && type === 'obedience' ? classTricks(entryClass(st(), dog, type, now)).length : 0, known = need ? knownForClass(dog, entryClass(st(), dog, type, now)).length : 0;
  const bw = short ? 97 : 116, bh = short ? Math.min(66, h - 24) : Math.min(62, (h - 30) / 2), bx = x + w - bw - 12;
  const at = short ? [{ x: bx - bw - 8, y: y + (h - bh) / 2 - 2 }, { x: bx, y: y + (h - bh) / 2 - 2 }] : [{ x: bx, y: y + h / 2 - bh - 4 }, { x: bx, y: y + h / 2 + 5 }];
  ui.button(ctx, { id: 'enter_' + type, ...at[0], w: bw, h: bh, label: needDisc ? 'Need disc' : 'Enter', name: needDisc ? `${C.name} needs a disc` : `Enter ${C.name}`, size: needDisc ? 16 : 20, sub: need ? `${known}/${need} tricks` : undefined,
    disabled: !dog, color: !left ? '#e7d6c6' : needDisc ? PAL.cream : undefined, style: needDisc || !left ? 'secondary' : 'primary', onTap: () => tryEnter(type) });
  ui.button(ctx, { id: 'practice_' + type, ...at[1], w: bw, h: bh, label: 'Practice', name: `Practice ${C.name}`, size: 18, sub: fl == null || needDisc ? undefined : fl ? `${fl} full gain${fl === 1 ? '' : 's'}` : 'small gains',
    disabled: !dog || needDisc, style: 'secondary', onTap: () => tryEnter(type, true) });
}

// Painted venue vignettes on the hub's venue cards: little layered scenes of each ground (gently animated).
function vignette(ctx, type, x, y, w, h, t) {
  const blob = (cx, cy, rx, ry, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, 7); ctx.fill(); };
  const cloud = (cx, cy, k) => { ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.beginPath(); ctx.arc(cx, cy, 9 * k, 0, 7); ctx.arc(cx + 12 * k, cy - 4 * k, 12 * k, 0, 7); ctx.arc(cx + 25 * k, cy, 8 * k, 0, 7); ctx.rect(cx, cy, 25 * k, 8 * k); ctx.fill(); };
  if (type === 'disc') {
    // Windmill Hill Meadow: sky, sun, drifting clouds, two hills, a turning windmill, a fence, dandelions, a disc in flight
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#7fc3e6'); g.addColorStop(0.65, '#d9eef7'); g.addColorStop(1, '#f3f8ea');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    blob(x + w * 0.8, y + h * 0.2, 15, 15, '#ffe7a0'); blob(x + w * 0.8, y + h * 0.2, 10, 10, '#fff3c4');
    cloud(x + ((t * 6) % (w + 60)) - 40, y + h * 0.16, 0.8); cloud(x + ((t * 4 + w * 0.6) % (w + 60)) - 40, y + h * 0.33, 0.6);
    blob(x + w * 0.25, y + h * 0.8, w * 0.6, h * 0.3, '#b6dc94');
    // windmill on the far hill
    const mx = x + w * 0.72, my = y + h * 0.6;
    ctx.fillStyle = '#f6ead6'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(mx - 9, my + 12); ctx.lineTo(mx - 5, my - 18); ctx.lineTo(mx + 5, my - 18); ctx.lineTo(mx + 9, my + 12); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c9604a'; ctx.beginPath(); ctx.moveTo(mx - 7, my - 17); ctx.lineTo(mx, my - 26); ctx.lineTo(mx + 7, my - 17); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.save(); ctx.translate(mx, my - 18); ctx.rotate(t * 1.2);
    for (let k = 0; k < 4; k++) { ctx.rotate(Math.PI / 2); ctx.fillStyle = PAL.cream; ctx.fillRect(-2.5, -24, 5, 22); ctx.strokeRect(-2.5, -24, 5, 22); }
    ctx.restore();
    blob(x + w * 0.85, y + h * 0.95, w * 0.75, h * 0.3, '#93cc72');
    // fence
    ctx.strokeStyle = '#a77a55'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x, y + h * 0.76); ctx.lineTo(x + w, y + h * 0.73); ctx.moveTo(x, y + h * 0.82); ctx.lineTo(x + w, y + h * 0.79); ctx.stroke();
    for (let k = 0; k < 6; k++) { const fx = x + 8 + k * w / 5.5; ctx.beginPath(); ctx.moveTo(fx, y + h * 0.7); ctx.lineTo(fx, y + h * 0.87); ctx.stroke(); }
    ctx.fillStyle = '#86c265'; ctx.fillRect(x, y + h * 0.86, w, h);
    for (let k = 0; k < 9; k++) { const dx = x + 8 + ((k * 37) % (w - 12)), dy = y + h * (0.9 + (k % 3) * 0.03); blob(dx, dy, 3, 3, k % 2 ? PAL.cream : PAL.butter); }
    // the disc in a long arc with a dotted trail
    const u = (t * 0.35) % 1, arc = (q) => ({ px: x + 10 + q * (w - 20), py: y + h * 0.62 - Math.sin(q * Math.PI) * h * 0.42 });
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let k = 1; k < 6; k++) { const q = arc(Math.max(0, u - k * 0.03)); ctx.beginPath(); ctx.arc(q.px, q.py, 2.2 - k * 0.3, 0, 7); ctx.fill(); }
    const q = arc(u); venueIcon(ctx, 'disc', q.px, q.py, 0.7, t);
  } else if (type === 'obedience') {
    // Lantern Hall: velvet curtains, glowing lanterns on a string, a spotlit plank stage, the crowd in silhouette
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#4e2f47'); g.addColorStop(1, '#8a5470');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(30,16,28,0.55)';
    for (let k = 0; k < 9; k++) { const cx = x + 6 + k * (w - 12) / 8, cy = y + h * 0.6 + (k % 2) * 3; ctx.beginPath(); ctx.arc(cx, cy, 7, 0, 7); ctx.fill(); ctx.fillRect(cx - 8, cy + 4, 16, 14); }
    const sp = ctx.createRadialGradient(x + w / 2, y + h * 0.82, 4, x + w / 2, y + h * 0.82, w * 0.5);
    sp.addColorStop(0, 'rgba(255,236,190,0.55)'); sp.addColorStop(1, 'rgba(255,236,190,0)');
    ctx.fillStyle = '#c98a55'; ctx.fillRect(x, y + h * 0.72, w, h);
    ctx.strokeStyle = 'rgba(110,63,36,0.45)'; ctx.lineWidth = 1;
    for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(x, y + h * (0.72 + k * 0.07)); ctx.lineTo(x + w, y + h * (0.72 + k * 0.07)); ctx.stroke(); }
    ctx.fillStyle = sp; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(255,240,200,0.12)'; ctx.beginPath(); ctx.moveTo(x + w * 0.42, y); ctx.lineTo(x + w * 0.58, y); ctx.lineTo(x + w * 0.8, y + h * 0.9); ctx.lineTo(x + w * 0.2, y + h * 0.9); ctx.fill();
    ctx.strokeStyle = '#3b2a22'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x, y + 10); ctx.quadraticCurveTo(x + w / 2, y + 30, x + w, y + 10); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const lx = x + w * (0.14 + i * 0.24), ly = y + 18 + Math.sin(i / 3 * Math.PI) * 9 + Math.sin(t * 1.5 + i) * 1.5;
      const gl = ctx.createRadialGradient(lx, ly + 8, 1, lx, ly + 8, 20); gl.addColorStop(0, 'rgba(255,220,150,0.5)'); gl.addColorStop(1, 'rgba(255,220,150,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(lx, ly + 8, 20, 0, 7); ctx.fill();
      blob(lx, ly + 8, 8, 10, [PAL.butter, PAL.peach, PAL.rose, '#fff0c8'][i]);
    }
    // curtains with folds
    for (const side of [0, 1]) {
      const cx = side ? x + w - 20 : x;
      ctx.fillStyle = '#9b2f42'; ctx.fillRect(cx, y, 20, h);
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; for (let k = 0; k < 3; k++) ctx.fillRect(cx + 3 + k * 6, y, 2, h);
    }
    ctx.fillStyle = '#9b2f42'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + 8);
    for (let k = 8; k >= 0; k--) ctx.quadraticCurveTo(x + (k + 0.5) * w / 8, y + 14, x + k * w / 8, y + 8);
    ctx.fill();
    // a rosette on a little stand, centre stage
    ctx.fillStyle = '#7a4a2b'; roundRect(ctx, x + w / 2 - 16, y + h * 0.78, 32, 10, 3); ctx.fill();
    drawRosette(ctx, x + w / 2, y + h * 0.56, 0.85, 1, t);
  } else {
    // Cloverbrook Arena: sky, hills, a striped tunnel, weave poles, a hurdle, flags, clover grass
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#9dd3ee'); g.addColorStop(1, '#eaf6ee');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    cloud(x + ((t * 5 + 30) % (w + 60)) - 40, y + h * 0.18, 0.7);
    blob(x + w * 0.7, y + h * 0.68, w * 0.6, h * 0.2, '#b6dc94');
    for (let k = 0; k < 5; k++) { const fx = x + 10 + k * (w - 20) / 4; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(fx, y + h * 0.56); ctx.lineTo(fx, y + h * 0.36); ctx.stroke(); ctx.fillStyle = [PAL.coral, PAL.butter, PAL.sky, PAL.sage, PAL.rose][k]; ctx.beginPath(); ctx.moveTo(fx, y + h * 0.36); ctx.lineTo(fx + 10 + Math.sin(t * 3 + k) * 2, y + h * 0.4); ctx.lineTo(fx, y + h * 0.44); ctx.fill(); }
    ctx.fillStyle = '#86c265'; ctx.fillRect(x, y + h * 0.62, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; for (let k = 0; k < 4; k++) ctx.fillRect(x, y + h * (0.66 + k * 0.09), w, h * 0.045);
    // tunnel
    const tx = x + w * 0.5, ty = y + h * 0.5, tw = w * 0.46, th = h * 0.26;
    ctx.fillStyle = '#5f7fbf'; roundRect(ctx, tx, ty, tw, th, th / 2); ctx.fill();
    ctx.fillStyle = '#f2c14e'; for (let k = 0; k < 4; k++) ctx.fillRect(tx + 8 + k * tw / 4.3, ty, tw * 0.07, th);
    ctx.fillStyle = '#2f3f66'; ctx.beginPath(); ctx.ellipse(tx + 5, ty + th / 2, 6, th / 2 - 2, 0, 0, 7); ctx.fill();
    // weave poles
    for (let k = 0; k < 5; k++) { const px = x + w * 0.1 + k * 9, py = y + h * 0.9; ctx.fillStyle = k % 2 ? PAL.cream : PAL.coral; ctx.fillRect(px - 1.8, py - h * 0.3, 3.6, h * 0.3); }
    // hurdle
    const hx = x + w * 0.48, hy = y + h * 0.88;
    ctx.fillStyle = PAL.cream; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.5;
    ctx.fillRect(hx, hy - 30, 4, 30); ctx.fillRect(hx + 40, hy - 30, 4, 30);
    ctx.fillStyle = PAL.coral; ctx.fillRect(hx, hy - 20, 44, 5); ctx.strokeRect(hx, hy - 20, 44, 5);
  }
}

function shelf(ctx, x, y, w, h) {
  const tr = st().trophies || [];
  S.shelfRect = { x, y, w, h }; ui.zone('shelf', x, y, w, h, 'Trophy shelf', showTrophyCase);
  panel(ctx, x, y, w, h, { fill: '#f3dcc0', r: 20 });
  ctx.font = display(22); ctx.fillStyle = PAL.cocoa; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('Trophy shelf', x + 18, y + 22);
  const cups = tr.filter(r => r.place === 1).length;
  text(ctx, tr.length ? `${cups} cup${cups === 1 ? '' : 's'} · ${tr.length - cups} rosette${tr.length - cups === 1 ? '' : 's'}  ›` : 'Win a top-3 place to fill it!', x + w - 18, y + 22, { maxWidth: w - 190, size: 15, color: PAL.cocoa, align: 'right' });
  // plank
  const sy = y + h - 22;
  ctx.fillStyle = '#9b6234'; roundRect(ctx, x + 10, sy, w - 20, 12, 5); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  ctx.fillStyle = '#7a4a2b'; ctx.fillRect(x + 30, sy + 12, 10, 8); ctx.fillRect(x + w - 40, sy + 12, 10, 8);
  if (!tr.length) {
    ctx.save(); ctx.globalAlpha = 0.18; drawTrophy(ctx, x + w * (h < 90 ? 0.38 : 0.5), sy, h < 90 ? 0.6 : 0.75, 1, 0); ctx.restore();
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
// 3D: the venue's establishing view fills the top; on tall screens the stage gets a little more room
// (3D: the info panel below shrinks to its content, the stage takes the spare room; S.introSpare is measured by drawIntro)
function introAy() { return view('intro') ? introLayout().gy + 6 : 400; }
function introLayout() {
  const ay = 400 + (has3D() ? clamp((H - 960) * 0.3, 0, 70) + clamp(S.introSpare || 0, 0, 160) : 0), room = ay - 12 - 276;
  // your dog is the star: big on the right (its head may rise beside the narrow speech bubble, under the subtitle)
  void room;
  return { gy: ay - 6, ax: 108, dx: 412, headTop: 268, dogPx: clamp(ay - 6 - 245, 150, H * 0.31), top: 150 };
}
function drawIntro(ctx) {
  const C = CONTESTS[S.type], dog = selDog(), t = game.time, now = game.now();
  const v3 = view('intro');
  if (v3) {
    v3.layout(introLayout());
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, C.color); g.addColorStop(1, '#fdf0dc');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // sunburst
    ctx.save(); ctx.translate(W / 2, 250); ctx.rotate(t * 0.1); ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (let i = 0; i < 14; i++) { ctx.rotate(Math.PI / 7); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-40, -600); ctx.lineTo(40, -600); ctx.closePath(); ctx.fill(); }
    ctx.restore();
    drawBunting(ctx, -10, W + 10, 4, 14, t);
  }
  const k = Math.min(1, S.t * 3);
  ctx.save(); ctx.translate(W / 2, 92); ctx.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k);
  ctx.font = display(46); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 9; ctx.strokeStyle = '#fff'; ctx.lineJoin = 'round';
  ctx.strokeText(C.name, 0, 0); ctx.fillStyle = C.dark; ctx.fillText(C.name, 0, 0);
  ctx.restore();
  text(ctx, `${C.venue}  ·  ${C.classes[S.cls]} (${CLASS_SHORT[S.cls]})`, W / 2, 140, { size: 18, maxWidth: W - 30, color: PAL.cocoa, stroke: v3 ? { color: 'rgba(255,248,236,0.9)', width: 5 } : undefined });
  // announcer + dog
  const ay = introAy();
  if (!v3) {
    drawPerson(ctx, 110, ay, { s: 1.15, look: C.announcer.look, t, arm: -2.4 + Math.sin(t * 4) * 0.2, arm2: 0.3, mouth: Math.sin(t * 9) > 0 ? 'open' : 'smile' });
    drawDog(ctx, dog, { x: 380, y: ay, scale: 0.8, facing: -1, pose: 'sit', t, now, expression: 'excited', tailWag: 1, lookAt: { x: 110, y: ay - 120 } });
  }
  const lines = [
    `Welcome, everyone! Next up: ${dog.name}!`,
    `${C.tagline}`,
  ];
  // (3D: a narrower bubble on the announcer's side, so your dog's head shows beside it)
  if (v3) speechBubbleWrap(ctx, 18, 168, 318, lines[Math.floor(S.t / 2.6) % 2], `${C.announcer.name} · announcer`, v3.announcerHeadPx(), 19);
  else speechBubbleWrap(ctx, 40, 168, W - 80, lines[Math.floor(S.t / 2.6) % 2], `${C.announcer.name} · announcer`, null);
  // rules + field
  const py = ay + 24, ph = H - py - 120;
  panel(ctx, 20, py, W - 40, ph, { fill: PAL.cream });
  const rulesH = wrapText(ctx, C.rules, 40, py + 18, W - 80, { size: 17, color: PAL.cocoa, lineH: 1.3 });
  let fy = py + 18 + rulesH + 34;
  if (S.type === 'obedience') {
    ctx.font = display(20); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('Tricks this class may call', 40, fy - 6);
    const ids = classTricks(S.cls);
    trickChips(ctx, dog, ids, 34, fy + 12, W - 68, 3);
    fy += 30 + Math.ceil(ids.length / 3) * 44;
    text(ctx, S.cls >= 2 ? 'Plus "Stay" holds, trick chains and a freestyle finale' : 'Ends with a freestyle finale: show off any known trick!', 40, fy - 6, { size: 15, color: PAL.terracotta, align: 'left', maxWidth: W - 80 }); fy += 26;
  }
  ctx.font = display(22); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText("Today's field", 40, fy);
  text(ctx, C.judge.name, W - 40, fy, { size: 14, color: PAL.cocoa, align: 'right' });
  const rowH = Math.max(24, Math.min(30, (py + ph - (S.practice ? 6 : 40) - fy - 26) / (S.field.length + 1)));
  let yy = fy + 26;
  let full = false, cut = 0;
  const bottom = py + ph - (S.practice ? 6 : 40);
  [{ dog: dog.name, owner: 'You', you: true }, ...S.field].forEach((f, i, arr) => {
    if (full) return;
    // the rival's quote needs room for the rest of the field too; on short screens it collapses to one row
    const qh = f.sig ? measureWrap(ctx, `“${f.line}”`, W - 100, 13, 1.2, 700) + 8 : 0;
    const quote = f.sig && yy + rowH + qh + Math.min(2, arr.length - i - 1) * rowH <= bottom;
    const hh = quote ? rowH + qh : rowH;
    if (yy + hh / 2 > bottom) { full = true; cut = arr.length - i; return; }
    const cy = yy + (f.sig ? 0 : 0);
    if (f.you) { ctx.fillStyle = 'rgba(255,217,122,0.55)'; roundRect(ctx, 32, cy - rowH / 2 + 2, W - 64, rowH - 2, 10); ctx.fill(); }
    if (f.sig) { panel(ctx, 32, cy - rowH / 2 + 1, W - 64, hh - 2, { fill: '#fff', r: 12, shadow: false, border: CONTESTS[S.type].dark }); }
    if (f.sig) star(ctx, 52, cy, 11, PAL.butter); else icon(ctx, 'paw', 52, cy, 18, f.you ? PAL.terracotta : PAL.cocoa);
    text(ctx, f.dog, 72, cy, { size: 17, align: 'left' });
    if (f.sig) text(ctx, 'RIVAL TO WATCH', 80 + Math.min(150, (ctx.font = font(17), ctx.measureText(f.dog).width)), cy, { size: 11, color: PAL.terracotta, align: 'left' });
    text(ctx, f.you ? 'with you' : `with ${f.owner}`, W - 44, cy, { size: 15, color: PAL.cocoa, align: 'right', weight: 700 });
    if (quote) wrapText(ctx, `“${f.line}”`, 50, cy + 14, W - 100, { size: 13, color: PAL.cocoa, lineH: 1.2 });
    yy += hh;
  });
  // (3D) spare room under the field list: measured once per intro, the stage above grows into it next frame
  if (v3 && S.introSpare == null) S.introSpare = cut ? 0 : Math.max(0, Math.floor(bottom - yy - 8));
  if (cut) { ctx.font = display(22); text(ctx, `+${cut} more`, 52 + ctx.measureText("Today's field").width, fy + 1, { size: 14, color: PAL.cocoa, align: 'left' }); }
  if (!S.practice) {
    const cur = dogClass(st(), dog, S.type);
    const pr = classProgress(st(), dog, S.type), ly = py + ph - 24;
    if (ly > yy - 6) {
      if (cur < 4 && S.cls === cur) {
        text(ctx, `Podiums in this class: ${pr} of ${PROMOTE_PODIUMS} to move up`, 40, ly, { size: 15, color: PAL.cocoa, align: 'left', maxWidth: W - 180 });
        for (let k = 0; k < PROMOTE_PODIUMS; k++) star(ctx, W - 100 + k * 24, ly, 10, k < pr ? PAL.butter : 'rgba(90,61,49,0.18)');
      } else if (cur >= 4) text(ctx, 'Top class: win the crown!', 40, ly, { size: 15, color: PAL.terracotta, align: 'left' });
    }
  }
  // prizes line
  text(ctx, `1st prize: ${PRIZE_MONEY[S.cls]} coins + ${PRIZE_PAW[S.cls]} paw points`, W / 2, H - 100, { size: 16, color: PAL.cocoa });
  ui.button(ctx, { id: 'contest_back', x: 24, y: H - 82, w: 150, h: 62, label: 'Back', style: 'secondary', onTap: () => { S.mode = 'hub'; } });
  ui.button(ctx, { id: 'contest_start', x: 190, y: H - 82, w: W - 214, h: 62, label: "Let's go!", onTap: startEvent });
}

function speechBubbleWrap(ctx, x, y, w, str, who, toward = null, size = 21) {
  ctx.font = font(size); const two = ctx.measureText(str).width * 0.8 > w - 30, bh = two ? 84 + tpx(size) : 84; // (large text: two lines)
  panel(ctx, x, y, w, bh, { fill: '#fff', r: 24 });
  ctx.fillStyle = '#fff'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  // tail: toward the speaker's head when we know where it is (3D), else the classic spot
  const tx = toward ? clamp(toward.x - x - 20, 40, w - 80) : 60, tip = toward ? { x: x + clamp(toward.x - x, 30, w - 30), y: Math.min(y + bh + 28, Math.max(y + bh + 12, toward.y - 30)) } : { x: x + 70, y: y + bh + 22 };
  ctx.beginPath(); ctx.moveTo(x + tx, y + bh - 2); ctx.lineTo(tip.x, tip.y); ctx.lineTo(x + tx + 34, y + bh - 2); ctx.fill(); ctx.stroke();
  ctx.fillRect(x + tx + 2, y + bh - 6, 30, 5);
  text(ctx, str, x + w / 2, y + (bh - 20) / 2, { size, maxWidth: w - 30, oneLine: !two });
  text(ctx, who, x + w / 2, y + bh - 22, { size: 14, color: PAL.cocoa, weight: 700, maxWidth: w - 30, oneLine: true });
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

// Results layout, bottom up: buttons, prizes, leaderboard, rival quote, banner, podium (shared with the 3D podium).
function resultsGeom(sm = S.summary) {
  const rows = sm.entrants.length, rowH = H < 1000 ? 27 : 32;
  const prog = sm.progressGained && !sm.promoted;
  const by = H - 84, ph = prog ? 112 : 88, prizeY = by - ph - 16;
  const boardY = prizeY - 14 - (rows * rowH + 18);
  const rv = sm.rival, quoteH = rv ? 52 : 0;
  const quoteY = boardY - 8 - quoteH;
  const bannerY = boardY - 74 - (rv ? quoteH + 4 : 0);
  return { rows, rowH, prog, by, ph, prizeY, boardY, quoteH, quoteY, bannerY, baseY: bannerY - 10 };
}
// (3D) room kept above the podium for the big place ribbon, when the screen is tall enough
function ribbonRoom() { return clamp((resultsGeom().baseY - 112 - 290) * 0.55, 0, 128); }
function resultsLayout() { return { baseY: resultsGeom().baseY + 6, top: 112 + ribbonRoom() }; }
function drawResults(ctx) {
  const sm = S.summary, C = CONTESTS[sm.type], t = game.time, T = S.t, now = game.now();
  const pod = view('results');
  if (!pod) {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, C.color); g.addColorStop(0.55, '#fdf0dc'); g.addColorStop(1, '#f7d9bb');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(W / 2, 300); ctx.rotate(t * 0.12); ctx.fillStyle = 'rgba(255,255,255,0.2)';
    for (let i = 0; i < 16; i++) { ctx.rotate(Math.PI / 8); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-36, -560); ctx.lineTo(36, -560); ctx.closePath(); ctx.fill(); }
    ctx.restore();
    drawBunting(ctx, -10, W + 10, 4, 14, t);
  }
  ctx.font = display(40); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 8; ctx.strokeStyle = '#fff'; ctx.lineJoin = 'round';
  ctx.strokeText('Results', W / 2, 62); ctx.fillStyle = C.dark; ctx.fillText('Results', W / 2, 62);
  text(ctx, `${C.name} · ${C.classes[sm.cls]}`, W / 2, 100, { size: 18, color: PAL.cocoa, stroke: pod ? { color: 'rgba(255,248,236,0.92)', width: 5 } : undefined });

  // layout from the bottom up: buttons, prizes, leaderboard, banner, podium
  const compact = H < 1000;
  const rows = sm.entrants.length, rowH = compact ? 27 : 32;
  const prog = sm.progressGained && !sm.promoted;
  const by = H - 84, ph = prog ? 112 : 88, prizeY = by - ph - 16;
  const boardY = prizeY - 14 - (rows * rowH + 18);
  const rv = sm.rival, quoteH = rv ? 52 : 0;
  const quoteY = boardY - 8 - quoteH;
  const bannerY = boardY - 74 - (rv ? quoteH + 4 : 0);
  const baseY = bannerY - 10;
  const crowdY = baseY + 8;
  const ps = Math.max(0.8, Math.min(1.5, (baseY - 200) / 300));
  const sc = 0.42 * ps + 0.08;
  // showcase prize art floating above the podium (3D: the podium view floats your prize itself)
  const room = baseY - 150 * ps - sc * 220 - 130;
  if (!pod && room > 120 && T > 1.8) {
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
  if (pod) { podiumOverlays(ctx, pod, sm, T, t); placeRibbon(ctx, sm, T, t, pod.contentTop()); }
  else drawCrowd(ctx, -10, W + 10, crowdY + 40, t, T > 1.8 && sm.place <= 3 ? 1 : 0.2, 11);
  const order = pod ? [] : [1, 0, 2]; // 2nd, 1st, 3rd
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
  // signature rival's reaction
  if (rv && T > 2.0) {
    const k = easeOut(Math.min(1, (T - 2.0) * 4));
    const line = rivalLine(rv, sm.rivalPlace, sm.place);
    ctx.save(); ctx.globalAlpha = k;
    panel(ctx, 20, quoteY, W - 40, quoteH, { fill: '#fff', r: 18, shadow: false, border: C.dark });
    star(ctx, 44, quoteY + quoteH / 2, 12, PAL.butter);
    text(ctx, `${rv.owner} & ${rv.dog} (${ordinal(sm.rivalPlace)})`, 64, quoteY + 16, { size: 14, color: C.dark, align: 'left', maxWidth: W - 110 });
    text(ctx, `“${line}”`, 64, quoteY + 36, { size: 15, color: PAL.ink, align: 'left', maxWidth: W - 110, weight: 700 });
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
    if (e.sig) star(ctx, 84, ry - 9, 6, PAL.butter);
    // a tie says how it was settled where the owner's name goes (a second line would run into the next row)
    text(ctx, e.tieNote || (e.tie ? 'lost the tie' : e.you ? 'you' : e.owner), 250, ry, { size: 14, align: 'left', color: e.tieNote ? PAL.terracotta : PAL.cocoa, weight: 700, maxWidth: e.tieNote ? 172 : 110, oneLine: !!e.tieNote });
    text(ctx, e.result.label, W - 40, ry, { size: 16, align: 'right' });
  });
  y = prizeY;
  // prizes
  panel(ctx, 20, y, W - 40, ph, { fill: '#fff', r: 18 });
  icon(ctx, 'coin', 50, y + 28, 28); text(ctx, `+${Math.round(S.shown.money)}`, 72, y + 29, { size: 24, align: 'left' });
  icon(ctx, 'paw', 190, y + 28, 26); text(ctx, `+${Math.round(S.shown.paw)}`, 210, y + 29, { size: 24, align: 'left' });
  let note = '';
  const top = sm.cls === 4;
  if (sm.promoted) note = isPuppy(selDog(), now) ? `Promoted! ${C.classes[sm.newClass]} opens once grown` : sm.newClass === 4 ? `Into the Championship: ${C.classes[4]}!` : `Promoted to ${C.classes[sm.newClass]}!`;
  else if (sm.progressGained) note = `Podium ${sm.progress} of ${sm.need} toward ${C.classes[Math.min(4, sm.cls + 1)]}`;
  else if (top && sm.place === 1) note = 'Champion! Defend the crown tomorrow';
  else if (top && sm.place <= 3) note = 'Championship podium! Win it next time';
  else if (sm.heldBack) note = 'Next class opens once grown up';
  else if (sm.demoted) note = `Back to ${C.classes[sm.newClass]} to regroup`;
  else if (sm.warning) note = 'Tough day. One more and you drop a class';
  else if (top) note = sm.type === 'obedience' ? 'Polish tricks in Training to reach the podium' : 'Practise to build skill, then challenge again';
  else if (sm.place <= 3) note = 'Great run!';
  else note = sm.type === 'obedience' ? `${PROMOTE_PODIUMS} podiums move up. Train tricks to score higher` : `${PROMOTE_PODIUMS} podiums move up. Practice builds skill!`;
  if (T > 3.4 || !sm.promoted) {
    const promoK = sm.promoted ? easeOut(Math.min(1, (T - 3.4) * 3)) : 1;
    if (prog) { // promotion progress row: one star per podium in this class
      for (let k = 0; k < sm.need; k++) {
        const pop = Math.max(0, Math.min(1, (T - 3.0 - k * 0.15) * 4)), on = k < sm.progress;
        star(ctx, W - 50 - (sm.need - 1 - k) * 30, y + 29, (on ? 13 : 11) * (on ? 0.6 + 0.4 * pop : 1), on ? PAL.butter : 'rgba(90,61,49,0.18)');
        if (on) { ctx.lineWidth = 1.5; ctx.strokeStyle = '#b8862b'; ctx.stroke(); }
      }
    }
    ctx.save(); ctx.translate(prog ? W / 2 : W - 40, y + (prog ? 58 : 29)); ctx.scale(promoK, promoK);
    text(ctx, note, 0, 0, { size: sm.promoted ? 18 : 15, color: sm.promoted ? PAL.good : sm.demoted || sm.warning ? PAL.coral : PAL.cocoa, align: prog ? 'center' : 'right', maxWidth: prog ? W - 80 : 205 });
    ctx.restore();
  }
  if (sm.gain && sm.gain.gain > 0) {
    const g = sm.gain; S.skillShown = Math.min(g.after, S.skillShown + 0.016 * 6 * Math.max(1, g.gain));
    const lbl = `${g.type === 'disc' ? 'Disc' : 'Agility'} skill`;
    text(ctx, lbl, 40, y + ph - 22, { size: 13, color: CONTESTS[g.type].dark, align: 'left' });
    const bx = 128, bw = 200;
    ctx.fillStyle = 'rgba(90,61,49,0.13)'; roundRect(ctx, bx, y + ph - 28, bw, 12, 6); ctx.fill();
    ctx.fillStyle = CONTESTS[g.type].color; roundRect(ctx, bx, y + ph - 28, Math.max(12, bw * S.skillShown / 100), 12, 6); ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = CONTESTS[g.type].dark; roundRect(ctx, bx, y + ph - 28, bw, 12, 6); ctx.stroke();
    text(ctx, `${Math.round(S.skillShown)} (+${g.gain.toFixed(1)})`, W - 40, y + ph - 22, { size: 13, color: PAL.good, align: 'right' });
  } else if (sm.detail) text(ctx, sm.detail, W / 2, y + ph - 22, { size: 13, color: PAL.cocoa, weight: 700, maxWidth: W - 70 });
  // buttons
  const left = entriesLeft(st(), now, selDog());
  ui.button(ctx, { id: 'results_done', x: 24, y: by, w: left ? 240 : W - 48, h: 60, label: 'Back to grounds', style: left ? 'secondary' : 'primary', onTap: toHub });
  if (left) ui.button(ctx, { id: 'results_again', x: 278, y: by, w: W - 302, h: 60, label: `Enter again (${left})`, size: 20, onTap: () => { toHub(); tryEnter(sm.type); } });
}

// ---------------- Practice summary ----------------
function practiceUpdate(dt) {
  const sm = S.summary; if (!sm) return;
  if (S.t > 0.6 && !S.cheered.p) { S.cheered = { p: true }; audio.play(sm.gain.gain > 0 ? 'sparkle' : 'pop'); S.fx.burst(W / 2, 470, 'star', 14); }
  if (S.t > 0.6) S.skillShown = Math.min(sm.gain.after, S.skillShown + dt * Math.max(2, sm.gain.gain * 1.5));
}
function practiceLayout() { const py = Math.max(400, H * 0.47); return { gy: py - 22, dogPx: Math.min(250, py - 190), top: 130 }; }
function drawPractice(ctx) {
  const sm = S.summary, C = CONTESTS[sm.type], dog = selDog(), t = game.time, now = game.now();
  const v3 = view('practice');
  if (v3) {
    v3.layout(practiceLayout());
    const g = ctx.createLinearGradient(0, 0, 0, 150); g.addColorStop(0, 'rgba(255,248,236,0.75)'); g.addColorStop(1, 'rgba(255,248,236,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 150);
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, C.color); g.addColorStop(1, '#fdf0dc');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    drawBunting(ctx, -10, W + 10, 4, 14, t);
  }
  ctx.font = display(40); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 8; ctx.strokeStyle = '#fff'; ctx.lineJoin = 'round';
  ctx.strokeText('Practice done!', W / 2, 70); ctx.fillStyle = C.dark; ctx.fillText('Practice done!', W / 2, 70);
  text(ctx, `${C.name} · ${C.classes[sm.cls]} course`, W / 2, 110, { size: 18, color: PAL.cocoa });
  const py = Math.max(400, H * 0.47), ph = 330;
  if (!v3) {
    const glow = ctx.createRadialGradient(W / 2, py - 90, 10, W / 2, py - 90, 190); glow.addColorStop(0, 'rgba(255,255,255,0.7)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(W / 2, py - 90, 190, 0, 7); ctx.fill();
    drawDog(ctx, dog, { x: W / 2, y: py - 22, scale: Math.min(1.4, (py - 150) / 220), facing: 1, pose: S.t < 1.5 ? 'jump' : 'sit', t, now, expression: 'excited', tailWag: 1 });
  }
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
    text(ctx, `+${gn.gain.toFixed(1)} skill`, W / 2, by + 52, { size: 24, color: PAL.good });
    const fl = practiceFullLeft(dog, sm.type, now);
    text(ctx, gn.tapered ? `${dog.name} is getting tired of drills: gains are small until tomorrow.` : fl ? `${fl} more full-value practice${fl === 1 ? '' : 's'} today. Contests teach the most!` : 'That was the last full-value practice today.',
      W / 2, by + 92, { size: 14, color: gn.tapered ? PAL.coral : PAL.cocoa, maxWidth: W - 90 });
    ctx.strokeStyle = 'rgba(90,61,49,0.2)'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.moveTo(60, by + 118); ctx.lineTo(W - 60, by + 118); ctx.stroke(); ctx.setLineDash([]);
    const perks = sm.type === 'disc' ? ['Faster sprint to the disc', 'Higher, surer leaps', 'Quicker off the mark'] : ['Faster around the course', 'Wider timing window', 'Bigger Championship chances'];
    perks.forEach((p, i) => { icon(ctx, 'star', 76, by + 142 + i * 26, 16); text(ctx, p, 94, by + 142 + i * 26, { size: 15, align: 'left', color: PAL.cocoa }); });
  } else {
    const tr = sm.gain.tricks || [];
    text(ctx, tr.length ? 'Rehearsing sharpened:' : 'No trick gains this time.', W / 2, py + 112, { size: 18, color: C.dark });
    text(ctx, tr.length ? tr.map(r => `${TRICKS[r.id].name} +${r.gain}`).join('  ·  ') : 'Train tricks at home to score higher at shows.', W / 2, py + 146, { size: 16, color: PAL.good, maxWidth: W - 90 });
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
  ctx.fillStyle = PAL.cream; ctx.beginPath(); ctx.arc(0, -8, 13, 0, 7); ctx.fill(); ctx.stroke();
  icon(ctx, 'heart', 0, -7, 15, PAL.coral);
  ctx.restore();
}

function easeOut(u) { return 1 - Math.pow(1 - u, 3); }

// Name plates, place badges and the YOU marker on the 3D podium (projected from the blocks and dogs).
function podiumOverlays(ctx, pod, sm, T, t) {
  for (let rank = 0; rank < 3; rank++) {
    const e = sm.entrants[rank], b = e && pod.block(rank);
    if (!b || !b.visible) continue;
    const bw = b.x1 - b.x0, fh = b.bottom - b.top;
    ctx.fillStyle = PLACE_FILL[rank]; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(b.x0 + 6, b.top + 4, 17, 0, 7); ctx.fill(); ctx.stroke();
    text(ctx, String(rank + 1), b.x0 + 6, b.top + 5, { size: 18, color: PAL.cocoa });
    if (fh > 30) {
      // name, then the score on a cream pill right under it (readable on every block colour)
      const ny = b.top + Math.min(26, Math.max(16, fh * 0.26));
      text(ctx, e.dog, b.x, ny, { size: 18, maxWidth: bw - 16, stroke: { color: 'rgba(255,255,255,0.75)', width: 4 } });
      const sy = Math.min(b.bottom - 14, ny + 25);
      ctx.font = font(15); const pw = Math.min(bw - 12, ctx.measureText(e.result.label).width + 18);
      ctx.fillStyle = 'rgba(255,250,240,0.92)'; ctx.strokeStyle = 'rgba(90,61,49,0.45)'; ctx.lineWidth = 1.5;
      roundRect(ctx, b.x - pw / 2, sy - 11, pw, 22, 11); ctx.fill(); ctx.stroke();
      text(ctx, e.result.label, b.x, sy + 1, { size: 15, color: PAL.ink, maxWidth: pw - 10 });
    }
  }
  const y = pod.youTop();
  if (y && T > 1.4) {
    const hop = Math.sin(t * 3) * 2, yy = y.y - 26 + hop;
    ctx.fillStyle = PAL.terracotta; ctx.beginPath(); ctx.moveTo(y.x - 12, yy + 12); ctx.lineTo(y.x + 12, yy + 12); ctx.lineTo(y.x, yy + 28); ctx.fill();
    text(ctx, 'YOU', y.x, yy, { size: 16, color: PAL.terracotta, stroke: { color: '#fff', width: 5 } });
  }
}
// The big place ribbon over the 3D podium (as on the 2D podium): your place, popping in when the placings land.
function placeRibbon(ctx, sm, T, t, ctop) {
  if (T < 1.8) return;
  // in the free band between the subtitle and the podium group (centred in it when the podium frames narrow)
  const free = Math.max(ribbonRoom(), (ctop || 0) - 112 - 6), k = easeOut(Math.min(1, (T - 1.8) * 3));
  const big = free >= 70, s0 = big ? Math.min(1.9, (free - 8) / 73) : 0.95, s = s0 * (0.5 + 0.5 * k);
  const x = big ? W / 2 : 64, y = big ? 112 + free / 2 - 5 * s0 + Math.sin(t * 2) * 2 : 66;
  ctx.save(); ctx.globalAlpha = k;
  const glow = ctx.createRadialGradient(x, y, 6, x, y, 70 * s); glow.addColorStop(0, 'rgba(255,240,180,0.75)'); glow.addColorStop(1, 'rgba(255,240,180,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, 70 * s, 0, 7); ctx.fill();
  if (sm.place <= 3) {
    drawRosette(ctx, x, y, s, sm.place, t);
  } else participationRibbon(ctx, x, y + 6 * s, s * 1.05, t);
  ctx.restore();
}
void font; void makeRng; void ui;
