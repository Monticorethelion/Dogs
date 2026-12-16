import json,sys,os
# usage: walkcam_sum.py label=dir1/x.json,dir2/y.json,...  -> one row per label, then per moment
# Counts (each sample): target in the clear area and >=50% visible (centre) / with its WHOLE box inside (box);
# dog whole (>=60% visible, box clear of the screen edges, the top bar and the bottom panel); a big solid owner (>=12%
# of the screen); a big see-through ghost; your body hidden; the leash rising from thin air (body hidden, lead drawn,
# hand on screen); a swing over 10 deg in one frame (sampled bursts); the wrong moment measured; and per moment the
# biggest swing over its first 2 s.
def load(paths):
    S={}
    for p in paths:
        for k,v in json.load(open(p)).items(): S.setdefault(k,[]).extend(v)
    return S
rows=[]
for arg in sys.argv[1:]:
    lab,ps=arg.split('=',1); S=load(ps.split(','))
    tot=dict(n=0,tn=0,tok=0,tbox=0,dog=0,big=0,ghost=0,hid=0,air=0,j10=0,wrong=0,f2=[])
    per={}
    for ty,ss in S.items():
        if ty.endswith('#first2'):
            for r in ss:
                if r.get('first2') is not None: tot['f2'].append(r['first2']); per.setdefault(ty[:-7],[0,0,0,0,0,None])[5]=r['first2']
            continue
        p=per.setdefault(ty,[0,0,0,0,0,None])
        for r in ss:
            tot['n']+=1; p[0]+=1
            b=r.get('dogBox'); edge=r.get('dogEdge')
            if edge is None: edge=not b or b[0]<=2 or b[2]>=410 or b[1]<=205 or b[3]>=1200-222
            dok=b and r['dogVis']>=0.6 and not edge
            if dok: tot['dog']+=1; p[1]+=1
            if 'tgtIn' in r:
                tot['tn']+=1; p[3]+=1
                if r['tgtIn'] and r.get('tgtVis',0)>=0.5: tot['tok']+=1; p[2]+=1
                if r.get('tgtBoxIn') and r.get('tgtVis',0)>=0.5: tot['tbox']+=1; p[4]+=1
            hidden=r.get('ownerHidden', r['fade']<=0.05)
            if hidden: tot['hid']+=1
            if r.get('leashAir'): tot['air']+=1
            if r['ownerScr']>=0.12 and r['fade']>0.5 and not hidden: tot['big']+=1
            if r['ownerScr']>=0.10 and 0.05<r['fade']<=0.9: tot['ghost']+=1
            if r['jerk']['degPerFrame']>10: tot['j10']+=1
            if r.get('evOK') is False: tot['wrong']+=1
    rows.append((lab,tot,per))
print('label    samples  tgt-ok(centre)   tgt-ok(box)    dog-whole      big-owner ghost hidden leash-air jerk>10 wrong-ev  first2s-max/mean')
for lab,t,_ in rows:
    f2=t['f2']; print(f"{lab:8s} {t['n']:6d}  {t['tok']:3d}/{t['tn']:3d} ({100*t['tok']/max(1,t['tn']):3.0f}%)  {t['tbox']:3d}/{t['tn']:3d} ({100*t['tbox']/max(1,t['tn']):3.0f}%)  {t['dog']:3d}/{t['n']:3d} ({100*t['dog']/max(1,t['n']):3.0f}%)  {t['big']:5d} {t['ghost']:5d} {t['hid']:6d} {t['air']:6d}    {t['j10']:5d}   {t['wrong']:5d}     {max(f2) if f2 else 0:5.1f}/{(sum(f2)/len(f2) if f2 else 0):4.1f}")
types=sorted(set(k for _,_,p in rows for k in p))
print('\nper moment: target ok (centre) / box ok / with target, dog ok / samples, first-2s max swing (deg/frame)')
print('moment        '+'  '.join(f'{l:>26s}' for l,_,_ in rows))
for ty in types:
    def cell(p):
        if not p: return ' '*26
        f=f'{p[5]:4.1f}' if p[5] is not None else '  - '
        return f'{p[2]:2d}/{p[4]:2d}/{p[3]:2d} d{p[1]:2d}/{p[0]:2d} f{f}'.rjust(26)
    print(f'{ty:13s} '+'  '.join(cell(r[2].get(ty)) for r in rows))
