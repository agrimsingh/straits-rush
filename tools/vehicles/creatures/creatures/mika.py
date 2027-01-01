"""Mika, smooth-coated otter (Lutrogale perspicillata)."""
import numpy as np
from ck.sculpt import Sculpt, Frame, norm, spline, smooth_path
from ck import anatomy as A, body as Bd, parts as Pt, geo, gear
from ck.mesh import merge, Mesh
from ck.creature import Creature, Part
from ck.rig import B, chain_weights
from ck.surface import col, mix, stroke, line_dist, solid
from ck.tex import sstep, fbm

# Head units: ~1 cm; (right, up, forward). Origin in the middle of the cranium.
HEAD = Frame.anatomical((0, 1.025, 0.12), scale=0.0142, pitch=-5)

MOUTH = [(0.0, -3.08, 10.6), (0.9, -3.2, 10.5), (1.9, -3.36, 10.0), (2.9, -3.48, 9.1), (3.7, -3.52, 8.0), (4.3, -3.48, 7.0)]
COLLAR_C, COLLAR_N = np.array([0, 0.9, 0.175]), norm((0, 1, 0.25))


def S(at, top, bot, w, e=2.2, **kw):
    return dict(at=at, top=top, bot=bot, w=w, e=e, mid=-1.0 - np.clip(-at - 4, 0, 9) * 0.3, **kw)


def neck(sc):
    k = HEAD.s
    sc.sweep([Bd.st((0, 0.76, 0.195), 0.13, 0.105), Bd.st((0, 0.84, 0.19), 0.115, 0.102),
              Bd.st(HEAD.p((0, -8.5, -4.6)), 7.6 * k, 7.0 * k), Bd.st(HEAD.p((0, -5.5, -4.0)), 6.8 * k, 6.2 * k),
              Bd.st(HEAD.p((0, -2.8, -3.2)), 6.0 * k, 5.2 * k)],
             up=(0, 0, -1), k=0.04, bone=['chest', 'neck', 'head'], tag='neck', region='fur', flow=(0, -1, 0.3))


def head(sc):
    with sc.using(HEAD, bone='head', region='fur', flow=(0, -0.3, 1)):
        sc.loft([
            S(-8.0, -0.8, -3.4, 2.0),
            S(-7.0, 2.1, -4.6, 4.2),
            S(-4.8, 3.9, -5.2, 6.0),
            S(-1.8, 4.75, -5.3, 7.0, 2.2),
            S(1.2, 4.85, -5.1, 7.1, 2.25),
            S(3.6, 4.45, -4.8, 6.7, 2.3),
            S(5.4, 3.85, -4.45, 6.1, 2.4),
            S(6.9, 3.2, -4.1, 5.4, 2.45),
            S(8.1, 2.5, -3.7, 4.75, 2.5),
            S(9.0, 1.75, -3.3, 4.0, 2.5),
            S(9.6, 1.0, -2.8, 3.0, 2.4),
            S(9.95, 0.3, -2.3, 2.0, 2.3),
        ], cap0=0.8, cap1=0.6, k=3.6, tag='skull')
        sc.ell((0, -5.5, -1.0), (5.2, 3.2, 4.9), k=3.2, bone=['neck', 'head'])
        sc.ell((0, -3.4, -7.0), (5.0, 4.6, 3.6), k=5.0, bone=['neck', 'head'])
        with sc.using(mirror=True):
            # cheeks
            sc.ell((4.5, -2.1, 2.0), (2.4, 2.6, 4.1), k=3.0, dir=(-0.25, 0.0, 1), tag='cheek')
            # whisker pads
            sc.ell((1.9, -1.85, 8.05), (2.4, 1.6, 2.3), k=1.9, dir=(-0.4, -0.08, 1), tag='pad')
        sc.sweep([((0, -4.1, 2.5), 3.9, 1.5), ((0, -4.15, 5.8), 3.1, 1.25), ((0, -3.95, 8.0), 2.15, 1.0)], k=1.6, tag='jaw')

        eyes = A.eye(sc, (3.25, 1.35, 6.6), 0.9, A.aim(26, 10), cast=(-0.4, -0.3, -1), depth=0.62,
                     width=0.97, upper=0.52, lower=0.56, roll=10, lid=0.18, socket=0.5, crease=0.1,
                     iris='#4a2b18', iris_outer='#1a0e08', sclera='#1e140e', iris_size=0.85, pupil=0.55)
        with sc.using(mirror=True):
            mouth, _ = A.on_skin(sc, MOUTH, origin=(0, -2.0, 4.5))
            A.groove(sc, MOUTH, [0.1, 0.13, 0.15, 0.13, 0.04], k=0.4, origin=(0, -2.0, 4.5))
        A.groove(sc, [(0, -2.0, 11), (0, -2.5, 11), (0, -3.05, 10.6)], [0.04, 0.06, 0.09], k=0.6, toward=(0, 0, -1))
    return eyes, mouth


def ears(sc):
    with sc.using(HEAD, bone='earR', region='fur', mirror=True):
        p, n = A.on_skin(sc, [(6.5, 0.8, -1.9)], origin=(0, 0.3, -1.9))
        base = p[0]
        up = norm((0.75, 0.45, -0.75))
        face = norm((0.8, 0.0, 0.8))
        c = base + up * 0.45 + [0.15, 0, 0]
        z = norm(face - up * (face @ up))
        R = np.stack([norm(np.cross(up, z)), up, z], 1)
        sc.ell(c, (1.65, 1.35, 0.6), R=R, k=1.0, tag='ear')
        sc.ell(c - z * 0.45 - up * 0.3, (1.3, 1.2, 0.7), R=R, k=0.9, tag='ear')
        sc.ell(c + z * 0.6 + up * 0.25, (1.1, 0.85, 0.5), R=R, k=0.35, cut=True)
        return base, c, up, z


def nose(body):
    sc = Sculpt('nose')
    with body.using(HEAD):
        tip = body.hit((0, -0.4, 30), (0, 0, -1))
    with sc.using(HEAD, bone='head', region='nose'):
        f = tip[2] - 1.0
        y = -0.3
        # broad rhinarium with a peaked top edge (diagnostic for Lutrogale)
        sc.loft([dict(at=f - 1.6, top=y + 1.7, bot=y - 0.8, w=1.1, mid=y + 0.4, e=2.2, pinch=0.8),
                 dict(at=f - 0.2, top=y + 1.35, bot=y - 1.2, w=1.9, mid=y - 0.1, e=2.4, pinch=0.8),
                 dict(at=f + 0.5, top=y + 1.05, bot=y - 1.2, w=1.85, mid=y - 0.2, e=2.4, pinch=0.65)],
                cap0=0.6, cap1=0.65)
        with sc.using(mirror=True):
            sc.ell((1.15, y - 0.3, f + 0.65), (0.8, 0.75, 0.6), k=1.0)
            A.groove(sc, [(0.75, y - 0.35, f + 2), (1.1, y - 0.4, f + 2), (1.4, y - 0.6, f + 2)], [0.14, 0.18, 0.08], k=0.12, lift=0.5, toward=(-0.3, 0, -1))
        sc.tube([(0, y - 0.75, f + 1.45), (0, y - 1.5, f + 0.95)], [0.05, 0.09], k=0.3, cut=True)
    return sc


def build():
    cr = Creature('mika')
    cr.material.update(sheen=0.8, sheenColor='#ffe9d2', wrap=0.5)
    sc = Sculpt('body')

    with sc.using(region='suit'):
        Bd.torso(sc, hip=(0.165, 0.125), waist=(0.155, 0.132), chest=(0.158, 0.122), shoulder=(0.14, 0.105), belly=0.022, e=2.2)
        Bd.muscles(sc, chest=(0.158, 0.122), amount=0.8)
        Bd.arm(sc, r=(0.055, 0.045, 0.035), k=0.05, stop=0.93)
        Bd.leg(sc, r=(0.08, 0.06, 0.042), k=0.05)
        with sc.group(k=0.03):
            sc.sweep([Bd.st((0, 0.76, 0.195), 0.135, 0.11), Bd.st((0, 0.84, 0.19), 0.12, 0.107), Bd.st(HEAD.p((0, -8.5, -4.6)), 7.6 * HEAD.s + 0.005, 7.0 * HEAD.s + 0.005), Bd.st((0, 0.97, 0.17), 0.09, 0.09)],
                     up=(0, 0, -1), bone=['chest', 'neck'], tag='collar')
            sc.plane(COLLAR_C + [0, -0.022, 0], COLLAR_N, k=0.006)
    neck(sc)
    eye, mouth = head(sc)
    ebase, ecen, eup, eface = ears(sc)
    cr.bone('earR', 'head', HEAD.p(ebase), tip=HEAD.p(ecen + eup * 1.5), mirror=True)
    cr.rig('earR', mirror=True, dir=tuple(norm(HEAD.d(eup))), amount=0.8)

    with sc.using(region='glove'):
        Bd.hand(sc, size=1.12, cuff=0.01)
    with sc.using(region='paw'):
        toes = Bd.foot(sc, length=0.15, width=0.05, thick=0.035, toes=4)
    with sc.using(region='fur'):
        Bd.tail(cr, sc, [0.1, 0.115, 0.11, 0.095, 0.075, 0.05, 0.022], [0.075, 0.075, 0.062, 0.05, 0.038, 0.028, 0.015],
                k=0.05, root=(0, 0.4, 0.22), e=2.1)
    cr.rig('tail0', amount=0.6, maxAngle=0.12)

    cr.detail_zone(HEAD.p((0, -1.5, 1.0)), 0.17, step=0.0015, share=0.5, tex_share=0.45)

    cr.refine.append(((0.13, 0.56, -0.3), (0.24, 0.68, -0.16), 0.0022))
    cr.refine.append(((-0.24, 0.56, -0.3), (-0.13, 0.68, -0.16), 0.0022))

    nose_sc = nose(sc)
    # seat the nose by carving the skin behind it
    sc.include(nose_sc, k=0.002, cut=True, inflate=-0.0015)
    eyeL = HEAD.local(eye.center)
    wroots, wdirs, wlen = whisker_layout(sc)

    def paint(tx):
        fur = tx.region('fur', 0.0015)
        suit = tx.region('suit', 0.0015)
        glove = tx.region('glove', 0.0015)
        paw = tx.region('paw', 0.0015)
        L = tx.local(HEAD)
        is_head = sstep(0.8, 0.85, tx.P[:, 1])
        # ---------------- fur colour
        brown, deep, cream = col('#5c4332'), col('#45322a'), col('#bba98f')
        x, y, z = L[:, 0], L[:, 1], L[:, 2]
        var = tx.noise(0.05, 3, 1)
        jit = (tx.noise(0.02, 3, 2) - 0.5) * 1.0 + (tx.noise(0.003, 2, 3) - 0.5) * 0.5
        base = mix(np.broadcast_to(deep, (tx.n, 3)).copy(), brown, sstep(0.2, 0.7, var) * 0.6 + 0.4)
        base = mix(base, deep, sstep(2, 5, y) * 0.5)
        zs = [-6, -4, -2, 0, 2, 4, 6, 8, 11]
        ys = [-10, -7, -4.2, -2.6, -1.7, -1.0, -0.8, -0.9, -1.0]
        edge = np.interp(z, zs, ys)
        pale = sstep(1.3, -1.5, y - edge + jit) * sstep(-6, -3, z + jit)
        # throat bib
        ang = np.arctan2(x, z + 4.0)
        bib = sstep(1.3, 0.75, ang + jit * 0.12) * sstep(-3, -6.5, y)
        pale = np.maximum(pale, bib) * is_head
        mask = stroke(L, [(2.5, 1.2, 7.6), (2.7, 0.0, 9.0), (3.1, -1.3, 9.6)], [1.1, 1.0, 0.7], 0.9)
        pale = pale * (1 - 0.65 * mask)
        pale_c = mix(np.broadcast_to(cream, (tx.n, 3)), col('#9c8670'), sstep(0.3, 0.8, tx.noise(0.03, 2, 8)) * 0.4 + sstep(-8, -14, y) * 0.4)
        c = mix(base, pale_c, pale * 0.92)
        # tail underside a little lighter
        c = mix(c, col('#7a624d'), (1 - is_head) * sstep(-0.2, -0.8, tx.N[:, 1]) * 0.6)
        tx.fill(c)
        # fur flow on the head: backward from the nose, down the throat
        src = np.array([0, -0.5, 13])
        fl = norm((L - src) * [0.7, 0.8, 1.0] + [0, -3.5, -3] + np.c_[(tx.noise(0.08, 1, 40) - .5) * 4, (tx.noise(0.08, 1, 41) - .5) * 4, 0 * x])
        fl = norm(fl * (1 - sstep(-4, -9, y))[:, None] + np.array([0.12, -1, -0.4]) * sstep(-4, -9, y)[:, None])
        fl[tx.P[:, 0] < 0, 0] *= -1
        tx.flow = norm(mix(tx.flow, HEAD.d(fl), is_head))
        length = 1.0 + 0.2 * sstep(-5, -10, y) - 0.35 * sstep(6, 10, z) * (1 - sstep(5, 9, -y))
        L0 = np.where(is_head > 0.5, length, 2.6)
        tx.fur(fur, length=0.02, depth=0.6, clump=0.45, clump_len=0.034, contrast=0.17, tip=0.04, density=1.3,
               rough=0.6, rough_var=0.05, fuzz=0.85, gloss=0.28, scale=L0, jitter=0.045)
        # damp patches
        damp = sstep(0.45, 0.65, tx.noise(0.06, 2, 12)) * fur * (1 - pale * 0.5)
        tx.rough -= 0.07 * damp
        tx.shade(1 - 0.1 * damp)
        # eye rims
        de = np.linalg.norm(L - eyeL, axis=1)
        rim = sstep(1.3, 1.08, de)
        tx.fill('#1c1410', rough=0.4, fuzz=0.1, gloss=0.5, mask=rim)
        tx.paint('#33251c', sstep(1.9, 1.2, de) * (1 - rim), 0.35)
        tx.grad *= (1 - rim)[:, None]
        # lips and ear cavity
        dm, tm = line_dist(L, mouth)
        tx.paint('#4e3a31', sstep(0.3, 0.08, dm) * sstep(1.0, 0.7, tm), 0.75)
        dc = np.linalg.norm(L - (ecen + eface * 0.15 + eup * 0.25), axis=1)
        tx.paint('#2e201a', sstep(1.3, 0.7, dc), 0.75)
        tx.paint('#8c7663', sstep(1.2, 1.8, dc) * tx.tag('ear', 0.003), 0.25)
        # whisker follicles
        S_ = tx.sym()
        dw = np.min([np.linalg.norm(S_ - r, axis=1) for r in wroots[:12]], axis=0)
        tx.shade(1 - 0.4 * sstep(0.0016, 0.0007, dw) * fur)
        paint_suit(tx, suit, glove, paw)

    cr.add_sculpt('body', sc, paint, step=0.004)

    def paint_nose(tx):
        tx.fill('#33241f', rough=0.36, gloss=0.5)
        tx.paint('#4d382f', sstep(0.3, 0.8, tx.N[:, 1]) * 0.6)
        tx.pores(size=0.0018, depth=0.00012, dark=0.22)
        tx.shade(1 - 0.8 * sstep(0.1, 0.5, tx.cav))
    cr.add_sculpt('nose', nose_sc, paint_nose, step=0.0007, tris=(700, 80, 40), texel=4, relax=2, ao=0.6)

    Pt.eyes(cr, eye, lid_color='#4a3628', look_limit=0.12)
    Pt.whiskers(cr, wroots, wdirs, wlen, radius=0.0005, droop=0.22, sweep_back=0.25, color='#b9b0a2', tip='#ddd6ca')
    Pt.claws(cr, merge([Pt.claw_mesh(p, d, 0.016, 0.0045, bend=0.3, sides=5, seg=3) for p, d in toes]), color='#3b302a', tip='#9a8b7a')
    goggles(cr, sc)
    kerchief(cr, sc)
    return cr


def whisker_layout(sc):
    rng = np.random.default_rng(7)
    pts, dirs, lens = [], [], []
    for row in range(4):
        for i in range(4 - (row == 3)):
            t = i / 3
            pts.append((2.6 + 1.4 * t, -2.4 - row * 0.36 - t * 0.2 + t * (1 - row / 3) * 1.1, 10.3 - t * 1.8))
            dirs.append(A.aim(62 + 30 * t + rng.normal(0, 4), 8 - row * 11 + rng.normal(0, 4)))
            lens.append(1.1 * (0.03 + 0.045 * t + 0.008 * (row % 3)) * rng.uniform(0.85, 1.1))
    with sc.using(HEAD):
        P, _ = A.on_skin(sc, pts, origin=(0, -1.5, 4.5))
        Q, _ = A.on_skin(sc, [(5.2, -3.4, 4.6), (5.4, -3.8, 4.0), (5.0, -3.0, 5.2)], origin=(0, -0.5, 2))
    D2 = [A.aim(100, -15), A.aim(105, -30), A.aim(95, -5)]
    roots = HEAD.p(np.concatenate([P, Q]))
    return roots, HEAD.d(np.array(dirs + D2)), np.r_[lens, 0.045, 0.04, 0.035]


TEAL, TEAL_D, SAND, WHITE, INK = '#11716f', '#0c4446', '#a89a80', '#c9c4b8', '#22272a'


def paint_suit(tx, suit, glove, paw):
    Q = tx.sym()
    x, y, z = Q[:, 0], Q[:, 1], Q[:, 2]
    AP = [B['clavicleR'] + [0.08, 0, 0], B['foreArmR'], B['handR']]
    LP = [B['thighR'], B['shinR'], B['footR']]
    a_d, _ = line_dist(Q, AP)
    l_d, _ = line_dist(Q, LP)
    # smooth cylindrical coordinates along each limb
    def along(pts, ref):
        pts = np.array(pts)
        cur = smooth_path(pts, 40)
        seg = np.linalg.norm(np.diff(cur, axis=0), axis=1); acc = np.r_[0, np.cumsum(seg)]
        _, tt = line_dist(Q, cur[::3])
        s_ = tt * acc[-1]
        C = np.stack([np.interp(s_, acc, cur[:, i]) for i in range(3)], 1)
        T = norm(np.stack([np.interp(s_ + 0.02, acc, cur[:, i]) - np.interp(s_ - 0.02, acc, cur[:, i]) for i in range(3)], 1))
        U = norm(ref - T * (T @ ref)[:, None])
        W = np.cross(T, U)
        R_ = Q - C
        th = np.arctan2((R_ * W).sum(1), (R_ * U).sum(1))
        return s_, th
    idx = np.nonzero(suit > 0.01)[0]
    Qf, Q = Q, Q[idx]
    coords = (*along(AP, np.array([1.0, 0.5, 0.1])), *along(LP, np.array([1.0, 0.0, 0.0])))
    Q = Qf
    aa, ta, al, tl = np.zeros((4, tx.n))
    for dst, v in zip((aa, ta, al, tl), coords):
        dst[idx] = v

    # raglan seam plane through the armpit
    du = norm(B['foreArmR'] - B['upperArmR'])
    rn = norm(du * 0.6 + np.array([0.8, 0.1, 0]))
    d_arm = np.maximum(-((Q - (B['upperArmR'] + [-0.012, 0.0, 0])) @ rn) + 2.0 * (z - 0.17) ** 2, a_d - 0.11)
    d_arm = np.where(aa > 0.15, a_d - 0.1, d_arm)
    d_leg = np.maximum(l_d - 0.11, (z - 0.06) + 0.6 * (0.1 - x) * (z > 0))
    d_leg = np.maximum(np.where(al > 0.2, -1.0, d_leg), l_d - 0.12)
    arm = (1 - sstep(-0.0015, 0.0015, d_arm)) * suit
    leg = (1 - sstep(-0.0015, 0.0015, d_leg)) * suit
    core = np.clip(suit - arm - leg, 0, 1)
    inn = lambda d: sstep(-0.0012, 0.0012, d)
    tx.fill(TEAL, rough=0.75, mask=suit)
    front = z < 0.19

    # torso panels: z-offset boundaries curve with the body
    zc = 0.185 + 0.03 * np.sin((y - 0.45) * 8)
    flank = np.minimum(0.05 + 0.015 * np.sin((y - 0.3) * 9) - np.abs(z - zc), (x - 0.11) * 1.5)
    flank = np.minimum(flank, 0.69 - y - 0.4 * np.abs(z - zc))
    yoke = y - (0.70 + (0.4 * x) * (1 - sstep(0.12, 0.26, z)) + (0.05 - 0.3 * x) * sstep(0.12, 0.26, z))
    belly = np.minimum(y - 0.44, 0.565 - y + 0.2 * x)
    belly = np.minimum(belly, 0.085 - x - 0.1 * np.abs(y - 0.5))
    belly = np.minimum(belly, 0.15 - z)
    tx.paint(SAND, inn(flank) * core)
    tx.paint(TEAL_D, inn(yoke) * core)
    tx.paint(TEAL_D, inn(belly) * core)
    back = (z > 0.2).astype(float)
    tx.paint(WHITE, inn(0.008 - x) * core * back * inn(-yoke))
    tx.paint(SAND, inn(0.022 - np.abs(x - 0.06)) * core * back * inn(yoke - 0.02) * inn(0.83 - y))
    # limbs: arc-length distances around the limb
    ra_, rl_ = 0.048, 0.065
    arm_p = (0.55 - 0.25 * sstep(0.1, 0.4, aa) - np.abs(ta - 0.15 * np.sin(aa * 10))) * ra_
    forearm = aa - (0.3 + 0.02 * np.cos(ta))
    cuffa = aa - 0.5
    tx.paint(TEAL_D, inn(forearm) * arm)
    tx.paint(SAND, inn(arm_p) * arm)
    tx.paint(INK, inn(cuffa) * arm)
    leg_p = (0.6 - 0.2 * sstep(0.3, 0.7, al) - np.abs(tl + 0.2 * np.sin(al * 8))) * rl_
    leg_lo = al - (0.47 - 0.04 * np.cos(tl))
    knee = 0.075 - np.hypot((al - 0.41) * 0.9, (tl + 1.5708) * rl_)
    cuffl = al - 0.76
    tx.paint(TEAL_D, inn(leg_lo) * leg)
    tx.paint(SAND, inn(leg_p) * leg)
    tx.paint('#2c3a3b', inn(knee) * leg)
    tx.paint(INK, inn(cuffl) * leg)

    tx.cloth(suit, kind='neoprene', weave=0.004, depth=0.00025, rough=0.8, fuzz=0.22, mottle=0.08, grime=0.5)
    tx.fill(None, gloss=0.2, mask=suit)
    for d, m, al_ in ((flank, core, None), (yoke, core, None), (belly, core, None), (d_arm, suit, None), (d_leg, suit * (al < 0.3), None),
                      (arm_p, arm * inn(-cuffa), aa), (forearm, arm, None), (cuffa, arm, None),
                      (leg_p, leg * inn(-knee), al), (leg_lo, leg * inn(-knee), None), (knee, leg, None), (cuffl, leg, None)):
        if np.any(m):
            tx.seam(d, width=0.003, depth=0.0014, stitch='#4d5555', along=al_, stitch_pitch=0.008, mask=m)
    tx.wrinkles(arm * sstep(0.07, 0.0, np.abs(aa - 0.27)) * 0.8 + arm * sstep(0.42, 0.52, aa) * 0.5, B['handR'] - B['foreArmR'], 0.02, 0.0012)
    tx.wrinkles(leg * sstep(0.2, 0.0, al) * 0.8 + core * sstep(0.6, 0.45, y) * 0.8, (0, 1, 0.4), 0.03, 0.0014)
    tx.wrinkles(leg * sstep(0.08, 0, np.abs(al - 0.42)) * sstep(0, 1, np.sin(tl)) + leg * sstep(0.65, 0.76, al), B['footR'] - B['shinR'], 0.022, 0.0012, seed=9)
    tx.wrinkles(core * sstep(0.1, 0.16, x) * sstep(0.6, 0.7, y) * 0.6, (0.3, 1, 0), 0.025, 0.001, seed=11)
    zipm = core * (front) * inn(y - 0.56)
    tx.seam(x, width=0.004, depth=0.0012, stitch=None, tape=INK, mask=zipm)
    tx.paint('#6c7172', inn(0.002 - x) * zipm * (np.sin(y * 900) > -0.3))

    tx.fill('#2a2d2f', rough=0.6, mask=glove)
    tx.cloth(glove, kind='leather', weave=0.005, depth=0.00015, rough=0.62, fuzz=0.1)
    tx.paint(TEAL_D, tx.tag('cuff', 0.002) * glove)

    tx.fill('#3d2f28', rough=0.55, mask=paw)
    tx.pores(paw, size=0.005, depth=0.0002, dark=0.12)


# ------------------------------------------------------------------ goggles
def goggles(cr, sc):
    with sc.using(HEAD):
        p, n = A.on_skin(sc, [(2.85, 4.2, 4.3)], origin=(0, 0.0, 1.5))
    C0, nrm = HEAD.p(p[0]), norm(HEAD.d(n[0]))
    Z = norm(nrm + HEAD.d((0.0, 0.0, 0.1)))
    X = norm(np.cross((0, 1, 0), Z))
    Y = norm(np.cross(Z, X))
    R = np.stack([X, Y, Z], 1)
    out = 1 if X[0] > 0 else -1
    C = C0 + nrm * 0.001
    hw, hh = 0.025, 0.0165

    def outline(k, s=1.0):
        th = np.linspace(0, 2 * np.pi, k, endpoint=False)
        u, v = np.cos(th), np.sin(th)
        u2 = u * out  # +1 at the temple
        h = hh * (0.82 + 0.22 * np.cos((u2 - 0.3) * 1.6))
        return np.c_[u * hw, v * h + 0.0015 * u2] * s

    def place(O, depth):
        O = np.asarray(O, float)
        L = np.c_[O.reshape(-1, 2), np.broadcast_to(depth, O.shape[:-1]).ravel()]
        return (L @ R.T + C).reshape(*O.shape[:-1], 3)

    def cup(l):
        k = 28 if l == 0 else 10
        O = outline(k)
        prof = ([(0.93, 0.006), (0.97, 0.0095), (1.04, 0.0105), (1.1, 0.008), (1.1, 0.003), (1.03, 0.0), (1.1, -0.006), (1.15, -0.02)]
                if l == 0 else [(0.93, 0.007), (1.05, 0.0105), (1.1, 0.003), (1.12, -0.02)])
        G = np.stack([place(O * s, d) for s, d in prof])
        m = geo.grid(G, True)
        i = (len(prof) - 2) * (k + 1)
        if m.n[i] @ (m.v[i] - C) < 0:
            m.f = m.f[:, ::-1].copy(); m.n = -m.n
        a = place([[-out * hw, 0.0]], 0.004)[0]
        mid = a * [0, 1, 1]
        q, _ = sc.raycast([mid + [0, 0.1, -0.05]], (0, -1, 0.5))
        mid = q[0] + sc.grad(q)[0] * 0.003
        bridge = geo.tube(spline([a * [-1, 1, 1], mid, a], 7 if l == 0 else 3), 0.003, flat=0.7, up=nrm * [0, 1, 1], sides=6 if l == 0 else 3, caps=(True, True))
        bridge.uv = bridge.uv * [1, 0.2] + [0, 0.75]
        if l > 0:
            m.uv = m.uv * [1, 0.4] + [0, 0.5]
        return merge([Pt.pair(m), bridge])

    def lens(l):
        k = (24, 10, 6)[l]
        O = outline(k, 1.0 if l < 2 else 1.1)
        rs = [0.0, 0.55, 0.85, 1.0] if l == 0 else [0.0, 0.7, 1.0] if l == 1 else [0.0, 1.0]
        G = np.stack([place(O * r, 0.007 + 0.004 * (1 - r * r)) for r in rs])
        m = geo.grid(G, True)
        if m.n[-1] @ Z < 0:
            m.f = m.f[:, ::-1].copy(); m.n = -m.n
        m.n[:k + 1] = Z
        return Pt.pair(m)

    def paint_cup(tx):
        v = tx.uv[:, 1]
        tx.fill('#26292c', rough=0.45)
        tx.fill('#c9c3b5', rough=0.3, mask=sstep(0.0, 0.1, v) * (1 - sstep(0.42, 0.5, v)))

    def paint_lens(tx):
        v = tx.uv[:, 1]
        g = np.sin(tx.uv[:, 0] * 2 * np.pi) * v
        tx.fill(mix(np.broadcast_to(col('#2b5a66'), (tx.n, 3)), col('#a8652c'), sstep(0.6, -0.8, g * out)), rough=0.07, metal=0.85, gloss=0.8)

    cr.add_mesh('goggle_cups', cup, paint_cup, tile=(8, 32), lods=(0, 1))
    cr.add_mesh('goggle_lens', lens, paint_lens, tile=(32, 16), ao=0)

    a = HEAD.local(place([[out * (hw + 0.001), 0.0]], 0.001)[0])
    ctrl = smooth_path([a, (5.4, 3.7, 1.5), (6.0, 3.7, -2.4), (5.3, 3.2, -5.8), (3.2, 2.6, -8.3), (0, 2.4, -9.2)], 14)
    with sc.using(HEAD):
        P, N = A.on_skin(sc, ctrl[1:], origin=(0, -1.5, -1.0), reach=20)
    P = np.vstack([a, P + N * 0.08])
    W = HEAD.p(P); W[-1, 0] = 0
    path = np.vstack([W, W[-2::-1] * [-1, 1, 1]])

    def straps(l):
        Q = path if l == 0 else path[::2]
        Nn = norm(Q - HEAD.p((0, -1.5, -1.0)))
        prof = [(-1, 0.25), (1, 0.25), (1, -0.2), (-1, -0.2)]
        return geo.tube(Q, 0.0055, up=Nn, profile=prof)
    cr.add_mesh('goggle_strap', straps, solid('#26292c', rough=0.45), tile=(8, 8), lods=(0, 1))


# ------------------------------------------------------------------ kerchief
def folded(u, freq, phase=0.0):
    """Cloth fold profile in -1..1: irregular."""
    return 0.6 * np.sin((u * freq + phase) * 2 * np.pi) + 0.4 * np.sin((u * freq * 2.3 + phase * 1.7) * 2 * np.pi)


def kerchief(cr, sc):
    ax = norm((0, 1, 0.25))
    c = COLLAR_C + np.array([0, -0.018, 0.0])
    KA = 0.45  # knot angle, radians from front toward +X

    side = np.array([1.0, 0, 0]); fw = norm(np.cross(side, ax))
    if fw[2] > 0:
        fw = -fw

    def on_neck(th, h, off=0.0):
        """Surface points around the neck; th=0 front, +th toward +X."""
        th, h = np.broadcast_arrays(np.asarray(th, float), np.asarray(h, float))
        D = np.sin(th)[..., None] * side + np.cos(th)[..., None] * fw
        O = c + ax * h[..., None]
        P, ok = sc.raycast((O + D * 0.16).reshape(-1, 3), -D.reshape(-1, 3), tmax=0.16)
        N = sc.grad(P, h=0.006)
        return (P + N * off).reshape(*th.shape, 3), N.reshape(*th.shape, 3)

    sag = lambda th: -0.008 * np.clip(np.cos(th - 0.2), 0, 1) ** 2 + 0.003 * np.sin(th * 2 + 1)
    knot, kn = on_neck(KA, sag(KA) - 0.004, 0.016)
    kn = norm(kn)

    def band(rows, cols):
        th = np.linspace(-np.pi, np.pi, cols, endpoint=False)
        v = np.linspace(0, 1, rows)[:, None]
        near = np.exp(-((th - KA + np.pi) % (2 * np.pi) - np.pi) ** 2 / 0.25)
        width = (0.034 + 0.022 * np.clip(np.cos(th - 0.2), 0, 1)) * (1 - 0.45 * near)
        h = sag(th) + (0.5 - v) * width
        P, N = on_neck(th[None], h, -0.002)
        env = np.sin(np.pi * v) ** 0.8
        # spiral folds of gathered cloth
        f1 = np.sin(2 * np.pi * (v * 1.6 + th[None] / (2 * np.pi) * 5))
        f2 = np.sin(2 * np.pi * (v * 2.7 - th[None] / (2 * np.pi) * 3 + 0.3))
        roll = 0.5 + 0.5 * np.cos(2 * np.pi * (v * 2.0 - 0.5 + 0.25 * np.sin(th[None] * 2)))
        puff = 0.002 + env * (0.006 + 0.004 * np.clip(np.cos(th), 0, 1)) + env * (0.0035 * roll + 0.0015 * f1 + 0.0006 * f2)
        return P + N * puff[..., None], N

    def hang(top, tip, rows=13, cols=21, lift=0.004, amp=0.011, freq=3.5):
        u = np.linspace(-1, 1, cols)
        v = np.linspace(0, 1, rows)[:, None]
        mid = top.mean(0)
        G = top[None] + ((tip + (top - mid) * 0.06) - top)[None] * v[..., None]
        G = sc.project(G.reshape(-1, 3), offset=lift, iters=16).reshape(G.shape)
        for _ in range(3):
            G[1:-1, 1:-1] = 0.5 * G[1:-1, 1:-1] + 0.125 * (G[:-2, 1:-1] + G[2:, 1:-1] + G[1:-1, :-2] + G[1:-1, 2:])
            G = gear.drape(sc, G, lift)
        N = sc.grad(G.reshape(-1, 3), h=0.01, margin=0.1).reshape(G.shape)
        env = np.sin(np.pi * np.clip(v * 0.85 + 0.1, 0, 1))
        # gathered folds fanning down from the band, edges curling
        f = folded(u * 0.5 + 0.1 * v, freq, 0.3)
        curl = 0.004 * np.abs(u) ** 3 * v
        hem = 0.0025 * (v > 0.99)
        return G + N * ((0.5 + 0.5 * f) * amp * env + 0.003 * env + curl + hem)[..., None], N

    u21 = np.linspace(-1, 1, 21)
    ths = 0.05 + u21 * 1.35
    top, _ = on_neck(ths, sag(ths) - 0.008, 0.003)
    tip = top[10] + np.array([-0.02, -0.12, -0.02])
    BG, BN = hang(top, tip)

    end = knot + np.array([0.045, -0.1, -0.03])
    kx = norm(np.cross(kn, end - knot))
    widths = np.interp(np.linspace(0, 1, 11), [0, 0.3, 0.6, 0.85, 1], [0.007, 0.016, 0.019, 0.013, 0.001])
    ctr = knot + (end - knot) * np.linspace(0, 1, 11)[:, None] + kx * 0.01 * np.sin(np.linspace(0, 3, 11))[:, None]
    ctr = sc.project(ctr, offset=0.022, iters=16)
    ctr[:2] = [knot, (knot + ctr[2]) / 2 + kn * 0.006]
    uu = np.linspace(-1, 1, 7)[None, :, None]
    vv = np.linspace(0, 1, 11)[:, None, None]
    TN = np.broadcast_to(sc.grad(ctr, h=0.01)[:, None], (11, 7, 3))
    TG = ctr[:, None] + kx * uu * widths[:, None, None] - TN * (uu ** 2) * 0.005 + TN * 0.002 * np.sin(uu * 3 + vv * 4)
    TG = gear.drape(sc, TG, 0.018)
    names = cr.chain('cloth', 'chest', [ctr[0], ctr[4], ctr[7]], tip=ctr[10])
    cr.rig('cloth0', amount=0.35, maxAngle=0.12)

    bands = [band(9, 48), band(4, 16)]

    def facing(G, N, closed=False):
        m = geo.grid(G, closed)
        if (m.n.reshape(len(G), -1, 3)[:, :G.shape[1]] * N).sum() < 0:
            m = geo.grid(G, closed, flip=True)
        return m

    def both(m, th=0.0015):
        b = m.copy(); b.f = b.f[:, ::-1].copy(); b.v = b.v - b.n * th; b.n = -b.n
        return merge([m, b])

    RK = np.stack([kx, np.cross(kn, kx), kn], 1)
    cache = {}

    def make(l):
        if l > 1:
            return None
        G, N = bands[l]
        bnd = facing(G, N, True)
        bnd.uv = bnd.uv * [1, 0.3]
        sl = (slice(None), slice(None)) if l == 0 else (slice(None, None, 3), slice(None, None, 4))
        bib = both(facing(BG[sl], BN[sl])); bib.uv = bib.uv * [1, 0.4] + [0, 0.32]
        sl = (slice(None), slice(None)) if l == 0 else (slice(None, None, 2), slice(None, None, 3))
        fl = both(facing(TG[sl], TN[sl]))
        fl.uv = np.c_[fl.uv[:, 0] * 0.5, 0.74 + fl.uv[:, 1] * 0.26]
        km = geo.sphere(1, 14 if l == 0 else 6, 9 if l == 0 else 4, 0, np.pi, scale=(0.018, 0.013, 0.011))
        v = km.v
        pinch = 1 + 0.12 * np.sin(v[:, 0] * 400 + v[:, 1] * 150) - 0.2 * np.exp(-((v[:, 0] + v[:, 1] * 0.6) / 0.005) ** 2)
        km.v = v * np.c_[np.ones(len(v)), pinch, pinch] @ RK.T + knot
        km.n = None; km.normals()
        km.uv = km.uv * [0.45, 0.26] + [0.55, 0.74]
        ms = [bnd, bib, fl, km]
        cache[sum(len(q.v) for q in ms)] = np.concatenate([np.full(len(q.v), j) for j, q in enumerate(ms)])
        return merge(ms)

    host = Part('k', None, make=True, bone='skin')

    def weights(V):
        seg = cache[len(V)]
        W = cr.weights(host, Mesh(V, np.zeros((0, 3), int)))
        ci = cr.skel.index('chest')
        kw_ = cr.weights(host, Mesh(knot[None], np.zeros((0, 3), int)))[0]
        W[seg == 1, ci] += 0.5
        W[seg == 3] = kw_
        tl = seg == 2
        W[tl] = 0
        cw = chain_weights(cr.skel, V[tl], names)
        for j, n in enumerate(names):
            W[tl, cr.skel.index(n)] = cw[:, j]
        return W / W.sum(1, keepdims=True)

    def paint(tx):
        u, v = tx.uv[:, 0], tx.uv[:, 1]
        tx.fill('#c8c0ae')
        tx.cloth(kind='plain', weave=0.004, depth=0.00015, rough=0.9, fuzz=0.55, mottle=0.06)
        tx.gloss[:] = 0.12
        bv = (v > 0.31) & (v < 0.73)
        tv = (v > 0.73) & (u < 0.52)
        e = np.minimum(u, 1 - u)
        te = np.minimum(u * 2, 1 - u * 2)
        tx.paint(TEAL, ((bv & (np.abs(e - 0.045) < 0.012)) | (tv & (np.abs(te - 0.16) < 0.04))).astype(float), 0.8)
        # fine creases
        crease = fbm(np.c_[u * 14, v * 5, u * 0], 1.0, 2, 4, True)
        tx.height += (crease - 0.7) * 0.003
        tx.occl *= 0.85 + 0.2 * crease
        band_edge = np.where(v < 0.31, np.minimum(v, 0.3 - v), 1)
        tx.occl *= 0.55 + 0.35 * sstep(0, 0.1, band_edge)
        tx.occl *= np.where(bv, 0.6 + 0.4 * sstep(0.32, 0.45, v), 1)

    cr.add_mesh('kerchief', make, paint, tile=(160, 160), bone=weights, ao=0)
