"""Yellow-flame skeleton and source leaf placement (numpy only, Blender frame: Z up)."""
import numpy as np
from foliage import nrm

# height, width, fork, trunk radius, limbs, rim height, dome flatness, crown depth, seed,
# tint, leaf density, irregularity of the outline, flowering level, lobe radius
# Variant 0 is in full flower and variant 1 lightly flowering, as in the tree this replaces.
VARIANTS = [
    dict(H=13.3, W=13.5, fork=3.0, tr=0.4, limbs=6, rim=9.2, flat=2.6, depth=3.0, seed=5, tone=(1.0, 1.0, 1.0), dens=1.0, rough=1.0, bloom=1.0, lobe=2.0),
    dict(H=13.5, W=13.4, fork=3.3, tr=0.39, limbs=6, rim=9.4, flat=2.5, depth=2.9, seed=17, tone=(0.97, 1.0, 1.03), dens=0.97, rough=1.2, bloom=0.25, lobe=1.95),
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
    H, R, rim = P['H'] - 0.6, P['W'] / 2 - 0.6, P['rim']
    ph = rng.uniform(0, 6.28, 6); irr = P['rough']
    outline = lambda a: 1 + irr * (0.015 * np.sin(2 * a + ph[0]) + 0.06 * np.sin(3 * a + ph[1]) + 0.05 * np.sin(5 * a + ph[2]) + 0.02 * np.sin(8 * a + ph[4]))
    def top(x, y):
        a = np.arctan2(y, x); q = np.minimum(np.hypot(x, y) / (R * outline(a)), 1)
        q3 = np.stack([x, y, x * 0], -1)
        return rim + (H - rim) * np.maximum(1 - q ** P['flat'], 0) ** 0.5 + irr * (0.35 * noise(q3, v, 0.5) + 0.2 * noise(q3, v + 5, 1.2))
    # Underside of the crown: lowest on the flanks and a little higher over the fork.
    base = lambda q: rim - P['depth'] * (0.45 + 0.55 * np.minimum(q / 0.8, 1))

    # Pads: masses gathered into rounded lobes spread evenly over the dome and down its flanks.
    # (share of the way from the apex to the lower edge, number of lobes)
    rings = [(0.0, 1), (0.3, 5), (0.58, 9), (0.88, 10)]
    pads, kind = [], []
    def shell(s, a):
        """Point on the outer face: s 0..0.6 crosses the top, 0.6..1 runs down the flank."""
        R_ = R * outline(a)
        if s <= 0.6:
            r = R_ * s / 0.6 * 0.97; return r, float(top(r * np.cos(a), r * np.sin(a)))
        u = (s - 0.6) / 0.4
        return R_ * (0.97 - 0.18 * u * u), rim + (base(0.9) + 0.3 - rim) * u
    for s0, n in rings:
        a0 = rng.uniform(0, 6.28)
        for i in range(n):
            a = a0 + (i + rng.uniform(-0.3, 0.3)) * 6.283 / n
            s = np.clip(s0 + rng.uniform(-0.1, 0.1), 0.02, 1)
            r, z = shell(s, a)
            nrmv = nrm([np.cos(a) * min(1, s * 1.6), np.sin(a) * min(1, s * 1.6), max(0.1, 1.2 - s * 1.6)])
            t1 = nrm(np.cross(nrmv, [0.3, 0.2, 0.9])); t2 = np.cross(nrmv, t1)
            lr = P['lobe'] * rng.uniform(0.75, 1.25)
            c = np.array([r * np.cos(a), r * np.sin(a), z]) + nrmv * np.clip(rng.normal(0, 0.55 * irr), -0.8, 0.9)
            for j in range(6):
                b = j * 1.257 + rng.uniform(-0.4, 0.4); d = 0 if j == 0 else lr * rng.uniform(0.5, 0.8)
                p = c + (np.cos(b) * t1 + np.sin(b) * t2) * d - nrmv * (0.0 if j == 0 else rng.uniform(0.2, 0.7))
                pads.append(p); kind.append(2 if s0 > 0.8 else 0)
            pads.append(c - nrmv * rng.uniform(1.0, 1.4)); kind.append(1)
    # A few lower sprays close the underside, leaving gaps between them.
    for i in range(12):
        a = i * 2.4 + rng.uniform(-0.4, 0.4); q = rng.uniform(0.5, 0.8); r = R * outline(a) * q
        pads.append([r * np.cos(a), r * np.sin(a), base(q) + rng.uniform(0.0, 0.4) * P['depth']]); kind.append(2)
    pads = np.array(pads)
    pads[:, :2] -= (pads[:, :2].max(0) + pads[:, :2].min(0)) / 2

    B = []
    def add(pts, parent, at, order):
        b = Branch(pts, parent, at, order); b.i = len(B); B.append(b)
        if parent >= 0: B[parent].kids.append(b.i); b.phase = B[parent].phase if order > 1 else rng.random()
        return b

    fork = P['fork']
    lean = rng.normal(0, 0.2, 2)
    tz = np.linspace(-0.6, fork, 14)
    trunk = add(np.column_stack([lean[0] * (tz / fork) ** 2, lean[1] * (tz / fork) ** 2, tz]), -1, 0, 0)

    def split(group, start, head, parent, at, order, first=False, lead=True):
        """Grow one branch from `start`, which the parent reaches heading along `head`."""
        G = pads[group]; c = G.mean(0)
        d = c - start; L = np.linalg.norm(d); dn = d / max(L, 1e-6)
        t0 = nrm(head * (1.0 if lead else 0.4) * np.clip(1 + dn @ head, 0.1, 1) + dn)
        wob = (rng.uniform(0.04, 0.07), rng.uniform(0, 6.28))
        if len(group) == 1:
            t1 = nrm(dn + [0, 0, 0.2])
            b = add(curve(start, c, t0, t1, *wob), parent, at, order)
            b.load = 1.0; b.pad = c; b.kind = kind[group[0]]
            return
        # Split across the widest axis of the group, seen across the direction of growth.
        X = G - c; Xp = X - np.outer(X @ dn, dn)
        _, _, vt = np.linalg.svd(Xp, full_matrices=False)
        pr = Xp @ vt[0]; cut = np.quantile(pr, rng.uniform(0.3, 0.7))
        m = pr < cut
        if m.all() or not m.any(): m = pr < np.median(pr)
        score = lambda g: len(g) ** 0.5 * (1.2 + nrm(pads[g].mean(0) - start) @ dn)
        g1, g2 = sorted((group[m], group[~m]), key=score, reverse=True)
        frac = rng.uniform(0.32, 0.45) if first else rng.uniform(0.42, 0.6)
        # Fork well before either half, so neither child turns back.
        ahead = min((pads[g].mean(0) - start) @ dn for g in (g1, g2))
        run = max(min(frac * L, ahead - 0.9), min(0.7, 0.5 * L))
        # Limbs rise out of the fork and arch outward toward the crown.
        end = start + dn * run + rng.normal(0, 0.05 * run, 3)
        # The leader carries on in the direction of the half that continues it.
        t1 = nrm(dn * 0.6 + nrm(pads[g1].mean(0) - end) * 0.6 + [0, 0, 0.05])
        if first:
            t0 = nrm(head * 0.8 + dn * [1.2, 1.2, 1.0]); t1 = nrm(t1 + [0, 0, 0.35])
        b = add(curve(start, end, t0, t1, *wob), parent, at, order)
        k = len(b.pts) - 1
        h = nrm(b.pts[-1] - b.pts[-3])
        split(g1, end, h, b.i, k, order + 1, lead=True)
        # A half that lies beside the fork leaves the parent further back.
        c2 = pads[g2].mean(0); k2 = k
        while k2 > max(1, k // 3) and (c2 - b.pts[k2]) @ dn < 1.2: k2 -= 1
        split(g2, b.pts[k2], nrm(b.pts[k2] - b.pts[k2 - 1]), b.i, k2, order + 1, lead=False)

    # Scaffold limbs take unequal sectors and leave the trunk at staggered heights; one inner limb feeds the centre.
    ang = np.arctan2(pads[:, 1], pads[:, 0]); rad = np.hypot(pads[:, 0], pads[:, 1])
    inner = np.nonzero(rad < R * 0.42)[0]; outer = np.nonzero(rad >= R * 0.42)[0]
    outer = outer[np.argsort((ang[outer] + ph[3]) % 6.283)]
    n = P['limbs'] - 1
    edges = np.linspace(0, len(outer), n + 1); edges[1:-1] += rng.uniform(-0.25, 0.25, n - 1) * len(outer) / n
    edges = edges.astype(int)
    up = np.array([0, 0, 1.0])
    for i, o in enumerate(rng.permutation(n)):
        k = len(trunk.pts) - 1 - [0, 1, 2, 3, 4][o]
        split(outer[edges[i]:edges[i + 1]], trunk.pts[k], up, 0, k, 1, True)
    split(inner, trunk.pts[-1], up, 0, len(trunk.pts) - 1, 1, True)

    # Pipe-model radii.
    for b in reversed(B):
        b.load += sum(B[k].load for k in b.kids)
    e = 2.0; tipr = 0.014
    scale = P['tr'] * 1.15 / (trunk.load ** (1 / e))
    for b in B:
        n = len(b.pts); t = np.linspace(0, 1, n)
        load = np.full(n, b.load)
        for k in b.kids: load[B[k].at + 1:] -= B[k].load
        b.r = np.maximum(scale * np.maximum(load, 0.6) ** (1 / e), tipr) * (1 - (0.12 if b.kids else 0.6) * t)
    trunk.r = P['tr'] * np.linspace(1.0, 1.0, len(trunk.pts))

    # Round every fork: smooth along each continuing limb, then carry the side branches with it.
    def follow(b):
        ch = [b]
        while ch[-1].kids: ch.append(B[ch[-1].kids[0]])
        pts = np.concatenate([ch[0].pts] + [c.pts[1:] for c in ch[1:]])
        for _ in range(30):
            pts[1:-1] = pts[1:-1] * 0.5 + (pts[:-2] + pts[2:]) * 0.25
        o = 0
        for c in ch:
            c.pts = pts[o:o + len(c.pts)].copy(); o += len(c.pts) - 1
        for i, c in enumerate(ch):
            for k in c.kids:
                if i + 1 < len(ch) and k == ch[i + 1].i: continue
                kb = B[k]; shift(kb, c.pts[kb.at] - kb.pts[0]); follow(kb)
    def shift(b, off):
        # The root moves with its parent and the far end stays put.
        t = np.linspace(0, 1, len(b.pts))[:, None]
        w = (1 - t) ** 2
        b.pts = b.pts + off * w
    for k in trunk.kids: follow(B[k])

    # Twigs and source leaves.
    LP, LD, LB = [], [], []
    twigs = []
    def twig(b, k, d, L, count):
        o = b.pts[k]; d = nrm(d)
        mid = o + d * L * 0.5 + [0, 0, 0.1 * L] + np.cross(d, [0, 0, 1.0]) * L * rng.uniform(-0.12, 0.12); end = o + d * L
        twigs.append((np.array([o, mid, end]), b.i, k))
        t = rng.uniform(0.4, 1.0, count)[:, None]
        p = np.where(t < 0.5, o + (mid - o) * t * 2, mid + (end - mid) * (t * 2 - 1))
        a = rng.uniform(0, 6.283, count)
        ld = d * 0.7 + np.column_stack([np.cos(a), np.sin(a), rng.normal(0.1, 0.35, count)]) * 0.8
        LP.append(p); LD.append(nrm(ld)); LB.append(np.full(count, b.i))
    for b in B:
        if hasattr(b, 'pad'):
            d0 = nrm(b.pts[-1] - b.pts[-3]); n = len(b.pts)
            size = rng.uniform(0.9, 1.25)
            out = nrm([b.pad[0], b.pad[1], 0.0])
            for j in range(12):
                a = j * 2.4 + rng.uniform(-0.3, 0.3)
                # Twigs fan out into a rounded tuft.
                up = -0.5 + 1.5 * (j / 12) + rng.uniform(-0.15, 0.15)
                d = np.array([np.cos(a), np.sin(a), up]) + d0 * 0.5
                if b.kind == 2: d = d * [1, 1, 1.2] + out * 0.4 - [0, 0, 0.15]
                twig(b, n - 1, d, rng.uniform(1.0, 1.5) * size, 16)
    LP, LD, LB = map(np.concatenate, (LP, LD, LB))
    return P, B, twigs, LP, LD, LB
