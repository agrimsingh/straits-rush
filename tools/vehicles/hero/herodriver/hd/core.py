"""Maths, signed-distance shapes and mesh helpers. All coordinates are kart space:
+X driver's right, +Y up, -Z forward."""
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes


def V(*a):
    return np.array(a, dtype=np.float64)


def norm(v):
    v = np.asarray(v, dtype=np.float64)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def length(v):
    return np.sqrt((v * v).sum(-1))


def sat(x):
    return np.clip(x, 0.0, 1.0)


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def mix(a, b, k):
    return a + (b - a) * k


def gauss(x, w):
    return np.exp(-(x / w) ** 2)


def wrap(a):
    return (a + np.pi) % (2 * np.pi) - np.pi


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def curve(keys):
    """Monotone cubic through [[t, v0, v1, ...]]."""
    k = np.asarray(keys, dtype=np.float64)
    f = PchipInterpolator(k[:, 0], k[:, 1:], axis=0)
    lo, hi = k[0, 0], k[-1, 0]
    return lambda t: f(np.clip(t, lo, hi))


def rot(axis, ang):
    a = norm(axis)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(ang) * K + (1 - np.cos(ang)) * K @ K


def frame(t, ref):
    """Orthonormal (n, b) around tangent t, n toward ref."""
    t = norm(t)
    n = np.asarray(ref, float) - t * (np.asarray(ref, float) * t).sum(-1, keepdims=True)
    n = norm(n)
    return n, np.cross(t, n)


# ---------- noise ----------
_rng = np.random.default_rng(7)
_LAT = _rng.random((64, 64, 64)).astype(np.float32)


def noise(p, seed=0.0):
    """Smooth 3D value noise in 0..1 for points (N, 3)."""
    q = (np.asarray(p, np.float32) + np.float32(seed * 13.37)).T
    return ndimage.map_coordinates(_LAT, q, order=1, mode='grid-wrap', prefilter=False).astype(np.float64)


def fbm(p, seed=0.0, oct=3):
    s, a, tot = 0.0, 1.0, 0.0
    for i in range(oct):
        s = s + a * noise(p * (2.03 ** i) + i * 7.1, seed + i)
        tot += a
        a *= 0.5
    return s / tot


# ---------- distance shapes ----------
def sd_ellipsoid(p, c, r, R=None):
    q = p - c
    if R is not None:
        q = q @ R
    r = np.asarray(r, float)
    k0 = length(q / r)
    k1 = length(q / (r * r))
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


def sd_capsule(p, a, b, ra, rb=None):
    rb = ra if rb is None else rb
    a, b = np.asarray(a, float), np.asarray(b, float)
    ba = b - a
    pa = p - a
    h = sat((pa @ ba) / (ba @ ba))
    return length(pa - h[:, None] * ba) - mix(ra, rb, h)


def sd_box(p, c, h, r=0.0, R=None):
    q = p - c
    if R is not None:
        q = q @ R
    d = np.abs(q) - (np.asarray(h) - r)
    return length(np.maximum(d, 0)) + np.minimum(d.max(-1), 0) - r


class Path:
    """Polyline spine with parallel-transported frames."""

    def __init__(self, pts, ref, n=200, smooth=True):
        pts = np.asarray(pts, float)
        if smooth and len(pts) > 2:
            pts = catmull(pts, n)
        seg = length(np.diff(pts, axis=0))
        s = np.concatenate([[0], np.cumsum(seg)])
        self.len = s[-1]
        self.s = np.linspace(0, self.len, n)
        self.c = np.stack([np.interp(self.s, s, pts[:, i]) for i in range(3)], 1)
        t = norm(np.gradient(self.c, axis=0))
        self.t = t
        nn = np.zeros_like(t)
        cur, _ = frame(t[0], ref)
        for i in range(n):
            cur = norm(cur - t[i] * (cur @ t[i]))
            nn[i] = cur
        self.n = nn
        self.b = np.cross(t, nn)

    def at(self, s):
        f = np.clip(np.asarray(s) / self.len, 0, 1) * (len(self.s) - 1)
        i = np.minimum(f.astype(int), len(self.s) - 2)
        k = (f - i)[..., None]
        g = lambda A: A[i] * (1 - k) + A[i + 1] * k
        return g(self.c), norm(g(self.t)), norm(g(self.n)), norm(g(self.b))

    def find(self, p):
        return self.s[np.argmin(length(self.c - p))]

    def project(self, p):
        """Arc length, angle (0 along n) and radial distance of each point."""
        if not hasattr(self, '_kd'):
            self._kd = cKDTree(self.c)
        _, i = self._kd.query(p)
        along = ((p - self.c[i]) * self.t[i]).sum(1)
        s = self.s[i] + along
        c, t, n, b = self.at(s)
        d = p - c
        x = (d * n).sum(1)
        y = (d * b).sum(1)
        return s, np.arctan2(y, x), np.hypot(x, y)


def catmull(pts, n=200):
    P = np.asarray(pts, float)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    per = max(4, n // (len(P) - 3))
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        t0 = 0
        t1 = t0 + max(np.linalg.norm(p1 - p0), 1e-6) ** 0.5
        t2 = t1 + max(np.linalg.norm(p2 - p1), 1e-6) ** 0.5
        t3 = t2 + max(np.linalg.norm(p3 - p2), 1e-6) ** 0.5
        t = np.linspace(t1, t2, per, endpoint=False)[:, None]
        a1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
        a2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
        a3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
        b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2
        b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
        out.append((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2)
    out.append(P[-2][None])
    return np.vstack(out)


# ---------- meshes ----------
def vertex_normals(v, f):
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, f[:, k], fn)
    return norm(n)


def grid_faces(nu, nv, flip=False):
    """Triangles over a (nv+1, nu+1) grid."""
    j, i = np.meshgrid(np.arange(nv), np.arange(nu), indexing='ij')
    a = (j * (nu + 1) + i).ravel()
    b, c, d = a + 1, a + nu + 2, a + nu + 1
    f = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    return f[:, ::-1] if flip else f


def isosurface(fn, lo, hi, h):
    """Marching cubes over fn(points)->distance, evaluated coarsely first."""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    n = np.ceil((hi - lo) / h).astype(int) + 1
    C = 4
    nc = (n - 1) // C + 2
    ax = [lo[i] + np.arange(nc[i]) * h * C for i in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
    coarse = fn(G).reshape(nc)
    n = (nc - 1) * C + 1
    # exact trilinear upsample
    idx = [np.arange(n[i]) / C for i in range(3)]
    field = ndimage.map_coordinates(coarse, np.meshgrid(*idx, indexing='ij'), order=1)
    band = np.abs(field) < h * C * 1.6
    ii = np.argwhere(band)
    P = lo + ii * h
    out = np.empty(len(P))
    for s in range(0, len(P), 400000):
        out[s:s + 400000] = fn(P[s:s + 400000])
    field[band] = out
    field[0], field[-1] = 1, 1
    field[:, 0], field[:, -1] = 1, 1
    field[:, :, 0], field[:, :, -1] = 1, 1
    v, f, _, _ = marching_cubes(field.astype(np.float32), 0.0, spacing=(h, h, h))
    v = v.astype(np.float64) + lo
    f = f.astype(np.int64)
    # orient outward
    k = np.random.default_rng(0).choice(len(f), min(500, len(f)), replace=False)
    c = v[f[k]].mean(1)
    fnn = norm(np.cross(v[f[k, 1]] - v[f[k, 0]], v[f[k, 2]] - v[f[k, 0]]))
    if (fn(c + fnn * h) - fn(c - fnn * h)).mean() < 0:
        f = f[:, ::-1].copy()
    return v, f


def gradient(fn, p, e=0.0015):
    g = np.zeros_like(p)
    for i in range(3):
        o = np.zeros(3)
        o[i] = e
        g[:, i] = fn(p + o) - fn(p - o)
    return norm(g)


def project(fn, p, off=0.0, it=4):
    p = p.copy()
    for _ in range(it):
        d = fn(p) - off
        g = gradient(fn, p)
        p -= g * np.clip(d, -0.03, 0.03)[:, None]
    return p


def smooth_attr(a, f, it=5):
    """Average a per-vertex attribute over mesh neighbours."""
    from_i = np.concatenate([f[:, 0], f[:, 1], f[:, 2], f[:, 1], f[:, 2], f[:, 0]])
    to_i = np.concatenate([f[:, 1], f[:, 2], f[:, 0], f[:, 0], f[:, 1], f[:, 2]])
    A = coo_matrix((np.ones(len(from_i)), (from_i, to_i)), shape=(len(a), len(a))).tocsr()
    A.data[:] = 1
    deg = np.asarray(A.sum(1))
    for _ in range(it):
        a = 0.5 * a + 0.5 * (A @ a) / np.maximum(deg, 1)
    return a
