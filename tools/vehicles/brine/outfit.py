"""Brine's gear: a padded violet harness and a navy knitted watch cap."""
import numpy as np
from scipy.ndimage import gaussian_filter1d
from ck import geo
from ck.sculpt import Sculpt, norm, v3, rot, smooth_path
from ck.tex import sstep
from layout import CARA

# Harness paths in CARA (x, f). Each runs from the front margin, over the back, to the rear.
FRONT = [(24.5, 15.0), (19.5, 7), (15, -1), (12.5, -9), (13.5, -16), (16.5, -20.5)]


def skin_path(sc, wpts, n):
    """Project a 3D kart-space control path onto the body."""
    P = smooth_path(np.asarray(wpts, float), n)
    for _ in range(3):
        P = sc.project(P, 0.0, iters=6)
        inner = gaussian_filter1d(P, 1.5, axis=0, mode='nearest')
        P[1:-1] = inner[1:-1]
    P = sc.project(P, 0.0, iters=6)
    N = gaussian_filter1d(sc.grad(P, h=0.01, margin=0.1), 2.5, axis=0, mode='nearest')
    return P, norm(N)


def dorsal_pts(sc, pts):
    q = CARA.p(np.c_[np.array(pts)[:, 0], np.full(len(pts), 40.0), np.array(pts)[:, 1]])
    return sc.raycast(q, CARA.d((0, -1, 0)))[0]


class Strap:
    def __init__(self, P, N, w, t, pad=None):
        self.P, self.N = P, N
        self.s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        u = self.s / self.s[-1]
        self.u = u
        self.pad = np.zeros(len(P)) if pad is None else sstep(pad[0] - 0.06, pad[0] + 0.04, u) * sstep(pad[1] + 0.06, pad[1] - 0.04, u)
        self.w = w * (1 + 0.35 * self.pad)
        self.t = t * (1 + 1.5 * self.pad)

    def add(self, sc, lift=0.0):
        end = sstep(0, 0.012, np.minimum(self.s, self.s[-1] - self.s))
        C = self.P + self.N * (self.t * 0.7 + lift)[:, None]
        sc.sweep([dict(p=C[i], w=self.w[i], h=self.t[i] * (0.5 + 0.5 * end[i]), e=3.2, up=self.N[i]) for i in range(len(C))], cap0=0.8, cap1=0.8, n=len(C) * 2)


def harness(body):
    top = dorsal_pts(body, FRONT)
    # continue under the front margin to the lower chest, and under the rear to the belly
    a = [CARA.p((17, -16, 2)), CARA.p((21, -10, 6)), CARA.p((24, -5, 10.5)), CARA.p((26, -0.5, 14))]
    b = [CARA.p((17.6, -1, -21.6)), CARA.p((15, -8, -18)), v3([0.15, 0.52, 0.215]), v3([0.14, 0.45, 0.2])]
    straps = []
    for sx in (1, -1):
        M = v3([sx, 1, 1])
        P, N = skin_path(body, np.vstack([a, top, b]) * M, 48)
        straps.append(Strap(P, N, 0.026, 0.0055, pad=(0.3, 0.72)))
    # yoke strap across the back
    X = dorsal_pts(body, [(-12.5, -9.5), (0, -11), (12.5, -9.5)])
    P, N = skin_path(body, X + [0, 0.0, 0], 14)
    straps.append(Strap(P, N, 0.018, 0.004))
    # chest strap under the mouth
    B = np.array([straps[0].P[2], (0.09, 0.535, -0.07), (0, 0.53, -0.08), (-0.09, 0.535, -0.07), straps[1].P[2]])
    P, N = skin_path(body, B, 20)
    straps.append(Strap(P, N, 0.02, 0.0045))
    sc = Sculpt('harness')
    with sc.using(region='canvas'):
        for s in straps[:2]:
            s.add(sc, 0.001)
        straps[2].add(sc, 0.0)
        straps[3].add(sc, 0.0)
    fc, fn = straps[3].P[10], straps[3].N[10]
    # centre plate and brass adjusters
    c = straps[2].P[7]; n = straps[2].N[7]
    back = norm(np.cross([1, 0, 0], n))
    with sc.using(region='canvas'):
        sc.box(c + n * 0.009, (0.04, 0.008, 0.034), bevel=0.007, dir=back, up=n, k=0.006)
    plates = []
    with sc.using(region='brass'):
        for s in straps[:2]:
            for u in (0.22, 0.8):
                i = int(np.searchsorted(s.u, u)); T = norm(s.P[i + 1] - s.P[i - 1]); N = s.N[i]
                o = s.P[i] + N * (s.t[i] * 1.7 + 0.003)
                plates.append((o, T, N))
                X_ = norm(np.cross(N, T))
                for dt in (-0.014, 0.014):
                    sc.box(o + T * dt, (0.031, 0.0045, 0.004), bevel=0.003, dir=T, up=N)
                for dx in (-0.028, 0.028):
                    sc.box(o + X_ * dx, (0.004, 0.0045, 0.017), bevel=0.003, dir=T, up=N)
        sc.cyl(c + n * 0.018, 0.016, 0.004, bevel=0.002, axis=n)
        sc.cyl(fc + fn * 0.01, 0.022, 0.005, bevel=0.003, axis=fn)
    return sc, straps


# ---- watch cap, worn a little askew
CAP_R = 0.1


class Cap:
    def __init__(self, body):
        base = body.raycast([[0.012, 1.2, 0.045]], (0, -1, 0))[0][0]
        self.R = rot(yaw=0, pitch=12, roll=-9)
        self.o = base - self.R @ [0, 0.012, 0]

    def prof(self, v):
        """Outer profile (r, y) by v in 0..1: cuff then crown."""
        keys = np.array([[0, .9, -.02], [.03, 1.0, -.006], [.07, 1.03, .008], [.25, 1.02, .034], [.30, .99, .041], [.33, .90, .043], [.36, .91, .046],
                         [.6, .82, .072], [.8, .6, .093], [.93, .32, .104], [1, .0, .107]])
        r = np.interp(v, keys[:, 0], keys[:, 1]); y = np.interp(v, keys[:, 0], keys[:, 2])
        return r * CAP_R, y

    def mesh(self, lod):
        ns, amp = ((64, 0.0), (24, 0.0), (10, 0.0))[lod]
        v = (np.r_[np.linspace(0, .36, 9), np.linspace(.46, 1, 7)], np.array([0, .05, .27, .34, .6, .85, 1.]), np.array([0, .1, .45, .8, 1.]))[lod]
        th = np.linspace(0, 2 * np.pi, ns, endpoint=False)
        r, y = self.prof(v)
        rib = amp * np.cos(th * 32)[None] * sstep(1.0, 0.6, v)[:, None]
        slouch = 0.018 * sstep(0.45, 1, v)
        rr = r[:, None] + rib
        G = np.stack([rr * np.cos(th), np.repeat(y[:, None], ns, 1), rr * np.sin(th) * 0.95 + slouch[:, None]], -1)
        u = np.linspace(0, 1, ns + 1)
        m = geo.grid(G, True, np.stack(np.meshgrid(u, v), -1))
        geo.orient_out(m, (0, 0.04, 0))
        return m.transform(self.R, self.o)
