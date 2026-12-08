// Contest Grounds hub backdrop in 3D: the cosy show ground (marquees, bunting, hay bales, a crowd by the ring rope) with
// each of your dogs on a little show stand, seen through the dog-picker cards (the card's art area is a window onto
// the 3D scene). The picked dog stands up on its stand, hops and barks; the others sit and watch it.
//   const hub = createHub3D();  gfx.use(hub)   (contest.js owns the gfx switch)
//   hub.layout(cards, selId)    cards: [{ id, dog, x, y, w, art }] logical rects of the picker cards (called every frame; cheap)
//   hub.pick(id)                the picked dog reacts
//   hub.dispose()
import { gfx, THREE } from '../gfx/gfx.js';
import { W, H } from '../config.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { buildVenue, aim, groundAt, pxPerM, proj, makeStand, makeContact, disposeContact } from './venue3d.js';
import { canvasTex } from '../room3d/kit.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const _v = new THREE.Vector3();
const BANDS = ['#ef8a6a', '#a9d6f0', '#b8e0b0'];

export function createHub3D() {
  const v = buildVenue('grounds', { noCrowd: true });
  const camera = new THREE.PerspectiveCamera(30, gfx.aspect || W / H, 0.1, 120);
  const slots = new Map();   // dog id -> slot
  let key = '', sel = null, t = 0;
  // a calm photo-studio backdrop behind the dogs (one unlit plane): the busy fair stays outside the card windows
  const bdTex = canvasTex(64, 128, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#fbeedc'); g.addColorStop(0.7, '#f6e2c8'); g.addColorStop(1, '#efd3b4');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const r = c.createRadialGradient(w / 2, h * 0.45, 2, w / 2, h * 0.45, w * 0.9); r.addColorStop(0, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = r; c.fillRect(0, 0, w, h);
  });
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: bdTex, fog: false }));
  backdrop.visible = false; v.scene.add(backdrop);
  const _ray = new THREE.Raycaster(), _pl = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), _n = new THREE.Vector2();
  const atDepth = (px, py, z, out) => { _ray.setFromCamera(_n.set(px / W * 2 - 1, -(py / H) * 2 + 1), camera); _pl.constant = -z; return _ray.ray.intersectPlane(_pl, out); };

  function makeSlot(dog, i) {
    const d3 = createDog3D(dog, { idle: false });
    d3.setAction('sit'); d3.setWag(0.4); d3.setExpression('happy');
    const hh = d3.restAnchor('head', new THREE.Vector3()).y, len = d3.length || 0.6;
    const group = new THREE.Group();
    const r = Math.max(len * 0.42, hh * 0.5), sh = Math.max(0.03, hh * 0.1);
    const stand = makeStand('#fff6ea', BANDS[i % BANDS.length], r, sh);
    const contact = makeContact(r * 2.6, r * 2.6);
    group.add(stand, d3.root, contact);
    d3.root.position.y = sh;
    v.scene.add(group);
    return { id: dog.id, dog, d3, group, stand, contact, hh, len, r, sh, face: i % 2 ? -1 : 1, hopT: 0, barkT: 2 + i };
  }
  function freeSlot(s) { s.d3.dispose(); disposeContact(s.contact); s.stand.geometry.dispose(); s.stand.material.dispose(); s.group.removeFromParent(); }

  const hub = {
    scene: v.scene, camera, venue: v,
    layout(cards, selId) {
      const k = cards.map(c => [c.id, Math.round(c.x), Math.round(c.y), Math.round(c.w), Math.round(c.art), c.dog.breed, c.dog.coat && JSON.stringify(c.dog.coat)].join(',')).join('|') + '|' + H;
      if (k !== key) { key = k; hub.relayout(cards); }
      if (selId !== sel) hub.pick(selId, sel == null);
    },
    relayout(cards) {
      // dogs: add new ones, drop gone ones
      const ids = new Set(cards.map(c => c.id));
      for (const [id, s] of slots) if (!ids.has(id)) { freeSlot(s); slots.delete(id); }
      cards.forEach((c, i) => { if (!slots.has(c.id)) slots.set(c.id, makeSlot(c.dog, i)); });
      // camera: the card art bottoms sit on one ground row
      const gy = cards.length ? cards[0].y + cards[0].art - 8 : H * 0.3;
      const D = 7;
      aim(camera, { D, p: 0.17, gy });
      let lsum = 0, nn = 0;
      let span = 0;
      for (const c of cards) {
        const s = slots.get(c.id);
        const p = groundAt(camera, c.x + c.w / 2, gy, new THREE.Vector3()) || new THREE.Vector3();
        const pxm = pxPerM(camera, p);
        // fit each dog to its window (a puppy a little smaller: it should still read as a puppy)
        const sizeK = 1 - 0.28 * clamp((0.5 - s.hh) / 0.3, 0, 1);
        const tall = (s.hh * 1.16 + s.sh) * pxm, wide = Math.max(s.len * 0.72, s.r * 2.05) * pxm;
        const sc = Math.min((c.art - 12) / tall, (c.w - 12) / wide) * sizeK;
        s.group.position.copy(p); s.group.scale.setScalar(sc);
        s.cardX = c.x + c.w / 2; s.winTop = c.y; s.sc = sc; lsum += Math.log(sc); nn++;
        span = Math.max(span, Math.abs(p.x) + s.len * sc);
      }
      // the backdrop: a little way behind the deepest dog, covering every card window
      if (cards.length) {
        let zmin = 1e9, deep = 0;
        for (const s of slots.values()) { zmin = Math.min(zmin, s.group.position.z); deep = Math.max(deep, (s.len + s.r) * s.sc); }
        const zb = zmin - deep * 0.9 - 0.05;
        const c0 = cards[0], c1 = cards[cards.length - 1];
        const a = atDepth(c0.x - 12, c0.y - 14, zb, new THREE.Vector3()), b = atDepth(c1.x + c1.w + 12, gy + 40, zb, new THREE.Vector3());
        if (a && b) {
          backdrop.visible = true;
          backdrop.scale.set(Math.abs(b.x - a.x), Math.abs(a.y - b.y), 1);
          backdrop.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, zb);
        }
      }
      // the fair behind is built at life size: scale it with the dogs' framing so the two read in proportion
      v.setScale(nn ? Math.exp(lsum / nn) : 1, D, 2.2);
      v.lights.focus(_v.set(0, 0, 0), Math.max(1, span * 1.1));
    },
    pick(id, quiet = false) {
      sel = id;
      for (const s of slots.values()) {
        if (s.id === id) {
          if (!quiet) { s.d3.setAction('jump', { loop: false }); s.hopT = 1.3; s.d3.bark(); }
          else s.d3.setAction('stand');
          s.d3.setExpression('excited'); s.d3.setWag(1);
        } else { s.d3.setAction('sit'); s.d3.setExpression('happy'); s.d3.setWag(0.35); }
      }
    },
    update(dt) {
      t += dt;
      const selS = sel != null ? slots.get(sel) : null;
      const target = selS ? selS.d3.anchor('head', new THREE.Vector3()) : null;
      for (const s of slots.values()) {
        const on = s === selS;
        if (on) {
          if (s.hopT > 0) { s.hopT -= dt; if (s.hopT <= 0 || (s.d3.actionDone && s.d3.action === 'jump')) { s.hopT = 0; s.d3.setAction('stand'); } }
          s.barkT -= dt; if (s.barkT <= 0) { s.barkT = 4 + Math.random() * 4; if (!s.hopT) s.d3.bark(); }
          s.d3.lookAt(camera.position);
        } else s.d3.lookAt(target || camera.position);
        // 3/4 toward the camera, a slow gentle turn back and forth (the picked one faces you more)
        const yaw = s.face * (on ? 0.35 : 0.65) + Math.sin(t * 0.5 + s.face) * 0.06;
        s.d3.root.rotation.y += (yaw - s.d3.root.rotation.y) * Math.min(1, dt * 4);
        s.d3.root.position.y = s.sh;
        s.d3.update(dt, Date.now());
        // a hop never leaves the card's window: past the top, the whole dog is lowered by the overshoot (only ever
        // happens in the air, so it just reads as a slightly smaller hop)
        if (on && s.winTop != null) {
          s.group.updateMatrixWorld(true);
          const hd = s.d3.anchor('head', _v); hd.y += s.hh * 0.3 * (s.sc || 1);
          const row = proj(camera, hd).y, lim = s.winTop + 8;
          if (row < lim) { s.d3.root.position.y = s.sh - (lim - row) / Math.max(1, pxPerM(camera, hd)) / (s.sc || 1); }
        }
        // only the picked dog casts a real shadow (one shadow pass, the others have their soft pool)
        s.d3.root.traverse(o => { if (o.isMesh) o.castShadow = on; });
      }
      v.update(dt, 0.15);
    },
    // logical px of a dog's head (for overlays)
    headPx(id) { const s = slots.get(id); return s ? proj(camera, s.d3.anchor('head', _v)) : null; },
    dispose() { for (const s of slots.values()) freeSlot(s); slots.clear(); backdrop.geometry.dispose(); backdrop.material.dispose(); bdTex.dispose(); backdrop.removeFromParent(); v.dispose(); },
  };
  return hub;
}
