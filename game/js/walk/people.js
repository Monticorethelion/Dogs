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
