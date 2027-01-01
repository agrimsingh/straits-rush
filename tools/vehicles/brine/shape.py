"""SDF sculpts for Brine."""
import numpy as np
from ck.sculpt import Sculpt, Frame, norm, v3, rot, smooth_path
from ck import anatomy as A
import carapace as C
from field import volume
from layout import CARA, CHELA, HOLD, W, SHOULDER, ELBOW, LEGS, EYE_C, EYE_ROOT

_vid = []


def shell_vol():
    if not _vid:
        _vid.append(C.maps().volume())
    return _vid[0]


def tooth(sc, root, tip, w, h, up=(0, 1, 0), k=0.6, curl=(0, 0, 0), tipr=0.22, **kw):
    root, tip, curl = v3(root), v3(tip), v3(curl)
    st = [dict(p=root, w=w, h=h), dict(p=(root + tip) / 2 + curl, w=w * 0.55 + tipr * 0.45, h=h * 0.6 + tipr * 0.4), dict(p=tip, w=tipr, h=tipr)]
    return sc.sweep(st, up=up, k=k, cap0=0.6, cap1=1.0, n=7, **kw)


def margin(n=9):
    """Roots, outward normals and tangents of the anterolateral teeth."""
    h = smooth_path(np.array(C.HALF, float), 600)
    h = h[(h[:, 0] > 17.0) & (h[:, 1] > -1.8)]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(h, axis=0), axis=1))]
    t = np.linspace(0.03, 0.97, n) * s[-1]
    P = np.c_[np.interp(t, s, h[:, 0]), np.interp(t, s, h[:, 1])]
    T = norm(np.gradient(P, axis=0))
    return P, np.c_[-T[:, 1], T[:, 0]], T


def margin_teeth(sc):
    for i, (p, n, t) in enumerate(zip(*margin())):
        L = 2.3 + 0.5 * np.sin(i / 8 * np.pi) + (0.7 if i == 8 else 0.3 if i == 0 else 0)
        d = norm(n * 0.85 - t * 0.5)              # raked forward
        r, e = p - n * 1.8, p + d * L
        tooth(sc, (r[0], 0.25, r[1]), (e[0], 0.8, e[1]), 2.0, 1.0, k=0.7, curl=(t[0] * 0.3, 0.1, t[1] * 0.3), tipr=0.3, tag='tooth')


MOUTH = v3([0, -7.9, 20.6])
MOUTH_R = rot(pitch=30)


def carapace():
    sc = Sculpt('shell')
    with sc.using(CARA, bone='chest', region='shell'):
        volume(sc, shell_vol())
        with sc.using(mirror=True):
            margin_teeth(sc)
            # rounded frontal teeth, typical of S. olivacea, and the inner orbital lobe
            for x in (2.3, 6.6):
                sc.ell((x, 0.3, 22.6), (2.3, 1.0, 2.6), k=0.6, tag='tooth')
            tooth(sc, (9.6, 1.0, 20.0), (10.0, 1.6, 24.4), 1.8, 1.2, k=0.8, tipr=0.45, tag='tooth')
            # heavy brow over the orbit gives the face its set
            sc.ell((13.6, 3.6, 18.6), (5.2, 2.6, 3.6), k=3.0, tag='brow', R=rot(roll=14))
        rim = smooth_path(np.array([(25, -11.8), (20.2, -16.4), (16.3, -20.8), (13.3, -22.9), (0, -23.3), (-13.3, -22.9), (-16.3, -20.8), (-20.2, -16.4), (-25, -11.8)], float), 31)
        sc.tube(np.c_[rim[:, 0], np.full(31, 0.6), rim[:, 1]], np.interp(np.linspace(0, 1, 31), [0, .2, .8, 1], [.2, 1.0, 1.0, .2]), k=0.8)
        with sc.using(mirror=True, region='under'):
            sc.tube([(11.0, -1.6, 20.6), (13.5, -2.2, 20.4), (16.6, -1.4, 19.4)], [1.0, 1.2, 0.8], k=1.8)
            tooth(sc, (11.2, -1.5, 20.5), (11.8, -0.6, 23.8), 1.2, 1.0, k=0.6, tipr=0.45)
        with sc.using(region='under'):
            # face wall carrying the epistome and mouth
            sc.ell((0, -6.0, 15.0), (14, 5.0, 6.5), k=5, e=2.4)
            sc.ell((0, -2.8, 19.6), (9.5, 2.0, 2.4), k=2.0, e=2.5)
        with sc.using(mirror=True, region='under'):
            # pterygostomial cheek line
            # raised frame beside the mouth and the line across each cheek
            fr_, fn_ = A.on_skin(sc, [(8.6, -4.5, 21), (9.2, -8, 20.5), (9.4, -11.5, 18), (8.5, -14, 14)], origin=(4, -4, 4), reach=40)
            sc.tube(fr_ - fn_ * 0.8, [0.5, 1.1, 1.1, 0.4], k=1.8)
            cheek, cn = A.on_skin(sc, [(10, -7.5, 20), (14, -8, 17.5), (19, -7.5, 13.5), (25, -5.5, 8)], origin=(8, -2, 2), reach=40)
            sc.tube(cheek - cn * 0.9, [0.5, 1.2, 1.1, 0.3], k=2.0)
    sternum(sc)
    sockets(sc)
    with sc.using(CARA):
        sc.box(MOUTH + MOUTH_R[:, 2] * 3.6, (7.6, 4.9, 4.5), bevel=2.0, k=0.8, cut=True, R=MOUTH_R)
        sc.ell(EYE_C + [0.5, 0.0, -0.6], (3.1, 2.9, 4.4), k=0.4, R=rot(roll=12), cut=True, mirror=True)
        sc.tube([EYE_ROOT + [-0.6, -0.6, -2.5], EYE_C], 2.1, k=0.5, cut=True, mirror=True)
    return sc


SEGS = [(-0.5, 0.40), (0.0, 0.415), (0.5, 0.44), (1.0, 0.475)]   # (angle from +X toward front, height)


def sternum(sc):
    """Deeper sternal body that carries him on the seat, armoured in overlapping plates."""
    with sc.using(bone='chest', region='under', tag='sternum'):
        sc.ell(CARA.p((0, -12, -3)), (0.22, 0.1, 0.16), k=0.06)
        sc.ell((0, 0.48, 0.095), (0.2, 0.13, 0.14), k=0.07)
        sc.ell((0, 0.395, 0.11), (0.15, 0.09, 0.115), k=0.05)
        with sc.using(mirror=True):
            for i, (a, y) in enumerate(SEGS):
                d = v3([np.cos(a), 0, -np.sin(a)])
                c = sc.project([v3([0, y, 0.10]) + d * [0.17, 0, 0.12]], -0.022)[0]
                sc.ell(c, (0.045, 0.036, 0.035), dir=d, k=0.01, e=2.6, tag='plate')
        # folded abdomen: a tapering run of plates from the rear margin round under the belly
        path = smooth_path(np.array([CARA.p((0, -3.5, -22.5)), (0, 0.53, 0.262), (0, 0.46, 0.245), (0, 0.38, 0.215), (0, 0.33, 0.14),
                                     (0, 0.33, 0.06), (0, 0.37, -0.01), (0, 0.43, -0.035)]), 200)
        path = sc.project(path, -0.004)
        for i in range(9):
            j = 6 + i * 22
            p, t = path[j], norm(path[j + 4] - path[j - 4])
            n = norm(np.cross([1, 0, 0], t))
            w = np.interp(i, [0, 2, 5, 8], [0.12, 0.12, 0.1, 0.05])
            sc.ell(p, (w, 0.012, 0.032), dir=t, up=n, k=0.006, e=2.8, tag='abdomen')


def sockets(sc):
    with sc.using(mirror=True, bone='chest', region='under', tag='coxa'):
        sc.ell(SHOULDER + [-0.02, 0, 0.015], (0.048, 0.045, 0.05), k=0.05)
        for L in LEGS:
            sc.ell(L[0] + [-0.01, 0, 0.01], (0.032, 0.03, 0.035), k=0.04)


# Mouth plane: right, up toward the brow, outward.
MFRAME = Frame(CARA.p(MOUTH), 0.0086, CARA.M @ MOUTH_R)


def maxillipeds():
    """Third maxillipeds: paired plates closing over the mouth."""
    sc = Sculpt('mouth')
    with sc.using(MFRAME, mirror=True):
        # ischium, long and flat
        sc.sweep([dict(p=(3.0, -6.5, -1.6), w=2.4, h=0.8, e=3), dict(p=(3.3, -3.0, -0.5), w=3.1, h=0.8, e=3.6), dict(p=(3.4, 0.8, -0.2), w=3.2, h=0.7, e=3.6)], up=(0, 0, 1), cap0=0.5, cap1=0.25)
        # merus flaring outward at its upper corner
        sc.sweep([dict(p=(3.5, 1.4, -0.3), w=3.1, h=0.65, e=3.4), dict(p=(4.2, 3.2, -0.1), w=3.7, h=0.65, e=3.4), dict(p=(5.0, 4.8, -0.4), w=2.8, h=0.55, e=3)], up=(0, 0, 1), k=0.1, cap0=0.25, cap1=0.5)
        sc.tube([(2.0, 4.0, 0.1), (0.9, 3.0, 0.6), (0.8, 0.8, 0.6)], [0.7, 0.6, 0.35], k=0.25)
        sc.sweep([dict(p=(7.2, -5.5, -1.6), w=0.8, h=0.6), dict(p=(7.8, 0.0, -0.8), w=0.75, h=0.6), dict(p=(8.4, 3.0, -0.9), w=0.5, h=0.5)], up=(0, 0, 1), k=0.15)
        sc.tube([(3.2, -5, 0.3), (3.3, -2, 0.5), (3.4, 0.3, 0.55)], [0.1, 0.3, 0.1], k=0.3, cut=True, detail=True)
    return sc


def along(a, b):
    a, b = v3(a), v3(b)
    return lambda t, off=(0, 0, 0): a + (b - a) * t + v3(off)


HINGE = v3([0, 3.0, HOLD - 6.6])      # dactyl pivot in CHELA
TIP = HOLD + 6.6


def fingers(g=1.0):
    """Fixed and movable finger paths (y, z, w, h) in CHELA."""
    h = HOLD
    fixed = [(-3.8, h - 8.0, 4.0, 3.9), (-4.5, h - 4.5, 3.3, 3.1), (-4.2, h, 2.5, 2.35), (-3.5, h + 3.0, 1.75, 1.75), (-1.9, h + 5.4, 1.0, 1.0), (-0.2, h + 6.5, 0.25, 0.25)]
    move = [(3.4, h - 7.6, 3.5, 3.3), (4.5, h - 4.5, 3.3, 3.2), (4.35, h, 2.5, 2.5), (3.6, h + 3.0, 1.75, 1.8), (1.8, h + 5.4, 1.0, 1.0), (0.3, h + 6.2, 0.25, 0.25)]
    k = lambda L: [(y, z, w * (1 if i > 3 else g), t * (1 if i > 1 else g)) for i, (y, z, w, t) in enumerate(L)]
    return k(fixed), k(move)


def cheliped(heavy=1.0):
    """Right merus, carpus and propodus."""
    sc = Sculpt('arm')
    g = heavy
    # merus
    m = along(SHOULDER, ELBOW)
    dm = norm(ELBOW - SHOULDER)
    inner = norm(np.cross(dm, [0, 1, 0]))          # toward the front-inner face
    if inner[2] > 0:
        inner = -inner
    flat = norm(np.cross(inner, dm))
    with sc.using(bone='upperArmR', region='merus'):
        st = [(-0.12, .032, .028), (0.0, .037, .032), (0.18, .04, .031), (0.3, .05, .036), (0.6, .058, .041), (0.85, .056, .042), (0.97, .05, .04)]
        sc.sweep([dict(p=m(t), w=w * g, h=h * g, e=2.3) for t, w, h in st], up=flat, cap0=0.6, cap1=0.45)
        sc.ell(m(0.2), (0.046 * g, 0.037 * g, 0.012), dir=dm, up=flat, k=0.006)   # ischium collar
        for t in (0.5, 0.68, 0.86):
            r = m(t, inner * 0.046 * g)
            tooth(sc, r, r + inner * 0.022 + dm * 0.016, 0.011, 0.009, up=flat, k=0.006, tipr=0.003, tag='spine')
        sc.ell(m(1.0, flat * 0.0), (0.053 * g, 0.044 * g, 0.014), dir=dm, up=flat, k=0.006)   # flared rim
    # carpus
    c = along(ELBOW, W)
    dc = norm(W - ELBOW)
    out = norm([1, 0.25, 0.2])
    cup = norm(np.cross(dc, out))
    with sc.using(bone='foreArmR', region='carpus'):
        with sc.group(k=0.004):
            st = [(-0.1, .034, .032), (0.1, .048, .043), (0.45, .062, .052), (0.8, .059, .049), (1.0, .052, .043)]
            sc.sweep([dict(p=c(t, out * 0.008 * np.sin(max(t, 0) * np.pi)), w=w * g, h=h * g, e=2.2) for t, w, h in st], up=cup, cap0=0.7, cap1=0.3)
            r = c(0.7, -out * 0.046 * g)
            tooth(sc, r, r - out * 0.022 + dc * 0.03, 0.013, 0.011, up=cup, k=0.008, tipr=0.003, tag='spine')
    # articular membranes fill the joints
    with sc.using(region='joint'):
        sc.ell(ELBOW, 0.039 * g, dir=dm, k=0.004, bone='foreArmR')
        sc.ell(W, 0.039 * g, k=0.004, bone='foreArmR')

    fixed, _ = fingers(g)
    with sc.using(CHELA, bone='handR', region='palm'):
        with sc.group(k=0.6):
            h0 = HOLD - 6.6
            L = h0 / 13.0
            st = [(-0.5, -0.4, 3.9, 4.5), (2.5, -0.3, 5.3, 6.5), (6.5, -0.2, 6.3, 8.1), (10.5, 0.0, 6.3, 8.5), (13.5, -0.5, 5.6, 7.8), (15.0, -1.4, 4.6, 6.1)]
            sc.sweep([dict(p=(0, y * g, z * L), w=w * g, h=h * g, e=2.15) for z, y, w, h in st], up=(0, 1, 0), cap0=0.5, cap1=0.35)
            sc.sweep([dict(p=(0, y, z), w=w, h=h, e=2.1) for y, z, w, h in fixed], up=(0, 1, 0), k=2.6, cap0=0.5, region='finger')
            # blunt tubercle above the hinge
            tooth(sc, (0, 6.5 * g, h0 - 1.5), (0, 8.0 * g, h0 + 1.4), 1.3, 1.2, up=(1, 0, 0), k=0.9, tipr=0.45, tag='spine')
            for sx in (-1, 1):
                sc.ell((sx * 3.8 * g, HINGE[1] - 0.4, HINGE[2] + 0.8), (1.7, 2.6, 2.1), k=1.4)
            sc.ell(HINGE + [0, 1.4, 2.8], (3.1 * g, 3.6, 3.5), k=0.9, cut=True)
            for dz, r in ((-3.6, 1.4), (2.4, 0.95), (3.9, 0.75)):
                z = HOLD + dz
                y = np.interp(z, [q[1] for q in fixed], [q[0] + q[3] for q in fixed])
                sc.ell((0, y - 0.25, z), (r, r, r * 0.95), k=0.45, region='tooth', tag='tooth')
    return sc


def dactyl(heavy=1.0):
    sc = Sculpt('dactyl')
    _, mv = fingers(heavy)
    with sc.using(CHELA, bone='clawR', region='finger'):
        sc.sweep([dict(p=(0, y, z), w=w, h=h, e=2.1) for y, z, w, h in mv], up=(0, 1, 0), cap0=0.8, cap1=1.0)
        sc.ell(HINGE, (3.0 * heavy, 3.2, 3.1), k=1.2)
        for dz, r in ((-3.7, 1.7), (2.3, 1.0), (3.8, 0.8)):
            z = HOLD + dz
            y = np.interp(z, [q[1] for q in mv], [q[0] - q[3] for q in mv])
            sc.ell((0, y + 0.3, z), (r * 0.95, r, r * 1.05), k=0.45, region='tooth', tag='tooth')
    return sc


def legs():
    sc = Sculpt('legs')
    with sc.using(mirror=True):
        for i, L in enumerate(LEGS):
            bones = ('thighR', 'shinR', 'footR') if i == 0 else ('legAR', 'legBR', 'legCR')
            nrm = norm(np.cross(L[1] - L[0], L[2] - L[1]))
            s = 1.2 if i == 0 else 1.12
            # coxa and basis
            a = along(L[0], L[1]); d0 = norm(L[1] - L[0])
            with sc.using(bone=bones[0], region='leg'):
                sc.sweep([dict(p=a(t), w=w * s, h=h * s, e=e) for t, w, h, e in ((-0.1, .024, .022, 2), (0.15, .024, .017, 2.4), (0.45, .033, .018, 2.6), (0.8, .031, .018, 2.6), (1.0, .024, .018, 2.4))], up=nrm, cap0=0.5, cap1=0.6)
            b = along(L[1], L[2])
            with sc.using(bone=bones[1], region='leg'):
                sc.sweep([dict(p=b(t), w=w * s, h=h * s, e=2.6) for t, w, h in ((-0.04, .021, .016), (0.2, .027, .017), (0.38, .022, .015), (0.42, .021, .014))], up=nrm, cap0=0.6, cap1=0.4)
                sc.sweep([dict(p=b(t), w=w * s, h=h * s, e=2.8) for t, w, h in ((0.38, .02, .013), (0.65, .025, .014), (1.0, .018, .012))], up=nrm, cap0=0.4, cap1=0.5, k=0.002)
            c = along(L[2], L[3]); dc = norm(L[3] - L[2]); bend = norm(np.cross(nrm, dc))
            with sc.using(bone=bones[2], region='tip'):
                sc.sweep([dict(p=c(t, bend * o), w=w * s, h=w * 0.7 * s) for t, o, w in ((-0.03, 0, .015), (0.3, .006, .016), (0.7, .006, .01), (1.0, -.006, .003))], up=nrm, cap0=0.5)
            for j, bn in ((1, bones[1]), (2, bones[2])):
                sc.ell(L[j], 0.015 * s, k=0.004, bone=bn, region='joint')
    return sc


def both(sc):
    """Mirror every shape of a right-side sculpt onto the left."""
    for o in list(sc.ops) + [d for d, _ in sc.detail]:
        if int(o[0]) not in (4, 5):
            o[3] = 1.0
    for o in sc.ops:
        if int(o[0]) in (4, 5):
            o[22] = -o[25]
    for s in sc.shapes:
        s.mirror = True
    sc._compiled = None
    return sc
