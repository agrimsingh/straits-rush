"""Rain-tree skeleton and source leaf placement (numpy only, Blender frame: Z up)."""
import numpy as np
from foliage import nrm

# height, width, fork, trunk radius, limbs, rim height, dome flatness, crown depth, ferns, seed,
# tint, leaf density, irregularity of the outline, share of flowering sprigs, lobe radius
# 0 and 1 are open umbrellas after inat-483373034; 2 is the fuller form of inat-455860301.
VARIANTS = [
    dict(H=17.2, W=27.4, fork=2.8, tr=0.78, limbs=7, rim=11.0, flat=2.8, depth=2.4, ferns=36, seed=11, tone=(1.0, 1.0, 1.0), dens=1.0, rough=1.0, bloom=0.015, lobe=2.2),
    dict(H=17.8, W=27.2, fork=3.1, tr=0.74, limbs=6, rim=11.4, flat=2.7, depth=2.2, ferns=24, seed=23, tone=(0.97, 1.0, 1.04), dens=0.95, rough=1.2, bloom=0.0, lobe=2.15),
    dict(H=17.2, W=27.0, fork=2.7, tr=0.8, limbs=6, rim=10.4, flat=2.6, depth=3.2, ferns=32, seed=37, tone=(1.03, 1.02, 0.98), dens=1.3, rough=0.8, bloom=0.03, lobe=2.5),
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


def grow(v):
    P = VARIANTS[v]; rng = np.random.default_rng(P['seed'])
    H, R, rim = P['H'] - 0.5, P['W'] / 2 - 0.6, P['rim']
    ph = rng.uniform(0, 6.28, 6); irr = P['rough']
    outline = lambda a: 1 + irr * (0.015 * np.sin(2 * a + ph[0]) + 0.045 * np.sin(3 * a + ph[1]) + 0.03 * np.sin(5 * a + ph[2]) + 0.02 * np.sin(8 * a + ph[4]))
    def top(x, y):
        a = np.arctan2(y, x); q = np.minimum(np.hypot(x, y) / (R * outline(a)), 1)
        q3 = np.stack([x, y, x * 0], -1)
        return rim + (H - rim) * np.maximum(1 - q ** P['flat'], 0) ** 0.55 + irr * (0.55 * noise(q3, v, 0.3) + 0.25 * noise(q3, v + 5, 0.8))

    # Pads: flattened masses gathered into lobes, one lobe per secondary limb, with sky between lobes.
    NL = 40
    pads, kind = [], []
    for i in range(NL):
        q = np.sqrt((i + 0.4) / NL) * 0.96; a = i * 2.4 + rng.uniform(-0.3, 0.3)
        r = q * R * outline(a); x, y = r * np.cos(a) + rng.normal(0, 0.5), r * np.sin(a) + rng.normal(0, 0.5)
        lift = rng.normal(0, 0.28 * irr); lr = P['lobe'] * rng.uniform(0.8, 1.2)
        for j in range(6):
            b = j * 1.256 + rng.uniform(-0.5, 0.5); d = 0 if j == 0 else lr * rng.uniform(0.45, 0.8)
            px, py = x + np.cos(b) * d, y + np.sin(b) * d
            lim = R * outline(np.arctan2(py, px)) * rng.uniform(0.96, 1.04); pr = np.hypot(px, py)
            if pr > lim: px, py = px * lim / pr, py * lim / pr
            under = j >= 3
            drop = rng.uniform(0.4, 1.0) * P['depth'] if under else rng.uniform(0.1, 0.6)
            pads.append([px, py, float(top(px, py)) + lift - drop]); kind.append(1 if under else 0)
    # Scattered lower sprays around the rim.
    ns = int(20 * P['dens'])
    for i in range(ns):
        a = (i + rng.uniform(-0.45, 0.45)) / ns * 6.283
        r = R * outline(a) * rng.uniform(0.8, 1.02)
        pads.append([r * np.cos(a), r * np.sin(a), rim - rng.uniform(0.0, 0.7) * P['depth']]); kind.append(2)
    pads = np.array(pads)
    pads[:, :2] -= (pads[:, :2].max(0) + pads[:, :2].min(0)) / 2

    B = []
    def path(a, b, bow, wob, step=0.45):
        L = np.linalg.norm(b - a); n = max(2, int(L / step) + 1)
        t = np.linspace(0, 1, n)[:, None]
        d = nrm(b - a); side = nrm(np.cross(d, [0, 0, 1.0]) + 1e-3)
        s = np.sin(np.pi * t)
        upv = np.cross(side, d)
        return a + (b - a) * t + s * bow + np.sin(2 * np.pi * t + wob[1]) * s * side * wob[0] * L + np.sin(3 * np.pi * t + wob[1] * 2) * s * upv * wob[0] * 0.6 * L

    def add(pts, parent, at, order):
        b = Branch(pts, parent, at, order); b.i = len(B); B.append(b)
        if parent >= 0: B[parent].kids.append(b.i); b.phase = B[parent].phase if order > 2 else rng.random()
        return b

    fork = P['fork']
    lean = rng.normal(0, 0.2, 2)
    tz = np.linspace(-0.6, fork, 10)
    trunk = add(np.column_stack([lean[0] * (tz / fork) ** 2, lean[1] * (tz / fork) ** 2, tz]), -1, 0, 0)

    def split(group, start, parent, at, order, first=False):
        G = pads[group]; c = G.mean(0)
        if len(group) == 1:
            d = c - start; L = np.linalg.norm(d)
            bow = np.array([0, 0, 0.08 * L])
            b = add(path(start, c, bow, (rng.uniform(0.04, 0.07), rng.uniform(0, 6)), 0.4), parent, at, order)
            b.load = 1.0; b.pad = c; b.kind = kind[group[0]]
            return
        # Split across the widest axis of the group.
        X = G - c; _, _, vt = np.linalg.svd(X, full_matrices=False)
        pr = X @ vt[0]; cut = np.quantile(pr, rng.uniform(0.35, 0.65))
        m = pr < cut
        if m.all() or not m.any(): m = pr < np.median(pr)
        d = c - start; L = np.linalg.norm(d)
        frac = rng.uniform(0.26, 0.36) if first else rng.uniform(0.4, 0.58)
        # Limbs splay out of the fork and level off toward the crown.
        hz = frac * (1.3 if first else 1.15); vz = frac * (1.0 if first else 1.0)
        end = start + d * [hz, hz, vz] + rng.normal(0, 0.05 * L, 3) * [1, 1, 0.5]
        bow = np.array([-d[0] * 0.02, -d[1] * 0.02, 0.03 * L]) if first else np.array([-d[0] * 0.03, -d[1] * 0.03, 0.07 * L]) if order < 4 else np.array([0, 0, 0.07 * L])
        b = add(path(start, end, bow, (rng.uniform(0.015, 0.03) if order < 3 else rng.uniform(0.03, 0.055), rng.uniform(0, 6))), parent, at, order)
        k = len(b.pts) - 1
        split(group[m], end, b.i, k, order + 1)
        k2 = max(1, k - int(rng.integers(0, 2))) if not first else k
        split(group[~m], b.pts[k2], b.i, k2, order + 1)

    # Scaffold limbs take angular sectors; one inner limb feeds the centre.
    ang = np.arctan2(pads[:, 1], pads[:, 0]); rad = np.hypot(pads[:, 0], pads[:, 1])
    inner = np.nonzero(rad < R * 0.3)[0]; outer = np.nonzero(rad >= R * 0.3)[0]
    outer = outer[np.argsort((ang[outer] + ph[3]) % 6.283)]
    n = P['limbs'] - 1
    edges = np.linspace(0, len(outer), n + 1); edges[1:-1] += rng.uniform(-0.25, 0.25, n - 1) * len(outer) / n
    edges = edges.astype(int)
    for i in range(n):
        k = len(trunk.pts) - 1 - int(rng.integers(0, 3))
        split(outer[edges[i]:edges[i + 1]], trunk.pts[k], 0, k, 1, True)
    split(inner, trunk.pts[-1], 0, len(trunk.pts) - 1, 1, True)

    # Pipe-model radii.
    for b in reversed(B):
        b.load += sum(B[k].load for k in b.kids)
    e = 2.1; tipr = 0.025
    scale = P['tr'] * 1.25 / (trunk.load ** (1 / e))
    for b in B:
        n = len(b.pts); load = np.full(n, b.load)
        for k in b.kids: load[B[k].at + 1:] -= B[k].load
        r = scale * np.maximum(load, 0.6) ** (1 / e)
        t = np.linspace(0, 1, n)
        if b.kids: r = r * (1 - 0.12 * t)
        else: r = np.maximum(r, tipr) * (1 - 0.7 * t)
        b.r = r
    trunk.r = P['tr'] * np.linspace(1.05, 0.95, len(trunk.pts))
    # Smooth the heading change at forks: pull child starts along the parent direction.
    for b in B[1:]:
        par = B[b.parent]; pd = nrm(par.pts[b.at] - par.pts[max(0, b.at - 1)])
        n = len(b.pts); t = np.linspace(0, 1, n)[:, None]
        L = np.linalg.norm(b.pts[-1] - b.pts[0])
        b.pts = b.pts + pd * (t * (1 - t) ** 2) * L * (0.45 if b.order > 1 else 0.35)
    for b in B[1:]:
        off = B[b.parent].pts[b.at] - b.pts[0]
        t = np.linspace(0, 1, len(b.pts))[:, None]
        b.pts = b.pts + off * (1 - t)

    # Relax kinks along each continuing limb.
    for _ in range(6):
        for b in B[1:]:
            if not b.kids: continue
            k = max(b.kids, key=lambda k: B[k].load); c = B[k]
            if c.at != len(b.pts) - 1 or len(c.pts) < 3 or len(b.pts) < 3: continue
            j = (b.pts[-3] + c.pts[2]) / 2; off = (j - b.pts[-1]) * 0.5
            for o in b.kids:
                ob = B[o]
                if ob.at >= len(b.pts) - 2:
                    w = (np.linspace(1, 0, len(ob.pts)) ** 2)[:, None]; ob.pts = ob.pts + off * w * (1 if ob.at == c.at else 0.5)
            w = (np.linspace(0, 1, len(b.pts)) ** 3)[:, None]; b.pts = b.pts + off * w
    for b in B[1:]:
        off = B[b.parent].pts[b.at] - b.pts[0]
        b.pts = b.pts + off * (np.linspace(1, 0, len(b.pts)) ** 2)[:, None]

    # Twigs and source leaves.
    LP, LD, LB = [], [], []
    twigs = []
    def twig(b, k, d, L, count):
        o = b.pts[k]; d = nrm(d)
        mid = o + d * L * 0.5 + [0, 0, 0.1 * L] + np.cross(d, [0, 0, 1.0]) * L * rng.uniform(-0.12, 0.12); end = o + d * L
        twigs.append((np.array([o, mid, end]), b.i, k))
        t = rng.uniform(0.45, 1.0, count)[:, None]
        p = np.where(t < 0.5, o + (mid - o) * t * 2, mid + (end - mid) * (t * 2 - 1))
        a = rng.uniform(0, 6.283, count)
        ld = d * 0.7 + np.column_stack([np.cos(a), np.sin(a), rng.normal(0.05, 0.3, count)]) * 0.8
        LP.append(p); LD.append(nrm(ld)); LB.append(np.full(count, b.i))
    for b in B:
        if hasattr(b, 'pad'):
            d0 = nrm(b.pts[-1] - b.pts[-2]); n = len(b.pts)
            size = rng.uniform(0.75, 1.35)
            out = nrm([b.pad[0], b.pad[1], 0.0])
            for j in range(14):
                a = j * 2.4 + rng.uniform(-0.3, 0.3)
                # Twigs fan out sideways into a flattened layer.
                up = -0.35 + 1.1 * (j / 14) + rng.uniform(-0.15, 0.15)
                d = np.array([np.cos(a), np.sin(a), up]) + d0 * [0.3, 0.3, 0.1]
                if b.kind == 2: d = d * [1, 1, 1.3] + out * 0.5 - [0, 0, 0.25]
                twig(b, n - 1, d, rng.uniform(1.1, 1.8) * size * (0.9 + 0.1 * P['dens']), 24)
    LP, LD, LB = map(np.concatenate, (LP, LD, LB))
    return P, B, twigs, LP, LD, LB
