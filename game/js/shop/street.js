// Market Lane: shop definitions, shopkeeper characters and street furniture, all procedural.
import { PAL, roundRect, text, font } from '../ui.js';
import { drawItemArt, shade } from './art.js';

const INK = PAL.cocoa;
const DISPLAY = '"Baloo 2", "Nunito", system-ui, sans-serif';
export const dfont = (px) => `800 ${px}px ${DISPLAY}`;

export const SHOPS = {
  pantry: {
    name: "Bramble's Pantry", sub: 'Food · Treats · Grooming · Toys', keeper: 'bramble', keeperName: 'Bramble',
    wall: '#eab57a', trim: '#8a5230', awning: ['#5fae5a', '#fff6ea'], sign: '#3f7a45', interior: '#f6e3c6', interior2: '#ecd0a8',
    tabs: [['all', 'All'], ['food', 'Food'], ['treat', 'Treats'], ['grooming', 'Groom'], ['toy', 'Toys']],
    display: ['kibble', 'squeaky', 'premium_food'],
    shelf: ['puppy_food', 'chicken_stew', 'shampoo', 'ball', 'rope', 'pb_cookie'],
    lines: {
      hello: ['Hello hello! Mind the crumbs.', 'Something tasty for your pup?'],
      timed: {
        morning: ['Morning! Fresh biscuits just out of the oven.', 'Good morning, dear! Breakfast for the pup?'],
        afternoon: ['Afternoon, dear! The kettle’s on.', 'Good afternoon! Peanut cookies are still warm.'],
        evening: ['Evening, dear! Supper for the little one?', 'Good evening! Last batch of biscuits today.'],
        night: ['Up late, dear? I’m just closing up the jars.', 'Shh, the shop cat’s asleep. A midnight snack?'],
      },
      buy: ['Lovely choice!', 'Pop that in your bag, dear.', 'Tails will wag for that one!'],
      poor: ['Ooh, a few coins short. Contests pay well!', 'Not quite enough, dear. Mags buys walk finds!'],
      locked: ['That one’s for seasoned trainers. Earn paw points!'],
      owned: ['You’ve already got one of those!'],
    },
  },
  boutique: {
    name: 'Velvet Ribbon', sub: 'Collars · Bandanas · Bows · Knits · Hats', keeper: 'clementine', keeperName: 'Clementine',
    wall: '#f3bfcd', trim: '#9b4a72', awning: ['#c76b98', '#fff6ea'], sign: '#7d3a62', interior: '#fbe4ea', interior2: '#f4cfd9',
    tabs: [['all', 'All'], ['collar', 'Collars'], ['bandana', 'Bandanas'], ['bow', 'Bows'], ['sweater', 'Knits'], ['hat', 'Hats']],
    display: ['bow_pink', 'hat_party', 'bandana_picnic'],
    shelf: ['collar_red', 'hat_straw', 'bow_lilac', 'sweater_stripe', 'collar_star', 'hat_beanie'],
    lines: {
      timed: { morning: ['Bonjour, darling! An early fitting?'], afternoon: ['Good afternoon, darling!'], evening: ['Bonsoir, darling! Dressing for dinner?'], night: ['Bonne nuit... a late fitting? How chic.'] },
      hello: ['Bonjour, darling! Shall we try something on?', 'Every pup deserves a signature look.', 'Fresh from my sewing table!'],
      buy: ['Magnifique!', 'Simply darling on them.', 'Wear it with pride, petal.'],
      poor: ['Alas, darling, the purse is a little light.', 'Save up, and I’ll keep it pressed for you.'],
      locked: ['Reserved for champions, darling. Earn more paw points!'],
      owned: ['You already own this little treasure.'],
    },
  },
  home: {
    name: 'Burrow & Bloom', sub: 'Walls · Floors · Rugs · Beds', keeper: 'hazel', keeperName: 'Hazel',
    wall: '#a9cbe0', trim: '#3b5f86', awning: ['#4a7fd8', '#fff6ea'], sign: '#2f5487', interior: '#e3eef3', interior2: '#cfe0ea',
    tabs: [['all', 'All'], ['wallpaper', 'Walls'], ['floor', 'Floors'], ['rug', 'Rugs'], ['bed', 'Beds']],
    display: ['bed_cushion', 'rug_paw'],
    shelf: ['wallpaper_mint', 'wallpaper_stars', 'floor_checker', 'rug_round_red', 'bed_tent', 'wallpaper_rose'],
    lines: {
      timed: { morning: ['Morning, petal! The paint’s barely dry.'], afternoon: ['Afternoon, petal! Come and make your burrow bloom.'], evening: ['Evening, petal! Time to make things cosy.'], night: ['Late one, petal? Perfect time to plan a snug bed.'] },
      hello: ['Hello, petal! Come and make your burrow bloom.', 'Mind the paint pots, they’re still wet.', 'A cosy home makes a calm pup.'],
      buy: ['Oh, that’ll brighten the whole burrow!', 'Shall I wrap it? Ah, you’ll carry it.', 'A fine choice for napping.'],
      poor: ['Oh dear, not quite enough coins yet.', 'Come back after a contest win, petal!'],
      locked: ['That’s a special order. Earn paw points first.'],
      owned: ['That’s already yours. Place it in your home!'],
    },
  },
  sell: {
    name: "Mags' Swap & Sell", keeper: 'mags', keeperName: 'Mags', interior: '#efe1c8', interior2: '#e2cba6',
    lines: {
      timed: { morning: ['Caw! Early bird gets the shiny things!'], afternoon: ['Afternoon! What did your pup dig up?'], evening: ['Evening, love. Last trades before dark!'], night: ['Night owl, eh? I never sleep near treasure.'] },
      hello: ['Shiny things? Odd things? I buy ’em all!', 'Caw! What did your pup dig up today?', 'Walk finds paid in full. Spares at half price.'],
      buy: ['Ooh, lovely! Pleasure doing business.', 'Caw! Into the collection it goes.', 'Shiny shiny! Here’s your coin.'],
      none: ['Nothing to swap? Take your pup on a walk, they find all sorts!'],
      swap: ['Caw! A fair trade. It suits your pup!', 'Deal! Treasure for treasure.', 'Into your bag it goes. Nobody else has one!'],
      short: ['Bring me the finds and it’s yours, love.', 'A few finds short. Your pup’s nose will sort it!'],
      rare: ['Today’s treasure! You won’t find it in any shop.', 'Swap me your walk finds for something special.'],
      inuse: ['That one’s being used, love. I won’t take the last one.'],
    },
  },
};

// Time-of-day bucket for a real-clock hour (0-23).
export function dayPart(hour) { return hour >= 5 && hour < 12 ? 'morning' : hour < 17 && hour >= 12 ? 'afternoon' : hour >= 17 && hour < 21 ? 'evening' : 'night'; }
// A shopkeeper's opening line: their time-of-day greeting about half the time, otherwise a general hello
// (never a 'Morning!' line at night).
export function greeting(key, hour) {
  const L = SHOPS[key].lines, timed = L.timed && L.timed[dayPart(hour)];
  const pool = timed && (key === 'pantry' || Math.random() < 0.6 || !L.hello.length) ? timed : L.hello;
  return pool[Math.floor(Math.random() * pool.length)];
}

const blink = (t, off = 0) => ((t + off) % 4.1) < 0.13;
function ell(ctx, x, y, rx, ry, r = 0) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, r, 0, Math.PI * 2); }
function fs(ctx, f, lw = 3) { ctx.fillStyle = f; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke(); }
function eyes(ctx, x1, x2, y, r, t, mood, off = 0, color = INK) {
  ctx.lineWidth = 3; ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineCap = 'round';
  for (const x of [x1, x2]) {
    if (mood === 'happy') { ctx.beginPath(); ctx.arc(x, y + r * 0.5, r, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
    else if (blink(t, off)) { ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.stroke(); }
    else { ell(ctx, x, y, r * 0.8, r); ctx.fill(); ctx.fillStyle = '#fff'; ell(ctx, x - r * 0.25, y - r * 0.35, r * 0.28, r * 0.28); ctx.fill(); ctx.fillStyle = color; }
  }
}
function cheeks(ctx, x1, x2, y, r) { ctx.fillStyle = 'rgba(239,138,106,0.45)'; ell(ctx, x1, y, r, r * 0.6); ctx.fill(); ell(ctx, x2, y, r, r * 0.6); ctx.fill(); }
function mouth(ctx, x, y, w, mood) {
  ctx.beginPath(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK;
  if (mood === 'sad') ctx.arc(x, y + w * 0.7, w * 0.6, Math.PI * 1.2, Math.PI * 1.8);
  else if (mood === 'happy') { ctx.arc(x, y, w * 0.7, 0.1, Math.PI - 0.1); ctx.fillStyle = '#c8644a'; ctx.fill(); }
  else ctx.arc(x, y - w * 0.3, w * 0.55, 0.3, Math.PI - 0.3);
  ctx.stroke();
}

// Shopkeeper bust. (x, y) = the counter line under the bust; s = scale (1 = ~120 px tall).
export function drawKeeper(ctx, who, x, y, s, t, mood = 'idle') {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const bounce = mood === 'happy' ? -Math.abs(Math.sin(t * 9)) * 6 : 0;
  const breathe = Math.sin(t * 2.2) * 1.5;
  ctx.translate(0, bounce);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const wave = mood === 'wave' || mood === 'happy' ? Math.sin(t * 10) * 0.35 : 0;
  if (who === 'bramble') {
    // spines
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) { const a = Math.PI * (1.02 + i / 16 * 0.96), r = i % 2 ? 58 : 72; ctx.lineTo(Math.cos(a) * r, -58 + Math.sin(a) * r * 0.95 + breathe); }
    ctx.lineTo(60, 0); ctx.lineTo(-60, 0); ctx.closePath(); fs(ctx, '#6e4a31');
    ctx.strokeStyle = '#9a7052'; ctx.lineWidth = 2; for (let i = 1; i < 16; i += 2) { const a = Math.PI * (1.02 + i / 16 * 0.96); ctx.beginPath(); ctx.moveTo(Math.cos(a) * 30, -58 + Math.sin(a) * 28); ctx.lineTo(Math.cos(a) * 50, -58 + Math.sin(a) * 48); ctx.stroke(); }
    // body + apron
    ell(ctx, 0, 0, 46, 34 + breathe); fs(ctx, '#f3dfc0');
    ctx.beginPath(); ctx.moveTo(-28, -22); ctx.lineTo(28, -22); ctx.lineTo(34, 2); ctx.lineTo(-34, 2); ctx.closePath(); fs(ctx, '#5fae5a');
    roundRect(ctx, -10, -14, 20, 12, 3); fs(ctx, '#4b9447', 2);
    // arms
    ctx.save(); ctx.translate(38, -16); ctx.rotate(-0.6 + wave * 2 - (mood === 'wave' || mood === 'happy' ? 1.6 : 0)); ell(ctx, 0, -12, 9, 16); fs(ctx, '#e8cfa8'); ctx.restore();
    ell(ctx, -36, -10, 9, 14, 0.4); fs(ctx, '#e8cfa8');
    // face
    ell(ctx, 0, -62 + breathe, 34, 30); fs(ctx, '#f3dfc0');
    ctx.beginPath(); ctx.moveTo(-14, -56 + breathe); ctx.quadraticCurveTo(0, -30 + breathe, 14, -56 + breathe); fs(ctx, '#f3dfc0', 2);
    ell(ctx, 0, -44 + breathe, 6, 5); ctx.fillStyle = INK; ctx.fill();
    eyes(ctx, -13, 13, -66 + breathe, 4.5, t, mood);
    cheeks(ctx, -22, 22, -54 + breathe, 6);
    mouth(ctx, 0, -38 + breathe, 7, mood);
    // flat cap
    ctx.beginPath(); ctx.ellipse(0, -88 + breathe, 32, 12, 0, Math.PI, 0); ctx.lineTo(38, -84 + breathe); ctx.quadraticCurveTo(0, -80 + breathe, -32, -88 + breathe); fs(ctx, '#c8644a');
    ell(ctx, 0, -98 + breathe, 4, 3); fs(ctx, '#a84f39', 2);
  } else if (who === 'clementine') {
    const sw = Math.sin(t * 1.6) * 0.3;
    // tail
    ctx.beginPath(); ctx.moveTo(40, 0); ctx.quadraticCurveTo(80, -20 + sw * 30, 66, -70 + sw * 20); ctx.lineWidth = 15; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 9; ctx.strokeStyle = '#b8b0c8'; ctx.stroke();
    // body (dress)
    ctx.beginPath(); ctx.moveTo(-40, 0); ctx.quadraticCurveTo(-38, -36, -18, -40); ctx.lineTo(18, -40); ctx.quadraticCurveTo(38, -36, 40, 0); ctx.closePath(); fs(ctx, '#7d3a62');
    ctx.fillStyle = '#fff'; for (let i = -30; i <= 30; i += 12) for (let j = -30; j <= -6; j += 12) { ell(ctx, i + (j % 24 ? 6 : 0), j, 2, 2); ctx.fill(); }
    // tape measure
    ctx.beginPath(); ctx.moveTo(-20, -40); ctx.quadraticCurveTo(-24, -18, -22, 2); ctx.lineWidth = 7; ctx.strokeStyle = '#f2c14e'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(20, -40); ctx.quadraticCurveTo(26, -20, 20, -4); ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 1; for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.moveTo(-23, -34 + k * 6); ctx.lineTo(-19, -34 + k * 6); ctx.stroke(); }
    // arm
    ctx.save(); ctx.translate(-36, -20); ctx.rotate(0.5 - (mood === 'wave' || mood === 'happy' ? 2.2 + wave * 2 : 0)); ell(ctx, 0, -12, 8, 16); fs(ctx, '#b8b0c8'); ctx.restore();
    // head
    const hy = -78 + breathe;
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sx * 30, hy - 14); ctx.lineTo(sx * 26, hy - 50); ctx.lineTo(sx * 6, hy - 28); ctx.closePath(); fs(ctx, '#b8b0c8'); ctx.beginPath(); ctx.moveTo(sx * 25, hy - 20); ctx.lineTo(sx * 23, hy - 40); ctx.lineTo(sx * 12, hy - 28); ctx.closePath(); ctx.fillStyle = PAL.rose; ctx.fill(); }
    ell(ctx, 0, hy, 38, 32); fs(ctx, '#b8b0c8');
    ell(ctx, 0, hy + 12, 18, 13); ctx.fillStyle = '#ece6f2'; ctx.fill();
    if (mood === 'idle' && !blink(t, 1.3)) { // elegant half-lidded eyes
      for (const sx of [-1, 1]) { ell(ctx, sx * 14, hy - 4, 7, 6); ctx.fillStyle = '#9cc57a'; ctx.fill(); ctx.fillStyle = INK; ell(ctx, sx * 14, hy - 3, 2, 5); ctx.fill(); ctx.beginPath(); ctx.moveTo(sx * 6, hy - 6); ctx.lineTo(sx * 22, hy - 6); ctx.lineWidth = 3; ctx.stroke(); ctx.beginPath(); ctx.moveTo(sx * 21, hy - 6); ctx.lineTo(sx * 26, hy - 10); ctx.stroke(); }
    } else eyes(ctx, -14, 14, hy - 4, 5, t, mood, 1.3);
    ctx.beginPath(); ctx.moveTo(-4, hy + 6); ctx.lineTo(4, hy + 6); ctx.lineTo(0, hy + 10); ctx.closePath(); ctx.fillStyle = PAL.coral; ctx.fill();
    mouth(ctx, 0, hy + 15, 6, mood);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.5; for (const sx of [-1, 1]) for (const k of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sx * 14, hy + 10 + k * 2); ctx.lineTo(sx * 40, hy + 6 + k * 6); ctx.stroke(); }
    cheeks(ctx, -24, 24, hy + 8, 5);
    // pearls
    for (let i = -4; i <= 4; i++) { ell(ctx, i * 6, -44 + Math.abs(i) * -0.8 + i * i * 0.3, 3.4, 3.4); fs(ctx, '#fff', 1.2); }
  } else if (who === 'hazel') {
    // Hazel the rabbit: gardener's cardigan, flower brooch, one floppy ear
    const hy = -78 + breathe;
    // body in a sage cardigan over a cream shirt
    ctx.beginPath(); ctx.moveTo(-44, 0); ctx.quadraticCurveTo(-44, -44, -16, -48); ctx.lineTo(16, -48); ctx.quadraticCurveTo(44, -44, 44, 0); ctx.closePath(); fs(ctx, '#7fae8a');
    ctx.beginPath(); ctx.moveTo(-14, -48); ctx.lineTo(0, -10); ctx.lineTo(14, -48); ctx.closePath(); fs(ctx, '#fff6ea', 2);
    ctx.strokeStyle = 'rgba(59,42,34,0.25)'; ctx.lineWidth = 2; for (let k = -36; k <= 36; k += 9) { ctx.beginPath(); ctx.moveTo(k, -38 + Math.abs(k) * 0.2); ctx.lineTo(k, -2); ctx.stroke(); }
    ctx.fillStyle = '#f2c14e'; for (const yy of [-30, -18, -6]) { ell(ctx, 10, yy, 2.6, 2.6); ctx.fill(); }
    // flower brooch
    ctx.save(); ctx.translate(-24, -32); for (let k = 0; k < 5; k++) { ell(ctx, Math.cos(k * 1.26) * 5, Math.sin(k * 1.26) * 5, 4, 4); fs(ctx, PAL.rose, 1.5); } ell(ctx, 0, 0, 3, 3); fs(ctx, PAL.butter, 1.5); ctx.restore();
    // waving paw with a tiny trowel
    ctx.save(); ctx.translate(40, -22); ctx.rotate(0.4 - (mood === 'wave' || mood === 'happy' ? 2 + wave * 2 : 0));
    ell(ctx, 0, -12, 9, 16); fs(ctx, '#7fae8a'); ell(ctx, 0, -28, 7, 6); fs(ctx, '#efe4d6', 2);
    ctx.restore();
    ell(ctx, -38, -12, 9, 14, 0.4); fs(ctx, '#7fae8a');
    // ears (left upright, right flopped)
    ctx.save(); ctx.translate(-14, hy - 26); ctx.rotate(-0.15 + Math.sin(t * 1.7) * 0.04);
    ell(ctx, 0, -30, 11, 32); fs(ctx, '#efe4d6'); ell(ctx, 0, -28, 5.5, 24); ctx.fillStyle = PAL.rose; ctx.fill(); ctx.restore();
    ctx.save(); ctx.translate(16, hy - 24); ctx.rotate(1.1 + Math.sin(t * 1.3 + 1) * 0.06);
    ell(ctx, 0, -26, 10, 28); fs(ctx, '#efe4d6'); ell(ctx, 0, -24, 5, 20); ctx.fillStyle = PAL.rose; ctx.fill(); ctx.restore();
    // head
    ell(ctx, 0, hy, 36, 31); fs(ctx, '#efe4d6');
    ell(ctx, 0, hy + 12, 15, 11); ctx.fillStyle = '#fffaf2'; ctx.fill();
    eyes(ctx, -13, 13, hy - 4, 5, t, mood, 2.1);
    ctx.beginPath(); ctx.moveTo(-4, hy + 5); ctx.lineTo(4, hy + 5); ctx.lineTo(0, hy + 9); ctx.closePath(); ctx.fillStyle = PAL.coral; ctx.fill();
    roundRect(ctx, -4, hy + 13, 8, 7, 1.5); fs(ctx, '#fff', 1.5); ctx.beginPath(); ctx.moveTo(0, hy + 13); ctx.lineTo(0, hy + 20); ctx.lineWidth = 1; ctx.stroke();
    mouth(ctx, 0, hy + 12, 5, mood === 'happy' ? 'idle' : mood);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.3; for (const sx of [-1, 1]) for (const k of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sx * 12, hy + 9 + k * 2); ctx.lineTo(sx * 34, hy + 6 + k * 5); ctx.stroke(); }
    cheeks(ctx, -22, 22, hy + 7, 5);
    // little round spectacles pushed up on the head
    ctx.strokeStyle = '#8a5230'; ctx.lineWidth = 2; for (const sx of [-1, 1]) { ell(ctx, sx * 9, hy - 24, 6, 5); ctx.stroke(); } ctx.beginPath(); ctx.moveTo(-3, hy - 24); ctx.lineTo(3, hy - 24); ctx.stroke();
  } else if (who === 'mags') {
    // tail
    ctx.beginPath(); ctx.moveTo(26, -10); ctx.lineTo(80, -2 + Math.sin(t * 2) * 4); ctx.lineTo(78, 10 + Math.sin(t * 2) * 4); ctx.lineTo(24, 4); ctx.closePath(); fs(ctx, '#2d3a5a');
    // body
    ell(ctx, 0, -20, 38, 32 + breathe); fs(ctx, '#2b2b33');
    ell(ctx, -4, -14, 24, 22); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.save(); ctx.translate(26, -26); ctx.rotate(0.3 - (mood === 'happy' || mood === 'wave' ? 1.5 + wave * 2 : 0)); ell(ctx, 0, 10, 12, 24); fs(ctx, '#2d3a5a'); ctx.fillStyle = '#5e8fd0'; ell(ctx, 0, 4, 6, 12); ctx.fill(); ctx.fillStyle = '#fff'; ell(ctx, 0, 24, 6, 6); ctx.fill(); ctx.restore();
    // neckerchief
    ctx.beginPath(); ctx.moveTo(-20, -46); ctx.lineTo(16, -46); ctx.lineTo(-2, -30); ctx.closePath(); fs(ctx, '#e05d5d', 2);
    // head
    const hy = -66 + breathe;
    ell(ctx, 0, hy, 28, 25); fs(ctx, '#2b2b33');
    ctx.beginPath(); ctx.moveTo(-22, hy + 2); ctx.lineTo(-50, hy + 8); ctx.lineTo(-22, hy + 12); ctx.closePath(); fs(ctx, '#3b3b45', 2.5);
    if (mood === 'happy') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(-6, hy + 2, 6, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
    else if (blink(t, 0.7)) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-12, hy - 2); ctx.lineTo(0, hy - 2); ctx.stroke(); }
    else { ell(ctx, -6, hy - 2, 7, 7); ctx.fillStyle = '#fff'; ctx.fill(); ell(ctx, -7, hy - 2, 4, 4.5); ctx.fillStyle = '#111'; ctx.fill(); ctx.fillStyle = '#fff'; ell(ctx, -8.5, hy - 4, 1.5, 1.5); ctx.fill(); }
    // monocle
    ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 2.5; ell(ctx, -6, hy - 2, 10, 10); ctx.stroke(); ctx.beginPath(); ctx.moveTo(2, hy + 6); ctx.quadraticCurveTo(10, hy + 22, 4, hy + 34); ctx.lineWidth = 1.5; ctx.stroke();
    // cap
    ctx.beginPath(); ctx.ellipse(4, hy - 20, 20, 10, 0, Math.PI, 0); ctx.lineTo(-22, hy - 18); ctx.closePath(); fs(ctx, '#c8644a', 2.5);
  }
  ctx.restore();
}

// A speech bubble with a pointer toward (px, py). Returns nothing.
export function speech(ctx, str, x, y, w, px, py, { size = 19, t = 1 } = {}) {
  ctx.save();
  const a = Math.min(1, t * 6); ctx.globalAlpha = a;
  ctx.font = font(size, 800);
  // wrap
  const words = str.split(' '), wrap = (max) => { const out = []; let line = ''; for (const wd of words) { const tt = line ? line + ' ' + wd : wd; if (ctx.measureText(tt).width > max && line) { out.push(line); line = wd; } else line = tt; } out.push(line); return out; };
  let lines = wrap(w - 28); for (let m = w - 40; m > w * 0.5; m -= 12) { const l = wrap(m); if (l.length > lines.length) break; lines = l; } // even lines, no lonely last word
  const h = lines.length * size * 1.25 + 22;
  const sc = 0.85 + 0.15 * Math.min(1, t * 6);
  ctx.translate(x, y + h / 2); ctx.scale(sc, sc); ctx.translate(-x, -(y + h / 2));
  // one outline with a short, plump tail out of the side nearest the speaker (px, py)
  const x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, r = 18, left = px < x, ym = Math.max(y + r + 9, Math.min(y1 - r - 9, py)), L = 24, tipY = ym + Math.max(-8, Math.min(12, (py - ym) * 0.5));
  const path = () => {
    ctx.beginPath(); ctx.moveTo(x0 + r, y); ctx.arcTo(x1, y, x1, y1, r);
    if (!left) { ctx.lineTo(x1, ym - 10); ctx.quadraticCurveTo(x1 + L * 0.4, ym - 4, x1 + L, tipY); ctx.quadraticCurveTo(x1 + L * 0.3, ym + 10, x1, ym + 9); }
    ctx.arcTo(x1, y1, x0, y1, r); ctx.arcTo(x0, y1, x0, y, r);
    if (left) { ctx.lineTo(x0, ym + 9); ctx.quadraticCurveTo(x0 - L * 0.3, ym + 10, x0 - L, tipY); ctx.quadraticCurveTo(x0 - L * 0.4, ym - 4, x0, ym - 10); }
    ctx.arcTo(x0, y, x1, y, r); ctx.closePath();
  };
  ctx.save(); ctx.translate(0, 4); path(); ctx.fillStyle = PAL.shadow; ctx.fill(); ctx.restore();
  path(); ctx.fillStyle = PAL.white; ctx.fill(); ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = PAL.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, x, y + 11 + i * size * 1.25));
  ctx.restore();
  return h;
}

function scallopAwning(ctx, x, y, w, h, cols, t, n = 7) {
  const tx = (i) => x + i * w / n, bx = (i) => x - 4 + i * (w + 8) / n;
  for (let i = 0; i < n; i++) {
    ctx.beginPath(); ctx.moveTo(tx(i), y); ctx.lineTo(tx(i + 1), y); ctx.lineTo(bx(i + 1), y + h); ctx.lineTo(bx(i), y + h); ctx.closePath();
    ctx.fillStyle = cols[i % 2]; ctx.fill();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.fillRect(x, y, w, 5);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w + 4, y + h); ctx.lineTo(x - 4, y + h); ctx.closePath(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  const r = (w + 8) / n / 2;
  for (let i = 0; i < n; i++) {
    const cx = bx(i) + r, flap = 1 + Math.sin(t * 2.4 + i * 0.8) * 0.06;
    ctx.beginPath(); ctx.ellipse(cx, y + h, r, r * flap, 0, 0, Math.PI); ctx.fillStyle = cols[i % 2]; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  }
}

function signBoard(ctx, name, x, y, w, h, color) {
  ctx.fillStyle = PAL.shadow; roundRect(ctx, x, y + 4, w, h, 10); ctx.fill();
  ctx.fillStyle = color; roundRect(ctx, x, y, w, h, 10); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.5; roundRect(ctx, x + 5, y + 5, w - 10, h - 10, 7); ctx.stroke();
  let size = 24; ctx.font = dfont(size);
  const words = name.split(' ');
  let lines = [name];
  if (ctx.measureText(name).width > w - 16 && words.length > 1) { const mid = Math.ceil(words.length / 2); lines = [words.slice(0, mid).join(' '), words.slice(mid).join(' ')]; size = 20; }
  ctx.font = dfont(size); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff6ea';
  lines.forEach((l, i) => ctx.fillText(l, x + w / 2, y + h / 2 + (i - (lines.length - 1) / 2) * size * 0.95 + 2, w - 14));
}

// A shopfront facade. Returns door rect for the transition.
export function drawFacade(ctx, id, x, y, w, h, t, { pressed = false, keeperMood = 'idle', isLocked = () => false } = {}) {
  const s = SHOPS[id];
  ctx.save();
  if (pressed) { ctx.translate(x + w / 2, y + h); ctx.scale(0.97, 0.97); ctx.translate(-(x + w / 2), -(y + h)); }
  // roof styles
  ctx.lineJoin = 'round';
  if (id === 'home') {
    // chimney + smoke
    ctx.fillStyle = '#b5574a'; ctx.fillRect(x + w - 46, y - 26, 22, 40); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.strokeRect(x + w - 46, y - 26, 22, 40);
    for (let i = 0; i < 3; i++) { const p = (t * 0.35 + i / 3) % 1; ctx.globalAlpha = 0.7 * (1 - p); ell(ctx, x + w - 35 + Math.sin(p * 6 + i) * 6, y - 34 - p * 50, 7 + p * 10, 6 + p * 8); ctx.fillStyle = '#fff'; ctx.fill(); ctx.globalAlpha = 1; }
    ctx.beginPath(); ctx.moveTo(x - 8, y + 26); ctx.lineTo(x + w / 2, y - 22); ctx.lineTo(x + w + 8, y + 26); ctx.closePath(); fs(ctx, '#d56a52');
    ctx.strokeStyle = 'rgba(90,40,30,0.35)'; ctx.lineWidth = 2; for (let k = 1; k < 4; k++) { const yy = y - 22 + k * 12; const hw = (yy - (y - 22)) * (w / 2 + 8) / 48; ctx.beginPath(); ctx.moveTo(x + w / 2 - hw, yy); ctx.lineTo(x + w / 2 + hw, yy); ctx.stroke(); }
    ell(ctx, x + w / 2, y + 6, 9, 9); fs(ctx, '#fff6ea', 2.5); ctx.beginPath(); ctx.moveTo(x + w / 2, y - 2); ctx.lineTo(x + w / 2, y + 14); ctx.moveTo(x + w / 2 - 8, y + 6); ctx.lineTo(x + w / 2 + 8, y + 6); ctx.lineWidth = 1.5; ctx.stroke();
  } else if (id === 'boutique') {
    ctx.beginPath(); ctx.moveTo(x - 4, y + 22); ctx.bezierCurveTo(x + 10, y - 26, x + w - 10, y - 26, x + w + 4, y + 22); ctx.closePath(); fs(ctx, '#f8d6df');
    ctx.save(); ctx.translate(x + w / 2, y - 2); ctx.rotate(Math.sin(t * 1.5) * 0.06);
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(sx * 8, -12, sx * 22, -10, sx * 20, 0); ctx.bezierCurveTo(sx * 22, 10, sx * 8, 12, 0, 0); fs(ctx, '#c76b98', 2.5); }
    ell(ctx, 0, 0, 5, 5); fs(ctx, '#9b4a72', 2); ctx.restore();
  } else {
    ctx.fillStyle = '#c98b55'; for (let i = 0; i < 5; i++) { const bx = x + i * (w / 4.5); roundRect(ctx, bx, y - 6, w / 9, 30, 4); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke(); }
    ctx.fillStyle = '#c98b55'; ctx.fillRect(x - 6, y + 8, w + 12, 16); ctx.strokeRect(x - 6, y + 8, w + 12, 16);
  }
  // wall
  ctx.fillStyle = s.wall; ctx.fillRect(x, y + 22, w, h - 22); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.strokeRect(x, y + 22, w, h - 22);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; for (let j = y + 30; j < y + h; j += 14) for (let i = x + ((j - y) / 14 % 2) * 14; i < x + w - 10; i += 28) { roundRect(ctx, i + 2, j, 22, 9, 3); ctx.fill(); }
  // sign
  signBoard(ctx, s.name, x + 8, y + 32, w - 16, 54, s.sign);
  // awning
  const ay = y + 96;
  scallopAwning(ctx, x + 4, ay, w - 8, 26, s.awning, t, 6);
  // window
  const wx = x + 10, wy = ay + 46, ww = w * 0.64, wh = h - (wy - y) - 46;
  ctx.fillStyle = s.trim; roundRect(ctx, wx - 5, wy - 5, ww + 10, wh + 10, 10); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  const g = ctx.createLinearGradient(wx, wy, wx, wy + wh); g.addColorStop(0, '#fff1d6'); g.addColorStop(1, s.interior2 || '#f0d9b5');
  ctx.save(); roundRect(ctx, wx, wy, ww, wh, 7); ctx.fillStyle = g; ctx.fill(); ctx.clip();
  // shelves inside the window
  ctx.fillStyle = 'rgba(138,82,48,0.35)'; ctx.fillRect(wx, wy + 24, ww, 4);
  // back shelves with goods
  for (let k = 0; k < 2; k++) { const sy = wy + 50 + k * 56; if (sy > wy + wh - 150) break; ctx.fillStyle = 'rgba(138,82,48,0.55)'; ctx.fillRect(wx + 4, sy, ww - 8, 5); (s.shelf || []).slice(k * 3, k * 3 + 3).forEach((it, i) => drawItemArt(ctx, it, wx + 20 + i * (ww - 40) / 2, sy - 16, 30, { t, bob: false, locked: isLocked(it) })); }
  drawKeeper(ctx, s.keeper, wx + ww / 2, wy + wh - 26, Math.min(0.78, wh / 230), t, keeperMood);
  // counter
  ctx.fillStyle = shade(s.trim, 0.25); ctx.fillRect(wx, wy + wh - 28, ww, 28); ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(wx, wy + wh - 28, ww, 4);
  (s.display || []).forEach((it, i, arr) => drawItemArt(ctx, it, wx + ww * (i + 0.5) / arr.length, wy + wh - 22, 30, { t, bob: false }));
  // glass reflections
  ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.beginPath(); ctx.moveTo(wx + 8, wy); ctx.lineTo(wx + 30, wy); ctx.lineTo(wx, wy + 40); ctx.lineTo(wx, wy + 20); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(wx + ww - 30, wy + wh); ctx.lineTo(wx + ww - 14, wy + wh); ctx.lineTo(wx + ww, wy + wh - 26); ctx.lineTo(wx + ww, wy + wh - 50); ctx.closePath(); ctx.fill();
  ctx.restore();
  roundRect(ctx, wx, wy, ww, wh, 7); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  // planter
  const py = wy + wh + 8;
  for (let i = 0; i < 6; i++) { const fx = wx + 8 + i * (ww - 16) / 5; ctx.fillStyle = '#5fae5a'; ell(ctx, fx, py - 2, 7, 6); ctx.fill(); ctx.fillStyle = [PAL.coral, PAL.butter, PAL.rose, '#fff', PAL.lilac][i % 5]; ell(ctx, fx, py - 7 + Math.sin(t * 2 + i) * 1.2, 4.5, 4.5); ctx.fill(); }
  ctx.fillStyle = '#b5574a'; roundRect(ctx, wx - 2, py, ww + 4, 16, 4); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
  // door
  const dx = wx + ww + 10, dw = x + w - 8 - dx, dy = wy + 4, dh = y + h - dy;
  ctx.fillStyle = s.trim; roundRect(ctx, dx, dy, dw, dh + 6, 12); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = '#fff1d6'; roundRect(ctx, dx + 6, dy + 8, dw - 12, dh * 0.4, 8); ctx.fill(); ctx.stroke();
  ell(ctx, dx + dw - 10, dy + dh * 0.62, 3.5, 3.5); fs(ctx, '#f2c14e', 2);
  // swinging OPEN sign
  ctx.save(); ctx.translate(dx + dw / 2, dy + dh * 0.48); ctx.rotate(Math.sin(t * 1.8 + x) * 0.08);
  ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(0, -8); ctx.lineTo(6, 0); ctx.stroke();
  ctx.fillStyle = '#fff6ea'; roundRect(ctx, -dw / 2 + 4, 0, dw - 8, 16, 4); ctx.fill(); ctx.lineWidth = 2; ctx.stroke();
  ctx.font = font(10, 900); ctx.fillStyle = PAL.terracotta; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('OPEN', 0, 8.5);
  ctx.restore();
  // step
  ctx.fillStyle = '#cdbfae'; ctx.fillRect(dx - 4, y + h - 6, dw + 8, 8); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.strokeRect(dx - 4, y + h - 6, dw + 8, 8);
  ctx.restore();
  return { x: dx, y: dy, w: dw, h: dh };
}

// Bunting string between two points.
export function bunting(ctx, x0, y0, x1, y1, sag, t, n = 9) {
  ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath();
  const pt = (u) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u + Math.sin(u * Math.PI) * sag];
  for (let i = 0; i <= 20; i++) { const [px, py] = pt(i / 20); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.stroke();
  const cols = [PAL.coral, PAL.butter, PAL.sky, PAL.mint, PAL.rose, PAL.lilac];
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, [px, py] = pt(u), sw = Math.sin(t * 3 + i) * 0.12;
    ctx.save(); ctx.translate(px, py); ctx.rotate(sw);
    ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.lineTo(0, 20); ctx.closePath(); ctx.fillStyle = cols[i % cols.length]; ctx.fill(); ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }
}
