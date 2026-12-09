// Scene: intro. New-game welcome at Hazelbrook Rescue: Mari (the foster coordinator) explains fostering,
// asks the player's name, offers 3 foster candidates, and the player names their first foster.
// Skippable at any time (Skip / back button): defaults are filled in and flags.introDone is set.
import { game } from '../game.js';
import { ui, PAL, text, wrapText, panel, roundRect, icon, font } from '../ui.js';
import { W, H, MAX_DOGS_AT_HOME } from '../config.js';
import { ageLabel, stageOf } from '../state.js';
import { BREEDS } from '../data/breeds.js';
import { RESCUE, PLAYER_NAMES, nameSuggestions, BACKSTORIES, pick, fillText } from '../data/names.js';
import { drawCoordinator } from '../foster/people.js';
import { sceneBg, chip, Particles, CONFETTI, drawDogFit, fitScale, fitPlace, moodFace } from '../foster/art.js';
import { makeOffer, dogFromSeed, ensureFoster, ensureDog, addMail, HOUR } from '../foster/logic.js';
import { drawDog, dogHitTest, dogAnchors } from '../dog/render.js';
import { audio } from '../audio.js';
const sfx = (n, o) => { try { audio.play(n, o); } catch (e) { } };

const KEYS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
const MAXLEN = 12;

let S = null; // scene-local state
const inBox = (p, b) => b && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

function steps() {
  const pn = () => S.playerName || 'friend';
  return [
    { type: 'talk', text: `Oh, hello! You must be our new volunteer foster. Welcome to ${RESCUE.name}! I'm Mari, I look after all our dogs.`, wave: true },
    { type: 'talk', text: 'Fostering means a dog comes to live with you for a while. You feed them, play, teach a trick or two, and help them learn to trust people again.' },
    { type: 'talk', text: 'When your foster is happy, settled and ready, families will ask to meet them. You get to choose the perfect forever home.' },
    { type: 'talk', text: 'And if your heart says so, you can adopt them yourself. There is never any rush. Each dog stays as long as you like.' },
    { type: 'talk', text: 'Before we start... what should I call you?' },
    { type: 'name' },
    { type: 'talk', text: () => `Lovely to meet you, ${pn()}! Three dogs are hoping for a foster today. Take your time and say hello to each one.`, wave: true },
    { type: 'pick' },
    { type: 'dogname' },
    { type: 'talk', text: () => `${S.dogName} is going to love it with you, ${pn()}. I'll pop letters in your mailbox. Come and see me in the Foster centre any time!`, wave: true, dog: true },
  ];
}

function makeCandidates() {
  const st = game.state, now = game.now();
  // seeded once and kept in the save, so reloading mid-intro shows the same three dogs
  ensureFoster(st);
  const saved = st.foster.introCands;
  if (Array.isArray(saved) && saved.length === 3 && saved.every(o => o && o.name && o.breed)) {
    for (const o of saved) o.dogId ??= 'd_' + o.id;
    return saved.map(seed => ({ seed, dog: dogFromSeed(seed, now), trust: 0 }));
  }
  const kinds = ['puppy', 'young', 'adult'];
  const out = [], used = new Set();
  for (const k of kinds) {
    let o, tries = 0;
    do { o = makeOffer(st, now, Math.random, k); } while ((used.has(o.breed) || out.some(x => x.name === o.name)) && tries++ < 20);
    used.add(o.breed);
    if (k === 'young') { o.personality.shy = 0.82; o.personality.energy = 0.4; if (!o.tags.includes('Shy')) o.tags.push('Shy'); o.backstory = fillText(pick(BACKSTORIES.shy), o); }
    if (k === 'adult') { o.personality.cuddly = 0.92; o.personality.energy = 0.35; if (!o.tags.includes('Cuddler')) o.tags.push('Cuddler'); }
    o.dogId = 'd_' + o.id;
    out.push(o);
  }
  st.foster.introCands = out;
  try { game.save(); } catch (e) { }
  return out.map(seed => ({ seed, dog: dogFromSeed(seed, now), trust: 0 }));
}

function finish(skipped = false) {
  if (S.finished) return;
  S.finished = true;
  const st = game.state, now = game.now();
  ensureFoster(st);
  st.playerName = (S.playerName || st.playerName || 'Friend').trim();
  const c = S.cands[S.sel] || S.cands[0];
  const dog = c.dog;
  dog.name = S.dogName || dog.name;
  dog.arrivedAt = now; ensureDog(dog, now);
  if (st.dogs.length < MAX_DOGS_AT_HOME && !st.dogs.some(d => d.id === dog.id)) st.dogs.push(dog);
  st.activeDogId = dog.id;
  st.flags.introDone = true;
  delete st.foster.introCands;
  st.foster.nextArrivalAt = now + 10 * HOUR;
  addMail(st, { at: now, kind: 'notice', title: `Welcome to the team, ${st.playerName}!`, dogId: dog.id,
    body: `Thank you for opening your home to ${dog.name}. Feed, water, play and cuddle every day, and teach a trick when you can. Check the readiness list in the Foster centre to see how ${dog.name} is getting on. Love, Mari x` });
  game.save();
  game.go('home', { newDog: dog.id, fromIntro: true });
}

export const intro = {
  enter() {
    S = { step: 0, stepT: 0, t: 0, playerName: game.state.playerName || '', cands: makeCandidates(), sel: 0, dogName: '', typing: false,
      fx: new Particles(), swipeX: null, finished: false, nameSugg: [], cardT: 0, thumbs: [] };
    S.steps = steps();
    this._key = e => this.onKey(e);
    window.addEventListener('keydown', this._key);
    try { audio.music('intro'); } catch (e) { }
  },
  exit() { window.removeEventListener('keydown', this._key); },
  get cur() { return S.steps[S.step]; },

  next() {
    S.step++; S.stepT = 0;
    if (S.step >= S.steps.length) return finish();
    const st = this.cur;
    if (st.type === 'dogname') { const d = S.cands[S.sel].dog; S.dogName = d.name; S.nameSugg = nameSuggestions(d.sex, [d.name], 4); S.typing = false; }
    if (st.type === 'name') S.typing = true;
    sfx('pop');
  },
  textOf(st) { return typeof st.text === 'function' ? st.text() : st.text; },

  update(dt) {
    if (!S) return;
    S.t += dt; S.stepT += dt; S.cardT += dt;
    S.fx.update(dt);
  },

  onKey(e) {
    const st = this.cur; if (!st) return;
    const editing = st.type === 'name' || (st.type === 'dogname' && S.typing);
    if (!editing) { if (e.key === 'Enter' || e.key === ' ') this.onTapTalk(); return; }
    if (e.key === 'Backspace') this.typeKey('<');
    else if (e.key === 'Enter') this.confirmName();
    else if (/^[a-zA-Z \-']$/.test(e.key)) this.typeKey(e.key);
  },
  typeKey(k) {
    const field = this.cur.type === 'name' ? 'playerName' : 'dogName';
    let v = S[field] || '';
    if (k === '<') v = v.slice(0, -1);
    else if (v.length < MAXLEN) v = v.length ? v + k.toLowerCase() : k.toUpperCase();
    S[field] = v;
    sfx('tap');
  },
  confirmName() {
    if (this.cur.type === 'name') { if (!S.playerName.trim()) return; this.next(); }
    else if (this.cur.type === 'dogname') { if (!S.dogName.trim()) return; S.typing = false; this.next(); }
  },

  onTapTalk() {
    const st = this.cur;
    if (!st || st.type !== 'talk') return;
    const full = this.textOf(st).length;
    if (S.stepT * 42 < full) S.stepT = full / 42 + 0.01; else this.next();
  },
  // Pick screen: the candidate is pettable. Down on the dog = tap/pet; elsewhere = swipe between dogs.
  onDown(p) {
    S.swipeX = p.x; S.swipeY = p.y; S.ptr = { x: p.x, y: p.y, at: S.t }; S.petDist = 0; S.onDog = false;
    if (this.cur && this.cur.type === 'pick' && S.dogOpts) {
      const c = S.cands[S.sel];
      if (dogHitTest(c.dog, S.dogOpts, p) || inBox(p, S.dogBox)) { S.onDog = true; S.swipeX = null; }
    }
  },
  onMove(p) {
    if (!S.ptr) return;
    const dx = p.x - S.ptr.x, dy = p.y - S.ptr.y;
    S.ptr = { x: p.x, y: p.y, at: S.t };
    if (S.onDog && this.cur.type === 'pick') {
      S.petDist += Math.hypot(dx, dy);
      if (S.petDist > 70) { S.petDist = 0; this.petCand(p); }
    }
  },
  onUp(p) {
    const st = this.cur; if (!st) return;
    if (st.type === 'talk') return this.onTapTalk();
    if (st.type === 'pick') {
      if (S.onDog && !S.petted) this.tapCand(p);
      else if (S.swipeX != null) {
        const dx = p.x - S.swipeX;
        if (Math.abs(dx) > 60) this.select((S.sel + (dx < 0 ? 1 : 2)) % 3);
        else S.thumbs.forEach((r, i) => { if (r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y - 8 && p.y <= r.y + r.h) this.select(i); });
      }
    }
    S.swipeX = null; S.onDog = false; S.petted = false; S.ptr = { ...p, at: S.t, up: true };
  },
  // A tap: happy dogs hop, bark and wag; shy dogs flinch the first times, then warm up to you.
  tapCand(p) {
    const c = S.cands[S.sel], d = c.dog, shy = d.personality.shy > 0.6;
    const small = Math.min(1, Math.max(0, (d.breed === 'lab' || d.breed === 'husky' || d.breed === 'collie') ? 0.7 : 0.35));
    if (shy && c.trust < 3) {
      c.trust++;
      S.react = { kind: c.trust < 3 ? 'flinch' : 'warm', t0: S.t };
      if (c.trust < 3) { sfx('whine', { size: small }); S.fx.burst(p.x, p.y, 3, 'sparkle', { size: 14, speed: 90 }); }
      else { sfx('bark', { size: small, variant: 'yip' }); S.fx.burst(p.x, p.y - 20, 8, 'heart', { size: 20 }); }
      return;
    }
    c.trust++;
    const kinds = ['hop', 'bark', 'wag'];
    const kind = kinds[(c.taps = (c.taps || 0) + 1) % 3];
    S.react = { kind, t0: S.t };
    if (kind === 'bark') sfx('bark', { size: small, variant: d.kind === 'puppy' ? 'yip' : 'arf' });
    else if (kind === 'hop') sfx('hop');
    else sfx('heart');
    S.fx.burst(p.x, p.y - 10, kind === 'wag' ? 10 : 6, 'heart', { size: 22 });
  },
  petCand(p) {
    const c = S.cands[S.sel], d = c.dog;
    S.petted = true; S.petT = S.t;
    if (d.personality.shy > 0.6 && c.trust < 3) { c.trust += 0.5; if (c.trust >= 3) S.react = { kind: 'warm', t0: S.t }; else return; }
    S.fx.burst(p.x, p.y - 10, 2, 'heart', { size: 18, speed: 120 });
    if (Math.random() < 0.25) sfx('heart', { vol: 0.5 });
  },
  onBack() { finish(true); return true; },
  select(i) {
    if (i === S.sel) return;
    S.sel = i; S.cardT = 0; S.react = null;
    sfx(S.cands[i].dog.kind === 'puppy' ? 'yip' : 'bark');
  },

  // ---------------- drawing ----------------
  draw(ctx) {
    if (!S) return;
    const st = this.cur || S.steps[S.steps.length - 1];
    this.drawRoom(ctx);
    if (st.type === 'talk') this.drawTalk(ctx, st);
    else if (st.type === 'name') this.drawNameEntry(ctx, 'What should Mari call you?', 'playerName', PLAYER_NAMES.slice(0, 4));
    else if (st.type === 'pick') this.drawPick(ctx);
    else if (st.type === 'dogname') this.drawDogName(ctx);
    S.fx.draw(ctx);
    ui.button(ctx, { id: 'intro_skip', x: W - 104, y: 18, w: 88, h: 44, label: 'Skip', style: 'ghost', size: 18, onTap: () => finish(true) });
    // fade in
    const a = 1 - Math.min(1, S.stepT * 4);
    if (a > 0 && S.step === 0) { ctx.fillStyle = `rgba(251,232,211,${a})`; ctx.fillRect(0, 0, W, H); }
  },

  drawRoom(ctx) {
    const t = S.t, floorY = H * 0.6;
    const g = ctx.createLinearGradient(0, 0, 0, floorY); g.addColorStop(0, '#fde9cf'); g.addColorStop(1, '#f6d3ad');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, floorY);
    // wallpaper dots
    ctx.fillStyle = 'rgba(239,138,106,0.12)';
    for (let y = 30; y < floorY - 20; y += 44) for (let x = (y / 44 % 2) * 22 + 10; x < W; x += 44) { ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill(); }
    // window
    const wx = 34, wy = 120, ww = 150, wh = 150;
    ctx.save(); ctx.beginPath(); roundRect(ctx, wx, wy, ww, wh, 14); ctx.clip(); sceneBg(ctx, 'park', wx, wy, ww, wh * 1.3, t); ctx.restore();
    ctx.lineWidth = 6; ctx.strokeStyle = '#fff6ea'; roundRect(ctx, wx, wy, ww, wh, 14); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2, wy + wh); ctx.moveTo(wx, wy + wh / 2); ctx.lineTo(wx + ww, wy + wh / 2); ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, wx - 3, wy - 3, ww + 6, wh + 6, 16); ctx.stroke();
    // notice board with polaroids
    const bx = W - 200, by = 110;
    ctx.fillStyle = '#c99a6b'; roundRect(ctx, bx, by, 170, 130, 10); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.stroke();
    ctx.fillStyle = '#e8c49a'; roundRect(ctx, bx + 8, by + 8, 154, 114, 6); ctx.fill();
    [[bx + 45, by + 55, -0.12, PAL.sky], [bx + 120, by + 60, 0.1, PAL.rose], [bx + 85, by + 95, 0.04, PAL.mint]].forEach(([x, y, a, c]) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = '#fff'; ctx.fillRect(-26, -26, 52, 56); ctx.fillStyle = c; ctx.fillRect(-21, -21, 42, 36);
      icon(ctx, 'paw', 0, -3, 22, 'rgba(90,61,49,0.6)'); ctx.restore(); });
    // sign
    panel(ctx, W / 2 - 150, 30, 300, 54, { fill: PAL.sage, r: 27 });
    icon(ctx, 'heart', W / 2 - 118, 57, 24, PAL.white);
    text(ctx, RESCUE.name, W / 2 + 12, 58, { size: 24, color: PAL.white, stroke: { color: PAL.cocoa, width: 4 } });
    // bunting
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 96); ctx.quadraticCurveTo(W / 2, 118, W, 96); ctx.stroke();
    for (let i = 0; i < 11; i++) {
      const x = 20 + i * 50, y = 96 + Math.sin((x / W) * Math.PI) * 11;
      ctx.fillStyle = [PAL.coral, PAL.butter, PAL.sky, PAL.sage][i % 4];
      ctx.beginPath(); ctx.moveTo(x - 13, y); ctx.lineTo(x + 13, y); ctx.lineTo(x, y + 24 + Math.sin(t * 2 + i) * 2); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    // floor
    ctx.fillStyle = '#d6a878'; ctx.fillRect(0, floorY, W, H - floorY);
    ctx.strokeStyle = 'rgba(90,61,49,0.18)'; ctx.lineWidth = 2;
    for (let y = floorY + 26; y < H; y += 34) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.fillStyle = '#c8956a'; ctx.fillRect(0, floorY, W, 10);
    // reception desk (behind Mari)
    ctx.fillStyle = '#b97f52'; roundRect(ctx, 30, floorY - 70, W - 60, 90, 12); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#d49a69'; roundRect(ctx, 22, floorY - 82, W - 44, 22, 8); ctx.fill(); ctx.stroke();
    // plant
    ctx.fillStyle = '#c8644a'; roundRect(ctx, W - 86, floorY - 128, 50, 48, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#6aa863';
    for (let i = 0; i < 5; i++) { ctx.save(); ctx.translate(W - 61, floorY - 126); ctx.rotate(-1.2 + i * 0.6 + Math.sin(t + i) * 0.05); ctx.beginPath(); ctx.ellipse(0, -28, 10, 28, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore(); }
  },

  drawMari(ctx, y, s, talking, wave) {
    drawCoordinator(ctx, W / 2, y, s, S.t, { talking, wave, bounce: Math.max(0, 6 - S.stepT * 30) });
  },

  drawTalk(ctx, st) {
    const txt = this.textOf(st);
    const shown = Math.min(txt.length, Math.floor(S.stepT * 42));
    const talking = shown < txt.length;
    const floorY = H * 0.6;
    this.drawMari(ctx, floorY - 60, 1.05, talking, st.wave && S.stepT < 2.5);
    if (st.dog) {
      const c = S.cands[S.sel];
      const sc = fitScale(c.dog, game.now(), 220, 190, 'sit');
      drawDog(ctx, c.dog, { x: W / 2 + 150, y: floorY + 120, scale: sc, now: game.now(), pose: 'sit', t: S.t, expression: 'happy', tailWag: 1, facing: -1 });
      if (S.stepT < 0.1 && !S.burst) { S.burst = true; S.fx.burst(W / 2 + 150, floorY + 20, 10, 'heart', { size: 22 }); }
    }
    // speech bubble
    const bx = 24, by = floorY + (st.dog ? 170 : 40), bw = W - 48;
    const bh = Math.min(260, H - by - 40);
    panel(ctx, bx, by, bw, bh, { fill: PAL.white, r: 26 });
    ctx.fillStyle = PAL.white; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(W / 2 - 20, by + 2); ctx.lineTo(W / 2, by - 26); ctx.lineTo(W / 2 + 20, by + 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(W / 2 - 20, by); ctx.lineTo(W / 2, by - 26); ctx.lineTo(W / 2 + 20, by); ctx.stroke();
    ctx.fillStyle = PAL.white; ctx.fillRect(W / 2 - 18, by + 1, 36, 5);
    chip(ctx, 'Mari', bx + 22, by - 14, { color: PAL.butter, size: 17, h: 30, ic: 'heart' });
    wrapText(ctx, txt.slice(0, shown), bx + 28, by + 32, bw - 56, { size: 24, lineH: 1.38 });
    // progress dots + continue hint
    const talks = S.steps.filter(s => s.type === 'talk').length;
    const ti = S.steps.slice(0, S.step + 1).filter(s => s.type === 'talk').length - 1;
    for (let i = 0; i < talks; i++) { ctx.fillStyle = i <= ti ? PAL.coral : 'rgba(90,61,49,0.2)'; ctx.beginPath(); ctx.arc(bx + 32 + i * 18, by + bh - 26, 5, 0, 7); ctx.fill(); }
    if (!talking) {
      const bob = Math.sin(S.t * 5) * 4;
      text(ctx, 'Tap to continue', bx + bw - 30, by + bh - 26 + bob * 0.3, { size: 17, color: PAL.terracotta, align: 'right' });
      icon(ctx, 'paw', bx + bw - 18, by + bh - 26 + bob, 18, PAL.coral);
    }
  },

  drawKeyboard(ctx, y0, field) {
    const kw = 44, kh = 54, gap = 5;
    KEYS.forEach((row, r) => {
      const rw = row.length * (kw + gap) - gap + (r === 2 ? kw * 1.6 + gap : 0);
      let x = (W - rw) / 2;
      for (const k of row) {
        ui.button(ctx, { id: 'key_' + k, x, y: y0 + r * (kh + 8), w: kw, h: kh, label: k, style: 'secondary', size: 22, onTap: () => this.typeKey(k) });
        x += kw + gap;
      }
      if (r === 2) ui.button(ctx, { id: 'key_back', x, y: y0 + r * (kh + 8), w: kw * 1.6, h: kh, icon: 'back', style: 'secondary', color: PAL.peach, onTap: () => this.typeKey('<') });
    });
    return y0 + 3 * (kh + 8);
  },

  drawNameField(ctx, y, value, placeholder) {
    panel(ctx, 50, y, W - 100, 70, { fill: PAL.white, r: 20 });
    const caret = Math.floor(S.t * 2) % 2 === 0;
    if (value) text(ctx, value + (caret ? '|' : ' '), W / 2, y + 37, { size: 34, color: PAL.ink });
    else text(ctx, placeholder + (caret ? '|' : ''), W / 2, y + 37, { size: 26, color: 'rgba(90,61,49,0.4)' });
  },

  drawNameEntry(ctx, prompt, field, sugg) {
    const floorY = H * 0.6;
    if (field === 'playerName') { ctx.fillStyle = 'rgba(251,232,211,0.55)'; ctx.fillRect(0, 0, W, H); }
    // little Mari peeking
    const top = Math.max(320, H - 620);
    if (field === 'playerName') {
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, top + 10); ctx.clip();
      const ms = Math.min(1.1, (top - 40) / 300);
      drawCoordinator(ctx, W / 2, top + 14, ms, S.t, { talking: false, wave: S.stepT < 2 });
      ctx.restore();
    }
    panel(ctx, 24, top, W - 48, H - top - 24, { fill: PAL.cream, r: 26 });
    text(ctx, prompt, W / 2, top + 40, { size: 26, color: PAL.terracotta });
    this.drawNameField(ctx, top + 72, S[field], 'Type your name');
    let x = 40; const cy = top + 162;
    text(ctx, 'or pick one:', W / 2, cy - 4, { size: 16, color: PAL.cocoa });
    const bw = (W - 80 - 3 * 10) / 4;
    sugg.forEach((nm, i) => ui.button(ctx, { id: 'pname_' + nm, x: 40 + i * (bw + 10), y: cy + 12, w: bw, h: 48, label: nm, style: 'secondary', color: S[field] === nm ? PAL.butter : PAL.mint, size: 20, onTap: () => { S[field] = nm; sfx('pop'); } }));
    const ky = this.drawKeyboard(ctx, cy + 84, field);
    ui.button(ctx, { id: 'name_ok', x: W / 2 - 120, y: Math.min(ky + 18, H - 110), w: 240, h: 68, label: "That's me!", disabled: !S[field].trim(), onTap: () => this.confirmName() });
  },

  drawPick(ctx) {
    const now = game.now(), t = S.t;
    ctx.fillStyle = 'rgba(251,232,211,0.75)'; ctx.fillRect(0, 0, W, H);
    text(ctx, 'Who will you foster?', W / 2, 108, { size: 34, color: PAL.terracotta, stroke: { color: PAL.white, width: 7 } });
    text(ctx, 'Tap a friend to meet them', W / 2, 146, { size: 18, color: PAL.cocoa });
    // thumbnails: same kennel backdrop, whole dog visible
    const tw = 150, th = 120, ty = 166;
    S.cands.forEach((c, i) => {
      const x = W / 2 + (i - 1) * (tw + 14) - tw / 2, sel = i === S.sel;
      const lift = sel ? -6 : 0;
      panel(ctx, x, ty + lift, tw, th, { fill: sel ? PAL.butter : PAL.cream, r: 18 });
      ctx.save(); ctx.beginPath(); roundRect(ctx, x + 6, ty + lift + 6, tw - 12, th - 38, 12); ctx.clip();
      sceneBg(ctx, 'kennel', x + 6, ty + lift + 6, tw - 12, th - 38, t);
      const shy = c.dog.personality.shy > 0.6 && c.trust < 3;
      drawDogFit(ctx, c.dog, x + 10, ty + lift + 10, tw - 20, th - 46, { now, pose: shy ? 'lie' : 'sit', t: t + i, tailWag: shy ? 0.1 : sel ? 1 : 0.5,
        expression: shy ? 'neutral' : sel ? 'excited' : 'happy', facing: i === 2 ? -1 : 1, key: 'thumb' + i, fill: 0.95 });
      ctx.restore();
      text(ctx, c.dog.name, x + tw / 2, ty + lift + th - 17, { size: 19 });
      S.thumbs[i] = { x, y: ty, w: tw, h: th };
    });
    // big card: the dog fills the photo and reacts to your finger
    const c = S.cands[S.sel], d = c.dog, sd = c.seed;
    const cy = ty + th + 18, ch = H - cy - 118;
    const pop = Math.min(1, S.cardT * 5);
    ctx.save(); ctx.globalAlpha = 0.4 + 0.6 * pop; ctx.translate(0, (1 - pop) * 20);
    panel(ctx, 22, cy, W - 44, ch, { fill: PAL.cream, r: 26 });
    const ph = Math.max(280, ch - 286), px = 34, py = cy + 12, pw = W - 68;
    S.dogBox = { x: px, y: py, w: pw, h: ph };
    ctx.save(); ctx.beginPath(); roundRect(ctx, px, py, pw, ph, 18); ctx.clip();
    sceneBg(ctx, 'kennel', px, py, pw, ph, t);
    const shy = d.personality.shy > 0.6, trust = c.trust;
    const facing = S.sel === 2 ? -1 : 1;
    const base = fitPlace(d, now, px + 30, py + 44, pw - 60, ph - 56, { pose: 'sit', facing, fill: 0.96 });
    const R = S.react, rt = R ? S.t - R.t0 : 99;
    const petting = S.petT != null && S.t - S.petT < 0.45;
    let pose = 'sit', exp = shy ? (trust < 1 ? 'neutral' : trust < 3 ? 'curious' : 'happy') : 'happy', wag = shy ? Math.min(1, 0.1 + trust * 0.3) : 0.9, dx = 0, dy = 0, bubble = null;
    if (shy && trust < 1 && !R) pose = 'lie';
    if (S.cardT < 0.6 && !shy) { pose = 'jump'; dy = -Math.sin(S.cardT / 0.6 * Math.PI) * 26; exp = 'excited'; }
    if (R && rt < 0.9) {
      if (R.kind === 'hop') { const u = Math.min(1, rt / 0.55); pose = u < 1 ? 'jump' : 'sit'; dy = -Math.sin(u * Math.PI) * 60; exp = 'excited'; wag = 1; }
      else if (R.kind === 'bark') { exp = 'excited'; wag = 1; bubble = rt < 0.7 ? (d.kind === 'puppy' ? 'Yip!' : 'Woof!') : null; }
      else if (R.kind === 'wag') { pose = 'beg'; exp = 'blissful'; wag = 1; }
      else if (R.kind === 'flinch') { pose = 'lie'; exp = 'neutral'; wag = 0; dx = -facing * 18 * Math.sin(Math.min(1, rt / 0.3) * Math.PI / 2); bubble = '...'; }
      else if (R.kind === 'warm') { exp = 'happy'; wag = 0.8; bubble = rt < 0.8 ? '♥' : null; }
    }
    if (petting && !(shy && trust < 3)) { exp = 'blissful'; wag = 1; }
    const ptr = S.ptr && (S.t - S.ptr.at < 1.6) && inBox(S.ptr, S.dogBox) ? { x: S.ptr.x, y: S.ptr.y } : null;
    const lookAt = ptr && !(shy && trust < 1) ? ptr : (shy && trust < 2 ? { x: base.x - facing * 200, y: base.y + 40 } : null);
    S.dogOpts = { x: base.x + dx, y: base.y + dy, scale: base.scale, now, pose, t, expression: exp, tailWag: wag, facing, lookAt, key: 'pick' };
    drawDog(ctx, d, S.dogOpts);
    if (bubble) {
      const hd = dogAnchors(d, S.dogOpts).head;
      const bx = Math.max(px + 56, Math.min(px + pw - 56, hd.x + facing * 30)), by = Math.max(py + 70, hd.y - base.scale * 40);
      panel(ctx, bx - 46, by - 22, 92, 44, { fill: PAL.white, r: 22, shadow: false });
      text(ctx, bubble, bx, by + 1, { size: 22, color: bubble === '♥' ? PAL.coral : PAL.ink });
    }
    const hint = shy && trust < 3 ? `${d.name} is shy. Tap gently, again and again...` : `Tap or stroke ${d.name} to say hello!`;
    chip(ctx, hint, W / 2, py + 10, { align: 'center', color: 'rgba(255,255,255,0.88)', size: 15, h: 28, ic: 'paw' });
    ctx.restore();
    ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, px, py, pw, ph, 18); ctx.stroke();
    let y = py + ph + 34;
    text(ctx, d.name, 44, y, { size: 32, align: 'left', color: PAL.ink });
    ctx.font = font(32); const nw = ctx.measureText(d.name).width;
    icon(ctx, 'heart', 44 + nw + 20, y, 22, d.sex === 'girl' ? PAL.rose : PAL.sky);
    let tx = 44 + nw + 44;
    for (const tg of sd.tags.slice(0, 3)) { ctx.font = font(14); if (tx + ctx.measureText(tg).width + 24 > W - 36) break; tx += chip(ctx, tg, tx, y - 13, { color: { Puppy: PAL.butter, Shy: PAL.lilac, Senior: '#e6d3c0', Cuddler: PAL.rose, Bouncy: PAL.sky }[tg] || PAL.mint, size: 14, h: 26 }) + 6; }
    text(ctx, `${(BREEDS[d.breed] || BREEDS.mutt).name} · ${d.sex === 'girl' ? 'Girl' : 'Boy'} · ${ageLabel(d, now)} · ${stageOf(d, now).label}`, 44, y + 32, { size: 17, align: 'left', color: PAL.cocoa, maxWidth: W - 90 });
    y += 58;
    const traits = [['Energy', d.personality.energy, 'bolt'], ['Cuddles', d.personality.cuddly, 'heart'], ['Smarts', d.personality.smart, 'star'], ['Shyness', d.personality.shy, 'drop']];
    const mw = (W - 100) / 2;
    traits.forEach(([lb, v, ic], i) => {
      const mx = 44 + (i % 2) * (mw + 12), my = y + Math.floor(i / 2) * 30;
      icon(ctx, ic, mx + 10, my + 10, 18);
      text(ctx, lb, mx + 24, my + 11, { size: 15, align: 'left', color: PAL.cocoa });
      for (let k = 0; k < 5; k++) { ctx.fillStyle = k < Math.round(v * 5) ? PAL.coral : 'rgba(90,61,49,0.15)'; ctx.beginPath(); ctx.arc(mx + 112 + k * 18, my + 11, 6.5, 0, 7); ctx.fill(); }
    });
    y += 66;
    const room = cy + ch - y - 8;
    if (room > 30) {
      ctx.save(); ctx.beginPath(); ctx.rect(30, y - 4, W - 60, room); ctx.clip();
      wrapText(ctx, '"' + d.backstory + '"', 44, y, W - 88, { size: 17, color: PAL.ink, weight: 700, lineH: 1.3 });
      ctx.restore();
    }
    ctx.restore();
    // arrows + choose
    ui.button(ctx, { id: 'cand_prev', x: 20, y: H - 96, w: 84, h: 70, label: 'Prev', size: 18, style: 'secondary', onTap: () => this.select((S.sel + 2) % 3) });
    ui.button(ctx, { id: 'cand_next', x: W - 104, y: H - 96, w: 84, h: 70, label: 'Next', size: 18, style: 'secondary', onTap: () => this.select((S.sel + 1) % 3) });
    ui.button(ctx, { id: 'cand_choose', x: 114, y: H - 98, w: W - 228, h: 74, icon: 'heart', label: `Foster ${d.name}`, onTap: () => { S.fx.burst(W / 2, py + ph / 2, 14, 'heart'); sfx('success'); this.next(); } });
  },

  drawDogName(ctx) {
    const now = game.now(), t = S.t;
    const c = S.cands[S.sel], d = c.dog;
    ctx.fillStyle = 'rgba(251,232,211,0.75)'; ctx.fillRect(0, 0, W, H);
    if (S.typing) {
      const top = Math.max(320, H - 620);
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, top); ctx.clip();
      const sc = fitScale(d, now, 300, top - 110, 'sit');
      drawDog(ctx, d, { x: W / 2, y: top - 8, scale: sc, now, pose: 'sit', t, expression: 'curious', tailWag: 0.8, view: 'front' });
      ctx.restore();
      return this.drawNameEntry(ctx, `A new name for your foster`, 'dogName', S.nameSugg);
    }
    // a calm, opaque backdrop (the reception room behind is busy)
    const bgG = ctx.createLinearGradient(0, 0, 0, H); bgG.addColorStop(0, '#fde9cf'); bgG.addColorStop(1, '#f6d3ad');
    ctx.fillStyle = bgG; ctx.fillRect(0, 0, W, H);
    for (let yy = 30; yy < H; yy += 58) for (let xx = (Math.floor(yy / 58) % 2) * 29 + 16; xx < W; xx += 58) icon(ctx, 'paw', xx, yy, 16, 'rgba(200,100,74,0.10)');
    text(ctx, 'A name for your foster', W / 2, 92, { size: 32, color: PAL.terracotta, stroke: { color: PAL.white, width: 7 } });
    const below = 368, tipH = 118;
    const room = H - 124 - below;
    const showTip = room - tipH >= 320;
    const py = 124, ph = Math.max(280, Math.min(560, showTip ? room - tipH - 12 : room));
    ctx.save(); ctx.beginPath(); roundRect(ctx, 30, py, W - 60, ph, 24); ctx.clip();
    sceneBg(ctx, 'sofa', 30, py, W - 60, ph, t);
    const sc = fitScale(d, now, W - 200, ph * 0.6, 'sit', { view: 'front' });
    drawDog(ctx, d, { x: W / 2, y: py + ph - 18, scale: Math.min(sc, 3), now, pose: 'sit', t, expression: 'happy', tailWag: 0.9, view: 'front', lookAt: { x: W / 2, y: py + ph + 80 } });
    ctx.restore();
    ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, 30, py, W - 60, ph, 24); ctx.stroke();
    // name tag
    const ny = py + ph + 26;
    ctx.save(); ctx.translate(W / 2, ny + 42); ctx.rotate(Math.sin(t * 2) * 0.03);
    ctx.fillStyle = PAL.butter; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-170, -36); ctx.lineTo(150, -36); ctx.lineTo(182, 0); ctx.lineTo(150, 36); ctx.lineTo(-170, 36); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PAL.white; ctx.beginPath(); ctx.arc(155, 0, 8, 0, 7); ctx.fill(); ctx.stroke();
    text(ctx, S.dogName, -8, 2, { size: 40, color: PAL.ink });
    ctx.restore();
    let y = ny + 104;
    text(ctx, `Shelter name: ${d.name}. Keep it, or choose a new one:`, W / 2, y, { size: 17, color: PAL.cocoa, maxWidth: W - 60 });
    y += 22;
    const opts = [d.name, ...S.nameSugg];
    const bw = (W - 60 - 2 * 10) / 3;
    opts.slice(0, 5).forEach((nm, i) => {
      const r = Math.floor(i / 3), cI = i % 3;
      ui.button(ctx, { id: 'dname_' + nm, x: 30 + cI * (bw + 10), y: y + r * 60, w: bw, h: 50, label: i === 0 ? `Keep ${nm}` : nm, size: 19, style: 'secondary', color: S.dogName === nm ? PAL.butter : (i === 0 ? PAL.sky : PAL.mint),
        onTap: () => { S.dogName = nm; sfx('pop'); } });
    });
    ui.button(ctx, { id: 'dname_type', x: 30 + 2 * (bw + 10), y: y + 60, w: bw, h: 50, label: 'Type...', size: 19, style: 'secondary', color: PAL.peach, onTap: () => { S.typing = true; S.dogName = ''; } });
    ui.button(ctx, { id: 'dname_ok', x: W / 2 - 140, y: Math.min(y + 136, H - 100), w: 280, h: 72, icon: 'heart', label: `Hello, ${S.dogName}!`, disabled: !S.dogName.trim(),
      onTap: () => { S.fx.burst(W / 2, py + ph / 2, 16, 'heart'); S.fx.burst(W / 2, py + ph / 2, 30, 'confetti', { colors: CONFETTI, speed: 380 }); sfx('success'); this.confirmName(); } });
    // Mari's tip fills the space at the bottom on taller phones
    if (showTip) {
      const ty = H - tipH - 18;
      panel(ctx, 22, ty, W - 44, tipH, { fill: '#eaf5ec', r: 22 });
      ctx.save(); ctx.beginPath(); roundRect(ctx, 26, ty + 4, 112, tipH - 8, 18); ctx.clip();
      drawCoordinator(ctx, 82, ty + tipH + 40, 0.46, t, { talking: Math.sin(t * 0.7) > 0.3 });
      ctx.restore();
      text(ctx, 'Tip from Mari', 150, ty + 28, { size: 17, align: 'left', color: '#3f8f5f' });
      wrapText(ctx, `Say "${S.dogName || d.name}" softly with a treat. Dogs learn their new name in a day or two!`, 150, ty + 46, W - 196, { size: 15, lineH: 1.3 });
    }
  },
};
