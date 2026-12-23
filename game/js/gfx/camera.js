// Movable camera rig shared by 3D scenes (room, walks, yard, arenas). Orbit around a target with damping.
//   const rig = createCameraRig({ target:[0,0.3,0], yaw:0, pitch:0.45, dist:3.2, fov:45,
//                                 minPitch:0.12, maxPitch:1.2, minDist:1.2, maxDist:6, yawLimit:null|[a,b], bounds:null|{minX,maxX,minZ,maxZ} });
//   rig.camera                       THREE.PerspectiveCamera to pass to gfx.use({ scene, camera })
//   rig.orbit(dxPx, dyPx)            one-finger drag on empty space (logical px)
//   rig.zoom(factor)                 pinch: factor > 1 zooms in
//   rig.pan(dxPx, dyPx)              two-finger drag: slides the target along the floor
//   rig.follow(vec3, strength = 1)   ease the target toward a moving point (dog on a walk)
//   rig.focus({ target, yaw, pitch, dist }, seconds)   smooth cinematic move (close-up petting, events)
//   rig.update(dt)                   call every frame (gfx view.update is a good place)
//   rig.state                        current { yaw, pitch, dist, target } (goals are rig.goal)
// Pointer helper: rig.gesture handles 1- and 2-finger input if you forward onDown/onMove/onUp with p.id:
//   rig.gesture.down(p) / move(p) / up(p) -> returns true while it is consuming a camera gesture.
import { THREE } from './gfx.js';
import { ui } from '../ui.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createCameraRig(o = {}) {
  const camera = new THREE.PerspectiveCamera(o.fov ?? 45, 0.56, 0.05, o.far ?? 120);
  const t = o.target || [0, 0.3, 0];
  const goal = { yaw: o.yaw ?? 0, pitch: o.pitch ?? 0.45, dist: o.dist ?? 3.2, target: new THREE.Vector3(t[0], t[1], t[2]) };
  const state = { yaw: goal.yaw, pitch: goal.pitch, dist: goal.dist, target: goal.target.clone() };
  const lim = {
    minPitch: o.minPitch ?? 0.1, maxPitch: o.maxPitch ?? 1.25, minDist: o.minDist ?? 1.0, maxDist: o.maxDist ?? 8,
    yawLimit: o.yawLimit || null, bounds: o.bounds || null,
  };
  let tween = null;

  function limit() {
    goal.pitch = clamp(goal.pitch, lim.minPitch, lim.maxPitch);
    goal.dist = clamp(goal.dist, lim.minDist, lim.maxDist);
    if (lim.yawLimit) goal.yaw = clamp(goal.yaw, lim.yawLimit[0], lim.yawLimit[1]);
    const b = lim.bounds;
    if (b) { goal.target.x = clamp(goal.target.x, b.minX, b.maxX); goal.target.z = clamp(goal.target.z, b.minZ, b.maxZ); }
  }

  const rig = {
    camera, goal, state, limits: lim,
    orbit(dx, dy) { tween = null; goal.yaw -= dx * 0.008; goal.pitch += dy * 0.006; limit(); },
    zoom(f) { tween = null; goal.dist /= f; limit(); },
    pan(dx, dy) {
      tween = null;
      const s = goal.dist * 0.0022, c = Math.cos(goal.yaw), sn = Math.sin(goal.yaw);
      goal.target.x -= (dx * c + dy * sn) * s; goal.target.z -= (-dx * sn + dy * c) * s; limit();
    },
    follow(v, k = 1) { goal.target.x += (v.x - goal.target.x) * k; goal.target.z += (v.z - goal.target.z) * k; if (k >= 1) goal.target.y = v.y; limit(); },
    focus(f, seconds = 0.8) {
      const from = { yaw: state.yaw, pitch: state.pitch, dist: state.dist, target: state.target.clone() };
      if (f.yaw !== undefined) goal.yaw = f.yaw; if (f.pitch !== undefined) goal.pitch = f.pitch; if (f.dist !== undefined) goal.dist = f.dist;
      if (f.target) goal.target.set(f.target[0] ?? f.target.x, f.target[1] ?? f.target.y, f.target[2] ?? f.target.z);
      limit();
      if (ui.reduceMotion && seconds > 0) { rig.snap(); return; } // cut instead of gliding
      tween = seconds > 0 ? { from, k: 0, dur: seconds } : null;
    },
    setLimits(l) { Object.assign(lim, l); limit(); },
    snap() { state.yaw = goal.yaw; state.pitch = goal.pitch; state.dist = goal.dist; state.target.copy(goal.target); tween = null; apply(); },
    update(dt) {
      if (tween) {
        tween.k = Math.min(1, tween.k + dt / tween.dur);
        const e = tween.k * tween.k * (3 - 2 * tween.k), f = tween.from;
        state.yaw = f.yaw + (goal.yaw - f.yaw) * e; state.pitch = f.pitch + (goal.pitch - f.pitch) * e;
        state.dist = f.dist + (goal.dist - f.dist) * e; state.target.lerpVectors(f.target, goal.target, e);
        if (tween.k >= 1) tween = null;
      } else {
        const k = 1 - Math.exp(-dt * 10);
        state.yaw += (goal.yaw - state.yaw) * k; state.pitch += (goal.pitch - state.pitch) * k;
        state.dist += (goal.dist - state.dist) * k; state.target.lerp(goal.target, k);
      }
      apply();
    },
    gesture: null,
  };
  function apply() {
    const cp = Math.cos(state.pitch), tg = state.target;
    camera.position.set(tg.x + Math.sin(state.yaw) * cp * state.dist, tg.y + Math.sin(state.pitch) * state.dist, tg.z + Math.cos(state.yaw) * cp * state.dist);
    camera.lookAt(tg);
  }

  // 1 finger = orbit, 2 fingers = pinch zoom + pan. Scenes decide when to hand pointers to the rig
  // (e.g. only when the touch starts on empty floor, not on the dog or a toy).
  const pts = new Map();
  let last = null;
  rig.gesture = {
    get active() { return pts.size > 0; },
    down(p) { pts.set(p.id ?? 1, { x: p.x, y: p.y }); last = snapshot(); return true; },
    move(p) {
      const id = p.id ?? 1; if (!pts.has(id)) return false;
      pts.set(id, { x: p.x, y: p.y });
      const s = snapshot();
      if (last && s.n === last.n) {
        if (s.n === 1) rig.orbit(s.cx - last.cx, s.cy - last.cy);
        else { if (last.d > 0 && s.d > 0) rig.zoom(s.d / last.d); rig.pan(s.cx - last.cx, s.cy - last.cy); }
      }
      last = s; return true;
    },
    up(p) { const had = pts.delete(p.id ?? 1); last = snapshot(); return had; },
    cancel() { pts.clear(); last = null; },
  };
  function snapshot() {
    const a = [...pts.values()]; const n = a.length;
    if (!n) return null;
    const cx = a.reduce((s, q) => s + q.x, 0) / n, cy = a.reduce((s, q) => s + q.y, 0) / n;
    const d = n > 1 ? Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) : 0;
    return { n, cx, cy, d };
  }

  limit(); rig.snap();
  return rig;
}
