// Petting: turns finger strokes over a dog into body-language reactions, hearts and bond.
// Works for the in-room dog (side view) and the close-up cuddle view (front view).
//   const pet = createPetting(ctx)  ctx: { fx, sfx(name), now(), time(), save(), toast(msg, icon) }
//   pet.begin(actor, p, hitFn, { closeup })   hitFn(p) -> region | null
//   pet.move(p)   pet.end()   pet.update(dt)
//   pet.view -> { pose, expression, tailWag, lookAt, wiggle } the pose the dog should show now
import { clamp } from '../state.js';

const REGION_LINES = {
  head: ['Head pats!', 'Good dog!'], chin: ['Chin scritches!', 'So soft!'], ears: ['Ear rubs!', 'Ear scratch!'],
  back: ['Back rub!', 'Long strokes...'], chest: ['Chest scratches!', 'Ooh, right there!'], belly: ['Belly rubs!!', 'Tummy time!'], tail: ['The tail?'], body: ['Pats!'],
};

export function createPetting(env) {
  const pet = {
    actor: null, active: false, closeup: false, view: null,
    begin(actor, p, hitFn, { closeup = false } = {}) {
      this.actor = actor; this.hitFn = hitFn; this.closeup = closeup; this.active = true;
      this.last = { x: p.x, y: p.y }; this.lastT = env.time(); this.units = 0; this.acc = 0; this.rough = 0;
      this.backRub = 0; this.dirFlips = 0; this.lastDx = 0; this.region = hitFn(p); this.regionT = 0; this.annoyed = false;
      this.finger = { x: p.x, y: p.y };
      const was = actor.pose;
      const base = closeup ? (this.rolled ? 'belly' : 'sit') : (was === 'sleep' || was === 'lie') ? 'lie' : was === 'sit' ? 'sit' : 'stand';
      if (!closeup) this.rolled = false;
      this.view = { pose: this.rolled ? 'belly' : base, base, expression: 'happy', tailWag: 0.8, lookAt: this.finger, wiggle: 0 };
      if (!closeup) this.task = actor.hold(this.view.pose, { tag: 'held', ignoreFinger: true, expression: 'happy', tailWag: 0.8, lookAt: () => this.view.lookAt });
      actor.memo.sat = actor.memo.sat || 0;
      if (was === 'sleep') { actor.emote('heart', 1.4); }
      env.sfx('pant');
    },
    move(p) {
      if (!this.active) return;
      const a = this.actor, now = env.time();
      const dt = Math.max(1 / 60, now - this.lastT);
      const dx = p.x - this.last.x, dy = p.y - this.last.y, d = Math.hypot(dx, dy);
      this.lastT = now; this.last = { x: p.x, y: p.y }; this.finger.x = p.x; this.finger.y = p.y;
      if (d < 0.5) return;
      const region = this.hitFn(p);
      const speed = d / dt;
      if (Math.abs(dx) > 4) { const s = Math.sign(dx); if (this.lastDx && s !== this.lastDx) this.dirFlips++; this.lastDx = s; }
      if (!region) return;
      if (region !== this.region) { this.region = region; this.regionT = 0; this.backRub = region === 'back' || region === 'belly' ? this.backRub : this.backRub * 0.5; }
      const P = a.dog.personality || {}, shy = (P.shy ?? 0.3) > 0.5 || a.dog.bond < 20;
      // rough scribbles: fast with lots of direction changes
      const isRough = speed > 1500 || (speed > 900 && this.dirFlips > 3);
      if (isRough) this.rough += d / 500; else this.rough = Math.max(0, this.rough - d / 900);
      if (this.rough > 1.2 && !this.annoyed) {
        this.rough = 0; this.dirFlips = 0;
        if (env.onRough && env.onRough(a)) return;
        if (shy) return this._annoyed();
        // confident dogs think it's a game
        this.view.expression = 'excited'; a.hop(90); env.sfx('bark'); a.dog.needs.fun = clamp(a.dog.needs.fun + 2);
        env.fx.spawn('text', p.x, p.y - 30, { text: 'Play?!', vy: -50, life: 1.1, size: 22, color: '#c8644a' });
        return;
      }
      if (isRough) return;
      // gentle stroke: accumulate and react
      this.acc += d;
      const v = this.view;
      switch (region) {
        case 'head':
          v.expression = 'blissful'; v.tailWag = 1; v.lookAt = { x: p.x, y: p.y - 60 };
          break;
        case 'chin':
          v.expression = 'blissful'; v.tailWag = 1; v.lookAt = { x: a.x + a.facing * 200, y: p.y - 260 };
          if (Math.random() < d / 900) { env.sfx('lick'); env.fx.spawn('text', p.x + 18, p.y - 10, { text: 'lick!', vy: -40, life: 0.9, size: 18, color: '#e05a7a' }); }
          break;
        case 'ears':
          v.expression = 'happy'; v.tailWag = 0.95; v.wiggle = 0.12; v.lookAt = { x: p.x, y: p.y + 30 };
          break;
        case 'chest':
          v.expression = 'blissful'; v.tailWag = 1; v.lookAt = { x: p.x, y: p.y - 300 };
          this.backRub += d;
          break;
        case 'back': case 'body':
          v.expression = this.rolled ? 'blissful' : 'happy'; v.tailWag = 1;
          this.backRub += d;
          break;
        case 'belly':
          v.expression = 'blissful'; v.tailWag = 1; this.backRub += d * 1.4;
          if (this.rolled) { v.wiggle = 0.18; if (Math.random() < d / 600) a.squashImpulse(0.1); }
          break;
        case 'tail':
          if (shy) { v.expression = 'sad'; v.tailWag = 0.1; this.rough += d / 700; if (Math.random() < d / 500) env.sfx('whine'); }
          else { v.expression = 'curious'; v.tailWag = 1; }
          v.lookAt = { x: p.x, y: p.y };
          break;
      }
      // long gentle rub on the back/belly -> roll over for belly rubs
      const cuddly = (P.cuddly ?? 0.5);
      if (!this.rolled && this.backRub > 450 + (1 - cuddly) * 500 + (shy ? 400 : 0)) {
        this.rolled = true; v.pose = 'roll'; env.sfx('yip');
        a.squashImpulse(0.3);
        this.rollT = 0.65;
        env.fx.spawn('text', p.x, p.y - 40, { text: 'Belly rubs?', vy: -40, life: 1.5, size: 24, color: '#e05a7a' });
      }
      // lean into the hand
      if (!this.closeup) a.leanT = clamp((p.x - a.x) / 260, -1, 1) * 0.12 * (region === 'head' || region === 'ears' || region === 'chin' ? 1 : 0.6);
      // the odd grateful lick
      if (region !== 'tail' && a.dog.bond > 25 && Math.random() < d / 1400) {
        env.sfx('lick'); env.fx.spawn('text', p.x + 26, p.y - 18, { text: 'lick!', vy: -50, life: 0.9, size: this.closeup ? 24 : 18, color: '#e05a7a' });
        v.lookAt = { x: p.x, y: p.y }; if (this.closeup) v.expression = 'excited';
      }
      if (this.task) { this.task.pose = v.pose; this.task.expression = v.expression; this.task.tailWag = v.tailWag; this.task.wiggle = v.wiggle; }
      // every ~70px of gentle stroking = one "pet": hearts + bond with diminishing returns
      while (this.acc > 70) {
        this.acc -= 70; this.units++;
        if (region === 'tail' && shy) continue;
        const sat = a.memo.sat, dim = 1 / (1 + sat * 1.5);
        const regionMul = region === 'belly' && this.rolled ? 1.8 : region === 'chin' || region === 'ears' ? 1.25 : region === 'tail' ? 0.4 : 1;
        a.dog.bond = clamp(a.dog.bond + 1.0 * dim * regionMul * (1 - a.dog.bond / 130));
        a.dog.needs.fun = clamp(a.dog.needs.fun + 1.8 * dim * regionMul);
        a.memo.sat = sat + 0.05;
        if (env.onPetUnit) env.onPetUnit(a, { region, speed, units: this.units });
        const nh = dim > 0.45 ? (regionMul > 1.5 ? 3 : 2) : (Math.random() < dim * 2 ? 1 : 0);
        if (nh) env.fx.hearts(p.x, p.y - 16, nh, this.closeup || regionMul > 1.5);
        if (nh && this.units % 3 === 0) { const h = a.head(env.now()); if (!this.closeup) env.fx.hearts(h.x, h.y - 12, 1, true); }
        if (this.units % 4 === 1) { const lines = REGION_LINES[region] || REGION_LINES.body; if (!this.said || this.said !== region) { this.said = region; env.fx.spawn('text', p.x, p.y - 50, { text: lines[Math.floor(Math.random() * lines.length)], vy: -45, life: 1.3, size: 22, color: '#c8644a' }); } }
        if (this.units % 5 === 0) env.sfx(region === 'chin' ? 'lick' : 'pant');
      }
    },
    _annoyed() {
      const a = this.actor; this.annoyed = true;
      env.sfx('whine'); a.emote('angry', 1.6);
      env.fx.spawn('angry', a.head(env.now()).x, a.head(env.now()).y - 20, { vy: -20, life: 1.2, size: 40 });
      a.dog.bond = clamp(a.dog.bond - 1.5);
      env.toast(`${a.dog.name} is a bit shy. Gentle, slow strokes!`);
      const away = a.x + (a.x > 270 ? -150 : 150);
      this.end(true);
      if (!this.closeup) a.plan([{ type: 'pose', pose: 'stand', dur: 0.4, expression: 'sad', tailWag: 0 }, { type: 'goto', x: away, y: a.y + (Math.random() - 0.5) * 60, run: true, expression: 'sad', tailWag: 0.1 }, { type: 'pose', pose: 'sit', dur: 2, expression: 'sad', tailWag: 0.1 }]);
      else this.view.expression = 'sad';
    },
    end(silent = false) {
      if (!this.active) return;
      const a = this.actor; this.active = false;
      if (this.units >= 4) { a.dog.stats.pets = (a.dog.stats.pets || 0) + 1; env.save(); }
      if (this.closeup) { this.view.lookAt = null; if (!silent && this.units > 2) a.squashImpulse(0.1); return; }
      this.task = null;
      if (silent) return;
      if (this.rolled) {
        a.plan([{ type: 'pose', pose: 'belly', dur: 0.8, expression: 'blissful', tailWag: 1 }, { type: 'do', fn: a => a.hop(70) },
          { type: 'pose', pose: 'sit', dur: 1.6, expression: 'happy', tailWag: 1, lookAt: { x: a.x, y: a.y + 300 } }]);
      } else if (this.units > 2) {
        a.plan([{ type: 'pose', pose: this.view.base === 'lie' ? 'lie' : 'sit', dur: 1.6, expression: 'happy', tailWag: 1, lookAt: { x: a.x, y: a.y + 300 } }]);
      } else a.release();
      this.rolled = false;
    },
    update(dt) {
      if (this.actor) this.actor.memo.sat = Math.max(0, (this.actor.memo.sat || 0) - dt * 0.03);
      if (this.view && this.view.wiggle) this.view.wiggle *= Math.exp(-4 * dt);
      if (this.rollT > 0) { this.rollT -= dt; if (this.rollT <= 0 && this.rolled) { this.view.pose = 'belly'; if (this.task) this.task.pose = 'belly'; } }
    },
  };
  return pet;
}
