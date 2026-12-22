// Facial animation layered on top of the body pose: expressions (smoothly blended), blinking, eye gaze with
// saccades, panting, and short overlays (bark, yawn, sneeze, chew). Writes into the Pose channels.
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const bump = (t, a, b) => sm((t - a) / ((b - a) * 0.3)) * sm((b - t) / ((b - a) * 0.3));

// lidU 0 open..1 closed, lidD lower lid raise (happy squint), brow up/-down, browIn (inner raise = worried),
// jaw/tongue open, ear -1 back..1 perked, wag 0..1, tail (carriage offset rad), tilt (head roll), headP (nose up)
export const EXPR = {
  happy:    { lidU: 0.05, lidD: 0.32, brow: 0.25, browIn: 0, jaw: 0.08, tongue: 0.45, ear: 0.15, wag: 0.65, tail: 0.2, tilt: 0, headP: 0.04, lip: 0.75, neck: 0.05 },
  neutral:  { lidU: 0.14, lidD: 0.05, brow: 0, browIn: 0, jaw: 0, tongue: 0, ear: 0, wag: 0.15, tail: -0.05, tilt: 0, headP: 0, lip: 0, neck: 0 },
  sad:      { lidU: 0.45, lidD: 0, brow: 0.3, browIn: 1, jaw: 0, tongue: 0, ear: -1, wag: 0.02, tail: -1.0, tilt: 0.1, headP: -0.2, lip: -0.8, neck: -0.32 },
  excited:  { lidU: -0.1, lidD: 0.15, brow: 0.6, browIn: 0, jaw: 0.6, tongue: 0.85, ear: 0.8, wag: 1, tail: 0.4, tilt: 0, headP: 0.12, lip: 1, neck: 0.12, bounce: 1 },
  sleepy:   { lidU: 0.66, lidD: 0.15, brow: -0.3, browIn: 0.35, jaw: 0, tongue: 0, ear: -0.7, wag: 0.05, tail: -0.55, tilt: 0.14, headP: -0.12, lip: -0.15, neck: -0.25, nod: 1 },
  curious:  { lidU: -0.08, lidD: 0, brow: 0.75, browIn: 0, jaw: 0, tongue: 0, ear: 0.9, wag: 0.35, tail: 0.25, tilt: -0.36, headP: 0.06, asym: 1, lip: 0.1, neck: 0.1 },
  blissful: { lidU: 0.98, lidD: 0.75, brow: 0.3, browIn: 0, jaw: 0.06, tongue: 0.5, ear: -0.35, wag: 0.9, tail: 0.25, tilt: 0.08, headP: 0, lip: 1, neck: 0 },
};
// the sculpted dogs have a mouth that can really smile: happy is a softly open mouth
const SCULPT = { neutral: { ...EXPR.neutral, lip: 0.4 }, happy: { ...EXPR.happy, jaw: 0.32, tongue: 0.9, lidD: 0.36 } };
const KEYS = ['lidU', 'lidD', 'brow', 'browIn', 'jaw', 'tongue', 'ear', 'wag', 'tail', 'tilt', 'headP', 'asym', 'lip', 'neck', 'bounce', 'nod'];

export class Face {
  constructor(pers, D) {
    this.pers = pers; this.D = D;
    this.expr = 'happy';
    this.s = {}; for (const k of KEYS) this.s[k] = EXPR.happy[k] || 0;
    this.blinkT = 1 + Math.random() * 2; this.blink = 0; this.blinkPh = -1; this.dbl = false;
    this.sac = { x: 0, y: 0, t: 0.5 };
    this.over = null; // { kind, t, dur }
    this.pant = 0; this.pantSet = 0;
    this.gaze = { y: 0, p: 0 };
  }
  setExpression(n) { if (EXPR[n]) this.expr = n; }
  play(kind) { this.over = { kind, t: 0, dur: { bark: 0.42, yawn: 2.1, sneeze: 0.75, tilt: 1.6 }[kind] || 0.5 }; }

  update(dt, P, o) {
    const s = this.s;
    // target expression, blended toward blissful while petted
    const E = (this.D.sculpt && SCULPT[this.expr]) || EXPR[this.expr] || EXPR.happy, Bl = EXPR.blissful;
    const pw = o.petW || 0, quiet = P.quiet || 0;
    const k = 1 - Math.exp(-dt * 6);
    for (const key of KEYS) {
      const tv = ((E[key] || 0) * (1 - pw) + (Bl[key] || 0) * pw) * (1 - quiet);
      s[key] += (tv - s[key]) * k;
    }
    const happyJaw = this.D.sculpt && this.expr === 'happy' ? 0.13 * this.D.pp * (1 - pw) * (1 - quiet) : 0;       // (a puppy's lips hang further over the chin)
    // personality: shy dogs keep ears a bit back and smile less; cuddly dogs wag more
    const shy = this.pers.shy ?? 0.3, cud = this.pers.cuddly ?? 0.5;
    // blinking
    this.blinkT -= dt;
    if (this.blinkT <= 0 && this.blinkPh < 0) { this.blinkPh = 0; this.dbl = Math.random() < 0.18; }
    if (this.blinkPh >= 0) {
      this.blinkPh += dt;
      const b = this.blinkPh, dur = 0.2;
      this.blink = b < 0.06 ? b / 0.06 : b < 0.09 ? 1 : Math.max(0, 1 - (b - 0.09) / 0.11);
      if (b > dur) {
        if (this.dbl) { this.dbl = false; this.blinkPh = -0.0001; this.blinkT = 0.08; }
        else { this.blinkPh = -1; this.blinkT = (this.expr === 'sleepy' ? 1.5 : 2.2) + Math.random() * 4 * (1 + 0.4 * this.D.sen); }
        this.blink = 0;
      }
    }
    // panting eases in/out
    this.pant += (this.pantSet - this.pant) * (1 - Math.exp(-dt * 3));
    const T = o.T;
    // overlays
    let ovJaw = 0, ovLid = 0, ovHead = 0, ovEar = 0, ovTongue = 0, ovLap = 0, ovPush = 0;
    const ov = this.over;
    if (ov) {
      ov.t += dt; const q = ov.t / ov.dur;
      if (ov.kind === 'bark') {
        const e = Math.sin(Math.PI * clamp(q / 0.55, 0, 1));
        ovJaw = 0.72 * e; ovHead = 0.16 * e; ovEar = 0.6 * e; ovPush = 0.012 * e; ovLid = -0.1 * e;
      } else if (ov.kind === 'yawn') {
        const e = bump(q, 0.05, 0.85);
        ovJaw = 1.05 * e; ovHead = 0.35 * e; ovLid = 0.9 * e; ovEar = -0.6 * e; ovTongue = 0.25 * e; ovLap = -0.6 * e;
        if (q > 0.85) { ovLap = 0.4 * Math.sin((q - 0.85) * 60); ovJaw = 0.1 * Math.max(0, Math.sin((q - 0.85) * 60)); }
      } else if (ov.kind === 'sneeze') {
        const up = bump(q, 0.0, 0.55), dn = bump(q, 0.5, 0.8);
        ovHead = 0.28 * up - 0.5 * dn; ovLid = 0.6 * up + 1 * dn; ovJaw = 0.25 * dn; ovEar = 0.4 * dn;
        P.sniff += up * Math.abs(Math.sin(T * 30)) * 0.8;
      }
      else if (ov.kind === 'tilt') { const e = bump(q, 0.0, 1.0); P.headR -= 0.38 * e; ovEar = 0.5 * e; P.browL += 0.4 * e; }
      if (ov.t >= ov.dur) this.over = null;
    }
    // compose
    const pant = this.pant;
    const lidU = clamp(s.lidU + ovLid + (this.D.sculpt ? 0.05 : 0.16) * (this.D.sen || 0), -0.1, 1); // old dogs: heavier, droopier lids
    const blink = this.blink;
    const lidBase = (v) => clamp(Math.max(v, blink), -0.2, 1);
    const asym = s.asym || 0;
    P.lidUL = lidBase(P.lidUL + lidU - asym * 0.05);
    P.lidUR = lidBase(P.lidUR + lidU + asym * 0.05);
    const ld = clamp(s.lidD + (blink * 0.3), 0, 1);
    P.lidDL = Math.max(P.lidDL, ld); P.lidDR = Math.max(P.lidDR, ld);
    P.browL += s.brow + asym * 0.35; P.browR += s.brow - asym * 0.2; P.browIn += s.browIn; if (this.D.sculpt) P.browIn += 0.28 * (this.D.sen || 0);   // (kind old eyes)
    const pantJaw = pant * (0.48 + 0.1 * Math.sin(T * TAU * 3.2));
    P.jaw = Math.max(P.jaw, (s.jaw + happyJaw) * (1 - 0.4 * shy), pantJaw, ovJaw) + (o.chew || 0);
    P.tongue = Math.max(P.tongue, Math.min(s.tongue, s.jaw * (this.D.sculpt ? 2.6 : 1.6)), pant, ovTongue);
    P.droop = Math.max(P.droop, pant * 0.9 + 0.1, s.tongue * 0.3);
    P.lap += ovLap;
    if (pant > 0.05) P.breath = 0.5 + 0.5 * Math.sin(T * TAU * 3.2) * (0.5 + pant);
    P.headP += s.headP + ovHead + 0.03 * pant * Math.sin(T * TAU * 3.2);
    P.headPush += ovPush;
    P.headR += s.tilt;
    // mood carriage: mouth corners, head height, excited bouncing, sleepy nodding
    P.lipUp += s.lip;
    P.neckP += s.neck; P.headP -= s.neck * 0.3;
    if (s.bounce > 0.01 && o.h) { const b = Math.abs(Math.sin(T * TAU * 1.9)); P.py += s.bounce * o.h * 0.03 * b; P.pitch += s.bounce * 0.05 * b; P.earUp += 0.2 * s.bounce * b; }
    if (s.nod > 0.01) {
      const q = (T / 4.2) % 1, dn = sm(q / 0.7) * (q < 0.82 ? 1 : 1 - sm((q - 0.82) / 0.06));
      P.neckP -= 0.22 * s.nod * dn; P.headP -= 0.1 * s.nod * dn; P.lidUL += 0.25 * s.nod * dn; P.lidUR += 0.25 * s.nod * dn;
    }
    P.earUp += s.ear - shy * 0.25 + ovEar;
    P.earL += asym * 0.25; P.earR -= asym * 0.1;
    P.tailUp += s.tail * (0.75 + 0.4 * (1 - shy)) - shy * 0.2;
    if (s.tail < 0) P.tailCurl *= 1 + s.tail * 0.75; // a sad / sleepy tail hangs instead of curling up
    this.wagExpr = s.wag * (0.75 + 0.5 * cud);
    // gaze (eye-in-head), with small saccades
    const sc = this.sac;
    sc.t -= dt;
    if (sc.t <= 0) { sc.t = 0.4 + Math.random() * 1.6; sc.x = (Math.random() - 0.5) * 0.18; sc.y = (Math.random() - 0.5) * 0.1; }
    const gy = clamp((o.eyeYaw || 0) + sc.x, -0.5, 0.5), gp = clamp((o.eyePitch || 0) + sc.y, -0.35, 0.4);
    const kg = 1 - Math.exp(-dt * 18);
    this.gaze.y += (gy - this.gaze.y) * kg; this.gaze.p += (gp - this.gaze.p) * kg;
    P.eyeY += this.gaze.y; P.eyeP += this.gaze.p;
  }
}
