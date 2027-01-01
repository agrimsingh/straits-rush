"""Brine, an old orange mud crab (Scylla olivacea)."""
import numpy as np
from scipy.spatial import cKDTree
from ck import geo, parts as Pt
from ck.creature import Creature
from ck.rig import auto_weights
from ck.sculpt import norm, basis, smooth_path
from ck.surface import col, mix
from ck.tex import sstep, fbm, cells, sample_surface
import carapace as C
import shape as S
import outfit as O
from layout import CARA, CHELA, HOLD, LEGS, EYE_C, EYE_R, EYE_ROOT, overrides

OLIVE, DEEP, MOSS = col('#56552f'), col('#33351f'), col('#6a6638')
RUST, EMBER, BRICK = col('#a0562e'), col('#c0703a'), col('#6e3520')
PALE = col('#b59a74')


def n01(P, size, o=3, seed=0):
    """fbm stretched toward the full range."""
    return np.clip((fbm(P, size, o, seed) - 0.5) * 2.2 + 0.5, 0, 1)


def L(a, b, t):
    return a + (np.asarray(b) - a) * t


def scratches(tx, count, length=0.03, seed=7):
    """Fine wear scratches scattered over the part."""
    rng = np.random.default_rng(seed)
    t, b, _ = sample_surface(tx.src.v, tx.src.f, count, rng)
    Fc = tx.src.f[t]
    P = (tx.src.v[Fc] * b[..., None]).sum(1)
    N = norm((tx.src.n[Fc] * b[..., None]).sum(1))
    D = norm(rng.normal(size=P.shape))
    D = norm(D - N * (D * N).sum(1, keepdims=True))
    pts = []
    for p, d, n, l in zip(P, D, N, rng.uniform(0.4, 1.6, count) * length):
        u = np.linspace(-0.5, 0.5, 30)[:, None]
        pts.append(p + d * l * u + np.cross(n, d) * l * rng.uniform(-0.3, 0.3) * u ** 2)
    d = cKDTree(np.vstack(pts)).query(tx.P, distance_upper_bound=0.004)[0]
    w = max(tx.texel * 0.9, 0.0007)
    return 1 - sstep(w * 0.4, w * 1.6, d)


def chitin(tx, m=None, rough=0.3, pit=1.0, seed=0):
    """Glossy cuticle with pitting, mottling and variation in sheen."""
    m = np.ones(tx.n) if m is None else m
    sz = max(0.007, tx.texel * 4)
    c = cells(tx.P, sz, seed + 3)
    p = (1 - sstep(0.12, 0.32, c[:, 0])) * (c[:, 2] > 0.35) * pit
    c2 = cells(tx.P, sz * 3, seed + 9)
    p2 = (1 - sstep(0.1, 0.3, c2[:, 0])) * (c2[:, 2] > 0.75) * pit
    peel = n01(tx.P, 0.02, 2, seed + 1) - 0.5
    broad = n01(tx.P, 0.09, 3, seed + 2) - 0.5
    tx.height += (-0.00035 * p - 0.0007 * p2 + 0.0005 * peel) * m * pit
    tx.shade(1 - (0.3 * p + 0.35 * p2 - 0.18 * peel) * m)
    tx.occl *= 1 - 0.25 * (p + p2) * m
    tx.rough = L(tx.rough, rough + 0.14 * broad + 0.08 * peel + 0.2 * (p + p2), m)
    tx.gloss = L(tx.gloss, 0.62, m)


def scuff(tx, m, pale='#a8987a'):
    s = scratches(tx, 110)
    k = s * np.clip(m, 0, 1)
    tx.paint(pale, k, 0.3)
    tx.rough += 0.25 * k
    tx.height -= 0.0004 * k


def paint_shell(tx):
    Lc = CARA.local(tx.P)
    Q = Lc[:, [0, 2]]
    M = C.maps()
    A = np.c_[np.abs(Q[:, 0]), Q[:, 1]]
    edge = -M.at(M.d, Q)               # cm inside the outline
    rel = M.at(M.relief, Q)
    mid = (M.at(M.top, Q) + M.at(M.bot, Q)) * 0.5
    seam = Lc[:, 1] - (mid * sstep(0, 12, edge) - 2.5 * sstep(2, 14, edge))
    dors = sstep(-0.6, 0.2, seam)
    under = 1 - dors
    big, med, fine = n01(tx.P, 0.14, 3, 1), n01(tx.P, 0.045, 3, 2), n01(tx.P, 0.012, 2, 3)

    c = mix(np.broadcast_to(DEEP, (tx.n, 3)).copy(), OLIVE, sstep(0.1, 0.8, big))
    c = mix(c, MOSS, sstep(0.45, 0.9, med) * 0.55)
    c = mix(c, DEEP * 0.7, sstep(-0.1, -0.8, rel) * 0.8)
    c = mix(c, col('#70683c'), sstep(0.8, 2.0, rel) * 0.5)
    # sparse rust freckles, denser toward the front
    sp = cells(tx.P, 0.022, 5)
    fr = (1 - sstep(0.15, 0.45, sp[:, 0])) * sstep(0.55, 0.9, sp[:, 2]) * sstep(0.3, 0.7, med)
    c = mix(c, BRICK * 1.3, fr * 0.45)
    # warmer, worn margin
    rimw = 1 - sstep(0.5, 7 + 4 * med, edge)
    c = mix(c, col('#6a5230'), rimw * 0.5)
    tx.fill(c)

    # underside
    depth = sstep(0, 14, -seam)
    u = mix(np.broadcast_to(col('#4a4630'), (tx.n, 3)).copy(), col('#7a6c52'), depth * (0.6 + 0.5 * big))
    u = mix(u, col('#5c5540'), sstep(0.5, 0.9, med) * 0.5)
    # band of fine setae across the cheeks
    band = np.exp(-((Lc[:, 1] + 8.5 + 0.1 * A[:, 0]) / 1.6) ** 2) * sstep(8, 12, A[:, 0]) * sstep(0, 8, A[:, 1])
    hairn = fbm(tx.P * [6, 1, 6], 0.02, 2, 17)
    u = mix(u, col('#3e3626'), band * (0.4 + hairn) * 0.8)
    tx.fill(u, mask=under)
    tx.height += band * under * (hairn - 0.5) * 0.002
    tx.fuzz += band * under * 0.5

    # granular ridges
    for path, wdt in ((C.RIDGE, 0.7), (C.GASTRIC, 0.6), (C.FRONTAL, 0.6)):
        d, t = C.seg_dist(A, path)
        bead = 0.5 + 0.5 * np.sin(t * (140 if len(path) > 3 else 60))
        r = (1 - sstep(wdt * 0.3, wdt * 1.2, d)) * sstep(0, 0.1, t) * dors
        tx.height += r * (0.0006 + 0.0008 * bead)
        tx.paint('#8a7450', r * bead, 0.5)
    # frontal granules
    g = cells(tx.P, 0.009, 11)
    gr = (1 - sstep(0.2, 0.5, g[:, 0])) * sstep(4, 14, Q[:, 1]) * dors
    tx.height += gr * 0.0005
    tx.shade(1 + gr * 0.15)

    # pleural suture and sternal segment lines
    sut = (1 - sstep(0.0, 0.7, np.abs(seam + 1.0))) * sstep(2, 6, edge)
    tx.height -= sut * 0.002
    tx.shade(1 - 0.45 * sut)
    tx.occl *= 1 - 0.4 * sut
    abd = tx.tag('abdomen', 0.003)
    plate = tx.tag('plate', 0.004)
    low = sstep(0.62, 0.52, tx.P[:, 1]) * under
    tx.paint('#5a5040', low, 0.45)
    tx.paint('#8d7c5e', plate, 0.5)
    tx.paint(mix(np.broadcast_to(col('#6f644c'), (tx.n, 3)).copy(), col('#4c4634'), sstep(0.05, 0.25, tx.P[:, 2])), abd, 0.8)

    # mouth cavity and orbits
    mouth = S.MFRAME.local(tx.P)
    cav = (1 - sstep(6, 8, np.maximum(np.abs(mouth[:, 0]) * 0.85, np.abs(mouth[:, 1]) * 1.3))) * sstep(0.5, -0.6, mouth[:, 2]) * sstep(-8, -5, mouth[:, 2])
    eye = (1 - sstep(3, 4.5, np.linalg.norm(np.c_[np.abs(Lc[:, 0]), Lc[:, 1:]] - (EYE_C + [0, -0.5, -2]), axis=1)))
    tx.paint('#2e2420', np.maximum(cav, eye * 0.8))

    # tooth tips
    teeth = tx.tag('tooth', 0.004)
    tipw = teeth * sstep(0.0, -2.0, edge) * sstep(8, 12, A[:, 0])
    tx.paint(mix(np.broadcast_to(BRICK, (tx.n, 3)).copy(), col('#a88a68'), sstep(-1.4, -2.6, edge)), tipw, 0.7)

    chitin(tx, dors, rough=0.27, pit=1.0)
    chitin(tx, under, rough=0.42, pit=0.7, seed=20)
    # worn, duller patches on the high spots
    worn = sstep(0.55, 0.85, n01(tx.P, 0.06, 3, 8)) * sstep(0.2, 1.4, rel) * dors
    tx.paint('#7a7458', worn, 0.25)
    tx.rough += 0.15 * worn
    scuff(tx, dors * 0.9)
    tx.rough = np.minimum(tx.rough, 0.9)


def paint_arm(tx):
    P = tx.sym()
    Lc = CHELA.local(P)
    palm, fing, tth, joint = (tx.region(r, 0.004) for r in ('palm', 'finger', 'tooth', 'joint'))
    car, mer = tx.region('carpus', 0.004), tx.region('merus', 0.004)
    big, med = n01(tx.P, 0.08, 3, 4), n01(tx.P, 0.025, 3, 6)
    warp = (med - 0.5) * 0.35 + (big - 0.5) * 0.5
    up = tx.N[:, 1]

    c = mix(np.broadcast_to(RUST, (tx.n, 3)).copy(), EMBER, sstep(0.3, 0.9, big))
    # olive cap on the upper faces, breaking into mottle at its edge
    capw = sstep(0.0, 0.7, up * 0.6 + Lc[:, 1] / 14 + warp) * sstep(-2, 3, Lc[:, 0] + warp * 4)
    olive = mix(np.broadcast_to(col('#43392a'), (tx.n, 3)).copy(), col('#5e4a2e'), med)
    c = mix(c, olive, capw * sstep(3, 8, Lc[:, 2]) * palm * 0.9)
    c = mix(c, PALE, sstep(-3, -8, Lc[:, 1]) * 0.6 * palm)

    t = sstep(HOLD - 6, S.TIP, Lc[:, 2])
    fc = mix(np.broadcast_to(col('#a8542c'), (tx.n, 3)).copy(), col('#6a2a18'), sstep(0.1, 0.75, t))
    fc = mix(fc, olive, sstep(1, 6, Lc[:, 1]) * (1 - sstep(0, 0.4, t)) * 0.8)
    fc = mix(fc, col('#a88868'), sstep(0.95, 1.02, t))
    c = mix(c, fc, fing)
    arm = mix(np.broadcast_to(col('#8e5534'), (tx.n, 3)).copy(), olive, sstep(-0.3, 0.3, up + warp))
    arm = mix(arm, col('#9a8462'), sstep(-0.2, -0.8, up) * mer)
    c = mix(c, arm, np.clip(car + mer, 0, 1))
    c = mix(c, col('#9a8068'), tth)
    c = mix(c, col('#6b4a44'), joint)
    tx.fill(c)
    hard = 1 - joint
    chitin(tx, hard * (1 - tth), rough=0.28, pit=0.8, seed=30)
    tx.fill(None, rough=0.22, gloss=0.6, mask=tth)
    tx.fill(None, rough=0.6, gloss=0.4, mask=joint)
    tx.wrinkles(joint, (1, 0.3, 0.2), spacing=0.008, depth=0.0012)
    edgew = np.clip(-tx.cav * 3, 0, 1)
    tx.paint('#b08a66', edgew * hard, 0.25)
    scuff(tx, hard * 0.6, '#c9a484')


def paint_legs(tx):
    tip, joint = tx.region('tip', 0.004), tx.region('joint', 0.004)
    med = n01(tx.P, 0.03, 3, 12)
    far = sstep(-0.1, -0.4, tx.P[:, 2])
    c = mix(np.broadcast_to(col('#45432c'), (tx.n, 3)).copy(), col('#625c3a'), med * 0.6)
    c = mix(c, col('#8f6a3c'), far * 0.6)
    c = mix(c, col('#7a4a2a'), tip * 0.8)
    c = mix(c, col('#2e1c12'), tip * sstep(0.35, 0.29, tx.P[:, 1]))
    c = mix(c, col('#6b4a44'), joint)
    tx.fill(c)
    chitin(tx, 1 - joint, rough=0.32, pit=0.6, seed=40)


def paint_mouth(tx):
    Lc = S.MFRAME.local(tx.P)
    n = n01(tx.P, 0.02, 2, 5)
    c = mix(np.broadcast_to(col('#514a38'), (tx.n, 3)).copy(), col('#675d48'), n)
    c = mix(c, col('#8a4c2e'), sstep(3.5, 5.5, Lc[:, 1]) * 0.4)
    c = mix(c, col('#4a3828'), 1 - sstep(0.3, 1.8, np.abs(Lc[:, 0])))
    tx.fill(c)
    hair = 1 - sstep(0.2, 1.6, np.abs(Lc[:, 0]))
    tx.height += hair * 0.0008 * np.sin(Lc[:, 1] * 14)
    chitin(tx, None, rough=0.38, seed=50)


def paint_harness(straps):
    P = np.vstack([s.P for s in straps]); Nn = np.vstack([s.N for s in straps])
    X = np.vstack([norm(np.cross(s.N, norm(np.gradient(s.P, axis=0)))) for s in straps])
    Sx = np.concatenate([s.s for s in straps]); Wd = np.concatenate([s.w for s in straps]); pad = np.concatenate([s.pad for s in straps])
    tree = cKDTree(P)

    def paint(tx):
        brass = tx.region('brass', 0.001)
        cloth = 1 - brass
        _, i = tree.query(tx.P)
        d = tx.P - P[i]
        across = (d * X[i]).sum(1)
        T = norm(np.cross(X[i], Nn[i]))
        along = Sx[i] + (d * T).sum(1)
        fade = n01(tx.P, 0.07, 3, 3)
        c = mix(np.broadcast_to(col('#6a44aa'), (tx.n, 3)).copy(), col('#8d7aa8'), sstep(0.35, 0.95, fade) * 0.6)
        tx.fill(c)
        e = Wd[i] - np.abs(across)
        tx.paint('#2a2638', 1 - sstep(0.004, 0.006, e), 0.8)
        tx.cloth(cloth, weave=0.005, depth=0.00025, rough=0.8, fuzz=0.45, kind='twill', mottle=0.1, grime=0.6)
        tx.seam(e - 0.011, width=0.0025, depth=0.001, stitch='#b9b0a0', stitch_pitch=0.009, along=along, mask=cloth)
        q = (1 - sstep(0.0, 0.004, np.abs((along % 0.05) - 0.025))) * pad[i] * cloth
        tx.height -= q * 0.003
        tx.occl *= 1 - 0.5 * q
        tx.shade(1 - 0.3 * q)
        # salt bloom
        salt = sstep(0.6, 0.8, n01(tx.P, 0.03, 3, 77)) * cloth
        tx.paint('#b8b2b0', salt, 0.18)
        tx.fill('#9c7c48', rough=0.38 + 0.2 * fade, metal=1.0, gloss=0.5, mask=brass)
    return paint


def paint_cap(tx):
    u, v = tx.uv[:, 0], tx.uv[:, 1]
    cols, rows = 64, 26
    cu = (u * cols) % 1.0
    cv = v * rows
    side = np.abs(cu - 0.5) * 2
    stitch = np.sin((cv + side * 0.9) * 2 * np.pi) * 0.5 + 0.5
    ridge = np.sin(cu * np.pi) ** 0.7
    rib = np.cos(u * 32 * 2 * np.pi) * 0.5 + 0.5
    h = ridge * (0.5 + 0.5 * stitch)
    fz = fbm(np.c_[u * 30, v * 8, v * 0], 0.4, 3, 4)
    c = mix(np.broadcast_to(col('#1c2740'), (tx.n, 3)).copy(), col('#34456a'), h * 0.7)
    tx.fill(c * (0.85 + 0.3 * fz)[:, None], rough=0.92, fuzz=1.0, gloss=0.2)
    fold = np.exp(-((v - 0.34) / 0.025) ** 2)
    tx.height += 0.0022 * h + 0.0015 * rib
    tx.occl = (0.55 + 0.45 * h) * (0.8 + 0.2 * rib) * (1 - 0.5 * fold)
    tx.shade(1 - 0.4 * fold)
    tx.detail[:] = 1


def add_eyes(cr):
    ctr, root = CARA.p(EYE_C), CARA.p(EYE_ROOT)
    r = EYE_R * 0.01
    axis = norm(ctr - root)
    cr.bone('stalkR', 'chest', root, tip=ctr, mirror=True)
    cr.rig('stalkR', mirror=True, move=tuple(-axis * 0.045), scale=0.55)
    wt = Pt.pair_weights(cr, 'stalkR', 'stalkL')

    def stalk(l):
        n, sd = ((7, 10), (3, 6), (2, 4))[l]
        t = np.linspace(-0.3, 1.0, n)
        P = root + (ctr - root) * t[:, None]
        rad = np.interp(t, [-0.3, 0.3, 0.6, 0.85, 1.0], [0.015, 0.0135, 0.0135, 0.019, 0.019])
        return Pt.pair(geo.tube(P, rad, sides=sd))

    def pst(tx):
        v = tx.uv[:, 1]
        tx.fill(mix(np.broadcast_to(col('#3c3a2c'), (tx.n, 3)).copy(), col('#8a7c5a'), sstep(0.4, 0.95, v)), rough=0.35, gloss=0.6)
        tx.ao = 0.4 + 0.6 * sstep(0.4, 0.9, v)
    cr.add_mesh('stalks', stalk, pst, tile=(32, 48), bone=wt, ao=0)

    # Compound eye: looks forward and out, no pupil.
    g = norm([0.35, 0.1, -1.0])
    R = basis(g, (0, 1, 0))

    def eye(l):
        sg, rg = ((16, 10), (8, 5), (5, 3))[l]
        return Pt.pair(geo.sphere(r, sg, rg, 0, 2.5, scale=(1, 1, 1.08)).transform(R, ctr))

    def pe(tx):
        d = (tx.uv - 0.5) * 2
        t = np.linalg.norm(d, axis=1) * 2.5
        c = mix(np.broadcast_to(col('#1d1a17'), (tx.n, 3)).copy(), col('#0c0b0b'), 1 - sstep(0.2, 0.6, t))
        c = mix(c, col('#3d3326'), sstep(0.8, 1.5, t))
        c = mix(c, col('#8a7c5a'), sstep(1.7, 2.0, t))
        tex = fbm(np.c_[d * 20, t * 0], 0.8, 1, 3)
        tx.fill(c * (0.85 + 0.3 * tex)[:, None], rough=0.08, gloss=1.0)
        tx.ao = 1 - 0.5 * sstep(0.2, 0.7, d[:, 1])
    cr.add_mesh('eyes', eye, pe, tile=(96, 96), bone=wt, ao=0)


def add_antennae(cr):
    r = CARA.p((9.6, -1.2, 21.0))
    pts = [r, CARA.p((10.0, 0.5, 25.0)), CARA.p((11.5, 3.0, 28.5)), CARA.p((14, 5.5, 31))]
    cr.bone('antennaR', 'chest', r, tip=pts[-1], mirror=True)
    cr.rig('antennaR', mirror=True, dir=tuple(norm(pts[-1] - r)), amount=0.6, maxAngle=0.25)
    path = smooth_path(np.array(pts), 10)
    make = lambda l: Pt.pair(geo.tube(path, np.linspace(0.0028, 0.0007, 10), sides=4)) if l == 0 else None
    cr.add_mesh('antennae', make, lambda tx: tx.fill('#6a4a30', rough=0.4), tile=(8, 8), bone=Pt.pair_weights(cr, 'antennaR', 'antennaL'), ao=0, lods=(0,))


class Pts:
    def __init__(self, v):
        self.v = v


def rigid(cr, sc):
    """Each cuticle segment follows one bone."""
    return lambda V: auto_weights(cr.skel, sc, Pts(V), soft=0.0015, iters=0)


def build():
    cr = Creature('brine')
    ov = overrides()
    cr.skel.bones = [(n, p, tuple(ov.get(n, q))) for n, p, q in cr.skel.bones]
    cr.extra = dict(overrides=ov, handForward=CHELA.M[:, 2].round(4).tolist(), handThumb=CHELA.M[:, 1].round(4).tolist())
    cr.material.update(sheen=0.7, sheenColor='#c8d0ff', wrap=0.3, catchlight=0.8)
    cr.meta.update(q0=88, q1=84)

    body = S.carapace()
    hinge = CHELA.p(S.HINGE)
    cr.bone('clawR', 'handR', hinge, mirror=True)
    # rotating the forward axis toward +U opens the dactyl
    open_ax = np.cross(CHELA.M[:, 2], CHELA.M[:, 1])
    cr.rig('clawR', mirror=True, axis=tuple(open_ax), angle=0.4)
    L2 = LEGS[1]
    cr.bone('legAR', 'chest', L2[0], mirror=True)
    cr.bone('legBR', 'legAR', L2[1], mirror=True)
    cr.bone('legCR', 'legBR', L2[2], mirror=True)
    cr.bone('palpR', 'chest', S.MFRAME.p((3.5, -6, 0)), mirror=True)

    cr.refine.append(((-0.4, 0.66, -0.2), (0.4, 0.86, 0.1), 0.0022))
    cr.add_sculpt('shell', body, paint_shell, step=0.0032, bone='chest', tris=(7800, 1800, 480), texel=1.0)
    arms = S.both(S.cheliped())
    cr.add_sculpt('arms', arms, paint_arm, step=0.0022, bone=rigid(cr, arms), tris=(6500, 1400, 300), relax=2, ao=0.7)
    dac = S.both(S.dactyl())
    cr.add_sculpt('dactyls', dac, paint_arm, step=0.0018, bone=Pt.pair_weights(cr, 'clawR', 'clawL'), tris=(1500, 280, 60), ao=0.5, occluder=False)
    lg = S.legs()
    cr.add_sculpt('legs', lg, paint_legs, step=0.003, bone=rigid(cr, lg), tris=(2200, 480, 100), texel=0.6)
    cr.add_sculpt('mouth', S.maxillipeds(), paint_mouth, step=0.0013, bone=Pt.pair_weights(cr, 'palpR', 'palpL'), tris=(800, 120, 24), texel=1.3, relax=2)
    hs, straps = O.harness(body)
    cr.add_sculpt('harness', hs, paint_harness(straps), step=0.0022, bone='chest', tris=(2100, 360, 56), texel=0.9, relax=2)
    cap = O.Cap(body)
    cr.add_mesh('cap', cap.mesh, paint_cap, tile=(512, 128), bone='chest', ao=0.6)
    add_eyes(cr)
    add_antennae(cr)
    return cr
