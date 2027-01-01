"""Modelled boughs: a woody axis with side shoots, twigs and individual leaves, baked with occlusion.

Bough frame: metres, attached at the origin, growing along +X, +Y up.
"""
import math
import numpy as np
from common import UP, unit, frame, Density

# leaf: length (m) and width/length. pairs: compound leaves. n: leaves per twig. frond: length of a leafy twig.
# hang: how far twigs hang. dome, pad: height and size of tufts. tone: linear albedo. tuft: how far leaves gather at twig tips.
FAMILIES = {
    'fine': dict(leaf=0.04, aspect=0.6, pairs=1, n=13, frond=0.2, hang=0.1, dome=0.7, pad=1.0, twigs=16, tone=(0.064, 0.082, 0.038), tuft=0.0),
    'droop': dict(leaf=0.05, aspect=0.55, pairs=1, n=11, frond=0.24, hang=0.35, dome=0.9, pad=1.0, twigs=15, tone=(0.066, 0.084, 0.037), tuft=0.0),
    'broad': dict(leaf=0.058, aspect=0.55, pairs=0, n=11, frond=0.2, hang=0.1, dome=0.85, pad=1.05, twigs=13, tone=(0.058, 0.076, 0.036), tuft=0.4),
    'open': dict(leaf=0.05, aspect=0.55, pairs=1, n=11, frond=0.22, hang=0.2, dome=0.8, pad=0.95, twigs=15, tone=(0.062, 0.080, 0.037), tuft=0.2),
}


class Geo:
    """Triangles of one modelled piece."""
    def __init__(s):
        s.P, s.A, s.G = [], [], []  # positions (n,3,3), attributes (n,3,8), group per tri
        s.leaves = []  # centres and areas for occlusion

    def add(s, P, A, g):
        s.P.append(P.astype(np.float32)); s.A.append(A.astype(np.float32)); s.G.append(np.full(len(P), g, np.int32))

    def done(s):
        return np.concatenate(s.P), np.concatenate(s.A), np.concatenate(s.G)


# Attributes per vertex: albedo rgb, normal xyz, leaf flag, exposure.
LEAF = np.array([[0, 0], [0.3, 1], [0.65, 0.8], [1, 0], [0.65, -0.8], [0.3, -1], [0.45, 0]], float)
LTRI = np.array([[0, 1, 6], [1, 2, 6], [2, 3, 6], [3, 4, 6], [4, 5, 6], [5, 0, 6]])
LTRI2 = np.array([[0, 1, 3], [0, 3, 5]])
LEAF2 = np.array([[0, 0], [0.45, 1], [0.65, 0.8], [1, 0], [0.65, -0.8], [0.45, -1], [0.45, 0]], float)


def leaves(geo, base, d, up, L, aspect, col, g, R, simple=False):
    """Add n leaves. base, d, up: (n,3); L: (n,); col: (n,3)."""
    n = len(base)
    if not n: return
    d = unit(d)
    side = unit(np.cross(d, up)); nrm = np.cross(side, d)
    T, tri = (LEAF2, LTRI2) if simple else (LEAF, LTRI)
    x = T[None, :, 0] * L[:, None]; y = T[None, :, 1] * (L * aspect * 0.5)[:, None]
    # Fold along the midrib and curl down toward the tip.
    z = np.abs(y) * 0.35 - (T[None, :, 0] ** 2) * L[:, None] * 0.18
    P = base[:, None] + d[:, None] * x[..., None] + side[:, None] * y[..., None] + nrm[:, None] * z[..., None]
    N = unit(nrm[:, None] - side[:, None] * (T[None, :, 1] * 0.45)[..., None] + d[:, None] * (T[None, :, 0] * 0.3)[..., None])
    shade = (0.82 + 0.3 * T[:, 0])[None, :, None]
    A = np.concatenate([col[:, None] * shade, N, np.ones((n, 7, 1)), np.zeros((n, 7, 1))], 2)
    geo.add(P[:, tri].reshape(-1, 3, 3), A[:, tri].reshape(-1, 3, 8), g)
    geo.leaves.append((base + d * L[:, None] * 0.5, L * L * aspect * 0.7))


def stem(geo, pts, r0, r1, g, col=(0.035, 0.03, 0.025)):
    pts = np.asarray(pts); k = len(pts)
    T = unit(np.gradient(pts, axis=0))
    a, _ = frame(T[0])
    ang = np.array([0, 2.094, 4.189])
    rad = np.linspace(r0, r1, k)
    A_ = unit(np.cross(T, a + 1e-3)); B_ = np.cross(T, A_)
    D = np.cos(ang)[None, :, None] * A_[:, None] + np.sin(ang)[None, :, None] * B_[:, None]
    P = pts[:, None] + D * rad[:, None, None]
    i = np.arange(k - 1)[:, None]; j = np.arange(3)[None]; j2 = (j + 1) % 3
    def gather(X):
        t1 = np.stack([X[i, j], X[i, j2], X[i + 1, j]], 2); t2 = np.stack([X[i, j2], X[i + 1, j2], X[i + 1, j]], 2)
        return np.concatenate([t1, t2], 2).reshape(-1, 3, 3)
    tp, tn = gather(P), gather(D)
    A = np.concatenate([np.broadcast_to(col, tp.shape), tn, np.zeros(tp.shape[:2] + (2,))], 2)
    geo.add(tp, A, g)


def grow_path(p, d, L, n, bend, R, wob=0.05):
    """A path from p along d that turns by `bend` (added to the direction over its length)."""
    pts = [np.asarray(p, float)]; d = unit(d); st = L / (n - 1)
    for _ in range(n - 1):
        d = unit(d + bend / (n - 1) + R.normal(0, wob, 3))
        pts.append(pts[-1] + d * st)
    return np.array(pts)


def at(pts, t):
    f = np.clip(np.atleast_1d(t), 0, 1) * (len(pts) - 1); i = np.minimum(f.astype(int), len(pts) - 2)
    return pts[i] + (pts[i + 1] - pts[i]) * (f - i)[:, None], unit(pts[i + 1] - pts[i])




def paths(p, d, L, n, bend, R, wob=0.08):
    """Many paths at once: (m, n, 3)."""
    m = len(p); d = unit(d); st = (np.broadcast_to(L, (m,)) / (n - 1))[:, None]
    out = [np.asarray(p, float)]
    for _ in range(n - 1):
        d = unit(d + bend / (n - 1) + R.normal(0, wob, (m, 3)))
        out.append(out[-1] + d * st)
    return np.stack(out, 1)




def tuft(geo, F, c, d, rad, g, R, tone, vigour=1.0, dim=1.0):
    """One tuft of short leafy twigs bursting from the end of a shoot."""
    hang = F['hang']
    nt = max(4, int(round(F['twigs'] * (rad / 0.2) ** 2 * vigour)))
    ax = unit(d * 0.8 + UP * (0.7 - hang) + R.normal(0, 0.3, 3))
    # Twigs leave in every direction of the upper two thirds of a squashed ball.
    q = unit(R.normal(size=(nt, 3)) + ax * 0.6 + d * 0.4)
    q = q * np.array([1.0, F['dome'], 1.0])
    rr = R.uniform(0.3, 1.25, nt) ** 0.8
    tl = F['frond'] * R.uniform(0.7, 1.5, nt)
    base = c + q * (rr * rad)[:, None] - unit(q) * tl[:, None] * 0.5
    tw = unit(q + d * 0.4 + R.normal(0, 0.35, (nt, 3)))
    tp = paths(base, tw, tl, 4, np.array([0, -0.15 - hang * 1.6, 0]), R, 0.15)
    m = F['n']
    s = np.linspace(0.15 + 0.4 * F['tuft'], 1.0, m)
    f = s * 3; i = np.minimum(f.astype(int), 2)
    a, b = tp[:, i], tp[:, i + 1]
    B = a + (b - a) * (f - i)[None, :, None]; bd = unit(b - a)
    sd = unit(np.cross(bd, UP + 0.013)); ud = np.cross(sd, bd)
    if F['pairs']:
        sg = np.where(np.arange(m) % 2, 1.0, -1.0)[None, :, None]
        ld = bd * 0.55 + sd * sg - ud * 0.2 + R.normal(0, 0.35, (nt, m, 3)) - UP * hang * 0.6
    else:
        ph = np.arange(m)[None] * 2.4 + R.uniform(0, 6, (nt, 1))
        ld = bd * 0.7 + sd * np.cos(ph)[..., None] + ud * np.sin(ph)[..., None] * 0.7 + R.normal(0, 0.3, (nt, m, 3)) - UP * (0.15 + hang * 0.6)
    ld[:, -1] = bd[:, -1]
    # Leaves face up and outward; a share turns toward the viewer so they read as leaves.
    upv = UP * 0.7 + q[:, None] * 0.8 + np.array([0, 0, 0.6]) + R.normal(0, 0.55, (nt, m, 3))
    ll = F['leaf'] * R.uniform(0.75, 1.25, (nt, m)) * (0.8 + 0.3 * np.sin(np.minimum(s, 0.95) * 3))
    v = np.exp(R.normal(0, 0.16, nt)); h = R.normal(0, 0.05, nt)
    cc = tone * v[:, None] * np.stack([1 + h, np.ones(nt), 1 - h], 1)
    cc = cc[:, None] * np.exp(R.normal(0, 0.2, (nt, m, 1)))
    B = B.reshape(-1, 3); cc = cc.reshape(-1, 3)
    rel = (B - c) / rad
    # Each tuft is lit from above and darker underneath.
    form = np.clip(0.5 + 0.6 * rel[:, 1] + 0.3 * rel[:, 2], 0, 1)
    cc = cc * ((0.45 + 1.2 * form) * dim)[:, None]
    leaves(geo, B, ld.reshape(-1, 3), upv.reshape(-1, 3), ll.ravel(), F['aspect'], cc, g, R, simple=True)


def bough(fam, seed, L=3.0, ang=30.0, vigour=1.0, loose=1.0, wood=1.0):
    """Grow one bough toward `ang` degrees above +X: a woody axis with alternate side shoots that fork again
    into twigs, each ending in a tuft of leaves. Returns geometry, axis and pads [(shoot path, radius)]."""
    F = FAMILIES[fam]; R = np.random.default_rng(seed); RL = np.random.default_rng(seed + 999)
    geo = Geo()
    a = math.radians(ang)
    d0 = unit([math.cos(a), math.sin(a), 0])
    sag = (0.25 + F['hang'] * 0.8) * math.cos(a)
    axis = grow_path(np.zeros(3), unit(d0 + UP * sag * 0.6), L * 0.8, 10, np.array([0, -sag * 1.3, R.normal(0, 0.3)]), R, 0.07)
    bark = (0.022, 0.02, 0.014)
    if wood: stem(geo, axis[4:], 0.014 * wood, 0.005, 0, bark)
    tone = np.array(F['tone'])
    pads = []
    n = int(R.integers(8, 11))
    side = R.choice([-1, 1])
    k_ = 1
    for k in range(n + 1):
        t = min(1.0, 0.3 + 0.7 * (k + R.uniform(0, 0.8)) / n) if k < n else 1.0
        q, td = at(axis, t); q, td = q[0], td[0]
        side = -side
        perp = unit(np.cross([0, 0, 1.0], td))
        zz = R.uniform(-0.8, 0.8)
        out = unit(perp * side * R.uniform(0.7, 1.3) + np.array([0, 0.15, zz]))
        d = unit(td * R.uniform(0.5, 1.0) + out) if k < n else td
        sl = L * R.uniform(0.22, 0.36) * (1.2 - 0.5 * t) * loose if k < n else L * 0.1
        sp_ = grow_path(q, d, sl, 6, np.array([0, 0.25 - F['hang'] * 1.2, 0]), R, 0.16)
        if wood and t > 0.45: stem(geo, sp_, 0.009 * wood, 0.004, 0, bark)
        hh = R.normal(0, 0.05)
        tone_k = tone * R.uniform(0.85, 1.15) * np.array([1 + hh, 1, 1 - hh])
        e = unit(sp_[-1] - sp_[-3])
        rad = L * R.uniform(0.1, 0.14) * F['pad']
        pads.append((sp_, rad * 1.5))
        # Shoots at the back sit in the shade of those in front.
        dim = 0.7 + 0.5 * np.clip(sp_[-1][2] / (L * 0.35) + 0.5, 0, 1)
        tr = L * 0.085 * F['pad']
        tuft(geo, F, sp_[-1], e, tr * 1.15, k_, RL, tone_k, vigour, dim); k_ += 1
        for j in range(7):
            q2, t2 = at(sp_, R.uniform(0.2, 1.0)); q2, t2 = q2[0], t2[0]
            d2 = unit(t2 * 0.7 + R.normal(0, 0.8, 3) * np.array([1, 0.7, 0.8]) + UP * 0.15)
            c2 = q2 + d2 * rad * R.uniform(0.4, 1.3)
            if wood: stem(geo, np.array([q2, (q2 + c2) / 2 + UP * 0.03, c2]), 0.005, 0.003, 0, bark)
            tuft(geo, F, c2, d2, tr * R.uniform(0.75, 1.2), k_, RL, tone_k * R.uniform(0.85, 1.15), vigour, dim * R.uniform(0.8, 1.15)); k_ += 1
    return geo, axis, pads
