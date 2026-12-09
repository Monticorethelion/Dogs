// Builds the "walk track" from a drawn route: world positions of landmarks and the events along the way.
import { edgeLen, edgeKey, placeAt, rng } from './town.js';
import { themeAt, lampXs, DOOR_X } from './street.js';
import { NEIGHBOURS, CAFE_REGULAR, FOSTER_VOLUNTEER } from './people.js';
import { ITEMS } from '../data/items.js';

export const PX_PER_UNIT = 4.2;   // world pixels per map unit
const PRIORITY = { water: 4, park: 5, bench: 4, friend: 3, gift: 3, find: 3, poop: 3.5, puddle: 1, sniff: 1, pull: 1, gross: 1, ambient: 0.5 };
// Random (filler) events allowed per walk, per type, so no beat gets old. Spots and landmarks don't count.
export const CAP = { sniff: 3, pull: 1, puddle: 2, gross: 1, find: 2, friend: 1, ambient: 9 };
export const AMBIENT = ['lamp', 'bird', 'wave', 'cat', 'leaves'];
const START_X = 300, END_PAD = 240;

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
// opts.from: only make events after this world x (used when a fork re-routes the rest of a walk);
// opts.prior: events already on the walk (count toward the per-type caps and keep their spacing).
export function buildTrack(route, spots, used, stage, seed, opts = {}) {
  const r = rng(seed);
  const from = opts.from || 0, prior = opts.prior || [];
  const nodeX = [0];
  for (let i = 1; i < route.length; i++) nodeX.push(nodeX[i - 1] + edgeLen(route[i - 1], route[i]) * PX_PER_UNIT);
  const total = nodeX[nodeX.length - 1];
  const landmarks = [];
  route.forEach((n, i) => { const p = placeAt[n]; if (p) landmarks.push({ x: nodeX[i], theme: p.theme, name: p.name, place: p.id, idx: i }); });
  const street = { total, landmarks };
  const lo = Math.max(START_X, from), hi = total - END_PAD;
  let events = [];
  const npcPool = NEIGHBOURS.slice().sort(() => r() - 0.5);
  const nextNpc = () => npcPool.shift() || NEIGHBOURS[Math.floor(r() * NEIGHBOURS.length)];
  const add = (e) => events.push({ done: false, ...e, pri: e.pri ?? PRIORITY[e.type] });
  // landmark moments (the baker's biscuits, Market Lane, the café regular...) are the reason to walk a
  // route: they outrank everything else, and other events shift or drop around them
  const addFixed = (e) => { if (!prior.some(o => o.lm === e.lm) && (e.door ?? e.x) >= from) add({ ...e, fixed: true, pri: 6 }); };

  // landmark events
  const seen = new Set();
  for (const l of landmarks) {
    if (l.idx === 0 || l.idx === route.length - 1 || seen.has(l.place)) continue;
    seen.add(l.place);
    if (l.place === 'park') add({ type: 'park', x: l.x + 60, place: l.name });
    else if ((l.place === 'hill' || l.place === 'pond') && !events.some(e => e.type === 'bench' && Math.abs(e.x - l.x) < 1600)) add({ type: 'bench', x: l.x + 170, place: l.name });
    else if (l.place === 'cafe') {
      // the café keeps a water bowl out front for thirsty dogs, and its regular is usually about
      addFixed({ lm: 'cafe_water', type: 'water', x: l.x - 40 });
      addFixed({ lm: l.place, type: 'friend', x: l.x + 210, npc: CAFE_REGULAR, cafe: true });
    }
    else if (l.place === 'foster') addFixed({ lm: l.place, type: 'friend', x: l.x + 200, npc: FOSTER_VOLUNTEER });
    // treat tosses come from a visible person at the door: the dog stops a little before it
    else if (l.place === 'bakery') addFixed({ lm: l.place, type: 'gift', x: l.x + DOOR_X.bakery - 250, door: l.x + DOOR_X.bakery, who: 'baker', item: 'treat', n: 2, text: 'Two biscuits for a good pup!' });
    else if (l.place === 'beach') addFixed({ lm: l.place, type: 'find', x: l.x + 170, item: has('shell') ? 'shell' : pickFind('beach', r) });
    else if (l.place === 'shop') addFixed({ lm: l.place, type: 'gift', x: l.x + DOOR_X.shop - 250, door: l.x + DOOR_X.shop, who: 'bramble', market: true, item: 'treat', n: 1, text: 'One for the road, sweetie!' });
  }
  // sparkle-paw spots on the streets we walk. Never dropped: a spot near either end is pulled inside the walk.
  const usedHere = new Set();
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    for (const s of spots) {
      if (used.has(s.id) || usedHere.has(s.id) || edgeKey(s.a, s.b) !== edgeKey(a, b)) continue;
      usedHere.add(s.id);
      const tt = s.a === a ? s.t : 1 - s.t;
      const x = clampX(nodeX[i - 1] + (nodeX[i] - nodeX[i - 1]) * tt, lo, hi), th = themeAt(street, x);
      const base = { x, spotId: s.id, hiddenSpot: s.hidden, pri: 4.5 };
      if (s.kind === 'friend') add({ ...base, type: 'friend', npc: nextNpc() });
      else if (s.kind === 'toy') add({ ...base, type: 'find', item: pickToy(r) });
      else if (s.kind === 'treat') add({ ...base, type: 'find', item: 'treat' });
      else add({ ...base, type: 'find', item: pickFind(th, r) });
    }
  }
  // poop (one guaranteed on longer walks, two on very long ones), counting any that already happened
  const priorPoops = prior.filter(e => e.type === 'poop').length;
  if (total > 1400 && priorPoops < 1) add({ type: 'poop', x: Math.max(lo + 200, total * (0.35 + r() * 0.25)) });
  if (total > 5200 && priorPoops < 2) add({ type: 'poop', x: Math.max(lo + 900, total * (0.78 + r() * 0.08)) });

  // little moments in between: weighted, capped per type, and never the same opening twice in a row
  // ambient kinds may come round twice in a walk (never back to back)
  const count = {}, ambN = {}, amb = { has: (k) => (ambN[k] || 0) >= 2 || lastAmb === k, add: (k) => { ambN[k] = (ambN[k] || 0) + 1; lastAmb = k; } };
  let lastAmb = null;
  for (const e of prior) { if (e.rand) count[e.type] = (count[e.type] || 0) + 1; if (e.type === 'ambient') amb.add(e.kind); }
  const pup = stage === 'puppy';
  const W8 = { sniff: pup ? 0.2 : 0.16, pull: pup ? 0.12 : 0.09, puddle: 0.1, gross: 0.07, find: 0.08, friend: 0.06, ambient: 0.34 };
  const canAmb = (k, x, th) => !amb.has(k) && (k === 'lamp' ? !!nearLamp(street, x) : (k === 'wave' || k === 'cat') ? th === 'houses' : true);
  const pickType = (x, th) => {
    const opts = Object.entries(W8).filter(([t]) => (count[t] || 0) < CAP[t] && !(th === 'beach' && (t === 'gross' || t === 'puddle')) && (t !== 'ambient' || AMBIENT.some(k => canAmb(k, x, th))));
    const sum = opts.reduce((a, [, w]) => a + w, 0) + 0.1;
    let v = r() * sum;
    for (const [t, w] of opts) { if ((v -= w) < 0) return t; }
    return null;
  };
  // keep events apart, preferring important ones; nothing right at the start or end.
  // Landmark moments are placed first and are never dropped: they may slide a little (a gift stays near
  // its door), and if the walk starts/ends right at the landmark they are pulled just inside the walk.
  for (const e of events) if (e.fixed) {
    const lo2 = e.door != null ? Math.max(lo, e.door - 340) : lo, hi2 = e.door != null ? Math.min(hi, e.door - 120) : hi;
    e.x = clampX(e.x, Math.min(lo2, hi2), Math.max(lo2, hi2));
  }
  events = events.filter(e => e.fixed || (e.x >= lo && e.x <= hi)).sort((a, b) => b.pri - a.pri || a.x - b.x);
  const kept = [];
  const big = (e) => e.type === 'friend' || e.type === 'park' || e.type === 'bench';
  const gapOf = (e, o) => {
    if (e.fixed && o.fixed) return 200; // two landmarks side by side (café → bakery): they happen one after the other anyway
    const amb = e.type === 'ambient' || o.type === 'ambient', b = big(e) || big(o); return amb ? (b ? 260 : 150) : (b ? 400 : 220);
  };
  const near = prior.filter(e => e.x > lo - 600);
  for (const e of events) {
    const fixed = e.fixed || ((PRIORITY[e.type] >= 4 || e.pri >= 4) && !e.spotId && e.type !== 'poop');
    const tries = e.fixed ? [0, 1, -1, 2, -2, 3, -3].map(k => k * 50) : fixed ? [0] : e.spotId ? [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, 6, 7].map(k => k * 130) : e.kind === 'lamp' ? [0] : [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, 6].map(k => k * 240);
    let placed = false;
    for (const off of tries) {
      const x = e.x + off;
      if (x < lo || x > hi) continue;
      if (e.door != null && (x > e.door - 120 || x < e.door - 360)) continue;
      if (kept.concat(near).some(k => Math.abs(k.x - x) < gapOf(e, k))) continue;
      e.x = x; kept.push(e); placed = true; break;
    }
    // a landmark or a promised spot is never silently dropped: squeeze it in after its neighbour
    if (!placed && (e.spotId || e.fixed)) kept.push(e);
  }
  // fill the quiet stretches between them with little moments
  const makeEv = (t, x, th) => {
    const ev = { x, rand: true, done: false, type: t, pri: PRIORITY[t] };
    if (t === 'ambient') {
      const ks = AMBIENT.filter(k => canAmb(k, x, th)).sort(() => r() - 0.5);
      if (!ks.length) return null;
      ev.kind = ks[0]; if (ev.kind === 'lamp') ev.x = nearLamp(street, x);
    } else if (t === 'pull') ev.critter = r() < 0.5 ? 'squirrel' : 'cat';
    else if (t === 'puddle') ev.lane = r() < 0.5 ? 0 : (r() < 0.5 ? -0.6 : 0.6);
    else if (t === 'find') ev.item = r() < 0.25 ? 'treat' : pickFind(th, r);
    else if (t === 'friend') ev.npc = nextNpc();
    return ev;
  };
  const free = (e) => e.x >= lo && e.x <= hi && !kept.concat(near).some(k => Math.abs(k.x - e.x) < gapOf(e, k));
  const opening = from === 0;
  let fx = opening ? 320 + r() * 160 : lo + 100 + r() * 160, nFill = 0;
  while (fx < hi - 100) {
    const th = themeAt(street, fx);
    // the walk opens with a gentle, varied beat (something to look at), never a leash fight
    const t = opening && nFill === 0 ? 'ambient' : pickType(fx, th);
    let ev = t ? makeEv(t, fx, th) : null;
    if (ev && !free(ev)) ev = (count.ambient || 0) < CAP.ambient ? makeEv('ambient', fx, th) : null;
    if (ev && free(ev)) {
      kept.push(ev); count[ev.type] = (count[ev.type] || 0) + 1; if (ev.type === 'ambient') amb.add(ev.kind);
      nFill++; fx = ev.x + 165 + r() * 110;
    } else fx += 70;
  }
  kept.sort((a, b) => a.x - b.x);
  return { street, events: kept, nodeX, total };
}
const clampX = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
function nearLamp(street, x) {
  const ls = lampXs(street, x - 260, x + 260);
  let best = null; for (const l of ls) if (best == null || Math.abs(l - x) < Math.abs(best - x)) best = l;
  return best;
}
