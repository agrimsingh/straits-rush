"""Modelled Cyrtophyllum fragrans foliage, shared by the Cycles baker and the tree grower (numpy only).
Local frame of a shoot: base at the origin, twig along +Y, upper face toward +Z."""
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

# Leaf outline: (t along midrib, s across). Elliptic blade with a wedge base and a drawn-out tip, with a midrib to fold on.
_rows = [(.16, .55, .55), (.36, .95, .95), (.55, 1.0, 1.0), (.72, .72, .72), (.86, .28, .28)]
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
_T2 = np.array([0, .5, .5, 1.0]); _S2 = np.array([0, -1, 1, 0.0]); _W2 = np.array([0, 1.05, 1.05, 0])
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
    pts = np.asarray(pts, float)
    if len(pts) == 2: pts = np.linspace(pts[0], pts[1], 5)
    k = len(pts)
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
    g.area += float((L * wid * 0.62).sum())


def leaf_tint(rng, n, young=0.0):
    k = np.clip(rng.normal(1, 0.16, n), 0.6, 1.4); h = rng.normal(0, 0.06, n) + young * 0.12
    k = k * (1 + young * 0.25)
    # Darker, older leaflets pass less light.
    t = np.stack([k * (1 + h), k, k * (1 - h), np.clip(k, 0.7, 1.3) * (1 + young * 0.25)], 1)
    old = rng.random(n) < 0.006
    t[old] = [1.5, 1.22, 0.85, 0.9]
    return t



TWIG = (0.62, 0.56, 0.42, 0.2)
LEAF = 0.105  # blade length in metres; NParks gives 5-13 cm


def compound(g, o, B, L, rng, scale=1.0, coarse=False, young=0.0, tone=None):
    """One leafy shoot of length L carrying opposite pairs of simple leaves. Each pair turns about a
    quarter turn from the last and the blades twist back toward the light. `scale` enlarges blades for distant bakes."""
    o = np.asarray(o, float)
    bend = rng.uniform(-0.08, 0.16); sway = rng.uniform(-0.08, 0.08)
    axis = lambda t: np.stack([sway * L * t * t, t * L, -bend * L * t * t], -1)
    world = lambda p: o + np.asarray(p) @ B
    if not coarse:
        stem(g, world(axis(np.array([0, .35, .7, .97]))), 0.0032 * scale ** 0.7, 0.0018 * scale ** 0.7, (0.7, 0.66, 0.45, 0.3))
    pairs = max(2, int(round(L / (0.046 * scale ** 0.95))))
    j = np.repeat(np.arange(pairs), 2); e = np.tile([-1.0, 1.0], pairs); n = len(j)
    q = (j + 1) / pairs
    t = 0.06 + 0.94 * (j + rng.uniform(0.3, 0.9, pairs)[j]) / pairs
    t[-2:] = 0.98
    # Decussate pairs, partly flattened into one plane.
    roll = (j % 2 * 2 - 1) * rng.uniform(0.35, 0.75) + rng.normal(0, 0.2, n)
    side = np.column_stack([np.cos(roll) * e, np.zeros(n), np.sin(roll) * e])
    a = np.radians(rng.uniform(52, 70, n) - 30 * q ** 3)
    d = side * np.sin(a)[:, None] + np.outer(np.cos(a), [0, 1, 0]) + rng.normal(0, 0.12, (n, 3)) + [0, 0, 0.12]
    up = np.array([0, 0, 1.0]) + side * 0.4 + rng.normal(0, 0.4, (n, 3))
    lens = LEAF * scale * (1.05 - 0.3 * q ** 4) * rng.uniform(0.85, 1.15, n)
    tone = np.ones(4) if tone is None else tone
    # Each shoot has its own age and tone; the youngest pair at the tip is lighter.
    k, h = rng.normal(1, 0.15), rng.normal(0, 0.05)
    own = np.array([k * (1 + h), k, k * (1 - h), np.clip(k + h, 0.75, 1.25)])
    tint = leaf_tint(rng, n, young) * tone * own
    tint[-2:] *= [1.14, 1.1, 1.0, 1.1]
    base = axis(t) + nrm(d) * 0.006 * scale
    leaflets(g, world(base), frame(d @ B, up @ B), lens, lens * 0.44, tint, rng, coarse)
    g.leaves += n


def sprig(g, n, L, rng, scale=1.0, young=0.0, fan=1.0, coarse=False):
    """A branchlet along +Y: a leading shoot and n side shoots in opposite or staggered pairs."""
    tl = L * (1.0 + 0.3 * n)
    ts = np.linspace(0, 1, 6)
    pts = np.column_stack([np.sin(ts * 3 + rng.uniform(0, 3)) * L * 0.06, ts * tl, np.sin(ts * 2.6) * L * 0.12])
    if not coarse: stem(g, pts, 0.0045 * scale ** 0.7, 0.0025 * scale ** 0.7, TWIG)
    tone = np.array([rng.normal(1, 0.06)] * 3 + [1.0])
    sd = rng.choice([-1, 1])
    for i in range(n):
        t = 0.08 + 0.8 * (i + rng.uniform(0.2, 0.8)) / n
        o = np.array([np.interp(t, ts, pts[:, k]) for k in range(3)])
        sd = -sd
        a = np.radians((rng.uniform(50, 70) - 20 * t) * fan) * sd
        ld = nrm([np.sin(a), np.cos(a), rng.uniform(-0.15, 0.35)])
        up = nrm(np.array([0, 0, 1.0]) + rng.normal(0, 0.25, 3))
        compound(g, o, frame(ld, up), L * rng.uniform(0.8, 1.15) * (1.15 - 0.4 * t), rng, scale, coarse, young * 0.5, tone)
    compound(g, pts[1], frame([rng.normal(0, 0.1), 1, 0.05], [0, 0, 1.0]), tl * 0.95, rng, scale, coarse, young, tone)
    return pts


def tuft(g, R, groups, per, rng, scale=1.0, view=(0, -1, 0), droop=0.5, tall=1.0, coarse=False):
    """A clump for mid and far cards, in world axes (Z up). Several separate plumes of shoots sit on an
    irregular shell with gaps between them. Outer shoots arch over and hang, as tembusu sprays do.
    Shade is baked per shoot: the lit outside is bright and the core dark, so the clump keeps its form
    once mips have averaged single leaves away."""
    view = nrm(view)
    light = nrm([0.35, -0.45, 0.85])
    L = 0.2 * scale ** 0.8
    shape = np.array([rng.uniform(0.85, 1.15), 0.8, tall * rng.uniform(0.9, 1.15)])
    root = np.array([0, 0, -0.75 * R * shape[2]])
    ph = rng.uniform(0, 6.28)
    for i in range(groups):
        z = 1 - 1.7 * (i + 0.5) / groups
        a = ph + i * 2.4 + rng.uniform(-0.4, 0.4)
        rr = np.sqrt(1 - z * z)
        out = np.array([rr * np.cos(a), rr * np.sin(a), z])
        c = out * R * rng.uniform(0.35, 0.8) * shape
        gt = rng.normal(1, 0.14)
        if not coarse:
            stem(g, [c * 0.4 + root * 0.3, c], 0.006, 0.003, (0.45, 0.42, 0.32, 0.2))
        pr = R * 0.8 / groups ** 0.4
        for j in range(per):
            q = rng.normal(0, 1, 3); q = nrm(q + out * 0.8)
            p = c + q * pr * rng.uniform(0.2, 1.0) * [1, 1, 1.2]
            # Shoots leave upward near the top and hang further down the plume.
            hang = droop * (1.1 - 0.9 * (z + 0.7) / 1.7) + rng.normal(0, 0.3)
            d = nrm(q * [1, 1, 0.5] + out * 0.5 + [0, 0, 0.55 - 1.6 * hang])
            o = p - d * L * 0.5
            n_ = nrm(p / shape)
            depth = np.clip(np.linalg.norm(p / shape) / (R * 1.15), 0, 1)
            lit = 0.5 + 0.5 * (n_ @ light)
            front = 0.5 + 0.5 * (n_ @ view)
            local = 0.5 + 0.5 * (q @ light)
            k = (0.35 + 0.75 * depth ** 1.5) * (0.55 + 0.8 * lit) * (0.7 + 0.5 * front) * (0.75 + 0.5 * local) * gt
            k = float(np.clip(k * 1.5, 0.45, 1.8))
            h = (k - 1) * 0.08
            tone = np.array([k * (1 + h), k, k * (1 - h), np.clip(0.6 + 0.5 * k, 0.6, 1.4)])
            up = nrm(n_ + [0, 0, 0.8] + rng.normal(0, 0.4, 3))
            compound(g, o, frame(d, up), L * rng.uniform(0.8, 1.25), rng, scale, coarse, 0, tone)
    return g
