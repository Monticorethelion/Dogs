// Scene: shop. "Market Lane" shopping street with three shops (Bramble's Pantry, Velvet Ribbon,
// Burrow & Bloom), Mags' Swap & Sell cart (daily rare swaps for walk finds + selling), a daily deal
// board, the wallet HUD and the bag view.
// Params: game.go('shop', { shop: 'pantry'|'boutique'|'home', mode: 'street'|'sell'|'bag', tab: 'swap'|'found'|'spare', item: itemId })
import { game } from '../game.js';
import { ui, PAL, text, wrapText, icon, roundRect, font } from '../ui.js';
import { drawNav, NAV_H } from '../nav.js';
import { W, H } from '../config.js';
import { audio } from '../audio.js';
import { ITEMS, shopOf, sellValue, wearSlot, wornIds, isWearing } from '../data/items.js';
import { activeDog } from '../state.js';
import { drawDog, dogBounds, dogAnchors } from '../dog/render.js';
import { drawItemArt, PREVIEW_H, drawWickerBasket } from '../shop/art.js';
import { roomLayout, depthScale, drawRoomBack, drawBed as roomBed, drawBowl, drawBasket, drawLighting, drawLamp } from '../room.js';
import { SHOPS, greeting, drawKeeper, drawFacade, drawCart, drawDealBoard, bunting, lampPost, speech, dfont, tree, planterRow, skyDressing, pigeons } from '../shop/street.js';
import { ensureShopState, shopItems, dailyDeal, isUnlocked, ownedCount, priceOf, isDealToday, isOneOff, canBuy, buy, buyBatch, batchPrice, BULK_OFF, sellableIds, canSell, sell, inUse, dayKey, swapOffers, swapNeeds, canSwap, swap, toggleWear, isFirstPrice, EARN_TIPS } from '../shop/economy.js';

const INK = PAL.cocoa;
const TOP = 88;            // HUD height
const OUTFIT_H = 132;      // bag: 'Wearing now' strip of dog portraits
const DETAIL_FOOT = 168;   // card space under the text: notice slot + buttons + 'Need X more'
const EARN_H = 70;        // 'how to earn' button row in the item card
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const KIND_LABEL = { food: 'Food', treat: 'Treat', water: 'Water', grooming: 'Grooming', toy: 'Toy', accessory: 'Accessory', decor: 'Home decor', found: 'Walk find' };
const SLOT_LABEL = { wallpaper: 'Walls', floor: 'Floor', rug: 'Rug', bed: 'Bed' };
const BAG_TABS = [['all', 'All'], ['eat', 'Food'], ['care', 'Care'], ['toy', 'Toys'], ['style', 'Style'], ['home', 'Home'], ['found', 'Finds']];
const bagGroup = (it) => it.kind === 'food' || it.kind === 'treat' || it.kind === 'water' ? 'eat' : it.kind === 'grooming' ? 'care' : it.kind === 'accessory' ? 'style' : it.kind === 'decor' ? 'home' : it.kind;

function hit(r, p) { return r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }
function ell(ctx, x, y, rx, ry) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); }
function padlock(ctx, x, y, s, c = INK) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 20, s / 20);
  ctx.lineWidth = 3; ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(0, -4, 6, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = c; roundRect(ctx, -9, -4, 18, 14, 3); ctx.fill(); ctx.fillStyle = '#fff'; ell(ctx, 0, 2, 2, 2.4); ctx.fill();
  ctx.restore();
}
function bagGlyph(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 28, s / 28); ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.arc(0, -6, 6, Math.PI, 0); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-12, -6); ctx.lineTo(12, -6); ctx.lineTo(14, 12); ctx.quadraticCurveTo(0, 15, -14, 12); ctx.closePath(); ctx.fillStyle = PAL.terracotta; ctx.fill(); ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = PAL.butter; ell(ctx, 0, 3, 4, 4); ctx.fill();
  ctx.restore();
}
// A button-looking shape we hit-test ourselves (used inside scrolled lists).
function fakeButton(ctx, r, label, { color = PAL.coral, textColor = PAL.white, size = 18, down = false, disabled = false } = {}) {
  const dy = down ? 3 : 0;
  if (!down) { ctx.fillStyle = 'rgba(59,42,34,0.25)'; roundRect(ctx, r.x, r.y + 4, r.w, r.h, 14); ctx.fill(); }
  ctx.fillStyle = disabled ? '#d9cfc5' : color; roundRect(ctx, r.x, r.y + dy, r.w, r.h, 14); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.28)'; roundRect(ctx, r.x + 5, r.y + dy + 3, r.w - 10, r.h * 0.36, 9); ctx.fill();
  text(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + dy + 1, { size, color: disabled ? PAL.cocoa : textColor, maxWidth: r.w - 12 });
}

export const shop = {
  mode: 'street', shopId: 'pantry', tab: 'all', bagTab: 'all', sellTab: 'found',
  scroll: 0, scrollV: 0, maxScroll: 0, drag: null, cells: [], rows: [],
  detail: null, parts: [], floats: [], money: 0, moneyFlash: 0, pawFlash: 0,
  mood: 'wave', moodT: 0, line: '', lineT: 0, trans: null, press: null, dogTap: 0,

  enter(params = {}) {
    ensureShopState(game.state);
    this.parts = []; this.floats = []; this.closeDetail(); this.notice = null; this.trans = null; this.drag = null;
    this.money = game.state.money;
    if (params.mode === 'sell') this.sellTab = params.tab || 'swap';
    this.setMode(params.mode || (params.shop ? 'store' : 'street'), params.shop || 'pantry');
    if (params.item && ITEMS[params.item]) {
      const s = shopOf(params.item); if (s && !params.mode) this.setMode('store', s);
      this.openDetail(params.item);
    }
    audio.music && audio.music('shop');
  },
  exit() { this.closeDetail(); },

  setMode(mode, shopId) {
    this.mode = mode; if (shopId) this.shopId = shopId;
    this.scroll = 0; this.scrollV = 0;
    if (mode === 'store') this.tab = SHOPS[this.shopId].tabs[0][0];
    const key = mode === 'sell' ? 'sell' : mode === 'store' ? this.shopId : null;
    if (key) this.say(greeting(key, new Date(game.now()).getHours()), 'wave');
  },
  say(line, mood = 'idle', dur = 1.4) { this.line = line; this.lineT = 0; this.mood = mood; this.moodT = dur; },
  keeperKey() { return this.mode === 'sell' ? 'sell' : this.shopId; },

  // ---------------- update ----------------
  update(dt) {
    const st = game.state;
    if (st.money !== this.money) { const d = st.money - this.money; this.money += Math.sign(d) * Math.max(1, Math.min(Math.abs(d), Math.abs(d) * dt * 6)); if (Math.abs(st.money - this.money) < 1) this.money = st.money; }
    this.moneyFlash = Math.max(0, this.moneyFlash - dt); this.pawFlash = Math.max(0, this.pawFlash - dt); this.needFlash = Math.max(0, (this.needFlash || 0) - dt);
    if (this.notice) { this.notice.t += dt; if (this.notice.t >= this.notice.dur) this.notice = null; }
    this.lineT += dt; this.moodT -= dt; if (this.moodT <= 0) this.mood = 'idle';
    this.dogTap = Math.max(0, this.dogTap - dt); this.bagBump = Math.max(0, (this.bagBump || 0) - dt * 3);
    if (this.detail) { this.detail.t += dt; this.detail.shake = Math.max(0, this.detail.shake - dt * 1.6); this.detail.pop = Math.max(0, (this.detail.pop || 0) - dt * 2.5); }
    if (!this.drag) { this.scroll += this.scrollV * dt; this.scrollV *= Math.pow(0.04, dt); if (Math.abs(this.scrollV) < 5) this.scrollV = 0; }
    if (this.scroll < 0) { this.scroll += (0 - this.scroll) * Math.min(1, dt * 12); if (!this.drag) this.scrollV = 0; }
    if (this.scroll > this.maxScroll) { this.scroll += (this.maxScroll - this.scroll) * Math.min(1, dt * 12); if (!this.drag) this.scrollV = 0; }
    for (const p of this.parts) {
      p.life -= dt; p.age = (p.age || 0) + dt;
      if (p.target) { const u = ease(p.age / p.dur); p.x = p.sx + (p.target.x - p.sx) * u; p.y = p.sy + (p.target.y - p.sy) * u - Math.sin(u * Math.PI) * p.arc; if (p.age >= p.dur && !p.done) { p.done = true; p.life = 0; p.onArrive && p.onArrive(); } }
      else { p.vy += (p.g ?? 900) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot = (p.rot || 0) + (p.vr || 0) * dt; }
    }
    this.parts = this.parts.filter(p => p.life > 0);
    for (const f of this.floats) f.t += dt; this.floats = this.floats.filter(f => f.t < 1.4);
    if (this.trans) {
      this.trans.t += dt;
      if (!this.trans.switched && this.trans.t >= 0.32) { this.trans.switched = true; this.trans.go(); }
      if (this.trans.t >= 0.7) this.trans = null;
    }
  },

  // ---------------- input ----------------
  onDown(p) {
    if (this.trans) return;
    if (this.detail) return;
    this.press = null;
    const area = this.listArea();
    if (area && p.y >= area.y0 && p.y <= area.y1) { this.drag = { y0: p.y, x0: p.x, last: p.y, moved: false, s0: this.scroll, tPrev: performance.now() }; this.scrollV = 0; this.press = { p }; return; }
    if (this.mode === 'street') this.press = { target: this.streetTarget(p), p };
  },
  onMove(p) {
    const d = this.drag; if (!d) return;
    if (Math.abs(p.y - d.y0) > 10) d.moved = true;
    if (d.moved) {
      const now = performance.now(), dy = p.y - d.last, dtm = Math.max(1, now - d.tPrev);
      let s = d.s0 - (p.y - d.y0);
      if (s < 0) s *= 0.4; if (s > this.maxScroll) s = this.maxScroll + (s - this.maxScroll) * 0.4;
      this.scroll = s; this.scrollV = -dy / dtm * 1000 * 0.9; d.last = p.y; d.tPrev = now;
    }
  },
  onUp(p) {
    const d = this.drag; this.drag = null;
    const press = this.press; this.press = null;
    if (this.trans || this.detail) return;
    if (d) { if (!d.moved) this.tapList(p); return; }
    if (this.mode === 'street' && press) { const t = this.streetTarget(p); if (t && t === press.target) this.tapStreet(t, p); }
  },
  onBack() {
    if (this.detail) { this.closeDetail(); return true; }
    if (this.mode !== 'street') { this.back(); return true; }
    return false;
  },
  back() {
    if (this.mode === 'bag' && this.prevMode && this.prevMode !== 'street') { const m = this.prevMode; this.prevMode = null; this.transition(W / 2, TOP, PAL.paper, () => { const tab = this.tab; this.setMode(m); this.tab = tab; }); }
    else this.goStreet();
  },

  goStreet() { this.transition(W / 2, TOP, PAL.paper, () => this.setMode('street')); },
  transition(x, y, color, go) { if (this.trans) return; this.trans = { t: 0, x, y, color, go, switched: false }; },

  // ---------------- street ----------------
  streetLayout() {
    const avail = H - NAV_H - TOP;
    const fh = Math.max(310, Math.min(470, avail * 0.5));
    // tall phones: give spare height to a dressed-up sky band above the roofs (not to empty pavement)
    const natural = (H - NAV_H) - (TOP + 44 + fh + 34);
    const extra = Math.max(0, Math.min(160, natural - 360));
    const fy = TOP + 44 + extra;
    const fw = 172, gap = (W - 3 * fw) / 4;
    const facades = ['pantry', 'boutique', 'home'].map((id, i) => ({ id, x: gap + i * (fw + gap), y: fy, w: fw, h: fh }));
    const walkY = fy + fh;               // sidewalk top
    const plazaY = walkY + 34;
    const bottom = H - NAV_H;
    const plazaH = bottom - plazaY;
    const ch = Math.max(200, Math.min(340, plazaH - 30));
    const cart = { x: 10, y: bottom - ch - 22, w: 220, h: ch };
    const bh = Math.max(200, Math.min(280, plazaH * 0.72));
    const board = { x: W - 162, y: bottom - bh - 12, w: 152, h: bh };
    const dog = { x: 312, y: bottom - 26 };
    return { facades, walkY, plazaY, cart, board, dog, bottom, fh, extra };
  },
  streetTarget(p) {
    const L = this.streetLayout();
    for (const f of L.facades) if (hit({ x: f.x, y: f.y - 20, w: f.w, h: f.h + 20 }, p)) return f.id;
    if (hit(L.cart, p)) return 'sell';
    if (hit(L.board, p)) return 'deal';
    const dg = activeDog(game.state);
    if (dg && Math.abs(p.x - L.dog.x) < 80 && p.y > L.dog.y - 170 && p.y < L.dog.y + 10) return 'dog';
    return null;
  },
  tapStreet(t, p) {
    const L = this.streetLayout();
    if (t === 'pantry' || t === 'boutique' || t === 'home') {
      audio.play('pop'); const f = L.facades.find(f => f.id === t);
      this.transition(f.x + f.w * 0.84, f.y + f.h * 0.75, SHOPS[t].interior, () => this.setMode('store', t));
    } else if (t === 'sell') { audio.play('pop'); this.transition(L.cart.x + L.cart.w / 2, L.cart.y + L.cart.h / 2, SHOPS.sell.interior, () => { this.sellTab = 'swap'; this.setMode('sell'); }); }
    else if (t === 'deal') {
      const d = dailyDeal(game.now(), game.state); audio.play('pop');
      this.transition(L.board.x + L.board.w / 2, L.board.y + 60, SHOPS[shopOf(d.id)].interior, () => { this.setMode('store', shopOf(d.id)); this.openDetail(d.id); });
    } else if (t === 'dog') {
      this.dogTap = 1.2; audio.play('yip');
      for (let i = 0; i < 5; i++) this.parts.push({ kind: 'heart', x: L.dog.x + (Math.random() - 0.5) * 50, y: L.dog.y - 100, vx: (Math.random() - 0.5) * 80, vy: -160 - Math.random() * 80, g: 120, life: 1.2, max: 1.2, size: 16 + Math.random() * 8 });
    }
  },
  drawStreet(ctx) {
    const t = game.time, L = this.streetLayout(), st = game.state;
    // sky
    const g = ctx.createLinearGradient(0, 0, 0, L.walkY); g.addColorStop(0, '#9fd3ef'); g.addColorStop(1, '#fdf0dc');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, L.walkY);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 4; i++) { const cx = ((i * 190 + t * (8 + i * 3)) % (W + 160)) - 80, cy = TOP + 18 + (i % 2) * 26; ell(ctx, cx, cy, 34, 12); ctx.fill(); ell(ctx, cx + 18, cy - 8, 20, 12); ctx.fill(); ell(ctx, cx - 16, cy - 4, 16, 9); ctx.fill(); }
    if (L.extra > 0) skyDressing(ctx, TOP + 2, L.facades[0].y - 34, t, W);
    // distant rooftops
    ctx.fillStyle = '#d8c3e6'; ctx.beginPath(); ctx.moveTo(0, L.facades[0].y + 120);
    for (let x = 0; x <= W; x += 45) { const hh = 40 + ((x * 37) % 50); ctx.lineTo(x, L.facades[0].y + 120 - hh); ctx.lineTo(x + 22, L.facades[0].y + 104 - hh); ctx.lineTo(x + 45, L.facades[0].y + 120 - hh); }
    ctx.lineTo(W, L.walkY); ctx.lineTo(0, L.walkY); ctx.closePath(); ctx.fill();
    // bunting between shops
    bunting(ctx, L.facades[0].x + L.facades[0].w - 6, L.facades[0].y + 40, L.facades[1].x + 6, L.facades[1].y + 40, 20, t, 3);
    bunting(ctx, L.facades[1].x + L.facades[1].w - 6, L.facades[1].y + 40, L.facades[2].x + 6, L.facades[2].y + 40, 20, t + 1, 3);
    const isLocked = (id) => !isUnlocked(st, id);
    for (const f of L.facades) drawFacade(ctx, f.id, f.x, f.y, f.w, f.h, t, { pressed: this.press && this.press.target === f.id, keeperMood: ((t + f.x * 0.01) % 9) < 1.2 ? 'wave' : 'idle', isLocked });
    // sidewalk + plaza
    ctx.fillStyle = '#e5d6c3'; ctx.fillRect(0, L.walkY, W, L.bottom - L.walkY);
    ctx.fillStyle = '#d3c1aa'; ctx.fillRect(0, L.walkY, W, 8);
    ctx.strokeStyle = 'rgba(90,61,49,0.16)'; ctx.lineWidth = 2;
    for (let y = L.walkY + 8, r = 0; y < L.bottom; y += 26, r++) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); for (let x = (r % 2) * 22; x < W; x += 44) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 26); ctx.stroke(); } }
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; for (let i = 0; i < 30; i++) { ell(ctx, (i * 97) % W, L.walkY + 20 + (i * 61) % (L.bottom - L.walkY - 20), 8, 3); ctx.fill(); }
    // pigeons pecking in the open plaza
    if (L.cart.y - L.walkY > 120) pigeons(ctx, [[150, L.walkY + 92, 1], [196, L.walkY + 104, -1], [440, L.walkY + 86, -1]], t);
    // planters along the shop fronts, a shady tree and the lamp
    if (L.bottom - L.walkY > 380) planterRow(ctx, L.walkY + 40, t);
    tree(ctx, 352, L.bottom - 60, Math.max(110, Math.min(250, (L.bottom - 110 - L.walkY) / 1.15)), t);
    // street name sign
    ctx.save(); ctx.translate(W / 2, L.walkY + 4);
    ctx.fillStyle = '#3f6a8a'; roundRect(ctx, -92, 0, 184, 32, 8); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; roundRect(ctx, -86, 4, 172, 24, 6); ctx.stroke();
    ctx.font = dfont(19); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('MARKET LANE', 0, 17);
    ctx.restore();

    lampPost(ctx, 248, L.bottom - 20, Math.max(120, Math.min(260, (L.bottom - L.walkY) * 0.55)), t);
    // cart & deal board
    drawCart(ctx, L.cart.x, L.cart.y, L.cart.w, L.cart.h, t, { pressed: this.press && this.press.target === 'sell', mood: ((t + 3) % 7) < 1 ? 'wave' : 'idle' });
    const rare = swapOffers(game.now())[0];
    { const rx = L.cart.x + L.cart.w - 58, ry = L.cart.y + L.cart.h * 0.3 + Math.sin(t * 2) * 3;
      drawItemArt(ctx, rare, rx, ry, 62, { t, bob: false });
      ctx.save(); ctx.translate(rx, ry + 34); ctx.rotate(-0.08); ctx.fillStyle = PAL.butter; roundRect(ctx, -34, -11, 68, 22, 8); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
      text(ctx, 'SWAP ME', 0, 1, { size: 12.5, weight: 900 }); ctx.restore(); }
    const finds = sellableIds(st, 'found').reduce((a, id) => a + st.inventory[id], 0);
    if (finds) { const bx = L.cart.x + 26, by = L.cart.y + L.cart.h * 0.42; const pul = 1 + Math.sin(t * 5) * 0.08; ctx.save(); ctx.translate(bx, by); ctx.scale(pul, pul); ell(ctx, 0, 0, 16, 16); ctx.fillStyle = PAL.coral; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke(); text(ctx, String(finds), 0, 1, { size: 16, color: '#fff' }); ctx.restore(); }
    const deal = dailyDeal(game.now(), st);
    drawDealBoard(ctx, L.board.x, L.board.y, L.board.w, L.board.h, t, deal, ITEMS[deal.id].name, { pressed: this.press && this.press.target === 'deal', bought: st.shop.dealBought === deal.day });
    // the active dog waits on the pavement
    const dg = activeDog(st);
    if (dg) {
      const happy = this.dogTap > 0;
      const o = { x: L.dog.x, y: L.dog.y, scale: 0.62, facing: -1, pose: happy ? 'jump' : 'sit', t, expression: happy ? 'excited' : 'happy', tailWag: happy ? 1 : 0.6, lookAt: { x: L.board.x, y: L.board.y + 80 }, now: game.now() };
      o.scale = 0.9;
      if (happy) o.y -= Math.abs(Math.sin(this.dogTap * 8)) * 10;
      drawDog(ctx, dg, o);
      // outfit tag: what the pup is wearing today
      // outfit tags: what the pup is wearing today (head item and neck item each get a tag)
      const hb = dogAnchors(dg, o).head;
      wornIds(dg).forEach((wid, k) => {
        const tx = hb.x - 54 - k * 50, ty = hb.y - 34 + k * 30 + Math.sin(t * 2 + k) * 2;
        ctx.save(); ctx.globalAlpha = 0.96;
        ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(tx + 14, ty + 16); ctx.lineTo(hb.x - 8, hb.y - 6 + k * 18); ctx.stroke();
        ell(ctx, tx, ty, 22, 22); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2.5; ctx.stroke();
        drawItemArt(ctx, wid, tx, ty - 1, 32, { bob: false, t });
        ctx.restore();
      });
    }
    // butterflies over the plaza
    for (let i = 0; i < 2; i++) {
      const bx = W / 2 + Math.sin(t * 0.45 + i * 2.5) * 200, by = L.walkY + 90 + Math.sin(t * 0.8 + i) * 40 + i * 50, fl = Math.abs(Math.sin(t * 14 + i));
      ctx.save(); ctx.translate(bx, by); ctx.fillStyle = i ? PAL.lilac : PAL.butter; ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * 6 * fl, -2, 7 * fl + 1, 6, sd * 0.4, 0, 7); ctx.fill(); ctx.stroke(); }
      ctx.fillStyle = INK; ctx.fillRect(-1, -6, 2, 10); ctx.restore();
    }
    // little hint (on tall phones it hangs on the festival banner in the sky band instead)
    if (L.extra < 70) text(ctx, 'Tap a shop to go in', W / 2, L.facades[0].y - 24, { size: 17, color: INK, stroke: { color: 'rgba(255,255,255,0.8)', width: 5 } });
  },

  // ---------------- store / bag / sell lists ----------------
  listArea() {
    if (this.mode === 'store') return { y0: TOP + 262, y1: H - NAV_H - 4 };
    if (this.mode === 'bag') return { y0: TOP + 66 + (this.showOutfits() ? OUTFIT_H : 0), y1: H - NAV_H - 4 };
    if (this.mode === 'sell') return { y0: TOP + 300, y1: H - NAV_H - 4 };
    return null;
  },
  storeIds() {
    const st = game.state;
    let ids = shopItems(this.shopId);
    if (this.shopId === 'home') ids = ids.filter(id => this.tab === 'all' || ITEMS[id].slot === this.tab);
    else if (this.shopId === 'boutique') ids = ids.filter(id => this.tab === 'all' || ITEMS[id].style === this.tab);
    else ids = ids.filter(id => this.tab === 'all' || ITEMS[id].kind === this.tab);
    void st; return ids;
  },
  bagIds() {
    const st = game.state;
    return Object.keys(ITEMS).filter(id => ownedCount(st, id) > 0 && (this.bagTab === 'all' || bagGroup(ITEMS[id]) === this.bagTab));
  },
  // Build grid rows (with paw-point tier headers in shops).
  buildGrid(ids, tiers) {
    const rows = []; let tier = -1, cur = [];
    const flush = () => { if (cur.length) rows.push({ type: 'items', ids: cur }); cur = []; };
    for (const id of ids) {
      const u = ITEMS[id].unlock || 0;
      if (tiers && u !== tier) { flush(); if (u > 0) rows.push({ type: 'tier', unlock: u }); tier = u; }
      cur.push(id); if (cur.length === 3) flush();
    }
    flush();
    return rows;
  },
  rowH(r) { return r.type === 'tier' ? 50 : 214; },

  drawGrid(ctx, area, ids, { tiers, mode }) {
    const st = game.state, t = game.time;
    const rows = this.buildGrid(ids, tiers);
    const total = rows.reduce((a, r) => a + this.rowH(r), 0) + 20;
    this.maxScroll = Math.max(0, total - (area.y1 - area.y0));
    this.cells = [];
    ctx.save(); ctx.beginPath(); ctx.rect(0, area.y0, W, area.y1 - area.y0); ctx.clip();
    let y = area.y0 + 8 - this.scroll;
    const cw = (W - 24) / 3;
    for (const r of rows) {
      const rh = this.rowH(r);
      if (y + rh < area.y0 - 10 || y > area.y1 + 10) { y += rh; continue; }
      if (r.type === 'tier') {
        const open = (st.pawPoints || 0) >= r.unlock;
        ctx.fillStyle = open ? 'rgba(156,197,161,0.55)' : 'rgba(90,61,49,0.12)'; roundRect(ctx, 14, y + 8, W - 28, 34, 17); ctx.fill();
        if (open) icon(ctx, 'paw', 38, y + 25, 20, PAL.cocoa); else padlock(ctx, 38, y + 26, 18);
        text(ctx, open ? `Paw tier ${r.unlock}: unlocked!` : `Unlocks at ${r.unlock} paw points`, 58, y + 26, { size: 17, align: 'left', color: INK });
        if (!open) { const pw = 120, px = W - 28 - pw; ctx.fillStyle = 'rgba(255,255,255,0.7)'; roundRect(ctx, px, y + 18, pw, 14, 7); ctx.fill(); ctx.fillStyle = PAL.butter; roundRect(ctx, px, y + 18, Math.max(14, pw * (st.pawPoints || 0) / r.unlock), 14, 7); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; roundRect(ctx, px, y + 18, pw, 14, 7); ctx.stroke(); }
        y += rh; continue;
      }
      // shelf plank for the row
      const plankY = y + 126;
      ctx.fillStyle = 'rgba(59,42,34,0.15)'; ctx.fillRect(14, plankY + 12, W - 28, 8);
      ctx.fillStyle = '#c98b55'; roundRect(ctx, 10, plankY, W - 20, 16, 5); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(14, plankY + 3, W - 28, 3);
      ctx.fillStyle = '#a7703f'; ctx.fillRect(12, plankY + 10, W - 24, 5);
      r.ids.forEach((id, i) => {
        const cx = 12 + i * cw, cell = { x: cx, y, w: cw, h: rh, id };
        this.cells.push(cell);
        this.drawCell(ctx, cell, mode, t);
      });
      y += rh;
    }
    if (!rows.length) text(ctx, mode === 'bag' ? 'Nothing here yet!' : 'Nothing on this shelf.', W / 2, area.y0 + 80, { size: 22, color: INK });
    ctx.restore();
    this.scrollbar(ctx, area);
  },
  scrollbar(ctx, area) {
    if (this.maxScroll <= 0) return;
    const h = area.y1 - area.y0, bh = Math.max(40, h * h / (h + this.maxScroll)), by = area.y0 + (h - bh) * Math.min(1, Math.max(0, this.scroll / this.maxScroll));
    ctx.fillStyle = 'rgba(90,61,49,0.3)'; roundRect(ctx, W - 7, by, 5, bh, 3); ctx.fill();
    // fade hints at edges
    if (this.scroll < this.maxScroll - 4) { const g = ctx.createLinearGradient(0, area.y1 - 26, 0, area.y1); g.addColorStop(0, 'rgba(59,42,34,0)'); g.addColorStop(1, 'rgba(59,42,34,0.16)'); ctx.fillStyle = g; ctx.fillRect(0, area.y1 - 26, W, 26); }
  },
  drawCell(ctx, c, mode, t) {
    const st = game.state, id = c.id, it = ITEMS[id];
    const locked = mode === 'store' && !isUnlocked(st, id);
    const owned = ownedCount(st, id);
    const deal = mode === 'store' && isDealToday(st, id, game.now());
    const cx = c.x + c.w / 2;
    // spotlight
    if (deal) { ctx.fillStyle = 'rgba(255,217,122,0.45)'; ell(ctx, cx, c.y + 78, 70, 62); ctx.fill(); }
    drawItemArt(ctx, id, cx, c.y + 72, 104, { t, locked });
    if (locked) { ctx.fillStyle = 'rgba(255,255,255,0.65)'; ell(ctx, cx, c.y + 74, 22, 22); ctx.fill(); padlock(ctx, cx, c.y + 76, 26); }
    // name
    text(ctx, it.name, cx, c.y + 160, { size: 16, color: locked ? 'rgba(59,42,34,0.55)' : PAL.ink, maxWidth: c.w - 12 });
    // tag / pill
    const pw = c.w - 22, px = c.x + 11, py = c.y + 176, ph = 30;
    if (mode === 'bag') {
      const n = owned;
      const worn = it.kind === 'accessory' && st.dogs.filter(d => isWearing(d, id));
      let label = isOneOff(id) ? 'Owned' : `x${n}`;
      if (it.kind === 'decor' && st.decor[it.slot] === it.decor) label = 'In your home';
      else if (worn && worn.length) label = 'Worn by ' + worn[0].name;
      else if (it.kind === 'accessory' && !st.dogs.length) label = 'For a future foster';
      ctx.fillStyle = PAL.mint; roundRect(ctx, px, py, pw, ph, 15); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
      text(ctx, label, cx, py + ph / 2 + 1, { size: 16, maxWidth: pw - 10 });
    } else if (locked) {
      ctx.fillStyle = '#e8dccd'; roundRect(ctx, px - 4, py, pw + 8, ph, 15); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(90,61,49,0.6)'; ctx.stroke();
      text(ctx, `unlocks at ${it.unlock} paw points`, cx, py + ph / 2 + 1, { size: 12.5, color: INK, maxWidth: pw });
    } else if (isOneOff(id) && owned > 0) {
      let label = 'Owned';
      if (it.kind === 'decor' && st.decor[it.slot] === it.decor) label = 'In your home';
      else if (it.kind === 'accessory') { const w = st.dogs.find(d => isWearing(d, id)); if (w) label = 'Worn by ' + w.name; }
      ctx.fillStyle = PAL.mint; roundRect(ctx, px, py, pw, ph, 15); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
      text(ctx, '✓ ' + label, cx, py + ph / 2 + 1, { size: 15, maxWidth: pw - 10 });
    } else {
      const price = priceOf(st, id, game.now()), afford = st.money >= price;
      const sw = Math.sin(t * 2 + c.x) * 0.03;
      ctx.save(); ctx.translate(cx, py); ctx.rotate(sw);
      ctx.fillStyle = deal ? PAL.coral : '#fff6ea'; roundRect(ctx, -pw / 2 + 14, 0, pw - 28, ph, 8); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
      icon(ctx, 'coin', -22, ph / 2, 20);
      text(ctx, String(price), 10, ph / 2 + 1, { size: 18, color: deal ? '#fff' : afford ? PAL.ink : PAL.terracotta });
      ctx.restore();
      if (!isOneOff(id) && owned > 0) { ell(ctx, c.x + c.w - 22, c.y + 22, 17, 14); ctx.fillStyle = PAL.sky; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke(); text(ctx, 'x' + owned, c.x + c.w - 22, c.y + 23, { size: 14 }); }
    }
    if (!deal && mode === 'store' && !locked && isFirstPrice(st, id)) { ctx.save(); ctx.translate(c.x + 36, c.y + 20); ctx.rotate(-0.22); ctx.fillStyle = PAL.sage; roundRect(ctx, -36, -12, 72, 24, 6); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke(); text(ctx, '½ PRICE', 0, 1, { size: 14, color: '#fff' }); ctx.restore(); }
    if (deal) { ctx.save(); ctx.translate(c.x + 30, c.y + 20); ctx.rotate(-0.22); ctx.fillStyle = PAL.coral; roundRect(ctx, -30, -12, 60, 24, 6); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke(); text(ctx, 'DEAL!', 0, 1, { size: 15, color: '#fff' }); ctx.restore(); }
  },
  tapList(p) {
    if (this.mode === 'sell') return this.tapSell(p);
    const c = this.cells.find(c => hit(c, p));
    if (c) this.openDetail(c.id);
  },

  // ---------------- store ----------------
  drawStoreHeader(ctx) {
    const s = SHOPS[this.shopId], t = game.time;
    const hy = TOP, hh = 200;
    // back wall
    ctx.fillStyle = s.interior; ctx.fillRect(0, hy, W, H - hy);
    ctx.fillStyle = s.interior2;
    if (this.shopId === 'pantry') { for (let i = 0; i * 36 < W; i++) for (let j = 0; hy + j * 36 < H; j++) if ((i + j) % 2 === 0) ctx.fillRect(i * 36, hy + j * 36, 36, 36); }
    else if (this.shopId === 'boutique') { for (let x = 0; x < W; x += 40) ctx.fillRect(x, hy, 18, H); }
    else { for (let x = 0; x < W + 30; x += 30) for (let y = hy; y < H; y += 30) { ell(ctx, x + ((y / 30) % 2) * 15, y, 6, 3.5); ctx.fill(); } }
    // wall shelf with jars behind the counter
    ctx.fillStyle = '#a7703f'; ctx.fillRect(290, hy + hh - 64, 240, 7); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.strokeRect(290, hy + hh - 64, 240, 7);
    (SHOPS[this.shopId].shelf || []).slice(0, 5).forEach((id, i) => drawItemArt(ctx, id, 316 + i * 48, hy + hh - 80, 32, { t, bob: false, locked: !isUnlocked(game.state, id) }));
    // keeper + counter
    drawKeeper(ctx, s.keeper, 112, hy + hh - 34, 1.05, t, this.mood);
    ctx.fillStyle = '#b97c45'; roundRect(ctx, 0, hy + hh - 40, W, 30, 0); ctx.fill(); ctx.fillStyle = '#d9a066'; ctx.fillRect(0, hy + hh - 44, W, 10);
    ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.beginPath(); ctx.moveTo(0, hy + hh - 44); ctx.lineTo(W, hy + hh - 44); ctx.moveTo(0, hy + hh - 10); ctx.lineTo(W, hy + hh - 10); ctx.stroke();
    // till
    this.drawTill(ctx, 230, hy + hh - 44, t);
    // speech
    speech(ctx, this.line, 400, hy + 16, 250, 190, hy + 70, { t: this.lineT, size: 18 });
    // name plate
    ctx.font = dfont(18); const nw = ctx.measureText(s.keeperName).width + 24;
    ctx.fillStyle = s.sign; roundRect(ctx, 112 - nw / 2, hy + hh - 38, nw, 24, 8); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
    text(ctx, s.keeperName, 112, hy + hh - 25, { size: 16, color: '#fff' });
    // tabs
    const tabs = s.tabs, tw = (W - 20 - (tabs.length - 1) * 6) / tabs.length;
    tabs.forEach(([id, label], i) => ui.button(ctx, { id: 'tab_' + id, x: 10 + i * (tw + 6), y: hy + hh + 6, w: tw, h: 46, label, size: tabs.length > 5 ? 15 : 17, style: this.tab === id ? 'primary' : 'secondary', color: this.tab === id ? s.awning[0] : undefined, onTap: () => { this.tab = id; this.scroll = 0; this.scrollV = 0; } }));
  },
  drawTill(ctx, x, y, t) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = '#e2a33b'; roundRect(ctx, -30, -40, 60, 40, 8); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    ctx.fillStyle = '#34413a'; roundRect(ctx, -22, -56, 44, 18, 4); ctx.fill(); ctx.stroke();
    ctx.font = font(12, 900); ctx.fillStyle = '#9cf5b0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(Math.round(this.money)).slice(-5), 0, -46);
    ctx.fillStyle = '#fff6ea'; for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { roundRect(ctx, -22 + i * 16, -32 + j * 13, 12, 9, 2); ctx.fill(); }
    ctx.restore();
  },

  // ---------------- detail overlay ----------------
  openDetail(id) {
    const st = game.state;
    const dogs = st.dogs; const ad = activeDog(st);
    this.detail = { id, t: 0, shake: 0, pop: 1, dogIdx: Math.max(0, dogs.indexOf(ad)) };
    this.notice = null; this.floats = this.floats.filter(f => f.wallet); // nothing from the list carries into the card
    st.shop.seen[id] = true;
    audio.play('pop');
  },
  detailRect() {
    const want = this.detail && this.detail.ch ? this.detail.ch + DETAIL_FOOT : 660;
    const h = Math.min(this.detailMaxH(), Math.max(500, want)), w = 496;
    return { x: (W - w) / 2, y: TOP + Math.max(8, (H - TOP - NAV_H - h) / 2 + 30), w, h };
  },
  detailMaxH() { return H - TOP - 40; },
  // What the card should teach: 'paw' (locked), 'coins' (can't afford), or null.
  earnNeed(id) {
    const st = game.state, it = ITEMS[id];
    if (!shopOf(id) || (isOneOff(id) && ownedCount(st, id) > 0)) return null;
    if (!isUnlocked(st, id)) return 'paw';
    if ((st.money || 0) < priceOf(st, id, game.now())) return 'coins';
    void it; return null;
  },
  // A small notice that lives in a fixed slot just above the card's buttons (never over text).
  toast(str, color = '#3f7a45', dur = 1.8) { this.notice = { str, color, t: 0, dur }; },
  drawDetail(ctx) {
    const d = this.detail, st = game.state, id = d.id, it = ITEMS[id], t = game.time, now = game.now();
    const R = this.detailRect();
    ctx.fillStyle = 'rgba(40,25,18,0.5)'; ctx.fillRect(0, 0, W, H);
    // blocker: taps outside the card close it, inside are swallowed
    ui._frame.push({ id: 'detail_block', x: 0, y: 0, w: W, h: H, onTap: () => { this.closeDetail(); } });
    ui._frame.push({ id: 'detail_card', x: R.x, y: R.y, w: R.w, h: R.h, onTap: () => { } });
    const sx = Math.sin(d.t * 42) * 10 * d.shake;
    const sc = 1 - 0.08 * ease(d.pop);
    ctx.save(); ctx.translate(W / 2 + sx, R.y + R.h / 2); ctx.scale(sc, sc); ctx.translate(-W / 2, -(R.y + R.h / 2));
    const x = R.x, y = R.y, w = R.w;
    ctx.fillStyle = PAL.shadow; roundRect(ctx, x, y + 8, w, R.h, 28); ctx.fill();
    ctx.fillStyle = PAL.cream; roundRect(ctx, x, y, w, R.h, 28); ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = INK; ctx.stroke();
    const locked = shopOf(id) && !isUnlocked(st, id);
    const earn = this.earnNeed(id);
    // preview stage (shrinks on short phones so the text and buttons always fit)
    const big = it.kind === 'decor' || it.kind === 'accessory';
    const basePh = big ? (H > 1000 ? 390 : 340) : (H > 1000 ? 320 : 262);
    d.phAdj ??= 0;
    const ph = Math.max(170, basePh - d.phAdj), px = x + 16, py = y + 16, pw = w - 32;
    ctx.save(); roundRect(ctx, px, py, pw, ph, 20); ctx.clip();
    if (it.kind === 'decor') this.drawRoomPreview(ctx, px, py, pw, ph, it);
    else {
      const sh = this.mode === 'sell' ? SHOPS.sell : SHOPS[shopOf(id) || this.shopId] || SHOPS.pantry;
      const g = ctx.createRadialGradient(W / 2, py + ph * 0.45, 10, W / 2, py + ph * 0.45, pw * 0.6); g.addColorStop(0, '#fffaf0'); g.addColorStop(1, sh.interior2 || PAL.paper);
      ctx.fillStyle = g; ctx.fillRect(px, py, pw, ph);
      ctx.save(); ctx.translate(W / 2, py + ph * 0.45); ctx.rotate(t * 0.15); ctx.fillStyle = 'rgba(255,255,255,0.5)';
      for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(pw, -40); ctx.lineTo(pw, 40); ctx.closePath(); if (i % 2) ctx.fill(); }
      ctx.restore();
      if (it.kind === 'accessory') this.drawTryOn(ctx, px, py, pw, ph, it, id);
      else {
        ctx.fillStyle = '#d9a066'; ell(ctx, W / 2, py + ph - 46, 110, 22); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
        ctx.fillStyle = '#c98b55'; ctx.fillRect(W / 2 - 110, py + ph - 46, 220, 18); ctx.fillStyle = '#e8b57a'; ell(ctx, W / 2, py + ph - 46, 106, 19); ctx.fill();
        drawItemArt(ctx, id, W / 2, py + ph * 0.45, Math.min(210, ph * 0.66), { t, locked });
      }
    }
    for (let i = 0; i < 6; i++) { const a = (t * 0.7 + i / 6) % 1; ctx.globalAlpha = Math.sin(a * Math.PI); icon(ctx, 'sparkle', px + 40 + ((i * 131) % (pw - 80)), py + ph * (0.85 - a * 0.7), 14 + (i % 3) * 5, i % 2 ? '#fff' : PAL.butter); } ctx.globalAlpha = 1;
    ctx.restore();
    roundRect(ctx, px, py, pw, ph, 20); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    if (locked) { ctx.fillStyle = 'rgba(59,42,34,0.35)'; roundRect(ctx, px, py, pw, ph, 20); ctx.fill(); padlock(ctx, W / 2, py + ph / 2, 60, '#fff6ea'); }
    // texts
    let ty = py + ph + 20;
    ctx.font = dfont(32); ctx.fillStyle = PAL.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(it.name, x + 26, ty, w - 52);
    ty += 44;
    const owned = ownedCount(st, id);
    const chips = [KIND_LABEL[it.kind] || it.kind];
    if (it.slot && it.kind === 'decor') chips.push(SLOT_LABEL[it.slot]);
    if (it.kind === 'accessory') chips.push(it.slot === 'head' ? 'Worn on head' : 'Worn on neck');
    if (it.reusable) chips.push('Never runs out');
    if (it.fill) chips.push(`Tummy +${it.fill}`);
    if (it.happy) chips.push(`Joy +${it.happy}`);
    if (it.rare) { chips.unshift('Rare swap'); if (owned > 0) chips.push(`Keepsake: sells for ${sellValue(id)}`); }
    else if (it.kind === 'found' || this.mode === 'sell') chips.push(`Mags pays ${sellValue(id)}`);
    let cx = x + 26;
    for (const c of chips) { ctx.font = font(15, 800); const cw = ctx.measureText(c).width + 22; if (cx + cw > x + w - 20) break; ctx.fillStyle = PAL.paper; roundRect(ctx, cx, ty, cw, 28, 14); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(90,61,49,0.5)'; ctx.stroke(); text(ctx, c, cx + cw / 2, ty + 15, { size: 15, color: INK }); cx += cw + 8; }
    ty += 40;
    ty += wrapText(ctx, it.desc || '', x + 26, ty, w - 52, { size: 19, color: PAL.ink, weight: 700 }) + 6;
    // owned line
    const ownedTxt = owned > 0 ? (isOneOff(id) ? 'You own this' : `You have ${owned}`) : 'Not in your bag yet';
    icon(ctx, 'heart', x + 38, ty + 14, 20, owned > 0 ? PAL.coral : '#d9cfc5');
    text(ctx, ownedTxt, x + 56, ty + 15, { size: 18, align: 'left', color: INK });
    d.ownedY = ty + 15;
    if (it.rare && owned <= 0) {
      ty += 34; icon(ctx, 'sparkle', x + 38, ty + 14, 20, PAL.butter);
      const need = swapNeeds(st, id).map(r => `${r.need} ${ITEMS[r.id].name} (${Math.min(r.have, r.need)}/${r.need})`).join(', ');
      ty += wrapText(ctx, 'Mags swaps it for: ' + need, x + 56, ty + 4, w - 80, { size: 16, color: INK, weight: 800 }) - 22;
    }
    if (it.kind === 'accessory' && !st.dogs.length) {
      ty += 34; icon(ctx, 'paw', x + 38, ty + 14, 20, PAL.lilac);
      text(ctx, 'For your future foster: dress them up once a pup moves in!', x + 56, ty + 15, { size: 16, align: 'left', color: INK, maxWidth: w - 80 });
    }
    if (it.kind === 'accessory' && st.dogs.length) {
      // what the try-on dog already has in this slot (a dog wears one head item and one neck item)
      const dog = st.dogs[d.dogIdx % st.dogs.length], cur = dog[wearSlot(id)];
      if (cur && cur !== id && ITEMS[cur]) {
        ty += 34; icon(ctx, 'star', x + 38, ty + 14, 18, PAL.lilac);
        text(ctx, `${dog.name} has ${ITEMS[cur].name} on (${it.slot === 'head' ? 'head' : 'neck'})`, x + 56, ty + 15, { size: 16, align: 'left', color: 'rgba(59,42,34,0.8)', maxWidth: w - 80 });
      }
    }
    if (locked) {
      ty += 36;
      const need = it.unlock, have = st.pawPoints || 0;
      text(ctx, `Unlocks at ${need} paw points (you have ${have})`, x + 26, ty + 12, { size: 17, align: 'left', color: PAL.terracotta, maxWidth: w - 52 });
      ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, x + 26, ty + 30, w - 52, 16, 8); ctx.fill();
      ctx.fillStyle = PAL.butter; roundRect(ctx, x + 26, ty + 30, Math.max(16, (w - 52) * Math.min(1, have / need)), 16, 8); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; roundRect(ctx, x + 26, ty + 30, w - 52, 16, 8); ctx.stroke();
      ty += 30;
    }
    // how to earn: short of coins or still locked
    d.earnY = null;
    if (earn) {
      ty += 40;
      const short = priceOf(st, id, now) - (st.money || 0);
      const head = earn === 'paw' ? `Need ${it.unlock - (st.pawPoints || 0)} more paw points? Earn them:` : `Need ${short} more coins? Earn them:`;
      text(ctx, head, x + 26, ty, { size: 17, align: 'left', color: PAL.terracotta, maxWidth: w - 52 });
      ty += 18; d.earnY = ty; ty += EARN_H;
    }
    d.ch = (earn ? ty : ty + 38) - y;
    // fit: shrink the preview if the card would overflow the screen
    const over = (d.ch + DETAIL_FOOT) - this.detailMaxH();
    if (over > 0.5 && ph > 170) d.phAdj = Math.min(basePh - 170, d.phAdj + over);
    else if (over < -2 && d.phAdj > 0) d.phAdj = Math.max(0, d.phAdj + over);
    ctx.restore();
    // ---- everything below is unscaled, so taps line up ----
    if (earn && d.earnY != null) {
      const tips = EARN_TIPS[earn], gap = 10, ew = (R.w - 52 - gap * 2) / 3;
      tips.forEach((tip, i) => {
        const ex = R.x + 26 + i * (ew + gap) + sx, ey = d.earnY;
        ui.button(ctx, { id: 'earn_' + tip.scene, x: ex, y: ey, w: ew, h: EARN_H - 8, label: '', style: 'secondary', color: PAL.paper, onTap: () => { this.closeDetail(); game.go(tip.scene); } });
        icon(ctx, tip.icon, ex + 22, ey + 22, 22, i === 1 ? PAL.sage : PAL.coral);
        text(ctx, tip.label, ex + 38, ey + 22, { size: 17, align: 'left', color: PAL.ink, maxWidth: ew - 44 });
        text(ctx, tip.short, ex + ew / 2, ey + 47, { size: 13, weight: 800, color: 'rgba(59,42,34,0.8)', maxWidth: ew - 10 });
      });
    }
    const by = R.y + R.h - 96, bw = (R.w - 60) / 2;
    const sellable = shopOf(id);
    const btns = [];
    if (it.kind === 'accessory' && st.dogs.length) {
      const dog = st.dogs[d.dogIdx % st.dogs.length], wearing = isWearing(dog, id);
      if (owned > 0) btns.push({ id: 'equip', label: wearing ? 'Take off' : 'Put on ' + dog.name, disabled: false, color: wearing ? PAL.cream : PAL.sage, onTap: () => this.toggleEquip(id, dog) });
    }
    if (it.kind === 'decor') {
      const placed = st.decor[it.slot] === it.decor;
      if (owned > 0) btns.push({ id: 'place', label: placed ? 'In your home' : 'Place in home', disabled: placed, color: PAL.sage, onTap: () => this.placeDecor(id) });
    }
    if (it.kind === 'decor' && it.slot === 'rug' && st.decor.rug === it.decor) btns.push({ id: 'rollup', label: 'Roll it up', color: PAL.cream, onTap: () => { st.decor.rug = null; game.save(); audio.play('pop'); this.toast('Rug rolled up and stored', INK); } });
    if (it.rare && owned <= 0) {
      const ok = canSwap(st, id, now).ok, today = swapOffers(now).includes(id);
      btns.push({ id: 'swap', label: !today ? 'Not today' : ok ? 'Swap finds' : 'Need finds', icon: ok ? 'sparkle' : undefined, disabled: !ok, color: PAL.butter, onTap: () => this.trySwap(id) });
    }
    if (sellable && !(isOneOff(id) && owned > 0)) {
      const price = priceOf(st, id, now);
      btns.push({ id: 'buy', label: locked ? 'Locked' : `Buy  ${price}`, disabled: locked, icon: locked ? undefined : 'coin', color: st.money >= price ? PAL.coral : '#e9b8a8', need: locked ? 0 : Math.max(0, price - st.money), onTap: () => this.tryBuy(id) });
      if (!locked && !isOneOff(id)) { const p5 = batchPrice(st, id, 5, now); btns.push({ id: 'buy5', label: `x5  ${p5}`, icon: 'coin', disabled: st.money < p5, bulk: true, need: Math.max(0, p5 - st.money), color: PAL.butter, onTap: () => this.tryBuy(id, 5) }); }
    }
    if (!btns.length) btns.push({ id: 'close2', label: 'Close', color: PAL.cream, onTap: () => { this.closeDetail(); } });
    const n = btns.length, bw2 = n === 1 ? Math.min(300, R.w - 60) : bw;
    const flash = this.needFlash || 0;
    btns.forEach((b, i) => {
      const bx = n === 1 ? W / 2 - bw2 / 2 : R.x + 20 + i * (bw2 + 20);
      ui.button(ctx, { id: 'd_' + b.id, x: bx + sx, y: by, w: bw2, h: 64, label: b.label, icon: b.icon, disabled: b.disabled, color: b.color, size: 22, onTap: b.onTap });
      if (b.bulk) { // bulk-discount sticker on the x5 button
        ctx.save(); ctx.translate(bx + sx + bw2 - 12, by - 4); ctx.rotate(0.18);
        ctx.fillStyle = b.disabled ? '#cfc4b8' : PAL.coral; roundRect(ctx, -40, -13, 80, 26, 9); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
        text(ctx, `${BULK_OFF}% off`, 0, 1, { size: 15, color: '#fff', weight: 900 }); ctx.restore();
      }
      // shortfall shown up front under any buy button you can't afford yet
      if (b.need > 0) { const s = 1 + 0.12 * Math.sin(flash * 20) * flash; ctx.save(); ctx.translate(bx + sx + bw2 / 2, by + 81); ctx.scale(s, s); text(ctx, `Need ${b.need} more`, 0, 0, { size: 15, color: PAL.terracotta }); ctx.restore(); }
    });
    // deal / starter-price sticker on the buy button's top-right corner
    if (sellable && !(isOneOff(id) && owned > 0) && !locked && (isDealToday(st, id, now) || isFirstPrice(st, id))) {
      const bi = btns.findIndex(b => b.id === 'buy'), bx = n === 1 ? W / 2 - bw2 / 2 : R.x + 20 + bi * (bw2 + 20);
      const lab = isDealToday(st, id, now) ? `Deal! was ${it.price}` : `First one ½ price`;
      ctx.save(); ctx.translate(bx + sx + bw2 - 50, by - 4); ctx.rotate(0.12); ctx.font = font(15, 800); const lw = ctx.measureText(lab).width + 20;
      ctx.fillStyle = PAL.butter; roundRect(ctx, -lw / 2, -14, lw, 28, 8); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
      text(ctx, lab, 0, 1, { size: 15 }); ctx.restore();
    }
    // notice slot: fixed width, just above the buttons, in the gap kept free for it
    if (this.notice) {
      const nt = this.notice, a = Math.max(0, Math.min(1, nt.t * 8, (nt.dur - nt.t) * 3)), nw = Math.min(R.w - 60, 380), ny = by - 40;
      const sc2 = 0.85 + 0.15 * ease(nt.t * 6);
      ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2, ny); ctx.scale(sc2, sc2);
      ctx.fillStyle = PAL.shadow; roundRect(ctx, -nw / 2, -14, nw, 34, 17); ctx.fill();
      ctx.fillStyle = '#fffaf0'; roundRect(ctx, -nw / 2, -17, nw, 34, 17); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = nt.color; ctx.stroke();
      text(ctx, nt.str, 0, 0, { size: 17, color: nt.color, maxWidth: nw - 24 });
      ctx.restore();
    }
    ui.button(ctx, { id: 'd_close', x: R.x + R.w - 50, y: R.y - 14, w: 56, h: 56, label: '×', size: 38, style: 'round', color: PAL.cream, onTap: () => { this.closeDetail(); } });
    // try-on dog switcher
    if (it.kind === 'accessory' && st.dogs.length > 1) {
      const ay = py + ph - 40;
      ui.button(ctx, { id: 'd_prevdog', x: px + 10, y: ay - 6, w: 46, h: 46, icon: 'back', style: 'round', color: PAL.cream, onTap: () => { d.dogIdx = (d.dogIdx + st.dogs.length - 1) % st.dogs.length; audio.play('tap'); } });
      ui.button(ctx, { id: 'd_nextdog', x: px + pw - 56, y: ay - 6, w: 46, h: 46, label: '', style: 'round', color: PAL.cream, onTap: () => { d.dogIdx = (d.dogIdx + 1) % st.dogs.length; audio.play('tap'); } });
      ctx.save(); ctx.translate(px + pw - 33, ay + 17); ctx.scale(-1, 1); icon(ctx, 'back', 0, 0, 25); ctx.restore();
    }
  },
  closeDetail() { this.detail = null; this.notice = null; },
  drawTryOn(ctx, px, py, pw, ph, it, id) {
    const st = game.state, d = this.detail, t = game.time;
    // dressing-room mirror: an oval looking-glass with a gold frame, dog framed head-and-shoulders
    const mx = W / 2, my = py + ph * 0.44, mrx = Math.min(pw * 0.34, 160), mry = ph * 0.39;
    ctx.fillStyle = '#f8d6df'; ctx.fillRect(px, py + ph - 50, pw, 50);
    ctx.fillStyle = 'rgba(59,42,34,0.18)'; ell(ctx, mx + 6, my + 8, mrx + 14, mry + 10); ctx.fill();
    ell(ctx, mx, my, mrx + 14, mry + 12); ctx.fillStyle = '#e2b04a'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    ell(ctx, mx, my, mrx + 6, mry + 4); ctx.fillStyle = '#f7d57e'; ctx.fill();
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; ctx.fillStyle = '#fff1c4'; ell(ctx, mx + Math.cos(a) * (mrx + 10), my + Math.sin(a) * (mry + 8), 3, 3); ctx.fill(); }
    ctx.save(); ell(ctx, mx, my, mrx, mry); ctx.clip();
    const g = ctx.createRadialGradient(mx - mrx * 0.3, my - mry * 0.4, 10, mx, my, mry * 1.2); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#e4d3f0');
    ctx.fillStyle = g; ctx.fillRect(mx - mrx, my - mry, mrx * 2, mry * 2);
    if (!st.dogs.length) {
      drawItemArt(ctx, id, mx, my - 10, Math.min(200, mry * 1.3), { t });
    } else {
      const dog = st.dogs[d.dogIdx % st.dogs.length];
      const preview = { ...dog, [wearSlot(id)]: id };
      const base = { x: mx, y: 1000, scale: 1, facing: 1, pose: 'sit', view: 'front', t, expression: 'excited', tailWag: 1, now: game.now(), blend: false, shadow: false, lookAt: { x: mx, y: my + 300 } };
      const b = dogBounds(preview, base);
      // fit the whole sitting dog to the glass, then zoom a touch for hats/collars (never crop the head):
      // sweaters show the full body so you can see the knit.
      const fit = Math.min((mry * 2 * 0.84) / Math.max(1, b.h), (mrx * 2 * 0.78) / Math.max(1, b.w));
      const knit = it.style === 'sweater';
      base.scale = Math.min(3.2, fit * (knit ? 1 : 1.3));
      const b2 = dogBounds(preview, base);
      if (knit) base.y += (my + mry * 0.04) - (b2.y + b2.h / 2);
      else base.y += (my - mry * 0.8) - b2.y;
      drawDog(ctx, preview, base);
    }
    // glass glint
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(mx - mrx * 0.55, my - mry * 0.55, mrx * 0.12, mry * 0.3, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ell(ctx, mx, my, mrx, mry); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    // item badge
    ctx.fillStyle = '#fff'; ell(ctx, px + 52, py + 52, 38, 38); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    drawItemArt(ctx, id, px + 52, py + 50, 58, { t, bob: false });
    if (!st.dogs.length) {
      this.chip(ctx, 'For your future foster', W / 2, py + ph - 42, { align: 'center', fill: PAL.butter, size: 16 });
      return;
    }
    const dog = st.dogs[d.dogIdx % st.dogs.length];
    this.chip(ctx, (isWearing(dog, id) ? 'Wearing it: ' : 'Trying on: ') + dog.name, W / 2, py + ph - 42, { align: 'center', fill: PAL.butter, size: 16 });
  },
  // A small label chip. (x, y) = top-left, or top-right with align 'right'.
  chip(ctx, str, x, y, { align = 'left', fill = PAL.cream, size = 15, color = PAL.ink } = {}) {
    ctx.save(); ctx.font = font(size, 800); const w = ctx.measureText(str).width + 24, h = size + 15, x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
    ctx.fillStyle = PAL.shadow; roundRect(ctx, x0, y + 3, w, h, h / 2); ctx.fill();
    ctx.fillStyle = fill; roundRect(ctx, x0, y, w, h, h / 2); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
    text(ctx, str, x0 + w / 2, y + h / 2 + 1, { size, color }); ctx.restore();
    return { x: x0, y, w, h };
  },
  drawRoomPreview(ctx, px, py, pw, ph, it) {
    const st = game.state, t = game.time, now = game.now();
    const dec = { ...st.decor, [it.slot]: it.decor };
    if (it.slot === 'rug' && it.decor === 'none') dec.rug = null;
    // the real home renderer, using a compact room layout, scaled to the card
    const L = roomLayout(PREVIEW_H), s = pw / W;
    const vis = ph / s;
    const y0 = Math.max(0, Math.min(L.window.y - 14, L.floorTop + 245 - vis));
    ctx.save(); ctx.translate(px, py); ctx.scale(s, s); ctx.translate(0, -y0);
    drawRoomBack(ctx, dec, L, { now, t, pixelRatio: game.pixelRatio || 2 });
    drawLamp(ctx, L, now, t);
    const bedId = dec.bed || 'basic';
    const bed = (part) => bedId === 'basket' ? drawWickerBasket(ctx, L.bed.x, L.bed.y, part, t) : roomBed(ctx, bedId, L.bed.x, L.bed.y, part, t);
    bed('back');
    const dg = activeDog(st);
    const onBed = it.slot === 'bed';
    if (dg && onBed) drawDog(ctx, dg, { x: L.bed.x, y: L.bed.y - 6, scale: depthScale(L, L.bed.y) * 0.95, facing: 1, pose: 'sleep', t, expression: 'sleepy', tailWag: 0.1, now, key: 'shop_prev', shadow: false });
    bed('front');
    const toys = Object.keys(ITEMS).filter(id => ITEMS[id].kind === 'toy' && (st.inventory[id] || 0) > 0);
    drawBasket(ctx, L.basket.x, L.basket.y, toys, t);
    const f = (st.home && st.home.food) || {};
    drawBowl(ctx, L.food.x, L.food.y, 'food', Math.max(0, Math.min(1, (f.amount || 0) / 60)), { t });
    drawBowl(ctx, L.water.x, L.water.y, 'water', Math.max(0, Math.min(1, ((st.home && st.home.water) ?? 100) / 100)), { t });
    if (dg && !onBed) drawDog(ctx, dg, { x: L.rug.x - 10, y: L.rug.y + 10, scale: depthScale(L, L.rug.y + 10), facing: -1, pose: 'lie', t, expression: 'blissful', tailWag: 0.5, now, key: 'shop_prev' });
    drawLighting(ctx, L, now, t);
    // soft pulsing highlight on the slot being previewed
    const pulse = 0.45 + 0.35 * Math.sin(t * 4);
    ctx.save(); ctx.globalAlpha = pulse; ctx.strokeStyle = '#fff6a8'; ctx.lineWidth = 6; ctx.setLineDash([14, 10]); ctx.lineDashOffset = -t * 30;
    if (it.slot === 'bed') { ctx.beginPath(); ctx.ellipse(L.bed.x, L.bed.y - 14, 110, 62, 0, 0, Math.PI * 2); ctx.stroke(); }
    else if (it.slot === 'rug') { ctx.beginPath(); ctx.ellipse(L.rug.x, L.rug.y, L.rug.rx + 16, L.rug.ry + 14, 0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
    ctx.restore();
    ctx.fillStyle = PAL.butter; roundRect(ctx, px + 12, py + ph - 40, 170, 28, 14); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
    text(ctx, 'Preview: ' + SLOT_LABEL[it.slot], px + 97, py + ph - 25, { size: 15 });
  },

  // ---------------- actions ----------------
  buyButtonY() { const R = this.detailRect(); return R.y + R.h - 96; },
  buyButtonX(id) { const b = ui.buttons.find(b => b.id === 'd_' + id); return b ? b.x + b.w / 2 : W / 2; },
  tryBuy(id, n = 1) {
    const st = game.state, now = game.now();
    const res = canBuy(st, id, now), lines = SHOPS[shopOf(id)].lines;
    const total = n > 1 ? batchPrice(st, id, n, now) : res.price;
    if (res.ok && n > 1 && st.money < total) { res.ok = false; res.reason = 'money'; }
    if (!res.ok) {
      if (this.detail) this.detail.shake = 0.6;
      if (res.reason === 'money') {
        // the shortfall is already printed under the button: make it (and the wallet) wobble
        this.say(pick(lines.poor), 'sad'); audio.play('fail'); this.moneyFlash = 1; this.needFlash = 1;
        this.toast(`Short by ${total - st.money}: try the ideas above`, PAL.terracotta, 2.2);
      }
      else if (res.reason === 'locked') { this.say(pick(lines.locked), 'idle'); audio.play('fail'); this.pawFlash = 1; this.toast(`Unlocks at ${ITEMS[id].unlock} paw points`, PAL.terracotta, 2.2); }
      else if (res.reason === 'owned') this.say(pick(lines.owned), 'idle');
      return;
    }
    const r = n > 1 ? buyBatch(st, id, n, now) : buy(st, id, now);
    if (!r.ok) return;
    const paid = r.price;
    game.save();
    audio.play('coin'); setTimeout(() => audio.play('success'), 160);
    this.say(pick(lines.buy), 'happy', 1.6);
    const R = this.detailRect(), bx = this.buyButtonX(n > 1 ? 'buy5' : 'buy'), by = this.buyButtonY() + 40;
    this.coinBurst(bx, by, n > 1 ? 24 : 14);
    this.walletPop('-' + paid, PAL.terracotta);
    const bag = this.bagRect();
    for (let i = 0; i < Math.min(n, 5); i++) this.parts.push({ kind: 'item', id, sx: W / 2 + (i - (Math.min(n, 5) - 1) / 2) * 34, sy: R.y + 180, x: W / 2, y: R.y + 180, target: { x: bag.x + bag.w / 2, y: bag.y + bag.h / 2 }, dur: 0.8 + i * 0.08, arc: 120, life: 3, onArrive: () => { this.bagBump = 1; audio.play('pop'); } });
    this.toast(n > 1 ? `+${n} in your bag!` : isOneOff(id) ? 'Yours! It is in your bag' : '+1 in your bag!');
    if (this.detail) this.detail.pop = 0.6;
  },
  coinBurst(x, y, n) {
    for (let i = 0; i < n; i++) {
      // low sideways spray (peaks ~25 px up) so coins never fly over the card's title or text
      const side = i % 2 ? 1 : -1;
      this.parts.push({ kind: 'coin', x, y, vx: side * (160 + Math.random() * 260), vy: -(90 + Math.random() * 120), vr: (Math.random() - 0.5) * 20, life: 0.7 + Math.random() * 0.3, max: 1, size: 16 + Math.random() * 8 });
    }
    for (let i = 0; i < 8; i++) { const a = Math.random() * Math.PI * 2, sp = 50 + Math.random() * 70; this.parts.push({ kind: 'spark', x, y, vx: Math.cos(a) * sp * 2, vy: Math.sin(a) * sp * 0.5, g: 0, life: 0.45, max: 0.45, size: 12 + Math.random() * 8 }); }
  },
  coinsToWallet(x, y, n, onFirst) {
    const wr = this.walletRect();
    for (let i = 0; i < n; i++) this.parts.push({ kind: 'coin', sx: x + (Math.random() - 0.5) * 40, sy: y + (Math.random() - 0.5) * 20, x, y, target: { x: wr.x + 30, y: wr.y + wr.h / 2 }, dur: 0.55 + i * 0.05, arc: 80 + Math.random() * 60, life: 3, size: 22, onArrive: i === 0 ? onFirst : (i === n - 1 ? () => { this.moneyFlash = 0.6; } : null) });
  },
  toggleEquip(id, dog) {
    const st = game.state;
    if (ownedCount(st, id) <= 0) return;
    const on = toggleWear(dog, id);
    if (!on) { this.say(SHOPS.boutique.lines.hello[1], 'idle'); audio.play('pop'); this.toast(`Taken off ${dog.name}`, INK); }
    else {
      audio.play('sparkle'); this.say(pick(SHOPS.boutique.lines.buy), 'happy'); this.toast(`${dog.name} is wearing it!`);
      // hearts pop around the mirror (inside the preview, clear of the text)
      const R = this.detailRect(), cy = R.y + 16 + 150;
      for (let i = 0; i < 12; i++) { const a = Math.random() * Math.PI * 2; this.parts.push({ kind: 'heart', x: W / 2 + Math.cos(a) * 60, y: cy + Math.sin(a) * 40, vx: Math.cos(a) * 90, vy: Math.sin(a) * 60 - 40, g: 120, life: 0.9, max: 0.9, size: 18 }); }
    }
    game.save();
  },
  placeDecor(id) {
    const st = game.state, it = ITEMS[id];
    if (ownedCount(st, id) <= 0) return;
    st.decor[it.slot] = it.decor; game.save();
    audio.play('sparkle'); this.say(pick(SHOPS.home.lines.buy), 'happy');
    const R = this.detailRect();
    this.toast('Placed in your home!'); for (let i = 0; i < 14; i++) { const a = Math.random() * Math.PI * 2; this.parts.push({ kind: 'spark', x: W / 2, y: R.y + 170, vx: Math.cos(a) * 130, vy: Math.sin(a) * 90, g: 0, life: 0.7, max: 0.7, size: 18 }); }
  },

  // ---------------- sell counter ----------------
  sellRows() {
    const st = game.state;
    return sellableIds(st, this.sellTab);
  },
  drawSell(ctx) {
    const s = SHOPS.sell, t = game.time, st = game.state;
    const hy = TOP;
    ctx.fillStyle = s.interior; ctx.fillRect(0, hy, W, H - hy);
    ctx.fillStyle = s.interior2; for (let y = hy; y < H; y += 30) ctx.fillRect(0, y, W, 3);
    // umbrella edge
    for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(30 + i * 60, hy, 32, 0, Math.PI); ctx.fillStyle = i % 2 ? '#fff6ea' : '#e2a33b'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke(); }
    // shelf of curios behind Mags
    ctx.fillStyle = '#a7703f'; ctx.fillRect(250, hy + 172, 280, 8);
    ['fossil', 'sea_glass', 'acorn', 'bottle_cap', 'button'].forEach((id, i) => drawItemArt(ctx, id, 280 + i * 54, hy + 154, 36, { t, bob: false }));
    drawKeeper(ctx, 'mags', 110, hy + 196, 1.25, t, this.mood);
    ctx.fillStyle = '#c98b55'; ctx.fillRect(0, hy + 190, W, 26); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.beginPath(); ctx.moveTo(0, hy + 190); ctx.lineTo(W, hy + 190); ctx.moveTo(0, hy + 216); ctx.lineTo(W, hy + 216); ctx.stroke();
    speech(ctx, this.line, 390, hy + 44, 270, 180, hy + 100, { t: this.lineT, size: 17 });
    // tabs
    const tabs = [['swap', 'Rare swaps'], ['found', 'Sell finds'], ['spare', 'Spares ½']];
    const tw = (W - 20 - 16) / 3;
    tabs.forEach(([id, label], i) => ui.button(ctx, { id: 'stab_' + id, x: 10 + i * (tw + 8), y: hy + 226, w: tw, h: 46, label, size: 17, style: this.sellTab === id ? 'primary' : 'secondary', color: this.sellTab === id ? '#e2a33b' : undefined, onTap: () => { this.sellTab = id; this.scroll = 0; this.scrollV = 0; if (id === 'swap') this.say(pick(SHOPS.sell.lines.rare), 'wave'); } }));
    const sw = this.tabSparkle || 0; void sw;
    icon(ctx, 'sparkle', 10 + tw - 14, hy + 232 + Math.sin(t * 4) * 2, 18, PAL.butter);
    if (this.sellTab === 'swap') return this.drawSwap(ctx, this.listArea());
    // rows
    const area = this.listArea();
    const ids = this.sellRows();
    const rh = 96;
    const extra = this.sellTab === 'found' && ids.length ? 80 : 0;
    this.maxScroll = Math.max(0, ids.length * rh + extra + 20 - (area.y1 - area.y0));
    this.sellCells = [];
    ctx.save(); ctx.beginPath(); ctx.rect(0, area.y0, W, area.y1 - area.y0); ctx.clip();
    let y = area.y0 + 8 - this.scroll;
    if (extra) {
      const total = ids.reduce((a, id) => a + (canSell(st, id) ? sellValue(id) * st.inventory[id] : 0), 0);
      const r = { x: 60, y: y + 6, w: W - 120, h: 58 };
      fakeButton(ctx, r, `Sell all finds  +${total}`, { color: '#e2a33b', textColor: PAL.ink, size: 22 });
      icon(ctx, 'coin', r.x + 30, r.y + 29, 28);
      this.sellCells.push({ ...r, all: true });
      y += extra;
    }
    for (const id of ids) {
      if (y + rh >= area.y0 && y <= area.y1) {
        const it = ITEMS[id], n = st.inventory[id], v = sellValue(id), ok = canSell(st, id);
        ctx.fillStyle = PAL.shadow; roundRect(ctx, 14, y + 5, W - 28, rh - 10, 18); ctx.fill();
        ctx.fillStyle = PAL.cream; roundRect(ctx, 14, y, W - 28, rh - 10, 18); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
        ctx.fillStyle = '#fff'; ell(ctx, 60, y + 43, 34, 34); ctx.fill();
        drawItemArt(ctx, id, 60, y + 42, 62, { t, bob: false });
        text(ctx, it.name, 106, y + 28, { size: 20, align: 'left', maxWidth: 220 });
        text(ctx, `x${n}  ·  ${it.kind === 'found' ? 'walk find' : it.rare ? 'keepsake: finds\u2019 worth' : 'half of ' + it.price}`, 106, y + 58, { size: 15, align: 'left', color: 'rgba(59,42,34,0.7)', maxWidth: 220 });
        const r = { x: W - 150, y: y + 16, w: 122, h: 54 };
        if (ok) { fakeButton(ctx, r, `+${v}`, { color: '#e2a33b', textColor: PAL.ink, size: 22, down: this.pressSell === id }); icon(ctx, 'coin', r.x + 24, r.y + 27, 22); }
        else { ctx.fillStyle = '#eee3d6'; roundRect(ctx, r.x, r.y, r.w, r.h, 14); ctx.fill(); text(ctx, inUse(st, id) ? 'In use' : '-', r.x + r.w / 2, r.y + r.h / 2, { size: 17, color: 'rgba(59,42,34,0.6)' }); }
        this.sellCells.push({ ...r, id, ok });
      }
      y += rh;
    }
    if (!ids.length) {
      drawItemArt(ctx, this.sellTab === 'found' ? 'pinecone' : 'ball', W / 2, area.y0 + 90, 90, { t, locked: true });
      wrapText(ctx, this.sellTab === 'found' ? 'No walk finds yet. Go for a walk: pups sniff out shells, coins, feathers and more!' : 'No spare items to sell right now.', 60, area.y0 + 160, W - 120, { size: 19, align: 'left', color: INK });
    }
    ctx.restore();
    this.scrollbar(ctx, area);
  },
  // ---------------- rare swaps ----------------
  // Today's rare treasures from Mags: trade the listed walk finds for an item no shop sells.
  drawSwap(ctx, area) {
    const st = game.state, t = game.time, now = game.now();
    const offers = swapOffers(now), ch = 262;
    const foot = 96;
    this.maxScroll = Math.max(0, offers.length * (ch + 14) + foot + 16 - (area.y1 - area.y0));
    this.sellCells = [];
    ctx.save(); ctx.beginPath(); ctx.rect(0, area.y0, W, area.y1 - area.y0); ctx.clip();
    let y = area.y0 + 10 - this.scroll;
    offers.forEach((id, k) => {
      const it = ITEMS[id], owned = ownedCount(st, id) > 0, needs = swapNeeds(st, id), res = canSwap(st, id, now);
      const x = 14, w = W - 28;
      // card
      ctx.fillStyle = PAL.shadow; roundRect(ctx, x, y + 6, w, ch, 22); ctx.fill();
      const g = ctx.createLinearGradient(0, y, 0, y + ch); g.addColorStop(0, '#fffaf0'); g.addColorStop(1, '#fbecc9');
      ctx.fillStyle = g; roundRect(ctx, x, y, w, ch, 22); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
      ctx.strokeStyle = '#e2b04a'; ctx.lineWidth = 2; ctx.setLineDash([7, 6]); roundRect(ctx, x + 7, y + 7, w - 14, ch - 14, 16); ctx.stroke(); ctx.setLineDash([]);
      // ribbon
      ctx.save(); ctx.translate(x + 18, y - 6); ctx.fillStyle = k ? PAL.lilac : PAL.coral; roundRect(ctx, 0, 0, k ? 120 : 160, 28, 8); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
      text(ctx, k ? 'ALSO TODAY' : "TODAY'S TREASURE", (k ? 120 : 160) / 2, 15, { size: 13.5, color: '#fff', weight: 900 }); ctx.restore();
      // art on a little velvet cushion
      const ax = x + 88, ay = y + 90;
      ctx.fillStyle = '#7d3a62'; ell(ctx, ax, ay + 46, 62, 14); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
      ctx.fillStyle = '#9b4a72'; ell(ctx, ax, ay + 42, 56, 10); ctx.fill();
      drawItemArt(ctx, id, ax, ay, 118, { t });
      // name + tags
      const rx = x + 172, rw = w - 172 - 16;
      ctx.font = dfont(23); ctx.fillStyle = PAL.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(it.name, rx, y + 26, rw);
      const kind = it.kind === 'toy' ? 'Toy' : it.style === 'hat' ? 'Hat' : it.style === 'sweater' ? 'Knit' : it.style === 'bow' ? 'Bow' : it.style === 'bandana' ? 'Bandana' : 'Collar';
      this.chip(ctx, `Rare ${kind} · no shop sells it`, rx, y + 60, { size: 13, fill: PAL.butter });
      wrapText(ctx, it.desc, rx, y + 98, rw, { size: 15, color: 'rgba(59,42,34,0.85)', weight: 700, lineH: 1.25 });
      // what Mags wants: have / need for each find
      const ry = y + 196;
      text(ctx, owned ? 'Yours! Tap to try it on' : 'Mags wants:', x + 22, ry - 22, { size: 15, align: 'left', color: owned ? '#3f7a45' : INK });
      if (!owned) needs.forEach((r, i) => {
        const bx = x + 46 + i * 70, ok = r.have >= r.need;
        ell(ctx, bx, ry + 18, 26, 26); ctx.fillStyle = ok ? '#e3f2df' : '#fff'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = ok ? '#5f9a6a' : 'rgba(90,61,49,0.55)'; ctx.stroke();
        drawItemArt(ctx, r.id, bx, ry + 16, 38, { bob: false, locked: r.have <= 0 });
        ctx.fillStyle = ok ? '#5f9a6a' : PAL.coral; roundRect(ctx, bx - 22, ry + 34, 44, 20, 10); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
        text(ctx, `${Math.min(r.have, r.need)}/${r.need}`, bx, ry + 45, { size: 13.5, color: '#fff', weight: 900 });
        this.sellCells.push({ x: bx - 28, y: ry - 10, w: 56, h: 66, find: r.id });
      });
      const br = { x: x + w - 150, y: ry - 4, w: 132, h: 58 };
      if (owned) {
        const dog = st.dogs.find(d => isWearing(d, id));
        fakeButton(ctx, br, it.kind === 'accessory' ? (dog ? 'Worn' : 'Try on') : 'In bag', { color: PAL.mint, textColor: PAL.ink, size: 20, down: this.pressSell === id });
      } else {
        const short = res.short ? res.short.reduce((a, r) => a + r.need - r.have, 0) : 0;
        fakeButton(ctx, br, res.ok ? 'Swap!' : `Need ${short} more`, { color: PAL.butter, textColor: PAL.ink, size: res.ok ? 24 : 17, disabled: !res.ok });
        if (res.ok) { const pul = Math.sin(t * 5) * 0.5 + 0.5; ctx.globalAlpha = pul; icon(ctx, 'sparkle', br.x + br.w - 8, br.y + 4, 20, PAL.butter); ctx.globalAlpha = 1; }
      }
      this.sellCells.push({ ...br, swap: id, ok: res.ok, owned });
      this.sellCells.push({ x, y, w, h: ch, card: id });
      y += ch + 14;
    });
    // footer: when the stock changes, tomorrow's teaser
    const nx = new Date(now); nx.setHours(24, 0, 0, 0);
    const left = Math.max(0, nx.getTime() - now), hh = Math.floor(left / 3600000), mm = Math.floor(left / 60000) % 60;
    const tomorrow = swapOffers(nx.getTime() + 3600000)[0];
    ctx.fillStyle = 'rgba(255,250,240,0.7)'; roundRect(ctx, 14, y + 4, W - 28, foot - 14, 18); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(90,61,49,0.4)'; ctx.stroke();
    ctx.save(); ctx.filter = 'brightness(0)'; ctx.globalAlpha = 0.35; drawItemArt(ctx, tomorrow, 58, y + 44, 56, { bob: false }); ctx.restore();
    text(ctx, '?', 58, y + 44, { size: 26, color: '#fff', weight: 900 });
    text(ctx, `New treasures in ${hh}h ${String(mm).padStart(2, '0')}m`, 100, y + 32, { size: 18, align: 'left', color: INK });
    text(ctx, 'Walk your pups to sniff out more finds!', 100, y + 58, { size: 14.5, align: 'left', weight: 700, color: 'rgba(59,42,34,0.75)' });
    ctx.restore();
    this.scrollbar(ctx, area);
  },
  trySwap(id, x = W / 2, y = H / 2) {
    const st = game.state, now = game.now(), res = canSwap(st, id, now), lines = SHOPS.sell.lines;
    if (!res.ok) {
      audio.play('fail');
      if (res.reason === 'finds') {
        const miss = res.short.map(r => `${r.need - r.have} ${ITEMS[r.id].name}`).join(', ');
        if (this.detail) this.toast('Still need ' + miss, PAL.terracotta, 2.4);
        this.say('Still need ' + miss + '.', 'sad', 2.4);
      }
      if (this.detail) this.detail.shake = 0.6;
      return;
    }
    const needs = swapNeeds(st, id);
    swap(st, id, now); game.save();
    audio.play('success'); setTimeout(() => audio.play('sparkle'), 180);
    if (this.detail) this.say(pick(lines.swap), 'happy', 1.8);
    // finds hop over to Mags, the treasure flies into your bag
    const mags = { x: 110, y: TOP + 140 };
    needs.forEach((r, i) => { for (let k = 0; k < Math.min(3, r.need); k++) this.parts.push({ kind: 'item', id: r.id, sx: x - 60 + i * 40, sy: y, x, y, target: mags, dur: 0.5 + (i + k) * 0.07, arc: 90, life: 3, onArrive: k === 0 && i === 0 ? () => audio.play('pop') : null }); });
    const bag = this.bagRect();
    this.parts.push({ kind: 'item', id, sx: x, sy: y - 40, x, y, target: { x: bag.x + bag.w / 2, y: bag.y + bag.h / 2 }, dur: 1.0, arc: 160, life: 3, onArrive: () => { this.bagBump = 1; audio.play('pop'); } });
    for (let i = 0; i < 14; i++) { const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 80; this.parts.push({ kind: i % 3 ? 'spark' : 'heart', x, y: y + 20, vx: Math.cos(a) * sp * 1.6, vy: Math.sin(a) * sp * 0.6, g: i % 3 ? 0 : 120, life: 0.7, max: 0.7, size: 14 + Math.random() * 8 }); }
    const msg = ITEMS[id].kind === 'accessory' ? 'Yours! Tap it to try it on' : 'Yours! Off to the toy basket';
    if (this.detail) this.toast(msg); else this.say(pick(lines.swap) + ' ' + msg + '.', 'happy', 2.4);
    if (this.detail) this.detail.pop = 0.6;
  },
  tapSell(p) {
    const st = game.state;
    if (this.sellTab === 'swap') {
      const cells = this.sellCells || [];
      const b = cells.find(c => c.swap && hit(c, p));
      if (b) { if (b.owned) this.openDetail(b.swap); else this.trySwap(b.swap, b.x + b.w / 2, b.y); return; }
      const f = cells.find(c => c.find && hit(c, p));
      if (f) { const have = st.inventory[f.find] || 0; audio.play('tap'); this.say(`${ITEMS[f.find].name}? You have ${have}. Worth ${sellValue(f.find)} coins each to me.`, 'idle', 2.2); return; }
      const c = cells.find(c => c.card && hit(c, p));
      if (c) this.openDetail(c.card);
      return;
    }
    const c = (this.sellCells || []).find(c => hit(c, p));
    if (!c) { const row = (this.sellCells || []).find(c => c.id && p.y >= c.y - 16 && p.y <= c.y + 70); if (row) this.openDetail(row.id); return; }
    if (c.all) {
      const ids = sellableIds(st, 'found');
      const count = ids.reduce((a, id) => a + (st.inventory[id] || 0), 0);
      const total = ids.reduce((a, id) => a + sellValue(id) * (st.inventory[id] || 0), 0);
      if (!count) return;
      ui.dialog({ title: 'Sell all finds?', icon: 'coin', dismissable: true,
        body: `Mags will take all ${count} walk find${count === 1 ? '' : 's'} (${ids.length} kind${ids.length === 1 ? '' : 's'}) for ${total} coins. Keepsakes can't be bought back!`,
        buttons: [{ id: 'sellall_no', label: 'Keep them', style: 'secondary' }, { id: 'sellall_yes', label: `Sell +${total}`, color: '#e2a33b', onTap: () => {
          let got = 0;
          for (const id of sellableIds(st, 'found')) while (canSell(st, id)) got += sell(st, id);
          if (got) this.afterSell(c.x + c.w / 2, c.y + 20, got, 16);
        } }] });
      return;
    }
    if (!c.ok) { this.say(SHOPS.sell.lines.inuse[0], 'sad'); audio.play('fail'); return; }
    const it = ITEMS[c.id];
    if (it.kind !== 'found' && isOneOff(c.id) && (st.inventory[c.id] || 0) <= 1) {
      // never quietly sell the last of something you use (brush, ball, disc, outfits, decor)
      const why = it.kind === 'toy' ? 'Your pups won\'t be able to play with it any more.' : it.kind === 'grooming' ? 'You\'ll need it again for grooming.' : it.kind === 'accessory' ? 'Nobody will be able to wear it.' : 'It will leave your home for good.';
      const v = sellValue(c.id);
      ui.dialog({ title: 'Sell your last one?', icon: 'paw', dismissable: true,
        body: it.rare ? `This is your only ${it.name}. ${why} It's a keepsake: no shop sells it, and Mags only pays what the finds were worth (${v}).` : `This is your only ${it.name}. ${why} Buying it again costs ${it.price} coins; Mags pays ${v}.`,
        buttons: [{ id: 'selllast_no', label: 'Keep it', style: 'secondary' }, { id: 'selllast_yes', label: `Sell +${v}`, color: '#e2a33b', onTap: () => {
          const got = sell(st, c.id); if (got) this.afterSell(c.x + c.w / 2, c.y + 20, got, Math.min(10, 3 + Math.floor(got / 8)));
        } }] });
      return;
    }
    const v = sell(st, c.id);
    if (v) this.afterSell(c.x + c.w / 2, c.y + 20, v, Math.min(10, 3 + Math.floor(v / 8)));
  },
  afterSell(x, y, v, n) {
    game.save();
    audio.play('coin');
    this.say(pick(SHOPS.sell.lines.buy), 'happy');
    this.coinsToWallet(x, y, n, () => { audio.play('coin'); });
    this.walletPop('+' + v, '#3f7a45');
    for (let i = 0; i < 8; i++) { const a = Math.random() * Math.PI * 2; this.parts.push({ kind: 'spark', x, y, vx: Math.cos(a) * 160, vy: Math.sin(a) * 160, g: 0, life: 0.5, max: 0.5, size: 16 }); }
  },

  // ---------------- bag ----------------
  drawBag(ctx) {
    const t = game.time, st = game.state;
    ctx.fillStyle = '#f3e1c7'; ctx.fillRect(0, TOP, W, H - TOP);
    ctx.fillStyle = '#ead2b0'; for (let x = -H; x < W; x += 34) { ctx.beginPath(); ctx.moveTo(x, TOP); ctx.lineTo(x + 14, TOP); ctx.lineTo(x + 14 + H, H); ctx.lineTo(x + H, H); ctx.closePath(); ctx.fill(); }
    const tw = (W - 20 - 6 * 5) / 7;
    BAG_TABS.forEach(([id, label], i) => ui.button(ctx, { id: 'btab_' + id, x: 10 + i * (tw + 5), y: TOP + 8, w: tw, h: 46, label, size: 15, style: this.bagTab === id ? 'primary' : 'secondary', color: this.bagTab === id ? PAL.terracotta : undefined, onTap: () => { this.bagTab = id; this.scroll = 0; } }));
    if (this.showOutfits()) this.drawOutfits(ctx, TOP + 62);
    this.drawGrid(ctx, this.listArea(), this.bagIds(), { tiers: false, mode: 'bag' });
    void t;
  },
  showOutfits() { return this.mode === 'bag' && (this.bagTab === 'all' || this.bagTab === 'style') && game.state.dogs.length > 0; },
  // Head-and-shoulders portrait of a dog (wearing `acc`) clipped into a circle.
  drawPortrait(ctx, dog, cx, cy, r, t) {
    ctx.save(); ell(ctx, cx, cy, r, r); ctx.clip();
    const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, 4, cx, cy, r * 1.2); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#f1dcc4');
    ctx.fillStyle = g; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    const o = { x: cx, y: 1000, scale: 1, facing: 1, pose: 'sit', view: 'front', t, expression: 'happy', tailWag: 0.6, now: game.now(), key: 'portrait_' + dog.id, shadow: false };
    const b = dogBounds(dog, o);
    o.scale = Math.min(3, (r * 2.8) / Math.max(1, b.h));
    const a = dogAnchors(dog, o);
    o.y += (cy - r * 0.2) - a.head.y;
    drawDog(ctx, dog, o);
    ctx.restore();
    ell(ctx, cx, cy, r, r); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  },
  drawOutfits(ctx, y) {
    const st = game.state, t = game.time, dogs = st.dogs;
    ctx.fillStyle = 'rgba(255,250,240,0.75)'; roundRect(ctx, 10, y, W - 20, OUTFIT_H - 8, 18); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(90,61,49,0.5)'; ctx.stroke();
    text(ctx, 'Wearing now', 22, y + 14, { size: 13, align: 'left', color: 'rgba(59,42,34,0.65)' });
    const n = Math.min(dogs.length, 4), cw = (W - 40) / n;
    dogs.slice(0, 4).forEach((dog, i) => {
      const cx = 20 + cw * i + cw / 2, cy = y + 56, r = 34;
      this.drawPortrait(ctx, dog, cx, cy, r, t);
      // one badge per slot: head item top-right, neck item bottom-right
      const worn = wornIds(dog);
      worn.forEach((wid) => { const head = wearSlot(wid) === 'headwear', bx = cx + r * 0.9, by2 = head ? cy - r * 0.68 : cy + r * 0.5; ctx.fillStyle = '#fff'; ell(ctx, bx, by2, 17, 17); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke(); drawItemArt(ctx, wid, bx, by2 - 1, 26, { bob: false }); });
      text(ctx, dog.name, cx, y + OUTFIT_H - 30, { size: 14, color: PAL.ink, maxWidth: cw - 8 });
      const wtxt = worn.length ? worn.map(w => ITEMS[w].name).join(' + ') : 'nothing yet';
      text(ctx, wtxt, cx, y + OUTFIT_H - 16, { size: 12, weight: 700, color: worn.length ? 'rgba(59,42,34,0.75)' : 'rgba(59,42,34,0.5)', maxWidth: cw - 8 });
      ui._frame.push({ id: 'outfit_' + i, x: cx - cw / 2, y, w: cw, h: OUTFIT_H - 8, sound: false, onTap: () => { if (worn.length) { this.openDetail(worn[0]); this.detail.dogIdx = st.dogs.indexOf(dog); } else { this.bagTab = 'style'; this.scroll = 0; audio.play('tap'); } } });
    });
  },

  // ---------------- HUD ----------------
  walletRect() { return this._wallet || { x: W - 250, y: 20, w: 170, h: 46 }; },
  bagRect() { return { x: W - 72, y: 14, w: 58, h: 58 }; },
  // "-60" / "+12" pops just under the wallet's coin count (never over the title or the card text).
  walletPop(str, color) { this.floats = this.floats.filter(f => !f.wallet); this.floats.push({ wallet: true, t: 0, str, color, pill: true, size: 17 }); },
  hudTitle() {
    const st = game.state;
    if (this.mode === 'street') return ['Market Lane', 'Shops · Swap cart · Daily deal'];
    if (this.mode === 'store') return [SHOPS[this.shopId].name, SHOPS[this.shopId].sub];
    if (this.mode === 'sell') return ["Mags' Swap & Sell", 'Rare swaps · Sell finds'];
    const n = Object.keys(ITEMS).filter(id => ownedCount(st, id) > 0).length;
    return ['Your Bag', `${n} ${n === 1 ? 'thing' : 'things'} packed`];
  },
  drawHUD(ctx) {
    const st = game.state;
    ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, W, TOP - 6);
    ctx.beginPath(); ctx.moveTo(0, TOP - 6); for (let x = 0; x <= W; x += 30) ctx.quadraticCurveTo(x + 15, TOP + 4, x + 30, TOP - 6); ctx.lineTo(W, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.beginPath(); ctx.moveTo(0, TOP - 6); for (let x = 0; x <= W; x += 30) ctx.quadraticCurveTo(x + 15, TOP + 4, x + 30, TOP - 6); ctx.stroke();
    if (this.mode !== 'street') ui.button(ctx, { id: 'shop_back', x: 14, y: 14, w: 58, h: 58, icon: 'back', style: 'round', color: PAL.cream, onTap: () => { this.closeDetail(); this.back(); } });
    const wr = this.drawWallet(ctx);
    const x0 = this.mode === 'street' ? 18 : 82, [title, subtitle] = this.hudTitle();
    // single-line title that shrinks to fit the HUD band (never wraps over the shop below)
    const mw = wr.x - x0 - 12; let fs = 32; ctx.font = dfont(fs);
    while (fs > 18 && ctx.measureText(title).width > mw) { fs--; ctx.font = dfont(fs); }
    ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const tyy = subtitle ? 34 : 44;
    ctx.fillStyle = 'rgba(90,61,49,0.28)'; ctx.fillText(title, x0 + 1, tyy + 3);
    ctx.lineWidth = Math.max(5, fs * 0.2); ctx.strokeStyle = PAL.cream; ctx.strokeText(title, x0, tyy);
    ctx.fillStyle = PAL.terracotta; ctx.fillText(title, x0, tyy); ctx.restore();
    if (subtitle) { ctx.save(); ctx.font = font(15, 800); let ss = 15; while (ss > 11 && ctx.measureText(subtitle).width > mw) { ss -= 0.5; ctx.font = font(ss, 800); } ctx.fillStyle = PAL.cocoa; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(subtitle, x0 + 2, 64); ctx.restore(); }
    this.drawBagButton(ctx);
  },
  // The shared wallet pill (ui.wallet), with a wobble when you're short and an animated coin count.
  drawWallet(ctx) {
    const st = game.state, br = this.bagRect();
    const wob = this.moneyFlash > 0 ? Math.sin(this.moneyFlash * 30) * 3 * this.moneyFlash : 0;
    ctx.save(); ctx.translate(wob, 0);
    const wr = ui.wallet(ctx, br.x - 10, 22, { money: Math.round(this.money), pawPoints: st.pawPoints || 0, align: 'right', h: 44 });
    if (this.pawFlash > 0) { ctx.globalAlpha = Math.min(1, this.pawFlash); ctx.lineWidth = 4; ctx.strokeStyle = PAL.coral; roundRect(ctx, wr.x - 3, wr.y - 3, wr.w + 6, wr.h + 6, wr.h / 2 + 3); ctx.stroke(); }
    ctx.restore();
    this._wallet = wr;
    if (!this.detail && !this.trans) ui._frame.push({ id: 'shop_wallet', x: wr.x, y: wr.y, w: wr.w, h: wr.h, onTap: () => this.earnDialog() });
    return wr;
  },
  // Tap the wallet: every way to earn coins and paw points, with buttons to go there.
  earnDialog() {
    const st = game.state;
    const lines = [...EARN_TIPS.coins.map(t => '\u2022 ' + t.line), '', ...EARN_TIPS.paw.map(t => '\u2022 ' + t.line)];
    ui.dialog({ title: 'Earning coins & paw points', icon: 'coin', dismissable: true, w: 480,
      body: `You have ${st.money || 0} coins and ${st.pawPoints || 0} paw points.\n\nCoins:\n${lines.slice(0, 3).join('\n')}\n\nPaw points (unlock more shop items):\n${lines.slice(4).join('\n')}`,
      buttons: [{ id: 'earn_d_contest', label: 'Contests', onTap: () => game.go('contest') }, { id: 'earn_d_walk', label: 'Walk', color: PAL.sage, onTap: () => game.go('walk') }, { id: 'earn_d_foster', label: 'Foster', color: PAL.lilac, onTap: () => game.go('foster') }] });
  },
  drawBagButton(ctx) {
    const st = game.state;
    const br = this.bagRect(); const bump = this.bagBump || 0;
    if (this.mode !== 'bag') {
      ui.button(ctx, { id: 'shop_bag', x: br.x, y: br.y - bump * 6, w: br.w, h: br.h, label: '', style: 'round', color: PAL.butter, onTap: () => { this.closeDetail(); this.transition(br.x + 29, br.y + 29, '#f3e1c7', () => { this.prevMode = this.mode; this.setMode('bag'); }); } });
      bagGlyph(ctx, br.x + br.w / 2, br.y + br.h / 2 + 2 - bump * 6, 32 + bump * 8);
      const n = Object.values(st.inventory).reduce((a, b) => a + (b > 0 ? b : 0), 0);
      ell(ctx, br.x + br.w - 4, br.y + 8, 14, 12); ctx.fillStyle = PAL.coral; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
      text(ctx, n > 99 ? '99+' : String(n), br.x + br.w - 4, br.y + 9, { size: 13, color: '#fff' });
    }
  },

  drawParticles(ctx) {
    for (const p of this.parts) {
      const a = p.max ? Math.min(1, p.life / p.max * 2) : 1;
      ctx.save(); ctx.globalAlpha = a; ctx.translate(p.x, p.y);
      if (p.kind === 'coin') { ctx.rotate(p.rot || 0); ctx.scale(Math.abs(Math.cos((p.age || 0) * 12)) * 0.7 + 0.3, 1); icon(ctx, 'coin', 0, 0, p.size || 22); }
      else if (p.kind === 'spark') icon(ctx, 'sparkle', 0, 0, p.size, PAL.butter);
      else if (p.kind === 'heart') icon(ctx, 'heart', 0, 0, p.size);
      else if (p.kind === 'item') { const u = ease(p.age / p.dur); const s = 1 - u * 0.6; ctx.scale(s, s); drawItemArt(ctx, p.id, 0, 0, 90, { bob: false }); }
      ctx.restore();
    }
    for (const f of this.floats) {
      const a = Math.min(1, (1.4 - f.t) * 2);
      ctx.save(); ctx.globalAlpha = a;
      if (f.wallet) { // pops beside the wallet, inside the HUD band
        const wr = this.walletRect(), sc = 0.7 + 0.3 * ease(f.t * 5);
        ctx.font = font(f.size, 900); const pw = ctx.measureText(f.str).width + 24, cx = wr.x + 34 + pw / 2 - 12, cy = wr.y + wr.h + 14 + Math.min(f.t, 0.6) * 4;
        ctx.translate(cx, cy); ctx.scale(sc, sc);
        ctx.fillStyle = PAL.shadow; roundRect(ctx, -pw / 2, -14, pw, 32, 16); ctx.fill();
        ctx.fillStyle = PAL.cream; roundRect(ctx, -pw / 2, -17, pw, 32, 16); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = f.color; ctx.stroke();
        text(ctx, f.str, 0, 0, { size: f.size, color: f.color, weight: 900 }); ctx.restore(); continue;
      }
      if (f.pill) {
        const fy = f.y - f.t * 30; ctx.font = font(f.size || 20, 800); const pw = ctx.measureText(f.str).width + 28;
        f.x = Math.max(pw / 2 + 8, Math.min(W - pw / 2 - 8, f.x));
        ctx.fillStyle = PAL.shadow; roundRect(ctx, f.x - pw / 2, fy - 16, pw, 36, 18); ctx.fill();
        ctx.fillStyle = PAL.cream; roundRect(ctx, f.x - pw / 2, fy - 19, pw, 36, 18); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = f.color; ctx.stroke();
        text(ctx, f.str, f.x, fy, { size: f.size || 20, color: f.color }); ctx.restore(); continue;
      }
      text(ctx, f.str, f.x, f.up ? f.y - f.t * 30 : f.y + 20 + f.t * 22, { size: f.size || 22, color: f.color, stroke: { color: '#fff', width: 5 } });
      ctx.restore();
    }
  },

  draw(ctx) {
    if (this.mode === 'street') this.drawStreet(ctx);
    else if (this.mode === 'store') {
      this.drawStoreHeader(ctx);
      this.drawGrid(ctx, this.listArea(), this.storeIds(), { tiers: true, mode: 'store' });
    } else if (this.mode === 'sell') this.drawSell(ctx);
    else if (this.mode === 'bag') this.drawBag(ctx);
    this.drawHUD(ctx);
    const n0 = ui._frame.length;
    drawNav(ctx, 'shop');
    // while an item card is open (or a transition runs) the nav only closes the card
    if (this.detail || this.trans) for (const b of ui._frame.slice(n0)) if (String(b.id).startsWith('nav_')) b.onTap = () => { if (this.detail) { this.closeDetail(); audio.play('tap'); } };
    if (this.detail) { this.drawDetail(ctx); this.drawWallet(ctx); }
    this.drawParticles(ctx);
    if (this.trans) {
      const tr = this.trans;
      if (tr.t < 0.32) { const r = ease(tr.t / 0.32) * 1300; ctx.fillStyle = tr.color; ell(ctx, tr.x, tr.y, r, r); ctx.fill(); }
      else { ctx.save(); ctx.globalAlpha = 1 - ease((tr.t - 0.32) / 0.38); ctx.fillStyle = tr.color; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    }
  },
};
void dayKey; void sellValue;
