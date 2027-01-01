"""Plumage helpers: evenly spaced contour feathers baked into a sculpt, and modelled flight feathers.

    Fe.contour(tx, mask, length=0.04, width=0.012, gloss=0.5)
    m = Fe.vane(path, half_width, rows=10, cols=5)       # uv: u across, v root to tip
    Fe.paint_vane(tx, u, v, base, tip='#dddddd', tip_from=0.7)
"""
import math
import numpy as np
from numba import njit, prange
from scipy.spatial import cKDTree

from . import geo
from .mesh import merge
from .sculpt import norm, spline
from .surface import col, mix
from .tex import _bin, _hc, sstep, fbm


@njit(cache=True, parallel=True)
def _vanes(P, N, S, start, idx, cell, point, fray, out):
    # S: 0-2 root, 3-5 dir, 6-8 normal, 9 L, 10 W, 11 seed, 12 layer, 13 tilt, 14 tol
    # out: 0 id+1, 1 t, 2 u, 3 edge, 4 gap to overlying feather, 5-7 grad, 8 barbs
    for i in prange(P.shape[0]):
        h = _hc(int(math.floor(P[i, 0] / cell)), int(math.floor(P[i, 1] / cell)), int(math.floor(P[i, 2] / cell)))
        best = -1e9; bi = -1; bt = bu = be = 0.0
        for rnd in range(2):
            gap = 9.0
            for q in range(start[h], start[h + 1]):
                s = idx[q]
                L, W = S[s, 9], S[s, 10]
                dx, dy, dz = S[s, 3], S[s, 4], S[s, 5]
                nx, ny, nz = S[s, 6], S[s, 7], S[s, 8]
                lx, ly, lz = P[i, 0] - S[s, 0], P[i, 1] - S[s, 1], P[i, 2] - S[s, 2]
                t = (lx * dx + ly * dy + lz * dz) / L
                if t <= 0.0 or t >= 1.25:
                    continue
                if abs(lx * nx + ly * ny + lz * nz) > S[s, 14] or N[i, 0] * nx + N[i, 1] * ny + N[i, 2] * nz < 0.3:
                    continue
                bx, by, bz = ny * dz - nz * dy, nz * dx - nx * dz, nx * dy - ny * dx
                sd = lx * bx + ly * by + lz * bz
                if abs(sd) > W * 1.6:
                    continue
                seed = S[s, 11]
                x = max(t - 0.45, 0.0) / 0.55
                xc = min(x, 1.0)
                rndw = math.sqrt(max(1.0 - xc * xc, 0.0))
                w = W * ((1 - point) * rndw + point * (1.0 - xc ** 1.3)) * min(1.0, 0.55 + t * 1.6)
                # loose barbs break up the outline
                ph = (t * L - abs(sd) * 1.1) / (W * 0.45) + seed * 7.0 + (3.0 if sd > 0 else 0.0)
                w *= 1.0 - fray * (0.5 + 0.5 * math.sin(ph * 2.1) * math.sin(ph * 0.77 + seed))
                edge = min(w - abs(sd), (1.0 - t) * L * 0.6)
                key = t + S[s, 12]
                if rnd == 0:
                    if t < 1.0 and edge > 0 and key > best:
                        best = key; bi = s; bt = t; bu = sd / max(w, 1e-6); be = edge / W
                elif key > best and edge <= 0:
                    gap = min(gap, -edge / W)
            if bi < 0:
                break
            if rnd == 1:
                out[i, 4] = gap
        if bi < 0:
            continue
        s = bi
        L, W, seed = S[s, 9], S[s, 10], S[s, 11]
        dx, dy, dz = S[s, 3], S[s, 4], S[s, 5]
        nx, ny, nz = S[s, 6], S[s, 7], S[s, 8]
        bx, by, bz = ny * dz - nz * dy, nz * dx - nx * dz, nx * dy - ny * dx
        bar = math.sin((bt * L - abs(bu) * W * 1.1) / (W * 0.16) * 3.14159 + seed * 5)
        sg = 1.0 if bu > 0 else -1.0
        gs = -bu * 0.45 + S[s, 13]
        gt = 0.12 + (math.sin(seed * 12.9) * 0.1)
        gb = bar * 0.12
        out[i, 0] = s + 1; out[i, 1] = bt; out[i, 2] = bu; out[i, 3] = be; out[i, 8] = bar
        out[i, 5] = bx * (gs - sg * gb) + dx * (gt + gb)
        out[i, 6] = by * (gs - sg * gb) + dy * (gt + gb)
        out[i, 7] = bz * (gs - sg * gb) + dz * (gt + gb)


def spaced(P, r):
    """Greedy subset of points at least r apart."""
    tree, dead, keep = cKDTree(P), np.zeros(len(P), bool), []
    r = np.broadcast_to(r, (len(P),))
    for i in range(len(P)):
        if not dead[i]:
            keep.append(i); dead[tree.query_ball_point(P[i], r[i])] = True
    return np.array(keep, int)


def contour(tx, mask=None, *, length=0.04, width=0.012, spacing=None, relief=0.6, point=0.3, fray=0.12, contrast=0.15,
            rough=0.45, gloss=0.5, fuzz=0.3, shade=0.5, sheen=None, sheen_amt=0.0, jitter=0.1, scale=None, color_fn=None, carry=0.7):
    """Evenly spaced, overlapping contour feathers along tx.flow. width is the half width.
    point: 0 round tips, 1 lanceolate. sheen: colour lifted onto exposed tips. color_fn(P, rand)->rgb.
    Returns coverage."""
    m = np.ones(tx.n) if mask is None else np.clip(mask, 0, 1)
    idx = np.nonzero(m > 0.01)[0]
    cover = np.zeros(tx.n)
    if not len(idx):
        return cover
    sp = spacing or width * 1.15
    src, rng = tx.src, tx.rng
    src.vertex_flow(tx.flow)
    src.vscale = None if scale is None else src.vertex_from_texels(scale, 1.0)
    src.density = np.ones(len(src.f)) if scale is None else 1 / np.clip(src.vscale[src.f].mean(1), 0.4, 3) ** 2
    P, N, Fl, sc = tx._roots(m, sp * 0.45)
    if not len(P):
        return cover
    k = spaced(P, sp * 0.85 * sc)
    P, N, Fl, sc = P[k], N[k], Fl[k], sc[k]
    n = len(P)
    D = norm(Fl + rng.normal(0, jitter, Fl.shape))
    D = norm(D - N * (D * N).sum(1, keepdims=True))
    L = length * sc * rng.uniform(0.85, 1.15, n)
    W = width * sc * rng.uniform(0.88, 1.12, n)
    S = np.zeros((n, 15))
    S[:, 0:3], S[:, 3:6], S[:, 6:9] = P - D * L[:, None] * 0.5, D, N
    S[:, 9], S[:, 10], S[:, 11] = L, W, rng.random(n) * 50
    S[:, 12], S[:, 13], S[:, 14] = rng.uniform(0, 0.08, n), rng.normal(0, 0.1, n), np.maximum(L * 0.3, W * 1.3)
    R = np.sqrt((L * 0.75) ** 2 + (W * 1.6) ** 2 + S[:, 14] ** 2)
    cell = float(np.median(R) * 2)
    start, bi = _bin(np.ascontiguousarray(P), R, cell)
    o = np.zeros((len(idx), 9))
    _vanes(np.ascontiguousarray(tx.P[idx], float), np.ascontiguousarray(tx.N[idx], float), S, start, bi, cell, float(point), float(fray), o)
    hit = o[:, 0] > 0
    sid = np.maximum(o[:, 0].astype(int) - 1, 0)
    t, u, gap, bar = o[:, 1], o[:, 2], o[:, 4], o[:, 8]
    rnd = rng.random(n)
    mm = m[idx]
    base = tx.color[idx].copy()
    rc = np.asarray(color_fn(P, rnd)) if color_fn else base[cKDTree(tx.P[idx]).query(P)[1]]
    c = mix(base, rc[sid], hit * (1.0 if color_fn else carry))
    c = c * (1 + contrast * (rnd[sid] - 0.5) * 2 * hit + 0.08 * bar)[:, None]
    shaft = (1 - sstep(0.03, 0.1, np.abs(u))) * hit
    c = c * (1 + 0.15 * shaft)[:, None]
    if sheen is not None:
        c = mix(c, col(sheen), sheen_amt * sstep(0.45, 0.95, t) * hit * (0.5 + rnd[sid]))
    occ = np.where(hit, 1 - shade * (1 - sstep(0.0, 0.45, gap)), 1 - shade)
    tx.color[idx] = mix(base, c * (0.6 + 0.4 * occ)[:, None], mm)
    tx.occl[idx] *= 1 + (occ - 1) * mm
    tx.grad[idx] += o[:, 5:8] * (relief * mm)[:, None]
    r = rough + (rnd[sid] - 0.5) * 0.1 + (0.6 - t) * 0.12 + 0.03 * bar
    tx.rough[idx] += (np.where(hit, r, rough + 0.1) - tx.rough[idx]) * mm
    tx.gloss[idx] += (gloss - tx.gloss[idx]) * mm
    tx.fuzz[idx] += (fuzz - tx.fuzz[idx]) * mm
    cover[idx] = hit * mm
    return cover


def outline(t, square=0.5, root=0.35):
    """Relative half width of a flight feather. square 1 gives a blunt tip."""
    t = np.asarray(t, float)
    grow = root + (1 - root) * np.sin(np.clip(t / 0.35, 0, 1) * np.pi / 2)
    a = 0.7 + 0.22 * square
    x = np.clip((t - a) / (1 - a), 0, 1)
    p = 2 + 4 * square
    return grow * np.maximum(np.maximum(1 - x ** p, 0) ** (1 / p) if square > 0.7 else np.sqrt(np.maximum(1 - x ** (2 + 2 * square), 0)), 0.06 if square <= 0.7 else 0.55)


def vane(path, width, *, rows=10, cols=5, up=(0, 1, 0), camber=0.18, square=0.5, root=0.35, asym=0.0, thick=0.0, shape=None):
    """A modelled feather along `path`. width: half width. up: outward normal. asym narrows one side.
    thick>0 adds an underside. uv: u across, v root to tip."""
    path = np.asarray(path, float)
    dense = spline(path, n=64)
    t = 1 - (1 - np.linspace(0, 1, rows)) ** 1.25
    P = np.stack([np.interp(t, np.linspace(0, 1, 64), dense[:, i]) for i in range(3)], 1)
    w = width * (outline(t, square, root) if shape is None else shape(t))
    _, S, U = geo.frames(P, up)
    x = np.linspace(-1, 1, cols)
    xs = np.where(x < 0, x * (1 - asym), x)
    G = P[:, None] + S[:, None] * (xs[None, :, None] * w[:, None, None]) - U[:, None] * (camber * np.abs(x)[None, :, None] ** 1.6 * width)
    uu, vv = np.meshgrid(np.linspace(0, 1, cols), t)
    uv = np.stack([uu, vv], -1)
    m = geo.grid(G, uv=uv)
    if (m.n * np.repeat(U, cols, 0)).sum() < 0:
        m.f = m.f[:, ::-1].copy(); m.n = -m.n
    if thick <= 0:
        return m
    b = geo.grid(G - U[:, None] * thick * (1 - np.abs(x))[None, :, None], uv=uv)
    if (b.n * np.repeat(U, cols, 0)).sum() > 0:
        b.f = b.f[:, ::-1].copy(); b.n = -b.n
    return merge([m, b])


def paint_vane(tx, u, v, base, *, tip=None, tip_from=0.7, rough=0.45, tip_rough=0.7, gloss=0.5, fuzz=0.25, shaft=None,
               barbs=40, aspect=6.0, depth=0.0006, seed=0, sel=None):
    """Shade modelled feathers. u, v in 0..1; aspect = length / width. sel: optional index subset."""
    i = np.arange(tx.n) if sel is None else sel
    u, v = u[i], v[i]
    s = (u - 0.5) * 2
    a = np.abs(s)
    ph = v * barbs - a * barbs / aspect * 0.6
    n = fbm(np.c_[ph * 0.35, np.sign(s) * 5 + seed * 3.1, a * 1.5], 1.0, 2, 17 + seed)
    fine = np.sin(ph * 2 * np.pi * 2 + n * 4)
    split = sstep(0.66, 0.72, n) * sstep(0.35, 0.9, a)
    rach = 1 - sstep(0.03, 0.08 - 0.03 * v, a)
    c = np.broadcast_to(col(base), (len(i), 3)).copy()
    k = np.zeros(len(i))
    if tip is not None:
        k = sstep(-0.012, 0.012, v - tip_from - 0.04 * a ** 1.5 + (n - 0.5) * 0.05)
        c = mix(c, col(tip), k)
    c *= (0.9 + 0.2 * n + 0.05 * fine - 0.3 * split)[:, None]
    c = mix(c, col(shaft) if shaft else c * 1.5, rach * 0.6 * (1 - 0.6 * k))
    tx.color[i] = c
    tx.rough[i] = rough + (tip_rough - rough) * k + (n - 0.5) * 0.12 + 0.03 * fine - 0.08 * rach
    tx.gloss[i] = gloss * (1 - 0.4 * k)
    tx.fuzz[i] = fuzz
    tx.height[i] += depth * (rach * 1.5 + 0.35 * fine + 0.6 * (n - 0.5) - split) * (1 - 0.5 * v)
    tx.occl[i] *= 0.55 + 0.45 * sstep(0.0, 0.5, v)
    return k


def atlas_cell(m, cell, cells):
    """Move a mesh's 0..1 uv into column `cell` of `cells`."""
    m.uv = np.c_[(cell + 0.04 + m.uv[:, 0] * 0.92) / cells, 0.01 + m.uv[:, 1] * 0.98]
    return m


def cell_uv(tx, cells):
    q = tx.uv[:, 0] * cells
    c = np.minimum(q.astype(int), cells - 1)
    return c, np.clip((q - c - 0.04) / 0.92, 0, 1), np.clip((tx.uv[:, 1] - 0.01) / 0.98, 0, 1)
