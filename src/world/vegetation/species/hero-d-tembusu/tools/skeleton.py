"""Tembusu skeleton and source leaf placement (numpy only, Blender frame: Z up)."""
import numpy as np
from foliage import nrm

# Young tembusu carry one leader and a tapered crown; old trees open into several curving limbs and a broad,
# uneven crown. `fork` is the height of the lowest limb, `tr` the trunk radius, `flare` the strength of the buttresses.
# Variant 0 keeps the tapered outline of the tree it replaces; variant 1 is the spreading old form.
VARIANTS = [
    dict(form='cone', H=17.0, W=11.8, fork=3.4, tr=0.3, flare=0.6, limbs=21, seed=11, tone=(1.02, 1.0, 0.97), dens=1.0, lean=(0.25, -0.1)),
    dict(form='spread', H=15.0, W=12.7, fork=3.0, tr=0.4, flare=1.3, limbs=8, seed=23, tone=(0.97, 1.0, 1.03), dens=1.0, lean=(-0.3, 0.15)),
]

def noise(p, seed=0, f=1.0):
    """Cheap smooth 3D noise in about -1..1."""
    p = np.asarray(p) * f + seed * 1.37
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    return (np.sin(x * 1.0 + np.sin(y * 1.3 + z)) + np.sin(y * 1.7 + np.sin(z * 1.1 + x * 0.7) + 1.3) + np.sin(z * 2.3 + x * 1.9 + np.sin(y * 2.1))) / 2.2


class Branch:
    def __init__(s, pts, parent, at, order):
        s.pts = np.asarray(pts, float); s.parent = parent; s.at = at; s.order = order
        s.kids = []; s.r = None; s.load = 0.0; s.phase = 0.0


def curve(a, b, t0, t1, wob=0.0, phase=0.0, step=0.3):
    """Cubic curve leaving `a` along t0 and arriving at `b` along t1, resampled at even spacing."""
    L = np.linalg.norm(b - a)
    c1, c2 = a + t0 * L * 0.38, b - t1 * L * 0.3
    t = np.linspace(0, 1, 40)[:, None]
    p = (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t ** 2 * c2 + t ** 3 * b
    d = nrm(b - a); side = nrm(np.cross(d, [0.1, 0.05, 1.0])); upv = np.cross(side, d)
    s = np.sin(np.pi * t)
    p = p + s * wob * L * (np.sin(2 * np.pi * t + phase) * side + 0.6 * np.sin(2 * np.pi * t + phase * 1.7 + 1) * upv)
    return resample(p, max(4, int(round(L / step)) + 1))


def resample(p, n):
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    u = np.linspace(0, s[-1], n)
    return np.column_stack([np.interp(u, s, p[:, k]) for k in range(3)])


def grow(v):
    P = VARIANTS[v]; rng = np.random.default_rng(P['seed'])
    H, R, fork = P['H'] - 0.8, P['W'] / 2 - 0.9, P['fork']
    cone = P['form'] == 'cone'
    B = []

    def add(pts, parent, at, order):
        b = Branch(pts, parent, at, order); b.i = len(B); B.append(b); b.leafy = None
        if parent >= 0:
            B[parent].kids.append(b.i); b.phase = B[parent].phase if order > 1 else rng.random()
        return b

    def at(b, t): return int(np.clip(round(t * (len(b.pts) - 1)), 1, len(b.pts) - 2))
    def head(b, k): return nrm(b.pts[k + 1] - b.pts[k - 1])
    def wob(s=1.0): return (rng.uniform(0.03, 0.06) * s, rng.uniform(0, 6.28))

    def branch(par, k, end, t0, t1, leafy, w=1.0):
        b = add(curve(par.pts[k], np.asarray(end, float), nrm(t0), nrm(t1), *wob(w), step=0.25), par.i, k, par.order + 1)
        b.leafy = leafy
        return b

    def length(b): return float(np.linalg.norm(np.diff(b.pts, axis=0), axis=1).sum())

    def clothe(b, t0, reach, spacing=0.55, rise=0.35, depth=1, keep_in=None):
        """Side branches spread along a limb, alternating left and right, each carrying foliage."""
        L = length(b); n = max(2, int(L * (1 - t0) / spacing)); sd = rng.choice([-1, 1])
        for i in range(n):
            u = (i + rng.uniform(0.1, 0.9)) / n
            k = at(b, t0 + (0.93 - t0) * u); h = head(b, k)
            side = nrm(np.cross(h, [0.05, 0.02, 1.0])) * sd; sd = -sd
            d = nrm(h * 0.75 + side * rng.uniform(0.6, 1.0) + [0, 0, rise + rng.uniform(-0.35, 0.35)])
            ln = reach * (1.15 - 0.6 * u) * rng.uniform(0.75, 1.25)
            end = b.pts[k] + d * ln
            if keep_in: end = keep_in(end)
            if np.linalg.norm(end - b.pts[k]) < 0.35: continue
            c = branch(b, k, end, h * 0.6 + d, d + [0, 0, 0.25], 0.35)
            if depth > 1 and ln > 1.6: clothe(c, 0.35, ln * 0.45, 0.7, rise, depth - 1, keep_in)

    lean = np.array(P['lean'])
    top = H - (0.3 if cone else 1.2)
    tz = np.linspace(-0.6, top, int(top / 0.25))
    s = np.clip(tz / top, 0, 1)
    ph = rng.uniform(0, 6.28, 4)
    sway = (0.08 if cone else 0.3) * s
    trunk = add(np.column_stack([lean[0] * s * 2 + sway * np.sin(s * 5 + ph[0]), lean[1] * s * 2 + sway * np.cos(s * 4 + ph[1]), tz]), -1, 0, 0)
    trunk.leafy = 0.8 if cone else 0.7
    kz = lambda z: int(np.clip(np.searchsorted(tz, z), 1, len(tz) - 2))
    hor = lambda a: np.array([np.cos(a), np.sin(a), 0.0])
    up = np.array([0, 0, 1.0])

    if cone:
        # Tapered crown, widest a little above its base, with an uneven outline.
        zb = fork + 1.2
        def env(z, a):
            q = np.clip((z - zb) / (H - zb), 0, 1)
            r = R * (1 - q ** 1.6) ** 0.6 * (0.9 + 0.1 * np.minimum(q / 0.12, 1))
            return r * (1 + 0.14 * np.sin(2 * a + ph[2] + z * 0.6) + 0.1 * np.sin(3 * a + ph[3] - z * 0.8))
        def keep_in(p):
            c = trunk.pts[kz(p[2]), :2]; d = p[:2] - c; r = np.linalg.norm(d); lim = env(p[2], np.arctan2(d[1], d[0])) * 1.2 + 0.3
            return np.array([*(c + d * min(1, lim / max(r, 1e-6))), min(p[2], H + 0.3)])
        n = P['limbs']
        for i in range(n):
            u = (i + rng.uniform(0, 0.8)) / n
            z0 = fork + (H - 3.0 - fork) * u ** 1.05
            a = ph[0] + i * 2.4 + rng.uniform(-0.4, 0.4)
            k = kz(z0); o = trunk.pts[k]
            z1 = z0 + 1.6 + 1.0 * (1 - u) + rng.uniform(-0.6, 0.7)
            r = env(z1, a) * rng.uniform(0.8, 1.08)
            end = np.array([*(o[:2] + hor(a)[:2] * r), min(z1, H - 0.6)])
            # Limbs climb and turn up at the tip. Their inner stretch stays bare so the frame shows.
            b = branch(trunk, k, end, hor(a) + hor(a + 1.57) * rng.uniform(-0.4, 0.4) + up * rng.uniform(0.5, 1.0) + up * 0.4 * u, hor(a) * 0.8 + up * (0.7 + 0.4 * u), 0.5, 1.5)
            clothe(b, 0.42, np.clip(r * 0.6, 1.0, 2.4), 0.55, 0.35, 2, keep_in)
    else:
        # Old form: heavy limbs leave the tapering trunk over several metres, sweep outward and curve up
        # into separate heads. (azimuth, start height, reach, head height, head radius)
        heads = [(0.3, 3.0, 1.05, 6.8, 1.05), (2.6, 3.5, 1.05, 8.0, 1.0), (4.5, 4.0, 1.05, 7.2, 1.0), (1.5, 4.2, 1.0, 10.4, 1.0),
                 (3.5, 4.8, 1.0, 11.0, 1.0), (5.5, 5.3, 1.0, 10.2, 1.0), (0.6, 6.0, 0.65, 13.2, 0.95), (3.9, 6.6, 0.6, 12.8, 0.95)]
        def keep_in(p):
            r = np.hypot(*p[:2]); lim = R * 1.2 * np.sqrt(1 - 0.35 * np.clip((p[2] - 10.5) / 4.5, 0, 1) ** 2)
            return np.array([*(p[:2] * min(1, lim / max(r, 1e-6))), np.clip(p[2], 4.4, H + 0.6)])
        for i, (a, z0, reach, z1, size) in enumerate(heads):
            a += rng.uniform(-0.15, 0.15); k = kz(z0); o = trunk.pts[k]
            end = np.array([*(o[:2] + hor(a)[:2] * R * reach * 0.95), z1])
            twist = hor(a + 1.57) * rng.choice([-1, 1]) * rng.uniform(0.2, 0.5)
            # Low limbs sweep out and then turn up; higher ones climb more steeply.
            lift = rng.uniform(0.45, 0.7) + 0.06 * i
            b = branch(trunk, k, end, hor(a) + twist + up * lift, hor(a) * 0.7 - twist * 0.6 + up * 1.0, 0.58, 1.4)
            clothe(b, 0.4, 3.0 * size, 0.55, 0.15, 2, keep_in)
        clothe(trunk, (7.6 + 0.6) / (top + 0.6), 3.0, 0.7, 0.35, 2, keep_in)

    # Load: foliage length carried by each branch.
    for b in B: b.load = length(b) * (1 - b.leafy) + 0.3
    for b in reversed(B): b.load += sum(B[k].load for k in b.kids)
    e = 2.1; tipr = 0.012
    scale = P['tr'] * (1.35 if cone else 1.4) / (trunk.load ** (1 / e))
    for b in B:
        n = len(b.pts); t = np.linspace(0, 1, n)
        load = np.full(n, b.load)
        for k in b.kids: load[B[k].at + 1:] -= B[k].load
        r = np.maximum(scale * np.maximum(load, 0.3) ** (1 / e), tipr) * (1 - 0.35 * t)
        # Gradual taper in place of steps at each side branch.
        w = max(3, n // 4) | 1
        r = np.convolve(np.pad(r, w // 2, mode='edge'), np.ones(w) / w, 'valid')
        b.r = np.minimum.accumulate(r)
    # The trunk keeps its girth up to the first limb and thins steadily above it.
    k0 = kz(fork); r = trunk.r.copy()
    r[:k0 + 1] = P['tr'] * np.linspace(1.08, 1.0, k0 + 1)
    r[k0:] = np.minimum.accumulate(P['tr'] * (r[k0:] / r[k0]) ** 0.8)
    w = 9; r[k0:] = np.minimum.accumulate(np.convolve(np.pad(r, w // 2, mode='edge'), np.ones(w) / w, 'valid')[k0:])
    trunk.r = r

    # Twigs and source leaves. Foliage gathers into tufts spaced along the leafy stretch of every branch.
    LP, LD, LB, twigs = [], [], [], []
    for b in B:
        n = len(b.pts); L = length(b) * (1 - b.leafy)
        nt = max(1, int(round(L / 0.8)))
        for q in range(nt):
            u = 1 - (nt - 1 - q + (rng.uniform(0.2, 0.7) if q < nt - 1 else 0)) / nt
            k = int(np.clip(round((b.leafy + (1 - b.leafy) * u) * (n - 1)), 1, n - 1))
            o = b.pts[k]; h = nrm(b.pts[k] - b.pts[k - 1])
            size = rng.uniform(0.8, 1.25) if cone else rng.uniform(0.85, 1.3)
            for j in range(8):
                a = j * 2.4 + rng.uniform(-0.4, 0.4)
                rnd = np.array([np.cos(a) * 0.8, np.sin(a) * 0.8, -0.9 + 1.9 * j / 7 + rng.uniform(-0.15, 0.15)])
                d = nrm(h * 0.5 + rnd)
                tl = rng.uniform(0.6, 1.0) * size
                mid = o + d * tl * 0.5 + [0, 0, 0.08 * tl]; end = o + d * tl
                twigs.append((np.array([o, mid, end]), b.i, k))
                cnt = 12
                t = rng.uniform(0.45, 1.0, cnt)[:, None]
                p = np.where(t < 0.5, o + (mid - o) * t * 2, mid + (end - mid) * (t * 2 - 1)) + rng.normal(0, 0.1, (cnt, 3))
                LP.append(p); LD.append(nrm(d + rng.normal(0, 0.25, (cnt, 3)))); LB.append(np.full(cnt, b.i))
    LP, LD, LB = map(np.concatenate, (LP, LD, LB))
    return P, B, twigs, LP, LD, LB
