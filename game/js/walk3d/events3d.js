// Walk moments in 3D. Each event (from walk/events.js buildTrack, positions converted to route metres e.s):
//   pre (m before e.s at which it starts), prep(w,e) builds its props when it comes into view,
//   start(w,e), update(w,e,dt) -> true when done, hint(w,e) -> 'tap'|'brace'|'lead'|'tug'|'wait'|null,
//   meter(w,e) -> {label, v, col}, onTap(w,e,p) -> consumed, onTug(w,e) -> consumed, tapTargets(w,e) -> [{v:Vector3, r, label}]
import { THREE } from '../gfx/gfx.js';
import { game } from '../game.js';
import { PAL } from '../ui.js';
import { clamp } from '../state.js';
import { ITEMS } from '../data/items.js';
import { audio } from '../audio.js';
import { NEIGHBOURS, neighbourDog } from '../walk/people.js';
import { Npc } from './npc.js';
import { navPath, lineClear as footClear } from './nav.js';
import { laneGoal, laneHint, followPath, walkTo, reachable } from './core.js';
import { BAKER3D, BRAMBLE3D } from './people3d.js';
import { wp, frameAt, floater, hearts, attract, holdOwner, setAct, oneShot, markSpot, countFriend, popItem, collectItem, loseItem, curNeeds, nameOf, dogNose, dogHead, flat, scr, V, onPave } from './core.js';
import { WALK_U, PAVE_HW, ROAD_HW, KERB_U, JUNCTION_R, inParkW, streetDist } from './world.js';
import { edgeKey } from '../walk/town.js';

const SNIFF_FINDS = ['bottle_cap', 'button', 'pretty_rock', 'marble', 'acorn', 'feather'];
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const near = (w, p, r) => flat(dogNose(w, _v), p) < r;
const ownerDist = (w, p) => flat(w.opos, p);
const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
// a spot just in front of the dog's nose on the ground (where tossed things land)
function inFront(w, d = 0.6) { const y = w.dyaw; return V(w.dpos.x + Math.sin(y) * d, 0, w.dpos.z + Math.cos(y) * d); }
// a find waiting to be tapped: how long is left
function itemMeter(w, e) {
  const o = e.obj; if (!o || !o.landed || o.got || o.lost) return null;
  const L = itemLife(w, o), left = Math.max(0, L - (w.t - o.landAt));
  return { label: `Tap it! ${Math.ceil(left)}`, v: left / L, col: '#e2b04a' };
}
// one generous window to tap it, whether or not you've touched the screen (TAP_T); then the dog brings it to you
export const TAP_T = 8;
const itemLife = (w, o) => Math.max(o.life, TAP_T);
function itemTick(w, e) { // shared "item waiting to be tapped" step: true when finished
  const o = e.obj; if (!o) return false;
  setAct(w, 'sit'); w.expr = 'excited'; w.look = o.m.position;
  if (o.got) return true;
  o.effLife = itemLife(w, o); // the countdown ring draws from this
  if (o.landed && w.t - o.landAt > o.effLife) {
    // nobody tapped it: if you'd had your hands off the screen since it popped (the route walking you), the dog picks
    // it up and brings it to you (no tap bonus); only a missed tap while you were playing lets it roll away
    // nobody tapped it in time: the dog picks it up and brings it to you (no tap bonus, never lost)
    collectItem(w, o); w.res.pp -= 1; floater(w, `${nameOf(w)} picked it up for you!`, null, '#3c7a46');
    return true;
  }
  return false;
}
// small clods of earth flicked back from between the front paws (sized to the dog)
function digDirt(w, n) {
  const H = w.d3.height || 0.4, a = w.d3.anchor('pawL', _w).add(w.d3.anchor('pawR', _v)).multiplyScalar(0.5);
  a.y = w.world.groundY(a.x, a.z) + 0.02;
  w.props.fx.burst(a, n, { color: n > 4 ? '#7a5236' : '#8a6040', speed: 0.5 + H * 2, up: 0.8 + H * 3, size: 0.012 + H * 0.06, life: 0.6 });
}
// placement checks: keep benches, stand points and spots out of trees (trunk and the crown overhead), lamp posts and walls
const treeR = (t) => (t.kind === 1 ? 1.35 : 1.75) * t.s;
function clearAt(w, p, extra = 0.6) {
  for (const t of w.world.trees) { const d = Math.hypot(t.x - p.x, t.z - p.z); if (d < treeR(t) + extra) return false; }
  for (const l of w.world.lamps) if (Math.hypot(l.x - p.x, l.z - p.z) < 0.9 + extra * 0.3) return false;
  for (const h of w.world.houses) if (Math.hypot(h.x - p.x, h.z - p.z) < h.rad + 0.3) return false;
  return true;
}
// the nearest clear spot along the loop (route distance s, side offset u): -> { s, p }
function clearAlong(w, s, u, extra, span = 10) {
  for (let i = 0; i <= span * 2; i++) { const ds = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.5, p = wp(w, s + ds, u); if (clearAt(w, p, extra)) return { s: s + ds, p }; }
  return { s, p: wp(w, s, u) };
}
// push a free point (park grass) out from under any tree crown
function clearOfTrees(w, p, extra = 0.7) {
  for (let k = 0; k < 4; k++) for (const t of w.world.trees) {
    const dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz), R = treeR(t) + extra;
    if (d < R) { const q = d > 1e-3 ? R / d : 1; p.x = t.x + (d > 1e-3 ? dx : 1) * q; p.z = t.z + (d > 1e-3 ? dz : 0) * q; }
  }
  p.y = w.world.groundY(p.x, p.z); return p;
}
const pickNeighbour = () => NEIGHBOURS[Math.floor(Math.random() * NEIGHBOURS.length)];

const POOP_T = 8; // s to tap the poop before you scoop it anyway (touched or not)
export const EV = {
  // ---------------------------------------------------------------- a great smell: stop and let them sniff
  sniff: {
    pre: 6,
    prep(w, e) { e.pos = wp(w, e.s, 5.0); e.prop = w.props.scent(); e.prop.position.copy(e.pos); },
    hint: (w, e) => (e.phase === 'pop' ? 'tap' : e.reached ? 'wait' : null),
    start(w, e) { e.meter = 0; e.idle = 0; w.prompt = `${nameOf(w)} smells something! Let them have a good sniff`; audio.play('sniff'); },
    meter: (w, e) => (e.phase === 'pop' ? itemMeter(w, e) : { label: 'Sniffing', v: e.meter, col: '#8cc77a' }),
    update(w, e, dt) {
      if (e.phase === 'pop') return itemTick(w, e);
      attract(w, e.pos, 0.6, 0.15);
      if (!e.reached && near(w, e.pos, 0.45)) { e.reached = true; e.at = e.t; }
      if (e.reached) {
        const d = flat(dogNose(w, _v), e.pos);
        if (d > 1.6) { w.res.fun -= 1; floater(w, `${nameOf(w)} didn't get a proper sniff...`, null, PAL.terracotta); audio.play('whine'); return true; }
        setAct(w, 'sniff'); w.expr = 'curious'; w.look = e.pos;
        const letting = !(w.fingerLead && w.tens > 0.35);
        if (letting) { e.meter = Math.min(1, e.meter + dt / ((w.touchT ?? -99) < w.t - e.t ? 1.7 : 2.4)); w.wag = 1; if (Math.floor(e.t * 1.3) !== Math.floor((e.t - dt) * 1.3)) floater(w, 'sniff sniff', e.pos, PAL.cocoa); }
        if (e.meter >= 1) {
          w.res.fun += 5; w.res.bond += 0.5; w.res.sniffs++; audio.play('success');
          floater(w, 'Best smell ever! +Fun', null, '#3c7a46'); hearts(w, 2);
          w.props.remove(e.prop); e.prop = null;
          if (Math.random() < 0.45) {
            const pool = SNIFF_FINDS.filter(id => ITEMS[id]);
            if (pool.length) { e.phase = 'pop'; oneShot(w, 'jump'); popItem(w, e, pool[Math.floor(Math.random() * pool.length)], e.pos.clone().setY(e.pos.y + 0.1), inFront(w, 0.9)); w.prompt = 'The sniff turned something up! Tap it!'; return false; }
          }
          return true;
        }
      } else if (e.t > 14) return true;
    },
    onTug(w, e) { if (e.phase === 'pop') return false; e.finish = true; floater(w, "Let's go!"); return true; },
    cleanup(w, e) { w.props.remove(e.prop); },
  },
  // ---------------------------------------------------------------- a squirrel or cat: brace!
  pull: {
    pre: 0, hint: (w, e) => (e.res ? null : 'brace'),
    start(w, e) {
      // it pops out on the pavement a few steps ahead, freezes, then bolts for the nearest tree (a cat: over the garden wall)
      const H = w.d3.height || 0.4, sq = e.critter !== 'cat';
      e.cpos = wp(w, w.prog + 2.6 + H * 2, 4.7); e.cpos.y = w.world.groundY(e.cpos.x, e.cpos.z);
      e.c = w.props.critter(e.critter); e.c.position.copy(e.cpos); e.c.rotation.y = yawTo(e.cpos, w.dpos); e.c.scale.setScalar(sq ? 1.35 : 1.15);
      let tree = null, bd = 5.5; // a tree close by, so the squirrel stays in shot with the dog the whole time
      for (const t of w.world.trees) { const d = Math.hypot(t.x - e.cpos.x, t.z - e.cpos.z); if (d < bd && d > 1.2 && t.kind !== 1) { bd = d; tree = t; } }
      if (!tree) { const tp = wp(w, w.prog + 4.5 + H * 2, 6.2); tree = { x: tp.x, z: tp.z, s: 0.8, y: w.world.groundY(tp.x, tp.z) }; e.tm = w.props.tree(0.8); e.tm.position.set(tp.x, tree.y, tp.z); }
      e.tree = tree;
      const tx = e.cpos.x - tree.x, tz = e.cpos.z - tree.z, tl = Math.hypot(tx, tz) || 1, r = 0.2 * tree.s + 0.14;
      e.base = V(tree.x + tx / tl * r, tree.y ?? 0, tree.z + tz / tl * r); e.ang0 = Math.atan2(tx, tz);
      w.prompt = `${sq ? 'A squirrel' : 'A cat'}! Press and drag back to hold the leash`; audio.play('bark'); e.braced = 0; e.tension = 0; e.t0 = w.t;
      w.d3.bark && w.d3.bark(); floater(w, sq ? 'A squirrel!' : 'A cat!', e.cpos, PAL.terracotta);
    },
    meter: (w, e) => ({ label: e.braced > e.tension ? 'Holding steady...' : 'Leash strain!', v: Math.max(e.tension, e.braced / 0.9), col: e.braced > e.tension ? '#8cc77a' : PAL.coral }),
    update(w, e, dt) {
      const ct = e.t, c = e.c, tr = e.tree, top = (tr.y ?? 0) + (tr.kind === 1 ? 0.75 : 0.9) * tr.s; // just under the leaves, where you can see it
      if (ct < 1.1) { c.position.y = e.cpos.y + Math.abs(Math.sin(ct * 9)) * 0.04; c.rotation.y = yawTo(c.position, w.dpos); } // freeze, tail flicking
      else if (!e.atTree) { // dash to the trunk
        const k = Math.min(1, (ct - 1.1) / 0.75); c.position.lerpVectors(e.cpos, e.base, k); c.position.y = w.world.groundY(c.position.x, c.position.z) + Math.abs(Math.sin(ct * 16)) * 0.07;
        c.rotation.set(0, yawTo(e.cpos, e.base), 0); if (k >= 1) { e.atTree = ct; audio.play('rustle'); }
      } else { // spiral up the trunk, then sit on a low branch scolding the dog
        if (e.spin == null) { const ad = Math.atan2(w.dpos.x - tr.x, w.dpos.z - tr.z), m = ((ad - e.ang0) % 6.283 + 6.283) % 6.283; e.spin = m < 1.6 ? m + 6.283 : m; }
        const k = Math.min(1, (ct - e.atTree) / 1.1), a = e.ang0 + k * e.spin, r = 0.2 * tr.s + 0.12; // ends on the dog's side of the trunk
        c.position.set(tr.x + Math.sin(a) * r, e.base.y + 0.1 + k * (top - e.base.y), tr.z + Math.cos(a) * r);
        c.rotation.set(k < 1 ? -Math.PI / 2 : 0, a + Math.PI / 2, 0, 'YXZ');
        if (k >= 1) { c.rotation.set(0, yawTo(c.position, w.dpos), 0); c.position.y = top + Math.abs(Math.sin(ct * 12)) * 0.02; if (!e.chit) { e.chit = 1; floater(w, 'chitter chitter!', c.position, PAL.cocoa); } }
      }
      if (e.res) { if (e.t - e.resAt > 1.6) return true; w.look = c.position; return; }
      const goal = e.atTree ? e.base : c.position;
      attract(w, goal, 1, 0.3); w.expr = 'excited'; w.wag = 1; w.look = c.position; w.pullBoost = 1;
      // hands off since it popped out: you hold the leash steady yourself after a moment (no "Good heel!" bonus, no drag)
      const handsOff = (w.touchT ?? -99) < e.t0 && !w.fingerLead;
      if (handsOff && ct > 1.4) { holdOwner(w); e.tension = Math.max(0, e.tension - dt); e.calm = (e.calm || 0) + dt; if (e.calm > 1.6) { e.res = 'held'; e.resAt = e.t; floater(w, 'Steady... you held the leash', null, PAL.cocoa); w.prompt = null; } return; }
      if (w.brace && w.tens > 0.2) { e.braced += dt; e.tension = Math.max(0, e.tension - dt); }
      else if (w.tens > 0.4) e.tension += dt / (handsOff ? 1e9 : 2.2);
      if (e.braced > 0.9) { e.res = 'heel'; e.resAt = e.t; w.res.bond += 1; w.res.heel++; w.res.pp += 1; audio.play('success'); floater(w, 'Good heel!', null, '#3c7a46'); hearts(w, 2); w.prompt = null; }
      else if (e.tension >= 1) { e.res = 'dragged'; e.resAt = e.t; w.res.bond -= 1; w.res.dragged++; w.shake = 0.6; audio.play('yip'); w.yank = 1.2; floater(w, `Whoa! ${nameOf(w)} is walking YOU!`, null, PAL.terracotta); w.prompt = null; }
      else if (ct > 5.5) { e.res = 'gone'; e.resAt = e.t; floater(w, 'Up the tree it went...', null, PAL.cocoa); w.prompt = null; }
    },
    onTug(w, e) { if (e.res) return false; e.braced += 0.45; e.tension = Math.max(0, e.tension - 0.3); floater(w, 'Easy...', null, PAL.cocoa); return true; },
    cleanup(w, e) { w.props.remove(e.c); w.props.remove(e.tm); },
  },
  // ---------------------------------------------------------------- a dropped sandwich: "Leave it!"
  gross: {
    pre: 6, autoStop: () => false, // the route walks you on past it (unless the dog gets there first)
    prep(w, e) { e.pos = wp(w, e.s + 2, 3.3); e.m = w.props.sandwich(); e.m.position.copy(e.pos); e.m.rotation.y = Math.random() * 6; e.stink = w.props.scent(); e.stink.position.copy(e.pos); },
    hint: (w, e) => (e.phase === 'eat' || e.finish ? null : 'tug'),
    start(w, e) { w.prompt = 'A dropped sandwich! Flick back on the leash: "Leave it!"'; },
    meter: (w, e) => ({ label: e.phase === 'eat' ? 'Chomp...' : 'Leave it!', v: e.phase === 'eat' ? 1 : clamp(1 - (flat(dogNose(w, _v), e.pos) - 0.3) / 3, 0, 1), col: PAL.coral }),
    update(w, e, dt) {
      if (e.phase === 'eat') {
        setAct(w, 'eat'); w.expr = 'happy'; holdOwner(w);
        if (e.t - e.at > 1.3) { w.res.fun += 2; w.res.clean -= 2; w.res.eaten++; floater(w, 'Chomp... tummy rumble!', null, PAL.terracotta); w.props.remove(e.m); w.props.remove(e.stink); e.eaten = true; return true; }
        return;
      }
      attract(w, e.pos, 0.75, 0.12); w.expr = 'excited'; w.look = e.pos;
      if (near(w, e.pos, 0.22)) { e.phase = 'eat'; e.at = e.t; w.prompt = null; audio.play('eat'); return; }
      if (w.prog > e.s + 5 || flat(w.dpos, e.pos) > 4.5 && e.t > 2) { // steered clear of it
        w.res.bond += 1; w.res.pp += 1; audio.play('success'); floater(w, 'Walked right past it. Good dog!', null, '#3c7a46'); hearts(w, 1); return true;
      }
    },
    onTug(w, e) {
      if (e.phase === 'eat') return false;
      e.finish = true; w.res.bond += 1; w.res.pp += 1; audio.play('success'); w.dvel.multiplyScalar(-0.4);
      floater(w, 'Leave it. Good dog!', null, '#3c7a46'); hearts(w, 1); return true;
    },
    cleanup(w, e) { if (!e.eaten) { w.props.remove(e.stink); } },
  },
  // ---------------------------------------------------------------- a puddle: lead around it (or splash!)
  puddle: {
    // walked on through (round it only if you steer)
    pre: 9, autoStop: () => false, hint: (w, e) => (e.hit || e.dodged ? null : 'lead'),
    prep(w, e) { const f = frameAt(w, e.s); e.u = e.lane === 1 ? 4.75 : e.lane === -1 ? 2.6 : 4.5; /* (loop 4: never so near the hedge that the dry side is in it) */ e.pos = wp(w, e.s, e.u); e.m = w.props.puddle(1.25, 0.8); e.m.position.copy(e.pos); e.m.rotation.y = Math.atan2(f.tx, f.tz) + Math.PI / 2; 
      // the line the route walks you round it on (the dog's middle must clear its edge: ~1.05 m from its centre)
      // (loop 4: the dry side is the open side: never past ~4.6 m out, where the hedges and garden walls start)
      e.dryU = e.u + 1.2 <= 4.6 ? e.u + 1.2 : Math.max(KERB_U + 0.15, e.u - 1.6); e.dry = wp(w, e.s, e.dryU); },
    start(w, e) { w.prompt = w.freeRoam ? `Puddle! Lead ${nameOf(w)} around it` : `Puddle! Round it we go, nice and dry`; },
    meter: (w, e) => ({ label: e.hit ? 'Splash!' : e.dodged ? 'Dodged!' : 'Puddle ahead', v: clamp(1 - (e.s - w.prog) / 9, 0, 1), col: '#7ab8e0' }),
    update(w, e, dt) {
      if (!e.hit && !e.dodged) {
        const d = flat(w.dpos, e.pos);
        if (d < 1.05) {
          e.hit = true; w.res.fun += 4; if (!w.autoWalk || w.freeRoam) { w.res.clean -= 14; w.res.splashes++; } /* (loop 4: the auto-walk's own splash is never held against you) */ w.dirt = Math.min(1, w.dirt + 0.35);
          audio.play('splash'); w.prompt = null; oneShot(w, 'jump'); e.shakeAt = e.t + 1.4;
          w.props.fx.burst(w.dpos.clone().setY(w.dpos.y + 0.1), 26, { color: '#8fc8ec', speed: 2.2, up: 3.2, size: 0.07, life: 0.9 });
          floater(w, 'Splish splash! Muddy paws...', null, '#3d7fae');
        } else if (w.prog > e.s + 1.8) {
          e.dodged = true; w.prompt = null; audio.play('success');
          if (e.autoDodge && !w.freeRoam) floater(w, 'Round the puddle. Clean paws!', null, '#3c7a46');
          else { w.res.bond += 0.5; w.res.pp += 1; floater(w, 'Nice steering! Clean paws', null, '#3c7a46'); }
        }
      }
      if (e.shakeAt && e.t > e.shakeAt) { e.shakeAt = 0; oneShot(w, 'shakeoff'); w.props.fx.burst(dogHead(w, _v), 18, { color: '#a7d4ef', speed: 2.4, up: 1.2, size: 0.04, life: 0.6 }); }
      if (w.prog > e.s + 4 && !e.shakeAt) return true;
    },
  },
  // ---------------------------------------------------------------- a "?" spot or a glint: dig it up, tap the find
  find: {
    pre: 5.5,
    prep(w, e) { const c = clearAlong(w, e.s, 4.75, 0.5, 8); e.s = c.s; e.pos = c.p; e.spot = w.props.spot(!e.hiddenSpot, w.d3.height || 0.4); e.spot.position.copy(e.pos); },
    hint: (w, e) => (e.phase === 'dig' ? 'tap' : e.phase === 'wait' && e.obj && e.obj.landed ? 'tap' : null),
    tapTargets: (w, e) => (e.phase === 'dig' ? [{ v: e.pos, r: 90, label: 'Tap to dig!' }] : []),
    start(w, e) { if (e.hiddenSpot) { e.spot.visible = true; floater(w, `${nameOf(w)} found a secret spot!`, null, PAL.terracotta); } audio.play('sparkle'); },
    meter: (w, e) => (e.phase === 'dig' ? { label: 'Digging...', v: e.digs / 3, col: '#c79a6a' } : e.phase === 'wait' ? itemMeter(w, e) : null),
    update(w, e, dt) {
      if (e.spot) w.props.updateSpot(e.spot, w.t);
      if (!e.phase) {
        attract(w, e.pos, 0.65, 0.1); w.expr = 'curious'; w.look = e.pos;
        if (near(w, e.pos, 0.5)) { e.phase = 'dig'; e.at = e.t; e.digs = 0; w.prompt = 'Tap the spot to dig!'; audio.play('sniff'); }
        else if (e.t > 12) return true;
        return;
      }
      if (e.phase === 'dig') {
        holdOwner(w); w.expr = 'excited'; w.wag = 1; w.look = e.pos;
        setAct(w, e.digT > 0 ? 'dig' : 'sniff'); if (e.digT > 0) e.digT -= dt;
        if (e.digT > 0 && Math.random() < dt * 16) digDirt(w, 2);
        if (e.t - e.at > 4 && e.digs < 3) { e.digs += dt * 1.6; e.digT = 0.3; } // nobody taps: the dog digs it up on its own
        if (e.digs >= 3) {
          e.phase = 'wait'; w.props.remove(e.spot); e.spot = null;
          popItem(w, e, e.item, e.pos.clone().setY(e.pos.y + 0.05), inFront(w, 0.8).lerp(w.opos, 0.25));
          w.prompt = 'Treasure! Tap it before it rolls away!'; audio.play('dig');
        }
        return;
      }
      return itemTick(w, e);
    },
    onTap(w, e, p) {
      if (e.phase !== 'dig') return false;
      const s = scr(e.pos), d = scr(w.dpos);
      if (Math.hypot(p.x - s.x, p.y - s.y) > 95 && Math.hypot(p.x - d.x, p.y - d.y) > 80) return false;
      e.digs = Math.min(3, e.digs + 1); e.digT = 0.55; audio.play('dig');
      digDirt(w, 8);
      return true;
    },
    cleanup(w, e) { w.props.remove(e.spot); },
  },
  // ---------------------------------------------------------------- the baker / Bramble at their door: catch the treat
  gift: {
    choiceT: 8, // the market's follow-up offer
    pre: 0, hint: (w, e) => (e.obj && !e.obj.got && e.obj.landed && !e.obj.eaten ? 'tap' : null),
    prep(w, e) {
      const pl = w.world.places[e.place3]; let door = pl.door.clone(), yaw = pl.ry;
      // the door should be right by the loop; if this route only grazes the street, they step out to the kerb instead
      const near = wp(w, e.s + 4, WALK_U);
      if (flat(door, near) > 10) { door = wp(w, e.s + 4, PAVE_HW - 0.4); const f = frameAt(w, e.s + 4); yaw = Math.atan2(-f.nx, -f.nz); }
      e.npc = new Npc(w, e.who === 'baker' ? BAKER3D : BRAMBLE3D, { at: door, yaw });
      e.home = door.clone(); w.npcs.push(e.npc);
      e.npc.faceTo = w.dpos;
    },
    start(w, e) { e.phase = 'wave'; audio.play('bark'); w.prompt = null; const d = flat(e.npc.pos, w.dpos) || 1; e.npc.goto(onPave(w, w.dpos.clone().lerp(e.npc.pos, Math.min(1, 1.6 / d))), 1.9); },
    meter: (w, e) => (e.obj && !e.obj.got && !e.obj.eaten && e.obj.landed ? { label: `Catch! ${Math.max(0, Math.ceil((e.obj.effLife || e.obj.life) - (w.t - e.obj.landAt)))}`, v: 1 - (w.t - e.obj.landAt) / (e.obj.effLife || e.obj.life), col: PAL.butter } : null),
    bubble: (w, e) => (e.phase === 'ask' ? null : e.phase === 'wave' || e.t < 2.4 ? { at: e.npc.p.head(_w), msg: e.t < 1.0 ? `${nameOf(w)}! Here you go!` : e.text } : null),
    update(w, e, dt) {
      holdOwner(w); setAct(w, 'sit'); w.expr = 'excited'; w.wag = 1;
      const per = e.npc.p; per.wave = e.phase === 'wave' || e.phase === 'ask' ? 1 : 0;
      if (e.phase === 'wave') {
        w.look = per.head(_w);
        if (e.t > 1.6 && (flat(e.npc.pos, w.dpos) < 2.4 || e.t > 3.2)) {
          e.phase = 'toss'; audio.play('coin');
          popItem(w, e, e.item, per.handR(V()), inFront(w, 0.7), { n: e.n || 1, gift: true, life: 3.2, arc: 1.6 });
          w.prompt = 'Catch it! Tap the treat before the dog does!';
        }
        return;
      }
      if (e.phase === 'toss') {
        const o = e.obj; w.look = o.m.position;
        if (o.got) { e.gotAt = e.gotAt ?? e.t; if (e.t - e.gotAt > 0.7) { if (e.market) { e.phase = 'ask'; w.prompt = null; return; } return true; } return; }
        o.effLife = itemLife(w, o);
        if (o.landed && w.t - o.landAt > o.effLife && !o.eaten) {
          // nobody tapped it in time: you catch it yourself (a treat for later), just no tap bonus
          collectItem(w, o); w.res.pp -= 1; floater(w, 'You caught it!', null, '#3c7a46'); w.prompt = null; e.gotAt = e.t;
        }
        return;
      }
      if (e.phase === 'ask') { w.look = per.head(_w); }
    },
    cleanup(w, e) { if (e.npc) { e.npc.goto(e.home || w.world.places[e.place3].door, 0.8); e.npc.faceTo = null; e.npc.leaving = true; } },
  },
  // ---------------------------------------------------------------- nature calls: scoop it!
  poop: {
    pre: 0,
    // you wait for it, and a while for a scoop; nobody scoops it and the walk goes on (and it's left behind)
    autoStop: (w, e) => e.phase !== 'after' || (!e.got && e.t - e.at < POOP_T), hint: (w, e) => (e.poop && !e.got && !e.miss && e.phase === 'after' ? 'tap' : null),
    tapTargets: (w, e) => (e.poop && !e.got && e.phase === 'after' ? [{ v: e.poop.position, r: 80 }] : []),
    start(w, e) { audio.play('whine'); e.phase = 'circle'; w.prompt = null; floater(w, `${nameOf(w)} needs to go...`, null, PAL.cocoa); e.spot = onPave(w, w.dpos.clone(), 0.9); e.spot.y = 0; },
    meter: (w, e) => (e.poop && !e.got && e.phase === 'after' ? { label: `Scoop it! ${Math.max(0, Math.ceil(POOP_T - (e.t - e.at)))}`, v: clamp(1 - (e.t - e.at) / POOP_T, 0, 1), col: '#9cc5a1' } : null),
    update(w, e, dt) {
      if (e.phase === 'circle' && e.spot && flat(w.dpos, e.spot) > 0.12 && e.t < 3) { holdOwner(w); w.dogPin = e.spot; w.dogPinSpeed = 1.2; setAct(w, 'sniff'); w.expr = 'curious'; e.t0c = e.t; return; } // off the road to a quiet bit of pavement
      if (e.phase === 'circle') { w.dogPin = null; holdOwner(w); w.spin = 3.2; setAct(w, 'sniff'); w.expr = 'curious'; if (e.t - (e.t0c || 0) > 1.3) { e.phase = 'squat'; e.at = e.t; w.spin = 0; } return; }
      if (e.phase === 'squat') {
        holdOwner(w); setAct(w, 'sit'); w.expr = 'neutral'; w.wag = 0.1; w.squat = 1;
        if (e.t - e.at > 1.3 && !e.poop) {
          const tail = w.d3.anchor('tail', V()), bx = -Math.sin(w.dyaw), bz = -Math.cos(w.dyaw), H = w.d3.height || 0.4;
          e.poop = w.props.poop(); e.poop.position.set(tail.x + bx * (H * 0.7 + 0.05), 0, tail.z + bz * (H * 0.7 + 0.05)); e.poop.position.y = w.world.groundY(e.poop.position.x, e.poop.position.z) + 0.02; e.poop.scale.setScalar(0.4 + H * 1.4);
          audio.play('pop');
        }
        if (e.poop && e.t - e.at > 2.1) {
          e.phase = 'after'; e.at = e.t; e.afterAt = w.t; w.squat = 0; w.prompt = 'Tap the poop to scoop it up!'; floater(w, 'Phew!', null, PAL.cocoa); oneShot(w, 'scratch');
          const L = 0.5 + (w.d3.length || 0.5) * 0.9; e.step = V(w.dpos.x + Math.sin(w.dyaw) * L, 0, w.dpos.z + Math.cos(w.dyaw) * L); onPave(w, e.step, 0.5);
        }
        return;
      }
      if (e.phase === 'bag') { // the bag flies up into your hand
        const k = Math.min(1, (e.t - e.at) / 0.5); e.bag.position.lerpVectors(e.from, w.owner.handR(_w), k); if (k >= 1) { w.props.remove(e.bag); return true; } return;
      }
      w.expr = 'happy'; w.wag = 1; if (e.t - e.at < 2) w.look = e.poop.position;
      if (e.step && !e.got) { w.dogPin = e.step; w.dogPinSpeed = 0.9; if (flat(w.dpos, e.step) < 0.12) { w.dogPin = null; e.step = null; } } // a proud step away from it
      // nobody tapped it: with your hands off, you scoop it yourself (good citizen, just no tap bonus)
      // nobody tapped it in time, or the walk carried you on: you scoop it yourself (good citizen, just no tap bonus)
      const carried = ownerDist(w, e.poop.position) > 6 && !w.freeRoam;
      if (!e.got && (e.t - e.at > POOP_T || carried)) {
        e.got = true; w.res.scooped++; w.res.pp += 1; w.prompt = null; audio.play('rustle');
        floater(w, 'Scooped!', e.poop.position, '#3c7a46');
        e.phase = 'bag'; e.at = e.t; e.from = e.poop.position.clone(); w.props.remove(e.poop); e.bag = w.props.bag(); e.bag.position.copy(e.from);
        return;
      }
      if (ownerDist(w, e.poop.position) > 9 && w.freeRoam) { // only if you yourself walked off and left it
        e.miss = true; w.res.missed++; w.res.pp -= 2; w.prompt = null;
        floater(w, 'Oh no, you left the poop behind!', e.poop.position, PAL.terracotta); audio.play('fail'); return true;
      }
    },
    onTap(w, e, p) {
      if (e.phase !== 'after' || !e.poop) return false;
      const s = scr(e.poop.position); if (Math.hypot(p.x - s.x, p.y - s.y) > 85) return false;
      e.got = true; w.res.scooped++; w.res.pp += 3; w.prompt = null; audio.play('rustle');
      floater(w, 'Good citizen! +3', e.poop.position, '#3c7a46');
      e.phase = 'bag'; e.at = e.t; e.from = e.poop.position.clone(); w.props.remove(e.poop); e.bag = w.props.bag(); e.bag.position.copy(e.from);
      return true;
    },
    cleanup(w, e) { if (e.miss) setTimeout(() => {}, 0); },
  },
  // ---------------------------------------------------------------- a neighbour and their dog: sniff hello, chat, play
  friend: {
    pre: 10,
    prep(w, e) {
      const at = wp(w, e.s + 5, 3.4), f = frameAt(w, e.s + 5);
      e.k = new Npc(w, e.npc, { dog: neighbourDog(e.npc, game.now()), at, yaw: Math.atan2(-f.tx, -f.tz) }); w.npcs.push(e.k);
      e.known = (game.state.walk.friends[e.npc.id] || 0) > 0;
    },
    start(w, e) { e.phase = 'approach'; e.t0 = w.t; },
    choiceT: 9,
    hint: (w, e) => (e.phase === 'chat' && !e.petted ? null : null),
    bubble: (w, e) => (e.phase === 'chat' ? { at: e.k.p.head(_w), msg: `${e.npc.name}: "${e.known ? e.npc.lines[1] : e.npc.lines[0]}"` } : e.phase === 'sniff' && e.t - e.at > 0.6 ? { at: e.k.p.head(_w), msg: `Aww, ${e.k.d3 ? e.npc.dog.name : ''} says hello!`, small: true } : null),
    update(w, e, dt) {
      const k = e.k, nd = k.dpos;
      if (e.phase === 'approach') {
        const gap = flat(w.dpos, nd), meet = (w.d3.length || 0.5) * 0.55 + (k.d3.length || 0.5) * 0.55 + 0.1;
        if (gap > meet + 0.2) { const ho = (w.touchT ?? -99) < e.t0; k.goto(w.dpos.clone().lerp(k.pos, 0.55), ho ? 1.9 : 1.5); k.dogGoto(w.dpos, ho ? 2.6 : 2.2); } else { k.goto(null); }
        if (gap < 7) { attract(w, nd, 0.5, 0.1); w.look = nd; w.expr = 'excited'; w.wag = 1; k.d3.setWag(1); }
        if (gap < meet + 0.25) { e.phase = 'sniff'; e.at = e.t; audio.play('yip'); k.goto(null); e.mid = w.dpos.clone().lerp(nd, 0.5); e.r = Math.max(0.3, flat(w.dpos, nd) / 2); onPave(w, e.mid, 0.6 + e.r); e.a0 = Math.atan2(w.dpos.x - e.mid.x, w.dpos.z - e.mid.z); e.r = Math.max(0.3, flat(w.dpos, nd) / 2); }
        else if (e.t > 30) return true;
        return;
      }
      holdOwner(w);
      k.faceTo = w.opos;
      if (e.phase === 'sniff') {
        // nose to nose, then a slow half-circle round each other to sniff tails
        const st = e.t - e.at, a = e.a0 + (st > 1 ? Math.min(Math.PI * 0.9, (st - 1) * 1.6) : 0);
        w.dogPin = V(e.mid.x + Math.sin(a) * e.r, 0, e.mid.z + Math.cos(a) * e.r);
        k.dogGoto(V(e.mid.x - Math.sin(a) * e.r, 0, e.mid.z - Math.cos(a) * e.r), 1.2);
        w.look = k.d3.anchor(st > 1 ? 'tail' : 'nose', _w); setAct(w, st > 1 ? 'stand' : 'sniff'); k.setAct(st > 1 ? 'stand' : 'sniff'); k.dFace = w.dpos;
        w.expr = 'curious'; w.wag = 1;
        if (st > ((w.touchT ?? -99) < e.t0 ? 2.0 : 2.6)) { e.phase = 'chat'; e.at = e.t; hearts(w, 3); audio.play('bark'); k.dogGoto(null); k.dFace = null; w.dogPin = null; k.setAct('sit'); }
        return;
      }
      if (e.phase === 'chat') {
        // the neighbour crouches to give your dog a scratch behind the ears
        const ct = e.t - e.at; w.expr = 'blissful'; w.wag = 1; w.look = k.p.head(_w); setAct(w, 'sit');
        k.goto(w.dpos.clone().lerp(k.pos, 0.7).lerp(w.dpos, ct < 0.8 ? 0 : 0), 0.9);
        if (ct > 0.8) { k.p.pose = 'crouch'; k.p.pet = Math.min(1, (ct - 0.8) * 2); k.p.petTarget = dogHead(w, V()); if (!e.petted && ct > 1.3) { e.petted = true; hearts(w, 3); audio.play('heart'); w.res.bond += 0.5; } w.petHit = { point: dogHead(w, V()), region: 'head' }; }
        if (ct > 20 + (e.late || 0)) e.phase = 'bye'; // (the choice clock usually says bye first)
        return;
      }
      k.p.pose = 'stand'; k.p.pet = 0;
      if (e.phase === 'play') {
        // zoomies round each other (the leashes stretch for it)
        const pt = e.t - e.at, a = e.a0 + pt * 3.2, R = 0.9 + Math.sin(pt * 2) * 0.25;
        w.dogPin = V(e.mid.x + Math.sin(a) * R, 0, e.mid.z + Math.cos(a) * R); w.dogPinSpeed = 3.4;
        k.leashMax = 2.6; w.leashSlack = 1.2; k.dogGoto(V(e.mid.x - Math.sin(a) * R, 0, e.mid.z - Math.cos(a) * R), 3.4); k.setAct('stand');
        setAct(w, 'stand'); w.expr = 'excited'; w.wag = 1; w.look = k.dpos;
        if (Math.random() < dt * 3) hearts(w, 1);
        if (pt > 4.2) { w.dogPin = null; w.dogPinSpeed = 0; w.leashSlack = 0; k.leashMax = null; w.res.fun += 10; w.res.bond += 2; w.res.pp += 2; e.phase = 'bye'; floater(w, 'Best friends!', null, PAL.terracotta); }
        return;
      }
      if (e.phase === 'bye') {
        countFriend(w, e); k.setAct('stand'); k.dogGoto(null); k.p.wave = 1; e.byeAt = e.t;
        const f = frameAt(w, Math.max(0, e.s - 30)); k.goto(V(f.x + f.nx * 4.6, 0, f.z + f.nz * 4.6), 1.1); k.faceTo = null;
        return true;
      }
    },
    cleanup(w, e) { if (e.k) { e.k.leaving = true; setTimeout(() => { if (e.k) e.k.p && (e.k.p.wave = 0); }, 1500); } },
  },
  // ---------------------------------------------------------------- Clover Park: off-leash zoomies with other dogs
  park: {
    maxT: 150,
    pre: 0,
    hint: (w, e) => (e.phase === 'free' && !e.chase && (e.fetches || 0) < 1 && e.ball && e.ball.state === 'hand' && w.t - (e.lastTap || -9) > 2.5 ? 'throw' : null),
    // name tags ride just above each pal's own head (and only for pals in view), so a name always sits on its dog
    tapTargets: (w, e) => (e.phase === 'free' && e.pals && !e.chase && e.t - e.at > 2 ? e.pals.filter(p => p.flee <= 0 && flat(p.n.dpos, w.dpos) < 12).map(p => ({ v: p.n.d3.anchor('head', V()).add(V(0, 0.12, 0)), r: 70, label: `Chase ${p.dog.name}!`, short: p.dog.name, onlyOn: true })) : []),
    start(w, e) {
      e.phase = 'ask'; audio.play('bark');
      // the field: walk in from the loop's closest point toward the park centre, a few metres past the park edge
      const P = w.world.park, pr = w.path.project(P.x, P.z, e.s - 40, e.s + 40), c = wp(w, pr.s, 0);
      const L = Math.hypot(P.x - c.x, P.z - c.z) || 1, dx = (P.x - c.x) / L, dz = (P.z - c.z) / L;
      let d = 0; const grass = (q) => inParkW(c.x + dx * q, c.z + dz * q) && w.world.nearestStreet(c.x + dx * q, c.z + dz * q).d > PAVE_HW + 3;
      while (d < L && !grass(d)) d += 0.5;
      d = Math.min(L, d + 5);
      e.field = V(c.x + dx * d, 0, c.z + dz * d);
      if (!grass(d)) { // a street cuts through: search the park for the biggest open patch near the loop
        let best = null, bs = -1;
        for (let i = 0; i < 60; i++) { const a = i * 2.39996, r = Math.sqrt(i / 60) * 22, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r; if (!inParkW(x, z)) continue; const sd = w.world.nearestStreet(x, z).d; const sc = Math.min(sd, 14) - Math.hypot(x - c.x, z - c.z) * 0.15; if (sd > PAVE_HW + 3 && sc > bs) { bs = sc; best = V(x, 0, z); } }
        if (best) e.field.copy(best);
      } e.field.y = w.world.groundY(e.field.x, e.field.z);
      // the gate: the first stretch of real park grass between the loop and the field
      const gx = e.field.x - c.x, gz = e.field.z - c.z, gl = Math.hypot(gx, gz) || 1;
      let q = 0; while (q < gl && !(inParkW(c.x + gx / gl * q, c.z + gz / gl * q) && w.world.nearestStreet(c.x + gx / gl * q, c.z + gz / gl * q).d > PAVE_HW + 1.6)) q += 0.5;
      q = Math.min(gl - 2, q + 1.5);
      e.gate = V(c.x + gx / gl * q, 0, c.z + gz / gl * q);
      // ...or a closer patch of park grass right by where you stand (no road to cross)
      let bestG = null, bg = 1e9;
      for (let i = 0; i < 90; i++) {
        const a = i * 2.39996, r = 3 + Math.sqrt(i / 90) * 16, x = w.opos.x + Math.cos(a) * r, z = w.opos.z + Math.sin(a) * r;
        if (!inParkW(x, z) || w.world.nearestStreet(x, z).d < PAVE_HW + 2) continue;
        let road = false; for (let k = 1; k < 8; k++) { const t = k / 8, px = w.opos.x + (x - w.opos.x) * t, pz = w.opos.z + (z - w.opos.z) * t; if (w.world.nearestStreet(px, pz).d < 3.0) { road = true; break; } }
        const sc = r + (road ? 12 : 0); if (sc < bg) { bg = sc; bestG = V(x, 0, z); }
      }
      if (bestG && bg < flat(w.opos, e.gate)) { e.gate.copy(bestG); const L2 = Math.hypot(e.gate.x - w.opos.x, e.gate.z - w.opos.z) || 1; e.field.set(e.gate.x + (e.gate.x - w.opos.x) / L2 * 7, 0, e.gate.z + (e.gate.z - w.opos.z) / L2 * 7); if (!inParkW(e.field.x, e.field.z)) e.field.lerp(V(P.x, 0, P.z), 0.4); }
      e.gate.y = w.world.groundY(e.gate.x, e.gate.z);
      clearOfTrees(w, e.gate, 0.8); // you wait in the open, never inside a tree's crown
      // the field centre sits a little further in, so the play happens on the grass in front of you
      if (flat(e.field, e.gate) < 6) e.field.copy(e.gate).add(V(gx / gl * 6, 0, gz / gl * 6));
      // play on the open lawn beside the fountain, not around it
      const fo = w.world.places.fountain;
      if (fo && Math.hypot(e.field.x - fo.x, e.field.z - fo.z) < 7.5) { let dx = e.field.x - fo.x, dz = e.field.z - fo.z; if (Math.hypot(dx, dz) < 0.5) { dx = e.gate.x - fo.x; dz = e.gate.z - fo.z; } const l = Math.hypot(dx, dz) || 1; e.field.set(fo.x + dx / l * 7.5, 0, fo.z + dz / l * 7.5); }
      e.field.y = w.world.groundY(e.field.x, e.field.z);
    },
    meter: (w, e) => (e.phase === 'free' ? { label: `Fetches ${e.fetches || 0} · Tags ${e.tags || 0}`, v: Math.max(0, 1 - (e.t - e.at) / PARK_T), col: '#8cc77a' } : null),
    bubble: (w, e) => (e.phase === 'ask' ? { at: dogHead(w, _w), msg: `${e.place}! The off-leash field is open and other dogs are playing. Let ${nameOf(w)} run free?` } : null),
    update(w, e, dt) {
      if (e.phase === 'ask') { holdOwner(w); setAct(w, 'sit'); w.expr = 'excited'; w.wag = 1; w.look = w.owner.head(_w); return; }
      if (e.phase === 'enter') {
        // through the gate together, onto the grass; the clip comes off once you're both on the field
        // the legal way in: over a zebra crossing if the park is across the road, never straight over it
        if (!e.inPath) e.inPath = { pts: (navPath(w.opos, (x, z) => Math.hypot(x - e.gate.x, z - e.gate.z) < 0.7, { hint: e.gate }) || [e.gate]).map(p => V(p.x, 0, p.z)), i: 0 };
        const nxt = followPath(e.inPath, w.opos, 0.5), inPark = inParkW(w.opos.x, w.opos.z);
        holdOwner(w); w.ownerGoto = nxt || e.gate; w.hurry = Math.max(w.hurry, 0.05); w.expr = 'excited'; w.wag = 1; w.look = e.field;
        // the dog trots just ahead along the way in, and bounds for the field once you're on the grass
        attract(w, inPark || !nxt ? e.field : e.inPath.pts[Math.min(e.inPath.i + 1, e.inPath.pts.length - 1)], 0.9, inPark ? 1.0 : 0.3);
        const onRoad = w.world.nearestStreet(w.opos.x, w.opos.z, {}).d < w.world.KERB_U;
        if (!onRoad && (flat(w.opos, e.gate) < 0.7 || (!nxt && e.t - e.at > 2) || e.t - e.at > 30)) {
          e.phase = 'free'; e.at = e.t; w.offLeash = true; oneShot(w, 'jump'); audio.play('bark'); w.d3.bark && w.d3.bark();
          w.prompt = 'Tap the grass to throw the ball! Tap a dog to play chase'; floater(w, 'Free!', null, '#3c7a46');
          w.ownerSit = { at: w.opos.clone(), yaw: Math.atan2(e.field.x - w.opos.x, e.field.z - w.opos.z), stand: true };
          if (!e.pals) spawnPals(w, e);
          e.ball = { m: w.props.ball(w.d3.height || 0.4), state: 'hand', p: V(), v: V() }; e.fetches = 0;
        }
        return;
      }
      if (e.phase === 'free') {
        holdOwner(w); w.offLeash = true;
        if (!e.pals) spawnPals(w, e);
        if (!e.ball) { e.ball = { m: w.props.ball(w.d3.height || 0.4), state: 'hand', p: V(), v: V() }; e.fetches = 0; }
        updatePals(w, e, dt);
        const b = e.ball; ballTick(w, e, b, dt);
        let tgt = null, sp = w.pace.trot * 1.1;
        if (b.state === 'flying' || b.state === 'ground') { tgt = b.m.position; sp = w.pace.trot * 1.4; w.look = b.m.position; e.chase = null; // fetch!
          if (b.state === 'ground' && flat(dogNose(w, _v), b.m.position) < 0.16 + (w.d3.height || 0.4) * 0.3) { b.state = 'mouth'; b.s0 = b.m.scale.x; w.d3.holdItem(b.m, { kind: 'ball' }); audio.play('pop'); oneShot(w, 'jump'); hearts(w, 1); }
        } else if (b.state === 'mouth') { // bring it back, tail going
          tgt = V(w.opos.x + Math.sin(w.oyaw) * 0.55, 0, w.opos.z + Math.cos(w.oyaw) * 0.55); sp = w.pace.trot * 1.05; w.look = w.owner.head(_w);
          if (flat(w.dpos, tgt) < 0.25) {
            w.d3.holdItem(null); b.state = 'hand'; b.m.scale.setScalar(b.s0 || 1); b.m.rotation.set(0, 0, 0); w.world.scene.add(b.m); e.fetches++; w.res.fun += 3; w.res.bond += 0.6; w.res.pp += 1; w.res.fetches = (w.res.fetches || 0) + 1;
            hearts(w, 3); audio.play('success'); floater(w, e.fetches === 1 ? 'Good fetch!' : `Fetch x${e.fetches}!`, null, '#3c7a46'); e.target = null; e.sitT = 1.2;
          }
        } else if (e.chase) { tgt = e.chase.n.dpos; sp = w.pace.trot * 1.35; }
        else if (e.sitT > 0) { e.sitT -= dt; setAct(w, 'sit'); w.look = w.owner.head(_w); w.dogFace = w.opos; } // sits for the next throw
        else { tgt = e.target; if (!tgt || flat(w.dpos, tgt) < 0.4) { e.target = tgt = e.zoom ? openSpot(w, e) : nearOwner(w, e); e.zoom = Math.random() < 0.5; if (Math.random() < 0.3) oneShot(w, 'jump'); } }
        w.dogPin = tgt; w.dogPinSpeed = sp;
        if (tgt) { setAct(w, 'stand'); w.dogFace = null; }
        w.expr = 'excited'; w.wag = 1; if (!w.look && e.chase) w.look = e.chase.n.dpos;
        if (e.chase && flat(w.dpos, e.chase.n.dpos) < 0.7) tagPal(w, e, e.chase);
        w.res.fun += 1.2 * dt; w.res.energy -= 0.35 * dt; w.res.thirst -= 0.3 * dt;
        if (w.dspeed > 1.5 && Math.random() < dt * 3) w.props.fx.burst(w.dpos, 1, { color: '#b9d98a', speed: 0.3, up: 0.3, size: 0.015 + (w.d3.height || 0.4) * 0.05, life: 0.35, grav: 0, grow: 0.5 });
        if ((e.done2 || e.t - e.at > PARK_T) && b.state !== 'mouth' && b.state !== 'flying') { e.phase = 'return'; w.prompt = null; e.chase = null; audio.play('whistle'); for (const p of e.pals) p.leaving = true; if (b.state === 'ground') b.state = 'hand'; }
        return;
      }
      if (e.phase === 'return') {
        holdOwner(w); updatePals(w, e, dt); if (e.ball) ballTick(w, e, e.ball, dt);
        w.dogPin = w.opos.clone().add(V(Math.sin(w.oyaw) * 0.9, 0, Math.cos(w.oyaw) * 0.9)); w.dogPinSpeed = w.pace.trot;
        if (flat(w.dpos, w.dogPin) < 0.3) {
          w.dogPin = null; w.offLeash = false; w.ownerSit = null; w.res.bond += 2; w.res.pp += 2 + (e.tags || 0); hearts(w, 3);
          floater(w, e.tags ? `Zoomies complete! ${e.tags} tag${e.tags === 1 ? '' : 's'}!` : 'Zoomies complete!', null, '#3c7a46');
          e.phase = 'leave'; e.at = e.t; e.back = wp(w, w.path.project(w.opos.x, w.opos.z, e.s - 30, e.s + 30).s + 2, WALK_U); return;
        }
      }
      if (e.phase === 'leave') { // clip back on and out through the gate to your own pavement, the legal way
        holdOwner(w); w.wag = 1; w.expr = 'happy';
        if (!e.outPath) { const pts = navPath(w.opos, laneGoal(w), { hint: laneHint(w) }); e.outPath = pts ? { pts: pts.map(p => V(p.x, 0, p.z)), i: 0 } : null; }
        const nxt = followPath(e.outPath, w.opos, 0.55);
        if (nxt) w.ownerGoto = nxt;
        if (!nxt || e.t - e.at > 40) { if (nxt || !e.outPath) w.rejoinNow = true; return true; } // (the walk-back takes it from here)
      }
    },
    onTap(w, e, p) {
      if (e.phase !== 'free') return false;
      e.lastTap = w.t;
      let best = null, bd = 80;
      for (const pal of e.pals || []) { const s = scr(pal.n.dpos); const d = Math.hypot(p.x - s.x, p.y - s.y - 15); if (d < bd) { bd = d; best = pal; } }
      const b = e.ball;
      if (best && !(b && b.state === 'mouth')) { e.chase = best; e.sitT = 0; audio.play('bark'); floater(w, `Chase ${best.dog.name}!`, null, PAL.terracotta); return true; }
      const g = w.groundAt(p); if (!g) return false;
      // keep it on the park grass, a good throw from you
      const ox = g.x - w.opos.x, oz = g.z - w.opos.z, od = Math.hypot(ox, oz) || 1, L = clamp(od, 3, 13); g.set(w.opos.x + ox / od * L, 0, w.opos.z + oz / od * L);
      for (let i = 0; i < 12 && (!inParkW(g.x, g.z) || w.world.nearestStreet(g.x, g.z).d < PAVE_HW + 1.2); i++) g.lerp(e.field, 0.25);
      g.y = w.world.groundY(g.x, g.z);
      if (b && b.state === 'hand') { throwBall(w, e, b, g); return true; }
      e.chase = null; e.target = g; e.sitT = 0; audio.play('whistle'); w.ring = { at: g.clone(), t: 0 };
      return true;
    },
    cleanup(w, e) { for (const p of e.pals || []) { p.n.dispose(); } e.pals = null; if (e.ball) { w.d3.holdItem(null); w.props.remove(e.ball.m); e.ball = null; } },
  },
  // ---------------------------------------------------------------- a bench with a view: sit together a while
  bench: {
    pre: 0, hint: (w, e) => (e.phase === 'rest' && (e.pets || 0) < 2 && e.t - e.at > 1.2 ? 'tap' : null),
    prep(w, e) {
      // a stretch of pavement with open sky over it: no tree through the bench, nobody sitting inside a crown
      if (!e.placed) { e.placed = true; e.s = clearAlong(w, e.s, 4.85, 1.0, 16).s; }
      const f = frameAt(w, e.s); e.pos = wp(w, e.s, 4.85); e.m = w.props.bench(); e.m.position.copy(e.pos); e.m.rotation.y = Math.atan2(-f.nx, -f.nz); e.seat = wp(w, e.s, 4.8); e.feet = wp(w, e.s, 4.0).add(V(f.tx * 0.35, 0, f.tz * 0.35)); },
    start(w, e) { e.phase = 'ask'; },
    tapTargets: (w, e) => (e.phase === 'rest' ? [{ v: dogHead(w, _w), r: 90, label: `Cuddle ${nameOf(w)}` }] : []),
    meter: (w, e) => (e.phase === 'rest' ? { label: `Resting · ${e.pets || 0} cuddle${e.pets === 1 ? '' : 's'}`, v: (e.t - e.at) / 7, col: PAL.lilac } : null),
    bubble: (w, e) => (e.phase === 'ask' ? { at: e.pos.clone().setY(e.pos.y + 1.0), msg: `A bench at ${e.place}. Sit and rest a moment together?` } : null),
    update(w, e, dt) {
      if (e.phase === 'ask') {
        w.look = e.pos;
        if (e.canReach == null) e.canReach = reachable(w, e.seat); // never offer a seat you can't get to
        if (!e.canReach) return true;
        return;
      }
      if (e.phase === 'rest') {
        holdOwner(w);
        // walk to the bench (over a crossing if you've wandered across the road), then sit; the dog settles at your feet
        if (!e.seated) {
          const st = walkTo(w, e, 'toSeat', e.seat, { r: 0.25, timeout: 25 });
          if (st === 'there') { e.seated = true; e.at = e.t; }
          else if (st === 'stuck') { floater(w, "Let's rest another time", null, PAL.cocoa); w.prompt = null; return true; }
          return;
        }
        w.ownerSit = { at: e.seat, yaw: e.m.rotation.y };
        w.dogPin = e.feet; w.dogPinSpeed = 1.2; if (flat(w.dpos, e.feet) < 0.2) { setAct(w, e.petT && w.t - e.petT < 1.2 ? 'sit' : (e.t - e.at > 3.5 ? 'lie' : 'sit')); w.dogFace = e.seat; }
        w.expr = 'blissful'; w.wag = 0.6; w.look = w.owner.head(_w);
        const gain = Math.max(0, Math.min(dt * 2.2, 9 - (e.gained || 0), -3 - w.res.energy)); e.gained = (e.gained || 0) + gain; w.res.energy += gain; // a rest eases the walk's cost, never more
        if (e.petT && w.t - e.petT < 0.9) w.petHit = { point: dogHead(w, V()).add(V(0, 0.05, 0)), region: 'head' };
        if (Math.random() < dt * 0.6) hearts(w, 1);
        if (e.t - e.at > 7) { w.res.bond += 2 + Math.min(2, (e.pets || 0) * 0.5); floater(w, 'Refreshed!', null, '#3c7a46'); w.prompt = null; w.ownerSit = null; w.dogPin = null; w.dogFace = null; return true; }
      }
    },
    onTap(w, e, p) {
      if (e.phase !== 'rest' || !e.seated) return false;
      const s = scr(dogHead(w, _w)); if (Math.hypot(p.x - s.x, p.y - s.y) > 110) return false;
      e.pets = (e.pets || 0) + 1; e.petT = w.t; hearts(w, 3); audio.play('heart'); w.owner.pet = 1; w.owner.petTarget = dogHead(w, V());
      return true;
    },
  },
  // ---------------------------------------------------------------- a junction: choose the way (buttons, or just walk it)
  fork: {
    pre: 0, hint: () => null,
    // (one countdown only: the "Staying on your route: <planned> in N..." bar under the buttons; the planned way is highlighted)
    bubble: (w, e) => (e.t < 6 ? { at: dogHead(w, _w), msg: e.nose === e.planned ? `${nameOf(w)}'s nose agrees: ${e.opts[e.nose].label}!` : `${nameOf(w)}'s nose says ${e.opts[e.nose].label}! Tap it to follow`, small: true } : null),
    choiceT: 9,
    update(w, e, dt) {
      w.expr = 'curious'; w.wag = 0.8; if (e.t0 == null) e.t0 = w.t - e.t;
      if (!e.said) { e.said = true; w.prompt = 'Which way? Tap a sign, or walk down a street'; }
      const nosePt = e.dirs[e.nose]; w.look = V(e.node.x + nosePt.x * 6, e.node.y, e.node.z + nosePt.z * 6);
      // wait on the kerb of the street you came along, never out in the junction: step back to it if the question
      // caught you on the road (e.stageAt is where; the camera frames both streets from there)
      if (!e.stageAt) {
        const sa = wp(w, e.s - (JUNCTION_R + 2.4), WALK_U); w.clampW(sa); sa.y = w.world.groundY(sa.x, sa.z); e.stageAt = sa;
        // asked before the kerb: walk on up to it (forwards only, never back), then wait there
        const os = w.path.project(w.opos.x, w.opos.z, e.s - 20, e.s + 2).s;
        e.needStage = os < e.s - (JUNCTION_R + 2.4) - 0.4;
        e.dogAt = wp(w, e.s - JUNCTION_R - 1.3, WALK_U - 0.35); w.clampW(e.dogAt);
      }
      const yoursNow = w.fingerLead || (w.leadTo && !w.autoLead);
      if (!yoursNow) { if (e.needStage) { if (walkTo(w, e, 'stageWay', e.stageAt, { r: 0.35 }) !== 'going') e.needStage = false; } else holdOwner(w); } // hands off: wait right here on the kerb
      if (!yoursNow) attract(w, e.dogAt, 0.35, 0.2);
      // pointing down one of the streets (a finger on it, either pavement), or you walking off down it, picks it: the
      // street goes by where you point and where you are, never by where the dog's nose happens to be
      if (!e.keys) e.keys = e.opts.map(o => edgeKey(o.path[0], o.path[1]));
      const pickAt = (p, min) => {
        if (!p || Math.hypot(p.x - e.node.x, p.z - e.node.z) < min) return -1;
        // on (or by) exactly one of the streets on offer; where two pavements overlap near the corner, wait until it's clear
        const on = e.keys.map((k, i) => (streetDist(p.x, p.z, k) < PAVE_HW + 0.4 ? i : -1)).filter(i => i >= 0);
        return on.length === 1 ? on[0] : -1;
      };
      // (only your own leading counts: the walk going on along the route by itself never picks for you)
      if (e.w0 == null) e.w0 = w.t;
      const yours = w.fingerLead || (w.leadTo && !w.autoLead), touched = (w.touchT ?? -99) >= e.w0;
      // a held finger walks a locked direction a few steps ahead of you: the street is the one under the finger itself
      let k = yours ? pickAt(w.fingerLead && w.roamPoint ? w.roamPoint : w.leadTo, 6) : -1;
      // ...or the street you've walked off down: further out from the corner than you stood when the question came up
      // (standing a few metres down one street's pavement when it pops up never picks that street for you)
      const od = Math.hypot(w.opos.x - e.node.x, w.opos.z - e.node.z);
      if (e.od0 == null) e.od0 = od;
      if (k < 0 && touched && od > Math.max(5.5, e.od0 + 2) && w.world.nearestStreet(w.opos.x, w.opos.z, {}).d >= KERB_U) k = pickAt(w.opos, 5.5);
      if (k >= 0) return w.takeFork(e, k, true);
      if (e.t > 30 + (e.late || 0)) return w.takeFork(e, e.planned, false, true);
    },
    cleanup(w, e) { w.props.remove(e.sign); if (e.arrows) for (const m of e.arrows) w.props.remove(m); },
  },
  // ---------------------------------------------------------------- the Waggle Café's water bowl
  water: {
    pre: 8, maxT: 55, autoStop: (w, e) => !!e.thirsty, // (its own clocks: 20 s, or 45-50 s over the road, always with a word) // a thirsty dog stops for a drink; otherwise you walk on by
    prep(w, e) {
      e.pos = wp(w, e.s, 4.3);
      if (e.bowlAt) e.pos = e.bowlAt.clone(); // outside the café (placed when the loop was planned)
      if (e.crossS != null) { // the café is across the road: a zebra crossing straight over to it
        const f = frameAt(w, e.crossS), c = wp(w, e.crossS, 0);
        e.crossing = w.world.addCrossing(c, f.tx, f.tz); // (or the junction's crossing, if one is right there)
        e.across = true;
      }
      e.m = w.props.bowl(); e.m.position.copy(e.pos); e.m.scale.setScalar(clamp(0.2 + (w.d3.height || 0.4) * 1.6, 0.4, 1.1)); e.level = 1; },
    hint: (w, e) => (e.phase === 'drink' ? 'wait' : null),
    start(w, e) {
      e.phase = 'go'; e.thirsty = curNeeds(w).thirst < 88;
      if (e.thirsty) { floater(w, curNeeds(w).thirst < 30 ? 'WATER!' : 'A water bowl!', null, '#3d7fae'); audio.play('bark'); w.prompt = `${nameOf(w)} spotted the café's water bowl. Let them drink!`; }
    },
    meter: (w, e) => (e.phase === 'drink' ? { label: 'Lap lap lap...', v: e.gain / e.need, col: '#7ab8e0' } : null),
    // whatever happened at the bowl, if it was across the road you both walk back over the crossing afterwards
    cleanup(w, e) { if (e.across) w.rejoinNow = true; },
    update(w, e, dt) {
      if (e.phase === 'go') {
        w.look = e.pos;
        if (!e.thirsty) { w.expr = 'curious'; if (w.prog > e.s + 4) { floater(w, 'Not thirsty, thanks!', null, PAL.cocoa); return true; } return; }
        w.expr = 'excited'; w.wag = 1;
        // across the road: over the zebra crossing first (kerb, crossing, far kerb), then to the bowl
        if (e.across && !e.way) e.wayT = e.t;
        if (e.across && !e.way) e.way = { pts: (navPath(w.dpos, (x, z) => Math.hypot(x - e.pos.x, z - e.pos.z) < 0.8, { hint: e.pos }) || []).map(p => V(p.x, w.world.groundY(p.x, p.z), p.z)), i: 0 };
        if (e.way && e.way.i < e.way.pts.length - 1) { // the way there, over a crossing: the dog leads, you walk with it
          const tgt = e.way.pts[e.way.i]; attract(w, tgt, 0.8, 0.05);
          // on to the next point only once this one is reached, or the next one (the bowl, at the end) is in clear,
          // legal sight from both of you: never a short cut over a strip of road you can't walk on
          const nxt = e.way.i + 1 < e.way.pts.length - 1 ? e.way.pts[e.way.i + 1] : e.pos;
          const sight = footClear(w.dpos, nxt) && footClear(w.opos, nxt);
          if (flat(w.dpos, tgt) < 0.45 || flat(dogNose(w, _v), tgt) < 0.35 || ((flat(w.dpos, tgt) < 1.6 || flat(w.opos, tgt) < 0.6) && sight)) { e.way.i++; e.wayT = e.t; }
          else if (e.t - (e.wayT ?? 0) > 4 && w.dspeed < 0.15) { e.wayT = e.t; e.way = null; } // no headway: plan again from here
          // you follow the same way, point by point, a step behind (never cutting a corner over the road)
          e.oi = e.oi || 0; while (e.oi < e.way.i && flat(w.opos, e.way.pts[e.oi]) < 0.6) e.oi++;
          w.ownerGoto = e.way.pts[Math.min(e.oi, e.way.pts.length - 1)];
          if (!e.saidCross) { e.saidCross = true; w.prompt = `Over the zebra crossing to the café's water bowl!`; }
          if (e.t > 45) { floater(w, 'The bowl will have to wait...', null, PAL.cocoa); w.prompt = null; return true; }
          return;
        }
        attract(w, e.pos, 0.8, 0.18);
        if (e.across) {
          if (!e.standAt) e.standAt = wp(w, e.s - 1.3, -(ROAD_HW + 1.0));
          while (e.way && e.oi < e.way.pts.length && flat(w.opos, e.way.pts[e.oi]) < 0.6) e.oi++;
          w.ownerGoto = e.way && e.oi < e.way.pts.length - 1 ? e.way.pts[e.oi] : e.standAt;
        }
        if (near(w, e.pos, 0.36)) { e.phase = 'drink'; e.at = e.t; e.gain = 0; e.need = clamp(97 - curNeeds(w).thirst, 12, 75); }
        else if (e.t > (e.across ? 50 : 20)) { floater(w, 'The bowl will have to wait...', null, PAL.cocoa); w.prompt = null; return true; }
        return;
      }
      // across the road you wait on the far pavement beside the bowl, never out on the crossing
      if (e.across) { if (!e.standAt) e.standAt = wp(w, e.s - 1.3, -(ROAD_HW + 1.0)); w.ownerGoto = e.standAt; }
      setAct(w, 'drink'); w.expr = 'blissful'; w.wag = 0.9; w.look = e.pos; attract(w, e.pos, 0.8, 0.18);
      if (w.fingerLead && w.tens > 0.5) { e.pulled = (e.pulled || 0) + dt; if (e.pulled > 1.2) { floater(w, 'Just a sip then...', null, PAL.cocoa); w.prompt = null; return true; } }
      const g = Math.min(dt * 25, e.need - e.gain); e.gain += g; w.res.thirst += g; e.level = Math.max(0.15, 1 - e.gain / 90);
      e.m.userData.water.scale.setScalar(0.5 + e.level * 0.5);
      if (Math.floor(e.t * 3) !== Math.floor((e.t - dt) * 3)) audio.play('drink');
      if (Math.random() < dt * 10) w.props.fx.burst(e.pos.clone().setY(e.pos.y + 0.1), 1, { color: '#a7d4ef', speed: 0.6, up: 1.2, size: 0.03, life: 0.4 });
      if (e.gain >= e.need - 0.01 && e.t - e.at > 2.2) {
        w.res.drank = (w.res.drank || 0) + 1; w.res.bond += 0.5; w.thirstSaid = false; w.prompt = null;
        floater(w, 'Ahh! Thirst quenched', null, '#3d7fae'); hearts(w, 2); audio.play('success'); return true;
      }
    },
  },
  // ---------------------------------------------------------------- little things between the big moments
  ambient: {
    pre: 3, autoStop: (w, e) => e.kind === 'lamp' && !(e.t > 8), // a lamp post: stop for the news; the rest you walk on past
    hint: (w, e) => (e.kind === 'lamp' && e.phase === 'sniff' ? 'wait' : e.kind === 'wave' && !e.waved && e.said ? 'tap' : e.kind === 'cat' && !e.judged && !e.calm ? 'tap' : null),
    tapTargets: (w, e) => (e.kind === 'wave' && !e.waved && e.said ? [{ v: e.who.p.head(_w), r: 90, label: `Say hi to ${e.whoSpec.name}!` }] : e.kind === 'cat' && !e.judged && !e.calm && e.started ? [{ v: dogHead(w, _w), r: 95, label: `Calm ${nameOf(w)}` }] : []),
    bubble: (w, e) => (e.kind === 'wave' && e.said && e.t - e.sayT < 3 ? { at: e.who.p.head(_w), msg: e.waved ? `Ha! Can I give ${nameOf(w)} a scratch?` : `${greeting(w)}, ${nameOf(w)}!`, small: true } : null),
    prep(w, e) {
      const f = frameAt(w, e.s);
      if (e.kind === 'lamp') { e.pos = wp(w, e.s, 5.0); e.m = w.props.lampPost(); e.m.position.copy(e.pos); }
      else if (e.kind === 'bird') { e.pos = wp(w, e.s + 3, 3.2); e.m = w.props.critter('bird'); e.m.position.copy(e.pos); e.m.scale.setScalar(1.3); }
      else if (e.kind === 'wave') {
        e.whoSpec = pickNeighbour(); e.pos = wp(w, e.s + 3, 6.8);
        e.who = new Npc(w, e.whoSpec, { at: e.pos, yaw: Math.atan2(-f.nx, -f.nz) }); w.npcs.push(e.who); e.who.faceTo = w.dpos;
        e.m = w.props.wall(2.6); const wl = wp(w, e.s + 3, 6.1); e.m.position.copy(wl); e.m.rotation.y = Math.atan2(f.tx, f.tz) + Math.PI / 2; e.m.scale.y = 0.75;
      } else if (e.kind === 'cat') {
        e.pos = wp(w, e.s + 4, 6.3); e.m = w.props.wall(3.2); e.m.position.copy(e.pos); e.m.rotation.y = Math.atan2(f.tx, f.tz) + Math.PI / 2;
        e.c = w.props.critter('cat'); e.c.position.copy(e.pos).setY(e.pos.y + 0.98); e.c.rotation.y = Math.atan2(f.tx, f.tz);
      }
    },
    start(w, e) {
      e.phase = 'go'; const name = nameOf(w);
      if (e.kind === 'lamp') w.prompt = `A lamp post! ${name} wants to read the neighbourhood news. Stop and let them sniff`;
      else if (e.kind === 'cat') w.prompt = `A cat on the wall... Tap ${name} to keep them calm`;
      else if (e.kind === 'leaves') {
        audio.play('rustle'); const f = frameAt(w, w.prog);
        for (let i = 0; i < 4; i++) { const at = w.dpos.clone().add(V(-f.nx * 3 + (Math.random() - 0.5) * 3, 1.5 + Math.random() * 1.5, -f.nz * 3 + (Math.random() - 0.5) * 3)); w.props.fx.burst(at, 6, { color: ['#e9a23b', '#d9653b', '#c9a43b', '#a8b14a'][i], speed: 1.6, up: 0.3, size: 0.09, life: 3, grav: 0.4 }); }
      }
    },
    update(w, e, dt) {
      const name = nameOf(w);
      if (e.kind === 'lamp') {
        if (e.phase === 'go') {
          attract(w, e.pos, 0.55, 0.18); w.look = e.pos; w.expr = 'curious';
          if (near(w, e.pos, 0.42)) { e.phase = 'sniff'; e.at = e.t; e.held = 0; audio.play('sniff'); }
          else if (e.t > 12 || w.prog > e.s + 5) { w.prompt = null; return true; }
          return;
        }
        attract(w, e.pos, 0.55, 0.18); setAct(w, 'sniff'); w.look = e.pos;
        const letting = !(w.fingerLead && w.tens > 0.35);
        if (letting) { e.held += dt; w.wag = 1; w.expr = 'blissful'; }
        if (Math.floor(e.t * 1.5) !== Math.floor((e.t - dt) * 1.5)) floater(w, 'sniff', e.pos, PAL.cocoa);
        if (e.t - e.at > (letting ? 3.2 : 1.4) || flat(dogNose(w, _v), e.pos) > 1.5) {
          if (e.held > 1.5) { w.res.fun += 4; w.res.sniffs++; floater(w, 'All caught up on the news! +Fun', null, '#3c7a46'); hearts(w, 1); audio.play('success'); }
          else floater(w, 'Quick sniff...', null, PAL.cocoa);
          w.prompt = null; return true;
        }
        return;
      }
      if (e.kind === 'bird') {
        if (!e.flew) {
          e.m.position.y = e.pos.y + Math.abs(Math.sin(e.t * 5)) * 0.05; e.m.rotation.y = Math.sin(e.t * 1.3) * 1.5;
          w.look = e.m.position; w.expr = 'excited'; w.wag = 1; attract(w, e.m.position, 0.55, 0.5);
          if (flat(w.dpos, e.pos) < 2.4 || e.t > 4.5) { e.flew = true; e.ft = e.t; oneShot(w, 'jump'); audio.play('whistle'); floater(w, 'Birdie!', null, PAL.terracotta); w.res.fun += 1; }
          else if (w.prog > e.s + 6 || e.t > 15) return true;
          return;
        }
        const ft = e.t - e.ft; e.m.position.y = e.pos.y + ft * ft * 1.5 + ft * 2; e.m.position.x += dt * 2; w.look = e.m.position; w.expr = 'excited';
        if (ft > 2.5) return true;
        return;
      }
      if (e.kind === 'wave') {
        const d = flat(w.dpos, e.pos);
        if (d < 9 && !e.said) { e.said = true; e.sayT = e.t; e.who.p.wave = 1; audio.play('heart'); }
        if (e.said && !e.waved && e.t - e.sayT > 2.4) e.who.p.wave = 0;
        if (e.waved) {
          attract(w, e.pos, 0.5, 0.75); w.look = e.who.p.head(_w); w.wag = 1;
          if (flat(dogNose(w, _v), e.pos) < 1.2) { e.who.p.pet = 1; e.who.p.petTarget = dogHead(w, V()); w.petHit = { point: dogHead(w, V()), region: 'head' }; w.expr = 'blissful'; if (!e.petAt) { e.petAt = e.t; hearts(w, 3); w.res.bond += 0.5; } }
          if (e.petAt && e.t - e.petAt > 2.2) { e.who.p.pet = 0; e.who.p.wave = 1; return true; }
        } else if (d < 9) { w.look = e.who.p.head(_w); w.wag = 1; }
        if (w.prog > e.s + 12 || (e.t > 16 && !e.waved)) { if (e.who) e.who.p.wave = 0; return true; }
        return;
      }
      if (e.kind === 'cat') {
        const cp = e.c.position, d = flat(w.dpos, cp);
        if (d < 8) { w.look = cp; w.expr = e.calm ? 'neutral' : 'excited'; if (!e.calm && !e.judged) attract(w, cp, 0.6, 1.2); }
        if (!e.judged && d < 3.4) {
          e.judged = true;
          if (e.calm) { w.res.bond += 1; w.res.pp += 1; hearts(w, 1); floater(w, 'So calm! Good dog', null, '#3c7a46'); audio.play('success'); }
          else { w.yank = 0.7; oneShot(w, 'jump'); audio.play('yip'); w.d3.bark && w.d3.bark(); floater(w, `${name} yips at the cat!`, null, PAL.cocoa); e.hiss = e.t; }
          w.prompt = null;
        }
        if (e.hiss != null && e.t - e.hiss < 1.2) { e.c.scale.set(1.15, 1.25, 1.0); } else e.c.scale.setScalar(1);
        if (w.prog > e.s + 10 || e.t > 15) { w.prompt = null; return true; }
        return;
      }
      if (e.kind === 'leaves') {
        w.expr = 'excited'; w.wag = 1;
        if (!e.pounced && e.t > 1.3) { e.pounced = true; oneShot(w, 'jump'); audio.play('yip'); floater(w, 'Got one! (not really)', null, PAL.terracotta); w.res.fun += 1; }
        if (e.t > 3) return true;
      }
    },
    onTap(w, e, p) {
      if (e.kind === 'wave' && e.said && !e.waved) {
        const s = scr(e.who.p.head(_w)); if (Math.hypot(p.x - s.x, p.y - s.y - 60) > 110) return false;
        e.waved = true; e.sayT = e.t; w.res.bond += 1; w.res.pp += 1; hearts(w, 2, e.who.p.head(_w)); audio.play('success');
        floater(w, `You waved to ${e.whoSpec.name}!`, e.who.p.head(_w), '#3c7a46'); w.owner.wave = 1; w.ownerWaveT = 1.2;
        return true;
      }
      if (e.kind === 'cat' && !e.judged && !e.calm) {
        const s = scr(dogHead(w, _w)); if (Math.hypot(p.x - s.x, p.y - s.y) > 110) return false;
        e.calm = true; hearts(w, 1); audio.play('heart'); floater(w, 'Easy now...', null, PAL.cocoa); w.petHit = { point: dogHead(w, V()), region: 'head' }; w.petT = 0.6;
        return true;
      }
      return false;
    },
    cleanup(w, e) { w.props.remove(e.m); w.props.remove(e.c); if (e.who) { e.who.leaving = true; e.who.faceTo = null; e.who.p.wave = 0; e.who.p.pet = 0; } },
  },
};
function greeting(w) { const t = w && w.world && w.world.tod; if (t) return { morning: "Morning", day: "Afternoon", evening: "Evening", night: "Evening" }[t] || "Hello"; const h = new Date(game.now()).getHours(); return h < 12 ? "Morning" : h < 18 ? "Afternoon" : "Evening"; }

// ---- park: the ball ----
const PARK_T = 45; // play until you clip the lead back on (or about this long)
function nearOwner(w, e) { const a = w.oyaw + (Math.random() - 0.5) * 2, r = 1.5 + Math.random() * 3; const p = V(w.opos.x + Math.sin(a) * r, 0, w.opos.z + Math.cos(a) * r); return inParkW(p.x, p.z) ? p : openSpot(w, e); }
function throwBall(w, e, b, g) {
  w.owner.handR(b.p); b.from = b.p.clone(); b.to = g.clone(); b.k = 0; b.dur = 0.45 + flat(b.from, g) * 0.07; b.arc = 1.2 + flat(b.from, g) * 0.18; b.state = 'flying';
  w.owner.wave = 1; w.ownerWaveT = 0.35; e.sitT = 0; e.chase = null; e.throws = (e.throws || 0) + 1;
  audio.play('whistle'); w.ring = { at: g.clone(), t: 0 }; floater(w, e.throws === 1 ? 'Fetch!' : ['Go get it!', 'Fetch!', 'Ball!'][e.throws % 3], null, PAL.terracotta);
}
function ballTick(w, e, b, dt) {
  if (b.state === 'hand') { w.owner.handR(b.m.position); return; }
  if (b.state === 'flying') {
    b.k = Math.min(1, b.k + dt / b.dur); b.m.position.lerpVectors(b.from, b.to, b.k); b.m.position.y += Math.sin(b.k * Math.PI) * b.arc;
    if (b.k >= 1) { b.state = 'ground'; b.bounce = 0.35; b.v.set(b.to.x - b.from.x, 0, b.to.z - b.from.z).setLength(1.2); audio.play('tap'); }
    return;
  }
  if (b.state === 'ground') { // a couple of little bounces, then it rolls to a stop
    b.bounce = Math.max(0, b.bounce - dt * 0.8); b.m.position.addScaledVector(b.v, dt); b.v.multiplyScalar(Math.max(0, 1 - dt * 2.2));
    const gy = w.world.groundY(b.m.position.x, b.m.position.z) + b.m.userData.r;
    b.m.position.y = gy + Math.abs(Math.sin(w.t * 9)) * b.bounce; b.m.rotation.x += b.v.length() * dt * 10;
  }
}
// ---- park pals ----
function openSpot(w, e, self = null) {
  let best = null, bd = -1;
  for (let i = 0; i < 8; i++) {
    const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 8, p = V(e.field.x + Math.cos(a) * r, 0, e.field.z + Math.sin(a) * r);
    if (!w.world.walkable(p.x, p.z) || !inParkW(p.x, p.z) || w.world.nearestStreet(p.x, p.z).d < PAVE_HW + 1.2) continue; // on the grass, never the road
    const fo = w.world.places.fountain; if (fo && Math.hypot(p.x - fo.x, p.z - fo.z) < fo.r + 1) continue;
    const others = [w.dpos].concat((e.pals || []).filter(q => q !== self).map(q => q.tgt || q.n.dpos));
    const d = Math.min(...others.map(o => flat(o, p)));
    if (d > bd) { bd = d; best = p; }
  }
  return best || e.field.clone();
}
function spawnPals(w, e) {
  const pool = NEIGHBOURS.slice().sort(() => Math.random() - 0.5).slice(0, 3);
  e.pals = pool.map((n, i) => {
    const a = i * 2.1 + 0.4, at = V(e.field.x + Math.sin(a) * 6, 0, e.field.z + Math.cos(a) * 6); if (!inParkW(at.x, at.z)) at.lerp(e.field, 0.6);
    const dog = neighbourDog(n, game.now()), pal = { n: new Npc(w, n, { dog, at, yaw: 0, person: false }), dog, flee: 0, bow: 0, t: i * 1.7 };
    pal.n.d3.setExpression('excited'); pal.n.d3.setWag(1);
    return pal;
  });
  e.tags = 0;
  for (const p of e.pals) { p.tgt = openSpot(w, e, p); p.n.dogGoto(p.tgt, 3.2); }
  if (!w.res.friends) w.res.friends = [];
  for (const p of e.pals) if (!w.res.friends.includes(p.dog.name)) w.res.friends.push(p.dog.name);
}
function updatePals(w, e, dt) {
  for (const p of e.pals || []) {
    p.t += dt; if (p.flee > 0) p.flee -= dt; if (p.bow > 0) { p.bow -= dt; p.n.setAct('bow'); p.n.dFreeze = true; } else { p.n.setAct('stand'); p.n.dFreeze = false; }
    if (p.leaving) { const away = p.n.dpos.clone().sub(e.field).setY(0).setLength(30).add(e.field); p.n.dogGoto(away, 3.4); }
    else if (p.buddy) { p.n.dogGoto(p.buddy.n.dpos, 3.3); if (flat(p.n.dpos, p.buddy.n.dpos) < 0.8 || p.t > p.buddyT) { p.buddy.flee = 1; p.buddy.tgt = openSpot(w, e, p.buddy); p.buddy.n.dogGoto(p.buddy.tgt, 3.8); p.buddy = null; p.tgt = null; } }
    else if (!p.tgt || flat(p.n.dpos, p.tgt) < 0.5) {
      const others = (e.pals || []).filter(q => q !== p && !q.leaving && !q.buddy);
      if (others.length && Math.random() < 0.35) { p.buddy = others[Math.floor(Math.random() * others.length)]; p.buddyT = p.t + 4; } // pals chase each other too
      else { if (Math.random() < 0.35) p.bow = 0.9; p.tgt = openSpot(w, e, p); p.n.dogGoto(p.tgt, p.flee > 0 ? 4 : 3); }
    }
    p.n.dFace = p.bow > 0 ? w.dpos : null;
    p.n.update(dt);
  }
}
function tagPal(w, e, p) {
  if (p.flee > 0) return;
  e.tags = (e.tags || 0) + 1; w.res.tags++; w.res.fun += 3; p.flee = 1.4; p.bow = 0;
  p.tgt = openSpot(w, e, p); p.n.dogGoto(p.tgt, 4.2);
  e.chase = null; hearts(w, 2); audio.play('yip'); oneShot(w, 'jump');
  floater(w, "Tag! You're it!", p.n.dpos, PAL.terracotta);
}
// stubs used by run.js to know which targets exist outside the table
export { collectItem, markSpot };
