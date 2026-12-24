// Petting in 3D: finger strokes over a dog (picked on its real 3D body, at any camera angle) turn into
// body language (d3.pet leans into the hand, eyes close, tail goes), hearts at the contact point and bond.
// It goes the way it does with a real dog: you pet it on its feet first. After a good while of that it may ask for a belly
// rub: it lies down, rolls over slowly and stays there while you rub (or for a moment, if you lift your finger).
// A dog on its way to something (opts.standing) stands still for its pets, never rolls over, and then goes on.
//   const pet = createPetting(env)  env: { fx, sfx(name), now(), time(), save(), toast(msg), onPetUnit(a, info), onRough(a) }
//   pet.begin(actor, p, hit, { standing })   p = logical touch point, hit = { point: Vector3, region } | null
//   pet.move(p, hit)   pet.end(silent)   pet.update(dt)
//   pet.active, pet.actor, pet.region, pet.point (world contact), pet.rolled, pet.units
import { clamp } from '../state.js';

const REGION_LINES = {
  head: ['Head pats!', 'Good dog!'], chin: ['Chin scritches!', 'So soft!'], ears: ['Ear rubs!', 'Ear scratch!'],
  back: ['Back rub!', 'Long strokes...'], chest: ['Chest scratches!', 'Ooh, right there!'], belly: ['Belly rubs!!', 'Tummy time!'], tail: ['The tail?'], body: ['Pats!'],
};
const LINGER = 2.4, GO_ON = 0.9; // s on its back waiting for more; s before a dog with somewhere to be goes on
const up = (v, dy) => ({ x: v.x, y: v.y + dy, z: v.z });

export function createPetting(env) {
  const pet = {
    actor: null, active: false, rolled: false, standing: false, linger: 0, region: null, point: null, units: 0, task: null,
    begin(actor, p, hit, { standing = false } = {}) {
      if (this.rolled && this.actor !== actor) this._getUp();
      this.actor = actor; this.standing = standing; this.active = true;
      this.last = { x: p.x, y: p.y }; this.lastT = performance.now() / 1000; this.units = 0; this.acc = 0; this.rough = 0;
      this.dirFlips = 0; this.lastDx = 0; this.region = hit ? hit.region : null; this.annoyed = false;
      this.point = hit ? hit.point.clone() : null; this.said = null;
      this._warm(actor);
      if (this.rolled) { this.linger = LINGER; if (hit) actor.d3.pet({ point: hit.point, region: hit.region }); env.sfx('pant'); return; } // still on its back: on with the belly rub
      const was = actor.pose, base = standing ? 'stand' : was === 'sleep' || was === 'lie' ? 'lie' : 'sit';
      this.base = base;
      const nd = actor.dog.needs, needy = Math.min(nd.hunger, nd.thirst) < 25;
      const opts = { tag: 'held', ignoreFinger: true, expression: needy ? 'sad' : 'happy', tailWag: needy ? 0.25 : 0.8, lookAt: () => this.lookPoint(), noTurn: true };
      this.task = standing ? actor.interrupt(base, { ...opts, coast: true, onResume: env.onGoOn }) : actor.hold(base, opts);
      actor.memo.sat = actor.memo.sat || 0;
      if (was === 'sleep') actor.emote('heart', 1.4);
      if (hit) actor.d3.pet({ point: hit.point, region: hit.region });
      env.sfx('pant');
    },
    // how warmed up it is: seconds of gentle petting, kept between strokes and slowly forgotten without them
    _warm(a, add = 0) {
      const m = a.memo, now = env.time(), idle = now - (m.petAt ?? now);
      if (idle > 2) m.warm = Math.max(0, (m.warm || 0) - (idle - 2) * 0.5);
      if (!m.warm) { const P = a.dog.personality || {}; m.warmNeed = 4 + (1 - (P.cuddly ?? 0.5)) * 3 + ((P.shy ?? 0.3) > 0.5 || a.dog.bond < 20 ? 3 : 0) + Math.random() * 1.5; }
      m.warm = (m.warm || 0) + add; m.petAt = now;
      return m.warm >= m.warmNeed;
    },
    // (once it lies on its back, a hand anywhere on the body is a belly rub)
    _region(hit) { return this.rolled && this.actor.d3.tipped && ['back', 'body', 'chest'].includes(hit.region) ? 'belly' : hit.region; },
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
      const region = hit ? this._region(hit) : null;
      const speed = d / dt;
      if (Math.abs(dx) > 4) { const s = Math.sign(dx); if (this.lastDx && s !== this.lastDx) this.dirFlips++; this.lastDx = s; }
      if (!region) return;
      this.region = region;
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
        v.expression = 'sad'; v.tailWag = 0.25;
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
          break;
        case 'ears': v.expression = 'happy'; v.tailWag = 0.95; a.wiggle = Math.max(a.wiggle, 0.1); break;
        case 'back': case 'body': v.expression = this.rolled ? 'blissful' : 'happy'; v.tailWag = 1; break;
        case 'belly':
          v.expression = 'blissful'; v.tailWag = 1;
          if (this.rolled && a.d3.onBack) { a.wiggle = Math.max(a.wiggle, 0.15); if (Math.random() < d / 600) a.squashImpulse(0.08); }
          break;
        case 'tail':
          if (shy) { v.expression = 'sad'; v.tailWag = 0.1; this.rough += d / 700; if (Math.random() < d / 500) env.sfx('whine'); }
          else { v.expression = 'curious'; v.tailWag = 1; }
          break;
      }
      // petted for long enough, with your hand on its body: it decides that it wants a belly rub (a dog in its bed stays as it lies)
      const warm = region !== 'tail' && this._warm(a, Math.min(dt, 0.1) * (region === 'head' || region === 'chin' || region === 'ears' ? 0.7 : 1));
      if (warm && !this.rolled && !this.standing && !a.dog.hiding && !a.baseT && ['back', 'body', 'chest', 'belly'].includes(region)) {
        this.rolled = true; v.pose = 'belly'; this.linger = LINGER; env.sfx('yip');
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
          const lines = REGION_LINES[region === 'belly' && !this.rolled ? 'body' : region] || REGION_LINES.body; this.said = region;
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
      if (this.standing) { this.task.dur = this.task.age + (silent ? 0 : GO_ON); return; } // (a new plan drops the old goal with it)
      if (this.rolled && !silent) { this.linger = LINGER; return; }
      this.task = null;
      if (silent) { if (this.rolled) { this.rolled = false; if (env.onRoll) env.onRoll(a, false); } return; }
      if (this.units > 2) {
        a.plan([{ type: 'pose', pose: this.base === 'lie' ? 'lie' : 'sit', dur: 1.6, expression: 'happy', tailWag: 1, lookAt: 'camera', tag: 'near' }]);
      } else a.release();
    },
    // no more belly rubs: back onto its chest, then it sits up
    _getUp() {
      const a = this.actor; this.rolled = false; this.task = null;
      if (env.onRoll) env.onRoll(a, false);
      if (a.isDoing('held')) a.plan([{ type: 'pose', pose: 'lie', dur: 1.3, expression: 'blissful', tailWag: 1, tag: 'held', noTurn: true },
        { type: 'pose', pose: 'sit', dur: 1.6, expression: 'happy', tailWag: 1, lookAt: 'camera', tag: 'near' }]);
    },
    // the finger rests while the dog moves under it (rolls over, leans in): keep the contact on the live body
    refresh(hit) {
      if (!this.active) return;
      if (!hit) { this.actor.d3.pet(null); return; }
      this.point = hit.point.clone(); this.actor.d3.pet({ point: hit.point, region: hit.region });
      const region = this._region(hit); if (region !== this.region) { this.region = region; if (env.onRegion) env.onRegion(this.actor, region); }
    },
    update(dt) {
      if (this.actor) this.actor.memo.sat = Math.max(0, (this.actor.memo.sat || 0) - dt * 0.03);
      if (this.rolled && !this.active) { // (it finishes rolling over before it starts to wait)
        if (this.actor.d3.onBack) this.linger -= dt;
        if (this.linger <= 0 || !this.actor.isDoing('held')) this._getUp();
      }
    },
  };
  return pet;
}
