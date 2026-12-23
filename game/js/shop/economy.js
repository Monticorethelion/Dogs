// Shop economy: ownership, unlocks, prices, daily deal, buy and sell. Pure logic on game.state.
import { ITEMS, shopOf, sellValue, wearSlot, isWearing } from '../data/items.js';

export function ensureShopState(state) {
  state.inventory ??= {};
  state.decor ??= { wallpaper: 'cream', floor: 'wood', rug: null, bed: 'basic' };
  state.shop ??= {};
  state.shop.bought ??= 0;
  state.shop.sold ??= 0;
  state.shop.spent ??= 0;
  state.shop.earned ??= 0;
  state.shop.dealBought ??= '';   // dayKey of the last daily deal bought (one per day)
  state.shop.seen ??= {};         // itemId -> true once inspected (for the "new" sparkle)
  state.shop.swapped ??= 0;       // rare items traded at Mags' cart
  for (const d of state.dogs || []) migrateWear(d);
}

// Two outfit slots: dog.headwear (bows, hats) and dog.accessory (collars, bandanas, knits).
// Old saves kept head items in dog.accessory: move them to headwear (and stray neck items back).
export function migrateWear(dog) {
  if (!dog) return;
  if (dog.headwear === undefined) dog.headwear = null;
  const a = ITEMS[dog.accessory], h = ITEMS[dog.headwear];
  if (a && a.kind === 'accessory' && a.slot === 'head') { if (!dog.headwear || (h && h.slot !== 'head')) { const old = dog.headwear; dog.headwear = dog.accessory; dog.accessory = old && ITEMS[old] && ITEMS[old].slot !== 'head' ? old : null; } else dog.accessory = null; }
  const h2 = ITEMS[dog.headwear];
  if (h2 && h2.kind === 'accessory' && h2.slot !== 'head') { if (!dog.accessory) dog.accessory = dog.headwear; dog.headwear = null; }
}
// Put an accessory on (in its own slot) or take it off. Returns true if now worn.
export function toggleWear(dog, id) {
  const k = wearSlot(id);
  if (dog[k] === id) { dog[k] = null; return false; }
  dog[k] = id; return true;
}

export function dayKey(now) {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// Items on sale in a shop (sorted by unlock, then price). Starter decor is listed (shown as owned).
export function shopItems(shopId) {
  return Object.keys(ITEMS).filter(id => shopOf(id) === shopId && ITEMS[id].kind !== 'water')
    .sort((a, b) => (ITEMS[a].unlock || 0) - (ITEMS[b].unlock || 0) || ITEMS[a].price - ITEMS[b].price);
}

// One discounted item per real day, seeded by the date. Only items the player has unlocked, and for
// new players only everyday-priced things (so the first deal is something you can actually buy):
//   paw points < 30 -> list price <= 90;  < 120 -> <= 200;  otherwise anything unlocked.
const DEAL_POOL = Object.keys(ITEMS).filter(id => shopOf(id) && !ITEMS[id].starter && ITEMS[id].price >= 25);
export function dealPool(state) {
  const pp = state ? (state.pawPoints || 0) : 0;
  const cap = pp < 30 ? 90 : pp < 120 ? 200 : Infinity;
  const pool = DEAL_POOL.filter(id => (ITEMS[id].unlock || 0) <= pp && ITEMS[id].price <= cap);
  return pool.length ? pool : DEAL_POOL.filter(id => !ITEMS[id].unlock);
}
export function dailyDeal(now, state) {
  const key = dayKey(now), h = hash('deal:' + key), pool = dealPool(state);
  // (once bought, the deal stays what it was: new paw points change the pool)
  const sold = state?.shop?.dealBought === key && state.shop.dealId, id = ITEMS[sold] ? sold : pool[h % pool.length];
  const off = [25, 30, 35, 40][(h >>> 8) % 4];
  const it = ITEMS[id];
  return { id, off, day: key, price: Math.max(1, Math.round(it.price * (100 - off) / 100)), was: it.price };
}

export function isUnlocked(state, id) { return (state.pawPoints || 0) >= (ITEMS[id]?.unlock || 0); }
export function ownedCount(state, id) {
  const n = state.inventory[id] || 0;
  return ITEMS[id]?.starter ? Math.max(1, n) : n;
}
// List price, or firstPrice while you own none (the starter disc), or today's deal: whichever is lowest.
export function basePrice(state, id) {
  const it = ITEMS[id];
  return it.firstPrice != null && ownedCount(state, id) <= 0 ? Math.min(it.firstPrice, it.price) : it.price;
}
export function isFirstPrice(state, id) { return basePrice(state, id) < ITEMS[id].price; }
export function priceOf(state, id, now) {
  const d = dailyDeal(now, state), base = basePrice(state, id);
  if (d.id === id && state.shop?.dealBought !== d.day) return Math.min(base, d.price);
  return base;
}
export function isDealToday(state, id, now) { const d = dailyDeal(now, state); return d.id === id && state.shop?.dealBought !== d.day; }
// Accessories, decor and reusable gear: one is enough (buying more is allowed only for consumables).
export function isOneOff(id) { const it = ITEMS[id]; return it.kind === 'accessory' || it.kind === 'decor' || !!it.reusable; }

// Buying several of a consumable at once: the deal (if any) applies to the first, then 10% off the lot.
export const BULK_OFF = 10;
export function batchPrice(state, id, n, now) {
  const p0 = priceOf(state, id, now), sum = p0 + (n - 1) * ITEMS[id].price;
  return n > 1 ? Math.round(sum * (100 - BULK_OFF) / 100) : sum;
}
export function buyBatch(state, id, n, now) {
  const c = canBuy(state, id, now);
  if (!c.ok) return c;
  if (isOneOff(id)) n = 1;
  const total = batchPrice(state, id, n, now);
  if ((state.money || 0) < total) return { ok: false, reason: 'money', price: total };
  if (isDealToday(state, id, now)) { state.shop.dealBought = dayKey(now); state.shop.dealId = id; }
  state.money -= total;
  state.inventory[id] = (state.inventory[id] || 0) + n;
  state.shop.bought += n; state.shop.spent += total;
  return { ok: true, reason: null, price: total, n };
}

// ---------- Mags' swaps: rare items traded for walk finds, rotating daily (seeded by the date) ----------
export const RARE_IDS = Object.keys(ITEMS).filter(id => ITEMS[id].rare && ITEMS[id].swap);
// Today's offers: [featured, second]. Same for everyone all day; never the same pair two days running.
export function swapOffers(now, n = 2) {
  const key = dayKey(now), h = hash('swap:' + key), L = RARE_IDS.length;
  const day = Math.floor(new Date(key + 'T12:00:00').getTime() / 86400000);
  const a = (day * 3 + (h % 2)) % L;            // walks through every rare item over the days
  const out = [RARE_IDS[a]];
  for (let k = 1; out.length < Math.min(n, L); k++) { const b = (a + 4 + (h >>> 4) % 3 + k - 1) % L; if (!out.includes(RARE_IDS[b])) out.push(RARE_IDS[b]); }
  return out;
}
export function swapNeeds(state, id) {
  const sw = ITEMS[id]?.swap || {};
  return Object.entries(sw).map(([fid, need]) => ({ id: fid, need, have: state.inventory[fid] || 0 }));
}
export function canSwap(state, id, now) {
  if (!ITEMS[id]?.rare) return { ok: false, reason: 'na' };
  if (!swapOffers(now).includes(id)) return { ok: false, reason: 'gone' };
  if (ownedCount(state, id) > 0) return { ok: false, reason: 'owned' };
  const short = swapNeeds(state, id).filter(r => r.have < r.need);
  if (short.length) return { ok: false, reason: 'finds', short };
  return { ok: true, reason: null };
}
export function swap(state, id, now) {
  const c = canSwap(state, id, now); if (!c.ok) return c;
  for (const r of swapNeeds(state, id)) { state.inventory[r.id] -= r.need; if (state.inventory[r.id] <= 0) delete state.inventory[r.id]; }
  state.inventory[id] = 1; state.shop.swapped = (state.shop.swapped || 0) + 1;
  return c;
}

// Returns { ok, reason: 'locked'|'owned'|'money'|null, price }
export function canBuy(state, id, now) {
  const it = ITEMS[id], price = priceOf(state, id, now);
  if (!it || !shopOf(id)) return { ok: false, reason: 'na', price };
  if (!isUnlocked(state, id)) return { ok: false, reason: 'locked', price };
  if (isOneOff(id) && ownedCount(state, id) > 0) return { ok: false, reason: 'owned', price };
  if ((state.money || 0) < price) return { ok: false, reason: 'money', price };
  return { ok: true, reason: null, price };
}
export function buy(state, id, now) {
  const c = canBuy(state, id, now);
  if (!c.ok) return c;
  if (isDealToday(state, id, now)) { state.shop.dealBought = dayKey(now); state.shop.dealId = id; }
  state.money -= c.price;
  state.inventory[id] = (state.inventory[id] || 0) + 1;
  state.shop.bought++; state.shop.spent += c.price;
  return c;
}

// What can be sold, and whether the last one is in use (worn by a dog / placed in the home).
export function inUse(state, id) {
  const it = ITEMS[id];
  if (it.kind === 'accessory') return state.dogs.some(d => isWearing(d, id));
  if (it.kind === 'decor') return state.decor[it.slot] === it.decor;
  return false;
}
export function sellableIds(state, which /* 'found' | 'spare' */) {
  return Object.keys(state.inventory).filter(id => {
    const it = ITEMS[id]; if (!it || (state.inventory[id] || 0) <= 0 || sellValue(id) <= 0) return false;
    return which === 'found' ? it.kind === 'found' : it.kind !== 'found';
  }).sort((a, b) => sellValue(b) - sellValue(a));
}
export function canSell(state, id) {
  if ((state.inventory[id] || 0) <= 0 || sellValue(id) <= 0) return false;
  // keep the last one of something in use
  if (state.inventory[id] === 1 && inUse(state, id)) return false;
  return true;
}
export function sell(state, id) {
  if (!canSell(state, id)) return 0;
  const v = sellValue(id);
  state.inventory[id]--;
  if (state.inventory[id] <= 0) delete state.inventory[id];
  state.money += v; state.shop.sold++; state.shop.earned += v;
  return v;
}

// How to earn: shown when you are short of coins or an item is still locked (buttons go to the scene).
// Numbers match contest/data.js (Beginner 1st: 120 coins + 8 paw), foster/logic.js (60-300 coins,
// 40-120 paw per home) and training/learn.js (paw points when a trick becomes known / reliable).
export const EARN_TIPS = {
  coins: [
    { scene: 'contest', label: 'Contests', icon: 'trophy', short: 'Win: about +120', line: 'Win a Beginner contest: about +120 coins' },
    { scene: 'walk', label: 'Walk', icon: 'paw', short: 'Finds to sell', line: 'Walks find treasures: sell them to Mags' },
    { scene: 'foster', label: 'Foster', icon: 'heart', short: '+60 to 300', line: 'Foster a pup into a loving home: +60 to 300 coins' },
  ],
  paw: [
    { scene: 'contest', label: 'Contests', icon: 'trophy', short: 'Up to +8 a win', line: 'Contests: up to +8 paw points a win (Beginner)' },
    { scene: 'training', label: 'Tricks', icon: 'star', short: 'Learn a trick', line: 'Tricks: paw points every time one is learned' },
    { scene: 'foster', label: 'Foster', icon: 'heart', short: '+40 to 120', line: 'Fostering: +40 to 120 paw points per happy home' },
  ],
};
