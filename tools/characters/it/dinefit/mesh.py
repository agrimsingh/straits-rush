"""Small procedural meshes for arms, utensils and tableware."""
import numpy as np


class Mesh:
    def __init__(s):
        s.V, s.N, s.T, s.uv, s.cid, s.ao, s.bone, s.n = [], [], [], [], [], [], [], 0

    def add(s, V, T, N, uv, cid, bone=0, ao=1.0):
        V = np.asarray(V, float); T = np.asarray(T, np.int64).reshape(-1, 3); N = np.asarray(N, float)
        m = len(V)
        # Wind every triangle to face along its normals.
        fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
        flip = (fn * N[T].mean(1)).sum(1) < 0
        T = np.where(flip[:, None], T[:, ::-1], T)
        s.V.append(V); s.N.append(N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)); s.T.append(T + s.n)
        s.uv.append(np.broadcast_to(np.asarray(uv, float), (m, 2)).copy())
        s.cid.append(np.broadcast_to(cid, m).copy()); s.bone.append(np.broadcast_to(bone, m).copy())
        s.ao.append(np.broadcast_to(np.asarray(ao, float), m).copy()); s.n += m
        return s

    def done(s):
        c = lambda a, k: np.concatenate(a) if a else np.zeros((0, k)) if k else np.zeros(0)
        return dict(V=c(s.V, 3), N=c(s.N, 3), T=c(s.T, 3).astype(np.int64), uv=c(s.uv, 2), cid=c(s.cid, 0).astype(int), bone=c(s.bone, 0).astype(int), ao=c(s.ao, 0))


def grid(rows, cols, wrap=True):
    T = []
    for i in range(rows - 1):
        for j in range(cols if wrap else cols - 1):
            a, b = i * cols + j, i * cols + (j + 1) % cols
            T += [[a, b, b + cols], [a, b + cols, a + cols]]
    return np.array(T)


def tube(prof, n, sx=1.0, sy=1.0):
    """A tube along +z through (z, radius) rings, closed where the radius is 0."""
    prof = np.asarray(prof, float); a = np.arange(n) * 2 * np.pi / n + 0.3
    ring = np.c_[np.cos(a) * sx, np.sin(a) * sy, np.zeros(n)]
    d = np.gradient(prof, axis=0)
    V, N, u = [], [], []
    for (z, r), (dz, dr) in zip(prof, d):
        V.append(ring * r + [0, 0, z])
        nn = np.c_[np.cos(a) / sx, np.sin(a) / sy, np.zeros(n)] * dz; nn[:, 2] = -dr
        N.append(nn); u.append(np.c_[np.full(n, z), np.sin(a)])
    return np.concatenate(V), grid(len(prof), n), np.concatenate(N), np.concatenate(u)


def blob(c, r, n=8, m=5, e=1.0):
    """An ellipsoid; e < 1 squares it off."""
    th = np.linspace(-np.pi / 2, np.pi / 2, m + 1); a = np.arange(n) * 2 * np.pi / n
    f = lambda v: np.sign(v) * np.abs(v) ** e
    U = np.array([[f(np.cos(t)) * f(np.cos(q)), f(np.sin(t)), f(np.cos(t)) * f(np.sin(q))] for t in th for q in a])
    r = np.asarray(r, float)
    return np.asarray(c) + U * r, grid(m + 1, n), U / r


def rod(a, b, r0, r1, n=4):
    a, b = np.asarray(a, float), np.asarray(b, float); ax = b - a; L = np.linalg.norm(ax); ax = ax / L
    u = np.cross(ax, [0, 1, 0.01] if abs(ax[1]) < 0.9 else [1, 0, 0.01]); u /= np.linalg.norm(u); v = np.cross(ax, u)
    V, T, N, _ = tube([(0, r0), (L, r1)], n)
    M = np.array([u, v, ax])
    return a + V @ M, T, N @ M


def lathe(prof, n, c=(0, 0, 0)):
    """A surface of revolution about y through (radius, height) rings, listed from the outside in."""
    prof = np.asarray(prof, float); a = np.arange(n) * 2 * np.pi / n
    cs, sn = np.cos(a), np.sin(a)
    d = np.gradient(prof, axis=0)
    V, N, D = [], [], []
    for (r, y), (dr, dy) in zip(prof, d):
        V.append(np.c_[cs * r, np.full(n, y), sn * r] + c)
        N.append(np.c_[cs * dy, np.full(n, -dr), sn * dy]); D.append(np.c_[cs * r, sn * r])
    return np.concatenate(V), grid(len(prof), n), np.concatenate(N), np.concatenate(D)


def slab(c, w, h, d, r=0.0, k=2):
    """A box with rounded upright edges, open underneath."""
    c = np.asarray(c, float); pts, nr = [], []
    for q, (sx, sz) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for i in range(k if r else 1):
            a = (q + (i / (k - 1) if r else 0.5)) * np.pi / 2
            o = np.array([np.cos(a), 0, np.sin(a)])
            pts.append(np.array([sx * (w / 2 - r), 0, sz * (d / 2 - r)]) + o * r); nr.append(o)
    P, O = np.array(pts), np.array(nr); n = len(P)
    V = np.concatenate([P, P + [0, h, 0], P + [0, h, 0]]) + c
    N = np.concatenate([O, O, np.tile([0, 1.0, 0], (n, 1))])
    T = np.concatenate([grid(2, n), [[2 * n, 2 * n + i, 2 * n + i + 1] for i in range(1, n - 1)]])
    return V, T, N
