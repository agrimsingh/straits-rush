"""Skeletons and source leaf placement for mature street Hopea and Sterculia (numpy only, Blender frame: Z up)."""
import numpy as np
from foliage import nrm

# Sizes are the count-weighted midpoints of the mature rows in the corridor planting survey.
# `clear` is the height of the lowest foliage, `fork` the height of the lowest limb, `tr` the trunk radius,
# `flare` the strength of the buttresses, `wide` where the crown is widest (0 base, 1 top), `taper` how
# much the top narrows, `lobe` how uneven the outline is, `rise` how steeply limbs climb.
VARIANTS = {
    'hopea': [
        dict(H=14.2, W=8.5, clear=4.5, fork=4.1, tr=0.22, flare=0.7, limbs=22, seed=5, wide=0.42, taper=0.3, lobe=0.1, rise=0.7, tone=(1.0, 1.0, 1.0), dens=1.0, lean=(0.08, 0.03)),
        dict(H=13.8, W=9.6, clear=4.5, fork=4.0, tr=0.235, flare=0.8, limbs=20, seed=17, wide=0.46, taper=0.2, lobe=0.12, rise=0.75, tone=(0.97, 1.0, 1.03), dens=1.0, lean=(-0.1, 0.06)),
    ],
    'sterculia': [
        dict(H=12.2, W=7.2, clear=4.3, fork=3.9, tr=0.185, flare=0.35, limbs=17, seed=8, wide=0.42, taper=0.3, lobe=0.1, rise=0.6, tone=(1.02, 1.0, 0.98), dens=1.0, lean=(0.06, -0.05)),
        dict(H=11.8, W=7.9, clear=4.3, fork=3.8, tr=0.195, flare=0.4, limbs=16, seed=29, wide=0.46, taper=0.2, lobe=0.12, rise=0.6, tone=(0.98, 1.0, 1.02), dens=1.0, lean=(-0.07, 0.04)),
    ],
}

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


def grow(sp, v):
    P = VARIANTS[sp][v]; rng = np.random.default_rng(P['seed'])
    hopea = sp == 'hopea'
    H, R, fork, clear = P['H'] - 0.6, P['W'] / 2 - 0.6, P['fork'], P['clear']
    B = []

    def add(pts, parent, at, order):
        b = Branch(pts, parent, at, order); b.i = len(B); B.append(b); b.leafy = None
        if parent >= 0:
            B[parent].kids.append(b.i); b.phase = B[parent].phase if order > 1 else rng.random()
        return b

    def at(b, t): return int(np.clip(round(t * (len(b.pts) - 1)), 1, len(b.pts) - 2))
    def head(b, k): return nrm(b.pts[k + 1] - b.pts[k - 1])
    wobble = 1.2 if hopea else 1.5

    def branch(par, k, end, t0, t1, leafy, w=1.0):
        b = add(curve(par.pts[k], np.asarray(end, float), nrm(t0), nrm(t1), rng.uniform(0.03, 0.06) * w * wobble, rng.uniform(0, 6.28), step=0.25), par.i, k, par.order + 1)
        b.leafy = leafy
        return b

    def length(b): return float(np.linalg.norm(np.diff(b.pts, axis=0), axis=1).sum())

    lean = np.array(P['lean'])
    top = H - (0.3 if hopea else 1.3)
    tz = np.linspace(-0.6, top, int(top / 0.25))
    s = np.clip(tz / top, 0, 1)
    ph = rng.uniform(0, 6.28, 4)
    sway = (0.05 if hopea else 0.12) * np.clip((tz - fork) / (top - fork), 0, 1)
    trunk = add(np.column_stack([lean[0] * s * 2 + sway * np.sin(s * 7 + ph[0]), lean[1] * s * 2 + sway * np.cos(s * 6 + ph[1]), tz]), -1, 0, 0)
    trunk.leafy = 0.8
    kz = lambda z: int(np.clip(np.searchsorted(tz, z), 1, len(tz) - 2))
    hor = lambda a: np.array([np.cos(a), np.sin(a), 0.0])
    up = np.array([0, 0, 1.0])

    # Oval crown: full low down, widest near `wide`, rounding or tapering to the top.
    zb = clear + 0.4; w0 = P['wide']
    def env(z, a):
        q = np.clip((z - zb) / (H - zb), 0, 1)
        lo = np.sqrt(max(0.0, 1 - ((w0 - q) / (w0 + 0.16)) ** 2))
        u = max(0.0, (q - w0) / (1 - w0))
        hi = (1 - u ** 2.6) ** 0.5 * (1 - P['taper'] * u)
        r = R * (lo if q < w0 else hi)
        return r * (1 + P['lobe'] * np.sin(2 * a + ph[2] + z * 0.7) + 0.8 * P['lobe'] * np.sin(3 * a + ph[3] - z * 0.9))

    def keep_in(p):
        c = trunk.pts[kz(p[2]), :2]; d = p[:2] - c; r = np.linalg.norm(d)
        z = np.clip(p[2], zb, H + 0.2)
        lim = env(z, np.arctan2(d[1], d[0])) * 1.12 + 0.25
        return np.array([*(c + d * min(1, lim / max(r, 1e-6))), z])

    def clothe(b, t0, reach, spacing, rise, depth):
        """Side branches spread along a limb, alternating left and right, each carrying foliage."""
        L = length(b); n = max(2, int(L * (1 - t0) / spacing)); sd = rng.choice([-1, 1])
        for i in range(n):
            u = (i + rng.uniform(0.1, 0.9)) / n
            k = at(b, t0 + (0.93 - t0) * u); h = head(b, k)
            side = nrm(np.cross(h, [0.05, 0.02, 1.0])) * sd; sd = -sd
            d = nrm(h * 0.75 + side * rng.uniform(0.6, 1.0) + [0, 0, rise + rng.uniform(-0.3, 0.3)])
            ln = reach * (1.15 - 0.55 * u) * rng.uniform(0.75, 1.25)
            end = keep_in(b.pts[k] + d * ln)
            if np.linalg.norm(end - b.pts[k]) < 0.35: continue
            c = branch(b, k, end, h * 0.6 + d, d + [0, 0, 0.1 if hopea else 0.2], 0.25 if hopea else 0.3)
            if depth > 1 and ln > 1.3: clothe(c, 0.35, ln * 0.45, 0.6, rise, depth - 1)

    n = P['limbs']
    for i in range(n):
        u = (i + (0 if i == 0 else rng.uniform(0, 0.8))) / n
        z0 = fork + (top - (2.2 if hopea else 1.2) - fork) * u ** 1.2
        a = ph[0] + i * 2.4 + rng.uniform(-0.35, 0.35)
        k = kz(z0); o = trunk.pts[k]
        climb = (1.6 + 0.8 * u if hopea else 1.3 + 0.6 * u) * rng.uniform(0.8, 1.2)
        z1 = min(max(z0 + climb, zb + 0.5), H - 0.3)
        r = env(z1, a) * rng.uniform(0.85, 1.05)
        end = np.array([*(o[:2] + hor(a)[:2] * r), z1])
        t0 = hor(a) + hor(a + 1.57) * rng.uniform(-0.3, 0.3) + up * (P['rise'] + 0.5 * u + rng.uniform(-0.1, 0.25))
        # Hopea limbs arch out and their tips droop; Sterculia limbs twist and turn upward.
        t1 = hor(a) + up * ((0.0 + 0.9 * u) if hopea else (0.3 + 0.8 * u))
        b = branch(trunk, k, end, t0, t1, 0.4, 1.2)
        clothe(b, 0.35, np.clip(r * 0.65, 1.0, 2.2), 0.5 if hopea else 0.6, 0.2 if hopea else 0.1, 2)
    if not hopea: clothe(trunk, 0.8, 1.8, 0.6, 0.8, 2)

    # Load: foliage length carried by each branch.
    for b in B: b.load = length(b) * (1 - b.leafy) + 0.3
    for b in reversed(B): b.load += sum(B[k].load for k in b.kids)
    e = 2.1; tipr = 0.01 if hopea else 0.013
    scale = P['tr'] * 1.35 / (trunk.load ** (1 / e))
    for b in B:
        n = len(b.pts); t = np.linspace(0, 1, n)
        load = np.full(n, b.load)
        for k in b.kids: load[B[k].at + 1:] -= B[k].load
        r = np.maximum(scale * np.maximum(load, 0.3) ** (1 / e), tipr) * (1 - 0.35 * t)
        w = max(3, n // 4) | 1
        r = np.convolve(np.pad(r, w // 2, mode='edge'), np.ones(w) / w, 'valid')
        b.r = np.minimum.accumulate(r)
    k0 = kz(fork); r = trunk.r.copy()
    r[:k0 + 1] = P['tr'] * np.linspace(1.06, 0.92, k0 + 1)
    r[k0:] = np.minimum.accumulate(P['tr'] * 0.92 * (r[k0:] / r[k0]) ** 0.8)
    w = 9; r[k0:] = np.minimum.accumulate(np.convolve(np.pad(r, w // 2, mode='edge'), np.ones(w) / w, 'valid')[k0:])
    trunk.r = r

    # Twigs and source leaves. Foliage gathers into tufts spaced along the leafy stretch of every branch.
    LP, LD, LB, twigs = [], [], [], []
    for b in B:
        n = len(b.pts); L = length(b) * (1 - b.leafy)
        nt = max(1, int(round(L / (0.7 if hopea else 0.8))))
        for q in range(nt):
            u = 1 - (nt - 1 - q + (rng.uniform(0.2, 0.7) if q < nt - 1 else 0)) / nt
            k = int(np.clip(round((b.leafy + (1 - b.leafy) * u) * (n - 1)), 1, n - 1))
            o = b.pts[k]; h = nrm(b.pts[k] - b.pts[k - 1])
            size = rng.uniform(0.8, 1.2)
            for j in range(8):
                a = j * 2.4 + rng.uniform(-0.4, 0.4)
                rnd = np.array([np.cos(a) * 0.8, np.sin(a) * 0.8, (-0.9 if hopea else -0.45) + (1.7 if hopea else 1.0) * j / 7 + rng.uniform(-0.15, 0.15)])
                d = nrm(h * 0.5 + rnd)
                tl = rng.uniform(0.5, 0.85) * size * (1 if hopea else 0.85)
                mid = o + d * tl * 0.5 + [0, 0, 0.08 * tl]; end = o + d * tl - [0, 0, (0.12 if hopea else 0.0) * tl]
                twigs.append((np.array([o, mid, end]), b.i, k))
                cnt = 10
                t = rng.uniform(0.4 if hopea else 0.5, 1.0, cnt)[:, None]
                p = np.where(t < 0.5, o + (mid - o) * t * 2, mid + (end - mid) * (t * 2 - 1)) + rng.normal(0, 0.1, (cnt, 3))
                LP.append(p); LD.append(nrm(d + rng.normal(0, 0.25, (cnt, 3)))); LB.append(np.full(cnt, b.i))
    LP, LD, LB = map(np.concatenate, (LP, LD, LB))
    return P, B, twigs, LP, LD, LB
