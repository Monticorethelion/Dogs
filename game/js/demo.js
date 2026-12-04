// Demo states for screenshots and critics: open index.html?demo=<name>&scene=<scene>
// 'basic'  : intro done, three dogs (puppy, young dog, adult), some items and money.
// 'neglect': same dogs but hungry/thirsty/dirty.
import { makeDog } from './state.js';

export function applyDemo(state, name, now) {
  state.flags.introDone = true;
  state.money = 1200; state.pawPoints = 140;
  Object.assign(state.inventory, { kibble: 8, premium_food: 2, shampoo: 4, ball: 1, disc: 1, rope: 1, treat: 10 });
  state.dogs = [
    makeDog({ name: 'Biscuit', breed: 'corgi', ageMonths: 2.5, bond: 35, personality: { energy: 0.8, cuddly: 0.7, smart: 0.5, shy: 0.2 }, backstory: 'Found napping in a laundry basket at the bus depot.' }, now),
    makeDog({ name: 'Maple', breed: 'shiba', ageMonths: 8, bond: 60, personality: { energy: 0.5, cuddly: 0.3, smart: 0.8, shy: 0.6 }, backstory: 'Surrendered when her family moved overseas.' }, now),
    makeDog({ name: 'Otis', breed: 'lab', ageMonths: 30, bond: 80, status: 'adopted', personality: { energy: 0.6, cuddly: 0.9, smart: 0.6, shy: 0.1 } }, now),
  ];
  state.dogs[1].tricks = { sit: 100, down: 60 };
  state.dogs[2].tricks = { sit: 100, down: 100, shake: 80, spin: 40 };
  state.activeDogId = state.dogs[0].id;
  if (name === 'neglect') for (const d of state.dogs) Object.assign(d.needs, { hunger: 12, thirst: 8, clean: 15, energy: 40, fun: 10 });
}
