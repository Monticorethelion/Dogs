"""Breed + age -> landmarks and sculpting primitives. Lengths are shares of the withers height H (H itself in metres);
head details are shares of the head length HL. Proportions start from breed standards (see the plan) with heads and
eyes a little larger than life."""
import numpy as np
from sdf import Sculpt, smoothstep

A = np.array
JAW_OPEN = .42   # the jaw is sculpted open by this angle, then closed again on its hinge for the rest pose

BASE = dict(
    H=.56, HL=.45, headY=1.17, headZ=.655, skW=.262, skH=.222, skL=.30, dome=0., mL=.45, mW0=.150, mW1=.100, mD=.104, mTop=-.035, noseS=1.,
    brow=.062, cheek=1., lip=1., stop=1., eyeX=.124, eyeY=.040, eyeZ=.172, eyeR=.056, eyeSlant=.12, eyeOpen=1., jawD=1.,
    neck0=.165, neck1=.128, neckF=.92, chestW=.165, brisket=.485, BL=1.0, loinW=.128, loinD=.142, tuck=.655, rumpW=.142, rumpD=.150, croup=.10,
    belly=0., legF=1., legH=1., paw=1., stance=.122, stanceH=.118, elbow=.50, thigh=1., hockY=.280, toes=1.,
    ruff=0., ruffLow=0., britch=0., cheekFur=0., bodyFur=0., legFur=0., throatY=.17, throatZ=.040, throatR=.095,
    flew=1., roach=0., withers=.15, bend=.38, crest=.014, dip=.030, napeY=.50, napeZ=.72, breast=.074, breastY=.02, shW=.022, shZ=.026, legBack=.082, ribZ=0., ribL=.315, neckZ=0., breastH=.66, hockZ=.038, kneeF=.036, butt=.76, nape=1., sag=0., smile=.072, browY=.105, jawW=1., jawL=1.,
    ear='prick', earL=.40, earW=.27, earX=.165, earY=.165, earZ=-.075, earOut=.30, earBack=.10, earThick=.050, earFace=.42,
    earFold=.60, earFoldW=.16, earFoldA=2.2, earTaper=.36, earWide=.34,                # folded ears: where along the ear, how sharply, how far over
    legZ=1., furK=-1., topknot=0., wrinkle=0., curl=0., foreFur=0., tailPom=0.,
    tail='sickle', tailL=.62, tailR0=.055, tailR1=.045, tailFluff=1.0, tailFeather=0., tailY=.0, tailRise=.45,
)

BREEDS = {
    'neutral': {'adult': {}},
    'husky': {
        'adult': dict(H=.55, HL=.560, headY=1.18, headZ=0.57, skW=.268, skH=.230, dome=.25, mL=.342, mW0=.150, mW1=.092, mD=.098, eyeSlant=.03, eyeR=.070, eyeOpen=.97,
                      BL=.96, neck0=.166, neck1=.114, neckF=.82, withers=.06, bend=.20, crest=.000, chestW=.192, brisket=.468, elbow=.49, loinW=.140, tuck=.625, croup=.09, thigh=.93, tailY=.032, tailR0=.050, tailR1=.028, tailFluff=2.0, rumpW=.150, ruff=1.5, ruffLow=.9, britch=.12, cheekFur=1., bodyFur=.022, legFur=.4,
                      legF=1.34, legH=1.30, paw=1.26, ear='prick', noseS=.94, brow=.044, earL=.29, earW=.37, earFace=.95, earBack=.0, earX=.150, earY=.165, earOut=.16, tail='sickle', tailL=.70, napeY=.33),
    },
    'lab': {
        'adult': dict(H=.575, HL=.590, headY=1.175, headZ=0.59, skW=.284, skH=.232, dome=.30, mL=.385, mW0=.168, mW1=.134, mD=.146, stop=1.05, brow=.054, lip=1.2, eyeSlant=-.12, eyeR=.071, eyeOpen=1.0,
                      BL=.98, neck0=.190, neck1=.134, neckF=.82, napeY=.29, crest=.000, bend=.20, stance=.134, chestW=.232, brisket=.440, elbow=.505, loinW=.162, loinD=.160, tuck=.610, rumpW=.170, legF=1.60, legH=1.56, paw=1.28,
                      ear='flop', earL=.52, earW=.37, earX=.185, earY=.140, earZ=-.040, noseS=1.10, tail='otter', tailY=.018, croup=.08, tailRise=.08, tailL=.62, tailR0=.078, tailR1=.036, tailFluff=.22, tailFeather=.065, britch=.8, belly=0., cheek=1.05, withers=.10, shW=.014),
    },
    # a friendly mixed breed: middling everything, ears that stand up and tip over, a waving tail
    'mutt': {
        'adult': dict(H=.50, HL=.575, headY=1.18, headZ=0.58, skW=.272, skH=.228, dome=.30, mL=.365, mW0=.156, mW1=.112, mD=.122, eyeSlant=-.04, eyeR=.071, brow=.050, noseS=1.02, lip=1.05,
                      BL=.97, neck0=.158, neck1=.118, neckF=.82, crest=.000, bend=.21, chestW=.192, brisket=.455, elbow=.49, loinW=.142, loinD=.148, tuck=.625, rumpW=.152, legF=1.42, legH=1.38, paw=1.24, bodyFur=.008, furK=.45,
                      ear='fold', earL=.42, earW=.36, earX=.170, earY=.150, earZ=-.055, earOut=.55, earBack=.05, earFace=.85, earFold=.42, earFoldW=.34, earFoldA=2.35, tail='sickle', tailL=.66, tailR0=.056, tailR1=.020, tailFluff=.8, tailY=.028, croup=.08, britch=.35, cheekFur=.25, napeY=.28, withers=.08, stance=.130),
    },
    'corgi': {
        'adult': dict(H=.30, HL=.905, headY=1.225, headZ=0.785, skW=.290, skH=.222, dome=.25, mL=.350, mW0=.156, mW1=.102, mD=.110, eyeSlant=.02, eyeR=.068, brow=.046, noseS=.95, cheekFur=.45,
                      BL=1.52, legZ=.74, neck0=.225, neck1=.165, neckF=.80, napeY=.48, withers=.08, bend=.23, crest=.012, dip=.045, chestW=.262, brisket=.285, elbow=.395, loinW=.205, loinD=.205, tuck=.405, rumpW=.215, rumpD=.200, croup=.06, hockY=.205, kneeF=.030, thigh=1.22, stance=.165, stanceH=.165,
                      legF=1.95, legH=1.85, paw=1.62, ruff=1.5, britch=2.0, bodyFur=.018, legFur=.4, furK=.70, butt=1.25,
                      ear='prick', earL=.350, earW=.40, earX=.150, earY=.160, earOut=.34, earBack=.02, earFace=.70, tail='stub', tailL=.17, tailR0=.085, tailR1=.070, tailFluff=.35, tailY=-.010, tailRise=.10, breast=.148, breastY=.30, throatY=.17, throatZ=-.006, neckZ=.060, breastH=.46, shW=.030, ribL=.262),
        'puppy': dict(BL=1.12, headY=1.160, headZ=.655, legZ=.80, brisket=.340, elbow=.375, tuck=.470, loinD=.175, rumpD=.170, hockY=.190, chestW=.262, loinW=.225, rumpW=.225, neck0=.200, neck1=.170, tailL=.13, tailR0=.090, tailR1=.075, stance=.165, stanceH=.160, legF=2.05, legH=1.95, paw=1.80, tailY=-.010, earL=.36, ribL=.30, neckZ=.03),
    },
    'shiba': {
        'adult': dict(H=.42, HL=.575, headY=1.175, headZ=0.55, skW=.280, skH=.232, dome=.30, mL=.268, mW0=.152, mW1=.096, mD=.108, eyeSlant=.16, eyeR=.064, eyeOpen=.92, eyeX=.120, brow=.046, noseS=.92,
                      BL=.93, neck0=.170, neck1=.130, neckF=.83, withers=.05, bend=.19, crest=.000, chestW=.190, brisket=.468, elbow=.49, loinW=.142, tuck=.620, croup=.05, thigh=.95, rumpW=.154, ruff=.95, ruffLow=.4, britch=.35, cheekFur=1.30, bodyFur=.018, legFur=.3, furK=.70,
                      legF=1.32, legH=1.30, paw=1.18, ear='prick', earL=.245, earW=.30, earX=.158, earY=.158, earOut=.34, earBack=-.22, earThick=.062, earFace=.55, tail='sickle', tailY=.036, tailL=.64, tailR0=.048, tailR1=.034, tailFluff=2.6, stop=1.2, napeY=.33),
        'puppy': dict(earBack=-.10),
    },
    'dachshund': {
        'adult': dict(H=.245, HL=.900, headY=1.290, headZ=1.030, skW=.232, skH=.196, dome=.55, mL=.430, mW0=.122, mW1=.082, mD=.104, stop=.8, brow=.044, eyeSlant=-.08, eyeR=.062, noseS=.84, mTop=-.020, eyeX=.112,
                      BL=1.92, legZ=.62, neck0=.200, neck1=.145, neckF=.80, napeY=.46, withers=.12, bend=.30, crest=.012, dip=.055, chestW=.250, brisket=.255, breast=.150, elbow=.345, loinW=.190, loinD=.225, tuck=.372, rumpW=.205, rumpD=.205, croup=.17, hockY=.170, hockZ=.030, kneeF=.030, thigh=1.12, stance=.165, stanceH=.165,
                      legF=1.80, legH=1.85, paw=1.62, ear='flop', earTaper=.16, earL=.56, earW=.34, earX=.158, earY=.080, earZ=-.050, earWide=.62, earPath=[(-.100, -.060, .0), (-.016, -.020, .000), (.032, -.052, .004), (.056, -.140, .012), (.060, -.300, .024), (.044, -.480, .036)], tail='otter', tailL=.98, tailR0=.070, tailR1=.020, tailFluff=.0, tailY=.0, tailRise=.05, butt=1.15, breastY=.34, shW=.040, throatY=.17, throatZ=-.030, ribZ=.02, belly=0., neckZ=.120, breastH=.42, ribL=.235, shZ=-.005, legBack=.060),
        'puppy': dict(HL=.93, BL=1.46, headY=1.190, headZ=.750, legZ=.76, brisket=.300, elbow=.355, tuck=.450, loinD=.180, rumpD=.175, hockY=.180, chestW=.250, loinW=.215, rumpW=.212, neck0=.190, neck1=.158, stance=.160, stanceH=.155, legF=2.0, legH=1.9, paw=1.80, ribZ=.03, ribL=.29, neckZ=.05, breastY=.20),
    },
    # a poodle in a simple lamb trim: woolly all over, a round topknot, a pompom at the end of the tail
    'poodle': {
        'adult': dict(H=.37, HL=.600, headY=1.300, headZ=.475, skW=.225, skH=.205, dome=.30, mL=.420, mW0=.108, mW1=.076, mD=.092, stop=.95, brow=.040, eyeSlant=.02, eyeR=.066, eyeX=.112, noseS=.98,
                      BL=.84, neck0=.150, neck1=.118, neckF=.84, withers=.08, bend=.24, crest=.010, chestW=.196, brisket=.515, elbow=.525, loinW=.130, loinD=.140, tuck=.640, rumpW=.140, croup=.08, bodyFur=.030, legFur=2.6, legF=1.10, legH=1.10, paw=1.06, furK=1.0, curl=1., topknot=1.22,
                      ear='flop', earTaper=0., earWide=.70, earL=.52, earW=.46, earX=.196, earY=.050, earZ=-.120, earThick=.10, earPath=[(-.090, -.080, .0), (-.010, -.034, .000), (.052, -.060, .000), (.084, -.160, .004), (.082, -.310, .008), (.056, -.470, .012)], tail='pom', tailL=.50, tailR0=.034, tailR1=.026, tailFluff=.0, tailPom=.092, tailY=.030, tailRise=1.0, stance=.134, shW=.006),
        'puppy': dict(legFur=2.0, bodyFur=.026, topknot=.92, tailPom=.095, tailY=.02),
    },
    'beagle': {
        'adult': dict(H=.40, HL=.605, headY=1.18, headZ=0.6, skW=.262, skH=.224, dome=.35, mL=.365, mW0=.148, mW1=.110, mD=.136, lip=1.15, brow=.050, eyeSlant=-.14, eyeR=.074, noseS=1.08,
                      BL=1.00, neck0=.176, neck1=.130, neckF=.82, crest=.000, bend=.20, chestW=.212, brisket=.445, elbow=.485, loinW=.150, loinD=.155, tuck=.590, rumpW=.160, legF=1.55, legH=1.48, paw=1.30,
                      ear='flop', earTaper=.10, earL=.44, earW=.36, earX=.176, earY=.055, earZ=-.070, earWide=.62, earPath=[(-.100, -.060, .0), (-.016, -.020, .004), (.032, -.056, .012), (.056, -.140, .024), (.058, -.275, .040), (.040, -.430, .054)], tail='otter', tailY=.030, croup=.09, tailRise=.55, tailL=.62, tailR0=.052, tailR1=.030, tailFluff=.45, tailFeather=.012, britch=.0, stance=.134, shW=.020, thigh=1.05, napeY=.32, withers=.10),
    },
    'pug': {
        'adult': dict(H=.29, HL=.790, headY=1.1, headZ=.575, skW=.320, skH=.262, skL=.28, dome=.55, mL=.070, mW0=.166, mW1=.146, mD=.128, mTop=-.020, stop=1.25, brow=.050, lip=1.25, eyeX=.158, eyeY=.006, eyeZ=.170, eyeR=.084, eyeOpen=1.04, eyeSlant=-.10, noseS=.92, jawW=1.08, jawL=1.05, cheek=1.15, browY=.115,
                      BL=.89, neck0=.200, neck1=.175, breast=.096, neckF=.88, napeY=.30, withers=.02, bend=.12, crest=.014, chestW=.292, brisket=.345, elbow=.410, loinW=.215, loinD=.195, tuck=.385, rumpW=.225, rumpD=.165, croup=.07, thigh=1.12, stance=.190, stanceH=.165, hockY=.215,
                      legF=1.75, legH=1.66, paw=1.24, wrinkle=1., ear='fold', earL=.31, earW=.29, earX=.226, earY=.150, earZ=-.030, earOut=1.0, earBack=-.05, earFace=1.1, earThick=.038, earFold=.30, earFoldW=.30, earFoldA=2.35, tail='sickle', tailL=.68, tailR0=.046, tailR1=.034, tailFluff=.35, tailY=.060, dip=.040, legZ=.85, nape=.72, shW=.030, breastY=.0, throatZ=.066, hockZ=.010),
        'puppy': dict(HL=.99, mL=.050, mD=.125, mTop=-.040, eyeX=.150, eyeY=-.012, BL=.84, headZ=.545, legF=1.75, legH=1.60, chestW=.245, loinW=.205, rumpW=.200, elbow=.355, brisket=.330, tuck=.470, hockY=.200, legZ=.85, headY=1.03),
    },
    # the sheepdog: long coat, deep ruff, feathered legs, a low plume of a tail
    'collie': {
        'adult': dict(H=.52, HL=.605, headY=1.2, headZ=0.605, skW=.252, skH=.214, dome=.15, mL=.410, mW0=.140, mW1=.094, mD=.104, stop=.9, brow=.044, eyeSlant=.02, eyeR=.066, eyeX=.116, noseS=.96, cheekFur=.7,
                      BL=1.04, neck0=.180, neck1=.132, neckF=.83, withers=.07, bend=.22, crest=.000, chestW=.196, brisket=.490, elbow=.520, loinW=.150, tuck=.585, rumpW=.160, croup=.13, ruff=2.8, ruffLow=1.8, britch=2.2, bodyFur=.040, legFur=1.0, foreFur=1.3, furK=1.5,
                      legF=1.34, legH=1.34, paw=1.20, ear='fold', earL=.34, earW=.28, earX=.152, earY=.150, earZ=-.070, earOut=.34, earBack=.02, earFace=.75, earFold=.56, earFoldW=.34, earFoldA=1.9, tail='sickle', tailY=-.012, tailRise=-1.1, tailL=.78, tailR0=.052, tailR1=.026, tailFluff=2.5, tailFeather=.05, belly=.0, hockY=.295, napeY=.33, butt=.62),
        'puppy': dict(ruff=1.0, britch=.5, foreFur=.3, tailL=.52, tailFluff=1.5, tailRise=-.1),
    },
}


def params(breed, age='adult'):
    P = dict(BASE)
    P.update(BREEDS[breed]['adult'])
    if age != 'adult':
        P.update(age_of(P, age)); P.update(BREEDS[breed].get(age, {}))          # (a breed can have its own word on any age)
    P['breed'], P['age'] = breed, age
    return P


def age_of(P, age):
    """default growth stages, relative to the breed's adult"""
    m = lambda k, f: P[k] * f
    if age == 'puppy':
        return dict(H=m('H', .505), HL=.88, headY=1.105, headZ=.550, skW=.300, skH=.250, skL=.310, dome=.8, mL=P['mL'] * .57, mW0=m('mW0', 1.06), mW1=m('mW1', 1.0), mD=m('mD', .74),
                    mTop=-.050, brow=m('brow', .55), stop=1.15, eyeX=.131, eyeY=.004, eyeZ=.186, eyeR=m('eyeR', 1.07), eyeOpen=1.06, eyeSlant=P['eyeSlant'] - .05, noseS=.95, browY=.112, jawW=.96, jawL=.88, flew=.86, jawD=.9,
                    neck0=.176, neck1=.152, nape=1.0, chestW=.232, brisket=.430, BL=.86, loinW=.196, loinD=.142, tuck=.560, sag=.0, rumpW=.186, rumpD=.150, croup=.13, butt=.80, hockZ=.024, roach=0., withers=.18, bend=.31, crest=.012, dip=.026, napeY=.50, napeZ=.74, throatZ=.018, breast=.100, breastY=.10, shW=.008, shZ=.012, legBack=.048, kneeF=.052, belly=1., elbow=.410, stance=.150, stanceH=.140,
                    legF=m('legF', 1.30), legH=m('legH', 1.16), paw=m('paw', 1.38), thigh=1.05, hockY=.230, cheek=1.0,
                    earL=m('earL', .88 if P['ear'] != 'flop' else .92), earW=m('earW', .74 if P['ear'] != 'flop' else .98), earThick=.068, earY=P['earY'] * (1.12 if P['ear'] != 'flop' else .9), tailL=m('tailL', .66), tailFluff=m('tailFluff', .6), tailR0=m('tailR0', 1.10), tailR1=m('tailR1', 1.15), tailFeather=.0, tailY=.006,
                    ruff=P['ruff'] * .7, britch=P['britch'] * .25, bodyFur=P['bodyFur'] * .7 + .008, legFur=.3, cheekFur=P['cheekFur'] * .9)
    if age == 'young':
        return dict(H=m('H', .86), HL=m('HL', 1.03), headY=P['headY'] + .025, mL=m('mL', .97), chestW=m('chestW', .84), brisket=P['brisket'] + .085, elbow=P['elbow'] + .035, loinW=m('loinW', .86), loinD=m('loinD', .88),
                    tuck=P['tuck'] + .035, rumpW=m('rumpW', .88), neck0=m('neck0', .82), neck1=m('neck1', .87), legF=m('legF', .96), legH=m('legH', .95), paw=m('paw', 1.16), stance=m('stance', .9), thigh=.9,
                    earL=m('earL', 1.10), eyeR=m('eyeR', 1.05), ruff=P['ruff'] * .45, britch=P['britch'] * .5, cheekFur=P['cheekFur'] * .6, bodyFur=P['bodyFur'] * .6)
    if age == 'senior':
        return dict(H=m('H', .985), headY=P['headY'] - .035, chestW=m('chestW', 1.03), belly=.22, tuck=P['tuck'] - .015, thigh=.88, legH=m('legH', .93), loinD=m('loinD', 1.02), brow=m('brow', 1.1), eyeOpen=P['eyeOpen'] * .95, eyeSlant=P['eyeSlant'] - .10, lip=P['lip'] * 1.15)
    raise KeyError(age)


def landmarks(P):
    """joints and named points, withers-height units"""
    L = {}
    eY, BL = P['elbow'], P['BL']
    HL = P['HL']
    C = A([0, P['headY'], P['headZ']])
    hp = lambda x, y, z: C + HL * A([x, y, z], float)
    L['C'], L['hp'] = C, hp
    zs = .20
    zn = zs + P['mL']                                     # nose tip (share of HL)
    L['zs'], L['zn'] = zs, zn
    L['head'] = hp(0, -.06, -.20)                          # skull joint
    L['J'] = hp(0, -.105, -.015)                           # jaw hinge
    zF = .36 * BL + .01
    zH = -.42 * BL
    zc = .15 * BL
    L['zF'], L['zH'], L['zc'] = zF, zH, zc
    cb = P['brisket']
    L['cy'], L['cry'] = (1 + cb) / 2 - .01, (1 - cb) / 2 - .01
    L['yR'] = .952 - P['rumpD'] - P['croup'] * .3
    L['N0'] = A([0, .86, zF - .02])
    L['N1'] = L['head']
    L['Nm'] = (L['N0'] + L['N1']) / 2 + A([0, .012, -.018])
    sx, hx = P['stance'], P['stanceH']
    pw = .052 * P['paw']
    L['pw'] = pw
    cy = .195 * (eY / .5)
    b = P['legBack']
    L['front'] = dict(Sc=A([.075, .93, zF - .07]), S=A([sx * .98 + P['shW'], .675 + (eY - .5), zF + P['shZ'] - b * .5]), E=A([sx * .99, eY, zF - .016 - b]), Cp=A([sx * 1.0, cy, zF - .018 - b]), W=A([sx * 1.02, pw * 1.35, zF - .006 - b]),
                      Pc=A([sx * 1.05, pw * .62, zF - .004 - b + pw * .34]), T=A([sx * 1.05, pw * .5, zF - .004 - b + pw * .79]))
    hy, hb, lz = P['hockY'], P['hockZ'], P['legZ']                    # (short legs keep their angles: everything fore and aft shrinks with them)
    L['hind'] = dict(H=A([hx * .85, .765, zH + .01]), K=A([hx * 1.12, .500 * (.55 + .45 * eY / .5), zH + (.078 + P['kneeF']) * lz]), Hk=A([hx * 1.05, hy, zH - (.098 + hb) * lz]), A=A([hx * 1.08, pw * 1.35, zH - (.078 + hb) * lz]),
                     Pc=A([hx * 1.10, pw * .60, zH - (.078 + hb) * lz + pw * .75]), T=A([hx * 1.10, pw * .5, zH - (.078 + hb) * lz + pw * 1.2]))
    L['Tb'] = A([0, L['yR'] + P['rumpD'] * .62 + P['tailY'], zH - .135])
    L['tailDir'] = A([0, P['tailRise'], -1.]) / np.hypot(1, P['tailRise'])
    return L


def topline(P, L):
    """the side outline of neck and back: (y, z) centres and radii of a tube that lies just under it"""
    hp, zF, zH, HL = L['hp'], L['zF'], L['zH'], P['HL']
    o = hp(0, P['skH'] * P['napeY'], -.045 - P['skL'] * P['napeZ'])                     # back of the skull
    zw = zF - P['withers']
    w = A([0, 1.012, zw - P['bend']])                                       # withers: the neck has laid itself down into the back by here
    c0 = A([0, 1.012, zw])                                                  # (where straight neck and straight back would meet in a corner)
    a0 = o * .66 + c0 * .34
    ben = lambda t: a0 * (1 - t) ** 2 + (c0 + A([0, .004 - P['dip'], 0])) * 2 * t * (1 - t) + w * t * t
    tb, td = L['Tb'], L['tailDir']
    r0 = P['tailR0'] * .80
    zm = lambda t: w[2] + (zH - .02 - w[2]) * t
    pts = [o, o * .84 + c0 * .16 + A([0, P['crest'], P['crest'] * .7]), a0, ben(.35), ben(.68), w,
           A([0, 1.008 - P['roach'] * .5, zm(.45)]), A([0, 1.012 - P['croup'] * .30, zm(.95)]),
           tb + A([0, r0, 0]) - td * .035, tb + A([0, r0 * .92, 0]) + td * .015]
    pts = np.array(pts)[:, 1:]
    rr = np.array([.075 * P['nape'], .070 * P['nape'], .072, .074, .076, .076, .076, .076, r0 * .95, r0 * .85])
    # a smooth curve through the points (Catmull-Rom), then in by the radius
    q = np.vstack([2 * pts[0] - pts[1], pts, 2 * pts[-1] - pts[-2]]); u = np.linspace(0, 1, 4, endpoint=False)[:, None]
    c = [.5 * (2 * b + (e - a) * u + (2 * a - 5 * b + 4 * e - f) * u ** 2 + (3 * b - a - 3 * e + f) * u ** 3) for a, b, e, f in zip(q, q[1:], q[2:], q[3:])]
    c = np.vstack(c + [pts[-1:]]); r = np.interp(np.arange(len(c)) / 4, np.arange(len(rr)), rr)
    g = np.gradient(c, axis=0); g /= np.linalg.norm(g, axis=1, keepdims=True)
    c = c - np.stack([-g[:, 1], g[:, 0]], 1) * r[:, None]
    at = np.append(0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))); at /= at[-1]
    k = lambda i: at[int(i * 4)]
    L['topk'] = [k(.6), k(2.2), k(4.2), k(5.6), k(6.5), k(7.2), 1.]
    return c[:, 0], c[:, 1], r


def sculpt(P, L=None):
    L = L or landmarks(P)
    S = Sculpt()
    HL, hp = P['HL'], L['hp']
    zF, zH, zc, cy, cry, yR = L['zF'], L['zH'], L['zc'], L['cy'], L['cry'], L['yR']
    cw, fur = P['chestW'], P['bodyFur']
    top = 1.0

    # ---- trunk: an egg-shaped ribcage, a flat topline, a tucked loin and a sloping croup
    S.ell([0, cy, zc + .02 + P['ribZ']], [cw + fur, cry + fur, P['ribL'] * P['BL'] - P['ribZ'] * .5], k=.10, tag='ribs', bones=('ribs',))
    bz = zF + P['breast']                                                     # how far the point of the breast stands in front of the forelegs
    S.ell([0, cy - .02, bz - P['neckZ'] - .185], [cw * .84 + fur, cry * .84 + fur, .165], k=.11, tag='ribs', bones=('spine3',))
    S.ell([0, cy - cry * P['breastY'], bz - .112], [cw * .62 + fur, cry * P['breastH'] + fur, .100], k=.10, tag='brisket', bones=('spine3',))   # breastbone
    zl = (zc + zH) / 2 - .015
    S.ell([0, .945 - P['loinD'], zl], [P['loinW'] + fur, P['loinD'] + fur, .24 * P['BL']], k=.13, tag='waist', bones=('belly',))
    if P['belly'] > 0:
        S.ell([0, P['tuck'] + .10 - .03 * P['belly'] - P['sag'], (zc + zH) / 2 + .02], [P['loinW'] * (1 + .10 * P['belly']) + fur, .155 + fur, .23 * P['BL']], k=.13, tag='waist', bones=('belly',))
    else:
        S.ell([0, P['tuck'] + .11, zl + .05], [P['loinW'] * .84 + fur, .11 + fur, .20 * P['BL']], k=.13, tag='waist', bones=('belly',))
    S.ell([0, yR, zH + .015], [P['rumpW'] + fur, P['rumpD'] + fur, .158], k=.11, tag='rump', bones=('pelvis',), R=(-.38, 0, 0))
    S.ell([0, L['Tb'][1] - .045, zH - .105], [P['rumpW'] * .60 + fur, .078 + fur, .066], k=.09, tag='rump', bones=('pelvis',))
    S.ell([P['rumpW'] * .48, yR - .085, zH - .102], [P['rumpW'] * .50 + fur, .090 + fur, .074 * P['butt']], k=.09, tag='rump', bones=('pelvis',), sym=True)   # buttocks

    # ---- shoulders and front legs
    f = L['front']
    lf = P['legF']
    sx = P['stance']
    S.cap([sx * .62, .93, zF - .09], f['S'] + [-.035, .01, -.03], .060, .085, k=.07, tag='shoulder', bones=('scap*',), sq=(1, 0, 0), f=.62, sym=True)
    S.cap(f['S'] + [-.02, .0, -.015], f['E'] + [-.010, .02, .005], .083 * lf ** .5, .047 * lf, k=.055, tag='shoulder', bones=('scap*', 'arm*'), t=(-.25, .55), f=.85, sym=True)
    S.cap(f['S'] + [-.02, .03, -.10], f['E'] + [-.005, .03, -.03], .070 * lf ** .5, .045 * lf, k=.055, tag='shoulder', bones=('scap*', 'arm*'), t=(-.2, .6), f=.7, sym=True)  # triceps
    S.ell(f['E'] + [.004, .004, -.054], [.028 * lf, .036 * lf, .046 * lf], k=.030, tag='legF', bones=('fore*',), sym=True)                                                    # point of elbow
    lfur = .010 * P['legFur']
    S.cap(f['E'], f['Cp'], .0570 * lf + lfur, .0285 * lf + lfur, k=.085, tag='legF', bones=('arm*', 'fore*'), t=(-.35, .22), f=.9, bulge=.003, sym=True)
    S.ell(f['Cp'] + [0, 0, .003], [.0335 * lf + lfur, .045 * lf, .0350 * lf + lfur], k=.04, tag='legF', bones=('carp*',), sym=True)                                              # wrist
    S.cap(f['Cp'], f['W'], .0285 * lf + lfur, .0300 * lf + lfur, k=.03, tag='legF', bones=('fore*', 'carp*'), t=(-.3, .3), sym=True)
    _paw(S, f, L['pw'], P, 'carp*', 'paw*', 'toe*')

    # ---- hips and hind legs
    h = L['hind']
    lh, th = P['legH'], P['thigh']
    S.cap(h['H'] + [.005, .0, -.012], h['K'] + [-.012, .035, -.035], .132 * th + fur, .092 * th, k=.075, tag='thigh', bones=('hip*', 'thigh*'), t=(-.35, .42), f=.62, sym=True)
    S.cap(h['H'] + [.0, -.05, -.088], h['K'] + [-.004, -.040, -.124 - P['kneeF'] * .8], .114 * th, .084 * th, k=.09, tag='thigh', bones=('hip*', 'thigh*'), t=(-.2, .4), f=.68, sym=True)                # hamstring
    S.ell(h['K'] + [0, .005, .004], [.050 * lh, .060 * lh, .050 * lh], k=.04, tag='thigh', bones=('shin*',), sym=True)
    S.cap(h['K'] + [0, -.01, -.012], h['Hk'] + [0, .02, .022], .066 * lh + lfur, .0285 * lh + lfur, k=.050, tag='legH', bones=('thigh*', 'shin*'), t=(-.3, .22), f=.8, sym=True)
    S.cap(h['K'] + [0, -.050, -.070], h['Hk'] + [0, .015, -.014], .062 * lh, .0265 * lh + lfur, k=.08, tag='legH', bones=('shin*',), f=.7, sym=True)                                  # achilles
    S.ell(h['Hk'] + [0, .006, -.012], [.0265 * lh + lfur, .036 * lh, .0300 * lh + lfur], k=.03, tag='legH', bones=('meta*',), sym=True)                                          # hock
    S.cap(h['Hk'], h['A'], .0290 * lh + lfur, .0325 * lh + lfur, k=.028, tag='legH', bones=('shin*', 'meta*'), t=(-.3, .28), f=.92, sym=True)
    _paw(S, h, L['pw'] * .94, P, 'meta*', 'pawH*', 'toeH*')

    # the skin fold of the flank, from the belly down to the knee
    S.cap(A([h['K'][0] * .72, h['K'][1] + .17, h['K'][2] + .10]), h['K'] + [-.018, .060, .004], .084 + fur, .056 * lh ** .5, k=.085, tag='thigh', bones=('belly', 'thigh*'), t=(.1, .9), sq=(1, 0, 0), f=.62, sym=True)

    # ---- neck
    n0, nm, n1 = L['N0'], L['Nm'], L['N1']
    S.cap([0, .850, bz - P['neckZ'] + .038 - P['neck0']], nm + [0, -.030, .042], P['neck0'] + fur, (P['neck0'] + P['neck1']) / 2 + fur, k=.10, tag='neck', bones=('spine3', 'neck1'), t=(-.2, .7), f=P['neckF'], ease=True)
    S.cap(nm + [0, -.030, .042], n1 + [0, -.05 * HL, .08 * HL], (P['neck0'] + P['neck1']) / 2 + fur, P['neck1'] + fur * .6, k=.08, tag='neck', bones=('neck1', 'neck2'), t=(-.1, .75), f=P['neckF'])

    # one straight line from the throat down to the breastbone, whatever neck and chest do behind it
    d = n1 + [0, -.05 * HL, .08 * HL] - nm - [0, -.030, .042]; d = d / np.linalg.norm(d); fn = A([0, -d[2], d[1]])                       # (straight out of the front of the neck)
    hi = nm + [0, -.030, .042] + d * .035 + fn * ((P['neck0'] + P['neck1']) / 2 + fur); lo = A([0, P['elbow'] + P['throatY'], bz + P['throatZ'] + fur])
    e = (hi - lo) / np.linalg.norm(hi - lo); en = A([0, -e[2], e[1]]) * (P['throatR'] + .008)
    S.cap(lo - en, hi - en, P['throatR'], P['throatR'], k=.07, tag='neck', bones=('spine3', 'neck1'), t=(.1, .9), f=.92)

    # the topline: one drawn line from the back of the skull over withers, loin and croup into the root of the tail
    y, z, rt = topline(P, L)
    S.tube(np.stack([z * 0, y, z], 1), rt + fur * .55, k=.085, tag='back', bones=('neck2', 'neck1', 'spine3', 'spine2', 'spine1', 'pelvis', 'pelvis'), knots=L['topk'], wide=1.25)

    # ---- coat volumes (thick coats only)
    r = P['ruff']
    if r > 0:
        S.cap([0, .800, bz - P['neckZ'] + .006 - P['neck0']], n1 + [0, -.17 * HL, -.02 * HL], P['neck0'] + .020 * r, P['neck1'] * .86 + .012 * r, k=.09, tag='ruff', bones=('neck1', 'neck2'), t=(.1, .8), sq=(1, 0, 0), f=1.02)
        S.ell([0, .745, bz - P['neckZ'] - .100], [cw * .74 + .012 * r, .175, .095 + .012 * r], k=.08, tag='ruff', bones=('spine3',), R=(-.25, 0, 0))
        S.cap(hp(.17, -.06, -.13), hp(.13, -.30, -.12), .085 * HL * 1.5, .10 * HL, k=.06, tag='ruff', bones=('head',), sym=True)
    b = P['britch']
    if b > 0:
        S.cap(h['H'] + [-.012, -.02, -.105], h['K'] + [-.012, -.02, -.125], .070 + .012 * b, .034 + .012 * b, k=.055, tag='feather', bones=('hip*', 'thigh*'), t=(-.2, .5), f=.75, sym=True)

    q = P['foreFur']
    if q > 0:                                                                  # feathering behind the forearms
        S.cap(f['E'] + [-.004, .02, -.060], f['Cp'] + [0, .02, -.040], .036 * q, .012 * q, k=.045, tag='legF', bones=('arm*', 'fore*'), t=(-.35, .22), f=.6, sym=True)
    if P['wrinkle'] > 0:                                                       # the roll of skin over a flat nose, from under one eye to the other
        S.cap(hp(0, .012, L['zs'] + .035), hp(.115, -.075, L['zs'] + .012), .034 * HL, .024 * HL, k=.016, tag='muzzle', bones=('head',), sym=True)
    if P['topknot'] > 0:                                                       # wool on the skull, down the cheeks and round the ears
        t = P['topknot']
        S.ell(hp(0, .150, -.050), A([.265, .190, .245]) * HL * t, k=.05 * HL / .45, tag='head', bones=('head',))
        S.ell(hp(.150, .010, -.110), A([.105, .150, .130]) * HL * t, k=.05 * HL / .45, tag='head', bones=('head',), sym=True)

    _head(S, P, L)
    # the corner of the mouth: in front of it upper and lower jaw stay apart, behind it they melt into the cheek
    zcorner = hp(0, 0, L['zs'] + .17 * P['mL'] / .5)[2]
    S.jaw_k = lambda p: .0025 + .060 * smoothstep(zcorner + .010, zcorner - .16 * HL, p[:, 2])
    L['zcorner'], L['S'] = zcorner, S
    return S, L


def _paw(S, J, pw, P, b0, b1, b2):
    """compact arched foot: a pad under four toes, two long middle ones, with grooves between"""
    a, c = J['W' if 'W' in J else 'A'], J['Pc']
    S.cap(a + [0, .004, 0], c + [0, pw * .12, -pw * .05], pw * .70, pw * .74, k=.022, tag='paw', bones=(b0, b1), t=(-.8, .15), sq=(1, 0, 0), f=1.08, sym=True)
    if not P['toes']:
        return
    for i, (dx, dz, r) in enumerate([(-.66, .30, .35), (-.235, .74, .385), (.235, .74, .385), (.66, .30, .35)]):
        q = c + [dx * pw, -pw * .10, dz * pw]
        S.cap(q + [-dx * pw * .18, pw * .36, -pw * .50], q + [0, -.02 * pw, 0], pw * r * .96, pw * r, k=.0085, tag='paw', bones=(b1, b2), t=(.1, .9), sym=True)


def _head(S, P, L):
    HL, hp = P['HL'], L['hp']
    h = lambda *r: A(r, float) * HL
    K = HL / .45
    zs, zn, mL = L['zs'], L['zn'], P['mL']
    sw, sh = P['skW'], P['skH']
    hb = ('head',)
    # skull: wide between the ears, a flat-ish forehead and a clear step down to the muzzle
    S.ell(hp(0, .0, -.045), h(sw * .93, sh * 1.0, P['skL'] * .92), k=.05 * K, tag='head', bones=hb)
    S.ell(hp(0, .055 + .035 * P['dome'], .045), h(sw * .80, sh * (.80 + .10 * P['dome']), .185), k=.045 * K, tag='head', bones=hb)
    S.ell(hp(sw * .44, .060 + .02 * P['dome'], .095), h(.088, .085, .10), k=.05 * K, tag='head', bones=hb, sym=True)      # forehead halves (a soft furrow between)
    S.ell(hp(P['eyeX'] * .84, P['eyeY'] + .100, .146), h(P['brow'] * 1.40, P['brow'] * .72, P['brow'] * .95), k=.035 * K, tag='brow', bones=('brow*',), sym=True)
    ch = P['cheek']
    S.ell(hp(sw * .66, -.085, .010), h(.098 * ch, .120 * ch, .165), k=.055 * K, tag='cheek', bones=hb, sym=True)           # jaw muscle
    S.cap(hp(sw * .70, -.035, .085), hp(P['eyeX'] * .92, -.050, .205), .052 * HL, .040 * HL, k=.045 * K, tag='cheek', bones=hb, sym=True)  # cheekbone, under the eye
    if P['cheekFur'] > 0:
        cf = P['cheekFur']
        S.cap(hp(sw * .92, -.02, -.04), hp(sw * .78, -.205, .020), .070 * HL * (.6 + .5 * cf), .050 * HL * (.6 + .5 * cf), k=.05 * K, tag='cheek', bones=hb, sym=True)

    # muzzle: bridge, side walls and lips. zq(t) runs from the stop (0) to the nose (1)
    z = lambda t: zs + (mL - .035) * t
    yb0, yb1 = P['mTop'], P['mTop'] - .030
    w0, w1, d = P['mW0'], P['mW1'], P['mD']
    S.cap(hp(0, yb0 - d * .78, z(-.16)), hp(0, yb1 - d * .72, z(.86)), w0 * HL * .92, w1 * HL * .90, k=.050 * K, tag='muzzle', bones=hb, f=1.0)
    S.cap(hp(0, yb0 - .012 + .012 * (1 - P['stop']), z(-.16)), hp(0, yb1 - .028, z(.90)), .064 * HL, .050 * HL, k=.035 * K, tag='muzzle', bones=hb, sq=(1, 0, 0), f=1.15)
    lip, sml = P['lip'], P['smile']                       # the mouth line climbs toward the corners
    # flews: hang from the cheek to just behind the nose, lowest two thirds of the way forward
    S.cap(hp(w0 * .64, yb0 + sml - d * 1.18, z(.06)), hp(w1 * .52, yb1 - d * (1.12 * P['flew'] + .10 * lip), z(.78)), .056 * HL, .060 * HL * (.75 + .25 * lip), k=.030 * K, tag='lip', bones=('lip*', 'head'), t=(-.1, .55), sym=True)
    S.ell(hp(w1 * .47, yb1 - d * 1.27 * P['flew'], z(.88)), h(.050, .050, .050), k=.020 * K, tag='lip', bones=hb, sym=True)               # whisker pads
    # inside of the upper jaw: an arched palate the lower jaw closes into
    S.cap(hp(0, yb0 + sml * 1.15 - d * 2.05, z(-.02)), hp(0, yb1 - d * 1.90, z(.70)), w0 * HL * .60, w1 * HL * .56, k=.010 * K, tag='gum', bones=hb, sub=True, sq=(0, 1, 0), f=.86)
    # eye sockets: a soft hollow; the eyeball and lids fill it
    e = eye_frame(P, L)
    S.ell(e['c'] + e['f'] * 1.12 * e['r'], [e['r'] * 1.14, e['r'] * 1.05, e['r'] * 1.32], k=.016 * K, tag='socket', bones=hb, sub=True, sym=True, R=e['R'])
    # nose leather
    ns = P['noseS']
    nz = hp(0, yb1 - .016, zn - .014)
    L['nose'] = nz
    S.ell(nz, h(.064 * ns, .046 * ns, .040 * ns), k=.006 * K, tag='nose', bones=('nose',))
    S.ell(nz + h(0, -.028 * ns, -.004), h(.030 * ns, .034 * ns, .031 * ns), k=.016 * K, tag='nose', bones=('nose',))
    # (nostrils are painted by the coat shader: at this size a mesh can only show them as creases)

    # lower jaw, sculpted open: each point is turned about the hinge
    J = L['J']
    c, s = np.cos(JAW_OPEN), np.sin(JAW_OPEN)

    def op(p):
        q = np.asarray(p, float) - J
        return J + A([q[0], q[1] * c - q[2] * s, q[1] * s + q[2] * c])
    jw0, jw1, jd = w0 * .78, w1 * .76 * P['jawW'], .031 * P['jawD']
    jl = P['jawL']
    yj0, yj1 = yb0 + sml * 1.1 - d * 1.86, yb1 - d * 1.62
    L['op'], L['chin'] = op, hp(0, yj1 - jd * .6, z(.66))
    jb = ('jaw',)
    S.cap(op(hp(jw0 * .95, yj0 + .012, z(-.42))), op(hp(jw1 * .47, yj1 + .004, z(.63 * jl))), jd * 1.10 * HL, jd * .72 * HL, k=.035 * K, tag='chin', bones=('head', 'jaw'), t=(-.35, .15), group='jaw', sym=True)
    S.cap(op(hp(0, yj0 - .010, z(-.30))), op(hp(0, yj1 - .002, z(.68 * jl))), jw0 * .72 * HL, jd * .72 * HL, k=.03 * K, tag='chin', bones=('head', 'jaw'), t=(-.35, .15), group='jaw', sq=(0, 1, 0), f=.72)
    S.ell(op(hp(0, yj1 + .006, z(.70 * jl))), h(jw1 * .74, jd * .80, .056), k=.03 * K, tag='chin', bones=jb, group='jaw')
    # the floor of the mouth, between the lower gums
    S.cap(op(hp(0, yj0 + .055, z(-.05))), op(hp(0, yj1 + .050, z(.55))), jw0 * .62 * HL, jw1 * .62 * HL, k=.008 * K, tag='gum', bones=jb, group='jaw', sub=True, sq=(0, 1, 0), f=.62)


def eye_frame(P, L):
    from sdf import rot
    HL = P['HL']
    R = rot(-.05, .50, P['eyeSlant'])
    f = R @ A([0, 0, 1.])
    return dict(c=L['hp'](P['eyeX'], P['eyeY'], P['eyeZ']), r=P['eyeR'] * HL, R=(-.05, .50, P['eyeSlant']), M=R, f=f)
