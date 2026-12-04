// Builds the "walk track" from a drawn route: world positions of landmarks and the events along the way.
import { edgeLen, edgeKey, placeAt, rng } from './town.js';
import { themeAt } from './street.js';
import { NEIGHBOURS, CAFE_REGULAR, FOSTER_VOLUNTEER } from './people.js';
import { ITEMS } from '../data/items.js';

export const PX_PER_UNIT = 4.2;   // world pixels per map unit
const PRIORITY = { park: 5, bench: 4, friend: 3, gift: 3, find: 3, poop: 3.5, puddle: 1, sniff: 1, pull: 1, gross: 1 };

const has = (id) => !!ITEMS[id];
function foundItems() { return Object.entries(ITEMS).filter(([, v]) => v.kind === 'found').map(([id]) => id); }
function pickFind(theme, r) {
  const pool = foundItems();
  const themed = { beach: ['shell', 'sea_glass'], park: ['pinecone', 'feather', 'acorn'], hill: ['pinecone', 'feather', 'acorn'], pond: ['feather', 'shell'], garden: ['acorn', 'feather'] }[theme] || [];
  const opts = themed.filter(has);
  if (opts.length && r() < 0.65) return opts[Math.floor(r() * opts.length)];
  if (has('old_coin') && r() < 0.18) return 'old_coin';
  const any = pool.filter(id => id !== 'old_coin');
  return any.length ? any[Math.floor(r() * any.length)] : (pool[0] || 'treat');
}
function pickToy(r) { const t = ['ball', 'squeaky', 'rope', 'disc'].filter(has); return t.length ? t[Math.floor(r() * t.length)] : 'treat'; }

// route: node ids; spots: today's spots; used: Set of used spot ids; stage: 'puppy'|'young'|'adult'|'senior'
export function buildTrack(route, spots, used, stage, seed) {
  const r = rng(seed);
  const nodeX = [0];
  for (let i = 1; i < route.length; i++) nodeX.push(nodeX[i - 1] + edgeLen(route[i - 1], route[i]) * PX_PER_UNIT);
  const total = nodeX[nodeX.length - 1];
  const landmarks = [];
  route.forEach((n, i) => { const p = placeAt[n]; if (p) landmarks.push({ x: nodeX[i], theme: p.theme, name: p.name, place: p.id, idx: i }); });
  const street = { total, landmarks };
  let events = [];
  const npcPool = NEIGHBOURS.slice().sort(() => r() - 0.5);
  const nextNpc = () => npcPool.shift() || NEIGHBOURS[Math.floor(r() * NEIGHBOURS.length)];
  const add = (e) => events.push({ done: false, ...e, pri: e.pri ?? PRIORITY[e.type] });

  // landmark events
  const seen = new Set();
  for (const l of landmarks) {
    if (l.idx === 0 || l.idx === route.length - 1 || seen.has(l.place)) continue;
    seen.add(l.place);
    if (l.place === 'park') add({ type: 'park', x: l.x + 60, place: l.name });
    else if ((l.place === 'hill' || l.place === 'pond') && !events.some(e => e.type === 'bench' && Math.abs(e.x - l.x) < 1600)) add({ type: 'bench', x: l.x + 170, place: l.name });
    else if (l.place === 'cafe') add({ type: 'friend', x: l.x + 210, npc: CAFE_REGULAR, pri: 4 });
    else if (l.place === 'foster') add({ type: 'friend', x: l.x + 200, npc: FOSTER_VOLUNTEER, pri: 4 });
    else if (l.place === 'bakery') add({ type: 'gift', x: l.x + 64, item: 'treat', n: 2, text: 'The baker tossed out two biscuits!' });
    else if (l.place === 'beach') add({ type: 'find', x: l.x + 170, item: has('shell') ? 'shell' : pickFind('beach', r), pri: 4 });
    else if (l.place === 'shop') add({ type: 'gift', x: l.x + 40, item: 'treat', n: 1, text: 'The shopkeeper waves and slips you a treat.' });
  }
  // "?" spots on the streets we walk
  const usedHere = new Set();
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    for (const s of spots) {
      if (used.has(s.id) || usedHere.has(s.id) || edgeKey(s.a, s.b) !== edgeKey(a, b)) continue;
      usedHere.add(s.id);
      const tt = s.a === a ? s.t : 1 - s.t;
      const x = nodeX[i - 1] + (nodeX[i] - nodeX[i - 1]) * tt, th = themeAt(street, x);
      const base = { x, spotId: s.id, hiddenSpot: s.hidden, pri: 4 };
      if (s.kind === 'friend') add({ ...base, type: 'friend', npc: nextNpc() });
      else if (s.kind === 'toy') add({ ...base, type: 'find', item: pickToy(r) });
      else if (s.kind === 'treat') add({ ...base, type: 'find', item: 'treat' });
      else add({ ...base, type: 'find', item: pickFind(th, r) });
    }
  }
  // poop (one guaranteed on longer walks, two on very long ones)
  if (total > 1400) add({ type: 'poop', x: total * (0.35 + r() * 0.25) });
  if (total > 5200) add({ type: 'poop', x: total * (0.78 + r() * 0.08) });
  // little moments in between
  const pup = stage === 'puppy';
  for (let x = 480; x < total - 400; x += 300 + r() * 110) {
    const v = r();
    const th = themeAt(street, x);
    if (v < (pup ? 0.3 : 0.24)) add({ type: 'sniff', x });
    else if (v < (pup ? 0.5 : 0.4)) add({ type: 'pull', x, critter: r() < 0.5 ? 'squirrel' : 'cat' });
    else if (v < 0.5) add({ type: 'puddle', x, lane: r() < 0.5 ? 0 : (r() < 0.5 ? -0.6 : 0.6) });
    else if (v < 0.57 && th !== 'beach') add({ type: 'gross', x });
    else if (v < 0.64) add({ type: 'find', x, item: r() < 0.25 ? 'treat' : pickFind(th, r) });
    else if (v < 0.7) add({ type: 'friend', x, npc: nextNpc() });
  }
  // keep events apart, preferring important ones; nothing right at the start or end
  events = events.filter(e => e.x > 360 && e.x < total - 260).sort((a, b) => b.pri - a.pri || a.x - b.x);
  const kept = [];
  const big = (e) => e.type === 'friend' || e.type === 'park' || e.type === 'bench';
  for (const e of events) {
    const gap = (o) => (big(e) || big(o)) ? 520 : 300;
    const fixed = e.spotId || PRIORITY[e.type] >= 4 || e.pri >= 4 && e.type !== 'poop';
    const tries = fixed ? [0] : [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, 6].map(k => k * 240);
    for (const off of tries) {
      const x = e.x + off;
      if (x < 360 || x > total - 260) continue;
      if (kept.some(k => Math.abs(k.x - x) < gap(k))) continue;
      e.x = x; kept.push(e); break;
    }
  }
  kept.sort((a, b) => a.x - b.x);
  return { street, events: kept, nodeX, total };
}
