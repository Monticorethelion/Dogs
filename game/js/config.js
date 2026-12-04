// Global constants shared by every module.
export const W = 540;   // logical width (portrait)
// Logical height adapts to the phone's aspect ratio (860..1240). It is a LIVE binding:
// always read H at draw time, never cache it at module load. Lay out from the bottom with H.
export let H = 960;
export function setH(h) { H = h; }
export const MAX_DOGS_AT_HOME = 3;

// Growth: 1 real day of care = 1 "dog month". Stages by age in dog months.
// Add more stages here (e.g. 'senior') and the renderer/fostering read them by name.
export const MS_PER_DOG_MONTH = 24 * 3600e3;
export const STAGES = [
  { id: 'puppy', label: 'Puppy',     fromMonths: 0 },
  { id: 'young', label: 'Young dog', fromMonths: 6 },
  { id: 'adult', label: 'Adult',     fromMonths: 12 },
  { id: 'senior', label: 'Senior',   fromMonths: 96 },
];

// Needs decay per real hour (needs are 0..100, 100 = perfect).
export const DECAY_PER_HOUR = { hunger: 6, thirst: 8, clean: 2.5, energy: -10 /* recovers */, fun: 5 };
