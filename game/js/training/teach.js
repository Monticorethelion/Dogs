// Lure logic: how the player's finger (holding a treat) coaxes the dog into each trick's pose.
// Lure types come from data/tricks.js `lure`: above, high, floor, paw, orbit, over, still, flick,
// wiggle (shake it at the nose: speak), pawhigh (high five), drag (crawl), push (back up).
// Geometry is relative to the dog's on-screen size so it works for every breed and growth stage.

import { W } from '../config.js';

const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const HEAD_Y = { stand: 0.72, sit: 0.8, lie: 0.42, beg: 0.95 };

// cx/gy: ground point; bw/bh: standing size on screen; f: facing; pose: current pose.
export function lureGeom(cx, gy, bw, bh, f, pose = 'stand') {
  const hy = HEAD_Y[pose] ?? 0.72;
  const head = { x: cx + f * bw * (pose === 'lie' ? 0.36 : 0.3), y: gy - bh * hy };
  // how far the treat must travel over the back (kept on screen for big dogs)
  const reach = Math.max(80, Math.min(bw * 0.95, f > 0 ? head.x - 40 : W - 40 - head.x));
  return { cx, gy, bw, bh, f, pose, head, reach, paw: { x: cx + f * bw * 0.26, y: gy - bh * 0.13 }, center: { x: cx, y: gy - bh * 0.48 },
    pawHigh: { x: cx + f * bw * 0.46, y: gy - bh * 0.62 } };
}

export function newLure() { return { down: false, x: 0, y: 0, progress: 0, hist: [], acc: 0, last: null, started: false, anchor: null, hold: 0, sx: 0, dir: 0, ext: 0 }; }

// Called on pointer down/move. Lure point sits a little above the fingertip so the finger never hides it.
export function lureMove(L, p, now) {
  L.x = p.x; L.y = p.y - 26; L.down = true;
  L.hist.push({ x: L.x, y: L.y, t: now }); while (L.hist.length > 2 && now - L.hist[0].t > 600) L.hist.shift();
}
export function lureUp(L) { L.down = false; L.hist = []; L.last = null; L.anchor = null; L.started = false; L.dir = 0; }

// What went wrong when the finger lifts before the dog is in the pose (null: nothing useful to say).
const HOLDS = ['above', 'high', 'floor', 'paw', 'pawhigh', 'still'];
export function lureMiss(type, L, g) {
  const { gy, bh } = g;
  if (L.progress > 0.15) return HOLDS.includes(type) ? 'Almost! Hold it there a little longer.' : 'Good start! Keep going, all the way.';
  switch (type) {
    case 'above': return L.y > gy - bh * 0.9 ? 'Higher! Right up over the head, then hold.' : L.y < gy - bh * 1.7 ? 'A little lower: just over the head, then hold.' : 'Closer! Hold it right over the head.';
    case 'high': return L.y > gy - bh * 1.28 ? 'Higher! Well above the head, then hold.' : 'Closer! Hold it high, right over {name}.';
    case 'floor': return L.y < gy - bh * 0.27 ? 'Lower! Right down to the floor, then hold.' : 'Closer! Hold it on the floor by the front paws.';
    case 'over': case 'drag': case 'push': return L.started ? 'Good start! Keep going, all the way.' : 'Start right at {name}\'s nose.';
    case 'flick': return 'Start at the nose, then flick up faster.';
    case 'orbit': return 'Keep going, all the way around {name}.';
    case 'wiggle': return 'Stay close to the nose and keep swinging.';
    default: return null;
  }
}

// Crawl / back up: how far the treat must travel (a share of the dog's size, but never more than the room left
// between where the lure started and the screen edge it moves toward, so a big dog can always finish along the guide)
const EDGE = 26;
const edgeX = (x, dir) => (dir > 0 ? Math.min(W - EDGE, x) : Math.max(EDGE, x));
function dragNeed(g, sx) { const room = g.f > 0 ? W - EDGE - sx : sx - EDGE; return Math.max(30, Math.min(g.bw * 0.6, room * 0.8)); }
function pushNeed(g, sx) { const room = g.f > 0 ? sx - EDGE : W - EDGE - sx; return Math.max(30, Math.min(g.bw * 0.38, room * 0.8)); }

// Advance progress (0..1). rate > 1 learns the pose faster (treats, bond, prior mastery).
// Returns true when the dog is in the pose.
export function lureUpdate(type, L, g, dt, rate = 1) {
  const decay = (k) => { L.progress = Math.max(0, L.progress - dt * k); };
  if (!L.down) { if (type !== 'over') decay(0.9); else decay(0.5); L.started = false; return false; }
  const lx = L.x, ly = L.y, { cx, gy, bw, bh, f, head } = g;
  const hold = (cond, secs) => { if (cond) L.progress = Math.min(1, L.progress + dt / secs * rate); else decay(0.6); };
  switch (type) {
    case 'above': hold(ly < gy - bh * 0.9 && ly > gy - bh * 1.7 && Math.abs(lx - (cx + f * bw * 0.12)) < bw * 0.6, 0.7); break;
    case 'high': hold(ly < gy - bh * 1.28 && Math.abs(lx - cx) < bw * 0.65, 0.8); break;
    case 'floor': hold(ly > gy - bh * 0.27 && ly < gy + 70 && Math.abs(lx - (cx + f * bw * 0.3)) < bw * 0.48, 0.7); break;
    case 'paw': hold(Math.hypot(lx - g.paw.x, ly + 26 - g.paw.y) < Math.max(60, bw * 0.3), 0.9); break;
    case 'orbit': {
      const c = g.center; const d = Math.hypot(lx - c.x, ly - c.y);
      if (d > bw * 0.28) {
        const a = Math.atan2(ly - c.y, lx - c.x);
        if (L.last != null) L.acc += wrap(a - L.last);
        L.last = a;
        L.progress = Math.min(1, Math.max(L.progress, Math.abs(L.acc) / (1.7 * Math.PI) * Math.min(1.25, rate)));
      } else decay(0.3);
      break;
    }
    case 'over': {
      if (!L.started && Math.hypot(lx - head.x, ly - head.y) < Math.max(70, bw * 0.45)) L.started = true;
      if (L.started && ly < gy - bh * 0.08) {
        const u = f * (head.x - lx) / g.reach;
        L.progress = Math.min(1, Math.max(L.progress, u * Math.min(1.2, rate)));
      }
      break;
    }
    case 'still': {
      const inZone = Math.abs(lx - (cx + f * bw * 0.08)) < bw * 0.55 && ly > gy - bh * 0.6 && ly < gy + 50;
      if (!inZone) { decay(0.8); L.anchor = null; break; }
      if (!L.anchor || Math.hypot(lx - L.anchor.x, ly - L.anchor.y) > 10) { if (L.anchor) L.progress *= 0.6; L.anchor = { x: lx, y: ly }; }
      L.progress = Math.min(1, L.progress + dt / 1.3 * rate);
      break;
    }
    case 'pawhigh': hold(Math.hypot(lx - g.pawHigh.x, ly + 26 - g.pawHigh.y) < Math.max(60, bw * 0.3), 0.9); break;
    case 'wiggle': { // side-to-side at the nose: every swing with some size winds the dog up; five and it barks
      const near = Math.abs(lx - head.x) < Math.max(90, bw * 0.55) && Math.abs(ly - head.y) < Math.max(70, bh * 0.35);
      if (!near) { decay(0.5); L.dir = 0; break; }
      if (!L.dir) { L.dir = 1; L.ext = lx; L.sx = lx; break; }
      if ((lx - L.ext) * L.dir > 0) L.ext = lx;
      else if (Math.abs(L.ext - lx) > 22) { L.dir = -L.dir; L.ext = lx; L.progress = Math.min(1, L.progress + 0.2 * Math.min(1.3, rate)); }
      L.progress = Math.max(0, L.progress - dt * 0.12);
      break;
    }
    case 'drag': { // low and forward, slowly: the dog shuffles after it on its belly
      const low = ly > gy - bh * 0.62 && ly < gy + 40;
      if (!L.started) { if (low && Math.hypot(lx - head.x, ly - head.y) < Math.max(70, bw * 0.45)) { L.started = true; L.sx = lx; } else decay(0.5); break; }
      if (!low) { L.started = false; decay(0.8); break; }
      const h1 = L.hist[L.hist.length - 1], h0 = L.hist[Math.max(0, L.hist.length - 4)];
      const v = h1 && h0 && h1.t - h0.t > 30 ? Math.abs(h1.x - h0.x) / (h1.t - h0.t) * 1000 : 0; // px/s
      if (v > 900) { L.progress = Math.max(0, L.progress - 0.15); L.sx = lx - f * L.progress * bw * 0.6; break; } // too fast: the dog pops up
      L.progress = Math.min(1, Math.max(L.progress, f * (lx - L.sx) / dragNeed(g, L.sx) * Math.min(1.25, rate)));
      break;
    }
    case 'push': { // into the chest: the dog steps back to keep the treat in view
      const level = Math.abs(ly - head.y) < Math.max(70, bh * 0.35);
      if (!L.started) { if (level && Math.hypot(lx - head.x, ly - head.y) < Math.max(80, bw * 0.45)) { L.started = true; L.sx = lx; } else decay(0.5); break; }
      if (!level) { L.started = false; decay(0.8); break; }
      L.progress = Math.min(1, Math.max(L.progress, f * (L.sx - lx) / pushNeed(g, L.sx) * Math.min(1.25, rate)));
      break;
    }
    case 'flick': {
      const low = L.hist.some(h => h.y > head.y - bh * 0.12);
      if (low && ly < gy - bh * 1.22 && Math.abs(lx - cx) < bw * 0.9) L.progress = 1;
      else if (ly > head.y - bh * 0.2 && Math.hypot(lx - head.x, ly - head.y) < bw * 0.5) L.progress = Math.max(L.progress, 0.15);
      break;
    }
  }
  return L.progress >= 1;
}

// Path (screen points) that the ghost hand follows to show how to lure. ring: pulse target.
export function lureGuide(type, g) {
  const { cx, gy, bw, bh, f, head } = g;
  switch (type) {
    case 'above': return { pts: [[head.x, head.y], [head.x - f * bw * 0.12, gy - bh * 1.12]] };
    case 'high': return { pts: [[head.x, head.y], [cx, gy - bh * 1.45]] };
    case 'floor': return { pts: [[head.x, head.y], [cx + f * bw * 0.3, gy - bh * 0.07]] };
    case 'paw': return { ring: g.paw, pts: [[g.paw.x + f * 40, g.paw.y - 40], [g.paw.x, g.paw.y]] };
    case 'orbit': {
      const c = g.center, r = Math.max(bw, bh) * 0.62, rx = Math.min(r, W / 2 - 34), a0 = Math.atan2(head.y - c.y, head.x - c.x);
      return { pts: Array.from({ length: 33 }, (_, i) => { const a = a0 - f * i / 32 * Math.PI * 1.9; return [c.x + Math.cos(a) * rx, c.y + Math.sin(a) * r * 0.75]; }) };
    }
    case 'over': return { pts: Array.from({ length: 21 }, (_, i) => { const u = i / 20; return [head.x - f * u * g.reach, head.y - Math.sin(u * Math.PI) * bh * 0.45]; }) };
    case 'still': return { pts: [[head.x, head.y], [cx + f * bw * 0.08, gy - bh * 0.3]], ring: { x: cx + f * bw * 0.08, y: gy - bh * 0.3 } };
    case 'flick': return { pts: [[head.x, head.y], [head.x, gy - bh * 1.45]], fast: true };
    case 'pawhigh': return { ring: g.pawHigh, pts: [[g.pawHigh.x + f * 40, g.pawHigh.y - 40], [g.pawHigh.x, g.pawHigh.y]] };
    case 'wiggle': return { pts: Array.from({ length: 9 }, (_, i) => [head.x + f * 10 + (i % 2 ? 1 : -1) * Math.min(i * 12, 40) * (i ? 1 : 0), head.y + 6]) };
    case 'drag': return { pts: [[head.x, head.y + 8], [edgeX(head.x + f * dragNeed(g, head.x) * 1.15, f), head.y + 14]] };
    case 'push': return { pts: [[head.x + f * 30, head.y], [edgeX(head.x + f * 30 - f * pushNeed(g, head.x + f * 30) * 1.15, -f), head.y + 6]] };
  }
  return { pts: [[head.x, head.y], [head.x, head.y - 50]] };
}
