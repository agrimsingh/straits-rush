"""Groomed guide curves over the scalp, turned into layered cards above a base shell."""
import numpy as np
from lib import *
from head import to_game, to_local, th_of, u_of
from body import rigid, dense, w_torso


def hairline(front=172, side=118, nape=45, recede=0.0):
    tab = np.c_[[0, 0.45, 0.8, 1.1, 1.3, 1.48, 1.75, 2.1, 2.6, 3.15],
                [front, front + 2 + recede, front - 8 + recede * 0.5, side + 30, side - 4, side + 18, side + 16, nape + 35, nape + 8, nape]]

    def f(a):
        return spline(tab, a)[..., 0]
    return f


class Scalp:
    def __init__(self, H, line):
        self.H, self.line = H, line
        # s at which each column crosses the hairline
        ths = np.linspace(-np.pi, np.pi, 181)
        ss = np.linspace(0.3, 1, 200)
        P = H.at(u_of(ths)[None].repeat(200, 0), ss[:, None].repeat(181, 1))
        above = P[..., 1] > line(np.abs(ths))[None]
        self.ths = ths; self.s0 = ss[above.argmax(0)]

    def s_of(self, th):
        return np.interp(th, self.ths, self.s0)

    def pt(self, th, k):
        """k 0 hairline .. 1 crown."""
        th = (np.asarray(th) + np.pi) % (2 * np.pi) - np.pi
        s = mix(self.s_of(th), 0.995, k)
        u = u_of(th)
        return self.H.at(u, s), norm(sample(self.H.lutn, s, u))

    def shell(self, vol, R=24, C=48, inset=0.0):
        k, t = np.meshgrid(np.linspace(0, 1, R), np.linspace(0, 1, C + 1), indexing='ij')
        th = (t - 0.5) * 2 * np.pi
        k = inset + (1 - inset) * k
        P, N = self.pt(th, k)
        lift = vol(th, k) * sm(inset, inset + 0.4, k) + 1.0 - 4.0 * (1 - sm(inset, inset + 0.2, k))
        return to_game(P + N * lift[..., None])


def cards(G, width, rng, outward, variants=(0, 1, 2, 3), segs=None, twist=0.3, name='cards', var=None, taper=0.25):
    """G (n, k, 3) in game space. Returns a Mesh of ribbons."""
    n, k, _ = G.shape
    if segs and segs < k:
        idx = np.linspace(0, k - 1, segs)
        i0 = np.minimum(idx.astype(int), k - 2); fr = (idx - i0)[None, :, None]
        G = G[:, i0] * (1 - fr) + G[:, i0 + 1] * fr; k = segs
    T = norm(np.gradient(G, axis=1))
    O = norm(outward(G))
    S = norm(np.cross(T, O))
    tw = rng.normal(0, twist, (n, 1, 1))
    S = norm(S + np.cross(S, T) * tw)
    t = np.linspace(0, 1, k)[None, :, None]
    w = (np.broadcast_to(width, (n,))[:, None, None]) * (0.7 + 0.3 * sm(0, 0.3, t)) * (1 - taper * t ** 1.5)
    P = np.stack([G - S * w / 2, G + S * w / 2], 2)
    var = rng.choice(variants, n) if var is None else var
    u0 = (var / 4 + 0.004)[:, None]; u1 = u0 + 0.242
    fl = rng.random((n, 1)) < 0.5
    u0, u1 = np.where(fl, u1, u0), np.where(fl, u0, u1)
    UV = np.stack([np.stack([u0 + 0 * t[..., 0], t[..., 0] + 0 * u0], -1), np.stack([u1 + 0 * t[..., 0], t[..., 0] + 0 * u0], -1)], 2)
    base = (np.arange(n)[:, None] * k + np.arange(k - 1)[None]) * 2
    a = base.ravel()
    Tr = np.concatenate([np.stack([a, a + 2, a + 1], 1), np.stack([a + 1, a + 2, a + 3], 1)])
    m = Mesh(P, UV, Tr, 2, name, 'cards')
    # face outward
    A, Bq, C = (m.pos[Tr[:, i]] for i in range(3))
    fn = np.cross(Bq - A, C - A)
    Nn = np.repeat(norm(O - T * (O * T).sum(-1, keepdims=True)).reshape(-1, 3), 2, 0)
    flip = (fn * Nn[Tr[:, 0]]).sum(1) < 0
    m.tris[flip] = m.tris[flip][:, ::-1]
    m.nrm = Nn
    m.aux = np.repeat(rng.integers(1, 256, n), 2 * k)
    m.t = np.repeat(np.tile(np.linspace(0, 1, k), n), 2)
    return m
