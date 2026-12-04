// Manners Showcase: the judge calls tricks; the player draws each trick's gesture on the mat
// before the timer runs out. The dog's performance comes from training/perform.js.
import { game } from '../game.js';
import { W, H } from '../config.js';
import { PAL, text, panel, roundRect, wrapText } from '../ui.js';
import { drawDog } from '../dog/render.js';
import { audio } from '../audio.js';
import { TRICKS } from '../data/tricks.js';
import { CONTESTS } from './data.js';
import { Particles, drawPerson, makeRng, DISPLAY_FONT, obedienceTrickCount, star } from './common.js';
import { recognizeLocal, gesturePath, GESTURE_LABEL } from './gestures.js';
import { performTrick as performFallback } from './perform-fallback.js';

// Prefer the training piece's modules when they exist (loaded once, lazily).
let performImpl = null, recognizeImpl = null;
const ready = (async () => {
  try { const m = await import('../training/perform.js'); if (typeof m.performTrick === 'function') performImpl = m.performTrick; } catch { }
  try {
    const g = await import('../training/gestures.js');
    recognizeImpl = g.recognizeGesture || g.recognize || g.classifyGesture || g.classify || null;
  } catch { }
})();

const KNOWN_GESTURES = new Set(Object.values(TRICKS).map(t => t.gesture));
function recognize(pts) {
  if (recognizeImpl) {
    try {
      let r = recognizeImpl(pts);
      if (r && typeof r === 'object') r = r.gesture || r.name || r.id;
      if (typeof r === 'string' && KNOWN_GESTURES.has(r)) return r;
    } catch { }
  }
  return recognizeLocal(pts);
}
function perform(dog, id, rng) {
  try { if (performImpl) { const r = performImpl(dog, id, rng); if (r && typeof r.ok === 'boolean') return r; } } catch (e) { console.warn(e); }
  return performFallback(dog, id, rng);
}

const POOL = [
  ['sit', 'down', 'shake', 'spin'],
  ['sit', 'down', 'shake', 'spin', 'jump'],
  ['sit', 'down', 'shake', 'spin', 'jump', 'beg', 'bow'],
  ['down', 'shake', 'spin', 'jump', 'beg', 'bow', 'rollover'],
  ['down', 'shake', 'spin', 'jump', 'beg', 'bow', 'rollover', 'playdead'],
];
const LIMIT = [8, 7, 6, 5.2, 4.6];
const CALLS = ['{t}, please!', 'And now... {t}!', "Let's see {t}!", '{t}, if you would!', 'Next: {t}!'];

export function createObedience({ dog, cls, onFinish }) {
  const C = CONTESTS.obedience;
  const rng = makeRng('ob' + game.now());
  const n = obedienceTrickCount(cls);
  const pool = POOL[cls].slice(); const seq = [];
  for (let i = 0; i < n; i++) { if (!pool.length) pool.push(...POOL[cls]); seq.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]); }
  const S = {
    phase: 'intro', t: 0, i: 0, total: 0, marks: [], stroke: null, trail: [], fx: new Particles(),
    pose: 'sit', expression: 'happy', judgeLine: 'Welcome to Lantern Hall!', card: null, retry: 0, applause: 0,
  };
  const limit = LIMIT[cls];
  const matY = () => H * 0.6, matH = () => H - matY() - 26;
  const showGhost = cls <= 2;

  function callTrick() {
    const id = seq[S.i];
    S.phase = 'call'; S.t = 0; S.pose = 'sit'; S.expression = 'curious'; S.card = null; S.trail = [];
    S.judgeLine = CALLS[S.i % CALLS.length].replace('{t}', TRICKS[id].name);
    audio.play('whistle');
  }
  function judge(gesture, elapsed) {
    const id = seq[S.i], tr = TRICKS[id];
    let pts = 0, line, ok = false;
    if (gesture === tr.gesture) {
      const res = perform(dog, id, rng);
      S.pose = res.pose || (res.ok ? tr.pose : 'stand');
      if (res.ok) {
        ok = true;
        pts = 6 + 3 * Math.max(0, Math.min(1, res.quality ?? 0.6)) + Math.max(0, 1 - elapsed / limit);
        line = pts >= 9 ? 'Exquisite!' : pts >= 7.5 ? 'Lovely form!' : 'Very good.';
        S.expression = 'excited';
      } else { pts = 2; line = 'A brave try!'; S.expression = 'curious'; }
    } else {
      const other = Object.keys(TRICKS).find(k => TRICKS[k].gesture === gesture);
      if (other) {
        const res = perform(dog, other, rng);
        S.pose = res.ok ? TRICKS[other].pose : 'stand';
        line = res.ok ? `That was ${TRICKS[other].name}!` : 'Hmm, not quite.';
      } else { S.pose = 'stand'; line = 'Hmm, not quite.'; }
      pts = 1; S.expression = 'neutral';
    }
    pts = Math.round(pts * 2) / 2;
    finishTrick(pts, line, ok);
  }
  function finishTrick(pts, line, ok) {
    S.marks.push({ id: seq[S.i], pts, ok }); S.total += pts;
    S.card = { pts, t: 0 }; S.judgeLine = line;
    S.phase = 'perform'; S.t = 0;
    if (ok) {
      S.fx.burst(W * 0.36, H * 0.42, 'star', pts >= 9 ? 18 : 10); S.applause = pts >= 8 ? 1 : 0.5;
      audio.play('success'); if (pts >= 9) setTimeout(() => audio.play('sparkle'), 200);
    } else audio.play(pts > 0 ? 'whine' : 'fail');
  }

  const ev = {
    hideNav: true,
    update(dt) {
      S.t += dt; S.fx.update(dt); S.applause = Math.max(0, S.applause - dt * 0.5);
      if (S.card) S.card.t += dt;
      if (S.phase === 'intro' && S.t > 1.8) callTrick();
      else if (S.phase === 'call' && S.t > 1.0) { S.phase = 'input'; S.t = 0; }
      else if (S.phase === 'input') {
        if (S.t >= limit) { S.pose = 'stand'; S.expression = 'curious'; finishTrick(0, "Time's up!", false); }
      } else if (S.phase === 'perform' && S.t > 2.0) {
        S.i++;
        if (S.i >= seq.length) { S.phase = 'done'; S.t = 0; S.pose = 'sit'; S.expression = 'happy'; S.judgeLine = 'Thank you!'; S.applause = 1; audio.play('success'); }
        else callTrick();
      } else if (S.phase === 'done' && S.t > 1.6 && !S.finished) {
        S.finished = true;
        const max = n * 10, score = Math.round(S.total * 2) / 2;
        onFinish({ score, label: `${score.toFixed(1)} / ${max}`, detail: S.marks.map(m => `${TRICKS[m.id].name} ${m.pts}`).join(' · ') });
      }
    },
    draw(ctx) {
      const t = game.time, mY = matY();
      hall(ctx, mY, t, S.applause);
      // judge at the desk (right)
      const jx = W - 108, jy = mY - 64;
      drawPerson(ctx, jx, jy, { s: 1.0, look: C.judge.look, facing: -1, t, mouth: S.phase === 'call' ? 'open' : 'smile',
        arm: S.card && S.card.t < 1.8 ? -2.6 : 0.2, arm2: 0.2 });
      // desk
      ctx.fillStyle = '#8a5432'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3;
      roundRect(ctx, jx - 76, jy - 46, 150, 70, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f6e3c8'; roundRect(ctx, jx - 54, jy - 30, 106, 26, 6); ctx.fill(); ctx.stroke();
      text(ctx, 'JUDGE', jx - 1, jy - 17, { size: 15, color: PAL.cocoa });
      // scorecard
      if (S.card && S.card.t < 1.8) {
        const k = Math.min(1, S.card.t * 5), cx = jx + 30, cy = jy - 232 - 16 * k;
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.08); ctx.scale(k, k);
        panel(ctx, -44, -36, 88, 72, { fill: '#fff', r: 10 });
        text(ctx, S.card.pts.toFixed(1), 0, 2, { size: 34, color: S.card.pts >= 8 ? '#2f7a45' : S.card.pts >= 5 ? PAL.terracotta : '#8f6a5a' });
        ctx.restore();
      }
      // dog on the stage
      const dx = W * 0.36, dy = mY - 44;
      drawDog(ctx, dog, { x: dx, y: dy, scale: 1.1, facing: 1, pose: S.pose, t, now: game.now(),
        expression: S.expression, tailWag: S.expression === 'excited' ? 1 : 0.5, lookAt: S.phase === 'input' ? { x: W / 2, y: mY + 80 } : { x: jx, y: jy - 100 } });
      S.fx.draw(ctx);
      // judge speech
      if (S.judgeLine) speechBubble(ctx, W - 210, jy - 178, S.judgeLine, S.phase === 'call');
      hud(ctx, t);
      mat(ctx, t);
    },
    onDown(p) {
      if (S.phase !== 'input' || p.y < matY()) return;
      S.stroke = [{ x: p.x, y: p.y, t: game.time }]; S.trail = S.stroke;
    },
    onMove(p) { if (S.stroke) { S.stroke.push({ x: p.x, y: p.y, t: game.time }); if (Math.random() < 0.3) S.fx.burst(p.x, p.y, 'star', 1, PAL.butter); } },
    onUp(p) {
      if (!S.stroke) return;
      const pts = S.stroke; S.stroke = null;
      if (S.phase !== 'input') return;
      const g = recognize(pts);
      if (!KNOWN_GESTURES.has(g)) {
        S.retry++; S.judgeLine = 'Try that cue again?'; audio.play('pop');
        return;
      }
      judge(g, S.t);
    },
    state: S, seq,
    // Test helper: the correct cue path for the current trick, in logical coords on the mat.
    cuePath(id = seq[S.i]) {
      const cx = W / 2, cy = matY() + matH() / 2 + 40, sc = Math.min(150, matH() * 0.3);
      return gesturePath(TRICKS[id].gesture).map(p => [cx + p.x * sc, cy + p.y * sc]);
    },
  };

  function hud(ctx, t) {
    panel(ctx, 14, 14, W - 28, 92, { fill: PAL.cream, r: 22 });
    ctx.font = DISPLAY_FONT(24); ctx.fillStyle = C.dark; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText('Manners', 34, 42);
    text(ctx, C.classes[cls], 34, 76, { size: 17, color: PAL.cocoa, align: 'left' });
    for (let i = 0; i < n; i++) {
      const m = S.marks[i], x = 300 - (n - 1) * 15 + i * 30;
      ctx.lineWidth = 2.5; ctx.strokeStyle = PAL.cocoa;
      ctx.fillStyle = m ? (m.ok ? PAL.sage : '#e2c9b8') : (i === S.i ? PAL.butter : '#f2e6da');
      ctx.beginPath(); ctx.arc(x, 44, 12, 0, 7); ctx.fill(); ctx.stroke();
      if (m) text(ctx, m.ok ? '✓' : '·', x, 45, { size: 15 });
    }
    text(ctx, `Trick ${Math.min(S.i + 1, n)} of ${n}`, 300, 78, { size: 14, color: PAL.cocoa });
    text(ctx, S.total.toFixed(1), W - 66, 46, { size: 32, color: PAL.terracotta });
    text(ctx, `of ${n * 10}`, W - 66, 77, { size: 14, color: PAL.cocoa });
  }

  function mat(ctx, t) {
    const y = matY(), h = matH(), x = 22, w = W - 44;
    const active = S.phase === 'input';
    ctx.save();
    panel(ctx, x, y, w, h, { fill: active ? '#fff8ee' : '#f3e7da', r: 26 });
    // stitched border
    ctx.setLineDash([8, 8]); ctx.strokeStyle = 'rgba(122,98,168,0.5)'; ctx.lineWidth = 2.5; roundRect(ctx, x + 12, y + 12, w - 24, h - 24, 18); ctx.stroke(); ctx.setLineDash([]);
    const id = seq[Math.min(S.i, seq.length - 1)], tr = TRICKS[id];
    if (S.phase === 'input' || S.phase === 'call') {
      // trick card
      ctx.font = DISPLAY_FONT(34); ctx.fillStyle = C.dark; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(tr.name, W / 2, y + 44);
      text(ctx, GESTURE_LABEL[tr.gesture] || tr.gesture, W / 2, y + 78, { size: 18, color: PAL.cocoa });
      const cx = W / 2, cy = y + h / 2 + 40, sc = Math.min(150, h * 0.3);
      if (showGhost) ghost(ctx, gesturePath(tr.gesture), cx, cy, sc, t);
      else { text(ctx, 'Draw the cue from memory!', W / 2, cy, { size: 18, color: 'rgba(90,61,49,0.45)' }); }
      // timer
      if (active) {
        const u = Math.max(0, 1 - S.t / limit), bx = x + 30, bw = w - 60, by = y + h - 40;
        ctx.fillStyle = 'rgba(90,61,49,0.15)'; roundRect(ctx, bx, by, bw, 16, 8); ctx.fill();
        ctx.fillStyle = u < 0.3 ? PAL.coral : u < 0.6 ? PAL.butter : PAL.sage; roundRect(ctx, bx, by, Math.max(16, bw * u), 16, 8); ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = PAL.cocoa; roundRect(ctx, bx, by, bw, 16, 8); ctx.stroke();
      }
    } else if (S.phase === 'perform') {
      const m = S.marks[S.marks.length - 1];
      ctx.font = DISPLAY_FONT(40); ctx.fillStyle = m.ok ? '#2f7a45' : PAL.terracotta; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`+${m.pts.toFixed(1)}`, W / 2, y + h / 2 - 10);
      text(ctx, m.ok ? `${TRICKS[m.id].name} done!` : 'Keep practising at home', W / 2, y + h / 2 + 34, { size: 20, color: PAL.cocoa });
    } else if (S.phase === 'intro') {
      ctx.font = DISPLAY_FONT(32); ctx.fillStyle = C.dark; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Your cue mat', W / 2, y + 50);
      wrapText(ctx, 'When the judge calls a trick, draw its gesture here before the timer runs out.', x + 40, y + 90, w - 80, { size: 20, align: 'left', color: PAL.cocoa });
    } else if (S.phase === 'done') {
      ctx.font = DISPLAY_FONT(40); ctx.fillStyle = C.dark; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(`${S.total.toFixed(1)} points`, W / 2, y + h / 2);
    }
    // stroke trail
    if (S.trail.length > 1 && !(S.phase === 'perform' && S.t > 0.25) && S.phase !== 'done') {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(199,182,232,0.6)'; ctx.lineWidth = 22; ctx.beginPath(); S.trail.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
      ctx.strokeStyle = '#7a62a8'; ctx.lineWidth = 8; ctx.stroke();
    }
    ctx.restore();
  }
  return ev;
}

function ghost(ctx, path, cx, cy, sc, t) {
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (path.length <= 2) {
    const pulse = (t * 1.4) % 1;
    ctx.strokeStyle = `rgba(122,98,168,${0.6 * (1 - pulse)})`; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(cx, cy, 16 + pulse * 40, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(122,98,168,0.35)'; ctx.beginPath(); ctx.arc(cx, cy, 18, 0, 7); ctx.fill();
    ctx.restore(); return;
  }
  ctx.setLineDash([2, 16]); ctx.strokeStyle = 'rgba(122,98,168,0.45)'; ctx.lineWidth = 10;
  ctx.beginPath(); path.forEach((p, i) => i ? ctx.lineTo(cx + p.x * sc, cy + p.y * sc) : ctx.moveTo(cx + p.x * sc, cy + p.y * sc)); ctx.stroke();
  ctx.setLineDash([]);
  // start dot + travelling finger
  const s = path[0]; ctx.fillStyle = 'rgba(122,98,168,0.7)'; ctx.beginPath(); ctx.arc(cx + s.x * sc, cy + s.y * sc, 9, 0, 7); ctx.fill();
  const u = (t * 0.7) % 1, k = Math.min(path.length - 1, Math.floor(u * path.length)), q = path[k];
  ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.strokeStyle = '#7a62a8'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx + q.x * sc, cy + q.y * sc, 12, 0, 7); ctx.fill(); ctx.stroke();
  // arrow at end
  const e = path[path.length - 1], e2 = path[path.length - 3];
  const a = Math.atan2(e.y - e2.y, e.x - e2.x);
  ctx.save(); ctx.translate(cx + e.x * sc, cy + e.y * sc); ctx.rotate(a);
  ctx.fillStyle = 'rgba(122,98,168,0.6)'; ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -11); ctx.lineTo(-8, 11); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
}

function speechBubble(ctx, x, y, str, loud) {
  ctx.save();
  ctx.font = DISPLAY_FONT(loud ? 28 : 24);
  const w = Math.min(300, ctx.measureText(str).width + 40), h = 56;
  const bx = Math.max(16, Math.min(W - w - 16, x - w / 2));
  ctx.fillStyle = 'rgba(59,42,34,0.18)'; roundRect(ctx, bx, y + 5, w, h, 22); ctx.fill();
  ctx.fillStyle = '#fff'; roundRect(ctx, bx, y, w, h, 22); ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 50, y + h - 2); ctx.lineTo(x + 92, y + h + 22); ctx.lineTo(x + 76, y + h - 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke();
  ctx.fillRect(x + 52, y + h - 5, 22, 5);
  ctx.fillStyle = PAL.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(str, bx + w / 2, y + h / 2 + 2, w - 24);
  ctx.restore();
}

// Lantern Hall: warm wooden stage, paper lanterns, velvet curtains, a row of spectators.
function hall(ctx, floorY, t, applause) {
  const g = ctx.createLinearGradient(0, 0, 0, floorY); g.addColorStop(0, '#5b3a52'); g.addColorStop(1, '#a8708a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, floorY);
  // wall panels
  ctx.fillStyle = 'rgba(255,255,255,0.05)'; for (let x = 0; x < W; x += 90) ctx.fillRect(x + 10, 150, 70, floorY - 230);
  // lanterns string
  ctx.strokeStyle = 'rgba(40,20,30,0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 128); ctx.quadraticCurveTo(W / 2, 175, W, 128); ctx.stroke();
  const cols = ['#ffd97a', '#f7b98b', '#f4a7b9', '#ffe9a8'];
  for (let i = 0; i < 6; i++) {
    const u = (i + 0.5) / 6, x = W * u, y = 128 + 47 * 4 * u * (1 - u) / 1 * 0.5 + 10, sw = Math.sin(t * 1.3 + i) * 0.06;
    ctx.save(); ctx.translate(x, y); ctx.rotate(sw);
    const rg = ctx.createRadialGradient(0, 18, 4, 0, 18, 60); rg.addColorStop(0, 'rgba(255,220,140,0.45)'); rg.addColorStop(1, 'rgba(255,220,140,0)');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(0, 18, 60, 0, 7); ctx.fill();
    ctx.fillStyle = cols[i % 4]; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(0, 18, 17, 21, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-15, 12); ctx.quadraticCurveTo(0, 16, 15, 12); ctx.moveTo(-15, 24); ctx.quadraticCurveTo(0, 28, 15, 24); ctx.stroke();
    ctx.fillStyle = PAL.cocoa; ctx.fillRect(-7, -5, 14, 5); ctx.fillRect(-5, 38, 10, 4);
    ctx.restore();
  }
  // hanging sign
  if (floorY > 640) {
  const sy = 250 + Math.max(0, (floorY - 560) * 0.35);
  ctx.save(); ctx.translate(W / 2, sy); ctx.rotate(Math.sin(t * 0.9) * 0.015);
  ctx.strokeStyle = 'rgba(40,20,30,0.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-110, -sy + 140); ctx.lineTo(-90, -10); ctx.moveTo(110, -sy + 140); ctx.lineTo(90, -10); ctx.stroke();
  ctx.fillStyle = '#7a4a2b'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; roundRect(ctx, -150, -12, 300, 64, 14); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f6e3c8'; roundRect(ctx, -140, -4, 280, 48, 10); ctx.fill();
  ctx.font = DISPLAY_FONT(26); ctx.fillStyle = '#7a62a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Lantern Hall', 0, 21);
  star(ctx, -118, 20, 8, '#f2c14e'); star(ctx, 118, 20, 8, '#f2c14e');
  ctx.restore();
  }
  // curtains
  for (const side of [0, 1]) {
    ctx.save(); if (side) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    const cg = ctx.createLinearGradient(0, 0, 70, 0); cg.addColorStop(0, '#8e2f3c'); cg.addColorStop(1, '#c0485a');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(80, 0); ctx.quadraticCurveTo(40, floorY * 0.5, 62, floorY); ctx.lineTo(0, floorY); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 3; for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(k * 18, 0); ctx.quadraticCurveTo(k * 12, floorY * 0.5, k * 15, floorY); ctx.stroke(); }
    ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.ellipse(52, floorY * 0.55, 10, 6, 0.4, 0, 7); ctx.fill();
    ctx.restore();
  }
  // valance
  ctx.fillStyle = '#8e2f3c'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(W, 118);
  for (let x = W; x >= 0; x -= 45) ctx.quadraticCurveTo(x - 22, 140, x - 45, 118);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2c14e'; for (let x = 22; x < W; x += 45) { ctx.beginPath(); ctx.arc(x, 132, 4, 0, 7); ctx.fill(); }
  // stage floor
  const fg = ctx.createLinearGradient(0, floorY - 120, 0, floorY); fg.addColorStop(0, '#c98a55'); fg.addColorStop(1, '#a96c3f');
  ctx.fillStyle = fg; ctx.beginPath(); ctx.moveTo(40, floorY - 110); ctx.lineTo(W - 40, floorY - 110); ctx.lineTo(W, floorY); ctx.lineTo(0, floorY); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,50,30,0.25)'; ctx.lineWidth = 2;
  for (let i = 1; i < 5; i++) { const y = floorY - 110 + i * 22; ctx.beginPath(); ctx.moveTo(40 - i * 8, y); ctx.lineTo(W - 40 + i * 8, y); ctx.stroke(); }
  // spotlight
  const sg = ctx.createRadialGradient(W * 0.36, floorY - 50, 10, W * 0.36, floorY - 50, 150);
  sg.addColorStop(0, 'rgba(255,245,210,0.55)'); sg.addColorStop(1, 'rgba(255,245,210,0)');
  ctx.fillStyle = sg; ctx.beginPath(); ctx.ellipse(W * 0.36, floorY - 50, 160, 60, 0, 0, 7); ctx.fill();
  // applause sparkles
  if (applause > 0.05) for (let i = 0; i < 6; i++) { const a = t * 2 + i; ctx.globalAlpha = applause; star(ctx, 100 + i * 70, 200 + Math.sin(a) * 20, 8, '#ffe9a8'); ctx.globalAlpha = 1; }
}
