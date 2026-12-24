// Save data, real-time simulation, and dog helpers. This file is the shared data contract.
import { STAGES, MS_PER_DOG_MONTH, DECAY_PER_HOUR, BOND_LOSS_PER_HOUR } from './config.js';

const KEY = 'doggame.save.v1';      // never rename: the save must survive app updates
export const SAVE_VERSION = 2;

// Save migrations: each entry upgrades a save from version N to N+1. Never delete old entries.
// Add a new entry (and bump SAVE_VERSION) whenever the save format changes, so players keep
// their dogs across updates instead of losing them.
const MIGRATIONS = {
  1: (s) => { s.home ??= { food: null, water: 100, poops: [] }; s.trophies ??= []; },
};
export function migrate(s, now) {
  s.version ??= 1;
  while (s.version < SAVE_VERSION) { const m = MIGRATIONS[s.version]; if (m) m(s, now); s.version++; }
  // Defensive fill for any missing top-level fields (forward-compatible with new features).
  const d = newGame(now);
  for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
  return s;
}
const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
export { clamp };

export function newGame(now) {
  return {
    version: SAVE_VERSION,
    createdAt: now,
    lastSim: now,
    playerName: '',
    money: 400,            // coins
    pawPoints: 0,          // progression currency earned by contests, fostering, walks
    fosterStars: 0,        // fostering reputation (unlocks more/harder fosters)
    inventory: { kibble: 6, water: 1, brush: 1, shampoo: 3, ball: 1 }, // itemId -> count
    decor: { wallpaper: 'cream', floor: 'wood', rug: null, bed: 'basic' },
    dogs: [],              // dogs in your care: fosters and adopted (see makeDog)
    alumni: [],            // dogs that went to forever homes: { dog, family, homedAt, letters: [] }
    activeDogId: null,
    foster: { nextArrivalAt: now, offers: [] }, // offers: dog seeds waiting to be accepted
    walk: { lastWalkAt: 0, found: [] },
    contest: { day: '', entriesToday: 0, classes: {} }, // classes: { disc: 0, obedience: 0, agility: 0 }
    flags: { introDone: false },
    mail: [],              // { id, at, from, title, body, read, dogId? } letters & notices
    home: { food: null, water: 100, poops: [] },
    trophies: [],
  };
}

let idc = 0;
export function uid(prefix = 'd') { return prefix + Date.now().toString(36) + (idc++).toString(36) + Math.floor(Math.random() * 1e4).toString(36); }

// Create a dog. `seed` may set any field. ageMonths sets the birthday relative to now.
export function makeDog(seed, now) {
  const ageMonths = seed.ageMonths ?? 2;
  return {
    id: seed.id || uid('d'),
    name: seed.name || 'Pup',
    breed: seed.breed || 'mutt',
    sex: seed.sex || (Math.random() < 0.5 ? 'girl' : 'boy'),
    coat: seed.coat || null,          // renderer chooses breed default when null: { base, accent, pattern }
    personality: seed.personality || { energy: Math.random(), cuddly: Math.random(), smart: Math.random(), shy: Math.random() },
    backstory: seed.backstory || '',
    birthAt: now - ageMonths * MS_PER_DOG_MONTH,
    arrivedAt: now,
    status: seed.status || 'foster',  // 'foster' | 'adopted'
    needs: { hunger: 80, thirst: 80, clean: 70, energy: 90, fun: 60 },
    bond: seed.bond ?? 10,            // 0..100 trust/affection with the player
    tricks: {},                        // trickId -> mastery 0..100
    stats: { walks: 0, pets: 0, meals: 0, baths: 0, contests: 0, wins: 0, daysCared: 0 },
    accessory: null,                   // itemId of worn collar/bandana/etc
    readyForHome: false,               // set by fostering logic
  };
}

export function ageMonths(dog, now) { return (now - dog.birthAt) / MS_PER_DOG_MONTH; }
export function stageOf(dog, now) {
  const m = ageMonths(dog, now);
  let s = STAGES[0];
  for (const st of STAGES) if (m >= st.fromMonths) s = st;
  return s;
}
// Continuous growth 0 (newborn) .. 1 (fully grown at 12 months), for the renderer to blend proportions.
export function growthOf(dog, now) { return clamp(ageMonths(dog, now) / 12, 0, 1); }
export function ageLabel(dog, now) {
  const m = Math.floor(ageMonths(dog, now));
  if (m < 12) return `${m} month${m === 1 ? '' : 's'}`;
  const y = Math.floor(m / 12); return `${y} year${y === 1 ? '' : 's'}`;
}

export function activeDog(state) {
  return state.dogs.find(d => d.id === state.activeDogId) || state.dogs[0] || null;
}

// Mood 0..100 derived from needs + bond. Used for animation and UI.
export function moodOf(dog) {
  const n = dog.needs;
  return clamp(0.22 * n.hunger + 0.22 * n.thirst + 0.12 * n.clean + 0.12 * n.energy + 0.17 * n.fun + 0.15 * dog.bond);
}

// Hooks other modules can register to run during simulation (e.g. fostering arrivals, letters).
export const simHooks = [];

// Advance real-time simulation up to `now`. A long gap is lived through in short steps, so time away counts the same as time
// with the app open: a need only costs trust from the hour it runs low, and a dog that grows up in between gets hungry at its new pace.
const STEP_H = 0.25;
// The phone's clock ran ahead and was put right: times saved meanwhile lie in the future. Move them back by as much as the clock,
// so nothing waits for it to catch up. A few minutes are just waited out, and so is a clock from before the game existed (that one is wrong now).
const CLOCK_SLACK = 10 * 60e3, OLDEST_CLOCK = Date.UTC(2026, 0, 1);
function putClockRight(state, now) {
  const top = state.lastSim, by = top - now, tops = [...(state.clockTops || [state.clockTop || 0]).filter(t => t > top), top]; // (put back twice: every time reached so far counts; older saves know only the last one)
  const back = o => { for (const k in o) { if (o[k] > now && typeof o[k] === 'number') o[k] -= by; else if (o[k] && typeof o[k] === 'object') back(o[k]); } };
  // (a dog that was here before gets its real age back)
  for (const d of everyDog(state)) {
    const moved = d.arrivedAt > now; if (moved) d.birthAt -= by;
    d.clockFix = { by: (d.clockFix?.by || 0) + (moved ? by : 0), seen: d.clockFix?.seen ?? d.lastStageSeen };
  }
  back(state); state.clockTop = top; state.clockTops = tops; state.clockFrom = now;
  state.mail?.sort((a, b) => b.at - a.at);
}
const everyDog = state => [...state.dogs, ...(state.alumni || []).map(a => a.dog)];
// The clock is past the old time again. If it jumped there soon after it was put back, it was right before and wrong in between:
// give the dogs their birthdays back, or a puppy would be grown up at once.
const CLOCK_BLIP = 12 * 3600e3;
function clockCaughtUp(state) {
  const blip = state.lastSim < state.clockTop - CLOCK_SLACK && state.lastSim - state.clockFrom < CLOCK_BLIP;
  for (const d of everyDog(state)) {
    if (blip && d.clockFix) { d.birthAt += d.clockFix.by; d.arrivedAt += d.clockFix.by; if (d.clockFix.seen) d.lastStageSeen = d.clockFix.seen; }
    delete d.clockFix;
  }
  delete state.clockFrom;
}
export function simulateTime(state, now) {
  if (state.lastSim - now > CLOCK_SLACK && now > OLDEST_CLOCK) putClockRight(state, now);
  else if (state.clockFrom && now >= state.clockTop) clockCaughtUp(state);
  // (hours up to a time the clock was put back from were already lived through once)
  const dtH = (now - Math.max(state.lastSim, ...(state.clockTops || [state.clockTop || 0]).filter(t => t <= now))) / 3600e3;
  if (!(dtH > 0)) return;
  for (const d of state.dogs) for (let left = dtH; left > 0; left -= STEP_H) {
    const h = Math.min(left, STEP_H);
    // Each dog has its own metabolism: personality and life stage change decay rates (stable per dog).
    const p = d.personality || {}, st = stageOf(d, now - (left - h) * 3600e3).id;
    const rate = {
      hunger: (st === 'puppy' ? 1.2 : st === 'senior' ? 0.85 : 1) * (0.9 + 0.2 * (p.energy ?? 0.5)),
      thirst: 0.9 + 0.25 * (p.energy ?? 0.5),
      clean: 0.8 + 0.4 * (p.energy ?? 0.5),
      energy: st === 'puppy' ? 1.15 : st === 'senior' ? 0.8 : 1,
      fun: 0.8 + 0.4 * (p.energy ?? 0.5),
    };
    for (const k of Object.keys(DECAY_PER_HOUR)) d.needs[k] = clamp(d.needs[k] - DECAY_PER_HOUR[k] * (rate[k] ?? 1) * h);
    // Neglect erodes bond slowly; trust never fully resets. Adopted dogs keep a higher floor.
    if (d.needs.hunger < 15 || d.needs.thirst < 15) {
      const floor = d.status === 'adopted' ? 40 : 15;
      if (d.bond > floor) d.bond = Math.max(floor, d.bond - BOND_LOSS_PER_HOUR * h);
    }
    // Hours spent very hungry or thirsty: after too many the dog hides (see home.js).
    d.lowH = Math.min(d.needs.hunger, d.needs.thirst) < 12 ? (d.lowH || 0) + h : Math.max(0, (d.lowH || 0) - h * 2);
  }
  state.lastSim = now;
  for (const h of simHooks) { try { h(state, now, dtH); } catch (e) { console.error(e); } }
}

export function saveState(state, now) {
  try { state.savedAt = now; localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('save failed', e); }
}
export function loadState() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { return null; }
  if (!raw) return null;
  try { return migrate(JSON.parse(raw), Date.now()); }
  catch (e) {
    // Never silently wipe a save we can't read: keep a backup copy.
    try { localStorage.setItem(KEY + '.backup.' + Date.now(), raw); } catch { }
    console.error('save load failed', e); return null;
  }
}

// Inventory helpers
export function hasItem(state, id) { return (state.inventory[id] || 0) > 0; }
export function addItem(state, id, n = 1) { state.inventory[id] = (state.inventory[id] || 0) + n; }
export function useItem(state, id) { if (!hasItem(state, id)) return false; state.inventory[id]--; return true; }
