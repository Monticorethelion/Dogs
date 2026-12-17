#!/usr/bin/env python3
# Tabulate tools/camprobe.mjs recordings: python3 tools/camprobe_sum.py /tmp/camprobe/*.json
# Per run (15 fps, every frame):
#  yawP95/yawMax  frame-to-frame yaw change (deg)              pitMax  largest pitch step (deg)
#  wob            aim wobble: RMS of the 2nd difference of yaw+pitch (deg/frame^2) while nothing is framed (steady)
#  dives          a dive: distance under 70% of its median over the last 2 s, or pitch over 50 deg (counted per episode)
#  zig            dog zigzag on screen: RMS (px) of the dog's screen x minus its 1 s running mean, while steady
#  zz             zigzag episodes: the dog's screen x swinging >25 px out and >25 px back within 1 s (steady)
#  swing          view swung >25 deg in 1.5 s (and >25 deg more than the route turned) with no moment on (counted per episode)
#  resc           frames the rescue (dog leaving the frame) or a pull-in / clamp guard fired
#  out            frames the dog's chest was off the clear part of the screen
import json, sys, math, statistics as st

def episodes(flags, gap=8):
    n, last = 0, -99
    for i, f in enumerate(flags):
        if f:
            if i - last > gap: n += 1
            last = i
    return n

def summ(fn):
    D = json.load(open(fn)); R = D['rows']; H = D['info'].get('H', 960)
    if len(R) < 30: return None
    dy = [abs(r['dy']) for r in R[1:]]; dp = [abs(r['dp']) for r in R[1:]]
    s = sorted(dy)
    steady = [r['act'] == '' for r in R]  # (calm walking: no moment on; the old camera has no steady flag)
    w2 = [(R[i]['dy'] - R[i-1]['dy']) ** 2 + (R[i]['dp'] - R[i-1]['dp']) ** 2 for i in range(2, len(R)) if steady[i] and steady[i-1] and steady[i-2]]
    wob = math.sqrt(sum(w2) / len(w2)) if w2 else float('nan')
    dive = []
    for i, r in enumerate(R):
        win = [q['dist'] for q in R[max(0, i - 30):i]] or [r['dist']]
        dive.append(r['dist'] < 0.7 * st.median(win) or r['pitch'] > 50)
    zz = []
    for i in range(15, len(R)):
        if not all(steady[i-15:i+1]): continue
        m = sum(q['x'] for q in R[i-15:i+1]) / 16; zz.append((R[i]['x'] - m) ** 2)
    zig = math.sqrt(sum(zz) / len(zz)) if zz else float('nan')
    # zigzag: the dog's screen x going >25 px one way then >25 px back within 1 s (steady only), per episode
    zzf = [False] * len(R)
    for i in range(15, len(R)):
        if not all(steady[i-15:i+1]): continue
        xs = [q['x'] for q in R[i-15:i+1]]; k = xs.index(max(xs)); j = xs.index(min(xs))
        a, b = min(k, j), max(k, j)
        if max(xs) - min(xs) > 25 and ((xs[a] - xs[0]) * (xs[a] - xs[-1]) > 0) and abs(xs[a] - xs[0]) > 25 and abs(xs[a] - xs[-1]) > 25: zzf[i] = True
    zzn = episodes(zzf, 15)
    sw = []
    for i in range(len(R)):
        if i < 23: sw.append(False); continue
        a = (R[i]['yaw'] - R[i-23]['yaw'] + 180) % 360 - 180
        rh = (R[i].get('rh', 0) - R[i-23].get('rh', 0) + 180) % 360 - 180
        sw.append(abs(a) > 25 and abs(a - rh) > 25 and all(q['act'] == '' for q in R[i-23:i+1]))
    resc = sum(1 for r in R if r['g'])
    out = sum(1 for r in R if r['beh'] or not (0.05 * 540 < r['x'] < 0.95 * 540 and 150 < r['y'] < H - 200))
    return dict(frames=len(R), yawP95=s[int(len(s) * .95)], yawMax=max(dy), pitMax=max(dp), wob=wob, dives=episodes(dive), zig=zig,
                swing=episodes(sw, 20), zz=zzn, resc=resc, out=out, steady=sum(r['st'] for r in R) / len(R), maxPitch=max(r['pitch'] for r in R),
                minDist=min(r['dist'] for r in R), errs=len(D.get('errs') or []))

cols = ['frames', 'steady', 'yawP95', 'yawMax', 'pitMax', 'wob', 'dives', 'maxPitch', 'minDist', 'zig', 'zz', 'swing', 'resc', 'out', 'errs']
print('%-34s' % 'run' + ''.join('%9s' % c for c in cols))
for fn in sys.argv[1:]:
    m = summ(fn)
    if not m: continue
    print('%-34s' % fn.split('/')[-1][:-5] + ''.join(('%9.2f' % m[c]) if isinstance(m[c], float) else '%9d' % m[c] for c in cols))
