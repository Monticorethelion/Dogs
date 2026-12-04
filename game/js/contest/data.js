// Contest catalog: venues, classes, judges, announcers, rival handlers, prizes.
// All names are original to DogGame.
import { PAL } from '../ui.js';

export const CONTEST_TYPES = ['disc', 'obedience', 'agility'];

export const CONTESTS = {
  disc: {
    id: 'disc', name: 'Disc Dash', venue: 'Windmill Hill Meadow', icon: 'disc',
    tagline: 'Fling it far, catch it high!',
    color: '#8fcbe8', dark: '#3f7fa6',
    classes: ['Dandelion Cup', 'Breeze Cup', 'Kite Cup', 'Gale Cup', 'Skyline Crown'],
    judge: { name: 'Judge Juniper Hale', look: { skin: '#f1c9a5', hair: '#b5532e', shirt: '#4f8fc0', hat: 'visor' } },
    announcer: { name: 'Sunny Okafor', look: { skin: '#8a5a3c', hair: '#2a1d17', shirt: '#f2c14e', hat: 'cap' } },
    rules: 'Swipe up and to the right to fling the disc. Tap as your dog nears it to leap for a big catch. Three throws, points for distance and catch style.',
    unit: 'pts', higherIsBetter: true,
  },
  obedience: {
    id: 'obedience', name: 'Manners Showcase', venue: 'Lantern Hall', icon: 'ribbon',
    tagline: 'Poise, polish and good manners.',
    color: '#c7b6e8', dark: '#7a62a8',
    classes: ['Polite Pups', 'Good Manners', 'Bright Stars', 'Grand Showcase', 'Golden Leash'],
    judge: { name: 'Judge Bartholomew Finch', look: { skin: '#f3d2b3', hair: '#d9d4cc', shirt: '#5a3d31', hat: 'bowtie' } },
    announcer: { name: 'Hazel Pennyworth', look: { skin: '#e6b48f', hair: '#6b3e26', shirt: '#c7b6e8', hat: 'bun' } },
    rules: 'The judge calls a trick. Draw its gesture on the mat before the timer runs out. Clean, quick tricks score the most.',
    unit: 'pts', higherIsBetter: true,
  },
  agility: {
    id: 'agility', name: 'Clover Dash Agility', venue: 'Cloverbrook Arena', icon: 'hurdle',
    tagline: 'Jumps, tunnels, weaves and a wobbly seesaw.',
    color: '#9cc5a1', dark: '#4d8a5a',
    classes: ['Paw Steps', 'Quick Trot', 'Fleet Feet', 'Thunder Paws', "Champions' Circuit"],
    judge: { name: 'Coach Rosa Wren', look: { skin: '#c98e68', hair: '#1e1a1a', shirt: '#ef8a6a', hat: 'cap' } },
    announcer: { name: 'Dex Calloway', look: { skin: '#f0c7a0', hair: '#e2b155', shirt: '#9cc5a1', hat: 'headset' } },
    rules: 'Your dog runs the course. Tap on the beat for jumps, weaves and the seesaw; swipe right for tunnels. Misses cost faults (+5 s).',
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

// Rival handlers and their dogs (original).
export const RIVALS = [
  { dog: 'Waffles', owner: 'Priya', breed: 'pug', skill: 0.55 },
  { dog: 'Juniper', owner: 'Mateo', breed: 'collie', skill: 0.8 },
  { dog: 'Pretzel', owner: 'Aunt Lou', breed: 'dachshund', skill: 0.45 },
  { dog: 'Nova', owner: 'Kenji', breed: 'husky', skill: 0.7 },
  { dog: 'Clementine', owner: 'Rosie', breed: 'poodle', skill: 0.65 },
  { dog: 'Bramble', owner: 'Theo', breed: 'beagle', skill: 0.5 },
  { dog: 'Dumpling', owner: 'Mei', breed: 'shiba', skill: 0.6 },
  { dog: 'Captain', owner: 'Grandpa Ike', breed: 'lab', skill: 0.75 },
  { dog: 'Pippin', owner: 'Saoirse', breed: 'corgi', skill: 0.6 },
  { dog: 'Ziggy', owner: 'Amara', breed: 'mutt', skill: 0.5 },
  { dog: 'Sorrel', owner: 'Felix', breed: 'collie', skill: 0.85 },
  { dog: 'Mochi', owner: 'Hana', breed: 'pug', skill: 0.4 },
  { dog: 'Tinsel', owner: 'Gus', breed: 'poodle', skill: 0.7 },
  { dog: 'Marmalade', owner: 'Ines', breed: 'mutt', skill: 0.55 },
  { dog: 'Rocket', owner: 'Bea', breed: 'husky', skill: 0.8 },
  { dog: 'Fig', owner: 'Oskar', breed: 'beagle', skill: 0.45 },
];

export const PLACE_COLORS = ['#f2c14e', '#cfd6dc', '#d79a5e'];
export const PLACE_DARK = ['#b8862b', '#8f9aa3', '#9b6234'];
export const RIBBON_COLORS = ['#4a7fd8', '#ef8a6a', '#9cc5a1', PAL.lilac];
