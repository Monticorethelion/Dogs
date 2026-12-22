"""Lighter triangle lists that reuse the same vertices: edges are folded onto one of their ends, cheapest first."""
import heapq
import numpy as np


def simplify(shapes, T, targets, keep=None, paint=None):
    """shapes: list of (n,3) positions that must all stay close; targets: descending triangle counts -> list of index arrays.
    keep: 0..1, detail worth holding on to; paint: a field (coat markings) whose edges should stay where they are"""
    n = len(shapes[0]); T = [tuple(t) for t in T.tolist()]; keep = np.zeros(n) if keep is None else keep
    Q = np.zeros((len(shapes), n, 4, 4)); TA = np.array(T)
    for s, V in enumerate(shapes):
        a, b, c = V[TA[:, 0]], V[TA[:, 1]], V[TA[:, 2]]; N = np.cross(b - a, c - a); ar = np.linalg.norm(N, axis=1); N = N / np.maximum(ar, 1e-15)[:, None]
        p = np.concatenate([N, -(N * a).sum(1, keepdims=True)], 1); K = p[:, :, None] * p[:, None] * ar[:, None, None]
        for k in range(3): np.add.at(Q[s], TA[:, k], K)
    H = [np.concatenate([V, np.ones((n, 1))], 1) for V in shapes]
    tri = dict(enumerate(T)); vt = [set() for _ in range(n)]
    for i, t in tri.items():
        for v in t: vt[v].add(i)
    edge = {}
    for t in T:
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])): edge[(min(a, b), max(a, b))] = edge.get((min(a, b), max(a, b)), 0) + 1
    border = np.zeros(n, bool)
    for (a, b), c in edge.items():
        if c == 1: border[a] = border[b] = True

    def cost(a, b):                                          # a folds onto b
        e = 0.
        for s in range(len(shapes)):
            h = H[s][b]; e += h @ (Q[s][a] + Q[s][b]) @ h + 2e-7 * ((shapes[s][a] - shapes[s][b]) ** 2).sum()
        return e * (1 + 40 * keep[a]) + 1e-9 * keep[a] + (2e-7 * (paint[a] - paint[b]) ** 2 if paint is not None else 0.)
    heap = []; ver = [0] * n; alive = np.ones(n, bool)

    def push(a):
        if border[a]: return
        nb = {v for i in vt[a] for v in tri[i]} - {a}
        if nb:
            c, b = min((cost(a, b), b) for b in nb); heapq.heappush(heap, (c, a, b, ver[a]))
    for v in range(n): push(v)
    out = []
    for target in targets:
        while len(tri) > target and heap:
            c, a, b, k = heapq.heappop(heap)
            if not alive[a] or k != ver[a]: continue
            shared = [i for i in vt[a] if b in tri[i]]; na = {v for i in vt[a] for v in tri[i]}; nb = {v for i in vt[b] for v in tri[i]}
            bad = not alive[b] or len(shared) != 2 or len((na & nb) - {a, b}) != 2
            if not bad:
                for i in vt[a]:
                    if i in shared: continue
                    t = tri[i]; u = tuple(b if v == a else v for v in t)
                    for V in shapes:
                        n0 = np.cross(V[t[1]] - V[t[0]], V[t[2]] - V[t[0]]); n1 = np.cross(V[u[1]] - V[u[0]], V[u[2]] - V[u[0]])
                        if n0 @ n1 < .25 * np.sqrt((n0 @ n0) * (n1 @ n1)): bad = True; break
                    if bad: break
            if bad: ver[a] += 1; continue                    # (it gets another chance when a neighbour changes)
            for i in list(vt[a]):
                t = tri[i]
                if i in shared:
                    for v in t: vt[v].discard(i)
                    del tri[i]
                else:
                    tri[i] = tuple(b if v == a else v for v in t); vt[a].discard(i); vt[b].add(i)
            alive[a] = False
            for s in range(len(shapes)): Q[s][b] += Q[s][a]
            for v in {v for i in vt[b] for v in tri[i]}: ver[v] += 1; push(v)
        out.append(np.array(list(tri.values())))
    return out
