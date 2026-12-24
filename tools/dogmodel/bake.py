"""Bake the dogs the game loads: python bake.py [breed ...] -> game/models/dogs/<breed>.dog
One file per breed: a JSON header, then plain arrays. All ages share vertices, triangles and weights."""
import json, os, struct, sys, time
import numpy as np
import coat, lod, master, parts, skin
from shape import params, eye_frame, BREEDS

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'game', 'models', 'dogs')
AGES = ['puppy', 'young', 'adult', 'senior']
MASKS = ['nose', 'gum', 'lip', 'rim', 'pad', 'inner', 'tongue', 'tooth', 'claw', 'light', 'dark', 'sad', 'mask2']
TAGMAP = dict(ribs='chest', back='waist', rump='rump', waist='waist', brisket='brisket', shoulder='shoulder', legF='legF', legH='legH', paw='paw', thigh='thigh', feather='feather', neck='neck', ruff='ruff',
              head='head', brow='head', socket='head', cheek='cheek', muzzle='muzzle', lip='muzzle', nose='nose', nostril='nose', chin='chin', gum='gum')
tg0 = lambda q: q['tag'] in ('ear', 'tail')
TAGS = ['body', 'rump', 'waist', 'chest', 'brisket', 'neck', 'ruff', 'head', 'cheek', 'muzzle', 'shoulder', 'legF', 'paw', 'feather', 'thigh', 'legH', 'chin', 'nose', 'gum']
E2 = lambda a: np.round(np.asarray(a, float), 5).tolist()


def one(breed, age, V, T, A, src):
    """everything about one breed at one age"""
    P0 = params(breed, age)
    X, P, L, S, sk = master.carry(V, T, A, src, P0, steps=14)
    names = [b[0] for b in sk]
    d, g = S.grad(X)
    W, tag, wj = skin.body_weights(S, X, names)
    W = skin.flanks(skin.knees(W, X, names, L), X, names, L)
    for _ in range(3): W = .5 * W + .5 * (A @ W)
    ao = coat.occlusion(S, X, g)
    e = eye_frame(P, L); re = np.linalg.norm(np.abs(X) * [1, 0, 0] + X * [0, 1, 1] - e['c'], axis=1) / e['r']
    ao = 1 - (1 - ao) * (.25 + .75 * coat.sm(1.3, 2.4, re))                      # no smudge of shadow round the eyes: the lids make their own
    # smoothed weights must keep the lips apart: jaw share comes straight from the sculpt
    pc, n = skin.close_jaw(X, g, wj, L)
    hb = [i for i, q in enumerate(names) if q in ('head', 'jaw', 'nose', 'browL', 'browR', 'lipL', 'lipR')]
    head = np.clip(W[:, hb].sum(1), 0, 1); head = coat.sm(.15, .85, head)
    m = coat.skin(S, P, L, X, pc, n, tag, wj)
    for k in ('gum', 'lip'):                                                    # the lip line follows the mouth, not the mesh
        for _ in range(2): m[k] = m[k] + (.5 * (A @ m[k]) - .5 * m[k]) * coat.sm(.2, .6, wj)
    m['gum'] = np.clip(m['gum'] * 1.7 - .7, 0, 1) * coat.sm(.2, .6, wj) + m['gum'] * (1 - coat.sm(.2, .6, wj)); m['lip'] = np.minimum(np.clip(m['lip'] * 1.5 - .45 * coat.sm(.2, .6, wj), 0, 1) * (1 - coat.sm(.2, .6, wj) * (1 - coat.sm(.15, .65, n[:, 1]))), 1 - m['gum'])
    pat = coat.patterns(S, P, L, pc, n, tag, head)
    ln, cb = coat.fur(P, L, pc, n, tag, head, m)
    R = dict(p=[pc], n=[n], W=[W], ao=[ao], ln=[ln], cb=[cb], mask=[pat['mask']], tag=[np.array([TAGS.index(TAGMAP[t]) for t in tag])], M={k: [m.get(k, pat.get(k, np.zeros(len(pc))))] for k in MASKS})
    L['smile'] = smile_line(P, L, T, pc, wj, tag)
    tris = [T]; base = len(pc); ev = []; groups = {'body': [0, len(T)]}
    for q in parts.all_parts(P, L):
        v = q['v']; f = q['q']; t = np.concatenate([f[:, [0, 1, 2]], f[f[:, 2] != f[:, 3]][:, [0, 2, 3]]]); k = len(v)
        n = master.normals(v, t); n[-1] = coat.unit(v[-1] - v[-15:-1].mean(0)) if tg0(q) else n[-1]; w = np.zeros((k, len(names)))
        for b, x in q['w'].items(): w[:, names.index(b)] = x
        if q['tag'] == 'claw': w[:] = W[np.argmin(((pc - v.mean(0)) ** 2).sum(1))]  # a claw moves with the skin it grows from, or it comes off when the paw folds
        mm = {a: np.zeros(k) for a in MASKS}; tg = q['tag']; z = np.zeros(k); pt = dict(mask=z, light=z, dark=z, sad=z, mask2=z); lf, cd = z, np.tile([0., 0, -1], (k, 1)); o = np.ones(k)
        if tg == 'tail':
            pt = coat.patterns(S, P, L, v, n, np.full(k, 'tail'), z, 'tail', q['along'], q['under']); lf, cd = coat.fur(P, L, v, n, None, z, {}, 'tail', q['along'], q['dir'])
            o = .72 + .28 * coat.sm(0, .16, q['along'])
        elif tg == 'ear':
            pt = coat.patterns(S, P, L, v, n, None, z, 'ear'); mm['inner'] = q['inner']; lf, cd = coat.fur(P, L, v, n, None, z, {}, 'ear', q['along'], q['dir']); lf = lf * (1 - .8 * q['inner'])
            o = np.clip(.66 + .34 * coat.sm(0, .3, q['along']) - .25 * q['inner'] * coat.sm(.7, .0, q['along']), 0, 1)
        elif tg[:3] == 'lid': mm['rim'] = q['rim']; lf = np.full(k, .0075) * (1 - q['rim']); cd = np.tile([0., .3, -1], (k, 1)); o = np.full(k, 1.16 if P['ruff'] else 1.04); s = 1 if q['side'] == 'L' else -1; pt = coat.patterns(S, P, L, v, n, np.full(k, 'head'), np.ones(k)); pt['mask'] = pt['mask'] * (tg == 'lidD'); pt['light'] = np.maximum(pt['light'], .35 * (tg == 'lidU')); pt['dark'] = pt['dark'] * 0
        elif tg in mm: mm[tg][:] = 1
        if tg == 'tongue': o = .55 + .45 * coat.sm(.1, .6, q['along'])
        if tg == 'tooth': o = np.full(k, .85)
        for a in ('light', 'dark', 'sad', 'mask2'): mm[a] = pt.get(a, z)
        for a, x in (('p', v), ('n', n), ('W', w), ('ao', o), ('ln', lf), ('cb', cd), ('mask', pt['mask']), ('tag', np.zeros(k, int))): R[a].append(x)
        for a in MASKS: R['M'][a].append(mm[a])
        if tg == 'ear': ev.append(base)
        c0 = sum(map(len, tris)); tris.append(t + base); base += k
        key = tg if tg not in ('lidU', 'lidD') else 'lid'
        if key in groups: groups[key][1] += len(t)
        else: groups[key] = [c0, len(t)]
    R = {k: (np.concatenate(v) if k != 'M' else {a: np.concatenate(x) for a, x in v.items()}) for k, v in R.items()}
    R['T'] = np.concatenate(tris); R['groups'] = groups; R['names'] = names; R['sk'] = sk; R['ear'] = P['ear']; R['ev'] = [ev[0], 2 * ev[1] - ev[0]]; R['layout'] = layout(P, L, S, R, names)
    return R


def smile_line(P, L, T, p, wj, tag):
    """the lower edge of the upper lip, seen from the side: from the corner of the mouth (zc, yc) forward to zf, y = yc + a t + b t^2"""
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); e = p[e[(wj[e[:, 0]] - .5) * (wj[e[:, 1]] - .5) < 0]].mean(1)
    e = e[np.abs(e[:, 0]) > .35 * P['mW0'] * P['HL']]; zc, yc = e[np.argsort(-e[:, 2])[:6]][:, [2, 1]].mean(0)
    u = (wj < .3) & (tag == 'lip') & (np.abs(p[:, 0]) > .3 * P['mW1'] * P['HL']); zf = p[u, 2].max() - .03 * P['HL']
    b = np.linspace(zc, zf, 8); t = [0.]; y = [0.]
    for z0, z1 in zip(b[1:-1], b[2:]):
        k = u & (p[:, 2] >= z0) & (p[:, 2] < z1)
        if k.any(): t.append(((z0 + z1) / 2 - zc) / (zf - zc)); y.append(np.sort(p[k, 1])[:3].mean() - yc)
    t, y = np.array(t), np.array(y); q = np.linalg.lstsq(np.stack([t, t * t], 1), y, rcond=None)[0]
    return [zc, yc, zf, *q]


def layout(P, L, S, R, names):
    """named measures the rig, the poses, the accessories and the collision use (withers units)"""
    hp, HL = L['hp'], P['HL']; e = eye_frame(P, L); z = lambda t: L['zs'] + (P['mL'] - .035) * t
    ray = lambda o, d, far: _exit(S, np.array(o, float), np.array(d, float) / np.linalg.norm(d), far)
    f, h = L['front'], L['hind']; j = lambda J, ks: {a: E2(J[b]) for a, b in ks}
    nD = coat.unit(L['N1'] - L['N0']); c = L['N0'] + (L['N1'] - L['N0']) * .42; fr = np.cross([1., 0, 0], nD); fr *= np.sign(fr[2])
    rs = [np.linalg.norm(ray(c, np.cos(a) * np.array([1., 0, 0]) + np.sin(a) * fr, .5) - c) for a in np.linspace(0, 2 * np.pi, 12, endpoint=False)]
    T = L['tongue']; cw = P['chestW'] + P['bodyFur']
    return dict(H=P['H'], yc=E2(L['cy']), cRy=E2(L['cry'] + P['bodyFur']), cRx=E2(cw), cRz=.17, zC=E2(L['zF'] - .10), zR=E2(L['zH']), yR=E2(L['yR']), rRy=E2(P['rumpD'] + P['bodyFur']), rRx=E2(P['rumpW'] + P['bodyFur']), rRz=.165,
                front=j(f, [('Sc', 'Sc'), ('S', 'S'), ('E', 'E'), ('W', 'W'), ('Pc', 'Pc')]), hind=j(h, [('H', 'H'), ('K', 'K'), ('Hk', 'Hk'), ('A', 'A'), ('Pc', 'Pc')]),
                N0=E2(L['N0']), N1=E2(L['N1']), nDir=E2(nD), Hc=E2(hp(0, 0, -.03)), hR=E2(P['skW'] * HL), Mb=E2(hp(0, P['mTop'] - P['mD'], z(0))), Mt=E2(hp(0, P['mTop'] - .03 - P['mD'], z(.9))), sR=E2((P['mW0'] + P['mW1']) / 2 * HL),
                J=E2(L['J']), chin=E2(L['chin']), chinR=E2([P['mW1'] * .6 * HL, .05 * HL, .05 * HL]), noseTip=E2(L['nose'] + [0, 0, .035 * HL]), headTop=E2(ray(hp(0, 0, -.03), [0, 1, 0], .6)), chestFront=E2(ray([0, L['cy'], L['zF']], [0, 0, 1], .6)),
                collar=dict(c=E2(c), axis=E2(nD), front=E2(fr), r=E2(max(rs)), ravg=E2(np.mean(rs))), Tb=E2(L['Tb']), tailDir=E2(L['tailDir']), tLen=P['tailL'], tailRad=E2(L['tailRad']),
                tongue=dict(tl=E2(T['len']), tw=E2(T['w']), tt=E2(T['t'])), ears=E2(L['earPts']), eye=dict(c=E2(e['c']), r=E2(e['r']), M=E2(e['M']), open=P['eyeOpen']), head=E2([HL, L['C'][1], L['C'][2]]), eyeP=E2([P['eyeX'], P['eyeY'], P['browY']]), phil=E2([.0075 * HL, hp(0, P['mTop'] - .030 - P['mD'] * 1.72, 0)[1], L['nose'][1] - .012 * HL, hp(0, 0, z(.85) + .050)[2]]), smile=E2(L['smile']), nose=E2([L['nose'][1], L['nose'][2] - .034 * HL, HL * P['noseS']]), legR=E2(.048 * P['legF']), paw=E2(L['pw']), rest={b[0]: E2(b[2]) for b in R['sk']})


def _exit(S, o, d, far):
    t = np.linspace(0, far, 400); v = S.eval(o + np.outer(t, d)); i = np.flatnonzero(v < 0)
    return o + d * t[i[-1] if len(i) else 0]


CURL = dict(pug=6., shiba=4.2, husky=2.5, mutt=1.5, collie=1.5)      # how far each tail is curled in the game (TAIL in sculpt.js), radians


def curled(V, R, curl):
    """the same dog with its tail curled up, so the lighter meshes keep enough rings to bend it smoothly"""
    y = R['layout']; T, b = np.array(y['tailDir'], float), np.array(y['Tb'], float); T /= np.linalg.norm(T); u = np.cross(T, [1., 0, 0]); u *= np.sign(u[1])
    k = (np.arange(len(V)) >= R['bv']) & (R['W'][:, [i for i, x in enumerate(R['names']) if x.startswith('tail')]].sum(1) > .01); p = V[k] - b; a = np.maximum(p @ T, 0); th = curl * a / y['tLen']; r = y['tLen'] / curl; low = np.minimum(p @ T, 0); h = p @ u
    out = V.copy(); out[k] = b + p[:, :1] * [1., 0, 0] + np.outer(r * np.sin(th) + low - h * np.sin(th), T) + np.outer(r * (1 - np.cos(th)) + h * np.cos(th), u)
    return out


def pack(breed, G):
    R0 = G[2]; nV = len(R0['p']); names = R0['names']
    W = sum(g['W'] for g in G) / len(G)
    o = np.argsort(-W, axis=1)[:, :4]; w = np.take_along_axis(W, o, 1); w[w < .02] = 0; w /= w.sum(1, keepdims=True)
    wi = np.round(w * 255).astype(int); wi[:, 0] += 255 - wi.sum(1); o = np.where(wi > 0, o, 0)
    A2, A0 = G[2]['p'], G[0]['p']; face = np.maximum.reduce([R0['M'][k] for k in ('nose', 'gum', 'lip', 'rim', 'tongue')])
    pt = R0['mask'] * (1 + 2 * np.isin(R0['tag'], [TAGS.index(t) for t in ('head', 'cheek', 'muzzle')])); spots = 3 * np.clip(1 - 2.2 * abs(R0['mask'] - .5), 0, 1) * (pt > R0['mask'])
    L1, L2 = lod.simplify([A2, A0, curled(A2, R0, CURL.get(breed, .8))], R0['T'], [5200, 2300], np.maximum(face, spots), pt)
    arrays = [('index', R0['T'].astype('<u2')), ('index1', L1.astype('<u2')), ('index2', L2.astype('<u2')), ('skinIndex', o.astype('u1')), ('skinWeight', wi.astype('u1')), ('tag', R0['tag'].astype('u1'))]
    lo = min(g['p'].min() for g in G); hi = max(g['p'].max() for g in G); mid, half = (lo + hi) / 2, (hi - lo) / 2
    u8 = lambda a: np.round(np.clip(a, 0, 1) * 255).astype('u1'); i8 = lambda a: np.round(np.clip(a, -1, 1) * 127).astype('i1')
    furMax = max(g['ln'].max() for g in G)
    for a, g in zip(AGES, G):
        arrays += [('pos_' + a, np.round((g['p'] - mid) / half * 32767).astype('<i2')), ('nrm_' + a, i8(g['n'])), ('fur_' + a, np.concatenate([i8(g['cb']), i8(g['ln'][:, None] / furMax)], 1)), ('ao_' + a, u8(g['ao']))]
    for k in ['mask'] + MASKS: arrays.append(('m_' + k, u8((R0['mask'] if k == 'mask' else R0['M'][k]))))
    head = dict(v=1, breed=breed, ear=G[2]['ear'], ages=AGES, verts=nV, mid=mid, half=half, furMax=furMax, tags=TAGS, earVerts=R0['ev'], bodyVerts=G[2]['bv'], groups=R0['groups'], bones=[[b[0], b[1]] for b in R0['sk']], layout={a: g['layout'] for a, g in zip(AGES, G)}, arrays={})
    blob = b''
    for k, a in arrays:
        blob += b'\0' * (-len(blob) % 4); head['arrays'][k] = [len(blob), a.size, a.dtype.str.strip('<|')]; blob += a.tobytes()
    h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    os.makedirs(OUT, exist_ok=True); f = os.path.join(OUT, breed + '.dog')
    open(f, 'wb').write(b'DOG1' + struct.pack('<I', len(h)) + h + blob)
    return f, os.path.getsize(f), nV, len(R0['T'])


def job(a):
    V, T, tw = master.get(); A = master.neighbours(T, len(V)); r = one(a[0], a[1], V, T, A, params('neutral')); r['bv'] = len(V); return r


if __name__ == '__main__':
    from multiprocessing import Pool
    t = time.time(); br = [a for a in sys.argv[1:] if a[0] != '-'] or [b for b in BREEDS if b != 'neutral']; master.get(check=True)
    with Pool(4) as pool: res = pool.map(job, [(b, a) for b in br for a in AGES], 1)
    for i, b in enumerate(br): print(*pack(b, res[i * 4:i * 4 + 4]), round(time.time() - t, 1), res[i * 4 + 2]['groups'])
