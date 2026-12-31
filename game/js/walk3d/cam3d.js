// Camera brains for the 3D walk: obstacle-aware placement (never inside a tree, wall or lamp post), framing that keeps
// the dog (and whoever it is meeting) whole inside the clear middle of the screen, above the bottom panel.
//   const cc = makeCamBrain(world)
//   cc.gather(center)                         collect nearby obstacles (call once per frame)
//   cc.clear(T, C)                            -> 0..1 fraction of the segment T->C that is free (1 = nothing in the way)
//   cc.fit(pts, target, yaw, pitch, dMin, dMax, safe) -> smallest distance at which every point projects inside `safe`
//   cc.pick(T, yaw0, pitch, dist, opts)       -> { yaw, dist } best unblocked viewpoint near yaw0
//   cc.guard(camera, target)                  hard clamp after the rig moved: pull the lens in front of anything blocking
import { THREE } from '../gfx/gfx.js';
import { W, H } from '../config.js';

const _ns = {};
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _p = new THREE.Vector3();

export function makeCamBrain(world) {
  const near = { houses: [], trees: [], lamps: [] };
  const scratch = new THREE.PerspectiveCamera(55, W / H, 0.1, 300);
  const brain = {
    scratch,
    gather(c, R = 34) {
      near.houses.length = near.trees.length = near.lamps.length = 0;
      for (const h of world.houses) if (Math.abs(h.x - c.x) < R + 8 && Math.abs(h.z - c.z) < R + 8) near.houses.push(h);
      for (const h of world.walls || []) if (Math.abs(h.x - c.x) < 14 && Math.abs(h.z - c.z) < 14) near.houses.push(h); // hedges, garden walls, fences
      for (const t of world.trees) if (Math.abs(t.x - c.x) < R && Math.abs(t.z - c.z) < R) near.trees.push(t);
      for (const l of world.lamps) if (Math.abs(l.x - c.x) < R && Math.abs(l.z - c.z) < R) near.lamps.push(l);
      if (brain.extra) for (const e of brain.extra) near.trees.push(e);
    },
    // fraction of T->C that is free of obstacles
    clear(T, C) {
      let best = 1;
      const dx = C.x - T.x, dy = C.y - T.y, dz = C.z - T.z;
      // houses: oriented boxes (rotation about Y)
      for (const h of near.houses) {
        const c = h.cos ??= Math.cos(h.ry), s = h.sin ??= Math.sin(h.ry); // (they never turn)
        // world -> local: rotate by -ry
        const ox = T.x - h.x, oz = T.z - h.z;
        const lx = ox * c - oz * s, lz = ox * s + oz * c, ldx = dx * c - dz * s, ldz = dx * s + dz * c;
        const t = slab3(lx, T.y, lz, ldx, dy, ldz, -h.hw, h.y0, -h.hd, h.hw, h.y1, h.hd);
        if (t < best) best = t;
      }
      for (const tr of near.trees) {
        const s = tr.s, y = tr.y ?? 0;
        // canopy
        const t1 = sphere(T, dx, dy, dz, tr.x, y + (tr.kind === 1 ? 2.4 : 2.75) * s, tr.z, (tr.kind === 1 ? 1.35 : 1.75) * s);
        if (t1 < best) best = t1;
        if (tr.kind === 1) { const t3 = sphere(T, dx, dy, dz, tr.x, y + 1.95 * s, tr.z, 1.2 * s); if (t3 < best) best = t3; } // a pine's low skirt
        const t2 = cylY(T, dx, dy, dz, tr.x, tr.z, 0.28 * s + 0.12, y, y + 2.4 * s);
        if (t2 < best) best = t2;
      }
      for (const l of near.lamps) { const t = cylY(T, dx, dy, dz, l.x, l.z, 0.32, l.y - 3.5, l.y + 0.35); if (t < best) best = t; }
      return best;
    },
    // smallest distance (dMin..dMax) at which all `pts` sit inside the safe rect
    fit(pts, target, yaw, pitch, dMin, dMax, safe, fov = 55) {
      if (scratch.fov !== fov || Math.abs(scratch.aspect - W / H) > 1e-4) { scratch.fov = fov; scratch.aspect = W / H; scratch.updateProjectionMatrix(); }
      let d = dMin;
      for (let i = 0; i < 24; i++) {
        place(scratch, target, yaw, pitch, d);
        let ok = true;
        for (const p of pts) {
          _p.copy(p).project(scratch);
          const x = (_p.x + 1) / 2 * W, y = (1 - _p.y) / 2 * H;
          if (_p.z > 1 || x < safe.x0 || x > safe.x1 || y < safe.y0 || y > safe.y1) { ok = false; break; }
        }
        if (ok) return d;
        d *= 1.12; if (d > dMax) return dMax;
      }
      return Math.min(d, dMax);
    },
    // the on-screen height of `pts` (fraction of the screen) seen from this viewpoint
    span(pts, target, yaw, pitch, d) {
      place(scratch, target, yaw, pitch, d); let y0 = 1e9, y1 = -1e9;
      for (const p of pts) { _p.copy(p).project(scratch); const y = (1 - _p.y) / 2; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      return Math.max(1e-4, y1 - y0);
    },
    // the distance at which `pts` (the dog) fill `frac` of the screen height
    distFor(pts, target, yaw, pitch, frac, fov = 55) {
      if (scratch.fov !== fov || Math.abs(scratch.aspect - W / H) > 1e-4) { scratch.fov = fov; scratch.aspect = W / H; scratch.updateProjectionMatrix(); }
      let d = 2;
      for (let i = 0; i < 4; i++) { const s = brain.span(pts, target, yaw, pitch, d); d = Math.max(0.45, Math.min(40, d * s / frac)); }
      return d;
    },
    // how many of `pts` fall outside the safe rect from this viewpoint
    outside(pts, target, yaw, pitch, d, safe) {
      place(scratch, target, yaw, pitch, d); let n = 0;
      for (const p of pts) { _p.copy(p).project(scratch); const x = (_p.x + 1) / 2 * W, y = (1 - _p.y) / 2 * H; if (_p.z > 1 || x < safe.x0 || x > safe.x1 || y < safe.y0 || y > safe.y1) n++; }
      return n;
    },
    // try yaws around yaw0, prefer clear views close to what was asked for
    pick(T, yaw0, pitch, dist, { spread = 1.3, avoid = null, prev = null, steps = [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.3, -1.3] } = {}) {
      let best = null;
      for (const o of steps) {
        if (Math.abs(o) > spread + 1e-6) continue;
        const yaw = yaw0 + o;
        camPos(T, yaw, pitch, dist, _b);
        const f = Math.min(brain.clear(T, _b), brain.focus ? brain.clear(brain.focus, _b) : 1);
        let sc = (f >= 0.92 ? 1 : f * 0.75) - Math.abs(o) * 0.13 - brain.crowd(_b);
        if (avoid && blocks(T, _b, avoid)) sc -= 0.35;
        if (prev != null && Math.abs(o - prev) < 0.01) sc += 0.08; // hysteresis: don't flick between equals
        if (!best || sc > best.sc) best = { sc, o, yaw, f };
      }
      return { yaw: best.yaw, off: best.o, dist: Math.max(0.5, dist * Math.min(1, best.f) - (best.f < 1 ? Math.min(0.35, dist * 0.15) : 0)) };
    },
    // how cramped a lens position is: inside / brushing a tree crown, or down in a front garden
    crowd(C) {
      let p = 0;
      for (const tr of near.trees) {
        const s = tr.s, cy = (tr.y ?? 0) + (tr.kind === 1 ? 2.4 : 2.75) * s, R = (tr.kind === 1 ? 1.35 : 1.75) * s;
        const d = Math.hypot(C.x - tr.x, C.y - cy, C.z - tr.z);
        if (d < R + 0.5) p += 1.5; else if (d < R + 1.4) p += 0.45 * (1 - (d - R - 0.5) / 0.9);
        if (tr.kind === 1) { const d2 = Math.hypot(C.x - tr.x, C.y - (tr.y ?? 0) - 1.95 * s, C.z - tr.z), R2 = 1.2 * s; if (d2 < R2 + 0.5) p += 1.5; else if (d2 < R2 + 1.4) p += 0.45 * (1 - (d2 - R2 - 0.5) / 0.9); }
      }
      if (world.nearestStreet && !world.inPark(C.x, C.z) && world.nearestStreet(C.x, C.z, _ns).d > world.PAVE_HW + 0.4) p += 0.3;
      for (const b of brain.bodies || []) { const d = Math.hypot(C.x - b.x, C.y - b.y, C.z - b.z); if (d < b.r + 0.6) p += 1.2; }
      // standing in a park flower bed puts flowers all over the foreground
      if (world.places && world.places.beds) for (const b of world.places.beds) { const d = Math.hypot(C.x - b.x, C.z - b.z); if (d < b.r + 1.3 && C.y < 3.2) p += 0.6 * Math.min(1, (b.r + 1.3 - d) / 1.0); }
      return Math.min(2, p);
    },
    // F: what must stay visible (the dog). Pull the lens in front of anything between it and F.
    // opts.noPull: never pull the lens in toward the dog (the steady walking view: blockers are cut away instead)
    guard(camera, T, groundY, F = brain.focus || T, opts = null) {
      const C = camera.position, noPull = !!(opts && opts.noPull), f = noPull ? 1 : brain.clear(F, C);
      let moved = false, k = 1;
      if (f < 1) {
        // never further than just in front of the obstacle (even if that means a close-up)
        const L = F.distanceTo(C), hit = f * L; k = Math.min(1, Math.max(Math.min(0.7, hit * 0.6), hit - 0.3) / L);
        C.lerpVectors(F, C, k); moved = true;
      }
      const gy = groundY(C.x, C.z) + 0.35;
      if (C.y < gy) { C.y = gy; moved = true; }
      // never inside a tree crown: slide out of it (sideways, and down below it if that is closer)
      if (!noPull) for (const tr of near.trees) { // (the steady view: a crown at the lens is cut away, never a jump out of it)
        const s = tr.s, cy = (tr.y ?? 0) + (tr.kind === 1 ? 2.4 : 2.75) * s, R = (tr.kind === 1 ? 1.35 : 1.75) * s + 0.45;
        const dx = C.x - tr.x, dy = C.y - cy, dz = C.z - tr.z, d = Math.hypot(dx, dy, dz);
        if (d < R) { const q = R / Math.max(1e-3, d); C.x = tr.x + dx * q; C.z = tr.z + dz * q; C.y = cy + dy * q; moved = true; k = Math.min(k, 0.6); }
        if (tr.kind === 1) { const cy2 = (tr.y ?? 0) + 1.95 * s, R2 = 1.2 * s + 0.45, ex = C.x - tr.x, ey = C.y - cy2, ez = C.z - tr.z, d2 = Math.hypot(ex, ey, ez); if (d2 < R2) { const q = R2 / Math.max(1e-3, d2); C.x = tr.x + ex * q; C.z = tr.z + ez * q; C.y = cy2 + ey * q; moved = true; k = Math.min(k, 0.6); } }
      }
      // never inside another dog (or person) that wanders past the lens
      for (const b of brain.bodies || []) {
        const dx = C.x - b.x, dy = C.y - b.y, dz = C.z - b.z, d = Math.hypot(dx, dy, dz);
        if (d < b.r) { const q = b.r / Math.max(1e-3, d); C.x = b.x + dx * q; C.y = Math.max(C.y, b.y + dy * q); C.z = b.z + dz * q; moved = true; k = Math.min(k, 0.6); }
      }
      // over front gardens (hedges, walls, fences): stay above them, never in the leaves
      if (world.nearestStreet && !world.inPark(C.x, C.z)) {
        const ns = world.nearestStreet(C.x, C.z, _ns);
        if (ns.d > world.PAVE_HW - 0.1) { const top = groundY(C.x, C.z) + 1.55 + Math.min(1.2, (ns.d - world.PAVE_HW) * 0.5); if (C.y < top) { C.y = top; moved = true; k = Math.min(k, 0.75); } }
      }
      // pulled in close: aim at the dog itself so it stays in the middle of the shot
      if (moved && noPull) { camera.lookAt(T); camera.updateMatrixWorld(); }
      else if (moved) { _a.copy(T).lerp(F, Math.min(1, (1 - k) * 1.6)); camera.lookAt(_a); camera.updateMatrixWorld(); }
      return f;
    },
  };
  return brain;
}

export function camPos(T, yaw, pitch, dist, out) {
  const cp = Math.cos(pitch);
  return out.set(T.x + Math.sin(yaw) * cp * dist, T.y + Math.sin(pitch) * dist, T.z + Math.cos(yaw) * cp * dist);
}
function place(cam, T, yaw, pitch, dist) {
  camPos(T, yaw, pitch, dist, cam.position); cam.lookAt(T); cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
}
// does a standing person at `a` (x,z) sit between lens C and target T?
function blocks(T, C, a) {
  const ax = T.x - C.x, az = T.z - C.z, bx = a.x - C.x, bz = a.z - C.z, L2 = ax * ax + az * az || 1;
  const k = (bx * ax + bz * az) / L2, off = Math.abs(bx * az - bz * ax) / Math.sqrt(L2);
  return k > 0.02 && k < 0.98 && off < 0.55;
}
// ray-vs-box in local coords, segment param t in [0,1]
let tmin = 0, tmax = 1;
function slab(o, d, a, b) { // narrows tmin..tmax to the part between two faces; false: none left
  if (Math.abs(d) < 1e-9) return !(o < a || o > b);
  const t1 = (a - o) / d, t2 = (b - o) / d, enter = t1 > t2 ? t2 : t1, leave = t1 > t2 ? t1 : t2;
  if (enter > tmin) tmin = enter; if (leave < tmax) tmax = leave; return !(tmin > tmax);
}
function slab3(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
  tmin = 0; tmax = 1;
  if (!slab(ox, dx, x0, x1) || !slab(oy, dy, y0, y1) || !slab(oz, dz, z0, z1)) return 1;
  return tmin <= 0 ? 1 : tmin; // the target itself is inside: nothing to do
}
function sphere(T, dx, dy, dz, cx, cy, cz, r) {
  const ox = T.x - cx, oy = T.y - cy, oz = T.z - cz;
  const a = dx * dx + dy * dy + dz * dz, b = 2 * (ox * dx + oy * dy + oz * dz), c = ox * ox + oy * oy + oz * oz - r * r;
  if (c < 0) return 1; // target inside the canopy: ignore (can't help it)
  const disc = b * b - 4 * a * c; if (disc < 0) return 1;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : 1;
}
function cylY(T, dx, dy, dz, cx, cz, r, y0, y1) {
  const ox = T.x - cx, oz = T.z - cz;
  const a = dx * dx + dz * dz, b = 2 * (ox * dx + oz * dz), c = ox * ox + oz * oz - r * r;
  if (c < 0 || a < 1e-9) return 1;
  const disc = b * b - 4 * a * c; if (disc < 0) return 1;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  if (t < 0 || t > 1) return 1;
  const y = T.y + dy * t;
  return y >= y0 && y <= y1 ? t : 1;
}
