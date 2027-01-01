"""Vela, Oriental pied hornbill (Anthracoceros albirostris), female."""
import numpy as np
from scipy.interpolate import PchipInterpolator
from ck.sculpt import Sculpt, Frame, norm, spline, smooth_path
from ck import anatomy as A, body as Bd, parts as Pt, geo, feathers as Fe
from ck.mesh import merge, mesh_sculpt
from ck.creature import Creature
from ck.rig import B
from ck.surface import col, mix, line_dist
from ck.tex import sstep, fbm

# Head units about 1 cm on the bird; origin between the eyes.
HEAD = Frame.anatomical((0, 1.075, 0.1), scale=0.025, pitch=-6)
BLACK, WHITE = '#1e2024', '#cfccc4'
COBALT, COBALT_D, CREAM, BRASS = '#2b4a9e', '#1d3270', '#cfc4a8', '#c9a04a'


def curve(pts):
    a = np.array(pts, float)
    f = PchipInterpolator(a[:, 0], a[:, 1])
    return lambda z: f(np.clip(z, a[0, 0], a[-1, 0]))


# ------------------------------------------------------------------ bill
Z0, ZT = -0.6, 12.6
GAPE = curve([(-1, -1.55), (1.2, -1.2), (3, -0.85), (5, -0.8), (7, -1.05), (9, -1.65), (10.8, -2.55), (12.6, -3.9)])
CULMEN = curve([(-1, 1.3), (1.2, 1.75), (3, 2.0), (5, 1.85), (7, 1.35), (9, 0.4), (10.8, -1.0), (12.0, -2.6), (12.6, -3.8)])
GONYS = curve([(-1, -3.0), (1.2, -3.15), (3, -2.85), (5, -2.6), (7, -2.6), (9, -2.85), (10.8, -3.3), (12.3, -3.85)])
HALF = curve([(-1, 1.5), (1.2, 1.75), (3, 1.6), (5, 1.38), (7, 1.12), (9, 0.82), (10.8, 0.5), (12.0, 0.24), (12.6, 0.05)])
# casque, rooted inside the upper mandible and overhanging it at the front
C0, C1 = -2.2, 9.0
CTOP = curve([(-2.2, 2.4), (-1.2, 3.3), (0.5, 4.05), (3.0, 4.55), (5.5, 4.55), (7.3, 4.2), (8.4, 3.8), (9.0, 3.45)])
CBOT = curve([(-2.2, 2.1), (-1.2, 1.4), (0.5, 0.7), (3.0, 0.8), (5.5, 0.6), (6.8, 0.5), (7.5, 1.1), (8.2, 2.4), (9.0, 3.35)])
CW = curve([(-2.2, 0.12), (-1.2, 1.15), (0.5, 1.6), (3.0, 1.65), (5.5, 1.45), (7.0, 1.1), (8.0, 0.75), (8.6, 0.42), (9.0, 0.06)])


def shell(G, uv):
    """Half shell on +x with outward normals, mirrored into one closed surface in kart space."""
    R, C = G.shape[:2]
    m = geo.grid(G, uv=uv)
    cen = G.mean(1, keepdims=True) * [0, 1, 1]
    if (m.n.reshape(R, C, 3)[:, 1:-1] * (G - cen)[:, 1:-1]).sum() < 0:
        m.f = m.f[:, ::-1].copy(); m.n = -m.n
    N = m.n.reshape(R, C, 3)
    for j in (0, C - 1):
        N[:, j, 0] = 0
        N[:, j] = norm(N[:, j])
    m.v = HEAD.p(m.v); m.n = norm(HEAD.d(m.n))
    if np.linalg.det(HEAD.M) < 0:
        m.f = m.f[:, ::-1].copy()
    return Pt.pair(m)


def cap(G, row, toward):
    """Close one end of a half shell."""
    ring = G[row]
    c = ring.mean(0) * [0, 1, 1] + toward
    return np.stack([ring, np.repeat(c[None], len(ring), 0)])


def upper_section(z, n_in, n):
    g, c, w = float(GAPE(z)), float(CULMEN(z)), float(HALF(z))
    h = max(c - g, 0.06)
    a = np.linspace(0, 1, n_in, endpoint=False)
    inner = np.c_[a * w * 0.9, g + 0.25 * h * (1 - a ** 1.5)]
    s = np.linspace(0, 1, n)
    outer = np.c_[w * (0.95 + 0.05 * np.sin(np.minimum(s * 5, 1) * np.pi / 2)) * np.maximum(1 - s ** 1.8, 0) ** 0.7, g + h * s]
    return np.c_[np.vstack([inner, outer]), np.full(n_in + n, z)]


def casque_section(z, n):
    t, b, w = float(CTOP(z)), float(CBOT(z)), float(CW(z))
    th = np.linspace(-np.pi / 2, np.pi / 2, n)
    x = w * np.maximum(np.cos(th), 0) ** 0.65 * (1 - 0.2 * np.sin(th))
    return np.c_[x, (t + b) / 2 + (t - b) / 2 * np.sin(th), np.full(n, z)]


def lower_section(z, n_in, n_side):
    g, b, w = float(GAPE(z)) - 0.04, float(GONYS(z)), float(HALF(z)) * 0.95
    h = max(g - b, 0.06)
    a = np.linspace(0, 1, n_in, endpoint=False)
    inner = np.c_[a * w * 0.9, g - 0.3 * h * (1 - a ** 1.5)]
    s = np.linspace(0, 1, n_side)
    outer = np.c_[w * (0.95 + 0.05 * np.sin(np.minimum(s * 5, 1) * np.pi / 2)) * np.maximum(1 - s ** 2.0, 0) ** 0.6, g - h * s]
    return np.c_[np.vstack([inner, outer]), np.full(n_in + n_side, z)]


def loft_shell(zs, secs, vs, u0, u1, ends=(True, True)):
    G = np.array(secs)
    us = u0 + (u1 - u0) * (zs - zs[0]) / (zs[-1] - zs[0])
    uv = np.stack(np.broadcast_arrays(us[:, None], np.asarray(vs)[None]), -1)
    parts = [shell(G, uv)]
    for on, row, d in ((ends[0], 0, -0.05), (ends[1], -1, 0.04)):
        if on:
            parts.append(shell(cap(G, row, np.array([0, 0, d])), np.stack([uv[row], uv[row]])))
    return merge(parts)


def bill_mesh(l):
    rows, n_in, n1, n2, nl = ((32, 2, 10, 12, 8), (12, 1, 5, 6, 5), (7, 0, 3, 4, 3))[l]
    z = Z0 + (ZT - Z0) * np.linspace(0, 1, rows)
    vs = np.r_[np.linspace(0.01, 0.05, n_in, endpoint=False), np.linspace(0.07, 0.36, n1)]
    up = loft_shell(z, [upper_section(k, n_in, n1) for k in z], vs, 0.01, 0.99)
    zc = C0 + (C1 - C0) * np.linspace(0, 1, (28, 10, 6)[l])
    cas = loft_shell(zc, [casque_section(k, n2) for k in zc], np.linspace(0.39, 0.68, n2), 0.01, 0.99)
    zl = Z0 + (12.3 - Z0) * np.linspace(0, 1, (28, 12, 6)[l])
    vl = np.r_[np.linspace(0.71, 0.76, n_in, endpoint=False), np.linspace(0.78, 0.99, nl)]
    low = loft_shell(zl, [lower_section(k, n_in, nl) for k in zl], vl, 0.01, 0.99)
    return merge([up, cas]), low


def paint_bill(tx):
    L = HEAD.local(tx.P)
    x, y, z = np.abs(L[:, 0]), L[:, 1], L[:, 2]
    v = tx.uv[:, 1]
    low = v > 0.695
    inner = ((v < 0.06) | ((v > 0.695) & (v < 0.775))).astype(float)
    s = np.where(low, (v - 0.78) / 0.21, np.where(v < 0.375, (v - 0.07) / 0.29, (v - 0.39) / 0.29))
    s = np.clip(s, 0, 1)
    cas = (~low) & (v >= 0.375)
    side = np.sign(L[:, 0])
    Q = np.c_[z, v * 14, side * 3]
    streak = fbm(Q * [0.12, 1.0, 1], 0.5, 3, 3)
    fine = fbm(Q * [0.08, 1.0, 1], 0.12, 2, 4)
    blot = fbm(Q, 1.6, 3, 5)
    rag = (fbm(Q * [0.35, 1.2, 1], 0.5, 3, 6) - 0.5)

    ivory, straw, stain = col('#d8cba6'), col('#c6a868'), col('#a07c48')
    c = mix(np.broadcast_to(ivory, (tx.n, 3)).copy(), straw, np.clip(0.25 + (blot - 0.4) * 1.6 + (streak - 0.5), 0, 1) * 0.8)
    c = mix(c, stain, sstep(0.55, 0.75, blot) * 0.35 + sstep(0.6, 0.8, streak) * 0.2)
    c *= (0.94 + 0.12 * fine)[:, None]

    # female markings
    up = (~low) & ~cas
    # reddish-brown and black at the base of the lower mandible
    base_l = low * sstep(4.6, 3.0, z + rag * 2.5 - 0.6 * s)
    c = mix(c, col('#7a4433'), base_l * 0.85)
    dark = low * sstep(2.9, 2.3, z + rag * 2.0 - 0.8 * s + 0.5 * np.sin(s * 3))
    dark = np.maximum(dark, low * sstep(0.16, 0.04, s + rag * 0.15) * 0.9)                      # tomium
    dark = np.maximum(dark, up * sstep(0.1, 0.03, s + rag * 0.1))
    # black along the culmen toward the tip
    hh = np.clip((y - GAPE(z)) / np.maximum(CULMEN(z) - GAPE(z), 0.1), 0, 1.2)
    tipk = up * (z > 7.8) * sstep(0.0, 0.12, (z - 8.4) * 0.3 + hh * 1.1 - 1.0 + rag * 0.7)
    dark = np.maximum(dark, tipk * sstep(7.8, 8.3, z))
    # streak below the casque
    dark = np.maximum(dark, up * sstep(0.16, 0.06, np.abs(s - 0.42 + (z - 5) * 0.02) + rag * 0.25) * sstep(3.2, 4.2, z) * sstep(7.8, 6.6, z) * 0.85)
    # casque front
    dark = np.maximum(dark, cas * sstep(0.0, 0.4, z - 7.3 + (0.45 - s) * 4.0 + rag * 2.0))
    dark = np.maximum(dark, up * sstep(2.1, 1.8, z + rag * 0.6 - 0.3 * s) * (v < 0.36))
    c = mix(c, col('#24211f') * (0.8 + 0.6 * fine)[:, None], np.clip(dark, 0, 1))
    c = mix(c, col('#3a2624'), inner)
    tx.fill(c, rough=0.34 + (streak - 0.5) * 0.16 + (fine - 0.5) * 0.1, gloss=0.55, fuzz=0)
    tx.rough += 0.06 * dark + 0.1 * inner

    # growth lines near the base and hairline scratches
    grow = np.sin(z * 9 + blot * 6) * sstep(5, 2, z)
    rng = np.random.default_rng(11)
    scr = np.zeros(tx.n)
    P2 = np.c_[z, v * 14]
    for _ in range(46):
        o = np.array([rng.uniform(1.5, 11), rng.uniform(0.1, 0.98) * 14])
        ang = rng.normal(0, 0.35)
        d = np.array([np.cos(ang), np.sin(ang)]) * rng.uniform(0.5, 1.8)
        r = P2 - o
        t = np.clip(r @ d / (d @ d), 0, 1)
        scr = np.maximum(scr, (1 - sstep(0.02, 0.07, np.linalg.norm(r - t[:, None] * d, axis=1))) * np.sin(t * np.pi))
    tx.rough += scr * 0.25
    tx.color = mix(tx.color, col('#cfc6b0'), scr * 0.18)
    groove = cas * np.exp(-((y - CULMEN(z) + 0.25) / 0.3) ** 2) + up * sstep(0.55, 0.9, s) * sstep(7.8, 7.0, z) * 0.8
    tx.occl *= 1 - 0.6 * groove
    tx.shade(1 - 0.45 * groove)
    tx.height += (fine - 0.5) * 0.00025 + (streak - 0.5) * 0.0005 + grow * 0.00012 - scr * 0.00015
    # nostril
    nos = up * (v < 0.36) * (1 - sstep(0.6, 1.0, np.hypot((z - 2.7) / 0.45, (s - 0.55) / 0.06)))
    tx.paint('#151210', nos); tx.height -= nos * 0.001
    tx.occl *= 1 - 0.6 * inner


def bill(cr):
    hinge = HEAD.p((0, -1.3, -0.8))
    cr.bone('jaw', 'head', hinge, tip=HEAD.p((0, -3.8, 12.3)))
    cr.rig('jaw', axis=(1, 0, 0), angle=-0.28)
    count = {}

    def make(l):
        up, low = bill_mesh(l)
        count[len(up.v) + len(low.v)] = len(up.v)
        return merge([up, low])

    def weights(V):
        W = np.zeros((len(V), len(cr.skel.bones)))
        k = count[len(V)]
        W[:k, cr.skel.index('head')] = 1; W[k:, cr.skel.index('jaw')] = 1
        return W
    cr.add_mesh('bill', make, paint_bill, tile=(300, 240), bone=weights, ao=0.5)


# ------------------------------------------------------------------ body
HEM = 0.5
COLLAR_C, COLLAR_N = np.array([0, 0.875, 0.18]), norm((0, 1, 0.22))


def posture(cr):
    cr.joint('neck', (0, 0.83, 0.19))
    cr.joint('head', (0, 0.98, 0.16))
    cr.joint('clavicleR', (0.05, 0.77, 0.18))
    cr.joint('upperArmR', (0.175, 0.745, 0.18))
    cr.joint('foreArmR', (0.262, 0.55, 0.05))
    cr.joint('shinR', (0.145, 0.44, -0.22))
    cr.joint('footR', (0.13, 0.26, -0.55))


def trunk(sc):
    st = Bd.st
    sc.sweep([st((0, 0.37, 0.17), 0.13, 0.09), st((0, 0.44, 0.18), 0.165, top=0.135, bot=0.12),
              st((0, 0.55, 0.185), 0.178, top=0.155, bot=0.13), st((0, 0.66, 0.19), 0.172, top=0.155, bot=0.13),
              st((0, 0.75, 0.195), 0.15, top=0.13, bot=0.12), st((0, 0.81, 0.195), 0.11, 0.1)],
             up=(0, 0, -1), cap0=0.6, cap1=0.6, bone=['hips', 'spine', 'chest'], tag='torso', region='jacket', flow=(0, -1, 0))


def neck_pts():
    return [(0, 0.76, 0.195), (0, 0.84, 0.185), (0, 0.91, 0.172), (0, 0.97, 0.165), tuple(HEAD.p((0, -2.6, -2.6))), tuple(HEAD.p((0, -0.8, -2.2)))]


NECK_R = [(0.12, 0.105), (0.098, 0.095), (0.08, 0.085), (0.07, 0.078), (0.066, 0.07), (0.055, 0.05)]


def neck(sc, grow=0.0, n=6, **kw):
    return sc.sweep([Bd.st(p, w + grow, h + grow) for p, (w, h) in list(zip(neck_pts(), NECK_R))[:n]], up=(0, 0, -1), **kw)


def head(sc):
    with sc.using(HEAD, bone='head', region='plume', tag='head'):
        S = lambda at, top, bot, w, e=2.2: dict(at=at, top=top, bot=bot, w=w, e=e, mid=bot + (top - bot) * 0.55)
        sc.loft([S(-5.0, -0.6, -3.2, 1.3), S(-4.3, 0.9, -4.4, 2.3), S(-3.0, 2.0, -4.8, 2.95), S(-1.5, 2.55, -4.4, 3.05),
                 S(0.0, 2.6, -3.7, 2.75), S(1.0, 2.6, -3.2, 2.3), S(1.7, 2.4, -3.0, 1.95), S(2.3, 1.5, -2.7, 1.55)],
                cap0=0.7, cap1=0.4, k=2.2)
        sc.ell((0, -3.6, -2.6), (2.7, 2.6, 2.6), k=1.8, bone=['neck', 'head'])
        sc.ell((0, 1.7, -0.8), (1.8, 1.1, 2.5), k=1.0)
        eye = A.eye(sc, (2.6, 0.0, 0.0), 0.74, A.aim(60, 4), cast=(-1, -0.05, -0.35), depth=0.55, width=0.92, upper=0.74, lower=0.7,
                    roll=3, lid=0.25, socket=0.4, crease=0.1, region='plume',
                    iris='#5a2a1a', iris_outer='#24100c', sclera='#1c1210', iris_size=0.95, pupil=0.55)
    return eye


def legs(sc):
    h, k, f = B['thighR'], B['shinR'], B['footR']
    d = norm(f - k)
    Bd.limb(sc, h, k, f, (0.088, 0.066, 0.045), bones=['thighR', 'shinR'], k=0.05, stop=0.45, region='plume', tag='leg', bulge=0.1)
    sc.tube([k + d * 0.1, k + (f - k) * 0.7, f], [0.036, 0.028, 0.03], k=0.01, mirror=True, bone='shinR', region='scute', tag='shank')
    toes = []
    fw = norm((0, 0.1, -1))
    with sc.using(mirror=True, bone='footR', region='scute', tag='foot'):
        sc.ell(f + [0, -0.015, -0.01], (0.032, 0.03, 0.035))
        for o, ln in ((-0.55, 0.1), (0, 0.125), (0.55, 0.105)):
            dd = norm(fw + [o, 0, 0])
            a = f + [0, -0.02, -0.01]
            pts = [a, a + dd * ln * 0.4 + [0, -0.012, 0], a + dd * ln * 0.75 + [0, -0.018, 0], a + dd * ln + [0, -0.03, 0]]
            sc.tube(pts, [0.024, 0.02, 0.018, 0.014], k=0.008)
            toes.append((pts[-1], dd))
        sc.tube([f + [0, -0.02, 0], f + [0, -0.05, 0.07]], [0.017, 0.011], k=0.008)
    return toes


# arched so the white tips face the low chase camera
TAIL = np.array([(0, 0.41, 0.26), (0, 0.465, 0.42), (0, 0.595, 0.56), (0.01, 0.675, 0.74), (0.03, 0.68, 0.94), (0.05, 0.61, 1.15)])


def flow_head(L):
    """Feather flow in head units."""
    fl = norm((L - [0, -0.5, 4.0]) * [0.6, 0.7, 1.0] + [0, -1.2, -2])
    k = sstep(-2.5, -6, L[:, 1])[:, None]
    return norm(fl * (1 - k) + np.array([0.1, -1, -0.35]) * k)


def face_skin(L, e):
    """>0 inside the bare orbital and gular patches (head units)."""
    y, z = L[:, 1] - e[1], L[:, 2] - e[2]
    # teardrop pointing back
    zz = np.where(z < 0, z / 2.7, z / 2.6)
    taper = 1 - 0.45 * sstep(-0.5, -2.4, z)
    yy = (y - 0.05 + 0.12 * np.minimum(z, 0)) / (np.where(y > 0, 1.15, 1.2) * taper)
    orb = (1 - np.hypot(zz, yy)) * 1.4
    gy, gz = y + 2.25, z + 0.1
    gul = (1 - np.hypot(gz / np.where(gz < 0, 1.8, 2.6), (gy + 0.2 * gz) / 0.68)) * 0.8
    return np.maximum(orb, gul) * (L[:, 0] > 0.6) - (L[:, 0] <= 0.6)


def build():
    cr = Creature('vela')
    cr.material.update(sheen=0.55, sheenColor='#b8d4e0', wrap=0.3, catchlight=1.0, nightFill=1.5)
    posture(cr)
    sc = Sculpt('body')
    trunk(sc)
    with sc.using(region='jacket'):
        Bd.limb(sc, B['upperArmR'], B['foreArmR'], B['handR'], (0.06, 0.05, 0.04), bones=['upperArmR', 'foreArmR'], k=0.05,
                into=(-0.06, 0.03, 0.01), stop=0.95, tag='arm', bulge=0.1, up=(1, 0, 0.3))
        with sc.group(k=0.03):
            neck(sc, 0.016, 4, bone=['chest', 'neck'], tag='collar')
            sc.plane(COLLAR_C, COLLAR_N, k=0.008)
        with sc.group(k=0.012):
            neck(sc, 0.022, 4, bone=['chest', 'neck'], tag='collar')
            sc.plane(COLLAR_C, COLLAR_N, k=0.01)
            sc.plane(COLLAR_C - COLLAR_N * 0.035, -COLLAR_N, k=0.01)
    neck(sc, k=0.03, bone=['chest', 'neck', 'head'], tag='neck', region='plume')
    eye = head(sc)
    with sc.using(region='glove'):
        Bd.hand(sc, size=1.08, curl=190, cuff=0.03, rigged=cr)
    toes = legs(sc)
    # rump and tail coverts through the seat
    sc.sweep([Bd.st((0, 0.42, 0.2), 0.1, 0.07), Bd.st(TAIL[0], 0.095, 0.065), Bd.st(TAIL[1], 0.09, 0.05), Bd.st(TAIL[2] - [0, 0.02, 0], 0.085, 0.015),
              Bd.st(TAIL[2] * 0.7 + TAIL[3] * 0.3 - [0, 0.03, 0], 0.07, 0.008)], k=0.04, bone=['hips', 'tail0'], tag='rump', region='plume', cap1=0.8)
    names = cr.chain('tail', 'hips', [TAIL[0], TAIL[2], TAIL[3] * 0.4 + TAIL[4] * 0.6], tip=TAIL[5])
    cr.rig('tail0', amount=0.5, maxAngle=0.1, stiffness=0.8)

    cr.detail_zone(HEAD.p((0, -2.5, -1.5)), 0.17, step=0.0016, share=0.4, tex_share=0.36)
    cr.refine.append(((0.12, 0.55, -0.31), (0.25, 0.69, -0.15), 0.0025))
    cr.refine.append(((-0.25, 0.55, -0.31), (-0.12, 0.69, -0.15), 0.0025))
    eL = HEAD.local(eye.center)

    def paint(tx):
        P, N = tx.P, tx.N
        Q = tx.sym()
        x, y, z = Q.T
        L = tx.local(HEAD)
        glove, scute = tx.region('glove', 0.0015), tx.region('scute', 0.002)
        jk, pl = tx.region('jacket', 0.0015), tx.region('plume', 0.0015)
        # below the hem the trunk is feathered
        a_d, _ = line_dist(Q, [B['upperArmR'], B['foreArmR'], B['handR']])
        hem = y - (HEM + 0.03 * sstep(0.2, 0.05, z) - 0.02 * sstep(0.2, 0.32, z))
        under = sstep(0.002, -0.002, hem) * (a_d > 0.09)
        pl = np.clip(pl + jk * under, 0, 1); jk = jk * (1 - under)
        is_head = sstep(0.8, 0.84, y)

        tx.fill(BLACK)
        n1 = tx.noise(0.05, 3, 1)
        # white belly and thighs
        belly = sstep(0.27, 0.2, z + (n1 - 0.5) * 0.05) * (1 - is_head)
        tx.paint(WHITE, belly)

        fl = HEAD.d(flow_head(L)); fl[P[:, 0] < 0, 0] *= -1
        body_fl = norm(np.c_[np.sign(P[:, 0]) * 0.15, -0.5 * sstep(0.0, 0.3, z) - 0.2, np.where(z < 0.15, -1.0, 1.0)])
        tx.flow = norm(mix(body_fl, fl, is_head))
        skin_d = face_skin(L, eL) + (tx.noise(0.004, 2, 4) - 0.5) * 0.25
        skin = sstep(0.0, 0.12, skin_d) * is_head
        feathers = pl * (1 - skin)
        de = np.linalg.norm(L - eL, axis=1)

        hm = feathers * is_head
        sc_h = 0.6 + 0.6 * sstep(0.5, -3.5, L[:, 2]) + 0.3 * sstep(-3, -7, L[:, 1])
        Fe.contour(tx, hm, length=0.045, width=0.009, scale=sc_h, point=0.55, fray=0.15, relief=0.4, contrast=0.15,
                   rough=0.46, gloss=0.5, fuzz=0.5, shade=0.4, sheen='#2a363c', sheen_amt=0.3, jitter=0.08)
        bm = feathers * (1 - is_head)
        Fe.contour(tx, bm, length=0.07, width=0.018, point=0.25, fray=0.2, relief=0.6, contrast=0.08, rough=0.72, gloss=0.4,
                   fuzz=0.6, shade=0.25, jitter=0.12)
        tx.rough -= 0.28 * bm * (1 - belly)

        # bare facial skin
        sk = mix(np.broadcast_to(col('#aebcc6'), (tx.n, 3)).copy(), col('#c9cbc8'), sstep(-1.2, -2.0, L[:, 1] - eL[1]))
        sk = mix(sk, col('#8fa3b3'), sstep(1.7, 1.0, de) * 0.7)
        tx.fill(sk, rough=0.5, gloss=0.45, fuzz=0, mask=skin)
        tx.grad *= (1 - skin)[:, None]
        tx.pores(skin, size=0.0025, depth=0.00012, dark=0.08)
        ring = np.sin(de * 26 + n1 * 8) * sstep(1.8, 1.0, de) * skin
        tx.height += ring * 0.00012
        rim = sstep(1.0, 0.88, de) * is_head
        tx.fill('#1d1a1c', rough=0.4, gloss=0.5, fuzz=0, mask=rim)
        # gape line running back from the bill
        gape = (1 - sstep(0.08, 0.2, np.abs(L[:, 1] - eL[1] + 1.45 + 0.05 * L[:, 2]))) * sstep(-0.6, 0.0, L[:, 2] - eL[2]) * is_head
        tx.fill('#1d1a1c', rough=0.4, mask=gape * 0.9)

        # scutes
        tx.fill('#34363a', rough=0.5, mask=scute)
        d = norm(B['footR'] - B['shinR'])
        along = np.where(tx.tag('foot', 0.005) > 0.5, np.linalg.norm(Q - B['footR'], axis=1), (Q - B['shinR']) @ d)
        band_ = sstep(0.0, 0.25, (along / 0.012) % 1.0)
        tx.height += band_ * 0.0012 * scute
        tx.shade(1 - 0.4 * (1 - band_) * scute)

        tx.fill('#26272b', rough=0.55, mask=glove)
        tx.cloth(glove, kind='leather', weave=0.006, depth=0.0002, rough=0.55, fuzz=0.1)
        paint_jacket(tx, jk, Q, hem, a_d)

    cr.add_sculpt('body', sc, paint, step=0.004, skin_iters=12)
    bill(cr)
    Pt.eyes(cr, eye, lid_color='#3a3c42', look_limit=0.08)
    lashes(cr, eye)
    Pt.claws(cr, merge([Pt.claw_mesh(p, d, 0.035, 0.009, bend=0.4, sides=6, seg=4) for p, d in toes]), color='#1c1c1e', tip='#55524e')
    ruff(cr, sc)
    tail(cr, names)
    return cr


def paint_jacket(tx, jk, Q, hem, a_d):
    x, y, z = Q.T
    P = tx.P
    inn = lambda d: sstep(-0.0012, 0.0012, d)
    s, e, w = B['upperArmR'], B['foreArmR'], B['handR']
    du, dl = norm(e - s), norm(w - e)
    rn = norm(du * 0.5 + np.array([0.8, 0.25, 0]))
    d_arm = -((Q - (s + [-0.02, 0.01, 0])) @ rn) + 1.5 * (z - 0.18) ** 2
    d_arm = np.where(y < 0.62, np.minimum(d_arm, a_d - 0.075), d_arm)
    arm = inn(-d_arm) * jk
    core = jk - arm
    tx.fill(COBALT, rough=0.5, mask=jk)

    # sleeve coordinates
    cur = smooth_path([s - du * 0.05, s, (s + e) / 2, e, (e + w) / 2, w], 30)
    _, tt = line_dist(Q, cur)
    aa = tt * 0.56
    C = np.stack([np.interp(tt, np.linspace(0, 1, 30), cur[:, i]) for i in range(3)], 1)
    T = norm(np.gradient(cur, axis=0))[np.minimum((tt * 29).astype(int), 29)]
    ref = np.array([0.7, 0.6, 0.4])
    U = norm(ref - T * (T @ ref)[:, None])
    R_ = Q - C
    th = np.arctan2((R_ * np.cross(T, U)).sum(1), (R_ * U).sum(1)) * 0.05

    front = (z < 0.19).astype(float)
    back = 1 - front
    yoke = y - np.where(front > 0, 0.715 + 0.25 * x, 0.735 + 0.3 * x)
    side = np.minimum(0.045 - np.abs(z - 0.2), x - 0.12)
    side = np.minimum(side, -yoke)
    tx.paint(COBALT_D, inn(yoke) * core)
    tx.paint(COBALT_D, inn(side) * core * 0.8)
    cuff = aa - 0.5
    band_ = 0.04 - hem
    knit = np.clip(inn(cuff) * arm + inn(band_) * core, 0, 1)
    collar_d = (P - COLLAR_C) @ COLLAR_N
    collar = inn(collar_d + 0.05) * core * (x < 0.16)
    tx.paint(COBALT_D, knit)
    tx.paint(COBALT_D, collar)

    # cream piping
    pipe = lambda d, wd=0.0035: 1 - sstep(wd, wd + 0.0015, np.abs(d))
    piping = np.maximum.reduce([pipe(yoke) * core, pipe(d_arm) * jk * sstep(0.62, 0.68, y), pipe(collar_d + 0.014, 0.007) * core,
                                pipe(band_) * core, pipe(cuff) * arm])
    # twin stripes down the sleeves and a chevron across the back for the chase camera
    stripes = np.maximum(pipe(th - 0.009, 0.0045), pipe(th + 0.009, 0.0045)) * arm * (1 - inn(cuff)) * sstep(0.06, 0.08, aa)
    chev = pipe(yoke - 0.035, 0.012) * core * back * (1 - collar)
    piping = np.clip(piping + stripes + chev, 0, 1)
    tx.paint(CREAM, piping)

    # chest pocket on the left breast
    left = (P[:, 0] < 0) * front
    pk = np.minimum(0.035 - np.abs(x - 0.085), 0.04 - np.abs(y - 0.655))
    pocket = inn(pk) * core * left
    tx.shade(1 - 0.12 * pocket)
    tx.height += pocket * 0.0015
    badge = (1 - sstep(0.016, 0.018, np.hypot(x - 0.085, y - 0.665))) * core * (P[:, 0] > 0) * front
    tx.paint('#d9a93c', badge)
    tx.paint(COBALT_D, badge * (1 - sstep(0.003, 0.004, np.abs(np.abs(x - 0.085) * 0.8 - (y - 0.66)))))

    tx.cloth(jk * (1 - knit), kind='twill', weave=0.005, depth=0.00015, rough=0.64, fuzz=0.25, mottle=0.12)
    tx.fill(None, gloss=0.3, mask=jk)
    # ripstop grid
    g = 0.016
    rip = np.maximum.reduce([1 - sstep(0.0, 0.12, np.abs(((c / g) % 1) - 0.5) * 2 - 0.86) for c in (P[:, 0] + P[:, 2] * 0.7, P[:, 1] + P[:, 2] * 0.7)])
    rip = rip * jk * (1 - knit)
    tx.height += rip * 0.0003
    tx.shade(1 + 0.06 * rip)
    tx.cloth(knit, kind='knit', weave=0.008, depth=0.0006, rough=0.8, fuzz=0.4)
    tx.height += piping * 0.0012
    for d, m in ((yoke, core), (side, core), (d_arm, jk * (y > 0.62)), (pk, core * left), (band_, core), (cuff, arm)):
        tx.seam(d - 0.006, width=0.002, depth=0.0008, stitch='#5d72a8', stitch_pitch=0.008, mask=m)

    # waxed creases
    cr_ = fbm(P * [1, 1.8, 1], 0.05, 3, 14, True)
    tx.height += (cr_ - 0.6) * 0.006 * jk * (1 - knit)
    tx.rough -= (cr_ - 0.6) * 0.3 * jk
    tx.wrinkles(arm * sstep(0.09, 0.0, np.abs(aa - 0.31)) + arm * sstep(0.4, 0.5, aa) * (1 - knit), dl, 0.022, 0.002)
    tx.wrinkles(core * sstep(0.14, 0.04, hem) * (1 - knit), (0.2, 1, 0.2), 0.03, 0.002, seed=8)

    # brass zip
    zm = core * front
    tape = (1 - sstep(0.008, 0.01, x)) * zm
    tx.fill('#1a1d26', rough=0.7, fuzz=0.1, mask=tape)
    teeth = (1 - sstep(0.004, 0.0055, x)) * zm
    tooth = 0.5 + 0.5 * np.sin(y / 0.006 * 2 * np.pi + np.sign(P[:, 0]) * 1.5)
    tx.fill(col(BRASS) * (0.6 + 0.5 * tooth)[:, None], rough=0.32, metal=1.0, gloss=0.5, fuzz=0, mask=teeth)
    tx.height += teeth * (0.0015 + 0.001 * tooth)
    pull = (1 - sstep(0.008, 0.01, x)) * (np.abs(collar_d + 0.07) < 0.02) * zm
    tx.fill(BRASS, rough=0.28, metal=1.0, mask=pull)
    tx.height += pull * 0.003
    pz = (1 - sstep(0.003, 0.004, np.abs(y - 0.68))) * (np.abs(x - 0.085) < 0.028) * pocket
    tx.fill(BRASS, rough=0.32, metal=1.0, mask=pz)


def lashes(cr, eye):
    X, Y, Z = eye.R.T
    roots, dirs, lens = [], [], []
    for a in np.linspace(-0.8, 0.8, 7):
        up = norm(Y * np.cos(a) + X * np.sin(a))
        roots.append(eye.center + (up * 0.85 + Z * 0.62) * eye.radius)
        dirs.append(norm(Z + up * 0.7))
        lens.append(0.016 - 0.006 * abs(a))
    Pt.whiskers(cr, roots, dirs, lens, radius=0.0007, droop=0.0, sweep_back=0.0, color='#151515', name='lashes', seg=3)


def ruff(cr, sc):
    """Loose shaggy feathers on the nape and neck that lift when she is startled."""
    c = HEAD.p((0, -2.5, -1.5))
    cr.bone('crest', 'head', c, tip=c + [0, 0.05, 0.08])
    cr.rig('crest', scale=1.5)
    rng = np.random.default_rng(5)
    m = mesh_sculpt(sc, 0.006, bounds=(c - 0.22, c + 0.22))
    L = HEAD.local(m.v); L[:, 0] = np.abs(L[:, 0])
    ok = (m.v[:, 1] > 0.94) & ((L[:, 2] < -2.2) | (L[:, 1] < -4.2))
    cand = np.nonzero(ok)[0]
    rng.shuffle(cand)
    k = cand[Fe.spaced(m.v[cand], 0.017)]
    P, N = m.v[k], norm(sc.grad(m.v[k], h=0.003))
    Lk = L[k]
    D = HEAD.d(flow_head(Lk)); D[P[:, 0] < 0, 0] *= -1
    D = norm(D + rng.normal(0, 0.15, D.shape))
    D = norm(D - N * (D * N).sum(1, keepdims=True))
    Ls = rng.uniform(0.04, 0.058, len(P))
    lift = rng.uniform(0.02, 0.06, len(P))

    roots = {}

    def make(l):
        ms = []
        step = 1 if l == 0 else 3
        for i in range(0, len(P), step):
            p, n, d, ln, lf = P[i], N[i], D[i], Ls[i], lift[i]
            path = [p - n * 0.006 - d * 0.005, p + d * ln * 0.5 + n * ln * lf, p + d * ln + n * ln * lf * 0.3]
            f = Fe.vane(path, 0.012 if l == 0 else 0.018, rows=4 if l == 0 else 3, cols=3, up=n, camber=0.15, square=0.0, root=0.6)
            f.n = norm(np.tile(n, (len(f.v), 1)) * 0.85 + f.n * 0.15)
            ms.append(Fe.atlas_cell(f, i % 3, 3))
        out = merge(ms)
        roots[len(out.v)] = np.repeat(P[::step], len(ms[0].v), 0)
        return out

    def weights(V):
        # follow the skin underneath; the crest bone puffs the feathers out
        R = roots[len(V)]
        W = cr.skin_at(R)
        h, c_ = cr.skel.index('head'), cr.skel.index('crest')
        k = sstep(0.93, 0.98, R[:, 1])
        W[:, c_] += W[:, h] * k; W[:, h] *= 1 - k
        return W

    def paint(tx):
        c_, u, v = Fe.cell_uv(tx, 3)
        for j in range(3):
            i = np.nonzero(c_ == j)[0]
            Fe.paint_vane(tx, u, v, ('#1e2024', '#23262b', '#1b1d21')[j], rough=0.5, gloss=0.4, fuzz=0.5, barbs=10, aspect=2.5, depth=0.0003, seed=j, sel=i)
            a = np.abs(u[i] - 0.5) * 2
            strand = np.floor(u[i] * 7)
            ln = 0.55 + 0.45 * ((np.sin(strand * 12.9898 + j * 7.1) * 43758.5453) % 1.0)
            ln = ln * (1 - 0.45 * a ** 1.5)
            q = np.abs((u[i] * 7) % 1 - 0.5) * 2
            tx.alpha[i] = ((q < 1.3 - v[i] / ln) & (v[i] < ln) | (v[i] < 0.35)).astype(float)
        tx.occl[:] = 0.8 + 0.2 * v
    cr.add_mesh('ruff', make, paint, tile=(150, 96), bone=weights, card=True, lods=(0, 1), ao=0.6)


def tail(cr, names):
    """Ten long squared rectrices in a shallow fan; the outer ones carry white tips."""
    spine = spline(TAIL, n=100, smooth=True)
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(spine, axis=0), axis=1))]
    at = lambda t: np.stack([np.interp(np.asarray(t) * arc[-1], arc, spine[:, i]) for i in range(3)], -1)

    def make(l):
        ms = []
        ks = range(5) if l < 2 else (0, 2, 4)
        for k in ks:
            for sg in (1, -1):
                t = np.linspace(0.12, 1.0 - 0.012 * k, 8)
                C = at(t)
                spread = np.interp(t, [0.1, 0.3, 0.45, 1.0], [0.2, 0.55, 0.8, 1.1])
                off = (0.012 + 0.026 * k) * spread
                C = C + np.c_[sg * off, -0.0045 * k - 0.002 * (sg < 0) - 0.012 * (k / 4) ** 2 * spread, 0 * t]
                up = norm((sg * 0.12 * k, 1, 0))
                rows, cols = ((14, 5), (6, 3), (4, 2))[l]
                f = Fe.vane(C, 0.03 if l < 2 else 0.045, rows=rows, cols=cols, up=up, camber=0.15 if l < 2 else 0, square=0.8, root=0.5,
                            thick=0.003 if l < 2 else 0.0005)
                ms.append(Fe.atlas_cell(f, min(k, 2) if k < 2 else 1 + k % 2, 3))
        return merge(ms)

    def paint(tx):
        c_, u, v = Fe.cell_uv(tx, 3)
        for j in range(3):
            i = np.nonzero(c_ == j)[0]
            Fe.paint_vane(tx, u, v, '#202328', tip=None if j == 0 else '#c4c1b9', tip_from=(1, 0.68, 0.64)[j], rough=0.4, tip_rough=0.72,
                          gloss=0.55, fuzz=0.4, barbs=60, aspect=12, depth=0.0008, seed=j, sel=i, shaft='#3a3c40')
    cr.add_mesh('tail', make, paint, tile=(120, 360), bone=names, ao=0.5)
