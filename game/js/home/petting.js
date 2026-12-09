// Petting in 3D: finger strokes over a dog (picked on its real 3D body, at any camera angle) turn into
// body language (d3.pet leans into the hand, eyes close, tail goes), hearts at the contact point and bond.
//   const pet = createPetting(env)  env: { fx, sfx(name), now(), time(), save(), toast(msg), onPetUnit(a, info), onRough(a) }
//   pet.begin(actor, p, hit)   p = logical touch point, hit = { point: Vector3, region } | null
//   pet.move(p, hit)   pet.end(silent)   pet.update(dt)
//   pet.active, pet.actor, pet.region, pet.point (world contact), pet.rolled, pet.units
import { clamp } from '../state.js';

const REGION_LINES = {
  head: ['Head pats!', 'Good dog!'], chin: ['Chin scritches!', 'So soft!'], ears: ['Ear rubs!', 'Ear scratch!'],
  back: ['Back rub!', 'Long strokes...'], chest: ['Chest scratches!', 'Ooh, right there!'], belly: ['Belly rubs!!', 'Tummy time!'], tail: ['The tail?'], body: ['Pats!'],
};
const up = (v, dy) => ({ x: v.x, y: v.y + dy, z: v.z });

export function createPetting(env) {
  const pet = {
    actor: null, active: false, rolled: false, region: null, point: null, units: 0, task: null,
    begin(actor, p, hit) {
      this.actor = actor; this.active = true;
      this.last = { x: p.x, y: p.y }; this.lastT = performance.now() / 1000; this.units = 0; this.acc = 0; this.rough = 0;
      this.backRub = 0; this.dirFlips = 0; this.lastDx = 0; this.region = hit ? hit.region : null; this.annoyed = false;
      this.point = hit ? hit.point.clone() : null; this.said = null;
      const was = actor.pose;
      const base = this.rolled ? 'belly' : (was === 'sleep' || was === 'lie') ? 'lie' : 'sit';
      this.base = base === 'belly' ? 'sit' : base;
      const nd = actor.dog.needs, needy = Math.min(nd.hunger, nd.thirst) < 25;
      this.task = actor.hold(base, { tag: 'held', ignoreFinger: true, expression: needy ? 'sad' : 'happy', tailWag: needy ? 0.25 : 0.8, lookAt: () => this.lookPoint(), noTurn: true });
      actor.memo.sat = actor.memo.sat || 0;
      if (was === 'sleep') actor.emote('heart', 1.4);
      if (hit) actor.d3.pet({ point: hit.point, region: hit.region });
      env.sfx('pant');
    },
    // where the dog looks while you pet it: at you, or up at your hand
    lookPoint() {
      const r = this.region, c = env.camPos && env.camPos();
      if (r === 'chin' && c) return up(c, 0.6);
      if ((r === 'head' || r === 'ears') && this.point && c) return { x: (this.point.x + c.x) / 2, y: (this.point.y + c.y) / 2 + 0.05, z: (this.point.z + c.z) / 2 };
      if (r === 'tail' && this.point) return this.point;
      return 'camera';
    },
    move(p, hit) {
      if (!this.active) return;
      const a = this.actor, now = performance.now() / 1000; // stroke speed is about the real finger, in wall-clock time
      const dt = Math.max(1 / 60, now - this.lastT);
      const dx = p.x - this.last.x, dy = p.y - this.last.y, d = Math.hypot(dx, dy);
      this.lastT = now; this.last = { x: p.x, y: p.y };
      if (hit) { this.point = hit.point.clone(); a.d3.pet({ point: hit.point, region: hit.region }); }
      else a.d3.pet(null);
      if (d < 0.5) return;
      const region = hit ? hit.region : null;
      const speed = d / dt;
      if (Math.abs(dx) > 4) { const s = Math.sign(dx); if (this.lastDx && s !== this.lastDx) this.dirFlips++; this.lastDx = s; }
      if (!region) return;
      if (region !== this.region) { this.region = region; this.backRub = region === 'back' || region === 'belly' ? this.backRub : this.backRub * 0.5; }
      if (env.onRegion) env.onRegion(a, region);
      const P = a.dog.personality || {}, shy = (P.shy ?? 0.3) > 0.5 || a.dog.bond < 20;
      const isRough = speed > 1500 || (speed > 900 && this.dirFlips > 3);
      if (isRough) this.rough += d / 500; else this.rough = Math.max(0, this.rough - d / 900);
      const pt = this.point;
      if (this.rough > 1.2 && !this.annoyed) {
        this.rough = 0; this.dirFlips = 0;
        if (env.onRough && env.onRough(a)) return;
        if (shy) return this._annoyed();
        this.task.expression = 'excited'; a.hop(90); env.sfx('bark'); a.dog.needs.fun = clamp(a.dog.needs.fun + 2);
        env.fx.text3(up(pt, 0.08), 'Play?!', '#c8644a', 22);
        return;
      }
      if (isRough) return;
      this.acc += d;
      const v = this.task;
      // a starving / parched dog takes comfort from you, but it can't really enjoy a fuss until it has eaten
      const nd = a.dog.needs, needy = Math.min(nd.hunger, nd.thirst) < 25;
      if (needy) {
        v.expression = 'sad'; v.tailWag = 0.25; this.backRub = 0;
        while (this.acc > 70) {
          this.acc -= 70; this.units++;
          a.dog.bond = clamp(a.dog.bond + 0.3 * (1 - a.dog.bond / 130)); a.dog.needs.fun = clamp(a.dog.needs.fun + 0.3);
          if (env.onPetUnit) env.onPetUnit(a, { region, speed, units: this.units });
          if (this.units % 3 === 1) env.fx.hearts3(up(pt, 0.03), 1);
          if (this.units % 6 === 2) { env.sfx('whine'); a.emote(nd.hunger < nd.thirst ? 'food' : 'water', 1.8); env.fx.text3(up(pt, 0.12), nd.hunger < nd.thirst ? 'So hungry...' : 'So thirsty...', '#6a7fb0', 22); }
        }
        return;
      }
      switch (region) {
        case 'head': case 'chin': case 'chest':
          v.expression = 'blissful'; v.tailWag = 1;
          if (region === 'chin' && Math.random() < d / 900) { env.sfx('lick'); env.fx.text3(up(pt, 0.05), 'lick!', '#e05a7a', 18); }
          if (region === 'chest') this.backRub += d;
          break;
        case 'ears': v.expression = 'happy'; v.tailWag = 0.95; a.wiggle = Math.max(a.wiggle, 0.1); break;
        case 'back': case 'body': v.expression = this.rolled ? 'blissful' : 'happy'; v.tailWag = 1; this.backRub += d; break;
        case 'belly':
          v.expression = 'blissful'; v.tailWag = 1; this.backRub += d * 1.4;
          if (this.rolled) { a.wiggle = Math.max(a.wiggle, 0.15); if (Math.random() < d / 600) a.squashImpulse(0.08); }
          break;
        case 'tail':
          if (shy) { v.expression = 'sad'; v.tailWag = 0.1; this.rough += d / 700; if (Math.random() < d / 500) env.sfx('whine'); }
          else { v.expression = 'curious'; v.tailWag = 1; }
          break;
      }
      // a long gentle rub on the back/chest -> rolls over for belly rubs
      const cuddly = (P.cuddly ?? 0.5);
      // (or straight away when you reach for its tummy)
      if (!this.rolled && !a.dog.hiding && this.base !== 'lie' && (region === 'belly' && !shy || this.backRub > 450 + (1 - cuddly) * 500 + (shy ? 400 : 0))) {
        this.rolled = true; v.pose = 'roll'; env.sfx('yip'); a.squashImpulse(0.3); this.rollT = 0.9;
        // it flops over with its spine across your view (head to one side, legs up, tummy turned a little to you), so
        // the camera looks down at it from the side: face, paws and tummy all show and nothing is upside-down
        const cam = env.camPos && env.camPos(), toCam = cam ? Math.atan2(cam.x - a.x, cam.z - a.z) : a.heading;
        const side = Math.sin(a.heading - toCam) >= 0 ? 1 : -1;
        v.face = toCam + side * 1.35; v.noTurn = true;
        if (env.onRoll) env.onRoll(a, true);
        env.fx.text3(up(pt, 0.1), 'Belly rubs?', '#e05a7a', 24);
      }
      if (region !== 'tail' && a.dog.bond > 25 && Math.random() < d / 1400) { env.sfx('lick'); env.fx.text3(up(pt, 0.06), 'lick!', '#e05a7a', 20); v.expression = 'excited'; }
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
        if (nh) env.fx.hearts3(up(pt, 0.03), nh, regionMul > 1.5);
        if (this.units % 4 === 1 && this.said !== region) {
          const lines = REGION_LINES[region] || REGION_LINES.body; this.said = region;
          env.fx.text3(up(pt, 0.12), lines[Math.floor(Math.random() * lines.length)], '#c8644a', 22);
        }
        if (this.units % 5 === 0) env.sfx(region === 'chin' ? 'lick' : 'pant');
      }
    },
    _annoyed() {
      const a = this.actor; this.annoyed = true;
      env.sfx('whine'); a.emote('angry', 1.6);
      a.dog.bond = clamp(a.dog.bond - 1.5);
      env.toast(`${a.dog.name} is a bit shy. Gentle, slow strokes!`);
      this.end(true);
      a.plan([{ type: 'pose', pose: 'stand', dur: 0.4, expression: 'sad', tailWag: 0 }, { type: 'goto', x: a.x + (a.x > 0 ? -0.6 : 0.6), z: a.z - 0.3, run: true, expression: 'sad', tailWag: 0.1 }, { type: 'pose', pose: 'sit', dur: 2, expression: 'sad', tailWag: 0.1 }]);
    },
    end(silent = false) {
      if (!this.active) return;
      const a = this.actor; this.active = false;
      a.d3.pet(null);
      if (this.units >= 4) { a.dog.stats.pets = (a.dog.stats.pets || 0) + 1; env.save(); }
      this.task = null;
      if (silent) { if (this.rolled) { this.rolled = false; if (env.onRoll) env.onRoll(a, false); } return; }
      if (this.rolled) {
        if (env.onRoll) env.onRoll(a, false);
        a.plan([{ type: 'pose', pose: 'belly', dur: 0.9, expression: 'blissful', tailWag: 1, tag: 'held' }, { type: 'do', fn: x => x.hop(70) },
          { type: 'pose', pose: 'sit', dur: 1.6, expression: 'happy', tailWag: 1, lookAt: 'camera', tag: 'near' }]);
      } else if (this.units > 2) {
        a.plan([{ type: 'pose', pose: this.base === 'lie' ? 'lie' : 'sit', dur: 1.6, expression: 'happy', tailWag: 1, lookAt: 'camera', tag: 'near' }]);
      } else a.release();
      this.rolled = false;
    },
    // the finger rests while the dog moves under it (rolls over, leans in): keep the contact on the live body
    refresh(hit) {
      if (!this.active) return;
      if (!hit) { this.actor.d3.pet(null); return; }
      this.point = hit.point.clone(); this.actor.d3.pet({ point: hit.point, region: hit.region });
      if (hit.region !== this.region) { this.region = hit.region; if (env.onRegion) env.onRegion(this.actor, hit.region); }
    },
    update(dt) {
      if (this.actor) this.actor.memo.sat = Math.max(0, (this.actor.memo.sat || 0) - dt * 0.03);
      if (this.rollT > 0) { this.rollT -= dt; if (this.rollT <= 0 && this.rolled && this.task) this.task.pose = 'belly'; }
    },
  };
  return pet;
}
