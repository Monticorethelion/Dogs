// Foster people and pets in 3D: the forever-home families (data/families.js), Mari, and the pets that live with them.
//   const p = makeMember(member)       a people3d person (update(dt, speed), wave, pet, pose...); p.h = height in metres
//   const p = makeMari()               the foster coordinator
//   const pet = makePet(kind, seed)    'cat' | 'rabbit' | 'dog' -> { root, update(dt), dispose() }
import { THREE } from '../gfx/gfx.js';
import { makePerson } from '../walk3d/people3d.js';
import { mergePerson } from '../contest3d/venue3d.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { kit, blob, vcMat, disposeTree } from '../room3d/kit.js';
import { makeDog } from '../state.js';

export const LEGS = 0.68, PERSON_H = 1.86 - 0.84 * (1 - LEGS), KID = 0.68;
const PANTS = ['#4a5f7f', '#6a4f3a', '#5a4a6e', '#3f5a54', '#7a5a48'];
const FAMILY_SCALE = { kid: KID, elder: 0.93, adult: 1 };

function person(spec, scale, elder) {
  const p = mergePerson(makePerson({ legs: LEGS, ...spec })); // one draw call each
  p.root.scale.setScalar(scale); p.h = PERSON_H * scale; p.s = scale; if (elder) p.lean = 0.07;
  return p;
}
export function makeMember(m) {
  const n = (m.top || '').split('').reduce((s, c) => s + c.charCodeAt(0), 0);
  return person({
    skin: m.skin, hair: m.hc, style: m.hair, coat: m.top, pants: PANTS[n % PANTS.length], glasses: m.acc === 'glasses', beard: m.acc === 'beard',
    bow: m.acc === 'bow' ? '#ef6f8a' : null, hat: m.acc === 'hat' ? 'cap' : null, capCol: '#7b8f4a',
  }, FAMILY_SCALE[m.age] || 1, m.age === 'elder');
}
export function makeMari() {
  return person({ skin: '#f3c9a6', hair: '#b5532f', style: 'curly', coat: '#e7b544', pants: '#4f6f8f', glasses: true, band: '#5fa57a' }, 0.97);
}

// ---------------------------------------------------------------- pets
export function makePet(kind, seed = 0) {
  if (kind === 'dog') {
    const now = Date.now(), dog = makeDog({ name: 'Jess', breed: 'collie', sex: 'girl', ageMonths: 100, personality: { energy: 0.3, cuddly: 0.7, smart: 0.8, shy: 0.2 } }, now);
    const d3 = createDog3D(dog, { now, lod: 1, idle: false, accessory: null, headwear: null, shadows: false });
    d3.setAction('sit'); d3.setWag(0.3);
    return { root: d3.root, w: 0.3, update: dt => d3.update(dt, now), dispose: () => { d3.root.removeFromParent(); d3.dispose(); } };
  }
  const k = kit(), g = new THREE.Group();
  const cat = kind === 'cat', fur = cat ? ['#8b8f98', '#d99a55'][seed % 2] : '#cdb79c', pale = cat ? '#f3ece2' : '#fff6ea';
  const by = cat ? 0.13 : 0.09, hy = cat ? 0.29 : 0.2;
  k.add(blob(0.085, by * 1.05, 0.105), fur, { p: [0, by, -0.02] });
  k.add(blob(0.06, by * 0.75, 0.05), pale, { p: [0, by * 0.95, 0.05] });
  k.add(blob(0.075, 0.066, 0.068), fur, { p: [0, hy, 0.05] });
  k.add(blob(0.035, 0.026, 0.025), pale, { p: [0, hy - 0.018, 0.108] });
  k.add(blob(0.01, 0.008, 0.008, 8, 6), '#d9788a', { p: [0, hy - 0.004, 0.13] });
  for (const s of [-1, 1]) {
    k.add(blob(0.011, 0.014, 0.008, 8, 6), '#2b2421', { p: [s * 0.032, hy + 0.012, 0.108] });
    k.add(blob(0.026, 0.02, 0.04, 8, 6), pale, { p: [s * 0.04, 0.018, 0.09] });
    if (cat) { const e = new THREE.ConeGeometry(0.03, 0.055, 4); k.add(e, fur, { p: [s * 0.042, hy + 0.072, 0.04], r: [0, 0, -s * 0.25] }); }
    else k.add(blob(0.018, 0.075, 0.012, 8, 6), fur, { p: [s * 0.027, hy + 0.115, 0.03], r: [-0.15, 0, -s * 0.14] });
  }
  if (cat) for (let i = 0; i < 6; i++) { const a = i / 5 * 2.2; k.add(blob(0.022, 0.022, 0.03, 8, 6), fur, { p: [0.05 + Math.sin(a) * 0.08, 0.025, -0.1 + Math.cos(a) * 0.06 - 0.02] }); }
  else k.add(blob(0.035, 0.035, 0.03, 8, 6), pale, { p: [0, 0.08, -0.13] });
  const mesh = k.mesh(vcMat({ roughness: 0.95 }), { cast: true, receive: false }); g.add(mesh);
  let t = seed * 1.7;
  return { root: g, w: 0.2, update(dt) { t += dt; mesh.scale.set(1, 1 + Math.sin(t * 2.2) * 0.012, 1); mesh.rotation.y = Math.sin(t * 0.5) * 0.12; }, dispose() { g.removeFromParent(); disposeTree(g); } };
}
