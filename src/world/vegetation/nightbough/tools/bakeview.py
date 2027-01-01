"""Bake occlusion into modelled foliage and render it orthographically."""
import math
import numpy as np
import cv2
from scipy import ndimage as ndi
from common import raster, unit, Density, UP, LW


def occlude(geo, cell=0.08, k=0.9, reach=3.0):
    P, A, G = geo.done()
    C = np.concatenate([c for c, _ in geo.leaves]); ar = np.concatenate([a for _, a in geo.leaves])
    D = Density(C, ar, cell)
    # One sample per triangle is plenty; share it over the triangle.
    ctr = P.mean(1)
    # Leaves share six or two triangles; sampling every triangle is cheap enough in C.
    v, b = D.vis(ctr, k, reach=reach)
    A = A.copy(); A[..., 7] = v[:, None]
    return P, A, G, D


def view(yaw, pitch):
    """Camera basis (right, up, forward). yaw 0 looks along -Z so +X points right."""
    cy, sy, cp, sp = math.cos(yaw), math.sin(yaw), math.cos(pitch), math.sin(pitch)
    f = np.array([-sy * cp, -sp, -cy * cp])
    r = unit(np.cross(f, UP)); u = np.cross(r, f)
    return r, u, f


def render(P, A, basis, centre, size, px, ss=2):
    """Orthographic render of a square `size` metres across. Returns albedo, alpha, normal (view space), exposure, depth, leaf."""
    r, u, f = basis
    n = px * ss
    Q = P - centre
    X = (Q @ r / size + 0.5) * n; Y = (0.5 - Q @ u / size) * n; Zc = Q @ f
    N = A[..., 3:6]
    nv = np.stack([N @ r, N @ u, -(N @ f)], -1)
    # Leaves are two-sided.
    flip = np.where(nv[..., 2:].mean(1, keepdims=True) < 0, -1.0, 1.0)
    nv = nv * np.where(A[..., 6:7] > 0.5, flip, 1)
    V = np.concatenate([np.stack([X, Y, Zc], -1), A[..., :3], nv, A[..., 6:8]], -1)
    Z, O = raster(V, n, n)
    m = (Z < 1e8).astype(np.float32)
    # Cavity: leaves lying behind their neighbours are darker.
    mpp = size / n
    zf = np.where(m > 0, Z, 0)
    sig = max(1.0, 0.12 / mpp)
    wsum = cv2.GaussianBlur(m, (0, 0), sig)
    zm = cv2.GaussianBlur(zf, (0, 0), sig) / np.maximum(wsum, 1e-3)
    cav = np.clip(1 - np.maximum(zf - zm, 0) / 0.35, 0.45, 1.0) * m
    O = np.concatenate([O * m[..., None], (cav * 1)[..., None], zf[..., None]], -1)
    def down(x): return cv2.resize(x, (px, px), interpolation=cv2.INTER_AREA)
    a = down(m)
    O = np.concatenate([down(np.ascontiguousarray(O[..., i:i + 4])) for i in range(0, 8, 4)] + [down(np.ascontiguousarray(np.dstack([O[..., 8:], m, m])))], -1)
    O = O / np.maximum(a, 1e-4)[..., None]
    return dict(col=O[..., :3], nrm=unit(O[..., 3:6]), leaf=O[..., 6], vis=O[..., 7], cav=O[..., 8], z=O[..., 9], a=a)


def skylight(P, A, dirs=((0.25, 1, 0.45), (-0.35, 1, 0.3), (0.0, 1, -0.1)), px=384, soft=0.5):
    """Share of overhead light reaching each triangle, from shadow maps cast through the bough itself."""
    ctr = P.mean(1)
    acc = np.zeros(len(P))
    for d in dirs:
        f = -unit(d); r = unit(np.cross(f, [0.01, 0, 1.0])); u = np.cross(r, f)
        x, y, z = P @ r, P @ u, P @ f
        lo = np.array([x.min(), y.min()]); size = max(np.ptp(x), np.ptp(y)) * 1.02
        X = (x - lo[0]) / size * px; Y = (y - lo[1]) / size * px
        Z, _ = raster(np.stack([X, Y, z], -1), px, px)
        Z = np.where(Z > 1e8, z.max() + 1, Z)
        Z = cv2.blur(Z, (5, 5))
        ix = np.clip(X.mean(1).astype(int), 0, px - 1); iy = np.clip(Y.mean(1).astype(int), 0, px - 1)
        acc += np.exp(-np.maximum(z.mean(1) - Z[iy, ix], 0) / soft)
    return acc / len(dirs)
