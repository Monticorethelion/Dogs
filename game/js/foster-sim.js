// Fostering + growth simulation hooks (owned by the fostering piece).
// Registers a function in simHooks (state.js) that runs on every real-time tick:
// care tracking, readiness + family applicants, growth milestones ("Grew up!" cards),
// new foster offers, letters from alumni. Pending cards pop up as dialogs on main scenes.
import { simHooks, stageOf } from './state.js';
import { STAGES } from './config.js';
import { game } from './game.js';
import { ui, PAL, text, wrapText } from './ui.js';
import { ensureFoster, ensureDog, careNow, readiness, pickApplicants, makeOffer, nextOfferDelay, addMail, deliverLetters, DAY, findDog, pruneMail } from './foster/logic.js';
import { audio } from './audio.js';
import { drawGrewUp, Particles, CONFETTI } from './foster/art.js';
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

export function fosterTick(state, now, dtH) {
  const f = ensureFoster(state);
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
        addMail(state, { at: now, kind: 'growth', dogId: dog.id, from, to: st, title: `${dog.name} grew up!`, from: RESCUE.coordinatorFull,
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
        addMail(state, { at: now, kind: 'notice', dogId: dog.id, action: 'meet', title: `Families want to meet ${dog.name}!`,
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
  maybeShowCard(state);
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
