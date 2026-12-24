// Time away: the same absence costs a dog the same with the app closed (one long gap) as with it open (many small ticks).
// And a phone clock that was wrong and is put right costs nothing, and time goes on from there.
// Runs the game's own simulation in Node, with the home and foster rules hooked in. Exits 1 if something is broken.
// Usage: node tools/timecheck.mjs
import { newGame, makeDog, simulateTime, ageLabel } from '../game/js/state.js';
import '../game/js/scenes/home.js'; // the hiding rule
import '../game/js/foster-sim.js';
import { makeOffer, acceptOffer, daysInCare } from '../game/js/foster/logic.js';

let fails = 0; const ok = (good, what) => { if (!good) fails++; console.log((good ? 'ok    ' : 'FAIL  ') + what); };
const HOUR = 3600e3, T0 = Date.UTC(2026, 0, 1), near = (a, b, by) => Math.abs(a - b) <= by;
// One dog, just fed, watered and bathed, then left alone for `hours`, checked on every `tick` hours.
function away(seed, hours, tick) {
  const s = newGame(T0), d = makeDog({ ageMonths: 40, bond: 60, personality: { energy: 0.5, cuddly: 0.5, smart: 0.5, shy: 0.5 }, ...seed }, T0);
  Object.assign(d.needs, { hunger: 100, thirst: 100, clean: 100 }); s.dogs.push(d); s.flags.introDone = true; s.foster.nextArrivalAt = T0 + 1e13;
  for (let i = 1, n = Math.round(hours / tick); i <= n; i++) simulateTime(s, T0 + i * tick * HOUR);
  return d;
}
const show = d => `trust ${d.bond.toFixed(1)}${d.hiding ? ', hiding' : ''}`;

// This grown dog's water runs below 15 after 103.7 hours, and trust then goes at 0.25 an hour (config.js). It hides after 10 hours below 12.
for (const [h, trust, hides] of [[96, 60, false], [104, 59.9, false], [116, 56.9, false], [120, 55.9, true], [168, 43.9, true]]) {
  const d = away({}, h, h); ok(near(d.bond, trust, 0.15) && !!d.hiding === hides, `${h} h closed: ${show(d)} (should be ${trust}${hides ? ', hiding' : ''})`);
}
// Closed and open agree, also for a puppy that grows up while you are away and for trust that reaches its floor.
for (const [what, seed] of [['puppy', { ageMonths: 2 }], ['grown dog', {}], ['old dog', { ageMonths: 95 }], ['adopted dog', { status: 'adopted' }]]) for (const h of [90, 96, 104, 120, 400]) {
  const a = away(seed, h, h), b = away(seed, h, 0.05);
  ok(near(a.bond, b.bond, 0.15) && !a.hiding === !b.hiding && near(a.needs.hunger, b.needs.hunger, 0.5), `${what}, ${h} h: closed ${show(a)}, food ${a.needs.hunger.toFixed(0)} | open ${show(b)}, food ${b.needs.hunger.toFixed(0)}`);
}
const t = performance.now(), old = away({}, 8760, 8760), ms = performance.now() - t;
ok(old.bond === 15 && ms < 500, `a year away: ${show(old)}, worked out in ${ms.toFixed(0)} ms`);

// The phone's clock runs ahead for a while and is then put right (or runs behind). `at` is what the clock shows, in hours.
function phone(age = 40) {
  const s = newGame(T0), d = makeDog({ name: 'Old', ageMonths: age, bond: 60, status: 'adopted', personality: { energy: 0.5 } }, T0); s.dogs.push(d); s.flags.introDone = true; s.foster.nextArrivalAt = T0 + 1e13;
  const fill = () => { for (const x of s.dogs) Object.assign(x.needs, { hunger: 100, thirst: 100, clean: 100 }); };
  const g = { s, d, fill, at(h) { simulateTime(s, T0 + h * HOUR); return g; }, take(h) { const o = makeOffer(s, T0 + h * HOUR, Math.random, 'puppy'); s.foster.offers.push(o); return acceptOffer(s, o.id, T0 + h * HOUR); } };
  fill(); return g;
}
for (const [ahead, what] of [[1440, '60 days'], [30, '30 hours']]) {
  const g = phone(2); g.at(ahead); const pup = g.take(ahead); g.fill(); const trust = g.s.dogs.map(x => x.bond); g.at(ahead + 0.1).at(1);
  const now = T0 + HOUR, ages = g.s.dogs.map(x => ageLabel(x, now)).join(' and ');
  ok(/^2 months and [123] months?$/.test(ages) && daysInCare(pup, now) >= 0, `clock ${what} ahead, put right: the dogs are ${ages} old, the new one ${daysInCare(pup, now).toFixed(1)} days in care`);
  ok(g.s.dogs.every((x, i) => x.needs.hunger > 99 && x.bond === trust[i]), `  and putting it right costs no food or trust (food ${g.s.dogs.map(x => x.needs.hunger.toFixed(0))})`);
  g.at(25).at(49); ok(g.s.dogs.every(x => near(x.needs.hunger, 58, 8)), `  two days later both are getting hungry (food ${g.s.dogs.map(x => x.needs.hunger.toFixed(0))})`);
  ok(near(daysInCare(pup, T0 + 49 * HOUR), 2, 0.1), `  and the new one is ${daysInCare(pup, T0 + 49 * HOUR).toFixed(1)} days in care`);
}
{ const g = phone(), born = g.d.birthAt; g.at(1); const food = g.d.needs.hunger; g.at(0.95); ok(g.d.needs.hunger === food && g.d.birthAt === born, 'clock 3 minutes back: nothing changes');
  g.at(2); ok(near(g.d.needs.hunger, 98.5, 0.1), `  and the hours still count once (food ${g.d.needs.hunger.toFixed(1)})`); }
for (const [back, what] of [[-9000 * 24, 'to 2002'], [-240, '10 days']]) { const g = phone(); g.at(1).at(back).at(back + 0.2).at(2); ok(near(g.d.needs.hunger, 98.5, 0.3) && g.d.bond === 60 && ageLabel(g.d, T0) === '3 years', `clock back ${what} for a moment, then right again: food ${g.d.needs.hunger.toFixed(1)}, trust ${g.d.bond}, ${ageLabel(g.d, T0)}`); }
// A clock that is right, falls back for a moment and is right again must not make a young dog older, or send "grew up" letters.
for (const days of [1, 3, 10, 60]) {
  const s = newGame(T0), at = h => simulateTime(s, T0 + (200 * 24 + h) * HOUR), t = T0 + 200 * 24 * HOUR; s.flags.introDone = true; s.foster.nextArrivalAt = t + 1e13;
  const pup = makeDog({ name: 'Pup', ageMonths: 2 }, t - 24 * HOUR), old = makeDog({ name: 'Old', ageMonths: 40 }, T0 + 24 * HOUR); s.dogs.push(pup, old); s.lastSim = t - HOUR; at(0); s.mail = [];
  at(-days * 24); const between = ageLabel(pup, t - days * 24 * HOUR); at(-days * 24 + 1); at(1);
  ok(ageLabel(pup, t + HOUR) === '3 months' && near(daysInCare(pup, t + HOUR), 1, 0.1) && !s.mail.length, `clock ${days} days back for an hour, then right again: the puppy is ${ageLabel(pup, t + HOUR)} old (${between} meanwhile), ${s.mail.length} letters`);
}
// Put back twice before it is right again: the days in between were lived through once already, so they cost nothing.
for (const [one, two] of [[1, 2], [5, 10], [10, 20]]) {
  const g = phone(); g.at(2400); g.fill(); g.d.hiding = false; g.d.lowH = 0; const trust = g.d.bond = 60, at = h => g.at(2400 + h); at(-one * 24).at(-one * 24 + 0.1); at(-two * 24).at(-two * 24 + 0.1); at(0.3);
  ok(g.d.needs.hunger > 97 && !g.d.hiding && g.d.bond === trust, `clock ${one} days back, then ${two}, then right again: food ${g.d.needs.hunger.toFixed(0)}, trust ${g.d.bond}${g.d.hiding ? ', hiding' : ''}`);
}
{ const g = phone(); g.at(720).at(0.2).at(2); g.fill(); g.d.hiding = false; g.d.lowH = 0; const trust = g.d.bond = 60; g.at(-238).at(-237.9).at(2.3);
  ok(g.d.needs.hunger > 97 && g.d.bond === trust, `clock 30 days ahead, put right, 10 days back for a moment, right again: food ${g.d.needs.hunger.toFixed(0)}, trust ${g.d.bond}`); }
// Put back once in the version before (its save knows only the one time), then again in this one.
{ const g = phone(); g.at(2400); g.fill(); g.d.hiding = false; g.d.lowH = 0; const trust = g.d.bond = 60; g.at(2280).at(2280.1); delete g.s.clockTops; g.at(2160).at(2160.1).at(2400.3);
  ok(g.d.needs.hunger > 97 && !g.d.hiding && g.d.bond === trust, `clock 5 days back in an older version, then 10 in this one, then right again: food ${g.d.needs.hunger.toFixed(0)}, trust ${g.d.bond}${g.d.hiding ? ', hiding' : ''}`); }
console.log(fails ? `${fails} FAILED` : 'ALL GOOD'); process.exit(fails ? 1 : 0);
