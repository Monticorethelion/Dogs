// Scene: foster centre. Hub for fostering: your dogs + readiness, foster offers, mailbox, alumni wall,
// families applying (match %), farewell ceremony, "adopt myself" celebration, letters with photos.
// Open sub-views directly with game.go('foster', { view: 'dog'|'apply'|'letter', dogId, mailId, tab }).
import { game } from '../game.js';
import { ui, PAL, text, wrapText, panel, roundRect, icon, font } from '../ui.js';
import { drawNav, NAV_H } from '../nav.js';
import { W, H, MAX_DOGS_AT_HOME, MS_PER_DOG_MONTH } from '../config.js';
import { ageLabel, stageOf, moodOf } from '../state.js';
import { BREEDS } from '../data/breeds.js';
import { FAMILY_BY_ID, HOMES, kidsOf } from '../data/families.js';
import { RESCUE, NEED_INFO } from '../data/names.js';
import { drawDog, dogHitTest, dogAnchors, dogBounds } from '../dog/render.js';
import { audio } from '../audio.js';
import { drawFamily, drawHome, drawPet, drawCoordinator, drawPerson, HOME_HALF_W } from '../foster/people.js';
import { sceneBg, polaroid, dogPhoto, ring, chip, tick, letterPaper, envelope, Particles, CONFETTI, drawDogFit, fitScale, fitPlace, moodFace, DOG_PER_PERSON, drawDogG, drawGrewUp } from '../foster/art.js';
import { ensureFoster, ensureDog, readiness, matchFor, rewardsFor, sendToFamily, adoptSelf, acceptOffer, dogFromSeed, starLevel, TITLES, UNLOCKS,
  unreadCount, findDog, findAlum, hasRoom, pickApplicants, pruneMail, DAY, HOUR } from '../foster/logic.js';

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
  ctx.fillStyle = 'rgba(239,138,106,0.08)';
  for (let y = 20; y < H; y += 56) for (let x = (Math.floor(y / 56) % 2) * 28 + 14; x < W; x += 56) icon(ctx, 'paw', x, y, 16, 'rgba(200,100,74,0.10)');
}
function backBtn(ctx, onTap) { ui.button(ctx, { id: 'f_back', x: 18, y: 18, w: 64, h: 56, icon: 'back', style: 'secondary', onTap }); }

export const foster = {
  busy: false,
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
  },
  exit() { this.busy = false; },
  update(dt) {
    if (!S) return; S.t += dt; S.viewT += dt; S.fx.update(dt);
    const fw = S.fw;
    if (fw && S.view === 'farewell') {
      fw.phaseT += dt;
      // the walk timeline pauses while the dog turns back to look at you
      if (fw.phase === 'walk' && !(S.t - fw.lookBackT < 1.0 && !fw.dogIn)) fw.tl += dt;
      fw.lean += ((fw.petting ? fw.leanTarget : 0) - fw.lean) * Math.min(1, dt * 6);
    }
    if (S.ad && S.view === 'adopt') { S.ad.pt += dt; S.ad.lean += ((S.ad.petting ? S.ad.leanTarget : 0) - S.ad.lean) * Math.min(1, dt * 6); }
  },
  setView(v, extra = {}) { Object.assign(S, extra); S.view = v; S.viewT = 0; ui.resetButtons(); this.busy = v === 'farewell' || v === 'adopt'; },
  onBack() {
    if (!S) return false;
    if (S.view === 'farewell' || S.view === 'adopt') {
      if (S.view === 'adopt' && S.ad && !S.result.dog.accessory) { S.result.dog.accessory = 'collar_red'; game.save(); }
      this.setView('hub', { tab: S.view === 'adopt' ? 'dogs' : 'alumni' }); return true;
    }
    if (S.view === 'apply') { this.setView('dog'); return true; }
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
    if (S.view === 'adopt' && S.ad) this.adMove(p);
    if (S.view === 'letter') { S.scroll.letter = Math.max(0, Math.min(S.letterMax || 0, (S.scroll.letter || 0) - (p.y - S.drag.y))); }
    const dy = p.y - S.drag.y; S.drag.y = p.y; S.drag.moved += Math.abs(dy);
    if (S.view === 'hub' && (S.tab === 'mail' || S.tab === 'alumni')) S.scroll[S.tab] = Math.max(0, S.scroll[S.tab] - dy);
  },
  onUp(p) {
    const d = S.drag; S.drag = null;
    if (S.fw) { if (S.fw.petting && d && d.moved < 12) this.fwTap(p); S.fw.petting = false; }
    if (S.ad) { if (S.ad.petting && d && d.moved < 12) this.adTap(p); S.ad.petting = false; }
    if (!d || d.moved > 12) return;
    for (const r of S.rows) if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) { r.onTap(); return; }
  },

  openMail(id) {
    const m = st().mail.find(x => x.id === id);
    if (!m) return;
    if (!m.read) { m.read = true; game.save(); }
    S.scroll.letter = 0;
    this.setView('letter', { mailId: id });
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
      waveT: -9, lookBackT: -9, full: false, ptr: null, dogIn: false, closedAt: null, licks: 0 } });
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
    ui.dialog({ title: 'Foster reputation', w: 480, h: 640, buttons: [{ id: 'titles_ok', label: 'Lovely' }],
      draw(ctx, x, y, w) {
        TITLES.forEach((t, i) => {
          const yy = y + 80 + i * 76, got = s >= t.min;
          panel(ctx, x + 20, yy, w - 40, 64, { fill: got ? PAL.butter : '#efe4d8', r: 16, shadow: false });
          icon(ctx, 'star', x + 50, yy + 32, 30, got ? PAL.coral : '#cbbfb3');
          text(ctx, t.title, x + 76, yy + 20, { size: 20, align: 'left', color: got ? PAL.ink : '#8d7d72' });
          text(ctx, `${t.min}+ stars · ${UNLOCKS[i]}`, x + 76, yy + 45, { size: 13, align: 'left', color: PAL.cocoa, maxWidth: w - 120, weight: 700 });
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
    const pulse = 1 + Math.sin(S.t * 3) * 0.05;
    ctx.save(); ctx.translate(58, y + 37); ctx.scale(pulse, pulse); icon(ctx, 'star', 0, 0, 52, PAL.butter); ctx.restore();
    text(ctx, String(s.fosterStars), 58, y + 39, { size: 17, color: PAL.cocoa });
    text(ctx, lv.title, 96, y + 24, { size: 21, align: 'left' });
    bar(ctx, 96, y + 42, W - 260, 14, lv.progress, PAL.coral);
    text(ctx, lv.next != null ? `${lv.next - s.fosterStars} ★ to ${lv.nextTitle}` : 'Highest honour!', 96, y + 66, { size: 12, align: 'left', color: PAL.cocoa, weight: 700 });
    const nAdopted = s.dogs.filter(d => d.status === 'adopted').length, nHomed = s.alumni.length;
    text(ctx, `${nHomed} homed · ${nAdopted} adopted`, W - 34, y + 24, { size: 13, align: 'right', color: PAL.cocoa, weight: 700 });
    ui.button(ctx, { id: 'f_titles', x: W - 140, y: y + 36, w: 108, h: 30, label: 'Titles', size: 15, style: 'secondary', color: PAL.butter, onTap: () => this.showTitles() });
  },

  drawTabs(ctx) {
    const s = st(), y = 176, tw = (W - 36) / TABS.length;
    const badge = { offers: s.foster.offers.length, mail: unreadCount(s), dogs: s.dogs.filter(d => d.readyForHome).length };
    TABS.forEach((tb, i) => {
      const sel = S.tab === tb.id, x = 18 + i * tw;
      ui.button(ctx, { id: 'tab_' + tb.id, x: x + 3, y, w: tw - 6, h: 42, label: tb.label, size: 17, style: sel ? 'primary' : 'secondary', color: sel ? PAL.coral : PAL.cream,
        onTap: () => { S.tab = tb.id; S.viewT = 0; sfx('tap'); } });
      const n = badge[tb.id];
      if (n) { ctx.fillStyle = tb.id === 'dogs' ? PAL.sage : PAL.terracotta; ctx.beginPath(); ctx.arc(x + tw - 10, y + 2, 12, 0, 7); ctx.fill(); ctx.strokeStyle = PAL.white; ctx.lineWidth = 2.5; ctx.stroke();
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
      ctx.save(); ctx.beginPath(); roundRect(ctx, 30, y + 10, pw, ch - 20, 16); ctx.clip();
      sceneBg(ctx, 'garden', 30, y + 10, pw, ch - 20, S.t);
      drawDogFit(ctx, d, 36, y + 22, pw - 12, ch - 36, { now, pose: moodOf(d) < 35 ? 'lie' : 'sit', t: S.t + i, expression: moodOf(d) < 35 ? 'sad' : moodFace(d), tailWag: d.bond / 100, facing: 1, key: 'tab' + d.id, fill: 0.94 });
      ctx.restore();
      ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, 30, y + 10, pw, ch - 20, 16); ctx.stroke();
      const x = 30 + pw + 14, rw = W - 36 - x;
      text(ctx, d.name, x, y + 28, { size: 26, align: 'left', maxWidth: rw - 100 });
      chip(ctx, adopted ? 'Family' : 'Foster', W - 34, y + 14, { align: 'right', color: adopted ? PAL.rose : PAL.mint, size: 14, h: 26, ic: adopted ? 'heart' : 'house' });
      text(ctx, `${breedName(d)} · ${ageLabel(d, now)} · ${stageOf(d, now).label}`, x, y + 56, { size: 14, align: 'left', color: PAL.cocoa, maxWidth: W - 40 - x });
      icon(ctx, 'heart', x + 10, y + 82, 20);
      bar(ctx, x + 26, y + 75, rw - 40, 14, d.bond / 100, PAL.coral);
      if (adopted) {
        text(ctx, `Yours forever · ${Math.max(0, Math.floor((now - (d.adoptedAt || d.arrivedAt)) / DAY))} days`, x, y + 110, { size: 15, align: 'left', color: PAL.terracotta });
      } else {
        text(ctx, r.ready ? 'Ready for a forever home!' : `Readiness ${r.count}/${r.total}`, x, y + 110, { size: 15, align: 'left', color: r.ready ? '#3f8f5f' : PAL.ink });
        r.checks.forEach((c, k) => { tick(ctx, x + 12 + k * 30, y + 136, c.ok, 11, c.p); });
      }
      if (ch >= 170) {
        const by = y + ch - 54;
        if (!adopted && d.readyForHome && d.applicants.length) {
          const pulse = Math.sin(S.t * 4) * 2;
          ui.button(ctx, { id: 'meet_' + i, x, y: by - pulse, w: rw - 6, h: 44, icon: 'house', label: `Meet families (${d.applicants.length})`, size: 17, color: PAL.sage, onTap: () => this.setView('apply', { dogId: d.id }) });
        } else ui.button(ctx, { id: 'dog_' + i, x, y: by, w: rw - 6, h: 44, label: adopted ? 'Visit' : 'Readiness list', size: 17, style: 'secondary', onTap: () => this.setView('dog', { dogId: d.id }) });
      } else {
        if (!adopted && d.readyForHome && d.applicants.length) ui.button(ctx, { id: 'meet_' + i, x: W - 150, y: y + ch - 52, w: 116, h: 40, icon: 'house', label: 'Meet', size: 16, color: PAL.sage, onTap: () => this.setView('apply', { dogId: d.id }) });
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
    text(ctx, room ? `You have room for ${MAX_DOGS_AT_HOME - s.dogs.length} more dog${MAX_DOGS_AT_HOME - s.dogs.length > 1 ? 's' : ''}` : `Home full (${s.dogs.length}/${MAX_DOGS_AT_HOME}). Rehome or wait to take more.`,
      W / 2, TOP + 16, { size: 16, color: room ? '#3f8f5f' : PAL.terracotta, maxWidth: W - 40 });
    if (!offers.length) {
      drawCoordinator(ctx, W / 2, TOP + 360, 0.8, S.t, {});
      panel(ctx, 40, TOP + 380, W - 80, 120, { fill: PAL.white });
      wrapText(ctx, `No dogs waiting right now. I'll write as soon as someone arrives, probably in about ${Math.max(1, Math.round(nextH))} hours!`, W / 2, TOP + 400, W - 120, { size: 19, align: 'center' });
      return;
    }
    const gap = 12, ch = Math.min(270, (bottom - TOP - 40 - gap * 2) / 3);
    offers.slice(0, 3).forEach((o, i) => {
      const y = TOP + 36 + i * (ch + gap);
      let d = offerDogs.get(o);
      if (!d) { d = dogFromSeed(o, now); offerDogs.set(o, d); }
      panel(ctx, 18, y, W - 36, ch, { fill: PAL.cream, r: 22 });
      const pw = Math.min(160, ch - 20);
      ctx.save(); ctx.beginPath(); roundRect(ctx, 30, y + 10, pw, ch - 20, 16); ctx.clip();
      sceneBg(ctx, 'kennel', 30, y + 10, pw, ch - 20, S.t);
      const shyO = o.tags.includes('Shy');
      drawDogFit(ctx, d, 36, y + 76, pw - 12, ch - 90, { now, pose: shyO ? 'lie' : 'sit', t: S.t + i * 2, expression: shyO ? 'neutral' : 'happy', tailWag: shyO ? 0.1 : 0.8, key: 'off' + o.id, fill: 0.94 });
      // a little kennel name plaque on the wall
      ctx.save(); ctx.translate(30 + pw / 2, y + 44); ctx.rotate(Math.sin(S.t * 1.5 + i) * 0.03);
      ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-22, -16); ctx.lineTo(0, -30); ctx.lineTo(22, -16); ctx.stroke();
      ctx.fillStyle = '#c99a6b'; roundRect(ctx, -56, -16, 112, 34, 8); ctx.fill(); ctx.stroke();
      text(ctx, o.name.toUpperCase(), 0, 2, { size: 15, color: '#fffaf0', maxWidth: 100 });
      ctx.restore();
      ctx.restore(); ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, 30, y + 10, pw, ch - 20, 16); ctx.stroke();
      const x = 30 + pw + 14, rw = W - 36 - x;
      text(ctx, o.name, x, y + 26, { size: 24, align: 'left' });
      text(ctx, `${breedName(d)} · ${o.sex === 'girl' ? 'girl' : 'boy'} · ${ageLabel(d, now)}`, x, y + 52, { size: 14, align: 'left', color: PAL.cocoa, maxWidth: rw });
      let tx = x;
      const tags = o.need && NEED_INFO[o.need] ? o.tags.map(tg => tg === 'Special needs' ? NEED_INFO[o.need].label : tg) : o.tags;
      for (const tg of tags.slice(0, 3)) tx += chip(ctx, tg, tx, y + 66, { color: { Puppy: PAL.butter, Shy: PAL.lilac, Senior: '#e6d3c0', Cuddler: PAL.rose, Bouncy: PAL.sky, 'Special needs': '#bfe0d6' }[tg] || (o.need && tg === NEED_INFO[o.need]?.label ? '#bfe0d6' : PAL.mint), size: 13, h: 24 }) + 6;
      const by = y + ch - 54;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y + 96, rw, by - y - 100); ctx.clip();
      wrapText(ctx, o.backstory, x, y + 98, rw - 6, { size: 14, lineH: 1.3, color: PAL.ink });
      ctx.restore();
      ui.button(ctx, { id: 'offer_' + i, x, y: by, w: rw - 6, h: 44, icon: 'heart', label: room ? `Welcome ${o.name}` : 'Home is full', size: 17, disabled: !room, onTap: () => this.doAccept(o) });
    });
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
      if (y > bottom || y + rowH < TOP) return;
      panel(ctx, 18, y, W - 36, rowH - 12, { fill: m.read ? PAL.cream : PAL.white, r: 18, shadow: !m.read });
      const kc = { letter: PAL.rose, growth: PAL.butter, offer: PAL.sky, notice: PAL.mint }[m.kind] || PAL.mint;
      envelope(ctx, 34, y + 20, 52, 38, m.read, kc);
      if (m.kind === 'letter') icon(ctx, 'heart', 60, y + 38, 14, PAL.white);
      if (m.kind === 'growth') icon(ctx, 'star', 60, y + 38, 16, PAL.white);
      text(ctx, m.title, 102, y + 28, { size: 18, align: 'left', maxWidth: W - 170, weight: m.read ? 700 : 800 });
      text(ctx, `${m.from} · ${timeAgo(now - m.at)}`, 102, y + 56, { size: 13, align: 'left', color: PAL.cocoa, weight: 700, maxWidth: W - 170 });
      if (!m.read) { ctx.fillStyle = PAL.coral; ctx.beginPath(); ctx.arc(W - 44, y + 40, 8, 0, 7); ctx.fill(); }
      if (m.gift && !m.giftClaimed) icon(ctx, 'coin', W - 70, y + 40, 20);
      S.rows.push({ x: 18, y: Math.max(TOP, y), w: W - 36, h: Math.min(rowH - 12, y + rowH - 12 - Math.max(TOP, y)), onTap: () => this.openMail(m.id) });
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
      polaroid(ctx, W / 2, TOP + 190, 220, 250, -0.04, (c, x, y, w, h) => { sceneBg(c, 'garden', x, y, w, h, S.t); drawHome(c, 'house', x + w / 2, y + h * 0.55, 2.6); }, 'Your first success story?', { pin: PAL.coral, captionSize: 15 });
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
      if (y > bottom || y + chh < TOP) return;
      const fam = FAMILY_BY_ID[a.family];
      const last = a.letters[a.letters.length - 1];
      const ang = ((i * 37) % 7 - 3) * 0.015;
      const shot = last || { scene: 'garden', pose: 'sit', at: a.homedAt };
      polaroid(ctx, cx, y + 110, cw - 20, 210, ang, (c, x, yy, w, h) => {
        sceneBg(c, shot.scene || 'garden', x, yy, w, h, S.t);
        if (fam && (shot.scene === 'garden' || !last)) drawHome(c, fam.home, x + w * 0.16, yy + h * 0.56, h * 0.17 / 29);
        drawDogFit(c, a.dog, x + 6, yy + 12, w - 12, h - 16, { now: shot.at, t: S.t + i, pose: shot.pose || 'sit', facing: i % 2 ? -1 : 1, expression: shot.pose === 'sleep' ? 'sleepy' : 'happy', tailWag: 0.8, key: 'al' + a.dog.id, fill: 0.92, blend: false });
      }, a.dog.name, { pin: [PAL.coral, PAL.sky, PAL.sage, PAL.butter][i % 4] });
      panel(ctx, cx - cw / 2 + 10, y + 222, cw - 20, 70, { fill: PAL.cream, r: 14, shadow: false });
      text(ctx, `with ${fam ? fam.name : 'a family'}`, cx, y + 240, { size: 14, maxWidth: cw - 30 });
      text(ctx, `${stageOf(a.dog, now).label} · ${ageLabel(a.dog, now)} · ${a.match}%`, cx, y + 260, { size: 12, color: PAL.cocoa, weight: 700, maxWidth: cw - 30 });
      text(ctx, last ? `✉ ${a.letters.length} letter${a.letters.length > 1 ? 's' : ''} · tap to read` : `Homed ${timeAgo(now - a.homedAt)}`, cx, y + 279, { size: 12, color: PAL.terracotta, weight: 700, maxWidth: cw - 30 });
      S.rows.push({ x: cx - cw / 2, y: Math.max(TOP, y), w: cw, h: chh, onTap: () => {
        const m = s.mail.find(mm => mm.kind === 'letter' && mm.dogId === a.dog.id);
        if (m) this.openMail(m.id); else ui.toast(`${a.dog.name} will write soon!`, { icon: 'heart' });
      } });
    });
  },

  // ---------- a new foster arrives: the carrier wobbles, the door opens, a nose peeks out, sniff sniff, the tail starts wagging ----------
  arrTimes(d) {
    const k = d.personality?.shy > 0.6 ? 1.6 : 1;
    return { open: 0.9, peek: 0.9 + 0.4, sniff: 1.3 + 1.3 * k, out: 2.6 * k + 0.3, wag: 3.7 * k + 0.3, sit: 4.6 * k + 0.3, card: 5.0 * k + 0.4 };
  },
  arriveDown(p) {
    const d = st().dogs.find(x => x.id === S.dogId); if (!d) return;
    const T = this.arrTimes(d);
    if (S.viewT < T.sit) { S.viewT = T.sit; sfx('tap'); return; }
    if (S.arr.opts && dogHitTest(d, S.arr.opts, p)) { S.arr.petT = S.t; S.fx.burst(p.x, p.y - 10, 3, 'heart', { size: 22 }); sfx('heart', { vol: 0.5 }); }
  },
  drawArrive(ctx) {
    const s = st(), now = game.now(), d = s.dogs.find(x => x.id === S.dogId);
    if (!d) return this.setView('hub');
    const A = S.arr, t = S.viewT, T = this.arrTimes(d), shy = d.personality?.shy > 0.6;
    const fy = Math.round(H * 0.52);
    sceneBg(ctx, 'sofa', 0, 0, W, fy / 0.8, S.t);
    ctx.fillStyle = '#d6a878'; ctx.fillRect(0, fy / 0.8 - 1, W, H);
    ctx.strokeStyle = 'rgba(90,61,49,0.13)'; ctx.lineWidth = 2; for (let yy = fy / 0.8 + 14; yy < H; yy += 30) { ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W, yy); ctx.stroke(); }
    const gy = Math.min(H - 330, fy + 230);
    // a new bed and a full bowl waiting on the floor
    ctx.fillStyle = 'rgba(59,42,34,0.15)'; ctx.beginPath(); ctx.ellipse(W - 70, gy - 112, 52, 12, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#9fc5e8'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(W - 116, gy - 132); ctx.lineTo(W - 24, gy - 132); ctx.lineTo(W - 34, gy - 110); ctx.lineTo(W - 106, gy - 110); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#b5824f'; ctx.beginPath(); ctx.ellipse(W - 70, gy - 132, 44, 8, 0, 0, 7); ctx.fill(); ctx.stroke();
    for (let i = 0; i < 6; i++) { ctx.fillStyle = '#8a5a34'; ctx.beginPath(); ctx.arc(W - 96 + i * 10, gy - 135 + (i % 2) * 3, 4, 0, 7); ctx.fill(); }
    // dog geometry (facing right, out of a carrier on the left)
    const k = Math.min(2.6, fitScale(d, now, W * 0.42, H * 0.24, 'stand'));
    const b = dogBounds(d, { x: 0, y: 0, scale: k, now, pose: 'stand', facing: 1, t: 0, blend: false });
    const cw = b.w * 1.12 + 20, chh = b.h * 1.08 + 16, cx0 = 14, cx1 = cx0 + cw;
    const xIn = cx1 - 14 - (b.x + b.w), xPeek = cx1 + b.w * 0.3 - (b.x + b.w), xOut = W * 0.68 - (b.x + b.w / 2);
    const u = (a, z) => clamp01((t - a) / (z - a));
    let x = xIn, pose = 'stand', exp = 'curious', wag = 0, look = null;
    if (t >= T.peek) x = lerp(xIn, xPeek, ease(u(T.peek, T.peek + 0.7)));
    if (t >= T.peek && t < T.out) look = { x: cx1 + 60 + Math.sin(S.t * 3) * 40, y: gy + 20 + Math.sin(S.t * 5) * 10 };
    if (t >= T.out) { x = lerp(xPeek, xOut, ease(u(T.out, T.wag))); pose = t < T.wag - 0.05 ? 'walk' : 'stand'; look = { x: W, y: gy - 40 }; }
    if (t >= T.wag) { wag = u(T.wag, T.sit); exp = shy ? 'curious' : 'happy'; look = { x: x + 140 + Math.sin(S.t * 2) * 30, y: gy + 30 }; }
    if (t >= T.sit) { pose = 'sit'; wag = shy ? 0.55 : 1; exp = S.t - (A.petT || -9) < 0.5 ? 'blissful' : shy ? 'happy' : 'excited'; look = A.ptr || null; }
    if (t >= T.wag && !A.hearts) { A.hearts = true; S.fx.burst(x + b.x + b.w * 0.15, gy - b.h * 0.6, 4, 'heart', { size: 20, speed: 120 }); }
    if (t >= T.sit && !A.barked) { A.barked = true; sfx('bark', { size: 0.5, variant: shy ? 'yip' : 'arf' }); S.fx.burst(x, gy - b.h, 12, 'heart', { size: 24 }); }
    // carrier shadow + interior
    const wob = t < T.open ? Math.sin(t * 22) * 0.035 * (1 - t / T.open) : 0;
    ctx.fillStyle = 'rgba(59,42,34,0.18)'; ctx.beginPath(); ctx.ellipse(cx0 + cw / 2, gy + 4, cw * 0.58, 12, 0, 0, 7); ctx.fill();
    ctx.save(); ctx.translate(cx0 + cw / 2, gy); ctx.rotate(wob); ctx.translate(-(cx0 + cw / 2), -gy);
    ctx.fillStyle = '#3d2c24'; roundRect(ctx, cx0 + 8, gy - chh + 8, cw - 8, chh - 10, 18); ctx.fill();
    ctx.restore();
    // the dog (its body stays hidden inside the carrier wall)
    A.opts = { x, y: gy, scale: k, now, pose, t: S.t, expression: exp, tailWag: wag, facing: 1, lookAt: look, key: 'arrive' };
    const open = ease(u(T.open, T.peek));
    const door = () => {
      ctx.save(); ctx.translate(cx0 + cw / 2, gy); ctx.rotate(wob); ctx.translate(-(cx0 + cw / 2), -gy);
      const dh = chh - 16, dw = 70 * open, dx = cx1, lift = 26 * open;
      ctx.lineJoin = 'round'; ctx.fillStyle = 'rgba(200,210,220,0.35)'; ctx.strokeStyle = '#5b6b7a'; ctx.lineWidth = 4;
      if (open < 0.05) { for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(dx - 3, gy - chh + 14 + i * (dh - 8) / 4); ctx.lineTo(dx + 5, gy - chh + 14 + i * (dh - 8) / 4); ctx.stroke(); } }
      else { // swung back against the carrier's far side
        ctx.beginPath(); ctx.moveTo(dx, gy - chh + 8); ctx.lineTo(dx - dw, gy - chh + 8 - lift); ctx.lineTo(dx - dw, gy - 8 - lift); ctx.lineTo(dx, gy - 8); ctx.closePath(); ctx.fill(); ctx.stroke();
        for (let i = 1; i < 4; i++) { const f = i / 4; ctx.beginPath(); ctx.moveTo(dx - dw * f, gy - chh + 8 - lift * f); ctx.lineTo(dx - dw * f, gy - 8 - lift * f); ctx.stroke(); } }
      ctx.restore();
    };
    const dogFront = t >= T.wag; // once out, the dog is in front of the carrier
    if (t >= T.peek && !dogFront) drawDogG(ctx, d, A.opts);
    // carrier wall (drawn over the dog) with vents and a handle
    ctx.save(); ctx.translate(cx0 + cw / 2, gy); ctx.rotate(wob); ctx.translate(-(cx0 + cw / 2), -gy);
    ctx.lineJoin = 'round'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3.5;
    ctx.fillStyle = '#8fc0d8'; roundRect(ctx, cx0, gy - chh, cw, chh, 22); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; roundRect(ctx, cx0 + 10, gy - chh + 8, cw - 30, chh * 0.22, 12); ctx.fill();
    ctx.fillStyle = '#6aa3bf'; roundRect(ctx, cx0, gy - chh * 0.45, cw, chh * 0.1, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2f4f5f'; for (let i = 0; i < 4; i++) { roundRect(ctx, cx0 + 24 + i * (cw - 60) / 3, gy - chh * 0.75, 12, chh * 0.2, 6); ctx.fill(); }
    ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(cx0 + cw * 0.3, gy - chh); ctx.quadraticCurveTo(cx0 + cw * 0.5, gy - chh - 40, cx0 + cw * 0.7, gy - chh); ctx.stroke();
    ctx.lineWidth = 3.5; ctx.fillStyle = '#ffffff'; roundRect(ctx, cx0 + 20, gy - chh * 0.3, 92, 28, 8); ctx.fill(); ctx.stroke();
    text(ctx, d.name.toUpperCase(), cx0 + 66, gy - chh * 0.3 + 15, { size: 14, color: PAL.terracotta, maxWidth: 84 });
    ctx.restore();
    door();
    if (t >= T.peek && dogFront) drawDogG(ctx, d, A.opts);
    if (t < T.open && Math.floor(t * 6) % 3 === 0 && !A['r' + Math.floor(t * 2)]) { A['r' + Math.floor(t * 2)] = true; sfx('tap', { vol: 0.4 }); }
    // sniff sniff
    if (t >= T.peek + 0.5 && t < T.wag + 0.6) {
      const a = Math.min(1, (t - T.peek - 0.5) * 3, (T.wag + 0.6 - t) * 3), an = dogAnchors(d, A.opts);
      ctx.save(); ctx.globalAlpha = a; ctx.translate(an.mouth.x + 34, an.mouth.y - 34 - (t * 14 % 14)); ctx.rotate(-0.12);
      text(ctx, 'sniff sniff', 0, 0, { size: 20, color: PAL.cocoa, stroke: { color: PAL.white, width: 5 } }); ctx.restore();
    }
    if (t >= T.wag && t < T.sit + 0.5) {
      const an = dogAnchors(d, A.opts), a = Math.min(1, (t - T.wag) * 3);
      ctx.save(); ctx.globalAlpha = a; ctx.translate(an.tail.x - 34, an.tail.y - 40); ctx.rotate(-0.2 + Math.sin(S.t * 14) * 0.08);
      text(ctx, 'wag wag!', 0, 0, { size: 19, color: PAL.coral, stroke: { color: PAL.white, width: 5 } }); ctx.restore();
    }
    // header
    const cap = t < T.open ? 'Someone is in the carrier...' : t < T.peek + 0.6 ? 'A little nose appears...' : t < T.out ? 'Sniff, sniff. New smells!' : t < T.wag ? `${d.name} steps out` : t < T.sit ? `Look, ${d.name}'s tail is wagging!` : `Welcome home, ${d.name}!`;
    panel(ctx, 24, 24, W - 48, 76, { fill: 'rgba(255,250,240,0.94)', r: 26 });
    text(ctx, cap, W / 2, 62, { size: 26, color: PAL.terracotta, maxWidth: W - 90 });
    // readiness card slides up once the dog has settled
    const cu = ease(u(T.sit, T.card + 0.4));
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
    } else if (t > 1) text(ctx, 'Tap to skip ahead', W / 2, H - 40, { size: 15, color: PAL.cocoa });
  },

  // ---------- dog detail + readiness checklist ----------
  drawDogView(ctx) {
    const s = st(), now = game.now();
    const d = s.dogs.find(x => x.id === S.dogId);
    if (!d) { this.setView('hub'); return; }
    bg(ctx, '#fdebd5', '#f3d0ad');
    const ph = Math.min(300, H * 0.26);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, ph); ctx.clip();
    sceneBg(ctx, d.status === 'adopted' ? 'sofa' : 'garden', 0, 0, W, ph, S.t);
    const sc = fitScale(d, now, 300, ph - 60, 'sit');
    drawDogG(ctx, d, { x: W / 2 + 40, y: ph - 14, scale: Math.min(sc, 2), now, pose: 'sit', t: S.t, expression: moodFace(d), tailWag: (d.personality?.shy > 0.6 && d.bond < 45 ? 0.15 : 0.4) + d.bond / 150, facing: -1 });
    ctx.restore();
    ctx.fillStyle = PAL.cocoa; ctx.fillRect(0, ph - 2, W, 3);
    backBtn(ctx, () => this.setView('hub'));
    ui.toastY = ph - 40; // toasts sit on the photo, never over Mari's tip
    let y = ph + 16;
    panel(ctx, 18, y, W - 36, 120, { fill: PAL.cream, r: 22 });
    text(ctx, d.name, 38, y + 30, { size: 30, align: 'left' });
    chip(ctx, d.status === 'adopted' ? 'Family' : 'Foster', W - 38, y + 16, { align: 'right', color: d.status === 'adopted' ? PAL.rose : PAL.mint, size: 14, ic: d.status === 'adopted' ? 'heart' : 'house' });
    if (d.need && NEED_INFO[d.need]) chip(ctx, NEED_INFO[d.need].note, W - 20, 26, { align: 'right', color: '#e3f3ee', size: 13, h: 26, ic: 'heart' });
    text(ctx, `${breedName(d)} · ${d.sex === 'girl' ? 'girl' : 'boy'} · ${ageLabel(d, now)} · ${stageOf(d, now).label}`, 38, y + 60, { size: 15, align: 'left', color: PAL.cocoa, maxWidth: W - 80 });
    ctx.save(); ctx.beginPath(); ctx.rect(30, y + 74, W - 60, 42); ctx.clip();
    wrapText(ctx, d.backstory || 'A good dog with a big heart.', 38, y + 76, W - 76, { size: 14, color: PAL.ink, lineH: 1.3 });
    ctx.restore();
    y += 134;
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
    text(ctx, r.ready ? 'Ready for a forever home!' : 'Forever-home readiness', 86, y + 30, { size: 21, align: 'left', color: r.ready ? '#3f8f5f' : PAL.terracotta });
    r.checks.forEach((c, k) => {
      const yy = y + 56 + k * rowH;
      ctx.fillStyle = k % 2 ? 'rgba(251,232,211,0.5)' : 'rgba(255,255,255,0)'; ctx.fillRect(24, yy, W - 48, rowH);
      tick(ctx, 52, yy + rowH / 2, c.ok, 15, c.p);
      icon(ctx, c.icon, 88, yy + rowH / 2 - (rowH > 70 ? 12 : 0), 22);
      text(ctx, c.label, 108, yy + (rowH > 70 ? 22 : rowH / 2 - 8), { size: 18, align: 'left' });
      text(ctx, c.detail, W - 40, yy + (rowH > 70 ? 22 : rowH / 2 - 8), { size: 14, align: 'right', color: c.ok ? '#3f8f5f' : PAL.cocoa, maxWidth: 190 });
      if (!c.ok) {
        bar(ctx, 108, yy + (rowH > 70 ? 38 : rowH / 2 + 4), W - 150, 10, c.p, PAL.butter);
        if (rowH > 70) text(ctx, c.hint, 108, yy + 64, { size: 13, align: 'left', color: PAL.terracotta, weight: 700, maxWidth: W - 150 });
      } else text(ctx, 'Done!', 108, yy + (rowH > 70 ? 48 : rowH / 2 + 10), { size: 14, align: 'left', color: '#3f8f5f' });
    });
    const tipY = y + 56 + rowH * 5 + 18, tipH = H - 110 - tipY;
    if (tipH > 90) {
      const todo = r.checks.find(c => !c.ok);
      panel(ctx, 18, tipY, W - 36, Math.min(150, tipH), { fill: '#eaf5ec', r: 22 });
      ctx.save(); ctx.beginPath(); roundRect(ctx, 22, tipY + 4, 110, Math.min(150, tipH) - 8, 18); ctx.clip();
      drawCoordinator(ctx, 78, tipY + Math.min(150, tipH) + 30, 0.42, S.t, {});
      ctx.restore();
      text(ctx, 'Tip from Mari', 140, tipY + 28, { size: 17, align: 'left', color: '#3f8f5f' });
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
    backBtn(ctx, () => this.setView('dog'));
    text(ctx, `Families for ${d.name}`, 100, 46, { size: 27, align: 'left', color: PAL.terracotta, stroke: { color: PAL.white, width: 6 }, maxWidth: W - 230 });
    text(ctx, 'Pick the best match, or wait. No rush!', 100, 78, { size: 15, align: 'left', color: PAL.cocoa });
    const sc = fitScale(d, now, 110, 90, 'sit');
    drawDog(ctx, d, { x: W - 70, y: 112, scale: sc, now, pose: 'sit', t: S.t, expression: 'curious', tailWag: 0.9, facing: -1 });
    const top = 128, bottom = H - 104, gap = 12;
    const apps = d.applicants.map(a => FAMILY_BY_ID[a.family]).filter(Boolean);
    const ch = Math.min(280, (bottom - top - gap * (apps.length - 1)) / Math.max(1, apps.length));
    const best = Math.max(...apps.map(f => matchFor(d, f, now).pct));
    apps.forEach((fam, i) => {
      const y = top + i * (ch + gap), m = matchFor(d, fam, now);
      const isBest = m.pct === best;
      const appear = Math.min(1, Math.max(0, S.viewT * 3 - i * 0.4));
      ctx.save(); ctx.globalAlpha = appear; ctx.translate((1 - appear) * 60, 0);
      panel(ctx, 14, y, W - 28, ch, { fill: isBest ? '#fff6dc' : PAL.cream, r: 22 });
      const pw = 172, pr = { x: 24, y: y + 10, w: pw, h: ch - 20 };
      ctx.save(); ctx.beginPath(); roundRect(ctx, pr.x, pr.y, pr.w, pr.h, 16); ctx.clip();
      sceneBg(ctx, { cottage: 'beach', farm: 'field', boat: 'canal', flat: 'park', loft: 'park' }[fam.home] || 'garden', pr.x, pr.y, pr.w, pr.h, S.t);
      const fs = Math.min(1.12, (pr.h - 24) / 178, (pr.w - 8) / ((fam.members.length - 1) * 44 + fam.pets.length * 34 + 52));
      drawFamily(ctx, fam, pr.x + pr.w / 2 - fam.pets.length * 17 * fs, pr.y + pr.h - 6, fs, S.t, { wave: true });
      ctx.restore(); ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, pr.x, pr.y, pr.w, pr.h, 16); ctx.stroke();
      const x = pr.x + pw + 12, rw = W - 28 - x - 96;
      text(ctx, fam.name, x, y + 26, { size: 20, align: 'left', maxWidth: rw + 10 });
      drawHome(ctx, fam.home, x + 16, y + 54, 0.8);
      const kids = kidsOf(fam);
      text(ctx, `${HOMES[fam.home]}${kids ? ` · ${kids} kid${kids > 1 ? 's' : ''}` : ''}`, x + 48, y + 53, { size: 13, align: 'left', color: PAL.cocoa, maxWidth: rw - 38, weight: 700 });
      let px = x + 4;
      text(ctx, 'Active', x, y + 76, { size: 12, align: 'left', color: PAL.cocoa, weight: 700 });
      for (let k = 0; k < 5; k++) { ctx.fillStyle = k < Math.round(fam.activity * 5) ? PAL.coral : 'rgba(90,61,49,0.15)'; ctx.beginPath(); ctx.arc(x + 52 + k * 13, y + 76, 4.5, 0, 7); ctx.fill(); }
      if (fam.pets.length) text(ctx, `+ ${fam.pets.join(' & ')}`, x + 124, y + 76, { size: 12, align: 'left', color: PAL.cocoa, weight: 700 });
      const wy = y + 92, wh = Math.min(30, (ch - 150) / 3 + 4);
      m.wishes.forEach((w, k) => {
        const yy = wy + k * wh;
        if (yy + 24 > y + ch - 54 && ch < 230) return;
        const okc = w.score >= 0.75 ? PAL.mint : w.score >= 0.4 ? '#fff0c2' : '#f8d9d2';
        chip(ctx, w.label, x, yy, { color: okc, size: 13, h: 24 });
        ctx.font = font(13); const cw = ctx.measureText(w.label).width + 20;
        text(ctx, w.score >= 0.75 ? '✓' : w.score >= 0.4 ? '~' : '✗', x + cw + 12, yy + 13, { size: 16, color: w.score >= 0.75 ? '#3f8f5f' : w.score >= 0.4 ? '#b8862b' : PAL.terracotta });
      });
      if (ch >= 230) wrapText(ctx, `"${fam.blurb}"`, x, y + ch - 50 - 2 * 17, rw + 80, { size: 12, color: PAL.cocoa, lineH: 1.3, weight: 700 });
      // match ring + choose
      const mc = m.pct >= 80 ? '#5fae74' : m.pct >= 60 ? '#e9a23b' : PAL.coral;
      ring(ctx, W - 66, y + 54, 34, m.pct / 100 * Math.min(1, S.viewT * 1.5), mc, `${Math.round(m.pct * Math.min(1, S.viewT * 1.5))}%`, { lw: 9, size: 20 });
      text(ctx, isBest ? 'Best match' : 'match', W - 66, y + 104, { size: 12, color: isBest ? '#3f8f5f' : PAL.cocoa });
      ctx.restore();
      ui.button(ctx, { id: 'choose_' + i, x: W - 124, y: y + ch - 56, w: 100, h: 44, label: 'Choose', size: 18, color: isBest ? PAL.sage : undefined, onTap: () => this.confirmSend(d, fam, m) });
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
  petStroke(o, p, dog, opts, base) {
    const d = o.ptr ? Math.hypot(p.x - o.ptr.x, p.y - o.ptr.y) : 0;
    o.ptr = { x: p.x, y: p.y, at: S.t };
    o.dist += d; o.petT = S.t;
    o.leanTarget = Math.max(-1, Math.min(1, (p.x - base.x) / 140));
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
  cuddleLayout(dog) {
    const fw = S.fw, now = game.now();
    if (!fw.base) {
      const footY = H - 250;
      fw.base = fitPlace(dog, now, 50, 168, W - 100, footY - 168, { pose: 'sit', view: 'front', fill: 0.86 });
    }
    return fw.base;
  },
  fwDown(p) {
    const fw = S.fw, dog = S.result.dog;
    if (fw.phase !== 'cuddle' || !fw.opts) return;
    if (dogHitTest(dog, fw.opts, p)) { fw.petting = true; fw.ptr = { x: p.x, y: p.y, at: S.t }; fw.dist = 0; }
  },
  fwMove(p) {
    const fw = S.fw, dog = S.result.dog;
    if (!fw.petting) { fw.ptr = { x: p.x, y: p.y, at: S.t }; return; }
    const d = this.petStroke(fw, p, dog, fw.opts, fw.base);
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
    for (const th of [0.3, 0.65]) if (before < th && fw.love >= th) { const a = dogAnchors(S.result.dog, fw.opts); this.lick(fw, a.mouth.x, a.mouth.y); }
    if (!fw.full && fw.love >= 1) {
      fw.full = true; fw.fullT = S.t;
      S.fx.burst(W / 2, H * 0.4, 26, 'heart', { size: 30, speed: 380, spread: Math.PI * 2 });
      sfx('bark', { size: 0.5, variant: 'arf' });
    }
  },
  drawCuddle(ctx, res) {
    const { dog, family: fam } = res, fw = S.fw, now = game.now(), t = S.t;
    // golden-hour garden at your place
    sceneBg(ctx, 'garden', 0, 0, W, H * 0.9, t);
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(255,150,90,0.35)'); g.addColorStop(0.5, 'rgba(255,190,120,0.12)'); g.addColorStop(1, 'rgba(255,200,150,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#9fd08a'; ctx.fillRect(0, H * 0.9 - 2, W, H);
    const base = this.cuddleLayout(dog);
    const pet = S.t - fw.petT < 0.45, licking = S.t - fw.lickT < 0.7;
    const ptr = fw.ptr && S.t - fw.ptr.at < 1.5 ? { x: fw.ptr.x, y: fw.ptr.y } : null;
    const exp = licking ? 'excited' : pet ? 'blissful' : fw.full ? 'happy' : 'happy';
    // the dog leans into your hand (rotate around the feet) and wags harder as love fills
    ctx.save(); ctx.translate(base.x, base.y); ctx.rotate(fw.lean * 0.1); ctx.translate(-base.x, -base.y);
    fw.opts = { x: base.x + fw.lean * 16, y: base.y, scale: base.scale, now, view: 'front', pose: 'sit', t, expression: exp, tailWag: 0.6 + fw.love * 0.4, lookAt: ptr, key: 'cuddle' };
    // soft glow behind the dog
    const glow = ctx.createRadialGradient(base.x, base.y - base.scale * 70, 10, base.x, base.y - base.scale * 70, base.scale * 160);
    glow.addColorStop(0, `rgba(255,240,200,${0.35 + fw.love * 0.4})`); glow.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    drawDog(ctx, dog, fw.opts);
    ctx.restore();
    if (licking) {
      const a = Math.min(1, (0.7 - (S.t - fw.lickT)) * 3);
      ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2 + 120, 240); ctx.rotate(-0.15);
      text(ctx, 'lick!', 0, 0, { size: 34, color: PAL.coral, stroke: { color: PAL.white, width: 7 } }); ctx.restore();
    }
    // header
    text(ctx, 'One last cuddle', W / 2, 62, { size: 38, color: PAL.terracotta, stroke: { color: PAL.white, width: 8 } });
    text(ctx, fw.full ? `${dog.name} will never forget you.` : `Stroke ${dog.name} to say goodbye`, W / 2, 106, { size: 20, color: PAL.ink, stroke: { color: 'rgba(255,255,255,0.85)', width: 5 } });
    // love meter: five hearts
    const my = H - 196;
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

  // --- 2. the dog runs to its new family and goes inside with them ---
  drawGoHome(ctx, res) {
    const { dog, family: fam } = res, fw = S.fw, now = game.now(), t = fw.tl;
    const gy = Math.round(H * 0.66);
    // golden-hour sky
    const g = ctx.createLinearGradient(0, 0, 0, gy); g.addColorStop(0, '#ffc796'); g.addColorStop(0.6, '#ffe3bd'); g.addColorStop(1, '#fff2dc');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, gy);
    ctx.fillStyle = 'rgba(255,240,200,0.85)'; ctx.beginPath(); ctx.arc(W * 0.2, gy * 0.32, 44, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (const [cx, cy, r] of [[0.55, 0.16, 30], [0.63, 0.14, 40], [0.71, 0.17, 28], [0.1, 0.5, 22], [0.17, 0.48, 30]]) { ctx.beginPath(); ctx.arc(W * cx + Math.sin(S.t * 0.3 + cx * 9) * 8, gy * cy + 40, r, 0, 7); ctx.fill(); }
    // distant hills, trees and a neighbour's roof fill the horizon
    ctx.fillStyle = '#bcd897'; ctx.beginPath(); ctx.moveTo(0, gy - 40);
    for (let x = 0; x <= W; x += 30) ctx.lineTo(x, gy - 120 - Math.sin(x / W * Math.PI * 2.2 + 0.6) * 46 - Math.sin(x / 61) * 8);
    ctx.lineTo(W, gy); ctx.lineTo(0, gy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a9cf86'; ctx.beginPath(); ctx.moveTo(0, gy - 40);
    for (let x = 0; x <= W; x += 30) ctx.lineTo(x, gy - 80 - Math.sin(x / W * Math.PI * 1.4 + 2) * 30);
    ctx.lineTo(W, gy); ctx.lineTo(0, gy); ctx.closePath(); ctx.fill();
    for (const [tx, th] of [[38, 1.1], [96, 0.8], [150, 0.95]]) {
      ctx.fillStyle = '#7a5a3a'; ctx.fillRect(tx - 6, gy - 60 - 70 * th, 12, 80 * th);
      ctx.fillStyle = '#6aa863'; ctx.strokeStyle = 'rgba(90,61,49,0.5)'; ctx.lineWidth = 2;
      for (const [ox, oy, r] of [[0, -110, 42], [-26, -84, 32], [26, -86, 34]]) { ctx.beginPath(); ctx.arc(tx + ox * th, gy - 50 + oy * th, r * th, 0, 7); ctx.fill(); ctx.stroke(); }
    }
    // lawn + path to the door
    ctx.fillStyle = '#a7d38f'; ctx.fillRect(0, gy - 54, W, H);
    ctx.fillStyle = '#93c47c'; for (let i = 0; i < 40; i++) { const x = (i * 97) % W, y = gy - 40 + ((i * 53) % (H - gy)); ctx.fillRect(x, y, 3, 8); }
    const half = (HOME_HALF_W[fam.home] || 16) + 4, hs = Math.min(8.5, (W * 0.5) / (2 * half)), hx = W - 16 - half * hs, hbase = gy - 34, hy = hbase - 12 * hs;
    const door = fam.home === 'boat' ? { x: hx - 2 * hs, y: hy - 11 * hs, w: 5 * hs, h: 8 * hs } : { x: hx - 3 * hs, y: hy + 3 * hs, w: 6 * hs, h: 9 * hs };
    const doorC = { x: door.x + door.w / 2, y: door.y + door.h };
    ctx.fillStyle = '#ecd6b0';
    ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(200, H); ctx.quadraticCurveTo(W * 0.5, gy + 60, doorC.x + door.w * 0.6, doorC.y + 2); ctx.lineTo(doorC.x - door.w * 0.6, doorC.y + 2); ctx.quadraticCurveTo(W * 0.3, gy + 40, 0, H - 140); ctx.closePath(); ctx.fill();
    drawHome(ctx, fam.home, hx, hy, hs, { noBush: true });
    // the door: opens when the dog arrives, closes once everyone is inside
    const allIn = fw.closedAt != null;
    const open = allIn ? clamp01(1 - (t - fw.closedAt) / 0.4) : clamp01((t - 2.2) / 0.4);
    if (open > 0) {
      ctx.fillStyle = '#ffd98a'; ctx.fillRect(door.x, door.y, door.w, door.h);
      ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(door.x + 4, door.y + 4, door.w - 8, door.h * 0.4);
      ctx.fillStyle = PAL.cocoa; ctx.fillRect(door.x, door.y, door.w * (1 - open) + 3, door.h);
      ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.strokeRect(door.x, door.y, door.w, door.h);
    }
    // windows light up once home
    if (allIn && fam.home !== 'boat') {
      const a = clamp01((t - fw.closedAt) / 0.6);
      ctx.fillStyle = `rgba(255,217,122,${0.9 * a})`;
      if (fam.home === 'flat' || fam.home === 'loft') { for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) ctx.fillRect(hx + (-8 + c * 10) * hs, hy + (-13 + r * 9) * hs, 6 * hs, 5 * hs); }
      else for (const sx of [-1, 1]) { roundRect(ctx, hx + sx * 8 * hs - 2 * hs, hy - 1 * hs, 4 * hs, 3.4 * hs, 4); ctx.fill(); }
    }
    // bunting + welcome sign
    const bY = hy - 22 * hs + 10;
    if (bY > 120) {
      ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(hx - 120, bY); ctx.quadraticCurveTo(hx, bY + 40, hx + 130, bY); ctx.stroke();
      for (let i = 0; i < 8; i++) { const u = (i + 0.5) / 8, bx = hx - 120 + u * 250, by = bY + Math.sin(u * Math.PI) * 20;
        ctx.fillStyle = [PAL.coral, PAL.butter, PAL.sky, PAL.sage][i % 4]; ctx.beginPath(); ctx.moveTo(bx - 11, by); ctx.lineTo(bx + 11, by); ctx.lineTo(bx, by + 22 + Math.sin(S.t * 3 + i) * 2); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      text(ctx, `Welcome home, ${dog.name}!`, Math.min(hx - 10, W - 160), bY - 30, { size: 20, color: PAL.terracotta, stroke: { color: PAL.white, width: 6 }, maxWidth: 300 });
    }
    // people + dog, drawn back-to-front by feet position
    const ms = fam.members, n = ms.length;
    const ps = Math.min(1.4, 280 / ((n - 1) * 46 + 60));
    const k = ps * DOG_PER_PERSON * 1.4;
    const fx0 = Math.max(150, hx - 40 - (n - 1) * 46 * ps);
    const greetX = fx0 - 70 * ps - 30;
    const actors = [];
    let lastIn = 4.3; // the dog goes in first
    ms.forEach((m, i) => {
      const sx = fx0 + i * 46 * ps, start = 3.4 + i * 0.35;
      const d = Math.hypot(doorC.x - sx, doorC.y - gy), dur = d / 150;
      const u = clamp01((t - start) / dur);
      lastIn = Math.max(lastIn, start + dur);
      if (u >= 1) return;
      const x = lerp(sx, doorC.x, u), y = lerp(gy, doorC.y, u), sc = ps * lerp(1, 0.82, u);
      const walking = u > 0, hop = walking ? Math.abs(Math.sin((t - start) * 9)) * 4 * ps : 0;
      const hugging = !walking && t > 1.9 && i === 0;
      actors.push({ y, draw: () => { ctx.save(); ctx.globalAlpha = clamp01((1 - u) * 6); drawPerson(ctx, m, x, y - hop, sc, S.t + i * 0.7, { wave: !walking && !hugging && i % 2 === 0, waveSide: 1, hug: hugging }); ctx.restore(); } });
    });
    // the dog: run to the family, greet them, then trot inside first
    const start = { x: 80, y: H - 300 };
    let dx, dy, pose, facing = 1, sc = k, exp = 'excited', alpha = 1;
    const lookBack = S.t - fw.lookBackT < 1.0 && !fw.dogIn;
    if (t < 1.9) { const u = ease(t / 1.9); dx = lerp(start.x, greetX, u); dy = lerp(start.y, gy + 6, u); sc = k * lerp(1.35, 1, u); pose = t < 1.75 ? 'run' : 'stand'; }
    else if (t < 3.1) { dx = greetX; dy = gy + 6; pose = Math.floor((t - 1.9) * 3) % 2 ? 'jump' : 'stand'; }
    else {
      const u = clamp01((t - 3.1) / 1.1);
      dx = lerp(greetX, doorC.x, u); dy = lerp(gy + 6, doorC.y, u); sc = k * lerp(1, 0.82, u); pose = 'run'; alpha = clamp01((1 - u) * 5);
      if (u >= 1 && !fw.dogIn) { fw.dogIn = true; sfx('bark', { size: 0.4, vol: 0.4 }); }
    }
    if (lookBack) { pose = 'sit'; facing = -1; exp = 'excited'; }
    if (t >= 1.9 && !S.hearted) { S.hearted = true; S.fx.burst(greetX, gy - 80, 16, 'heart', { size: 26 }); sfx('bark', { size: 0.5, variant: 'arf', count: 2 }); }
    if (t > 1.9 && t < 3.1 && Math.random() < 0.06) S.fx.burst(greetX + (Math.random() - 0.5) * 60, gy - 70, 1, 'heart', { size: 18, speed: 80 });
    if (!fw.dogIn) actors.push({ y: dy, draw: () => { ctx.save(); ctx.globalAlpha = alpha; drawDog(ctx, dog, { x: dx, y: dy, scale: sc, now, pose, t: S.t, expression: exp, tailWag: 1, facing, key: 'gohome' }); ctx.restore(); } });
    fw.dogPos = { x: dx, y: dy - 60 * sc };
    actors.sort((a, b) => a.y - b.y).forEach(a => a.draw());
    if (fw.closedAt == null && t > lastIn + 0.1) { fw.closedAt = t; sfx('pop'); }
    // a heart floats up from the house once the door closes
    if (allIn && t - fw.closedAt > 0.5 && !fw.homeHeart) { fw.homeHeart = true; S.fx.burst(hx, hy - 14 * hs, 10, 'heart', { size: 28, speed: 160 }); sfx('heart'); }
    // your waving hand (bottom-left), and the dog turns back to look at you
    const wt = S.t - fw.waveT;
    if (wt < 1.4) {
      const a = clamp01(Math.min(wt * 6, (1.4 - wt) * 4)), ang = -0.5 + Math.sin(wt * 13) * 0.35;
      ctx.save(); ctx.globalAlpha = a; ctx.translate(70, H + 20); ctx.rotate(ang);
      ctx.lineCap = 'round'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 64; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -230); ctx.stroke();
      ctx.strokeStyle = '#7fb3d9'; ctx.lineWidth = 58; ctx.stroke();
      ctx.fillStyle = '#f3c9a6'; ctx.lineWidth = 4;
      for (let f = 0; f < 4; f++) { ctx.save(); ctx.translate(-24 + f * 16, -290); ctx.rotate((f - 1.5) * 0.12); roundRect(ctx, -7, -34, 14, 46, 7); ctx.fill(); ctx.stroke(); ctx.restore(); }
      ctx.save(); ctx.translate(30, -250); ctx.rotate(0.9); roundRect(ctx, -7, -30, 14, 40, 7); ctx.fill(); ctx.stroke(); ctx.restore();
      ctx.beginPath(); ctx.ellipse(0, -262, 36, 38, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // banner
    const pop = Math.min(1, fw.phaseT * 3);
    ctx.save(); ctx.translate(W / 2, 66); ctx.scale(pop, pop);
    panel(ctx, -205, -36, 410, 72, { fill: allIn ? PAL.sage : PAL.coral, r: 36 });
    text(ctx, allIn ? `${dog.name} is home.` : `Goodbye, ${dog.name}!`, 0, 2, { size: 32, color: PAL.white, stroke: { color: PAL.cocoa, width: 5 }, maxWidth: 380 });
    ctx.restore();
    // caption card
    const cy = H - 190;
    panel(ctx, 30, cy, W - 60, 74, { fill: 'rgba(255,250,240,0.95)', r: 24 });
    const cap = allIn ? `The door closes, the lights come on. ${fam.name} ${fam.members.length > 1 ? 'have' : 'has'} a new best friend.` : t < 1.9 ? `${dog.name} runs to ${fam.name}...` : t < 3.1 ? `...and ${fam.members.find(m => m.age === 'kid')?.n || fam.members[0].n} gets the first hug.` : 'Tap Wave and see who looks back!';
    wrapText(ctx, cap, W / 2, cy + (cap.length > 48 ? 12 : 24), W - 110, { size: 18, align: 'center', lineH: 1.3 });
    if (allIn && t - fw.closedAt > 1.0) {
      ui.button(ctx, { id: 'farewell_next', x: W / 2 - 150, y: H - 92, w: 300, h: 70, icon: 'heart', label: 'Continue', onTap: () => { fw.phase = 'thanks'; fw.phaseT = 0; sfx('mail'); ui.resetButtons(); } });
    } else {
      ui.button(ctx, { id: 'farewell_wave2', x: W / 2 - 150, y: H - 92, w: 300, h: 70, icon: 'heart', label: fw.dogIn ? 'Wave at the window' : `Wave to ${dog.name}`, style: 'secondary', color: PAL.butter, onTap: () => {
        fw.waveT = S.t;
        if (!fw.dogIn) { fw.lookBackT = S.t; sfx('bark', { size: 0.5, variant: 'woof' }); S.fx.burst(fw.dogPos.x, fw.dogPos.y, 6, 'heart', { size: 22 }); }
        else { sfx('bark', { size: 0.4, vol: 0.35 }); S.fx.burst(hx, hy, 5, 'heart', { size: 22, speed: 140 }); }
      } });
    }
  },

  // --- 3. a gentle thank-you card (rewards live here, after the goodbye) ---
  drawThanks(ctx, res) {
    const { dog, family: fam, match, rewards: rw, levelUp } = res, t = S.fw.phaseT, now = game.now();
    bg(ctx, '#fdebd5', '#f6d5b2');
    const pop = ease(t * 2.5);
    const phh = Math.min(420, H - 760), off = Math.max(0, (H - 110 - (phh + 62 + 370)) / 2 - 24);
    ctx.save(); ctx.globalAlpha = pop; ctx.translate(0, (1 - pop) * 30);
    // a first family photo
    ctx.translate(0, off);
    polaroid(ctx, W / 2, 34 + phh / 2, Math.min(W - 70, phh * 1.08), phh, -0.035, (c, x, y, w, h) => dogPhoto(c, dog, now, 'garden', 'sit', x, y, w, h, S.t, { fam, members: fam.members.length > 1 ? [0, 1] : [0], key: 'thx' }),
      `${dog.name} & ${fam.name}`, { pin: PAL.coral, captionSize: 16 });
    const cy = phh + 62;
    letterPaper(ctx, 30, cy, W - 60, 370);
    text(ctx, `Thank you, ${st().playerName || 'friend'}`, W / 2, cy + 38, { size: 28, color: PAL.terracotta });
    wrapText(ctx, `Because of you, ${dog.name} has a family. ${fam.name} sent a donation to ${RESCUE.name} to say thanks, and they promise to write as ${dog.name} grows.`,
      W / 2, cy + 66, W - 130, { size: 17, align: 'center', lineH: 1.4 });
    text(ctx, `${match}% match${match >= 85 ? ' · a perfect fit' : match >= 65 ? ' · a great fit' : ''}`, W / 2, cy + 176, { size: 17, color: match >= 80 ? '#3f8f5f' : PAL.terracotta });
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
  adLayout(dog) {
    const ad = S.ad, now = game.now();
    if (!ad.base) ad.base = fitPlace(dog, now, 60, 210, W - 120, H - 300 - 210, { pose: 'sit', view: 'front', fill: 0.9 });
    return ad.base;
  },
  adDown(p) {
    const ad = S.ad, dog = S.result.dog;
    if (ad.phase === 'call') { ad.phase = 'run'; ad.pt = 0; sfx('bark', { size: 0.5, variant: 'arf', count: 2 }); return; }
    if (ad.phase === 'arms' && ad.collarBox && p.x > ad.collarBox.x && p.x < ad.collarBox.x + ad.collarBox.w && p.y > ad.collarBox.y && p.y < ad.collarBox.y + ad.collarBox.h) return this.placeCollar();
    if ((ad.phase === 'arms' || ad.phase === 'cert') && ad.opts && dogHitTest(dog, ad.opts, p)) {
      if (ad.phase === 'arms' && !ad.collarT && ad.neck && Math.hypot(p.x - ad.neck.x, p.y - ad.neck.y) < 70) return this.placeCollar();
      ad.petting = true; ad.ptr = { x: p.x, y: p.y, at: S.t }; ad.dist = 0;
    }
  },
  adMove(p) {
    const ad = S.ad, dog = S.result.dog;
    if (!ad.petting) return;
    const before = ad.stroke || 0;
    ad.stroke = before + this.petStroke(ad, p, dog, ad.opts, ad.base);
    if (Math.floor(ad.stroke / 600) > Math.floor(before / 600)) { const a = dogAnchors(dog, ad.opts); this.lick(ad, a.mouth.x, a.mouth.y); }
  },
  adTap(p) { S.fx.burst(p.x, p.y - 10, 4, 'heart', { size: 22 }); S.ad.petT = S.t; sfx('heart', { vol: 0.5 }); },
  placeCollar() {
    const ad = S.ad; if (ad.collarT != null) return;
    ad.collarT = S.t; sfx('whoosh');
  },
  drawAdopt(ctx) {
    const res = S.result; if (!res || !S.ad) return this.setView('hub');
    const dog = res.dog, ad = S.ad, now = game.now(), t = S.t;
    ctx.fillStyle = '#ffe3ea'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(W / 2, H * 0.4); ctx.rotate(t * 0.12);
    for (let i = 0; i < 20; i++) { ctx.fillStyle = i % 2 ? 'rgba(255,217,122,0.35)' : 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, H, i * Math.PI / 10, (i + 1) * Math.PI / 10); ctx.fill(); }
    ctx.restore();
    // your living room floor
    const fy = H * 0.62;
    ctx.fillStyle = '#e2b98a'; ctx.fillRect(0, fy, W, H); ctx.fillStyle = '#c99a6b'; ctx.fillRect(0, fy - 6, W, 8);
    ctx.strokeStyle = 'rgba(90,61,49,0.15)'; ctx.lineWidth = 2; for (let yy = fy + 30; yy < H; yy += 38) { ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W, yy); ctx.stroke(); }
    // a round rug (where the dog waits)
    ctx.save(); ctx.translate(W / 2, fy + 90); ctx.scale(1, 0.28);
    for (const [r, c] of [[200, '#e98f7a'], [160, '#f6c36a'], [118, '#e98f7a'], [76, '#fbe3c6']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); }
    ctx.restore();
    const base = this.adLayout(dog);
    const p = ad.phase, u = ad.pt;
    const certUp = p === 'cert' ? ease(u / 0.6) : 0;
    // everything shifts up and shrinks a little when the certificate slides in
    ctx.save(); ctx.translate(W / 2, 140); ctx.scale(1 - 0.3 * certUp, 1 - 0.3 * certUp); ctx.translate(-W / 2, -140);
    if (p === 'call' || p === 'run') {
      const far = { x: W / 2, y: fy + 96, scale: base.scale * 0.42 };
      let x = far.x, y = far.y, sc = far.scale, pose = 'sit', exp = 'happy';
      if (p === 'run') {
        const v = ease(u / 0.85);
        sc = lerp(far.scale, base.scale, v); y = lerp(far.y, base.y, v) - Math.abs(Math.sin(u * 16)) * 26 * (1 - v * 0.6); pose = 'stand'; exp = 'excited';
        if (u > 0.85) { ad.phase = 'arms'; ad.pt = 0; S.fx.burst(W / 2, base.y - base.scale * 120, 40, 'confetti', { colors: CONFETTI, speed: 480, spread: Math.PI * 1.8, size: 18, life: 2.4 }); S.fx.burst(W / 2, base.y - base.scale * 100, 14, 'heart', { size: 28, speed: 300 }); sfx('success'); }
      }
      drawDog(ctx, dog, { x, y, scale: sc, now, pose, t, expression: exp, tailWag: 1, view: 'front', key: 'adopt' });
      if (p === 'call') {
        const b = 1 + Math.sin(t * 5) * 0.06;
        ctx.save(); ctx.translate(W / 2, far.y + 50); ctx.scale(b, b);
        chip(ctx, `Tap to call ${dog.name}!`, 0, -18, { align: 'center', color: PAL.white, size: 20, h: 40, ic: 'heart' });
        ctx.restore();
      }
    } else {
      // in your arms
      const pet = S.t - ad.petT < 0.45, licking = S.t - ad.lickT < 0.7;
      const ptr = ad.ptr && S.t - ad.ptr.at < 1.5 ? { x: ad.ptr.x, y: ad.ptr.y } : null;
      const hop = p === 'arms' && u < 0.35 ? Math.sin(u / 0.35 * Math.PI) * 50 : 0;
      const collarOn = ad.collarT != null && S.t - ad.collarT > 0.5;
      ctx.save(); ctx.translate(base.x, base.y); ctx.rotate(ad.lean * 0.1); ctx.translate(-base.x, -base.y);
      // the collar is drawn here (on the neck, below the chin), so the renderer's own neck item is switched off
      ad.opts = { x: base.x + ad.lean * 14, y: base.y - hop, scale: base.scale, now, view: 'front', pose: 'sit', t, expression: licking ? 'excited' : pet ? 'blissful' : 'happy', tailWag: 1, lookAt: ptr, key: 'adopt', accessory: null };
      drawDog(ctx, dog, ad.opts);
      const an = dogAnchors(dog, ad.opts);
      const bb = dogBounds(dog, ad.opts);
      const R = (an.mouth.y - an.head.y) / 1.15, chin = an.head.y + 0.6 * R + R * 1.12;
      ad.neck = { x: an.head.x, y: chin + R * 0.42, rx: R * 0.62 };
      if (collarOn) this.drawCollar(ctx, ad.neck.x, ad.neck.y, ad.neck.rx, t);
      ctx.restore();
      // your arms come up from the bottom of the screen and wrap round the dog's sides
      const cx = base.x + ad.lean * 14, sideY = base.y - hop - bb.h * 0.3;
      for (const sx of [-1, 1]) {
        ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        const x0 = cx + sx * W * 0.46, y0 = H + 50, hx = cx + sx * bb.w * 0.4, hy = sideY;
        const c1x = cx + sx * (bb.w * 0.72 + 30), c1y = base.y - 10;
        ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 70; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(c1x, c1y, hx + sx * 26, hy + 18); ctx.stroke();
        ctx.strokeStyle = sx < 0 ? '#86b8de' : '#7aaed6'; ctx.lineWidth = 63; ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 14; ctx.beginPath(); ctx.moveTo(x0 - sx * 18, y0); ctx.quadraticCurveTo(c1x - sx * 18, c1y, hx + sx * 10, hy + 10); ctx.stroke();
        // cuff + hand resting on the dog's side, fingers curling over the fur
        ctx.fillStyle = '#5f8fbf'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3.5;
        ctx.save(); ctx.translate(hx + sx * 26, hy + 18); ctx.rotate(sx * -0.5); roundRect(ctx, -34, -10, 68, 22, 10); ctx.fill(); ctx.stroke(); ctx.restore();
        ctx.fillStyle = '#f3c9a6';
        ctx.beginPath(); ctx.ellipse(hx + sx * 6, hy, 30, 34, sx * 0.35, 0, 7); ctx.fill(); ctx.stroke();
        for (let f = 0; f < 4; f++) { ctx.save(); ctx.translate(hx - sx * (12 + f * 3), hy - 22 + f * 14); ctx.rotate(sx * (1.4 + f * 0.08)); roundRect(ctx, -7, -20, 14, 30, 7); ctx.fill(); ctx.stroke(); ctx.restore(); }
        ctx.restore();
      }
      if (licking) { const a = clamp01((0.7 - (S.t - ad.lickT)) * 3); ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2 + 130, 230); ctx.rotate(-0.15); text(ctx, 'lick!', 0, 0, { size: 34, color: PAL.coral, stroke: { color: PAL.white, width: 7 } }); ctx.restore(); }
      // the collar: floats above, tap it and it settles round the neck
      if (!collarOn) {
        const home = { x: W / 2, y: 196 };
        let cx = home.x, cy = home.y + Math.sin(t * 3) * 6, cs = 1;
        if (ad.collarT != null) { const v = ease((S.t - ad.collarT) / 0.5); cx = lerp(home.x, ad.neck.x, v); cy = lerp(home.y, ad.neck.y, v); cs = lerp(1, ad.neck.rx / 58, v); }
        this.drawCollar(ctx, cx, cy, 58 * cs, t, true);
        ad.collarBox = { x: home.x - 90, y: home.y - 50, w: 180, h: 110 };
        if (ad.collarT == null && p === 'arms' && u > 0.6) {
          const b = 1 + Math.sin(t * 5) * 0.05;
          ctx.save(); ctx.translate(W / 2, 112); ctx.scale(b, b);
          chip(ctx, `Tap the collar to put it on ${dog.name}`, 0, -18, { align: 'center', color: PAL.white, size: 18, h: 38, ic: 'collar' });
          ctx.restore();
        }
      } else if (!ad.clicked) {
        ad.clicked = true; ad.phase = 'cert'; ad.pt = 0;
        dog.accessory = 'collar_red'; game.save();
        S.fx.burst(ad.neck.x, ad.neck.y, 12, 'sparkle', { size: 20, speed: 260, spread: Math.PI * 2 });
        S.fx.burst(W / 2, 200, 60, 'confetti', { colors: CONFETTI, speed: 520, spread: Math.PI * 1.8, size: 20, life: 2.6 });
        sfx('unlock'); sfx('bark', { size: 0.5, variant: 'arf', count: 2 });
      }
    }
    ctx.restore();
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

  // The red collar: a band round the neck (front half shows) with a gold paw tag. rx = half width.
  drawCollar(ctx, x, y, rx, t, whole = false) {
    const ry = rx * 0.3, lw = Math.max(5, rx * 0.24);
    ctx.save(); ctx.lineCap = 'round';
    ctx.beginPath(); if (whole) ctx.ellipse(x, y, rx, ry, 0, 0, 7); else ctx.ellipse(x, y - ry, rx, ry, 0, 0.08, Math.PI - 0.08);
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = lw + 5; ctx.stroke();
    ctx.strokeStyle = '#d84a3a'; ctx.lineWidth = lw; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = lw * 0.25; ctx.beginPath();
    if (whole) ctx.ellipse(x, y - lw * 0.15, rx * 0.96, ry * 0.9, 0, 0.3, Math.PI - 0.3); else ctx.ellipse(x, y - ry - lw * 0.15, rx * 0.96, ry, 0, 0.35, Math.PI - 0.35); ctx.stroke();
    const tx = x, ty = whole ? y + ry + lw * 0.9 : y + lw * 0.9, tr = Math.max(6, rx * 0.24), sw = Math.sin(t * 3) * 0.15;
    ctx.save(); ctx.translate(tx, ty - tr * 0.6); ctx.rotate(sw); ctx.translate(0, tr * 0.6);
    ctx.fillStyle = '#f2c14e'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = Math.max(2, tr * 0.2); ctx.beginPath(); ctx.arc(0, 0, tr, 0, 7); ctx.fill(); ctx.stroke();
    icon(ctx, 'paw', 0, 0, tr * 1.05, PAL.cocoa); ctx.restore();
    ctx.restore();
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
        if (m.photo) dogPhoto(c, dog, at, m.photo.scene, m.photo.pose, x, yy, w, h, S.t, { fam, framing: m.photo.framing, members: m.photo.members || [0], key: 'letter' + m.id });
        else if (m.kind === 'growth' && m.to) drawGrewUp(c, dog, { from: m.from, to: m.to, at: m.at }, x, yy, w, h, S.t, Math.min(now, m.at + 2 * DAY), S.viewT);
        else { sceneBg(c, 'garden', x, yy, w, h, S.t); drawDogFit(c, dog, x + 14, yy + 14, w - 28, h - 20, { now: at, t: S.t, expression: moodFace(dog), tailWag: 0.9, key: 'letter' + m.id }); }
      }, m.photo ? `${dog.name}, ${stageOf(dog, at).label.toLowerCase()} · ${ageLabel(dog, at)}` : m.kind === 'growth' && m.to ? `${dog.name} grew up!` : dog.name, { pin: PAL.coral, captionSize: 15 });
      y += phh + 24;
      if (alum && m.photo) { text(ctx, `Day ${Math.max(1, Math.round((at - alum.homedAt) / DAY))} in ${dog.sex === 'girl' ? 'her' : 'his'} new home`, W / 2, y, { size: 14, color: PAL.cocoa }); y += 20; }
      // growth album: every photo so far, all at the same scale, so you can watch the dog grow up
      const past = alum ? (alum.letters || []).filter(l => l.at <= at) : [];
      const shots = past.length > 5 ? [past[0], ...past.slice(-4)] : past;
      if (shots.length >= 2) {
        // one shared scale (fitted to the grown-up dog in every pose) so the puppy visibly grows across the album
        const n = shots.length, bw = Math.min(84, (W - 120 - (n - 1) * 8) / n), bh = bw * 1.05;
        const adultAt = Math.max(at, dog.birthAt + 20 * MS_PER_DOG_MONTH);
        const k = Math.min(...shots.map(l => Math.min(fitScale(dog, adultAt, bw - 8, bh - 10, l.pose || 'sit'), fitScale(dog, l.at, bw - 8, bh - 10, l.pose || 'sit'))));
        const x0 = W / 2 - (n * bw + (n - 1) * 8) / 2;
        text(ctx, `${dog.name}'s album`, W / 2, y + 6, { size: 14, color: PAL.terracotta });
        shots.forEach((l, i) => {
          const bx = x0 + i * (bw + 8), byy = y + 18, cur = l.at === at;
          ctx.fillStyle = cur ? PAL.butter : '#fff'; roundRect(ctx, bx - 3, byy - 3, bw + 6, bh + 34, 8); ctx.fill(); ctx.strokeStyle = 'rgba(90,61,49,0.4)'; ctx.lineWidth = 1.5; ctx.stroke();
          ctx.save(); ctx.beginPath(); ctx.rect(bx, byy, bw, bh); ctx.clip();
          const pose = l.pose || 'sit', fc = i % 2 ? -1 : 1;
          sceneBg(ctx, l.scene || 'garden', bx, byy, bw, bh, S.t);
          const b = dogBounds(dog, { x: 0, y: 0, scale: k, now: l.at, pose, facing: fc, t: 0, blend: false });
          drawDogG(ctx, dog, { x: bx + bw / 2 - (b.x + b.w / 2), y: byy + bh - 4, scale: k, now: l.at, pose, t: S.t, facing: fc, expression: pose === 'sleep' ? 'sleepy' : 'happy', tailWag: 0.6, key: 'alb' + i, blend: false });
          ctx.restore();
          const am = Math.floor((l.at - dog.birthAt) / MS_PER_DOG_MONTH);
          text(ctx, `Day ${Math.max(1, Math.round((l.at - alum.homedAt) / DAY))}`, bx + bw / 2, byy + bh + 9, { size: 11, color: PAL.cocoa });
          text(ctx, am < 24 ? `${am} mo` : `${Math.floor(am / 12)} yrs`, bx + bw / 2, byy + bh + 22, { size: 11, color: PAL.terracotta });
        });
        y += bh + 62;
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
    } else if (m.action === 'meet' && s.dogs.some(d => d.id === m.dogId && d.status === 'foster')) {
      ui.button(ctx, { id: 'mail_meet', x: W / 2 - 150, y: by, w: 300, h: 70, icon: 'house', label: 'Meet the families', color: PAL.sage, onTap: () => this.setView('apply', { dogId: m.dogId }) });
    } else if (m.action === 'offers' && s.foster.offers.some(o => o.id === m.offerId)) {
      ui.button(ctx, { id: 'mail_offers', x: W / 2 - 150, y: by, w: 300, h: 70, icon: 'heart', label: 'See foster offers', onTap: () => this.setView('hub', { tab: 'offers' }) });
    } else {
      ui.button(ctx, { id: 'mail_ok', x: W / 2 - 120, y: by, w: 240, h: 70, label: 'Back to mail', style: 'secondary', onTap: () => this.setView('hub', { tab: 'mail' }) });
    }
  },
};
