// Item catalog. Ids are stored in save data (state.inventory) - keep them stable.
// kind: food | treat | water | grooming | toy | accessory | decor | found (found on walks, sell-only)
// Scenes look items up by kind (e.g. home shows all 'food' you own). The shop piece extends this.
//
// Common fields: name, kind, price (coins), desc.
//   fill / happy  : food & treat effects (hunger refill, joy bonus).   reusable: not used up.
//   unlock        : pawPoints needed before the shop sells it ("unlocks at N paw points").
//   art, c1, c2   : how the shop draws the item (see js/shop/art.js).
// Accessories: slot 'neck' | 'head', style 'collar' | 'bandana' | 'bow' | 'sweater' | 'hat',
//   color (main), color2 (trim), pattern 'solid' | 'gingham' | 'dots' | 'stripes' | 'stars' | 'floral',
//   hat: 'beanie' | 'party' | 'straw' | 'crown' (only for style 'hat').
//   Equip: neck items -> dog.accessory, head items -> dog.headwear (see wearSlot). A dog can wear one of each.
// Decor: slot 'wallpaper' | 'floor' | 'rug' | 'bed', decor = the id stored in state.decor[slot].
//   starter: true = owned by everyone from the start (the default home look).
// Found (walk finds): sell = coins Mags pays at the Swap & Sell cart.
// Rare (rare: true): never sold in a shop. Mags swaps one for walk finds (swap: { findId: count }),
//   a different one each day (see shop/economy.js swapOffers). price = what it is worth on display.
//   Selling one back is a "keepsake" sale: Mags pays only what the finds were worth (no arbitrage).
// firstPrice: price while you own none of it yet (the first Flying Disc is half price for new players).
export const ITEMS = {
  // ---------- Bramble's Pantry: food ----------
  kibble:       { name: 'Crunchy Kibble', kind: 'food', price: 15, fill: 35, desc: 'Everyday dry food.', art: 'bag', c1: '#e7a34a', c2: '#fff3da' },
  premium_food: { name: 'Salmon Supper', kind: 'food', price: 60, fill: 60, happy: 10, desc: 'A fancy wet food.', art: 'can', c1: '#ef8a6a', c2: '#bfe3f2' },
  puppy_food:   { name: 'Puppy Mash', kind: 'food', price: 30, fill: 45, desc: 'Soft food for little teeth.', art: 'bag', c1: '#f4a7b9', c2: '#fff6ea' },
  chicken_stew: { name: 'Chicken & Pea Stew', kind: 'food', price: 40, fill: 50, happy: 4, desc: 'Chunky, gravy-soaked and gone in seconds.', art: 'can', c1: '#9cc5a1', c2: '#ffe9a8' },
  veggie_bake:  { name: 'Garden Veggie Bake', kind: 'food', price: 35, fill: 45, happy: 6, unlock: 30, desc: 'Carrot, pumpkin and oats, baked crisp. Good for tummies.', art: 'bag', c1: '#f08a3c', c2: '#e9f6d8' },
  feast_tin:    { name: 'Sunday Roast Tin', kind: 'food', price: 90, fill: 80, happy: 15, unlock: 120, desc: 'A whole roast dinner in a tin. Tails will not stop.', art: 'can', c1: '#b5483a', c2: '#ffd97a' },
  // ---------- treats ----------
  treat:        { name: 'Biscuit Treat', kind: 'treat', price: 8, fill: 5, happy: 6, desc: 'Great for training.', art: 'biscuit', c1: '#d9a464' },
  chew_stick:   { name: 'Dental Chew', kind: 'treat', price: 12, fill: 4, happy: 5, desc: 'A minty twist that keeps teeth sparkly.', art: 'chew', c1: '#8fcfb0' },
  pb_cookie:    { name: 'Peanut Butter Cookie', kind: 'treat', price: 15, fill: 6, happy: 9, desc: 'Baked in the back of the shop every morning.', art: 'jar', c1: '#c98b55', c2: '#ef8a6a' },
  jerky:        { name: 'Duck Jerky Strips', kind: 'treat', price: 22, fill: 8, happy: 12, unlock: 50, desc: 'Chewy, smoky strips for very good dogs.', art: 'pouch', c1: '#7c4a8a', c2: '#ffd97a' },
  pupcake:      { name: 'Pawprint Pupcake', kind: 'treat', price: 35, fill: 10, happy: 20, unlock: 200, desc: 'Yoghurt frosting, a paw on top. For birthdays and big wins.', art: 'pupcake', c1: '#f4a7b9' },
  // ---------- water ----------
  water:        { name: 'Water Bowl', kind: 'water', price: 0, reusable: true, desc: 'Always free.', art: 'bowl', c1: '#6cb7e6' },
  // ---------- grooming ----------
  brush:        { name: 'Soft Brush', kind: 'grooming', price: 40, reusable: true, desc: 'Brush out tangles.', art: 'brush', c1: '#c98b55' },
  shampoo:      { name: 'Oat Shampoo', kind: 'grooming', price: 25, desc: 'One bubbly bath.', art: 'bottle', c1: '#ffd97a', c2: '#fff6ea' },
  comb:         { name: 'Wide-tooth Comb', kind: 'grooming', price: 30, reusable: true, desc: 'Teases out knots in fluffy coats.', art: 'comb', c1: '#7fb7d9' },
  towel:        { name: 'Fluffy Towel', kind: 'grooming', price: 35, reusable: true, desc: 'Warm, thick and big enough to wrap a pup.', art: 'towel', c1: '#a9d6f0', c2: '#ffffff' },
  paw_balm:     { name: 'Paw Balm', kind: 'grooming', price: 28, desc: 'Soothes pads after long walks.', art: 'tin', c1: '#9cc5a1', c2: '#fff6ea' },
  bubble_bath:  { name: 'Lavender Bubble Bath', kind: 'grooming', price: 45, unlock: 50, desc: 'Mountains of bubbles. Extra clean, extra calm.', art: 'bottle', c1: '#c7b6e8', c2: '#ffffff' },
  cologne:      { name: 'Puppy Spritz', kind: 'grooming', price: 55, unlock: 120, desc: 'Smells like fresh grass and biscuits.', art: 'spray', c1: '#f4a7b9' },
  // ---------- toys ----------
  ball:         { name: 'Tennis Ball', kind: 'toy', price: 30, reusable: true, desc: 'Throw and fetch.', art: 'ball', c1: '#d6e85a' },
  disc:         { name: 'Flying Disc', kind: 'toy', price: 50, firstPrice: 25, reusable: true, desc: 'Needed for Disc Dash contests. Your first one is half price!', art: 'disc', c1: '#ef8a6a' },
  rope:         { name: 'Tug Rope', kind: 'toy', price: 35, reusable: true, desc: 'Tug of war!', art: 'rope', c1: '#e05d5d', c2: '#f3ece2' },
  squeaky:      { name: 'Squeaky Duck', kind: 'toy', price: 45, reusable: true, desc: 'Squeak squeak.', art: 'duck', c1: '#ffd34d' },
  chew_ring:    { name: 'Chew Ring', kind: 'toy', price: 25, reusable: true, desc: 'Bouncy rubber ring for teething pups.', art: 'ring', c1: '#6cc4a4' },
  plush_fox:    { name: 'Plush Fox', kind: 'toy', price: 60, reusable: true, desc: 'A floppy friend to carry around and nap on.', art: 'plush', c1: '#ee8b45' },
  puzzle_toy:   { name: 'Treat Puzzle', kind: 'toy', price: 70, reusable: true, unlock: 50, desc: 'Hide a biscuit inside. Clever dogs love it.', art: 'puzzle', c1: '#5aa0d8' },
  glow_disc:    { name: 'Comet Disc', kind: 'toy', price: 120, reusable: true, unlock: 250, desc: 'A featherlight pro disc with a glowing rim.', art: 'disc', c1: '#7c6bd6', c2: '#bff4ff' },

  // ---------- Velvet Ribbon boutique: accessories ----------
  collar_red:   { name: 'Red Collar', kind: 'accessory', price: 80, color: '#d84a3a', slot: 'neck', desc: 'A classic red collar with a shiny tag.', style: 'collar', color2: '#f2c14e', pattern: 'solid' },
  bandana_blue: { name: 'Blue Bandana', kind: 'accessory', price: 90, color: '#4a7fd8', slot: 'neck', style: 'bandana', desc: 'Denim blue, tied with a jaunty knot.', color2: '#ffffff', pattern: 'dots' },
  collar_mint:  { name: 'Mint Collar', kind: 'accessory', price: 60, color: '#7fd1ae', color2: '#ffffff', slot: 'neck', style: 'collar', pattern: 'solid', desc: 'Fresh as a spring morning.' },
  collar_leather: { name: 'Classic Leather', kind: 'accessory', price: 110, color: '#8a5230', color2: '#e6c27a', slot: 'neck', style: 'collar', pattern: 'solid', desc: 'Soft brown leather with a brass buckle.' },
  collar_star:  { name: 'Starry Collar', kind: 'accessory', price: 140, color: '#2f3f7a', color2: '#ffd97a', slot: 'neck', style: 'collar', pattern: 'stars', unlock: 50, desc: 'Night-sky blue with little gold stars.' },
  bandana_picnic: { name: 'Picnic Bandana', kind: 'accessory', price: 75, color: '#e0504a', color2: '#ffffff', slot: 'neck', style: 'bandana', pattern: 'gingham', desc: 'Red gingham, made for sunny lawns.' },
  bandana_sun:  { name: 'Sunshine Bandana', kind: 'accessory', price: 85, color: '#ffc93c', color2: '#ffffff', slot: 'neck', style: 'bandana', pattern: 'dots', desc: 'Bright yellow with white dots.' },
  bandana_meadow: { name: 'Meadow Bandana', kind: 'accessory', price: 120, color: '#f4a7b9', color2: '#9cc5a1', slot: 'neck', style: 'bandana', pattern: 'floral', unlock: 50, desc: 'Hand-printed daisies on soft pink.' },
  bow_pink:     { name: 'Pink Hair Bow', kind: 'accessory', price: 70, color: '#f07fa6', color2: '#ffffff', slot: 'head', style: 'bow', pattern: 'solid', desc: 'A perky bow that sits between the ears.' },
  bow_lilac:    { name: 'Polka Bow', kind: 'accessory', price: 90, color: '#a98bdc', color2: '#ffffff', slot: 'head', style: 'bow', pattern: 'dots', desc: 'Lilac with white polka dots.' },
  bow_tie:      { name: 'Dapper Bow Tie', kind: 'accessory', price: 130, color: '#2c3e66', color2: '#e05d5d', slot: 'neck', style: 'bow', pattern: 'stripes', unlock: 120, desc: 'For dogs with somewhere important to be.' },
  sweater_cable: { name: 'Cosy Cable Knit', kind: 'accessory', price: 180, color: '#f1e4cc', color2: '#d8c3a0', slot: 'neck', style: 'sweater', pattern: 'solid', unlock: 50, desc: 'Chunky cream knit for chilly walks.' },
  sweater_stripe: { name: 'Candy Stripe Jumper', kind: 'accessory', price: 220, color: '#ef8a6a', color2: '#fff6ea', slot: 'neck', style: 'sweater', pattern: 'stripes', unlock: 120, desc: 'Coral and cream stripes. Very cheerful.' },
  sweater_snow: { name: 'Snowflake Sweater', kind: 'accessory', price: 260, color: '#4f86c6', color2: '#ffffff', slot: 'neck', style: 'sweater', pattern: 'stars', unlock: 250, desc: 'Fair-isle snowflakes for the coldest days.' },
  hat_party:    { name: 'Party Hat', kind: 'accessory', price: 95, color: '#5ec2e8', color2: '#ffd97a', slot: 'head', style: 'hat', hat: 'party', pattern: 'dots', desc: 'Every day is somebody’s birthday.' },
  hat_beanie:   { name: 'Pom Beanie', kind: 'accessory', price: 140, color: '#e05d5d', color2: '#fff6ea', slot: 'head', style: 'hat', hat: 'beanie', pattern: 'stripes', desc: 'Knitted with ear holes and a big pom.' },
  hat_straw:    { name: 'Sun Hat', kind: 'accessory', price: 160, color: '#e9c77b', color2: '#ef8a6a', slot: 'head', style: 'hat', hat: 'straw', pattern: 'solid', unlock: 120, desc: 'Woven straw with a ribbon. Shade for sunny strolls.' },
  hat_crown:    { name: 'Little Crown', kind: 'accessory', price: 400, color: '#f2c14e', color2: '#e05d5d', slot: 'head', style: 'hat', hat: 'crown', pattern: 'solid', unlock: 400, desc: 'For true champions. Velvet-lined.' },

  // ---------- Burrow & Bloom: home decor (decor = id in state.decor[slot]) ----------
  wallpaper_cream:  { name: 'Cream Dots', kind: 'decor', slot: 'wallpaper', decor: 'cream', price: 0, starter: true, desc: 'Warm cream with tiny toffee dots. Homely.' },
  wallpaper_mint:   { name: 'Mint Stripes', kind: 'decor', slot: 'wallpaper', decor: 'mint', price: 120, desc: 'Cool green stripes sprinkled with little leaves.' },
  wallpaper_sky:    { name: 'Cloud Nine', kind: 'decor', slot: 'wallpaper', decor: 'sky', price: 120, desc: 'Puffy clouds on pale blue. Like a clear morning, indoors.' },
  wallpaper_lilac:  { name: 'Lilac Trellis', kind: 'decor', slot: 'wallpaper', decor: 'lilac', price: 140, desc: 'A soft lilac lattice, like a garden arbour.' },
  wallpaper_rose:   { name: 'Rosy Blossoms', kind: 'decor', slot: 'wallpaper', decor: 'rose', price: 150, unlock: 30, desc: 'Blush pink with little white blossoms.' },
  wallpaper_butter: { name: 'Sunny Pawprints', kind: 'decor', slot: 'wallpaper', decor: 'butter', price: 170, unlock: 30, desc: 'Buttery yellow with a trail of happy paw prints.' },
  wallpaper_stripes:{ name: 'Candy Stripes', kind: 'decor', slot: 'wallpaper', decor: 'stripes', price: 220, unlock: 120, desc: 'Tall cheerful stripes.' },
  wallpaper_stars:  { name: 'Starry Night', kind: 'decor', slot: 'wallpaper', decor: 'stars', price: 300, unlock: 250, desc: 'Gold stars on deep blue. Sweet dreams.' },
  floor_wood:       { name: 'Oak Boards', kind: 'decor', slot: 'floor', decor: 'wood', price: 0, starter: true, desc: 'Honey-coloured wooden boards.' },
  floor_birch:      { name: 'Birch Planks', kind: 'decor', slot: 'floor', decor: 'birch', price: 150, desc: 'Pale, airy Scandinavian boards.' },
  floor_tile:       { name: 'Terracotta Tile', kind: 'decor', slot: 'floor', decor: 'tile', price: 180, desc: 'Cool tiles, easy to mop.' },
  floor_darkwood:   { name: 'Walnut Planks', kind: 'decor', slot: 'floor', decor: 'darkwood', price: 210, unlock: 50, desc: 'Rich dark wood. Very grown-up.' },
  floor_carpet:     { name: 'Moss Carpet', kind: 'decor', slot: 'floor', decor: 'carpet', price: 220, unlock: 50, desc: 'Deep, soft and green for rolling around.' },
  floor_checker:    { name: 'Checkerboard', kind: 'decor', slot: 'floor', decor: 'checker', price: 260, unlock: 120, desc: 'Retro diner chic.' },
  rug_round:        { name: 'Peach Round Rug', kind: 'decor', slot: 'rug', decor: 'round', price: 70, desc: 'A sunny peach circle, just dog-sized.' },
  rug_stripe:       { name: 'Striped Runner', kind: 'decor', slot: 'rug', decor: 'stripe', price: 100, desc: 'Green and cream stripes for zoomies.' },
  rug_round_red:    { name: 'Round Red Rug', kind: 'decor', slot: 'rug', decor: 'round_red', price: 90, desc: 'A cosy red circle for sunbathing.' },
  rug_oval_blue:    { name: 'Oval Blue Rug', kind: 'decor', slot: 'rug', decor: 'oval_blue', price: 110, desc: 'Braided blue cotton.' },
  rug_bone:         { name: 'Bone Rug', kind: 'decor', slot: 'rug', decor: 'bone', price: 140, unlock: 30, desc: 'Shaped like the best treat ever.' },
  rug_paw:          { name: 'Paw Print Rug', kind: 'decor', slot: 'rug', decor: 'paw', price: 180, unlock: 50, desc: 'A giant paw. Everyone wants to nap on it.' },
  rug_rainbow:      { name: 'Rainbow Rug', kind: 'decor', slot: 'rug', decor: 'rainbow', price: 240, unlock: 120, desc: 'Pastel bands of every colour.' },
  bed_basic:        { name: 'Comfy Cushion', kind: 'decor', slot: 'bed', decor: 'basic', price: 0, starter: true, desc: 'A squashy brick-red bed with a cream middle.' },
  bed_cushion:      { name: 'Cloud Cushion', kind: 'decor', slot: 'bed', decor: 'cushion', price: 160, desc: 'A round puffy cushion bed.' },
  bed_donut:        { name: 'Fluffy Donut', kind: 'decor', slot: 'bed', decor: 'donut', price: 190, desc: 'A fuzzy ring to curl up in. Pure bliss.' },
  bed_basket:       { name: 'Wicker Basket', kind: 'decor', slot: 'bed', decor: 'basket', price: 230, unlock: 50, desc: 'A woven basket with a pink blanket.' },
  bed_tent:         { name: 'Teepee Tent', kind: 'decor', slot: 'bed', decor: 'tent', price: 280, unlock: 120, desc: 'A secret hideaway with bunting.' },
  bed_sofa:         { name: 'Tiny Sofa', kind: 'decor', slot: 'bed', decor: 'sofa', price: 450, unlock: 250, desc: 'A velvet sofa sized for one spoilt pup.' },
  bed_royal:        { name: 'Royal Velvet', kind: 'decor', slot: 'bed', decor: 'royal', price: 380, unlock: 250, desc: 'Purple velvet, gold trim, a crown on the headboard.' },

  // ---------- found on walks (sell at the Swap & Sell cart) ----------
  shell:        { name: 'Pretty Shell', kind: 'found', price: 15, sell: 15, desc: 'Pink inside, like a sunrise.', art: 'shell' },
  old_coin:     { name: 'Old Coin', kind: 'found', price: 40, sell: 40, desc: 'Worn smooth. Who dropped it, and when?', art: 'oldcoin' },
  pinecone:     { name: 'Pinecone', kind: 'found', price: 5, sell: 5, desc: 'Smells like the woods.', art: 'pinecone' },
  acorn:        { name: 'Acorn', kind: 'found', price: 5, sell: 5, desc: 'A squirrel will be cross about this.', art: 'acorn' },
  bottle_cap:   { name: 'Bottle Cap', kind: 'found', price: 6, sell: 6, desc: 'Crimped and shiny.', art: 'cap' },
  feather:      { name: 'Jay Feather', kind: 'found', price: 8, sell: 8, desc: 'Striped blue, light as air.', art: 'feather' },
  button:       { name: 'Lost Button', kind: 'found', price: 6, sell: 6, desc: 'From somebody’s best coat.', art: 'button' },
  pretty_rock:  { name: 'Speckled Pebble', kind: 'found', price: 10, sell: 10, desc: 'Perfectly round. Excellent for skimming.', art: 'rock' },
  marble:       { name: 'Swirl Marble', kind: 'found', price: 12, sell: 12, desc: 'A glass marble with a ribbon of colour.', art: 'marble' },
  sea_glass:    { name: 'Sea Glass', kind: 'found', price: 18, sell: 18, desc: 'Frosted green, tumbled by waves.', art: 'seaglass' },
  lost_key:     { name: 'Brass Key', kind: 'found', price: 25, sell: 25, desc: 'It must open something...', art: 'key' },
  fossil:       { name: 'Tiny Fossil', kind: 'found', price: 40, sell: 40, desc: 'A spiral shell, millions of years old.', art: 'fossil' },

  // ---------- rare swaps: only from Mags' cart, traded for walk finds ----------
  rare_shell_collar: { name: 'Seashell Charm Collar', kind: 'accessory', rare: true, price: 240, color: '#6fc3cf', color2: '#f8d3dc', slot: 'neck', style: 'collar', pattern: 'dots', charm: 'shell', swap: { shell: 2, sea_glass: 1 }, desc: 'Aqua leather with a real seashell charm. Made from beach finds.' },
  rare_jay_hat:     { name: 'Jay Feather Hat', kind: 'accessory', rare: true, price: 280, color: '#d9b25f', color2: '#2f6fb8', slot: 'head', style: 'hat', hat: 'straw', pattern: 'solid', charm: 'feather', swap: { feather: 3, button: 1 }, desc: 'A sun hat with a striped jay feather tucked in the band.' },
  rare_moon_bandana:{ name: 'Moonbeam Bandana', kind: 'accessory', rare: true, price: 260, color: '#2b3270', color2: '#e8e2ff', slot: 'neck', style: 'bandana', pattern: 'stars', charm: 'moon', swap: { marble: 2, bottle_cap: 2 }, desc: 'Midnight blue, scattered with tiny silver stars.' },
  rare_acorn_beanie:{ name: 'Acorn Cap Beanie', kind: 'accessory', rare: true, price: 220, color: '#8a5a35', color2: '#e4b77a', slot: 'head', style: 'hat', hat: 'beanie', pattern: 'stripes', charm: 'acorn', swap: { acorn: 3, pinecone: 2 }, desc: 'Knitted like a little acorn cap. Squirrels are furious.' },
  rare_seaglass_knit:{ name: 'Sea Glass Knit', kind: 'accessory', rare: true, price: 320, color: '#8fd0b4', color2: '#eafaf3', slot: 'neck', style: 'sweater', pattern: 'stripes', charm: 'seaglass', swap: { sea_glass: 2, shell: 1, pretty_rock: 1 }, desc: 'Soft green waves knitted by Mags’ sister by the sea.' },
  rare_key_bow:     { name: 'Brass Key Bow', kind: 'accessory', rare: true, price: 300, color: '#b5483a', color2: '#f2c14e', slot: 'head', style: 'bow', pattern: 'dots', charm: 'key', swap: { lost_key: 1, button: 2 }, desc: 'Velvet bow with a tiny brass key. What does it open? A heart.' },
  rare_fossil_crown:{ name: 'Fossil Tiara', kind: 'accessory', rare: true, price: 420, color: '#d8ccb4', color2: '#8fd0b4', slot: 'head', style: 'hat', hat: 'crown', pattern: 'solid', charm: 'fossil', swap: { fossil: 1, old_coin: 1, sea_glass: 1 }, desc: 'A tiara of ancient spiral shells. Older than the dinosaurs’ grannies.' },
  rare_driftwood:   { name: 'Driftwood Stick', kind: 'toy', rare: true, price: 160, reusable: true, art: 'driftwood', swap: { pinecone: 2, pretty_rock: 1 }, desc: 'The perfect stick. Smooth, salty, and exactly the right size.' },
  rare_pine_plush:  { name: 'Pinecone Plushie', kind: 'toy', rare: true, price: 200, reusable: true, art: 'pineplush', swap: { pinecone: 3, acorn: 2 }, desc: 'A squishy pinecone friend with a happy face. Squeaks!' },
  rare_galaxy_ball: { name: 'Galaxy Marble Ball', kind: 'toy', rare: true, price: 240, reusable: true, art: 'galaxyball', swap: { marble: 3, old_coin: 1 }, desc: 'A swirly ball that shimmers like the night sky.' },
};
export function itemsOfKind(kind) { return Object.entries(ITEMS).filter(([, v]) => v.kind === kind).map(([id, v]) => ({ id, ...v })); }

// Which shop sells an item: 'pantry' | 'boutique' | 'home' | null (not sold, e.g. found items, water, rare swaps).
export function shopOf(id) {
  const it = ITEMS[id]; if (!it || it.rare) return null;
  if (it.kind === 'accessory') return 'boutique';
  if (it.kind === 'decor') return 'home';
  if (['food', 'treat', 'grooming', 'toy'].includes(it.kind)) return 'pantry';
  return null;
}
// Item id for a decor slot value, e.g. decorItemId('wallpaper','mint') -> 'wallpaper_mint'.
export function decorItemId(slot, decorId) {
  return Object.keys(ITEMS).find(k => ITEMS[k].kind === 'decor' && ITEMS[k].slot === slot && ITEMS[k].decor === decorId) || null;
}
// Coins the Swap & Sell cart pays for one: found items at full `sell`, anything else half price.
// Rare swap items ("keepsakes") pay at most what the walk finds traded for them were worth.
export function sellValue(id) {
  const it = ITEMS[id]; if (!it || it.starter) return 0;
  if (it.kind === 'found') return it.sell ?? it.price;
  if (it.rare && it.swap) return Math.min(Math.floor((it.price || 0) / 2), swapWorth(id));
  return Math.floor((it.price || 0) / 2);
}
// Coins the walk finds Mags asks for a rare swap would fetch if sold.
export function swapWorth(id) {
  const sw = ITEMS[id]?.swap || {};
  return Object.entries(sw).reduce((a, [fid, n]) => a + (ITEMS[fid]?.sell ?? 0) * n, 0);
}
// Which dog field an accessory is worn in: head items -> 'headwear', everything else -> 'accessory' (neck).
export function wearSlot(id) { const it = ITEMS[id]; return it && it.kind === 'accessory' && it.slot === 'head' ? 'headwear' : 'accessory'; }
// The accessories a dog has on, head first: [headwearId?, accessoryId?] (valid ids only).
export function wornIds(dog) { return [dog && dog.headwear, dog && dog.accessory].filter(id => id && ITEMS[id] && ITEMS[id].kind === 'accessory'); }
export function isWearing(dog, id) { return !!dog && (dog.headwear === id || dog.accessory === id); }
