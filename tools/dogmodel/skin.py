"""Skeleton (joint list) and skin weights."""
import numpy as np
from shape import JAW_OPEN, eye_frame

NT = 8


def skeleton(P, L):
    """ordered [(name, parent, position)], parents first; withers-height units, mouth closed"""
    out = []
    add = lambda n, p, q: out.append((n, p, np.array(q, float)))
    yR, zH, zF, cy, zc = L['yR'], L['zH'], L['zF'], L['cy'], L['zc']
    top = lambda t: np.array([0, (yR + .03) * (1 - t) + (cy + .09) * t, (zH + .05) * (1 - t) + (zF - .06) * t])
    add('root', None, [0, 0, 0]); add('pelvis', 'root', [0, yR + .02, zH + .05])
    add('spine1', 'pelvis', top(.33)); add('belly', 'spine1', top(.33)); add('spine2', 'spine1', top(.66)); add('ribs', 'spine2', [0, cy, zc]); add('spine3', 'spine2', top(1))
    add('neck1', 'spine3', L['N0'] + [0, -.02, -.03]); add('neck2', 'neck1', L['Nm']); add('head', 'neck2', L['N1']); add('jaw', 'head', L['J']); add('nose', 'head', L['nose'])
    hp = L['hp']
    e = eye_frame(P, L)
    for s, n in ((1, 'L'), (-1, 'R')):
        m = np.array([s, 1, 1])
        add('lip' + n, 'head', hp(P['mW0'] * .7 * s, P['mTop'] - P['mD'] * 1.6, L['zs'] + .10 * P['mL']))
        for q in ('eye', 'lidU', 'lidM', 'lidD'): add(q + n, 'head', e['c'] * m)
        add('brow' + n, 'head', hp(P['eyeX'] * .75 * s, P['eyeY'] + .085, .14))
        f, h = L['front'], L['hind']
        add('scap' + n, 'spine3', f['Sc'] * m); add('arm' + n, 'scap' + n, f['S'] * m); add('fore' + n, 'arm' + n, f['E'] * m); add('carp' + n, 'fore' + n, f['Cp'] * m); add('paw' + n, 'carp' + n, f['W'] * m); add('toe' + n, 'paw' + n, f['Pc'] * m)
        add('hip' + n, 'pelvis', h['H'] * m)                                    # the muscle over the hip: goes along when the leg folds
        add('flank' + n, 'spine1', flank(L) * m)                                # the skin in front of the thigh: fills the haunch out when the leg folds against it
        add('thigh' + n, 'pelvis', h['H'] * m); add('shin' + n, 'thigh' + n, h['K'] * m); add('knee' + n, 'thigh' + n, h['K'] * m); add('meta' + n, 'shin' + n, h['Hk'] * m); add('pawH' + n, 'meta' + n, h['A'] * m); add('toeH' + n, 'pawH' + n, h['Pc'] * m)
        b = L['earBase'] * m
        add('ear' + n + '0', 'head', b); add('ear' + n + '1', 'ear' + n + '0', L['earMid'] * m)
    for i in range(NT):
        add('tail%d' % i, 'tail%d' % (i - 1) if i else 'pelvis', L['Tb'] + L['tailDir'] * P['tailL'] * i / NT)
    T = L['tongue']
    add('tongue0', 'jaw', T['p0']); add('tongue1', 'tongue0', T['p1']); add('tongue2', 'tongue1', T['p2'])
    return out


def flank(L):
    H, K = L['hind']['H'], L['hind']['K']
    return H + [0, FLANK[0] * np.linalg.norm(H - K), FLANK[1] * np.linalg.norm(H - K)]


FLANK = (-.05, .55, .75)


def flanks(W, p, names, L):
    """the skin of the flank just in front of each thigh follows a bone of its own (it moves out beside the folded knee)"""
    r = FLANK[2] * np.linalg.norm(L['hind']['H'] - L['hind']['K'])
    for s, n in ((1, 'L'), (-1, 'R')):
        c, k = flank(L), names.index('flank' + n)
        u = np.clip(1 - np.hypot(p[:, 1] - c[1], p[:, 2] - c[2]) / r, 0, 1) * np.clip(s * p[:, 0] / .06, 0, 1); u = u * u * (3 - 2 * u)
        for b in ('belly', 'spine1', 'pelvis'):
            i = names.index(b); W[:, k] += u * W[:, i]; W[:, i] *= 1 - u
    return W


def body_weights(S, p, names):
    """softly blended weights of the sculpt's primitives at points p -> (n, bones); plus tag index per point"""
    idx = {n: i for i, n in enumerate(names)}
    W = np.zeros((len(p), len(names)))
    main, jaw = S.eval2(p)
    k = S.jaw_k(p)
    wj = np.clip(.5 + .5 * (main - jaw) / k, 0, 1)
    tags = np.empty(len(p), object); best = np.full(len(p), 1e9)
    for g, share in (('main', 1 - wj), ('jaw', wj)):
        pr = [q for q in S.prims if q.group == g]
        solid = [q for q in pr if not q.sub]
        D = []; T = []
        for q in solid:
            d, t = q.dist(p); D.append(d); T.append(t)
        D = np.array(D); dm = D.min(0)
        G = np.zeros_like(W)
        for q, d, t in zip(solid, D, T):
            w = np.exp(-np.maximum(d - dm, 0) / (q.k * .45 + .004)); w[w < .02] = 0
            if len(q.bones) == 1: G[:, idx[q.bones[0]]] += w
            elif q.kind == 'tube':
                for i, b in enumerate(q.bones): G[:, idx[b]] += w * np.interp(t, q.knots, np.eye(len(q.bones))[i])
            else:
                u = np.clip((t - q.t[0]) / (q.t[1] - q.t[0]), 0, 1); u = u * u * (3 - 2 * u)
                G[:, idx[q.bones[0]]] += w * (1 - u); G[:, idx[q.bones[1]]] += w * u
        W += share[:, None] * G / np.maximum(G.sum(1, keepdims=True), 1e-9)
        for q, d in list(zip(solid, D)) + [(q, np.abs(q.dist(p)[0]) - .0008) for q in pr if q.sub]:
            m = (d < best) & (share > .5); tags[m] = q.tag; best[m] = d[m]
    return W, tags, wj


KNEE = .200


def knees(W, p, names, L):
    """the skin round each knee follows a bone of its own, which turns half way when the leg folds: a round knee, not a pinched one"""
    for s, n in ((1, 'L'), (-1, 'R')):
        t, c, k = (names.index(b + n) for b in ('thigh', 'shin', 'knee')); K = L['hind']['K']
        u = np.clip(1 - np.hypot(p[:, 1] - K[1], p[:, 2] - K[2]) / KNEE, 0, 1); u = np.clip(u * 1.6, 0, 1); u = u * u * (3 - 2 * u)
        W[:, k] = u * (W[:, t] + W[:, c]); W[:, t] *= 1 - u; W[:, c] *= 1 - u
    return W


def close_jaw(p, n, wj, L):
    """turn the jaw shut again: each point by its own share of the opening angle"""
    a = -JAW_OPEN * wj
    c, s = np.cos(a), np.sin(a)
    q = p - L['J']
    r = np.stack([q[:, 0], q[:, 1] * c - q[:, 2] * s, q[:, 1] * s + q[:, 2] * c], 1) + L['J']
    m = np.stack([n[:, 0], n[:, 1] * c - n[:, 2] * s, n[:, 1] * s + n[:, 2] * c], 1)
    return r, m
