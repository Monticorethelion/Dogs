// Item catalog. Ids are stored in save data (state.inventory) - keep them stable.
// kind: food | treat | water | grooming | toy | accessory | decor | found (found on walks, sell-only)
// Scenes look items up by kind (e.g. home shows all 'food' you own). The shop piece extends this.
export const ITEMS = {
  kibble:       { name: 'Crunchy Kibble', kind: 'food', price: 20, fill: 35, desc: 'Everyday dry food.' },
  premium_food: { name: 'Salmon Supper', kind: 'food', price: 60, fill: 60, happy: 10, desc: 'A fancy wet food.' },
  puppy_food:   { name: 'Puppy Mash', kind: 'food', price: 30, fill: 45, desc: 'Soft food for little teeth.' },
  treat:        { name: 'Biscuit Treat', kind: 'treat', price: 8, fill: 5, happy: 6, desc: 'Great for training.' },
  water:        { name: 'Water Bowl', kind: 'water', price: 0, reusable: true, desc: 'Always free.' },
  brush:        { name: 'Soft Brush', kind: 'grooming', price: 40, reusable: true, desc: 'Brush out tangles.' },
  shampoo:      { name: 'Oat Shampoo', kind: 'grooming', price: 25, desc: 'One bubbly bath.' },
  ball:         { name: 'Tennis Ball', kind: 'toy', price: 30, reusable: true, desc: 'Throw and fetch.' },
  disc:         { name: 'Flying Disc', kind: 'toy', price: 50, reusable: true, desc: 'Needed for disc contests.' },
  rope:         { name: 'Tug Rope', kind: 'toy', price: 35, reusable: true, desc: 'Tug of war!' },
  squeaky:      { name: 'Squeaky Duck', kind: 'toy', price: 45, reusable: true, desc: 'Squeak squeak.' },
  collar_red:   { name: 'Red Collar', kind: 'accessory', price: 80, color: '#d84a3a', slot: 'neck', desc: '' },
  bandana_blue: { name: 'Blue Bandana', kind: 'accessory', price: 90, color: '#4a7fd8', slot: 'neck', style: 'bandana', desc: '' },
  // found on walks (sell at the shop)
  shell:        { name: 'Pretty Shell', kind: 'found', price: 15, sell: 15 },
  old_coin:     { name: 'Old Coin', kind: 'found', price: 40, sell: 40 },
  pinecone:     { name: 'Pinecone', kind: 'found', price: 5, sell: 5 },
};
export function itemsOfKind(kind) { return Object.entries(ITEMS).filter(([, v]) => v.kind === kind).map(([id, v]) => ({ id, ...v })); }
