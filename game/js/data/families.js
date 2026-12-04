// Forever-home families (all original). Drawn procedurally by foster/people.js.
// member: { age: 'adult'|'elder'|'kid', skin, hair: short|long|bun|curly|afro|bald|pony|bob|spiky, hc (hair colour), top (shirt colour), acc?: glasses|beard|hat|bow }
// home: flat | house | farm | cottage | boat | bungalow | loft
// activity: 0 (sofa life) .. 1 (marathon runners). wishes: ids from WISHES in foster/logic.js.
const S = ['#f7d7bd', '#eebd98', '#d39a6e', '#a86b43', '#7d4b2d', '#583421'];
const HC = { black: '#2b2220', brown: '#6b4128', auburn: '#a2482a', blond: '#e2bd6b', grey: '#c9c4c0', white: '#efecea', ginger: '#d9772f', blue: '#5b84c9', pink: '#e77fa6' };

export const HOMES = {
  flat: 'City flat', house: 'House & garden', farm: 'Farmhouse', cottage: 'Seaside cottage',
  boat: 'Canal boat', bungalow: 'Bungalow', loft: 'Studio loft',
};

export const FAMILIES = [
  { id: 'okafor', name: 'The Okafors', home: 'house', pets: [], activity: 0.7,
    members: [{ age: 'adult', skin: S[4], hair: 'short', hc: HC.black, top: '#4f8fbf' }, { age: 'adult', skin: S[5], hair: 'afro', hc: HC.black, top: '#e9a23b' }, { age: 'kid', skin: S[4], hair: 'pony', hc: HC.black, top: '#ef6f8a' }, { age: 'kid', skin: S[4], hair: 'short', hc: HC.black, top: '#7cc46d' }],
    wishes: ['confident', 'playful', 'trick_shake'], blurb: 'Two kids, a big garden and a trampoline the dog is NOT allowed on.' },
  { id: 'lindqvist', name: 'Ingrid & Bo', home: 'cottage', pets: [], activity: 0.8,
    members: [{ age: 'elder', skin: S[0], hair: 'bun', hc: HC.white, top: '#5f9e8f', acc: 'glasses' }, { age: 'elder', skin: S[0], hair: 'bald', hc: HC.grey, top: '#c7643f', acc: 'beard' }],
    wishes: ['walks', 'calm', 'grown'], blurb: 'Retired and walking the dunes every single morning, rain or shine.' },
  { id: 'nakamura', name: 'Yui Nakamura', home: 'flat', pets: [], activity: 0.35,
    members: [{ age: 'adult', skin: S[1], hair: 'bob', hc: HC.black, top: '#c7b6e8', acc: 'glasses' }],
    wishes: ['small', 'calm', 'cuddly'], blurb: 'An illustrator who works from home and wants a little studio buddy.' },
  { id: 'garcia', name: 'The Garcías', home: 'house', pets: ['cat'], activity: 0.6,
    members: [{ age: 'adult', skin: S[2], hair: 'long', hc: HC.brown, top: '#e46b5a' }, { age: 'adult', skin: S[2], hair: 'short', hc: HC.black, top: '#3f6f9e', acc: 'beard' }, { age: 'kid', skin: S[2], hair: 'curly', hc: HC.brown, top: '#ffd97a' }],
    wishes: ['gentle_pets', 'trick_sit', 'cuddly'], blurb: 'A busy, noisy, loving house. The cat, Duquesa, is the real boss.' },
  { id: 'mcbride', name: 'Fergus McBride', home: 'farm', pets: ['dog'], activity: 0.9,
    members: [{ age: 'adult', skin: S[0], hair: 'curly', hc: HC.ginger, top: '#6b8f3a', acc: 'hat' }],
    wishes: ['walks', 'big', 'smart'], blurb: 'Sheep, hills and an old collie called Jess who would love a friend.' },
  { id: 'adeyemi', name: 'Tola & Priya', home: 'loft', pets: [], activity: 0.75,
    members: [{ age: 'adult', skin: S[3], hair: 'spiky', hc: HC.black, top: '#2f2f3a' }, { age: 'adult', skin: S[2], hair: 'long', hc: HC.black, top: '#e77fa6' }],
    wishes: ['playful', 'trick_spin', 'young'], blurb: 'Weekend hikers and bakery regulars. Their balcony has a dog-sized hammock already.' },
  { id: 'kowalski', name: 'The Kowalskis', home: 'bungalow', pets: ['rabbit'], activity: 0.4,
    members: [{ age: 'adult', skin: S[0], hair: 'pony', hc: HC.blond, top: '#9cc5a1' }, { age: 'adult', skin: S[0], hair: 'short', hc: HC.brown, top: '#a2482a' }, { age: 'kid', skin: S[0], hair: 'bob', hc: HC.blond, top: '#a9d6f0' }],
    wishes: ['gentle_pets', 'calm', 'small'], blurb: 'Quiet street, sunny garden, and a rabbit named Sir Hopsalot.' },
  { id: 'osei', name: 'Grandma Efua', home: 'bungalow', pets: [], activity: 0.25,
    members: [{ age: 'elder', skin: S[4], hair: 'bun', hc: HC.grey, top: '#7a5aa8', acc: 'glasses' }],
    wishes: ['senior', 'calm', 'cuddly'], blurb: 'Knits jumpers for every dog she meets. Wants a gentle sofa companion.' },
  { id: 'brennan', name: 'The Brennans', home: 'house', pets: [], activity: 0.85,
    members: [{ age: 'adult', skin: S[0], hair: 'short', hc: HC.auburn, top: '#3f8f5f' }, { age: 'adult', skin: S[1], hair: 'pony', hc: HC.auburn, top: '#4f8fbf' }, { age: 'kid', skin: S[0], hair: 'spiky', hc: HC.auburn, top: '#ef8a6a' }, { age: 'kid', skin: S[0], hair: 'pony', hc: HC.auburn, top: '#ffd97a' }, { age: 'kid', skin: S[0], hair: 'short', hc: HC.auburn, top: '#c7b6e8' }],
    wishes: ['confident', 'walks', 'trick_rollover'], blurb: 'Three kids, two bikes each and an endless supply of tennis balls.' },
  { id: 'haddad', name: 'Sami Haddad', home: 'boat', pets: [], activity: 0.55,
    members: [{ age: 'adult', skin: S[2], hair: 'curly', hc: HC.black, top: '#e9a23b', acc: 'beard' }],
    wishes: ['small', 'smart', 'trick_sit'], blurb: 'Lives on a narrowboat and wants a first mate for slow canal days.' },
  { id: 'fischer', name: 'The Fischers', home: 'house', pets: ['dog'], activity: 0.65,
    members: [{ age: 'adult', skin: S[0], hair: 'bob', hc: HC.brown, top: '#5f9e8f' }, { age: 'adult', skin: S[0], hair: 'short', hc: HC.blond, top: '#e46b5a', acc: 'glasses' }],
    wishes: ['playful', 'confident', 'young'], blurb: 'Their dog Bruno has been lonely since his sister passed away.' },
  { id: 'liu', name: 'Wei & Mei Liu', home: 'flat', pets: ['cat'], activity: 0.3,
    members: [{ age: 'elder', skin: S[1], hair: 'short', hc: HC.grey, top: '#3f6f9e', acc: 'glasses' }, { age: 'elder', skin: S[1], hair: 'bun', hc: HC.grey, top: '#ef6f8a' }],
    wishes: ['calm', 'gentle_pets', 'senior'], blurb: 'Tai chi in the park at dawn, then tea and a long nap.' },
  { id: 'murphy', name: 'Coach Murphy', home: 'house', pets: [], activity: 1.0,
    members: [{ age: 'adult', skin: S[3], hair: 'bald', hc: HC.black, top: '#d84a3a', acc: 'hat' }],
    wishes: ['walks', 'big', 'trick_jump'], blurb: 'Runs the local football club and needs a running partner.' },
  { id: 'silva', name: 'The Silvas', home: 'cottage', pets: [], activity: 0.6,
    members: [{ age: 'adult', skin: S[2], hair: 'long', hc: HC.black, top: '#ffd97a' }, { age: 'kid', skin: S[2], hair: 'curly', hc: HC.black, top: '#9cc5a1' }],
    wishes: ['cuddly', 'trick_shake', 'fluffy'], blurb: 'A mum and her son who promise bedtime stories for the dog too.' },
  { id: 'patel', name: 'The Patels', home: 'house', pets: [], activity: 0.5,
    members: [{ age: 'adult', skin: S[3], hair: 'short', hc: HC.black, top: '#4f8fbf', acc: 'glasses' }, { age: 'adult', skin: S[3], hair: 'long', hc: HC.black, top: '#c8644a' }, { age: 'elder', skin: S[3], hair: 'bald', hc: HC.white, top: '#f3ece2', acc: 'beard' }, { age: 'kid', skin: S[3], hair: 'pony', hc: HC.black, top: '#c7b6e8' }],
    wishes: ['gentle_pets', 'smart', 'trick_down'], blurb: 'Three generations under one roof and Grandpa already bought a dog bed.' },
  { id: 'obrien', name: 'Nell O\'Brien', home: 'flat', pets: [], activity: 0.45,
    members: [{ age: 'adult', skin: S[0], hair: 'pony', hc: HC.pink, top: '#2f2f3a' }],
    wishes: ['small', 'young', 'trick_spin'], blurb: 'A nurse on night shifts with a cosy flat and a big, soft heart.' },
  { id: 'dubois', name: 'Camille & Theo', home: 'loft', pets: [], activity: 0.7,
    members: [{ age: 'adult', skin: S[1], hair: 'bob', hc: HC.auburn, top: '#9cc5a1' }, { age: 'adult', skin: S[2], hair: 'curly', hc: HC.brown, top: '#e9a23b' }],
    wishes: ['smart', 'playful', 'trick_sit'], blurb: 'Newly married and dreaming of Sunday mornings at the dog-friendly cafe.' },
  { id: 'ahmed', name: 'The Ahmeds', home: 'house', pets: ['cat', 'cat'], activity: 0.4,
    members: [{ age: 'adult', skin: S[3], hair: 'short', hc: HC.black, top: '#3f8f5f', acc: 'beard' }, { age: 'adult', skin: S[2], hair: 'long', hc: HC.brown, top: '#c7b6e8' }, { age: 'kid', skin: S[3], hair: 'bob', hc: HC.black, top: '#ef8a6a' }],
    wishes: ['gentle_pets', 'calm', 'cuddly'], blurb: 'Two cats who have agreed (mostly) to share their sofa.' },
  { id: 'jensen', name: 'Harbour Station Crew', home: 'boat', pets: [], activity: 0.9,
    members: [{ age: 'adult', skin: S[0], hair: 'short', hc: HC.blond, top: '#f2c14e', acc: 'hat' }, { age: 'adult', skin: S[4], hair: 'pony', hc: HC.black, top: '#f2c14e' }],
    wishes: ['confident', 'walks', 'big'], blurb: 'Lifeboat volunteers who want a brave mascot for the station.' },
  { id: 'rossi', name: 'Nonna Lucia', home: 'cottage', pets: [], activity: 0.3,
    members: [{ age: 'elder', skin: S[1], hair: 'curly', hc: HC.white, top: '#c8644a' }],
    wishes: ['senior', 'cuddly', 'small'], blurb: 'Cooks far too much pasta and has a sunny step perfect for napping.' },
  { id: 'novak', name: 'The Novaks', home: 'farm', pets: ['dog', 'rabbit'], activity: 0.8,
    members: [{ age: 'adult', skin: S[0], hair: 'short', hc: HC.brown, top: '#6b8f3a' }, { age: 'adult', skin: S[0], hair: 'bun', hc: HC.blond, top: '#a9d6f0' }, { age: 'kid', skin: S[0], hair: 'spiky', hc: HC.blond, top: '#ef6f8a' }],
    wishes: ['walks', 'smart', 'trick_down'], blurb: 'An apple orchard, a pond and a very welcoming farm dog.' },
  { id: 'kimura', name: 'Hana & Kai', home: 'flat', pets: [], activity: 0.6,
    members: [{ age: 'adult', skin: S[1], hair: 'long', hc: HC.black, top: '#ef8a6a' }, { age: 'kid', skin: S[1], hair: 'short', hc: HC.black, top: '#5b84c9' }],
    wishes: ['young', 'playful', 'trick_shake'], blurb: 'Kai has saved his pocket money for a year to buy a dog bed.' },
  { id: 'baker', name: 'Pastor June', home: 'bungalow', pets: [], activity: 0.4,
    members: [{ age: 'elder', skin: S[5], hair: 'short', hc: HC.grey, top: '#5f9e8f', acc: 'glasses' }],
    wishes: ['calm', 'grown', 'gentle_pets'], blurb: 'Volunteers at the community garden and would bring the dog along.' },
  { id: 'evans', name: 'The Evans Twins', home: 'house', pets: [], activity: 0.95,
    members: [{ age: 'adult', skin: S[1], hair: 'spiky', hc: HC.blue, top: '#2f2f3a' }, { age: 'adult', skin: S[1], hair: 'pony', hc: HC.blue, top: '#2f2f3a' }],
    wishes: ['playful', 'walks', 'trick_spin'], blurb: 'Agility hobbyists with a homemade jump course in the garden.' },
];

// First names for each member (same order as members), used in letters: "Kai reads Pickle a story every night".
const MEMBER_NAMES = {
  okafor: ['Chidi', 'Ada', 'Zara', 'Tobi'], lindqvist: ['Ingrid', 'Bo'], nakamura: ['Yui'], garcia: ['Lucía', 'Mateo', 'Sofi'],
  mcbride: ['Fergus'], adeyemi: ['Tola', 'Priya'], kowalski: ['Kasia', 'Marek', 'Ola'], osei: ['Grandma Efua'],
  brennan: ['Siobhan', 'Liam', 'Rory', 'Aoife', 'Finn'], haddad: ['Sami'], fischer: ['Lena', 'Jonas'], liu: ['Wei', 'Mei'],
  murphy: ['Coach'], silva: ['Ana', 'Tiago'], patel: ['Raj', 'Meera', 'Dada', 'Anya'], obrien: ['Nell'], dubois: ['Camille', 'Theo'],
  ahmed: ['Omar', 'Layla', 'Nadia'], jensen: ['Erik', 'Mia'], rossi: ['Nonna'], novak: ['Petr', 'Hana', 'Jakub'],
  kimura: ['Hana', 'Kai'], baker: ['June'], evans: ['Dylan', 'Megan'],
};
const PET_NAMES = { garcia: ['Duquesa'], mcbride: ['Jess'], kowalski: ['Sir Hopsalot'], fischer: ['Bruno'], liu: ['Mochi'], ahmed: ['Salt', 'Pepper'], novak: ['Bodie', 'Clover'] };
for (const f of FAMILIES) {
  f.members.forEach((m, i) => { m.n = MEMBER_NAMES[f.id]?.[i] || (m.age === 'kid' ? 'the little one' : 'everyone'); });
  f.petNames = PET_NAMES[f.id] || f.pets.map(p => 'the ' + p);
}

export const FAMILY_BY_ID = Object.fromEntries(FAMILIES.map(f => [f.id, f]));
export function kidsOf(f) { return f.members.filter(m => m.age === 'kid').length; }
