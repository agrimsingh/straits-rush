"""Kip's modelled feathers: layered hackles, sickle tail plumes and the feather he sheds."""
import numpy as np
from ck import geo, feathers as Fe
from ck.mesh import merge
from ck.sculpt import norm, smooth_path
from ck.surface import col, mix
from ck.tex import sstep, fbm

# FIT.tailChannel
CHANNEL_HW, FLOOR_Y, HOOP_Y = 0.15, 0.5, 0.85

# Three sickles of staggered length. Each leaves the seat through the tail port, arches up behind
# the seat back and droops over the deck. They fan apart and roll their vanes toward the chase camera.
SICKLES = [
    # name, path, half width, roll of the vane normal toward +X
    ('plumeA', [(0, 0.45, 0.40), (0, 0.52, 0.53), (0.0, 0.64, 0.60), (0.0, 0.75, 0.72), (0.0, 0.775, 0.88),
                (0.0, 0.725, 1.03), (0.0, 0.63, 1.13), (0.0, 0.55, 1.17)], 0.042, 0.35),
    ('plumeB', [(0.02, 0.44, 0.40), (0.03, 0.52, 0.53), (0.055, 0.61, 0.61), (0.08, 0.70, 0.73), (0.092, 0.71, 0.87),
                (0.095, 0.655, 0.99), (0.095, 0.57, 1.06)], 0.036, 0.85),
    ('plumeC', [(-0.02, 0.44, 0.40), (-0.03, 0.52, 0.53), (-0.055, 0.60, 0.60), (-0.08, 0.675, 0.70), (-0.092, 0.68, 0.82),
                (-0.095, 0.635, 0.92), (-0.095, 0.57, 0.98)], 0.036, -0.85),
]
# Shorter rectrices fanned under the sickles.
COVERTS = [
    ([(s * 0.015, 0.45, 0.42), (s * 0.025, 0.53, 0.54), (s * (0.03 + 0.02 * i), 0.61 - 0.025 * i, 0.65),
      (s * (0.04 + 0.022 * i), 0.66 - 0.04 * i, 0.78 - 0.04 * i), (s * (0.045 + 0.022 * i), 0.63 - 0.04 * i, 0.92 - 0.07 * i)],
     0.036, s * (0.9 + 0.3 * i))
    for s in (1, -1) for i in (0, 1, 2)
]


def full(c, n):
    return np.broadcast_to(col(c), (n, 3)).copy()


def resample(path, n):
    C = smooth_path(np.asarray(path, float), 200)
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]
    s = np.linspace(0, arc[-1], n)
    return np.stack([np.interp(s, arc, C[:, i]) for i in range(3)], 1)


def profile(t, tip=0.3, root=0.2):
    """Vane half width along a feather."""
    grow = root + (1 - root) * sstep(0.05, 0.4, t)
    end = np.sqrt(np.clip(1 - np.clip((t - (1 - tip)) / tip, 0, 1) ** 2, 0.0, 1))
    return grow * end * (1 - 0.25 * t)


def vane(P, half, N, across=4, camber=0.15, asym=0.0, two=False, soft=0.0):
    """One cambered feather surface. uv: u across, v along."""
    n = len(P)
    T = norm(np.gradient(P, axis=0))
    N = np.broadcast_to(N, P.shape)
    S = norm(np.cross(T, N))
    U = np.cross(S, T)
    x = np.linspace(-1, 1, across + 1)
    w = np.where(x < 0, 1 - asym, 1 + asym)
    G = P[:, None] + S[:, None] * (x * w)[None, :, None] * half[:, None, None] - U[:, None] * (camber * x ** 2)[None, :, None] * half[:, None, None]
    uv = np.stack(np.meshgrid((x + 1) / 2, np.linspace(0, 1, n)), -1)
    m = geo.grid(G, uv=uv)
    Uf = np.repeat(U, across + 1, 0)
    if (m.n * Uf).sum() < 0:
        m.f = m.f[:, ::-1].copy(); m.n = -m.n
    if soft:
        m.n = norm(m.n * (1 - soft) + Uf * soft)
    if two:
        b = m.copy(); b.f = b.f[:, ::-1].copy(); b.n = -b.n
        return merge([m, b])
    return m


class Batch:
    """Several feathers in one part, each with its own weights."""

    def __init__(self, cr):
        self.cr, self.items, self.cache = cr, [], {}

    def add(self, make, weigh):
        self.items.append((make, weigh))

    def make(self, l):
        ms, ws = [], []
        for mk, wt in self.items:
            r = mk(l)
            if r is None:
                continue
            m, t = r
            ms.append(m); ws.append((wt, m.v, t))
        if not ms:
            return None
        m = merge(ms)
        self.cache[len(m.v)] = ws
        return m

    def weights(self, V):
        return np.concatenate([wt(v, t) for wt, v, t in self.cache[len(V)]])


def rows(n, across, sides=1):
    return np.tile(np.repeat(np.linspace(0, 1, n), across + 1), sides)


def rigid(cr, bone):
    def f(V, t):
        W = np.zeros((len(V), len(cr.skel.bones))); W[:, cr.skel.index(bone)] = 1
        return W
    return f


def chain(cr, names):
    idx = np.array([cr.skel.index(n) for n in names])
    k = len(idx)

    def f(V, t):
        W = np.zeros((len(V), len(cr.skel.bones)))
        s = np.clip(t * k - 0.5, 0, k - 1)
        i = np.minimum(s.astype(int), k - 2)
        a = s - i
        r = np.arange(len(V))
        W[r, idx[i]] += 1 - a
        W[r, idx[i + 1]] += a
        return W
    return f


# ---------------------------------------------------------------- tail

MARGIN = 0.86   # share of the card width the vane fills


def plume_paint(tx, cells=4):
    cell, u, v = Fe.cell_uv(tx, cells)
    s = (u - 0.5) * 2
    a = np.abs(s)
    side = np.sign(s)
    aspect = np.where(cell < 3, 9.0, 6.0)
    ph = v * 90 - a * 90 / aspect * 0.55
    clump = fbm(np.c_[ph * 0.3, side * 4 + cell * 9, a * 1.2], 1.0, 3, 11)
    fine = np.sin(ph * 2 * np.pi + clump * 5) * 0.6
    # outline with a few splits running in along the barbs
    edge = MARGIN * (0.97 + 0.06 * (clump - 0.5))
    cut = np.zeros(tx.n)
    rng = np.random.default_rng(7)
    for c in range(cells):
        for _ in range(3 if c < 3 else 1):
            at, sg, depth = rng.uniform(0.45, 0.9), rng.choice([-1, 1]), rng.uniform(0.25, 0.45)
            start = MARGIN * (1 - depth)
            along = (v - at - (a - start) * 0.55 / aspect)
            width = 0.008 * np.clip((a - start) / (MARGIN - start), 0, 1.2)
            cut = np.maximum(cut, ((np.abs(along) < width) & (side == sg) & (cell == c)).astype(float))
    tx.alpha = ((a < edge) & (cut < 0.5)).astype(float)
    rach = sstep(0.075 - 0.04 * v, 0.035 - 0.02 * v, a)
    c = mix(full('#060808', tx.n), col('#0c1614'), sstep(0.35, 0.7, clump) * sstep(0.2, 0.6, v))
    c = c * (0.9 + 0.15 * fine)[:, None]
    c = mix(c, col('#2c302e'), rach * 0.7 * sstep(1.0, 0.8, v))
    # On cards the metal channel marks structural colour for src/vehicles/racers/kip/iridescence.ts.
    tx.fill(c, rough=0.4 + 0.12 * clump + 0.04 * fine, metal=1.0, gloss=0.45, fuzz=0.0)
    tx.metal = 0.35 + 0.65 * sstep(0.15, 0.5, v)
    tx.height = fine * 0.00025 + (clump - 0.5) * 0.0012 + rach * 0.0012
    tx.occl = 0.6 + 0.4 * sstep(0.1, 0.4, v)


def add_tail(cr):
    b = Batch(cr)
    for k, (name, path, hw, roll) in enumerate(SICKLES):
        J = resample(path, 5)
        names = cr.chain(name, 'root', J[:4], tip=J[4])
        cr.rig(names[0], off=True)

        def mk(l, path=path, hw=hw, roll=roll, k=k):
            n, ac = ((32, 4), (12, 2), (7, 2))[l]
            P = resample(path, n)
            t = np.linspace(0, 1, n)
            # Vanes face mostly up, rolled outward so the chase camera sees their faces.
            N = norm(np.c_[roll * (0.8 + 0.5 * t), np.ones(n), 0.3 * np.ones(n)])
            m = vane(P, hw / MARGIN * np.maximum(profile(t, 0.35), 0.04), N, ac, camber=0.12, asym=0.0)
            return Fe.atlas_cell(m, k, 4), rows(n, ac)
        b.add(mk, chain(cr, names))
    for path, hw, roll in COVERTS:
        def mk(l, path=path, hw=hw, roll=roll):
            if l == 2:
                return None
            n, ac = ((12, 2), (5, 2))[l]
            t = np.linspace(0, 1, n)
            m = vane(resample(path, n), hw / MARGIN * np.maximum(profile(t, 0.35), 0.04), norm([roll, 0.8, 0.3]), ac)
            return Fe.atlas_cell(m, 3, 4), rows(n, ac)
        b.add(mk, rigid(cr, 'root'))
    m = b.make(0)
    ch = m.v[m.v[:, 2] > 0.58]
    print(f'tail plumes: top {ch[:, 1].max():.3f} low {ch[:, 1].min():.3f} half width {np.abs(ch[:, 0]).max():.3f}')
    assert ch[:, 1].max() < HOOP_Y - 0.03 and ch[:, 1].min() > FLOOR_Y and np.abs(ch[:, 0]).max() < CHANNEL_HW
    cr.add_mesh('plumes', b.make, plume_paint, tile=(288, 448), bone=b.weights, ao=0.3, card=True)


# ---------------------------------------------------------------- hackles

# root and tip colours, from the crown down to the collar
HACKLE = [('#7e3010', '#b85e1c'), ('#94421a', '#c87a22'), ('#a4521a', '#d4922a'), ('#ac601c', '#dca43a')]


def hackle_color(y):
    g = sstep(1.1, 0.88, y)
    return mix(full('#8c3a14', len(y)), col('#c8862a'), g)


def hackle_paint(tx):
    cell, u, v = Fe.cell_uv(tx, len(HACKLE))
    s = (u - 0.5) * 2
    a = np.abs(s)
    ph = v * 40 - a * 5
    n = fbm(np.c_[ph * 0.4, np.sign(s) * 3 + cell * 7, a], 1.0, 2, 5)
    c0 = np.array([col(h[0]) for h in HACKLE])[cell]
    c1 = np.array([col(h[1]) for h in HACKLE])[cell]
    c = mix(c0, c1, sstep(0.15, 0.85, v + 0.15 * a))
    # dark central streak on some feathers
    streak = sstep(0.4, 0.15, a) * sstep(0.75, 0.35, v) * np.where(cell % 2 == 1, 0.45, 0.2)
    c = mix(c, col('#3a1a0c'), streak)
    rach = sstep(0.12, 0.04, a)
    c = c * (0.88 + 0.24 * n + 0.12 * rach)[:, None]
    tx.fill(c, rough=0.4 + 0.1 * n, gloss=0.55, fuzz=0.45)
    tx.height = rach * 0.0004 + (n - 0.5) * 0.0004
    tx.occl = 0.6 + 0.4 * sstep(0.1, 0.6, v)


def lance(t):
    return (0.6 + 0.4 * sstep(0, 0.3, t)) * np.clip(1 - np.clip((t - 0.4) / 0.6, 0, 1) ** 1.8, 0.06, 1)


def add_hackles(cr, sc, axis_z, keep, collar_y):
    """Overlapping rows of long narrow feathers down the neck. keep(P) -> bool filters roots.
    collar_y(angle) gives the top of the collar."""
    rng = np.random.default_rng(4)
    # (root height, length, count, half width, colour cell, lift)
    spec = [(1.085, 0.05, 28, 0.0065, 0), (1.06, 0.065, 32, 0.007, 0), (1.035, 0.08, 34, 0.0072, 1), (1.01, 0.09, 36, 0.0075, 1),
            (0.985, 0.1, 38, 0.008, 2), (0.96, 0.11, 40, 0.0085, 2), (0.94, 0.1, 42, 0.009, 3), (0.915, 0.1, 42, 0.0095, 3)]
    items = []
    K = 6
    for r, (y0, L, cnt, hw, cell) in enumerate(spec):
        ang = (np.arange(cnt) + 0.5 * (r % 2) + rng.uniform(-0.25, 0.25, cnt)) / cnt * 2 * np.pi
        ys = y0 + rng.uniform(-0.012, 0.012, cnt)
        Ls = L * rng.uniform(0.85, 1.2, cnt)
        end = np.maximum(ys - Ls, collar_y(ang) + 0.005)
        if r >= len(spec) - 2:
            # the lowest rows spill over the collar by uneven amounts
            over = rng.uniform(-0.014, 0.006, cnt) + (rng.random(cnt) < 0.3) * rng.uniform(0.01, 0.02, cnt)
            end = collar_y(ang) - over + (0.025 if r == len(spec) - 2 else 0)
        t = np.linspace(0, 1, K)
        Y = ys[:, None] + (end - ys)[:, None] * t
        A = ang[:, None] + rng.normal(0, 0.06, (cnt, 1)) * t
        D = np.stack([np.sin(A), 0 * A, -np.cos(A)], -1)
        C = np.stack([0 * Y, Y, axis_z(Y)], -1)
        H, ok = sc.raycast((C + D * 0.3).reshape(-1, 3), -D.reshape(-1, 3), tmax=0.35)
        H, ok = H.reshape(cnt, K, 3), ok.reshape(cnt, K)
        rad = np.linalg.norm((H - C)[..., [0, 2]], axis=2)
        good = ok.all(1) & keep(H[:, 0]) & keep(H[:, 1])
        layer = (len(spec) - r) * 0.0007
        for i in np.nonzero(good)[0]:
            # feathers hang; they may not dip inward faster than they fall
            rr = rad[i].copy()
            for j in range(1, K):
                rr[j] = max(rr[j], rr[j - 1] - 0.004)
            lift = -0.004 + (0.0065 + layer) * sstep(0, 0.35, t) + 0.003 * t ** 2 * rng.uniform(0.3, 1.5)
            P = C[i] + D[i] * (rr + lift)[:, None]
            items.append((P, D[i], hw * rng.uniform(0.85, 1.15), int(np.clip(cell + rng.integers(-1, 1) + (rng.random() < 0.5), 0, 3)), H[i, 0], len(items)))
    b = Batch(cr)
    for P, D, hw, cell, root, i in items:
        def mk(l, P=P, D=D, hw=hw, cell=cell, i=i):
            if l == 1 and i % 4:
                return None
            idx = [0, 1, 2, 3, 4, 5] if l == 0 else [0, 2, 4, 5]
            t = np.linspace(0, 1, K)[idx]
            m = vane(P[idx], hw * (1.3 if l else 1) * lance(t), D[idx], 2 if l == 0 else 1, camber=0.25, soft=0.5)
            m.uv[:, 1] = np.repeat(t, 3 if l == 0 else 2)
            return Fe.atlas_cell(m, cell, len(HACKLE)), rows(len(idx), 2 if l == 0 else 1)

        def wt(V, t, root=root):
            # mostly follow the root, partly the skin beneath so the cape bends with the neck
            return 0.4 * cr.skin_at(root[None]) + 0.6 * cr.skin_at(V)
        b.add(mk, wt)
    print('hackles', len(items))
    cr.add_mesh('hackles', b.make, hackle_paint, tile=(128, 160), bone=b.weights, ao=0, lods=(0, 1))


def add_shed(cr, at):
    """One loose feather parked inside the chest; released when Kip is hit."""
    at = np.asarray(at, float)
    cr.bone('shed', 'root', at)
    cr.rig('shed', off=True)
    path = [at + [0, -0.07, 0], at + [0.012, 0, 0.01], at + [0, 0.07, 0]]

    def mk(l):
        t = np.linspace(0, 1, 9)
        return vane(resample(path, 9), 0.024 * np.maximum(profile(t, 0.45), 0.05), np.array([0, 0, 1.0]), 4, two=True)

    def paint(tx):
        Fe.paint_vane(tx, tx.uv[:, 0], tx.uv[:, 1], '#b8681e', tip='#d49a34', tip_from=0.6, tip_rough=0.45, fuzz=0.5)
    cr.add_mesh('shed', mk, paint, tile=(32, 96), bone='shed', ao=0, lods=(0,))
