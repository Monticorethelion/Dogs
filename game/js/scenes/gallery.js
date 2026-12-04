// Dev scene: dog gallery for the renderer piece and critics. ?demo=basic&scene=gallery[&page=N]
// Pages: every breed at every growth stage, front views, every pose, every expression, dirt/accessories,
// hit-test map and a 3-dog performance check. Tap the left/right side (or swipe, or the arrow buttons) to page.
// Scripted control (for screenshots):  g.scenes.gallery.setPage(n)  |  g.scenes.gallery.find('Poses')
//   g.scenes.gallery.freeze = 1.25   (freeze animation time at t=1.25s; null = live)
//   g.scenes.gallery.pageNames()      (list of page titles)
import { game } from '../game.js';
import { ui, PAL, text, panel } from '../ui.js';
import { W, H, MS_PER_DOG_MONTH } from '../config.js';
import { BREEDS, BREED_IDS } from '../data/breeds.js';
import { drawDog, dogBounds, dogHitTest, POSES, EXPRESSIONS } from '../dog/render.js';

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
  pages.push({ title: 'Hit-test map (tap a dog)', cols: 1, rows: 3, scale: 'fit', zoom: 2.2, hit: true, cells: [
    { dog: fake('lab', 30), o: { pose: 'stand', blend: false }, label: 'side stand' },
    { dog: fake('corgi', 3), o: { pose: 'belly', blend: false }, label: 'side belly' },
    { dog: fake('shiba', 8), o: { view: 'front', pose: 'sit', blend: false }, label: 'front sit' },
  ] });
  pages.push({ title: 'Perf: 3 dogs running (fps)', perf: true, cells: [] });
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
    this.pages.push({ title: 'Strip: ' + breed + ' ' + pose, cols: 2, rows: 5, cells, scale: 'fit' });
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
        panel(ctx, cx + 6, cy + 4, cw - 12, chh - 10, { fill: i % 2 ? '#fff3e3' : PAL.cream, r: 16, shadow: false, border: 'rgba(90,61,49,0.25)' });
        const o = Object.assign({ x: cx + cw / 2, y: cy + chh - 30, t: c.o.fixedT ?? (t + i * 0.37), now: game.now(), facing: 1, key: 'g' + this.page + '_' + i }, c.o);
        if (c.o.cycle) o.pose = c.o.cycle[Math.floor(t / 1.6) % c.o.cycle.length];
        if (c.o.lookAt === 'orbit') o.lookAt = { x: cx + cw / 2 + Math.cos(t * 1.3) * 120, y: cy + chh * 0.45 + Math.sin(t * 1.3) * 60 };
        // scale: fixed page scale (true relative sizes) or fit-to-cell
        let s = typeof pg.scale === 'number' ? pg.scale : 1;
        if (pg.scale === 'fitAll') { // one shared scale for the page (keeps relative sizes)
          if (!pg._s) pg._s = Math.min(...pg.cells.map(cc => { const b = dogBounds(cc.dog, { ...cc.o, x: 0, y: 0, t: 0, now: game.now(), scale: 1, blend: false }); return Math.min((cw - 30) / b.w, (chh - 46) / b.h); }), 2);
          s = pg._s;
        }
        if (pg.scale === 'fit') {
          const b = dogBounds(c.dog, { ...o, scale: 1, blend: false });
          s = Math.min((cw - 30) / b.w, (chh - 46) / b.h, pg.zoom || 1.5);
          o.x -= (b.x + b.w / 2 - o.x) * s; // centre the dog's real bounds in the cell
        }
        o.scale = c.o.scale ?? s;
        if (o.view !== 'front' && (o.pose === 'jump')) o.y -= 0;
        ctx.save(); ctx.beginPath(); ctx.rect(cx + 6, cy + 4, cw - 12, chh - 10); ctx.clip();
        if (o.pose === 'eat' || o.pose === 'drink') bowl(ctx, o, c.dog, o.pose);
        if (o.lookAt) { ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.arc(o.lookAt.x, o.lookAt.y, 6, 0, 7); ctx.fill(); }
        drawDog(ctx, c.dog, o);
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

function bowl(ctx, o, dog, pose) {
  const b = dogBounds(dog, { ...o, blend: false });
  const x = o.facing === -1 ? b.x + 6 : b.x + b.w - 6, y = o.y;
  const w = 26 * (o.scale || 1);
  ctx.fillStyle = pose === 'eat' ? '#c8644a' : '#6cb7e6';
  ctx.beginPath(); ctx.ellipse(x, y - w * 0.2, w, w * 0.32, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8eef2'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(x - w * 1.1, y - w * 0.25); ctx.lineTo(x - w * 0.8, y); ctx.lineTo(x + w * 0.8, y); ctx.lineTo(x + w * 1.1, y - w * 0.25); ctx.closePath(); ctx.fill(); ctx.stroke();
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
