// Scene: intro. New-game welcome at Hazelbrook Rescue: Mari (the foster coordinator) explains fostering,
// asks the player's name, offers 3 foster candidates, and the player names their first foster.
// The place, Mari and the dogs are 3D (intro3d/reception3d.js); this file owns the story, words, taps and buttons.
// Skippable at any time (Skip): defaults are filled in and flags.introDone is set. Back goes to the page before.
// Replayed from Settings (enter({ replay: true })): only Mari's welcome is told again, and nothing is written to the save.
import { game } from '../game.js';
import { ui, PAL, text, wrapText, measureWrap, panel, roundRect, icon, font } from '../ui.js';
import { W, H, MAX_DOGS_AT_HOME } from '../config.js';
import { ageLabel, stageOf } from '../state.js';
import { BREEDS } from '../data/breeds.js';
import { RESCUE, PLAYER_NAMES, nameSuggestions, BACKSTORIES, pick, fillText } from '../data/names.js';
import { chip, Particles, CONFETTI } from '../foster/art.js';
import { gfx } from '../gfx/gfx.js';
import { createReception } from '../intro3d/reception3d.js';
import { makeOffer, dogFromSeed, ensureFoster, ensureDog, addMail, HOUR } from '../foster/logic.js';
import { audio } from '../audio.js';
const sfx = (n, o) => { try { audio.play(n, o); } catch (e) { } };

const KEYS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
const MAXLEN = 12;

let S = null; // scene-local state
let stage = null; // the 3D reception and kennels
const PICK_INTRO = 2.6; // s the camera glides past all three kennels before the first dog comes close
const ease = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
const cardTop = () => H - 344, nameTop = () => Math.max(320, H - 620); // where the pages' panels begin

function steps() {
  const pn = () => S.playerName || 'friend';
  const pages = [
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
  return S.replay ? pages.slice(0, 4) : pages; // a replay stops before the questions: they would change the save
}

function makeCandidates(replay) {
  const st = replay ? JSON.parse(JSON.stringify(game.state)) : game.state, now = game.now(); // (a replay only borrows a copy)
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
  if (!replay) try { game.save(); } catch (e) { }
  return out.map(seed => ({ seed, dog: dogFromSeed(seed, now), trust: 0 }));
}

function finish(skipped = false) {
  if (S.finished) return;
  S.finished = true;
  if (S.replay) return game.go('home');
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
  enter(params = {}) {
    const replay = !!(params.replay && game.state.flags && game.state.flags.introDone);
    S = { replay, step: 0, stepT: 0, t: 0, playerName: game.state.playerName || '', cands: makeCandidates(replay), sel: 0, dogName: '', typing: false,
      fx: new Particles(), swipeX: null, finished: false, nameSugg: [], cardT: 0, thumbs: [] };
    S.steps = steps(); S.cover = 1; ui.announce(this.textOf(this.cur));
    stage = createReception({ now: () => game.now(), dogs: S.cands.map(c => c.dog) }); gfx.use(stage); this.direct(0);
    this._key = e => this.onKey(e);
    window.addEventListener('keydown', this._key);
    try { audio.music('intro'); } catch (e) { }
  },
  exit() { window.removeEventListener('keydown', this._key); if (stage) { stage.dispose(); stage = null; } },
  get stage() { return stage; },
  get cur() { return S.steps[S.step]; },

  next() {
    if (this.cur.type === 'name' && !S.replay && S.playerName) { game.state.playerName = S.playerName.trim(); game.save(); } // (kept if the intro is interrupted)
    S.step++; S.stepT = 0;
    if (S.step >= S.steps.length) return finish();
    const st = this.cur;
    if (st.type === 'dogname') { const d = S.cands[S.sel].dog; S.dogName = d.name; S.nameSugg = nameSuggestions(d.sex, [d.name], 4); S.typing = false; }
    if (st.type === 'name') S.typing = true;
    if (st.type === 'talk') ui.announce(this.textOf(st));
    else if (st.type === 'pick') this.announceCand('Who will you foster? ');
    else ui.announce(st.type === 'name' ? 'What should Mari call you?' : 'A name for your foster');
    sfx('pop');
  },
  announceCand(lead = '') { const c = S.cands[S.sel]; ui.announce(`${lead}${c.dog.name}, ${BREEDS[c.dog.breed]?.name || 'dog'}, ${stageOf(c.dog, game.now()).label}. ${c.seed.backstory || ''}`); },
  textOf(st) { return typeof st.text === 'function' ? st.text() : st.text; },

  update(dt) {
    if (!S) return;
    S.t += dt; S.stepT += dt; S.cardT += dt;
    S.fx.update(dt); S.cover = Math.max(0, S.cover - dt * 3.2);
    this.direct(dt);
  },
  // Tells the 3D stage what this step of the story shows and how everybody behaves.
  direct() {
    const st = this.cur; if (!st || !stage) return;
    const pickAll = st.type === 'pick' && S.stepT < PICK_INTRO, typing = st.type === 'dogname' && S.typing, talk = st.type === 'talk';
    const mode = talk ? (st.dog ? 'desk+dog' : 'desk') : st.type === 'name' ? 'name' : pickAll ? 'all' : st.type === 'pick' ? 'pick' : 'close';
    const rows = talk ? [96, this.bubbleY(st) - (st.dog ? 44 : 26)] : st.type === 'name' ? [40, nameTop() + 6] : pickAll ? [130, H - 150] : st.type === 'pick' ? [214, cardTop() - 22] : typing ? [120, nameTop() - 6] : [120, this.nameCardY() - 8];
    const key = [mode, S.sel, ...rows].join(); if (key !== S.viewKey) { const kennel = m => !m.startsWith('desk') && m !== 'name'; if (S.viewKey && kennel(mode) !== kennel(stage.mode)) S.cover = 1; S.viewKey = key; stage.view(mode, { top: rows[0], bottom: rows[1], sel: S.sel }); }
    const saying = talk && S.stepT * 42 < this.textOf(st).length; stage.mari.setTalk(saying);
    stage.mari.setMood((talk && st.wave && S.stepT < 2.4) || (st.type === 'name' && S.stepT < 1.6) ? 'wave' : 'idle');
    const petting = S.petT != null && S.t - S.petT < 0.45, R = S.react, rt = R ? S.t - R.t0 : 99;
    S.cands.forEach((c, i) => {
      stage.sign(i, i === S.sel && st.type === 'dogname' ? S.dogName : c.dog.name);
      const d = c.dog, shy = d.personality.shy > 0.6, sel = i === S.sel, tr = c.trust, o = { pose: 'sit', expression: 'happy', wag: sel ? 0.9 : 0.5, near: 1, away: 0, low: 0, look: null, ptr: null };
      if (shy && tr < 3) { o.pose = tr < 1 ? 'lie' : 'sit'; o.expression = tr < 1 ? 'neutral' : 'curious'; o.wag = Math.min(1, 0.08 + tr * 0.22); o.near = Math.min(1, tr / 3) * 0.85; o.away = tr < 1 ? 1 : 0.35 / tr; o.low = tr < 1 ? 0 : 0.5 - tr * 0.15; } else if (!shy) o.away = 0.3; // (sitting a little turned, not square to the lens)
      if (sel && st.type === 'pick') {
        if (!shy || tr >= 3) { const q = S.cardT % 6; if (S.cardT > 0.2 && S.cardT < 1.3) o.expression = 'excited'; else if (q > 4.2 && q < 5.5) o.expression = 'curious'; if (S.onDog) o.pose = S.pose || 'sit'; else if (q > 1.8 && q < 3.8 && !(S.ptr && S.t - S.ptr.at < 2)) o.pose = d.personality.energy > 0.6 ? 'beg' : 'paw'; S.pose = o.pose; } // (it holds its pose while your hand is on it) // a glad hello, then a tilt of the head now and then
        if (R && rt < 1) {
          if (R.kind === 'hop' || R.kind === 'bark') { o.expression = 'excited'; o.wag = 1; }
          else if (R.kind === 'wag') { o.pose = 'beg'; o.expression = 'blissful'; o.wag = 1; }
          else if (R.kind === 'flinch') { o.near = Math.max(0, o.near - 0.3); o.low = 1; o.wag = 0; o.expression = 'neutral'; }
        }
        const live = S.ptr && S.t - S.ptr.at < 1.6 && S.ptr.y < cardTop() && S.ptr.y > 200; if (live && !(shy && tr < 1)) o.look = S.ptr;
        if (S.onDog && live && !(shy && tr < 3)) { o.ptr = S.ptr; } if (petting && !(shy && tr < 3)) { o.expression = 'blissful'; o.wag = 1; }
      } else if (sel && st.type === 'dogname') { o.near = 1; o.away = 0; o.low = 0; o.pose = 'sit'; o.expression = typing ? 'curious' : 'happy'; o.wag = 0.9; }
      stage.pup(i, o);
    });
  },
  bubbleY(st) { return Math.max(Math.round(H * 0.6) + (st.dog ? 104 : 40), H - (st.dog ? 204 : 230) - 70); },
  nameCardY() { return H - (this.tipH() ? this.tipH() + 372 : 356); },
  // Mari's tip fills the space at the bottom on taller phones (its card grows with the words)
  tip() { return `Say "${S.dogName || S.cands[S.sel].dog.name}" softly with a treat. Dogs learn their new name in a day or two!`; },
  tipH() { return H >= 1060 ? Math.max(114, 58 + measureWrap(game.ctx, this.tip(), W - 196, 15)) : 0; },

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
    if (this.cur && this.cur.type === 'pick' && S.stepT > PICK_INTRO && p.y > 200 && p.y < cardTop() && stage.hit(p, S.sel)) { S.onDog = true; S.swipeX = null; }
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
      else if (S.stepT < PICK_INTRO) S.stepT = PICK_INTRO;
      else if (S.swipeX != null) {
        const dx = p.x - S.swipeX;
        if (Math.abs(dx) > 60) this.select((S.sel + (dx < 0 ? 1 : 2)) % 3);
        else S.thumbs.forEach((r, i) => { if (r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y - 8 && p.y <= r.y + r.h) this.select(i); });
      }
    }
    S.swipeX = null; S.onDog = false; S.petted = false; S.ptr = { ...p, at: S.t, up: true };
  },
  onCancel() { S.swipeX = null; S.onDog = false; S.petted = false; S.ptr = null; },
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
    if (kind === 'hop') stage.act(S.sel, 'jump'); else if (kind === 'bark') stage.act(S.sel, 'bark');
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
  // One page back. From the first page: the title, or home when the welcome is only being replayed.
  onBack() {
    if (this.cur && this.cur.type === 'dogname' && S.typing) { this.stopTyping(); return true; }
    if (S.step === 0) { game.go(S.replay ? 'home' : 'title'); return true; }
    S.step--; S.stepT = this.cur.type === 'pick' ? PICK_INTRO : 0; S.typing = this.cur.type === 'name';
    sfx('pop'); return true;
  },
  // Dog-name keyboard -> back to the suggestions, with a name in the tag again.
  stopTyping() { S.typing = false; if (!S.dogName.trim()) S.dogName = S.cands[S.sel].dog.name; sfx('pop'); },
  select(i) {
    if (S.stepT < PICK_INTRO) S.stepT = PICK_INTRO; // (choosing ends the opening glide)
    if (i === S.sel) return;
    S.sel = i; S.cardT = 0; S.react = null; this.announceCand();
    sfx(S.cands[i].dog.kind === 'puppy' ? 'yip' : 'bark');
  },

  // ---------------- drawing ----------------
  draw(ctx) {
    if (!S) return;
    const st = this.cur || S.steps[S.steps.length - 1];
    if (st.type === 'talk') { S.fx.draw(ctx); this.drawTalk(ctx, st); } // (hearts stay behind the words)
    else if (st.type === 'name') this.drawNameEntry(ctx, 'What should Mari call you?', 'playerName', PLAYER_NAMES.slice(0, 4));
    else if (st.type === 'pick') this.drawPick(ctx);
    else if (st.type === 'dogname') this.drawDogName(ctx);
    if (st.type !== 'talk') S.fx.draw(ctx);
    if (S.step > 0) ui.button(ctx, { id: 'intro_back', x: 16, y: 18, w: 52, h: 44, icon: 'back', style: 'ghost', onTap: () => this.onBack() });
    ui.button(ctx, { id: 'intro_skip', x: W - 104, y: 18, w: 88, h: 44, label: 'Skip', style: 'ghost', size: 18, onTap: () => finish(true) });
    // a soft cream veil covers the change between the desk and the kennels
    const a = ease(S.cover);
    if (a > 0) { ctx.fillStyle = `rgba(251,232,211,${a})`; ctx.fillRect(0, 0, W, H); }
  },

  drawTalk(ctx, st) {
    const txt = this.textOf(st);
    const shown = Math.min(txt.length, Math.floor(S.stepT * 42));
    const talking = shown < txt.length;
    if (st.dog && S.stepT > 0.5 && !S.burst) { S.burst = true; const h = stage.head(S.sel); S.fx.burst(h.x, h.y, 10, 'heart', { size: 22 }); }
    // speech bubble
    const bx = 24, by = this.bubbleY(st), bw = W - 48;
    const bh = Math.min(Math.max(st.dog ? 204 : 230, 84 + measureWrap(ctx, txt, bw - 56, 24, 1.38)), H - by - 14); // (longer lines get a taller bubble: the dots keep their own row)
    panel(ctx, bx, by, bw, bh, { fill: PAL.white, r: 26 });
    ctx.fillStyle = PAL.white; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(W / 2 - 20, by + 2); ctx.lineTo(W / 2, by - 26); ctx.lineTo(W / 2 + 20, by + 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(W / 2 - 20, by); ctx.lineTo(W / 2, by - 26); ctx.lineTo(W / 2 + 20, by); ctx.stroke();
    ctx.fillStyle = PAL.white; ctx.fillRect(W / 2 - 18, by + 1, 36, 5);
    ui._frame.push({ id: 'talk_next', x: bx, y: by, w: bw, h: bh, label: 'Continue', sound: false, onTap: () => this.onTapTalk() });
    chip(ctx, 'Mari', bx + 22, by - 14, { color: PAL.butter, size: 17, h: 30, ic: 'heart' });
    wrapText(ctx, txt.slice(0, shown), bx + 28, by + 32, bw - 56, { size: 24, lineH: 1.38 });
    // progress dots + continue hint
    const talks = S.steps.filter(s => s.type === 'talk').length;
    const ti = S.steps.slice(0, S.step + 1).filter(s => s.type === 'talk').length - 1;
    for (let i = 0; i < talks; i++) { ctx.fillStyle = i <= ti ? PAL.coral : 'rgba(90,61,49,0.2)'; ctx.beginPath(); ctx.arc(bx + 32 + i * 18, by + bh - 26, 5, 0, 7); ctx.fill(); }
    if (!talking) {
      const bob = ui.reduceMotion ? 0 : Math.sin(S.t * 5) * 4;
      text(ctx, 'Tap to continue', bx + bw - 30, by + bh - 26 + bob * 0.3, { size: 17, color: PAL.terracotta, align: 'right' });
      icon(ctx, 'paw', bx + bw - 18, by + bh - 26 + bob, 18, PAL.coral);
    }
  },

  drawKeyboard(ctx, y0, field) {
    const kw = 45, kh = 56, gap = 3;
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
    else text(ctx, placeholder + (caret ? '|' : ''), W / 2, y + 37, { size: 26, color: 'rgba(90,61,49,0.75)' });
  },

  drawNameEntry(ctx, prompt, field, sugg, { placeholder = 'Type your name', done = "That's me!" } = {}) {
    const top = nameTop();
    panel(ctx, 24, top, W - 48, H - top - 24, { fill: PAL.cream, r: 26 });
    text(ctx, prompt, W / 2, top + 40, { size: 26, color: PAL.terracotta });
    this.drawNameField(ctx, top + 72, S[field], placeholder);
    let x = 40; const cy = top + 162;
    text(ctx, 'or pick one:', W / 2, cy - 4, { size: 16, color: PAL.cocoa });
    const bw = (W - 80 - 3 * 10) / 4;
    sugg.forEach((nm, i) => ui.button(ctx, { id: 'pname_' + nm, x: 40 + i * (bw + 10), y: cy + 12, w: bw, h: 48, label: nm, style: 'secondary', color: S[field] === nm ? PAL.butter : PAL.mint, size: 20, onTap: () => { S[field] = nm; sfx('pop'); } }));
    const ky = this.drawKeyboard(ctx, cy + 84, field);
    ui.button(ctx, { id: 'name_ok', x: W / 2 - 120, y: Math.min(ky + 18, H - 110), w: 240, h: 68, label: done, disabled: !S[field].trim(), onTap: () => this.confirmName() });
  },

  drawPick(ctx) {
    const now = game.now(), u = ease((S.stepT - PICK_INTRO + 0.35) / 0.5), pop = ease(S.cardT * 4);
    panel(ctx, W / 2 - 200, 68, 400, 56, { fill: 'rgba(255,250,240,0.92)', r: 28 });
    text(ctx, 'Who will you foster?', W / 2, 97, { size: 34, color: PAL.terracotta, stroke: { color: PAL.white, width: 7 } });
    // name tabs: one for each kennel
    const tw = 162, ty = 128;
    if (u > 0) S.cands.forEach((c, i) => {
      const x = W / 2 + (i - 1) * (tw + 8) - tw / 2, sel = i === S.sel && u > 0;
      panel(ctx, x, ty, tw, 66, { fill: sel ? PAL.butter : PAL.cream, r: 33 });
      stage.photo(ctx, i, x + 6, ty + 5, 56, 56, 28);
      text(ctx, c.dog.name, x + 65 + (tw - 75) / 2, ty + 34, { size: 20, maxWidth: tw - 78 });
      S.thumbs[i] = { x, y: ty, w: tw, h: 66 };
    });
    if (u <= 0) return;
    ctx.save(); ctx.translate(0, (1 - u) * 380);
    const c = S.cands[S.sel], d = c.dog, sd = c.seed, cy = cardTop(), ch = H - cy - 116;
    // what the dog says
    const R = S.react, rt = R ? S.t - R.t0 : 99, shy = d.personality.shy > 0.6;
    const bubble = !R ? null : R.kind === 'bark' && rt < 0.7 ? (d.kind === 'puppy' ? 'Yip!' : 'Woof!') : R.kind === 'flinch' && rt < 0.9 ? '...' : R.kind === 'warm' && rt < 0.8 ? '♥' : null;
    if (bubble) {
      const hd = stage.head(S.sel), bx = Math.max(80, Math.min(W - 80, hd.x + 78)), by = Math.max(214, hd.y - 42);
      panel(ctx, bx - 46, by - 22, 92, 44, { fill: PAL.white, r: 22, shadow: false });
      text(ctx, bubble, bx, by + 1, { size: 22, color: bubble === '♥' ? PAL.coral : PAL.ink });
    }
    panel(ctx, 14, cy, W - 28, ch, { fill: PAL.cream, r: 26 });
    const hint = shy && c.trust < 3 ? `${d.name} is shy. Tap gently, again and again...` : `Tap or stroke ${d.name} to say hello!`;
    chip(ctx, hint, W / 2, cy - 15, { align: 'center', color: '#ffffff', size: 16, h: 30, ic: 'paw' });
    ctx.save(); ctx.globalAlpha = 0.35 + 0.65 * pop;
    let y = cy + 42;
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
    ctx.save(); ctx.beginPath(); ctx.rect(24, y - 4, W - 48, cy + ch - y - 4); ctx.clip();
    wrapText(ctx, '"' + d.backstory + '"', 44, y, W - 88, { size: 16, color: PAL.ink, weight: 700, lineH: 1.26 });
    ctx.restore();
    ctx.restore();
    // arrows + choose
    ui.button(ctx, { id: 'cand_prev', x: 20, y: H - 96, w: 84, h: 70, label: 'Prev', size: 18, style: 'secondary', onTap: () => this.select((S.sel + 2) % 3) });
    ui.button(ctx, { id: 'cand_next', x: W - 104, y: H - 96, w: 84, h: 70, label: 'Next', size: 18, style: 'secondary', onTap: () => this.select((S.sel + 1) % 3) });
    ui.button(ctx, { id: 'cand_choose', x: 114, y: H - 98, w: W - 228, h: 74, icon: 'heart', label: `Foster ${d.name}`, onTap: () => { const h = stage.head(S.sel); S.fx.burst(h.x, h.y, 14, 'heart'); sfx('success'); this.next(); } });
    ctx.restore();
  },

  drawDogName(ctx) {
    const t = S.t, d = S.cands[S.sel].dog;
    if (S.typing) return this.drawNameEntry(ctx, 'A new name for your foster', 'dogName', S.nameSugg, { placeholder: 'Type a name', done: "That's the one!" });
    text(ctx, 'A name for your foster', W / 2, 96, { size: 32, color: PAL.terracotta, stroke: { color: PAL.white, width: 7 } });
    const top = this.nameCardY(), tipH = this.tipH(), burst = () => { const h = stage.head(S.sel); return [h.x, h.y]; };
    panel(ctx, 14, top, W - 28, 350, { fill: PAL.cream, r: 28 });
    // name tag
    const ny = top + 12;
    ctx.save(); ctx.translate(W / 2, ny + 42); ctx.rotate(Math.sin(t * 2) * 0.03);
    ctx.fillStyle = PAL.butter; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-170, -36); ctx.lineTo(150, -36); ctx.lineTo(182, 0); ctx.lineTo(150, 36); ctx.lineTo(-170, 36); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PAL.white; ctx.beginPath(); ctx.arc(155, 0, 8, 0, 7); ctx.fill(); ctx.stroke();
    text(ctx, S.dogName, -10, 2, { size: 40, color: PAL.ink, maxWidth: 296, oneLine: true });
    ctx.restore();
    let y = ny + 100;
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
    ui.button(ctx, { id: 'dname_ok', x: W / 2 - 140, y: y + 126, w: 280, h: 72, icon: 'heart', label: `Hello, ${S.dogName}!`, disabled: !S.dogName.trim(),
      onTap: () => { S.fx.burst(...burst(), 16, 'heart'); S.fx.burst(...burst(), 30, 'confetti', { colors: CONFETTI, speed: 380 }); sfx('success'); this.confirmName(); } });
    if (tipH) {
      const ty = H - tipH - 8;
      panel(ctx, 22, ty, W - 44, tipH, { fill: '#eaf5ec', r: 22 });
      stage.photo(ctx, 'mari', 34, ty + 9, 100, 96);
      text(ctx, 'Tip from Mari', 150, ty + 28, { size: 17, align: 'left', color: '#3f8f5f' });
      wrapText(ctx, this.tip(), 150, ty + 46, W - 196, { size: 15, lineH: 1.3 });
    }
  },
};
