"""One master mesh for every breed and age: built once from the neutral dog, then carried to each shape in small steps
(moved with the skeleton, dropped back onto the new sculpt), so all dogs share the same vertices and can blend."""
import os, sys, time
import numpy as np, bpy
from shape import params, landmarks, sculpt, BASE
import mesher, parts, skin

CACHE = '/tmp/work/master.npz'


def make(target=8600):
    P = params('neutral'); L = landmarks(P); S, L = sculpt(P, L); parts.prepare(P, L)
    V, Q = mesher.build(S, .0058)
    # detail map: the face, then the feet, keep the most triangles
    C, HL = L['C'], P['HL']
    q = (V - C) / HL
    face = np.clip((q[:, 2] + .02) / .15, 0, 1) * (np.linalg.norm(q * [1, 1, .6], axis=1) < .75)
    mouth = np.exp(-(((q - [.06, -.22, .42]) / [.16, .16, .28]) ** 2).sum(1)) * (q[:, 2] > .1)
    e = np.linalg.norm(q - [P['eyeX'], P['eyeY'], P['eyeZ']], axis=1)
    feet = np.clip((.13 - V[:, 1]) / .04, 0, 1)
    keep = np.clip(.10 + .45 * face + .40 * mouth + .45 * np.exp(-(e / .10) ** 2) + .33 * feet, .02, 1)
    me = bpy.data.meshes.new('m'); me.from_pydata(V.tolist(), [], Q.tolist()); me.update()
    ob = bpy.data.objects.new('m', me); bpy.context.scene.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob
    g = ob.vertex_groups.new(name='k')
    for i, w in enumerate(keep): g.add([i], float(w), 'REPLACE')
    d = ob.modifiers.new('d', 'DECIMATE'); d.vertex_group = 'k'; d.invert_vertex_group = True; d.vertex_group_factor = 1.0
    n0 = len(Q) * 2; d.ratio = target / 2 / n0; d.use_collapse_triangulate = True
    o2 = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); m2 = o2.to_mesh(); m2.calc_loop_triangles()
    V2 = np.array([v.co[:] for v in m2.vertices]); T = np.array([t.vertices[:] for t in m2.loop_triangles])
    mid = V2[:, 0] < .0022; V2[mid, 0] = 0
    ok = ~(V2[T][:, :, 0] == 0).all(1); T = T[ok]
    u = np.unique(T); r = np.full(len(V2), -1); r[u] = np.arange(len(u)); V2, T = V2[u], r[T]
    m = V2[:, 0] == 0; mi = np.arange(len(V2)); mi[~m] = len(V2) + np.arange((~m).sum())
    V3 = np.concatenate([V2, V2[~m] * [-1, 1, 1]]); T3 = np.concatenate([T, mi[T][:, ::-1]])
    twin = np.concatenate([mi, np.flatnonzero(~m)])            # the mirrored partner of each vertex
    for _ in range(3):
        dd, gg = S.grad(V3); V3 = V3 - np.clip(dd, -.01, .01)[:, None] * gg
    V3[V3[:, 0] == 0, 0] = 0
    return V3, T3, twin


def neighbours(T, n):
    from scipy.sparse import coo_matrix
    i = np.concatenate([T[:, 0], T[:, 1], T[:, 2], T[:, 1], T[:, 2], T[:, 0]]); j = np.concatenate([T[:, 1], T[:, 2], T[:, 0], T[:, 0], T[:, 1], T[:, 2]])
    A = coo_matrix((np.ones(len(i)), (i, j)), (n, n)).tocsr(); A.data[:] = 1
    from scipy.sparse import diags
    return diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A


def normals(V, T):
    n = np.zeros_like(V); f = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    for k in range(3): np.add.at(n, T[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def head_marks(P, L):
    """matching points on every head, jaw open: used to stretch one face onto another"""
    hp, op = L['hp'], L['op']; z = lambda t: L['zs'] + (P['mL'] - .035) * t
    w0, w1, d, sw, sh, y0, y1 = P['mW0'], P['mW1'], P['mD'], P['skW'], P['skH'], P['mTop'], P['mTop'] - .03
    s = P['smile']; n = P['noseS']; ex, ey, ez, er = P['eyeX'], P['eyeY'], P['eyeZ'], P['eyeR']
    mid = [hp(0, sh, -.05), hp(0, sh * .85, .10), hp(0, .02, .20), hp(0, y0, z(.05)), hp(0, y1 + .0, z(.5)), hp(0, y1, z(.88)), L['nose'], L['nose'] + np.array([0, .046, .0]) * n * P['HL'], L['nose'] + np.array([0, -.066, 0]) * n * P['HL'],
           L['nose'] + np.array([0, 0, .04]) * n * P['HL'], hp(0, y1 - d * 1.75, z(.95)), hp(0, y0 - d * 1.0, z(0)), hp(0, y1 - d * 1.45, z(.5)), hp(0, 0, -.32), hp(0, -sh * .9, -.05), op(hp(0, y1 - d * 1.84 - .05, z(.72 * P['jawL']))), op(hp(0, y1 - d * 1.70, z(.74 * P['jawL']))), op(hp(0, y0 - d * 2.3, z(.2))), op(hp(0, y0 - d * 1.75 + s, z(.1)))]
    side = [hp(sw, 0, -.05), hp(sw * .8, sh * .7, .02), hp(sw * .85, -.12, .05), hp(ex, ey, ez + er), hp(ex, ey + er * 1.2, ez), hp(ex, ey - er * 1.2, ez), hp(ex + er * 1.2, ey, ez - er * .4), hp(ex - er * 1.2, ey, ez + er * .5), hp(w0, y0 - d, z(.1)), hp(w0 * .9, y0 + s - d * 1.85, L['zcorner'] and (L['zcorner'] - L['C'][2]) / P['HL']),
            hp((w0 + w1) / 2, y1 - d, z(.5)), hp((w0 + w1) / 2 * .9, y1 - d * 1.75, z(.5)), hp(w1, y1 - d, z(.85)), hp(w1 * .75, y1 - d * 1.75, z(.85)), L['nose'] + np.array([.064, 0, 0]) * n * P['HL'], op(hp(w1 * .6 * P['jawW'], y1 - d * 1.8, z(.6 * P['jawL']))), op(hp(w0 * .7, y0 - d * 1.8 + s, z(.2)))]
    side = np.array(side); return np.concatenate([np.array(mid), side, side * [-1, 1, 1]])


def warp(a, b, x):
    """smooth displacement that takes points a to b (thin-plate style)"""
    r = np.linalg.norm(a[:, None] - a[None], axis=2); n = len(a); F = np.concatenate([np.ones((n, 1)), a], 1)
    K = np.block([[r + 1e-3 * np.eye(n), F], [F.T, np.zeros((4, 4))]]); c = np.linalg.solve(K, np.concatenate([b - a, np.zeros((4, 3))]))
    return np.linalg.norm(x[:, None] - a[None], axis=2) @ c[:n] + np.concatenate([np.ones((len(x), 1)), x], 1) @ c[n:]


def carry(V, T, A, src, dst, steps=10):
    """V on sculpt(src) -> the same vertices on sculpt(dst)"""
    keys = [k for k in BASE if isinstance(BASE[k], (int, float))]
    def at(t):
        P = dict(dst)
        for k in keys: P[k] = src[k] * (1 - t) + dst[k] * t
        L = landmarks(P); S, L = sculpt(P, L); parts.prepare(P, L)
        sk = skin.skeleton(P, L); return P, L, S, sk
    P0, L0, S0, k0 = at(0)
    names = [b[0] for b in k0]
    child = {'pelvis': 'spine1', 'spine1': 'spine2', 'spine2': 'spine3', 'neck1': 'neck2', 'neck2': 'head', 'belly': 'spine2', 'ribs': 'spine3'}
    for s in 'LR':
        child.update({'scap' + s: 'arm' + s, 'arm' + s: 'fore' + s, 'fore' + s: 'carp' + s, 'carp' + s: 'paw' + s, 'thigh' + s: 'shin' + s, 'shin' + s: 'meta' + s, 'meta' + s: 'pawH' + s, 'paw' + s: 'toe' + s, 'pawH' + s: 'toeH' + s})
    W, _, _ = skin.body_weights(S0, V, names)
    for i in range(1, steps + 1):
        P1, L1, S1, k1 = at(i / steps)
        b0, b1 = np.array([b[2] for b in k0]), np.array([b[2] for b in k1])
        D = np.zeros_like(V); hw = [j for j, n in enumerate(names) if n in ('head', 'jaw', 'nose') or n[:3] in ('lip', 'bro', 'eye')]
        face = W[:, hw].any(1); HD = np.zeros_like(V); HD[face] = warp(head_marks(P0, L0), head_marks(P1, L1), V[face])
        for j, n in enumerate(names):
            w = W[:, j]
            if not w.any(): continue
            d = np.tile(b1[j] - b0[j], (len(V), 1))
            if n in child:
                c = names.index(child[n]); ax = b0[c] - b0[j]; t = np.clip((V - b0[j]) @ ax / (ax @ ax), 0, 1)[:, None]
                d = d * (1 - t) + (b1[c] - b0[c]) * t
            elif j in hw: d = HD
            D += w[:, None] * d
        V = V + D
        P0, L0, S0, k0 = P1, L1, S1, k1
        for r in range(2):
            dd, g = S0.grad(V)
            mv = -np.clip(dd, -.03, .03)[:, None] * g
            for _ in range(2 if r == 0 else 0): mv = .5 * mv + .5 * (A @ mv)
            V = V + mv
    # tidy: slide along the surface where triangles got squeezed or stretched, then settle exactly on the sculpt
    for _ in range(6):
        n = normals(V, T); d = (A @ V) - V; d -= (d * n).sum(1, keepdims=True) * n
        V = V + .22 * d
        dd, g = S0.grad(V); V = V - np.clip(dd, -.01, .01)[:, None] * g
    return V, P0, L0, S0, k0


def get(check=False):
    """the cached master mesh; `check`: does it still lie on the neutral dog? (shape.py changes without the cache noticing)"""
    src = max(os.path.getmtime(os.path.join(os.path.dirname(os.path.abspath(__file__)), f)) for f in ('master.py', 'mesher.py', 'sdf.py'))
    if os.path.exists(CACHE) and os.path.getmtime(CACHE) > src and '--fresh' not in sys.argv:
        z = np.load(CACHE)
        if not check or np.abs(sculpt(params('neutral'))[0].eval(z['V'])).max() < .004: return z['V'], z['T'], z['twin']
    r = make(); np.savez(CACHE, V=r[0], T=r[1], twin=r[2]); return r


if __name__ == '__main__':
    t = time.time(); V, T, tw = get(); print('master', len(V), len(T), round(time.time() - t, 1))
