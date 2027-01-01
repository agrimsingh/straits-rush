"""Modelled Samanea saman foliage, shared by the Cycles baker and the tree grower (numpy only).
Local frame of a compound leaf: petiole at the origin, rachis along +Y, upper face toward +Z."""
import numpy as np

def nrm(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

def frame(y, up):
    """Rows X, Y, Z of a basis whose Y follows `y` and whose Z leans toward `up`."""
    y = nrm(y); x = np.cross(y, up)
    bad = np.linalg.norm(x, axis=-1) < 1e-4
    x = np.where(np.expand_dims(bad, -1), np.cross(y, [1.0, 0, 0.1]), x)
    x = nrm(x)
    return np.stack([x, y, np.cross(x, y)], -2)

# Leaflet outline: (t along midrib, s across). Oblique, rhomboid-oblong as in Samanea, with a midrib to fold on.
_rows = [(.16, .62, .5), (.42, 1.0, .78), (.7, .9, .74), (.9, .5, .42)]
_T = np.array([0] + [t for t, _, _ in _rows for _ in range(3)] + [1.0])
_S = np.array([0] + [-1, 0, 1] * len(_rows) + [0.0])
_W = np.array([0] + [w for _, l, r in _rows for w in (l, 0, r)] + [0])
TRI = [[0, 1, 2], [0, 2, 3]]
for _i in range(len(_rows) - 1):
    _a = 1 + 3 * _i
    TRI += [[_a, _a + 3, _a + 4], [_a, _a + 4, _a + 1], [_a + 1, _a + 4, _a + 5], [_a + 1, _a + 5, _a + 2]]
_a = 1 + 3 * (len(_rows) - 1)
TRI = np.array(TRI + [[_a, _a + 3, _a + 1], [_a + 1, _a + 3, _a + 2]])
# Coarse leaflet for distant bakes.
_T2 = np.array([0, .5, .5, 1.0]); _S2 = np.array([0, -1, 1, 0.0]); _W2 = np.array([0, 1.1, 1.0, 0])
TRI2 = np.array([[0, 1, 2], [1, 3, 2]])


class Geo:
    def __init__(self):
        self.v, self.f, self.uv, self.col, self.n = [], [], [], [], 0
        self.leaves = 0; self.area = 0.0

    def add(self, v, f, uv, col):
        self.v.append(v); self.f.append(f + self.n); self.uv.append(uv)
        self.col.append(np.broadcast_to(col, (len(v), 4))); self.n += len(v)

    def arrays(self):
        return [np.concatenate(a) for a in (self.v, self.f, self.uv, self.col)]


def stem(g, pts, r0, r1, col=(0.17, 0.18, 0.1, 0.1)):
    pts = np.asarray(pts, float); k = len(pts)
    d = nrm(np.gradient(pts, axis=0))
    B = frame(d, np.array([0.3, 0.2, 1.0]))
    a = np.array([0, 2.1, 4.2])
    ring = np.cos(a)[:, None] * B[:, None, 0] + np.sin(a)[:, None] * B[:, None, 2]
    r = np.linspace(r0, r1, k)[:, None, None]
    v = (pts[:, None] + ring * r).reshape(-1, 3)
    i = (np.arange(k - 1)[:, None] * 3 + np.arange(3)).ravel(); j = i - i % 3 + (i + 1) % 3
    f = np.concatenate([np.stack([i, i + 3, j], 1), np.stack([j, i + 3, j + 3], 1)])
    g.add(v, f, np.full((len(v), 2), 0.1), np.array(col))


def leaflets(g, base, B, L, wid, tint, rng, coarse=False):
    """B: (n,3,3) bases. tint: (n,4) rgb multiplier and translucency scale."""
    T, S, Wd, F = (_T2, _S2, _W2, TRI2) if coarse else (_T, _S, _W, TRI)
    n = len(base); m = len(T)
    y = T[None] * L[:, None]
    x = S[None] * Wd[None] * wid[:, None] * 0.5
    # Fold along the midrib and arch downward toward the tip.
    z = np.abs(x) * rng.uniform(0.1, 0.5, (n, 1)) - (T[None] ** 2) * L[:, None] * rng.uniform(0.05, 0.3, (n, 1))
    loc = np.stack([x, y, z], -1)
    v = np.einsum('nmk,nkj->nmj', loc, B) + base[:, None]
    cell = rng.integers(0, 4, (n, 1))
    u = (cell + 0.5 + S[None] * 0.46) / 4; w = 0.02 + T[None] * np.ones((n, 1)) * 0.96
    f = (F[None] + (np.arange(n) * m)[:, None, None]).reshape(-1, 3)
    g.add(v.reshape(-1, 3), f, np.stack([u, w], -1).reshape(-1, 2), np.repeat(tint, m, 0))
    g.area += float((L * wid * 0.68).sum())


def leaf_tint(rng, n, young=0.0):
    k = rng.normal(1, 0.16, n); h = rng.normal(0, 0.06, n) + young * 0.12
    k = k * (1 + young * 0.25)
    # Darker, older leaflets pass less light.
    t = np.stack([k * (1 + h), k, k * (1 - h), np.clip(k, 0.7, 1.3) * (1 + young * 0.25)], 1)
    old = rng.random(n) < 0.008
    t[old] = [1.5, 1.22, 0.85, 0.9]
    return t


def compound(g, o, B, L, rng, scale=1.0, coarse=False, young=0.0, tone=None):
    """One bipinnate leaf of length L, held fairly flat. `scale` enlarges leaflets for distant bakes."""
    o = np.asarray(o, float)
    droop = rng.uniform(0.06, 0.16)
    rach = lambda t: np.array([0, t * L, -droop * L * t * t])
    world = lambda p: o + np.asarray(p) @ B
    if not coarse:
        stem(g, world([rach(t) for t in (0, .35, .7, 1)]), 0.004, 0.002, (0.3, 0.3, 0.2, 0.2))
    pairs = 4 if not coarse else 3
    base, dirs, ups, lens = [], [], [], []
    tone = np.ones(4) if tone is None else tone
    for i in range(pairs):
        t = 0.15 + 0.85 * (i + 0.2) / pairs if i < pairs - 1 else 0.93
        q = (i + 1) / pairs
        for sd in (-1, 1):
            ang = np.radians(rng.uniform(52, 66) - 22 * q)
            pl = L * (0.4 + 0.22 * q) * rng.uniform(0.92, 1.08)
            d = nrm([sd * np.sin(ang), np.cos(ang), rng.uniform(-0.15, 0.1)])
            p0 = rach(t)
            if not coarse:
                stem(g, world([p0, p0 + d * pl]), 0.0025, 0.0015, (0.3, 0.3, 0.2, 0.2))
            side = nrm(np.cross(d, [0, 0, 1]))
            npair = max(2, int(round((3 + 3 * q) / scale ** 0.9)))
            for j in range(npair):
                s = 0.15 + 0.85 * (j + 0.6) / npair
                for e in (-1, 1):
                    a = np.radians(rng.uniform(50, 65) - (28 if j == npair - 1 else 0))
                    ld = d * np.cos(a) + side * e * np.sin(a) + [0, 0, rng.uniform(-0.2, 0.15)]
                    base.append(p0 + d * pl * s); dirs.append(ld)
                    ups.append(rng.normal(0, 0.22, 3) + [0, 0, 1])
                    lens.append(L * (0.13 + 0.08 * s) * (0.85 + 0.25 * q) * scale * rng.uniform(0.9, 1.1))
    base, dirs, ups, lens = map(np.array, (base, dirs, ups, lens))
    LB = frame(dirs @ B, ups @ B)
    # Each compound leaf has its own age and tone; a rare one is yellowing.
    k, h = rng.normal(1, 0.16), rng.normal(0, 0.06)
    own = np.array([k * (1 + h), k, k * (1 - h), np.clip(k + h, 0.75, 1.25)])
    if rng.random() < 0.004: own = np.array([1.45, 1.18, 0.85, 1.0])
    leaflets(g, world(base), LB, lens, lens * 0.6, leaf_tint(rng, len(lens), young) * tone * own, rng, coarse)
    g.leaves += 1


def sprig(g, n, L, rng, scale=1.0, young=0.0):
    """A zigzag twig along +Y carrying alternate compound leaves, each one readable on its own."""
    tl = L * (0.5 + 0.12 * n)
    ts = np.linspace(0, 1, 6)
    pts = np.column_stack([np.array([0, 1, -0.6, 0.8, -0.5, 0.3]) * L * 0.025 * rng.choice([-1, 1]), ts * tl, np.sin(ts * 2.6) * L * 0.12])
    stem(g, pts, 0.005, 0.003, (0.42, 0.4, 0.3, 0.1))
    tone = np.array([rng.normal(1, 0.06)] * 3 + [1.0])
    for i in range(n):
        t = 0.12 + 0.88 * i / max(n - 1, 1)
        o = np.array([np.interp(t, ts, pts[:, k]) for k in range(3)])
        sd = 1 if i % 2 else -1
        a = np.radians(rng.uniform(70, 95) - 35 * t) * sd if i < n - 1 else rng.uniform(-0.25, 0.25)
        ld = nrm([np.sin(a), np.cos(a), rng.uniform(-0.2, 0.3)])
        up = nrm(np.array([0, 0, 1.0]) + rng.normal(0, 0.3, 3))
        compound(g, o, frame(ld, up), L * rng.uniform(0.85, 1.12), rng, scale, False, young if i == n - 1 else 0, tone)
    return pts


def shoot(g, o, d, n, L, rng, scale=1.0, coarse=False, young=0.0, spread=1.0, tone=None, lift=0.0):
    """A twig tip carrying a spiral of compound leaves."""
    o = np.asarray(o, float); d = nrm(d)
    F = frame(d, [0, 0, 1.0])
    tl = L * 0.3
    tone = np.array([1, 1, 1, 1.0]) * rng.normal(1, 0.1) if tone is None else tone
    tone = tone.copy(); tone[3] = 1
    if not coarse: stem(g, [o - d * tl, o], 0.006, 0.004, (0.4, 0.38, 0.25, 0.1))
    ph = rng.uniform(0, 6.28)
    for i in range(n):
        a = ph + i * 2.4
        rad = np.cos(a) * F[0] + np.sin(a) * F[2] * 0.5
        ld = nrm(d * 0.8 + rad * spread + np.array([0, 0, lift]) + rng.normal(0, 0.15, 3))
        up = nrm(np.array([0, 0, 1.0]) + rng.normal(0, 0.3, 3) + rad * 0.3)
        compound(g, o - d * tl * (i / n), frame(ld, up), L * rng.uniform(0.85, 1.15), rng, scale, coarse, young if i < 1 else 0, tone)


def flower(g, o, rng, r=0.045):
    """Pink powder-puff head: radiating stamens."""
    n = 40
    d = nrm(rng.normal(0, 1, (n, 3)) + [0, 0, 0.6])
    B = frame(d, [0.2, 0.1, 1.0])
    leaflets(g, np.repeat(np.asarray(o)[None], n, 0), B, np.full(n, r), np.full(n, r * 0.25), np.tile([4.0, 1.6, 3.6, 0.5], (n, 1)), rng, True)


def fern(g, o, d, L, rng):
    """Arching pinnate frond of an epiphytic basket fern."""
    o = np.asarray(o, float); d = nrm(d)
    ts = np.linspace(0, 1, 22)
    pts = o + ts[:, None] * d * L - np.outer(ts ** 2, [0, 0, 0.45 * L])
    stem(g, pts, 0.006, 0.002, (0.25, 0.22, 0.1, 0.2))
    tg = nrm(np.gradient(pts, axis=0)); side = nrm(np.cross(tg, [0, 0, 1.0]))
    base, dirs, lens = [], [], []
    for i in range(3, 21):
        for e in (-1, 1):
            base.append(pts[i]); dirs.append(tg[i] * 0.6 + side[i] * e + [0, 0, rng.uniform(-0.3, 0.1)])
            lens.append(L * 0.2 * np.sin(np.pi * (ts[i] * 0.9 + 0.05)) + 0.02)
    lens = np.array(lens)
    leaflets(g, np.array(base), frame(np.array(dirs), [0, 0, 1.0]), lens, lens * 0.4, leaf_tint(rng, len(lens), 0.5), rng)
