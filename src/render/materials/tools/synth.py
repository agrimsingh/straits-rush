"""Round 2 texture builders. Masonry, slabs and boards sit on an exact lattice so the shader can
re-deal individual units. Cell interiors come from CC0 scans.

Lattice convention (texture space, v up): `cols` x `rows` units per tile; each row is shifted
right by (row * bond) % 1 units. Arrays here are image space (row 0 on top).
"""
import numpy as np
from PIL import Image

import pack as P


def scan(src, cache, res=1024):
    f = P.fetch(src, cache)
    c = P.lin(P.load(f['Diffuse'], res))
    n = P.load(f['nor_gl'], res) * 2 - 1
    r = P.load(f['Rough'], res, 'L')
    h = P.load(f['Displacement'], res, 'L')
    ao = P.load(f['AO'], res, 'L') if 'AO' in f else np.ones_like(h)
    return c, n[..., :2], r, h, ao


def resize(a, w, h, wrap=False):
    """Resize float arrays; wrap=True keeps the result periodic when scaling up."""
    if a.ndim == 3:
        return np.stack([resize(a[..., i], w, h, wrap) for i in range(a.shape[2])], -1)
    if wrap:
        H, W = a.shape
        big = np.tile(a, (3, 3))
        o = np.asarray(Image.fromarray(big.astype(np.float32)).resize((3 * w, 3 * h), Image.BILINEAR))
        return o[h:2 * h, w:2 * w].copy()
    return np.asarray(Image.fromarray(a.astype(np.float32)).resize((w, h), Image.BILINEAR)).copy()


def crop(a, y, x, h, w):
    return a[np.ix_((np.arange(h) + y) % a.shape[0], (np.arange(w) + x) % a.shape[1])]


def rot90(a):
    return np.rot90(a, 1, (0, 1)).copy()


def rot90n(n):
    n = rot90(n)
    return np.stack([-n[..., 1], n[..., 0]], -1)


def highpass(a, s):
    return a - P.blur(a, s)


def soften(v, k):
    """Compress outliers of a zero-mean field."""
    return k * np.tanh(v / k)


class Detail:
    """Normalized scan detail: tone (mean 0 std 1), chroma offset, normal xy, height, rough."""

    def __init__(self, src, cache, res=1024, turn=False, hp=.08):
        c, n, r, h, _ = scan(src, cache, res)
        L = P.lum(c) + 1e-4
        t = P.norm_map(np.log(L))
        self.t = P.norm_map(highpass(t, hp))
        ch = (c[..., 0] - c[..., 2]) / L
        self.ch = P.norm_map(highpass(ch, hp))
        self.n = n
        self.h = P.norm_map(highpass(P.norm_map(h), hp))
        self.r = P.norm_map(highpass(P.norm_map(r), hp))
        if turn:
            self.t, self.ch, self.h, self.r = map(rot90, (self.t, self.ch, self.h, self.r))
            self.n = rot90n(self.n)


def harvest(src, cache, kx, ky, margin=.16):
    """Cut unit interiors out of a regular masonry scan."""
    c, n, r, h, _ = scan(src, cache)
    N = 1024
    low = highpass(h, .03)
    def joints(p, k):
        t = np.arange(N)
        ph = (np.angle((p * np.exp(-2j * np.pi * k * t / N)).sum()) + np.pi) / (-2 * np.pi) / k
        out = []
        for i in range(k):
            e = int(round(((ph + i / k) % 1) * N)); w = int(N / k * .18)
            idx = (np.arange(-w, w + 1) + e) % N
            sm = np.convolve(p[idx], np.ones(3) / 3, 'same')
            out.append(e - w + int(np.argmin(sm[1:-1])) + 1)
        return sorted(o % N for o in out)
    rows = joints(low.mean(1), ky)
    cells = []
    for i, y0 in enumerate(rows):
        ch_ = (rows[(i + 1) % ky] - y0) % N
        my = int(ch_ * margin) + 1
        band = crop(low, y0 + my, 0, ch_ - 2 * my, N).mean(0)
        cols = joints(band, kx)
        for j, x0 in enumerate(cols):
            cw = (cols[(j + 1) % kx] - x0) % N
            if abs(cw - N / kx) > N / kx * .2 or abs(ch_ - N / ky) > N / ky * .25:
                continue
            mx = int(ch_ * margin) + 1
            a = (y0 + my, x0 + mx, ch_ - 2 * my, cw - 2 * mx)
            cells.append((crop(c, *a), crop(n, *a), crop(h, *a)))
    return cells


class Layout:
    def __init__(self, res, cols, rows, bond=0.):
        self.res, self.cols, self.rows, self.bond = res, cols, rows, bond
        y, x = (np.mgrid[0:res, 0:res].astype(np.float32) + .5) / res
        v = (1 - y) * rows
        self.j = np.floor(v).astype(int); self.fy = v - self.j
        u = x * cols - (self.j * bond) % 1
        self.i = np.floor(u).astype(int) % cols; self.fx = u - np.floor(u)
        self.cw, self.chh = res / cols, res / rows
        self.d = np.minimum(np.minimum(self.fx, 1 - self.fx) * self.cw, np.minimum(self.fy, 1 - self.fy) * self.chh)
        self.t = np.zeros((res, res), np.float32)
        self.tint = np.ones((res, res, 3), np.float32)
        self.n = np.zeros((res, res, 2), np.float32)
        self.h = np.zeros((res, res), np.float32)
        self.var = np.zeros((res, res), np.float32)

    def fill(self, make):
        W, H = int(np.ceil(self.cw)), int(np.ceil(self.chh))
        px = np.minimum((self.fx * W).astype(int), W - 1)
        py = np.minimum(((1 - self.fy) * H).astype(int), H - 1)
        key = self.j * self.cols + self.i
        order = np.argsort(key.ravel(), kind='stable')
        bounds = np.searchsorted(key.ravel()[order], np.arange(self.cols * self.rows + 1))
        fp, fq = py.ravel(), px.ravel()
        for k in range(self.cols * self.rows):
            idx = order[bounds[k]:bounds[k + 1]]
            a, b = fp[idx], fq[idx]
            for name, val in make(k, W, H).items():
                tgt = getattr(self, name)
                flat = tgt.reshape(self.res * self.res, *tgt.shape[2:])
                flat[idx] = val[a, b] if np.ndim(val) >= 2 else val


def unit_from_detail(D, rng, W, H, zoom=1.0):
    w, h = max(4, int(W * zoom)), max(4, int(H * zoom))
    y, x = rng.integers(0, D.t.shape[0], 2)
    g = lambda a: resize(crop(a, y, x, h, w), W, H)
    return g(D.t), g(D.n), g(D.h)


def finish(L, tgt_col, joint_col, jw, bevel, depth, inner_rough=0., rough=.8, rstd=.04, ao=.35, edge_noise=0.):
    res = L.res
    d = L.d + (P.noise(res, 60, 60, 21) * edge_noise if edge_noise else 0)
    face = np.clip((d - jw) / max(bevel, .7), 0, 1)
    face = face * face * (3 - 2 * face)
    core = np.clip((d - jw) / 1.2 + .5, 0, 1)
    body = L.tint * np.maximum(1 + L.t, .1)[..., None]
    body = body / body[core > .5].mean(0) * P.hexc(tgt_col)
    mt = P.noise(res, 200, 200, 5) * .12
    mort = P.hexc(joint_col) * np.maximum(1 + mt, .2)[..., None]
    col = body * core[..., None] + mort * (1 - core[..., None])
    hgt = face + L.h * .08 * face
    nrm = P.h2n(hgt, depth)[..., :2] + L.n * core[..., None]
    occ = 1 - ao * (1 - np.clip((d - jw * .5) / (bevel + 2.5), 0, 1))
    rgh = rough + (1 - core) * inner_rough + L.var * .5 * rstd + L.t * rstd * .5
    return col, nrm, np.stack([occ, rgh, np.clip(.15 + .6 * hgt, 0, 1)], -1)


def tinted(rng, amt, warm):
    a, b = rng.standard_normal(2)
    a, b = np.clip(a, -2, 2), np.clip(b, -2, 2)
    return (1 + a * amt) * np.array([1 + b * warm, 1, 1 - b * warm], np.float32)


def grey(tgt, t, ch=None, warm=0.):
    c = P.hexc(tgt) * np.maximum(1 + t, .1)[..., None]
    if ch is not None:
        c = c * np.stack([1 + ch * warm, np.ones_like(ch), 1 - ch * warm], -1)
    return c


def pack_data(ao, r, h):
    return np.stack([np.clip(ao, 0, 1), np.broadcast_to(r, h.shape), np.clip(.5 + h * .2, 0, 1)], -1)


# ---------------- builders: return (albedo linear, normal xy, data), metres, sources ----------------

def asphalt(cache, rng):
    D = Detail('asphalt_07', cache, hp=.03)
    E = Detail('clean_asphalt', cache, hp=.03)
    t = soften(D.t * .8 + E.t * .5, 2.) * .2
    h = soften(D.h, 2.2)
    return grey('#5c5c5b', t), soften(D.n, .5) * 1.1, pack_data(1 - np.clip(-h, 0, 3) * .06, .88 + D.r * .03, h), 2.2


def concrete(cache, rng):
    D = Detail('concrete_wall_008', cache, hp=.02)
    t = soften(D.t, 1.6) * .07
    return grey('#a3a09a', t), soften(D.n, .3) * .8, pack_data(1 - np.clip(-D.h - 1, 0, 3) * .08, .86 + soften(D.r, 2) * .03, soften(D.h, 2)), 2.4


def concrete_board(cache, rng):
    # Horizontal board marks, 12 per tile, filled from formwork-textured concrete.
    D = Detail('wood_textured_concrete', cache, turn=True, hp=.05)
    F = Detail('concrete_wall_008', cache, hp=.03)
    res = 1024
    L = Layout(res, 1, 12, 0.)
    # Layout with a single column would cut a vertical joint; keep the formwork sheet seam faint.
    def make(k, W, H):
        t, n, h = unit_from_detail(D, rng, W, H, .9)
        return dict(t=soften(t, 2) * .08, n=soften(n, .4), h=soften(h, 2), tint=tinted(rng, .025, .004), var=rng.standard_normal())
    L.fill(make)
    L.t = L.t + soften(F.t, 1.8) * .05
    d = np.minimum(L.fy, 1 - L.fy) * L.chh
    dv = np.minimum(L.fx, 1 - L.fx) * L.cw
    fin = np.exp(-(d / 2.2) ** 2)
    seam = np.exp(-(dv / 2.5) ** 2)
    col = L.tint * np.maximum(1 + L.t - .1 * fin - .12 * seam, .1)[..., None]
    col = P.calibrate(col, P.hexc('#9b978f'))
    step = (L.fy - .5) * L.var * .08
    hgt = .6 + L.h * .06 + step - fin * .25 - seam * .25
    nrm = P.h2n(hgt, 2.5)[..., :2] + L.n * .6 + F.n * .5
    return col, nrm, np.stack([1 - .2 * fin - .2 * seam, .86 + F.r * .03, np.clip(hgt, 0, 1)], -1), 1.8


def plaster(cache, rng):
    D = Detail('plastered_wall', cache, res=512, hp=.015)
    t = soften(D.t, 1.8) * .018
    return grey('#d4d1c9', t), soften(D.n, .25) * .5, pack_data(np.ones_like(t), .9, soften(D.h, 2) * .5), 1.5


def plaster_weathered(cache, rng):
    D = Detail('plastered_wall', cache, hp=.02)
    res = 1024
    blot = P.noise(res, 12, 7, 31) * .7 + P.noise(res, 30, 30, 32) * .5 + P.noise(res, 90, 90, 33) * .3
    stain = np.clip(blot - .3, 0, 2.5)
    t = soften(D.t, 2) * .04 - soften(stain, 1.5) * .07 - np.clip(P.noise(res, 3, 3, 34), -2, 2) * .02
    c = grey('#c2bdb0', t, ch=stain - stain.mean(), warm=.03)
    return P.calibrate(c, P.hexc('#c2bdb0')), soften(D.n, .3) * .8, pack_data(np.ones_like(t), .92 + stain * .015, soften(D.h, 2)), 3.0


def timber(cache, rng):
    D = Detail('oak_veneer_01', cache, hp=.06)
    L = Layout(1024, 10, 1, 0.)
    def make(k, W, H):
        t, n, h = unit_from_detail(D, rng, W, H, 1.0)
        t = t - t.mean()
        pores = np.clip(-t - 1.2, 0, 2)
        return dict(t=t * .17 - pores * .12, n=n * 1.5, h=h, tint=tinted(rng, .07, .03), var=rng.standard_normal())
    L.fill(make)
    d = np.minimum(L.fx, 1 - L.fx) * L.cw
    L.d = d
    col, n, data = finish(L, '#7d5438', '#2e1f16', 1.3, 3.5, 1.6, inner_rough=.25, rough=.5, ao=.3)
    return col, n, data, 1.2


def timber_deck(cache, rng):
    D = Detail('brown_planks_08', cache, hp=.04)
    E = Detail('oak_veneer_01', cache, turn=True, hp=.06)
    L = Layout(1024, 1, 12, 0.)
    def make(k, W, H):
        t, n, h = unit_from_detail(D, rng, W, H, 1.0)
        t2, _, _ = unit_from_detail(E, rng, W, H, 1.0)
        t = soften(t - t.mean(), 2.5)
        return dict(t=t * .12 + t2 * .12, n=n, h=soften(h, 2), tint=tinted(rng, .06, .03), var=rng.standard_normal())
    L.fill(make)
    col, n, data = finish(L, '#806b58', '#231c17', 2.2, 4, 2.0, inner_rough=.2, rough=.72, rstd=.06, ao=.45)
    return col, n, data, 1.68


def masonry(cache, rng, src, kx, ky, cols, rows, bond, target, joint, metres, inner=.8, spread=.6, res=1024, **kw):
    cells = harvest(src, cache, kx, ky)
    means = np.array([c.reshape(-1, 3).mean(0) for c, _, _ in cells])
    gm = np.median(means, 0)
    hmean = np.mean([h.mean() for _, _, h in cells]); hstd = np.mean([h.std() for _, _, h in cells]) + 1e-4
    L = Layout(res, cols, rows, bond)
    chroma = kw.pop('chroma', .7); grain = kw.pop('grain', 0.)
    def make(k, W, H):
        i = rng.integers(len(cells)); c, n, h = cells[i]
        if rng.random() < .5:
            c, h, n = c[:, ::-1], h[:, ::-1], n[:, ::-1] * [-1, 1]
        c, n, h = (resize(a, W, H) for a in (c, n, h))
        rel = (means[i] / gm) ** spread
        g = rel.mean(); rel = g + (rel - g) * chroma
        Lc = P.lum(c) / (P.lum(c).mean() + 1e-4)
        return dict(t=(Lc - 1) * inner, n=n, h=soften((h - hmean) / hstd, 2.5), tint=np.clip(rel, .6, 1.5), var=rng.standard_normal())
    L.fill(make)
    if grain: L.t = L.t + P.noise(res, 250, 250, 43) * grain
    col, n, data = finish(L, target, joint, **kw)
    return col, n, data, metres


def brick(cache, rng):
    return masonry(cache, rng, 'red_brick', 6, 20, 8, 24, .5, '#8f5a46', '#9c9488', 1.8, inner=1.5, spread=.5,
                   jw=2.1, bevel=3, depth=2.0, rough=.86, inner_rough=.08, edge_noise=.5, chroma=.4, grain=.05)


def paving(cache, rng):
    return masonry(cache, rng, 'concrete_pavers_02', 10, 10, 6, 12, .5, '#8f8a84', '#5a5650', 1.2, inner=.7, spread=.6,
                   jw=2.2, bevel=5, depth=2.0, rough=.84, inner_rough=.1, edge_noise=.5, chroma=.3)


def paving_brick(cache, rng):
    return masonry(cache, rng, 'factory_brick', 5, 16, 6, 12, .5, '#86584a', '#6d655b', 1.2, inner=.5, spread=.45,
                   jw=2.2, bevel=4, depth=2.0, rough=.86, inner_rough=.08, edge_noise=.6, chroma=.4)


def slabs(cache, rng, src, cols, rows, bond, target, joint, metres, con, var, warm, grain=0., zoom=1., res=1024, **kw):
    D = Detail(src, cache, hp=.12)
    L = Layout(res, cols, rows, bond)
    g = P.noise(res, 300, 300, 41) + .6 * P.noise(res, 120, 120, 42)
    def make(k, W, H):
        t, n, h = unit_from_detail(D, rng, W, H, zoom)
        return dict(t=soften(t - .6 * t.mean(), 2.2) * con, n=soften(n, .4) * .6, h=soften(h, 2), tint=tinted(rng, var, warm), var=rng.standard_normal())
    L.fill(make)
    L.t = L.t + g * grain
    if grain:
        L.h = L.h + g * .6
    col, n, data = finish(L, target, joint, **kw)
    return col, n, data, metres


def granite(cache, rng):
    return slabs(cache, rng, 'rock_surface', 4, 8, .5, '#92908c', '#5d5b58', 2.4, con=.06, var=.035, warm=.012, grain=.09,
                 jw=1.4, bevel=2.5, depth=1.4, rough=.7, inner_rough=.2, ao=.3)


def stone(cache, rng):
    return slabs(cache, rng, 'seaside_rock', 3, 6, .5, '#bfb6a4', '#9a9282', 2.4, con=.06, var=.03, warm=.012, grain=.025, zoom=.8,
                 jw=1.6, bevel=4, depth=1.6, rough=.82, inner_rough=.1, ao=.3, edge_noise=.4)


def ceramic_tile(cache, rng):
    return slabs(cache, rng, 'plastered_wall', 24, 6, 0., '#c9c6bd', '#8e8b84', 1.44, con=.02, var=.03, warm=.012, res=768,
                 jw=1.3, bevel=1.8, depth=1.0, rough=.22, inner_rough=.6, ao=.3, rstd=.03)


def terracotta(cache, rng):
    # Interlocking clay tiles: 8 x 8 units on a 1.76 m tile.
    D = Detail('seaside_rock', cache, hp=.05)
    L = Layout(1024, 8, 8, 0.)
    def make(k, W, H):
        t, n, h = unit_from_detail(D, rng, W, H, 1.5)
        return dict(t=soften(t - t.mean(), 2) * .07, n=n * .3, h=h, tint=tinted(rng, .035, .02))
    L.fill(make)
    fx, fy = L.fx, L.fy
    # two shallow rolls per tile and an overlap step at the lower edge
    prof = .5 + .22 * np.cos(fx * 4 * np.pi) + .12 * np.exp(-((fx - .06) / .04) ** 2)
    vj = np.minimum(fx, 1 - fx) * L.cw
    prof = prof - .3 * np.exp(-vj / 2.0)
    hgt = prof * .6 + (1 - fy) * .35
    hgt = P.blur(hgt.astype(np.float32), .0012)
    shade = 1 - .45 * np.exp(-(1 - fy) * L.chh / 7) - .25 * np.exp(-vj / 2.5)
    col = L.tint * (np.maximum(1 + L.t, .2))[..., None]
    col = P.calibrate(col, P.hexc('#a5603f'))
    nrm = P.h2n(hgt, 9)[..., :2] + L.n
    ao = np.clip(shade, 0, 1)
    r = .7 + L.t * .3
    col = P.calibrate(col * (.7 + .3 * ao)[..., None], P.hexc('#a5603f'))
    return col, nrm, np.stack([ao, r, np.clip(hgt, 0, 1)], -1), 1.76


def grass(cache, rng):
    c, n, r, h, ao = scan('leafy_grass', cache)
    c2, n2, _, h2, _ = scan('sparse_grass', cache)
    res = 1024
    L1, L2 = P.norm_map(np.log(P.lum(c) + 1e-4)), P.norm_map(np.log(P.lum(c2) + 1e-4))
    m = np.clip(P.noise(res, 10, 10, 51) * 1.5, -1, 1) * .5 + .5
    clump = P.noise(res, 14, 14, 52) * .6 + P.noise(res, 40, 40, 53) * .5
    t = soften(highpass(L1, .06), 2.5) * (1 - m) + soften(highpass(L2, .06), 2.5) * m
    chn = P.norm_map(highpass((c[..., 0] - c[..., 1]) / (P.lum(c) + 1e-3), .05))
    v = np.exp(t * .34 + clump * .1)
    w = soften(chn, 2) * .06 + clump * .05
    col = P.calibrate(grey('#5f6e38', v - 1, ch=w, warm=1.0), P.hexc('#5f6e38'))
    hh = P.norm_map(h) * (1 - m) + P.norm_map(h2) * m + clump
    nrm = (n * (1 - m[..., None]) + n2 * m[..., None]) + P.h2n(clump, 1.5)[..., :2]
    return col, nrm, pack_data(1 - np.clip(-t - .3, 0, 3) * .1, .85 + t * .03, hh * .8), 1.8


def brushed(cache, rng):
    res = 512
    v = P.noise(res, 2.5, 220, 61) * .7 + P.noise(res, 10, 300, 62) * .6 + P.noise(res, 4, 50, 63) * .35
    col = grey('#b8b6b2', v * .06)
    r = .32 + v * .045
    return col, P.h2n(v, .05)[..., :2], pack_data(np.ones_like(v), r, v * .5), .5


def stainless(cache, rng):
    res = 256
    v = P.noise(res, 60, 60, 64) * .5 + P.noise(res, 2, 120, 65) * .5
    return grey('#c4c6c8', v * .008), P.h2n(v, .005)[..., :2], pack_data(np.ones_like(v), .14 + v * .012, v * .2), .5


def aluminium(cache, rng):
    res = 256
    v = P.noise(res, 110, 110, 66)
    return grey('#b4b9bd', v * .02), P.h2n(v, .02)[..., :2], pack_data(np.ones_like(v), .42 + v * .02, v * .3), .4


def rubber(cache, rng):
    D = Detail('rubberized_track', cache, res=512, hp=.02)
    t = soften(D.t, 2)
    return grey('#313132', t * .08), soften(D.n, .3) * .5, pack_data(np.ones_like(t), .8 + t * .03, t * .6), .6


# name: (builder, lattice (cols, rows, bond) or None, scan sources)
BUILDERS = {
    'asphalt': (asphalt, None, ['asphalt_07', 'clean_asphalt']),
    'concrete': (concrete, None, ['concrete_wall_008']),
    'concrete-board': (concrete_board, (1, 12, 0), ['wood_textured_concrete', 'concrete_wall_008']),
    'plaster': (plaster, None, ['plastered_wall']),
    'plaster-weathered': (plaster_weathered, None, ['plastered_wall']),
    'timber': (timber, (10, 1, 0), ['oak_veneer_01']),
    'timber-deck': (timber_deck, (1, 12, 0), ['brown_planks_08', 'oak_veneer_01']),
    'brick': (brick, (8, 24, .5), ['red_brick']),
    'paving': (paving, (6, 12, .5), ['concrete_pavers_02']),
    'paving-brick': (paving_brick, (6, 12, .5), ['factory_brick']),
    'granite': (granite, (4, 8, .5), ['rock_surface']),
    'stone': (stone, (3, 6, .5), ['seaside_rock']),
    'ceramic-tile': (ceramic_tile, (24, 6, 0), ['plastered_wall']),
    'terracotta-roof': (terracotta, (8, 8, 0), ['seaside_rock']),
    'grass': (grass, None, ['leafy_grass', 'sparse_grass']),
    'brushed-metal': (brushed, None, []),
    'stainless': (stainless, None, []),
    'aluminium': (aluminium, None, []),
    'rubber': (rubber, None, ['rubberized_track']),
}
