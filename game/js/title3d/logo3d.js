// The DogGame logo as puffy toy letters on a sticker backing, with a bone under it and the tagline on a cloth ribbon.
//   const logo = makeLogo(tagline)  -> { group, layout(cy, ribbonY), update(t, tt), dispose() }
// Everything is in screen pixels (logical units, y up, the middle of the screen is 0, 0): the title draws it with a camera
// whose z = 0 plane is the screen, so it always sits exactly where the 2D page expects it.
//   t  = seconds since the title opened (letters bounce in), tt = running time (they sway)
import { THREE } from '../gfx/gfx.js';
import { W } from '../config.js';
import { kit, vcMat, canvasTex, disposeTree } from '../room3d/kit.js';
import { extr, soft, grid, disc, paw, bone, star } from '../shop3d/items3d-kit.js';
import { GLYPHS } from './glyphs.js';

const WORD = 'DogGame', KERN = -0.027, GAP = 0.055, CREAM = '#fff8ea', EDGE = '#6b4636';
const DOG = ['#ffa585', '#e4633f'], GAME = ['#ffd873', '#f39a24'];
const clamp01 = v => Math.max(0, Math.min(1, v));
export const backOut = k => { const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };

const pts = r => { const o = []; for (let i = 0; i < r.length; i += 2) o.push(new THREE.Vector2(r[i] / 1000, r[i + 1] / 1000)); return o; };
function shapeOf(rings) { const s = new THREE.Shape(pts(rings[0])); for (const h of rings.slice(1)) s.holes.push(new THREE.Path(pts(h))); return s; }
// a pillow: the rim rounds over in several steps, so light rolls round every stroke
function pillow(rings, depth, bevel, steps) {
  const g = new THREE.ExtrudeGeometry(shapeOf(rings), { depth, bevelEnabled: true, bevelThickness: bevel * 1.15, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: steps, curveSegments: 4 });
  return soft(g, 0.35);
}
function shadeY(geo, [hi, lo], y0, y1) { // top to bottom, like the painted logo
  const P = geo.attributes.position, C = new Float32Array(P.count * 3), a = new THREE.Color(hi), b = new THREE.Color(lo), c = new THREE.Color();
  for (let i = 0; i < P.count; i++) { c.lerpColors(b, a, clamp01((P.getY(i) - y0) / (y1 - y0))); C.set([c.r, c.g, c.b], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); return geo;
}

export function makeLogo(tagline) {
  const group = new THREE.Group(), face = vcMat({ roughness: 0.34 }), card = vcMat({ roughness: 0.75 }), owned = [];
  const total = [...WORD].reduce((s, c) => s + GLYPHS[c].w / 1000, 0) + KERN * (WORD.length - 2) + GAP, fs = Math.min(112, (W - 90) / total);
  let x = -total / 2; const letters = [], cache = {};
  [...WORD].forEach((ch, i) => {
    const G = GLYPHS[ch], w = G.w / 1000, g = new THREE.Group(), dog = i < 3, key = ch + dog;
    if (!cache[key]) {
      const k = kit(); let front;
      if (ch === 'o') { // a ring that holds a paw print
        const R = 0.268, r = 0.155, m = (R + r) / 2, h = (R - r) / 2;
        front = shadeY(new THREE.TorusGeometry(m, h, 14, 36).scale(1, 1, 1.25).translate(0, 0.243, 0.1).toNonIndexed(), DOG, -0.02, 0.52);
        k.add(disc(R + 0.095, 0.06, 40), CREAM, { p: [0, 0.243, -0.03] }); k.add(disc(R + 0.125, 0.05, 40), EDGE, { p: [0, 0.243, -0.075] });
        const pk = kit(); paw(pk, '#d2573a', 0.2, 0, 0.238, 0.03, 0.22); g.add(pk.mesh(face, { cast: false, receive: false }));
      } else {
        const mid = shape => shape.translate(-w / 2, 0, 0), y1 = ch === 'D' || ch === 'G' ? 0.62 : 0.5, y0 = ch === 'g' ? -0.19 : -0.02;
        front = shadeY(mid(pillow(G.o, 0.1, 0.062, 4)), dog ? DOG : GAME, y0, y1);
        const back = (grow, d) => mid(new THREE.ExtrudeGeometry(shapeOf(G.b), { depth: d, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelOffset: grow, bevelSegments: 1, curveSegments: 2 }));
        k.add(back(-0.012, 0.05), CREAM, { p: [0, 0, -0.06] }); k.add(back(0.018, 0.04), EDGE, { p: [0, 0, -0.11] });
      }
      cache[key] = [front, k.geometry()];
    }
    const [f, b] = cache[key]; g.add(new THREE.Mesh(b, card), new THREE.Mesh(f, face));
    group.add(g); letters.push({ g, x: (x + w / 2) * fs, big: dog, i }); x += w + (i === 2 ? GAP : KERN);
  });
  // the bone under the word
  const bk = kit(), bw = total * fs * 0.72; bone(bk, '#fff3dc', bw, 19, { d: 16 });
  const ek = kit(); for (const [c, q, z] of [[CREAM, 6, -7], [EDGE, 9, -11]]) { ek.add(new THREE.CapsuleGeometry(6 + q, bw, 4, 14).rotateZ(Math.PI / 2).scale(1, 1, 0.25), c, { p: [0, 0, z] }); for (const sx of [-1, 1]) for (const sy of [-1, 1]) ek.add(new THREE.SphereGeometry(10 + q, 16, 10).scale(1, 1, 0.25), c, { p: [sx * bw * 0.47, sy * 8, z] }); }
  const boneG = new THREE.Group(); boneG.add(ek.mesh(card, { cast: false, receive: false }), bk.mesh(face, { cast: false, receive: false })); group.add(boneG);
  // the ribbon: a swelling band with folded tails; the words are painted on it
  const paint = c => {
    const w = 1024, h = 112; c.fillStyle = '#ef8064'; c.fillRect(0, 0, w, h); const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(150,50,30,0.28)'); g.addColorStop(0.12, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.12)'); g.addColorStop(0.88, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(150,50,30,0.28)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.setLineDash([12, 10]); c.lineWidth = 3.4; c.strokeStyle = 'rgba(255,255,255,0.75)'; for (const y of [13, h - 13]) { c.beginPath(); c.moveTo(10, y); c.lineTo(w - 10, y); c.stroke(); } c.setLineDash([]);
    let px = 50; do { c.font = `900 ${px}px Nunito, sans-serif`; px--; } while (c.measureText(tagline).width > w - 48); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = 9; c.strokeStyle = '#b8452f'; c.strokeText(tagline, w / 2, h / 2 + 3); c.fillStyle = '#ffffff'; c.fillText(tagline, w / 2, h / 2 + 2);
  };
  const tex = canvasTex(1024, 112, paint); owned.push(tex);
  if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('800 40px Nunito')]).then(() => { if (!dead) { paint(tex.image.getContext('2d')); tex.needsUpdate = true; } }).catch(() => { });
  const RW = 446, RH = 48, ribbon = new THREE.Group(), band = grid(40, 3, (u, v) => [(u - 0.5) * RW, (v - 0.5) * RH, Math.sin(u * Math.PI) * 16]), P = band.attributes.position, base = P.array.slice();
  const bandM = new THREE.Mesh(band, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 })); ribbon.add(bandM);
  const tk = kit(); for (const s of [-1, 1]) { const T = new THREE.Shape(); T.moveTo(0, -RH / 2); T.lineTo(s * 52, -RH / 2); T.lineTo(s * 36, 0); T.lineTo(s * 52, RH / 2); T.lineTo(0, RH / 2); T.closePath(); tk.add(new THREE.ShapeGeometry(T), '#c9583c', { p: [s * (RW / 2 - 26), -11, -14] }); const F = new THREE.Shape(); F.moveTo(s * RW / 2, -RH / 2); F.lineTo(s * (RW / 2 - 27), -RH / 2); F.lineTo(s * (RW / 2 - 27), -RH / 2 - 11); F.closePath(); tk.add(new THREE.ShapeGeometry(F), '#8f3826', { p: [0, 0, -7] }); }
  const tails = tk.mesh(vcMat({ side: THREE.DoubleSide, roughness: 0.8 }), { cast: false, receive: false }); ribbon.add(tails); group.add(ribbon);
  // three twinkles
  const sg = star(1, 0.3), sm = new THREE.MeshBasicMaterial({ color: '#ffffff' }), stars = [[-total * fs / 2 - 14, 88, 12, 0], [total * fs / 2 + 6, 96, 10, 1.7], [total * fs * 0.1, 104, 7, 3.1]].map(([sx, y, s, ph]) => { const m = new THREE.Mesh(sg, sm); group.add(m); return { m, x: sx, y, s, ph }; });
  let cy = 0, ry = 0, dead = false;
  return {
    group,
    layout(y, r) { cy = y; ry = r; },
    update(t, tt) {
      for (const l of letters) {
        const k = clamp01((t - 0.08 * l.i) / 0.55), e = backOut(k), s = Math.max(0.001, fs * e * (l.big ? 1.04 : 0.97));
        l.g.visible = k > 0; l.g.position.set(l.x, cy + (l.big ? 4 : 0) + Math.sin(tt * 2.4 - l.i * 0.55) * 3.5 + (1 - e) * 90, l.i % 2 ? -5 : 0); l.g.scale.setScalar(s);
        l.g.rotation.set(Math.sin(tt * 1.3 - l.i * 0.5) * 0.07 - 0.05, Math.sin(tt * 1.1 - l.i * 0.6) * 0.16, -Math.sin(tt * 1.6 - l.i * 0.7) * 0.035 + (l.i % 2 ? -0.03 : 0.03));
      }
      const b = Math.max(0.001, backOut(clamp01((t - 0.65) / 0.45))); boneG.position.set(0, cy - 30, 14); boneG.scale.setScalar(b); boneG.rotation.set(0.1, Math.sin(tt * 1.1) * 0.05, 0.015);
      const r = clamp01((t - 0.6) / 0.5); ribbon.visible = r > 0; ribbon.position.set(0, ry, 0); ribbon.scale.set(Math.max(0.001, backOut(r)), 1, 1);
      for (let i = 0; i < P.count; i++) { const bx = base[i * 3], w = Math.sin(bx * 0.021 + tt * 2.1); P.setY(i, base[i * 3 + 1] + w * 2.2); P.setZ(i, base[i * 3 + 2] + w * 5); } P.needsUpdate = true; band.computeVertexNormals();
      const p = clamp01((t - 0.8) / 0.4); for (const s of stars) { s.m.scale.setScalar(Math.max(0.001, s.s * backOut(p) * (0.75 + Math.sin(tt * 3 + s.ph) * 0.25))); s.m.position.set(s.x, cy + s.y, 10); s.m.rotation.z = tt * 0.5 + s.ph; }
    },
    dispose() { dead = true; disposeTree(group); for (const o of owned) o.dispose(); group.removeFromParent(); },
  };
}
