"""Slims a fitted body and prepares its texture for lighting at run time."""
import numpy as np
from body3d import SIDES, row, CH, FOOT, PPM


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def rows(y): return np.clip(np.round(CH - FOOT - np.asarray(y) * PPM).astype(int), 0, CH - 1)


def slim(b, V, part):
    """Narrows trunk, legs and head after texturing, so the photograph stays registered. Moves the joints with them."""
    K = b.k
    r = row((b.hipy + b.shy) / 2)
    xs = np.nonzero(b.core[r])[0]
    wide = (xs.max() - xs.min()) / PPM / K if len(xs) else 0.32
    # Broad builds give up a little more.
    kx = float(np.interp(wide, [0.28, 0.34, 0.42], [0.97, 0.93, 0.88]))
    zc0 = float(np.median((b.zb + b.zf)[row(b.shy):row(b.hipy)]))
    xc0 = float((b.cx_sh + b.cx_hip) / 2)
    hx, hz, hy = b.nose[0], b.hz, b.nose[1] - 0.1 * K

    def warp(P):
        P = np.array(P, float); y = P[:, 1].copy()
        h = ss(b.shy + 0.05 * K, hy + 0.02, y)
        fx = (kx + (0.97 - kx) * (1 - ss(0.1, b.hipy - 0.2, y))) * (1 - h) + 0.95 * h
        fz = (0.9 + 0.06 * (1 - ss(0.1, b.hipy, y))) * (1 - h) + 0.93 * h
        cx, cz = xc0 * (1 - h) + hx * h, zc0 * (1 - h) + hz * h
        P[:, 0] = cx + (P[:, 0] - cx) * fx
        P[:, 2] = cz + (P[:, 2] - cz) * fz
        return P

    D = {k: warp(b.J['sh' + k][None])[0] - b.J['sh' + k] for k in SIDES}

    def apply(V, part):
        out = warp(V)
        # Arms keep their thickness and follow their shoulder.
        for i, k in enumerate(SIDES): out[part == i + 1] = V[part == i + 1] + D[k]
        d = (D['R'] + D['L']) / 2; d[0] = 0
        out[part == 3] = V[part == 3] + d
        return out
    b.slimmer = apply; out = apply(V, part)
    for k in SIDES:
        d = warp(b.J['sh' + k][None])[0] - b.J['sh' + k]
        for n in ('sh', 'el', 'wr'): b.J[n + k] = b.J[n + k] + d
        for n in ('hip', 'kn', 'an'): b.J[n + k] = warp(b.J[n + k][None])[0]
    return out


def albedo(b, C, P, N, part):
    """Soft fixed-hour shading only: creases, muted dyes and held-back pale cloth. Lamps are added at run time."""
    face = ((part == 0) * ss(b.nose[1] - 0.16, b.nose[1] - 0.11, P[:, 1]) * ss(-0.1, 0.4, N[:, 2]))[:, None]
    n = N + C[:, 3:6] * 1.0 * (1 - face)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
    ao = np.zeros(len(P))
    for d in (0.04, 0.1): ao += np.clip((b.sample(b.vol, P + N * d) + d) / d, 0, 1) / 2
    ao = np.where(part > 0, ao * 0.4, ao)
    E = (0.86 + 0.14 * n[:, 1]) * (1 - 0.45 * ao)
    E = E * (1 - 0.8 * face[:, 0]) + 0.8 * face[:, 0] * 0.97
    lin = np.clip(C[:, :3], 0, 1) ** 2.2
    w = [0.2126, 0.7152, 0.0722]
    g = (lin @ w)[:, None]
    top = lin.max(1, keepdims=True)
    pure = (top - lin.min(1, keepdims=True)) / np.maximum(top, 1e-4)
    keep = 0.92 - (0.1 + 0.25 * (1 - face)) * ss(0.35, 0.9, pure)
    lin = np.maximum(g + (lin - g) * keep, 0)
    o = lin * E[:, None]
    g = (o @ w)[:, None]
    o = o / (1 + 0.9 * g) * 1.2
    o = o + 0.006
    return np.clip(o, 0, 1) ** (1 / 2.2)
