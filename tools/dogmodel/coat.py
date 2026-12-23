"""Everything painted or grown on the skin, per vertex: which parts are nose, lips, mouth or paw pad, where the pale and
dark parts of each coat pattern lie, how long the fur is and which way it lies."""
import numpy as np
from shape import A, JAW_OPEN, eye_frame

unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (np.asarray(b, float) - a), 0, 1))
ramp = lambda d, w: np.clip(.5 + d / w, 0, 1)                         # 1 inside, 0 outside, .5 on the edge; d in units of p

HEAD = ('head', 'brow', 'cheek', 'muzzle', 'lip', 'nose', 'nostril', 'socket', 'chin', 'gum')
LEGS = ('legF', 'legH', 'paw')


def _dist(S, p, tags):
    d = np.full(len(p), 9.)
    for q in S.prims:
        if q.tag in tags:
            e = q.dist(p)[0]; d = np.minimum(d, np.abs(e) if q.sub else e)
    return d


def skin(S, P, L, po, pc, n, tag, wj):
    """po / pc: points with the mouth open (as sculpted) / closed; returns dict of 0..1 masks"""
    HL = P['HL']; hp = L['hp']; q = (pc - L['C']) / HL
    m = {}
    dn = _dist(S, po, ('nose', 'nostril')); do = _dist(S, po, ('muzzle', 'lip'))
    m['nose'] = sm(-.003, .003, do - dn) * (dn < .012)
    mouth = _dist(S, po, ('gum',))
    front = sm(L['zcorner'] - .01 * HL, L['zcorner'] + .06 * HL, po[:, 2])      # (the shader draws the corner itself)
    # everything between the open jaws, inside the lips, is mouth lining: found by the angle about the hinge
    J, op = L['J'], L['op']; z = lambda t: L['zs'] + (P['mL'] - .035) * t; ang = lambda v: np.arctan2(v[..., 1] - J[1], v[..., 2] - J[2])
    hi = ang(hp(0, P['mTop'] - .02 - P['mD'] * 1.78, z(.5))); w = np.interp(q[:, 2], [z(-.3), z(.0), z(1)], [P['mW0'] * .50, P['mW0'] * .74, P['mW1'] * .70]) * (.70 + .30 * sm(L['zcorner'] - .02 * HL, L['zcorner'] + .10 * HL, po[:, 2]))
    lo = hi - JAW_OPEN + .02; a = ang(po); xa = np.abs(q[:, 0])
    hi = hi + .45 * sm(z(.22), z(.02), q[:, 2])                                                   # the back of the palate arches up
    inside = sm(hi + .03, hi - .03, a) * sm(lo - .03, lo + .03, a) * sm(w * 1.08, w * .92, xa) * sm(z(-1.0), z(-.7), q[:, 2])
    inside = inside * (1 - wj * (1 - sm(.05, .5, n[:, 1]))) * (1 - sm(.4, .6, wj) * sm(z(.70), z(.80), q[:, 2]))                                         # on the lower jaw only what faces up
    m['gum'] = np.maximum(sm(.011, .003, mouth) * front, inside)
    edge = np.maximum(sm(.70, .95, xa / w) * .6, np.where(wj > .5, sm(z(.44), z(.60), q[:, 2]), sm(z(.74), z(.90), q[:, 2]))) * (m['gum'] > 0); edge = np.maximum(edge, sm(L['zcorner'] + .10 * HL, L['zcorner'] + .02 * HL, po[:, 2]) * sm(.45, .75, xa / w) * (m['gum'] > 0)); edge = edge * (1 - .6 * sm(.4, .6, wj)); m['gum'] = m['gum'] * (1 - .85 * edge)    # dark along the lips, rose inside
    m['lip'] = np.clip(np.maximum(sm(.016 + .010 * sm(z(.35), z(.7), q[:, 2]), .006, mouth) * front, edge) - m['gum'], 0, 1) * (1 - m['nose'])
    # the lips' own dark edge: what lies between the jaws beside the lining, all the way round the mouth
    between = sm(hi + .01, hi - .05, a) * sm(lo - .035, lo + .015, a) * sm(L['zcorner'] - .02 * HL, L['zcorner'] + .05 * HL, po[:, 2]) * np.isin(tag, ['chin', 'gum', 'muzzle', 'lip', 'cheek'])
    m['lip'] = np.maximum(m['lip'], .85 * between * (1 - wj * (1 - sm(.35, .75, n[:, 1]))) * (1 - m['gum']) * (1 - m['nose']))
    e = eye_frame(P, L); s = np.sign(pc[:, 0]) + (pc[:, 0] == 0); pl = pc * np.stack([s, s * s, s * s], 1)
    m['rim'] = .7 * sm(1.10, .98, np.linalg.norm((pl - e['c']) @ e['M'] * [1, 1.12, .8], axis=1) / e['r'])
    pad = np.zeros(len(pc))                                                                        # one big pad and four toe pads
    for J, pw in ((L['front'], L['pw']), (L['hind'], L['pw'] * .94)):
        for dx, dz, r in [(0, -.12, .52), (-.62, .34, .25), (-.235, .80, .27), (.235, .80, .27), (.62, .34, .25)]:
            c = J['Pc'] + A([dx, 0, dz]) * pw; pad = np.maximum(pad, sm(r * 1.25, r * .85, np.hypot(pl[:, 0] - c[0], pl[:, 2] - c[2]) / pw))
    m['pad'] = np.isin(tag, ['paw']) * pad * sm(-.25, -.60, n[:, 1])
    return m


def face_mask(P, q):
    """the head's second colour, head lengths from the skull (the coat shader draws the same marks again, per pixel, on the
    front of the face; this is what the jaw, the lids and the back of the head get)"""
    k = P['breed']
    if k == 'husky' or k == 'neutral': return _husky(P, q)
    x, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]; ex, ey = P['eyeX'], P['eyeY']; low = -.17 - y - .5 * np.clip(-.05 - z, 0, 1)
    blaze = lambda w: np.maximum(np.maximum(w - x - 2. * np.clip(y - .20, 0, 1), -1.5 * (z < .05)), np.where(z > .15, np.minimum(z - .27, .1), -.2))
    if k == 'shiba': return np.maximum(low, ey - .070 - y - .30 * np.clip(.10 - z, 0, 1))
    if k == 'corgi': return np.maximum(low, blaze(.030))
    if k == 'beagle': return np.maximum(low, blaze(.034))
    if k == 'collie': return np.maximum(low, blaze(.040))
    if k == 'dachshund': return np.where(z > .06, np.minimum(-.085 - y, z - .10), -.2 - y - .5 * np.clip(-z, 0, 1))
    if k == 'pug': return np.maximum(.25 - np.sqrt((x / 1.0) ** 2 + ((y + .13) / .95) ** 2 + ((z - .30) / 1.0) ** 2), np.where(z > .12, -.12 - y, -.2) - .5 * np.maximum(0, -.30 - y))
    if k == 'mutt': return np.where(z > .05, -.095 - y, -.21 - y)
    return np.full(len(q), -.2)


def _husky(P, q):
    """husky face: white cheeks, muzzle and brow spots, a dark cap that runs down between the eyes"""
    x, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]
    ex, ey = P['eyeX'], P['eyeY']
    line = ey - .015 + .10 * np.clip((x - ex) / .12, 0, 1.2) - .55 * np.clip(.02 - z, 0, .3)          # the cap's lower edge rises over the cheek
    white = line - y
    stripe = (.020 + .62 * np.clip(y - ey + .10, 0, .2)) * np.clip((.50 - z) / .22, 0, 1.2) - x       # the dark blaze between the eyes, thinning toward the nose
    white = np.where(z > .10, np.maximum(white, np.where(z > .24, .05, -.2)), white)
    white = np.minimum(white, np.where(z > .08, -stripe, .2))
    white = white - 1.2 * np.clip(-.06 - z, 0, .3) * (y > -.12)
    white = white - 1.5 * np.clip(y - .03, 0, .3) * np.clip((.06 - z) / .08, 0, 1)                   # nothing pale up at the root of the ear
    spot = (.039 if P['age'] != 'puppy' else .034) - np.sqrt(((x - ex * .74) / 1.0) ** 2 + ((y - ey - .100 + .22 * (x - ex * .74)) / .66) ** 2)
    gog = .080 - np.sqrt((x - ex) ** 2 + (y - ey + .015) ** 2)                                      # pale round the eye
    white = np.maximum(white, (-.16 - y) * 1.0)                                                     # throat and under the jaw
    return np.maximum(np.maximum(white, np.where(z > .05, spot * .8, -.2)), np.where(y < ey + .02, gog, -.2) * (z > .08) - .2 * (z <= .08))


def patterns(S, P, L, p, n, tag, head, part=None, along=None, under=None):
    """fields: a > .5 shows the second coat colour; 'light': gentle paler parts of a plain coat, 'dark': deeper parts"""
    q = (p - L['C']) / P['HL']
    y, z, ax = p[:, 1], p[:, 2], np.abs(p[:, 0])
    zF, zH = L['zF'], L['zH']
    out = {}
    legs = np.isin(tag, LEGS)
    br = P['breed']; out['sad'] = np.zeros(len(p)); no = np.zeros(len(p))
    if part == 'tail':
        tip = {'beagle': .66, 'collie': .74, 'mutt': .84}.get(br, .86)
        out['mask'] = np.maximum(ramp(under - .25, .9) * (br not in ('beagle', 'collie', 'corgi', 'pug', 'mutt')), ramp(along - tip, .12) * (br not in ('dachshund', 'pug', 'corgi')))
        if br == 'dachshund': out['mask'] = ramp(under - .45, .5) * sm(.45, .25, along)
        if br == 'shiba': out['mask'] = np.maximum(ramp(under - .05, .8), ramp(along - .93, .1))
        if br == 'beagle': out['sad'] = sm(.02, .10, along)
        if br == 'mutt': out['mask2'] = ramp(along - .93, .1)
        out['light'] = np.clip(under * .7 + .2, 0, 1); out['dark'] = .25 * (1 - np.clip(under + .5, 0, 1))
        return out
    if part == 'ear':
        out['mask'] = np.full(len(p), float(br == 'pug')); out['mask2'] = no; out['light'] = np.zeros(len(p)); out['dark'] = np.full(len(p), (.95 if P['breed'] == 'dachshund' else .55) if P['ear'] == 'flop' and P['breed'] != 'poodle' else .15 if P['breed'] == 'poodle' else .25)
        return out
    # body: pale underneath; the edge runs along the lower flank and climbs over the shoulder to the throat
    t = np.clip((z - zH) / (zF - zH), 0, 1.4)
    edge = P['tuck'] - .035 + .05 * np.sin(t * 9) * .5 + .20 * sm(.72, 1.15, t) - .11 * P['belly'] * (1 - sm(.25, .62, t)) - .30 * (1 - sm(-.02, .16, (z - zH) / (zF - zH)))   # (a round belly hangs lower: the edge runs down to meet the thigh)
    b = edge - y
    neck = sm(zF - .07, zF + .05, z)
    N0, N1 = L['N0'], L['N1']; ax_n = unit(N1 - N0); fr = np.cross(A([1., 0, 0]), ax_n); fr = fr * np.sign(fr[2])
    b = np.maximum(b, ((p - N0) @ fr - .045) * neck + (neck - 1) * .3)
    thigh = np.isin(tag, ['thigh', 'legH', 'feather'])
    b = np.where(thigh, np.maximum(P['hockY'] - .025 + .12 * np.clip(z - zH - .03, 0, .2) - y, np.minimum((-n[:, 0] * np.sign(p[:, 0]) - .35) * .2, .50 - y)), b)
    b = np.where(tag == 'shoulder', np.maximum(b, P['elbow'] + .10 - y), b)
    b = np.where(np.isin(tag, ['legF', 'paw']), np.maximum(P['elbow'] + .12 - y, .0 + (-n[:, 0] * np.sign(p[:, 0]) - .45) * .2), b)
    b = np.where((np.linalg.norm(q, axis=1) < .75) & (q[:, 1] > -.05), -.2, b)  # the nape stays dark
    f = face_mask(P, q)
    if br not in ('husky', 'lab', 'neutral'): b, s, b2 = markings(P, L, p, q, n, tag, b, t, legs, thigh, N0, ax_n, fr); out['sad'] = ramp(s, .11) * (1 - head); out['mask2'] = ramp(b2, .06) * (1 - head) + head * ramp(np.where(q[:, 2] > .1, -.20, -.30) - q[:, 1], .05)
    if br == 'pug': f = np.where(np.isin(tag, ['chin', 'lip']), .1, f)
    a_b, a_h = ramp(b, .075), ramp(f, .045)
    out['mask'] = a_b * (1 - head) + a_h * head
    l = np.where(legs | thigh, .25, .75 * ramp(b, .30))
    out['light'] = l * (1 - head) + head * np.clip(.55 * sm(.18, .32, q[:, 2]) + .45 * sm(-.02, -.16, q[:, 1]), 0, 1)
    out['dark'] = (1 - head) * (.8 * sm(.62, .97, y) if br == 'dachshund' else .35 * sm(.80, .97, y))
    return out


def markings(P, L, p, q, n, tag, under, t, legs, thigh, N0, ax, fr):
    """each breed's own body marks: (second colour, dark saddle, second colour of the other coat), > 0 inside"""
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; br, eb, hk = P['breed'], P['elbow'], P['hockY']
    none = np.full(len(p), -.2); front = np.isin(tag, ['legF']) | (np.isin(tag, ['paw']) & (z > 0)); hind = np.isin(tag, ['legH']) | (np.isin(tag, ['paw']) & (z <= 0))
    a = (p - N0) @ ax; f = (p - N0) @ fr                                         # up the neck, and out toward the throat
    wob = .012 * np.sin(z * 31 + 1.3) + .010 * np.sin(z * 17 + x * 23)
    sock = lambda hf, hh: np.where(front, hf - y, np.where(hind, hh - y, -.2))
    fore = z > L['zF'] - .10
    bib = lambda w: np.where(fore, np.minimum(f + w, .2) - .9 * np.clip(x - .10, 0, 1) * (a > -.1), -.2)
    if br == 'shiba':                                                            # cream underneath only: throat, breast, belly, the inner sides of the legs, the feet
        belly = np.where(~(legs | thigh) & (z > L['zH'] - .02), P['tuck'] + .02 - .06 * sm(.45, .8, t) - y, -.2)
        inner = np.where(legs, .10 * (-n[:, 0] * np.sign(p[:, 0]) + .45 * n[:, 2] * fore - .22) + .5 * wob, -.2)           # cream runs on down the inner and front faces of the legs
        return np.maximum.reduce([np.where(legs, -.2, bib(-.070 + wob) - .6 * np.clip(x - .06, 0, 1)), belly, inner, sock(.12, .12)]), none, none
    if br == 'corgi':
        ring = np.where(fore, .055 - np.abs(a - .11) + .35 * np.clip(f, -.1, .3), -.2)
        return np.maximum.reduce([np.where(thigh | hind, np.maximum(hk + .03 - y, np.minimum(under, .30 - y)), under + .01), sock(eb + .10, hk + .03), bib(-.01), ring]), none, none
    if br == 'collie':
        ring = np.where(fore, .085 - np.abs(a - .10) + .25 * np.clip(f, -.1, .3), -.2)
        return np.maximum.reduce([np.where(thigh | hind, hk - .10 - y, under - .02), sock(eb + .06, hk - .10), bib(.02), ring + wob]), none, none
    if br == 'beagle':
        w = np.maximum.reduce([np.where(thigh | hind, hk - .02 - y, under + .015), sock(eb + .12, hk - .02), bib(-.02)])
        s = np.minimum.reduce([y - (P['tuck'] + .11 + .10 * np.sin(np.clip(t, 0, 1) * np.pi) * 0 + .12 * sm(.75, 1.05, t)) + 1.6 * wob, (L['zF'] - .02 - z) * .8 + .2 * (y - .9) + wob, (z - L['zH'] + .22)])
        return w, np.minimum(s, -w * 1.5), none
    if br == 'dachshund':
        spot = .055 - np.sqrt((x - .085) ** 2 + ((y - (P['brisket'] + .30)) / .75) ** 2); spot = np.where((z > L['zF'] - .02) & (n[:, 2] > .2), spot, -.2)
        inner = np.where(thigh | legs, (-n[:, 0] * np.sign(p[:, 0]) - .55) * .2, -.2); vent = np.where(z < L['zH'] - .12, .045 - np.hypot(x, (y - L['Tb'][1] + .10) * .6), -.2)
        return np.maximum.reduce([spot, sock(P['brisket'] - .03, hk + .03), np.minimum(inner, P['brisket'] + .10 - y), vent]), none, none
    if br == 'mutt':
        chest = np.where((z > L['zF'] - .05) & (n[:, 2] > -.2), .5 * (.13 + wob - np.sqrt((x / 1.1) ** 2 + ((y - .66) / 1.7) ** 2)), -.2)
        belly = np.where((n[:, 1] < -.55) & ~legs, .02, -.2)
        return np.maximum.reduce([sock(.17 + wob, .16 + wob), chest, belly]), none, np.maximum(.8 * chest, sock(.045, .045))
    return none, none, none                                                       # (pug: the face and ears do it all)


def fur(P, L, p, n, tag, head, m, part=None, along=None, dirs=None):
    """fur length (withers units) and the way it lies (unit, in the skin's plane)"""
    thick = P['ruff'] > 0 or P['bodyFur'] > .010
    k = P['furK'] if P['furK'] >= 0 else 1.0 if thick else .0
    puppy = P['age'] == 'puppy'
    if part == 'tail':
        ln = (.012 + .043 * k * np.sin(np.clip(along, 0, 1) ** .8 * np.pi * .93 + .1)) * np.ones(len(p)); d = dirs
    elif part == 'ear':
        ln = np.full(len(p), .006 + .004 * k); d = dirs
    else:
        q = (p - L['C']) / P['HL']
        LN = {'neck': (.013, .040), 'ruff': (.013, .046), 'brisket': (.012, .034), 'ribs': (.011, .030), 'back': (.012, .031), 'waist': (.011, .027), 'rump': (.012, .032),
              'shoulder': (.010, .024), 'thigh': (.011, .028), 'feather': (.014, .044), 'legF': (.007, .010), 'legH': (.007, .011), 'paw': (.005, .007)}
        ln = np.full(len(p), .006)
        for t, (a, b) in LN.items(): ln[tag == t] = a + (b - a) * k
        hl = .0035 + (.0045 + .012 * k) * sm(.26, -.04, q[:, 2]) + .012 * k * sm(.10, .24, np.abs(q[:, 0])) * sm(.05, -.10, q[:, 1]) * sm(.20, .02, q[:, 2])
        ln = ln * (1 - head) + hl * head
        fl = np.zeros_like(p); fl[:] = (0, -.45, -1.)
        legs = np.isin(tag, LEGS); fl[legs] = (0, -1, -.25); th = np.isin(tag, ['thigh', 'feather', 'shoulder']); fl[th] = (0, -1, -.75)
        nk = np.isin(tag, ['neck', 'ruff']); fl[nk] = (0, -1, -.45); fl[tag == 'brisket'] = (0, -1, -.3)
        h = q - [0, -.02, .62]; h[:, 1] = np.where(q[:, 1] > 0, h[:, 1] * .5, h[:, 1] * 1.3); h[:, 0] *= 1.4
        d = fl * (1 - head[:, None]) + unit(h) * head[:, None]
    if P['curl'] > 0:                                                             # wool: the same length everywhere, but for a trimmed muzzle and feet
        w = .034 * P['curl'] * np.ones(len(p))
        if part == 'tail': w = np.where(along > .55, .040, .010)
        elif part == 'ear': w = .016 + .022 * np.clip(along, 0, 1)
        else: w = w * (1 - head) + head * (.005 + .040 * np.maximum(sm(.20, .10, q[:, 2]) * sm(-.10, .02, q[:, 1]), sm(.09, .0, q[:, 2]))); w = np.where(tag == 'paw', .012, w)
        ln = w
    if puppy: ln = ln * .80 + .004 * (1 if part != 'ear' else 0)
    for a in ('nose', 'gum', 'pad'): ln = ln * (1 - m.get(a, 0))
    ln = ln * (1 - .85 * np.clip(m.get('rim', 0) + m.get('lip', 0), 0, 1))
    d = d - (d * n).sum(1, keepdims=True) * n
    return ln, unit(d)


def occlusion(S, p, n):
    o = np.zeros(len(p))
    for d, w in ((.012, .30), (.03, .30), (.065, .28), (.13, .22)): o += w * np.clip(1 - S.eval(p + n * d) / d, 0, 1.4)
    return np.clip(1 - .72 * o, .25, 1)
