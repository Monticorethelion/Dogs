// Low-poly, toy-like people for the 3D walk (you, neighbours, shopkeepers, passers-by).
// 5 draw calls each: a merged body (torso, head, hair, face) and four swinging limbs, all vertex-coloured.
//   const p = makePerson(spec)   spec like walk/people.js NEIGHBOURS: { skin, hair, style, coat, pants, apron?, glasses?, hat? }
//   p.root (feet at y=0, faces +Z); p.update(dt, speed m/s); p.pose = 'stand'|'sit'|'crouch'|'brace'
//   p.wave = 0..1 (right arm waves); p.leashArm = 0..1 (left arm reaches toward p.leashTarget world point)
//   p.hand(out) world position of the leash hand; p.pet = 0..1 (reaches down toward p.petTarget); p.dispose()
import { THREE } from '../gfx/gfx.js';
import { Geo, prims } from './geo.js';

let MAT = null, users = 0;
const _v = new THREE.Vector3(), _q = new THREE.Quaternion();

export function makePerson(spec = {}, { scale = 1 } = {}) {
  const P = prims();
  if (!MAT) MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  users++;
  const skin = spec.skin || '#f1c7a5', hair = spec.hair || '#5a3d31', coat = spec.coat || '#7fb6d9', pants = spec.pants || '#4a4f6a';
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  // torso + head (merged)
  const g = new Geo();
  g.add(P.cyl12, { p: [0, 0.82, 0], s: [0.42, 0.62, 0.3] }, coat);              // coat / jumper
  g.add(P.sph, { p: [0, 1.42, 0], s: [0.44, 0.24, 0.32] }, coat);               // shoulders
  if (spec.apron) g.add(P.box, { p: [0, 1.0, 0.13], s: [0.36, 0.5, 0.06] }, spec.apron);
  g.add(P.cyl12, { p: [0, 0.76, 0], s: [0.4, 0.14, 0.29] }, pants);              // hips
  g.add(P.cyl, { p: [0, 1.48, 0], s: [0.12, 0.12, 0.12] }, skin);                // neck
  g.add(P.sph, { p: [0, 1.7, 0], s: [0.34, 0.36, 0.33] }, skin);                 // head
  g.add(P.sph, { p: [0, 1.66, 0.155], s: [0.06, 0.05, 0.05] }, shade(skin, -0.06)); // nose
  for (const sx of [-0.065, 0.065]) {
    g.add(P.sph, { p: [sx, 1.73, 0.15], s: [0.045, 0.055, 0.03] }, '#2b2421');      // eyes
    g.add(P.sph, { p: [sx * 1.7, 1.66, 0.13], s: [0.07, 0.04, 0.02] }, '#f29a8e');  // cheeks
  }
  if (spec.glasses) for (const sx of [-0.068, 0.068]) g.add(P.cyl12, { p: [sx, 1.7, 0.16], s: [0.09, 0.012, 0.09], r: [Math.PI / 2, 0, 0] }, '#2b2421');
  const st = spec.style || 'short';
  g.add(P.sph, { p: [0, 1.79, -0.02], s: [0.36, 0.26, 0.35] }, hair);           // hair cap
  if (st === 'bun') g.add(P.sph, { p: [0, 1.93, -0.1], s: 0.16 }, hair);
  if (st === 'long') g.add(P.box, { p: [0, 1.6, -0.12], s: [0.34, 0.42, 0.12] }, hair);
  if (st === 'curly') for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; g.add(P.sph, { p: [Math.cos(a) * 0.15, 1.86, Math.sin(a) * 0.14 - 0.02], s: 0.13 }, hair); }
  if (st === 'cap' || spec.hat === 'cap') { g.add(P.sph, { p: [0, 1.83, 0], s: [0.37, 0.2, 0.36] }, spec.capCol || '#e0573c'); g.add(P.box, { p: [0, 1.82, 0.2], s: [0.24, 0.025, 0.16] }, spec.capCol || '#e0573c'); }
  if (spec.hat === 'baker') { g.add(P.cyl12, { p: [0, 1.86, 0], s: [0.3, 0.22, 0.3] }, '#ffffff'); g.add(P.sph, { p: [0, 2.12, 0], s: [0.42, 0.2, 0.4] }, '#ffffff'); }
  const torsoGeo = g.build();
  const torso = new THREE.Mesh(torsoGeo, MAT); torso.castShadow = true; body.add(torso);
  // limbs (pivot at the joint)
  const lg = new Geo(); lg.add(P.cyl, { p: [0, -0.7, 0], s: [0.14, 0.7, 0.14] }, pants); lg.add(P.sph, { p: [0, -0.36, 0], s: [0.135, 0.16, 0.135] }, pants);
  lg.add(P.sph, { p: [0, -0.72, 0.05], s: [0.15, 0.1, 0.27] }, spec.shoes || '#4a3a34'); lg.add(P.sph, { p: [0, -0.76, 0.06], s: [0.16, 0.05, 0.29] }, '#f3ede4');
  const ag = new Geo(); ag.add(P.cyl, { p: [0, -0.54, 0], s: [0.1, 0.54, 0.1] }, coat); ag.add(P.sph, { p: [0, -0.58, 0], s: 0.11 }, skin);
  const legGeo = lg.build(), armGeo = ag.build();
  const limb = (geo, x, y) => { const p = new THREE.Group(); p.position.set(x, y, 0); const m = new THREE.Mesh(geo, MAT); m.castShadow = true; p.add(m); body.add(p); return p; };
  const legL = limb(legGeo, -0.1, 0.76), legR = limb(legGeo, 0.1, 0.76), armL = limb(armGeo, -0.24, 1.45), armR = limb(armGeo, 0.24, 1.45);
  root.scale.setScalar(scale);
  let ph = 0, t = 0, fadeMat = null;
  const meshes = [torso, legL.children[0], legR.children[0], armL.children[0], armR.children[0]];
  const p = {
    root, spec, pose: 'stand', wave: 0, leashArm: 0, leashTarget: null, pet: 0, petTarget: null, lean: 0, talk: 0,
    update(dt, speed = 0) {
      t += dt; ph += dt * (speed > 0.05 ? 2.2 + speed * 2.6 : 0);
      const sw = speed > 0.05 ? Math.sin(ph) * Math.min(0.75, 0.25 + speed * 0.32) : 0;
      body.position.y = speed > 0.05 ? Math.abs(Math.cos(ph)) * 0.035 : Math.sin(t * 1.6) * 0.006;
      legL.rotation.set(-sw, 0, 0); legR.rotation.set(sw, 0, 0);
      armL.rotation.set(sw * 0.8, 0, 0.06); armR.rotation.set(-sw * 0.8, 0, -0.06);
      body.rotation.set(this.lean, 0, 0);
      if (this.pose === 'sit') {
        body.position.y = -0.3; legL.rotation.set(-1.45, 0, 0.05); legR.rotation.set(-1.45, 0, -0.05);
        armL.rotation.set(-0.5, 0, 0.1); armR.rotation.set(-0.5, 0, -0.1);
      } else if (this.pose === 'crouch') {
        body.position.y = -0.34; body.rotation.x = 0.35; legL.rotation.set(-1.3, 0, 0); legR.rotation.set(-0.5, 0, 0);
      } else if (this.pose === 'brace') {
        body.rotation.x = -0.22; legL.rotation.set(-0.35, 0, 0); legR.rotation.set(0.25, 0, 0);
      }
      // left hand holds the leash toward the dog
      if (this.leashArm > 0 && this.leashTarget) reach(armL, this.leashTarget, this.leashArm, 0.55);
      if (this.pet > 0 && this.petTarget) reach(armR, this.petTarget, this.pet, 0.2);
      else if (this.wave > 0) { armR.rotation.set(0, 0, -2.5 * this.wave + Math.sin(t * 12) * 0.35 * this.wave); }
    },
    hand(out = new THREE.Vector3()) { armL.updateWorldMatrix(true, false); return out.set(0, -0.6, 0.02).applyMatrix4(armL.matrixWorld); },
    handR(out = new THREE.Vector3()) { armR.updateWorldMatrix(true, false); return out.set(0, -0.6, 0.02).applyMatrix4(armR.matrixWorld); },
    head(out = new THREE.Vector3()) { torso.updateWorldMatrix(true, false); return out.set(0, 1.75, 0).applyMatrix4(torso.matrixWorld); },
    hitMeshes: [torso],
    // fade(a): 1 = solid; <1 swaps to a private see-through material (used when the person blocks the camera's view of the dog)
    // armOnly(true): only the leash arm shows (the rest of you is out of shot, behind the lens)
    armOnly(on) {
      if (on === this._armOnly) return; this._armOnly = on;
      torso.visible = legL.visible = legR.visible = armR.visible = !on;
      if (on) armL.children[0].material = MAT;
    },
    fade(a) {
      a = Math.max(0, Math.min(1, a));
      if (a >= 0.99) { if (fadeMat) { meshes.forEach(m => m.material = MAT); meshes.forEach(m => m.castShadow = true); } return; }
      if (!fadeMat) { fadeMat = MAT.clone(); fadeMat.transparent = true; fadeMat.depthWrite = false; }
      fadeMat.opacity = a; meshes.forEach(m => { m.material = fadeMat; }); if (this._armOnly) armL.children[0].material = MAT;
    },
    dispose() { if (fadeMat) fadeMat.dispose(); torsoGeo.dispose(); legGeo.dispose(); armGeo.dispose(); root.removeFromParent(); if (--users <= 0 && MAT) { MAT.dispose(); MAT = null; users = 0; } },
  };
  // rotate an arm (hanging down its -Y) so the hand points at a world target, blended by k
  function reach(arm, target, k, down) {
    arm.parent.updateWorldMatrix(true, false);
    _v.copy(target); arm.parent.worldToLocal(_v); _v.sub(arm.position);
    const len = Math.hypot(_v.x, _v.y, _v.z) || 1;
    const dir = new THREE.Vector3(_v.x / len, _v.y / len - down * 0.3, _v.z / len).normalize();
    _q.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    const e = new THREE.Euler().setFromQuaternion(_q);
    arm.rotation.set(arm.rotation.x + (e.x - arm.rotation.x) * k, arm.rotation.y + (e.y - arm.rotation.y) * k, arm.rotation.z + (e.z - arm.rotation.z) * k);
  }
  return p;
}
function shade(hex, d) { return new THREE.Color(hex).offsetHSL(0, 0, d); }

// The player's walker (you): warm jumper, sky-blue sleeves to match the 2D hand art.
export const YOU = { skin: '#f2c9a6', hair: '#7a4a2b', style: 'short', coat: '#7fb6d9', pants: '#5d6f8f', shoes: '#c8644a' };
export const BAKER3D = { skin: '#c98e68', hair: '#fff6ea', style: 'short', coat: '#fff6ea', apron: '#e9b26a', pants: '#6a4f3a', hat: 'baker' };
export const BRAMBLE3D = { skin: '#e9c09b', hair: '#8a5a3c', style: 'bun', coat: '#9cc5a1', apron: '#ef8a6a', pants: '#5a3d31' };
export const PASSERS = [
  { skin: '#e9c09b', hair: '#2b2421', style: 'long', coat: '#f4a7b9', pants: '#3f3a44' },
  { skin: '#8d5a3b', hair: '#1f1a18', style: 'cap', coat: '#ffd97a', pants: '#3f5a74', capCol: '#5f9e8f' },
  { skin: '#f6d2b8', hair: '#d27a3a', style: 'curly', coat: '#9cc5a1', pants: '#6a4f8a' },
  { skin: '#c58c65', hair: '#ece8e4', style: 'bun', coat: '#c7b6e8', pants: '#5a3d31', glasses: true },
];
