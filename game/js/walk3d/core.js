// Shared helpers for the 3D walk runtime (walk3d/run.js) and its events (walk3d/events3d.js).
// The walk state `w` carries the world, props, camera rig, the dog (d3), you (owner), the leash and the results.
import { THREE, gfx } from '../gfx/gfx.js';
import { game } from '../game.js';
import { PAL } from '../ui.js';
import { clamp, addItem } from '../state.js';
import { ITEMS } from '../data/items.js';
import { audio } from '../audio.js';
import { M_PER_UNIT } from '../walk/town.js';
import { S, ROAD_HW, WALK_U, KERB_U } from './world.js';
import { navPath, lineClear } from './nav.js';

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
// your lane: the loop offset onto the pavement you walk on. "On your lane" is measured to that line only over the
// stretch of the loop you are on now (a little behind to a little ahead), so on an out-and-back loop the pavement you
// will come back along later never counts as where you should be now.
export const LANE_BACK = 8, LANE_AHEAD = 16;
export function lanePts(w) {
  if (w._lane && w._lane.path === w.path) return w._lane.pts;
  const P = w.path.pts, out = [];
  for (let i = 0; i < P.length; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; out.push({ x: P[i].x - dz / l * WALK_U, z: P[i].z + dx / l * WALK_U, s: P[i].s }); }
  w._lane = { path: w.path, pts: out }; return out;
}
export function laneDist(w, x, z, s0 = w.prog - LANE_BACK, s1 = w.prog + LANE_AHEAD, out = null) {
  const L = lanePts(w); let best = 1e9;
  for (let i = 1; i < L.length; i++) {
    const a = L[i - 1], b = L[i]; if (b.s < s0 || a.s > s1) continue;
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1; let t = ((x - a.x) * dx + (z - a.z) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t); if (d < best) { best = d; if (out) out.s = a.s + (b.s - a.s) * t; }
  }
  return best;
}
// cells on your lane (current stretch only), on the pavement (not out on a road crossing)
export function laneGoal(w, ahead = LANE_AHEAD) {
  const s0 = w.prog - LANE_BACK, s1 = w.prog + ahead;
  return (x, z) => laneDist(w, x, z, s0, s1) < 0.9 && w.world.nearestStreet(x, z, {}).d >= KERB_U + 0.15;
}
export function laneHint(w) { const o = {}; laneDist(w, w.opos.x, w.opos.z, w.prog - LANE_BACK, w.prog + LANE_AHEAD, o); const f = w.path.at((o.s ?? w.prog) + 1, {}); return { x: f.x + f.nx * WALK_U, z: f.z + f.nz * WALK_U }; }
// walk a nav path: returns the point to head for now (advancing as you reach them), or null at the end.
// path: {pts:[V], i}; r: how close counts as reached
// A point counts as passed once you're right on it, or once the next one is in plain sight on legal ground (so you
// never cut a kerb corner because you were "near enough" to a point round it).
export function followPath(path, pos, r = 0.55) {
  if (!path) return null;
  const n = path.pts.length;
  while (path.i < n) {
    const p = path.pts[path.i], d = flat(pos, p);
    if (d < Math.min(r, 0.2)) { path.i++; continue; }
    if (d < r && (path.i + 1 >= n || lineClear(pos, path.pts[path.i + 1]))) { path.i++; continue; }
    if (path.i + 1 < n && d < 3 && lineClear(pos, path.pts[path.i + 1])) { path.i++; continue; }
    break;
  }
  return path.i < n ? path.pts[path.i] : null;
}

// you walk somewhere for a moment (a bench seat, home's doorstep): the legal way, over a crossing if it's across the
// road, never a straight line. Call every frame; returns 'going' (and sets w.ownerGoto), 'there', or 'stuck' (no way
// there, or it took more than `timeout` s): the moment should then give up gracefully.
export function walkTo(w, holder, key, to, { r = 0.3, timeout = 25, goalR = 0.6 } = {}) {
  let p = holder[key];
  if (!p || flat(p.to, to) > 0.5) {
    const pts = navPath(w.opos, (x, z) => Math.hypot(x - to.x, z - to.z) < Math.max(goalR, r), { hint: to, maxCells: 20000 });
    p = holder[key] = { to: to.clone(), pts: pts ? pts.map(q => new THREE.Vector3(q.x, 0, q.z)).concat([to.clone()]) : null, i: 0, t0: w.t };
  }
  if (flat(w.opos, to) < r) return 'there';
  if (!p.pts || w.t - p.t0 > timeout) return 'stuck';
  const nxt = followPath(p, w.opos, 0.45) || to;
  w.ownerGoto = nxt;
  return 'going';
}
// can you get there on foot at all (from where you stand)?
export function reachable(w, to, r = 0.6) { return !!navPath(w.opos, (x, z) => Math.hypot(x - to.x, z - to.z) < r, { hint: to }); }
