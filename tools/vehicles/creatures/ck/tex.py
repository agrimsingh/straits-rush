"""Noise, rasterisation into texture space, and strand/scale stamping kernels."""
import math
import numpy as np
from numba import njit, prange


@njit(cache=True, inline='always')
def hash3(x, y, z, seed):
    h = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791) ^ (seed * 2654435761)
    h = h & 0xffffffff
    h = ((h ^ (h >> 16)) * 0x45d9f3b) & 0xffffffff
    h = ((h ^ (h >> 16)) * 0x45d9f3b) & 0xffffffff
    h = h ^ (h >> 16)
    return (h & 0xffffff) / 16777216.0


@njit(cache=True)
def vnoise(x, y, z, seed):
    fx, fy, fz = math.floor(x), math.floor(y), math.floor(z)
    i, j, k = int(fx), int(fy), int(fz)
    u, v, w = x - fx, y - fy, z - fz
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w)
    a = hash3(i, j, k, seed) * (1 - u) + hash3(i + 1, j, k, seed) * u
    b = hash3(i, j + 1, k, seed) * (1 - u) + hash3(i + 1, j + 1, k, seed) * u
    c = hash3(i, j, k + 1, seed) * (1 - u) + hash3(i + 1, j, k + 1, seed) * u
    d = hash3(i, j + 1, k + 1, seed) * (1 - u) + hash3(i + 1, j + 1, k + 1, seed) * u
    return (a * (1 - v) + b * v) * (1 - w) + (c * (1 - v) + d * v) * w


@njit(cache=True, parallel=True)
def _fbm(P, freq, octaves, seed, ridge):
    out = np.zeros(P.shape[0])
    for i in prange(P.shape[0]):
        x, y, z = P[i, 0] * freq + 31.7, P[i, 1] * freq + 17.3, P[i, 2] * freq + 5.1
        amp, tot, s = 1.0, 0.0, 0.0
        for o in range(octaves):
            n = vnoise(x, y, z, seed + o * 17)
            if ridge:
                n = 1 - abs(2 * n - 1)
            s += n * amp; tot += amp; amp *= 0.5
            x, y, z = (x * 0.8 + z * 0.6) * 2.03, y * 2.01 + 3.3, (z * 0.8 - x * 0.6) * 2.03
        out[i] = s / tot
    return out


def fbm(P, size, octaves=3, seed=0, ridge=False):
    """0..1 fractal noise with feature size in the units of P."""
    return _fbm(np.ascontiguousarray(P, float), 1.0 / size, octaves, seed, ridge)


@njit(cache=True, parallel=True)
def _cells(P, freq, seed):
    out = np.zeros((P.shape[0], 3))
    for i in prange(P.shape[0]):
        x, y, z = P[i, 0] * freq + 50, P[i, 1] * freq + 50, P[i, 2] * freq + 50
        ci, cj, ck = int(math.floor(x)), int(math.floor(y)), int(math.floor(z))
        d1, d2, idv = 9.0, 9.0, 0.0
        for a in range(ci - 1, ci + 2):
            for b in range(cj - 1, cj + 2):
                for c in range(ck - 1, ck + 2):
                    px = a + hash3(a, b, c, seed); py = b + hash3(a, b, c, seed + 101); pz = c + hash3(a, b, c, seed + 202)
                    d = math.sqrt((px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2)
                    if d < d1:
                        d2 = d1; d1 = d; idv = hash3(a, b, c, seed + 303)
                    elif d < d2:
                        d2 = d
        out[i, 0], out[i, 1], out[i, 2] = d1, d2, idv
    return out


def cells(P, size, seed=0):
    """Worley cells: (F1, F2, random id), distances in cell units."""
    return _cells(np.ascontiguousarray(P, float), 1.0 / size, seed)


def sstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


@njit(cache=True)
def raster_uv(UV, F, res):
    tri = np.full((res, res), -1, np.int32)
    bary = np.zeros((res, res, 3), np.float32)
    for pass_ in range(2):
        eps = 0.0 if pass_ == 0 else 0.7
        for i in range(F.shape[0]):
            ax, ay = UV[F[i, 0], 0], UV[F[i, 0], 1]
            bx, by = UV[F[i, 1], 0], UV[F[i, 1], 1]
            cx, cy = UV[F[i, 2], 0], UV[F[i, 2], 1]
            den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if abs(den) < 1e-10:
                continue
            x0 = max(int(math.floor(min(ax, bx, cx))) - 1, 0); x1 = min(int(max(ax, bx, cx)) + 1, res - 1)
            y0 = max(int(math.floor(min(ay, by, cy))) - 1, 0); y1 = min(int(max(ay, by, cy)) + 1, res - 1)
            for y in range(y0, y1 + 1):
                for x in range(x0, x1 + 1):
                    if tri[y, x] >= 0:
                        continue
                    px, py = x + 0.5, y + 0.5
                    w0 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den
                    w1 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den
                    w2 = 1 - w0 - w1
                    tol = eps * 2 / math.sqrt(abs(den))
                    if w0 >= -tol and w1 >= -tol and w2 >= -tol:
                        w0, w1, w2 = max(w0, 0.0), max(w1, 0.0), max(w2, 0.0)
                        s = w0 + w1 + w2
                        tri[y, x] = i
                        bary[y, x, 0] = w0 / s; bary[y, x, 1] = w1 / s; bary[y, x, 2] = w2 / s
    return tri, bary


def tri_frames(V, UV, F):
    """Per-triangle dP/du and dP/dv, exactly what the pixel-derivative TBN in the shader sees."""
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    e1, e2 = b - a, c - a
    t1, t2 = UV[F[:, 1]] - UV[F[:, 0]], UV[F[:, 2]] - UV[F[:, 0]]
    det = t1[:, 0] * t2[:, 1] - t2[:, 0] * t1[:, 1]
    inv = np.where(np.abs(det) > 1e-14, 1 / np.where(np.abs(det) > 1e-14, det, 1), 0)[:, None]
    T = (e1 * t2[:, 1:] - e2 * t1[:, 1:]) * inv
    B = (e2 * t1[:, :1] - e1 * t2[:, :1]) * inv
    return T, B


def ortho_frames(N, T, B):
    """Same construction as the runtime shader."""
    T2 = T - N * (T * N).sum(1, keepdims=True)
    T2 /= np.maximum(np.linalg.norm(T2, axis=1, keepdims=True), 1e-20)
    B2 = np.cross(N, T2)
    sgn = np.where((B2 * B).sum(1, keepdims=True) < 0, -1.0, 1.0)
    return T2, B2 * sgn


@njit(cache=True, inline='always')
def _hc(x, y, z):
    return ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 0x3fffff


@njit(cache=True)
def _bin(C, R, cell):
    T = 1 << 22
    start = np.zeros(T + 1, np.int32)
    n = C.shape[0]
    for i in range(n):
        r = R[i]
        for a in range(int(math.floor((C[i, 0] - r) / cell)), int(math.floor((C[i, 0] + r) / cell)) + 1):
            for b in range(int(math.floor((C[i, 1] - r) / cell)), int(math.floor((C[i, 1] + r) / cell)) + 1):
                for c in range(int(math.floor((C[i, 2] - r) / cell)), int(math.floor((C[i, 2] + r) / cell)) + 1):
                    start[_hc(a, b, c) + 1] += 1
    for i in range(T):
        start[i + 1] += start[i]
    fill = start[:T].copy()
    idx = np.empty(start[T], np.int32)
    for i in range(n):
        r = R[i]
        for a in range(int(math.floor((C[i, 0] - r) / cell)), int(math.floor((C[i, 0] + r) / cell)) + 1):
            for b in range(int(math.floor((C[i, 1] - r) / cell)), int(math.floor((C[i, 1] + r) / cell)) + 1):
                for c in range(int(math.floor((C[i, 2] - r) / cell)), int(math.floor((C[i, 2] + r) / cell)) + 1):
                    h = _hc(a, b, c)
                    idx[fill[h]] = i
                    fill[h] += 1
    return start, idx


MODE_FUR, MODE_FEATHER, MODE_SCALE = 0, 1, 2


@njit(cache=True, parallel=True)
def _stamp(P, N, S, start, idx, cell, mode, out):
    # S: 0-2 origin, 3-5 dir, 6-8 normal, 9 L, 10 W, 11 value, 12 height, 13 curl, 14 depth tol
    # out: 0 height, 1-3 gradient, 4 value, 5 t, 6 edge/cover, 7 side, 8 second
    for i in prange(P.shape[0]):
        h = _hc(int(math.floor(P[i, 0] / cell)), int(math.floor(P[i, 1] / cell)), int(math.floor(P[i, 2] / cell)))
        acc = 0.0; val = 0.0; gx = 0.0; gy = 0.0; gz = 0.0
        best = -1e9
        for q in range(start[h], start[h + 1]):
            s = idx[q]
            L, W = S[s, 9], S[s, 10]
            dx, dy, dz = S[s, 3], S[s, 4], S[s, 5]
            lx, ly, lz = P[i, 0] - S[s, 0], P[i, 1] - S[s, 1], P[i, 2] - S[s, 2]
            t = (lx * dx + ly * dy + lz * dz) / L
            if t <= 0.0 or t >= 1.0:
                continue
            nx, ny, nz = S[s, 6], S[s, 7], S[s, 8]
            bx, by, bz = ny * dz - nz * dy, nz * dx - nx * dz, nx * dy - ny * dx
            sd = lx * bx + ly * by + lz * bz - S[s, 13] * L * t * t
            if abs(sd) > W:
                continue
            if abs(lx * nx + ly * ny + lz * nz) > S[s, 14]:
                continue
            if N[i, 0] * nx + N[i, 1] * ny + N[i, 2] * nz < 0.2:
                continue
            H = S[s, 12]
            if mode == 0:
                w = W * (1.0 - 0.75 * t) * min(1.0, 0.5 + t * 4)
                u = sd / w
                if abs(u) >= 1.0:
                    continue
                env = min(1.0, t * 3.0) * (1.0 - 0.5 * t)
                pr = (1 - u * u) * env
                acc += pr
                # strands lie shingled: the one nearest its root... later roots overlap earlier
                lay = S[s, 15] + 0.5 * (1 - u * u) + 0.3 * t
                if lay > best:
                    best = lay
                    out[i, 4] = S[s, 11]
                    out[i, 5] = t
                    out[i, 7] = env
                    gs = -u * H
                    out[i, 1] = bx * gs; out[i, 2] = by * gs; out[i, 3] = bz * gs
                gs2 = -u * H * 0.5
                gx += bx * gs2; gy += by * gs2; gz += bz * gs2
                val += pr * S[s, 11]
                continue
            else:
                if mode == 1:   # feather: rounded tip
                    w = W * math.sqrt(max(1.0 - max(t - 0.45, 0.0) ** 2 / 0.3025, 1e-4)) * min(1.0, 0.6 + t * 1.5)
                else:           # scale: pointed tip
                    w = W * (1.0 if t < 0.35 else max(1.0 - ((t - 0.35) / 0.65) ** 1.4, 1e-3))
                u = sd / w
                edge = (1 - abs(u)) * w
                tipd = (1 - t) * L
                cover = min(edge, tipd if mode == 1 else edge + 0.0)
                if abs(u) >= 1.0:
                    continue
                key = t + S[s, 15]   # upstream elements overlap downstream ones
                if key > best:
                    best = key
                    bevel = min(1.0, cover / (W * (0.25 if mode == 2 else 0.15)))
                    lift = 0.35 + 0.65 * t
                    dome = 1 - 0.5 * u * u
                    out[i, 0] = H * lift * dome * (0.4 + 0.6 * bevel)
                    gs = (-u / w) * H * lift
                    if bevel < 1:
                        gs -= math.copysign(0.6 * H * lift / (W * 0.2), u)
                    gt = 0.65 * H * dome / L
                    if mode == 2:
                        # central keel
                        kk = math.exp(-(u * 5) ** 2)
                        out[i, 0] += H * 0.4 * kk * t
                        gs += -50 * u / w * kk * H * 0.4 * t
                    else:
                        bar = math.sin((t * L - abs(sd) * 1.2) / (W * 0.12))
                        gb = bar * H * 0.25 / (W * 0.3)
                        sg = math.copysign(1.0, u)
                        gx_b, gy_b, gz_b = (dx - bx * sg * 1.2) * gb, (dy - by * sg * 1.2) * gb, (dz - bz * sg * 1.2) * gb
                        out[i, 8] = bar
                        gx, gy, gz = gx_b, gy_b, gz_b
                    if mode == 2:
                        gx = gy = gz = 0.0
                    out[i, 1] = bx * gs + dx * gt + gx
                    out[i, 2] = by * gs + dy * gt + gy
                    out[i, 3] = bz * gs + dz * gt + gz
                    out[i, 4] = S[s, 11]
                    out[i, 5] = t
                    out[i, 6] = cover / W
                    out[i, 7] = u
        if mode == 0:
            nrm = 1.0 / max(acc, 1.0)
            out[i, 0] = acc
            out[i, 1] = out[i, 1] * 0.6 + gx * nrm
            out[i, 2] = out[i, 2] * 0.6 + gy * nrm
            out[i, 3] = out[i, 3] * 0.6 + gz * nrm
            if acc > 1e-6:
                out[i, 8] = val / acc
            out[i, 6] = acc


def stamp(P, N, origin, direction, normal, length, width, value, height, curl=0.0, mode=MODE_FUR, layer=0.0):
    """Draw many oriented elements in 3D onto sample points P. Returns dict of arrays."""
    n = len(origin)
    S = np.zeros((n, 16))
    bc = lambda x: np.broadcast_to(np.asarray(x, float), (n,))
    L, W = bc(length), bc(width)
    S[:, 0:3], S[:, 3:6], S[:, 6:9] = origin, direction, normal
    S[:, 9], S[:, 10], S[:, 11], S[:, 12], S[:, 13], S[:, 15] = L, W, bc(value), bc(height), bc(curl), bc(layer)
    S[:, 14] = np.maximum(L * 0.3, W * 1.5) if mode else np.maximum(L * 0.35, 0.003)
    out = np.zeros((len(P), 9))
    if mode:
        out[:, 6] = -1
    if n == 0 or len(P) == 0:
        return out
    C = S[:, 0:3] + S[:, 3:6] * L[:, None] * 0.5
    R = np.sqrt((L * 0.5) ** 2 + (W + np.abs(S[:, 13]) * L) ** 2 + S[:, 14] ** 2)
    cell = float(np.median(R) * 2.2)
    start, idx = _bin(C, R, cell)
    _stamp(np.ascontiguousarray(P, float), np.ascontiguousarray(N, float), S, start, idx, cell, mode, out)
    return out


def sample_surface(V, F, count, rng, weight=None):
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    area = 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)
    w = area if weight is None else area * weight
    if w.sum() <= 0 or count <= 0:
        return np.zeros(0, int), np.zeros((0, 3)), 0.0
    t = rng.choice(len(F), count, p=w / w.sum())
    r = rng.random((count, 2))
    sw = r.sum(1) > 1
    r[sw] = 1 - r[sw]
    return t, np.c_[1 - r.sum(1), r], float(w.sum())


@njit(cache=True, inline='always')
def _vol(V, lo, st, x, y, z):
    fx, fy, fz = (x - lo[0]) / st, (y - lo[1]) / st, (z - lo[2]) / st
    if fx < 0 or fy < 0 or fz < 0 or fx >= V.shape[0] - 1 or fy >= V.shape[1] - 1 or fz >= V.shape[2] - 1:
        return 1.0
    i, j, k = int(fx), int(fy), int(fz)
    u, v, w = fx - i, fy - j, fz - k
    c00 = V[i, j, k] * (1 - u) + V[i + 1, j, k] * u
    c10 = V[i, j + 1, k] * (1 - u) + V[i + 1, j + 1, k] * u
    c01 = V[i, j, k + 1] * (1 - u) + V[i + 1, j, k + 1] * u
    c11 = V[i, j + 1, k + 1] * (1 - u) + V[i + 1, j + 1, k + 1] * u
    return (c00 * (1 - v) + c10 * v) * (1 - w) + (c01 * (1 - v) + c11 * v) * w


@njit(cache=True, parallel=True)
def trace_ao(P, N, V, lo, st, dirs, maxd, out):
    for i in prange(P.shape[0]):
        nx, ny, nz = N[i, 0], N[i, 1], N[i, 2]
        # orthonormal basis
        if abs(ny) < 0.9:
            ax, ay, az = nz, 0.0, -nx
        else:
            ax, ay, az = 0.0, -nz, ny
        L = math.sqrt(ax * ax + ay * ay + az * az)
        ax /= L; ay /= L; az /= L
        bx, by, bz = ny * az - nz * ay, nz * ax - nx * az, nx * ay - ny * ax
        ox, oy, oz = P[i, 0] + nx * st * 1.5, P[i, 1] + ny * st * 1.5, P[i, 2] + nz * st * 1.5
        occ = 0.0
        for r in range(dirs.shape[0]):
            dx = ax * dirs[r, 0] + nx * dirs[r, 1] + bx * dirs[r, 2]
            dy = ay * dirs[r, 0] + ny * dirs[r, 1] + by * dirs[r, 2]
            dz = az * dirs[r, 0] + nz * dirs[r, 1] + bz * dirs[r, 2]
            t = st
            vis = 1.0
            for _ in range(40):
                d = _vol(V, lo, st, ox + dx * t, oy + dy * t, oz + dz * t)
                if d < st * 0.3:
                    vis = (t / maxd) ** 1.5 * 0.8
                    break
                vis = min(vis, 0.35 + 6.0 * d / t)
                t += max(d * 0.9, st * 0.5)
                if t > maxd:
                    break
            occ += vis
        out[i] = occ / dirs.shape[0]


def ambient_occlusion(P, N, V, lo, st, maxd=0.25, rays=32):
    i = np.arange(rays) + 0.5
    r = np.sqrt(i / rays) * 0.97
    a = i * 2.399963
    dirs = np.stack([r * np.cos(a), np.sqrt(1 - r * r), r * np.sin(a)], 1)
    out = np.ones(len(P))
    trace_ao(np.ascontiguousarray(P, float), np.ascontiguousarray(N, float), V, np.asarray(lo, float), float(st), dirs, maxd, out)
    return out
