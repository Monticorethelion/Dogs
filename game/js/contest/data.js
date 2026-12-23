// Contest catalog: venues, classes, judges, announcers, rival handlers, prizes.
// All names are original to DogGame.
import { PAL } from '../ui.js';

export const CONTEST_TYPES = ['disc', 'obedience', 'agility'];

export const CONTESTS = {
  disc: {
    id: 'disc', name: 'Disc Dash', venue: 'Windmill Hill Meadow', icon: 'disc',
    tagline: 'Fling it far, catch it high!',
    color: '#8fcbe8', dark: '#2f6c91',
    classes: ['Dandelion Cup', 'Breeze Cup', 'Kite Cup', 'Gale Cup', 'Skyline Crown'],
    judge: { name: 'Judge Juniper Hale', look: { skin: '#f1c9a5', hair: '#b5532e', shirt: '#4f8fc0', hat: 'visor' } },
    announcer: { name: 'Sunny Okafor', look: { skin: '#8a5a3c', hair: '#2a1d17', shirt: '#f2c14e', hat: 'cap' } },
    rules: 'Swipe up and to the right to fling the disc. Tap as your dog nears it to leap for a big catch. Three throws, points for distance and catch style.',
    unit: 'pts', higherIsBetter: true,
  },
  obedience: {
    id: 'obedience', name: 'Manners Showcase', venue: 'Lantern Hall', icon: 'ribbon',
    tagline: 'Poise, polish and good manners.',
    color: '#c7b6e8', dark: '#6a529a',
    classes: ['Polite Pups', 'Good Manners', 'Bright Stars', 'Grand Showcase', 'Golden Leash'],
    judge: { name: 'Judge Bartholomew Finch', look: { skin: '#f3d2b3', hair: '#d9d4cc', shirt: '#5a3d31', hat: 'bowtie' } },
    announcer: { name: 'Hazel Pennyworth', look: { skin: '#e6b48f', hair: '#6b3e26', shirt: '#c7b6e8', hat: 'bun' } },
    rules: 'The judge calls a trick. Draw its gesture on the mat before the timer runs out. Clean, quick tricks score the most.',
    unit: 'pts', higherIsBetter: true,
  },
  agility: {
    id: 'agility', name: 'Clover Dash Agility', venue: 'Cloverbrook Arena', icon: 'hurdle',
    tagline: 'Jumps, tunnels, weaves and a wobbly seesaw.',
    color: '#9cc5a1', dark: '#3b7448',
    classes: ['Paw Steps', 'Quick Trot', 'Fleet Feet', 'Thunder Paws', "Champions' Circuit"],
    judge: { name: 'Coach Rosa Wren', look: { skin: '#c98e68', hair: '#1e1a1a', shirt: '#ef8a6a', hat: 'cap' } },
    announcer: { name: 'Dex Calloway', look: { skin: '#f0c7a0', hair: '#e2b155', shirt: '#9cc5a1', hat: 'headset' } },
    rules: 'Your dog runs the course. Tap on the beat for jumps, weaves and the seesaw; swipe right for tunnels, and up or down where the course forks. Misses cost faults (+5 s).',
    unit: 's', higherIsBetter: false,
  },
};

export const CLASS_SHORT = ['Beginner', 'Novice', 'Open', 'Expert', 'Championship'];

// Prize money and paw points by class for 1st place; 2nd/3rd get a share, everyone gets a little.
export const PRIZE_MONEY = [120, 220, 380, 620, 1000];
export const PRIZE_PAW = [8, 14, 22, 34, 55];
export const PLACE_SHARE = [1, 0.5, 0.3];
export const PARTICIPATION = { money: 15, paw: 2 };
export const ENTRIES_PER_DAY = 3;
export const ENTRY_ENERGY = 12;

// Rival handlers and their dogs (original), one field per class so a dog meets new faces as it climbs.
// sig: a signature rival with a one-line personality (shown on the start card and on the podium).
// Podium reaction by the rival's actual placing: win (rival 1st), beat (ahead of you, not 1st),
// lost (behind you), youWon (optional: behind you and you won). See rivalLine() in common.js.
// skill: 0..1 within its class (the class itself sets the bar, see rivalResult).
export const RIVAL_TIERS = [
  [ // Beginner: neighbours and first-timers
    { dog: 'Waffles', owner: 'Priya', breed: 'pug', skill: 0.45, sig: true, line: 'Waffles has never once sat on cue. We are here for the snacks.', win: 'First place?! Waffles WON? I am crying!', beat: 'Waffles did a thing! I am crying!', lost: 'Next time, Waffles. Next time.' },
    { dog: 'Pretzel', owner: 'Aunt Lou', breed: 'dachshund', skill: 0.4 },
    { dog: 'Bramble', owner: 'Theo', breed: 'beagle', skill: 0.5 },
    { dog: 'Mochi', owner: 'Hana', breed: 'pug', skill: 0.35 },
    { dog: 'Fig', owner: 'Oskar', breed: 'beagle', skill: 0.45 },
    { dog: 'Biscotti', owner: 'Nell', breed: 'corgi', skill: 0.55 },
    { dog: 'Tater', owner: 'Ruben', breed: 'mutt', skill: 0.3 },
    { dog: 'Noodle', owner: 'Ada', breed: 'dachshund', skill: 0.6, sig: true, line: 'Ada brought a clipboard. And a backup clipboard.', win: 'First place. Exactly as planned. Noted.', beat: 'Ahead of you, as planned. Noted.', lost: 'Unplanned. I will update the clipboard.' },
  ],
  [ // Novice
    { dog: 'Dumpling', owner: 'Mei', breed: 'shiba', skill: 0.55 },
    { dog: 'Ziggy', owner: 'Amara', breed: 'mutt', skill: 0.5 },
    { dog: 'Marmalade', owner: 'Ines', breed: 'mutt', skill: 0.55 },
    { dog: 'Pippin', owner: 'Saoirse', breed: 'corgi', skill: 0.6 },
    { dog: 'Clover', owner: 'Jun', breed: 'poodle', skill: 0.45 },
    { dog: 'Sprocket', owner: 'Delia', breed: 'beagle', skill: 0.65 },
    { dog: 'Hopper', owner: 'Wes', breed: 'lab', skill: 0.5 },
    { dog: 'Pickles', owner: 'Grandma Bea', breed: 'pug', skill: 0.7, sig: true, line: 'Grandma Bea has knitted Pickles a lucky sweater for every class.', win: 'A first! It was the sweater, dear. Always the sweater.', beat: 'Ahead of you! It was the sweater, dear.', lost: 'Lovely run! Would your dog like a sweater?' },
  ],
  [ // Open
    { dog: 'Captain', owner: 'Grandpa Ike', breed: 'lab', skill: 0.6 },
    { dog: 'Clementine', owner: 'Rosie', breed: 'poodle', skill: 0.55 },
    { dog: 'Nova', owner: 'Kenji', breed: 'husky', skill: 0.6 },
    { dog: 'Tinsel', owner: 'Gus', breed: 'poodle', skill: 0.5 },
    { dog: 'Juno', owner: 'Farah', breed: 'collie', skill: 0.65 },
    { dog: 'Bisque', owner: 'Lorenzo', breed: 'shiba', skill: 0.45 },
    { dog: 'Ranger', owner: 'Cole', breed: 'husky', skill: 0.55 },
    { dog: 'Sorrel', owner: 'Felix', breed: 'collie', skill: 0.75, sig: true, line: 'Felix talks to Sorrel in a whisper. Sorrel always listens.', win: 'First. Good girl. Quietly brilliant.', beat: 'Not first, but she listened. Quietly proud.', lost: 'You two have something special.' },
  ],
  [ // Expert
    { dog: 'Juniper', owner: 'Mateo', breed: 'collie', skill: 0.65 },
    { dog: 'Rocket', owner: 'Bea', breed: 'husky', skill: 0.6 },
    { dog: 'Saffron', owner: 'Yusuf', breed: 'poodle', skill: 0.55 },
    { dog: 'Gizmo', owner: 'Tilly', breed: 'corgi', skill: 0.5 },
    { dog: 'Atlas', owner: 'Hendrik', breed: 'lab', skill: 0.6 },
    { dog: 'Kestrel', owner: 'Maren', breed: 'collie', skill: 0.7 },
    { dog: 'Pepper', owner: 'Luz', breed: 'beagle', skill: 0.5 },
    { dog: 'Blitz', owner: 'Coach Dana', breed: 'husky', skill: 0.8, sig: true, line: 'Coach Dana times everything. Even the walk to the start line.', win: 'Gold and a personal best. Write it down!', beat: 'Beat you, missed gold. Again, from the top!', lost: 'Hmph. Rematch. Same time tomorrow.' },
  ],
  [ // Championship: the best in the valley
    { dog: 'Duchess', owner: 'Lady Pemberton', breed: 'poodle', skill: 0.6 },
    { dog: 'Thunder', owner: 'Rafa', breed: 'husky', skill: 0.65 },
    { dog: 'Opal', owner: 'Celeste', breed: 'collie', skill: 0.7, coat: 1, wear: 'bow_tie' },
    { dog: 'Banjo', owner: 'Old Tom', breed: 'beagle', skill: 0.55 },
    { dog: 'Echo', owner: 'Sana', breed: 'shiba', skill: 0.6 },
    { dog: 'Valiant', owner: 'Mr. Okoro', breed: 'lab', skill: 0.65 },
    { dog: 'Whisper', owner: 'Ivy', breed: 'collie', skill: 0.55, coat: 0, wear: 'bandana_meadow' },
    { dog: 'Aurora', owner: 'Magnus', breed: 'husky', skill: 0.85, sig: true, line: 'Aurora has won the Crown three years running. Magnus has a speech ready.', win: 'Four in a row! Thank you, thank you.', beat: 'No crown this year. Magnus is rewriting the speech.', lost: 'Ahead of Aurora? Magnus needs to sit down.', youWon: 'A new champion! Aurora wants to sniff your dog.' },
  ],
];
export const RIVALS = RIVAL_TIERS.flat();
// Podium finishes needed in a class to move up to the next one.
export const PROMOTE_PODIUMS = 3;

export const PLACE_COLORS = ['#f2c14e', '#cfd6dc', '#d79a5e'];
export const PLACE_DARK = ['#b8862b', '#8f9aa3', '#9b6234'];
export const RIBBON_COLORS = ['#4a7fd8', '#ef8a6a', '#9cc5a1', PAL.lilac];
