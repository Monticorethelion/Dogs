// Dev scene: dog gallery for the renderer piece and critics. ?demo=basic&scene=gallery[&page=N]
// Pages: every breed at every growth stage, front views, every pose, every expression, dirt/accessories,
// hit-test map and a 3-dog performance check. Tap the left/right side (or swipe, or the arrow buttons) to page.
// Scripted control (for screenshots):  g.scenes.gallery.setPage(n)  |  g.scenes.gallery.find('Poses')
//   g.scenes.gallery.freeze = 1.25   (freeze animation time at t=1.25s; null = live)
//   g.scenes.gallery.pageNames()      (list of page titles)
//   g.scenes.gallery.custom([['lab', 30, { view: 'three4', pose: 'sit' }, 'label'], ...], cols, rows, zoom)  ad-hoc page
// Fix-loop-3 pages (find by title): 'Turn: side > 3/4 > front', 'lookAt turns head AND body', 'Petting: pushes up',
//   'Mood silhouettes', 'Idle faces vary', 'Seniors move older', 'On its back: tongue flops', 'Gallop: spine flex',
//   'Two slots: headwear + neck', 'Front neck items sit under the jaw'.
import { game } from '../game.js';
import { ui, PAL, text, panel } from '../ui.js';
import { W, H, MS_PER_DOG_MONTH } from '../config.js';
import { BREEDS, BREED_IDS } from '../data/breeds.js';
import { drawDog, dogBounds, dogHitTest, dogAnchors, dogSize, POSES, EXPRESSIONS } from '../dog/render.js';
import { ITEMS } from '../data/items.js';

const STAGE_AGES = [['Puppy', 2.5], ['Young', 8], ['Adult', 30], ['Senior', 120]];
const fakeDogs = new Map();
function fake(breed, months, coat = 0, extra = '') {
  const key = breed + '|' + months + '|' + coat + '|' + extra;
  let d = fakeDogs.get(key);
  const now = game.now();
  if (!d) {
    d = { id: 'gal_' + key, name: breed, breed, coat: BREEDS[breed].coats[coat % BREEDS[breed].coats.length], accessory: null, birthAt: 0, needs: {} };
    fakeDogs.set(key, d);
  }
  d.birthAt = now - months * MS_PER_DOG_MONTH;
  return d;
}

// cell: { dog, opts, label }
function buildPages() {
  const pages = [];
  const cellsBreeds = (months, view, pose) => BREED_IDS.map(b => ({ dog: fake(b, months), o: { view, pose }, label: BREEDS[b].name }));
  pages.push({ title: 'All breeds - adult (true size)', cols: 2, rows: 5, cells: cellsBreeds(30, 'side', 'stand'), scale: 0.95 });
  pages.push({ title: 'All breeds - puppy (true size)', cols: 2, rows: 5, cells: cellsBreeds(2.5, 'side', 'stand'), scale: 0.95 });
  pages.push({ title: 'Front view - adults', cols: 2, rows: 5, cells: cellsBreeds(30, 'front', 'sit'), scale: 0.8 });
  pages.push({ title: 'Front view - puppies', cols: 2, rows: 5, cells: cellsBreeds(2.5, 'front', 'sit'), scale: 1.1 });
  for (const b of BREED_IDS) {
    const cells = STAGE_AGES.map(([l, m]) => ({ dog: fake(b, m), o: { view: 'side', pose: 'stand' }, label: l }));
    cells.push({ dog: fake(b, 2.5), o: { view: 'front', pose: 'sit' }, label: 'Puppy front' });
    cells.push({ dog: fake(b, 30), o: { view: 'front', pose: 'sit' }, label: 'Adult front' });
    BREEDS[b].coats.forEach((c, i) => { if (i > 0) cells.push({ dog: fake(b, 30, i), o: { view: 'side', pose: 'sit' }, label: 'Coat ' + (i + 1) }); });
    cells.push({ dog: fake(b, 8), o: { view: 'side', pose: 'walk' }, label: 'Young walk' });
    pages.push({ title: BREEDS[b].name + ' - growth stages', cols: 2, rows: Math.ceil(Math.min(10, cells.length) / 2), cells: cells.slice(0, 10), scale: 'fitAll' });
  }
  // continuous growth
  for (const b of ['lab', 'corgi']) {
    const cells = [0.5, 2, 4, 6, 8, 10, 12, 24, 100, 130].map(m => ({ dog: fake(b, m), o: { view: 'side', pose: 'stand' }, label: m + ' months' }));
    pages.push({ title: BREEDS[b].name + ' - smooth growth', cols: 2, rows: 5, cells, scale: 0.9 });
  }
  // poses
  for (const [b, m, nm] of [['lab', 30, 'Retriever adult'], ['corgi', 2.5, 'Corgi puppy'], ['collie', 30, 'Sheepdog adult']]) {
    for (let i = 0; i < POSES.length; i += 6) {
      const cells = POSES.slice(i, i + 6).map(p => ({ dog: fake(b, m), o: { view: 'side', pose: p, key: 'pose' + b + p }, label: p }));
      pages.push({ title: 'Poses - ' + nm + ' (' + (i / 6 + 1) + '/3)', cols: 2, rows: 3, cells, scale: 'fit' });
    }
  }
  // front poses
  pages.push({ title: 'Front view poses - Shiba young', cols: 2, rows: 3, cells: ['stand', 'sit', 'lie', 'sleep', 'beg', 'shake'].map(p => ({ dog: fake('shiba', 8), o: { view: 'front', pose: p, key: 'fp' + p }, label: p })), scale: 'fit' });
  // expressions
  const expCells = (b, m, view) => EXPRESSIONS.map(e => ({ dog: fake(b, m), o: { view, pose: view === 'front' ? 'sit' : 'stand', expression: e, key: 'ex' + b + e + view }, label: e }));
  pages.push({ title: 'Expressions - front close-up (puppy)', cols: 2, rows: 4, cells: expCells('beagle', 3, 'front').concat([{ dog: fake('beagle', 3), o: { view: 'front', pose: 'sit', expression: 'curious', lookAt: 'orbit' }, label: 'lookAt (orbit)' }]), scale: 'fit', zoom: 1.6 });
  pages.push({ title: 'Expressions - side (Husky adult)', cols: 2, rows: 4, cells: expCells('husky', 30, 'side').concat([{ dog: fake('husky', 30), o: { view: 'side', pose: 'stand', expression: 'curious', lookAt: 'orbit' }, label: 'lookAt (orbit)' }]), scale: 'fit', zoom: 1.4 });
  pages.push({ title: 'Expressions - Pug & Poodle', cols: 2, rows: 4, cells: ['happy', 'sad', 'excited', 'blissful'].flatMap(e => [{ dog: fake('pug', 30), o: { view: 'front', pose: 'sit', expression: e }, label: 'pug ' + e }, { dog: fake('poodle', 4), o: { view: 'side', pose: 'sit', expression: e }, label: 'poodle ' + e }]), scale: 'fit' });
  // whole-body mood: posture, tail, ears, weight (not just the face)
  pages.push({ title: 'Body language - side (Retriever)', cols: 2, rows: 4, scale: 'fitAll', cells: [
    ['sad', 'stand'], ['sad', 'sit'], ['excited', 'stand'], ['excited', 'sit'], ['sleepy', 'stand'], ['curious', 'stand'], ['happy', 'stand'], ['sad', 'walk'],
  ].map(([e, p]) => ({ dog: fake('lab', 30), o: { view: 'side', pose: p, expression: e, key: 'bl' + e + p }, label: e + ' ' + p })) });
  pages.push({ title: 'Body language - side (Husky, Corgi pup)', cols: 2, rows: 4, scale: 'fitAll', cells: [
    ['husky', 30, 'sad'], ['husky', 30, 'excited'], ['husky', 30, 'curious'], ['husky', 30, 'sleepy'],
    ['corgi', 3, 'sad'], ['corgi', 3, 'excited'], ['corgi', 3, 'curious'], ['corgi', 3, 'happy'],
  ].map(([b, m, e]) => ({ dog: fake(b, m), o: { view: 'side', pose: 'stand', expression: e, key: 'bl2' + b + e }, label: b + ' ' + e })) });
  pages.push({ title: 'Body language - front (Shiba)', cols: 2, rows: 3, scale: 'fitAll', cells: ['happy', 'sad', 'excited', 'sleepy', 'curious', 'blissful']
    .map(e => ({ dog: fake('shiba', 8), o: { view: 'front', pose: 'sit', expression: e, key: 'blf' + e }, label: e })) });
  // gaits
  pages.push({ title: 'Gaits: gallop & walk', cols: 2, rows: 3, scale: 'fit', cells: [
    { dog: fake('lab', 30), o: { pose: 'run' }, label: 'lab gallop' }, { dog: fake('corgi', 30), o: { pose: 'run' }, label: 'corgi gallop' },
    { dog: fake('husky', 8), o: { pose: 'run' }, label: 'husky young gallop' }, { dog: fake('lab', 30), o: { pose: 'walk' }, label: 'lab walk' },
    { dog: fake('lab', 130), o: { pose: 'walk' }, label: 'senior walk (stiff)' }, { dog: fake('corgi', 2.5), o: { pose: 'walk' }, label: 'corgi pup walk' },
  ] });
  // on its back
  pages.push({ title: 'On its back: roll & belly', cols: 2, rows: 3, scale: 'fit', zoom: 1.6, cells: [
    { dog: fake('lab', 30), o: { pose: 'belly', expression: 'blissful' }, label: 'side belly' },
    { dog: fake('lab', 30), o: { pose: 'roll', fixedT: 1.3 }, label: 'side roll (mid)' },
    { dog: fake('lab', 30), o: { view: 'front', pose: 'belly', expression: 'blissful' }, label: 'front belly' },
    { dog: fake('husky', 8), o: { view: 'front', pose: 'roll', expression: 'happy' }, label: 'front roll' },
    { dog: fake('corgi', 3), o: { pose: 'roll', fixedT: 1.3 }, label: 'corgi pup roll (mid)' },
    { dog: fake('husky', 30), o: { pose: 'belly' }, label: 'husky side belly' },
  ] });
  // stages at a glance
  pages.push({ title: 'Stages at a glance', cols: 2, rows: 4, scale: 'fitAll', cells: [
    ['lab', 2.5, 'Retriever puppy'], ['lab', 130, 'Retriever senior'], ['beagle', 2.5, 'Beagle puppy'], ['beagle', 130, 'Beagle senior'],
    ['husky', 2.5, 'Husky puppy'], ['husky', 130, 'Husky senior'], ['mutt', 2.5, 'Mutt puppy'], ['mutt', 130, 'Mutt senior'],
  ].map(([b, m, l]) => ({ dog: fake(b, m), o: { view: 'side', pose: 'stand' }, label: l })) });
  // neck, tails, folded haunch
  pages.push({ title: 'Necks, tails, sitting haunch', cols: 2, rows: 3, scale: 'fit', zoom: 1.6, cells: [
    { dog: fake('husky', 30), o: { pose: 'stand' }, label: 'husky neck + tail' }, { dog: fake('lab', 30), o: { pose: 'sit' }, label: 'lab sit haunch' },
    { dog: fake('shiba', 30), o: { pose: 'stand' }, label: 'shiba curl tail' }, { dog: fake('collie', 30), o: { pose: 'lie' }, label: 'collie lie haunch' },
    { dog: fake('beagle', 30), o: { pose: 'stand' }, label: 'beagle neck + tail' }, { dog: fake('mutt', 30), o: { pose: 'sit', expression: 'sad' }, label: 'mutt sad sit' },
  ] });
  // light coats on the room's wood floor
  pages.push({ title: 'Light coats on the wood floor', cols: 2, rows: 3, scale: 'fit', floor: true, cells: [
    { dog: fake('poodle', 30), o: { pose: 'stand' }, label: 'poodle' }, { dog: fake('lab', 30), o: { pose: 'sit' }, label: 'retriever' },
    { dog: fake('poodle', 3), o: { pose: 'walk' }, label: 'poodle pup' }, { dog: fake('pug', 30), o: { pose: 'stand' }, label: 'pug' },
    { dog: fake('poodle', 30), o: { view: 'front', pose: 'sit' }, label: 'poodle front' }, { dog: fake('lab', 3), o: { view: 'front', pose: 'belly' }, label: 'retriever pup belly' },
  ] });
  // smooth transitions: poses cycle every 1.6 s with automatic blending
  pages.push({ title: 'Pose transitions (auto-blend)', cols: 2, rows: 2, scale: 'fitAll', cells: [
    { dog: fake('lab', 30), o: { cycle: ['stand', 'sit', 'lie', 'belly', 'lie', 'sit', 'beg', 'sit'] }, label: 'lab: stand>sit>lie>belly...' },
    { dog: fake('shiba', 8), o: { cycle: ['walk', 'stand', 'bow', 'stand', 'sit', 'shake'] }, label: 'shiba: walk>stand>bow...' },
    { dog: fake('corgi', 3), o: { cycle: ['stand', 'sit', 'lie', 'sleep', 'lie', 'sit'] }, label: 'corgi pup: ...sleep' },
    { dog: fake('beagle', 30), o: { view: 'front', cycle: ['sit', 'stand', 'sit', 'lie', 'sleep', 'sit', 'beg', 'shake'] }, label: 'front: sit>stand>lie...' },
  ] });
  // dirt + accessories + tail wag
  pages.push({ title: 'Dirt, accessories, tail wag', cols: 2, rows: 4, scale: 'fit', cells: [
    { dog: fake('lab', 30), o: { pose: 'stand', dirty: 0 }, label: 'clean' },
    { dog: fake('lab', 30, 0, 'd'), o: { pose: 'stand', dirty: 0.5 }, label: 'dirty 0.5' },
    { dog: fake('lab', 30, 0, 'dd'), o: { pose: 'stand', dirty: 1, expression: 'sad' }, label: 'dirty 1 + sad' },
    { dog: fake('mutt', 3, 0, 'dfront'), o: { view: 'front', pose: 'sit', dirty: 0.9 }, label: 'dirty front' },
    { dog: fake('shiba', 30, 0, 'col'), o: { pose: 'sit', accessory: 'collar_red' }, label: 'red collar' },
    { dog: fake('corgi', 3, 0, 'ban'), o: { pose: 'stand', accessory: 'bandana_blue' }, label: 'blue bandana' },
    { dog: fake('beagle', 30, 0, 'ban2'), o: { view: 'front', pose: 'sit', accessory: 'bandana_blue' }, label: 'bandana front' },
    { dog: fake('husky', 8, 0, 'col2'), o: { view: 'front', pose: 'sit', accessory: 'collar_red', tailWag: 1 }, label: 'collar front, wag 1' },
  ] });
  // close-up faces (expressions must read at a glance)
  pages.push({ title: 'Faces close-up: sad / sleepy', cols: 2, rows: 3, scale: 'fit', zoom: 3, cells: [
    { dog: fake('beagle', 3), o: { view: 'front', pose: 'sit', expression: 'happy' }, label: 'happy' },
    { dog: fake('beagle', 3), o: { view: 'front', pose: 'sit', expression: 'sad' }, label: 'sad' },
    { dog: fake('beagle', 3), o: { view: 'front', pose: 'sit', expression: 'sleepy' }, label: 'sleepy' },
    { dog: fake('lab', 30), o: { view: 'front', pose: 'sit', expression: 'sad' }, label: 'lab sad' },
    { dog: fake('husky', 30), o: { view: 'side', pose: 'sit', expression: 'sad' }, label: 'husky side sad' },
    { dog: fake('husky', 30), o: { view: 'side', pose: 'sit', expression: 'sleepy' }, label: 'husky side sleepy' },
  ] });
  // seniors vs adults
  pages.push({ title: 'Seniors vs adults', cols: 2, rows: 4, scale: 'fitAll', cells: [
    { dog: fake('lab', 30), o: { pose: 'stand' }, label: 'lab adult' },
    { dog: fake('lab', 130), o: { pose: 'stand' }, label: 'lab senior' },
    { dog: fake('lab', 30), o: { pose: 'walk' }, label: 'adult walk' },
    { dog: fake('lab', 130), o: { pose: 'walk' }, label: 'senior walk (slower)' },
    { dog: fake('beagle', 30), o: { view: 'front', pose: 'sit' }, label: 'beagle adult' },
    { dog: fake('beagle', 130), o: { view: 'front', pose: 'sit' }, label: 'beagle senior' },
    { dog: fake('mutt', 30), o: { pose: 'sit' }, label: 'mutt adult' },
    { dog: fake('mutt', 130), o: { pose: 'sit' }, label: 'mutt senior' },
  ] });
  // accessories: every style, side + front
  const accIds = Object.keys(ITEMS).filter(k => ITEMS[k].kind === 'accessory');
  const accBreeds = ['shiba', 'beagle', 'lab', 'corgi', 'husky', 'poodle', 'pug', 'collie', 'mutt', 'dachshund'];
  for (let i = 0; i < accIds.length; i += 10) {
    const ids = accIds.slice(i, i + 10);
    pages.push({ title: 'Accessories - side (' + (i / 10 + 1) + ')', cols: 2, rows: 5, scale: 'fit', zoom: 1.6, cells: ids.map((id, j) => ({ dog: fake(accBreeds[(i + j) % accBreeds.length], j % 3 ? 30 : 4), o: { pose: j % 2 ? 'sit' : 'stand', accessory: id }, label: id })) });
    pages.push({ title: 'Accessories - front (' + (i / 10 + 1) + ')', cols: 2, rows: 5, scale: 'fit', zoom: 1.6, cells: ids.map((id, j) => ({ dog: fake(accBreeds[(i + j + 3) % accBreeds.length], j % 3 ? 30 : 4), o: { view: 'front', pose: 'sit', accessory: id }, label: id })) });
  }
  // belly rubs (front view on the back)
  pages.push({ title: 'Front view: belly / roll', cols: 2, rows: 3, scale: 'fit', zoom: 1.8, cells: [
    { dog: fake('lab', 30), o: { view: 'front', pose: 'belly', expression: 'blissful' }, label: 'lab belly' },
    { dog: fake('corgi', 3), o: { view: 'front', pose: 'belly', expression: 'blissful' }, label: 'corgi pup belly' },
    { dog: fake('husky', 8), o: { view: 'front', pose: 'roll', expression: 'happy' }, label: 'husky roll' },
    { dog: fake('pug', 30), o: { view: 'front', pose: 'belly', expression: 'blissful', accessory: 'bandana_picnic' }, label: 'pug belly + bandana' },
    { dog: fake('poodle', 30), o: { view: 'front', pose: 'roll', expression: 'excited' }, label: 'poodle roll' },
    { dog: fake('beagle', 3), o: { view: 'front', pose: 'belly', expression: 'happy' }, label: 'beagle pup belly' },
  ] });
  // eat / drink close-ups
  pages.push({ title: 'Eat & drink', cols: 2, rows: 3, scale: 'fit', cells: [
    { dog: fake('lab', 30), o: { pose: 'eat' }, label: 'lab eat' }, { dog: fake('lab', 30), o: { pose: 'drink' }, label: 'lab drink' },
    { dog: fake('corgi', 3), o: { pose: 'eat' }, label: 'corgi pup eat' }, { dog: fake('pug', 30), o: { pose: 'drink' }, label: 'pug drink' },
    { dog: fake('husky', 8), o: { pose: 'eat', facing: -1 }, label: 'husky eat (left)' }, { dog: fake('dachshund', 30), o: { pose: 'drink' }, label: 'dachshund drink' },
  ] });
  pages.push({ title: 'Hit-test map (tap a dog)', cols: 1, rows: 3, scale: 'fit', zoom: 2.2, hit: true, cells: [
    { dog: fake('lab', 30), o: { pose: 'stand', blend: false }, label: 'side stand' },
    { dog: fake('corgi', 3), o: { pose: 'belly', blend: false }, label: 'side belly' },
    { dog: fake('shiba', 8), o: { view: 'front', pose: 'sit', blend: false }, label: 'front sit' },
  ] });
  pages.push({ title: 'Perf: 3 dogs running (fps)', perf: true, cells: [] });
  // ---------------- fix loop 3: responsive, alive dogs ----------------
  const turnSweep = (o, t) => { o.turn = 0.5 - 0.5 * Math.cos(t * 0.9); };
  pages.push({ title: 'Turn: side > 3/4 > front (opts.turn)', cols: 2, rows: 4, scale: 'fit', zoom: 1.5, cells: [
    ...[0, 0.25, 0.5, 0.65, 0.85, 1].map(tu => ({ dog: fake('lab', 30), o: { pose: 'stand', turn: tu, expression: 'happy' }, label: 'turn ' + tu + (tu === 0.5 ? " (view:'three4')" : '') })),
    { dog: fake('corgi', 3), o: { pose: 'sit' }, anim: turnSweep, label: 'corgi pup: turn sweep (live)' },
    { dog: fake('husky', 30), o: { pose: 'stand' }, anim: turnSweep, label: 'husky: turn sweep (live)' },
  ] });
  const orbit = (o, t, cx, cy, cw, chh) => { o.lookAt = { x: cx + cw / 2 + Math.cos(t * 1.1) * cw * 0.42, y: cy + chh * 0.5 + Math.sin(t * 1.1) * chh * 0.4 }; };
  pages.push({ title: 'lookAt turns head AND body (3/4, front)', cols: 2, rows: 3, scale: 'fit', zoom: 1.6, cells: [
    { dog: fake('lab', 30), o: { view: 'three4', pose: 'sit', expression: 'curious' }, anim: orbit, label: '3/4 sit, follows the dot' },
    { dog: fake('beagle', 3), o: { view: 'front', pose: 'sit', expression: 'happy' }, anim: orbit, label: 'front sit, follows the dot' },
    { dog: fake('shiba', 8), o: { view: 'three4', pose: 'stand', expression: 'happy' }, anim: orbit, label: '3/4 stand' },
    { dog: fake('husky', 30), o: { view: 'front', pose: 'stand', expression: 'curious' }, anim: orbit, label: 'front stand' },
    { dog: fake('corgi', 3), o: { view: 'three4', pose: 'lie', expression: 'happy' }, anim: orbit, label: '3/4 lie' },
    { dog: fake('pug', 30), o: { view: 'front', pose: 'sit', expression: 'excited' }, anim: orbit, label: 'front sit (pug)' },
  ] });
  const pet = (region, toggle) => (o, t, cx, cy, cw, chh, dog) => {
    if (toggle && Math.floor(t / 1.6) % 2) { o.petting = null; return; }
    const a = dogAnchors(dog, { ...o, petting: null, blend: false });
    const s = o.scale || 1;
    const p = region === 'chin' ? { x: a.mouth.x, y: a.mouth.y + 10 * s } : region === 'belly' ? (a.belly || a.back) : region === 'back' ? a.back : { x: a.head.x + Math.sin(t * 3) * 8 * s, y: a.head.y - 4 * s };
    o.petting = { x: p.x, y: p.y, region };
  };
  pages.push({ title: 'Petting: pushes up into the hand (opts.petting)', cols: 2, rows: 4, scale: 'fit', zoom: 1.7, cells: [
    { dog: fake('beagle', 3), o: { view: 'front', pose: 'sit' }, anim: pet('head'), label: 'front: head rub' },
    { dog: fake('lab', 30), o: { view: 'front', pose: 'sit' }, anim: pet('chin'), label: 'front: chin scratch' },
    { dog: fake('lab', 30), o: { pose: 'stand' }, anim: pet('head'), label: 'side: head pat' },
    { dog: fake('shiba', 8), o: { view: 'three4', pose: 'sit' }, anim: pet('head'), label: '3/4: head pat' },
    { dog: fake('corgi', 3), o: { view: 'front', pose: 'belly' }, anim: pet('belly'), label: 'belly rub: legs paddle' },
    { dog: fake('husky', 30), o: { pose: 'stand' }, anim: pet('back'), label: 'side: back stroke' },
    { dog: fake('beagle', 30), o: { view: 'front', pose: 'sit', expression: 'happy' }, anim: pet('head', true), label: 'on / off every 1.6 s' },
    { dog: fake('mutt', 30), o: { pose: 'sit', expression: 'happy' }, anim: pet('head', true), label: 'side on / off' },
  ] });
  pages.push({ title: 'Mood silhouettes: happy / excited / sad', cols: 3, rows: 4, scale: 'fit', zoom: 1.3, cells: [
    ...['happy', 'excited', 'sad'].map(e => ({ dog: fake('lab', 30), o: { pose: 'stand', expression: e, key: 'ms1' + e }, label: 'lab ' + e })),
    ...['happy', 'excited', 'sad'].map(e => ({ dog: fake('corgi', 3), o: { pose: 'stand', expression: e, key: 'ms2' + e }, label: 'corgi ' + e })),
    ...['happy', 'excited', 'sad'].map(e => ({ dog: fake('husky', 30), o: { pose: 'sit', expression: e, key: 'ms3' + e }, label: 'husky sit ' + e })),
    ...['happy', 'excited', 'sad'].map(e => ({ dog: fake('shiba', 8), o: { view: 'three4', pose: 'stand', expression: e, key: 'ms4' + e }, label: '3/4 ' + e })),
  ] });
  const persona = (b, m, pers, tag) => { const d = fake(b, m, 0, 'pers' + tag); d.personality = pers; return d; };
  pages.push({ title: 'Idle faces vary (personality, panting)', cols: 2, rows: 4, scale: 'fit', zoom: 2.2, cells: [
    { dog: persona('lab', 30, { energy: 0.05, cuddly: 0.8, shy: 0.2 }, 'a'), o: { view: 'front', pose: 'sit' }, label: 'calm: closed smile' },
    { dog: persona('lab', 30, { energy: 0.95, cuddly: 0.5, shy: 0.1 }, 'b'), o: { view: 'front', pose: 'sit' }, label: 'bouncy: pants in bouts' },
    { dog: persona('beagle', 30, { energy: 0.3, cuddly: 0.3, shy: 0.9 }, 'c'), o: { view: 'front', pose: 'sit' }, label: 'shy: small smile' },
    { dog: persona('beagle', 30, { energy: 0.3, cuddly: 0.9, shy: 0.1 }, 'd'), o: { view: 'front', pose: 'sit', panting: 1 }, label: 'panting: 1 (warm)' },
    { dog: persona('husky', 30, { energy: 0.2, cuddly: 0.5, shy: 0.3 }, 'e'), o: { pose: 'sit' }, label: 'side calm' },
    { dog: persona('husky', 30, { energy: 0.2, cuddly: 0.5, shy: 0.3 }, 'f'), o: { pose: 'sit', panting: 1 }, label: 'side after a run' },
    { dog: persona('pug', 30, { energy: 0.5, cuddly: 0.5, shy: 0.5 }, 'g'), o: { view: 'front', pose: 'sit', expression: 'neutral' }, label: 'neutral' },
    { dog: persona('shiba', 30, { energy: 0.5, cuddly: 0.5, shy: 0.5 }, 'h'), o: { view: 'three4', pose: 'sit', expression: 'happy' }, label: '3/4 happy' },
  ] });
  pages.push({ title: 'Seniors move older', cols: 2, rows: 4, scale: 'fitAll', cells: [
    { dog: fake('lab', 30), o: { pose: 'walk', tailWag: 0.8 }, label: 'adult walk + wag' },
    { dog: fake('lab', 130), o: { pose: 'walk', tailWag: 0.8 }, label: 'senior: low head, short stride' },
    { dog: fake('beagle', 30), o: { pose: 'stand', tailWag: 1 }, label: 'adult wag' },
    { dog: fake('beagle', 130), o: { pose: 'stand', tailWag: 1 }, label: 'senior: thin slow wag' },
    { dog: fake('pug', 30), o: { view: 'front', pose: 'sit' }, label: 'pug adult' },
    { dog: fake('pug', 130), o: { view: 'front', pose: 'sit' }, label: 'pug senior: frosted muzzle' },
    { dog: fake('pug', 130), o: { pose: 'stand' }, label: 'pug senior side' },
    { dog: fake('husky', 130), o: { view: 'three4', pose: 'sit' }, label: 'husky senior: cloudy eyes' },
  ] });
  pages.push({ title: 'On its back: tongue flops, play dead, roll', cols: 2, rows: 4, scale: 'fit', zoom: 1.7, cells: [
    { dog: fake('lab', 30), o: { pose: 'belly', fixedT: 1.5 }, label: 'belly: tongue lolls down' },
    { dog: fake('husky', 8), o: { view: 'front', pose: 'belly', expression: 'blissful' }, label: 'front belly' },
    { dog: fake('lab', 30), o: { pose: 'playdead' }, label: 'play dead: 4 legs up' },
    { dog: fake('corgi', 3), o: { pose: 'playdead' }, label: 'corgi pup play dead' },
    ...[0.75, 1.3, 1.6, 2.0].map(tt => ({ dog: fake('lab', 30), o: { pose: 'roll', fixedT: tt, blend: false }, label: 'roll t=' + tt })),
  ] });
  pages.push({ title: 'Gallop: spine flex, ear flap, tongue bounce', cols: 2, rows: 3, scale: 'fitAll', cells:
    [0, 0.08, 0.16, 0.24, 0.32, 0.4].map(tt => ({ dog: fake('beagle', 30), o: { pose: 'run', fixedT: tt, blend: false }, label: 'gallop t=' + tt })) });
  const wear = (b, m, acc, hw, view, pose, tag) => ({ dog: fake(b, m, 0, 'wear' + tag), o: { view, pose, accessory: acc, headwear: hw }, label: (acc || '-') + ' + ' + (hw || '-') });
  pages.push({ title: 'Two slots: headwear + neck, rare charms', cols: 2, rows: 4, scale: 'fit', zoom: 2, cells: [
    wear('husky', 30, 'bandana_blue', 'rare_fossil_crown', 'front', 'sit', 1),
    wear('husky', 30, 'rare_shell_collar', 'rare_fossil_crown', 'side', 'stand', 2),
    wear('pug', 30, 'rare_moon_bandana', 'rare_key_bow', 'front', 'sit', 3),
    wear('lab', 30, 'rare_seaglass_knit', 'rare_jay_hat', 'side', 'sit', 4),
    wear('corgi', 3, 'collar_star', 'rare_acorn_beanie', 'front', 'sit', 5),
    wear('shiba', 8, 'rare_shell_collar', 'hat_party', 'three4', 'sit', 6),
    wear('beagle', 30, 'rare_shell_collar', 'bow_pink', 'front', 'sit', 7),
    wear('poodle', 30, 'collar_leather', 'hat_crown', 'side', 'stand', 8),
  ] });
  pages.push({ title: 'Front neck items sit under the jaw', cols: 2, rows: 5, scale: 'fit', zoom: 1.5, cells:
    BREED_IDS.map((b, i) => ({ dog: fake(b, i % 3 ? 30 : 3, 0, 'nf'), o: { view: 'front', pose: i % 4 === 3 ? 'stand' : 'sit', accessory: ['collar_red', 'bandana_picnic', 'collar_leather', 'bow_tie', 'rare_shell_collar'][i % 5] }, label: b + ' ' + ['collar', 'bandana', 'leather', 'bow tie', 'shell charm'][i % 5] })) });
  return pages;
}

const HIT_COL = { head: '#ef8a6a', chin: '#ffd97a', ears: '#c7b6e8', back: '#9cc5a1', belly: '#f4a7b9', tail: '#a9d6f0', body: '#c8a27a' };

export const gallery = {
  page: 0, freeze: null, pages: null, lastHit: '', fps: 60, _fa: 0, _fn: 0,
  pageNames() { this.pages ??= buildPages(); return this.pages.map((p, i) => i + ': ' + p.title); },
  setPage(n) { this.pages ??= buildPages(); this.page = ((n % this.pages.length) + this.pages.length) % this.pages.length; return this.pages[this.page].title; },
  // Film strip of one pose over time (for checking animation in stills):
  //   g.scenes.gallery.strip('lab', 30, 'walk', 'side', 0.1)  -> 10 frames, dt apart
  strip(breed, months, pose, view = 'side', dt = 0.1, extra = {}) {
    this.pages ??= buildPages();
    const cells = [];
    for (let i = 0; i < 10; i++) cells.push({ dog: fake(breed, months), o: Object.assign({ view, pose, blend: false, fixedT: i * dt }, extra), label: pose + ' t=' + (i * dt).toFixed(2) });
    this.pages.push({ title: 'Strip: ' + breed + ' ' + pose, cols: 2, rows: 5, cells, scale: 'fitAll' });
    this.page = this.pages.length - 1;
    return this.page;
  },
  // Ad-hoc page: g.scenes.gallery.custom([['lab', 30, { view: 'three4', pose: 'sit' }, 'label'], ...], cols, rows, zoom)
  custom(list, cols = 2, rows = 3, zoom = 2) {
    this.pages ??= buildPages();
    this.pages.push({ title: 'Custom', cols, rows, scale: 'fit', zoom, cells: list.map(([b, m, o, l], i) => ({ dog: fake(b, m, 0, 'cu' + i), o: { key: 'cu' + i, ...o }, label: l || '' })) });
    this.page = this.pages.length - 1;
    return this.page;
  },
  find(str) { this.pages ??= buildPages(); const i = this.pages.findIndex(p => p.title.toLowerCase().includes(String(str).toLowerCase())); if (i >= 0) this.page = i; return i; },
  enter(params = {}) {
    this.pages = buildPages();
    const q = new URLSearchParams(location.search);
    if (params.page != null) this.setPage(params.page);
    else if (q.has('page')) this.setPage(Number(q.get('page')) || 0);
    if (q.has('freeze')) this.freeze = Number(q.get('freeze'));
  },
  update(dt) {
    this._fa += dt; this._fn++;
    if (this._fa > 0.5) { this.fps = this._fn / this._fa; this._fa = 0; this._fn = 0; }
  },
  onDown(p) { this._down = p; },
  onUp(p) {
    const d = this._down; this._down = null;
    if (!d) return;
    const dx = p.x - d.x;
    const pg = this.pages[this.page];
    if (Math.abs(dx) > 60) { this.setPage(this.page + (dx < 0 ? 1 : -1)); return; }
    if (pg.hit) {
      for (const c of this._drawn || []) { const h = dogHitTest(c.dog, c.o, p); if (h) { this.lastHit = h; ui.toast('hit: ' + h); return; } }
      this.lastHit = 'none';
      return;
    }
    if (p.y > 70 && p.y < H - 80) { if (p.x < W * 0.25) this.setPage(this.page - 1); else if (p.x > W * 0.75) this.setPage(this.page + 1); }
  },
  onBack() { game.go('home'); return true; },
  draw(ctx) {
    this.pages ??= buildPages();
    const pg = this.pages[this.page];
    const t = this.freeze ?? game.time;
    ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, W, H);
    text(ctx, pg.title, W / 2, 30, { size: 22 });
    text(ctx, `page ${this.page + 1}/${this.pages.length}`, W / 2, 56, { size: 14, color: PAL.cocoa, weight: 700 });
    const top = 72, bottom = H - 84;
    this._drawn = [];
    if (pg.perf) this.drawPerf(ctx, t, top, bottom);
    else {
      const cw = W / pg.cols, chh = (bottom - top) / pg.rows;
      pg.cells.forEach((c, i) => {
        const cx = (i % pg.cols) * cw, cy = top + Math.floor(i / pg.cols) * chh;
        panel(ctx, cx + 6, cy + 4, cw - 12, chh - 10, { fill: pg.floor ? '#e2b07a' : i % 2 ? '#fff3e3' : PAL.cream, r: 16, shadow: false, border: 'rgba(90,61,49,0.25)' });
        if (pg.floor) { ctx.strokeStyle = '#b57d4a'; ctx.lineWidth = 2; for (let k = 1; k < 5; k++) { ctx.beginPath(); ctx.moveTo(cx + 8, cy + 4 + k * (chh - 10) / 5); ctx.lineTo(cx + cw - 8, cy + 4 + k * (chh - 10) / 5); ctx.stroke(); } }
        const o = Object.assign({ x: cx + cw / 2, y: cy + chh - 30, t: c.o.fixedT ?? (t + i * 0.37), now: game.now(), facing: 1, key: 'g' + this.page + '_' + i }, c.o);
        if (c.o.cycle) o.pose = c.o.cycle[Math.floor(t / 1.6) % c.o.cycle.length];
        if (c.o.lookAt === 'orbit') o.lookAt = { x: cx + cw / 2 + Math.cos(t * 1.3) * 120, y: cy + chh * 0.45 + Math.sin(t * 1.3) * 60 };
        // scale: fixed page scale (true relative sizes) or fit-to-cell
        let s = typeof pg.scale === 'number' ? pg.scale : 1;
        if (pg.scale === 'fitAll') { // one shared scale for the page (keeps relative sizes)
          if (!pg._s) pg._s = Math.min(...pg.cells.map(cc => { const b = dogBounds(cc.dog, { ...cc.o, x: 0, y: 0, t: 0, pose: cc.o.pose || (cc.o.cycle && cc.o.cycle[0]), now: game.now(), scale: 1, blend: false }); return Math.min((cw - 30) / b.w, (chh - 46) / b.h); }), 2);
          s = pg._s;
          // centre each dog's (rest-pose) bounds in its cell, so heads and tails are never cut off
          if (c._cx == null) { const b = dogBounds(c.dog, { ...c.o, x: 0, y: 0, t: 0, pose: c.o.pose || (c.o.cycle && c.o.cycle[0]), now: game.now(), scale: s, blend: false }); c._cx = b.x + b.w / 2; }
          o.x -= c._cx;
        }
        if (pg.scale === 'fit') {
          const b = dogBounds(c.dog, { ...o, scale: 1, blend: false });
          if (o.pose === 'eat' || o.pose === 'drink') { // include the bowl
            const m = dogAnchors(c.dog, { ...o, scale: 1, blend: false }).mouth, bw = BOWL * dogSize(c.dog, game.now()) * 0.92 * 1.15;
            const x0 = Math.min(b.x, m.x - bw), x1 = Math.max(b.x + b.w, m.x + bw); b.x = x0; b.w = x1 - x0;
          }
          s = Math.min((cw - 30) / b.w, (chh - 46) / b.h, pg.zoom || 1.5);
          o.x -= (b.x + b.w / 2 - o.x) * s; // centre the dog's real bounds in the cell
        }
        o.scale = c.o.scale ?? s;
        if (c.anim) c.anim(o, t, cx, cy, cw, chh, c.dog);
        if (o.view !== 'front' && (o.pose === 'jump')) o.y -= 0;
        ctx.save(); ctx.beginPath(); ctx.rect(cx + 6, cy + 4, cw - 12, chh - 10); ctx.clip();
        const bowlAt = (o.pose === 'eat' || o.pose === 'drink') && o.view !== 'front' ? bowl(ctx, o, c.dog, o.pose) : null;
        if (o.lookAt) { ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.arc(o.lookAt.x, o.lookAt.y, 6, 0, 7); ctx.fill(); }
        drawDog(ctx, c.dog, o);
        if (o.petting) { // fingertip marker
          ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.strokeStyle = PAL.coral; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(o.petting.x, o.petting.y, 13, 0, 7); ctx.fill(); ctx.stroke();
        }
        if (bowlAt) bowlFront(ctx, bowlAt);
        if (pg.hit) hitMap(ctx, c.dog, o, cx + 6, cy + 4, cw - 12, chh - 10);
        ctx.restore();
        text(ctx, c.label, cx + cw / 2, cy + chh - 16, { size: 15, color: PAL.cocoa, weight: 800 });
        this._drawn.push(c);
        c.o = Object.assign(c.o, {}); c._o = o;
      });
      if (pg.hit) { this._drawn = pg.cells.map(c => ({ dog: c.dog, o: c._o })); text(ctx, 'last tap: ' + this.lastHit, W / 2, bottom - 4, { size: 16 }); }
    }
    ui.button(ctx, { id: 'gal_prev', x: 16, y: H - 74, w: 110, h: 54, label: 'Prev', onTap: () => this.setPage(this.page - 1), style: 'secondary' });
    ui.button(ctx, { id: 'gal_next', x: W - 126, y: H - 74, w: 110, h: 54, label: 'Next', onTap: () => this.setPage(this.page + 1) });
    text(ctx, this.freeze != null ? 'frozen t=' + this.freeze : 'tap sides / swipe', W / 2, H - 46, { size: 14, color: PAL.cocoa, weight: 700 });
  },
  drawPerf(ctx, t, top, bottom) {
    const dogs = [fake('corgi', 2.5), fake('shiba', 8), fake('lab', 30)];
    const poses = ['run', 'walk', 'run'];
    for (let k = 0; k < 3; k++) {
      const y = top + 140 + k * 220;
      const x = ((t * (poses[k] === 'run' ? 140 : 60) + k * 180) % (W + 300)) - 150;
      drawDog(ctx, dogs[k], { x, y, t, pose: poses[k], facing: 1, now: game.now(), expression: 'excited', tailWag: 1, scale: 1, key: 'perf' + k, dirty: k === 1 ? 0.5 : 0, accessory: k === 2 ? 'bandana_blue' : null });
    }
    // micro-benchmark once a second on a hidden canvas: average CPU cost of one drawDog call
    if (!this._bench || t - this._benchT > 1 || t < this._benchT) {
      this._benchT = t;
      const cv = this._cv || (this._cv = document.createElement('canvas'));
      cv.width = 300; cv.height = 300;
      const c2 = cv.getContext('2d');
      const t0 = performance.now();
      for (let i = 0; i < 60; i++) drawDog(c2, dogs[i % 3], { x: 150, y: 250, t: t + i * 0.1, pose: POSES[i % POSES.length], now: game.now(), blend: false, expression: 'happy', dirty: (i % 4) / 4 });
      this._bench = (performance.now() - t0) / 60;
    }
    const per = this._bench;
    panel(ctx, 20, bottom - 70, W - 40, 60, { r: 14 });
    text(ctx, `fps ${this.fps.toFixed(0)}   drawDog ${per.toFixed(2)} ms/dog`, W / 2, bottom - 40, { size: 20 });
  },
};

// Food / water bowl under the dog's mouth: back wall + contents first, then the dog, then the front wall,
// so the muzzle visibly dips into the bowl.
const BOWL = 36; // bowl half-width in dog-local units
function bowl(ctx, o, dog, pose) {
  const m = dogAnchors(dog, { ...o, blend: false }).mouth;
  const w = BOWL * dogSize(dog, game.now()) * 0.92 * (o.scale || 1);
  const x = m.x + (o.facing === -1 ? -1 : 1) * w * 0.12, y = o.y, h = w * 0.42;
  ctx.fillStyle = 'rgba(59,42,34,0.18)'; ctx.beginPath(); ctx.ellipse(x, y + 1, w * 1.15, w * 0.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.lineJoin = 'round'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
  ctx.fillStyle = '#d9e2e8'; ctx.beginPath(); ctx.ellipse(x, y - h, w, w * 0.28, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); // inside of the bowl
  ctx.fillStyle = pose === 'eat' ? '#c8744a' : '#6cb7e6';
  ctx.beginPath(); ctx.ellipse(x, y - h + w * 0.05, w * 0.84, w * 0.2, 0, 0, Math.PI * 2); ctx.fill();
  if (pose === 'eat') { ctx.fillStyle = '#9c5434'; ctx.beginPath(); for (let i = 0; i < 7; i++) { const a = i * 2.4, rr = (i % 3) * 0.25 + 0.2; ctx.moveTo(x + Math.cos(a) * w * 0.6 * rr + 3, y - h + w * 0.05 + Math.sin(a) * w * 0.12 * rr); ctx.arc(x + Math.cos(a) * w * 0.6 * rr, y - h + w * 0.05 + Math.sin(a) * w * 0.12 * rr, 3, 0, Math.PI * 2); } ctx.fill(); }
  else { ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.ellipse(x - w * 0.3, y - h + w * 0.02, w * 0.25, w * 0.05, 0, 0, Math.PI * 2); ctx.fill(); }
  return { x, y, w, h, pose };
}
function bowlFront(ctx, b) {
  const { x, y, w, h } = b;
  ctx.lineJoin = 'round'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(x, y - h, w, w * 0.28, 0, Math.PI, 0, true); // front half of the rim
  ctx.lineTo(x + w * 0.78, y); ctx.quadraticCurveTo(x, y + w * 0.12, x - w * 0.78, y); ctx.closePath();
  ctx.fillStyle = b.pose === 'eat' ? '#ef8a6a' : '#8fc8ec'; ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(x - w * 0.45, y - h * 0.45, w * 0.12, h * 0.25, 0.2, 0, Math.PI * 2); ctx.fill();
}

function hitMap(ctx, dog, o, x0, y0, w, h) {
  const step = 7;
  for (let y = y0; y < y0 + h; y += step) for (let x = x0; x < x0 + w; x += step) {
    const r = dogHitTest(dog, o, { x, y });
    if (r) { ctx.fillStyle = HIT_COL[r]; ctx.globalAlpha = 0.8; ctx.fillRect(x - 2.5, y - 2.5, 5, 5); }
  }
  ctx.globalAlpha = 1;
  let ly = y0 + 12;
  for (const k of Object.keys(HIT_COL)) { ctx.fillStyle = HIT_COL[k]; ctx.fillRect(x0 + 8, ly - 5, 10, 10); text(ctx, k, x0 + 24, ly, { size: 12, align: 'left', weight: 700 }); ly += 15; }
}
