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
    'Discovered under a caravan at the campsite, guarding a stolen sock.',
    'Handed in by a postman who heard tiny squeaks from a hedge.',
    'Tumbled out of a hay bale at the farm show and straight into a judge\'s lap.',
    'Arrived in a fruit crate with a note that just said "please love {him}".',
    'Has two speeds: zoomies and fast asleep. Nothing in between.',
    'Was found trying to herd the ducks at the pond. The ducks were not impressed.',
  ],
  young: [
    'Got too big for a tiny flat. Full of beans and still learning manners.',
    'Was found tied to a bench by the river, waiting patiently all day.',
    'A teenager with a lot of energy and nobody to spend it on.',
    'Came in muddy and thin after weeks on a farm track. Now loves a warm towel.',
    'Ran off during fireworks and was never claimed.',
    'Given up when {his} family\'s landlord said no pets. Cried at the door for a week.',
    'Followed a group of hikers down the mountain and refused to leave them.',
    'Was a birthday present nobody was ready for. Ready now for someone who is.',
    'Learned to open the fridge at {his} last home. Clever, maybe too clever.',
    'Lived at a building site, napping on cement bags. The builders all miss {him}.',
    'Turned up at the school gate every morning until the caretaker called us.',
  ],
  adult: [
    'Lived with an old fisherman who moved into a care home. Misses the sea.',
    'Spent two years in a yard with no walks. Wants to see the world.',
    'Surrendered when a new baby arrived. Gentle as a pillow.',
    'A former farm dog who retired from herding sheep and now herds socks.',
    'Brought in as a stray, wearing a collar with no tag. Clearly loved once.',
    'Used to ride in a market trader\'s van, greeting every customer by name (in sniffs).',
    'Lost {his} person last winter. Still sits by the door at teatime.',
    'A champion napper who was rehomed when {his} family moved abroad.',
    'Found guarding a broken-down car on the motorway, waiting for help to come.',
    'Has the softest ears in the rescue. Everyone checks. It is a fact.',
    'Was the shop dog at a bookshop that closed. Likes quiet corners and turning pages.',
  ],
  senior: [
    'Nine years with one family until they could no longer care for {him}. Grey muzzle, golden heart.',
    'An old gentleman who likes slow walks, soft beds and very small biscuits.',
    'Found asleep on the rescue doorstep one frosty morning. Snores like a kettle.',
    'Was a library dog for years, listening to children read. Now needs a quiet sofa.',
    'Spent a long life on a farm and has earned a warm fire and a soft blanket.',
    'Has three teeth left and uses every one of them to smile.',
    '{His} owner went into hospital and never came home. {He} still waits politely.',
    'Retired from a long career as a hospital visiting dog. Knows exactly when you are sad.',
    'Walks slowly, sniffs thoroughly, and refuses to be rushed. Very wise.',
    'Came in with a little knitted jumper and a list of favourite songs.',
  ],
  shy: [
    'Hides behind the water bowl when people come in. Slowly learning that hands can be kind.',
    'Startles at loud noises. Needs a patient friend and a quiet corner.',
    'Was rescued from a crowded house with thirty dogs. Has never had a person of {his} own.',
    'Watches everything from under the blanket. Comes out for cheese, and only cheese.',
    'Flinches at brooms and big boots. Gets braver every time someone sits on the floor.',
    'Spent {his} first year in a shed. Bright sunshine is still very new.',
    'Will not take a treat from your hand yet. Will take it from your shoe. It is a start.',
    'Trembles in the car but leans on your leg once you stop. A tiny, brave heart.',
    'Was found living under a bridge, wary of everyone. Has started wagging at the volunteers.',
    'Only sleeps with {his} back against a wall. Needs a home that is calm and kind.',
    'Peeks round doorways for ages before coming in. Worth every second of the wait.',
  ],
  special: [
    'Born deaf. Learns beautifully with hand signals, perfect for touch training.',
    'Lost a back leg in an accident but hops faster than most dogs run.',
    'Has poor eyesight and follows your voice and scent. Loves a familiar routine.',
    'Has a wobbly walk from a puppy illness and the happiest tail in the building.',
    'Needs a pill with breakfast every day. Takes it in cheese like a champion.',
    'Missing one eye, which makes {his} wink permanent and extremely charming.',
    'Has a sensitive tummy and a special diet, and gives the best leaning hugs.',
    'Is slowly going grey and a bit deaf. Sleeps soundly and loves gentle strokes.',
    'Was born with a short front leg. Runs with a funny skip and zero worries.',
    'Has diabetes and is totally used to injections. Very good, very brave.',
    'Just had an operation on {his} paw and wears a cone for a few weeks. Bumps into doorframes, cheerfully.',
    'Has weak back legs, so {he} zooms about in a little wheeled cart. Nothing slows {him} down.',
  ],
};
// What each special-needs story means on screen (aligned with BACKSTORIES.special):
// glasses = poor sight, cart = wheeled cart, cone = recovery cone, tripod/skip = gait chip, deaf = hand signals, meds/diet = care chip.
export const SPECIAL_NEEDS = ['deaf', 'tripod', 'glasses', 'cart', 'meds', 'patch', 'diet', 'deaf', 'skip', 'meds', 'cone', 'cart'];
export const NEED_INFO = {
  deaf: { label: 'Hand signals', note: 'Deaf: learns by hand signals' },
  tripod: { label: '3-legged hop', note: 'Three legs, hops at full speed' },
  skip: { label: 'Skippy gait', note: 'Short front leg: runs with a skip' },
  glasses: { label: 'Low vision', note: 'Poor sight: follows voice + scent' },
  cart: { label: 'Wheel cart', note: 'Weak back legs: zooms in a cart' },
  cone: { label: 'Recovery cone', note: 'Healing paw: cone for a few weeks' },
  meds: { label: 'Daily meds', note: 'Takes medicine in cheese' },
  patch: { label: 'One eye', note: 'One eye: a permanent wink' },
  diet: { label: 'Special diet', note: 'Sensitive tummy: special food' },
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
