"""Signed-distance sculpting kit for the dogs (numpy). Everything is in withers-height units: x = dog's left, y = up,
z = forward. Primitives are smooth-unioned in order; `sub` primitives are smooth-subtracted. Primitives in the 'jaw'
group form a second body (the lower jaw) that only melts into the head behind the mouth corners."""
import numpy as np


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def rot(rx=0, ry=0, rz=0):
    cx, sx, cy, sy, cz, sz = np.cos(rx), np.sin(rx), np.cos(ry), np.sin(ry), np.cos(rz), np.sin(rz)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Y @ X @ Z


class Prim:
    def __init__(s, kind, k, tag, bones, group, sub, **kw):
        s.kind, s.k, s.tag, s.bones, s.group, s.sub = kind, k, tag, bones, group, sub
        s.w = 1.0
        s.__dict__.update(kw)

    def dist(s, p):
        """distance and position along the primitive (0..1)"""
        if s.kind == 'ell':
            q = (p - s.c) @ s.R
            k0 = np.linalg.norm(q / s.r, axis=1)
            k1 = np.linalg.norm(q / (s.r * s.r), axis=1)
            return np.where(k1 > 1e-9, k0 * (k0 - 1) / np.maximum(k1, 1e-9), -s.r.min()), np.zeros(len(p))
        if s.kind == 'tube':                                                  # a chain of points, t = share of the way along it
            q = p * s.sx
            a, ba = s.pts[:-1] * s.sx, (s.pts[1:] - s.pts[:-1]) * s.sx
            t = np.clip(np.einsum('nmk,mk->nm', q[:, None] - a[None], ba) / (ba * ba).sum(1), 0, 1)
            d = np.linalg.norm(q[:, None] - a[None] - t[..., None] * ba[None], axis=2) - (s.rr[:-1] + (s.rr[1:] - s.rr[:-1]) * t)
            i = d.argmin(1); j = np.arange(len(p))
            return d[j, i] , s.at[i] + (s.at[i + 1] - s.at[i]) * t[j, i]
        # tapered capsule with an elliptical section: space is squashed along the axis `sq` by factor `f`
        q = p - s.a
        ba = s.b - s.a
        if s.f != 1:
            q = q + np.outer(q @ s.sq, s.sq) * (1 / s.f - 1)
            ba = ba + (ba @ s.sq) * s.sq * (1 / s.f - 1)
        L2 = ba @ ba
        t = np.clip(q @ ba / L2, 0, 1)
        d = np.linalg.norm(q - np.outer(t, ba), axis=1)
        tt = t * t * (3 - 2 * t) if s.ease else t
        r = s.ra + (s.rb - s.ra) * tt + s.bulge * np.sin(np.pi * t)
        return (d - r) * min(1, s.f) ** 0.5, t


class Sculpt:
    def __init__(s):
        s.prims = []

    def ell(s, c, r, k=.05, tag='body', bones=('root',), R=(0, 0, 0), group='main', sub=False, sym=False, **kw):
        out = []
        for side in ((1, -1) if sym else (1,)):
            c2 = np.array(c, float) * [side, 1, 1]
            R2 = rot(R[0], R[1] * side, R[2] * side)
            out.append(Prim('ell', k, tag, _side(bones, side), group, sub, c=c2, r=np.array(r, float), R=R2, **kw))
        s.prims += out
        return out

    def cap(s, a, b, ra, rb, k=.05, tag='body', bones=('root',), t=(.4, 1.), sq=(1, 0, 0), f=1., ease=False, bulge=0.,
            group='main', sub=False, sym=False, **kw):
        for side in ((1, -1) if sym else (1,)):
            m = np.array([side, 1, 1])
            q = np.array(sq, float) * m
            s.prims.append(Prim('cap', k, tag, _side(bones, side), group, sub, a=np.array(a, float) * m, b=np.array(b, float) * m,
                                ra=ra, rb=rb, t=t, sq=q / np.linalg.norm(q), f=f, ease=ease, bulge=bulge, **kw))

    def tube(s, pts, rr, k=.05, tag='body', bones=('root',), knots=None, wide=1., group='main'):
        """a smooth tube through many points; `bones` hand over to each other at the `knots` (shares of its length)"""
        pts = np.array(pts, float); at = np.append(0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1)))
        s.prims.append(Prim('tube', k, tag, tuple(bones), group, False, pts=pts, rr=np.array(rr, float), at=at / at[-1], knots=knots, sx=np.array([1 / wide, 1, 1]), wide=wide))

    def bounds(s, pr):
        if pr.kind == 'tube':
            r = pr.rr.max() * np.array([pr.wide, 1, 1])
            return pr.pts.min(0) - r, pr.pts.max(0) + r
        if pr.kind == 'ell':
            e = np.sqrt(((pr.R * pr.r) ** 2).sum(1))
            return pr.c - e, pr.c + e
        r = max(pr.ra, pr.rb) + abs(pr.bulge)
        r = r * max(1, pr.f)
        return np.minimum(pr.a, pr.b) - r, np.maximum(pr.a, pr.b) + r

    def _fold(s, p, prims, d0=1e3):
        f = np.full(len(p), d0)
        for pr in prims:
            lo, hi = s.bounds(pr)
            m = pr.k + .03
            ix = np.flatnonzero(((p > lo - m) & (p < hi + m)).all(1))
            if not len(ix):
                continue
            d, _ = pr.dist(p[ix])
            g = f[ix]
            if pr.sub:
                h = np.maximum(pr.k - np.abs(g + d), 0) / max(pr.k, 1e-6)
                f[ix] = np.maximum(g, -d) + h * h * pr.k * .25
            else:
                h = np.maximum(pr.k - np.abs(g - d), 0) / max(pr.k, 1e-6)
                f[ix] = np.minimum(g, d) - h * h * pr.k * .25
        return f

    def eval2(s, p):
        """(head and body, jaw)"""
        return s._fold(p, [q for q in s.prims if q.group == 'main']), s._fold(p, [q for q in s.prims if q.group == 'jaw'])

    def eval(s, p):
        a, b = s.eval2(p)
        k = s.jaw_k(p)
        h = np.maximum(k - np.abs(a - b), 0) / k
        return np.minimum(a, b) - h * h * k * .25

    def grad(s, p, e=.0015, fn=None):
        fn = fn or s.eval
        K = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], float)
        v = np.stack([fn(p + e * q) for q in K], 1)
        g = v @ K
        return v.mean(1), g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

    def owner(s, p, names=None):
        """per point: softly weighted bones (dict name -> array) and the closest primitive's tag"""
        D, T = [], []
        for pr in s.prims:
            d, t = pr.dist(p)
            D.append(np.abs(d) + 0 if pr.sub else d)
            T.append(t)
        return np.array(D), np.array(T)


def _side(bones, side):
    """'arm*' becomes armL / armR"""
    return tuple(b.replace('*', 'L' if side > 0 else 'R') for b in bones)
