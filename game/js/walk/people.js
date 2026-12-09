// Neighbours of Bramblewick (original characters) and the little art for people and found items.
import { PAL, roundRect, icon } from '../ui.js';
import { makeDog } from '../state.js';
import { ITEMS } from '../data/items.js';
import { drawItemArt as shopItemArt } from '../shop/art.js';

export const NEIGHBOURS = [
  { id: 'rosa', name: 'Rosa', dog: { name: 'Pickle', breed: 'dachshund', ageMonths: 30 }, skin: '#f1c7a5', hair: '#5a3d31', style: 'bun', coat: '#c7b6e8', pants: '#5d6f8f',
    lines: ['Morning! Pickle has been waiting all day for this.', 'Oh hello again! Pickle, say hi!'] },
  { id: 'okafor', name: 'Mr. Okafor', dog: { name: 'Duchess', breed: 'poodle', ageMonths: 50 }, skin: '#8d5a3b', hair: '#2b2421', style: 'short', glasses: true, coat: '#6f95b3', pants: '#3f3a44',
    lines: ['Good day! Duchess is very particular about friends.', 'Duchess seems to like you two!'] },
  { id: 'juniper', name: 'Juniper', dog: { name: 'Scout', breed: 'beagle', ageMonths: 14 }, skin: '#f6d2b8', hair: '#d27a3a', style: 'long', coat: '#9cc5a1', pants: '#6a4f8a',
    lines: ['Scout smelled you from two streets away!', 'Hi hi! Scout, gentle!'] },
  { id: 'pim', name: 'Nana Pim', dog: { name: 'Dumpling', breed: 'pug', ageMonths: 70 }, skin: '#e9c09b', hair: '#ece8e4', style: 'bun', coat: '#f4a7b9', pants: '#7a6a8a',
    lines: ['Oh, what a sweetheart! Dumpling, be polite.', 'Dumpling snores, you know. Every night.'] },
  { id: 'theo', name: 'Theo', dog: { name: 'Blizzard', breed: 'husky', ageMonths: 26 }, skin: '#c58c65', hair: '#3d332e', style: 'cap', coat: '#ffd97a', pants: '#3f5a74',
    lines: ['Blizzard wants to race. Blizzard ALWAYS wants to race.', 'Yo! These two are best pals now.'] },
  { id: 'priya', name: 'Priya', dog: { name: 'Waffles', breed: 'collie', ageMonths: 40 }, skin: '#b97d56', hair: '#1f1a18', style: 'long', coat: '#ef8a6a', pants: '#4a3f5a',
    lines: ['Waffles tries to herd every dog he meets!', 'Hello! Waffles brought his best manners today.'] },
];
export const CAFE_REGULAR = { id: 'lou', name: 'Lou', dog: { name: 'Mochi', breed: 'shiba', ageMonths: 20 }, skin: '#f0c9a8', hair: '#7a4a2b', style: 'curly', coat: '#fff6ea', apron: '#c8644a', pants: '#5a3d31',
  lines: ['Welcome to the Waggle! Mochi is our official greeter.', 'Puppuccino later? Mochi is having one.'] };
export const FOSTER_VOLUNTEER = { id: 'sam', name: 'Sam', dog: { name: 'Noodle', breed: 'mutt', ageMonths: 3 }, skin: '#d9a47e', hair: '#a5552c', style: 'short', coat: '#f4a7b9', pants: '#5d6f8f',
  lines: ['Hi! Noodle is a new foster. She is practising being brave.', 'Noodle remembers you! Look at that tail.'] };

const dogCache = {};
export function neighbourDog(n, now) {
  if (!dogCache[n.id]) dogCache[n.id] = makeDog({ id: 'npc_' + n.id, ...n.dog, bond: 60, personality: { energy: 0.7, cuddly: 0.6, smart: 0.5, shy: 0.2 } }, now);
  return dogCache[n.id];
}

// Draw a neighbour standing/walking with feet at (x,y). Returns the leash hand point.
export function drawPerson(ctx, p, x, y, t, { walking = false, facing = -1, wave = 0, talk = 0 } = {}) {
  const ph = walking ? t * 7 : 0, sw = walking ? Math.sin(ph) * 0.35 : 0, bob = walking ? Math.abs(Math.sin(ph)) * -3 : Math.sin(t * 2) * 1;
  ctx.save(); ctx.translate(x, y); ctx.scale(facing, 1);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.fillStyle = 'rgba(59,42,34,0.16)'; ctx.beginPath(); ctx.ellipse(0, 0, 40, 9, 0, 0, 7); ctx.fill();
  // legs
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  for (const [s, off] of [[-sw, -9], [sw, 9]]) {
    ctx.save(); ctx.translate(off * 0.6, -92 + bob); ctx.rotate(s);
    ctx.fillStyle = p.pants; roundRect(ctx, -10, 0, 20, 90, 9); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff6ea'; roundRect(ctx, -11, 80, 30, 14, 7); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  // body / coat
  ctx.translate(0, bob);
  ctx.fillStyle = p.coat; ctx.beginPath(); ctx.moveTo(-26, -88); ctx.quadraticCurveTo(-30, -150, -20, -168); ctx.quadraticCurveTo(0, -178, 20, -168); ctx.quadraticCurveTo(30, -150, 28, -88); ctx.quadraticCurveTo(0, -80, -26, -88); ctx.closePath(); ctx.fill(); ctx.stroke();
  if (p.apron) { ctx.fillStyle = p.apron; roundRect(ctx, -16, -140, 34, 52, 8); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(-6, -150, 4, 0, 7); ctx.arc(-6, -128, 4, 0, 7); ctx.fill();
  // back arm (waving or relaxed)
  ctx.fillStyle = p.coat;
  ctx.save(); ctx.translate(-18, -160); ctx.rotate(wave ? -2.3 + Math.sin(t * 12) * 0.35 : 0.15 - sw * 0.6);
  roundRect(ctx, -8, 0, 16, 62, 8); ctx.fill(); ctx.stroke();
  ctx.fillStyle = p.skin; ctx.beginPath(); ctx.arc(0, 64, 8, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
  // head
  const hy = -196;
  ctx.fillStyle = p.skin; ctx.beginPath(); ctx.arc(2, hy, 27, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = p.hair;
  if (p.style === 'bun') { ctx.beginPath(); ctx.arc(-6, hy - 30, 13, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(2, hy - 6, 28, Math.PI * 1.05, Math.PI * 1.95); ctx.quadraticCurveTo(10, hy - 18, -22, hy - 2); ctx.fill(); }
  else if (p.style === 'long') { ctx.beginPath(); ctx.moveTo(-26, hy + 26); ctx.quadraticCurveTo(-34, hy - 30, 2, hy - 30); ctx.quadraticCurveTo(30, hy - 28, 24, hy - 12); ctx.quadraticCurveTo(0, hy - 18, -12, hy + 6); ctx.lineTo(-10, hy + 30); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  else if (p.style === 'curly') { for (const [cx, cy] of [[-20, -14], [-8, -24], [8, -26], [22, -16], [-24, 2]]) { ctx.beginPath(); ctx.arc(cx, hy + cy, 11, 0, 7); ctx.fill(); } }
  else if (p.style === 'cap') { ctx.beginPath(); ctx.arc(2, hy - 6, 28, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillRect(20, hy - 10, 22, 6); ctx.strokeRect(20, hy - 10, 22, 6); }
  else { ctx.beginPath(); ctx.arc(2, hy - 4, 28, Math.PI * 1.02, Math.PI * 1.98); ctx.quadraticCurveTo(8, hy - 16, -24, hy - 2); ctx.fill(); }
  // face (looks toward facing direction)
  ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(14, hy - 2, 3, 0, 7); ctx.arc(-1, hy - 2, 3, 0, 7); ctx.fill();
  if (p.glasses) { ctx.strokeStyle = PAL.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(14, hy - 2, 7, 0, 7); ctx.moveTo(6, hy - 2); ctx.arc(-1, hy - 2, 7, 0, 7); ctx.stroke(); }
  ctx.fillStyle = 'rgba(239,138,106,0.45)'; ctx.beginPath(); ctx.arc(20, hy + 8, 5, 0, 7); ctx.arc(-6, hy + 8, 5, 0, 7); ctx.fill();
  ctx.strokeStyle = PAL.ink; ctx.lineWidth = 2.4; ctx.beginPath();
  if (talk) ctx.ellipse(7, hy + 11, 4, 2 + Math.abs(Math.sin(t * 14)) * 3, 0, 0, 7); else ctx.arc(7, hy + 8, 6, 0.3, Math.PI - 0.3);
  ctx.stroke();
  // front arm holding leash, angled forward/down
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.fillStyle = p.coat;
  ctx.save(); ctx.translate(16, -160); ctx.rotate(-0.55 + sw * 0.4);
  roundRect(ctx, -8, 0, 16, 60, 8); ctx.fill(); ctx.stroke();
  ctx.fillStyle = p.skin; ctx.beginPath(); ctx.arc(0, 62, 8, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.restore();
  const a = -0.55 + sw * 0.4;
  return { x: x + facing * (16 - Math.sin(a) * 62), y: y + bob - 160 + Math.cos(a) * 62 };
}

// Item art for finds (procedural). Falls back to a wrapped gift.
export function drawItemArt(ctx, id, x, y, s = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.lineJoin = 'round';
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
  switch (id) {
    case 'shell':
      ctx.fillStyle = '#f9c9c0'; ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(-16, -4); ctx.quadraticCurveTo(0, -22, 16, -4); ctx.closePath(); ctx.fill(); ctx.stroke();
      for (const a of [-0.6, -0.2, 0.2, 0.6]) { ctx.beginPath(); ctx.moveTo(0, 12); ctx.lineTo(Math.sin(a) * 18, -Math.cos(a) * 14); ctx.stroke(); }
      ctx.fillStyle = '#f4a7b9'; ctx.fillRect(-5, 10, 10, 6); ctx.strokeRect(-5, 10, 10, 6); break;
    case 'old_coin':
      ctx.fillStyle = '#d9a441'; ctx.beginPath(); ctx.arc(0, 0, 15, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); ctx.stroke(); ctx.fillStyle = '#b8862b'; ctx.font = '900 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('B', 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(-5, -6, 3, 0, 7); ctx.fill(); break;
    case 'pinecone':
      ctx.fillStyle = '#9a6a3f'; ctx.beginPath(); ctx.ellipse(0, 2, 11, 16, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#6e4a2a'; for (let i = -1; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(-10, i * 6 - 2); ctx.quadraticCurveTo(0, i * 6 + 4, 10, i * 6 - 2); ctx.stroke(); }
      ctx.fillStyle = '#7fb06f'; ctx.strokeStyle = PAL.cocoa; ctx.beginPath(); ctx.ellipse(0, -16, 4, 3, 0, 0, 7); ctx.fill(); break;
    case 'squeaky':
      ctx.fillStyle = PAL.butter; ctx.beginPath(); ctx.ellipse(0, 4, 15, 10, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(8, -8, 8, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f2a33a'; ctx.beginPath(); ctx.moveTo(14, -9); ctx.lineTo(22, -7); ctx.lineTo(14, -4); ctx.fill();
      ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(10, -10, 1.8, 0, 7); ctx.fill(); break;
    case 'rope':
      ctx.strokeStyle = '#e58a5a'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-16, 6); ctx.quadraticCurveTo(0, -14, 16, 6); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.setLineDash([3, 4]); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#7aa6c2'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2; for (const k of [-1, 1]) { ctx.beginPath(); ctx.arc(k * 16, 8, 6, 0, 7); ctx.fill(); ctx.stroke(); } break;
    case 'disc':
      ctx.fillStyle = PAL.sky; ctx.beginPath(); ctx.ellipse(0, 0, 17, 8, -0.2, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, -1, 9, 4, -0.2, 0, 7); ctx.stroke(); break;
    case 'treat': icon(ctx, 'bone', 0, 0, 34, '#e9b26a'); ctx.beginPath(); ctx.restore(); return;
    case 'ball': icon(ctx, 'ball', 0, 0, 30); ctx.restore(); return;
    default:
      if (ITEMS[id]) { ctx.restore(); shopItemArt(ctx, id, x, y, 40 * s, { bob: false }); return; }
      ctx.fillStyle = PAL.lilac; roundRect(ctx, -14, -10, 28, 24, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = PAL.coral; ctx.fillRect(-3, -10, 6, 24); ctx.fillRect(-14, -1, 28, 5);
      ctx.beginPath(); ctx.ellipse(-6, -14, 6, 4, 0.5, 0, 7); ctx.ellipse(6, -14, 6, 4, -0.5, 0, 7); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

// You, the owner, sitting on a bench (side view, facing right). (x, by): bench centre on the pavement's back edge.
// Returns the hand point holding the leash.
export function drawSeatedOwner(ctx, x, by, t, { pet = 0 } = {}) {
  const sy = by - 30, breathe = Math.sin(t * 2) * 1.5;
  ctx.save(); ctx.translate(x, 0); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
  // legs: thigh along the seat, shin down to the ground, trainers
  ctx.fillStyle = '#5d6f8f';
  roundRect(ctx, -22, sy - 20, 66, 22, 10); ctx.fill(); ctx.stroke();
  roundRect(ctx, 26, sy - 14, 20, 52, 9); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff6ea'; roundRect(ctx, 26, sy + 30, 32, 14, 7); ctx.fill(); ctx.stroke();
  // body (blue striped jumper, same as the sleeve you see while walking)
  ctx.save(); ctx.translate(-10, sy - 18 + breathe * 0.3);
  ctx.fillStyle = '#7fb6d9';
  ctx.beginPath(); ctx.moveTo(-22, 0); ctx.quadraticCurveTo(-28, -60, -14, -84); ctx.quadraticCurveTo(6, -92, 22, -80); ctx.quadraticCurveTo(30, -50, 24, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.save(); ctx.clip(); ctx.fillStyle = 'rgba(255,255,255,0.35)'; for (let i = 0; i < 5; i++) ctx.fillRect(-30, -78 + i * 17, 64, 7); ctx.restore();
  // head
  const hy = -112;
  ctx.fillStyle = '#f2c9a6'; ctx.beginPath(); ctx.arc(6, hy, 24, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#6b4a35'; ctx.beginPath(); ctx.arc(2, hy - 6, 25, Math.PI * 0.95, Math.PI * 1.9); ctx.quadraticCurveTo(10, hy - 14, -20, hy + 4); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(18, hy + 2, 2.6, 0, 7); ctx.fill();
  ctx.strokeStyle = PAL.ink; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(16, hy + 8, 5, 0.2, Math.PI - 0.6); ctx.stroke();
  ctx.fillStyle = 'rgba(239,138,106,0.45)'; ctx.beginPath(); ctx.arc(22, hy + 10, 4.5, 0, 7); ctx.fill();
  // arm reaching down toward the dog (petting bob)
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.fillStyle = '#7fb6d9';
  const a = -0.9 + Math.sin(t * 5) * 0.12 * pet;
  ctx.save(); ctx.translate(14, -70); ctx.rotate(a);
  roundRect(ctx, -8, 0, 16, 64, 8); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f2c9a6'; ctx.beginPath(); ctx.arc(0, 68, 9, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.restore(); ctx.restore();
  return { x: x - 10 + 14 - Math.sin(a) * 68, y: sy - 18 - 70 + Math.cos(a) * 68 };
}

// Mo, who runs Crumb Lane Bakery (leans out of the door to toss biscuits to passing dogs).
export const BAKER = { id: 'mo', name: 'Mo', skin: '#c98e68', hair: '#fff6ea', style: 'cap', coat: '#fff6ea', apron: '#e9b26a', pants: '#6a4f3a' };

// Little street critters with faces and full bodies. (x, y) = ground point; facing 1 = right.
// o: { facing, run (0..1 gallop), look (-1..1 head turn up), t }
export function drawCritter(ctx, kind, x, y, t, { facing = -1, run = 0, s = 1, perch = false } = {}) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s * facing, s); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.4;
  const gal = run ? Math.sin(t * 22) : 0;
  if (!perch) { ctx.fillStyle = 'rgba(59,42,34,0.16)'; ctx.beginPath(); ctx.ellipse(0, 1, kind === 'bird' ? 12 : 30, 5, 0, 0, 7); ctx.fill(); }
  if (kind === 'squirrel') {
    const lift = run ? Math.abs(gal) * 8 : 0;
    ctx.translate(0, -lift);
    // big bushy tail curling up behind
    const sw = Math.sin(t * (run ? 14 : 5)) * 0.12;
    ctx.save(); ctx.translate(-14, -12); ctx.rotate(sw + (run ? 0.5 : 0));
    ctx.fillStyle = '#b5652f'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-30, -6, -34, -44, -12, -54); ctx.bezierCurveTo(6, -62, 14, -44, 2, -38); ctx.bezierCurveTo(-8, -34, -8, -18, 6, -8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,230,200,0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-6, -8); ctx.bezierCurveTo(-24, -14, -24, -40, -10, -48); ctx.stroke();
    ctx.restore(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.4;
    // back leg + body
    ctx.fillStyle = '#a85a2a'; ctx.beginPath(); ctx.ellipse(-8 + gal * 4, -6, 9, 7, 0.3, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c0703a'; ctx.beginPath(); ctx.ellipse(0, -16, 16, 12, run ? -0.15 : -0.5, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f3dcc0'; ctx.beginPath(); ctx.ellipse(8, -14, 6, 8, -0.4, 0, 7); ctx.fill();
    // front paws (holding an acorn when sitting)
    ctx.fillStyle = '#a85a2a'; ctx.beginPath(); ctx.ellipse(12 - gal * 4, run ? -3 : -16, 4, 5, 0, 0, 7); ctx.fill(); ctx.stroke();
    if (!run) { ctx.fillStyle = '#9a6a3f'; ctx.beginPath(); ctx.ellipse(16, -19, 4, 5, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#6e4a2a'; ctx.beginPath(); ctx.ellipse(16, -23, 4.5, 2.4, 0, 0, 7); ctx.fill(); }
    // head
    const hy = run ? -24 : -32, hx = run ? 16 : 10;
    ctx.fillStyle = '#c0703a'; ctx.beginPath(); ctx.ellipse(hx, hy, 10, 9, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx - 6, hy - 6); ctx.lineTo(hx - 5, hy - 15); ctx.lineTo(hx, hy - 8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f3dcc0'; ctx.beginPath(); ctx.ellipse(hx + 5, hy + 3, 5, 4, 0, 0, 7); ctx.fill();
    ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(hx + 3, hy - 2, 2.4, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(hx + 10, hy + 1, 1.8, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(hx + 3.8, hy - 2.8, 0.9, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(239,138,106,0.5)'; ctx.beginPath(); ctx.arc(hx + 2, hy + 4, 2.4, 0, 7); ctx.fill();
  } else if (kind === 'cat') {
    const lift = run ? Math.abs(gal) * 5 : 0;
    ctx.translate(0, -lift);
    const fur = '#6f7378', dark = '#565a5f';
    // tail
    const sw = Math.sin(t * (run ? 10 : 2.4));
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(-22, -22); ctx.quadraticCurveTo(-40, run ? -26 : -30 + sw * 4, run ? -52 : -34 + sw * 8, run ? -30 : -52); ctx.stroke();
    ctx.strokeStyle = fur; ctx.lineWidth = 5.5; ctx.stroke();
    ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.4;
    if (run) {
      // stretched gallop: legs reaching
      ctx.fillStyle = dark; for (const [lx, ph] of [[-16, 0], [14, 1.6]]) { const a = Math.sin(t * 22 + ph) * 0.6; ctx.save(); ctx.translate(lx, -14); ctx.rotate(a); roundRect(ctx, -3.5, 0, 7, 16, 3.5); ctx.fill(); ctx.stroke(); ctx.restore(); }
      ctx.fillStyle = fur; ctx.beginPath(); ctx.ellipse(0, -20, 25, 10, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = fur; for (const [lx, ph] of [[-12, 0.8], [18, 2.4]]) { const a = Math.sin(t * 22 + ph) * 0.6; ctx.save(); ctx.translate(lx, -14); ctx.rotate(a); roundRect(ctx, -3.5, 0, 7, 16, 3.5); ctx.fill(); ctx.stroke(); ctx.restore(); }
    } else {
      // sitting loaf-upright
      ctx.fillStyle = fur; ctx.beginPath(); ctx.moveTo(-22, 0); ctx.quadraticCurveTo(-28, -30, -6, -40); ctx.quadraticCurveTo(14, -42, 16, -22); ctx.lineTo(16, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e9e4dc'; ctx.beginPath(); ctx.ellipse(8, -18, 7, 12, 0, 0, 7); ctx.fill();
      ctx.fillStyle = fur; for (const px of [4, 13]) { ctx.beginPath(); ctx.ellipse(px, -3, 5, 4, 0, 0, 7); ctx.fill(); ctx.stroke(); }
      ctx.strokeStyle = dark; ctx.lineWidth = 2; for (const yy of [-30, -22]) { ctx.beginPath(); ctx.moveTo(-18, yy); ctx.quadraticCurveTo(-12, yy - 3, -8, yy + 2); ctx.stroke(); }
      ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.4;
    }
    // head
    const hx = run ? 26 : 8, hy = run ? -28 : -50;
    ctx.fillStyle = fur; ctx.beginPath(); ctx.moveTo(hx - 12, hy - 6); ctx.lineTo(hx - 10, hy - 22); ctx.lineTo(hx - 2, hy - 12); ctx.lineTo(hx + 6, hy - 13); ctx.lineTo(hx + 12, hy - 22); ctx.lineTo(hx + 13, hy - 5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(hx, hy, 14, 12, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f4a7b9'; ctx.beginPath(); ctx.moveTo(hx - 9, hy - 10); ctx.lineTo(hx - 9, hy - 17); ctx.lineTo(hx - 5, hy - 12); ctx.fill(); ctx.beginPath(); ctx.moveTo(hx + 9, hy - 10); ctx.lineTo(hx + 10, hy - 17); ctx.lineTo(hx + 6, hy - 12); ctx.fill();
    // eyes: half-lidded and unimpressed when sitting, wide when running
    const blink = (t % 3.4) < 0.12;
    ctx.fillStyle = '#d6e85a'; ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1.4;
    for (const ex of [hx - 5, hx + 6]) {
      if (blink) { ctx.beginPath(); ctx.moveTo(ex - 3, hy - 1); ctx.lineTo(ex + 3, hy - 1); ctx.stroke(); continue; }
      ctx.beginPath(); ctx.ellipse(ex, hy - 1, 3.4, run ? 3.4 : 2.4, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.ellipse(ex + 0.6, hy - 1, 1, run ? 2.8 : 2, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#d6e85a';
    }
    ctx.fillStyle = '#f4a7b9'; ctx.beginPath(); ctx.moveTo(hx - 1.5, hy + 4); ctx.lineTo(hx + 2.5, hy + 4); ctx.lineTo(hx + 0.5, hy + 6.5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(hx + 0.5, hy + 6.5); ctx.quadraticCurveTo(hx - 2, hy + 9, hx - 4, hy + 7); ctx.moveTo(hx + 0.5, hy + 6.5); ctx.quadraticCurveTo(hx + 3, hy + 9, hx + 5, hy + 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(59,42,34,0.55)'; ctx.lineWidth = 1; for (const sd of [-1, 1]) for (const dy of [-1, 2]) { ctx.beginPath(); ctx.moveTo(hx + sd * 7, hy + 5); ctx.lineTo(hx + sd * 19, hy + 3 + dy * 1.5); ctx.stroke(); }
  } else if (kind === 'bird') {
    // a round little sparrow; hops when idle, flaps when flying
    const fly = run, hop = fly ? 0 : Math.max(0, Math.sin(t * 9)) * 6;
    ctx.translate(0, -hop);
    if (!fly) { ctx.strokeStyle = '#c07a3a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-2, -4); ctx.lineTo(-3, 0); ctx.moveTo(3, -4); ctx.lineTo(3, 0); ctx.stroke(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.2; }
    ctx.fillStyle = '#9a6a3f'; ctx.beginPath(); ctx.moveTo(-10, -12); ctx.lineTo(-20, -16); ctx.lineTo(-18, -8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#b98a5f'; ctx.beginPath(); ctx.ellipse(0, -12, 11, 9, -0.15, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f3dcc0'; ctx.beginPath(); ctx.ellipse(3, -9, 6, 5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#8a5a35'; ctx.save(); ctx.translate(-3, -13); ctx.rotate(fly ? Math.sin(t * 30) * 0.9 - 0.6 : 0.2); ctx.beginPath(); ctx.ellipse(-3, 0, 8, 4.5, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
    ctx.fillStyle = '#b98a5f'; ctx.beginPath(); ctx.arc(8, -19, 6.5, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f2a33a'; ctx.beginPath(); ctx.moveTo(13, -20); ctx.lineTo(19, -18); ctx.lineTo(13, -16); ctx.closePath(); ctx.fill();
    ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(10, -20, 1.6, 0, 7); ctx.fill();
  }
  ctx.restore();
}

// A short garden wall (cat perch). (x, by) = centre bottom.
export function drawWall(ctx, x, by, w = 150, h = 58) {
  ctx.save(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; ctx.fillStyle = '#d99a7a';
  ctx.fillRect(x - w / 2, by - h, w, h); ctx.strokeRect(x - w / 2, by - h, w, h);
  ctx.strokeStyle = 'rgba(90,61,49,0.35)'; ctx.lineWidth = 1.6;
  for (let r = 0; r < 4; r++) { const yy = by - h + 8 + r * 13; ctx.beginPath(); ctx.moveTo(x - w / 2, yy); ctx.lineTo(x + w / 2, yy); ctx.stroke(); for (let k = (r % 2) * 14; k < w; k += 28) { ctx.beginPath(); ctx.moveTo(x - w / 2 + k, yy); ctx.lineTo(x - w / 2 + k, yy + 13); ctx.stroke(); } }
  ctx.fillStyle = '#c7b6a6'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5; roundRect(ctx, x - w / 2 - 6, by - h - 10, w + 12, 12, 4); ctx.fill(); ctx.stroke();
  ctx.restore();
}
