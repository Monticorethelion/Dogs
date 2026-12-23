"""Parts with a fixed layout of vertices (the same for every breed and age, so shapes can blend): ears, eyelids, tail,
tongue, teeth, claws. Each part: dict(v, q, w={bone: weights}, tag)."""
import numpy as np
from shape import eye_frame, A

NT = 8
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))


def tube(rings, close=(True, True), wrap=True):
    """rings: (nv, nu, 3) -> verts, quads (u wraps)"""
    nv, nu = rings.shape[:2]
    v = rings.reshape(-1, 3)
    q = []
    for j in range(nv - 1):
        for i in range(nu if wrap else nu - 1):
            a, b = j * nu + i, j * nu + (i + 1) % nu
            q.append((a, b, b + nu, a + nu))
    return v, np.array(q)


def orient(v, q, centers):
    """flip all faces if they look inward (centers: a point inside, per vertex)"""
    a, b, c = v[q[:, 0]], v[q[:, 1]], v[q[:, 2]]
    n = np.cross(b - a, c - a) + np.cross(c - a, v[q[:, 3]] - a)
    return q if (n * (v[q].mean(1) - centers[q].mean(1))).sum() > 0 else q[:, ::-1]


def catmull(P, t):
    P = np.asarray(P, float); n = len(P) - 1
    t = np.clip(np.asarray(t) * n, 0, n - 1e-9); i = t.astype(int); f = (t - i)[:, None]
    g = lambda k: P[np.clip(k, 0, n)]
    p0, p1, p2, p3 = g(i - 1), g(i), g(i + 1), g(i + 2)
    return .5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f ** 2 + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3)


def ear(P, L):
    """a cupped leaf with real thickness, grown out of the skull. Side = +1; mirrored by the caller"""
    HL, hp = P['HL'], L['hp']
    nu, nv = 14, 13
    v = np.linspace(0, 1, nv) ** .9 if P['ear'] == 'prick' else 1 - (1 - np.linspace(0, 1, nv)) ** 1.45
    base = hp(P['earX'], P['earY'], P['earZ'])
    l, w = P['earL'] * HL, P['earW'] * HL
    if P['ear'] == 'prick':
        up = unit(A([P['earOut'], 1, -P['earBack']]))
        c = base + np.outer(v, up) * l + np.outer(np.sin(v * np.pi) * .035 * l, [1, 0, -.4])
        c = c - np.outer((1 - v) ** 3, up) * .25 * l
        face = np.tile(unit(A([P['earFace'], -.05, 1.])), (nv, 1))                      # the cup opens forward and a little outward
        vv_ = np.clip((v - .12) / .88, 0, 1); prof = (1 - vv_) * (1 + .55 * vv_) * .93 + .115 * np.sin(vv_ * np.pi) ** .8; prof = np.where(v > .86, (.115 * np.sin((.86 - .12) / .88 * np.pi) ** .8 + (1 - (.86 - .12) / .88) * (1 + .55 * (.86 - .12) / .88) * .93) * np.clip(1 - (v - .86) / .143, 0, 1) ** .72, prof)
        cup = .62 * (1 - .55 * v)
    elif P['ear'] == 'fold':                                                      # stands up on a stiff root, then tips over toward the front
        up = unit(A([P['earOut'], 1, -P['earBack']])); fw = A([P['earFace'], -.05, 1.]); fw = unit(fw - (fw @ up) * up)
        vf = np.linspace(0, 1, 121); an = P['earFoldA'] * sm(P['earFold'] - P['earFoldW'] / 2, P['earFold'] + P['earFoldW'] / 2, vf)
        st = np.outer(np.cos(an), up) + np.outer(np.sin(an), fw); st = np.vstack([[0, 0, 0], np.cumsum((st[1:] + st[:-1]) / 2, 0) / 120]) * l
        c = base + np.stack([np.interp(v, vf, st[:, i]) for i in range(3)], 1) - np.outer((1 - v) ** 3, up) * .25 * l
        a_ = np.interp(v, vf, an); face = np.outer(np.cos(a_), fw) - np.outer(np.sin(a_), up)
        x_ = np.clip((v - .12) / .88, 0, 1); prof = ((1 - x_) * (1 + .75 * x_) * .90 + .20 * np.sin(x_ * np.pi) ** .8) * np.clip(1 - np.clip(v - .84, 0, 1) / .163, 0, 1) ** .5 
        cup = .52 * (1 - sm(P['earFold'] - P['earFoldW'], P['earFold'] + P['earFoldW'] * .4, v) * 1.25)          # (past the crease the flap is gently rounded the other way)
    else:
        pts = P.get('earPath') or [(-.100, -.110, .0), (-.018, -.042, .010), (.044, -.050, .026), (.080, -.115, .050), (.090, -.205, .078), (.074, -.305, .102)]
        k = P['earL'] / .40
        c = base + catmull(A(pts) * [1, k, k], v) * HL
        # it hangs just clear of the cheek, whatever the head's width
        d, g = L['S'].grad(c); g[:, 1] = 0; c = c + np.maximum(0, sm(.24, .46, v) * (.012 * HL + .004) - d)[:, None] * unit(g + [.3, 0, 0])
        c[1:-1] = (c[:-2] + 2 * c[1:-1] + c[2:]) / 4
        T = np.gradient(c, axis=0)
        face = -unit(np.cross(T, [0, 0, 1.]))                                  # the outer face (a quarter turn from the way the ear runs)
        face = unit(face + [0, 0, .42])
        ew = P['earWide']; x_ = np.clip((v - ew) / (1 - ew), 0, 1); prof = np.where(v < ew, .34 + .66 * np.sin(np.minimum(v / ew, 1) * np.pi / 2) ** (1.2 if ew < .4 else 1.0), (1 - P['earTaper'] * x_) * np.maximum(1 - x_ ** (3.0 if P['earTaper'] > .3 else 3.6), 0) ** .55)
        cup = -.26 - .24 * (1 - sm(.25, .62, v))                                  # (at the root its edges wrap down onto the skull)
    T = unit(np.gradient(c, axis=0))
    side = unit(np.cross(T, face)); face = np.cross(side, T)
    th = P['earThick'] * HL * (1 - .55 * v) * np.minimum(1, prof * 2)
    a = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    ca, sa = np.cos(a), np.sin(a)
    ca = np.sign(ca) * np.abs(ca) ** (.85 if P['ear'] != 'flop' else 1)
    R = np.zeros((nv, nu, 3)); mid = np.zeros_like(R)
    for j in range(nv):
        hw = w * .5 * max(prof[j], .02)
        m = c[j] + np.outer(ca * hw, side[j]) + np.outer(-(1 - ca ** 2) * cup[j] * hw, face[j])
        R[j] = m + np.outer(sa * th[j] * .5, face[j]); mid[j] = m
    if P['ear'] == 'flop':                                                   # the root grows out of the skull: its edges lie in the coat, nothing stands off
        n = int((v < .5).sum()); p = R[:n].reshape(-1, 3); V, C = np.repeat(v[:n], nu), np.tile(1 - ca ** 2, n) * (1 + .5 * np.tile(sa, n))
        d, g = L['S'].grad(p); most = HL * (-.03 + .22 * sm(.12, .5, V) + .07 * C * sm(.0, .22, V))
        R[:n] = (p - np.maximum(0, d - most)[:, None] * g * (1 - sm(.36, .5, V))[:, None]).reshape(n, nu, 3)
    vv, q = tube(R)
    inner = np.tile(np.clip(sa, 0, 1), nv) * np.repeat(sm(1.0, .80, v) * sm(.03, .2, v), nu) * (1 - np.tile(np.abs(ca), nv) ** 4)
    vv, q = cap(vv, q, nu, nv, c[-1] + T[-1] * .004); mid = np.concatenate([mid.reshape(-1, 3), c[-1:] - T[-1] * .02])
    q = orient(vv, q, mid) if P['ear'] != 'flop' else orient(vv, q, mid)
    wv = np.append(np.repeat(sm(.22, .75, v), nu), 1.)
    root = np.append(np.repeat(1 - sm(.0, .20, v), nu), 0.)
    return dict(v=vv, q=q, w={'head': root, 'ear*0': (1 - root) * (1 - wv), 'ear*1': (1 - root) * wv}, tag='ear', inner=np.append(inner, 0) * (P['ear'] != 'flop'), along=np.append(np.repeat(v, nu), 1.), dir=np.concatenate([np.repeat(T, nu, 0), T[-1:]]))


def cap(v, q, nu, nv, tip):
    """close the last ring with a fan (as degenerate quads)"""
    k = (nv - 1) * nu
    f = [(k + i, k + (i + 1) % nu, len(v), len(v)) for i in range(nu)]
    return np.concatenate([v, [tip]]), np.concatenate([q, f])


def lids(P, L):
    """eyelids: a skin that runs from the brow (or cheek) over the ball to the lash line. Rest = wide open, folded back under
    the brow; the lid bones draw it over the eye (the upper lid travels far, so a second bone goes half way with it)"""
    e = eye_frame(P, L); r = e['r']; M = e['M']; S = L['S']
    out = []
    nu = 13; u = np.linspace(-1, 1, nu)
    for up in (1, -1):
        margin = 57 if up > 0 else 46
        el = [4, 0, 3, 11, 24, 40, 62] if up > 0 else [4, 0, 3, 12, 26, 44, 58]
        rad = [1.010, 1.03, 1.07, 1.14, 1.20, 1.22, None] if up > 0 else [1.010, 1.03, 1.055, 1.08, 1.10, 1.10, None]
        wt = [1, 1, 1, .92, .60, .10, 0]
        rows = []
        for k in range(7):
            b = np.radians(margin + el[k]); th = u * np.radians(86)
            d = np.stack([np.sin(th), up * np.sin(b) * np.cos(th), np.cos(b) * np.cos(th)], 1)
            if rad[k] is None:                                           # the outer edge lies on the skin of the face
                x = 1.30 * np.sin(u * np.pi / 2); y = up * (1.28 if up > 0 else 1.26) * np.cos(u * np.pi / 2) + up * .02
                t = np.linspace(2.4, -.6, 90); at = lambda z: e['c'] + (np.stack([x, y, 0 * x + z], 1) @ M.T) * r
                f = np.array([S.eval(at(z)) for z in t]); z = np.array([t[np.flatnonzero(f[:, i] < 0)[0]] if (f[:, i] < 0).any() else .3 for i in range(nu)])
                rows.append(e['c'] + (np.stack([x, y, z - .04 - .30 * np.abs(u) ** 3], 1) @ M.T) * r)
            elif k == 5: rows.append(None)
            else: rows.append(e['c'] + (d @ M.T) * r * (1 + (rad[k] - 1) * (1 - u ** 6) - .07 * u ** 6 * (k > 1))[:, None])    # (tucked in at both corners)
        rows[5] = rows[6] * .72 + (e['c'] + (np.stack([1.02 * np.sin(u * np.pi / 2), up * .98 * np.cos(u * np.pi / 2), 0 * u + .42], 1) @ M.T) * r) * .28     # (just inside the edge of the socket)
        R = np.array(rows)
        v, q = tube(R, wrap=False)
        if (orient(v, q[12:48], np.tile(e['c'], (len(v), 1))) != q[12:48]).any(): q = q[:, ::-1]      # (judged on the lid itself: the rest is folded away)
        w = np.repeat(wt, nu)
        if up > 0: W = {'lidU*': np.clip(2 * w - 1, 0, 1), 'lidM*': 1 - np.abs(2 * w - 1), 'head': np.clip(1 - 2 * w, 0, 1)}
        else: W = {'lidD*': w, 'head': 1 - w}
        out.append(dict(v=v, q=q, w=W, tag='lidU' if up > 0 else 'lidD', rim=np.repeat([1, 1, .9, .15, 0, 0, 0], nu)))
    return out


def tail(P, L):
    nu, nv = 14, 21
    t = np.linspace(-.10, 1, nv)
    T = L['tailDir']; l = P['tailL']
    side = A([1., 0, 0]); up = np.cross(T, side); up = up * np.sign(up[1])
    fl = P['tailFluff']
    tc = np.clip(t, 0, 1)
    r = P['tailR0'] * (1 - tc) + P['tailR1'] * tc
    r = r * (1 + fl * .75 * np.sin(np.clip((tc + .02) / 1.02, 0, 1) ** .85 * np.pi) ** .9) + P['bodyFur'] * .5
    r = r * np.where(tc > .72, np.sqrt(np.maximum(.0, 1 - (np.maximum(tc - .72, 0) / .285) ** 2.4)), 1)
    r = r * np.interp(t, [-.10, -.04, .03, .20], [.70, 1.0, 1.05, 1.])                 # widest where it leaves the croup; the open end dives inside, so no edge shows
    if P['tailPom'] > 0:                                                              # a shaved tail with a ball of wool at its end
        r = np.maximum(r * .9 + .004, np.sqrt(np.maximum(0, P['tailPom'] ** 2 - ((tc - 1) * l + P['tailPom'] * .97) ** 2)))
    a = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    c = L['Tb'] + np.outer(t * l, T)
    R = c[:, None] + r[:, None, None] * (np.cos(a)[None, :, None] * side + (np.sin(a) * np.where(np.sin(a) < 0, 1 + .25 * fl, 1.))[None, :, None] * up)
    R -= (P['tailFeather'] * np.sin(np.clip((tc - .04) / .90, 0, 1) ** .8 * np.pi))[:, None, None] * np.clip(-np.sin(a), 0, 1)[None, :, None] * up      # longer hair hanging from the underside
    v, q = tube(R); v, q = cap(v, q, nu, nv, c[-1] + T * .006)
    q = orient(v, q, np.concatenate([np.repeat(c, nu, 0), c[-1:] - T * .02]))
    W = {}
    tt = np.append(np.repeat(t, nu), 1.)
    x = np.clip(tt * NT - .5, 0, NT - 1); i = np.minimum(x.astype(int), NT - 2); f = x - i; f = f * f * (3 - 2 * f)
    pel = 1 - sm(-.04, .09, tt)
    for k in range(NT):
        W['tail%d' % k] = (np.where(i == k, 1 - f, 0) + np.where(i + 1 == k, f, 0)) * (1 - pel)
    W['pelvis'] = pel
    L['tailRad'] = np.interp(np.arange(NT + 1) / NT, t, r)
    return dict(v=v, q=q, w=W, tag='tail', along=np.clip(tt, 0, 1), under=np.append(np.tile(np.clip(-np.sin(a), -1, 1), nv), 0), dir=np.tile(T, (len(v), 1)))


def tongue_line(P, L):
    """rest: lying on the floor of the closed mouth (jaw frame, closed)"""
    HL, hp = P['HL'], L['hp']
    zs, mL, d = L['zs'], P['mL'], P['mD']
    z = lambda t: zs + (mL - .035) * t
    y0 = P['mTop'] - d * 1.92 + .030
    front = z(.60) if mL > .1 else z(1.) + .012; back = min(z(-.42), front - .15)                                            # (a flat face still has a full tongue)
    p0, p3 = hp(0, y0 + .006, back), hp(0, y0 - .012, front)
    ln = p3 - p0
    L['tongue'] = dict(p0=p0, p1=p0 + ln * .58, p2=p0 + ln * .82, len=np.linalg.norm(ln), w=min(P['mW0'], P['mW1'] * 1.25) * (.52 if mL > .1 else .40) * HL, t=.018 * HL)


def tongue(P, L):
    T = L['tongue']; nu, nv = 12, 13
    t = 1 - (1 - np.linspace(0, 1, nv)) ** 1.55                            # (rings crowd toward the tip, so it is round)
    p0 = T['p0']; ln = (T['p2'] - p0) / .82
    D = unit(ln); up = np.cross(D, [1., 0, 0]); up *= np.sign(up[1])
    w = T['w'] * np.where(t < .15, .7 + .3 * t / .15, 1) * np.where(t > .72, np.sqrt(np.maximum(0, 1 - ((t - .72) / .285) ** 2)), 1)
    th = T['t'] * np.where(t > .72, np.sqrt(np.maximum(.05, 1 - ((t - .72) / .30) ** 2)), 1)
    a = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    groove = np.where(np.sin(a) > .9, .45, 1.)
    c = p0 + np.outer(t, ln)
    R = c[:, None] + (w[:, None] * np.cos(a))[..., None] * A([1., 0, 0]) + (th[:, None] * np.sin(a) * groove)[..., None] * up
    v, q = tube(R); v, q = cap(v, q, nu, nv, c[-1] + D * .002)
    q = orient(v, q, np.concatenate([np.repeat(c, nu, 0), c[-1:] - D * .01]))
    tt = np.append(np.repeat(t, nu), 1.)
    b, e = sm(.40, .72, tt), sm(.70, .94, tt)
    return dict(v=v, q=q, w={'tongue0': 1 - b, 'tongue1': b * (1 - e), 'tongue2': b * e}, tag='tongue', along=tt)


def cone(base, tip, r, n=6):
    ax = unit(tip - base); x = unit(np.cross(ax, [.3, .2, 1.])); y = np.cross(ax, x)
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    ring = np.cos(a)[:, None] * x + np.sin(a)[:, None] * y
    R = np.array([base + ring * r, base + (tip - base) * .6 + ring * r * .72])
    v, q = tube(R); v, q = cap(v, q, n, 2, tip)
    return v, orient(v, q, np.tile((base + tip) / 2, (len(v), 1)))


def teeth(P, L):
    """canines and small front teeth, inside the lips"""
    HL, hp = P['HL'], L['hp']; w1, d, mL = P['mW1'], P['mD'], P['mL']
    z = lambda t: L['zs'] + (mL - .035) * t
    yu = P['mTop'] - .030 - d * 1.30; yl = P['mTop'] - .030 - d * 1.80
    out = []
    spec = [('head', .40, .80, -.040, .0130), ('head', .24, .885, -.017, .0090), ('head', .085, .905, -.017, .0095)]
    spec += [('jaw', .30, .66, .030, .0115), ('jaw', .17, .70, .012, .0080), ('jaw', .06, .71, .012, .0080)]
    if mL < .1: spec = spec[1:3]                                                      # (a pug shows no fangs)
    for b, x, t, ln, r in spec:
        y = yu if b == 'head' else yl
        p = hp(w1 * x * 1.05, y, z(t))
        v, q = cone(p, p + A([0, ln, .006 if b == 'head' else -.002]) * HL, r * HL, 6)
        out.append(dict(v=v, q=q, w={b: np.ones(len(v))}, tag='tooth'))
    return out


def claws(P, L):
    out = []
    for J, pw, b in ((L['front'], L['pw'], 'toe*'), (L['hind'], L['pw'] * .94, 'toeH*')):
        c = J['Pc']
        for dx, dz, r in [(-.66, .30, .35), (-.235, .74, .385), (.235, .74, .385), (.66, .30, .35)]:
            q0 = c + A([dx, -.06, dz + r * .78]) * pw
            v, q = cone(q0 - A([0, 0, .03]) * pw, q0 + A([0, -.15, .10]) * pw, pw * (.085 if P['age'] != 'puppy' else .072), 5)
            out.append(dict(v=v, q=q, w={b: np.ones(len(v))}, tag='claw'))
    return out


def all_parts(P, L):
    """left and right copies with bone names filled in"""
    res = [tail(P, L), tongue(P, L)]
    for p in [ear(P, L), *lids(P, L), *teeth(P, L), *claws(P, L)]:
        for s, n in ((1, 'L'), (-1, 'R')):
            q = dict(p); q['v'] = p['v'] * [s, 1, 1]; q['q'] = p['q'] if s > 0 else p['q'][:, ::-1]
            if 'dir' in p: q['dir'] = p['dir'] * [s, 1, 1]
            q['w'] = {k.replace('*', n): w for k, w in p['w'].items()}; q['side'] = n
            res.append(q)
    return res


def prepare(P, L):
    """landmarks the skeleton needs from the parts"""
    tongue_line(P, L)
    e = ear(P, L); v = e['v']; m = np.abs(e['along'] - .5).argsort()[:14]
    L['earBase'] = L['hp'](P['earX'], P['earY'], P['earZ']); L['earMid'] = v[m].mean(0)
    al = e['along']; L['earPts'] = np.array([v[np.abs(al - t).argsort()[:14]].mean(0) for t in np.linspace(0, 1, 9)])
