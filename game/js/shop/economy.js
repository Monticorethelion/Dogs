// Shop economy: ownership, unlocks, prices, daily deal, buy and sell. Pure logic on game.state.
import { ITEMS, shopOf, sellValue } from '../data/items.js';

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

// One discounted item per real day, seeded by the date: same deal all day for everyone.
const DEAL_POOL = Object.keys(ITEMS).filter(id => shopOf(id) && !ITEMS[id].starter && ITEMS[id].price >= 25 && (ITEMS[id].unlock || 0) <= 120);
export function dailyDeal(now) {
  const key = dayKey(now), h = hash('deal:' + key);
  const id = DEAL_POOL[h % DEAL_POOL.length];
  const off = [25, 30, 35, 40][(h >>> 8) % 4];
  const it = ITEMS[id];
  return { id, off, day: key, price: Math.max(1, Math.round(it.price * (100 - off) / 100)), was: it.price };
}

export function isUnlocked(state, id) { return (state.pawPoints || 0) >= (ITEMS[id]?.unlock || 0); }
export function ownedCount(state, id) {
  const n = state.inventory[id] || 0;
  return ITEMS[id]?.starter ? Math.max(1, n) : n;
}
export function priceOf(state, id, now) {
  const d = dailyDeal(now);
  if (d.id === id && state.shop?.dealBought !== d.day) return d.price;
  return ITEMS[id].price;
}
export function isDealToday(state, id, now) { const d = dailyDeal(now); return d.id === id && state.shop?.dealBought !== d.day; }
// Accessories, decor and reusable gear: one is enough (buying more is allowed only for consumables).
export function isOneOff(id) { const it = ITEMS[id]; return it.kind === 'accessory' || it.kind === 'decor' || !!it.reusable; }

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
  if (isDealToday(state, id, now)) state.shop.dealBought = dayKey(now);
  state.money -= c.price;
  state.inventory[id] = (state.inventory[id] || 0) + 1;
  state.shop.bought++; state.shop.spent += c.price;
  return c;
}

// What can be sold, and whether the last one is in use (worn by a dog / placed in the home).
export function inUse(state, id) {
  const it = ITEMS[id];
  if (it.kind === 'accessory') return state.dogs.some(d => d.accessory === id);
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
