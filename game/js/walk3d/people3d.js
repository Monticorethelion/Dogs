// Soft, rounded toy people for the 3D walk (you, neighbours, shopkeepers, passers-by), in the same plush style as the
// dogs: bean-shaped bodies, round heads with a simple friendly face (two eyes, rosy cheeks, a little smile), mitten hands,
// rounded shoes, knees and a natural walk with counter-swinging arms. 7 draw calls each (body, two thighs, two shins,
// two arms), all vertex-coloured with one shared soft material.
//   const p = makePerson(spec)   spec like walk/people.js NEIGHBOURS: { skin, hair, style, coat, pants, apron?, glasses?, hat?,
//      beard?, bow? (colour), band? (headscarf colour) }   style: short bun long curly cap bald afro pony bob spiky
//   p.root (feet at y=0, faces +Z); p.update(dt, speed m/s); p.pose = 'stand'|'sit'|'crouch'|'brace'
//   p.wave = 0..1 (right arm waves); p.leashArm = 0..1 (left arm reaches toward p.leashTarget world point)
//   p.hand(out) world position of the leash hand; p.pet = 0..1 (reaches down toward p.petTarget); p.dispose()
import { THREE } from '../gfx/gfx.js';
import { Geo, prims } from './geo.js';

let MAT = null, SH = null, users = 0;
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _dir = new THREE.Vector3(), _dn = new THREE.Vector3(0, -1, 0), _e = new THREE.Euler();
// rounded primitives shared by everyone (built once, freed with the last person)
function shapes() {
  if (SH) return SH;
  SH = { cap: new THREE.CapsuleGeometry(0.5, 1, 3, 10), sph: new THREE.SphereGeometry(0.5, 12, 8), lo: new THREE.SphereGeometry(0.5, 7, 5), smile: new THREE.TorusGeometry(0.5, 0.16, 3, 8, Math.PI) };
  return SH;
}
const ELBOW = 0.32; // forearms carry a gentle bend (relaxed arms)

export function makePerson(spec = {}, { scale = 1 } = {}) {
  const P = prims(), R = shapes();
  if (!MAT) MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  users++;
  const skin = spec.skin || '#f1c7a5', hair = spec.hair || '#5a3d31', coat = spec.coat || '#7fb6d9', pants = spec.pants || '#4a4f6a';
  const shoe = spec.shoes || '#8a5a44';
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body); root.userData.noCam = true;
  // ---- body + head (merged) ----
  const g = new Geo();
  g.add(R.sph, { p: [0, 1.13, 0], s: [0.47, 0.64, 0.36] }, coat);                 // soft bean of a jumper
  g.add(R.sph, { p: [0, 1.36, 0], s: [0.5, 0.26, 0.36] }, coat);                  // rounded shoulders
  g.add(R.cap, { p: [0, 1.47, -0.01], s: [0.24, 0.06, 0.2] }, shade(coat, 0.06)); // a cosy collar roll
  g.add(R.sph, { p: [0, 0.86, 0], s: [0.43, 0.3, 0.33] }, pants);                 // hips
  if (spec.apron) { g.add(R.sph, { p: [0, 1.0, 0.13], s: [0.34, 0.5, 0.12] }, spec.apron); }
  g.add(R.cap, { p: [0, 1.5, 0], s: [0.13, 0.07, 0.13] }, skin);                  // neck
  const HY = 1.68;
  g.add(R.sph, { p: [0, HY, 0], s: [0.37, 0.36, 0.35] }, skin);                   // big round head
  for (const sx of [-1, 1]) g.add(R.lo, { p: [sx * 0.178, HY - 0.01, -0.01], s: [0.06, 0.08, 0.05] }, skin); // ears
  for (const sx of [-0.068, 0.068]) {
    g.add(R.lo, { p: [sx, HY + 0.005, 0.163], s: [0.042, 0.056, 0.03] }, '#2b2421');          // eyes
    g.add(R.lo, { p: [sx + 0.012, HY + 0.02, 0.177], s: [0.014, 0.016, 0.01] }, '#ffffff');   // catch-lights
    g.add(R.lo, { p: [sx * 1.55, HY - 0.045, 0.145], s: [0.065, 0.036, 0.025] }, '#f3a59a');  // rosy cheeks
  }
  g.add(R.smile, { p: [0, HY - 0.05, 0.172], s: [0.045, 0.04, 0.03], r: [0, 0, Math.PI] }, '#9a4a3c'); // a small smile
  if (spec.glasses) for (const sx of [-0.068, 0.068]) g.add(P.cyl12, { p: [sx, HY + 0.005, 0.172], s: [0.085, 0.01, 0.085], r: [Math.PI / 2, 0, 0] }, '#2b2421');
  const st = spec.style || 'short';
  if (st === 'bald') for (const sx of [-1, 1]) g.add(R.lo, { p: [sx * 0.165, HY + 0.01, -0.06], s: [0.07, 0.13, 0.17] }, hair); // tufts over the ears
  else {
    g.add(R.sph, { p: [0, HY + 0.07, -0.025], s: [0.39, 0.3, 0.38] }, hair);        // hair cap
    g.add(R.sph, { p: [0.03, HY + 0.12, 0.1], s: [0.26, 0.12, 0.16], r: [0.3, 0, -0.2] }, hair); // soft fringe
  }
  if (st === 'afro') g.add(R.sph, { p: [0, HY + 0.13, -0.06], s: [0.58, 0.5, 0.48] }, hair);
  if (st === 'pony') { g.add(R.sph, { p: [0, HY + 0.13, -0.2], s: 0.13 }, spec.bow || '#ef8a6a'); g.add(R.cap, { p: [0, HY - 0.02, -0.25], s: [0.13, 0.15, 0.12], r: [-0.25, 0, 0] }, hair); }
  if (st === 'bob') for (const sx of [-1, 1]) g.add(R.cap, { p: [sx * 0.165, HY - 0.05, -0.04], s: [0.1, 0.11, 0.2] }, hair);
  if (st === 'spiky') for (let i = 0; i < 7; i++) { const a = -0.9 + i * 0.3; g.add(R.lo, { p: [Math.sin(a) * 0.17, HY + 0.13 + Math.cos(a) * 0.09, 0.02 - (i % 2) * 0.08], s: [0.08, 0.17, 0.08], r: [0, 0, -a] }, hair); }
  if (spec.beard) { g.add(R.sph, { p: [0, HY - 0.115, 0.075], s: [0.28, 0.17, 0.22] }, hair); g.add(R.smile, { p: [0, HY - 0.075, 0.185], s: [0.06, 0.05, 0.03], r: [0, 0, Math.PI] }, '#9a4a3c'); }
  if (spec.bow && st !== 'pony') for (const sx of [-1, 1]) g.add(R.lo, { p: [0.13 + sx * 0.045, HY + 0.2, 0.05], s: [0.09, 0.07, 0.04], r: [0, 0, sx * 0.4] }, spec.bow);
  if (spec.band) g.add(R.sph, { p: [0, HY + 0.115, -0.01], s: [0.405, 0.1, 0.4], r: [-0.25, 0, 0] }, spec.band); // a headscarf
  if (st === 'bun') g.add(R.sph, { p: [0, HY + 0.22, -0.1], s: 0.16 }, hair);
  if (st === 'long') g.add(R.cap, { p: [0, HY - 0.1, -0.12], s: [0.36, 0.2, 0.14] }, hair);
  if (st === 'curly') for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.add(R.lo, { p: [Math.cos(a) * 0.16, HY + 0.14, Math.sin(a) * 0.15 - 0.03], s: 0.13 }, hair); }
  if (st === 'cap' || spec.hat === 'cap') { g.add(R.sph, { p: [0, HY + 0.12, 0], s: [0.38, 0.22, 0.37] }, spec.capCol || '#e0573c'); g.add(R.sph, { p: [0, HY + 0.1, 0.19], s: [0.24, 0.03, 0.16] }, spec.capCol || '#e0573c'); }
  if (spec.hat === 'baker') { g.add(P.cyl12, { p: [0, HY + 0.14, 0], s: [0.3, 0.2, 0.3] }, '#ffffff'); g.add(R.sph, { p: [0, HY + 0.38, 0], s: [0.42, 0.22, 0.4] }, '#ffffff'); }
  const torsoGeo = g.build();
  const torso = new THREE.Mesh(torsoGeo, MAT); torso.castShadow = true; body.add(torso);
  // ---- legs: thigh (hip pivot) -> shin (knee pivot) with a round shoe ----
  const tg = new Geo(); tg.add(R.cap, { p: [0, -0.2, 0], s: [0.16, 0.2, 0.16] }, pants);
  const sg = new Geo(); sg.add(R.cap, { p: [0, -0.18, 0], s: [0.14, 0.19, 0.14] }, pants);
  sg.add(R.sph, { p: [0, -0.37, 0.05], s: [0.15, 0.1, 0.25] }, shoe); sg.add(R.sph, { p: [0, -0.405, 0.05], s: [0.155, 0.035, 0.255] }, '#f3ede4');
  // ---- arms: sleeve with a relaxed bend, round mitten hand ----
  const ag = new Geo();
  ag.add(R.cap, { p: [0, -0.16, 0], s: [0.12, 0.17, 0.12] }, coat);
  const fm = new THREE.Matrix4().makeRotationX(-ELBOW).setPosition(0, -0.3, 0);
  ag.add(R.cap, { p: [0, -0.13, 0], s: [0.11, 0.14, 0.11], parent: fm }, coat);
  ag.add(R.sph, { p: [0, -0.29, 0], s: [0.095, 0.105, 0.085], parent: fm }, skin);
  ag.add(R.lo, { p: [0.03, -0.26, 0.035], s: [0.035, 0.05, 0.035], parent: fm }, skin);
  const thighGeo = tg.build(), shinGeo = sg.build(), armGeo = ag.build();
  const joint = (geo, parent, x, y) => { const p = new THREE.Group(); p.position.set(x, y, 0); const m = new THREE.Mesh(geo, MAT); m.castShadow = true; p.add(m); parent.add(p); return p; };
  const legL = joint(thighGeo, body, -0.1, 0.84), legR = joint(thighGeo, body, 0.1, 0.84);
  const kneeL = joint(shinGeo, legL, 0, -0.4), kneeR = joint(shinGeo, legR, 0, -0.4);
  const armL = joint(armGeo, body, -0.26, 1.4), armR = joint(armGeo, body, 0.26, 1.4);
  // hand position in arm space (end of the bent forearm)
  const HAND = new THREE.Vector3(0, -0.29, 0).applyMatrix4(fm);
  root.scale.setScalar(scale);
  // spec.legs < 1: shorter, chunkier legs (a rounder toy figure for close-ups); the whole upper body sits lower
  const lk = spec.legs || 1, drop = 0.84 * (1 - lk);
  if (lk !== 1) for (const l of [legL, legR]) { l.scale.set(1.3, lk, 1.25); }
  let ph = 0, t = 0, fadeMat = null;
  const meshes = [torso, legL.children[0], legR.children[0], kneeL.children[0], kneeR.children[0], armL.children[0], armR.children[0]];
  const p = {
    root, spec, pose: 'stand', wave: 0, leashArm: 0, leashTarget: null, pet: 0, petTarget: null, lean: 0, talk: 0,
    update(dt, speed = 0) {
      t += dt; const moving = speed > 0.05;
      ph += dt * (moving ? 2.4 + speed * 2.4 : 0);
      const A = moving ? Math.min(0.62, 0.22 + speed * 0.3) : 0, sw = Math.sin(ph) * A;
      // walk: hips swing, the knee lifts the foot on the way forward, arms counter-swing, a gentle bob and twist
      body.position.set(0, (moving ? Math.abs(Math.cos(ph)) * 0.03 - 0.01 : Math.sin(t * 1.6) * 0.005) - drop, 0);
      body.rotation.set(this.lean + (moving ? 0.04 : 0), moving ? sw * 0.12 : 0, moving ? Math.cos(ph) * 0.025 : Math.sin(t * 0.9) * 0.01);
      legL.rotation.set(-sw, 0, 0.02); legR.rotation.set(sw, 0, -0.02);
      kneeL.rotation.set(moving ? Math.max(0, Math.cos(ph)) * A * 1.5 + 0.05 : 0.02, 0, 0);
      kneeR.rotation.set(moving ? Math.max(0, -Math.cos(ph)) * A * 1.5 + 0.05 : 0.02, 0, 0);
      armL.rotation.set(sw * 0.9, 0, 0.1); armR.rotation.set(-sw * 0.9, 0, -0.1);
      if (this.pose === 'sit') {
        body.position.y = -0.4 - drop * 0.4; body.rotation.x = -0.05;
        legL.rotation.set(-1.5, 0, 0.06); legR.rotation.set(-1.5, 0, -0.06); kneeL.rotation.set(1.5, 0, 0); kneeR.rotation.set(1.5, 0, 0);
        armL.rotation.set(-0.45, 0, 0.12); armR.rotation.set(-0.45, 0, -0.12);
      } else if (this.pose === 'crouch') {
        // kneeling on one knee, leaning in to greet the dog: both feet stay on the pavement
        body.position.y = -0.4 - drop * 0.55; body.rotation.x = 0.28 + (this.bow || 0); // bow: further down to a small dog
        legL.rotation.set(-1.25, 0, 0.04); kneeL.rotation.set(1.45, 0, 0);
        legR.rotation.set(0.05, 0, -0.04); kneeR.rotation.set(1.55, 0, 0);
      } else if (this.pose === 'brace') {
        body.rotation.x = -0.2; legL.rotation.set(-0.4, 0, 0.02); kneeL.rotation.set(0.35, 0, 0); legR.rotation.set(0.25, 0, -0.02); kneeR.rotation.set(0.1, 0, 0);
      }
      // left hand holds the leash toward the dog
      if (this.leashArm > 0 && this.leashTarget) reach(armL, this.leashTarget, this.leashArm, 0.55);
      if (this.pet > 0 && this.petTarget) reach(armR, this.petTarget, this.pet, 0.2);
      else if (this.wave > 0) { armR.rotation.set(-0.2 * this.wave, 0, -2.4 * this.wave + Math.sin(t * 12) * 0.35 * this.wave); }
    },
    hand(out = new THREE.Vector3()) { armL.updateWorldMatrix(true, false); return out.copy(HAND).applyMatrix4(armL.matrixWorld); },
    handR(out = new THREE.Vector3()) { armR.updateWorldMatrix(true, false); return out.copy(HAND).applyMatrix4(armR.matrixWorld); },
    head(out = new THREE.Vector3()) { torso.updateWorldMatrix(true, false); return out.set(0, HY + 0.06, 0).applyMatrix4(torso.matrixWorld); },
    hitMeshes: [torso],
    // fade(a): 1 = solid; <1 swaps to a private see-through material (used when the person blocks the camera's view of the dog)
    // armOnly(true): only the leash arm shows (the rest of you is out of shot, behind the lens)
    armOnly(on) {
      if (on === this._armOnly) return; this._armOnly = on;
      for (const m of meshes) m.visible = !on; armL.children[0].visible = true;
      if (on) armL.children[0].material = MAT;
    },
    fade(a) {
      a = Math.max(0, Math.min(1, a));
      if (a >= 0.99) { if (fadeMat) { meshes.forEach(m => { m.material = MAT; m.castShadow = true; }); } return; }
      if (!fadeMat) { fadeMat = MAT.clone(); fadeMat.transparent = true; fadeMat.depthWrite = false; }
      fadeMat.opacity = a; meshes.forEach(m => { m.material = fadeMat; }); if (this._armOnly) armL.children[0].material = MAT;
    },
    dispose() {
      if (fadeMat) fadeMat.dispose(); torsoGeo.dispose(); thighGeo.dispose(); shinGeo.dispose(); armGeo.dispose(); root.removeFromParent();
      if (--users <= 0) { if (MAT) MAT.dispose(); MAT = null; if (SH) { for (const k in SH) SH[k].dispose(); SH = null; } users = 0; }
    },
  };
  // rotate an arm (hanging down its -Y) so the hand points at a world target, blended by k
  function reach(arm, target, k, down) {
    arm.parent.updateWorldMatrix(true, false);
    _v.copy(target); arm.parent.worldToLocal(_v); _v.sub(arm.position);
    const len = Math.hypot(_v.x, _v.y, _v.z) || 1;
    _dir.set(_v.x / len, _v.y / len - down * 0.3, _v.z / len).normalize();
    _q.setFromUnitVectors(_dn, _dir);
    _e.setFromQuaternion(_q);
    arm.rotation.set(arm.rotation.x + (_e.x - arm.rotation.x) * k, arm.rotation.y + (_e.y - arm.rotation.y) * k, arm.rotation.z + (_e.z - arm.rotation.z) * k);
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
