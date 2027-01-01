"""Adds a sampled-volume primitive to the creature pipeline's distance kernel for this build only.

The carapace is far easier to shape from a traced outline and height maps than from stock primitives.
"""
import math
import numpy as np
from numba import njit, prange
from scipy import ndimage
from ck import kernel as K
from ck.sculpt import Sculpt

K_VOL = 7
_vols = []      # (data, lo, step)
_state = {'V': np.zeros(1, np.float32), 'T': np.zeros((1, 8))}


def add_volume(data, lo, step):
    _vols.append((np.asarray(data, np.float32), np.asarray(lo, float), float(step)))
    T, off = [], 0
    for d, l, s in _vols:
        T.append([off, *d.shape, *l, s]); off += d.size
    _state['V'] = np.concatenate([d.ravel() for d, _, _ in _vols])
    _state['T'] = np.array(T, float)
    return len(_vols) - 1


def resample(fn, lo, hi, step, exact=True):
    """Sample fn(P)->d over a box. `exact` redistances the result so uneven estimators mesh cleanly."""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    ax = [lo[i] + step * np.arange(n[i]) for i in range(3)]
    d = np.empty(n, np.float32)
    X, Y = np.meshgrid(ax[0], ax[1], indexing='ij')
    for k in range(n[2]):
        d[:, :, k] = fn(np.c_[X.ravel(), Y.ravel(), np.full(X.size, ax[2][k])]).reshape(X.shape)
    if exact:
        ins = d < 0
        e = (ndimage.distance_transform_edt(~ins) - ndimage.distance_transform_edt(ins)).astype(np.float32) * step
        e = ndimage.gaussian_filter(e, 1.0)
        w = np.clip((np.abs(e) - 2 * step) / (3 * step), 0, 1)
        d = d * (1 - w) + e * w
    return add_volume(d, lo, step)


@njit(cache=True, fastmath=True)
def vol_eval(V, T, i, x, y, z):
    o = int(T[i, 0]); nx = int(T[i, 1]); ny = int(T[i, 2]); nz = int(T[i, 3]); s = T[i, 7]
    fx = (x - T[i, 4]) / s; fy = (y - T[i, 5]) / s; fz = (z - T[i, 6]) / s
    cx = min(max(fx, 0.0), nx - 1.001); cy = min(max(fy, 0.0), ny - 1.001); cz = min(max(fz, 0.0), nz - 1.001)
    a = int(cx); b = int(cy); c = int(cz)
    u = fx - a; v = fy - b; w = fz - c
    sz = nz; sx = ny * nz
    p = o + a * sx + b * sz + c
    d00 = V[p] * (1 - w) + V[p + 1] * w
    d01 = V[p + sz] * (1 - w) + V[p + sz + 1] * w
    d10 = V[p + sx] * (1 - w) + V[p + sx + 1] * w
    d11 = V[p + sx + sz] * (1 - w) + V[p + sx + sz + 1] * w
    d = (d00 * (1 - v) + d01 * v) * (1 - u) + (d10 * (1 - v) + d11 * v) * u
    ex = (fx - cx) * s; ey = (fy - cy) * s; ez = (fz - cz) * s
    return d + math.sqrt(ex * ex + ey * ey + ez * ez)


@njit(cache=True, fastmath=True)
def shape(O, N, V, T, o, x, y, z):
    if int(O[o, 0]) != 7:
        return K.shape_eval(O, N, o, x, y, z)[0]
    if O[o, 3] > 0.5:
        x = abs(x)
    dx = x - O[o, 4]; dy = y - O[o, 5]; dz = z - O[o, 6]
    lx = O[o, 7] * dx + O[o, 8] * dy + O[o, 9] * dz
    ly = O[o, 10] * dx + O[o, 11] * dy + O[o, 12] * dz
    lz = O[o, 13] * dx + O[o, 14] * dy + O[o, 15] * dz
    s = O[o, 17]
    return vol_eval(V, T, int(O[o, 16]), lx / s, ly / s, lz / s) * s - O[o, 28]


@njit(cache=True, fastmath=True)
def prog(O, N, V, T, nops, x, y, z, m, st):
    sp = 0; d = 1e3; o = 0
    while o < nops:
        kind = int(O[o, 0]); mode = int(O[o, 1]); k = O[o, 2]
        if kind == 4:
            if (mode == 0 or mode == 1) and K.outside(O, o, x, y, z, m + k):
                o = int(O[o, 16]) + 1
                continue
            st[sp] = d; sp += 1; d = 1e3
        elif kind == 5:
            sp -= 1
            d = K.combine(st[sp], d - O[o, 28], mode, k)
        elif mode >= 3:
            d = K.combine(d, O[o, 16], mode, k)
        elif not ((mode == 0 or mode == 1) and K.outside(O, o, x, y, z, m + k)):
            d = K.combine(d, shape(O, N, V, T, o, x, y, z), mode, k)
        o += 1
    return d


@njit(cache=True, fastmath=True, parallel=True)
def _points(O, N, V, T, n, P, m):
    out = np.empty(P.shape[0])
    for c in prange(64):
        st = np.empty(10)
        for i in range(c * P.shape[0] // 64, (c + 1) * P.shape[0] // 64):
            out[i] = prog(O, N, V, T, n, P[i, 0], P[i, 1], P[i, 2], m, st)
    return out


@njit(cache=True, fastmath=True, parallel=True)
def _grad(O, N, V, T, n, P, h, m):
    out = np.empty((P.shape[0], 3))
    for q in prange(64):
        st = np.empty(10)
        for i in range(q * P.shape[0] // 64, (q + 1) * P.shape[0] // 64):
            x, y, z = P[i, 0], P[i, 1], P[i, 2]
            a = prog(O, N, V, T, n, x + h, y - h, z - h, m, st)
            b = prog(O, N, V, T, n, x - h, y - h, z + h, m, st)
            c = prog(O, N, V, T, n, x - h, y + h, z - h, m, st)
            d = prog(O, N, V, T, n, x + h, y + h, z + h, m, st)
            gx, gy, gz = a - b - c + d, -a - b + c + d, -a + b - c + d
            L = math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-20
            out[i, 0] = gx / L; out[i, 1] = gy / L; out[i, 2] = gz / L
    return out


@njit(cache=True, fastmath=True, parallel=True)
def _shapes(O, N, V, T, ids, grp, P, m):
    out = np.full((P.shape[0], ids.shape[0]), 1e3, np.float32)
    for c in prange(64):
        for i in range(c * P.shape[0] // 64, (c + 1) * P.shape[0] // 64):
            x, y, z = P[i, 0], P[i, 1], P[i, 2]
            for j in range(ids.shape[0]):
                o = ids[j]
                if not K.outside(O, o, x, y, z, m):
                    d = shape(O, N, V, T, o, x, y, z)
                    if grp[j] >= 0:
                        g = grp[j]; e = int(O[g, 16])
                        for q in range(g + 1, e):
                            if q > o and int(O[q, 1]) == 2 and int(O[q, 0]) != 4 and int(O[q, 0]) != 5:
                                d = max(d, shape(O, N, V, T, q, x, y, z))
                        d -= O[e, 28]
                    out[i, j] = d
    return out


@njit(cache=True, fastmath=True, parallel=True)
def _grid(O, N, V, T, n, xs, ys, zs, m, B):
    nx, ny, nz = xs.shape[0], ys.shape[0], zs.shape[0]
    out = np.empty((nx, ny, nz), np.float32)
    nbx = (nx + B - 1) // B
    for bi in prange(nbx):
        st = np.empty(10)
        i0 = bi * B; i1 = min(i0 + B, nx) - 1
        for j0 in range(0, ny, B):
            j1 = min(j0 + B, ny) - 1
            for k0 in range(0, nz, B):
                k1 = min(k0 + B, nz) - 1
                r = 0.5 * math.sqrt((xs[i1] - xs[i0]) ** 2 + (ys[j1] - ys[j0]) ** 2 + (zs[k1] - zs[k0]) ** 2)
                dc = prog(O, N, V, T, n, 0.5 * (xs[i0] + xs[i1]), 0.5 * (ys[j0] + ys[j1]), 0.5 * (zs[k0] + zs[k1]), m, st)
                far = abs(dc) > 2.2 * r + 0.004
                for i in range(i0, i1 + 1):
                    for j in range(j0, j1 + 1):
                        for k in range(k0, k1 + 1):
                            out[i, j, k] = dc if far else prog(O, N, V, T, n, xs[i], ys[j], zs[k], m, st)
    return out


@njit(cache=True, fastmath=True, parallel=True)
def _march(O, N, V, T, n, A, D, tmax):
    out = np.full(A.shape[0], tmax)
    for c in prange(64):
        st = np.empty(10)
        for i in range(c * A.shape[0] // 64, (c + 1) * A.shape[0] // 64):
            t = 0.0
            for _ in range(600):
                d = prog(O, N, V, T, n, A[i, 0] + D[i, 0] * t, A[i, 1] + D[i, 1] * t, A[i, 2] + D[i, 2] * t, 0.03, st)
                if d < 2e-5:
                    out[i] = t
                    break
                t += min(d * 0.8, 0.02)
                if t > tmax:
                    break
    return out


def _vt():
    return _state['V'], _state['T']


K.eval_points = lambda O, N, n, P, m: _points(O, N, *_vt(), n, P, m)
K.eval_grad = lambda O, N, n, P, h, m: _grad(O, N, *_vt(), n, P, h, m)
K.eval_shapes = lambda O, N, ids, grp, P, m: (_shapes(O, N, *_vt(), ids, grp, P, m), np.zeros((len(P), len(ids)), np.float32))
K.eval_grid = lambda O, N, n, xs, ys, zs, m, B: _grid(O, N, *_vt(), n, np.asarray(xs, float), np.asarray(ys, float), np.asarray(zs, float), m, B)
K.march = lambda O, N, n, A, D, t: _march(O, N, *_vt(), n, A, D, t)


def volume(sc, vid, k=0.0, cut=False, mirror=None, **kw):
    """Place a volume whose samples are in the active frame's units."""
    d, lo, s = _vols[vid]
    hi = lo + s * (np.array(d.shape) - 1)
    f = sc.frame
    C = np.array([[a, b, c] for a in (lo[0], hi[0]) for b in (lo[1], hi[1]) for c in (lo[2], hi[2])])
    C = f.p(C)
    mode = sc._mode(cut)
    op = sc._op(K_VOL, mode, k, mirror, C.min(0), C.max(0))
    op[4:7] = f.o
    op[7:16] = f.M.T.ravel()
    op[16], op[17] = vid, f.s
    return sc._emit(op, kw, additive=mode == 0)


_bounds = Sculpt.bounds.fget


def _vol_bounds(self):
    lo, hi = _bounds(self)
    for o in self.ops:
        if int(o[0]) == K_VOL and o[1] == 0:
            a, b = o[22:25].copy(), o[25:28].copy()
            if o[3] > 0.5:
                a[0] = min(a[0], -b[0])
            lo, hi = np.minimum(lo, a - o[2]), np.maximum(hi, b + o[2])
    return lo, hi


Sculpt.bounds = property(_vol_bounds)
