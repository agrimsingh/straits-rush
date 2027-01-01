"""Bake the bough library into one atlas for floodlight.

Channels: R leaf detail around 0.5 (stops / 6), G and B how each texel turns toward the card's right and up,
A coverage. Four rows of boughs, then one row holding a tileable bark cell.
"""
from multiprocessing import Pool
import numpy as np
import cv2
from PIL import Image
import bough as B
from bakeview import occlude, view, render, skylight
from common import fill, lin, LW

N, ROWS = 2048, 5
FAMS = list(B.FAMILIES)
# Spread of leaf brightness around its mean, by percentile.
PCT = [0, 1, 5, 10, 25, 50, 75, 90, 95, 99, 100]
SPREAD = [0.03, 0.054, 0.132, 0.198, 0.38, 0.754, 1.356, 2.136, 2.721, 4.023, 5.5]


def fit(P, basis, pad=1.06):
    r, u, f = basis
    Q = P.reshape(-1, 3)[::7]
    x, y, z = Q @ r, Q @ u, Q @ f
    x0, x1 = np.percentile(x, [0.3, 99.7]); y0, y1 = np.percentile(y, [0.3, 99.7])
    size = max(x1 - x0, y1 - y0) * pad
    c = r * (x0 + x1) / 2 + u * (y0 + y1) / 2 + f * np.median(z)
    return c, size


def cell(P, A, basis, px, c=None, size=None):
    if c is None: c, size = fit(P, basis)
    o = render(P, A, basis, c, size, px)
    o.update(c=c, size=size, basis=basis, px=px)
    return o

CELL = 512  # four across


def shade(o):
    """Exposure and occlusion of each texel of a baked bough."""
    m = o['a'] > 0.5
    v = o['vis']
    lo, hi = np.percentile(v[m], [5, 97])
    e = np.clip((v - lo) / (hi - lo + 1e-6), 0, 1)
    sky = 0.5 + 0.5 * o['nrm'][..., 1]
    # Nearer leaves stand proud of the mass; leaves deep in it are sheltered.
    z = o['z']; z0, z1 = np.percentile(z[m], [5, 95])
    front = 1 - np.clip((z - z0) / (z1 - z0 + 1e-6), 0, 1)
    cav = np.clip((o['cav'] - 0.45) / 0.55, 0, 1)
    occ = np.clip(0.55 * e + 0.1 * sky + 0.2 * cav + 0.15 * front, 0, 1)
    o0, o1 = np.percentile(occ[m], [3, 97])
    return e, np.clip((occ - o0) / (o1 - o0 + 1e-6), 0, 1), sky


# Growth direction of each baked bough, in degrees above horizontal. Cards mirror them for the other side.
ANGS = [-15, 15, 45, 80]


# Contrast of leaf brightness at each scale (blur in pixels of a 512 cell), as measured on photographic foliage.
BANDS = [(1.5, 0.063), (4, 0.035), (10, 0.028), (25, 0.032)]
LOW = 0.045


def balance(x, m, k=1.0):
    """Rebalance the contrast of a scalar field so each scale carries its expected share."""
    w = m.astype(np.float32); x = np.where(m, x, 0).astype(np.float32)
    mu, sd = x[m].mean(), x[m].std() + 1e-6
    x = ((x - mu) / sd * 0.12 * w).astype(np.float32)
    prev, acc = x, np.zeros_like(x)
    for s, want in BANDS:
        b = cv2.GaussianBlur(x, (0, 0), s) / (cv2.GaussianBlur(w, (0, 0), s) + 1e-4)
        band = prev - b
        acc += band * (want / (band[m].std() + 1e-6)) ** k
        prev = b
    return acc + prev * (LOW / (prev[m].std() + 1e-6)) ** k


def one(job):
    fi, bi, opt = job
    fam = FAMS[fi]; ang = ANGS[bi]
    basis = view(0.0, 0.0)
    vig = 1.0
    for it in range(3):
        geo, axis, pads = B.bough(fam, 100 * fi + bi * 7 + 1 + opt.get('seed', 0), L=3.0, ang=ang, vigour=vig, loose=opt.get('loose', 1.0),
                                  wood=opt.get('wood', 1.0))
        if it == 2: break
        # Regrow thinner or fuller until the bough fills its share of the cell.
        P0, A0, G0 = geo.done()
        cov = (cell(P0, A0, basis, 256, *fit(P0[G0 > 0], basis))['a'] > 0.5).mean()
        vig *= (opt.get('cover', 0.38) / cov) ** 1.8
    P, A, G, D = occlude(geo, cell=0.08, k=0.8)
    A[..., 7] = (0.4 * A[..., 7] + 0.6 * skylight(P, A, px=512, soft=0.3)[:, None])
    c, size = fit(P[G > 0], basis)
    o = cell(P, A, basis, CELL, c, size)
    o['kind'] = ang
    return fam, 'part', o


def build(opt):
    with Pool(5) as p: return p.map(one, [(fi, bi, opt) for fi in range(len(FAMS)) for bi in range(len(ANGS))])


def mblur(x, w, s):
    return cv2.GaussianBlur((x * w).astype(np.float32), (0, 0), s) / (cv2.GaussianBlur(w, (0, 0), s) + 1e-4)


def finish(cells, bark):
    """Returns the atlas (v down) and the library tree.grow reads."""
    A = np.zeros((CELL * ROWS, N, 4), np.float32); A[..., :3] = 0.5
    meta = {}
    for i, (fam, kind, o) in enumerate(cells):
        x, y, px = (i % 4) * CELL, (i // 4) * CELL, o['px']
        e, occ, _ = shade(o)
        a = o['a'].copy(); b = 3; a[:b] = a[-b:] = 0; a[:, :b] = a[:, -b:] = 0
        m = a > 0.5; w = m.astype(np.float32)
        l = o['col'] @ LW + 1e-5
        score = balance(np.log(l / l[m].mean()) + 1.2 * (occ - 0.5), m)
        # At night the boughs are seen small, so give tuft-scale contrast a little more.
        score = score + 0.8 * (mblur(score, w, 3) - mblur(score, w, 16))
        order = np.argsort(score[m]); r = np.empty(len(order)); r[order] = np.linspace(0, 100, len(order))
        det = np.zeros_like(l); det[m] = np.log2(np.interp(r, PCT, SPREAD) / 0.9)
        det = np.clip(det, -3, 3)
        # Relief: the modelled leaves' own facing, plus the larger form of each tuft read from depth and coverage.
        z = fill(o['z'], m).astype(np.float32)
        h = (-cv2.GaussianBlur(z, (0, 0), 6) * (px / o["size"]) + cv2.GaussianBlur(w, (0, 0), 14) * 40).astype(np.float32)
        gx, gy = cv2.Sobel(h, cv2.CV_32F, 1, 0, ksize=3) / 8, cv2.Sobel(h, cv2.CV_32F, 0, 1, ksize=3) / 8
        g = 0.5 / (np.hypot(gx, gy)[m].mean() + 1e-6)
        nx = np.clip(0.6 * o['nrm'][..., 0] - np.clip(gx * g, -1, 1) * 0.8, -1, 1)
        ny = np.clip(0.6 * (o['nrm'][..., 1] - o['nrm'][m][:, 1].mean()) + np.clip(gy * g, -1, 1) * 0.8, -1, 1)
        c = fill(np.dstack([0.5 + det / 6, 0.5 + nx * 0.5, 0.5 + ny * 0.5]), m)
        A[y:y + px, x:x + px] = np.dstack([c, a])
        rect = [x / N, 1 - (y + px) / N, (x + px) / N, 1 - y / N]
        meta.setdefault(fam, {}).setdefault(kind, []).append(dict(rect=rect, size=float(o['size']), cover=float(m.mean()), kind=o['kind']))
    bk = np.asarray(Image.open(bark).convert('RGB').resize((CELL, CELL), Image.LANCZOS), np.float32) / 255
    L = np.log2(lin(bk) @ LW + 0.01).astype(np.float32)
    wrap = lambda x, s: cv2.GaussianBlur(np.tile(x, (3, 3)), (0, 0), s)[CELL:2 * CELL, CELL:2 * CELL]
    # Coarser furrows, so bark keeps its grain at a distance.
    L = wrap(L, 1.5) + 1.5 * (wrap(L, 4) - wrap(L, 30)); L = np.clip((L - L.mean()) / L.std(), -3, 3)
    h = wrap(L, 3)
    gx, gy = (np.roll(h, -2, 1) - np.roll(h, 2, 1)) / 4, (np.roll(h, -2, 0) - np.roll(h, 2, 0)) / 4
    g = 0.5 / (np.hypot(gx, gy).mean() + 1e-6)
    A[N:] = np.tile(np.dstack([0.5 + L / 6, 0.5 - np.clip(gx * g, -1, 1) * 0.5, 0.5 + np.clip(gy * g, -1, 1) * 0.5, np.ones_like(L)]), (1, 4, 1))
    return (np.clip(A, 0, 1) * 255 + 0.5).astype(np.uint8), meta
