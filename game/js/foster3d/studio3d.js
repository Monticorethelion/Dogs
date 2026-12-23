// 3D pictures for the foster centre's cards. One gfx view draws every picture:
//   const st = createStudio();  gfx.use(st)
//   each frame, from the scene's draw(ctx):
//     st.window(ctx, id, { x, y, w, h, r }, spec)   a live little 3D window (a hole is cut in the 2D canvas over it)
//     st.photo(ctx, key, x, y, w, h, spec)          a still photograph (rendered once, kept while the studio lives)
//   st.dispose()
// spec: { set, home?, dog, at?, pose, expression?, wag?, yaw?, people?: [member...], pets?: [kind...], mari?, wave?, close?, bust?, headroom?, frameH?, lookOut?, key? }
// Pictures that are not asked for again are freed. At most one new picture is built per frame, so opening a tab never freezes.
import { gfx, THREE } from '../gfx/gfx.js';
import { W, H } from '../config.js';
import { roundRect } from '../ui.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { makeContacts } from '../contest3d/venue3d.js';
import { makeSet } from './sets3d.js';
import { makeMember, makeMari, makePet, KID } from './family3d.js';

const _v = new THREE.Vector3();
const PHOTO_MAX = 24, FOV = 26, TAN = Math.tan(FOV * Math.PI / 360);
const clampLean = x => Math.max(-0.05, Math.min(0.05, x * 0.08)); // heads together
const LOW = new Set(['lie', 'sleep', 'belly', 'roll', 'playdead', 'crawl']);

// Builds one picture: a set with a dog and / or people in it, and a camera that frames them for the given aspect.
export function compose(spec, aspect) {
  const set = makeSet(spec.set, { home: spec.home || null });
  const cam = new THREE.PerspectiveCamera(FOV, aspect, 0.05, 90), now = spec.at ?? Date.now();
  const pools = makeContacts(8); set.scene.add(pools.mesh); let np = 0;
  const people = (spec.people || []).map(makeMember), pets = (spec.pets || []).slice(0, 2).map((k, i) => makePet(k, i));
  if (spec.mari) people.push(makeMari());
  let d3 = null, x0 = 1e9, x1 = -1e9, top = 0;
  const pose = spec.pose || 'sit', low = LOW.has(pose);
  const span = (x, w, h) => { x0 = Math.min(x0, x - w / 2); x1 = Math.max(x1, x + w / 2); top = Math.max(top, h); };
  if (spec.dog) {
    d3 = createDog3D(spec.dog, { now, lod: people.length ? 1 : 0, idle: false, gear: true, shadows: false });
    d3.setAction(spec.dog.need === 'cart' && pose === 'sit' ? 'stand' : pose); d3.setExpression(spec.expression || 'happy'); d3.setWag(spec.wag ?? 0.7);
  }
  // people in a row behind, the smallest at the sides of the dog; the dog in front, turned a little to the camera
  const gap = 0.56; let px = 0; const xs = people.map((p, i) => { const w = gap * (0.45 + 0.55 * p.s); const x = px + w / 2; px += w; return x; });
  const pw = px, dl = d3 ? d3.length : 0, dh = d3 ? d3.height : 0, yaw = spec.yaw ?? (people.length ? 0.75 : 0.55);
  const pcx = people.length && d3 ? 0.12 + dl * 0.2 : 0;
  people.forEach((p, i) => {
    const x = xs[i] - pw / 2 + pcx, z = d3 ? -0.42 - dl * 0.25 + (p.s <= KID ? 0.22 : 0) : (p.s <= KID ? 0.2 : 0);
    p.root.position.set(x, 0, z); p.root.rotation.y = -x * 0.18; p.wave = spec.wave && i % 2 === 0 ? 0.74 : 0; if (people.length > 1) p.root.rotation.z = clampLean(x); set.scene.add(p.root); pools.set(np++, x, z, 0.62 * p.s, 0.5 * p.s); span(x, 0.62 * p.s, p.h + 0.04);
  });
  // somebody small (or the only grown-up) kneels to hold the dog; the others lean in, and every second one waves
  let kn = null;
  if (d3 && people.length) { kn = people.find(p => p.s <= KID) || (people.length === 1 ? people[0] : null); people.forEach((p, i) => { p.root.rotation.z = p === kn ? 0 : clampLean(xs[i] - pw / 2); if (p !== kn && spec.wave && i % 2 === 0) p.wave = 0.74; }); }
  const dx = people.length ? pcx - pw / 2 - dl * 0.08 : 0;
  if (d3) {
    d3.root.position.set(dx, 0, people.length ? 0.28 : 0); d3.root.rotation.y = yaw; set.scene.add(d3.root); d3.root.updateMatrixWorld(true);
    pools.set(np++, dx, people.length ? 0.28 : 0, dl * (low ? 1.15 : 0.95), dl * 0.8);
    for (let i = 0; i < 34; i++) d3.update(1 / 20, now);
    const hd = d3.anchor('head', new THREE.Vector3()), rm = d3.anchor('rump', new THREE.Vector3()), ns = d3.anchor('nose', new THREE.Vector3()), bk = d3.anchor('back', new THREE.Vector3());
    const wide = dh * 0.2, y = Math.max(hd.y, bk.y) + dh * 0.28;
    span((hd.x + ns.x) / 2, wide * 2, y); span(rm.x, wide * 2, y); span(hd.x, dh * 0.7, y);
  }
  if (kn) {
    const bk = d3.anchor('back', new THREE.Vector3()), side = dx - dl * 0.45 - 0.3 * kn.s; kn.root.position.set(side, 0, 0.1); kn.root.rotation.y = 0.95; kn.wave = 0; kn.pose = 'crouch';
    kn.pet = kn.leashArm = 1; kn.petTarget = kn.leashTarget = bk; pools.set(people.indexOf(kn), side, 0.1, 0.6 * kn.s, 0.6 * kn.s); span(side, 0.6 * kn.s, kn.h * 0.8);
  }
  pets.forEach((p, i) => { const x = (d3 ? x1 : pw / 2 + 0.05) + (people.length ? -0.1 : 0.12) + i * 0.24; p.root.position.set(x, 0, 0.3); p.root.rotation.y = -0.35; set.scene.add(p.root); pools.set(np++, x, 0.3, 0.3, 0.3); span(x, 0.24, 0.3); });
  if (!top) { top = 1.4; x0 = -1; x1 = 1; }
  let cx = (x0 + x1) / 2, bw = x1 - x0, cy = top * 0.48;
  if (spec.close && d3) { const hd = d3.anchor('head', _v); cx = hd.x; cy = hd.y - dh * 0.22; top = dh * 1.05; bw = dh * 1.1; }
  if (spec.bust && people.length) { const hy = people[0].h; cy = hy * 0.84; top = hy * 0.4; bw = 0.4; cx = 0; }
  if (spec.frameH) { top = spec.frameH; cy = top * 0.46; }
  if (spec.headroom) { cy = top * (0.48 + spec.headroom / 2); top *= 1 + spec.headroom; } // space above for a name plaque
  const dist = Math.max(top * 1.16 / 2 / TAN, bw * 1.12 / 2 / TAN / aspect) + 0.12;
  const pitch = people.length ? 0.07 : 0.13;
  cam.position.set(cx, cy + Math.sin(pitch) * dist, Math.cos(pitch) * dist + (people.length ? 0 : 0.05)); cam.lookAt(cx, cy, 0); cam.updateMatrixWorld();
  if (d3) d3.lookAt(spec.lookOut ? null : new THREE.Vector3(cam.position.x, cam.position.y - dist * 0.26, cam.position.z)); // chin a little down: seen from above the lips smile
  let t = 0;
  const pic = {
    scene: set.scene, cam, d3, people, set, spec, aspect,
    update(dt) {
      t += dt; set.update(dt); people.forEach((p, i) => { if (p.wave) p.wave = Math.max(0.001, Math.min(0.74, Math.sin(t * 0.7 + 1) * 3)); p.update(dt, 0); }); for (const p of pets) p.update(dt);
      if (d3) { const s = pic.spec; if (s.expression) d3.setExpression(s.expression); if (s.wag != null) d3.setWag(s.wag); d3.update(dt, s.at ?? gfxNow()); }
    },
    dispose() { if (d3) { d3.root.removeFromParent(); d3.dispose(); } for (const p of people) p.dispose(); for (const p of pets) p.dispose(); pools.dispose(); set.dispose(); },
  };
  for (let i = 0; i < 3; i++) pic.update(1 / 30);
  return pic;
}
let gfxNow = () => Date.now();

export function createStudio(now = null) {
  if (now) gfxNow = now;
  const wins = new Map(), photos = new Map(), queue = [];
  let frame = 0, dead = false;
  const blank = new THREE.Scene(); blank.background = new THREE.Color('#fde6cc');
  const cam0 = new THREE.PerspectiveCamera(30, 1, 0.1, 10);
  const sigOf = s => [s.set, s.home, s.dog && s.dog.id, s.pose, s.at != null ? Math.round(s.at / 36e5) : '', s.close ? 1 : 0, (s.people || []).length, s.mari ? 1 : 0, s.key || ''].join('|');
  // draw one picture into a CSS-pixel rectangle of the canvas (y down)
  function shoot(r, pic, x, y, w, h) {
    const ch = gfx.renderer.domElement.height / r.getPixelRatio();
    r.setViewport(x, ch - y - h, w, h); r.setScissor(x, ch - y - h, w, h);
    pic.cam.aspect = w / h; pic.cam.updateProjectionMatrix(); r.render(pic.scene, pic.cam);
  }
  const st = {
    scene: blank, camera: cam0,
    window(ctx, id, q, spec) {
      let o = wins.get(id); const sig = sigOf(spec);
      if (!o || o.sig !== sig) { if (o && o.pic) o.pic.dispose(); o = { sig, pic: null }; wins.set(id, o); }
      o.spec = spec; if (o.pic) o.pic.spec = spec; o.q = { x: q.x, y: q.y, w: q.w, h: q.h }; o.seen = frame;
      ctx.save();
      if (o.pic && o.drawn) { ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000'; }
      else ctx.fillStyle = '#fbe3c6'; // still being built: a warm blank card for a frame or two
      if (q.r) { roundRect(ctx, q.x, q.y, q.w, q.h, q.r); ctx.fill(); } else ctx.fillRect(q.x, q.y, q.w, q.h);
      ctx.restore();
      return o.drawn ? o.pic : null;
    },
    photo(ctx, key, x, y, w, h, spec) {
      let p = photos.get(key);
      if (!p) { p = { key, w, h, spec, img: null }; photos.set(key, p); queue.push(p); }
      p.seen = frame;
      if (p.img) { ctx.drawImage(p.img, x, y, w, h); p.a = Math.min(1, (p.a || 0) + 0.12); if (p.a < 1) { ctx.fillStyle = `rgba(255,244,226,${1 - p.a})`; ctx.fillRect(x, y, w, h); } } // it "develops"
      else { ctx.fillStyle = '#f7e6cf'; ctx.fillRect(x, y, w, h); }
      return !!p.img;
    },
    pic(id) { const o = wins.get(id); return o && o.pic; },
    get busy() { return queue.length > 0 || [...wins.values()].some(o => !o.pic); },
    update(dt) { frame++; for (const o of wins.values()) if (o.pic && frame - o.seen < 3) o.pic.update(dt); },
    render(r) {
      if (dead) return;
      const k = gfx._css ? gfx._css.cssW / W : 1, auto = r.info.autoReset; r.info.autoReset = false; r.info.reset();
      r.setScissorTest(false); r.setViewport(0, 0, W * k, H * k); r.setClearColor('#fde6cc', 1); r.clear();
      r.setScissorTest(true);
      let built = false;
      while (queue.length && !built) { // photographs first: rendered in a corner of the canvas and copied off it at once
        const p = queue.shift(); if (frame - p.seen > 3) { photos.delete(p.key); continue; }
        built = true;
        try {
          const pic = compose(p.spec, p.w / p.h), cw = Math.min(W * k, p.w * k * 1.0), chh = cw * p.h / p.w;
          gfx.photograph(() => shoot(r, pic, 0, 0, cw, chh));
          const pr = r.getPixelRatio(), c = document.createElement('canvas'); c.width = Math.max(2, Math.round(cw * pr)); c.height = Math.max(2, Math.round(chh * pr));
          c.getContext('2d').drawImage(r.domElement, 0, 0, c.width, c.height, 0, 0, c.width, c.height); p.img = c; pic.dispose();
        } catch (e) { console.error('foster photo', e); }
        r.setScissorTest(false); r.setViewport(0, 0, W * k, H * k); r.clear(); r.setScissorTest(true);
      }
      for (const [id, o] of wins) {
        if (frame - o.seen > 2) { if (o.pic) o.pic.dispose(); wins.delete(id); continue; }
        if (!o.pic) { if (built) continue; built = true; o.pic = compose(o.spec, o.q.w / o.q.h); }
        shoot(r, o.pic, o.q.x * k, o.q.y * k, o.q.w * k, o.q.h * k); o.drawn = true;
      }
      if (photos.size > PHOTO_MAX) for (const [key, p] of photos) if (p.img && frame - p.seen > 60) { photos.delete(key); if (photos.size <= PHOTO_MAX) break; }
      r.setScissorTest(false); r.setViewport(0, 0, W * k, H * k); r.info.autoReset = auto;
    },
    dispose() { dead = true; for (const o of wins.values()) if (o.pic) o.pic.dispose(); wins.clear(); photos.clear(); queue.length = 0; if (gfx.renderer) gfx.renderer.setScissorTest(false); },
  };
  return st;
}
