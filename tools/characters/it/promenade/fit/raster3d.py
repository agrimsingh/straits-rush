"""Small z-buffer rasteriser for baking visibility and previewing fitted bodies."""
import os, subprocess, tempfile
import numpy as np
from scipy.sparse import coo_matrix


def raster(P, T, W, H):
    """P: (n, 3) pixel x, y and depth (larger is nearer). Returns triangle id and barycentrics per pixel."""
    zb = np.full((H, W), -1e9, np.float32); tid = -np.ones((H, W), np.int32); bc = np.zeros((H, W, 2), np.float32)
    A = P[T]
    lo = np.maximum(np.floor(A[..., :2].min(1)).astype(int), 0); hi = np.minimum(np.ceil(A[..., :2].max(1)).astype(int), [W - 1, H - 1])
    for i in range(len(T)):
        x0, y0 = lo[i]; x1, y1 = hi[i]
        if x1 < x0 or y1 < y0: continue
        (ax, ay, az), (bx, by, bz), (cx, cy, cz) = A[i]
        den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-9: continue
        yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1]
        w0 = ((by - cy) * (xx - cx) + (cx - bx) * (yy - cy)) / den
        w1 = ((cy - ay) * (xx - cx) + (ax - cx) * (yy - cy)) / den
        w2 = 1 - w0 - w1
        z = w0 * az + w1 * bz + w2 * cz
        sub = zb[y0:y1 + 1, x0:x1 + 1]
        m = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4) & (z > sub)
        if m.any():
            sub[m] = z[m]; tid[y0:y1 + 1, x0:x1 + 1][m] = i
            b = bc[y0:y1 + 1, x0:x1 + 1]; b[m] = np.stack([w0[m], w1[m]], 1)
    return tid, bc, zb


def interp(attr, T, tid, bc):
    m = tid >= 0
    a = attr[T[tid[m]]]
    w = np.concatenate([bc[m], 1 - bc[m].sum(1, keepdims=True)], 1)
    out = np.zeros(tid.shape + attr.shape[1:], np.float32)
    out[m] = np.einsum('nk,nk...->n...', w, a)
    return out


def normals(V, T):
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    N = np.zeros_like(V)
    for i in range(3): np.add.at(N, T[:, i], fn)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)


def ortho(V, yaw, W, H, ppm, foot=10):
    c, s = np.cos(yaw), np.sin(yaw)
    u = V[:, 0] * c + V[:, 2] * s; d = -V[:, 0] * s + V[:, 2] * c
    return np.stack([W / 2 + u * ppm, H - foot - V[:, 1] * ppm, d], 1)


def smooth(V, T, it=4, lam=0.5, mu=-0.53):
    """Taubin smoothing."""
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    A = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(len(V),) * 2).tocsr()
    A.data[:] = 1; deg = np.asarray(A.sum(1))
    for _ in range(it):
        for f in (lam, mu): V = V + f * ((A @ V) / deg - V)
    return V


def reduce(V, T, target, err=0.02):
    """Fewer triangles over the same vertices."""
    exe = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'simplify.mjs')
    with tempfile.TemporaryDirectory() as d:
        a, b = os.path.join(d, 'a'), os.path.join(d, 'b')
        open(a, 'wb').write(V.astype(np.float32).tobytes() + T.astype(np.uint32).tobytes())
        subprocess.run(['node', exe, a, b, str(len(V)), str(T.size), str(target * 3), str(err)], check=True)
        return np.fromfile(b, np.uint32).reshape(-1, 3).astype(np.int64)


def simplify(V, T, target, err=0.02):
    T2 = reduce(V, T, target, err)
    used, inv = np.unique(T2, return_inverse=True)
    return V[used], inv.reshape(-1, 3)
