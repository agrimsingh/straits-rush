"""Generated tiles for the street level of V on Shenton, packed beside the tiles of tiles.py."""
import numpy as np, cv2
from scipy.ndimage import gaussian_filter

R = np.random.default_rng(71)


def lin(h):
    c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4).astype(np.float32)


def noise(h, w, sy, sx):
    a = gaussian_filter(R.standard_normal((h, w)).astype(np.float32), (max(sy, .3), max(sx, .3)), mode='wrap')
    return a / (a.std() + 1e-6)


class C:
    def __init__(s, w, h, k, bg, wrap=False):
        s.w, s.h, s.k, s.wrap = w, h, k, wrap
        s.W, s.H = int(round(w * k)), int(round(h * k))
        y, x = np.mgrid[0:s.H, 0:s.W].astype(np.float32)
        s.X = (x + .5) / s.W * w; s.Y = h - (y + .5) / s.H * h
        s.col = np.empty((s.H, s.W, 3), np.float32); s.col[:] = lin(bg) if isinstance(bg, str) else bg
        s.g = np.zeros((s.H, s.W), np.float32); s.ao = np.ones((s.H, s.W), np.float32)
        s.z = np.ones((s.H, s.W), np.float32); s.n = np.zeros((s.H, s.W, 2), np.float32)

    def mask(s, pts, width=None, closed=True):
        p = np.asarray(pts, np.float32); q = np.stack([p[:, 0] / s.w * s.W, (s.h - p[:, 1]) / s.h * s.H], 1)
        m = np.zeros((s.H, s.W), np.uint8)
        for o in ((-s.W, 0, s.W) if s.wrap else (0,)):
            t = np.round((q + (o, 0)) * 16).astype(np.int32)
            if width is None: cv2.fillPoly(m, [t], 255, cv2.LINE_AA, 4)
            else: cv2.polylines(m, [t], closed, 255, max(1, int(round(width * s.k))), cv2.LINE_AA, 4)
        return m.astype(np.float32) / 255

    def box(s, x0, y0, x1, y1): return s.mask([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])

    def put(s, m, col=None, g=None, a=1., ao=None, z=None):
        m = m * a; m3 = m[..., None]
        if col is not None: s.col = s.col * (1 - m3) + (lin(col) if isinstance(col, str) else col) * m3
        if g is not None: s.g = s.g * (1 - m) + g * m
        if ao is not None: s.ao = s.ao * (1 - m) + ao * m
        if z is not None: s.z = np.where(m > .5, z, s.z).astype(np.float32)


def joints(c, px, py, w=.015, k=.75):
    fu, fv = c.X % px, c.Y % py; d = np.minimum(np.minimum(fu, px - fu), np.minimum(fv, py - fv))
    j = np.clip(1 - (d - w) * c.k, 0, 1)
    c.col *= (1 - (1 - k) * j)[..., None]


def louvre(pack, D, meta):
    w, h = 3., 3.; c = C(w, h, 48, '#30343a')
    t = (c.Y / .25) % 1; blade = np.clip(1.6 - np.abs(t - .55) * 3.2, 0, 1)
    c.col = (lin('#22262c') * (1 - blade[..., None]) + lin('#5c626a') * blade[..., None]).astype(np.float32)
    c.n[..., 1] = (t - .5) * .8; c.z = blade.astype(np.float32); c.ao = .7 + .3 * blade
    pack.save_tile(D, 'louvre', c.col, .55, c.n, c.ao, c.z)
    meta['louvre'] = dict(size=[w, h], mode='color', repeat=True, far=True)


def plinth(pack, D, meta):
    """Grey stone facing of the plinth, splashed with earth along its foot."""
    w, h = 12., 1.7; c = C(w, h, 48, '#8c8a86', wrap=True)
    t = R.normal(0, .035, (2, 8)); c.col *= (1 + t[(c.Y / .85).astype(int) % 2, (c.X / 1.5).astype(int) % 8])[..., None]
    c.col *= (1 + .04 * noise(c.H, c.W, 6, 10))[..., None]
    joints(c, 1.5, .85, .012, .7)
    s = np.clip(1 - (c.Y - .5) / .5 + .25 * noise(c.H, c.W, 4, 12), 0, 1)
    c.put(s, '#6e625a', a=.4)
    c.put(c.box(0, h - .1, w, h), '#a09e9a')
    pack.save_tile(D, 'plinth', c.col, .7, c.n, c.ao, c.z)
    meta['plinth'] = dict(size=[w, h], mode='color', repeat='u', far=True)


def build(pack, D, meta):
    louvre(pack, D, meta); plinth(pack, D, meta)
