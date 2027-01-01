"""Modelled foliage of Hopea odorata and Sterculia parviflora, shared by the Cycles baker and the tree grower
(numpy only). Local frame of a shoot: base at the origin, twig along +Y, upper face toward +Z."""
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


def outline(rows):
    """Blade mesh from (t along midrib, half width) rows, with a midrib to fold on."""
    T = np.array([0] + [t for t, _ in rows for _ in range(3)] + [1.0])
    S = np.array([0] + [-1, 0, 1] * len(rows) + [0.0])
    W = np.array([0] + [x for _, w in rows for x in (w, 0, w)] + [0])
    F = [[0, 1, 2], [0, 2, 3]]
    for i in range(len(rows) - 1):
        a = 1 + 3 * i
        F += [[a, a + 3, a + 4], [a, a + 4, a + 1], [a + 1, a + 4, a + 5], [a + 1, a + 5, a + 2]]
    a = 1 + 3 * (len(rows) - 1)
    return T, S, W, np.array(F + [[a, a + 3, a + 1], [a + 1, a + 3, a + 2]])


COARSE = (np.array([0, .45, .45, 1.0]), np.array([0, -1, 1, 0.0]), np.array([0, 1.05, 1.05, 0]), np.array([[0, 1, 2], [1, 3, 2]]))
MID = outline([(.25, .85), (.55, 1.0), (.82, .5)])

# leaf: blade length in metres (NParks: Hopea 7-14 x 3-7 cm, Sterculia 8-20 x 4-10 cm).
SPECIES = {
    'hopea': dict(leaf=0.115, wide=0.44, sickle=0.07, stalk=0.012, shoot=0.26, step=0.03, hang=0.25,
                  mesh=outline([(.12, .7), (.3, 1.0), (.5, .9), (.7, .58), (.87, .2)]), twig=(0.55, 0.45, 0.36, 0.2)),
    'sterculia': dict(leaf=0.165, wide=0.5, sickle=0.0, stalk=0.05, shoot=0.3, step=0.0, hang=0.4,
                      mesh=outline([(.08, .7), (.25, .97), (.5, 1.0), (.72, .88), (.88, .45)]), twig=(0.6, 0.55, 0.48, 0.2)),
}
SP = SPECIES['hopea']


def use(name):
    global SP
    SP = SPECIES[name]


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
    """B: (n,3,3) bases. tint: (n,4) rgb multiplier and translucency scale. `coarse` is 0, 1 or 2."""
    T, S, Wd, F = (SP['mesh'], MID, COARSE)[int(coarse)]
    n = len(base); m = len(T)
    y = T[None] * L[:, None]
    x = S[None] * Wd[None] * wid[:, None] * 0.5 + SP['sickle'] * L[:, None] * np.sin(np.pi * T[None]) * rng.choice([-1, 1], (n, 1))
    # Fold along the midrib and arch downward toward the tip.
    z = np.abs(x) * rng.uniform(0.1, 0.4, (n, 1)) - (T[None] ** 2) * L[:, None] * rng.uniform(0.05, 0.3, (n, 1))
    loc = np.stack([x, y, z], -1)
    v = np.einsum('nmk,nkj->nmj', loc, B) + base[:, None]
    cell = rng.integers(0, 4, (n, 1))
    u = (cell + 0.5 + S[None] * 0.46) / 4; w = 0.02 + T[None] * np.ones((n, 1)) * 0.96
    f = (F[None] + (np.arange(n) * m)[:, None, None]).reshape(-1, 3)
    g.add(v.reshape(-1, 3), f, np.stack([u, w], -1).reshape(-1, 2), np.repeat(tint, m, 0))
    g.area += float((L * wid * 0.65).sum())


def leaf_tint(rng, n, young=0.0):
    k = np.clip(rng.normal(1, 0.16, n), 0.6, 1.4); h = rng.normal(0, 0.06, n) + young * 0.12
    k = k * (1 + young * 0.25)
    # Darker, older leaflets pass less light.
    t = np.stack([k * (1 + h), k, k * (1 - h), np.clip(k, 0.7, 1.3) * (1 + young * 0.25)], 1)
    old = rng.random(n) < 0.006
    t[old] = [1.5, 1.22, 0.85, 0.9]
    return t


def shoot(g, o, B, L, rng, scale=1.0, coarse=0, young=0.0, tone=None):
    """One leafy shoot of length L. Hopea carries alternate leaves in two ranks along a slender twig.
    Sterculia gathers long-stalked leaves in a spiral rosette at the twig tip. `scale` enlarges blades for distant bakes."""
    o = np.asarray(o, float)
    bend = rng.uniform(-0.05, 0.18); sway = rng.uniform(-0.08, 0.08)
    axis = lambda t: np.stack([sway * L * t * t, t * L, -bend * L * t * t], -1)
    world = lambda p: o + np.asarray(p) @ B
    rosette = SP['step'] == 0
    if coarse < 2:
        r0 = (0.006 if rosette else 0.003) * scale ** 0.7
        stem(g, world(axis(np.array([0, .35, .7, .97]))), r0, r0 * 0.55, SP['twig'])
    if rosette:
        n = int(rng.integers(7, 11)); j = np.arange(n); q = (j + 1) / n
        t = 0.72 + 0.28 * q
        roll = j * 2.4 + rng.normal(0, 0.25, n)
        side = np.column_stack([np.cos(roll), np.zeros(n), np.sin(roll) * 0.6])
        a = np.radians(rng.uniform(60, 85, n) - 35 * q ** 2)
        lens = SP['leaf'] * scale * (1.08 - 0.3 * q ** 3) * rng.uniform(0.85, 1.15, n)
        stalk = SP['stalk'] * scale * rng.uniform(0.7, 1.3, n)
    else:
        n = max(4, int(round(L / (SP['step'] * scale ** 0.95)))); j = np.arange(n); q = (j + 1) / n
        t = 0.08 + 0.92 * (j + rng.uniform(0.5, 1.0, n)) / n
        e = np.where(j % 2, 1.0, -1.0); roll = rng.normal(0, 0.45, n)
        side = np.column_stack([np.cos(roll) * e, np.zeros(n), np.sin(roll)])
        a = np.radians(rng.uniform(50, 68, n) - 35 * q ** 6)
        lens = SP['leaf'] * scale * (1.05 - 0.25 * q ** 5) * rng.uniform(0.85, 1.15, n)
        stalk = np.full(n, SP['stalk'] * scale)
    d = nrm(side * np.sin(a)[:, None] + np.outer(np.cos(a), [0, 1, 0]) + rng.normal(0, 0.12, (n, 3)))
    root = axis(t); base = root + d * stalk[:, None]
    if rosette and coarse == 0:
        for k in range(n): stem(g, world(np.linspace(root[k], base[k], 2)), 0.0022, 0.0018, SP['twig'])
    # Blades hang a little from the end of their stalks.
    dw = nrm(d @ B - [0, 0, SP['hang']])
    up = np.array([0, 0, 1.0]) + side * 0.4 + rng.normal(0, 0.35, (n, 3))
    tone = np.ones(4) if tone is None else tone
    # Each shoot has its own age and tone; the youngest leaves at the tip are lighter.
    k, h = rng.normal(1, 0.13), rng.normal(0, 0.05)
    own = np.array([k * (1 + h), k, k * (1 - h), np.clip(k + h, 0.75, 1.25)])
    tint = leaf_tint(rng, n, young) * tone * own
    tint[-2:] *= [1.12, 1.1, 1.0, 1.1]
    leaflets(g, world(base), frame(dw, up @ B), lens, lens * SP['wide'], tint, rng, coarse)
    g.leaves += n


def sprig(g, n, L, rng, scale=1.0, young=0.0):
    """A branchlet along +Y: a leading shoot and n alternate side shoots."""
    tl = L * (1.0 + 0.25 * n)
    ts = np.linspace(0, 1, 6)
    pts = np.column_stack([np.sin(ts * 3 + rng.uniform(0, 3)) * L * 0.06, ts * tl, np.sin(ts * 2.6) * L * 0.1])
    r0 = (0.008 if SP['step'] == 0 else 0.0045) * scale ** 0.7
    stem(g, pts, r0, r0 * 0.6, SP['twig'])
    tone = np.array([rng.normal(1, 0.06)] * 3 + [1.0])
    sd = rng.choice([-1, 1])
    for i in range(n):
        t = 0.1 + 0.7 * (i + rng.uniform(0.2, 0.8)) / n
        o = np.array([np.interp(t, ts, pts[:, k]) for k in range(3)])
        sd = -sd
        a = np.radians(rng.uniform(45, 65) - 15 * t) * sd
        ld = nrm([np.sin(a), np.cos(a), rng.uniform(-0.2, 0.4)])
        up = nrm(np.array([0, 0, 1.0]) + rng.normal(0, 0.25, 3))
        shoot(g, o, frame(ld, up), L * rng.uniform(0.8, 1.15) * (1.1 - 0.35 * t), rng, scale, 0, young * 0.5, tone)
    shoot(g, pts[2] if SP['step'] else pts[1], frame([rng.normal(0, 0.1), 1, 0.05], [0, 0, 1.0]), tl * (0.8 if SP['step'] else 0.65), rng, scale, 0, young, tone)


def tuft(g, R, groups, per, rng, scale=1.0, view=(0, -1, 0), droop=0.5, tall=1.0, coarse=1):
    """A clump for mid and far cards, in world axes (Z up). Separate plumes of shoots sit on an irregular
    shell with gaps between them. Shade is baked per shoot, with a bright lit outside and a dark core,
    so the clump keeps its form once mips have averaged single leaves away."""
    view = nrm(view)
    light = nrm([0.35, -0.45, 0.85])
    L = SP['shoot'] * scale ** 0.8
    shape = np.array([rng.uniform(0.9, 1.2), 0.8, tall * rng.uniform(0.9, 1.1)])
    root = np.array([0, 0, -0.75 * R * shape[2]])
    ph = rng.uniform(0, 6.28)
    for i in range(groups):
        z = 1 - 1.7 * (i + 0.5) / groups
        a = ph + i * 2.4 + rng.uniform(-0.4, 0.4)
        rr = np.sqrt(1 - z * z)
        out = np.array([rr * np.cos(a), rr * np.sin(a), z])
        c = out * R * rng.uniform(0.35, 0.8) * shape
        gt = rng.normal(1, 0.13)
        if coarse < 2:
            stem(g, [c * 0.4 + root * 0.3, c], 0.007, 0.004, (0.45, 0.42, 0.34, 0.2))
        pr = R * 0.8 / groups ** 0.4
        for j in range(per):
            q = rng.normal(0, 1, 3); q = nrm(q + out * 0.8)
            p = c + q * pr * rng.uniform(0.2, 1.0) * [1, 1, 1.1]
            hang = droop * (1.1 - 0.9 * (z + 0.7) / 1.7) + rng.normal(0, 0.25)
            d = nrm(q * [1, 1, 0.5] + out * 0.5 + [0, 0, 0.55 - 1.6 * hang])
            o = p - d * L * (0.5 if SP['step'] else 0.85)
            n_ = nrm(p / shape)
            depth = np.clip(np.linalg.norm(p / shape) / (R * 1.15), 0, 1)
            lit = 0.5 + 0.5 * (n_ @ light)
            front = 0.5 + 0.5 * (n_ @ view)
            local = 0.5 + 0.5 * (q @ light)
            k = (0.4 + 0.7 * depth ** 1.5) * (0.6 + 0.75 * lit) * (0.72 + 0.48 * front) * (0.78 + 0.45 * local) * gt
            k = float(np.clip(k * 1.4, 0.5, 1.8))
            h = (k - 1) * 0.08
            tone = np.array([k * (1 + h), k, k * (1 - h), np.clip(0.6 + 0.5 * k, 0.6, 1.4)])
            up = nrm(n_ + [0, 0, 0.8] + rng.normal(0, 0.4, 3))
            shoot(g, o, frame(d, up), L * rng.uniform(0.8, 1.25), rng, scale, coarse, 0, tone)
    return g
