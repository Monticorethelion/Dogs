// Scene: foster centre. Hub for fostering: your dogs + readiness, foster offers, mailbox, alumni wall,
// families applying (match %), farewell ceremony, "adopt myself" celebration, letters with photos.
// Open sub-views directly with game.go('foster', { view: 'dog'|'apply'|'letter', dogId, mailId, tab }).
import { game } from '../game.js';
import { ui, PAL, text, wrapText, measureWrap, panel, roundRect, icon, font, tpx } from '../ui.js';
import { drawNav, NAV_H } from '../nav.js';
import { W, H, MAX_DOGS_AT_HOME, MS_PER_DOG_MONTH, STAGES } from '../config.js';
import { ageLabel, stageOf, moodOf } from '../state.js';
import { params3 } from '../dog3d/params.js';
import { BREEDS } from '../data/breeds.js';
import { FAMILY_BY_ID, HOMES, kidsOf } from '../data/families.js';
import { RESCUE, NEED_INFO } from '../data/names.js';
import { audio } from '../audio.js';
import { drawHome } from '../foster/people.js';
import { softArm } from '../foster/hands.js';
import { polaroid, dogPhoto, ring, chip, tick, letterPaper, envelope, Particles, CONFETTI, moodFace, beforeTime } from '../foster/art.js';
import { gfx } from '../gfx/gfx.js';
import { createStudio } from '../foster3d/studio3d.js';
import { createCuddle, createArrive, createAdopt, createGoHome } from '../foster3d/stages3d.js';
import { ensureFoster, ensureDog, readiness, matchFor, rewardsFor, sendToFamily, adoptSelf, acceptOffer, dogFromSeed, starLevel, TITLES, UNLOCKS, unreadCount, findDog, findAlum, hasRoom, pickApplicants, pruneMail, DAY, HOUR } from '../foster/logic.js';

const TABS = [
  { id: 'dogs', label: 'My dogs', ic: 'paw' },
  { id: 'offers', label: 'Offers', ic: 'house' },
  { id: 'mail', label: 'Mail', ic: 'heart' },
  { id: 'alumni', label: 'Alumni', ic: 'star' },
];
const TOP = 226; // content starts here on the hub

let S = null;
const sfx = (n, o) => { try { audio.play(n, o); } catch (e) { } };
const clamp01 = v => Math.max(0, Math.min(1, v));
const ease = u => 1 - Math.pow(1 - clamp01(u), 3);
const lerp = (a, b, u) => a + (b - a) * u;
const offerDogs = new WeakMap(); // offer seed -> preview dog (not saved)
const st = () => game.state;
const breedName = d => (BREEDS[d.breed] || BREEDS.mutt).name;
function timeAgo(ms) {
  const h = ms / HOUR;
  if (h < 1) return 'just now';
  if (h < 24) return `${Math.floor(h)}h ago`;
  const d = Math.floor(h / 24); return d === 1 ? 'yesterday' : `${d} days ago`;
}
function bar(ctx, x, y, w, h, p, color) {
  ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
  if (p > 0) { ctx.fillStyle = color; roundRect(ctx, x, y, Math.max(h, w * Math.min(1, p)), h, h / 2); ctx.fill(); }
  ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, x, y, w, h, h / 2); ctx.stroke();
}
function bg(ctx, top = '#fde6cc', bottom = '#f6d5b2') {
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, top); g.addColorStop(1, bottom);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // the paw wallpaper is painted once and reused (it is hundreds of shapes)
  const k = ctx.canvas.width / W || 1, w = Math.round(W * k), h = Math.round(H * k);
  if (!paws || paws.width !== w || paws.height !== h) {
    paws = document.createElement('canvas'); paws.width = w; paws.height = h;
    const c = paws.getContext('2d'); c.scale(k, k);
    for (let y = 20; y < H; y += 56) for (let x = (Math.floor(y / 56) % 2) * 28 + 14; x < W; x += 56) icon(c, 'paw', x, y, 16, 'rgba(200,100,74,0.10)');
  }
  ctx.drawImage(paws, 0, 0, W, H);
}
let paws = null;
// shoulder height at an age, so every photo in an album is taken from the same distance
function shoulderAt(dog, at) { return params3(dog, at, 1).sc * 0.58; }
function backBtn(ctx, onTap) { ui.button(ctx, { id: 'f_back', x: 18, y: 18, w: 64, h: 56, icon: 'back', style: 'secondary', onTap }); }

// a family photo or a solo portrait for the 3D camera (same rules as the 2D dogPhoto: who is in it, how close it is)
function photoSpec(dog, at, scene, pose, fam, framing = 'family', members = 'all') {
  const face = pose === 'sleep' ? 'sleepy' : stageOf(dog, at).id === 'senior' ? 'blissful' : 'happy';
  const group = fam && framing === 'family', ids = members === 'all' ? null : [...new Set((members || [0]).map(i => i % fam.members.length))];
  return { set: scene || 'garden', home: fam ? fam.home : 'house', dog, at, pose, expression: face, wag: 0.7, close: !group && framing === 'close', wave: true,
    people: group ? (ids ? ids.map(i => fam.members[i]) : fam.members) : [], pets: fam && framing !== 'close' ? fam.pets : [] };
}

export const foster = {
  busy: false,
  get _S() { return S; }, // debug/harness access
  enter(p = {}) {
    ensureFoster(st());
    const now = game.now();
    for (const d of st().dogs) ensureDog(d, now);
    pruneMail(st());
    S = { t: 0, tab: p.tab || 'dogs', view: p.view || 'hub', dogId: p.dogId || null, mailId: p.mailId || null, scroll: { mail: 0, alumni: 0 },
      drag: null, fx: new Particles(), viewT: 0, result: null, rows: [] };
    if (S.view === 'letter' && !S.mailId && st().mail[0]) S.mailId = st().mail[0].id;
    if (S.view === 'apply' || S.view === 'dog') { if (!S.dogId) S.dogId = st().dogs.find(d => d.readyForHome)?.id || st().dogs[0]?.id; }
    if (S.view === 'letter') this.openMail(S.mailId);
    if (p.view === 'farewell' || p.view === 'adopt') S.view = 'hub'; // ceremonies only via actions
    this.busy = false;
    S.st = createStudio(() => game.now()); gfx.use(S.st);
  },
  exit() { this.busy = false; this.endStage(); if (S && S.st) { S.st.dispose(); S.st = null; } gfx.use(null); },
  update(dt) {
    if (!S) return; S.t += dt; S.fdt = dt; S.viewT += dt; S.fx.update(dt);
    const fw = S.fw;
    if (fw && S.view === 'farewell') {
      fw.phaseT += dt;
      // the walk timeline pauses while the dog turns back to look at you
      if (fw.phase === 'walk') fw.tl += dt;
      // leans into your hand; a shy dog leans away until it warms up; once it loves you it nuzzles on its own
      const warm = this.warmth(fw), nuzzle = fw.phase === 'cuddle' && !fw.petting && fw.love > 0.3 && S.t - fw.petT > 1.2 && warm > 0.6;
      const tgt = fw.petting ? fw.leanTarget * (warm < 0.3 ? -0.5 : 1.15) : nuzzle ? Math.sin(S.t * 1.7) * 0.7 : 0;
      fw.lean += (tgt - fw.lean) * Math.min(1, dt * 6);
    }
    if (S.ad && S.view === 'adopt') {
      const ad = S.ad; ad.pt += dt;
      const nz = !ad.petting && (ad.phase === 'arms' || ad.phase === 'cert') && S.t - ad.petT > 1.2 && ad.pt > 0.8;
      ad.nuzzle = nz;
      ad.lean += ((ad.petting ? ad.leanTarget * 1.15 : nz ? Math.sin(S.t * 1.7) * 0.6 : 0) - ad.lean) * Math.min(1, dt * 6);
    }
  },
  // The big moments (arrival, cuddle, going home, adoption) are full-screen 3D stages; the cards share the little studio.
  // sync(stage) poses the actors for this frame. A new stage is drawn at once, so the swap never shows an empty frame.
  onStage(kind, make, sync) {
    const fresh = S.stage?.kind !== kind;
    if (fresh) { this.endStage(); S.stage = { kind, v: make(() => game.now()) }; gfx.use(S.stage.v); }
    const v = S.stage.v; sync(v, fresh ? 0 : S.fdt || 0);
    if (fresh) gfx.render(0);
    return v;
  },
  endStage() { if (!S?.stage) return; S.stage.v.dispose(); S.stage = null; gfx.use(S.st); },
  leaveApply() { this.setView(S.applyFrom === 'dog' ? 'dog' : 'hub'); }, // back to where the families were opened from
  setView(v, extra = {}) { if (v === 'apply' && S.view !== 'apply') S.applyFrom = S.view; this.endStage(); Object.assign(S, extra); S.view = v; S.viewT = 0; ui.resetButtons(); this.busy = v === 'farewell' || v === 'adopt'; },
  onBack() {
    if (!S) return false;
    if (S.view === 'farewell' || S.view === 'adopt') {
      // the goodbye is never lost to a stray back: first the cuddle, then the way home can be skipped to its last page
      if (S.view === 'farewell' && S.fw && S.fw.phase === 'cuddle') { ui.toast(`First say goodbye to ${S.result.dog.name}`, { icon: 'heart' }); return true; }
      if (S.view === 'farewell' && S.fw && S.fw.phase === 'walk') { S.fw.phase = 'thanks'; S.fw.phaseT = 0; this.endStage(); ui.resetButtons(); return true; }
      if (S.view === 'adopt' && S.ad && !S.result.dog.accessory) { S.result.dog.accessory = 'collar_red'; game.save(); }
      this.setView('hub', { tab: S.view === 'adopt' ? 'dogs' : 'alumni' }); return true;
    }
    if (S.view === 'apply') { this.leaveApply(); return true; }
    if (S.view === 'arrive') { this.setView('dog'); return true; }
    if (S.view !== 'hub') { this.setView('hub'); return true; }
    return false;
  },

  // ---------- input (scroll + row taps for mail/alumni) ----------
  onDown(p) {
    S.drag = { x: p.x, y: p.y, y0: p.y, moved: 0 };
    if (S.view === 'farewell' && S.fw) this.fwDown(p);
    if (S.view === 'arrive') this.arriveDown(p);
    if (S.view === 'adopt' && S.ad) this.adDown(p);
  },
  onMove(p) {
    if (!S.drag) return;
    if (S.view === 'farewell' && S.fw) this.fwMove(p);
    if (S.view === 'arrive') this.arriveMove(p);
    if (S.view === 'adopt' && S.ad) this.adMove(p);
    if (S.view === 'letter') { S.scroll.letter = Math.max(0, Math.min(S.letterMax || 0, (S.scroll.letter || 0) - (p.y - S.drag.y))); }
    const dy = p.y - S.drag.y; S.drag.y = p.y; S.drag.moved += Math.abs(dy);
    if (S.view === 'hub' && S.tab !== 'dogs') S.scroll[S.tab] = Math.max(0, (S.scroll[S.tab] || 0) - dy);
  },
  onUp(p) {
    const d = S.drag; S.drag = null;
    if (S.fw) { if (S.fw.petting && d && d.moved < 12) this.fwTap(p); S.fw.petting = false; }
    if (S.ad) { if (S.ad.petting && d && d.moved < 12) this.adTap(p); S.ad.petting = false; }
    if (S.view === 'arrive') this.arriveUp(p);
    if (!d || d.moved > 12) return;
    for (const r of S.rows) if (!r.off && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) { r.onTap(); return; }
  },
  onCancel() { S.drag = null; if (S.fw) S.fw.petting = false; if (S.ad) S.ad.petting = false; if (S.arr) S.arr.hold = false; },

  // the keyboard or a screen reader moved to a row of a list (y, h as last drawn): bring it into view
  scrollTo(tab, y, h) { const b = H - NAV_H - 12; S.scroll[tab] = Math.max(0, S.scroll[tab] + (y < TOP ? y - TOP : y + h > b ? y + h - b : 0)); },

  openMail(id) {
    const m = st().mail.find(x => x.id === id);
    if (!m) return;
    if (!m.read) { m.read = true; game.save(); }
    S.scroll.letter = 0;
    this.setView('letter', { mailId: id }); ui.announce(`${m.title}. ${m.body}`);
    sfx('pop');
  },

  // ---------- actions ----------
  doAccept(o) {
    const dog = acceptOffer(st(), o.id, game.now());
    if (!dog) { ui.toast('Your home is full right now', { icon: 'house' }); return; }
    game.save(); sfx('pop');
    this.setView('arrive', { dogId: dog.id, arr: { barked: false, hearts: false } });
  },
  confirmSend(dog, fam, m) {
    const r = rewardsFor(m.pct, st().fosterStars);
    ui.dialog({ title: `Go home with ${fam.name}?`, h: 380,
      body: `${dog.name} will move to a ${HOMES[fam.home].toLowerCase()} with ${fam.name} (${m.pct}% match). You will get letters and photos as ${dog.name} grows.\n\nDonation: ${r.coins} coins, +${r.pawPoints} paw points, +${r.stars} foster star${r.stars > 1 ? 's' : ''}.`,
      buttons: [{ id: 'send_no', label: 'Not yet' }, { id: 'send_yes', label: 'Yes, go home!', onTap: () => this.doSend(dog, fam) }] });
  },
  doSend(dog, fam) {
    const res = sendToFamily(st(), dog.id, fam.id, game.now());
    if (!res) return;
    game.save(); sfx('heart');
    this.setView('farewell', { result: res, fw: { phase: 'cuddle', phaseT: 0, tl: 0, love: 0, petT: -9, lickT: -9, lean: 0, leanTarget: 0, petting: false, dist: 0,
      waveT: -9, lookBackT: -9, full: false, ptr: null, dogIn: false, closedAt: null, licks: 0, waveAt: null, winAt: null } });
  },
  confirmAdopt(dog) {
    ui.dialog({ title: `Adopt ${dog.name}?`, h: 360,
      body: `${dog.name} will stay with you forever and keep one of your ${MAX_DOGS_AT_HOME} home spots for good. Families will no longer apply. Are you sure?`,
      buttons: [{ id: 'adopt_no', label: 'Not yet' }, { id: 'adopt_yes', label: 'Adopt!', onTap: () => this.doAdopt(dog) }] });
  },
  doAdopt(dog) {
    const res = adoptSelf(st(), dog.id, game.now());
    if (!res) return;
    game.save(); sfx('heart');
    this.setView('adopt', { result: res, ad: { phase: 'call', pt: 0, petting: false, petT: -9, lickT: -9, lean: 0, leanTarget: 0, dist: 0, ptr: null, collarT: null } });
  },
  showTitles() {
    const s = st().fosterStars;
    ui.dialog({ title: 'Foster reputation', w: 480, h: 690, buttons: [{ id: 'titles_ok', label: 'Lovely' }],
      draw(ctx, x, y, w) {
        TITLES.forEach((t, i) => {
          const yy = y + 80 + i * 84, got = s >= t.min;
          panel(ctx, x + 20, yy, w - 40, 76, { fill: got ? PAL.butter : '#efe4d8', r: 16, shadow: false });
          icon(ctx, 'star', x + 50, yy + 38, 30, got ? PAL.coral : '#cbbfb3');
          text(ctx, t.title, x + 76, yy + 20, { size: 20, align: 'left', color: got ? PAL.ink : '#6d5a4e' });
          text(ctx, `${t.min}+ stars · ${UNLOCKS[i]}`, x + 76, yy + 51, { size: 13, align: 'left', color: PAL.cocoa, maxWidth: w - 112, weight: 700 });
        });
      } });
  },

  // ---------- draw ----------
  draw(ctx) {
    if (!S) return;
    S.rows = [];
    const v = S.view;
    if (v === 'hub') this.drawHub(ctx);
    else if (v === 'dog') this.drawDogView(ctx);
    else if (v === 'apply') this.drawApply(ctx);
    else if (v === 'farewell') this.drawFarewell(ctx);
    else if (v === 'adopt') this.drawAdopt(ctx);
    else if (v === 'letter') this.drawLetter(ctx);
    else if (v === 'arrive') this.drawArrive(ctx);
    S.fx.draw(ctx);
  },

  drawHeader(ctx) {
    const s = st(), lv = starLevel(s.fosterStars);
    ui.header(ctx, 'Foster Centre', { subtitle: RESCUE.name, wallet: { money: s.money, pawPoints: s.pawPoints } });
    // reputation card
    const y = 92;
    panel(ctx, 18, y, W - 36, 74, { fill: PAL.cream, r: 20 });
    const pulse = ui.reduceMotion ? 1 : 1 + Math.sin(S.t * 3) * 0.05;
    ctx.save(); ctx.translate(58, y + 37); ctx.scale(pulse, pulse); icon(ctx, 'star', 0, 0, 52, PAL.butter); ctx.restore();
    text(ctx, String(s.fosterStars), 58, y + 39, { size: 17, color: PAL.cocoa });
    text(ctx, lv.title, 96, y + 20, { size: 21, align: 'left', maxWidth: W - 300 });
    bar(ctx, 96, y + 34, W - 260, 12, lv.progress, PAL.coral);
    text(ctx, lv.next != null ? `${lv.next - s.fosterStars} ★ to ${lv.nextTitle}` : 'Highest honour!', 96, y + 58, { size: 12, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: W - 250 });
    const nAdopted = s.dogs.filter(d => d.status === 'adopted').length, nHomed = s.alumni.length;
    text(ctx, `${nHomed} homed · ${nAdopted} adopted`, W - 34, y + 20, { size: 13, align: 'right', color: PAL.cocoa, weight: 700 });
    ui.button(ctx, { id: 'f_titles', x: W - 140, y: y + 30, w: 108, h: 38, label: 'Titles', size: 16, style: 'secondary', color: PAL.butter, onTap: () => this.showTitles() });
  },

  drawTabs(ctx) {
    const s = st(), y = 176, tw = (W - 36) / TABS.length;
    const badge = { offers: s.foster.offers.length, mail: unreadCount(s), dogs: s.dogs.filter(d => d.readyForHome).length };
    TABS.forEach((tb, i) => {
      const sel = S.tab === tb.id, x = 18 + i * tw;
      ui.button(ctx, { on: sel, name: badge[tb.id] ? `${tb.label}, ${badge[tb.id]} waiting` : undefined, id: 'tab_' + tb.id, x: x + 3, y, w: tw - 6, h: 42, label: tb.label, size: 17, style: sel ? 'primary' : 'secondary', color: sel ? PAL.coral : PAL.cream,
        onTap: () => { S.tab = tb.id; S.viewT = 0; sfx('tap'); } });
      const n = badge[tb.id];
      if (n) { ctx.fillStyle = tb.id === 'dogs' ? PAL.good : PAL.badge; ctx.beginPath(); ctx.arc(x + tw - 10, y + 2, 12, 0, 7); ctx.fill(); ctx.strokeStyle = PAL.white; ctx.lineWidth = 2.5; ctx.stroke();
        text(ctx, String(n), x + tw - 10, y + 3, { size: 14, color: PAL.white }); }
    });
  },

  drawHub(ctx) {
    bg(ctx);
    this.drawHeader(ctx);
    this.drawTabs(ctx);
    const bottom = H - NAV_H - 12;
    ctx.save(); ctx.beginPath(); ctx.rect(0, TOP, W, bottom - TOP); ctx.clip();
    if (S.tab === 'dogs') this.drawDogsTab(ctx, bottom);
    else if (S.tab === 'offers') this.drawOffersTab(ctx, bottom);
    else if (S.tab === 'mail') this.drawMailTab(ctx, bottom);
    else this.drawAlumniTab(ctx, bottom);
    ctx.restore();
    S.rows.forEach((r, i) => { if (r.name) ui.zone('row_' + i, r.x, r.y, r.w, r.h, r.name, r.onTap, undefined, r.show); });
    drawNav(ctx, 'foster');
  },

  // ----- My dogs -----
  drawDogsTab(ctx, bottom) {
    const s = st(), now = game.now();
    const n = MAX_DOGS_AT_HOME, gap = 12;
    const ch = Math.min(250, (bottom - TOP - 8 - gap * (n - 1)) / n);
    for (let i = 0; i < n; i++) {
      const y = TOP + 6 + i * (ch + gap), d = s.dogs[i];
      if (!d) { this.drawEmptySlot(ctx, y, ch); continue; }
      const r = readiness(d, now), adopted = d.status === 'adopted';
      panel(ctx, 18, y, W - 36, ch, { fill: d.readyForHome ? '#fff3d6' : PAL.cream, r: 22 });
      const pw = Math.min(170, ch - 20);
      const low = moodOf(d) < 35;
      S.st.window(ctx, 'tab' + d.id, { x: 30, y: y + 10, w: pw, h: ch - 20, r: 16 }, { set: adopted ? 'sofa' : 'garden', dog: d, pose: low ? 'lie' : 'sit', expression: low ? 'sad' : moodFace(d), wag: low ? 0 : d.bond / 130, yaw: i % 2 ? -0.5 : 0.5 });
      ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, 30, y + 10, pw, ch - 20, 16); ctx.stroke();
      const x = 30 + pw + 14, rw = W - 36 - x;
      text(ctx, d.name, x, y + 28, { size: 26, align: 'left', maxWidth: rw - 100 });
      chip(ctx, adopted ? 'Family' : 'Foster', W - 34, y + 14, { align: 'right', color: adopted ? PAL.rose : PAL.mint, size: 14, h: 26, ic: adopted ? 'heart' : 'house' });
      text(ctx, `${breedName(d)} · ${ageLabel(d, now)} · ${stageOf(d, now).label}`, x, y + 56, { size: 14, align: 'left', color: PAL.cocoa, maxWidth: W - 40 - x });
      icon(ctx, 'heart', x + 10, y + 82, 20);
      bar(ctx, x + 26, y + 75, rw - 40, 14, d.bond / 100, PAL.coral);
      if (adopted) {
        text(ctx, `Yours forever · ${Math.max(0, Math.floor((now - (d.adoptedAt || d.arrivedAt)) / DAY))} days`, x, y + 110, { size: 15, align: 'left', color: PAL.terracotta, maxWidth: ch >= 206 ? rw : W - 146 - x, oneLine: true });
      } else {
        text(ctx, r.ready ? 'Ready for a forever home!' : `Readiness ${r.count}/${r.total}`, x, y + 110, { size: 15, align: 'left', color: r.ready ? PAL.good : PAL.ink });
        r.checks.forEach((c, k) => { tick(ctx, x + 12 + k * 30, y + 136, c.ok, 11, c.p); });
      }
      if (ch >= 206) {
        const by = y + ch - 54;
        if (!adopted && d.readyForHome && d.applicants.length) {
          const pulse = ui.reduceMotion ? 0 : Math.sin(S.t * 4) * 2;
          ui.button(ctx, { id: 'meet_' + i, x, y: by - pulse, w: rw - 6, h: 44, icon: 'house', label: `Meet families (${d.applicants.length})`, size: 17, color: PAL.sage, onTap: () => this.setView('apply', { dogId: d.id }) });
        } else ui.button(ctx, { name: `${d.name}: ${adopted ? 'visit' : 'readiness'}`, id: 'dog_' + i, x, y: by, w: rw - 6, h: 44, label: adopted ? 'Visit' : 'Readiness list', size: 17, style: 'secondary', onTap: () => this.setView('dog', { dogId: d.id }) });
      } else {
        // short cards: the button sits beside the readiness ticks, never on them
        const b = { x: W - 138, y: y + ch - 56, w: 104, h: 44, size: 16 };
        if (!adopted && d.readyForHome && d.applicants.length) ui.button(ctx, { ...b, id: 'meet_' + i, icon: 'house', label: 'Meet', color: PAL.sage, onTap: () => this.setView('apply', { dogId: d.id }) });
        else ui.button(ctx, { ...b, name: `${d.name}: ${adopted ? 'visit' : 'readiness'}`, id: 'dog_' + i, label: adopted ? 'Visit' : 'Details', style: 'secondary', onTap: () => this.setView('dog', { dogId: d.id }) });
        S.rows.push({ x: 18, y, w: W - 36, h: ch, onTap: () => this.setView('dog', { dogId: d.id }) });
      }
    }
  },
  drawEmptySlot(ctx, y, ch) {
    ctx.save(); ctx.setLineDash([10, 8]); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.fillStyle = 'rgba(255,255,255,0.35)';
    roundRect(ctx, 18, y, W - 36, ch, 22); ctx.fill(); ctx.stroke(); ctx.restore();
    icon(ctx, 'house', 70, y + ch / 2, 44, 'rgba(200,100,74,0.45)');
    text(ctx, 'Room for one more', 112, y + ch / 2 - 18, { size: 21, align: 'left', color: PAL.cocoa });
    const n = st().foster.offers.length;
    text(ctx, n ? `${n} dog${n > 1 ? 's' : ''} hoping for a foster` : 'Mari will write when a dog arrives', 112, y + ch / 2 + 10, { size: 15, align: 'left', color: PAL.cocoa, weight: 700 });
    if (n) ui.button(ctx, { id: 'slot_offers_' + y, x: W - 170, y: y + ch / 2 - 24, w: 136, h: 48, label: 'See offers', size: 17, onTap: () => { S.tab = 'offers'; } });
  },

  // ----- Offers -----
  drawOffersTab(ctx, bottom) {
    const s = st(), now = game.now(), offers = s.foster.offers;
    const room = hasRoom(s);
    const nextH = Math.max(0, (s.foster.nextArrivalAt - now) / HOUR);
    text(ctx, room ? `You have room for ${MAX_DOGS_AT_HOME - s.dogs.length} more dog${MAX_DOGS_AT_HOME - s.dogs.length > 1 ? 's' : ''}` : s.dogs.some(d => d.status === 'foster') ? `Home full (${s.dogs.length}/${MAX_DOGS_AT_HOME}). Rehome or wait to take more.` : `Home full (${s.dogs.length}/${MAX_DOGS_AT_HOME}). All of them are family for good.`,
      W / 2, TOP + 16, { size: 16, color: room ? PAL.good : PAL.terracotta, maxWidth: W - 40 });
    if (!offers.length) {
      S.st.window(ctx, 'mari', { x: W / 2 - 130, y: TOP + 40, w: 260, h: 320, r: 24 }, { set: 'kennel', mari: true, wave: true });
      ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, W / 2 - 130, TOP + 40, 260, 320, 24); ctx.stroke();
      panel(ctx, 40, TOP + 380, W - 80, 120, { fill: PAL.white });
      wrapText(ctx, `No dogs waiting right now. I'll write as soon as someone arrives, probably in about ${Math.max(1, Math.round(nextH))} hours!`, W / 2, TOP + 400, W - 120, { size: 19, align: 'center' });
      return;
    }
    // every card is tall enough for the dog's whole story; what doesn't fit on the screen scrolls
    const gap = 12, list = offers.slice(0, 3), tall = Math.min(270, (bottom - TOP - 40 - gap * 2) / 3);
    const storyW = pw => W - 36 - (30 + pw + 14) - 6, pwOf = ch => Math.min(160, ch - 20);
    const hs = list.map(o => Math.max(tall, 98 + measureWrap(ctx, o.backstory, storyW(160), 14) + 62));
    const total = hs.reduce((a, b) => a + b + gap, 0) - gap, y0 = TOP + 36;
    S.scroll.offers = Math.min(S.scroll.offers || 0, Math.max(0, y0 + total + 8 - bottom));
    ctx.save(); ctx.beginPath(); ctx.rect(0, y0 - 4, W, bottom - y0 + 4); ctx.clip();
    let top = y0 - S.scroll.offers;
    list.forEach((o, i) => {
      const ch = hs[i], y = top; top += ch + gap;
      if (y > bottom || y + ch < y0) return;
      let d = offerDogs.get(o);
      if (!d) { d = dogFromSeed(o, now); offerDogs.set(o, d); }
      panel(ctx, 18, y, W - 36, ch, { fill: PAL.cream, r: 22 });
      const pw = pwOf(ch);
      const shyO = o.tags.includes('Shy');
      S.st.window(ctx, 'off' + o.id, { x: 30, y: y + 10, w: pw, h: ch - 20, r: 16 }, { set: 'kennel', dog: d, pose: shyO ? 'lie' : 'sit', expression: shyO ? 'neutral' : 'happy', wag: shyO ? 0.1 : 0.8, yaw: i % 2 ? -0.45 : 0.45, headroom: 0.34 });
      ctx.save(); ctx.beginPath(); roundRect(ctx, 30, y + 10, pw, ch - 20, 16); ctx.clip();
      // a little kennel name plaque on the wall
      ctx.save(); ctx.translate(30 + pw / 2, y + 44); ctx.rotate(Math.sin(S.t * 1.5 + i) * 0.03);
      ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-22, -16); ctx.lineTo(0, -30); ctx.lineTo(22, -16); ctx.stroke();
      ctx.fillStyle = '#c99a6b'; roundRect(ctx, -56, -16, 112, 34, 8); ctx.fill(); ctx.stroke();
      text(ctx, o.name.toUpperCase(), 0, 2, { size: 15, color: PAL.ink, maxWidth: 100 });
      ctx.restore();
      ctx.restore(); ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, 30, y + 10, pw, ch - 20, 16); ctx.stroke();
      const x = 30 + pw + 14, rw = W - 36 - x;
      text(ctx, o.name, x, y + 26, { size: 24, align: 'left' });
      text(ctx, `${breedName(d)} · ${o.sex === 'girl' ? 'girl' : 'boy'} · ${ageLabel(d, now)}`, x, y + 52, { size: 14, align: 'left', color: PAL.cocoa, maxWidth: rw });
      let tx = x;
      const tags = o.need && NEED_INFO[o.need] ? o.tags.map(tg => tg === 'Special needs' ? NEED_INFO[o.need].label : tg) : o.tags;
      for (const tg of tags.slice(0, 3)) tx += chip(ctx, tg, tx, y + 66, { color: { Puppy: PAL.butter, Shy: PAL.lilac, Senior: '#e6d3c0', Cuddler: PAL.rose, Bouncy: PAL.sky, 'Special needs': '#bfe0d6' }[tg] || (o.need && tg === NEED_INFO[o.need]?.label ? '#bfe0d6' : PAL.mint), size: 13, h: 24 }) + 6;
      const by = y + ch - 54;
      wrapText(ctx, o.backstory, x, y + 98, rw - 6, { size: 14, lineH: 1.3, color: PAL.ink });
      if (by + 30 > y0 && by + 14 < bottom) ui.button(ctx, { id: 'offer_' + i, x, y: by, w: rw - 6, h: 44, icon: 'heart', label: room ? `Welcome ${o.name}` : 'Home is full', size: 17, disabled: !room, onTap: () => this.doAccept(o) });
    });
    ctx.restore();
  },

  // ----- Mail -----
  drawMailTab(ctx, bottom) {
    const s = st(), now = game.now(), rowH = 92;
    const mail = s.mail;
    if (!mail.length) { text(ctx, 'Your mailbox is empty', W / 2, TOP + 80, { size: 22, color: PAL.cocoa }); return; }
    const maxScroll = Math.max(0, mail.length * rowH + 20 - (bottom - TOP));
    S.scroll.mail = Math.min(S.scroll.mail, maxScroll);
    mail.forEach((m, i) => {
      const y = TOP + 8 + i * rowH - S.scroll.mail;
      const off = y > bottom || y + rowH < TOP; // (out of sight: only the keyboard and screen readers can go there)
      S.rows.push({ x: 18, y: off ? y : Math.max(TOP, y), w: W - 36, h: off ? rowH - 12 : Math.min(rowH - 12, y + rowH - 12 - Math.max(TOP, y)), off, show: () => this.scrollTo('mail', y, rowH), name: `${m.read ? '' : 'Unread. '}${m.title}, from ${m.from}`, onTap: () => this.openMail(m.id) });
      if (off) return;
      panel(ctx, 18, y, W - 36, rowH - 12, { fill: m.read ? PAL.cream : PAL.white, r: 18, shadow: !m.read });
      const kc = { letter: PAL.rose, growth: PAL.butter, offer: PAL.sky, notice: PAL.mint }[m.kind] || PAL.mint;
      envelope(ctx, 34, y + 20, 52, 38, m.read, kc);
      if (m.kind === 'letter') icon(ctx, 'heart', 60, y + 38, 14, PAL.white);
      if (m.kind === 'growth') icon(ctx, 'star', 60, y + 38, 16, PAL.white);
      text(ctx, m.title, 102, y + 28, { size: 18, align: 'left', maxWidth: W - 170, weight: m.read ? 700 : 800 });
      text(ctx, `${m.from} · ${timeAgo(now - m.at)}`, 102, y + 56, { size: 13, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: W - 170 });
      if (!m.read) { ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.arc(W - 44, y + 40, 8, 0, 7); ctx.fill(); }
      if (m.gift && !m.giftClaimed) icon(ctx, 'coin', W - 70, y + 40, 20);
    });
  },

  // ----- Alumni wall -----
  drawAlumniTab(ctx, bottom) {
    const s = st(), now = game.now();
    // cork board
    ctx.fillStyle = '#d9b083'; roundRect(ctx, 12, TOP, W - 24, bottom - TOP, 18); ctx.fill();
    ctx.fillStyle = 'rgba(140,90,50,0.18)';
    for (let i = 0; i < 140; i++) { ctx.beginPath(); ctx.arc(20 + (i * 97 % (W - 40)), TOP + (i * 53 % (bottom - TOP)), 1.6, 0, 7); ctx.fill(); }
    const al = [...s.alumni].reverse();
    if (!al.length) {
      polaroid(ctx, W / 2, TOP + 190, 220, 250, -0.04, (c, x, y, w, h) => S.st.photo(c, 'first', x, y, w, h, { set: 'garden', home: 'house' }), 'Your first success story?', { pin: PAL.coral, captionSize: 15 });
      panel(ctx, 40, TOP + 350, W - 80, 110, { fill: PAL.white });
      wrapText(ctx, 'When a foster goes to a forever home, their photo goes up here. They will send letters as they grow!', W / 2, TOP + 368, W - 120, { size: 18, align: 'center' });
      return;
    }
    text(ctx, `${al.length} dog${al.length > 1 ? 's' : ''} in forever homes`, W / 2, TOP + 24, { size: 18, color: PAL.white, stroke: { color: PAL.cocoa, width: 5 } });
    const cw = (W - 60) / 2, chh = 300;
    const maxScroll = Math.max(0, Math.ceil(al.length / 2) * (chh + 16) + 50 - (bottom - TOP));
    S.scroll.alumni = Math.min(S.scroll.alumni, maxScroll);
    al.forEach((a, i) => {
      const cx = 30 + (i % 2) * (cw + 0) + cw / 2, y = TOP + 46 + Math.floor(i / 2) * (chh + 16) - S.scroll.alumni;
      const fam = FAMILY_BY_ID[a.family], off = y > bottom || y + chh < TOP;
      S.rows.push({ x: cx - cw / 2, y: off ? y : Math.max(TOP, y), w: cw, h: chh, off, show: () => this.scrollTo('alumni', y, chh + 16), name: `${a.dog.name}, with ${fam ? fam.name : 'a family'}`, onTap: () => {
        const m = s.mail.find(mm => mm.kind === 'letter' && mm.dogId === a.dog.id);
        if (m) this.openMail(m.id); else ui.toast(`${a.dog.name} will write soon!`, { icon: 'heart' });
      } });
      if (off) return;
      const last = a.letters[a.letters.length - 1];
      const ang = ((i * 37) % 7 - 3) * 0.015;
      const shot = last || { scene: 'garden', pose: 'sit', at: a.homedAt };
      polaroid(ctx, cx, y + 110, cw - 20, 210, ang, (c, x, yy, w, h) => {
        // the dog at home with its whole family (and their pets), in that family's own house
        const pose = shot.pose === 'sleep' ? 'lie' : shot.pose || 'sit';
        S.st.photo(c, 'al' + a.dog.id + Math.round(shot.at / HOUR), x, yy, w, h, photoSpec(a.dog, shot.at, shot.scene, pose, fam));
      }, a.dog.name, { pin: [PAL.coral, PAL.sky, PAL.sage, PAL.butter][i % 4] });
      panel(ctx, cx - cw / 2 + 10, y + 222, cw - 20, 70, { fill: PAL.cream, r: 14, shadow: false });
      text(ctx, `with ${fam ? fam.name : 'a family'}`, cx, y + 240, { size: 14, maxWidth: cw - 30, oneLine: true });
      text(ctx, `${stageOf(a.dog, now).label} · ${ageLabel(a.dog, now)} · ${a.match}%`, cx, y + 260, { size: 12, color: PAL.cocoa, weight: 700, maxWidth: cw - 30, oneLine: true });
      text(ctx, last ? `✉ ${a.letters.length} letter${a.letters.length > 1 ? 's' : ''} · tap to read` : `Homed ${timeAgo(now - a.homedAt)}`, cx, y + 279, { size: 12, color: PAL.terracotta, weight: 700, maxWidth: cw - 30, oneLine: true });
    });
  },

  // ---------- a new foster arrives. The carrier wobbles, the gate drops open like a ramp, a nose appears...
  // and YOU coax the dog out: hold a treat by the door (or tap gently). Shy dogs need longer and flinch at rushing.
  // Then it steps out, takes the treat, its tail starts wagging and it sits for its welcome card. ----------
  arriveDown(p) {
    const d = st().dogs.find(x => x.id === S.dogId); if (!d) return;
    const A = S.arr, v = S.stage?.v; if (!v) return;
    if (A.outT == null) {
      if (S.viewT < 1.1) return;
      if (this.nearDoor(p)) {
        A.hold = true; A.ptr = { x: p.x, y: p.y, at: S.t }; A.downT = S.t;
        if (!A.treatOut) { A.treatOut = true; sfx('pop', { vol: 0.5 }); }
      }
      return;
    }
    if (v.hit(p)) { A.petT = S.t; S.fx.burst(p.x, p.y - 10, 3, 'heart', { size: 22 }); sfx('heart', { vol: 0.5 }); }
  },
  // is a finger close enough to the carrier's door for the dog to smell the treat?
  nearDoor(p) { const m = S.stage?.v.mouth?.(); return !!m && Math.hypot(p.x - m.x, p.y - m.y) < 230; },
  arriveMove(p) {
    const A = S.arr; if (!A || !A.hold) return;
    const d = st().dogs.find(x => x.id === S.dogId); if (!d) return;
    const shy = d.personality?.shy > 0.6;
    const dist = A.ptr ? Math.hypot(p.x - A.ptr.x, p.y - A.ptr.y) : 0;
    A.ptr = { x: p.x, y: p.y, at: S.t };
    // a slow wiggle of the treat by the door works; waving it about wildly doesn't
    if (this.nearDoor(p)) this.addLure(Math.min(dist, 40) * (shy ? 0.0011 : 0.0018));
  },
  arriveUp(p) {
    const A = S.arr; if (!A) return;
    if (A.hold && S.t - (A.downT || 0) < 0.25 && A.outT == null) {
      // a gentle tap on the carrier: "it's ok, come on"
      const d = st().dogs.find(x => x.id === S.dogId), shy = d?.personality?.shy > 0.6;
      A.taps = (A.taps || []).filter(x => S.t - x < 1.2); A.taps.push(S.t);
      if (shy && A.taps.length > 3) { A.lure = Math.max(0, (A.lure || 0) - 0.15); A.flinchT = S.t; sfx('whine', { vol: 0.4, size: 0.4 }); }
      else { this.addLure(shy ? 0.1 : 0.16); S.fx.burst(p.x, p.y - 8, 2, 'heart', { size: 18, speed: 90 }); sfx('tap', { vol: 0.4 }); }
    }
    A.hold = false;
  },
  addLure(v) {
    const A = S.arr; if (A.outT != null) return;
    A.lure = Math.min(1, (A.lure || 0) + v); A.lastLureT = S.t;
    if (A.lure >= 1) { A.outT = S.viewT; A.hold = false; sfx('yip', { vol: 0.5 }); }
  },
  drawArrive(ctx) {
    const s = st(), now = game.now(), d = s.dogs.find(x => x.id === S.dogId);
    if (!d) return this.setView('hub');
    const A = S.arr, t = S.viewT, shy = d.personality?.shy > 0.6;
    // idle time: after a while a scared dog gets brave on its own (never a dead end)
    if (A.outT == null && t > 1.3) {
      const idle = S.t - Math.max(A.lastLureT || 0, S.t - t + 1.3);
      if (A.hold && A.ptr && this.nearDoor(A.ptr)) this.addLure((shy ? 0.22 : 0.4) * Math.min(0.05, S.dt || 1 / 60));
      else if (idle > 10) this.addLure(0.025 * (1 / 60));
    }
    S.dt = Math.min(0.05, S.t - (A.lastT ?? S.t)); A.lastT = S.t;
    const lure = A.lure || 0, out = A.outT != null ? t - A.outT : -1;
    const u = (a, z, v = t) => clamp01((v - a) / (z - a));
    // dog state
    let exp = 'curious', wag = 0, look = null, peek = 0;
    const treat = A.hold && A.ptr ? A.ptr : null;
    if (out < 0) {
      const nose = t < 1.4 ? 0 : 0.18 + 0.82 * ease(lure);
      const flinch = A.flinchT && S.t - A.flinchT < 0.6 ? (1 - (S.t - A.flinchT) / 0.6) * 0.25 : 0;
      peek = Math.max(0, nose - flinch) * (0.97 + Math.sin(S.t * 2.4) * 0.02);
      exp = flinch > 0 ? 'sad' : lure > 0.6 ? 'happy' : shy ? 'neutral' : 'curious';
      wag = lure > 0.5 ? (lure - 0.5) * 1.2 : 0;
      look = treat;
    } else {
      exp = out < 1.9 ? 'happy' : S.t - (A.petT || -9) < 0.5 ? 'blissful' : shy ? 'happy' : 'excited';
      wag = out < 1.9 ? 0.5 : 1; look = out > 2.5 && A.ptr && S.t - A.ptr.at < 1 ? A.ptr : null;
    }
    if (treat) A.lastTreat = { x: treat.x, y: treat.y };
    const v = this.onStage('arrive', nw => createArrive(d, nw), (q, dt) => q.sync({ t, gate: ease(u(0.9, 1.3)), wob: t < 0.9 ? Math.sin(t * 22) * 0.035 * (1 - t / 0.9) : 0, peek, out, crouch: shy && lure < 0.6, expression: exp, wag, look }, dt));
    if (out > 1.25 && !A.ate) { A.ate = true; sfx('crunch', { vol: 0.6 }); const m = v.at('mouth'); S.fx.burst(m.x, m.y, 6, 'sparkle', { size: 12, speed: 120 }); }
    if (out > 1.95 && !A.hearts) { A.hearts = true; const h = v.at('head'); S.fx.burst(h.x, h.y - 60, 5, 'heart', { size: 22, speed: 140 }); }
    if (out > 2.5 && !A.barked) { A.barked = true; const h = v.at('head'); sfx('bark', { size: 0.5, variant: shy ? 'yip' : 'arf' }); S.fx.burst(h.x, h.y - 40, 12, 'heart', { size: 24 }); }
    const door = v.mouth();
    if (t < 0.9 && Math.floor(t * 6) % 3 === 0 && !A['r' + Math.floor(t * 2)]) { A['r' + Math.floor(t * 2)] = true; sfx('tap', { vol: 0.4 }); }
    // the name tag on the carrier
    if (out < 0.4) {
      const L = v.label(); ctx.save(); ctx.globalAlpha = clamp01(1 - out * 4); ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; ctx.fillStyle = '#ffffff';
      roundRect(ctx, L.x - 62, L.y - 92, 124, 36, 10); ctx.fill(); ctx.stroke(); text(ctx, d.name.toUpperCase(), L.x, L.y - 73, { size: 18, color: PAL.terracotta, maxWidth: 110 }); ctx.restore();
    }
    // sniff sniff while being coaxed
    if (out < 0 && t > 1.6) {
      const m = v.at('head'), a = Math.min(1, (t - 1.6) * 3);
      ctx.save(); ctx.globalAlpha = a * (treat ? 1 : 0.7); ctx.translate(Math.min(W - 90, m.x + 90), m.y - 60 - (S.t * 14 % 14)); ctx.rotate(-0.12);
      text(ctx, A.flinchT && S.t - A.flinchT < 0.8 ? 'eep!' : 'sniff sniff', 0, 0, { size: 20, color: PAL.cocoa, stroke: { color: PAL.white, width: 5 } }); ctx.restore();
    }
    if (out > 1.9 && out < 3.0) {
      const h = v.at('head'), a = Math.min(1, (out - 1.9) * 3);
      ctx.save(); ctx.globalAlpha = a; ctx.translate(Math.max(80, h.x - 150), h.y - 30); ctx.rotate(-0.2 + Math.sin(S.t * 14) * 0.08);
      text(ctx, 'wag wag!', 0, 0, { size: 19, color: PAL.coral, stroke: { color: PAL.white, width: 5 } }); ctx.restore();
    }
    // your hand holding out a treat
    if (out < 0.9) {
      const from = treat || (A.lastTreat && out >= 0 ? A.lastTreat : null), hp = from && { x: from.x, y: from.y };
      if (hp) {
        const ang = -Math.PI * 0.82;
        if (out > 0) { hp.x += Math.min(1, out * 3) * 46; hp.y += Math.min(1, out * 3) * 50; } // out of its face as it steps out
        const wx = hp.x + 64, wy = hp.y + 56;
        softArm(ctx, wx + 40, wy + 60, wx + 20, wy + 30, wx, wy, 60, 54, { color: '#7fb3d9', t: S.t, hand: { pose: 'cup', side: 1, size: 96, ang } });
        if (out < 0.6) { ctx.save(); ctx.translate(hp.x, hp.y); ctx.rotate(-0.4); icon(ctx, 'treat', 0, 0, 46); ctx.restore(); }
      } else if (t > 1.6 && out < 0) {
        // hint: a pulsing treat by the door
        const pz = 1 + Math.sin(S.t * 5) * 0.12;
        ctx.save(); ctx.globalAlpha = 0.85; ctx.translate(door.x + 70, door.y + 10); ctx.scale(pz, pz);
        ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.arc(0, 0, 40, 0, 7); ctx.fill(); ctx.strokeStyle = PAL.coral; ctx.lineWidth = 3; ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]);
        icon(ctx, 'treat', 0, 0, 44); ctx.restore();
      }
    }
    // coax meter: a row of paw prints toward the door
    if (out < 0 && t > 1.3) {
      const mx = W / 2, my = H - 210;
      panel(ctx, mx - 170, my - 26, 340, 52, { fill: 'rgba(255,250,240,0.92)', r: 26 });
      for (let i = 0; i < 6; i++) { const f = clamp01(lure * 6 - i); icon(ctx, 'paw', mx - 130 + i * 52, my, 30, f > 0.5 ? PAL.coral : 'rgba(90,61,49,0.2)'); }
    }
    // header
    const cap = t < 0.9 ? 'Someone is in the carrier...' : out < 0 ? (lure < 0.12 ? 'A little nose appears...' : A.flinchT && S.t - A.flinchT < 1.2 ? 'Too fast! Gently...' : lure < 0.6 ? (shy ? `${d.name} is nervous. Keep the treat close...` : `Sniff, sniff. New smells!`) : 'Almost... come on!')
      : out < 1.1 ? `${d.name} steps out!` : out < 1.9 ? 'Nom! A brave first treat.' : out < 2.5 ? `Look, ${d.name}'s tail is wagging!` : `Welcome home, ${d.name}!`;
    panel(ctx, 24, 24, W - 48, 76, { fill: 'rgba(255,250,240,0.94)', r: 26 });
    const back = out < 0; // (it can come out later: the dog page waits)
    text(ctx, cap, back ? W / 2 + 26 : W / 2, 62, { size: 25, color: PAL.terracotta, maxWidth: back ? W - 146 : W - 90 });
    if (back) ui.button(ctx, { id: 'arrive_back', x: 34, y: 36, w: 52, h: 52, icon: 'back', style: 'round', color: PAL.cream, onTap: () => this.onBack() });
    if (out < 0 && t > 1.3) text(ctx, shy ? 'Hold a treat by the door and wait. Tap softly, not fast.' : 'Hold a treat by the door, or tap the carrier gently', W / 2, 122, { size: 16, color: PAL.cocoa, stroke: { color: 'rgba(255,250,240,0.9)', width: 4 }, maxWidth: W - 40 });
    // readiness card slides up once the dog has settled
    const cu = out < 0 ? 0 : ease((out - 2.6) / 0.6);
    if (cu > 0) {
      const ch = 276, cy = H - ch - 16 + (1 - cu) * (ch + 40);
      panel(ctx, 18, cy, W - 36, ch, { fill: PAL.cream, r: 24 });
      text(ctx, d.name, 40, cy + 34, { size: 28, align: 'left' });
      text(ctx, `${breedName(d)} · ${d.sex === 'girl' ? 'girl' : 'boy'} · ${ageLabel(d, now)} · ${stageOf(d, now).label}`, 40, cy + 64, { size: 15, align: 'left', color: PAL.cocoa, maxWidth: W - 80 });
      if (d.need && NEED_INFO[d.need]) chip(ctx, NEED_INFO[d.need].label, W - 38, cy + 18, { align: 'right', color: '#bfe0d6', size: 13, h: 26 });
      const r = readiness(d, now);
      text(ctx, `Forever-home readiness ${r.count}/${r.total}`, 40, cy + 96, { size: 17, align: 'left', color: PAL.terracotta });
      r.checks.forEach((c, i) => { const xx = 40 + i * ((W - 80) / 5); tick(ctx, xx + 14, cy + 130, c.ok, 13, c.p); text(ctx, c.label, xx + 14, cy + 156, { size: 11, color: PAL.cocoa, weight: 700, maxWidth: (W - 80) / 5 - 4 }); });
      if (cu >= 1) {
        ui.button(ctx, { id: 'arrive_home', x: 32, y: cy + ch - 92, w: W * 0.52, h: 70, icon: 'heart', label: `Say hello at home`, size: 18, onTap: () => { s.activeDogId = d.id; game.go('home'); } });
        ui.button(ctx, { id: 'arrive_list', x: W * 0.52 + 44, y: cy + ch - 92, w: W - (W * 0.52 + 76), h: 70, label: 'Readiness', size: 17, style: 'secondary', onTap: () => this.setView('dog', { dogId: d.id }) });
      }
    }
  },

  // ---------- dog detail + readiness checklist ----------
  drawDogView(ctx) {
    const s = st(), now = game.now();
    const d = s.dogs.find(x => x.id === S.dogId);
    if (!d) { this.setView('hub'); return; }
    bg(ctx, '#fdebd5', '#f3d0ad');
    const ph = Math.min(300, H * 0.26);
    S.st.window(ctx, 'view' + d.id, { x: 0, y: 0, w: W, h: ph }, { set: d.status === 'adopted' ? 'sofa' : 'garden', dog: d, pose: 'sit', expression: moodFace(d), wag: (d.personality?.shy > 0.6 && d.bond < 45 ? 0.15 : 0.4) + d.bond / 150, yaw: -0.5 });
    ctx.fillStyle = PAL.cocoa; ctx.fillRect(0, ph - 2, W, 3);
    backBtn(ctx, () => this.setView('hub'));
    ui.toastY = ph - 40; // toasts sit on the photo, never over Mari's tip
    let y = ph + 16;
    const bio = d.backstory || 'A good dog with a big heart.', bioH = Math.max(42, measureWrap(ctx, bio, W - 76, 14, 1.3) + 4); // (as tall as the story needs)
    panel(ctx, 18, y, W - 36, 78 + bioH, { fill: PAL.cream, r: 22 });
    text(ctx, d.name, 38, y + 30, { size: 30, align: 'left' });
    chip(ctx, d.status === 'adopted' ? 'Family' : 'Foster', W - 38, y + 16, { align: 'right', color: d.status === 'adopted' ? PAL.rose : PAL.mint, size: 14, ic: d.status === 'adopted' ? 'heart' : 'house' });
    if (d.need && NEED_INFO[d.need]) chip(ctx, NEED_INFO[d.need].note, W - 20, 26, { align: 'right', color: '#e3f3ee', size: 13, h: 26, ic: 'heart' });
    text(ctx, `${breedName(d)} · ${d.sex === 'girl' ? 'girl' : 'boy'} · ${ageLabel(d, now)} · ${stageOf(d, now).label}`, 38, y + 60, { size: 15, align: 'left', color: PAL.cocoa, maxWidth: W - 80, oneLine: true });
    wrapText(ctx, bio, 38, y + 76, W - 76, { size: 14, color: PAL.ink, lineH: 1.3 });
    y += 92 + bioH;
    const r = readiness(d, now);
    if (d.status === 'adopted') {
      panel(ctx, 18, y, W - 36, 170, { fill: '#ffeef2', r: 22 });
      icon(ctx, 'heart', W / 2, y + 50, 56, PAL.coral);
      text(ctx, `${d.name} is part of your family`, W / 2, y + 100, { size: 22 });
      text(ctx, `Adopted ${timeAgo(now - (d.adoptedAt || now))} · bond ${Math.round(d.bond)}`, W / 2, y + 132, { size: 15, color: PAL.cocoa });
      ui.button(ctx, { id: 'dog_home', x: W / 2 - 130, y: H - 100, w: 260, h: 66, icon: 'house', label: 'Go play at home', onTap: () => { s.activeDogId = d.id; game.go('home'); } });
      return;
    }
    // checklist
    const avail = H - 110 - y;
    const rowH = Math.min(86, (avail - 64) / 5);
    panel(ctx, 18, y, W - 36, 56 + rowH * 5, { fill: PAL.white, r: 22 });
    ring(ctx, 56, y + 30, 18, r.count / r.total, r.ready ? PAL.sage : PAL.coral, `${r.count}`, { lw: 6, size: 16 });
    text(ctx, r.ready ? 'Ready for a forever home!' : 'Forever-home readiness', 86, y + 30, { size: 21, align: 'left', color: r.ready ? PAL.good : PAL.terracotta });
    r.checks.forEach((c, k) => {
      const yy = y + 56 + k * rowH;
      ctx.fillStyle = k % 2 ? 'rgba(251,232,211,0.5)' : 'rgba(255,255,255,0)'; ctx.fillRect(24, yy, W - 48, rowH);
      tick(ctx, 52, yy + rowH / 2, c.ok, 15, c.p);
      icon(ctx, c.icon, 88, yy + rowH / 2 - (rowH > 70 ? 12 : 0), 22);
      text(ctx, c.label, 108, yy + (rowH > 70 ? 22 : rowH / 2 - 8), { size: 18, align: 'left' });
      text(ctx, c.detail, W - 40, yy + (rowH > 70 ? 22 : rowH / 2 - 8), { size: 14, align: 'right', color: c.ok ? PAL.good : PAL.cocoa, maxWidth: 190 });
      if (!c.ok) {
        bar(ctx, 108, yy + (rowH > 70 ? 38 : rowH / 2 + 4), W - 150, 10, c.p, PAL.butter);
        if (rowH > 70) text(ctx, c.hint, 108, yy + 64, { size: 13, align: 'left', color: PAL.terracotta, weight: 700, maxWidth: W - 150, oneLine: true });
      } else text(ctx, 'Done!', 108, yy + (rowH > 70 ? 48 : rowH / 2 + 10), { size: 14, align: 'left', color: PAL.good });
    });
    const tipY = y + 56 + rowH * 5 + 18, tipH = H - 110 - tipY;
    if (tipH > 90) {
      const todo = r.checks.find(c => !c.ok);
      panel(ctx, 18, tipY, W - 36, Math.min(150, tipH), { fill: '#eaf5ec', r: 22 });
      S.st.window(ctx, 'tip', { x: 30, y: tipY + 12, w: 98, h: Math.min(150, tipH) - 24, r: 16 }, { set: 'kennel', mari: true, bust: true });
      text(ctx, 'Tip from Mari', 140, tipY + 28, { size: 17, align: 'left', color: PAL.good });
      wrapText(ctx, r.ready ? `${d.name} is ready! Meet the families, adopt ${d.name} yourself, or simply wait. Every choice is a good one.` : todo.hint, 140, tipY + 46, W - 180, { size: 15, lineH: 1.3 });
    }
    // actions
    const by = H - 96;
    if (r.ready) {
      if (!d.applicants.length) { d.applicants = pickApplicants(s, d, now); d.applicantsAt = now; }
      ui.button(ctx, { id: 'dog_meet', x: 24, y: by, w: W * 0.56, h: 70, icon: 'house', label: `Meet families (${d.applicants.length})`, size: 19, color: PAL.sage, onTap: () => this.setView('apply', { dogId: d.id }) });
    } else ui.button(ctx, { id: 'dog_care', x: 24, y: by, w: W * 0.56, h: 70, icon: 'heart', label: 'Care at home', size: 19, onTap: () => { s.activeDogId = d.id; game.go('home'); } });
    ui.button(ctx, { id: 'dog_adopt', x: W * 0.56 + 36, y: by, w: W - (W * 0.56 + 60), h: 70, label: 'Adopt myself', size: 17, style: 'secondary', color: PAL.rose, onTap: () => this.confirmAdopt(d) });
  },

  // ---------- applicants with match % ----------
  drawApply(ctx) {
    const s = st(), now = game.now();
    const d = s.dogs.find(x => x.id === S.dogId);
    if (!d) { this.setView('hub'); return; }
    bg(ctx, '#e9f4e6', '#f6dcc0');
    backBtn(ctx, () => this.leaveApply());
    text(ctx, `Families for ${d.name}`, 100, 46, { size: 27, align: 'left', color: PAL.terracotta, stroke: { color: PAL.white, width: 6 }, maxWidth: W - 230 });
    text(ctx, 'Pick the best match, or wait. No rush!', 100, 80, { size: 15, align: 'left', color: PAL.cocoa, maxWidth: W - 226, oneLine: true });
    S.st.window(ctx, 'who', { x: W - 116, y: 18, w: 96, h: 98, r: 48 }, { set: 'garden', dog: d, pose: 'sit', expression: 'curious', wag: 0.9, yaw: -0.25, close: true });
    ctx.lineWidth = 3; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, W - 116, 18, 96, 98, 48); ctx.stroke();
    const top = 128, bottom = H - 104, gap = 12;
    const apps = d.applicants.map(a => FAMILY_BY_ID[a.family]).filter(Boolean).sort((a, b) => matchFor(d, b, now).pct - matchFor(d, a, now).pct); // best match first
    const ch = Math.min(280, (bottom - top - gap * (apps.length - 1)) / Math.max(1, apps.length));
    const best = Math.max(...apps.map(f => matchFor(d, f, now).pct));
    apps.forEach((fam, i) => {
      const y = top + i * (ch + gap), m = matchFor(d, fam, now);
      const isBest = m.pct === best;
      const appear = Math.min(1, Math.max(0, S.viewT * 3 - i * 0.4));
      ctx.save(); ctx.globalAlpha = appear; ctx.translate((1 - appear) * 60, 0);
      panel(ctx, 14, y, W - 28, ch, { fill: isBest ? '#fff6dc' : PAL.cream, r: 22 });
      const pw = 172, pr = { x: 24, y: y + 10, w: pw, h: ch - 20 };
      if (appear >= 1) S.st.window(ctx, 'fam' + fam.id, { x: pr.x, y: pr.y, w: pr.w, h: pr.h, r: 16 }, { set: { cottage: 'beach', farm: 'field', boat: 'canal', flat: 'park', loft: 'park' }[fam.home] || 'garden', home: fam.home, people: fam.members, pets: fam.pets, wave: true, key: fam.id });
      else { ctx.fillStyle = '#fbe3c6'; roundRect(ctx, pr.x, pr.y, pr.w, pr.h, 16); ctx.fill(); }
      ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, pr.x, pr.y, pr.w, pr.h, 16); ctx.stroke();
      const x = pr.x + pw + 12, rw = W - 28 - x - 96;
      text(ctx, fam.name, x, y + 26, { size: 20, align: 'left', maxWidth: rw + 10 });
      drawHome(ctx, fam.home, x + 16, y + 54, 0.8);
      const kids = kidsOf(fam);
      text(ctx, `${HOMES[fam.home]}${kids ? ` · ${kids} kid${kids > 1 ? 's' : ''}` : ''}`, x + 42, y + 53, { size: 13, align: 'left', color: PAL.cocoa, maxWidth: rw - 26, weight: 700, oneLine: true });
      let px = x + 4;
      text(ctx, 'Active', x, y + 76, { size: 12, align: 'left', color: PAL.cocoa, weight: 700 });
      const ax = x + ctx.measureText('Active').width + 12;
      for (let k = 0; k < 5; k++) { ctx.fillStyle = k < Math.round(fam.activity * 5) ? PAL.coral : 'rgba(90,61,49,0.15)'; ctx.beginPath(); ctx.arc(ax + k * 13, y + 76, 4.5, 0, 7); ctx.fill(); }
      if (fam.pets.length) text(ctx, `+ ${fam.pets.join(' & ')}`, ax + 62, y + 76, { size: 12, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: W - 108 - ax - 62, oneLine: true });
      const wy = y + 90, wh = Math.min(30, (ch - 96) / m.wishes.length); // all the wishes, always: the quote gives way first
      m.wishes.forEach((w, k) => {
        const yy = wy + k * wh;
        const okc = w.score >= 0.75 ? PAL.mint : w.score >= 0.4 ? '#fff0c2' : '#f8d9d2';
        chip(ctx, w.label, x, yy, { color: okc, size: 13, h: 24 });
        ctx.font = font(13); const cw = ctx.measureText(w.label).width + 20;
        text(ctx, w.score >= 0.75 ? '✓' : w.score >= 0.4 ? '~' : '✗', x + cw + 12, yy + 13, { size: 16, color: w.score >= 0.75 ? PAL.good : w.score >= 0.4 ? '#b8862b' : PAL.terracotta });
      });
      const qy = wy + m.wishes.length * wh + 4, quote = `"${fam.blurb}"`;
      const qw = [rw + 84, rw - 14].find((ww, k) => qy + measureWrap(ctx, quote, ww, 12, 1.3, 700) < y + ch - (k ? 8 : 60));
      if (qw) wrapText(ctx, quote, x, qy, qw, { size: 12, color: PAL.cocoa, lineH: 1.3, weight: 700 });
      // match ring + choose
      const mc = m.pct >= 80 ? '#5fae74' : m.pct >= 60 ? '#e9a23b' : PAL.coral;
      ring(ctx, W - 66, y + 54, 34, m.pct / 100 * Math.min(1, S.viewT * 1.5), mc, `${Math.round(m.pct * Math.min(1, S.viewT * 1.5))}%`, { lw: 9, size: 20 });
      text(ctx, isBest ? 'Best match' : 'match', W - 66, y + 104, { size: 12, color: isBest ? PAL.good : PAL.cocoa, maxWidth: 88, oneLine: true });
      ctx.restore();
      ui.button(ctx, { id: 'choose_' + i, x: W - 124, y: y + ch - 56, w: 100, h: 44, label: 'Choose', name: `Choose ${fam.name}, ${Math.round(m.pct)}% match`, size: 18, color: isBest ? PAL.sage : undefined, onTap: () => this.confirmSend(d, fam, m) });
    });
    ui.button(ctx, { id: 'apply_wait', x: 24, y: H - 88, w: 200, h: 64, label: 'Wait for now', size: 19, style: 'secondary', onTap: () => this.setView('hub') });
    ui.button(ctx, { id: 'apply_adopt', x: 240, y: H - 88, w: W - 264, h: 64, icon: 'heart', label: 'Adopt myself', size: 19, color: PAL.rose, onTap: () => this.confirmAdopt(d) });
  },

  // ---------- farewell: a last cuddle -> the dog runs to its family and into their home -> a gentle thank-you ----------
  drawFarewell(ctx) {
    const res = S.result; if (!res || !S.fw) return this.setView('hub');
    const ph = S.fw.phase;
    if (ph === 'cuddle') this.drawCuddle(ctx, res);
    else if (ph === 'walk') this.drawGoHome(ctx, res);
    else this.drawThanks(ctx, res);
  },

  // Shared petting for the two big moments (farewell cuddle + adoption hug).
  petStroke(o, p) {
    const d = o.ptr ? Math.hypot(p.x - o.ptr.x, p.y - o.ptr.y) : 0;
    o.ptr = { x: p.x, y: p.y, at: S.t };
    o.dist += d; o.petT = S.t;
    o.leanTarget = Math.max(-1, Math.min(1, (p.x - S.stage.v.at('head').x) / 140));
    if (o.dist > 90) {
      o.dist = 0;
      S.fx.burst(p.x, p.y - 12, 1, 'heart', { size: 22, speed: 90, gravity: -40, life: 1.1 });
      if (Math.random() < 0.18) sfx('heart', { vol: 0.45 });
    }
    return d;
  },
  lick(o, x, y) {
    o.lickT = S.t; o.licks = (o.licks || 0) + 1;
    sfx('lick'); S.fx.burst(x, y, 6, 'heart', { size: 24, speed: 200 });
  },

  // --- 1. one last cuddle ---
  fwDown(p) {
    const fw = S.fw, v = S.stage?.v;
    if (fw.phase !== 'cuddle' || !v) return;
    if (v.hit(p)) { fw.petting = true; fw.ptr = { x: p.x, y: p.y, at: S.t }; fw.dist = 0; }
  },
  fwMove(p) {
    const fw = S.fw;
    if (!fw.petting) { fw.ptr = { x: p.x, y: p.y, at: S.t }; return; }
    const d = this.petStroke(fw, p);
    this.addLove(fw, d / 1500);
  },
  fwTap(p) {
    const fw = S.fw; if (fw.phase !== 'cuddle') return;
    S.fx.burst(p.x, p.y - 10, 4, 'heart', { size: 22 }); fw.petT = S.t; sfx('heart', { vol: 0.5 });
    this.addLove(fw, 0.07);
  },
  addLove(fw, v) {
    const before = fw.love;
    fw.love = Math.min(1, fw.love + v);
    for (const th of [0.3, 0.65]) if (before < th && fw.love >= th) { const m = S.stage.v.at('mouth'); this.lick(fw, m.x, m.y); }
    if (!fw.full && fw.love >= 1) {
      fw.full = true; fw.fullT = S.t;
      S.fx.burst(W / 2, H * 0.4, 26, 'heart', { size: 30, speed: 380, spread: Math.PI * 2 });
      sfx('bark', { size: 0.5, variant: 'arf' });
    }
  },
  // 0..1 trust during the goodbye: shy dogs start wary and visibly warm up as you stroke them
  warmth(o) {
    const dog = S.result?.dog;
    if (!dog || !(dog.personality?.shy > 0.6)) return 1;
    return clamp01(0.12 + (o.love ?? 0.5) * 1.7);
  },
  // your hand under the finger while stroking: fingertips at the touch point
  drawPetHand(ctx, o) {
    if (!o.ptr || S.t - o.ptr.at > 0.6) return;
    const a = clamp01(1 - (S.t - o.ptr.at - 0.35) * 4) * (o.petting ? 1 : 0.8);
    if (a <= 0) return;
    const s = 128, ang = -Math.PI / 2 - 0.3 + Math.sin(S.t * 6) * 0.05 * (o.petting ? 1 : 0);
    const wx = o.ptr.x - Math.cos(ang) * s * 0.82, wy = o.ptr.y - Math.sin(ang) * s * 0.82;
    const bx = wx - Math.cos(ang) * 30, by = wy - Math.sin(ang) * 30;
    ctx.save(); ctx.globalAlpha = a;
    softArm(ctx, bx, by, (bx + wx) / 2, (by + wy) / 2, wx, wy, 58, 54, { color: '#7fb3d9', t: S.t, hand: { pose: 'stroke', side: -1, size: s, ang } });
    ctx.restore();
  },
  drawCuddle(ctx, res) {
    const { dog, family: fam } = res, fw = S.fw, now = game.now(), t = S.t;
    const pet = S.t - fw.petT < 0.45, licking = S.t - fw.lickT < 0.7;
    const ptr = fw.ptr && S.t - fw.ptr.at < 1.5 ? { x: fw.ptr.x, y: fw.ptr.y } : null;
    const warm = this.warmth(fw), shy = warm < 1 || (dog.personality?.shy > 0.6);
    const nuzzle = !fw.petting && fw.love > 0.3 && S.t - fw.petT > 1.2 && warm > 0.6;
    const exp = licking ? 'excited' : pet ? (warm < 0.3 ? 'neutral' : 'blissful') : nuzzle ? (Math.sin(S.t * 1.7) > -0.2 ? 'blissful' : 'happy')
      : warm < 0.3 ? 'neutral' : warm < 0.65 ? 'curious' : 'happy';
    // trust moment for shy dogs
    // golden-hour garden at your place: it leans into your hand and wags harder as the love fills up
    const lastHand = fw.ptr ? { x: fw.ptr.x, y: fw.ptr.y } : null;
    const v = this.onStage('cuddle', nw => createCuddle(dog, nw), q => q.sync({ petting: fw.petting, ptr: fw.ptr, expression: exp,
      wag: fw.petting && warm > 0.3 ? 1 : (0.1 + 0.9 * warm) * (0.6 + fw.love * 0.4), look: ptr || (nuzzle ? lastHand : null), lean: fw.lean }));
    const head = v.at('head');
    if (shy && warm >= 0.65 && !fw.warmed) { fw.warmed = true; fw.warmT = S.t; S.fx.burst(head.x, head.y, 14, 'heart', { size: 26, speed: 260 }); sfx('whimper', { vol: 0.6 }); }
    this.drawPetHand(ctx, fw);
    if (fw.warmT && S.t - fw.warmT < 2) {
      const u = S.t - fw.warmT; ctx.save(); ctx.globalAlpha = clamp01((2 - u) * 2); ctx.translate(W / 2, 170 - u * 20); ctx.scale(1 + Math.max(0, 0.3 - u) , 1 + Math.max(0, 0.3 - u));
      text(ctx, `${dog.name} trusts you!`, 0, 0, { size: 30, color: PAL.coral, stroke: { color: PAL.white, width: 7 } }); ctx.restore();
    }
    if (nuzzle && Math.sin(S.t * 1.7) > 0.9 && !fw.nzT) fw.nzT = S.t;
    if (fw.nzT && S.t - fw.nzT < 1.1) { const u = S.t - fw.nzT; ctx.save(); ctx.globalAlpha = clamp01((1.1 - u) * 3); ctx.translate(Math.min(W - 70, head.x + 150), head.y - 40 - u * 16); ctx.rotate(0.12);
      text(ctx, 'nuzzle', 0, 0, { size: 24, color: PAL.terracotta, stroke: { color: PAL.white, width: 6 } }); ctx.restore(); } else if (fw.nzT && S.t - fw.nzT > 3.5) fw.nzT = 0;
    if (licking) {
      const a = Math.min(1, (0.7 - (S.t - fw.lickT)) * 3);
      ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2 + 120, 240); ctx.rotate(-0.15);
      text(ctx, 'lick!', 0, 0, { size: 34, color: PAL.coral, stroke: { color: PAL.white, width: 7 } }); ctx.restore();
    }
    // header
    text(ctx, 'One last cuddle', W / 2, 62, { size: 38, color: PAL.terracotta, stroke: { color: PAL.white, width: 8 } });
    text(ctx, fw.full ? `${dog.name} will never forget you.` : shy && warm < 0.65 ? `${dog.name} is shy. Slow, gentle strokes...` : `Stroke ${dog.name} to say goodbye`, W / 2, 106, { size: 20, color: PAL.ink, stroke: { color: 'rgba(255,255,255,0.85)', width: 5 } });
    // love meter: five hearts
    const my = H - 196; ui.toastY = my - 64; // (messages stay above the hearts)
    panel(ctx, W / 2 - 170, my - 30, 340, 84, { fill: 'rgba(255,250,240,0.92)', r: 24 });
    for (let i = 0; i < 5; i++) {
      const f = clamp01(fw.love * 5 - i), x = W / 2 - 120 + i * 60, pulse = f >= 1 && fw.full ? 1 + Math.sin(S.t * 6 + i) * 0.08 : 1;
      icon(ctx, 'heart', x, my - 2, 40 * pulse, 'rgba(90,61,49,0.15)');
      if (f > 0) { ctx.save(); ctx.beginPath(); ctx.rect(x - 22, my - 22 + 44 * (1 - f), 44, 44 * f); ctx.clip(); icon(ctx, 'heart', x, my - 2, 40 * pulse, PAL.coral); ctx.restore(); }
    }
    text(ctx, fw.full ? `${fam.name} ${fam.members.length > 1 ? 'are' : 'is'} waiting at the gate` : `${fam.name} ${fam.members.length > 1 ? 'are' : 'is'} on the way`, W / 2, my + 36, { size: 15, color: PAL.cocoa, maxWidth: 320 });
    const bob = fw.full ? Math.sin(S.t * 4) * 3 : 0;
    const canWave = fw.love >= 0.2; // at least one full heart of cuddling first
    ui.button(ctx, { id: 'farewell_wave', x: W / 2 - 150, y: H - 92 - bob, w: 300, h: 70, icon: 'heart', label: canWave ? 'Wave goodbye' : `Cuddle ${dog.name} first`, disabled: !canWave, style: fw.full ? 'primary' : 'secondary', color: fw.full ? PAL.coral : undefined,
      onTap: () => { fw.phase = 'walk'; fw.phaseT = 0; fw.tl = 0; fw.petting = false; S.hearted = false; sfx('bark', { size: 0.5, variant: 'arf' }); ui.resetButtons(); } });
  },

  // --- 2. the walk home. The named kid hugs the dog; the family goes in one at a time (at the right size for
  // the doorway); the dog stops on the doorstep and looks back at you until you wave; then it trots in, the
  // lights come on, and when you wave at the window its face pops up behind the glass. ---
  drawGoHome(ctx, res) {
    const { dog, family: fam } = res, fw = S.fw, t = fw.tl;
    const v = this.onStage('home', nw => createGoHome(dog, fam, nw), (q, dt) => q.sync({ t, waveAt: fw.waveAt, closedAt: fw.closedAt, winAt: fw.winAt, lookBack: S.t - fw.lookBackT < 1.1 }, dt));
    const T = v.T, hugName = fam.members[v.hi].n || 'everyone', allIn = fw.closedAt != null, head = v.at('head');
    if (v.dogIn && !fw.dogIn) { fw.dogIn = true; fw.closedAt = t + 0.1; sfx('bark', { size: 0.4, vol: 0.35 }); }
    if (t >= T.dogAt + 0.5 && !fw.whined) { fw.whined = true; sfx('whine', { vol: 0.5, size: 0.5 }); }
    if (t >= T.HUG && !S.hearted) { S.hearted = true; S.fx.burst(head.x, head.y - 30, 16, 'heart', { size: 26 }); sfx('bark', { size: 0.5, variant: 'arf', count: 2 }); }
    if (t > T.HUG && t < T.dogStart && Math.random() < 0.05) S.fx.burst(head.x + (Math.random() - 0.5) * 80, head.y - 30, 1, 'heart', { size: 18, speed: 80 });
    if (fw.winAt != null) { // its face pops up at the lit window
      const p = t - fw.winAt;
      if (p > 0.8 && !fw.winPop) { fw.winPop = true; S.fx.burst(head.x, head.y - 60, 14, 'heart', { size: 26, speed: 220 }); sfx('bark', { size: 0.5, variant: 'arf', count: 2 }); }
      if (p > 0.8 && p < 2.8) { const q = v.win(); ctx.save(); ctx.globalAlpha = clamp01((2.8 - p) * 2); ctx.translate(Math.min(W - 110, q.x - 20), q.y - 26); ctx.rotate(-0.15); text(ctx, 'woof!', 0, 0, { size: 34, color: PAL.coral, align: 'left', stroke: { color: PAL.white, width: 8 } }); ctx.restore(); }
    }
    if (allIn && t > fw.closedAt + 0.4 && !fw.closePop) { fw.closePop = true; sfx('pop'); }
    if (allIn && t - fw.closedAt > 0.6 && !fw.homeHeart) { fw.homeHeart = true; const q = v.roof(); S.fx.burst(q.x, q.y, 10, 'heart', { size: 28, speed: 160 }); sfx('heart'); }
    // ---- your arm waving from the bottom of the screen ----
    const wt = S.t - fw.waveT;
    if (wt < 1.5) {
      const a = clamp01(Math.min(wt * 6, (1.5 - wt) * 4)), sw = Math.sin(wt * 13) * 26;
      ctx.save(); ctx.globalAlpha = a;
      softArm(ctx, 40, H + 60, 70, H - 120, 120 + sw, H - 250, 76, 58, { color: '#7fb3d9', t: S.t, hand: { pose: 'open', side: 1, size: 100, ang: -Math.PI / 2 + sw / 90, wiggle: 1 } });
      ctx.restore();
    }
    // ---- banner + caption ----
    const pop = Math.min(1, fw.phaseT * 3);
    const atDoor = t >= T.dogAt + 0.5 && !fw.dogIn;
    ctx.save(); ctx.translate(W / 2, 66); ctx.scale(pop, pop);
    panel(ctx, -205, -36, 410, 72, { fill: allIn ? PAL.sage : PAL.coral, r: 36 });
    text(ctx, allIn ? `${dog.name} is home.` : `Goodbye, ${dog.name}!`, 0, 2, { size: 32, color: PAL.white, stroke: { color: PAL.cocoa, width: 5 }, maxWidth: 380 });
    ctx.restore();
    const he = dog.sex === 'girl' ? 'she' : 'he', His = dog.sex === 'girl' ? 'Her' : 'His';
    const cap = fw.winAt != null ? `There ${he} is! ${fam.name} ${fam.members.length > 1 ? 'have' : 'has'} a new best friend.`
      : allIn ? `The door closes and the lights come on. Wave at the window!`
      : fw.waveAt != null ? `${dog.name} waves back with a paw... and trots inside.`
      : atDoor ? `${dog.name} stops at the door and looks back at you.`
      : t < T.HUG ? `${dog.name} runs to ${fam.name}...`
      : t < T.IN ? `...and ${hugName} gets the first hug.`
      : fam.members.length > 1 ? `${fam.name} head inside, one by one. ${dog.name} follows ${hugName}...` : `${fam.name} heads inside. ${dog.name} follows...`;
    const cy = H - 190;
    panel(ctx, 30, cy, W - 60, 74, { fill: 'rgba(255,250,240,0.95)', r: 24 });
    wrapText(ctx, cap, W / 2, cy + (cap.length > 46 ? 12 : 24), W - 110, { size: 18, align: 'center', lineH: 1.3 });
    // ---- buttons ----
    const bob = Math.sin(S.t * 4) * 3;
    if (fw.winAt != null) {
      if (t - fw.winAt > 1.1) ui.button(ctx, { id: 'farewell_next', x: W / 2 - 150, y: H - 92, w: 300, h: 70, icon: 'heart', label: 'Continue', onTap: () => { fw.phase = 'thanks'; fw.phaseT = 0; this.endStage(); sfx('mail'); ui.resetButtons(); } });
    } else if (allIn) {
      if (t - fw.closedAt > 1.1) ui.button(ctx, { id: 'farewell_window', x: W / 2 - 150, y: H - 92 - bob, w: 300, h: 70, icon: 'heart', label: 'Wave at the window', color: PAL.butter, onTap: () => { fw.waveT = S.t; fw.winAt = t; sfx('tap'); } });
    } else if (atDoor && fw.waveAt == null) {
      ui.button(ctx, { id: 'farewell_wave2', x: W / 2 - 150, y: H - 92 - bob, w: 300, h: 70, icon: 'heart', label: `Wave goodbye`, color: PAL.coral, onTap: () => {
        fw.waveT = S.t; fw.waveAt = fw.tl; sfx('bark', { size: 0.5, variant: 'arf' }); S.fx.burst(head.x, head.y, 10, 'heart', { size: 24, speed: 200 }); } });
    } else if (fw.waveAt == null) {
      ui.button(ctx, { id: 'farewell_wave2', x: W / 2 - 150, y: H - 92, w: 300, h: 70, icon: 'heart', label: `Wave to ${dog.name}`, style: 'secondary', color: PAL.butter, onTap: () => {
        fw.waveT = S.t; fw.lookBackT = S.t; sfx('bark', { size: 0.5, variant: 'woof' }); S.fx.burst(head.x, head.y, 6, 'heart', { size: 22 }); } });
    }
  },

  // --- 3. a gentle thank-you card (rewards live here, after the goodbye) ---
  drawThanks(ctx, res) {
    const { dog, family: fam, match, rewards: rw, levelUp } = res, t = S.fw.phaseT, now = game.now();
    bg(ctx, '#fdebd5', '#f6d5b2');
    const pop = ease(t * 2.5);
    const phh = Math.min(420, H - 540), off = Math.max(0, (H - 110 - (phh + 62 + 370)) / 2 - 24);
    ctx.save(); ctx.globalAlpha = pop; ctx.translate(0, (1 - pop) * 30);
    // a first family photo
    ctx.translate(0, off);
    polaroid(ctx, W / 2, 34 + phh / 2, Math.min(W - 70, phh * 1.08), phh, -0.035, (c, x, y, w, h) => S.st.photo(c, 'thx' + dog.id, x, y, w, h, photoSpec(dog, now, 'garden', 'sit', fam)),
      `${dog.name} & ${fam.name}`, { pin: PAL.coral, captionSize: 16 });
    const cy = phh + 62;
    letterPaper(ctx, 30, cy, W - 60, 370);
    text(ctx, `Thank you, ${st().playerName || 'friend'}`, W / 2, cy + 38, { size: 28, color: PAL.terracotta });
    wrapText(ctx, `Because of you, ${dog.name} has a family. ${fam.name} sent a donation to ${RESCUE.name} to say thanks, and they promise to write as ${dog.name} grows.`,
      W / 2, cy + 66, W - 130, { size: 17, align: 'center', lineH: 1.4 });
    text(ctx, `${match}% match${match >= 85 ? ' · a perfect fit' : match >= 65 ? ' · a great fit' : ''}`, W / 2, cy + 176, { size: 17, color: match >= 80 ? PAL.good : PAL.terracotta });
    ctx.restore();
    const items = [['coin', `+${rw.coins}`, 'donation'], ['paw', `+${rw.pawPoints}`, 'paw points'], ['star', `+${rw.stars}`, 'foster star' + (rw.stars > 1 ? 's' : '')]];
    items.forEach(([ic, v, lb], i) => {
      const a = clamp01((t - 0.7 - i * 0.3) * 3);
      const x = W / 2 + (i - 1) * 146, y = cy + 250 + off;
      ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.scale(0.6 + 0.4 * ease(a), 0.6 + 0.4 * ease(a));
      panel(ctx, -62, -36, 124, 80, { fill: PAL.white, r: 18, shadow: false });
      icon(ctx, ic, 0, -12, 30); text(ctx, v, 0, 16, { size: 21 }); text(ctx, lb, 0, 34, { size: 11, color: PAL.cocoa, weight: 700 });
      ctx.restore();
      if (a > 0 && !S.fw['sp' + i]) { S.fw['sp' + i] = true; S.fx.burst(x, y, 6, 'sparkle', { size: 14, speed: 140 }); sfx('coin', { vol: 0.5 }); }
    });
    if (levelUp && t > 1.8) {
      const a = clamp01((t - 1.8) * 3);
      ctx.save(); ctx.globalAlpha = a;
      panel(ctx, 50, cy + off + 304, W - 100, 50, { fill: PAL.butter, r: 25 });
      icon(ctx, 'star', 82, cy + off + 329, 28, PAL.coral);
      text(ctx, `New title: ${levelUp.title}!`, W / 2 + 14, cy + off + 330, { size: 19 });
      ctx.restore();
      if (!S.fw.lv) { S.fw.lv = true; sfx('levelup'); }
    }
    ui.button(ctx, { id: 'farewell_ok', x: W / 2 - 150, y: H - 92, w: 300, h: 70, icon: 'heart', label: 'See you soon!', onTap: () => this.setView('hub', { tab: 'alumni' }) });
  },

  // ---------- adopt-myself: call the dog, it leaps into your arms, you put on its collar ----------
  adDown(p) {
    const ad = S.ad, v = S.stage?.v; if (!v) return;
    if (ad.phase === 'call') { ad.phase = 'run'; ad.pt = 0; sfx('bark', { size: 0.5, variant: 'arf', count: 2 }); return; }
    if (ad.phase === 'arms' && ad.collarBox && p.x > ad.collarBox.x && p.x < ad.collarBox.x + ad.collarBox.w && p.y > ad.collarBox.y && p.y < ad.collarBox.y + ad.collarBox.h) return this.placeCollar();
    if ((ad.phase === 'arms' || ad.phase === 'cert') && v.hit(p)) {
      if (ad.phase === 'arms' && !ad.collarT && ad.neck && Math.hypot(p.x - ad.neck.x, p.y - ad.neck.y) < 70) return this.placeCollar();
      ad.petting = true; ad.ptr = { x: p.x, y: p.y, at: S.t }; ad.dist = 0;
    }
  },
  adMove(p) {
    const ad = S.ad;
    if (!ad.petting) return;
    const before = ad.stroke || 0;
    ad.stroke = before + this.petStroke(ad, p);
    if (Math.floor(ad.stroke / 600) > Math.floor(before / 600)) { const m = S.stage.v.at('mouth'); this.lick(ad, m.x, m.y); }
  },
  adTap(p) { S.fx.burst(p.x, p.y - 10, 4, 'heart', { size: 22 }); S.ad.petT = S.t; sfx('heart', { vol: 0.5 }); },
  placeCollar() {
    const ad = S.ad; if (ad.collarT != null) return;
    ad.collarT = S.t; sfx('whoosh');
  },
  drawAdopt(ctx) {
    const res = S.result; if (!res || !S.ad) return this.setView('hub');
    const dog = res.dog, ad = S.ad, t = S.t;
    if (ad.phase === 'run' && ad.pt > 0.95) { ad.phase = 'arms'; ad.pt = 0; ad.landed = true; }
    const p = ad.phase, u = ad.pt, held = p === 'arms' || p === 'cert';
    const certUp = p === 'cert' ? ease(u / 0.6) : 0;
    const pet = S.t - ad.petT < 0.45, licking = S.t - ad.lickT < 0.7, nzB = ad.nuzzle && Math.sin(S.t * 1.7) > -0.2;
    const ptr = held && ad.ptr && S.t - ad.ptr.at < 1.5 ? ad.ptr : null;
    const v = this.onStage('adopt', nw => createAdopt(dog, nw), (q, dt) => q.sync({ phase: p, pt: u, petting: ad.petting, ptr: ad.ptr, lean: ad.lean, cert: certUp, wag: 1,
      expression: held && !licking && (pet || nzB) && p !== 'cert' ? 'blissful' : 'excited', look: ptr || (ad.nuzzle ? ad.ptr : null) }, dt));
    const head = v.at('head');
    if (ad.landed) { ad.landed = false; S.fx.burst(W / 2, head.y, 40, 'confetti', { colors: CONFETTI, speed: 480, spread: Math.PI * 1.8, size: 18, life: 2.4 }); S.fx.burst(W / 2, head.y, 14, 'heart', { size: 28, speed: 300 }); sfx('success'); }
    if (p === 'call') {
      const b = 1 + Math.sin(t * 5) * 0.06, f = v.at('base');
      ctx.save(); ctx.translate(W / 2, Math.min(H - 80, f.y + 80)); ctx.scale(b, b);
      chip(ctx, `Tap to call ${dog.name}!`, 0, -18, { align: 'center', color: PAL.white, size: 20, h: 40, ic: 'heart' });
      ctx.restore();
    }
    if (held) {
      const nk = v.at('collar'), side = v.side(), collarOn = ad.collarT != null && S.t - ad.collarT > 0.5;
      ad.neck = { x: nk.x, y: nk.y };
      // your arms come up from the bottom of the screen: soft knitted sleeves, hands cupped round the dog's sides
      if (certUp < 1) {
        const squeeze = Math.sin(S.t * 2.2) * 4, drop = certUp * 260;
        for (const sx of [-1, 1]) {
          const wx = (sx < 0 ? side.l - 14 : side.r + 14) - sx * squeeze, wy = side.y + drop;
          softArm(ctx, W / 2 + sx * W * 0.5, H + 70 + drop, wx + sx * 46, wy + 130, wx, wy, 96, 72,
            { color: sx < 0 ? '#86b8de' : '#7aaed6', cuff: '#cfe3f3', t: S.t, hand: { pose: 'cup', side: -sx, size: 104, ang: sx < 0 ? -0.3 : Math.PI + 0.3 } });
        }
      }
      this.drawPetHand(ctx, ad);
      if (licking) { const a = clamp01((0.7 - (S.t - ad.lickT)) * 3); ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2 + 130, 230); ctx.rotate(-0.15); text(ctx, 'lick!', 0, 0, { size: 34, color: PAL.coral, stroke: { color: PAL.white, width: 7 } }); ctx.restore(); }
      // the collar: floats above, tap it and it settles round the neck (from then on the dog really wears it)
      const home = { x: W / 2, y: 206 }, since = ad.collarT == null ? -1 : S.t - ad.collarT;
      v.collar({ show: since < 0.7, x: home.x, y: home.y + Math.sin(t * 3) * 6, u: ease(since / 0.5) });
      if (!collarOn) {
        ad.collarBox = { x: home.x - 90, y: home.y - 50, w: 180, h: 110 };
        if (ad.collarT == null && p === 'arms' && u > 0.6) {
          const b = 1 + Math.sin(t * 5) * 0.05;
          ctx.save(); ctx.translate(W / 2, 112); ctx.scale(b, b);
          chip(ctx, `Tap the collar to put it on ${dog.name}`, 0, -18, { align: 'center', color: PAL.white, size: 18, h: 38, ic: 'collar' });
          ctx.restore();
        }
      } else if (!ad.clicked) {
        ad.clicked = true; ad.phase = 'cert'; ad.pt = 0;
        dog.accessory = 'collar_red'; v.wearCollar(); game.save();
        S.fx.burst(ad.neck.x, ad.neck.y, 12, 'sparkle', { size: 20, speed: 260, spread: Math.PI * 2 });
        S.fx.burst(W / 2, 200, 60, 'confetti', { colors: CONFETTI, speed: 520, spread: Math.PI * 1.8, size: 20, life: 2.6 });
        sfx('unlock'); sfx('bark', { size: 0.5, variant: 'arf', count: 2 });
      }
    }
    // title
    const tp = Math.min(1, ad.pt * 2.5), bounce = 1 + Math.sin(Math.min(1, ad.pt * 2.5) * Math.PI) * 0.15;
    const title = p === 'call' || p === 'run' ? 'Open your arms!' : p === 'arms' ? `Hello, ${dog.name}!` : 'Forever yours!';
    ctx.save(); ctx.translate(W / 2, 66); if (p !== 'call') ctx.scale(tp * bounce + (1 - tp), tp * bounce + (1 - tp));
    text(ctx, title, 0, 0, { size: 44, color: PAL.coral, stroke: { color: PAL.white, width: 10 }, maxWidth: W - 40 });
    ctx.restore();
    if (p === 'cert') {
      const chh = 300, cy = H - 116 - chh * certUp;
      panel(ctx, 30, cy, W - 60, chh, { fill: '#fffaf0', r: 16 });
      ctx.strokeStyle = PAL.butter; ctx.lineWidth = 6; roundRect(ctx, 42, cy + 12, W - 84, chh - 24, 10); ctx.stroke();
      text(ctx, 'Certificate of Adoption', W / 2, cy + 48, { size: 24, color: PAL.terracotta });
      wrapText(ctx, `${dog.name} the ${breedName(dog).toLowerCase()} has found a forever home with ${st().playerName || 'you'}. Signed with love by everyone at ${RESCUE.name}.`, W / 2, cy + 74, W - 140, { size: 17, align: 'center', lineH: 1.35 });
      const stampA = clamp01((u - 0.9) * 4);
      if (stampA > 0) {
        const sx = W - 128, sy = cy + chh - 92;
        ctx.save(); ctx.globalAlpha = stampA * 0.9; ctx.translate(sx, sy); ctx.rotate(-0.22); ctx.scale(2 - stampA, 2 - stampA);
        ctx.strokeStyle = PAL.coral; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 54, 0, 7); ctx.stroke();
        ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 46, 0, 7); ctx.stroke();
        icon(ctx, 'paw', 0, -22, 30, PAL.coral);
        ctx.fillStyle = '#fffaf0'; ctx.fillRect(-64, -2, 128, 28); ctx.strokeStyle = PAL.coral; ctx.lineWidth = 3; ctx.strokeRect(-64, -2, 128, 28);
        text(ctx, 'ADOPTED', 0, 13, { size: 19, color: PAL.coral });
        text(ctx, '★ ★ ★', 0, 37, { size: 11, color: PAL.coral });
        ctx.restore();
        if (!S.stamped) { S.stamped = true; sfx('pop'); S.fx.burst(sx, sy, 12, 'heart', { size: 20 }); }
      }
      // signatures
      const sgy = cy + chh - 92;
      ctx.strokeStyle = 'rgba(90,61,49,0.5)'; ctx.lineWidth = 1.5;
      [['Mari', 'Foster coordinator'], [st().playerName || 'You', 'Forever family']].forEach(([nm, who], i) => {
        const yy = sgy - 22 + i * 46;
        ctx.save(); ctx.translate(66, yy); ctx.rotate(-0.04); ctx.font = 'italic 700 22px Georgia, serif'; ctx.fillStyle = '#3f5f8f'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(nm, 4, 0); ctx.restore();
        ctx.beginPath(); ctx.moveTo(62, yy + 6); ctx.lineTo(W - 240, yy + 6); ctx.stroke();
        text(ctx, who, 64, yy + 16, { size: 11, align: 'left', color: PAL.cocoa, weight: 700 });
      });
      text(ctx, `+${res.rewards.pawPoints} paw points · wearing the Red Collar`, W / 2, cy + chh - 26, { size: 14, color: PAL.cocoa, maxWidth: W - 120 });
      if (u > 1.0) ui.button(ctx, { id: 'adopt_ok', x: W / 2 - 140, y: H - 96, w: 280, h: 72, icon: 'heart', label: 'Hooray!', onTap: () => { st().activeDogId = dog.id; game.go('home'); } });
    }
  },

  // ---------- letter / mail reader ----------
  drawLetter(ctx) {
    const s = st(), now = game.now();
    const m = s.mail.find(x => x.id === S.mailId);
    if (!m) { this.setView('hub', { tab: 'mail' }); return; }
    bg(ctx, '#e6eef6', '#f6dcc0');
    backBtn(ctx, () => this.setView('hub', { tab: S.tab === 'alumni' ? 'alumni' : 'mail' }));
    const dog = m.dogId ? findDog(s, m.dogId) : null;
    const hasPhoto = !!(dog && (m.photo || m.kind === 'growth' || m.kind === 'notice'));
    const ly = 92, lh = H - ly - 120;
    letterPaper(ctx, 24, ly, W - 48, lh);
    // everything on the paper scrolls (long letters)
    const sc = S.scroll.letter || 0;
    ctx.save(); ctx.beginPath(); ctx.rect(26, ly + 2, W - 52, lh - 4); ctx.clip(); ctx.translate(0, -sc);
    text(ctx, m.title, 52, ly + 34, { size: 23, align: 'left', color: PAL.terracotta, maxWidth: W - 100 });
    text(ctx, `From ${m.from} · ${timeAgo(now - m.at)}`, 52, ly + 62, { size: 13, align: 'left', color: PAL.cocoa, weight: 700 });
    let y = ly + 88;
    if (hasPhoto) {
      const alum = findAlum(s, m.dogId);
      const fam = alum ? FAMILY_BY_ID[alum.family] : null;
      const pw = W - 120, phh = Math.min(400, pw * 0.92);
      const at = m.photo ? m.photo.at : now;
      polaroid(ctx, W / 2, y + phh / 2 + 6, pw, phh, -0.03, (c, x, yy, w, h) => {
        if (m.photo) S.st.photo(c, 'letter' + m.id, x, yy, w, h, photoSpec(dog, at, m.photo.scene, m.photo.pose, fam, m.photo.framing, m.photo.members || [0]));
        else if (m.kind === 'growth' && m.to) { // then and now: today's portrait with the old photo pinned in the corner
          S.st.photo(c, 'grew' + m.id, x, yy, w, h, { set: 'sofa', dog, at: Math.min(now, m.at + 2 * DAY), pose: 'sit', expression: 'excited', wag: 1 });
          const th = h * 0.42, tw = th * 0.9, from = STAGES.find(q => q.id === m.was) || STAGES[Math.max(0, STAGES.findIndex(q => q.id === m.to) - 1)]; // (older letters don't say)
          polaroid(c, x + tw / 2 + 14, yy + th / 2 + 14, tw, th, -0.07, (c2, x2, y2, w2, h2) => S.st.photo(c2, 'then' + m.id, x2, y2, w2, h2, { set: 'kennel', dog, at: beforeTime(dog, { from: from.id, to: m.to, at: m.at }), pose: 'sit', expression: 'happy' }), from.label, { captionSize: 12, pin: PAL.sky, tape: false });
        } else S.st.photo(c, 'note' + m.id, x, yy, w, h, { set: 'garden', dog, at, pose: 'sit', expression: moodFace(dog), wag: 0.9 });
      }, m.photo ? `${dog.name}, ${stageOf(dog, at).label.toLowerCase()} · ${ageLabel(dog, at)}` : m.kind === 'growth' && m.to ? `${dog.name} grew up!` : dog.name, { pin: PAL.coral, captionSize: 15 });
      y += phh + 24;
      if (alum && m.photo) { text(ctx, `Day ${Math.max(1, Math.round((at - alum.homedAt) / DAY))} in ${dog.sex === 'girl' ? 'her' : 'his'} new home`, W / 2, y, { size: 14, color: PAL.cocoa }); y += 20; }
      // growth album: every photo so far, all at the same scale, so you can watch the dog grow up
      const past = alum ? (alum.letters || []).filter(l => l.at <= at) : [];
      const shots = past.length > 5 ? [past[0], ...past.slice(-4)] : past;
      if (shots.length >= 2) {
        // one shared scale (fitted to the grown-up dog in every pose) so the puppy visibly grows across the album
        const n = shots.length, bw = Math.min(84, (W - 120 - (n - 1) * 8) / n), bh = bw * 1.05;
        const album = 0.1 + 1.65 * Math.max(...shots.map(l => shoulderAt(dog, l.at)));
        const x0 = W / 2 - (n * bw + (n - 1) * 8) / 2, lh = Math.max(13, tpx(11) * 1.1);
        text(ctx, `${dog.name}'s album`, W / 2, y + 6, { size: 14, color: PAL.terracotta });
        shots.forEach((l, i) => {
          const bx = x0 + i * (bw + 8), byy = y + 18, cur = l.at === at;
          ctx.fillStyle = cur ? PAL.butter : '#fff'; roundRect(ctx, bx - 3, byy - 3, bw + 6, bh + 8 + lh * 2, 8); ctx.fill(); ctx.strokeStyle = 'rgba(90,61,49,0.4)'; ctx.lineWidth = 1.5; ctx.stroke();
          S.st.photo(ctx, 'alb' + dog.id + Math.round(l.at / HOUR), bx, byy, bw, bh, { ...photoSpec(dog, l.at, l.scene, l.pose || 'sit', fam, 'solo'), pets: [], home: fam ? fam.home : 'house', yaw: i % 2 ? -0.55 : 0.55, frameH: album });
          const am = Math.floor((l.at - dog.birthAt) / MS_PER_DOG_MONTH);
          text(ctx, `Day ${Math.max(1, Math.round((l.at - alum.homedAt) / DAY))}`, bx + bw / 2, byy + bh + 3 + lh / 2, { size: 11, color: PAL.cocoa });
          text(ctx, am < 24 ? `${am} mo` : `${Math.floor(am / 12)} yrs`, bx + bw / 2, byy + bh + 3 + lh * 1.5, { size: 11, color: PAL.terracotta });
        });
        y += bh + 36 + lh * 2;
      }
    }
    const bh = wrapText(ctx, m.body, 52, y + 4, W - 104, { size: 18, lineH: 1.45, color: PAL.ink, weight: 700 });
    ctx.restore();
    const contentH = (y + 4 + bh + 24) - ly;
    S.letterMax = Math.max(0, contentH - lh);
    if (S.letterMax > 0) {
      // scroll hint: a little bar on the paper edge + a fade at the bottom
      const bar = lh * lh / contentH, by0 = ly + (lh - bar) * (sc / S.letterMax);
      ctx.fillStyle = 'rgba(90,61,49,0.25)'; roundRect(ctx, W - 36, by0 + 6, 5, bar - 12, 3); ctx.fill();
      if (sc < S.letterMax - 4) { const gg = ctx.createLinearGradient(0, ly + lh - 50, 0, ly + lh); gg.addColorStop(0, 'rgba(255,250,240,0)'); gg.addColorStop(1, 'rgba(255,250,240,1)'); ctx.fillStyle = gg; ctx.fillRect(28, ly + lh - 50, W - 56, 46);
        chip(ctx, 'scroll for more', W / 2, ly + lh - 34 + Math.sin(S.t * 4) * 2, { align: 'center', color: PAL.white, size: 13, h: 24 }); }
    }
    // actions
    const by = H - 96;
    if (m.gift && !m.giftClaimed) {
      ui.button(ctx, { id: 'gift', x: W / 2 - 150, y: by, w: 300, h: 70, icon: 'coin', label: `Thank-you gift: ${m.gift}`, color: PAL.butter, onTap: () => {
        m.giftClaimed = true; s.money += m.gift; game.save(); sfx('coin'); S.fx.burst(W / 2, by, 14, 'coin', { size: 22 }); ui.toast(`+${m.gift} coins`, { icon: 'coin' }); } });
    } else if (m.action === 'meet' && s.dogs.some(d => d.id === m.dogId && d.status === 'foster' && !d.readyForHome)) { // not ready any more: show what it needs
      ui.button(ctx, { id: 'mail_dog', x: W / 2 - 150, y: by, w: 300, h: 70, label: 'Readiness list', style: 'secondary', onTap: () => this.setView('dog', { dogId: m.dogId }) });
    } else if (m.action === 'meet' && s.dogs.some(d => d.id === m.dogId && d.status === 'foster')) {
      ui.button(ctx, { id: 'mail_meet', x: W / 2 - 150, y: by, w: 300, h: 70, icon: 'house', label: 'Meet the families', color: PAL.sage, onTap: () => this.setView('apply', { dogId: m.dogId }) });
    } else if (m.action === 'offers' && s.foster.offers.some(o => o.id === m.offerId || m.names?.includes(o.name))) { // (a merged letter lists every dog by name)
      ui.button(ctx, { id: 'mail_offers', x: W / 2 - 150, y: by, w: 300, h: 70, icon: 'heart', label: 'See foster offers', onTap: () => this.setView('hub', { tab: 'offers' }) });
    } else {
      ui.button(ctx, { id: 'mail_ok', x: W / 2 - 120, y: by, w: 240, h: 70, label: 'Back to mail', style: 'secondary', onTap: () => this.setView('hub', { tab: 'mail' }) });
    }
  },
};
