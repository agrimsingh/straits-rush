"""Cloth draping from flat sewing patterns.

A garment is a set of flat panels, each a structured grid in pattern space (metres). Panels are
placed around the body, sewn edge to edge and settled under gravity by a position-based solver
whose rest lengths come from the flat pattern."""
import math
import numpy as np
from numba import njit
from core import *
from body import SX, SY, SZ, HX


@njit(cache=True)
def _vol(V, lo, st, x, y, z):
    fx = min(max((x - lo[0]) / st, 0.0), V.shape[0] - 1.001)
    fy = min(max((y - lo[1]) / st, 0.0), V.shape[1] - 1.001)
    fz = min(max((z - lo[2]) / st, 0.0), V.shape[2] - 1.001)
    i, j, k = int(fx), int(fy), int(fz)
    a, b, c = fx - i, fy - j, fz - k
    return ((V[i, j, k] * (1 - a) + V[i + 1, j, k] * a) * (1 - b) + (V[i, j + 1, k] * (1 - a) + V[i + 1, j + 1, k] * a) * b) * (1 - c) + \
           ((V[i, j, k + 1] * (1 - a) + V[i + 1, j, k + 1] * a) * (1 - b) + (V[i, j + 1, k + 1] * (1 - a) + V[i + 1, j + 1, k + 1] * a) * b) * c


@njit(cache=True)
def _solve(X, inv, E, rest, stiff, sew, T, invt, V, lo, st, gap, steps, sew_steps, bend, fric, xlim, anc, amax):
    n = X.shape[0]
    vel = np.zeros_like(X)
    prev = X.copy()
    dt = 1 / 400.0
    sew0 = np.zeros(sew.shape[0])
    for s in range(sew.shape[0]):
        a, b = sew[s, 0], sew[s, 1]
        sew0[s] = math.sqrt((X[a, 0] - X[b, 0]) ** 2 + (X[a, 1] - X[b, 1]) ** 2 + (X[a, 2] - X[b, 2]) ** 2)
    for it in range(steps):
        ph = min(it / sew_steps, 1.0)
        grav = 9.8 * min(max((it - sew_steps * 0.8) / sew_steps, 0.0), 1.0)
        damp = 0.97 if it < steps * 0.8 else 0.9
        for i in range(n):
            for d in range(3):
                prev[i, d] = X[i, d]
            if inv[i] > 0:
                vel[i, 1] -= grav * dt
                for d in range(3):
                    X[i, d] += vel[i, d] * dt
            if invt[i] > 0:
                for d in range(3):
                    X[i, d] += (T[i, d] - X[i, d]) * invt[i]
        for s in range(sew.shape[0]):
            a, b = sew[s, 0], sew[s, 1]
            dx, dy, dz = X[b, 0] - X[a, 0], X[b, 1] - X[a, 1], X[b, 2] - X[a, 2]
            L = math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-12
            r = sew0[s] * (1 - ph)
            w = inv[a] + inv[b]
            if L > r and w > 0:
                c = (L - r) / L / w
                X[a, 0] += dx * c * inv[a]; X[a, 1] += dy * c * inv[a]; X[a, 2] += dz * c * inv[a]
                X[b, 0] -= dx * c * inv[b]; X[b, 1] -= dy * c * inv[b]; X[b, 2] -= dz * c * inv[b]
        for rep in range(4):
            for e_ in range(E.shape[0]):
                e = e_ if (it + rep) % 2 == 0 else E.shape[0] - 1 - e_
                a, b = E[e, 0], E[e, 1]
                w = inv[a] + inv[b]
                if w == 0:
                    continue
                dx, dy, dz = X[b, 0] - X[a, 0], X[b, 1] - X[a, 1], X[b, 2] - X[a, 2]
                L = math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-12
                k = stiff[e]
                if k < 0:
                    k = bend
                elif k > 1.5:
                    # long-range tethers only resist stretch
                    if L < rest[e] * 1.02:
                        continue
                    k = 0.3
                elif L < rest[e]:
                    k *= 0.5
                c = (L - rest[e]) / L / w * k
                X[a, 0] += dx * c * inv[a]; X[a, 1] += dy * c * inv[a]; X[a, 2] += dz * c * inv[a]
                X[b, 0] -= dx * c * inv[b]; X[b, 1] -= dy * c * inv[b]; X[b, 2] -= dz * c * inv[b]
        for i in range(n):
            if inv[i] == 0:
                continue
            j = anc[i]
            if j >= 0:
                dx, dy, dz = X[i, 0] - X[j, 0], X[i, 1] - X[j, 1], X[i, 2] - X[j, 2]
                L = math.sqrt(dx * dx + dy * dy + dz * dz)
                if L > amax[i]:
                    c = amax[i] / L
                    X[i, 0] = X[j, 0] + dx * c; X[i, 1] = X[j, 1] + dy * c; X[i, 2] = X[j, 2] + dz * c
            x, y, z = X[i, 0], X[i, 1], X[i, 2]
            d = _vol(V, lo, st, x, y, z) - gap[i]
            if d < 0:
                h = st * 0.5
                gx = _vol(V, lo, st, x + h, y, z) - _vol(V, lo, st, x - h, y, z)
                gy = _vol(V, lo, st, x, y + h, z) - _vol(V, lo, st, x, y - h, z)
                gz = _vol(V, lo, st, x, y, z + h) - _vol(V, lo, st, x, y, z - h)
                gl = math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-12
                gx /= gl; gy /= gl; gz /= gl
                push = min(-d, 0.01)
                x += gx * push; y += gy * push; z += gz * push
                mx, my, mz = x - prev[i, 0], y - prev[i, 1], z - prev[i, 2]
                mn = mx * gx + my * gy + mz * gz
                x -= (mx - mn * gx) * fric; y -= (my - mn * gy) * fric; z -= (mz - mn * gz) * fric
            if abs(x) > xlim[i]:
                x = math.copysign(xlim[i], x)
            X[i, 0], X[i, 1], X[i, 2] = x, y, z
            for c_ in range(3):
                v = (X[i, c_] - prev[i, c_]) / dt * damp
                vel[i, c_] = min(max(v, -2.0), 2.0)


class Panel:
    def __init__(self, uv, P, name=''):
        self.uv, self.P0, self.name = np.asarray(uv, float), np.asarray(P, float), name
        self.shape = self.uv.shape[:2]


class Garment:
    def __init__(self):
        self.panels, self.sews, self.n, self.cross = [], [], 0, []

    def add(self, uv, P, name=''):
        p = Panel(uv, P, name)
        p.idx = np.arange(self.n, self.n + p.uv[..., 0].size).reshape(p.shape)
        self.n += p.idx.size
        p.anchor = False
        p.pin = np.zeros(p.shape); p.gap = np.full(p.shape, 0.006); p.xlim = np.full(p.shape, 9.0)
        self.panels.append(p)
        return p

    def sew(self, a, b, ia=None, ib=None):
        """Sew edge a to edge b. ia, ib: the rows just inside each edge, tied across the seam against folding."""
        a, b = np.asarray(a).ravel(), np.asarray(b).ravel()
        assert len(a) == len(b), (len(a), len(b))
        self.sews += list(zip(a, b))
        if ia is not None:
            self.cross += list(zip(a, np.asarray(ia).ravel(), b, np.asarray(ib).ravel()))

    def run(self, vol, steps=900, sew_steps=250, bend=0.05, fric=0.3, shear=0.3, start=None):
        cat = lambda k: np.concatenate([getattr(p, k).reshape((-1,) + getattr(p, k).shape[2:]) for p in self.panels])
        X, uv = (cat('P0') if start is None else cat(start)).copy(), cat('uv')
        E, K = [], []
        for p in self.panels:
            I = p.idx
            for a, b, k in ((I[:, :-1], I[:, 1:], 1.0), (I[:-1], I[1:], 1.0), (I[:-1, :-1], I[1:, 1:], shear), (I[1:, :-1], I[:-1, 1:], shear),
                            (I[:, :-2], I[:, 2:], -1.0), (I[:-2], I[2:], -1.0),
                            (I[:-6], I[6:], 2.0), (I[:-16], I[16:], 2.0), (I[:, :-6], I[:, 6:], 2.0)):
                E.append(np.stack([a.ravel(), b.ravel()], 1)); K.append(np.full(a.size, k))
        E = np.concatenate(E).astype(np.int64); K = np.concatenate(K)
        rest = np.linalg.norm(uv[E[:, 0]] - uv[E[:, 1]], axis=1)
        if self.cross:
            c = np.array(self.cross, np.int64)
            r2 = np.linalg.norm(uv[c[:, 0]] - uv[c[:, 1]], axis=1) + np.linalg.norm(uv[c[:, 2]] - uv[c[:, 3]], axis=1)
            E = np.concatenate([E, c[:, [1, 3]]]); K = np.concatenate([K, -np.ones(len(c))]); rest = np.concatenate([rest, r2])
        o = np.random.default_rng(0).permutation(len(E)); E, K, rest = E[o], K[o], rest[o]
        sew = np.array(self.sews, np.int64).reshape(-1, 2)
        pin = cat('pin')
        inv = np.where(pin >= 1, 0.0, 1.0)
        anc = np.full(self.n, -1, np.int64); amax = np.zeros(self.n)
        for p in self.panels:
            if p.anchor:
                anc[p.idx] = p.idx[:1]
                amax[p.idx] = np.r_[np.zeros((1, p.shape[1])), np.cumsum(np.linalg.norm(np.diff(p.uv, axis=0), axis=2), 0)] * 1.01
        V, lo, st = vol
        _solve(X, inv, E, rest, K, sew, cat('P0').copy(), np.where(pin >= 1, 0.0, pin), V.astype(np.float64), lo, st, cat('gap'),
               steps, sew_steps, bend, fric, cat('xlim'), anc, amax)
        # weld the seams
        par = np.arange(self.n)
        def find(i):
            while par[i] != i:
                par[i] = par[par[i]]; i = par[i]
            return i
        for a, b in sew:
            par[find(a)] = find(b)
        root = np.array([find(i) for i in range(self.n)])
        acc = np.zeros_like(X); cnt = np.zeros(self.n)
        np.add.at(acc, root, X); np.add.at(cnt, root, 1)
        X = (acc / np.maximum(cnt, 1)[:, None])[root]
        for p in self.panels:
            p.P = X[p.idx]
        return self


def collider(b, arms=True, legs=True, extra=(), st=0.008, lo=(-0.4, 0.0, -0.35), hi=(0.4, 1.6, 0.35)):
    V, lo_, st = b.torso_f.volume(lo, hi, st)
    ax = [lo_ + 0 for lo_ in [lo_[i] + st * np.arange(V.shape[i]) for i in range(3)]]
    G = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
    Gm = G.copy(); Gm[..., 0] = np.abs(Gm[..., 0])
    if legs:
        V = np.minimum(V, b.leg_f.dist(Gm))
    if arms:
        V = np.minimum(V, b.arm_f.dist(Gm))
    for F in extra:
        V = np.minimum(V, F.dist(G))
    return V.astype(np.float32), lo_, st


def coons(top, bot, left, right):
    """Grid bounded by four curves: top and bottom run left to right, left and right top to bottom."""
    H, W = len(left), len(top)
    u = np.linspace(0, 1, W)[None, :, None]; v = np.linspace(0, 1, H)[:, None, None]
    top, bot, left, right = map(np.asarray, (top, bot, left, right))
    return ((1 - v) * top[None] + v * bot[None] + (1 - u) * left[:, None] + u * right[:, None]
            - ((1 - u) * (1 - v) * top[0] + u * (1 - v) * top[-1] + (1 - u) * v * bot[0] + u * v * bot[-1]))


def curve(pts, n):
    """n points evenly spaced along a smooth curve through pts."""
    pts = np.asarray(pts, float)
    if len(pts) == 2:
        return mix(pts[0], pts[1], np.linspace(0, 1, n)[:, None])
    t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    f = PchipInterpolator(t, pts, axis=0)
    d = f(np.linspace(0, t[-1], 400))
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(d, axis=0), axis=1))]
    q = np.linspace(0, s[-1], n)
    return np.stack([np.interp(q, s, d[:, i]) for i in range(2)], 1)


def upsample(A, H, W, order=3):
    r, c = np.meshgrid(np.linspace(0, A.shape[0] - 1, H), np.linspace(0, A.shape[1] - 1, W), indexing='ij')
    if A.ndim == 2:
        return ndi.map_coordinates(A, [r, c], order=order, mode='nearest')
    return np.stack([ndi.map_coordinates(A[..., i], [r, c], order=order, mode='nearest') for i in range(A.shape[2])], -1)


def girth(F, y, c=(0, 0.01), n=64):
    """Circumference of a horizontal section."""
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    D = np.stack([np.sin(a), 0 * a, -np.cos(a)], 1)
    C = np.tile([c[0], y, c[1]], (n, 1)).astype(float)
    P = C + D * F.cast(C, D, 0.4)[:, None]
    return float(np.linalg.norm(P - np.roll(P, 1, 0), axis=1).sum())


def ring(F, y, th, off=0.006, c=(0, 0.01)):
    """Points on section y at angles th (0 = front, +th toward +x)."""
    D = np.stack([np.sin(th), 0 * th, -np.cos(th)], 1)
    C = np.tile([c[0], y, c[1]], (len(th), 1)).astype(float)
    return C + D * (F.cast(C, D, 0.4) + off)[:, None]


def even_ring(F, y, n, a0, a1, off=0.006, c=(0, 0.01)):
    """n points evenly spaced along the section between two angles."""
    th = np.linspace(a0, a1, 200)
    P = ring(F, y, th, off, c)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    q = np.linspace(0, s[-1], n)
    return np.stack([np.interp(q, s, P[:, i]) for i in range(3)], 1)


def swing(P, ang, w=1.0):
    """Rotate points about the shoulder joints, lifting the arms outward by `ang` radians."""
    s = np.where(P[..., 0] < 0, -1.0, 1.0)
    a = ang * w
    x, y = np.abs(P[..., 0]) - SX, P[..., 1] - SY
    c, n = np.cos(a), np.sin(a)
    return np.stack([s * (SX + x * c - y * n), SY + x * n + y * c, P[..., 2]], -1)


def apose_collider(b, ang, extra=(), st=0.008, lo=(-0.55, 0.6, -0.35), hi=(0.55, 1.6, 0.35)):
    V, lo_, st = collider(b, arms=False, extra=extra, st=st, lo=lo, hi=hi)
    G = np.stack(np.meshgrid(*[lo_[i] + st * np.arange(V.shape[i]) for i in range(3)], indexing='ij'), -1)
    Q = swing(G, -ang); Q[..., 0] = np.abs(Q[..., 0])
    return np.minimum(V, b.arm_f.dist(Q)).astype(np.float32), lo_, st
