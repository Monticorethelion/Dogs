// Dog head: one parametric 3/4 head used by both the side view (yaw ~0.8) and the front view (yaw ~0).
// Features sit on a sphere and are projected, so turning the head (lookAt, spin) is continuous.
// Draw in the head frame: origin = cranium centre, +x = the direction the dog faces.
import { ell, fluffEll, capsule, mix } from './util.js';
import { TAU, clamp, lerp } from '../maths.js';

const EYE_DARK = '#20140f';
const NOSE = '#2b201c';
const MOUTH = '#6e2f33';
const TONGUE = '#f28c9b';
const TONGUE_D = '#d9667a';
const BLUSH = 'rgba(244,140,150,';
const WHITE = '#ffffff';

let gIris = null, gHead = null, gIrisBlue = null;
function grads(ctx) {
  if (gIris) return;
  gIris = ctx.createRadialGradient(0, 0.45, 0.05, 0, 0.1, 1.05);
  gIris.addColorStop(0, '#7a4f36'); gIris.addColorStop(0.45, '#3a2419'); gIris.addColorStop(1, EYE_DARK);
  gIrisBlue = ctx.createRadialGradient(0, 0.4, 0.05, 0, 0.1, 1.05);
  gIrisBlue.addColorStop(0, '#9fd3f2'); gIrisBlue.addColorStop(0.5, '#4f8fc0'); gIrisBlue.addColorStop(1, '#23476a');
  gHead = ctx.createRadialGradient(-0.35, -0.5, 0.05, -0.1, -0.1, 1.35);
  gHead.addColorStop(0, 'rgba(255,255,255,0.28)'); gHead.addColorStop(0.45, 'rgba(255,255,255,0.0)');
  gHead.addColorStop(0.8, 'rgba(70,40,30,0.0)'); gHead.addColorStop(1, 'rgba(70,40,30,0.22)');
}

// scratch
const S = { bx: 0, by: 0, tx: 0, ty: 0, nx: 0, ny: 0 };
const E1 = { x: 0, y: 0, rx: 0, ry: 0, vis: 0 }, E2 = { x: 0, y: 0, rx: 0, ry: 0, vis: 0 };
const EA = { x: 0, y: 0, vis: 0, s: 0 }, EB = { x: 0, y: 0, vis: 0, s: 0 };
const EYES2 = [E1, E2];

function proj(R, phi, beta, out) {
  out.x = R * Math.cos(beta) * Math.sin(phi);
  out.y = -R * Math.sin(beta);
  out.vis = Math.cos(beta) * Math.cos(phi);
  return out;
}

// st: { yaw, t, exp, mouth, tongue, eyesClosed, blink, peek, earPerk, earSwing, look:{x,y}, chew, lap,
//       front (bool), dirty, seed, tilt }
export function drawHead(ctx, P, st) {
  grads(ctx);
  const R = P.headR, pal = P.pal, ow = P.ow, T = P.T;
  const yaw = st.yaw;
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  const pp = P.pp;

  // ---- geometry ----
  const crx = R * (1.0 + 0.06 * cy + 0.04 * pp), cry = R * (0.93 + 0.03 * pp);
  // snout
  const sl = P.snoutLen + R * 0.22;
  const del = 0.06 + (P.snout === 'flat' ? 0.15 : 0);
  S.bx = R * 0.6 * sy; S.by = R * (0.3 + 0.08 * cy);
  const dx = sy * Math.cos(del), dy = Math.sin(del) + 0.25 * cy;
  S.tx = S.bx + dx * sl; S.ty = S.by + dy * sl * (0.55 + 0.45 * sy) * (P.snout === 'long' ? 1.15 : 1);
  if (cy > 0.5) S.ty += (P.snout === 'long' ? 0.18 : P.snout === 'medium' ? 0.08 : 0) * R * cy;
  const rs = P.snoutR, rt = rs * 0.95;
  const muzW = rs * (1 + 0.5 * cy);

  // eyes
  const es = 0.5 + 0.04 * pp - 0.06 * cy;
  const be = 0.1 - 0.06 * pp;
  proj(R * 0.97, yaw - es, be, E1); proj(R * 0.97, yaw + es, be, E2);
  const er = P.eyeR;
  E1.rx = er * (0.35 + 0.65 * Math.max(0, E1.vis) ** 0.7); E1.ry = er * 1.1;
  E2.rx = er * (0.35 + 0.65 * Math.max(0, E2.vis) ** 0.7); E2.ry = er * 1.1;

  // ears
  const ek = P.ear;
  const eOff = ek === 'prick' || ek === 'tipped' ? 0.95 : ek === 'button' ? 1.05 : ek === 'long' ? 1.5 : 1.42;
  const eBeta = ek === 'prick' || ek === 'tipped' ? 0.72 : ek === 'button' ? 0.62 : ek === 'long' ? 0.5 : 0.66;
  proj(R * 0.96, yaw - eOff, eBeta, EA); EA.s = -1;
  proj(R * 0.96, yaw + eOff, eBeta, EB); EB.s = 1;
  if (ek === 'flop' || ek === 'long' || ek === 'fluffy') { // hang ears just outside the face
    const push = R * 0.16 * cy * cy; EA.x -= push; EB.x += push;
  }

  // ---- back ears ----
  const hangEar = ek === 'flop' || ek === 'long' || ek === 'fluffy';
  if (EA.vis < 0.05 && (!hangEar || EA.vis > -0.2)) drawEar(ctx, P, st, EA, true);
  if (EB.vis < 0.05 && (!hangEar || EB.vis > -0.2)) drawEar(ctx, P, st, EB, true);

  // ---- head silhouette (union) ----
  const fl = P.fur === 'plush' || P.fur === 'long' ? 1 : 0;
  const curly = P.fur === 'curly';
  const silhouette = () => {
    ctx.beginPath();
    if (T.topknot) fluffEll(ctx, -R * 0.12, -R * 0.78, R * 0.6, R * 0.46, 0, 10, 0.09);
    if (curly) fluffEll(ctx, 0, 0, crx, cry, 0, 16, 0.045);
    else if (fl || pp > 0.4) fluffEll(ctx, 0, 0, crx, cry, 0, 18, 0.02 * (fl + pp), false, 1.9, 4.3);
    else ell(ctx, 0, 0, crx, cry);
    const cf = (T.cheekFluff || (P.fur === 'long' ? 1 : 0));
    if (cf) {
      fluffEll(ctx, -R * 0.42 * sy, R * 0.38, R * 0.6 * cf, R * 0.48 * cf, -0.3, 6, 0.1);
      if (cy > 0.4) fluffEll(ctx, R * 0.6 * cy, R * 0.38, R * 0.5 * cf * cy, R * 0.45 * cf, 0.3, 6, 0.1);
    }
    capsule(ctx, S.bx, S.by, rs * 1.08, S.tx, S.ty, rt);
    ell(ctx, S.tx, S.ty, muzW, rs * 0.92);
    // chin
    ell(ctx, lerp(S.bx, S.tx, 0.55), S.ty + rs * 0.55, rs * (0.6 + 0.25 * cy), rs * 0.45);
  };
  silhouette();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke();
  ctx.fillStyle = pal.base; ctx.fill();

  // ---- markings & shading, clipped ----
  ctx.save();
  ctx.clip();
  const pat = P.pattern;
  const acc = pal.accent;
  // muzzle base colour
  let muzzle = null;
  if (pat === 'mask' || pat === 'blaze' || pat === 'tan' || pat === 'tricolor' || pat === 'collar') muzzle = acc;
  else if (pat === 'solid') muzzle = mix(pal.base, acc, 0.6);
  else muzzle = mix(pal.base, acc, 0.75);
  if (pat === 'mask' && !pal.accDark) {
    // light lower face (urajiro / husky mask)
    ctx.fillStyle = acc;
    ctx.beginPath();
    ell(ctx, S.bx * 0.7 + R * 0.05, R * (T.cap ? 0.32 : 0.48), R * (T.cap ? 1.0 : 0.95), R * (T.cap ? 0.62 : 0.5));
    ctx.fill();
    if (T.cap) { // husky: dark cap with a widow's peak, light eye area
      ctx.beginPath();
      const px = R * 0.62 * sy, py = -R * 0.1;
      ctx.moveTo(px - R * 0.12, -R); ctx.quadraticCurveTo(px, py - R * 0.2, px, py + R * 0.12);
      ctx.quadraticCurveTo(px + R * 0.04, py - R * 0.2, px + R * 0.14, -R);
      ctx.fillStyle = pal.base; ctx.fill();
    }
  }
  if (pat === 'blaze' || pat === 'tricolor' || pat === 'collar') {
    // white stripe from forehead to muzzle
    const top = proj(R, yaw, 0.95, EA_tmp), x0 = top.x, y0 = top.y;
    const mx = S.bx * 0.95, my = S.by - rs * 0.3;
    const w0 = R * 0.07, w1 = rs * 0.75;
    ctx.beginPath();
    ctx.moveTo(x0 - w0, y0); ctx.quadraticCurveTo(lerp(x0, mx, 0.6) - w0 * 1.2, lerp(y0, my, 0.6), mx - w1, my);
    ctx.lineTo(mx + w1, my); ctx.quadraticCurveTo(lerp(x0, mx, 0.6) + w0 * 1.2, lerp(y0, my, 0.6), x0 + w0, y0);
    ctx.closePath(); ctx.fillStyle = acc; ctx.fill();
  }
  // muzzle
  ctx.fillStyle = muzzle;
  ctx.beginPath(); capsule(ctx, S.bx, S.by, rs * 1.0, S.tx, S.ty, rt * 0.98); ell(ctx, S.tx, S.ty, muzW * 0.98, rs * 0.9);
  ell(ctx, lerp(S.bx, S.tx, 0.55), S.ty + rs * 0.55, rs * (0.6 + 0.25 * cy), rs * 0.45);
  ctx.fill();
  if (pat === 'mask' && pal.accDark) { // pug: dark muzzle fading up around the eyes
    ctx.globalAlpha = 0.3; ctx.beginPath(); ell(ctx, S.bx, S.by - rs * 0.1, rs * 1.25, rs * 0.8); ctx.fill(); ctx.globalAlpha = 1;
  }
  // brow spots
  if (T.browSpots || pat === 'tan') {
    ctx.fillStyle = pat === 'tan' ? acc : (pal.accDark ? pal.light : acc);
    ctx.beginPath();
    for (const E of EYES2) if (E.vis > -0.1) ell(ctx, E.x - E.rx * 0.2, E.y - er * 1.75, E.rx * 0.6, er * 0.42, -0.2);
    ctx.fill();
  }
  // senior greying: frosted, feathered grizzle on the chin, muzzle and brows (never a flat painted disc).
  // Dark masks (pug) frost only partly, so the mask still shows through the silver.
  if (pal.sen > 0) {
    const dm = pal.accDark && pat === 'mask';
    const cx = lerp(S.bx, S.tx, 0.55);
    ctx.fillStyle = pal.grey;
    ctx.globalAlpha = (dm ? 0.34 : 0.55) * pal.sen;
    ctx.beginPath();
    fluffEll(ctx, cx, S.ty + rs * 0.5, rs * (dm ? 0.75 : 0.9), rs * 0.5, 0, 9, 0.16); // chin
    if (dm) { // grizzled edges around the dark muzzle
      fluffEll(ctx, S.tx - rs * 0.05, S.ty + rs * 0.1, muzW * 1.05, rs * 0.55, 0, 10, 0.14, false, 0.2, 2.9);
    } else fluffEll(ctx, cx, S.ty - rs * 0.05, Math.abs(S.tx - S.bx) * 0.5 + rs * 0.9, rs * 0.8, Math.atan2(S.ty - S.by, S.tx - S.bx), 12, 0.1);
    for (const E of EYES2) if (E.vis > 0) ell(ctx, E.x - E.rx * 0.1, E.y - er * 1.85, E.rx * 1.05, er * 0.55, -0.2); // grey brows
    ctx.fill();
    ctx.globalAlpha = (dm ? 0.42 : 0.5) * pal.sen; // a soft second layer, smaller, so the frost thickens toward the chin
    ctx.beginPath(); fluffEll(ctx, cx, S.ty + rs * 0.58, rs * 0.55, rs * 0.32, 0, 7, 0.2); ctx.fill();
    // grizzle: short white hairs
    ctx.globalAlpha = 0.85 * pal.sen; ctx.strokeStyle = pal.grey; ctx.lineWidth = Math.max(0.8, ow * 0.6); ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 14; i++) {
      const u = (i * 0.618 + 0.13) % 1, v = (i * 0.383 + 0.29) % 1;
      const hx = lerp(S.bx - rs * 0.4, S.tx + rs * 0.5, u), hy = S.ty + rs * (v * 1.0 - 0.15);
      ctx.moveTo(hx, hy); ctx.lineTo(hx + rs * 0.08, hy + rs * 0.16);
    }
    for (const E of EYES2) if (E.vis > 0) for (let i = -1; i <= 1; i++) { ctx.moveTo(E.x + i * E.rx * 0.5, E.y - er * 1.6); ctx.lineTo(E.x + i * E.rx * 0.6, E.y - er * 2.1); }
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  // soft volume shading
  ctx.save(); ctx.scale(R * 1.2, R * 1.2); ctx.fillStyle = gHead; ctx.fillRect(-2, -2, 4, 4); ctx.restore();
  // mud
  if (st.dirty > 0.15) mudSpots(ctx, R, st.dirty, st.seed);
  // eyes inside the head clip, so a far eye near the outline is naturally occluded
  if (E2.vis > -0.15) drawEye(ctx, P, st, E2, false);
  if (E1.vis > -0.15) drawEye(ctx, P, st, E1, true);
  ctx.restore();

  // ---- details on the head ----
  ctx.lineCap = 'round';
  // crown tuft
  if (pp > 0.25 || P.fur === 'plush' || P.fur === 'long') {
    const tx = -R * 0.1 * sy, ty = -cry * 0.98;
    ctx.beginPath();
    ctx.moveTo(tx - R * 0.16, ty + R * 0.08);
    ctx.quadraticCurveTo(tx - R * 0.08, ty - R * 0.18, tx + R * 0.02, ty - R * 0.2);
    ctx.quadraticCurveTo(tx - R * 0.0, ty - R * 0.06, tx + R * 0.1, ty - R * 0.13);
    ctx.quadraticCurveTo(tx + R * 0.1, ty, tx + R * 0.18, ty + R * 0.08);
    ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke();
    ctx.fillStyle = pal.base; ctx.fill();
  }
  // pug wrinkles
  if (T.wrinkles) {
    ctx.strokeStyle = pal.line; ctx.lineWidth = ow * 0.9;
    const wx = R * 0.62 * sy * 0.95, wy = -R * 0.36;
    ctx.beginPath(); ctx.moveTo(wx - rs * 0.6, wy); ctx.quadraticCurveTo(wx, wy - rs * 0.3, wx + rs * 0.6 * cy + rs * 0.1, wy);
    ctx.moveTo(wx - rs * 0.4, wy - rs * 0.35); ctx.quadraticCurveTo(wx, wy - rs * 0.6, wx + rs * 0.4 * cy + rs * 0.1, wy - rs * 0.35);
    ctx.stroke();
  }


  // blush
  const blushA = st.blush;
  if (blushA > 0.01) {
    ctx.fillStyle = BLUSH + blushA.toFixed(2) + ')';
    ctx.beginPath();
    for (const E of EYES2) if (E.vis > 0.1) ell(ctx, E.x - E.rx * 0.15 + (E === E1 ? -er * 0.15 : er * 0.1), E.y + er * 1.75, E.rx * 0.95, er * 0.5);
    ctx.fill();
  }
  // whisker dots
  ctx.fillStyle = pal.dark ? 'rgba(255,255,255,0.25)' : 'rgba(90,61,49,0.45)';
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const wx = lerp(S.bx, S.tx, 0.55) + (i - 1) * rs * 0.28 - rs * 0.1, wy = S.ty - rs * 0.05 + (i % 2) * rs * 0.15;
    ctx.moveTo(wx + rs * 0.06, wy); ctx.arc(wx, wy, rs * 0.06, 0, TAU);
  }
  ctx.fill();

  // nose + mouth
  drawMouth(ctx, P, st, R, rs, rt, sy, cy);

  // front ears
  if (EA.vis >= 0.05) drawEar(ctx, P, st, EA, false);
  if (EB.vis >= 0.05) drawEar(ctx, P, st, EB, false);
}
const EA_tmp = { x: 0, y: 0, vis: 0 };

function mudSpots(ctx, R, d, seed) {
  ctx.fillStyle = 'rgba(110,78,50,' + (0.35 + 0.35 * d).toFixed(2) + ')';
  ctx.beginPath();
  const n = Math.round(1 + d * 4);
  for (let i = 0; i < n; i++) {
    const a = (seed * 7.1 + i * 2.39) % TAU, rr = R * (0.3 + ((seed * 13 + i * 0.37) % 0.6));
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr * 0.9;
    ell(ctx, x, y, R * (0.1 + 0.07 * d), R * (0.08 + 0.05 * d), a);
  }
  ctx.fill();
}

function drawEye(ctx, P, st, E, near) {
  const pal = P.pal, er = P.eyeR, ow = P.ow;
  const x = E.x, y = E.y, rx = E.rx, ry = E.ry;
  let closed = Math.max(st.eyesClosed, st.blink);
  if (st.peek && !near) closed = 0;
  const exp = st.exp;
  ctx.lineCap = 'round';
  if (closed > 0.55 || exp === 'blissful') {
    ctx.strokeStyle = pal.dark ? mix(pal.base, '#ffffff', 0.45) : EYE_DARK; ctx.lineWidth = Math.max(ow * 1.05, er * 0.24);
    ctx.beginPath();
    if (exp === 'blissful' || (exp === 'happy' && closed < 0.99 && st.eyesClosed < 0.5)) {
      // happy closed eyes: upward arcs
      ctx.moveTo(x - rx * 0.95, y + ry * 0.2); ctx.quadraticCurveTo(x, y - ry * 0.85, x + rx * 0.95, y + ry * 0.2);
    } else {
      // relaxed closed eyes: downward arcs with tiny lashes
      ctx.moveTo(x - rx, y); ctx.quadraticCurveTo(x, y + ry * 0.7, x + rx, y);
      ctx.moveTo(x + rx * 0.9, y + ry * 0.05); ctx.lineTo(x + rx * 1.25, y - ry * 0.12);
    }
    ctx.stroke();
    return;
  }
  // open eye: iris + gloss
  const open = 1 - closed;
  const yr = ry * (exp === 'excited' || exp === 'curious' ? 1.08 : 1) * (0.3 + 0.7 * open);
  const xr = rx * (exp === 'excited' || exp === 'curious' ? 1.05 : 1);
  ctx.save();
  ctx.translate(x, y); ctx.scale(xr, yr);
  ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU);
  ctx.fillStyle = P.T.eyeColor ? gIrisBlue : gIris; ctx.fill();
  if (P.T.eyeColor) { ctx.fillStyle = EYE_DARK; ctx.beginPath(); ctx.arc(st.lookX * 0.25, st.lookY * 0.2 + 0.05, 0.48, 0, TAU); ctx.fill(); }
  if (pal.sen > 0.05) { // seniors: milky, cloudy lens with a bluish rim (gentle cataract haze)
    ctx.globalAlpha = 0.55 * pal.sen; ctx.fillStyle = '#cfdbe6';
    ctx.beginPath(); ctx.arc(0, 0.12, 0.8, 0, TAU); ctx.fill();
    ctx.globalAlpha = 0.45 * pal.sen; ctx.fillStyle = '#eef3f8';
    ctx.beginPath(); ctx.arc(0.05, 0.2, 0.45, 0, TAU); ctx.fill();
    ctx.globalAlpha = 0.5 * pal.sen; ctx.strokeStyle = '#9fb6cc'; ctx.lineWidth = 0.14;
    ctx.beginPath(); ctx.arc(0, 0, 0.9, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
  }
  ctx.restore();
  ctx.beginPath(); ell(ctx, x, y, xr, yr);
  if (pal.dark) { ctx.lineWidth = Math.max(1.2, ow * 1.3); ctx.strokeStyle = mix(pal.base, '#ffffff', 0.4); ctx.stroke(); }
  ctx.lineWidth = Math.max(0.8, ow * 0.55); ctx.strokeStyle = EYE_DARK; ctx.stroke();
  // highlights (move a little with gaze)
  const lx = st.lookX * xr * 0.18, ly = st.lookY * yr * 0.15;
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ell(ctx, x - xr * 0.3 + lx, y - yr * 0.36 + ly, xr * 0.42, yr * 0.34, -0.5);
  ctx.moveTo(x + xr * 0.42 + lx, y + yr * 0.38 + ly); ctx.arc(x + xr * 0.3 + lx, y + yr * 0.38 + ly, Math.max(0.6, xr * 0.15), 0, TAU);
  ctx.fill();
  if (exp === 'excited') { // extra sparkle
    ctx.beginPath(); const sx = x + xr * 0.35 + lx, sy2 = y - yr * 0.45, s = xr * 0.3;
    ctx.moveTo(sx, sy2 - s); ctx.quadraticCurveTo(sx, sy2, sx + s, sy2); ctx.quadraticCurveTo(sx, sy2, sx, sy2 + s);
    ctx.quadraticCurveTo(sx, sy2, sx - s, sy2); ctx.quadraticCurveTo(sx, sy2, sx, sy2 - s); ctx.fill();
  }
  // lids. inner = the side of this eye nearest the nose bridge (+x for the near/left eye, -x for the far/right eye)
  const inner = near ? 1 : -1;
  const lid = exp === 'sleepy' ? 0.52 + 0.08 * Math.sin(st.t * 0.9) : exp === 'sad' ? 0.26 : 0;
  const senLid = P.pal.sen * 0.18;
  const fur = near ? pal.base : pal.base;
  if (lid > 0 || senLid > 0 || closed > 0.05) {
    ctx.save();
    ctx.beginPath(); ell(ctx, x, y, xr * 1.02, yr * 1.02); ctx.clip();
    const top = y - yr - 1;
    const h = Math.max(lid + senLid, closed) * yr * 2;
    const xo = x - inner * xr * 1.2, xi = x + inner * xr * 1.2; // outer / inner corner
    ctx.beginPath();
    if (exp === 'sad' && closed < 0.5) { // worried lids: low at the outer corner, lifted at the inner corner
      ctx.moveTo(xo, top); ctx.lineTo(xi, top); ctx.lineTo(xi, top + h * 0.25);
      ctx.quadraticCurveTo(x, top + h * 0.9, xo, top + h * 1.7);
    } else { // heavy, rounded lids (drowsy, never a flat 'annoyed' line)
      ctx.moveTo(xo, top); ctx.lineTo(xi, top); ctx.lineTo(xi, top + h * 0.55);
      ctx.quadraticCurveTo(x, top + h * 1.45, xo, top + h * 0.55);
    }
    ctx.closePath();
    ctx.fillStyle = fur; ctx.fill();
    ctx.strokeStyle = exp === 'sleepy' ? mix(EYE_DARK, pal.base, 0.25) : EYE_DARK; ctx.lineWidth = ow * (exp === 'sleepy' ? 0.9 : 1.2); ctx.stroke();
    ctx.restore();
    if (exp === 'sleepy' && closed < 0.5) { // soft lashes at the outer corner
      ctx.strokeStyle = EYE_DARK; ctx.lineWidth = ow * 0.7;
      const ly2 = top + h * 0.55;
      ctx.beginPath(); ctx.moveTo(x - inner * xr * 0.95, ly2 + 0.5); ctx.lineTo(x - inner * xr * 1.3, ly2 + yr * 0.12); ctx.stroke();
    }
  }
  if (st.tear > 0 && closed < 0.5) { // wet, glassy eyes and a welling tear at the inner corner
    ctx.save(); ctx.beginPath(); ell(ctx, x, y, xr * 1.02, yr * 1.02); ctx.clip();
    ctx.strokeStyle = 'rgba(200,235,255,0.85)'; ctx.lineWidth = Math.max(1, yr * 0.16);
    ctx.beginPath(); ctx.ellipse(x, y + yr * 0.05, xr * 0.78, yr * 0.78, 0, 0.35, Math.PI - 0.35); ctx.stroke();
    ctx.restore();
    const tx = x + inner * xr * 0.55, ty = y + yr * 0.95 + st.tear * yr * 0.25, tr = Math.max(1.2, er * 0.26);
    ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.moveTo(tx, ty - tr * 1.9); ctx.quadraticCurveTo(tx + tr * 1.1, ty - tr * 0.2, tx, ty + tr);
    ctx.quadraticCurveTo(tx - tr * 1.1, ty - tr * 0.2, tx, ty - tr * 1.9);
    ctx.fillStyle = '#aee0fb'; ctx.fill(); ctx.lineWidth = Math.max(0.6, ow * 0.45); ctx.strokeStyle = '#5a9cc6'; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(tx - tr * 0.3, ty - tr * 0.2, tr * 0.32, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }
  // happy cheek squint (lower lid)
  if (exp === 'happy' || exp === 'excited') {
    ctx.save(); ctx.beginPath(); ell(ctx, x, y, xr * 1.02, yr * 1.02); ctx.clip();
    ctx.beginPath(); ell(ctx, x, y + yr * 1.55, xr * 1.4, yr * 0.75);
    ctx.fillStyle = fur; ctx.fill(); ctx.restore();
  }
  // brows for expression (inner = toward the nose bridge)
  if (exp === 'sad' || exp === 'curious' || exp === 'excited' || exp === 'sleepy') {
    ctx.strokeStyle = pal.dark ? pal.light : pal.outline; ctx.lineWidth = ow * (exp === 'sad' ? 1.3 : 1.0);
    ctx.beginPath();
    const bx = x, by = y - yr * 1.55;
    if (exp === 'sad') { // worried: inner ends lifted high, outer ends dropping
      ctx.moveTo(bx - inner * xr * 0.85, by + yr * 0.22);
      ctx.quadraticCurveTo(bx + inner * xr * 0.1, by - yr * 0.05, bx + inner * xr * 0.7, by - yr * 0.42);
    } else if (exp === 'sleepy') { // relaxed, raised arcs
      ctx.moveTo(bx - xr * 0.6, by - yr * 0.05); ctx.quadraticCurveTo(bx, by - yr * 0.3, bx + xr * 0.6, by - yr * 0.05);
    } else if (exp === 'curious' && near) { ctx.moveTo(bx - xr * 0.7, by - yr * 0.05); ctx.quadraticCurveTo(bx, by - yr * 0.45, bx + xr * 0.7, by); }
    else if (exp === 'excited') { ctx.moveTo(bx - xr * 0.6, by - yr * 0.1); ctx.quadraticCurveTo(bx, by - yr * 0.4, bx + xr * 0.6, by - yr * 0.1); }
    ctx.stroke();
  }
}

function drawMouth(ctx, P, st, R, rs, rt, sy, cy) {
  const pal = P.pal, ow = P.ow;
  const nr = R * (0.15 + 0.03 * P.pp) * (P.snout === 'flat' ? 1.1 : 1);
  const nx = S.tx + sy * rt * 0.42, ny = S.ty - rt * 0.42 - (P.snout === 'flat' ? rs * 0.15 : 0);
  const nw = nr * (0.85 + 0.45 * cy), nh = nr * 0.78;
  const flop = Math.abs(st.tongueRot || 0) > 1.5 && st.mouth > 0.05; // tongue flopped over the nose: nose first
  const drawNose = () => {
  ctx.beginPath();
  ctx.moveTo(nx - nw, ny - nh * 0.3);
  ctx.quadraticCurveTo(nx, ny - nh * 0.85, nx + nw, ny - nh * 0.3);
  ctx.quadraticCurveTo(nx + nw * 1.05, ny + nh * 0.35, nx, ny + nh * 0.62);
  ctx.quadraticCurveTo(nx - nw * 1.05, ny + nh * 0.35, nx - nw, ny - nh * 0.3);
  ctx.closePath();
  ctx.fillStyle = NOSE; ctx.fill();
  ctx.lineWidth = ow * 0.8; ctx.strokeStyle = '#1a1210'; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ell(ctx, nx - nw * 0.3, ny - nh * 0.3, nw * 0.34, nh * 0.2, -0.2);
  ctx.moveTo(nx + nw * 0.5, ny - nh * 0.1); ctx.arc(nx + nw * 0.38, ny - nh * 0.1, nw * 0.1, 0, TAU);
  ctx.fill();
  };
  if (flop) drawNose();
  // mouth line
  const mx = nx - sy * nr * 0.2, my = ny + nh * 0.6 + rs * 0.32;
  const mwL = rs * (0.55 + 0.55 * sy), mwR = rs * (0.12 + 0.5 * cy);
  const open = clamp(st.mouth, 0, 1);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (open > 0.05) {
    const md = rs * (0.35 + 0.7 * open);
    ctx.beginPath();
    ctx.moveTo(mx - mwL * 0.95, my - rs * 0.05);
    ctx.quadraticCurveTo(mx - mwL * 0.5, my + md * 1.2, mx + mwR * 0.3, my + md * 0.9);
    ctx.quadraticCurveTo(mx + mwR * 1.1, my + md * 0.4, mx + mwR, my - rs * 0.02);
    ctx.quadraticCurveTo(mx, my + rs * 0.12, mx - mwL * 0.95, my - rs * 0.05);
    ctx.fillStyle = MOUTH; ctx.fill();
    ctx.strokeStyle = pal.outline; ctx.lineWidth = ow * 1.1; ctx.stroke();
    // tongue
    const tg = clamp(st.tongue, 0, 1);
    const pant = Math.sin(st.t * 14) * 0.08 * tg;
    const tl = rs * (0.35 + 0.95 * tg) * (1 + pant) + (st.lap ? Math.max(0, Math.sin(st.t * 11)) * rs * 0.5 : 0);
    const tw = rs * 0.42 * (1 + 0.1 * cy);
    const tx = mx - mwL * 0.15 + mwR * 0.2, ty = my + md * 0.55;
    // tongueRot: flop toward gravity (upside down); tongueSwing: bounce + stream back with the gallop
    const trot = (st.tongueRot || 0) + (st.tongueSwing || 0) * 0.28;
    const tsw = (1 + (st.tongueSwing || 0) * 0.16) * (1 + 0.45 * Math.min(1, Math.abs(st.tongueRot || 0))); // a flopped tongue lolls longer
    ctx.save();
    if (trot) { ctx.translate(tx, ty - rs * 0.1); ctx.rotate(trot); ctx.translate(-tx, -(ty - rs * 0.1)); }
    if (tsw !== 1) { ctx.translate(tx, ty); ctx.scale(1, tsw); ctx.translate(-tx, -ty); }
    ctx.beginPath();
    ctx.moveTo(tx - tw, ty - rs * 0.1);
    ctx.lineTo(tx - tw, ty + tl * 0.55);
    ctx.quadraticCurveTo(tx - tw, ty + tl + tw * 0.4, tx, ty + tl + tw * 0.25);
    ctx.quadraticCurveTo(tx + tw, ty + tl + tw * 0.4, tx + tw, ty + tl * 0.55);
    ctx.lineTo(tx + tw, ty - rs * 0.1);
    ctx.closePath();
    ctx.fillStyle = TONGUE; ctx.fill();
    ctx.strokeStyle = pal.outline; ctx.lineWidth = ow * 0.9; ctx.stroke();
    ctx.strokeStyle = TONGUE_D; ctx.lineWidth = ow * 0.7;
    ctx.beginPath(); ctx.moveTo(tx, ty + tl * 0.15); ctx.lineTo(tx, ty + tl * 0.7); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath(); ell(ctx, tx - tw * 0.45, ty + tl * 0.55, tw * 0.18, tl * 0.15); ctx.fill();
    ctx.restore();
  } else {
    // closed: w-mouth (or small frown when sad, tiny 'o' when curious)
    ctx.strokeStyle = pal.dark ? mix(pal.base, '#000', 0.7) : pal.outline; ctx.lineWidth = ow * 1.05;
    ctx.beginPath();
    ctx.moveTo(nx - sy * nr * 0.1, ny + nh * 0.5); ctx.lineTo(mx, my);
    if (st.exp === 'sad') {
      ctx.moveTo(mx, my); ctx.quadraticCurveTo(mx - mwL * 0.5, my - rs * 0.12, mx - mwL, my + rs * 0.18);
      ctx.moveTo(mx, my); ctx.quadraticCurveTo(mx + mwR * 0.5, my - rs * 0.12, mx + mwR, my + rs * 0.18);
    } else {
      const chew = st.chew ? Math.abs(Math.sin(st.t * 9)) * rs * 0.15 : 0;
      const sm = st.smile || 0; // closed-mouth smile: deeper curve and upturned corners
      ctx.moveTo(mx, my); ctx.quadraticCurveTo(mx - mwL * 0.5, my + rs * (0.35 + 0.18 * sm) + chew, mx - mwL, my - rs * (0.05 + 0.2 * sm));
      ctx.moveTo(mx, my); ctx.quadraticCurveTo(mx + mwR * 0.5, my + rs * (0.35 + 0.18 * sm) + chew, mx + mwR, my - rs * (0.05 + 0.2 * sm));
    }
    ctx.stroke();
    if (st.exp === 'curious') { ctx.beginPath(); ell(ctx, mx, my + rs * 0.28, rs * 0.12, rs * 0.14); ctx.fillStyle = MOUTH; ctx.fill(); }
  }
  if (!flop) drawNose();
}

// Ears. e = attach point {x,y,vis,s}; s = -1 near/left ear, +1 far/right ear.
function drawEar(ctx, P, st, e, back) {
  const pal = P.pal, ow = P.ow, R = P.earS, kind = P.ear;
  const s = e.s;
  // curious: one ear cocked up, the other relaxed; sad: both pinned flat
  const perk = clamp(st.earPerk + (st.earAsym || 0) * (s < 0 ? 0.9 : -0.5) - (st.earPin || 0) * 0.4, -1, 1);
  const sw = Math.sin(st.t * 9 + (s > 0 ? 1 : 0)) * 0.22 * st.earSwing;
  let len, wid, ang, hang = false;
  switch (kind) {
    case 'prick': len = R * 0.8; wid = R * 0.6; break;
    case 'tipped': len = R * 0.72; wid = R * 0.55; break;
    case 'button': len = R * 0.46; wid = R * 0.5; break;
    case 'long': len = R * 1.45 * P.earLen; wid = R * 0.56; hang = true; break;
    case 'fluffy': len = R * 1.25; wid = R * 0.66; hang = true; break;
    default: len = R * 1.12; wid = R * 0.6; hang = true;
  }
  // puppies: prick ears are softer and fold at the tip
  const fold = kind === 'tipped' ? 0.45 : (kind === 'prick' ? clamp((P.pp - 0.4) * 1.6, 0, 0.5) : 0);
  // follow-through: earLag swings the ears back (side view), earFlap lifts them outward (front view)
  const syaw = Math.abs(Math.sin(st.yaw || 0));
  const lagA = (st.earLag || 0) * syaw - s * (st.earFlap || 0) * (1 - 0.6 * syaw);
  if (hang) { ang = Math.PI / 2 - s * (0.12 + 0.38 * Math.max(0, perk) - 0.12 * Math.min(0, perk)) + sw + lagA * (kind === 'long' ? 0.8 : 1); if (st.hflip < 0) ang = -ang + 0.5 * s; } // upside-down: ears fall the other way
  else if (kind === 'button') ang = Math.PI / 2 - s * (1.4 - 0.25 * perk) + sw * 0.5 + lagA * 0.6;
  else ang = -Math.PI / 2 + s * (0.32 + 0.55 * Math.max(0, -perk) - 0.12 * Math.max(0, perk) + 0.06 * (1 - perk)) + sw * 0.6 - lagA * 0.22 - (st.earPin || 0) * 1.15 * syaw + (s > 0 ? 0.55 : -0.1) * (st.earAsym || 0);
  if (hang) len *= st.earStretch || 1;
  else if (st.hflip < 0) { ang -= 1.0; len *= 0.8; } // upside down: upright ears fold back along the floor, not through it
  const fill = P.T.darkEars ? (back ? mix(pal.accent, '#000000', 0.2) : pal.accent) : back ? pal.far : hang ? mix(pal.base, pal.shade, 0.45) : pal.base;
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.rotate(ang - Math.PI / 2);
  if (s > 0) ctx.scale(-1, 1); // mirror so the ear's fuller edge faces outward
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  if (hang) {
    // hanging leaf ear, +y downwards along the ear
    const w = wid, L = len;
    ctx.moveTo(-w * 0.42, -L * 0.08);
    ctx.bezierCurveTo(-w * 0.75, L * 0.25, -w * 0.72, L * 0.85, -w * 0.05, L);
    ctx.bezierCurveTo(w * 0.55, L * 1.05, w * 0.68, L * 0.45, w * 0.45, -L * 0.08);
    ctx.closePath();
    if (kind === 'fluffy') { ctx.beginPath(); fluffEll(ctx, 0, L * 0.5, w * 0.62, L * 0.56, 0, 11, 0.1); }
  } else {
    const w = wid, L = len * (1 - fold * 0.35);
    ctx.moveTo(-w * 0.5, L * 0.12);
    ctx.quadraticCurveTo(-w * 0.48, L * 0.75, -w * 0.08, L);
    ctx.quadraticCurveTo(0, L * 1.04, w * 0.08, L);
    ctx.quadraticCurveTo(w * 0.48, L * 0.75, w * 0.5, L * 0.12);
    ctx.closePath();
  }
  ctx.lineWidth = ow * 2; ctx.strokeStyle = pal.outline; ctx.stroke();
  ctx.fillStyle = fill; ctx.fill();
  if (!hang && kind !== 'button') {
    // inner ear
    const w = wid * 0.55, L = len * (1 - fold * 0.35) * 0.82;
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, L * 0.2);
    ctx.quadraticCurveTo(-w * 0.4, L * 0.75, 0, L);
    ctx.quadraticCurveTo(w * 0.4, L * 0.75, w * 0.5, L * 0.2);
    ctx.closePath();
    ctx.fillStyle = back ? mix(pal.inner, pal.far, 0.5) : pal.inner; ctx.fill();
    if (P.fur !== 'short') { // fluffy inner tufts
      ctx.strokeStyle = back ? pal.far : (pal.accDark ? pal.light : pal.accent); ctx.lineWidth = ow * 0.9;
      ctx.beginPath(); ctx.moveTo(-w * 0.2, L * 0.25); ctx.lineTo(-w * 0.05, L * 0.55); ctx.moveTo(w * 0.15, L * 0.22); ctx.lineTo(w * 0.05, L * 0.5); ctx.stroke();
    }
    if (fold > 0) {
      const L0 = len * (1 - fold * 0.35);
      ctx.beginPath();
      ctx.moveTo(-wid * 0.22, L0 * 0.86); ctx.quadraticCurveTo(-wid * 0.05, L0 * 0.6, wid * 0.32 * s * 0 + wid * 0.05, L0 * (0.58 - fold * 0.2));
      ctx.quadraticCurveTo(wid * 0.25, L0 * 0.7, wid * 0.22, L0 * 0.86);
      ctx.closePath();
      ctx.lineWidth = ow * 1.6; ctx.strokeStyle = pal.outline; ctx.stroke(); ctx.fillStyle = back ? pal.far : pal.shade; ctx.fill();
    }
  } else if (hang && !back) {
    // soft fold shading near the base
    ctx.strokeStyle = pal.dark ? pal.light : pal.shade; ctx.lineWidth = ow; ctx.globalAlpha = 0.7;
    ctx.beginPath(); ctx.moveTo(-wid * 0.25, len * 0.1); ctx.quadraticCurveTo(-wid * 0.35, len * 0.45, -wid * 0.2, len * 0.7); ctx.stroke();
    ctx.globalAlpha = 1;
    if (P.pattern === 'tricolor' || P.pattern === 'tan') {} // ears stay base colour
  }
  ctx.restore();
}
