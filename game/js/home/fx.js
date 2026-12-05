// Lightweight particle system for the home scene (and anyone else who wants it).
// fx.spawn(kind, x, y, opts) ; fx.burst(kind, x, y, n, opts) ; fx.update(dt) ; fx.draw(ctx)
// kinds: fluff, heart, sparkle, bubble, crumb, fur, drop, note, zzz, poof, kibble, text, star, angry, dust
// 3D: createFx(project) with project(vec3) -> { x, y, behind, dist }. fx.spawn3(kind, pos, { v:[x,y,z] m/s, g m/s^2,
//   floor (y in m), size (px at 1.5 m) }) particles live in the world and are drawn where the camera sees them.
//   fx.hearts3(pos, n, big), fx.burst3(kind, pos, n, { speed:[a,b] m/s, up }), fx.text3(pos, str, color, size).
// Floating text never stacks: at most two lines at once, older ones fade out quickly and new ones step aside.
import { PAL, icon, font } from '../ui.js';

export function createFx(project = null) {
  const list = [];
  const R = (a, b) => a + Math.random() * (b - a);
  const fx = {
    list,
    spawn(kind, x, y, o = {}) {
      const p = { kind, x, y, vx: o.vx ?? 0, vy: o.vy ?? 0, g: o.g ?? 0, life: o.life ?? 1.2, age: 0, size: o.size ?? 22,
        rot: o.rot ?? 0, vr: o.vr ?? 0, color: o.color, text: o.text, floor: o.floor ?? null, drag: o.drag ?? 0, wob: R(0, 6), stuck: false };
      if (kind === 'text') this._textSlot(p);
      list.push(p); if (list.length > 400) list.shift();
      return p;
    },
    _textSlot(p) {
      const texts = list.filter(q => q.kind === 'text' && q.age < q.life);
      for (const q of texts.slice(0, Math.max(0, texts.length - 1))) q.life = Math.min(q.life, q.age + 0.25);
      const last = texts[texts.length - 1];
      if (last) { // step aside from the line still showing
        const lx = last.w ? last.sx ?? p.x : last.x, ly = last.w ? last.sy ?? p.y : last.y;
        if (!p.w && Math.abs(lx - p.x) < 160 && Math.abs(ly - p.y) < 40) p.y = ly - 42;
        if (p.w) p.dy = (last.dy || 0) - 40;
      }
    },
    spawn3(kind, pos, o = {}) {
      const v = o.v || [0, 0, 0];
      const p = this.spawn(kind, 0, 0, { ...o, vx: 0, vy: 0, g: 0, floor: null });
      p.w = { x: pos.x, y: pos.y, z: pos.z }; p.v = { x: v[0], y: v[1], z: v[2] }; p.g3 = o.g ?? 0; p.floor3 = o.floor ?? null; p.drag3 = o.drag ?? 0;
      if (kind === 'text') { const tx = list.filter(q => q.kind === 'text' && q !== p && q.age < q.life); p.dy = tx.length ? (tx[tx.length - 1].dy || 0) - 40 : 0; }
      return p;
    },
    burst3(kind, pos, n, o = {}) {
      for (let i = 0; i < n; i++) {
        const sp = R(o.speed?.[0] ?? 0.3, o.speed?.[1] ?? 1), a = R(0, Math.PI * 2), up = o.up ?? 0.5;
        const vy = R(up * 0.5, up * 1.2) * sp, hz = Math.sqrt(Math.max(0, 1 - Math.min(1, up))) * sp;
        const j = o.jitter || 0;
        this.spawn3(kind, { x: pos.x + R(-j, j), y: pos.y + R(-j, j), z: pos.z + R(-j, j) }, { ...o, v: [Math.cos(a) * (hz || sp * 0.6), vy, Math.sin(a) * (hz || sp * 0.6)], life: R((o.life ?? 1) * 0.7, (o.life ?? 1) * 1.2), size: (o.size ?? 20) * R(0.7, 1.2), vr: R(-4, 4) });
      }
    },
    hearts3(pos, n = 3, big = false) {
      for (let i = 0; i < n; i++) this.spawn3('heart', { x: pos.x + R(-0.03, 0.03), y: pos.y + R(-0.02, 0.02), z: pos.z + R(-0.03, 0.03) }, { v: [R(-0.08, 0.08), R(0.25, 0.4), R(-0.08, 0.08)], life: R(1.1, 1.6), size: (big ? 30 : 22) * R(0.8, 1.15), color: [PAL.coral, PAL.rose, '#ff6f91'][i % 3] });
    },
    text3(pos, str, color = PAL.terracotta, size = 24) { return this.spawn3('text', pos, { v: [0, 0.12, 0], life: 1.4, text: str, color, size }); },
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
        if (p.w) {
          p.v.y -= p.g3 * dt;
          if (p.drag3) { const k = Math.exp(-p.drag3 * dt); p.v.x *= k; p.v.z *= k; p.v.y *= p.g3 ? 1 : k; }
          p.w.x += p.v.x * dt; p.w.y += p.v.y * dt; p.w.z += p.v.z * dt; p.rot += p.vr * dt;
          if (p.floor3 != null && p.w.y <= p.floor3) {
            p.w.y = p.floor3;
            if (p.kind === 'drop') { p.stuck = true; p.kind = 'puddle'; p.age = Math.max(p.age, p.life - 0.8); }
            else if (Math.abs(p.v.y) > 0.4) { p.v.y *= -0.3; p.v.x *= 0.6; p.v.z *= 0.6; } else { p.v.x = p.v.y = p.v.z = 0; p.stuck = true; }
          }
          continue;
        }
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
    rects: [], // screen boxes of the floating words drawn this frame (the HUD's "+N" ticks steer clear of them)
    draw(ctx) {
      this.rects.length = 0;
      for (const p of list) {
        const k = p.age / p.life, a = Math.min(1, (1 - k) * 3, p.age * 10);
        let scl = 1;
        if (p.w) {
          if (!project) continue;
          const q = project(p.w); if (q.behind) continue;
          p.x = q.x; p.y = q.y + (p.dy || 0) * Math.min(1, p.age * 4); p.sx = p.x; p.sy = p.y;
          scl = p.kind === 'text' ? 1 : Math.max(0.35, Math.min(2.2, 1.5 / Math.max(0.2, q.dist)));
        }
        if (p.kind === 'text' && fx.avoid) { // floating words never sit on a dog's face: lift them above it (or beside it)
          ctx.font = font(p.size, 900); const tw = ctx.measureText(p.text).width;
          for (const c of fx.avoid()) {
            if (Math.abs(p.x - c.x) < tw / 2 + c.r * 0.9 && Math.abs(p.y - c.y) < p.size * 0.6 + c.r * 0.9) {
              const upY = c.y - c.r * 0.9 - p.size * 0.75;
              if (upY > (fx.top || 0) + p.size) p.y = upY; else p.x = c.x + (p.x >= c.x ? 1 : -1) * (c.r * 0.9 + tw / 2 + 8);
            }
          }
          p.sx = p.x; p.sy = p.y;
        }
        ctx.save(); ctx.globalAlpha = Math.max(0, a); ctx.translate(p.x, p.y);
        if (scl !== 1) ctx.scale(scl, scl);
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
            if (a > 0.15) { const tw = ctx.measureText(p.text).width; fx.rects.push({ x0: p.x - tw / 2 - 6, x1: p.x + tw / 2 + 6, y0: p.y - p.size * 0.6, y1: p.y + p.size * 0.6 }); }
            ctx.fillStyle = p.color || PAL.terracotta; ctx.fillText(p.text, 0, 0); break;
        }
        ctx.restore();
      }
    },
  };
  return fx;
}
