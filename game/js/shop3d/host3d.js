// The one 3D view behind the whole shop. It shows either the street (full screen) or, on the shop pages, small live
// pictures cut into the 2D page, and it photographs item models into little see-through pictures for shelves and badges.
//   const host = createShopHost(() => game.now()); gfx.use(host);
//   host.street(dog)                    -> the street view (made on first use), shown while called each frame
//   host.window(ctx, id, {x,y,w,h,r}, sig, make)   punches a hole in the page and shows make(aspect) there; returns the picture or null
//   host.photo(ctx, key, x, y, w, h, make)         a still, taken once
//   host.item(ctx, id, opts)            -> draws the item picture in 100-unit art space (hooked into drawItemArt)
//   host.plank(ctx, x, y, w)
import { gfx, THREE } from '../gfx/gfx.js';
import { roundRect } from '../ui.js';
import { W, H } from '../config.js';
import { ITEMS } from '../data/items.js';
import { itemMesh, itemView, disposeItem } from './items3d.js';
import { plankMesh } from './counter3d.js';
import { createStreet } from './street3d.js';

const SP = 256, BUDGET = 9, EXPO = 1;                                   // item picture size; milliseconds a frame may spend taking them
const items = new Map();                                      // id -> { c, x, y, w, h, grey, black } ; kept between visits
let board = null;
const FILTER = { grey: 'grayscale(1) brightness(0.86) contrast(0.8) opacity(0.8)', black: 'brightness(0)' };
function filtered(s, how) { if (!s[how]) { const c = document.createElement('canvas'); c.width = s.c.width; c.height = s.c.height; const x = c.getContext('2d'); x.filter = FILTER[how]; x.drawImage(s.c, 0, 0); s[how] = c; } return s[how]; }

export function createShopHost(now = Date.now) {
  const wins = new Map(), photos = new Map(), wanted = new Set(), queue = [], held = [];
  let frame = 0, dead = false, st = null, stSeen = -9, stDog = null;
  const blank = new THREE.Scene(); blank.background = new THREE.Color('#fbe9cf'); const cam0 = new THREE.PerspectiveCamera(30, 1, 0.1, 10);
  // a softly lit empty studio for the item pictures
  const lab = new THREE.Scene(), labCam = new THREE.PerspectiveCamera(16, 1, 0.5, 20);
  const hemi = new THREE.HemisphereLight('#fffaf2', '#d9b795', 1.35), key = new THREE.DirectionalLight('#fff3e0', 2.1); key.position.set(-1.8, 3, 3); lab.add(hemi, key);
  const black = new THREE.Color('#000000'), white = new THREE.Color('#ffffff');
  const onStreet = () => st && frame - stSeen < 2;

  function view(r, x, y, w, h) { const ch = gfx.renderer.domElement.height / r.getPixelRatio(); r.setViewport(x, ch - y - h, w, h); r.setScissor(x, ch - y - h, w, h); }
  function shoot(r, pic, x, y, w, h) { view(r, x, y, w, h); pic.cam.aspect = w / h; pic.cam.updateProjectionMatrix(); r.render(pic.scene, pic.cam); }
  // The canvas has no see-through background, so a picture is taken on black and on white; the difference is its cover.
  function matte(r, cam, pw, ph) {
    const pr = r.getPixelRatio(), el = r.domElement; pw = Math.min(pw, el.width); ph = Math.min(ph, el.height >> 1);
    cam.aspect = pw / ph; cam.updateProjectionMatrix();
    lab.background = black; view(r, 0, 0, pw / pr, ph / pr); r.render(lab, cam);
    lab.background = white; view(r, 0, ph / pr, pw / pr, ph / pr); r.render(lab, cam);
    const t = document.createElement('canvas'); t.width = pw; t.height = ph * 2; const c = t.getContext('2d', { willReadFrequently: true }); c.drawImage(el, 0, 0, pw, ph * 2, 0, 0, pw, ph * 2);
    const A = c.getImageData(0, 0, pw, ph), B = c.getImageData(0, ph, pw, ph).data, a = A.data; let x0 = pw, x1 = 0, y0 = ph, y1 = 0;
    for (let i = 0, n = pw * ph; i < n; i++) {
      const j = i * 4, al = 255 - Math.max(0, Math.min(255, Math.round((B[j] - a[j] + B[j + 1] - a[j + 1] + B[j + 2] - a[j + 2]) / 3)));
      if (al < 4) { a[j] = a[j + 1] = a[j + 2] = a[j + 3] = 0; continue; }
      const q = 255 / al; a[j] *= q; a[j + 1] *= q; a[j + 2] *= q; a[j + 3] = al;
      if (al > 40) { const x = i % pw, y = (i / pw) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    const o = document.createElement('canvas'); o.width = pw; o.height = ph; o.getContext('2d').putImageData(A, 0, 0);
    return { c: o, x: x0, y: y0, w: Math.max(1, x1 - x0 + 1), h: Math.max(1, y1 - y0 + 1) };
  }
  function takeItem(r, id) {
    const g = itemMesh(id), v = itemView(id), b = new THREE.Box3().setFromObject(g), m = b.getCenter(new THREE.Vector3()); g.rotation.y = v.yaw; lab.add(g);
    const d = 4.75; labCam.position.set(0, m.y + Math.sin(v.pitch) * d, Math.cos(v.pitch) * d); labCam.lookAt(0, m.y, 0); labCam.updateMatrixWorld(true);
    items.set(id, matte(r, labCam, SP, SP)); lab.remove(g);
    held.push(g); if (held.length > 5) disposeItem(held.shift());      // the last few stay, so their shaders are not compiled again
  }
  function takePlank(r) {
    const g = plankMesh(); lab.add(g); const cam = new THREE.PerspectiveCamera(5, 10, 0.5, 30), d = 1.03 / (2 * Math.tan(2.5 * Math.PI / 180) * 10); cam.position.set(0, Math.sin(0.42) * d, Math.cos(0.42) * d); cam.lookAt(0, -0.004, 0); cam.updateMatrixWorld(true);
    const pw = Math.min(1040, r.domElement.width); board = matte(r, cam, pw, Math.round(pw / 10)); disposeItem(g);
  }

  const host = {
    get scene() { return onStreet() ? st.scene : blank; },
    get camera() { return onStreet() ? st.camera : cam0; },
    get busy() { return queue.length > 0 || wanted.size > 0 || [...wins.values()].some(o => !o.pic); },
    get wins() { return wins; },
    street(dog) {
      const sig = dog ? [dog.id, dog.collar, dog.headwear, dog.bornAt].join('|') : '';
      if (!st) { st = createStreet({ now, dog }); stDog = sig; } else if (stDog !== sig) { st.setDogDog(dog); stDog = sig; }
      stSeen = frame + 1; return st;
    },
    window(ctx, id, q, sig, make) {
      let o = wins.get(id); if (!o || o.sig !== sig) { if (o && o.pic) o.pic.dispose(); if (o) wins.delete(id); o = { sig, make, pic: null }; wins.set(id, o); }
      o.q = { x: q.x, y: q.y, w: q.w, h: q.h }; o.seen = frame;
      ctx.save(); if (o.drawn) { ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000'; } else ctx.fillStyle = q.blank || '#fbe9cf';
      if (q.r) { roundRect(ctx, q.x, q.y, q.w, q.h, q.r); ctx.fill(); } else ctx.fillRect(q.x, q.y, q.w, q.h); ctx.restore();
      return o.pic;
    },
    photo(ctx, k, x, y, w, h, make) {
      let p = photos.get(k); if (!p) { p = { k, w, h, make, img: null }; photos.set(k, p); queue.push(p); } p.seen = frame;
      if (p.img) ctx.drawImage(p.img, x, y, w, h); else { ctx.fillStyle = '#f7e6cf'; ctx.fillRect(x, y, w, h); } return !!p.img;
    },
    // Drawn round (0, 0) in the art's 100-unit space. Big ones stand on the ground line, small ones sit in the middle of their badge.
    item(ctx, id, { locked, silhouette, stand }) {
      const s = items.get(id); if (!ITEMS[id]) return true; if (!s) { wanted.add(id); return true; }
      const k = (stand ? 86 : 82) / Math.max(s.w, s.h), y = stand ? 45 - (s.y + s.h) * k : -(s.y + s.h / 2) * k;
      if (stand && !silhouette) { ctx.fillStyle = 'rgba(59,42,34,0.16)'; ctx.beginPath(); ctx.ellipse(0, 43.5, Math.max(12, s.w * k * 0.46), 5, 0, 0, Math.PI * 2); ctx.fill(); }
      ctx.drawImage(silhouette ? filtered(s, 'black') : locked ? filtered(s, 'grey') : s.c, -(s.x + s.w / 2) * k, y, s.c.width * k, s.c.height * k); return true;
    },
    // the board's top edge goes at y
    plank(ctx, x, y, w) { if (!board) return false; const k = w / board.w; ctx.drawImage(board.c, x - board.x * k, y - board.y * k, board.c.width * k, board.c.height * k); return true; },
    update(dt) { frame++; if (onStreet()) st.update(dt); for (const o of wins.values()) if (o.pic && frame - o.seen < 3) o.pic.update(dt); },
    render(r) {
      if (dead) return;
      const tone = r.toneMapping, expo = r.toneMappingExposure; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = EXPO; // (keeps whites white and paint colours clear)
      try { host.paint(r); } finally { r.toneMapping = tone; r.toneMappingExposure = expo; }
    },
    paint(r) {
      const k = gfx._css ? gfx._css.cssW / W : 1, auto = r.info.autoReset; r.info.autoReset = false; r.setScissorTest(true);
      const t0 = performance.now(), left = () => performance.now() - t0 < BUDGET; let first = true;
      if (!board) { takePlank(r); first = false; }
      for (const id of wanted) { if (!first && !left()) break; wanted.delete(id); first = false; try { takeItem(r, id); } catch (e) { console.error('item picture', id, e); items.set(id, null); } }
      while (queue.length && (first || left())) {
        const p = queue.shift(); if (frame - p.seen > 3) { photos.delete(p.k); continue; } first = false;
        const pic = p.make(p.w / p.h), pr = r.getPixelRatio(), cw = Math.min(W * k, p.w * k * 2), ch = cw * p.h / p.w; gfx.photograph(() => shoot(r, pic, 0, 0, cw, ch));
        const c = document.createElement('canvas'); c.width = Math.round(cw * pr); c.height = Math.round(ch * pr); c.getContext('2d').drawImage(r.domElement, 0, 0, c.width, c.height, 0, 0, c.width, c.height); p.img = c; pic.dispose();
      }
      r.setScissorTest(false); r.setViewport(0, 0, W * k, H * k); r.info.reset();
      if (onStreet()) r.render(st.scene, st.camera); else { r.setClearColor('#fbe9cf', 1); r.clear(); }
      r.setScissorTest(true);
      for (const [id, o] of wins) {
        if (frame - o.seen > 2) { if (o.pic) o.pic.dispose(); wins.delete(id); continue; }
        if (!o.pic) { if (!first && !left()) continue; first = false; o.pic = o.make(o.q.w / o.q.h); }
        shoot(r, o.pic, o.q.x * k, o.q.y * k, o.q.w * k, o.q.h * k); o.drawn = true;
      }
      if (photos.size > 24) for (const [k2, p] of photos) if (p.img && frame - p.seen > 60) { photos.delete(k2); break; }
      r.setScissorTest(false); r.setViewport(0, 0, W * k, H * k); r.info.autoReset = auto;
    },
    dispose() {
      dead = true; if (st) { st.dispose(); st = null; } for (const o of wins.values()) if (o.pic) o.pic.dispose(); wins.clear(); photos.clear(); queue.length = 0; wanted.clear();
      for (const g of held) disposeItem(g); held.length = 0; hemi.dispose(); key.dispose(); if (gfx.view === host) gfx.use(null);
    },
  };
  return host;
}
