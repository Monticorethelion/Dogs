// Fostering rules: readiness, family matching, rewards, reputation, offers, letters, mail.
// Pure-ish functions over the save state (no drawing). Used by foster-sim.js, scenes/foster.js, scenes/intro.js, demo.js.
import { makeDog, stageOf, ageMonths, uid, clamp } from '../state.js';
import { STAGES, MAX_DOGS_AT_HOME, MS_PER_DOG_MONTH } from '../config.js';
import { BREEDS } from '../data/breeds.js';
import { TRICKS } from '../data/tricks.js';
import { FAMILIES, FAMILY_BY_ID, kidsOf } from '../data/families.js';
import { DOG_NAMES, BACKSTORIES, RESCUE, SPECIAL_NEEDS, pick, fillText, pronouns } from '../data/names.js';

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
  // merge: one unread "needs a foster" notice lists every new arrival; one growth notice per dog
  if (m.kind === 'offer') {
    const o = state.mail.find(x => x.kind === 'offer' && !x.read && m.at - x.at < 2 * DAY);
    if (o) {
      o.names = [...(o.names || [o.title.replace(/ needs a foster$/, '')]), m.title.replace(/ needs a foster$/, '')];
      o.title = o.names.length === 2 ? `${o.names[0]} & ${o.names[1]} need a foster` : `${o.names.length} dogs need a foster`;
      o.body += '\n\n' + m.body; o.at = m.at; o.offerId = m.offerId;
      state.mail.sort((a, b) => b.at - a.at);
      return o;
    }
  }
  if (m.kind === 'growth') state.mail = state.mail.filter(x => !(x.kind === 'growth' && x.dogId === m.dogId && !x.read));
  const mail = { id: uid('m'), at: m.at, read: false, kind: 'notice', from: RESCUE.coordinatorFull, ...m };
  state.mail.unshift(mail);
  state.mail.sort((a, b) => b.at - a.at); // a letter can be older than the mail before it: the ones from your time away arrive all at once
  if (state.mail.length > 80) state.mail.length = 80;
  return mail;
}
// Drop "Families want to meet X" mail once X has gone home (or was adopted): it would be a dead end.
export function pruneMail(state) {
  const fosters = new Set(state.dogs.filter(d => d.status === 'foster').map(d => d.id));
  const n = state.mail.length;
  state.mail = state.mail.filter(m => m.action !== 'meet' || fosters.has(m.dogId));
  return n !== state.mail.length;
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
      hint: 'Every dog needs a few days to settle.', icon: 'house' },
    { id: 'trick', label: 'Knows a trick', detail: tr.length ? tr.map(trickName).join(', ') : `Best trick ${Math.round(best)}%`, ok: tr.length >= 1, p: best / READY.trickMastery,
      hint: 'Practise a trick (like Sit) in Tricks until it is known.', icon: 'star' },
    { id: 'age', label: 'Old enough', detail: `${m >= 24 ? Math.floor(m / 12) + ' years' : Math.floor(m) + ' month' + (Math.floor(m) === 1 ? '' : 's')} old`, ok: m >= READY.minAgeMonths, p: m / READY.minAgeMonths,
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
  for (const d of state.dogs) { // this family has its dog now: another one asks for the dogs that also had it on their list
    const k = (d.applicants || []).findIndex(a => a.family === familyId); if (k < 0) continue;
    d.applicants.splice(k, 1, ...pickApplicants(state, d, now).filter(a => !d.applicants.some(b => b.family === a.family)).slice(0, 1));
  }
  state.pawPoints += r.pawPoints; state.fosterStars += r.stars; state.money += r.coins;
  state.foster.homed++;
  pruneMail(state);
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
  pruneMail(state);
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

export function makeOffer(state, now, rnd = Math.random, forceKind, extraTaken) {
  const lvl = starLevel(state.fosterStars).level;
  const roll = rnd();
  let kind = forceKind || (roll < 0.38 ? 'puppy' : roll < 0.62 ? 'young' : roll < 0.8 ? 'adult' : roll < 0.92 ? 'senior' : 'special');
  if (kind === 'senior' && lvl < 2 && !forceKind) kind = 'adult';
  if (kind === 'special' && lvl < 3 && !forceKind) kind = 'young';
  const shy = kind === 'special' ? rnd() < 0.3 : rnd() < 0.25;
  const sex = rnd() < 0.5 ? 'girl' : 'boy';
  const taken = new Set([...state.dogs.map(d => d.name), ...state.foster.offers.map(o => o.name), ...(state.alumni || []).map(a => a.dog.name), ...(extraTaken || [])]);
  const names = DOG_NAMES[sex].filter(n => !taken.has(n));
  const name = pick(names.length ? names : DOG_NAMES[sex], rnd);
  const breed = pick(breedsForLevel(lvl), rnd);
  const coats = (BREEDS[breed] || BREEDS.mutt).coats;
  const ageMonths = { puppy: r01(rnd, 1.5, 3), young: r01(rnd, 6, 10), adult: r01(rnd, 14, 60), senior: r01(rnd, 96, 120), special: r01(rnd, 7, 40) }[kind];
  const personality = {
    energy: clamp(kind === 'puppy' ? r01(rnd, 0.6, 1) : kind === 'senior' ? r01(rnd, 0.05, 0.35) : r01(rnd, 0.25, 0.9), 0, 1),
    cuddly: r01(rnd, 0.3, 1), smart: r01(rnd, 0.2, 1), shy: shy ? r01(rnd, 0.7, 0.95) : r01(rnd, 0.05, 0.45),
  };
  let story, need = null;
  if (kind === 'special') { const i = Math.floor(rnd() * BACKSTORIES.special.length) % BACKSTORIES.special.length; story = BACKSTORIES.special[i]; need = SPECIAL_NEEDS[i] || null; }
  else story = pick(BACKSTORIES[shy ? 'shy' : kind], rnd);
  const tags = [];
  if (kind === 'puppy') tags.push('Puppy'); if (kind === 'senior') tags.push('Senior'); if (kind === 'special') tags.push('Special needs');
  if (shy) tags.push('Shy');
  if (personality.energy > 0.8) tags.push('Bouncy');
  if (personality.cuddly > 0.8) tags.push('Cuddler');
  const seed = { id: uid('o'), name, breed, sex, coat: coats[Math.floor(rnd() * coats.length)], personality, ageMonths, kind, tags,
    bond: shy ? 5 : kind === 'senior' ? 20 : 12, offeredAt: now, expiresAt: now + 4 * DAY, need };
  seed.backstory = fillText(story, seed);
  return seed;
}

// Build a dog object from an offer seed so it can be drawn (preview) or accepted.
export function dogFromSeed(seed, now) {
  const d = makeDog({ ...seed, ageMonths: seed.ageMonths + (now - (seed.offeredAt || now)) / MS_PER_DOG_MONTH }, now);
  d.id = seed.dogId || (seed.dogId = 'd_' + (seed.id || uid('x'))); // stable across reloads (renderer seeds look from the id)
  d.tags = seed.tags || [];
  d.kind = seed.kind;
  if (seed.need) d.need = seed.need;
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
// Fewer, weightier letters: they thin out as the dog settles in.
export const LETTER_DAYS = [1, 4, 9, 16, 26, 40, 60, 90];
export function letterDay(i) { return i < LETTER_DAYS.length ? LETTER_DAYS[i] : 90 + 45 * (i - LETTER_DAYS.length + 1); }
export const LETTERS_PER_DAY = 2; // mailbox cap per game day; a letter over it comes on the next free day

// Each family's photo settings rotate so an album never repeats: home turf first, then days out.
const SCENE_BY_HOME = { flat: ['sofa', 'park', 'snow', 'beach'], house: ['garden', 'sofa', 'beach', 'snow', 'park'], farm: ['field', 'garden', 'snow', 'sofa'],
  cottage: ['beach', 'sofa', 'garden', 'snow'], boat: ['canal', 'beach', 'sofa', 'snow'], bungalow: ['garden', 'sofa', 'beach', 'snow'], loft: ['sofa', 'park', 'snow', 'beach'] };
// Pose per letter: every photo shows the dog doing something different. Seniors keep it gentle.
const POSE_SEQ = ['sit', 'sleep', 'run', 'beg', 'belly', 'stand', 'jump', 'lie', 'dig', 'roll'];
const SENIOR_POSES = ['lie', 'sleep', 'sit', 'stand', 'belly'];
const SCENE_POSE = { sofa: ['sleep', 'belly', 'lie', 'beg', 'sit'], snow: ['run', 'jump', 'dig', 'stand', 'sit'], beach: ['run', 'dig', 'jump', 'stand', 'roll'] };
const NO_RUN = new Set(['cart', 'cone']);
export function photoFor(dog, alum, idx, at, fam) {
  const scenes = SCENE_BY_HOME[fam?.home] || ['garden', 'sofa', 'beach', 'snow'];
  const seed = (dog.id || dog.name || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const scene = idx === 0 ? scenes[0] : scenes[(idx + seed) % scenes.length];
  const senior = stageOf(dog, at).id === 'senior';
  const prev = idx > 0 ? alum.letters?.[alum.letters.length - 1]?.pose : null;
  const pool = senior ? SENIOR_POSES : (SCENE_POSE[scene] || POSE_SEQ);
  let pose = idx === 0 ? 'sit' : pool[(idx * 3 + seed) % pool.length];
  if (pose === prev) pose = pool[(idx * 3 + seed + 1) % pool.length];
  if (dog.need === 'cart') pose = scene === 'sofa' ? 'lie' : ['walk', 'stand', 'run'][idx % 3]; // zooming in the cart
  else if (dog.need && NO_RUN.has(dog.need) && /run|jump|roll|dig|belly/.test(pose)) pose = 'lie';
  const framing = idx === 0 ? 'family' : ['solo', 'family', 'close'][idx % 3];
  return { scene, pose, framing };
}
// Letters are woven from several pools: an opener, a personality line, a family-member line, a trick line,
// a milestone (growth / days home), an adventure, and a sign-off with a P.S. Lines don't repeat per dog.
const FIRST = [
  '{name} arrived home safe and sound! {He} sniffed every room twice, then chose the best spot on the {spot} and fell asleep with a big sigh. We think {he} likes it here.',
  'Just a quick note: {name} has settled in. {He} followed us from room to room all evening, tail going like a windscreen wiper. Thank you for getting {him} ready for us.',
  'Well, {name} is home! The first thing {he} did was find {his} new bed, carry it to the {spot}, and lie down with a look that said "this will do nicely".',
  '{name} cried a little in the car (we think {he} was saying goodbye to you), but the moment the front door opened {his} tail started up and has not stopped since.',
];
const OPEN = [
  'It has been {since} since {name} came home, and the house already feels different. Fuller. Muddier. Happier.',
  'Time for an update from the {home}! {name} has been home {since} now and {he} has opinions about everything.',
  'We promised to keep writing, so here is the latest from {name} (who is sitting on my feet as I write this).',
  'Another week, another hundred photos of {name} on our phones. Here are a few stories to go with them.',
  '{name} says hello! Well, {he} said "woof" at the pen, which we have decided means hello.',
  'Life with {name} is never boring. Here is what {he} has been up to.',
];
const PERSONALITY = {
  energy: [
    '{name} still has more energy than the rest of us put together. Morning zoomies round the {spot} are now a daily event.',
    'We bought a "tough" ball. It lasted two days. {name} is very proud of {him}self.',
    '{He} has discovered that the stairs are a racetrack. We have discovered earplugs.',
  ],
  cuddly: [
    '{name} has decided that every lap is {his} lap, no matter how small {he} thinks {he} is.',
    'Every evening {name} squeezes onto the sofa between us and lets out the happiest sigh you have ever heard.',
    '{He} leans on our legs when {he} wants a cuddle. {He} wants a cuddle roughly every eleven minutes.',
  ],
  smart: [
    '{name} worked out which cupboard the treats live in by the second day. We have had to get a child lock.',
    'We hide biscuits around the {home} for {him} to find. {He} finds them faster every week, the clever thing.',
    '{He} watches us put shoes on and is already waiting at the door. We cannot sneak out anywhere.',
  ],
  shy: [
    'Remember how shy {name} was? Yesterday {he} walked up to a stranger in the park and asked for a scratch. We nearly cried.',
    '{name} still hides when the doorbell goes, but {he} comes out a bit quicker every time. You taught {him} that people are kind.',
    '{He} has started sleeping on {his} back with {his} paws in the air. The vet says that means {he} feels completely safe.',
  ],
  calm: [
    '{name} is the calmest member of the household. {He} supervises everything from the {spot} like a tiny, furry manager.',
    'Our neighbours say {name} is the politest dog on the street. {He} even waits for the cat next door to pass first.',
  ],
};
const FAMILY_LINES = [
  '{m1} reads {name} a story every night. {He} usually falls asleep before the end, snoring gently.',
  '{m1} has taught {name} to "help" with the gardening. Mostly {he} digs holes where the carrots were meant to go.',
  '{m1} says {name} is the best listener in the family. {He} tilts {his} head at every word.',
  '{m1} and {name} have a secret handshake now. Well, a paw-shake followed by a lick.',
  '{m1} insists {name} must have a jumper for cold days. {He} looks very dashing in stripes.',
  'Every morning {name} wakes {m1} up with a cold nose exactly one minute before the alarm.',
  '{m1} built {name} a little bed by the window so {he} can watch the world go by.',
];
const KID_LINES = [
  '{kid} has given {name} a job: official sock inspector. {He} takes it very seriously.',
  '{kid} and {name} are inseparable. They even have a den under the stairs that grown-ups are not allowed in.',
  '{kid} taught {name} to wait at the kerb before crossing. We are so proud of them both.',
  'When {kid} had a bad day at school, {name} climbed into bed and stayed there until the smiles came back.',
];
const PET_LINES = [
  '{pet} was not sure about {name} at first. This morning we found them asleep in the same sunbeam.',
  '{name} and {pet} have worked out a deal: {pet} gets the top of the sofa, {name} gets the cushions.',
];
const TRICK_LINES = [
  '{name} showed off {his} {trick} to the whole street. Everyone clapped and {he} looked SO proud of {him}self.',
  'We have been practising {trick} every day, just like you did. {name} does it perfectly now, especially when cheese is involved.',
  '{He} does {trick} without even being asked whenever {he} wants something. It works every single time.',
];
const NO_TRICK_LINES = [
  'We have started learning tricks together. Sit is going well. Stay is... a work in progress.',
];
const ADVENTURES = [
  '{name} discovered {thing} today and has not stopped talking about it (in dog).',
  'We took {name} to {place}. {He} met six dogs, two ducks and one very surprised postman. Best day ever, apparently.',
  '{name} has a new favourite toy: a squeaky carrot. It squeaks at 6am. Every morning. We would not change a thing.',
  'It rained all day, so we built a blanket fort. {name} refused to leave it until dinner.',
  'The vet says {name} is in perfect health and the happiest patient of the week. {He} got a biscuit for being brave.',
  '{name} learned to ring a little bell by the door when {he} wants to go out. Clever {name}!',
  'We celebrated {name}\'s "gotcha day" with a dog-safe cake. {He} wore a paper hat for nearly four seconds.',
  'We went to {place} and {name} made friends with a very old, very fluffy dog called Mr Biscuit.',
  '{name} tried to carry a stick three times longer than {him}self through a gate. It took a while.',
];
const PS = [
  'P.S. {name} sends a big lick.',
  'P.S. The photo was the only one where {he} was not a blur!',
  'P.S. {He} still sleeps with the blanket you sent with {him}.',
  'P.S. We think {he} recognised your name when we read this out.',
  'P.S. Paw print attached (it was a bit muddy, sorry).',
];
const SIGN = ['Love from {fam} & {name}', 'With love and wet-nose kisses, {fam} & {name}', 'All our love, {fam} (and {name}, of course)', 'Warmest wags, {fam} & {name}'];
const THINGS = ['puddles', 'the garden hose', 'snowflakes', 'a hedgehog (gently!)', 'the joy of a sunny windowsill', 'falling leaves', 'bubbles', 'a robot vacuum (they are now friends)'];
const PLACES = ['the big park', 'the beach', 'the farmers\' market', 'a dog-friendly cafe', 'the woods behind the school', 'the river path', 'Grandma\'s garden'];
const SPOTS = { flat: 'sofa', house: 'rug by the fire', farm: 'porch', cottage: 'window seat', boat: 'deck', bungalow: 'armchair', loft: 'beanbag' };
const HOME_WORD = { flat: 'flat', house: 'house', farm: 'farm', cottage: 'cottage', boat: 'boat', bungalow: 'bungalow', loft: 'loft' };
const SIZE_LINES = ['{He} has doubled in size, we are sure of it. {His} paws are enormous!', 'We measured {name} against the door frame. {He} has grown a whole paw-width since last time.', '{His} old collar does not fit any more. We had to buy the next size up!'];

function since(ms) {
  const d = Math.max(1, Math.round(ms / DAY));
  if (d < 7) return `${d} day${d > 1 ? 's' : ''}`;
  const w = Math.round(d / 7); if (d < 45) return `${w} week${w > 1 ? 's' : ''}`;
  const mo = Math.round(d / 30); return `${mo} month${mo > 1 ? 's' : ''}`;
}
function dominantTrait(dog) {
  const p = dog.personality || {};
  if ((p.shy ?? 0) > 0.55) return 'shy';
  const opts = [['energy', p.energy ?? 0.5], ['cuddly', p.cuddly ?? 0.5], ['smart', p.smart ?? 0.5], ['calm', 1 - (p.energy ?? 0.5) - 0.1]];
  return opts.sort((a, b) => b[1] - a[1])[0][0];
}
// Pick a line from a pool, avoiding lines this dog already sent.
function fresh(alum, key, pool, rnd) {
  alum.used ??= [];
  const avail = pool.map((l, i) => i).filter(i => !alum.used.includes(key + i));
  const i = avail.length ? avail[Math.floor(rnd() * avail.length)] : Math.floor(rnd() * pool.length);
  alum.used.push(key + i); if (alum.used.length > 60) alum.used.splice(0, 20);
  return pool[i];
}

export function makeLetter(state, alum, idx, at, rnd = Math.random) {
  const dog = alum.dog, fam = FAMILY_BY_ID[alum.family] || FAMILIES[0];
  const p = pronouns(dog.sex);
  const stNow = stageOf(dog, at);
  const tr = knownTricks(dog);
  const kids = fam.members.filter(m => m.age === 'kid');
  const m1 = fam.members[(idx + Math.floor(rnd() * 3)) % fam.members.length];
  const kid = kids.length ? kids[idx % kids.length] : null;
  const paras = [];
  if (idx === 0) paras.push(fresh(alum, 'F', FIRST, rnd));
  else paras.push(fresh(alum, 'O', OPEN, rnd));
  // milestone: stage change since last letter, or visible growth for young dogs
  const prevAt = idx === 0 ? alum.homedAt : alum.letters[alum.letters.length - 1]?.at ?? alum.homedAt;
  const grewStage = stageOf(dog, prevAt).id !== stNow.id;
  if (grewStage) paras.push(`Big news: ${dog.name} is ${/^[AEIOU]/.test(stNow.label) ? 'an' : 'a'} ${stNow.label.toLowerCase()} now! ${stNow.id === 'young' ? '{His} puppy fluff is going and {his} legs seem to get longer every morning.' : stNow.id === 'adult' ? 'All grown up, steadier and calmer, but still silly when the lead comes out.' : 'A little grey around the muzzle, and wiser than ever.'}`);
  else if (idx > 0 && (stNow.id === 'puppy' || stNow.id === 'young')) paras.push(fresh(alum, 'Z', SIZE_LINES, rnd));
  // the heart of the letter: two or three of these, in a varied order
  const body = [];
  if (idx > 0) body.push(fresh(alum, 'P' + dominantTrait(dog), PERSONALITY[dominantTrait(dog)], rnd));
  if (kid && rnd() < 0.6) body.push(fresh(alum, 'K', KID_LINES, rnd).replace(/\{kid\}/g, kid.n));
  else body.push(fresh(alum, 'M', FAMILY_LINES, rnd).replace(/\{m1\}/g, m1.n));
  if (fam.pets.length && rnd() < 0.6) body.push(fresh(alum, 'T', PET_LINES, rnd).replace(/\{pet\}/g, fam.petNames?.[0] || 'the ' + fam.pets[0]));
  if (idx > 0) body.push(tr.length ? fresh(alum, 'R', TRICK_LINES, rnd) : NO_TRICK_LINES[0]);
  body.push(fresh(alum, 'A', ADVENTURES, rnd));
  body.sort(() => rnd() - 0.5);
  paras.push(...body.slice(0, idx === 0 ? 2 : 3));
  paras.push(`Thank you for everything you did for ${dog.name}. ${idx === 0 ? 'We will write again soon!' : 'We think of you every time ' + p.he + ' does something wonderful, which is a lot.'}`);
  const sign = fresh(alum, 'S', SIGN, rnd);
  const ps = rnd() < 0.7 ? '\n\n' + fresh(alum, 'X', PS, rnd) : '';
  const greet = pick(['Dear {player},', 'Hello {player}!', 'Hi {player},'], rnd);
  let text = greet + '\n' + paras.join('\n\n') + '\n\n' + sign + ps;
  text = text.replace(/\{player\}/g, state.playerName || 'friend').replace(/\{thing\}/g, pick(THINGS, rnd)).replace(/\{place\}/g, pick(PLACES, rnd))
    .replace(/\{spot\}/g, SPOTS[fam.home] || 'sofa').replace(/\{home\}/g, HOME_WORD[fam.home] || 'house').replace(/\{since\}/g, since(at - alum.homedAt))
    .replace(/\{trick\}/g, tr.length ? trickName(pick(tr, rnd)) : 'Sit').replace(/\{fam\}/g, fam.name);
  text = fillText(text, dog);
  const ph = photoFor(dog, alum, idx, at, fam);
  // who is in the photo: rotate through the family, kids first
  const order = fam.members.map((m, i) => i).sort((a, b) => (fam.members[b].age === 'kid') - (fam.members[a].age === 'kid'));
  const members = fam.members.length > 1 && idx % 3 === 2 ? [order[0], order[1]] : [order[idx % order.length]];
  const titles = idx === 0 ? [`${dog.name} is home!`] : [`News from ${dog.name}`, `${dog.name}'s big adventure`, `A photo of ${dog.name}`, `Hello from ${fam.name}`, `${dog.name}, ${since(at - alum.homedAt)} on`];
  if (grewStage) titles.splice(0, titles.length, `${dog.name} grew up!`);
  return { at, title: pick(titles, rnd), body: text, scene: ph.scene, pose: ph.pose, framing: ph.framing, members,
    gift: (idx === 1 || idx % 4 === 3) ? 20 + 10 * starLevel(state.fosterStars).level : 0 };
}

// Deliver letters whose time has come (catch-up capped). Returns letters delivered.
export function deliverLetters(state, now, rnd = Math.random) {
  const out = [];
  for (const alum of state.alumni) {
    alum.letters ??= []; alum.letterIdx ??= alum.letters.length;
    alum.nextLetterAt ??= alum.homedAt + letterDay(alum.letterIdx) * DAY;
    let guard = 0;
    while (now >= alum.nextLetterAt && guard++ < 12) {
      let at = alum.nextLetterAt;
      const next = alum.homedAt + letterDay(alum.letterIdx + 1) * DAY;
      if (now < next) { // this one is for the mailbox: on a day with LETTERS_PER_DAY letters already, it waits for the next free day
        while (state.mail.filter(m => m.kind === 'letter' && Math.floor(m.at / DAY) === Math.floor(at / DAY)).length >= LETTERS_PER_DAY) at += DAY;
        if (at > now) { alum.nextLetterAt = at; break; }
      }
      const letter = makeLetter(state, alum, alum.letterIdx, at, rnd);
      alum.letterIdx++;
      alum.nextLetterAt = next;
      alum.letters.push(letter); // every photo goes in the album
      if (alum.letters.length > 12) alum.letters.shift();
      // ...but only the latest reaches the mailbox when catching up after a long break
      if (now >= alum.nextLetterAt) { alum.extraPhotos = (alum.extraPhotos || 0) + 1; continue; }
      const fam = FAMILY_BY_ID[alum.family];
      // an older unread letter from the same dog is folded into this one (one weighty letter, not a pile)
      const old = state.mail.findIndex(m => m.kind === 'letter' && m.dogId === alum.dog.id && !m.read);
      let gift = letter.gift, extra = alum.extraPhotos || 0;
      if (old >= 0) { gift += state.mail[old].giftClaimed ? 0 : (state.mail[old].gift || 0); extra++; state.mail.splice(old, 1); }
      alum.extraPhotos = 0;
      const body = extra ? letter.body + `\n\n(${extra} more photo${extra > 1 ? 's' : ''} of ${alum.dog.name} went straight into the album.)` : letter.body;
      addMail(state, { at, kind: 'letter', from: fam ? fam.name : 'A family', title: letter.title, body, dogId: alum.dog.id,
        photo: { scene: letter.scene, pose: letter.pose, framing: letter.framing, at, members: letter.members }, gift });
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
