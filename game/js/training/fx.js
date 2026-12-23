// Particles and the magic finger trail for the training scene.
import { ui, PAL, font, icon } from '../ui.js';

const SPARK_COLORS = ['#fff3a8', '#ffd97a', '#ffb4c8', '#bfe6ff', '#d9c8ff', '#ffffff'];
const CONFETTI = [PAL.coral, PAL.butter, PAL.sky, PAL.sage, PAL.rose, PAL.lilac, '#ffffff'];
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

export function drawSparkle(ctx, x, y, r, color, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(0, -r); ctx.quadraticCurveTo(r * 0.16, -r * 0.16, r, 0); ctx.quadraticCurveTo(r * 0.16, r * 0.16, 0, r);
  ctx.quadraticCurveTo(-r * 0.16, r * 0.16, -r, 0); ctx.quadraticCurveTo(-r * 0.16, -r * 0.16, 0, -r); ctx.fill();
  ctx.restore();
}

export class FX {
  constructor() { this.p = []; }
  clear() { this.p = []; }
  spawn(kind, x, y, o = {}) {
    const p = { kind, x, y, vx: o.vx ?? rand(-40, 40), vy: o.vy ?? rand(-60, -10), t: 0, life: o.life ?? 1, size: o.size ?? 10,
      color: o.color, rot: rand(0, 6.28), vr: o.vr ?? rand(-6, 6), g: o.g ?? 0, text: o.text, drag: o.drag ?? 0.6, delay: o.delay || 0 };
    this.p.push(p); return p;
  }
  burst(kind, x, y, n, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(o.speed?.[0] ?? 60, o.speed?.[1] ?? 220);
      this.spawn(kind, x + rand(-(o.spread || 0), o.spread || 0), y + rand(-(o.spread || 0), o.spread || 0), {
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + (o.up || 0), life: rand(o.life?.[0] ?? 0.6, o.life?.[1] ?? 1.2),
        size: rand(o.size?.[0] ?? 6, o.size?.[1] ?? 14), color: o.color || (kind === 'confetti' ? pick(CONFETTI) : pick(SPARK_COLORS)), g: o.g ?? 0,
        drag: o.drag, delay: o.delay ? rand(0, o.delay) : 0 });
    }
  }
  text(str, x, y, o = {}) { this.spawn('text', x, y, { vx: 0, vy: o.vy ?? -55, life: o.life ?? 1.4, size: o.size ?? 30, color: o.color || PAL.butter, text: str, drag: 0.2 }); }
  confettiRain(W, n = 90) {
    if (ui.reduceMotion) return;
    for (let i = 0; i < n; i++) this.spawn('confetti', rand(0, W), rand(-120, -10), { vx: rand(-40, 40), vy: rand(80, 220), life: rand(2.2, 3.4), size: rand(7, 13), color: pick(CONFETTI), g: 60, drag: 0.1, delay: rand(0, 0.8) });
  }
  update(dt) {
    for (const p of this.p) {
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.t += dt; p.vy += p.g * dt; const d = Math.pow(1 - Math.min(0.95, p.drag), dt);
      p.vx *= d; p.vy *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    }
    this.p = this.p.filter(p => p.t < p.life);
  }
  draw(ctx, { overlay = false } = {}) { // overlay: only confetti/sparkles (drawn above a celebration card)
    for (const p of this.p) {
      if (p.delay > 0 || (overlay && p.kind !== 'confetti' && p.kind !== 'sparkle')) continue;
      const u = p.t / p.life; const a = Math.min(1, (1 - u) * 2.2, p.t * 12);
      ctx.save(); ctx.globalAlpha = a;
      switch (p.kind) {
        case 'sparkle': { const tw = 0.6 + 0.4 * Math.sin(p.t * 22 + p.rot * 3); drawSparkle(ctx, p.x, p.y, p.size * tw * (1 - u * 0.5), p.color, p.rot * 0.2); break; }
        case 'star': ctx.translate(p.x, p.y); ctx.rotate(p.rot); icon(ctx, 'star', 0, 0, p.size * 2, p.color || PAL.butter); break;
        case 'heart': ctx.translate(p.x + Math.sin(p.t * 5 + p.rot) * 6, p.y); icon(ctx, 'heart', 0, 0, p.size * 2 * (0.6 + 0.4 * Math.min(1, p.t * 6)), p.color || PAL.coral); break;
        case 'confetti': {
          ctx.translate(p.x + Math.sin(p.t * 3 + p.rot) * 10, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.abs(Math.cos(p.t * 7 + p.rot)) * 0.8 + 0.2);
          ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6); break; }
        case 'crumb': ctx.fillStyle = p.color || '#c98b55'; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.35, 0, 7); ctx.fill(); break;
        case 'ring': ctx.strokeStyle = p.color || PAL.butter; ctx.lineWidth = 5 * (1 - u); ctx.beginPath(); ctx.arc(p.x, p.y, p.size + u * 90, 0, 7); ctx.stroke(); break;
        case 'text': {
          const s = 1 + 0.35 * Math.max(0, 1 - p.t * 5);
          ctx.translate(p.x, p.y); ctx.scale(s, s);
          ctx.font = font(p.size); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
          ctx.lineWidth = 7; ctx.strokeStyle = PAL.cocoa; ctx.strokeText(p.text, 0, 0); ctx.fillStyle = p.color; ctx.fillText(p.text, 0, 0); break; }
        case 'z': ctx.font = font(p.size); ctx.fillStyle = PAL.lilac; ctx.textAlign = 'center'; ctx.fillText('z', p.x, p.y); break;
      }
      ctx.restore();
    }
  }
}

// The glowing finger trail. Points carry time so it can fade.
export class Trail {
  constructor() { this.pts = []; this.down = false; this.endT = 0; this.tint = null; this.tintT = 0; this.dist = 0; }
  start(p, time) { this.pts = [{ x: p.x, y: p.y }]; this.down = true; this.tint = null; this.dist = 0; this.startT = time; }
  add(p, fx) {
    const l = this.pts[this.pts.length - 1];
    const d = Math.hypot(p.x - l.x, p.y - l.y); if (d < 2) return;
    this.pts.push({ x: p.x, y: p.y }); this.dist += d;
    if (fx && this.dist > 16) {
      this.dist = 0;
      fx.spawn('sparkle', p.x + rand(-6, 6), p.y + rand(-6, 6), { vx: rand(-30, 30), vy: rand(-50, 10), life: rand(0.5, 0.9), size: rand(5, 11), color: pick(SPARK_COLORS) });
    }
  }
  end(time) { this.down = false; this.endT = time; }
  setResult(ok, time) { this.tint = ok ? 'ok' : 'bad'; this.tintT = time; }
  visible(time) { return this.pts.length > 1 && (this.down || time - this.endT < 0.9); }
  draw(ctx, time) {
    if (!this.visible(time)) return;
    const a = this.down ? 1 : Math.max(0, 1 - (time - this.endT) / 0.9);
    const wob = this.tint === 'bad' ? Math.max(0, 1 - (time - this.tintT) * 2) * 7 : 0;
    const core = this.tint === 'ok' ? '#fff27a' : this.tint === 'bad' ? '#ff9fb0' : '#fff7d6';
    const glow = this.tint === 'ok' ? 'rgba(255,214,90,0.45)' : this.tint === 'bad' ? 'rgba(239,138,106,0.4)' : 'rgba(255,236,170,0.4)';
    const path = () => {
      ctx.beginPath();
      this.pts.forEach((p, i) => { const ox = wob ? Math.sin(time * 40 + i) * wob : 0; i ? ctx.lineTo(p.x + ox, p.y) : ctx.moveTo(p.x + ox, p.y); });
    };
    ctx.save(); ctx.globalAlpha = a; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    path(); ctx.strokeStyle = glow; ctx.lineWidth = 30; ctx.stroke();
    path(); ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 14; ctx.stroke();
    path(); ctx.strokeStyle = core; ctx.lineWidth = 6; ctx.stroke();
    const h = this.pts[this.pts.length - 1];
    if (this.down) { // glowing fingertip
      const g = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, 30); g.addColorStop(0, 'rgba(255,255,240,0.95)'); g.addColorStop(1, 'rgba(255,230,150,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(h.x, h.y, 30, 0, 7); ctx.fill();
      drawSparkle(ctx, h.x, h.y, 12 + Math.sin(time * 18) * 3, '#ffffff', time * 2);
    }
    ctx.restore();
  }
}
