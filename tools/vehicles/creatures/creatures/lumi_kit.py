"""Helpers for Lumi's explicit meshes: skinned piece assembly, fur pattern and fur cards."""
import numpy as np
from ck import geo
from ck.mesh import merge
from ck.rig import mirror_name
from ck.sculpt import norm
from ck.surface import col, mix
from ck.tex import sstep, fbm, cells


def full(c, n):
    return np.broadcast_to(col(c), (n, 3)).copy()


class Kit:
    """Collects explicit mesh pieces with their skin weights into one part."""

    def __init__(self, cr):
        self.cr, self.ms, self.ws, self.cache = cr, [], [], {}

    def dense(self, n, w):
        if isinstance(w, np.ndarray):
            return w
        W = np.zeros((n, len(self.cr.skel.bones)))
        for b, x in ({w: 1.0} if isinstance(w, str) else w).items():
            W[:, self.cr.skel.index(b)] += x
        return W

    def add(self, m, w, rect=(0, 0, 1, 1), mirror=True, thin=None):
        m.uv = np.asarray(rect[:2]) + np.clip(m.uv, 0, 1) * (np.asarray(rect[2:]) - rect[:2])
        m.attrs = dict(thin=np.broadcast_to(0.0 if thin is None else thin, (len(m.v),)).astype(float).copy())
        W = self.dense(len(m.v), w)
        self.ms.append(m); self.ws.append(W)
        if mirror:
            idx = {n: i for i, n in enumerate(self.cr.skel.names)}
            perm = np.arange(len(idx))
            for n, i in idx.items():
                j = idx.get(mirror_name(n), i)
                if j != i:
                    perm[i], perm[j] = j, i
            L = W[:, perm]
            self.ms.append(m.mirrored()); self.ws.append(L)

    def done(self):
        m = merge(self.ms)
        self.cache[len(m.v)] = np.concatenate(self.ws)
        self.ms, self.ws = [], []
        return m

    def weights(self, V):
        return self.cache[len(V)]


def sub_uv(tx, rect):
    r = np.asarray(rect, float)
    q = (tx.uv - r[:2]) / (r[2:] - r[:2])
    return np.all((q > -0.01) & (q < 1.01), 1), np.clip(q[:, 0], 0, 1), np.clip(q[:, 1], 0, 1)


def coat(P, scale=1.0, seed=0, flecks=1.0, patches=1.0, pale=0.0):
    """Lichen-mottled colugo coat with soft borders and scattered cream flecks."""
    Q = P / scale
    n = len(P)
    warp = np.c_[fbm(Q, 0.05, 2, seed + 1), fbm(Q, 0.05, 2, seed + 2), fbm(Q, 0.05, 2, seed + 3)] - 0.5
    R = Q + warp * 0.06
    big = fbm(R, 0.11, 3, seed + 4)
    mid = fbm(R, 0.035, 3, seed + 5)
    grit = fbm(Q, 0.008, 2, seed + 9)
    c = mix(full('#5c5a4c', n), col('#8a8772'), sstep(0.34, 0.66, big))
    c = mix(c, col('#6f7a5e'), sstep(0.45, 0.68, fbm(Q, 0.08, 2, seed + 6)) * 0.5)
    c = mix(c, col('#46443a'), sstep(0.5, 0.72, mid) * 0.5)
    c = mix(c, col('#a29f8a'), sstep(0.52, 0.32, mid) * 0.4)
    if np.any(pale):
        c = mix(c, col('#b3ad98'), pale)
    c = c * (0.84 + 0.32 * grit)[:, None]
    rag = (mid - 0.5) * 0.8 + (grit - 0.5) * 0.5
    if np.any(patches):
        # irregular lichen rosettes with broken, soft edges
        ce = cells(R * [1, 0.75, 1], 0.075, seed + 8)
        brk = fbm(R, 0.014, 2, seed + 12)
        p = sstep(0.34, 0.14, ce[:, 0] + rag) * (ce[:, 2] > 0.68) * (0.45 + 0.55 * sstep(0.35, 0.6, brk))
        c = mix(c, col('#c4c0ae'), p * 0.8 * patches)
    if np.any(flecks):
        cluster = 0.25 + 0.75 * sstep(0.42, 0.6, fbm(Q, 0.13, 2, seed + 10))
        ce = cells(Q + warp * 0.02, 0.026, seed + 7)
        size = 0.16 + 0.16 * ((ce[:, 2] * 7.3) % 1)
        s = sstep(size, size * 0.45, ce[:, 0] + (grit - 0.5) * 0.25) * (ce[:, 2] > 0.62) * cluster
        c = mix(c, col('#d6d0bc'), np.clip(s * 1.2, 0, 1) * flecks)
    return c


def strands(u, v, seed=0, count=14, spread=0.25):
    """Alpha and shade of a soft tuft; v runs root to tip."""
    rng = np.random.default_rng(seed)
    a = np.zeros(len(u))
    for x, L, w, b in zip(rng.uniform(0.1, 0.9, count), rng.uniform(0.55, 1.0, count), rng.uniform(0.05, 0.09, count), rng.normal(0, 0.08, count)):
        L = L * (1 - 0.5 * abs(x - 0.5))
        t = v / L
        cx = 0.5 + (x - 0.5) * (1 - spread * v) + b * v * v
        a = np.maximum(a, np.clip((w * (1 - t * 0.85) - np.abs(u - cx)) / 0.02, 0, 1) * (t < 1))
    a = np.maximum(a, ((v < 0.2) & (np.abs(u - 0.5) < 0.42)).astype(float))
    return a, 0.78 + 0.32 * v


def tuft(p, n, d, L, w, lift=0.3, rows=2):
    """One fur card rooted at p, lying along d."""
    t = np.linspace(0, 1, rows + 1)[:, None]
    P = p - n * L * 0.12 - d * L * 0.15 + d * L * t + n * L * lift * (t * 1.6 - 0.6 * t * t)
    s = norm(np.cross(n, d))
    ww = w * (0.8 + 0.3 * np.sin(np.pi * t[:, 0] * 0.8))
    G = np.stack([P - s * ww[:, None], P + s * ww[:, None]], 1)
    m = geo.grid(G)
    m.n = np.tile(n, (len(m.v), 1))
    return m
