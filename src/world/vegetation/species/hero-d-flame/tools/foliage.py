"""Modelled Peltophorum pterocarpum foliage, shared by the Cycles baker and the tree grower (numpy only).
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

# Leaflet outline: (t along midrib, s across). Oblong with an oblique base as in Peltophorum, with a midrib to fold on.
_rows = [(.12, .75, .5), (.4, 1.0, .9), (.75, .95, .88), (.93, .6, .55)]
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
    g.area += float((L * wid * 0.68).sum())


def leaf_tint(rng, n, young=0.0):
    k = rng.normal(1, 0.1, n); h = rng.normal(0, 0.05, n) + young * 0.12
    k = k * (1 + young * 0.25)
    # Darker, older leaflets pass less light.
    t = np.stack([k * (1 + h), k, k * (1 - h), np.clip(k, 0.7, 1.3) * (1 + young * 0.25)], 1)
    old = rng.random(n) < 0.008
    t[old] = [1.5, 1.22, 0.85, 0.9]
    return t



# Non-leaf parts are marked in the translucency channel: 4 = petal, 8 = rusty stalk, bud or pod.
PETAL, RUST = 4.0, 8.0
TWIG = (0.6, 0.55, 0.38, 0.2)


def compound(g, o, B, L, rng, scale=1.0, coarse=False, young=0.0, tone=None):
    """One fern-like bipinnate leaf of length L. `scale` enlarges leaflets for distant bakes."""
    o = np.asarray(o, float)
    droop = rng.uniform(0.1, 0.25)
    rach = lambda t: np.array([0, t * L, -droop * L * t * t])
    world = lambda p: o + np.asarray(p) @ B
    if not coarse:
        stem(g, world([rach(t) for t in (0, .35, .7, 1)]), 0.004, 0.0022, (0.85, 0.8, 0.5, 0.3))
    pairs = 8 if not coarse else 5
    base, dirs, ups, lens = [], [], [], []
    tone = np.ones(4) if tone is None else tone
    for i in range(pairs):
        q = i / (pairs - 1)
        t = 0.14 + 0.82 * q
        prof = 0.62 + 0.38 * np.sin(np.pi * (0.15 + 0.8 * q))
        for sd in (-1, 1):
            ang = np.radians(rng.uniform(62, 72) - 22 * q)
            pl = L * 0.42 * prof * rng.uniform(0.93, 1.07)
            d = nrm([sd * np.sin(ang), np.cos(ang), rng.uniform(-0.12, 0.12)])
            p0 = rach(t)
            if not coarse:
                stem(g, world([p0, p0 + d * pl]), 0.0022, 0.0014, (0.85, 0.82, 0.55, 0.3))
            side = nrm(np.cross(d, [0, 0, 1]))
            npair = max(3, int(round(13 * (0.6 + 0.4 * prof) / scale ** 0.9)))
            j = np.repeat(np.arange(npair), 2); e = np.tile([-1, 1], npair)
            s = 0.08 + 0.92 * (j + 0.5) / npair
            a = np.radians(rng.uniform(62, 76, len(j)))
            ld = d * np.cos(a)[:, None] + side * (e * np.sin(a))[:, None] + np.outer(rng.uniform(0.0, 0.3, len(j)), [0, 0, 1])
            base.append(p0 + np.outer(pl * s, d)); dirs.append(ld)
            ups.append(rng.normal(0, 0.2, (len(j), 3)) + [0, 0, 1])
            lens.append(L * 0.064 * (1 - 0.35 * np.abs(s - 0.4)) * scale * rng.uniform(0.9, 1.1, len(j)))
    base, dirs, ups, lens = map(np.concatenate, (base, dirs, ups, lens))
    LB = frame(dirs @ B, ups @ B)
    # Each compound leaf has its own age and tone; a rare one is yellowing.
    k, h = rng.normal(1, 0.14), rng.normal(0, 0.06)
    own = np.array([k * (1 + h), k, k * (1 - h), np.clip(k + h, 0.75, 1.25)])
    if rng.random() < 0.004: own = np.array([1.45, 1.18, 0.85, 1.0])
    leaflets(g, world(base), LB, lens, lens * 0.48, leaf_tint(rng, len(lens), young) * tone * own, rng, coarse)
    g.leaves += 1


def sprig(g, n, L, rng, scale=1.0, young=0.0, fan=1.0):
    """A short twig along +Y carrying alternate compound leaves that fan apart."""
    tl = L * (0.12 + 0.1 * n)
    ts = np.linspace(0, 1, 5)
    pts = np.column_stack([np.array([0, 1, -0.5, 0.6, 0]) * L * 0.015 * rng.choice([-1, 1]), ts * tl, np.sin(ts * 2.6) * L * 0.06])
    stem(g, pts, 0.005, 0.0035, TWIG)
    tone = np.array([rng.normal(1, 0.06)] * 3 + [1.0])
    for i in range(n):
        t = 0.3 + 0.7 * i / max(n - 1, 1)
        o = np.array([np.interp(t, ts, pts[:, k]) for k in range(3)])
        sd = 1 if i % 2 else -1
        a = np.radians((rng.uniform(70, 95) - 40 * t) * fan) * sd if i < n - 1 else rng.uniform(-0.2, 0.2)
        ld = nrm([np.sin(a), np.cos(a), rng.uniform(-0.15, 0.3)])
        up = nrm(np.array([0, 0, 1.0]) + rng.normal(0, 0.22, 3))
        compound(g, o, frame(ld, up), L * rng.uniform(0.85, 1.12), rng, scale, False, young if i == n - 1 else 0, tone)
    return pts


def shoot(g, o, d, n, L, rng, scale=1.0, coarse=False, young=0.0, spread=1.0, tone=None, lift=0.0):
    """A twig tip carrying a rosette of compound leaves."""
    o = np.asarray(o, float); d = nrm(d)
    F = frame(d, [0, 0, 1.0])
    tl = L * 0.3
    tone = np.array([1, 1, 1, 1.0]) * rng.normal(1, 0.1) if tone is None else tone
    tone = tone.copy(); tone[3] = 1
    if not coarse: stem(g, [o - d * tl, o], 0.007, 0.005, TWIG)
    ph = rng.uniform(0, 6.28)
    for i in range(n):
        a = ph + i * 2.4
        rad = np.cos(a) * F[0] + np.sin(a) * F[2] * 0.5
        ld = nrm(d * 0.8 + rad * spread + np.array([0, 0, lift]) + rng.normal(0, 0.15, 3))
        up = nrm(np.array([0, 0, 1.0]) + rng.normal(0, 0.3, 3) + rad * 0.3)
        compound(g, o - d * tl * (i / n), frame(ld, up), L * rng.uniform(0.85, 1.15), rng, scale, coarse, young if i < 1 else 0, tone)


def blobs(g, c, N, r, tint, rng, petals=5, coarse=False):
    """Flowers centred at c, facing N. Each petal is a cupped fan with its own shade, so the flower reads as crinkled."""
    n = len(c)
    if not n: return
    B = frame(rng.normal(0, 1, (n, 3)) + N * 0.01, N)
    ang = (np.arange(petals) * 2 * np.pi / petals)[None] + rng.uniform(0, 6.28, (n, 1))
    d = np.cos(ang)[..., None] * B[:, None, 0] + np.sin(ang)[..., None] * B[:, None, 1] + B[:, None, 2] * rng.uniform(0.1, 0.9, (n, petals, 1))
    P = frame(d.reshape(-1, 3), np.repeat(N, petals, 0) + rng.normal(0, 0.35, (n * petals, 3)))
    L = np.repeat(r, petals) * rng.uniform(0.8, 1.2, n * petals)
    t = np.repeat(tint, petals, 0).astype(float)
    v = rng.uniform(0.78, 1.2, n * petals)
    t[:, :3] *= np.column_stack([v, v ** 1.3, v])
    area = g.area
    leaflets(g, np.repeat(c, petals, 0), P, L, L * 1.05, t, rng, coarse)
    g.area = area


def beads(g, c, r, tint):
    """Round buds: three crossed diamonds each."""
    n = len(c)
    if not n: return
    ax = np.eye(3)[[0, 0, 1, 1, 0, 1, 2, 2, 0, 0, 2, 2]] * np.array([1, -1, 1, -1] * 3)[:, None]
    v = c[:, None] + ax[None] * r[:, None, None]
    f = np.array([[0, 2, 1], [0, 1, 3], [4, 6, 5], [4, 5, 7], [8, 10, 9], [8, 9, 11]])
    g.add(v.reshape(-1, 3), (f[None] + (np.arange(n) * 12)[:, None, None]).reshape(-1, 3), np.full((n * 12, 2), 0.12), np.repeat(tint, 12, 0))


def panicle(g, o, d, H, rng, k=1.0, coarse=False, pods=0.0, open_=0.6):
    """Erect terminal panicle: an open, branching rusty frame. Florets open in a band along each
    raceme and every raceme ends in a spike of rust-brown buds. `open_` is the share of each raceme in flower."""
    o = np.asarray(o, float); d = nrm(d); F = frame(d, [0.3, 0.1, 0.2] if abs(d[2]) > 0.9 else [0, 0, 1.0])
    rust = (1.0, 1.0, 1.0, RUST); stalk = (0.9, 1.1, 1.0, RUST)
    bend = F[0] * rng.normal(0, 0.08) * H
    axis = lambda t: o + d * H * t + bend * t * t
    stem(g, [axis(t) for t in np.linspace(0, 0.97, 6)], 0.0034 * k, 0.0018 * k, stalk)
    racemes = [(axis(0.55), d, H * 0.45, np.zeros(3))]
    nb = 5 if not coarse else 4
    ph = rng.uniform(0, 6.28)
    for i in range(nb):
        t = 0.25 + 0.35 * i / nb; a = ph + i * 2.4
        side = np.cos(a) * F[0] + np.sin(a) * F[2]
        rd = nrm(d * 0.7 + side * rng.uniform(1.0, 1.5))
        ln = H * (0.72 - 0.6 * t) * rng.uniform(0.85, 1.15)
        racemes.append((axis(t), rd, ln, d * ln * 0.4))
    C, N, R, T, bud = [], [], [], [], []
    warm = rng.uniform(-0.05, 0.05)
    for (p0, rd, ln, lift) in racemes:
        at = lambda t: p0 + rd * ln * t + lift * t * t
        if not coarse and lift.any(): stem(g, [at(t) for t in np.linspace(0, 0.97, 5)], 0.0025 * k, 0.0016 * k, stalk)
        G = frame(rd, [0.2, 0.3, 1.0] if abs(rd[2]) < 0.9 else [1.0, 0, 0.1])
        t0 = 0.3; t1 = t0 + (0.95 - t0) * np.clip(open_ + rng.normal(0, 0.12), 0.1, 0.9)
        m = 5 if not coarse else 4
        for j in range(m):
            t = t0 + (t1 - t0) * (j + rng.uniform(0, 0.7)) / m; a = j * 2.4 + ph
            out = nrm(np.cos(a) * G[0] + np.sin(a) * G[2] + rd * 0.4)
            C.append(at(t) + out * 0.028 * k); N.append(out); bud.append(False)
            R.append((0.022 if not coarse else 0.02) * k * rng.uniform(0.85, 1.15))
            v = rng.normal(1, 0.12)
            T.append([v, v * (1 + warm + rng.normal(0, 0.05)), v, PETAL])
        m = 12 if not coarse else 3
        for j in range(m):
            u = j / (m - 1); t = t1 + 0.03 + (0.97 - t1) * u; a = j * 2.4 + ph
            out = nrm(np.cos(a) * G[0] + np.sin(a) * G[2] + rd * 0.5)
            C.append(at(t) + out * 0.008 * k * (1.1 - 0.5 * u)); N.append(out); bud.append(True)
            R.append((0.0062 if not coarse else 0.014) * k * (1.15 - 0.45 * u))
            v = rng.normal(0.85, 0.15); T.append([v, v * 0.9, v, RUST])
    C, N, R, T, bud = map(np.array, (C, N, R, T, bud))
    blobs(g, C[~bud], N[~bud], R[~bud], T[~bud], rng, 5 if not coarse else 3, coarse)
    if coarse: blobs(g, C[~bud], N[~bud], R[~bud] * 1.5, T[~bud], rng, 3, True)
    beads(g, C[bud], R[bud], T[bud])
    if not coarse:
        # Reddish-brown mark at the heart of each floret.
        blobs(g, C[~bud] + N[~bud] * 0.006 * k, N[~bud], R[~bud] * 0.2, np.tile(rust, ((~bud).sum(), 1)), rng, 3, True)
    np_ = int(round(pods * 8))
    if np_:
        a = rng.uniform(0, 6.28, np_)
        pd = nrm(np.outer(np.cos(a), F[0]) + np.outer(np.sin(a), F[2]) + d * 0.8)
        L = rng.uniform(0.07, 0.1, np_) * k
        v = rng.uniform(0.8, 1.3, np_)
        area = g.area
        leaflets(g, np.repeat(axis(0.3)[None], np_, 0), frame(pd, rng.normal(0, 1, (np_, 3))), L, L * 0.3, np.column_stack([v * 1.2, v * 0.8, v, np.full(np_, RUST)]), rng, coarse)
        g.area = area
