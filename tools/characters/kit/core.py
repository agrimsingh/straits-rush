"""Shared machinery: grid patches, fitting, baking, atlas packing, skin weights and a preview rasteriser.

Every surface in the kit is a parametric grid. The high-resolution grid is both the sculpt and the
texture (one texel per grid point); each LOD samples the same grid, so topology is shared by all
body types and all levels share one atlas.
"""
import math, os, sys
import numpy as np
from numba import njit, prange
from scipy import ndimage as ndi
from scipy.interpolate import PchipInterpolator
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'common'))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'vehicles', 'creatures'))
import chm  # noqa: E402
from ck import kernel as K  # noqa: E402
from ck.sculpt import Sculpt, Frame, rot, spline, norm  # noqa: E402
from ck.tex import fbm, cells, ambient_occlusion, sstep as ss  # noqa: E402

B = chm.B
MAT, TINT = chm.MAT, chm.TINT
LODS = ('hero', 'near', 'mid')


def g(x, c, w):
    return np.exp(-((x - c) / w) ** 2)


def g2(x, y, cx, cy, wx, wy):
    return np.exp(-(((x - cx) / wx) ** 2 + ((y - cy) / wy) ** 2))


def mix(a, b, t):
    return a + (b - a) * t


def table(rows, x):
    """Smooth interpolation of a profile table keyed on column 0."""
    T = np.asarray(rows, float)
    return PchipInterpolator(T[:, 0], T[:, 1:], axis=0)(np.clip(x, T[0, 0], T[-1, 0]))


def srgb(h):
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return to_lin(c)


def to_lin(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def noise(P, size, oct=3, seed=0):
    """Signed fractal noise, roughly -1..1."""
    sh = P.shape[:-1]
    return (fbm(P.reshape(-1, 3), size, oct, seed).reshape(sh) - 0.5) * 3.0


def warp(n, density, lo=0.0, hi=1.0):
    """n samples in [lo, hi] spaced inversely to density(x)."""
    x = np.linspace(lo, hi, 2000)
    c = np.concatenate([[0], np.cumsum(density(0.5 * (x[1:] + x[:-1])))])
    return np.interp(np.linspace(0, c[-1], n), c, x)


# ---------------------------------------------------------------- SDF fitting

@njit(cache=True, fastmath=True, parallel=True)
def _cast_out(O, N, A, D, tmax):
    """Distance from an inside point to where the ray leaves the solid."""
    out = np.zeros(A.shape[0])
    nc = 48
    for c in prange(nc):
        st = np.empty(10)
        for i in range(c * A.shape[0] // nc, (c + 1) * A.shape[0] // nc):
            t = 0.0
            prev = 0.0
            for _ in range(200):
                d = K.prog_eval(O, N, O.shape[0], A[i, 0] + D[i, 0] * t, A[i, 1] + D[i, 1] * t, A[i, 2] + D[i, 2] * t, 0.05, st)
                if d > 0:
                    break
                prev = t
                t += max(-d * 0.9, 0.0004)
                if t > tmax:
                    break
            lo, hi = prev, min(t, tmax)
            for _ in range(14):
                m = 0.5 * (lo + hi)
                d = K.prog_eval(O, N, O.shape[0], A[i, 0] + D[i, 0] * m, A[i, 1] + D[i, 1] * m, A[i, 2] + D[i, 2] * m, 0.05, st)
                if d > 0:
                    hi = m
                else:
                    lo = m
            out[i] = 0.5 * (lo + hi)
    return out


def cast_out(sc, A, D, tmax=0.5):
    O, N = sc.compile()
    sh = np.broadcast_shapes(A.shape, D.shape)
    A = np.ascontiguousarray(np.broadcast_to(A, sh).reshape(-1, 3), float)
    D = np.ascontiguousarray(np.broadcast_to(norm(D), sh).reshape(-1, 3), float)
    return _cast_out(O, N, A, D, tmax).reshape(sh[:-1])


def sdf_volume(sc, lo, hi, st):
    lo = np.asarray(lo, float)
    n = np.ceil((np.asarray(hi) - lo) / st).astype(int) + 1
    ax = [lo[i] + st * np.arange(n[i]) for i in range(3)]
    O, N = sc.compile()
    return K.eval_grid(O, N, len(O), ax[0], ax[1], ax[2], 0.1, 6).astype(np.float32), lo, st


def points_volume(P, st=0.01, pad=0.15):
    """Approximate distance volume from dense surface samples, for occlusion between patches."""
    P = P.reshape(-1, 3)
    lo = P.min(0) - pad
    n = np.ceil((P.max(0) + pad - lo) / st).astype(int) + 1
    occ = np.zeros(n, bool)
    i = ((P - lo) / st).astype(int)
    occ[i[:, 0], i[:, 1], i[:, 2]] = True
    return (ndi.distance_transform_edt(~occ) * st).astype(np.float32), lo, st


def ao_from(P, N, vol, maxd=0.12, step=4, rays=24):
    V, lo, st = vol
    H, W = P.shape[:2]
    ri = np.unique(np.r_[np.arange(0, H, step), H - 1]); ci = np.unique(np.r_[np.arange(0, W, step), W - 1])
    p = P[ri][:, ci].reshape(-1, 3); n = N[ri][:, ci].reshape(-1, 3)
    a = ambient_occlusion(p, n, V, lo, st, maxd, rays).reshape(len(ri), len(ci))
    return resample(a, np.interp(np.arange(H), ri, np.arange(len(ri))), np.interp(np.arange(W), ci, np.arange(len(ci))))


def resample(A, r, c):
    """Bilinear lookup of grid A at fractional rows r and columns c."""
    r = np.clip(np.asarray(r, float), 0, A.shape[0] - 1); c = np.clip(np.asarray(c, float), 0, A.shape[1] - 1)
    r0 = np.minimum(r.astype(int), A.shape[0] - 2); c0 = np.minimum(c.astype(int), A.shape[1] - 2)
    fr = (r - r0).reshape((-1, 1) + (1,) * (A.ndim - 2)); fc = (c - c0).reshape((1, -1) + (1,) * (A.ndim - 2))
    top = A[r0][:, c0] * (1 - fc) + A[r0][:, c0 + 1] * fc
    bot = A[r0 + 1][:, c0] * (1 - fc) + A[r0 + 1][:, c0 + 1] * fc
    return top * (1 - fr) + bot * fr


def blur(A, s, closed=False):
    sig = (s, s) if np.isscalar(s) else s
    if A.ndim == 3:
        sig = (*sig, 0)
    if closed:
        return np.concatenate([(o := ndi.gaussian_filter(A[:, :-1], sig, mode=('nearest', 'wrap') + (('nearest',) if A.ndim == 3 else ()))), o[:, :1]], 1)
    return ndi.gaussian_filter(A, sig, mode='nearest')


def grid_normals(P, closed=False, flip=False):
    dv = np.gradient(P, axis=0)
    if closed:
        Q = P[:, :-1]
        du = np.roll(Q, -1, 1) - np.roll(Q, 1, 1)
        du = np.concatenate([du, du[:, :1]], 1)
    else:
        du = np.gradient(P, axis=1)
    n = np.cross(dv, du)
    return norm(-n if flip else n)


# ---------------------------------------------------------------- skinning

def top4(W):
    """(n, 19) dense weights -> joints, weights."""
    j = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, j, 1)
    w = np.where(w < 0.01, 0, w)
    w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    return j, w


def rigid(bone):
    def f(P):
        W = np.zeros((len(P), 19)); W[:, B[bone] if isinstance(bone, str) else bone] = 1
        return W
    return f


def trunk_w(P):
    y = P[:, 1]
    W = np.zeros((len(P), 19))
    a = ss(0.96, 1.11, y); b = ss(1.11, 1.27, y); c = ss(1.43, 1.50, y); d = ss(1.49, 1.56, y)
    W[:, 0] = 1 - a; W[:, 1] = a * (1 - b); W[:, 2] = b * (1 - c); W[:, 3] = c * (1 - d); W[:, 4] = c * d
    return W


def blend(W, bone, t):
    W = W * (1 - t)[:, None]
    W[:, bone] += t
    return W


def torso_w(P):
    """Trunk weights; the shoulder cap partly follows the arm and the hips partly follow the legs."""
    W = trunk_w(P)
    x, y = P[:, 0], P[:, 1]
    ax = np.abs(x)
    sh = 0.45 * ss(0.10, 0.19, ax) * ss(1.27, 1.36, y)
    for s, b in ((-1, 5), (1, 8)):
        W = blend(W, b, sh * (x * s > 0))
    hp = 0.5 * ss(0.95, 0.80, y) * ss(0.0, 0.08, ax)
    for s, b in ((-1, 11), (1, 15)):
        W = blend(W, b, hp * (x * s > 0))
    return W


def arm_w(P):
    x, y = P[:, 0], P[:, 1]
    a = 1.385 - y
    W = np.zeros((len(P), 19))
    sh = 0.25 + 0.75 * ss(-0.03, 0.11, a)
    el = ss(0.235, 0.335, a); wr = ss(0.50, 0.56, a)
    for s, b in ((-1, 5), (1, 8)):
        m = (x * s > 0).astype(float)
        W[:, b] += m * sh * (1 - el); W[:, b + 1] += m * el * (1 - wr); W[:, b + 2] += m * wr
    W[:, 2] = 1 - sh
    return W


def leg_w(P):
    x, y = P[:, 0], P[:, 1]
    W = np.zeros((len(P), 19))
    # The groin line runs diagonally: outer hip follows the thigh higher up than the crotch.
    hp = ss(0.97, 0.80, y + 0.25 * (0.09 - np.abs(x)) - 0.3 * np.clip(-P[:, 2], 0, 0.1) * 0.5)
    kn = ss(0.56, 0.42, y); an = 0.5 * ss(0.13, 0.06, y)
    for s, b in ((-1, 11), (1, 15)):
        m = (x * s > 0).astype(float)
        W[:, b] += m * hp * (1 - kn); W[:, b + 1] += m * kn * (1 - an); W[:, b + 2] += m * an
    W[:, 0] = 1 - hp
    return W


def foot_w(P):
    W = np.zeros((len(P), 19))
    t = ss(0.10, 0.16, -P[:, 2])
    for s, b in ((-1, 13), (1, 17)):
        m = (P[:, 0] * s > 0).astype(float)
        W[:, b] += m * (1 - t); W[:, b + 1] += m * t
    return W


def drape_w(P, follow=0.8):
    """Skirts and long hems: shared between both legs so the cloth spans the gap. Lower down the two sides
    blend more widely and follow less, which keeps a running stride from stretching the cloth into a flare."""
    x, y = P[:, 0], P[:, 1]
    W = trunk_w(P)
    low = ss(0.8, 0.3, y)
    span = 0.11 + 0.06 * low
    side = ss(-span, span, x)
    front = ss(0.06, -0.08, P[:, 2])
    t = ss(0.98, 0.78, y) * follow * (0.92 + 0.08 * front)
    k = ss(0.58, 0.40, y) * 0.9
    W *= (1 - t)[:, None]
    W[:, 11] += t * (1 - side) * (1 - k); W[:, 12] += t * (1 - side) * k
    W[:, 15] += t * side * (1 - k); W[:, 16] += t * side * k
    return W


def head_w(P):
    """Head with its neck: below the jaw the neck blends into the trunk field."""
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    front = ss(0.03, -0.05, z)
    h = ss(1.49 - 0.05 * front, 1.56 - 0.075 * front, y)
    W = trunk_w(P)
    W[:, 3] += W[:, 4]; W[:, 4] = 0
    return blend(W, 4, h)


# ---------------------------------------------------------------- patches

class Patch:
    """High-resolution grid surface. Row 0 is the top of its texture tile."""

    def __init__(self, P, closed=False, inside=None, flip=None, mat='cloth', tint='none', w=None,
                 res=(32, 32), col=None, rough=0.8, sway=0.0, keep=None):
        self.P = np.asarray(P, float)
        self.closed = closed
        H, Wd = self.P.shape[:2]
        if flip is None:
            n = grid_normals(self.P, closed)
            c = self.P.reshape(-1, 3).mean(0) if inside is None else np.asarray(inside, float)
            flip = ((self.P - c) * n).sum() < 0
        self.flip = bool(flip)
        self.N = grid_normals(self.P, closed, self.flip)
        self.mat, self.tint, self.w = mat, tint, w or trunk_w
        self.res = res  # (rows, cols) at hero
        self.col = np.ones((H, Wd, 3)) * (0.5 if col is None else np.asarray(col))
        self.rough = np.full((H, Wd), rough, float)
        self.metal = np.zeros((H, Wd))
        self.ao = np.ones((H, Wd))
        self.alpha = np.ones((H, Wd))
        self.bump = np.zeros((H, Wd))
        self.sway = sway
        self.keep = keep          # optional (H, W) mask of faces to keep
        self.uvrect = None        # fixed uv rect for pre-textured patches
        self.lod = (1.0, 0.47, 0.19)
        self.maxlod = 2
        self.minlod = 0
        self.soft = 0.0           # blur of the low mesh, in texels
        self.tile = None
        self.share = None         # reuse another patch's tile
        self.rows = None

    def refresh(self):
        self.N = grid_normals(self.P, self.closed, self.flip)
        return self

    def displace(self, d):
        self.P = self.P + self.N * d[..., None]
        return self.refresh()

    def paint(self, c, m):
        m = np.clip(m, 0, 1)[..., None]
        self.col = self.col * (1 - m) + np.asarray(c) * m

    def detail_normals(self):
        if not np.any(self.bump):
            return self.N
        Q = getattr(self, 'Pb', self.P)
        a = grid_normals(Q, self.closed, self.flip)
        b = grid_normals(Q + self.N * self.bump[..., None], self.closed, self.flip)
        return norm(self.N + b - a)

    def mirrored(self):
        q = Patch.__new__(Patch)
        q.__dict__.update(self.__dict__)
        q.P = self.P * [-1, 1, 1]; q.N = self.N * [-1, 1, 1]; q.flip = not self.flip
        q.share = self.share or self
        if getattr(self, 'base', None) is not None:
            q.base = self.base * [-1, 1, 1]
        q.mirror = True
        return q


def both(p):
    return [p, p.mirrored()]


def sample_idx(n, k, must=()):
    k = max(2, min(n, int(round(k)) + 1))
    idx = np.unique(np.round(np.linspace(0, n - 1, k)).astype(int))
    if len(must):
        must = np.asarray(must, int)
        gap = (n - 1) / (k - 1) * 0.5
        idx = np.array([i for i in idx if i in (0, n - 1) or np.abs(must - i).min() > gap])
        idx = np.unique(np.r_[idx, must])
    return idx


def low_grid(p, lod):
    if getattr(p, 'idx', None):
        return p.idx[lod]
    H, W = p.P.shape[:2]
    f = p.lod[lod]
    ri = sample_idx(H, p.res[0] * f, p.rows or ())
    ci = sample_idx(W, max(3 if p.closed else 1, p.res[1] * f))
    return ri, ci


def base_surface(p):
    """Smoothed positions the low meshes sit on."""
    if getattr(p, 'base', None) is not None:
        return p.base
    if p.soft <= 0:
        return p.P
    return blur(p.P, p.soft, p.closed)


def frames(P, N, closed):
    """Tangent (+u) and bitangent (up the image, i.e. -row)."""
    du = np.gradient(P, axis=1)
    dv = -np.gradient(P, axis=0)
    T = norm(du - N * (du * N).sum(-1, keepdims=True))
    Bt = np.cross(N, T)
    s = np.sign((Bt * dv).sum()) or 1.0
    return T, Bt * s


def bake(p):
    """Tangent-space normal tile relative to the hero mesh's interpolated normals."""
    H, W = p.P.shape[:2]
    base = base_surface(p)
    ri, ci = low_grid(p, 0)
    L = base[ri][:, ci]
    LN = grid_normals(L, p.closed, p.flip) if p.soft > 0 or getattr(p, 'base', None) is not None else p.N[ri][:, ci]
    r = np.interp(np.arange(H), ri, np.arange(len(ri))); c = np.interp(np.arange(W), ci, np.arange(len(ci)))
    Nb = norm(resample(LN, r, c))
    T, Bt = frames(base, Nb, p.closed)
    Nd = p.detail_normals()
    t = np.stack([(Nd * T).sum(-1), (Nd * Bt).sum(-1), (Nd * Nb).sum(-1)], -1)
    t[..., 2] = np.maximum(t[..., 2], 0.25)
    return norm(t)


class Mesh:
    def __init__(self, P, N, UV, F, J, W, mat, tint, sway):
        self.P, self.N, self.UV, self.F, self.J, self.W = P, N, UV, F, J, W
        self.mat, self.tint, self.sway = mat, tint, sway


def patch_mesh(p, lod):
    H, W = p.P.shape[:2]
    base = base_surface(p)
    ri, ci = low_grid(p, lod)
    L = base[ri][:, ci]
    LN = grid_normals(L, p.closed, p.flip) if p.soft > 0 or getattr(p, 'base', None) is not None else p.N[ri][:, ci]
    x0, y0, x1, y1 = (p.share or p).uvrect
    u = x0 + (x1 - x0) * ci / (W - 1); v = y0 + (y1 - y0) * ri / (H - 1)
    U, V = np.meshgrid(u, v)
    nr, nc = len(ri), len(ci)
    i, j = np.meshgrid(np.arange(nr - 1), np.arange(nc - 1), indexing='ij')
    a = (i * nc + j).ravel(); b = a + 1; c = a + nc; d = c + 1
    if getattr(p, 'holes', None):
        km = np.ones(len(a), bool)
        r_, c_ = ri[i.ravel()], ci[j.ravel()]
        for r0, r1, c0, c1 in p.holes:
            km &= ~((r_ >= r0) & (r_ < r1) & (c_ >= c0) & (c_ < c1))
        a, b, c, d = a[km], b[km], c[km], d[km]
    if getattr(p, 'fixN', None) is not None:
        m_, N_ = p.fixN
        mm = m_[ri][:, ci]
        LN = np.where(mm[..., None], N_[ri][:, ci], LN)
    if p.keep is not None:
        km = p.keep[(ri[:-1] + ri[1:]) // 2][:, (ci[:-1] + ci[1:]) // 2].ravel() > 0.5
        a, b, c, d = a[km], b[km], c[km], d[km]
    F = np.concatenate([np.stack([a, c, b], 1), np.stack([b, c, d], 1)])
    if p.flip:
        F = F[:, ::-1]
    P = L.reshape(-1, 3)
    J, Wt = top4(p.w(P))
    n = len(P)
    sw = p.sway[ri][:, ci].ravel() if np.ndim(p.sway) == 2 else np.full(n, p.sway)
    used, inv = np.unique(F, return_inverse=True)
    return Mesh(P[used], LN.reshape(-1, 3)[used], np.stack([U, V], -1).reshape(-1, 2)[used], inv.reshape(-1, 3),
                J[used], Wt[used], np.full(len(used), MAT[p.mat]), np.full(len(used), TINT[p.tint]), sw[used])


def merge(ms):
    ms = [m for m in ms if len(m.F)]
    off = np.cumsum([0] + [len(m.P) for m in ms])[:-1]
    cat = lambda k: np.concatenate([getattr(m, k) for m in ms])
    return Mesh(cat('P'), cat('N'), cat('UV'), np.concatenate([m.F + o for m, o in zip(ms, off)]),
                cat('J'), cat('W'), cat('mat'), cat('tint'), cat('sway'))


def weld_normals(m, n):
    """Average normals of coincident vertices among the first n, so sewn panels shade as one."""
    _, inv = np.unique(np.round(m.P[:n] * 5000).astype(np.int64), axis=0, return_inverse=True)
    inv = inv.ravel()
    acc = np.zeros((inv.max() + 1, 3)); np.add.at(acc, inv, m.N[:n])
    m.N[:n] = norm(acc[inv])
    return m


def build_mesh(patches, lod):
    use = [p for p in patches if p.minlod <= lod <= p.maxlod]
    ms = [patch_mesh(p, lod) for p in use]
    m = merge(ms)
    k = sum(len(q.P) for p, q in zip(use, ms) if getattr(p, 'weld', False) and len(q.F))
    return weld_normals(m, k) if k else m


# ---------------------------------------------------------------- atlas

class Atlas:
    def __init__(self, size=2048, pad=6):
        self.S, self.pad = size, pad
        self.items = []

    def add(self, patches):
        for p in patches:
            q = p.share or p
            if q.uvrect is None and not any(q is o for o in self.items):
                self.items.append(q)

    def pack(self):
        S, pad = self.S, self.pad
        items = sorted(self.items, key=lambda p: -p.P.shape[0])
        x = y = rowh = 0
        for p in items:
            h, w = p.P.shape[:2]
            if x + w + 2 * pad > S:
                x, y, rowh = 0, y + rowh, 0
            if y + h + 2 * pad > S:
                raise RuntimeError(f'atlas full at {y}+{h}')
            p.tile = (x + pad, y + pad)
            p.uvrect = ((x + pad + 0.5) / S, (y + pad + 0.5) / S, (x + pad + w - 0.5) / S, (y + pad + h - 0.5) / S)
            x += w + 2 * pad; rowh = max(rowh, h + 2 * pad)
        self.used = (y + rowh) / S
        self.alb = np.full((S, S, 4), 0.5); self.alb[..., 3] = 1
        self.nrm = np.zeros((S, S, 3)); self.nrm[..., 2] = 1
        self.orm = np.ones((S, S, 4)); self.orm[..., 1] = 0.8; self.orm[..., 2] = 0
        for p in items:
            h, w = p.P.shape[:2]; x, y = p.tile
            sl = (slice(y - pad, y + h + pad), slice(x - pad, x + w + pad))
            ex = lambda A: np.pad(A, ((pad, pad), (pad, pad), (0, 0)), mode='edge')
            self.alb[sl] = ex(np.concatenate([p.col, p.alpha[..., None]], -1))
            self.nrm[sl] = ex(bake(p))
            self.orm[sl] = ex(np.stack([p.ao, p.rough, p.metal, np.ones_like(p.ao)], -1))
        return self

    def save(self, folder, name, alpha=None, double=False, q=88):
        os.makedirs(folder, exist_ok=True)
        u8 = lambda a: (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
        alb = u8(np.concatenate([to_srgb(self.alb[..., :3]), self.alb[..., 3:]], -1))
        Image.fromarray(alb if alpha else alb[..., :3]).save(f'{folder}/{name}_a.webp', quality=q, method=4, exact=True)
        Image.fromarray(u8(self.nrm * 0.5 + 0.5)).save(f'{folder}/{name}_n.webp', quality=q, method=4)
        Image.fromarray(u8(self.orm[..., :3])).save(f'{folder}/{name}_o.webp', quality=85, method=4)
        t = dict(albedo=f'{name}_a.webp', normal=f'{name}_n.webp', orm=f'{name}_o.webp')
        if alpha:
            t['alphaTest'] = alpha
        if double:
            t['doubleSided'] = True
        return t


# ---------------------------------------------------------------- preview

@njit(cache=True)
def _raster(S, F, W, H):
    zb = np.full((H, W), 1e9); tri = np.full((H, W), -1, np.int32); bar = np.zeros((H, W, 3))
    for i in range(F.shape[0]):
        a, b, c = S[F[i, 0]], S[F[i, 1]], S[F[i, 2]]
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-12:
            continue
        for y in range(max(int(min(a[1], b[1], c[1])), 0), min(int(max(a[1], b[1], c[1])) + 1, H)):
            for x in range(max(int(min(a[0], b[0], c[0])), 0), min(int(max(a[0], b[0], c[0])) + 1, W)):
                px, py = x + 0.5, y + 0.5
                w0 = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / den
                w1 = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / den
                w2 = 1 - w0 - w1
                if w0 >= 0 and w1 >= 0 and w2 >= 0:
                    z = w0 * a[2] + w1 * b[2] + w2 * c[2]
                    if z < zb[y, x]:
                        zb[y, x] = z; tri[y, x] = i; bar[y, x, 0] = w0; bar[y, x, 1] = w1; bar[y, x, 2] = w2
    return tri, bar


def render(m, atlas=None, target=(0, 0.9, 0), size=1.9, az=0, el=0, px=(512, 512), tint=None):
    a, e = np.radians([az, el])
    back = np.array([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)])
    right = norm(np.cross([0, 1, 0], back)); up = np.cross(back, right)
    R = np.stack([right, up, back])
    q = (m.P - np.asarray(target)) @ R.T
    W, H = px
    S = np.stack([q[:, 0] / size * H + W / 2, H / 2 - q[:, 1] / size * H, -q[:, 2]], 1)
    tri, bar = _raster(S, m.F.astype(np.int64), W, H)
    mask = tri >= 0
    F = m.F[tri[mask]]; b = bar[mask][..., None]
    I = lambda A: (A[F] * b).sum(1)
    n = norm(I(m.N))
    col = np.full((len(F), 3), 0.4); ao = np.ones(len(F)); ro = np.full(len(F), 0.6)
    if atlas is not None:
        uv = I(m.UV)
        ix = np.clip((uv[:, 0] * atlas.S).astype(int), 0, atlas.S - 1); iy = np.clip((uv[:, 1] * atlas.S).astype(int), 0, atlas.S - 1)
        col = atlas.alb[iy, ix, :3].copy()
        if tint is not None:
            col *= tint[m.tint[F[:, 0]]]
        o = atlas.orm[iy, ix]; ao, ro = o[:, 0], o[:, 1]
        t = atlas.nrm[iy, ix]
        T3 = m.F[tri[mask]]
        e1 = m.P[T3[:, 1]] - m.P[T3[:, 0]]; e2 = m.P[T3[:, 2]] - m.P[T3[:, 0]]
        d1 = m.UV[T3[:, 1]] - m.UV[T3[:, 0]]; d2 = m.UV[T3[:, 2]] - m.UV[T3[:, 0]]
        det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]; inv = 1 / np.where(np.abs(det) < 1e-14, 1e-14, det)
        Tg = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) * inv[:, None]
        Bg = -(e2 * d1[:, :1] - e1 * d2[:, :1]) * inv[:, None]
        Tg = norm(Tg - n * (Tg * n).sum(1, keepdims=True))
        Bt = np.cross(n, Tg); Bt *= np.where((Bt * Bg).sum(1, keepdims=True) < 0, -1, 1)
        n = norm(Tg * t[:, :1] + Bt * t[:, 1:2] + n * t[:, 2:])
    n = n @ R.T
    L = norm(np.array([-0.55, 0.55, 0.62]))
    dif = np.clip((n @ L + 0.15) / 1.15, 0, 1)
    sky = 0.28 + 0.14 * n[:, 1]
    h = norm(L + [0, 0, 1])
    pw = 2 / np.maximum(ro, 0.08) ** 4
    spec = np.clip(n @ h, 0, 1) ** np.minimum(pw, 800) * 0.04 * (np.minimum(pw, 800) + 8) / 25
    c = col * (1.5 * dif[:, None] * np.array([1.05, 1.0, 0.93]) * (0.5 + 0.5 * ao[:, None]) + sky[:, None] * ao[:, None] * np.array([0.9, 0.97, 1.08])) + spec[:, None] * ao[:, None]
    img = np.full((H, W, 3), 0.18)
    img[mask] = c
    img = img / (1 + img * 0.35) * 1.2
    return Image.fromarray((to_srgb(img) * 255).astype(np.uint8))


def sheet(ims, path, cols=None):
    cols = cols or len(ims)
    w, h = ims[0].size
    out = Image.new('RGB', (w * cols, h * ((len(ims) + cols - 1) // cols)))
    for i, im in enumerate(ims):
        out.paste(im, ((i % cols) * w, (i // cols) * h))
    out.save(path, quality=90)
    return out


# ---------------------------------------------------------------- compact SDF (game space, metres)

@njit(cache=True, fastmath=True, inline='always')
def _smin(a, b, k):
    if k <= 0:
        return min(a, b)
    h = max(k - abs(a - b), 0.0) / k
    return min(a, b) - h * h * k * 0.25


@njit(cache=True, fastmath=True)
def _prim(S, T, i, x, y, z):
    kind = S[i, 0]
    if S[i, 3] > 0:
        x = abs(x)
    if kind == 0:  # ellipsoid
        dx, dy, dz = x - S[i, 4], y - S[i, 5], z - S[i, 6]
        a = S[i, 10] * dx + S[i, 11] * dy + S[i, 12] * dz
        b = S[i, 13] * dx + S[i, 14] * dy + S[i, 15] * dz
        c = S[i, 16] * dx + S[i, 17] * dy + S[i, 18] * dz
        rx, ry, rz = S[i, 7], S[i, 8], S[i, 9]
        k0 = math.sqrt((a / rx) ** 2 + (b / ry) ** 2 + (c / rz) ** 2)
        k1 = math.sqrt((a / rx / rx) ** 2 + (b / ry / ry) ** 2 + (c / rz / rz) ** 2)
        if k1 < 1e-12:
            return -min(rx, min(ry, rz))
        return k0 * (k0 - 1) / k1
    if kind == 1:  # tapered capsule
        ax, ay, az = S[i, 4], S[i, 5], S[i, 6]
        bx, by, bz = S[i, 10] - ax, S[i, 11] - ay, S[i, 12] - az
        px, py, pz = x - ax, y - ay, z - az
        t = min(max((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-12), 0.0), 1.0)
        qx, qy, qz = px - bx * t, py - by * t, pz - bz * t
        return math.sqrt(qx * qx + qy * qy + qz * qz) - (S[i, 7] + (S[i, 8] - S[i, 7]) * t)
    # vertical loft sampled in table T: cx, cz, rx, front(-z), back(+z), e
    y0, y1, o, n = S[i, 4], S[i, 5], int(S[i, 6]), int(S[i, 7])
    fy = min(max((y - y0) / (y1 - y0), 0.0), 1.0) * (n - 1)
    j = min(int(fy), n - 2); w = fy - j
    j += o
    cx = T[j, 0] * (1 - w) + T[j + 1, 0] * w
    cz = T[j, 1] * (1 - w) + T[j + 1, 1] * w
    rx = T[j, 2] * (1 - w) + T[j + 1, 2] * w
    rf = T[j, 3] * (1 - w) + T[j + 1, 3] * w
    rb = T[j, 4] * (1 - w) + T[j + 1, 4] * w
    e = T[j, 5] * (1 - w) + T[j + 1, 5] * w
    dz = z - cz
    rz = rf if dz < 0 else rb
    u = abs(x - cx) / rx; v = abs(dz) / rz
    k0 = (u ** e + v ** e) ** (1 / e)
    r = math.sqrt((x - cx) ** 2 + dz * dz)
    d = (k0 - 1) * (r / k0 if k0 > 1e-6 else min(rx, rz))
    d = max(d, -min(rx, rz)) * 0.85
    dy = max(y0 - y, y - y1)
    if dy > 0:
        return math.sqrt(max(d, 0.0) ** 2 + dy * dy)
    return _smin(d, d, 0) if -dy > 0.004 else -_smin(-d, dy, 0.004)


@njit(cache=True, fastmath=True, inline='always')
def _sdf(S, T, x, y, z):
    d = 1e3
    for i in range(S.shape[0]):
        s = _prim(S, T, i, x, y, z)
        if S[i, 1] == 0:
            d = _smin(d, s, S[i, 2])
        else:
            d = -_smin(-d, s, S[i, 2])
    return d


@njit(cache=True, fastmath=True, parallel=True)
def _sdf_pts(S, T, P):
    out = np.empty(P.shape[0])
    for i in prange(P.shape[0]):
        out[i] = _sdf(S, T, P[i, 0], P[i, 1], P[i, 2])
    return out


@njit(cache=True, fastmath=True, parallel=True)
def _sdf_cast(S, T, A, D, tmax):
    out = np.zeros(A.shape[0])
    for i in prange(A.shape[0]):
        t = 0.0; prev = 0.0
        for _ in range(300):
            d = _sdf(S, T, A[i, 0] + D[i, 0] * t, A[i, 1] + D[i, 1] * t, A[i, 2] + D[i, 2] * t)
            if d > 0 or t > tmax:
                break
            prev = t
            t += min(max(-d, 0.0005), 0.01)
        lo, hi = prev, t
        for _ in range(12):
            m = 0.5 * (lo + hi)
            if _sdf(S, T, A[i, 0] + D[i, 0] * m, A[i, 1] + D[i, 1] * m, A[i, 2] + D[i, 2] * m) > 0:
                hi = m
            else:
                lo = m
        out[i] = 0.5 * (lo + hi)
    return out


class Field:
    """Signed-distance sculpt in game metres. mirror=True folds x (author on +x)."""

    def __init__(self):
        self.S, self.T, self.n = [], [], 0

    def _add(self, kind, k, mirror, cut, vals):
        r = np.zeros(19); r[:4] = kind, 1 if cut else 0, k, 1 if mirror else 0
        r[4:4 + len(vals)] = vals
        self.S.append(r); return self

    def ell(self, c, r, k=0.0, mirror=False, cut=False, R=None):
        R = np.eye(3) if R is None else R
        return self._add(0, k, mirror, cut, [*c, *r, *R.T.ravel()])

    def cap(self, a, b, r0, r1=None, k=0.0, mirror=False, cut=False):
        return self._add(1, k, mirror, cut, [*a, r0, r0 if r1 is None else r1, 0, *b])

    def chain(self, pts, rs, **kw):
        for i in range(len(pts) - 1):
            self.cap(pts[i], pts[i + 1], rs[i], rs[i + 1], **kw)
        return self

    def loft(self, rows, k=0.0, mirror=False, cut=False):
        """rows: (y, cx, cz, rx, front, back, e)."""
        R = np.array(sorted(rows, key=lambda r: r[0]), float)
        ys = np.linspace(R[0, 0], R[-1, 0], 128)
        tab = table(R, ys)
        tab = ndi.gaussian_filter1d(tab, 3, axis=0, mode='nearest')
        tab[:, 2:5] = np.maximum(tab[:, 2:5], 1e-3)
        self.T.append(tab)
        self._add(2, k, mirror, cut, [ys[0], ys[-1], self.n, 128]); self.n += 128
        return self

    def arr(self):
        return np.array(self.S), (np.concatenate(self.T) if self.T else np.zeros((2, 6)))

    def dist(self, P):
        S, T = self.arr()
        return _sdf_pts(S, T, np.ascontiguousarray(P, float).reshape(-1, 3)).reshape(P.shape[:-1])

    def cast(self, A, D, tmax=0.5):
        S, T = self.arr()
        sh = np.broadcast_shapes(A.shape, D.shape)
        A = np.ascontiguousarray(np.broadcast_to(A, sh).reshape(-1, 3), float)
        D = np.ascontiguousarray(np.broadcast_to(norm(D), sh).reshape(-1, 3), float)
        return _sdf_cast(S, T, A, D, tmax).reshape(sh[:-1])

    def volume(self, lo, hi, st):
        lo = np.asarray(lo, float)
        n = np.ceil((np.asarray(hi) - lo) / st).astype(int) + 1
        G = np.stack(np.meshgrid(*[lo[i] + st * np.arange(n[i]) for i in range(3)], indexing='ij'), -1)
        return self.dist(G).astype(np.float32), lo, st


def shoulder_mix(P):
    """Share of arm influence around the armhole, common to torso and sleeve."""
    ax, y = np.abs(P[:, 0]), P[:, 1]
    across = ax - (0.150 + 0.2 * (y - 1.34))
    return ss(-0.04, 0.05, across)


def _with_arm(P, a):
    W = trunk_w(P)
    x, y = P[:, 0], P[:, 1]
    hp = 0.5 * ss(0.95, 0.80, y) * ss(0.0, 0.08, np.abs(x))
    W = blend(W, 11, hp * (x < 0)); W = blend(W, 15, hp * (x > 0))
    A = np.zeros_like(W)
    d = 1.385 - y
    el = ss(0.235, 0.335, d); wr = ss(0.50, 0.56, d)
    for s, b in ((-1, 5), (1, 8)):
        m = (x * s > 0).astype(float)
        A[:, b] = m * (1 - el); A[:, b + 1] = m * el * (1 - wr); A[:, b + 2] = m * wr
    return W * (1 - a)[:, None] + A * a[:, None]


def joined_torso_w(P):
    return _with_arm(P, shoulder_mix(P) * ss(1.20, 1.27, P[:, 1]))


def joined_arm_w(P):
    return _with_arm(P, np.maximum(shoulder_mix(P), ss(1.27, 1.20, P[:, 1])))
