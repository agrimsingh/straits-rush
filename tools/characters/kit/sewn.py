"""Garments cut from flat patterns, draped by simulation and textured from AI-generated fabric images."""
from functools import lru_cache
import numpy as np
from scipy.spatial import cKDTree
from core import *
import core
from body import SX, SY, SZ, HX
from drape import upsample, collider, girth
import patterns as PT
import photo as PH


def spans(n, breaks, step):
    """Sample positions along an axis of n-1 cells; identical for any two axes cut the same way."""
    pts = [0, *breaks, n - 1]
    out = [0]
    for a, b in zip(pts[:-1], pts[1:]):
        k = max(1, int(round((b - a) / step)))
        out += [a + int(round((b - a) * i / k)) for i in range(1, k + 1)]
    return np.array(out)


class GridW:
    """Skin weights stored on the garment surface."""
    def __init__(self, P, W):
        self.t, self.W = cKDTree(P.reshape(-1, 3)), W.reshape(-1, 19)

    def __call__(self, P):
        return self.W[self.t.query(P)[1]]


def surface(G, vol, tint, K=8, rb=(), cb=(), steps=(1.5, 3, 6), csteps=None):
    """Upsample every panel of a draped garment into a patch."""
    out = []
    allp = np.concatenate([upsample(p.P, p.shape[0] * 2, p.shape[1] * 2, 1).reshape(-1, 3) for p in G.panels])
    pv = points_volume(allp, 0.01, 0.1)
    for p in G.panels:
        H, W = (p.shape[0] - 1) * K + 1, (p.shape[1] - 1) * K + 1
        P = upsample(p.P, H, W)
        uv = upsample(p.uv, H, W, 1)
        q = Patch(P, closed=False, inside=p.inside(P), mat='cloth', tint=tint, res=p.shape, rough=0.88)
        q.N = norm(blur(q.N, K * 0.5))
        q.u, q.v = uv[..., 0], uv[..., 1]
        # arc length down and across each panel
        q.down = np.r_[np.zeros((1, W)), np.cumsum(np.linalg.norm(np.diff(uv, axis=0), axis=2), 0)]
        q.up = q.down[-1] - q.down
        q.across = np.c_[np.zeros(H), np.cumsum(np.linalg.norm(np.diff(uv, axis=1), axis=2), 1)]
        q.edge = np.minimum(q.across, q.across[:, -1:] - q.across)
        q.s = np.linspace(0, 1, H)[:, None] * np.ones(W); q.t = np.linspace(0, 1, W)[None] * np.ones((H, 1))
        q.panel, q.K, q.weld = p, K, True
        r_, c_ = getattr(p, 'rb', rb), getattr(p, 'cb', cb)
        q.idx = [(spans(p.shape[0], r_, s) * K, spans(p.shape[1], c_, c) * K) for s, c in zip(steps, csteps or steps)]
        ao = ao_from(P, q.N, pv, 0.07, K, 16)
        q.ao = 0.55 + 0.45 * ao
        out.append(q)
    return out


PRINTS = dict(floral=0.32, geo=0.3)


def fabric(q, name, col, size=0.25, amt=1.0, bump=0.0006, rough=0.88):
    pr = PRINTS.get(name)
    if pr:
        base = PH.printed(name, q.u + 0.1, q.v, pr) * 0.8
        name = 'jersey'
    T = PH.tiled(name, q.u + 0.37 * len(name), q.v, size)
    L = PH.lum(T) - 1
    q.col = (base if pr else np.asarray(col)) * (1 + amt * (T - 1))
    q.bump = bump * L * 4
    q.rough = rough + 0.3 * L


def stitch(q, d, along, depth=0.0008, dark=0.15, off=0.006, thread=None):
    gr = g(d, 0, 0.0018)
    q.bump = q.bump - depth * gr + 0.5 * depth * g(d, 0.005, 0.004)
    q.col = q.col * (1 - dark * gr)[..., None]
    q.ao = q.ao * (1 - 0.2 * gr)
    if off:
        st = g(d, off, 0.0012) * (0.6 + 0.4 * np.sin(along * 2 * np.pi / 0.007))
        q.bump = q.bump + 0.4 * depth * st
        if thread is None:
            q.col = q.col * (1 - 0.12 * st)[..., None]
        else:
            q.paint(thread, st * 0.7)


def band(q, d, w, lift=0.0012, tone=0.95):
    m = ss(w + 0.001, w - 0.001, d)
    q.bump = q.bump + lift * m
    q.col = q.col * mix(1, tone, m)[..., None]
    stitch(q, d - w, q.across, off=0)
    return m


def torso_in(P):
    return np.stack([0 * P[..., 0], np.minimum(P[..., 1], 1.33), 0.01 + 0 * P[..., 0]], -1)


def limit_x(P, lim, y0=0.62, y1=1.12):
    """Ease the sides in where the hands of the fixed rig hang."""
    ax = np.abs(P[..., 0]); k = lim - 0.04
    xs = np.where(ax > k, k + 0.04 * np.tanh((ax - k) / 0.04), ax)
    w = ss(y0 - 0.25, y0 + 0.1, P[..., 1]) * ss(y1 + 0.1, y1, P[..., 1])
    Q = P.copy(); Q[..., 0] = np.sign(P[..., 0]) * mix(ax, xs, w)
    return Q


def relax(G, s=0.6):
    """Light smoothing that leaves sewn edges in place."""
    for p in G.panels:
        Q = blur(p.P, s)
        Q[0], Q[-1], Q[:, 0], Q[:, -1] = p.P[0], p.P[-1], p.P[:, 0], p.P[:, -1]
        p.P = Q


# ------------------------------------------------------------------ textures from the flat lays

@lru_cache(None)
def tee_creases():
    R = PH.raw('tee_flat'); C = to_lin(R)
    m = ndi.binary_erosion(R.mean(-1) > 0.55, iterations=6)
    L = PH.lum(C)
    r = L / np.maximum(PH.mblur(L, m, 30), 1e-3)
    return PH.fill(np.clip(r, 0.6, 1.4), m)


@lru_cache(None)
def jeans_map():
    R = PH.raw('jeans_flat'); C = to_lin(R)
    m = ndi.binary_fill_holes(ndi.binary_closing((R[..., 2] - R[..., 0]) > 0.06, iterations=5))
    inner = ndi.binary_erosion(m, iterations=4)
    L = PH.lum(C)
    # keep the wash, drop the broad falloff
    ref = np.median(L[inner])
    sh = PH.mblur(L, inner, 90)
    C = C * ((ref / np.maximum(sh, 1e-3)) ** 0.6)[..., None]
    edges = {}
    for view, x0, cx, top, cr in (('front', 0, 290, 46, 282), ('back', 512, 723, 44, 290)):
        M = m[:, x0:x0 + 512]
        rows = np.arange(1024)
        lo = np.full(1024, np.nan); li = lo.copy(); ro = lo.copy(); ri = lo.copy()
        for y in range(top, 940):
            xs = np.where(M[y])[0] + x0
            if len(xs) < 20:
                continue
            a, b = xs[xs < cx], xs[xs >= cx]
            lo[y], ro[y] = a.min(), b.max()
            li[y] = a.max() if y > cr + 4 else cx; ri[y] = b.min() if y > cr + 4 else cx
        ok = ~np.isnan(lo)
        f = lambda A: ndi.gaussian_filter1d(np.interp(rows, rows[ok], A[ok]), 3)
        edges[view] = (top, cr, f(lo), f(li), f(ro), f(ri))
    return PH.fill(C, inner), edges, np.median(C[inner], 0)


def linings(ps, rows=8):
    """Inward-facing strips behind open hems, so the inside of the cloth shows."""
    out = []
    for q in ps:
        r0 = max(0, (q.panel.shape[0] - 1 - rows)) * q.K
        l = Patch(q.P[r0:] - q.N[r0:] * 0.002, closed=False, flip=not q.flip, mat='cloth', tint=q.tint, w=q.w)
        l.col = q.col[r0:] * 0.6; l.ao = q.ao[r0:] * 0.6; l.rough = q.rough[r0:]
        l.sway = q.sway[r0:] if np.ndim(q.sway) == 2 else q.sway
        l.idx = [(np.r_[0, ri[ri > r0 + q.K] - r0], ci) for ri, ci in q.idx]
        l.maxlod = 1
        out.append(l)
    return ps + out


def over(w, under, y0=1.04, y1=0.94):
    """Below the waist an untucked top takes the weights of the garment beneath it."""
    def f(P):
        t = ss(y0, y1, P[:, 1])[:, None]
        return mix(w(P), under(P), t)
    return f


# ------------------------------------------------------------------ tops

def top_weights(G):
    Ps, Ws = [], []
    for p in G.panels:
        Q = p.P.reshape(-1, 3)
        a = p.armw.ravel() / 0.6 * 0.5
        a = np.minimum(a, 1)
        if p.name == 'sleeve':
            a = np.maximum(a, 0.5)
            a = mix(a, 1.0, np.repeat(ss(0, 5, np.arange(p.shape[0])), p.shape[1]))
        W = core._with_arm(Q, a)
        if getattr(G, 'long', False):
            W = np.where(Q[:, 1:] > 1.0, W, drape_w(Q, 0.85))
        Ps.append(Q); Ws.append(W)
    return GridW(np.concatenate(Ps), np.concatenate(Ws))


def top(b, col, fab='jersey', collar=0.018, creases=0.6, K=8, under=None, **kw):
    if not kw.get('tuck') and b.name.startswith('fit'):
        # clearance over whatever is worn beneath
        kw['extra'] = [Field().loft([(0.75, 0, 0.01, 0.165, 0.108, 0.14, 2.3), (0.9, 0, 0.01, 0.168, 0.108, 0.14, 2.3), (1.02, 0, 0.01, 0.145, 0.11, 0.10, 2.3), (1.1, 0, 0.01, 0.11, 0.09, 0.07, 2.2)])]
    G = PT.top(b, **kw)
    relax(G, 0.8)
    for p in G.panels:
        if p.name == 'sleeve':
            p.inside = lambda P, s=p.arm: np.stack([s * SX + 0 * P[..., 0], np.minimum(P[..., 1], 1.36), SZ + 0 * P[..., 0]], -1)
            p.rb, p.cb = (), (G.na,)
        else:
            p.inside = torso_in
            p.P = limit_x(p.P, 0.178, 0.6, 1.05)
            # keep the upper back close to the body
            d = b.torso_f.dist(p.P)
            ex = np.maximum(d - 0.016, 0) * ss(1.15, 1.25, p.P[..., 1]) * (p.P[..., 2] > 0.03) * (1 - p.armw)
            p.P[..., 2] -= 0.8 * blur(ex, 1.5)
            p.rb, p.cb = (G.na,), (G.ns, G.ns + G.nn)
    ps = surface(G, None, 'top', K, steps=(1.6, 3.2, 6), csteps=(2, 4, 8))
    w = top_weights(G)
    if under is not None:
        w = over(w, under[0].w)
    cr = tee_creases()
    for q in ps:
        q.w = w
        fabric(q, fab, col, 0.3, 0.9, 0.0004)
        p = q.panel
        if p.name == 'sleeve':
            band(q, q.up, 0.02, 0.0008, 0.98)
            stitch(q, q.up - 0.02, q.across, off=-0.005)
            stitch(q, q.down, q.across, off=0.006)
            stitch(q, q.edge, q.down, off=0)
            q.ao = q.ao * (1 - 0.3 * ss(0.06, 0, q.edge))
            continue
        cx = 295 if p.name == 'front' else 855
        c = PH.sample(cr, cx + q.u / 0.25 * 170, 150 + q.v / 0.6 * 530)
        q.col = q.col * (1 + creases * 0.5 * (c - 1))[..., None]
        q.bump = q.bump + creases * 0.006 * (c - 1)
        neck = ss(G.ns * K - 4, G.ns * K + 4, np.minimum(q.t, 1 - q.t) * (q.t.shape[1] - 1))
        d = np.where(neck > 0.5, q.down, 1.0)
        if collar:
            m = band(q, d, collar, 0.001, 0.92)
            q.bump = q.bump + 0.00015 * m * np.sin(q.across * 2 * np.pi / 0.008)
            q.ao = q.ao * (1 - 0.15 * g(d, collar + 0.003, 0.004))
        stitch(q, np.where(neck > 0.5, 1.0, q.down), q.across, off=0.006)
        stitch(q, q.edge, q.down, off=0)
        if not kw.get('tuck'):
            band(q, q.up, 0.022, 0.0008, 0.98)
            stitch(q, q.up - 0.022, q.across, off=-0.005)
            q.sway = 0.05 * ss(1.0, 0.88, q.P[..., 1])
    return ps + linings(ps[2:])[2:] if kw.get('tuck') else linings(ps)


# ------------------------------------------------------------------ skirts

def skirt(b, col, waist=1.06, hem=0.36, hemc=1.8, fab='linen', K=7, seed=0, depth=0.14, tint='bottom'):
    vol = collider(b, arms=False, extra=[PT.skirt_form(waist, hem, depth)])
    G = PT.skirt(b, vol, waist, hem, hemc, seed=seed)
    relax(G)
    for p in G.panels:
        p.inside = torso_in
        p.P = limit_x(p.P, 0.166, 0.62, 1.1)
    ps = surface(G, None, tint, K, steps=(1.5, 3, 6), csteps=(1.5, 3, 6))
    for q in ps:
        q.w = lambda P: drape_w(P, 0.95)
        fabric(q, fab, col, 0.35, 0.8, 0.0005, 0.85)
        band(q, q.down, 0.035, 0.0015, 0.94)
        stitch(q, q.down - 0.035, q.across, off=-0.005)
        stitch(q, q.edge, q.down, off=0)
        stitch(q, q.up - 0.03, q.across, off=-0.006, dark=0.08)
        if q.panel.name == 'back':
            stitch(q, q.across - q.across[:, -1:] / 2, q.down, off=0.005)
        q.sway = 0.4 * ss(0.95, 0.15, q.P[..., 1])
    return linings(ps, 12)


# ------------------------------------------------------------------ trousers

def trouser_w(G):
    Ps, Ws = [], []
    for p in G.panels:
        Q = p.P.reshape(-1, 3).copy()
        Q[:, 0] = p.side * np.maximum(np.abs(Q[:, 0]), 1e-3)
        W = leg_w(Q)
        # share the rise between both legs
        t = np.tile(np.linspace(0, 1, p.shape[1]), p.shape[0]); r = np.repeat(np.arange(p.shape[0]), p.shape[1])
        sh = 0.5 * ss(0.35, 0, t) * ss(G.nc + 4, G.nc - 2, r)
        tot = W[:, 11] + W[:, 15]
        own, oth = (15, 11) if p.side > 0 else (11, 15)
        W[:, own] = tot * (1 - sh); W[:, oth] = tot * sh
        Ps.append(p.P.reshape(-1, 3)); Ws.append(W)
    return GridW(np.concatenate(Ps), np.concatenate(Ws))


def trousers(b, col=None, denim=True, K=8, **kw):
    shoe = Field().ell((HX, 0.04, -0.01), (0.04, 0.07, 0.06), 0, True)
    vol = collider(b, arms=False, extra=[shoe])
    G = PT.trousers(b, vol, **kw)
    relax(G)
    for p in G.panels:
        p.inside = lambda P, s=p.side: np.stack([s * HX * ss(1.0, 0.8, P[..., 1]) + s * 0.03, P[..., 1], 0.005 + 0 * P[..., 1]], -1)
        p.P = limit_x(p.P, 0.164, 0.6, 1.1)
        # keep each leg on its own side below the crotch
        r = np.arange(p.shape[0])[:, None]
        p.P[..., 0] = np.where(r > G.nc + 2, p.side * np.maximum(p.side * p.P[..., 0], 0.004), p.P[..., 0])
        p.rb = (G.nc,)
    ps = surface(G, None, 'bottom', K, steps=(2, 4, 8), csteps=(1.5, 3, 5))
    w = trouser_w(G)
    C, edges, ref = jeans_map()
    for q in ps:
        q.w = w
        p = q.panel
        top_, cr, lo, li, ro, ri = edges[p.name]
        r = q.s * (p.shape[0] - 1)
        y = np.where(r < G.nc, mix(top_ + 4, cr, r / G.nc), mix(cr, 935, (r - G.nc) / (p.shape[0] - 1 - G.nc)))
        # seen from the front the wearer's right (+x) is on the image left
        left = (p.side > 0) == (p.name == 'front')
        yi = np.clip(y.astype(int), 0, 1023)
        o, i = (lo[yi], li[yi]) if left else (ro[yi], ri[yi])
        x = mix(i, o + (6 if left else -6), q.t)
        c = PH.sample(C, x, y)
        T = PH.tiled('denim', q.u, q.v, 0.3)
        if denim:
            gain = 1.0 if col is None else col / ref
            q.col = c * gain * (1 + 0.25 * (T - 1))
            q.rough = 0.9 + 0.2 * (PH.lum(T) - 1)
        else:
            L = PH.lum(c) / PH.lum(ref)
            q.col = col * (1 + 0.25 * (np.clip(L, 0.6, 1.5) - 1))[..., None] * (1 + 0.4 * (T - 1))
            q.rough = 0.85 + 0.2 * (PH.lum(T) - 1)
        L = PH.lum(c)
        q.bump = 0.002 * (L - blur(L, 5)) / PH.lum(ref) + 0.0006 * (PH.lum(T) - 1)
        th = srgb('#a8845a') if denim else None
        stitch(q, q.across[:, -1:] - q.across, q.down, off=0.006, thread=th)
        stitch(q, q.across, q.down, off=0.006 if denim else 0, thread=th)
        stitch(q, q.up - 0.02, q.across, off=0.004, thread=th)
    return linings(ps, 6)


class Worn:
    """Distance field of the torso as dressed, for laying straps over draped cloth."""
    def __init__(self, b, parts):
        self.b = b.torso_f
        P = np.concatenate([p.P[::3, ::3].reshape(-1, 3) for p in parts if getattr(p, 'panel', None) is not None and p.panel.name != 'sleeve'])
        self.ys = np.linspace(0.8, 1.48, 69); n = 72
        r = np.hypot(P[:, 0], P[:, 2] - 0.01); a = np.arctan2(P[:, 0], -(P[:, 2] - 0.01))
        i = np.clip(np.round((P[:, 1] - 0.8) / 0.01).astype(int), 0, 68); j = ((a + np.pi) / (2 * np.pi) * n).astype(int) % n
        R = np.zeros((69, n)); np.maximum.at(R, (i, j), r)
        th = (np.arange(n) + 0.5) / n * 2 * np.pi - np.pi
        Y, T = np.meshgrid(self.ys, th, indexing='ij')
        C = np.stack([0 * Y, Y, 0.01 + 0 * Y], -1); D = np.stack([np.sin(T), 0 * T, -np.cos(T)], -1)
        R = np.maximum(ndi.maximum_filter(R, 3, mode='wrap'), self.b.cast(C, D))
        self.R = ndi.gaussian_filter(R, 1.2, mode=('nearest', 'wrap'))

    def rad(self, y, a):
        return ndi.map_coordinates(self.R, [(y - 0.8) / 0.01, (a + np.pi) / (2 * np.pi) * 72 - 0.5], order=1, mode='grid-wrap')

    def dist(self, P):
        sh = P.shape[:-1]; Q = P.reshape(-1, 3)
        y = np.clip(Q[:, 1], 0.8, 1.48)
        d = np.hypot(Q[:, 0], Q[:, 2] - 0.01) - self.rad(y, np.arctan2(Q[:, 0], -(Q[:, 2] - 0.01)))
        d = np.maximum(d, Q[:, 1] - 1.47)
        return mix(d, self.b.dist(Q) - 0.008, ss(1.36, 1.41, Q[:, 1])).reshape(sh)

    def cast(self, C, D, tmax=0.4):
        return self.rad(C[:, 1], np.arctan2(D[:, 0], -D[:, 2]))
