// Breed catalog (original breed styles inspired by real-world dog types; no game-specific designs).
// Renderer reads: size (adult scale), build, ear, tail, snout, fur, coats (palette options).
// Fostering reads: temperament hints. Extend freely; keep ids stable (they are in save data).
export const BREEDS = {
  mutt:      { name: 'Mixed breed', size: 0.85, build: 'medium', ear: 'flop', tail: 'curl', snout: 'medium', fur: 'short',
               coats: [{ base: '#c98b55', accent: '#f6e3c8', pattern: 'socks' }, { base: '#3d332e', accent: '#e8dccb', pattern: 'chest' }] },
  lab:       { name: 'Retriever', size: 1.0, build: 'sturdy', ear: 'flop', tail: 'otter', snout: 'long', fur: 'short',
               coats: [{ base: '#e8c27c', accent: '#f4dcae', pattern: 'solid' }, { base: '#2b2421', accent: '#3a302b', pattern: 'solid' }, { base: '#7a4a2b', accent: '#8f5c39', pattern: 'solid' }] },
  corgi:     { name: 'Corgi', size: 0.62, build: 'long', ear: 'prick', tail: 'stub', snout: 'medium', fur: 'short',
               coats: [{ base: '#d9874a', accent: '#fff4e6', pattern: 'blaze' }] },
  shiba:     { name: 'Shiba', size: 0.72, build: 'medium', ear: 'prick', tail: 'curl', snout: 'medium', fur: 'plush',
               coats: [{ base: '#d27a3a', accent: '#fff1de', pattern: 'mask' }, { base: '#2d2522', accent: '#e8c9a4', pattern: 'mask' }] },
  dachshund: { name: 'Dachshund', size: 0.55, build: 'long', ear: 'long', tail: 'thin', snout: 'long', fur: 'short',
               coats: [{ base: '#8a3f1f', accent: '#a5552c', pattern: 'solid' }, { base: '#272020', accent: '#b8743d', pattern: 'tan' }] },
  poodle:    { name: 'Poodle', size: 0.6, build: 'slim', ear: 'fluffy', tail: 'pom', snout: 'long', fur: 'curly',
               coats: [{ base: '#f3ece2', accent: '#ffffff', pattern: 'solid' }, { base: '#b0784e', accent: '#c58d62', pattern: 'solid' }] },
  husky:     { name: 'Husky', size: 0.95, build: 'sturdy', ear: 'prick', tail: 'plume', snout: 'medium', fur: 'plush',
               coats: [{ base: '#6f7378', accent: '#ffffff', pattern: 'mask' }, { base: '#b5652f', accent: '#ffffff', pattern: 'mask' }] },
  beagle:    { name: 'Beagle', size: 0.7, build: 'medium', ear: 'long', tail: 'thin', snout: 'medium', fur: 'short',
               coats: [{ base: '#c8823e', accent: '#ffffff', pattern: 'tricolor' }] },
  pug:       { name: 'Pug', size: 0.5, build: 'stocky', ear: 'button', tail: 'curl', snout: 'flat', fur: 'short',
               coats: [{ base: '#e5c99a', accent: '#2b2421', pattern: 'mask' }] },
  collie:    { name: 'Sheepdog', size: 0.9, build: 'medium', ear: 'tipped', tail: 'plume', snout: 'long', fur: 'long',
               coats: [{ base: '#2b2421', accent: '#ffffff', pattern: 'collar' }, { base: '#b96d34', accent: '#ffffff', pattern: 'collar' }] },
};
export const BREED_IDS = Object.keys(BREEDS);
export function defaultCoat(breedId, i = 0) { const b = BREEDS[breedId] || BREEDS.mutt; return b.coats[i % b.coats.length]; }
