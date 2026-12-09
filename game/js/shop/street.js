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
  const words = str.split(' '), lines = []; let line = '';
  for (const wd of words) { const tt = line ? line + ' ' + wd : wd; if (ctx.measureText(tt).width > w - 28 && line) { lines.push(line); line = wd; } else line = tt; }
  lines.push(line);
  const h = lines.length * size * 1.25 + 22;
  const sc = 0.85 + 0.15 * Math.min(1, t * 6);
  ctx.translate(x, y + h / 2); ctx.scale(sc, sc); ctx.translate(-x, -(y + h / 2));
  ctx.fillStyle = PAL.shadow; roundRect(ctx, x - w / 2, y + 4, w, h, 18); ctx.fill();
  ctx.fillStyle = PAL.white; roundRect(ctx, x - w / 2, y, w, h, 18); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  // tail
  const tx = Math.max(x - w / 2 + 20, Math.min(x + w / 2 - 20, px));
  const ty = py < y ? y : y + h;
  ctx.beginPath(); ctx.moveTo(tx - 10, ty); ctx.lineTo(px, py); ctx.lineTo(tx + 10, ty); ctx.closePath(); ctx.fillStyle = PAL.white; ctx.fill(); ctx.stroke();
  ctx.fillRect(tx - 9, ty - (py < y ? -1 : 4), 18, 4);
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

// Mags' swap cart. (x, y) = top-left, w x h.
export function drawCart(ctx, x, y, w, h, t, { pressed = false, mood = 'idle' } = {}) {
  ctx.save();
  if (pressed) { ctx.translate(x + w / 2, y + h); ctx.scale(0.97, 0.97); ctx.translate(-(x + w / 2), -(y + h)); }
  const cx = x + w / 2;
  // umbrella pole
  ctx.fillStyle = '#8a5230'; ctx.fillRect(cx - 3, y + 20, 6, h * 0.55); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.strokeRect(cx - 3, y + 20, 6, h * 0.55);
  // umbrella
  const uw = w * 0.48, uy = y + 30;
  for (let i = 0; i < 6; i++) {
    const a0 = Math.PI + i * Math.PI / 6, a1 = a0 + Math.PI / 6;
    ctx.beginPath(); ctx.moveTo(cx, uy - 26); ctx.lineTo(cx + Math.cos(a0) * uw, uy + Math.sin(a0) * 10); ctx.quadraticCurveTo(cx + Math.cos((a0 + a1) / 2) * uw * 0.9, uy + 10, cx + Math.cos(a1) * uw, uy + Math.sin(a1) * 10); ctx.closePath();
    ctx.fillStyle = i % 2 ? '#fff6ea' : '#e2a33b'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
  }
  ell(ctx, cx, uy - 28, 4, 4); fs(ctx, '#e2a33b', 2);
  // Mags perched behind the counter
  drawKeeper(ctx, 'mags', cx - 20, y + h * 0.53, Math.min(0.9, h / 360), t, mood);
  // cart body
  const by = y + h * 0.52, bh = h * 0.3;
  ctx.fillStyle = '#c98b55'; roundRect(ctx, x + 8, by, w - 16, bh, 8); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.lineWidth = 2; for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(x + 10, by + i * bh / 4); ctx.lineTo(x + w - 10, by + i * bh / 4); ctx.stroke(); }
  // finds on the counter
  ['shell', 'old_coin', 'feather', 'marble', 'lost_key'].forEach((id, i) => drawItemArt(ctx, id, x + 30 + i * (w - 60) / 4, by - 6, 26, { t, bob: false }));
  ctx.fillStyle = '#fff6ea'; roundRect(ctx, x + 22, by + bh * 0.28, w - 44, bh * 0.46, 6); ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
  ctx.font = dfont(Math.min(22, bh * 0.36)); ctx.fillStyle = PAL.terracotta; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Swap & Sell', cx, by + bh * 0.52, w - 56);
  // wheels
  for (const wx of [x + 40, x + w - 40]) { ctx.save(); ctx.translate(wx, by + bh + 8); ell(ctx, 0, 0, 18, 18); fs(ctx, '#8a5230'); ctx.rotate(t * 0.2); ctx.strokeStyle = INK; ctx.lineWidth = 2; for (let k = 0; k < 4; k++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(14, 0); ctx.stroke(); } ell(ctx, 0, 0, 4, 4); fs(ctx, '#e2a33b', 1.5); ctx.restore(); }
  ctx.restore();
}

// Chalkboard A-frame with today's deal.
export function drawDealBoard(ctx, x, y, w, h, t, deal, itemName, { pressed = false, bought = false } = {}) {
  ctx.save();
  if (pressed) { ctx.translate(x + w / 2, y + h); ctx.scale(0.97, 0.97); ctx.translate(-(x + w / 2), -(y + h)); }
  ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x + 14, y + h - 30); ctx.lineTo(x + 4, y + h); ctx.moveTo(x + w - 14, y + h - 30); ctx.lineTo(x + w - 4, y + h); ctx.stroke();
  ctx.fillStyle = '#8a5230'; roundRect(ctx, x, y, w, h - 22, 10); ctx.fill(); ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#34413a'; roundRect(ctx, x + 8, y + 8, w - 16, h - 38, 6); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.06)'; for (let i = 0; i < 5; i++) { ell(ctx, x + 20 + i * 25, y + 30 + (i % 2) * 40, 20, 8, 0.4); ctx.fill(); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = dfont(18); ctx.fillStyle = '#ffe9a8'; ctx.fillText("Today's Deal", x + w / 2 - 12, y + 28, w - 50);
  drawItemArt(ctx, deal.id, x + w / 2, y + h * 0.42, Math.min(70, h * 0.33), { t });
  ctx.font = font(14, 800); ctx.fillStyle = '#fff'; ctx.fillText(itemName, x + w / 2, y + h * 0.62, w - 24);
  if (bought) { ctx.font = dfont(19); ctx.fillStyle = PAL.mint; ctx.fillText('Sold out!', x + w / 2, y + h * 0.69, w - 24); ctx.font = font(14, 800); ctx.fillStyle = '#e8e2d4'; ctx.fillText('Back tomorrow', x + w / 2, y + h * 0.69 + 20, w - 24); }
  else {
    ctx.font = font(15, 800); ctx.fillStyle = '#c8c2b5'; const was = String(deal.was); ctx.fillText(was, x + w / 2 - 30, y + h * 0.71);
    const ww = ctx.measureText(was).width; ctx.strokeStyle = PAL.coral; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x + w / 2 - 30 - ww / 2 - 2, y + h * 0.71); ctx.lineTo(x + w / 2 - 30 + ww / 2 + 2, y + h * 0.71); ctx.stroke();
    ctx.font = dfont(22); ctx.fillStyle = PAL.butter; ctx.fillText(deal.price + 'c', x + w / 2 + 18, y + h * 0.71);
  }
  // sticker
  ctx.save(); ctx.translate(x + w - 14, y + 12); ctx.rotate(0.25 + Math.sin(t * 3) * 0.05);
  ctx.beginPath(); for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, r = i % 2 ? 22 : 26; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); fs(ctx, PAL.coral, 2.5);
  ctx.font = font(13, 900); ctx.fillStyle = '#fff'; ctx.fillText('-' + deal.off + '%', 0, 1);
  ctx.restore();
  ctx.restore();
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

export function lampPost(ctx, x, y, h, t) {
  ctx.fillStyle = '#4a4e69'; ctx.fillRect(x - 4, y - h, 8, h); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.strokeRect(x - 4, y - h, 8, h);
  roundRect(ctx, x - 12, y - 10, 24, 12, 4); ctx.fillStyle = '#4a4e69'; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 14, y - h); ctx.lineTo(x + 14, y - h); ctx.lineTo(x + 9, y - h - 26); ctx.lineTo(x - 9, y - h - 26); ctx.closePath(); ctx.fillStyle = '#fff1b8'; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 13, y - h - 26); ctx.lineTo(0 + x, y - h - 38); ctx.lineTo(x + 13, y - h - 26); ctx.closePath(); ctx.fillStyle = '#4a4e69'; ctx.fill(); ctx.stroke();
  ctx.globalAlpha = 0.18 + Math.sin(t * 2) * 0.04; ctx.fillStyle = '#ffe9a8'; ell(ctx, x, y - h - 12, 30, 30); ctx.fill(); ctx.globalAlpha = 1;
}

export function tree(ctx, x, y, h, t) {
  const sway = Math.sin(t * 0.9) * 3;
  ctx.fillStyle = 'rgba(59,42,34,0.14)'; ell(ctx, x, y + 4, 60, 12); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - 12, y); ctx.quadraticCurveTo(x - 6, y - h * 0.4, x - 8 + sway * 0.3, y - h * 0.62); ctx.lineTo(x + 8 + sway * 0.3, y - h * 0.62); ctx.quadraticCurveTo(x + 6, y - h * 0.4, x + 12, y); ctx.closePath(); fs(ctx, '#8a5a35');
  ctx.beginPath(); ctx.moveTo(x, y - h * 0.45); ctx.quadraticCurveTo(x + 20, y - h * 0.55, x + 30 + sway * 0.5, y - h * 0.66); ctx.lineWidth = 6; ctx.strokeStyle = '#8a5a35'; ctx.stroke();
  const blobs = [[-0.0, 0.82, 0.36], [-0.32, 0.68, 0.27], [0.32, 0.7, 0.28], [-0.18, 0.95, 0.26], [0.2, 0.97, 0.25], [0, 0.62, 0.26]];
  for (const [bx, by, br] of blobs) { ell(ctx, x + bx * h + sway, y - by * h, br * h * 0.75, br * h * 0.62); fs(ctx, '#6fbf73'); }
  ctx.fillStyle = '#8fd18f'; for (const [bx, by, br] of blobs) { ell(ctx, x + bx * h + sway - br * h * 0.2, y - by * h - br * h * 0.2, br * h * 0.35, br * h * 0.25); ctx.fill(); }
  ctx.fillStyle = PAL.coral; for (let i = 0; i < 9; i++) { ell(ctx, x + Math.cos(i * 2.4) * h * 0.38 + sway, y - h * 0.8 + Math.sin(i * 1.7) * h * 0.18, 4.5, 4.5); ctx.fill(); }
  for (let i = 0; i < 3; i++) { const p = (t * 0.12 + i / 3) % 1; ctx.save(); ctx.globalAlpha = Math.sin(p * Math.PI); ctx.translate(x - 50 + i * 50 + Math.sin(p * 9 + i) * 20, y - h * 0.6 + p * h * 0.6); ctx.rotate(p * 8); ell(ctx, 0, 0, 5, 2.5); ctx.fillStyle = '#7cc47a'; ctx.fill(); ctx.restore(); }
}
export function planterRow(ctx, y, t) {
  for (let i = 0; i < 4; i++) {
    const x = 26 + i * 140 + (i > 1 ? 40 : 0); if (i === 1 || i === 2) continue;
    roundRect(ctx, x - 40, y, 80, 26, 6); fs(ctx, '#b5574a');
    for (let k = 0; k < 7; k++) { const fx = x - 32 + k * 11, fy = y - 4 + Math.sin(t * 2 + k + i) * 1.2; ctx.fillStyle = '#5fae5a'; ell(ctx, fx, fy + 4, 7, 7); ctx.fill(); ctx.fillStyle = [PAL.butter, PAL.rose, '#fff', PAL.coral][k % 4]; ell(ctx, fx, fy - 2, 4.5, 4.5); ctx.fill(); }
  }
}

// Sky band above the shop roofs on tall phones: sun, a drifting hot-air balloon, a flock of birds,
// a festival banner and long swags of bunting so the top of the street never feels empty.
export function skyDressing(ctx, y0, y1, t, W) {
  const h = y1 - y0; if (h < 30) return;
  // sun with slow-turning rays
  const sx = W - 70, sy = y0 + Math.min(40, h * 0.3);
  ctx.save(); ctx.translate(sx, sy); ctx.rotate(t * 0.12);
  ctx.fillStyle = 'rgba(255,217,122,0.45)';
  for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.beginPath(); ctx.moveTo(-5, 34); ctx.lineTo(0, 52); ctx.lineTo(5, 34); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  ell(ctx, sx, sy, 28, 28); fs(ctx, '#ffd34d', 2.5);
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; ell(ctx, sx - 9, sy - 9, 8, 6); ctx.fill();
  // hot-air balloon drifting left to right
  const bx = ((t * 9) % (W + 200)) - 100, by = y0 + h * 0.42 + Math.sin(t * 0.7) * 6;
  ctx.save(); ctx.translate(bx, by);
  ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-10, 18); ctx.lineTo(-6, 34); ctx.moveTo(10, 18); ctx.lineTo(6, 34); ctx.stroke();
  roundRect(ctx, -8, 32, 16, 11, 3); fs(ctx, '#b97c45', 2);
  ctx.beginPath(); ctx.moveTo(0, 22); ctx.bezierCurveTo(-30, 4, -26, -30, 0, -30); ctx.bezierCurveTo(26, -30, 30, 4, 0, 22); fs(ctx, PAL.coral, 2.5);
  ctx.save(); ctx.clip(); ctx.fillStyle = '#fff6ea'; for (const ox of [-14, 6]) ctx.fillRect(ox, -32, 8, 56); ctx.restore();
  ctx.beginPath(); ctx.moveTo(0, 22); ctx.bezierCurveTo(-30, 4, -26, -30, 0, -30); ctx.bezierCurveTo(26, -30, 30, 4, 0, 22); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
  ctx.restore();
  // a small flock of birds
  for (let i = 0; i < 5; i++) {
    const px = ((t * (22 + i * 3) + i * 70) % (W + 120)) - 60, py = y0 + 22 + (i % 3) * 16 + Math.sin(t * 1.3 + i) * 5;
    const fl = Math.sin(t * 9 + i * 1.7) * 5;
    ctx.beginPath(); ctx.moveTo(px - 9, py - fl); ctx.quadraticCurveTo(px - 4, py - 4, px, py); ctx.quadraticCurveTo(px + 4, py - 4, px + 9, py - fl);
    ctx.lineWidth = 2.2; ctx.strokeStyle = INK; ctx.stroke();
  }
  // festival banner hung from two long bunting swags
  if (h >= 70) {
    const by2 = y0 + h - 34;
    bunting(ctx, -10, by2 - 30, W / 2 - 92, by2 - 4, 14, t, 6);
    bunting(ctx, W / 2 + 92, by2 - 4, W + 10, by2 - 30, 14, t + 2, 6);
    ctx.save(); ctx.translate(W / 2, by2 + Math.sin(t * 1.4) * 1.5);
    ctx.beginPath(); ctx.moveTo(-96, -16); ctx.lineTo(96, -16); ctx.lineTo(96, 14); ctx.lineTo(84, 22); ctx.lineTo(72, 14); ctx.lineTo(-72, 14); ctx.lineTo(-84, 22); ctx.lineTo(-96, 14); ctx.closePath(); fs(ctx, '#3f6a8a', 3);
    ctx.font = dfont(17); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Tap a shop to go in', 0, 0);
    ctx.restore();
  }
}
// Pigeons pecking about on the pavement.
export function pigeons(ctx, pts, t) {
  pts.forEach(([x, y, f], i) => {
    const peck = Math.max(0, Math.sin(t * 2.2 + i * 2.1)) ** 6, hop = Math.abs(Math.sin(t * 0.9 + i)) > 0.995 ? 3 : 0;
    ctx.save(); ctx.translate(x, y - hop); ctx.scale(f, 1);
    ctx.fillStyle = 'rgba(59,42,34,0.15)'; ell(ctx, 0, 3, 13, 3); ctx.fill();
    ctx.strokeStyle = '#d98b4a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-2, -2); ctx.lineTo(-3, 3); ctx.moveTo(3, -2); ctx.lineTo(3, 3); ctx.stroke();
    ell(ctx, -2, -9, 13, 8, -0.15); fs(ctx, '#a9a9bd', 2);
    ell(ctx, -6, -10, 7, 4.5, -0.3); ctx.fillStyle = '#8d8da6'; ctx.fill();
    const hx = 9, hy = -15 + peck * 9;
    ell(ctx, hx, hy, 5.5, 5.5); fs(ctx, '#8aa3a0', 2);
    ctx.fillStyle = '#e0a03a'; ctx.beginPath(); ctx.moveTo(hx + 5, hy - 1); ctx.lineTo(hx + 10, hy + 1); ctx.lineTo(hx + 5, hy + 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = INK; ell(ctx, hx + 1.5, hy - 1.5, 1.4, 1.4); ctx.fill();
    ctx.restore();
  });
}
