// Lightweight particle system for the home scene (and anyone else who wants it).
// fx.spawn(kind, x, y, opts) ; fx.burst(kind, x, y, n, opts) ; fx.update(dt) ; fx.draw(ctx)
// kinds: fluff, heart, sparkle, bubble, crumb, fur, drop, note, zzz, poof, kibble, text, star, angry, dust
import { PAL, icon, font } from '../ui.js';

export function createFx() {
  const list = [];
  const R = (a, b) => a + Math.random() * (b - a);
  const fx = {
    list,
    spawn(kind, x, y, o = {}) {
      const p = { kind, x, y, vx: o.vx ?? 0, vy: o.vy ?? 0, g: o.g ?? 0, life: o.life ?? 1.2, age: 0, size: o.size ?? 22,
        rot: o.rot ?? 0, vr: o.vr ?? 0, color: o.color, text: o.text, floor: o.floor ?? null, drag: o.drag ?? 0, wob: R(0, 6), stuck: false };
      list.push(p); if (list.length > 400) list.shift();
      return p;
    },
    burst(kind, x, y, n, o = {}) {
      for (let i = 0; i < n; i++) {
        const a = o.angle ?? R(0, Math.PI * 2), sp = R(o.speed?.[0] ?? 60, o.speed?.[1] ?? 180), spread = o.spread ?? Math.PI * 2;
        const ang = o.angle != null ? a + R(-spread / 2, spread / 2) : a;
        this.spawn(kind, x + R(-(o.jitter || 0), o.jitter || 0), y + R(-(o.jitter || 0), o.jitter || 0),
          { ...o, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: R((o.life ?? 1) * 0.7, (o.life ?? 1) * 1.2), size: (o.size ?? 20) * R(0.7, 1.2), vr: R(-4, 4) });
      }
    },
    hearts(x, y, n = 3, big = false) {
      for (let i = 0; i < n; i++) this.spawn('heart', x + R(-18, 18), y + R(-8, 8), { vx: R(-25, 25), vy: R(-90, -60), life: R(1.1, 1.7), size: (big ? 30 : 22) * R(0.8, 1.15), color: [PAL.coral, PAL.rose, '#ff6f91'][i % 3] });
    },
    text(x, y, str, color = PAL.terracotta, size = 24) { this.spawn('text', x, y, { vy: -50, life: 1.4, text: str, color, size }); },
    update(dt) {
      for (const p of list) {
        p.age += dt;
        if (p.stuck) continue;
        p.vy += p.g * dt;
        if (p.drag) { p.vx *= Math.exp(-p.drag * dt); p.vy *= Math.exp(-p.drag * dt * (p.g ? 0.2 : 1)); }
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        if (p.floor != null && p.y >= p.floor) {
          p.y = p.floor;
          if (p.kind === 'drop') { p.stuck = true; p.kind = 'puddle'; p.age = Math.max(p.age, p.life - 0.8); }
          else if (Math.abs(p.vy) > 60) { p.vy *= -0.3; p.vx *= 0.6; } else { p.vy = 0; p.vx *= 0.8; p.stuck = true; }
        }
      }
      for (let i = list.length - 1; i >= 0; i--) if (list[i].age >= list[i].life) list.splice(i, 1);
    },
    clear() { list.length = 0; },
    draw(ctx) {
      for (const p of list) {
        const k = p.age / p.life, a = Math.min(1, (1 - k) * 3, p.age * 10);
        ctx.save(); ctx.globalAlpha = Math.max(0, a); ctx.translate(p.x, p.y);
        switch (p.kind) {
          case 'heart': {
            const s = p.size * (0.6 + Math.min(1, p.age * 6) * 0.4) * (1 + 0.08 * Math.sin(p.age * 12));
            ctx.translate(Math.sin(p.age * 5 + p.wob) * 6, 0);
            icon(ctx, 'heart', 0, 0, s, p.color || PAL.coral);
            ctx.globalAlpha *= 0.6; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-s * 0.18, -s * 0.12, s * 0.08, 0, 7); ctx.fill();
            break; }
          case 'sparkle': case 'star': {
            ctx.rotate(p.rot); const s = p.size * (1 - k * 0.5) * (0.6 + 0.4 * Math.abs(Math.sin(p.age * 10 + p.wob)));
            icon(ctx, p.kind === 'star' ? 'star' : 'sparkle', 0, 0, s, p.color || (p.kind === 'star' ? PAL.butter : '#fffbe0'));
            break; }
          case 'bubble': {
            const s = p.size * (0.5 + Math.min(1, p.age * 4) * 0.5);
            ctx.translate(Math.sin(p.age * 4 + p.wob) * 4, 0);
            ctx.fillStyle = 'rgba(220,240,255,0.35)'; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.6;
            ctx.beginPath(); ctx.arc(0, 0, s / 2, 0, 7); ctx.fill(); ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(-s * 0.16, -s * 0.16, s * 0.1, 0, 7); ctx.fill();
            ctx.strokeStyle = 'rgba(244,167,185,0.5)'; ctx.beginPath(); ctx.arc(0, 0, s / 2 - 2, 0.3, 1.2); ctx.stroke();
            break; }
          case 'crumb': case 'kibble':
            ctx.rotate(p.rot); ctx.fillStyle = p.color || '#a8683a';
            ctx.beginPath(); ctx.ellipse(0, 0, p.size * 0.22, p.size * 0.16, 0, 0, 7); ctx.fill(); break;
          case 'fur':
            ctx.rotate(p.rot + Math.sin(p.age * 3 + p.wob) * 0.6); ctx.strokeStyle = p.color || '#d9874a'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
            for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(i * 4, -p.size * 0.25, i * 6, -p.size * 0.45); ctx.stroke(); }
            break;
          case 'drop':
            ctx.rotate(Math.atan2(p.vy, p.vx) + Math.PI / 2); ctx.fillStyle = p.color || '#7cc4ee';
            ctx.beginPath(); ctx.moveTo(0, -p.size * 0.35); ctx.quadraticCurveTo(p.size * 0.22, 0, 0, p.size * 0.2); ctx.quadraticCurveTo(-p.size * 0.22, 0, 0, -p.size * 0.35); ctx.fill(); break;
          case 'puddle':
            ctx.fillStyle = 'rgba(124,196,238,0.5)'; ctx.beginPath(); ctx.ellipse(0, 0, p.size * 0.35, p.size * 0.12, 0, 0, 7); ctx.fill(); break;
          case 'note':
            ctx.translate(Math.sin(p.age * 5 + p.wob) * 5, 0); ctx.fillStyle = p.color || PAL.cocoa; ctx.strokeStyle = p.color || PAL.cocoa; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.ellipse(0, 0, 5, 4, -0.4, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(4, -1); ctx.lineTo(4, -15); ctx.lineTo(10, -12); ctx.stroke(); break;
          case 'zzz':
            ctx.font = font(p.size, 900); ctx.textAlign = 'center'; ctx.fillStyle = p.color || '#7a8fc9';
            ctx.translate(Math.sin(p.age * 3 + p.wob) * 6, 0); ctx.fillText('z', 0, 0); break;
          case 'poof': {
            const s = p.size * (0.4 + k * 1.1); ctx.fillStyle = p.color || 'rgba(255,255,255,0.85)';
            ctx.beginPath(); ctx.arc(0, 0, s * 0.5, 0, 7); ctx.arc(s * 0.35, -s * 0.15, s * 0.35, 0, 7); ctx.arc(-s * 0.35, -s * 0.1, s * 0.35, 0, 7); ctx.fill(); break; }
          case 'fluff': { // a soft little cloud of brushed-out undercoat
            const s = p.size * (0.5 + Math.min(1, p.age * 3) * 0.5 + k * 0.4);
            ctx.translate(Math.sin(p.age * 3 + p.wob) * 6, 0); ctx.rotate(p.rot * 0.2); ctx.globalAlpha *= 0.85;
            ctx.fillStyle = p.color || '#f3dcc0';
            ctx.beginPath(); ctx.arc(0, 0, s * 0.32, 0, 7); ctx.arc(s * 0.26, s * 0.06, s * 0.24, 0, 7); ctx.arc(-s * 0.26, s * 0.08, s * 0.22, 0, 7); ctx.arc(s * 0.05, -s * 0.2, s * 0.22, 0, 7); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.arc(-s * 0.08, -s * 0.12, s * 0.12, 0, 7); ctx.fill();
            break; }
          case 'dust':
            ctx.fillStyle = p.color || 'rgba(200,170,140,0.6)'; ctx.beginPath(); ctx.arc(0, 0, p.size * (0.3 + k * 0.5), 0, 7); ctx.fill(); break;
          case 'angry': {
            ctx.strokeStyle = p.color || '#d84a3a'; ctx.lineWidth = 3.2; ctx.lineCap = 'round'; const s = p.size * 0.3 * (1 + 0.15 * Math.sin(p.age * 20));
            for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(s * 0.3, s * 0.3); ctx.quadraticCurveTo(s * 0.4, s, s, s * 0.5); ctx.stroke(); }
            break; }
          case 'text':
            ctx.font = font(p.size, 900); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.lineJoin = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = '#fff'; ctx.strokeText(p.text, 0, 0);
            ctx.fillStyle = p.color || PAL.terracotta; ctx.fillText(p.text, 0, 0); break;
        }
        ctx.restore();
      }
    },
  };
  return fx;
}
