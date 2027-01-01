"""Lumi's hands: five long webbed fingers with hooked claws, modelled open.

Each finger has three joints. The rotations and knuckle shifts that close the hand around the
wheel rim are stored in the pack header and applied by motion.ts.
"""
import numpy as np
from scipy.spatial.transform import Rotation
from ck import geo, parts as Pt, body as Bd
from ck.rig import B, GRIP_R
from ck.sculpt import norm
from ck.surface import col, mix
from ck.tex import sstep, fbm
from creatures.lumi_kit import Kit, coat, full, sub_uv

OUT = np.array([1.0, 0, 0])
FR = 0.0072
RR = Bd.RIM_R + FR * 0.85
SEG = (0.036, 0.027, 0.022)
LEN = (0.8, 0.95, 1.05, 1.0, 0.82)          # little finger to thumb
FAN = np.radians((-24, -10, 2, 14, 34))
R_FINGER, R_PALM, R_WEB, R_CLAW = (0, 0, 0.5, 0.6), (0.5, 0, 1, 0.6), (0, 0.62, 0.6, 1), (0.62, 0.62, 1, 1)


def frame(f, n):
    f = norm(f); s = norm(np.cross(n, f))
    return np.stack([f, s, np.cross(f, s)], 1)


def rim(a, o, r=RR):
    return np.array(GRIP_R) + Bd.RIM_T * o + (OUT * np.cos(a) - Bd.AX * np.sin(a)) * r


class Hand:
    """Authored open; `rot` and `move` carry each joint into the grip."""

    def __init__(self):
        w = B['handR'].copy()
        self.w = w
        offs = np.array([-0.028, -0.014, 0.0, 0.014, 0.027])
        a0 = np.radians([5, 0, -3, 0, -10])
        K = np.array([rim(a, o, RR + 0.002) for a, o in zip(a0, offs)])
        self.fwd = norm(K.mean(0) - w)
        self.dorsal = norm(OUT - self.fwd * (OUT @ self.fwd))
        self.side = np.cross(self.dorsal, self.fwd)
        if self.side @ Bd.RIM_T < 0:
            self.side = -self.side
        self.flat, self.rot, self.move = [], [], []
        for i in range(5):
            L = np.array(SEG) * LEN[i]
            ang = a0[i] + np.r_[0, np.cumsum(2 * np.arcsin(L / (2 * RR)))]
            C = np.array([rim(a, offs[i]) for a in ang])
            o = (i - 2) / 2
            d = self.fwd * np.cos(FAN[i]) + self.side * np.sin(FAN[i])
            O = [w + self.fwd * (0.05 - 0.007 * o * o - 0.008 * (i == 4)) + self.side * (o * 0.019 + 0.003 * (i == 4))]
            for l, bend in zip(L, (0.05, 0.16, 0.3)):
                O.append(O[-1] + norm(d - self.dorsal * bend) * l)
            O = np.array(O)
            Rc, prev = [], np.eye(3)
            for j in range(3):
                am = (ang[j] + ang[j + 1]) / 2
                nc = OUT * np.cos(am) - Bd.AX * np.sin(am)
                R = frame(C[j + 1] - C[j], nc) @ frame(O[j + 1] - O[j], self.dorsal).T
                Rc.append(prev.T @ R); prev = R
            self.flat.append(O); self.rot.append(Rc); self.move.append(C[0] - O[0])

    def name(self, i, j):
        return f'digit{j}{"abcde"[i]}R'


def chain_w(t, cuts, names, soft=0.12):
    """Weights along a chain parameter t; cuts[k] is where names[k+1] takes over."""
    out, rest = {}, np.ones_like(t)
    for k, c in enumerate(cuts):
        nxt = sstep(c - soft, c + soft, t)
        out[names[k]] = rest * (1 - nxt)
        rest = rest * nxt
    out[names[-1]] = rest
    return out


def along(C, t):
    """Points on a joint chain at parameter t (0..3)."""
    j = np.minimum(t.astype(int), 2)
    return C[j] + (C[j + 1] - C[j]) * (t - j)[:, None]


def hands(cr):
    h = Hand()
    rots = []
    for i in range(5):
        par = 'handR'
        for j in range(3):
            cr.bone(h.name(i, j), par, h.flat[i][j], tip=h.flat[i][j + 1], mirror=True)
            par = h.name(i, j)
            mv = h.move[i] if j == 0 else np.zeros(3)
            rots.append([par, *[round(float(x), 4) for x in (*Rotation.from_matrix(h.rot[i][j]).as_quat(), *mv)]])
    kit = Kit(cr)
    names = lambda i: ['handR'] + [h.name(i, j) for j in range(3)]

    def make(l):
        per, sides = ((3, 6), (1, 4), (1, 3))[l]
        t = np.linspace(0, 3, 3 * per + 1)
        # palm
        rows, sides_p = ((6, 12), (3, 6), (2, 4))[l]
        s = np.linspace(0, 1, rows)
        root = h.w - h.fwd * 0.02
        P = root + h.fwd * 0.066 * s[:, None]
        wid = np.interp(s, [0, 0.3, 0.7, 1], [0.013, 0.019, 0.025, 0.026])
        th = np.interp(s, [0, 0.3, 0.7, 1], [0.012, 0.014, 0.0095, 0.008])
        sh = np.repeat(np.r_[s * 0.6, 0.6], sides_p + 1)
        kit.add(geo.tube(P, wid, sides=sides_p, flat=th / wid, up=h.dorsal, caps=(False, True)), {'handR': 1 - sh, h.name(2, 0): sh}, R_PALM)
        if l == 2:
            C = h.flat[2]
            m = geo.tube(C, [0.03, 0.035, 0.035, 0.02], sides=4, flat=0.25, up=h.dorsal)
            kit.add(m, chain_w(np.repeat(np.arange(4.0), 5), [0, 1, 2], names(2), 0.3))
            return kit.done()
        for i in range(5):
            C = h.flat[i]
            P = along(C, t)
            T = norm(np.gradient(P, axis=0))
            up = np.tile(h.dorsal, (len(t), 1))
            r = FR * np.interp(t, [0, 0.5, 1, 1.5, 2, 2.6, 3], [1.15, 0.95, 1.08, 0.85, 0.95, 0.85, 0.6])
            m = geo.tube(P, r, sides=sides, up=up, caps=(False, True))
            tv = np.repeat(np.r_[t, 3.0], sides + 1)
            kit.add(m, chain_w(tv, [0, 1, 2], names(i), 0.25), R_FINGER)
            if l == 0:
                c = Pt.claw_mesh(C[3], T[-1], 0.017, 0.0042, bend=0.6, down=-up[-1], flat=0.6, sides=4, seg=3)
                kit.add(c, h.name(i, 2), R_CLAW)
        # webbing between fingers, scalloped at the free edge
        nr, nc = ((6, 3), (3, 2))[l]
        for i in range(4):
            x = np.linspace(0, 1, nc)
            reach = 2.1 - 0.6 * np.sin(np.pi * x)
            q = np.linspace(0, 1, nr)[:, None] * reach[None]
            A, Bp = along(h.flat[i], q.ravel()), along(h.flat[i + 1], q.ravel())
            xx = np.tile(x, nr)
            G = (A + (Bp - A) * xx[:, None]).reshape(nr, nc, 3)
            wa, wb = chain_w(q.ravel(), [0, 1, 2], names(i), 0.25), chain_w(q.ravel(), [0, 1, 2], names(i + 1), 0.25)
            W = {k: v * (1 - xx) for k, v in wa.items()}
            for k, v in wb.items():
                W[k] = W.get(k, 0) + v * xx
            uv = np.stack(np.meshgrid(x, np.linspace(0, 1, nr)), -1)
            for f in (False, True):
                kit.add(geo.grid(G, uv=uv, flip=f), W, R_WEB, thin=0.3 + 0.5 * np.repeat(np.linspace(0, 1, nr), nc))
        return kit.done()

    def paint(tx):
        u, v = tx.uv.T
        st = fbm(np.c_[u * 24, v * 6, u * 0], 1.0, 2, 4)
        st2 = fbm(np.c_[u * 8, v * 5, u * 0 + 3], 1.0, 2, 9)
        c = mix(full('#77735f', tx.n), coat(np.c_[u * 0.12, v * 0.12, u * 0 + 2], 0.6, 70, pale=0.15), 0.7) * (0.75 + 0.35 * st + 0.15 * st2)[:, None]
        tx.fill(c, rough=0.7, fuzz=0.7, gloss=0.25)
        tx.height += (st - 0.5) * 0.001
        sel, a, b = sub_uv(tx, R_FINGER)
        # geo.tube: u=0.25 is the dorsal side
        palm = sstep(0.2, 0.1, np.abs(a - 0.75)) * sel
        tx.fill('#6e5c4e', rough=0.55, fuzz=0.3, gloss=0.35, mask=np.maximum(palm * 0.7, sel * sstep(0.9, 1.0, b) * 0.4))
        sel, a, b = sub_uv(tx, R_PALM)
        tx.paint(full('#7c7766', tx.n) * (0.75 + 0.5 * st)[:, None], sel * sstep(0.7, 0.0, b))
        tx.fill('#6e5c4e', rough=0.55, fuzz=0.3, gloss=0.35, mask=sstep(0.2, 0.1, np.abs(a - 0.75)) * sel * sstep(0.2, 0.5, b) * 0.7)
        sel, a, b = sub_uv(tx, R_WEB)
        tx.fill(mix(c * 0.92, col('#7a6a58'), b * 0.5), rough=0.65, fuzz=0.7, mask=sel.astype(float))
        sel, a, b = sub_uv(tx, R_CLAW)
        tx.fill(mix(full('#3a302a', tx.n), col('#b0a08a'), b ** 1.3), rough=0.35, fuzz=0, gloss=0.6, mask=sel.astype(float))
    cr.add_mesh('hands', make, paint, tile=(128, 128), bone=kit.weights, ao=0.3)
    r4 = lambda v: [round(float(x), 4) for x in v]
    return dict(fwd=r4(h.fwd), side=r4(h.side), joints=rots)
