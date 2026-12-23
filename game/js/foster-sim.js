// Fostering + growth simulation hooks (owned by the fostering piece).
// Registers a function in simHooks (state.js) that runs on every real-time tick:
// care tracking, readiness + family applicants, growth milestones ("Grew up!" cards),
// new foster offers, letters from alumni. Pending cards pop up as dialogs on main scenes.
import { simHooks, stageOf } from './state.js';
import { STAGES, DECAY_PER_HOUR } from './config.js';
import { game } from './game.js';
import { ui, PAL, text, wrapText } from './ui.js';
import { ensureFoster, ensureDog, careNow, readiness, pickApplicants, makeOffer, nextOfferDelay, addMail, deliverLetters, DAY, findDog, pruneMail } from './foster/logic.js';
import { audio } from './audio.js';
import { drawGrewUp, Particles, CONFETTI, drawDogFit, sceneBg } from './foster/art.js';
import { drawCoordinator } from './foster/people.js';
import { panel, roundRect, icon } from './ui.js';
import { RESCUE } from './data/names.js';

const stageIndex = id => STAGES.findIndex(s => s.id === id);

// ---- gentle notices: queued one at a time (never stacked), deduped by key ----
// Letters merge into one notice ("3 letters from Pickle, Hazel & Rufus").
const notices = [];
const canToast = () => game.ui && game.sceneName && game.sceneName !== 'title' && game.sceneName !== 'intro';
export function notify(key, msg, ic = 'heart', names = null) {
  const q = notices.find(n => n.key === key);
  if (q) { if (names) { for (const n of names) if (!q.names.includes(n)) q.names.push(n); q.count += names.length; } else q.msg = msg; return; }
  notices.push({ key, msg, ic, names: names ? [...new Set(names)] : null, count: names ? names.length : 1 });
}
function noticeText(n) {
  if (!n.names) return n.msg;
  const nm = n.names.length > 2 ? n.names.slice(0, 2).join(', ') + ' & more' : n.names.join(' & ');
  return n.count > 1 ? `${n.count} letters from ${nm}!` : `A letter from ${nm}!`;
}
function drainNotices() {
  if (!notices.length || !canToast()) return;
  if (ui.toasts.length || ui.dialogStack.length || (game.scene && game.scene.busy)) return;
  const n = notices.shift();
  ui.toast(noticeText(n), { icon: n.ic });
  if (n.key === 'letters') audio.play('mail');
}
if (typeof window !== 'undefined') setInterval(drainNotices, 500);

// ---- "Biscuit missed you" card: after a long absence, once, on the next main scene ----
// Each tick keeps a snapshot of the needs; a long gap is replayed against it to work out how many hours
// each dog spent with an empty bowl (hours below 15 = hungry/thirsty).
export const AWAY_HOURS = 8;
function trackAbsence(state, now, dtH) {
  const f = state.foster; f.needSnap ??= {};
  if (dtH >= AWAY_HOURS && state.flags.introDone) {
    const rows = [];
    for (const d of state.dogs) {
      const snap = f.needSnap[d.id]; if (!snap) continue;
      const below = k => { const r = DECAY_PER_HOUR[k]; if (!(r > 0)) return 0; return Math.max(0, Math.min(dtH, dtH - Math.max(0, ((snap[k] ?? 80) - 15) / r))); };
      const row = { id: d.id, name: d.name, hungry: below('hunger'), thirsty: below('thirst'), dirty: d.needs.clean < 25, noFood: d.needs.hunger < 25, noWater: d.needs.thirst < 25, bored: d.needs.fun < 20,
        bondLost: Math.max(0, Math.round((snap.bond ?? d.bond) - d.bond)) };
      if (row.hungry >= 2 || row.thirsty >= 2 || row.bondLost >= 2) rows.push(row);
    }
    if (rows.length) state.flags.missedCard = { at: now, awayH: dtH, rows };
  }
  const keep = {};
  for (const d of state.dogs) keep[d.id] = { hunger: d.needs.hunger, thirst: d.needs.thirst, clean: d.needs.clean, fun: d.needs.fun, bond: d.bond };
  f.needSnap = keep;
}
const span = h => h < 1.5 ? 'an hour' : h < 24 ? `${Math.round(h)} hours` : `${Math.round(h / 24)} day${Math.round(h / 24) === 1 ? '' : 's'}`;
export function missedLine(r) {
  const parts = [];
  if (r.hungry >= 2) parts.push(`${span(r.hungry)} hungry`);
  if (r.thirsty >= 2) parts.push(`${span(r.thirsty)} thirsty`);
  if (!r.hungry || r.hungry < 2) { if (r.noFood) parts.push('hungry'); }
  if (!r.thirsty || r.thirsty < 2) { if (r.noWater) parts.push('thirsty'); }
  if (!parts.length && r.dirty) parts.push('muddy and itchy');
  if (!parts.length) parts.push('lonely');
  return parts.join(', ');
}
function maybeShowMissed(state) {
  const mc = state.flags.missedCard;
  if (!mc || !game.ui || !CARD_SCENES.has(game.sceneName)) return false;
  if (ui.dialogStack.length || (game.scene && game.scene.busy)) return false;
  delete state.flags.missedCard; game.save();
  const rows = mc.rows.filter(r => state.dogs.some(d => d.id === r.id)).slice(0, 3);
  if (!rows.length) return false;
  const first = state.dogs.find(d => d.id === rows[0].id);
  audio.play('whine', { vol: 0.6 });
  const tips = [
    'Fill the food and water bowls first, before anything else.',
    'Then sit with them: slow, gentle strokes rebuild trust.',
    'Popping in every few days keeps bowls full and hearts happy.',
  ];
  ui.dialog({
    w: 500, h: 92 + 170 + 14 + rows.length * 46 + 6 + 168 + 118, title: '',
    draw(ctx, x, y, w, h) {
      const t = game.time;
      text(ctx, rows.length > 1 ? 'Your dogs missed you' : `${first.name} missed you`, x + w / 2, y + 42, { size: 30, color: PAL.terracotta, maxWidth: w - 40 });
      text(ctx, `You were away for ${span(mc.awayH)}`, x + w / 2, y + 74, { size: 15, color: PAL.cocoa, weight: 700 });
      // the dog waiting by an empty bowl, ears down
      const px = x + 24, py = y + 92, pw = w - 48, ph = 170;
      ctx.save(); ctx.beginPath(); roundRect(ctx, px, py, pw, ph, 16); ctx.clip();
      sceneBg(ctx, 'sofa', px, py, pw, ph / 0.78, t);
      ctx.fillStyle = 'rgba(70,80,120,0.18)'; ctx.fillRect(px, py, pw, ph);
      drawDogFit(ctx, first, px + pw * 0.28, py + 18, pw * 0.44, ph - 26, { now: game.now(), pose: 'lie', t, expression: 'sad', tailWag: 0.05, facing: 1, key: 'missed', fill: 0.95 });
      // empty bowl
      const bx = px + pw * 0.83, by = py + ph - 22;
      ctx.fillStyle = '#9fc5e8'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(bx - 34, by - 18); ctx.lineTo(bx + 34, by - 18); ctx.lineTo(bx + 26, by); ctx.lineTo(bx - 26, by); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e9eef3'; ctx.beginPath(); ctx.ellipse(bx, by - 18, 32, 6, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; roundRect(ctx, px, py, pw, ph, 16); ctx.stroke();
      // one line per dog
      rows.forEach((r, i) => {
        const yy = py + ph + 14 + i * 46;
        panel(ctx, px, yy, pw, 40, { fill: '#fff1ec', r: 14, shadow: false });
        icon(ctx, r.hungry >= 2 ? 'bowl' : r.thirsty >= 2 ? 'water' : 'heart', px + 24, yy + 20, 24);
        text(ctx, `${r.name}: ${missedLine(r)}`, px + 44, yy + 21, { size: 17, align: 'left', color: PAL.ink, maxWidth: pw - 60 });
      });
      // Mari's help
      const ty = py + ph + 14 + rows.length * 46 + 6;
      panel(ctx, px, ty, pw, 168, { fill: '#eef7ef', r: 16, shadow: false });
      ctx.save(); ctx.beginPath(); roundRect(ctx, px, ty, pw, 168, 16); ctx.clip();
      drawCoordinator(ctx, px + 52, ty + 196, 0.4, t, { talking: Math.sin(t * 0.8) > 0.2 });
      ctx.restore();
      text(ctx, 'Mari says:', px + 124, ty + 22, { size: 16, align: 'left', color: '#3f8f5f' });
      tips.forEach((tp, i) => wrapText(ctx, `${i + 1}. ${tp}`, px + 124, ty + 40 + i * 42, pw - 136, { size: 14, lineH: 1.2, color: PAL.ink, weight: 700 }));
    },
    buttons: [
      { id: 'missed_later', label: 'Later', style: 'secondary' },
      { id: 'missed_feed', label: `Go to ${rows.length > 1 ? 'them' : first.name}`, onTap: () => { state.activeDogId = first.id; game.save(); if (game.sceneName !== 'home') game.go('home'); } },
    ],
  });
  return true;
}

export function fosterTick(state, now, dtH) {
  const f = ensureFoster(state);
  trackAbsence(state, now, dtH);
  for (const dog of state.dogs) {
    ensureDog(dog, now);
    // care score: slow moving average of how well needs are met (tau ~ 10 h)
    const k = 1 - Math.exp(-dtH / 10);
    dog.careScore += (careNow(dog) - dog.careScore) * k;
    dog.stats && (dog.stats.daysCared = Math.floor((now - dog.arrivedAt) / DAY));
    // growth milestones
    const st = stageOf(dog, now).id;
    if (st !== dog.lastStageSeen) {
      if (stageIndex(st) > stageIndex(dog.lastStageSeen)) {
        const from = dog.lastStageSeen;
        f.pendingCards.push({ dogId: dog.id, from, to: st, at: now });
        const label = STAGES.find(s => s.id === st).label.toLowerCase();
        addMail(state, { at: now, kind: 'growth', dogId: dog.id, was: from, to: st, title: `${dog.name} grew up!`, from: RESCUE.coordinatorFull,
          body: `Look at that! ${dog.name} is ${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label} now. Bigger paws, new habits, same wonderful dog. Thank you for helping ${dog.name} grow.` });
      }
      dog.lastStageSeen = st;
    }
    // readiness for a forever home
    if (dog.status === 'foster') {
      const r = readiness(dog, now);
      if (r.ready && !dog.readyForHome) {
        dog.readyForHome = true;
        if (!dog.applicants.length) { dog.applicants = pickApplicants(state, dog, now); dog.applicantsAt = now; }
        // one letter per dog: a dog that was hungry for a while and is ready again needs no second one
        if (!state.mail.some(m => m.action === 'meet' && m.dogId === dog.id)) addMail(state, { at: now, kind: 'notice', dogId: dog.id, action: 'meet', title: `Families want to meet ${dog.name}!`,
          body: `${dog.name} is happy, settled and ready for a forever home. ${dog.applicants.length} families have applied. Visit the Foster centre to meet them, or keep ${dog.name} as long as you like. There is never any rush.` });
        notify('ready_' + dog.id, `${dog.name} is ready for a home!`, 'house');
      } else if (!r.ready) dog.readyForHome = false;
      // refresh one applicant every few days so waiting brings new faces
      if (dog.applicants.length && now - (dog.applicantsAt || now) > 3 * DAY) {
        const fresh = pickApplicants(state, dog, now, 3).find(a => !dog.applicants.some(b => b.family === a.family));
        if (fresh) { dog.applicants.shift(); dog.applicants.push(fresh); }
        dog.applicantsAt = now;
      }
    }
  }
  if (!state.flags.introDone) return;
  // offers expire after a few days (another foster stepped in)
  f.offers = f.offers.filter(o => !o.expiresAt || o.expiresAt > now);
  // new foster offers
  let guard = 0;
  while (now >= f.nextArrivalAt && guard++ < 2) {
    if (f.offers.length < 3) {
      const o = makeOffer(state, now);
      f.offers.push(o);
      addMail(state, { at: now, kind: 'offer', action: 'offers', title: `${o.name} needs a foster`, offerId: o.id,
        body: `${o.name} just arrived at ${RESCUE.name}. ${o.backstory} Could you make room for ${o.sex === 'girl' ? 'her' : 'him'}?` });
    }
    f.nextArrivalAt = Math.max(f.nextArrivalAt, now - DAY) + nextOfferDelay(state.fosterStars);
  }
  if (f.nextArrivalAt < now) f.nextArrivalAt = now + nextOfferDelay(state.fosterStars);
  // alumni letters
  const got = deliverLetters(state, now);
  if (got.length) notify('letters', '', 'heart', got.map(g => g.alum.dog.name));
  pruneMail(state);
  if (!maybeShowMissed(state)) maybeShowCard(state);
}

// ---- "Grew up!" cards: shown next time the player is on a main scene ----
const CARD_SCENES = new Set(['home', 'foster', 'walk', 'training', 'shop', 'contest']);
let cardFx = null;
export function maybeShowCard(state) {
  const f = state.foster;
  if (!f || !f.pendingCards.length || !game.ui || !CARD_SCENES.has(game.sceneName)) return false;
  if (ui.dialogStack.length || (game.scene && game.scene.busy)) return false;
  const card = f.pendingCards.shift();
  const dog = findDog(state, card.dogId);
  if (!dog) return false;
  audio.play('levelup');
  // (the confetti waits for the growth animation to finish)
  cardFx = new Particles(); let started = false, last = game.time, t0 = game.time, popped = false;
  ui.dialog({
    w: 500, h: 620, title: '',
    draw(ctx, x, y, w, h) {
      const t = game.time, dt = Math.min(0.05, t - last); last = t;
      if (!started) { started = true; t0 = t; }
      const el = t - t0;
      cardFx.update(dt);
      ctx.save(); ctx.beginPath(); ctx.rect(x + 3, y + 3, w - 6, h - 6); ctx.clip();
      const { toSt, ratio } = drawGrewUp(ctx, dog, card, x + 16, y + 76, w - 32, 370, t, game.now(), el);
      ctx.restore();
      if (el > 2.8 && !popped) { popped = true; audio.play('success'); cardFx.burst(x + w / 2, y + 160, 40, 'confetti', { colors: CONFETTI, speed: 420, spread: Math.PI * 1.6, size: 18, life: 2.2 }); }
      if (el > 2.9) {
        const a = Math.min(1, (el - 2.9) * 3);
        ctx.save(); ctx.globalAlpha = a; ctx.translate(x + w * 0.62, y + 98); ctx.rotate(-0.05);
        text(ctx, ratio >= 1.2 ? `${ratio.toFixed(1)}x taller!` : 'Bigger every day!', 0, 0, { size: 22, color: PAL.coral, stroke: { color: PAL.white, width: 6 } });
        ctx.restore();
      }
      const pop = 1 + Math.max(0, 0.25 - (t % 3) * 0.3);
      ctx.save(); ctx.translate(x + w / 2, y + 44); ctx.scale(pop, pop);
      text(ctx, 'Grew up!', 0, 0, { size: 40, color: PAL.terracotta, stroke: { color: PAL.white, width: 8 } });
      ctx.restore();
      text(ctx, `${dog.name} is ${/^[aeiou]/i.test(toSt.label) ? 'an' : 'a'} ${toSt.label.toLowerCase()} now!`, x + w / 2, y + 462, { size: 24 });
      const line = { young: 'Longer legs, bigger appetite, and ready to learn harder tricks.', adult: 'All grown up: calmer, steadier and full of love.', senior: 'A grey muzzle and a golden heart. Extra naps, please.' }[toSt.id] || 'So much bigger already!';
      wrapText(ctx, line, x + w / 2, y + 486, w - 60, { size: 18, align: 'center', color: PAL.cocoa });
      cardFx.draw(ctx);
    },
    buttons: [{ id: 'grewup_ok', label: 'Aww!', onTap: () => { audio.play('bark', { size: 0.5 }); game.save(); } }],
  });
  return true;
}

simHooks.push((state, now, dtH) => fosterTick(state, now, dtH));
