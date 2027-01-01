"""Shared helpers: vectors, meshes, the C rasterizer and sky visibility."""
import ctypes, math, os, subprocess, tempfile
import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
UP = np.array([0.0, 1, 0])
LW = np.array([0.2126, 0.7152, 0.0722], np.float32)
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - 0.055)

_lib = None


def lib():
    global _lib
    if _lib is None:
        src = os.path.join(HERE, 'raster.c')
        so = os.path.join(tempfile.gettempdir(), f'bough-raster-{int(os.path.getmtime(src))}.so')
        if not os.path.exists(so):
            tmp = f'{so}.{os.getpid()}'
            subprocess.check_call(['cc', '-O3', '-shared', '-fPIC', '-o', tmp, src, '-lm'])
            os.replace(tmp, so)
        _lib = ctypes.CDLL(so)
    return _lib


f32 = lambda a: np.ascontiguousarray(a, np.float32)
ptr = lambda a: None if a is None else a.ctypes.data_as(ctypes.c_void_p)


def raster(V, w, h, tex=None, Z=None, out=None):
    """V: (n, 3, 3+na). Returns depth and attributes."""
    V = f32(V); na = V.shape[2] - 3
    if Z is None: Z = np.full((h, w), 1e9, np.float32)
    if out is None: out = np.zeros((h, w, na + (4 if tex is not None else 0)), np.float32)
    tw = th = 0
    if tex is not None: tex = f32(tex); th, tw = tex.shape[:2]
    lib().raster(len(V), na, ptr(V), w, h, ptr(Z), ptr(out), ptr(tex), tw, th)
    return Z, out


def unit(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)


def frame(d):
    """Two unit vectors perpendicular to d; the first is horizontal."""
    d = unit(d)
    a = np.cross(d, UP)
    if np.linalg.norm(a) < 1e-3: a = np.array([1.0, 0, 0])
    a = unit(a)
    return a, np.cross(a, d)


def sphere_dirs(n=32, low=-0.3):
    i = np.arange(n) + 0.5
    y = 1 - (1 - low) * i / n
    r = np.sqrt(1 - y * y); t = i * 2.39996
    return np.stack([r * np.cos(t), y, r * np.sin(t)], 1)


class Density:
    """Leaf area per cubic metre on a grid."""
    def __init__(s, P, area, cell, blur=0.7):
        s.cell = cell; s.lo = P.min(0) - cell * 3
        dims = np.ceil((P.max(0) - s.lo) / cell).astype(int) + 4
        g = np.zeros(dims, np.float32)
        np.add.at(g, tuple(((P - s.lo) / cell).astype(int).T), area / cell ** 3)
        s.g = f32(ndi.gaussian_filter(g, blur) if blur else g)

    def vis(s, P, k=0.5, dirs=None, reach=20.0):
        D = f32(sphere_dirs() if dirs is None else dirs)
        W = f32(0.35 + np.maximum(D[:, 1], 0))
        P = f32(P); n = len(P)
        v = np.zeros(n, np.float32); b = np.zeros((n, 3), np.float32)
        lo = f32(s.lo)
        lib().visibility(n, ptr(P), ptr(s.g), *s.g.shape, ctypes.c_float(s.cell), ptr(lo), len(D), ptr(D), ptr(W),
                         int(reach / s.cell), ctypes.c_float(k * s.cell), ptr(v), ptr(b))
        return v, b


class Mesh:
    def __init__(s):
        s.P, s.N, s.U, s.C, s.W, s.I, s.n = [], [], [], [], [], [], 0

    def add(s, P, N, U, C, W, I):
        s.P.append(P); s.N.append(N); s.U.append(U); s.C.append(C); s.W.append(W); s.I.append(np.asarray(I) + s.n); s.n += len(P)

    def done(s):
        return [np.concatenate(x).astype(float) if i < 5 else np.concatenate(x).astype(np.int64) for i, x in enumerate((s.P, s.N, s.U, s.C, s.W, s.I))]


def tube(m, pts, rad, sides, v, H, flare=0.0, knot=0.0, tile=1.3, sway=0.3):
    pts = np.asarray(pts); k = len(pts)
    T = unit(np.gradient(pts, axis=0))
    a = unit(np.cross(T[0], [0.3, 0.1, 0.9]))
    ang = np.linspace(0, 2 * math.pi, sides + 1)
    P, N, U = [], [], []
    ph = v; lobes = v * 6.28
    rep = max(1, round(2 * math.pi * rad[0] / tile))
    for i in range(k):
        a = unit(a - T[i] * (a @ T[i])); b = np.cross(T[i], a)
        d = np.cos(ang)[:, None] * a + np.sin(ang)[:, None] * b
        r = rad[i] * np.ones(sides + 1)
        y = pts[i][1]
        if flare:
            r = r * (1 + math.exp(-max(y, 0) / 0.7) * flare * (0.35 + 0.65 * np.sin(ang * 2.5 + lobes) ** 2))
        if knot:
            r = r * (1 + knot * np.sin(ang * 3 + lobes + y * 1.7) * np.sin(y * 2.3 + lobes * 2))
        if i: v += np.linalg.norm(pts[i] - pts[i - 1]) / tile
        P.append(pts[i] + d * r[:, None]); N.append(d)
        U.append(np.stack([ang / (2 * math.pi) * rep, np.full(sides + 1, v)], 1))
    q = (np.arange(k - 1)[:, None] * (sides + 1) + np.arange(sides)[None]).ravel()
    I = np.stack([q, q + 1, q + sides + 1, q + 1, q + sides + 2, q + sides + 1], 1).ravel()
    P = np.concatenate(P)
    W = np.zeros((len(P), 4)); W[:, 0] = np.clip(P[:, 1] / H, 0, 1) * 0.8; W[:, 1] = ph
    W[:, 3] = np.clip(np.hypot(P[:, 0], P[:, 2]) / H, 0, sway)
    m.add(P, np.concatenate(N), np.concatenate(U), np.ones((len(P), 4)), W, I)


def curve(a, b, bend, n, R, wob=0.06):
    L = np.linalg.norm(b - a)
    c1 = a + (b - a) * 0.33 + bend * L + R.normal(0, wob, 3) * L
    c2 = a + (b - a) * 0.7 + bend * L * 0.6 + R.normal(0, wob, 3) * L
    t = np.linspace(0, 1, n)[:, None]
    return (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t ** 2 * c2 + t ** 3 * b


def along(pts, t):
    """Point and direction at share t of a polyline."""
    f = np.clip(t, 0, 1) * (len(pts) - 1); i = min(int(f), len(pts) - 2)
    return pts[i] + (pts[i + 1] - pts[i]) * (f - i), unit(pts[i + 1] - pts[i])


def fill(c, mask):
    idx = ndi.distance_transform_edt(~mask, return_distances=False, return_indices=True)
    return c[idx[0], idx[1]]
