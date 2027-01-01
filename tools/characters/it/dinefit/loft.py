"""Helpers for the tailored diners: keyed views, lofted surfaces with one continuous unwrap each, and baking."""
import ctypes, os
import numpy as np, cv2
from scipy import ndimage as ndi

_lib = None


def raster(P, T, W, H):
    """P: pixel x, y, depth (larger is nearer)."""
    global _lib
    if _lib is None:
        _lib = ctypes.CDLL(os.environ.get('RAST', '/tmp/dinefit-rast.so'))
    Q = np.ascontiguousarray(np.c_[P[:, :2], -P[:, 2]], np.float32); T = np.ascontiguousarray(T, np.int32)
    tid = -np.ones((H, W), np.int32); bc = np.zeros((H, W, 2), np.float32); zb = np.full((H, W), 1e9, np.float32)
    ptr = lambda a: a.ctypes.data_as(ctypes.c_void_p)
    _lib.rast(W, H, len(T), ptr(Q), ptr(T), ptr(tid), ptr(bc), ptr(zb), ctypes.c_float(1e-3))
    return tid, bc, -zb


def interp(A, T, tid, bc):
    m = tid >= 0
    w = np.c_[bc[m], 1 - bc[m].sum(1)]
    return np.einsum('nk,nk...->n...', w, A[T[tid[m]]])


def runs(line, gap=2):
    d = np.diff(np.r_[0, line.astype(np.int8), 0])
    a, b = np.where(d == 1)[0], np.where(d == -1)[0]
    out = []
    for s, e in zip(a, b):
        if e - s < 2: continue
        if out and s - out[-1][1] <= gap: out[-1][1] = e
        else: out.append([s, e])
    return out


def run_at(line, c):
    r = runs(line)
    if not r: return None
    return min(r, key=lambda q: 0 if q[0] <= c <= q[1] else min(abs(q[0] - c), abs(q[1] - c)))


def fill_nan(a):
    i = np.arange(len(a)); ok = ~np.isnan(a)
    return np.interp(i, i[ok], a[ok]) if ok.any() else np.zeros_like(a)


class Pic:
    def __init__(s, path, marks=None):
        im = cv2.cvtColor(cv2.imread(path, cv2.IMREAD_UNCHANGED), cv2.COLOR_BGRA2RGBA)
        s.rgb = im[..., :3].astype(np.float32) / 255; s.a = im[..., 3].astype(np.float32) / 255
        marks = marks or {}
        s.body = {k: np.array(v) for k, v in marks.get('body', {}).items()}
        s.face = {k: np.array(v) for k, v in marks.get('face', {}).items() if k != 'yaw'}
        s.done()

    def done(s):
        s.rgb[..., 1] = np.minimum(s.rgb[..., 1], np.maximum(s.rgb[..., 0], s.rgb[..., 2]) + 0.01)
        s.M = s.a > 0.5; s.H, s.W = s.M.shape
        ys, xs = np.where(s.M); s.top, s.bot = ys.min(), ys.max()
        s.tex = fill(s.rgb, ndi.binary_erosion(s.M, iterations=3))

    def flip(s):
        s.rgb, s.a = s.rgb[:, ::-1].copy(), s.a[:, ::-1].copy()
        for v in list(s.body.values()) + list(s.face.values()):
            if v.ndim == 1 and len(v) == 4: v[[0, 2]] = s.W - 1 - v[[2, 0]]
            else: v[..., 0] = s.W - 1 - v[..., 0]
        s.done()

    def span(s, r, c):
        """Left and right edge of the run on row r nearest column c."""
        r = int(np.clip(round(r), 0, s.H - 1)); q = run_at(s.M[r], c)
        return None if q is None else (float(q[0]), float(q[1]))


def fill(img, ok, soft=3):
    """Carry colour out from the `ok` pixels."""
    if not ok.any(): return img.copy()
    _, (iy, ix) = ndi.distance_transform_edt(~ok, return_indices=True)
    out = img[iy, ix]
    if soft: out = cv2.GaussianBlur(out, (0, 0), soft)
    return np.where(ok[..., None], img, out).astype(np.float32)


def sample(img, x, y):
    x = np.asarray(x, np.float32); y = np.asarray(y, np.float32); sh = x.shape
    n = x.size; w = 1024; pad = (-n) % w
    mx = np.r_[x.ravel(), np.zeros(pad, np.float32)].reshape(-1, w); my = np.r_[y.ravel(), np.zeros(pad, np.float32)].reshape(-1, w)
    o = cv2.remap(img, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return o.reshape(-1, *img.shape[2:])[:n].reshape(*sh, *img.shape[2:])


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def unit(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def lum(c): return c @ np.array([0.3, 0.59, 0.11], np.float32)


def delight(img, ok, sigma=25, k=0.5):
    """Ease broad shading out of a photograph."""
    w = ok.astype(np.float32); L = lum(img) + 0.03
    bl = lambda s: cv2.GaussianBlur(L * w, (0, 0), s) / np.maximum(cv2.GaussianBlur(w, (0, 0), s), 1e-3)
    g = np.clip(bl(sigma * 4) / np.maximum(bl(sigma), 1e-3), 0.8, 1.25) ** k
    return np.clip(img * g[..., None], 0, 1).astype(np.float32)


def tris(R, C):
    i, j = np.meshgrid(np.arange(R - 1), np.arange(C - 1), indexing='ij'); a = (i * C + j).ravel(); b = a + 1
    return np.r_[np.c_[a, b, b + C], np.c_[a, b + C, a + C]]


def gnorm(P, wrap=True, out=None):
    """Normals of a grid of points [R, C, 3]. `out` is a point inside, or per-row centres."""
    if wrap:
        Q = P[:, :-1]; du = np.roll(Q, -1, 1) - np.roll(Q, 1, 1); du = np.concatenate([du, du[:, :1]], 1)
    else: du = np.gradient(P, axis=1)
    dv = np.gradient(P, axis=0)
    N = unit(np.cross(du, dv))
    if out is not None:
        c = np.asarray(out); c = c[:, None] if c.ndim == 2 else c
        if ((P - c) * N).sum() < 0: N = -N
    return N


class Part:
    """One lofted surface: grid P [R, C, 3] with texture coordinates G [R, C, 2] in 0..1."""
    def __init__(s, P, G, cid, N=None, wrap=True, centre=None, **attr):
        s.P, s.G, s.cid = np.asarray(P, float), np.asarray(G, float), cid
        s.N = gnorm(s.P, wrap, centre if centre is not None else s.P.mean(1)) if N is None else N
        s.attr = attr

    def moved(s, P, N):
        q = Part.__new__(Part); q.__dict__.update(s.__dict__); q.P, q.N = P, N; return q


class Body:
    """Gathers parts into one level of detail."""
    def __init__(s, charts):
        s.charts = charts; s.L = {k: [] for k in ('V', 'N', 'T', 'uv', 'cid', 'bone', 'ao', 'W', 'cloth', 'mat')}; s.n = 0

    def raw(s, V, T, N, uv, cid, bone=0, ao=1.0, W=None, cloth=0.0, mat=0.0):
        V = np.asarray(V, float).reshape(-1, 3); N = unit(np.asarray(N, float).reshape(-1, 3)); T = np.asarray(T, np.int64).reshape(-1, 3); m = len(V)
        fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
        T = np.where(((fn * N[T].mean(1)).sum(1) < 0)[:, None], T[:, ::-1], T)
        keep = np.linalg.norm(fn, axis=1) > 1e-10
        put = lambda k, v, c=0: s.L[k].append(np.broadcast_to(np.asarray(v, float), (m, c) if c else m).copy())
        put('V', V, 3); put('N', N, 3); put('uv', np.asarray(uv, float).reshape(-1, 2), 2); put('cid', cid); put('bone', np.ravel(bone) if np.ndim(bone) else bone)
        put('ao', np.ravel(ao) if np.ndim(ao) else ao); put('W', np.zeros(4) if W is None else np.asarray(W).reshape(-1, 4), 4)
        put('cloth', np.ravel(cloth) if np.ndim(cloth) else cloth); put('mat', np.ravel(mat) if np.ndim(mat) else mat)
        s.L['T'].append(T[keep] + s.n); s.n += m

    def add(s, p, **over):
        h, w = s.charts[p.cid].shape[:2]
        a = {**p.attr, **over}
        s.raw(p.P, tris(*p.P.shape[:2]), p.N, p.G.reshape(-1, 2) * [w - 8, h - 8] + 4, p.cid, **a)

    def done(s):
        o = {k: np.concatenate(v) for k, v in s.L.items()}
        o['cid'] = o['cid'].astype(int); o['bone'] = o['bone'].astype(int)
        return o


def bake(G, T, attrs, W, H):
    """Rasterise per-vertex attributes into a chart of W x H with a 4 px margin. Returns the attributes per texel."""
    A = np.concatenate([np.asarray(a, float).reshape(len(G), -1) for a in attrs], 1)
    P = np.c_[G.reshape(-1, 2) * [W - 8, H - 8] + 4, np.zeros(len(A))]
    tid, bc, _ = raster(P, T, W, H)
    m = tid >= 0
    img = np.zeros((H, W, A.shape[1])); img[m] = interp(A, T, tid, bc)
    _, (iy, ix) = ndi.distance_transform_edt(~m, return_indices=True)
    img = img[iy, ix]
    out, k = [], 0
    for a in attrs:
        c = np.asarray(a).reshape(len(G), -1).shape[1]; out.append(img[..., k:k + c] if c > 1 else img[..., k]); k += c
    return out


def gcoords(u, v):
    U, V = np.meshgrid(u, v); return np.stack([U, V], -1)


def sweep(path, rx, ry, n, side, e=2.0, a0=0.0):
    """A tube through `path` [R, 3] with half widths rx along `side` and ry across it. Returns P [R, n+1, 3] and angles."""
    path = np.asarray(path, float); t = unit(np.gradient(path, axis=0))
    sd = np.broadcast_to(np.asarray(side, float), path.shape); sd = unit(sd - t * (sd * t).sum(1, keepdims=True)); up = np.cross(t, sd)
    a = a0 + np.linspace(0, 2 * np.pi, n + 1)
    c, s_ = np.cos(a), np.sin(a); f = lambda v: np.sign(v) * np.abs(v) ** (2 / e)
    rx = np.broadcast_to(rx, len(path))[:, None, None]; ry = np.broadcast_to(ry, len(path))[:, None, None]
    P = path[:, None] + sd[:, None] * (f(c)[None, :, None] * rx) + up[:, None] * (f(s_)[None, :, None] * ry)
    return P, a
