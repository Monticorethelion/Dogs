// Neighbours out walking (a person and, optionally, their dog on a leash) and dogs running loose in the park.
//   const n = new Npc(w, spec, { dog, at: Vector3, yaw })
//   n.goto(vec3 | null, speed)      the person walks there (or stops)
//   n.dogGoto(vec3 | null, speed)   override where the dog goes (null: heel beside the person)
//   n.update(dt) ; n.dispose()
import { THREE } from '../gfx/gfx.js';
import { game } from '../game.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { makePerson } from './people3d.js';
import { makeLeash } from './leash3d.js';
import { collarPt } from './core.js';

const _v = new THREE.Vector3(), _c = new THREE.Vector3(), _h = new THREE.Vector3();
const angTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

export class Npc {
  constructor(w, spec, { dog = null, at, yaw = 0, person = true, leash = true } = {}) {
    this.w = w; this.spec = spec;
    this.pos = at.clone(); this.yaw = yaw; this.speed = 0; this.target = null; this.maxSp = 1.1;
    if (person) { this.p = makePerson(spec); w.world.scene.add(this.p.root); }
    if (dog) {
      this.d3 = createDog3D(dog, { now: game.now(), lod: 1 }); w.world.scene.add(this.d3.root);
      this.d3.root.traverse(o => { if (o.isMesh) o.castShadow = false; }); // budget: only your own dog throws a real shadow
      this.dpos = at.clone().add(_v.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(person ? 1.0 : 0)); this.dyaw = yaw; this.dspeed = 0; this.dTarget = null; this.dMax = 2.6;
      this.act = 'stand'; this.d3.setAction('stand'); this.d3.setWag(0.8); this.d3.setExpression('happy');
      if (person && leash) { this.leash = makeLeash({ length: 1.6, color: spec.leash || '#7fb6d9' }); w.world.scene.add(this.leash.mesh); }
    }
    this.sync(0);
    if (this.leash) { this.p.hand(_h); collarPt(this.d3, _c); this.leash.snapTo(_h, _c); }
  }
  goto(v, sp = 1.1) { this.target = v ? v.clone() : null; this.maxSp = sp; }
  dogGoto(v, sp = 2.6) { this.dTarget = v ? v.clone() : null; this.dMax = sp; }
  setAct(a, opts) { if (this.d3 && this.act !== a) { this.act = a; this.d3.setAction(a, opts); } }
  update(dt) {
    const gy = this.w.world.groundY;
    if (this.p) {
      let sp = 0;
      if (this.target) {
        _v.copy(this.target).sub(this.pos); _v.y = 0; const d = _v.length();
        if (d > 0.15) { sp = Math.min(this.maxSp, d * 2); this.pos.addScaledVector(_v.normalize(), sp * dt); this.yaw += angTo(this.yaw, Math.atan2(_v.x, _v.z)) * Math.min(1, dt * 6); }
      }
      if (this.faceTo && sp < 0.1) { this.yaw += angTo(this.yaw, Math.atan2(this.faceTo.x - this.pos.x, this.faceTo.z - this.pos.z)) * Math.min(1, dt * 5); }
      this.speed += (sp - this.speed) * Math.min(1, dt * 6);
    }
    if (this.d3) {
      let goal = this.dTarget;
      if (!goal && this.p) { const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); goal = _c.set(this.pos.x + fx * 1.0 - fz * 0.45, 0, this.pos.z + fz * 1.0 + fx * 0.45); }
      let sp = 0;
      if (goal && !this.dFreeze) {
        _v.copy(goal).sub(this.dpos); _v.y = 0; const d = _v.length();
        if (d > 0.12) { sp = Math.min(this.dMax, d * 2.4); this.dpos.addScaledVector(_v.normalize(), sp * dt); const ty = Math.atan2(_v.x, _v.z), dy = angTo(this.dyaw, ty) * Math.min(1, dt * 7); this.dyaw += dy; this.d3.setTurn(dy / Math.max(dt, 1e-4)); }
      }
      if (this.dFace && sp < 0.15) this.dyaw += angTo(this.dyaw, Math.atan2(this.dFace.x - this.dpos.x, this.dFace.z - this.dpos.z)) * Math.min(1, dt * 5);
      if (this.p && this.leash) { // the leash keeps it near
        _v.copy(this.dpos).sub(this.pos); _v.y = 0; const d = _v.length(), L = this.leashMax ?? 1.45;
        if (d > L) this.dpos.copy(this.pos).addScaledVector(_v.normalize(), L);
      }
      this.dspeed += (sp - this.dspeed) * Math.min(1, dt * 8);
      this.d3.setSpeed(this.act === 'stand' ? this.dspeed : 0);
    }
    this.sync(dt);
    if (this.d3) this.d3.update(dt, game.now());
    if (this.leash) { this.p.leashArm = 1; collarPt(this.d3, _c); this.p.leashTarget = _c; this.p.update(dt, this.speed); this.p.hand(_h); this.leash.update(dt, _h, _c, gy); }
    else if (this.p) this.p.update(dt, this.speed);
  }
  sync() {
    const gy = this.w.world.groundY;
    this.pos.y = gy(this.pos.x, this.pos.z);
    if (this.p) { this.p.root.position.copy(this.pos); this.p.root.rotation.y = this.yaw; }
    if (this.d3) { this.dpos.y = gy(this.dpos.x, this.dpos.z) + (this.hop || 0); this.d3.root.position.copy(this.dpos); this.d3.root.rotation.y = this.dyaw; }
  }
  dispose() {
    if (this.p) this.p.dispose(); if (this.d3) { this.d3.root.removeFromParent(); this.d3.dispose(); } if (this.leash) this.leash.dispose();
    this.p = this.d3 = this.leash = null; this.dead = true;
  }
}
