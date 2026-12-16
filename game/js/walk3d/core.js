// Shared helpers for the 3D walk runtime (walk3d/run.js) and its events (walk3d/events3d.js).
// The walk state `w` carries the world, props, camera rig, the dog (d3), you (owner), the leash and the results.
import { THREE, gfx } from '../gfx/gfx.js';
import { game } from '../game.js';
import { PAL } from '../ui.js';
import { clamp, addItem } from '../state.js';
import { ITEMS } from '../data/items.js';
import { audio } from '../audio.js';
import { M_PER_UNIT } from '../walk/town.js';
import { S, ROAD_HW, WALK_U } from './world.js';

export const DISP = M_PER_UNIT / S;     // displayed metres per world metre (the map's numbers)
// per growth stage: walking pace of you two (m/s), the dog's trot, and how far ahead it likes to be
export const PACE = {
  puppy: { walk: 1.35, trot: 2.6 }, young: { walk: 1.55, trot: 3.1 }, adult: { walk: 1.65, trot: 3.4 }, senior: { walk: 1.2, trot: 2.1 },
};
export const nameOf = (w) => w.dog.name;
export const itemName = (id) => (ITEMS[id] && ITEMS[id].name) || id;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _a = new THREE.Vector3(), _scr = { x: 0, y: 0, behind: false };

export function curNeeds(w) {
  const n = w.dog.needs, r = w.res;
  return { energy: clamp(n.energy + r.energy), fun: clamp(n.fun + r.fun), thirst: clamp(n.thirst + r.thirst), clean: clamp(n.clean + r.clean), bond: clamp(w.dog.bond + r.bond) };
}
// world point at route distance s (m), side offset u (m; + = the pavement we walk on)
export function wp(w, s, u = 0, out = new THREE.Vector3()) {
  const a = w.path.at(s, {}); out.set(a.x + a.nx * u, 0, a.z + a.nz * u); out.y = w.world.groundY(out.x, out.z); return out;
}
export function frameAt(w, s) { return w.path.at(s, {}); }
export const scr = (v) => { const p = gfx.toLogical(v, _scr); return { x: p.x, y: p.y, behind: p.behind }; };
export function dogHead(w, out = new THREE.Vector3()) { return w.d3.anchor('head', out); }
export function dogNose(w, out = new THREE.Vector3()) { return w.d3.anchor('nose', out); }
// where the leash clips on: the collar ring, lifted onto the top of the neck (the contract's collar anchor can sit low on
// the throat of a small puppy, which hides the clip under the chin and makes the lead seem to end at the back)
const _cb = new THREE.Vector3();
export function collarPt(d3, out = new THREE.Vector3()) {
  d3.anchor('collar', out); d3.anchor('back', _cb);
  const top = out.y + (_cb.y - out.y) * 0.75;
  if (top > out.y) out.y = top;
  return out;
}
export const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Floating words, anchored above a world point (default: the dog's head). Queued so they never overprint.
export function floater(w, msg, at = null, color = PAL.ink) {
  const live = w.floats;
  if (live.some(p => p.msg === msg && p.life > 0.6)) return;
  const lastAt = Math.max(w.t - 1, ...live.map(p => p.at));
  const t0 = Math.max(w.t, lastAt + 0.45);
  const wpos = at ? at.clone() : dogHead(w, new THREE.Vector3());
  wpos.y += at ? 0.25 : 0.35;
  live.push({ msg, wpos, life: 2.0, max: 2.0, color, at: t0, delay: t0 - w.t });
}
// 2D hearts / sparkles that pop from a world point
export function hearts(w, n = 3, at = null, kind = 'heart') {
  const p = scr(at || dogHead(w, _a));
  for (let i = 0; i < n; i++) w.parts.push({ kind, x: p.x + (Math.random() - 0.5) * 50, y: p.y - 10, vx: (Math.random() - 0.5) * 50, vy: -80 - Math.random() * 50, life: 1.4, max: 1.4 });
}
export function sparkles(w, at, n = 12) {
  const p = scr(at);
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, sp = 60 + Math.random() * 150; w.parts.push({ kind: 'sparkle', x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80, life: 0.9, max: 1.2, grav: 1 }); }
}
// the dog wants to go somewhere this frame: k 0..1 (pull strength), stop = how close the nose gets
export function attract(w, p, k = 0.6, stop = 0.25) { if (!w.attr || k >= w.attr.k) w.attr = { p, k, stop }; }
// keep you (the owner) standing still this frame
export function holdOwner(w) { w.ownerHold = true; }
export function setAct(w, a, opts) { w.act = a; w.actOpts = opts; }
export function oneShot(w, a) { w.d3.setAction(a, { loop: false }); w.oneShot = a; w.oneShotT = 0; w.curAct = a; }

export function markSpot(id) { const wk = game.state.walk; if (!wk.used.includes(id)) wk.used.push(id); }
export function countFriend(w, e, n = e.npc) {
  if (e.counted) return; e.counted = true;
  const wk = game.state.walk;
  wk.friends[n.id] = (wk.friends[n.id] || 0) + 1;
  if (!w.res.friends.includes(n.dog.name)) w.res.friends.push(n.dog.name);
  w.res.fun += 3; w.res.pp += 1;
  if (e.spotId) markSpot(e.spotId);
}
// An item in the world (a find, a sniffed-up trinket, a tossed treat): it flies from `from` to `to`, lands, glows
// and waits to be tapped. obj.got / obj.lost are set by collectItem / loseItem.
export function popItem(w, e, id, from, to, { n = 1, gift = false, life = 4.5, arc = 1.4 } = {}) {
  const m = w.props.item(id, clamp(0.13 + (w.d3.height || 0.4) * 0.75, 0.2, 0.42)); // sized to the dog: a treat, not a billboard
  m.position.copy(from);
  const obj = { id, n, m, from: from.clone(), to: to.clone(), k: 0, landed: false, born: w.t, life, gift, ev: e, arc, got: false, lost: false };
  w.items.push(obj); e && (e.obj = obj);
  audio.play('pop');
  w.props.fx.burst(from, 10, { color: '#8a6040', speed: 1.4, up: 2.4, size: 0.05 });
  return obj;
}
export function collectItem(w, obj) {
  if (obj.got || obj.lost) return;
  obj.got = true; obj.gotT = 0;
  if (ITEMS[obj.id]) addItem(game.state, obj.id, obj.n);
  for (let i = 0; i < obj.n; i++) w.res.finds.push(obj.id);
  const wk = game.state.walk; wk.found.push({ id: obj.id, at: game.now() }); if (wk.found.length > 60) wk.found.splice(0, wk.found.length - 60);
  w.res.pp += 1; audio.play('sparkle');
  if (obj.ev && obj.ev.spotId) markSpot(obj.ev.spotId);
  w.prompt = null;
  sparkles(w, obj.m.position, 14);
  const p = scr(obj.m.position);
  w.trophies.push({ id: obj.id, n: obj.n, t: 0, x0: p.x, y0: p.y });
  w.props.remove(obj.m);
}
export function loseItem(w, obj) {
  if (obj.got || obj.lost) return;
  obj.lost = true; obj.lostT = 0; w.res.lost++;
  w.prompt = null; audio.play('fail');
  floater(w, `Too slow! The ${itemName(obj.id)} rolled away...`, obj.m.position, PAL.terracotta);
}
export const ease = (k) => k * k * (3 - 2 * k);
// keep a meeting point on the pavement (dogs don't greet in the traffic lane): margin = how far in from the kerb
export function onPave(w, v, margin = 0.7) {
  const pr = w.path.project(v.x, v.z, w.prog - 25, w.prog + 40), a = w.path.at(pr.s, {});
  const u = (v.x - a.x) * a.nx + (v.z - a.z) * a.nz, min = ROAD_HW + margin;
  if (Math.abs(u) < min) { const su = (u < 0 ? -1 : 1) * min; v.x = a.x + a.nx * su; v.z = a.z + a.nz * su; }
  return v;
}

// ---- getting back to the loop (see run.js strayCheck and walk3d/nav.js)
// cells on your own lane of the loop, a little behind to well ahead of where you are
export function laneGoal(w) {
  const s0 = w.prog - 8, s1 = w.prog + 30;
  // (off a corner, the nearest point of the loop is the corner itself: not on the lane)
  return (x, z) => { const pr = w.path.project(x, z, s0, s1); if (pr.d > 7) return false; const f = w.path.at(pr.s, {}), u = (x - f.x) * f.nx + (z - f.z) * f.nz; return Math.abs(u - WALK_U) < 0.9 && Math.abs(pr.d - Math.abs(u)) < 0.3 && !w.world.nearJunction(x, z); };
}
export function laneHint(w) { const pr = w.path.project(w.opos.x, w.opos.z, w.prog - 8, w.prog + 30), f = w.path.at(pr.s + 2, {}); return { x: f.x + f.nx * WALK_U, z: f.z + f.nz * WALK_U }; }
// walk a nav path: returns the point to head for now (advancing as you reach them), or null at the end.
// path: {pts:[V], i}; r: how close counts as reached
export function followPath(path, pos, r = 0.55) {
  if (!path) return null;
  while (path.i < path.pts.length && flat(pos, path.pts[path.i]) < r) path.i++;
  return path.i < path.pts.length ? path.pts[path.i] : null;
}
