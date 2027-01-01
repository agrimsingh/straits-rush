"""Shared numpy helpers for the cast pipeline. All authoring is in game space (+Y up, facing -Z)."""
import os, sys
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'common'))
import chm  # noqa: E402

B = chm.B
BIND = chm.BIND


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def g(x, c, w):
    return np.exp(-((x - c) / w) ** 2)


def mix(a, b, t):
    return a + (b - a) * t


def norm(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def ell(p, c, r):
    q = (p - np.asarray(c, np.float32)) / np.asarray(r, np.float32)
    k0 = np.sqrt((q * q).sum(-1))
    k1 = np.sqrt(((q / np.asarray(r, np.float32)) ** 2).sum(-1))
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def cap(p, a, b, ra, rb=None):
    a = np.asarray(a, np.float32); b = np.asarray(b, np.float32)
    rb = ra if rb is None else rb
    ba = b - a; pa = p - a
    h = np.clip((pa @ ba) / (ba @ ba), 0, 1)
    d = pa - h[..., None] * ba
    return np.sqrt((d * d).sum(-1)) - (ra + (rb - ra) * h)


def chain(p, pts, k=0.0):
    """pts: [(x,y,z,r), ...]"""
    d = None
    for a, b in zip(pts[:-1], pts[1:]):
        e = cap(p, a[:3], b[:3], a[3], b[3])
        d = e if d is None else (smin(d, e, k) if k else np.minimum(d, e))
    return d


def spline(tab, x):
    """Catmull-Rom through rows keyed by column 0."""
    tab = np.asarray(tab, float)
    k = tab[:, 0]
    x = np.clip(np.asarray(x, float), k[0], k[-1])
    i = np.clip(np.searchsorted(k, x, 'right') - 1, 0, len(k) - 2)
    t = ((x - k[i]) / (k[i + 1] - k[i]))[..., None]
    P = np.concatenate([tab[:1, 1:], tab[:, 1:], tab[-1:, 1:]])
    p0, p1, p2, p3 = P[i], P[i + 1], P[i + 2], P[i + 3]
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)


def march(sdf, o, d, t0, t1, steps=48, refine=10):
    """Outermost surface along rays o + t*d, searching inward from t1."""
    o = np.broadcast_to(o, d.shape).astype(np.float32)
    d = d.astype(np.float32)
    t = np.full(d.shape[:-1], t1, np.float32)
    dt = (t1 - t0) / steps
    hit = np.zeros(t.shape, bool)
    for _ in range(steps):
        v = sdf(o + d * t[..., None])
        hit |= v < 0
        t = np.where(hit, t, t - np.clip(v * 0.8, dt * 0.5, dt * 4))
    lo = t.copy(); hi = t + dt * 1.0
    for _ in range(4):
        out = sdf(o + d * hi[..., None]) < 0
        hi = np.where(out, hi + dt * 2, hi)
    for _ in range(refine):
        m = (lo + hi) / 2
        inside = sdf(o + d * m[..., None]) < 0
        lo = np.where(inside, m, lo); hi = np.where(inside, hi, m)
    return o + d * ((lo + hi) / 2)[..., None]


def sdf_normal(sdf, p, e):
    n = np.zeros_like(p)
    for i in range(3):
        o = np.zeros(3, np.float32); o[i] = e
        n[..., i] = sdf(p + o) - sdf(p - o)
    return norm(n)


# ---- noise
_rng = np.random.default_rng(7)
_PERM = _rng.random((64, 64, 64)).astype(np.float32)


def noise3(p):
    p = np.asarray(p, np.float32) + 100.0
    i = np.floor(p).astype(np.int32); f = p - i
    f = f * f * (3 - 2 * f)
    x, y, z = i[..., 0] & 63, i[..., 1] & 63, i[..., 2] & 63
    x1, y1, z1 = (x + 1) & 63, (y + 1) & 63, (z + 1) & 63
    P = _PERM
    a = mix(mix(P[x, y, z], P[x1, y, z], f[..., 0]), mix(P[x, y1, z], P[x1, y1, z], f[..., 0]), f[..., 1])
    b = mix(mix(P[x, y, z1], P[x1, y, z1], f[..., 0]), mix(P[x, y1, z1], P[x1, y1, z1], f[..., 0]), f[..., 1])
    return mix(a, b, f[..., 2])


def fbm(p, octaves=4):
    s, a, tot = 0.0, 0.5, 0.0
    p = np.asarray(p, np.float32)
    for o in range(octaves):
        s = s + a * noise3(p + o * 17.3); tot += a; a *= 0.5; p = p * 2.03
    return s / tot


def hexc(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


def tohex(c):
    c = np.clip(np.round(np.asarray(c) * 255), 0, 255).astype(int)
    return '#%02x%02x%02x' % tuple(c)


def blur(a, r=1, n=1):
    a = np.asarray(a, np.float32)
    for _ in range(n):
        for ax in (0, 1):
            acc = np.zeros_like(a)
            for k in range(-r, r + 1):
                acc += np.roll(a, k, ax)
            a = acc / (2 * r + 1)
    return a


# ---- meshes
class Mesh:
    """Indexed triangle mesh. uv in 0..1 of its own chart, v down. weld groups vertices that share a normal."""

    def __init__(self, pos, uv, tris, mat=1, name='', chart=None):
        self.pos = np.asarray(pos, np.float64).reshape(-1, 3)
        self.uv = np.asarray(uv, np.float64).reshape(-1, 2)
        self.tris = np.asarray(tris, np.int64).reshape(-1, 3)
        self.mat = mat; self.name = name; self.chart = chart or name
        self.nrm = None
        self.W = None  # (n, 19) dense weights
        self.sway = np.zeros(len(self.pos))
        self.tint = 0
        self.aux = 0
        self.helper = None  # (bone ids, fraction of weight moved from the parent)
        self.weld = None

    def normals(self, weld=True):
        key = np.arange(len(self.pos))
        if weld:
            _, key = np.unique(np.round(self.pos, 5), axis=0, return_inverse=True)
            key = key.reshape(-1)
        a, b, c = (self.pos[self.tris[:, i]] for i in range(3))
        fn = np.cross(b - a, c - a)
        acc = np.zeros((key.max() + 1, 3))
        for i in range(3):
            np.add.at(acc, key[self.tris[:, i]], fn)
        self.nrm = norm(acc[key])
        return self.nrm

    def orient(self, outward):
        """Flip winding so faces point along `outward` (per-vertex vectors)."""
        a, b, c = (self.pos[self.tris[:, i]] for i in range(3))
        fn = np.cross(b - a, c - a)
        if (fn * outward[self.tris[:, 0]]).sum() < 0:
            self.tris = self.tris[:, ::-1].copy()
        return self


def grid_tris(R, C, closed=False, off=0):
    """Triangles for an (R, C) vertex grid."""
    cc = C if closed else C - 1
    i, j = np.meshgrid(np.arange(R - 1), np.arange(cc), indexing='ij')
    a = i * C + j; b = i * C + (j + 1) % C; c = a + C; d = b + C
    return np.stack([a, c, b, b, c, d], -1).reshape(-1, 3) + off


def grid_mesh(P, UV=None, mat=1, name='', chart=None, center=None):
    """P: (R, C, 3) open grid (duplicate the seam column for closed tubes)."""
    R, C, _ = P.shape
    if UV is None:
        v, u = np.meshgrid(np.linspace(0, 1, R), np.linspace(0, 1, C), indexing='ij')
        UV = np.stack([u, v], -1)
    m = Mesh(P, UV, grid_tris(R, C), mat, name, chart)
    if center is not None:
        m.orient(m.pos - np.asarray(center).reshape(-1, 3))
    return m


def resample(P, R, C):
    """Bilinear resample of an (r, c, k) grid."""
    r, c, _ = P.shape
    y = np.linspace(0, r - 1, R); x = np.linspace(0, c - 1, C)
    y0 = np.minimum(y.astype(int), r - 2); x0 = np.minimum(x.astype(int), c - 2)
    fy = (y - y0)[:, None, None]; fx = (x - x0)[None, :, None]
    A = P[y0][:, x0]; Bq = P[y0][:, x0 + 1]; Cq = P[y0 + 1][:, x0]; D = P[y0 + 1][:, x0 + 1]
    return (A * (1 - fx) + Bq * fx) * (1 - fy) + (Cq * (1 - fx) + D * fx) * fy


def sample(P, v, u):
    """Bilinear lookup at arbitrary (v, u) in 0..1."""
    r, c, _ = P.shape
    y = np.clip(v, 0, 1) * (r - 1); x = np.clip(u, 0, 1) * (c - 1)
    y0 = np.minimum(y.astype(int), r - 2); x0 = np.minimum(x.astype(int), c - 2)
    fy = (y - y0)[..., None]; fx = (x - x0)[..., None]
    return (P[y0, x0] * (1 - fx) + P[y0, x0 + 1] * fx) * (1 - fy) + (P[y0 + 1, x0] * (1 - fx) + P[y0 + 1, x0 + 1] * fx) * fy


def grid_normals(P, closed=False):
    if closed:
        Q = P[:, :-1]
        du = np.roll(Q, -1, 1) - np.roll(Q, 1, 1)
        dv = np.gradient(Q, axis=0)
        n = norm(np.cross(dv, du))
        return np.concatenate([n, n[:, :1]], 1)
    du = np.gradient(P, axis=1); dv = np.gradient(P, axis=0)
    return norm(np.cross(dv, du))


def smooth_grid(P, n=1, closed=False, keep_ends=True, w=0.5):
    Q = (P[:, :-1] if closed else P).copy()
    for _ in range(n):
        if closed:
            l, r = np.roll(Q, 1, 1), np.roll(Q, -1, 1)
        else:
            l = np.concatenate([Q[:, :1], Q[:, :-1]], 1); r = np.concatenate([Q[:, 1:], Q[:, -1:]], 1)
        u = np.concatenate([Q[:1], Q[:-1]]); d = np.concatenate([Q[1:], Q[-1:]])
        S = Q * (1 - w) + (l + r + u + d) * (w / 4)
        if keep_ends:
            S[0] = Q[0]; S[-1] = Q[-1]
        Q = S
    return np.concatenate([Q, Q[:, :1]], 1) if closed else Q


def raster(uv, tris, attr, W, H):
    """Rasterize per-vertex attributes into an (H, W, k) image. Returns image and coverage mask."""
    K = attr.shape[1]
    out = np.zeros((H, W, K), np.float32); mask = np.zeros((H, W), bool)
    P = np.asarray(uv, float) * [W, H] - 0.5
    A = np.asarray(attr, np.float32)
    for t in tris:
        (x0, y0), (x1, y1), (x2, y2) = P[t]
        xa = max(int(np.floor(min(x0, x1, x2))), 0); xb = min(int(np.ceil(max(x0, x1, x2))), W - 1)
        ya = max(int(np.floor(min(y0, y1, y2))), 0); yb = min(int(np.ceil(max(y0, y1, y2))), H - 1)
        if xb < xa or yb < ya:
            continue
        den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(den) < 1e-9:
            continue
        X, Y = np.meshgrid(np.arange(xa, xb + 1), np.arange(ya, yb + 1))
        a = ((y1 - y2) * (X - x2) + (x2 - x1) * (Y - y2)) / den
        b = ((y2 - y0) * (X - x2) + (x0 - x2) * (Y - y2)) / den
        c = 1 - a - b
        e = -0.02
        ins = (a >= e) & (b >= e) & (c >= e)
        if not ins.any():
            continue
        a, b, c = a[ins, None], b[ins, None], c[ins, None]
        yy, xx = Y[ins], X[ins]
        out[yy, xx] = a * A[t[0]] + b * A[t[1]] + c * A[t[2]]
        mask[yy, xx] = True
    return out, mask


def dilate(img, mask, n=8):
    img = img.copy(); m = mask.copy()
    if img.ndim == 2:
        return dilate(img[..., None], mask, n)[..., 0]
    for _ in range(n):
        acc = np.zeros_like(img); cnt = np.zeros(m.shape, np.float32)
        for ax, k in ((0, 1), (0, -1), (1, 1), (1, -1)):
            mm = np.roll(m, k, ax)
            acc += np.roll(img, k, ax) * mm[..., None]; cnt += mm
        new = (~m) & (cnt > 0)
        img[new] = acc[new] / cnt[new, None]; m |= new
    if not m.all() and m.any():
        img[~m] = img[m].mean(0)
    return img
