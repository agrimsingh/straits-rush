"""Lumi's head: a low wedge-shaped colugo skull, seated eyes with furred lids, small ears."""
import math
import numpy as np
from ck.sculpt import Frame, norm, v3
from ck import anatomy as A, parts as Pt, geo
from ck.surface import col, mix
from ck.tex import sstep, fbm

# Head units (right, up, forward); origin between the eyes.
HEAD = Frame.anatomical((0, 0.935, 0.12), scale=0.018, pitch=-4)
EYE_R = 1.38
MOUTH = [(0.0, -2.45, 5.3), (0.65, -2.5, 5.0), (1.15, -2.5, 4.5), (1.5, -2.42, 3.9)]
MOUTH_O = (0, -1.5, 2.2)


def S(at, top, bot, w, e=2.2, pinch=0.0, mid=0.55):
    return dict(at=at, top=top, bot=bot, w=w, e=e, pinch=pinch, mid=bot + (top - bot) * mid)


def skull(sc):
    with sc.using(HEAD, bone='head', region='fur', flow=(0, -0.3, 1)):
        # Low crown running in one slope down a short tapered muzzle; the jaw narrows underneath.
        sc.loft([S(-5.6, 0.3, -2.4, 1.66), S(-4.8, 1.7, -3.1, 3.04), S(-3.4, 2.45, -3.4, 3.96, 2.3), S(-1.8, 2.75, -3.5, 4.37, 2.4, -0.2),
                 S(-0.4, 2.75, -3.5, 4.32, 2.4, -0.25), S(0.9, 2.55, -3.45, 3.91, 2.3, -0.3), S(2.0, 2.1, -3.35, 3.22, 2.2, -0.3),
                 S(3.0, 1.5, -3.25, 2.72, 2.1, -0.3), S(3.9, 0.9, -3.1, 2.23, 2.1, -0.25), S(4.5, 0.45, -2.95, 1.94, 2.1, -0.2),
                 S(4.95, -0.05, -2.75, 1.6), S(5.25, -0.55, -2.45, 1.16), S(5.4, -1.0, -2.05, 0.68)],
                cap0=0.7, cap1=0.8, k=2.0, tag='skull')
        # bridge of the nose
        sc.ell((0, 1.2, 2.0), (1.2, 0.9, 2.3), k=1.5, dir=(0, -0.55, 1), tag='skull')
        with sc.using(mirror=True):
            sc.ell((2.9, -1.5, -0.8), (1.3, 1.3, 2.4), k=2.0, dir=(-0.35, 0, 1), tag='cheek')


def socket(sc, at=(2.7, 0.55, 1.7), r=EYE_R, gaze=None, depth=0.56, width=0.93, upper=0.72, lower=0.7, roll=-3.0):
    """Seat an eye under thin lids that follow the skull, without raising a brow."""
    g = norm(A.aim(30, 8) if gaze is None else gaze)
    with sc.using(HEAD, bone='head', region='fur', tag='lid', mirror=True):
        skin = sc.hit(v3(at) + g * 30, -g)
        C = skin - g * r * depth
        Bm = A.eye_basis(g, roll)
        X, Y, Z = Bm.T
        # thin flesh over the globe
        sc.ell(C - Z * r * 0.12, (r * 1.18, r * 1.14, r * 1.16), R=Bm, k=r * 1.0)
        w, u, d = r * width, r * upper, r * lower
        for hh, sgn in ((u, 1), (d, -1)):
            rad = (w * w + hh * hh) / (2 * hh)
            cc = C + Y * sgn * (hh - rad) + Z * r * 0.5
            with sc.group(k=r * 0.16, cut=True):
                sc.ell(cc, (rad, rad, r * 1.3), R=Bm)
                sc.box(C + Z * r * 0.6 - Y * sgn * 0.04 * r + Y * sgn * r * 2, (w * 1.2, r * 2, r * 3), R=Bm, cut='clip')
        sc.ell(C, r * 0.98, k=r * 0.04, cut=True)
    e = A.Eye(HEAD.p(C), HEAD.M @ Bm, r * HEAD.s, w * HEAD.s, u * HEAD.s, d * HEAD.s, True, {})
    e.C, e.Bm = C, Bm
    return e


def opening(e, L):
    """Signed distance (head units) outside the eye opening, measured in the eye's plane."""
    q = (L - e.C) @ e.Bm
    w, u, d = e.open_w / HEAD.s, e.open_up / HEAD.s, e.open_dn / HEAD.s
    out = np.full(len(L), 9.0)
    for hh, sgn in ((u, 1), (d, -1)):
        rad = (w * w + hh * hh) / (2 * hh)
        dd = np.hypot(q[:, 0], q[:, 1] - sgn * (hh - rad)) - rad
        out = np.where(q[:, 1] * sgn >= 0, dd, out)
    return out + np.maximum(-q[:, 2], 0) * 2


def ears(sc):
    with sc.using(HEAD, bone='earR', region='fur', mirror=True):
        p, _ = A.on_skin(sc, [(4.4, 1.6, -2.5)], origin=(0, 0.3, -2.0))
        base = p[0]
        up = norm((0.85, 0.4, -0.4))
        face = norm((0.75, 0.15, 0.8))
        z = norm(face - up * (face @ up))
        R = np.stack([norm(np.cross(up, z)), up, z], 1)
        c = base + up * 0.05
        sc.ell(c, (0.95, 1.1, 0.4), R=R, k=0.7, tag='ear')
        sc.ell(c + z * 0.4 + up * 0.3, (0.62, 0.72, 0.34), R=R, k=0.25, cut=True)
        return dict(base=base, c=c, up=up, z=z, R=R)


def mouth(sc):
    with sc.using(HEAD, bone='head', region='fur', mirror=True):
        m, _ = A.on_skin(sc, MOUTH, origin=MOUTH_O)
        A.groove(sc, MOUTH, [0.06, 0.08, 0.07, 0.02], k=0.25, origin=MOUTH_O)
        # two small nostril slits on the flat nose pad
        tip = sc.hit((0, -1.3, 30), (0, 0, -1))
        n = sc.hit((0.45, -1.35, 30), (0, 0, -1))
        sc.ell(n + [0, 0, 0.03], (0.24, 0.09, 0.16), k=0.1, cut=True, dir=(0.8, 0.3, 1))
    return m, tip


def eyes(cr, e, lid='#8d8774'):
    r = e.radius
    Y, Z = e.R[:, 1], e.R[:, 2]
    Xr = norm(np.cross(Y, Z))
    R = np.stack([Xr, Y, Z], 1)
    T1, iris_a, bulge = 1.9, 1.0, 0.05
    up_a, dn_a = math.asin(e.open_up / r), math.asin(e.open_dn / r)
    cr.bone('eyeR', 'head', e.center, mirror=True)
    cr.rig('eyeR', mirror=True, maxAngle=0.08)

    def make(l):
        seg, rings = ((18, 9), (8, 4), (6, 2))[l]
        return Pt.pair(geo.sphere(r, seg, rings, 0, T1, bulge=bulge, bulge_r=1.1).transform(R, e.center))

    def paint(tx):
        d = (tx.uv - 0.5) * 2
        t = np.linalg.norm(d, axis=1) * T1
        ang = np.arctan2(d[:, 1], d[:, 0])
        q = t / iris_a
        fib = fbm(np.c_[np.cos(ang) * 7, np.sin(ang) * 7, q * 1.5], 1.0, 3, 5)
        c = mix(np.broadcast_to(col('#7c5230'), (tx.n, 3)).copy(), col('#3e2616'), sstep(0.6, 1.0, q))
        c = c * (0.7 + 0.6 * fib)[:, None]
        c *= (1 + 0.35 * sstep(0.2, -0.8, d[:, 1] * T1))[:, None]
        c = mix(c, col('#070504'), 1 - sstep(0.56, 0.63, q))
        c = mix(c, col('#2a1a12'), sstep(0.95, 1.08, q))
        elev = np.arcsin(np.clip(np.sin(t) * np.sin(ang), -1, 1))
        shade = 1 - 0.55 * sstep(0.1, up_a, elev)
        tx.fill(c * shade[:, None], rough=0.08, gloss=1.0)
        tx.ao = 0.6 + 0.4 * shade
    cr.add_mesh('eyes', make, paint, tile=(96, 96), bone=Pt.pair_weights(cr, 'eyeR', 'eyeL'), ao=0)

    edge = up_a + 0.2
    close = edge + dn_a * 1.35
    cr.bone('lidR', 'head', e.center, mirror=True)
    cr.rig('lidR', mirror=True, axis=tuple(Xr), angle=close)

    def shell(l):
        u, v = np.meshgrid(np.linspace(-1.5, 1.5, 13), np.linspace(0, 1, 9))
        lat = edge + v * (close + 0.35)
        D = np.stack([np.sin(u), np.cos(u) * np.sin(lat), np.cos(u) * np.cos(lat)], -1)
        rad = r * 1.08 - r * 0.06 * (v == 0)
        m = geo.orient_out(geo.grid(D * rad[..., None]), (0, 0, 0))
        # flatter shading so the closed lid sits in the face
        m.n = norm(m.n + np.array([0, math.sin(close), math.cos(close)]) * 0.8)
        return Pt.pair(m.transform(R, e.center))

    def paint_lid(tx):
        u, v = tx.uv.T
        s = fbm(np.c_[u * 40, v * 8, u * 0], 1.0, 2, 3)
        c = np.broadcast_to(col(lid), (tx.n, 3)) * (0.8 + 0.4 * s)[:, None]
        c = mix(c, col('#4a3e36'), sstep(0.16, 0.1, v) * 0.7)
        tx.fill(c, rough=0.75, fuzz=0.8, gloss=0.2)
        tx.height += (s - 0.5) * 0.0008
    cr.add_mesh('lids', shell, paint_lid, tile=(64, 64), bone=Pt.pair_weights(cr, 'lidR', 'lidL'), lods=(0,), ao=0)
