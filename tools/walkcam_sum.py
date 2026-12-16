import json,sys,os
# usage: sum.py label:dir1,dir2,... (each dir has <tag>.json)  -> one row per label
def load(paths):
    S={}
    for p in paths:
        if p.endswith('.log'): # the per-sample lines a run prints: "<moment> t<sec> {json}"
            for ln in open(p):
                parts=ln.split(' ',2) if ln[:1].isalpha() else None
                if not parts or '{' not in ln: continue
                k=ln.split()[0]; j=ln[ln.index('{'):]
                try: S.setdefault(k,[]).append(json.loads(j))
                except Exception: pass
            continue
        for k,v in json.load(open(p)).items(): S.setdefault(k,[]).extend(v)
    return S
rows=[]
for arg in sys.argv[1:]:
    lab,ps=arg.split('=',1); S=load(ps.split(','))
    tot=dict(n=0,tn=0,tok=0,dog=0,big=0,ghost=0,j10=0,hit=0)
    per={}
    for ty,ss in S.items():
        p=per.setdefault(ty,[0,0,0,0])
        for r in ss:
            tot['n']+=1; p[0]+=1
            b=r.get('dogBox'); dok=b and r['dogVis']>=0.6 and b[0]>=0 and b[2]<=540 and b[1]>=200 and b[3]<=1200-222
            if dok: tot['dog']+=1; p[1]+=1
            if 'tgtIn' in r:
                tot['tn']+=1; ok=r['tgtIn'] and r.get('tgtVis',1)>=0.5
                if ok: tot['tok']+=1; p[2]+=1
                p[3]+=1
            if r['ownerScr']>=0.12 and r['fade']>0.5: tot['big']+=1
            if r['ownerScr']>=0.12 and r['fade']<=0.5 and r['fade']>0.05: tot['ghost']+=1
            if r['jerk']['degPerFrame']>10: tot['j10']+=1
            if r.get('nearHit'): tot['hit']+=1
    rows.append((lab,tot,per))
print('label     samples  target-in&visible  dog-whole&>=60%vis  big-solid-owner  big-ghost  jerk>10deg  lens-in-mesh')
for lab,t,_ in rows: print(f"{lab:9s} {t['n']:7d}  {t['tok']:3d}/{t['tn']:3d} ({100*t['tok']/max(1,t['tn']):3.0f}%)    {t['dog']:3d}/{t['n']:3d} ({100*t['dog']/max(1,t['n']):3.0f}%)    {t['big']:5d}           {t['ghost']:5d}     {t['j10']:5d}       {t['hit']:4d}")
types=sorted(set(k for _,_,p in rows for k in p))
print('\nper moment: target ok / with target, dog ok / samples')
print('moment        '+'  '.join(f'{l:>14s}' for l,_,_ in rows))
for ty in types:
    print(f'{ty:13s} '+'  '.join((lambda p: f'{p[2]:2d}/{p[3]:2d} d{p[1]:2d}/{p[0]:2d}'.rjust(14))(r[2].get(ty,[0,0,0,0])) for r in rows))
