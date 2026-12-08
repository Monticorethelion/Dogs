// Results podium in 3D, set in the event's own venue: three blocks rise (3rd, 2nd, 1st), the top three dogs drop onto
// them (your dog in full detail, rivals light: lod 1), rosettes on the blocks, a trophy beside the winner, your prize
// spinning above, the crowd cheering and confetti when you place. All text stays a 2D overlay drawn by contest.js
// from the projected positions this module returns.
//   const pod = createPodium3D(summary)        summary from settleContest (entrants sorted by place, .place, .type)
//   pod.layout({ baseY, top })                 base of the podium on screen row baseY; nothing above row `top`
//   pod.setTime(T)                             results timeline (contest.js S.t): blocks rise, dogs land, cheering
//   pod.block(rank) -> { x, top, x0, x1, bottom } projected front face of a block (logical px)   (rank 0 = 1st)
//   pod.dogTop(rank) -> { x, y }               just above that dog's head; pod.youTop() for your dog wherever it is
//   pod.dispose()
import { gfx, THREE } from '../gfx/gfx.js';
import { W, H } from '../config.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { buildVenue, aim, proj, makeRosette, makeTrophy, makeConfetti, makeContact, disposeContact } from './venue3d.js';
import { kit, vcMat, roundedBox, disposeTree } from '../room3d/kit.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const easeOut = (u) => 1 - Math.pow(1 - clamp(u, 0, 1), 3);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const BW = 1.0, GAP = 0.08, BD = 0.85, BH = [0.78, 0.56, 0.41];
const BX = [0, -(BW + GAP), BW + GAP];          // rank -> x (2nd left, 1st middle, 3rd right)
const APPEAR = [1.3, 0.9, 0.5];                 // rank -> when the block rises (matches the 2D timeline)
const COLS = [['#f2c14e', '#e0a93a'], ['#dfe6ea', '#c3ced5'], ['#e2a873', '#cc8d58']];

export function createPodium3D(sm) {
  const v = buildVenue(sm.type || 'grounds');
  const camera = new THREE.PerspectiveCamera(30, gfx.aspect || W / H, 0.05, 120);
  const pod = new THREE.Group(); v.scene.add(pod);
  v.root.position.z = -3.5; // (the venue's own props stand well behind the podium)
  const mat = vcMat({ roughness: 0.6 });
  // ---- blocks (each its own mesh so it can rise; scaled in y from its base)
  const blocks = BH.map((h, r) => {
    const k = kit();
    k.add(roundedBox(BW, h, BD, 0.06, 12, 9), COLS[r][0], { p: [0, h / 2, 0] });
    k.add(roundedBox(BW * 0.92, 0.05, 0.02, 0.01, 6, 3), '#ffffff', { p: [0, h - 0.07, BD / 2 + 0.002] });
    k.add(roundedBox(BW * 1.02, 0.06, BD * 1.02, 0.02, 8, 4), COLS[r][1], { p: [0, 0.03, 0] });
    const m = k.mesh(mat, { cast: false, receive: true });
    m.position.set(BX[r], 0, 0); m.scale.y = 0.01; pod.add(m);
    return m;
  });
  // carpet strip in front
  const ck = kit(); ck.add(roundedBox(3.6, 0.012, 1.4, 0.006, 6, 3), '#c0485a', { p: [0, 0.006, BD / 2 + 0.7] });
  ck.add(roundedBox(3.4, 0.014, 0.06, 0.006, 6, 3), '#f2c14e', { p: [0, 0.008, BD / 2 + 0.04] });
  const carpet = ck.mesh(vcMat({ roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), { cast: false, receive: true });
  pod.add(carpet);
  // rosettes on the 2nd / 3rd block fronts, a trophy on the 1st
  const ros = [null, makeRosette(2, 1.4), makeRosette(3, 1.4)];
  // (standing on the block beside the dog, leaning back a little; the name plate on the front stays clear)
  for (const r of [1, 2]) { ros[r].position.set(r === 1 ? -0.33 : 0.33, BH[r] + 0.25, 0.12); ros[r].rotation.set(-0.25, r === 1 ? 0.3 : -0.3, 0); blocks[r].add(ros[r]); }
  for (const m of [ros[1], ros[2]]) m.castShadow = false;
  const cup = makeTrophy(1.25); cup.position.set(0.33, BH[0] + 0.03, 0.05); cup.rotation.y = -0.4; cup.castShadow = false; blocks[0].add(cup);
  // your prize, floating above (only on a podium place)
  const prize = sm.place === 1 ? makeTrophy(1) : makeRosette(Math.min(4, sm.place), 1);
  const PRIZE_H = sm.place === 1 ? 0.42 : 0.4, PRIZE_DY = sm.place === 1 ? -0.18 : 0.02;
  prize.visible = false; v.scene.add(prize);
  const glowT = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, 'rgba(255,240,180,0.95)'); g.addColorStop(1, 'rgba(255,240,180,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, transparent: true, depthWrite: false, fog: false }));
  glow.visible = false; v.scene.add(glow);
  const confetti = makeConfetti(180); v.scene.add(confetti.mesh);

  // ---- dogs: top three on the blocks; your dog in front if it placed lower
  const dogs = [];
  const youIdx = sm.entrants.findIndex(e => e.you);
  function addDog(e, rank) {
    const you = !!e.you;
    const d3 = createDog3D(e.dogObj, { lod: you ? 0 : 1, shadows: you, idle: false });
    const hh = d3.restAnchor('head', new THREE.Vector3()).y, len = d3.length || 0.6;
    const s = Math.min(Math.pow(0.62 / hh, 0.7), (BW * 0.9) / (len * 0.85)); // (sizes evened out, a puppy still reads small)
    const g = new THREE.Group(); g.add(d3.root); g.scale.setScalar(s);
    const sh = you ? null : makeContact(len * 0.9, len * 1.1); if (sh) g.add(sh);
    v.scene.add(g);
    d3.setAction('sit'); d3.setWag(0.8); d3.setExpression(rank === 0 || you ? 'excited' : 'happy');
    const o = { e, rank, you, d3, g, sh, hh: hh * s, s, hopT: 0, face: rank === 1 ? 0.35 : rank === 2 ? -0.35 : 0 };
    dogs.push(o); return o;
  }
  for (let r = 0; r < 3 && r < sm.entrants.length; r++) addDog(sm.entrants[r], r);
  const lowYou = youIdx >= 3 ? addDog(sm.entrants[youIdx], youIdx) : null;
  const LOW_X = 2.05, LOW_Z = 0.3; // (your dog, when it placed lower: beside the podium, cheering the winners)
  if (lowYou) { lowYou.g.position.set(LOW_X, 0, LOW_Z); lowYou.face = -0.6; lowYou.d3.setExpression('happy'); }
  const youDog = dogs.find(d => d.you) || null;

  let T = 0, t = 0, L = null, burst = 0;
  const p = {
    scene: v.scene, camera, venue: v,
    layout(o) {
      const key = [o.baseY, o.top, H].map(Math.round).join('|');
      if (L && L.key === key) return;
      L = { ...o, key };
      // fit: the whole podium width and the winner standing tall (+ room for the name tag) between `top` and baseY
      const maxTop = BH[0] + Math.max(...dogs.filter(d => d.rank < 3).map(d => d.hh * 1.45), 0.5) + 0.15;
      let D = 4;
      for (let i = 0; i < 30; i++) {
        aim(camera, { D, p: 0.1, gy: o.baseY, cx: lowYou ? 0.25 : 0, cz: 0.2 });
        const a = proj(camera, _v.set(-(1.5 * BW + GAP) - 0.12, 0, BD / 2)), b = proj(camera, _v.set(lowYou ? LOW_X + 0.45 : 1.5 * BW + GAP + 0.12, 0, BD / 2));
        const tp = proj(camera, _v.set(0, maxTop, 0));
        if (b.x - a.x > W - 40 || tp.y < o.top + 34) D *= 1.06; else break;
      }
      // the prize floats in the space above the podium, if there is any
      const room = proj(camera, _v.set(0, maxTop, 0)).y - o.top - 30;
      L.prizeRoom = room;
      if (room > 110) {
        // (a point on a vertical plane just behind the podium)
        const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(0, -((o.top + 10 + room * 0.48) / H) * 2 + 1), camera);
        const pl = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0.4), hit = rc.ray.intersectPlane(pl, new THREE.Vector3());
        if (hit) {
          L.prizeAt = hit;
          const px = Math.abs(proj(camera, hit).y - proj(camera, _v.copy(hit).setY(hit.y + 1)).y);
          L.prizeScale = clamp(room * (sm.place <= 3 ? 0.62 : 0.42) / px / PRIZE_H, 0.2, 6);
        }
      } else L.prizeAt = null;
      v.lights.focus(_v.set(0, 0.6, 0.3), 2.4);
    },
    setTime(tt) { T = tt; },
    update(dt) {
      t += dt;
      for (let r = 0; r < 3; r++) {
        const ap = clamp((T - APPEAR[r]) * 4, 0, 1);
        blocks[r].scale.y = Math.max(0.01, 0.2 + 0.8 * easeOut(ap)) * (ap > 0 ? 1 : 0.0001);
        blocks[r].visible = ap > 0;
      }
      const cheer = T > 1.8 && sm.place <= 3;
      for (const d of dogs) {
        if (d.rank < 3) {
          const ap = clamp((T - APPEAR[d.rank]) * 4, 0, 1), h = BH[d.rank] * (0.2 + 0.8 * easeOut(ap));
          const drop = (1 - easeOut(ap)) * 1.4;
          d.g.position.set(BX[d.rank], h + drop, 0.02);
          d.g.visible = ap > 0;
        }
        // your dog hops for joy once the placing is out; the winner stands proud
        if (d.you && T > 1.8 && sm.place <= 3) {
          d.hopT -= dt;
          if (d.hopT <= 0) { d.d3.setAction('jump', { loop: false }); d.hopT = 1.5; if (Math.random() < 0.6) d.d3.bark(); }
          else if (d.d3.actionDone && d.d3.action === 'jump') d.d3.setAction('stand');
          d.d3.setWag(1);
        } else if (d.rank === 0 && T > 1.6 && d.d3.action === 'sit') d.d3.setAction('stand');
        d.d3.lookAt(lowYou && !d.you ? camera.position : d.you && lowYou ? dogs[0].d3.anchor('head', _v2) : camera.position);
        d.g.rotation.y += (d.face + Math.sin(t * 0.6 + d.rank) * 0.05 - d.g.rotation.y) * Math.min(1, dt * 3);
        d.d3.update(dt, Date.now());
      }
      // prize
      if (L && L.prizeAt && T > 1.8) {
        const k = easeOut((T - 1.8) * 3);
        prize.visible = glow.visible = true;
        prize.position.copy(L.prizeAt).setY(L.prizeAt.y + (Math.sin(t * 2) * 0.03 + PRIZE_DY) * L.prizeScale);
        prize.scale.setScalar(L.prizeScale * k);
        prize.rotation.y = Math.sin(t * 0.9) * 0.6;
        glow.position.copy(L.prizeAt).setZ(L.prizeAt.z - 0.2); glow.scale.setScalar(L.prizeScale * PRIZE_H * 1.9 * k);
        glow.material.opacity = sm.place <= 3 ? 0.9 : 0.5;
      } else { prize.visible = glow.visible = false; }
      // confetti bursts
      if (cheer) {
        burst -= dt;
        if (burst <= 0) { confetti.burst(_v.set((Math.random() - 0.5) * 2.4, 2.4, 0.4), 1.1, sm.place === 1 ? 50 : 30, 1.4); burst = sm.place === 1 ? 0.9 : 1.6; }
      }
      confetti.update(dt);
      v.update(dt, cheer ? 1 : T > 1.8 ? 0.35 : 0.1);
    },
    block(rank) {
      const b = blocks[rank]; if (!b) return null;
      const h = BH[rank] * b.scale.y, x = BX[rank];
      const a = proj(camera, _v.set(x - BW / 2, h, BD / 2)), c = proj(camera, _v.set(x + BW / 2, 0, BD / 2));
      return { x: (a.x + c.x) / 2, top: a.y, x0: a.x, x1: c.x, bottom: c.y, visible: b.visible };
    },
    dogTop(rank) { const d = dogs.find(o => o.rank === rank); return d ? p.headTop(d) : null; },
    youTop() { return youDog ? p.headTop(youDog) : null; },
    headTop(d) { d.d3.anchor('head', _v); _v.y += d.hh * 0.42; const q = proj(camera, _v); return { x: q.x, y: q.y }; },
    dispose() {
      for (const d of dogs) { d.d3.dispose(); if (d.sh) disposeContact(d.sh); d.g.removeFromParent(); }
      confetti.dispose();
      disposeTree(pod); pod.removeFromParent();
      disposeTree(prize); prize.removeFromParent();
      glowT.dispose(); glow.material.dispose(); glow.removeFromParent();
      mat.dispose();
      v.dispose();
    },
  };
  return p;
}
