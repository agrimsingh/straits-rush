"""How much of each landmark's face is hidden by crowns from fixed viewpoints (overrides.json "sightlines")."""
import numpy as np


def occlusion(eye, target, half, heights, X, Z, R, H, base=0.35):
    """Share of rays from eye (x, y, z) to a vertical strip across `target` that pass through a crown."""
    ex, ey, ez = eye
    d = np.array([target[0] - ex, target[1] - ez], float); L = np.hypot(*d); d /= L
    n = np.array([-d[1], d[0]])
    rel = np.stack([X - ex, Z - ez], 1)
    a = rel @ d; s = rel @ n
    base = np.broadcast_to(base, a.shape)
    keep = (a > 0) & (a < L) & (np.abs(s) < half + R)
    a, s, R, H, base = a[keep], s[keep], R[keep], H[keep], base[keep]
    if not len(a):
        return 0.0
    off, up = np.meshgrid(np.linspace(-half, half, 9), np.linspace(heights[0], heights[1], 5))
    off, up = off.ravel(), up.ravel()
    t = a / L
    lat = np.abs(off[:, None] * t - s)
    y = ey + (up[:, None] - ey) * t
    hit = (lat < R * 0.85) & (y < H * 0.95) & (y > H * base)
    return float(hit.any(1).mean())


def measure(cfg, cat, Q):
    spec = list(cat.values())
    t = np.array([s.is_tree for s in spec])[Q['sp']]
    sp = Q['sp'][t]
    R = np.array([s.crown for s in spec])[sp] * Q['scale'][t] * Q['spread'][t] / 2
    H = np.array([s.height for s in spec])[sp] * Q['scale'][t]
    base = np.where(np.array([s.kind == 'palm' for s in spec])[sp], 0.7, 0.35)
    out = {}
    for v in cfg['views']:
        m = cfg['landmarks'][v['to']]
        eye = [v['from'][0], v.get('eye', 2.0), v['from'][1]]
        out[v['id']] = round(occlusion(eye, v.get('at', m['at']), v.get('half', m['half']), v.get('h', m['h']), Q['x'][t], Q['z'][t], R, H, base), 2)
    return out
