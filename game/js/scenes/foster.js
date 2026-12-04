// Scene: foster centre. Hub for fostering: your dogs + readiness, foster offers, mailbox, alumni wall,
// families applying (match %), farewell ceremony, "adopt myself" celebration, letters with photos.
// Open sub-views directly with game.go('foster', { view: 'dog'|'apply'|'letter', dogId, mailId, tab }).
import { game } from '../game.js';
import { ui, PAL, text, wrapText, panel, roundRect, icon, font } from '../ui.js';
import { drawNav, NAV_H } from '../nav.js';
import { W, H, MAX_DOGS_AT_HOME } from '../config.js';
import { ageLabel, stageOf, moodOf } from '../state.js';
import { BREEDS } from '../data/breeds.js';
import { FAMILY_BY_ID, HOMES, kidsOf } from '../data/families.js';
import { RESCUE } from '../data/names.js';
import { drawDog } from '../dog/render.js';
import { drawFamily, drawHome, drawPet, drawCoordinator } from '../foster/people.js';
import { sceneBg, polaroid, dogPhoto, ring, chip, tick, letterPaper, envelope, Particles, CONFETTI, drawDogFit, fitScale } from '../foster/art.js';
import { ensureFoster, ensureDog, readiness, matchFor, rewardsFor, sendToFamily, adoptSelf, acceptOffer, dogFromSeed, starLevel, TITLES, UNLOCKS,
  unreadCount, findDog, findAlum, hasRoom, pickApplicants, DAY, HOUR } from '../foster/logic.js';

const TABS = [
  { id: 'dogs', label: 'My dogs', ic: 'paw' },
  { id: 'offers', label: 'Offers', ic: 'house' },
  { id: 'mail', label: 'Mail', ic: 'heart' },
  { id: 'alumni', label: 'Alumni', ic: 'star' },
];
const TOP = 226; // content starts here on the hub

let S = null;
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
    S = { t: 0, tab: p.tab || 'dogs', view: p.view || 'hub', dogId: p.dogId || null, mailId: p.mailId || null, scroll: { mail: 0, alumni: 0 },
      drag: null, fx: new Particles(), viewT: 0, result: null, rows: [] };
    if (S.view === 'letter' && !S.mailId && st().mail[0]) S.mailId = st().mail[0].id;
    if (S.view === 'apply' || S.view === 'dog') { if (!S.dogId) S.dogId = st().dogs.find(d => d.readyForHome)?.id || st().dogs[0]?.id; }
    if (S.view === 'letter') this.openMail(S.mailId);
    if (p.view === 'farewell' || p.view === 'adopt') S.view = 'hub'; // ceremonies only via actions
    this.busy = false;
  },
  exit() { this.busy = false; },
  update(dt) { if (!S) return; S.t += dt; S.viewT += dt; S.fx.update(dt); },
  setView(v, extra = {}) { Object.assign(S, extra); S.view = v; S.viewT = 0; ui.resetButtons(); this.busy = v === 'farewell' || v === 'adopt'; },
  onBack() {
    if (!S) return false;
    if (S.view === 'farewell' || S.view === 'adopt') { this.setView('hub', { tab: S.view === 'adopt' ? 'dogs' : 'alumni' }); return true; }
    if (S.view === 'apply') { this.setView('dog'); return true; }
    if (S.view !== 'hub') { this.setView('hub'); return true; }
    return false;
  },

  // ---------- input (scroll + row taps for mail/alumni) ----------
  onDown(p) { S.drag = { x: p.x, y: p.y, y0: p.y, moved: 0 }; },
  onMove(p) {
    if (!S.drag) return;
    const dy = p.y - S.drag.y; S.drag.y = p.y; S.drag.moved += Math.abs(dy);
    if (S.view === 'hub' && (S.tab === 'mail' || S.tab === 'alumni')) S.scroll[S.tab] = Math.max(0, S.scroll[S.tab] - dy);
  },
  onUp(p) {
    const d = S.drag; S.drag = null;
    if (!d || d.moved > 12) return;
    for (const r of S.rows) if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) { r.onTap(); return; }
  },

  openMail(id) {
    const m = st().mail.find(x => x.id === id);
    if (!m) return;
    if (!m.read) { m.read = true; game.save(); }
    this.setView('letter', { mailId: id });
    game.audio && game.audio.play('pop');
  },

  // ---------- actions ----------
  doAccept(o) {
    const dog = acceptOffer(st(), o.id, game.now());
    if (!dog) { ui.toast('Your home is full right now', { icon: 'house' }); return; }
    game.save(); game.audio && game.audio.play('bark');
    ui.toast(`${dog.name} has arrived!`, { icon: 'heart' });
    S.fx.burst(W / 2, H / 2, 16, 'heart');
    this.setView('dog', { dogId: dog.id });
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
    game.save(); game.audio && game.audio.play('success');
    this.setView('farewell', { result: res });
  },
  confirmAdopt(dog) {
    ui.dialog({ title: `Adopt ${dog.name}?`, h: 360,
      body: `${dog.name} will stay with you forever and keep one of your ${MAX_DOGS_AT_HOME} home spots for good. Families will no longer apply. Are you sure?`,
      buttons: [{ id: 'adopt_no', label: 'Not yet' }, { id: 'adopt_yes', label: 'Adopt!', onTap: () => this.doAdopt(dog) }] });
  },
  doAdopt(dog) {
    const res = adoptSelf(st(), dog.id, game.now());
    if (!res) return;
    game.save(); game.audio && game.audio.play('success');
    this.setView('adopt', { result: res });
    S.fx.burst(W / 2, H * 0.35, 60, 'confetti', { colors: CONFETTI, speed: 520, spread: Math.PI * 1.8, size: 20, life: 2.6 });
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
    S.fx.draw(ctx);
  },

  drawHeader(ctx) {
    const s = st(), lv = starLevel(s.fosterStars);
    text(ctx, 'Foster Centre', 24, 40, { size: 32, align: 'left', color: PAL.terracotta, stroke: { color: PAL.white, width: 7 } });
    text(ctx, RESCUE.name, 26, 72, { size: 15, align: 'left', color: PAL.cocoa });
    // currencies
    let x = W - 20;
    for (const [ic, val] of [['coin', s.money], ['paw', s.pawPoints]]) {
      ctx.font = font(18); const w = ctx.measureText(String(val)).width + 50;
      x -= w; panel(ctx, x, 22, w, 36, { fill: PAL.white, r: 18, shadow: false });
      icon(ctx, ic, x + 18, 40, 22); text(ctx, String(val), x + 34, 41, { size: 18, align: 'left' }); x -= 8;
    }
    // reputation card
    const y = 92;
    panel(ctx, 18, y, W - 36, 74, { fill: PAL.cream, r: 20 });
    const pulse = 1 + Math.sin(S.t * 3) * 0.05;
    ctx.save(); ctx.translate(58, y + 37); ctx.scale(pulse, pulse); icon(ctx, 'star', 0, 0, 52, PAL.butter); ctx.restore();
    text(ctx, String(s.fosterStars), 58, y + 39, { size: 17, color: PAL.cocoa });
    text(ctx, lv.title, 96, y + 24, { size: 21, align: 'left' });
    bar(ctx, 96, y + 42, W - 260, 14, lv.progress, PAL.coral);
    text(ctx, lv.next != null ? `${lv.next - s.fosterStars} ★ to ${lv.nextTitle}` : 'Highest honour!', 96, y + 66, { size: 12, align: 'left', color: PAL.cocoa, weight: 700 });
    text(ctx, `${s.foster.homed} homed · ${s.foster.adopted} adopted`, W - 34, y + 24, { size: 13, align: 'right', color: PAL.cocoa, weight: 700 });
    ui.button(ctx, { id: 'f_titles', x: W - 140, y: y + 36, w: 108, h: 30, label: 'Titles', size: 15, style: 'secondary', color: PAL.butter, onTap: () => this.showTitles() });
  },

  drawTabs(ctx) {
    const s = st(), y = 176, tw = (W - 36) / TABS.length;
    const badge = { offers: s.foster.offers.length, mail: unreadCount(s), dogs: s.dogs.filter(d => d.readyForHome).length };
    TABS.forEach((tb, i) => {
      const sel = S.tab === tb.id, x = 18 + i * tw;
      ui.button(ctx, { id: 'tab_' + tb.id, x: x + 3, y, w: tw - 6, h: 42, label: tb.label, size: 17, style: sel ? 'primary' : 'secondary', color: sel ? PAL.coral : PAL.cream,
        onTap: () => { S.tab = tb.id; S.viewT = 0; game.audio && game.audio.play('tap'); } });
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
      sceneBg(ctx, adopted ? 'sofa' : ['garden', 'park', 'sofa'][i], 30, y + 10, pw, ch - 20, S.t);
      drawDogFit(ctx, d, 38, y + 22, pw - 16, ch - 38, { now, pose: moodOf(d) < 35 ? 'lie' : 'sit', t: S.t + i, expression: moodOf(d) < 35 ? 'sad' : 'happy', tailWag: d.bond / 100, facing: i % 2 ? -1 : 1 });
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
      sceneBg(ctx, o.kind === 'senior' ? 'sofa' : 'park', 30, y + 10, pw, ch - 20, S.t);
      drawDogFit(ctx, d, 38, y + 22, pw - 16, ch - 38, { now, pose: o.tags.includes('Shy') ? 'lie' : 'sit', t: S.t + i * 2, expression: o.tags.includes('Shy') ? 'curious' : 'happy', tailWag: o.tags.includes('Shy') ? 0.2 : 0.8 });
      ctx.restore(); ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, 30, y + 10, pw, ch - 20, 16); ctx.stroke();
      const x = 30 + pw + 14, rw = W - 36 - x;
      text(ctx, o.name, x, y + 26, { size: 24, align: 'left' });
      text(ctx, `${breedName(d)} · ${o.sex === 'girl' ? 'girl' : 'boy'} · ${ageLabel(d, now)}`, x, y + 52, { size: 14, align: 'left', color: PAL.cocoa, maxWidth: rw });
      let tx = x;
      for (const tg of o.tags.slice(0, 3)) tx += chip(ctx, tg, tx, y + 66, { color: { Puppy: PAL.butter, Shy: PAL.lilac, Senior: '#e6d3c0', Cuddler: PAL.rose, Bouncy: PAL.sky, 'Special needs': '#bfe0d6' }[tg] || PAL.mint, size: 13, h: 24 }) + 6;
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
      polaroid(ctx, cx, y + 110, cw - 20, 210, ang, (c, x, yy, w, h) => {
        if (last) dogPhoto(c, a.dog, now, last.scene, 'sit', x, yy, w, h, S.t);
        else { sceneBg(c, 'garden', x, yy, w, h, S.t); drawDogFit(c, a.dog, x + 10, yy + 10, w - 20, h - 16, { now, t: S.t }); }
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
    drawDog(ctx, d, { x: W / 2 + 40, y: ph - 14, scale: Math.min(sc, 2), now, pose: 'sit', t: S.t, expression: 'happy', tailWag: 0.4 + d.bond / 150, facing: -1 });
    ctx.restore();
    ctx.fillStyle = PAL.cocoa; ctx.fillRect(0, ph - 2, W, 3);
    backBtn(ctx, () => this.setView('hub'));
    let y = ph + 16;
    panel(ctx, 18, y, W - 36, 120, { fill: PAL.cream, r: 22 });
    text(ctx, d.name, 38, y + 30, { size: 30, align: 'left' });
    chip(ctx, d.status === 'adopted' ? 'Family' : 'Foster', W - 38, y + 16, { align: 'right', color: d.status === 'adopted' ? PAL.rose : PAL.mint, size: 14, ic: d.status === 'adopted' ? 'heart' : 'house' });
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
      const fs = Math.min(0.72, (pr.h - 16) / 175, (pr.w - 20) / (fam.members.length * 44 + fam.pets.length * 34 + 30));
      drawFamily(ctx, fam, pr.x + pr.w / 2 - fam.pets.length * 15 * fs, pr.y + pr.h - 8, fs, S.t, { wave: true });
      ctx.restore(); ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, pr.x, pr.y, pr.w, pr.h, 16); ctx.stroke();
      const x = pr.x + pw + 12, rw = W - 28 - x - 96;
      text(ctx, fam.name, x, y + 26, { size: 20, align: 'left', maxWidth: rw + 10 });
      drawHome(ctx, fam.home, x + 14, y + 52, 0.85);
      const kids = kidsOf(fam);
      text(ctx, `${HOMES[fam.home]}${kids ? ` · ${kids} kid${kids > 1 ? 's' : ''}` : ''}`, x + 32, y + 53, { size: 13, align: 'left', color: PAL.cocoa, maxWidth: rw - 22, weight: 700 });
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

  // ---------- farewell ceremony ----------
  drawFarewell(ctx) {
    const res = S.result; if (!res) return this.setView('hub');
    const { dog, family: fam, match, rewards: rw, levelUp } = res;
    const t = S.viewT, now = game.now();
    const chh = 315, cy = H - 104 - chh, gy = cy - 110;
    // evening garden gate scene
    const g = ctx.createLinearGradient(0, 0, 0, gy); g.addColorStop(0, '#ffcf9e'); g.addColorStop(0.6, '#ffe6c4'); g.addColorStop(1, '#fff2dc');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, gy);
    ctx.fillStyle = 'rgba(255,240,200,0.8)'; ctx.beginPath(); ctx.arc(W * 0.78, gy * 0.3, 46, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (const [cx, cy, r] of [[0.15, 0.18, 34], [0.24, 0.16, 44], [0.33, 0.2, 30], [0.55, 0.36, 26], [0.62, 0.34, 34]]) { ctx.beginPath(); ctx.arc(W * cx + Math.sin(S.t * 0.3 + cx * 9) * 8, gy * cy + 40, r, 0, 7); ctx.fill(); }
    drawHome(ctx, fam.home, W * 0.8, gy - 96, 6.4);
    // welcome bunting on the house
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; ctx.beginPath(); const bY = Math.max(140, gy - 250);
    ctx.moveTo(W * 0.42, bY); ctx.quadraticCurveTo(W * 0.72, bY + 50, W - 10, bY); ctx.stroke();
    for (let i = 0; i < 8; i++) { const u = (i + 0.5) / 8, bx = W * 0.42 + u * (W * 0.58 - 10), by = bY + Math.sin(u * Math.PI) * 26;
      ctx.fillStyle = [PAL.coral, PAL.butter, PAL.sky, PAL.sage][i % 4]; ctx.beginPath(); ctx.moveTo(bx - 11, by); ctx.lineTo(bx + 11, by); ctx.lineTo(bx, by + 22 + Math.sin(S.t * 3 + i) * 2); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    if (bY > 150) text(ctx, `Welcome home, ${dog.name}!`, W * 0.72, bY - 40, { size: 20, color: PAL.terracotta, stroke: { color: PAL.white, width: 6 }, maxWidth: W * 0.55 });
    ctx.fillStyle = '#a7d38f'; ctx.fillRect(0, gy - 40, W, H); ctx.fillStyle = '#e8d2b0';
    ctx.beginPath(); ctx.moveTo(0, gy + 40); ctx.quadraticCurveTo(W * 0.5, gy - 10, W, gy - 20); ctx.lineTo(W, gy + 10); ctx.quadraticCurveTo(W * 0.5, gy + 30, 0, gy + 90); ctx.fill();
    // picket fence
    ctx.fillStyle = '#fffaf0'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2;
    for (let x = 6; x < W * 0.45; x += 28) { ctx.beginPath(); ctx.moveTo(x, gy - 30); ctx.lineTo(x + 9, gy - 44); ctx.lineTo(x + 18, gy - 30); ctx.lineTo(x + 18, gy + 4); ctx.lineTo(x, gy + 4); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    // family on the right, dog trots over
    const fs = Math.min(1.7, 330 / (fam.members.length * 44 + 60), (gy - 120) / 190);
    const famX = W * 0.6;
    drawFamily(ctx, fam, famX, gy + 30, fs, S.t, { wave: true });
    const walkT = Math.min(1, t / 2.6), ease = 1 - Math.pow(1 - walkT, 3);
    const target = Math.max(130, famX - ((fam.members.length - 1) * 22 + 70) * fs - 60);
    const dx = 70 + (target - 70) * ease;
    const dsc = fitScale(dog, now, 230, Math.min(190, gy * 0.4), 'stand');
    const arrived = walkT >= 1;
    drawDog(ctx, dog, { x: dx, y: gy + 64, scale: dsc, now, pose: arrived ? (Math.floor(t * 1.2) % 3 === 0 ? 'jump' : 'sit') : 'walk', t: S.t, expression: 'excited', tailWag: 1, facing: arrived && t > 4.5 ? -1 : 1 });
    if (arrived && !S.hearted) { S.hearted = true; S.fx.burst(dx, gy - 40, 18, 'heart', { size: 26 }); game.audio && game.audio.play('bark'); }
    if (arrived && Math.random() < 0.04) S.fx.burst(dx + (Math.random() - 0.5) * 80, gy - 60, 1, 'heart', { size: 18, speed: 80 });
    // banner
    const pop = Math.min(1, t * 3);
    ctx.save(); ctx.translate(W / 2, 70); ctx.scale(pop, pop);
    panel(ctx, -200, -36, 400, 72, { fill: PAL.coral, r: 36 });
    text(ctx, `Goodbye, ${dog.name}!`, 0, 2, { size: 32, color: PAL.white, stroke: { color: PAL.cocoa, width: 5 }, maxWidth: 370 });
    ctx.restore();
    // farewell card
    panel(ctx, 22, cy, W - 44, chh, { fill: PAL.cream, r: 26 });
    wrapText(ctx, `${dog.name} is going home with ${fam.name}. ${fam.blurb}`, W / 2, cy + 22, W - 100, { size: 18, align: 'center', lineH: 1.35 });
    text(ctx, `${match}% match${match >= 85 ? ' · Perfect fit!' : match >= 65 ? ' · Great fit' : ''}`, W / 2, cy + 112, { size: 20, color: match >= 80 ? '#3f8f5f' : PAL.terracotta });
    const items = [['coin', `+${rw.coins}`, 'donation'], ['paw', `+${rw.pawPoints}`, 'paw points'], ['star', `+${rw.stars}`, 'foster star' + (rw.stars > 1 ? 's' : '')]];
    items.forEach(([ic, v, lb], i) => {
      const a = Math.min(1, Math.max(0, (t - 1.2 - i * 0.35) * 3));
      const x = W / 2 + (i - 1) * 150, y = cy + 150;
      ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y + 30); ctx.scale(0.6 + 0.4 * a, 0.6 + 0.4 * a);
      panel(ctx, -64, -28, 128, 86, { fill: PAL.white, r: 18, shadow: false });
      icon(ctx, ic, 0, -4, 34); text(ctx, v, 0, 32, { size: 22 }); text(ctx, lb, 0, 50, { size: 11, color: PAL.cocoa, weight: 700 });
      ctx.restore();
      if (a > 0 && a < 0.2 && !S['sp' + i]) { S['sp' + i] = true; S.fx.burst(x, y + 30, 8, 'sparkle', { size: 16, speed: 160 }); game.audio && game.audio.play('coin'); }
    });
    if (levelUp && t > 2.6) {
      const a = Math.min(1, (t - 2.6) * 3);
      ctx.save(); ctx.globalAlpha = a;
      panel(ctx, 40, cy + 248, W - 80, 54, { fill: PAL.butter, r: 27 });
      icon(ctx, 'star', 74, cy + 275, 30, PAL.coral);
      text(ctx, `New title: ${levelUp.title}!`, W / 2 + 16, cy + 276, { size: 20 });
      ctx.restore();
    }
    ui.button(ctx, { id: 'farewell_ok', x: W / 2 - 150, y: H - 92, w: 300, h: 70, icon: 'heart', label: t < 2.6 ? 'Wave goodbye' : 'See you soon!', onTap: () => {
      if (t < 2.6) { S.viewT = 2.6; return; }
      this.setView('hub', { tab: 'alumni' });
    } });
  },

  // ---------- adopt-myself celebration ----------
  drawAdopt(ctx) {
    const res = S.result; if (!res) return this.setView('hub');
    const dog = res.dog, t = S.viewT, now = game.now();
    ctx.fillStyle = '#ffe3ea'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(W / 2, H * 0.33); ctx.rotate(t * 0.15);
    for (let i = 0; i < 20; i++) { ctx.fillStyle = i % 2 ? 'rgba(255,217,122,0.4)' : 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, H, i * Math.PI / 10, (i + 1) * Math.PI / 10); ctx.fill(); }
    ctx.restore();
    const ph = H - 130 - 270 - 120 + 30;
    sceneBg(ctx, 'sofa', 40, 130, W - 80, ph - 40, S.t);
    ctx.lineWidth = 4; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, 40, 130, W - 80, ph - 40, 22); ctx.stroke();
    const sc = fitScale(dog, now, 300, ph - 110, 'sit');
    const jump = Math.max(0, Math.sin(t * 5)) * 30;
    drawDog(ctx, dog, { x: W / 2, y: 130 + ph - 60 - jump, scale: Math.min(sc, 2), now, pose: jump > 5 ? 'jump' : 'sit', t: S.t, expression: 'blissful', tailWag: 1, view: 'front' });
    if (Math.random() < 0.05) S.fx.burst(W / 2 + (Math.random() - 0.5) * 200, 160, 6, 'confetti', { colors: CONFETTI, speed: 200 });
    const pop = Math.min(1, t * 2.5), bounce = 1 + Math.sin(Math.min(1, t * 2.5) * Math.PI) * 0.15;
    ctx.save(); ctx.translate(W / 2, 74); ctx.scale(pop * bounce, pop * bounce);
    text(ctx, 'Forever yours!', 0, 0, { size: 46, color: PAL.coral, stroke: { color: PAL.white, width: 10 } });
    ctx.restore();
    // certificate
    const cy = 130 + ph - 10, chh = H - cy - 120;
    panel(ctx, 30, cy, W - 60, chh, { fill: '#fffaf0', r: 16 });
    ctx.strokeStyle = PAL.butter; ctx.lineWidth = 6; roundRect(ctx, 42, cy + 12, W - 84, chh - 24, 10); ctx.stroke();
    text(ctx, 'Certificate of Adoption', W / 2, cy + 50, { size: 24, color: PAL.terracotta });
    wrapText(ctx, `${dog.name} the ${breedName(dog).toLowerCase()} has found a forever home with ${st().playerName || 'you'}. Signed with love by everyone at ${RESCUE.name}.`, W / 2, cy + 78, W - 140, { size: 17, align: 'center', lineH: 1.35 });
    const stampA = Math.min(1, Math.max(0, (t - 1) * 4));
    if (stampA > 0) {
      ctx.save(); ctx.globalAlpha = stampA; ctx.translate(W - 110, cy + chh - 66); ctx.rotate(-0.25); ctx.scale(2 - stampA, 2 - stampA);
      ctx.strokeStyle = PAL.coral; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 42, 0, 7); ctx.stroke();
      icon(ctx, 'paw', 0, -4, 40, PAL.coral); text(ctx, 'ADOPTED', 0, 26, { size: 12, color: PAL.coral });
      ctx.restore();
      if (!S.stamped) { S.stamped = true; game.audio && game.audio.play('pop'); S.fx.burst(W - 110, cy + chh - 66, 12, 'heart', { size: 20 }); }
    }
    text(ctx, `+${res.rewards.pawPoints} paw points · Red Collar gift`, 70, cy + chh - 40, { size: 15, align: 'left', color: PAL.cocoa });
    ui.button(ctx, { id: 'adopt_ok', x: W / 2 - 140, y: H - 96, w: 280, h: 72, icon: 'heart', label: 'Hooray!', onTap: () => { st().activeDogId = dog.id; game.go('home'); } });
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
    const px = W - 150, py = 150;
    const ly = 92, lh = H - ly - 120;
    letterPaper(ctx, 24, ly, W - 48, lh);
    text(ctx, m.title, 52, ly + 34, { size: 23, align: 'left', color: PAL.terracotta, maxWidth: hasPhoto ? W - 120 : W - 100 });
    text(ctx, `From ${m.from} · ${timeAgo(now - m.at)}`, 52, ly + 62, { size: 13, align: 'left', color: PAL.cocoa, weight: 700 });
    let y = ly + 88;
    if (hasPhoto) {
      const alum = findAlum(s, m.dogId);
      const pw = W - 130, phh = Math.min(440, lh * 0.52);
      const at = m.photo ? m.photo.at : now;
      polaroid(ctx, W / 2, y + phh / 2 + 6, pw, phh, -0.03, (c, x, yy, w, h) => {
        if (m.photo) dogPhoto(c, dog, at, m.photo.scene, m.photo.pose, x, yy, w, h, S.t);
        else { sceneBg(c, m.kind === 'growth' ? 'park' : 'garden', x, yy, w, h, S.t); drawDogFit(c, dog, x + 20, yy + 14, w - 40, h - 20, { now: at, t: S.t, expression: 'happy', tailWag: 0.9 }); }
      }, m.photo ? `${dog.name}, ${stageOf(dog, at).label.toLowerCase()} · ${ageLabel(dog, at)}` : dog.name, { pin: PAL.coral, captionSize: 15 });
      y += phh + 24;
      if (alum && m.photo) text(ctx, `Day ${Math.max(1, Math.round((at - alum.homedAt) / DAY))} in ${dog.sex === 'girl' ? 'her' : 'his'} new home`, W / 2, y, { size: 14, color: PAL.cocoa }), y += 16;
    }
    ctx.save(); ctx.beginPath(); ctx.rect(30, y, W - 60, ly + lh - y - 10); ctx.clip();
    wrapText(ctx, m.body, 52, y + 4, W - 104, { size: 18, lineH: 1.45, color: PAL.ink, weight: 700 });
    ctx.restore();
    // actions
    const by = H - 96;
    if (m.gift && !m.giftClaimed) {
      ui.button(ctx, { id: 'gift', x: W / 2 - 150, y: by, w: 300, h: 70, icon: 'coin', label: `Thank-you gift: ${m.gift}`, color: PAL.butter, onTap: () => {
        m.giftClaimed = true; s.money += m.gift; game.save(); game.audio && game.audio.play('coin'); S.fx.burst(W / 2, by, 14, 'coin', { size: 22 }); ui.toast(`+${m.gift} coins`, { icon: 'coin' }); } });
    } else if (m.action === 'meet' && s.dogs.some(d => d.id === m.dogId && d.status === 'foster')) {
      ui.button(ctx, { id: 'mail_meet', x: W / 2 - 150, y: by, w: 300, h: 70, icon: 'house', label: 'Meet the families', color: PAL.sage, onTap: () => this.setView('apply', { dogId: m.dogId }) });
    } else if (m.action === 'offers' && s.foster.offers.some(o => o.id === m.offerId)) {
      ui.button(ctx, { id: 'mail_offers', x: W / 2 - 150, y: by, w: 300, h: 70, icon: 'heart', label: 'See foster offers', onTap: () => this.setView('hub', { tab: 'offers' }) });
    } else {
      ui.button(ctx, { id: 'mail_ok', x: W / 2 - 120, y: by, w: 240, h: 70, label: 'Back to mail', style: 'secondary', onTap: () => this.setView('hub', { tab: 'mail' }) });
    }
  },
};
