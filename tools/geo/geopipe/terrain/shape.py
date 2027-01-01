"""Press road profiles and level pitches into the heightfield."""
import numpy as np
from scipy import ndimage

from .grid import Grid
from .profiles import rank

SHOULDER = 2.5     # flat margin beyond the carriageway


def road_samples(net, spacing, include=lambda e: True):
    P, Y, H, W, E, Gd = [], [], [], [], [], []
    for i, e in enumerate(net.edges):
        if net.ekind[i] != "ground" or not include(e):
            continue
        prof = net.final[i]
        s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(prof[:, :2], axis=0).T))])
        t = np.linspace(0, s[-1], max(2, int(np.ceil(s[-1] / spacing)) + 1))
        P.append(np.column_stack((np.interp(t, s, prof[:, 0]), np.interp(t, s, prof[:, 1]))))
        Y.append(np.interp(t, s, prof[:, 2]))
        E.append(np.interp(t, net.param[i], net.embed[net.chains[i]]))
        Gd.append(np.interp(t, net.param[i], net.ground[net.chains[i]]))
        H.append(np.full(len(t), e["width"] / 2))
        W.append(np.full(len(t), 1.0 + rank(e)))
    if not P:
        return (np.zeros((0, 2)), *[np.zeros(0)] * 4)
    Y, E, Gd = (np.concatenate(v) for v in (Y, E, Gd))
    # structure ramps belong to the road geometry and are not pressed into the terrain
    Y = Gd + (Y - Gd) * E
    return np.concatenate(P), Y, np.concatenate(H), np.concatenate(W), E


def nearest_road(g, P, Y, H, W, pad, reach):
    """Per cell: blended road height and signed distance outside the nearest carriageway."""
    size = g.width * g.height
    acc, tot, near = np.zeros(size), np.zeros(size), np.full(size, np.inf)
    sp = g.spacing
    R, C = g.index(P[:, 0], P[:, 1])
    r0, c0 = np.rint(R).astype(int), np.rint(C).astype(int)
    ext = int(np.ceil((H.max() + pad + reach) / sp))
    for dr in range(-ext, ext + 1):
        for dc in range(-ext, ext + 1):
            r, c = r0 + dr, c0 + dc
            d = np.hypot(r - R, c - C) * sp - (H + pad)
            ok = (r >= 0) & (c >= 0) & (r < g.height) & (c < g.width) & (d < reach)
            if not ok.any():
                continue
            k = r[ok] * g.width + c[ok]
            d = d[ok]
            wt = W[ok] ** 2 * np.exp(np.clip(-d, -14, 12) / 3.0)
            acc += np.bincount(k, wt * Y[ok], size)
            tot += np.bincount(k, wt, size)
            np.minimum.at(near, k, d)
    return (acc / np.maximum(tot, 1e-300)).reshape(g.shape), near.reshape(g.shape)


def flatten_pads(g, h, base):
    """Level sports pitches and playgrounds that sit on gentle ground."""
    h = h.copy()
    for it in base.green + base.ground:
        if it["kind"] not in ("pitch", "playground") or (it.get("layer") or 0) != 0 or it["areaM2"] < 300:
            continue
        x0, z0, x1, z1 = it["geom"].bounds
        sub, sl = _window(g, x0, z0, x1, z1, 30)
        if sub is None:
            continue
        m = sub.mask([it["geom"]])
        if m.sum() < 6:
            continue
        v = h[sl][m]
        if np.ptp(v) > 4:
            continue
        d = ndimage.distance_transform_edt(~m) * g.spacing
        a = np.clip(1 - d / 20, 0, 1); a = a * a * (3 - 2 * a)
        h[sl] = h[sl] * (1 - a) + np.median(v) * a
    return h


def _window(g, x0, z0, x1, z1, pad):
    c0 = max(int((x0 - pad - g.x0) / g.spacing), 0); r0 = max(int((z0 - pad - g.z0) / g.spacing), 0)
    c1 = min(int((x1 + pad - g.x0) / g.spacing) + 2, g.width); r1 = min(int((z1 + pad - g.z0) / g.spacing) + 2, g.height)
    if c1 - c0 < 2 or r1 - r0 < 2:
        return None, None
    return Grid(g.x0 + c0 * g.spacing, g.z0 + r0 * g.spacing, c1 - c0, r1 - r0, g.spacing), (slice(r0, r1), slice(c0, c1))


def press_roads(g, h, net):
    P, Y, H, W, E = road_samples(net, g.spacing * 0.6)
    if not len(P):
        return h.copy(), np.zeros(g.shape, bool)
    ground = g.sample(h, P[:, 0], P[:, 1])
    # minor driveways only partly shape sloping ground; ramps not at all
    dev = np.clip(Y - ground, -3, 3) * np.where(W < 2, 0.6, 1.0) * (E > 0)
    Y = ground + dev
    pad = SHOULDER + 0.25 * g.spacing
    inner, D = nearest_road(g, P, Y, H, W, pad, 3 * g.spacing)
    known = np.isfinite(D)
    inside = D <= 0
    if not inside.any():
        return h.copy(), inside
    delta = np.where(known, inner - h, 0.0)
    sm = ndimage.gaussian_filter(delta, 0.7) / np.maximum(ndimage.gaussian_filter(known.astype(float), 0.7), 1e-3)
    delta = np.where(known, sm, 0.0)
    _, (ri, ci) = ndimage.distance_transform_edt(~known, return_indices=True)
    spread = delta[ri, ci]
    # anti-aliased distance: exact near the strip, grid distance beyond
    far = ndimage.distance_transform_edt(~known) * g.spacing + D[ri, ci]
    dist = np.maximum(np.where(known, D, ndimage.gaussian_filter(far, 1.0)), 0)
    dist = np.where(known, dist, np.maximum(dist, 3 * g.spacing))
    soft = ndimage.gaussian_filter(spread, 16 / g.spacing, mode="nearest")
    mix = np.clip(dist / 16, 0, 1)
    field = spread * (1 - mix) + soft * mix
    width = np.clip(14 + 8 * np.abs(ndimage.gaussian_filter(spread, 6)), 14, 48)
    a = np.clip(1 - dist / width, 0, 1)
    a = a * a * (3 - 2 * a)
    return h + field * a, inside
