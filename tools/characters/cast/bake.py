"""Charts, atlas packing and high-to-low baking."""
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from lib import *


class Surf:
    """High-resolution grid surface. P (R,C,3); W (R,C,19); shade(ctx) -> dict(col, rough, h, metal, alpha)."""

    def __init__(self, name, P, W, shade, mat=1, closed=True, density=1.0, inside=None, skip=None, sway=None,
                 chart=None, rims=(), share=False, prio=1.0):
        self.name, self.P, self.W, self.shade, self.mat = name, np.asarray(P, float), W, shade, mat
        self.closed, self.density, self.skip, self.chart = closed, density, skip, chart or name
        self.rims, self.share, self.prio, self.sway = rims, share, prio, sway
        self.tint = 1 if mat == 0 else 2 if mat == 2 else 0
        N = grid_normals(self.P, closed)
        c = self.P.mean(1, keepdims=True) if inside is None else inside
        self.flip = (N * (self.P - c)).sum() < 0
        self.N = -N if self.flip else N
        du = np.linalg.norm(np.diff(self.P, axis=1), axis=2).sum(1).mean()
        dv = np.linalg.norm(np.diff(self.P, axis=0), axis=2).sum(0).mean()
        self.size = (max(du, 0.01), max(dv, 0.01))
        # arc-length parameterisation so texels stay square
        cv = np.r_[0, np.cumsum(np.linalg.norm(np.diff(self.P, axis=0), axis=2).mean(1))]
        cu = np.r_[0, np.cumsum(np.linalg.norm(np.diff(self.P, axis=1), axis=2).mean(0))]
        self.cv, self.cu = cv / cv[-1], cu / cu[-1]
        self.iv, self.iu = np.linspace(0, 1, len(cv)), np.linspace(0, 1, len(cu))

    def tex(self, A, v, u):
        """Sample grid data at texture coords."""
        return sample(A, np.interp(v, self.cv, self.iv), np.interp(u, self.cu, self.iu))

    def displace(self, h):
        self.P = self.P + self.N * h[..., None]
        N = grid_normals(self.P, self.closed)
        self.N = -N if self.flip else N

    def uvgrid(self, R=None, C=None):
        R = R or self.P.shape[0]; C = C or self.P.shape[1]
        return np.meshgrid(np.linspace(0, 1, R), np.linspace(0, 1, C), indexing='ij')

    def low(self, q):
        R0, C0, _ = self.P.shape
        if self.skip is not None:
            # keep the hole edges on grid lines
            st = max(1, int(round(1 / q)))
            bx = np.array(self.skip).reshape(-1, 4)
            pick = lambda n, ks: np.unique(np.r_[np.arange(0, n - st // 2, st), n - 1, ks]).astype(int)
            ri = pick(R0, bx[:, :2].ravel()); ci = pick(C0, bx[:, 2:].ravel())
            P = self.P[ri][:, ci]; W = self.W[ri][:, ci]
            v, u = np.meshgrid(self.cv[ri], self.cu[ci], indexing='ij')
        else:
            R = max(3, int(round((R0 - 1) * q)) + 1); C = max(6 if self.closed else 3, int(round((C0 - 1) * q)) + 1)
            gv, gu = self.uvgrid(R, C)
            P = sample(self.P, gv, gu); W = sample(self.W, gv, gu)
            v, u = np.interp(gv, self.iv, self.cv), np.interp(gu, self.iu, self.cu)
        R, C, _ = P.shape
        T = grid_tris(R, C)
        if self.skip is not None:
            boxes = np.array(self.skip).reshape(-1, 4)
            fi, fj = np.meshgrid(ri[:-1], ci[:-1], indexing='ij')
            drop = np.zeros(fi.shape, bool)
            for a, b, c, d in boxes:
                drop |= (fi >= a) & (fi < b) & (fj >= c) & (fj < d)
            T = T[~np.repeat(drop.ravel(), 2)]
        if self.flip:
            T = T[:, ::-1]
        m = Mesh(P, np.stack([u, v], -1), T, self.mat, self.name, self.chart)
        m.W = W.reshape(-1, 19)
        if self.sway is not None:
            m.sway = self.tex(self.sway[..., None], v, u).ravel()
        m.lowgrid = (P, v, u); m.tint = self.tint
        m.normals()
        return m

    def lining_mesh(self, m, frac, end=0):
        """Inside faces near an open edge, so looking into a hem never shows a hole."""
        P, v, u = m.lowgrid
        R, C, _ = P.shape
        n = max(2, int(round(R * frac)))
        sl = slice(0, n) if end == 0 else slice(R - n, R)
        N = m.nrm.reshape(R, C, 3)[sl]
        b = grid_mesh(P[sl] - N * 0.001, np.stack([u[sl], v[sl]], -1), self.mat, self.name + '_in', self.chart)
        b.orient(-N.reshape(-1, 3))
        b.nrm = -N.reshape(-1, 3); b.W = m.W.reshape(R, C, 19)[sl].reshape(-1, 19)
        b.sway = m.sway.reshape(R, C)[sl].ravel(); b.tint = self.tint
        return b

    def rim_meshes(self, m, thick=0.004, depth=0.02):
        """Turned-in hems that give open edges visible thickness."""
        P, v, u = m.lowgrid
        R, C, _ = P.shape
        W = m.W.reshape(R, C, 19); N = m.nrm.reshape(R, C, 3)
        out = []
        for e in self.rims:
            i, k = (0, 1) if e == 0 else (R - 1, R - 2)
            inward = norm(P[k] - P[i])
            Q = np.stack([P[i], P[i] - N[i] * thick + inward * thick * 0.5, P[i] - N[i] * thick * 1.3 + inward * depth])
            vv = np.clip(v[i] + (0.01 if e == 0 else -0.01) * np.arange(3)[:, None], 0, 1)
            r = grid_mesh(Q, np.stack([np.repeat(u[i:i + 1], 3, 0), vv], -1), self.mat, self.name + '_rim', self.chart)
            r.orient(np.repeat((-inward - N[i])[None], 3, 0).reshape(-1, 3))
            r.W = np.repeat(W[i:i + 1], 3, 0).reshape(-1, 19)
            r.sway = np.tile(m.sway.reshape(R, C)[i], 3)
            r.normals(); r.tint = self.tint; out.append(r)
        return out


def upsample(P, f, closed=True):
    """Catmull-Rom upsampling of a grid by integer factor f."""
    def up(A, wrap):
        n = A.shape[0]
        if wrap:
            A0 = A[:-1]; n0 = n - 1
            idx = lambda i: A0[i % n0]
        else:
            n0 = n - 1
            idx = lambda i: A0_[np.clip(i, 0, n - 1)]
            A0_ = A
        t = np.arange(n0 * f + 1) / f
        i = np.minimum(t.astype(int), n0 - 1); s = (t - i).reshape(-1, *[1] * (A.ndim - 1))
        p0, p1, p2, p3 = idx(i - 1), idx(i), idx(i + 1), idx(i + 2)
        return 0.5 * (2 * p1 + (p2 - p0) * s + (2 * p0 - 5 * p1 + 4 * p2 - p3) * s * s + (3 * p1 - p0 - 3 * p2 + p3) * s ** 3)
    A = up(P, False)
    return up(A.swapaxes(0, 1), closed).swapaxes(0, 1)


class Ctx(dict):
    __getattr__ = dict.get


def pack(charts, S, pad=8):
    """charts: {name: (w, h) in relative units}. Returns {name: (x, y, w, h)} in pixels."""
    area = sum(w * h for w, h in charts.values())
    sc = np.sqrt(S * S * 0.8 / area)
    for _ in range(40):
        items = sorted(((max(16, int(w * sc) // 8 * 8), max(16, int(h * sc) // 8 * 8), n) for n, (w, h) in charts.items()), key=lambda t: -t[1])
        x = y = rowh = 0; out = {}; ok = True
        for w, h, n in items:
            if w + 2 * pad > S: ok = False; break
            if x + w + 2 * pad > S:
                x = 0; y += rowh; rowh = 0
            if y + h + 2 * pad > S: ok = False; break
            out[n] = (x + pad, y + pad, w, h); x += w + 2 * pad; rowh = max(rowh, h + 2 * pad)
        if ok:
            return out
        sc *= 0.96
    raise RuntimeError('pack')


class Occluder:
    def __init__(self, pos, tris, rays=14, dist=0.25):
        self.bvh = BVHTree.FromPolygons([tuple(p) for p in pos.tolist()], [tuple(t) for t in tris.tolist()])
        i = np.arange(rays) + 0.5
        r = np.sqrt(i / rays); a = i * 2.39996
        self.dirs = np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - r * r)], -1)
        self.dist = dist

    def ao(self, P, N, bias=0.004):
        sh = P.shape[:-1]; P = P.reshape(-1, 3); N = N.reshape(-1, 3)
        ref = np.where(np.abs(N[:, 1:2]) < 0.9, [[0, 1.0, 0]], [[1.0, 0, 0]])
        T = norm(np.cross(N, ref)); Bt = np.cross(N, T)
        D = self.dirs[None, :, :1] * T[:, None] + self.dirs[None, :, 1:2] * Bt[:, None] + self.dirs[None, :, 2:] * N[:, None]
        O = (P + N * bias).tolist(); D = D.tolist()
        rc = self.bvh.ray_cast; dist = self.dist; k = len(self.dirs)
        out = np.empty(len(O))
        for i in range(len(O)):
            o = Vector(O[i]); acc = 0.0
            for d in D[i]:
                h = rc(o, d, dist)
                if h[0] is not None:
                    acc += 1 - h[3] / dist
            out[i] = 1 - acc / k
        return out.reshape(sh)


def frames(P, N):
    """Per-texel tangent (+u) and bitangent (toward image top, -v)."""
    du = np.gradient(P, axis=1); dv = np.gradient(P, axis=0)
    T = norm(du - N * (du * N).sum(-1, keepdims=True))
    Bv = np.cross(N, T)
    sgn = np.sign((Bv * -dv).sum(-1, keepdims=True)); sgn[sgn == 0] = 1
    return T, Bv * sgn


def encode(Nh, Nl, T, Bv):
    n = np.stack([(Nh * T).sum(-1), (Nh * Bv).sum(-1), (Nh * Nl).sum(-1)], -1)
    n[..., 2] = np.maximum(n[..., 2], 0.25)
    return norm(n) * 0.5 + 0.5


def perturb(N, T, Bv, h, px, py):
    """Tilt normals by a height field h (metres); px, py metres per texel."""
    gy, gx = np.gradient(h)
    return norm(N - T * (gx / px)[..., None] + Bv * (gy / py)[..., None])


class Atlas:
    def __init__(self, S):
        self.S = S
        self.col = np.zeros((S, S, 4), np.float32); self.col[..., 3] = 1
        self.nrm = np.zeros((S, S, 3), np.float32); self.nrm[:] = (0.5, 0.5, 1)
        self.orm = np.zeros((S, S, 4), np.float32); self.orm[:] = (1, 0.8, 0, 1)

    def put(self, rect, col, nrm, ao, rough, metal=0.0, alpha=1.0, pad=8, mask=1.0):
        x, y, w, h = rect
        f = lambda a: np.broadcast_to(np.asarray(a, np.float32), (h, w))
        C = np.concatenate([np.broadcast_to(col, (h, w, 3)), f(alpha)[..., None]], -1)
        O = np.stack([f(ao), f(rough), f(metal), f(mask)], -1)
        for dst, src in ((self.col, C), (self.nrm, nrm), (self.orm, O)):
            dst[y - pad:y + h + pad, x - pad:x + w + pad] = np.pad(src, ((pad, pad), (pad, pad), (0, 0)), mode='edge')
