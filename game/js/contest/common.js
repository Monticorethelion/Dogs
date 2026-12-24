// Shared contest helpers: save-state bookkeeping, dog ability, rivals, scoring, art and particles.
import { stageOf, clamp } from '../state.js';
import { MS_PER_DOG_MONTH } from '../config.js';
import { BREEDS, defaultCoat } from '../data/breeds.js';
import { ITEMS } from '../data/items.js';
import { ui, PAL, roundRect, text, font } from '../ui.js';
import {
  CONTESTS, CONTEST_TYPES, RIVAL_TIERS, PROMOTE_PODIUMS, ENTRIES_PER_DAY, PRIZE_MONEY, PRIZE_PAW, PLACE_SHARE, PARTICIPATION,
  PLACE_COLORS, PLACE_DARK,
} from './data.js';

export const DISPLAY_FONT = (px) => `800 ${px}px "Baloo 2", "Nunito", system-ui, sans-serif`;

// ---------- RNG ----------
export function makeRng(seed) {
  let a = typeof seed === 'number' ? seed >>> 0 : hashStr(String(seed));
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// ---------- State ----------
export function dayKey(now) { const d = new Date(now); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

export function ensureContestState(state, now) {
  state.contest ??= { day: '', entriesToday: 0, classes: {} };
  const c = state.contest;
  c.classes ??= {}; c.dogClasses ??= {}; c.badStreak ??= {}; c.history ??= [];
  for (const t of CONTEST_TYPES) c.classes[t] ??= 0;
  state.trophies ??= [];
  const key = dayKey(now);
  if (c.day !== key) { c.day = key; c.entriesToday = 0; }
  c.entriesToday ??= 0;           // legacy shared counter (kept for old saves, no longer limits entry)
  if (!c.dogEntries || typeof c.dogEntries !== 'object') c.dogEntries = {};
  if (!c.progress || typeof c.progress !== 'object') c.progress = {};
  return c;
}
// Daily entries are per dog: each dog gets ENTRIES_PER_DAY contest entries a day.
function dogEntry(state, dog, now) {
  const c = ensureContestState(state, now), key = dayKey(now), id = dog ? dog.id : '_';
  let e = c.dogEntries[id];
  if (!e || typeof e !== 'object' || e.day !== key || !isFinite(e.n)) e = c.dogEntries[id] = { day: key, n: 0 };
  return e;
}
export function entriesLeft(state, now, dog) { return dog ? Math.max(0, ENTRIES_PER_DAY - dogEntry(state, dog, now).n) : ENTRIES_PER_DAY; }
export function entriesUsed(state, now, dog) { return dog ? dogEntry(state, dog, now).n : 0; }
export function useEntry(state, dog, now) { const e = dogEntry(state, dog, now); e.n++; ensureContestState(state, now).entriesToday++; return e.n; }
// Promotion progress: podium finishes in the dog's current class.
export function classProgress(state, dog, type) {
  const c = state.contest; c.progress ??= {};
  const p = c.progress[dog.id] ??= {};
  return Math.max(0, Math.min(PROMOTE_PODIUMS, p[type] || 0));
}
export { PROMOTE_PODIUMS };

export function isPuppy(dog, now) { return stageOf(dog, now).id === 'puppy'; }
export function dogClass(state, dog, type) {
  const dc = state.contest.dogClasses[dog.id] ??= {};
  return dc[type] ?? 0;
}
// The class this dog would enter today (puppies stay in the beginner class).
export function entryClass(state, dog, type, now) { return isPuppy(dog, now) ? 0 : dogClass(state, dog, type); }

function syncTopClasses(state) {
  for (const t of CONTEST_TYPES) {
    let m = 0;
    for (const id of Object.keys(state.contest.dogClasses)) m = Math.max(m, state.contest.dogClasses[id][t] || 0);
    state.contest.classes[t] = m;
  }
}

// ---------- Dog ability (0..1-ish multipliers) ----------
export function dogAbility(dog, now) {
  const st = stageOf(dog, now).id;
  const b = BREEDS[dog.breed] || BREEDS.mutt;
  const stageMul = { puppy: 0.66, young: 0.88, adult: 1, senior: 0.8 }[st] ?? 1;
  const energy = clamp(dog.needs?.energy ?? 80) / 100;
  const bond = clamp(dog.bond ?? 30) / 100;
  const pe = dog.personality?.energy ?? 0.5;
  const smart = dog.personality?.smart ?? 0.5;
  const buildMul = { slim: 1.05, medium: 1, sturdy: 0.98, long: 0.9, stocky: 0.86 }[b.build] ?? 1;
  const speed = stageMul * buildMul * (0.78 + 0.22 * energy) * (0.88 + 0.14 * bond) * (0.92 + 0.16 * pe);
  const jump = stageMul * (0.7 + 0.35 * Math.min(1, b.size)) * (0.85 + 0.15 * energy) * (0.9 + 0.15 * pe);
  const focus = (0.55 + 0.25 * bond + 0.2 * smart) * (0.85 + 0.15 * energy);
  return { speed, jump, focus, stage: st, size: b.size };
}

// ---------- Per-dog event skills (0..100), grown by contest runs and practice ----------
export const SKILL_TYPES = ['disc', 'agility'];
export const PRACTICE_FULL = 4;           // practice runs per dog, per event, per day at full gain
export const PRACTICE_TAPER = 0.2;        // gain multiplier after the soft cap
export function dogSkills(dog) {
  if (!dog.skills || typeof dog.skills !== 'object') dog.skills = {};
  for (const k of SKILL_TYPES) if (typeof dog.skills[k] !== 'number' || !isFinite(dog.skills[k])) dog.skills[k] = 0;
  return dog.skills;
}
export function skillOf(dog, type) { return SKILL_TYPES.includes(type) ? clamp(dogSkills(dog)[type], 0, 100) : 0; }
function practiceDay(dog, now) {
  const key = dayKey(now);
  if (!dog.practiceDay || dog.practiceDay.day !== key) dog.practiceDay = { day: key, disc: 0, agility: 0, obedience: 0 };
  return dog.practiceDay;
}
export function practiceRunsToday(dog, type, now) { return practiceDay(dog, now)[type] || 0; }
export function practiceFullLeft(dog, type, now) { return Math.max(0, PRACTICE_FULL - practiceRunsToday(dog, type, now)); }
// quality 0..1 (how well the run went). Contest runs teach more than practice; gains taper as skill rises.
export function gainSkill(dog, type, quality, now, { practice = false } = {}) {
  const before = skillOf(dog, type);
  let mul = 1, tapered = false;
  if (practice) {
    const pd = practiceDay(dog, now);
    if ((pd[type] || 0) >= PRACTICE_FULL) { mul = PRACTICE_TAPER; tapered = true; }
    pd[type] = (pd[type] || 0) + 1;
  }
  if (!SKILL_TYPES.includes(type)) return { type, before: 0, after: 0, gain: 0, tapered };
  const q = clamp(quality ?? 0.5, 0, 1);
  const base = practice ? 2.2 + 2.6 * q : 4 + 4 * q;
  const after = clamp(Math.round((before + base * mul * (1 - before / 135)) * 10) / 10, 0, 100);
  dogSkills(dog)[type] = after;
  return { type, before, after, gain: Math.round((after - before) * 10) / 10, tapered }; // (what was really gained: nothing at 100)
}
// How much a skill multiplies an ability: 0 -> lo, 100 -> hi.
export function skillMul(dog, type, lo, hi) { return lo + (hi - lo) * skillOf(dog, type) / 100; }

// ---------- Rivals ----------
// Neck wear for rivals, so two dogs of the same breed never look identical.
const RIVAL_WEAR = Object.keys(ITEMS).filter(k => ITEMS[k].kind === 'accessory' && ITEMS[k].slot === 'neck' && ITEMS[k].style !== 'sweater');
export function rivalDog(r, now, i = 0, coatIdx = r.coat ?? hashStr(r.dog) % 3, wear = r.wear) {
  const b = BREEDS[r.breed] ? r.breed : 'mutt';
  const acc = wear !== undefined ? wear : RIVAL_WEAR.length ? RIVAL_WEAR[hashStr(r.dog + r.owner) % RIVAL_WEAR.length] : null;
  return {
    id: 'rival_' + r.dog, name: r.dog, breed: b, sex: i % 2 ? 'girl' : 'boy', coat: defaultCoat(b, coatIdx), accessory: ITEMS[acc] ? acc : null,
    personality: { energy: 0.6, cuddly: 0.5, smart: 0.6, shy: 0.2 }, birthAt: now - (16 + (hashStr(r.owner) % 30)) * MS_PER_DOG_MONTH,
    needs: { hunger: 90, thirst: 90, clean: 95, energy: 90, fun: 80 }, bond: 80, tricks: {}, stats: {},
    status: 'adopted', rival: true,
  };
}

// Field of rivals for today, consistent within a day per contest & class.
export function makeField(type, cls, now, extraSeed = '') {
  const rng = makeRng(`${dayKey(now)}|${type}|${cls}|${extraSeed}`);
  const n = 4 + (cls >= 2 ? 1 : 0) + (cls >= 4 ? 1 : 0);
  const tier = RIVAL_TIERS[Math.max(0, Math.min(RIVAL_TIERS.length - 1, cls))];
  // one signature rival per field (they take turns), the rest drawn from the class's regulars
  const sigs = tier.filter(r => r.sig), regs = tier.filter(r => !r.sig);
  const pool = regs.slice();
  const field = [], looks = new Set(), worn = new Set();
  // same-breed rivals get a different coat (when the breed has one) and different neck wear
  const dress = (r, i) => {
    const b = BREEDS[r.breed] ? r.breed : 'mutt', nc = BREEDS[b].coats.length;
    let c = r.coat ?? hashStr(r.dog) % 3;
    for (let k = 0; k < nc && looks.has(b + ':' + (c % nc)); k++) c++;
    looks.add(b + ':' + (c % nc));
    let w = r.wear !== undefined ? r.wear : RIVAL_WEAR[hashStr(r.dog + r.owner) % RIVAL_WEAR.length];
    for (let k = 0; k < RIVAL_WEAR.length && worn.has(w); k++) w = RIVAL_WEAR[(RIVAL_WEAR.indexOf(w) + 1) % RIVAL_WEAR.length];
    worn.add(w);
    return rivalDog(r, now, i, c, w);
  };
  if (sigs.length) {
    const r = sigs[Math.floor(rng() * sigs.length)];
    field.push({ ...r, dogObj: dress(r, 0), result: rivalResult(type, cls, r.skill, rng) });
  }
  for (let i = field.length; i < n && pool.length; i++) {
    const r = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    const res = rivalResult(type, cls, r.skill, rng);
    field.push({ ...r, dogObj: dress(r, i), result: res });
  }
  return field;
}

// Rival results in each event's own units.
export function rivalResult(type, cls, skill, rng) {
  const form = 0.75 + 0.5 * rng();           // today's form
  const k = (0.6 + 0.6 * skill) * form;       // ~0.45 .. 1.45
  if (type === 'disc') {
    const base = [55, 80, 105, 130, 155][cls];
    const score = Math.round(base * (0.55 + 0.45 * k) * 10) / 10;
    return { score, label: `${score.toFixed(1)} pts`, tb: Math.round(score * (0.3 + 0.15 * rng()) * 10) / 10, tbLabel: 'longer best throw' };
  }
  if (type === 'obedience') {
    const max = obedienceMax(cls);
    const frac = clamp([0.5, 0.58, 0.65, 0.72, 0.8][cls] * (0.55 + 0.5 * k), 0.15, 0.93);   // a flawless routine (every cue + full freestyle) always beats the field
    const score = Math.round(max * frac * 2) / 2;
    return { score, label: `${score.toFixed(1)} / ${max}`, tb: Math.floor(rng() * (obedienceTrickCount(cls) + 1)), tbLabel: 'more top marks' };
  }
  // agility: time + faults
  const len = agilityLength(cls);
  const speed = [150, 185, 215, 240, 262][cls] * (0.82 + 0.22 * k);
  const time = len / speed + 1.2 + rng() * 1.2;
  const faults = Math.max(0, Math.round((1.6 - k) * 1.6 * rng()));
  const tm = Math.round(time * 10) / 10;
  return { time: tm, faults, score: -(tm + 5 * faults), label: agilityLabel(tm, faults), tb: Math.floor(rng() * 9), tbLabel: 'more perfect cues' };
}
export function agilityLabel(time, faults) { return faults ? `${(time + 5 * faults).toFixed(1)}s (${faults}F)` : `${time.toFixed(1)}s clear`; }
export function obedienceTrickCount(cls) { return [5, 6, 7, 8, 9][Math.max(0, Math.min(4, cls))]; }
export const FREESTYLE_MAX = 15;   // bonus points available in the free-performance finale
export function obedienceMax(cls) { return obedienceTrickCount(cls) * 10 + FREESTYLE_MAX; }
export function agilityObstacleCount(cls) { return [5, 6, 7, 8, 9][cls]; }
export function agilityLength(cls) { return 420 + agilityObstacleCount(cls) * 330; }

// ---------- Awarding ----------
// result: { score (higher better), label }. Returns a summary for the results screen.
export function settleContest(state, dog, type, cls, result, field, now) {
  const c = ensureContestState(state, now);
  const entrants = [
    { you: true, dog: dog.name, owner: 'You', dogObj: dog, result },
    ...field.map(f => ({ you: false, dog: f.dog, owner: f.owner, dogObj: f.dogObj, result: f.result, sig: !!f.sig })),
  ].sort((a, b) => (b.result.score - a.result.score) || ((b.result.tb ?? 0) - (a.result.tb ?? 0)) || (a.you ? -1 : b.you ? 1 : 0));
  // Tie-breaks: when two neighbours show the same score, say why the higher one placed first.
  for (let i = 0; i + 1 < entrants.length; i++) {
    const a = entrants[i], b = entrants[i + 1];
    if (Math.abs(a.result.score - b.result.score) < 0.05) {
      a.tie = b.tie = true;
      a.tieNote = (a.result.tb ?? 0) !== (b.result.tb ?? 0) ? `tie: ${(a.result.tbLabel || 'judges').replace(/^(more|longer) /, '')} ${a.result.tb} v ${b.result.tb}` : "tie: judges' call";
    }
  }
  const place = entrants.findIndex(e => e.you) + 1;
  const n = entrants.length;
  const money = place <= 3 ? Math.round(PRIZE_MONEY[cls] * PLACE_SHARE[place - 1]) : PARTICIPATION.money;
  const paw = place <= 3 ? Math.round(PRIZE_PAW[cls] * PLACE_SHARE[place - 1]) : PARTICIPATION.paw;
  state.money = (state.money || 0) + money;
  state.pawPoints = (state.pawPoints || 0) + paw;
  dog.stats ??= {}; dog.stats.contests = (dog.stats.contests || 0) + 1;
  if (place === 1) dog.stats.wins = (dog.stats.wins || 0) + 1;
  dog.bond = clamp((dog.bond || 0) + (place <= 3 ? 3 : 1));
  if (dog.needs) dog.needs.fun = clamp(dog.needs.fun + 15);

  const dc = c.dogClasses[dog.id] ??= {};
  const cur = dc[type] ?? 0;
  const streakKey = dog.id + ':' + type;
  let promoted = false, demoted = false, warning = false, heldBack = false;
  const prog = (c.progress[dog.id] ??= {});
  let progress = classProgress(state, dog, type), progressGained = false;
  if (place <= 3) {
    c.badStreak[streakKey] = 0;
    if (isPuppy(dog, now) && cls < cur) heldBack = true;
    else if (cls === cur && cur < 4) {
      if (isPuppy(dog, now) && cur >= 1) heldBack = true;
      else {
        progress = Math.min(PROMOTE_PODIUMS, progress + 1); progressGained = true;
        if (progress >= PROMOTE_PODIUMS) { dc[type] = cur + 1; promoted = true; progress = 0; }
        prog[type] = progress;
      }
    }
  } else if (place >= n - 1 && cls === cur && cur > 0) {
    c.badStreak[streakKey] = (c.badStreak[streakKey] || 0) + 1;
    if (c.badStreak[streakKey] >= 2) { dc[type] = cur - 1; demoted = true; c.badStreak[streakKey] = 0; prog[type] = progress = 0; }
    else warning = true;
  } else c.badStreak[streakKey] = 0;
  syncTopClasses(state);

  let trophy = null;
  if (place <= 3) {
    trophy = { type, cls, place, dog: dog.name, dogId: dog.id, at: now, kind: place === 1 ? 'cup' : 'rosette' };
    state.trophies.push(trophy);
  }
  c.history.push({ type, cls, place, of: n, dogId: dog.id, at: now });
  if (c.history.length > 40) c.history.splice(0, c.history.length - 40);
  const rival = field.find(f => f.sig) || null;
  const rivalPlace = rival ? entrants.findIndex(e => e.sig) + 1 : 0;
  return { entrants, place, n, money, paw, promoted, demoted, warning, heldBack, trophy, newClass: dc[type], cls, type,
    progress, progressGained, need: PROMOTE_PODIUMS, rival, rivalPlace };
}

// The signature rival's podium line, chosen by where the rival actually placed.
export function rivalLine(rv, rivalPlace, place) {
  if (!rv) return '';
  if (rivalPlace === 1) return rv.win || rv.beat;
  if (rivalPlace < place) return rv.beat;
  if (place === 1 && rv.youWon) return rv.youWon;
  return rv.lost;
}
export function ordinal(n) { return n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th'); }

// ---------- Particles ----------
export class Particles {
  constructor() { this.list = []; }
  confetti(x, y, n = 80, spread = 1) {
    if (ui.reduceMotion) return;
    const cols = [PAL.coral, PAL.butter, PAL.sky, PAL.sage, PAL.rose, PAL.lilac, '#ffffff'];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2 * spread, v = 250 + Math.random() * 420;
      this.list.push({ k: 'conf', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6, vr: (Math.random() - 0.5) * 14,
        w: 7 + Math.random() * 6, h: 4 + Math.random() * 4, c: cols[i % cols.length], life: 3 + Math.random() * 1.5, t: 0 });
    }
  }
  rain(W, n = 60) {
    for (let i = 0; i < n; i++) this.confetti(Math.random() * W, -20 - Math.random() * 200, 1, 0.3);
  }
  burst(x, y, kind = 'star', n = 10, color) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 80 + Math.random() * 180;
      this.list.push({ k: kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, r: 0, vr: (Math.random() - 0.5) * 6, s: 8 + Math.random() * 8, c: color, life: 0.8 + Math.random() * 0.5, t: 0 });
    }
  }
  dust(x, y, n = 4) {
    for (let i = 0; i < n; i++) this.list.push({ k: 'dust', x: x + (Math.random() - 0.5) * 20, y, vx: (Math.random() - 0.5) * 50, vy: -20 - Math.random() * 40, s: 5 + Math.random() * 6, life: 0.5 + Math.random() * 0.3, t: 0 });
  }
  text(x, y, str, color = PAL.terracotta, size = 30) { this.list.push({ k: 'text', x, y, vx: 0, vy: -50, str, c: color, s: size, life: 1.4, t: 0 }); }
  update(dt) {
    for (const p of this.list) {
      p.t += dt;
      if (p.k === 'conf') { p.vy += 520 * dt; p.vx *= (1 - 1.8 * dt); p.vy *= (1 - 1.8 * dt); p.x += p.vx * dt + Math.sin(p.t * 6 + p.w) * 30 * dt; }
      else if (p.k === 'text') { p.vy *= (1 - 2 * dt); p.x += p.vx * dt; }
      else { p.vy += (p.k === 'dust' ? -10 : 160) * dt; p.x += p.vx * dt; }
      p.y += p.vy * dt; p.r += (p.vr || 0) * dt;
    }
    this.list = this.list.filter(p => p.t < p.life);
  }
  draw(ctx, ox = 0) {
    for (const p of this.list) {
      const a = Math.min(1, (p.life - p.t) * 2.5);
      ctx.save(); ctx.globalAlpha = a; ctx.translate(p.x - ox, p.y);
      if (p.k === 'conf') { ctx.rotate(p.r); ctx.scale(1, Math.abs(Math.cos(p.t * 8 + p.w))); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); }
      else if (p.k === 'dust') { ctx.fillStyle = 'rgba(200,170,130,0.55)'; ctx.beginPath(); ctx.arc(0, 0, p.s * (0.6 + p.t), 0, 7); ctx.fill(); }
      else if (p.k === 'text') {
        const s = p.t < 0.15 ? 0.6 + p.t / 0.15 * 0.5 : 1.1 - Math.min(0.1, (p.t - 0.15));
        ctx.scale(s, s); text(ctx, p.str, 0, 0, { size: p.s, color: p.c, stroke: { color: '#fff', width: 7 } });
      } else { ctx.rotate(p.r); star(ctx, 0, 0, p.s, p.c || PAL.butter); }
      ctx.restore();
    }
  }
}

export function star(ctx, x, y, r, color) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const rr = i % 2 ? r * 0.45 : r, a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fillStyle = color; ctx.fill();
}

// ---------- Art: trophies, rosettes, discs, people ----------
export function drawTrophy(ctx, x, y, s = 1, place = 1, t = 0) {
  const c = PLACE_COLORS[place - 1] || PLACE_COLORS[0], d = PLACE_DARK[place - 1] || PLACE_DARK[0];
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.lineJoin = 'round';
  // base
  ctx.fillStyle = '#7a4a2b'; roundRect(ctx, -22, -12, 44, 14, 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#9b6234'; roundRect(ctx, -16, -22, 32, 11, 3); ctx.fill(); ctx.stroke();
  // stem
  ctx.fillStyle = d; ctx.beginPath(); ctx.moveTo(-6, -22); ctx.lineTo(-4, -36); ctx.lineTo(4, -36); ctx.lineTo(6, -22); ctx.closePath(); ctx.fill(); ctx.stroke();
  // handles
  ctx.strokeStyle = d; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(-22, -58, 10, Math.PI * 0.5, Math.PI * 1.5); ctx.stroke();
  ctx.beginPath(); ctx.arc(22, -58, 10, -Math.PI * 0.5, Math.PI * 0.5); ctx.stroke();
  // cup
  ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa;
  const g = ctx.createLinearGradient(-24, 0, 24, 0); g.addColorStop(0, d); g.addColorStop(0.35, c); g.addColorStop(0.6, '#fff8d8'); g.addColorStop(1, d);
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-24, -74); ctx.lineTo(24, -74); ctx.quadraticCurveTo(24, -38, 0, -36); ctx.quadraticCurveTo(-24, -38, -24, -74); ctx.closePath(); ctx.fill(); ctx.stroke();
  // paw emblem
  ctx.fillStyle = d; ctx.beginPath(); ctx.ellipse(0, -52, 5, 4.5, 0, 0, 7); ctx.fill();
  for (const [px, py] of [[-6, -58], [-2, -61], [2, -61], [6, -58]]) { ctx.beginPath(); ctx.arc(px, py, 2, 0, 7); ctx.fill(); }
  // glint
  const gl = (Math.sin(t * 2.2) + 1) / 2;
  ctx.globalAlpha = 0.6 + 0.4 * gl; star(ctx, 13, -66, 5 + 2 * gl, '#ffffff');
  ctx.restore();
}

export function drawRosette(ctx, x, y, s = 1, place = 2, t = 0) {
  const c = place === 1 ? '#4a7fd8' : place === 2 ? '#ef8a6a' : '#9cc5a1';
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(Math.sin(t * 1.7 + place) * 0.05);
  ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; ctx.lineJoin = 'round';
  // tails
  for (const sx of [-1, 1]) {
    ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(sx * 4, 4); ctx.lineTo(sx * 16, 40); ctx.lineTo(sx * 9, 34); ctx.lineTo(sx * 4, 42); ctx.lineTo(sx * -4, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  // frill
  ctx.fillStyle = c; ctx.beginPath();
  for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI * 2, r = i % 2 ? 19 : 23; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r - 8); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff6ea'; ctx.beginPath(); ctx.arc(0, -8, 13, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PLACE_COLORS[place - 1] || PAL.butter; ctx.beginPath(); ctx.arc(0, -8, 9, 0, 7); ctx.fill();
  text(ctx, String(place), 0, -7, { size: 13, color: PAL.cocoa });
  ctx.restore();
}

export function drawDisc(ctx, x, y, r = 14, tilt = 0.35, spin = 0, color = '#ef6a5a') {
  ctx.save(); ctx.translate(x, y); ctx.rotate(tilt * 0.3);
  ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.beginPath(); ctx.ellipse(0, 3, r, r * 0.38, 0, 0, 7); ctx.fill();
  ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.38, 0, 0, 7); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = '#8f2f24'; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, -1, r * 0.6, r * 0.2, 0, spin, spin + 2); ctx.stroke();
  ctx.restore();
}

// A simple, original, chibi-style person. look: { skin, hair, shirt, hat }
export function drawPerson(ctx, x, y, { s = 1, look = {}, facing = 1, arm = 0, arm2 = 0.3, mouth = 'smile', bob = 0, t = 0, blink = true } = {}) {
  const skin = look.skin || '#f1c9a5', hair = look.hair || '#5a3d31', shirt = look.shirt || PAL.sky;
  ctx.save(); ctx.translate(x, y + bob); ctx.scale(s * facing, s);
  ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // shadow
  ctx.fillStyle = 'rgba(59,42,34,0.18)'; ctx.beginPath(); ctx.ellipse(0, 0, 26, 7, 0, 0, 7); ctx.fill();
  // legs
  ctx.fillStyle = '#4b5a78';
  roundRect(ctx, -13, -36, 11, 36, 5); ctx.fill(); ctx.stroke(); roundRect(ctx, 2, -36, 11, 36, 5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PAL.cocoa; roundRect(ctx, -15, -6, 15, 7, 3); ctx.fill(); roundRect(ctx, 1, -6, 15, 7, 3); ctx.fill();
  // back arm
  const armDraw = (ang, front) => {
    ctx.save(); ctx.translate(front ? 12 : -12, -70); ctx.rotate(ang);
    ctx.fillStyle = shirt; roundRect(ctx, -6, -4, 12, 30, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(0, 30, 6, 0, 7); ctx.fill(); ctx.stroke();
    ctx.restore();
  };
  armDraw(arm2, false);
  // body
  ctx.fillStyle = shirt; ctx.beginPath(); ctx.moveTo(-18, -34); ctx.quadraticCurveTo(-20, -78, 0, -80); ctx.quadraticCurveTo(20, -78, 18, -34); ctx.closePath(); ctx.fill(); ctx.stroke();
  if (look.hat === 'bowtie') { ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.moveTo(0, -74); ctx.lineTo(-8, -79); ctx.lineTo(-8, -69); ctx.closePath(); ctx.moveTo(0, -74); ctx.lineTo(8, -79); ctx.lineTo(8, -69); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  // head
  ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(0, -104, 25, 0, 7); ctx.fill(); ctx.stroke();
  // hair
  ctx.fillStyle = hair;
  ctx.beginPath(); ctx.arc(0, -108, 25, Math.PI * 1.02, Math.PI * 1.98); ctx.quadraticCurveTo(12, -116, -2, -112); ctx.quadraticCurveTo(-14, -110, -25, -104); ctx.closePath(); ctx.fill(); ctx.stroke();
  if (look.hat === 'bun') { ctx.beginPath(); ctx.arc(-6, -132, 10, 0, 7); ctx.fill(); ctx.stroke(); }
  if (look.hat === 'cap' || look.hat === 'visor') {
    ctx.fillStyle = look.hat === 'cap' ? PAL.coral : PAL.white;
    ctx.beginPath(); ctx.arc(0, -110, 25, Math.PI, Math.PI * 2); ctx.closePath(); if (look.hat === 'cap') { ctx.fill(); ctx.stroke(); }
    ctx.beginPath(); ctx.ellipse(18, -111, 18, 5, 0.1, 0, 7); ctx.fill(); ctx.stroke();
  }
  if (look.hat === 'headset') { ctx.strokeStyle = '#333'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, -106, 27, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(22, -98); ctx.quadraticCurveTo(22, -86, 10, -88); ctx.stroke(); ctx.strokeStyle = PAL.cocoa; }
  // face
  const bl = blink && (t % 3.7) < 0.12;
  ctx.fillStyle = PAL.ink;
  if (bl) { ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(3, -103); ctx.lineTo(9, -103); ctx.moveTo(14, -103); ctx.lineTo(20, -103); ctx.stroke(); }
  else { ctx.beginPath(); ctx.arc(6, -103, 3, 0, 7); ctx.arc(17, -103, 3, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(239,138,106,0.45)'; ctx.beginPath(); ctx.arc(-1, -95, 4.5, 0, 7); ctx.arc(22, -95, 4, 0, 7); ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.ink; ctx.beginPath();
  if (mouth === 'open') { ctx.fillStyle = '#8a3b2e'; ctx.ellipse(12, -92, 4, 4, 0, 0, 7); ctx.fill(); }
  else if (mouth === 'flat') { ctx.moveTo(8, -92); ctx.lineTo(16, -92); ctx.stroke(); }
  else { ctx.arc(12, -95, 5, 0.2, Math.PI - 0.2); ctx.stroke(); }
  ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa;
  armDraw(arm, true);
  ctx.restore();
}

// Sky with soft gradient and drifting clouds.
export function drawSky(ctx, W, h, t, top = '#9fd3f0', bottom = '#fdf0dc', camX = 0) {
  const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(1, bottom);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, h);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 6; i++) {
    const cx = ((i * 197 + t * (8 + i * 2) - camX * 0.15) % (W + 260) + W + 260) % (W + 260) - 130, cy = 60 + (i * 53) % (h * 0.45);
    cloud(ctx, cx, cy, 0.7 + (i % 3) * 0.25);
  }
}
export function cloud(ctx, x, y, s) {
  ctx.beginPath(); ctx.arc(x, y, 22 * s, 0, 7); ctx.arc(x + 26 * s, y - 10 * s, 26 * s, 0, 7); ctx.arc(x + 54 * s, y, 20 * s, 0, 7); ctx.rect(x, y, 54 * s, 20 * s * 0.9); ctx.fill();
}

// Bunting flags strung across the top.
export function drawBunting(ctx, x0, x1, y, sag = 26, t = 0, cols = [PAL.coral, PAL.butter, PAL.sky, PAL.sage, PAL.rose]) {
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x0, y); ctx.quadraticCurveTo((x0 + x1) / 2, y + sag * 2, x1, y); ctx.stroke();
  const n = Math.floor((x1 - x0) / 34);
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, px = x0 + (x1 - x0) * u, py = y + sag * 2 * 2 * u * (1 - u) * 1;
    const sw = Math.sin(t * 2 + i) * 2;
    ctx.fillStyle = cols[i % cols.length]; ctx.beginPath(); ctx.moveTo(px - 11, py); ctx.lineTo(px + 11, py); ctx.lineTo(px + sw, py + 22); ctx.closePath(); ctx.fill();
    ctx.lineWidth = 1.5; ctx.stroke();
  }
}

// A row of cheering spectators (simple heads + shoulders), for backdrops.
export function drawCrowd(ctx, x0, x1, y, t, excite = 0, seed = 1) {
  const rng = makeRng(seed);
  const skins = ['#f1c9a5', '#c98e68', '#8a5a3c', '#e6b48f', '#f3d2b3', '#5e3b28'];
  const shirts = [PAL.coral, PAL.sky, PAL.butter, PAL.sage, PAL.lilac, PAL.rose, '#6f8fc9', '#e3a05b'];
  for (let x = x0; x < x1; x += 30) {
    const j = rng(), hop = excite > 0 ? Math.max(0, Math.sin(t * 9 + j * 20)) * 8 * excite : Math.sin(t * 1.5 + j * 9) * 1.2;
    const px = x + j * 12, py = y - hop + (rng() * 8);
    ctx.fillStyle = shirts[Math.floor(rng() * shirts.length)];
    ctx.beginPath(); ctx.ellipse(px, py + 16, 15, 14, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = skins[Math.floor(rng() * skins.length)];
    ctx.beginPath(); ctx.arc(px, py - 4, 10, 0, 7); ctx.fill();
    if (excite > 0.3 && j > 0.5) { ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(px - 10, py + 6); ctx.lineTo(px - 16, py - 14 - hop); ctx.moveTo(px + 10, py + 6); ctx.lineTo(px + 16, py - 14 - hop); ctx.stroke(); }
  }
}

// Speech bubble anchored to a point (tail points down-left/right toward it).
export function speech(ctx, x, y, str, { w = 260, size = 22, tail = 'down', tx = null, color = PAL.white } = {}) {
  ctx.font = font(size); const tw = Math.min(w, ctx.measureText(str).width + 36);
  const bh = size + 26, bx = x - tw / 2, by = y - bh;
  ctx.save();
  ctx.fillStyle = 'rgba(59,42,34,0.18)'; roundRect(ctx, bx, by + 5, tw, bh, 18); ctx.fill();
  ctx.fillStyle = color; roundRect(ctx, bx, by, tw, bh, 18); ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
  const ax = tx ?? x;
  ctx.beginPath(); ctx.moveTo(ax - 10, by + bh - 1.5); ctx.lineTo(ax + (tail === 'left' ? -18 : 6), by + bh + 16); ctx.lineTo(ax + 10, by + bh - 1.5);
  ctx.fillStyle = color; ctx.fill(); ctx.stroke();
  ctx.fillRect(ax - 8.5, by + bh - 4, 17, 4);
  text(ctx, str, x, by + bh / 2 + 1, { size, maxWidth: tw - 24 });
  ctx.restore();
}

// Venue badge icon (drawn in hub cards and headers).
export function venueIcon(ctx, type, x, y, s = 1, t = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  if (type === 'disc') { drawDisc(ctx, 0, Math.sin(t * 3) * 2, 20, 0.2, t * 4); }
  else if (type === 'obedience') { drawRosette(ctx, 0, 2, 0.8, 1, t); }
  else {
    ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa;
    ctx.fillStyle = '#fff'; ctx.fillRect(-20, -14, 5, 30); ctx.strokeRect(-20, -14, 5, 30); ctx.fillRect(15, -14, 5, 30); ctx.strokeRect(15, -14, 5, 30);
    ctx.fillStyle = PAL.coral; roundRect(ctx, -24, -8, 48, 7, 3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillRect(-12, -8, 8, 7); ctx.fillRect(4, -8, 8, 7);
  }
  ctx.restore();
}

export function classLabel(type, cls) { return CONTESTS[type].classes[cls]; }
