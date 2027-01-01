"""Slims a fitted body and bakes floodlight into its texture."""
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


def floodlight(b, C, P, N, part, amb=0.36, gain=1.25, sky=(0.9, 0.95, 1.08)):
    """Hard overhead floodlight from in front of the body, as seen at a night street race. C holds sRGB colour and detail tilt."""
    face = ((part == 0) * ss(b.nose[1] - 0.16, b.nose[1] - 0.11, P[:, 1]) * ss(-0.1, 0.4, N[:, 2]))[:, None]
    n = N + C[:, 3:6] * 1.3 * (1 - face)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
    L = np.array([0.38, 0.78, 0.5]); L /= np.linalg.norm(L)
    L2 = np.array([-0.6, 0.6, -0.5]); L2 /= np.linalg.norm(L2)
    key = ss(-0.05, 0.75, n @ L)
    rim = ss(0.2, 0.9, n @ L2)
    # Self shadowing from the trunk.
    occ = np.zeros(len(P))
    for d in (0.05, 0.1, 0.18):
        occ += (b.sample(b.vol, P + n * 0.02 + L * d) > 0) / 3
    ao = np.zeros(len(P))
    for d in (0.04, 0.1): ao += np.clip((b.sample(b.vol, P + N * d) + d) / d, 0, 1) / 2
    fall = 0.5 + 0.5 * ss(0.35, b.shy, P[:, 1])
    E = (amb + gain * key * (1 - 0.6 * occ) + 0.35 * rim) * fall * (1 - 0.55 * ao)
    # Faces keep the photograph's own modelling under a softer key.
    E = E * (1 - 0.6 * face[:, 0]) + 0.6 * face[:, 0] * (0.75 + 0.5 * key)
    lin = np.clip(C[:, :3], 0, 1) ** 2.2
    g = lin @ [0.2126, 0.7152, 0.0722]
    lin = np.maximum(g[:, None] + (lin - g[:, None]) * 0.88, 0)
    lin = 0.16 * (lin / 0.16) ** 1.12
    tint = np.array(sky) * (1 - key[:, None]) + np.array([1.06, 1.0, 0.93]) * key[:, None]
    o = lin * E[:, None] * tint * 1.15
    o = o / (1 + 0.45 * o) * 1.2   # roll off highlights
    o[part == 3] = 0.01
    return np.clip(o, 0, 1) ** (1 / 2.2)


def dusk(b, C, P, N, part):
    """Softer street light under a cool evening sky."""
    return floodlight(b, C, P, N, part, 0.5, 1.0, (0.86, 0.94, 1.14))


def garden(b, C, P, N, part):
    """Late dusk in the gardens: cool skylight from above, a soft warm key from trackside lamps, held-back highlights."""
    face = ((part == 0) * ss(b.nose[1] - 0.16, b.nose[1] - 0.11, P[:, 1]) * ss(-0.1, 0.4, N[:, 2]))[:, None]
    n = N + C[:, 3:6] * 1.0 * (1 - face)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
    L = np.array([0.35, 0.7, 0.62]); L /= np.linalg.norm(L)
    key = ss(-0.25, 0.85, n @ L)
    occ = np.zeros(len(P))
    for d in (0.05, 0.1, 0.18): occ += (b.sample(b.vol, P + n * 0.02 + L * d) > 0) / 3
    ao = np.zeros(len(P))
    for d in (0.04, 0.1): ao += np.clip((b.sample(b.vol, P + N * d) + d) / d, 0, 1) / 2
    key = key * (1 - 0.5 * occ)
    key = key * (1 - 0.5 * face[:, 0]) + 0.5 * face[:, 0] * 0.65
    sky = 0.2 + 0.18 * (0.5 + 0.5 * n[:, 1])
    fall = 0.6 + 0.4 * ss(0.3, b.shy, P[:, 1])
    E = sky[:, None] * np.array([0.84, 0.95, 1.18]) + 0.8 * key[:, None] * np.array([1.1, 1.0, 0.88])
    E = E * (fall * (1 - 0.5 * ao))[:, None]
    lin = np.clip(C[:, :3], 0, 1) ** 2.2
    w = [0.2126, 0.7152, 0.0722]
    g = (lin @ w)[:, None]
    lin = np.maximum(g + (lin - g) * 0.85, 0)
    o = lin * E
    g = (o @ w)[:, None]
    o = o / (1 + 2.2 * g) * 1.15   # pale cloth must not glow against the dark planting
    o[part == 3] = 0.01
    return np.clip(o, 0, 1) ** (1 / 2.2)


def soft(b, C, P, N, part):
    """Near-albedo for bodies the game lights itself: occlusion in creases, a little fold relief, held-back whites and dyes."""
    face = ((part == 0) * ss(b.nose[1] - 0.16, b.nose[1] - 0.11, P[:, 1]) * ss(-0.1, 0.4, N[:, 2]))
    n = N + C[:, 3:6] * 1.4 * (1 - face)[:, None]
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
    ao = np.zeros(len(P))
    for d in (0.04, 0.1, 0.18): ao += np.clip((b.sample(b.vol, P + N * d) + d) / d, 0, 1) / 3
    # Soft sky from above and a little self shadow under the chin and arms.
    occ = np.zeros(len(P))
    for d in (0.05, 0.1, 0.2): occ += (b.sample(b.vol, P + N * 0.02 + np.array([0, 1.0, 0.15]) * d) > 0) / 3
    E = (0.78 + 0.22 * n[:, 1]) * (1 - 0.5 * ao) * (1 - 0.3 * occ)
    E = E * (1 - 0.6 * face) + 0.6 * face * 0.85
    lin = np.clip(C[:, :3], 0, 1) ** 2.2
    w = [0.2126, 0.7152, 0.0722]
    g = (lin @ w)[:, None]
    # Dyed cloth is muted more than skin.
    hi, lo = lin.max(1, keepdims=True), lin.min(1, keepdims=True)
    sat = (hi - lo) / np.maximum(hi, 1e-4)
    cloth = np.clip(C[:, 6:7], 0, 1) if C.shape[1] > 6 else 0
    k = 0.9 - 0.3 * ss(0.55, 0.95, sat) * (1 - face[:, None]) - 0.05 * cloth
    lin = np.maximum(g + (lin - g) * k, 0)
    # Whites of real cloth sit well below paper white.
    over = np.maximum(g - 0.3, 0)
    lin = lin * ((np.minimum(g, 0.3) + over / (1 + over * 1.6)) / np.maximum(g, 1e-5))
    o = lin * E[:, None] * 1.1
    o[part == 3] = 0.01
    return np.clip(o, 0, 1) ** (1 / 2.2)
