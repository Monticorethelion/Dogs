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

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const _v = new THREE.Vector3();
const BANDS = ['#ef8a6a', '#a9d6f0', '#b8e0b0'];

export function createHub3D() {
  const v = buildVenue('grounds', { noCrowd: true });
  const camera = new THREE.PerspectiveCamera(30, gfx.aspect || W / H, 0.1, 120);
  const slots = new Map();   // dog id -> slot
  let key = '', sel = null, t = 0;
  // each card window is a little lit photo studio: a warm curved sweep (floor rising into a back wall) with a soft glow
  // behind the dog and a gentle vignette, fitted exactly to the window's columns. All windows: ONE unlit mesh.
  const sweepMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const sweep = new THREE.Mesh(new THREE.BufferGeometry(), sweepMat);
  sweep.frustumCulled = false; sweep.visible = false; v.scene.add(sweep);
  const _ray = new THREE.Raycaster(), _pl = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), _n = new THREE.Vector2();
  const atDepth = (px, py, z, out) => { _ray.setFromCamera(_n.set(px / W * 2 - 1, -(py / H) * 2 + 1), camera); _pl.constant = -z; return _ray.ray.intersectPlane(_pl, out); };
  const TINTS = ['#ffe4cf', '#ffe9c4', '#f9e0d6'];
  function buildSweep(cards, zd, deep) {
    const P = [], C = [], I = [], col = new THREE.Color(), wall = new THREE.Color(), floor = new THREE.Color('#efcfa6'), glow = new THREE.Color('#fff7e8');
    const q = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    cards.forEach((c, ci) => {
      const cx = c.x + c.w / 2;
      const zf = (groundAt(camera, cx, c.y + c.art + 10, q) || q.set(0, 0, zd + 0.5)).z;
      const zb = zd - deep, rc = Math.max(0.05, deep * 0.6), zw = zb - rc;
      const top = atDepth(cx, c.y - 10, zw, a); const yt = Math.max(rc + 0.05, top ? top.y : 2);
      // profile: floor (front -> back), a quarter-round cove, the wall up past the window top
      const prof = [];
      for (let i = 0; i <= 3; i++) prof.push([0, zf + (zb - zf) * i / 3, 0]);
      for (let i = 1; i <= 5; i++) { const t = i / 5 * Math.PI / 2; prof.push([rc - Math.cos(t) * rc, zb - Math.sin(t) * rc, i / 5]); }
      for (let i = 1; i <= 4; i++) prof.push([rc + (yt - rc) * i / 4, zw, 1]);
      wall.set(TINTS[ci % TINTS.length]);
      const NU = 8, base = P.length / 3;
      prof.forEach(([y, z, w], j) => {
        const row = proj(camera, q.set(0, y, z)).y;
        const l = atDepth(c.x - 1, row, z, a), r = atDepth(c.x + c.w + 1, row, z, b);
        const xl = l ? l.x : -1, xr = r ? r.x : 1;
        const vy = clamp((row - c.y) / Math.max(1, c.art), 0, 1); // 0 top .. 1 bottom of the window
        for (let i = 0; i <= NU; i++) {
          const u = i / NU;
          P.push(xl + (xr - xl) * u, y, z);
          col.copy(floor).lerp(wall, w);
          // a soft glow behind the dog (centre, lower middle), darker toward the corners and the top
          const dx = (u - 0.5) * 2, dy = (vy - 0.62) * 1.8, gl = Math.max(0, 1 - (dx * dx + dy * dy));
          col.lerp(glow, gl * 0.55);
          const vig = 1 - 0.16 * dx * dx - 0.14 * Math.pow(1 - vy, 2);
          col.multiplyScalar(vig);
          C.push(col.r, col.g, col.b);
        }
        if (j) for (let i = 0; i < NU; i++) { const p0 = base + (j - 1) * (NU + 1) + i, p1 = p0 + NU + 1; I.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1); }
      });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setIndex(I);
    sweep.geometry.dispose(); sweep.geometry = g; sweep.visible = cards.length > 0;
  }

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
      // the horizon stays 62 px above the dogs' feet on every phone: any closer and the camera sinks to the lawn (or
      // under it), and the sky's pale blue shows below the dogs
      const p = Math.atan(Math.tan(camera.fov * Math.PI / 360) * (1 - 2 * (gy - 62) / H));
      aim(camera, { D, p, gy });
      let lsum = 0, nn = 0;
      let span = 0;
      for (const c of cards) {
        const s = slots.get(c.id);
        const p = groundAt(camera, c.x + c.w / 2, gy, new THREE.Vector3()) || new THREE.Vector3();
        const pxm = pxPerM(camera, p);
        // fit each dog to its window (a puppy a little smaller: it should still read as a puppy)
        // the dog fills its window (standing, ears included; a puppy only a touch smaller so it still reads young)
        const sizeK = 1 - 0.12 * clamp((0.5 - s.hh) / 0.3, 0, 1);
        const tall = (s.hh * 1.1 + s.sh) * pxm, wide = Math.max(s.len * 0.8, s.r * 2.05) * pxm;
        const sc = Math.min((c.art - 10) / tall, (c.w - 10) / wide) * sizeK;
        s.group.position.copy(p); s.group.scale.setScalar(sc);
        s.cardX = c.x + c.w / 2; s.winTop = c.y; s.sc = sc; lsum += Math.log(sc); nn++;
        span = Math.max(span, Math.abs(p.x) + s.len * sc);
      }
      // the studio sweeps: a little way behind the deepest dog, filling every card window
      if (cards.length) {
        let zmin = 1e9, deep = 0;
        for (const s of slots.values()) { zmin = Math.min(zmin, s.group.position.z); deep = Math.max(deep, (s.len + s.r) * s.sc); }
        buildSweep(cards, zmin, deep * 0.9 + 0.05);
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
      for (const s of slots.values()) {
        const on = s === selS;
        if (on) {
          // the picked dog stands proud, tail going, with a happy little hop (and a bark) every few seconds
          if (s.hopT > 0) { s.hopT -= dt; if (s.hopT <= 0 || (s.d3.actionDone && s.d3.action === 'jump')) { s.hopT = 0; s.d3.setAction('stand'); s.nextHop = 2.6 + Math.random() * 1.5; } }
          else if ((s.nextHop = (s.nextHop ?? 2.5) - dt) <= 0) { s.d3.setAction('jump', { loop: false }); s.hopT = 1.3; s.nextHop = 99; }
          else if (s.d3.action !== 'stand' && !s.hopT) s.d3.setAction('stand');
          s.barkT -= dt; if (s.barkT <= 0) { s.barkT = 4 + Math.random() * 4; if (!s.hopT) s.d3.bark(); }
          s.d3.setWag(1);
          s.d3.lookAt(camera.position);
        } else {
          // the others sit relaxed, looking out at you (just a glance toward the picked one, never a craned neck)
          if (selS) { selS.d3.anchor('head', _v); _v.lerp(camera.position, 0.8); _v.y = Math.max(_v.y, camera.position.y * 0.6); s.d3.lookAt(_v); }
          else s.d3.lookAt(camera.position);
        }
        // 3/4 toward the camera, a slow gentle turn back and forth (the picked one faces you more)
        const yaw = s.face * (on ? 0.3 : 0.42) + Math.sin(t * 0.5 + s.face) * 0.06;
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
    dispose() { for (const s of slots.values()) freeSlot(s); slots.clear(); sweep.geometry.dispose(); sweepMat.dispose(); sweep.removeFromParent(); v.dispose(); },
  };
  return hub;
}
