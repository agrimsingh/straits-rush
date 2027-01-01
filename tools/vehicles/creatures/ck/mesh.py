"""Meshing, decimation and mesh utilities."""
import json, os, subprocess, tempfile
from dataclasses import dataclass, field
import numpy as np
from scipy import sparse
from skimage.measure import marching_cubes

from . import kernel as K
from .sculpt import norm

HERE = os.path.dirname(os.path.abspath(__file__))


@dataclass
class Mesh:
    v: np.ndarray                      # (n,3)
    f: np.ndarray                      # (m,3)
    n: np.ndarray = None               # (n,3)
    uv: np.ndarray = None              # (n,2) local 0..1 for explicit parts; atlas uv after packing
    attrs: dict = field(default_factory=dict)   # name -> (n,c)

    def normals(self):
        if self.n is None:
            self.n = vertex_normals(self.v, self.f)
        return self.n

    def copy(self):
        c = lambda a: None if a is None else a.copy()
        return Mesh(self.v.copy(), self.f.copy(), c(self.n), c(self.uv), {k: a.copy() for k, a in self.attrs.items()})

    def transform(self, R=None, t=(0, 0, 0), s=1.0):
        R = np.eye(3) if R is None else np.asarray(R, float)
        self.v = (self.v * s) @ R.T + np.asarray(t, float)
        if self.n is not None:
            self.n = norm(self.n @ R.T)
        if np.linalg.det(R) < 0:
            self.f = self.f[:, ::-1].copy()
        return self

    def mirrored(self):
        return self.copy().transform(np.diag([-1.0, 1, 1]))

    def take(self, idx, f):
        c = lambda a: None if a is None else a[idx]
        return Mesh(self.v[idx], f, c(self.n), c(self.uv), {k: a[idx] for k, a in self.attrs.items()})

    def area(self):
        a, b, c = (self.v[self.f[:, i]] for i in range(3))
        return float(0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1).sum())


def merge(meshes):
    meshes = [m for m in meshes if m is not None and len(m.f)]
    off = np.cumsum([0] + [len(m.v) for m in meshes])
    out = Mesh(np.concatenate([m.v for m in meshes]), np.concatenate([m.f + o for m, o in zip(meshes, off)]),
               np.concatenate([m.normals() for m in meshes]))
    if all(m.uv is not None for m in meshes):
        out.uv = np.concatenate([m.uv for m in meshes])
    for k in meshes[0].attrs:
        out.attrs[k] = np.concatenate([m.attrs[k] for m in meshes])
    return out


def vertex_normals(v, f):
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    n = np.zeros_like(v)
    for i in range(3):
        for c in range(3):
            n[:, c] += np.bincount(f[:, i], fn[:, c], len(v))
    return norm(n)


def adjacency(n, f):
    i = np.concatenate([f[:, 0], f[:, 1], f[:, 2], f[:, 1], f[:, 2], f[:, 0]])
    j = np.concatenate([f[:, 1], f[:, 2], f[:, 0], f[:, 0], f[:, 1], f[:, 2]])
    A = sparse.coo_matrix((np.ones(len(i)), (i, j)), shape=(n, n)).tocsr()
    A.data[:] = 1
    return A


def smooth_field(X, A, iters=10, lam=0.5):
    D = np.asarray(A.sum(1)).ravel()
    W = sparse.diags(1 / np.maximum(D, 1)) @ A
    for _ in range(iters):
        X = (1 - lam) * X + lam * (W @ X)
    return X


def axis_samples(lo, hi, step, zones=()):
    """Rectilinear samples, finer inside zones [(a, b, fine)]."""
    fine = min([step] + [z[2] for z in zones])
    g = np.arange(lo, hi + fine, fine / 2)
    s = np.full(len(g), step)
    for a, b, fs in zones:
        d = np.maximum(np.maximum(a - g, g - b), 0)
        ramp = max(fs * 12, 0.02)
        t = np.clip(d / ramp, 0, 1)
        s = np.minimum(s, fs + (step - fs) * t)
    out = [lo]
    while out[-1] < hi:
        i = min(int((out[-1] - lo) / (fine / 2)), len(s) - 1)
        out.append(out[-1] + s[i])
    out.append(out[-1] + s[-1])
    return np.array(out)


def mesh_sculpt(sc, step=0.004, refine=(), bounds=None, relax=3):
    """Watertight isosurface. refine = [(lo, hi, fine_step), ...] in kart space."""
    lo, hi = bounds if bounds is not None else sc.bounds
    lo, hi = np.asarray(lo) - 3 * step, np.asarray(hi) + 3 * step
    ax = [axis_samples(lo[i], hi[i], step, [(r[0][i], r[1][i], r[2]) for r in refine]) for i in range(3)]
    O, N = sc.compile()
    vol = K.eval_grid(O, N, len(O), ax[0], ax[1], ax[2], 0.03, 6)
    vol[0] = vol[-1] = vol[:, 0] = vol[:, -1] = vol[:, :, 0] = vol[:, :, -1] = 1.0
    vi, f, _, _ = marching_cubes(vol, 0.0)
    v = np.stack([np.interp(vi[:, i], np.arange(len(ax[i])), ax[i]) for i in range(3)], 1)
    f = f.astype(np.int64)
    m = clean(Mesh(v, f))
    # orient outward
    idx = np.random.default_rng(0).choice(len(m.v), min(500, len(m.v)), replace=False)
    if (np.sum(m.normals()[idx] * sc.grad(m.v[idx], margin=0.05), 1)).mean() < 0:
        m.f = m.f[:, ::-1].copy()
    A = adjacency(len(m.v), m.f)
    finest = min([step] + [r[2] for r in refine])
    for _ in range(relax):
        m.v = smooth_field(m.v, A, 1, 0.5)
        d = sc.dist(m.v)
        g = sc.grad(m.v, h=finest * 0.5)
        m.v = m.v - g * np.clip(d, -step, step)[:, None] * 0.8
    m.n = vertex_normals(m.v, m.f)
    return m


def clean(m, min_faces=40):
    f = m.f[(m.f[:, 0] != m.f[:, 1]) & (m.f[:, 1] != m.f[:, 2]) & (m.f[:, 0] != m.f[:, 2])]
    A = adjacency(len(m.v), f)
    _, lab = sparse.csgraph.connected_components(A, directed=False)
    cnt = np.bincount(lab[f[:, 0]])
    f = f[cnt[lab[f[:, 0]]] >= min(min_faces, cnt.max())]
    return compact(Mesh(m.v, f))


def compact(m):
    used, inv = np.unique(m.f, return_inverse=True)
    return m.take(used, inv.reshape(-1, 3))


def node_call(cmd, arrays, **args):
    """Run a meshoptimizer job from meshopt.mjs."""
    with tempfile.TemporaryDirectory() as d:
        meta = dict(cmd=cmd, args=args, arrays={})
        for k, a in arrays.items():
            a.tofile(os.path.join(d, k))
            meta['arrays'][k] = [str(a.dtype), list(a.shape)]
        json.dump(meta, open(os.path.join(d, 'in.json'), 'w'))
        subprocess.run(['node', os.path.join(HERE, '..', 'meshopt.mjs'), d], check=True)
        out = json.load(open(os.path.join(d, 'out.json')))
        return {k: np.fromfile(os.path.join(d, 'o_' + k), dtype=dt) for k, dt in out.items()}


def simplify(m, target, focus=()):
    """Quadric decimation to `target` triangles. focus = [(centre, radius, gain)] inflates local
    space so those regions keep more triangles."""
    if len(m.f) <= target:
        return m
    idx = m.f.astype(np.uint32).ravel()
    P = m.v.copy()
    for c, r, gain in focus:
        c = np.asarray(c, float)
        d = P - c
        dist = np.linalg.norm(d, axis=1)
        # monotone radial remap: slope `gain` inside r, 1 outside
        nd = np.where(dist < r, dist * gain, r * gain + (dist - r))
        P = c + d * (nd / np.maximum(dist, 1e-9))[:, None]
    arrays = dict(idx=idx, pos=P.astype(np.float32))
    o = node_call('simplify', arrays, target=int(target) * 3, flags=['Regularize'])
    f = o['idx'].astype(np.int64).reshape(-1, 3)
    return compact(Mesh(m.v, f))


def simplify_zoned(m, target, zones=()):
    """Like simplify, but each zone (centre, radius, share) receives `share` of the triangles."""
    if not zones or len(m.f) <= target:
        return simplify(m, target)
    pre = simplify(m, min(len(m.f), target * 3), [(c, r, 3.0) for c, r, _ in zones])
    cen = pre.v[pre.f].mean(1)
    lab = np.full(len(pre.f), -1)
    for i, (c, r, _) in enumerate(zones):
        lab[np.linalg.norm(cen - c, axis=1) < r] = i
    if len(np.unique(lab)) < 2:
        return simplify(pre, target)
    pos = pre.v.astype(np.float32)
    shares = {i: z[2] for i, z in enumerate(zones) if (lab == i).any()}
    tot = sum(shares.values())
    shares[-1] = max(1 - tot, 0.1) if (lab == -1).any() else 0
    tot = sum(shares.values())
    out = []
    for i, sh in shares.items():
        if sh <= 0:
            continue
        sub = pre.f[lab == i]
        if len(sub) <= int(target * sh / tot):
            out.append(sub)
            continue
        o = node_call('simplify', dict(idx=sub.astype(np.uint32).ravel(), pos=pos), target=int(target * sh / tot) * 3, flags=['LockBorder'])
        out.append(o['idx'].astype(np.int64).reshape(-1, 3))
    return compact(Mesh(pre.v, np.concatenate(out)))
