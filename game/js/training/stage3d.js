// Trick School 3D stage: the backyard, the active dog (dog3d), a steady 3/4 camera, and the mapping between the
// scene's 2D bookkeeping (training.js keeps the dog's place as a logical x on the screen, a facing, a pose and lure
// state) and the 3D world. All overlays (signs, bubbles, sparkles, lure rings) are placed from projected anchors.
//
//   const s = createStage();               // builds the yard, calls gfx.use()
//   s.ensureDog(dog); s.setLayout({ ground, dogH, maxW, pitch })   (logical px; called every frame by the scene)
//   s.homeX(facing)  s.roomFor(x, dir)     layout x where the dog is centred / free room to the screen edge
//   s.sync(dt, a, o)                        drive the dog from the 2D anim state `a` (see training.js newAnim)
//   s.standBox() s.liveBox()                projected boxes {x,y,w,h}: standing pose at the dog's place / live pose
//   s.px(name) / s.headPx() s.eyePx() s.mouthPx() s.pawPx(side) s.pawHighPx() s.centerPx() s.rootPx()
//   s.worldAt(p)                            logical point -> world point on a plane just in front of the dog's head
//   s.setTreat(p | null)                    the 3D treat held at a logical point (the lure)
//   s.dispose()
import { gfx, THREE } from '../gfx/gfx.js';
import { W, H } from '../config.js';
import { createDog3D } from '../dog3d/dog3d.js';
import { ONE_SHOTS } from '../dog3d/anim.js';
import { buildYard3D } from './yard3d.js';

const FOV = 30, TANV = Math.tan(FOV * Math.PI / 360);
const TAU = Math.PI * 2;
const TURN_STILL = 0.55, TURN_MOVE = 0.26, TURN_FLAT = 0.42, TURN_PAW = 0.5, TURN_HIGH = 0.6, TURN_BEG = 0.45; // how far the dog is turned from profile toward the camera (rad)
const PTS = ['head', 'nose', 'tail', 'back', 'belly', 'chest', 'pawL', 'pawR', 'pawHL', 'pawHR', 'collar', 'mouth', 'chin'];
export const POSE_ACT = { stand: 'stand', walk: 'stand', sit: 'sit', lie: 'lie', beg: 'beg', bow: 'bow', playdead: 'playdead', shake: 'shake', jump: 'stand', roll: 'lie', spin: 'stand' };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _ndc = new THREE.Vector2(), _plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const _ray = new THREE.Raycaster(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1);

export function createStage() {
  const yard = buildYard3D();
  const camera = new THREE.PerspectiveCamera(FOV, gfx.aspect || W / H, 0.03, 60);
  const baseCam = new THREE.PerspectiveCamera(FOV, gfx.aspect || W / H, 0.03, 60);
  const st = {
    d3: null, dogId: null, key: null, local: [], hh: 0.5, len: 0.6,
    base: null, layKey: '', live: { D: 2, ty: 0.5, cx: 0, tx: 0, tz: 0 }, liveInit: false,
    heading: Math.PI / 2 - TURN_STILL, wx: 0, vS: 0, lastAct: null, lastSide: null, lastMotion: null, crawlT: 0, barkWas: false,
    pawRest: null, checkT: 0, treatOn: false,
  };
  gfx.use({ scene: yard.scene, camera });

  function placeCam(cam, D, ty, p, cx, tz = 0, tyOff = 0) {
    cam.aspect = gfx.aspect || W / H; cam.updateProjectionMatrix();
    cam.position.set(cx, ty + tyOff + Math.sin(p) * D, tz + Math.cos(p) * D);
    cam.lookAt(cx, ty + tyOff, tz);
    cam.updateMatrixWorld();
  }
  // ground row: the root at (x, 0, 0) projects to logical y = gy (exact for a camera looking at (cx, ty, 0))
  function tyFor(D, p, gy) {
    const n0 = 1 - 2 * gy / H;
    return n0 * TANV * D / (-Math.cos(p) - n0 * TANV * Math.sin(p));
  }
  function project(cam, v, out = {}) {
    _v2.copy(v).project(cam);
    out.x = (_v2.x + 1) / 2 * W; out.y = (1 - _v2.y) / 2 * H; out.behind = _v2.z > 1;
    return out;
  }
  // standing points (root space) -> transformed by heading at world x, projected with cam -> box
  function boxOf(cam, wx, heading, scaleY = 1) {
    _q.setFromAxisAngle(_v.set(0, 1, 0), heading);
    _m.compose(_v.set(wx, 0, 0), _q, _s.set(1, scaleY, 1));
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const q = {};
    for (const p of st.local) { project(cam, _v.copy(p).applyMatrix4(_m), q); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    const h = y1 - y0, w = x1 - x0, pt = h * 0.12, ps = w * 0.05;
    return { x: x0 - ps, y: y0 - pt, w: w + ps * 2, h: h + pt };
  }
  const stillHeading = (f) => f * (Math.PI / 2 - TURN_STILL);

  // Stable dog dimensions: the anchors of the REST pose (no animation, wag, look or blend state), so the framing is the
  // same on every visit. st.local: the standing outline; envelopes: room every trick needs (root space, see envPts).
  function measure() {
    const d3 = st.d3;
    st.local = PTS.map(n => d3.restAnchor(n, new THREE.Vector3()));
    st.local.push(new THREE.Vector3(0, 0, 0));
    st.hh = Math.max(...st.local.map(p => p.y));
    st.len = d3.length || 0.6;
    // the middle of the whole dog (rump to nose tip): spins turn about it
    st.cz = (d3.restAnchor('nose', new THREE.Vector3()).z + d3.restAnchor('rump', new THREE.Vector3()).z) / 2;
    st.rump = d3.restAnchor('rump', new THREE.Vector3());
    st.low0 = Math.min(...['belly', 'chest', 'rump'].map(n => d3.restAnchor(n, _v).y)); // (contact shadow fades above this)
    st.key = d3.info && d3.info.key;
    st.layKey = ''; st.pawRest = null;
  }
  // Envelope of every pose any trick can take, in root space (units: the rest head-top height hh), so ONE framing per
  // dog fits every trick (the camera never zooms between tricks). Measured over all tricks for small / medium / big
  // dogs (whole skin, ears and tail included): lying on the side or rolling reaches ~0.46 hh to either side; sitting up
  // (beg, high five) and prick ears ~1.2 hh up (the jump goes ~1.45 hh: the camera tilts up gently with it, see sync); nose / tail stay near their rest reach; an in-place
  // spin (curled tight) sweeps a circle around the body centre. Moving tricks (crawl, back up) are not in it: they get
  // a travel that fits the room left on screen (and a slow pan if they still need it).
  function envPts() {
    const H = st.hh, nz = st.local[1].z, tz = st.local[2].z, out = [];
    const z0 = Math.min(tz, -0.3 * H) - 0.04 * H, z1 = nz + 0.05 * H;
    for (const x of [-0.2 * H, 0.2 * H]) for (const y of [0, 1.28 * H]) for (const z of [z0, nz]) out.push(new THREE.Vector3(x, y, z));
    // (rolled onto its side / back the legs and back reach out sideways, low: toward the camera at the flat heading)
    for (const x of [-0.42 * H, 0.42 * H]) for (const z of [z0 * 0.7, nz * 0.7]) out.push(new THREE.Vector3(x, 0, z));
    // (a long tail wagging or trailing sweeps out behind and to the sides of the rump by about its length)
    if (st.rump) { const r = st.rump, tl = r.distanceTo(st.local[2]) * 0.9;
      for (const a of [-1.2, -0.6, 0, 0.6, 1.2]) out.push(new THREE.Vector3(r.x + Math.sin(a) * tl, r.y, r.z - Math.cos(a) * tl)); }
    // (rolling, the head swings out past the nose line, low: big-eared puppies reach furthest)
    for (const x of [-0.3 * H, 0.3 * H]) out.push(new THREE.Vector3(x, 0.25 * H, nz + 0.1 * H));
    const cz = st.cz || 0, r = Math.max(cz - z0, z1 - cz) * 0.8; // (the spinning dog curls round tight: head and tail come in)
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; for (const y of [0, 1.2 * H]) out.push(new THREE.Vector3(Math.sin(a) * r, y, cz + Math.cos(a) * r)); }
    return out;
  }
  const HEADS = [TURN_STILL, TURN_FLAT, TURN_PAW, TURN_HIGH];
  // projected box of the envelope at world x (union over the headings tricks use)
  function boxPts(cam, pts, wx, f = 1) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const q = {};
    for (const t of HEADS) {
      _q.setFromAxisAngle(_v.set(0, 1, 0), f * (Math.PI / 2 - t));
      _m.compose(_v.set(wx, 0, 0), _q, _s.set(1, 1, 1));
      for (const p of pts) { project(cam, _v.copy(p).applyMatrix4(_m), q); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  // Fit: camera distance D and ground row gy so the envelope sits inside [top, bottom] and the screen width (logical px),
  // D >= D0, the ground row no lower than the preferred one.
  const MARGIN = 6, ENV_W = 1.12, TAIL_K = 0.5;
  function fitEnv(D0, p, gy0, top, bottom, pts, fill = false) {
    let D = D0, gy = gy0;
    for (let i = 0; i < 12; i++) {
      placeCam(baseCam, D, tyFor(D, p, gy), p, 0);
      const b = boxPts(baseCam, pts, 0);
      // (the envelope is a conservative union over headings: the real tricks stay ~25% narrower, measured, and any
      // overshoot is caught by the live camera's gentle pan, see sync)
      const room = bottom - top, roomW = (W - 2 * MARGIN) * ENV_W;
      const k = Math.max(b.h / room, b.w / roomW);
      if (st.dbgFit) st.dbgFit.push([i, +D.toFixed(2), Math.round(gy), Math.round(b.x), Math.round(b.y), Math.round(b.w), Math.round(b.h), +k.toFixed(2)]);
      if (k > 1 || (fill && k < 0.97)) { D *= k * 1.01; continue; } // (fill: as big as fits, both ways)
      if (b.y + b.h > bottom) gy -= b.y + b.h - bottom;
      else if (b.y < top) {
        if (gy >= gy0 - 0.5) { D *= (gy0 - top) / Math.max(1, gy0 - b.y) * 1.01; continue; } // (the ground row cannot drop: pull back)
        gy = Math.min(gy0, gy + top - b.y);
      } else break;
    }
    return { D, gy };
  }

  const s = {
    yard, camera, st,
    get d3() { return st.d3; },
    ensureDog(dog) {
      if (!dog) return null;
      if (st.d3 && st.dogId === dog.id) return st.d3;
      if (st.d3) { st.d3.dispose(); st.d3 = null; }
      const d3 = createDog3D(dog, { idle: false });
      d3.setAction('stand');
      yard.scene.add(d3.root);
      st.d3 = d3; st.dogId = dog.id; st.lastAct = 'stand'; st.lastMotion = null; st.liveInit = false;
      measure();
      return d3;
    },
    // Base framing for the layout: ground row gy, standing dog height target (px) and max width (px). The dog's place
    // (layout x) maps to world x through this base camera, so the live camera can reframe without moving the dog.
    setLayout(o) {
      if (!st.d3) return;
      const key = [o.ground, o.dogH, o.maxW, o.top, o.bottom, H, st.key, o.fill ? 1 : 0].map(v => typeof v === 'number' ? Math.round(v) : v).join('|') + '|' + (o.pitch || 0).toFixed(3);
      if (key === st.layKey) return;
      st.layKey = key;
      const p = o.pitch ?? 0.2;
      // yard scale: a cosy yard for small dogs, full size for big ones
      const ws = clamp(Math.pow(st.hh / 0.8, 0.5), 0.45, 1.15); // (a small dog in a slightly roomier yard: it reads small)
      yard.setScale(ws);
      // standing size target (dogH tall, maxW wide), then pull back / lift until every trick fits the free area
      let D = st.hh * 1.12 * H / (2 * TANV * o.dogH) * (o.fill ? 0.5 : 1); // (fill: as big as every trick allows)
      for (let i = 0; i < (o.fill ? 0 : 4); i++) {
        placeCam(baseCam, D, tyFor(D, p, o.ground), p, 0);
        const b = boxOf(baseCam, 0, stillHeading(1));
        D *= Math.max(b.h / o.dogH, b.w / o.maxW);
      }
      const top = o.top ?? 0, bottom = o.bottom ?? H;
      st.env = envPts();
      st.dbgFit = []; st.dbgIn = [+D.toFixed(2), Math.round(o.ground), top, bottom, +st.hh.toFixed(3)];
      const fit = fitEnv(D, p, o.ground, top, bottom, st.env, !!o.fill);
      // small dogs are framed a little smaller than big ones (a puppy should not look as big as an adult lab); the
      // ground row stays where the fit put it
      const sizeK = 1 + 0.35 * clamp((0.45 - st.hh) / 0.25, 0, 1);
      D = fit.D * sizeK;
      const gy = fit.gy;
      { placeCam(baseCam, D, tyFor(D, p, gy), p, 0); const b = boxOf(baseCam, 0, stillHeading(1)); st.dbgIn.push(Math.round(b.w), Math.round(b.h)); }
      const ty = tyFor(D, p, gy);
      placeCam(baseCam, D, ty, p, 0);
      const depth = D + ty * Math.sin(p);
      const prev = st.base;
      st.base = { D, ty, p, depth, ground: gy, ws, top, bottom };
      // the mat sits under the dog's home spot, props around it
      const hx = s.homeX(1), wx = s.wxOf(hx);
      _q.setFromAxisAngle(_v.set(0, 1, 0), stillHeading(1));
      const c = new THREE.Vector3(); for (const n of [6, 7, 8, 9]) c.add(_v.copy(st.local[n]).applyQuaternion(_q)); c.multiplyScalar(0.25);
      const r = Math.max(st.len * 0.78, st.hh * 0.95);
      yard.mat.position.set(wx + c.x, 0.003, c.z); yard.mat.scale.setScalar(r * 2);
      yard.placeProps(wx + c.x, r);
      if (!prev || Math.abs(prev.D - D) / D > 0.04 || Math.abs(prev.ground - gy) > 6 || !st.liveInit) s.snapCam();
    },
    get groundY() { return st.base ? st.base.ground : H * 0.7; },
    snapCam() { const b = st.base; if (!b) return; Object.assign(st.live, { D: b.D, ty: b.ty, cx: 0, tx: 0, tz: 0 }); st.liveInit = true; s.applyCam(); },
    applyCam() { const b = st.base, L = st.live; if (!b) return; placeCam(camera, L.D, L.ty, b.p, L.cx + L.tx, L.tz); },
    // layout x <-> world x (base camera, on the ground line z = 0)
    wxOf(px) { const b = st.base; if (!b) return 0; return (px / W * 2 - 1) * b.depth * TANV * (gfx.aspect || W / H); },
    pxOf(wx) { const b = st.base; if (!b) return W / 2; return (wx / (b.depth * TANV * (gfx.aspect || W / H)) + 1) / 2 * W; },
    // layout x that centres the standing dog (whole body) on screen, facing f
    homeX(f = 1) {
      if (!st.d3 || !st.base) return W / 2;
      // centre the envelope of every trick (so a spin, a roll or a jump never leaves the screen on either side)
      const b = boxPts(baseCam, st.env || envPts(), 0, f), c = b.x + b.w / 2;
      // (a long tail wags out past the envelope behind the dog: sit a little forward of centre to give it room)
      const tl = st.rump ? st.rump.distanceTo(st.local[2]) : 0, pxm = W / (2 * st.base.depth * TANV * (gfx.aspect || W / H));
      return W / 2 - (c - W / 2) + f * clamp((tl - 0.3 * st.hh) * pxm * TAIL_K, 0, 40);
    },
    roomFor(x, dir) {
      if (!st.d3 || !st.base) return 0;
      const b = boxOf(camera, s.wxOf(x), st.heading); // (live camera: the room actually left on screen right now)
      return Math.max(0, dir > 0 ? W - 8 - (b.x + b.w) : b.x - 8);
    },
    standBox() { if (!st.d3) return { x: W / 2 - 80, y: H / 2, w: 160, h: 160 }; return boxOf(camera, st.d3.root.position.x, st.heading); },
    liveBox() {
      const d3 = st.d3; if (!d3) return { x: W / 2 - 80, y: H / 2, w: 160, h: 160 };
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const q = {};
      for (const n of PTS) { project(camera, d3.anchor(n, _v), q); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
      project(camera, _v.copy(d3.root.position), q); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y);
      const h = y1 - y0, w = x1 - x0, pad = Math.max(10, Math.min(w, h) * 0.12);
      return { x: x0 - pad, y: y0 - pad * 1.4, w: w + pad * 2, h: h + pad * 2.4 };
    },
    // projected box of the room every trick needs (the envelope) at the dog's place, facing f (live camera)
    envBox(f = 1) { if (!st.d3 || !st.base) return { x: 0, y: H / 3, w: W, h: H / 3 }; return boxPts(camera, st.env || envPts(), st.d3.root.position.x, f); },
    // live projected box around the head, ears included -> { x0, y0, x1, y1 }
    headRect() {
      if (!st.d3) return { x0: W / 2 - 50, y0: H / 3, x1: W / 2 + 50, y1: H / 3 + 100 };
      const pts = ['head', 'nose', 'chin', 'mouth'].map(n => s.px(n));
      const t = pts[0], n = pts[1], r = Math.max(20, Math.hypot(t.x - n.x, t.y - n.y));
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const q of pts) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
      return { x0: x0 - r * 0.75, y0: y0 - r * 1.0, x1: x1 + r * 0.75, y1: y1 + r * 0.45 };
    },
    // tests: projected bounds of the whole posed skin + every anchor (logical px)
    surfaceBox() {
      const d3 = st.d3; if (!d3 || !d3._surfacePts) return null;
      const P = d3._surfacePts(500), q = {};
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      const add = () => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); };
      for (let i = 0; i < P.length; i += 3) { project(camera, _v.set(P[i], P[i + 1], P[i + 2]), q); add(); }
      for (const n of PTS) { project(camera, d3.anchor(n, _v), q); add(); }
      const h = s.px('head');
      return { x0, y0, x1, y1, head: h };
    },
    px(name) { return st.d3 ? project(camera, st.d3.anchor(name, _v)) : { x: W / 2, y: H / 2 }; },
    // eye level: between the crown and the nose tip
    eyePx() { if (!st.d3) return { x: W / 2, y: H / 2 }; const a = st.d3.anchor('head', new THREE.Vector3()), n = st.d3.anchor('nose', _v); return project(camera, a.lerp(n, 0.38)); },
    headPx() { if (!st.d3) return { x: W / 2, y: H / 2 }; const a = st.d3.anchor('head', new THREE.Vector3()), n = st.d3.anchor('nose', _v); return project(camera, a.lerp(n, 0.55)); },
    mouthPx() { return s.px('mouth'); },
    // just clear of the head (ears included) for words and bubbles: above it, or beside the muzzle (side: the way the
    // nose points on screen) -> { x, y, r } (r: head size on screen)
    abovePx(gap = 26) {
      if (!st.d3) return { x: W / 2, y: H / 3, r: 40 };
      const t = s.px('head'), n = s.px('nose'), r = Math.max(24, Math.hypot(t.x - n.x, t.y - n.y));
      // (clear of the ear tips too: prick ears stand about a head-size above the crown)
      const hr = s.headRect();
      return { x: t.x, y: Math.min(Math.min(t.y, n.y) - r * 1.2, hr.y0) - gap, r };
    },
    besidePx(gap = 30) {
      if (!st.d3) return { x: W / 2, y: H / 3, r: 40 };
      const t = s.px('head'), n = s.px('nose'), r = Math.max(24, Math.hypot(t.x - n.x, t.y - n.y));
      const side = Math.abs(n.x - t.x) > 4 ? Math.sign(n.x - t.x) : 1;
      return { x: n.x + side * (r * 0.75 + gap), y: n.y - r * 0.35, r, side };
    },
    rootPx() { return st.d3 ? project(camera, st.d3.root.position) : { x: W / 2, y: H / 2 }; },
    centerPx() {
      if (!st.d3) return { x: W / 2, y: H / 2 };
      const a = st.d3.anchor('back', new THREE.Vector3()), b = st.d3.anchor('belly', _v); return project(camera, a.lerp(b, 0.5));
    },
    // the paw the dog lifts for shake (the one nearer the camera); held still while the paw is coming up
    pawPx(f = 1, lifting = false) {
      if (!st.d3) return { x: W / 2, y: H / 2 };
      const p = project(camera, st.d3.anchor(f > 0 ? 'pawR' : 'pawL', _v));
      if (!lifting || !st.pawRest) st.pawRest = { x: p.x, y: p.y };
      return { ...st.pawRest };
    },
    // where a high-five paw goes: in front of the chest at about eye height
    pawHighPx(f = 1) {
      const d3 = st.d3; if (!d3) return { x: W / 2, y: H / 2 };
      const side = st.local[f > 0 ? 7 : 6];
      _v.set(side.x * 0.8, st.hh * 0.72, st.len * 0.62);
      return project(camera, d3.root.localToWorld(_v));
    },
    // logical point -> world point on a vertical plane a little in front of the dog's head (lure, look targets)
    worldAt(p, out = new THREE.Vector3(), toward = 0.12) {
      const d3 = st.d3;
      const hz = d3 ? d3.anchor('head', _v).z : 0;
      const z = hz + (camera.position.z - hz) * toward;
      _plane.constant = -z;
      _ray.setFromCamera(_ndc.set(p.x / W * 2 - 1, -(p.y / H) * 2 + 1), camera);
      if (!_ray.ray.intersectPlane(_plane, out)) out.set(0, 0.3, 0);
      out.y = Math.max(out.y, 0.01);
      return out;
    },
    setTreat(p) {
      const t = yard.treat;
      if (!p || !st.d3) { t.visible = false; return; }
      t.visible = true;
      s.worldAt(p, t.position, 0.16);
      const k = clamp(st.d3.height / 0.42, 0.5, 1.25) * 1.15;
      t.scale.setScalar(k);
      const T = performance.now() / 1000;
      t.rotation.set(0.35 + Math.sin(T * 2.2) * 0.12, 0.5, Math.sin(T * 3) * 0.2);
    },

    // Drive the dog from the 2D anim state. o: { tall, long, beat (0..1), overU (0..1), spinU (lured turn 0..1),
    //   lookToward (0..1: how far toward the viewer a look point sits), list }
    sync(dt, a, o = {}) {
      const d3 = st.d3; if (!d3 || !st.base || !a) return;
      const f = a.facing >= 0 ? 1 : -1, side = f > 0 ? 'R' : 'L';
      // re-measure after growth / coat rebuilds
      st.checkT -= dt; if (st.checkT <= 0) { st.checkT = 1; if (d3.info && d3.info.key !== st.key) { measure(); return; } }
      // ---- place + speed
      const wx = s.wxOf(a.x), jump = Math.abs(wx - st.wx) > Math.max(0.05, st.len * 0.35);
      const v = jump || dt <= 0 ? 0 : (wx - st.wx) / dt;
      st.vS += (v - st.vS) * (dt > 0 ? Math.min(1, dt * 12) : 0);
      if (jump) st.vS = 0;
      st.wx = wx;
      const fwdV = st.vS * f; // + forward, - backing up
      // ---- action
      let act, oneShot = null;
      if (a.motion) oneShot = a.motion;
      if (a.act && a.act.kind === 'crawl') act = 'crawl';
      else if (a.act && a.act.kind === 'lift' && a.pose === 'shake') act = 'highfive';
      else act = POSE_ACT[a.pose] || 'stand';
      if (act === 'lie' && Math.abs(fwdV) > st.hh * 0.02) st.crawlT = 0.35; // lured forward on the belly: shuffle
      st.crawlT -= dt; if (act === 'lie' && st.crawlT > 0) act = 'crawl';
      if (oneShot) {
        if (oneShot !== st.lastMotion) {
          st.lastMotion = oneShot;
          const k = oneShot.kind, dur = ONE_SHOTS[k] || oneShot.dur;
          d3.setAction(k, { loop: false, hold: true, speed: dur / Math.max(0.3, oneShot.dur), side }); // (held on its last frame until the scene's settle pose takes over: no pop)
          st.lastAct = k;
        }
      } else {
        // (high five: the FAR paw goes up, so on screen it rises ahead of the muzzle, clear of the face that turns to you)
        const sd = act === 'highfive' ? (f > 0 ? 'L' : 'R') : side;
        if (act !== st.lastAct || ((act === 'shake' || act === 'highfive') && sd !== st.lastSide)) { d3.setAction(act, { side: sd }); st.lastAct = act; st.lastSide = sd; }
      }
      // partial pose while coaxing
      if (a.mix && a.mix.u >= 0.03 && !a.motion) d3.setMix(a.mix.act === 'lift' && a.mix.pose === 'shake' ? 'highfive' : POSE_ACT[a.mix.pose] || a.mix.pose, a.mix.u);
      else d3.setMix(null);
      // ---- heading: 3/4 to the camera when still, nearer profile when walking; a lured spin turns with the treat
      // (backing up keeps the 3/4 turn: the tail end stays nearer the middle of the screen and the face toward you)
      const backing = a.act && a.act.kind === 'backup';
      const moving = !backing && (Math.abs(st.vS) > st.hh * 0.05 || a.pose === 'walk' || act === 'crawl');
      const spin = o.spinU ? f * clamp(o.spinU, 0, 1) * TAU : 0;
      // lying flat (roll over, play dead) the body lies across the screen, belly toward the camera
      const flat = (a.motion && a.motion.kind === 'roll') || a.pose === 'playdead';
      // a lifted paw (shake, high five) reads best a little nearer profile: the paw against the lawn, not the chest
      // a paw held up for a high five reads best nearly facing you (the paw beside the head, not in front of the face)
      // (shake: a little nearer profile, so the offered paw is seen against the lawn, not the chest)
      const high = act === 'highfive', paw = act === 'shake', beg = act === 'beg';
      const tgt = f * (Math.PI / 2 - (moving ? TURN_MOVE : flat ? TURN_FLAT : high ? TURN_HIGH : paw ? TURN_PAW : beg ? TURN_BEG : TURN_STILL)) + spin;
      const dh = wrapA(tgt - st.heading) + (spin ? 0 : 0);
      const turnK = dt > 0 ? Math.min(1, dt * (o.spinU ? 9 : 5)) : 0;
      const prevH = st.heading;
      st.heading += dh * turnK;
      d3.setTurn(dt > 0 ? (st.heading - prevH) / dt : 0);
      // stepping feet during a lured turn
      const turnSpeed = dt > 0 ? Math.abs(st.heading - prevH) / dt : 0;
      d3.setSpeed(act === 'crawl' ? Math.abs(fwdV) : a.pose === 'spin' && !a.motion ? Math.min(0.5, turnSpeed * st.len * 0.25) : fwdV * Math.abs(Math.sin(st.heading))); // (the gait follows the speed along the body)
      // a lured turn pivots about the middle of the dog (not the root), so the head does not swing out wide
      const tgt0 = tgt - spin, cz = st.cz || 0;
      d3.root.position.set(wx + cz * (Math.sin(tgt0) - Math.sin(st.heading)), 0, cz * (Math.cos(tgt0) - Math.cos(st.heading)));
      d3.root.rotation.set(0, st.heading, 0);
      // squash on landings
      const sq = 0.08 * Math.exp(-a.sqT * 6) * Math.cos(a.sqT * 20);
      d3.root.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
      // posture: lean toward the treat, stretch up / dip, crouch, head tilt, roll toward the side when lured over
      d3.setPosture({ fwd: clamp((a.lean || 0) * f, -1, 1) * 0.9, up: clamp(a.reach || 0, -0.6, 1), crouch: clamp(a.crouch || 0, 0, 1) * (act === 'lie' || act === 'crawl' ? 0.3 : 1),
        tilt: (a.tilt || 0) * 2.6 * f, side: (o.overU || 0) * 0.5 * f });
      // face, tail, bark
      d3.setExpression(a.barkT != null ? 'excited' : a.expr || 'happy');
      d3.setWag(backing ? Math.min(0.3, a.wag ?? 0.5) : a.wag ?? 0.5); // (backing up: a low, slow wag, careful steps)
      const barking = a.barkT != null; if (barking && !st.barkWas) d3.bark(); st.barkWas = barking;
      // look: a logical point (treat, fingertip, butterfly) -> a world point in front of the dog
      if (a.look) d3.lookAt(s.worldAt(a.look, _v, o.lookToward ?? 0.12)); else d3.lookAt(o.list ? null : camera.position);
      d3.setIdle(!!o.list && !a.motion && a.pose === 'stand');
      d3.update(a.freezeT != null ? 0 : dt, o.now);
      // ---- live camera: ONE framing per dog for every trick (fitted to the envelope of all tricks in setLayout), so the
      // dog never changes size between tricks; only gentle pans (crawl / back up follow the run) and the small
      // "it clicked" push-in
      const b = st.base, L = st.live;
      const bk = clamp(o.beat || 0, 0, 1);
      const Dg = b.D * (1 - 0.1 * bk);
      const tyg = tyFor(Dg, b.p, b.ground);
      // moving tricks (crawl, back up): the camera stays put so the travel reads; it only drifts slowly after the dog
      // by a fraction of the run (never a follow that makes the dog look still)
      // (the pan share is kept after the run ends, until the dog is back on its mat: it never drifts out of frame)
      // (each run pans from wherever the camera was when it began; after it the pan eases back in step with the dog's
      // walk home, so the dog never jumps across the frame)
      const offH = wx - s.wxOf(s.homeX(f));
      let cxg;
      if (o.long) { if (!st.lg) st.lg = { c0: st.cxT || 0, w0: wx }; cxg = st.lg.c0 + (wx - st.lg.w0) * (o.longPan ?? 0.22); st.rt = null; }
      else {
        if (st.lg || (st.rt && st.rt.f !== f)) { st.rt = { c: st.cxT || 0, off: offH, f }; st.lg = null; } // (also when it turns round)
        cxg = st.rt && Math.abs(st.rt.off) > 1e-4 ? st.rt.c * clamp(offH / st.rt.off, 0, 1) : 0;
        if (Math.abs(offH) < st.hh * 0.03) st.rt = null;
      }
      let txg = 0, tzg = 0, tyo = 0;
      { // gentle pan only when part of the dog would leave the free area (measured with the fixed base camera)
        let x0 = 1e9, y0 = 1e9, x1 = -1e9; const q = {};
        for (const n of PTS) { project(baseCam, d3.anchor(n, _v), q); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); }
        x0 -= 22; x1 += 22; y0 -= 22; // (anchors sit inside the skin)
        // the real skin (ear tips, tail tip, curled paws), sampled a few times a second: a coarse point set is enough
        st.surfT = (st.surfT || 0) - dt;
        if (st.surfT <= 0 && d3._surfacePts) {
          st.surfT = 0.1; const P = d3._surfacePts(420); let a = 1e9, c = -1e9, e = 1e9;
          for (let i = 0; i < P.length; i += 3) { project(baseCam, _v.set(P[i], P[i + 1], P[i + 2]), q); a = Math.min(a, q.x); c = Math.max(c, q.x); e = Math.min(e, q.y); }
          st.surfB = [a, c, e];
        }
        if (st.surfB) { x0 = Math.min(x0, st.surfB[0]); x1 = Math.max(x1, st.surfB[1]); y0 = Math.min(y0, st.surfB[2]); }
        const pw = 2 * b.depth * TANV * (gfx.aspect || W / H) / W, ph = 2 * b.depth * TANV / H, m = 16;
        const ov = x0 < m ? x0 - m : x1 > W - m ? x1 - (W - m) : 0;
        if (ov) st.ovT = 0.6; else st.ovT = Math.max(0, (st.ovT || 0) - dt);
        if (ov > 0) cxg = Math.max(cxg, ov * pw); else if (ov < 0) cxg = Math.min(cxg, ov * pw);
        const top = (b.top || 0) + 8;
        if (y0 < top) tyo = (top - y0) * ph;
      }
      st.cxT = cxg;
      if (bk > 0) { const hp = d3.anchor('head', _v); txg = (hp.x - cxg) * 0.3 * bk; tyo += (hp.y - tyg) * 0.2 * bk; tzg = hp.z * 0.2 * bk; }
      const k = dt > 0 ? 1 - Math.exp(-dt * (bk > 0 ? 6 : st.ovT > 0 ? 6 : o.long ? 4.5 : 3)) : 0;
      L.D += (Dg - L.D) * k; L.ty += (tyg + tyo - L.ty) * k; L.cx += (cxg - L.cx) * k; L.tx += (txg - L.tx) * k; L.tz += (tzg - L.tz) * k;
      s.applyCam();
      // contact shadow: under the middle of the body, fading as the body leaves the ground (jump)
      { const c0 = d3.anchor('belly', _v), bx = c0.x, bz = c0.z, by = c0.y, c1 = d3.anchor('chest', _v2);
        const ry = d3.anchor('rump', _v).y, yaw = Math.atan2(c1.x - bx, c1.z - bz);
        const lift = clamp((Math.min(by, c1.y, ry) - (st.low0 || 0) - st.hh * 0.06) / (st.hh * 0.4), 0, 1);
        yard.setContact(bx + (c1.x - bx) * 0.3, bz + (c1.z - bz) * 0.3, st.hh * 0.75, st.len * 1.05, 0.9 * (1 - lift), yaw); }
      // the sun's shadow box hugs the dog
      yard.focus(d3.root.position, Math.max(st.len, st.hh * 1.3) * 1.1 + 0.1);
    },
    dispose() {
      if (st.d3) { st.d3.dispose(); st.d3 = null; }
      yard.dispose();
      if (gfx.view && gfx.view.scene === yard.scene) gfx.use(null);
    },
  };
  return s;
}
