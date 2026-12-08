// Results podium in 3D, set in the event's own venue: three blocks rise (3rd, 2nd, 1st), the top three dogs drop onto
// them (your dog in full detail, rivals light: lod 1), rosettes and a trophy pop onto the blocks, your prize floats
// above when there is room, the crowd cheers and confetti flies when you place. If your dog placed lower it sits on the
// floor beside the podium, framed with it. All text stays a 2D overlay drawn by contest.js from the projected
// positions this module returns.
//   const pod = createPodium3D(summary)        summary from settleContest (entrants sorted by place, .place, .type)
//   pod.layout({ baseY, top })                 podium base on screen row baseY; nothing (YOU marker included) above `top`
//   pod.setTime(T)                             results timeline (contest.js S.t): blocks rise, dogs land, cheering
//   pod.block(rank) -> { x, top, x0, x1, bottom } projected front face of a block (logical px)   (rank 0 = 1st)
//   pod.dogTop(rank) -> { x, y }               just above that dog's head; pod.youTop() for your dog wherever it is
//   pod.dispose()
import { gfx, THREE } from '../gfx/gfx.js';
import { W, H } from '../config.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { buildVenue, aim, proj, makeRosette, makeTrophy, makeConfetti, makeContacts, rosetteInto, trophyInto, trophyMat } from './venue3d.js';
import { kit, vcMat, roundedBox, disposeTree } from '../room3d/kit.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const easeOut = (u) => 1 - Math.pow(1 - clamp(u, 0, 1), 3);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const BW = 0.8, GAP = 0.05, BD = 0.72, BH = [0.8, 0.6, 0.44];
const BX = [0, -(BW + GAP), BW + GAP];          // rank -> x (2nd left, 1st middle, 3rd right)
const APPEAR = [1.3, 0.9, 0.5];                 // rank -> when the block rises (matches the 2D timeline)
const COLS = ['#f2c14e', '#dfe6ea', '#e2a873'];
const DECO_T = 1.65;                            // rosettes + trophy pop onto the blocks
// the venue is built for a camera this far away (venue units): it scales with the real distance, so the hall behind
// reads the same whatever the framing
const VENUE_D = { obedience: 13 };

export function createPodium3D(sm) {
  const type = sm.type || 'grounds';
  const v = buildVenue(type);
  if (v.hall) { v.hall.sign.visible = false; v.hall.showMat.visible = false; } // (the 2D title owns the top)
  const camera = new THREE.PerspectiveCamera(30, gfx.aspect || W / H, 0.05, 160);
  const mat = vcMat({ roughness: 0.6 });
  // ---- blocks: one instanced mesh (white geometry, tinted per block), each scaled in y from its base as it rises
  const bk = kit();
  bk.add(roundedBox(BW, 1, BD, 0.05, 10, 8), '#ffffff', { p: [0, 0.5, 0] });
  bk.add(roundedBox(BW * 0.9, 0.05, 0.02, 0.01, 6, 3), '#ffffff', { p: [0, 0.93, BD / 2 + 0.002] });
  bk.add(roundedBox(BW * 1.03, 0.06, BD * 1.03, 0.02, 8, 4), '#cfcfcf', { p: [0, 0.03, 0] });
  const blocks = new THREE.InstancedMesh(bk.geometry(), mat, 3);
  blocks.receiveShadow = true; blocks.frustumCulled = false;
  const _c = new THREE.Color();
  for (let r = 0; r < 3; r++) blocks.setColorAt(r, _c.set(COLS[r]));
  v.scene.add(blocks);
  const bScale = [0, 0, 0];
  // ---- rosettes on the 2nd / 3rd blocks and a trophy beside the winner: ONE merged mesh, popping in once all is up
  const dk = kit(), ROS = 1.3, CUP = 1.05;
  const m4 = (x, y, z, ry, rx, s) => new THREE.Matrix4().compose(_v.set(x, y, z), _q.setFromEuler(new THREE.Euler(rx, ry, 0)), _s.set(s, s, s));
  rosetteInto(dk, 2, m4(BX[1] - 0.27, BH[1] + 0.26, 0.1, 0.3, -0.25, ROS));
  rosetteInto(dk, 3, m4(BX[2] + 0.27, BH[2] + 0.26, 0.1, -0.3, -0.25, ROS));
  trophyInto(dk, m4(BX[0] + 0.29, BH[0] + 0.03, 0.04, -0.4, 0, CUP));
  const deco = dk.mesh(trophyMat(), { cast: false, receive: false });
  deco.visible = false; v.scene.add(deco);
  // your prize, floating above the podium when there is room for it
  const prize = sm.place === 1 ? makeTrophy(1) : makeRosette(Math.min(4, sm.place), 1);
  prize.castShadow = false;
  const PRIZE_H = sm.place === 1 ? 0.4 : 0.32, PRIZE_DY = sm.place === 1 ? -0.18 : 0.04;
  prize.visible = false; v.scene.add(prize);
  const confetti = makeConfetti(160); v.scene.add(confetti.mesh);

  // ---- dogs: top three on the blocks; your dog on the floor beside the podium if it placed lower
  const dogs = [];
  const youIdx = sm.entrants.findIndex(e => e.you);
  const lowYou = youIdx >= 3;
  const pools = makeContacts(4); v.scene.add(pools.mesh);
  function addDog(e, rank) {
    const you = !!e.you;
    const d3 = createDog3D(e.dogObj, { lod: you ? 0 : 1, shadows: you, idle: false });
    if (!you) d3.root.traverse(o => { if (o.isMesh) o.castShadow = false; });
    const hh = d3.restAnchor('head', new THREE.Vector3()).y, len = d3.length || 0.6;
    // sizes evened out (a puppy still a touch smaller), never wider than its block
    const s = Math.min(0.82 * Math.pow(hh / 0.6, 0.2) / hh, (BW * 1.1) / (len * 0.72));
    const g = new THREE.Group(); g.add(d3.root); g.scale.setScalar(s);
    v.scene.add(g);
    d3.setAction('sit'); d3.setWag(0.8); d3.setExpression(rank === 0 || you ? 'excited' : 'happy');
    const o = { e, rank, you, d3, g, hh: hh * s, len: len * s, s, hopT: 0, face: rank === 1 ? 0.3 : rank === 2 ? -0.3 : 0, pool: dogs.length };
    dogs.push(o); return o;
  }
  for (let r = 0; r < 3 && r < sm.entrants.length; r++) addDog(sm.entrants[r], r);
  const low = lowYou ? addDog(sm.entrants[youIdx], youIdx) : null;
  const LOW_X = 1.5 * BW + GAP + 0.12, LOW_Z = 0.12;
  if (low) { low.lx = LOW_X + low.len * 0.36; low.g.position.set(low.lx, 0, LOW_Z); low.face = -0.2; low.d3.setExpression('happy'); }
  const youDog = dogs.find(d => d.you) || null;

  let T = 0, t = 0, L = null, burst = 0;
  // the content box we frame: block fronts, every dog standing tall (+ the YOU marker over yours)
  const xL = BX[1] - BW / 2 - 0.06, xR = low ? low.lx + low.len * 0.42 + 0.06 : BX[2] + BW / 2 + 0.06;
  const p = {
    scene: v.scene, camera, venue: v,
    layout(o) {
      const key = [o.baseY, o.top, H, gfx.aspect].map(x => Math.round(x * 100)).join('|');
      if (L && L.key === key) return;
      L = { ...o, key };
      const cx = (xL + xR) / 2;
      const tops = dogs.map(d => ({ x: d.rank < 3 ? BX[d.rank] : d.lx, y: (d.rank < 3 ? BH[d.rank] : 0) + d.hh * 1.3, z: 0, you: d.you }));
      const fits = (D) => {
        aim(camera, { D, p: 0.12, gy: o.baseY, cx, cz: BD / 2 });
        const a = proj(camera, _v.set(xL, 0, BD / 2)).x, b = proj(camera, _v.set(xR, 0, BD / 2)).x;
        if (a < 12 || b > W - 12) return false;
        for (const q of tops) if (proj(camera, _v.set(q.x, q.y, q.z)).y - (q.you ? 44 : 8) < o.top) return false;
        return true;
      };
      let lo = 1, hi = 40;
      for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
      const D = hi; fits(D);
      // (the hall scales with the camera; outdoor venues stay life size, their props well behind the podium)
      if (VENUE_D[type]) v.setScale(D / VENUE_D[type], 0); else v.root.position.z = -3.5;
      v.fitWings(camera, 18);
      // the prize floats in the space above the podium, if there is any (sized in proportion: never bigger than ~a dog)
      let ceil = 1e9; for (const q of tops) ceil = Math.min(ceil, proj(camera, _v.set(q.x, q.y, q.z)).y - (q.you ? 44 : 8));
      const room = ceil - o.top;
      L.prize = null;
      if (room > 70) {
        const pxm = proj(camera, _v.set(0, 0, -0.3)).y - proj(camera, _v2.set(0, 1, -0.3)).y;
        const wantPx = Math.min(room * 0.78, dogs[0] ? dogs[0].hh * pxm * 1.0 : 90, 120);
        const sc = wantPx / (PRIZE_H * pxm);
        // centred in the free space (world height of that row on the plane z = -0.3); a trophy stands on its base
        const y0 = proj(camera, _v.set(0, 0, -0.3)).y, yc = (y0 - (o.top + room * 0.5)) / pxm;
        L.prize = { pos: new THREE.Vector3(0, yc + PRIZE_DY * sc, -0.3), sc };
      }
      v.lights.focus(_v.set(cx, 0.6, 0.3), Math.max(2.2, (xR - xL) * 0.75));
    },
    setTime(tt) { T = tt; },
    update(dt) {
      t += dt;
      for (let r = 0; r < 3; r++) {
        const ap = clamp((T - APPEAR[r]) * 4, 0, 1);
        const h = ap > 0 ? BH[r] * (0.2 + 0.8 * easeOut(ap)) : 1e-4;
        if (h !== bScale[r]) { bScale[r] = h; blocks.setMatrixAt(r, _m.compose(_v.set(BX[r], 0, 0), _q.identity(), _s.set(1, h, 1))); blocks.instanceMatrix.needsUpdate = true; }
      }
      // rosettes + trophy pop on
      const dk = clamp((T - DECO_T) * 5, 0, 1);
      deco.visible = dk > 0;
      const cheer = T > 1.8 && sm.place <= 3;
      for (const d of dogs) {
        if (d.rank < 3) {
          const ap = clamp((T - APPEAR[d.rank]) * 4, 0, 1), h = BH[d.rank] * (0.2 + 0.8 * easeOut(ap));
          const drop = (1 - easeOut(ap)) * 1.4;
          d.g.position.set(BX[d.rank], h + drop, 0.02);
          d.g.visible = ap > 0;
          pools.set(d.pool, 0, 0, 0, 0);
        } else pools.set(d.pool, d.g.position.x, d.g.position.z, d.len * 0.8, d.len * 0.9);
        // your dog hops for joy once the placing is out; the winner stands proud
        if (d.you && T > 1.8 && sm.place <= 3) {
          d.hopT -= dt;
          if (d.hopT <= 0) { d.d3.setAction('jump', { loop: false }); d.hopT = 1.5; if (Math.random() < 0.6) d.d3.bark(); }
          else if (d.d3.actionDone && d.d3.action === 'jump') d.d3.setAction('stand');
          d.d3.setWag(1);
        } else if (d.rank === 0 && T > 1.6 && d.d3.action === 'sit') d.d3.setAction('stand');
        d.d3.lookAt(camera.position);
        d.g.rotation.y += (d.face + Math.sin(t * 0.6 + d.rank) * 0.05 - d.g.rotation.y) * Math.min(1, dt * 3);
        d.d3.update(dt, Date.now());
      }
      // prize
      if (L && L.prize && T > 1.8) {
        const k = easeOut((T - 1.8) * 3);
        prize.visible = true;
        prize.position.copy(L.prize.pos); prize.position.y += Math.sin(t * 2) * 0.03 * L.prize.sc;
        prize.scale.setScalar(L.prize.sc * k);
        prize.rotation.y = Math.sin(t * 0.9) * 0.6;
      } else prize.visible = false;
      // confetti bursts
      if (cheer) {
        burst -= dt;
        if (burst <= 0) { confetti.burst(_v.set((Math.random() - 0.5) * 2.4, 2.4, 0.4), 1.1, sm.place === 1 ? 50 : 30, 1.4); burst = sm.place === 1 ? 0.9 : 1.6; }
      }
      confetti.update(dt);
      v.update(dt, cheer ? 1 : T > 1.8 ? 0.2 : 0.1);
    },
    block(rank) {
      if (rank > 2) return null;
      const h = bScale[rank], x = BX[rank];
      const a = proj(camera, _v.set(x - BW / 2, h, BD / 2)), c = proj(camera, _v.set(x + BW / 2, 0, BD / 2));
      return { x: (a.x + c.x) / 2, top: a.y, x0: a.x, x1: c.x, bottom: c.y, visible: h > 1e-3 };
    },
    dogTop(rank) { const d = dogs.find(o => o.rank === rank); return d ? p.headTop(d) : null; },
    youTop() { return youDog ? p.headTop(youDog) : null; },
    headTop(d) { d.d3.anchor('head', _v); _v.y += d.hh * 0.42; const q = proj(camera, _v); return { x: q.x, y: q.y }; },
    dispose() {
      for (const d of dogs) { d.d3.dispose(); d.g.removeFromParent(); }
      pools.dispose(); confetti.dispose();
      blocks.geometry.dispose(); blocks.dispose?.(); blocks.removeFromParent();
      deco.geometry.dispose(); deco.material.dispose(); deco.removeFromParent();
      disposeTree(prize); prize.removeFromParent();
      mat.dispose();
      v.dispose();
    },
  };
  return p;
}
