"""Parts, parametric surfaces, skin weights and atlas packing."""
import re
import numpy as np
import xatlas
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from .core import *

# Surface classes per vertex: clearcoat, cloth sheen, visor, detail-grain strength.
CLS = {
    'cloth': (0.0, 1.0, 0.0, 1.0),
    'leather': (0.0, 0.35, 0.0, 0.6),
    'webbing': (0.0, 0.6, 0.0, 0.8),
    'paint': (1.0, 0.0, 0.0, 0.0),
    'visor': (1.0, 0.0, 1.0, 0.0),
    'rubber': (0.0, 0.0, 0.0, 0.3),
    'metal': (0.0, 0.0, 0.0, 0.0),
    'carbon': (0.8, 0.0, 0.0, 0.0),
}

LOD_SCALE = [1.0, 0.62, 0.3, 0.16]  # hero, medium, lod1, lod2


class Skin:
    """Dense per-vertex weights."""

    def __init__(self, rig, n):
        self.rig = rig
        self.W = np.zeros((n, len(rig.names)))

    def add(self, b, w):
        self.W[:, self.rig.idx[b]] += w
        return self

    def to(self, b, k):
        k = np.broadcast_to(np.asarray(k, float), (len(self.W),))
        k = np.clip(k, 0, 1)
        self.W *= (1 - k)[:, None]
        self.W[:, self.rig.idx[b]] += k
        return self

    def to_sided(self, b, k, side):
        self.to(b + 'L', np.where(side < 0, k, 0))
        self.to(b + 'R', np.where(side > 0, k, 0))
        return self

    def top4(self):
        i = np.argsort(-self.W, 1)[:, :4]
        w = np.take_along_axis(self.W, i, 1)
        w = w / np.maximum(w.sum(1, keepdims=True), 1e-9)
        q = np.round(w * 255).astype(int)
        q[:, 0] += 255 - q.sum(1)
        return i.astype(np.uint8), q.astype(np.uint8)


def mirror_name(n):
    m = re.match(r'^(.*?)([LR])(\d*)$', n)
    return m[1] + ('R' if m[2] == 'L' else 'L') + m[3] if m else n


class Geo:
    def __init__(self, v, f, n, uv, st, W):
        self.v, self.f, self.n, self.uv, self.st, self.W = v, f, n, uv, st, W

    def mirrored(self, rig):
        perm = [rig.idx.get(mirror_name(n), i) for i, n in enumerate(rig.names)]
        W = np.zeros_like(self.W)
        W[:, perm] = self.W
        m = V(-1, 1, 1)
        return Geo(self.v * m, self.f[:, ::-1].copy(), self.n * m, self.uv, self.st, W)


class Part:
    """A piece of the driver with its own texture island.
    paint(T) fills a Texels object. `lods` lists which levels include it."""

    def __init__(self, name, paint, cls='cloth', density=1.0, mirror=False, lods=(0, 1, 2, 3), share=None, ao=1.0):
        self.name, self.paint, self.cls, self.density = name, paint, cls, density
        self.mirror, self.lods, self.share, self.ao = mirror, lods, share, ao
        self.rect = None


class Grid(Part):
    """Parametric surface. surf(u, v) -> (..., 3) with u, v in 0..1.
    `size` is the extent in metres that painters see as T.x, T.y."""

    def __init__(self, name, surf, nu, nv, size, paint, skin, wrap=False, flip=None, fixed_u=False, fixed_v=False,
                 us=None, vs=None, minres=3, **kw):
        super().__init__(name, paint, **kw)
        self.surf, self.nu, self.nv, self.size, self.skin = surf, nu, nv, size, skin
        self.wrap, self.fixed_u, self.fixed_v, self.us, self.vs, self.minres = wrap, fixed_u, fixed_v, us, vs, minres
        self.flip = flip
        if flip is None:
            self.flip = self._autoflip()

    def _autoflip(self):
        u, v = np.meshgrid(np.linspace(0, 1, 13), np.linspace(0, 1, 13))
        P = self.surf(u, v)
        c = P.reshape(-1, 3).mean(0)
        du = P[:-1, 1:] - P[:-1, :-1]
        dv = P[1:, :-1] - P[:-1, :-1]
        n = np.cross(du, dv)
        return (n * (P[:-1, :-1] - c)).sum() < 0

    def eval(self, u, v):
        return self.surf(u, v)

    def geo(self, rig, lod, scale=1.0):
        k = LOD_SCALE[lod] * scale
        nu = self.nu if self.fixed_u else max(self.minres if not self.wrap else 5, int(round(self.nu * k)))
        nv = self.nv if self.fixed_v else max(self.minres, int(round(self.nv * k)))
        if self.fixed_u and lod >= 2 and self.nu > 4:
            nu = max(4, self.nu // 2)
        uu = np.linspace(0, 1, nu + 1)
        vv = np.linspace(0, 1, nv + 1)
        if self.us is not None:
            uu = self.us(uu)
        if self.vs is not None:
            vv = self.vs(vv)
        U, Vv = np.meshgrid(uu, vv)
        P = self.surf(U, Vv)
        # normals from the fine surface so every LOD shades alike
        e = 0.004
        u0 = U - e if self.wrap else np.clip(U - e, 0, 1)
        u1 = U + e if self.wrap else np.clip(U + e, 0, 1)
        du = self.surf(u1 % 1.0 if self.wrap else u1, Vv) - self.surf(u0 % 1.0 if self.wrap else u0, Vv)
        dv = self.surf(U, np.clip(Vv + e, 0, 1)) - self.surf(U, np.clip(Vv - e, 0, 1))
        n = np.cross(du, dv) * (-1 if self.flip else 1)
        v = P.reshape(-1, 3)
        f = grid_faces(nu, nv, self.flip)
        n = n.reshape(-1, 3)
        bad = length(n) < 1e-12
        n = norm(n)
        if bad.any():
            n[bad] = vertex_normals(v, f)[bad]
        uv = np.stack([U.ravel(), Vv.ravel()], 1)
        st = uv * np.asarray(self.size)
        S = Skin(rig, len(v))
        if isinstance(self.skin, str):
            S.add(self.skin, 1.0)
        else:
            self.skin(S, uv[:, 0], uv[:, 1], v)
        return Geo(v, f, n, uv, st, S.W)


def tube(path, radius, s0=0.0, s1=None, a0=-np.pi, squash=1.0):
    """Surface around a Path. radius(s, a) -> r or (rn, rb)."""
    s1 = path.len if s1 is None else s1

    def surf(u, v):
        s = s0 + (s1 - s0) * v
        a = a0 + 2 * np.pi * u
        c, t, n, b = path.at(s)
        r = radius(s, a)
        rn, rb = r if isinstance(r, tuple) else (r, r)
        ca, sa = np.cos(a), np.sin(a)
        if squash != 1.0:
            ca, sa = np.sign(ca) * np.abs(ca) ** squash, np.sign(sa) * np.abs(sa) ** squash
        return c + n * (ca * rn)[..., None] + b * (sa * rb)[..., None]
    return surf


def rbox(c, R, h, r=0.002):
    """Rounded box as a closed parametric surface. R columns are the local axes."""
    h = np.asarray(h, float)

    def surf(u, v):
        th = 2 * np.pi * u + np.pi / 4
        ph = (v - 0.5) * np.pi
        d = np.stack([np.cos(ph) * np.cos(th), np.cos(ph) * np.sin(th), np.sin(ph)], -1)
        # superellipsoid: flat faces with rounded edges
        q = np.sign(d) * np.abs(d) ** 0.35 * h
        return c + q @ np.asarray(R).T
    return surf


def tangents(v, f, n, uv):
    p0, p1, p2 = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    t0, t1, t2 = uv[f[:, 0]], uv[f[:, 1]], uv[f[:, 2]]
    e1, e2, d1, d2 = p1 - p0, p2 - p0, t1 - t0, t2 - t0
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    r = np.where(np.abs(det) > 1e-14, 1 / np.where(det == 0, 1, det), 0)[:, None]
    T = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) * r
    B = (e2 * d1[:, :1] - e1 * d2[:, :1]) * r
    T, B = norm(T), norm(B)
    ta, ba = np.zeros_like(v), np.zeros_like(v)
    for k in range(3):
        np.add.at(ta, f[:, k], T)
        np.add.at(ba, f[:, k], B)
    ta = ta - n * (ta * n).sum(1, keepdims=True)
    bad = length(ta) < 1e-6
    if bad.any():
        ta[bad] = np.cross(n[bad], V(0.3, 0.9, 0.3))
    ta = norm(ta)
    w = np.where((np.cross(n, ta) * ba).sum(1) < 0, -1.0, 1.0)
    return np.hstack([ta, w[:, None]])


def unwrap(v, f):
    """Chart an irregular mesh. Returns vertex map, faces and UVs in metres."""
    at = xatlas.Atlas()
    at.add_mesh(v.astype(np.float32), f.astype(np.uint32))
    co, po = xatlas.ChartOptions(), xatlas.PackOptions()
    co.max_cost = 4.0
    po.resolution, po.padding = 1024, 4
    at.generate(co, po)
    vm, fi, uv = at[0]
    return vm.astype(np.int64), fi.astype(np.int64), uv.astype(np.float64) * np.array([at.width, at.height]) / at.texels_per_unit


def charts(nv, f):
    """Connected component per vertex."""
    r, c = np.concatenate([f[:, 0], f[:, 1]]), np.concatenate([f[:, 1], f[:, 2]])
    return connected_components(coo_matrix((np.ones(len(r)), (r, c)), shape=(nv, nv)), directed=False)[1]


def pack(islands, N=2048, pad=6):
    """Pack [(uv_metres, faces)] into one square atlas, chart by chart. Returns UVs in 0..1."""
    items = []
    for i, (uv, f) in enumerate(islands):
        lab = charts(len(uv), f)
        for l in np.unique(lab):
            m = np.nonzero(lab == l)[0]
            lo, hi = uv[m].min(0), uv[m].max(0)
            items.append((i, m, lo, np.maximum(hi - lo, 0.004)))
    items.sort(key=lambda it: -min(it[3]))
    G = 512

    def attempt(k):
        sky = np.zeros(G)
        out = []
        for i, m, lo, sz in items:
            rot_ = sz[1] > sz[0]
            w, h = (sz[::-1] if rot_ else sz) * k + 2 * pad / N
            cw = int(np.ceil(w * G))
            if cw > G:
                return None
            win = np.lib.stride_tricks.sliding_window_view(sky, cw).max(1)
            x = int(np.argmin(win))
            y = win[x]
            if y + h > 1:
                return None
            sky[x:x + cw] = y + h
            out.append((x / G + pad / N, y + pad / N, rot_))
        return out
    total = sum(it[3][0] * it[3][1] for it in items)
    lo_k, hi_k = 0.4 / np.sqrt(total), 1.05 / np.sqrt(total)
    best = attempt(lo_k)
    for _ in range(12):
        mid = (lo_k + hi_k) / 2
        r = attempt(mid)
        if r:
            lo_k, best = mid, r
        else:
            hi_k = mid
    res = [np.zeros_like(uv, dtype=float) for uv, _ in islands]
    for (i, m, lo, sz), (x, y, rot_) in zip(items, best):
        q = (islands[i][0][m] - lo) * lo_k
        res[i][m] = (q[:, ::-1] if rot_ else q) + (x, y)
    return res, lo_k * N


def rasterize(uv, f, N):
    """Per-texel triangle id and barycentrics. Row 0 is v = 0."""
    tri = np.full((N, N), -1, np.int32)
    bc = np.zeros((N, N, 2), np.float32)
    P = uv * N - 0.5
    A, B, C = P[f[:, 0]], P[f[:, 1]], P[f[:, 2]]
    lo = np.maximum(np.ceil(np.minimum(np.minimum(A, B), C) - 0.5).astype(int), 0)
    hi = np.minimum(np.floor(np.maximum(np.maximum(A, B), C) + 0.5).astype(int), N - 1)
    ext = (hi - lo).max(1) + 1
    # bucket triangles by footprint and test them in batches
    start = 0
    for lim in (4, 8, 16, 32, 64, 4096):
        sel = np.nonzero((ext > start) & (ext <= lim))[0]
        start = lim
        if not len(sel):
            continue
        L = int(ext[sel].max())
        oy, ox = np.mgrid[0:L, 0:L]
        ox, oy = ox.ravel(), oy.ravel()
        step = max(1, 2000000 // (L * L))
        for s in range(0, len(sel), step):
            ids = sel[s:s + step]
            a, b, c = A[ids], B[ids], C[ids]
            X = lo[ids, 0:1] + ox
            Y = lo[ids, 1:2] + oy
            e1, e2 = b - a, c - a
            det = e1[:, 0] * e2[:, 1] - e2[:, 0] * e1[:, 1]
            inv = 1 / np.where(np.abs(det) < 1e-12, 1e-12, det)
            dx, dy = X - a[:, 0:1], Y - a[:, 1:2]
            w1 = (dx * e2[:, 1:2] - e2[:, 0:1] * dy) * inv[:, None]
            w2 = (e1[:, 0:1] * dy - dx * e1[:, 1:2]) * inv[:, None]
            eps = -0.02
            ok = (w1 >= eps) & (w2 >= eps) & (w1 + w2 <= 1 - eps) & (X < N) & (Y < N)
            ii, jj = np.nonzero(ok)
            yy, xx = Y[ii, jj], X[ii, jj]
            tri[yy, xx] = ids[ii]
            bc[yy, xx, 0] = w1[ii, jj]
            bc[yy, xx, 1] = w2[ii, jj]
    return tri, bc
