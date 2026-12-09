// Backyard training ground: sky, fence with bunting, hedge, striped lawn, training mat, props.
// drawYard(ctx, { top, bottom, ground, matX, time }) draws a cached static layer + live clouds.
import { W } from '../config.js';
import { game } from '../game.js';
import { PAL, roundRect, icon } from '../ui.js';

let cache = null;
function seeded(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

function paintStatic(ctx, top, bottom, ground, matX) {
  const hgt = bottom - top;
  const horizon = top + Math.min(hgt * 0.36, Math.max(hgt * 0.24, ground - top - 260));
  const R = seeded(7);
  // sky
  const sky = ctx.createLinearGradient(0, top, 0, horizon);
  sky.addColorStop(0, '#9fd3ef'); sky.addColorStop(0.7, '#cfeaf6'); sky.addColorStop(1, '#f3f8ea');
  ctx.fillStyle = sky; ctx.fillRect(0, top, W, horizon - top + 30);
  // sun
  const sg = ctx.createRadialGradient(W - 86, top + 58, 8, W - 86, top + 58, 120);
  sg.addColorStop(0, 'rgba(255,246,200,1)'); sg.addColorStop(0.25, 'rgba(255,230,150,0.75)'); sg.addColorStop(1, 'rgba(255,230,150,0)');
  ctx.fillStyle = sg; ctx.fillRect(W - 220, top, 220, 190);
  ctx.fillStyle = '#fff4c4'; ctx.beginPath(); ctx.arc(W - 86, top + 58, 26, 0, 7); ctx.fill();
  // far hills
  ctx.fillStyle = '#b9dcb4'; ctx.beginPath(); ctx.moveTo(0, horizon);
  for (let x = 0; x <= W; x += 20) ctx.lineTo(x, horizon - 38 - Math.sin(x / 90) * 16 - Math.sin(x / 37 + 1) * 6);
  ctx.lineTo(W, horizon + 20); ctx.lineTo(0, horizon + 20); ctx.fill();
  // trees peeking over the fence
  for (const [tx, tr, c] of [[46, 46, '#86bb84'], [104, 34, '#7cb27a'], [W - 60, 52, '#80b77f'], [W - 130, 30, '#8fc28c']]) {
    ctx.fillStyle = '#8a6249'; ctx.fillRect(tx - 5, horizon - tr * 0.6, 10, tr);
    ctx.fillStyle = c; for (const [ox, oy, rr] of [[0, -tr * 1.25, tr * 0.7], [-tr * 0.45, -tr * 0.85, tr * 0.6], [tr * 0.45, -tr * 0.85, tr * 0.62]]) { ctx.beginPath(); ctx.arc(tx + ox, horizon + oy, rr, 0, 7); ctx.fill(); }
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.arc(tx - tr * 0.2, horizon - tr * 1.45, tr * 0.3, 0, 7); ctx.fill();
  }
  // lawn
  const lawnTop = horizon + 8;
  const lg = ctx.createLinearGradient(0, lawnTop, 0, bottom);
  lg.addColorStop(0, '#a8d58c'); lg.addColorStop(1, '#7fbf6c');
  ctx.fillStyle = lg; ctx.fillRect(0, lawnTop, W, bottom - lawnTop);
  // mowing stripes converging to a vanishing point
  ctx.save(); ctx.beginPath(); ctx.rect(0, lawnTop, W, bottom - lawnTop); ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  const vx = W / 2, vy = lawnTop - 260;
  for (let i = -8; i <= 8; i += 2) {
    ctx.beginPath(); ctx.moveTo(vx, vy); ctx.lineTo(W / 2 + i * 120, bottom + 40); ctx.lineTo(W / 2 + (i + 1) * 120, bottom + 40); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // fence
  const fTop = horizon - 54, fBot = horizon + 22;
  ctx.fillStyle = 'rgba(70,110,60,0.22)'; ctx.fillRect(0, fBot - 2, W, 14);
  for (const ry of [fTop + 20, fBot - 22]) { ctx.fillStyle = '#efe2cc'; ctx.fillRect(0, ry, W, 10); ctx.fillStyle = 'rgba(90,61,49,0.25)'; ctx.fillRect(0, ry + 8, W, 2); }
  for (let x = 6; x < W; x += 31) {
    ctx.fillStyle = '#fbf3e4'; ctx.beginPath(); ctx.moveTo(x, fBot); ctx.lineTo(x, fTop + 10); ctx.lineTo(x + 10, fTop); ctx.lineTo(x + 20, fTop + 10); ctx.lineTo(x + 20, fBot); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,61,49,0.45)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = 'rgba(90,61,49,0.08)'; ctx.fillRect(x + 14, fTop + 10, 6, fBot - fTop - 10);
  }
  // bunting
  ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 1.5; ctx.beginPath();
  const by = fTop - 4; const sag = 22;
  for (let x = 0; x <= W; x += 10) { const u = (x % 270) / 270; ctx.lineTo(x, by + Math.sin(u * Math.PI) * sag); }
  ctx.stroke();
  const flagCols = [PAL.coral, PAL.butter, PAL.sky, PAL.rose, PAL.sage, PAL.lilac];
  let fi = 0;
  for (let x = 14; x < W; x += 28) {
    const u = (x % 270) / 270, y = by + Math.sin(u * Math.PI) * sag;
    ctx.fillStyle = flagCols[fi++ % flagCols.length]; ctx.beginPath(); ctx.moveTo(x - 9, y); ctx.lineTo(x + 9, y + 1); ctx.lineTo(x, y + 20); ctx.closePath(); ctx.fill();
  }
  // hedge with flowers
  for (let x = -20; x < W + 30; x += 38) {
    const r = 26 + R() * 12; ctx.fillStyle = R() < 0.5 ? '#6fa86a' : '#78b072';
    ctx.beginPath(); ctx.arc(x, fBot + 4, r, Math.PI, 0); ctx.fill();
  }
  ctx.fillStyle = '#6fa86a'; ctx.fillRect(0, fBot + 2, W, 10);
  for (let i = 0; i < 26; i++) { const x = R() * W, y = fBot - R() * 22; ctx.fillStyle = R() < 0.5 ? '#ffd1dc' : '#fff1a8'; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 7); ctx.fill(); }
  // grass tufts
  ctx.strokeStyle = 'rgba(60,120,60,0.45)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    const y = lawnTop + 26 + R() * (bottom - lawnTop - 30), x = R() * W, s = 0.5 + (y - lawnTop) / (bottom - lawnTop);
    ctx.beginPath(); ctx.moveTo(x - 4 * s, y - 7 * s); ctx.lineTo(x, y); ctx.lineTo(x + 1, y - 9 * s); ctx.moveTo(x, y); ctx.lineTo(x + 5 * s, y - 6 * s); ctx.stroke();
  }
  // little daisies
  for (let i = 0; i < 16; i++) {
    const x = R() < 0.5 ? R() * 120 : W - R() * 120, y = lawnTop + 40 + R() * (bottom - lawnTop - 50);
    ctx.fillStyle = '#ffffff'; for (let k = 0; k < 5; k++) { const a = k * 1.256; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 4, y + Math.sin(a) * 4, 3, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#ffd25a'; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 7); ctx.fill();
  }
  // training mat (oval rug with stitched border and paw motif)
  const mw = Math.min(210, W * 0.39), mh = mw * 0.26;
  ctx.fillStyle = 'rgba(40,70,30,0.22)'; ctx.beginPath(); ctx.ellipse(matX, ground + 8, mw + 8, mh + 6, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#e98f70'; ctx.beginPath(); ctx.ellipse(matX, ground + 2, mw, mh, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#f6c9a0'; ctx.beginPath(); ctx.ellipse(matX, ground + 2, mw * 0.84, mh * 0.74, 0, 0, 7); ctx.fill();
  ctx.setLineDash([7, 6]); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(matX, ground + 2, mw * 0.92, mh * 0.86, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  ctx.save(); ctx.translate(0, ground + 2); ctx.scale(1, 0.35);
  for (const ox of [-0.62, 0.62]) icon(ctx, 'paw', matX + ox * mw, 0, 34, 'rgba(200,100,74,0.55)');
  ctx.restore();
  // props: agility cone (left) and treat jar (right)
  const cx = 52, cy = Math.min(bottom - 30, ground + 30);
  ctx.fillStyle = 'rgba(40,70,30,0.25)'; ctx.beginPath(); ctx.ellipse(cx, cy + 2, 26, 7, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#f08a4b'; ctx.beginPath(); ctx.moveTo(cx - 20, cy); ctx.lineTo(cx - 4, cy - 52); ctx.lineTo(cx + 4, cy - 52); ctx.lineTo(cx + 20, cy); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(cx - 13, cy - 18); ctx.lineTo(cx - 9, cy - 32); ctx.lineTo(cx + 9, cy - 32); ctx.lineTo(cx + 13, cy - 18); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d9692f'; roundRect(ctx, cx - 26, cy - 4, 52, 8, 3); ctx.fill();
  const jx = W - 58, jy = Math.min(bottom - 26, ground + 26);
  ctx.fillStyle = 'rgba(40,70,30,0.25)'; ctx.beginPath(); ctx.ellipse(jx, jy + 2, 30, 7, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(220,240,250,0.75)'; roundRect(ctx, jx - 24, jy - 56, 48, 56, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(90,61,49,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  for (const [bx, by2, r] of [[-10, -12, 0.3], [8, -14, -0.4], [-2, -26, 0.1], [10, -30, 0.6], [-11, -34, -0.2]]) {
    ctx.save(); ctx.translate(jx + bx, jy + by2); ctx.rotate(r); icon(ctx, 'bone', 0, 0, 22, '#e2a868'); ctx.restore();
  }
  ctx.fillStyle = PAL.coral; roundRect(ctx, jx - 27, jy - 66, 54, 14, 5); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; roundRect(ctx, jx - 18, jy - 50, 6, 34, 3); ctx.fill();
}

export function drawYard(ctx, { top, bottom, ground, matX = W / 2, time = 0 }) {
  const pr = game.pixelRatio || 1;
  const key = [top, bottom, ground, matX, pr].join('|');
  if (!cache || cache.key !== key) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(W * pr); c.height = Math.ceil((bottom - top) * pr);
    const cx = c.getContext('2d'); cx.scale(pr, pr); cx.translate(0, -top);
    paintStatic(cx, top, bottom, ground, matX);
    cache = { key, c };
  }
  ctx.drawImage(cache.c, 0, top, W, bottom - top);
  // drifting clouds
  const hgt = bottom - top;
  ctx.save(); ctx.beginPath(); ctx.rect(0, top, W, bottom - top); ctx.clip();
  for (const [sp, y, s, off] of [[9, 0.08, 1, 0], [6, 0.17, 0.7, 260], [12, 0.05, 0.55, 420]]) {
    const x = ((time * sp + off) % (W + 200)) - 100, yy = top + Math.min(hgt * y, 120) + 20;
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    for (const [ox, oy, r] of [[0, 0, 22], [24, -10, 26], [50, 0, 20], [26, 6, 20]]) { ctx.beginPath(); ctx.arc(x + ox * s * 1.4, yy + oy * s * 1.4, r * s * 1.4, 0, 7); ctx.fill(); }
  }
  ctx.restore();
}

// A little butterfly (puppy distraction).
export function drawButterfly(ctx, x, y, t, color = '#f6a6c9') {
  const flap = Math.abs(Math.sin(t * 18));
  ctx.save(); ctx.translate(x, y); ctx.scale(1.7, 1.7); ctx.rotate(Math.sin(t * 3) * 0.2);
  ctx.fillStyle = color;
  for (const s of [-1, 1]) {
    ctx.save(); ctx.scale(s * (0.35 + 0.65 * flap), 1);
    ctx.beginPath(); ctx.ellipse(8, -5, 9, 7, -0.5, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(6, 5, 6, 5, 0.5, 0, 7); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = PAL.cocoa; ctx.beginPath(); ctx.ellipse(0, 0, 2, 7, 0, 0, 7); ctx.fill();
  ctx.restore();
}

// Treat biscuit used as the lure.
export function drawTreat(ctx, x, y, s = 1, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  ctx.fillStyle = 'rgba(59,42,34,0.25)'; ctx.beginPath(); ctx.ellipse(2, 16, 16, 5, 0, 0, 7); ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = '#8a5530';
  const bone = (c) => {
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-14, -5.5, 28, 11, 5) : ctx.rect(-14, -5.5, 28, 11);
    for (const [px, py] of [[-15, -6], [-15, 6], [15, -6], [15, 6]]) { ctx.moveTo(px + 7, py); ctx.arc(px, py, 7, 0, 7); }
    ctx.fillStyle = c;
  };
  bone('#e2a868'); ctx.stroke(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.ellipse(-4, -3, 8, 2.2, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#b97a45'; for (const [dx, dy] of [[-6, 1], [3, 2], [8, -1]]) { ctx.beginPath(); ctx.arc(dx, dy, 1.4, 0, 7); ctx.fill(); }
  ctx.restore();
}

// Open hand used as the lure when there are no treats.
export function drawHandLure(ctx, x, y, s = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = '#ffd9bd'; ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(0, 6, 13, 12, 0, 0, 7); ctx.fill(); ctx.stroke();
  for (const [fx, fy, r] of [[-10, -8, -0.4], [-3.5, -12, -0.1], [3.5, -12, 0.1], [10, -8, 0.4]]) {
    ctx.save(); ctx.translate(fx, fy); ctx.rotate(r); ctx.beginPath(); ctx.ellipse(0, 0, 3.6, 8, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  ctx.restore();
}

// Prize rosette for celebrations.
export function drawRosette(ctx, x, y, r, t, color = PAL.coral) {
  ctx.save(); ctx.translate(x, y);
  for (const s of [-1, 1]) {
    ctx.fillStyle = s < 0 ? color : PAL.terracotta;
    ctx.beginPath(); ctx.moveTo(s * r * 0.2, r * 0.4); ctx.lineTo(s * r * 0.75, r * 1.7); ctx.lineTo(s * r * 0.45, r * 1.5); ctx.lineTo(s * r * 0.25, r * 1.8); ctx.lineTo(-s * r * 0.15, r * 0.5); ctx.closePath(); ctx.fill();
  }
  ctx.rotate(Math.sin(t * 2) * 0.05);
  ctx.fillStyle = color; ctx.beginPath();
  for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2, rr = r * (i % 2 ? 0.86 : 1); ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  ctx.fill(); ctx.strokeStyle = PAL.cocoa; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = PAL.cream; ctx.beginPath(); ctx.arc(0, 0, r * 0.68, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PAL.butter; ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, 7); ctx.fill();
  icon(ctx, 'star', 0, 0, r * 0.85, '#ffb938');
  ctx.restore();
}
