"""Boro, Sunda pangolin (Manis javanica)."""
import numpy as np
from scipy.spatial import cKDTree
from ck.sculpt import Sculpt, Frame, norm, smooth_path
from ck import anatomy as A, body as Bd, parts as Pt, gear
from ck.mesh import merge
from ck.creature import Creature
from ck.rig import B
from ck.scales import Layout, Track, ScaleLook
from ck.surface import col, mix
from ck.tex import sstep, fbm, cells

HEAD = Frame.anatomical((0, 0.965, 0.045), scale=0.026, pitch=-10)

# at, top, bot, half width. Tip at 8.5.
SKULL = [(-6.0, 0.8, -3.6, 2.2), (-4.6, 2.1, -3.8, 3.0), (-2.5, 3.0, -3.6, 3.55), (-0.5, 3.2, -3.3, 3.6),
         (1.3, 2.85, -3.0, 3.25), (3.0, 2.1, -2.75, 2.6), (4.8, 1.2, -2.55, 1.95), (6.3, 0.4, -2.35, 1.4),
         (7.4, -0.2, -2.2, 1.08), (8.0, -0.6, -2.05, 0.86), (8.3, -0.95, -1.85, 0.55)]


def skull(sc, k=0.0):
    with sc.using(HEAD, bone='head', tag='head', region='hide', flow=tuple(HEAD.d((0, 0, -1)))):
        return sc.loft([dict(at=a, top=t, bot=b, w=w, mid=b + (t - b) * 0.45, e=2.1) for a, t, b, w in SKULL],
                       k=k / HEAD.s, cap0=0.6, cap1=0.7)


TAIL = [(0, 0.405, 0.27), (0, 0.44, 0.40), (0, 0.465, 0.48), (0, 0.545, 0.6), (0.005, 0.565, 0.72), (0.02, 0.56, 0.9), (0.045, 0.555, 1.17)]


def trunk(sc, k=0.0):
    """Pear-shaped trunk: broad low hips, hunched back, tapering into the neck. `top` faces backward."""
    st = Bd.st
    sh = sc.sweep([
        st((0, 0.39, 0.19), 0.17, top=0.08, bot=0.12, e=2.3),
        st((0, 0.46, 0.18), 0.215, top=0.135, bot=0.165, e=2.3),
        st((0, 0.56, 0.18), 0.23, top=0.16, bot=0.185, e=2.2),
        st((0, 0.66, 0.2), 0.2, top=0.165, bot=0.155, e=2.2),
        st((0, 0.75, 0.215), 0.172, top=0.16, bot=0.125, e=2.1),
        st((0, 0.82, 0.215), 0.15, top=0.15, bot=0.11, e=2.1),
        st((0, 0.88, 0.205), 0.125, top=0.125, bot=0.105, e=2.1),
        st((0, 0.915, 0.19), 0.1, top=0.1, bot=0.09, e=2.1),
    ], up=(0, 0, 1), k=k, cap0=0.4, cap1=0.6, bone=['hips', 'spine', 'chest', 'neck'], tag='trunk', region='hide')
    kw = dict(bone=['neck', 'head'], tag='trunk', region='hide')
    sc.ell((0, 0.885, 0.2), (0.128, 0.115, 0.13), k=0.08, **kw)
    sc.ell(HEAD.p((0, -1.0, -3.6)), (4.2 * HEAD.s, 4.0 * HEAD.s, 4.2 * HEAD.s), R=HEAD.R, k=0.06, **kw)
    sc.ell(HEAD.p((0, -3.2, -2.6)), (3.6 * HEAD.s, 3.0 * HEAD.s, 3.8 * HEAD.s), R=HEAD.R, k=0.09, **kw)
    return sh


def arms(sc, k=0.06):
    return Bd.limb(sc, B['upperArmR'], B['foreArmR'], B['handR'], (0.068, 0.058, 0.04), bones=['upperArmR', 'foreArmR'],
                   k=k, into=(-0.06, 0.04, 0.01), stop=0.97, region='hide', tag='arm', bulge=0.08, up=(1, 0, 0.3))


def legs(sc, k=0.07):
    return Bd.limb(sc, B['thighR'], B['shinR'], B['footR'], (0.095, 0.072, 0.05), bones=['thighR', 'shinR'],
                   k=k, into=(-0.03, 0.02, 0.04), region='hide', tag='leg', bulge=0.08)


def posture(cr):
    cr.joint('chest', (0, 0.67, 0.2))
    cr.joint('neck', (0, 0.8, 0.19))
    cr.joint('head', (0, 0.9, 0.14))
    cr.joint('clavicleR', (0.06, 0.75, 0.17))
    cr.joint('upperArmR', (0.2, 0.72, 0.15))
    cr.joint('foreArmR', (0.3, 0.565, -0.01))
    cr.joint('thighR', (0.12, 0.40, 0.13))
    cr.joint('shinR', (0.17, 0.44, -0.2))
    cr.joint('footR', (0.14, 0.26, -0.55))


def core(sc, cr):
    trunk(sc)
    skull(sc, 0.05)
    with sc.using(region='hide'):
        Bd.tail(cr, sc, [0.11, 0.11, 0.115, 0.135, 0.135, 0.1, 0.05, 0.018], [0.068, 0.068, 0.064, 0.06, 0.056, 0.045, 0.03, 0.014],
                path=TAIL, k=0.05, root=(0, 0.41, 0.18), e=2.3)


def face(sc, cr):
    with sc.using(HEAD, bone='head', region='hide', flow=tuple(HEAD.d((0, 0, -1)))):
        with sc.using(mirror=True, tag='head'):
            sc.ell((1.9, -0.3, 0.4), (1.5, 1.6, 2.4), k=2.0, dir=(-0.3, 0, 1))       # masseter
            sc.ell((0.4, -1.3, 7.75), (0.42, 0.48, 0.6), k=0.9)                      # nose wing
        sc.sweep([((0, -2.6, 0.5), 2.2, 0.9), ((0, -2.35, 4.0), 1.4, 0.6), ((0, -2.05, 7.1), 0.62, 0.34)], k=0.7, tag='head')
        eye = A.eye(sc, (2.9, -0.1, 1.9), 0.5, A.aim(58, 6), cast=(-1, -0.1, -0.3), depth=0.6, width=1.0, upper=0.68, lower=0.62,
                    roll=4, lid=0.3, socket=0.35, crease=0.12, region='hide',
                    iris='#3a2618', iris_outer='#140c08', sclera='#241812', iris_size=0.95, pupil=0.6)
        with sc.using(mirror=True):
            hole, hn = A.on_skin(sc, [(3.5, 0.0, -1.3)], toward=(-1, 0, 0.1))
            e = hole[0]
            A.ridge(sc, [e + [0, 0.75, 0.25], e + [0, 0.5, -0.35], e + [0, -0.1, -0.55], e + [0, -0.7, -0.4]], [0.1, 0.26, 0.26, 0.1],
                    k=0.5, toward=(-1, 0, 0), tag='head', sink=0.55)
            sc.ell(e + [0.1, 0, 0.05], (0.3, 0.42, 0.22), k=0.3, cut=True)
            A.groove(sc, [(0.45, -1.3, 10), (0.65, -1.4, 10), (0.8, -1.55, 10)], [0.1, 0.14, 0.07], k=0.12, lift=0.3, toward=(-0.5, 0, -1))
        lip, _ = A.on_skin(sc, [(0.25, -1.92, 8.2), (0.8, -1.95, 7.6), (1.3, -2.0, 6.8), (1.7, -2.03, 6.0), (2.0, -1.98, 5.4)], origin=(0, -1.5, 5.5))
        jaw = A.jaw(cr, sc, (0, -1.5, 1.0), lip, open=0.2, reach=1.6, front=(0, -1.92, 8.3))
    return eye, jaw, e


LEATHER, CANVAS, BRASS = '#6B4A32', '#6aa6c9', '#c9a24a'

LOOK = ScaleLook('#55422f', '#8a6c4c', '#bba383', '#5a4a39', '#20170f', point=0.5, blunt=0.3, chips=0.5, relief=1.0,
                 striae=5, striae_depth=0.09, rough=0.38, wear=0.6, dirt=0.4, vary=0.12)


def local(P):
    L = HEAD.local(P); L[:, 0] = np.abs(L[:, 0]); return L


def armour(eye, ear):
    """Approximate distance (head units) into the scaled part of the head."""
    eL = HEAD.local(eye.center)

    def f(P):
        x, y, z = local(P).T
        edge = np.interp(z, [-8, -6, -4.5, -2.8, -1.3, 0.2, 1.9, 4, 6.5, 8], [-14, -12, -8, -2.6, 0.6, 0.75, 0.7, 0.25, -0.4, 0.5])
        d = y - edge
        d = np.minimum(d, (6.8 - z))
        d = np.minimum(d, np.linalg.norm((local(P) - eL) * [0.6, 1, 0.8], axis=1) - 1.05)
        d = np.minimum(d, np.linalg.norm((local(P) - ear) * [0.6, 1, 1.1], axis=1) - 0.95)
        return np.maximum(d, -8 - y)
    return f


def armor_layout(sc, eye, ear):
    c_sc, a_sc, l_sc = Sculpt('c'), Sculpt('a'), Sculpt('l')
    core(c_sc, Creature.scratch()); arms(a_sc); legs(l_sc)
    head_cover = armour(eye, ear)

    head_run = [HEAD.p((0, -1.3, 8.2)), HEAD.p((0, -0.9, 5)), HEAD.p((0, -0.3, 1.5)), HEAD.p((0, -0.5, -2.5)), ]
    tb = Track(c_sc, [*head_run, (0, 0.91, 0.2), (0, 0.84, 0.22), (0, 0.72, 0.22), (0, 0.58, 0.2), (0, 0.47, 0.2), (0, 0.38, 0.2)],
               [HEAD.d((0, 1, 0))] * 3 + [(0, 1, 0.6), (0, 0.6, 1), (0, 0.3, 1), (0, 0.1, 1), (0, 0, 1), (0, -0.1, 1), (0, -0.1, 1)], reach=0.36, n=160)
    tail_path = np.array([(0, 0.45, 0.25), *TAIL[1:], (0.047, 0.555, 1.19)])
    tt = Track(c_sc, tail_path, (0, 1, 0), reach=0.25, n=120)

    lay = Layout(3)
    knots = lambda tr, pts: [float(tr.coords(np.reshape(p, (1, 3)))[0][0]) for p in pts]
    kp = knots(tb, [HEAD.p((0, 0, 7)), HEAD.p((0, 0, 4)), HEAD.p((0, 0, 0)), (0, 0.92, 0.2), (0, 0.83, 0.215), (0, 0.7, 0.215), (0, 0.55, 0.2), (0, 0.4, 0.2)])
    size_b = lambda t: float(np.interp(t, kp, [0.022, 0.026, 0.032, 0.045, 0.062, 0.08, 0.084, 0.07]))
    span_b = lambda t: float(np.interp(t, kp, [60, 80, 105, 140, 138, 140, 132, 150]))

    kt = knots(tt, [(0, 0.44, 0.3), (0, 0.5, 0.5), (0, 0.56, 0.75), (0, 0.56, 1.0), (0, 0.56, 1.18)])
    size_t = lambda t: float(np.interp(t, kt, [0.056, 0.06, 0.072, 0.052, 0.026]))

    lay.wrap(tt, size_t, name='tail', span=180, chevron=0.1, snap=sc, s0=0.08, s1=0.985, keel=1.1, bias=-0.6, measure=30, stretch=0.2)
    lay.wrap(tb, size_b, name='back', span=span_b, chevron=0.3, flank=0.8, snap=sc, s0=kp[0], s1=0.97, stretch=0.3,
             keep=lambda P, N: (head_cover(P) > -0.15) & ((a_sc.dist(P, margin=0.1) > -0.012) | (P[:, 1] > 0.7)) & (l_sc.dist(P, margin=0.1) > -0.012),
             bias=0.4, measure=40)

    s, e, w = B['upperArmR'], B['foreArmR'], B['handR']
    du, dl = norm(e - s), norm(w - e)
    at = Track(a_sc, [s - du * 0.07, s + (e - s) * 0.5, e - du * 0.03, e + dl * 0.03, e + (w - e) * 0.6, w - dl * 0.01], (1, 0.35, -0.1), reach=0.15)
    lay.wrap(at, [0.062, 0.06, 0.054, 0.048, 0.044], name='arm', span=180, chevron=0.12, snap=sc, mirror=True, s0=0.02, s1=0.82, keel=1.2, stretch=1.0, avoid=0.3,
             keep=lambda P, N: c_sc.dist(P, margin=0.1) > -0.03, bias=0.0, measure=0)
    h, k, f = B['thighR'], B['shinR'], B['footR']
    lt = Track(l_sc, [h, (h + k) / 2, k, (k + f) / 2, f], [(0.6, 1, 0), (0.6, 1, 0), (0.5, 0.8, -0.5), (0.5, 0.6, -0.8), (0.4, 0.6, -0.8)], reach=0.18)
    lay.wrap(lt, [0.066, 0.062, 0.056, 0.048, 0.04], name='leg', span=[100, 120, 150, 180, 180], chevron=0.1, snap=sc, mirror=True, s0=0.15, s1=0.97, stretch=0.6,
             keel=1.2, avoid=0.4, keep=lambda P, N: c_sc.dist(P, margin=0.1) > -0.015, measure=0)
    return lay, dict(cover=head_cover)


def build():
    cr = Creature('boro')
    cr.meta.update(q1=72)
    cr.material.update(sheen=0.35, sheenColor='#ffe6c8', wrap=0.15, catchlight=1.0)
    posture(cr)
    sc = Sculpt('body')
    core(sc, cr)
    cr.rig('tail0', amount=0.5, maxAngle=0.08, stiffness=0.7)
    arms(sc); legs(sc)
    eye, jaw, ear = face(sc, cr)
    with sc.using(region='glove'):
        Bd.hand(sc, size=1.2, curl=175, cuff=0.06, rigged=cr)
    with sc.using(region='hide'):
        toes = Bd.foot(sc, length=0.14, width=0.056, thick=0.04, toes=4)
    guards(sc)

    cr.detail_zone(HEAD.p((0, -1.0, 2.0)), 0.2, step=0.0016, share=0.4, tex_share=0.28)
    cr.refine.append(((0.12, 0.55, -0.31), (0.25, 0.69, -0.15), 0.0025))
    cr.refine.append(((-0.25, 0.55, -0.31), (-0.12, 0.69, -0.15), 0.0025))

    lay, T = armor_layout(sc, eye, ear)
    torso = Sculpt('torso'); trunk(torso)
    H = harness_lines(torso)

    eL = HEAD.local(eye.center)

    def paint(tx):
        glove = tx.region('glove', 0.0015)
        guard = tx.region('guard', 0.0015)
        hide = np.clip(1 - glove - guard, 0, 1)
        Q = tx.sym()
        L = tx.local(HEAD)
        x, y, z = L.T
        n1, n2 = tx.noise(0.06, 3, 1), tx.noise(0.015, 2, 2)
        headness = sstep(-9, -4, y) * sstep(-8, -5, z)

        # ---- bare skin
        skin = mix(np.broadcast_to(col('#a08676'), (tx.n, 3)).copy(), col('#8c7064'), sstep(0.35, 0.65, n1) * 0.7)
        skin = mix(skin, col('#b09a8a'), 0.5 * sstep(-0.2, -0.9, tx.N[:, 1]))
        tx.fill(skin, rough=0.58, gloss=0.4)
        cover = T['cover'](tx.P)
        near = sstep(-2.0, 0.0, cover) * headness
        tx.paint('#6e5546', near, 0.6)
        spots = cells(tx.P, 0.009, 4)
        tx.paint('#4d3a30', (spots[:, 2] > 0.6) * sstep(0.4, 0.2, spots[:, 0]) * sstep(1, 4, z) * headness, 0.55)
        de = np.linalg.norm(L - eL, axis=1)
        tx.paint('#6b4f43', sstep(1.5, 0.7, de), 0.5)
        tx.pores(hide, size=0.004, depth=0.00025, dark=0.08)
        rings = np.sin((de + (n2 - 0.5) * 0.3) * 22) * sstep(1.6, 0.8, de) * (1 - sstep(0.75, 0.6, de))
        tx.height += rings * 0.00015
        tx.wrinkles(hide * (1 - headness) * 0.5, (0, 1, 0.2), 0.025, 0.0005)
        tx.wrinkles(headness * sstep(-1.5, -2.8, y) * sstep(6, 3, z), (0, 0.2, 1), 0.012, 0.0005, seed=6)
        # sparse pale hairs on throat and belly
        tx.flow = norm(np.where((headness > 0.5)[:, None], HEAD.d((0, -0.3, -1)), [0, -1, 0.1]))
        keep_h = tx.height.copy()
        tx.fur(hide * (1 - sstep(5, 7, z)), length=0.016, density=0.1, contrast=0.07, tip=0.04, depth=0.15, clump=0.0, rough=0.65, fuzz=0.35, jitter=0.2)
        tx.height = keep_h
        # nose
        nose = sstep(7.6, 8.1, z - 0.5 * (y + 1.3) ** 2 + (n2 - 0.5) * 0.3) * (1 - sstep(-1.75, -1.9, y)) * headness
        tx.fill('#6b544c', rough=0.34, gloss=0.6, fuzz=0, mask=nose * 0.9)
        tx.height *= 1 - 0.5 * nose
        tx.pores(nose, size=0.003, depth=0.00015, dark=0.15, seed=9)
        tx.occl *= 1 - 0.7 * sstep(0.1, 0.5, tx.cav) * nose
        tx.paint('#2b211c', sstep(0.1, 0.5, tx.cav) * nose, 0.7)
        # eye rim, ear, mouth
        rim = sstep(0.68, 0.56, de)
        tx.fill('#3a2a24', rough=0.4, gloss=0.5, fuzz=0, mask=rim)
        tx.grad *= (1 - rim)[:, None]; tx.height *= 1 - rim
        dear = np.linalg.norm((L - ear - [0, 0, 0.05]) * [0.7, 0.8, 1.3], axis=1)
        tx.paint('#3e2a25', sstep(0.5, 0.2, dear), 0.85)
        tx.paint('#3e2c27', np.clip(jaw.lip_mask(tx, 0.22) * 1.6, 0, 1), 0.85)
        # feet darker
        foot = tx.tag('foot', 0.01)
        tx.paint('#5e4a3e', foot, 0.6)

        # ---- scales
        tint = np.ones((tx.n, 3))
        low = sstep(0.45, 0.25, tx.P[:, 1])
        tint *= (1 - 0.15 * low)[:, None]
        lay.bake(tx, hide, LOOK, tint)
        # contact shade under straps
        for P in H['lines']:
            dsh = cKDTree(P).query(tx.P)[0]
            k = 1 - sstep(0.03, 0.06, dsh)
            tx.occl *= 1 - 0.6 * k; tx.shade(1 - 0.3 * k)
        for c in (H['pouch'], H['pouch'] * [-1, 1, 1]):
            k = 1 - sstep(0.05, 0.11, np.linalg.norm(tx.P - c, axis=1))
            tx.occl *= 1 - 0.6 * k

        # ---- leather
        gl = glove.copy()
        tx.fill('#3a2c23', rough=0.6, mask=gl)
        tx.cloth(gl, kind='leather', weave=0.006, depth=0.0002, rough=0.6, fuzz=0.08)
        d = norm(B['foreArmR'] - B['handR'])
        along = (Q - B['handR']) @ d
        tx.fill(LEATHER, rough=0.5, mask=guard)
        tx.cloth(guard, kind='leather', weave=0.008, depth=0.0003, rough=0.52, fuzz=0.05, mottle=0.14)
        tx.paint('#8a6a4c', guard * np.maximum(sstep(0.012, 0.0, np.abs(along - GUARD[0])), sstep(0.012, 0.0, np.abs(along - GUARD[1]))), 0.6)
        tx.wrinkles(guard * 0.6, d, 0.02, 0.0008)
        radial = Q - B['handR'] - along[:, None] * d
        th = np.arctan2(radial[:, 1], radial[:, 0]) * 0.05
        for a in (GUARD[0] + 0.012, GUARD[1] - 0.012):
            st = (1 - sstep(0.001, 0.002, np.abs(along - a))) * (np.sin(th * 700) > 0) * guard
            tx.paint('#b9a07c', st, 0.8)
        band = (1 - sstep(0.008, 0.0095, np.abs(along - np.mean(GUARD)))) * guard
        tx.paint('#3f2a1c', band, 0.9); tx.height += band * 0.002

    cr.add_sculpt('body', sc, paint, step=0.004, skin_iters=10)
    jaw.add(cr)
    Pt.eyes(cr, eye, lid_color='#7a5c4e', look_limit=0.1)
    Pt.claws(cr, merge([Pt.claw_mesh(p, d, 0.03 if i in (1, 2) else 0.022, 0.008, bend=0.35, sides=6, seg=3) for i, (p, d) in enumerate(toes)]),
             color='#5c4a3a', tip='#b5a184')

    # a dozen real plates on the hump and along the tail edges
    tl, bk = lay.select('tail'), lay.select('back')
    C = lay.centers

    def nearest(group, p):
        return int(group[np.argmin(np.linalg.norm(C[group] - p, axis=1))])
    rims = []
    for yy, zz, xx in ((1.0, 0.3, 0.07), (0.92, 0.35, 0.06)):
        for sg in (1, -1):
            rims.append(nearest(bk, [sg * xx, yy, zz]))
    edge = tl[(np.abs(lay.ang[tl]) > 75) & (np.abs(lay.ang[tl]) < 110)]
    for zz in (0.72, 0.84, 0.96, 1.07):
        for sg in (1, -1):
            cand = edge[np.sign(C[edge, 0] - 0.02) == sg]
            rims.append(cand[np.argmin(np.abs(C[cand, 2] - zz))])

    def splay(i, D, N):
        if i in tlset:
            o = np.sign(C[i, 0] - 0.02)
            return norm(D + [0.2 * o, 0, 0]), norm(N + [0, 0.4, 0])
        return D, N
    tlset = set(tl.tolist())
    lay.rims(cr, rims, LOOK, lift=0.16, grow=1.2, fold=0.25, pitch=splay)
    harness(cr, torso, H)
    return cr


GUARD = (0.02, 0.12)


def guards(sc):
    """Leather wrist guards around both forearms."""
    e, w = B['foreArmR'], B['handR']
    d = norm(e - w)
    a, b = GUARD
    sc.sweep([Bd.st(w + d * a, 0.05, 0.047, e=2.4), Bd.st(w + d * (a + b) / 2, 0.058, 0.055, e=2.4), Bd.st(w + d * b, 0.068, 0.064, e=2.4)],
             cap0=0.2, cap1=0.2, k=0.004, mirror=True, bone='foreArmR', region='guard', tag='guard')


BELT_Y = 0.555
AX = (0, 0.6, 0.19)


def harness_lines(core):
    """Shoulder straps that drop down the chest and cross over the back, joined to a belt."""
    def around(pairs):
        th, y = np.radians([p[0] for p in pairs]), np.array([p[1] for p in pairs])
        return gear.on_body(core, AX, th, y)

    # right chest -> over the right shoulder -> across the back -> left hip
    front = around([(27, BELT_Y - 0.04), (28, 0.64), (32, 0.73), (40, 0.8)])
    top, _ = core.raycast([(0.33, 1.15, 0.13), (0.36, 1.15, 0.22)], norm((-0.62, -1, 0)))
    back = around([(130, 0.83), (155, 0.8), (180, 0.765), (205, 0.69), (224, BELT_Y - 0.01)])
    P, N = gear.fitted_path(core, np.vstack([front, top, back]), 57, 0.004, relax=12)
    belt_pts, _ = gear.ring(core, (0, BELT_Y, 0.19), (0, 1, -0.12), n=64, offset=0.0, reach=0.4)
    BP = smooth_path(np.vstack([belt_pts, belt_pts[:1]]), 65)[:-1]
    BN = norm(core.grad(BP, h=0.01))
    i = np.argmin(np.abs(BP[:, 0] - 0.175) + (BP[:, 2] > 0.16))
    pc = BP[i] + [0, 0.005, 0]
    return dict(P=P, N=N, BP=BP, BN=BN, lines=[P, P * [-1, 1, 1], belt_pts], pouch=pc, pn=norm(BN[i] * [1, 0, 1]))


def canvas(tx, along, across):
    """Faded, creased waxed canvas. along/across in metres."""
    Q = np.c_[along, across, along * 0]
    n = fbm(Q, 0.05, 3, 3)
    cr_ = fbm(np.c_[along * 1.0, across * 0.45, along * 0 + 3], 0.035, 2, 8, True)
    weave = np.sin(along * 1100) * np.sin(across * 1100)
    c = mix(np.broadcast_to(col(CANVAS), (tx.n, 3)).copy(), col('#a9c6d6'), sstep(0.35, 0.7, n) * 0.55 + sstep(0.75, 0.95, cr_) * 0.35)
    c *= (0.95 + 0.06 * weave)[:, None]
    tx.fill(c, rough=0.62 + 0.15 * (n - 0.5), fuzz=0.15, gloss=0.35)
    tx.height += (cr_ - 0.6) * 0.0025 + weave * 0.00012


def harness(cr, core, H):
    P, N, BP, BN = H['P'], H['N'], H['BP'], H['BN']
    W = 0.048
    LEN = np.linalg.norm(np.diff(P, axis=0), axis=1).sum()
    tiles = 4
    seg = LEN / tiles

    def straps(l):
        if l == 2:
            return Pt.pair(gear.webbing(P[::7], N[::7], W * 1.15, 0.01, cols=2, sink=0.012, lift=0.012))
        st, cols, tl = (1, 3, tiles) if l == 0 else (5, 2, 2)
        Q, M = P[::st], N[::st]
        over = 0.007 * sstep(0.12, 0.02, np.abs(Q[:, 0]))
        a = gear.webbing(Q, M, W, 0.007, sc=core, cols=cols, tiles=tl, lift=0.002)
        b = gear.webbing(Q, M, W, 0.007, sc=core, cols=cols, tiles=tl, lift=0.002 + over).mirrored()
        k = 1 if l == 0 else 4
        belt = gear.webbing(BP[::k], BN[::k], 0.052, 0.008, closed=True, sc=core, cols=cols, tiles=6 if l == 0 else 3, lift=0.006)
        return merge([a, b, belt])

    def paint_strap(tx):
        u, v = tx.uv[:, 0], tx.uv[:, 1]
        al, ac = v * seg, u * W
        canvas(tx, al, ac)
        e = np.minimum(ac, W - ac)
        tx.shade(0.75 + 0.25 * sstep(0.0, 0.004, e))
        tx.paint('#b4c7cf', (1 - sstep(0.002, 0.007, e)) * sstep(0.4, 0.6, fbm(np.c_[al, ac, al * 0], 0.02, 2, 5)), 0.5)
        st = (1 - sstep(0.0008, 0.0016, np.abs(e - 0.007))) * sstep(-0.2, 0.3, np.sin(al / (seg / 24) * 2 * np.pi))
        tx.paint('#d8cfb8', st, 0.85)
        tx.height += st * 0.0005 - (1 - sstep(0, 0.004, e)) * 0.001
    cr.add_mesh('straps', straps, paint_strap, tile=(40, 224), bone='skin', ao=0.7)

    # buckles on the chest and belt
    j = 11
    R = gear.frame_at(N[j], P[j - 1] - P[j + 1])
    bc = P[j] + N[j] * 0.017
    f = np.argmin(BP[:, 2])
    Rb = gear.frame_at(BN[f] * [0, 0.3, 1] + [0, 0, -0.5], (1, 0, 0))
    fc = BP[f] + Rb[:, 2] * 0.022
    # cross patch where straps meet on the back
    xj = np.argmin(np.abs(P[:, 0]) + (P[:, 2] < 0.2))
    Rx = np.stack([[np.sqrt(.5), np.sqrt(.5), 0], [-np.sqrt(.5), np.sqrt(.5), 0], [0, 0, 1.0]], 1)
    xc = P[xj] + [0, 0, 0.02]; xc[0] = 0

    def hardware(l):
        n, s, bar = (3, 6, True) if l == 0 else (2, 3, False)
        chest = gear.buckle(bc, R, W / 2 + 0.005, 0.022, 0.0045, n, s, bar)
        return merge([Pt.pair(chest), gear.buckle(fc, Rb, 0.032, 0.034, 0.0055, n, s, bar)])

    def brass(tx):
        tx.fill(BRASS, rough=0.34, metal=1.0)
        tx.ao[:] = 0.85
    cr.add_mesh('buckles', hardware, brass, tile=(8, 8), bone='skin', ao=0, lods=(0, 1))

    # pouches and the leather patch
    pc, pn = H['pouch'], H['pn']
    Rp = gear.frame_at(pn, (0, 1, 0))
    c0 = pc + pn * 0.026 + [0, -0.01, 0]
    g = Sculpt('pouch')
    with g.using(mirror=True, bone='spine'):
        g.box(c0, (0.055, 0.058, 0.024), 0.018, R=Rp, region='canvas')
        g.ell(c0 + Rp[:, 2] * 0.004 - Rp[:, 1] * 0.012, (0.056, 0.05, 0.031), R=Rp, k=0.02, region='canvas')
        g.box(c0 + Rp[:, 1] * 0.03 + Rp[:, 2] * 0.008, (0.06, 0.036, 0.029), 0.014, R=Rp, k=0.004, region='flap')
        g.box(c0 + Rp[:, 2] * 0.036 + Rp[:, 1] * 0.0, (0.011, 0.03, 0.005), 0.003, R=Rp, k=0.002, region='tab')
        g.cyl(c0 + Rp[:, 2] * 0.042 - Rp[:, 1] * 0.015, 0.008, 0.003, 0.002, axis=Rp[:, 2], region='stud', k=0.001)
    g.box(xc, (0.04, 0.04, 0.008), 0.007, R=Rx, region='patch', bone='chest')
    for a in (-1, 1):
        for b in (-1, 1):
            g.cyl(xc + Rx @ [a * 0.024, b * 0.024, 0.009], 0.0065, 0.003, 0.002, axis=(0, 0, 1), region='stud', k=0.001, bone='chest')

    def paint_pouch(tx):
        Q = tx.sym() - c0
        Lq = Q @ Rp
        canvas(tx, Lq[:, 1] + Lq[:, 2] * 0.7, Lq[:, 0])
        flap = tx.region('flap')
        tx.shade(1 - 0.25 * flap)
        edge = np.minimum(0.06 - np.abs(Lq[:, 0]), Lq[:, 1] + 0.006)
        st = (1 - sstep(0.001, 0.0025, np.abs(edge - 0.01))) * (np.sin((Lq[:, 0] + Lq[:, 1]) * 600) > 0) * flap * (Lq[:, 2] > 0.02)
        tx.paint('#d8cfb8', st, 0.8)
        tx.paint('#4c463c', sstep(-0.02, -0.065, Lq[:, 1]), 0.4)
        lea = np.clip(tx.region('tab') + tx.region('patch'), 0, 1)
        tx.fill(LEATHER, mask=lea)
        tx.cloth(lea, kind='leather', weave=0.006, rough=0.5, fuzz=0.05)
        Lx = (tx.P - xc) @ Rx
        ex = 0.04 - np.maximum(np.abs(Lx[:, 0]), np.abs(Lx[:, 1]))
        tx.paint('#b9a07c', (1 - sstep(0.001, 0.0022, np.abs(ex - 0.008))) * (np.sin((Lx[:, 0] + Lx[:, 1]) * 700) > 0) * tx.region('patch'), 0.8)
        stud = tx.region('stud')
        tx.fill(BRASS, rough=0.32, metal=1.0, fuzz=0, gloss=0.5, mask=stud)
        tx.height *= 1 - stud
    cr.add_sculpt('pouches', g, paint_pouch, step=0.0025, tris=(1600, 240, 0), lods=(0, 1), texel=1.3, relax=1, ao=0.8)
