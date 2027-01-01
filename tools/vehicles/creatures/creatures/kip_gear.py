"""Kip's jacket: explicit collar and cuffs, and the quilted satin paint."""
import numpy as np
from ck import geo, parts as Pt
from ck.mesh import merge
from ck.rig import B, seg_param
from ck.sculpt import norm
from ck.surface import line_dist
from ck.tex import sstep, fbm

COLLAR_C, COLLAR_N = np.array([0, 0.862, 0.19]), norm([0, 1, -0.3])
COLLAR_H = 0.026
HEM = 0.47
ORANGE, GREEN = '#c85a24', '#1f4a3a'
CUFF0, CUFF1 = 0.062, 0.012   # metres back from the wrist


def collar_d(P):
    """Height above the top of the collar."""
    return (P - COLLAR_C) @ COLLAR_N


def collar_y(ang, r=0.1):
    return COLLAR_C[1] + (COLLAR_N[2] / COLLAR_N[1]) * r * np.cos(ang)


def add_trim(cr, sc):
    """A firm stand collar and ribbed cuffs, built as crisp bands over the body."""
    W, E = B['handR'].copy(), B['foreArmR'].copy()
    ax = norm(E - W)

    def collar(l):
        n = (40, 16, 10)[l]
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        e1 = np.array([1.0, 0, 0]); e2 = np.cross(COLLAR_N, e1)
        D = np.cos(a)[:, None] * e1 + np.sin(a)[:, None] * e2
        # (height below the top, offset from the skin)
        prof = [(-0.004, -0.012), (0.0, -0.002), (0.005, 0.004), (COLLAR_H * 0.6, 0.006), (COLLAR_H, 0.005), (COLLAR_H + 0.006, -0.006)]
        if l:
            prof = [prof[0], prof[2], prof[4], prof[5]]
        G = []
        H0, _ = sc.raycast(COLLAR_C + D * 0.3, -D, tmax=0.35)
        r0 = np.linalg.norm(H0 - COLLAR_C, axis=1)
        for h, o in prof:
            C = COLLAR_C - COLLAR_N * h
            H, ok = sc.raycast(C + D * 0.3, -D, tmax=0.35)
            # stand up around the neck instead of flaring over the shoulders
            r = np.minimum(np.linalg.norm(H - C, axis=1), r0 + max(h, 0) * 0.55)
            G.append(C + D * (r + o)[:, None])
        G = np.array(G)
        u, v = np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(0.02, 0.48, len(prof)))
        m = geo.grid(G, True, np.stack([u, v], -1))
        out = m.v - COLLAR_C
        out -= (out @ COLLAR_N)[:, None] * COLLAR_N
        if (m.n * out).sum() < 0:
            m.f = m.f[:, ::-1].copy(); m.n = -m.n
        return m

    def cuff(l):
        n = (16, 8, 6)[l]
        _, S, U = geo.frames(np.array([W, W + ax]), (0, 1, 0))
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        D = np.cos(a)[:, None] * S[0] + np.sin(a)[:, None] * U[0]
        prof = [(CUFF0 + 0.004, 0.03), (CUFF0, 0.039), (CUFF0 - 0.006, 0.042), (CUFF1 + 0.006, 0.038), (CUFF1, 0.036), (CUFF1 - 0.002, 0.02)]
        if l:
            prof = [prof[0], prof[2], prof[4], prof[5]]
        G = np.array([W + ax * s + D * r for s, r in prof])
        u, v = np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(0.52, 0.98, len(prof)))
        m = geo.grid(G, True, np.stack([u, v], -1))
        out = m.v - W
        out -= (out @ ax)[:, None] * ax
        if (m.n * out).sum() < 0:
            m.f = m.f[:, ::-1].copy(); m.n = -m.n
        return Pt.pair(m)

    cache = {}

    def make(l):
        c, k = collar(l), cuff(l)
        cache[len(c.v) + len(k.v)] = len(c.v)
        return merge([c, k])

    def weights(V):
        n = cache[len(V)]
        Wt = cr.skin_at(V)
        # cuffs ride the forearm alone so they stay rigid
        Wt[n:] = Pt.pair_weights(cr, 'foreArmR', 'foreArmL')(V[n:])
        return Wt

    def paint(tx):
        u, v = tx.uv.T
        is_cuff = v > 0.5
        t = np.where(is_cuff, (v - 0.52) / 0.46, (v - 0.02) / 0.46)
        rib = np.sin(u * 2 * np.pi * np.where(is_cuff, 24, 60))
        tx.fill(GREEN, rough=0.6, fuzz=0.35, gloss=0.35)
        tx.shade(1 + 0.1 * rib)
        tx.height = rib * 0.0005
        # a thin cream line knitted into the cuffs
        line = sstep(0.05, 0.03, np.abs(t - 0.62)) * is_cuff
        tx.paint('#cfc4a8', line * 0.8)
        tx.occl = 0.75 + 0.25 * sstep(0.0, 0.25, np.minimum(t, 1 - t))
    cr.add_mesh('trim', make, paint, tile=(192, 64), bone=weights, ao=0.5, lods=(0, 1))


def arm_coords(Q):
    """(along, around) metres on the right arm."""
    S, E, W = B['upperArmR'], B['foreArmR'], B['handR']
    t1, d1 = seg_param(Q, S, E)
    t2, d2 = seg_param(Q, E, W)
    l1, l2 = np.linalg.norm(E - S), np.linalg.norm(W - E)
    up = d1 < d2
    along = np.where(up, t1 * l1, l1 + t2 * l2)
    ax = np.where(up[:, None], norm(E - S), norm(W - E))
    c = np.where(up[:, None], S + t1[:, None] * (E - S), E + t2[:, None] * (W - E))
    r = Q - c
    s = norm(np.cross(ax, [1.0, 0, 0]))
    o = np.cross(s, ax)
    ang = np.arctan2((r * s).sum(1), (r * o).sum(1))
    return along, ang, l1


def paint_jacket(tx, m):
    Q = tx.sym()
    x, y, z = Q[:, 0], Q[:, 1], Q[:, 2]
    inn = lambda d: sstep(-0.0015, 0.0015, d)
    arm = sstep(0.35, 0.65, tx.tag('arm', 0.006))
    core = 1 - arm
    front = (z < 0.19).astype(float); back = 1 - front
    along, ang, l1 = arm_coords(Q)
    W, E = B['handR'], B['foreArmR']
    dw = (Q - W) @ norm(E - W)
    cd = collar_d(tx.P)
    near = (np.linalg.norm(Q - W, axis=1) < 0.12).astype(float)
    tx.fill(ORANGE, mask=m)
    collar = inn(cd + COLLAR_H * 0.85) * core
    hem = inn(HEM + 0.03 - y) * core
    trim = np.maximum.reduce([collar, hem, inn(CUFF0 - dw) * near])
    # Cream racing stripe across the back and darker side panels.
    stripe = inn(0.01 - np.abs(y - (0.665 - 0.15 * x))) * core * back * (1 - trim) * inn(0.13 - x)
    tx.paint('#d9cfb4', stripe * m)
    side = x - (0.15 - 0.1 * (y - 0.6))
    tx.paint('#b04c20', inn(side) * core * (1 - trim) * (1 - stripe) * m)
    tx.paint(GREEN, trim * m)
    tx.cloth(m, kind='plain', weave=0.004, depth=0.00006, rough=0.4, fuzz=0.45, mottle=0.04)
    tx.gloss = tx.gloss * (1 - m) + (0.55 - 0.2 * trim) * m
    tx.rough = tx.rough + 0.25 * trim * m

    # Quilting laid out on each panel: wrapped around the torso, channels around the sleeves.
    n1 = fbm(tx.P, 0.08, 2, 31) - 0.5
    arc = np.arctan2(x, -(z - 0.19)) * 0.16
    s = 0.055
    a = (arc + y) / s + n1 * 0.15; b = (arc - y) / s - n1 * 0.15
    f = np.minimum(np.abs(a - np.round(a)), np.abs(b - np.round(b)))
    ch = (along + 0.006 * np.sin(ang * 2)) / 0.045
    fa = np.abs(ch - np.round(ch))
    f = f * core + fa * arm
    q = m * (1 - trim)
    puff = np.sqrt(np.clip(f * 2.4, 0, 1))
    tx.height += (puff - 0.6) * 0.0035 * q
    tx.occl *= 1 - 0.3 * sstep(0.1, 0.0, f) * q
    tx.shade(1 - 0.2 * sstep(0.07, 0.0, f) * q)

    # Folds at the elbows, above the cuffs and across the waist.
    n2 = fbm(tx.P, 0.05, 2, 33)
    el = np.exp(-((along - l1) / 0.05) ** 2) + 0.8 * np.exp(-((dw - 0.09) / 0.03) ** 2)
    fa2 = np.sin(along * 260 + n2 * 9 + ang) * el * arm
    fw = np.sin(y * 200 + x * 60 + n2 * 10) * np.exp(-((y - 0.54) / 0.04) ** 2) * core
    fo = (fa2 + fw) * q
    tx.height += fo * 0.0025
    tx.occl *= 1 - 0.25 * np.clip(-fo, 0, 1)
    tx.shade(1 + 0.06 * fo)

    # Seams and placket.
    tx.seam(side, width=0.002, depth=0.0008, stitch=None, mask=m * core * (1 - trim))
    tx.seam(y - (HEM + 0.03), width=0.0025, depth=0.001, stitch=None, mask=m * core)
    tx.seam(tx.P[:, 0], width=0.003, depth=0.0012, stitch=None, mask=m * front * core)
    tx.seam(tx.P[:, 0] - 0.036, width=0.002, depth=0.0008, stitch=None, mask=m * front * core * (1 - trim))
    # Number 5 on the back.
    sx, sy = tx.P[:, 0] / 0.045, (y - 0.755) / 0.045
    pts = np.array([(0.5, 1.0), (-0.4, 1.0), (-0.5, 0.1), (0.0, 0.25), (0.5, -0.05), (0.55, -0.5), (0.2, -0.95), (-0.25, -0.95), (-0.55, -0.7)])
    d5, _ = line_dist(np.c_[sx, sy, sx * 0], np.c_[pts, pts[:, 0] * 0])
    tx.paint('#e2d8bc', sstep(0.2, 0.15, d5) * back * core * m)
