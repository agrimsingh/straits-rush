"""Landmarks and masks of the hero Mika, shared by the modelling and texturing stages."""
from common import *
from scipy import ndimage
import outfit
import pipeline as pl
from geo import A, norm, smooth, mix
from racerlib import J as J0, folds

# Head frame of the standard Mika: origin, scale and a 5 degree downward pitch.
HO, HK = A((0, 1.025, 0.12)), 0.0142
_c, _s = np.cos(np.radians(-5)), np.sin(np.radians(-5))
HM = np.array([[1, 0, 0], [0, _c, -_s], [0, _s, _c]]) @ np.diag([1, 1, -1.0])

# Shoulders sit a little lower and closer in than the shared skeleton's.
SHOULDER = A((0.163, 0.735, 0.18))
J = dict(J0, upperArmR=SHOULDER, upperArmL=SHOULDER * [-1, 1, 1])

# Flat, broad root and a long taper whose underside rests on the shared deck height (0.5 m).
TAIL = A([(0, 0.40, 0.26), (0, 0.425, 0.34), (0, 0.495, 0.45), (0, 0.538, 0.56), (0.004, 0.532, 0.70),
          (0.012, 0.523, 0.87), (0.026, 0.514, 1.03), (0.04, 0.505, 1.185)])
# Centreline of the tail in the generated tail photographs.
SHOT_TAIL = A([(0, 0.40, 0.26), (0, 0.425, 0.34), (0, 0.495, 0.45), (0, 0.538, 0.56), (0.006, 0.528, 0.68),
               (0.02, 0.512, 0.80), (0.04, 0.494, 0.91), (0.058, 0.476, 1.01)])
TAIL_W = [0.095, 0.1, 0.104, 0.118, 0.1, 0.076, 0.048, 0.012]
TAIL_H = [0.065, 0.06, 0.046, 0.042, 0.036, 0.028, 0.019, 0.009]


# Section of the tail the photographs were made for.
SHOT_W = [0.10, 0.108, 0.116, 0.116, 0.1, 0.078, 0.05, 0.013]
SHOT_H = [0.075, 0.072, 0.064, 0.056, 0.048, 0.036, 0.024, 0.011]


def head(q):
    return (A(q) * HK) @ HM.T + HO


def local(p):
    """Head units (outward, up, forward)."""
    L = ((A(p) - HO) @ HM) / HK
    return np.c_[np.abs(L[..., 0]), L[..., 1], L[..., 2]]


def sym(p):
    return np.c_[np.abs(p[:, 0]), p[:, 1:]]


def line_dist(L, pts):
    pts = A(pts); best = np.full(len(L), 9.0)
    for a, b in zip(pts[:-1], pts[1:]):
        d = b - a
        t = np.clip((L - a) @ d / (d @ d), 0, 1)
        best = np.minimum(best, np.linalg.norm(L - a - t[:, None] * d, axis=1))
    return best


def pale_at(p, jitter=0.0):
    """The standard Mika's soft pale mask, carried down the throat."""
    x, y, z = local(p).T
    edge = np.interp(z, [-6, -4, -2, 0, 2, 4, 6, 8, 11], [-10, -7, -4.2, -2.6, -1.7, -1.0, -0.8, -0.9, -1.0])
    pale = smooth(1.3, -1.5, y - edge + jitter) * smooth(-6, -3, z + jitter)
    bib = smooth(1.35, 0.8, np.arctan2(x, z + 4.0) + jitter * 0.12) * smooth(-3, -6.5, y)
    mask = 1 - smooth(0.2, 1.1, line_dist(np.c_[x, y, z], [(2.5, 1.2, 7.6), (2.7, 0.0, 9.0), (3.1, -1.3, 9.6)]))
    return np.maximum(pale, bib) * (1 - 0.6 * mask) * smooth(0.8, 0.85, p[:, 1])


suit_mask, COLLAR = outfit.suit_mask, outfit.COLLAR


def panel_d(p):
    """Signed metres into the sand panels: the hero layout with cleaner shoulder panels."""
    q = sym(p); ax, y, z = q.T
    zc = 0.2 + 0.04 * np.sin((y - 0.45) * 11)
    flank = np.minimum((0.04 + 0.02 * smooth(0.45, 0.65, y)) - np.abs(z - zc), (ax - 0.1) * 2)
    flank = np.minimum(flank, 0.66 - y)
    sh, el, wr = J['upperArmR'], J['foreArmR'], J['handR']

    def along(a, b):
        d = b - a; u = np.clip(((q - a) @ d) / (d @ d), 0, 1)
        return q - (a + u[:, None] * d), u
    ra, ua = along(sh, el); rb, ub = along(el, wr)
    da, db = np.linalg.norm(ra, axis=1), np.linalg.norm(rb, axis=1)
    k = smooth(-0.03, 0.03, da - db)[:, None]
    rad = norm(mix(ra, rb, k))
    outer = norm(mix(norm((1, 0.5, 0.1)), norm((0.5, 0.85, 0.1)), k))
    stripe = np.minimum(((rad * outer).sum(1) - 0.72) * 0.05, -0.045 - outfit.cuff_d(q))
    rl, ul = along(J['thighR'], J['shinR'])
    leg = (norm(rl) @ norm((1, 0.4, 0)) - 0.8) * 0.06
    s = np.maximum(0.87 - y, 0)
    yoke = np.minimum(ax - (0.08 + 5 * s ** 2), (0.075 - 0.2 * s) - np.abs(z - 0.2))
    yoke = np.minimum(yoke, y - (sh[1] - 0.07))
    body = np.maximum(flank, yoke)
    wa = smooth(0.085, 0.065, np.minimum(da, db)) * smooth(sh[0] - 0.015, sh[0] + 0.025, ax)
    wl = smooth(0.06, 0.0, z) * smooth(0.56, 0.52, y)
    return mix(mix(body, leg, wl), stripe, wa)


def is_head(p):
    return p[:, 1] > 0.8


def is_tail(p):
    return (p[:, 2] > 0.3) & (p[:, 1] <= 0.8)


def tail_frame(p):
    """Angle around the tail and distance along it."""
    c = np.stack([np.interp(p[:, 2], TAIL[:, 2], TAIL[:, i]) for i in range(2)], 1)
    return np.arctan2(p[:, 0] - c[:, 0], (p[:, 1] - c[:, 1]) * 2.5), p[:, 2]


def to_shot(p):
    """Carry points on the tail onto the centreline the tail photographs show."""
    s = np.linspace(0, 1, len(TAIL))
    u = np.interp(p[:, 2], TAIL[:, 2], s)
    at = lambda C: np.stack([np.interp(u, s, C[:, i]) for i in range(3)], 1)
    c = at(TAIL)
    q = p - c
    q[:, 0] *= np.interp(u, s, SHOT_W) / np.maximum(np.interp(u, s, TAIL_W), 0.02)
    q[:, 1] *= np.interp(u, s, SHOT_H) / np.maximum(np.interp(u, s, TAIL_H), 0.015)
    return q + at(SHOT_TAIL)


# ---------------------------------------------------------------- folds
# Lower-back creases: height, tilt, centre across the back, reach, depth, width.
CREASES = [(0.575, 0.10, -0.03, 0.11, 1.0, 0.011), (0.606, -0.16, 0.06, 0.07, 0.6, 0.009),
           (0.652, 0.22, -0.07, 0.08, 0.75, 0.013), (0.676, -0.05, 0.05, 0.1, 0.45, 0.01),
           (0.735, -0.25, 0.08, 0.06, 0.4, 0.012)]


def relief(p):
    """Neoprene folds in about -1..1. Those above the tail vary in spacing, reach and depth."""
    q = sym(p)
    el, sh, wr, kn = J['foreArmR'], J['upperArmR'], J['handR'], J['shinR']
    f = 0.8 * folds(q, el, norm(wr - sh), 0.07, 200)
    f += 0.6 * folds(q, mix(el, wr, 0.8), wr - el, 0.05, 230, 2)
    f += 0.5 * folds(q, sh + [-0.02, -0.07, -0.02], el - sh, 0.07, 160, 4)
    f += 0.8 * folds(q, kn, (0, -0.3, -1), 0.08, 180, 6)
    f += 0.8 * folds(q, (0.06, 0.5, 0.06), (0, 1, 0.2), 0.11, 140, 8)
    x, y, z = p.T
    back = smooth(0.22, 0.28, z) * smooth(0.52, 0.56, y) * smooth(0.8, 0.74, y)
    i = np.flatnonzero(back > 0)
    if len(i):
        wob = pl.noise(p[i] + 11, 16, 2) * 0.008
        g = np.zeros(len(i))
        for y0, tilt, cx, reach, depth, w in CREASES:
            d = (y[i] - y0 - tilt * x[i] - 1.2 * x[i] ** 2 + wob) / w
            # A soft ridge over a tighter crease.
            g += depth * (np.exp(-((d - 1.0) / 1.3) ** 2) - 0.8 * np.exp(-((d + 0.8) / 0.7) ** 2)) * np.exp(-((x[i] - cx) / reach) ** 2)
        f[i] += g * back[i]
    return f


# ---------------------------------------------------------------- damp fur clumps
_LOCKS = {}


def locks(n=512, count=220, seed=9):
    """Tileable damp clumps running along +v. Returns height, tone and glint, each in about -1..1."""
    if seed in _LOCKS:
        return _LOCKS[seed]
    rng = np.random.default_rng(seed)
    out, Z = np.zeros((3, n * n)), np.full(n * n, -1.0)
    for _ in range(count):
        cx, cy = rng.random(2) * n
        L, W = rng.uniform(130, 220), rng.uniform(11, 20)
        lean, tone, layer, shine = rng.normal(0, 12), rng.normal(0, 0.6), rng.random(), rng.uniform(0.2, 1.4)
        hair = rng.normal(0, 1, 11)
        ys = np.arange(int(L)); xs = np.arange(-int(W) - 30, int(W) + 31)
        t = (ys / L)[:, None]
        wid = W * (1 - 0.92 * t ** 1.4) * (0.6 + 0.4 * np.minimum(t * 4, 1))
        o = (xs[None] - lean * t * t) / wid
        inside = np.abs(o) < 1
        strand = np.interp(o, np.linspace(-1, 1, 11), hair)
        prof = np.sqrt(np.clip(1 - o * o, 0, 1))
        rise = smooth(0.0, 0.6, t) * (1 - 0.4 * smooth(0.8, 1, t))
        vals = [rise * prof + 0.08 * strand, np.broadcast_to(tone, o.shape) + 0.35 * strand,
                shine * smooth(0.25, 0.7, t) * (1 - smooth(0.85, 1, t)) * prof ** 2 * (0.7 + 0.3 * strand)]
        zz = np.broadcast_to(layer + t * 0.4, o.shape)[inside]
        k = (((int(cy) + ys)[:, None] % n) * n + (int(cx) + xs)[None] % n)[inside]
        top = zz > Z[k]
        Z[k[top]] = zz[top]
        for c, v in enumerate(vals):
            out[c, k[top]] = v[inside][top]
    T = np.stack([ndimage.gaussian_filter(c.reshape(n, n), (12, 3.5), mode='wrap') for c in out], -1)
    T = np.clip((T - T.mean((0, 1))) / T.std((0, 1)), -2.5, 2.5) / 2
    _LOCKS[seed] = T.astype(np.float32)
    return _LOCKS[seed]


def sample_locks(u, v, size, stretch=1.0):
    T = locks()
    co = np.stack([v / (size * stretch) * 512, u / size * 512])
    return np.stack([ndimage.map_coordinates(T[..., i], co, order=1, mode='grid-wrap') for i in range(3)])


def clumps(p):
    """(height, tone, glint) of lengthwise clumps on the tail, crown and back of the head, and their weight."""
    out, w = np.zeros((3, len(p))), np.zeros(len(p))
    tl, hd = is_tail(p), is_head(p)
    if tl.any():
        ang, along = tail_frame(p[tl])
        # Clumps narrow with the tail and gather toward the tip.
        out[:, tl] = sample_locks(ang * 0.1, along, 0.32, 1.4)
        w[tl] = smooth(0.36, 0.5, along) * (1 - 0.6 * smooth(1.4, 2.4, np.abs(ang))) * (1 - 0.5 * smooth(1.02, 1.18, along))
    if hd.any():
        q = p[hd]
        L = ((q - HO) @ HM) / HK
        # Over the crown from the brow, then straight down the nape.
        ang = np.arctan2(L[:, 0], L[:, 1] + 3.0)
        a = sample_locks(ang * 0.09, -L[:, 2] * HK, 0.2, 1.2)
        b = sample_locks(np.arctan2(q[:, 0], q[:, 2] - 0.16) * 0.1, -q[:, 1], 0.2, 1.2)
        k = smooth(-1.5, 2.0, L[:, 1])
        out[:, hd] = mix(b, a, k) * (1 + 0.4 * (1 - np.abs(2 * k - 1)))
        w[hd] = (1 - pale_at(q)) * smooth(3.5, -1.0, L[:, 2]) * smooth(0.0, 0.03, COLLAR(q))
    return out, w
