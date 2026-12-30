// Market Lane: shop definitions, greetings and speech bubbles.
import { PAL, font } from '../ui.js';

const INK = PAL.cocoa;
const DISPLAY = '"Baloo 2", "Nunito", system-ui, sans-serif';
export const dfont = (px) => `800 ${px}px ${DISPLAY}`;

export const SHOPS = {
  pantry: {
    name: "Bramble's Pantry", sub: 'Food · Treats · Grooming · Toys', keeper: 'bramble', keeperName: 'Bramble',
    wall: '#eab57a', trim: '#8a5230', awning: ['#5fae5a', '#fff6ea'], sign: '#3f7a45', interior: '#f6e3c6', interior2: '#ecd0a8',
    tabs: [['all', 'All'], ['food', 'Food'], ['treat', 'Treats'], ['grooming', 'Groom'], ['toy', 'Toys']],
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
