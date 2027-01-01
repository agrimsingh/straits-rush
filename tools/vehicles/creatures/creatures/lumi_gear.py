"""Lumi's cropped vest and the webbed flap that encloses her tail."""
import numpy as np
from scipy.interpolate import PchipInterpolator, RegularGridInterpolator
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
from ck import geo
from ck.rig import chain_weights
from ck.sculpt import norm, smooth_path
from ck.surface import mix
from ck.tex import sstep, fbm
from creatures.lumi_kit import Kit, coat, full, sub_uv

HEM = 0.615
ZC = 0.195
ARC = 0.115
Y0, YH = 0.6, 0.25
PIPE = (0.1, 0.965, 0.9, 1.0)
# Vest outline: arc around the torso (0 front centre, 1 back centre) against height.
LO = PchipInterpolator([0, 0.2, 0.3, 0.37, 0.44, 0.5, 0.56, 0.63, 0.7, 0.8, 1],
                       [HEM, HEM + 0.003, HEM + 0.018, 0.69, 0.785, 0.803, 0.79, 0.7, HEM + 0.02, HEM + 0.004, HEM])
HI = PchipInterpolator([0, 0.12, 0.25, 0.5, 0.75, 1], [0.772, 0.786, 0.82, 0.842, 0.836, 0.83])


def vest(cr, torso):
    """torso: sculpt of the trunk and neck only."""
    kit = Kit(cr)
    # A smoothed radius field keeps the cloth from kinking over the shoulder.
    gs, gy = np.linspace(0, 1, 61), np.linspace(0.58, 0.87, 59)
    S0, Y_0 = np.meshgrid(gs, gy, indexing='ij')
    th = S0 * np.pi
    D = np.stack([np.sin(th), 0 * th, -np.cos(th)], -1).reshape(-1, 3)
    O = np.c_[0 * D[:, 0], Y_0.ravel(), np.full(len(D), ZC)]
    P0, ok = torso.raycast(O + D * 0.4, -D)
    assert ok.all()
    R0 = np.linalg.norm((P0 - O)[:, [0, 2]], axis=1).reshape(S0.shape)
    R1 = gaussian_filter(R0, (1.5, 1.2), mode='nearest')
    R1 = np.maximum(R1, R0 - 0.001)
    R1 = gaussian_filter(R1, 0.8, mode='nearest')
    field = RegularGridInterpolator((gs, gy), R1)

    def surf(S, Y):
        S, Y = np.broadcast_arrays(S, Y)
        r = field(np.c_[S.ravel(), Y.ravel()]).reshape(S.shape)
        th = S * np.pi
        return np.stack([np.sin(th) * r, Y, ZC - np.cos(th) * r], -1)

    def normals(S, Y):
        e = 0.004
        a = surf(np.minimum(S + e, 1), Y) - surf(np.maximum(S - e, 0), Y)
        b = surf(S, Y + e) - surf(S, Y - e)
        n = norm(np.cross(a, b).reshape(-1, 3)).reshape(a.shape)
        out = surf(S, Y) - [0, 0, ZC]; out[..., 1] = 0
        return n if (n * out).sum() > 0 else -n

    def lift(S, T):
        return 0.006 + 0.003 * np.sin(np.pi * T) + 0.003 * np.exp(-((S - 0.5) / 0.1) ** 2) + 0.003 * (1 - T) ** 3

    def make(l):
        ns, ny = ((37, 9), (13, 5), (7, 3))[l]
        for half, (s0, s1) in enumerate(((0.0, 0.5), (0.5, 1.0))):
            ss = np.linspace(s0, s1, ns // 2 + 1)
            lo, hi = LO(ss), HI(ss)
            S, T = np.meshgrid(ss, np.linspace(0, 1, ny))
            Y = lo + (hi - lo) * T
            fold = 0.0022 * np.sin(S * 45 + T * 5) * (1 - T) * sstep(0.45, 0.3, np.minimum(S, 1 - S)) * sstep(0, 0.05, np.minimum(S, 1 - S)) if l == 0 else 0
            N = normals(S, Y)
            P = surf(S, Y) + N * (lift(S, T) + fold + (0.003 if l else 0))[..., None]
            u = (S - s0) / 0.5 if half == 0 else (s1 - S) / 0.5
            uv = np.stack([half * 0.5 + 0.01 + u * 0.48, 0.01 + (Y - Y0) / YH * 0.93], -1)
            m = geo.grid(P, uv=uv)
            if (m.n * N.reshape(-1, 3)).sum() < 0:
                m.f = m.f[:, ::-1].copy(); m.n = -m.n
            kit.add(m, 'chest')
            if l < 2:
                # turned hem so the cloth has thickness
                for r, k in ((0, 1), (-1, -2)):
                    E = np.stack([P[r], P[r] - N[r] * 0.014])
                    e = geo.grid(E, uv=np.stack([uv[r], uv[r]]))
                    want = np.tile(P[r] - P[k], (2, 1))
                    if (e.n * want).sum() < 0:
                        e.f = e.f[:, ::-1].copy(); e.n = -e.n
                    kit.add(e, 'chest')
        if l == 0:
            # reflective piping cord along both edges
            s = np.linspace(0, 1, ns)
            for Y, T in ((LO(s), 0.0),):
                N = normals(s, Y)
                P = surf(s, Y) + N * (lift(s, T) - 0.001)[..., None]
                kit.add(geo.tube(P, 0.0024, sides=5, up=N), 'chest', PIPE)
        return kit.done()

    es = np.linspace(0, 1, 1500)
    edge = cKDTree(np.r_[surf(es, LO(es)), surf(es, HI(es))])

    def paint(tx):
        u, v = tx.uv.T
        half = (u > 0.5).astype(float)
        a = np.clip((u - half * 0.5 - 0.01) / 0.48, 0, 1)
        s = np.where(half > 0, 1 - a * 0.5, a * 0.5)
        y = Y0 + (v - 0.01) / 0.93 * YH
        x = a * 0.5 * np.pi * ARC          # metres from the centre line
        lo = LO(s)
        d = edge.query(surf(s, np.clip(y, 0.58, 0.87)))[0]
        aa = 0.0008
        inn = lambda q: sstep(-aa, aa, q)
        front, back = 1 - half, half
        tx.fill('#b02a33', rough=0.62, fuzz=0.25, gloss=0.35)
        # darker side gussets
        side = x - (0.1 - (y - 0.62) * 0.12)
        tx.paint('#7e1c26', inn(side))
        # amber chevron on the chest
        ch = np.abs(y - (0.7 + x * 0.35)) - 0.006
        tx.paint('#d8952f', inn(-ch) * inn(x - 0.014) * inn(-side - 0.006) * front)
        Q = np.c_[x, y, half * 3]
        n1 = fbm(Q, 0.04, 3, 5)
        weave = np.sin((x + y) * 2 * np.pi / 0.004)
        tx.shade(0.93 + 0.14 * n1 + 0.03 * weave)
        tx.height += weave * 0.00008
        tx.rough += (n1 - 0.5) * 0.15
        # soft folds rising from the hem
        f = np.sin(x * 160 + (y - 0.6) * 60 + n1 * 6) * sstep(0.12, 0.0, y - lo) * sstep(0.0, 0.015, x)
        tx.height += f * 0.0015
        tx.occl *= 1 - 0.15 * np.clip(-f, 0, 1)
        tx.shade(1 + 0.06 * f)
        # seams
        yoke = y - 0.765
        inside = sstep(0.008, 0.011, d)
        for dd, al, mk in ((side, y, inside), (yoke, x, inside * back), (d - 0.009, x + y, None)):
            tx.seam(dd, width=0.0012, depth=0.0008, stitch='#c8787c', stitch_pitch=0.006, along=al, mask=mk)
        # binding
        bind = inn(0.004 - d)
        tx.fill('#c9cbc6', rough=0.3, metal=0.5, gloss=0.8, fuzz=0, mask=bind)
        tx.height += bind * 0.0008
        # zip
        z = front * (1 - bind)
        tx.fill('#2a2224', rough=0.6, mask=inn(0.005 - x) * z)
        tooth = sstep(0.2, 0.6, np.sin(y * 2 * np.pi / 0.005))
        teeth = inn(0.0025 - x) * z
        tx.fill(full('#b8b8b4', tx.n) * (0.5 + 0.5 * tooth)[:, None], rough=0.35, metal=0.8, gloss=0.6, fuzz=0, mask=teeth)
        tx.height += teeth * (0.0008 + 0.0006 * tooth)
        # reflective band and three chevrons on the back
        band = inn(0.009 - np.abs(y - 0.655)) * back
        tx.fill('#c9cbc6', rough=0.3, metal=0.5, gloss=0.8, fuzz=0, mask=band)
        for k in range(3):
            cv = inn(0.0055 - np.abs(y - (0.695 + k * 0.024 + x * 0.4))) * inn(0.055 - x) * back
            tx.paint('#e2dccb', cv)
        sel, _, _ = sub_uv(tx, PIPE)
        tx.fill('#d4d6d0', rough=0.25, metal=0.6, gloss=0.85, fuzz=0, mask=sel.astype(float))
    cr.add_mesh('vest', make, paint, tile=(320, 200), bone='skin', ao=0.7)


TAIL = np.array([(0, 0.42, 0.22), (0, 0.455, 0.42), (0, 0.565, 0.58), (0, 0.615, 0.72), (0, 0.61, 0.86), (0, 0.575, 1.0)])


def tail(cr):
    """A broad, thin web around the tail, with scalloped trailing edges."""
    spine = smooth_path(TAIL, 80)
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(spine, axis=0), axis=1))]
    at = lambda t: np.stack([np.interp(np.asarray(t) * arc[-1], arc, spine[:, i]) for i in range(3)], -1)
    names = cr.chain('tail', 'hips', [at(i / 4) for i in range(4)], tip=at(1.0))
    cr.rig('tail0', amount=0.4, maxAngle=0.06)
    kit = Kit(cr)
    width = PchipInterpolator([0, 0.15, 0.3, 0.45, 0.6, 0.75, 1.0], [0.07, 0.085, 0.095, 0.125, 0.14, 0.135, 0.12])

    def make(l):
        nr, nc = ((18, 15), (8, 5), (4, 3))[l]
        x = np.linspace(-1, 1, nc)
        # trailing edge curves in on both sides of the tail tip
        reach = 1 - 0.2 * np.abs(x) ** 1.3 - 0.07 * np.sin(np.pi * np.abs(x))
        q = np.linspace(0, 1, nr)[:, None]
        t = q * reach[None]
        C = at(t)
        w = width(t)
        ax = np.abs(x)[None]
        droop = -0.035 * ax ** 1.8 * sstep(0.2, 0.6, t)
        pleat = 0.008 * np.sin(ax * np.pi * 4) * sstep(0.2, 0.6, t) * (l == 0)
        ridge = 0.016 * np.exp(-(ax * w / 0.022) ** 2) * (1 - 0.6 * t)
        G = C + np.stack([x * w, droop + pleat, 0 * t], -1)
        cw = chain_weights(cr.skel, C.reshape(-1, 3), names, 0.5)
        W = {b: cw[:, j] for j, b in enumerate(names)}
        uv = np.stack([0.5 + 0.5 * x * w / 0.14, t], -1)
        thin = (0.2 + 0.8 * np.maximum(sstep(0.5, 1, ax) * np.ones_like(t), sstep(0.7, 1, q) * np.ones_like(t))).ravel()
        top = G + np.stack([0 * t, ridge + 0.008 * (1 - ax ** 2), 0 * t], -1)
        bot = G - np.stack([0 * t, ridge * 0.5 + 0.008 * (1 - ax ** 2), 0 * t], -1)
        for H, sg in ((top, 1), (bot, -1)):
            m = geo.grid(H, uv=uv)
            if m.n[:, 1].sum() * sg < 0:
                m.f = m.f[:, ::-1].copy(); m.n = -m.n
            kit.add(m, W, mirror=False, thin=thin)
        return kit.done()

    def paint(tx):
        u, v = tx.uv.T
        Q = np.c_[(u - 0.5) * 0.28, np.full(tx.n, 5.0), v * 0.8]
        c = coat(Q, 1.0, 60)
        st = fbm(np.c_[Q[:, 0] * 160, Q[:, 2] * 30, Q[:, 1]], 1.0, 2, 7)
        st2 = fbm(np.c_[Q[:, 0] * 60, Q[:, 2] * 14, Q[:, 1]], 1.0, 2, 8)
        c = c * (0.8 + 0.25 * st + 0.15 * st2)[:, None]
        x = np.abs(u - 0.5) * 2
        reach = 1 - 0.2 * (x * 1.1).clip(0, 1) ** 1.3
        glow = np.maximum(sstep(0.12, 0.0, reach - v), sstep(0.7, 1.0, x))
        c = mix(c, c * [1.15, 1.0, 0.9], glow * 0.6)
        tx.fill(c, rough=0.72, fuzz=0.85, gloss=0.2)
        tx.height += (st - 0.5) * 0.0015 + (st2 - 0.5) * 0.003
        tx.occl *= 0.7 + 0.3 * sstep(0.1, 0.4, v)
    cr.add_mesh('tailweb', make, paint, tile=(120, 300), bone=kit.weights, ao=0.3)
    return names
