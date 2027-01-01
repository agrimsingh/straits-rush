"""Carapace built from a traced dorsal outline and height maps, in CARA centimetres."""
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree
from skimage.draw import polygon
from ck.sculpt import smooth_path
from ck.tex import sstep
from field import add_volume

# Half outline from the front midline round to the rear midline: (x, f).
HALF = [(0, 23.4), (5, 23.4), (9.5, 23.0), (14.5, 22.0), (18.5, 20.2), (24, 16.6), (29, 11.6), (33, 6.0), (35.2, 1.0), (35.0, -2.0),
        (31.5, -6.5), (26, -11.5), (20.5, -17), (16.5, -21.5), (13.5, -23.6), (7, -24.0), (0, -24.0)]

X0, F0, ST = -46.0, -34.0, 0.2
NX, NF = int(92 / ST) + 1, int(68 / ST) + 1


def outline(n=240):
    h = smooth_path(np.array(HALF, float), n)
    return np.vstack([h, (h[1:-1] * [-1, 1])[::-1]])


def seg_dist(Q, pts):
    """Distance from 2D points to a smooth curve, and the 0..1 parameter along it."""
    pts = np.array(pts, float)
    P = smooth_path(pts, 400) if len(pts) > 2 else np.linspace(pts[0], pts[1], 400)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    d, i = cKDTree(P).query(Q)
    return d, s[i] / s[-1]


def soft(Q, pts, r):
    d, t = seg_dist(Q, pts)
    return np.exp(-(d / r) ** 2) * np.sin(np.pi * np.clip(t, 0, 1)) ** 0.6


def gauss(Q, cx, cf, rx, rf, ang=0.0):
    c, s = np.cos(np.radians(ang)), np.sin(np.radians(ang))
    dx, df = Q[:, 0] - cx, Q[:, 1] - cf
    u, v = dx * c + df * s, -dx * s + df * c
    return np.exp(-((u / rx) ** 2 + (v / rf) ** 2))


# Dorsal grooves (right half).
H_GROOVE = [(9.5, 4.5), (7.2, 0.5), (6.0, -4.5), (7.0, -9), (6.2, -13), (9, -17)]
BRIDGE = [(-6.5, -5.0), (0, -7.0), (6.5, -5.0)]
CERVICAL = [(8.5, 1.5), (13, 4.5), (18, 9.5)]
RIDGE = [(11, 2.0), (18, 3.0), (25, 2.0), (32.5, -0.5)]      # epibranchial
GASTRIC = [(2, 9.5), (6, 10.2), (10, 9.8)]                   # mesogastric
FRONTAL = [(1.5, 15.5), (7, 16)]


def dorsal_relief(Q):
    """Relief in cm for mirrored (x, f)."""
    h = np.zeros(len(Q))
    h += 0.9 * gauss(Q, 8.5, 6.5, 8.5, 7.5)       # protogastric
    h += 0.9 * gauss(Q, 0, 1.0, 4.5, 7)            # mesogastric
    h += 1.4 * gauss(Q, 0, -12, 6.0, 5.0)          # cardiac
    h += 1.9 * gauss(Q, 17, -6.5, 8, 8.5, 30)      # branchial
    h += 0.6 * gauss(Q, 22, 9, 6, 5, -40)          # hepatic
    h += 0.35 * gauss(Q, 4.2, 16, 2.8, 2.2)        # frontal
    h -= 0.85 * soft(Q, H_GROOVE, 3.0)
    h -= 0.7 * soft(Q, BRIDGE, 2.0)
    h -= 0.5 * soft(Q, CERVICAL, 2.6)
    h -= 0.25 * gauss(Q, 0, 13, 3, 6)
    return h


class Maps:
    def __init__(self):
        xs = X0 + ST * np.arange(NX); fs = F0 + ST * np.arange(NF)
        self.xs, self.fs = xs, fs
        X, Fq = np.meshgrid(xs, fs, indexing='ij')
        Q = np.c_[np.abs(X.ravel()), Fq.ravel()]
        ol = outline(600)
        rr, cc = polygon((ol[:, 0] - X0) / ST, (ol[:, 1] - F0) / ST, X.shape)
        ins = np.zeros(X.shape, bool); ins[rr, cc] = True
        d = (ndimage.distance_transform_edt(~ins) - ndimage.distance_transform_edt(ins)) * ST
        # exact near-edge distance from the polygon
        near = np.abs(d) < 2
        P = np.c_[X[near], Fq[near]]
        dense = outline(4000)
        dd, _ = cKDTree(dense).query(P)
        d[near] = np.where(ins[near], -dd, dd)
        self.d = ndimage.gaussian_filter(d, 0.6)
        s = np.maximum(-ndimage.gaussian_filter(d, 6), 0).ravel()      # softened depth inside
        rear = sstep(-8, -20, Q[:, 1])
        fr = sstep(10, 22, Q[:, 1]) * sstep(26, 12, Q[:, 0])
        # dome: quicker rise toward the rear lip, gentle in front
        reach = 19 - 6 * rear
        q = np.clip(s / reach, 0, 1)
        dome = 1 - (1 - q) ** 2.1
        lip = 0.45 + 1.3 * rear + 0.5 * fr
        self.lip = lip.reshape(X.shape)
        rel = dorsal_relief(Q) * sstep(1, 8, s)
        H = 11.5
        # lengthwise falloff
        lon = 1 - 0.28 * sstep(-4, -22, Q[:, 1]) - 0.3 * sstep(6, 23, Q[:, 1])
        self.top = (lip + H * lon * dome + rel * 0.8).reshape(X.shape)
        self.relief = rel.reshape(X.shape)
        # ventral: rises away quickly under the front flange, fuller under the rear
        big = np.maximum(-ndimage.gaussian_filter(d, 14), 0).ravel()
        qb = np.clip((big - 1.5 * (1 - rear) + 1.0 * fr) / (17 - 7 * fr), 0, 1)
        belly = 1 - (1 - qb) ** 1.8
        lonb = 1 - 0.2 * sstep(12, 23, Q[:, 1]) - 0.25 * sstep(-12, -23, Q[:, 1])
        cheek = 1.5 * gauss(Q, 15, 9, 8, 9) * sstep(0, 5, big)
        self.bot = (-(0.4 + 0.8 * rear + 0.6 * fr) - (15.5 * belly * lonb) - cheek).reshape(X.shape)
        gt = np.gradient(ndimage.gaussian_filter(self.top, 2), ST); gb = np.gradient(ndimage.gaussian_filter(self.bot, 2), ST)
        self.kt = 1 / np.sqrt(1 + gt[0] ** 2 + gt[1] ** 2); self.kb = 1 / np.sqrt(1 + gb[0] ** 2 + gb[1] ** 2)

    def at(self, m, Q):
        c = np.array([(Q[:, 0] - X0) / ST, (Q[:, 1] - F0) / ST])
        return ndimage.map_coordinates(m, c, order=1, mode='nearest')

    def volume(self, step=0.4):
        lo, hi = np.array([-38.0, -22.0, -27.0]), np.array([38.0, 16.0, 27.0])
        n = np.ceil((hi - lo) / step).astype(int) + 1
        xs, ys, fs = (lo[i] + step * np.arange(n[i]) for i in range(3))
        X, Fq = np.meshgrid(xs, fs, indexing='ij'); Q = np.c_[X.ravel(), Fq.ravel()]
        g = lambda m: self.at(m, Q).reshape(len(xs), 1, len(fs))
        d2, t, b, kt, kb = g(self.d), g(self.top), g(self.bot), g(self.kt), g(self.kb)
        y = ys[None, :, None]
        dv = np.maximum((y - t) * kt, (b - y) * kb)
        vol = smax(d2, dv, 0.9)
        return add_volume(vol, lo, step)


def smax(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + h ** 3 * k / 6


_maps = None


def maps():
    global _maps
    if _maps is None:
        _maps = Maps()
    return _maps
