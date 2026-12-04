// Names, backstories and flavour text for fostering (all original).
// Used by the intro (player + dog names) and by foster offers (foster/logic.js).

export const RESCUE = {
  name: 'Hazelbrook Rescue',
  coordinator: 'Mari',          // Marigold Hayes, the foster coordinator
  coordinatorFull: 'Mari Hayes',
};

export const PLAYER_NAMES = ['Sam', 'Robin', 'Alex', 'Kit', 'Jo', 'Rowan', 'Max', 'Noor', 'Ash', 'Lou'];

export const DOG_NAMES = {
  girl: ['Pepper', 'Hazel', 'Clover', 'Poppy', 'Willow', 'Daisy', 'Juniper', 'Fern', 'Nutmeg', 'Lulu', 'Pip', 'Tilly',
    'Rosie', 'Mabel', 'Olive', 'Bramble', 'Saffie', 'Honey', 'Luna', 'Peaches', 'Dot', 'Wren', 'Mochi', 'Sunny'],
  boy: ['Biscuit', 'Bramble', 'Toffee', 'Rufus', 'Oscar', 'Pickle', 'Waffle', 'Bear', 'Monty', 'Dougal', 'Alfie', 'Ziggy',
    'Pip', 'Hamish', 'Crumpet', 'Bodhi', 'Scout', 'Basil', 'Teddy', 'Moss', 'Nacho', 'Bertie', 'Jasper', 'Beans'],
};

// Backstories by kind. {name} and {he}/{his} get replaced.
export const BACKSTORIES = {
  puppy: [
    'Found with four siblings in a cardboard box outside the bakery. The smallest, and the loudest.',
    'Born at the rescue after mum was brought in. Has never seen grass yet.',
    'Wandered into a garden centre and fell asleep in a flower pot.',
    'The last of a litter nobody could keep. Chews everything, loves everyone.',
    'Hitched a ride in a delivery van and was found among the parcels.',
  ],
  young: [
    'Got too big for a tiny flat. Full of beans and still learning manners.',
    'Was found tied to a bench by the river, waiting patiently all day.',
    'A teenager with a lot of energy and nobody to spend it on.',
    'Came in muddy and thin after weeks on a farm track. Now loves a warm towel.',
    'Ran off during fireworks and was never claimed.',
  ],
  adult: [
    'Lived with an old fisherman who moved into a care home. Misses the sea.',
    'Spent two years in a yard with no walks. Wants to see the world.',
    'Surrendered when a new baby arrived. Gentle as a pillow.',
    'A former farm dog who retired from herding sheep and now herds socks.',
    'Brought in as a stray, wearing a collar with no tag. Clearly loved once.',
  ],
  senior: [
    'Nine years with one family until they could no longer care for {him}. Grey muzzle, golden heart.',
    'An old gentleman who likes slow walks, soft beds and very small biscuits.',
    'Found asleep on the rescue doorstep one frosty morning. Snores like a kettle.',
    'Was a library dog for years, listening to children read. Now needs a quiet sofa.',
  ],
  shy: [
    'Hides behind the water bowl when people come in. Slowly learning that hands can be kind.',
    'Startles at loud noises. Needs a patient friend and a quiet corner.',
    'Was rescued from a crowded house with thirty dogs. Has never had a person of {his} own.',
  ],
  special: [
    'Born deaf. Learns beautifully with hand signals, perfect for touch training.',
    'Lost a back leg in an accident but hops faster than most dogs run.',
    'Has poor eyesight and follows your voice and scent. Loves a familiar routine.',
  ],
};

export function pick(arr, rnd = Math.random) { return arr[Math.floor(rnd() * arr.length) % arr.length]; }
export function pronouns(sex) {
  return sex === 'girl' ? { he: 'she', him: 'her', his: 'her', He: 'She', His: 'Her' } : { he: 'he', him: 'him', his: 'his', He: 'He', His: 'His' };
}
export function fillText(str, dog) {
  const p = pronouns(dog.sex);
  return str.replace(/\{name\}/g, dog.name).replace(/\{(he|him|his|He|His)\}/g, (_, k) => p[k]);
}
export function nameSuggestions(sex, exclude = [], n = 4, rnd = Math.random) {
  const pool = DOG_NAMES[sex === 'girl' ? 'girl' : 'boy'].filter(x => !exclude.includes(x));
  const out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return out;
}
