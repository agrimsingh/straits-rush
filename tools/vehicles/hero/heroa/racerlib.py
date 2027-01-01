"""Reusable racer pipeline: SDF sculpting, skinning to the shared rig, fur and cloth, export."""
import os
import numpy as np
from scipy import ndimage
from skimage import measure
from geo import *
import pipeline as pl
from pipeline import Scan, noise, hexc

_side = lambda s, k: [(f'clavicle{s}', 'chest', (0.05 * k, 0.78, 0.18)), (f'upperArm{s}', f'clavicle{s}', (0.185 * k, 0.77, 0.18)),
                      (f'foreArm{s}', f'upperArm{s}', (0.263 * k, 0.5567, 0.0534)), (f'hand{s}', f'foreArm{s}', (0.192 * k, 0.582, -0.19)),
                      (f'thigh{s}', 'hips', (0.1 * k, 0.39, 0.14)), (f'shin{s}', f'thigh{s}', (0.1468 * k, 0.4482, -0.253)),
                      (f'foot{s}', f'shin{s}', (0.13 * k, 0.25, -0.6))]
SKELETON = [('root', None, (0, 0.3, 0.15)), ('hips', 'root', (0, 0.4, 0.16)), ('spine', 'hips', (0, 0.53, 0.2)), ('chest', 'spine', (0, 0.67, 0.21)),
            ('neck', 'chest', (0, 0.82, 0.19)), ('head', 'neck', (0, 0.91, 0.17))] + _side('L', -1) + _side('R', 1)
J = {n: A(p) for n, _, p in SKELETON}
GRIP = A((0.17, 0.62, -0.25))
WHEEL_UP = norm((0, 0.8660254, -0.5))
WHEEL_AX = norm((0, 0.5, 0.8660254))


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


class Sculpt:
    """Signed distance sculpt on a voxel grid. Each primitive may carry a bone and a region."""

    def __init__(self, lo, hi, step):
        self.lo, self.step = A(lo), step
        self.shape = np.ceil((A(hi) - self.lo) / step).astype(int) + 1
        self.d = np.full(self.shape, 1.0, np.float32)
        self.prims = []
        self.mirror = False

    def _both(self, fn, bone):
        fn(1, bone)
        if self.mirror:
            fn(-1, bone[:-1] + 'L' if bone and bone.endswith('R') else bone)

    def _apply(self, fn, lo, hi, k, cut, bone, region):
        pad = k + self.step * 3
        i0 = np.maximum(((A(lo) - pad - self.lo) / self.step).astype(int), 0)
        i1 = np.minimum(((A(hi) + pad - self.lo) / self.step).astype(int) + 1, self.shape)
        if (i1 <= i0).any():
            return
        ax = [(self.lo[i] + np.arange(i0[i], i1[i]) * self.step).astype(np.float32) for i in range(3)]
        P = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
        d = fn(P).astype(np.float32)
        sl = tuple(slice(a, b) for a, b in zip(i0, i1))
        self.d[sl] = -smin(-self.d[sl], d, k) if cut else smin(self.d[sl], d, k)
        if not cut and (bone or region):
            self.prims.append((fn, A(lo), A(hi), bone, region))

    def ell(self, c, r, k=0.02, R=None, cut=False, bone=None, region=None):
        def one(s, b):
            C, r_ = A(c) * [s, 1, 1], A(r)
            M = np.eye(3) if R is None else (A(R) if s > 0 else np.diag([-1, 1, 1]) @ A(R) @ np.diag([-1, 1, 1]))
            Mf, Cf, rf = M.astype(np.float32), C.astype(np.float32), r_.astype(np.float32)

            def fn(P):
                q = (P - Cf) @ Mf
                k0 = np.linalg.norm(q / rf, axis=-1); k1 = np.linalg.norm(q / rf ** 2, axis=-1)
                return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
            e = np.sqrt(((M * r_) ** 2).sum(1))
            self._apply(fn, C - e, C + e, k, cut, b, region)
        self._both(one, bone)

    def cone(self, a, b, ra, rb, k=0.02, cut=False, bone=None, region=None, flat=None):
        """Round cone. `flat` = (axis, factor) squashes the section along axis."""
        def one(s, bn):
            a_, b_ = A(a) * [s, 1, 1], A(b) * [s, 1, 1]
            S = np.eye(3)
            if flat is not None:
                ax = norm(A(flat[0]) * [s, 1, 1]); S = np.eye(3) + np.outer(ax, ax) * (1 / flat[1] - 1)
            Sf, af = S.astype(np.float32), a_.astype(np.float32)
            ba = (Sf @ (b_ - a_)).astype(np.float32); L2 = float(ba @ ba) + 1e-12
            sc = flat[1] if flat is not None else 1.0

            def fn(P):
                q = (P - af) @ Sf
                t = np.clip((q @ ba) / L2, 0, 1)
                return (np.linalg.norm(q - t[..., None] * ba, axis=-1) - (ra + (rb - ra) * t)) * (0.5 + 0.5 * sc)
            m = max(ra, rb)
            self._apply(fn, np.minimum(a_, b_) - m, np.maximum(a_, b_) + m, k, cut, bn, region)
        self._both(one, bone)

    def chain(self, pts, radii, k=0.02, bones=None, inner=0.0, bone=None, **kw):
        bones = bones or bone
        for i in range(len(pts) - 1):
            b = bones[min(i, len(bones) - 1)] if isinstance(bones, (list, tuple)) else bones
            self.cone(pts[i], pts[i + 1], radii[i], radii[i + 1], k if i == 0 else inner, bone=b, **kw)

    def sample(self, P):
        return ndimage.map_coordinates(self.d, ((A(P) - self.lo) / self.step).T, order=1, mode='nearest')

    def grad(self, P):
        e = self.step
        return norm(np.stack([self.sample(P + o) - self.sample(P - o) for o in np.eye(3) * e], 1))

    def project(self, P, lift=0.0, it=6):
        P = A(P).copy()
        for _ in range(it):
            P -= self.grad(P) * (self.sample(P) - lift)[:, None]
        return P

    def cast(self, o, d, far=0.6):
        """First surface point along a ray."""
        o, d = A(o), norm(d)
        t = np.arange(0, far, self.step)
        v = self.sample(o + t[:, None] * d)
        hit = np.flatnonzero(v < 0)
        if not len(hit):
            return o + d * far
        i = max(hit[0], 1)
        return o + d * (t[i - 1] + self.step * v[i - 1] / (v[i - 1] - v[i]))

    def exit(self, o, d, far=0.4):
        """Where a ray from inside leaves the surface."""
        o, d = A(o), norm(d)
        t = np.arange(0, far, self.step)
        v = self.sample(o + t[:, None] * d)
        hit = np.flatnonzero(v > 0)
        i = max(hit[0], 1) if len(hit) else len(t) - 1
        return o + d * (t[i - 1] + self.step * np.clip(-v[i - 1] / (v[i] - v[i - 1] + 1e-9), 0, 1))

    def mesh(self):
        v, f, _, _ = measure.marching_cubes(self.d, 0.0, spacing=(self.step,) * 3)
        m = Mesh(v + self.lo, f).outward()
        m.n = self.grad(m.v)
        return m

    def field(self, P, key, soft=0.02):
        """Soft membership of points in each bone (key=3) or region (key=4)."""
        P = A(P).astype(np.float32)
        names = sorted({p[key] for p in self.prims if p[key]})
        D = np.full((len(P), len(names)), 1.0, np.float32)
        for p in self.prims:
            if not p[key]:
                continue
            m = np.all((P > p[1] - 0.15) & (P < p[2] + 0.15), 1)
            if m.any():
                i = names.index(p[key])
                D[m, i] = np.minimum(D[m, i], p[0](P[m]))
        W = np.exp(-(D - D.min(1, keepdims=True)) / soft)
        return names, W / W.sum(1, keepdims=True), D


class Rig:
    def __init__(self):
        self.names = [n for n, _, _ in SKELETON]
        self.extras, self.opts = [], {}

    def bone(self, name, parent, pos, **opt):
        self.names.append(name)
        self.extras.append(dict(name=name, parent=parent, pos=[round(float(x), 5) for x in pos]))
        if opt:
            self.opts[name] = opt

    def rigid(self, name):
        i = self.names.index(name)
        return lambda v: (np.tile(np.array([i, 0, 0, 0], np.uint8), (len(v), 1)), np.tile([1.0, 0, 0, 0], (len(v), 1)))

    def weights(self, sculpt, P, soft=0.025):
        names, W, _ = sculpt.field(P, 3, soft)
        ids = np.array([self.names.index(n) for n in names])
        top = np.argsort(-W, 1)[:, :4]
        w = np.take_along_axis(W, top, 1)
        w[w < 0.02] = 0
        return ids[top].astype(np.uint8), w / w.sum(1, keepdims=True)


def smooth_weights(m, j, w, nb, it=4):
    """Diffuse skin weights over the mesh so joints bend softly."""
    from scipy import sparse
    n = len(m.v)
    D = np.zeros((n, nb), np.float32)
    np.put_along_axis(D, j.astype(int), w.astype(np.float32), 1)
    e = np.concatenate([m.f[:, [0, 1]], m.f[:, [1, 2]], m.f[:, [2, 0]]])
    Adj = sparse.coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr()
    Adj.data[:] = 1
    deg = np.asarray(Adj.sum(1)) + 1e-9
    for _ in range(it):
        D = 0.5 * D + 0.5 * (Adj @ D) / deg
    top = np.argsort(-D, 1)[:, :4]
    w = np.take_along_axis(D, top, 1)
    return top.astype(np.uint8), w / w.sum(1, keepdims=True)


def reduce(m, target, focus=()):
    """Decimate, keeping more triangles near focus spheres (centre, radius, gain)."""
    v = m.v.copy()
    for c, r, g in focus:
        d = m.v - c
        L = np.linalg.norm(d, axis=1, keepdims=True)
        v += d / np.maximum(L, 1e-9) * (g - 1) * np.minimum(L, r) * 1.0
    o = pl.node(dict(cmd='simplify', parts=[(m.f.size, len(v), target * 3)], weights=[0.2, 0.2, 0.2, 0, 0], flags=[], loose=False),
                dict(idx=m.f.astype(np.uint32).ravel(), pos=v.astype(np.float32), attr=np.c_[m.n, np.zeros((len(v), 2))].astype(np.float32)))
    return _pick(m, np.frombuffer(o['idx'], np.uint32).reshape(-1, 3).astype(np.int64))


def _pick(m, f):
    used, inv = np.unique(f, return_inverse=True)
    return Mesh(m.v[used], inv.reshape(-1, 3), m.n[used], m.aux[used])


def split_zones(m, zones):
    """Split a mesh into (submesh, density) by face membership, so key areas get more texels."""
    c = m.v[m.f].mean(1)
    left = np.ones(len(m.f), bool)
    out = []
    for fn, dens in zones:
        k = left & fn(c)
        if k.any():
            out.append((subset(m, k), dens)); left &= ~k
    out.append((subset(m, left), 1.0))
    return out


def strands(p, flow, across=400, along=40, octaves=2):
    """Noise stretched along a flow direction: fur strands."""
    f = norm(flow)
    M = frame(f)
    q = p @ M
    return noise(q * [across, across, along], 1.0, octaves)


def folds(p, centre, axis, radius, freq=90, seed=0.0):
    """Compression folds around a joint, running across `axis`."""
    d = p - centre
    ax = norm(axis)
    t = d @ ax
    fall = np.exp(-(np.linalg.norm(d, axis=1) / radius) ** 2)
    warp = noise(p + seed, 14, 2)
    ph = t * freq + warp * 5 + seed
    w = np.sin(ph)
    return (np.sign(w) * np.abs(w) ** 0.7) * fall * smooth(-0.6, 0.3, noise(p + seed + 3, 10, 1))


def racer_surf(p, M):
    return [M.metal, M.gloss, 0.0, 0.0]


def export_racer(asset, maps, out, rig, material, budgets=(45000, 20000, 4800, 1150)):
    lods = [pl.assemble(asset, pl.lod_faces(asset, lv, t), racer_surf) for lv, t in ((1, budgets[1]), (2, budgets[2]), (3, budgets[3]), (0, budgets[0]))]
    c = np.concatenate
    tex = [pl.webp(c([maps['col'], maps['fuzz']], -1), 86, 50), pl.webp(c([maps['nrm'], maps['rough'], maps['ao']], -1), 82, 50)]
    head = dict(id=asset.id, bones=rig.extras, boneCount=len(rig.names), res=asset.res, rig=rig.opts, material=material)
    return pl.write(os.path.join(out, f'{asset.id}-racer.bin'), b'CRT1', head, lods, tex, tangents_on=False)


_FUR = {}


def fur_tile(n=512, count=9000, length=40, seed=1):
    """Tileable field of overlapping hair strokes running along +v. Returns (height, tone)."""
    key = (n, count, length, seed)
    if key in _FUR:
        return _FUR[key]
    rng = np.random.default_rng(seed)
    x0, y0 = rng.random((2, count)) * n
    L = length * (0.6 + 0.8 * rng.random(count))
    bend = rng.normal(0, 0.12, count)
    tone = rng.normal(0, 1, count)
    # Clumps pull neighbouring hairs together.
    cl = ndimage.gaussian_filter(rng.normal(size=(n, n)), 10, mode='wrap')
    gx = ndimage.sobel(cl, 1); gx /= gx.std() + 1e-9
    pull = gx[y0.astype(int) % n, x0.astype(int) % n]
    Hh, Tt = np.zeros(n * n), np.zeros(n * n)
    steps = int(length * 1.5)
    for i in range(steps):
        t = i / steps
        x = (x0 + (bend * L + pull * 5) * t * t).astype(int) % n
        y = (y0 + L * t).astype(int) % n
        k = y * n + x
        np.add.at(Hh, k, 0.3 + t)
        np.add.at(Tt, k, tone)
    Hh = ndimage.gaussian_filter(Hh.reshape(n, n), 0.7, mode='wrap')
    Tt = ndimage.gaussian_filter(Tt.reshape(n, n), 0.7, mode='wrap')
    z = lambda a: np.clip((a - a.mean()) / a.std(), -3, 3) / 2.5
    _FUR[key] = np.stack([z(Hh), z(Tt)], -1).astype(np.float32)
    return _FUR[key]


def fur(p, n, flow, size=0.12, **kw):
    """Sample hair strokes flowing along `flow`. Returns (height, tone) per point."""
    T = fur_tile(**kw)
    f = norm(flow)
    a = norm(np.cross(f, (0.31, 0.83, 0.46))); b = np.cross(f, a)
    u, v, w = p @ a, p @ f, p @ b
    wa = np.abs(n @ a) ** 3; wb = np.abs(n @ b) ** 3
    s = wa + wb + 1e-6
    out = np.zeros((len(p), 2))
    N = T.shape[0]
    for c, wt, o in ((w, wa, 0.0), (u, wb, 0.37)):
        co = np.stack([v / size * N, (c / size + o) * N])
        for i in range(2):
            out[:, i] += ndimage.map_coordinates(T[:, :, i], co, order=1, mode='grid-wrap') * wt / s
    return out[:, 0], out[:, 1]
