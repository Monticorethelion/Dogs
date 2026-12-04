// Fostering rules: readiness, family matching, rewards, reputation, offers, letters, mail.
// Pure-ish functions over the save state (no drawing). Used by foster-sim.js, scenes/foster.js, scenes/intro.js, demo.js.
import { makeDog, stageOf, ageMonths, uid, clamp } from '../state.js';
import { STAGES, MAX_DOGS_AT_HOME, MS_PER_DOG_MONTH } from '../config.js';
import { BREEDS } from '../data/breeds.js';
import { TRICKS } from '../data/tricks.js';
import { FAMILIES, FAMILY_BY_ID, kidsOf } from '../data/families.js';
import { DOG_NAMES, BACKSTORIES, RESCUE, pick, fillText, pronouns } from '../data/names.js';

export const HOUR = 3600e3, DAY = 24 * HOUR;
export const READY = { bond: 60, days: 3, minAgeMonths: 4, care: 55, trickMastery: 50 };

// ---------- state helpers ----------
export function ensureFoster(state) {
  state.foster ??= {};
  const f = state.foster;
  f.offers ??= []; f.nextArrivalAt ??= 0; f.pendingCards ??= []; f.homed ??= 0; f.adopted ??= 0;
  state.alumni ??= []; state.mail ??= []; state.fosterStars ??= 0; state.pawPoints ??= 0;
  return f;
}
export function ensureDog(dog, now) {
  dog.careScore ??= 60;
  dog.applicants ??= [];
  dog.lastStageSeen ??= stageOf(dog, now).id;
  dog.arrivedAt ??= now;
  return dog;
}
export function dogsAtHome(state) { return state.dogs.length; }
export function hasRoom(state) { return state.dogs.length < MAX_DOGS_AT_HOME; }

export function addMail(state, m) {
  const mail = { id: uid('m'), at: m.at, read: false, kind: 'notice', from: RESCUE.coordinatorFull, ...m };
  state.mail.unshift(mail);
  if (state.mail.length > 80) state.mail.length = 80;
  return mail;
}
export function unreadCount(state) { return (state.mail || []).filter(m => !m.read).length; }

// ---------- care / readiness ----------
export function careNow(dog) { const n = dog.needs; return (n.hunger + n.thirst + n.clean + n.fun) / 4; }
export function knownTricks(dog) { return Object.entries(dog.tricks || {}).filter(([, v]) => v >= READY.trickMastery).map(([k]) => k); }
export function trickName(id) { return TRICKS[id]?.name || id; }
export function daysInCare(dog, now) { return (now - dog.arrivedAt) / DAY; }

export function readiness(dog, now) {
  ensureDog(dog, now);
  const m = ageMonths(dog, now), days = daysInCare(dog, now), tr = knownTricks(dog);
  const best = Math.max(0, ...Object.values(dog.tricks || {}));
  const care = Math.min(dog.careScore, careNow(dog) + 15);
  const checks = [
    { id: 'bond', label: 'Trusts you', detail: `Bond ${Math.round(dog.bond)} / ${READY.bond}`, ok: dog.bond >= READY.bond, p: dog.bond / READY.bond,
      hint: 'Pet, play and walk together to build trust.', icon: 'heart' },
    { id: 'care', label: 'Happy & healthy', detail: `Care ${Math.round(care)}%`, ok: care >= READY.care && careNow(dog) >= 45, p: care / READY.care,
      hint: 'Keep food, water, bath and playtime topped up for a day or so.', icon: 'drop' },
    { id: 'days', label: 'Settled in', detail: `${Math.floor(days)} / ${READY.days} days in care`, ok: days >= READY.days, p: days / READY.days,
      hint: 'Every dog needs a few days to settle. Just keep caring.', icon: 'house' },
    { id: 'trick', label: 'Knows a trick', detail: tr.length ? tr.map(trickName).join(', ') : `Best trick ${Math.round(best)}%`, ok: tr.length >= 1, p: best / READY.trickMastery,
      hint: 'Practise a trick (like Sit) in Tricks until it is known.', icon: 'star' },
    { id: 'age', label: 'Old enough', detail: `${Math.floor(m)} months old`, ok: m >= READY.minAgeMonths, p: m / READY.minAgeMonths,
      hint: `Puppies stay with you until about ${READY.minAgeMonths} months old.`, icon: 'paw' },
  ];
  for (const c of checks) c.p = clamp(c.p, 0, 1);
  const count = checks.filter(c => c.ok).length;
  return { checks, count, total: checks.length, ready: dog.status === 'foster' && count === checks.length };
}

// ---------- reputation ----------
export const TITLES = [
  { min: 0, title: 'New Volunteer' },
  { min: 2, title: 'Helping Paw' },
  { min: 5, title: 'Trusted Foster' },
  { min: 9, title: 'Foster Champion' },
  { min: 14, title: 'Rescue Star' },
  { min: 20, title: 'Foster Hero' },
];
export const UNLOCKS = [
  'Puppies and friendly mixed breeds',
  'Shibas, dachshunds and poodles arrive',
  'Sheepdogs and golden-oldie seniors need you',
  'Huskies and special-needs dogs trust you',
  'Bigger donations from happy families',
  'Every dog in the rescue knows your name',
];
export function starLevel(stars = 0) {
  let i = 0;
  TITLES.forEach((t, k) => { if (stars >= t.min) i = k; });
  const next = TITLES[i + 1];
  return { level: i, title: TITLES[i].title, min: TITLES[i].min, next: next ? next.min : null, nextTitle: next ? next.title : null,
    progress: next ? (stars - TITLES[i].min) / (next.min - TITLES[i].min) : 1, unlock: UNLOCKS[i] };
}

// ---------- matching ----------
const sizeOf = d => (BREEDS[d.breed] || BREEDS.mutt).size;
const furOf = d => (BREEDS[d.breed] || BREEDS.mutt).fur;
const stageIdx = (d, now) => STAGES.findIndex(s => s.id === stageOf(d, now).id);
const trickScore = id => d => clamp((d.tricks?.[id] || 0) / READY.trickMastery, 0, 1);
export const WISHES = {
  calm:        { label: 'Calm & gentle',   s: d => 1 - d.personality.energy },
  walks:       { label: 'Loves walks',     s: d => clamp(0.6 * d.personality.energy + 0.1 + (d.stats?.walks || 0) * 0.06, 0, 1) },
  playful:     { label: 'Playful',         s: d => clamp(0.7 * d.personality.energy + 0.3 * (d.needs?.fun || 50) / 100, 0, 1) },
  cuddly:      { label: 'Loves cuddles',   s: d => clamp(0.6 * d.personality.cuddly + 0.4 * d.bond / 100, 0, 1) },
  smart:       { label: 'Quick learner',   s: d => clamp(0.6 * d.personality.smart + 0.12 * knownTricks(d).length, 0, 1) },
  confident:   { label: 'Good with kids',  s: d => clamp(1 - d.personality.shy + 0.2 * d.bond / 100, 0, 1) },
  gentle_pets: { label: 'Gentle with pets', s: d => clamp(0.5 + 0.5 * d.personality.cuddly - 0.3 * d.personality.energy + 0.1, 0, 1) },
  small:       { label: 'Small dog',       s: d => clamp((0.95 - sizeOf(d)) / 0.4, 0, 1) },
  big:         { label: 'Big dog',         s: d => clamp((sizeOf(d) - 0.55) / 0.4, 0, 1) },
  fluffy:      { label: 'Fluffy coat',     s: d => ({ plush: 1, long: 1, curly: 0.9 })[furOf(d)] || 0.25 },
  young:       { label: 'Young & bouncy',  s: (d, now) => [1, 1, 0.5, 0.1][stageIdx(d, now)] ?? 0.5 },
  grown:       { label: 'Grown-up dog',    s: (d, now) => [0.1, 0.55, 1, 0.9][stageIdx(d, now)] ?? 0.5 },
  senior:      { label: 'Golden oldie',    s: (d, now) => [0.05, 0.2, 0.6, 1][stageIdx(d, now)] ?? 0.5 },
};
for (const id of Object.keys(TRICKS)) WISHES['trick_' + id] = { label: 'Knows ' + TRICKS[id].name, s: trickScore(id), trick: id };

export function matchFor(dog, family, now) {
  const wishes = family.wishes.map(id => { const w = WISHES[id] || { label: id, s: () => 0.5 }; return { id, label: w.label, score: clamp(w.s(dog, now), 0, 1) }; });
  const wishAvg = wishes.reduce((a, w) => a + w.score, 0) / Math.max(1, wishes.length);
  const p = dog.personality;
  let life = 1 - Math.abs(family.activity - p.energy) * 0.8;
  const kids = kidsOf(family);
  if (kids) life -= Math.max(0, p.shy - 0.5) * 0.6 * Math.min(2, kids);
  if (family.pets.length) life -= Math.max(0, p.energy - 0.75) * 0.5;
  life = clamp(life, 0, 1);
  const pct = Math.round(clamp(100 * (0.68 * wishAvg + 0.32 * life) + 6, 25, 99));
  return { pct, wishes, life };
}

export function pickApplicants(state, dog, now, n = 3, rnd = Math.random) {
  const recent = new Set(state.alumni.slice(-6).map(a => a.family));
  const pool = FAMILIES.filter(f => !recent.has(f.id));
  const shuffled = pool.map(f => ({ f, k: rnd() })).sort((a, b) => a.k - b.k).slice(0, 9).map(x => x.f);
  shuffled.sort((a, b) => matchFor(dog, b, now).pct - matchFor(dog, a, now).pct);
  const chosen = [shuffled[0], ...shuffled.slice(1).sort(() => rnd() - 0.5).slice(0, n - 1)];
  return chosen.map(f => ({ family: f.id, at: now }));
}

// ---------- outcomes ----------
export function rewardsFor(match, stars) {
  const lvl = starLevel(stars).level;
  const q = match / 100;
  return {
    pawPoints: Math.round(40 + 80 * q),
    stars: 1 + (match >= 85 ? 1 : 0),
    coins: Math.round((60 + 240 * q * q) * (1 + 0.25 * lvl) / 5) * 5,
  };
}

export function sendToFamily(state, dogId, familyId, now) {
  ensureFoster(state);
  const i = state.dogs.findIndex(d => d.id === dogId);
  if (i < 0) return null;
  const dog = state.dogs[i], fam = FAMILY_BY_ID[familyId];
  const { pct } = matchFor(dog, fam, now);
  const r = rewardsFor(pct, state.fosterStars);
  const starsBefore = state.fosterStars;
  state.dogs.splice(i, 1);
  dog.status = 'homed'; dog.applicants = []; dog.readyForHome = false;
  const alum = { dog, family: familyId, homedAt: now, match: pct, letters: [], nextLetterAt: now + LETTER_DAYS[0] * DAY, letterIdx: 0 };
  state.alumni.push(alum);
  state.pawPoints += r.pawPoints; state.fosterStars += r.stars; state.money += r.coins;
  state.foster.homed++;
  if (state.activeDogId === dogId) state.activeDogId = state.dogs[0]?.id ?? null;
  const p = pronouns(dog.sex);
  addMail(state, { at: now, kind: 'notice', dogId: dog.id, title: `Thank you for fostering ${dog.name}`,
    body: `${fam.name} sent a donation of ${r.coins} coins to ${RESCUE.name}. ${dog.name} will write once ${p.he} has settled in. You changed a life!` });
  const lvlBefore = starLevel(starsBefore).level, lvlAfter = starLevel(state.fosterStars).level;
  return { dog, family: fam, match: pct, rewards: r, levelUp: lvlAfter > lvlBefore ? starLevel(state.fosterStars) : null };
}

export function adoptSelf(state, dogId, now) {
  ensureFoster(state);
  const dog = state.dogs.find(d => d.id === dogId);
  if (!dog || dog.status !== 'foster') return null;
  dog.status = 'adopted'; dog.adoptedAt = now; dog.applicants = []; dog.readyForHome = false;
  const r = { pawPoints: 60 };
  state.pawPoints += r.pawPoints; state.foster.adopted++;
  state.inventory.collar_red = (state.inventory.collar_red || 0) + 1;
  addMail(state, { at: now, kind: 'notice', dogId: dog.id, title: `${dog.name} is yours forever!`,
    body: `Official adoption papers for ${dog.name}, signed, stamped and covered in paw prints. A little red collar from all of us is in your bag. Welcome to the family!` });
  return { dog, rewards: r };
}

// ---------- offers ----------
export function breedsForLevel(level) {
  const b = ['mutt', 'lab', 'beagle', 'corgi', 'pug'];
  if (level >= 1) b.push('shiba', 'dachshund', 'poodle');
  if (level >= 2) b.push('collie');
  if (level >= 3) b.push('husky');
  return b.filter(x => BREEDS[x]);
}
export function nextOfferDelay(stars, rnd = Math.random) {
  const base = (12 + 12 * rnd()) * HOUR;
  return base * (1 - Math.min(0.45, stars * 0.03));
}
const r01 = (rnd, a, b) => a + (b - a) * rnd();

export function makeOffer(state, now, rnd = Math.random, forceKind) {
  const lvl = starLevel(state.fosterStars).level;
  const roll = rnd();
  let kind = forceKind || (roll < 0.38 ? 'puppy' : roll < 0.62 ? 'young' : roll < 0.8 ? 'adult' : roll < 0.92 ? 'senior' : 'special');
  if (kind === 'senior' && lvl < 2 && !forceKind) kind = 'adult';
  if (kind === 'special' && lvl < 3 && !forceKind) kind = 'young';
  const shy = kind === 'special' ? rnd() < 0.3 : rnd() < 0.25;
  const sex = rnd() < 0.5 ? 'girl' : 'boy';
  const taken = new Set([...state.dogs.map(d => d.name), ...state.foster.offers.map(o => o.name)]);
  const names = DOG_NAMES[sex].filter(n => !taken.has(n));
  const name = pick(names.length ? names : DOG_NAMES[sex], rnd);
  const breed = pick(breedsForLevel(lvl), rnd);
  const coats = (BREEDS[breed] || BREEDS.mutt).coats;
  const ageMonths = { puppy: r01(rnd, 1.5, 3), young: r01(rnd, 6, 10), adult: r01(rnd, 14, 60), senior: r01(rnd, 96, 120), special: r01(rnd, 7, 40) }[kind];
  const personality = {
    energy: clamp(kind === 'puppy' ? r01(rnd, 0.6, 1) : kind === 'senior' ? r01(rnd, 0.05, 0.35) : r01(rnd, 0.25, 0.9), 0, 1),
    cuddly: r01(rnd, 0.3, 1), smart: r01(rnd, 0.2, 1), shy: shy ? r01(rnd, 0.7, 0.95) : r01(rnd, 0.05, 0.45),
  };
  const story = pick(BACKSTORIES[shy && kind !== 'special' ? 'shy' : kind === 'special' ? 'special' : kind], rnd);
  const tags = [];
  if (kind === 'puppy') tags.push('Puppy'); if (kind === 'senior') tags.push('Senior'); if (kind === 'special') tags.push('Special needs');
  if (shy) tags.push('Shy');
  if (personality.energy > 0.8) tags.push('Bouncy');
  if (personality.cuddly > 0.8) tags.push('Cuddler');
  const seed = { id: uid('o'), name, breed, sex, coat: coats[Math.floor(rnd() * coats.length)], personality, ageMonths, kind, tags,
    bond: shy ? 5 : kind === 'senior' ? 20 : 12, offeredAt: now, expiresAt: now + 4 * DAY };
  seed.backstory = fillText(story, seed);
  return seed;
}

// Build a dog object from an offer seed so it can be drawn (preview) or accepted.
export function dogFromSeed(seed, now) {
  const d = makeDog({ ...seed, ageMonths: seed.ageMonths + (now - (seed.offeredAt || now)) / MS_PER_DOG_MONTH }, now);
  d.id = seed.dogId || (seed.dogId = uid('d'));
  d.tags = seed.tags || [];
  d.kind = seed.kind;
  return d;
}

export function acceptOffer(state, offerId, now) {
  ensureFoster(state);
  if (!hasRoom(state)) return null;
  const i = state.foster.offers.findIndex(o => o.id === offerId);
  if (i < 0) return null;
  const seed = state.foster.offers.splice(i, 1)[0];
  const dog = dogFromSeed(seed, now);
  ensureDog(dog, now);
  if (seed.kind === 'senior') dog.needs.energy = 60;
  state.dogs.push(dog);
  state.activeDogId = dog.id;
  return dog;
}

// ---------- letters from alumni ----------
export const LETTER_DAYS = [1, 3, 6, 10, 15, 22, 30, 45, 60, 90];
export function letterDay(i) { return i < LETTER_DAYS.length ? LETTER_DAYS[i] : 90 + 30 * (i - LETTER_DAYS.length + 1); }

const SCENE_BY_HOME = { flat: ['sofa', 'park'], house: ['garden', 'park', 'sofa'], farm: ['field', 'garden'], cottage: ['beach', 'sofa'],
  boat: ['canal', 'beach'], bungalow: ['garden', 'sofa'], loft: ['sofa', 'park'] };
const FIRST = [
  'Dear {player},\n{name} arrived home safe and sound! {He} sniffed every room twice, then chose the best spot on the {spot} and fell asleep with a big sigh. We think {he} likes it here.',
  'Dear {player},\nJust a quick note: {name} has settled in. {He} followed us from room to room all evening, tail going like a windscreen wiper. Thank you for getting {him} ready for us.',
];
const LETTERS = [
  '{name} discovered {thing} today and has not stopped talking about it (in dog). {kidLine}',
  'We took {name} to {place}. {He} met six dogs, two ducks and one very surprised postman. Best day ever, apparently.',
  'Guess who showed off {his} {trick} to the whole street? Everyone clapped and {name} looked SO proud of {him}self.',
  '{name} has a new favourite toy: a squeaky carrot. It squeaks at 6am. Every morning. We would not change a thing.',
  'It rained all day, so {name} and the family built a blanket fort. {He} refused to leave it until dinner.',
  'The vet says {name} is in perfect health and the happiest patient of the week. {He} got a biscuit for being brave.',
  '{name} learned to ring a little bell by the door when {he} wants to go out. Clever {name}!',
  'We celebrated {name}\'s "gotcha day" with a dog-safe cake. {He} wore a paper hat for nearly four seconds.',
];
const THINGS = ['puddles', 'the garden hose', 'snowflakes', 'a hedgehog (gently!)', 'the joy of a sunny windowsill', 'falling leaves'];
const PLACES = ['the big park', 'the beach', 'the farmers\' market', 'a dog-friendly cafe', 'the woods behind the school'];
const SPOTS = { flat: 'sofa', house: 'rug by the fire', farm: 'porch', cottage: 'window seat', boat: 'deck', bungalow: 'armchair', loft: 'beanbag' };

export function makeLetter(state, alum, idx, at, rnd = Math.random) {
  const dog = alum.dog, fam = FAMILY_BY_ID[alum.family] || FAMILIES[0];
  const p = pronouns(dog.sex);
  const stHome = stageOf(dog, alum.homedAt), stNow = stageOf(dog, at);
  const tr = knownTricks(dog);
  let body;
  if (idx === 0) body = pick(FIRST, rnd);
  else {
    const pool = LETTERS.filter(l => tr.length || !l.includes('{trick}'));
    body = 'Dear {player},\n' + pool[(idx * 3 + Math.floor(rnd() * 3)) % pool.length];
  }
  let grew = '';
  const prevAt = idx === 0 ? alum.homedAt : alum.letters[alum.letters.length - 1]?.at ?? alum.homedAt;
  if (stageOf(dog, prevAt).id !== stNow.id) grew = ` Big news: ${dog.name} is ${/^[AEIOU]/.test(stNow.label) ? "an" : "a"} ${stNow.label.toLowerCase()} now!`;
  else if (stHome.id === 'puppy' && idx > 0) grew = ` ${p.He} has grown so much since ${p.he} left you!`;
  const kids = kidsOf(fam);
  const kidLine = kids ? `The kids think ${p.he} is the funniest dog in the world.` : `${p.He} is the best company we could ask for.`;
  body = (body + grew + `\nLove from ${fam.name}` + ' & ' + dog.name)
    .replace(/\{player\}/g, state.playerName || 'friend').replace(/\{thing\}/g, pick(THINGS, rnd)).replace(/\{place\}/g, pick(PLACES, rnd))
    .replace(/\{spot\}/g, SPOTS[fam.home] || 'sofa').replace(/\{trick\}/g, tr.length ? trickName(pick(tr, rnd)) : 'Sit').replace(/\{kidLine\}/g, kidLine);
  body = fillText(body, dog);
  const scenes = SCENE_BY_HOME[fam.home] || ['garden'];
  const pose = pick(['sit', 'stand', 'lie', 'run', 'sit', 'beg'], rnd);
  const titles = idx === 0 ? [`${dog.name} is home!`] : [`News from ${dog.name}`, `${dog.name}'s big adventure`, `A photo of ${dog.name}`, `Hello from ${fam.name}`];
  const letter = { at, title: pick(titles, rnd), body, scene: pick(scenes, rnd), pose, gift: (idx === 1 || idx % 4 === 3) ? 20 + 10 * starLevel(state.fosterStars).level : 0 };
  return letter;
}

// Deliver letters whose time has come (catch-up capped). Returns letters delivered.
export function deliverLetters(state, now, rnd = Math.random) {
  const out = [];
  for (const alum of state.alumni) {
    alum.letters ??= []; alum.letterIdx ??= alum.letters.length;
    alum.nextLetterAt ??= alum.homedAt + letterDay(alum.letterIdx) * DAY;
    let guard = 0;
    while (now >= alum.nextLetterAt && guard++ < 12) {
      const at = alum.nextLetterAt;
      const letter = makeLetter(state, alum, alum.letterIdx, at, rnd);
      alum.letterIdx++;
      alum.nextLetterAt = alum.homedAt + letterDay(alum.letterIdx) * DAY;
      // keep only the latest few when catching up after a long break
      if (now - at > 10 * DAY && now >= alum.nextLetterAt) continue;
      alum.letters.push(letter);
      if (alum.letters.length > 12) alum.letters.shift();
      const fam = FAMILY_BY_ID[alum.family];
      addMail(state, { at, kind: 'letter', from: fam ? fam.name : 'A family', title: letter.title, body: letter.body, dogId: alum.dog.id,
        photo: { scene: letter.scene, pose: letter.pose, at }, gift: letter.gift });
      out.push({ alum, letter });
    }
  }
  return out;
}

// Find the dog object a mail item refers to (current dog or alumnus).
export function findDog(state, id) {
  return state.dogs.find(d => d.id === id) || state.alumni.find(a => a.dog.id === id)?.dog || null;
}
export function findAlum(state, id) { return state.alumni.find(a => a.dog.id === id) || null; }
