// Small 3D props for the home: toys, poop, bath tub, brush, sponge, towel, shower, jug, food bag,
// treat bone, the petting glow, the selection ring. All procedural, sized in metres.
import { THREE } from '../gfx/gfx.js';
import { ITEMS } from '../data/items.js';
import { kit, vcMat, roundedBox, blob, lathe, cyl } from './kit.js';
import { ballTex, glowTex, ringTex, stripeTex } from './textures.js';
import { TAU } from '../maths.js';

const mk = (k, o) => { const m = k.mesh(vcMat(o)); return m; };

// Toys: ball, disc, squeaky duck, rope, chew ring, plush fox, puzzle, glow disc, driftwood, pinecone plush, galaxy ball.
export function toyMesh(id) {
  const it = ITEMS[id] || {}, g = new THREE.Group(); g.name = 'toy_' + id;
  const k = kit();
  switch (it.art || id) {
    case 'ball': case 'galaxyball': {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.035, 18, 12), new THREE.MeshStandardMaterial({ map: ballTex(id === 'rare_galaxy_ball' ? '#5a4fb0' : it.c1 || '#d6e85a'), roughness: 0.9 }));
      m.castShadow = true; g.add(m); g.userData.r = 0.035; return g; }
    case 'disc':
      k.add(cyl(0.11, 0.1, 0.014, 28), it.c1 || '#ef8a6a');
      k.add(new THREE.TorusGeometry(0.105, 0.01, 6, 28).rotateX(Math.PI / 2), it.c2 || '#fff6ea', { p: [0, 0.004, 0] });
      k.add(cyl(0.05, 0.05, 0.016, 20), '#ffffff', { p: [0, 0.001, 0], s: [1, 1, 1] });
      g.userData.r = 0.11; break;
    case 'duck':
      k.add(blob(0.05, 0.04, 0.06, 14, 10), it.c1 || '#ffd34d', { p: [0, 0.03, 0] });
      k.add(blob(0.032, 0.032, 0.032, 12, 8), it.c1 || '#ffd34d', { p: [0, 0.075, 0.035] });
      k.add(blob(0.018, 0.008, 0.022, 8, 6), '#f08a3c', { p: [0, 0.07, 0.068] });
      for (const sx of [-1, 1]) k.add(blob(0.006, 0.006, 0.004, 6, 4), '#3b2a22', { p: [sx * 0.018, 0.083, 0.06] });
      k.add(blob(0.02, 0.012, 0.03, 8, 6), '#ffe48a', { p: [0, 0.055, -0.045], r: [0.6, 0, 0] });
      g.userData.r = 0.05; break;
    case 'rope':
      k.add(cyl(0.016, 0.016, 0.2, 8).rotateZ(Math.PI / 2), it.c2 || '#f3ece2');
      for (const sx of [-1, 1]) k.add(blob(0.03, 0.03, 0.03, 10, 8), it.c1 || '#e05d5d', { p: [sx * 0.1, 0, 0] });
      g.userData.r = 0.1; break;
    case 'ring':
      k.add(new THREE.TorusGeometry(0.06, 0.018, 10, 24), it.c1 || '#6cc4a4'); g.userData.r = 0.07; break;
    case 'plush': case 'pineplush':
      k.add(blob(0.05, 0.045, 0.07, 12, 8), it.c1 || '#ee8b45', { p: [0, 0.04, 0] });
      k.add(blob(0.04, 0.038, 0.04, 12, 8), it.c1 || '#ee8b45', { p: [0, 0.07, 0.06] });
      for (const sx of [-1, 1]) k.add(new THREE.ConeGeometry(0.016, 0.04, 6), '#3b2a22', { p: [sx * 0.022, 0.11, 0.06] });
      k.add(blob(0.02, 0.02, 0.05, 8, 6), '#fff6ea', { p: [0, 0.05, -0.07], r: [0.6, 0, 0] });
      g.userData.r = 0.07; break;
    case 'puzzle':
      k.add(roundedBox(0.12, 0.05, 0.12, 0.02), it.c1 || '#5aa0d8', { p: [0, 0.025, 0] });
      for (let i = 0; i < 4; i++) k.add(cyl(0.015, 0.015, 0.01, 10), '#ffd97a', { p: [(i % 2 - 0.5) * 0.06, 0.052, (Math.floor(i / 2) - 0.5) * 0.06] });
      g.userData.r = 0.08; break;
    case 'driftwood':
      k.add(cyl(0.014, 0.018, 0.26, 8).rotateZ(Math.PI / 2), '#b59a78', { vary: 0.1 }); g.userData.r = 0.13; break;
    default:
      k.add(blob(0.04, 0.04, 0.04, 12, 8), it.c1 || '#d6e85a'); g.userData.r = 0.04;
  }
  const m = mk(k, { roughness: 0.75 }); m.castShadow = true; g.add(m);
  return g;
}

// A cute swirl, with a buzzing fly (userData.fly) and stink wisps (userData.wisps).
export function poopMesh(seed = 0.5) {
  const g = new THREE.Group(), k = kit();
  const tiers = [[0, 0.018, 0.05, 0.022], [0.003, 0.042, 0.038, 0.02], [-0.002, 0.063, 0.025, 0.017]];
  for (const [dx, y, r, ry] of tiers) k.add(blob(r, ry, r, 14, 8), '#8a5a39', { p: [dx, y, 0], vary: 0.06 });
  k.add(new THREE.ConeGeometry(0.012, 0.03, 8), '#8a5a39', { p: [0, 0.087, 0], r: [0, 0, 0.4] });
  for (let i = 0; i < 3; i++) k.add(blob(0.01, 0.006, 0.006, 6, 4), '#c9a07e', { p: [Math.cos(i * 2.1) * 0.03, 0.03 + i * 0.02, Math.sin(i * 2.1) * 0.03 + 0.02] });
  const body = mk(k, { roughness: 0.45 }); body.castShadow = true; g.add(body);
  const fk = kit(); fk.add(blob(0.007, 0.006, 0.009, 8, 6), '#3b2a22'); for (const sx of [-1, 1]) fk.add(blob(0.008, 0.002, 0.005, 6, 4), '#ffffff', { p: [sx * 0.007, 0.006, 0] });
  const fly = mk(fk); g.add(fly); g.userData.fly = fly; g.userData.seed = seed;
  const wm = new THREE.MeshBasicMaterial({ color: '#9cc5a1', transparent: true, opacity: 0.7, depthWrite: false });
  const wisps = [];
  for (let i = 0; i < 2; i++) {
    const curve = new THREE.CatmullRomCurve3([0, 1, 2, 3].map(j => new THREE.Vector3(Math.sin(j * 1.7 + i) * 0.012, j * 0.03, 0)));
    const w = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.003, 4), wm); w.position.set(i ? 0.02 : -0.02, 0.1, 0); g.add(w); wisps.push(w);
  }
  g.userData.wisps = wisps;
  return g;
}
export function animatePoop(g, t) {
  const s = g.userData.seed * 10, fly = g.userData.fly, a = t * 4 + s;
  fly.position.set(Math.cos(a) * 0.07, 0.13 + Math.sin(a * 1.7) * 0.025, Math.sin(a) * 0.07);
  fly.rotation.y = -a;
  g.userData.wisps.forEach((w, i) => { const u = (t * 0.6 + i * 0.5 + s) % 1; w.position.y = 0.09 + u * 0.06; w.material.opacity = 0.7 * (1 - u); });
}

// A clawfoot bath tub on a little rug, with a water surface (userData.water) and foam (userData.foam).
export function tubMesh() {
  const g = new THREE.Group(), k = kit();
  const prof = [[0, 0.06], [0.22, 0.06], [0.3, 0.09], [0.33, 0.2], [0.35, 0.34], [0.37, 0.36], [0.35, 0.375], [0.31, 0.35], [0.29, 0.2], [0.24, 0.13], [0, 0.12]];
  const shell = lathe(prof, 36); shell.scale(1.45, 1, 1);
  k.add(shell, '#fffaf2');
  k.add(new THREE.TorusGeometry(0.345, 0.012, 6, 40).rotateX(Math.PI / 2), '#8fd0f2', { p: [0, 0.27, 0], s: [1.45, 1, 1] });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.add(blob(0.035, 0.05, 0.035, 10, 8), '#e6c27a', { p: [sx * 0.34, 0.04, sz * 0.18] });
  k.add(roundedBox(1.3, 0.016, 0.8, 0.008), '#a9d6f0', { p: [0, 0.008, 0] });
  const body = mk(k, { roughness: 0.35 }); body.castShadow = true; body.receiveShadow = true; g.add(body);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.31, 32).rotateX(-Math.PI / 2).scale(1.42, 1, 0.98), new THREE.MeshStandardMaterial({ color: '#bfe6fa', roughness: 0.15, transparent: true, opacity: 0.78, emissive: '#5aa0c8', emissiveIntensity: 0.12 }));
  water.position.y = 0.28; g.add(water); g.userData.water = water;
  // bubble-bath foam: a few soft mounds of white clumps of different sizes (not a ring of beads)
  const bm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.3 });
  const foam = new THREE.InstancedMesh(foamGeometry(), bm, 26);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const mounds = [[-0.36, -0.12, 9], [0.33, 0.14, 8], [0.05, -0.2, 5], [-0.1, 0.22, 4]];
  let i = 0;
  for (const [mx, mz, n] of mounds) for (let j = 0; j < n && i < 26; j++, i++) {
    const a = rnd() * TAU, r = rnd() * 0.09, s = 0.03 + rnd() * 0.035 + (j === 0 ? 0.025 : 0);
    q4.setFromAxisAngle(up, rnd() * TAU);
    m4.compose(new THREE.Vector3(mx + Math.cos(a) * r, 0.275 + rnd() * 0.012, mz + Math.sin(a) * r * 0.8), q4, new THREE.Vector3(s, s * (0.7 + rnd() * 0.4), s));
    foam.setMatrixAt(i, m4);
  }
  foam.count = i;
  g.add(foam); g.userData.foam = foam;
  g.userData.floorY = 0.13; // where a dog stands inside
  return g;
}

// A slicker / pin brush: an oval paddle with a soft cushion and rows of ball-tipped pins pointing down (-Y, into the
// coat when the brush's +Y is laid along the fur's normal) and a wooden handle angled up and away.
export function brushMesh() {
  const k = kit();
  k.add(new THREE.CylinderGeometry(1, 1, 0.012, 22), '#ef8a6a', { p: [0, 0.016, 0], s: [0.046, 1, 0.034] });  // paddle back
  k.add(new THREE.CylinderGeometry(1, 1, 0.006, 22), '#fff0e0', { p: [0, 0.008, 0], s: [0.04, 1, 0.029] });    // cushion
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const x = i * 0.0145 + (j % 2 ? 0.007 : 0), z = j * 0.0105;
    if ((x / 0.038) ** 2 + (z / 0.027) ** 2 > 1) continue;
    k.add(cyl(0.0016, 0.0016, 0.017, 4), '#c9c4c0', { p: [x, -0.003, z] });
    k.add(new THREE.SphereGeometry(0.0032, 5, 3), '#f6c35e', { p: [x, -0.0115, z] });
  }
  k.add(cyl(0.0075, 0.0095, 0.11, 10), '#c8935e', { p: [0.092, 0.034, 0], r: [0, 0, Math.PI / 2 - 0.28] });     // handle
  k.add(new THREE.SphereGeometry(0.0098, 8, 6), '#c8935e', { p: [0.145, 0.05, 0] });
  k.add(cyl(0.011, 0.011, 0.012, 12), '#ef8a6a', { p: [0.043, 0.02, 0], r: [0, 0, Math.PI / 2 - 0.28] });        // collar
  const m = mk(k, { roughness: 0.55 }); m.castShadow = true; return m;
}
export function spongeMesh() { const k = kit(); k.add(roundedBox(0.09, 0.05, 0.06, 0.02), '#ffd34d', { vary: 0.08 }); const m = mk(k, { roughness: 1 }); m.castShadow = true; return m; }
export function towelMesh() {
  const g = roundedBox(0.2, 0.05, 0.12, 0.022);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: stripeTex(), roughness: 1 }));
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i));
  m.castShadow = true; return m;
}
export function showerMesh() {
  const k = kit();
  k.add(cyl(0.05, 0.035, 0.04, 18), '#e6c27a');
  k.add(cyl(0.048, 0.048, 0.006, 18), '#cfe9f7', { p: [0, -0.022, 0] });
  k.add(cyl(0.012, 0.012, 0.2, 8), '#e6c27a', { p: [0.05, 0.08, 0], r: [0, 0, -0.5] });
  const m = mk(k, { roughness: 0.3, metalness: 0.4 }); return m;
}
export function jugMesh() {
  const k = kit();
  k.add(lathe([[0, 0], [0.06, 0], [0.075, 0.05], [0.07, 0.15], [0.06, 0.18], [0.0, 0.18]], 18), '#cfe9f7');
  k.add(new THREE.TorusGeometry(0.045, 0.01, 6, 14, Math.PI), '#cfe9f7', { p: [0.07, 0.1, 0], r: [0, 0, -Math.PI / 2] });
  k.add(new THREE.ConeGeometry(0.03, 0.06, 8), '#cfe9f7', { p: [-0.075, 0.16, 0], r: [0, 0, Math.PI / 2 + 0.4] });
  k.add(cyl(0.065, 0.068, 0.06, 18), '#8fd0f2', { p: [0, 0.05, 0] });
  const m = mk(k, { roughness: 0.25 }); m.castShadow = true; return m;
}
export function bagMesh(color = '#f2c14e') {
  const k = kit();
  k.add(roundedBox(0.16, 0.2, 0.08, 0.025), color);
  k.add(roundedBox(0.17, 0.03, 0.085, 0.01), '#fff6ea', { p: [0, 0.095, 0] });
  k.add(cyl(0.035, 0.035, 0.01, 16).rotateX(Math.PI / 2), '#ffffff', { p: [0, 0, 0.042] });
  const m = mk(k, { roughness: 0.8 }); m.castShadow = true; return m;
}
export function boneMesh(color = '#e8c08c') {
  const k = kit();
  k.add(cyl(0.012, 0.012, 0.07, 10).rotateZ(Math.PI / 2), color);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(blob(0.015, 0.015, 0.015, 8, 6), color, { p: [sx * 0.035, 0, sz * 0.011] });
  const m = mk(k, { roughness: 0.7 }); m.castShadow = true; return m;
}
// Rope used in tug (built per frame by the tug controller) shares this material.
export function ropeMaterial() { return new THREE.MeshStandardMaterial({ map: stripeTex('#f0dfbf', '#e05d5d'), roughness: 0.9 }); }

export function glowSprite(color = 'rgba(255,246,210,1)', size = 0.12) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(color), transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
  s.scale.set(size, size, 1); s.renderOrder = 10; return s;
}
export function ringMesh(r = 0.3) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ringTex(), transparent: true, depthWrite: false, opacity: 0.85 }));
  m.renderOrder = 2; return m;
}
// A dark soft patch on the floor (gloomy corner of a hiding dog).
export function gloomMesh(r = 0.5) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex('rgba(40,40,80,1)', 'rgba(40,40,80,0)'), transparent: true, depthWrite: false, opacity: 0.55 }));
  m.renderOrder = 1; return m;
}
// Fur tufts (InstancedMesh) for brushing: 3 little cones fanned out, pointing +Y.
// A matted tangle of fur (unit-ish size, sits on +Y): a few soft, squashed curls knotted together, so a mat reads
// as a fuzzy knot in the coat (not a burr or a thorn). Used instanced on the coat while brushing.
// A matted knot of fur (unit-ish size ~3 cm, sits on +Y): a soft squashed clump with wisps of hair curling out of
// it. Neutral light grey: the instanced material / per-instance colour tints it with the coat's own colour.
export function tuftGeometry() {
  const k = kit();
  k.add(new THREE.SphereGeometry(0.011, 6, 4), '#f2f2f2', { p: [0, 0.004, 0], s: [1.25, 0.55, 1] });
  k.add(new THREE.SphereGeometry(0.0075, 5, 3), '#ffffff', { p: [0.006, 0.007, 0.003], s: [1, 0.7, 1.1] });
  k.add(new THREE.SphereGeometry(0.0065, 5, 3), '#e6e6e6', { p: [-0.006, 0.006, -0.004], s: [1.2, 0.7, 1] });
  for (let i = 0; i < 6; i++) { // wisps: thin cones leaning out from the knot in a swirl
    const an = i / 6 * Math.PI * 2 + 0.3;
    k.add(new THREE.ConeGeometry(0.0028, 0.012, 3), i % 2 ? '#ffffff' : '#d4d4d4', { p: [Math.cos(an) * 0.009, 0.006, Math.sin(an) * 0.009], r: [Math.sin(an) * 1.3, an, -Math.cos(an) * 1.3] });
  }
  return k.geometry();
}
// A soft clump of soap foam (unit size, sits on +Y): one big puff and a few smaller ones, white with a faint blue
// tint in the creases. Used instanced on the coat while bathing.
export function foamGeometry() { // ~100 triangles: it is instanced up to ~100 times on a bathing dog
  const k = kit();
  k.add(new THREE.SphereGeometry(1, 7, 4), '#ffffff', { p: [0, 0.35, 0], s: [1, 0.8, 1] });
  k.add(new THREE.SphereGeometry(0.68, 5, 3), '#f7fcff', { p: [0.78, 0.25, 0.2], s: [1, 0.85, 1] });
  k.add(new THREE.SphereGeometry(0.55, 5, 3), '#eef7fd', { p: [-0.55, 0.22, 0.6] });
  k.add(new THREE.SphereGeometry(0.45, 5, 3), '#ffffff', { p: [-0.25, 0.75, -0.55] });
  return k.geometry();
}
export { TAU };
