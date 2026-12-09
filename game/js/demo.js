// Demo states for screenshots and critics: open index.html?demo=<name>&scene=<scene>
// 'basic'  : intro done, three dogs (puppy, young dog, adult), some items and money.
// 'neglect': same dogs but hungry/thirsty/dirty.
// 'ready'  : basic, but Maple (shiba foster) is ready for a forever home with 3 families waiting.
//            scene=foster&... see the hub; game.go('foster',{view:'apply'}) shows applicants.
// 'alumni' : 2 dogs at home, 3 foster offers (one special-needs dog in glasses), 6 alumni (incl. senior Duke and Pip in a wheel cart) with letters + photos.
// 'away'   : basic, but you were away 3 days: a "Biscuit missed you" card with Mari's tips pops up on home/foster.
// 'growup' : Biscuit just turned into a young dog: a "Grew up!" card pops up on home/foster.
import { makeDog } from './state.js';
import { MS_PER_DOG_MONTH } from './config.js';
import { ensureFoster, ensureDog, pickApplicants, makeOffer, deliverLetters, addMail, DAY, HOUR, LETTER_DAYS } from './foster/logic.js';

// Alumni in forever homes (homed counter always matches the wall).
function addAlumni(state, now, list) {
  for (const a of list) {
    const homedAt = now - a.days * DAY;
    const dog = makeDog({ ...a.seed, bond: 80 }, homedAt);
    dog.tricks = a.tricks; dog.status = 'homed'; dog.arrivedAt = homedAt - 6 * DAY;
    if (a.need) dog.need = a.need;
    state.alumni.push({ dog, family: a.fam, homedAt, match: a.match, letters: [], letterIdx: 0, nextLetterAt: homedAt + LETTER_DAYS[0] * DAY });
  }
  state.foster.homed = state.alumni.length;
}
// Offers one at a time so names never repeat (each sees the ones before it).
// Seeded, so a demo shows the same offers (names, breeds, coats) on every reload.
function seeded(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function addOffers(state, now, kinds) {
  state.foster.offers = [];
  const rnd = seeded(20261204);
  kinds.forEach(([kind, h], i) => { const o = makeOffer(state, now - h * HOUR, rnd, kind); o.id = 'o_demo' + i; o.dogId = 'd_demo_offer' + i; state.foster.offers.push(o); });
}
const PAST = [
  { seed: { name: 'Pickle', breed: 'lab', sex: 'boy', ageMonths: 1.5, personality: { energy: 0.7, cuddly: 0.9, smart: 0.4, shy: 0.1 } }, fam: 'kimura', days: 40, match: 93, tricks: { sit: 80, shake: 70 } },
  { seed: { name: 'Hazel', breed: 'beagle', sex: 'girl', ageMonths: 20, personality: { energy: 0.6, cuddly: 0.7, smart: 0.5, shy: 0.3 } }, fam: 'garcia', days: 23, match: 76, tricks: { sit: 100 } },
  { seed: { name: 'Rufus', breed: 'collie', sex: 'boy', ageMonths: 30, personality: { energy: 0.9, cuddly: 0.5, smart: 0.9, shy: 0.2 } }, fam: 'mcbride', days: 4, match: 95, tricks: { sit: 100, spin: 90, jump: 60 } },
];

// Needs snapshot for the "missed you" card (foster-sim.js), so {"hours":N} right after load works.
function snapNeeds(state) {
  state.foster.needSnap = {};
  for (const d of state.dogs) state.foster.needSnap[d.id] = { hunger: d.needs.hunger, thirst: d.needs.thirst, clean: d.needs.clean, fun: d.needs.fun, bond: d.bond };
}
export function applyDemo(state, name, now) {
  applyDemoInner(state, name, now);
  snapNeeds(state);
  // 'away': you left three days ago with full bowls; the next sim tick replays the gap and the card pops up
  if (name === 'away') state.lastSim = now - 72 * HOUR;
}
function applyDemoInner(state, name, now) {
  state.flags.introDone = true;
  state.playerName ||= 'Sam';
  state.money = 1200; state.pawPoints = 140;
  Object.assign(state.inventory, { kibble: 8, premium_food: 2, shampoo: 4, ball: 1, disc: 1, rope: 1, treat: 10 });
  state.dogs = [
    makeDog({ name: 'Biscuit', sex: 'boy', breed: 'corgi', ageMonths: 2.5, bond: 35, personality: { energy: 0.8, cuddly: 0.7, smart: 0.5, shy: 0.2 }, backstory: 'Found napping in a laundry basket at the bus depot.' }, now),
    makeDog({ name: 'Maple', sex: 'girl', breed: 'shiba', ageMonths: 8, bond: 60, personality: { energy: 0.5, cuddly: 0.3, smart: 0.8, shy: 0.6 }, backstory: 'Surrendered when her family moved overseas.' }, now),
    makeDog({ name: 'Otis', sex: 'boy', breed: 'lab', ageMonths: 30, bond: 80, status: 'adopted', personality: { energy: 0.6, cuddly: 0.9, smart: 0.6, shy: 0.1 } }, now),
  ];
  state.dogs[1].tricks = { sit: 100, down: 60 };
  state.dogs[2].tricks = { sit: 100, down: 100, shake: 80, spin: 40 };
  state.activeDogId = state.dogs[0].id;
  if (name === 'neglect') for (const d of state.dogs) Object.assign(d.needs, { hunger: 12, thirst: 8, clean: 15, energy: 40, fun: 10 });

  const f = ensureFoster(state);
  for (const d of state.dogs) ensureDog(d, now);
  state.dogs[2].adoptedAt = now - 20 * DAY;
  if (name === 'basic' || name === 'neglect' || name === 'away') return;

  if (name === 'ready') {
    const maple = state.dogs[1];
    maple.bond = 74; maple.arrivedAt = now - 5 * DAY; maple.careScore = 86;
    Object.assign(maple.needs, { hunger: 85, thirst: 90, clean: 80, energy: 80, fun: 75 });
    maple.stats.walks = 6;
    maple.readyForHome = true; maple.applicants = pickApplicants(state, maple, now); maple.applicantsAt = now;
    addMail(state, { at: now - HOUR, kind: 'notice', dogId: maple.id, action: 'meet', title: 'Families want to meet Maple!',
      body: `Maple is happy, settled and ready for a forever home. ${maple.applicants.length} families have applied. Visit the Foster centre to meet them, or keep Maple as long as you like. There is never any rush.` });
    const b = state.dogs[0]; b.arrivedAt = now - 1.5 * DAY; b.tricks = { sit: 30 }; b.careScore = 70;
    addAlumni(state, now, PAST);
    state.mail = state.mail.filter(m => m.kind !== 'letter');
    deliverLetters(state, now);
    state.mail.sort((x, y) => y.at - x.at);
    state.mail.forEach(m => { if (m.kind === 'letter') { m.read = true; m.giftClaimed = true; } });
    state.fosterStars = 4;
    f.nextArrivalAt = now + 9 * HOUR;
  }

  if (name === 'alumni') {
    state.dogs.splice(1, 1); // Maple went home: room for offers
    state.fosterStars = 8; f.adopted = 1;
    addAlumni(state, now, [
      { seed: { name: 'Maple', breed: 'shiba', sex: 'girl', ageMonths: 8, personality: { energy: 0.5, cuddly: 0.3, smart: 0.8, shy: 0.6 } }, fam: 'lindqvist', days: 12, match: 88, tricks: { sit: 100, down: 60 } },
      ...PAST,
      // a golden oldie and a wheel-cart zoomer, so the wall shows every kind of dog
      { seed: { name: 'Duke', breed: 'mutt', sex: 'boy', ageMonths: 104, personality: { energy: 0.15, cuddly: 0.9, smart: 0.6, shy: 0.2 } }, fam: 'osei', days: 30, match: 97, tricks: { sit: 100, shake: 90 } },
      { seed: { name: 'Pip', breed: 'dachshund', sex: 'girl', ageMonths: 20, personality: { energy: 0.8, cuddly: 0.8, smart: 0.6, shy: 0.2 } }, fam: 'jensen', days: 18, match: 90, tricks: { sit: 100 }, need: 'cart' },
    ]);
    state.mail = [];
    deliverLetters(state, now);
    state.mail.sort((x, y) => y.at - x.at);
    state.mail.forEach((m, i) => { m.read = i > 2; if (i > 3) m.giftClaimed = true; });
    addOffers(state, now, [['puppy', 5], ['senior', 2], ['special', 1]]);
    // make the special-needs offer one you can see: poor eyesight -> little round glasses
    const sp = state.foster.offers.find(o => o.kind === 'special');
    if (sp) { sp.need = 'glasses'; sp.backstory = `Has poor eyesight and follows your voice and scent. Loves a familiar routine.`; }
    f.nextArrivalAt = now + 14 * HOUR;
  }

  if (name === 'growup') {
    const b = state.dogs[0];
    b.birthAt = now - 6.05 * MS_PER_DOG_MONTH; b.lastStageSeen = 'puppy'; b.arrivedAt = now - 4.6 * MS_PER_DOG_MONTH;
  }
}
