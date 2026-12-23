"""Sculpt -> triangle mesh: vectorised surface nets on a grid, evaluated for the left half and mirrored."""
import numpy as np


def grid_field(S, lo, hi, h, fn=None):
    n = np.ceil((hi - lo) / h).astype(int) + 1
    ax = [lo[i] + h * np.arange(n[i]) for i in range(3)]
    F = None
    # primitive by primitive on its own box: the field is only needed near the surface
    def fold(prims):
        F = np.full(n, 1e3, np.float32)
        for pr in prims:
            a, b = S.bounds(pr)
            m = pr.k + 3 * h
            i0 = np.maximum(np.floor((a - m - lo) / h).astype(int), 0)
            i1 = np.minimum(np.ceil((b + m - lo) / h).astype(int) + 1, n)
            if (i1 <= i0).any():
                continue
            sl = tuple(slice(i0[i], i1[i]) for i in range(3))
            g = np.stack(np.meshgrid(*(ax[i][sl[i]] for i in range(3)), indexing='ij'), -1).reshape(-1, 3)
            d = pr.dist(g)[0].astype(np.float32).reshape(i1 - i0)
            f = F[sl]
            if pr.sub:
                q = np.maximum(pr.k - np.abs(f + d), 0) / max(pr.k, 1e-6)
                F[sl] = np.maximum(f, -d) + q * q * pr.k * .25
            else:
                q = np.maximum(pr.k - np.abs(f - d), 0) / max(pr.k, 1e-6)
                F[sl] = np.minimum(f, d) - q * q * pr.k * .25
        return F
    a = fold([p for p in S.prims if p.group == 'main'])
    b = fold([p for p in S.prims if p.group == 'jaw'])
    zz = np.zeros((n[2], 3)); zz[:, 2] = ax[2]
    k = S.jaw_k(zz).astype(np.float32)[None, None, :]
    q = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - q * q * k * .25, ax


def surface_nets(F, lo, h):
    n = np.array(F.shape)
    s = F < 0
    c = [F[i:n[0] - 1 + i, j:n[1] - 1 + j, k:n[2] - 1 + k] for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    cs = [s[i:n[0] - 1 + i, j:n[1] - 1 + j, k:n[2] - 1 + k] for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    cnt = sum(x.astype(np.int8) for x in cs)
    act = np.argwhere((cnt > 0) & (cnt < 8))
    ii = tuple(act.T)
    v = np.stack([x[ii] for x in c], 1).astype(float)
    off = np.array([[i, j, k] for i in (0, 1) for j in (0, 1) for k in (0, 1)], float)
    P = np.zeros((len(act), 3)); W = np.zeros(len(act))
    for a in range(8):
        for b in range(a + 1, 8):
            if np.abs(off[a] - off[b]).sum() != 1:
                continue
            m = (v[:, a] < 0) != (v[:, b] < 0)
            t = v[m, a] / (v[m, a] - v[m, b])
            P[m] += off[a] + t[:, None] * (off[b] - off[a]); W[m] += 1
    P = lo + h * (act + P / W[:, None])
    vid = np.full(n - 1, -1, np.int64)
    vid[ii] = np.arange(len(act))
    Q = []
    for ax in range(3):
        u, w = (ax + 1) % 3, (ax + 2) % 3
        a = np.moveaxis(s, [ax, u, w], [0, 1, 2]); V = np.moveaxis(vid, [ax, u, w], [0, 1, 2])
        e = a[:-1, 1:-1, 1:-1] != a[1:, 1:-1, 1:-1]
        i = np.argwhere(e)
        if not len(i):
            continue
        x, y, z = i[:, 0], i[:, 1] + 1, i[:, 2] + 1
        q = np.stack([V[x, y - 1, z - 1], V[x, y, z - 1], V[x, y, z], V[x, y - 1, z]], 1)
        fl = ~a[x, y, z]
        q[fl] = q[fl][:, ::-1]
        Q.append(q)
    Q = np.concatenate(Q)
    return P, Q[(Q >= 0).all(1)]


def build(S, h=.006, lo=None, hi=None):
    if lo is None:
        b = np.array([S.bounds(q) for q in S.prims if not q.sub]); lo, hi = b[:, 0].min(0) - .05, b[:, 1].max(0) + .05; lo[0], lo[1] = 0, -.02
    """full mesh as quads (mirrored); vertices on the middle plane are shared"""
    lo, hi = np.array(lo, float), np.array(hi, float)
    lo[0] = -1.5 * h                                           # the middle plane falls in the middle of a cell
    F, _ = grid_field(S, lo, hi, h)
    P, Q = surface_nets(F, lo, h)
    mid = np.abs(P[:, 0]) < .5 * h + 1e-9
    P[mid, 0] = 0
    keep = (P[Q][:, :, 0] >= 0).all(1)
    Q = Q[keep]
    used = np.unique(Q); re = np.full(len(P), -1); re[used] = np.arange(len(used))
    P, Q = P[used], re[Q]
    return P, Q


def mirror(P, Q):
    mid = P[:, 0] < 1e-9
    m = np.where(mid, np.arange(len(P)), 0)
    m[~mid] = len(P) + np.arange((~mid).sum())
    P2 = np.concatenate([P, P[~mid] * [-1, 1, 1]])
    return P2, np.concatenate([Q, m[Q][:, ::-1]])
